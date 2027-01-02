# Design validation record

Date: 2026-12-02. Scope: the proposed editor agent workspace, its documents,
and the self-contained interaction simulation.

## 1. Prototype interaction checks

**33 checks passed** using Python Playwright with the available Chromium
158.0.8127.0 binary, a local `file:` URL, and a 1600 × 1000 initial viewport.
The report is [prototype-validation.json](prototype-validation.json).

| Area | Observed result |
| --- | --- |
| Simulation disclosure | The page visibly states that data is simulated and no agent is connected. |
| Cross-view context | Switching the canvas preserves the conversation's origin and displays the mismatch; opening another session does not navigate the canvas. |
| Queueing | A busy conversation accepts a simulated follow-up; queued counts remain visible; a third run cannot start while two lanes are occupied. |
| Attention | A simulated permission request appears in its origin conversation; answering it returns the simulated run to Running. Completion produces a separate pending review; Keep for later retains review attention. |
| Docking | The wide default is right-docked; the bottom dock exposes a horizontal separator. Keyboard resizing changes height by 10 pixels, pointer resizing changes the size, expansion is reversible, and collapse retains global activity access. |
| Skills and tools | Selecting a sample skill attaches it to the composer; a direct-tool demonstration labels its result Simulated. No real MCP request is performed. |
| Input | Ctrl+Enter during IME composition does not submit the draft. |
| Responsive layout | No horizontal page overflow at 1440, 1280, 900, 760, or 390 CSS pixels. Compact mode exposes Return to view and restores the canvas. |
| Count semantics | A permission wait contributes to Active 2/2. Unsent drafts have a separate group and change neither the queued nor active count. The Active filter excludes drafts and undispatched queued runs. |
| Browser diagnostics | No JavaScript errors and no external HTTP(S) requests were observed during the checked interactions. |

### Captured layouts

| Screenshot | Viewport / state |
| --- | --- |
| [Right dock](screens/right-dock.png) | 1600 × 1000; an active conversation beside its original view. |
| [Sessions queue](screens/sessions-queue.png) | 1600 × 1000; global activity after a simulated permission response. |
| [Bottom dock](screens/bottom-dock.png) | 1600 × 1000; Inspector remains visible, the conversation is pinned to another view, and result review remains pending. |
| [Compact workspace](screens/compact-dock.png) | 390 × 844; conversation uses the workspace with explicit return navigation. |

Visual inspection covered the desktop right dock, sessions queue, bottom dock,
and compact layout. These checks do not constitute a full accessibility audit. Screen-reader
behavior, high zoom, actual GLSP canvas interaction, and production rendering
remain acceptance work in the implementation plan.

## 2. ADP schema experiment

The experiment used Python `jsonschema` Draft 2020-12 and an offline
`referencing.Registry` containing the four core schemas from official ADP
commit `ccb8e5d034e985cbdbc750ce7b8d804cab238a8a`.

| Fixture | Result |
| --- | --- |
| Minimal example adapted to the schema's `binary` runtime with `path` and `args` | Valid: zero errors. |
| Same fixture with empty `flow` and `evaluation` objects | Invalid: three required-field errors (`flow.id`, `flow.graph`, `evaluation.suites`). |
| Same fixture with a root `extensions` object | Invalid: one additional-property error. |

This verifies structural behavior of the pinned schemas and supports the
sidecar compatibility-report decision. It does not establish a working importer,
an installed OpenCode binary, a full ADP runner, or semantic conformance. The
primary sources and example fragment are in [protocol evidence](protocol-evidence.md).

## 3. Repository and document checks

The checkout was reconstructed through the authenticated repository connector
at `7bfcf3ace796bf87a728bbc5343876d677bd3322`. Git commit/tree objects and hydrated
source blobs were checked against their Git object SHA values. It is a sparse
checkout with the full baseline tree metadata; untouched source paths remain
part of the commit even when absent from the local working tree.

The design was checked against the current editor layout/save flow, editor
server composition, existing MCP facade and configuration, prepared changes,
durable change receipts, and the library boundary. Validation found no broken targets in 179 relative document/file references
across 15 Markdown files. Six fenced JSON examples parsed successfully; fences
were balanced and whitespace checks passed. Both new ADRs retain Proposed status. The only modified existing files are the
root README and ADR index; all other additions are proposal documents, the
prototype, its screenshots, and this validation evidence.

## 4. Verification deliberately left to implementation

No production editor or runtime behavior is changed in this branch. No live
OpenCode v1/v2 process, ACP session, MCP server, provider request, write policy,
durable admission journal, or recovery mechanism was exercised here. Bun is
not available in this checkout environment, and the production test suite was
not run for this documentation/prototype branch.

The implementation gates include executable capability probing, native config
and skill discovery, duplicate MCP startup prevention, source mutation
reconciliation, process and host failure injection, event replay, multi-tab
decision races, and meaningful production UI/accessibility checks. They are
specified in [the implementation plan](implementation-plan.md) and
[UX acceptance scenarios](ux-scenarios.md).
