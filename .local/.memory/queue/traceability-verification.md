# Typed work references and revision-scoped verification

Work items can now name the intent they implement and retain evidence for stable
acceptance conditions. The source records remain authoritative Markdown. These
optional fields do not alter existing object IDs, creation times, memory relations,
or the meaning of `status: completed`.

The implementation is in [workflow contracts](../src/workflows/contracts.ts),
[traceability](../src/workflows/traceability.ts), and
[verification](../src/workflows/verification.ts). The normal
[progress operations](progress.md) continue to work with records that have none of
the new fields.

## Work-to-intent references

`work_item.intentRefs` is an optional array of at most 100 references:

```json
{
  "id": "implements-session-resume",
  "role": "implements",
  "target": {
    "type": "scenario_acceptance_criteria",
    "id": "resume-saved-answers"
  }
}
```

The reference ID identifies this particular role/target relation. Refreshing its
optional `expectedChecksum` preserves that ID. Rebinding the same ID to another
role or target is rejected by the guarded reference operation; remove the old
reference and assign a new ID. Duplicate IDs and duplicate role/target pairs are
invalid. Target object IDs are normalized to lowercase; entry IDs retain their
case.

| Role | Allowed target types |
| --- | --- |
| `implements` | `prr`, `project_goal`, `feature`, `scenario`, `scenario_acceptance_criteria`, `contract`, `interface`, `entity` |
| `investigates` | All thirteen built-in Structree intent types, including `prr` |
| `verifies` | `prr`, `feature`, `scenario`, `scenario_acceptance_criteria`, `contract`, `interface`, `entity` |
| `constrains` | `prr`, `project_goal`, `scenario_acceptance_criteria`, `adr`, `contract`, `interface`, `entity` |

`constrains` means the work uses the target as a constraint. Memory and work-item
targets retain their existing dedicated relationship fields; they are not intent
reference targets. An external specification can remain canonical through a body
link without creating a duplicate Structree specification.

`progress_intent_refs` replaces this optional reference array using a request ID
and the current work checksum. It validates the role/target combinations and
reads each target before publishing. A supplied target `expectedChecksum` must
match the inspected target. Missing, ambiguous, partial, retired, unregistered,
or changed targets produce a conflict with explicit findings. That validation is
an observation across source reads, not an all-files transaction with arbitrary
filesystem editors.

### Read tools

| Tool | Input and result |
| --- | --- |
| `progress_traceability` | A work `id`; returns its source identity/checksum, inspected references, target source revisions, and findings |
| `intent_work_items` | A `target: {type,id}`, optional `role`, `limit` and `offset`; returns a source page of explicitly linked work items with continuation |

Target states distinguish `resolved`, `changed`, `retired`, `missing`, `partial`,
`unverified`, `ambiguous`, and `unavailable`. A missing lookup is checked against
source coverage before absence is claimed. For example, a symlink excluded from
the source vault is an unreadable-source limitation, not proof that no target
exists.

Reverse queries inspect 100 sources by default and at most 200 per request.
`limit`, `offset`, totals and continuation describe source records, not the number
of matching work items. `complete` is only true when the first page covers the
entire source set without diagnostics. No references are extracted from prose,
wikilinks, metadata, or filename resemblance. The reports always return
`coverageEstablished: false`: a valid relation explains intent but does not prove
implementation or passing checks.

## Stable local acceptance conditions

Legacy `acceptance: string[]` stays readable. To associate observations with its
conditions, use `progress_acceptance_set` with `mode: "convert"` and explicitly
assign one ID to each existing condition. Conversion requires exactly the current
text and order. It cannot silently rewrite a condition or bind a result to an
array position.

```json
{
  "id": "resume-known-answers",
  "text": "Resume without asking questions that already have saved answers.",
  "revision": "<SHA-256 of the exact UTF-8 text>"
}
```

This is the stored `acceptanceItems` shape. Callers supply only `id` and `text` to
the operation; Structree computes the revision. Use `mode: "revise"` for an
authorized change or reordering. The operation updates `acceptanceItems` and its
legacy text rendering together and appends the supplied revision note as a
checkpoint. The schema rejects divergent text renderings or duplicate IDs.

A condition keeps its ID when its text changes, while its revision changes.
Reordering preserves IDs and revisions. Historical observations retain their
original scoped IDs and revisions; editing a condition does not rewrite them.

Canonical `scenario_acceptance_criteria` records already have object identities.
Their contract revision is a SHA-256 over stable-key JSON containing the type, ID,
title, description, body and relations. Bookkeeping timestamps and appended
evidence/review citations are excluded. The source checksum is also returned so
that consumers can distinguish the semantic contract revision from the exact
source-file revision.

## Recording verification

`progress_record_verification` appends an observation with a stable entry ID and
durable request ID. The request may include an expected work checksum; omitting
it permits a history append against the latest source under the supported writer
lock. Canonical criteria must be linked from the work with `implements` or
`verifies`, and their current contract revisions are validated before publication.
The operation does not run the supplied command or inspection probe.

