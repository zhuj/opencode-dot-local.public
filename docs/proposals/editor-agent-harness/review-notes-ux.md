# UX specialist review and decisions

Status: proposed; specialist analysis is advisory, not stakeholder approval.
Date: 2026-12-02.
Reviewer role: delegated product/UX analysis, with direct coordination with the
architecture/protocol and UI/design specialists.

## Review outcome

The requested feature is coherent when treated as a durable workspace for
view-bound conversations. The essential design issue is preserving the intended
target while the user works elsewhere. A chat pane alone does not solve the
user's use case: session identity, accepted prompt identity, status, attention,
draft recovery, and change review need to exist independently of the visible
canvas and dock.

The recommended proposal is detailed in [UX and scenarios](ux-scenarios.md).
Review focused on existing editor behavior, asynchronous interaction, dock
placement, direct skills/tools, and failure recovery. It did not involve human
participant testing or running a production harness in the editor.

## Significant findings and resolutions

| Severity | Finding | Design response |
| --- | --- | --- |
| Major | A session tied to the currently visible view can mutate the wrong target after navigation. | Capture stable context per accepted run; keep selected conversation pinned; distinguish Open working view from New session for this view. |
| Major | A list called queue can confuse pending prompts with conversations and already-running work. | Sessions is the navigation surface; runs carry execution state; queued follow-ups expand beneath a session; attention is a separate concern. |
| Major | Making a second permanent right panel would crowd the existing inspector and diagram. | Right placement shares the current region through tabs; Bottom retains simultaneous inspector use; global status fits the existing action row. |
| Major | Sending while busy can imply immediate steering even when the runtime allows only one active prompt. | Queue follow-up is the explicit action; show Queued after current run; gate future steering on actual capabilities. |
| Major | Background approvals or results can interrupt unrelated work or silently change the open view. | Place requests in the originating conversation and global Needs you group; no automatic navigation, modal, or focus capture. |
| Major | Cancel, close, stop, disconnect, and undo are easy to conflate. | Hide dock is presentation only; Stop waits for confirmed cancellation; browser disconnect is observational; committed changes remain visible. |
| Major | Prepared proposals become outdated while the user continues editing. | Use existing exact guards; expose expiry/staleness; refresh/replan instead of silent rebase or forced overwrite. |
| Major | Lost acknowledgement can lead to duplicate prompts or side effects. | Retain submission identity and local draft until acceptance; reconcile unknown execution/commit outcomes before retry. |
| Major | “All tools” can be reduced accidentally to only the agent's compact catalog. | Provide a full editor-facing MCP inventory and direct invocation path with namespaced tools and actual availability. |
| Major | A generic tool form may imply that every operation is safely previewable or undoable. | Display real tool semantics; only offer prepare/review/undo when a mechanism exists. |
| Minor | A skill appearing in a file scan may be misrepresented as loaded into the agent. | Separate Discovered, Selected, and Loaded states with explicit evidence. |
| Minor | Dynamic/filtered view counts and broad automatic context capture can violate current product expectations. | Preserve count suppression and show intended scope; include hidden objects only through explicit context selection. |
| Minor | A new keyboard layer can steal graph commands or ordinary text editing. | Reuse existing editable-field guards and Actions registry; define keyboard resize and meaningful focus restoration. |

## Cross-specialist clarifications

The architecture specialist confirmed that current OpenCode ACP documentation
limits a session to one active prompt, describes cancellation as a terminal
cancelled turn, and separates load/resume capabilities. Therefore the design
does not promise general execution Pause/Resume. It also distinguishes a
browser hiding a conversation from closing the protocol session. Exact runtime
support still requires the implementation's compatibility probe; see the
architecture/protocol evidence in the design package.

Repository inspection established that dot-local already has a real prepared
change and durable receipt flow. This supports a concrete Review changes path.
It does not establish a generic transaction facility for every external MCP
tool, so those operations need truthful per-tool behavior.

