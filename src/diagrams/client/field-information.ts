import type { EdgeType, NodeType } from "../contracts.js";
import { type HelpContent, propertyHelp } from "../type-help.js";
import { attachInformation, informationButton } from "./information-ui.js";
import "./field-information.css";

const reference = [
  { label: "Platform properties, ports and layout", url: "/assets/modeling-guide.html#properties" },
];
const fields: Record<string, [string, ...string[]]> = {
  label: [
    "The human-readable name of this shared model object.",
    "Changing a node or relationship label changes it in every view where the same object is used. Layout stays specific to each view. A port label names its connection point in all views.",
  ],
  "label (optional)": [
    "An optional caption for this shared relationship.",
    "If empty, the relationship type supplies its caption. Custom relationships use the required Verb property instead.",
  ],
  source: [
    "The node from which this relationship is defined.",
    "Source and target are semantic roles. Reversing them may change the meaning or make the relationship invalid. Only eligible nodes in the current view are listed; saving checks the complete rule set again.",
  ],
  target: [
    "The node to which this relationship is defined.",
    "A depends-on B means A relies on B. It does not mean B relies on A. Undirected Relates has no dependency direction. Endpoint changes affect this shared relationship in every view.",
  ],
  "source port": [
    "The named outgoing connection point on the source node.",
    "Body uses the node boundary. An explicit port must allow outgoing connections and this relationship type. Its semantic binding is shared across views.",
  ],
  "target port": [
    "The named incoming connection point on the target node.",
    "Body uses the node boundary. An explicit port must allow incoming connections and this relationship type. Moving the port or node changes its visual attachment.",
  ],
  "port id": [
    "A stable identifier for this connection point within its node.",
    "Relationships bind to this ID. Use a letter first, then letters, digits, dots, underscores, colons or hyphens. Changing or removing a bound port must leave all attached relationships valid.",
  ],
  direction: [
    "Which endpoint roles can connect to this port.",
    "In accepts incoming relationships; out accepts outgoing relationships; both permits either role. Auto edge checks both endpoint directions independently.",
  ],
  side: [
    "Which side of the node carries this port.",
    "Tabs form a compact group with a fixed gap: left and right start near the top; top and bottom start near the left. Resizing the node keeps that inset and spacing.",
  ],
  "property key (optional)": [
    "The model property represented by this connection point.",
    "For example, a prerequisites or evidence port can make the meaning of a property-related connection visible. This is a descriptive binding; it does not execute or synchronize an external system.",
  ],
  "logical property (optional)": [
    "The model property represented by this connection point.",
    "Use the property key, such as prerequisites or evidence. This is descriptive metadata and does not execute an external integration.",
  ],
  "property (optional)": [
    "The model property represented by this connection point.",
    "Use the property key, such as prerequisites or evidence. This is descriptive metadata and does not execute an external integration.",
  ],
  "order hint (0–1)": [
    "An optional hint for ordering this port among others on the same side.",
    "Smaller values sort earlier; leave empty to use definition order. The stored offset is retained as an ordering hint. Tabs keep a fixed inset and gap rather than using the value as a displayed fraction of the node border.",
  ],
  "restrict relationship types": [
    "Limit this port to an explicit set of relationship types.",
    "Unchecked allows every type that is otherwise valid. Checked uses only the selected types; an empty selection deliberately allows no relationship through this port. Native endpoint and topology rules still apply.",
  ],
  "allowed relationships": [
    "The relationship types permitted through this port.",
    "Use the multiple-selection control to select types. This list applies only when Restrict relationship types is enabled. The node types, direction and view restrictions are also checked.",
  ],
  "pin position": [
    "Keep this occurrence at its current position when Schematic respects pins.",
    "The pin is saved in this view. You can still drag the node manually. Live force-layout pins remain separate session controls.",
  ],
  band: [
    "Group this occurrence with others using the same band name.",
    "An empty band uses the subsystem default. Bands affect Schematic arrangement only.",
  ],
  "route protection": [
    "Manual routes stay unchanged when Preserve manual routes is enabled.",
    "Dragging a bend or freely moving a caption protects that edge route. Choose Automatic to allow a later Schematic run to replace it.",
  ],
  "show in this view": [
    "Use this view’s default, display the relationship label or type, or hide the caption.",
    "Hiding the caption does not remove the shared label or change any other view.",
  ],
  "edge shape": [
    "How the relationship’s route is drawn in this view.",
    "Smooth rounds the route around its joints. Straight connects them directly. Orthogonal uses right angles with rounded corners. Default follows the view setting. Other views are unchanged.",
  ],
  "existing entity": [
    "Reuse an object that already exists in the shared model.",
    "Adding it to this view creates a new occurrence with its own layout, not a new semantic object. Use Model objects for richer type/text search and to include existing relationships.",
  ],
};

const portAliases: Record<string, string> = {
  "side in this view": "side",
  "position on side in this view (0–1)": "order hint (0–1)",
};

export function fieldHelp(name: string): HelpContent | undefined {
  const key = name.trim().toLowerCase();
  const canonical = portAliases[key] ?? key;
  if (!Object.hasOwn(fields, canonical)) return;
  const [summary, ...details] = fields[canonical];
  return { title: name, summary, details, links: reference };
}

function labelText(label: HTMLLabelElement | undefined, control: HTMLElement): string {
  if (control.getAttribute("aria-label")) return control.getAttribute("aria-label")!;
  if (!label) return control.id || "Property";
  const copy = label.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("input, select, textarea, button").forEach((child) => child.remove());
  return copy.textContent?.trim() || "Property";
}

/** Observe dynamic port/joint rows as well as the initial property form. Help never edits the form. */
export function watchFieldInformation(
  root: HTMLElement,
  typeFor: (id: string) => NodeType | EdgeType | undefined,
): () => void {
  const enhance = () => {
    for (const control of root.querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >('input:not([type="hidden"]), select, textarea')) {
      if (control.dataset.fieldInformation || control.closest(".information-panel")) continue;
      control.dataset.fieldInformation = "true";
      const label = control.labels?.[0];
      const name = labelText(label, control);
      const type = control.dataset.helpType ? typeFor(control.dataset.helpType) : undefined;
      const key = control.dataset.propertyKey;
      const spec = key ? type?.properties?.[key] : undefined;
      const help = spec && key ? propertyHelp(key, spec, type) : fieldHelp(name);
      if (!help || help.summary.trim().toLowerCase() === help.title.trim().toLowerCase()) continue;
      const hint = informationButton(help, { label: `About ${name}` });
      if (label?.parentElement) {
        const wrapper = document.createElement("div");
        wrapper.className = label.contains(control) ? "field-with-information" : "field-caption";
        label.replaceWith(wrapper);
        wrapper.append(label, hint);
        attachInformation(label, help);
      } else if (control.parentElement) {
        const wrapper = document.createElement("div");
        wrapper.className = "field-control-information";
        control.replaceWith(wrapper);
        wrapper.append(control, hint);
        attachInformation(control, help);
      }
    }
  };
  const observer = new MutationObserver(enhance);
  observer.observe(root, { childList: true, subtree: true });
  enhance();
  return () => observer.disconnect();
}
