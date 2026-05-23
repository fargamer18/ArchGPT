import { describe, expect, it } from "vitest";
import { buildLocalPlannerResult } from "../lib/planner";
import { areConnected, bfs, dfs, validateRoomGraph } from "../lib/roomGraph";
import { roomsOverlap, validateSpatialLayout } from "../lib/spatialValidation";
import { layoutProceduralRooms, type RoomSeed } from "../lib/deterministicLayout";

function seed(
  id: string,
  type: RoomSeed["type"],
  label: string,
  width: number,
  height: number,
  connections: string[] = [],
): RoomSeed {
  return { id, type, label, width, height, connections };
}

function room(id: string, type: RoomSeed["type"], label: string, x: number, y: number, width: number, height: number) {
  return { id, type, label, x, y, width, height, floor: 0, connections: [] };
}

describe("room graph", () => {
  it("detects adjacency and traverses connected rooms", () => {
    const foyer = room("foyer", "foyer", "Foyer", 0, 0, 8, 8);
    const hall = room("hall", "corridor", "Hallway", 8, 0, 4, 12);
    const bath = room("bath", "bathroom", "Bathroom", 12, 0, 6, 6);

    foyer.connections = [hall.id];
    hall.connections = [foyer.id, bath.id];
    bath.connections = [hall.id];

    expect(areConnected(foyer, hall)).toBe(true);
    expect(areConnected(foyer, bath)).toBe(false);
    expect(bfs([foyer, hall, bath], foyer.id)).toEqual(["foyer", "hall", "bath"]);
    expect(dfs([foyer, hall, bath], foyer.id)).toEqual(["foyer", "hall", "bath"]);

    const validation = validateRoomGraph([foyer, hall, bath]);
    expect(validation.reachable).toBe(true);
    expect(validation.errors).toEqual([]);
  });

  it("flags disconnected rooms as unreachable", () => {
    const foyer = room("foyer", "foyer", "Foyer", 0, 0, 8, 8);
    const hall = room("hall", "corridor", "Hallway", 8, 0, 4, 12);
    const bath = room("bath", "bathroom", "Bathroom", 12, 0, 6, 6);
    const garage = room("garage", "parking", "Garage", 20, 0, 12, 16);

    foyer.connections = [hall.id];
    hall.connections = [foyer.id, bath.id];
    bath.connections = [hall.id];

    const validation = validateRoomGraph([foyer, hall, bath, garage]);
    expect(validation.reachable).toBe(false);
    expect(validation.unreachableRoomIds).toContain("garage");
    expect(validation.errors.some((error) => /Garage unreachable from Foyer/i.test(error))).toBe(true);
  });
});

describe("spatial validation", () => {
  it("detects overlap, out-of-bounds, minimum size, and narrow corridors", () => {
    const rooms = [
      room("living", "living_room", "Living Room", 0, 0, 16, 14),
      room("kitchen", "kitchen", "Kitchen", 10, 8, 10, 10),
      room("bath", "bathroom", "Bathroom", 34, 8, 4, 4),
      room("corridor", "corridor", "Main Corridor", 2, 20, 3, 12),
      room("study", "office", "Study", 46, 2, 8, 8),
    ];

    expect(roomsOverlap(rooms[0], rooms[1])).toBe(true);
    expect(roomsOverlap(rooms[0], rooms[2])).toBe(false);

    const result = validateSpatialLayout(rooms, { width: 40, height: 24 });
    expect(result.overlaps).toEqual([{ roomAId: "living", roomBId: "kitchen" }]);
    expect(result.outOfBoundsRoomIds).toContain("study");
    expect(result.undersizedRoomIds).toContain("bath");
    expect(result.narrowCorridorRoomIds).toContain("corridor");
    expect(result.violations.some((violation) => violation.kind === "overlap")).toBe(true);
    expect(result.violations.some((violation) => violation.kind === "out-of-bounds")).toBe(true);
    expect(result.violations.some((violation) => violation.kind === "minimum-size")).toBe(true);
    expect(result.violations.some((violation) => violation.kind === "corridor-width")).toBe(true);
  });
});

