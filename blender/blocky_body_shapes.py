"""Clothed blocky body shapes and shape keys for the original housemate rig.

Can be called by build_cast.py, or run on existing files:
  blender -b -P blocky_body_shapes.py -- --dir /workspace/pixel-sprites/characters
"""
import argparse
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

KEYS = ("chest_size", "hips_size", "waist", "build")
FEMALE = {"elena", "sora", "camila"}


def clamp(v, a=0.0, b=1.0):
    return max(a, min(b, v))


def smooth(a, b, v):
    t = clamp((v - a) / (b - a))
    return t * t * (3.0 - 2.0 * t)


def bounds(obj):
    pts = [obj.matrix_world @ v.co for v in obj.data.vertices]
    return (
        Vector(tuple(min(p[i] for p in pts) for i in range(3))),
        Vector(tuple(max(p[i] for p in pts) for i in range(3))),
    )


def bone_of(obj):
    if obj.parent_type == "BONE":
        return obj.parent_bone
    if obj.vertex_groups and any(m.type == "ARMATURE" for m in obj.modifiers):
        return obj.vertex_groups[0].name
    return ""


def add_block(arm, name, lo, hi, material, bone, collection_source):
    """Create a bevelled clothing block, rigidly skinned to one existing bone."""
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    size = Vector(hi) - Vector(lo)
    center = (Vector(hi) + Vector(lo)) * 0.5
    for v in bm.verts:
        v.co = Vector((v.co.x * size.x, v.co.y * size.y, v.co.z * size.z)) + center
    bevel = min(0.018, size.x * 0.22, size.y * 0.22, size.z * 0.22)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1,
                    affect="EDGES", clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    collections = list(collection_source.users_collection)
    (collections[0] if collections else bpy.context.scene.collection).objects.link(obj)
    obj.parent = arm
    obj.matrix_parent_inverse = Matrix.Identity(4)
    obj.matrix_basis = arm.matrix_world.inverted()
    group = obj.vertex_groups.new(name=bone)
    group.add(list(range(len(mesh.vertices))), 1.0, "REPLACE")
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    obj["blocky_shape_part"] = name
    return obj


def chest_panel_delta(cid, part, p, lo, hi, front):
    """Grow a clothing panel downward, outward and slightly forward.

    The top edge and the inner edge remain fixed, preserving the 2 cm centre
    gap. Negative slider values reverse the same proportional deformation.
    """
    x, y, z = p
    side = 1.0 if part.endswith("_L") else -1.0
    inner = min(abs(lo.x), abs(hi.x))
    fw = clamp(-y / max(.06, -lo.y))
    outer_t = smooth(.55, 1.0, abs(x) / max(.001, abs(lo.x), abs(hi.x)))
    growth = .12
    forward = .015 * fw * (1.0 - .30 * outer_t)
    return Vector((side * max(0.0, abs(x) - inner) * growth,
                   -forward,
                   -(hi.z - z) * growth))


