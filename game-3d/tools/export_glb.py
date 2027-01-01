#!/usr/bin/env python3
"""
Export Blender housemate .blend files to game-ready .glb files with all 11 animations.

Usage:
  /workspace/house/blender-4.2.3-linux-x64/blender -b -P /workspace/ai-big-brother-3d/tools/export_glb.py
  (defaults to /workspace/pixel-sprites/characters_realistic -> /workspace/ai-big-brother-3d/public/models)
"""

import argparse
import os
import sys
import bpy

DEFAULT_IN_DIR = "/workspace/pixel-sprites/characters_realistic"
DEFAULT_OUT_DIR = "/workspace/ai-big-brother-3d/public/models"
DEFAULT_IDS = ["marco", "elena", "devon", "sora", "camila", "viktor"]
EXCLUDED_NAMES = {"SpriteCam", "KeySun", "FillSun", "GroundPlane"}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--in-dir", default=DEFAULT_IN_DIR)
    p.add_argument("--out-dir", default=DEFAULT_OUT_DIR)
    p.add_argument("--ids", nargs="+", default=DEFAULT_IDS)
    return p.parse_args(argv)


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
        track.mute = True
        exported.append(act.name)
    return exported



def convert_legacy_toon_materials():
    """Convert PixelToonShader GROUP or EMISSION materials (used in blocky blends) to Principled BSDF for glTF."""
    for mat in bpy.data.materials:
        if not mat.use_nodes or not mat.node_tree:
            continue
        nt = mat.node_tree
        if any(n.type == "BSDF_PRINCIPLED" for n in nt.nodes):
            continue
        color = None
        for n in nt.nodes:
            if n.type == "GROUP" and "Base Color" in n.inputs:
                color = tuple(n.inputs["Base Color"].default_value)
                break
            if n.type == "EMISSION" and "Color" in n.inputs:
                color = tuple(n.inputs["Color"].default_value)
                break
        if color is None:
            continue
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = 0.85
        bsdf.inputs["Metallic"].default_value = 0.0
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

def export_one(blend_path, out_path):
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    scene = bpy.context.scene
    if scene.render.fps < 12:
        scene.render.fps = 24

    for obj in list(bpy.data.objects):
        if obj.name in EXCLUDED_NAMES or obj.type in {"CAMERA", "LIGHT"}:
            bpy.data.objects.remove(obj, do_unlink=True)

    convert_legacy_toon_materials()
    armatures = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    if not armatures:
        raise RuntimeError(f"No armature found in {blend_path}")
    armature = armatures[0]
    actions = prepare_nla_actions(armature)

    bpy.ops.object.select_all(action="DESELECT")
    mesh_tris = 0
    for obj in bpy.data.objects:
        if obj.type in {"ARMATURE", "MESH"}:
            obj.select_set(True)
            if obj.type == "MESH":
                mesh_tris += sum(len(f.vertices) - 2 for f in obj.data.polygons)
    bpy.context.view_layer.objects.active = armature

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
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
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"[export_glb] {os.path.basename(out_path)}: {size_kb:.1f} KB | {mesh_tris} tris | {len(actions)} clips: {', '.join(actions)}")


def main():
    args = parse_args()
    os.makedirs(args.out_dir, exist_ok=True)
    for hm_id in args.ids:
        blend_path = os.path.join(args.in_dir, f"{hm_id}.blend")
        out_path = os.path.join(args.out_dir, f"{hm_id}.glb")
        if not os.path.exists(blend_path):
            print(f"[export_glb] SKIP missing: {blend_path}")
            continue
        export_one(blend_path, out_path)


if __name__ == "__main__":
    main()
