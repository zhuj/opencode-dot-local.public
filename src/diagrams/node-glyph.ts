import type { BpmnPrimitive } from "./bpmn-appearance.js";
import type { NodeGlyphPosition, NodeStyleIdentity } from "./node-style.js";

type Glyph = BpmnPrimitive[];
const path = (part: string, d: string): BpmnPrimitive => ({
  tag: "path",
  part,
  outline: false,
  attrs: { d },
});
const circle = (part: string, cx: number, cy: number, r: number): BpmnPrimitive => ({
  tag: "circle",
  part,
  outline: false,
  attrs: { cx, cy, r },
});
const rect = (
  part: string,
  x: number,
  y: number,
  width: number,
  height: number,
  rx = 1,
): BpmnPrimitive => ({ tag: "rect", part, outline: false, attrs: { x, y, width, height, rx } });

/** Original small symbols. Names are explicit style IDs, never inferred from user labels. */
const glyphs: Record<string, () => Glyph> = {
  object: () => [path("object", "M 0,-8 8,-4 V 5 L 0,9 -8,5 V -4 Z M -8,-4 0,0 8,-4 M 0,0 V 9")],
  concept: () => [path("concept", "M 0,-8 8,0 0,8 -8,0 Z")],
  folder: () => [path("folder", "M -9,-6 H -3 L -1,-3 H 9 V 7 H -9 Z")],
  layers: () => [path("layers", "M 0,-8 9,-3 0,2 -9,-3 Z M -9,1 0,6 9,1 M -9,5 0,10 9,5")],
  document: () => [
    path(
      "document",
      "M -7,-9 H 3 L 7,-5 V 9 H -7 Z M 3,-9 V -5 H 7 M -4,-1 H 4 M -4,3 H 4 M -4,6 H 1",
    ),
  ],
  package: () => [
    path(
      "package",
      "M 0,-9 9,-5 V 5 L 0,9 -9,5 V -5 Z M -9,-5 0,-1 9,-5 M 0,-1 V 9 M -5,-7 4,-3 V 1",
    ),
  ],
  calendar: () => [
    rect("calendar", -8, -7, 16, 15, 2),
    path(
      "calendar-grid",
      "M -8,-2 H 8 M -4,-10 V -5 M 4,-10 V -5 M -4,2 H -2 M 2,2 H 4 M -4,5 H -2",
    ),
  ],
  chart: () => [path("chart", "M -8,-8 V 8 H 9 M -4,5 V 0 M 1,5 V -4 M 6,5 V -7")],
  task: () => [
    rect("task", -8, -9, 16, 18, 2),
    rect("task-box", -5, -5, 3, 3, 0.3),
    path("task-lines", "M 1,-3.5 H 5 M -5,2 H 5 M -5,5 H 3"),
  ],
  queue: () => [
    rect("queue-row-one", -9, -8, 18, 5),
    rect("queue-row-two", -9, 0, 18, 5),
    path("queue-next", "M -6,9 H 6 M -6,-5.5 H -4 M -6,2.5 H -4"),
  ],
  epic: () => [
    path("epic-stack", "M -4,-9 H 8 V 5 M -7,-6 H 5 V 8"),
    rect("epic-card", -10, -3, 12, 14),
  ],
  feature: () => [
    rect("feature", -8, -8, 16, 16, 2),
    path("feature-detail", "M -4,-3 H 4 M -4,1 H 4 M -4,5 H 1"),
  ],
  story: () => [path("story", "M -9,-8 H 9 V 5 H -3 L -7,9 V 5 H -9 Z M -5,-3 H 5 M -5,1 H 2")],
  bug: () => [
    rect("bug-body", -4, -4, 8, 12, 4),
    path(
      "bug-legs",
      "M -3,-4 V -7 H 3 V -4 M 0,-3 V 7 M -8,-5 -4,-2 M 4,-2 8,-5 M -9,2 H -4 M 4,2 H 9 M -8,8 -4,5 M 4,5 8,8",
    ),
  ],
  issue: () => [path("issue", "M 0,-9 10,8 H -10 Z M 0,-3 V 2"), circle("issue-dot", 0, 5, 0.5)],
  improvement: () => [path("improvement", "M -8,7 V 2 H -3 V -2 H 2 V -7 H 8 M 3,-7 H 8 V -2")],
  chore: () => [
    path("chore", "M -8,8 -2,2 C -7,-3 -2,-10 3,-8 L 0,-4 4,0 8,-3 C 10,3 3,7 -1,3 L -7,9 Z"),
  ],
  spike: () => [
    path(
      "spike",
      "M -3,-9 H 3 M -2,-9 V -3 L -8,7 Q -9,9 -6,9 H 6 Q 9,9 8,7 L 2,-3 V -9 M -5,3 H 5",
    ),
  ],
  target: () => [
    circle("target", 0, 0, 8),
    circle("target-inner", 0, 0, 3),
    path("target-ray", "M 1,-1 8,-8"),
  ],
  flag: () => [path("flag", "M -6,9 V -9 M -6,-8 H 7 L 4,-3 7,2 H -6")],
  milestone: () => [path("milestone", "M 0,-8 8,0 0,8 -8,0 Z")],
  sync: () => [path("sync", "M -9,-3 H 7 L 3,-7 M 7,-3 3,1 M 9,4 H -7 L -3,8 M -7,4 -3,0")],
  syncpoint: () => [
    path("syncpoint-inputs", "M -10,-7 H -5 L 1,0 M -10,0 H 1 M -10,7 H -5 L 1,0"),
    circle("syncpoint-gate", 4, 0, 3),
  ],
  person: () => [
    circle("person-head", 0, -5, 3),
    path("person-body", "M -8,9 V 6 C -8,-1 8,-1 8,6 V 9"),
  ],
  team: () => [
    circle("team-person", -2, -5, 3),
    circle("team-partner", 6, -3, 2.5),
    path("team-body", "M -10,8 V 5 C -10,-1 6,-1 6,5 V 8 M 9,1 Q 12,3 11,8"),
  ],
  clock: () => [circle("clock", 0, 0, 9), path("clock-hands", "M 0,-5 V 0 L 4,3")],
  note: () => [
    path("note", "M -8,-9 H 4 L 8,-5 V 9 H -8 Z M 4,-9 V -5 H 8 M -4,-1 H 4 M -4,3 H 4"),
  ],
  link: () => [
    path(
      "link",
      "M -2,-1 2,-5 Q 7,-10 10,-5 Q 11,-2 8,1 L 5,4 M 2,1 -2,5 Q -7,10 -10,5 Q -11,2 -8,-1 L -5,-4 M -4,4 4,-4",
    ),
  ],
  branch: () => [
    circle("branch-root", -7, 0, 2),
    circle("branch-one", 7, -7, 2),
    circle("branch-two", 7, 7, 2),
    path("branch-links", "M -5,0 H 0 V -7 H 5 M 0,0 V 7 H 5"),
  ],
  board: () => [
    rect("board", -9, -8, 18, 16),
    path("board-columns", "M -3,-8 V 8 M 3,-8 V 8 M -7,-4 H -5 M -1,-4 H 1 M 5,1 H 7"),
  ],
  view: () => [
    rect("view", -9, -8, 18, 16),
    rect("view-node-one", -6, -4, 4, 3, 0.5),
    rect("view-node-two", 2, 2, 4, 3, 0.5),
    path("view-edge", "M -2,-2.5 H 0 V 3.5 H 2"),
  ],
  memory: () => [
    path("memory", "M -8,-7 Q -4,-10 0,-6 Q 4,-10 8,-7 V 7 Q 4,4 0,8 Q -4,4 -8,7 Z M 0,-6 V 8"),
  ],
  database: () => [
    path(
      "database",
      "M -8,-5 C -8,-10 8,-10 8,-5 V 6 C 8,11 -8,11 -8,6 Z M -8,-5 C -8,0 8,0 8,-5 M -8,1 C -8,6 8,6 8,1",
    ),
  ],
  component: () => [
    rect("component", -5, -8, 13, 16),
    rect("component-tab-one", -9, -5, 7, 4, 0.5),
    rect("component-tab-two", -9, 2, 7, 4, 0.5),
  ],
  process: () => [path("process", "M -9,-5 H 6 L 2,-9 M 6,-5 2,-1 M 9,5 H -6 L -2,1 M -6,5 -2,9")],
};