| Observation field | Meaning |
| --- | --- |
| `id`, `recordedAt` | Stable entry identity and authored RFC3339 observation time |
| `kind` | `observed` records an author's observation of execution; `asserted` preserves an assertion without treating it as observed execution |
| `state` | `passed`, `failed`, or `not-run` |
| `criteria` | One or more `{type,id,revision}` scopes; type is `work_acceptance` or `scenario_acceptance_criteria` |
| `provenance.command` / `provenance.probe` | The command or inspection that produced the observation; at least one is needed for current support |
| `provenance.workingTree`, `commit` | Authored context; neither establishes exact content freshness on its own |
| `provenance.inputsComplete` | Whether the author declares the supplied input scope complete for this check |
| `provenance.inputs` | Project-relative paths with SHA-256 checksums of the exact inspected bytes |
| `artifacts` | Project-relative result artifacts, optional locators, and content checksums |
| `note` | Optional material qualification |

Each observation accepts at most 100 criterion scopes, 100 inputs, and 100
artifacts. Input paths and criterion identities are unique within an observation.
Hashes are lowercase SHA-256 hex values. Project-relative paths reject absolute
paths, traversal, empty/dot segments, backslashes and control characters.

An observation ID already used for different content produces `ENTRY_CONFLICT`.
Repeating identical observation content does not append a second entry. Repeating
the original mutation request ID returns its existing durable receipt. A
correction gets a new observation ID, preserving passing and failing history.

## Freshness policy

`progress_verification` reports criterion-level support under
`declared-content-sha256-v1`:

| Result | Conditions and examples |
| --- | --- |
| `current` | The declared observed execution has complete nonempty input fingerprints, an identified command/probe, inspectable fingerprinted result artifacts, and matching current criterion revisions and input bytes |
| `stale` | A declared input changed or is now absent, a criterion's contract changed, a criterion was retired, or its scope was removed from the work contract |
| `unknown` | The result is asserted/not-run, provenance is incomplete, paths cannot be read safely, an artifact cannot be validated, the host project root is unavailable, inspection bounds omit relevant information, or sources change during assembly |

An unchanged commit with an unrecorded dirty working tree is **unknown**. Exact
fingerprints can establish current declared input content even when the authored
tree label is `dirty`. A change to an unrelated file does not invalidate a check
whose complete declared input scope excludes that file. This policy evaluates
the declared scope; it does not prove that the author identified every dependency.

Freshness and the observed result are separate. A current failing check remains
failed. Changing one condition in a multi-criterion observation makes that
condition stale without rebinding or invalidating an unchanged condition solely
because of array order. The latest appended observation for each criterion is used
for the aggregate report; timestamps do not reorder source history.

`currentPassingSupport` requires current passing support for every identified
required criterion and no unresolved legacy-identity or assembly diagnostics.
It is false when there are no identified conditions. The report always includes
`acceptanceEstablished: false` and `executionIndependentlyVerified: false`.
Structree compares recorded provenance and current bytes; it neither witnesses
the original execution independently nor infers owner acceptance.

### Bounded, read-only inspection

The default history window is the latest 100 observations; the request can select
1–200. History outside the window remains in the work source and is reported as
omitted. The default file bound is 200 distinct project paths, each at most 5 MB.
The direct service API can select a file bound of 1–1000. An omitted artifact or
input cannot satisfy verification. The MCP host supplies the trusted project
root; the request cannot choose an arbitrary root.

Content reads use the existing confined read-only filesystem. Symlinks are not
followed. Inputs and artifacts are rechecked after the first bounded read, and
work/criterion source checksums are rechecked before reporting support. Changed
sources are marked explicitly; this is not a transactional cross-file snapshot.
The operation creates no model, index, source, transcript, or result file.

## Integration and compatibility

For direct application integrations, the transforms and readers are exported from
their modules:

```ts
import { withIntentRefs, guardIntentReferences } from "../src/workflows/traceability.ts";
import {
  withAcceptanceItems,
  appendVerificationObservation,
  guardVerificationCriteria,
  assessVerification,
  criterionContractRevision,
} from "../src/workflows/verification.ts";
```

Transforms return candidates without writing. Invoke them inside the durable
workflow mutation operation; invoke the async guards before publication. Supply
the host's `projectRoot` to `assessVerification`. Omitting it returns unknown input
freshness, rather than guessing a project root.

Ordinary full-object CRUD retains its explicit replacement semantics. New schema
fields are optional, but a full replacement must preserve the fields/history the
caller intends to retain. The dedicated operations provide the stable-entry and
reference validation described here. Existing broad `verification.state` remains
available for legacy consumers; it does not substitute for criterion-level
current support in the new readiness and projection workflows.

These features stay in the application layer. The reusable `src/lib` registry,
metadata map and public model export acquire no Structree-specific interpretation.

## Verification coverage

[Traceability tests](../test/workflow-traceability.test.ts) exercise real source
round trips, reverse lookup, duplicate/wrong-type rejection, missing/partial/
ambiguous targets, unsafe source paths, changed references, pagination and MCP
input/output. [Verification tests](../test/workflow-verification.test.ts) exercise
stable criterion reordering, changed contract revisions, incomplete and asserted
provenance, exact dirty-tree content, unrelated file edits, retained historical
failures, inspection bounds, symlink refusal, concurrent source changes and MCP
responses. They verify storage and assessment behavior, not a production project's
acceptance.
