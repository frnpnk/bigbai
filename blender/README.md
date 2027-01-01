# Blender Pixel-Art Sprite-Sheet Pipeline (AI Big Brother — PixiJS)

A ready-to-use Blender 4.2+ template and batch exporter that renders crisp, non-anti-aliased `256×256` RGBA pixel-art sprite strips and a `manifest.json` matching the PixiJS game's loader format.

**Zero external Python packages required** — uses only Blender's bundled `bpy` and `numpy` (no `pip install pillow` needed on Windows, macOS, or Linux).

---

## Files in This Folder

- `pixel_sprite_template.blend` — Ready-to-open Blender 4.2+ template containing:
  - **EEVEE Next** pixel-art render configuration (`taa_render_samples = 1`, `filter_size = 0.01`, transparent RGBA PNG, `Standard` view transform, `0.0` dither).
  - **`PixelToonShader`** reusable node group (3 razor-sharp flat colour bands: shadow, midtone, highlight) + **`Outline_Dark`** material for optional Solidify outlines.
  - **`SpriteCam`** orthographic 3/4 camera (`ortho_scale = 2.4`) aligned so a ~1.75 m character standing at `(0, 0, 0)` has their feet anchored consistently near the bottom of the frame (~91–92% down) with headroom for gestures.
  - **`KeySun`** sharp directional sun (`angle = 0.0`) + subtle ambient world + non-rendering **`Floor_Guide`** disk at `z = 0`.
  - **`DemoRig`** + **`DemoCharacter`** with 7 looping sample Actions: `idle`, `walk`, `sit`, `chat`, `argue`, `flirt`, `sleep`.
  - Embedded **`Sprite Export`** N-panel UI (`sprite_exporter_panel.py`) and `export_sprites.py` so the `.blend` file works completely standalone anywhere.
- `export_sprites.py` — Standalone CLI and in-Blender batch exporter.
- `build_template.py` — Rebuilds `pixel_sprite_template.blend` from scratch if you ever want a clean copy.
- `sample_output/demo_housemate/` — Sample exported strips + `manifest.json`.
- `sample_preview.png` — Composite preview sheet of all 7 exported actions.

---

## Quick Start (Inside Blender UI)

1. Open `pixel_sprite_template.blend` in **Blender 4.2+**.
2. In the 3D Viewport, press **`N`** to open the right-hand sidebar and click the **`Sprite Export`** tab.
   - *If you don't see the `Sprite Export` tab*, Blender blocked the auto-run script on open:
     1. Switch to the **Scripting** workspace tab along the top bar.
     2. Select `sprite_exporter_panel.py` in the Text Editor dropdown and click **Run Script** (▶) or press **Alt + P**.
     3. Switch back to **Layout** and press **`N`** — the **Sprite Export** tab will appear.
     - *(Optional: tick **Edit → Preferences → Save & Load → Auto Run Python Scripts** so it loads automatically next time.)*
3. Set:
   - **Housemate ID** (e.g. `alice`) — creates `<Output Folder>/alice/`.
   - **Output Folder** — point directly at your PixiJS project's `public/sprites` folder (or keep `//sprites` to export next to the `.blend` file).
   - **Pixel Scale**:
     - `1x` — Native `256×256` crisp toon sprites.
     - `2x` *(default)* — Renders at `128×128` and nearest-neighbour upscales 2× to `256×256` (classic retro pixel art).
     - `4x` — Renders at `64×64` and nearest-neighbour upscales 4× to `256×256` (chunky pixel art).
   - **Crisp 1px Outline** — adds a guaranteed uniform 1-pixel dark outline in pixel-art space before upscaling (with hard binary `0` / `255` alpha and zero anti-aliased fringe).
4. Click **Export All Actions**.

---

## Command-Line Batch Export

Run from any terminal (Windows PowerShell, macOS, or Linux):

```bash
blender -b pixel_sprite_template.blend -P export_sprites.py -- \
  --housemate-id alice \
  --out ./public/sprites \
  --size 256 \
  --pixel-scale 2 \
  --outline-px 1
```

*(On headless Linux servers without a display, prefix with `xvfb-run -a` so EEVEE Next has a virtual X11 display.)*

### Useful CLI Options

| Flag | Default | Description |
|---|---|---|
| `--housemate-id` | blend filename | Subfolder name under `--out` |
| `--out` | `./public/sprites` | Root sprites directory |
| `--armature` | auto-detected | Name of the Armature object to animate |
| `--actions` | all actions | Comma-separated subset, e.g. `idle,walk,chat` |
| `--size` | `256` | Output frame width & height in pixels |
| `--pixel-scale` | `2` | `1` (256px), `2` (128→256px), or `4` (64→256px) |
| `--outline-px` | `1` | Pixel-space dark outline thickness (`0` to disable) |
| `--fps` | `8` | Fallback FPS for actions without a default or `sprite_fps` |
| `--max-frames` | `0` | Optional cap/stride to sample fewer frames per action |
| `--keep-frames` | off | Also save individual `0001.png` frames in `frames/<action>/` |

---

