"use client";

import { useCallback, useMemo, useState } from "react";
import { CadToolbar, HistoryTimeline } from "./CadToolbar";
import { FloorPlanCanvas, type CanvasRoom } from "./FloorPlanCanvas";
import { PropertyInspector } from "./PropertyInspector";
import { HouseModelViewport } from "./HouseModelViewport";
import {
  DEFAULT_CAD_STATE,
  type CadToolId,
  type CadToolMode,
  type CadToolState,
  type CadSelection,
  type CadHistoryEntry,
} from "../lib/cadTools";
import {
  type RoomBlueprint,
  type ArchetypeBlueprint,
  getBlueprint,
  hasBlueprint,
  applyModifiers,
  fitToPlot,
} from "../lib/houseBlueprints";
import { initBlueprints } from "../lib/blueprints";
import type { HouseArchetype, HouseModifier } from "../lib/houseTaxonomy";
import { generateHardcodedPlan } from "../lib/topologySolver";
import type { Room as CoreRoom } from "../lib/coreTypes";

// ── Props ────────────────────────────────────────────────────────
type CadWorkspaceProps = {
  archetype: HouseArchetype;
  modifiers: HouseModifier[];
  plotWidthFt?: number;
  plotDepthFt?: number;
  floorIndex: number;
  onFloorChange: (index: number) => void;
};

// ── Layout rooms from blueprint floor ────────────────────────────
function layoutRooms(
  blueprint: ArchetypeBlueprint,
  floorIndex: number,
  plotWidthFt?: number,
  plotDepthFt?: number,
): CanvasRoom[] {
  const floor = blueprint.floors[floorIndex];
  const plotSize =
    plotWidthFt && plotDepthFt ? { w: plotWidthFt, h: plotDepthFt } : undefined;

  // For all floors, drive the topology solver from the blueprint room definitions
  if (floor) {
    const requestedRooms = floor.rooms.map((r) => ({
      id: r.name.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
      name: r.name,
      category: r.category as 'SOCIAL' | 'PRIVATE' | 'WET' | 'SERVICE',
      dimensions: { w: r.widthFt, d: r.depthFt },
      level: floorIndex + 1
    }));
    const plan = generateHardcodedPlan(requestedRooms, plotSize, floorIndex + 1, archetype);
    return plan.rooms.map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      x: r.x,
      y: r.y,
      width: r.w,
      height: r.h,
      floorIndex,
      room: {
        id: r.id,
        type: r.category === "SOCIAL" ? "living_room" : r.category === "PRIVATE" ? "bedroom" : r.category === "WET" ? "bathroom" : r.category === "SERVICE" ? "utility" : "other",
        label: r.name,
        width: r.w,
        height: r.h,
        x: r.x,
        y: r.y,
        floor: floorIndex,
        connections: [],
      } satisfies CoreRoom,
      blueprint: {
        name: r.name,
        category: r.category,
        widthFt: r.w,
        depthFt: r.h,
        minWidthFt: Math.round(r.w * 0.7),
        minDepthFt: Math.round(r.h * 0.7),
        heightFt: 10,
        anchor: "center",
      },
    }));
  }

  // Fallback: no blueprint floor for this index — generic plan
  const plan = generateHardcodedPlan([], plotSize, floorIndex + 1, archetype);
  return plan.rooms.map((r) => ({
    id: r.id,
    name: r.name,
    category: r.category,
    x: r.x,
    y: r.y,
    width: r.w,
    height: r.h,
    floorIndex,
    room: {
      id: r.id,
      type: r.category === "SOCIAL" ? "living_room" : r.category === "PRIVATE" ? "bedroom" : r.category === "WET" ? "bathroom" : r.category === "SERVICE" ? "utility" : "other",
      label: r.name,
      width: r.w,
      height: r.h,
      x: r.x,
      y: r.y,
      floor: floorIndex,
      connections: [],
    } satisfies CoreRoom,
    blueprint: {
      name: r.name,
      category: r.category,
      widthFt: r.w,
      depthFt: r.h,
      minWidthFt: Math.round(r.w * 0.7),
      minDepthFt: Math.round(r.h * 0.7),
      heightFt: 10,
      anchor: "center",
    },
  }));
}

