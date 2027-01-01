import * as THREE from 'three';
import { GAMES_FURNITURE } from '../data/rooms.js';
import { tileTo3D, addBox, addCyl, WALL_HEIGHT, LOW_WALL_HEIGHT } from './HouseBuilder3D.js';
import { makeToonMaterial } from './PixelShaderPipeline.js';

export function buildGamesRoom(root, handles, wallX, wallZ) {
  const g = new THREE.Group();
  g.name = 'GamesRoom';
  root.add(g);

  const firstWall = handles.walls.length;
  wallX(43, 59, 7, WALL_HEIGHT, '#568b91');
  wallX(43, 59, 22, LOW_WALL_HEIGHT, '#467881');
  wallZ(59, 7, 22, LOW_WALL_HEIGHT, '#467881');
  const rules = ['north', 'south', 'east'];
  handles.walls.slice(firstWall).forEach((w, i) => { w.cutaway = rules[i]; });

  function group(col, row, ry = 0) {
    const p = tileTo3D(col, row);
    const o = new THREE.Group();
    o.position.set(p.x, 0.08, p.z);
    o.rotation.y = ry;
    g.add(o);
    return o;
  }
  function at(id, ry = 0) {
    const f = GAMES_FURNITURE[id];
    const o = group(f.col, f.row, ry);
    o.name = 'Games_' + id;
    return o;
  }
  function B(o, w, h, d, c, x, y, z, opts = {}) {
    return addBox(o, w, h, d, c, x, y, z, opts);
  }
  function C(o, rt, rb, h, n, c, x, y, z, opts = {}) {
    return addCyl(o, rt, rb, h, n, c, x, y, z, opts);
  }
  function sphere(o, radius, c, x, y, z, sx = 1, sy = sx, sz = sx) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 8, 6), makeToonMaterial(c));
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    o.add(m);
    return m;
  }
  function attach(o, axis, coord, along, top = 2.4) {
    handles.wallAttachments.push({ objects: [o], axis, coord, along, top });
  }

  // Checkered game-room floor and an entrance threshold through the doorway.
  for (let c = 43; c < 59; c += 2) {
    for (let r = 7; r < 22; r += 2) {
      if (((c + r) / 2 | 0) % 2 === 0) {
        const w = Math.min(2, 59 - c), d = Math.min(2, 22 - r);
        const tile = group(c + w / 2, r + d / 2);
        B(tile, w * 0.78 - 0.025, 0.012, d * 0.78 - 0.025, '#967153', 0, 0.006, 0, { castShadow: false });
      }
    }
  }
  const threshold = group(43, 14);
  B(threshold, 0.65, 0.08, 2.6 * 0.78 - 0.06, '#6d4c9c', 0, -0.035, 0, { castShadow: false });

  // Pool table
  {
    const o = at('pool');
    for (const x of [-1.15, 1.15]) for (const z of [-0.55, 0.55]) {
      B(o, 0.30, 0.62, 0.30, '#5b3926', x, 0.31, z);
    }
    B(o, 3.0, 0.25, 1.7, '#8b5a37', 0, 0.70, 0);
    B(o, 2.64, 0.06, 1.34, '#168b68', 0, 0.85, 0);
    for (const z of [-0.76, 0.76]) B(o, 2.9, 0.15, 0.18, '#a66c43', 0, 0.89, z);
    for (const x of [-1.41, 1.41]) B(o, 0.18, 0.15, 1.5, '#a66c43', x, 0.89, 0);
    for (const x of [-1.25, 0, 1.25]) for (const z of [-0.61, 0.61]) {
      C(o, 0.12, 0.12, 0.025, 8, '#151923', x, 0.89, z);
    }
    const colors = ['#facc15','#3b82f6','#ef4444','#8b5cf6','#f97316','#16a34a','#dc2626','#111827','#fde047','#e2e8f0'];
    let k = 0;
    for (let row = 0; row < 4; row++) {
      for (let j = 0; j <= row; j++) {
        sphere(o, 0.075, colors[k++], 0.35 + row * 0.14, 0.955, (j - row / 2) * 0.16);
      }
    }
    sphere(o, 0.075, '#ffffff', -0.75, 0.955, 0.12);
    const cue = B(o, 1.65, 0.045, 0.045, '#e7c58e', -0.25, 0.97, 0.30, { ry: 0.18 });
    cue.name = 'PoolCue';
  }

  // Two upright arcade cabinets, facing south.
  for (const [id, color, accent] of [['arcade1','#7c3aed','#f472b6'],['arcade2','#dc4b55','#facc15']]) {
    const o = at(id);
    B(o, 1.05, 0.92, 0.78, color, 0, 0.46, -0.04);
    B(o, 1.05, 1.02, 0.48, color, 0, 1.40, -0.18);
    B(o, 1.15, 0.32, 0.76, '#202638', 0, 1.88, -0.05);
    B(o, 1.00, 0.20, 0.035, accent, 0, 1.88, 0.34, { emissive: accent, emissiveIntensity: 0.55 });
    for (const x of [-0.54, 0.54]) B(o, 0.07, 1.85, 0.76, '#252b40', x, 0.925, -0.05);
    B(o, 0.88, 0.72, 0.08, '#121827', 0, 1.34, 0.09);
    B(o, 0.74, 0.58, 0.035, '#123c59', 0, 1.34, 0.14, { emissive: '#0b3550', emissiveIntensity: 0.8 });
    const pixels = [
      [-0.23,1.48],[0,1.48],[0.23,1.48],
      [-0.23,1.36],[0,1.36],[0.23,1.36],
      [0,1.13],[-0.12,1.12],[0.12,1.12]
    ];
    pixels.forEach(([x,y],i) => B(o, 0.09, 0.07, 0.025, i > 5 ? '#ffffff' : accent, x, y, 0.165, {
      emissive: accent, emissiveIntensity: 0.5, castShadow: false
    }));
    B(o, 1.15, 0.12, 0.43, '#30364e', 0, 0.96, 0.23);
    C(o, 0.035, 0.035, 0.15, 6, '#111827', -0.26, 1.09, 0.25);
    sphere(o, 0.065, '#ef4444', -0.26, 1.18, 0.25);
    ['#22d3ee','#facc15','#f472b6'].forEach((c,i) => C(o, 0.055, 0.055, 0.035, 8, c, 0.05+i*0.16, 1.035, 0.26));
    B(o, 0.30, 0.38, 0.035, '#171c28', 0, 0.43, 0.36);
    B(o, 0.06, 0.12, 0.04, '#fbbf24', 0, 0.46, 0.385);
  }

  function poster(axis, coord, along, side, title, bg, fg, width = 1.5, height = 0.9, y = 1.72) {
    const o = axis === 'x' ? group(along, coord) : group(coord, along);
    if (axis === 'x') {
      o.position.z += side * 0.14;
      if (side < 0) o.rotation.y = Math.PI;
    } else {
      o.position.x += side * 0.14;
      o.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    B(o, width + 0.12, height + 0.12, 0.05, '#1c2233', 0, y, 0, { castShadow: false });
    B(o, width, height, 0.05, bg, 0, y, 0.035, { castShadow: false });
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = bg; ctx.fillRect(0,0,256,128);
    ctx.strokeStyle = fg; ctx.lineWidth = 5; ctx.strokeRect(7,7,242,114);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const parts = title.split('|');
    parts.forEach((p,i) => {
      ctx.font = 'bold ' + (p.length > 10 ? 28 : 38) + 'px monospace';
      ctx.fillText(p,128,parts.length === 1 ? 66 : 43+i*44,226);
    });
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    const mat = makeToonMaterial('#ffffff');
    mat.map = tex;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width-0.04,height-0.04),mat);
    m.position.set(0,y,0.064);
    o.add(m);
    attach(o,axis,coord,along,y+height/2);
    return o;
  }
  poster('x',7,46,1,'GAMES ROOM','#211c40','#67e8f9',2.25,0.40,2.36);
  poster('x',7,55.6,1,'PLAYER ONE|HIGH SCORE','#312454','#f9a8d4',1.65,0.48,2.32);
  poster('x',22,48, -1,'ARCADE|NIGHT','#7f1d3d','#fde68a');
  poster('x',22,55,-1,'HOUSE|TOURNAMENT','#164e63','#a5f3fc');
  poster('z',59,11,-1,'INSERT|COIN','#3b276b','#f9a8d4',1.5,1.1);
  poster('z',59,18,-1,'GAME ON!','#14532d','#bbf7d0',1.5,1.0);
  poster('z',43,9.5,1,'REMATCH?','#78350f','#fef3c7',1.35,1.0);
  poster('z',43,18,1,'BIG BROTHER|GAMES','#312e81','#c4b5fd',1.7,1.0);

  // Dartboard and three darts on the north wall.
  {
    const o = group(49.6,7);
    o.position.z += 0.14;
    const rings = [
      [0.51,'#211f26'],[0.45,'#e7d5ae'],[0.41,'#b91c1c'],
      [0.36,'#243b32'],[0.23,'#e7d5ae'],[0.20,'#243b32'],
      [0.10,'#22a06b'],[0.045,'#dc2626']
    ];
    rings.forEach(([rad,c],i) => {
      const m=C(o,rad,rad,0.045,20,c,0,1.72,0.025+i*0.012);
      m.rotation.x=Math.PI/2;
    });
    // Alternating outer scoring segments.
    for (let i=0;i<10;i++) {
      const a=i*Math.PI*2/10;
      const m=B(o,0.09,0.12,0.025,'#e7d5ae',Math.sin(a)*0.29,1.72+Math.cos(a)*0.29,0.115);
      m.rotation.z=-a;
    }
    [[-0.12,1.80,'#22d3ee'],[0.10,1.66,'#facc15'],[0.02,1.73,'#f472b6']].forEach(([x,y,c])=>{
      B(o,0.025,0.025,0.25,'#cbd5e1',Number(x),Number(y),0.24);
      B(o,0.10,0.10,0.08,String(c),Number(x),Number(y),0.36);
    });
    attach(o,'x',7,49.6,2.25);
    const mat=group(49.6,10.4);
    B(mat,1.0,0.015,2.8,'#293548',0,0.018,0,{castShadow:false});
    B(mat,1.0,0.018,0.06,'#facc15',0,0.022,0.65,{castShadow:false});
  }

  // Foosball table
  {
    const o=at('foosball');
    for(const x of [-0.65,0.65]) for(const z of [-0.38,0.38]) B(o,0.16,0.72,0.16,'#273044',x,0.36,z);
    B(o,1.8,0.22,1.1,'#2563a6',0,0.76,0);
    B(o,1.52,0.04,0.86,'#4d9b55',0,0.89,0);
    for(const z of [-0.49,0.49]) B(o,1.8,0.15,0.12,'#3478c1',0,0.94,z);
    for(const x of [-0.83,0.83]) B(o,0.14,0.15,1.0,'#3478c1',x,0.94,0);
    B(o,0.025,0.012,0.84,'#e2f3df',0,0.916,0,{castShadow:false});
    for(let i=0;i<4;i++){
      const x=-0.57+i*0.38;
      const rod=C(o,0.025,0.025,1.65,6,'#cbd5e1',x,1.02,0);
      rod.rotation.x=Math.PI/2;
      const side=i%2===0?1:-1;
      const handle=C(o,0.055,0.055,0.20,6,'#1f2937',x,1.02,side*0.80);
      handle.rotation.x=Math.PI/2;
      for(const z of [-0.27,0,0.27]){
        B(o,0.11,0.20,0.10,i%2?'#facc15':'#ef4444',x,1.02,z);
        sphere(o,0.055,'#f1d1ae',x,1.16,z);
      }
    }
    sphere(o,0.045,'#ffffff',0.15,0.96,0.17);
    for(const side of [-1,1]) B(o,0.025,0.14,0.38,'#151923',side*0.91,0.91,0);
  }

  // TV, console and controllers facing south.
  {
    const rug=group(55.6,10.5);
    B(rug,5.0,0.025,3.8,'#6d447f',0,0.018,0,{castShadow:false});
    B(rug,4.65,0.028,3.45,'#8c5b91',0,0.020,0,{castShadow:false});

    const o=at('tv');
    B(o,2.5,0.52,0.6,'#79523c',0,0.30,0);
    B(o,2.3,0.12,0.04,'#302b38',0,0.39,0.315);
    B(o,2.55,0.08,0.66,'#a1704c',0,0.59,0);
    B(o,0.60,0.06,0.30,'#202433',-0.15,0.66,0);
    B(o,0.14,0.25,0.12,'#202433',-0.15,0.78,-0.04);
    B(o,1.90,1.10,0.14,'#171c2b',-0.15,1.42,-0.06);
    B(o,1.72,0.92,0.035,'#398ac0',-0.15,1.42,0.025,{emissive:'#215d91',emissiveIntensity:0.65});
    B(o,1.72,0.30,0.02,'#4e9d60',-0.15,1.12,0.048,{emissive:'#245f38',emissiveIntensity:0.5});
    B(o,0.42,0.06,0.02,'#f4d58d',-0.62,1.38,0.05);
    B(o,0.12,0.20,0.02,'#f8fafc',-0.60,1.51,0.053);
    B(o,0.16,0.16,0.02,'#ef4444',0.15,1.34,0.05);
    B(o,0.14,0.14,0.02,'#facc15',0.43,1.62,0.05);
    B(o,0.09,0.08,0.02,'#ffffff',-0.1,1.74,0.05);
    // Console in the cabinet's open shelf.
    B(o,0.72,0.14,0.40,'#e5e7eb',-0.35,0.18,0.23);
    B(o,0.50,0.025,0.02,'#1f2937',-0.40,0.19,0.435);
    B(o,0.06,0.04,0.025,'#22d3ee',-0.07,0.19,0.44,{emissive:'#22d3ee',emissiveIntensity:0.8});
    // Second controller on the TV cabinet.
    B(o,0.32,0.07,0.16,'#30364b',1.03,0.67,0.05);
    B(o,0.05,0.025,0.12,'#e2e8f0',0.95,0.715,0.05);
    B(o,0.12,0.025,0.04,'#e2e8f0',0.95,0.715,0.05);
    B(o,0.05,0.025,0.05,'#f472b6',1.11,0.715,0.04);
  }

  // Sofa faces the TV (north).
  {
    const o=at('sofa',Math.PI);
    B(o,2.4,0.44,0.95,'#b85c50',0,0.22,0);
    for(const x of [-0.53,0.53]) B(o,1.02,0.10,0.64,'#d77561',x,0.46,0.10);
    B(o,2.4,0.65,0.25,'#98483f',0,0.65,-0.36);
    for(const x of [-1.09,1.09]) B(o,0.22,0.55,0.95,'#98483f',x,0.48,0);
    B(o,0.36,0.32,0.14,'#f4c95d',-0.78,0.66,-0.16,{ry:0.15});
    B(o,0.36,0.32,0.14,'#4fb6ad',0.78,0.66,-0.16,{ry:-0.15});
  }
  for(const [id,color] of [['beanbag1','#20a6a0'],['beanbag2','#e0a33e']]){
    const o=at(id);
    const s=ROOMS_SPOT(id);
    o.rotation.y=s;
    sphere(o,0.5,color,0,0.30,0,0.88,0.60,0.88);
    sphere(o,0.34,color,0,0.59,-0.20,1.0,1.05,0.65);
  }

  // Floor lamps in the corners.
  ['lamp1','lamp2','lamp3'].forEach((id,i)=>{
    const o=at(id);
    C(o,0.22,0.25,0.06,8,'#252a3b',0,0.03,0);
    C(o,0.035,0.035,1.55,6,'#c4a77b',0,0.80,0);
    C(o,0.20,0.34,0.38,8,'#fde68a',0,1.72,0,{emissive:'#f59e0b',emissiveIntensity:0.55});
    const light=new THREE.PointLight(i===1?'#a5d8ff':'#ffcf75',0.8,8,1.6);
    light.position.set(0,1.65,0);
    o.add(light);
    handles.lampLights.push(light);
  });
}

import { ROOMS } from '../data/rooms.js';
function ROOMS_SPOT(id) {
  return ROOMS.games_room.spots.find(s => s.id === 'games_' + id)?.facingAngle ?? Math.PI;
}
