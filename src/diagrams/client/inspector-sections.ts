import "./inspector-sections.css";

export function inspectorSection(title: string, scope: string, identity?: string): HTMLElement {
  const section = document.createElement("section");
  section.className = "inspector-scope-section";
  section.dataset.inspectorSection = title;
  const heading = document.createElement("h3");
  heading.textContent = title;
  const detail = document.createElement("p");
  detail.className = "inspector-scope-description";
  detail.textContent = scope;
  section.append(heading, detail);
  if (identity) {
    const id = document.createElement("code");
    id.className = "inspector-identity";
    id.textContent = identity;
    section.append(id);
  }
  return section;
}
