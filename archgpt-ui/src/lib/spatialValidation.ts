import type { Room } from "./coreTypes";

export type SpatialBounds = {
  width: number;
  height: number;
};

export type SpatialViolationKind =
  | "overlap"
  | "out-of-bounds"
  | "minimum-size"
  | "corridor-width"
  | "staircase-clearance"
  | "wall-thickness";

export type SpatialViolation = {
  kind: SpatialViolationKind;
  roomIds: string[];
  description: string;
  severity: "low" | "medium" | "high";
};

export type SpatialValidationResult = {
  violations: SpatialViolation[];
  overlaps: Array<{ roomAId: string; roomBId: string }>;
  outOfBoundsRoomIds: string[];
  undersizedRoomIds: string[];
  narrowCorridorRoomIds: string[];
};

const DEFAULT_MIN_ROOM_SIZE = 6;
const CORRIDOR_MIN_WIDTH = 4;

export function roomsOverlap(a: Room, b: Room): boolean {
  const epsilon = 0.001;
  return a.x < b.x + b.width - epsilon && a.x + a.width > b.x + epsilon && a.y < b.y + b.height - epsilon && a.y + a.height > b.y + epsilon;
}

function isInsideBounds(room: Room, bounds: SpatialBounds): boolean {
  return room.x >= 0 && room.y >= 0 && room.x + room.width <= bounds.width && room.y + room.height <= bounds.height;
}

function getMinimumSize(room: Room) {
  const type = String(room.type || "").toLowerCase();

  if (/staircase|corridor|lobby|foyer/.test(type)) {
    return 4;
  }
  if (/bathroom|toilet/.test(type)) {
    return 5;
  }
  if (/parking|loading_bay|storage_bay/.test(type)) {
    return 7;
  }
  if (/office|meeting_room|conference_room|retail_space|shop_floor|clinic_room|laboratory/.test(type)) {
    return 8;
  }

  return DEFAULT_MIN_ROOM_SIZE;
}

function displayName(room: Room) {
  return room.label || room.id;
}

function capitalizeType(type: string) {
  return type.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function isCorridorRoom(room: Room) {
  const label = String(room.label || "").toLowerCase();
  return room.type === "corridor" || /corridor|passage|hallway/.test(label);
}

export function validateSpatialLayout(rooms: Room[], bounds: SpatialBounds): SpatialValidationResult {
  const violations: SpatialViolation[] = [];
  const overlaps: Array<{ roomAId: string; roomBId: string }> = [];
  const outOfBoundsRoomIds: string[] = [];
  const undersizedRoomIds: string[] = [];
  const narrowCorridorRoomIds: string[] = [];

  for (let i = 0; i < rooms.length; i += 1) {
    const room = rooms[i];

    if (!isInsideBounds(room, bounds)) {
      outOfBoundsRoomIds.push(room.id);
      violations.push({
        kind: "out-of-bounds",
        roomIds: [room.id],
        description: "Room exceeds plot boundary.",
        severity: "high",
      });
    }

    const minSize = getMinimumSize(room);
    if (room.width < minSize || room.height < minSize) {
      undersizedRoomIds.push(room.id);
      violations.push({
        kind: "minimum-size",
        roomIds: [room.id],
        description: `${capitalizeType(String(room.type || "room"))} below minimum size`,
        severity: room.type === "bathroom" || room.type === "toilet" ? "medium" : "high",
      });
    }

    if (isCorridorRoom(room) && room.width < CORRIDOR_MIN_WIDTH) {
      narrowCorridorRoomIds.push(room.id);
      violations.push({
        kind: "corridor-width",
        roomIds: [room.id],
        description: `Corridor ${room.label || room.id} is narrower than ${CORRIDOR_MIN_WIDTH} ft.`,
        severity: "high",
      });
    }

    const metadata = room.metadata || {};
    const wallThickness = typeof metadata.wallThicknessFt === "number"
      ? metadata.wallThicknessFt
      : typeof metadata.wallThickness === "number"
        ? metadata.wallThickness
        : undefined;
    if (wallThickness !== undefined && wallThickness <= 0) {
      violations.push({
        kind: "wall-thickness",
        roomIds: [room.id],
        description: "Wall thickness must be positive.",
        severity: "high",
      });
    }

    const headClearance = typeof metadata.headClearanceFt === "number"
      ? metadata.headClearanceFt
      : typeof metadata.clearanceFt === "number"
        ? metadata.clearanceFt
        : undefined;
    if (room.type === "staircase" && headClearance !== undefined && headClearance < 7) {
      violations.push({
        kind: "staircase-clearance",
        roomIds: [room.id],
        description: "Staircase clearance insufficient.",
        severity: "high",
      });
    }

    for (let j = i + 1; j < rooms.length; j += 1) {
      const other = rooms[j];
      if (!roomsOverlap(room, other)) continue;

      overlaps.push({ roomAId: room.id, roomBId: other.id });
      violations.push({
        kind: "overlap",
        roomIds: [room.id, other.id],
        description: `Room overlap detected between ${displayName(room)} and ${displayName(other)}`,
        severity: "high",
      });
    }
  }

  return {
    violations,
    overlaps,
    outOfBoundsRoomIds,
    undersizedRoomIds,
    narrowCorridorRoomIds,
  };
}