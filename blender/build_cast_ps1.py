#!/usr/bin/env python3
"""
Build PS1-style low-poly 3D housemate models derived from the realistic MakeHuman cast.

Inputs:
  /workspace/pixel-sprites/characters_realistic/{marco,elena,devon,sora,camila,viktor}.blend

Outputs:
  /workspace/pixel-sprites/characters_ps1/{id}.blend
  /workspace/ai-big-brother-3d/public/models/ps1/{id}.glb (when --export-glb is passed)

Per character:
  - ~1,200 to 1,650 triangles total (realistic proportions & heights preserved)
  - Solid chunky low-poly hair (no alpha hair cards)
  - Single 256x256 nearest-neighbor PS1 texture atlas (RGB555 posterised + 4x4 Bayer dithered)
    with painted eyes, eyebrows, nose, mouth, hair strands, and outfit details
  - Same 'game_engine' armature and all 11 animation clips intact
  - Fully clothed; covered body faces remain removed
"""

import bpy
import bmesh
import math
import os
import sys
import numpy as np
import struct, zlib

def write_png_rgb(path, buf_bottom_up):
    """Write float32 [0..1] (H, W, 3) bottom-up array directly to an sRGB PNG file."""
    h, w, _ = buf_bottom_up.shape
    # Flip vertically because PNG rows are top-to-bottom while UV v=0 is bottom
    rgb8 = np.clip(np.round(buf_bottom_up[::-1] * 255.0), 0, 255).astype(np.uint8)
    raw = b"".join(b"\x00" + rgb8[y].tobytes() for y in range(h))
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff)
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)

from mathutils import Vector
from mathutils.bvhtree import BVHTree

IN_DIR = "/workspace/pixel-sprites/characters_realistic"
OUT_BLEND_DIR = "/workspace/pixel-sprites/characters_ps1"
OUT_GLB_DIR = "/workspace/ai-big-brother-3d/public/models/ps1"
TEX_SIZE = 256

# Per-housemate palette & style metadata (matches build_cast_realistic.py)
CAST_SPECS = {
    "marco": {
        "skin": "#d89c72", "lips": "#b57256", "hair": "#2c1e16", "brow": "#261912",
        "eye": "#5c3d28", "top": "#d97706", "top_accent": "#fef3c7",
        "bottom": "#2d3748", "shoes": "#2a2626", "top_style": "sweater",
        "brow_tilt": 0.0, "lash_heavy": False,
    },
    "elena": {
        "skin": "#f0cab3", "lips": "#c86878", "hair": "#c08457", "brow": "#875a38",
        "eye": "#3d6b8c", "top": "#db2777", "top_accent": "#fbcfe8",
        "bottom": "#1f2937", "shoes": "#1f2937", "top_style": "dress",
        "brow_tilt": 0.15, "lash_heavy": True,
    },
    "devon": {
        "skin": "#7a4b32", "lips": "#623828", "hair": "#1a1514", "brow": "#181312",
        "eye": "#3b281c", "top": "#0284c7", "top_accent": "#bae6fd",
        "bottom": "#334155", "shoes": "#1e293b", "top_style": "sweater",
        "brow_tilt": 0.0, "lash_heavy": False,
    },
    "sora": {
        "skin": "#f3d2be", "lips": "#c6757f", "hair": "#1e1b4b", "brow": "#1e1b4b",
        "eye": "#262338", "top": "#7c3aed", "top_accent": "#e9d5ff",
        "bottom": "#18181b", "shoes": "#18181b", "top_style": "suit",
        "brow_tilt": 0.18, "lash_heavy": True,
    },
    "camila": {
        "skin": "#c88c64", "lips": "#a65452", "hair": "#3b1d14", "brow": "#361a12",
        "eye": "#4f321e", "top": "#e11d48", "top_accent": "#fecdd3",
        "bottom": "#1e293b", "shoes": "#1f2937", "top_style": "tank",
        "brow_tilt": 0.10, "lash_heavy": True,
    },
    "viktor": {
        "skin": "#e8bba0", "lips": "#c28472", "hair": "#855e36", "brow": "#6b4a2a",
        "eye": "#4a6b53", "top": "#15803d", "top_accent": "#dcfce7",
        "bottom": "#1c1917", "shoes": "#1c1917", "top_style": "suit",
        "brow_tilt": -0.22, "lash_heavy": False,
    },
}

TARGET_TRIS = {
    "body": 740,
    "outfit_top": 560,
    "outfit_bottom": 400,
    "shoes": 130,
    "hair": 210,
}

BAYER_4X4 = (np.array([
    [0,  8,  2, 10],
    [12, 4, 14,  6],
    [3, 11,  1,  9],
    [15, 7, 13,  5],
], dtype=np.float32) / 16.0) - 0.5


def hex_to_rgb(h):
    h = h.lstrip("#")
    return np.array([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)], dtype=np.float32) / 255.0


def clamp01(arr):
    return np.clip(arr, 0.0, 1.0)


def world_bounds(obj):
    pts = [obj.matrix_world @ v.co for v in obj.data.vertices]
    if not pts:
        return Vector((0, 0, 0)), Vector((0, 0, 0))
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return mn, mx


