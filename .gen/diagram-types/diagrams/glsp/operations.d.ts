import { type Operation as GlspOperation, TriggerEdgeCreationAction, TriggerNodeCreationAction } from "@eclipse-glsp/protocol";
import { type Command, OperationHandler, OperationHandlerRegistry } from "@eclipse-glsp/server";
import { type PlatformService } from "../contracts.js";
import { DiagramState } from "./model.js";
declare abstract class DomainOperationHandler extends OperationHandler {
    protected state: DiagramState;
    protected service: PlatformService;
    private dispatcher;
    private acknowledge;
    createCommand(operation: GlspOperation): Command;
    private translate;
}
export declare class CreateNodeHandler extends DomainOperationHandler {
    readonly operationType = "createNode";
    readonly label = "Node";
    get elementTypeIds(): string[];
    getTriggerActions(): TriggerNodeCreationAction[];
}
export declare class CreateEdgeHandler extends DomainOperationHandler {
    readonly operationType = "createEdge";
    readonly label = "Relationship";
    get elementTypeIds(): string[];
    getTriggerActions(): TriggerEdgeCreationAction[];
}
export declare class PlatformOperationHandlerRegistry extends OperationHandlerRegistry {
    private readonly createHandlers;
    registerHandler(handler: OperationHandler): boolean;
    getOperationHandler(operation: GlspOperation): OperationHandler | undefined;
}
export declare class ReconnectHandler extends DomainOperationHandler {
    readonly operationType = "reconnectEdge";
}
export declare class BoundsHandler extends DomainOperationHandler {
    readonly operationType = "changeBounds";
}
export declare class RoutingHandler extends DomainOperationHandler {
    readonly operationType = "changeRoutingPoints";
}
export declare class LabelHandler extends DomainOperationHandler {
    readonly operationType = "applyLabelEdit";
}
export declare class DeleteHandler extends DomainOperationHandler {
    readonly operationType = "deleteElement";
}
export declare class CompoundHandler extends DomainOperationHandler {
    readonly operationType = "compound";
}
export {};
