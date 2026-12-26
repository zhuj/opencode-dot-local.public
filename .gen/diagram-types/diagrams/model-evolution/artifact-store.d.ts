import type { EvolutionScenario, EvolutionSnapshot, ModelEvolutionOptions } from "./contracts.js";
type Artifact = EvolutionSnapshot | EvolutionScenario;
export declare class EvolutionArtifactStore {
    readonly directory: string;
    private readonly ready;
    private readonly maxBytes;
    private readonly maxArtifacts;
    constructor(options: ModelEvolutionOptions);
    private initialize;
    private id;
    private file;
    lock<T>(key: string, work: () => Promise<T>): Promise<T>;
    read<T extends Artifact = Artifact>(id: string): Promise<T>;
    list(kind: "snapshot" | "scenario", modelId?: string): Promise<Artifact[]>;
    iterate(kind: "snapshot" | "scenario", modelId?: string): AsyncGenerator<Artifact>;
    private write;
    create<T extends Artifact>(value: T): Promise<T>;
    /** Caller holds the scenario lock and supplied a successfully guarded current artifact. */
    replaceScenario(value: EvolutionScenario): Promise<EvolutionScenario>;
}
export {};
