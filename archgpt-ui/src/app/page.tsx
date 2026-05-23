"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, Plus, Sparkles, X } from "lucide-react";
import { HouseModelViewport, type HouseModelViewportHandle } from "../components/HouseModelViewport";
import { BabylonModelViewport, type BabylonModelViewportHandle } from "../components/BabylonModelViewport";
import { ProfessionalsDrawer } from "../components/ProfessionalsDrawer";
import { buildHouseDsl } from "../lib/houseDsl";
import { classifyHouseConcept, formatHouseConcept } from "../lib/houseTaxonomy";
import { CadWorkspace } from "../components/CadWorkspace";
import { DecisionTreeWizard } from "../components/DecisionTreeWizard";
import { type ArchitecturalIR } from "../lib/spatialSolver";

import { 
  type HouseSpec, 
  type FloorPlan, 
  type PlannerResult, 
  type PromptIntent, 
  type LawReview,
  buildLocalPlannerResult,
  type Message,
  isBasementLevel,
  getFloorBadge,
  hasLiftCore,
  hasBasementFloor,
  cloneFloors,
  buildLocalFloors,
  inferStructureProgram,
  inferLocalFeatures,
  inferLocalParkingCars,
  inferLocalBedroomCount
} from "@/lib/planner";

// Removed redundant local type definitions
type CadTool = string;
type CadSelection = { floorIndex: number; roomIndex: number } | null;
type CadAnnotation = {
  id: string;
  floorIndex: number;
  roomIndex: number;
  tool: string;
  label: string;
};
type CadToolGroup = {
  title: string;
  description: string;
  tools: string[];
};
type ProfessionalsDrawerContext = {
  requestSummary: string;
  guidanceNote: string;
};

const CREATE_PROMPT_PATTERN = /\b(?:make me|generate|create|build|design)\b/i;
const MODIFY_PROMPT_PATTERN = /\b(?:change|modify|update|add|remove|replace|edit|revise|refine|adjust|expand|extend|increase|decrease|alter|renovate)\b/i;
const GENERATOR_PROMPT_PATTERN = /\b(?:house|home|villa|apartment|bungalow|duplex|residence|floor plan|plan layout|dwg|site plan|layout|concept|draft|sketch|elevation|interior|exterior|3d model|model)\b/i;
const LAW_PROMPT_PATTERN = /\b(?:law|legal|zoning|setback|setbacks|bye[-\s]?law|byelaw|fsi|far|floor area ratio|coverage|building code|regulation|regulations|compliance|permit|approval|sanction|occupancy|planning permission|tree permit|tree removal|tree cutting|tree felling|bbmp|bda|municipal|municipality|town planning|planning authority|loophole|bypass|evade|circumvent|workaround|exempt)\b/i;
const TREE_ACTION_PROMPT_PATTERN = /\b(?:tree|trees)\b/i;
const TREE_ACTION_VERB_PATTERN = /\b(?:cut|remove|fell|clear|prune|trim)\b/i;

// Prefer explicit env override, otherwise target this browser host on port 3001.
let ARCHGPT_API_BASE = process.env.NEXT_PUBLIC_ARCHGPT_API_BASE || "";

if (typeof window !== "undefined") {
  const currentHost = window.location.hostname;
  // If no env var, or if env var is localhost but we are not on localhost, force dynamic hostname
  if (!ARCHGPT_API_BASE || (ARCHGPT_API_BASE.includes("localhost") && currentHost !== "localhost" && currentHost !== "127.0.0.1")) {
    ARCHGPT_API_BASE = `http://${currentHost}:3010`;
  }
} else if (!ARCHGPT_API_BASE) {
  ARCHGPT_API_BASE = "http://localhost:3010";
}

async function fetchWithTimeout(resource: string, options: RequestInit & { timeout?: number }) {
  const { timeout = 2100000 } = options; // 35 minutes
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(resource, {
      ...options,
      signal: controller.signal
    });
    return response;
  } finally {
    clearTimeout(id);
  }
}

function resizeTextarea(element: HTMLTextAreaElement | null, minHeight: number, maxHeight: number) {
  if (!element) {
    return;
  }

  element.style.height = "auto";
  const nextHeight = Math.max(element.scrollHeight, minHeight);
  const clampedHeight = Math.min(nextHeight, maxHeight);
  element.style.height = `${clampedHeight}px`;
  element.style.overflowY = nextHeight > maxHeight ? "auto" : "hidden";
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const CAD_TOOL_GROUPS: CadToolGroup[] = [
  {
    title: "Draw",
    description: "Create geometry and drafting primitives.",
    tools: [
      "line",
      "pline",
      "circle",
      "arc",
      "rectangle",
      "polygon",
      "ellipse",
      "spline",
      "donut",
      "point",
      "xline",
      "ray",
      "multiline",
      "hatch",
      "gradient",
      "boundary",
      "region",
      "revcloud",
      "wipeout",
      "table",
      "text",
      "mtext",
      "dimension",
      "leader",
      "mleader",
    ],
  },
  {
    title: "Modify",
    description: "Edit geometry and room layouts.",
    tools: [
      "move",
      "copy",
      "rotate",
      "scale",
      "mirror",
      "offset",
      "array",
      "trim",
      "extend",
      "fillet",
      "chamfer",
      "break",
      "breakatpoint",
      "join",
      "explode",
      "stretch",
      "lengthen",
      "align",
      "erase",
      "pedit",
      "split",
      "reverse",
      "overkill",
    ],
  },
  {
    title: "Annotation",
    description: "Text, dimensions, leaders, and notes.",
    tools: [
      "dimlinear",
      "dimaligned",
      "dimangular",
      "dimradius",
      "dimdiameter",
      "dimbaseline",
      "dimcontinue",
      "dimcenter",
      "tolerance",
      "field",
      "multileaderstyle",
    ],
  },
  {
    title: "Layers",
    description: "Layer management and object properties.",
    tools: [
      "layer",
      "layon",
      "layoff",
      "layiso",
      "layuniso",
      "layfrz",
      "laythw",
      "laylock",
      "layunlock",
      "matchprop",
      "properties",
      "quickproperties",
      "chprop",
      "list",
    ],
  },
  {
    title: "Blocks",
    description: "Reusable content and attributes.",
    tools: [
      "block",
      "wblock",
      "insert",
      "bedit",
      "refedit",
      "attdef",
      "attedit",
      "battman",
      "explodeblock",
      "blockreplace",
    ],
  },
  {
    title: "View",
    description: "Navigation and display controls.",
    tools: [
      "zoom",
      "pan",
      "orbit",
      "3dorbit",
      "steeringwheel",
      "navvcube",
      "viewcube",
      "ucs",
      "plan",
      "3d",
    ],
  },
  {
    title: "3D Create",
    description: "Primitive solid creation commands.",
    tools: [
      "box",
      "cylinder",
      "sphere",
      "cone",
      "torus",
      "wedge",
      "pyramid",
      "plane",
      "helix",
    ],
  },
  {
    title: "3D Modify",
    description: "Solid and face editing tools.",
    tools: [
      "extrude",
      "presspull",
      "revolve",
      "sweep",
      "loft",
      "union",
      "subtract",
      "intersect",
      "slice",
      "shell",
      "filletedge",
      "chamferedge",
      "offsetedge",
      "moveface",
      "rotateface",
      "scaleface",
    ],
  },
  {
    title: "Surface",
    description: "Surface modeling commands.",
    tools: [
      "planesurf",
      "extrudesurf",
      "revolvesurf",
      "sweepsurf",
      "loftsurf",
      "offsetsurface",
      "patch",
      "blendsurf",
      "filletsurf",
    ],
  },
  {
    title: "Solid Editing",
    description: "Inspection and solid utilities.",
    tools: [
      "solidedit",
      "section",
      "interfere",
      "massprop",
      "thicken",
      "imprint",
      "check",
    ],
  },
  {
    title: "Parametric",
    description: "Constraints and parametric relationships.",
    tools: [
      "dconstraint",
      "geomconstraint",
      "dimconstraint",
      "parametricmanager",
      "inferconstraint",
      "fix",
      "parallel",
      "perpendicular",
      "tangent",
      "symmetric",
    ],
  },
  {
    title: "Utilities",
    description: "Measurement, cleanup, and repair.",
    tools: ["dist", "area", "id", "measure", "divide", "cal", "units", "purge", "audit", "recover"],
  },
  {
    title: "Output",
    description: "Plotting and export commands.",
    tools: ["plot", "pagesetup", "export", "pdfexport", "publish", "etransmit"],
  },
];

function classifyPromptIntent(prompt: string): PromptIntent {
  const normalizedPrompt = prompt.trim();
  if (MODIFY_PROMPT_PATTERN.test(normalizedPrompt)) {
    return "modify";
  }
  if (CREATE_PROMPT_PATTERN.test(normalizedPrompt)) {
    return "create";
  }
  return "general";
}

function shouldOpenGenerator(prompt: string, intent: PromptIntent) {
  if (intent === "create") {
    return true;
  }

  if (intent !== "general") {
    return false;
  }

  return GENERATOR_PROMPT_PATTERN.test(prompt) && !isLawPrompt(prompt);
}

function isLawPrompt(prompt: string) {
  const normalizedPrompt = prompt.trim();
  if (LAW_PROMPT_PATTERN.test(normalizedPrompt)) {
    return true;
  }

  const mentionsTreeAction = TREE_ACTION_PROMPT_PATTERN.test(normalizedPrompt) && TREE_ACTION_VERB_PATTERN.test(normalizedPrompt);
  const mentionsSiteContext = /\b(?:plot|site|land|house|building|construction)\b/i.test(normalizedPrompt);

  return mentionsTreeAction && mentionsSiteContext;
}


function buildEmergencyPlannerResult(prompt: string, error: unknown): PlannerResult {
  const message = error instanceof Error ? error.message : String(error || "Draft generation unavailable");
  const houseConcept = classifyHouseConcept(prompt, null);
  const spec: HouseSpec = {
    status: "editable plan + 3D model",
    request: prompt,
    source: "local",
    program: "house",
    structureType: "house",
    houseConcept,
    site: {},
    building: {
      totalStoreys: 1,
      style: "modern",
    },
    facade: {},
    floors: [],
    notes: ["The local draft generator hit an error, so a minimal fallback preview was used."],
    questions: ["Please refine the prompt and try again."],
  };

  return {
    spec,
    lawReview: null,
    lawReviewError: message,
    dsl: "",
  };
}

function formatHouseSummary(spec: HouseSpec, lawReview: LawReview | null, lawReviewError: string) {
  const plotWidth = spec?.site?.plotWidthFt;
  const plotDepth = spec?.site?.plotDepthFt;
  const structureLabel = spec?.structureType || spec?.program || spec?.building?.style || "unknown";
  const conceptLabel = spec?.houseConcept ? formatHouseConcept(spec.houseConcept) : "not classified";
  const plotLabel =
    typeof plotWidth === "number" && plotWidth > 0 && typeof plotDepth === "number" && plotDepth > 0
      ? `${plotWidth} ft x ${plotDepth} ft`
      : "not specified";
  const professionalGuidance = buildProfessionalGuidance(spec, lawReview, lawReviewError);
  const lines = [
    `Status: ${spec?.status || "unknown"}`,
    `Request: ${spec?.request || "unknown"}`,
    `Structure: ${structureLabel}`,
    `Concept: ${conceptLabel}`,
    `Plot: ${plotLabel}`,
    `Storeys: ${spec?.building?.totalStoreys ?? "unknown"}`,
    `Style: ${spec?.building?.style || "unknown"}`,
    `Road facing: ${spec?.site?.roadFacing || "unknown"}`,
    `Main entrance: ${spec?.facade?.mainEntranceFacing || "unknown"}`,
    `Render path: DSL -> editable plan -> 3D`,
  ];

  const hasLift = /\blift\b|\belevator\b/i.test(String(spec?.request || ""));
  const hasBasement = hasBasementFloor(Array.isArray(spec?.floors) ? spec.floors : [], String(spec?.request || ""));

  if (hasLift) {
    lines.push(`Vertical core: lift + stair`);
  }

  if (hasBasement) {
    lines.push(`Basement: yes`);
  }

  if (spec?.source) {
    lines.push(`Source: ${spec.source}`);
  }

  if (Array.isArray(spec?.floors) && spec.floors.length > 0) {
    lines.push("", "Structure:");
    spec.floors.slice(0, 4).forEach((floor: any) => {
      const spaces = Array.isArray(floor.rooms)
        ? floor.rooms.map((room: any) => room.label || room.name || room.type || "room")
        : Array.isArray(floor.spaces)
        ? floor.spaces
        : floor.rooms && typeof floor.rooms === "object"
        ? Object.keys(floor.rooms)
        : [];
      lines.push(`- ${floor.level}: ${spaces.join(", ")}`);
    });
  }

  if (Array.isArray(spec?.notes) && spec.notes.length > 0) {
    lines.push("", "Notes:");
    spec.notes.slice(0, 3).forEach((note: string) => {
      lines.push(`- ${note}`);
    });
  }

  if (Array.isArray(spec?.questions) && spec.questions.length > 0) {
    lines.push("", "Questions:");
    spec.questions.slice(0, 3).forEach((question: string) => {
      lines.push(`- ${question}`);
    });
  }

  if (professionalGuidance.requested.length > 0 || professionalGuidance.recommended.length > 0) {
    lines.push("", "Professional guidance:");
    if (professionalGuidance.requested.length > 0) {
      lines.push(`- Requested: ${formatProfessionalList(professionalGuidance.requested)}`);
    }
    lines.push(`- Suggested: ${formatProfessionalList(professionalGuidance.recommended)}`);
    lines.push(`- ${professionalGuidance.note}`);
  }

  return lines.join("\n");
}

function formatLawReviewSummary(lawReview: LawReview | null, lawReviewError: string) {
  if (lawReviewError) {
    return `Law review unavailable:\n${lawReviewError}`;
  }

  if (!lawReview) {
    return "Legal review will appear after generation.";
  }

  const lines = [
    `Status: ${lawReview.status || "unknown"}`,
    `Risk: ${lawReview.riskLevel || "unknown"}`,
    `Safe to proceed: ${lawReview.safeToProceed ? "yes" : "no"}`,
    `Summary: ${lawReview.summary || "No summary provided"}`,
  ];

  if (Array.isArray(lawReview.issues) && lawReview.issues.length > 0) {
    lines.push("", "Issues:");
    lawReview.issues.slice(0, 5).forEach((issue: string) => {
      lines.push(`- ${issue}`);
    });
  }

  if (Array.isArray(lawReview.recommendations) && lawReview.recommendations.length > 0) {
    lines.push("", "Recommendations:");
    lawReview.recommendations.slice(0, 5).forEach((recommendation: string) => {
      lines.push(`- ${recommendation}`);
    });
  }

  return lines.join("\n");
}

function normalizeProfessionalLabel(label: string) {
  return String(label || "").trim().toLowerCase();
}

function formatProfessionalList(items: string[]) {
  const labels = Array.from(new Set((Array.isArray(items) ? items : []).map(normalizeProfessionalLabel).filter(Boolean)));
  if (labels.length === 0) {
    return "architect and lawyer";
  }

  return labels.join(" and ");
}

function buildProfessionalGuidance(spec: HouseSpec, lawReview: LawReview | null, lawReviewError: string): ProfessionalGuidance {
  const requestText = String(spec?.request || "");
  const lowerRequest = requestText.toLowerCase();
  const requested: string[] = [];

  if (/\blawyer\b|\battorney\b|\blegal\b/i.test(lowerRequest)) {
    requested.push("lawyer");
  }

  if (/\barchitect(?:er)?\b|\barchitecture\b|\barchitectural\b/i.test(lowerRequest)) {
    requested.push("architect");
  }

  const recommended = new Set(["architect", "lawyer"]);
  if (spec?.status === "needs_clarification") {
    recommended.add("architect");
  }

  if (lawReviewError || lawReview?.safeToProceed === false) {
    recommended.add("lawyer");
  }

  const requestedLabel = requested.length > 0 ? formatProfessionalList(requested) : "";
  const note = requestedLabel
    ? `Requested professional support: ${requestedLabel}.`
    : lawReviewError
      ? "A local lawyer should review zoning and permit questions before final issue."
      : lawReview?.safeToProceed === false
        ? "A lawyer should review the flagged compliance items before final issue."
        : "For final issue, talk to a licensed architect for design review and a local lawyer for zoning and permit checks.";

  return {
    requested,
    recommended: Array.from(recommended),
    note,
  };
}

function buildBotReply(spec: HouseSpec, lawReview: LawReview | null, lawReviewError: string) {
  const structureLabel = spec?.structureType || spec?.program || "house";
  const reply = [`${spec?.source === "local" ? "DSL-driven structure model" : "Structure plan"} for a ${spec?.building?.totalStoreys ?? "?"}-storey ${structureLabel}.`];
  const professionalGuidance = buildProfessionalGuidance(spec, lawReview, lawReviewError);

  if (spec?.source === "local") {
    reply.push("The popup generates DSL first, then renders a live floor map and 3D model.");
  } else {
    reply.push("The backend spec is converted into DSL and rendered as an editable plan inside the workspace.");
  }

  if (spec?.houseConcept) {
    reply.push(`House concept: ${formatHouseConcept(spec.houseConcept)}.`);
    reply.push(`Decision tree: ${spec.houseConcept.summary}`);
  }

  reply.push(`Professional guidance: ${professionalGuidance.note}`);

  if (lawReviewError) {
    reply.push(`Law review note: ${lawReviewError}`);
  } else if (lawReview) {
    reply.push(`Law review ${lawReview.status || "completed"} with ${lawReview.riskLevel || "unknown"} risk.`);
  } else {
    reply.push("Legal review will run after the house spec is ready.");
  }

  return reply.join("\n");
}

async function requestHousePlan(requestText: string, intent: PromptIntent, previousSpec: HouseSpec | null) {
  console.log("[ArchGPT] Requesting house plan...", { intent });
  const response = await fetchWithTimeout(`${ARCHGPT_API_BASE}/api/house-spec`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      request: requestText,
      intent,
      previousSpec,
    }),
    timeout: 1800000,
  });

  const payload = (await response.json().catch(() => ({}))) as HouseSpecResponse;

  if (!response.ok) {
    const errorMessage = payload.error || payload.message || `House spec request failed (${response.status})`;
    throw new Error(errorMessage);
  }

  return payload;
}

