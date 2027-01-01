import { createPixelTexture, px } from './PixelArt.js';

export const STAGE_W = 960;
export const STAGE_H = 540;
// Native 320x180 pixel art scaled 3x nearest-neighbour -> 960x540
const NAT_W = 320;
const NAT_H = 180;

/**
 * Stage character anchor positions (in 960x540 coordinates) for each room's 3/4 CCTV camera.
 * Characters are displayed at ~256px height so they stand prominently on the floor/furniture.
 */
export const ROOM_STAGE_SLOTS = {
  living_room: [
    { x: 250, y: 455, facing: 1 },
    { x: 430, y: 468, facing: -1 },
    { x: 615, y: 455, facing: -1 },
    { x: 760, y: 472, facing: -1 },
    { x: 155, y: 476, facing: 1 },
    { x: 520, y: 482, facing: 1 }
  ],
  kitchen: [
    { x: 270, y: 452, facing: 1 },
    { x: 480, y: 465, facing: -1 },
    { x: 685, y: 456, facing: -1 },
    { x: 165, y: 472, facing: 1 },
    { x: 585, y: 478, facing: -1 },
    { x: 375, y: 480, facing: 1 }
  ],
  diary_room: [
    { x: 480, y: 448, facing: 1 }, // Centered right on the iconic red velvet armchair!
    { x: 310, y: 470, facing: 1 },
    { x: 650, y: 470, facing: -1 }
  ],
  hallway: [
    { x: 210, y: 464, facing: 1 },
    { x: 390, y: 468, facing: 1 },
    { x: 570, y: 464, facing: -1 },
    { x: 745, y: 468, facing: -1 },
    { x: 300, y: 478, facing: 1 },
    { x: 655, y: 478, facing: -1 }
  ],
  bedroom: [
    { x: 235, y: 455, facing: 1 },
    { x: 425, y: 464, facing: 1 },
    { x: 610, y: 455, facing: -1 },
    { x: 770, y: 466, facing: -1 },
    { x: 330, y: 478, facing: 1 },
    { x: 520, y: 478, facing: -1 }
  ],
  garden: [
    { x: 225, y: 456, facing: 1 },
    { x: 410, y: 468, facing: 1 },
    { x: 605, y: 462, facing: -1 },
    { x: 760, y: 458, facing: -1 },
    { x: 315, y: 480, facing: 1 },
    { x: 515, y: 480, facing: -1 }
  ]
};

export function createRoomStageBackdrops() {
  return {
    living_room: createPixelTexture(NAT_W, NAT_H, drawLivingBackdrop),
    kitchen: createPixelTexture(NAT_W, NAT_H, drawKitchenBackdrop),
    diary_room: createPixelTexture(NAT_W, NAT_H, drawDiaryBackdrop),
    hallway: createPixelTexture(NAT_W, NAT_H, drawHallwayBackdrop),
    bedroom: createPixelTexture(NAT_W, NAT_H, drawBedroomBackdrop),
    garden: createPixelTexture(NAT_W, NAT_H, drawGardenBackdrop)
  };
}

function drawCeilingStudioLights(ctx) {
  px(ctx, 0, 0, NAT_W, 12, '#111522');
  for (let x = 36; x < NAT_W; x += 80) {
    px(ctx, x, 8, 22, 4, '#2d3748');
    px(ctx, x + 3, 11, 16, 2, '#fef08a');
  }
}

