#!/usr/bin/env python3
"""
Blender 4.2+ Pixel-Art Sprite-Sheet Exporter for PixiJS ("AI Big Brother").

Uses ONLY Blender's bundled Python (bpy + numpy) — no Pillow/PIL required.

CLI usage:
  blender -b pixel_sprite_template.blend -P export_sprites.py -- \
      --housemate-id demo_housemate \
      --out ./public/sprites \
      --size 256 \
      --pixel-scale 2 \
      --outline-px 1

Output structure:
  <out>/<housemate_id>/
    idle.png        ((frames * size) x size RGBA horizontal strip)
    walk.png
    ...
    manifest.json   {"frameWidth": 256, "frameHeight": 256, "actions": {...}}
"""

import argparse
import json
import os
import shutil
import sys
import tempfile

import bpy
import numpy as np

STANDARD_ACTIONS = ["idle", "walk", "sit", "sleep", "cook", "chat", "whisper", "argue", "flirt", "hug", "interact"]

DEFAULT_ACTION_FPS = {
    "idle": 6,
    "walk": 10,
    "sit": 6,
    "sleep": 4,
    "cook": 8,
    "chat": 8,
    "whisper": 6,
    "argue": 10,
    "flirt": 8,
    "hug": 8,
    "interact": 8,
}


def find_armature(armature_name=None):
    """Find the target Armature object in the current scene."""
    if armature_name:
        obj = bpy.data.objects.get(armature_name)
        if obj is None or obj.type != "ARMATURE":
            raise ValueError(f"Armature '{armature_name}' not found.")
        return obj

    active = bpy.context.view_layer.objects.active
    if active and active.type == "ARMATURE":
        return active

    for obj in bpy.context.scene.objects:
        if obj.type == "ARMATURE":
            return obj

    raise ValueError("No Armature object found in the scene.")


def list_target_actions(action_names=None):
    """Return ordered list of bpy.types.Action objects to export."""
    if action_names:
        actions = []
        for name in action_names:
            act = bpy.data.actions.get(name)
            if act is None:
                raise ValueError(f"Action '{name}' not found in blend file.")
            actions.append(act)
        return actions

    all_actions = [a for a in bpy.data.actions if not a.name.startswith("_")]
    # Put standard game actions first in canonical order, then any extra actions alphabetically.
    by_name = {a.name: a for a in all_actions}
    ordered = []
    for name in STANDARD_ACTIONS:
        if name in by_name:
            ordered.append(by_name.pop(name))
    for name in sorted(by_name.keys()):
        ordered.append(by_name[name])
    return ordered


def get_action_frame_list(action, max_frames=0):
    """Return list of integer frame numbers for an action."""
    if action.use_frame_range:
        start = int(round(action.frame_start))
        end = int(round(action.frame_end))
    else:
        r0, r1 = action.frame_range
        start = int(round(r0))
        end = int(round(r1))

    if end < start:
        end = start

    frames = list(range(start, end + 1))
    if max_frames and max_frames > 0 and len(frames) > max_frames:
        indices = np.linspace(0, len(frames) - 1, max_frames)
        frames = [frames[int(round(i))] for i in indices]
    return frames


def get_action_fps(action, default_fps=8):
    """Get FPS from action custom property 'sprite_fps', default map, or fallback."""
    if "sprite_fps" in action:
        try:
            return int(action["sprite_fps"])
        except (TypeError, ValueError):
            pass
    return int(DEFAULT_ACTION_FPS.get(action.name.lower(), default_fps))


def configure_pixel_render_settings(scene, render_res):
    """Apply crisp, non-anti-aliased pixel-art render settings. Returns backup dict."""
    r = scene.render
    img = r.image_settings
    vs = scene.view_settings

    backup = {
        "resolution_x": r.resolution_x,
        "resolution_y": r.resolution_y,
        "resolution_percentage": r.resolution_percentage,
        "film_transparent": r.film_transparent,
        "filter_size": r.filter_size,
        "dither_intensity": r.dither_intensity,
        "filepath": r.filepath,
        "file_format": img.file_format,
        "color_mode": img.color_mode,
        "color_depth": img.color_depth,
        "compression": img.compression,
        "view_transform": vs.view_transform,
        "look": vs.look,
    }

    r.resolution_x = render_res
    r.resolution_y = render_res
    r.resolution_percentage = 100
    r.film_transparent = True
    r.filter_size = 0.01
    r.dither_intensity = 0.0

    img.file_format = "PNG"
    img.color_mode = "RGBA"
    img.color_depth = "8"
    img.compression = 15

    vs.view_transform = "Standard"
    vs.look = "None"

    if r.engine == "BLENDER_EEVEE_NEXT":
        backup["taa_render_samples"] = scene.eevee.taa_render_samples
        scene.eevee.taa_render_samples = 1
    elif r.engine == "CYCLES":
        backup["cycles_samples"] = scene.cycles.samples
        backup["cycles_adaptive"] = scene.cycles.use_adaptive_sampling
        backup["cycles_denoising"] = scene.cycles.use_denoising
        backup["cycles_pixel_filter_type"] = scene.cycles.pixel_filter_type
        backup["cycles_filter_width"] = scene.cycles.filter_width
        scene.cycles.samples = 1
        scene.cycles.use_adaptive_sampling = False
        scene.cycles.use_denoising = False
        scene.cycles.pixel_filter_type = "BOX"
        scene.cycles.filter_width = 0.01

    return backup