The UI/design specialist and UX review agreed on an adaptive first-open dock,
explicit persistent placement choices, a shared right Inspector/Agent region,
and optional Sessions navigation inside the workspace. On smaller surfaces the
list and conversation use one region in sequence; a list column appears only
where width supports it. The proposal deliberately keeps the current two-row
header rather than adding a permanent agent-status row.

## Options considered

| Decision | Recommended | Viable alternative | Accepted trade-off |
| --- | --- | --- | --- |
| Dock default | Right when the navigation and a useful canvas still fit; Bottom otherwise | Bottom for every viewport | Adaptive logic needs clear persistence and compact-mode rules; it preserves prose readability on wide screens. |
| Inspector coexistence | Shared right tabs, or simultaneous inspector with Bottom | Add another side panel | Tab switching costs one action, but avoids squeezing the canvas between multiple permanent columns. |
| Session selection on view navigation | Keep the selected conversation pinned | Automatically show that view's last session | An explicit New session for this view action adds one step and makes the target unambiguous. |
| Background edits | Review prepared diagram changes first | Governed automatic execution within an explicitly selected scope | Review can delay completion and proposals can become stale; it offers a concrete place to assess model-wide effects. |
| Progress display | Actual stage, elapsed time, last event | Estimated percentage/ETA | Less visually predictive, but avoids fabricated precision where the runtime provides no reliable measure. |
| History organization | Attention/working/queued/done groups with filters | Pure chronology | Status grouping requires focus-stable updates; it makes blocked work easier to find. |
| Direct tools | Searchable namespaced catalog with schema/raw JSON input | Agent-only tool invocation | More UI surface and schema handling, but fulfills direct editor access and avoids unnecessary model calls. |

## Questions and proposed defaults

The design proceeds using explicit defaults, so these questions are for product
refinement rather than a reason to stop the design work.

1. **ADP or ACP?** Preserve the requested ADP layer through pinned-schema import,
   an explicit mapping report, and an OpenCode binding. Use verified ACP for
   live communication. An ACP-only first release is an owner choice if ADP
   was a naming mix-up; the supported import subset does not imply full ADP
   execution or manifest round-trip conformance.
2. **How autonomous should edits be?** Begin with Review changes for prepared
   diagram edits. Allow future explicit execution modes under real existing
   permissions, without implying that review can contain arbitrary shell/file writes.
3. **Should the chat follow the canvas automatically?** Keep it pinned initially.
   A later Follow view preference is possible if its handling of drafts and
   pending permissions stays explicit.
4. **How long should background work live?** Survive navigation and browser
   reconnect while the host stays alive. Do not promise execution after host
   shutdown until a persistent runtime service is actually selected.
5. **How many sessions can run?** Show accepted requests immediately and expose
   the real scheduler's limits/reasons. The initial architecture proposes two
   active prompt lanes, FIFO scheduling, and one active turn per session;
   waiting-input/permission/stopping lanes remain occupied. Validate that
   starting default against provider and workspace constraints.

## Validation and remaining work

This review examined the repository's visual-editor, workflow, and agent-interface
documents plus the editor/view UI source. Current official WAI, VS Code, and Zed
documentation supplied supporting patterns, with URLs in the scenario document.
No external product's advertised behavior was assumed to be available in
dot-local or every OpenCode version.

Implementation should exercise the twenty scenario criteria in
[ux-scenarios.md](ux-scenarios.md), especially navigation during autosave/acceptance,
queued follow-ups, focus stability, stale prepared changes, duplicate delivery,
multiple tabs, and reconnect with an unknown outcome. A short usability study
should compare Right versus Bottom using a real wide diagram, long answer,
permission request, and source-edit conflict. The proposed pixel dimensions
remain adjustable until that evidence exists.

The strongest feature expansions are reusable task templates, visual review,
searchable history, and context-drift inspection. Multi-agent orchestration,
automatic session handoffs, recurring jobs, and cross-project supervision belong
after the durable scope and review contract works reliably.