function drawLivingBackdrop(ctx) {
  // Wallpapered back wall
  px(ctx, 0, 0, NAT_W, 114, '#3d334a');
  for (let x = 0; x < NAT_W; x += 10) {
    px(ctx, x, 12, 3, 102, '#473c57');
  }
  // Wainscoting trim
  px(ctx, 0, 96, NAT_W, 18, '#2b2336');
  px(ctx, 0, 95, NAT_W, 2, '#625275');
  drawCeilingStudioLights(ctx);

  // Wall-mounted Wide TV
  px(ctx, 110, 26, 100, 44, '#0f172a');
  px(ctx, 113, 29, 94, 36, '#1e3a5f');
  px(ctx, 116, 32, 88, 30, '#2563eb');
  px(ctx, 120, 35, 32, 6, '#60a5fa');
  px(ctx, 200, 66, 4, 2, '#ef4444');

  // Framed wall art left & right
  px(ctx, 26, 30, 34, 28, '#d4a359');
  px(ctx, 29, 33, 28, 22, '#1e293b');
  px(ctx, 33, 39, 12, 10, '#f43f5e');
  px(ctx, 43, 36, 10, 14, '#fbbf24');

  px(ctx, 260, 30, 34, 28, '#d4a359');
  px(ctx, 263, 33, 28, 22, '#1e293b');
  px(ctx, 268, 38, 18, 12, '#38bdf8');

  // Warm oak plank floor
  px(ctx, 0, 114, NAT_W, 66, '#6e4c36');
  for (let y = 114; y < NAT_H; y += 8) {
    px(ctx, 0, y, NAT_W, 1, '#543826');
    for (let x = ((y * 7) % 32); x < NAT_W; x += 36) {
      px(ctx, x, y, 1, 8, '#543826');
    }
  }

  // Large Crimson & Gold Rug
  px(ctx, 40, 128, 240, 44, '#5c1f2e');
  px(ctx, 44, 131, 232, 38, '#8a2b3f');
  px(ctx, 48, 134, 224, 32, '#a3374d');
  for (let gx = 58; gx < 262; gx += 24) {
    px(ctx, gx, 137, 8, 2, '#d4a359');
    px(ctx, gx, 161, 8, 2, '#d4a359');
  }

  // Plush Navy Sofa (back center-left)
  px(ctx, 52, 82, 136, 44, '#182f4d');
  px(ctx, 56, 86, 128, 20, '#2b5282');
  px(ctx, 60, 102, 40, 18, '#3b6ea5');
  px(ctx, 102, 102, 40, 18, '#3b6ea5');
  px(ctx, 144, 102, 36, 18, '#3b6ea5');
  px(ctx, 66, 94, 14, 10, '#f59e0b'); // throw pillow
  px(ctx, 160, 94, 14, 10, '#ec4899');

  // Potted Plant on right
  px(ctx, 272, 92, 18, 22, '#a85532');
  px(ctx, 270, 90, 22, 4, '#c96a42');
  px(ctx, 266, 66, 30, 24, '#166534');
  px(ctx, 270, 60, 22, 22, '#22c55e');
  px(ctx, 275, 64, 10, 8, '#4ade80');
}

function drawKitchenBackdrop(ctx) {
  // Tiled kitchen backsplash wall
  px(ctx, 0, 0, NAT_W, 114, '#8fa3b3');
  for (let y = 12; y < 114; y += 8) {
    for (let x = 0; x < NAT_W; x += 12) {
      px(ctx, x + 1, y + 1, 10, 6, (x + y) % 20 === 0 ? '#a8bac7' : '#9ab0bf');
    }
  }
  drawCeilingStudioLights(ctx);

  // Upper wooden cabinets
  px(ctx, 16, 20, 90, 30, '#334155');
  px(ctx, 19, 23, 40, 24, '#475569');
  px(ctx, 63, 23, 40, 24, '#475569');
  px(ctx, 55, 34, 2, 6, '#cbd5e1');
  px(ctx, 67, 34, 2, 6, '#cbd5e1');

  // Range hood over stove
  px(ctx, 126, 12, 64, 26, '#475569');
  px(ctx, 120, 36, 76, 8, '#94a3b8');

  // Stainless Steel Fridge on right
  px(ctx, 250, 26, 52, 88, '#64748b');
  px(ctx, 254, 30, 44, 34, '#cbd5e1');
  px(ctx, 254, 68, 44, 42, '#94a3b8');
  px(ctx, 258, 40, 3, 16, '#334155');
  px(ctx, 258, 76, 3, 24, '#334155');
  px(ctx, 280, 42, 5, 5, '#f43f5e');
  px(ctx, 287, 46, 5, 4, '#facc15');

  // Marble Counters + Stove
  px(ctx, 12, 78, 232, 36, '#334155');
  px(ctx, 12, 78, 232, 8, '#f1f5f9');
  // Stove
  px(ctx, 126, 78, 64, 36, '#1e293b');
  px(ctx, 134, 76, 18, 4, '#ef4444'); // glowing burner
  px(ctx, 136, 90, 44, 18, '#0f172a');
  px(ctx, 140, 93, 36, 12, '#38bdf8');

  // Checkered Kitchen Floor
  for (let y = 114; y < NAT_H; y += 11) {
    for (let x = 0; x < NAT_W; x += 16) {
      const light = ((Math.floor(x / 16) + Math.floor((y - 114) / 11)) % 2) === 0;
      px(ctx, x, y, 16, 11, light ? '#d6d1c7' : '#374151');
    }
  }
}

