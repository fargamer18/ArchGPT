import { initBlueprints } from "./blueprints";
import type { Constraint, HouseIR, Room, RoomType, StructureFloor, StructureSpec, StructureType } from "./coreTypes";
import { 
  classifyHouseConcept, 
  formatHouseConcept, 
  formatFloorLevel,
  buildHouseQuestionFlow,
  type HouseDecision, 
  type HouseModifier, 
  type HouseArchetype 
} from "./houseTaxonomy";
import { buildHouseDsl } from "./houseDsl";
import { 
  getBlueprint, 
  hasBlueprint, 
  applyModifiers, 
  fitToPlot, 
  type ArchetypeBlueprint 
} from "./houseBlueprints";
import { areConnected, bfs, dfs, validateRoomGraph } from "./roomGraph";
import { validateSpatialLayout } from "./spatialValidation";
import { inferRoomTypeFromLabel, layoutProceduralRooms, type LayoutBounds, type RoomSeed } from "./deterministicLayout";

export type Message = { role: "user" | "bot"; content: string };

export type StructureProgram = StructureType;

export type HouseSpec = StructureSpec & {
  status?: string;
  request?: string;
  source?: "backend" | "local";
  program?: StructureProgram;
  structureType?: string;
  houseConcept?: HouseDecision;
  site?: {
    plotWidthFt?: number;
    plotDepthFt?: number;
    roadFacing?: string;
    mainEntranceFacing?: string;
  };
  building?: {
    totalStoreys?: number;
    style?: string;
  };
  facade?: {
    mainEntranceFacing?: string;
  };
  floors?: FloorPlan[];
  notes?: string[];
  questions?: string[];
};

export type FloorPlan = StructureFloor;

export type PlannerResult = {
  spec: HouseSpec;
  lawReview: LawReview | null;
  lawReviewError: string;
  dsl: string;
  semanticIR?: any; // ArchitecturalIR
  houseIR?: HouseIR;
  externalModels?: any[]; // Hybrid Workflow external models
  babylonCode?: string; // New: BabylonJS code for 3D generation
};

export type LawReview = {
  status?: string;
  riskLevel?: string;
  safeToProceed?: boolean;
  summary?: string;
  issues?: string[];
  recommendations?: string[];
};

export type PromptIntent = "create" | "modify" | "general";

export type LocalPlotDimensions = {
  plotWidthFt: number;
  plotDepthFt: number;
} | null;

export type StructureFeatures = {
  hasLift: boolean;
  hasBasement: boolean;
  hasCourtyard: boolean;
  hasDoubleHeight: boolean;
  hasCoveredParking: boolean;
  hasTerrace: boolean;
  hasArcadeRoom: boolean;
  hasVerandah: boolean;
  hasPool: boolean;
  hasHomeOffice: boolean;
};

export type FloorRoomPlacement = {
  roomIndex: number;
  space: string;
  x: number;
  y: number;
  width: number;
  height: number;
  category: string;
};

export type FloorRoom = Room;

function collectRoomsFromFloors(floors: FloorPlan[]) {
  return floors.flatMap((floor, floorIndex) => {
    if (Array.isArray(floor.rooms) && floor.rooms.length > 0) {
      return floor.rooms.map((room, roomIndex) => ({
        ...room,
        id: room.id || `f${floorIndex}-r${roomIndex}`,
        floor: Number.isFinite(room.floor) ? room.floor : floorIndex,
      }));
    }

    const spaces = Array.isArray(floor.spaces) ? floor.spaces : [];
    return buildRoomsFromSpaces(spaces, floorIndex);
  });
}

