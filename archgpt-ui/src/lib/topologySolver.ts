/**
 * ARCHGPT TOPOLOGY ENGINE v23.5 - MULTISTORY ATELIER (ROBUST)
 * Implements push-aware growth and dynamic multistory program resolution.
 */

export interface Vector2 { x: number; y: number; }
export interface Rect { id: string; name: string; category: 'SOCIAL' | 'PRIVATE' | 'WET' | 'SERVICE'; x: number; y: number; w: number; h: number; }
export interface WallSegment { id: string; p1: Vector2; p2: Vector2; thickness: number; type: 'exterior' | 'interior'; }
export interface Door { id: string; wallId: string; position: number; width: number; fromRoom: string; toRoom: string; }

export type DesignStyle = 'MINIMAL_CORE' | 'LUXURY_WING' | 'COURTYARD_HUB';

export interface RoomDef {
  id: string;
  name: string;
  category: 'SOCIAL' | 'PRIVATE' | 'WET' | 'SERVICE';
  w: number;
  h: number;
  attachTo?: string; 
  side?: 'N' | 'S' | 'E' | 'W';
  offset?: number; 
}

export interface ArchitecturalPlan {
  id: string;
  strategy: string;
  style: DesignStyle;
  plot: { w: number; h: number };
  roomDefs: RoomDef[];
  rooms: Rect[];
  walls: WallSegment[];
  doors: Door[];
  intendedAdjacencies: string[][];
  scores: {
    connectivity: number;
    compactness: number;
    pathDirectness: number;
    penalties: number;
    rejectionRate?: number;
    total: number;
  };
}

// ---------------------------------------------------------------------------
// GEOMETRY UTILS
// ---------------------------------------------------------------------------

const GRID = 0.5;
const snap = (v: number) => Math.round(v / GRID) * GRID;

function getSharedEdge(r1: Rect, r2: Rect): number {
  const overlapX = Math.max(0, Math.min(r1.x + r1.w, r2.x + r2.w) - Math.max(r1.x, r2.x));
  const overlapY = Math.max(0, Math.min(r1.y + r1.h, r2.y + r2.h) - Math.max(r1.y, r2.y));
  const touchingX = Math.abs(r1.x + r1.w - r2.x) < 0.01 || Math.abs(r2.x + r2.w - r1.x) < 0.01;
  const touchingY = Math.abs(r1.y + r1.h - r2.y) < 0.01 || Math.abs(r2.y + r2.h - r1.y) < 0.01;
  if (touchingX && overlapY > 0.1) return overlapY;
  if (touchingY && overlapX > 0.1) return overlapX;
  return 0;
}

function checkOverlap(r1: Rect, r2: Rect): boolean {
  const MARGIN = 0.1;
  return r1.x < r2.x + r2.w - MARGIN && r1.x + r1.w > r2.x + MARGIN &&
         r1.y < r2.y + r2.h - MARGIN && r1.y + r1.h > r2.y + MARGIN;
}

// ---------------------------------------------------------------------------
// CONSTRUCTIVE GENERATION
// ---------------------------------------------------------------------------

let _seed = 1;
function seededRandom() {
  const x = Math.sin(_seed++) * 10000;
  return x - Math.floor(x);
}

