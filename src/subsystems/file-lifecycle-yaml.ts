import { isMap, isScalar, parseDocument, Scalar, stringify } from "yaml";
import { FrameworkError } from "../lib/errors.ts";

export function decodeLifecycleRecord(bytes: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (error) {
    throw new FrameworkError(
      "INVALID_METADATA",
      "The record must be valid UTF-8 to transition.",
      {},
      {
        cause: error,
      },
    );
  }
}

export function lifecycleFrontmatter(content: string) {
  const match = /^((?:\uFEFF)?---(\r?\n))([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
  const [, opening, lineEnding, yaml] = match ?? [];
  if (!match || !opening || !lineEnding || yaml === undefined)
    throw new FrameworkError("INVALID_METADATA", "The record is missing frontmatter.");

  const document = parseDocument(yaml, { strict: true, uniqueKeys: true });
  if (document.errors.length > 0 || !isMap(document.contents))
    throw new FrameworkError(
      "INVALID_METADATA",
      "The record frontmatter must be a valid YAML mapping.",
    );

  const field = (key: "status" | "updated") => {
    const node = document.get(key, true);
    if (node === undefined)
      throw new FrameworkError("INVALID_METADATA", `The record frontmatter is missing ${key}.`);
    if (!isScalar(node) || typeof node.value !== "string" || node.value.trim() === "")
      throw new FrameworkError(
        "INVALID_METADATA",
        `The frontmatter ${key} must be a nonempty string.`,
      );
    const { range, type, value } = node;
    if (
      range == null ||
      (type !== Scalar.PLAIN && type !== Scalar.QUOTE_DOUBLE && type !== Scalar.QUOTE_SINGLE) ||
      /[\r\n]/.test(yaml.slice(range[0], range[1]))
    )
      throw new FrameworkError(
        "INVALID_METADATA",
        `The frontmatter ${key} must use a single-line YAML scalar.`,
      );
    return { value, type, start: opening.length + range[0], end: opening.length + range[1] };
  };

  return {
    boundary: match[0],
    body: content.slice(match[0].length),
    lineEnding,
    status: field("status"),
    updated: field("updated"),
  };
}

/** Replace only the admitted YAML scalar tokens, never other keys, comments, or Markdown. */
export function updateLifecycleFrontmatter(
  frontmatter: ReturnType<typeof lifecycleFrontmatter>,
  change: { readonly status: string; readonly updated: string },
): string {
  const edits = (["status", "updated"] as const)
    .map((key) => ({ ...frontmatter[key], replacement: change[key] }))
    .sort((left, right) => right.start - left.start);
  let boundary = frontmatter.boundary;
  for (const { start, end, type, replacement } of edits) {
    const scalar = stringify(replacement, { defaultStringType: type, lineWidth: 0 }).trimEnd();
    if (/[\r\n]/.test(scalar))
      throw new FrameworkError(
        "INVALID_METADATA",
        "The lifecycle update is not a single-line YAML scalar.",
      );
    boundary = boundary.slice(0, start) + scalar + boundary.slice(end);
  }
  return boundary;
}
