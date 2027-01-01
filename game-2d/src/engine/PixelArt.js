import { Texture } from 'pixi.js';
import { TILE_SIZE, WORLD_WIDTH, WORLD_HEIGHT, ROOMS } from '../data/rooms.js';

/**
 * Helper to create a crisp nearest-neighbour PixiJS v8 Texture from an offscreen canvas.
 */
export function createPixelTexture(width, height, drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  drawFn(ctx, width, height);
  const texture = Texture.from(canvas);
  texture.source.scaleMode = 'nearest';
  return texture;
}

export function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function hash2d(x, y) {
  let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * Draw the entire static 704x448 pixel-art Big Brother house floorplan & furniture.
 * Animated elements (pool ripples, TV glow, Diary REC LED, hallway portraits) are layered on top.
 */
export function createHouseBaseTexture() {
  return createPixelTexture(WORLD_WIDTH, WORLD_HEIGHT, (ctx) => {
    const T = TILE_SIZE;

    // 0. Studio dark exterior floor
    px(ctx, 0, 0, WORLD_WIDTH, WORLD_HEIGHT, '#0d1018');
    for (let y = 0; y < WORLD_HEIGHT; y += 8) {
      for (let x = 0; x < WORLD_WIDTH; x += 8) {
        if ((x + y) % 16 === 0) px(ctx, x, y, 8, 8, '#111520');
      }
    }

    // 1. ROOM FLOORS
    drawLivingRoomFloor(ctx, T);
    drawKitchenFloor(ctx, T);
    drawDiaryRoomFloor(ctx, T);
    drawHallwayFloor(ctx, T);
    drawBedroomFloor(ctx, T);
    drawGardenFloor(ctx, T);

    // 2. WALLS WITH 2.5D DEPTH & DOORWAYS
    drawHouseWalls(ctx, T);

    // 3. FURNITURE & PROPS (crisp pixel art with drop shadows)
    drawLivingRoomFurniture(ctx, T);
    drawKitchenFurniture(ctx, T);
    drawDiaryRoomFurniture(ctx, T);
    drawHallwayFurniture(ctx, T);
    drawBedroomFurniture(ctx, T);
    drawGardenFurniture(ctx, T);
  });
}

function drawLivingRoomFloor(ctx, T) {
  const { x, y, w, h } = ROOMS.living_room.bounds;
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      const wx = col * T;
      const wy = row * T;
      // Warm honey oak wood planks
      px(ctx, wx, wy, T, T, '#6e4c36');
      px(ctx, wx, wy, T, 7, '#78543c');
      px(ctx, wx, wy + 7, T, 1, '#583b29');
      px(ctx, wx, wy + 8, T, 7, '#734f38');
      px(ctx, wx, wy + 15, T, 1, '#583b29');
      const seam = ((col * 5 + row * 3) % 12) + 2;
      px(ctx, wx + seam, wy, 1, 7, '#583b29');
      px(ctx, wx + ((seam + 7) % 14) + 1, wy + 8, 1, 7, '#583b29');
      if (hash2d(col, row) > 0.7) {
        px(ctx, wx + 3, wy + 3, 4, 1, '#855f45');
      }
    }
  }
  // Woven crimson & gold rug
  const rx = 3 * T + 4;
  const ry = 6 * T + 4;
  const rw = 10 * T - 8;
  const rh = 4 * T;
  px(ctx, rx, ry, rw, rh, '#5c1f2e');
  px(ctx, rx + 2, ry + 2, rw - 4, rh - 4, '#8a2b3f');
  px(ctx, rx + 5, ry + 5, rw - 10, rh - 10, '#a3374d');
  // Gold pixel diamond motif on rug
  for (let gx = rx + 10; gx < rx + rw - 14; gx += 16) {
    px(ctx, gx + 4, ry + 10, 4, 2, '#d4a359');
    px(ctx, gx + 2, ry + 12, 8, 2, '#d4a359');
    px(ctx, gx + 4, ry + 14, 4, 2, '#d4a359');
    px(ctx, gx + 4, ry + rh - 16, 4, 2, '#d4a359');
    px(ctx, gx + 2, ry + rh - 14, 8, 2, '#d4a359');
    px(ctx, gx + 4, ry + rh - 12, 4, 2, '#d4a359');
  }
  // Rug fringe
  for (let fy = ry + 2; fy < ry + rh - 2; fy += 3) {
    px(ctx, rx - 2, fy, 2, 1, '#d9c5a0');
    px(ctx, rx + rw, fy, 2, 1, '#d9c5a0');
  }
}