## Adding Your Own Housemate Character

1. Hide or delete the `DemoCharacter` collection and import/append your rigged character.
2. Place your character standing at `(0, 0, 0)` on top of `Floor_Guide`, facing `-Y`, scaled to roughly **1.70–1.80 m** tall.
3. For each material on your character:
   - Replace the Principled BSDF with **Add → Group → `PixelToonShader`** connected to **Material Output → Surface**.
   - Pick your `Base Color`, and optionally tweak `Shadow Tint`, `Highlight Tint`, `Shadow Threshold`, and `Highlight Threshold`.
4. Name your Actions in the Action Editor to match the game's action names:
   `idle`, `walk`, `sit`, `chat`, `argue`, `flirt`, `sleep`.
   - Tip: Enable **Manual Frame Range** on each Action (e.g. `1..8` with a loop keyframe at `9`) so loops export seamlessly without a duplicated first/last frame.
   - Tip: Add a custom property `sprite_fps` (integer) on any Action to override its FPS in `manifest.json`.
5. Select your Armature in **Sprite Export → Target Armature** (or leave blank to auto-detect) and click **Export All Actions**.

---

## Output Structure (PixiJS Format)

```text
public/sprites/<housemateId>/
├── idle.png        # 1024×256  (4 frames × 256×256 RGBA)
├── walk.png        # 2048×256  (8 frames × 256×256 RGBA)
├── sit.png         # 1024×256  (4 frames × 256×256 RGBA)
├── chat.png        # 1536×256  (6 frames × 256×256 RGBA)
├── argue.png       # 1536×256  (6 frames × 256×256 RGBA)
├── flirt.png       # 1536×256  (6 frames × 256×256 RGBA)
├── sleep.png       # 1024×256  (4 frames × 256×256 RGBA)
└── manifest.json
```

Example `manifest.json`:

```json
{
  "frameWidth": 256,
  "frameHeight": 256,
  "actions": {
    "idle": { "frames": 4, "fps": 6 },
    "walk": { "frames": 8, "fps": 10 },
    "sit": { "frames": 4, "fps": 6 },
    "chat": { "frames": 6, "fps": 8 },
    "argue": { "frames": 6, "fps": 10 },
    "flirt": { "frames": 6, "fps": 8 },
    "sleep": { "frames": 4, "fps": 4 }
  }
}
```

---

## Outfit model sources

Each directory contains one Blender file for each of the six housemates. Images used by these files are packed into the Blender files.

| Directory | Contents |
|---|---|
| `outfits_ps1/` | Final slim PS1 outfit sources corresponding to `game-3d/public/models/ps1/`. |
| `outfits_realistic/` | Final slim realistic outfit sources corresponding to `game-3d/public/models/realistic/`. |
| `pipeline/fullbody/` | Full-body source meshes used to generate the additional outfits. |
| `pipeline/initial_outfits_ps1/` | Initial full-detail PS1 outfit models, before decimation and final garment fixes. |
| `pipeline/initial_outfits_realistic/` | Initial full-detail realistic outfit models, before decimation and final garment fixes. |
| `pipeline/extend_sleeves.py` | Utility for extending sleeve openings to cover sleeve and underarm gaps. |

See `../game-3d/tools/outfits/README.md` for the outfit build pipeline. After exporting with `game-3d/tools/export_glb.py`, run `game-3d/tools/bake_outfit_coverage.py` to restore the per-outfit coverage masks.

## Regenerating MakeHuman assets

Blender backups (`.blend1`), Python caches, the downloaded MakeHuman cache (`mpfb_cache/`) and additional sample renders are not stored. The small set of sample sprites that was already tracked remains in `sample_output/`.

The saved Blender files can be opened and exported without the MakeHuman cache. To regenerate the realistic characters from scratch:

1. Install and enable **MPFB 2.0.18** in Blender 4.2 from https://extensions.blender.org/add-ons/mpfb/.
2. Download the CC0 asset packs from http://files2.makehumancommunity.org/asset_packs/:
   - `makehuman_system_assets_cc0.zip`
   - `shirts01_cc0.zip`
   - `pants01_cc0.zip`
   - `dress01_cc0.zip`
   - `suits01_cc0.zip`
   - `shoes01_cc0.zip`

   `hair01_cc0.zip` was also cached, but the current characters use the hair listed in `../game-3d/CREDITS.md`.
3. Optionally store the downloaded archives in `blender/mpfb_cache/`; any directory named `mpfb_cache` is ignored by Git.
4. Extract each archive into MPFB's user data directory, keeping the top-level folders such as `clothes`, `hair`, `eyes` and `packs`. You can find this directory in MPFB's settings or by calling `LocationService.get_user_data()`. On Linux with a default Blender 4.2 installation it is `~/.config/blender/4.2/extensions/.user/user_default/mpfb/data/`.
5. Adjust the output paths at the top of `build_cast_realistic.py` for your machine, then run it with Blender 4.2. Use `build_cast_ps1.py` to derive the PS1 characters afterwards.

Sprite renders can be regenerated with `export_sprites.py` as described above.
