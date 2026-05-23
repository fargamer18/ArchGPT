import type { Room } from "./coreTypes";

export type RoomGraphEdge = {
  sourceId: string;
  targetId: string;
};

export type RoomGraphValidation = {
  reachable: boolean;
  connectedComponents: string[][];
  unreachableRoomIds: string[];
  errors: string[];
};

function uniqueRoomList(rooms: Room[]) {
  const seen = new Set<string>();
  return rooms.filter((room) => {
    if (seen.has(room.id)) return false;
    seen.add(room.id);
    return true;
  });
}

function roomName(room: Room) {
  return room.label || room.metadata?.displayName || room.id;
}

function pickTraversalRoot(rooms: Room[]) {
  const preferredPatterns: Array<[RegExp, string]> = [
    [/foyer|entry/, "foyer"],
    [/lobby|reception/, "lobby"],
    [/corridor|passage/, "corridor"],
    [/stair|core/, "staircase"],
    [/living|hall|lounge/, "living room"],
  ];

  for (const [pattern] of preferredPatterns) {
    const match = rooms.find((room) => pattern.test(`${room.label || ""} ${room.type}`));
    if (match) return match;
  }

  return rooms[0] || null;
}

export function buildRoomGraph(rooms: Room[]) {
  const nodes = uniqueRoomList(rooms);
  const roomById = new Map(nodes.map((room) => [room.id, room] as const));
  const edges: RoomGraphEdge[] = [];
  const adjacency = new Map<string, Set<string>>();

  nodes.forEach((room) => {
    adjacency.set(room.id, new Set<string>());
  });

  nodes.forEach((room) => {
    const connections = Array.isArray(room.connections) ? room.connections : [];

    connections.forEach((targetId) => {
      if (!roomById.has(targetId)) return;

      adjacency.get(room.id)!.add(targetId);
      adjacency.get(targetId)!.add(room.id);

      const pairKey = [room.id, targetId].sort().join("::");
      if (!edges.some((edge) => [edge.sourceId, edge.targetId].sort().join("::") === pairKey)) {
        edges.push({ sourceId: room.id, targetId });
      }
    });
  });

  return { nodes, edges, adjacency };
}

export function areConnected(roomA: Room, roomB: Room): boolean {
  return Array.isArray(roomA.connections) && roomA.connections.includes(roomB.id)
    ? true
    : Array.isArray(roomB.connections) && roomB.connections.includes(roomA.id);
}

export function bfs(rooms: Room[], startId: string) {
  const graph = buildRoomGraph(rooms);
  const visited = new Set<string>();
  const order: string[] = [];
  const queue: string[] = [];

  if (!graph.adjacency.has(startId)) {
    return order;
  }

  visited.add(startId);
  queue.push(startId);

  while (queue.length > 0) {
    const current = queue.shift()!;
    order.push(current);

    for (const neighbor of graph.adjacency.get(current) || []) {
      if (visited.has(neighbor)) continue;
      visited.add(neighbor);
      queue.push(neighbor);
    }
  }

  return order;
}

export function dfs(rooms: Room[], startId: string) {
  const graph = buildRoomGraph(rooms);
  const visited = new Set<string>();
  const order: string[] = [];

  function visit(roomId: string) {
    if (visited.has(roomId) || !graph.adjacency.has(roomId)) return;
    visited.add(roomId);
    order.push(roomId);

    for (const neighbor of graph.adjacency.get(roomId) || []) {
      visit(neighbor);
    }
  }

  visit(startId);
  return order;
}

export function validateRoomGraph(rooms: Room[]): RoomGraphValidation {
  const graph = buildRoomGraph(rooms);
  const nodes = graph.nodes;
  const errors: string[] = [];
  const connectedComponents: string[][] = [];
  const visited = new Set<string>();
  const rootRoom = pickTraversalRoot(nodes);

  if (!rootRoom) {
    return {
      reachable: true,
      connectedComponents: [],
      unreachableRoomIds: [],
      errors,
    };
  }

  const rootTraversal = bfs(nodes, rootRoom.id);
  const rootTraversalSet = new Set(rootTraversal);

  nodes.forEach((room) => {
    const connections = Array.isArray(room.connections) ? room.connections : [];

    connections.forEach((targetId) => {
      if (targetId === room.id) {
        errors.push(`Room cannot connect to itself: ${room.id}.`);
      }

      if (!nodes.some((candidate) => candidate.id === targetId)) {
        errors.push(`Connection references nonexistent room: ${targetId}.`);
      }
    });
  });

  nodes.forEach((room) => {
    if (rootTraversalSet.has(room.id)) return;
    errors.push(`Disconnected room detected: ${room.id}`);
    errors.push(`${roomName(room)} unreachable from ${roomName(rootRoom)}.`);
  });

  for (const room of nodes) {
    if (visited.has(room.id)) continue;

    const component: string[] = [];
    const queue = [room.id];
    visited.add(room.id);

    while (queue.length > 0) {
      const current = queue.shift()!;
      component.push(current);

      for (const neighbor of graph.adjacency.get(current) || []) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        queue.push(neighbor);
      }
    }

    connectedComponents.push(component);
  }

  const unreachableRoomIds = nodes
    .map((room) => room.id)
    .filter((roomId) => !rootTraversalSet.has(roomId));

  if (connectedComponents.length > 1) {
    errors.push(`Disconnected graph: ${connectedComponents.length} components found.`);
  }

  rooms.forEach((room) => {
    const connections = Array.isArray(room.connections) ? room.connections : [];
    if (connections.length === 0) {
      errors.push(`Room ${room.label || room.id} has no connections.`);
    }
  });

  return {
    reachable: errors.length === 0 && connectedComponents.length <= 1,
    connectedComponents,
    unreachableRoomIds,
    errors,
  };
}