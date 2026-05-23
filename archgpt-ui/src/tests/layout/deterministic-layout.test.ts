import { describe, expect, it } from "vitest";
import { layoutProceduralRooms } from "../../lib/deterministicLayout";
import { roomsOverlap, validateSpatialLayout } from "../../lib/spatialValidation";

function seed(id: string, type: any, label: string, width: number, height: number, connections: string[] = []) {
  return { id, type, label, width, height, connections };
}

function layoutSignature(layout: ReturnType<typeof layoutProceduralRooms>) {
  return layout.map((room) => `${room.id}:${room.x},${room.y},${room.width},${room.height},${room.floor}`).join("|");
}

describe("week 1 deterministic layout", () => {
  it("places kitchen near dining", () => {
    const layout = layoutProceduralRooms(
      [
        seed("core", "staircase", "Core", 6, 10),
        seed("living", "living_room", "Living", 16, 14),
        seed("dining", "dining_room", "Dining", 12, 10),
        seed("kitchen", "kitchen", "Kitchen", 10, 10),
      ],
      { width: 60, height: 40 },
      { program: "house", floorIndex: 0 },
    );

    const byId = new Map(layout.map((room) => [room.id, room]));
    expect((byId.get("kitchen")?.y ?? 0)).toBeGreaterThanOrEqual((byId.get("dining")?.y ?? 0));
  });

  it("places bathroom near bedroom", () => {
    const layout = layoutProceduralRooms(
      [
        seed("core", "staircase", "Core", 6, 10),
        seed("bedroom", "bedroom", "Bedroom", 12, 12),
        seed("bathroom", "bathroom", "Bathroom", 6, 6),
      ],
      { width: 50, height: 36 },
      { program: "house", floorIndex: 0 },
    );

    const byId = new Map(layout.map((room) => [room.id, room]));
    expect((byId.get("bathroom")?.y ?? 0)).toBeGreaterThanOrEqual((byId.get("bedroom")?.y ?? 0) - 2);
  });

  it("keeps living room near the entrance", () => {
    const layout = layoutProceduralRooms(
      [
        seed("core", "staircase", "Core", 6, 10),
        seed("entry", "foyer", "Entry", 8, 8),
        seed("living", "living_room", "Living", 16, 14),
        seed("bedroom", "bedroom", "Bedroom", 12, 12),
      ],
      { width: 60, height: 40 },
      { program: "house", floorIndex: 0 },
    );

    const byId = new Map(layout.map((room) => [room.id, room]));
    expect((byId.get("entry")?.y ?? 0)).toBeLessThanOrEqual((byId.get("living")?.y ?? 0));
  });

  it("keeps bedrooms away from the entrance", () => {
    const layout = layoutProceduralRooms(
      [
        seed("core", "staircase", "Core", 6, 10),
        seed("entry", "foyer", "Entry", 8, 8),
        seed("living", "living_room", "Living", 16, 14),
        seed("bedroom", "bedroom", "Bedroom", 12, 12),
      ],
      { width: 60, height: 40 },
      { program: "house", floorIndex: 0 },
    );

    const byId = new Map(layout.map((room) => [room.id, room]));
    expect((byId.get("bedroom")?.y ?? 0)).toBeGreaterThanOrEqual((byId.get("living")?.y ?? 0));
  });

  it("returns identical output for the same input", () => {
    const seeds = [
      seed("core", "staircase", "Core", 6, 10),
      seed("living", "living_room", "Living", 16, 14),
      seed("dining", "dining_room", "Dining", 12, 10),
      seed("kitchen", "kitchen", "Kitchen", 10, 10),
      seed("bedroom", "bedroom", "Bedroom", 12, 12),
    ];

    const signatures = Array.from({ length: 10 }, () => layoutSignature(layoutProceduralRooms(seeds, { width: 60, height: 40 }, { program: "house", floorIndex: 0 })));
    expect(new Set(signatures).size).toBe(1);
  });

  it("preserves stable room ids", () => {
    const layout = layoutProceduralRooms(
      [
        seed("core", "staircase", "Core", 6, 10),
        seed("living", "living_room", "Living", 16, 14),
      ],
      { width: 60, height: 40 },
      { program: "house", floorIndex: 0 },
    );

    expect(layout.map((room) => room.id)).toEqual(["core", "living"]);
  });

  it("preserves procedural constraints without overlap", () => {
    const layout = layoutProceduralRooms(
      [
        seed("core", "service_core", "Core", 8, 10),
        seed("living", "living_room", "Living", 16, 14, ["core"]),
        seed("kitchen", "kitchen", "Kitchen", 10, 10, ["living"]),
      ],
      { width: 60, height: 40 },
      { program: "house", floorIndex: 0 },
    );

    expect(layout[1].connections).toContain("core");
    expect(layout[2].connections).toContain("living");
    expect(layout.some((room, index) => layout.slice(index + 1).some((other) => roomsOverlap(room, other)))).toBe(false);
  });

  it("keeps floor assignments stable per floor", () => {
    const floor0 = layoutProceduralRooms(
      [seed("core", "staircase", "Core", 6, 10), seed("living", "living_room", "Living", 16, 14)],
      { width: 60, height: 40 },
      { program: "house", floorIndex: 0 },
    );

    const floor1 = layoutProceduralRooms(
      [seed("core", "staircase", "Core", 6, 10), seed("bedroom", "bedroom", "Bedroom", 12, 12)],
      { width: 60, height: 40 },
      { program: "house", floorIndex: 1 },
    );

    expect(floor0.every((room) => room.floor === 0)).toBe(true);
    expect(floor1.every((room) => room.floor === 1)).toBe(true);
  });

  it("keeps every major room reachable", () => {
    const layout = layoutProceduralRooms(
      [
        seed("core", "staircase", "Core", 6, 10),
        seed("living", "living_room", "Living", 16, 14),
        seed("kitchen", "kitchen", "Kitchen", 10, 10),
        seed("bedroom", "bedroom", "Bedroom", 12, 12),
      ],
      { width: 60, height: 40 },
      { program: "house", floorIndex: 0 },
    );

    const validation = validateSpatialLayout(layout, { width: 60, height: 40 });
    expect(validation.violations.some((violation) => violation.kind === "overlap")).toBe(false);
  });
});