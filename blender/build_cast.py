#!/usr/bin/env python3
"""
Builds all 6 rigged AI Big Brother housemates as individual Blender 4.2+ files:
  /workspace/pixel-sprites/characters/{marco,elena,devon,sora,camila,viktor}.blend
and optionally batch-exports all 11 sprite strips + manifest.json per housemate.

Usage:
  # Build .blend files only:
  blender -b -P /workspace/pixel-sprites/build_cast.py

  # Build .blend files AND export all 6 housemates directly to PixiJS public/sprites:
  xvfb-run -a blender -b -P /workspace/pixel-sprites/build_cast.py -- \
      --export-dir /workspace/ai-big-brother/public/sprites \
      --size 256 --pixel-scale 2 --outline-px 1
"""

import argparse
import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import build_template as tpl
import export_sprites as exporter

CHARACTERS_DIR = os.path.join(SCRIPT_DIR, "characters")


def hex_to_linear(hex_str):
    """Convert sRGB hex '#RRGGBB' to Blender linear RGBA tuple."""
    h = hex_str.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))

    def s2l(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (s2l(r), s2l(g), s2l(b), 1.0)


SKIN_HEX = {
    "olive": "#d4a373",
    "fair": "#f5cfb6",
    "deep": "#6e4228",
    "light": "#f2d6c3",
    "tan": "#c68b59",
    "warm_fair": "#e8b896",
}

CAST = [
    {
        "id": "marco",
        "name": "Marco",
        "skin": "olive",
        "hair_style": "slick",
        "hair_hex": "#2c1e16",
        "outfit_style": "hoodie",
        "primary_hex": "#d97706",
        "secondary_hex": "#fef3c7",
        "pants_hex": "#2d3748",
        "shoe_hex": "#1f242d",
        "height_scale": 1.00,
        "shoulder_scale": 1.03,
        "waist_scale": 1.00,
    },
    {
        "id": "elena",
        "name": "Elena",
        "skin": "fair",
        "hair_style": "long_wavy",
        "hair_hex": "#c08457",
        "outfit_style": "dress",
        "primary_hex": "#db2777",
        "secondary_hex": "#fbcfe8",
        "pants_hex": "#1f2937",
        "shoe_hex": "#18181b",
        "height_scale": 0.97,
        "shoulder_scale": 0.90,
        "waist_scale": 0.88,
    },
    {
        "id": "devon",
        "name": "Devon",
        "skin": "deep",
        "hair_style": "curly",
        "hair_hex": "#1a1514",
        "outfit_style": "sweater",
        "primary_hex": "#0284c7",
        "secondary_hex": "#bae6fd",
        "pants_hex": "#334155",
        "shoe_hex": "#1e2430",
        "height_scale": 1.02,
        "shoulder_scale": 1.02,
        "waist_scale": 1.02,
    },
    {
        "id": "sora",
        "name": "Sora",
        "skin": "light",
        "hair_style": "bob",
        "hair_hex": "#1e1b4b",
        "outfit_style": "jacket",
        "primary_hex": "#7c3aed",
        "secondary_hex": "#e9d5ff",
        "pants_hex": "#18181b",
        "shoe_hex": "#111116",
        "height_scale": 0.96,
        "shoulder_scale": 0.91,
        "waist_scale": 0.90,
    },
    {
        "id": "camila",
        "name": "Camila",
        "skin": "tan",
        "hair_style": "ponytail",
        "hair_hex": "#3b1d14",
        "outfit_style": "tank",
        "primary_hex": "#e11d48",
        "secondary_hex": "#fecdd3",
        "pants_hex": "#1e293b",
        "shoe_hex": "#181b24",
        "height_scale": 0.98,
        "shoulder_scale": 0.92,
        "waist_scale": 0.89,
    },
    {
        "id": "viktor",
        "name": "Viktor",
        "skin": "warm_fair",
        "hair_style": "spiky",
        "hair_hex": "#855e36",
        "outfit_style": "blazer",
        "primary_hex": "#15803d",
        "secondary_hex": "#dcfce7",
        "pants_hex": "#1c1917",
        "shoe_hex": "#141210",
        "height_scale": 1.05,
        "shoulder_scale": 1.13,
        "waist_scale": 1.06,
    },
]


def create_box(name, size_xyz, loc_xyz, mat, col, rot_deg=(0, 0, 0), bevel_w=0.02, segs=1):
    obj = tpl.create_beveled_box(name, size_xyz, loc_xyz, mat, col, bevel_w=bevel_w, segs=segs)
    if any(rot_deg):
        obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
    return obj


def create_skirt(name, top_w, top_d, bot_w, bot_d, height, loc_xyz, mat, col):
    """Create a flared A-line skirt mesh (trapezoidal prism with subtle bevel)."""
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm = bmesh.new()
    hz = height * 0.5
    tx, ty = top_w * 0.5, top_d * 0.5
    bx, by = bot_w * 0.5, bot_d * 0.5

    v_top = [
        bm.verts.new((-tx, -ty, hz)),
        bm.verts.new((tx, -ty, hz)),
        bm.verts.new((tx, ty, hz)),
        bm.verts.new((-tx, ty, hz)),
    ]
    v_bot = [
        bm.verts.new((-bx, -by, -hz)),
        bm.verts.new((bx, -by, -hz)),
        bm.verts.new((bx, by, -hz)),
        bm.verts.new((-bx, by, -hz)),
    ]
    bm.faces.new(v_top)
    bm.faces.new(list(reversed(v_bot)))
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new([v_top[i], v_bot[i], v_bot[j], v_top[j]])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.025, segments=1, affect="EDGES", clamp_overlap=True)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc_xyz
    obj.data.materials.append(mat)
    tpl.link_to_collection(obj, col)
    return obj


