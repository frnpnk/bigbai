import { createPixelTexture, px } from './PixelArt.js';
import { SKIN_PALETTES, ANIMATION_CLIPS, EMOTE_ICONS } from '../data/sprites.js';

const CHAR_W = 16;
const CHAR_H = 28;

/**
 * Composes layered pixel-art character textures (base body + outfit + hair)
 * across all 11 animation clips, plus a crisp zoomed portrait data URL for UI cards.
 */
export function buildCharacterSprites(housemate) {
  const app = housemate.appearance;
  const skin = SKIN_PALETTES[app.skin] || SKIN_PALETTES.olive;
  const animations = {};

  for (const [clipName, meta] of Object.entries(ANIMATION_CLIPS)) {
    animations[clipName] = [];
    for (let f = 0; f < meta.frames; f++) {
      const tex = createPixelTexture(CHAR_W, CHAR_H, (ctx) => {
        drawCharacterFrame(ctx, app, skin, clipName, f);
      });
      animations[clipName].push(tex);
    }
  }

  // Generate a crisp 48x48 pixel portrait data URL for Roster, Inspector, and Hallway Frames
  const portraitCanvas = document.createElement('canvas');
  portraitCanvas.width = 16;
  portraitCanvas.height = 16;
  const pctx = portraitCanvas.getContext('2d');
  pctx.imageSmoothingEnabled = false;
  px(pctx, 0, 0, 16, 16, '#1e2235');
  px(pctx, 1, 1, 14, 14, '#292f4a');
  // Draw head + shoulders centered in 16x16
  drawPortrait(pctx, app, skin);

  // Upscale cleanly to 48x48
  const scaled = document.createElement('canvas');
  scaled.width = 48;
  scaled.height = 48;
  const sctx = scaled.getContext('2d');
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(portraitCanvas, 0, 0, 48, 48);

  return {
    animations,
    portraitDataUrl: scaled.toDataURL('image/png'),
    portraitMiniTexture: createPixelTexture(16, 16, (ctx) => {
      px(ctx, 0, 0, 16, 16, '#23283d');
      drawPortrait(ctx, app, skin);
    })
  };
}

function drawPortrait(ctx, app, skin) {
  // Shoulders
  px(ctx, 3, 12, 10, 4, '#14121f');
  px(ctx, 4, 13, 8, 3, app.outfitPrimary);
  px(ctx, 6, 13, 4, 3, app.outfitSecondary);
  // Neck
  px(ctx, 6, 11, 4, 2, skin.shade);
  // Head
  px(ctx, 3, 3, 10, 9, '#14121f');
  px(ctx, 4, 4, 8, 7, skin.base);
  px(ctx, 4, 10, 8, 1, skin.shade);
  // Eyes
  px(ctx, 5, 7, 2, 2, '#14121f');
  px(ctx, 9, 7, 2, 2, '#14121f');
  px(ctx, 5, 7, 1, 1, '#ffffff');
  px(ctx, 9, 7, 1, 1, '#ffffff');
  // Blush
  px(ctx, 4, 9, 1, 1, skin.blush);
  px(ctx, 11, 9, 1, 1, skin.blush);
  // Hair layer
  drawHairLayer(ctx, app.hairStyle, app.hairColor, 0, 1);
}

