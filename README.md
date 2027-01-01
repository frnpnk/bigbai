# The House — AI Big Brother

This repository contains the 3D and 2D versions of The House, plus the Blender pipeline used to create its characters.

## Folders

- `game-3d/` — Main version: Three.js with a pixel-art shader and real-time 3D characters.
- `game-2d/` — Original PixiJS 2D version.
- `blender/` — Blender characters, pixel-toon shader template, and sprite export scripts. See `blender/README.md` for details.

## Run the 3D game

From the repository root:

```powershell
cd game-3d
npm install
npm run dev
```

To use the same port as the initial setup:

```powershell
npm run dev -- --port 5180
```

## Run the 2D game

From the repository root, in a separate terminal:

```powershell
cd game-2d
npm install
npm run dev
```

Each game has its own README with further details.
