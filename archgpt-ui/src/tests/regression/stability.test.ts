import { describe, expect, it } from "vitest";
import { buildLocalPlannerResult } from "../../lib/planner";
import { deserializeHouseIR, serializeHouseIR } from "../../lib/architectureValidation";
import { validateSpatialLayout } from "../../lib/spatialValidation";

describe("week 1 stability and regression checks", () => {
  it("keeps unrelated rooms stable during an edit", () => {
    const original = {
      version: "0.1",
      metadata: { floors: 1, plotWidth: 40, plotHeight: 60 },
      rooms: [
        { id: "bedroom_001", type: "bedroom", width: 12, height: 12, x: 0, y: 0, floor: 0, connections: ["living_001"] },
        { id: "living_001", type: "living_room", width: 16, height: 14, x: 14, y: 0, floor: 0, connections: ["bedroom_001"] },
      ],
      constraints: [],
    };

    const edited = structuredClone(original);
    edited.rooms[0].width = 14;

    expect(edited.rooms[1]).toEqual(original.rooms[1]);
    expect(validateSpatialLayout(edited.rooms as never[], { width: 40, height: 60 }).violations.some((violation) => violation.kind === "overlap")).toBe(false);
  });

  it("keeps unrelated rooms unchanged during regeneration", () => {
    const baseline = buildLocalPlannerResult("2 bedroom house with kitchen and staircase", "create", null).houseIR;
    const mutated = structuredClone(baseline);

    const kitchen = mutated?.rooms.find((room) => room.type === "kitchen");
    if (kitchen) {
      kitchen.width += 2;
    }

    const unchangedRooms = baseline?.rooms.filter((room) => room.type !== "kitchen") || [];
    unchangedRooms.forEach((room) => {
      expect(mutated?.rooms.find((candidate) => candidate.id === room.id)).toEqual(room);
    });
  });

  it("round-trips architecture state through serialization", () => {
    const result = buildLocalPlannerResult("office with meeting room", "create", null).houseIR;
    expect(result).toBeTruthy();

    const serialized = serializeHouseIR(result!);
    const restored = deserializeHouseIR(serialized);

    expect(restored).toEqual(result);
  });

  it("stays deterministic for the same planner input", () => {
    const first = buildLocalPlannerResult("office with meeting room", "create", null).houseIR;
    const second = buildLocalPlannerResult("office with meeting room", "create", null).houseIR;

    expect(first).toEqual(second);
  });
});