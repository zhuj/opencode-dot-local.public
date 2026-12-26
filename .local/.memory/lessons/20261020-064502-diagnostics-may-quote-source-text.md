---
id: "PM-LESSONS-62c7dfeb-f025-467b-a564-c43c08acda6f"
title: "Diagnostics that quote source text can carry its values to a client"
category: "lessons"
status: "active"
created: "2026-10-20T06:45:00.000Z"
updated: "2026-10-20T06:45:00.000Z"
summary: "Diagnostics that quote source text carry its values to a client; the vault codec parses YAML without the pretty error mode, so a parse failure reports a position and a reason only."
scope:
  - "src/lib/vault/codec.ts"
  - "src/lib/filesystem.ts"
  - "src/lib/mcp.ts"
tags:
  - "security"
  - "privacy"
  - "diagnostics"
  - "yaml"
confidence: "verified"
review_after: "2026-11-19"
builds_on: []
supersedes: []
contradicts: []
related_to: []
implements: []
constrains: []
motivated_by: []
validated_by: []
---

# Diagnostics that quote source text can carry its values to a client

## Context

The framework reports invalid source files as issues rather than rewriting them, and those issues travel through the framework's error type to the tool boundary. The baseline was inspected on 2026-10-19 at commit `ed94d404` with Bun 1.4.3 and the YAML library version 2.9.1. This lesson records a defect that was **fixed** on 2026-10-20; the current behavior is described under Resolution.

## Observation

The vault codec parsed frontmatter with the YAML library's pretty error mode left enabled, so a parse error message quoted the offending source region, not only the position. A file whose YAML was invalid because a tab was used as indentation produced a message containing the adjacent source lines, including any value on them.

Those messages reached a client. The vault scan retained them as issue messages, the framework placed them in `SOURCE_CONFLICT.details.issues`, and the MCP tool boundary serialized `FrameworkError.details` unchanged, so the quoted content was returned to the tool client.

A duplicate-key error behaved differently: the library's message quotes only the key lines, so a value on those lines is not echoed. The exposure therefore depended on which kind of YAML error occurred.

## Evidence

- [Second review open question Q-01](../../.progress/2026-10-19-1527-review-2.md), progress ID `PG-20261019-1527-review-2-8c7d601e-9e5c-459c-b417-bdd16997fe01`.
- [Cross-validation record](../../.progress/2026-10-19-2005-cross-validation.md), which identified the pretty-error path the earlier sentinel experiment had not exercised.
- [Probe commands and results](../../.progress/2026-10-19-1527-review-evidence-2.json), record X-07.
- `src/lib/vault/codec.ts:53` (the parse call), `src/lib/filesystem.ts:164` (the issues placed in the error details), `src/lib/mcp.ts:125` (the details serialized unchanged).
- The parent's runtime probe wrote a file with a tab-indented line and a synthetic sentinel value on the adjacent line. The resulting message contained `secret_value: SYNTHETIC-Q01-VALUE-4b91de` verbatim, and the same text appeared in `SOURCE_CONFLICT.details.issues[0].message`.

## Why It Matters

A user may put anything in a Markdown file, including a value they did not intend to share, and the framework's own error path can carry it back out. Whether that is a defect depends on a policy that does not yet exist: deliberate identifier feedback, such as naming an unknown object type back to the caller, is probably intended, whereas quoting a line of a user's file is probably not. The framework currently cannot distinguish the two.

## Recommendation

Decide and write down which data must never appear in a client-visible message and which identifier feedback is intentional. If source excerpts are not intended, disable the YAML library's pretty error mode for the vault codec or project the error down to a position and a reason. If they are intended, document that contract so a host can make an informed choice. Extend the sentinel fixture to assert the intended behavior in both the error details and the MCP tool response.

## Resolution

Fixed on 2026-10-20. The vault codec no longer asks the YAML library for pretty errors, so a parse failure reports the reason and the position without quoting the source. Verified: the message for the same tab-indented file keeps the reason and the line and column, and the sentinel value no longer appears in the error details. The product question of which identifier feedback is intentional remains open, but the accidental leak of file content is closed.

## Anti-patterns

- Do not enable a library's verbose error mode on untrusted input without deciding what it may quote.
- Do not pass an error's message and details through to a remote client without reviewing what those fields can contain.
- Do not infer that a diagnostic is value-free from testing only one error category.

## Applicability and Expiry

Applies to the vault codec's YAML parsing and to any path that forwards source-derived text to a client. The defect it describes was fixed on 2026-10-20, so the lesson is now a regression guard: revalidate after a change to the codec, to the error serialization, or to a decision about redaction. The general lesson is that quoting user content in a diagnostic is a disclosure decision, and it should be made deliberately.

### Claim Provenance

- **Basis:** Direct runtime reproduction with a synthetic sentinel reaching a client-visible error, plus source inspection of the parse call and the error serialization path.
- **Producer:** The cross-validation identified the pretty-error path; the parent reproduced the leak at runtime and verified the fix.
- **Verification state:** Independently reproduced and the fix independently verified.
- **Freshness limits:** The defect was observed on the files at commit `ed94d404` on 2026-10-19 and fixed on 2026-10-20. The broader question of which identifier feedback is intentional remains a product decision.