function drawKitchenFloor(ctx, T) {
  const { x, y, w, h } = ROOMS.kitchen.bounds;
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      const wx = col * T;
      const wy = row * T;
      const isLight = (col + row) % 2 === 0;
      px(ctx, wx, wy, T, T, isLight ? '#c8c3b8' : '#3a4252');
      px(ctx, wx, wy, T, 1, isLight ? '#dad5ca' : '#475063');
      px(ctx, wx, wy + T - 1, T, 1, isLight ? '#b3ada1' : '#2d3442');
    }
  }
}

function drawDiaryRoomFloor(ctx, T) {
  const { x, y, w, h } = ROOMS.diary_room.bounds;
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      const wx = col * T;
      const wy = row * T;
      px(ctx, wx, wy, T, T, '#231c30');
      if ((col + row) % 2 === 0) px(ctx, wx + 2, wy + 2, 2, 2, '#2b223b');
      if (hash2d(col, row) > 0.65) px(ctx, wx + 10, wy + 9, 2, 2, '#1c1626');
    }
  }
  // Spotlight circle on floor in front of the red chair
  const cx = 36.5 * T;
  const cy = 6.5 * T;
  for (let py = cy - 42; py <= cy + 42; py += 2) {
    for (let px0 = cx - 48; px0 <= cx + 48; px0 += 2) {
      const d = Math.hypot((px0 - cx) / 1.15, py - cy);
      if (d < 36) {
        px(ctx, px0, py, 2, 2, d < 22 ? 'rgba(244, 63, 94, 0.16)' : 'rgba(168, 85, 247, 0.10)');
      }
    }
  }
}

function drawHallwayFloor(ctx, T) {
  const { x, y, w, h } = ROOMS.hallway.bounds;
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      const wx = col * T;
      const wy = row * T;
      px(ctx, wx, wy, T, T, '#353a4a');
      px(ctx, wx, wy, T, 1, '#414759');
      px(ctx, wx, wy + T - 1, T, 1, '#292d3b');
      px(ctx, wx + T - 1, wy, 1, T, '#292d3b');
    }
  }
  // Plush hallway runner carpet
  const ry = (y + 1) * T + 6;
  const rh = 2 * T - 12;
  px(ctx, 2 * T, ry, 40 * T, rh, '#5c1d2e');
  px(ctx, 2 * T + 2, ry + 2, 40 * T - 4, rh - 4, '#7d263d');
  px(ctx, 2 * T + 2, ry + 4, 40 * T - 4, 1, '#d4a359');
  px(ctx, 2 * T + 2, ry + rh - 5, 40 * T - 4, 1, '#d4a359');
}

function drawBedroomFloor(ctx, T) {
  const { x, y, w, h } = ROOMS.bedroom.bounds;
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      const wx = col * T;
      const wy = row * T;
      px(ctx, wx, wy, T, T, '#4b475c');
      px(ctx, wx, wy, T, 7, '#545066');
      px(ctx, wx, wy + 7, T, 1, '#3f3b4f');
      px(ctx, wx, wy + 15, T, 1, '#3f3b4f');
      const seam = ((col * 7 + row * 5) % 13) + 1;
      px(ctx, wx + seam, wy, 1, 7, '#3f3b4f');
    }
  }
  // Soft bedroom runner rug
  px(ctx, 3 * T, 23 * T + 6, 17 * T, 2 * T, '#3a4b6e');
  px(ctx, 3 * T + 3, 23 * T + 9, 17 * T - 6, 2 * T - 6, '#4b608a');
}

