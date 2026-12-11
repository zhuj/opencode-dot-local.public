import type { ReadDocument } from "./types.ts";
/** Display labels are derived index/graph metadata, not fabricated source header fields. */
export declare function documentLabels(document: ReadDocument): {
    id: string;
    name: string;
    title: string;
};
