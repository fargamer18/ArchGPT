import { describe, expect, it } from "vitest";
import { areConnected, bfs, dfs, validateRoomGraph } from "../../lib/roomGraph";

function room(id: string, type: string, label: string, connections: string[] = []) {
  return {
    id,
    type: type as never,
    label,
    width: 10,
    height: 10,
    x: 0,
    y: 0,
    floor: 0,
    connections,
  };
}

describe("week 1 graph and topology", () => {
  it("accepts a valid connected graph", () => {
    const living = room("living_001", "living_room", "Living", ["dining_001"]);
    const dining = room("dining_001", "dining_room", "Dining", ["living_001", "kitchen_001"]);
    const kitchen = room("kitchen_001", "kitchen", "Kitchen", ["dining_001"]);

    expect(areConnected(living, dining)).toBe(true);
    expect(bfs([living, dining, kitchen], "living_001")).toEqual(["living_001", "dining_001", "kitchen_001"]);
    expect(dfs([living, dining, kitchen], "living_001")).toEqual(["living_001", "dining_001", "kitchen_001"]);

    const validation = validateRoomGraph([living, dining, kitchen]);
    expect(validation.reachable).toBe(true);
    expect(validation.errors).toEqual([]);
  });

  it("flags a disconnected room", () => {
    const living = room("living_001", "living_room", "Living", ["kitchen_001"]);
    const kitchen = room("kitchen_001", "kitchen", "Kitchen", ["living_001"]);
    const bedroom = room("bedroom_001", "bedroom", "Bedroom", []);

    const validation = validateRoomGraph([living, kitchen, bedroom]);
    expect(validation.reachable).toBe(false);
    expect(validation.unreachableRoomIds).toContain("bedroom_001");
    expect(validation.errors).toContain("Disconnected room detected: bedroom_001");
  });

  it("allows circular connectivity", () => {
    const a = room("A", "corridor", "A", ["B"]);
    const b = room("B", "corridor", "B", ["C"]);
    const c = room("C", "corridor", "C", ["A"]);

    const validation = validateRoomGraph([a, b, c]);
    expect(validation.reachable).toBe(true);
    expect(validation.errors).toEqual([]);
  });

  it("fails on invalid connection references", () => {
    const living = room("living_001", "living_room", "Living", ["ghost_room"]);

    const validation = validateRoomGraph([living]);
    expect(validation.reachable).toBe(false);
    expect(validation.errors.some((error) => error.includes("Connection references nonexistent room: ghost_room"))).toBe(true);
  });

  it("fails on self connections", () => {
    const living = room("living_001", "living_room", "Living", ["living_001"]);

    const validation = validateRoomGraph([living]);
    expect(validation.reachable).toBe(false);
    expect(validation.errors.some((error) => error.includes("Room cannot connect to itself: living_001."))).toBe(true);
  });
});