function drawCharacterFrame(ctx, app, skin, clip, frame) {
  const outline = '#14121f';
  const isSleep = clip === 'sleep';
  const isSit = clip === 'sit';
  const isWalk = clip === 'walk';
  const isArgue = clip === 'argue';
  const isFlirt = clip === 'flirt';
  const isWhisper = clip === 'whisper';
  const isCook = clip === 'cook';
  const isHug = clip === 'hug';
  const isInteract = clip === 'interact';
  const isChat = clip === 'chat';

  // Subtle vertical bobbing
  let bobY = 0;
  if (clip === 'idle' && frame === 1) bobY = 1;
  if (isWalk && (frame === 1 || frame === 3)) bobY = -1;
  if (isArgue && frame === 1) bobY = -1;
  if (isCook && frame === 1) bobY = -1;
  if (isSit) bobY = 3;

  // Ground shadow
  if (!isSleep) {
    px(ctx, 3, 25, 10, 3, 'rgba(0,0,0,0.35)');
  }

  // Sleeping pose (tucked horizontally / curled with closed eyes)
  if (isSleep) {
    const dy = frame === 1 ? 1 : 0;
    // Pillow + tucked blanket
    px(ctx, 2, 9 + dy, 12, 16, outline);
    px(ctx, 3, 10 + dy, 10, 6, skin.base);
    // Closed eyes
    px(ctx, 5, 13 + dy, 2, 1, outline);
    px(ctx, 9, 13 + dy, 2, 1, outline);
    // Hair
    drawHairLayer(ctx, app.hairStyle, app.hairColor, 0, 7 + dy);
    // Blanket body
    px(ctx, 3, 16 + dy, 10, 8, app.outfitPrimary);
    px(ctx, 3, 16 + dy, 10, 2, '#f8fafc');
    return;
  }

  // --- LAYER 1: BASE BODY (Legs, Torso, Arms, Head) ---
  // Legs / Pants
  if (isSit) {
    px(ctx, 4, 20 + bobY, 8, 5, outline);
    px(ctx, 5, 21 + bobY, 3, 3, app.pantsColor);
    px(ctx, 8, 21 + bobY, 3, 3, app.pantsColor);
    // Shoes
    px(ctx, 4, 23 + bobY, 3, 2, '#1e293b');
    px(ctx, 9, 23 + bobY, 3, 2, '#1e293b');
  } else {
    const leftStep = isWalk ? (frame === 1 ? -2 : frame === 3 ? 1 : 0) : 0;
    const rightStep = isWalk ? (frame === 3 ? -2 : frame === 1 ? 1 : 0) : 0;
    // Left leg
    px(ctx, 4, 19 + bobY + leftStep, 4, 7, outline);
    px(ctx, 5, 20 + bobY + leftStep, 2, 4, app.pantsColor);
    px(ctx, 5, 24 + bobY + leftStep, 2, 1, '#e2e8f0');
    // Right leg
    px(ctx, 8, 19 + bobY + rightStep, 4, 7, outline);
    px(ctx, 9, 20 + bobY + rightStep, 2, 4, app.pantsColor);
    px(ctx, 9, 24 + bobY + rightStep, 2, 1, '#e2e8f0');
  }

  // Torso outline + base
  px(ctx, 3, 11 + bobY, 10, 10, outline);
  px(ctx, 4, 12 + bobY, 8, 8, skin.base);

  // --- LAYER 2: OUTFIT LAYER ---
  drawOutfitLayer(ctx, app, bobY, isSit);

  // Arms (pose-reactive!)
  const armLeftY = 12 + bobY;
  const armRightY = 12 + bobY;
  if (isArgue) {
    // Raised animated gesturing arms
    const lift = frame === 1 ? -3 : -1;
    px(ctx, 1, armLeftY + lift, 3, 6, outline);
    px(ctx, 2, armLeftY + lift + 1, 1, 4, skin.base);
    px(ctx, 12, armRightY + lift - 1, 3, 6, outline);
    px(ctx, 13, armRightY + lift, 1, 4, skin.base);
  } else if (isHug) {
    // Outstretched warm arms
    px(ctx, 1, armLeftY + 1, 3, 5, outline);
    px(ctx, 2, armLeftY + 2, 1, 3, app.outfitPrimary);
    px(ctx, 12, armRightY + 1, 3, 5, outline);
    px(ctx, 13, armRightY + 2, 1, 3, app.outfitPrimary);
  } else if (isCook) {
    // Stirring motion + pixel pan/spatula
    const stir = frame === 1 ? -1 : 1;
    px(ctx, 2, armLeftY + 1, 2, 6, app.outfitPrimary);
    px(ctx, 12, armRightY + stir, 3, 5, skin.base);
    px(ctx, 13, armRightY + stir - 3, 2, 4, '#94a3b8'); // spatula
  } else if (isInteract || isChat) {
    const wave = frame === 1 ? -2 : 0;
    px(ctx, 2, armLeftY + 1, 2, 6, outline);
    px(ctx, 2, armLeftY + 2, 1, 4, skin.base);
    px(ctx, 12, armRightY + wave, 3, 6, outline);
    px(ctx, 13, armRightY + wave + 1, 1, 4, skin.base);
  } else if (isWhisper) {
    // Hand cupped near mouth
    px(ctx, 2, armLeftY + 1, 2, 6, outline);
    px(ctx, 11, armRightY - 2, 3, 5, outline);
    px(ctx, 12, armRightY - 1, 1, 3, skin.base);
  } else {
    const swing = isWalk ? (frame === 1 ? -1 : frame === 3 ? 1 : 0) : 0;
    px(ctx, 2, armLeftY + 1 + swing, 2, 6, outline);
    px(ctx, 2, armLeftY + 2 + swing, 1, 4, skin.shade);
    px(ctx, 12, armRightY + 1 - swing, 2, 6, outline);
    px(ctx, 13, armRightY + 2 - swing, 1, 4, skin.base);
  }

  // Head
  const headY = 2 + bobY;
  px(ctx, 3, headY, 10, 10, outline);
  px(ctx, 4, headY + 1, 8, 8, skin.base);
  px(ctx, 4, headY + 1, 8, 1, skin.highlight);
  px(ctx, 4, headY + 8, 8, 1, skin.shade);

  // Face expressions
  if (isArgue) {
    // Furrowed brows + open mouth
    px(ctx, 5, headY + 4, 2, 2, outline);
    px(ctx, 9, headY + 4, 2, 2, outline);
    px(ctx, 7, headY + 7, 2, 2, '#991b1b');
  } else if (isFlirt) {
    // Wink + rosy cheeks
    px(ctx, 5, headY + 5, 2, 1, outline);
    px(ctx, 9, headY + 4, 2, 2, outline);
    px(ctx, 9, headY + 4, 1, 1, '#ffffff');
    px(ctx, 4, headY + 6, 2, 1, skin.blush);
    px(ctx, 10, headY + 6, 2, 1, skin.blush);
  } else if (isChat && frame === 1) {
    px(ctx, 5, headY + 4, 2, 2, outline);
    px(ctx, 9, headY + 4, 2, 2, outline);
    px(ctx, 5, headY + 4, 1, 1, '#ffffff');
    px(ctx, 9, headY + 4, 1, 1, '#ffffff');
    px(ctx, 7, headY + 7, 2, 1, '#7f1d1d');
  } else {
    px(ctx, 5, headY + 4, 2, 2, outline);
    px(ctx, 9, headY + 4, 2, 2, outline);
    px(ctx, 5, headY + 4, 1, 1, '#ffffff');
    px(ctx, 9, headY + 4, 1, 1, '#ffffff');
    px(ctx, 4, headY + 6, 1, 1, skin.blush);
    px(ctx, 11, headY + 6, 1, 1, skin.blush);
  }

  // --- LAYER 3: HAIRSTYLE LAYER ---
  drawHairLayer(ctx, app.hairStyle, app.hairColor, 0, bobY);
}

