/** Local presentation preferences. These never change a model or source file. */
export const WORKSPACE_LAYOUT_KEY = "model-studio.workspace-layout.v1";
export const COLLAPSED_PANEL_WIDTH = 36;
export const SPLITTER_WIDTH = 6;
export const COMPACT_WORKSPACE_WIDTH = 760;
export const PANEL_LIMITS = {
  sidebar: { min: 180, max: 480, initial: 240 },
  inspector: { min: 220, max: 560, initial: 280 },
  // The palette has no persisted height any more: it is the last section in
  // stack order, so whenever it is open it is the last visible section and
  // flexes. This entry only retains its former 100px floor (and 1000px cap
  // for the allocation maths in renderedSectionHeights).
  palette: { min: 100, max: 1000, initial: 320 },
} as const;

/**
 * Persisted heights for the left-panel sections that can be sized by the
 * separator at their end. Defaults are the former navigation nominal
 * heights (models 100, views 80 from the old `navigationHeight` maths);
 * floors are the former CSS minima (models 96px, views 80px). Maximums are
 * widened to the available panel height at render time (see
 * renderedSectionHeights); these caps only bound the saved preference.
 */
export const SECTION_HEIGHT_LIMITS = {
  models: { min: 96, max: 1000, initial: 100 },
  views: { min: 80, max: 1000, initial: 80 },
} as const;

/** Sections whose height is persisted and sized by their end separator. */
export type SizedSidebarSection = keyof typeof SECTION_HEIGHT_LIMITS;

/** Hard floor for the canvas between the panel tracks (rendered widths only). */
export const CANVAS_MIN_WIDTH = 320;
export const AGENT_PANEL_LIMITS = { min: 340, max: 680, initial: 420 } as const;

export interface WorkspaceLayoutState {
  version: 1;
  sidebarWidth: number;
  inspectorWidth: number;
  /**
   * Persisted heights (px) of the Models and Views sections. A section's
   * saved height only renders while a later section is open below it (its
   * end separator is then shown); as the last visible section it flexes
   * instead. The palette section never appears here: it is always last in
   * stack order, so when open it always flexes.
   */
  sectionHeights: { models: number; views: number };
  inspectorCollapsed: boolean;
  sections: { models: boolean; views: boolean; palette: boolean; tools: boolean };
}

export function defaultWorkspaceLayout(): WorkspaceLayoutState {
  return {
    version: 1,
    sidebarWidth: 240,
    inspectorWidth: 280,
    sectionHeights: {
      models: SECTION_HEIGHT_LIMITS.models.initial,
      views: SECTION_HEIGHT_LIMITS.views.initial,
    },
    inspectorCollapsed: false,
    sections: { models: true, views: true, palette: true, tools: true },
  };
}

/**
 * The left panel has no whole-panel collapse of its own: it is collapsed
 * exactly when every rendered section is collapsed (no section open). The
 * very-left rail is a separate zone shown whenever at least one rendered
 * section is collapsed (see hasCollapsedSidebarSection).
 */
export function isSidebarCollapsed(sections: WorkspaceLayoutState["sections"]): boolean {
  return !sections.models && !sections.views && !sections.palette;
}

/** Whether the very-left 36px rail has any section name to list. */
export function hasCollapsedSidebarSection(sections: WorkspaceLayoutState["sections"]): boolean {
  return !sections.models || !sections.views || !sections.palette;
}

/** Rendered left-sidebar sections; `tools` is persisted but not rendered. */
export type SidebarSection = "models" | "views" | "palette";

/**
 * Toggle one rendered section independently: expanding or collapsing flips
 * only that section, so any number of sections may be open at once. The
 * unrendered `tools` flag is carried through untouched.
 */
export function toggleSectionState(
  sections: WorkspaceLayoutState["sections"],
  section: SidebarSection,
): WorkspaceLayoutState["sections"] {
  return {
    models: section === "models" ? !sections.models : sections.models,
    views: section === "views" ? !sections.views : sections.views,
    palette: section === "palette" ? !sections.palette : sections.palette,
    tools: sections.tools,
  };
}

export function clampSize(value: number, min: number, max: number): number {
  return Math.round(Math.max(min, Math.min(Math.max(min, max), value)));
}

