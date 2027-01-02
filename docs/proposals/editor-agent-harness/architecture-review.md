# Architecture specialist review

Status: proposed design review, 2026-12-02.
Scope: editor-only harness, ADP profile import, ACP interaction, direct MCP access and asynchronous work across views.
Basis: repository commit `7bfcf3ace796bf87a728bbc5343876d677bd3322` and [protocol evidence](protocol-evidence.md).

## Recommendation

Place an **editor agent broker in the existing editor host**. It owns a durable run queue, provider adapters and MCP connections. The browser renders state and submits intent. Begin with **one ACP subprocess per active conversation**, a configurable global active-process limit of two, and a separate application-state store. Keep dot-local source edits on the existing guarded model/MCP path.

ADP import should produce a reviewed launcher profile and compatibility report. ACP is the OpenCode transport, while direct tool calls use the MCP broker. This preserves the user's ADP requirement without claiming OpenCode implements ADP execution semantics.

This review evaluates architecture and failure modes. It does not represent stakeholder acceptance or a successful runtime prototype.

## 1. Integration seams already present

| Existing file or contract | Reuse | Boundary to preserve |
| --- | --- | --- |
| [Editor entry point](../../../src/editor-cli.ts) | Project-root resolution, source-runtime creation, lifecycle and opt-in host features. | Do not start a harness from ordinary stdio MCP startup. |
| [Editor HTTP host](../../../src/diagrams/server/api.ts) | Same-origin routes, host/origin validation, event-stream infrastructure and shutdown. | Add a dedicated replayable agent event contract; existing model events are not automatically durable. |
| [MCP runtime](../../../src/app/mcp-runtime.ts) | Existing facade, workflow profile enforcement and shared storage coordination. | A writable editor facade must not be relabeled read-only. |
| [MCP HTTP adapter](../../../src/app/mcp-http.ts) | Current SDK modern/legacy adapter and resource cleanup. | Do not fork tool implementations to create the agent endpoint. |
| [Agent interfaces](../../agent-interface.md) | Prepared changes, exact revision/checksum, commit-reference receipts and bounded discovery. | Preserve source authority and receipt semantics. |
| [Client mutation queue](../../../src/diagrams/client/mutation-queue.ts) | Await durable editor writes before capturing context; preserve intentional view/selection identity. | This browser queue is not the durable background agent queue. |
| [Library boundary](../../../src/lib/AGENTS.md) | Existing generic storage/recovery APIs. | Session UI state and OpenCode-specific contracts belong in application/editor modules, not `src/lib`. |

Recommended module direction is editor UI → editor broker → provider/MCP adapters → existing application services. The reusable library should acquire no knowledge of agent docks, session states, view ownership, OpenCode or ADP launch profiles.

## 2. Process ownership and resource bounds

### Selected option: one process per active conversation

An active conversation has a fixed subprocess, project root, provider profile fingerprint and broker credential. Its credential binds all proxied MCP calls to that conversation and policy. One prompt runs at a time; follow-ups are journaled and queued by the broker.

This option costs more memory and startup time than multiplexing conversations through one process. It makes attribution, permission isolation and cancellation easier to establish, especially because MCP calls do not inherently include an ACP session ID and OpenCode can apply injected MCP definitions directory-wide within a process. The default limit of two is a starting product setting, not a benchmark-derived optimum.

Release idle processes after a configurable idle period. Retain the provider session ID and launch fingerprint. Reopening loads the provider's saved history if supported. A process with a pending permission, question or unfinished run is not idle. A second prompt in the same conversation never causes a second process to race that conversation.

### Alternative: shared process per project/profile

This is viable after measurements show process startup or memory is a material issue. It needs a tested way to isolate capabilities and attribute every MCP call to the correct conversation. Shared-process termination also needs a visible impact model for all affected sessions. Do not introduce it only because the upstream protocol permits multiplexing.

The scheduler applies admission limits before process launch. Waiting-on-user processes still occupy memory; count them against the process budget even if the UI reports them separately from model-active work. Show the real queue reason. A later design may suspend an idle conversation only if the adapter can safely restore all pending interaction state.

## 3. Durable state outside source objects and caches

Recommended Linux location:

```text
$XDG_STATE_HOME/dot-local/editor-agent/<workspaceFingerprint>/state.sqlite
```

