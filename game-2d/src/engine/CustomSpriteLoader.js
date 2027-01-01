import { Texture, Rectangle, ImageSource } from 'pixi.js';

/**
 * Blender-ready 256x256 PNG Horizontal Sprite-Sheet Loader.
 *
 * Folder layout under public/sprites/:
 *   public/sprites/index.json                  -> { "customHousemates": ["elena"] }
 *   public/sprites/<housemateId>/manifest.json -> optional manifest with frameWidth/Height/anchorY/actions
 *   public/sprites/<housemateId>/<action>.png  -> horizontal strip (N frames side-by-side)
 *
 * Also supports live hot-loading from a local File (drag-and-drop / file picker) via sliceStripFromUrl().
 */

function loadHtmlImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
}

/**
 * Slices a horizontal PNG sprite strip into crisp nearest-neighbour PixiJS v8 Textures.
 */
export async function sliceStripFromUrl(url, options = {}) {
  const img = await loadHtmlImage(url);
  const frameHeight = options.frameHeight || img.naturalHeight || 256;
  const frameWidth = options.frameWidth || frameHeight;
  const framesCount = options.frames || Math.max(1, Math.floor(img.naturalWidth / frameWidth));
  const fps = options.fps || 6;

  // Create a shared nearest-neighbour ImageSource for crisp pixel rendering
  const source = new ImageSource({
    resource: img,
    scaleMode: 'nearest'
  });

  const textures = [];
  for (let i = 0; i < framesCount; i++) {
    const x = i * frameWidth;
    if (x + frameWidth > img.naturalWidth) break;
    const tex = new Texture({
      source,
      frame: new Rectangle(x, 0, frameWidth, frameHeight)
    });
    tex.source.scaleMode = 'nearest';
    textures.push(tex);
  }

  return {
    textures,
    frameWidth,
    frameHeight,
    frames: textures.length,
    fps
  };
}

/**
 * Loads custom 256x256 sprite sheets for any housemates listed in ./sprites/index.json.
 * Returns Map<housemateId, { isCustom: true, frameWidth, frameHeight, anchorY, actions: { [action]: { textures, fps } } }>
 */
export async function loadAllCustomSprites() {
  const loaded = new Map();

  let customIds = [];
  try {
    const idxRes = await fetch('./sprites/index.json');
    if (idxRes.ok) {
      const idxJson = await idxRes.json();
      if (Array.isArray(idxJson.customHousemates)) {
        customIds = idxJson.customHousemates;
      }
    }
  } catch {
    return loaded;
  }

  for (const id of customIds) {
    const base = `./sprites/${id}`;
    let manifest = null;
    try {
      const mRes = await fetch(`${base}/manifest.json`);
      if (mRes.ok) manifest = await mRes.json();
    } catch {}

    const frameWidth = manifest?.frameWidth || 256;
    const frameHeight = manifest?.frameHeight || 256;
    const anchorY = typeof manifest?.anchorY === 'number' ? manifest.anchorY : 0.92;
    const actionsMap = {};

    if (manifest?.actions && typeof manifest.actions === 'object') {
      for (const [actionKey, cfg] of Object.entries(manifest.actions)) {
        const file = cfg.file || `${actionKey}.png`;
        try {
          const strip = await sliceStripFromUrl(`${base}/${file}`, {
            frameWidth: cfg.frameWidth || frameWidth,
            frameHeight: cfg.frameHeight || frameHeight,
            frames: cfg.frames,
            fps: cfg.fps || (actionKey === 'walk' ? 10 : 6)
          });
          if (strip.textures.length > 0) {
            actionsMap[actionKey] = strip;
          }
        } catch (err) {
          console.warn(`Could not load custom strip ${base}/${file}:`, err.message);
        }
      }
    } else {
      // Convention fallback when no manifest.json exists: try idle.png and walk.png
      for (const actionKey of ['idle', 'walk']) {
        try {
          const strip = await sliceStripFromUrl(`${base}/${actionKey}.png`, {
            frameWidth,
            frameHeight,
            fps: actionKey === 'walk' ? 10 : 6
          });
          if (strip.textures.length > 0) actionsMap[actionKey] = strip;
        } catch {}
      }
    }

    if (Object.keys(actionsMap).length > 0) {
      loaded.set(id, {
        isCustom: true,
        frameWidth,
        frameHeight,
        anchorY,
        actions: actionsMap
      });
    }
  }

  return loaded;
}

/**
 * Resolves the best custom clip for a requested animation key:
 * 1. Exact action match (e.g. 'walk', 'argue', 'idle')
 * 2. Custom 'interact' strip (if present)
 * 3. Custom 'idle' strip (if present)
 * 4. null (caller falls back to built-in procedural layered sprite)
 */
export function resolveCustomClip(customEntry, clipName) {
  if (!customEntry || !customEntry.actions) return null;
  if (customEntry.actions[clipName]) return customEntry.actions[clipName];
  if (customEntry.actions.interact) return customEntry.actions.interact;
  if (customEntry.actions.idle) return customEntry.actions.idle;
  return null;
}
