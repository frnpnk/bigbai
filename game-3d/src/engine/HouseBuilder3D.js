import * as THREE from 'three';
import { ROOMS, ROOM_LIST, MAP_COLS, MAP_ROWS, MAP_ORIGIN_COLS, MAP_ORIGIN_ROWS } from '../data/rooms.js';
import { buildGamesRoom } from './GamesRoom3D.js';
import { makeToonMaterial } from './PixelShaderPipeline.js';

export const TILE_WORLD = 0.78;
export const WALL_HEIGHT = 2.65;
export const LOW_WALL_HEIGHT = 0.36;
export const WALL_THICK = 0.24;

/**
 * Convert tile coordinates (col, row) from rooms.js into centered 3D world (x, z).
 */
export function tileTo3D(col, row) {
  return {
    x: (col - MAP_ORIGIN_COLS / 2) * TILE_WORLD,
    z: (row - MAP_ORIGIN_ROWS / 2) * TILE_WORLD
  };
}

/**
 * Convert 2D pixel world coords (from rooms.js tileToWorld) to 3D (x, z).
 */
export function world2DTo3D(wx, wy) {
  return tileTo3D(wx / 16, wy / 16);
}

export function addBox(parent, w, h, d, color, x, y, z, opts = {}) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = makeToonMaterial(color, opts);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rx) mesh.rotation.x = opts.rx;
  mesh.castShadow = opts.castShadow ?? true;
  mesh.receiveShadow = opts.receiveShadow ?? true;
  parent.add(mesh);
  return mesh;
}

export function addCyl(parent, rt, rb, h, segs, color, x, y, z, opts = {}) {
  const geo = new THREE.CylinderGeometry(rt, rb, h, segs);
  const mat = makeToonMaterial(color, opts);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = opts.castShadow ?? true;
  mesh.receiveShadow = opts.receiveShadow ?? true;
  parent.add(mesh);
  return mesh;
}

/**
 * Build the complete 7-room 3D Big Brother House from low-poly toon geometry.
 * Camera views from (+X, +Y, +Z) South-East, so North (-Z) and West (-X) walls
 * are full height while South (+Z) and East (+X) walls are low cutaway curbs.
 */
