---
status: proposed
date: "2026-12-02"
decision-makers: []
consulted: ["Assistant architecture specialist", "Assistant UI/design specialist", "Assistant UX specialist"]
informed: []
supersedes: []
superseded-by: []
---

# 0004. Isolate active editor conversations in bounded ACP processes

## Decision summary

Use one owned ACP subprocess per active editor conversation, initially limited
to two active processes/prompts. Give each process a stable session-scoped MCP
gateway credential and project/profile configuration. Keep prompt follow-ups
ordered in the editor's durable queue.

This is a proposed isolation choice, not a claim that operating-system
sandboxing or runtime enforcement has already been implemented.

Implementation refinement: the current host owns a process only for an active
turn, closes it afterward, and loads the same native conversation for a later
turn when supported. Each generation receives a revocable run-scoped gateway.
[ADR 0005](0005-editor-prompt-context-and-diagram-attachments.md) defines the
prompt-owned view/selection and independent diagram captures; session origin
does not pin subsequent prompts to that view.

## Context and drivers

Users submit work in view A and continue in B. Each conversation must retain
its origin, permissions, requests for input, and tool attribution. An agent
can host multiple sessions, but current OpenCode MCP injection is documented
as directory-scoped for the process lifetime. MCP calls do not automatically
carry the ACP session identity needed for editor attribution.

Hard constraints are correct per-session scope, independently observable and
cancellable work, one active turn per conversation, and bounded resource use.
Startup latency, memory, avoiding duplicate MCP initialization, and native
session persistence are trade-offs.

## Considered options

| Option | Strengths | Drawbacks |
| --- | --- | --- |
| One ACP process per active conversation | Stable tool identity/scope; independent process cancellation; simple crash attribution. | More startup/memory; inherited native MCPs must be suppressed or rerouted; idle unload requires verified native history loading. |
| One ACP process per workspace/profile for many sessions | Lower startup/resource overhead; native multi-session support. | Shared directory MCP configuration; ambiguous session attribution; cancelling an unresponsive process affects other sessions. |
| One runtime process per prompt | Strong turn-level lifetime boundary and simpler eviction. | Frequent startup, history reload and provider initialization; harder continuation/permission behavior. |

## Proposed outcome

Choose per-conversation processes with a default cap of two. Queued work has
no process until scheduled. Idle processes may be released/replaced after
their in-flight and child work is reconciled. A waiting question/permission or
stopping turn still occupies its lane. No assumed pause capability frees it.

Keep stable editor session/run IDs separate from native session IDs and process
generations. Each generation's MCP credential is revoked at termination.
Pending requests from an old generation expire. Shared underlying external
MCP connections are permitted only where authentication/state semantics allow,
and the gateway still enforces per-invocation scope.

The design does not hold a source lock for a whole conversation. Source
publication uses existing short transactions/checksum guards, so concurrent
reasoning remains possible while stale writes fail explicitly.

## Consequences and mitigations

One stuck runtime does not force the editor to kill unrelated sessions.
Per-session attribution is testable without relying on prompt text or mutable
global “current view” state. The browser remains a subscriber; leaving a view
does not end its process.

Memory and startup overhead are accepted for the initial two-process target.
Measure actual supported binaries before increasing the default. Adapter
startup must prove it prevents/reroutes inherited native MCP duplication;
overriding a same-name server only at session creation is not sufficient
evidence that it never started earlier.

Process isolation is not a security sandbox. Review/read-only guarantees require
verified restrictions across native shell/file/network/MCP/subagent routes.
If these are unavailable, label actual direct-runtime behavior and disable the
unsupported guarantee.

Durable admission/replay is an editor responsibility. ACP does not establish
exactly-once dispatch, so a crash after a possible send requires reconciliation
or an explicit unknown outcome rather than automatically retrying the prompt.

## Confirmation and review triggers

Test concurrent A/B sessions with different credentials and scopes; interleave
tools, questions and cancellation; crash one process; switch views; reconnect
the browser; and verify all events and mutations retain the correct identity.
Measure memory/startup and demonstrate no unintended second dot-local server.

Revisit this choice if OpenCode/ACP provides verified per-session MCP scope and
identity, or measured resource cost makes a bounded shared-process design more
appropriate. The required guarantees do not change with that optimization.

## Links

- [ADR 0003: protocol layers](0003-editor-agent-protocol-layers.md)
- [Feature architecture](../proposals/editor-agent-harness/design.md#7-runtime-architecture-and-repository-seams)
- [Queue and lifecycle contracts](../proposals/editor-agent-harness/contracts.md)
- [Architecture specialist review](../proposals/editor-agent-harness/architecture-review.md)
- [Compatibility experiments](../proposals/editor-agent-harness/implementation-plan.md)
