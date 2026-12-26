import "./auto-edge-ui.css";
import type { NodeType, Profile, Properties, RelationshipOption } from "../contracts.js";
import type { AutoConnectionRequest } from "./canvas.js";
export interface AutoEdgeChoice {
    option: RelationshipOption;
    properties: Properties;
}
/** A temporary picker: choosing a row does not write a relationship. */
export declare function chooseAutoEdge(request: AutoConnectionRequest, profile: Profile, options: RelationshipOption[], sourceLabel: string, targetLabel: string, endpointTypes?: {
    sourceType?: NodeType;
    targetType?: NodeType;
}): Promise<AutoEdgeChoice | undefined>;