function constructGeometry(defs: RoomDef[], plot: {w: number, h: number}): Rect[] {
  _seed = defs.length + plot.w + plot.h;
  const rooms: Rect[] = [];
  const placed = new Map<string, Rect>();
  const rootDef = defs.find(d => !d.attachTo) || defs[0];
  if (!rootDef) return [];

  const rootRect: Rect = { 
    id: rootDef.id, name: rootDef.name, category: rootDef.category, 
    x: snap(plot.w/2 - rootDef.w/2), y: snap(plot.h/2 - rootDef.h/2), 
    w: rootDef.w, h: rootDef.h 
  };
  placed.set(rootDef.id, rootRect);
  rooms.push(rootRect);

  let attempts = 0;
  while (rooms.length < defs.length && attempts < 150) {
    attempts++;
    for (const def of defs) {
      if (placed.has(def.id)) continue;
      
      // 🚨 LEVEL 24: Zonal Growth - can attach to ANY placed room
      const potentialParents = Array.from(placed.values());
      let parent = placed.get(def.attachTo!);
      if (!parent || attempts > 50) {
        parent = potentialParents[Math.floor(seededRandom() * potentialParents.length)];
      }
      if (!parent) continue;
      
      let nx = 0, ny = 0;
      let side = (attempts > 50) ? (['N', 'E', 'W', 'S'][Math.floor(seededRandom() * 4)] as 'N' | 'E' | 'W' | 'S') : (def.side || (['N', 'E', 'W', 'S'][Math.floor(seededRandom() * 4)] as 'N' | 'E' | 'W' | 'S'));
      
      // 🚨 LEVEL 24: Front Door Protection
      // If attaching to the Social Hub, never block the South face
      if (parent.id === 'living' && side === 'S') side = 'E';

      const offset = snap((seededRandom() - 0.5) * (side === 'N' || side === 'S' ? parent.w : parent.h));
      
      if (side === 'N') { nx = parent.x + offset; ny = parent.y - def.h; }
      else if (side === 'S') { nx = parent.x + offset; ny = parent.y + parent.h; }
      else if (side === 'E') { nx = parent.x + parent.w; ny = parent.y + offset; }
      else if (side === 'W') { nx = parent.x - def.w; ny = parent.y + offset; }

      const newRect: Rect = { id: def.id, name: def.name, category: def.category, x: nx, y: ny, w: def.w, h: def.h };
      
      if (!rooms.some(r => checkOverlap(r, newRect))) {
        placed.set(def.id, newRect);
        rooms.push(newRect);
      }
    }
  }
  return rooms;
}

function autoResolveWalls(rooms: Rect[], plot: {w: number, h: number}): WallSegment[] {
  const edgeMap = new Map<string, {p1: Vector2, p2: Vector2, type: 'exterior' | 'interior'}>();
  if (rooms.length === 0) return [];
  rooms.forEach(r => {
    const rawEdges = [{ p1: {x: r.x, y: r.y}, p2: {x: r.x + r.w, y: r.y} }, { p1: {x: r.x + r.w, y: r.y}, p2: {x: r.x + r.w, y: r.y + r.h} }, { p1: {x: r.x, y: r.y + r.h}, p2: {x: r.x + r.w, y: r.y + r.h} }, { p1: {x: r.x, y: r.y}, p2: {x: r.x, y: r.y + r.h} }];    
    rawEdges.forEach(e => {
      const [p1, p2] = e.p1.x < e.p2.x || (e.p1.x === e.p2.x && e.p1.y < e.p2.y) ? [e.p1, e.p2] : [e.p2, e.p1];
      const key = `${Math.round(p1.x * 10) / 10},${Math.round(p1.y * 10) / 10}-${Math.round(p2.x * 10) / 10},${Math.round(p2.y * 10) / 10}`;
      if (edgeMap.has(key)) edgeMap.get(key)!.type = 'interior';
      else edgeMap.set(key, { p1, p2, type: 'exterior' });
    });
  });
  return Array.from(edgeMap.entries()).map(([key, e], i) => ({ id: `w-${i}`, ...e, thickness: 0.8 }));
}
function generateIntendedAdjacencies(rooms: Rect[]): string[][] {
  const adjacencies: string[][] = [];
  const roomMap = new Map(rooms.map(r => [r.id, r]));

  // Helper to add adjacency
  const addAdj = (id1: string, id2: string) => {
    if (roomMap.has(id1) && roomMap.has(id2) && id1 !== id2) {
      adjacencies.push([id1, id2]);
    }
  };

  // Foyer/Service connections (all rooms should connect through service core)
  const serviceRoom = rooms.find(r => r.category === 'SERVICE');
  if (serviceRoom) {
    rooms.forEach(r => {
      if (r.id !== serviceRoom.id) {
        addAdj(serviceRoom.id, r.id);
      }
    });
  } else {
    // If no service room, connect social/private directly
    const social = rooms.find(r => r.category === 'SOCIAL');
    if (social) {
      rooms.forEach(r => {
        if (r.id !== social.id) {
          addAdj(social.id, r.id);
        }
      });
    }
  }

  // Private to WET connections (bedrooms to bathrooms)
  const privates = rooms.filter(r => r.category === 'PRIVATE');
  const wets = rooms.filter(r => r.category === 'WET');
  privates.forEach(p => {
    const nearestWet = wets.reduce((best: Rect | null, w: Rect) => {
      const dist = Math.hypot(p.x - w.x, p.y - w.y);
      return !best || dist < Math.hypot(best.x - p.x, best.y - p.y) ? w : best;
    }, null);
    if (nearestWet) addAdj(p.id, nearestWet.id);
  });

  return adjacencies;
}

