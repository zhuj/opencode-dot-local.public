# Editor agent workspace — enhancement validation

Verified on 2026-12-03 for `feature/editor-agent-harness-design`, extending
`5c13823f6edd9689c8a549719bc312a9cce1e78f`. This record covers the six items marked
**Next** in the original editor-driven scenarios. The initial workspace,
ACP/MCP integration, prompt snapshots, attachments, review, and history evidence
remain recorded in [initial implementation validation](implementation-validation.md).

## Delivered behavior

| Enhancement | Implemented contract |
| --- | --- |
| Historical baselines | A draft explicitly acknowledges a capture digest. Admission preserves that immutable evidence, labels its policy on the accepted run and runtime input, and retains current prompt/write guards. |
| Context budget inspector | The production capture resolver returns saved graph records, properties, source identities, previews, exact UTF-8 snapshot sizes, included/total counts, limits, and omissions. Inspection creates no journal records; Send captures again. |
| Visible-region capture | Standard graph canvases copy viewport bounds, zoom, and visible-filter IDs before asynchronous saves. The host resolves saved geometry and crossing edge endpoints, reporting selected objects outside the scope. |
| Proposal overlays | Complete trusted prepared operations and verified `ModelService.preview()` output produce retained before/after geometry and affected views. Source receipts and current-source observations remain separate. |
| Templates and skill sets | Four built-in templates append editable, unsent text. Optional host-configured sets bind discovered skills by content digest and optional fingerprint; admission and queued dispatch validate the selected instructions. |
| Abandoned excerpt cleanup | Explicit cleanup retains durable candidate identities, protects drafts and pending requests across tabs, and requests atomic host deletion only for unreferenced captures. Accepted runs, admission tombstones, and deletion retry receipts remain protected. |

The implementation also fixes completed-run source navigation, definite
admission-rejection recovery, edits to attached instructions while Send waits
for a save, and a draft-removal race during capture. Uncertain submissions keep
their original request identity and frozen payload.

## Executed checks

The dependency lock was preserved. Checks used Bun 1.4.5, actual Bun SQLite, the
repository's pinned TypeScript/Biome packages, and Chromium through Playwright.

| Check | Result |
| --- | --- |
| `bun run test:editor-regressions` | **69 existing editor regressions passed**, with no failures; the command also runs the agent suite. |
| `bun run test:editor-agent` | Final run: **138 tests passed across 18 files**, with no failures. This includes the new template, cleanup, and overlay test files. |
| `bun run typecheck` | Passed: diagram declarations and application/script checks. |
| `bun run biome:check` | Passed, with no errors or warnings. Existing informational suggestions in unrelated files remain. |
| `bun run smoke:editor` | Integrated editor build and compiled managed-editor smoke passed; **31 HTTP/GLSP/estimation tests passed**, with no failures. |
| `CHROMIUM_PATH=/tmp/chromium bun run smoke:editor-agent-ui` | All three browser smokes passed: production workspace UI (24 fixture mutations, no browser errors), proposal overlays and editor guards, and two-tab cleanup (one explicit deletion, no browser errors). |
| `CHROMIUM_PATH=/tmp/chromium bun scripts/smoke-editor-agent-host-ui.ts` | Passed against the rebuilt CLI, real HTTP/SSE, source storage, SQLite, and ACP child processes: all 11 scenario checks, no browser errors or CSP violations. |
| `git diff --check` | Passed. |

### Backend and retained evidence

Regression coverage distinguishes current-policy stale excerpts from explicit
historical use and rejects a mismatched acknowledgement digest. It includes
deleted historical source, exact prompt guards, explicit current-source reads,
per-run attachment grants, and historical labels in runtime input. Preview
checks verify byte accounting and no journal growth. Viewport checks cover
stored routes crossing the region, offscreen endpoints, filters, and omitted
selection identities.

