# Development workflows with Structree

Structree now connects discovery, accepted requirements, implementation plans,
project memory and evidence through the same authoritative source objects.
Specialized skills still own inquiry, decomposition, architecture decisions and
verification judgment. Structree stores their contracts and makes continuation
explicit.

## Start with an effective profile

```sh
bun src/cli.ts serve --config examples/fulltext.config.json --profile ordinary-capture
bun src/cli.ts serve --config examples/fulltext.config.json --profile planning
bun src/cli.ts serve --config examples/fulltext.config.json --profile strict-read-only
```

Call `structree_capabilities` after connection. It reports registered schemas,
available operations, effective checksum policy, limits, source locations,
startup behavior and optional host features. The strict profile requires an
existing source root and performs no persistent writes or model activity.
Profile selection does not rewrite configuration or grant permissions.

## One connected workflow

| Stage | Operations | Persistent owner |
| --- | --- | --- |
| Recover context | `progress_resume`, `discovery_resume`, `context_bundle` or bounded `session_context` | Existing work item; explicit memory query when needed |
| Explore behavior | `discovery_capture` | Structured question/answer/assumption/option history inside the owning work |
| Refine requirements | `progress_intent_refs`, `progress_acceptance_set` | Canonical scenario/criterion plus stable work acceptance IDs |
| Preserve reusable findings | `promotion_preview`, `promotion_propose`, `promotion_apply` | Explicit memory, criterion or ADR target; no automatic activation or approval |
| Publish the accepted decomposition | `plan_preview`, `plan_publish`, `plan_resume`, `plan_inspect` | One child work item per resumable outcome; publication recovery manifest in the parent |
| Audit consistency | `plan_audit` | Findings naming canonical repair owners; semantic candidates remain proposals |
| Coordinate execution | `progress_ready`, `progress_claim`, `progress_update` | The same task owner, with an expiring claim and durable receipts |
| Record verification | `progress_record_verification`, `progress_verification` | Immutable observation history scoped to criteria and declared input revisions |
| Report status | `progress_projection` | Derived checklist with source revisions and an explicit observation time |
| Review changed intent | `change_preview`, `change_propose`, `change_review_queue`, `change_apply` | Scoped proposal and reviewed outcomes; resumable target application |

Discovery preserves user requirements, observations, hypotheses and proposals
as different epistemic kinds. A saved option does not become an accepted
decision. A plan publishes already accepted task contracts; it does not invent
a second decomposition or begin implementation. The parent links child reports
and retains its own integration acceptance gate.

Verification reports **current**, **stale** or **unknown** applicability.
Stable criterion identities survive reordering, and a changed condition updates
its contract revision. Exact declared input hashes make unrelated file changes
irrelevant to a narrowly scoped observation. A commit identifier alone cannot
prove a dirty tree unchanged. Structree records supplied execution provenance;
it does not run checks or independently witness them.

Status projections apply `checklist-conventions`. Completed work with missing
current evidence or a required review renders as `[r]`; blockers, waits,
delegation and deferrals carry their required explanations. Child completion
never completes the parent's independent gate. Projections are read-only views,
not another writable task ledger.

## Reference map

| Contract | Documentation |
| --- | --- |
| Profiles, strict startup and capability negotiation | [Workflow profiles](workflow-profiles.md) |
| Idempotency, recovery, history entries, readiness and claims | [Durable workflow writes](durable-workflow-writes.md) |
| Typed intent links and criterion/revision freshness | [Traceability and verification](traceability-verification.md) |
| Whole-response budgets and derived checklists | [Context and projections](context-projections.md) |
| Discovery, promotion, plan publication, audits and change review | [Discovery, planning and changes](discovery-planning-changes.md) |
| Brainstorming, planning and companion skills | [Skill workflows](skill-workflows.md) |
| Historical proposal, reference inputs and implementation evidence | [Implementation status](implementation/workflow-expansion-status.md) |

## Compatibility and ownership

All new object fields are optional; existing source IDs, creation times,
legacy acceptance strings and histories remain readable. Conversion to stable
acceptance IDs is explicit. New durable mutations enforce their own guards;
older unselected hosts retain their configured legacy checksum policy and
advertise it. No index is promoted into the source of truth.

Use one selected tracker per outcome. Existing external trackers remain
authoritative until a migration is requested. This implementation adds no legacy
importer, transcript ingestion, automatic memory retirement, automatic ADR
acceptance, agent launching, test execution or checkbox-to-state synchronization.
Those were explicit non-goals in the accepted expansion scope.
