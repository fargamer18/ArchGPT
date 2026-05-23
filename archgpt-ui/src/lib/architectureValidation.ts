import type { HouseIR, Room, RoomType } from "./coreTypes";

export type ValidationIssue = {
  severity: "error";
  code: string;
  message: string;
  rooms?: string[];
  path?: string;
};

export type ValidationResult = {
  valid: boolean;
  issues: ValidationIssue[];
};

const VALID_ROOM_TYPES: RoomType[] = [
  "bedroom",
  "master_bedroom",
  "guest_bedroom",
  "living_room",
  "family_room",
  "dining_room",
  "kitchen",
  "breakfast_nook",
  "conference_room",
  "director_cabin",
  "meeting_room",
  "private_cabin",
  "open_office",
  "workstation",
  "reception",
  "waiting_area",
  "laboratory",
  "classroom",
  "clinic_room",
  "consultation_room",
  "shop_floor",
  "retail_space",
  "loading_bay",
  "storage_bay",
  "service_core",
  "mechanical_room",
  "bathroom",
  "toilet",
  "staircase",
  "foyer",
  "lobby",
  "corridor",
  "balcony",
  "terrace",
  "courtyard",
  "parking",
  "utility",
  "storage",
  "office",
  "pantry",
  "server_room",
  "dining_hall",
  "multipurpose_room",
  "other",
];

const VALID_ROOM_TYPES_SET = new Set<string>(VALID_ROOM_TYPES);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function createIssue(code: string, message: string, rooms?: string[], path?: string): ValidationIssue {
  return { severity: "error", code, message, rooms, path };
}

