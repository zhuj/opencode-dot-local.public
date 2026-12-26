import { type ContainerEditPlan } from "../container-editing.js";
import type { DiagramView, ModelSnapshot, Profile } from "../contracts.js";
export declare function chooseContainerEdit(snapshot: ModelSnapshot, profile: Profile, view: DiagramView, options: {
    containerOccurrenceId?: string;
    memberOccurrenceIds?: string[];
    remove?: boolean;
}): Promise<ContainerEditPlan | undefined>;
export declare function showContainerMembers(snapshot: ModelSnapshot, profile: Profile, view: DiagramView, containerOccurrenceId: string): void;
