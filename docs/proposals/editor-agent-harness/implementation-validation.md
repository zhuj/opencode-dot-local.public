# Editor agent workspace — implementation validation

This record describes the initial 2026-12-02 implementation. The subsequent six
**Next** enhancements and their executed checks are recorded separately in
[enhancement validation](next-enhancements-validation.md).

Verified on 2026-12-02, on `feature/editor-agent-harness-design`, following the
design commit `a218b38f77bfbf9cd00c3037de2fc92c4f6e3d0e` and initial implementation
`d35ce215122286683807f6d0c516074e716de2f2`. This record covers the editor-driven
context/attachment continuation, prepared review, and history management.

## Implemented scope

The opt-in editor host composes the source runtime with a durable agent journal,
ACP subprocess adapters, offline ADP schema validation and trusted binary
binding, project skill references, a shared MCP broker, and revocable per-run
MCP gateways. The production editor adds the docked conversation, global session
activity, questions and permissions, direct tool invocation, skill attachment,
profile probing, and ADP inspection. Each prompt now captures its current
view/selection and immutable saved graph; explicit sub-diagrams have generated
previews and source links. Prepared-change review uses native source contracts,
and history supports archive/restore, older pages, search, export, and guarded
cleanup.

The application/library boundary remains intact. The feature lives in the
editor and application composition; it does not add agent concepts to the
generic source library. The regular public MCP endpoint remains opt-in under
its existing flag.

## Executed checks

All dependency versions matched the repository lock. Checks ran with Bun 1.4.5,
the actual pinned SDK/schema libraries, Bun SQLite, and Chromium. Node 24 runs
were also useful during development but are not substitutes for these Bun gates.

| Check | Result |
| --- | --- |
| `bun run test:editor-agent` (through the regression gate) | **95 passed, 0 failed**, across 14 files. |
| Existing tests within `bun run test:editor-regressions` | **69 passed, 0 failed**, across 5 files; the command now also runs the feature suite. |
| Compiled editor smoke and the six tests from `smoke:editor` | `bun scripts/smoke-compiled-editor.ts` passed; **31 passed, 0 failed**, across the existing HTTP/GLSP/estimation files after the integrated build. |
| `bun test src/__tests__/editor-mcp.test.ts --timeout 60000` | **4 passed, 0 failed**, including regular MCP catalog parity and CLI options. |
| `bun run build:editor` | Passed; browser assets and Bun CLI compiled, with ADP license and schema provenance included. |
| `bun run typecheck` | Passed: diagram declarations and strict application/script checks. |
| `bun run biome:check` | Passed. Existing informational suggestions in unrelated files remain; no errors or warnings. |
| `CHROMIUM_PATH=/tmp/chromium bun scripts/smoke-agent-workspace-ui.ts` | Passed using production UI/Markdown/CSS with controlled API responses; 15 fixture mutations and no browser errors. |
| `CHROMIUM_PATH=/tmp/chromium bun scripts/smoke-editor-agent-host-ui.ts` | Passed against the compiled CLI, real HTTP/SSE, source storage, SQLite, and ACP child processes; no browser errors or CSP violations. |
| Example configuration/definitions | Both OpenCode profile bindings validate against the pinned ADP schemas. |
| `git diff --check` | Passed. |

The feature tests cover queue capacity and per-conversation order; durable
request IDs and conflicting reuse; questions and permission identities;
startup/probe cancellation; bounded process cleanup; reconnect and crash
recovery; exact/latest context; skill content changes; direct tool uncertainty;
MCP pagination, connection sharing and shutdown; offline ADP validation and
launcher binding; host containment and policy checks; and native conversation
loading without duplicate replay.

New regressions cover selected/edge-only sub-diagrams, endpoint and boundary
identities, safe SVG, snapshot budgets, source races, unrelated edits versus
stale excerpts, cross-view follow-ups, attachment grant isolation, and captured
versus current reads. They also cover native prepared intent/receipt recovery,
transport uncertainty without redispatch, v1→v2 journal migration, export beyond
10,000 records, older-page merging, deletion tombstones, and quiescent shutdown.

