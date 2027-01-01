export const TILE_SIZE = 16;
export const MAP_COLS = 60;
export const MAP_ROWS = 28;
// Preserve the original world origin for all existing rooms and characters.
export const MAP_ORIGIN_COLS = 44;
export const MAP_ORIGIN_ROWS = 28;
export const WORLD_WIDTH = MAP_COLS * TILE_SIZE;   // 704
export const WORLD_HEIGHT = MAP_ROWS * TILE_SIZE; // 448

/**
 * 7 connected Big Brother House rooms on a 60x28 tile grid (16px tiles).
 * Top row (rows 1..11): Living Room (1..15), Kitchen (16..29), Diary Room (30..42)
 * Middle corridor (rows 12..15): Hallway / Lounge (1..42)
 * Bottom row (rows 16..26): Bedroom (1..21), Garden / Pool (22..42)
 */
export const ROOMS = {
  living_room: {
    id: 'living_room',
    name: 'Living Room',
    shortName: 'Living',
    camLabel: 'CAM 02 · LIVING ROOM',
    color: '#e09f5a',
    bounds: { x: 1, y: 1, w: 15, h: 11 }, // cols 1..15, rows 1..11
    door: { col: 8, row: 11.5 },
    hallwayEntry: { col: 8, row: 13.5 },
    spots: [
      { id: 'sofa_left', col: 4.5, row: 6.2, pose: 'sit', facing: 1 },
      { id: 'sofa_right', col: 6.5, row: 6.2, pose: 'sit', facing: -1 },
      { id: 'sofa_side', col: 11.2, row: 7.4, pose: 'sit', facing: -1 },
      { id: 'rug_center', col: 8.0, row: 8.8, pose: 'idle', facing: 1 },
      { id: 'tv_stand', col: 5.0, row: 9.8, pose: 'idle', facing: 1 },
      { id: 'plant_corner', col: 13.2, row: 5.5, pose: 'idle', facing: -1 }
    ]
  },
  kitchen: {
    id: 'kitchen',
    name: 'Kitchen',
    shortName: 'Kitchen',
    camLabel: 'CAM 03 · KITCHEN',
    color: '#5cc8a8',
    bounds: { x: 16, y: 1, w: 14, h: 11 }, // cols 16..29, rows 1..11
    door: { col: 23, row: 11.5 },
    hallwayEntry: { col: 23, row: 13.5 },
    spots: [
      { id: 'stove', col: 20.5, row: 4.5, pose: 'cook', facing: 1 },
      { id: 'counter', col: 24.5, row: 4.5, pose: 'cook', facing: -1 },
      { id: 'table_left', col: 19.2, row: 8.6, pose: 'sit', facing: 1 },
      { id: 'table_right', col: 25.5, row: 8.6, pose: 'sit', facing: -1 },
      { id: 'fridge', col: 27.6, row: 5.2, pose: 'idle', facing: -1 },
      { id: 'kitchen_mid', col: 22.4, row: 6.8, pose: 'idle', facing: 1 }
    ]
  },
  diary_room: {
    id: 'diary_room',
    name: 'Diary Room',
    shortName: 'Diary',
    camLabel: 'CAM 06 · DIARY ROOM [PRIVATE]',
    color: '#e05368',
    bounds: { x: 30, y: 1, w: 13, h: 11 }, // cols 30..42, rows 1..11
    door: { col: 36, row: 11.5 },
    hallwayEntry: { col: 36, row: 13.5 },
    spots: [
      { id: 'diary_chair', col: 36.5, row: 5.8, pose: 'sit', facing: 1 },
      { id: 'diary_stand', col: 33.5, row: 8.5, pose: 'idle', facing: 1 }
    ]
  },
  hallway: {
    id: 'hallway',
    name: 'Hallway / Lounge',
    shortName: 'Hallway',
    camLabel: 'CAM 01 · HALLWAY',
    color: '#a78bfa',
    bounds: { x: 1, y: 12, w: 42, h: 4 }, // cols 1..42, rows 12..15
    door: { col: 22, row: 13.5 },
    hallwayEntry: { col: 22, row: 13.5 },
    spots: [
      { id: 'hall_west', col: 6.0, row: 14.1, pose: 'idle', facing: 1 },
      { id: 'hall_portraits', col: 15.0, row: 14.1, pose: 'idle', facing: 1 },
      { id: 'hall_center', col: 22.0, row: 14.1, pose: 'idle', facing: -1 },
      { id: 'hall_bench', col: 30.0, row: 14.1, pose: 'sit', facing: -1 },
      { id: 'hall_east', col: 38.0, row: 14.1, pose: 'idle', facing: -1 }
    ]
  },
  bedroom: {
    id: 'bedroom',
    name: 'Bedroom',
    shortName: 'Bedroom',
    camLabel: 'CAM 04 · BEDROOM',
    color: '#7aa2f7',
    bounds: { x: 1, y: 16, w: 21, h: 11 }, // cols 1..21, rows 16..26
    door: { col: 11, row: 16.5 },
    hallwayEntry: { col: 11, row: 14.5 },
    spots: [
      { id: 'bed_1', col: 4.5, row: 21.2, pose: 'sleep', facing: 1 },
      { id: 'bed_2', col: 9.5, row: 21.2, pose: 'sleep', facing: 1 },
      { id: 'bed_3', col: 14.5, row: 21.2, pose: 'sleep', facing: -1 },
      { id: 'bed_4', col: 19.0, row: 21.2, pose: 'sleep', facing: -1 },
      { id: 'bed_floor_1', col: 7.0, row: 24.4, pose: 'idle', facing: 1 },
      { id: 'bed_floor_2', col: 15.5, row: 24.4, pose: 'idle', facing: -1 }
    ]
  },
  garden: {
    id: 'garden',
    name: 'Garden / Pool',
    shortName: 'Garden',
    camLabel: 'CAM 05 · GARDEN & POOL',
    color: '#6dd47e',
    bounds: { x: 22, y: 16, w: 21, h: 11 }, // cols 22..42, rows 16..26
    door: { col: 32, row: 16.5 },
    hallwayEntry: { col: 32, row: 14.5 },
    spots: [
      { id: 'lounger_1', col: 25.5, row: 20.5, pose: 'sit', facing: 1 },
      { id: 'lounger_2', col: 25.5, row: 23.8, pose: 'sit', facing: 1 },
      { id: 'pool_edge_1', col: 31.0, row: 20.2, pose: 'idle', facing: 1 },
      { id: 'pool_edge_2', col: 36.5, row: 24.5, pose: 'idle', facing: -1 },
      { id: 'patio_1', col: 39.5, row: 20.5, pose: 'idle', facing: -1 },
      { id: 'patio_2', col: 39.5, row: 24.2, pose: 'idle', facing: -1 }
    ]
  },
  games_room: {
    "id": "games_room",
    "name": "Games Room",
    "shortName": "Games",
    "camLabel": "CAM 07 · GAMES ROOM",
    "color": "#22d3ee",
    "bounds": {
      "x": 43,
      "y": 7,
      "w": 16,
      "h": 15
    },
    "door": {
      "col": 43.6,
      "row": 14
    },
    "hallwayEntry": {
      "col": 41.8,
      "row": 14
    },
    "description": "Games Room off the east end of the Hallway, with pool, arcades, darts, foosball and a console TV lounge.",
    "spots": [
      {
        "id": "games_pool_1",
        "col": 47.9,
        "row": 15.7,
        "pose": "idle",
        "facing": 1,
        "facingAngle": 0
      },
      {
        "id": "games_pool_2",
        "col": 51.1,
        "row": 18,
        "pose": "idle",
        "facing": 1,
        "facingAngle": -1.5707963267948966
      },
      {
        "id": "games_pool_3",
        "col": 44.8,
        "row": 18,
        "pose": "idle",
        "facing": 1,
        "facingAngle": 1.5707963267948966
      },
      {
        "id": "games_arcade_1",
        "col": 45,
        "row": 9.9,
        "pose": "idle",
        "facing": 1,
        "facingAngle": 3.141592653589793
      },
      {
        "id": "games_arcade_2",
        "col": 47,
        "row": 9.9,
        "pose": "idle",
        "facing": 1,
        "facingAngle": 3.141592653589793
      },
      {
        "id": "games_darts",
        "col": 49.6,
        "row": 11,
        "pose": "idle",
        "facing": 1,
        "facingAngle": 3.141592653589793
      },
      {
        "id": "games_foosball_1",
        "col": 55.5,
        "row": 16.5,
        "pose": "idle",
        "facing": 1,
        "facingAngle": 0
      },
      {
        "id": "games_foosball_2",
        "col": 55.5,
        "row": 19.9,
        "pose": "idle",
        "facing": 1,
        "facingAngle": 3.141592653589793
      },
      {
        "id": "games_sofa_1",
        "col": 54.9,
        "row": 12,
        "pose": "sit",
        "facing": 1,
        "facingAngle": 3.141592653589793
      },
      {
        "id": "games_sofa_2",
        "col": 56.3,
        "row": 12,
        "pose": "sit",
        "facing": 1,
        "facingAngle": 3.141592653589793
      },
      {
        "id": "games_beanbag_1",
        "col": 53.5,
        "row": 9.25,
        "pose": "sit",
        "facing": 1,
        "facingAngle": 2.191045812777718
      },
      {
        "id": "games_beanbag_2",
        "col": 57.7,
        "row": 9.25,
        "pose": "sit",
        "facing": 1,
        "facingAngle": -2.191045812777718
      }
    ]
  }
};