const aliases: Record<string, string> = {
  "file-text": "document",
  file: "document",
  "view-reference": "view",
  actor: "person",
  role: "person",
  user: "person",
  owner: "person",
  goal: "target",
  objective: "target",
  scope: "folder",
  phase: "layers",
  "work-package": "package",
  "planning-package": "calendar",
  "control-account": "chart",
  "task-queue": "queue",
  "work-item": "task",
  time: "clock",
  estimate: "chart",
  category: "layers",
  topic: "branch",
  relation: "link",
  requirement: "document",
  experiment: "spike",
  evidence: "link",
  function: "process",
  interface: "component",
};

/** Namespace-qualified defaults avoid interpreting unrelated types called “task” or “role”. */
const defaults: Record<string, Record<string, string>> = {
  universal: { concept: "concept", annotation: "note", view: "view", relation: "link" },
  wbs: {
    project: "folder",
    phase: "layers",
    deliverable: "document",
    "control-account": "chart",
    "work-package": "package",
    "planning-package": "calendar",
  },
  planning: { scope: "folder", phase: "layers", milestone: "milestone", syncpoint: "sync" },
  progress: {
    work_item: "task",
    checkpoint: "flag",
    outcome: "target",
    verification: "document",
    task_queue: "queue",
  },
  estimation: {
    root: "folder",
    section: "layers",
    task: "task",
    category: "layers",
    role: "person",
    estimate: "chart",
    note: "note",
  },
  mindmap: { topic: "branch" },
  memory: { memory: "memory", claim: "note", evidence: "link" },
};