function renderInlineMarkdown(text: string) {
  const nodes: ReactNode[] = [];
  const tokenPattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={`strong-${match.index}`} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code key={`code-${match.index}`} className="rounded bg-white/10 px-1.5 py-0.5 text-[0.95em] text-purple-100">
          {token.slice(1, -1)}
        </code>,
      );
    } else {
      nodes.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function renderChatMessageContent(content: string) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: ReactNode[] = [];
  let listIndex = 0;

  const flushList = () => {
    if (listItems.length === 0) {
      return;
    }

    blocks.push(
      <ul key={`list-${listIndex++}`} className="list-disc space-y-1 pl-5">
        {listItems}
      </ul>,
    );
    listItems = [];
  };

  lines.forEach((line, lineIndex) => {
    const trimmedLine = line.trim();

    if (!trimmedLine) {
      flushList();
      return;
    }

    const bulletMatch = trimmedLine.match(/^(?:[*-]|\d+\.)\s+(.*)$/);
    if (bulletMatch) {
      listItems.push(
        <li key={`li-${lineIndex}`} className="leading-6">
          {renderInlineMarkdown(bulletMatch[1])}
        </li>,
      );
      return;
    }

    flushList();
    blocks.push(
      <p key={`p-${lineIndex}`} className="leading-6">
        {renderInlineMarkdown(trimmedLine)}
      </p>,
    );
  });

  flushList();
  return blocks;
}