export const ROOM_LIST = Object.values(ROOMS);

export function tileToWorld(col, row) {
  return {
    x: Math.round(col * TILE_SIZE),
    y: Math.round(row * TILE_SIZE)
  };
}

/**
 * Compute clean orthogonal waypoints between two rooms via the Hallway corridor.
 */
// Furniture footprints in metres; navigation uses the same dimensions as the 3D furniture.
export const GAMES_FURNITURE = Object.fromEntries([{"id":"pool","col":47.9,"row":18,"w":3,"d":1.7},{"id":"arcade1","col":45,"row":7.9,"w":1.15,"d":0.9},{"id":"arcade2","col":47,"row":7.9,"w":1.15,"d":0.9},{"id":"foosball","col":55.5,"row":18.2,"w":1.8,"d":1.1},{"id":"tv","col":55.6,"row":7.75,"w":2.5,"d":0.6},{"id":"sofa","col":55.6,"row":12.05,"w":2.4,"d":0.95,"seat":true},{"id":"beanbag1","col":53.5,"row":9.25,"w":0.8,"d":0.8,"seat":true},{"id":"beanbag2","col":57.7,"row":9.25,"w":0.8,"d":0.8,"seat":true},{"id":"lamp1","col":43.7,"row":11.4,"w":0.45,"d":0.45},{"id":"lamp2","col":43.9,"row":21.2,"w":0.45,"d":0.45},{"id":"lamp3","col":58.2,"row":21.1,"w":0.45,"d":0.45}].map(o => [o.id, o]));

