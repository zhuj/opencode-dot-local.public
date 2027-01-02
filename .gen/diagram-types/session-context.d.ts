import { type McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { type McpToolOptions } from "./lib/mcp-tool-context.ts";
import type { ObjectFacade } from "./lib/types.ts";
export declare const SessionContextRequestSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
    readonly query: Schema.optionalKey<Schema.String>;
}>;
export type SessionContextRequest = typeof SessionContextRequestSchema.Type;
export declare const SessionContextToolRequestSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
    readonly query: Schema.optionalKey<Schema.String>;
    readonly maxBytes: Schema.optionalKey<Schema.Int>;
    readonly observedAt: Schema.optionalKey<Schema.String>;
}>;
export declare const SessionContextOutputSchema: Schema.Struct<{
    readonly work: Schema.Struct<{
        readonly id: Schema.String;
        readonly title: Schema.String;
        readonly outcome: Schema.String;
        readonly acceptance: Schema.$Array<Schema.String>;
        readonly status: Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>;
        readonly owner: Schema.optionalKey<Schema.String>;
        readonly nextAction: Schema.String;
        readonly blockers: Schema.$Array<Schema.String>;
        readonly verification: Schema.Struct<{
            readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
            readonly note: Schema.optionalKey<Schema.String>;
            readonly evidence: Schema.optionalKey<Schema.String>;
            readonly testResult: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
        }>;
        readonly verificationGaps: Schema.$Array<Schema.String>;
        readonly acceptanceEstablished: Schema.Literal<false>;
        readonly checkpointCount: Schema.Int;
        readonly recentCheckpoints: Schema.$Array<Schema.Struct<{
            readonly id: Schema.optionalKey<Schema.String>;
            readonly note: Schema.String;
            readonly recordedAt: Schema.String;
            readonly verificationState: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
            readonly verification: Schema.optionalKey<Schema.Struct<{
                readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
                readonly note: Schema.optionalKey<Schema.String>;
                readonly evidence: Schema.optionalKey<Schema.String>;
                readonly testResult: Schema.optionalKey<Schema.String>;
                readonly recordedAt: Schema.optionalKey<Schema.String>;
            }>>;
            readonly evidence: Schema.optionalKey<Schema.String>;
            readonly testResult: Schema.optionalKey<Schema.String>;
        }>>;
        readonly relations: Schema.Struct<{
            readonly parent: Schema.NullOr<Schema.NonEmptyString>;
            readonly dependencies: Schema.$Array<Schema.Struct<{
                readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
                readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
                readonly type: Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>;
                readonly lagDays: Schema.Int;
            }>>;
        }>;
        readonly checksum: Schema.String;
        readonly path: Schema.String;
        readonly assurance: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
        readonly receipt: Schema.optionalKey<Schema.Struct<{
            readonly requestId: Schema.String;
            readonly payloadHash: Schema.String;
            readonly type: Schema.String;
            readonly id: Schema.String;
            readonly checksum: Schema.NullOr<Schema.String>;
            readonly recordedAt: Schema.String;
        }>>;
        readonly dependencies: Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
            readonly dependencyType: Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>;
            readonly lagDays: Schema.Int;
            readonly state: Schema.Literals<readonly ["ready", "waiting", "verification-pending", "missing", "partial", "unverified"]>;
            readonly status: Schema.optionalKey<Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>>;
            readonly verificationState: Schema.optionalKey<Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>>;
        }>>;
        readonly dependencyReadiness: Schema.Literals<readonly ["ready", "not-ready", "unknown"]>;
        readonly graphComplete: Schema.Boolean;
        readonly findings: Schema.$Array<Schema.Struct<{
            readonly code: Schema.Literals<readonly ["CYCLE", "MISSING_TARGET", "PARTIAL_TARGET", "UNVERIFIED_TARGET", "GRAPH_LIMIT"]>;
            readonly ids: Schema.$Array<Schema.String>;
            readonly message: Schema.String;
        }>>;
    }>;
    readonly knowledge: Schema.NullOr<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
    readonly knowledgeRequested: Schema.Boolean;
    readonly knowledgeStatus: Schema.Literals<readonly ["not-requested", "recalled"]>;
    readonly limitations: Schema.$Array<Schema.String>;
}>;
/** Knowledge retrieval is explicit: long outcomes are not transformed into restrictive token-AND queries. */
export declare function sessionContext(facade: ObjectFacade, request: SessionContextRequest, signal?: AbortSignal): Promise<{
    work: {
        id: string;
        title: string;
        outcome: string;
        acceptance: readonly string[];
        status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
        owner?: string | undefined;
        nextAction: string;
        blockers: readonly string[];
        verification: {
            readonly state: "failed" | "not-run" | "passed" | "pending";
            readonly note?: string | undefined;
            readonly evidence?: string | undefined;
            readonly testResult?: string | undefined;
            readonly recordedAt?: string | undefined;
        };
        verificationGaps: string[];
        acceptanceEstablished: boolean;
        checkpointCount: number;
        recentCheckpoints: {
            readonly id?: string | undefined;
            readonly note: string;
            readonly recordedAt: string;
            readonly verificationState: "failed" | "not-run" | "passed" | "pending";
            readonly verification?: {
                readonly state: "failed" | "not-run" | "passed" | "pending";
                readonly note?: string | undefined;
                readonly evidence?: string | undefined;
                readonly testResult?: string | undefined;
                readonly recordedAt?: string | undefined;
            } | undefined;
            readonly evidence?: string | undefined;
            readonly testResult?: string | undefined;
        }[];
        relations: {
            readonly parent: string | null;
            readonly dependencies: readonly {
                readonly targetType: "planning_milestone" | "planning_sync_point" | "work_item";
                readonly targetId: string;
                readonly type: "FF" | "FS" | "SF" | "SS";
                readonly lagDays: number;
            }[];
        };
        checksum: string;
        path: string;
        assurance?: import("./lib/types.ts").SourceIdentityAssurance | undefined;
        dependencies: import("./subsystems/progress/dependencies.ts").DependencyState[];
        dependencyReadiness: string;
        findings: import("./subsystems/progress/dependencies.ts").ProgressFinding[];
        graphComplete: boolean;
    };
    knowledge: {
        memories: {
            id: string;
            checksum: string;
            path: string;
            title: string;
            category: "approaches" | "architecture" | "decisions" | "domain" | "environment" | "interfaces" | "investigations" | "lessons" | "operations" | "rules" | "security" | "testing";
            status: "active" | "draft" | "obsolete" | "superseded";
            confidence: "high" | "low" | "medium" | "verified";
            description: string;
            scope: string[];
            labels: string[];
            currentGuidance: boolean;
            uncertainty: boolean;
            assertions: {
                readonly id: string;
                readonly subject: string;
                readonly predicate: string;
                readonly object: {
                    readonly kind: "reference";
                    readonly reference: string;
                } | {
                    readonly kind: "unknown";
                } | {
                    readonly kind: "none";
                } | {
                    readonly kind: "literal";
                    readonly value: string | number | boolean;
                    readonly datatype?: string | undefined;
                    readonly language?: string | undefined;
                    readonly unit?: string | undefined;
                };
                readonly annotation?: {
                    readonly origin?: "authored" | "imported" | "inferred" | undefined;
                    readonly reviewState?: "accepted" | "disputed" | "proposed" | "retracted" | "superseded" | undefined;
                    readonly qualifiers?: readonly {
                        readonly predicate: string;
                        readonly value: {
                            readonly kind: "reference";
                            readonly reference: string;
                        } | {
                            readonly kind: "unknown";
                        } | {
                            readonly kind: "none";
                        } | {
                            readonly kind: "literal";
                            readonly value: string | number | boolean;
                            readonly datatype?: string | undefined;
                            readonly language?: string | undefined;
                            readonly unit?: string | undefined;
                        };
                    }[] | undefined;
                    readonly evidence?: readonly {
                        readonly reference: string;
                        readonly locator?: string | undefined;
                        readonly checksum?: string | undefined;
                    }[] | undefined;
                    readonly validFrom?: string | undefined;
                    readonly validUntil?: string | undefined;
                    readonly recordedAt?: string | undefined;
                    readonly attributedTo?: string | undefined;
                    readonly derivedFrom?: readonly string[] | undefined;
                    readonly rule?: {
                        readonly id: string;
                        readonly version: string;
                    } | undefined;
                    readonly reason?: string | undefined;
                } | undefined;
            }[];
            assertionsOmitted: number;
            evidences: {
                id: string;
                kind: "documentation" | "owner-decision" | "source" | "test-result";
                source: {
                    root: "project";
                    path: string;
                    locator?: string | undefined;
                };
                description: string;
            }[];
            bodyOffset: number;
            body: string;
            contentTruncated: boolean;
        }[];
        diagnostics: Record<string, unknown>[];
        source: {
            offset: number;
            maxScan: number;
            scanned: number;
            total: number | null;
            complete: boolean;
            exhausted: boolean;
            continuation: {
                offset: number;
            } | null;
            issues: import("./lib/types.ts").SyncIssue[];
            issueCount: number;
            diagnosticCount: number;
            diagnosticsTruncated: boolean;
            snapshot: boolean;
        };
        matchingScanned: number;
        exhaustive: boolean;
        resultsTruncated: boolean;
        budget: {
            maxChars: number;
            usedChars: number;
            appliesTo: string;
            limit: number;
        };
        semantics: string;
    } | null;
    knowledgeRequested: boolean;
    knowledgeStatus: string;
    limitations: string[];
}>;
/** Unified application handoff is available only when both canonical domain contracts are installed. */
export declare function registerSessionContextTool(server: McpServer, facade: ObjectFacade, options?: McpToolOptions): void;