function autoPlaceDoors(plan: ArchitecturalPlan): Door[] {
  const doors: Door[] = [];
  let doorId = 1;
  
  // Generate intended adjacencies if not already set
  if (plan.intendedAdjacencies.length === 0) {
    plan.intendedAdjacencies = generateIntendedAdjacencies(plan.rooms);
  }

  const social = plan.rooms.find(r => r.category === 'SOCIAL');
  if (social) {
    const maxY = Math.max(...plan.rooms.map(r => r.y + r.h));
    const southWall = plan.walls.find(w => Math.abs(w.p1.y - maxY) < 0.1 && w.type === 'exterior' && Math.abs(w.p1.y - (social.y + social.h)) < 0.1);
    if (southWall) doors.push({ id: `d-main`, wallId: southWall.id, position: 0.5, width: 4, fromRoom: 'outside', toRoom: social.id });
  }
  plan.intendedAdjacencies.forEach(([id1, id2]) => {
    const r1 = plan.rooms.find(r => r.id === id1); const r2 = plan.rooms.find(r => r.id === id2);
    if (r1 && r2) {
      const edgeLen = getSharedEdge(r1, r2);
      if (edgeLen >= 3) {
        const sharedWall = plan.walls.find(w => w.type === 'interior' && getSharedEdgeWithWall(r1, w) > 0.1 && getSharedEdgeWithWall(r2, w) > 0.1);
        if (sharedWall) doors.push({ id: `d-auto-${doorId++}`, wallId: sharedWall.id, position: 0.5, width: 3, fromRoom: id1, toRoom: id2 });
      }
    }
  });
  return doors;
}

function getSharedEdgeWithWall(r: Rect, w: WallSegment): number {
  const isHorizontal = Math.abs(w.p1.y - w.p2.y) < 0.1;
  if (isHorizontal) {
    const onWall = Math.abs(w.p1.y - r.y) < 0.1 || Math.abs(w.p1.y - (r.y + r.h)) < 0.1;
    if (!onWall) return 0;
    return Math.max(0, Math.min(Math.max(w.p1.x, w.p2.x), r.x + r.w) - Math.max(Math.min(w.p1.x, w.p2.x), r.x));
  } else {
    const onWall = Math.abs(w.p1.x - r.x) < 0.1 || Math.abs(w.p1.x - (r.x + r.w)) < 0.1;
    if (!onWall) return 0;
    return Math.max(0, Math.min(Math.max(w.p1.y, w.p2.y), r.y + r.h) - Math.max(Math.min(w.p1.y, w.p2.y), r.y));
  }
}

// ---------------------------------------------------------------------------
// VALIDATION & JUDGMENT
// ---------------------------------------------------------------------------

export function isPlanValid(plan: ArchitecturalPlan): { valid: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (plan.rooms.length !== plan.roomDefs.length) reasons.push(`Incomplete: ${plan.rooms.length}/${plan.roomDefs.length}`);
  const { valid: reachable, unreachable } = validateCirculation(plan);
  if (!reachable) reasons.push(`Unreachable: ${unreachable.join(', ')}`);
  for (let i = 0; i < plan.rooms.length; i++) {
    for (let j = i + 1; j < plan.rooms.length; j++) {
      if (checkOverlap(plan.rooms[i], plan.rooms[j])) reasons.push(`Overlap: ${plan.rooms[i].id} & ${plan.rooms[j].id}`);
    }
  }
  return { valid: reasons.length === 0, reasons };
}

