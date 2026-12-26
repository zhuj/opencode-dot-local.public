import { type DiagramView, type ModelDocument, type Profile, type ViewSourceRetention, type ViewSourceSelection } from "../contracts.js";
/** Complete selections only. Source, manual, and endpoint reasons remain independently represented. */
export declare function reconcileGeneratedView(document: ModelDocument, profile: Profile, original: DiagramView, selection: ViewSourceSelection, retained?: ViewSourceRetention): {
    view: DiagramView;
    changed: boolean;
};
