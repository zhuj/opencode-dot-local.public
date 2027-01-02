import { createContext, type Entity, type ModelDocument, type Profile } from "./model-context.ts";
export declare const messageKinds: string[];
type Context = ReturnType<typeof createContext>;
interface Connection {
    readonly kind: string;
    readonly source: Entity;
    readonly target: Entity;
    readonly existingId?: string;
}
export declare function connectionIssue(context: Context, connection: Connection): string | undefined;
/** Supplies property- and scope-dependent restrictions after the shared endpoint matrix check. */
export declare function createBpmnConnectionCheck(document: ModelDocument, profile: Profile): (edgeTypeId: string, sourceId: string, targetId: string) => string | undefined;
export {};
