import { type FileStore } from "./filesystem.ts";
import type { ObjectRegistry } from "./registry.ts";
import { type RelationsRequest, type RelationsResponse } from "./types.ts";
/** Collaborators the relations facade needs from the owning framework. */
export interface RelationsFacadeDeps {
    readonly ensureOpen: () => void;
    readonly registry: ObjectRegistry;
    readonly store: FileStore;
    readonly run: <A>(work: (signal: AbortSignal) => Promise<A>, signal?: AbortSignal) => Promise<A>;
}
/** Answers relation-graph questions against the vault sources, with the framework's lifecycle and serialization. */
export interface RelationsFacade {
    relations(request: RelationsRequest, signal?: AbortSignal): Promise<RelationsResponse>;
}
/**
 * Creates the relations facade. The method body is a verbatim move of the
 * ObjectFramework.relations implementation; only the framework receivers are
 * substituted by the injected dependencies.
 */
export declare function createRelationsFacade(deps: RelationsFacadeDeps): RelationsFacade;
