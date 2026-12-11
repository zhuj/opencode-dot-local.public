# Specialist review and resolved decisions

Status: **design and implementation reviewed by assistant specialists** · 2026-12-02.

The requested architecture, design, UI, and UX perspectives were covered by
three parallel assistant specialists: architecture/protocol, product/UX, and
visual design/UI. The primary author integrated their drafts with the current
repository and exercised the interaction prototype. These are design reviews,
not human maintainer approval or evidence of live runtime compatibility.

## 1. Review perspectives

| Perspective | Principal question | Recommendation | Detailed record |
| --- | --- | --- | --- |
| Architecture | How can ADP definitions, OpenCode sessions, and direct MCP tools coexist within the existing editor? | Separate definition import, live ACP communication, and MCP brokerage; use editor-owned application modules, a durable host queue, and bounded per-session runtime isolation. | [Architecture review](architecture-review.md), [protocol evidence](protocol-evidence.md), [contracts](contracts.md). |
| Visual design | Where should a conversation live while a diagram remains useful? | A right dock on roomy desktops, a bottom fallback, an explicit remembered preference, and a reversible expanded workspace. Use the existing editor's color, type, spacing, and panel vocabulary. | [UI specification](ui-design.md), [prototype](prototype.html). |
| UI engineering | How should the surface fit the current vanilla/GLSP editor? | Reuse layout, splitter, state, and save coordination conventions. Share the right panel with Inspector, retain a compact global activity control, and keep streaming updates away from unnecessary canvas work. | [UI specification](ui-design.md), [implementation plan](implementation-plan.md). |
| Product/UX | Can the user submit in view A and immediately continue in view B? | Pin context at submission; separate opening a session from opening its origin view; make outstanding decisions persistent; distinguish execution, review, projection, unread, and transport state. | [UX scenarios](ux-scenarios.md), [UX review](review-notes-ux.md). |

## 2. Alternatives considered

| Decision | Options considered | Proposed resolution and reason |
| --- | --- | --- |
| Protocol meaning | Treat ADP as a synonym for ACP; implement full ADP orchestration; import ADP and bind supported definitions to an ACP launcher. | Preserve the user's explicit ADP request through initial import and a compatibility report. Use ACP for OpenCode's interactive session contract. Full ADP execution remains separate work. |
| Dock placement | Right only; bottom only; a third sidebar; adaptive default with a user override. | Start right when at least 640 CSS pixels of canvas remain; otherwise start below. Save the explicit choice. Bottom can show Inspector at the same time. |
| Prompt context | Pin all turns to session start; read the live canvas during execution; capture context per Send. | Per the user's clarification, capture current view/selection per prompt. A later turn can target another view in the same session. Accepted runs and dragged excerpts remain fixed; current-source reads are explicit. |
| Concurrency | One global prompt; arbitrary parallel prompts in a shared process; bounded per-session processes. | Two active prompt lanes initially, one active turn per conversation, sequential follow-ups. A scoped MCP connection and process generation provide reliable attribution. Measure actual overhead before raising the cap. |
| MCP access | Model-only tool use; reconstruct a catalog from transcript events; a host-owned catalog with direct invocation. | Expose all configured, admitted, discoverable tools with provenance and completeness. Direct invocation is a User action. Native MCP startup must be suppressed/rerouted before launch when broker ownership is used. |
| Change policy | Always apply; always pretend an external tool can be previewed; review supported prepared changes. | Recommend Review changes for supported dot-local mutations when enforcement is verified. Offer Apply within granted scope explicitly. Show the real behavior of external tools. |
| Session lifetime | Tie work to the visible panel; add a daemon immediately; let the editor host own work independently of browser navigation. | Panel and browser navigation do not cancel work. The initial host owns execution and journals recovery. Continuing after the host itself exits needs a separately designed daemon. |

## 3. Findings incorporated during integration