def count_tris(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def set_active(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def apply_modifier(obj, mod_name):
    set_active(obj)
    bpy.ops.object.modifier_apply(modifier=mod_name)


def _barycentric_weights(p, a, b, c):
    v0 = b - a
    v1 = c - a
    v2 = p - a
    d00 = v0.dot(v0)
    d01 = v0.dot(v1)
    d11 = v1.dot(v1)
    d20 = v2.dot(v0)
    d21 = v2.dot(v1)
    denom = d00 * d11 - d01 * d01
    if abs(denom) < 1e-12:
        return (1.0, 0.0, 0.0)
    v = (d11 * d20 - d01 * d21) / denom
    w = (d00 * d21 - d01 * d20) / denom
    u = 1.0 - v - w
    u = max(0.0, min(1.0, u))
    v = max(0.0, min(1.0, v))
    w = max(0.0, min(1.0, w))
    s = u + v + w
    return (u / s, v / s, w / s) if s > 1e-12 else (1.0, 0.0, 0.0)


def snapshot_and_clear_shapekeys(obj):
    """Capture rest mesh + shape key deltas into a snapshot, then remove shape keys so modifiers can apply."""
    sk_block = obj.data.shape_keys
    if not sk_block or len(sk_block.key_blocks) <= 1:
        return None
    obj.data.calc_loop_triangles()
    base_verts = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float64)
    tris = [tuple(lt.vertices) for lt in obj.data.loop_triangles]
    deltas = {}
    names = []
    for kb in sk_block.key_blocks[1:]:
        sk_v = np.array([p.co[:] for p in kb.data], dtype=np.float64)
        deltas[kb.name] = sk_v - base_verts
        names.append(kb.name)
    for kb in list(sk_block.key_blocks)[::-1]:
        obj.shape_key_remove(kb)
    return {"verts": base_verts, "tris": tris, "deltas": deltas, "names": names}


def restore_shapekeys_via_bvh(obj, snap):
    """Re-project captured shape keys onto decimated/displaced mesh via BVHTree barycentric interpolation."""
    if not snap:
        return
    src_vecs = [Vector(v) for v in snap["verts"]]
    tris = snap["tris"]
    bvh = BVHTree.FromPolygons(src_vecs, tris)

    if obj.data.shape_keys:
        for kb in list(obj.data.shape_keys.key_blocks)[::-1]:
            obj.shape_key_remove(kb)

    n_verts = len(obj.data.vertices)
    tri_indices = [0] * n_verts
    bary = [(1.0, 0.0, 0.0)] * n_verts
    for i, v in enumerate(obj.data.vertices):
        loc, _norm, tidx, _dist = bvh.find_nearest(v.co)
        if tidx is None:
            continue
        tri_indices[i] = tidx
        i0, i1, i2 = tris[tidx]
        bary[i] = _barycentric_weights(loc, src_vecs[i0], src_vecs[i1], src_vecs[i2])

    obj.shape_key_add(name="Basis", from_mix=False)
    for mname in snap["names"]:
        d_arr = snap["deltas"][mname]
        sk = obj.shape_key_add(name=mname, from_mix=False)
        sk.slider_min = -1.0
        sk.slider_max = 1.0
        sk.value = 0.0
        for i, v in enumerate(obj.data.vertices):
            i0, i1, i2 = tris[tri_indices[i]]
            u, w1, w2 = bary[i]
            dx = u * d_arr[i0, 0] + w1 * d_arr[i1, 0] + w2 * d_arr[i2, 0]
            dy = u * d_arr[i0, 1] + w1 * d_arr[i1, 1] + w2 * d_arr[i2, 1]
            dz = u * d_arr[i0, 2] + w1 * d_arr[i1, 2] + w2 * d_arr[i2, 2]
            sk.data[i].co = Vector((v.co.x + dx, v.co.y + dy, v.co.z + dz))


def build_anatomy_protect_vgroup(obj, armature_obj, vg_name="ps1_protect"):
    """
    Create a temporary vertex group weighting chest (bust/pectorals) and hips/buttocks
    so DECIMATE preserves smooth rounded silhouettes there with no pointy cones.
    """
    existing = obj.vertex_groups.get(vg_name)
    if existing:
        obj.vertex_groups.remove(existing)
    vg = obj.vertex_groups.new(name=vg_name)

    def bone_z(name, use_tail=False, fallback=1.0):
        b = armature_obj.data.bones.get(name)
        if not b:
            return fallback
        pt = armature_obj.matrix_world @ (b.tail_local if use_tail else b.head_local)
        return pt.z

    pelvis_z = bone_z("pelvis", False, 0.89)
    spine1_top = bone_z("spine_01", True, 1.04)
    spine2_bot = bone_z("spine_02", False, 1.04)
    neck_bot = bone_z("neck_01", False, 1.43)

    chest_z_lo = spine2_bot + 0.04
    chest_z_hi = neck_bot - 0.05
    hip_z_lo = pelvis_z - 0.16
    hip_z_hi = spine1_top + 0.02

    any_weighted = False
    for v in obj.data.vertices:
        co = obj.matrix_world @ v.co
        w = 0.0
        # 1. Chest zone (front bust/pectorals, excluding arms)
        if chest_z_lo <= co.z <= chest_z_hi and abs(co.x) < 0.22:
            if co.y < 0.02:
                w = max(w, 1.0)
            elif co.y < 0.07:
                w = max(w, 0.5)
        # 2. Hips & buttocks zone (pelvis, glutes, upper thighs)
        if hip_z_lo <= co.z <= hip_z_hi and abs(co.x) < 0.26:
            # Smooth vertical taper at zone boundaries
            vz = 1.0
            if co.z < hip_z_lo + 0.04:
                vz = max(0.0, (co.z - hip_z_lo) / 0.04)
            elif co.z > hip_z_hi - 0.03:
                vz = max(0.0, (hip_z_hi - co.z) / 0.03)
            # Full protection on buttocks/sides/hips
            w = max(w, vz * (1.0 if co.y > -0.10 else 0.7))

        if w > 0.01:
            vg.add([v.index], min(0.85, w * 0.85), "REPLACE")
            any_weighted = True

    if not any_weighted:
        obj.vertex_groups.remove(vg)
        return None
    return vg_name


def decimate_mesh(obj, target_tris, protect_vgroup=None, protect_factor=0.65):
    cur = count_tris(obj)
    if cur <= target_tris:
        if protect_vgroup and obj.vertex_groups.get(protect_vgroup):
            obj.vertex_groups.remove(obj.vertex_groups[protect_vgroup])
        return
    ratio = max(0.03, min(0.98, target_tris / float(cur)))
    # Place decimate before armature modifier so it operates on rest mesh cleanly
    mod = obj.modifiers.new(name="PS1Decimate", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    if protect_vgroup and obj.vertex_groups.get(protect_vgroup):
        mod.vertex_group = protect_vgroup
        mod.invert_vertex_group = True
        mod.vertex_group_factor = protect_factor
    # Move decimate to index 0 (above Armature)
    set_active(obj)
    try:
        bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
    except Exception:
        pass
    apply_modifier(obj, mod.name)
    if protect_vgroup and obj.vertex_groups.get(protect_vgroup):
        obj.vertex_groups.remove(obj.vertex_groups[protect_vgroup])


def build_solid_hair(hair_obj, armature_obj, target_tris=210):
    """Turn alpha-card hair into a solid chunky low-poly PS1 hair mesh with transferred weights."""
    set_active(hair_obj)
    bpy.ops.object.duplicate()
    solid = bpy.context.active_object
    solid.name = "hair_solid"

    # Remove armature modifier temporarily
    for m in list(solid.modifiers):
        if m.type == "ARMATURE":
            solid.modifiers.remove(m)

    # Clear vertex groups on solid before transferring fresh ones later
    solid.vertex_groups.clear()

    # Solidify thin hair cards so voxel remesh merges them into a continuous chunky volume
    sol = solid.modifiers.new(name="Solidify", type="SOLIDIFY")
    sol.thickness = 0.016
    sol.offset = 0.0
    apply_modifier(solid, sol.name)

    # Voxel remesh into one watertight chunky shell
    rem = solid.modifiers.new(name="Remesh", type="REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = 0.015
    rem.adaptivity = 0.0
    rem.use_smooth_shade = True
    apply_modifier(solid, rem.name)

    # Gentle smooth to remove voxel stair-steps while keeping chunky silhouette
    sm = solid.modifiers.new(name="Smooth", type="SMOOTH")
    sm.factor = 0.55
    sm.iterations = 3
    apply_modifier(solid, sm.name)

    # Decimate to low-poly target
    decimate_mesh(solid, target_tris)

    # Transfer vertex weights from original hair cards
    for vg in hair_obj.vertex_groups:
        solid.vertex_groups.new(name=vg.name)

    dt = solid.modifiers.new(name="WeightTransfer", type="DATA_TRANSFER")
    dt.object = hair_obj
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    apply_modifier(solid, dt.name)

    # Ensure every vertex is weighted (fallback to head bone)
    head_vg = solid.vertex_groups.get("head") or solid.vertex_groups.new(name="head")
    for v in solid.data.vertices:
        total_w = sum(g.weight for g in v.groups)
        if total_w < 1e-4:
            head_vg.add([v.index], 1.0, "REPLACE")

    # Normalize vertex weights & limit to 4 bones (glTF max)
    set_active(solid)
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.mode_set(mode="OBJECT")

    # Parent & add Armature modifier
    solid.parent = armature_obj
    arm_mod = solid.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = armature_obj

    # Replace original hair
    bpy.data.objects.remove(hair_obj, do_unlink=True)
    solid.name = "hair"
    return solid


def flatten_eye_sockets(body_obj, eyes_mn, eyes_mx):
    """Gently pull deeply recessed eye-socket vertices forward so painted PS1 eyes sit cleanly."""
    mesh = body_obj.data
    inv_mw = body_obj.matrix_world.inverted()
    eye_y_front = eyes_mn.y  # Remember face points toward -Y
    cx_min = eyes_mn.x - 0.012
    cx_max = eyes_mx.x + 0.012
    cz_min = eyes_mn.z - 0.010
    cz_max = eyes_mx.z + 0.010

    for v in mesh.vertices:
        wp = body_obj.matrix_world @ v.co
        if cx_min <= wp.x <= cx_max and cz_min <= wp.z <= cz_max:
            # If vertex is pushed back inside the eye socket (larger Y than front of eyeball)
            if wp.y > eye_y_front + 0.004 and wp.y < eyes_mx.y + 0.025:
                wp.y = eye_y_front + 0.003
                v.co = inv_mw @ wp
    mesh.update()


def measure_face_landmarks(body_obj, eyes_obj, brows_obj, armature_obj):
    """Extract world-space landmarks for exact UV projection and atlas face painting."""
    eyes_mn, eyes_mx = world_bounds(eyes_obj)
    brows_mn, brows_mx = world_bounds(brows_obj)

    # Separate left (+X) and right (-X) eye bounds
    eye_pts = [eyes_obj.matrix_world @ v.co for v in eyes_obj.data.vertices]
    l_pts = [p for p in eye_pts if p.x > 0]
    r_pts = [p for p in eye_pts if p.x < 0]
    l_eye_c = Vector((
        sum(p.x for p in l_pts) / len(l_pts),
        sum(p.y for p in l_pts) / len(l_pts),
        sum(p.z for p in l_pts) / len(l_pts),
    ))
    r_eye_c = Vector((
        sum(p.x for p in r_pts) / len(r_pts),
        sum(p.y for p in r_pts) / len(r_pts),
        sum(p.z for p in r_pts) / len(r_pts),
    ))
    eye_w = (max(p.x for p in l_pts) - min(p.x for p in l_pts))
    eye_h = (max(p.z for p in l_pts) - min(p.z for p in l_pts))

    # Lips bounds from material index
    lip_idx = [i for i, m in enumerate(body_obj.data.materials) if m and "lip" in m.name.lower()]
    lip_pts = [
        body_obj.matrix_world @ body_obj.data.vertices[vi].co
        for p in body_obj.data.polygons if p.material_index in lip_idx
        for vi in p.vertices
    ]
    if lip_pts:
        lips_mn = Vector((min(p.x for p in lip_pts), min(p.y for p in lip_pts), min(p.z for p in lip_pts)))
        lips_mx = Vector((max(p.x for p in lip_pts), max(p.y for p in lip_pts), max(p.z for p in lip_pts)))
    else:
        eye_z = 0.5 * (l_eye_c.z + r_eye_c.z)
        lips_mn = Vector((-0.025, eyes_mn.y, eye_z - 0.085))
        lips_mx = Vector((0.025, eyes_mx.y, eye_z - 0.065))

    hb = armature_obj.data.bones.get("head")
    head_base_z = (armature_obj.matrix_world @ hb.head_local).z if hb else (lips_mn.z - 0.04)

    # Head vertices bounds
    head_pts = [body_obj.matrix_world @ v.co for v in body_obj.data.vertices if (body_obj.matrix_world @ v.co).z >= head_base_z - 0.02]
    head_mn = Vector((min(p.x for p in head_pts), min(p.y for p in head_pts), min(p.z for p in head_pts)))
    head_mx = Vector((max(p.x for p in head_pts), max(p.y for p in head_pts), max(p.z for p in head_pts)))
    head_center_y = 0.5 * (head_mn.y + head_mx.y)

    # Face projection box (centered horizontally at x=0, vertically around middle of face)
    face_cx = 0.0
    face_cz = 0.5 * (head_mn.z + head_mx.z)
    face_span_x = max(0.18, (head_mx.x - head_mn.x) * 1.12)
    face_span_z = max(0.22, (head_mx.z - head_mn.z) * 1.10)

    return {
        "eyes_mn": eyes_mn, "eyes_mx": eyes_mx,
        "l_eye_c": l_eye_c, "r_eye_c": r_eye_c,
        "eye_w": eye_w, "eye_h": eye_h,
        "brows_mn": brows_mn, "brows_mx": brows_mx,
        "lips_mn": lips_mn, "lips_mx": lips_mx,
        "head_base_z": head_base_z,
        "head_mn": head_mn, "head_mx": head_mx,
        "head_center_y": head_center_y,
        "face_cx": face_cx, "face_cz": face_cz,
        "face_span_x": face_span_x, "face_span_z": face_span_z,
    }


def face_world_to_uv(x, z, lm):
    u = 0.25 + ((x - lm["face_cx"]) / lm["face_span_x"]) * 0.44
    v = 0.75 + ((z - lm["face_cz"]) / lm["face_span_z"]) * 0.44
    return (max(0.02, min(0.48, u)), max(0.52, min(0.98, v)))


def assign_atlas_uvs(objects, lm):
    """Map all 5 character meshes cleanly into dedicated regions of the single 256x256 atlas."""
    def ensure_uv(mesh):
        while len(mesh.uv_layers) > 1:
            mesh.uv_layers.remove(mesh.uv_layers[-1])
        if not mesh.uv_layers:
            mesh.uv_layers.new(name="UVMap")
        return mesh.uv_layers.active

    # 1. Body: front head -> Face [0.02..0.48, 0.52..0.98]; rest -> Skin [0.52..0.73, 0.52..0.98]
    body = objects["body"]
    uv_layer = ensure_uv(body.data)
    mw = body.matrix_world
    b_mn, b_mx = world_bounds(body)
    b_z_span = max(0.1, b_mx.z - b_mn.z)
    for poly in body.data.polygons:
        pc = mw @ poly.center
        wn = (mw.to_3x3() @ poly.normal).normalized()
        is_front_face = (
            pc.z >= lm["head_base_z"] - 0.015
            and pc.y <= lm["head_center_y"] + 0.025
            and wn.y < 0.25
        )
        for li in poly.loop_indices:
            vi = body.data.loops[li].vertex_index
            wp = mw @ body.data.vertices[vi].co
            if is_front_face:
                u, v = face_world_to_uv(wp.x, wp.z, lm)
            else:
                u = 0.52 + max(0.0, min(1.0, (wp.x + 0.35) / 0.70)) * 0.21
                v = 0.52 + max(0.0, min(1.0, (wp.z - b_mn.z) / b_z_span)) * 0.45
            uv_layer.data[li].uv = (u, v)

    # 2. Hair: [0.76..0.98, 0.52..0.98] cylindrical wrap
    hair = objects["hair"]
    uv_layer = ensure_uv(hair.data)
    mw = hair.matrix_world
    h_mn, h_mx = world_bounds(hair)
    h_z_span = max(0.05, h_mx.z - h_mn.z)
    h_cy = 0.5 * (h_mn.y + h_mx.y)
    for poly in hair.data.polygons:
        for li in poly.loop_indices:
            vi = hair.data.loops[li].vertex_index
            wp = mw @ hair.data.vertices[vi].co
            ang = math.atan2(wp.x, wp.y - h_cy) / (2.0 * math.pi) + 0.5
            u = 0.76 + max(0.0, min(1.0, ang)) * 0.22
            v = 0.52 + max(0.0, min(1.0, (wp.z - h_mn.z) / h_z_span)) * 0.46
            uv_layer.data[li].uv = (u, v)

    # 3. Outfit Top: Front [0.02..0.24, 0.02..0.48], Back [0.26..0.48, 0.02..0.48]
    top = objects["outfit_top"]
    uv_layer = ensure_uv(top.data)
    mw = top.matrix_world
    t_mn, t_mx = world_bounds(top)
    t_x_span = max(0.1, t_mx.x - t_mn.x)
    t_z_span = max(0.1, t_mx.z - t_mn.z)
    for poly in top.data.polygons:
        wn = (mw.to_3x3() @ poly.normal).normalized()
        is_front = wn.y <= 0.1
        for li in poly.loop_indices:
            vi = top.data.loops[li].vertex_index
            wp = mw @ top.data.vertices[vi].co
            nx = max(0.0, min(1.0, (wp.x - t_mn.x) / t_x_span))
            nz = max(0.0, min(1.0, (wp.z - t_mn.z) / t_z_span))
            if is_front:
                u = 0.02 + nx * 0.22
            else:
                u = 0.26 + nx * 0.22
            v = 0.02 + nz * 0.46
            uv_layer.data[li].uv = (u, v)

    # 4. Outfit Bottom: [0.52..0.98, 0.27..0.48]
    bot = objects["outfit_bottom"]
    uv_layer = ensure_uv(bot.data)
    mw = bot.matrix_world
    bt_mn, bt_mx = world_bounds(bot)
    bt_x_span = max(0.1, bt_mx.x - bt_mn.x)
    bt_z_span = max(0.1, bt_mx.z - bt_mn.z)
    for poly in bot.data.polygons:
        for li in poly.loop_indices:
            vi = bot.data.loops[li].vertex_index
            wp = mw @ bot.data.vertices[vi].co
            nx = max(0.0, min(1.0, (wp.x - bt_mn.x) / bt_x_span))
            nz = max(0.0, min(1.0, (wp.z - bt_mn.z) / bt_z_span))
            u = 0.52 + nx * 0.46
            v = 0.27 + nz * 0.21
            uv_layer.data[li].uv = (u, v)

    # 5. Shoes: [0.52..0.98, 0.02..0.24]
    shoes = objects["shoes"]
    uv_layer = ensure_uv(shoes.data)
    mw = shoes.matrix_world
    s_mn, s_mx = world_bounds(shoes)
    s_x_span = max(0.05, s_mx.x - s_mn.x)
    s_z_span = max(0.03, s_mx.z - s_mn.z)
    for poly in shoes.data.polygons:
        for li in poly.loop_indices:
            vi = shoes.data.loops[li].vertex_index
            wp = mw @ shoes.data.vertices[vi].co
            nx = max(0.0, min(1.0, (wp.x - s_mn.x) / s_x_span))
            nz = max(0.0, min(1.0, (wp.z - s_mn.z) / s_z_span))
            u = 0.52 + nx * 0.46
            v = 0.02 + nz * 0.22
            uv_layer.data[li].uv = (u, v)


def paint_ps1_atlas(hm_id, spec, lm):
    """Generate a crisp 256x256 PS1 texture atlas (RGB555 + Bayer dithering)."""
    S = TEX_SIZE
    buf = np.zeros((S, S, 3), dtype=np.float32)

    skin = hex_to_rgb(spec["skin"])
    lips = hex_to_rgb(spec["lips"])
    hair = hex_to_rgb(spec["hair"])
    brow = hex_to_rgb(spec["brow"])
    eye_col = hex_to_rgb(spec["eye"])
    top_col = hex_to_rgb(spec["top"])
    top_acc = hex_to_rgb(spec["top_accent"])
    bot_col = hex_to_rgb(spec["bottom"])
    shoe_col = hex_to_rgb(spec["shoes"])

    yy, xx = np.mgrid[0:S, 0:S]  # yy=0 is v=0 (bottom), yy=255 is v=1 (top)

    # --- 1. FACE QUADRANT (x: 0..127, y: 128..255) ---
    buf[128:256, 0:128] = skin
    # Subtle radial face shading (warmer cheeks, slight jaw/forehead vignette)
    fx = (xx[128:256, 0:128] - 64.0) / 64.0
    fy = (yy[128:256, 0:128] - 192.0) / 64.0
    shade = 1.0 - 0.14 * np.clip(fx * fx + fy * fy, 0.0, 1.0)
    buf[128:256, 0:128] *= shade[:, :, None]

    # Helper to convert world (x, z) -> atlas pixel (px, py)
    def w2px(wx, wz):
        u, v = face_world_to_uv(wx, wz, lm)
        return (u * (S - 1), v * (S - 1))

    # Cheek blush (subtle)
    for side in (-1, 1):
        cx, cy = w2px(side * lm["l_eye_c"].x * 1.15, 0.5 * (lm["l_eye_c"].z + lm["lips_mx"].z))
        dist2 = ((xx - cx) / 9.0) ** 2 + ((yy - cy) / 6.0) ** 2
        mask = np.clip(1.0 - dist2, 0.0, 1.0) * 0.14
        blush = np.array([0.85, 0.35, 0.38], dtype=np.float32)
        buf = buf * (1.0 - mask[:, :, None]) + blush * mask[:, :, None]

    # Subtle nose bridge highlight & nostril shadow
    nose_x, nose_top_y = w2px(0.0, 0.5 * (lm["l_eye_c"].z + lm["r_eye_c"].z))
    _, nose_bot_y = w2px(0.0, lm["lips_mx"].z + (lm["l_eye_c"].z - lm["lips_mx"].z) * 0.30)
    # Bridge highlight
    bridge = (np.abs(xx - nose_x) <= 2.2) & (yy >= nose_bot_y) & (yy <= nose_top_y)
    buf[bridge] = clamp01(buf[bridge] * 1.07)
    # Under-nose shadow
    n_sh = (((xx - nose_x) / 5.5) ** 2 + ((yy - (nose_bot_y - 1.5)) / 2.2) ** 2) <= 1.0
    buf[n_sh] *= 0.80

    # Eyes (crisp PS1 painted eyes: sclera, iris, pupil, lash line, catchlight)
    eye_rx = max(5.5, (lm["eye_w"] / lm["face_span_x"]) * 0.44 * S * 0.62)
    eye_ry = max(3.6, (lm["eye_h"] / lm["face_span_z"]) * 0.44 * S * 0.55)
    for eye_c in (lm["l_eye_c"], lm["r_eye_c"]):
        ex, ey = w2px(eye_c.x, eye_c.z)
        # Subtle eye socket shadow around eye
        sock = (((xx - ex) / (eye_rx + 2.2)) ** 2 + ((yy - ey) / (eye_ry + 2.2)) ** 2) <= 1.0
        buf[sock] *= 0.90
        # Sclera
        sclera = (((xx - ex) / eye_rx) ** 2 + ((yy - ey) / eye_ry) ** 2) <= 1.0
        buf[sclera] = np.array([0.94, 0.92, 0.89], dtype=np.float32)
        # Iris
        iris_r = max(2.8, eye_ry * 0.88)
        iris = (((xx - ex) / iris_r) ** 2 + ((yy - ey) / iris_r) ** 2) <= 1.0
        buf[iris & sclera] = eye_col
        # Pupil
        pup_r = max(1.5, iris_r * 0.52)
        pup = (((xx - ex) / pup_r) ** 2 + ((yy - ey) / pup_r) ** 2) <= 1.0
        buf[pup & sclera] = np.array([0.06, 0.06, 0.08], dtype=np.float32)
        # Upper lash line
        lash_thick = 1.9 if spec["lash_heavy"] else 1.3
        lash = (
            (np.abs(xx - ex) <= eye_rx + 1.0)
            & (yy >= ey + eye_ry * 0.55)
            & (yy <= ey + eye_ry * 0.55 + lash_thick)
        )
        buf[lash] = np.array([0.10, 0.08, 0.08], dtype=np.float32)
        # Specular catchlight (1-2px)
        hx = int(round(ex - 1.2))
        hy = int(round(ey + 1.2))
        if 0 <= hx < S and 0 <= hy < S:
            buf[hy, hx] = np.array([1.0, 1.0, 1.0], dtype=np.float32)

    # Eyebrows
    brow_z = 0.5 * (lm["brows_mn"].z + lm["brows_mx"].z) + 0.004
    brow_rx = eye_rx * 1.25
    tilt = spec["brow_tilt"]
    for side, eye_c in ((1, lm["l_eye_c"]), (-1, lm["r_eye_c"])):
        bx, by = w2px(eye_c.x, brow_z)
        # Slightly higher than top of eye
        _, ey_top = w2px(eye_c.x, eye_c.z)
        by = max(by, ey_top + eye_ry + 3.2)
        dx = xx - bx
        # Tilt inner vs outer edge
        target_y = by + (dx / max(1.0, brow_rx)) * side * tilt * 2.5 - 0.8 * ((dx / max(1.0, brow_rx)) ** 2)
        brow_mask = (np.abs(dx) <= brow_rx) & (np.abs(yy - target_y) <= 1.55)
        buf[brow_mask] = brow

    # Lips / Mouth
    mx_l, my_bot = w2px(lm["lips_mn"].x, lm["lips_mn"].z)
    mx_r, my_top = w2px(lm["lips_mx"].x, lm["lips_mx"].z)
    mcx = 0.5 * (mx_l + mx_r)
    mcy = 0.5 * (my_bot + my_top)
    mrx = max(6.5, abs(mx_r - mx_l) * 0.55)
    mry = max(2.6, abs(my_top - my_bot) * 0.36)
    mouth_mask = (((xx - mcx) / mrx) ** 2 + ((yy - mcy) / mry) ** 2) <= 1.0
    buf[mouth_mask] = lips
    # Upper lip slightly darker + center parting line
    upper_lip = mouth_mask & (yy > mcy)
    buf[upper_lip] = clamp01(lips * 0.88)
    part_line = (np.abs(xx - mcx) <= mrx * 0.88) & (np.abs(yy - mcy) <= 0.65)
    buf[part_line] = clamp01(lips * 0.55)

    # --- 2. SKIN SUB-QUADRANT (x: 128..191, y: 128..255) ---
    buf[128:256, 128:192] = skin
    sy = (yy[128:256, 128:192] - 128.0) / 128.0
    buf[128:256, 128:192] *= (0.93 + 0.10 * sy)[:, :, None]

    # --- 3. HAIR SUB-QUADRANT (x: 192..255, y: 128..255) ---
    buf[128:256, 192:256] = hair
    hy_n = (yy[128:256, 192:256] - 128.0) / 128.0
    hx_i = xx[128:256, 192:256] - 192
    # Vertical chunky strand modulation + brighter crown
    strands = 0.88 + 0.20 * np.sin(hx_i * 0.95) * 0.5 + 0.16 * hy_n
    # Crown specular band
    crown = np.exp(-((hy_n - 0.72) / 0.12) ** 2) * 0.22
    buf[128:256, 192:256] = clamp01(buf[128:256, 192:256] * strands[:, :, None] + crown[:, :, None])

    # --- 4. OUTFIT TOP QUADRANT (x: 0..127, y: 0..127) ---
    # Front is x: 0..63, Back is x: 64..127
    buf[0:128, 0:128] = top_col
    ty = yy[0:128, 0:128] / 127.0
    tx_front = (xx[0:128, 0:64] - 32.0) / 32.0
    ty_front = ty[:, :64]
    # Subtle fabric folds & vertical shading
    fold = 0.90 + 0.14 * ty + 0.05 * np.sin(xx[0:128, 0:128] * 0.45)
    buf[0:128, 0:128] = clamp01(buf[0:128, 0:128] * fold[:, :, None])

    style = spec["top_style"]
    if style == "suit":
        # Inner accent shirt V-neck on front + dark lapel edge + buttons
        v_neck = (np.abs(tx_front) < (ty_front - 0.52) * 0.75) & (ty_front > 0.52)
        buf[0:128, 0:64][v_neck] = top_acc
        lapel = (np.abs(np.abs(tx_front) - (ty_front - 0.52) * 0.75) < 0.09) & (ty_front > 0.50)
        buf[0:128, 0:64][lapel] = clamp01(top_col * 0.72)
        # Center seam + two buttons
        seam = (np.abs(xx[0:128, 0:64] - 32) <= 0.6) & (ty_front <= 0.54)
        buf[0:128, 0:64][seam] = clamp01(top_col * 0.70)
        for by in (34, 52):
            btn = ((xx[0:128, 0:64] - 35) ** 2 + (yy[0:128, 0:64] - by) ** 2) <= 4.5
            buf[0:128, 0:64][btn] = np.array([0.15, 0.15, 0.17], dtype=np.float32)
    elif style == "sweater":
        # Ribbed hem & collar accent stripe
        hem = (yy[0:128, 0:128] >= 4) & (yy[0:128, 0:128] <= 12)
        buf[0:128, 0:128][hem] = clamp01(top_col * 0.80)
        collar = (yy[0:128, 0:128] >= 114) & (yy[0:128, 0:128] <= 123)
        buf[0:128, 0:128][collar] = top_acc * 0.85 + top_col * 0.15
        # Subtle knit horizontal texture
        knit = 0.96 + 0.05 * np.sin(yy[0:128, 0:128] * 1.4)
        buf[0:128, 0:128] = clamp01(buf[0:128, 0:128] * knit[:, :, None])
    elif style == "dress":
        # Accent trim at neckline and hem
        trim_top = (yy[0:128, 0:64] >= 110) & (yy[0:128, 0:64] <= 119)
        buf[0:128, 0:64][trim_top] = top_acc
        trim_bot = (yy[0:128, 0:128] >= 4) & (yy[0:128, 0:128] <= 10)
        buf[0:128, 0:128][trim_bot] = top_acc * 0.7 + top_col * 0.3
    elif style == "tank":
        # Sporty accent stripe across upper chest
        stripe = (yy[0:128, 0:64] >= 84) & (yy[0:128, 0:64] <= 94)
        buf[0:128, 0:64][stripe] = top_acc
        hem = (yy[0:128, 0:128] >= 4) & (yy[0:128, 0:128] <= 10)
        buf[0:128, 0:128][hem] = clamp01(top_col * 0.78)

    # --- 5. OUTFIT BOTTOM (x: 128..255, y: 64..127) ---
    buf[64:128, 128:256] = bot_col
    by_n = (yy[64:128, 128:256] - 64.0) / 63.0
    bfold = 0.88 + 0.16 * by_n + 0.04 * np.sin(xx[64:128, 128:256] * 0.35)
    buf[64:128, 128:256] = clamp01(buf[64:128, 128:256] * bfold[:, :, None])
    # Belt band near top of pants
    belt = (yy[64:128, 128:256] >= 120) & (yy[64:128, 128:256] <= 125)
    buf[64:128, 128:256][belt] = clamp01(bot_col * 0.55)
    # Subtle buckle at center
    buckle = belt & (np.abs(xx[64:128, 128:256] - 192) <= 4)
    buf[64:128, 128:256][buckle] = np.array([0.72, 0.68, 0.55], dtype=np.float32)

    # --- 6. SHOES (x: 128..255, y: 0..63) ---
    buf[0:64, 128:256] = shoe_col
    sh_y = yy[0:64, 128:256] / 63.0
    buf[0:64, 128:256] *= (0.85 + 0.22 * sh_y)[:, :, None]
    # Dark rubber sole band at bottom
    sole = yy[0:64, 128:256] <= 14
    buf[0:64, 128:256][sole] = clamp01(shoe_col * 0.50)

    # --- 7. PS1 4x4 BAYER DITHER + 5-BIT RGB555 QUANTIZATION ---
    bayer_tiled = np.tile(BAYER_4X4, (S // 4, S // 4))[:, :, None]
    levels = 31.0  # 5-bit per channel (PS1 15-bit RGB555)
    buf = np.floor(clamp01(buf + bayer_tiled * (0.9 / levels)) * levels + 0.5) / levels
    buf = clamp01(buf)

    # Write PNG directly via stdlib zlib/struct (guaranteed exact sRGB pixels), then load & pack
    os.makedirs(OUT_BLEND_DIR, exist_ok=True)
    png_path = os.path.join(OUT_BLEND_DIR, f"{hm_id}_ps1_atlas.png")
    img_name = f"{hm_id}_ps1_atlas"
    write_png_rgb(png_path, buf)
    img = bpy.data.images.load(png_path)
    img.name = img_name
    img.colorspace_settings.name = "sRGB"
    img.pack()
    return img


def make_ps1_material(hm_id, img):
    mat = bpy.data.materials.new(name=f"{hm_id}_ps1_mat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.92
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.12
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = "Closest"
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def prepare_nla_actions(armature):
    if not armature.animation_data:
        armature.animation_data_create()
    ad = armature.animation_data
    ad.action = None
    for track in list(ad.nla_tracks):
        ad.nla_tracks.remove(track)
    exported = []
    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        if act.users == 0 and not act.use_fake_user:
            continue
        track = ad.nla_tracks.new()
        track.name = act.name
        start = int(round(act.frame_range[0]))
        strip = track.strips.new(act.name, start, act)
        strip.name = act.name
        track.mute = False
        exported.append(act.name)
    return exported


def build_one(hm_id, export_glb=False):
    in_path = os.path.join(IN_DIR, f"{hm_id}.blend")
    bpy.ops.wm.open_mainfile(filepath=in_path)

    spec = CAST_SPECS[hm_id]
    armature = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    body = bpy.data.objects["body"]
    eyes = bpy.data.objects["eyes"]
    brows = bpy.data.objects["eyebrows"]
    hair = bpy.data.objects["hair"]
    top = bpy.data.objects["outfit_top"]
    bottom = bpy.data.objects["outfit_bottom"]
    shoes = bpy.data.objects["shoes"]

    # 1. Measure face landmarks before removing eyes/eyebrows
    lm = measure_face_landmarks(body, eyes, brows, armature)

    # 2. Gently flatten deep eye sockets on body
    flatten_eye_sockets(body, lm["eyes_mn"], lm["eyes_mx"])

    # 3. Remove separate eyes & eyebrows meshes (baked into atlas)
    bpy.data.objects.remove(eyes, do_unlink=True)
    bpy.data.objects.remove(brows, do_unlink=True)

    # 4. Build solid chunky low-poly hair (replaces hair cards)
    hair = build_solid_hair(hair, armature, TARGET_TRIS["hair"])

    # 5. Snapshot shape keys from realistic meshes, then decimate with chest & hips/buttocks protection
    sk_snaps = {
        "body": snapshot_and_clear_shapekeys(body),
        "outfit_top": snapshot_and_clear_shapekeys(top),
        "outfit_bottom": snapshot_and_clear_shapekeys(bottom),
        "shoes": snapshot_and_clear_shapekeys(shoes),
    }

    vg_body = build_anatomy_protect_vgroup(body, armature)
    vg_top = build_anatomy_protect_vgroup(top, armature)
    vg_bot = build_anatomy_protect_vgroup(bottom, armature)

    decimate_mesh(body, TARGET_TRIS["body"], protect_vgroup=vg_body, protect_factor=1.6)
    decimate_mesh(top, TARGET_TRIS["outfit_top"], protect_vgroup=vg_top, protect_factor=0.65)
    decimate_mesh(bottom, TARGET_TRIS["outfit_bottom"], protect_vgroup=vg_bot, protect_factor=0.65)
    decimate_mesh(shoes, TARGET_TRIS["shoes"])

    # Push low-poly clothes outward along normals to prevent decimation & morph poke-through
    for cloth_obj, push in ((top, 0.011), (bottom, 0.004)):
        if hm_id == "elena" and cloth_obj is bottom:
            # Elena wears leggings under a dress: remove fully hidden upper leggings inside dress (z > 0.68)
            # and tuck the overlap band (0.46..0.68) inward so zero dark dots ever poke through her dress
            bm_leg = bmesh.new()
            bm_leg.from_mesh(cloth_obj.data)
            del_f = [f for f in bm_leg.faces if all(v.co.z > 0.68 for v in f.verts)]
            if del_f:
                bmesh.ops.delete(bm_leg, geom=del_f, context="FACES")
                loose_v = [v for v in bm_leg.verts if not v.link_faces]
                if loose_v:
                    bmesh.ops.delete(bm_leg, geom=loose_v, context="VERTS")
            bm_leg.to_mesh(cloth_obj.data)
            bm_leg.free()
            for v in cloth_obj.data.vertices:
                if v.co.z > 0.46:
                    t = min(1.0, (v.co.z - 0.46) / 0.10)
                    v.co -= v.normal * (0.018 * t)
                else:
                    v.co += v.normal * 0.004
            cloth_obj.data.update()
            continue
        disp = cloth_obj.modifiers.new(name="PS1PushOut", type="DISPLACE")
        disp.strength = push
        disp.mid_level = 0.0
        set_active(cloth_obj)
        try:
            bpy.ops.object.modifier_move_to_index(modifier=disp.name, index=0)
        except Exception:
            pass
        apply_modifier(cloth_obj, disp.name)

    # 5b. Restore shape keys (chest_size, hips_size, waist, build) onto decimated PS1 meshes
    restore_shapekeys_via_bvh(body, sk_snaps["body"])
    restore_shapekeys_via_bvh(top, sk_snaps["outfit_top"])
    restore_shapekeys_via_bvh(bottom, sk_snaps["outfit_bottom"])
    restore_shapekeys_via_bvh(shoes, sk_snaps["shoes"])

    # Ensure smooth vertex normals (so normal-outline shader draws silhouette only;
    # Three.js handles flatShading when Shader is OFF) and limit weights to 4 per vertex
    parts = {
        "body": body,
        "hair": hair,
        "outfit_top": top,
        "outfit_bottom": bottom,
        "shoes": shoes,
    }
    for obj in parts.values():
        for p in obj.data.polygons:
            p.use_smooth = True
        set_active(obj)
        bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
        bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
        bpy.ops.object.mode_set(mode="OBJECT")

    # 6. Project UVs into single 256x256 PS1 atlas
    assign_atlas_uvs(parts, lm)

    # 7. Remove old realistic images/materials and create single PS1 atlas + material
    for obj in parts.values():
        obj.data.materials.clear()
    for img in list(bpy.data.images):
        img.use_fake_user = False
        if img.users == 0:
            bpy.data.images.remove(img)
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat)

    atlas_img = paint_ps1_atlas(hm_id, spec, lm)
    ps1_mat = make_ps1_material(hm_id, atlas_img)
    for obj in parts.values():
        obj.data.materials.append(ps1_mat)

    # 8. Save editable .blend
    os.makedirs(OUT_BLEND_DIR, exist_ok=True)
    blend_out = os.path.join(OUT_BLEND_DIR, f"{hm_id}.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_out)

    # Stats
    part_tris = {k: count_tris(o) for k, o in parts.items()}
    total_tris = sum(part_tris.values())

    # 9. Export GLB if requested
    glb_kb = 0.0
    if export_glb:
        os.makedirs(OUT_GLB_DIR, exist_ok=True)
        glb_out = os.path.join(OUT_GLB_DIR, f"{hm_id}.glb")
        actions = prepare_nla_actions(armature)
        bpy.ops.object.select_all(action="DESELECT")
        armature.select_set(True)
        for obj in parts.values():
            obj.select_set(True)
        bpy.context.view_layer.objects.active = armature
        bpy.ops.export_scene.gltf(
            filepath=glb_out,
            export_format="GLB",
            use_selection=True,
            export_apply=False,
            export_yup=True,
            export_animations=True,
            export_animation_mode="NLA_TRACKS",
            export_nla_strips=True,
            export_nla_strips_merged_animation_name="",
            export_force_sampling=True,
            export_frame_step=1,
            export_materials="EXPORT",
            export_image_format="AUTO",
            export_skins=True,
            export_morph=True,
            export_morph_normal=True,
            export_all_influences=False,
            export_draco_mesh_compression_enable=False,
        )
        glb_kb = os.path.getsize(glb_out) / 1024.0

    parts_str = ", ".join(f"{k}:{v}" for k, v in part_tris.items())
    print(f"[build_cast_ps1] {hm_id}: {total_tris} tris ({parts_str}) | atlas {TEX_SIZE}x{TEX_SIZE} | glb={glb_kb:.1f} KB")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    export_glb = "--export-glb" in argv
    ids = [a for a in argv if not a.startswith("--")]
    if not ids:
        ids = ["marco", "elena", "devon", "sora", "camila", "viktor"]
    for hm_id in ids:
        build_one(hm_id, export_glb=export_glb)


if __name__ == "__main__":
    main()
