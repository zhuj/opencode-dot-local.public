---
status: proposed
date: "2026-12-02"
decision-makers: []
consulted: ["Assistant architecture specialist", "Assistant UI/design specialist", "Assistant UX specialist"]
informed: []
supersedes: []
superseded-by: []
---

# 0005. Capture editor context per prompt and attach source-linked sub-diagrams

## Decision summary

Every submitted prompt owns the current model, view, selected node/edge
occurrences, and a bounded saved diagram snapshot captured at Send. A session
groups conversation history; its starting view is historical provenance and
does not determine the target of later prompts. Explicit sub-diagram attachments
carry their own frozen content and source links.

The user explicitly requested prompt-time view/selection and drag-and-drop
sub-diagrams on 2026-12-02. This record proposes the technical contract implementing
that requirement. It refines context ownership in [0003](0003-editor-agent-protocol-layers.md)
and [0004](0004-editor-agent-session-isolation.md); their protocol separation and
runtime isolation decisions remain applicable.

## Context and drivers

The editor lets a person submit a task in A, continue working in B, and revisit
a conversation later. Session-wide context would make a follow-up about B act
on A. Reading the live browser state after dispatch would instead retarget
already accepted work when the person navigates.

Diagram selection has two kinds of identity: a node/edge occurrence in a
particular view, and its underlying entity/relationship shared across views.
Screenshots alone lose these identities. Generic MCP source reads alone do not
tell the agent which objects the user selected when asking.

Required properties are predictable targeting, visible provenance, independence
from later navigation, continued source guard enforcement, bounded context size,
and preservation of the editor's normal move/resize gestures.

## Considered options

| Option | Benefits | Costs |
| --- | --- | --- |
| Pin every turn to the session's starting view | Simple session identity. | Follow-up intent diverges from the current canvas; cross-view requests require extra sessions. |
| Read the live canvas whenever a tool runs | Always describes the latest UI. | Queued/running requests change meaning during navigation; no reproducible selection evidence. |
| Capture each prompt and explicit excerpts separately | Matches prompt-time intent; supports cross-view conversations and source-linked excerpts. | Requires snapshot budgets, source identities, explicit current-source reads, and stale-capture handling. |

Choose the third option.

## Proposed outcome and implementation

At the start of Send, the browser copies model/view and selected occurrence IDs
before awaiting any save. It flushes relevant editor changes and resolves the
saved source. The host validates those identities and freezes semantic diagram
data in the accepted run. A source race during exact snapshot capture refuses
admission and retains the draft.

Subsequent prompts can have another model/view/selection in the same conversation.
The host stores the session origin, each run's submitted context, and its
dispatch guard observation separately. Latest-at-dispatch refreshes guards for
the same run identities; it never replaces the admitted snapshot. Exact mode
refuses changed source. A runtime generation receives only its current run's
context and explicit attachment IDs.

The composer exposes:

- the view and selection that the next Send will capture;
- independent sub-diagram cards with preview, saved revision, source identity,
  expand, remove, explicit refresh, and Open original view;
- the submitted context on each accepted run, distinct from session start.

The selection toolbar has an explicit draggable Attach selection handle and
click/keyboard equivalent. Drag start copies identities. Drop saves and captures
those identities through the host. Existing view-tree drags attach whole views.
Ordinary canvas drag retains its existing geometry behavior.

The host generates the graph and bounded SVG preview from authoritative saved
data. Browser-supplied SVG, graph payloads, digests, and file paths are not
attachment authority. Selected edges include endpoint occurrences marked as
included for the edge; they do not become explicitly selected. Edges between
included nodes and boundary connection references make the excerpt meaningful.
Previews are displayed as inert images; source links reopen current saved views
and restore occurrence selection.

The initial capture limits are 80 focus nodes including selected-edge endpoints,
120 connections, 40 boundary records, 16 KiB SVG preview, and 60 KiB per snapshot.
Prompts accept at most eight attachment references and 128 KiB combined snapshot
payloads, with bounded record metadata additional. Large view overviews disclose
omitted content. Oversized explicit
selections fail with a request to reduce the excerpt.

The snapshot describes the saved view projection and explicit occurrence
selection. Pan/zoom and transient browser display filters are not part of the
initial capture contract. The preview redraws the captured graph with an
identified renderer; it is not stored as a screenshot of the canvas.

The run-scoped MCP gateway provides:

| Tool | Meaning |
| --- | --- |
| editor_context | Immutable admitted view/selection snapshot and this run's attachment catalog. |
| editor_selection | Selected occurrences and included selected-edge endpoints from that snapshot. |
| editor_attachment | One explicitly granted capture, optionally including its SVG preview. |
| editor_read_current | Explicit current saved source for the run view or one attached view. |

ACP text blocks embed semantic graph/source data and attachment IDs. Raw SVG
markup is omitted from prompt text. Native image/vision support is a separate
future capability, rather than an assumed runtime property.

## Freshness, review, and consequences

Before admission, each attachment's relevant source digest is checked.
Selected-object, relationship, boundary, geometry, or relevant view/profile
changes require explicit refresh or removal; an unrelated object change need
not invalidate a selection excerpt. Accepted captures remain frozen while
queued/running, even when source changes.

A context snapshot is evidence about the user's request. It is not a sandbox,
write grant, or guarantee that effects stay within selected shapes. Native
runtime permission policy remains active. Source changes still use the existing
prepared-change/guard/receipt contracts, with broader affected objects disclosed
in review. A receipt for a committed change remains valid after its originating
view is deleted or the editor navigates elsewhere.

The main cost is additional bounded journal storage and capture work at admission.
History export retains provenance; explicit archived-session cleanup reclaims
conversation data while preserving side-effect receipts and admission tombstones.
Historical comparison of a deliberately stale excerpt is a future explicit mode;
the initial UI asks the user to refresh or remove a stale unsent attachment.

## Confirmation

Verify source/view/selection capture across navigation during saving, edge-only
selection, duplicate occurrences, scoped attachment lookup, delayed queue dispatch,
stale source guards, and inert SVG rendering. Browser tests must include a session
started in A sending from B with an A excerpt. Opening its source must restore A's
selected occurrences without altering already accepted runs.

Evidence is recorded in [implementation validation](../proposals/editor-agent-harness/implementation-validation.md).
Product examples and future options are in [editor-driven scenarios](../proposals/editor-agent-harness/editor-driven-scenarios.md).

## Subsequent refinement

[ADR 0006](0006-explicit-historical-editor-evidence.md) proposes explicit historical
attachment use and extends the captured-evidence contract with viewport provenance,
inspection, and retention behavior. The initial choices above remain recorded as
the context for that refinement.