function drawGardenFloor(ctx, T) {
  const { x, y, w, h } = ROOMS.garden.bounds;
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      const wx = col * T;
      const wy = row * T;
      const n = hash2d(col, row);
      px(ctx, wx, wy, T, T, n > 0.5 ? '#3b7a47' : '#356e40');
      // Pixel grass blades
      if (n > 0.25) {
        px(ctx, wx + 3, wy + 4, 1, 3, '#4e9658');
        px(ctx, wx + 4, wy + 5, 1, 2, '#4e9658');
      }
      if (n > 0.72) {
        px(ctx, wx + 11, wy + 10, 1, 3, '#2b5c35');
        px(ctx, wx + 12, wy + 9, 1, 3, '#4e9658');
      }
      if (n > 0.92 && row > y + 2) {
        // Tiny pixel wildflower
        px(ctx, wx + 7, wy + 7, 2, 2, '#fef08a');
        px(ctx, wx + 8, wy + 6, 1, 1, '#f472b6');
      }
    }
  }
  // Stone patio deck around pool & loungers
  const px0 = 24 * T;
  const py0 = 18 * T + 8;
  const pw = 17 * T;
  const ph = 7 * T + 8;
  px(ctx, px0, py0, pw, ph, '#8a867e');
  for (let r = 0; r < ph; r += 16) {
    for (let c = 0; c < pw; c += 16) {
      px(ctx, px0 + c + 1, py0 + r + 1, 14, 14, (r + c) % 32 === 0 ? '#9c978e' : '#928d85');
      px(ctx, px0 + c + 1, py0 + r + 1, 14, 1, '#ada89f');
    }
  }
  // Pool coping border (static; shimmering water rendered dynamically on top)
  const poolX = 29 * T;
  const poolY = 19 * T + 12;
  const poolW = 9 * T;
  const poolH = 5 * T;
  px(ctx, poolX - 4, poolY - 4, poolW + 8, poolH + 8, '#cbd5e1');
  px(ctx, poolX - 2, poolY - 2, poolW + 4, poolH + 4, '#e2e8f0');
  px(ctx, poolX, poolY, poolW, poolH, '#0e7490');
}

function drawWallSegment(ctx, x, y, w, h, faceColor = '#32384a', topColor = '#1a1e29') {
  px(ctx, x, y, w, h, topColor);
  px(ctx, x, y + h - 8, w, 8, faceColor);
  px(ctx, x, y + h - 2, w, 2, '#1f2433');
}