If `XDG_STATE_HOME` is absent, use the platform's conventional per-user state directory. A configured absolute state root is possible. Keep this value distinct from project `.local` object stores, disposable `.cache` indexes, Git-controlled design files and OpenCode's own transcript database.

`workspaceFingerprint` binds the resolved project root plus resolved storage identities. Do not key solely by a view name, current browser URL, repository remote or basename; two checkouts can have different permissions and source state. If a project moves, require an explicit verified rebinding rather than silently attaching historical sessions to an unrelated directory.

The broker stores sessions, runs, immutable dispatch context, queue positions, provider IDs, capabilities, public event summaries, tool receipts, attention items and replay cursors. OpenCode retains its native transcript; the broker retains enough user-visible history to render/recover its queue, without copying secret material. Browser preferences and unsent drafts can have a local cache; they are not the authority for accepted prompts.

Commit the accepted run record before acknowledging submission. A reconnect uses the durable event sequence, with a snapshot fallback when old events have been compacted. Multi-tab subscribers observe one queue and use stable submission IDs; they do not independently dispatch the same run.

Retention is configurable and visible. Archiving hides a conversation; deleting local history is a distinct operation from deleting an upstream conversation. Durable state deletion does not undo source mutations or external actions.

## 4. Context capture and concurrent editing

Bind each submitted run to project/storage, model, view, selected object IDs and observed revision/checksum. Include a bounded textual representation; attach a view image or richer content only when the runtime supports it and the user selected it. Capture the canonical view reference, not a mutable global variable called current view.

If local editor writes are still pending, finish their durable acknowledgement before capturing the source snapshot. When a queued run starts later, check whether its captured objects and view still exist and whether their source state changed. Under the proposed Latest at start policy, refresh evidence for the same stable target and retain both submitted and dispatch context versions; under Exact snapshot, retain the explicitly historical read. Deleted or semantically changed targets need attention. Silently substituting a new view or selection changes the user's request.

Views are projections of shared objects. Two runs started from different views can write the same objects. An execution limit per view is therefore insufficient. Use existing storage transaction coordination and exact source guards; do not hold a storage lock for the entire model conversation.

For staged diagram edits, reuse `diagram_preview_changes` with preparation enabled, review the exact retained batch, and apply by `changeSetId` plus a stable `requestId`. On conflict, refresh and replan. On a lost response, reconcile the change receipt before any new attempt. A source receipt and a pending diagram projection are separate outcomes. [Existing prepared-change contract](../../agent-interface.md).

A convenience “retry” action may restart a failed prompt with fresh context, but it does not automatically retry an unknown side-effecting tool call. Direct MCP tools outside dot-local may provide neither transactionality nor idempotency; record that limitation in the invocation state.

## 5. Permission and review guarantees

The hardest correctness risk is promising read-only or review-before-apply while the harness can use an alternate write path.

| Mode | Enforced behavior required before offering this label |
| --- | --- |
| Read-only | Broker rejects mutations; provider profile denies built-in edit/write/shell and other alternate write capabilities; client filesystem writes are unavailable; unsafe native MCP paths and mutating subagents are disabled. |
| Propose changes | Allowed reads plus supported preparation tools; apply tools remain unavailable to the agent. User-triggered commit binds exact changeSet/revision/intent. Alternate file/shell/network/native-MCP writes receive the same restriction. |
| Edit with permissions | Broker and harness apply their explicit effective allow/ask/deny policies. Completed changes remain visible even if a later turn fails or is cancelled. |

These are behavior contracts, not prompt instructions. Tool `readOnlyHint` or a model instruction to avoid writes is not enforcement. The editor's writable source facade cannot be reused without a real request-scoped authorization layer or an independently restricted facade.

A restricted OpenCode profile is still not an operating-system sandbox. Arbitrary project plugins or trusted executable code can run outside tool permission checks. If this feature needs a guarantee against hostile runtime/plugin code, isolation is separate work. The initial local feature should describe supported tool restrictions accurately and refuse an allegedly restricted mode when its adapter cannot verify those paths.

In particular, deny all shell access in a restricted mode unless an actual constrained shell service exists. Allowing `curl`, shell scripts or raw filesystem operations while blocking MCP write tools does not provide review-before-apply. Do not leave an unrestricted loopback MCP/editor endpoint reachable through an allowed fetch tool and claim broker policy controls every write.

