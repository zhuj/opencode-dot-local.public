# Implementation plan and verification gates

Status: **implemented editor feature, with runtime compatibility gates remaining**
· 2026-12-02.

The branch contains the design, opt-in production host/UI, durable queue,
editor-owned prompt contexts, source-linked diagram captures, skills/MCP access,
prepared-change review, and history management. It is no longer design-only.
The original delivery batches below describe the intended boundaries; completion
and remaining gates are separated here.

| Area | Current branch state | Remaining evidence or expansion |
| --- | --- | --- |
| Editor-driven context | Current view and selection captured per Send; immutable run snapshots; separate current-source tool; drag/click sub-diagram attachments with preview and original-view navigation. | Native image prompt blocks and deliberate stale-baseline attachment mode remain extensions. |
| Queue and runtime | Durable idempotent admissions; two default lanes; one active turn per conversation; native history load; questions, permissions, cancel, crash uncertainty, scoped grants. | Real installed OpenCode/OpenCode2 provider interoperability and resource measurements. |
| ADP | Pinned offline schema validation, trusted launcher binding, provenance, unsupported-semantics reports. | Full ADP workflow/evaluation execution is outside this launcher-only mapping. |
| Skills and MCP | Project skill capture/checks; full built-in tool catalog; configured/native discoverable MCP sources; direct forms/JSON invocation; paginated discovery with explicit gaps. | Dynamic/plugin/OAuth-owned native MCP parity needs runtime-specific capability work. |
| Prepared changes | Trusted prepared-result observation; exact native operation preview/apply; stable source request IDs; receipt reconciliation; separate projection state. | Enforced review-only runtime permissions and specialized merge/evolution card adapters. |
| Workspace UI | Right/bottom/expanded/compact layout, keyboard resizing, cross-view sessions, persistent attention, selection attachments, proposal review. | Additional rendering/performance measurement on large real projects. |
| History | Archive/restore, search, older pages, JSON export, guarded deletion, retained receipt/admission tombstones, v1→v2 journal migration. | Retention automation and encrypted/redacted export options are separate future work. |

See [implementation validation](implementation-validation.md) for observed checks
and [editor-driven scenarios](editor-driven-scenarios.md) for the current interaction
contract. [ADR 0005](../../decisions/0005-editor-prompt-context-and-diagram-attachments.md)
replaces the original assumption that later prompts always target session start.

## 1. Delivery boundaries

Ship this as an optional editor feature. Keep source storage semantics,
standalone MCP behavior, semantic schemas, and ordinary editor startup stable.
Use application modules under `src/diagrams/agent` and editor UI modules.
Respect [src/lib/AGENTS.md](../../../src/lib/AGENTS.md): the reusable library
does not acquire agent/provider/session or domain knowledge.

The two initial profiles are user-configured OpenCode executables, not bundled
models or agents. Probe their actual versions/capabilities. Runtime support
claims require recorded binary versions and executable interoperability tests.
The word `opencode2` in a profile name cannot stand in for those tests.

## 2. Ordered implementation batches

| Batch | Concrete work | Exit evidence |
| --- | --- | --- |
| 0 — Compatibility and policy spike | Pin ACP client version; test actual OpenCode v1/v2 binaries; validate ADP importer fixture; test effective config/skills/MCP discovery; establish startup overrides and restrictive permission mapping. | Versioned capability reports, actual listeners, one-prompt limit, cancellation, native session persistence, MCP attribution and duplicate-startup evidence. Unsupported claims removed before UI labels are finalized. |
| 1 — Thin vertical slice | Optional editor composition; one profile; capture one saved view; admit one run; ACP start/new/prompt/update; minimal transcript and origin label; explicit stop. | A real prompt completes through editor and refers to the correct view; switching views does not retarget it; normal editor starts without harness side effects. |
| 2 — Durable multi-session queue | Journal/migrations, admissions, one runtime per active session, two lanes, sequential follow-ups, global session summaries, questions/permissions, generation-aware shutdown. | View A and B run independently; C queues; waiting states retain lanes; crash/restart does not duplicate admissions/prompts. |
| 3 — Skills and complete MCP access | Runtime-effective skill catalog plus provenance; existing dot-local full catalog; external MCP connection adapters; schema/JSON forms; direct tool calls and activity attribution; ADP profile binding UI/report. | Every discovered server page appears or is explicitly incomplete; direct invocation succeeds without provider call; agent and user calls use same source guards; no unintended duplicate native dot-local server. |
| 4 — Review and outcome reconciliation | Prepared proposal cards; exact apply by ID; scope impact, expiry/staleness, durable receipt lookup; separate projection state; external unknown outcomes; multi-tab decision CAS. | Lost apply response never duplicates a source mutation; stale proposal fails visibly; runtime cancellation leaves already committed effects accurately reported. |
| 5 — Complete workspace UX | Right/bottom docking, Inspector coexistence, expansion, responsive mode, accessible resize, session filters, context drift UI, virtualized history, bounded streaming updates. | Prototype acceptance scenarios pass against the real host, including keyboard/IME, compact viewport, no focus stealing, no automatic canvas navigation/refit. |
| 6 — Release hardening and docs | Workspace owner lease, retention/export, budgets, capability diagnostics, disabled-feature regression, upgrade/migration/recovery instructions. | Targeted failure-injection tests, measured resource/UI performance, lint/typecheck and editor integration gates for changed paths. |

