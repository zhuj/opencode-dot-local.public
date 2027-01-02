import { describe, expect, test } from "bun:test";
import {
  CANVAS_MIN_WIDTH,
  defaultWorkspaceLayout,
  hasCollapsedSidebarSection,
  isSidebarCollapsed,
  jointPanelWidths,
  readWorkspaceLayout,
  renderedSectionHeights,
  rightDockOverflows,
  toggleSectionState,
  workspaceWidths,
} from "../client/workspace-layout-state.js";

describe("workspace presentation preferences", () => {
  test("unavailable, corrupt, and future storage records keep the editor usable", () => {
    for (const value of [null, "", "{", "null", "42", '{"version":2,"sidebarCollapsed":true}']) {
      expect(readWorkspaceLayout(value)).toEqual(defaultWorkspaceLayout());
    }
  });

  test("restores valid choices while rejecting invalid fields and constraining saved dimensions", () => {
    expect(
      readWorkspaceLayout(
        JSON.stringify({
          version: 1,
          sidebarWidth: 999999,
          inspectorWidth: -12,
          paletteHeight: "300",
          sidebarCollapsed: true,
          inspectorCollapsed: "false",
          sections: { models: false, views: null, palette: false, tools: false, unexpected: true },
        }),
      ),
    ).toEqual({
      version: 1,
      sidebarWidth: 480,
      inspectorWidth: 220,
      sectionHeights: { models: 100, views: 80 },
      inspectorCollapsed: false,
      // Legacy sidebarCollapsed:true with an open section collapses every
      // section (see the migration test below) and drops the field.
      sections: { models: false, views: false, palette: false, tools: false },
    });
  });

  test("legacy sidebarCollapsed migrates into the section collapse model", () => {
    const record = (extra: Record<string, unknown>) => JSON.stringify({ version: 1, ...extra });
    // Legacy collapsed panel with sections open => every section collapsed.
    const migrated = readWorkspaceLayout(
      record({
        sidebarCollapsed: true,
        sections: { models: true, views: true, palette: true, tools: true },
      }),
    );
    expect(migrated.sections).toEqual({
      models: false,
      views: false,
      palette: false,
      tools: false,
    });
    expect("sidebarCollapsed" in migrated).toBe(false);
    // Already all-collapsed sections are left untouched (tools included).
    expect(
      readWorkspaceLayout(
        record({
          sidebarCollapsed: true,
          sections: { models: false, views: false, palette: false, tools: true },
        }),
      ).sections,
    ).toEqual({ models: false, views: false, palette: false, tools: true });
    // Absent or false legacy flag leaves the sections exactly as saved.
    const open = { models: true, views: false, palette: true, tools: true };
    expect(readWorkspaceLayout(record({ sections: open })).sections).toEqual(open);
    expect(
      readWorkspaceLayout(record({ sidebarCollapsed: false, sections: open })).sections,
    ).toEqual(open);
  });

  test("the left panel is collapsed exactly when every rendered section is", () => {
    const sections = { models: true, views: true, palette: true, tools: true };
    expect(isSidebarCollapsed(sections)).toBe(false);
    expect(isSidebarCollapsed({ ...sections, models: false })).toBe(false);
    expect(isSidebarCollapsed({ ...sections, views: false, palette: false })).toBe(false);
    expect(isSidebarCollapsed({ models: false, views: false, palette: false, tools: true })).toBe(
      true,
    );
  });

  test("toggling a section flips only that section and preserves tools", () => {
    const allOpen = { models: true, views: true, palette: true, tools: false };
    // Collapsing affects only the toggled section; the other sections and
    // tools stay as they were.
    expect(toggleSectionState(allOpen, "views")).toEqual({
      models: true,
      views: false,
      palette: true,
      tools: false,
    });
    // Expanding a collapsed section leaves every other section as it was:
    // multiple sections may be open at once (no accordion exclusivity).
    expect(
      toggleSectionState({ models: true, views: false, palette: true, tools: true }, "views"),
    ).toEqual({ models: true, views: true, palette: true, tools: true });
    expect(
      toggleSectionState({ models: false, views: false, palette: true, tools: true }, "models"),
    ).toEqual({ models: true, views: false, palette: true, tools: true });
    // Collapsing the last open section yields the all-collapsed rail state.
    const lastOpen = toggleSectionState(
      { models: false, views: false, palette: true, tools: true },
      "palette",
    );
    expect(lastOpen).toEqual({ models: false, views: false, palette: false, tools: true });
    expect(isSidebarCollapsed(lastOpen)).toBe(true);
    // Pure transition: the input sections object is not mutated.
    expect(allOpen).toEqual({ models: true, views: true, palette: true, tools: false });
  });

  test("the very-left rail shows exactly when at least one rendered section is collapsed", () => {
    const allOpen = { models: true, views: true, palette: true, tools: true };
    expect(hasCollapsedSidebarSection(allOpen)).toBe(false);
    expect(hasCollapsedSidebarSection({ ...allOpen, views: false })).toBe(true);
    expect(hasCollapsedSidebarSection({ ...allOpen, models: false, palette: false })).toBe(true);
    expect(
      hasCollapsedSidebarSection({ models: false, views: false, palette: false, tools: true }),
    ).toBe(true);
    // The unrendered tools flag alone never raises the rail.
    expect(hasCollapsedSidebarSection({ ...allOpen, tools: false })).toBe(false);
  });

  test("saved multi-open sections survive load and toggle independently", () => {
    const saved = { models: true, views: true, palette: true, tools: true };
    expect(readWorkspaceLayout(JSON.stringify({ version: 1, sections: saved })).sections).toEqual(
      saved,
    );
  });

  test("allows both sides to expand without squeezing the desktop canvas below 320 pixels", () => {
    const state = { ...defaultWorkspaceLayout(), sidebarWidth: 480, inspectorWidth: 560 };
    for (const width of [761, 800, 1024, 1280, 1600]) {
      const result = workspaceWidths(state, width);
      expect(result.sidebar).toBeGreaterThanOrEqual(180);
      expect(result.inspector).toBeGreaterThanOrEqual(220);
      expect(width - result.sidebar - result.inspector - 12).toBeGreaterThanOrEqual(320);
    }
    expect(state.sidebarWidth).toBe(480);
    expect(state.inspectorWidth).toBe(560);
  });

  test("collapsed rails free canvas space without discarding the remembered widths", () => {
    const state = { ...defaultWorkspaceLayout(), sidebarWidth: 390, inspectorWidth: 440 };
    expect(
      workspaceWidths(
        {
          ...state,
          inspectorCollapsed: true,
          sections: { models: false, views: false, palette: false, tools: false },
        },
        1000,
      ),
    ).toEqual({ sidebar: 36, inspector: 36 });
    expect(workspaceWidths(state, 1400)).toEqual({ sidebar: 390, inspector: 440 });
    expect(workspaceWidths({ ...state, inspectorCollapsed: true }, 800)).toEqual({
      sidebar: 390,
      inspector: 36,
    });
  });

  test("section heights default to the former navigation nominal heights and clamp on read", () => {
    // Nominal heights from the old navigationHeight maths (models 100,
    // views 80), with floors from the old CSS (models 96, views 80).
    expect(defaultWorkspaceLayout().sectionHeights).toEqual({ models: 100, views: 80 });
    expect("paletteHeight" in defaultWorkspaceLayout()).toBe(false);
    const read = readWorkspaceLayout(
      JSON.stringify({ version: 1, sectionHeights: { models: 10, views: 99999 } }),
    );
    expect(read.sectionHeights).toEqual({ models: 96, views: 1000 });
    const invalid = readWorkspaceLayout(
      JSON.stringify({ version: 1, sectionHeights: { models: "300", views: -5 } }),
    );
    expect(invalid.sectionHeights).toEqual({ models: 100, views: 80 });
  });

  test("legacy paletteHeight is accepted on read and dropped without a render effect", () => {
    // The palette is now the last visible section and flexes, so the stored
    // palette height has no render effect: migration drops the field and
    // keeps the section-height defaults instead of deriving from it.
    const migrated = readWorkspaceLayout(JSON.stringify({ version: 1, paletteHeight: 500 }));
    expect("paletteHeight" in migrated).toBe(false);
    expect(migrated.sectionHeights).toEqual({ models: 100, views: 80 });
    // A saved sectionHeights value wins; the legacy field never overrides it.
    const both = readWorkspaceLayout(
      JSON.stringify({
        version: 1,
        paletteHeight: 500,
        sectionHeights: { models: 150, views: 120 },
      }),
    );
    expect(both.sectionHeights).toEqual({ models: 150, views: 120 });
  });

  test("rendered section heights reserve separator space and every later section minimum", () => {
    const allOpen = { models: true, views: true, palette: true, tools: true };
    const layout = renderedSectionHeights({
      availableHeight: 800,
      sections: allOpen,
      sectionHeights: { models: 100, views: 80 },
    });
    // Two 6px separators sit at the ends of Models and Views; the palette
    // (last visible) flexes into the remainder.
    expect(layout.heights).toEqual({ models: 100, views: 80, palette: 608 });
    // Models max: 800 - views min 80 - palette min 100 - 2 separators.
    expect(layout.maxes.models).toBe(608);
    // Views max: what remains after Models (100) and its separator.
    expect(layout.maxes.views).toBe(588);
  });

  test("rendered section heights clamp at render without rewriting saved preferences", () => {
    const allOpen = { models: true, views: true, palette: true, tools: true };
    const saved = { models: 700, views: 700 };
    const layout = renderedSectionHeights({
      availableHeight: 800,
      sections: allOpen,
      sectionHeights: saved,
    });
    expect(layout.heights).toEqual({ models: 608, views: 80, palette: 100 });
    expect(saved).toEqual({ models: 700, views: 700 });
    // A short panel keeps every section at its floor (96 / 80 / 100).
    const short = renderedSectionHeights({
      availableHeight: 200,
      sections: allOpen,
      sectionHeights: { models: 100, views: 80 },
    });
    expect(short.heights.models).toBe(96);
    expect(short.heights.views).toBe(80);
    expect(short.heights.palette).toBe(100);
  });

  test("the last visible section flexes and takes the remainder at any stack shape", () => {
    const base = { availableHeight: 800, sectionHeights: { models: 100, views: 80 } };
    // Views + palette open: views keeps its height, palette flexes.
    expect(
      renderedSectionHeights({
        ...base,
        sections: { models: false, views: true, palette: true, tools: true },
      }).heights,
    ).toEqual({ models: 0, views: 80, palette: 714 });
    // Models + views open (palette collapsed): views is last and flexes,
    // so its saved height has no render effect in this shape.
    expect(
      renderedSectionHeights({
        ...base,
        sections: { models: true, views: true, palette: false, tools: true },
      }).heights,
    ).toEqual({ models: 100, views: 694, palette: 0 });
    // Models alone: it is last, so it flexes to the full available height.
    expect(
      renderedSectionHeights({
        ...base,
        sections: { models: true, views: false, palette: false, tools: true },
      }).heights,
    ).toEqual({ models: 800, views: 0, palette: 0 });
  });

  test("joint right-dock budget keeps the 320px canvas floor at desktop widths", () => {
    expect(CANVAS_MIN_WIDTH).toBe(320);
    const base = {
      sidebarWidth: 240,
      sidebarCollapsed: false,
      inspectorWidth: 280,
      inspectorCollapsed: false,
      agentWidth: 420,
      agentMinimized: false,
    };
    expect(jointPanelWidths({ ...base, availableWidth: 1280 })).toMatchObject({
      sidebar: 240,
      inspector: 280,
      agent: 420,
      rightRail: 0,
      canvas: 322,
      splitters: 18,
      sidebarMax: 242,
      inspectorMax: 282,
      agentMax: 422,
    });
    expect(
      jointPanelWidths({
        ...base,
        availableWidth: 1600,
        sidebarWidth: 480,
        inspectorWidth: 560,
        agentWidth: 680,
      }),
    ).toMatchObject({ sidebar: 339, inspector: 401, agent: 522, canvas: 320, splitters: 18 });
    // At 1024px even the three expanded minimums (180+220+340) plus splitters
    // exceed the budget; rendered widths stop at those minimums (the agent
    // dock then falls back to bottom placement via rightDockOverflows).
    expect(jointPanelWidths({ ...base, availableWidth: 1024 })).toMatchObject({
      sidebar: 180,
      inspector: 220,
      agent: 340,
      canvas: 266,
    });
  });

  test("joint budget honors collapsed rails and a minimized agent rail", () => {
    const base = {
      sidebarWidth: 480,
      sidebarCollapsed: true,
      inspectorWidth: 560,
      inspectorCollapsed: true,
      agentWidth: 420,
      agentMinimized: false,
    };
    expect(jointPanelWidths({ ...base, availableWidth: 1024 })).toMatchObject({
      sidebar: 36,
      inspector: 0,
      agent: 420,
      rightRail: 36,
      canvas: 526,
      splitters: 6,
    });
    expect(
      jointPanelWidths({
        ...base,
        availableWidth: 1280,
        sidebarCollapsed: false,
        inspectorCollapsed: false,
        sidebarWidth: 240,
        inspectorWidth: 280,
        agentMinimized: true,
      }),
    ).toMatchObject({
      sidebar: 240,
      inspector: 280,
      agent: 0,
      rightRail: 36,
      canvas: 712,
      splitters: 12,
    });
    expect(jointPanelWidths({ ...base, availableWidth: 1600, agentMinimized: true })).toMatchObject(
      { sidebar: 36, inspector: 0, agent: 0, rightRail: 36, canvas: 1528, splitters: 0 },
    );
  });

  test("collapsed right panels share one common rail in the right-dock budget", () => {
    const base = {
      availableWidth: 1280,
      sidebarWidth: 240,
      sidebarCollapsed: false,
      inspectorWidth: 280,
      inspectorCollapsed: true,
      agentWidth: 420,
      agentMinimized: false,
    };
    // Inspector collapsed, agent expanded: inspector track 0, one 36px rail.
    expect(jointPanelWidths(base)).toMatchObject({
      sidebar: 240,
      inspector: 0,
      agent: 420,
      rightRail: 36,
      canvas: 572,
      splitters: 12,
    });
    // Agent minimized only: agent track 0, same single rail.
    expect(
      jointPanelWidths({ ...base, inspectorCollapsed: false, agentMinimized: true }),
    ).toMatchObject({ sidebar: 240, inspector: 280, agent: 0, rightRail: 36, canvas: 712 });
    // Both collapsed: still exactly one 36px rail, never 72.
    expect(jointPanelWidths({ ...base, agentMinimized: true })).toMatchObject({
      inspector: 0,
      agent: 0,
      rightRail: 36,
      canvas: 998,
    });
    // Neither collapsed: no rail.
    expect(jointPanelWidths({ ...base, inspectorCollapsed: false })).toMatchObject({
      rightRail: 0,
    });
    // Agent closed: inspector keeps its legacy 36px track, no common rail.
    expect(jointPanelWidths({ ...base, agentWidth: 0, availableWidth: 1600 })).toMatchObject({
      sidebar: 240,
      inspector: 36,
      agent: 0,
      rightRail: 0,
      canvas: 1318,
      splitters: 6,
    });
    // Narrowing clamps rendered widths only; widening restores preferences.
    expect(jointPanelWidths({ ...base, availableWidth: 1024 })).toMatchObject({
      sidebar: 238,
      inspector: 0,
      agent: 418,
      rightRail: 36,
      canvas: 320,
    });
    expect(jointPanelWidths({ ...base, availableWidth: 1600 })).toMatchObject({
      sidebar: 240,
      inspector: 0,
      agent: 420,
      rightRail: 36,
      canvas: 892,
    });
    expect(base.inspectorWidth).toBe(280);
    expect(base.agentWidth).toBe(420);
  });

  test("joint budget clamps rendered widths only and restores preferences when widened", () => {
    const input = {
      availableWidth: 1600,
      sidebarWidth: 480,
      sidebarCollapsed: false,
      inspectorWidth: 560,
      inspectorCollapsed: false,
      agentWidth: 680,
      agentMinimized: false,
    };
    const snapshot = { ...input };
    expect(jointPanelWidths(input)).toMatchObject({ sidebar: 339, inspector: 401, agent: 522 });
    expect(jointPanelWidths({ ...input, availableWidth: 2200 })).toMatchObject({
      sidebar: 480,
      inspector: 560,
      agent: 680,
      canvas: 462,
    });
    expect(input).toEqual(snapshot);
  });

  test("right-dock overflow threshold uses the explicit minimum sum", () => {
    const base = {
      sidebarWidth: 240,
      sidebarCollapsed: false,
      inspectorCollapsed: false,
      agentMinimized: false,
    };
    // 240 + 220 + 340 + 18 + 320 = 1138
    expect(rightDockOverflows({ ...base, availableWidth: 1138 })).toBe(false);
    expect(rightDockOverflows({ ...base, availableWidth: 1137 })).toBe(true);
    // Collapsed inspector: 240 + 36 + 340 + 12 + 320 = 948
    expect(rightDockOverflows({ ...base, inspectorCollapsed: true, availableWidth: 948 })).toBe(
      false,
    );
    expect(rightDockOverflows({ ...base, inspectorCollapsed: true, availableWidth: 947 })).toBe(
      true,
    );
    // Minimized agent rail: 240 + 220 + 36 + 12 + 320 = 828
    expect(rightDockOverflows({ ...base, agentMinimized: true, availableWidth: 828 })).toBe(false);
    expect(rightDockOverflows({ ...base, agentMinimized: true, availableWidth: 827 })).toBe(true);
    // Both collapsed share the one rail: 240 + 0 + 0 + 36 + 6 + 320 = 602
    expect(
      rightDockOverflows({
        ...base,
        inspectorCollapsed: true,
        agentMinimized: true,
        availableWidth: 602,
      }),
    ).toBe(false);
    expect(
      rightDockOverflows({
        ...base,
        inspectorCollapsed: true,
        agentMinimized: true,
        availableWidth: 601,
      }),
    ).toBe(true);
  });

  test("joint budget accounts the very-left rail beside the sidebar content", () => {
    const base = {
      availableWidth: 1600,
      sidebarWidth: 240,
      sidebarCollapsed: false,
      inspectorWidth: 280,
      inspectorCollapsed: false,
      agentWidth: 0,
      agentMinimized: false,
    };
    // Every section open: no rail, content takes the preferred width.
    expect(jointPanelWidths({ ...base, sidebarRail: false })).toMatchObject({
      sidebar: 240,
      sidebarRail: 0,
      sidebarContent: 240,
      splitters: 12,
      canvas: 1068,
      sidebarMax: 480,
    });
    // Some section collapsed: 36px rail plus the full preferred content.
    expect(jointPanelWidths({ ...base, sidebarRail: true })).toMatchObject({
      sidebar: 276,
      sidebarRail: 36,
      sidebarContent: 240,
      splitters: 12,
      canvas: 1032,
      sidebarMax: 480,
    });
    // Every section collapsed: rail only, content 0 (legacy total unchanged).
    expect(jointPanelWidths({ ...base, sidebarCollapsed: true, sidebarRail: true })).toMatchObject({
      sidebar: 36,
      sidebarRail: 36,
      sidebarContent: 0,
      splitters: 6,
      canvas: 1278,
    });
    // Legacy callers that pass only sidebarCollapsed keep the same totals:
    // collapsed meant a 36px track, expanded meant no rail.
    expect(jointPanelWidths({ ...base, sidebarCollapsed: true })).toMatchObject({
      sidebar: 36,
      sidebarRail: 36,
      sidebarContent: 0,
    });
    expect(jointPanelWidths(base)).toMatchObject({
      sidebar: 240,
      sidebarRail: 0,
      sidebarContent: 240,
    });
  });

  test("joint budget shrinks sidebar content (never the rail) to hold the canvas floor", () => {
    const base = {
      sidebarWidth: 480,
      sidebarCollapsed: false,
      sidebarRail: true,
      inspectorWidth: 280,
      inspectorCollapsed: false,
      agentWidth: 0,
      agentMinimized: false,
    };
    // Preferred: 36 rail + 480 content + 280 inspector + 12 splitters = 808,
    // budget at 800px is 468 with flexible 300 (sidebar) + 60 (inspector).
    expect(jointPanelWidths({ ...base, availableWidth: 800 })).toMatchObject({
      sidebar: 242,
      sidebarRail: 36,
      sidebarContent: 206,
      inspector: 226,
      canvas: 320,
    });
    // The preferred (saved) widths are not rewritten by shrinking.
    expect(base.sidebarWidth).toBe(480);
    // Content max still reserves the rail inside the same budget: at 1024px
    // the rendered inspector is 263, leaving 1024-263-12-320-36 = 393.
    expect(jointPanelWidths({ ...base, availableWidth: 1024 })).toMatchObject({
      sidebarContent: 393,
      sidebarMax: 393,
    });
  });

  test("workspaceWidths adds the rail only when a section is collapsed", () => {
    const state = defaultWorkspaceLayout();
    expect(workspaceWidths(state, 1600)).toEqual({ sidebar: 240, inspector: 280 });
    expect(
      workspaceWidths(
        { ...state, sections: { models: true, views: false, palette: true, tools: true } },
        1600,
      ),
    ).toEqual({ sidebar: 276, inspector: 280 });
    expect(
      workspaceWidths(
        { ...state, sections: { models: false, views: false, palette: false, tools: false } },
        1600,
      ),
    ).toEqual({ sidebar: 36, inspector: 280 });
    expect(state.sidebarWidth).toBe(240);
  });

  test("right-dock overflow treats a content width plus the rail flag like the rendered total", () => {
    const base = {
      sidebarCollapsed: false,
      inspectorCollapsed: false,
      agentMinimized: false,
    };
    // Content 240 + rail 36: 276 + 220 + 340 + 18 + 320 = 1174.
    expect(
      rightDockOverflows({ ...base, availableWidth: 1174, sidebarWidth: 240, sidebarRail: true }),
    ).toBe(false);
    expect(
      rightDockOverflows({ ...base, availableWidth: 1173, sidebarWidth: 240, sidebarRail: true }),
    ).toBe(true);
    // A rendered total that already includes the rail needs no flag.
    expect(rightDockOverflows({ ...base, availableWidth: 1174, sidebarWidth: 276 })).toBe(false);
    expect(rightDockOverflows({ ...base, availableWidth: 1173, sidebarWidth: 276 })).toBe(true);
  });
});