describe("deterministic layout engine", () => {
  it("places office rooms by procedural adjacency rules", () => {
    const layout = layoutProceduralRooms(
      [
        seed("core", "staircase", "Core", 6, 10),
        seed("reception", "reception", "Reception", 10, 8),
        seed("open-office", "open_office", "Open Office", 16, 12),
        seed("meeting", "meeting_room", "Meeting Room", 12, 10),
        seed("director", "director_cabin", "Director Cabin", 10, 10),
        seed("pantry", "pantry", "Pantry", 6, 6),
        seed("toilet", "bathroom", "Toilet", 5, 5),
      ],
      { width: 72, height: 48 },
      { program: "office", floorIndex: 0 },
    );

    const byId = new Map(layout.map((room) => [room.id, room]));
    expect(layout).toHaveLength(7);
    expect(layout.every((room) => room.x >= 0 && room.y >= 0 && room.x + room.width <= 72 && room.y + room.height <= 48)).toBe(true);
    expect(layout.some((room, index) => layout.slice(index + 1).some((other) => roomsOverlap(room, other)))).toBe(false);
    expect((byId.get("reception")?.y ?? 0)).toBeLessThan((byId.get("open-office")?.y ?? 0));
    expect((byId.get("meeting")?.y ?? 0)).toBeGreaterThan((byId.get("reception")?.y ?? 0));
    expect((byId.get("pantry")?.x ?? 0)).toBeGreaterThanOrEqual(0);
    expect((byId.get("toilet")?.connections.length ?? 0)).toBeGreaterThan(0);
  });

  it("separates clinic waiting and consultation spaces", () => {
    const layout = layoutProceduralRooms(
      [
        seed("core", "service_core", "Service Core", 8, 10),
        seed("waiting", "waiting_area", "Waiting Area", 10, 8),
        seed("reception", "reception", "Reception", 10, 8),
        seed("consult", "clinic_room", "Consultation Room", 10, 10),
        seed("lab", "laboratory", "Lab", 12, 10),
        seed("staff", "utility", "Staff Room", 8, 8),
      ],
      { width: 64, height: 44 },
      { program: "clinic", floorIndex: 0 },
    );

    const byId = new Map(layout.map((room) => [room.id, room]));
    const waiting = byId.get("waiting");
    const consult = byId.get("consult");
    const lab = byId.get("lab");

    expect(waiting).toBeTruthy();
    expect(consult).toBeTruthy();
    expect(lab).toBeTruthy();
    expect(layout.some((room, index) => layout.slice(index + 1).some((other) => roomsOverlap(room, other)))).toBe(false);
    expect((waiting?.y ?? 0)).toBeLessThan((consult?.y ?? 0));
    expect((lab?.y ?? 0)).toBeGreaterThanOrEqual((consult?.y ?? 0) - 2);
    expect(layout.every((room) => room.x >= 0 && room.y >= 0 && room.x + room.width <= 64 && room.y + room.height <= 44)).toBe(true);
  });

  it("keeps mixed-use retail in front and residential deeper on the ground floor", () => {
    const layout = layoutProceduralRooms(
      [
        seed("retail", "retail_space", "Retail Bay", 14, 12),
        seed("shop", "shop_floor", "Shop Floor", 16, 14),
        seed("office", "open_office", "Office Suite", 12, 10),
        seed("living", "living_room", "Living Room", 16, 14),
        seed("bed", "bedroom", "Bedroom", 12, 12),
        seed("service", "service_core", "Service Core", 8, 10),
      ],
      { width: 72, height: 48 },
      { program: "mixed-use", floorIndex: 0 },
    );

    const byId = new Map(layout.map((room) => [room.id, room]));
    const retail = byId.get("retail");
    const shop = byId.get("shop");
    const living = byId.get("living");
    const bed = byId.get("bed");

    expect(retail).toBeTruthy();
    expect(shop).toBeTruthy();
    expect(living).toBeTruthy();
    expect(bed).toBeTruthy();
    expect((retail?.y ?? 0)).toBeLessThan((living?.y ?? 0));
    expect((shop?.y ?? 0)).toBeLessThan((bed?.y ?? 0));
    expect(layout.some((room, index) => layout.slice(index + 1).some((other) => roomsOverlap(room, other)))).toBe(false);
  });
});

describe("planner integration", () => {
  it("builds a HouseIR with graph and spatial constraints", () => {
    const result = buildLocalPlannerResult("office with 60x40 plot and meeting room", "create", null);

    expect(result.houseIR).toBeTruthy();
    expect(result.houseIR?.version).toBe("1.0.0");
    expect(result.houseIR?.rooms.length).toBeGreaterThan(0);
    expect(result.houseIR?.constraints.length).toBeGreaterThan(0);
    expect(result.houseIR?.metadata.structureType).toBe("office");
    expect(result.houseIR?.constraints.some((constraint) => /graph|spatial|adjacency/i.test(constraint.id) || /unreachable|overlap|out of bounds|minimum size|corridor/i.test(constraint.description))).toBe(true);
  });
});