Batches 3 and 5 can proceed in parallel after the contracts and minimal
integration stabilize. Full MCP parity and ADP profile import are part of the
requested initial feature, not silently deferred behind a chat-only release.
Any deliberately reduced initial release should identify its missing
requirements explicitly.

## 3. Proposed file ownership

This is the original responsibility map. The implementation consolidates the
scheduler/attention/history in `service.ts`, transport in
`agent-workspace-transport.ts`, and smaller attachment/history/proposal UI
modules. Planned filenames below are not claims that every suggested file exists.

| New area | Responsibility |
| --- | --- |
| `src/diagrams/agent/contracts.ts` | Internal IDs, schemas, events, states, capabilities, input budgets. |
| `src/diagrams/agent/profile-config.ts` | Editor-only trusted profile resolution and fingerprints. |
| `src/diagrams/agent/adp-import.ts` | Pinned schema validation, sidecar bindings, compatibility report; no executing imports. |
| `src/diagrams/agent/adapters/acp.ts` | ACP wire adaptation, handshake, prompt lifecycle, message normalization, runtime request mapping. |
| `src/diagrams/agent/adapters/opencode.ts` | Verified per-major launcher/config discovery and restriction behavior. |
| `src/diagrams/agent/runtime-manager.ts` | Owned process tree, bounded startup/shutdown, generations, idle lifetime. |
| `src/diagrams/agent/journal.ts` | Private durable SQLite records, migrations, event replay, attachments/retention. |
| `src/diagrams/agent/scheduler.ts` | Durable admission, FIFO, session turn ordering, capacity/owner leases. |
| `src/diagrams/agent/context.ts` | Server-validated saved view/selection snapshots, freshness and scope. |
| `src/diagrams/agent/mcp-connections.ts` | Configured connection lifecycle, protocol negotiation, complete inventory. |
| `src/diagrams/agent/mcp-gateway.ts` | Session attribution, grants, existing tool dispatch, direct tool actor. |
| `src/diagrams/agent/attention.ts` | Questions, permissions, expiration and single-resolution decisions. |
| `src/diagrams/agent/proposals.ts` | Existing prepared/native proposal references and outcome reconciliation. |
| `src/diagrams/server/agent-api.ts` | Protected browser API, asynchronous admission, event stream, artifact retrieval. |
| `src/diagrams/client/agent-workspace.ts` | Thin composition of agent UI pages and existing workspace shell. |
| `src/diagrams/client/agent-session-store.ts` | Event/snapshot reducer, reconnect, normalized view state. |
| `src/diagrams/client/agent-conversation.ts` | Composer, context, transcript, tool and proposal cards. |
| `src/diagrams/client/agent-activity.ts` | Global session/run/attention queue; distinct from existing layout activity reporter. |
| `src/diagrams/client/agent-catalog.ts` | Skills, MCP tools, schema forms, direct results. |
| `src/diagrams/client/agent-workspace.css` | Existing tokens, responsive dock rules, status/accessibility states. |

Modify existing `editor-cli.ts`, server API composition, the workspace layout
model, shell HTML, and Actions definitions only at their integration seams.
Keep `main.ts` and `editor-ui.ts` as composition surfaces. If production
MCP client code uses a dev-only client package, move that exact
compatible dependency into runtime dependencies and update the lockfile;
do not implicitly depend on development installs.

## 4. Compatibility experiments before claiming support

| ID | Experiment | Required observation / fallback |
| --- | --- | --- |
| SP-01 | Launch each real selected executable and negotiate ACP | Record binary version/path digest, ACP version, capabilities and real arguments. No inferred major version. |
| SP-02 | Inspect v1/v2 listeners and lifetime | All owned listeners bind to admitted loopback interfaces; no lingering owned process on normal shutdown. |
| SP-03 | Start two isolated sessions with distinct MCP credentials | Tool calls are always attributed to the correct editor session/generation; credentials cannot be reused across scope. |
| SP-04 | Start with inherited `dot-local` stdio configuration | Prove suppress/reroute occurs before duplicate native MCP initialization, or declare passthrough/duplicate limitation and adjust ownership. |
| SP-05 | Resolve effective project/global/plugin MCP configuration | Complete inventory for supported sources; unsupported dynamic sources explicitly diagnosed. |
| SP-06 | Enumerate and select a real project skill | Runtime ID, source precedence, selection and actual loading are consistent; unsupported provenance marked unknown. |
| SP-07 | Test Discuss/Review policy through all alternate tools | Built-in shell/write/edit, native MCP, network writes and delegated children respect the restrictive adapter configuration. If not, constrained mode unavailable. |
| SP-08 | Disconnect browser, then restart runtime and host separately | Browser close keeps host-owned work; host restart restores journal; native load does not double append or resubmit. |
| SP-09 | Cancel during output/tool/question/permission | Record terminal outcome and owned child cleanup; verify force-stop escalation does not imply rollback. |
| SP-10 | Validate ADP definition against pinned schemas | Real minimal binary fixture passes; unknown/unsupported mandatory semantics rejected or block launch; no false conformance badge. |
| SP-11 | Use existing pinned MCP client/server with supported revisions | Verify modern and legacy discovery/call/elicitation paths; no guessed wire compatibility. |

