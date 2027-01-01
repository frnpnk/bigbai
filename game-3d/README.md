# THE HOUSE 3D — AI Big Brother (Real-Time 3D Pixel-Shader Edition)

A real-time 3D pixel-art version of **THE HOUSE** (AI Big Brother) built with **Three.js**, **GSAP**, and **Vite**. It preserves the entire autonomous AI simulation, private room-scoped memories, Diary Room confessionals, eviction ceremonies, OpenRouter LLM hook (default `thedrummer/cydonia-24b-v4.1`), and offline Demo AI mode—while replacing the 2D sprite renderer with a low-resolution 3D pixel-shader pipeline and your six rigged Blender 3D housemates.

---

## Quick Start

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (e.g. `http://localhost:5173`).
To create a production bundle:

```bash
npm run build
npm run preview
```

---

## How the 3D Pixel-Art Pipeline Works

All 3D pixel-shader logic lives in `src/engine/PixelShaderPipeline.js`:

1. **Low-Resolution Render Targets**: The scene renders into a low-res Color+Depth `WebGLRenderTarget` (default **400×225**, aspect-matched to the viewport) and a low-res Normal `WebGLRenderTarget`, both using `THREE.NearestFilter`.
2. **3-Band Stepped Toon Shading**: Every room surface, prop, and housemate mesh uses `THREE.MeshToonMaterial` bound to a 3-texel `DataTexture` gradient map (`NearestFilter`, shadow / midtone / highlight).
3. **1px Dark Pixel Outlines**: A fullscreen post-process fragment shader compares 4-neighbour depth and surface normal values in low-res texel space to draw crisp 1px silhouettes and subtle internal creases, then upscales to the display canvas with nearest-neighbour filtering.
4. **Pixel-Grid Camera Snapping**: In `src/engine/HouseRenderer.js`, the orthographic isometric camera snaps its target along the camera's local right/up axes to integer multiples of world-units-per-pixel before each frame—preventing edge shimmer during GSAP camera pans.
5. **Night-Vision & CRT**: Toggling **NV Cam** activates the phosphor-green post-process shader (luminance boost, pixel grain, vignette). **CRT** toggles the subtle scanline overlay.

### Tweaking Pixel Resolution, Outlines & Toon Bands

- **Shader toggle**: **Shader: ON / Shader: OFF**, next to **PX:**, switches between pixel art and full-resolution, antialiased 3D with smooth lighting. The choice is saved in the browser.
- **Live in the UI**: Click the **PX: 400×225** button in the top bar to cycle between `320×180` (chunky retro), `400×225` (default), and `480×270` (sharper).
- **Custom Presets**: Edit `PIXEL_PRESETS` in `src/engine/PixelShaderPipeline.js`.
- **Outline thickness / sensitivity**: Adjust `uDepthThreshold` (default `0.011`), `uNormalThreshold` (default `0.52`), `uOutlineColor`, and `uOutlineStrength` in `PixelShaderPipeline`.
- **Toon bands**: Edit the `Uint8Array` inside `getToonGradientMap()` (e.g. add a 4th value and change width from `3` to `4` for 4-band shading).

---

## Re-Exporting Models from Blender

All six housemates (`marco`, `elena`, `devon`, `sora`, `camila`, `viktor`) were exported from `/workspace/pixel-sprites/characters/<id>.blend` into `public/models/<id>.glb` using `tools/export_glb.py`.

Each `.glb` contains the rigged character meshes, armature, exported base colors (extracted from the `PixelToonShader` node group into glTF Principled BSDF so Three.js can re-bind them to 3-band toon materials), and all 11 animation clips (`idle`, `walk`, `sit`, `sleep`, `cook`, `chat`, `whisper`, `argue`, `flirt`, `hug`, `interact`).

To re-export after editing a character or adding new animations in Blender 4.2+:

```bash
blender -b -P tools/export_glb.py -- --in /path/to/characters --out ./public/models
```

On Windows PowerShell:

```powershell
& "C:\Program Files\Blender Foundation\Blender 4.2\blender.exe" -b -P tools\export_glb.py -- --in ..\pixel-sprites\characters --out public\models
```