function buildHouseIR(spec: HouseSpec, floors: FloorPlan[]): HouseIR {
  const rooms = collectRoomsFromFloors(floors);
  const constraints: Constraint[] = [];
  const graphValidation = validateRoomGraph(rooms);
  const plotWidth = Number(spec.site?.plotWidthFt || 0);
  const plotHeight = Number(spec.site?.plotDepthFt || 0);
  const spatialValidation = plotWidth > 0 && plotHeight > 0
    ? validateSpatialLayout(rooms, { width: plotWidth, height: plotHeight })
    : validateSpatialLayout(rooms, {
        width: Math.max(...rooms.map((room) => room.x + room.width), 0),
        height: Math.max(...rooms.map((room) => room.y + room.height), 0),
      });

  rooms.forEach((room) => {
    const connectionIds = Array.isArray(room.connections) ? room.connections : [];
    connectionIds.forEach((targetId) => {
      constraints.push({
        id: `adj-${[room.id, targetId].sort().join("::")}`,
        kind: "adjacency",
        description: `${room.label || room.id} should remain connected to ${targetId}.`,
        roomIds: [room.id, targetId],
        floor: room.floor,
        severity: "low",
      });
    });

    if (room.type === "staircase" || room.type === "service_core") {
      constraints.push({
        id: `core-${room.id}`,
        kind: "circulation",
        description: `${room.label || room.id} must remain accessible across floors.`,
        roomIds: [room.id],
        floor: room.floor,
        severity: "medium",
      });
    }
  });

  if (!graphValidation.reachable) {
    graphValidation.connectedComponents.slice(1).forEach((component, index) => {
      constraints.push({
        id: `graph-disconnect-${index + 1}`,
        kind: "circulation",
        description: `Disconnected room cluster detected: ${component.join(", ")}.`,
        roomIds: component,
        severity: "high",
        metadata: {
          issue: "disconnected-rooms",
          unreachableRoomIds: graphValidation.unreachableRoomIds,
        },
      });
    });
  }

  graphValidation.errors.forEach((error, index) => {
    constraints.push({
      id: `graph-validation-${index + 1}`,
      kind: "custom",
      description: error,
      severity: "high",
      metadata: {
        issue: "graph-validation",
      },
    });
  });

  spatialValidation.violations.forEach((violation, index) => {
    constraints.push({
      id: `spatial-${violation.kind}-${index + 1}`,
      kind: violation.kind === "out-of-bounds" ? "plot" : violation.kind === "minimum-size" ? "capacity" : "custom",
      description: violation.description,
      roomIds: violation.roomIds,
      severity: violation.severity,
      metadata: {
        issue: violation.kind,
      },
    });
  });

  const graphStartId = rooms[0]?.id;
  const bfsOrder = graphStartId ? bfs(rooms, graphStartId) : [];
  const dfsOrder = graphStartId ? dfs(rooms, graphStartId) : [];

  if (bfsOrder.length > 0 || dfsOrder.length > 0) {
    constraints.push({
      id: "graph-traversal-summary",
      kind: "custom",
      description: `Graph traversal computed for ${rooms.length} rooms.`,
      roomIds: [...new Set([...bfsOrder, ...dfsOrder])],
      severity: "low",
      metadata: {
        bfsOrder,
        dfsOrder,
      },
    });
  }

  const firstRoom = rooms[0];
  const secondRoom = rooms[1];
  if (firstRoom && secondRoom) {
    constraints.push({
      id: "graph-adjacency-check",
      kind: areConnected(firstRoom, secondRoom) ? "adjacency" : "custom",
      description: areConnected(firstRoom, secondRoom)
        ? `${firstRoom.label || firstRoom.id} is directly connected to ${secondRoom.label || secondRoom.id}.`
        : `${firstRoom.label || firstRoom.id} is not directly connected to ${secondRoom.label || secondRoom.id}.`,
      roomIds: [firstRoom.id, secondRoom.id],
      severity: areConnected(firstRoom, secondRoom) ? "low" : "medium",
    });
  }

  return {
    version: "1.0.0",
    rooms,
    constraints,
    metadata: {
      style: spec.building?.style,
      floors: floors.length,
      plotWidth,
      plotHeight,
      structureType: spec.program,
      title: spec.structureType || spec.program || spec.houseConcept?.label || "structure",
    },
  };
}

function buildRoomsFromSpaces(spaces: string[], floorIndex: number, bounds?: LayoutBounds, context: Partial<LayoutContext> = {}) {
  const safeSpaces = spaces.length > 0 ? spaces : ["open space"];
  const layoutBounds = bounds || {
    width: Math.max(36, safeSpaces.length * 8),
    height: Math.max(28, safeSpaces.length * 6),
  };

  const seeds: RoomSeed[] = safeSpaces.map((space, index) => ({
    id: `f${floorIndex}-r${index}`,
    label: space,
    type: inferRoomTypeFromLabel(space),
    width: 0,
    height: 0,
    metadata: {
      source: "generated-from-spaces",
      order: index,
    },
  }));

  return layoutProceduralRooms(seeds, layoutBounds, {
    floorIndex,
    program: context.program,
    style: context.style,
    roadFacing: context.roadFacing,
  });
}

export function getRoomCategory(space: string) {
  const lower = String(space || "").toLowerCase();

  if (/arcade|game|recreation|entertainment|media/.test(lower)) {
    return "ENTERTAINMENT";
  }
  if (/living|family|hall|lounge|drawing|reception|lobby/.test(lower)) {
    return "SOCIAL";
  }
  if (/bed|master|bedroom|suite|guest|kids/.test(lower)) {
    return "PRIVATE";
  }
  if (/kitchen|dining|pantry|breakfast/.test(lower)) {
    return "KITCHEN";
  }
  if (/bath|powder|wash/.test(lower)) {
    return "WET AREA";
  }
  if (/balcony|terrace|open/.test(lower)) {
    return "OPEN TO SKY";
  }
  if (/utility|storage|service|pump|lobby|foyer|entry|study|office/.test(lower)) {
    return "SERVICE";
  }
  if (/courtyard|veranda|porch/.test(lower)) {
    return "SIT OUT";
  }

  return "SPACE";
}

export function buildRoomPlacements(
  floor: FloorPlan,
  aboveGroundIndex: number,
  planLeft: number,
  planTop: number,
  planWidth: number,
  planHeight: number,
  isVillaLike: boolean,
): FloorRoomPlacement[] {
  const spaces = Array.isArray(floor.spaces) && floor.spaces.length > 0 ? floor.spaces : ["open space"];
  const frameLeft = planLeft + 10;
  const frameTop = planTop + 10;
  const frameWidth = planWidth - 20;
  const frameHeight = planHeight - 20;

  const toPlacement = (roomIndex: number, space: string, template: { left: number; top: number; width: number; height: number }): FloorRoomPlacement => ({
    roomIndex,
    space,
    x: frameLeft + template.left * frameWidth,
    y: frameTop + template.top * frameHeight,
    width: template.width * frameWidth,
    height: template.height * frameHeight,
    category: getRoomCategory(space),
  });

  if (isVillaLike && aboveGroundIndex >= 0) {
    const villaTemplates: Array<Array<{ left: number; top: number; width: number; height: number }>> = [
      [
        { left: 0.00, top: 0.00, width: 0.22, height: 0.28 },
        { left: 0.22, top: 0.00, width: 0.16, height: 0.20 },
        { left: 0.38, top: 0.00, width: 0.34, height: 0.34 },
        { left: 0.72, top: 0.00, width: 0.28, height: 0.20 },
        { left: 0.22, top: 0.20, width: 0.30, height: 0.22 },
        { left: 0.52, top: 0.20, width: 0.22, height: 0.18 },
        { left: 0.74, top: 0.20, width: 0.14, height: 0.16 },
        { left: 0.88, top: 0.20, width: 0.12, height: 0.16 },
      ],
      [
        { left: 0.00, top: 0.00, width: 0.30, height: 0.30 },
        { left: 0.30, top: 0.00, width: 0.30, height: 0.30 },
        { left: 0.60, top: 0.00, width: 0.40, height: 0.30 },
        { left: 0.00, top: 0.32, width: 0.64, height: 0.24 },
        { left: 0.64, top: 0.32, width: 0.36, height: 0.24 },
      ],
    ];
    const template = villaTemplates[aboveGroundIndex % villaTemplates.length];
    return spaces.map((space, i) => toPlacement(i, space, template[i % template.length]));
  }

  const cols = spaces.length > 4 ? 3 : 2;
  return spaces.map((space, i) => toPlacement(i, space, {
    left: (i % cols) * (1/cols),
    top: Math.floor(i / cols) * (1/Math.ceil(spaces.length / cols)),
    width: 1/cols - 0.02,
    height: 1/Math.ceil(spaces.length / cols) - 0.02
  }));
}