function drawOutfitLayer(ctx, app, bobY, isSit) {
  const p = app.outfitPrimary;
  const s = app.outfitSecondary;
  const y = 12 + bobY;

  switch (app.outfitStyle) {
    case 'hoodie':
      px(ctx, 4, y, 8, 8, p);
      px(ctx, 6, y, 4, 2, s); // hood collar
      px(ctx, 7, y + 2, 1, 3, s); // drawstrings
      px(ctx, 8, y + 2, 1, 3, s);
      px(ctx, 5, y + 5, 6, 2, '#00000033'); // pocket
      break;
    case 'dress':
      px(ctx, 4, y, 8, 8, p);
      px(ctx, 5, y, 6, 2, s);
      if (!isSit) {
        px(ctx, 3, y + 7, 10, 3, p); // skirt flare
      }
      break;
    case 'jacket':
      px(ctx, 4, y, 8, 8, p);
      px(ctx, 6, y, 4, 8, s); // inner tee
      px(ctx, 5, y + 1, 1, 6, '#1e1b4b'); // lapel
      px(ctx, 10, y + 1, 1, 6, '#1e1b4b');
      break;
    case 'tank':
      px(ctx, 5, y + 1, 6, 7, p);
      px(ctx, 5, y, 2, 2, p);
      px(ctx, 9, y, 2, 2, p);
      px(ctx, 5, y + 4, 6, 1, s);
      break;
    case 'blazer':
      px(ctx, 4, y, 8, 8, p);
      px(ctx, 7, y, 2, 5, s); // shirt V
      px(ctx, 5, y + 5, 1, 1, '#fbbf24'); // button
      break;
    case 'sweater':
    default:
      px(ctx, 4, y, 8, 8, p);
      px(ctx, 4, y + 3, 8, 2, s); // horizontal stripe
      px(ctx, 4, y + 7, 8, 1, '#00000033');
      break;
  }
}

