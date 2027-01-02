import { sectionHeading } from "./information-ui.js";
import "./inspector-sections.css";

export function inspectorSection(title: string, scope: string, identity?: string): HTMLElement {
  const section = document.createElement("section");
  section.className = "inspector-scope-section";
  section.dataset.inspectorSection = title;
  const header = document.createElement("header");
  header.append(sectionHeading(title, scope));
  section.append(header);
  if (identity) {
    const id = document.createElement("code");
    id.className = "inspector-identity";
    id.textContent = identity;
    header.append(id);
  }
  return section;
}

const expanded = new Map<string, boolean>();

/** Share named sections by selection kind, not individual port cards or draft values. */
export function inspectorDisclosure(
  kind: "node" | "edge",
  section: "ports" | "layout" | "endpoints" | "views" | "connections",
  previous?: boolean,
): HTMLDetailsElement {
  const key = `model-studio.inspector.${kind}.${section}`;
  if (!expanded.has(key)) {
    try {
      expanded.set(key, localStorage.getItem(key) === "true");
    } catch {
      expanded.set(key, false);
    }
  }
  const details = document.createElement("details");
  details.id = section === "endpoints" ? "relationship-endpoints" : `inspector-${kind}-${section}`;
  details.open = previous ?? expanded.get(key) ?? false;
  // The native toggle event may still be queued when a selection changes or the page reloads.
  const observer = new MutationObserver(() => {
    if (!details.isConnected || details.open === expanded.get(key)) return;
    expanded.set(key, details.open);
    try {
      localStorage.setItem(key, String(details.open));
    } catch {
      // In private contexts the in-memory preference still survives selection changes.
    }
  });
  observer.observe(details, { attributeFilter: ["open"] });
  return details;
}
