# Editor agent workspace — design proposal

Status: **initial implementation available on this branch**. Design prepared 2026-12-02.

See the [launch guide](../../editor-agent-workspace.md) and
[protocol support](../../editor-agent-workspace-protocol.md) for implemented behavior.
Current runtime support requires stable OpenCode V2.7 or later in the V2 line.
The documents below retain the wider proposal and design-stage evidence,
including the original dual-version scope.

Branch: `feature/editor-agent-harness-design`.
Baseline: `main` at `7bfcf3ace796bf87a728bbc5343876d677bd3322`.

The proposal adds an optional agent workspace to the visual editor: a dockable
conversation, project skills, direct MCP tools, and a durable activity queue
across views. The original proposal targeted both OpenCode product majors.
Agent Definition Protocol (ADP) supplies an importable definition; Agent Client
Protocol (ACP) supplies live editor/runtime communication. These are separate
contracts.

## Read and explore

| Artifact | Purpose |
| --- | --- |
| [Feature design](design.md) | Recommended product behavior, scope, architecture, tool and skill access, concurrency, risks, and expansion. |
| [Interactive prototype](prototype.html) | Open locally in a browser. Switch views, queue simulated prompts, inspect activity, change docks, and resize. No agent or MCP connection is made. |
| [UI specification](ui-design.md) | Layout, dimensions, components, visual hierarchy, responsive behavior, accessibility, and source reuse. |
| [UX scenarios](ux-scenarios.md) | User journeys, failure/recovery behavior, acceptance cases, and expansion priorities. |
| [Contracts](contracts.md) | Proposed records, state transitions, browser API, event replay, and idempotency. These are dot-local contracts, not new ACP methods. |
| [Implementation plan](implementation-plan.md) | Ordered implementation batches, file ownership, compatibility spikes, and meaningful verification gates. |
| [Protocol evidence](protocol-evidence.md) | Dated primary-source findings for ADP, ACP, OpenCode versions, and MCP; observed versus unverified support. |
| [Architecture review](architecture-review.md) | Architecture specialist recommendations and remaining implementation risks. |
| [UX review](review-notes-ux.md) | UX specialist decisions, assumptions, and alternatives. |
| [Review summary](review-summary.md) | Reconciled architecture, visual design, UI, and UX perspectives, plus owner decisions. |
| [Design validation](validation.md) | Original prototype checks and the limits of design-stage verification. |
| [Implementation validation](implementation-validation.md) | Production build, runtime/backend tests, compiled-host browser checks, and current limitations. |
| [ADR 0003](../../decisions/0003-editor-agent-protocol-layers.md) | Proposed protocol layering. |
| [ADR 0004](../../decisions/0004-editor-agent-session-isolation.md) | Proposed per-session runtime isolation. |

### Prototype previews

![Right-docked agent conversation beside the architecture view](screens/right-dock.png)

[Sessions queue](screens/sessions-queue.png) ·
[Bottom dock with Inspector visible](screens/bottom-dock.png) ·
[Compact workspace](screens/compact-dock.png)

## Recommended defaults

Use the right workspace panel when it leaves at least 640 CSS pixels of canvas;
otherwise start below the view. Preserve the user's explicit dock choice. The
Agent and Inspector share the right panel. A compact global Agent/activity
control remains visible when the conversation is collapsed.

Capture the current view and selection separately for every submitted prompt.
Opening another view does not retarget accepted work; a later Send captures the
newly current view even in the same conversation. Explicit sub-diagram excerpts
retain their own source identities and previews. See [editor-driven scenarios](editor-driven-scenarios.md)
and [ADR 0005](../../decisions/0005-editor-prompt-context-and-diagram-attachments.md).
One conversation can contain many sequential prompt runs; two conversations may execute concurrently by default.
Pending approval, input, and result review appear in the global queue.

Project skills are discoverable and explicitly selectable. All configured,
discoverable MCP tools appear in a namespaced catalog, with their availability
and authorization state. A user can invoke a tool directly, without a model
round trip. Runtime-private non-MCP tools are not misrepresented as MCP tools.

The initial recommended change policy is **Review changes** for supported
dot-local prepared mutations. **Apply within granted scope** is an explicit
alternative. A review guarantee is available only when the runtime's alternate
write routes are demonstrably restricted.

## Scope of this branch

The branch now includes an opt-in editor implementation as well as this original
proposal and its interaction simulation. Runtime integration uses trusted
OpenCode profiles and launcher-only ADP binding; the service owns durable runs,
MCP access, and a global activity queue. The default permission policy is the
native runtime policy. The proposed restricted review policy above remains a
future capability and is rejected by the implementation until it can be enforced.

The original [validation record](validation.md) is design-stage evidence. Current
implementation checks and limitations are recorded in the
[launch guide](../../editor-agent-workspace.md#verification). Proposed ADRs still
await maintainer acceptance.