function drawHouseWalls(ctx, T) {
  const outer = '#141722';
  const topCap = '#1c2130';

  // Top back walls for Living, Kitchen, Diary (rows 1..2.5)
  // Living Room back wall
  px(ctx, 1 * T, 1 * T, 15 * T, 2 * T, '#473c52');
  px(ctx, 1 * T, 1 * T, 15 * T, 6, topCap);
  px(ctx, 1 * T, 3 * T - 3, 15 * T, 3, '#332a3d');
  // Subtle wallpaper stripes
  for (let x = 1 * T + 4; x < 16 * T; x += 8) {
    px(ctx, x, 1 * T + 6, 2, 2 * T - 9, '#51455e');
  }

  // Kitchen back wall (tiled backsplash)
  px(ctx, 16 * T, 1 * T, 14 * T, 2 * T, '#9fb0bd');
  px(ctx, 16 * T, 1 * T, 14 * T, 6, topCap);
  for (let y = 1 * T + 6; y < 3 * T - 3; y += 6) {
    for (let x = 16 * T; x < 30 * T; x += 8) {
      px(ctx, x + 1, y + 1, 6, 4, (x + y) % 16 === 0 ? '#b7c7d4' : '#a8bac7');
    }
  }
  px(ctx, 16 * T, 3 * T - 3, 14 * T, 3, '#64748b');

  // Diary Room back wall (acoustic dark violet padded panels)
  px(ctx, 30 * T, 1 * T, 13 * T, 2 * T, '#2d1b3d');
  px(ctx, 30 * T, 1 * T, 13 * T, 6, topCap);
  for (let x = 30 * T + 4; x < 43 * T - 4; x += 12) {
    px(ctx, x, 1 * T + 8, 8, 18, '#3b2452');
    px(ctx, x + 1, 1 * T + 9, 6, 16, '#482c63');
    px(ctx, x + 3, 1 * T + 15, 2, 2, '#f43f5e');
  }
  px(ctx, 30 * T, 3 * T - 3, 13 * T, 3, '#1f122b');

  // Hallway upper wall (row 12) with 3 doorways: cols 7..9 (Living), 22..24 (Kitchen), 35..37 (Diary)
  const hallTopY = 12 * T - 6;
  drawWallWithDoors(ctx, 1 * T, hallTopY, 42 * T, 16, [
    { start: 7 * T, width: 2 * T },
    { start: 22 * T, width: 2 * T },
    { start: 35 * T, width: 2 * T }
  ], '#3a3f54', topCap);

  // Hallway lower wall (row 16) with 2 doorways: cols 10..12 (Bedroom), 31..33 (Garden)
  const hallBotY = 16 * T - 6;
  drawWallWithDoors(ctx, 1 * T, hallBotY, 42 * T, 16, [
    { start: 10 * T, width: 2 * T },
    { start: 31 * T, width: 2 * T }
  ], '#384052', topCap);

  // Bedroom back wall strip under hallway divider
  px(ctx, 1 * T, 16 * T + 10, 9 * T, 12, '#3d3952');
  px(ctx, 12 * T, 16 * T + 10, 10 * T, 12, '#3d3952');

  // Vertical interior divider walls
  // Between Living & Kitchen (col 16)
  px(ctx, 16 * T - 4, 1 * T, 8, 11 * T, topCap);
  px(ctx, 16 * T - 2, 1 * T + 2, 4, 11 * T - 4, '#2a3042');
  // Between Kitchen & Diary Room (col 30)
  px(ctx, 30 * T - 4, 1 * T, 8, 11 * T, topCap);
  px(ctx, 30 * T - 2, 1 * T + 2, 4, 11 * T - 4, '#2a3042');
  // Between Bedroom & Garden (col 22)
  px(ctx, 22 * T - 4, 16 * T - 4, 8, 11 * T + 4, topCap);
  px(ctx, 22 * T - 2, 16 * T, 4, 11 * T, '#2a3042');

  // Outer perimeter walls
  px(ctx, 1 * T - 6, 1 * T - 6, 42 * T + 12, 8, outer);
  px(ctx, 1 * T - 6, 27 * T - 2, 42 * T + 12, 8, outer);
  px(ctx, 1 * T - 6, 1 * T - 6, 8, 26 * T + 12, outer);
  px(ctx, 43 * T - 2, 1 * T - 6, 8, 26 * T + 12, outer);

  // Subtle drop shadows under back walls
  px(ctx, 1 * T + 2, 3 * T, 42 * T - 4, 4, 'rgba(0,0,0,0.22)');
  px(ctx, 1 * T + 2, 12 * T + 10, 42 * T - 4, 4, 'rgba(0,0,0,0.22)');
  px(ctx, 1 * T + 2, 16 * T + 22, 21 * T - 4, 4, 'rgba(0,0,0,0.18)');
}

function drawWallWithDoors(ctx, startX, y, totalW, h, doors, faceColor, topColor) {
  let cursor = startX;
  const sorted = [...doors].sort((a, b) => a.start - b.start);
  for (const d of sorted) {
    if (d.start > cursor) {
      drawWallSegment(ctx, cursor, y, d.start - cursor, h, faceColor, topColor);
    }
    // Door frame posts & wooden threshold
    px(ctx, d.start - 2, y, 3, h, '#8b6343');
    px(ctx, d.start + d.width - 1, y, 3, h, '#8b6343');
    px(ctx, d.start + 1, y + h - 4, d.width - 2, 4, '#6e4e35');
    cursor = d.start + d.width;
  }
  const endX = startX + totalW;
  if (cursor < endX) {
    drawWallSegment(ctx, cursor, y, endX - cursor, h, faceColor, topColor);
  }
}

