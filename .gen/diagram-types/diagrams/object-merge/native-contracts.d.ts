import type { ModelSnapshot } from "../contracts.js";
import type { SourceChange } from "../dot-local/source-files.js";
import type { ObjectMergeChange } from "./contracts.js";
/** Private, durable exact-byte intent. Never accepted from an HTTP/MCP client. */
export interface NativePreparedMerge {
    version: 1;
    modelId: string;
    before: ModelSnapshot;
    proposed: ModelSnapshot;
    profileDigest: string;
    workspaceId: string;
    /** Frozen lifecycle time used both by preview and native workflow revalidation. */
    preparedAt: string;
    nativeReadSetDigest: string;
    nativeChanges: NativeSourceMergeChange[];
    /** Model-relative presentation and authored source changes. */
    changes: SourceChange[];
    peers: NativeMergePeer[];
    digest: string;
}
export interface NativeSourceMergeChange {
    type: string;
    id: string;
    path: string;
    expectedChecksum: string;
    /** A lifecycle delete is rechecked using the native guard, never unlinked directly. */
    action: "update" | "delete";
    object?: Record<string, unknown>;
    body?: string;
    contents: string | null;
}
export interface NativeMergePeer {
    modelId: string;
    before: ModelSnapshot;
    proposed: ModelSnapshot;
    profileDigest: string;
    changes: SourceChange[];
}
/** Complete public review effects, independent from private prepared-byte capabilities. */
export interface NativeSourceMergePreview {
    type: string;
    id: string;
    path: string;
    action: string;
    before: unknown;
    after: unknown;
    bodyBefore: string;
    bodyAfter: string | null;
}
export interface NativeViewMergePreview {
    viewId: string;
    before: unknown;
    after: unknown;
}
export interface NativePeerMergePreview {
    modelId: string;
    before: ModelSnapshot;
    proposed: ModelSnapshot;
    viewChanges: NativeViewMergePreview[];
    effects: ObjectMergeChange[];
}
