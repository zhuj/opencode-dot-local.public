import type { AgentProjectSkillSet, AgentSkill } from "../agent/contracts.js";
export interface AgentPromptTemplate {
    readonly id: string;
    readonly label: string;
    readonly description: string;
    readonly prompt: string;
}
/** Inserting a template is an explicit draft edit; these records never start work. */
export declare const AGENT_PROMPT_TEMPLATES: readonly AgentPromptTemplate[];
type SkillReference = AgentProjectSkillSet["skills"][number];
/** A trusted set approves these exact files and contents, not a matching display name. */
export declare function resolveAgentProjectSkillSet(set: AgentProjectSkillSet, catalog: readonly AgentSkill[]): SkillReference[];
export interface AgentTemplateComposition {
    text: string;
    skillIds: string[];
    skillSetIds: string[];
    skillReferences: SkillReference[];
}
/** Produce a reviewable draft without mutating existing text, choices, or approval records. */
export declare function composeAgentPromptTemplate(input: {
    templateId: string;
    draftText: string;
    existingSkillIds?: readonly string[];
    existingSkillSetIds?: readonly string[];
    skillSet?: AgentProjectSkillSet;
    catalog?: readonly AgentSkill[];
}): AgentTemplateComposition;
export {};