function drawLivingRoomFurniture(ctx, T) {
  // Wall-mounted Flat-Screen TV on back wall
  const tvX = 5 * T;
  const tvY = 1 * T + 9;
  px(ctx, tvX, tvY, 64, 24, '#111827');
  px(ctx, tvX + 2, tvY + 2, 60, 19, '#1e3a5f');
  px(ctx, tvX + 4, tvY + 4, 56, 15, '#2563eb');
  // TV reflection highlight
  px(ctx, tvX + 6, tvY + 5, 16, 3, '#60a5fa');
  px(ctx, tvX + 56, tvY + 21, 3, 2, '#ef4444'); // standby/on LED

  // Main Plush Sofa (facing TV)
  const sx = 3 * T + 6;
  const sy = 5 * T + 4;
  px(ctx, sx + 2, sy + 24, 72, 5, 'rgba(0,0,0,0.3)'); // shadow
  px(ctx, sx, sy, 76, 26, '#1e3a5f'); // outer
  px(ctx, sx + 2, sy + 2, 72, 9, '#2b5282'); // backrest
  px(ctx, sx + 6, sy + 10, 21, 13, '#3b6ea5'); // cushion 1
  px(ctx, sx + 28, sy + 10, 20, 13, '#3b6ea5'); // cushion 2
  px(ctx, sx + 49, sy + 10, 21, 13, '#3b6ea5'); // cushion 3
  px(ctx, sx + 6, sy + 10, 21, 2, '#558ac4');
  px(ctx, sx + 28, sy + 10, 20, 2, '#558ac4');
  px(ctx, sx + 49, sy + 10, 21, 2, '#558ac4');
  // Armrests
  px(ctx, sx, sy + 4, 6, 20, '#23446b');
  px(ctx, sx + 70, sy + 4, 6, 20, '#23446b');
  // Throw pillow
  px(ctx, sx + 10, sy + 8, 9, 7, '#f59e0b');
  px(ctx, sx + 11, sy + 9, 7, 5, '#fbbf24');

  // Side Armchair
  const ax = 11 * T;
  const ay = 6 * T + 6;
  px(ctx, ax + 2, ay + 24, 24, 5, 'rgba(0,0,0,0.3)');
  px(ctx, ax, ay, 26, 26, '#1e3a5f');
  px(ctx, ax + 3, ay + 3, 20, 18, '#3b6ea5');
  px(ctx, ax + 18, ay + 2, 6, 22, '#23446b');

  // Coffee Table
  const cx = 5 * T + 4;
  const cy = 7 * T + 12;
  px(ctx, cx + 2, cy + 16, 48, 4, 'rgba(0,0,0,0.3)');
  px(ctx, cx, cy, 50, 16, '#4a2e1d');
  px(ctx, cx + 2, cy + 2, 46, 12, '#734a30');
  px(ctx, cx + 2, cy + 2, 46, 2, '#8c5d3e');
  // Mug & snack bowl on coffee table
  px(ctx, cx + 10, cy + 5, 5, 5, '#e2e8f0');
  px(ctx, cx + 11, cy + 6, 3, 3, '#6b3e26');
  px(ctx, cx + 30, cy + 4, 9, 7, '#f43f5e');
  px(ctx, cx + 31, cy + 5, 7, 5, '#fde047');

  // Potted Plant in corner
  const ppx = 13 * T + 6;
  const ppy = 3 * T + 4;
  px(ctx, ppx + 3, ppy + 20, 12, 4, 'rgba(0,0,0,0.28)');
  px(ctx, ppx + 4, ppy + 12, 10, 10, '#a85532');
  px(ctx, ppx + 3, ppy + 11, 12, 3, '#c96a42');
  px(ctx, ppx + 2, ppy + 2, 14, 10, '#166534');
  px(ctx, ppx + 4, ppy, 10, 10, '#22c55e');
  px(ctx, ppx + 6, ppy + 2, 5, 4, '#4ade80');
}

