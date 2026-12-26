import type { ObjectFacade } from "../../lib/types.ts";
/** A lookup scope derived only from the trusted host, never a caller-selected source path. */
export declare function workflowWorkspaceId(facade: ObjectFacade, projectRoot?: string): string | null;