// --- Inference Helpers ---

export function hasPositivePlotDimensions(spec: HouseSpec) {
  return (spec.site?.plotWidthFt || 0) > 0 && (spec.site?.plotDepthFt || 0) > 0;
}

export function inferLocalPlotDimensions(prompt: string, previousSpec: HouseSpec | null): LocalPlotDimensions {
  const dimensionMatch = prompt.match(/\b(\d{2,3})\s*(?:x|×)\s*(\d{2,3})\b/i);
  if (dimensionMatch) {
    return {
      plotWidthFt: Number(dimensionMatch[1]),
      plotDepthFt: Number(dimensionMatch[2]),
    };
  }

  const previousPlot = previousSpec && previousSpec.source !== "local" && hasPositivePlotDimensions(previousSpec)
    ? previousSpec.site
    : null;

  if (previousPlot) {
    return {
      plotWidthFt: previousPlot.plotWidthFt!,
      plotDepthFt: previousPlot.plotDepthFt!,
    };
  }

  return null;
}

export function requestHasFeature(prompt: string, featurePattern: RegExp, negatedPatterns: RegExp[] = []) {
  const normalizedPrompt = String(prompt || "");
  if (negatedPatterns.some((pattern) => pattern.test(normalizedPrompt))) {
    return false;
  }

  return featurePattern.test(normalizedPrompt);
}

export function inferLocalStoreys(prompt: string, previousSpec: HouseSpec | null, preferredStoreys = 2) {
  const gPlusMatch = prompt.match(/\bg\s*\+?\s*(\d+)\b/i);
  if (gPlusMatch) {
    return Math.max(1, Number(gPlusMatch[1]) + 1);
  }

  const storeyMatch = prompt.match(/\b(\d+)\s*(?:storey|story|floor|floors)\b/i);
  if (storeyMatch) {
    return Math.max(1, Number(storeyMatch[1]));
  }

  if (/\bduplex\b/i.test(prompt)) {
    return 2;
  }

  if (/\bbungalow\b/i.test(prompt)) {
    return 1;
  }

  if (/\bstudio\b|\b1\s*rk\b/i.test(prompt)) {
    return 1;
  }

  if (/\ba[-\s]?frame\b/i.test(prompt)) {
    return 1;
  }

  if (/\bfarmhouse\b/i.test(prompt)) {
    return 2;
  }

  if (/\btownhouse\b|\brow[-\s]?house\b/i.test(prompt)) {
    return Math.max(2, preferredStoreys || 2);
  }

  if (/\bvilla\b/i.test(prompt)) {
    return Math.max(3, preferredStoreys || 3);
  }

  if (/\bapartment\b/i.test(prompt)) {
    return Math.max(3, preferredStoreys || 4);
  }

  if (/\bmixed[-\s]?use\b/i.test(prompt)) {
    return Math.max(3, preferredStoreys || 3);
  }

  return previousSpec?.building?.totalStoreys || preferredStoreys || 2;
}

export function inferLocalStyle(prompt: string, previousSpec: HouseSpec | null, preferredStyle = "") {
  const styleRules: Array<[RegExp, string]> = [
    [/\bcontemporary\b/i, "contemporary"],
    [/\bmodern\b/i, "modern"],
    [/\bminimal\b/i, "minimal"],
    [/\bluxury\b/i, "luxury"],
    [/\btraditional\b/i, "traditional"],
    [/\bheritage\b/i, "heritage"],
    [/\bindian\b/i, "indian"],
    [/\ba[-\s]?frame\b/i, "a-frame"],
    [/\bfarmhouse\b/i, "farmhouse"],
    [/\bbungalow\b/i, "bungalow"],
    [/\btownhouse\b/i, "townhouse"],
    [/\brow[-\s]?house\b/i, "row-house"],
    [/\bduplex\b/i, "duplex"],
    [/\bstudio\b/i, "studio"],
    [/\b1\s*rk\b/i, "studio"],
    [/\bvilla\b/i, "villa"],
  ];

  for (const [pattern, style] of styleRules) {
    if (pattern.test(prompt)) {
      return style;
    }
  }

  if (preferredStyle) {
    return preferredStyle;
  }

  return previousSpec?.building?.style || "contemporary";
}

export function inferLocalFacing(prompt: string, previousSpec: HouseSpec | null) {
  const facingRules = ["north", "south", "east", "west"];
  for (const facing of facingRules) {
    if (new RegExp(`\\b${facing}\\b`, "i").test(prompt)) {
      return facing;
    }
  }

  return previousSpec?.site?.roadFacing || "north";
}