function drawHairLayer(ctx, style, color, dx, dy) {
  const dark = '#14121f';
  switch (style) {
    case 'spiky':
      px(ctx, 3 + dx, 1 + dy, 10, 3, dark);
      px(ctx, 4 + dx, 0 + dy, 2, 3, color);
      px(ctx, 7 + dx, 0 + dy, 2, 3, color);
      px(ctx, 10 + dx, 0 + dy, 2, 3, color);
      px(ctx, 4 + dx, 2 + dy, 8, 2, color);
      break;
    case 'long_wavy':
      px(ctx, 2 + dx, 1 + dy, 12, 4, dark);
      px(ctx, 3 + dx, 2 + dy, 10, 3, color);
      px(ctx, 2 + dx, 4 + dy, 2, 9, color);
      px(ctx, 12 + dx, 4 + dy, 2, 9, color);
      break;
    case 'bob':
      px(ctx, 2 + dx, 1 + dy, 12, 4, dark);
      px(ctx, 3 + dx, 2 + dy, 10, 3, color);
      px(ctx, 2 + dx, 4 + dy, 2, 6, color);
      px(ctx, 12 + dx, 4 + dy, 2, 6, color);
      px(ctx, 4 + dx, 4 + dy, 8, 1, color); // bangs
      break;
    case 'curly':
      px(ctx, 2 + dx, 0 + dy, 12, 5, dark);
      px(ctx, 3 + dx, 1 + dy, 10, 4, color);
      px(ctx, 2 + dx, 2 + dy, 2, 4, color);
      px(ctx, 12 + dx, 2 + dy, 2, 4, color);
      px(ctx, 5 + dx, 1 + dy, 2, 1, '#3b3330'); // curl highlight
      px(ctx, 9 + dx, 2 + dy, 2, 1, '#3b3330');
      break;
    case 'ponytail':
      px(ctx, 3 + dx, 1 + dy, 10, 4, dark);
      px(ctx, 4 + dx, 2 + dy, 8, 3, color);
      px(ctx, 12 + dx, 3 + dy, 3, 6, color); // side ponytail
      px(ctx, 12 + dx, 3 + dy, 1, 2, '#f43f5e'); // hair tie
      break;
    case 'slick':
    default:
      px(ctx, 3 + dx, 1 + dy, 10, 3, dark);
      px(ctx, 4 + dx, 2 + dy, 8, 2, color);
      px(ctx, 3 + dx, 3 + dy, 1, 3, color);
      px(ctx, 12 + dx, 3 + dy, 1, 3, color);
      break;
  }
}

/**
 * Builds crisp 16x16 pixel-art emote bubble textures for all 8 emotes.
 */
export function buildEmoteTextures() {
  const result = {};
  for (const [key, def] of Object.entries(EMOTE_ICONS)) {
    result[key] = createPixelTexture(16, 16, (ctx) => {
      // Crisp white pixel speech bubble with dark border
      px(ctx, 2, 0, 12, 13, '#14121f');
      px(ctx, 1, 1, 14, 11, '#14121f');
      px(ctx, 2, 1, 12, 11, '#ffffff');
      px(ctx, 3, 12, 10, 1, '#e2e8f0');
      // Bubble tail
      px(ctx, 6, 13, 4, 2, '#14121f');
      px(ctx, 7, 13, 2, 1, '#ffffff');
      px(ctx, 7, 15, 2, 1, '#14121f');

      // Draw 10x10 icon centered at (3, 1)
      def.grid.forEach((rowStr, ry) => {
        for (let rx = 0; rx < rowStr.length; rx++) {
          const ch = rowStr[rx];
          if (ch !== '.' && def.colors[ch]) {
            px(ctx, 3 + rx, 1 + ry, 1, 1, def.colors[ch]);
          }
        }
      });
    });
  }
  return result;
}
