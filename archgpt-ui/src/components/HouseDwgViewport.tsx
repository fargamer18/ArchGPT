"use client";

import React, { useMemo } from "react";
import { 
  type HouseSpec, 
  type FloorPlan, 
} from "@/lib/planner";
import { generateHardcodedPlan } from "@/lib/topologySolver";

type CadSelection = { floorIndex: number; roomIndex: number } | null;
type CadAnnotation = { id: string; floorIndex: number; roomIndex: number; tool: string; label: string };

const PLAN_THEMES = {
  dark: {
    skyStart: "#0a0a0b",
    skyEnd: "#121216",
    outerFill: "rgba(20, 20, 25, 0.45)",
    outerStroke: "rgba(196, 181, 253, 0.12)",
    innerStroke: "rgba(196, 181, 253, 0.18)",
    planFill: "#0b0c10",
    planStroke: "rgba(196, 181, 253, 0.35)",
    headerText: "#f5d0fe",
    subText: "rgba(226, 232, 240, 0.45)",
    footerFill: "rgba(16, 16, 22, 0.8)",
    footerStroke: "rgba(196, 181, 253, 0.15)",
    footerText: "#d8b4fe",
    gridStrong: "rgba(196, 181, 253, 0.12)",
    gridWeak: "rgba(196, 181, 253, 0.05)",
    coreFill: "rgba(139, 92, 246, 0.12)",
    coreStroke: "rgba(139, 92, 246, 0.25)",
    coreText: "#c4b5fd",
  },
  villa: {
    skyStart: "#fdf8f3",
    skyEnd: "#f7f0e8",
    outerFill: "rgba(255, 250, 242, 0.75)",
    outerStroke: "rgba(130, 92, 51, 0.14)",
    innerStroke: "rgba(130, 92, 51, 0.22)",
    planFill: "#ffffff",
    planStroke: "rgba(82, 66, 52, 0.65)",
    headerText: "#524234",
    subText: "rgba(82, 66, 52, 0.55)",
    footerFill: "rgba(245, 235, 225, 0.85)",
    footerStroke: "rgba(130, 92, 51, 0.22)",
    footerText: "#6b4f35",
    gridStrong: "rgba(130, 92, 51, 0.08)",
    gridWeak: "rgba(130, 92, 51, 0.03)",
    coreFill: "rgba(130, 92, 51, 0.08)",
    coreStroke: "rgba(130, 92, 51, 0.18)",
    coreText: "#825c33",
  }
};

const ROOM_TONES = [
  { fill: "rgba(139, 92, 246, 0.08)", stroke: "rgba(139, 92, 246, 0.35)", text: "#c4b5fd" },
  { fill: "rgba(236, 72, 153, 0.08)", stroke: "rgba(236, 72, 153, 0.35)", text: "#f9a8d4" },
  { fill: "rgba(20, 184, 166, 0.08)", stroke: "rgba(20, 184, 166, 0.35)", text: "#99f6e4" },
  { fill: "rgba(245, 158, 11, 0.08)", stroke: "rgba(245, 158, 11, 0.35)", text: "#fde68a" },
  { fill: "rgba(59, 130, 246, 0.08)", stroke: "rgba(59, 130, 246, 0.35)", text: "#bfdbfe" },
];

function getRoomTone(label: string) {
  const hash = label.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0);
  return ROOM_TONES[hash % ROOM_TONES.length];
}

interface HouseDwgViewportProps {
  spec: HouseSpec;
  floors: FloorPlan[];
  semanticIR?: any; 
  embedded?: boolean;
  activeTool?: string;
  activeFloorIndex?: number;
  selectedRoom?: CadSelection;
  cadMarks?: CadAnnotation[];
  onRoomClick?: (floorIndex: number, roomIndex: number) => void;
  onBlankClick?: (floorIndex: number) => void;
  showDimensions?: boolean;
}