async function requestLawChat(question: string) {
  const response = await fetch("/api/law-chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      question: question.trim(),
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as LawChatResponse;

  if (!response.ok) {
    const errorMessage = payload.error || payload.message || `Law chat request failed (${response.status})`;
    throw new Error(errorMessage);
  }

  const answer = typeof payload.answer === "string" ? payload.answer.trim() : "";
  if (!answer) {
    throw new Error("Law chat response was empty");
  }

  return answer;
}

// Removed duplicate set 3

function sortModelFloors(floors: FloorPlan[]) {
  return [...floors].sort((left, right) => {
    const leftBasement = isBasementLevel(left.level);
    const rightBasement = isBasementLevel(right.level);
    if (leftBasement !== rightBasement) {
      return leftBasement ? -1 : 1;
    }
    return 0;
  });
}

function getStructureFloors(spec: HouseSpec) {
  const requestText = String(spec?.request || "");
  const style = (spec?.building?.style || "").toLowerCase();
  const program = inferStructureProgram(requestText, style, spec?.program || null);
  const features = inferLocalFeatures(requestText);
  const parkingCars = inferLocalParkingCars(requestText);
  const bedroomCount = inferLocalBedroomCount(requestText);
  const core = features.hasLift ? ["stair core", "lift core"] : ["stair core"];

  const sourceFloors = Array.isArray(spec?.floors) && spec.floors.length > 0
    ? cloneFloors(spec.floors).map((floor) => ({
        ...floor,
        core: floor.core && floor.core.length > 0 ? floor.core : core,
      }))
    : [];

  if (sourceFloors.length > 0) {
    const hasSourceBasement = sourceFloors.some((floor) => /basement/i.test(floor.level));
    if (features.hasBasement && !hasSourceBasement) {
      sourceFloors.unshift({
        level: "Basement",
        spaces: ["overflow parking", "storage", "utility", "pump room", "lift lobby"],
        core,
      });
    }
    return sortModelFloors(sourceFloors);
  }

  const storeys = Math.max(1, spec?.building?.totalStoreys || 1);
  return buildLocalFloors(storeys, parkingCars, features, style, program, bedroomCount, plot?.plotWidthFt, plot?.plotDepthFt);
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function StructureModelViewport({ spec, floors, embedded = false }: { spec: HouseSpec; floors: FloorPlan[]; embedded?: boolean }) {
  const requestText = String(spec?.request || "");
  const hasLift = hasLiftCore(floors, requestText);
  const hasBasement = hasBasementFloor(floors, requestText);
  const plotWidth = spec?.site?.plotWidthFt;
  const plotDepth = spec?.site?.plotDepthFt;
  const plotSpecified = typeof plotWidth === "number" && plotWidth > 0 && typeof plotDepth === "number" && plotDepth > 0;
  const aboveGroundFloors = floors.filter((floor) => !isBasementLevel(floor.level));
  const basementFloor = floors.find((floor) => isBasementLevel(floor.level)) || null;
  const floorHeight = embedded ? 46 : 52;
  const bodyWidth = embedded ? 252 : 290;
  const bodyDepth = embedded ? 82 : 96;
  const depthRise = embedded ? 22 : 26;
  const baseX = embedded ? 168 : 182;
  const groundY = embedded ? 314 : 350;
  const totalHeight = Math.max(aboveGroundFloors.length, 1) * floorHeight;
  const topY = groundY - totalHeight;
  const liftX = baseX + bodyWidth - 78;
  const liftWidth = hasLift ? 44 : 0;
  const modelTitle = spec?.source === "local" ? "DSL-driven 3D model" : "Architectural model";
  const modelSubtitle = `G+${Math.max(0, aboveGroundFloors.length - 1)} ${spec?.building?.style || "house"}`;

  return (
    <div className={`relative overflow-hidden rounded-[26px] border border-purple-400/15 bg-[radial-gradient(circle_at_top,rgba(168,85,247,0.18),rgba(6,8,12,0.98)_56%)] ${embedded ? "min-h-[290px]" : "min-h-[390px]"}`}>
      <div className="absolute inset-0 opacity-35" style={{ backgroundImage: "linear-gradient(rgba(168,85,247,0.09) 1px, transparent 1px), linear-gradient(90deg, rgba(168,85,247,0.09) 1px, transparent 1px)", backgroundSize: "32px 32px" }} />

      <div className="relative z-10 flex items-center justify-between gap-3 border-b border-white/8 px-4 py-3">
        <div>
          <p className="text-[10px] uppercase tracking-[0.28em] text-purple-200/70">Model</p>
          <h4 className="mt-1 text-sm font-semibold text-white">{modelTitle}</h4>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 text-[10px] uppercase tracking-[0.2em] text-gray-300">
          <span className="rounded-full border border-purple-400/20 bg-purple-400/10 px-3 py-1 text-purple-100">{modelSubtitle}</span>
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">{plotSpecified ? `${plotWidth} × ${plotDepth} ft site` : "No plot size entered"}</span>
        </div>
      </div>

      <div className="relative flex-1 overflow-hidden px-2 pb-2 pt-1">
        <svg className="block h-full w-full" viewBox="0 0 760 520" preserveAspectRatio="xMidYMid meet">
          <defs>
            <linearGradient id="modelSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#17131f" />
              <stop offset="55%" stopColor="#0a0c11" />
              <stop offset="100%" stopColor="#07080c" />
            </linearGradient>
            <linearGradient id="floorFrontFill" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#3b2a63" />
              <stop offset="100%" stopColor="#17101f" />
            </linearGradient>
            <linearGradient id="floorSideFill" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#241837" />
              <stop offset="100%" stopColor="#0f0b15" />
            </linearGradient>
            <linearGradient id="floorTopFill" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#7c3aed" />
              <stop offset="50%" stopColor="#a855f7" />
              <stop offset="100%" stopColor="#4c1d95" />
            </linearGradient>
            <linearGradient id="basementFrontFill" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1a1226" />
              <stop offset="100%" stopColor="#0a0710" />
            </linearGradient>
            <linearGradient id="basementTopFill" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1f1530" />
              <stop offset="100%" stopColor="#120c1d" />
            </linearGradient>
            <linearGradient id="liftCoreFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f5d0fe" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#7e22ce" stopOpacity="0.92" />
            </linearGradient>
            <linearGradient id="windowGlow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f5d0fe" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#e9d5ff" stopOpacity="0.22" />
            </linearGradient>
            <filter id="softShadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="16" stdDeviation="14" floodColor="#000000" floodOpacity="0.45" />
            </filter>
          </defs>

          <rect width="760" height="520" fill="url(#modelSky)" />

          <ellipse cx="372" cy="430" rx="250" ry="60" fill="rgba(168,85,247,0.14)" />
          <polygon points="96,418 548,418 676,486 222,486" fill="rgba(168,85,247,0.08)" />
          <line x1="88" y1={groundY} x2="650" y2={groundY} stroke="rgba(236,72,153,0.4)" strokeDasharray="7 8" />

          {basementFloor && (
            <g filter="url(#softShadow)">
              {(() => {
                const basementTop = groundY + 16;
                const basementHeight = floorHeight;
                const basementFrontPoints = `${baseX},${basementTop} ${baseX + bodyWidth},${basementTop} ${baseX + bodyWidth},${basementTop + basementHeight} ${baseX},${basementTop + basementHeight}`;
                const basementSidePoints = `${baseX + bodyWidth},${basementTop} ${baseX + bodyWidth + bodyDepth},${basementTop - depthRise} ${baseX + bodyWidth + bodyDepth},${basementTop + basementHeight - depthRise} ${baseX + bodyWidth},${basementTop + basementHeight}`;
                const basementTopPoints = `${baseX},${basementTop} ${baseX + bodyDepth},${basementTop - depthRise} ${baseX + bodyWidth + bodyDepth},${basementTop - depthRise} ${baseX + bodyWidth},${basementTop}`;
                const summary = summarizeFloorSpaces(basementFloor);
                return (
                  <g>
                    <polygon points={basementTopPoints} fill="url(#basementTopFill)" stroke="rgba(244,231,255,0.12)" />
                    <polygon points={basementSidePoints} fill="url(#floorSideFill)" stroke="rgba(244,231,255,0.12)" />
                    <polygon points={basementFrontPoints} fill="url(#basementFrontFill)" stroke="rgba(244,231,255,0.12)" />

                    <rect x={baseX + 18} y={basementTop + 14} width={54} height={16} rx={8} fill="rgba(168,85,247,0.16)" />
                    <text x={baseX + 24} y={basementTop + 26} fill="#f5d0fe" fontSize="11" fontWeight="700">B1</text>
                    <text x={baseX + 82} y={basementTop + 26} fill="#e9d5ff" fontSize="10">Basement</text>
                    <text x={baseX + 18} y={basementTop + 44} fill="#c4b5fd" fontSize="10">{summary}</text>

                    {Array.from({ length: 3 }).map((_, column) => (
                      <rect
                        key={`basement-window-${column}`}
                        x={baseX + 34 + column * 72}
                        y={basementTop + 30}
                        width="28"
                        height="12"
                        rx="4"
                        fill="url(#windowGlow)"
                        opacity="0.75"
                      />
                    ))}
                  </g>
                );
              })()}
            </g>
          )}

          <g filter="url(#softShadow)">
            {aboveGroundFloors.map((floor, index) => {
              const y = groundY - (index + 1) * floorHeight;
              const frontPoints = `${baseX},${y} ${baseX + bodyWidth},${y} ${baseX + bodyWidth},${y + floorHeight} ${baseX},${y + floorHeight}`;
              const sidePoints = `${baseX + bodyWidth},${y} ${baseX + bodyWidth + bodyDepth},${y - depthRise} ${baseX + bodyWidth + bodyDepth},${y + floorHeight - depthRise} ${baseX + bodyWidth},${y + floorHeight}`;
              const topPoints = `${baseX},${y} ${baseX + bodyDepth},${y - depthRise} ${baseX + bodyWidth + bodyDepth},${y - depthRise} ${baseX + bodyWidth},${y}`;
              const badge = getFloorBadge(floor.level, index);
              const summary = summarizeFloorSpaces(floor);
              const hasBalcony = floor.spaces.some((space) => /balcony/i.test(space));

              return (
                <g key={floor.level}>
                  <polygon points={topPoints} fill="url(#floorTopFill)" stroke="rgba(244,231,255,0.12)" />
                  <polygon points={sidePoints} fill="url(#floorSideFill)" stroke="rgba(244,231,255,0.12)" />
                  <polygon points={frontPoints} fill="url(#floorFrontFill)" stroke="rgba(244,231,255,0.12)" />

                  <rect x={baseX + 18} y={y + 12} width={56} height={16} rx={8} fill="rgba(168,85,247,0.18)" />
                  <text x={baseX + 24} y={y + 24} fill="#f5d0fe" fontSize="11" fontWeight="700">{badge}</text>
                  <text x={baseX + 84} y={y + 24} fill="#ffffff" fontSize="10" fontWeight="600">{floor.level}</text>
                  <text x={baseX + 18} y={y + 44} fill="#ddd6fe" fontSize="10">{summary}</text>

                  <rect x={baseX + 20} y={y + 18} width="38" height="8" rx="4" fill="rgba(255,255,255,0.08)" />

                  {Array.from({ length: 4 }).map((_, column) => (
                    <rect
                      key={`${floor.level}-window-${column}`}
                      x={baseX + 26 + column * 58}
                      y={y + 28}
                      width="22"
                      height="12"
                      rx="4"
                      fill="url(#windowGlow)"
                      opacity={index === 0 ? "0.82" : "0.72"}
                    />
                  ))}

                  {hasBalcony && (
                    <rect
                      x={baseX + bodyWidth - 76}
                      y={y + 28}
                      width="54"
                      height="8"
                      rx="4"
                      fill="rgba(244,114,182,0.4)"
                    />
                  )}
                </g>
              );
            })}
          </g>

          {hasLift && (
            <g>
              <rect
                x={liftX}
                y={hasBasement ? groundY + 2 - floorHeight : topY + 4}
                width={liftWidth}
                height={totalHeight + (hasBasement ? floorHeight + 8 : 0)}
                rx="10"
                fill="url(#liftCoreFill)"
                opacity="0.9"
              />
              <text
                x={liftX + liftWidth / 2}
                y={hasBasement ? groundY + 8 : topY + 18}
                textAnchor="middle"
                fill="#2e1065"
                fontSize="10"
                fontWeight="800"
              >
                LIFT
              </text>
              <text
                x={liftX + liftWidth / 2}
                y={hasBasement ? groundY + 22 : topY + 32}
                textAnchor="middle"
                fill="#4c1d95"
                fontSize="8"
                fontWeight="700"
              >
                CORE
              </text>
            </g>
          )}

          <g>
            <rect x="76" y={groundY - 12} width="122" height="22" rx="11" fill="rgba(168,85,247,0.18)" />
            <text x="88" y={groundY + 3} fill="#f5d0fe" fontSize="10" fontWeight="700">North</text>
            <text x="128" y={groundY + 3} fill="#ddd6fe" fontSize="10">Road facing</text>

            <rect x="530" y="84" width="156" height="24" rx="12" fill="rgba(17,24,39,0.76)" stroke="rgba(168,85,247,0.2)" />
            <text x="544" y="100" fill="#ffffff" fontSize="10" fontWeight="700">{hasBasement ? "Basement + G+2" : "G+2 3D model"}</text>
          </g>

          {!plotSpecified && (
            <g>
              <rect x="74" y="74" width="250" height="24" rx="12" fill="rgba(17,24,39,0.76)" stroke="rgba(168,85,247,0.2)" />
              <text x="88" y="90" fill="#ddd6fe" fontSize="10">Plot size not entered, so the model keeps the footprint open.</text>
            </g>
          )}
        </svg>

        <div className="absolute left-4 bottom-4 right-4 flex flex-wrap gap-2">
          <span className="rounded-full border border-purple-400/20 bg-purple-400/10 px-3 py-1 text-[10px] uppercase tracking-[0.22em] text-purple-100">{hasLift ? "Lift core" : "Stair core"}</span>
          <span className="rounded-full border border-purple-400/20 bg-purple-400/10 px-3 py-1 text-[10px] uppercase tracking-[0.22em] text-purple-100">{hasBasement ? "Basement included" : "No basement level"}</span>
          <span className="rounded-full border border-purple-400/20 bg-purple-400/10 px-3 py-1 text-[10px] uppercase tracking-[0.22em] text-purple-100">{aboveGroundFloors.length} visible levels</span>
          {plotSpecified ? (
            <span className="rounded-full border border-purple-400/20 bg-purple-400/10 px-3 py-1 text-[10px] uppercase tracking-[0.22em] text-purple-100">{plotWidth} × {plotDepth} ft plot</span>
          ) : (
            <span className="rounded-full border border-purple-400/20 bg-purple-400/10 px-3 py-1 text-[10px] uppercase tracking-[0.22em] text-purple-100">No guessed plot size</span>
          )}
        </div>
      </div>
    </div>
  );
}

// Removed duplicates 2

import { HouseDwgViewport } from "../components/HouseDwgViewport";

function PlannerResultPanel({
  result,
  embedded = false,
  onOpenProfessionals,
  onBotMessage,
  activeView,
  setActiveView,
  cadFloorIndex,
  setCadFloorIndex,
  selectedExternalModel,
  setSelectedExternalModel,
}: {
  result: PlannerResult;
  embedded?: boolean;
  onOpenProfessionals: (context: ProfessionalsDrawerContext) => void;
  onBotMessage: (content: string) => void;
  activeView: "3d" | "dwg" | "cad";
  setActiveView: (view: "3d" | "dwg" | "cad") => void;
  cadFloorIndex: number;
  setCadFloorIndex: (index: number) => void;
  selectedExternalModel: string | null;
  setSelectedExternalModel: (url: string | null) => void;
}) {
  const spec = result.spec;
  const lawReview = result.lawReview;
  const lawReviewError = result.lawReviewError;
  const floors = useMemo(() => getStructureFloors(spec), [spec]);
  const requestText = String(spec?.request || "");
  const plotWidth = spec?.site?.plotWidthFt;
  const plotDepth = spec?.site?.plotDepthFt;
  const plotSpecified = typeof plotWidth === "number" && plotWidth > 0 && typeof plotDepth === "number" && plotDepth > 0;
  const professionalGuidance = buildProfessionalGuidance(spec, lawReview, lawReviewError);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const viewportRef = useRef<HouseModelViewportHandle>(null);

  const handleAnalyzeModel = async () => {
    if (!viewportRef.current) return;
    setIsAnalyzing(true);
    try {
      const image = viewportRef.current.captureImage();
      if (!image) throw new Error("Could not capture viewport image");

      const response = await fetch(`${ARCHGPT_API_BASE}/api/analyze-model`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image })
      });

      const data = await response.json();
      if (data.ok) {
        onBotMessage(`### 🤖 Mistral AI Model Analysis\n\n${data.analysis}`);
      } else {
        throw new Error(data.error || "Analysis failed");
      }
    } catch (err) {
      console.error("AI Analysis failed:", err);
      onBotMessage(`❌ **AI Analysis Failed**: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleFootprintExtracted = (width: number, depth: number) => {
    onBotMessage(`I've extracted the 3D footprint from that model: **${width}ft x ${depth}ft**. Please manually adjust your plot size if needed.`);
  };
  const [activeTool, setActiveTool] = useState<CadTool>("select");
  const [activeFloorIndex, setActiveFloorIndex] = useState(0);
  const [editableFloors, setEditableFloors] = useState<FloorPlan[]>(() => cloneFloors(floors));
  const [selectedRoom, setSelectedRoom] = useState<CadSelection>(null);
  const [cadMarks, setCadMarks] = useState<CadAnnotation[]>([]);
  const [cadStatus, setCadStatus] = useState("Select a room to edit");
  const [manualFloorDraft, setManualFloorDraft] = useState("");
  const [manualRoomDraft, setManualRoomDraft] = useState("room");

  const activeFloors = editableFloors.length > 0 ? editableFloors : floors;
  const hasLift = hasLiftCore(activeFloors, requestText);
  const hasBasement = hasBasementFloor(activeFloors, requestText);
  const dslSource = buildHouseDsl({ ...spec, floors: activeFloors }, activeFloors, result.semanticIR);
  const houseSummary = formatHouseSummary(spec, lawReview, lawReviewError);

  useEffect(() => {
    setEditableFloors(cloneFloors(floors));
    setSelectedRoom(null);
    setCadMarks([]);
    setActiveFloorIndex(0);
    setCadStatus("Loaded editable floor plan");
  }, [floors]);

  useEffect(() => {
    const floor = activeFloors[activeFloorIndex] || activeFloors[0] || null;
    setManualFloorDraft(floor?.level || "");
  }, [activeFloorIndex, activeFloors]);

  useEffect(() => {
    const selectedLabel = selectedRoom ? activeFloors[selectedRoom.floorIndex]?.spaces[selectedRoom.roomIndex] || "" : "";
    setManualRoomDraft(selectedLabel || "room");
  }, [selectedRoom, activeFloors]);

  useEffect(() => {
    setActiveFloorIndex((current) => {
      if (activeFloors.length === 0) {
        return 0;
      }

      return Math.min(current, activeFloors.length - 1);
    });
  }, [activeFloors.length]);

  const isDrawCommand = (tool: string) => CAD_TOOL_GROUPS[0].tools.includes(tool);
  const isAnnotationCommand = CAD_TOOL_GROUPS[2].tools.includes(activeTool);
  const isModifyCommand = CAD_TOOL_GROUPS[1].tools.includes(activeTool);
  const isLayerCommand = CAD_TOOL_GROUPS[3].tools.includes(activeTool);

  const getSelectedFloorRoom = () => {
    if (!selectedRoom) {
      return null;
    }

    const floor = activeFloors[selectedRoom.floorIndex];
    const roomLabel = floor?.spaces[selectedRoom.roomIndex] || null;
    return roomLabel ? { floorIndex: selectedRoom.floorIndex, roomIndex: selectedRoom.roomIndex, floor, roomLabel } : null;
  };

  const updateFloorAt = (floorIndex: number, updater: (floor: FloorPlan) => FloorPlan) => {
    setEditableFloors((current) => current.map((floor, index) => (index === floorIndex ? updater(cloneFloors([floor])[0]) : floor)));
  };

  const updateSelectedRoom = (nextSelection: CadSelection) => {
    setSelectedRoom(nextSelection);
    if (nextSelection) {
      setActiveFloorIndex(nextSelection.floorIndex);
    }
  };

  const renameFloor = (floorIndex: number, nextLevel: string) => {
    const trimmedLevel = nextLevel.trim();
    if (!trimmedLevel) {
      return;
    }

    updateFloorAt(floorIndex, (floor) => ({
      ...floor,
      level: trimmedLevel,
    }));
    setCadStatus(`Renamed floor to ${trimmedLevel}`);
  };

  const commitSelectedRoomLabel = () => {
    const selectedFloorRoom = getSelectedFloorRoom();
    const nextLabel = manualRoomDraft.trim();
    if (!selectedFloorRoom || !nextLabel) {
      return;
    }

    updateFloorAt(selectedRoom!.floorIndex, (floor) => {
      const spaces = [...floor.spaces];
      spaces[selectedRoom!.roomIndex] = nextLabel;
      return { ...floor, spaces };
    });
    setCadStatus(`Renamed room to ${nextLabel}`);
  };

  const addManualRoom = () => {
    const nextLabel = manualRoomDraft.trim();
    if (!nextLabel) {
      return;
    }

    addRoomToFloor(activeFloorIndex, nextLabel);
  };

  const addFloorCopy = () => {
    const floor = activeFloors[activeFloorIndex] || activeFloors[0] || null;
    if (!floor) {
      return;
    }

    const copiedFloor: FloorPlan = {
      ...floor,
      level: `${floor.level} copy`,
      spaces: [...floor.spaces],
      core: floor.core ? [...floor.core] : undefined,
    };

    setEditableFloors((current) => [...current, copiedFloor]);
    setActiveFloorIndex(activeFloors.length);
    setSelectedRoom(null);
    setCadStatus(`Added ${copiedFloor.level}`);
  };

  const removeActiveFloor = () => {
    if (activeFloors.length <= 1) {
      setCadStatus("Need at least one floor");
      return;
    }

    const removedFloor = activeFloors[activeFloorIndex] || activeFloors[0] || null;
    const nextIndex = Math.max(0, Math.min(activeFloorIndex, activeFloors.length - 2));

    setEditableFloors((current) => current.filter((_, index) => index !== activeFloorIndex));
    setSelectedRoom(null);
    setActiveFloorIndex(nextIndex);
    setCadStatus(`Removed ${removedFloor?.level || "floor"}`);
  };

  const addRoomToFloor = (floorIndex: number, label: string) => {
    updateFloorAt(floorIndex, (floor) => ({
      ...floor,
      spaces: [...floor.spaces, `${label} ${floor.spaces.length + 1}`],
    }));
    setCadStatus(`Added ${label} to ${activeFloors[floorIndex]?.level || "floor"}`);
  };

  const duplicateSelectedRoom = (floorIndex: number, roomIndex: number) => {
    const floor = activeFloors[floorIndex];
    const roomLabel = floor?.spaces[roomIndex];
    if (!floor || !roomLabel) {
      return;
    }

    updateFloorAt(floorIndex, (nextFloor) => {
      const spaces = [...nextFloor.spaces];
      spaces.splice(roomIndex + 1, 0, `${roomLabel} copy`);
      return { ...nextFloor, spaces };
    });
    setCadStatus(`Duplicated ${roomLabel}`);
  };

  const moveSelectedRoomToEnd = (floorIndex: number, roomIndex: number) => {
    updateFloorAt(floorIndex, (floor) => {
      if (roomIndex < 0 || roomIndex >= floor.spaces.length) {
        return floor;
      }
      const spaces = [...floor.spaces];
      const [roomLabel] = spaces.splice(roomIndex, 1);
      spaces.push(roomLabel);
      return { ...floor, spaces };
    });
    setCadStatus("Moved room to the end of the floor plan");
  };

  const rotateSelectedFloor = (floorIndex: number) => {
    updateFloorAt(floorIndex, (floor) => ({
      ...floor,
      spaces: [...floor.spaces.slice(1), floor.spaces[0]].filter(Boolean),
    }));
    setCadStatus("Rotated room order on the floor");
  };

  const reverseSelectedFloor = (floorIndex: number) => {
    updateFloorAt(floorIndex, (floor) => ({
      ...floor,
      spaces: [...floor.spaces].reverse(),
    }));
    setCadStatus("Mirrored room order on the floor");
  };

  const removeSelectedRoom = (floorIndex: number, roomIndex: number) => {
    updateFloorAt(floorIndex, (floor) => {
      if (floor.spaces.length <= 1) {
        return floor;
      }

      const spaces = [...floor.spaces];
      spaces.splice(roomIndex, 1);
      return { ...floor, spaces };
    });
    setSelectedRoom(null);
    setCadStatus("Removed selected room");
  };

  const renameSelectedRoom = (floorIndex: number, roomIndex: number) => {
    const floor = activeFloors[floorIndex];
    const roomLabel = floor?.spaces[roomIndex];
    if (!floor || !roomLabel || typeof window === "undefined") {
      return;
    }

    const nextLabel = window.prompt("Room label", roomLabel)?.trim();
    if (!nextLabel) {
      return;
    }

    updateFloorAt(floorIndex, (nextFloor) => {
      const spaces = [...nextFloor.spaces];
      spaces[roomIndex] = nextLabel;
      return { ...nextFloor, spaces };
    });
    setCadStatus(`Renamed room to ${nextLabel}`);
  };

  const addCadAnnotation = (floorIndex: number, roomIndex: number, tool: string, roomLabel: string) => {
    setCadMarks((current) => [
      ...current,
      {
        id: `${tool}-${floorIndex}-${roomIndex}-${Date.now()}`,
        floorIndex,
        roomIndex,
        tool,
        label: `${tool.toUpperCase()} ${roomLabel}`,
      },
    ]);
    setCadStatus(`${tool.toUpperCase()} added to ${roomLabel}`);
  };

  const handleFloorRoomClick = (floorIndex: number, roomIndex: number) => {
    const floor = activeFloors[floorIndex];
    const roomLabel = floor?.spaces[roomIndex];
    if (!floor || !roomLabel) {
      return;
    }

    updateSelectedRoom({ floorIndex, roomIndex });

    if (activeTool === "select") {
      setCadStatus(`Selected ${roomLabel}`);
      return;
    }

    if (activeTool === "erase") {
      removeSelectedRoom(floorIndex, roomIndex);
      return;
    }

    if (activeTool === "copy") {
      duplicateSelectedRoom(floorIndex, roomIndex);
      return;
    }

    if (activeTool === "move") {
      moveSelectedRoomToEnd(floorIndex, roomIndex);
      return;
    }

    if (activeTool === "rotate") {
      rotateSelectedFloor(floorIndex);
      return;
    }

    if (activeTool === "mirror") {
      reverseSelectedFloor(floorIndex);
      return;
    }

    if (activeTool === "text" || activeTool === "mtext" || activeTool === "annotate") {
      renameSelectedRoom(floorIndex, roomIndex);
      return;
    }

    if (isAnnotationCommand) {
      addCadAnnotation(floorIndex, roomIndex, activeTool, roomLabel);
      return;
    }

    if (isDrawCommand(activeTool)) {
      addRoomToFloor(floorIndex, activeTool);
      return;
    }

    if (isLayerCommand) {
      setActiveFloorIndex(floorIndex);
      setCadStatus(`Focused ${floor.level}`);
      return;
    }

    if (isModifyCommand) {
      setCadStatus(`${activeTool.toUpperCase()} ready for ${roomLabel}`);
    }
  };

  const handleBlankPlanClick = (floorIndex: number) => {
    const floor = activeFloors[floorIndex];
    if (!floor) {
      return;
    }

    if (activeTool === "room" || activeTool === "rectangle" || activeTool === "polygon" || activeTool === "pline" || activeTool === "line") {
      addRoomToFloor(floorIndex, activeTool);
      return;
    }

    if (activeTool === "text" || activeTool === "mtext") {
      addCadAnnotation(floorIndex, 0, activeTool, floor.level);
      return;
    }

    setCadStatus(`Focused ${floor.level}`);
    setActiveFloorIndex(floorIndex);
  };

  const activeFloor = activeFloors[activeFloorIndex] || activeFloors[0] || null;
  const activeFloorLabel = activeFloor?.level || "No floor selected";
  const selectedRoomSummary = getSelectedFloorRoom();
  const summaryTags = [
    plotSpecified ? `${plotWidth} × ${plotDepth} ft plot` : "Plot not specified",
    `${spec?.building?.totalStoreys ?? "?"} levels`,
    spec?.building?.style || "contemporary",
    hasLift ? "lift core" : "stair core",
    hasBasement ? "basement" : "no basement",
    activeView === "dwg" ? "DWG view" : "3D view",
    activeFloorLabel,
    `${activeTool} tool`,
    selectedRoomSummary ? `${selectedRoomSummary.floor.level}: ${selectedRoomSummary.roomLabel}` : "no selection",
    cadStatus,
  ];
  const sourceLabel = spec?.source === "local" ? "Local DSL model" : "Backend DSL model";
  const viewportTitle = activeView === "dwg" ? "DWG-style 2D plan" : activeView === "cad" ? "Fusion CAD workspace" : "DSL-driven 3D model";

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className={`${embedded ? "" : "mx-4 mb-4"} overflow-hidden rounded-[30px] border border-purple-500/20 bg-[linear-gradient(180deg,rgba(18,20,27,0.96),rgba(9,11,15,0.98))] text-gray-100 shadow-[0_22px_80px_rgba(0,0,0,0.42)]`}
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/8 px-5 py-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.32em] text-purple-200/70">Model workspace</p>
          <h2 className="mt-1 text-xl font-semibold text-white">
            {activeView === "dwg" ? "DWG-style floor map" : "DSL-driven 3D model"}
          </h2>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="rounded-full border border-purple-400/20 bg-purple-400/10 px-3 py-1 text-xs text-purple-100">
            {spec?.status || "unknown"}
          </span>
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-gray-300">
            {sourceLabel}
          </span>
        </div>
      </div>

      {spec?.source === "local" && (
        <div className="border-b border-purple-400/10 bg-purple-400/5 px-5 py-3 text-xs leading-5 text-purple-100/80">
          {activeView === "dwg"
            ? "The popup now renders an orthographic floor sheet with CAD-style selection, grid lines, and live edits."
            : "The popup now converts DSL into a real 3D model instead of only a flat spec sheet."}
        </div>
      )}

      <div className="px-5 pt-5">
        <div className="rounded-[22px] border border-purple-400/20 bg-[#0f1320] p-4 text-xs leading-5 text-gray-200 shadow-[0_0_0_1px_rgba(168,85,247,0.08)]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] uppercase tracking-[0.24em] text-purple-200/70">Manual changes</p>
              <p className="mt-1 text-sm font-semibold text-white">Edit the generated building</p>
            </div>
            <span className="rounded-full border border-purple-400/20 bg-purple-400/10 px-3 py-1 text-[10px] uppercase tracking-[0.22em] text-purple-100/80">Live edit</span>
          </div>
          <p className="mt-2 text-[11px] leading-5 text-gray-400">
            Use these controls to rename floors, add rooms, duplicate selections, or remove parts of the generated plan. Changes update the DSL and 3D preview immediately.
          </p>

          <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <div className="space-y-3 rounded-[18px] border border-white/8 bg-black/20 p-3">
              <label className="block text-[10px] uppercase tracking-[0.22em] text-gray-400">Floor name</label>
              <input
                value={manualFloorDraft}
                onChange={(event) => setManualFloorDraft(event.target.value)}
                placeholder="Ground floor"
                className="w-full rounded-[14px] border border-white/10 bg-black/30 px-3 py-2 text-sm text-gray-100 outline-none transition placeholder:text-gray-500 focus:border-purple-300/50 focus:ring-2 focus:ring-purple-400/20"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => renameFloor(activeFloorIndex, manualFloorDraft)}
                  className="rounded-full border border-purple-400/25 bg-purple-400/10 px-3 py-1.5 text-[10px] uppercase tracking-[0.22em] text-purple-100 transition hover:bg-purple-400/20"
                >
                  Rename floor
                </button>
                <button
                  type="button"
                  onClick={addFloorCopy}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] uppercase tracking-[0.22em] text-gray-200 transition hover:bg-white/10"
                >
                  Duplicate floor
                </button>
                <button
                  type="button"
                  onClick={removeActiveFloor}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] uppercase tracking-[0.22em] text-gray-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={activeFloors.length <= 1}
                >
                  Remove floor
                </button>
              </div>
            </div>

            <div className="space-y-3 rounded-[18px] border border-white/8 bg-black/20 p-3">
              <label className="block text-[10px] uppercase tracking-[0.22em] text-gray-400">Room name</label>
              <input
                value={manualRoomDraft}
                onChange={(event) => setManualRoomDraft(event.target.value)}
                placeholder="living room"
                className="w-full rounded-[14px] border border-white/10 bg-black/30 px-3 py-2 text-sm text-gray-100 outline-none transition placeholder:text-gray-500 focus:border-purple-300/50 focus:ring-2 focus:ring-purple-400/20"
              />
              <div className="flex flex-wrap gap-2">
                {[
                  "living room",
                  "bedroom",
                  "kitchen",
                  "dining",
                  "bathroom",
                  "study",
                  "utility",
                  "balcony",
                ].map((roomType) => (
                  <button
                    key={roomType}
                    type="button"
                    onClick={() => setManualRoomDraft(roomType)}
                    className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] uppercase tracking-[0.2em] text-gray-200 transition hover:bg-white/10"
                  >
                    {roomType}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={addManualRoom}
                  className="rounded-full border border-purple-400/25 bg-purple-400/10 px-3 py-1.5 text-[10px] uppercase tracking-[0.22em] text-purple-100 transition hover:bg-purple-400/20"
                >
                  Add room
                </button>
                <button
                  type="button"
                  onClick={commitSelectedRoomLabel}
                  disabled={!selectedRoomSummary}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] uppercase tracking-[0.22em] text-gray-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Rename selected room
                </button>
                <button
                  type="button"
                  onClick={() => selectedRoomSummary && duplicateSelectedRoom(selectedRoomSummary.floorIndex, selectedRoomSummary.roomIndex)}
                  disabled={!selectedRoomSummary}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] uppercase tracking-[0.22em] text-gray-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Duplicate selected
                </button>
                <button
                  type="button"
                  onClick={() => selectedRoomSummary && removeSelectedRoom(selectedRoomSummary.floorIndex, selectedRoomSummary.roomIndex)}
                  disabled={!selectedRoomSummary}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] uppercase tracking-[0.22em] text-gray-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Remove selected
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {spec?.status === "needs_clarification" ? (
        <div className="p-10 flex flex-col items-center justify-center text-center">
          <div className="w-16 h-16 rounded-full bg-purple-500/20 flex items-center justify-center mb-4">
            <svg className="w-8 h-8 text-purple-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-white mb-2">More Information Needed</h3>
          <p className="text-gray-400 text-sm max-w-md">
            The AI needs a bit more data before generating the floor plan. Please review the questions in the chat below and provide the missing details (e.g., plot size, style, or number of storeys).
          </p>
        </div>
      ) : (
        <div className={`grid gap-4 p-5 xl:grid-cols-[170px_minmax(0,1fr)_260px] ${embedded ? "xl:gap-3" : ""}`}>
          <aside className="space-y-4">
            <div className="rounded-[24px] border border-white/10 bg-[#0d1017] p-4">
              <p className="text-[10px] uppercase tracking-[0.28em] text-purple-200/70">CAD tools</p>
              <div className="mt-4 space-y-3">
                <button
                  type="button"
                  aria-pressed={activeTool === "select"}
                  onClick={() => {
                    setActiveTool("select");
                    setCadStatus("Selection mode active");
                  }}
                  className={`w-full rounded-[14px] border px-3 py-2 text-left transition ${activeTool === "select" ? "border-purple-300/40 bg-purple-400/15 text-purple-50 shadow-[0_0_0_1px_rgba(196,181,253,0.16)]" : "border-white/10 bg-black/20 text-gray-300 hover:border-purple-400/20 hover:bg-white/5"}`}
                >
                  <span className="block text-[10px] uppercase tracking-[0.22em]">select</span>
                  <span className="mt-1 block text-[9px] uppercase tracking-[0.18em] text-gray-400">inspect and edit rooms</span>
                </button>

                {CAD_TOOL_GROUPS.map((group) => (
                  <details key={group.title} open={group.title === "Draw" || group.title === "Modify"} className="rounded-[18px] border border-white/8 bg-black/20 px-3 py-2">
                    <summary className="cursor-pointer list-none text-[10px] uppercase tracking-[0.24em] text-purple-200/80">
                      {group.title}
                    </summary>
                    <p className="mt-1 text-[10px] leading-5 text-gray-400">{group.description}</p>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {group.tools.map((tool) => {
                        const isActive = activeTool === tool;

                        return (
                          <button
                            key={`${group.title}-${tool}`}
                            type="button"
                            aria-pressed={isActive}
                            onClick={() => {
                              setActiveTool(tool);
                              setCadStatus(`${tool.toUpperCase()} tool active`);
                            }}
                            className={`rounded-[14px] border px-3 py-2 text-left transition ${isActive ? "border-purple-300/40 bg-purple-400/15 text-purple-50 shadow-[0_0_0_1px_rgba(196,181,253,0.16)]" : "border-white/10 bg-black/20 text-gray-300 hover:border-purple-400/20 hover:bg-white/5"}`}
                          >
                            <span className="block text-[10px] uppercase tracking-[0.22em]">{tool}</span>
                          </button>
                        );
                      })}
                    </div>
                  </details>
                ))}
              </div>
            </div>

            <div className="rounded-[24px] border border-white/10 bg-[#0d1017] p-4">
              <p className="text-[10px] uppercase tracking-[0.28em] text-purple-200/70">Layers</p>
              <div className="mt-3 space-y-2">
                {floors.map((floor, index) => {
                  const isActive = activeFloorIndex === index;

                  return (
                    <button
                      key={floor.level}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setActiveFloorIndex(index)}
                      className={`flex w-full items-center justify-between gap-3 rounded-[16px] border px-3 py-2 text-left text-xs transition ${isActive ? "border-purple-300/40 bg-purple-400/12 text-gray-100" : "border-white/8 bg-black/20 text-gray-300 hover:border-purple-400/20 hover:bg-white/5"}`}
                    >
                      <span className="truncate text-gray-200">{floor.level}</span>
                      <span className="flex items-center gap-2">
                        {isActive && (
                          <span className="rounded-full border border-purple-400/20 bg-purple-400/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.22em] text-purple-100">
                            Active
                          </span>
                        )}
                        <span className="rounded-full border border-purple-400/20 bg-purple-400/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.22em] text-purple-100">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 rounded-[24px] border border-white/10 bg-[#0d1017] px-4 py-3">
              <div>
                <p className="text-[10px] uppercase tracking-[0.28em] text-purple-200/70">Viewport</p>
                <div className="flex items-center gap-3">
                  <h3 className="mt-1 text-sm font-semibold text-white">{viewportTitle}</h3>
                  <button
                    onClick={handleAnalyzeModel}
                    disabled={isAnalyzing}
                    className={`mt-1 flex items-center gap-1.5 px-3 py-1 rounded-full border border-purple-500/30 bg-purple-500/10 text-[10px] uppercase tracking-wider text-purple-200 transition hover:bg-purple-500/20 disabled:opacity-50`}
                  >
                    <Sparkles className={`w-3 h-3 ${isAnalyzing ? "animate-spin" : ""}`} />
                    {isAnalyzing ? "Analyzing..." : "AI Analyze"}
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveView("3d")}
                  className={`rounded-full border px-3 py-1.5 text-[10px] uppercase tracking-[0.22em] transition ${activeView === "3d" ? "border-purple-300/40 bg-purple-400/20 text-purple-50" : "border-white/10 bg-white/5 text-gray-300 hover:bg-white/10"}`}
                >
                  3D
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView("dwg")}
                  className={`rounded-full border px-3 py-1.5 text-[10px] uppercase tracking-[0.22em] transition ${activeView === "dwg" ? "border-purple-300/40 bg-purple-400/20 text-purple-50" : "border-white/10 bg-white/5 text-gray-300 hover:bg-white/10"}`}
                >
                  DWG
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView("cad")}
                  className={`rounded-full border px-3 py-1.5 text-[10px] uppercase tracking-[0.22em] transition ${activeView === "cad" ? "border-purple-300/40 bg-purple-400/20 text-purple-50" : "border-white/10 bg-white/5 text-gray-300 hover:bg-white/10"}`}
                >
                  CAD
                </button>
                <span className="rounded-full border border-purple-400/20 bg-purple-400/10 px-3 py-1.5 text-[10px] uppercase tracking-[0.22em] text-purple-100">
                  {activeFloorLabel}
                </span>
              </div>
            </div>

            {activeView === "cad" ? (
              <div className="min-h-[500px]">
                <CadWorkspace
                  archetype={spec?.houseConcept?.archetype || "house"}
                  modifiers={spec?.houseConcept?.modifiers || []}
                  plotWidthFt={plotWidth}
                  plotDepthFt={plotDepth}
                  floorIndex={cadFloorIndex}
                  onFloorChange={setCadFloorIndex}
                />
              </div>
            ) : activeView === "dwg" ? (
              <HouseDwgViewport
                spec={spec}
                floors={floors}
                semanticIR={result.semanticIR} // Level 21: Pass IR
                embedded={embedded}
                activeTool={activeTool}
                activeFloorIndex={activeFloorIndex}
                selectedRoom={selectedRoom}
                cadMarks={cadMarks}
                onRoomClick={handleFloorRoomClick}
                onBlankClick={handleBlankPlanClick}
                showDimensions={activeTool === "measure" || activeTool === "dimension"}
              />
            ) : result.babylonCode ? (
              <BabylonModelViewport
                babylonCode={result.babylonCode}
                className="w-full h-full"
              />
            ) : (
              <HouseModelViewport
                ref={viewportRef}
                dslSource={dslSource}
                semanticIR={result.semanticIR}
                embedded={embedded}
                externalModelUrl={selectedExternalModel || undefined}
                onFootprintExtracted={handleFootprintExtracted}
                plotWidth={plotWidth}
                plotDepth={plotDepth}
              />
            )}

          </div>

          <aside className="space-y-4">
            <div className="rounded-[24px] border border-white/10 bg-[#0d1017] p-4">
              <p className="text-[10px] uppercase tracking-[0.28em] text-purple-200/70">Inspector</p>
              <div className="mt-3 space-y-3 text-sm text-gray-200">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-gray-400">Status</span>
                  <span>{spec?.status || "unknown"}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-gray-400">Style</span>
                  <span>{spec?.building?.style || "unknown"}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-gray-400">Entrance</span>
                  <span>{spec?.site?.roadFacing || "unknown"}</span>
                </div>

                <div className="rounded-[18px] border border-purple-400/15 bg-purple-400/5 p-3 text-xs leading-5 text-purple-100/85">
                  {spec?.source === "local"
                    ? "DSL generated locally in the popup and rendered as a 3D model."
                    : "Backend-generated DSL rendered inside the workspace."}
                </div>

                <div className="rounded-[18px] border border-white/8 bg-black/20 p-3 text-xs leading-5 text-gray-200">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-gray-400">Selected room</span>
                    <span>{selectedRoomSummary ? selectedRoomSummary.roomLabel : "none"}</span>
                  </div>
                  {selectedRoomSummary && (
                    <div className="mt-2 text-[10px] uppercase tracking-[0.22em] text-purple-200/70">
                      {selectedRoomSummary.floor.level}
                    </div>
                  )}
                  {selectedRoomSummary && activeTool !== "select" && (
                    <button
                      type="button"
                      onClick={() => handleFloorRoomClick(selectedRoomSummary.floorIndex, selectedRoomSummary.roomIndex)}
                      className="mt-3 w-full rounded-full border border-purple-400/20 bg-purple-400/10 px-3 py-2 text-[10px] uppercase tracking-[0.22em] text-purple-100 transition hover:bg-purple-400/20"
                    >
                      Apply {activeTool} to selected room
                    </button>
                  )}
                </div>

                <div className="rounded-[18px] border border-purple-400/15 bg-purple-400/5 p-3 text-xs leading-6 text-gray-200">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="text-[10px] uppercase tracking-[0.24em] text-purple-200/70">Professional support</span>
                      <p className="mt-1 text-sm font-semibold text-white">Find nearby lawyers & architects</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenProfessionals?.({ requestSummary: requestText, guidanceNote: professionalGuidance.note })}
                      className="rounded-full border border-purple-400/20 bg-purple-400/10 px-3 py-2 text-[10px] uppercase tracking-[0.2em] text-purple-100 transition hover:bg-purple-400/20"
                    >
                      Open list
                    </button>
                  </div>
                  <p className="mt-2 text-gray-300">{professionalGuidance.note}</p>
                </div>

                <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words rounded-[18px] border border-white/8 bg-black/20 p-3 text-xs leading-5 text-gray-300">
                  {houseSummary}
                </pre>

                <details className="rounded-[18px] border border-white/8 bg-black/20 px-3 py-2 text-xs text-gray-300">
                  <summary className="cursor-pointer list-none text-[10px] uppercase tracking-[0.24em] text-purple-200/70">
                    DSL source
                  </summary>
                  <pre className="mt-3 max-h-56 overflow-y-auto whitespace-pre-wrap break-words leading-5 text-gray-300">
                    {dslSource}
                  </pre>
                </details>
              </div>
            </div>

            <div className="rounded-[24px] border border-white/10 bg-[#0d1017] p-4">
              <p className="text-[10px] uppercase tracking-[0.28em] text-purple-200/70">Law review</p>
              <pre className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-gray-200">
                {formatLawReviewSummary(lawReview, result.lawReviewError)}
              </pre>
            </div>
          </aside>
        </div>
      )}

      <div className="border-t border-white/8 bg-black/20 px-5 py-3">
        <div className="flex flex-wrap gap-2">
          {summaryTags.map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-purple-400/20 bg-purple-400/10 px-3 py-1 text-[10px] uppercase tracking-[0.24em] text-purple-100"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>
    </motion.section>
  );
}

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [attachedDocuments, setAttachedDocuments] = useState<File[]>([]);
  const [started, setStarted] = useState(false);
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [chatHistory, setChatHistory] = useState<ChatHistoryItem[]>([]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [generatorPrompt, setGeneratorPrompt] = useState("");
  const [generatorPreviewResult, setGeneratorPreviewResult] = useState<PlannerResult | null>(null);
  const [plannerResult, setPlannerResult] = useState<PlannerResult | null>(null);
  const [professionalsDrawerOpen, setProfessionalsDrawerOpen] = useState(false);
  const [professionalsDrawerContext, setProfessionalsDrawerContext] = useState<ProfessionalsDrawerContext | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Scoped State for Viewports
  const [activeView, setActiveView] = useState<"3d" | "dwg" | "cad">("3d");
  const [cadFloorIndex, setCadFloorIndex] = useState(0);
  const [selectedExternalModel, setSelectedExternalModel] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const landingComposerRef = useRef<HTMLTextAreaElement>(null);
  const chatComposerRef = useRef<HTMLTextAreaElement>(null);
  const generatorTextareaRef = useRef<HTMLTextAreaElement>(null);
  const documentPickerRef = useRef<HTMLInputElement>(null);
  const popupResult = generatorOpen ? (plannerResult ?? generatorPreviewResult) : plannerResult;

  const openDocumentPicker = () => {
    documentPickerRef.current?.click();
  };

  const handleDocumentSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = event.currentTarget.files ? Array.from(event.currentTarget.files) : [];

    if (selectedFiles.length === 0) {
      return;
    }

    setAttachedDocuments((current) => {
      const next = [...current];
      selectedFiles.forEach((file) => {
        const alreadyAdded = next.some(
          (existing) =>
            existing.name === file.name &&
            existing.size === file.size &&
            existing.lastModified === file.lastModified
        );

        if (!alreadyAdded) {
          next.push(file);
        }
      });
      return next;
    });

    event.currentTarget.value = "";
  };

  const removeAttachedDocument = (index: number) => {
    setAttachedDocuments((current) => current.filter((_, currentIndex) => currentIndex !== index));
  };

  const buildPromptWithAttachments = (prompt: string) => {
    if (attachedDocuments.length === 0) {
      return prompt;
    }

    const attachmentSummary = attachedDocuments
      .map((file) => `- ${file.name} (${formatFileSize(file.size)})`)
      .join("\n");

    return `${prompt}\n\nAttached documents:\n${attachmentSummary}`;
  };

  useLayoutEffect(() => {
    resizeTextarea(landingComposerRef.current, 52, 180);
  }, [input, started]);

  useLayoutEffect(() => {
    resizeTextarea(chatComposerRef.current, 52, 160);
  }, [input, started]);

  useLayoutEffect(() => {
    resizeTextarea(generatorTextareaRef.current, 56, 320);
  }, [generatorPrompt, generatorOpen]);

  const scrollByWheel = (element: HTMLElement, deltaY: number) => {
    if (element.scrollHeight <= element.clientHeight + 1) {
      return false;
    }

    const maxScrollTop = element.scrollHeight - element.clientHeight;
    const nextScrollTop = Math.max(0, Math.min(maxScrollTop, element.scrollTop + deltaY));
    if (nextScrollTop === element.scrollTop) {
      return false;
    }

    element.scrollTop = nextScrollTop;
    return true;
  };

  const handlePopupWheel = (event: React.WheelEvent<HTMLElement>) => {
    const target = event.currentTarget;
    if (scrollByWheel(target, event.deltaY)) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const handleOverlayWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) {
      return;
    }

    if (scrollByWheel(event.currentTarget, event.deltaY)) {
      event.preventDefault();
    }
  };

  useEffect(() => {
    if (!generatorOpen || typeof window === "undefined") {
      return;
    }

    const hasScrollableContent = (element: HTMLElement | null) => {
      return Boolean(element && element.scrollHeight > element.clientHeight + 1);
    };

    const canElementScroll = (element: HTMLElement) => {
      const style = window.getComputedStyle(element);
      return ["auto", "scroll", "overlay"].includes(style.overflowY);
    };

    const findScrollableAncestor = (startNode: EventTarget | null) => {
      let current = startNode instanceof HTMLElement ? startNode : null;
      while (current) {
        if (canElementScroll(current) && hasScrollableContent(current)) {
          return current;
        }

        current = current.parentElement;
      }

      return null;
    };

    const getActiveScrollTarget = (event: WheelEvent) => {
      const eventPath = typeof event.composedPath === "function" ? event.composedPath() : [];
      const pathElements = eventPath.filter((node): node is HTMLElement => node instanceof HTMLElement);

      const paneTarget = pathElements.find((element) =>
        (element.classList.contains("generator-controls-pane") ||
          element.classList.contains("generator-preview-pane") ||
          element.classList.contains("generator-dialog")) &&
        hasScrollableContent(element)
      );

      if (paneTarget) {
        return paneTarget;
      }

      const ancestorTarget = findScrollableAncestor(event.target);
      if (ancestorTarget) {
        return ancestorTarget;
      }

      const popupSelectors = [
        ".generator-controls-pane",
        ".generator-preview-pane",
        ".generator-dialog",
        ".fixed.inset-0.z-50.flex > :not(.absolute)",
        ".fixed.inset-0.z-50.flex.items-center.justify-center.px-4.py-6 > :not(:first-child)",
      ];

      for (const selector of popupSelectors) {
        const element = document.querySelector(selector) as HTMLElement | null;
        if (hasScrollableContent(element)) {
          return element;
        }
      }

      const legacyDialog = document.querySelector(".fixed.inset-0.z-50.flex > :not(.absolute)") as HTMLElement | null;
      if (hasScrollableContent(legacyDialog)) {
        return legacyDialog;
      }

      return null;
    };

    const handleDocumentWheel = (event: WheelEvent) => {
      const target = getActiveScrollTarget(event);
      if (!target) {
        return;
      }

      if (scrollByWheel(target, event.deltaY)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    document.addEventListener("wheel", handleDocumentWheel, { passive: false });
    return () => {
      document.removeEventListener("wheel", handleDocumentWheel);
    };
  }, [generatorOpen]);

  useEffect(() => {
    if (!generatorOpen || !generatorPrompt.trim() || plannerResult) {
      setGeneratorPreviewResult(null);
      return;
    }

    let cancelled = false;
    setGeneratorPreviewResult(null);

    const timer = window.setTimeout(() => {
      if (cancelled) {
        return;
      }

      try {
        setGeneratorPreviewResult(buildLocalPlannerResult(generatorPrompt.trim(), "create", null));
      } catch {
        setGeneratorPreviewResult(null);
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [generatorOpen, generatorPrompt, plannerResult]);

  const addBotMessage = (content: string) => {
    setMessages(prev => [...prev, { role: "bot", content }]);
  };

  const submitPrompt = async (prompt: string, intent: PromptIntent) => {
    console.log("[ArchGPT v3.2] submitPrompt initiated", { intent });
    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) return false;

    const userMessage: Message = { role: "user", content: trimmedPrompt };
    setMessages((current) => [...current, userMessage]);
    setStarted(true);
    setInput("");
    setIsSubmitting(true);

    const previousSpec = intent === "modify" ? plannerResult?.spec || null : null;
    let localFallback: PlannerResult | null = null;

    try {
      console.log("[ArchGPT] Building local fallback...");
      localFallback = buildLocalPlannerResult(trimmedPrompt, intent, previousSpec);
      
      console.log("[ArchGPT] Calling house-spec API...");
      const payload = await requestHousePlan(trimmedPrompt, intent, previousSpec) as HouseSpecResponse & { externalModels?: any[] };
      
      const spec = payload.spec || ({} as HouseSpec);
      const lawReview = payload.lawReview || null;
      const lawReviewError = payload.lawReviewError || "";
      const externalModels = payload.externalModels || [];
      const dsl = payload.dsl || buildHouseDsl(spec, getStructureFloors(spec));

      let semanticIR: ArchitecturalIR | undefined;
      let babylonCode: string | undefined;

      if (intent === "create" && spec.status === "ready") {
        // Run Babylon and IR generation in parallel for better speed
        try {
          console.log("[ArchGPT] Initiating 3D generation pipeline...");
          
          const [irPromise, structurePromise] = [
            fetchWithTimeout(`${ARCHGPT_API_BASE}/api/generate-3d`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ prompt: trimmedPrompt }),
              timeout: 1800000,
            }),
            fetchWithTimeout(`${ARCHGPT_API_BASE}/api/generate-structure`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ prompt: trimmedPrompt, previousSpec }),
              timeout: 1800000,
            })
          ];

          const [irResponse, structureResponse] = await Promise.allSettled([irPromise, structurePromise]);

          if (irResponse.status === "fulfilled" && irResponse.value.ok) {
            semanticIR = await irResponse.value.json();
            console.log("[ArchGPT] Semantic IR received.");
          }

          if (structureResponse.status === "fulfilled" && structureResponse.value.ok) {
            const structureData = await structureResponse.value.json();
            if (structureData.ok && structureData.structure?.babylonCode) {
              babylonCode = structureData.structure.babylonCode;
              console.log("[ArchGPT] BabylonJS code received.");
            }
          }
        } catch (genError) {
          console.warn("[ArchGPT] 3D generation pipeline encountered errors", genError);
        }
      }

      const nextResult: PlannerResult = { spec, lawReview, lawReviewError, dsl, semanticIR, babylonCode, externalModels };
      console.log("[ArchGPT] Updating results.");

      // RNG Auto-Selection: Only load a curated model if dynamic IR generation skipped
      if (!semanticIR && externalModels.length > 0) {
        const autoModel = externalModels[0];
        console.log("[ArchGPT] RNG Auto-loading model (fallback):", autoModel.title);
        
        // Fetch the real download URL (handles local- IDs automatically now)
        try {
          const resp = await fetch(`${ARCHGPT_API_BASE}/api/get-model-download?uid=${autoModel.id}`);
          const data = await resp.json();
          if (data.ok && data.download?.gltf?.url) {
             setSelectedExternalModel(data.download.gltf.url);
             setActiveView("3d");
          }
        } catch (e) {
          console.error("RNG Auto-load failed", e);
        }
      }

      setPlannerResult(nextResult);
      setMessages((current) => [
        ...current,
        {
          role: "bot",
          content: buildBotReply(spec, lawReview, lawReviewError),
        },
      ]);

      return true;
    } catch (error) {
      console.error("[ArchGPT] submitPrompt error:", error);
      const nextResult: PlannerResult = localFallback || buildEmergencyPlannerResult(trimmedPrompt, error);

      setPlannerResult(nextResult);
      setMessages((current) => [
        ...current,
        {
          role: "bot",
          content: buildBotReply(nextResult.spec, nextResult.lawReview, nextResult.lawReviewError),
        },
      ]);
      return true;
    } finally {
      setIsSubmitting(false);
      console.log("[ArchGPT] submitPrompt completed.");
    }
  };

  const submitLawPrompt = async (prompt: string) => {
    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) return false;

    const userMessage: Message = { role: "user", content: trimmedPrompt };
    setMessages((current) => [...current, userMessage]);
    setStarted(true);
    setInput("");
    setPlannerResult(null);
    setIsSubmitting(true);

    try {
      const answer = await requestLawChat(trimmedPrompt);
      setMessages((current) => [
        ...current,
        {
          role: "bot",
          content: answer,
        },
      ]);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setMessages((current) => [
        ...current,
        {
          role: "bot",
          content: `Law chat unavailable: ${message}`,
        },
      ]);
      return true;
    } finally {
      setIsSubmitting(false);
    }
  };

  const openGenerator = (prompt: string) => {
    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) return;

    setGeneratorPrompt(trimmedPrompt);
    setPlannerResult(null);
    setStarted(true);
    setInput("");
    setGeneratorOpen(true);
  };

  const closeGenerator = () => {
    setGeneratorOpen(false);
  };

  const handleSend = (overridePrompt?: string) => {
    const submittedPrompt = (overridePrompt ?? input).trim();
    if (!submittedPrompt && attachedDocuments.length === 0) return;

    const promptWithAttachments = buildPromptWithAttachments(submittedPrompt || "Review the attached documents");

    const intent = classifyPromptIntent(promptWithAttachments);
    if (shouldOpenGenerator(promptWithAttachments, intent)) {
      openGenerator(promptWithAttachments);
      setAttachedDocuments([]);
      return;
    }

    if (isLawPrompt(promptWithAttachments)) {
      void submitLawPrompt(promptWithAttachments);
      setAttachedDocuments([]);
      return;
    }

    void submitPrompt(promptWithAttachments, intent);
    setAttachedDocuments([]);
  };

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSend();
    }
  };

  const handleGeneratorConfirm = async () => {
    const submittedPrompt = generatorPrompt.trim();
    if (!submittedPrompt) return;

    await submitPrompt(submittedPrompt, "create");
  };

  const handleNewChat = () => {
    if (messages.length > 0) {
      const title = messages[0]?.content.slice(0, 25) || "New Chat";
      setChatHistory((current) => [
        { id: Date.now(), title, messages, plannerResult },
        ...current,
      ]);
    }
    setMessages([]);
    setInput("");
    setAttachedDocuments([]);
    setStarted(false);
    setGeneratorOpen(false);
    setGeneratorPrompt("");
    setPlannerResult(null);
  };

  const openProfessionalsDrawer = (context: ProfessionalsDrawerContext) => {
    setProfessionalsDrawerContext(context);
    setProfessionalsDrawerOpen(true);
  };

  return (
    <>
      <div className="fixed top-0 left-0 right-0 z-[9999] bg-red-600 text-white text-center py-1 text-xs font-bold uppercase tracking-widest">
        ENGINE v3.2 ACTIVE - CACHE PURGE TEST
      </div>
      <input
        ref={documentPickerRef}
        type="file"
        multiple
        accept=".pdf,.txt,.docx,.png,.jpg,.jpeg,.webp,.gif"
        onChange={handleDocumentSelect}
        className="hidden"
      />
      <AnimatePresence mode="wait">
      {!started ? (
        // --- LANDING SCREEN ---
        <motion.main
          key="landing"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8, ease: "easeInOut" }}
          className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-[#0e0e0e] to-[#1a1a1a] text-gray-100 relative"
        >
          <motion.h1
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -40 }}
            transition={{ duration: 0.8, ease: "easeInOut" }}
            className="text-5xl font-bold mb-10 bg-gradient-to-r from-purple-400 to-pink-500 bg-clip-text text-transparent"
          >
            ArchGPT
          </motion.h1>
          
          <motion.div
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            transition={{ duration: 0.8, ease: "easeInOut" }}
            className="w-full max-w-2xl px-4"
          >
            <div className="flex gap-4 mb-6 justify-center">
              <button
                onClick={() => setIsWizardOpen(true)}
                className="flex items-center gap-2 px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white rounded-full font-bold transition shadow-lg shadow-purple-500/20"
              >
                <Sparkles className="w-5 h-5" />
                Start Guided Design
              </button>
            </div>
            {attachedDocuments.length > 0 && (
              <div className="mb-3 flex flex-wrap justify-center gap-2">
                {attachedDocuments.map((file, index) => (
                  <span
                    key={`${file.name}-${file.size}-${file.lastModified}`}
                    className="inline-flex items-center gap-2 rounded-full border border-blue-400/30 bg-blue-500/10 px-3 py-1 text-xs text-blue-100"
                  >
                    <span className="max-w-[12rem] truncate">{file.name}</span>
                    <span className="text-blue-200/70">{formatFileSize(file.size)}</span>
                    <button
                      type="button"
                      onClick={() => removeAttachedDocument(index)}
                      className="text-blue-100/80 transition hover:text-white"
                      aria-label={`Remove ${file.name}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="relative">
              <button
                type="button"
                onClick={openDocumentPicker}
                className="absolute left-4 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-white/10 bg-white/5 text-2xl leading-none text-white transition hover:border-blue-400 hover:bg-blue-600"
                aria-label="Attach documents"
                title="Attach documents"
              >
                +
              </button>
              <textarea
                ref={landingComposerRef}
                rows={1}
                placeholder="Ask me anything..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleComposerKeyDown}
                className="w-full min-h-[52px] resize-none overflow-hidden rounded-[30px] border border-purple-400/60 bg-[#161616] pl-16 pr-16 py-3.5 text-lg leading-7 focus:outline-none focus:ring-2 focus:ring-purple-400 focus:border-transparent transition duration-200 placeholder-gray-500 shadow-[0_0_20px_rgba(168,85,247,0.1)]"
              />
              <button
                onClick={() => handleSend()}
                className="absolute bottom-4 right-4 rounded-full bg-purple-500 p-3 transition duration-200 hover:bg-purple-600"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.5}
                  stroke="white"
                  className="w-5 h-5"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M4.5 12h15m0 0l-6-6m6 6l-6 6"
                  />
                </svg>
              </button>
            </div>
            <p className="mt-4 text-center text-xs text-gray-400">
              Create-style prompts like make me, generate, create, build, or design open a focused popup first. Press Enter to send and Shift+Enter for a new line.
            </p>
          </motion.div>
        </motion.main>
      ) : (
        // --- CHAT SCREEN ---
        <motion.main
          key="chat"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8, ease: "easeInOut" }}
          className="flex h-screen bg-gradient-to-br from-[#0e0e0e] to-[#1a1a1a] text-gray-100"
        >
          {/* Sidebar */}
          <AnimatePresence>
            {isSidebarOpen && (
              <motion.aside
                initial={{ x: -250, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: -250, opacity: 0 }}
                transition={{ duration: 0.4, ease: "easeInOut" }}
                className="w-64 bg-[#111111] border-r border-gray-800 flex flex-col p-4"
              >
                <div className="flex-1 overflow-y-auto space-y-2">
                  {chatHistory.length === 0 ? (
                    <p className="text-gray-500 text-sm text-center">
                      No previous chats
                    </p>
                  ) : (
                    chatHistory.map((chat) => (
                      <button
                        key={chat.id}
                        className="w-full text-left text-gray-300 hover:bg-gray-800 p-3 rounded-lg text-sm transition"
                        onClick={() => {
                          setMessages(chat.messages);
                          setPlannerResult(chat.plannerResult || null);
                          setStarted(true);
                          setGeneratorOpen(false);
                          setGeneratorPrompt("");
                        }}
                      >
                        {chat.title}
                      </button>
                    ))
                  )}
                </div>
              </motion.aside>
            )}
          </AnimatePresence>

          {/* Main Chat Area */}
          <div className="flex-1 flex flex-col">
            {/* Header */}
            <header className="py-4 px-6 flex items-center justify-between border-b border-gray-800">
              <div className="flex items-center gap-4">
                <button
                  onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                  className="p-2 rounded-md hover:bg-gray-800 transition"
                >
                  <Menu className="w-5 h-5 text-gray-300" />
                </button>
                <h1 className="text-3xl font-bold bg-gradient-to-r from-purple-400 to-pink-500 bg-clip-text text-transparent">
                  ArchGPT
                </h1>
              </div>

              <button
                onClick={handleNewChat}
                className="inline-flex items-center gap-2 text-sm text-purple-400 hover:text-purple-300 border border-purple-500/40 hover:border-purple-400 rounded-full px-4 py-2 transition duration-200"
              >
                <Plus className="w-4 h-4" />
                New Chat
              </button>
            </header>

            {/* Chat Window */}
            <section className="flex-1 overflow-y-auto px-4 py-6 space-y-4">
              {plannerResult && (
                <PlannerResultPanel 
                  result={plannerResult} 
                  onOpenProfessionals={openProfessionalsDrawer} 
                  onBotMessage={addBotMessage}
                  activeView={activeView}
                  setActiveView={setActiveView}
                  cadFloorIndex={cadFloorIndex}
                  setCadFloorIndex={setCadFloorIndex}
                  selectedExternalModel={selectedExternalModel}
                  setSelectedExternalModel={setSelectedExternalModel}
                />
              )}

              {messages.map((msg, i) => (
                <div
                  key={i}
                  className={`flex ${
                    msg.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[75%] px-4 py-3 rounded-2xl text-sm ${
                      msg.role === "user"
                        ? "bg-purple-500 text-white rounded-br-none whitespace-pre-wrap"
                        : "bg-gray-800 text-gray-100 rounded-bl-none whitespace-normal"
                    }`}
                  >
                    {msg.role === "bot" ? (
                      <div className="space-y-2 text-gray-100">
                        {renderChatMessageContent(msg.content)}
                      </div>
                    ) : (
                      msg.content
                    )}
                  </div>
                </div>
              ))}
            </section>

            {/* Input Bar */}
            <footer className="border-t border-gray-800 p-4">
              <div className="max-w-3xl mx-auto space-y-3">
                {attachedDocuments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {attachedDocuments.map((file, index) => (
                      <span
                        key={`${file.name}-${file.size}-${file.lastModified}`}
                        className="inline-flex items-center gap-2 rounded-full border border-blue-400/30 bg-blue-500/10 px-3 py-1 text-xs text-blue-100"
                      >
                        <span className="max-w-[12rem] truncate">{file.name}</span>
                        <span className="text-blue-200/70">{formatFileSize(file.size)}</span>
                        <button
                          type="button"
                          onClick={() => removeAttachedDocument(index)}
                          className="text-blue-100/80 transition hover:text-white"
                          aria-label={`Remove ${file.name}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="relative flex items-end space-x-3">
                  <button
                    type="button"
                    onClick={openDocumentPicker}
                    className="absolute left-3 bottom-3 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-2xl leading-none text-white transition hover:border-blue-400 hover:bg-blue-600"
                    aria-label="Attach documents"
                    title="Attach documents"
                  >
                    +
                  </button>
                  <textarea
                    ref={chatComposerRef}
                    rows={1}
                    placeholder="Ask ArchGPT..."
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    className="flex-1 min-h-[52px] max-h-40 resize-none overflow-hidden rounded-[28px] border border-purple-500/30 bg-[#161616] pl-14 pr-5 py-2.5 text-sm leading-6 text-gray-200 focus:outline-none focus:ring-2 focus:ring-purple-400 transition"
                  />
                  <button
                    onClick={() => handleSend()}
                    disabled={isSubmitting}
                    className="self-end rounded-full bg-purple-500 p-3 transition hover:bg-purple-600 disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth={1.5}
                      stroke="white"
                      className="w-5 h-5"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M4.5 12h15m0 0l-6-6m6 6l-6 6"
                      />
                    </svg>
                  </button>
                </div>
              </div>
            </footer>
          </div>
        </motion.main>
      )}
      </AnimatePresence>

      <AnimatePresence>
        {generatorOpen && (
          <motion.div
            key="generator"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="generator-overlay fixed inset-0 z-50 flex items-start justify-center overflow-y-auto px-3 py-3 sm:px-6 sm:py-5"
            onWheelCapture={handleOverlayWheel}
          >
            <div className="generator-backdrop pointer-events-none absolute inset-0 bg-[#050608]/80 backdrop-blur-md" />
            <motion.div
              initial={{ y: 28, opacity: 0, scale: 0.98 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 20, opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.28, ease: "easeOut" }}
              className="generator-dialog relative flex min-h-[calc(100vh-1rem)] w-[calc(100vw-1rem)] max-w-none flex-col overflow-y-auto rounded-[28px] border border-white/12 bg-[linear-gradient(180deg,rgba(18,20,27,0.98),rgba(9,11,15,0.98))] text-gray-100 shadow-[0_30px_100px_rgba(0,0,0,0.72)] sm:min-h-[calc(100vh-2rem)] sm:w-[calc(100vw-2rem)]"
              onWheelCapture={handlePopupWheel}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-purple-300/80 to-transparent" />
              <div className="flex items-start justify-between gap-4 border-b border-white/8 px-6 py-5">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.32em] text-purple-200/70">
                    Generator popup
                  </p>
                  <h2 className="mt-2 text-2xl font-semibold text-white">
                    Generate the 3D model here
                  </h2>
                </div>
                <button
                  onClick={closeGenerator}
                  className="rounded-full border border-white/10 bg-white/5 p-2 text-gray-200 transition hover:bg-white/10"
                  aria-label="Close generator"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="generator-content-grid grid flex-1 min-h-0 gap-0 overflow-hidden grid-cols-[minmax(0,1.8fr)_minmax(320px,420px)]">
                <div className="generator-preview-pane min-h-0 overflow-y-scroll border-r border-white/8" onWheelCapture={handlePopupWheel}>
                  <div className="p-4 sm:p-5">
                    {popupResult ? (
                      <PlannerResultPanel 
                        result={popupResult} 
                        embedded 
                        onOpenProfessionals={openProfessionalsDrawer} 
                        onBotMessage={addBotMessage}
                        activeView={activeView}
                        setActiveView={setActiveView}
                        cadFloorIndex={cadFloorIndex}
                        setCadFloorIndex={setCadFloorIndex}
                        selectedExternalModel={selectedExternalModel}
                        setSelectedExternalModel={setSelectedExternalModel}
                      />
                    ) : generatorPrompt.trim() && !isSubmitting ? (
                      <div className="rounded-[22px] border border-purple-400/15 bg-[#0e1118] px-4 py-4 text-sm leading-6 text-gray-300">
                        Preparing the popup preview.
                      </div>
                    ) : isSubmitting ? (
                      <div className="rounded-[22px] border border-purple-400/15 bg-[#0e1118] px-4 py-4 text-sm leading-6 text-gray-300">
                        Generating the 3D model now.
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="generator-controls-pane min-h-0 overflow-y-scroll px-5 py-5 sm:px-6" onWheelCapture={handlePopupWheel}>
                  <div className="flex h-full min-h-0 flex-col gap-5">
                    <div className="flex-1 space-y-5 overflow-y-auto pr-1">
                      <div>
                        <p className="text-[10px] uppercase tracking-[0.32em] text-purple-200/70">
                          Prompt and controls
                        </p>
                        <p className="mt-2 text-sm leading-6 text-gray-300">
                          Create-style prompts like make me, generate, create, build, or design open this popup. The preview stays on the left so you can use the CAD tools while editing.
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {[
                          "make me",
                          "generate",
                          "create",
                          "build",
                          "design",
                        ].map((keyword) => (
                          <span
                            key={keyword}
                            className="rounded-full border border-purple-400/25 bg-purple-400/10 px-3 py-1 text-[10px] uppercase tracking-[0.24em] text-purple-100/80"
                          >
                            {keyword}
                          </span>
                        ))}
                      </div>

                      <div className="space-y-2">
                        <label className="text-xs uppercase tracking-[0.2em] text-gray-400">
                          House Request
                        </label>
                        <textarea
                          value={generatorPrompt}
                          onChange={(event) => setGeneratorPrompt(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" && !event.shiftKey) {
                              event.preventDefault();
                              if (!isSubmitting) {
                                void handleGeneratorConfirm();
                              }
                            }
                          }}
                          placeholder="Make me a G+3 street-facing modern house with parking for 2 cars"
                          ref={generatorTextareaRef}
                          rows={1}
                          className="min-h-[56px] w-full resize-none overflow-hidden rounded-[18px] border border-purple-400/20 bg-[#10131a] px-4 py-3 text-sm text-gray-100 outline-none transition placeholder:text-gray-500 focus:border-purple-300/50 focus:ring-2 focus:ring-purple-400/20"
                        />
                      </div>
                    </div>

                    <div className="shrink-0 border-t border-white/8 pt-4">
                      <div className="grid gap-3">
                        <button
                          onClick={() => void handleGeneratorConfirm()}
                          disabled={isSubmitting}
                          className="inline-flex items-center justify-center gap-2 rounded-full bg-purple-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-purple-400 disabled:cursor-not-allowed disabled:opacity-70"
                        >
                          <Sparkles className="h-4 w-4" />
                          {isSubmitting ? "Generating..." : plannerResult ? "Regenerate model" : "Generate 3D model"}
                        </button>
                        <button
                          onClick={closeGenerator}
                          disabled={isSubmitting}
                          className="rounded-full border border-white/10 bg-white/5 px-5 py-3 text-sm font-semibold text-gray-100 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-70"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ProfessionalsDrawer
        open={professionalsDrawerOpen}
        onClose={() => setProfessionalsDrawerOpen(false)}
        requestSummary={professionalsDrawerContext?.requestSummary || plannerResult?.spec?.request || generatorPrompt || input || "Nearby professional support"}
        guidanceNote={professionalsDrawerContext?.guidanceNote}
      />

      <DecisionTreeWizard 
        isOpen={isWizardOpen} 
        onClose={() => setIsWizardOpen(false)} 
        onComplete={(aiSpec) => {
          setIsWizardOpen(false);
          if (aiSpec) {
            setPlannerResult({
              spec: aiSpec,
              lawReview: null,
              lawReviewError: "",
              dsl: buildHouseDsl(aiSpec, aiSpec.floors || [])
            });
            setStarted(true);
          }
        }}
        initialPrompt={input}
      />
    </>
  );
}