The application integration suite compares the entire built-in editor catalog
with the regular materialization server. It invokes actual source mutations,
verifies idempotent direct submission and stale revision rejection, then uses a
real HTTP MCP client to read a frozen prompt view and its granted attachment,
inspect newer source explicitly, and confirm credential revocation. Both direct
and runtime prepared-tool observations produce attributed review cards; Apply
and restart reconciliation reuse the original source receipt.
No public `/mcp` listener is needed for editor tools.

## Compiled editor browser flow

The host browser smoke runs the actual compiled editor and its production
`main.ts` integration. No editor API response is replaced with fixture data.
The child runtime is a controlled ACP protocol peer, explicitly identified as
such in the UI. A request interception holds one real source save to verify
ordering; releasing it sends the request to the actual host.

It verifies these outcomes:

1. Bundled ADP schemas validate a trusted binding without launching a runtime.
2. Pending inspector input saves before admission, and the saved revision and
   selected occurrence become the prompt's context.
3. View B completes an ACP prompt while View A waits for a permission answer.
4. A conversation started in A sends a queued follow-up from B, capturing B's
   selected occurrence while retaining a separately dragged A excerpt.
5. The real Attach selection handle and keyboard equivalent generate saved SVG
   cards with source anchors. The queued request retains its context/attachment
   after source navigation and browser reload.
6. Permission controls remain reachable by normal mouse scrolling in a short
   bottom dock; hit-testing confirms the control is visible and actionable.
7. An unfinished estimation inline title saves before attachment. Navigation
   during a held source save preserves the original view/selection and saved title.
8. A deleted source occurrence reports an unavailable original, keeps the current
   canvas, and leaves the immutable attachment intact.

![Compiled editor showing current View B with a source-linked View A excerpt](screens/implemented-context-attachments.png)

## Review findings resolved

Architecture, backend/UX, and UI review identified and resolved concrete issues:
an MCP dispatch race during shutdown; startup and probe cancellation; native
configuration fingerprinting including resolved environment values; conflicting
MCP identities; authenticated catalog discovery; state paths inside source/cache
trees including aliases; stale skill content/metadata; Unicode token handling;
draft/session races while an admission response arrives after navigation; and
permission cards clipped by a short bottom dock.

The continuation review additionally fixed live-source fallback mislabeled as
historical context, dispatch-versus-submission proposal attribution, unfinished
special-canvas inputs, navigation to a deleted original silently falling back
to All Model, summary/full run metadata rendering, and new admissions during
proposal shutdown. Native prepared Apply transport loss now reconciles using
its original request ID without dispatching a replacement write.

## Practical limits

This validation does not claim a live OpenCode/provider smoke. The protocol peer
exercises real process boundaries, framing, and lifecycle, but native runtime
configuration, provider login, and native MCP suppression still need checking
against the user's installed OpenCode release.

ADP support is a schema-validated, explicitly launcher-only mapping. It does not
execute ADP flow/evaluation graphs or establish a declared conformance class.
Native runtime permissions govern execution; restricted discussion and enforced
review-before-apply policies are rejected. Skill attachment proves which source
was sent, not native skill authorization. Native MCP discovery reports known
OAuth/managed/plugin gaps instead of claiming complete effective runtime parity.

Diagram previews are generated from saved graph data. ACP text carries semantic
graph/source data, not raw SVG or assumed native image input. Viewport pan/zoom
and transient display filters are not captured. Relevant stale unsent captures
require refresh/removal; deliberate historical-baseline mode remains future work.
Captures abandoned before any run references them currently remain within the
capture/history budget. Source review cards do not enforce restrictions on
native runtime write routes, and native merge/evolution plans retain their own
specialized contracts.

The complete launch instructions, retention limits, and configuration examples
are in [the user guide](../../editor-agent-workspace.md) and
[protocol support guide](../../editor-agent-workspace-protocol.md).
