# Editor agent harness: protocol evidence

Status: research for a proposed design; no runtime integration implemented.
Evidence checked: 2026-12-02.
Repository baseline: `zhuj/opencode-dot-local` commit `7bfcf3ace796bf87a728bbc5343876d677bd3322`.

## 1. Protocol responsibilities

The requested **Agent Definition Protocol (ADP)** is retained as an agent-definition import interface. Live interaction with OpenCode uses **Agent Client Protocol (ACP)**. The direct tool browser uses **Model Context Protocol (MCP)**. These are three interfaces with different responsibilities.

| Interface | Responsibility in this proposal | What the editor does not infer from it |
| --- | --- | --- |
| ADP | Import a portable declaration, inspect its contents, and derive an explicitly limited launcher profile. | That OpenCode executes arbitrary ADP flow graphs, memory policies, evaluation suites, or packaging definitions. |
| ACP | Create/load conversations, submit prompts, receive streamed output and tool activity, respond to agent requests, and cancel a turn. | That reporting a tool call exposes a tool discovery or direct invocation API. |
| MCP | Discover and invoke authorized tools directly; expose the same authorized tools to an agent through the editor broker. | That tool annotations confer permission, that every tool supports preview, or that a disconnected call did not execute. |

ADP's own site identifies it as a manifest specification that references other protocols. Its reviewed framework-adapter list does not include OpenCode. ACP's overview defines the client/agent interaction, while its tool-call specification says the agent executes and reports its own calls. MCP explicitly permits interfaces other than automatic model invocation. [ADP overview](https://agent-definition-protocol.org/) · [ADP adapter specification](https://github.com/casabre/agent-definition-protocol/blob/ccb8e5d034e985cbdbc750ce7b8d804cab238a8a/spec/adp-v0.3.0-adapters.md) · [ACP overview](https://agentclientprotocol.com/protocol/v1/overview) · [ACP tool calls](https://agentclientprotocol.com/protocol/v1/tool-calls) · [MCP tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools).

The proposed product wording is **Agent profiles → Import ADP definition** and **Connection → ACP**. It should not describe OpenCode as a native ADP runtime. Import is optional for a user who already has a configured executable, but the import adapter is part of the feature design.

## 2. Versions and confidence

| Subject | Evidence inspected | Confidence and limit |
| --- | --- | --- |
| dot-local | Commit `7bfcf3ace796bf87a728bbc5343876d677bd3322`; paths listed below. | Source inspection; this design does not claim integration tests passed. |
| OpenCode v1 | Branch `v1` at `c618499abc63a8f3006ab640c698e45b1e77ccf8`, release-version commit for v1.19.6 dated 2026-11-17. | Pinned source inspection; installed user binaries remain untested. |
| OpenCode v2 | Current official ACP, skills, configuration, permissions and MCP documentation. `/v2/docs/cli/acp/` redirects to the current ACP page. | Documentation evidence, not a pinned executable test. |
| ACP | Official v1 specification; site labels v2 Preview. | Target v1 initially and negotiate advertised features. OpenCode major version and ACP protocol version are separate. |
| ADP | Commit `ccb8e5d034e985cbdbc750ce7b8d804cab238a8a`; v0.3.0 master specification and schema family. | Pin this source for the initial compatibility experiment; do not claim a conformance class based on successful JSON validation alone. |
| MCP | Official dated `2026-07-28` specification, plus the SDK versions already pinned by dot-local. | Keep modern/legacy compatibility explicit; exercise both with the actual pinned SDK. |

The ADP homepage describes v0.3.0 as stable, while the pinned master specification and adapter specification label themselves Draft. This is a source inconsistency, not a decision for this project to resolve by silently choosing the more favorable label. [ADP master specification](https://github.com/casabre/agent-definition-protocol/blob/ccb8e5d034e985cbdbc750ce7b8d804cab238a8a/spec/adp-v0.3.0.md).

Executable names are user configuration. A binary called `opencode` may be either major version; `opencode2` is not a protocol or a sufficient version test. Record the resolved executable, its reported version, and the ACP `initialize` response. A maintained upstream issue illustrates a real v1/v2 configuration mismatch when an editor launches a different binary from the one the user installed. [Upstream issue](https://github.com/anomalyco/opencode/issues/54133).

## 3. OpenCode capability matrix

The v1 column is derived from the pinned `ACPService` implementation. The v2 column summarizes the current official reference. Every optional feature still requires a successful runtime capability check.

| Capability | OpenCode v1 evidence | OpenCode v2 documentation | Editor behavior |
| --- | --- | --- | --- |
| ACP version | 1 | 1 | Negotiate; do not send v2 Preview messages. |
| Load conversation | Advertised | Advertised | Retain provider session ID and working directory. |
| List / fork / resume / close | Advertised | Advertised | Show actions only when advertised. |
| Delete session | Not advertised in inspected initializer | Advertised | Local archive remains available independently. |
| Additional directories | Not advertised in inspected initializer | Advertised | No implicit expansion of project scope. |
| Embedded context / images | Advertised | Advertised | Bound prompt attachments by supported content types. |
| MCP HTTP | Advertised | Advertised | Preferred broker connection when verified. |
| MCP legacy SSE | Advertised | Not advertised | Do not assume parity. |
| Skills in command list | Merged into command snapshot | Included in command updates | Use runtime-advertised commands; enrich with local skill metadata separately. |
| Config options / modes | Implemented | Documented | Use returned IDs and values rather than hardcoded models. |

Sources: [v1 ACP service](https://github.com/anomalyco/opencode/blob/c618499abc63a8f3006ab640c698e45b1e77ccf8/packages/opencode/src/acp/service.ts), particularly `initialize`, `loadDirectorySnapshot`, and `registerMcpServers`; [current OpenCode ACP reference](https://opencode.ai/docs/cli/acp/).

Current OpenCode documentation also states that one conversation accepts one prompt at a time; supplied MCP definitions affect the working directory for the process lifetime, can replace configured names, and do not support MCP-over-ACP. These constraints motivate one ACP process per active editor conversation and a separate direct-MCP broker. This is a design choice, despite OpenCode being able to serve multiple conversations in one process. [OpenCode ACP reference](https://opencode.ai/docs/cli/acp/).

The inspected v1 CLI starts an internal HTTP server with `Server.listen(opts)`. Therefore “ACP uses stdio” does not establish that the agent creates no TCP listener. The launcher experiment must inspect actual listeners and enforce loopback/random-port settings supported by that executable. [v1 ACP CLI](https://github.com/anomalyco/opencode/blob/c618499abc63a8f3006ab640c698e45b1e77ccf8/packages/opencode/src/cli/cmd/acp.ts).

## 4. Turn lifecycle and recovery

ACP v1 uses a long-running prompt request with update notifications and a final stop reason. Cancellation requests interruption; the UI continues to process notifications until termination. Optional session listing is capability-gated. [Prompt turn](https://agentclientprotocol.com/protocol/v1/prompt-turn) · [Session list](https://agentclientprotocol.com/protocol/v1/session-list) · [Session setup](https://agentclientprotocol.com/protocol/v1/session-setup).

The editor therefore owns its durable queue and distinguishes:

| Situation | Proposed state and action |
| --- | --- |
| Prompt accepted by editor but not dispatched | `queued`; safe to reorder or cancel locally. |
| Prompt dispatched, provider response pending | `running`; later prompts for that conversation remain queued. |
| Permission or question pending | `waiting_permission` or `waiting_input`; retain exact request identity. |
| Cancellation sent | `stopping`; do not promise rollback. |
| Terminal stop/error observed | Preserve the outcome and any committed tool receipts. |
| Browser disconnect, host still alive | Host keeps running; browser reconnects to its own event journal. |
| Host or agent lost during an in-flight turn | `interrupted` or `outcome_unknown`; reconcile, never blindly resubmit. |
| Historical conversation loaded | Restore history; do not equate history loading with restarting its former operation. |

There is no general execution pause/resume guarantee in this proposal. “Resume conversation” means opening or continuing saved conversation state, not checkpointing an arbitrary tool mid-call. Hiding the dock or changing views is strictly a UI action and does not send ACP close/cancel.

The editor's event sequence/cursor is its own replay contract. It must not pretend ACP provides an exactly-once prompt-dispatch key or a resumable stream cursor. After a crash between dispatch and acknowledgement, correlate known provider messages and dot-local receipts where available; otherwise require an explicit new attempt with a visible unknown-outcome explanation.

## 5. Project skills

OpenCode v2 discovers project and user skill directories, merges configured sources, derives IDs from paths, and loads skill bodies on demand. A skill directory supplies the base for its referenced files; supporting file contents are not automatically included. [Skills](https://opencode.ai/docs/skills/).

Proposed UI behavior:

- Start the harness with the canonical project root and show the actual effective working directory.
- Display a skill catalog with ID, display name, description, source, permission state, and content fingerprint.
- Use ACP command updates for invokable runtime entries. Do not equate a slash-command listing with a complete, permission-aware filesystem catalog.
- Inspect the selected skill body on demand; keep its reference files relative to the owning skill. “Use skill” adds the appropriate runtime command/reference to the prompt, rather than executing every script in that directory.
- When the editor scans local skills for richer descriptions, label the source and resolve collisions using a version-specific resolver. If it cannot establish the runtime's effective winner, report that uncertainty.
- Keep full skill content out of every prompt. Attach selected instructions and bounded view context when needed.

ADP's `skills` objects describe declared capabilities and modes; they are not a definition of OpenCode's `SKILL.md` filesystem resolution. An importer should not convert them into executable project skills without a separate explicit mapping. [Pinned ADP schema](https://github.com/casabre/agent-definition-protocol/blob/ccb8e5d034e985cbdbc750ce7b8d804cab238a8a/schemas/adp.schema.json).

## 6. Direct MCP access

MCP supports `tools/list`, `tools/call`, pagination, and list-change notifications. The newer dated transport specification differs materially from earlier connection-handshake semantics. dot-local already pins the split SDK packages and uses `createMcpHandler` with legacy stateless compatibility. [MCP tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) · [MCP transports](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports) · [package.json](../../../package.json) · [HTTP adapter](../../../src/app/mcp-http.ts).

For this feature, “all MCP tools” means every tool currently exposed by each configured, connected, authorized server. The catalog can show configured-but-unavailable servers and their failure reasons. It does not grant tools hidden by server permissions, reinterpret unavailable tools as available, or include arbitrary built-in OpenCode tools that are not MCP tools.

The proposed broker owns external stdio/HTTP connections, namespaced tool identities, schemas, credentials, rate limits, and invocation records. The browser requests an invocation by catalog identity; it never receives MCP secrets or starts a process. A server-owned proxy gives the agent access to the same approved catalog. This avoids connecting once in the editor and again in every harness process when the startup adapter can demonstrably suppress/reroute inherited definitions.

The repository currently configures a native `dot-local` stdio server in `.opencode/opencode.json`. The adapter must deliberately replace that process's definition with the editor-owned endpoint, retaining original user configuration on disk. Because native connections may initialize before ACP session setup, preventing duplicate startup is an explicit experiment, not a consequence of merely providing a same-name session override. [Project OpenCode config](../../../.opencode/opencode.json) · [OpenCode MCP configuration](https://opencode.ai/docs/mcp-servers/).

For OAuth servers, credential ownership belongs to the broker; merely forwarding an OpenCode session's HTTP headers is not a general OAuth-sharing solution. Each connection pool key includes identity/account and effective policy. Stateful servers or servers that depend on MCP client roots may need separate connections even when URLs match.

## 7. ADP import adapter: exact supported boundary

Import produces an immutable source snapshot, a resolved editor profile, and a field-by-field compatibility report. It does not rewrite the source manifest or execute it during import. Runtime selection remains separate from manifest validation.

| ADP field | Initial proposed treatment |
| --- | --- |
| `adp_version`, `id`, `name`, `description` | Validate and retain as profile provenance and display metadata. |
| `runtime.execution[]` with `backend: binary` | Select one explicitly; resolve its `path` and `args` into a trusted local launcher. Verify version and ACP initialization before enabling it. |
| Other runtime backends | Preserve and show unsupported in this adapter; no automatic installation, build, container launch, or download. |
| `runtime.models[]` | Offer a mapping to runtime-advertised models; reject unavailable required mappings. Do not copy raw credentials into a profile. |
| `tools.mcp_servers[]` | Derive server candidates with ID, endpoint/transport and secret references. Validate actual transport support and identities before connection. |
| `skills` | Retain declaration metadata; do not pretend these resolve project `SKILL.md` instructions. |
| `workspace` | Show requested scope and map only to existing authorized roots. Never expand roots merely because a manifest names them. |
| Flow, loops, memory, sandbox, evaluation, deployment, guardrails, observability | Preserve and identify as not executed by the profile importer unless a specific later implementation supports them. |
| `extends`, `import`, `overrides` | Phase-one importer reports composition unsupported; do not implement approximate merges. A later pinned composition resolver must resolve locally, detect cycles, bound expansion and validate the resolved result. |

If unsupported fields declare mandatory execution or policy behavior, the definition cannot be presented as an equivalent executable agent. The import action may still save it for inspection. A user can explicitly choose **Create launcher profile only**, with the omitted semantics visible; that result is labeled a launcher profile, not an ADP runner.

### Schema pitfalls verified during this design

The pinned root schema requires `adp_version`, `id`, `runtime`, `flow`, and `evaluation`, forbids unrecognized root fields, and has no root `extensions` field. The adapter prose recommends preserving unmapped fields in `manifest.extensions`, which conflicts with that schema. Keep the original file and compatibility report separately instead of introducing invalid root `extensions` or `x-dot-local` fields.

The conformance prose permits empty flow/evaluation for Minimal, but the pinned schemas require populated flow/evaluation structures. The upstream minimal example uses populated structures. A local validation experiment confirmed three schema errors for the empty-object variant and one for a root `extensions` variant. [Conformance specification](https://github.com/casabre/agent-definition-protocol/blob/ccb8e5d034e985cbdbc750ce7b8d804cab238a8a/spec/conformance.md) · [Minimal example](https://github.com/casabre/agent-definition-protocol/blob/ccb8e5d034e985cbdbc750ce7b8d804cab238a8a/examples/minimal/acme-minimal.yaml) · [Flow schema](https://github.com/casabre/agent-definition-protocol/blob/ccb8e5d034e985cbdbc750ce7b8d804cab238a8a/schemas/flow.schema.json) · [Evaluation schema](https://github.com/casabre/agent-definition-protocol/blob/ccb8e5d034e985cbdbc750ce7b8d804cab238a8a/schemas/evaluation.schema.json).

This runtime fragment is valid when embedded in an otherwise valid document. It is not a complete manifest, and `/opt/opencode/bin/opencode` is an illustrative installation path that must be resolved on the user's host:

```yaml
runtime:
  execution:
    - id: opencode
      backend: binary
      path: /opt/opencode/bin/opencode
      args: [acp]
```

The fragment uses the schema's actual `binary`/`path` fields. `runtime.transport: acp`, `backend: opencode`, or an arbitrary root launch command would not establish ADP validity. [Runtime schema](https://github.com/casabre/agent-definition-protocol/blob/ccb8e5d034e985cbdbc750ce7b8d804cab238a8a/schemas/runtime.schema.json).

Validation performed for this proposal: Python `jsonschema` Draft 2020-12 with an offline `referencing.Registry` containing the four pinned core schemas successfully validated a minimal fixture derived from the upstream example with the binary runtime above. This proves structural validity of that fixture only. It does not prove executable availability, ACP compatibility, full ADP semantics, or a functioning importer.

Implementation validation should pin schema hashes, resolve schema references offline, reject duplicate YAML keys, and bound aliases/document size. Validate the original and the resolved document separately. Test positive official fixtures, invalid fields, unsupported but valid features, credential references, root confinement, unknown versions and composition cycles. Keep structural validity, semantic compatibility, permission compatibility and successful launcher probing as distinct results.

## 8. Bounded experiments before implementation claims

| Experiment | Evidence to collect | Decision enabled |
| --- | --- | --- |
| Real v1 and v2 launch | Exact versions, ACP handshake, listeners, auth behavior, command/mode inventory. | Supported-binary matrix and launch arguments. |
| One process per session | Two simultaneous sessions with separate broker leases; cancel one; inspect the other's behavior. | Session isolation and scheduler defaults. |
| Inherited config replacement | Start with the repository's existing `dot-local` definition and an external MCP; count actual processes/connections. | Whether proxy mode can promise no duplicate initialization. |
| Restricted mode | Attempt built-in file edits, shell, direct network writes, native MCP mutations, subagent writes and client filesystem callbacks. | Whether the UI can honestly label a mode read-only or review-before-apply. |
| Recovery | Kill browser, then harness, then host at separate lifecycle points; reload a conversation and reconcile receipts. | Exact reconnect/interrupted/unknown-outcome states. |
| Direct MCP | Paginated catalog, schema change, authentication expiry, tool timeout and cancellation under modern/legacy protocols. | Direct-tool availability and failure behavior. |
| ADP importer | Pinned official fixtures and the invalid examples above, with field-by-field compatibility reports. | Supported import subset; no broad conformance claim. |

These are implementation gates, not tests reported as already passing.
