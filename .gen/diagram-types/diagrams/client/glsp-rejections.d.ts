import { DiagramLoader, FeatureModule, GLSPActionDispatcher, RejectAction, type ResolvedDiagramLoadingOptions, type ResponseAction } from "@eclipse-glsp/client";
export declare function describeGlspRejection(action: Pick<RejectAction, "message" | "detail">): string;
export declare class GlspRequestError extends Error {
    readonly responseId: string;
    readonly detail?: string;
    constructor(action: RejectAction);
}
export declare class WorkspaceActionDispatcher extends GLSPActionDispatcher {
    protected handleResponseAction(action: ResponseAction): Promise<void>;
    cancelPending(error: Error): void;
}
export declare class WorkspaceDiagramLoader extends DiagramLoader {
    protected initialize(options: ResolvedDiagramLoadingOptions): Promise<void>;
    protected requestModel(options: ResolvedDiagramLoadingOptions): Promise<void>;
}
export declare function glspRejectionModule(report: (error: GlspRequestError) => void): FeatureModule;