function drawDiaryBackdrop(ctx) {
  // Acoustic diamond-tufted dark violet soundproof walls
  px(ctx, 0, 0, NAT_W, 116, '#231433');
  for (let x = 8; x < NAT_W - 8; x += 22) {
    px(ctx, x, 16, 16, 94, '#311c47');
    px(ctx, x + 2, 18, 12, 90, '#3e2359');
    for (let y = 26; y < 100; y += 18) {
      px(ctx, x + 7, y, 2, 2, '#f43f5e');
    }
  }
  drawCeilingStudioLights(ctx);

  // Glowing Neon "DIARY ROOM · ON AIR" sign
  px(ctx, 112, 20, 96, 16, '#0f0a18');
  px(ctx, 114, 22, 92, 12, '#7f1d1d');
  px(ctx, 116, 24, 88, 8, '#ef4444');
  px(ctx, 122, 27, 76, 2, '#fecaca');

  // Dark studio carpet with pink/red spotlight halo
  px(ctx, 0, 116, NAT_W, 64, '#1b1526');
  for (let y = 118; y < 176; y += 2) {
    for (let x = 80; x < 240; x += 2) {
      const d = Math.hypot((x - 160) / 1.8, y - 144);
      if (d < 42) px(ctx, x, y, 2, 2, d < 24 ? '#3d1930' : '#2b1630');
    }
  }

  // Iconic Oversized Red Velvet Big Brother Armchair (center!)
  const cx = 112;
  const cy = 54;
  px(ctx, cx + 6, cy + 72, 84, 8, 'rgba(0,0,0,0.45)');
  px(ctx, cx + 8, cy, 80, 56, '#7f1d1d');
  px(ctx, cx + 12, cy + 4, 72, 48, '#b91c1c');
  px(ctx, cx + 16, cy + 8, 64, 40, '#dc2626');
  // Gold diamond tuft buttons
  for (let bx = cx + 26; bx <= cx + 70; bx += 14) {
    px(ctx, bx, cy + 16, 3, 3, '#fbbf24');
    px(ctx, bx, cy + 32, 3, 3, '#fbbf24');
  }
  // Curved velvet armrests & plush seat
  px(ctx, cx, cy + 34, 16, 40, '#991b1b');
  px(ctx, cx + 80, cy + 34, 16, 40, '#991b1b');
  px(ctx, cx + 14, cy + 48, 68, 24, '#ef4444');
  px(ctx, cx + 14, cy + 48, 68, 4, '#f87171');
  // Gold claw feet
  px(ctx, cx + 6, cy + 72, 8, 5, '#f59e0b');
  px(ctx, cx + 82, cy + 72, 8, 5, '#f59e0b');
}

function drawHallwayBackdrop(ctx) {
  // Sleek dark studio hallway wall
  px(ctx, 0, 0, NAT_W, 114, '#2a3042');
  px(ctx, 0, 96, NAT_W, 18, '#1e2433');
  px(ctx, 0, 95, NAT_W, 2, '#d4a359');
  drawCeilingStudioLights(ctx);

  // 6 Gold-Framed Housemate Portrait Plaques along the wall
  for (let i = 0; i < 6; i++) {
    const fx = 28 + i * 46;
    px(ctx, fx, 36, 32, 38, '#d4a359');
    px(ctx, fx + 3, 39, 26, 32, '#161b2b');
    px(ctx, fx + 6, 42, 20, 26, '#26304a');
    // Small spotlight above each frame
    px(ctx, fx + 12, 28, 8, 3, '#fef08a');
  }

  // Dark slate floor + Crimson/Gold Runner Carpet
  px(ctx, 0, 114, NAT_W, 66, '#353b4d');
  px(ctx, 0, 128, NAT_W, 38, '#5c1d2e');
  px(ctx, 0, 132, NAT_W, 30, '#7d263d');
  px(ctx, 0, 134, NAT_W, 2, '#d4a359');
  px(ctx, 0, 158, NAT_W, 2, '#d4a359');
}