export function inferLocalParkingCars(prompt: string) {
  const parkingMatch = prompt.match(/parking\s*(?:for)?\s*(\d+)\s*cars?/i);
  if (parkingMatch) {
    return Math.max(1, Number(parkingMatch[1]));
  }

  if (/\btwo\s*cars?\b/i.test(prompt) || /\b2\s*cars?\b/i.test(prompt)) {
    return 2;
  }

  if (/\bone\s*car\b/i.test(prompt) || /\b1\s*car\b/i.test(prompt)) {
    return 1;
  }

  return 1;
}

export function inferLocalBedroomCount(prompt: string) {
  const bhkMatch = prompt.match(/\b(\d+)\s*bhk\b/i);
  if (bhkMatch) {
    return Math.max(1, Number(bhkMatch[1]));
  }

  const bedroomMatch = prompt.match(/\b(\d+)\s*bedroom\b/i);
  if (bedroomMatch) {
    return Math.max(1, Number(bedroomMatch[1]));
  }

  return 3;
}

export function inferLocalFeatures(prompt: string): StructureFeatures {
  return {
    hasLift: requestHasFeature(prompt, /\blift\b|\belevator\b/i, [/\bno\s+lift\b/i, /\bwithout\s+lift\b/i, /\blift[-\s]?free\b/i]),
    hasBasement: requestHasFeature(prompt, /\bbasement\b/i, [/\bno\s+basement\b/i, /\bwithout\s+basement\b/i, /\bbasement[-\s]?free\b/i, /\bexclude\s+basement\b/i]),
    hasCourtyard: requestHasFeature(prompt, /\bcourtyard\b/i, [/\bno\s+courtyard\b/i, /\bwithout\s+courtyard\b/i]),
    hasDoubleHeight: requestHasFeature(prompt, /\bdouble[-\s]?height\b/i, [/\bno\s+double[-\s]?height\b/i, /\bwithout\s+double[-\s]?height\b/i]),
    hasCoveredParking: requestHasFeature(prompt, /\bcovered\s+parking\b|\bstilt\s+parking\b/i, [/\bopen\s+parking\b/i, /\bno\s+parking\b/i]),
    hasTerrace: requestHasFeature(prompt, /\bterrace\b|\broof\s*deck\b|\brooftop\b/i, [/\bno\s+terrace\b/i, /\bwithout\s+terrace\b/i]),
    hasVerandah: requestHasFeature(prompt, /\bverandah\b|\bveranda\b|\bporch\b/i, [/\bno\s+verandah\b/i, /\bwithout\s+verandah\b/i]),
    hasPool: requestHasFeature(prompt, /\bpool\b/i, [/\bno\s+pool\b/i, /\bwithout\s+pool\b/i]),
    hasHomeOffice: requestHasFeature(prompt, /\bhome\s+office\b|\bworkspace\b|\bstudy\b/i, [/\bno\s+office\b/i, /\bwithout\s+office\b/i]),
    hasArcadeRoom: requestHasFeature(prompt, /\barcade\b|\bgame\s+room\b|\bgame\s+zone\b|\brecreation\s+room\b|\bentertainment\s+room\b|\bmedia\s+room\b/i, [/\bno\s+arcade\b/i, /\bwithout\s+arcade\b/i]),
  };
}

export function inferStructureProgram(prompt: string, style: string, previousProgram: StructureProgram | null = null, preferredProgram: StructureProgram | null = null): StructureProgram {
  const normalizedPrompt = String(prompt || "");
  const matchedProgram: Array<[RegExp, StructureProgram]> = [
    [/\bmixed[-\s]?use\b/i, "mixed-use"],
    [/\bapartment\b|\bflat\b|\bcondo\b|\bcondominium\b/i, "apartment"],
    [/\boffice\b|\bworkspace\b|\bcommercial\b|\bhead\s*office\b/i, "office"],
    [/\bclinic\b|\bhospital\b|\bmedical\b|\bdental\b|\bhealth\b/i, "clinic"],
    [/\bschool\b|\bcollege\b|\binstitute\b|\bclassroom\b|\blab\b/i, "school"],
    [/\bwarehouse\b|\bgodown\b|\bstorage\b|\bindustrial\b|\bfactory\b/i, "warehouse"],
    [/\bretail\b|\bshop\b|\bshowroom\b|\bstore\b|\bmercantile\b/i, "retail"],
    [/\brestaurant\b|\bcafe\b|\bdiner\b|\bbanquet\b|\bkitchen\b/i, "restaurant"],
    [/\btemple\b|\bmandir\b|\bshrine\b/i, "temple"],
    [/\bstudio\b|\bworkshop\b|\bart\s*studio\b/i, "studio"],
    [/\bvilla\b/i, "villa"],
    [/\bbungalow\b/i, "house"],
    [/\bhouse\b|\bhome\b|\bresidence\b/i, "house"],
  ];

  for (const [pattern, program] of matchedProgram) {
    if (pattern.test(normalizedPrompt)) {
      return program;
    }
  }

  const normalizedStyle = String(style || "").toLowerCase();
  if (normalizedStyle === "villa" || normalizedStyle === "luxury") {
    return "villa";
  }

  return preferredProgram || previousProgram || "house";
}

export function getStructureProgramLabel(program: StructureProgram) {
  switch (program) {
    case "mixed-use":
      return "Mixed use";
    case "retail":
      return "Retail";
    case "warehouse":
      return "Warehouse";
    case "restaurant":
      return "Restaurant";
    case "apartment":
      return "Apartment";
    case "office":
      return "Office";
    case "clinic":
      return "Clinic";
    case "school":
      return "School";
    case "temple":
      return "Temple";
    case "studio":
      return "Studio";
    case "villa":
      return "Villa";
    default:
      return "House";
  }
}