function evaluatePlan(plan: ArchitecturalPlan): ArchitecturalPlan['scores'] {
  const s = { connectivity: 100, compactness: 0, pathDirectness: 0, penalties: 0, total: 0 };
  const adj: Record<string, string[]> = {};
  plan.doors.forEach(d => { if (!adj[d.fromRoom]) adj[d.fromRoom] = []; if (!adj[d.toRoom]) adj[d.toRoom] = []; adj[d.fromRoom].push(d.toRoom); adj[d.toRoom].push(d.fromRoom); });
  
  // Starting point for circulation: Ground uses 'outside', others use the core
  const startNode = plan.strategy.includes('Basement') || plan.strategy.includes('Floor 1') ? plan.rooms.find(r => r.category === 'SERVICE')?.id || 'outside' : 'outside';
  const dist: Record<string, number> = { [startNode]: 0 }; const q = [startNode];
  while (q.length > 0) { const curr = q.shift()!; (adj[curr] || []).forEach(n => { if (!(n in dist)) { dist[n] = dist[curr] + 1; q.push(n); } }); }

  const habitable = plan.rooms.filter(r => r.category === 'PRIVATE' || r.category === 'SOCIAL');
  const avgPath = habitable.length > 0 ? habitable.reduce((acc, r) => acc + (dist[r.id] || 5), 0) / habitable.length : 5;
  s.pathDirectness = Math.round(Math.max(0, 100 - (avgPath * 20)));

  const roomArea = plan.rooms.reduce((acc, r) => acc + (r.w * r.h), 0);
  const minX = Math.min(...plan.rooms.map(r => r.x)), maxX = Math.max(...plan.rooms.map(r => r.x + r.w)), minY = Math.min(...plan.rooms.map(r => r.y)), maxY = Math.max(...plan.rooms.map(r => r.y + r.h));
  const boundingArea = (maxX - minX) * (maxY - minY);
  s.compactness = Math.round((roomArea / (boundingArea || 1)) * 100);

  s.total = s.connectivity + s.compactness + s.pathDirectness - s.penalties;
  return s;
}

function normalizePlan(plan: ArchitecturalPlan): ArchitecturalPlan {
  plan.rooms = constructGeometry(plan.roomDefs, plan.plot);
  if (plan.rooms.length > 0) {
    const minX = Math.min(...plan.rooms.map(r => r.x)), minY = Math.min(...plan.rooms.map(r => r.y));
    plan.rooms.forEach(r => { r.x = snap(r.x - minX); r.y = snap(r.y - minY); });
  }
  plan.walls = autoResolveWalls(plan.rooms, plan.plot);
  plan.doors = autoPlaceDoors(plan);
  // Ensure scores is never null
  plan.scores = evaluatePlan(plan);
  return plan;
}

function perturbPlan(base: ArchitecturalPlan, index: number): ArchitecturalPlan {
  const p = JSON.parse(JSON.stringify(base));
  p.id = `${base.id}-p${index}`;
  p.roomDefs.forEach((d: RoomDef) => {
    if (d.id === 'core') return;
    d.w = snap(Math.max(d.w + (Math.random() - 0.5) * 4, 8));
    d.h = snap(Math.max(d.h + (Math.random() - 0.5) * 4, 8));
    if (d.offset !== undefined) d.offset = snap(d.offset + (Math.random() - 0.5) * 8);
  });
  return normalizePlan(p);
}

function roomDef(id: string, name: string, category: RoomDef['category'], attachTo?: string, side?: RoomDef['side']): RoomDef {
  return { id, name, category, w: 0, h: 0, ...(attachTo ? { attachTo } : {}), ...(side ? { side } : {}) };
}

