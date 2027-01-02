# From a conversation or code change to a record

These are fictional fixtures. Use actual identities, timestamps, sources and
checksums. Examples describe candidate content, not permission to publish it.

## A new capability, without a “save” request

User: “Let operators resume interrupted imports so they spend less time
re-entering data.” Before asking anything, read the existing project and goal.
Suppose `project_goal/reduce-rework` already describes this outcome. Search for
“restart”, “resume” and “interrupted” and check the goal's incoming commitments.
A named capability is missing, not the goal. No PRR or ADR is implied.

With routine capture enabled and authorized, no existing work-item or external
owner and no conflict, have the selected writer:

1. Prepare one `feature` with ID and name `restartable-imports`, titled
   “Restartable imports”.
   Describe what operators can resume. Attribute the reason to the user in the
   body. Set `relations.project` to the confirmed project ID and
   `relations.commitment.goals` to `["reduce-rework"]`. Complete the [common
   fields](fields.md); do not decide retry semantics or architecture for the user.
2. For an eligible active project, preview a create with `intent_preview`. Use
   the workspace and project revision from `context_bundle`, one stable item
   request ID, attribution, the complete target with body and exactly one direct
   dependency pin: `project_goal/reduce-rework` at its current checksum.
3. If ready and authorized, send the same selected item to `intent_apply`.
   Compare the receipt with the re-read feature and its goal link. Report the
   actual ID and revision, not “implemented”. If the owner already has equivalent
   content on the next turn, stop. If the project changed, recheck before acting.

If the user only asks “could we do this?”, explore the option. Do not convert a
feasibility question into a committed feature.

## A clarification during implementation

Later, a scenario has been defined. User: “Retrying an interrupted import must
not duplicate rows.” The existing `feature` is “Restartable imports”. Its incoming
`scenario.relations.commitment.features`
links include `scenario/resume-import`. Read that source, its requirements and
incoming criteria. Do not create a second feature called “Retry imports”.

If the scope is not already settled, ask: **“Do you mean retrying the same
import, or also starting a new import with identical rows?”** The user answers:
“Only a retry of the same import. Already committed rows must appear once.”

- This is an observable condition on the existing scenario. If a criterion
  already covers committed rows, revise it only if the scope actually changed.
  If the existing text already says this, make no write.
- If the condition is new, independently checkable, in scope and not in conflict,
  prepare one `scenario_acceptance_criteria` record. Do not infer approval of
  a changed PRR, deduplication across imports or a specific keying algorithm.

Example complete native object and separate body for the new criterion:

```json
{
  "object": {
    "id": "resume-committed-once",
    "name": "resume-committed-once",
    "title": "A retry preserves each committed row exactly once",
    "description": "Resuming the same import must not duplicate a committed row.",
    "createdAt": "2026-06-01T09:30:00Z",
    "updatedAt": "2026-06-01T09:30:00Z",
    "retiredAt": null,
    "tags": {},
    "metadata": {},
    "relations": {
      "scenario": "resume-import",
      "dependsOn": []
    }
  },
  "body": "User clarification during import review: same import only. Given row A is committed before interruption, when that import resumes, then A must occur exactly once. A separate import is outside this criterion."
}
```

The criterion takes its scope from `scenario`, not `project`. No verified PRR
link was supplied. Add `relations.requirements` only for confirmed PRR IDs.
Do not invent an evidence path for a chat answer. Keep the actual speaker and
scope in the body or the selected workflow's attribution.

