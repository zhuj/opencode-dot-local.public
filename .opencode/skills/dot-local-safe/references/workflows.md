# Native planning and modeled SAFe

## Read and validate

- First check `dot_local_capabilities` and live tool schemas. Resolve the project, PI and objective IDs from existing canonical records, not canvas labels. Hosts with the canonical registry can provide SAFe readers in strict read-only mode, even when `diagram_*` is unavailable.
- `safe_context({projectId})` and `safe_pi_board({piId})` provide paged mixed records. Inspect `page.hasMore`, source coverage, and findings. A read of one page is not exhaustive; pages are separate nontransactional observations. Use exact `safe_*_get({id})` for full records and source checksums. Assignment work status/dependencies come from canonical work, not from a modeled arrow or a checkbox in a view.
- `safe_validate({piId})` or `safe_validate({projectId})` checks stored context, not the quality or feasibility of the plan. Never send both IDs. `valid: null` means insufficient coverage, not success. Preserve unknown inputs and provisional results when reading `safe_wsjf({piId, cohort})`; ranking neither changes work priority nor approves funding.
- Use `safe_outcome_history({objectiveId})` to distinguish the current planned target, legacy assessment, and dated observations with their original target snapshots. Completed tasks are not proof of outcomes or acceptance.

## Write only to the owner

For an authorized native planning edit, get the exact schema with advertised
`structree_schema({type})`, `safe_schema`, or native `objects_definitions({type})`
(for example `safe_pi`, `safe_objective`, `safe_assignment`). Read the current
owner with the available canonical source route. Use its advertised guarded
patch or per-type replacement without changing unrelated fields. Generic access
preserves native workflow restrictions; it is not an alternative to an
append-only observation or claimed task workflow. Check typed links against
real project/ART/PI/iteration scope, then read and validate the result. Use native
task/progress operations for creation, claims, stages and completion. Do not
duplicate tasks as native work and modeled nodes with assumed shared state.

For an authorized dated measurement, read an active `safe_objective` with a planned metric, verify the evidence citation and intended metric unit, then call `safe_record_observation`: supply `requestId`, `objectiveId`, `expectedObjectiveChecksum`, finite `measuredValue`, timezone-bearing `observedAt`, `author`, and 1–10 unique typed `evidences` with project-relative sources. Optional `followUpWorkItemIds` refer only to existing canonical work. Check the returned receipt and history. For a retry of an uncertain, identical request, reuse the same `requestId`; re-read if the input or objective changes. Do not overwrite earlier observations or use a new ID just to get around a conflict. A stored citation does not independently verify the measurement.

## Model without changing planning data

Load `dot-local-diagrams` only for diagram work. Discover the matching profile/version (`safe@1.0.0` is the observed unified modeled profile), then the model's composed IDs. Existing `safe-core` and `safe-ai` pins are historical modeled variants, not authoritative `safe_pi.mode` values. Do not copy or convert a model unless requested; use `diagram_copy_model_with_unified_safe` only when the storage/profile contract permits it, and do not expect native sources to follow an isolated copy. A modeled metric is not a native dated observation. Native display hints do not reverse stored relations or change their write routing.

Report the native project/PI IDs and coverage, the model/view IDs and pin if used, observed versus proposed outcomes, verification gaps, and any receipts. The repository's `src/subsystems/safe/docs/mcp-tools.md` documents the native tool contract; the connected schemas decide what is available.
