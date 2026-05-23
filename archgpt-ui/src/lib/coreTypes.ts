export type StructureType =
  | "house"
  | "villa"
  | "apartment"
  | "office"
  | "clinic"
  | "school"
  | "retail"
  | "restaurant"
  | "warehouse"
  | "mixed-use"
  | "studio"
  | "temple";

export type RoomType =
  | "bedroom"
  | "master_bedroom"
  | "guest_bedroom"
  | "living_room"
  | "family_room"
  | "dining_room"
  | "kitchen"
  | "breakfast_nook"
  | "conference_room"
  | "director_cabin"
  | "meeting_room"
  | "private_cabin"
  | "open_office"
  | "workstation"
  | "reception"
  | "waiting_area"
  | "laboratory"
  | "classroom"
  | "clinic_room"
  | "shop_floor"
  | "retail_space"
  | "loading_bay"
  | "storage_bay"
  | "service_core"
  | "mechanical_room"
  | "bathroom"
  | "toilet"
  | "staircase"
  | "foyer"
  | "lobby"
  | "corridor"
  | "balcony"
  | "terrace"
  | "courtyard"
  | "parking"
  | "utility"
  | "storage"
  | "office"
  | "reception"
  | "waiting_area"
  | "open_office"
  | "meeting_room"
  | "conference_room"
  | "director_cabin"
  | "private_cabin"
  | "workstation"
  | "pantry"
  | "server_room"
  | "classroom"
  | "laboratory"
  | "clinic_room"
  | "consultation_room"
  | "retail_space"
  | "shop_floor"
  | "loading_bay"
  | "storage_bay"
  | "service_core"
  | "mechanical_room"
  | "dining_hall"
  | "breakfast_nook"
  | "multipurpose_room"
  | "other";

export type Room = {
  id: string;
  type: RoomType;
  label?: string;
  width: number;
  height: number;
  x: number;
  y: number;
  floor: number;
  connections: string[];
  metadata?: Record<string, unknown>;
};

export type ConstraintKind =
  | "adjacency"
  | "circulation"
  | "accessibility"
  | "zoning"
  | "plot"
  | "height"
  | "capacity"
  | "custom";

export type Constraint = {
  id: string;
  kind: ConstraintKind;
  description: string;
  roomIds?: string[];
  floor?: number;
  severity?: "low" | "medium" | "high";
  metadata?: Record<string, unknown>;
};

export type HouseIR = {
  version: string;
  rooms: Room[];
  constraints: Constraint[];
  metadata: {
    style?: string;
    floors: number;
    plotWidth: number;
    plotHeight: number;
    structureType?: StructureType;
    title?: string;
  };
};

export type StructureFloor = {
  level: string;
  rooms?: Room[];
  spaces?: string[];
  core?: string[];
};

export type StructureSpec = {
  id?: string;
  name?: string;
  structureType?: StructureType;
  program?: StructureType;
  floors?: StructureFloor[];
  notes?: string[];
};