export function isBasementLevel(level: string) {
  return /basement/i.test(level);
}

export function getFloorBadge(level: string, index: number) {
  if (isBasementLevel(level)) return "B";
  if (index === 0) return "G";
  return String(index);
}

export function hasLiftCore(floors: FloorPlan[], requestText: string) {
  return floors.some((floor) => Array.isArray(floor.core) && floor.core.some((entry) => /lift/i.test(entry))) || /\blift\b|\belevator\b/i.test(requestText);
}

export function hasBasementFloor(floors: FloorPlan[], requestText: string) {
  return floors.some((floor) => isBasementLevel(floor.level)) || requestHasFeature(requestText, /\bbasement\b/i, [/\bno\s+basement\b/i, /\bwithout\s+basement\b/i, /\bbasement[-\s]?free\b/i, /\bexclude\s+basement\b/i]);
}

export function cloneFloors(floors: any[]): FloorPlan[] {
  return floors.map((floor, floorIndex) => {
    let spaces: string[] = [];
    if (Array.isArray(floor.spaces)) {
      spaces = [...floor.spaces];
    } else if (Array.isArray(floor.rooms)) {
      spaces = floor.rooms.map((room: any) => String(room.label || room.name || room.type || "room"));
    } else if (floor.rooms && typeof floor.rooms === "object") {
      // Convert rooms object { living: 1, kitchen: 1 } to ["living", "kitchen"]
      spaces = Object.keys(floor.rooms);
    }

    const rooms = Array.isArray(floor.rooms)
      ? floor.rooms.map((room: any, roomIndex: number) => ({
          ...room,
          id: room.id || `f${floorIndex}-r${roomIndex}`,
          type: room.type || inferRoomTypeFromLabel(room.label || room.name || room.type || "room"),
          label: room.label || room.name || room.type || `Room ${roomIndex + 1}`,
          width: Number(room.width ?? room.w ?? 0),
          height: Number(room.height ?? room.h ?? 0),
          x: Number(room.x ?? 0),
          y: Number(room.y ?? 0),
          floor: Number(room.floor ?? floorIndex),
          connections: Array.isArray(room.connections) ? [...room.connections] : [],
        }))
      : buildRoomsFromSpaces(spaces, floorIndex);

    return {
      ...floor,
      level: floor.level || "Unknown",
      spaces,
      rooms,
      core: floor.core ? [...floor.core] : undefined,
    };
  });
}

export function getFirstUnusedRoom(program: StructureProgram, floorLevel: string, existingSpaces: string[], bedroomCount: number) {
  const candidateRooms: Record<StructureProgram, string[]> = {
    house: ["guest room", "study / home office", "courtyard", "utility court", "puja room", "family lounge"],
    villa: ["courtyard", "double-height lounge", "study / library", "garden sit-out", "guest suite", "family lounge"],
    apartment: ["utility room", "balcony", "laundry", "store room", "guest bedroom", "home office"],
    office: ["meeting room", "open office", "conference room", "pantry", "records room", "focus pod"],
    clinic: ["consultation room", "waiting area", "pharmacy", "lab", "staff room", "recovery room"],
    school: ["classroom", "lab", "library", "staff room", "activity room", "computer lab"],
    retail: ["display zone", "cash counter", "stock room", "office", "trial room", "storage"],
    restaurant: ["dining", "prep kitchen", "pantry", "waiting lounge", "private dining", "wash area"],
    warehouse: ["packing zone", "dispatch bay", "inventory aisle", "office", "security room", "loading dock"],
    "mixed-use": ["retail bay", "office suite", "apartment unit", "services room", "storage", "terrace"],
    studio: ["workbench", "display wall", "meeting nook", "material library", "archive", "editing bay"],
    temple: ["mandap", "pradakshina", "prayer hall", "service room", "shoe rack", "store room"],
  };

  const rooms = [...(candidateRooms[program] || candidateRooms.house)];
  const existing = existingSpaces.map((space) => space.toLowerCase());

  if (/ground/i.test(floorLevel) && bedroomCount > 3) {
    rooms.unshift(`bedroom ${bedroomCount}`);
  }

  const nextRoom = rooms.find((room) => !existing.some((space) => space.includes(room.toLowerCase())));
  return nextRoom || `${getStructureProgramLabel(program).toLowerCase()} room`;
}

