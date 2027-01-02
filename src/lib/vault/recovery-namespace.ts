import path from "node:path";
import { FrameworkError } from "../errors.ts";

export const REPAIR_RECOVERY_DIRECTORY = ".object-mcp-recovery";

/** Only the held auxiliary repair capability may use this path component. */
export function assertOutsideRecoveryNamespace(...routes: readonly string[]): void {
  if (
    routes.some((route) =>
      path
        .resolve(route)
        .split(path.sep)
        .some((component) => component.toLowerCase() === REPAIR_RECOVERY_DIRECTORY),
    )
  ) {
    throw new FrameworkError("PATH", "The auxiliary repair recovery namespace is reserved.");
  }
}