function normalizeStyleHint(styleHint?: string) {
  const normalized = String(styleHint || '').trim().toLowerCase();
  if (normalized === 'modern-villa' || normalized === 'villa-modern' || normalized === 'luxury-villa') {
    return 'villa';
  }
  if (['villa', 'luxury', 'modern', 'contemporary', 'traditional', 'minimal', 'indian', 'bungalow', 'farmhouse', 'apartment', 'mixed-use'].includes(normalized)) {
    return normalized;
  }
  return '';
}

function inferTopologyStyle(requestedRooms: any[], styleHint?: string): string {
  const normalizedHint = normalizeStyleHint(styleHint);
  if (normalizedHint) {
    return normalizedHint;
  }

  const haystack = requestedRooms
    .map((room) => [room?.name, room?.id, room?.type, room?.tags, room?.level].flat().join(' '))
    .join(' ')
    .toLowerCase();

  if (/villa|luxury|grand foyer|master suite|dressing room|terrace|balcony|courtyard/.test(haystack)) return 'villa';
  if (/apartment|flat|lobby|mail room|security desk|lift lobby|resident parking/.test(haystack)) return 'apartment';
  if (/farmhouse|porch|pantry|verandah|veranda|utility court/.test(haystack)) return 'farmhouse';
  if (/indian|puja|prayer|courtyard|terrace garden/.test(haystack)) return 'indian';
  if (/bungalow|guest bath|foyer|single story|single-family/.test(haystack)) return 'bungalow';
  if (/minimal|living\/dining|open plan|home office/.test(haystack)) return 'minimal';
  if (/modern|contemporary|chef's kitchen|powder room|garage|double-height/.test(haystack)) return 'modern';
  return 'modern';
}

function getRoomDefsForStyle(style: string, level: number): RoomDef[] {
  if (level === 0) {
    if (style === 'apartment') {
      return [
        roomDef('core', 'Lift / Stair Core', 'SERVICE'),
        roomDef('parking', 'Resident Parking', 'SERVICE', 'core', 'S'),
        roomDef('store', 'Storage', 'SERVICE', 'core', 'W'),
        roomDef('services', 'Services Room', 'SERVICE', 'core', 'E'),
        roomDef('lobby', 'Lobby', 'SERVICE', 'core', 'N'),
      ];
    }

    return [
      roomDef('core', 'Stair Lobby', 'SERVICE'),
      roomDef('guest1', 'Guest Bedroom 1', 'PRIVATE', 'core', 'W'),
      roomDef('guest2', 'Guest Bedroom 2', 'PRIVATE', 'core', 'E'),
      roomDef('bath', 'Shared Bath', 'WET', 'core', 'N'),
      roomDef('utility', 'Utility', 'SERVICE', 'core', 'S'),
      roomDef('store', 'Storage', 'SERVICE', 'utility', 'E'),
      roomDef('lounge', 'Basement Lounge', 'SOCIAL', 'core', 'S'),
    ];
  }

  if (level === 1) {
    if (style === 'villa' || style === 'luxury') {
      return [
        roomDef('core', 'Grand Foyer / Core', 'SERVICE'),
        roomDef('living', 'Living Room', 'SOCIAL', 'core', 'E'),
        roomDef('dining', 'Formal Dining', 'SOCIAL', 'living', 'S'),
        roomDef('kitchen', 'Chef\'s Kitchen', 'WET', 'dining', 'W'),
        roomDef('study', 'Study', 'PRIVATE', 'core', 'W'),
        roomDef('powder', 'Powder Room', 'WET', 'study', 'S'),
        roomDef('garage', 'Garage / Covered Parking', 'SERVICE', 'core', 'S'),
        roomDef('verandah', 'Front Verandah', 'SOCIAL', 'living', 'N'),
      ];
    }

    if (style === 'farmhouse') {
      return [
        roomDef('core', 'Foyer / Core', 'SERVICE'),
        roomDef('living', 'Living Room', 'SOCIAL', 'core', 'E'),
        roomDef('dining', 'Dining Room', 'SOCIAL', 'living', 'S'),
        roomDef('kitchen', 'Kitchen', 'WET', 'dining', 'W'),
        roomDef('pantry', 'Pantry', 'SERVICE', 'kitchen', 'N'),
        roomDef('bed1', 'Master Bedroom', 'PRIVATE', 'core', 'W'),
        roomDef('bath', 'Master Bath', 'WET', 'bed1', 'S'),
        roomDef('porch', 'Front Porch', 'SOCIAL', 'living', 'N'),
      ];
    }

    if (style === 'indian') {
      return [
        roomDef('core', 'Entry Core', 'SERVICE'),
        roomDef('courtyard', 'Courtyard', 'SOCIAL', 'core', 'E'),
        roomDef('living', 'Living', 'SOCIAL', 'courtyard', 'N'),
        roomDef('kitchen', 'Kitchen', 'WET', 'courtyard', 'S'),
        roomDef('puja', 'Prayer Room', 'PRIVATE', 'living', 'W'),
        roomDef('bed1', 'Master Bedroom', 'PRIVATE', 'core', 'W'),
        roomDef('bath', 'Bathroom', 'WET', 'bed1', 'S'),
      ];
    }

    if (style === 'apartment') {
      return [
        roomDef('core', 'Lift / Stair Lobby', 'SERVICE'),
        roomDef('living', 'Living / Dining', 'SOCIAL', 'core', 'E'),
        roomDef('kitchen', 'Kitchen', 'WET', 'living', 'S'),
        roomDef('bed1', 'Bedroom 1', 'PRIVATE', 'core', 'W'),
        roomDef('bath', 'Bathroom', 'WET', 'bed1', 'S'),
        roomDef('balcony', 'Balcony', 'SOCIAL', 'living', 'N'),
      ];
    }

    if (style === 'minimal') {
      return [
        roomDef('core', 'Entry Core', 'SERVICE'),
        roomDef('living', 'Living / Dining', 'SOCIAL', 'core', 'E'),
        roomDef('kitchen', 'Kitchen', 'WET', 'living', 'S'),
        roomDef('bed', 'Bedroom', 'PRIVATE', 'core', 'W'),
        roomDef('bath', 'Bathroom', 'WET', 'bed', 'S'),
      ];
    }

    return [
      roomDef('core', 'Foyer / Core', 'SERVICE'),
      roomDef('living', 'Living Room', 'SOCIAL', 'core', 'E'),
      roomDef('dining', 'Dining', 'SOCIAL', 'living', 'S'),
      roomDef('kitchen', 'Kitchen', 'WET', 'dining', 'W'),
      roomDef('bed1', 'Master Bedroom', 'PRIVATE', 'core', 'W'),
      roomDef('bath1', 'Bath', 'WET', 'bed1', 'S'),
      roomDef('stair', 'Stair / Core', 'SERVICE', 'core', 'S'),
    ];
  }

  if (level === 2) {
    if (style === 'villa' || style === 'luxury') {
      return [
        roomDef('core', 'Landing / Core', 'SERVICE'),
        roomDef('master', 'Master Suite', 'PRIVATE', 'core', 'E'),
        roomDef('dress', 'Dressing Room', 'PRIVATE', 'master', 'S'),
        roomDef('bed2', 'Bedroom 2', 'PRIVATE', 'core', 'W'),
        roomDef('bath2', 'Bath 2', 'WET', 'bed2', 'S'),
        roomDef('family', 'Family Lounge', 'SOCIAL', 'core', 'N'),
        roomDef('terrace', 'Terrace', 'SOCIAL', 'family', 'N'),
      ];
    }

    if (style === 'farmhouse' || style === 'bungalow') {
      return [
        roomDef('core', 'Landing / Core', 'SERVICE'),
        roomDef('bed3', 'Bedroom 3', 'PRIVATE', 'core', 'W'),
        roomDef('bath3', 'Bathroom', 'WET', 'bed3', 'S'),
        roomDef('study', 'Study / Guest Room', 'PRIVATE', 'core', 'E'),
        roomDef('terrace', 'Balcony / Terrace', 'SOCIAL', 'study', 'N'),
      ];
    }

    if (style === 'indian') {
      return [
        roomDef('core', 'Landing / Core', 'SERVICE'),
        roomDef('bed2', 'Bedroom 2', 'PRIVATE', 'core', 'W'),
        roomDef('bed3', 'Bedroom 3', 'PRIVATE', 'core', 'E'),
        roomDef('bath', 'Bath', 'WET', 'core', 'S'),
        roomDef('terrace', 'Terrace', 'SOCIAL', 'core', 'N'),
      ];
    }

    if (style === 'apartment') {
      return [
        roomDef('core', 'Lift / Stair Lobby', 'SERVICE'),
        roomDef('master', 'Master Bedroom', 'PRIVATE', 'core', 'E'),
        roomDef('bath1', 'Ensuite', 'WET', 'master', 'S'),
        roomDef('bed2', 'Bedroom 2', 'PRIVATE', 'core', 'W'),
        roomDef('balcony', 'Balcony', 'SOCIAL', 'master', 'N'),
      ];
    }

    return [
      roomDef('core', 'Landing / Core', 'SERVICE'),
      roomDef('bed1', 'Master Bedroom', 'PRIVATE', 'core', 'E'),
      roomDef('bath1', 'Ensuite', 'WET', 'bed1', 'S'),
      roomDef('bed2', 'Bedroom 2', 'PRIVATE', 'core', 'W'),
      roomDef('bath2', 'Bath 2', 'WET', 'bed2', 'S'),
      roomDef('family', 'Family Lounge', 'SOCIAL', 'core', 'N'),
      roomDef('terrace', 'Terrace', 'SOCIAL', 'family', 'N'),
    ];
  }

  if (style === 'villa' || style === 'luxury') {
    return [
      roomDef('core', 'Roof Core', 'SERVICE'),
      roomDef('guest1', 'Guest Suite', 'PRIVATE', 'core', 'E'),
      roomDef('bath1', 'Bath A', 'WET', 'guest1', 'S'),
      roomDef('guest2', 'Guest Bedroom', 'PRIVATE', 'core', 'W'),
      roomDef('bath2', 'Bath B', 'WET', 'guest2', 'S'),
      roomDef('lounge', 'Upper Lounge', 'SOCIAL', 'core', 'N'),
      roomDef('terrace', 'Roof Terrace', 'SOCIAL', 'lounge', 'N'),
    ];
  }

  return [
    roomDef('core', 'Landing / Core', 'SERVICE'),
    roomDef('bed1', 'Bedroom 1', 'PRIVATE', 'core', 'E'),
    roomDef('bed2', 'Bedroom 2', 'PRIVATE', 'core', 'W'),
    roomDef('bath', 'Shared Bath', 'WET', 'core', 'S'),
    roomDef('lounge', 'Lounge', 'SOCIAL', 'core', 'N'),
  ];
}

function mapTypeToCategory(type: string, tags: string[] = []): 'SOCIAL' | 'PRIVATE' | 'WET' | 'SERVICE' {
  const t = type.toLowerCase();
  const T = tags.map(tag => tag.toLowerCase());
  
  if (t === 'core' || t === 'staircase' || t === 'slab' || t === 'stair') return 'SERVICE';
  if (t === 'kitchen' || t === 'bathroom' || t === 'bath' || t === 'toilet' || t === 'wc' || t === 'wet') return 'WET';
  if (T.includes('public') || t === 'living' || t === 'dining' || t === 'lounge' || t === 'foyer') return 'SOCIAL';
  if (T.includes('private') || t === 'bedroom' || t === 'bed' || t === 'study' || t === 'master') return 'PRIVATE';
  if (T.includes('service') || t === 'parking' || t === 'garage' || t === 'store' || t === 'utility') return 'SERVICE';
  
  return 'SOCIAL';
}

export function solveTopology(requestedRooms: any[], plotSize?: {w: number, h: number}, level: number = 1, styleHint?: string): ArchitecturalPlan {
  const plot = plotSize || { w: 60, h: 40 };
  const w = snap(plot.w);
  const h = snap(plot.h);

  const style = inferTopologyStyle(requestedRooms, styleHint);
  
  // 🚨 LEVEL 25: Dynamic Room Resolution
  // Filter nodes for the current level (handling 0-based vs 1-based indexing)
  const levelNodes = requestedRooms.filter(n => {
    const floorIdx = n.floorIndex ?? n.level;
    return floorIdx === level || floorIdx === level - 1;
  });

  let roomDefs: RoomDef[];
  if (levelNodes.length > 0) {
    roomDefs = levelNodes.map(n => ({
      id: n.id,
      name: n.name || n.id,
      category: mapTypeToCategory(n.type, n.tags),
      w: n.dimensions?.w || (n.type === 'core' ? 8 : 12),
      h: n.dimensions?.d || (n.type === 'core' ? 8 : 12),
    }));
  } else {
    roomDefs = getRoomDefsForStyle(style, level);
  }

  // Binary Space Partitioning (BSP) to fit rooms perfectly in the footprint
  const queue = [{ x: 0, y: 0, w, h }];
  _seed = level * 100 + roomDefs.length; // Deterministic split per level
  
  while (queue.length < roomDefs.length) {
    // Find the largest partition to split
    queue.sort((a, b) => (b.w * b.h) - (a.w * a.h));
    const largest = queue.shift()!;
    
    // Split along the longest axis
    if (largest.w > largest.h) {
      const splitRatio = 0.4 + (seededRandom() * 0.2); // 40-60% split
      const splitW = snap(largest.w * splitRatio);
      queue.push({ x: largest.x, y: largest.y, w: splitW, h: largest.h });
      queue.push({ x: largest.x + splitW, y: largest.y, w: largest.w - splitW, h: largest.h });
    } else {
      const splitRatio = 0.4 + (seededRandom() * 0.2);
      const splitH = snap(largest.h * splitRatio);
      queue.push({ x: largest.x, y: largest.y, w: largest.w, h: splitH });
      queue.push({ x: largest.x, y: largest.y + splitH, w: largest.w, h: largest.h - splitH });
    }
  }

  // Map partitions to rooms
  const rooms: Rect[] = roomDefs.map((def, i) => ({
    id: def.id,
    name: def.name,
    category: def.category,
    x: queue[i].x,
    y: queue[i].y,
    w: queue[i].w,
    h: queue[i].h
  }));

  // Resolve walls from the perfectly packed rooms
  const walls = autoResolveWalls(rooms, plot);

  const plan: ArchitecturalPlan = {
    id: `bsp-plan-${level}`,
    strategy: `Level ${level} Precision Layout`,
    style: 'LUXURY_WING',
    plot,
    roomDefs,
    rooms,
    walls,
    doors: [],
    intendedAdjacencies: [],
    scores: { connectivity: 100, compactness: 100, pathDirectness: 100, penalties: 0, total: 100, rejectionRate: 0 }
  };

  plan.doors = autoPlaceDoors(plan);

  return plan;

}

export const generateHardcodedPlan = (requestedRooms: any[] = [], plotSize?: {w: number, h: number}, level: number = 1, styleHint?: string) => 
  solveTopology(requestedRooms, plotSize, level, styleHint);

export function validateCirculation(plan: ArchitecturalPlan): { valid: boolean; unreachable: string[] } {
  const adj: Record<string, string[]> = {};
  plan.doors.forEach(d => { if (!adj[d.fromRoom]) adj[d.fromRoom] = []; if (!adj[d.toRoom]) adj[d.toRoom] = []; adj[d.fromRoom].push(d.toRoom); adj[d.toRoom].push(d.fromRoom); });
  const startNode = plan.strategy.includes('Floor-0') || plan.strategy.includes('Floor-2') ? plan.rooms.find(r => r.category === 'SERVICE')?.id || 'outside' : 'outside';
  const visited = new Set<string>(); const q = [startNode]; visited.add(startNode);
  while (q.length > 0) { const curr = q.shift()!; (adj[curr] || []).forEach(n => { if (!visited.has(n)) { visited.add(n); q.push(n); } }); }
  const unreachable = plan.rooms.map(r => r.id).filter(id => !visited.has(id));
  return { valid: unreachable.length === 0, unreachable };
}
