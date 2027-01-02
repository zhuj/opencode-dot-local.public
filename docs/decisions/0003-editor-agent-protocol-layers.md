---
status: proposed
date: "2026-12-02"
decision-makers: []
consulted: ["Assistant architecture specialist", "Assistant UI/design specialist", "Assistant UX specialist"]
informed: []
supersedes: []
superseded-by: []
---

# 0003. Separate agent definitions, editor sessions, and MCP tools

## Decision summary

For the proposed editor agent workspace, use ADP for importable agent
definitions, ACP for live OpenCode conversation transport, and an editor-owned
MCP client/gateway for tool discovery and invocation. Keep the OpenCode binding
and compatibility report separate from the original ADP manifest.

This is a proposed design. It does not assert maintainer acceptance, production
implementation, or native OpenCode ADP conformance.

The V1/V2 runtime scope and confirmation targets below describe the original
proposal. That portion no longer describes the implementation; see the
[current OpenCode version policy](../editor-agent-workspace-protocol.md#trusted-profiles).

## Context and decision drivers

The requested feature names Agent Definition Protocol and also needs streaming
prompts, project skills, direct MCP tools, asynchronous sessions and background
work across editor views. ADP's manifest semantics do not supply all those live
operations. OpenCode exposes an ACP integration; tool-call updates do not by
themselves provide a browser-addressable MCP inventory.

The editor already shares its source runtime and model service with its MCP
composition. Preserve that implementation and its guards. The generic library
must remain independent of provider/editor-agent lifecycle concerns.

Hard constraints are editor-only opt-in ownership, initial OpenCode v1/v2
support, honest protocol claims, direct tool access, and preservation of source
authorization and checksums. Portability, low integration cost, and preserving
the user's existing skills/configuration are evaluation criteria.

## Considered options

| Option | Benefits | Costs and limitations |
| --- | --- | --- |
| ADP import + ACP runtime + MCP gateway | Honors explicit ADP request; uses the runtime's actual interactive interface; direct tool access is independently supported. | Three small adapters/contracts; unsupported ADP semantics need visible diagnostics. |
| OpenCode native HTTP/SDK integration plus separate ADP import | Richer runtime-specific discovery may reduce some feature gaps. | Stronger version coupling; still needs ADP mapping and direct-tool ownership; session behavior is OpenCode-specific. |
| Full ADP execution runtime with OpenCode-specific backend | Broad portability if fully implemented and verified. | Substantially larger scope; no verified native OpenCode adapter; must implement semantics beyond launching a binary. |

An ACP-only integration is a viable reduced scope if the owner clarifies that
ADP was a naming mix-up; it is not silently selected as fulfillment of the
current explicit requirement.

## Proposed outcome

Choose the layered design. Validate the entire ADP manifest against pinned
schemas, then require an explicit compatibility report and OpenCode binding.
Preserve unexecuted metadata without claiming its behavior is implemented.
Unknown fields and unsupported mandatory policy/runtime behavior must not be
silently ignored.

Use negotiated ACP capabilities for sessions and streaming. Version-specific
native OpenCode APIs may supplement skills/configuration discovery behind the
adapter when documented and tested. They do not become mandatory browser
contracts or a new universal protocol.

Use the existing application MCP composition for dot-local tools and an
editor-owned catalog for other configured/admitted servers. Do not equate
MCP discovery, model exposure and execution permission.

## Consequences

The user can change the runtime profile without redesigning queue/UI state.
The browser can execute a tool without spending a model turn. Existing
dot-local source validation and receipts are reused.

The design accepts schema/version maintenance, a configuration-mapping layer,
and explicit unsupported features. ADP schema/prose inconsistencies require
pinning and fixture tests; partial import is not full conformance. Direct MCP
parity requires real configuration discovery, not just ACP notifications.

## Confirmation and review triggers

Confirm with the real v1/v2 binaries, a validated ADP fixture, complete
multi-page MCP inventory, explicit skill selection, and a direct tool call
without a model request. The [compatibility experiments](../proposals/editor-agent-harness/implementation-plan.md)
define the gates.

Revisit when ADP gains a verified OpenCode mapping, ACP supplies the missing
discovery surface, or a supported OpenCode version drops required ACP behavior.
Runtime implementation and maintainer acceptance remain outstanding.

## Links

- [Feature design and requirements](../proposals/editor-agent-harness/design.md)
- [Protocol evidence and pinned sources](../proposals/editor-agent-harness/protocol-evidence.md)
- [Current agent/MCP interface](../agent-interface.md)
- [ADR 0004: session isolation](0004-editor-agent-session-isolation.md)
- [Generic library boundary](../../src/lib/AGENTS.md)
