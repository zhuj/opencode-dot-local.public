import type { EdgeType, NodeType } from "../contracts.js";
import { type HelpContent } from "../type-help.js";
import "./field-information.css";
export declare function fieldHelp(name: string): HelpContent | undefined;
/** Observe dynamic port/joint rows as well as the initial property form. Help never edits the form. */
export declare function watchFieldInformation(root: HTMLElement, typeFor: (id: string) => NodeType | EdgeType | undefined): () => void;