function drawKitchenFurniture(ctx, T) {
  // Back kitchen counters
  const kx = 17 * T;
  const ky = 2 * T + 12;
  px(ctx, kx, ky + 22, 10 * T, 4, 'rgba(0,0,0,0.25)');
  px(ctx, kx, ky, 10 * T, 22, '#334155');
  px(ctx, kx + 1, ky + 1, 10 * T - 2, 10, '#e2e8f0'); // marble countertop
  px(ctx, kx + 1, ky + 11, 10 * T - 2, 10, '#475569'); // cabinet doors
  // Cabinet handles
  for (let hx = kx + 10; hx < kx + 10 * T - 10; hx += 24) {
    px(ctx, hx, ky + 13, 16, 6, '#3b4759');
    px(ctx, hx + 6, ky + 15, 4, 1, '#cbd5e1');
  }

  // Stove unit built into counter (cols 19.5..21.5)
  const stx = 19 * T + 8;
  px(ctx, stx, ky + 1, 32, 20, '#1e293b');
  px(ctx, stx + 2, ky + 2, 28, 10, '#0f172a');
  // 4 burners (one glowing warm red)
  px(ctx, stx + 5, ky + 3, 6, 4, '#ef4444');
  px(ctx, stx + 6, ky + 4, 4, 2, '#fca5a5');
  px(ctx, stx + 19, ky + 3, 6, 4, '#334155');
  px(ctx, stx + 5, ky + 8, 6, 3, '#334155');
  px(ctx, stx + 19, ky + 8, 6, 3, '#334155');
  // Oven window
  px(ctx, stx + 4, ky + 14, 24, 5, '#0f172a');
  px(ctx, stx + 6, ky + 15, 20, 3, '#38bdf8');

  // Stainless Steel Fridge (col 27.5)
  const fx = 27 * T + 6;
  const fy = 2 * T + 2;
  px(ctx, fx + 2, fy + 32, 24, 4, 'rgba(0,0,0,0.28)');
  px(ctx, fx, fy, 26, 32, '#64748b');
  px(ctx, fx + 2, fy + 2, 22, 12, '#cbd5e1');
  px(ctx, fx + 2, fy + 15, 22, 15, '#94a3b8');
  px(ctx, fx + 4, fy + 5, 2, 6, '#334155');
  px(ctx, fx + 4, fy + 18, 2, 9, '#334155');
  // Colourful fridge magnets
  px(ctx, fx + 15, fy + 5, 3, 3, '#f43f5e');
  px(ctx, fx + 19, fy + 7, 3, 2, '#facc15');

  // Dining Table & Chairs
  const tx = 20 * T;
  const ty = 7 * T + 6;
  px(ctx, tx + 2, ty + 28, 72, 5, 'rgba(0,0,0,0.26)');
  // Chairs (left & right)
  px(ctx, tx - 12, ty + 6, 10, 14, '#5c3d28');
  px(ctx, tx - 10, ty + 8, 6, 10, '#85583a');
  px(ctx, tx + 78, ty + 6, 10, 14, '#5c3d28');
  px(ctx, tx + 80, ty + 8, 6, 10, '#85583a');
  // Table top
  px(ctx, tx, ty, 76, 26, '#5c3d28');
  px(ctx, tx + 2, ty + 2, 72, 22, '#8c5e3c');
  px(ctx, tx + 2, ty + 2, 72, 2, '#a8744d');
  // Plates on table
  px(ctx, tx + 10, ty + 8, 9, 9, '#f1f5f9');
  px(ctx, tx + 12, ty + 10, 5, 5, '#e2e8f0');
  px(ctx, tx + 56, ty + 8, 9, 9, '#f1f5f9');
  px(ctx, tx + 58, ty + 10, 5, 5, '#e2e8f0');
  // Fruit bowl
  px(ctx, tx + 33, ty + 8, 10, 8, '#38bdf8');
  px(ctx, tx + 35, ty + 9, 3, 3, '#ef4444');
  px(ctx, tx + 38, ty + 10, 3, 3, '#facc15');
}

