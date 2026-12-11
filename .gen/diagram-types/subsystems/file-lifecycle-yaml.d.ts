export declare function decodeLifecycleRecord(bytes: Buffer): string;
export declare function lifecycleFrontmatter(content: string): {
    boundary: string;
    body: string;
    lineEnding: string;
    status: {
        value: string;
        type: "PLAIN" | "QUOTE_DOUBLE" | "QUOTE_SINGLE";
        start: number;
        end: number;
    };
    updated: {
        value: string;
        type: "PLAIN" | "QUOTE_DOUBLE" | "QUOTE_SINGLE";
        start: number;
        end: number;
    };
};
/** Replace only the admitted YAML scalar tokens, never other keys, comments, or Markdown. */
export declare function updateLifecycleFrontmatter(frontmatter: ReturnType<typeof lifecycleFrontmatter>, change: {
    readonly status: string;
    readonly updated: string;
}): string;
