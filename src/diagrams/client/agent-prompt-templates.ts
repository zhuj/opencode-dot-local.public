import type { AgentProjectSkillSet, AgentSkill } from "../agent/contracts.js";
import { AGENT_DRAFT_LIMIT } from "./agent-workspace-state.js";

export interface AgentPromptTemplate {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly prompt: string;
}

/** Inserting a template is an explicit draft edit; these records never start work. */
export const AGENT_PROMPT_TEMPLATES: readonly AgentPromptTemplate[] = Object.freeze([
  Object.freeze({
    id: "explain-selection",
    label: "Explain selection",
    description: "Explain responsibilities and relationships in the selected diagram context.",
    prompt:
      "Explain the selected nodes and edges in the submitted view. If nothing is selected, use its saved overview. Describe their roles and how they work together, distinguish source evidence from assumptions, and identify missing information. Use occurrence IDs to identify diagram shapes and source IDs to identify shared objects.",
  }),
  Object.freeze({
    id: "review-dependencies",
    label: "Review dependencies",
    description: "Review directions, naming, and shared-object impact before recommending changes.",
    prompt:
      "Review the dependencies in the selected diagram context, or the submitted view overview if nothing is selected. Check relationship directions, names, and missing or conflicting connections. Follow shared source-object usage across views where needed, explain the affected views, and present findings with source references and explicit assumptions.",
  }),
  Object.freeze({
    id: "compare-excerpts",
    label: "Compare excerpts",
    description: "Compare the current view with source-linked diagram attachments.",
    prompt:
      "Compare the submitted view and selection with the explicitly attached diagram excerpts. Identify overlapping responsibilities, inconsistent names or ownership, and missing dependencies. Keep each excerpt’s source view, revision, occurrence IDs, and shared-object IDs visible in the findings. Distinguish captured historical evidence from any current source you read, and group proposed shared-object changes separately from view presentation changes.",
  }),
  Object.freeze({
    id: "prepare-naming-fixes",
    label: "Prepare naming fixes",
    description: "Prepare guarded naming changes for review with their affected views.",
    prompt:
      "Review names in the selected diagram context, or the submitted view overview if nothing is selected. Suggest precise, consistent names while preserving source identities. Find affected shared objects and views, then prepare the agreed candidate changes through the existing guarded dot-local preparation tools. Present the prepared change reference, exact operations, affected views, and source guards for review before apply. Explain any assumptions or changes that still need a decision.",
  }),
]);

type SkillReference = AgentProjectSkillSet["skills"][number];
const digestPattern = /^[a-f0-9]{64}$/i;

/** A trusted set approves these exact files and contents, not a matching display name. */
export function resolveAgentProjectSkillSet(
  set: AgentProjectSkillSet,
  catalog: readonly AgentSkill[],
): SkillReference[] {
  if (
    !set.skills.length ||
    set.skills.length > 8 ||
    new Set(set.skills.map((reference) => reference.id)).size !== set.skills.length
  )
    throw new Error("Choose a project skill set with one to eight distinct skill references.");
  return set.skills.map((reference) => {
    const candidates = catalog.filter((skill) => skill.id === reference.id);
    if (candidates.length !== 1)
      throw new Error(
        `The approved skill ${reference.id} is unavailable or ambiguous. Refresh the project skill catalog.`,
      );
    const skill = candidates[0];
    if (
      !digestPattern.test(reference.digest) ||
      !skill.digest ||
      reference.digest.toLowerCase() !== skill.digest.toLowerCase() ||
      (reference.fingerprint !== undefined &&
        (!digestPattern.test(reference.fingerprint) ||
          reference.fingerprint.toLowerCase() !== skill.fingerprint?.toLowerCase()))
    )
      throw new Error(
        `The approved skill ${skill.name || reference.id} changed. Review its source and update the trusted project skill set before attaching it.`,
      );
    return {
      id: reference.id,
      digest: reference.digest.toLowerCase(),
      ...(reference.fingerprint === undefined
        ? {}
        : { fingerprint: reference.fingerprint.toLowerCase() }),
    };
  });
}

export interface AgentTemplateComposition {
  text: string;
  skillIds: string[];
  skillSetIds: string[];
  skillReferences: SkillReference[];
}

/** Produce a reviewable draft without mutating existing text, choices, or approval records. */
export function composeAgentPromptTemplate(input: {
  templateId: string;
  draftText: string;
  existingSkillIds?: readonly string[];
  existingSkillSetIds?: readonly string[];
  skillSet?: AgentProjectSkillSet;
  catalog?: readonly AgentSkill[];
}): AgentTemplateComposition {
  const template = AGENT_PROMPT_TEMPLATES.find((value) => value.id === input.templateId);
  if (!template) throw new Error("Choose an available prompt template.");
  const separator =
    !input.draftText || input.draftText.endsWith("\n\n")
      ? ""
      : input.draftText.endsWith("\n")
        ? "\n"
        : "\n\n";
  const text = input.draftText + separator + template.prompt;
  if (text.length > AGENT_DRAFT_LIMIT)
    throw new Error(
      "The template would exceed the prompt limit. Shorten the current draft before inserting it.",
    );
  const references = input.skillSet
    ? resolveAgentProjectSkillSet(input.skillSet, input.catalog ?? [])
    : [];
  const skillIds = [
    ...new Set([...(input.existingSkillIds ?? []), ...references.map((reference) => reference.id)]),
  ];
  const skillSetIds = [
    ...new Set([
      ...(input.existingSkillSetIds ?? []),
      ...(input.skillSet ? [input.skillSet.id] : []),
    ]),
  ];
  if (skillIds.length > 8 || skillSetIds.length > 8)
    throw new Error(
      "A prompt can attach up to eight skills and eight project skill sets. Remove a selected reference before inserting this template.",
    );
  return { text, skillIds, skillSetIds, skillReferences: references };
}
