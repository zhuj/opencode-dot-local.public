import type { AgentModelOptions } from "../contracts.ts";
/** v1 config options are authoritative; keep category-free older model selectors usable. */
export declare function configModelOptions(value: unknown): AgentModelOptions | null;
/** Only peers that actually advertise the removed models field get the legacy method. */
export declare function sessionModelOptions(response: Record<string, unknown>): AgentModelOptions | null;
