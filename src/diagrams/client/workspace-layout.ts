import "./workspace-layout.css";
import { claimInert, releaseInert } from "./overlay-inert.js";
import { PanelCollapseControl, type PanelToggleSource } from "./panel-collapse.js";
import {
  AGENT_PANEL_LIMITS,
  COLLAPSED_PANEL_WIDTH,
  COMPACT_WORKSPACE_WIDTH,
  clampSize,
  defaultWorkspaceLayout,
  hasCollapsedSidebarSection,
  isSidebarCollapsed,
  jointPanelWidths,
  PANEL_LIMITS,
  readWorkspaceLayout,
  renderedSectionHeights,
  SECTION_HEIGHT_LIMITS,
  type SidebarSection as Section,
  type SizedSidebarSection,
  toggleSectionState,
  WORKSPACE_LAYOUT_KEY,
  type WorkspaceLayoutState,
} from "./workspace-layout-state.js";

type Panel = "sidebar" | "inspector";
/**
 * Resizable dividers: the vertical panel splitters, plus the horizontal
 * separator at the end of each sizable left section (Models, Views). A
 * section separator defines the height of the section above it; there is
 * never a separator after the last visible section, which flexes instead.
 */
type Divider = Panel | SizedSidebarSection;
const isSectionDivider = (divider: Divider): divider is SizedSidebarSection =>
  divider === "models" || divider === "views";
const SECTIONS: readonly Section[] = ["models", "views", "palette"];
const element = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;

/**
 * Synchronous flush for collaborators that must observe the settled layout
 * in the same task (agent collapse moving focus to the common rail toggle):
 * cancels any pending scheduled render and renders immediately, so
 * `data-right-rail` tokens and rail-slot visibility are current before
 * focus moves. No-ops while no layout is active.
 */
let activeFlush: (() => void) | undefined;
export function flushWorkspaceLayout(): void {
  activeFlush?.();
}

