---
id: "PM-LESSONS-4eee278f-581c-449f-8b4b-bb3940d70142"
title: "An observed client path can hide a strict server boundary"
category: "lessons"
status: "active"
created: "2026-10-20T18:32:00.000Z"
updated: "2026-10-20T18:32:00.000Z"
summary: "The MCP call path used by an agent client discarded keys the server never saw, so an unknown field appeared accepted and dropped even though the server's own boundary rejects excess properties; observed behavior must be isolated from server behavior before a defect is attributed."
scope:
  - "src/lib/mcp-input.ts"
  - "src/lib/registry.ts"
  - "src/lib/json-repair/name-mapper.ts"
  - "test/mcp.test.ts"
  - "docs/llm-ergonomics-proposal.md"
tags:
  - "mcp"
  - "transport"
  - "attribution"
  - "tooling"
confidence: "verified"
review_after: "2026-11-19"
builds_on: []
supersedes: []
contradicts: []
related_to:
  - "PM-DECISIONS-55b9b372-34e7-4a9e-ab94-ed976c721fea"
implements: []
constrains: []
motivated_by: []
validated_by: []
---

# An observed client path can hide a strict server boundary

## Context

The structree MCP surface was reviewed for language-model ergonomics on 2026-10-20, using
live calls against this repository's own server. One probe sent an object with an extra
top-level field, `extra`, and the create was accepted; reading the object back showed the
field was gone. The first conclusion drawn was that the server's MCP boundary silently
discards unknown fields, which would contradict the registry contract that decoding rejects
them. An independent adversarial review was asked to check that claim, and it did not
survive.

## Observation

The server side is strict in three places, and they agree:

- `src/lib/mcp-input.ts` builds the advertised JSON Schema and the decoder from the same
  Effect codec with `onExcessProperty: "error"`.
- The repair layer refuses unknown fields rather than routing them.
- `test/mcp.test.ts` covers excess properties at both the object and the envelope level, and
  the library's registry decode rejects them as well.

The observed path is not strict. A search call sent as
`objects_search({Query: "checksum", mode: "fulltext", topN: 1})` reached the server without
the `Query` key, and the server's error echoed an `Arguments provided` block that no longer
contained it. A create sent with many top-level fields was echoed as `{}`. The same path
accepts an unknown `extra` and drops it.

So the discarding happens outside the server. A client or bridge between the agent and the
server is removing keys it does not recognize before the request is parsed, which also makes
the server's own case repair and wrapper repair unreachable for those calls.

Two consequences follow. First, an unknown field observed as accepted is not evidence about
the server's boundary. Second, any server-side fix aimed at the observed behavior can be
defeated by the transport, so a transport fix can hide a server fix and the other way round.

## Evidence

- `src/lib/mcp-input.ts` (`onExcessProperty: "error"` in both the schema document and the
  standard-schema decoder).
- `src/lib/json-repair/name-mapper.ts` (unknown fields are refused, not routed).
- `test/mcp.test.ts` (excess property coverage at the object and envelope level).
- `src/lib/registry.ts` (strict decode of the object itself).
- The observed `Query` and `{}` echoes, reproduced by the review lane read-only, with the
  same server, the same configuration and the same vault.
- The original probe and its result, in the session message store.

## Why It Matters

A reviewer, or an agent, that attributes observed behavior to the wrong layer will propose a
change to a layer that is already correct. Here that would have meant relaxing the registry
decode, which is the strict boundary that protects the authoritative files, to match a
lenient client. The resulting change would have weakened a documented contract and fixed
nothing.

## Recommendation

- Isolate the transport before attributing a defect to the server. A raw request trace, or a
  call made with the same payload through a different client, settles it.
- Keep the server strict. The registry and the MCP boundary should reject excess properties,
  and the documented contract that unknown fields are rejected should not be relaxed to match
  an observed client.
- When a review or a proposal says the server accepted something, check the server's own
  tests for the opposite behavior before believing it.
- Treat the absence of a request trace as a limit on the conclusion, not as a detail.

## Anti-patterns

- Do not attribute an observed acceptance to a component whose own tests assert rejection.
- Do not relax a strict boundary to match a lenient client, in either direction.
- Do not propose a server-side fix for a symptom that a transport fix would also produce.
- Do not treat the error echo of a rejected call as the request that was sent.

## Applicability and Expiry

Applies to any agent-driven MCP or HTTP client in this project, and to any review that
concludes "the server accepted X" from a client-observed result. Recheck when the client
bridge changes, when the MCP input boundary changes, or when a request trace becomes
available. The general lesson is that the layer that produced a symptom and the layer that
owns the contract are not always the same layer.

### Claim Provenance

- **Basis:** Direct observation of the accepted unknown field, direct observation of the
  stripped `Query` key, source inspection of the strict boundary, and the existing test
  coverage that asserts the opposite behavior.
- **Producer:** The parent session produced the original claim; an independent review lane on
  a different model family refuted the attribution by reproducing the stripping and reading
  the server's own assertions.
- **Verification state:** The stripping is reproduced; the exact stage that performs it is
  not yet identified, and no raw request trace was available.
- **Freshness limits:** Confirmed on 2026-10-20 against commit `0d1a5d9` plus the untracked
  proposal document. A change to the client bridge, the MCP input boundary or the registry
  decode invalidates this.