This type is **not** eligible for `intent_apply`. Use the [authorized owner
workflow](../SKILL.md#capture-as-work-happens), e.g. criterion promotion from
existing work-item discovery when appropriate. After publication confirm the
criterion body and the incoming reference on `resume-import`. A planned change,
preview or proposal is not that receipt.

## The code does something narrower

Inspection of `src/import.ts` finds `resumeImport` skips only keyed rows. A
fixture covers a keyed row, not an unkeyed row. Check the actual caller and
input constraints: can a committed row lack a key? If yes, report a possible
gap against the criterion. Do not silently narrow “each committed row” to
“each keyed row”. If policy is unclear, ask **“Must the guarantee also hold for
rows without keys, or must import reject them before committing?”**

When verified and authorized, attach the implementation to the relevant existing
record. Example **one element** of `fileBindings`, not a replacement array:

```json
{ "root": "project", "path": "src/import.ts", "role": "implementation", "symbol": "resumeImport" }
```

A binding locates code. An `evidences` entry with `kind: "source"` explains the
observed behavior and limit at a real locator. A test definition describes a
repeatable check. An `acceptance_test` for the criterion stores
`relations.commitsTo: ["resume-committed-once"]`. From the criterion inspect
incoming commitments, not outgoing test IDs. Link an existing test file with
`role: "test"` only after inspecting it. Without a run and its actual scope,
report “definition linked; execution not established”. Do not create objects
for every helper or pass, or turn an observed implementation into an ADR.

## A public boundary found in code

A review finds `resumeImport(importId, checkpoint)` used by two clients. Is it a
stable entry point or a private helper? Inspect exports, callers and published
documentation. If those disagree, ask **“Can clients rely on this signature, or
is only the retry behavior guaranteed?”** The answers lead to different records:

- “A retry never duplicates committed rows” is the promise. Reuse the existing
  `contract/retry-safety` if it owns that guarantee. Do not promote a private
  helper into a public API or copy the scenario criterion into a new contract.
- “Clients call this operation with a checkpoint” describes an `interface`.
  Look for the symbol, previous names and incoming `relations.usedBy` links on
  the contract. A renamed implementation usually calls for a binding update,
  not a second interface.
- “A checkpoint identifies the last committed row of one import” describes an
  `entity` if that concept has independent rules and identity. A parameter name
  alone does not. Check incoming `relations.usedIn` on the interface.

Suppose the published operation is genuinely new, the contract explicitly uses
it, and no parent, prerequisite or ADR is established. The **interface** owns
this `relations` value:

```json
{ "partOf": null, "dependsOn": [], "usedBy": ["retry-safety"], "commitsTo": [] }
```

For an authorized create, include the [shared fields](fields.md), actual binding
and a body describing inputs, result and errors. Do not add `project` to this
type or invent an ADR. Verify the saved interface and the incoming link on the
contract. Only then can a confirmed checkpoint entity refer to that interface
in `relations.usedIn`. If the operation is merely observed, label it as such;
do not claim the owner approved the API.

## “Try it” is not “we chose it”

“Compare two checkpoint intervals before choosing one” is a possible
`experiment` if the question, setup, ordered procedure and observable criteria
are known. Otherwise ask **“What observation would make either interval
acceptable?”** Keep an unanswered question in discovery. Link an actual trial
with `experiment_run.relations.experiment` and preserve the procedure used,
including its local criterion IDs and actual results. A later protocol change
must not rewrite earlier runs. A successful trial alone neither accepts a
requirement nor selects an architecture. Record a consequential choice and its
rationale separately in an ADR only when supported.

Suppose `experiment/checkpoint-comparison` links the real criterion via
`relations.scenarioAcceptanceCriteria: ["resume-committed-once"]`. Its procedure
defines its own local observation `no-replay`. Here is the type-specific part
of **one fictional run**, with the procedure as executed, not a live pointer:

```json
{
  "relations": { "experiment": "checkpoint-comparison" },
  "procedure": {
    "setup": "Two fresh copies of the same 100-row import, checkpoint every 10 or 25 rows.",
    "protocol": [
      "Interrupt each copy after row 53 is committed.",
      "Resume each import and count occurrences of each original row."
    ],
    "acceptanceCriteria": [
      { "id": "no-replay", "text": "Each row occurs once at both intervals." }
    ]
  },
  "runAt": "2026-06-02T14:20:00Z",
  "report": "The 10-row interval duplicated rows 51 through 53. The 25-row interval had no duplicates in this trial.",
  "verdict": "failed",
  "criterionResults": [{ "criterionId": "no-replay", "status": "failed" }]
}
```

`no-replay` resolves inside the snapshot, not to a project object. The trial
failed its own condition. It does not, by itself, prove the 25-row interval
safe in all cases or change the agreed project criterion.