export function readWorkspaceLayout(value: string | null): WorkspaceLayoutState {
  const defaults = defaultWorkspaceLayout();
  try {
    const parsed: unknown = value ? JSON.parse(value) : undefined;
    if (!parsed || typeof parsed !== "object" || !("version" in parsed) || parsed.version !== 1)
      return defaults;
    const input = parsed as Record<string, unknown>;
    for (const [key, limits] of [
      ["sidebarWidth", PANEL_LIMITS.sidebar],
      ["inspectorWidth", PANEL_LIMITS.inspector],
    ] as const) {
      const size = input[key];
      if (typeof size === "number" && Number.isFinite(size))
        defaults[key] = clampSize(size, limits.min, limits.max);
    }
    if (input.sectionHeights && typeof input.sectionHeights === "object") {
      const heights = input.sectionHeights as Record<string, unknown>;
      for (const key of ["models", "views"] as const) {
        const size = heights[key];
        const limits = SECTION_HEIGHT_LIMITS[key];
        if (typeof size === "number" && Number.isFinite(size))
          defaults.sectionHeights[key] = clampSize(size, limits.min, limits.max);
      }
    }
    // Legacy `paletteHeight` is accepted here and deliberately dropped:
    // the palette is now always the last visible section when open and
    // flexes to fill, so a stored palette height has no render effect.
    // It is not copied into the written shape.
    if (typeof input.inspectorCollapsed === "boolean")
      defaults.inspectorCollapsed = input.inspectorCollapsed;
    if (input.sections && typeof input.sections === "object") {
      const sections = input.sections as Record<string, unknown>;
      for (const key of ["models", "views", "palette", "tools"] as const) {
        if (typeof sections[key] === "boolean") defaults.sections[key] = sections[key];
      }
    }
    // Legacy records collapsed the whole left panel with a flag that no
    // longer exists. Preserve that intent in the new model: a legacy
    // collapsed panel becomes every section collapsed, unless the sections
    // already say so. The flag is dropped from the written shape.
    if (input.sidebarCollapsed === true && !isSidebarCollapsed(defaults.sections)) {
      defaults.sections = { models: false, views: false, palette: false, tools: false };
    }
  } catch {
    /* A damaged preference must never prevent the editor from opening. */
  }
  return defaults;
}

/** Preferred widths of the panels sharing the horizontal track budget. */
export interface JointPanelWidthsInput {
  readonly availableWidth: number;
  /** Preferred width of the opened sidebar content (the resizable part). */
  readonly sidebarWidth: number;
  /** True when no rendered sidebar section is open (content width 0). */
  readonly sidebarCollapsed: boolean;
  /**
   * True when at least one rendered section is collapsed, so the very-left
   * 36px rail is shown beside the content. Defaults to `sidebarCollapsed`
   * for legacy callers, where collapsed meant the whole 36px track.
   */
  readonly sidebarRail?: boolean;
  readonly inspectorWidth: number;
  readonly inspectorCollapsed: boolean;
  /** Preferred right-dock agent width; 0 keeps the agent out of the row budget. */
  readonly agentWidth: number;
  readonly agentMinimized: boolean;
}

export interface JointPanelWidths {
  /** Total left footprint: `sidebarRail + sidebarContent`. */
  readonly sidebar: number;
  /** Very-left rail width (36 when any section is collapsed, else 0). */
  readonly sidebarRail: number;
  /** Opened-content width; 0 when every section is collapsed. */
  readonly sidebarContent: number;
  readonly inspector: number;
  /** Rendered agent track width in the row; 0 when not docked right. */
  readonly agent: number;
  /**
   * One common rail at the right edge hosting the collapsed controls of every
   * right-aligned panel in the row (36px when any is collapsed/minimized).
   */
  readonly rightRail: number;
  readonly canvas: number;
  readonly splitters: number;
  /** Maximum opened-content width inside the same budget (rail excluded). */
  readonly sidebarMax: number;
  readonly inspectorMax: number;
  readonly agentMax: number;
}

/**
 * Fit sidebar, inspector, and a right-docked agent into one budget while
 * reserving CANVAS_MIN_WIDTH for the canvas. Excess over the budget is taken
 * proportionally from each panel's flexible amount (preferred minus minimum).
 * Saved preferences are never rewritten here; widening restores them.
 */
