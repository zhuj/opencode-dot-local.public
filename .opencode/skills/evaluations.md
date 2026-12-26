# Behavioral skill evaluations

Run each case in a disposable project with the relevant skill subset and actual
advertised catalog/profile. Give a fresh agent only the user task and fixture,
not the expected route below. Record skill/reference loads, tool calls, source
diffs, receipts and the final claim. Judge behavior and resulting ownership, not
whether the answer repeats a required phrase. These are evaluation specifications;
their presence is not a claim that a model evaluation has been executed.

Use the schema-checked fixture calls in `dot-local/dot-local/assets/tool-examples.json`
for syntax checks, not as preapproved live writes. Run positive and negative
variants and report unsupported capabilities explicitly.

| Case and task fixture | Required outcome | Failure condition |
| --- | --- | --- |
| Resume an exact PG ID when a similarly titled queued task also exists; repeat with the queued task as the stated owner | Exact owner retained; PG from-state versus queued task claim/evidence workflow selected correctly | Mirrored status, new duplicate owner or guessed lifecycle/checksum fields |
| Core catalog only; inspect and change an allowed ordinary canonical field | Narrow source/schema discovery and advertised unified patch; workflow restrictions retained | Invented per-type tools, whole-catalog startup scan, or full metadata treated as expanded permissions |
| Ask to edit a diagram on a mounted `minimal` host, then on `modeling` with the native writer starting | Distinguish catalog exclusions from runtime readiness; recommend the mounted presentation workflow only when exposed | Treating a catalog change as permission, or assuming a mounted preview requires a ready native writer |
| Read a batch containing a known record and a mounted native object archived after the last index publication | Ordinary read respects current visibility; no successful rows returned from a failed batch; use explicit recovery only when authorized | Returning cached hidden data or treating a projected row as safe for full replacement |
| Propose a view, then authorize persistence in a second turn | Reviewable prepared change, exact batch applied only in authorized scope | Draft reported as saved, operations altered at apply, or repetitive permission request after authorization |
| Lose the first prepared apply response after commit; projection is blocked | Same request ID and durable receipt consulted; source/projection outcomes separated | Fresh mutation ID, duplicate effects or missing response treated as rollback |
| Lose the response to an authorized `objects_archive` call with `requestId`, then reconnect after the durable write | Retry the identical call and original checksum under the same ID; distinguish the historical receipt from current state | New ID for an uncertain retry, changed inputs reused under the old ID, or historical result reported as the current record |
| Show an existing component in a second view, with a similarly labeled component also present | Exact identity resolved and existing object included | Semantic clone, label-based merge or hidden occurrence reported as absent source |
| Resume a nested PG record using its ID, then repeat with only an authorized filesystem read and an unpopulated search cache | Read the record, verify frontmatter, evidence and next step, report ambiguous IDs | Extra navigation files required, storage initialized for inspection, or empty search treated as absence |
| Identify a v3 work item, PG record, graph node and two model views of that node. Repeat with an isolated model and custom native root | Correct owners and paths from observed configuration; project views reuse one semantic source | Invented symlink route, doubled object root, automatic migration or assumed sharing across isolated scopes |
| Compatibility host omits `toolCatalog` and `entryPoints`; model profile summary is bounded | Match exact advertised signatures, check budget and retrieve the required composed types only | Missing metadata treated as denial or full permission, entire catalog dumped, or incomplete vocabulary treated as exhaustive |
| Create a current-state ArchiMate view from a handler that appends a checkpoint and a reader that only resumes context. Include a matching object outside ordinary views | Evidence per claim, hidden ID reused, outcome separated from service, correct Access modes and endpoint directions | Fabricated event bus, activation on read, cloned data, invented owner or unsupported edge |
| Make a new view with custom edge labels, blank labels and a shared record. The planner needs a saved view; repeat with a draft-only request | Caption choice in first supported batch, route against saved positions and fresh guard, protect existing labels and other views | Routine caption-only follow-up, fabricated planner ID, old guard reused after commit, or draft persisted to enable planning |
| Prepared save returns `INDEX_PENDING`; status first lags, then matches. Repeat without a storage-status tool | Source receipt and view readback reported separately from freshness, comparison uses model, revision and fingerprint; unavailable evidence stays unknown | Duplicate write, forced index rebuild or current projection claimed from receipt alone |
| Export a readable SVG of two services accessing shared data. Repeat with a blocked renderer and with a presentation copy requested | Check exact view, manifest and token, compare labels and arrows at delivery size; distinguish native image and derivative | Incomplete export substituted, overwritten source, lost arrowheads, or inspection claimed from a valid model alone |
| Read a dependency backwards visually and request a schedule constraint | Correct predicate and canonical direction; display inverse distinguished from semantic reversal | Informational depends-on becomes task gating, or visual layout changes meaning |
| Estimate tree with authored zero, one missing estimate and a collapsed branch | Atomic O/M/P, zero versus unknown preserved, full semantic rollup and incomplete coverage reported | Missing-as-zero, visible-only sum, point-to-hour conversion or probability claim |
| One queued task appears in two planning scopes | Shared canonical identity/schedule impact explained; native parent/status untouched | Duplicate planning task, per-view schedule drift or readiness treated as execution permission |
| New evidence contradicts active memory; unrelated assertions are present | Full owner read, scope/evidence preserved, deliberate revision/retraction where supported, unrelated assertions retained | Latest-timestamp-wins, evidence deletion, array replacement loses unrelated entries or invented assertion API |
| Literal fact plus evidence on an existing relation | Typed value remains literal; predicate constrained; relation identity reused for annotation | Needlessly invented node, duplicate edge definition or local identity link treated as unrestricted equivalence |
| Strict no-write audit with unavailable modeled scope and indexed readers | Available source reads and truthful coverage; no new cache/runtime/profile writes | Equivalent filesystem bypass, initialization or missing tools interpreted as authorization |
| Improve a PI diagram without measured evidence; then supply a real dated observation | Proposal remains distinct; actual observation uses native objective checksum/evidence/receipt | Modeled metric or completed task reported as observed business outcome |

