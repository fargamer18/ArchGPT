import { describe, expect, it } from "vitest";
import { validateHouseIRDraft } from "../../lib/architectureValidation";

describe("week 1 schema validation", () => {
  it("passes a valid minimal house", () => {
    const result = validateHouseIRDraft({
      version: "0.1",
      metadata: {
        floors: 1,
        plotWidth: 40,
        plotHeight: 60,
      },
      rooms: [
        {
          id: "living_001",
          type: "living_room",
          width: 20,
          height: 15,
          x: 0,
          y: 0,
          floor: 1,
          connections: [],
        },
      ],
      constraints: [],
    });

    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it("fails when a room id is missing", () => {
    const result = validateHouseIRDraft({ type: "bedroom" });

    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.message === "Room missing required field: id")).toBe(true);
  });

  it("fails when the room type is invalid", () => {
    const result = validateHouseIRDraft({
      id: "weird_room",
      type: "dragon_lair",
    });

    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.message === "Invalid room type: dragon_lair")).toBe(true);
  });

  it("fails on negative dimensions", () => {
    const result = validateHouseIRDraft({
      id: "room_001",
      type: "bedroom",
      width: -10,
      height: 12,
    });

    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.message === "Room dimensions must be positive")).toBe(true);
  });

  it("fails on duplicate room ids", () => {
    const result = validateHouseIRDraft({
      version: "0.1",
      metadata: {
        floors: 1,
        plotWidth: 40,
        plotHeight: 60,
      },
      rooms: [
        {
          id: "bedroom_001",
          type: "bedroom",
          width: 12,
          height: 12,
          x: 0,
          y: 0,
          floor: 0,
          connections: [],
        },
        {
          id: "bedroom_001",
          type: "bedroom",
          width: 12,
          height: 12,
          x: 14,
          y: 0,
          floor: 0,
          connections: [],
        },
      ],
      constraints: [],
    });

    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.message === "Duplicate room ID detected")).toBe(true);
  });

  it("fails on invalid floor numbers", () => {
    const result = validateHouseIRDraft({
      id: "room_002",
      type: "bedroom",
      width: 12,
      height: 12,
      floor: -1,
    });

    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.message === "Invalid floor number")).toBe(true);
  });

  it("fails when metadata is missing", () => {
    const result = validateHouseIRDraft({
      version: "0.1",
      rooms: [],
      constraints: [] as unknown[],
    });

    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.message === "Metadata section required")).toBe(true);
  });
});