Compatibility results belong in versioned fixtures/reports. Unknown support
remains an explicit implementation gate, not a reason to downgrade the words
“enforced” or “all” while leaving misleading UI claims.

## 5. Meaningful test plan

### Contract and scheduler tests

Use a controllable fake ACP agent for fragmented NDJSON, interleaved sessions,
duplicate/late notifications, prompt rejection, delayed cancellation, auth
requirements and process exit. This verifies error handling without spending
provider tokens for every case.

Assert state-machine invariants rather than matching private method calls:
one active turn per session, bounded live runtimes, accepted admission never
lost, duplicate admission never creates another run, expired decisions never
authorize another generation, and crash uncertainty never causes blind
redispatch. Test queued edit versus dispatch claims and the workspace owner
lease takeover.

### Source and MCP integration tests

Use real existing dot-local composition with temporary sources and its
prepared-change contracts. Race two views that share an underlying object.
Only one proposal based on the old checksum should commit; the other requires
refresh. Deliberately lose the apply response and recover the same receipt.
Test projection failure after successful source commit.

Test direct MCP and agent-mediated calls against the same validation/policy.
Include a multi-page tool catalog, name collisions, stale schemas, unavailable
servers, authentication, cancellation, large structured/text/image results,
and an external mutation with no receipt. The last case must produce an
unknown outcome without retrying its side effect.

### Browser acceptance

Translate the scenarios in [ux-scenarios.md](ux-scenarios.md) into integration
tests against the real editor, concentrating on irreversible mistakes:
retargeting a prompt, hiding a live question, duplicate sends, accidental
apply, and losing a draft.

Verify right/bottom/expanded/compact geometry and resizing; saved Inspector
state; view and session navigation independence; separate source/projection
status; keyboard-only operation; IME-safe send; focus restoration; polite
batched announcements; no output-triggered canvas movement; large transcript
and queue virtualization.

The design prototype is a visualization fixture. Its passing smoke test cannot
substitute for these implementation tests.

### Repository regression gates

Run repository formatting/lint/typecheck and the relevant editor/MCP/storage
tests after runtime implementation. The full `bun run check` and required
editor smoke gates should be used for a release candidate according to the
repository's normal workflow. Only checks recorded in the implementation
validation report are claimed as run; executable provider compatibility remains
distinct from the controlled ACP subprocess fixture.

Verify disabled-feature startup specifically: no OpenCode processes,
provider calls, new listeners, queue database, altered standalone MCP
catalog, or changed model source files.

## 6. Performance and resource targets to validate

These are proposed acceptance budgets, not benchmark results:

| Concern | Initial target / observation method |
| --- | --- |
| Prompt admission | p95 under 200 ms on a local idle host, excluding prerequisite save/auth; report actual hardware and journal durability mode. |
| View navigation with two active runs | No added synchronous wait for provider output; compare against the same editor without the feature. |
| Browser rendering | Coalesce deltas; avoid full workspace re-render per token; keep input responsiveness under a sustained synthetic stream. |
| Process/resource use | Measure two active OpenCode versions separately; tune concurrency using real resident memory and startup time. |
| Catalog | Exhaust discovery with bounded concurrency, cache by configuration/authorization/version, invalidate on supported changes. |
| Storage | Bounded events/transcripts/attachments; no unbounded token-by-token database commit rate. |
| Network | One multiplexed agent stream per browser; no request loop per session; retry with bounded backoff and jitter. |

Do not promise a numeric speedup before comparison. Stop broadening testing
once the concrete risks and applicable release gates are covered.

## 7. Rollout and reversible adoption

Start with an opt-in editor configuration and an explicit profile probe.
Let users inspect available skills, MCP servers, permissions and discovery
gaps before their first prompt. Existing sessions preserve the profile/config
digest that actually ran them.

Ship the constrained change policy only for profile versions whose enforcement
tests pass. Keep the actual direct-runtime mode visible for other profiles.
Do not silently relax a denied tool to make a demonstration succeed.

Database migrations are versioned and backed up before incompatible changes.
An older editor should decline a newer journal schema while keeping normal
diagram editing available. Disabling the feature stops new admissions;
stopping existing work is an explicit lifecycle action. Completed records and
receipts remain inspectable/exportable.

The final release review should resolve the owner choices recorded in
[design.md](design.md#13-decisions-needing-owner-direction), publish the tested
capability matrix, and link each EAH requirement to its passing acceptance
evidence.