function drawDiaryRoomFurniture(ctx, T) {
  // Iconic Red Velvet Big Brother Armchair
  const cx = 35 * T + 4;
  const cy = 4 * T + 4;
  px(ctx, cx + 2, cy + 32, 36, 6, 'rgba(0,0,0,0.4)');
  // High tufted backrest
  px(ctx, cx + 2, cy, 36, 22, '#7f1d1d');
  px(ctx, cx + 4, cy + 2, 32, 18, '#b91c1c');
  px(ctx, cx + 6, cy + 4, 28, 14, '#dc2626');
  // Gold diamond tuft buttons
  px(ctx, cx + 11, cy + 7, 2, 2, '#fbbf24');
  px(ctx, cx + 19, cy + 7, 2, 2, '#fbbf24');
  px(ctx, cx + 27, cy + 7, 2, 2, '#fbbf24');
  px(ctx, cx + 15, cy + 12, 2, 2, '#fbbf24');
  px(ctx, cx + 23, cy + 12, 2, 2, '#fbbf24');
  // Seat & curved armrests
  px(ctx, cx, cy + 16, 40, 18, '#7f1d1d');
  px(ctx, cx + 6, cy + 18, 28, 13, '#ef4444');
  px(ctx, cx + 6, cy + 18, 28, 2, '#f87171');
  px(ctx, cx, cy + 12, 7, 20, '#991b1b');
  px(ctx, cx + 33, cy + 12, 7, 20, '#991b1b');
  // Gold feet
  px(ctx, cx + 3, cy + 34, 4, 3, '#f59e0b');
  px(ctx, cx + 33, cy + 34, 4, 3, '#f59e0b');

  // Studio Camera on Tripod (facing chair)
  const camX = 39 * T + 6;
  const camY = 8 * T + 4;
  px(ctx, camX + 6, camY + 14, 2, 10, '#64748b');
  px(ctx, camX + 2, camY + 22, 4, 2, '#94a3b8');
  px(ctx, camX + 8, camY + 22, 4, 2, '#94a3b8');
  px(ctx, camX + 1, camY + 4, 14, 10, '#1e293b');
  px(ctx, camX - 3, camY + 6, 4, 6, '#334155'); // lens pointing left
  px(ctx, camX + 3, camY + 6, 8, 6, '#0f172a');
}

function drawHallwayFurniture(ctx, T) {
  // Lounge bench on east hallway
  const bx = 29 * T;
  const by = 13 * T + 2;
  px(ctx, bx + 2, by + 12, 34, 3, 'rgba(0,0,0,0.28)');
  px(ctx, bx, by, 36, 12, '#473429');
  px(ctx, bx + 2, by + 2, 32, 8, '#a3374d');
  px(ctx, bx + 2, by + 2, 32, 2, '#c44962');
}

function drawBedroomFurniture(ctx, T) {
  const bedColors = [
    { duvet: '#0d9488', light: '#2dd4bf', dark: '#115e59' },
    { duvet: '#e11d48', light: '#fb7185', dark: '#9f1239' },
    { duvet: '#d97706', light: '#fbbf24', dark: '#92400e' },
    { duvet: '#7c3aed', light: '#a78bfa', dark: '#5b21b6' }
  ];
  const bedCols = [3.5, 8.5, 13.5, 18.0];

  bedCols.forEach((col, i) => {
    const bx = Math.round(col * T);
    const by = 18 * T + 10;
    const pal = bedColors[i];
    // Bed shadow
    px(ctx, bx + 2, by + 44, 32, 5, 'rgba(0,0,0,0.28)');
    // Wooden headboard & frame
    px(ctx, bx, by, 34, 46, '#4a3222');
    px(ctx, bx + 2, by + 2, 30, 8, '#6e4a32');
    // Mattress & white sheet
    px(ctx, bx + 2, by + 10, 30, 34, '#e2e8f0');
    // Pillow
    px(ctx, bx + 5, by + 11, 24, 9, '#f8fafc');
    px(ctx, bx + 6, by + 18, 22, 2, '#cbd5e1');
    // Duvet
    px(ctx, bx + 2, by + 22, 30, 22, pal.duvet);
    px(ctx, bx + 2, by + 22, 30, 4, pal.light);
    px(ctx, bx + 2, by + 40, 30, 4, pal.dark);

    // Nightstand with warm pixel lamp between beds
    if (i < 3) {
      const nx = bx + 38;
      const ny = by + 4;
      px(ctx, nx, ny, 14, 14, '#4a3222');
      px(ctx, nx + 2, ny + 2, 10, 10, '#6e4a32');
      // Lamp
      px(ctx, nx + 5, ny + 3, 4, 4, '#fef08a');
      px(ctx, nx + 4, ny + 1, 6, 4, '#f59e0b');
    }
  });
}

