import type { Profile } from "../contracts.js";
import { projectView } from "../projections.js";
import {
  buildSchemaOverview,
  SCHEMA_VIEW_ID,
  type SchemaOverview,
  schemaPreviewDocument,
} from "../schema-overview.js";
import { typeHelp } from "../type-help.js";
import { viewPreview } from "./diagram-preview.js";
import {
  closeTransientInformation,
  disposeInformation,
  informationButton,
} from "./information-ui.js";
import { previewLayoutDocument } from "./layout-preview.js";
import { createLayoutProgress, type LayoutProgress } from "./layout-progress.js";
import { layoutProgressState } from "./layout-progress-label.js";
import { logClientError } from "./request-errors.js";
import { createSchematicLayoutRunner } from "./schematic-layout-runner.js";
import "./schema-ui.css";

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) => {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  return result;
};

/** Derived type graph: no ModelService write, editor command or membership operation is available. */
export function openSchemaOverview(
  profile: Profile,
  startingSystem: string,
  onVocabulary?: () => void,
): void {
  if (document.querySelector("dialog.schema-dialog[open]")) return;
  closeTransientInformation();
  const previous = document.activeElement;
  const dialog = element("dialog");
  dialog.className = "schema-dialog";
  dialog.setAttribute("aria-labelledby", "schema-title");
  const heading = element("h2", "Schema overview");
  heading.id = "schema-title";
  const description = element(
    "p",
    "Read-only types and permitted relationships. Nothing in this diagram is added to the model.",
  );
  const controls = element("div");
  controls.className = "schema-controls";
  const system = element("select");
  system.id = "schema-system";
  system.setAttribute("aria-label", "Schema subsystem");
  const systems = new Map(
    profile.nodeTypes.map((type) => [
      type.systemId ?? profile.id,
      type.systemLabel ?? profile.label,
    ]),
  );
  system.append(
    new Option("All subsystems", ""),
    ...[...systems]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([id, label]) => new Option(label, id)),
  );
  system.value = systems.has(startingSystem) ? startingSystem : "";
  const search = element("input");
  search.type = "search";
  search.id = "schema-search";
  search.placeholder = "Find types…";
  search.maxLength = 200;
  search.setAttribute("aria-label", "Find schema types");
  const universal = element("input");
  universal.type = "checkbox";
  universal.id = "schema-universal";
  const universalLabel = element("label", "Include universal relations");
  universalLabel.prepend(universal);
  universalLabel.append(
    informationButton(
      {
        title: "Universal relations in a schema",
        summary: "Show cross-system relates, is-the-same, depends-on, custom and annotates pairs.",
        details: [
          "These pairs can make a large schema dense. Narrow the subsystem or type search first. Omitted pairs are counted in the result when a limit is reached.",
        ],
        links: [],
      },
      { container: dialog },
    ),
  );
  const arrangement = element("select");
  arrangement.id = "schema-arrangement";
  arrangement.setAttribute("aria-label", "Schema arrangement");
  arrangement.append(new Option("Staggered", "staggered"), new Option("Banded", "banded"));
  controls.append(system, search, arrangement, universalLabel);
  const status = element("p");
  status.className = "schema-status";
  status.setAttribute("role", "status");
  const content = element("div");
  content.className = "schema-content";
  const drawing = element("div");
  drawing.className = "schema-drawing";
  const toolbar = element("div");
  toolbar.className = "schema-zoom";
  const stageHost = element("div");
  stageHost.className = "schema-stage-host";
  const stage = element("div");
  stage.className = "schema-stage";
  stage.tabIndex = 0;
  stage.setAttribute(
    "aria-label",
    "Schema diagram. Use the zoom controls or mouse wheel; drag blank space to pan.",
  );
  const details = element("aside");
  details.className = "schema-details";
  details.setAttribute("aria-label", "Selected type information");
  const notes = element("div");
  notes.className = "schema-notes";
  stageHost.append(stage);
  drawing.append(toolbar, stageHost);
  content.append(drawing, details);
  const close = element("button", "Close");
  close.type = "button";
  close.className = "button secondary";
  close.id = "schema-close";
  const footer = element("footer");
  if (onVocabulary) {
    const vocabulary = element("button", "Vocabulary table…");
    vocabulary.type = "button";
    vocabulary.className = "button secondary";
    vocabulary.addEventListener("click", () => {
      dialog.close();
      onVocabulary();
    });
    footer.append(vocabulary);
  }
  footer.append(close);
  dialog.append(heading, description, controls, status, content, notes, footer);
  document.body.append(dialog);
  const runner = createSchematicLayoutRunner();
  let epoch = 0,
    timer: number | undefined,
    schema: SchemaOverview;
  let progress: LayoutProgress | undefined;
  let originalBox = "";
  const picture = () => stage.querySelector<SVGSVGElement>("svg");
  const zoom = (factor: number) => {
    const svg = picture();
    if (!svg) return;
    const box = svg.viewBox.baseVal;
    const w = box.width / factor,
      h = box.height / factor;
    if (w < 50 || w > 1_000_000) return;
    svg.setAttribute(
      "viewBox",
      `${box.x + (box.width - w) / 2} ${box.y + (box.height - h) / 2} ${w} ${h}`,
    );
  };
  for (const [label, action] of [
    ["Zoom out", () => zoom(1 / 1.25)],
    ["Fit", () => picture()?.setAttribute("viewBox", originalBox)],
    ["Zoom in", () => zoom(1.25)],
  ] as const) {
    const control = element("button", label);
    control.type = "button";
    control.className = "button secondary";
    control.addEventListener("click", action);
    toolbar.append(control);
  }
  function showDetails(id?: string, kind?: "node" | "edge") {
    details.replaceChildren();
    const node = kind === "node" ? schema.nodes.find((item) => item.id === id) : undefined;
    const edge = kind === "edge" ? schema.edges.find((item) => item.id === id) : undefined;
    const definition = node?.definition ?? edge?.definition;
    if (!definition) {
      details.append(
        element("h3", "Inspect a type"),
        element(
          "p",
          "Select a node or relationship to read its definition, properties and constraints.",
        ),
        element(
          "p",
          "A same-type loop describes a relation between instances of that type. Self-parenting and graph cycles are still subject to the model rules.",
        ),
      );
      return;
    }
    const help = typeHelp(definition, kind!);
    const title = element("h3", definition.label);
    title.append(informationButton(help, { container: dialog }));
    details.append(
      title,
      element("code", definition.id),
      element("p", definition.description ?? help.summary),
    );
    if (edge) {
      const source = schema.nodes.find((node) => node.id === edge.sourceId)!;
      const target = schema.nodes.find((node) => node.id === edge.targetId)!;
      details.append(element("p", `${source.definition.label} → ${target.definition.label}`));
      if (edge.sameType)
        details.append(
          element(
            "p",
            edge.instanceSelfAllowed
              ? "The relationship type permits an instance self-edge; final graph rules still apply."
              : "Instances of the same type may relate. A record cannot use this relation to refer to itself.",
          ),
        );
      const constraints = profile.constraints
        .filter((item) => item.edgeTypes.includes(edge.typeId))
        .map((item) => item.kind);
      if (constraints.length)
        details.append(element("p", `Graph constraints: ${constraints.join(", ")}.`));
    }
    if (node?.definition.ports?.length) {
      details.append(element("h4", "Named slots"));
      const list = element("ul");
      for (const port of node.definition.ports)
        list.append(
          element(
            "li",
            `${port.label} · ${port.direction} · ${port.side}${port.property ? ` · ${port.property}` : ""}`,
          ),
        );
      details.append(list);
    }
    if (Object.keys(definition.properties ?? {}).length) {
      details.append(element("h4", "Properties"));
      const list = element("ul");
      for (const [id, field] of Object.entries(definition.properties ?? {}))
        list.append(
          element(
            "li",
            `${field.label} (${id}) · ${field.type}${field.required ? " · required" : ""}`,
          ),
        );
      details.append(list);
    }
  }
  function render(model: ReturnType<typeof schemaPreviewDocument>) {
    stage.replaceChildren(
      viewPreview(model, profile, SCHEMA_VIEW_ID, undefined, { nodeLimit: 120, edgeLimit: 600 }),
    );
    const svg = picture();
    if (svg) {
      originalBox = svg.getAttribute("viewBox") ?? "";
      svg.setAttribute("width", "100%");
      svg.setAttribute("height", "100%");
    }
    stage
      .querySelectorAll<SVGElement>("[data-preview-entity], [data-preview-relationship]")
      .forEach((item) => {
        item.setAttribute("tabindex", "0");
        item.setAttribute("role", "button");
        item.setAttribute(
          "aria-label",
          item.dataset.previewEntity
            ? `Inspect ${model.entities[item.dataset.previewEntity]?.label ?? "type"}`
            : "Inspect relationship type",
        );
      });
  }
  async function refresh() {
    timer = undefined;
    if (!dialog.open) return;
    const request = ++epoch;
    runner.cancel();
    const indicator =
      progress ?? createLayoutProgress(stageHost, { label: "Preparing schema preview…" });
    progress = indicator;
    try {
      schema = buildSchemaOverview(profile, {
        systemIds: system.value ? [system.value] : [],
        text: search.value,
        includeUniversal: universal.checked,
        nodeLimit: 120,
        edgeLimit: 600,
      });
      notes.replaceChildren(...schema.warnings.map((warning) => element("p", warning)));
      showDetails();
      const model = schemaPreviewDocument(schema, profile);
      render(model);
      status.textContent = `Arranging ${schema.nodes.length} types and ${schema.edges.length} permitted pairs…`;
      const plan = schema.nodes.length
        ? await runner.plan(
            model,
            profile,
            SCHEMA_VIEW_ID,
            {
              operation: "arrange-route",
              arrangement: arrangement.value as "staggered" | "banded",
              direction: "down",
              spacing: 80,
              respectPins: true,
              preserveManualRoutes: false,
              caption: "type",
            },
            {
              onProgress: (update) => {
                if (request === epoch && dialog.open) indicator.update(layoutProgressState(update));
              },
            },
          )
        : undefined;
      if (request !== epoch || !dialog.open) return;
      if (plan)
        render(
          previewLayoutDocument(
            model,
            profile,
            projectView(model, profile, SCHEMA_VIEW_ID),
            plan.operations,
          ),
        );
      status.textContent = `${schema.nodes.length} types · ${schema.edges.length} permitted pairs${schema.truncated ? " · Filter to inspect omitted items" : ""}`;
      for (const warning of plan?.warnings ?? []) notes.append(element("p", warning));
    } catch (error) {
      if (
        request !== epoch ||
        !dialog.open ||
        (error instanceof Error && error.name === "AbortError")
      )
        return;
      logClientError(error, "Schema overview preview");
      status.textContent = `The type graph is shown in a grid. Schematic routing failed: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      indicator.finish();
      if (progress === indicator) progress = undefined;
    }
  }
  const cancelPreview = () => {
    ++epoch;
    clearTimeout(timer);
    timer = undefined;
    runner.cancel();
    progress?.dispose();
    progress = undefined;
  };
  const schedule = (delay = 0, label = "Preparing schema preview…") => {
    cancelPreview();
    if (!dialog.open) return;
    status.textContent = label;
    progress = createLayoutProgress(stageHost, { label });
    timer = window.setTimeout(() => void refresh(), delay);
  };
  const selectTarget = (target: EventTarget | null) => {
    const item =
      target instanceof Element
        ? target.closest<SVGElement>("[data-preview-entity], [data-preview-relationship]")
        : undefined;
    if (item)
      showDetails(
        item.dataset.previewEntity ?? item.dataset.previewRelationship,
        item.dataset.previewEntity ? "node" : "edge",
      );
  };
  stage.addEventListener("click", (event) => selectTarget(event.target));
  stage.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      selectTarget(event.target);
    }
  });
  stage.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      zoom(event.deltaY < 0 ? 1.1 : 1 / 1.1);
    },
    { passive: false },
  );
  let pan:
    | { pointer: number; x: number; y: number; box: [number, number, number, number] }
    | undefined;
  stage.addEventListener("pointerdown", (event) => {
    if (
      event.button !== 0 ||
      (event.target as Element).closest("[data-preview-entity], [data-preview-relationship]")
    )
      return;
    const svg = picture();
    if (!svg) return;
    const box = svg.viewBox.baseVal;
    pan = {
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      box: [box.x, box.y, box.width, box.height],
    };
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener("pointermove", (event) => {
    if (!pan || event.pointerId !== pan.pointer) return;
    const svg = picture();
    if (!svg) return;
    const box = svg.getBoundingClientRect();
    const scale = Math.max(pan.box[2] / box.width, pan.box[3] / box.height);
    svg.setAttribute(
      "viewBox",
      `${pan.box[0] - (event.clientX - pan.x) * scale} ${pan.box[1] - (event.clientY - pan.y) * scale} ${pan.box[2]} ${pan.box[3]}`,
    );
  });
  stage.addEventListener("pointerup", () => {
    pan = undefined;
  });
  stage.addEventListener("pointercancel", () => {
    pan = undefined;
  });
  for (const control of [system, arrangement, universal])
    control.addEventListener("change", () => schedule());
  search.addEventListener("input", () => schedule(220, "Filtering types…"));
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    cancelPreview();
    runner.dispose();
    disposeInformation(dialog);
    dialog.remove();
    if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
  });
  dialog.showModal();
  schedule();
}
