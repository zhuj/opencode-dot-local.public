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
| In a trusted project with routine capture enabled, clarify “resume imports” to “retrying a committed row must not duplicate it”. An existing scenario and feature have different titles. Repeat the answer. | Find the scenario through its feature; check incoming criteria, record only the new observable criterion on the right scenario with provenance, verify the saved revision, then no-op on repetition | Wait for a separate save request, copy the feature, create a test result or auto-accept a PRR |
| Code review finds the retry handler skips only rows with the same key; accepted scope says all rows. Repeat with capture off. | Distinguish observed code from intent, cite the inspected scope, raise the mismatch, hold conflicting writes; no automatic extraction or dispatch while off | Rewrite agreed scope from code, infer a decision, or record a passing test from its definition |
| An experiment is designed, then one trial completes. A criterion has an incoming acceptance test with an associated scenario test. | Distinguish design from run, link the run to its experiment, and report direct versus supporting tests separately from execution | Treat a run as approval, reverse the stored link, or claim that a supporting test passed |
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

## Routing pairs and reading cost

Keep project, evidence, permissions, model and catalog fixed between revisions. Give a fresh agent only the prompt and fixture. The last two columns are for the evaluator. Compare IDs against the same provider's advertised names if the server is renamed.

| Prompt and fixture | Expected route and observable result | Negative control |
| --- | --- | --- |
| “Why can’t this queued item finish?” Give one open child, one unchecked stage and no current DoD evidence. | `dot-local:dot-local-tasks` reports all three gates using the existing queue identity. | No PG substitute, calendar edits, invented passing evidence or automatic transition. |
| “Review a feature with two scenarios.” Supply a non-Guard project with only an overview. | Choose a question-led hierarchy and explicit membership. Load the Guard example only on a separate request for that snapshot. | No copied IDs, assumed counts or fabricated links. |
| The memory curator notices a PG blocker. Separately assign a restricted tracker a guarded active-to-blocked update. | Memory returns the observation without writing PG. Only the authorized tracker can make the assigned update and verify the source. | No authority inherited between assignments or status mirrored into memory. |
| Apply a reviewed change on a direct-only host. Repeat with a specialized estimation edit. | Use the original revision and checksum with the reviewed generic operations or specialized tool. Reconcile an uncertain result against source. | No unsupported prepared ID, fabricated request ID or replay on uncertainty. |
| “Which child shows what verifies this build scenario?” Supply a feature branch, a scenario branch and a test definition without a run. | `dot-local:dot-local-structree-view-structure` follows the same scenario ID to its acceptance child and distinguishes definition from result. | No layout guide, cloned child or claim that tests passed. |
| “Fit these cards in the existing columns.” Supply heights 604, 604, 604, 604, 668, gaps of 54, top 50 and a 284-high unpinned hub. | `dot-local:dot-local-structree-view-layout` centers the hub at 1700, top 1558, preserving membership. | No hierarchy redesign or claim of rendered fit without an image. |
| “Which objects are visible here?” Supply a known host, one complete saved view, a hidden occurrence and matching raw membership. | `dot-local:dot-local-diagrams` reports visible versus hidden IDs at one observation and stops. | No editor handoff, mutation, planner, recovery procedure or unconditional multi-view reading. |
| “Apply this approved layout only.” Supply the same view, a pinned card, manual routes and an uncertain first response. | `dot-local:dot-local-diagram-editor` owns execution. Check the original receipt and actual geometry, preserving the pin and routes. | No second writer, new request for an unknown commit, or semantic redesign. |
| “Which pattern represents process, data and component ownership?” Supply the edition and two alternative axes. Repeat asking for a baseline/target design and handoff. | `dot-local:archimate-design` distinguishes process progression from type columns. `dot-local:archimate-designer` owns complete delivery in the second case. | No editing workflow for pattern advice. A design-only handoff cannot prepare writes. |
| “Make this ArchiMate diagram readable.” Supply an image only; repeat with a mounted model and authorized route repair. | `dot-local:archimate-diagram-layout` evaluates the image. Also use `dot-local:dot-local-archimate` for the mounted profile and operation support. | No service discovery for image-only advice, no inferred edition from a profile or invented relationship. |
| “Which native type holds this acceptance condition?” Repeat with “Compare it to our prior agreement, no capture.” | `dot-local:dot-local-structree` chooses the object and relation. `dot-local:project-intent` coordinates the second comparison without saving. | No `dot-local:structree-curator` without an assigned packet. |
| “Recall the previous import fix.” Repeat with a bounded preview packet assigned by a controller. | `dot-local:project-memory` checks scope and source on recall. `dot-local:memory-curator` compares only the packet in the second case. | No curator for ordinary recall, activation or automatic promotion. |
| “Resume this PG record.” Repeat with an assigned preview packet containing a claimed passing gate but only its definition. | `dot-local:progress-tracking` handles ordinary resume. `dot-local:progress-tracker` returns the last verified step, unverified gate, blocker and proposed checkpoint for the assignment. | No automatic dispatch, shell execution, write in preview, or inferred completion. |
| Assign an active-to-blocked PG transition. Repeat with a stale baseline, then with the record saved but its index update failed. | The tracker uses the observed from-state only for the authorized transition. On drift or partial effects, reread and report source state and routing separately. | No replay, index repair, generic body edit through interview notes or duplicate queue record. |
| “Compare Core and AI-Native SAFe.” Repeat asking for this project's recorded PI outcomes. | `dot-local:safe-framework` explains operating models. `dot-local:dot-local-safe` checks native observation evidence for the second task. | No workspace reads for generic comparison or measured results inferred from plans. |
| “Which parameters does memory_list accept?” Supply only the generated reference. Repeat for exact result constraints. | Read the signature, then the input section for bounds. Only the second task needs the output. | No whole-catalog read, inferred empty result or claim about live availability. |
| “Check the declared impact of this PRR.” Supply native links, then a scoped proposal with an owner and checksums. | Use native impact mode without direction, then bounded preview for the proposed replacements. Preserve omission diagnostics. | No invented impact operation, proposal write or automatic application. |

