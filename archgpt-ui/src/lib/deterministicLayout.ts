import type { Room, RoomType } from "./coreTypes";
import { roomsOverlap } from "./spatialValidation";

export type LayoutBounds = {
  width: number;
  height: number;
};

export type RoomSeed = {
  id: string;
  type: RoomType;
  label: string;
  width: number;
  height: number;
  connections?: string[];
  metadata?: Record<string, unknown>;
};

export type LayoutContext = {
  floorIndex: number;
  style?: string;
  program?: string;
  roadFacing?: string;
};

type Side = "north" | "south" | "east" | "west";

const MIN_ROOM_WIDTH = 4;
const MIN_ROOM_HEIGHT = 4;
const STEP_DIVISOR = 12;

const TYPE_PRIORITY: Partial<Record<RoomType, number>> = {
  foyer: 0,
  lobby: 0,
  reception: 0,
  waiting_area: 0,
  staircase: 1,
  service_core: 1,
  corridor: 2,
  living_room: 3,
  family_room: 3,
  dining_room: 4,
  kitchen: 5,
  breakfast_nook: 5,
  office: 6,
  director_cabin: 6,
  private_cabin: 6,
  meeting_room: 6,
  conference_room: 6,
  open_office: 6,
  workstation: 6,
  shop_floor: 6,
  retail_space: 6,
  clinic_room: 6,
  laboratory: 6,
  bedroom: 7,
  master_bedroom: 7,
  guest_bedroom: 7,
  bathroom: 8,
  toilet: 8,
  utility: 8,
  storage: 8,
  pantry: 8,
  server_room: 8,
  mechanical_room: 8,
  loading_bay: 8,
  storage_bay: 8,
  parking: 8,
  terrace: 9,
  balcony: 9,
  courtyard: 9,
  dining_hall: 4,
  multipurpose_room: 6,
  other: 10,
};

