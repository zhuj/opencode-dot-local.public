import type { AgentModelOptions } from "../contracts.ts";
/** Config options are authoritative, including category-free selectors named model. */
export declare function configModelOptions(value: unknown): AgentModelOptions | null;
export declare function sessionModelOptions(response: Record<string, unknown>): AgentModelOptions | null;
