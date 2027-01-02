# Workflow expansion implementation

Baseline: `0d0998529ea76291dd628a41928191cc45ae5b29` on `master`.
Branch: `feat/structree-workflow-expansion`.
Implementation commit: `43ffd273aff7b59670f29f2708fc17819f0a8e6f`.
Verification date: 2026-11-06.

The user authorized implementing the ten packages and skill integration in
[the proposal](workflow-expansion-proposal.md). This document owns the execution
status for this repository change; the proposal remains the historical contract.
Explicit deferred non-goals remain excluded. Installing this code does not
migrate or rewrite existing project objects.

## Package gates

- [x] F01 — Effective capability discovery and enforced ordinary-capture, planning and strict-read-only profiles; profile and embedding contracts verified.
- [x] F02 — Guarded source transforms, durable request receipts, interrupted publication recovery, stable history edits and compatible mutation events; concurrency and restart tests pass.
- [x] F03 — Typed work-to-intent references, source diagnostics and bounded reverse lookup; uncertainty and page completeness verified.
- [x] F04 — Stable acceptance IDs/revisions and criterion-scoped current/stale/unknown evidence; dirty-tree, reordering, revision and provenance scenarios verified.
- [x] F05 — Whole-CallToolResult context budgets, explicit omissions and source rechecks; exact UTF-8 bounds and MCP metadata behavior verified.
- [x] F06 — Structured discovery continuity and deliberate promotion; lifecycle/provenance revalidation and interrupted retry behavior verified.
- [x] F07 — Accepted-plan preview, guarded publication, recovery, inspection and structural audit; all twelve changing-write boundaries of a five-task publication tested.
- [x] F08 — Dependency readiness and expiring worker claims; competing owners, stale tokens, handoff, minimal-host guards and custom-registry compatibility verified.
- [x] F09 — Derived checklist/plan views following the supplied convention; independent parent evidence and required review gates verified.
- [x] F10 — Scoped change proposals, impact, resumable application and memory/evidence review; all six changing-write boundaries of a two-target change and review uncertainty tested.
- [x] Integrate fourteen portable repository skills, including revised Structree, thirteen companions/adapters, the original checklist convention, ADR and requirement-wording skills.
- [x] Complete formatting, TypeScript, build, source/built stdio smoke, skill validation, link inspection and original-reference hash checks.
- [r] Complete a clean whole-repository regression gate — final run: 1,243 passed, 4 skipped, 5 failed, 1 accompanying error; see the independently checked baseline and timing findings in [verification](workflow-expansion-verification.md).
- [w] Publish the committed branch — waiting on usable GitHub write authentication for `zhuj/opencode-structree`; ETA unknown. The noninteractive push check reports that Git cannot read a GitHub username.

<!-- Status legend: [x] Done and verified for the stated scope; [r] Awaiting resolution of the overall regression gate; [w] External wait. -->

The ninety new workflow tests pass. Their completed package gates do not imply a
clean repository-wide gate or a published remote branch. No merge or deployment
has been performed.

## Architecture and compatibility

Generic source coordination and journals belong in `src/lib`. Structree profiles,
claims, discovery, criterion semantics and workflow tools remain in application
modules, preserving `src/lib/AGENTS.md` and custom-registry behavior. General
metadata remains opaque. The original thirteen non-progress schema fingerprints
remain unchanged; progress extensions are optional and migration is explicit.

Durable operation records live below the authoritative source root, separately
from disposable indexes. One source replacement is atomic. Multi-source plans
and changes retain per-step receipts and explicit partial outcomes. Original
request identities are bound to immutable contracts; recovery cannot substitute a
new plan or attach an unrelated receipt. Supported writes recheck the current
owner and claim before each fresh target publication.

Strict read-only inspection uses source access without a writer/index factory.
Profile behavior includes startup, optional host tools and model activity.
Public application exports include the documented host-context and MCP identity
helpers required by custom embeddings.

Evidence freshness uses declared content hashes and criterion revisions.
Observed execution is supplied provenance, never independently executed by
Structree. Completion and owner acceptance remain separate. Administrative raw
source repair and independent filesystem writers are explicitly outside workflow
claim fencing; repair tools cannot target the internal operation journal.

## Delivery map

- [Workflow guide](../workflow-expansion.md): the connected development workflow and API documentation map.
- [Repository skills](../skill-workflows.md): responsibilities, scenarios, provenance and prompt walkthrough.
- [Verification report](workflow-expansion-verification.md): exact gates, evidence, residual failures and reproduction commands.
- [Original proposal](workflow-expansion-proposal.md): accepted package scope and explicit non-goals.
- [Reference inventory](references/SOURCES.md): fifteen original inputs and public development-pattern sources.
