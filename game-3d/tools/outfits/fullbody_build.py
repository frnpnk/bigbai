#!/usr/bin/env python3
"""
Build realistic 3D housemate models for AI Big Brother using MPFB2 + MakeHuman CC0 assets.

Outputs:
  /workspace/pixel-sprites/characters_realistic/{marco,elena,devon,sora,camila,viktor}.blend

Each character has:
  - Realistic human proportions & distinct face/build via MPFB2 macro & facial morph targets
  - Separate named meshes skinned to the same 'game_engine' armature:
      body (head/neck/hands/visible arms only; covered torso/pelvis/legs removed),
      eyes, eyebrows, hair, outfit_top, outfit_bottom, shoes
  - 11 looping animations at 24 fps:
      idle, walk, sit, sleep, cook, chat, whisper, argue, flirt, hug, interact
"""

import bpy
import bmesh
import math
import os
import sys
import numpy as np
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService
from bl_ext.user_default.mpfb.services.assetservice import AssetService
from bl_ext.user_default.mpfb.services.locationservice import LocationService


OUT_DIR = "/workspace/outfits/regen"
FPS = 24

# ---------------------------------------------------------------------------
# Color helpers
# ---------------------------------------------------------------------------
def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4

def hex_to_rgba(hex_str, alpha=1.0):
    h = hex_str.lstrip("#")
    r = srgb_to_linear(int(h[0:2], 16) / 255.0)
    g = srgb_to_linear(int(h[2:4], 16) / 255.0)
    b = srgb_to_linear(int(h[4:6], 16) / 255.0)
    return (r, g, b, alpha)

def hex_to_srgb_tuple(hex_str):
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0)

# ---------------------------------------------------------------------------
# Cast Specifications
# ---------------------------------------------------------------------------
CAST = [
    {
        "id": "marco",
        "name": "Marco",
        "macro": {
            "gender": 1.0, "age": 0.51, "muscle": 0.64, "weight": 0.54,
            "height": 0.52, "proportions": 0.52, "cupsize": 0.5, "firmness": 0.5,
            "race": {"caucasian": 0.72, "asian": 0.10, "african": 0.18},
        },
        "targets": {
            "head/head-rectangular.target.gz": 0.25,
            "chin/chin-width-incr.target.gz": 0.25,
            "nose/nose-width1-incr.target.gz": 0.15,
            "mouth/mouth-angles-up.target.gz": 0.20,
        },
        "skin": "#d89c72",
        "lips": "#b57256",
        "hair_asset": "short02",
        "hair_color": "#2c1e16",
        "brow_asset": "eyebrow003",
        "brow_color": "#261912",
        "eye_tint": "#5c3d28",
        "top_asset": "toigo_fisherman_sweater",
        "top_color": "#d97706",
        "top_accent": "#fef3c7",
        "top_jacket_only": False,
        "bottom_asset": "cortu_cargo_pants",
        "bottom_color": "#2d3748",
        "shoes_asset": "shoes03",
        "shoes_color": "#2a2626",
    },
    {
        "id": "elena",
        "name": "Elena",
        "macro": {
            "gender": 0.0, "age": 0.50, "muscle": 0.40, "weight": 0.44,
            "height": 0.58, "proportions": 0.55, "cupsize": 0.50, "firmness": 0.55,
            "race": {"caucasian": 0.88, "asian": 0.06, "african": 0.06},
        },
        "targets": {
            "head/head-oval.target.gz": 0.30,
            "cheek/l-cheek-bones-incr.target.gz": 0.25,
            "cheek/r-cheek-bones-incr.target.gz": 0.25,
            "mouth/mouth-cupidsbow-incr.target.gz": 0.25,
            "mouth/mouth-angles-up.target.gz": 0.22,
        },
        "skin": "#f0cab3",
        "lips": "#c86878",
        "hair_asset": "long01",
        "hair_color": "#c08457",
        "brow_asset": "eyebrow005",
        "brow_color": "#875a38",
        "eye_tint": "#3d6b8c",
        "top_asset": "toigo_halter_dress_knee_length",
        "top_color": "#db2777",
        "top_accent": "#fbcfe8",
        "top_jacket_only": False,
        "bottom_asset": "toigo_wool_pants",
        "bottom_color": "#1f2937",
        "bottom_leggings_shrink": True,
        "shoes_asset": "toigo_ankle_boots_female",
        "shoes_color": "#1f2937",
    },
    {
        "id": "devon",
        "name": "Devon",
        "macro": {
            "gender": 1.0, "age": 0.54, "muscle": 0.56, "weight": 0.48,
            "height": 0.56, "proportions": 0.55, "cupsize": 0.5, "firmness": 0.5,
            "race": {"african": 0.85, "caucasian": 0.10, "asian": 0.05},
        },
        "targets": {
            "head/head-diamond.target.gz": 0.20,
            "mouth/mouth-angles-up.target.gz": 0.18,
            "chin/chin-height-incr.target.gz": 0.15,
        },
        "skin": "#7a4b32",
        "lips": "#623828",
        "hair_asset": "afro01",
        "hair_color": "#1a1514",
        "brow_asset": "eyebrow001",
        "brow_color": "#181312",
        "eye_tint": "#3b281c",
        "top_asset": "toigo_fisherman_sweater",
        "top_color": "#0284c7",
        "top_accent": "#bae6fd",
        "top_jacket_only": False,
        "bottom_asset": "toigo_wool_pants",
        "bottom_color": "#334155",
        "shoes_asset": "shoes02",
        "shoes_color": "#1e293b",
    },
    {
        "id": "sora",
        "name": "Sora",
        "macro": {
            "gender": 0.0, "age": 0.48, "muscle": 0.40, "weight": 0.42,
            "height": 0.55, "proportions": 0.48, "cupsize": 0.42, "firmness": 0.55,
            "race": {"asian": 0.88, "caucasian": 0.10, "african": 0.02},
        },
        "targets": {
            "head/head-invertedtriangular.target.gz": 0.22,
            "chin/chin-width-decr.target.gz": 0.20,
            "eyebrows/eyebrows-angle-up.target.gz": 0.15,
        },
        "skin": "#f3d2be",
        "lips": "#c6757f",
        "hair_asset": "bob02",
        "hair_color": "#1e1b4b",
        "brow_asset": "eyebrow006",
        "brow_color": "#1e1b4b",
        "eye_tint": "#262338",
        "top_asset": "toigo_female_double-breasted_suit",
        "top_color": "#7c3aed",
        "top_accent": "#e9d5ff",
        "top_jacket_only": True,
        "bottom_asset": "toigo_wool_pants",
        "bottom_color": "#18181b",
        "shoes_asset": "toigo_ankle_boots_female",
        "shoes_color": "#18181b",
    },
    {
        "id": "camila",
        "name": "Camila",
        "macro": {
            "gender": 0.0, "age": 0.50, "muscle": 0.54, "weight": 0.48,
            "height": 0.52, "proportions": 0.52, "cupsize": 0.52, "firmness": 0.55,
            "race": {"caucasian": 0.52, "african": 0.28, "asian": 0.20},
        },
        "targets": {
            "cheek/l-cheek-bones-incr.target.gz": 0.28,
            "cheek/r-cheek-bones-incr.target.gz": 0.28,
            "mouth/mouth-angles-up.target.gz": 0.20,
            "nose/nose-curve-convex.target.gz": 0.12,
        },
        "skin": "#c88c64",
        "lips": "#a65452",
        "hair_asset": "ponytail01",
        "hair_color": "#3b1d14",
        "brow_asset": "eyebrow004",
        "brow_color": "#361a12",
        "eye_tint": "#4f321e",
        "top_asset": "toigo_keyhole_tank_top",
        "top_color": "#e11d48",
        "top_accent": "#fecdd3",
        "top_jacket_only": False,
        "bottom_asset": "toigo_wool_pants",
        "bottom_color": "#1e293b",
        "shoes_asset": "shoes05",
        "shoes_color": "#1f2937",
    },
    {
        "id": "viktor",
        "name": "Viktor",
        "macro": {
            "gender": 1.0, "age": 0.56, "muscle": 0.80, "weight": 0.56,
            "height": 0.58, "proportions": 0.58, "cupsize": 0.5, "firmness": 0.5,
            "race": {"caucasian": 0.94, "asian": 0.06, "african": 0.0},
        },
        "targets": {
            "head/head-rectangular.target.gz": 0.35,
            "chin/chin-width-incr.target.gz": 0.35,
            "chin/chin-prominent-incr.target.gz": 0.25,
            "eyebrows/eyebrows-angle-down.target.gz": 0.22,
        },
        "skin": "#e8bba0",
        "lips": "#c28472",
        "hair_asset": "short03",
        "hair_color": "#855e36",
        "brow_asset": "eyebrow002",
        "brow_color": "#6b4a2a",
        "eye_tint": "#4a6b53",
        "top_asset": "toigo_male_double-breasted_suit",
        "top_color": "#15803d",
        "top_accent": "#dcfce7",
        "top_jacket_only": True,
        "bottom_asset": "toigo_wool_pants",
        "bottom_color": "#1c1917",
        "shoes_asset": "toigo_ankle_boots_male",
        "shoes_color": "#1c1917",
    },
]

