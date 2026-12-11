import type { ModelService } from "../service.js";
import { type AgentContext } from "./contracts.js";
/** Resolve stable editor identities against committed source data, never the current browser view. */
export declare function editorContextAccess(service: Pick<ModelService, "getModel" | "getModelProfile">): {
    resolve: (context: AgentContext) => Promise<{
        snapshot: import("../contracts.js").ModelSnapshot;
        view: import("../contracts.js").ViewProjection;
        current: AgentContext;
    }>;
    validate(context: AgentContext): Promise<AgentContext>;
    read(context: AgentContext): Promise<unknown>;
};