Current editor startup warns that non-loopback hosting exposes a writable unauthenticated editor. Adding process-launch and direct-tool routes materially increases that authority. Keep agent features opt-in and loopback-only for the first release, with same-origin checks and a launch-scoped browser credential. A supported remote deployment needs an authenticated principal and equivalent authorization before enabling these routes. This is an implementation boundary, not a request for additional user approval during this design task. [Editor startup](../../../src/editor-cli.ts).

## 6. External MCP ownership and avoiding duplicates

Use the broker as the single owner of an approved external MCP connection. Both the human tool panel and the agent's proxy invoke it, with separate caller identities and audit attribution. Apply limits and schema validation at this boundary. Keep configured server ID and account in every tool identity; two servers may expose the same tool name.

Connection pooling is conditional. Pool only when server transport/state, identity, client roots and effective policy allow it. Separate connections are correct for account boundaries or servers whose session state depends on different roots. For stdio servers, pooled ownership also avoids launching one copy per agent session.

The OpenCode startup adapter must suppress inherited native connections that the broker now owns and replace the existing `dot-local` definition in the child process's effective configuration. It must not rewrite `.opencode/opencode.json` on disk or change a user's independent terminal sessions. Configuration precedence differs by major version; proving the effective configuration is a release gate.

An ACP same-name MCP override alone may occur after native startup, so it is insufficient evidence that a second process was never launched. If the adapter cannot prevent duplicates or inspect effective policy, show the limitation and use a constrained compatibility mode with unavailable features disabled. Do not claim the editor gateway mediates direct native server access.

Direct human invocation is a first-class activity item with captured arguments, target server/account, originating view and status. Its persisted tool-invocation record can exist without an ACP conversation or prompt run. Permission decisions use the direct-tool policy, which must be explicit; they do not silently inherit or bypass a different conversation's permission grants. Generic tools get JSON Schema forms plus raw JSON fallback. Unsupported schemas remain visible with a clear invocation limitation.

MCP resource links, images and structured results are data. Render sanitized content and explicit links; never execute returned HTML or an automatically supplied command. Tool results that contain their own instructions do not reconfigure the broker.

## 7. Failure and cancellation review

| Failure | Required design response |
| --- | --- |
| Browser closed | Queue and processes survive in host; opening another browser reconnects. |
| Host stopped | Running work becomes interrupted/unknown as appropriate; queued work stays durable. No claim of daemon continuity beyond host lifetime. |
| ACP child exits | Only its conversation loses execution; other processes continue. |
| Stop requested | Revoke that run's new tool admission, send cancellation, retain committed receipts, show stopping until acknowledged or diagnosed. |
| Agent ignores cancellation | Timeout makes outcome uncertain; terminate its isolated process only with explicit product behavior and visible status. External remote effects may continue. |
| Pending approval after reconnect | Reattach only if request still live; an expired request cannot be approved by a stale UI. |
| View renamed/deleted | Keep immutable original identity/title in history; do not retarget work automatically. |
| Replay events duplicated | Apply event IDs idempotently; render one run and one attention item. |
| Prompt dispatch outcome unknown | Reconcile provider/history and source receipts; no automatic retransmission. |
| Tool catalog changes before execute | Revalidate tool identity/schema/policy; require corrected arguments if incompatible. |

The session queue displays lifecycle and attention separately. A completed answer can still have an unapplied proposed change; an active run can wait for permission. “Completed” is not equivalent to “all proposed changes applied.”

## 8. Review conclusions and implementation gates

The proposed design is viable on the repository's existing composition boundary. The principal advantages are reuse of guarded changes, process-owned background execution, clear view binding, and one catalog for direct and agent-mediated MCP calls.

The costs retained by this recommendation are process startup/memory, durable queue/event machinery, and version-specific startup configuration. The largest unresolved questions are real-binary capability parity, disabling alternate write paths, and preventing duplicate inherited MCP connections before session setup.

Implementation should start with the narrow vertical slice: select a verified executable, launch one session, submit from view A, navigate to view B, observe output from the global queue, stop safely, reconnect the browser, and read a prepared change through the existing API. Then add a second simultaneous session, direct tool runs and ADP import compatibility reporting.

Before describing restricted modes or recovery as supported, run the bounded experiments in [protocol evidence](protocol-evidence.md). Keep roadmap items such as automatic worktrees, remote hosts, checkpointed execution and full ADP flow execution separate from that initial promise.