function isNumeric(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isRoomLike(value: unknown): value is Partial<Room> & Record<string, unknown> {
  return isObject(value) && ("id" in value || "type" in value || "width" in value || "height" in value || "floor" in value || "connections" in value);
}

function isHouseLike(value: unknown): value is Record<string, unknown> {
  return isObject(value) && ("rooms" in value || "metadata" in value || "constraints" in value || "version" in value);
}

function validateRoomDraft(roomInput: unknown, index: number, knownRoomIds?: Set<string>) {
  const issues: ValidationIssue[] = [];

  if (!isRoomLike(roomInput)) {
    issues.push(createIssue("ROOM_INVALID_SHAPE", `Room entry at index ${index} is not an object.`));
    return issues;
  }

  const roomId = typeof roomInput.id === "string" ? roomInput.id.trim() : "";
  const roomType = typeof roomInput.type === "string" ? roomInput.type : "";

  if (!roomId) {
    issues.push(createIssue("ROOM_MISSING_ID", "Room missing required field: id", undefined, `rooms[${index}].id`));
  }

  if (!roomType || !VALID_ROOM_TYPES_SET.has(roomType)) {
    issues.push(createIssue("ROOM_INVALID_TYPE", `Invalid room type: ${roomType || String(roomInput.type ?? "")}`, roomId ? [roomId] : undefined, `rooms[${index}].type`));
  }

  if (!isNumeric(roomInput.width) || !isNumeric(roomInput.height) || roomInput.width <= 0 || roomInput.height <= 0) {
    issues.push(createIssue("ROOM_NON_POSITIVE_DIMENSIONS", "Room dimensions must be positive", roomId ? [roomId] : undefined, `rooms[${index}]`));
  }

  if (roomInput.floor !== undefined && (!isNumeric(roomInput.floor) || roomInput.floor < 0 || !Number.isInteger(roomInput.floor))) {
    issues.push(createIssue("ROOM_INVALID_FLOOR", "Invalid floor number", roomId ? [roomId] : undefined, `rooms[${index}].floor`));
  }

  const connections = Array.isArray(roomInput.connections) ? roomInput.connections : [];
  if (roomId && connections.length > 0 && knownRoomIds) {
    connections.forEach((targetId, connectionIndex) => {
      if (typeof targetId !== "string") {
        issues.push(createIssue("ROOM_INVALID_CONNECTION", "Connection references nonexistent room", [roomId], `rooms[${index}].connections[${connectionIndex}]`));
        return;
      }

      if (targetId === roomId) {
        issues.push(createIssue("ROOM_SELF_CONNECTION", "Room cannot connect to itself", [roomId], `rooms[${index}].connections[${connectionIndex}]`));
        return;
      }

      if (!knownRoomIds.has(targetId)) {
        issues.push(createIssue("ROOM_INVALID_CONNECTION", "Connection references nonexistent room", [roomId], `rooms[${index}].connections[${connectionIndex}]`));
      }
    });
  }

  return issues;
}

export function validateHouseIRDraft(input: unknown): ValidationResult {
  const issues: ValidationIssue[] = [];

  if (!isObject(input)) {
    return {
      valid: false,
      issues: [createIssue("IR_NOT_OBJECT", "Input must be an object")],
    };
  }

  if (isHouseLike(input)) {
    if (typeof input.version !== "string" || input.version.trim().length === 0) {
      issues.push(createIssue("IR_MISSING_VERSION", "Version section required", undefined, "version"));
    }

    if (!isObject(input.metadata)) {
      issues.push(createIssue("IR_MISSING_METADATA", "Metadata section required", undefined, "metadata"));
    } else {
      const metadata = input.metadata as Record<string, unknown>;
      if (!isNumeric(metadata.floors) || metadata.floors < 1) {
        issues.push(createIssue("IR_INVALID_FLOORS", "Metadata section required", undefined, "metadata.floors"));
      }
      if (!isNumeric(metadata.plotWidth) || metadata.plotWidth <= 0) {
        issues.push(createIssue("IR_INVALID_PLOT_WIDTH", "Metadata section required", undefined, "metadata.plotWidth"));
      }
      if (!isNumeric(metadata.plotHeight) || metadata.plotHeight <= 0) {
        issues.push(createIssue("IR_INVALID_PLOT_HEIGHT", "Metadata section required", undefined, "metadata.plotHeight"));
      }
    }

    if (!Array.isArray(input.rooms)) {
      issues.push(createIssue("IR_MISSING_ROOMS", "Rooms section required", undefined, "rooms"));
    } else {
      const rooms = input.rooms;
      const knownRoomIds = new Set<string>();

      rooms.forEach((roomInput, index) => {
        const roomIssues = validateRoomDraft(roomInput, index);
        roomIssues.forEach((issue) => issues.push(issue));

        if (isRoomLike(roomInput) && typeof roomInput.id === "string" && roomInput.id.trim()) {
          const roomId = roomInput.id.trim();
          if (knownRoomIds.has(roomId)) {
            issues.push(createIssue("ROOM_DUPLICATE_ID", "Duplicate room ID detected", [roomId], `rooms[${index}].id`));
          }
          knownRoomIds.add(roomId);
        }
      });

      rooms.forEach((roomInput, index) => {
        if (!isRoomLike(roomInput) || typeof roomInput.id !== "string" || !roomInput.id.trim()) return;
        const roomId = roomInput.id.trim();
        const connections = Array.isArray(roomInput.connections) ? roomInput.connections : [];

        connections.forEach((targetId, connectionIndex) => {
          if (typeof targetId !== "string") return;
          if (targetId === roomId) {
            return;
          }

          if (!knownRoomIds.has(targetId)) {
            issues.push(createIssue("ROOM_INVALID_CONNECTION", "Connection references nonexistent room", [roomId], `rooms[${index}].connections[${connectionIndex}]`));
          }
        });
      });
    }

    return {
      valid: issues.length === 0,
      issues,
    };
  }

  if (isRoomLike(input)) {
    issues.push(...validateRoomDraft(input, 0));
  } else {
    issues.push(createIssue("IR_UNKNOWN_SHAPE", "Input must be a HouseIR or Room-like object"));
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}

export function serializeHouseIR(ir: HouseIR) {
  return JSON.stringify(ir);
}

export function deserializeHouseIR(serialized: string): HouseIR {
  return JSON.parse(serialized) as HouseIR;
}