// ── Component ────────────────────────────────────────────────────
export function CadWorkspace({
  archetype,
  modifiers,
  plotWidthFt,
  plotDepthFt,
  floorIndex,
  onFloorChange,
}: CadWorkspaceProps) {
  // Initialise blueprints once on mount (idempotent call, guarded internally)
  useMemo(() => { initBlueprints(); }, []);

  const [toolState, setToolState] = useState<CadToolState>({ ...DEFAULT_CAD_STATE });
  const [selection, setSelection] = useState<CadSelection | null>(null);
  const [history, setHistory] = useState<CadHistoryEntry[]>([
    { id: 0, label: "Initial", timestamp: Date.now(), snapshot: "" },
  ]);
  const [historyIndex, setHistoryIndex] = useState(0);

  // Get and prepare blueprint
  const blueprint = useMemo(() => {
    let bp = getBlueprint(archetype);
    if (!bp) return null;
    bp = applyModifiers(bp, modifiers);
    if (plotWidthFt && plotDepthFt) {
      bp = fitToPlot(bp, plotWidthFt, plotDepthFt);
    }
    return bp;
  }, [archetype, modifiers, plotWidthFt, plotDepthFt]);

  // Layout rooms for current floor
  const [rooms, setRooms] = useState<CanvasRoom[]>(() =>
    blueprint ? layoutRooms(blueprint, floorIndex, plotWidthFt, plotDepthFt) : [],
  );

  // Compute topology (walls/doors) from the solver plan for the current floor
  const topology = useMemo(() => {
    if (!blueprint) return { walls: [], doors: [] };
    const floor = blueprint.floors[floorIndex];
    const requestedRooms = floor
      ? floor.rooms.map((r) => ({
          id: r.name.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
          name: r.name,
          category: r.category,
          dimensions: { w: r.widthFt, d: r.depthFt },
          level: floorIndex + 1
        }))
      : [];
    const plotSize =
      plotWidthFt && plotDepthFt ? { w: plotWidthFt, h: plotDepthFt } : undefined;
    return generateHardcodedPlan(requestedRooms, plotSize, floorIndex + 1, archetype);
  }, [blueprint, floorIndex, plotWidthFt, plotDepthFt]);

  // Re-layout when floor changes
  const handleFloorChange = useCallback(
    (idx: number) => {
      onFloorChange(idx);
      if (blueprint) {
        setRooms(layoutRooms(blueprint, idx, plotWidthFt, plotDepthFt));
        setSelection(null);
      }
    },
    [blueprint, onFloorChange, plotWidthFt, plotDepthFt],
  );

  // Selected room's blueprint data
  const selectedRoom = useMemo(() => {
    if (!selection) return null;
    return rooms.find((r) => r.id === selection.id)?.blueprint ?? null;
  }, [selection, rooms]);

  // ── Tool handlers ──────────────────────────────────────────
  const handleToolChange = (toolId: CadToolId) => {
    setToolState((prev) => ({ ...prev, activeTool: toolId, toolPhase: "idle" }));
  };

  const handleModeChange = (mode: CadToolMode) => {
    setToolState((prev) => ({ ...prev, mode, activeTool: "select", toolPhase: "idle" }));
  };

  const pushHistory = (label: string) => {
    const entry: CadHistoryEntry = {
      id: history.length,
      label,
      timestamp: Date.now(),
      snapshot: JSON.stringify(rooms),
    };
    setHistory((prev) => [...prev.slice(0, historyIndex + 1), entry]);
    setHistoryIndex((prev) => prev + 1);
  };

  const handleRoomMove = (roomId: string, x: number, y: number) => {
    setRooms((prev) => prev.map((r) => (r.id === roomId ? { ...r, x, y } : r)));
  };

  const handleRoomResize = (roomId: string, width: number, height: number) => {
    setRooms((prev) =>
      prev.map((r) =>
        r.id === roomId
          ? { ...r, width, height, blueprint: { ...r.blueprint, widthFt: width, depthFt: height } }
          : r,
      ),
    );
  };

  const handlePropertyChange = (key: string, value: string | number | boolean) => {
    if (!selection) return;
    setRooms((prev) =>
      prev.map((r) => {
        if (r.id !== selection.id) return r;
        const updated = { ...r, blueprint: { ...r.blueprint, [key]: value } };
        if (key === "widthFt") updated.width = value as number;
        if (key === "depthFt") updated.height = value as number;
        if (key === "category") updated.category = value as string;
        if (key === "name") updated.name = value as string;
        return updated;
      }),
    );
    pushHistory(`Edit ${key}`);
  };

  const handleHistoryJump = (index: number) => {
    const entry = history[index];
    if (entry?.snapshot) {
      try {
        setRooms(JSON.parse(entry.snapshot));
      } catch { /* ignore */ }
    }
    setHistoryIndex(index);
  };

  if (!blueprint) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500 text-sm">
        No blueprint available for <span className="text-purple-300 ml-1">{archetype}</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-[#080a11] rounded-2xl border border-purple-400/10 overflow-hidden">
      {/* ── Toolbar ── */}
      <CadToolbar
        toolState={toolState}
        onToolChange={handleToolChange}
        onModeChange={handleModeChange}
        onSnapToggle={() => setToolState((p) => ({ ...p, snapEnabled: !p.snapEnabled }))}
        onGridToggle={() => setToolState((p) => ({ ...p, gridVisible: !p.gridVisible }))}
        onConstraintsToggle={() => setToolState((p) => ({ ...p, constraintsVisible: !p.constraintsVisible }))}
        onDimensionsToggle={() => setToolState((p) => ({ ...p, dimensionsVisible: !p.dimensionsVisible }))}
      />

      {/* ── Floor tabs ── */}
      <div className="flex items-center gap-1 px-3 py-1.5 border-b border-white/5">
        {blueprint.floors.map((floor, i) => (
          <button
            key={floor.level}
            onClick={() => handleFloorChange(i)}
            className={`px-3 py-1 rounded text-[10px] font-medium uppercase tracking-wider transition border ${
              i === floorIndex
                ? "bg-purple-500/20 text-purple-200 border-purple-400/25"
                : "text-gray-500 border-transparent hover:text-gray-300 hover:bg-white/5"
            }`}
          >
            {floor.level}
          </button>
        ))}
      </div>

      {/* ── Main area ── */}
      <div className="flex flex-1 min-h-0">
        {/* Canvas */}
        <div className="flex-1 overflow-auto">
          {toolState.mode === "2d" ? (
            <FloorPlanCanvas
              rooms={rooms}
              walls={topology.walls}
              doors={topology.doors}
              toolState={toolState}
              selection={selection}
              onSelectRoom={setSelection}
              onRoomMove={handleRoomMove}
              onRoomResize={handleRoomResize}
              plotWidthFt={plotWidthFt}
              plotDepthFt={plotDepthFt}
            />
          ) : (
            <HouseModelViewport 
              semanticIR={{
                nodes: blueprint.floors.flatMap(f => f.rooms.map((r) => ({
                  id: r.name.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
                  name: r.name,
                  category: r.category,
                  dimensions: { w: r.widthFt, d: r.depthFt },
                  level: f.level
                }))),
                plot: { width: plotWidthFt || 60, depth: plotDepthFt || 40 },
                building: { totalStoreys: blueprint.floors.length }
              }}
            />
          )}
        </div>

        {/* Property Inspector */}
        <div className="w-56 border-l border-white/5 bg-[#0a0b10]/80 shrink-0">
          <PropertyInspector
            selection={selection}
            room={selectedRoom}
            onPropertyChange={handlePropertyChange}
          />
        </div>
      </div>

      {/* ── Timeline ── */}
      <HistoryTimeline
        entries={history}
        currentIndex={historyIndex}
        onJumpTo={handleHistoryJump}
      />
    </div>
  );
}
