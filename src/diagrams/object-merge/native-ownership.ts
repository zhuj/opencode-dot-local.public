import { relative, resolve, sep } from "node:path";
import { DomainError } from "../contracts.js";
import { ownsProjectModelSource } from "../dot-local/source-ownership.js";

export function insideMergeRoot(root: string, path: string): boolean {
  const value = relative(root, path).split(sep).join("/");
  return value !== ".." && !value.startsWith("../") && !value.startsWith("/");
}

/** Narrow admission of the already mounted registry's Markdown sources to the joint journal. */
export function nativeMergeOwnership(base: (path: string) => boolean) {
  const scopes = new Set<string>();
  return {
    owns(path: string): boolean {
      if (base(path)) return true;
      if (
        !path.endsWith(".md") ||
        path.includes("\\") ||
        path.split("/").some((part) => !part || part === "." || part === "..")
      )
        return false;
      return [...scopes].some((scope) => path.startsWith(`${scope}/`));
    },
    admit(
      ownerRoot: string,
      sourceRoot: string,
      definitions: readonly { directory: string }[],
    ): void {
      for (const definition of definitions) {
        const scope = relative(ownerRoot, resolve(sourceRoot, definition.directory))
          .split(sep)
          .join("/");
        if (
          !scope ||
          scope.startsWith("../") ||
          scope === ".." ||
          scope.startsWith("/") ||
          scope
            .split("/")
            .some((part) =>
              [".git", ".cache", ".locks", ".transactions", ".object-mcp-operations"].includes(
                part.toLowerCase(),
              ),
            )
        )
          continue;
        scopes.add(scope);
      }
    },
  };
}

/** A project can host its native vault beside .local; neither side gains arbitrary file ownership. */
export function projectMergeOwnership(
  projectRoot: string,
  objectRoot: string,
  sourceRoot: string,
  definitions: readonly { directory: string }[],
) {
  const prefix = relative(projectRoot, objectRoot).split(sep).join("/");
  if (
    !prefix ||
    !insideMergeRoot(projectRoot, objectRoot) ||
    !insideMergeRoot(projectRoot, sourceRoot)
  )
    throw new DomainError(
      "OBJECT_MERGE_SOURCE_SCOPE",
      "The canonical sources and model state must share the admitted project boundary for one atomic merge.",
      [],
      409,
    );
  const ownership = nativeMergeOwnership(
    (path) =>
      path.startsWith(`${prefix}/`) && ownsProjectModelSource(path.slice(prefix.length + 1)),
  );
  ownership.admit(projectRoot, sourceRoot, definitions);
  return ownership;
}
