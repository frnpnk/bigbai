# THE HOUSE — AI Big Brother (Pixel-Art Simulation Prototype)

A playable pixel-art **AI Big Brother** browser simulation built with **PixiJS v8**, **GSAP**, and **Vite**, upgraded with **Per-Room CCTV Camera Mode**, an **Interactive Mini-Map**, and a **Blender-ready 256×256 PNG Sprite-Sheet Loader**.

Works **out of the box** in Offline Demo AI mode (no API key required) and supports live LLM control via **OpenRouter** directly from the browser.

---

## Quick Start

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (default `http://localhost:5173`).

Production build:

```bash
npm run build
npm run preview
```

---

## Per-Room CCTV Camera Mode & Mini-Map

- **ALL CAMS (Overview):** Full 6-room house floorplan with compact sprites walking between rooms. Click any room label (`LIVING ROOM ▸`, `DIARY ROOM ▸`, etc.) or the `🎥` button on any housemate's roster card to jump straight to that room's CCTV camera.
- **CAM 01–06 (Room Focus):** Close-up 3/4 pixel-art room stage (`960×540`) where characters are displayed at **256px target scale** with crisp `scaleMode: 'nearest'`, scaled pixel emote bubbles, speech captions, CRT scanlines, and Night-Vision support.
- **Interactive Mini-Map:** Shown in the bottom-right corner whenever you are in a Room Cam, displaying live colour-coded dots for every active housemate so you can switch rooms like a Big Brother director.

---

## Blender 256×256 Pixel-Art Sprite-Sheet Guide

The engine includes a data-driven 256×256 PNG horizontal sprite-sheet loader (`src/engine/CustomSpriteLoader.js`) plus a live sample for **Elena** in `public/sprites/elena/`.

### 1. Blender Export Specs
- **Resolution per frame:** `256 × 256 px` (square frames; other square sizes also auto-scale to 256px).
- **Layout:** Single **horizontal PNG strip** with frames placed left-to-right (e.g. 4 frames = `1024 × 256`, 8 frames = `2048 × 256`).
- **Background:** Transparent RGBA (`Film → Transparent` checked in Blender, RGBA PNG output).
- **Crisp Pixel Art:** Disable anti-aliasing / use **Filter Size: 0.01px** (or Box filter) in Blender, or downscale/pixelate with **Nearest-Neighbour** so edges stay razor-sharp.
- **Feet alignment:** Place the character's feet consistently near `y = 92%` from the top (`anchorY: 0.92`).

### 2. Folder Structure & `manifest.json`
Place character folders under `public/sprites/<housemateId>/` and list the character ID in `public/sprites/index.json`:

```text
public/sprites/
├── index.json                  # { "customHousemates": ["elena", "marco"] }
└── elena/
    ├── manifest.json           # optional metadata
    ├── idle.png                # 1024x256 (4 frames)
    └── walk.png                # 2048x256 (8 frames)
```

Example `manifest.json`:

```json
{
  "frameWidth": 256,
  "frameHeight": 256,
  "anchorY": 0.92,
  "actions": {
    "idle": { "file": "idle.png", "frames": 4, "fps": 5 },
    "walk": { "file": "walk.png", "frames": 8, "fps": 10 }
  }
}
```

- If `frames` is omitted (or `manifest.json` is omitted), frame count is auto-calculated as `imageWidth ÷ frameHeight`.
- **Graceful fallbacks:** If a housemate doesn't have a custom PNG for a specific action (e.g. `argue`), the loader falls back to their custom `interact` or `idle` strip if present, or to the built-in layered pixel sprite scaled cleanly to 256px.

### 3. Instant Live Preview (No Restart)
Click **🖼 256px Sprite** in the top bar, pick a housemate and action clip, and choose any local horizontal PNG strip from your computer to hot-swap it directly into Room Cam mode.

---

## Connecting OpenRouter (Live AI Mode)

1. Click **⚙ AI** in the top bar and switch **AI Mode** to **OpenRouter Live AI**.
2. Paste your OpenRouter API key (`sk-or-v1-...`, stored only in `localStorage`).
3. Set any OpenRouter Model ID (default: `thedrummer/cydonia-24b-v4.1`).
4. If an OpenRouter request fails, the game automatically falls back to Demo AI for that turn and displays a status toast.

---

## Adding Custom Actions (`src/data/actions.js`)

Add new actions to `ACTIONS` in `src/data/actions.js` with `id`, `label`, `description`, `animation`, `emote`, `validRooms`, `needsDelta`, `relationshipDelta`, and `visibility` (`'room'` or `'private'`). The LLM prompt automatically includes all actions, and any unknown action ID returned by an LLM falls back gracefully to `interact`.