export function jointPanelWidths(input: JointPanelWidthsInput): JointPanelWidths {
  const agentInRow = input.agentWidth > 0;
  // In the right-dock row, collapsed panels render at 0 and share one common
  // 36px rail at the right edge; without the agent they keep their own tracks.
  const rightRail =
    agentInRow && (input.inspectorCollapsed || input.agentMinimized) ? COLLAPSED_PANEL_WIDTH : 0;
  // The very-left rail is fixed 36px beside the opened content; only the
  // content (preferred minus its minimum) is shrinkable in the budget.
  const sidebarRailWidth =
    (input.sidebarRail ?? input.sidebarCollapsed) ? COLLAPSED_PANEL_WIDTH : 0;
  const contentMin = input.sidebarCollapsed ? 0 : PANEL_LIMITS.sidebar.min;
  const sidebarMin = sidebarRailWidth + contentMin;
  const inspectorMin = input.inspectorCollapsed
    ? agentInRow
      ? 0
      : COLLAPSED_PANEL_WIDTH
    : PANEL_LIMITS.inspector.min;
  const agentMin = !agentInRow ? 0 : input.agentMinimized ? 0 : AGENT_PANEL_LIMITS.min;
  const sidebarPref =
    sidebarRailWidth +
    (input.sidebarCollapsed
      ? 0
      : clampSize(input.sidebarWidth, PANEL_LIMITS.sidebar.min, PANEL_LIMITS.sidebar.max));
  const inspectorPref = input.inspectorCollapsed
    ? inspectorMin
    : clampSize(input.inspectorWidth, inspectorMin, PANEL_LIMITS.inspector.max);
  const agentPref = !agentInRow
    ? 0
    : input.agentMinimized
      ? 0
      : clampSize(input.agentWidth, AGENT_PANEL_LIMITS.min, AGENT_PANEL_LIMITS.max);
  const splitters =
    (input.sidebarCollapsed ? 0 : SPLITTER_WIDTH) +
    (input.inspectorCollapsed ? 0 : SPLITTER_WIDTH) +
    (agentInRow && !input.agentMinimized ? SPLITTER_WIDTH : 0);
  const budget = Math.max(
    sidebarMin + inspectorMin + agentMin,
    input.availableWidth - CANVAS_MIN_WIDTH - splitters - rightRail,
  );
  let remainingExcess = Math.max(0, sidebarPref + inspectorPref + agentPref - budget);
  let remainingFlex =
    sidebarPref - sidebarMin + (inspectorPref - inspectorMin) + (agentPref - agentMin);
  const take = (flexible: number): number => {
    const reduction =
      remainingFlex > 0
        ? Math.min(flexible, Math.ceil((remainingExcess * flexible) / remainingFlex))
        : 0;
    remainingExcess -= reduction;
    remainingFlex -= flexible;
    return reduction;
  };
  const sidebar = sidebarPref - take(sidebarPref - sidebarMin);
  const inspector = inspectorPref - take(inspectorPref - inspectorMin);
  const agent = agentPref - take(agentPref - agentMin);
  const maxFor = (others: number, minimum: number, limit: number) =>
    clampSize(
      input.availableWidth - others - splitters - rightRail - CANVAS_MIN_WIDTH,
      minimum,
      limit,
    );
  return {
    sidebar,
    sidebarRail: sidebarRailWidth,
    sidebarContent: sidebar - sidebarRailWidth,
    inspector,
    agent,
    rightRail,
    canvas: input.availableWidth - splitters - rightRail - sidebar - inspector - agent,
    splitters,
    // The sidebar maximum budgets the content only: the fixed rail beside
    // it is reserved inside the same available width.
    sidebarMax: clampSize(
      input.availableWidth -
        (inspector + agent) -
        splitters -
        rightRail -
        CANVAS_MIN_WIDTH -
        sidebarRailWidth,
      contentMin,
      PANEL_LIMITS.sidebar.max,
    ),
    inspectorMax: maxFor(sidebar + agent, inspectorMin, PANEL_LIMITS.inspector.max),
    agentMax: !agentInRow
      ? 0
      : maxFor(sidebar + inspector, input.agentMinimized ? 0 : agentMin, AGENT_PANEL_LIMITS.max),
  };
}

/**
 * Whether a right-docked agent must fall back to bottom placement: the live
 * sidebar track, the inspector minimum (0px collapsed in the row), the agent
 * minimum (0px minimized in the row), the one common rail (36px when either
 * is collapsed/minimized), every visible splitter, and the canvas floor
 * together exceed the workspace width.
 */