export function buildHouse3D(housemates) {
  const root = new THREE.Group();
  root.name = 'BigBrotherHouse3D';

  const dynamicHandles = {
    poolWater: null,
    diaryLed: null,
    diarySpot: null,
    lampLights: [],
    portraitFrames: new Map(),
    walls: [],
    wallAttachments: []
  };

  // Studio dark base plinth under the entire house
  const fullW = (MAP_COLS + 4) * TILE_WORLD;
  const fullD = (MAP_ROWS + 4) * TILE_WORLD;
  addBox(root, fullW, 0.5, fullD, '#191d2b', (MAP_COLS - MAP_ORIGIN_COLS) * TILE_WORLD / 2, -0.32, 0, { castShadow: false, receiveShadow: true });

  // Outer foundation slab
  addBox(root, (MAP_ORIGIN_COLS - 1) * TILE_WORLD, 0.16, (MAP_ROWS - 1) * TILE_WORLD, '#272c3f', 0, -0.08, 0, { castShadow: false, receiveShadow: true });
  const annex = tileTo3D(51.25, 14.5);
  addBox(root, 16.5 * TILE_WORLD, 0.16, 16 * TILE_WORLD, '#272c3f', annex.x, -0.08, annex.z, { castShadow: false, receiveShadow: true });

  // Room floors
  const floorColors = {
    living_room: '#b88456',
    kitchen: '#c7d3cc',
    diary_room: '#5c263d',
    hallway: '#47435c',
    bedroom: '#857aa8',
    garden: '#57a85d',
    games_room: '#a98262'
  };

  for (const room of ROOM_LIST) {
    const b = room.bounds;
    const center = tileTo3D(b.x + b.w / 2, b.y + b.h / 2);
    const w = b.w * TILE_WORLD;
    const d = b.h * TILE_WORLD;
    addBox(root, w - 0.04, 0.08, d - 0.04, floorColors[room.id] || '#666', center.x, 0.04, center.z, {
      castShadow: false,
      receiveShadow: true
    });
  }

  // Kitchen subtle checkered accent tiles
  {
    const kb = ROOMS.kitchen.bounds;
    for (let c = kb.x; c < kb.x + kb.w; c += 2) {
      for (let r = kb.y; r < kb.y + kb.h; r += 2) {
        if (((c + r) / 2) % 2 === 0) {
          const p = tileTo3D(c + 1, r + 1);
          addBox(root, TILE_WORLD * 1.96, 0.015, TILE_WORLD * 1.96, '#9cb5ab', p.x, 0.085, p.z, {
            castShadow: false,
            receiveShadow: true
          });
        }
      }
    }
  }

  // Helper to place a wall segment along X (horizontal) or Z (vertical)
  function registerWall(mesh, axis, coord, start, end, height) {
    dynamicHandles.walls.push({ mesh, axis, coord, start, end, baseHeight: height, height });
  }
  function wallX(colStart, colEnd, row, height, color) {
    const len = (colEnd - colStart) * TILE_WORLD;
    if (len <= 0.05) return;
    const p = tileTo3D((colStart + colEnd) / 2, row);
    const m = addBox(root, len, height, WALL_THICK, color, p.x, height / 2 + 0.08, p.z);
    registerWall(m, 'x', row, colStart, colEnd, height);
  }
  function wallZ(col, rowStart, rowEnd, height, color) {
    const len = (rowEnd - rowStart) * TILE_WORLD;
    if (len <= 0.05) return;
    const p = tileTo3D(col, (rowStart + rowEnd) / 2);
    const m = addBox(root, WALL_THICK, height, len, color, p.x, height / 2 + 0.08, p.z);
    registerWall(m, 'z', col, rowStart, rowEnd, height);
  }

  // Full-height North (-Z) perimeter wall (Living, Kitchen, Diary)
  wallX(1, 16, 1, WALL_HEIGHT, '#dfd2be');
  wallX(16, 30, 1, WALL_HEIGHT, '#d4e2dc');
  wallX(30, 43, 1, WALL_HEIGHT, '#8b2944');

  // Full-height West (-X) perimeter wall (Living, Hallway, Bedroom)
  wallZ(1, 1, 12, WALL_HEIGHT, '#d5c6b0');
  wallZ(1, 12, 16, WALL_HEIGHT, '#585272');
  wallZ(1, 16, 27, WALL_HEIGHT, '#887fb0');

  // Interior vertical dividers (full height for north row, medium-low for south row so rooms stay visible)
  wallZ(16, 1, 12, WALL_HEIGHT * 0.92, '#cfc8be'); // Living | Kitchen
  wallZ(30, 1, 12, WALL_HEIGHT * 0.96, '#7a253d'); // Kitchen | Diary
  wallZ(22, 16, 27, WALL_HEIGHT * 0.72, '#5c6678'); // Bedroom | Garden (medium wall with garden view)

  // Cutaway South (+Z) and East (+X) outer perimeter curbs
  wallX(1, 22, 27, LOW_WALL_HEIGHT, '#4e546d');
  wallX(22, 43, 27, LOW_WALL_HEIGHT + 0.14, '#5e8c58'); // Garden hedge curb
  wallZ(43, 1, 7, LOW_WALL_HEIGHT, '#4e546d');
  // Shared wall and normal doorway from the east end of the Hallway into the Games Room.
  {
    const sharedStart = dynamicHandles.walls.length;
    wallZ(43, 7, 12.7, LOW_WALL_HEIGHT, '#568b91');
    wallZ(43, 15.3, 16, LOW_WALL_HEIGHT, '#568b91');
    wallZ(43, 16, 22, LOW_WALL_HEIGHT, '#568b91');
    for (const w of dynamicHandles.walls.slice(sharedStart)) w.cutaway = 'gamesShared';
  }
  wallZ(43, 22, 27, LOW_WALL_HEIGHT + 0.14, '#5e8c58');

  // Hallway North wall (row 12) with doorway gaps at Living (col 8), Kitchen (col 23), Diary (col 36)
  // Kept at mid-low cutaway height (1.25m) so top rooms remain completely visible from SE camera,
  // while still holding the Hallway Eviction Portrait Gallery!
  const hallNorthH = 1.35;
  wallX(1, 6.6, 12, hallNorthH, '#5b5678');
  wallX(9.4, 21.6, 12, hallNorthH, '#5b5678');
  wallX(24.4, 34.6, 12, hallNorthH, '#5b5678');
  wallX(37.4, 43, 12, hallNorthH, '#5b5678');

  // Hallway South wall (row 16) cutaway curb with doorway gaps at Bedroom (col 11) and Garden (col 32)
  wallX(1, 9.6, 16, LOW_WALL_HEIGHT, '#585470');
  wallX(12.4, 30.6, 16, LOW_WALL_HEIGHT, '#585470');
  wallX(33.4, 43, 16, LOW_WALL_HEIGHT, '#585470');

  // =========================================================================
  // 1. LIVING ROOM FURNITURE (cols 1..15, rows 1..11)
  // =========================================================================
  {
    const g = new THREE.Group();
    root.add(g);

    // Woven rug
    const rug = tileTo3D(7.8, 7.6);
    addBox(g, 5.2, 0.03, 3.6, '#c8644e', rug.x, 0.095, rug.z, { castShadow: false });
    addBox(g, 4.5, 0.035, 2.9, '#e7a96f', rug.x, 0.098, rug.z, { castShadow: false });

    // Main double sofa at sofa_left (4.5, 6.2) & sofa_right (6.5, 6.2)
    const sf = tileTo3D(5.5, 5.6);
    addBox(g, 3.0, 0.44, 1.15, '#3b5998', sf.x, 0.30, sf.z);       // Base/seat (top at y=0.52)
    addBox(g, 3.0, 0.62, 0.28, '#2d4578', sf.x, 0.72, sf.z - 0.44); // Backrest
    addBox(g, 0.28, 0.56, 1.15, '#2d4578', sf.x - 1.42, 0.56, sf.z); // Left arm
    addBox(g, 0.28, 0.56, 1.15, '#2d4578', sf.x + 1.42, 0.56, sf.z); // Right arm
    // Accent throw pillows
    addBox(g, 0.42, 0.34, 0.16, '#f4b942', sf.x - 0.95, 0.68, sf.z - 0.22, { ry: 0.2 });
    addBox(g, 0.42, 0.34, 0.16, '#e06c75', sf.x + 0.95, 0.68, sf.z - 0.22, { ry: -0.2 });

    // Side armchair at sofa_side (11.2, 7.4)
    const ac = tileTo3D(11.6, 7.4);
    addBox(g, 1.15, 0.44, 1.15, '#d97742', ac.x, 0.30, ac.z);
    addBox(g, 0.26, 0.62, 1.15, '#b85c2b', ac.x + 0.45, 0.72, ac.z);
    addBox(g, 1.15, 0.52, 0.22, '#b85c2b', ac.x, 0.52, ac.z - 0.46);
    addBox(g, 1.15, 0.52, 0.22, '#b85c2b', ac.x, 0.52, ac.z + 0.46);

    // Coffee table
    const ct = tileTo3D(5.8, 7.2);
    addBox(g, 1.75, 0.10, 0.95, '#6e472b', ct.x, 0.48, ct.z);
    addBox(g, 0.10, 0.40, 0.10, '#4a2e1a', ct.x - 0.72, 0.24, ct.z - 0.36);
    addBox(g, 0.10, 0.40, 0.10, '#4a2e1a', ct.x + 0.72, 0.24, ct.z - 0.36);
    addBox(g, 0.10, 0.40, 0.10, '#4a2e1a', ct.x - 0.72, 0.24, ct.z + 0.36);
    addBox(g, 0.10, 0.40, 0.10, '#4a2e1a', ct.x + 0.72, 0.24, ct.z + 0.36);
    // Coffee mugs on table
    addCyl(g, 0.08, 0.07, 0.14, 8, '#f5f0e6', ct.x - 0.3, 0.60, ct.z + 0.1);
    addCyl(g, 0.08, 0.07, 0.14, 8, '#e05368', ct.x + 0.35, 0.60, ct.z - 0.12);

    // TV Console & Flat-Screen TV against West wall
    const tv = tileTo3D(2.1, 7.5);
    addBox(g, 0.65, 0.52, 2.3, '#3b3330', tv.x, 0.34, tv.z);
    addBox(g, 0.12, 1.05, 1.85, '#191b22', tv.x - 0.12, 1.25, tv.z);
    addBox(g, 0.04, 0.88, 1.66, '#4ecdc4', tv.x - 0.04, 1.25, tv.z, { emissive: '#2ca8a0', emissiveIntensity: 0.45 });

    // Potted plant in corner (13.8, 3.0)
    const pl = tileTo3D(13.8, 2.8);
    addCyl(g, 0.36, 0.26, 0.52, 8, '#b55b3c', pl.x, 0.34, pl.z);
    addBox(g, 0.72, 0.72, 0.72, '#3c8d40', pl.x, 0.92, pl.z, { ry: 0.4 });
    addBox(g, 0.52, 0.58, 0.52, '#57b55b', pl.x + 0.12, 1.32, pl.z - 0.08, { ry: 0.9 });

    // Warm floor lamp in NW corner
    const fl = tileTo3D(2.5, 2.5);
    addCyl(g, 0.24, 0.28, 0.08, 8, '#3f3d47', fl.x, 0.12, fl.z);
    addCyl(g, 0.04, 0.04, 1.75, 6, '#575461', fl.x, 1.0, fl.z);
    addCyl(g, 0.22, 0.36, 0.38, 8, '#fde68a', fl.x, 1.88, fl.z, { emissive: '#f59e0b', emissiveIntensity: 0.55 });
    const lLight = new THREE.PointLight('#ffcf75', 0.8, 8, 1.6);
    lLight.position.set(fl.x, 1.8, fl.z);
    g.add(lLight);
    dynamicHandles.lampLights.push(lLight);

    // Framed wall art on North wall
    const artStart = g.children.length;
    const art = tileTo3D(8.5, 1.25);
    addBox(g, 2.1, 1.1, 0.08, '#4a3728', art.x, 1.65, art.z);
    addBox(g, 1.85, 0.85, 0.10, '#f0a65b', art.x, 1.65, art.z + 0.02);
    dynamicHandles.wallAttachments.push({ objects: g.children.slice(artStart), axis: 'x', coord: 1, along: 8.5, top: 2.2 });
  }

  // =========================================================================
  // 2. KITCHEN FURNITURE (cols 16..29, rows 1..11)
  // =========================================================================
  {
    const g = new THREE.Group();
    root.add(g);

    // North kitchen counter run
    const cnt = tileTo3D(22.0, 2.4);
    addBox(g, 7.6, 0.86, 1.05, '#e2e8f0', cnt.x, 0.51, cnt.z);
    addBox(g, 7.7, 0.08, 1.12, '#475569', cnt.x, 0.96, cnt.z); // Countertop
    // Upper cabinets
    addBox(g, 6.2, 0.78, 0.55, '#cbd5e1', cnt.x - 0.5, 2.12, cnt.z - 0.22);

    // Stove section at col ~20.5
    const st = tileTo3D(20.5, 2.4);
    addBox(g, 1.25, 0.88, 1.10, '#334155', st.x, 0.52, st.z + 0.04);
    addCyl(g, 0.18, 0.18, 0.04, 8, '#f97316', st.x - 0.28, 1.01, st.z - 0.15, { emissive: '#ea580c', emissiveIntensity: 0.65 });
    addCyl(g, 0.18, 0.18, 0.04, 8, '#1e293b', st.x + 0.28, 1.01, st.z - 0.15);
    // Cooking pot
    addCyl(g, 0.22, 0.20, 0.24, 8, '#94a3b8', st.x - 0.28, 1.15, st.z - 0.15);

    // Fridge at col ~28.2, row 3.0
    const fr = tileTo3D(28.2, 2.8);
    addBox(g, 1.15, 2.15, 1.15, '#dbeafe', fr.x, 1.15, fr.z);
    addBox(g, 1.18, 0.05, 0.08, '#94a3b8', fr.x, 1.48, fr.z + 0.56);
    addBox(g, 0.06, 0.42, 0.08, '#64748b', fr.x - 0.42, 1.80, fr.z + 0.59);
    addBox(g, 0.06, 0.52, 0.08, '#64748b', fr.x - 0.42, 1.10, fr.z + 0.59);

    // Dining Table (center between table_left 19.2 and table_right 25.5 at row 8.6)
    const dt = tileTo3D(22.3, 8.6);
    addBox(g, 3.3, 0.12, 1.65, '#8c5a35', dt.x, 0.82, dt.z);
    addBox(g, 0.14, 0.74, 0.14, '#5e3a20', dt.x - 1.4, 0.43, dt.z - 0.65);
    addBox(g, 0.14, 0.74, 0.14, '#5e3a20', dt.x + 1.4, 0.43, dt.z - 0.65);
    addBox(g, 0.14, 0.74, 0.14, '#5e3a20', dt.x - 1.4, 0.43, dt.z + 0.65);
    addBox(g, 0.14, 0.74, 0.14, '#5e3a20', dt.x + 1.4, 0.43, dt.z + 0.65);
    // Fruit bowl on dining table
    addCyl(g, 0.28, 0.16, 0.14, 8, '#f8fafc', dt.x, 0.95, dt.z);
    addBox(g, 0.16, 0.16, 0.16, '#ef4444', dt.x - 0.08, 1.05, dt.z + 0.04);
    addBox(g, 0.16, 0.16, 0.16, '#facc15', dt.x + 0.08, 1.05, dt.z - 0.04);

    // Dining chairs at table_left (19.2, 8.6) and table_right (25.5, 8.6)
    for (const side of [-1, 1]) {
      const ch = tileTo3D(side < 0 ? 19.3 : 25.4, 8.6);
      addBox(g, 0.65, 0.46, 0.65, '#475569', ch.x, 0.31, ch.z);
      addBox(g, 0.14, 0.62, 0.65, '#334155', ch.x + side * 0.28, 0.76, ch.z);
    }
  }

  // =========================================================================
  // 3. DIARY ROOM (cols 30..42, rows 1..11)
  // =========================================================================
  {
    const g = new THREE.Group();
    root.add(g);

    // Raised circular studio dais under the iconic red armchair
    const dc = tileTo3D(36.5, 5.6);
    addCyl(g, 1.85, 2.0, 0.16, 16, '#2b1320', dc.x, 0.16, dc.z, { castShadow: false });
    addCyl(g, 1.72, 1.72, 0.04, 16, '#a82341', dc.x, 0.25, dc.z, { castShadow: false });

    // Oversized Red Velvet Diary Armchair
    addBox(g, 1.55, 0.48, 1.25, '#dc2626', dc.x, 0.50, dc.z);          // Seat
    addBox(g, 1.65, 1.35, 0.34, '#b91c1c', dc.x, 1.18, dc.z - 0.52);   // Tall dramatic backrest
    addBox(g, 0.32, 0.76, 1.25, '#991b1b', dc.x - 0.74, 0.76, dc.z);   // Left arm
    addBox(g, 0.32, 0.76, 1.25, '#991b1b', dc.x + 0.74, 0.76, dc.z);   // Right arm
    addBox(g, 1.1, 0.14, 0.12, '#fbbf24', dc.x, 1.88, dc.z - 0.48, { emissive: '#d97706', emissiveIntensity: 0.3 }); // Gold crown trim

    // Glowing Big Brother Eye logo on North Diary Wall
    const eyeStart = g.children.length;
    const eye = tileTo3D(36.5, 1.28);
    addBox(g, 2.0, 1.15, 0.10, '#1f101a', eye.x, 1.75, eye.z);
    addCyl(g, 0.42, 0.42, 0.12, 12, '#ef4444', eye.x, 1.75, eye.z + 0.05, {
      rx: Math.PI / 2,
      emissive: '#ef4444',
      emissiveIntensity: 0.6
    });
    addCyl(g, 0.18, 0.18, 0.14, 10, '#111827', eye.x, 1.75, eye.z + 0.08, { rx: Math.PI / 2 });

    dynamicHandles.wallAttachments.push({ objects: g.children.slice(eyeStart), axis: 'x', coord: 1, along: 36.5, top: 2.3 });

    // Studio Confessional Camera on tripod facing the red chair
    const camP = tileTo3D(36.5, 9.4);
    addCyl(g, 0.08, 0.38, 1.25, 6, '#1f2937', camP.x, 0.70, camP.z);
    addBox(g, 0.48, 0.36, 0.65, '#374151', camP.x, 1.44, camP.z);
    addCyl(g, 0.14, 0.16, 0.35, 8, '#111827', camP.x, 1.44, camP.z - 0.42, { rx: Math.PI / 2 });
    const led = addBox(g, 0.12, 0.12, 0.12, '#ff2a4b', camP.x + 0.18, 1.66, camP.z - 0.25, {
      emissive: '#ff1e42',
      emissiveIntensity: 1.5,
      castShadow: false
    });
    dynamicHandles.diaryLed = led;

    // Dramatic Diary Room spotlight
    const spot = new THREE.SpotLight('#ffc4ad', 3.4, 18, Math.PI / 3.4, 0.4, 1.0);
    spot.position.set(dc.x, 5.2, dc.z + 1.4);
    spot.target.position.set(dc.x, 0.6, dc.z);
    g.add(spot);
    g.add(spot.target);
    dynamicHandles.diarySpot = spot;
    const diaryFill = new THREE.PointLight('#ff8fa3', 1.25, 11, 1.4);
    diaryFill.position.set(dc.x, 3.0, dc.z + 1.2);
    g.add(diaryFill);
  }

  // =========================================================================
  // 4. HALLWAY / LOUNGE (cols 1..42, rows 12..15)
  // =========================================================================
  {
    const g = new THREE.Group();
    root.add(g);

    // Purple runner carpet down the corridor
    const run = tileTo3D(22.0, 14.0);
    addBox(g, 29.0, 0.025, 1.5, '#6d4c9c', run.x, 0.092, run.z, { castShadow: false });
    addBox(g, 28.4, 0.03, 1.05, '#8662bd', run.x, 0.095, run.z, { castShadow: false });

    // 6 Housemate Portrait Frames along the hallway north wall
    const startCol = 11.2;
    housemates.forEach((h, idx) => {
      const p = tileTo3D(startCol + idx * 1.65, 12.18);
      const frameGroup = new THREE.Group();
      frameGroup.position.set(p.x, 0.92, p.z);
      addBox(frameGroup, 0.86, 0.72, 0.08, '#e2e8f0', 0, 0, 0, { castShadow: false });
      const bg = addBox(frameGroup, 0.72, 0.58, 0.10, h.accentColor || '#7aa2f7', 0, 0, 0.02, {
        emissive: h.accentColor || '#7aa2f7',
        emissiveIntensity: 0.2,
        castShadow: false
      });
      const xBar1 = addBox(frameGroup, 0.76, 0.10, 0.14, '#ef4444', 0, 0, 0.04, { castShadow: false });
      xBar1.rotation.z = Math.PI / 4;
      xBar1.visible = false;
      const xBar2 = addBox(frameGroup, 0.76, 0.10, 0.14, '#ef4444', 0, 0, 0.04, { castShadow: false });
      xBar2.rotation.z = -Math.PI / 4;
      xBar2.visible = false;

      g.add(frameGroup);
      dynamicHandles.portraitFrames.set(h.id, { bg, xBar1, xBar2 });
      dynamicHandles.wallAttachments.push({ objects: [frameGroup], axis: 'x', coord: 12, along: startCol + idx * 1.65, top: 1.2 });
    });

    // Hallway velvet bench at hall_bench (30.0, 14.1)
    const hb = tileTo3D(30.0, 13.3);
    addBox(g, 2.0, 0.44, 0.72, '#9f4f85', hb.x, 0.30, hb.z);
    addBox(g, 1.9, 0.10, 0.65, '#3b2436', hb.x, 0.12, hb.z);
  }

  // =========================================================================
  // 5. BEDROOM (cols 1..21, rows 16..26)
  // =========================================================================
  {
    const g = new THREE.Group();
    root.add(g);

    const bedDefs = [
      { col: 4.5, duvet: '#e06c75' },
      { col: 9.5, duvet: '#61afef' },
      { col: 14.5, duvet: '#98c379' },
      { col: 19.0, duvet: '#c678dd' }
    ];

    for (const bd of bedDefs) {
      const bp = tileTo3D(bd.col, 20.5);
      // Bed frame + mattress
      addBox(g, 1.55, 0.36, 2.45, '#5e4332', bp.x, 0.26, bp.z);
      addBox(g, 1.42, 0.22, 2.30, '#f1f5f9', bp.x, 0.50, bp.z);
      // Colorful duvet covering bottom 2/3
      addBox(g, 1.46, 0.24, 1.55, bd.duvet, bp.x, 0.53, bp.z + 0.36);
      // Pillow at head
      addBox(g, 1.05, 0.18, 0.48, '#ffffff', bp.x, 0.64, bp.z - 0.78);
      // Headboard
      addBox(g, 1.62, 0.95, 0.16, '#4a3325', bp.x, 0.58, bp.z - 1.22);

      // Nightstand + glowing lamp beside alternate beds
      if (bd.col === 4.5 || bd.col === 14.5) {
        addBox(g, 0.62, 0.55, 0.62, '#4a3325', bp.x - 1.15, 0.35, bp.z - 0.85);
        addCyl(g, 0.16, 0.24, 0.28, 8, '#fde68a', bp.x - 1.15, 0.78, bp.z - 0.85, {
          emissive: '#f59e0b',
          emissiveIntensity: 0.55
        });
        const bl = new THREE.PointLight('#ffd584', 0.65, 7, 1.6);
        bl.position.set(bp.x - 1.15, 1.1, bp.z - 0.85);
        g.add(bl);
        dynamicHandles.lampLights.push(bl);
      }
    }

    // Bedroom wardrobe against West wall
    const wr = tileTo3D(2.0, 23.5);
    addBox(g, 0.9, 2.1, 2.1, '#5e4332', wr.x, 1.13, wr.z);
  }

  // =========================================================================
  // 6. GARDEN & POOL (cols 22..42, rows 16..26)
  // =========================================================================
  {
    const g = new THREE.Group();
    root.add(g);

    // Stone patio deck around pool
    const patio = tileTo3D(33.5, 22.0);
    addBox(g, 10.6, 0.05, 6.4, '#cbd5e1', patio.x, 0.10, patio.z, { castShadow: false });

    // Swimming Pool basin + animated water surface
    const pool = tileTo3D(33.5, 22.2);
    addBox(g, 6.2, 0.12, 3.8, '#0284c7', pool.x, 0.10, pool.z, { castShadow: false });
    // White coping border
    addBox(g, 6.5, 0.16, 0.22, '#f1f5f9', pool.x, 0.14, pool.z - 1.95);
    addBox(g, 6.5, 0.16, 0.22, '#f1f5f9', pool.x, 0.14, pool.z + 1.95);
    addBox(g, 0.22, 0.16, 4.1, '#f1f5f9', pool.x - 3.15, 0.14, pool.z);
    addBox(g, 0.22, 0.16, 4.1, '#f1f5f9', pool.x + 3.15, 0.14, pool.z);

    // Animated water mesh (subtle wave shader)
    const waterGeo = new THREE.PlaneGeometry(5.9, 3.5, 16, 10);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: new THREE.Color('#38bdf8') },
        uColorB: { value: new THREE.Color('#0ea5e9') },
        uHighlight: { value: new THREE.Color('#e0f2fe') }
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 pos = position;
          pos.y += sin(pos.x * 2.4 + uTime * 2.2) * 0.03 + cos(pos.z * 2.8 + uTime * 1.7) * 0.025;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform vec3 uHighlight;
        varying vec2 vUv;
        void main() {
          float wave = sin(vUv.x * 18.0 + uTime * 2.4) * cos(vUv.y * 12.0 - uTime * 1.8);
          vec3 col = wave > 0.55 ? uHighlight : (wave > -0.1 ? uColorA : uColorB);
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(pool.x, 0.18, pool.z);
    g.add(waterMesh);
    waterMat.userData.poolWater = true;
    dynamicHandles.poolWater = waterMat;

    // 2 Poolside Sun Loungers at lounger_1 (25.5, 20.5) and lounger_2 (25.5, 23.8)
    for (const row of [20.5, 23.8]) {
      const lp = tileTo3D(25.5, row);
      addBox(g, 1.65, 0.28, 0.78, '#f8fafc', lp.x, 0.24, lp.z);
      addBox(g, 1.50, 0.12, 0.68, '#f43f5e', lp.x, 0.40, lp.z);
      addBox(g, 0.45, 0.42, 0.68, '#e11d48', lp.x - 0.65, 0.54, lp.z, { rx: 0, ry: 0 });
    }

    // Beach Umbrella between loungers
    const umb = tileTo3D(25.5, 22.15);
    addCyl(g, 0.05, 0.05, 2.3, 6, '#e2e8f0', umb.x, 1.2, umb.z);
    addCyl(g, 0.06, 1.35, 0.45, 8, '#facc15', umb.x, 2.42, umb.z);

    // Decorative Garden Bushes / Trees
    for (const [c, r, s] of [[23.6, 17.6, 1.0], [40.8, 17.6, 1.15], [40.8, 25.4, 0.95], [23.6, 25.6, 0.9]]) {
      const bp = tileTo3D(c, r);
      addBox(g, 0.95 * s, 0.85 * s, 0.95 * s, '#2e7d32', bp.x, 0.5 * s, bp.z, { ry: 0.35 });
      addBox(g, 0.65 * s, 0.65 * s, 0.65 * s, '#4caf50', bp.x + 0.1, 0.95 * s, bp.z - 0.08, { ry: 0.8 });
    }
  }

  buildGamesRoom(root, dynamicHandles, wallX, wallZ);

  return { root, dynamicHandles };
}