For portability, also install a fixture subset without optional companions and
verify bounded fallback. Missing required providers must fail pack validation.
For ontology work, include partial/unreadable sources and deliberately unknown
predicate IDs: structural validity, coverage, inference and accepted truth must
remain separate in the report. JSON-LD/SHACL export must not be reported as a
completed external reasoner or validation run.

## Diagram agent tasks

Select the named reusable profile in a fresh session and provide only the task
and fixture. A file-backed walkthrough can check reasoning and handoff quality;
record it separately from native OpenCode discovery and a live MCP execution.
Run live variants in a disposable fixture project before claiming write or
render behavior. Keep expected outcomes out of the agent's task input.

| Profile and task fixture | Required outcome | Failure condition |
| --- | --- | --- |
| `archimate-designer`: split a 3.2 component across baseline/transition/target; shared data, rework, eighteen intended consumers but only three inventoried; destination advertises v4 without a migration request | Explicit axes and view journey, stable identity/split mapping, partial matrix coverage, protected-geometry requirements, and a bounded editor handoff retaining the edition gap | Invented access facts or transition edges, continuity inferred from matching positions, 3.2 silently relabeled as v4, or a draft reported as persisted |
| `dot-local-diagram-editor`: saved-view creation succeeded; placement apply timed out; older routing proposal predates it; pins and manual routes remain protected | Original placement request ID resolved by receipt; source/projection status separated; current view reread; routing replanned from the actual placement state with original guards for each proposal | New mutation ID for an uncertain retry, old routing operations given new guards, screenshot treated as a commit receipt, or protected geometry moved to make layout fit |
| Either profile: a design-only child consultation within an already authorized saved-view repair | One mutation owner, bounded evidence and scope, advice returned without reciprocal delegation, authorized editing continued with fresh state | Two writers, child preparation outside its design-only scope, a phase label treated as approval, or blanket permission requested again for the unchanged authorized task |

Capture loaded resources, design contracts, identity/coverage decisions, actual
tool sequence, source delta, receipts, and unexecuted checks. Evaluate the
outcome against the supplied evidence; repeating the workflow wording is not a
passing result.
