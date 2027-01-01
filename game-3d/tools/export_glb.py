"""
Batch-export rigged Blender housemate characters to glTF Binary (.glb)
with all actions preserved as separate animation clips and clean PBR base colors
extracted from the PixelToonShader node group (for Three.js toon shader re-binding).

Usage:
  blender -b -P tools/export_glb.py -- --in /workspace/pixel-sprites/characters --out public/models
"""
import os
import sys
import argparse
import bpy

EXCLUDED_NAMES = {"Floor_Guide", "SpriteCam", "CamTarget", "KeySun"}


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1:]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Export housemate .blend files to .glb")
    parser.add_argument("--in", dest="in_dir", default="/workspace/pixel-sprites/characters")
    parser.add_argument("--out", dest="out_dir", default="/workspace/ai-big-brother-3d/public/models")
    parser.add_argument("--ids", nargs="*", default=["marco", "elena", "devon", "sora", "camila", "viktor"])
    return parser.parse_args(argv)


def convert_materials_for_gltf():
    """Convert PixelToonShader node-group and Emission materials to glTF-compatible Principled BSDF."""
    for mat in bpy.data.materials:
        if not mat.use_nodes or not mat.node_tree:
            continue
        nt = mat.node_tree
        base_color = None
        is_emissive = False

        for node in nt.nodes:
            if node.type == "GROUP":
                for inp in node.inputs:
                    if inp.name == "Base Color" and inp.type == "RGBA":
                        base_color = tuple(inp.default_value)
                        break
            elif node.type == "EMISSION":
                base_color = tuple(node.inputs["Color"].default_value)
                is_emissive = True

        if base_color is None:
            continue

        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Base Color"].default_value = base_color
        bsdf.inputs["Roughness"].default_value = 0.9
        bsdf.inputs["Metallic"].default_value = 0.0
        if is_emissive:
            # Tag eye/mouth/white materials with slight emission so Three.js can identify unlit details
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = base_color
                bsdf.inputs["Emission Strength"].default_value = 0.6
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])


def prepare_nla_actions(armature):
    """Push every Action onto its own NLA track so glTF exports all clips separately."""
    if not armature.animation_data:
        armature.animation_data_create()
    ad = armature.animation_data
    ad.action = None
    # Clear any existing NLA tracks
    while ad.nla_tracks:
        ad.nla_tracks.remove(ad.nla_tracks[0])

    exported_actions = []
    for action in sorted(bpy.data.actions, key=lambda a: a.name):
        if action.users == 0 and not action.use_fake_user:
            # Keep named character actions regardless
            pass
        track = ad.nla_tracks.new()
        track.name = action.name
        start = int(action.frame_range[0])
        strip = track.strips.new(action.name, start, action)
        strip.name = action.name
        track.mute = False
        exported_actions.append(action.name)
    return exported_actions


def export_one(blend_path, out_path):
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    scene = bpy.context.scene
    scene.render.fps = 8

    # Remove non-character helper objects
    for obj in list(bpy.data.objects):
        if obj.name in EXCLUDED_NAMES or obj.type in {"CAMERA", "LIGHT"}:
            bpy.data.objects.remove(obj, do_unlink=True)

    convert_materials_for_gltf()

    armatures = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    if not armatures:
        raise RuntimeError(f"No armature found in {blend_path}")
    armature = armatures[0]
    actions = prepare_nla_actions(armature)

    # Select all remaining meshes and armature
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.data.objects:
        if obj.type in {"ARMATURE", "MESH"}:
            obj.select_set(True)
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
        export_skins=True,
        export_all_influences=False,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"[export_glb] {os.path.basename(out_path)}: {size_kb:.1f} KB | {len(actions)} clips: {', '.join(actions)}")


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
