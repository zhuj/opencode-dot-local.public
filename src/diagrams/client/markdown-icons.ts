import { svgIcon } from "./icons.js";

export type MarkdownIcon =
  | "bold"
  | "italic"
  | "heading"
  | "bulletList"
  | "orderedList"
  | "taskList"
  | "blockquote"
  | "codeBlock"
  | "undo"
  | "redo"
  | "more"
  | "visual"
  | "source"
  | "preview";

const paths: Record<MarkdownIcon, readonly string[]> = {
  bold: ["M7 4h6a4 4 0 0 1 0 8H7ZM7 12h7a4 4 0 0 1 0 8H7Z"],
  italic: ["M11 5h8M5 19h8M15 5 9 19"],
  heading: ["M5 5v14M5 12h14M19 5v14"],
  bulletList: ["M4 6h.01M8 6h12M4 12h.01M8 12h12M4 18h.01M8 18h12"],
  orderedList: ["M3 5h2v4M3 9h3M3 12h2l-2 3h3M8 6h12M8 12h12M8 18h12"],
  taskList: ["M3 5h6v6H3zM4.5 8l1.5 1.5L9 6M3 15h6v6H3zM12 8h9M12 18h9"],
  blockquote: ["M5 5v14M10 7h9M10 12h9M10 17h6"],
  codeBlock: ["M8 7 3 12l5 5M16 7l5 5-5 5M14 5l-4 14"],
  undo: ["M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-2"],
  redo: ["M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h2"],
  more: ["M5 12a1 1 0 1 0 0 .01M12 12a1 1 0 1 0 0 .01M19 12a1 1 0 1 0 0 .01"],
  visual: ["M4 17.5V20h2.5L19 7.5 16.5 5zM14.5 7.5l2.5 2.5M13 20h7"],
  source: ["M5 4h10l4 4v12H5zM14 4v5h5M8 13l-2 2 2 2M16 13l2 2-2 2M13 12l-2 6"],
  preview: ["M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"],
};

export function markdownIcon(name: MarkdownIcon): SVGElement {
  const icon = svgIcon(paths[name]);
  if (name === "bold" || name === "more") icon.setAttribute("stroke-width", "2.2");
  return icon;
}
