import { svg } from "@eclipse-glsp/client";
import { h, type VNode } from "snabbdom";
import type { Bounds } from "../contracts.js";
import { markdownElement } from "./markdown-ui.js";
import "./annotation-markdown.css";

const rendered = new WeakMap<HTMLElement, { body: string; content: HTMLElement }>();

/** Authored notes render locally; moving or resizing a node does not reparse its Markdown. */
export function annotationMarkdown(
  body: string,
  label: string,
  bounds: Bounds,
  ink: string,
): VNode {
  const paint = (vnode: VNode) => {
    const surface = vnode.elm as HTMLElement;
    const previous = rendered.get(surface);
    if (previous?.body === body) {
      previous.content.setAttribute("aria-label", label);
      return;
    }
    const content = markdownElement(body, label);
    // The note belongs to the enclosing node. Reading links and task checkboxes
    // must not become separate focus or gesture targets on the diagram.
    for (const control of content.querySelectorAll<HTMLElement>("a, input")) control.tabIndex = -1;
    surface.replaceChildren(content);
    rendered.set(surface, { body, content });
  };
  return svg(
    "foreignObject",
    {
      ...bounds,
      "class-annotation-markdown": true,
      "data-annotation-markdown": "true",
      "pointer-events": "none",
    },
    h("div", {
      ns: "http://www.w3.org/1999/xhtml",
      attrs: { class: "annotation-markdown-content" },
      style: { color: ink },
      hook: { insert: paint, update: (_old, vnode) => paint(vnode) },
    }),
  );
}