function drawGardenFurniture(ctx, T) {
  // Two poolside lounge chairs
  const loungers = [
    { x: 24 * T + 10, y: 19 * T + 14 },
    { x: 24 * T + 10, y: 22 * T + 14 }
  ];
  loungers.forEach((l) => {
    px(ctx, l.x + 2, l.y + 16, 36, 4, 'rgba(0,0,0,0.26)');
    px(ctx, l.x, l.y, 38, 16, '#e2e8f0');
    px(ctx, l.x + 2, l.y + 2, 10, 12, '#38bdf8'); // headrest
    px(ctx, l.x + 13, l.y + 2, 23, 12, '#0ea5e9');
    // Stripes
    px(ctx, l.x + 17, l.y + 2, 3, 12, '#f8fafc');
    px(ctx, l.x + 25, l.y + 2, 3, 12, '#f8fafc');
    px(ctx, l.x + 33, l.y + 2, 3, 12, '#f8fafc');
  });

  // Patio Umbrella (top right of garden)
  const ux = 39 * T + 2;
  const uy = 18 * T + 14;
  px(ctx, ux + 4, uy + 18, 24, 8, 'rgba(0,0,0,0.22)');
  px(ctx, ux + 14, uy + 12, 3, 14, '#cbd5e1');
  px(ctx, ux + 2, uy + 2, 26, 14, '#e11d48');
  px(ctx, ux + 6, uy, 18, 18, '#f43f5e');
  px(ctx, ux + 11, uy, 8, 18, '#fff1f2');
  px(ctx, ux + 14, uy + 8, 2, 2, '#9f1239');

  // Bushes along garden perimeter
  const bushes = [
    [22.5, 25.4], [25.5, 25.6], [38.5, 25.6], [41.0, 25.4], [41.0, 17.0]
  ];
  bushes.forEach(([c, r]) => {
    const bx = Math.round(c * T);
    const by = Math.round(r * T);
    px(ctx, bx, by + 2, 18, 12, '#14532d');
    px(ctx, bx + 2, by, 14, 10, '#15803d');
    px(ctx, bx + 4, by + 2, 8, 5, '#22c55e');
    px(ctx, bx + 11, by + 4, 2, 2, '#fb7185');
  });
}

/**
 * Animated shimmering pixel pool water (3 frames).
 */
export function createPoolFrames() {
  const poolW = 9 * TILE_SIZE;
  const poolH = 5 * TILE_SIZE;
  return [0, 1, 2].map((frame) =>
    createPixelTexture(poolW, poolH, (ctx) => {
      px(ctx, 0, 0, poolW, poolH, '#0891b2');
      px(ctx, 0, 0, poolW, 6, '#0e7490'); // deep edge shadow
      px(ctx, 0, 0, 5, poolH, '#0e7490');
      // Subtle pool tile grid
      for (let y = 8; y < poolH; y += 12) {
        px(ctx, 5, y, poolW - 5, 1, '#06b6d4');
      }
      // Shimmering pixel ripples shifted per frame
      const shift = frame * 7;
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 5; col++) {
          const rx = ((col * 28 + row * 11 + shift) % (poolW - 18)) + 6;
          const ry = row * 18 + 10 + ((col + frame) % 2) * 2;
          px(ctx, rx, ry, 10, 2, '#22d3ee');
          px(ctx, rx + 2, ry, 5, 1, '#a5f3fc');
        }
      }
    })
  );
}