def create_sphere_blob(name, radius_xyz, loc_xyz, mat, col, segs=10, rings=8):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    for v in bm.verts:
        v.co.x *= radius_xyz[0]
        v.co.y *= radius_xyz[1]
        v.co.z *= radius_xyz[2]
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc_xyz
    obj.data.materials.append(mat)
    tpl.link_to_collection(obj, col)
    return obj


def build_hair(style, mat_hair, mat_sec, col, hz):
    """Build distinct pixel-readable hairstyle meshes positioned around head center z=hz."""
    objs = []
    if style == "slick":
        # Marco: sleek swept-back dark brown hair with clean temples
        objs.append(create_box("Hair_SlickTop", (0.40, 0.41, 0.14), (0.0, 0.04, hz + 0.16), mat_hair, col, rot_deg=(-10, 0, 0), bevel_w=0.035))
        objs.append(create_box("Hair_SlickCrest", (0.34, 0.20, 0.09), (0.0, -0.08, hz + 0.21), mat_hair, col, rot_deg=(-18, 0, 0), bevel_w=0.025))
        objs.append(create_box("Hair_SlickBack", (0.39, 0.15, 0.26), (0.0, 0.14, hz + 0.03), mat_hair, col, bevel_w=0.03))
        objs.append(create_box("Hair_Side_L", (0.05, 0.22, 0.14), (0.19, 0.04, hz + 0.08), mat_hair, col, bevel_w=0.015))
        objs.append(create_box("Hair_Side_R", (0.05, 0.22, 0.14), (-0.19, 0.04, hz + 0.08), mat_hair, col, bevel_w=0.015))

    elif style == "long_wavy":
        # Elena: voluminous crown + side bangs + long flowing wavy locks past shoulders
        objs.append(create_box("Hair_Crown", (0.43, 0.42, 0.17), (0.0, 0.02, hz + 0.16), mat_hair, col, bevel_w=0.04))
        objs.append(create_box("Hair_Bangs_L", (0.24, 0.10, 0.12), (0.09, -0.16, hz + 0.12), mat_hair, col, rot_deg=(0, 0, -12), bevel_w=0.025))
        objs.append(create_box("Hair_Bangs_R", (0.16, 0.09, 0.10), (-0.12, -0.16, hz + 0.13), mat_hair, col, rot_deg=(0, 0, 14), bevel_w=0.02))
        objs.append(create_box("Hair_BackUpper", (0.44, 0.18, 0.34), (0.0, 0.15, hz - 0.02), mat_hair, col, bevel_w=0.04))
        objs.append(create_box("Hair_BackLower", (0.48, 0.17, 0.28), (0.0, 0.17, hz - 0.27), mat_hair, col, rot_deg=(6, 0, 0), bevel_w=0.04))
        # Wavy side locks draping over shoulders
        objs.append(create_box("Hair_Lock_L1", (0.12, 0.15, 0.34), (0.22, 0.03, hz - 0.06), mat_hair, col, rot_deg=(0, 6, 0), bevel_w=0.03))
        objs.append(create_box("Hair_Lock_L2", (0.13, 0.14, 0.24), (0.24, -0.02, hz - 0.28), mat_hair, col, rot_deg=(0, -8, 0), bevel_w=0.03))
        objs.append(create_box("Hair_Lock_R1", (0.12, 0.15, 0.34), (-0.22, 0.03, hz - 0.06), mat_hair, col, rot_deg=(0, -6, 0), bevel_w=0.03))
        objs.append(create_box("Hair_Lock_R2", (0.13, 0.14, 0.24), (-0.24, -0.02, hz - 0.28), mat_hair, col, rot_deg=(0, 8, 0), bevel_w=0.03))

    elif style == "curly":
        # Devon: sculpted rounded curly afro volume (super unmistakable silhouette!)
        objs.append(create_sphere_blob("Afro_Main", (0.28, 0.27, 0.24), (0.0, 0.03, hz + 0.14), mat_hair, col, segs=12, rings=8))
        objs.append(create_sphere_blob("Afro_TopL", (0.16, 0.16, 0.15), (0.14, 0.00, hz + 0.23), mat_hair, col))
        objs.append(create_sphere_blob("Afro_TopR", (0.16, 0.16, 0.15), (-0.14, 0.00, hz + 0.23), mat_hair, col))
        objs.append(create_sphere_blob("Afro_SideL", (0.14, 0.18, 0.16), (0.21, 0.04, hz + 0.11), mat_hair, col))
        objs.append(create_sphere_blob("Afro_SideR", (0.14, 0.18, 0.16), (-0.21, 0.04, hz + 0.11), mat_hair, col))
        objs.append(create_sphere_blob("Afro_Back", (0.25, 0.16, 0.21), (0.0, 0.16, hz + 0.08), mat_hair, col))

    elif style == "bob":
        # Sora: clean chin-length bob framing face + crisp side bangs
        objs.append(create_box("Hair_BobTop", (0.43, 0.42, 0.16), (0.0, 0.02, hz + 0.16), mat_hair, col, bevel_w=0.035))
        objs.append(create_box("Hair_BobBack", (0.44, 0.17, 0.36), (0.0, 0.14, hz - 0.01), mat_hair, col, bevel_w=0.03))
        objs.append(create_box("Hair_BobSide_L", (0.11, 0.28, 0.34), (0.20, 0.01, hz - 0.02), mat_hair, col, rot_deg=(0, 5, 0), bevel_w=0.025))
        objs.append(create_box("Hair_BobSide_R", (0.11, 0.28, 0.34), (-0.20, 0.01, hz - 0.02), mat_hair, col, rot_deg=(0, -5, 0), bevel_w=0.025))
        objs.append(create_box("Hair_BobBangs", (0.38, 0.09, 0.11), (-0.03, -0.17, hz + 0.12), mat_hair, col, rot_deg=(0, 0, 8), bevel_w=0.02))

    elif style == "ponytail":
        # Camila: sleek crown + distinct high ponytail with blush hair tie protruding behind head
        objs.append(create_box("Hair_Crown", (0.41, 0.40, 0.15), (0.0, 0.02, hz + 0.15), mat_hair, col, bevel_w=0.035))
        objs.append(create_box("Hair_Back", (0.40, 0.14, 0.28), (0.0, 0.13, hz + 0.02), mat_hair, col, bevel_w=0.03))
        objs.append(create_box("Hair_Bangs", (0.30, 0.08, 0.09), (0.05, -0.16, hz + 0.13), mat_hair, col, rot_deg=(0, 0, -10), bevel_w=0.02))
        # Blush scrunchie / hair tie + high protruding ponytail
        objs.append(create_box("Ponytail_Tie", (0.11, 0.09, 0.11), (0.0, 0.22, hz + 0.16), mat_sec, col, bevel_w=0.02))
        objs.append(create_box("Ponytail_Upper", (0.15, 0.24, 0.17), (0.0, 0.31, hz + 0.15), mat_hair, col, rot_deg=(-24, 0, 0), bevel_w=0.04))
        objs.append(create_box("Ponytail_Tail", (0.14, 0.15, 0.32), (0.0, 0.38, hz - 0.02), mat_hair, col, rot_deg=(14, 0, 0), bevel_w=0.035))

    elif style == "spiky":
        # Viktor: short sides + bold sculpted spiky tufts on top
        objs.append(create_box("Hair_Base", (0.40, 0.39, 0.12), (0.0, 0.02, hz + 0.15), mat_hair, col, bevel_w=0.025))
        objs.append(create_box("Hair_Back", (0.39, 0.14, 0.22), (0.0, 0.14, hz + 0.05), mat_hair, col, bevel_w=0.025))
        # 5 distinct sculpted spikes
        objs.append(create_box("Spike_C", (0.10, 0.14, 0.19), (0.0, -0.05, hz + 0.26), mat_hair, col, rot_deg=(-22, 0, 0), bevel_w=0.015))
        objs.append(create_box("Spike_L1", (0.10, 0.13, 0.17), (0.12, -0.04, hz + 0.24), mat_hair, col, rot_deg=(-18, -20, 0), bevel_w=0.015))
        objs.append(create_box("Spike_R1", (0.10, 0.13, 0.17), (-0.12, -0.04, hz + 0.24), mat_hair, col, rot_deg=(-18, 20, 0), bevel_w=0.015))
        objs.append(create_box("Spike_L2", (0.10, 0.13, 0.15), (0.10, 0.09, hz + 0.23), mat_hair, col, rot_deg=(15, -16, 0), bevel_w=0.015))
        objs.append(create_box("Spike_R2", (0.10, 0.13, 0.15), (-0.10, 0.09, hz + 0.23), mat_hair, col, rot_deg=(15, 16, 0), bevel_w=0.015))

    return objs


