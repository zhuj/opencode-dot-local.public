export function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = className;
  return el;
}

export function button(text: string, action: () => void | Promise<void>) {
  const node = element("button", text, "button secondary compact");
  node.type = "button";
  node.addEventListener("click", () => void action());
  return node;
}
