import { type DiagramView, type ModelDocument, type Operation, type Profile } from "./contracts.js";
export interface ContainerEditPlan {
    operations: Operation[];
    affectedIds: string[];
    summary: string;
}
/** BPMN fields and context edges have different authorities; only occurrence pairing is view-local. */
export declare function planContainerEdit(document: ModelDocument, profile: Profile, view: DiagramView, input: {
    containerOccurrenceId: string;
    memberOccurrenceIds: readonly string[];
    remove?: boolean;
    move?: boolean;
}, id: () => string): ContainerEditPlan;
