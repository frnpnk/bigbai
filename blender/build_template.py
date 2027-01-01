#!/usr/bin/env python3
"""
Builds /workspace/pixel-sprites/pixel_sprite_template.blend:
  - EEVEE Next crisp pixel-art render setup (256x256, transparent RGBA, Standard view transform, 0 dither)
  - Reusable PixelToonShader node group + Outline_Dark material
  - Orthographic 3/4 camera (SpriteCam), sharp Sun key light, Floor_Guide
  - Rigged stylised DemoHousemate + DemoRig with 7 looping Actions:
      idle, walk, sit, chat, argue, flirt, sleep
  - Embedded export_sprites.py + auto-registered N-panel UI (sprite_exporter_panel.py)
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_BLEND = os.path.join(SCRIPT_DIR, "pixel_sprite_template.blend")
EXPORT_SCRIPT_PATH = os.path.join(SCRIPT_DIR, "export_sprites.py")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_or_create_collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(col)
    return col


def link_to_collection(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def setup_render_settings(scene):
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = 256
    scene.render.resolution_y = 256
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.filter_size = 0.01
    scene.render.dither_intensity = 0.0
    scene.render.fps = 8

    scene.eevee.taa_render_samples = 1
    scene.eevee.taa_samples = 1
    scene.eevee.use_raytracing = False
    scene.eevee.use_shadows = True

    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0

    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 15

    # Soft cool ambient world so shadows keep crisp form without washing out bands.
    world = bpy.data.worlds.new("SpriteWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.18, 0.20, 0.28, 1.0)
        bg.inputs["Strength"].default_value = 0.45


def build_pixel_toon_node_group():
    """Create reusable PixelToonShader node group with 3 crisp flat colour bands."""
    ng = bpy.data.node_groups.new("PixelToonShader", "ShaderNodeTree")

    # Interface sockets
    s_base = ng.interface.new_socket("Base Color", in_out="INPUT", socket_type="NodeSocketColor")
    s_base.default_value = (0.85, 0.30, 0.28, 1.0)

    s_shad = ng.interface.new_socket("Shadow Tint", in_out="INPUT", socket_type="NodeSocketColor")
    s_shad.default_value = (0.42, 0.38, 0.54, 1.0)

    s_hi = ng.interface.new_socket("Highlight Tint", in_out="INPUT", socket_type="NodeSocketColor")
    s_hi.default_value = (1.0, 0.96, 0.85, 1.0)

    s_sh_th = ng.interface.new_socket("Shadow Threshold", in_out="INPUT", socket_type="NodeSocketFloat")
    s_sh_th.default_value = 0.34
    s_sh_th.min_value = 0.0
    s_sh_th.max_value = 1.0

    s_hi_th = ng.interface.new_socket("Highlight Threshold", in_out="INPUT", socket_type="NodeSocketFloat")
    s_hi_th.default_value = 0.82
    s_hi_th.min_value = 0.0
    s_hi_th.max_value = 1.0

    ng.interface.new_socket("Shader", in_out="OUTPUT", socket_type="NodeSocketShader")

    nodes = ng.nodes
    links = ng.links

    n_in = nodes.new("NodeGroupInput")
    n_in.location = (-900, 0)

    n_out = nodes.new("NodeGroupOutput")
    n_out.location = (700, 0)

    # Pure white Diffuse BSDF -> Shader to RGB -> RGB to BW luminance
    n_diff = nodes.new("ShaderNodeBsdfDiffuse")
    n_diff.location = (-700, 260)
    n_diff.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)

    n_s2rgb = nodes.new("ShaderNodeShaderToRGB")
    n_s2rgb.location = (-500, 260)
    links.new(n_diff.outputs["BSDF"], n_s2rgb.inputs["Shader"])

    n_bw = nodes.new("ShaderNodeRGBToBW")
    n_bw.location = (-300, 260)
    links.new(n_s2rgb.outputs["Color"], n_bw.inputs["Color"])

    # Step 1: shadow vs midtone (razor-sharp threshold)
    n_gt_sh = nodes.new("ShaderNodeMath")
    n_gt_sh.operation = "GREATER_THAN"
    n_gt_sh.location = (-100, 320)
    links.new(n_bw.outputs["Val"], n_gt_sh.inputs[0])
    links.new(n_in.outputs["Shadow Threshold"], n_gt_sh.inputs[1])

    # Step 2: midtone vs highlight (razor-sharp threshold)
    n_gt_hi = nodes.new("ShaderNodeMath")
    n_gt_hi.operation = "GREATER_THAN"
    n_gt_hi.location = (-100, 140)
    links.new(n_bw.outputs["Val"], n_gt_hi.inputs[0])
    links.new(n_in.outputs["Highlight Threshold"], n_gt_hi.inputs[1])

    # Compute Shadow Color = Base Color * Shadow Tint
    n_shad_col = nodes.new("ShaderNodeMix")
    n_shad_col.data_type = "RGBA"
    n_shad_col.blend_type = "MULTIPLY"
    n_shad_col.location = (-300, -120)
    n_shad_col.inputs["Factor"].default_value = 1.0
    links.new(n_in.outputs["Base Color"], n_shad_col.inputs["A"])
    links.new(n_in.outputs["Shadow Tint"], n_shad_col.inputs["B"])

    # Compute Highlight Color = Mix(Base Color, Highlight Tint, 0.35)
    n_hi_col = nodes.new("ShaderNodeMix")
    n_hi_col.data_type = "RGBA"
    n_hi_col.blend_type = "MIX"
    n_hi_col.location = (-300, -320)
    n_hi_col.inputs["Factor"].default_value = 0.35
    links.new(n_in.outputs["Base Color"], n_hi_col.inputs["A"])
    links.new(n_in.outputs["Highlight Tint"], n_hi_col.inputs["B"])

    # Band 1->2: Shadow to Midtone
    n_mix1 = nodes.new("ShaderNodeMix")
    n_mix1.data_type = "RGBA"
    n_mix1.location = (120, 100)
    links.new(n_gt_sh.outputs["Value"], n_mix1.inputs["Factor"])
    links.new(n_shad_col.outputs["Result"], n_mix1.inputs["A"])
    links.new(n_in.outputs["Base Color"], n_mix1.inputs["B"])

    # Band 2->3: Midtone to Highlight
    n_mix2 = nodes.new("ShaderNodeMix")
    n_mix2.data_type = "RGBA"
    n_mix2.location = (320, 40)
    links.new(n_gt_hi.outputs["Value"], n_mix2.inputs["Factor"])
    links.new(n_mix1.outputs["Result"], n_mix2.inputs["A"])
    links.new(n_hi_col.outputs["Result"], n_mix2.inputs["B"])

    # Emission output so Standard view transform gives exact flat pixel-art colours
    n_emit = nodes.new("ShaderNodeEmission")
    n_emit.location = (510, 40)
    n_emit.inputs["Strength"].default_value = 1.0
    links.new(n_mix2.outputs["Result"], n_emit.inputs["Color"])
    links.new(n_emit.outputs["Emission"], n_out.inputs["Shader"])

    return ng


def make_toon_material(name, base_color, shadow_tint=(0.45, 0.40, 0.56, 1.0),
                       highlight_tint=(1.0, 0.96, 0.86, 1.0),
                       shadow_th=0.34, highlight_th=0.82):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    n_grp = nt.nodes.new("ShaderNodeGroup")
    n_grp.node_tree = bpy.data.node_groups["PixelToonShader"]
    n_grp.location = (0, 0)
    n_grp.inputs["Base Color"].default_value = base_color
    n_grp.inputs["Shadow Tint"].default_value = shadow_tint
    n_grp.inputs["Highlight Tint"].default_value = highlight_tint
    n_grp.inputs["Shadow Threshold"].default_value = shadow_th
    n_grp.inputs["Highlight Threshold"].default_value = highlight_th

    n_out = nt.nodes.new("ShaderNodeOutputMaterial")
    n_out.location = (260, 0)
    nt.links.new(n_grp.outputs["Shader"], n_out.inputs["Surface"])
    return mat


def make_flat_material(name, color, backface_cull=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = backface_cull
    nt = mat.node_tree
    nt.nodes.clear()

    n_emit = nt.nodes.new("ShaderNodeEmission")
    n_emit.inputs["Color"].default_value = color
    n_emit.inputs["Strength"].default_value = 1.0

    n_out = nt.nodes.new("ShaderNodeOutputMaterial")
    n_out.location = (220, 0)
    nt.links.new(n_emit.outputs["Emission"], n_out.inputs["Surface"])
    return mat


def setup_camera_and_lights(scene, col):
    # Target empty at character center height so feet sit ~88-89% down the frame
    target = bpy.data.objects.new("CamTarget", None)
    target.location = (0.0, 0.0, 0.98)
    target.empty_display_size = 0.2
    link_to_collection(target, col)

    # Orthographic camera at clean 3/4 isometric-style angle (elevation 22 deg, azimuth -28 deg)
    cam_data = bpy.data.cameras.new("SpriteCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 2.4
    cam_data.clip_start = 0.1
    cam_data.clip_end = 100.0

    cam = bpy.data.objects.new("SpriteCam", cam_data)
    dist = 10.0
    elev = math.radians(22.0)
    azim = math.radians(-28.0)  # front-right 3/4 view looking towards -Y front of character
    cx = dist * math.cos(elev) * math.sin(azim)
    cy = -dist * math.cos(elev) * math.cos(azim)
    cz = target.location.z + dist * math.sin(elev)
    cam.location = (cx, cy, cz)

    direction = target.location - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    link_to_collection(cam, col)
    scene.camera = cam

    # Sharp Sun key light from upper front-left
    sun_data = bpy.data.lights.new("KeySun", type="SUN")
    sun_data.energy = 1.85
    sun_data.angle = 0.0  # razor-sharp shadows
    sun = bpy.data.objects.new("KeySun", sun_data)
    sun.location = (-3.0, -4.0, 6.0)
    sun_dir = Vector((0.0, 0.0, 0.8)) - sun.location
    sun.rotation_euler = sun_dir.to_track_quat("-Z", "Y").to_euler()
    link_to_collection(sun, col)

    # Non-rendering Floor_Guide disk at z = 0
    mesh = bpy.data.meshes.new("Floor_Guide_Mesh")
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, radius=0.55, segments=24)
    bm.to_mesh(mesh)
    bm.free()
    floor = bpy.data.objects.new("Floor_Guide", mesh)
    floor.location = (0.0, 0.0, 0.0)
    floor.hide_render = True
    floor.display_type = "WIRE"
    link_to_collection(floor, col)


def create_beveled_box(name, size_xyz, loc_xyz, mat, col, bevel_w=0.025, segs=1):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size_xyz[0]
        v.co.y *= size_xyz[1]
        v.co.z *= size_xyz[2]
    if bevel_w > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel_w,
            segments=segs,
            affect="EDGES",
            clamp_overlap=True,
        )
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc_xyz
    obj.data.materials.append(mat)
    link_to_collection(obj, col)
    return obj


def build_demo_character(col):
    # Material palette (vibrant, high-contrast pixel-art colours)
    mat_skin = make_toon_material("Mat_Skin", (0.85, 0.55, 0.38, 1.0), (0.58, 0.42, 0.48, 1.0), (1.0, 0.90, 0.78, 1.0), 0.36, 0.84)
    mat_hair = make_toon_material("Mat_Hair", (0.11, 0.06, 0.05, 1.0), (0.35, 0.30, 0.45, 1.0), (0.42, 0.28, 0.22, 1.0), 0.36, 0.84)
    mat_hoodie = make_toon_material("Mat_Hoodie", (0.68, 0.10, 0.14, 1.0), (0.42, 0.26, 0.46, 1.0), (1.0, 0.52, 0.45, 1.0), 0.36, 0.84)
    mat_accent = make_toon_material("Mat_Accent", (0.95, 0.93, 0.86, 1.0), (0.55, 0.54, 0.65, 1.0), (1.0, 1.0, 1.0, 1.0), 0.34, 0.84)
    mat_jeans = make_toon_material("Mat_Jeans", (0.08, 0.20, 0.46, 1.0), (0.40, 0.38, 0.58, 1.0), (0.38, 0.60, 0.92, 1.0), 0.36, 0.84)
    mat_shoes = make_toon_material("Mat_Shoes", (0.16, 0.17, 0.22, 1.0), (0.40, 0.40, 0.50, 1.0), (0.55, 0.58, 0.65, 1.0), 0.36, 0.84)
    mat_eye = make_flat_material("Mat_Eye", (0.04, 0.04, 0.06, 1.0))
    mat_white = make_flat_material("Mat_White", (0.98, 0.98, 1.0, 1.0))
    mat_mouth = make_flat_material("Mat_Mouth", (0.35, 0.12, 0.14, 1.0))
    # Reusable optional Solidify outline material
    make_flat_material("Outline_Dark", (0.05, 0.04, 0.07, 1.0), backface_cull=True)

    # Create Armature: DemoRig
    arm_data = bpy.data.armatures.new("DemoRig")
    arm_obj = bpy.data.objects.new("DemoRig", arm_data)
    arm_obj.show_in_front = True
    link_to_collection(arm_obj, col)

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent:
            b.parent = eb[parent]
        return b

    add_bone("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.25))
    add_bone("Pelvis", (0.0, 0.0, 0.80), (0.0, 0.0, 0.92), "Root")
    add_bone("Spine", (0.0, 0.0, 0.92), (0.0, 0.0, 1.28), "Pelvis")
    add_bone("Head", (0.0, 0.0, 1.30), (0.0, 0.0, 1.68), "Spine")

    add_bone("UpperArm.L", (0.25, 0.0, 1.24), (0.27, 0.0, 0.98), "Spine")
    add_bone("LowerArm.L", (0.27, 0.0, 0.98), (0.27, 0.0, 0.70), "UpperArm.L")

    add_bone("UpperArm.R", (-0.25, 0.0, 1.24), (-0.27, 0.0, 0.98), "Spine")
    add_bone("LowerArm.R", (-0.27, 0.0, 0.98), (-0.27, 0.0, 0.70), "UpperArm.R")

    add_bone("Thigh.L", (0.12, 0.0, 0.79), (0.12, 0.0, 0.45), "Pelvis")
    add_bone("Shin.L", (0.12, 0.0, 0.45), (0.12, 0.0, 0.11), "Thigh.L")
    add_bone("Foot.L", (0.12, 0.0, 0.11), (0.12, -0.14, 0.05), "Shin.L")

    add_bone("Thigh.R", (-0.12, 0.0, 0.79), (-0.12, 0.0, 0.45), "Pelvis")
    add_bone("Shin.R", (-0.12, 0.0, 0.45), (-0.12, 0.0, 0.11), "Thigh.R")
    add_bone("Foot.R", (-0.12, 0.0, 0.11), (-0.12, -0.14, 0.05), "Shin.R")

    bpy.ops.object.mode_set(mode="OBJECT")

    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    # Build crisp low-poly chibi meshes and parent each to its bone
    parts_by_bone = {
        "Pelvis": [
            create_beveled_box("Pelvis_Mesh", (0.38, 0.24, 0.15), (0.0, 0.0, 0.83), mat_jeans, col, 0.02),
        ],
        "Spine": [
            create_beveled_box("Torso_Hoodie", (0.42, 0.26, 0.40), (0.0, 0.0, 1.09), mat_hoodie, col, 0.03),
            create_beveled_box("Hoodie_Pocket", (0.24, 0.05, 0.13), (0.0, -0.12, 0.99), mat_hoodie, col, 0.015),
            create_beveled_box("Hoodie_Stripe", (0.43, 0.27, 0.06), (0.0, 0.0, 1.15), mat_accent, col, 0.01),
            create_beveled_box("Hood_Collar", (0.30, 0.24, 0.08), (0.0, 0.03, 1.30), mat_hoodie, col, 0.02),
        ],
        "Head": [
            create_beveled_box("Neck", (0.12, 0.12, 0.08), (0.0, 0.0, 1.31), mat_skin, col, 0.01),
            create_beveled_box("Head_Mesh", (0.38, 0.36, 0.38), (0.0, 0.0, 1.52), mat_skin, col, 0.05, segs=2),
            # Hair cap + side tuft + bangs
            create_beveled_box("Hair_Top", (0.42, 0.40, 0.17), (0.0, 0.02, 1.67), mat_hair, col, 0.035),
            create_beveled_box("Hair_Back", (0.41, 0.16, 0.30), (0.0, 0.14, 1.54), mat_hair, col, 0.03),
            create_beveled_box("Hair_Fringe", (0.36, 0.10, 0.11), (0.03, -0.16, 1.64), mat_hair, col, 0.02),
            # Ears
            create_beveled_box("Ear_L", (0.05, 0.08, 0.10), (0.20, 0.0, 1.51), mat_skin, col, 0.015),
            create_beveled_box("Ear_R", (0.05, 0.08, 0.10), (-0.20, 0.0, 1.51), mat_skin, col, 0.015),
            # Face features (on -Y front)
            create_beveled_box("Eye_L", (0.055, 0.025, 0.075), (0.085, -0.18, 1.52), mat_eye, col, 0.005),
            create_beveled_box("Eye_R", (0.055, 0.025, 0.075), (-0.085, -0.18, 1.52), mat_eye, col, 0.005),
            create_beveled_box("EyeSpec_L", (0.022, 0.028, 0.022), (0.075, -0.183, 1.54), mat_white, col, 0.0),
            create_beveled_box("EyeSpec_R", (0.022, 0.028, 0.022), (-0.095, -0.183, 1.54), mat_white, col, 0.0),
            create_beveled_box("Brow_L", (0.075, 0.025, 0.022), (0.085, -0.18, 1.585), mat_hair, col, 0.003),
            create_beveled_box("Brow_R", (0.075, 0.025, 0.022), (-0.085, -0.18, 1.585), mat_hair, col, 0.003),
            create_beveled_box("Mouth", (0.085, 0.022, 0.024), (0.0, -0.18, 1.42), mat_mouth, col, 0.004),
        ],
        "UpperArm.L": [
            create_beveled_box("UpperArm_L_Mesh", (0.14, 0.14, 0.27), (0.27, 0.0, 1.12), mat_hoodie, col, 0.025),
        ],
        "LowerArm.L": [
            create_beveled_box("LowerArm_L_Mesh", (0.125, 0.125, 0.22), (0.27, 0.0, 0.87), mat_hoodie, col, 0.02),
            create_beveled_box("Hand_L", (0.10, 0.10, 0.10), (0.27, 0.0, 0.72), mat_skin, col, 0.02),
        ],
        "UpperArm.R": [
            create_beveled_box("UpperArm_R_Mesh", (0.14, 0.14, 0.27), (-0.27, 0.0, 1.12), mat_hoodie, col, 0.025),
        ],
        "LowerArm.R": [
            create_beveled_box("LowerArm_R_Mesh", (0.125, 0.125, 0.22), (-0.27, 0.0, 0.87), mat_hoodie, col, 0.02),
            create_beveled_box("Hand_R", (0.10, 0.10, 0.10), (-0.27, 0.0, 0.72), mat_skin, col, 0.02),
        ],
        "Thigh.L": [
            create_beveled_box("Thigh_L_Mesh", (0.16, 0.17, 0.36), (0.12, 0.0, 0.62), mat_jeans, col, 0.025),
        ],
        "Shin.L": [
            create_beveled_box("Shin_L_Mesh", (0.14, 0.15, 0.34), (0.12, 0.0, 0.28), mat_jeans, col, 0.02),
        ],
        "Foot.L": [
            create_beveled_box("Shoe_L", (0.15, 0.24, 0.10), (0.12, -0.04, 0.06), mat_shoes, col, 0.02),
            create_beveled_box("Sole_L", (0.155, 0.245, 0.03), (0.12, -0.04, 0.015), mat_accent, col, 0.005),
        ],
        "Thigh.R": [
            create_beveled_box("Thigh_R_Mesh", (0.16, 0.17, 0.36), (-0.12, 0.0, 0.62), mat_jeans, col, 0.025),
        ],
        "Shin.R": [
            create_beveled_box("Shin_R_Mesh", (0.14, 0.15, 0.34), (-0.12, 0.0, 0.28), mat_jeans, col, 0.02),
        ],
        "Foot.R": [
            create_beveled_box("Shoe_R", (0.15, 0.24, 0.10), (-0.12, -0.04, 0.06), mat_shoes, col, 0.02),
            create_beveled_box("Sole_R", (0.155, 0.245, 0.03), (-0.12, -0.04, 0.015), mat_accent, col, 0.005),
        ],
    }

    # Parent each mesh cleanly to its bone keeping world transform
    for bone_name, objs in parts_by_bone.items():
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        arm_obj.select_set(True)
        bpy.context.view_layer.objects.active = arm_obj
        arm_obj.data.bones.active = arm_obj.data.bones[bone_name]
        bpy.ops.object.parent_set(type="BONE", keep_transform=True)

    bpy.ops.object.select_all(action="DESELECT")
    return arm_obj


def reset_pose(arm_obj):
    for pb in arm_obj.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)


def key_pose(arm_obj, frame, pose_dict):
    """Set bone rotations (degrees) and optional locations, then insert keyframes."""
    reset_pose(arm_obj)
    for bname, vals in pose_dict.items():
        pb = arm_obj.pose.bones[bname]
        if "loc" in vals:
            pb.location = vals["loc"]
        if "rot" in vals:
            rx, ry, rz = vals["rot"]
            pb.rotation_euler = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ")
    for pb in arm_obj.pose.bones:
        pb.keyframe_insert(data_path="location", frame=frame)
        pb.keyframe_insert(data_path="rotation_euler", frame=frame)


def create_action(arm_obj, name, num_frames, fps, keyframes_list):
    """Create a looping Action with explicit frame_start=1, frame_end=num_frames."""
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    act.use_frame_range = True
    act.frame_start = 1
    act.frame_end = num_frames
    act["sprite_fps"] = fps

    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = act

    for frame_num, pose_dict in keyframes_list:
        key_pose(arm_obj, frame_num, pose_dict)

    # Set linear interpolation for crisp, punchy pixel-art timing
    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"

    return act


def build_demo_actions(arm_obj):
    # 1. idle (4 frames, 6 fps)
    idle_1 = {
        "Pelvis": {"loc": (0.0, 0.0, 0.0)},
        "Spine": {"rot": (2, 0, 0)},
        "Head": {"rot": (0, 2, -2)},
        "UpperArm.L": {"rot": (5, 0, 8)},
        "LowerArm.L": {"rot": (-12, 0, 0)},
        "UpperArm.R": {"rot": (5, 0, -8)},
        "LowerArm.R": {"rot": (-12, 0, 0)},
    }
    idle_3 = {
        "Pelvis": {"loc": (0.0, 0.03, 0.0)},  # Pelvis bone local Y points up!
        "Spine": {"rot": (-2, 0, 0)},
        "Head": {"rot": (-3, -2, 2)},
        "UpperArm.L": {"rot": (0, 0, 12)},
        "LowerArm.L": {"rot": (-18, 0, 0)},
        "UpperArm.R": {"rot": (0, 0, -12)},
        "LowerArm.R": {"rot": (-18, 0, 0)},
    }
    create_action(arm_obj, "idle", 4, 6, [(1, idle_1), (3, idle_3), (5, idle_1)])

    # 2. walk (8 frames, 10 fps) — full cycle
    walk_1 = {  # Right leg forward, Left arm forward
        "Pelvis": {"loc": (0.0, -0.03, 0.0), "rot": (0, 6, 0)},
        "Spine": {"rot": (6, -8, 0)},
        "Head": {"rot": (-4, 4, 0)},
        "Thigh.R": {"rot": (-32, 0, 0)},
        "Shin.R": {"rot": (12, 0, 0)},
        "Thigh.L": {"rot": (28, 0, 0)},
        "Shin.L": {"rot": (22, 0, 0)},
        "UpperArm.L": {"rot": (-30, 0, 10)},
        "LowerArm.L": {"rot": (-25, 0, 0)},
        "UpperArm.R": {"rot": (28, 0, -10)},
        "LowerArm.R": {"rot": (-15, 0, 0)},
    }
    walk_3 = {  # Passing right
        "Pelvis": {"loc": (0.0, 0.04, 0.0), "rot": (0, 0, 0)},
        "Spine": {"rot": (4, 0, 0)},
        "Head": {"rot": (-2, 0, 0)},
        "Thigh.R": {"rot": (-5, 0, 0)},
        "Shin.R": {"rot": (8, 0, 0)},
        "Thigh.L": {"rot": (-10, 0, 0)},
        "Shin.L": {"rot": (48, 0, 0)},
        "UpperArm.L": {"rot": (0, 0, 8)},
        "LowerArm.L": {"rot": (-18, 0, 0)},
        "UpperArm.R": {"rot": (0, 0, -8)},
        "LowerArm.R": {"rot": (-18, 0, 0)},
    }
    walk_5 = {  # Left leg forward, Right arm forward
        "Pelvis": {"loc": (0.0, -0.03, 0.0), "rot": (0, -6, 0)},
        "Spine": {"rot": (6, 8, 0)},
        "Head": {"rot": (-4, -4, 0)},
        "Thigh.L": {"rot": (-32, 0, 0)},
        "Shin.L": {"rot": (12, 0, 0)},
        "Thigh.R": {"rot": (28, 0, 0)},
        "Shin.R": {"rot": (22, 0, 0)},
        "UpperArm.R": {"rot": (-30, 0, -10)},
        "LowerArm.R": {"rot": (-25, 0, 0)},
        "UpperArm.L": {"rot": (28, 0, 10)},
        "LowerArm.L": {"rot": (-15, 0, 0)},
    }
    walk_7 = {  # Passing left
        "Pelvis": {"loc": (0.0, 0.04, 0.0), "rot": (0, 0, 0)},
        "Spine": {"rot": (4, 0, 0)},
        "Head": {"rot": (-2, 0, 0)},
        "Thigh.L": {"rot": (-5, 0, 0)},
        "Shin.L": {"rot": (8, 0, 0)},
        "Thigh.R": {"rot": (-10, 0, 0)},
        "Shin.R": {"rot": (48, 0, 0)},
        "UpperArm.L": {"rot": (0, 0, 8)},
        "LowerArm.L": {"rot": (-18, 0, 0)},
        "UpperArm.R": {"rot": (0, 0, -8)},
        "LowerArm.R": {"rot": (-18, 0, 0)},
    }
    create_action(arm_obj, "walk", 8, 10, [(1, walk_1), (3, walk_3), (5, walk_5), (7, walk_7), (9, walk_1)])

    # 3. sit (4 frames, 6 fps)
    sit_1 = {
        "Pelvis": {"loc": (0.0, -0.19, 0.06)},
        "Spine": {"rot": (-6, 0, 0)},
        "Head": {"rot": (4, 0, 2)},
        "Thigh.L": {"rot": (-82, 0, 8)},
        "Shin.L": {"rot": (82, 0, 0)},
        "Thigh.R": {"rot": (-82, 0, -8)},
        "Shin.R": {"rot": (82, 0, 0)},
        "UpperArm.L": {"rot": (-18, 0, 12)},
        "LowerArm.L": {"rot": (-45, 0, -10)},
        "UpperArm.R": {"rot": (-18, 0, -12)},
        "LowerArm.R": {"rot": (-45, 0, 10)},
    }
    sit_3 = {
        "Pelvis": {"loc": (0.0, -0.17, 0.06)},
        "Spine": {"rot": (-2, 0, 0)},
        "Head": {"rot": (0, 0, -3)},
        "Thigh.L": {"rot": (-82, 0, 8)},
        "Shin.L": {"rot": (82, 0, 0)},
        "Thigh.R": {"rot": (-82, 0, -8)},
        "Shin.R": {"rot": (82, 0, 0)},
        "UpperArm.L": {"rot": (-22, 0, 15)},
        "LowerArm.L": {"rot": (-50, 0, -10)},
        "UpperArm.R": {"rot": (-22, 0, -15)},
        "LowerArm.R": {"rot": (-50, 0, 10)},
    }
    create_action(arm_obj, "sit", 4, 6, [(1, sit_1), (3, sit_3), (5, sit_1)])

    # 4. chat (6 frames, 8 fps) — friendly gesturing & nodding
    chat_1 = {
        "Pelvis": {"loc": (0.0, 0.0, 0.0)},
        "Spine": {"rot": (4, 6, 0)},
        "Head": {"rot": (-5, -6, 4)},
        "UpperArm.L": {"rot": (-38, 0, 16)},
        "LowerArm.L": {"rot": (-62, 0, -12)},
        "UpperArm.R": {"rot": (-12, 0, -10)},
        "LowerArm.R": {"rot": (-30, 0, 8)},
    }
    chat_3 = {
        "Pelvis": {"loc": (0.0, 0.02, 0.0)},
        "Spine": {"rot": (2, -6, 0)},
        "Head": {"rot": (6, 6, -4)},
        "UpperArm.L": {"rot": (-15, 0, 12)},
        "LowerArm.L": {"rot": (-35, 0, -8)},
        "UpperArm.R": {"rot": (-44, 0, -18)},
        "LowerArm.R": {"rot": (-68, 0, 15)},
    }
    chat_5 = {
        "Pelvis": {"loc": (0.0, 0.01, 0.0)},
        "Spine": {"rot": (5, 2, 0)},
        "Head": {"rot": (-2, 0, 2)},
        "UpperArm.L": {"rot": (-30, 0, 20)},
        "LowerArm.L": {"rot": (-55, 0, 0)},
        "UpperArm.R": {"rot": (-30, 0, -20)},
        "LowerArm.R": {"rot": (-55, 0, 0)},
    }
    create_action(arm_obj, "chat", 6, 8, [(1, chat_1), (3, chat_3), (5, chat_5), (7, chat_1)])

    # 5. argue (6 frames, 10 fps) — heated lean forward & emphatic arm gestures
    argue_1 = {
        "Pelvis": {"loc": (0.0, -0.04, 0.0)},
        "Spine": {"rot": (16, 12, 0)},
        "Head": {"rot": (-10, -14, -6)},
        "Thigh.L": {"rot": (-10, 0, 10)},
        "Shin.L": {"rot": (12, 0, 0)},
        "Thigh.R": {"rot": (10, 0, -10)},
        "Shin.R": {"rot": (10, 0, 0)},
        "UpperArm.L": {"rot": (-82, 0, 22)},
        "LowerArm.L": {"rot": (-25, 0, 0)},
        "UpperArm.R": {"rot": (-35, 0, -26)},
        "LowerArm.R": {"rot": (-75, 0, 12)},
    }
    argue_3 = {
        "Pelvis": {"loc": (0.0, 0.01, 0.0)},
        "Spine": {"rot": (12, -12, 0)},
        "Head": {"rot": (-6, 14, 6)},
        "Thigh.L": {"rot": (-10, 0, 10)},
        "Shin.L": {"rot": (12, 0, 0)},
        "Thigh.R": {"rot": (10, 0, -10)},
        "Shin.R": {"rot": (10, 0, 0)},
        "UpperArm.L": {"rot": (-35, 0, 26)},
        "LowerArm.L": {"rot": (-75, 0, -12)},
        "UpperArm.R": {"rot": (-85, 0, -22)},
        "LowerArm.R": {"rot": (-22, 0, 0)},
    }
    argue_5 = {
        "Pelvis": {"loc": (0.0, -0.03, 0.0)},
        "Spine": {"rot": (18, 0, 0)},
        "Head": {"rot": (-12, 0, 0)},
        "Thigh.L": {"rot": (-10, 0, 10)},
        "Shin.L": {"rot": (12, 0, 0)},
        "Thigh.R": {"rot": (10, 0, -10)},
        "Shin.R": {"rot": (10, 0, 0)},
        "UpperArm.L": {"rot": (-68, 0, 38)},
        "LowerArm.L": {"rot": (-35, 0, 0)},
        "UpperArm.R": {"rot": (-68, 0, -38)},
        "LowerArm.R": {"rot": (-35, 0, 0)},
    }
    create_action(arm_obj, "argue", 6, 10, [(1, argue_1), (3, argue_3), (5, argue_5), (7, argue_1)])

    # 6. flirt (6 frames, 8 fps) — playful hip sway, tilted head, cheeky wave
    flirt_1 = {
        "Pelvis": {"loc": (0.04, 0.0, 0.0), "rot": (0, 8, -8)},
        "Spine": {"rot": (-4, -10, 10)},
        "Head": {"rot": (4, 8, 14)},
        "Thigh.L": {"rot": (-6, 0, 6)},
        "Thigh.R": {"rot": (4, 0, -6)},
        "UpperArm.L": {"rot": (-105, 0, 28)},
        "LowerArm.L": {"rot": (-45, 0, -25)},
        "UpperArm.R": {"rot": (10, 0, -26)},
        "LowerArm.R": {"rot": (-58, 0, 30)},
    }
    flirt_4 = {
        "Pelvis": {"loc": (-0.04, 0.02, 0.0), "rot": (0, -8, 8)},
        "Spine": {"rot": (-4, 10, -10)},
        "Head": {"rot": (6, -8, -12)},
        "Thigh.L": {"rot": (4, 0, 6)},
        "Thigh.R": {"rot": (-6, 0, -6)},
        "UpperArm.L": {"rot": (-118, 0, 38)},
        "LowerArm.L": {"rot": (-25, 0, -10)},
        "UpperArm.R": {"rot": (12, 0, -28)},
        "LowerArm.R": {"rot": (-62, 0, 32)},
    }
    create_action(arm_obj, "flirt", 6, 8, [(1, flirt_1), (4, flirt_4), (7, flirt_1)])

    # 7. sleep (4 frames, 4 fps) — curled up resting near floor with slow breathing
    sleep_1 = {
        "Root": {"loc": (0.62, 0.32, 0.0), "rot": (0, 0, 86)},
        "Pelvis": {"loc": (0.0, 0.0, 0.0)},
        "Spine": {"rot": (12, 0, 6)},
        "Head": {"rot": (18, 0, 14)},
        "Thigh.L": {"rot": (-52, 0, 12)},
        "Shin.L": {"rot": (78, 0, 0)},
        "Thigh.R": {"rot": (-40, 0, -6)},
        "Shin.R": {"rot": (65, 0, 0)},
        "UpperArm.L": {"rot": (-65, 0, 20)},
        "LowerArm.L": {"rot": (-85, 0, -15)},
        "UpperArm.R": {"rot": (-85, 0, -15)},
        "LowerArm.R": {"rot": (-90, 0, 25)},
    }
    sleep_3 = {
        "Root": {"loc": (0.62, 0.33, 0.0), "rot": (0, 0, 86)},
        "Pelvis": {"loc": (0.0, 0.0, 0.0)},
        "Spine": {"rot": (6, 0, 4)},
        "Head": {"rot": (14, 0, 12)},
        "Thigh.L": {"rot": (-50, 0, 12)},
        "Shin.L": {"rot": (76, 0, 0)},
        "Thigh.R": {"rot": (-38, 0, -6)},
        "Shin.R": {"rot": (63, 0, 0)},
        "UpperArm.L": {"rot": (-62, 0, 22)},
        "LowerArm.L": {"rot": (-82, 0, -15)},
        "UpperArm.R": {"rot": (-82, 0, -15)},
        "LowerArm.R": {"rot": (-88, 0, 25)},
    }
    create_action(arm_obj, "sleep", 4, 4, [(1, sleep_1), (3, sleep_3), (5, sleep_1)])

    # Leave idle active on frame 1 so the template opens in a clean standing pose
    arm_obj.animation_data.action = bpy.data.actions["idle"]
    bpy.context.scene.frame_start = 1
    bpy.context.scene.frame_end = 8
    bpy.context.scene.frame_set(1)


PANEL_SCRIPT = '''"""
Blender 4.2+ N-Panel UI for Pixel-Art Sprite-Sheet Export ("Sprite Export" tab).
Self-contained: runs the embedded export_sprites.py text block directly.
"""

import os
import types
import bpy


def _load_exporter_module():
    txt = bpy.data.texts.get("export_sprites.py")
    if txt is not None:
        mod = types.ModuleType("export_sprites_embedded")
        exec(compile(txt.as_string(), "export_sprites.py", "exec"), mod.__dict__)
        return mod
    # Fallback: try alongside .blend file
    blend_dir = os.path.dirname(bpy.data.filepath)
    candidate = os.path.join(blend_dir, "export_sprites.py")
    if os.path.isfile(candidate):
        with open(candidate, "r", encoding="utf-8") as f:
            src = f.read()
        mod = types.ModuleType("export_sprites_file")
        exec(compile(src, candidate, "exec"), mod.__dict__)
        return mod
    raise RuntimeError("Could not find embedded 'export_sprites.py' text block.")


def _armature_poll(self, obj):
    return obj.type == "ARMATURE"


class PixelSpriteSettings(bpy.types.PropertyGroup):
    housemate_id: bpy.props.StringProperty(
        name="Housemate ID",
        description="Output subfolder name (public/sprites/<housemateId>/)",
        default="demo_housemate",
    )
    output_dir: bpy.props.StringProperty(
        name="Output Folder",
        description="Root sprites folder (e.g. //sprites or your PixiJS public/sprites folder)",
        subtype="DIR_PATH",
        default="//sprites",
    )
    armature: bpy.props.PointerProperty(
        name="Target Armature",
        type=bpy.types.Object,
        poll=_armature_poll,
        description="Armature whose Actions will be exported (auto-detects if blank)",
    )
    frame_size: bpy.props.IntProperty(
        name="Frame Size",
        description="Final square frame size in pixels (default 256)",
        default=256,
        min=32,
        max=1024,
    )
    pixel_scale: bpy.props.EnumProperty(
        name="Pixel Scale",
        description="Render resolution before nearest-neighbour upscale to Frame Size",
        items=[
            ("1", "1x (Native 256px)", "Render at full 256x256"),
            ("2", "2x (Retro 128px -> 256px)", "Render at 128x128, upscale 2x nearest"),
            ("4", "4x (Chunky 64px -> 256px)", "Render at 64x64, upscale 4x nearest"),
        ],
        default="2",
    )
    crisp_outline: bpy.props.BoolProperty(
        name="Crisp 1px Outline",
        description="Add a crisp 1-pixel dark outline in pixel-art space before upscaling",
        default=True,
    )
    keep_frames: bpy.props.BoolProperty(
        name="Keep Individual Frames",
        description="Also save individual frame PNGs in a frames/ subfolder",
        default=False,
    )


class PIXELSPRITE_OT_export_all(bpy.types.Operator):
    bl_idname = "pixelsprite.export_all"
    bl_label = "Export All Actions"
    bl_description = "Render all Actions as crisp horizontal RGBA sprite strips + manifest.json"

    def execute(self, context):
        props = context.scene.pixel_sprite_settings
        try:
            exporter = _load_exporter_module()
            arm_name = props.armature.name if props.armature else None
            char_dir, manifest = exporter.export_sprites(
                housemate_id=props.housemate_id.strip() or "housemate",
                out_dir=props.output_dir or "//sprites",
                armature_name=arm_name,
                size=props.frame_size,
                pixel_scale=int(props.pixel_scale),
                outline_px=1 if props.crisp_outline else 0,
                keep_frames=props.keep_frames,
            )
        except Exception as exc:
            self.report({"ERROR"}, f"Sprite export failed: {exc}")
            return {"CANCELLED"}

        n_act = len(manifest.get("actions", {}))
        self.report({"INFO"}, f"Exported {n_act} sprite strips to {char_dir}")
        return {"FINISHED"}


class PIXELSPRITE_PT_panel(bpy.types.Panel):
    bl_label = "Sprite Export"
    bl_idname = "PIXELSPRITE_PT_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Sprite Export"

    def draw(self, context):
        layout = self.layout
        props = context.scene.pixel_sprite_settings

        col = layout.column(align=True)
        col.prop(props, "housemate_id")
        col.prop(props, "output_dir")
        col.prop(props, "armature")

        layout.separator()
        box = layout.box()
        box.label(text="Pixel-Art Output", icon="IMAGE_DATA")
        box.prop(props, "frame_size")
        box.prop(props, "pixel_scale")
        box.prop(props, "crisp_outline")
        box.prop(props, "keep_frames")

        layout.separator()
        row = layout.row()
        row.scale_y = 1.5
        row.operator("pixelsprite.export_all", icon="RENDER_ANIMATION")

        n_actions = len([a for a in bpy.data.actions if not a.name.startswith("_")])
        layout.label(text=f"Actions ready: {n_actions}", icon="ACTION")


CLASSES = (
    PixelSpriteSettings,
    PIXELSPRITE_OT_export_all,
    PIXELSPRITE_PT_panel,
)


def register():
    for cls in CLASSES:
        bpy.utils.register_class(cls)
    bpy.types.Scene.pixel_sprite_settings = bpy.props.PointerProperty(type=PixelSpriteSettings)


def unregister():
    if hasattr(bpy.types.Scene, "pixel_sprite_settings"):
        del bpy.types.Scene.pixel_sprite_settings
    for cls in reversed(CLASSES):
        bpy.utils.unregister_class(cls)


if __name__ == "__main__":
    register()
'''


def embed_scripts(arm_obj):
    with open(EXPORT_SCRIPT_PATH, "r", encoding="utf-8") as f:
        export_src = f.read()

    t_exp = bpy.data.texts.new("export_sprites.py")
    t_exp.from_string(export_src)

    t_ui = bpy.data.texts.new("sprite_exporter_panel.py")
    t_ui.from_string(PANEL_SCRIPT)
    t_ui.use_module = True  # Auto-register when Auto Run Python Scripts is enabled

    # Register now so default scene property values are saved into the .blend
    ns = {"__name__": "__main__"}
    exec(compile(PANEL_SCRIPT, "sprite_exporter_panel.py", "exec"), ns)
    bpy.context.scene.pixel_sprite_settings.armature = arm_obj


def main():
    clear_scene()
    scene = bpy.context.scene
    setup_render_settings(scene)
    build_pixel_toon_node_group()

    col_cam = get_or_create_collection("Camera_and_Lights")
    col_char = get_or_create_collection("DemoCharacter")

    setup_camera_and_lights(scene, col_cam)
    arm_obj = build_demo_character(col_char)
    build_demo_actions(arm_obj)
    embed_scripts(arm_obj)

    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    print(f"[BuildTemplate] Saved {OUT_BLEND}")


if __name__ == "__main__":
    main()