Cleanup tests exercise accepted-run protection, transactional admission/deletion
races, capture admission retirement, stable deletion receipts across restart,
and repeated deletion requests. Browser metadata tests cover corrupt or
unreadable storage, pending submissions, protected older drafts, and another
tab retaining an excerpt after the shared draft envelope changes. Failed digest
lookup retains unresolved candidate IDs across reload; cleanup resolves the
digest under the original request ID and checks references again before DELETE.

Proposal tests use real source previews and commits. They verify complete
operation paging, source immutability during preview, exact base/proposed
checksums, shared-object effects across occurrences, hidden changes, direct
references, budget omissions, and retained geometry after source changes or
native preview-file deletion. Removing session history clears captured geometry
and installs an explicit unavailable marker while retaining source receipts.

### Browser interaction

The workspace fixture uses the production composer, Markdown, and CSS. It
checks template insertion without admission, historical attachment labels,
inspector graph budgets without new captures, camera/filter capture before a
held save, and immutable instruction choices during that save. It also checks
completed-run source links, definite rejection with an editable draft,
uncertainty reconciliation without duplicate work, and explicit cleanup.

The proposal-overlay browser smoke mounts the actual review entry point,
`EditorUI` keyboard handler, and canvas gesture listeners. It verifies affected
view switching, before/after layers, explicit omitted scenes, inert
malicious-looking labels, and read-only behavior. Editor mutation shortcuts and
the external editing toolbar are blocked while the preview is active, including
when focus moves elsewhere. Modal Escape takes precedence; otherwise Escape
closes the preview, restores focus and previous inert states, and re-enables
normal editing commands.

The two-tab browser smoke deliberately delays Web Lock acquisition and copies
sessionStorage to another page. Provisional reservations protect references
before asynchronous lock acquisition; duplicated tab identities cannot overwrite
each other's reservations. Reload reclaims a stable identity. Persisted pagehide
keeps protection, while nonpersisted departure prevents a later render from
recreating it. Only an explicit click after the protecting tab releases the
reference causes deletion.

The compiled-host flow uses the real editor and a controlled ACP protocol peer.
It verifies inspector budgets and absence of journal growth, template insertion
remaining unsent, camera capture before a held inspector save, cross-view queued
requests, reachable permission controls, and browser reload without replay. It
also verifies saved special-canvas inline input, disabled viewport capture on
estimation canvases, unavailable source navigation, historical admission after
source deletion, current-policy rejection, accepted-run retention, and
idempotent orphan cleanup.

## Scope and practical limits

This work does not claim a live OpenCode/provider smoke. The controlled ACP peer
tests process, protocol, and editor integration; native installation, provider
login, and native MCP suppression still require validation against the user's
installed runtime. The existing launcher-only ADP and native permission-policy
limits remain in force.

Visible-region capture uses saved node bounds and stored route points with
endpoint centers. It is a semantic excerpt with camera/filter provenance, not a
pixel-exact live canvas image. Specialized renderers without the same coordinate
contract have this option disabled. Native image/vision prompt input remains a
separate future capability.

Proposal geometry is bounded and intentionally simpler than the full notation
renderer. It compares at most 50,000 model items, lists at most 256 affected
views, retains at most eight scenes and 96 KiB of capture data, and explains
omissions or unavailable reconstruction. Embedded references are inspected one
level deep; it does not recursively expand linked views or external referring
models. The overlay itself does not apply changes.

Cleanup requires readable persistent browser metadata and coordinated tab
ownership. Reservations have no automatic expiry. Unknown or crash-left
reservations can conservatively retain excerpts, and unsupported Web Locks or
storage errors disable cleanup. The browser lifecycle checks exercise explicit
persisted/nonpersisted `PageTransitionEvent` handling; they do not claim a real
browser BFCache navigation/restore test.

The **Later** scenarios remain future work: region/lasso and path attachments,
native visual prompts, dependent tasks, conflict-aware scheduling, reusable
context collections, and outcome notifications.

See [ADR 0006](../../decisions/0006-explicit-historical-editor-evidence.md),
[the user guide](../../editor-agent-workspace.md), and
[the protocol guide](../../editor-agent-workspace-protocol.md) for the full
contracts and configuration examples.