def restore_render_settings(scene, backup):
    """Restore render settings saved by configure_pixel_render_settings."""
    r = scene.render
    img = r.image_settings
    vs = scene.view_settings

    r.resolution_x = backup["resolution_x"]
    r.resolution_y = backup["resolution_y"]
    r.resolution_percentage = backup["resolution_percentage"]
    r.film_transparent = backup["film_transparent"]
    r.filter_size = backup["filter_size"]
    r.dither_intensity = backup["dither_intensity"]
    r.filepath = backup["filepath"]
    img.file_format = backup["file_format"]
    img.color_mode = backup["color_mode"]
    img.color_depth = backup["color_depth"]
    img.compression = backup["compression"]
    vs.view_transform = backup["view_transform"]
    vs.look = backup["look"]

    if "taa_render_samples" in backup and r.engine == "BLENDER_EEVEE_NEXT":
        scene.eevee.taa_render_samples = backup["taa_render_samples"]
    if "cycles_samples" in backup and r.engine == "CYCLES":
        scene.cycles.samples = backup["cycles_samples"]
        scene.cycles.use_adaptive_sampling = backup["cycles_adaptive"]
        scene.cycles.use_denoising = backup["cycles_denoising"]
        scene.cycles.pixel_filter_type = backup["cycles_pixel_filter_type"]
        scene.cycles.filter_width = backup["cycles_filter_width"]


def load_png_as_rgba_array(filepath):
    """Load a PNG via bpy.data.images into a float32 (H, W, 4) array (bottom-up Blender convention)."""
    img = bpy.data.images.load(filepath, check_existing=False)
    try:
        w, h = img.size
        buf = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(buf)
        return buf.reshape((h, w, 4))
    finally:
        bpy.data.images.remove(img)


def save_rgba_array_as_png(arr, filepath):
    """Save a float32 (H, W, 4) RGBA array (bottom-up Blender convention) as 8-bit RGBA PNG."""
    h, w, _ = arr.shape
    img = bpy.data.images.new(
        name="_tmp_sprite_out",
        width=w,
        height=h,
        alpha=True,
        float_buffer=False,
    )
    try:
        img.colorspace_settings.name = "sRGB"
        img.pixels.foreach_set(np.ascontiguousarray(arr, dtype=np.float32).ravel())
        img.filepath_raw = filepath
        img.file_format = "PNG"
        img.save()
    finally:
        bpy.data.images.remove(img)


def postprocess_pixel_frame(arr, pixel_scale=2, outline_px=1, outline_rgb=(0.08, 0.07, 0.11)):
    """
    Enforce hard binary alpha (0 or 1), add optional crisp pixel-art outline
    in low-res pixel space, and nearest-neighbour upscale by pixel_scale.
    """
    out = arr.copy()

    # 1. Hard binary alpha threshold — zero anti-aliased semi-transparent fringe.
    opaque = out[:, :, 3] >= 0.5
    out[:, :, 3] = np.where(opaque, 1.0, 0.0)
    out[~opaque, :3] = 0.0

    # 2. Optional crisp N-pixel outline in low-res pixel space (4-connected dilation).
    if outline_px > 0:
        mask = opaque
        for _ in range(outline_px):
            dilated = mask.copy()
            dilated[1:, :] |= mask[:-1, :]
            dilated[:-1, :] |= mask[1:, :]
            dilated[:, 1:] |= mask[:, :-1]
            dilated[:, :-1] |= mask[:, 1:]
            border = dilated & (~mask)
            out[border, 0] = outline_rgb[0]
            out[border, 1] = outline_rgb[1]
            out[border, 2] = outline_rgb[2]
            out[border, 3] = 1.0
            mask = dilated

    # 3. Nearest-neighbour upscale by pixel_scale.
    if pixel_scale > 1:
        out = np.repeat(np.repeat(out, pixel_scale, axis=0), pixel_scale, axis=1)

    return out


