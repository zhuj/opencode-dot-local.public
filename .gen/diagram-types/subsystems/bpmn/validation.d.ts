import { type Diagnostic, type ModelDocument, type Profile } from "./model-context.ts";
export { createBpmnConnectionCheck } from "./connection-rules.ts";
export declare function validateBpmn(document: ModelDocument, profile: Profile): Diagnostic[];
