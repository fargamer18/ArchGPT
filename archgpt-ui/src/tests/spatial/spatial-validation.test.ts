import { describe, expect, it } from "vitest";
import { roomsOverlap, validateSpatialLayout } from "../../lib/spatialValidation";

function room(
  id: string,
  type: string,
  label: string,
  x: number,
  y: number,
  width: number,
  height: number,
  metadata: Record<string, unknown> = {},
) {
  return { id, type: type as never, label, x, y, width, height, floor: 0, connections: [], metadata };
}

describe("week 1 spatial validation", () => {
  it("passes rooms that do not overlap", () => {
    const rooms = [
      room("living", "living_room", "Living", 0, 0, 12, 12),
      room("kitchen", "kitchen", "Kitchen", 14, 0, 10, 10),
    ];

    expect(roomsOverlap(rooms[0], rooms[1])).toBe(false);
    const result = validateSpatialLayout(rooms, { width: 40, height: 24 });
    expect(result.overlaps).toEqual([]);
  });

  it("detects overlapping rooms", () => {
    const rooms = [
      room("A", "living_room", "A", 0, 0, 20, 20),
      room("B", "kitchen", "B", 10, 10, 20, 20),
    ];

    const result = validateSpatialLayout(rooms, { width: 40, height: 60 });
    expect(result.violations.some((violation) => violation.description === "Room overlap detected between A and B")).toBe(true);
  });

  it("detects boundary overflow", () => {
    const rooms = [room("study", "office", "Study", 35, 0, 20, 12)];

    const result = validateSpatialLayout(rooms, { width: 40, height: 60 });
    expect(result.violations.some((violation) => violation.description === "Room exceeds plot boundary.")).toBe(true);
  });

  it("allows exact edge touch", () => {
    const rooms = [
      room("left", "living_room", "Left", 0, 0, 20, 20),
      room("right", "kitchen", "Right", 20, 0, 20, 20),
    ];

    const result = validateSpatialLayout(rooms, { width: 40, height: 40 });
    expect(result.overlaps).toEqual([]);
    expect(result.violations.some((violation) => violation.kind === "overlap")).toBe(false);
  });

  it("rejects negative coordinates", () => {
    const rooms = [room("bad", "bedroom", "Bedroom", -5, 0, 12, 12)];

    const result = validateSpatialLayout(rooms, { width: 40, height: 40 });
    expect(result.outOfBoundsRoomIds).toContain("bad");
  });

  it("rejects narrow corridors", () => {
    const rooms = [room("corridor", "corridor", "Corridor", 0, 0, 2, 12)];

    const result = validateSpatialLayout(rooms, { width: 40, height: 40 });
    expect(result.narrowCorridorRoomIds).toContain("corridor");
  });

  it("rejects undersized bedrooms", () => {
    const rooms = [room("bed", "bedroom", "Bedroom", 0, 0, 4, 4)];

    const result = validateSpatialLayout(rooms, { width: 40, height: 40 });
    expect(result.undersizedRoomIds).toContain("bed");
    expect(result.violations.some((violation) => violation.description === "Bedroom below minimum size")).toBe(true);
  });

  it("rejects insufficient staircase clearance", () => {
    const rooms = [room("stair", "staircase", "Staircase", 0, 0, 6, 10, { headClearanceFt: 6 })];

    const result = validateSpatialLayout(rooms, { width: 40, height: 40 });
    expect(result.violations.some((violation) => violation.kind === "staircase-clearance")).toBe(true);
  });

  it("rejects zero wall thickness", () => {
    const rooms = [room("wall", "service_core", "Wall Core", 0, 0, 8, 8, { wallThicknessFt: 0 })];

    const result = validateSpatialLayout(rooms, { width: 40, height: 40 });
    expect(result.violations.some((violation) => violation.kind === "wall-thickness")).toBe(true);
  });
});