import { type VNode } from "snabbdom";
import type { Bounds } from "../contracts.js";
import "./annotation-markdown.css";
/** Authored notes render locally; moving or resizing a node does not reparse its Markdown. */
export declare function annotationMarkdown(body: string, label: string, bounds: Bounds, ink: string): VNode;