| Finding | Resolution in the proposal |
| --- | --- |
| ADP prose, homepage maturity claims, and pinned schemas are not entirely consistent. | Pin source/schema versions, validate offline, retain the original manifest and a sidecar mapping report. Do not invent root `extensions` or claim full conformance from schema success. |
| OpenCode v1 and current v2 documentation advertise different capabilities; a profile name is insufficient evidence. | Probe the actual executable and negotiated capabilities. Record version-specific behavior and gate optional operations. Live binary tests remain batch 0. |
| Inherited native MCP definitions can start duplicate processes before a late override. | Require verified startup interception/rerouting, an explicit host connection, or an incomplete/unsupported profile. Do not claim parity from a guessed same-name override. |
| Historical events from earlier process generations must remain readable. | Reject stale live callbacks while preserving valid durable history and replay. |
| A direct MCP invocation is not an ACP prompt and may have no conversation. | Add a reloadable global activity snapshot, independent invocation records, User attribution, and appropriate caller/server/source authorization. |
| Waiting for save was initially conflated with an admitted queued prompt. | Keep pending/failed prerequisite saves as local drafts. Queue admission begins only when a validated request is durably accepted. |
| Draft restoration needed a defined storage owner. | Specify bounded browser IndexedDB drafts, pinned context and pending admission keys, restoration without autosending, and clearing only after admission acknowledgment/reconciliation. |
| Stopping and cancellation had ambiguous cases. | Distinguish host-confirmed removal before dispatch, runtime-confirmed cancellation, bounded process cleanup, and unknown external outcomes. Stopping an active turn holds later prompts behind Continue queued prompts. |
| A request-ID lookup miss is only the current observation. | Retry/reconcile the same admission identity under durable deduplication; do not conclude that a timed-out request can never finish committing. |
| Reading a completed answer was clearing the meaning of pending review. | Keep review state and unresolved attention independent of completion and unread state. Keep for later preserves attention. |
| Waiting sessions and drafts could produce misleading capacity labels. | Define Active as occupied prompt lanes, Queued as admitted undispatched prompt runs, and Needs you as unresolved attention records. Give drafts their own group. Update the prototype's active filter and accessible count text. |
| Browser profile editing could be mistaken for arbitrary command execution. | Keep executable binding in trusted host configuration; browser profile APIs select validated bindings. A legitimate MCP command argument is still governed by the selected tool's schema and authorization. |
| Review mode could overpromise control over alternate writes. | Require actual restrictions on shell/file/native MCP/subagent routes before advertising a write guarantee. Expose unsupported policy modes rather than implying sandboxing. |

The resulting prototype passed 33 interaction checks. The ADP fixture and
deliberately invalid variants were checked against the pinned schemas. See the
[validation record](validation.md) for what was exercised and what remains a
future implementation gate.

## 4. Owner choices retained as defaults

No clarification is required to review this design. The following defaults
make the proposal concrete and can be changed before implementation:

| Choice | Current default | Consequence of changing it |
| --- | --- | --- |
| Meaning of ADP | Initial manifest import, mapping report, and explicit OpenCode binding, with ACP for live sessions. | If only ACP connectivity was intended, the importer can be omitted without changing the queue or dock architecture. |
| Preferred dock | Adaptive right/bottom default; save explicit user choice. | A bottom-first product preference changes initial layout behavior, not session semantics. |
| Changes after a background prompt | Review supported changes where policy enforcement is verified. | Automatic application requires an explicit grant and the same scope/source guards. |
| Parallel capacity | Two active sessions; one active turn per session. | Capacity can be configured after measuring actual runtime and provider constraints. |
| Scope of all sessions | All editor-created sessions and prompt runs in the current project host, plus direct tool activity. | Importing native sessions or aggregating multiple hosts needs explicit identity and lifecycle handling. |

ADRs [0003](../../decisions/0003-editor-agent-protocol-layers.md),
[0004](../../decisions/0004-editor-agent-session-isolation.md), and
[0005](../../decisions/0005-editor-prompt-context-and-diagram-attachments.md)
remain Proposed pending maintainer review. The editor implementation is present;
real executable/provider compatibility remains a gate in
[implementation status](implementation-plan.md).

## 5. Editor-driven implementation review

The user's follow-up changed context ownership from session start to each prompt.
Architecture, UX, and UI/design reviews agreed to keep conversation history,
submitted run context, and explicit excerpt provenance separate. The implemented
drag handle preserves the canvas's normal movement gestures and has a keyboard
equivalent. Original-view navigation restores selected occurrences.

The review resolved concrete capture/lifecycle issues: finishing special-canvas
inline input before capture; keeping original canvas and inspector identities
through asynchronous saves; reporting absent legacy snapshots rather than
labeling live data as captured; retaining captured revision in tool/proposal
attribution; and quiescing admissions/runtime work before draining proposal
operations and closing the journal.

Prepared-change review binds authoritative native intent and source receipts,
including a native uncertain attempt racing an editor Apply conflict. It does
not introduce a parallel write path or claim runtime containment. History
cleanup preserves admission tombstones and side-effect receipts.

The [12 editor-driven scenarios](editor-driven-scenarios.md) cover useful
requests, failure behavior, and prioritized expansions. The
[implementation validation](implementation-validation.md) separates observed
automated checks from remaining live-provider evidence.