export function defaultNodeGlyph(type: NodeStyleIdentity, fallbackSystemId?: string): string {
  const raw = type.localTypeId ?? type.id ?? "",
    separator = raw.indexOf(":");
  const system = type.systemId ?? (separator >= 0 ? raw.slice(0, separator) : fallbackSystemId);
  const local = separator >= 0 ? raw.slice(separator + 1) : raw;
  return (system && defaults[system]?.[local]) || (system === "memory" ? "memory" : "object");
}

export function nodeGlyph(icon: string, position: NodeGlyphPosition): BpmnPrimitive[] {
  const { x, y, size, color } = position;
  if (!icon || ![x, y, size].every(Number.isFinite) || size <= 0) return [];
  const name = icon.replace(/^(?:wbs|planning|progress|tasks)-/, "");
  const known = glyphs[aliases[name] ?? name];
  if (!known) {
    // Custom textual icon IDs remain visible; they are escaped text, never SVG markup.
    const words = icon
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean);
    const text = Array.from(
      words.length > 1
        ? words
            .slice(0, 3)
            .map((word) => Array.from(word)[0])
            .join("")
        : icon,
    )
      .slice(0, 3)
      .join("")
      .toUpperCase();
    return [
      {
        tag: "text",
        part: "custom-icon",
        outline: false,
        text,
        attrs: {
          x,
          y: y + size * 0.25,
          fill: color,
          "font-size": size * 0.52,
          "font-weight": 650,
          "font-family": "Inter, system-ui, sans-serif",
          "text-anchor": "middle",
        },
      },
    ];
  }
  return [
    {
      tag: "g",
      part: `glyph-${aliases[name] ?? name}`,
      outline: false,
      attrs: {
        transform: `translate(${x} ${y}) scale(${size / 20})`,
        stroke: color,
        fill: "none",
        "stroke-width": 1.65,
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "pointer-events": "none",
      },
      children: known(),
    },
  ];
}
