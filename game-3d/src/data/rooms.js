export const TILE_SIZE = 16;
export const MAP_COLS = 44;
export const MAP_ROWS = 28;
export const WORLD_WIDTH = MAP_COLS * TILE_SIZE;   // 704
export const WORLD_HEIGHT = MAP_ROWS * TILE_SIZE; // 448

/**
 * 6 connected Big Brother House rooms on a 44x28 tile grid (16px tiles).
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
export function buildWaypoints(fromRoomId, fromPos, toRoomId, toPos) {
  if (fromRoomId === toRoomId) {
    return [toPos];
  }
  const fromRoom = ROOMS[fromRoomId];
  const toRoom = ROOMS[toRoomId];
  const pts = [];

  if (fromRoomId !== 'hallway' && fromRoom) {
    pts.push(tileToWorld(fromRoom.door.col, fromRoom.door.row));
    pts.push(tileToWorld(fromRoom.hallwayEntry.col, fromRoom.hallwayEntry.row));
  }

  if (toRoomId !== 'hallway' && toRoom) {
    pts.push(tileToWorld(toRoom.hallwayEntry.col, toRoom.hallwayEntry.row));
    pts.push(tileToWorld(toRoom.door.col, toRoom.door.row));
  }

  pts.push(toPos);
  return pts;
}