/** 🚨 LEVEL 23 Component: Renders a single floor's topological plan */
function TopologicalFloorSection({ 
  floor, 
  floorIndex, 
  semanticIR, 
  planTheme, 
  northFacing,
  spec
}: { 
  floor: FloorPlan, 
  floorIndex: number, 
  semanticIR: any, 
  planTheme: any, 
  northFacing: string,
  spec: HouseSpec
}) {
  const sheetWidth = 800;
  const sheetHeight = 600;
  const footerTop = 550;
  const planLeft = 80;
  const planTop = 130;

  // Calculate topology specifically for this floor's level
  const topology = useMemo(() => {
    const nodes = semanticIR?.nodes || [];
    // Use spec dimensions if IR is missing
    const plotSize = semanticIR?.plot 
      ? { w: semanticIR.plot.width, h: semanticIR.plot.depth } 
      : { w: spec?.site?.plotWidthFt || 30, h: spec?.site?.plotDepthFt || 25 };
    
    // Map floor level to numeric level for solver
    let levelNum = 1; // Default Ground
    const levelName = floor.level?.toLowerCase() || "";
    if (levelName.includes("basement")) levelNum = 0;
    else if (levelName.includes("ground")) levelNum = 1;
    else if (levelName.includes("first") || levelName.includes("f1")) levelNum = 2;
    else if (levelName.includes("second") || levelName.includes("f2")) levelNum = 3;
    else {
      const match = levelName.match(/\d+/);
      if (match) levelNum = parseInt(match[0], 10);
      else levelNum = floorIndex + 1;
    }

    return generateHardcodedPlan(nodes, plotSize, levelNum, semanticIR?.styleContext || spec?.building?.style); 
  }, [semanticIR, floor.level, floorIndex, spec?.site?.plotWidthFt, spec?.site?.plotDepthFt, spec?.building?.style]);

  // 🚨 DYNAMIC SCALING: Calculate scale to fit the sheet
  const availableWidth = sheetWidth - (planLeft * 2);
  const availableHeight = sheetHeight - planTop - 100; // Reserve space for footer
  
  const scaleW = availableWidth / (topology.plot.w || 1);
  const scaleH = availableHeight / (topology.plot.h || 1);
  const scale = Math.min(scaleW, scaleH, 20); // Cap at 20 for small plots to keep detail

  // Center the plan
  const planX = (sheetWidth - (topology.plot.w * scale)) / 2;
  const planY = planTop + (availableHeight - (topology.plot.h * scale)) / 2;

  return (
    <section className="relative shrink-0 overflow-hidden rounded-3xl border border-white/5 shadow-2xl bg-[#08080a]">
      <div className="flex items-center justify-between border-b border-white/5 bg-white/5 px-5 py-3">
         <div className="flex items-center gap-3">
           <div className="w-8 h-8 rounded-lg bg-purple-500/20 border border-purple-500/30 flex items-center justify-center font-bold text-xs text-purple-200">
              {floor.level?.toLowerCase().includes("basement") ? "B" : (floor.level?.toLowerCase().includes("ground") ? "G" : floorIndex)}
           </div>
           <div>
             <h3 className="text-sm font-bold text-white uppercase tracking-wider">{floor.level}</h3>
             <div className="text-[10px] text-purple-300/60 font-medium flex items-center gap-2">
               <span>Style: <span className="text-purple-400 font-bold">{topology.strategy}</span></span>
               <span className="w-1 h-1 rounded-full bg-purple-500/30"></span>
               <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider ${topology.scores.total > 0 ? 'bg-green-500/10 text-green-400 border border-green-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'}`}>
                 {topology.scores.total > 0 ? 'Valid Plan' : 'Degraded'}
               </span>
               <span className="w-1 h-1 rounded-full bg-purple-500/30"></span>
               <span className="text-red-400/80">Rejects: {topology.scores.rejectionRate || 0}%</span>
             </div>
           </div>
         </div>
         
         <div className="flex gap-4 text-[9px] uppercase tracking-tighter text-white/40">
           <div className="flex flex-col items-end">
             <span>Connectivity</span>
             <span className="text-white/70 font-mono">{topology.scores.connectivity}%</span>
           </div>
           <div className="flex flex-col items-end border-l border-white/5 pl-4">
             <span>Compactness</span>
             <span className="text-white/70 font-mono">{topology.scores.compactness}%</span>
           </div>
           <div className="flex flex-col items-end border-l border-white/5 pl-4">
             <span>Path Clarity</span>
             <span className="text-white/70 font-mono">{topology.scores.pathDirectness}</span>
           </div>
           <div className="flex flex-col items-end border-l border-white/5 pl-4 text-red-400/60">
             <span>Penalties</span>
             <span className="text-red-400/90 font-mono">-{topology.scores.penalties}</span>
           </div>
         </div>
      </div>

      <svg 
        className="w-full h-auto aspect-[4/3]" 
        viewBox={`0 0 ${sheetWidth} ${sheetHeight}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <rect width={sheetWidth} height={sheetHeight} fill={planTheme.skyStart} />
        <rect x="20" y="20" width={sheetWidth - 40} height={sheetHeight - 40} rx="16" fill="none" stroke={planTheme.outerStroke} strokeWidth="1" />

        <g transform={`translate(${planX}, ${planY})`}>
          {/* Rooms Fill */}
          {topology.rooms.map((r) => {
            const tone = getRoomTone(r.name);
            return (
              <g key={r.id}>
                <rect 
                  x={r.x * scale} y={r.y * scale} width={r.w * scale} height={r.h * scale}
                  fill={tone.fill} 
                  stroke="none"
                />
                <text 
                  x={r.x * scale + 5} y={r.y * scale + 15} 
                  fill={tone.text} fontSize="9" fontWeight="700"
                >
                  {r.name}
                </text>
                <text 
                  x={r.x * scale + r.w * scale / 2} y={r.y * scale + r.h * scale / 2 + 10} 
                  fill={tone.text} fontSize="7" opacity="0.6" textAnchor="middle"
                >
                  {r.w}' × {r.h}'
                </text>
              </g>
            );
          })}

          {/* Walls */}
          {topology.walls.map((w) => {
            const isExterior = w.type === "exterior";
            return (
              <line 
                key={w.id}
                x1={w.p1.x * scale} y1={w.p1.y * scale} 
                x2={w.p2.x * scale} y2={w.p2.y * scale}
                stroke={isExterior ? planTheme.outerStroke : planTheme.planStroke}
                strokeWidth={w.thickness * scale * (isExterior ? 0.9 : 0.5)}
                strokeLinecap="round"
              />
            );
          })}

          {/* Doors */}
          {topology.doors.map((d) => {
            const wall = topology.walls.find(w => w.id === d.wallId);
            if (!wall) return null;
            const dx = (wall.p2.x - wall.p1.x) * scale;
            const dy = (wall.p2.y - wall.p1.y) * scale;
            const px = wall.p1.x * scale + dx * d.position;
            const py = wall.p1.y * scale + dy * d.position;
            const dw = d.width * scale;
            const angle = Math.atan2(dy, dx);

            return (
              <g key={d.id} transform={`translate(${px}, ${py}) rotate(${(angle * 180) / Math.PI})`}>
                <line x1={-dw/2} y1={0} x2={-dw/2 + dw * 0.7} y2={-dw * 0.7} stroke="#a855f7" strokeWidth="2" />
                <path d={`M ${-dw/2 + dw} 0 A ${dw} ${dw} 0 0 0 ${-dw/2 + dw * 0.7} ${-dw * 0.7}`} fill="none" stroke="#a855f7" strokeWidth="1" strokeDasharray="2,2" />
              </g>
            );
          })}

        </g>

        <text x="40" y={footerTop + 20} fill={planTheme.footerText} fontSize="10" fontWeight="bold">TOPOLOGICAL ARCHITECTURAL PLAN | SCALE 1:100</text>
        <text x={sheetWidth - 240} y={footerTop + 20} fill={planTheme.subText} fontSize="9">{topology.plot.w}x{topology.plot.h} FT PLOT • {northFacing} FACING</text>
      </svg>
    </section>
  );
}

export function HouseDwgViewport({
  spec,
  floors,
  semanticIR,
  planTheme, // Added if passed, otherwise derived below
}: HouseDwgViewportProps & { planTheme?: any }) {
  const isVillaLike = spec?.houseConcept?.archetype?.includes("villa") || spec?.building?.style?.includes("luxury");
  const derivedTheme = planTheme || (isVillaLike ? PLAN_THEMES.villa : PLAN_THEMES.dark);
  const northFacing = spec?.site?.roadFacing || "North";

  return (
    <div className="flex flex-col gap-6 p-2 h-full overflow-y-auto custom-scrollbar">
      {floors.map((floor, floorIndex) => (
        <TopologicalFloorSection 
          key={`${floor.level}-${floorIndex}`}
          floor={floor}
          floorIndex={floorIndex}
          semanticIR={semanticIR}
          planTheme={derivedTheme}
          northFacing={northFacing}
          spec={spec}
        />
      ))}
    </div>
  );
}