You can also export a single housemate:

```bash
blender -b -P tools/export_glb.py -- --in /path/to/characters --out ./public/models --ids marco
```

---

## Adding New Animations & AI Actions

1. **In Blender**: Create a new Action on the character's armature (e.g. `dance` or `stretch`) and re-run `tools/export_glb.py`. Every Action in the `.blend` file is automatically pushed to an NLA track and exported as a named clip inside the `.glb`.
2. **In the Game**: Register the action in `src/data/actions.js` with `animation: 'dance'`.
3. **Fallback Safety**: Any unknown action invented by an LLM automatically resolves through `resolveAction()` in `src/data/actions.js` and falls back to the `interact` animation clip + emote + caption.


## Character Styles & Runtime Switcher (Blocky / PS1 / Realistic)

Click **Chars: Blocky** in the top bar (just left of **Shader: ON**) to switch all six housemates at runtime between three 3D styles without restarting the simulation or losing positions/animations. The choice is saved in `localStorage` (defaulting to **Blocky**):

- **PS1** (`public/models/ps1/<id>.glb`): Low-poly (~1,418 triangles each) with realistic proportions derived from the realistic cast, solid chunky low-poly hair, a single 256×256 RGB555 Bayer-dithered nearest-neighbor texture atlas with painted faces, flat Lambert shading when Shader is OFF, and subtle configurable PS1 clip-space vertex snapping (`renderer.setPs1VertexSnap(true|false)`). Rebuild from `blender/build_cast_ps1.py` (saves editable blends to `blender/characters_ps1/`).
- **Blocky** (`public/models/blocky/<id>.glb`, default): The original retro blocky low-poly cast from `blender/characters/`.
- **Realistic** (`public/models/realistic/<id>.glb`): Full-detail human proportions (~12,200–14,500 triangles each) built with MPFB2 + MakeHuman CC0 assets (see `CREDITS.md`), with separate skinned meshes (`outfit_top`, `outfit_bottom`, `shoes`, `hair`, `eyes`, `eyebrows`, `body`) and 11 looping 24 fps animations. Rebuild from `blender/build_cast_realistic.py` and re-export with `tools/export_glb.py`.


## Body Shape Customization

- Both **PS1** (~1,720–2,050 tris with protected chest and hip/buttock topology) and **Realistic** housemate models include 4 synchronized glTF morph targets across body and clothing meshes: `chest_size`, `hips_size`, `waist`, and `build`, plus `height` scaling.
- Open the **Housemate Inspector** and expand **Body Shape** to adjust sliders live per housemate (with **Reset** and automatic `localStorage` persistence across style switches and reloads).
- Chest, Hips, Waist and Build start at a minimum of -100%. In Blocky, Chest and Hips go up to +250%; in PS1 and Realistic they go up to +125%. Waist and Build go up to +125% in every style, and Height ranges from 85% to 115%.
- Edit **`BODY_SHAPE_LIMITS`** in `src/data/bodyShapeConfig.js` (`game-3d/src/data/bodyShapeConfig.js` from the repository root) to change the minimum and maximum of each slider for Blocky, PS1 and Realistic. The UI, clamping and loading of saved values all use this config.
- Blocky women's hips use two bevelled clothing blocks, one above each thigh, weighted mainly to that thigh with a small amount of pelvis influence.
- Default per-housemate shapes can be configured via the `bodyShape` object in `src/data/housemates.js`.

## Camera Controls

All controls work in the overview and in every room camera.

- **Zoom:** mouse wheel (toward the cursor), + / -, pinch on a touchscreen, or trackpad pinch.
- **Pan:** right-drag, middle-drag, left-drag on empty floor, WASD / arrow keys, Shift + wheel, two-finger touchscreen drag, or sideways trackpad swipe.
- **Rotate:** Q / E, or Shift-, Alt- or Ctrl-drag. Use Shift+Q / Shift+E, [ / ], or the 90° buttons to snap to quarter-turns.
- **Reset:** R or **Reset view**. Selecting a camera in the director bar or mini-map also restores that camera's default framing.