function gamesPath(fromPos, toPos) {
  const fx = fromPos.x / TILE_SIZE, fy = fromPos.y / TILE_SIZE;
  const tx = toPos.x / TILE_SIZE, ty = toPos.y / TILE_SIZE;
  const furniture = Object.values(GAMES_FURNITURE);
  const margin = 0.18;
  function inside(o, x, y, pad = margin) {
    return Math.abs(x - o.col) < o.w / 2 / 0.78 + pad / 0.78 &&
      Math.abs(y - o.row) < o.d / 2 / 0.78 + pad / 0.78;
  }
  function blocked(x, y) {
    for (const o of furniture) {
      if (!inside(o, x, y)) continue;
      // Allow a character to leave or enter the seat they are using.
      if (o.seat && (inside(o, fx, fy) || inside(o, tx, ty))) continue;
      return true;
    }
    return false;
  }
  function clear(ax, ay, bx, by) {
    const steps = Math.max(1, Math.ceil(Math.hypot(bx-ax, by-ay) / 0.12));
    for (let i=0; i<=steps; i++) {
      const t=i/steps;
      if (blocked(ax+(bx-ax)*t, ay+(by-ay)*t)) return false;
    }
    return true;
  }
  if (clear(fx,fy,tx,ty)) return [toPos];
  const step=0.25, minX=43.35, minY=7.35;
  const nx=Math.floor((58.65-minX)/step)+1, ny=Math.floor((21.65-minY)/step)+1;
  const X=i=>minX+(i%nx)*step, Y=i=>minY+Math.floor(i/nx)*step;
  function nearest(x,y) {
    let best=-1, bestD=Infinity;
    for(let i=0;i<nx*ny;i++){
      const d=Math.hypot(X(i)-x,Y(i)-y);
      if(d<bestD && !blocked(X(i),Y(i))){best=i;bestD=d;}
    }
    return best;
  }
  const start=nearest(fx,fy), end=nearest(tx,ty);
  if(start<0 || end<0) return [toPos];
  const dist=new Float64Array(nx*ny).fill(Infinity);
  const prev=new Int32Array(nx*ny).fill(-1);
  const closed=new Uint8Array(nx*ny);
  const open=[start]; dist[start]=0;
  while(open.length){
    let bi=0, best=Infinity;
    for(let j=0;j<open.length;j++){
      const i=open[j];
      const f=dist[i]+Math.hypot(X(i)-X(end),Y(i)-Y(end));
      if(f<best){best=f;bi=j;}
    }
    const cur=open.splice(bi,1)[0];
    if(cur===end) break;
    if(closed[cur]) continue;
    closed[cur]=1;
    const cx=cur%nx, cy=Math.floor(cur/nx);
    for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++){
      if(!dx&&!dy) continue;
      const xx=cx+dx, yy=cy+dy;
      if(xx<0||yy<0||xx>=nx||yy>=ny) continue;
      const n=yy*nx+xx;
      if(closed[n]||blocked(X(n),Y(n))) continue;
      if(dx&&dy && (blocked(X(cur)+dx*step,Y(cur))||blocked(X(cur),Y(cur)+dy*step))) continue;
      const nd=dist[cur]+Math.hypot(dx,dy)*step;
      if(nd<dist[n]){dist[n]=nd;prev[n]=cur;if(!open.includes(n))open.push(n);}
    }
  }
  if(!Number.isFinite(dist[end])) return [toPos];
  const raw=[{x:tx,y:ty}];
  for(let i=end;i!==-1;i=prev[i]) raw.unshift({x:X(i),y:Y(i)});
  raw.unshift({x:fx,y:fy});
  const result=[];
  let i=0;
  while(i<raw.length-1){
    let j=raw.length-1;
    while(j>i+1 && !clear(raw[i].x,raw[i].y,raw[j].x,raw[j].y)) j--;
    result.push(j===raw.length-1 ? toPos : tileToWorld(raw[j].x,raw[j].y));
    i=j;
  }
  return result;
}

