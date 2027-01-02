import { createHash } from "node:crypto";
import { isAbsolute, resolve } from "node:path";
import type { ObjectFacade } from "../../lib/types.ts";
import { getWorkflowHostContext } from "./workflow-profiles.ts";

/** A lookup scope derived only from the trusted host, never a caller-selected source path. */
export function workflowWorkspaceId(facade: ObjectFacade, projectRoot?: string): string | null {
  const host = getWorkflowHostContext(facade);
  if (!host) return null;
  const root = host.config.root;
  const base = projectRoot ?? host.projectRoot;
  if (!isAbsolute(root) && base === undefined) return null;
  const absolute = isAbsolute(root)
    ? resolve(root)
    : base === undefined
      ? null
      : resolve(base, root);
  if (absolute === null) return null;
  return `sha256:${createHash("sha256").update(absolute, "utf8").digest("hex")}`;
}