const DEFAULT_SIZES: Record<RoomType, { width: number; height: number }> = {
  bedroom: { width: 12, height: 12 },
  master_bedroom: { width: 14, height: 14 },
  guest_bedroom: { width: 12, height: 12 },
  living_room: { width: 16, height: 14 },
  family_room: { width: 14, height: 12 },
  dining_room: { width: 12, height: 10 },
  kitchen: { width: 10, height: 10 },
  breakfast_nook: { width: 8, height: 8 },
  conference_room: { width: 12, height: 10 },
  director_cabin: { width: 10, height: 10 },
  meeting_room: { width: 10, height: 10 },
  private_cabin: { width: 10, height: 10 },
  open_office: { width: 16, height: 12 },
  workstation: { width: 12, height: 10 },
  reception: { width: 10, height: 8 },
  waiting_area: { width: 10, height: 8 },
  laboratory: { width: 12, height: 10 },
  classroom: { width: 12, height: 10 },
  clinic_room: { width: 10, height: 10 },
  shop_floor: { width: 16, height: 14 },
  retail_space: { width: 14, height: 12 },
  loading_bay: { width: 14, height: 10 },
  storage_bay: { width: 10, height: 10 },
  service_core: { width: 8, height: 10 },
  mechanical_room: { width: 8, height: 8 },
  bathroom: { width: 6, height: 6 },
  toilet: { width: 5, height: 5 },
  staircase: { width: 6, height: 10 },
  foyer: { width: 8, height: 8 },
  lobby: { width: 10, height: 8 },
  corridor: { width: 4, height: 12 },
  balcony: { width: 8, height: 4 },
  terrace: { width: 10, height: 6 },
  courtyard: { width: 12, height: 12 },
  parking: { width: 16, height: 18 },
  utility: { width: 8, height: 8 },
  storage: { width: 8, height: 8 },
  office: { width: 12, height: 10 },
  pantry: { width: 6, height: 6 },
  server_room: { width: 8, height: 8 },
  dining_hall: { width: 14, height: 12 },
  multipurpose_room: { width: 12, height: 12 },
  other: { width: 10, height: 8 },
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function roomCenter(room: Room) {
  return {
    x: room.x + room.width / 2,
    y: room.y + room.height / 2,
  };
}

function buildRoom(room: RoomSeed, x: number, y: number): Room {
  return {
    id: room.id,
    type: room.type,
    label: room.label,
    width: room.width,
    height: room.height,
    x,
    y,
    floor: 0,
    connections: [...(room.connections || [])],
    metadata: room.metadata ? { ...room.metadata } : undefined,
  };
}

function sizeFor(room: RoomSeed) {
  const defaults = DEFAULT_SIZES[room.type] || DEFAULT_SIZES.other;
  return {
    width: Math.max(MIN_ROOM_WIDTH, room.width || defaults.width),
    height: Math.max(MIN_ROOM_HEIGHT, room.height || defaults.height),
  };
}

function prioritizeRooms(rooms: RoomSeed[], context: LayoutContext) {
  return [...rooms].sort((a, b) => {
    const priorityDelta = priorityFor(a, context) - priorityFor(b, context);
    if (priorityDelta !== 0) return priorityDelta;
    return a.label.localeCompare(b.label);
  });
}

function isOfficeProgram(context: LayoutContext) {
  return context.program === "office";
}

function isClinicProgram(context: LayoutContext) {
  return context.program === "clinic";
}

function isMixedUseGroundFloor(context: LayoutContext) {
  return context.program === "mixed-use" && context.floorIndex === 0;
}

function priorityFor(room: RoomSeed, context: LayoutContext) {
  const base = TYPE_PRIORITY[room.type] ?? 50;

  if (isOfficeProgram(context)) {
    if (/reception|lobby|waiting/.test(room.type)) return 0;
    if (/open_office|workstation/.test(room.type)) return 2;
    if (/meeting_room|conference_room/.test(room.type)) return 3;
    if (/director_cabin|private_cabin/.test(room.type)) return 4;
    if (/pantry|utility|storage|service_core/.test(room.type)) return 7;
    if (/bathroom|toilet/.test(room.type)) return 8;
  }

  if (isClinicProgram(context)) {
    if (/reception|waiting_area/.test(room.type)) return 0;
    if (/clinic_room|consultation_room/.test(room.type)) return 2;
    if (/laboratory/.test(room.type)) return 3;
    if (/service_core|mechanical_room|utility|storage/.test(room.type)) return 7;
    if (/bathroom|toilet/.test(room.type)) return 8;
  }

  if (isMixedUseGroundFloor(context)) {
    if (/retail_space|shop_floor/.test(room.type)) return 0;
    if (/reception|lobby|waiting_area/.test(room.type)) return 1;
    if (/office|meeting_room|conference_room|open_office|workstation/.test(room.type)) return 2;
    if (/service_core|loading_bay|parking/.test(room.type)) return 7;
    if (/bedroom|master_bedroom|guest_bedroom|family_room|living_room/.test(room.type)) return 9;
  }

  return base;
}

function overlapsAny(candidate: Room, placed: Room[]) {
  return placed.some((room) => roomsOverlap(candidate, room));
}

function withinBounds(candidate: Room, bounds: LayoutBounds) {
  return candidate.x >= 0 && candidate.y >= 0 && candidate.x + candidate.width <= bounds.width && candidate.y + candidate.height <= bounds.height;
}

function dominantEdge(room: Room, bounds: LayoutBounds): Side {
  const center = roomCenter(room);
  const distances = {
    north: center.y,
    south: bounds.height - center.y,
    west: center.x,
    east: bounds.width - center.x,
  };

  return (Object.entries(distances).sort((a, b) => a[1] - b[1])[0][0] as Side);
}

function alignToEdge(room: RoomSeed, edge: Side, bounds: LayoutBounds) {
  const width = room.width;
  const height = room.height;

  switch (edge) {
    case "north":
      return buildRoom(room, clamp((bounds.width - width) / 2, 0, Math.max(0, bounds.width - width)), 0.5);
    case "south":
      return buildRoom(room, clamp((bounds.width - width) / 2, 0, Math.max(0, bounds.width - width)), clamp(bounds.height - height - 0.5, 0, Math.max(0, bounds.height - height)));
    case "east":
      return buildRoom(room, clamp(bounds.width - width - 0.5, 0, Math.max(0, bounds.width - width)), clamp((bounds.height - height) / 2, 0, Math.max(0, bounds.height - height)));
    case "west":
      return buildRoom(room, 0.5, clamp((bounds.height - height) / 2, 0, Math.max(0, bounds.height - height)));
  }
}

function coreEdgeForProgram(context: LayoutContext, placed: Room[], bounds: LayoutBounds): Side | null {
  if (!isOfficeProgram(context) && !isClinicProgram(context)) {
    return null;
  }

  const coreRoom = placed.find((room) => room.type === "staircase" || room.type === "service_core");
  return coreRoom ? dominantEdge(coreRoom, bounds) : null;
}

function shiftRoom(room: RoomSeed, base: Room, side: Side, gap = 0.5) {
  const width = room.width;
  const height = room.height;

  switch (side) {
    case "north":
      return buildRoom(room, base.x + (base.width - width) / 2, base.y - height - gap);
    case "south":
      return buildRoom(room, base.x + (base.width - width) / 2, base.y + base.height + gap);
    case "east":
      return buildRoom(room, base.x + base.width + gap, base.y + (base.height - height) / 2);
    case "west":
      return buildRoom(room, base.x - width - gap, base.y + (base.height - height) / 2);
  }
}

function placeRoomAdjacent(base: Room, room: RoomSeed, side: Side, gap = 0.5) {
  return shiftRoom(room, base, side, gap);
}

function preferredSides(room: RoomSeed, context: LayoutContext): Side[] {
  const label = room.label.toLowerCase();

  if (isOfficeProgram(context)) {
    if (/reception|lobby|waiting/.test(label)) return ["south", "east", "west", "north"];
    if (/open office|workstation/.test(label)) return ["south", "east", "north", "west"];
    if (/meeting|conference/.test(label)) return ["east", "south", "west", "north"];
    if (/director|private cabin/.test(label)) return ["north", "east", "west", "south"];
    if (/pantry|utility|storage/.test(label)) return ["west", "east", "south", "north"];
    if (/bath|toilet/.test(label)) return ["east", "west", "south", "north"];
  }

  if (isClinicProgram(context)) {
    if (/reception|waiting/.test(label)) return ["south", "east", "west", "north"];
    if (/consultation|clinic/.test(label)) return ["east", "south", "west", "north"];
    if (/laboratory|procedure/.test(label)) return ["west", "south", "east", "north"];
    if (/staff|service|storage|utility/.test(label)) return ["north", "west", "east", "south"];
    if (/bath|toilet/.test(label)) return ["east", "south", "west", "north"];
  }

  if (isMixedUseGroundFloor(context)) {
    if (/retail|shop/.test(label)) return ["south", "east", "west", "north"];
    if (/office|meeting|conference|workstation/.test(label)) return ["east", "south", "west", "north"];
    if (/living|bed|suite|family/.test(label)) return ["north", "east", "west", "south"];
    if (/service|loading|parking|storage/.test(label)) return ["west", "north", "east", "south"];
  }

  if (/kitchen|pantry/.test(label)) return ["east", "south", "west", "north"];
  if (/dining/.test(label)) return ["south", "east", "west", "north"];
  if (/living|lounge|family/.test(label)) return ["south", "east", "west", "north"];
  if (/bed|suite|guest|master/.test(label)) return ["north", "east", "west", "south"];
  if (/bath|toilet|utility|storage|service/.test(label)) return ["east", "south", "west", "north"];
  if (/office|reception|waiting|lobby/.test(label)) return ["south", "east", "west", "north"];
  if (/corridor|stair|core/.test(label)) return ["south", "north", "east", "west"];
  return ["south", "east", "west", "north"];
}

function preferredAnchorIds(room: RoomSeed, placed: Room[], context: LayoutContext) {
  const candidates: Array<RegExp> = [];
  const label = room.label.toLowerCase();

  if (isOfficeProgram(context)) {
    if (/reception|lobby|waiting/.test(label)) candidates.push(/foyer|entry|lobby|reception/i);
    if (/open office|workstation/.test(label)) candidates.push(/reception|waiting|lobby/i, /meeting|conference/i);
    if (/meeting|conference/.test(label)) candidates.push(/open office|workstation/i, /director|private cabin/i);
    if (/director|private cabin/.test(label)) candidates.push(/meeting|conference|open office/i);
    if (/pantry|utility|storage/.test(label)) candidates.push(/open office|corridor|core/i);
    if (/bath|toilet/.test(label)) candidates.push(/corridor|core|lobby/i);
  }

  if (isClinicProgram(context)) {
    if (/reception|waiting/.test(label)) candidates.push(/entry|foyer|lobby|reception/i);
    if (/consultation|clinic/.test(label)) candidates.push(/corridor|core/i, /service|storage/i);
    if (/laboratory|procedure/.test(label)) candidates.push(/consultation|clinic/i, /service|storage/i);
    if (/staff|service|storage|utility/.test(label)) candidates.push(/corridor|core/i);
    if (/bath|toilet/.test(label)) candidates.push(/waiting|reception|corridor/i);
  }

  if (isMixedUseGroundFloor(context)) {
    if (/retail|shop/.test(label)) candidates.push(/reception|lobby|foyer|entry/i, /office|workstation/i);
    if (/office|meeting|conference|workstation/.test(label)) candidates.push(/retail|shop|reception|lobby/i, /corridor|core/i);
    if (/living|bed|suite|family/.test(label)) candidates.push(/core|stair|corridor/i);
    if (/service|loading|parking|storage/.test(label)) candidates.push(/core|corridor/i);
  }

  if (/living|lounge|family/.test(label)) candidates.push(/foyer|entry|lobby|reception/i);
  if (/dining/.test(label)) candidates.push(/living|lounge|family/i, /kitchen|pantry/i);
  if (/kitchen|pantry/.test(label)) candidates.push(/dining/i, /utility|storage/i);
  if (/bed|suite|guest|master/.test(label)) candidates.push(/corridor|stair|lobby/i, /bath|toilet/i);
  if (/bath|toilet/.test(label)) candidates.push(/bed|suite|guest|master/i, /corridor|stair/i);
  if (/office|reception|waiting|lobby/.test(label)) candidates.push(/foyer|entry|reception|lobby/i);
  if (/stair|core/.test(label)) candidates.push(/lobby|corridor|foyer|living/i);
  if (/utility|storage|service|mechanical/.test(label)) candidates.push(/stair|core|corridor/i);

  return placed
    .filter((candidate) => candidates.some((pattern) => pattern.test(`${candidate.label} ${candidate.type}`)))
    .map((candidate) => candidate.id);
}

function tryPlaceAdjacent(room: RoomSeed, anchors: Room[], placed: Room[], bounds: LayoutBounds, context: LayoutContext) {
  for (const anchor of anchors) {
    for (const side of preferredSides(room, context)) {
      const candidate = placeRoomAdjacent(anchor, room, side);
      if (withinBounds(candidate, bounds) && !overlapsAny(candidate, placed)) {
        return candidate;
      }
    }
  }

  return null;
}

function zoneFor(room: RoomSeed, bounds: LayoutBounds) {
  const label = room.label.toLowerCase();
  const frontBand = Math.max(4, bounds.height * 0.18);
  const rearBand = Math.max(6, bounds.height * 0.28);
  const middleStart = frontBand;
  const middleEnd = Math.max(middleStart + 6, bounds.height - rearBand);

  if (/living|lounge|family|foyer|lobby|reception/.test(label)) {
    return { xMin: 0, xMax: bounds.width * 0.72, yMin: 0, yMax: frontBand };
  }
  if (/dining|kitchen|pantry/.test(label)) {
    return { xMin: bounds.width * 0.18, xMax: bounds.width * 0.95, yMin: frontBand * 0.5, yMax: middleEnd };
  }
  if (/bed|suite|guest|master/.test(label)) {
    return { xMin: bounds.width * 0.2, xMax: bounds.width * 0.98, yMin: middleStart, yMax: bounds.height };
  }
  if (/bath|toilet|utility|storage|service|mechanical/.test(label)) {
    return { xMin: bounds.width * 0.52, xMax: bounds.width, yMin: middleStart, yMax: bounds.height };
  }
  if (/office|workstation|meeting|conference|reception|waiting/.test(label)) {
    return { xMin: 0, xMax: bounds.width * 0.8, yMin: 0, yMax: middleEnd };
  }
  if (/stair|core|corridor/.test(label)) {
    return { xMin: bounds.width * 0.28, xMax: bounds.width * 0.72, yMin: bounds.height * 0.2, yMax: bounds.height * 0.8 };
  }

  return { xMin: 0, xMax: bounds.width, yMin: middleStart, yMax: bounds.height };
}

function zoneForRoom(room: RoomSeed, bounds: LayoutBounds, context: LayoutContext) {
  const baseZone = zoneFor(room, bounds);
  const label = room.label.toLowerCase();

  if (isOfficeProgram(context)) {
    if (/reception|lobby|waiting/.test(label)) {
      return { xMin: 0, xMax: bounds.width, yMin: 0, yMax: Math.max(6, bounds.height * 0.22) };
    }
    if (/open office|workstation/.test(label)) {
      return { xMin: bounds.width * 0.05, xMax: bounds.width * 0.95, yMin: bounds.height * 0.16, yMax: bounds.height * 0.68 };
    }
    if (/meeting|conference/.test(label)) {
      return { xMin: bounds.width * 0.38, xMax: bounds.width * 0.92, yMin: bounds.height * 0.14, yMax: bounds.height * 0.55 };
    }
    if (/director|private cabin/.test(label)) {
      return { xMin: bounds.width * 0.55, xMax: bounds.width * 0.98, yMin: bounds.height * 0.18, yMax: bounds.height * 0.55 };
    }
    if (/pantry|utility|storage/.test(label)) {
      return { xMin: bounds.width * 0.62, xMax: bounds.width, yMin: bounds.height * 0.5, yMax: bounds.height };
    }
  }

  if (isClinicProgram(context)) {
    if (/reception|waiting/.test(label)) {
      return { xMin: 0, xMax: bounds.width, yMin: 0, yMax: Math.max(6, bounds.height * 0.2) };
    }
    if (/consultation|clinic/.test(label)) {
      return { xMin: bounds.width * 0.12, xMax: bounds.width * 0.88, yMin: bounds.height * 0.18, yMax: bounds.height * 0.62 };
    }
    if (/laboratory|procedure/.test(label)) {
      return { xMin: bounds.width * 0.42, xMax: bounds.width, yMin: bounds.height * 0.42, yMax: bounds.height };
    }
    if (/staff|service|storage|utility/.test(label)) {
      return { xMin: bounds.width * 0.6, xMax: bounds.width, yMin: bounds.height * 0.48, yMax: bounds.height };
    }
  }

  if (isMixedUseGroundFloor(context)) {
    if (/retail|shop/.test(label)) {
      return { xMin: 0, xMax: bounds.width, yMin: 0, yMax: Math.max(8, bounds.height * 0.24) };
    }
    if (/office|meeting|conference|workstation/.test(label)) {
      return { xMin: bounds.width * 0.1, xMax: bounds.width * 0.78, yMin: bounds.height * 0.18, yMax: bounds.height * 0.62 };
    }
    if (/living|bed|suite|family/.test(label)) {
      return { xMin: bounds.width * 0.3, xMax: bounds.width, yMin: bounds.height * 0.45, yMax: bounds.height };
    }
    if (/service|loading|parking|storage/.test(label)) {
      return { xMin: bounds.width * 0.5, xMax: bounds.width, yMin: bounds.height * 0.32, yMax: bounds.height };
    }
  }

  return baseZone;
}

function scanPlacement(room: RoomSeed, placed: Room[], bounds: LayoutBounds, context: LayoutContext) {
  const zone = zoneForRoom(room, bounds, context);
  const step = Math.max(0.5, Math.min(bounds.width, bounds.height) / STEP_DIVISOR);
  const maxX = Math.max(zone.xMin, zone.xMax - room.width);
  const maxY = Math.max(zone.yMin, zone.yMax - room.height);

  for (let y = zone.yMin; y <= maxY; y += step) {
    for (let x = zone.xMin; x <= maxX; x += step) {
      const candidate = buildRoom(room, x, y);
      if (withinBounds(candidate, bounds) && !overlapsAny(candidate, placed)) {
        return candidate;
      }
    }
  }

  for (let y = 0; y <= Math.max(0, bounds.height - room.height); y += step) {
    for (let x = 0; x <= Math.max(0, bounds.width - room.width); x += step) {
      const candidate = buildRoom(room, x, y);
      if (withinBounds(candidate, bounds) && !overlapsAny(candidate, placed)) {
        return candidate;
      }
    }
  }

  return buildRoom(room, clamp(bounds.width - room.width, 0, bounds.width), clamp(bounds.height - room.height, 0, bounds.height));
}

function attachConnections(room: Room, targetIds: string[]) {
  const merged = new Set([...(room.connections || []), ...targetIds.filter(Boolean)]);
  room.connections = Array.from(merged);
}

export function inferRoomTypeFromLabel(label: string): RoomType {
  const lower = String(label || "").toLowerCase();

  if (/master/.test(lower)) return "master_bedroom";
  if (/guest/.test(lower) && /bed/.test(lower)) return "guest_bedroom";
  if (/bed/.test(lower)) return "bedroom";
  if (/living|lounge|family/.test(lower)) return "living_room";
  if (/dining/.test(lower)) return "dining_room";
  if (/kitchen/.test(lower)) return "kitchen";
  if (/pantry|breakfast/.test(lower)) return "breakfast_nook";
  if (/bath|powder|toilet|wash|restroom/.test(lower)) return "bathroom";
  if (/stair|lift/.test(lower)) return "staircase";
  if (/foyer|entry/.test(lower)) return "foyer";
  if (/lobby/.test(lower)) return "lobby";
  if (/reception/.test(lower)) return "reception";
  if (/corridor|passage/.test(lower)) return "corridor";
  if (/balcony/.test(lower)) return "balcony";
  if (/terrace|roof/.test(lower)) return "terrace";
  if (/courtyard/.test(lower)) return "courtyard";
  if (/parking|garage/.test(lower)) return "parking";
  if (/utility|service|mechanical/.test(lower)) return "utility";
  if (/storage|store room|archive/.test(lower)) return "storage";
  if (/office/.test(lower)) return "office";
  if (/meeting|conference/.test(lower)) return "meeting_room";
  if (/private cabin|director/.test(lower)) return "director_cabin";
  if (/classroom/.test(lower)) return "classroom";
  if (/clinic|consultation|procedure/.test(lower)) return "clinic_room";
  if (/retail|shop|display|cash|counter/.test(lower)) return "retail_space";
  if (/loading|bay/.test(lower)) return "loading_bay";
  if (/mechanical/.test(lower)) return "mechanical_room";
  if (/multi-purpose|multipurpose|activity|studio|workbench|hobby|media|gym|yoga/.test(lower)) return "multipurpose_room";

  return "other";
}

export function layoutProceduralRooms(seeds: RoomSeed[], bounds: LayoutBounds, context: LayoutContext): Room[] {
  const prepared = prioritizeRooms(
    seeds.map((seed, index) => ({
      ...seed,
      id: seed.id || `room-${context.floorIndex}-${index}`,
      label: seed.label || seed.id || `Room ${index + 1}`,
      ...sizeFor(seed),
    })),
    context,
  );

  const placed: Room[] = [];

  for (const seed of prepared) {
    const anchors = preferredAnchorIds(seed, placed, context).map((id) => placed.find((room) => room.id === id)).filter((room): room is Room => Boolean(room));
    const adjacent = tryPlaceAdjacent(seed, anchors, placed, bounds, context);

    let room = adjacent || scanPlacement(seed, placed, bounds, context);

    if (seed.type === "staircase" || seed.type === "service_core") {
      room = buildRoom(seed, clamp((bounds.width - seed.width) / 2, 0, bounds.width), clamp((bounds.height - seed.height) / 2, 0, bounds.height));
      room.width = Math.min(room.width, bounds.width * 0.18);
      room.height = Math.min(room.height, bounds.height * 0.24);
    }

    if (seed.type === "foyer" || seed.type === "reception" || seed.type === "lobby") {
      room.y = clamp(bounds.height * 0.08, 0, Math.max(0, bounds.height - room.height));
      room.x = clamp((bounds.width - room.width) / 2, 0, Math.max(0, bounds.width - room.width));
    }

    if (isOfficeProgram(context) && (/reception|lobby|waiting_area/.test(seed.type))) {
      room.y = clamp(bounds.height * 0.04, 0, Math.max(0, bounds.height - room.height));
    }

    if (isOfficeProgram(context) && (/open_office|workstation/.test(seed.type))) {
      room.y = clamp(bounds.height * 0.18, 0, Math.max(0, bounds.height - room.height));
      room.x = clamp(bounds.width * 0.08, 0, Math.max(0, bounds.width - room.width));
    }

    if (isOfficeProgram(context) && (/meeting_room|conference_room/.test(seed.type))) {
      room.y = clamp(bounds.height * 0.22, 0, Math.max(0, bounds.height - room.height));
      room.x = clamp(bounds.width * 0.42, 0, Math.max(0, bounds.width - room.width));

      const openOffice = placed.find((candidate) => /open_office|workstation/.test(candidate.type));
      if (openOffice) {
        room.y = Math.max(room.y, openOffice.y + openOffice.height + 0.5);
      }
    }

    if (isOfficeProgram(context) && (/director_cabin|private_cabin/.test(seed.type))) {
      room.y = clamp(bounds.height * 0.12, 0, Math.max(0, bounds.height - room.height));
      room.x = clamp(bounds.width * 0.62, 0, Math.max(0, bounds.width - room.width));
    }

    if (isClinicProgram(context) && (/reception|waiting_area/.test(seed.type))) {
      room.y = clamp(bounds.height * 0.04, 0, Math.max(0, bounds.height - room.height));
      room.x = clamp((bounds.width - room.width) / 2, 0, Math.max(0, bounds.width - room.width));
    }

    if (isClinicProgram(context) && (/clinic_room|consultation_room/.test(seed.type))) {
      room.y = clamp(bounds.height * 0.22, 0, Math.max(0, bounds.height - room.height));
      room.x = clamp(bounds.width * 0.12, 0, Math.max(0, bounds.width - room.width));
    }

    if (isClinicProgram(context) && (/laboratory/.test(seed.type))) {
      room.y = clamp(bounds.height * 0.48, 0, Math.max(0, bounds.height - room.height));
      room.x = clamp(bounds.width * 0.5, 0, Math.max(0, bounds.width - room.width));
    }

    if (isClinicProgram(context) && (/service_core|mechanical_room|utility|storage/.test(seed.type))) {
      room.x = clamp(bounds.width - room.width - bounds.width * 0.08, 0, Math.max(0, bounds.width - room.width));
      room.y = clamp(bounds.height - room.height - bounds.height * 0.08, 0, Math.max(0, bounds.height - room.height));
    }

    if (isMixedUseGroundFloor(context) && (/retail_space|shop_floor/.test(seed.type))) {
      room.y = clamp(bounds.height * 0.04, 0, Math.max(0, bounds.height - room.height));
      room.x = clamp(bounds.width * 0.04, 0, Math.max(0, bounds.width - room.width));
    }

    if (isMixedUseGroundFloor(context) && (/office|meeting_room|conference_room|open_office|workstation/.test(seed.type))) {
      room.y = clamp(bounds.height * 0.22, 0, Math.max(0, bounds.height - room.height));
      room.x = clamp(bounds.width * 0.18, 0, Math.max(0, bounds.width - room.width));
    }

    if (isMixedUseGroundFloor(context) && (/bedroom|master_bedroom|guest_bedroom|family_room|living_room/.test(seed.type))) {
      room.y = clamp(bounds.height * 0.54, 0, Math.max(0, bounds.height - room.height));
      room.x = clamp(bounds.width * 0.42, 0, Math.max(0, bounds.width - room.width));
    }

    if (isMixedUseGroundFloor(context) && (/service_core|loading_bay|parking|storage_bay|utility|storage/.test(seed.type))) {
      room.x = clamp(bounds.width - room.width - bounds.width * 0.08, 0, Math.max(0, bounds.width - room.width));
      room.y = clamp(bounds.height - room.height - bounds.height * 0.12, 0, Math.max(0, bounds.height - room.height));
    }

    if (isOfficeProgram(context) && (/bathroom|toilet|utility|storage|pantry|service_core|mechanical_room/.test(seed.type))) {
      const coreEdge = coreEdgeForProgram(context, placed, bounds);
      if (coreEdge) {
        room = alignToEdge(seed, coreEdge, bounds);
      }
    }

    if (/living_room|family_room/.test(seed.type)) {
      room.y = clamp(bounds.height * 0.12, 0, Math.max(0, bounds.height - room.height));
      room.x = clamp(bounds.width * 0.08, 0, Math.max(0, bounds.width - room.width));
    }

    if (/bedroom|master_bedroom|guest_bedroom/.test(seed.type)) {
      room.y = clamp(bounds.height * 0.55, 0, Math.max(0, bounds.height - room.height));
    }

    if (/kitchen|dining_room/.test(seed.type)) {
      room.y = clamp(bounds.height * 0.26, 0, Math.max(0, bounds.height - room.height));
    }

    if (/bathroom|toilet/.test(seed.type)) {
      room.width = Math.min(room.width, bounds.width * 0.12);
      room.height = Math.min(room.height, bounds.height * 0.12);
    }

    if (/utility|storage|mechanical_room|loading_bay|storage_bay/.test(seed.type)) {
      room.x = clamp(bounds.width - room.width - bounds.width * 0.06, 0, Math.max(0, bounds.width - room.width));
      room.y = clamp(bounds.height - room.height - bounds.height * 0.1, 0, Math.max(0, bounds.height - room.height));
    }

    if (isMixedUseGroundFloor(context) && (/living_room|family_room|bedroom|master_bedroom|guest_bedroom/.test(seed.type))) {
      room.y = clamp(bounds.height * 0.56, 0, Math.max(0, bounds.height - room.height));
      room.x = clamp(bounds.width * 0.34, 0, Math.max(0, bounds.width - room.width));
    }

    if (isMixedUseGroundFloor(context) && (/living_room|family_room|bedroom|master_bedroom|guest_bedroom/.test(seed.type))) {
      const retailFrontRooms = placed.filter((candidate) => /retail_space|shop_floor/.test(candidate.type));
      if (retailFrontRooms.length > 0) {
        const retailBottom = Math.max(...retailFrontRooms.map((candidate) => candidate.y + candidate.height));
        room.y = Math.max(room.y, retailBottom + 2);
      }
    }

    if (isClinicProgram(context) && (/consultation_room|clinic_room/.test(seed.type))) {
      const waitingRoom = placed.find((candidate) => /waiting_area|reception/.test(candidate.type));
      if (waitingRoom) {
        const verticalGap = waitingRoom.y + waitingRoom.height + 2;
        room.y = Math.max(room.y, verticalGap);
      }
    }

    if (isClinicProgram(context) && (/reception|waiting_area/.test(seed.type))) {
      const consultationRooms = placed.filter((candidate) => /consultation_room|clinic_room/.test(candidate.type));
      if (consultationRooms.length > 0) {
        const consultationTop = Math.min(...consultationRooms.map((candidate) => candidate.y));
        room.y = Math.min(room.y, Math.max(0, consultationTop - room.height - 2));
      }
    }

    if (!withinBounds(room, bounds) || overlapsAny(room, placed)) {
      const fallback = scanPlacement({
        ...seed,
        width: room.width,
        height: room.height,
        connections: room.connections,
        metadata: room.metadata,
      }, placed, bounds, context);

      room.x = fallback.x;
      room.y = fallback.y;
    }

    room.floor = context.floorIndex;
    room.connections = [...new Set([...(seed.connections || []), ...anchors.map((anchor) => anchor.id)])];

    if (placed.length > 0 && room.connections.length === 0) {
      const nearest = placed
        .map((candidate) => ({ candidate, distance: Math.hypot(roomCenter(candidate).x - roomCenter(room).x, roomCenter(candidate).y - roomCenter(room).y) }))
        .sort((a, b) => a.distance - b.distance)[0]?.candidate;

      if (nearest) {
        attachConnections(room, [nearest.id]);
        attachConnections(nearest, [room.id]);
      }
    } else {
      room.connections.forEach((targetId) => {
        const target = placed.find((candidate) => candidate.id === targetId);
        if (target) {
          attachConnections(target, [room.id]);
        }
      });
    }

    placed.push(room);
  }

  return placed;
}