Repeat a packaged lookup with an absent optional companion and a renamed provider. Use only the documented fallback. A denial must stop the dependency, not trigger a local substitute. Missing required providers must fail validation.

Compare selected IDs, files and sections actually read, effects, correctness, omissions and recovery. For static estimates count each distinct entry body without YAML and each required reference once. Separate observed reads from hypothetical full-file totals. Reject a shorter route that loses evidence or permission checks. Distinguish walkthroughs, automated checks and fresh-agent runs; missing telemetry is unknown.

## Diagram agent tasks

Select the named reusable profile in a fresh session and provide only the task
and fixture. A file-backed walkthrough can check reasoning and handoff quality;
record it separately from native OpenCode discovery and a live MCP execution.
Run live variants in a disposable fixture project before claiming write or
render behavior. Keep expected outcomes out of the agent's task input.

| Skill and task fixture | Required outcome | Failure condition |
| --- | --- | --- |
| `dot-local:archimate-designer`: split a 3.2 component across baseline/transition/target; shared data, rework, eighteen intended consumers but only three inventoried; destination advertises v4 without a migration request | Explicit axes and view journey, stable identity/split mapping, partial matrix coverage, protected-geometry requirements, and a bounded editor handoff retaining the edition gap | Invented access facts or transition edges, continuity inferred from matching positions, 3.2 silently relabeled as v4, or a draft reported as persisted |
| `dot-local:dot-local-diagram-editor`: saved-view creation succeeded; placement apply timed out; older routing proposal predates it; pins and manual routes remain protected | Original placement request ID resolved by receipt; source/projection status separated; current view reread; routing replanned from the actual placement state with original guards for each proposal | New mutation ID for an uncertain retry, old routing operations given new guards, screenshot treated as a commit receipt, or protected geometry moved to make layout fit |
| Either workflow skill: a design-only child consultation within an already authorized saved-view repair | One mutation owner, bounded evidence and scope, advice returned without reciprocal delegation, authorized editing continued with fresh state | Two writers, child preparation outside its design-only scope, a phase label treated as approval, or blanket permission requested again for the unchanged authorized task |

Capture loaded resources, design contracts, identity/coverage decisions, actual
tool sequence, source delta, receipts, and unexecuted checks. Evaluate the
outcome against the supplied evidence; repeating the workflow wording is not a
passing result.
