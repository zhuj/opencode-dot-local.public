import type { AnyExtension } from "@tiptap/core";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import { MarkdownManager } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { Marked, type Token } from "marked";

export const markdownVisualLimit = 100_000;
const markdownLexer = new Marked({ gfm: true, breaks: false });
export function markdownExtensions(): AnyExtension[] {
  return [
    StarterKit.configure({
      underline: false,
      link: { openOnClick: false, autolink: false, linkOnPaste: false },
      trailingNode: false,
    }),
    TableKit.configure({ table: { resizable: false } }),
    TaskList,
    TaskItem.configure({ nested: true }),
  ];
}
let manager: MarkdownManager | undefined;
const markdownManager = () =>
  (manager ??= new MarkdownManager({
    extensions: markdownExtensions(),
    markedOptions: { gfm: true, breaks: false },
    indentation: { style: "space", size: 2 },
  }));

/** Compare Markdown meaning before exposing rich edits, excluding purely syntactic whitespace. */
export function markdownSemantics(source: string): unknown {
  const visit = (value: unknown): unknown => {
    if (Array.isArray(value))
      return value
        .filter(
          (item) => !(item && typeof item === "object" && "type" in item && item.type === "space"),
        )
        .map(visit);
    if (!value || typeof value !== "object") return value;
    const token = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const key of [
      "type",
      "depth",
      "ordered",
      "start",
      "task",
      "checked",
      "lang",
      "href",
      "title",
      "align",
      "tokens",
      "items",
      "header",
      "rows",
    ]) {
      if (
        token[key] !== undefined &&
        token[key] !== null &&
        token[key] !== false &&
        token[key] !== ""
      )
        result[key] = visit(token[key]);
    }
    if (typeof token.text === "string" && !Array.isArray(token.tokens))
      result.text =
        token.type === "code" || token.type === "codespan"
          ? token.text
          : token.text.replace(/\s+/g, " ");
    if (result.type === "escape") result.type = "text";
    return result;
  };
  return visit(markdownLexer.lexer(source, markdownLexer.defaults));
}

export function markdownVisualEligibility(source: string): { allowed: boolean; reason?: string } {
  if (source.length > markdownVisualLimit)
    return {
      allowed: false,
      reason: "This large document stays in Source mode. Its complete Markdown is preserved.",
    };
  if (/^ {0,3}\[[^\]\n]+\]:/m.test(source))
    return {
      allowed: false,
      reason:
        "Reference definitions and footnotes stay in Source mode so every definition is preserved.",
    };
  if (/^\s*(?:\$\$|:::)|\$[^\s$][^\n$]*\$/m.test(source))
    return {
      allowed: false,
      reason: "Math or custom Markdown blocks stay in Source mode so their syntax is preserved.",
    };
  let unsupported = false;
  const tokens = markdownLexer.lexer(source, markdownLexer.defaults);
  markdownLexer.walkTokens(tokens, (token: Token) => {
    if (
      token.type === "html" ||
      token.type === "image" ||
      ![
        "space",
        "code",
        "heading",
        "table",
        "hr",
        "blockquote",
        "list",
        "list_item",
        "paragraph",
        "text",
        "escape",
        "link",
        "strong",
        "em",
        "codespan",
        "br",
        "del",
        "def",
        "checkbox",
      ].includes(token.type)
    )
      unsupported = true;
  });
  if (unsupported)
    return {
      allowed: false,
      reason:
        "HTML, images or custom syntax stay in Source mode. You can still use the rendered preview.",
    };
  try {
    const parser = markdownManager(),
      normalized = parser.serialize(parser.parse(source));
    if (JSON.stringify(markdownSemantics(source)) !== JSON.stringify(markdownSemantics(normalized)))
      return {
        allowed: false,
        reason:
          "This document has formatting the visual editor cannot preserve completely. Edit its unchanged Markdown in Source mode.",
      };
    return { allowed: true };
  } catch {
    return {
      allowed: false,
      reason:
        "This document cannot be opened safely in the visual editor. Its complete Markdown remains available in Source mode.",
    };
  }
}

/** Browsing, previewing and entering rich mode never normalize an unedited source. */
export class MarkdownDraft {
  private source: string;
  private richBaseline?: { source: string; document: string };
  constructor(source: string) {
    this.source = source;
  }
  get value(): string {
    return this.source;
  }
  replaceSource(source: string): void {
    this.source = source;
    this.richBaseline = undefined;
  }
  enterVisual(document: unknown): void {
    this.richBaseline = { source: this.source, document: JSON.stringify(document) };
  }
  visualEdit(document: unknown, markdown: string): string {
    this.source =
      this.richBaseline?.document === JSON.stringify(document)
        ? this.richBaseline.source
        : markdown;
    return this.source;
  }
}

/** Only content fields have Markdown semantics; opaque metadata and identity strings stay literal. */
export function isMarkdownProperty(key: string, value: unknown): value is string {
  return (
    typeof value === "string" &&
    !!value.trim() &&
    /^(?:text|description|documentation|notes?|body|content|summary|specification|acceptance(?:criteria)?)$/i.test(
      key.replace(/[_ -]/g, ""),
    )
  );
}
