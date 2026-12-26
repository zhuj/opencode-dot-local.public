import type { NodeType, Profile } from "../contracts.js";
import { STRUCTREE_FAMILIES, STRUCTREE_TYPES, structreeKind } from "../structree-appearance.js";
import { structreePaletteGlyph } from "./diagram-preview.js";
import "./structree-legend.css";

/** Optional notation reference; never changes the view or consumes canvas space. */
export class StructreeLegend {
  private signature = "";

  render(profile?: Profile): void {
    const disclosure = document.getElementById("structree-legend") as HTMLDetailsElement | null;
    const content = document.getElementById("structree-legend-content");
    if (!disclosure || !content) return;
    const types = new Map<string, NodeType>();
    for (const type of profile?.nodeTypes ?? []) {
      const kind = structreeKind(type);
      if (kind && !types.has(kind)) types.set(kind, type);
    }
    disclosure.hidden = types.size === 0;
    const signature = JSON.stringify(
      [...types].map(([kind, type]) => [kind, type.label, type.color, type.fill]),
    );
    if (signature === this.signature) return;
    this.signature = signature;
    content.replaceChildren();
    if (!types.size) {
      disclosure.open = false;
      return;
    }
    const introduction = document.createElement("p");
    introduction.className = "connection-settings-note";
    introduction.textContent =
      "Color identifies the family. Shape, mark and type label identify the object.";
    content.append(introduction);
    const list = document.createElement("ul");
    list.className = "structree-legend-list";
    for (const [family, style] of Object.entries(STRUCTREE_FAMILIES)) {
      const members = Object.entries(STRUCTREE_TYPES).filter(
        ([kind, spec]) => spec.family === family && types.has(kind),
      );
      if (!members.length) continue;
      const row = document.createElement("li");
      row.dataset.structreeFamily = family;
      const mark = structreePaletteGlyph(types.get(members[0][0])!);
      if (mark) {
        mark.setAttribute("width", "44");
        mark.setAttribute("height", "30");
        row.append(mark);
      }
      const copy = document.createElement("div");
      const heading = document.createElement("strong");
      heading.textContent = style.label;
      const names = document.createElement("span");
      names.textContent = members.map(([, spec]) => spec.label).join(" · ");
      copy.append(heading, names);
      row.append(copy);
      list.append(row);
    }
    content.append(list);
    const note = document.createElement("p");
    note.className = "connection-settings-note";
    note.textContent =
      "Type colors stay stable. Status uses a labeled badge; selection uses an outer ring.";
    content.append(note);
  }
}