def build_housemate(spec, col):
    """Build one complete rigged housemate character using PixelToonShader."""
    hs = spec["height_scale"]
    ss = spec["shoulder_scale"]
    ws = spec["waist_scale"]

    # PixelToonShader materials converted cleanly from sRGB hex -> linear RGB
    mat_skin = tpl.make_toon_material(
        "Mat_Skin",
        hex_to_linear(SKIN_HEX[spec["skin"]]),
        shadow_tint=(0.56, 0.42, 0.48, 1.0),
        highlight_tint=(1.0, 0.92, 0.84, 1.0),
        shadow_th=0.36,
        highlight_th=0.84,
    )
    mat_hair = tpl.make_toon_material(
        "Mat_Hair",
        hex_to_linear(spec["hair_hex"]),
        shadow_tint=(0.38, 0.34, 0.48, 1.0),
        highlight_tint=(0.65, 0.58, 0.55, 1.0),
        shadow_th=0.36,
        highlight_th=0.84,
    )
    mat_pri = tpl.make_toon_material(
        "Mat_OutfitPrimary",
        hex_to_linear(spec["primary_hex"]),
        shadow_tint=(0.44, 0.36, 0.54, 1.0),
        highlight_tint=(1.0, 0.94, 0.88, 1.0),
        shadow_th=0.36,
        highlight_th=0.84,
    )
    mat_sec = tpl.make_toon_material(
        "Mat_OutfitSecondary",
        hex_to_linear(spec["secondary_hex"]),
        shadow_tint=(0.56, 0.54, 0.66, 1.0),
        highlight_tint=(1.0, 1.0, 1.0, 1.0),
        shadow_th=0.36,
        highlight_th=0.86,
    )
    mat_pants = tpl.make_toon_material(
        "Mat_Pants",
        hex_to_linear(spec["pants_hex"]),
        shadow_tint=(0.42, 0.40, 0.56, 1.0),
        highlight_tint=(0.65, 0.72, 0.85, 1.0),
        shadow_th=0.36,
        highlight_th=0.84,
    )
    mat_shoes = tpl.make_toon_material(
        "Mat_Shoes",
        hex_to_linear(spec["shoe_hex"]),
        shadow_tint=(0.40, 0.40, 0.50, 1.0),
        highlight_tint=(0.55, 0.58, 0.65, 1.0),
        shadow_th=0.36,
        highlight_th=0.84,
    )
    mat_eye = tpl.make_flat_material("Mat_Eye", (0.03, 0.03, 0.05, 1.0))
    mat_white = tpl.make_flat_material("Mat_White", (0.98, 0.98, 1.0, 1.0))
    mat_mouth = tpl.make_flat_material("Mat_Mouth", (0.30, 0.10, 0.12, 1.0))
    tpl.make_flat_material("Outline_Dark", (0.05, 0.04, 0.07, 1.0), backface_cull=True)

    # Create Armature scaled subtly by height_scale and shoulder_scale
    arm_name = f"{spec['name']}Rig"
    arm_data = bpy.data.armatures.new(arm_name)
    arm_obj = bpy.data.objects.new(arm_name, arm_data)
    arm_obj.show_in_front = True
    tpl.link_to_collection(arm_obj, col)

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

    sx = 0.25 * ss
    lx = 0.12 * ws

    add_bone("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.25 * hs))
    add_bone("Pelvis", (0.0, 0.0, 0.80 * hs), (0.0, 0.0, 0.92 * hs), "Root")
    add_bone("Spine", (0.0, 0.0, 0.92 * hs), (0.0, 0.0, 1.28 * hs), "Pelvis")
    add_bone("Head", (0.0, 0.0, 1.30 * hs), (0.0, 0.0, 1.68 * hs), "Spine")

    add_bone("UpperArm.L", (sx, 0.0, 1.24 * hs), (sx + 0.02, 0.0, 0.98 * hs), "Spine")
    add_bone("LowerArm.L", (sx + 0.02, 0.0, 0.98 * hs), (sx + 0.02, 0.0, 0.70 * hs), "UpperArm.L")

    add_bone("UpperArm.R", (-sx, 0.0, 1.24 * hs), (-(sx + 0.02), 0.0, 0.98 * hs), "Spine")
    add_bone("LowerArm.R", (-(sx + 0.02), 0.0, 0.98 * hs), (-(sx + 0.02), 0.0, 0.70 * hs), "UpperArm.R")

    add_bone("Thigh.L", (lx, 0.0, 0.79 * hs), (lx, 0.0, 0.45 * hs), "Pelvis")
    add_bone("Shin.L", (lx, 0.0, 0.45 * hs), (lx, 0.0, 0.11 * hs), "Thigh.L")
    add_bone("Foot.L", (lx, 0.0, 0.11 * hs), (lx, -0.14, 0.05 * hs), "Shin.L")

    add_bone("Thigh.R", (-lx, 0.0, 0.79 * hs), (-lx, 0.0, 0.45 * hs), "Pelvis")
    add_bone("Shin.R", (-lx, 0.0, 0.45 * hs), (-lx, 0.0, 0.11 * hs), "Thigh.R")
    add_bone("Foot.R", (-lx, 0.0, 0.11 * hs), (-lx, -0.14, 0.05 * hs), "Shin.R")

    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    # Build torso, pelvis, sleeves, and legs tailored to outfit_style
    ostyle = spec["outfit_style"]
    tw = 0.41 * ss
    td = 0.25 * ws
    hz = 1.51 * hs
    arm_x = sx + 0.02

    pelvis_parts = []
    spine_parts = []
    uarm_l_parts, larm_l_parts = [], []
    uarm_r_parts, larm_r_parts = [], []

    # Pelvis / Skirt
    if ostyle == "dress":
        pelvis_parts.append(create_skirt("Dress_Skirt", tw * 0.90, td * 0.95, tw * 1.48, td * 1.45, 0.42 * hs, (0.0, 0.0, 0.70 * hs), mat_pri, col))
        pelvis_parts.append(create_box("Dress_Belt", (tw * 0.94, td * 1.02, 0.065), (0.0, 0.0, 0.90 * hs), mat_sec, col, bevel_w=0.015))
    else:
        pelvis_parts.append(create_box("Pelvis_Mesh", (0.37 * ws, 0.24 * ws, 0.15 * hs), (0.0, 0.0, 0.83 * hs), mat_pants, col, bevel_w=0.02))

    # Torso & Outfit Details
    if ostyle == "hoodie":
        spine_parts.append(create_box("Torso_Hoodie", (tw, td + 0.02, 0.41 * hs), (0.0, 0.0, 1.09 * hs), mat_pri, col, bevel_w=0.03))
        spine_parts.append(create_box("Hoodie_Pocket", (tw * 0.62, 0.06, 0.14 * hs), (0.0, -(td * 0.5 + 0.01), 0.98 * hs), mat_pri, col, bevel_w=0.015))
        spine_parts.append(create_box("Hoodie_Hood", (tw * 0.76, td * 0.95, 0.11 * hs), (0.0, 0.05, 1.30 * hs), mat_pri, col, bevel_w=0.025))
        spine_parts.append(create_box("Hoodie_Hem", (tw + 0.01, td + 0.03, 0.05), (0.0, 0.0, 0.90 * hs), mat_sec, col, bevel_w=0.01))
        # Cream drawstrings on chest
        spine_parts.append(create_box("Drawstring_L", (0.026, 0.03, 0.16 * hs), (0.06, -(td * 0.5 + 0.01), 1.18 * hs), mat_sec, col, bevel_w=0.005))
        spine_parts.append(create_box("Drawstring_R", (0.026, 0.03, 0.16 * hs), (-0.06, -(td * 0.5 + 0.01), 1.18 * hs), mat_sec, col, bevel_w=0.005))

    elif ostyle == "dress":
        spine_parts.append(create_box("Dress_Bodice", (tw * 0.94, td * 0.94, 0.39 * hs), (0.0, 0.0, 1.09 * hs), mat_pri, col, bevel_w=0.03))
        spine_parts.append(create_box("Dress_CollarTrim", (tw * 0.65, td * 0.98, 0.055), (0.0, -0.01, 1.26 * hs), mat_sec, col, bevel_w=0.015))

    elif ostyle == "sweater":
        spine_parts.append(create_box("Sweater_Body", (tw + 0.02, td + 0.03, 0.42 * hs), (0.0, 0.0, 1.09 * hs), mat_pri, col, bevel_w=0.035))
        spine_parts.append(create_box("Sweater_Stripe", (tw + 0.03, td + 0.04, 0.08 * hs), (0.0, 0.0, 1.13 * hs), mat_sec, col, bevel_w=0.01))
        spine_parts.append(create_box("Sweater_Collar", (0.22, 0.20, 0.07), (0.0, 0.0, 1.30 * hs), mat_sec, col, bevel_w=0.02))

    elif ostyle == "jacket":
        spine_parts.append(create_box("Jacket_InnerShirt", (tw * 0.88, td * 0.92, 0.39 * hs), (0.0, -0.01, 1.09 * hs), mat_sec, col, bevel_w=0.02))
        # Left & right structured open jacket panels + raised collar
        spine_parts.append(create_box("Jacket_Panel_L", (tw * 0.40, td + 0.03, 0.41 * hs), (tw * 0.32, 0.01, 1.09 * hs), mat_pri, col, bevel_w=0.022))
        spine_parts.append(create_box("Jacket_Panel_R", (tw * 0.40, td + 0.03, 0.41 * hs), (-tw * 0.32, 0.01, 1.09 * hs), mat_pri, col, bevel_w=0.022))
        spine_parts.append(create_box("Jacket_Back", (tw + 0.01, 0.10, 0.41 * hs), (0.0, td * 0.35, 1.09 * hs), mat_pri, col, bevel_w=0.022))
        spine_parts.append(create_box("Jacket_Collar", (tw * 0.72, td * 0.85, 0.09), (0.0, 0.03, 1.30 * hs), mat_pri, col, bevel_w=0.02))

    elif ostyle == "tank":
        spine_parts.append(create_box("Tank_Body", (tw * 0.92, td * 0.92, 0.39 * hs), (0.0, 0.0, 1.09 * hs), mat_pri, col, bevel_w=0.028))
        spine_parts.append(create_box("Tank_TopTrim", (tw * 0.86, td * 0.96, 0.045), (0.0, -0.005, 1.25 * hs), mat_sec, col, bevel_w=0.01))
        spine_parts.append(create_box("Tank_Belt", (tw * 0.96, td * 0.98, 0.055), (0.0, 0.0, 0.90 * hs), mat_sec, col, bevel_w=0.012))

    elif ostyle == "blazer":
        spine_parts.append(create_box("Blazer_Shirt", (tw * 0.86, td * 0.90, 0.40 * hs), (0.0, -0.015, 1.10 * hs), mat_sec, col, bevel_w=0.02))
        spine_parts.append(create_box("Blazer_Side_L", (tw * 0.42, td + 0.03, 0.44 * hs), (tw * 0.33, 0.01, 1.08 * hs), mat_pri, col, bevel_w=0.025))
        spine_parts.append(create_box("Blazer_Side_R", (tw * 0.42, td + 0.03, 0.44 * hs), (-tw * 0.33, 0.01, 1.08 * hs), mat_pri, col, bevel_w=0.025))
        spine_parts.append(create_box("Blazer_Back", (tw + 0.02, 0.11, 0.44 * hs), (0.0, td * 0.36, 1.08 * hs), mat_pri, col, bevel_w=0.025))
        # Broad shoulder pads + lapels
        spine_parts.append(create_box("Blazer_Shoulders", (tw + 0.06, td + 0.02, 0.10 * hs), (0.0, 0.01, 1.26 * hs), mat_pri, col, bevel_w=0.025))
        spine_parts.append(create_box("Blazer_PocketSq", (0.06, 0.03, 0.035), (tw * 0.28, -(td * 0.5 + 0.02), 1.16 * hs), mat_sec, col, bevel_w=0.005))

    # Arms (sleeveless tank vs cap-sleeve dress vs long sleeves)
    for side, sgn, u_list, l_list in [("L", 1, uarm_l_parts, larm_l_parts), ("R", -1, uarm_r_parts, larm_r_parts)]:
        ax = sgn * arm_x
        if ostyle == "tank":
            # Bare tan arms!
            u_list.append(create_box(f"UpperArm_{side}", (0.115, 0.115, 0.26 * hs), (ax, 0.0, 1.12 * hs), mat_skin, col, bevel_w=0.022))
            l_list.append(create_box(f"LowerArm_{side}", (0.105, 0.105, 0.22 * hs), (ax, 0.0, 0.87 * hs), mat_skin, col, bevel_w=0.02))
            l_list.append(create_box(f"Hand_{side}", (0.095, 0.095, 0.095), (ax, 0.0, 0.72 * hs), mat_skin, col, bevel_w=0.02))
        elif ostyle == "dress":
            # Cap sleeve + bare lower arm
            u_list.append(create_box(f"SleeveCap_{side}", (0.135, 0.135, 0.13 * hs), (ax, 0.0, 1.19 * hs), mat_pri, col, bevel_w=0.025))
            u_list.append(create_box(f"UpperArmSkin_{side}", (0.11, 0.11, 0.15 * hs), (ax, 0.0, 1.05 * hs), mat_skin, col, bevel_w=0.02))
            l_list.append(create_box(f"LowerArm_{side}", (0.10, 0.10, 0.22 * hs), (ax, 0.0, 0.87 * hs), mat_skin, col, bevel_w=0.02))
            l_list.append(create_box(f"Hand_{side}", (0.095, 0.095, 0.095), (ax, 0.0, 0.72 * hs), mat_skin, col, bevel_w=0.02))
        else:
            # Long sleeves with accent cuff
            aw = 0.145 * (1.06 if ostyle == "blazer" else 1.0)
            u_list.append(create_box(f"UpperArm_{side}", (aw, aw, 0.27 * hs), (ax, 0.0, 1.12 * hs), mat_pri, col, bevel_w=0.025))
            l_list.append(create_box(f"LowerArm_{side}", (aw * 0.88, aw * 0.88, 0.21 * hs), (ax, 0.0, 0.88 * hs), mat_pri, col, bevel_w=0.02))
            l_list.append(create_box(f"Cuff_{side}", (aw * 0.90, aw * 0.90, 0.045), (ax, 0.0, 0.78 * hs), mat_sec, col, bevel_w=0.01))
            l_list.append(create_box(f"Hand_{side}", (0.10, 0.10, 0.10), (ax, 0.0, 0.71 * hs), mat_skin, col, bevel_w=0.02))

    # Head + Face + Hair
    head_parts = [
        create_box("Neck", (0.12, 0.12, 0.09 * hs), (0.0, 0.0, 1.31 * hs), mat_skin, col, bevel_w=0.01),
        create_box("Head_Mesh", (0.37, 0.35, 0.37), (0.0, 0.0, hz), mat_skin, col, bevel_w=0.05, segs=2),
        create_box("Ear_L", (0.05, 0.08, 0.10), (0.195, 0.0, hz - 0.01), mat_skin, col, bevel_w=0.015),
        create_box("Ear_R", (0.05, 0.08, 0.10), (-0.195, 0.0, hz - 0.01), mat_skin, col, bevel_w=0.015),
        create_box("Eye_L", (0.055, 0.025, 0.072), (0.082, -0.175, hz + 0.005), mat_eye, col, bevel_w=0.005),
        create_box("Eye_R", (0.055, 0.025, 0.072), (-0.082, -0.175, hz + 0.005), mat_eye, col, bevel_w=0.005),
        create_box("EyeSpec_L", (0.022, 0.028, 0.022), (0.072, -0.178, hz + 0.024), mat_white, col, bevel_w=0.0),
        create_box("EyeSpec_R", (0.022, 0.028, 0.022), (-0.092, -0.178, hz + 0.024), mat_white, col, bevel_w=0.0),
        create_box("Brow_L", (0.074, 0.025, 0.022), (0.082, -0.175, hz + 0.068), mat_hair, col, bevel_w=0.003),
        create_box("Brow_R", (0.074, 0.025, 0.022), (-0.082, -0.175, hz + 0.068), mat_hair, col, bevel_w=0.003),
        create_box("Mouth", (0.082, 0.022, 0.024), (0.0, -0.175, hz - 0.095), mat_mouth, col, bevel_w=0.004),
    ]
    head_parts.extend(build_hair(spec["hair_style"], mat_hair, mat_sec, col, hz))

    # Legs & Shoes
    lw = 0.155 * ws
    parts_by_bone = {
        "Pelvis": pelvis_parts,
        "Spine": spine_parts,
        "Head": head_parts,
        "UpperArm.L": uarm_l_parts,
        "LowerArm.L": larm_l_parts,
        "UpperArm.R": uarm_r_parts,
        "LowerArm.R": larm_r_parts,
        "Thigh.L": [create_box("Thigh_L", (lw, lw + 0.01, 0.36 * hs), (lx, 0.0, 0.62 * hs), mat_pants, col, bevel_w=0.025)],
        "Shin.L": [create_box("Shin_L", (lw * 0.88, lw * 0.92, 0.34 * hs), (lx, 0.0, 0.28 * hs), mat_pants, col, bevel_w=0.02)],
        "Foot.L": [
            create_box("Shoe_L", (0.145, 0.235, 0.095 * hs), (lx, -0.04, 0.06 * hs), mat_shoes, col, bevel_w=0.02),
            create_box("Sole_L", (0.15, 0.24, 0.028 * hs), (lx, -0.04, 0.015 * hs), mat_sec, col, bevel_w=0.005),
        ],
        "Thigh.R": [create_box("Thigh_R", (lw, lw + 0.01, 0.36 * hs), (-lx, 0.0, 0.62 * hs), mat_pants, col, bevel_w=0.025)],
        "Shin.R": [create_box("Shin_R", (lw * 0.88, lw * 0.92, 0.34 * hs), (-lx, 0.0, 0.28 * hs), mat_pants, col, bevel_w=0.02)],
        "Foot.R": [
            create_box("Shoe_R", (0.145, 0.235, 0.095 * hs), (-lx, -0.04, 0.06 * hs), mat_shoes, col, bevel_w=0.02),
            create_box("Sole_R", (0.15, 0.24, 0.028 * hs), (-lx, -0.04, 0.015 * hs), mat_sec, col, bevel_w=0.005),
        ],
    }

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


def build_all_11_actions(arm_obj):
    """Build all 7 core actions + 4 extra game actions (cook, whisper, hug, interact)."""
    tpl.build_demo_actions(arm_obj)

    # 8. cook (6 frames @ 8 fps) — leaning slightly forward, alternating stirring/chopping
    cook_1 = {
        "Pelvis": {"loc": (0.0, -0.02, 0.0)},
        "Spine": {"rot": (12, 4, 0)},
        "Head": {"rot": (14, -4, 0)},
        "UpperArm.L": {"rot": (-42, 0, 12)},
        "LowerArm.L": {"rot": (-58, 0, -18)},
        "UpperArm.R": {"rot": (-58, 0, -12)},
        "LowerArm.R": {"rot": (-72, 0, 14)},
    }
    cook_3 = {
        "Pelvis": {"loc": (0.0, 0.0, 0.0)},
        "Spine": {"rot": (14, -4, 0)},
        "Head": {"rot": (18, 4, 0)},
        "UpperArm.L": {"rot": (-60, 0, 16)},
        "LowerArm.L": {"rot": (-78, 0, -14)},
        "UpperArm.R": {"rot": (-38, 0, -16)},
        "LowerArm.R": {"rot": (-48, 0, 22)},
    }
    cook_5 = {
        "Pelvis": {"loc": (0.0, -0.01, 0.0)},
        "Spine": {"rot": (10, 2, 0)},
        "Head": {"rot": (12, 0, 0)},
        "UpperArm.L": {"rot": (-48, 0, 10)},
        "LowerArm.L": {"rot": (-64, 0, -24)},
        "UpperArm.R": {"rot": (-52, 0, -10)},
        "LowerArm.R": {"rot": (-66, 0, 24)},
    }
    tpl.create_action(arm_obj, "cook", 6, 8, [(1, cook_1), (3, cook_3), (5, cook_5), (7, cook_1)])

    # 9. whisper (6 frames @ 6 fps) — leaning in sideways, right hand cupped near mouth
    whisper_1 = {
        "Pelvis": {"loc": (0.0, -0.01, 0.0)},
        "Spine": {"rot": (10, 12, -8)},
        "Head": {"rot": (4, -10, -10)},
        "UpperArm.R": {"rot": (-92, 0, -12)},
        "LowerArm.R": {"rot": (-98, 0, 32)},
        "UpperArm.L": {"rot": (-14, 0, 14)},
        "LowerArm.L": {"rot": (-35, 0, -10)},
    }
    whisper_4 = {
        "Pelvis": {"loc": (0.0, 0.0, 0.0)},
        "Spine": {"rot": (13, 16, -10)},
        "Head": {"rot": (8, -6, -14)},
        "UpperArm.R": {"rot": (-98, 0, -10)},
        "LowerArm.R": {"rot": (-104, 0, 36)},
        "UpperArm.L": {"rot": (-18, 0, 18)},
        "LowerArm.L": {"rot": (-42, 0, -12)},
    }
    tpl.create_action(arm_obj, "whisper", 6, 6, [(1, whisper_1), (4, whisper_4), (7, whisper_1)])

    # 10. hug (6 frames @ 8 fps) — arms opening wide, then wrapping warmly forward
    hug_1 = {  # Open arms wide
        "Pelvis": {"loc": (0.0, 0.02, 0.0)},
        "Spine": {"rot": (-6, 0, 0)},
        "Head": {"rot": (-4, 0, 6)},
        "UpperArm.L": {"rot": (-48, 0, 56)},
        "LowerArm.L": {"rot": (-25, 0, -15)},
        "UpperArm.R": {"rot": (-48, 0, -56)},
        "LowerArm.R": {"rot": (-25, 0, 15)},
    }
    hug_4 = {  # Wrap arms warmly forward
        "Pelvis": {"loc": (0.0, -0.02, 0.0)},
        "Spine": {"rot": (10, 0, 0)},
        "Head": {"rot": (6, 8, -8)},
        "UpperArm.L": {"rot": (-68, 0, -8)},
        "LowerArm.L": {"rot": (-62, 0, -42)},
        "UpperArm.R": {"rot": (-68, 0, 8)},
        "LowerArm.R": {"rot": (-62, 0, 42)},
    }
    tpl.create_action(arm_obj, "hug", 6, 8, [(1, hug_1), (4, hug_4), (7, hug_1)])

    # 11. interact (6 frames @ 8 fps) — reaching & tapping forward with right arm
    interact_1 = {
        "Pelvis": {"loc": (0.0, 0.0, 0.0)},
        "Spine": {"rot": (6, -6, 0)},
        "Head": {"rot": (4, 4, 0)},
        "UpperArm.R": {"rot": (-56, 0, -10)},
        "LowerArm.R": {"rot": (-36, 0, 6)},
        "UpperArm.L": {"rot": (4, 0, 10)},
        "LowerArm.L": {"rot": (-14, 0, 0)},
    }
    interact_3 = {  # Reach & tap forward
        "Pelvis": {"loc": (0.0, -0.01, 0.0)},
        "Spine": {"rot": (12, -12, 0)},
        "Head": {"rot": (6, 8, 0)},
        "UpperArm.R": {"rot": (-86, 0, -6)},
        "LowerArm.R": {"rot": (-14, 0, 4)},
        "UpperArm.L": {"rot": (8, 0, 12)},
        "LowerArm.L": {"rot": (-16, 0, 0)},
    }
    interact_5 = {  # Second gentle tap
        "Pelvis": {"loc": (0.0, 0.0, 0.0)},
        "Spine": {"rot": (10, -10, 0)},
        "Head": {"rot": (5, 6, 0)},
        "UpperArm.R": {"rot": (-78, 0, -8)},
        "LowerArm.R": {"rot": (-22, 0, 6)},
        "UpperArm.L": {"rot": (6, 0, 10)},
        "LowerArm.L": {"rot": (-15, 0, 0)},
    }
    tpl.create_action(arm_obj, "interact", 6, 8, [(1, interact_1), (3, interact_3), (5, interact_5), (7, interact_1)])

    # Leave idle active on frame 1
    arm_obj.animation_data.action = bpy.data.actions["idle"]
    bpy.context.scene.frame_set(1)


def build_and_save_character(spec, export_dir=None, size=256, pixel_scale=2, outline_px=1):
    os.makedirs(CHARACTERS_DIR, exist_ok=True)
    tpl.clear_scene()
    scene = bpy.context.scene
    tpl.setup_render_settings(scene)
    tpl.build_pixel_toon_node_group()

    col_cam = tpl.get_or_create_collection("Camera_and_Lights")
    col_char = tpl.get_or_create_collection(spec["name"])

    tpl.setup_camera_and_lights(scene, col_cam)
    arm_obj = build_housemate(spec, col_char)
    build_all_11_actions(arm_obj)
    from blocky_body_shapes import apply_blocky_body_shapes
    apply_blocky_body_shapes(spec)
    tpl.embed_scripts(arm_obj)

    scene.pixel_sprite_settings.housemate_id = spec["id"]
    scene.pixel_sprite_settings.output_dir = export_dir or "//sprites"
    scene.pixel_sprite_settings.pixel_scale = str(pixel_scale)
    scene.pixel_sprite_settings.crisp_outline = outline_px > 0

    blend_path = os.path.join(CHARACTERS_DIR, f"{spec['id']}.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"[BuildCast] Saved {blend_path}")

    if export_dir:
        exporter.export_sprites(
            housemate_id=spec["id"],
            out_dir=export_dir,
            armature_name=arm_obj.name,
            size=size,
            pixel_scale=pixel_scale,
            outline_px=outline_px,
        )


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    p = argparse.ArgumentParser(description="Build 6 AI Big Brother housemates + export sprite sheets")
    p.add_argument("--export-dir", default=None, help="If set, export all 11 sprite strips per character here")
    p.add_argument("--only", default=None, help="Optional comma-separated character IDs to build/export")
    p.add_argument("--size", type=int, default=256)
    p.add_argument("--pixel-scale", type=int, default=2)
    p.add_argument("--outline-px", type=int, default=1)
    return p.parse_args(argv)


if __name__ == "__main__":
    args = parse_args()
    only_set = {x.strip() for x in args.only.split(",") if x.strip()} if args.only else None
    for spec in CAST:
        if only_set and spec["id"] not in only_set:
            continue
        build_and_save_character(
            spec,
            export_dir=args.export_dir,
            size=args.size,
            pixel_scale=args.pixel_scale,
            outline_px=args.outline_px,
        )