# ---------------------------------------------------------------------------
# Material & Texture helpers
# ---------------------------------------------------------------------------
def make_principled_mat(name, hex_color, roughness=0.78, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = hex_to_rgba(hex_color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat

def get_first_diffuse_image(obj):
    for m in obj.data.materials:
        if not m or not m.use_nodes:
            continue
        for n in m.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image:
                if "diff" in n.name.lower() or "diff" in n.image.name.lower() or "eye" in n.image.name.lower():
                    return n.image
        for n in m.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image:
                return n.image
    return None

def make_tinted_alpha_image(src_img, new_name, hex_color, max_size=512, preserve_luma=True):
    """Resize and tint an RGBA texture cleanly, pack into blend."""
    img = src_img.copy()
    img.name = new_name
    w, h = img.size[0], img.size[1]
    if max(w, h) > max_size:
        scale = max_size / float(max(w, h))
        img.scale(max(32, int(w * scale)), max(32, int(h * scale)))
    w, h = img.size[0], img.size[1]
    px = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
    tr, tg, tb = hex_to_srgb_tuple(hex_color)
    if preserve_luma:
        luma = 0.299 * px[:, :, 0] + 0.587 * px[:, :, 1] + 0.114 * px[:, :, 2]
        # Normalize luma into [0.55, 1.15] so hair strands have subtle depth without turning black
        luma_norm = np.clip(0.55 + 0.60 * luma, 0.40, 1.15)
        px[:, :, 0] = np.clip(tr * luma_norm, 0.0, 1.0)
        px[:, :, 1] = np.clip(tg * luma_norm, 0.0, 1.0)
        px[:, :, 2] = np.clip(tb * luma_norm, 0.0, 1.0)
    else:
        px[:, :, 0] = tr
        px[:, :, 1] = tg
        px[:, :, 2] = tb
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img

def make_textured_mat(name, image, alpha_clip=False, roughness=0.65):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = image
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha_clip:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        mat.blend_method = "CLIP" if hasattr(mat, "blend_method") else "HASHED"
        if hasattr(mat, "alpha_threshold"):
            mat.alpha_threshold = 0.42
        mat.use_backface_culling = False
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat

def make_eye_mat(src_img, name, iris_hex):
    """Create a clean 256x256 eye texture keeping white sclera & dark pupil with tinted iris."""
    img = src_img.copy()
    img.name = name + "_tex"
    if max(img.size[0], img.size[1]) > 256:
        img.scale(256, 256)
    w, h = img.size[0], img.size[1]
    px = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
    tr, tg, tb = hex_to_srgb_tuple(iris_hex)
    luma = 0.299 * px[:, :, 0] + 0.587 * px[:, :, 1] + 0.114 * px[:, :, 2]
    # Iris pixels are mid-tone (neither near-white sclera nor near-black pupil)
    iris_mask = (luma > 0.08) & (luma < 0.72)
    factor = np.clip(luma / 0.42, 0.35, 1.25)
    px[iris_mask, 0] = np.clip(tr * factor[iris_mask], 0.0, 1.0)
    px[iris_mask, 1] = np.clip(tg * factor[iris_mask], 0.0, 1.0)
    px[iris_mask, 2] = np.clip(tb * factor[iris_mask], 0.0, 1.0)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return make_textured_mat(name, img, alpha_clip=False, roughness=0.18)

# ---------------------------------------------------------------------------
# Geometry cleanup & decimation helpers
# ---------------------------------------------------------------------------
def strip_suit_pants(obj):
    """Remove lower-body trouser islands from a full double-breasted suit mesh, keeping only the jacket."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    visited = set()
    to_delete = []
    for v in bm.verts:
        if v.index in visited:
            continue
        stack = [v]
        comp = []
        while stack:
            cur = stack.pop()
            if cur.index in visited:
                continue
            visited.add(cur.index)
            comp.append(cur)
            for e in cur.link_edges:
                ov = e.other_vert(cur)
                if ov.index not in visited:
                    stack.append(ov)
        min_z = min(c.co.z for c in comp)
        if min_z < 0.45:
            to_delete.extend(comp)
    if to_delete:
        bmesh.ops.delete(bm, geom=to_delete, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

def assign_jacket_accent_material(obj, jacket_mat, accent_mat):
    """Color inner collar/shirt islands of a double-breasted jacket with the accent color."""
    obj.data.materials.clear()
    obj.data.materials.append(jacket_mat)
    obj.data.materials.append(accent_mat)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    visited = set()
    comps = []
    for v in bm.verts:
        if v.index in visited:
            continue
        stack = [v]
        comp = []
        while stack:
            cur = stack.pop()
            if cur.index in visited:
                continue
            visited.add(cur.index)
            comp.append(cur)
            for e in cur.link_edges:
                ov = e.other_vert(cur)
                if ov.index not in visited:
                    stack.append(ov)
        comps.append(comp)
    # Main jacket body is the largest component; collar/inner-shirt islands near neck (z > 1.22, smaller) get accent
    comps.sort(key=len, reverse=True)
    accent_verts = set()
    for comp in comps[1:]:
        zs = [c.co.z for c in comp]
        if min(zs) > 1.20 and len(comp) > 100:
            for c in comp:
                accent_verts.add(c.index)
    for f in bm.faces:
        if all(v.index in accent_verts for v in f.verts):
            f.material_index = 1
        else:
            f.material_index = 0
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

def shrink_leggings_under_dress(obj):
    """Nudge upper waist/hip/thigh of leggings inward along normals so they never clip through the dress."""
    mesh = obj.data
    for v in mesh.vertices:
        if v.co.z > 0.46:
            t = min(1.0, (v.co.z - 0.46) / 0.14)
            v.co -= v.normal * (0.022 * t)
    mesh.update()

def remove_helpers_and_covered_body(body_obj, clothing_objs):
    """
    1. Keep only vertices in the 'body' vertex group (removes MakeHuman HelperGeometry/JointCubes).
    2. Delete body faces that are covered by clothing/shoes (prevents poke-through, slashes tris,
       and guarantees zero anatomical torso/pelvis geometry under clothes).
    """
    # Remove any Mask modifiers first
    for m in list(body_obj.modifiers):
        if m.type == "MASK":
            body_obj.modifiers.remove(m)

    # Identify vertices in 'body' group
    body_vg = body_obj.vertex_groups.get("body")
    body_vg_idx = body_vg.index if body_vg else -1
    in_body = set()
    if body_vg_idx >= 0:
        for v in body_obj.data.vertices:
            for g in v.groups:
                if g.group == body_vg_idx and g.weight > 0.5:
                    in_body.add(v.index)
                    break

    # Build BVHTrees for clothing meshes (in object/world space - all at origin)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    bvhs = []
    for cobj in clothing_objs:
        bm_c = bmesh.new()
        bm_c.from_mesh(cobj.data)
        bm_c.transform(cobj.matrix_world)
        bvhs.append((BVHTree.FromBMesh(bm_c), cobj.name))
        bm_c.free()

    bm = bmesh.new()
    bm.from_mesh(body_obj.data)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    # Step 1: delete non-body helper vertices
    if in_body:
        non_body = [v for v in bm.verts if v.index not in in_body]
        if non_body:
            bmesh.ops.delete(bm, geom=non_body, context="VERTS")
        bm.verts.ensure_lookup_table()
        bm.faces.ensure_lookup_table()

    # Compute head/neck threshold (~81% of body height so face/neck are NEVER deleted)
    max_z = max(v.co.z for v in bm.verts)
    head_safe_z = max_z * 0.815

    # Step 2: mark body vertices covered by clothing (generous tolerance so shoulders/elbows never poke through)
    covered = set()
    for v in bm.verts:
        co = body_obj.matrix_world @ v.co
        if co.z >= head_safe_z:
            continue
        # Never delete hands (far lateral X past wrists in A-pose)
        if abs(co.x) > 0.42 and co.z > max_z * 0.48:
            continue
        for bvh, cname in bvhs:
            loc, norm, idx, dist = bvh.find_nearest(co, 0.12)
            if loc is not None:
                to_v = co - loc
                signed = to_v.dot(norm)
                if signed < 0.018 and dist < 0.095:
                    covered.add(v.index)
                    break

    # Only keep a 1-ring overlap near collar/cuffs/ankles, never on shoulders/torso
    safe_covered = set(covered)
    for v in bm.verts:
        if v.index in covered and (v.co.z > max_z * 0.77 or abs(v.co.x) > 0.36 or v.co.z < 0.15):
            for e in v.link_edges:
                if e.other_vert(v).index not in covered:
                    safe_covered.discard(v.index)
                    break

    del_faces = [f for f in bm.faces if all(v.index in safe_covered for v in f.verts)]
    if del_faces:
        bmesh.ops.delete(bm, geom=del_faces, context="FACES")

    # Clean up loose verts
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")

    bm.to_mesh(body_obj.data)
    bm.free()
    body_obj.data.update()

def assign_body_and_lip_materials(body_obj, skin_mat, lip_mat):
    body_obj.data.materials.clear()
    body_obj.data.materials.append(skin_mat)
    body_obj.data.materials.append(lip_mat)

    # Color lip region subtly based on MakeHuman face coordinates (front center below nose)
    zs = [v.co.z for v in body_obj.data.vertices]
    max_z = max(zs)
    min_y = min(v.co.y for v in body_obj.data.vertices if v.co.z > max_z * 0.85)
    # Mouth is around 88.5%..90.3% of height, frontmost Y, |X| < 0.032
    lip_z_lo = max_z * 0.878
    lip_z_hi = max_z * 0.896
    for p in body_obj.data.polygons:
        c = p.center
        if (lip_z_lo <= c.z <= lip_z_hi) and (abs(c.x) < 0.028) and (c.y < min_y + 0.032):
            p.material_index = 1
        else:
            p.material_index = 0

def decimate_if_heavy(obj, max_tris):
    tris = sum(len(f.vertices) - 2 for f in obj.data.polygons)
    if tris <= max_tris:
        return
    ratio = max(0.25, float(max_tris) / float(tris))
    # Temporarily place decimate BEFORE armature modifier so we apply only decimate
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    mod = obj.modifiers.new(name="GameDecimate", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = False
    # Move decimate to top of modifier stack
    while obj.modifiers[0] != mod:
        bpy.ops.object.modifier_move_up(modifier=mod.name)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.select_set(False)


MORPH_NAMES = ("chest_size", "hips_size", "waist", "build")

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

def compute_mpfb_morph_snapshots(basemesh, target_objs, rig, is_female):
    """
    Compute realistic MPFB2 morph deltas (chest_size, hips_size, waist, build) on basemesh
    and refitted clothing meshes via HumanService.refit() BEFORE grounding/stripping/decimation.
    Returns dict: obj.name -> {"verts": (N,3) float64, "tris": list[(i0,i1,i2)], "deltas": {mname: (N,3) float64}}
    """
    tdir = LocationService.get_mpfb_data("targets")
    sex = "female" if is_female else "male"
    recipes = {
        "chest_size": (
            [
                ("breast/female-young-averagemuscle-averageweight-maxcup-averagefirmness.target.gz", 0.42),
                ("torso/measure-bust-circ-incr.target.gz", 0.20),
            ]
            if is_female else
            [
                ("torso/torso-muscle-pectoral-incr.target.gz", 0.60),
                ("torso/measure-frontchest-dist-incr.target.gz", 0.30),
                ("torso/torso-scale-depth-incr.target.gz", 0.22),
            ]
        ),
        "hips_size": [
            ("buttocks/buttocks-volume-incr.target.gz", 0.55),
            ("hip/hip-scale-horiz-incr.target.gz", 0.38),
            ("hip/hip-scale-depth-incr.target.gz", 0.32),
            ("torso/measure-hips-circ-incr.target.gz", 0.20),
        ],
        "waist": [
            ("torso/measure-waist-circ-incr.target.gz", 0.55),
            ("stomach/stomach-tone-decr.target.gz", 0.22),
        ],
        "build": [
            (f"macrodetails/universal-{sex}-young-maxmuscle-maxweight.target.gz", 0.28),
        ],
    }

    # Reference heights (in pre-ground coordinates) for sole anchoring and head/neck fade
    neck_bone = rig.data.bones.get("neck_01")
    neck_z = neck_bone.head_local.z if neck_bone else 1.40
    shoes_obj = next((o for o in target_objs if o.name == "shoes"), None)
    sole_z = min(v.co.z for v in shoes_obj.data.vertices) if shoes_obj else min(v.co.z for v in basemesh.data.vertices)

    all_objs = [basemesh] + list(target_objs)
    snapshots = {}
    for o in all_objs:
        o.data.calc_loop_triangles()
        verts = np.array([v.co[:] for v in o.data.vertices], dtype=np.float64)
        tris = [tuple(lt.vertices) for lt in o.data.loop_triangles]
        snapshots[o.name] = {"verts": verts, "tris": tris, "deltas": {}}

    for mname in MORPH_NAMES:
        # Remove any existing shape keys on basemesh
        if basemesh.data.shape_keys:
            for kb in list(basemesh.data.shape_keys.key_blocks)[::-1]:
                basemesh.shape_key_remove(kb)

        loaded = []
        for idx, (rel_p, weight) in enumerate(recipes[mname]):
            full_p = os.path.join(tdir, rel_p)
            if os.path.exists(full_p):
                sk_name = f"_tmp_{mname}_{idx}"
                TargetService.load_target(basemesh, full_p, weight=weight, name=sk_name)
                loaded.append((sk_name, weight))
            else:
                print(f"  [morph] WARNING missing target: {rel_p}")

        bpy.context.view_layer.update()
        HumanService.refit(basemesh)
        bpy.context.view_layer.update()

        # Compute basemesh delta from loaded shape keys
        base_v = snapshots[basemesh.name]["verts"]
        bm_delta = np.zeros_like(base_v)
        if basemesh.data.shape_keys:
            kbs = basemesh.data.shape_keys.key_blocks
            for sk_name, w in loaded:
                kb = kbs.get(sk_name)
                if kb is not None:
                    sk_v = np.array([p.co[:] for p in kb.data], dtype=np.float64)
                    bm_delta += w * (sk_v - base_v)

        # Damp soles (z < sole_z + 0.08) and above neck for 'build' so feet stay grounded & face/hair never drift
        def damp_delta(verts, delta):
            out = delta.copy()
            zs = verts[:, 2]
            sole_fade = np.clip((zs - (sole_z + 0.015)) / 0.08, 0.0, 1.0)
            out *= sole_fade[:, None]
            if mname == "build":
                head_fade = np.clip(((neck_z + 0.02) - zs) / 0.08, 0.0, 1.0)
                out *= head_fade[:, None]
            return out

        snapshots[basemesh.name]["deltas"][mname] = damp_delta(base_v, bm_delta)

        for o in target_objs:
            rest_v = snapshots[o.name]["verts"]
            new_v = np.array([v.co[:] for v in o.data.vertices], dtype=np.float64)
            snapshots[o.name]["deltas"][mname] = damp_delta(rest_v, new_v - rest_v)

        # Clean up temporary shape keys on basemesh and restore clothing vertices to rest
        if basemesh.data.shape_keys:
            for kb in list(basemesh.data.shape_keys.key_blocks)[::-1]:
                basemesh.shape_key_remove(kb)
        for o in target_objs:
            rest_v = snapshots[o.name]["verts"]
            for i, v in enumerate(o.data.vertices):
                v.co.x = rest_v[i, 0]
                v.co.y = rest_v[i, 1]
                v.co.z = rest_v[i, 2]
            o.data.update()
        bpy.context.view_layer.update()

    return snapshots

def apply_morph_snapshots_via_bvh(obj, snap, z_shift=0.0):
    """Project pre-decimation morph deltas onto obj's current geometry via BVHTree barycentric interpolation."""
    src_verts_np = snap["verts"].copy()
    src_verts_np[:, 2] += z_shift
    src_vecs = [Vector(v) for v in src_verts_np]
    tris = snap["tris"]
    bvh = BVHTree.FromPolygons(src_vecs, tris)

    # Clear existing shape keys if any
    if obj.data.shape_keys:
        for kb in list(obj.data.shape_keys.key_blocks)[::-1]:
            obj.shape_key_remove(kb)

    # Precompute closest triangle + barycentric weights for every target vertex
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
    for mname in MORPH_NAMES:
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

def ground_character(rig, meshes):
    """Shift all armature edit bones and all mesh vertices in Z so shoe soles sit at Z = 0.0 with origins at (0,0,0)."""
    bpy.context.view_layer.update()
    min_z = 999.0
    for m in meshes:
        if m.name == "shoes":
            for v in m.data.vertices:
                if v.co.z < min_z:
                    min_z = v.co.z
    if min_z > 900.0:
        min_z = min(v.co.z for v in meshes[0].data.vertices)
    dz = -min_z
    if abs(dz) > 1e-4:
        # Shift all mesh vertices in local space
        for m in meshes:
            for v in m.data.vertices:
                v.co.z += dz
            m.data.update()
        # Shift all armature edit bones in local space so bones stay 100% aligned with mesh!
        bpy.ops.object.select_all(action="DESELECT")
        rig.select_set(True)
        bpy.context.view_layer.objects.active = rig
        bpy.ops.object.mode_set(mode="EDIT")
        for eb in rig.data.edit_bones:
            eb.head.z += dz
            eb.tail.z += dz
        bpy.ops.object.mode_set(mode="OBJECT")
        rig.select_set(False)
        bpy.context.view_layer.update()
    return dz

def normalize_skin_weights(meshes):
    """Limit vertex influences to 4 (glTF max) and normalize weights so Three.js skinning matches Blender."""
    for m in meshes:
        m.data.name = m.name
        bpy.ops.object.select_all(action="DESELECT")
        m.select_set(True)
        bpy.context.view_layer.objects.active = m
        if m.vertex_groups:
            bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
            bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
        m.select_set(False)

# ---------------------------------------------------------------------------
# Character-Space Bone Posing & 11 Animations
# ---------------------------------------------------------------------------
# In Blender armature space:
#   +X = character's left,  -Y = character's front,  +Z = up.
# Right-hand rule:
#   rot_x (+): +Z -> -Y (torso/head lean forward); -Z -> +Y (leg swings backward)
#   rot_y (+): +X -> +Z (left arm raises up); -X -> -Z (right arm lowers down)
#   rot_z (+): -Y -> +X (turns/yaws toward character's left)

def set_bone_char_rot(rig, bone_name, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    """Apply an armature-space Euler rotation (degrees) to a pose bone cleanly."""
    pb = rig.pose.bones.get(bone_name)
    if not pb:
        return
    pb.rotation_mode = "QUATERNION"
    r_char = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ").to_matrix()
    m_rest = pb.bone.matrix_local.to_3x3()
    r_local = m_rest.transposed() @ r_char @ m_rest
    pb.rotation_quaternion = r_local.to_quaternion()

def set_bone_char_loc(rig, bone_name, dx=0.0, dy=0.0, dz=0.0):
    """Apply an armature-space translation (meters) to a pose bone (e.g., pelvis)."""
    pb = rig.pose.bones.get(bone_name)
    if not pb:
        return
    m_rest = pb.bone.matrix_local.to_3x3()
    pb.location = m_rest.transposed() @ Vector((dx, dy, dz))

def reset_pose(rig):
    for pb in rig.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)

def apply_relaxed_arms(rig, l_extra=(0,0,0), r_extra=(0,0,0), l_elbow=(0,0,0), r_elbow=(0,0,0)):
    """Bring MPFB2 A-pose arms down to a natural resting posture plus optional offsets."""
    # Right-hand rule around +Y (back): +Y moves +X (left arm) DOWN toward -Z; -Y moves -X (right arm) DOWN toward -Z
    set_bone_char_rot(rig, "clavicle_l", 0, 4, 0)
    set_bone_char_rot(rig, "clavicle_r", 0, -4, 0)
    set_bone_char_rot(rig, "upperarm_l", -4 + l_extra[0], 34 + l_extra[1], 4 + l_extra[2])
    set_bone_char_rot(rig, "upperarm_r", -4 + r_extra[0], -34 + r_extra[1], -4 + r_extra[2])
    set_bone_char_rot(rig, "lowerarm_l", -12 + l_elbow[0], 6 + l_elbow[1], 6 + l_elbow[2])
    set_bone_char_rot(rig, "lowerarm_r", -12 + r_elbow[0], -6 + r_elbow[1], -6 + r_elbow[2])

def key_all_used_bones(rig, frame, bone_names):
    for bn in bone_names:
        pb = rig.pose.bones.get(bn)
        if not pb:
            continue
        pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
        if bn in ("Root", "pelvis"):
            pb.keyframe_insert(data_path="location", frame=frame)

CORE_BONES = [
    "Root", "pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head",
    "clavicle_l", "upperarm_l", "lowerarm_l", "hand_l",
    "clavicle_r", "upperarm_r", "lowerarm_r", "hand_r",
    "thigh_l", "calf_l", "foot_l",
    "thigh_r", "calf_r", "foot_r",
]

def build_action(rig, name, num_frames, pose_fn):
    """Sample pose_fn(t) over [0, 1] across num_frames (1..num_frames+1, looping cleanly)."""
    act = bpy.data.actions.new(name=name)
    act.use_fake_user = True
    if not rig.animation_data:
        rig.animation_data_create()
    rig.animation_data.action = act

    # Sample every 3 frames (or every 2 for walk) for crisp smooth curves
    step = 2 if name == "walk" else 4
    frames = list(range(1, num_frames + 1, step))
    if frames[-1] != num_frames + 1:
        frames.append(num_frames + 1)

    for f in frames:
        t = ((f - 1) % num_frames) / float(num_frames)
        reset_pose(rig)
        pose_fn(rig, t)
        key_all_used_bones(rig, f, CORE_BONES)

    # Set smooth bezier interpolation
    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = "AUTO_CLAMPED"
            kp.handle_right_type = "AUTO_CLAMPED"
    return act

# --- Pose functions (t in [0, 1), periodic) ---
def pose_idle(rig, t):
    s = math.sin(2 * math.pi * t)
    c = math.cos(2 * math.pi * t)
    set_bone_char_loc(rig, "pelvis", 0.008 * s, 0.0, -0.006 * (1 - c))
    set_bone_char_rot(rig, "pelvis", 0, 1.5 * s, 2.0 * s)
    set_bone_char_rot(rig, "spine_01", 1.5 * s, -1.0 * s, -1.0 * s)
    set_bone_char_rot(rig, "spine_02", 2.0 * s, 0, 0)
    set_bone_char_rot(rig, "spine_03", 1.5 * s, 0, -1.5 * s)
    set_bone_char_rot(rig, "neck_01", -1.0 * s, 0, 2.0 * c)
    set_bone_char_rot(rig, "head", -1.5 * s, 2.0 * s, 4.0 * c)
    apply_relaxed_arms(
        rig,
        l_extra=(2 * s, 1.5 * s, 0),
        r_extra=(-2 * s, -1.5 * s, 0),
        l_elbow=(-4 * s, 0, 0),
        r_elbow=(4 * s, 0, 0),
    )

def pose_walk(rig, t):
    a = 2 * math.pi * t
    s = math.sin(a)
    c = math.cos(a)
    bob = -0.032 * abs(s)
    set_bone_char_loc(rig, "pelvis", 0.015 * s, 0.0, bob)
    set_bone_char_rot(rig, "pelvis", 3.0, 3.0 * s, -6.0 * s)
    set_bone_char_rot(rig, "spine_01", 3.0, -1.5 * s, 4.0 * s)
    set_bone_char_rot(rig, "spine_02", 2.0, -1.5 * s, 5.0 * s)
    set_bone_char_rot(rig, "spine_03", 1.5, 0, 4.0 * s)
    set_bone_char_rot(rig, "neck_01", -2.0, 0, -3.0 * s)
    set_bone_char_rot(rig, "head", -2.0, 0, -3.0 * s)

    # Legs: negative rx swings thigh forward; positive rx bends calf backward
    l_thigh = -26.0 * s
    r_thigh = 26.0 * s
    l_knee = max(0.0, 42.0 * math.sin(a - 0.65)) + 6.0
    r_knee = max(0.0, 42.0 * math.sin(a + math.pi - 0.65)) + 6.0
    set_bone_char_rot(rig, "thigh_l", l_thigh, 0, 0)
    set_bone_char_rot(rig, "calf_l", l_knee, 0, 0)
    set_bone_char_rot(rig, "foot_l", -0.35 * l_thigh - 0.25 * l_knee, 0, 0)
    set_bone_char_rot(rig, "thigh_r", r_thigh, 0, 0)
    set_bone_char_rot(rig, "calf_r", r_knee, 0, 0)
    set_bone_char_rot(rig, "foot_r", -0.35 * r_thigh - 0.25 * r_knee, 0, 0)

    # Opposite arm swing (negative rx swings arm forward)
    apply_relaxed_arms(
        rig,
        l_extra=(24.0 * s, 2.0, 0),
        r_extra=(-24.0 * s, -2.0, 0),
        l_elbow=(-16.0 - 12.0 * max(0.0, -s), 0, 0),
        r_elbow=(-16.0 - 12.0 * max(0.0, s), 0, 0),
    )

def pose_sit(rig, t):
    s = math.sin(2 * math.pi * t)
    # Match old Marco sit pelvis drop (~0.32m down so thighs rest cleanly on sofa/chair)
    set_bone_char_loc(rig, "pelvis", 0.0, 0.05, -0.34)
    set_bone_char_rot(rig, "pelvis", -6.0, 0, 0)
    set_bone_char_rot(rig, "spine_01", 4.0, 0, 0)
    set_bone_char_rot(rig, "spine_02", 4.0 + 1.5 * s, 0, 0)
    set_bone_char_rot(rig, "spine_03", 2.0 + 1.5 * s, 0, 0)
    set_bone_char_rot(rig, "neck_01", -2.0, 0, 2.5 * s)
    set_bone_char_rot(rig, "head", -2.0, 2.0 * s, 4.0 * s)

    # Thighs forward ~84 deg, shins bent down ~86 deg
    set_bone_char_rot(rig, "thigh_l", -84.0, -4.0, 6.0)
    set_bone_char_rot(rig, "calf_l", 86.0, 0, 0)
    set_bone_char_rot(rig, "foot_l", -4.0, 0, 0)
    set_bone_char_rot(rig, "thigh_r", -84.0, 4.0, -6.0)
    set_bone_char_rot(rig, "calf_r", 86.0, 0, 0)
    set_bone_char_rot(rig, "foot_r", -4.0, 0, 0)

    # Hands resting relaxed toward lap
    apply_relaxed_arms(
        rig,
        l_extra=(-18.0, -2.0, 10.0),
        r_extra=(-18.0, 2.0, -10.0),
        l_elbow=(-36.0 + 2.0 * s, 0, -14.0),
        r_elbow=(-36.0 - 2.0 * s, 0, 14.0),
    )

def pose_sleep(rig, t):
    s = math.sin(2 * math.pi * t)
    # Lie supine along X axis (head toward -X, feet toward +X, matching old Marco bed orientation)
    # Rotate pelvis +90 deg around Y (brings +Z head to +X) -> -90 deg around Y brings +Z head to -X!
    set_bone_char_loc(rig, "pelvis", -0.05, 0.0, -0.52)
    set_bone_char_rot(rig, "pelvis", 0.0, -90.0, 0.0)
    set_bone_char_rot(rig, "spine_02", 2.0 * s, 0, 0)
    set_bone_char_rot(rig, "spine_03", 2.5 * s, 0, 0)
    set_bone_char_rot(rig, "head", 4.0, 6.0, 8.0)
    set_bone_char_rot(rig, "thigh_l", -8.0, -3.0, 0)
    set_bone_char_rot(rig, "calf_l", 12.0, 0, 0)
    set_bone_char_rot(rig, "thigh_r", -5.0, 3.0, 0)
    set_bone_char_rot(rig, "calf_r", 8.0, 0, 0)
    apply_relaxed_arms(
        rig,
        l_extra=(-6.0, -4.0, 6.0),
        r_extra=(-10.0, 4.0, -6.0),
        l_elbow=(-24.0, 0, -18.0),
        r_elbow=(-30.0, 0, 18.0),
    )

def pose_cook(rig, t):
    a = 2 * math.pi * t
    s = math.sin(a)
    c = math.cos(a)
    set_bone_char_rot(rig, "pelvis", 4.0, 0, 2.0 * s)
    set_bone_char_rot(rig, "spine_01", 6.0, 0, -2.0 * s)
    set_bone_char_rot(rig, "spine_02", 6.0, 0, 0)
    set_bone_char_rot(rig, "neck_01", 8.0, 0, 0)
    set_bone_char_rot(rig, "head", 12.0 + 3.0 * s, 0, 3.0 * c)
    # Right hand stirring in a circle, left hand steadying pan
    apply_relaxed_arms(
        rig,
        l_extra=(-38.0, 4.0, 14.0),
        r_extra=(-44.0 + 10.0 * s, -4.0 + 8.0 * c, -14.0),
        l_elbow=(-54.0, 0, -18.0),
        r_elbow=(-62.0 + 12.0 * c, 0, 16.0 + 10.0 * s),
    )

def pose_chat(rig, t):
    a = 2 * math.pi * t
    s = math.sin(a)
    s2 = math.sin(2 * a)
    c = math.cos(a)
    set_bone_char_rot(rig, "pelvis", 0, 2.0 * s, 3.0 * s)
    set_bone_char_rot(rig, "spine_02", 3.0 + 2.0 * c, -2.0 * s, -3.0 * s)
    set_bone_char_rot(rig, "spine_03", 2.0, 0, 4.0 * s)
    set_bone_char_rot(rig, "head", 4.0 * s2, 5.0 * s, 6.0 * c)
    apply_relaxed_arms(
        rig,
        l_extra=(-26.0 - 16.0 * max(0.0, s), 6.0, 12.0),
        r_extra=(-26.0 - 16.0 * max(0.0, -s), -6.0, -12.0),
        l_elbow=(-56.0 - 18.0 * max(0.0, s), 0, -16.0),
        r_elbow=(-56.0 - 18.0 * max(0.0, -s), 0, 16.0),
    )

def pose_whisper(rig, t):
    s = math.sin(2 * math.pi * t)
    set_bone_char_rot(rig, "pelvis", 4.0, 2.0, 6.0)
    set_bone_char_rot(rig, "spine_01", 8.0, 3.0, 4.0)
    set_bone_char_rot(rig, "spine_02", 8.0 + 2.0 * s, 3.0, 4.0)
    set_bone_char_rot(rig, "neck_01", 4.0, 0, -6.0)
    set_bone_char_rot(rig, "head", 4.0 + 2.0 * s, 4.0, -12.0 + 4.0 * s)
    # Right hand raised near mouth, left arm relaxed
    apply_relaxed_arms(
        rig,
        l_extra=(-10.0, -2.0, 6.0),
        r_extra=(-68.0 + 4.0 * s, -10.0, -26.0),
        l_elbow=(-24.0, 0, 0),
        r_elbow=(-96.0 + 4.0 * s, 0, 34.0),
    )

def pose_argue(rig, t):
    a = 2 * math.pi * t
    s = math.sin(a)
    s2 = math.sin(2 * a)
    set_bone_char_rot(rig, "pelvis", 5.0, 2.0 * s, 6.0 * s)
    set_bone_char_rot(rig, "spine_01", 7.0, 0, -4.0 * s)
    set_bone_char_rot(rig, "spine_02", 8.0 + 3.0 * s2, -3.0 * s, -6.0 * s)
    set_bone_char_rot(rig, "head", -4.0 + 4.0 * s2, 6.0 * s, -10.0 * s)
    # Emphatic gesturing & pointing
    apply_relaxed_arms(
        rig,
        l_extra=(-48.0 - 18.0 * s, 14.0, 14.0),
        r_extra=(-64.0 + 20.0 * s, -12.0, -10.0),
        l_elbow=(-56.0 + 14.0 * s2, 0, -10.0),
        r_elbow=(-36.0 - 22.0 * s, 0, 8.0),
    )

def pose_flirt(rig, t):
    s = math.sin(2 * math.pi * t)
    c = math.cos(2 * math.pi * t)
    set_bone_char_loc(rig, "pelvis", 0.025 * s, 0.0, -0.01)
    set_bone_char_rot(rig, "pelvis", -2.0, 5.0 * s, 8.0 * s)
    set_bone_char_rot(rig, "spine_02", 2.0, -5.0 * s, -6.0 * s)
    set_bone_char_rot(rig, "spine_03", 2.0, -3.0 * s, -4.0 * s)
    set_bone_char_rot(rig, "head", 4.0, 10.0 * c, -8.0 * s)
    # One hand on hip, other gently near chin/hair
    apply_relaxed_arms(
        rig,
        l_extra=(-10.0, 14.0, 12.0),
        r_extra=(-54.0 + 6.0 * s, -8.0, -18.0),
        l_elbow=(-66.0, 0, -34.0),
        r_elbow=(-88.0 + 6.0 * c, 0, 26.0),
    )

def pose_hug(rig, t):
    s = math.sin(2 * math.pi * t)
    set_bone_char_rot(rig, "pelvis", 4.0, 2.5 * s, 3.0 * s)
    set_bone_char_rot(rig, "spine_02", 6.0, -2.5 * s, -2.0 * s)
    set_bone_char_rot(rig, "head", 6.0, 8.0 + 3.0 * s, 6.0)
    # Both arms reaching forward & wrapping inward warmly
    apply_relaxed_arms(
        rig,
        l_extra=(-62.0, 14.0, -18.0),
        r_extra=(-62.0, -14.0, 18.0),
        l_elbow=(-56.0 + 4.0 * s, 0, -34.0),
        r_elbow=(-56.0 - 4.0 * s, 0, 34.0),
    )

def pose_interact(rig, t):
    a = 2 * math.pi * t
    s = math.sin(a)
    set_bone_char_rot(rig, "pelvis", 3.0, 0, -4.0)
    set_bone_char_rot(rig, "spine_02", 7.0 + 2.0 * s, 0, -4.0)
    set_bone_char_rot(rig, "head", 6.0 + 2.0 * s, 0, -4.0)
    apply_relaxed_arms(
        rig,
        l_extra=(-12.0, -2.0, 6.0),
        r_extra=(-58.0 + 12.0 * s, -4.0, -12.0),
        l_elbow=(-24.0, 0, 0),
        r_elbow=(-36.0 + 14.0 * s, 0, 10.0),
    )

ANIMATIONS = [
    ("idle", 48, pose_idle),
    ("walk", 24, pose_walk),
    ("sit", 48, pose_sit),
    ("sleep", 48, pose_sleep),
    ("cook", 36, pose_cook),
    ("chat", 48, pose_chat),
    ("whisper", 48, pose_whisper),
    ("argue", 32, pose_argue),
    ("flirt", 48, pose_flirt),
    ("hug", 48, pose_hug),
    ("interact", 36, pose_interact),
]

# ---------------------------------------------------------------------------
# Main character builder
# ---------------------------------------------------------------------------
def build_housemate(spec, asset_maps):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS

    hm_id = spec["id"]
    print(f"\n=== Building {spec['name']} ({hm_id}) ===")

    # 1. Create MPFB2 base human
    basemesh = HumanService.create_human(
        mask_helpers=True,
        detailed_helpers=False,
        extra_vertex_groups=True,
        feet_on_ground=False,
        scale=0.1,
        macro_detail_dict=spec["macro"],
    )
    basemesh.name = "body"

    # Apply distinct facial targets
    tdir = LocationService.get_mpfb_data("targets")
    for rel_path, weight in spec.get("targets", {}).items():
        full_p = os.path.join(tdir, rel_path)
        if os.path.exists(full_p):
            TargetService.load_target(basemesh, full_p, weight=weight)
    TargetService.bake_targets(basemesh)

    # 2. Add game_engine rig
    rig = HumanService.add_builtin_rig(basemesh, "game_engine", import_weights=True)
    rig.name = f"{spec['name']}Rig"

    # 3. Attach eyes, eyebrows, hair, outfit_top, outfit_bottom, shoes (all skinned to rig)
    def attach(cat_map, key, asset_type, clean_name):
        p = cat_map[key]
        obj = HumanService.add_mhclo_asset(
            p, basemesh,
            asset_type=asset_type,
            subdiv_levels=0,
            set_up_rigging=True,
            interpolate_weights=True,
            import_subrig=False,
        )
        obj.name = clean_name
        return obj

    eyes = attach(asset_maps["eyes"], "low-poly", "Eyes", "eyes")
    eyebrows = attach(asset_maps["eyebrows"], spec["brow_asset"], "Eyebrows", "eyebrows")
    hair = attach(asset_maps["hair"], spec["hair_asset"], "Hair", "hair")
    outfit_top = attach(asset_maps["clothes"], spec["top_asset"], "Clothes", "outfit_top")
    outfit_bottom = attach(asset_maps["clothes"], spec["bottom_asset"], "Clothes", "outfit_bottom")
    shoes = attach(asset_maps["clothes"], spec["shoes_asset"], "Clothes", "shoes")

    # 3b. Compute MPFB2 morph deltas (chest_size, hips_size, waist, build) via HumanService.refit BEFORE grounding/decimation
    is_female = spec["macro"].get("gender", 0.5) < 0.5
    morph_snaps = compute_mpfb_morph_snapshots(basemesh, [outfit_top, outfit_bottom, shoes], rig, is_female)

    # Ground character (shift mesh verts + edit bones together so soles sit at Z=0 and bones match 100%)
    all_meshes = [basemesh, eyes, eyebrows, hair, outfit_top, outfit_bottom, shoes]
    ground_dz = ground_character(rig, all_meshes)

    # Trim full-suit trousers when using double-breasted jacket only
    if spec.get("top_jacket_only"):
        strip_suit_pants(outfit_top)
    if spec.get("bottom_leggings_shrink"):
        shrink_leggings_under_dress(outfit_bottom)

    # 4. Remove MakeHuman helper geometry + body faces covered by clothing (HARD CONTENT RULE + anti-clipping)
    # OUTFIT PIPELINE: keep a copy of the complete body (helpers removed, nothing else deleted)
    full_body = basemesh.copy()
    full_body.data = basemesh.data.copy()
    full_body.name = 'body_full'
    bpy.context.scene.collection.objects.link(full_body)
    _vg = full_body.vertex_groups.get('body')
    if _vg is not None:
        _keep = set()
        for v in full_body.data.vertices:
            for g in v.groups:
                if g.group == _vg.index and g.weight > 0.5:
                    _keep.add(v.index)
        _bm = bmesh.new()
        _bm.from_mesh(full_body.data)
        _bm.verts.ensure_lookup_table()
        _nb = [v for v in _bm.verts if v.index not in _keep]
        if _keep and _nb:
            bmesh.ops.delete(_bm, geom=_nb, context='VERTS')
        _bm.to_mesh(full_body.data)
        _bm.free()
    remove_helpers_and_covered_body(basemesh, [outfit_top, outfit_bottom, shoes])

    # 5. Gentle decimation so total character stays light (<14k tris)
    decimate_if_heavy(basemesh, 4500)
    decimate_if_heavy(outfit_top, 3000)
    decimate_if_heavy(outfit_bottom, 2200)
    decimate_if_heavy(shoes, 1400)
    decimate_if_heavy(hair, 2600)

    # 5b. Project MPFB2 morph targets onto final realistic meshes (body, outfit_top, outfit_bottom, shoes)
    for m_obj in (basemesh, outfit_top, outfit_bottom, shoes):
        apply_morph_snapshots_via_bvh(m_obj, morph_snaps[m_obj.name], z_shift=ground_dz)
    apply_morph_snapshots_via_bvh(full_body, morph_snaps[basemesh.name], z_shift=ground_dz)

    # 6. Clean, palette-matched materials (lightweight packed textures for eyes/brows/hair)
    skin_mat = make_principled_mat(f"{hm_id}_skin", spec["skin"], roughness=0.68)
    lip_mat = make_principled_mat(f"{hm_id}_lips", spec["lips"], roughness=0.52)
    assign_body_and_lip_materials(basemesh, skin_mat, lip_mat)

    eye_src = get_first_diffuse_image(eyes)
    eyes.data.materials.clear()
    if eye_src:
        eyes.data.materials.append(make_eye_mat(eye_src, f"{hm_id}_eyes", spec["eye_tint"]))
    else:
        eyes.data.materials.append(make_principled_mat(f"{hm_id}_eyes", spec["eye_tint"], roughness=0.2))

    brow_src = get_first_diffuse_image(eyebrows)
    eyebrows.data.materials.clear()
    if brow_src:
        bimg = make_tinted_alpha_image(brow_src, f"{hm_id}_brow_tex", spec["brow_color"], max_size=256, preserve_luma=False)
        eyebrows.data.materials.append(make_textured_mat(f"{hm_id}_eyebrows", bimg, alpha_clip=True, roughness=0.85))
    else:
        eyebrows.data.materials.append(make_principled_mat(f"{hm_id}_eyebrows", spec["brow_color"], roughness=0.85))

    hair_src = get_first_diffuse_image(hair)
    hair.data.materials.clear()
    if hair_src:
        himg = make_tinted_alpha_image(hair_src, f"{hm_id}_hair_tex", spec["hair_color"], max_size=512, preserve_luma=True)
        hair.data.materials.append(make_textured_mat(f"{hm_id}_hair", himg, alpha_clip=True, roughness=0.72))
    else:
        hair.data.materials.append(make_principled_mat(f"{hm_id}_hair", spec["hair_color"], roughness=0.72))

    top_mat = make_principled_mat(f"{hm_id}_top", spec["top_color"], roughness=0.82)
    if spec.get("top_jacket_only") and spec.get("top_accent"):
        accent_mat = make_principled_mat(f"{hm_id}_top_accent", spec["top_accent"], roughness=0.78)
        assign_jacket_accent_material(outfit_top, top_mat, accent_mat)
    else:
        outfit_top.data.materials.clear()
        outfit_top.data.materials.append(top_mat)

    bottom_mat = make_principled_mat(f"{hm_id}_bottom", spec["bottom_color"], roughness=0.84)
    outfit_bottom.data.materials.clear()
    outfit_bottom.data.materials.append(bottom_mat)

    shoes_mat = make_principled_mat(f"{hm_id}_shoes", spec["shoes_color"], roughness=0.58)
    shoes.data.materials.clear()
    shoes.data.materials.append(shoes_mat)

    for m in all_meshes:
        bpy.ops.object.select_all(action="DESELECT")
        m.select_set(True)
        bpy.context.view_layer.objects.active = m
        bpy.ops.object.shade_smooth()

    # 7. Normalize weights (max 4 per vert for glTF)
    normalize_skin_weights(all_meshes)

    # 8. Build all 11 animations on the armature
    for aname, nframes, fn in ANIMATIONS:
        build_action(rig, aname, nframes, fn)

    # Set idle as default active action
    rig.animation_data.action = bpy.data.actions["idle"]
    scene.frame_start = 1
    scene.frame_end = 48
    scene.frame_set(1)

    # Clean orphan data blocks (unused MakeHuman images/materials)
    for _ in range(3):
        bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)

    # Stats
    total_tris = 0
    parts = []
    min_z, max_z = 999.0, -999.0
    for m in all_meshes:
        t = sum(len(f.vertices) - 2 for f in m.data.polygons)
        total_tris += t
        parts.append(f"{m.name}={t}")
        for v in m.data.vertices:
            wz = (m.matrix_world @ v.co).z
            if wz < min_z: min_z = wz
            if wz > max_z: max_z = wz
    print(f"  Total tris: {total_tris} ({', '.join(parts)})")
    print(f"  Height Z: [{min_z:.3f}, {max_z:.3f}] ({max_z - min_z:.3f}m) | Actions: {len(bpy.data.actions)}")

    os.makedirs(OUT_DIR, exist_ok=True)
    out_blend = os.path.join(OUT_DIR, f"{hm_id}.blend")
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    print(f"  Saved: {out_blend} ({os.path.getsize(out_blend)/1024:.0f} KB)")

def main():
    AssetService.update_all_asset_lists()
    asset_maps = {
        cat: {os.path.basename(p).replace(".mhclo", ""): p for p in AssetService.list_mhclo_assets(cat)}
        for cat in ("eyes", "eyebrows", "hair", "clothes")
    }

    # Optional filter via CLI: -- marco elena
    only_ids = None
    if "--" in sys.argv:
        extra = [a for a in sys.argv[sys.argv.index("--") + 1:] if not a.startswith("-")]
        if extra:
            only_ids = set(extra)

    for spec in CAST:
        if only_ids and spec["id"] not in only_ids:
            continue
        build_housemate(spec, asset_maps)

if __name__ == "__main__":
    main()
