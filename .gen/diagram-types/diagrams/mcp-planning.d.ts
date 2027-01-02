import type { DiagramToolContext } from "./mcp-context.ts";
/** Planning is a graph projection over canonical task sources, never a second task store. */
export declare function registerPlanningTools({ register, diagram, readModel }: DiagramToolContext): void;