def export_sprites(
    housemate_id,
    out_dir,
    armature_name=None,
    action_names=None,
    size=256,
    pixel_scale=2,
    outline_px=1,
    default_fps=8,
    max_frames=0,
    keep_frames=False,
):
    """Export all selected actions as horizontal RGBA sprite strips + manifest.json."""
    if pixel_scale < 1 or size % pixel_scale != 0:
        raise ValueError(f"size ({size}) must be evenly divisible by pixel_scale ({pixel_scale}).")

    render_res = size // pixel_scale
    scene = bpy.context.scene
    armature = find_armature(armature_name)
    actions = list_target_actions(action_names)

    if not actions:
        raise ValueError("No actions found to export.")

    out_dir = bpy.path.abspath(out_dir)
    char_dir = os.path.join(out_dir, housemate_id)
    os.makedirs(char_dir, exist_ok=True)

    # Save animation state to restore afterwards.
    if armature.animation_data is None:
        armature.animation_data_create()
    prev_action = armature.animation_data.action
    prev_frame = scene.frame_current

    backup = configure_pixel_render_settings(scene, render_res)
    tmp_dir = tempfile.mkdtemp(prefix="blender_sprites_")

    manifest = {
        "frameWidth": size,
        "frameHeight": size,
        "actions": {},
    }

    try:
        for action in actions:
            armature.animation_data.action = action
            frames = get_action_frame_list(action, max_frames=max_frames)
            fps = get_action_fps(action, default_fps=default_fps)

            rendered_frames = []
            frames_subdir = None
            if keep_frames:
                frames_subdir = os.path.join(char_dir, "frames", action.name)
                os.makedirs(frames_subdir, exist_ok=True)

            for idx, frame_num in enumerate(frames, start=1):
                scene.frame_set(frame_num)
                bpy.context.view_layer.update()

                tmp_png = os.path.join(tmp_dir, f"{action.name}_{idx:04d}.png")
                scene.render.filepath = tmp_png
                bpy.ops.render.render(write_still=True)

                raw_arr = load_png_as_rgba_array(tmp_png)
                processed = postprocess_pixel_frame(
                    raw_arr,
                    pixel_scale=pixel_scale,
                    outline_px=outline_px,
                )
                rendered_frames.append(processed)

                if keep_frames and frames_subdir:
                    save_rgba_array_as_png(
                        processed,
                        os.path.join(frames_subdir, f"{idx:04d}.png"),
                    )

            # Stitch horizontally: shape (size, len(frames) * size, 4).
            strip = np.concatenate(rendered_frames, axis=1)
            strip_path = os.path.join(char_dir, f"{action.name}.png")
            save_rgba_array_as_png(strip, strip_path)

            manifest["actions"][action.name] = {
                "frames": len(frames),
                "fps": fps,
            }
            print(
                f"[SpriteExport] {housemate_id}/{action.name}.png -> "
                f"{strip.shape[1]}x{strip.shape[0]} ({len(frames)} frames @ {fps} fps)"
            )

        manifest_path = os.path.join(char_dir, "manifest.json")
        with open(manifest_path, "w", encoding="utf-8") as f:
            json.dump(manifest, f, indent=2)
            f.write("\n")

        print(f"[SpriteExport] Wrote {manifest_path}")
        return char_dir, manifest

    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
        restore_render_settings(scene, backup)
        armature.animation_data.action = prev_action
        scene.frame_set(prev_frame)


def parse_cli_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    default_id = "demo_housemate"
    if bpy.data.filepath:
        stem = os.path.splitext(os.path.basename(bpy.data.filepath))[0]
        if stem and stem != "pixel_sprite_template":
            default_id = stem

    parser = argparse.ArgumentParser(
        description="Export crisp 256x256 pixel-art horizontal sprite strips + manifest.json"
    )
    parser.add_argument("--housemate-id", default=default_id, help="Character folder name")
    parser.add_argument("--out", default="./public/sprites", help="Output root directory")
    parser.add_argument("--armature", default=None, help="Armature object name (auto-detected if omitted)")
    parser.add_argument(
        "--actions",
        default=None,
        help="Comma-separated action names (default: all actions in file)",
    )
    parser.add_argument("--size", type=int, default=256, help="Output frame width/height (default: 256)")
    parser.add_argument(
        "--pixel-scale",
        type=int,
        default=2,
        help="Pixel-art downscale/upscale factor: 1=256px, 2=128px->256px, 4=64px->256px",
    )
    parser.add_argument(
        "--outline-px",
        type=int,
        default=1,
        help="Crisp pixel-space outline thickness in pixels before upscale (0=off, 1=1px)",
    )
    parser.add_argument("--fps", type=int, default=8, help="Fallback FPS for unknown actions")
    parser.add_argument(
        "--max-frames",
        type=int,
        default=0,
        help="Optional max frames per action (0 = export full action range)",
    )
    parser.add_argument(
        "--keep-frames",
        action="store_true",
        help="Also save individual frame PNGs in <out>/<housemate-id>/frames/<action>/",
    )
    return parser.parse_args(argv)


if __name__ == "__main__":
    args = parse_cli_args()
    action_list = [a.strip() for a in args.actions.split(",") if a.strip()] if args.actions else None
    export_sprites(
        housemate_id=args.housemate_id,
        out_dir=args.out,
        armature_name=args.armature,
        action_names=action_list,
        size=args.size,
        pixel_scale=args.pixel_scale,
        outline_px=args.outline_px,
        default_fps=args.fps,
        max_frames=args.max_frames,
        keep_frames=args.keep_frames,
    )
