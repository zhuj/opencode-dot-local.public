import { describe, it } from "bun:test";
import assert from "node:assert/strict";
import type { AgentProjectSkillSet, AgentSkill } from "../agent/contracts.js";
import {
  AGENT_PROMPT_TEMPLATES,
  composeAgentPromptTemplate,
  resolveAgentProjectSkillSet,
} from "./agent-prompt-templates.js";
import { AGENT_DRAFT_LIMIT } from "./agent-workspace-state.js";

const digest = "a".repeat(64),
  fingerprint = "b".repeat(64);
const skill = (id = "review"): AgentSkill => ({
  id,
  name: `Skill ${id}`,
  digest,
  fingerprint,
  status: "local_unverified",
});
const skillSet = (): AgentProjectSkillSet => ({
  id: "approved-review",
  label: "Approved review",
  skills: [{ id: "review", digest, fingerprint }],
});

describe("editor prompt templates and approved project skill sets", () => {
  it("provides the four explicit editor scenarios as immutable drafts", () => {
    assert.deepEqual(
      AGENT_PROMPT_TEMPLATES.map((value) => value.id),
      ["explain-selection", "review-dependencies", "compare-excerpts", "prepare-naming-fixes"],
    );
    assert.equal(Object.isFrozen(AGENT_PROMPT_TEMPLATES), true);
    for (const template of AGENT_PROMPT_TEMPLATES) {
      assert.equal(Object.isFrozen(template), true);
      const result = composeAgentPromptTemplate({ templateId: template.id, draftText: "" });
      assert.equal(result.text, template.prompt);
      assert.deepEqual(result.skillIds, []);
      assert.deepEqual(result.skillSetIds, []);
    }
    assert.match(
      AGENT_PROMPT_TEMPLATES.find((value) => value.id === "compare-excerpts")!.prompt,
      /historical evidence/,
    );
    assert.match(
      AGENT_PROMPT_TEMPLATES.find((value) => value.id === "prepare-naming-fixes")!.prompt,
      /for review before apply/,
    );
  });

  it("appends without replacing existing work and preserves selected skill and set identities", () => {
    const set = skillSet(),
      original = structuredClone(set);
    const selectedSkills = Object.freeze(["manual-skill", "review"]);
    const selectedSets = Object.freeze(["existing-approval"]);
    const draftText = "Keep this project constraint exactly.\n";
    const result = composeAgentPromptTemplate({
      templateId: "review-dependencies",
      draftText,
      existingSkillIds: selectedSkills,
      existingSkillSetIds: selectedSets,
      skillSet: set,
      catalog: [skill()],
    });
    assert.ok(result.text.startsWith(`${draftText}\n`));
    assert.deepEqual(result.skillIds, ["manual-skill", "review"]);
    assert.deepEqual(result.skillSetIds, ["existing-approval", "approved-review"]);
    assert.deepEqual(result.skillReferences, original.skills);
    result.skillReferences[0].digest = "c".repeat(64);
    assert.deepEqual(set, original);
    assert.deepEqual(selectedSkills, ["manual-skill", "review"]);
    assert.deepEqual(selectedSets, ["existing-approval"]);
  });

  it("requires exact configured IDs, body digests, and optional complete-file fingerprints", () => {
    const set = skillSet();
    assert.deepEqual(resolveAgentProjectSkillSet(set, [skill()]), set.skills);
    for (const catalog of [
      [],
      [skill("same-name-different-file")],
      [skill(), skill()],
      [{ ...skill(), digest: undefined }],
      [{ ...skill(), digest: "c".repeat(64) }],
      [{ ...skill(), fingerprint: "c".repeat(64) }],
      [{ ...skill(), fingerprint: undefined }],
    ])
      assert.throws(() => resolveAgentProjectSkillSet(set, catalog), /approved skill/);
    const bodyOnly = { ...set, skills: [{ id: "review", digest }] };
    assert.deepEqual(
      resolveAgentProjectSkillSet(bodyOnly, [{ ...skill(), fingerprint: "c".repeat(64) }]),
      bodyOnly.skills,
    );
    assert.throws(
      () =>
        resolveAgentProjectSkillSet({ ...set, skills: [set.skills[0], set.skills[0]] }, [skill()]),
      /distinct/,
    );
  });

  it("fails atomically when content changes or composition exceeds the admitted budgets", () => {
    const set = skillSet(),
      before = structuredClone(set),
      draftText = "Preserve this draft";
    assert.throws(
      () =>
        composeAgentPromptTemplate({
          templateId: "explain-selection",
          draftText,
          skillSet: set,
          catalog: [{ ...skill(), digest: "c".repeat(64) }],
        }),
      /changed/,
    );
    assert.deepEqual(set, before);
    assert.throws(
      () =>
        composeAgentPromptTemplate({
          templateId: "explain-selection",
          draftText: "x".repeat(AGENT_DRAFT_LIMIT),
        }),
      /prompt limit/,
    );
    assert.throws(
      () => composeAgentPromptTemplate({ templateId: "unknown", draftText }),
      /available prompt template/,
    );
    assert.throws(
      () =>
        composeAgentPromptTemplate({
          templateId: "explain-selection",
          draftText,
          existingSkillIds: Array.from({ length: 8 }, (_, index) => `existing-${index}`),
          skillSet: set,
          catalog: [skill()],
        }),
      /up to eight skills/,
    );
    assert.throws(
      () =>
        composeAgentPromptTemplate({
          templateId: "explain-selection",
          draftText,
          existingSkillSetIds: Array.from({ length: 8 }, (_, index) => `set-${index}`),
          skillSet: set,
          catalog: [skill()],
        }),
      /eight project skill sets/,
    );
  });
});