export function buildLocalFloors(storeys: number, parkingCars: number, features: StructureFeatures, style: string, program: StructureProgram, bedroomCount: number, plotWidthFt?: number, plotDepthFt?: number) {
  const core = features.hasLift ? ["stair core", "lift core"] : ["stair core"];
  const floors: FloorPlan[] = [];
  const isResidential = program === "house" || program === "villa" || program === "apartment" || program === "mixed-use";
  const isVillaStyle = program === "villa" || style === "villa" || style === "luxury";
  const isCountryStyle = style === "farmhouse" || style === "bungalow" || style === "a-frame";
  const bedroomRooms = Array.from({ length: Math.max(1, bedroomCount) }, (_, index) => (index === 0 ? "master bedroom" : `bedroom ${index + 1}`));
  const bedroomSlot = (index: number, fallback: string) => bedroomRooms[index] || fallback;
  const parkingLabel = features.hasCoveredParking ? `covered parking for ${parkingCars > 1 ? `${parkingCars} cars` : "1 car"}` : parkingCars > 1 ? `parking for ${parkingCars} cars` : "parking for 1 car";

  const basementSpacesByProgram: Record<StructureProgram, string[]> = {
    house: ["overflow parking", "storage", "utility", "pump room", "lift lobby"],
    villa: ["overflow parking", "storage", "utility", "home theatre", "lift lobby"],
    apartment: ["resident parking", "bike parking", "services", "trash room", "lift lobby"],
    office: ["archive", "server room", "services room", "pump room", "lift lobby"],
    clinic: ["diagnostic storage", "records archive", "services room", "lift lobby", "staff lounge"],
    school: ["stores", "archive", "services room", "lift lobby", "equipment room"],
    retail: ["stock room", "loading bay", "services room", "lift lobby", "secure storage"],
    restaurant: ["cold store", "dry store", "services room", "lift lobby", "prep storage"],
    warehouse: ["inventory aisles", "loading bay", "dispatch", "services room", "security room"],
    "mixed-use": ["parking", "storage", "services room", "lift lobby", "utility"],
    studio: ["material library", "archive", "services room", "display storage", "workroom"],
    temple: ["shoe storage", "offerings store", "services room", "lift lobby", "archive"],
  };

  const residentialGroundSpaces = [
    parkingLabel,
    features.hasCourtyard ? "entry courtyard" : "foyer / entry",
    features.hasDoubleHeight ? "double-height living" : "living room",
    isVillaStyle ? "family lounge" : "dining",
    bedroomSlot(3, "guest room"),
    "kitchen",
    "utility",
    "common powder room",
  ];

  const residentialFirstSpaces = [
    bedroomSlot(0, "master bedroom"),
    bedroomSlot(1, "bedroom 2"),
    bedroomSlot(2, "bedroom 3"),
    "family lounge",
    features.hasTerrace ? "terrace" : "balcony",
    "shared bath",
  ];

  const residentialSecondBaseSpaces = [
    bedroomSlot(3, "guest suite"),
    bedroomSlot(4, "bedroom 5"),
    "study / home office",
    features.hasTerrace ? "open terrace" : "balcony",
    "store room",
    "service wash area",
  ];
  const residentialSecondFlexRoom = getFirstUnusedRoom(program, "Second floor", residentialSecondBaseSpaces, bedroomCount);
  const residentialSecondSpaces = [
    residentialSecondBaseSpaces[0],
    residentialSecondBaseSpaces[1],
    residentialSecondFlexRoom,
    residentialSecondBaseSpaces[2],
    residentialSecondBaseSpaces[3],
    residentialSecondBaseSpaces[4],
    residentialSecondBaseSpaces[5],
  ];

  const programFloorSpaces: Record<StructureProgram, (floorIndex: number) => string[]> = {
    house: (floorIndex) => {
      if (floorIndex === 0) return residentialGroundSpaces;
      if (floorIndex === 1) return residentialFirstSpaces;
      if (floorIndex === 2) return residentialSecondSpaces;
      if (floorIndex === 3) return ["guest bedroom 2", "media room", "open terrace", "wash area"];
      if (floorIndex === 4) return ["home gym / yoga", "terrace garden", "servant room", "services"];
      if (floorIndex === 5) return ["overhead tank deck", "solar panel zone", "sky lounge", "services"];
      return ["multi-purpose room", "terrace garden", "solar zone", "services deck"];
    },
    villa: (floorIndex) => {
      if (floorIndex === 0) return [parkingLabel, "front veranda", features.hasCourtyard ? "courtyard" : "double-height lounge", "formal dining", "kitchen", "utility", "powder room"];
      if (floorIndex === 1) return [bedroomRooms[0], bedroomRooms[1] || "bedroom 2", "family lounge", features.hasArcadeRoom ? "arcade room" : "study / library", features.hasTerrace ? "terrace" : "balcony", "shared bath"];
      if (floorIndex === 2) return [bedroomRooms[2] || "guest suite", "study / library", features.hasTerrace ? "open terrace" : "balcony", "store room", "service wash area"];
      if (floorIndex === 3) return ["home theatre", "hobby room", "guest bedroom", "balcony"];
      if (floorIndex === 4) return ["bar lounge", "roof terrace", "infinity pool deck", "services"];
      if (floorIndex === 5) return ["sky deck", "observatory", "solar zone", "services"];
      return ["multi-purpose room", "terrace garden", "sky deck", "services deck"];
    },
    apartment: (floorIndex) => {
      if (floorIndex === 0) return [parkingLabel, "entry lobby", "security desk", "mail room", "lift lobby", "stair lobby"];
      if (floorIndex === 1) return ["unit living", "unit kitchen", "unit bedroom", "shared bath", "utility", features.hasTerrace ? "balcony" : "light well"];
      if (floorIndex === 2) return ["second unit living", "second unit kitchen", "second unit bedroom", "shared bath", "utility", features.hasTerrace ? "balcony" : "light well"];
      return ["repeat unit", "family lounge", "balcony", "store room", "services deck"];
    },
    office: (floorIndex) => {
      if (floorIndex === 0) return ["reception", "waiting lounge", "meeting room", "open office", "pantry", "restrooms"];
      if (floorIndex === 1) return ["open office", "private cabin", "conference room", "print room", "pantry", "restrooms"];
      if (floorIndex === 2) return ["board room", "focus room", "training room", "records room", "pantry", "restrooms"];
      return ["project room", "terrace break-out", "services deck", "server room"];
    },
    clinic: (floorIndex) => {
      if (floorIndex === 0) return ["reception", "waiting", "consultation", "pharmacy", "nurse station", "accessible toilet"];
      if (floorIndex === 1) return ["consultation room", "procedure room", "lab", "doctor room", "staff room", "restroom"];
      if (floorIndex === 2) return ["observation", "recovery", "records", "staff lounge", "balcony", "restroom"];
      return ["services room", "storage", "terrace", "mechanical"];
    },
    school: (floorIndex) => {
      if (floorIndex === 0) return ["admin lobby", "classroom", "activity room", "toilets", "staff room", "library"];
      if (floorIndex === 1) return ["classroom", "lab", "library", "computer lab", "toilets", "project room"];
      if (floorIndex === 2) return ["classroom", "seminar room", "store room", "activity terrace", "toilets", "staff room"];
      return ["assembly hall", "services deck", "terrace", "equipment room"];
    },
    retail: (floorIndex) => {
      if (floorIndex === 0) return ["display floor", "cash counter", "trial room", "stock room", "office", "wash room"];
      if (floorIndex === 1) return ["display mezzanine", "support office", "storage", "trial room", "wash room"];
      if (floorIndex === 2) return ["studio", "stock room", "balcony", "services room", "office"];
      return ["multi-purpose room", "terrace garden", "services deck"];
    },
    restaurant: (floorIndex) => {
      if (floorIndex === 0) return ["dining", "kitchen", "prep kitchen", "cashier", "wash area", "store room"];
      if (floorIndex === 1) return ["private dining", "banquet room", "pantry", "staff room", "wash area"];
      if (floorIndex === 2) return ["terrace dining", "open kitchen", "store room", "services deck", "wash area"];
      return ["multi-purpose room", "terrace garden", "services deck"];
    },
    warehouse: (floorIndex) => {
      if (floorIndex === 0) return ["loading bay", "storage aisles", "packing", "dispatch", "security", "office"];
      if (floorIndex === 1) return ["storage aisles", "packing", "inspection", "services room", "staff room"];
      if (floorIndex === 2) return ["mezzanine office", "services room", "archive", "balcony", "staff room"];
      return ["services deck", "storage", "maintenance"];
    },
    "mixed-use": (floorIndex) => {
      if (floorIndex === 0) return ["retail bay", "security", "parking", "lobby", "services room", "office"];
      if (floorIndex === 1) return ["office suite", "meeting room", "pantry", "restrooms", "balcony"];
      if (floorIndex === 2) return ["apartment living", "apartment kitchen", "bedroom", "bath", features.hasTerrace ? "terrace" : "balcony"];
      return ["multi-purpose room", "terrace garden", "services deck"];
    },
    studio: (floorIndex) => {
      if (floorIndex === 0) return ["workbench", "display wall", "meeting nook", "material library", "archive", "wash room"];
      if (floorIndex === 1) return ["editing bay", "meeting room", "store room", "balcony", "services room"];
      if (floorIndex === 2) return ["studio loft", "terrace", "services deck", "archive"];
      return ["multi-purpose room", "terrace garden", "services deck"];
    },
    temple: (floorIndex) => {
      if (floorIndex === 0) return ["mandap", "prayer hall", "shoe rack", "offerings counter", "services room", "wash area"];
      if (floorIndex === 1) return ["prayer gallery", "pradakshina", "storage", "staff room", "balcony"];
      if (floorIndex === 2) return ["quiet prayer room", "terrace", "services deck", "archive"];
      return ["multi-purpose room", "terrace garden", "services deck"];
    },
  };

  if (features.hasBasement) {
    const spaces = basementSpacesByProgram[program];
    floors.push({
      level: "Basement",
      spaces,
      rooms: buildRoomsFromSpaces(spaces, floors.length, plotWidthFt && plotDepthFt ? { width: plotWidthFt, height: plotDepthFt } : undefined, {
        program,
        style,
      }),
      core,
    });
  }

  for (let level = 0; level < storeys; level += 1) {
    const spaces = programFloorSpaces[program](level);
    floors.push({
      level: formatFloorLevel(level),
      spaces,
      rooms: buildRoomsFromSpaces(spaces, floors.length, plotWidthFt && plotDepthFt ? { width: plotWidthFt, height: plotDepthFt } : undefined, {
        program,
        style,
      }),
      core,
    });
  }

  if (isResidential && style === "villa" && floors.length > 0) {
    const groundFloor = floors.find((floor) => /ground/i.test(floor.level));
    if (groundFloor && !groundFloor.spaces.some((space) => /courtyard/i.test(space)) && features.hasCourtyard) {
      groundFloor.spaces.splice(2, 0, "courtyard");
    }
  }

  if (isResidential && isCountryStyle && floors.length > 0) {
    const groundFloor = floors.find((floor) => /ground/i.test(floor.level));
    if (groundFloor && !groundFloor.spaces.some((space) => /verandah|porch/i.test(space))) {
      groundFloor.spaces.splice(1, 0, style === "bungalow" ? "front porch" : style === "a-frame" ? "covered deck" : "front verandah");
    }
  }

  return floors;
}

