import "./inspector-sections.css";
export declare function inspectorSection(title: string, scope: string, identity?: string): HTMLElement;
/** Share named sections by selection kind, not individual port cards or draft values. */
export declare function inspectorDisclosure(kind: "node" | "edge", section: "ports" | "layout" | "endpoints" | "views" | "connections", previous?: boolean): HTMLDetailsElement;
