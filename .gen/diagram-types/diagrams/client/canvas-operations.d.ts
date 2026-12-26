import { type Operation as GlspOperation } from "@eclipse-glsp/protocol";
import { type ModelSnapshot, type Operation, type Profile } from "../contracts.js";
/** Translate against the current working graph, including objects whose creation is still queued.
 * IDs are assigned once, before enqueueing. Backend submission reuses these domain operations.
 * This mirrors the server's GLSP operation semantics without depending on its stale GModel index.
 */
export declare function translateCanvasOperation(operation: GlspOperation, snapshot: ModelSnapshot, profile: Profile, viewId: string, uuid?: () => string): Operation[];