/** Resizing and disclosure behavior for the shell, independent of model rendering. */
export function createWorkspaceLayout() {
  const workspace = element("workspace");
  let state: WorkspaceLayoutState;
  try {
    state = readWorkspaceLayout(localStorage.getItem(WORKSPACE_LAYOUT_KEY));
  } catch {
    state = defaultWorkspaceLayout();
  }
  let compact = workspace.clientWidth <= COMPACT_WORKSPACE_WIDTH;
  let compactPanel: Panel | undefined;
  const focusButton = element<HTMLButtonElement>("canvas-focus");
  let canvasFocus = false;
  const claimedBackground = new Set<HTMLElement>();
  const headerEvents = new AbortController();
  const findMenu = element<HTMLDetailsElement>("find-menu");
  const selectionMenu = element<HTMLDetailsElement>("selected-actions");
  const headerMenus = [
    "find-menu",
    "filter-options",
    "workspace-menu",
    "view-menu",
    "selected-actions",
  ].map((id) => element<HTMLDetailsElement>(id));
  let findInline: boolean | undefined, selectionInline: boolean | undefined;
  let frame = 0;
  let disposed = false;
  let canvasBounds = "";
  let stopDrag: ((cancel?: boolean) => void) | undefined;

  const save = () => {
    try {
      localStorage.setItem(WORKSPACE_LAYOUT_KEY, JSON.stringify(state));
    } catch {
      /* Resizing still works when browser storage is unavailable. */
    }
  };
  // The sidebar has no collapse flag of its own: outside compact mode it
  // is collapsed exactly when every section is, so the joint sizes, the
  // hidden body, and the agent budget all keep reading one derived value.
  // The very-left rail is separate: it lists the collapsed sections
  // whenever at least one section is collapsed (see render()).
  const collapsed = (panel: Panel) =>
    compact
      ? compactPanel !== panel
      : panel === "sidebar"
        ? isSidebarCollapsed(state.sections)
        : state.inspectorCollapsed;

  // The inspector shares its collapse chrome with the agent panel: a heading
  // chevron before the title plus a clickable rail toggle (chevron + label).
  // Expanding from the rail returns focus to the heading toggle, which stays
  // visible; collapsing moves focus in render() when the heading hides.
  const inspectorControl = new PanelCollapseControl({
    label: "Inspector",
    controlsId: "inspector-body",
    headerToggle: element<HTMLButtonElement>("toggle-inspector"),
    railToggle: element<HTMLButtonElement>("toggle-inspector-rail"),
    onToggle: () => {
      const wasCollapsed = collapsed("inspector");
      togglePanel("inspector");
      if (wasCollapsed) inspectorControl.headerToggle.focus({ preventScroll: true });
    },
  });

  // Each left section is its own panel with the same collapse chrome: a
  // chevron before its title plus a rail toggle with vertical text. The
  // rail toggles live in #sidebar-rail, the very-left zone listing the
  // collapsed sections; in compact mode with the drawer shut it lists
  // every section (the drawer is the closed affordance). The models
  // label is dynamic (Models/Storages) and is refreshed in render();
  // the rail key stays the stable section name.
  function sectionLabel(section: Section): string {
    if (section === "models")
      return element("workspace-list-label").textContent?.trim() || "Models";
    return section === "palette" ? "Objects" : "Views";
  }
  const sectionControls = {} as Record<Section, PanelCollapseControl>;
  for (const section of SECTIONS) {
    const control = new PanelCollapseControl({
      label: sectionLabel(section),
      railKey: section,
      controlsId: `${section}-section-content`,
      headerToggle: element<HTMLButtonElement>(`toggle-${section}-section`),
      onToggle: (source) => toggleSection(section, source),
    });
    control.railToggle.id = `toggle-${section}-section-rail`;
    element("sidebar-rail").append(control.railToggle);
    sectionControls[section] = control;
  }

  /**
   * The visible toggle to move focus to after a section collapses: its
   * rail toggle when that entry is shown (non-compact always shows entries
   * for collapsed sections; compact shows them only with the drawer shut),
   * otherwise the first still-open section's header toggle, since both the
   * collapsed section and the rail hide inside the open compact drawer.
   */
  function visibleSectionToggle(section: Section): HTMLElement {
    const railVisible = compact ? compactPanel !== "sidebar" : !state.sections[section];
    if (railVisible) return sectionControls[section].railToggle;
    const firstOpen = SECTIONS.find((candidate) => state.sections[candidate]);
    return firstOpen
      ? sectionControls[firstOpen].headerToggle
      : sectionControls[section].railToggle;
  }

  function renderHeader() {
    const nextFindInline = window.matchMedia("(min-width: 1360px)").matches;
    const nextSelectionInline = window.matchMedia("(min-width: 1000px)").matches;
    for (const [menu, inline, previous] of [
      [findMenu, nextFindInline, findInline],
      [selectionMenu, nextSelectionInline, selectionInline],
    ] as const) {
      if (inline !== previous) menu.open = inline || menu.contains(document.activeElement);
      menu.dataset.inline = String(inline);
      menu.querySelector("summary")!.tabIndex = inline ? -1 : 0;
    }
    findInline = nextFindInline;
    selectionInline = nextSelectionInline;
  }

  function closeHeader(restoreFocus = false, except?: HTMLElement): boolean {
    let closed = false,
      returnTo: HTMLElement | undefined;
    for (const menu of headerMenus) {
      if (menu === except || !menu.open || menu.dataset.inline === "true") continue;
      if (menu.contains(document.activeElement))
        returnTo = menu.querySelector<HTMLElement>("summary")!;
      menu.open = false;
      closed = true;
    }
    renderHeader();
    if (restoreFocus) returnTo?.focus({ preventScroll: true });
    return closed;
  }

  function revealFind() {
    closeHeader(false, findMenu);
    findMenu.open = true;
    renderHeader();
  }

  for (const menu of headerMenus) {
    menu.querySelector("summary")!.addEventListener(
      "click",
      (event) => {
        if (menu.dataset.inline === "true") event.preventDefault();
      },
      { signal: headerEvents.signal },
    );
    menu.addEventListener(
      "toggle",
      () => {
        if (!menu.open || menu.dataset.inline === "true") return;
        closeHeader(false, menu);
        if (menu === findMenu) element("find-query").focus({ preventScroll: true });
      },
      { signal: headerEvents.signal },
    );
  }
  document.addEventListener(
    "pointerdown",
    (event) => {
      const target = event.target;
      if (
        !(target instanceof Element) ||
        document.querySelector("dialog[open]") ||
        target.closest(".searchable-select-popup, .information-panel")
      )
        return;
      for (const menu of headerMenus) {
        if (menu.open && menu.dataset.inline !== "true" && !menu.contains(target))
          menu.open = false;
      }
    },
    { signal: headerEvents.signal },
  );

  /**
   * DOM-as-API read contract: the agent layout publishes
   * `workspace[data-agent-open|agent-dock|agent-full|agent-minimized]` and
   * `pane[data-preferred-width]` (its preferred width in px), and this
   * module publishes `workspace[data-right-rail]` tokens ("inspector" /
   * "agent") that the agent layout reads back. When preferredWidth is
   * absent (first paint, before the agent layout's first render) the
   * agent initial-width constant is the fallback — never the pane's
   * rendered rect, which this layout may already have shrunk.
   */
  function sizes() {
    const width = workspace.clientWidth;
    const agentRight =
      workspace.dataset.agentOpen === "true" &&
      workspace.dataset.agentDock === "right" &&
      workspace.dataset.agentFull !== "true";
    const agentMinimized = agentRight && workspace.dataset.agentMinimized === "true";
    const pane = document.getElementById("agent-workspace");
    const preferredAgent = Number(pane?.dataset.preferredWidth);
    // A minimized agent passes the collapsed width only as the in-row signal;
    // the joint budget renders it at 0 and accounts one common right rail.
    const agentWidth = !agentRight
      ? 0
      : agentMinimized
        ? COLLAPSED_PANEL_WIDTH
        : Number.isFinite(preferredAgent) && preferredAgent > 0
          ? preferredAgent
          : AGENT_PANEL_LIMITS.initial;
    const content = element("sidebar-content");
    // Height shared by the visible sections and the separators between
    // them (each separator is accounted inside renderedSectionHeights).
    const availableHeight =
      content.clientHeight -
      (content.querySelector<HTMLElement>(".sidebar-footer")?.offsetHeight ?? 36);
    const sectionLayout = renderedSectionHeights({
      availableHeight,
      sections: state.sections,
      sectionHeights: state.sectionHeights,
    });
    const widths = jointPanelWidths({
      availableWidth: width,
      sidebarWidth: state.sidebarWidth,
      sidebarCollapsed: isSidebarCollapsed(state.sections),
      sidebarRail: hasCollapsedSidebarSection(state.sections),
      inspectorWidth: state.inspectorWidth,
      inspectorCollapsed: state.inspectorCollapsed,
      agentWidth,
      agentMinimized,
    });
    return {
      // `sidebar` is the resizable opened-content width (resizer aria,
      // drag, and keyboard all operate on it); `sidebarTotal` is the full
      // left track footprint, rail included, published to CSS.
      sidebar: widths.sidebarContent,
      sidebarTotal: widths.sidebar,
      sidebarRail: widths.sidebarRail,
      inspector: widths.inspector,
      rightRail: widths.rightRail,
      // Rendered section heights: the last visible section is the flex
      // remainder, every earlier one its clamped persisted height.
      models: sectionLayout.heights.models,
      views: sectionLayout.heights.views,
      palette: sectionLayout.heights.palette,
      modelsMax: sectionLayout.maxes.models,
      viewsMax: sectionLayout.maxes.views,
      sidebarMax: widths.sidebarMax,
      inspectorMax: widths.inspectorMax,
    };
  }

  // A compact drawer overlays the canvas, so background siblings must not
  // stay tabbable (mirrors the agent full-mode pattern). The scrim stays
  // interactive so outside-click still closes the drawer.
  function inertBackground() {
    const openPanel = compact && compactPanel ? element(compactPanel) : undefined;
    // The header is persistent chrome outside #workspace; a compact
    // drawer overlay must inert it too or focus/clicks escape the drawer.
    const header = document.querySelector<HTMLElement>(".topbar");
    const targets = header ? [...workspace.children, header] : [...workspace.children];
    for (const sibling of targets) {
      if (
        !(sibling instanceof HTMLElement) ||
        sibling === openPanel ||
        sibling.id === "workspace-scrim"
      )
        continue;
      const desired = !!openPanel;
      if (desired && !claimedBackground.has(sibling)) {
        claimedBackground.add(sibling);
        claimInert(sibling);
      } else if (!desired && claimedBackground.has(sibling)) {
        claimedBackground.delete(sibling);
        releaseInert(sibling);
      }
    }
  }

  function render() {
    const nextCompact = workspace.clientWidth <= COMPACT_WORKSPACE_WIDTH;
    if (nextCompact !== compact) {
      compactPanel = undefined;
      compact = nextCompact;
    }
    // A compact drawer with no open section is the rail-only state, not an
    // empty overlay: normalize it shut (toggleSection does the same).
    if (compact && compactPanel === "sidebar" && isSidebarCollapsed(state.sections))
      compactPanel = undefined;
    workspace.dataset.compact = String(compact);
    workspace.toggleAttribute("data-canvas-focus", canvasFocus);
    focusButton.setAttribute("aria-pressed", String(canvasFocus));
    focusButton.title = canvasFocus ? "Restore side panels" : "Focus on canvas: hide side panels";
    const measured = sizes();
    workspace.style.setProperty("--sidebar-width", `${measured.sidebarTotal}px`);
    workspace.style.setProperty("--inspector-width", `${measured.inspector}px`);
    // One common rail at the right edge for every collapsed right-aligned
    // panel in right-open mode; other placements keep their own rails.
    const agentRightOpen =
      !compact &&
      workspace.dataset.agentOpen === "true" &&
      workspace.dataset.agentDock === "right" &&
      workspace.dataset.agentFull !== "true";
    const inspectorRail = !canvasFocus && agentRightOpen && collapsed("inspector");
    const agentRail = agentRightOpen && workspace.dataset.agentMinimized === "true";
    workspace.style.setProperty(
      "--right-rail-width",
      `${inspectorRail || agentRail ? measured.rightRail : 0}px`,
    );
    // Published for the agent layout's dimension budget (see sizes()).
    workspace.dataset.rightRail = [
      ...(inspectorRail ? ["inspector"] : []),
      ...(agentRail ? ["agent"] : []),
    ].join(" ");
    element("right-panel-rail").hidden = !inspectorRail && !agentRail;
    element("right-panel-rail-inspector").hidden = !inspectorRail;
    element("right-panel-rail-agent").hidden = !agentRail;
    const railToggle = inspectorControl.railToggle;
    inspectorControl.sync(collapsed("inspector"));
    for (const panel of ["sidebar", "inspector"] as const) {
      const closed = collapsed(panel);
      const aside = element(panel);
      aside.dataset.collapsed = String(closed);
      workspace.dataset[`${panel}Collapsed`] = String(closed);
      const body = element(panel === "sidebar" ? "sidebar-content" : "inspector-body");
      // The sidebar has no heading toggle; focus inside a collapsing
      // section is routed to its header or rail toggle by the section
      // loop below. The inspector heading hides with its panel in rail
      // mode, so its focus lands on the rail toggle there.
      if (
        panel === "inspector" &&
        closed &&
        (body.contains(document.activeElement) ||
          (inspectorRail && aside.contains(document.activeElement)))
      )
        (inspectorRail ? railToggle : inspectorControl.headerToggle).focus({
          preventScroll: true,
        });
      body.hidden = closed;
      const resizer = element(`${panel}-resizer`);
      resizer.hidden = compact || closed;
      resizer.setAttribute("aria-valuenow", String(measured[panel]));
      resizer.setAttribute("aria-valuemax", String(measured[`${panel}Max`]));
      resizer.setAttribute("aria-valuetext", `${measured[panel]} pixels`);
    }
    // Two zones on the left: the very-left rail lists collapsed section
    // names whenever at least one section is collapsed, and the opened
    // panel beside it (heading + content wrapper) shows only the open
    // sections. In compact mode the shut drawer is the rail-only track
    // listing every section; opening the drawer hides the rail.
    const anySectionOpen = SECTIONS.some((section) => state.sections[section]);
    const drawerOpen = compact && compactPanel === "sidebar";
    const railShown = compact ? !drawerOpen : hasCollapsedSidebarSection(state.sections);
    element("sidebar-rail").hidden = !railShown;
    workspace.dataset.sidebarRail = String(railShown);
    element("sidebar-panel").hidden = compact ? !drawerOpen : !anySectionOpen;
    for (const section of SECTIONS) {
      const open = state.sections[section];
      const control = sectionControls[section];
      if (section === "models") control.setLabel(sectionLabel(section));
      control.sync(!open);
      // Rail entries: collapsed sections only, except compact with the
      // drawer shut, which lists every section as the open affordance.
      control.railToggle.hidden = compact ? drawerOpen : open;
      const body = element(`${section}-section-content`);
      const container = body.closest<HTMLElement>("[data-panel-section]")!;
      // Collapsing a section that holds focus moves it to the section's
      // rail entry (the section leaves the opened panel entirely), or to
      // a still-visible header toggle inside the compact drawer.
      if (!open && container.contains(document.activeElement))
        visibleSectionToggle(section).focus({ preventScroll: true });
      body.hidden = !open;
      container.dataset.collapsed = String(!open);
    }
    // Section stack sizing: a separator at the end of each visible section
    // except the last defines that section's height; the last visible
    // section flexes to fill what remains. Models/Views live inside
    // #sidebar-navigation, so that wrapper only flexes when the palette
    // (its sibling in #sidebar-content) is closed and a section inside it
    // is the last visible one; with the palette open the wrapper is sized
    // by its children's explicit bases and the palette flexes below it.
    const lastVisible = [...SECTIONS].reverse().find((section) => state.sections[section]);
    const navigation = element("sidebar-navigation");
    navigation.style.flex = state.sections.palette ? "0 0 auto" : "1 1 0%";
    navigation.style.minHeight = "0px";
    for (const section of SECTIONS) {
      const container = element(`${section}-section-content`).closest<HTMLElement>(
        "[data-panel-section]",
      )!;
      if (!state.sections[section]) container.style.flex = "";
      else if (section === lastVisible) container.style.flex = "1 1 0%";
      else container.style.flex = `0 0 ${measured[section]}px`;
    }
    for (const section of ["models", "views"] as const) {
      const resizer = element(`${section}-resizer`);
      const shown = state.sections[section] && section !== lastVisible;
      resizer.hidden = !shown;
      resizer.setAttribute("aria-label", `Resize ${sectionLabel(section)} section`);
      resizer.setAttribute("aria-valuemin", String(SECTION_HEIGHT_LIMITS[section].min));
      resizer.setAttribute("aria-valuenow", String(measured[section]));
      resizer.setAttribute("aria-valuemax", String(measured[`${section}Max`]));
      resizer.setAttribute("aria-valuetext", `${measured[section]} pixels`);
    }
    renderHeader();
    element("workspace-scrim").hidden = !compact || !compactPanel;
    inertBackground();
    const bounds = element("canvas-host").getBoundingClientRect();
    const measuredBounds = `${bounds.x},${bounds.y},${bounds.width},${bounds.height}`;
    if (canvasBounds !== measuredBounds) {
      canvasBounds = measuredBounds;
      // Equal total panel widths can still change the canvas origin. Element
      // ResizeObserver handles size changes; this event covers translation too.
      window.dispatchEvent(new Event("workspace-layout-change"));
    }
  }

  function schedule() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        render();
      });
  }
  function flush() {
    if (disposed) return;
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    render();
  }
  activeFlush = flush;
  function togglePanel(panel: Panel) {
    stopDrag?.(true);
    if (compact) compactPanel = compactPanel === panel ? undefined : panel;
    else if (panel === "sidebar") {
      // The sidebar resizer's Enter collapse-all: the resizer is only
      // reachable while the panel is expanded, so collapsing every
      // section is its whole-panel equivalent.
      for (const section of SECTIONS) state.sections[section] = false;
      save();
    } else {
      state.inspectorCollapsed = !state.inspectorCollapsed;
      save();
    }
    render();
  }

  function toggleSection(section: Section, source: PanelToggleSource) {
    if (compact && source === "rail" && compactPanel !== "sidebar") {
      // The rail is the expand path while the compact drawer is shut: it
      // lists every section, so open the drawer and expand this section
      // if it was collapsed, leaving the others exactly as they were.
      compactPanel = "sidebar";
      if (!state.sections[section]) {
        state.sections = toggleSectionState(state.sections, section);
        save();
      }
      render();
      sectionControls[section].headerToggle.focus({ preventScroll: true });
      return;
    }
    const wasOpen = state.sections[section];
    // Sections toggle independently (see toggleSectionState): expanding
    // one never collapses another, and several may be open at once.
    state.sections = toggleSectionState(state.sections, section);
    // Collapsing the last open section in compact mode returns the aside
    // to its 36px track with the rail visible, not an empty overlay.
    if (compact && wasOpen && isSidebarCollapsed(state.sections)) compactPanel = undefined;
    save();
    render();
    if (source === "rail" && state.sections[section])
      sectionControls[section].headerToggle.focus({ preventScroll: true });
  }
  // Inspector heading/rail toggles are owned by inspectorControl above and
  // the section header/rail toggles by sectionControls.
  element("workspace-scrim").addEventListener("click", () => {
    const open = compactPanel;
    compactPanel = undefined;
    render();
    if (open === "sidebar") sectionControls.models.railToggle.focus();
    else if (open) inspectorControl.headerToggle.focus();
  });

  const dividerLimits = (divider: Divider) =>
    isSectionDivider(divider) ? SECTION_HEIGHT_LIMITS[divider] : PANEL_LIMITS[divider];

  function setSize(divider: Divider, value: number) {
    const measured = sizes();
    const limits = dividerLimits(divider);
    // The moving maximum reserves every other visible section's minimum
    // (and the separators), so a drag or End key can never starve them.
    const clamped = clampSize(value, limits.min, measured[`${divider}Max`]);
    if (isSectionDivider(divider)) state.sectionHeights[divider] = clamped;
    else state[`${divider}Width`] = clamped;
  }

  for (const divider of ["sidebar", "inspector", "models", "views"] as const) {
    const handle = element(`${divider}-resizer`);
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      stopDrag?.(true);
      event.preventDefault();
      handle.focus({ preventScroll: true });
      const original = structuredClone(state);
      const horizontal = !isSectionDivider(divider);
      const start = horizontal ? event.clientX : event.clientY;
      const initial = sizes()[divider];
      // Panel splitters: sidebar grows rightward, inspector leftward.
      // Section separators: moving the separator down grows the section
      // above it (the last visible section below flexes inversely).
      const sign = divider === "sidebar" || isSectionDivider(divider) ? 1 : -1;
      handle.setPointerCapture(event.pointerId);
      workspace.dataset.resizing = divider;
      document.body.classList.add("workspace-resizing");
      const move = (next: PointerEvent) => {
        if (next.pointerId !== event.pointerId) return;
        const delta = (horizontal ? next.clientX : next.clientY) - start;
        setSize(divider, initial + delta * sign);
        schedule();
      };
      const finish = (cancel = false) => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        handle.removeEventListener("pointercancel", cancelDrag);
        handle.removeEventListener("lostpointercapture", cancelDrag);
        window.removeEventListener("blur", cancelDrag);
        delete workspace.dataset.resizing;
        document.body.classList.remove("workspace-resizing");
        if (cancel) state = original;
        else save();
        if (handle.hasPointerCapture(event.pointerId))
          handle.releasePointerCapture(event.pointerId);
        stopDrag = undefined;
        render();
      };
      const up = (next: PointerEvent) => {
        if (next.pointerId === event.pointerId) {
          move(next);
          finish();
        }
      };
      const cancelDrag = () => finish(true);
      stopDrag = finish;
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
      handle.addEventListener("pointercancel", cancelDrag);
      handle.addEventListener("lostpointercapture", cancelDrag);
      window.addEventListener("blur", cancelDrag, { once: true });
    });
    handle.addEventListener("dblclick", () => {
      setSize(divider, dividerLimits(divider).initial);
      save();
      render();
    });
    handle.addEventListener("keydown", (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const measured = sizes();
      const step = event.shiftKey ? 40 : 10;
      const delta = isSectionDivider(divider)
        ? // Moving the separator down grows the section above it.
          event.key === "ArrowDown"
          ? step
          : event.key === "ArrowUp"
            ? -step
            : 0
        : event.key === "ArrowRight"
          ? step * (divider === "sidebar" ? 1 : -1)
          : event.key === "ArrowLeft"
            ? step * (divider === "sidebar" ? -1 : 1)
            : 0;
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        if (isSectionDivider(divider)) {
          // Enter collapses the section above this separator.
          state.sections[divider] = false;
          save();
          render();
          visibleSectionToggle(divider).focus();
        } else {
          togglePanel(divider);
          // Collapsing the inspector in right-open mode hides its heading
          // toggle with the panel; the common rail toggle takes focus.
          // Collapsing the sidebar hides every section header; the first
          // rail toggle takes focus.
          const railToggle =
            divider === "sidebar"
              ? sectionControls.models.railToggle
              : (workspace.dataset.rightRail ?? "").split(/\s+/).includes("inspector")
                ? inspectorControl.railToggle
                : inspectorControl.headerToggle;
          railToggle.focus();
        }
        return;
      }
      if (!delta && event.key !== "Home" && event.key !== "End") return;
      event.preventDefault();
      event.stopPropagation();
      setSize(
        divider,
        event.key === "Home"
          ? dividerLimits(divider).min
          : event.key === "End"
            ? measured[`${divider}Max`]
            : measured[divider] + delta,
      );
      save();
      render();
    });
  }

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && stopDrag) {
        event.preventDefault();
        event.stopPropagation();
        stopDrag(true);
        return;
      }
      if (document.querySelector("dialog[open]")) return;
      if (
        event.target instanceof Element &&
        event.target.closest(".searchable-select-popup, .information-panel")
      )
        return;
      if (event.key === "Escape" && closeHeader(true)) {
        // The existing Find handler still receives Escape and clears its query.
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key === "Escape" && compactPanel) {
        const open = compactPanel;
        compactPanel = undefined;
        render();
        (open === "sidebar"
          ? sectionControls.models.railToggle
          : inspectorControl.headerToggle
        ).focus();
        event.preventDefault();
        event.stopPropagation();
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "f" &&
        !element("projection-toolbar").hidden
      ) {
        revealFind();
      }
    },
    { capture: true, signal: headerEvents.signal },
  );

  // Focus is a temporary presentation, not a change to saved panel preferences.
  focusButton.addEventListener(
    "click",
    () => {
      canvasFocus = !canvasFocus;
      render();
    },
    { signal: headerEvents.signal },
  );

  const reset = document.createElement("button");
  reset.type = "button";
  reset.id = "reset-workspace-layout";
  reset.textContent = "Reset panel layout";
  reset.addEventListener("click", () => {
    stopDrag?.(true);
    state = defaultWorkspaceLayout();
    compactPanel = undefined;
    canvasFocus = false;
    closeHeader();
    element<HTMLDetailsElement>("view-menu").open = false;
    save();
    render();
  });
  element("view-display-actions").append(reset);
  const observer = new ResizeObserver(schedule);
  observer.observe(workspace);
  window.addEventListener("workspace-layout-change", schedule, { signal: headerEvents.signal });
  observer.observe(element("sidebar-content"));
  render();
  schedule();

  return {
    revealTools: revealFind,
    revealInspector() {
      canvasFocus = false;
      if (compact) compactPanel = "inspector";
      else {
        state.inspectorCollapsed = false;
        save();
      }
      render();
    },
    dispose() {
      disposed = true;
      if (activeFlush === flush) activeFlush = undefined;
      inspectorControl.dispose();
      for (const section of SECTIONS) sectionControls[section].dispose();
      stopDrag?.(true);
      observer.disconnect();
      headerEvents.abort();
      if (frame) cancelAnimationFrame(frame);
      for (const sibling of claimedBackground) releaseInert(sibling);
      claimedBackground.clear();
    },
  };
}