def apply_blocky_body_shapes(spec):
    cid = spec["id"]
    female = cid in FEMALE
    hs = spec.get("height_scale", 1.0)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    if arm.get("blocky_body_shapes"):
        return

    previous_pose = arm.data.pose_position
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    try:
        torso_names = {
            "marco": ["Torso_Hoodie"],
            "elena": ["Dress_Bodice"],
            "devon": ["Sweater_Body"],
            "sora": ["Jacket_InnerShirt", "Jacket_Panel_L", "Jacket_Panel_R"],
            "camila": ["Tank_Body"],
            "viktor": ["Blazer_Shirt", "Blazer_Side_L", "Blazer_Side_R"],
        }[cid]
        torso = [bpy.data.objects[n] for n in torso_names]
        tb = [bounds(o) for o in torso]
        front = min(b[0].y for b in tb)
        back = max(b[1].y for b in tb)
        half = max(max(abs(b[0].x), abs(b[1].x)) for b in tb)

        primary = bpy.data.materials["Mat_OutfitPrimary"]
        pants = bpy.data.materials["Mat_Pants"]

        if female:
            z0, z1 = 1.015 * hs, 1.205 * hs
            protrusion = 0.045
            width = half * 0.76
            # Two separate clothing panels with a narrow gap down the centre.
            half_gap = 0.010
            for side, label in ((1.0, "L"), (-1.0, "R")):
                x0, x1 = sorted((side * half_gap, side * width))
                chest = add_block(arm, "BodyShape_Chest_" + label,
                                  (x0, front - protrusion, z0), (x1, 0.0, z1),
                                  primary, "Spine", torso[0])
                if cid == "sora":
                    # Keep Sora's open jacket: the inner part of each panel
                    # continues the colour of the shirt underneath.
                    secondary = bpy.data.materials["Mat_OutfitSecondary"]
                    chest.data.materials.append(secondary)
                    bpy.context.view_layer.update()
                    mat = chest.matrix_world.copy()
                    inv = mat.inverted()
                    bm = bmesh.new()
                    bm.from_mesh(chest.data)
                    cut = side * 0.046
                    bmesh.ops.bisect_plane(
                        bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                        plane_co=inv @ Vector((cut, 0.0, 0.0)),
                        plane_no=(mat.to_3x3().transposed() @ Vector((1, 0, 0))).normalized(),
                        clear_inner=False, clear_outer=False)
                    for face in bm.faces:
                        centre_x = (mat @ face.calc_center_median()).x
                        face.material_index = 1 if abs(centre_x) < 0.046 else 0
                    bm.to_mesh(chest.data)
                    bm.free()
                    chest.data.update()

            if cid == "elena":
                skirt = bpy.data.objects["Dress_Skirt"]
                # Follow the flared skirt's silhouette near its upper portion.
                z0, z1 = 0.715 * hs, 0.875 * hs
                # Widen the upper skirt itself so the dress keeps one continuous silhouette.
                skm = skirt.matrix_world.copy()
                ski = skm.inverted()
                for v in skirt.data.vertices:
                    p = skm @ v.co
                    t = clamp((p.z / hs - 0.49) / (0.91 - 0.49))
                    w = (1.0 - smooth(0.65, 1.0, t)) * smooth(0.15, 0.55, t)
                    p.x *= 1.0 + 0.10 * w
                    p.y *= 1.0 + 0.07 * w
                    v.co = ski @ p
                skirt.data.update()

            bpy.context.view_layer.update()
            for side, label in ((1.0, "L"), (-1.0, "R")):
                thigh_name = "Thigh." + label
                thigh = bpy.data.objects["Thigh_" + label]
                tlo, thi = bounds(thigh)
                inner = min(abs(tlo.x), abs(thi.x)) - 0.012
                outer = max(abs(tlo.x), abs(thi.x)) + 0.003
                joint = arm.data.bones[thigh_name].head_local.z
                bottom = joint - 0.125 * hs
                top = joint + 0.055 * hs
                x0, x1 = sorted((side * inner, side * outer))
                if cid == "elena":
                    # Dress-coloured blocks sit beneath Elena's skirt.
                    skirt = bpy.data.objects["Dress_Skirt"]
                    material = primary
                    source = skirt
                    y0, y1 = tlo.y - 0.010, thi.y + 0.012
                    x0, x1 = sorted((side * inner, side * (outer - 0.022)))
                else:
                    material = pants
                    source = bpy.data.objects["Pelvis_Mesh"]
                    y0, y1 = tlo.y - 0.025, thi.y + 0.040
                hip = add_block(arm, "BodyShape_Hip_" + label,
                                (x0, y0, bottom), (x1, y1, top),
                                material, thigh_name, source)
                bpy.context.view_layer.update()
                mat = hip.matrix_world.copy()
                inv = mat.inverted()
                for v in hip.data.vertices:
                    p = mat @ v.co
                    t = clamp((p.z - bottom) / max(.001, top - bottom))
                    # Taper the upper edge into the waist and the lower edge
                    # toward the thigh, keeping a chunky clothing panel.
                    taper_top = smooth(.55, 1.0, t)
                    taper_bottom = 1.0 - smooth(.0, .35, t)
                    outer_t = clamp((abs(p.x) - inner) / max(.001, outer - inner))
                    p.x -= side * outer_t * (.018 * taper_top + .010 * taper_bottom)
                    p.y *= 1.0 - .18 * taper_bottom
                    v.co = inv @ p
                hip.data.update()
                # Mostly follow the thigh, with a small pelvis influence at
                # the joint to keep the upper edge connected to the body.
                tg = hip.vertex_groups[thigh_name]
                pg = hip.vertex_groups.new(name="Pelvis")
                for v in hip.data.vertices:
                    p = mat @ v.co
                    t = clamp((p.z - bottom) / max(.001, top - bottom))
                    pelvis_w = .15 + .15 * t
                    tg.add([v.index], 1.0 - pelvis_w, "REPLACE")
                    pg.add([v.index], pelvis_w, "REPLACE")

        bpy.context.view_layer.update()
        for obj in list(bpy.data.objects):
            if obj.type == "MESH" and obj.get("blocky_shape_part", "").startswith("BodyShape_Chest"):
                # Slope the upper front edge back into the torso, like a garment panel.
                lo, hi = bounds(obj)
                mat = obj.matrix_world.copy()
                inv = mat.inverted()
                for v in obj.data.vertices:
                    p = mat @ v.co
                    fw = clamp(-p.y / max(.001, -lo.y))
                    tz = clamp((p.z - lo.z) / max(.001, hi.z - lo.z))
                    p.y += .018 * fw * smooth(.55, 1.0, tz)
                    p.y += .010 * fw * (1.0 - smooth(.0, .25, tz))
                    v.co = inv @ p
                obj.data.update()

        bpy.context.view_layer.update()

        for obj in list(bpy.data.objects):
            if obj.type != "MESH" or obj.parent != arm:
                continue
            bone = bone_of(obj)
            if not bone or bone == "Head" or bone.startswith("Foot."):
                continue

            matrix = obj.matrix_world.copy()
            inv = matrix.inverted()
            # Give the women's forearms and hands room beside the hip blocks.
            # The upper shoulder stays in place, and the offset grows toward
            # the hands consistently across the upper arm, cuff and hand.
            if female and bone.startswith(("UpperArm.", "LowerArm.")):
                side = 1.0 if ".L" in bone else -1.0
                spread = {"elena": 0.026, "sora": 0.060, "camila": 0.040}[cid]
                for v in obj.data.vertices:
                    p = matrix @ v.co
                    lower = 1.0 - smooth(0.78, 1.24, p.z / hs)
                    p.x += side * spread * lower
                    v.co = inv @ p
                obj.data.update()
            world = [matrix @ v.co for v in obj.data.vertices]
            if not world:
                continue
            lo, hi = bounds(obj)
            centre = (lo + hi) * 0.5
            part = obj.get("blocky_shape_part", "")

            # Add a few horizontal loops so large torso faces follow the same
            # deformation as the smaller clothing details layered over them.
            if bone in ("Spine", "Pelvis") and not part:
                bm = bmesh.new()
                bm.from_mesh(obj.data)
                for cut_z in ((0.94, 1.11) if bone == "Spine" else (0.80,)):
                    co = inv @ Vector((0.0, 0.0, cut_z * hs))
                    normal = (matrix.to_3x3().transposed() @ Vector((0, 0, 1))).normalized()
                    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                                           plane_co=co, plane_no=normal,
                                           clear_inner=False, clear_outer=False)
                bm.to_mesh(obj.data)
                bm.free()
                obj.data.update()
                world = [matrix @ v.co for v in obj.data.vertices]

            def deform(p, key):
                x, y, z = p
                zz = z / hs
                d = Vector((0.0, 0.0, 0.0))
                is_arm = bone.startswith(("UpperArm.", "LowerArm."))
                is_leg = bone.startswith(("Thigh.", "Shin."))
                limb_side = 1.0 if ".L" in bone else -1.0
                chest_w = 1.0 - smooth(0.10, 0.23, abs(zz - 1.11))
                waist_w = 1.0 - smooth(0.045, 0.20, abs(zz - 0.94))
                hip_w = 1.0 - smooth(0.075, 0.29, abs(zz - 0.80))
                front_w = clamp(-y / max(0.06, abs(front)))
                lower_arm = 1.0 - smooth(0.78, 1.24, zz)

                if is_arm:
                    axis_x = arm.data.bones[bone].head_local.x
                    # Use the upper-arm axis for every segment so neighbouring
                    # sleeves, cuffs and hands remain aligned.
                    upper = arm.data.bones["UpperArm.L" if limb_side > 0 else "UpperArm.R"]
                    axis_x = upper.head_local.x

                if is_leg:
                    thigh = arm.data.bones["Thigh.L" if limb_side > 0 else "Thigh.R"]
                    axis_x = thigh.head_local.x

                if key == "chest_size":
                    w = chest_w * smooth(0.95, 1.035, zz)
                    if bone == "Spine":
                        amount = 0.008 if female else 0.025
                        d.y = -amount * front_w * w
                        d.x = x * (0.025 if female else 0.045) * w
                        if part.startswith("BodyShape_Chest"):
                            d = chest_panel_delta(cid, part, p, lo, hi, front)
                    elif is_arm:
                        pass  # arm clearance is handled separately

                elif key == "hips_size":
                    if bone in ("Pelvis", "Spine"):
                        w = 0.30 + 0.70 * hip_w
                        d.x = x * 0.12 * w
                        d.y = y * (0.10 if y > 0 else 0.045) * w
                    elif is_leg:
                        w = hip_w if bone.startswith("Thigh.") else 0.3 * hip_w
                        # Scale around the body centre to keep the legs together.
                        d.x = x * 0.08 * w
                        d.y = y * 0.06 * w
                    elif is_arm:
                        pass  # arm clearance is handled separately

                    if part.startswith("BodyShape_Hip_"):
                        side = 1.0 if part.endswith("_L") else -1.0
                        outer_t = clamp((abs(x) - min(abs(lo.x), abs(hi.x))) /
                                        max(.001, max(abs(lo.x), abs(hi.x)) - min(abs(lo.x), abs(hi.x))))
                        amount = .010 if cid == "elena" else .018
                        d = Vector((side * (.003 + amount * outer_t),
                                    (.018 if y > 0 else -.012) * clamp(abs(y) / .10),
                                    0.0))

                elif key == "waist":
                    if bone in ("Pelvis", "Spine"):
                        d.x = x * 0.15 * waist_w
                        d.y = y * 0.10 * waist_w
                    elif is_arm:
                        pass  # arm clearance is handled separately

                elif key == "build":
                    if bone == "Spine":
                        shoulder_w = smooth(0.95, 1.20, zz)
                        d.x = x * (0.09 + (0.045 * shoulder_w if not female else 0.0))
                        d.y = y * 0.10
                        if not female:
                            d.y -= 0.012 * front_w * chest_w
                    elif bone == "Pelvis":
                        d.x = x * 0.09
                        d.y = y * 0.09
                    elif is_arm or is_leg:
                        d.y = y * 0.10
                        if is_arm:
                            d.x = (x - axis_x) * 0.10
                            pass  # arm clearance is handled separately
                        else:
                            d.x = x * 0.08
                return d

            basis = obj.shape_key_add(name="Basis", from_mix=False)
            any_change = False
            # Outward arm clearance is blended at runtime, using only positive
            # slider values, so negative values never push the arms into the body.
            arm_keys = tuple("arm_clear_" + k for k in KEYS)
            keys_for_part = KEYS + (arm_keys if bone.startswith(("UpperArm.", "LowerArm.")) else ())
            for key in keys_for_part:
                kb = obj.shape_key_add(name=key, from_mix=False)
                kb.slider_min = -1.0
                kb.slider_max = 1.0
                kb.value = 0.0
                for i, p in enumerate(world):
                    if key.startswith("arm_clear_"):
                        lower = 1.0 - smooth(0.78, 1.24, p.z / hs)
                        amount = {
                            "arm_clear_chest_size": half * (0.035 if female else 0.045),
                            "arm_clear_hips_size": 0.045 * lower,
                            "arm_clear_waist": half * 0.12 * lower,
                            "arm_clear_build": half * (0.09 if female else 0.135) + 0.006 + 0.012 * lower,
                        }[key]
                        if female and key == "arm_clear_chest_size":
                            # Keep the shoulders connected to the torso while
                            # moving the lower arms away from the wider panels.
                            below = 1.0 - smooth(1.12, 1.25, p.z / hs)
                            amount += half * 0.070 * below
                        d = Vector((1.0 if ".L" in bone else -1.0, 0.0, 0.0)) * amount
                    else:
                        d = deform(p, key)
                    if d.length > 1e-8:
                        any_change = True
                        kb.data[i].co = inv @ (p + d)
                # Only export keys that actually affect this part.
                if all((kb.data[i].co - basis.data[i].co).length < 1e-8 for i in range(len(world))):
                    obj.shape_key_remove(kb)
            if not any_change and obj.data.shape_keys:
                obj.shape_key_clear()

        arm["blocky_body_shapes"] = True
    finally:
        arm.data.pose_position = previous_pose
        bpy.context.view_layer.update()


if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    if here not in sys.path:
        sys.path.insert(0, here)
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--dir", default=os.path.join(here, "characters"))
    p.add_argument("--only", default=None)
    args = p.parse_args(argv)
    from build_cast import CAST
    for spec in CAST:
        if args.only and spec["id"] not in args.only.split(","):
            continue
        path = os.path.join(args.dir, spec["id"] + ".blend")
        bpy.ops.wm.open_mainfile(filepath=path)
        apply_blocky_body_shapes(spec)
        bpy.ops.wm.save_as_mainfile(filepath=path)
        print("[BlockyShapes] Saved", path)