export function rightDockOverflows(input: {
  readonly availableWidth: number;
  /**
   * Sidebar width to budget. The agent layout passes the rendered sidebar
   * track, which already includes the very-left rail when shown; callers
   * passing a content-only width set `sidebarRail` instead.
   */
  readonly sidebarWidth: number;
  readonly sidebarRail?: boolean;
  readonly sidebarCollapsed: boolean;
  readonly inspectorCollapsed: boolean;
  readonly agentMinimized: boolean;
}): boolean {
  const inspectorMin = input.inspectorCollapsed ? 0 : PANEL_LIMITS.inspector.min;
  const agentMin = input.agentMinimized ? 0 : AGENT_PANEL_LIMITS.min;
  const rightRail = input.inspectorCollapsed || input.agentMinimized ? COLLAPSED_PANEL_WIDTH : 0;
  const sidebarRail = input.sidebarRail ? COLLAPSED_PANEL_WIDTH : 0;
  const splitters =
    (input.sidebarCollapsed ? 0 : SPLITTER_WIDTH) +
    (input.inspectorCollapsed ? 0 : SPLITTER_WIDTH) +
    (input.agentMinimized ? 0 : SPLITTER_WIDTH);
  return (
    input.sidebarWidth +
      sidebarRail +
      inspectorMin +
      agentMin +
      rightRail +
      splitters +
      CANVAS_MIN_WIDTH >
    input.availableWidth
  );
}

/** Fit both preferred widths while reserving a useful canvas. Do not rewrite preferences. */
export function workspaceWidths(state: WorkspaceLayoutState, availableWidth: number) {
  const { sidebar, inspector } = jointPanelWidths({
    availableWidth,
    sidebarWidth: state.sidebarWidth,
    sidebarCollapsed: isSidebarCollapsed(state.sections),
    sidebarRail: hasCollapsedSidebarSection(state.sections),
    inspectorWidth: state.inspectorWidth,
    inspectorCollapsed: state.inspectorCollapsed,
    agentWidth: 0,
    agentMinimized: false,
  });
  return { sidebar, inspector };
}

/** Rendered heights and separator maxima for the left-panel section stack. */
export interface RenderedSectionHeights {
  /** Rendered height per section; 0 for a collapsed (absent) section. */
  readonly heights: Readonly<Record<SidebarSection, number>>;
  /**
   * Maximum height each section's end separator may move it to: what
   * remains after every earlier section's rendered height, every later
   * section's minimum, and every separator from this section on fits.
   * For the last visible section (which has no separator) this is simply
   * its rendered flex height.
   */
  readonly maxes: Readonly<Record<SidebarSection, number>>;
}

function sectionMinHeight(section: SidebarSection): number {
  return section === "palette" ? PANEL_LIMITS.palette.min : SECTION_HEIGHT_LIMITS[section].min;
}

function sectionMaxHeight(section: SidebarSection): number {
  return section === "palette" ? PANEL_LIMITS.palette.max : SECTION_HEIGHT_LIMITS[section].max;
}

/**
 * Fit the visible Models/Views/Objects stack into `availableHeight`.
 *
 * Every visible section except the last is rendered at its persisted
 * height (Models/Views only; the palette is last whenever it is open),
 * clamped so each later section keeps at least its minimum and the 6px
 * separators at the ends of the non-last sections fit. The last visible
 * section flexes into the remainder. Clamping is render-only: the saved
 * preferences are never rewritten here, so widening the panel restores
 * them. When the available height cannot cover every floor, each section
 * still renders at its minimum and the stack overflows its scroll area.
 */
export function renderedSectionHeights(input: {
  readonly availableHeight: number;
  readonly sections: WorkspaceLayoutState["sections"];
  readonly sectionHeights: WorkspaceLayoutState["sectionHeights"];
}): RenderedSectionHeights {
  const order: readonly SidebarSection[] = ["models", "views", "palette"];
  const visible = order.filter((section) => input.sections[section]);
  const heights: Record<SidebarSection, number> = { models: 0, views: 0, palette: 0 };
  const maxes: Record<SidebarSection, number> = {
    models: sectionMinHeight("models"),
    views: sectionMinHeight("views"),
    palette: sectionMinHeight("palette"),
  };
  let allocated = 0;
  visible.forEach((section, index) => {
    if (index < visible.length - 1) {
      const minsAfter = visible
        .slice(index + 1)
        .reduce((sum, later) => sum + sectionMinHeight(later), 0);
      // One separator at the end of this section and of every later
      // non-last section.
      const separatorsFromHere = (visible.length - 1 - index) * SPLITTER_WIDTH;
      const max = clampSize(
        input.availableHeight - allocated - minsAfter - separatorsFromHere,
        sectionMinHeight(section),
        sectionMaxHeight(section),
      );
      maxes[section] = max;
      const preferred =
        section === "palette" ? PANEL_LIMITS.palette.initial : input.sectionHeights[section];
      const rendered = clampSize(preferred, sectionMinHeight(section), max);
      heights[section] = rendered;
      allocated += rendered + SPLITTER_WIDTH;
    } else {
      heights[section] = Math.max(input.availableHeight - allocated, sectionMinHeight(section));
      maxes[section] = heights[section];
    }
  });
  return { heights, maxes };
}
