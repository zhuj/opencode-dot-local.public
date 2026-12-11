import type { ModelService } from "../service.js";
import { EvolutionArtifactStore } from "./artifact-store.js";
import { type CaptureSnapshotRequest, type EvolutionApplyRequest, type EvolutionApplyResult, type EvolutionArtifactSummary, type EvolutionCatalog, type EvolutionDiff, type EvolutionScenario, type EvolutionSnapshot, type EvolutionStateRef, type ModelChangePreview, type ModelChangeRequest, type ModelEvolutionOptions, type OperationChangeRequest, type ScenarioMergeApplyRequest, type ScenarioMergePreview, type ScenarioMergeRequest } from "./contracts.js";
/** Durable artifacts are isolated from native/project stores; live changes use their existing guarded writers. */
export declare class ModelEvolutionService {
    readonly models: ModelService;
    readonly store: EvolutionArtifactStore;
    readonly options: ModelEvolutionOptions;
    private readonly pending;
    private pendingBytes;
    private readonly now;
    constructor(models: ModelService, options: ModelEvolutionOptions | string);
    private guard;
    private checkLimits;
    private live;
    private isolated;
    private catalogState;
    catalog(modelId: string): Promise<EvolutionCatalog>;
    catalogForScenario(scenarioId: string): Promise<EvolutionCatalog>;
    private loadNative;
    private build;
    private preview;
    private remember;
    previewChange(modelId: string, request: ModelChangeRequest): Promise<ModelChangePreview>;
    previewScenarioChange(scenarioId: string, request: ModelChangeRequest): Promise<ModelChangePreview>;
    previewOperations(modelId: string, request: OperationChangeRequest): Promise<ModelChangePreview>;
    previewScenarioOperations(scenarioId: string, request: OperationChangeRequest): Promise<ModelChangePreview>;
    private prepared;
    applyChange(modelId: string, request: EvolutionApplyRequest): Promise<EvolutionApplyResult>;
    private applyLive;
    applyScenarioChange(scenarioId: string, request: EvolutionApplyRequest): Promise<EvolutionApplyResult>;
    captureSnapshot(modelId: string, request: CaptureSnapshotRequest): Promise<EvolutionSnapshot>;
    getSnapshot(snapshotId: string): Promise<EvolutionSnapshot>;
    listSnapshots(modelId: string): Promise<EvolutionArtifactSummary[]>;
    createScenario(snapshotId: string, input: {
        name: string;
    }): Promise<EvolutionScenario>;
    getScenario(scenarioId: string): Promise<EvolutionScenario>;
    listScenarios(modelId: string): Promise<EvolutionArtifactSummary[]>;
    private stateRef;
    compareStates(before: EvolutionStateRef, after: EvolutionStateRef): Promise<EvolutionDiff>;
    previewScenarioMerge(scenarioId: string, request?: ScenarioMergeRequest): Promise<ScenarioMergePreview>;
    applyScenarioMerge(scenarioId: string, request: ScenarioMergeApplyRequest): Promise<EvolutionApplyResult>;
}
export declare const createModelEvolutionService: (models: ModelService, options: ModelEvolutionOptions | string) => ModelEvolutionService;