function drawBedroomBackdrop(ctx) {
  // Soft cozy dusk-violet bedroom wall
  px(ctx, 0, 0, NAT_W, 114, '#36324d');
  drawCeilingStudioLights(ctx);

  // Bedroom window showing sky & moon/clouds
  px(ctx, 126, 22, 68, 42, '#1e293b');
  px(ctx, 130, 26, 60, 34, '#38bdf8');
  px(ctx, 130, 44, 60, 16, '#7dd3fc');
  px(ctx, 159, 26, 2, 34, '#1e293b');
  px(ctx, 130, 42, 60, 2, '#1e293b');

  // Birch wood floor
  px(ctx, 0, 114, NAT_W, 66, '#504b63');
  for (let y = 114; y < NAT_H; y += 8) {
    px(ctx, 0, y, NAT_W, 1, '#3e3a4f');
  }

  // 4 Cozy Beds lined up along the back wall
  const duvets = ['#0d9488', '#e11d48', '#d97706', '#7c3aed'];
  duvets.forEach((col, i) => {
    const bx = 18 + i * 74;
    px(ctx, bx, 76, 60, 48, '#4a3222');
    px(ctx, bx + 3, 79, 54, 14, '#6e4a32'); // headboard
    px(ctx, bx + 4, 90, 52, 10, '#f8fafc'); // pillow
    px(ctx, bx + 3, 99, 54, 24, col); // duvet
    px(ctx, bx + 3, 99, 54, 4, '#ffffff44');
    // Warm nightstand lamp
    if (i < 3) {
      px(ctx, bx + 63, 94, 8, 20, '#4a3222');
      px(ctx, bx + 64, 86, 6, 8, '#f59e0b');
      px(ctx, bx + 65, 88, 4, 4, '#fef08a');
    }
  });
}

function drawGardenBackdrop(ctx) {
  // Bright outdoor sky + fluffy pixel clouds
  px(ctx, 0, 0, NAT_W, 64, '#38bdf8');
  px(ctx, 0, 40, NAT_W, 24, '#7dd3fc');
  // Clouds
  px(ctx, 36, 16, 44, 10, '#f8fafc');
  px(ctx, 46, 11, 24, 6, '#ffffff');
  px(ctx, 210, 20, 54, 10, '#f8fafc');
  px(ctx, 224, 14, 28, 7, '#ffffff');

  // Wooden privacy fence with party string lights
  px(ctx, 0, 58, NAT_W, 44, '#6b472e');
  for (let x = 0; x < NAT_W; x += 10) {
    px(ctx, x, 58, 1, 44, '#4d321f');
  }
  // String lights
  for (let x = 14; x < NAT_W; x += 24) {
    px(ctx, x, 64, 4, 4, '#fef08a');
    px(ctx, x + 1, 65, 2, 2, '#ffffff');
  }

  // Lush grass strip + Stone patio deck
  px(ctx, 0, 100, NAT_W, 20, '#3b7a47');
  px(ctx, 0, 118, NAT_W, 62, '#928d85');
  for (let x = 0; x < NAT_W; x += 24) {
    px(ctx, x, 118, 1, 62, '#78736b');
  }
  px(ctx, 0, 144, NAT_W, 1, '#78736b');

  // Sparkling Swimming Pool in center-right midground
  px(ctx, 94, 122, 166, 38, '#e2e8f0');
  px(ctx, 98, 125, 158, 32, '#0891b2');
  px(ctx, 104, 130, 40, 2, '#67e8f9');
  px(ctx, 170, 138, 52, 2, '#67e8f9');
  px(ctx, 124, 148, 34, 2, '#a5f3fc');

  // Striped Lounger on left + Patio Umbrella on right
  px(ctx, 18, 120, 62, 18, '#e2e8f0');
  px(ctx, 22, 122, 54, 14, '#0ea5e9');
  px(ctx, 34, 122, 6, 14, '#f8fafc');
  px(ctx, 52, 122, 6, 14, '#f8fafc');

  px(ctx, 282, 82, 4, 48, '#cbd5e1');
  px(ctx, 256, 68, 56, 18, '#e11d48');
  px(ctx, 268, 68, 16, 18, '#fff1f2');
}
