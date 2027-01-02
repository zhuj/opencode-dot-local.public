/** Explicit recovery never mounts a model, reruns queries, or activates embeddings/watchers. */
export declare function runDiagramRecovery(args: readonly string[], mode?: "owner-bound"): Promise<void>;