export function buildWaypoints(fromRoomId, fromPos, toRoomId, toPos) {
  if (fromRoomId === 'games_room' && toRoomId === 'games_room') {
    return gamesPath(fromPos, toPos);
  }
  if (fromRoomId === toRoomId) {
    return [toPos];
  }
  const fromRoom = ROOMS[fromRoomId];
  const toRoom = ROOMS[toRoomId];
  const pts = [];

  if (fromRoomId !== 'hallway' && fromRoom) {
    const fromDoor = tileToWorld(fromRoom.door.col, fromRoom.door.row);
    if (fromRoomId === 'games_room') pts.push(...gamesPath(fromPos, fromDoor));
    else pts.push(fromDoor);
    pts.push(tileToWorld(fromRoom.hallwayEntry.col, fromRoom.hallwayEntry.row));
  }

  if (toRoomId !== 'hallway' && toRoom) {
    pts.push(tileToWorld(toRoom.hallwayEntry.col, toRoom.hallwayEntry.row));
    pts.push(tileToWorld(toRoom.door.col, toRoom.door.row));
    if (toRoomId === 'games_room') return [...pts, ...gamesPath(tileToWorld(toRoom.door.col, toRoom.door.row), toPos)];
  }

  pts.push(toPos);
  return pts;
}