export function buildFloorsFromBlueprint(bp: ArchetypeBlueprint): FloorPlan[] {
  return bp.floors.map((floor, floorIndex) => {
    const spaces = floor.rooms.map((r) => r.name);

    return {
      level: floor.level,
      spaces,
      rooms: layoutProceduralRooms(
        floor.rooms.map((room, roomIndex) => ({
          id: `bp-${floorIndex}-${roomIndex}`,
          label: room.name,
          type: inferRoomTypeFromLabel(room.name),
          width: room.widthFt,
          height: room.depthFt,
          connections: room.adjacentTo || [],
          metadata: {
            category: room.category,
            anchor: room.anchor,
          },
        })),
        { width: bp.defaultPlot.widthFt, height: bp.defaultPlot.depthFt },
        { floorIndex },
      ),
      core: floor.core.length > 0 ? [...floor.core] : undefined,
    };
  });
}

export function buildLocalPlannerResult(prompt: string, intent: PromptIntent, previousSpec: HouseSpec | null): PlannerResult {
  // Ensure blueprints are registered
  initBlueprints();

  const houseConcept = classifyHouseConcept(prompt, previousSpec);
  const storeys = inferLocalStoreys(prompt, previousSpec, houseConcept.defaultStoreys);
  const style = inferLocalStyle(prompt, previousSpec, houseConcept.style);
  const plot = inferLocalPlotDimensions(prompt, previousSpec);
  const roadFacing = inferLocalFacing(prompt, previousSpec);
  const parkingCars = inferLocalParkingCars(prompt);
  const bedroomCount = inferLocalBedroomCount(prompt);
  const features = inferLocalFeatures(prompt);
  const program = inferStructureProgram(prompt, style, previousSpec?.program || null, houseConcept.program);
  const plotSpecified = Boolean(plot);
  const structureType = getStructureProgramLabel(program);
  const questionFlow = buildHouseQuestionFlow(houseConcept, {
    plotSpecified,
    hasLift: features.hasLift,
    hasBasement: features.hasBasement,
    hasCourtyard: features.hasCourtyard,
    hasDoubleHeight: features.hasDoubleHeight,
    hasCoveredParking: features.hasCoveredParking,
    hasTerrace: features.hasTerrace,
    hasVerandah: features.hasVerandah,
    hasPool: features.hasPool,
    hasHomeOffice: features.hasHomeOffice,
    bedroomCount,
    parkingCars,
  });

  // ── Blueprint path: use premade blueprint when available ──────
  let blueprintFloors: FloorPlan[] | null = null;
  let blueprintSource = "";
  let blueprintStoreys = storeys;
  let blueprintHasBasement = features.hasBasement;
  let blueprintHasLift = features.hasLift;
  if (hasBlueprint(houseConcept.archetype)) {
    let bp = getBlueprint(houseConcept.archetype)!;
    // Apply modifiers (lift, basement, courtyard, etc.)
    bp = applyModifiers(bp, houseConcept.modifiers);
    // Fit to user-provided plot dimensions
    if (plot) {
      bp = fitToPlot(bp, plot.plotWidthFt, plot.plotDepthFt);
    }
    blueprintFloors = buildFloorsFromBlueprint(bp);
    blueprintSource = `Premade ${bp.label} blueprint with ${bp.floors.length} floors, ${bp.floors.reduce((n, f) => n + f.rooms.length, 0)} rooms.`;
    // Override storeys/features from the blueprint
    const hasBasementFloor = bp.floors.some((f) => /basement/i.test(f.level));
    const aboveGroundFloors = bp.floors.filter((f) => !/basement/i.test(f.level)).length;
    blueprintStoreys = Math.max(storeys, aboveGroundFloors);
    blueprintHasBasement = blueprintHasBasement || hasBasementFloor;
    blueprintHasLift = blueprintHasLift || bp.floors.some((f) => f.core.includes("lift core"));
  }

  const spec: HouseSpec = {
    status: "editable plan + 3D model",
    request: prompt,
    source: "local",
    program,
    structureType,
    houseConcept,
    site: {
      roadFacing,
      mainEntranceFacing: roadFacing,
      ...(plot
        ? {
            plotWidthFt: plot.plotWidthFt,
            plotDepthFt: plot.plotDepthFt,
          }
        : {}),
    },
    building: {
      totalStoreys: blueprintStoreys,
      style,
    },
    facade: {
      mainEntranceFacing: roadFacing,
    },
    floors: blueprintFloors ?? buildLocalFloors(storeys, parkingCars, features, style, program, bedroomCount, plot?.plotWidthFt, plot?.plotDepthFt),
    notes: [
      `House decision tree branch: ${formatHouseConcept(houseConcept)}.`,
      houseConcept.summary,
      `Structure program inferred from the prompt: ${structureType}.`,
      "DSL is generated directly in the popup and rendered as an editable plan plus 3D model.",
      blueprintSource || "No premade blueprint available for this archetype; using generic floor generation.",
      plotSpecified
        ? `Plot size taken from your request: ${plot?.plotWidthFt} ft x ${plot?.plotDepthFt} ft.`
        : "Plot size was not provided, so the DSL-driven model keeps the footprint open.",
      features.hasBasement ? "Basement level is represented in the DSL and 3D model." : "No basement requested in the prompt.",
      program === "villa" ? "Villa massing uses stepped floors, a front portico, and lighter materials." : program === "apartment" ? "Apartment massing keeps stacked residential levels and a clear service core." : "Model keeps the local DSL simple and prompt-driven.",
      features.hasLift ? "Lift core runs through the stack in 3D." : "No lift requested in the prompt.",
      features.hasCourtyard ? "Courtyard is represented in the floor map." : "No courtyard requested in the prompt.",
      features.hasArcadeRoom ? "Arcade room is represented on the villa upper floor." : "No arcade room requested.",
      features.hasVerandah ? "Verandah or porch space is represented in the tree." : "No verandah or porch requested.",
      features.hasPool ? "Pool or water-court intent is tracked in the tree." : "No pool requested.",
      features.hasDoubleHeight ? "Double-height space is carried into the plan and 3D preview." : "No double-height space requested.",
      features.hasCoveredParking ? "Covered parking is shown on the ground level." : "Parking remains open/unspecified in the plan.",
      `Requested as a ${intent} prompt with an estimated ${bedroomCount} BHK layout.`,
    ],
    questions: questionFlow,
  };

  return {
    spec,
    lawReview: null,
    lawReviewError: "",
    dsl: buildHouseDsl(spec, spec.floors || []),
    houseIR: buildHouseIR(spec, spec.floors || []),
  };
}
