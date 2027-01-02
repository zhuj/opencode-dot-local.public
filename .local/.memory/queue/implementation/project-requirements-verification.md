# Project Requirements Record verification

Verified on **2026-11-09**, using Bun **1.4.3** on Linux x64, against the
feature working tree based on merged commit
`edb6f12888df183ee8e92a591f1c473aae80aa5f`.

This report accompanies the [PRR proposal](project-requirements-proposal.md)
and [implemented contract](../project-requirements.md). It records observed
results, including the remaining baseline failures; it is not a claim that
every repository test passed in one final run.

## Feature and integration results

| Check | Observed result |
| --- | --- |
| New PRR domain tests | 14 passed: shape, acceptance provenance, old-record compatibility, wire schema, source persistence, project ownership and graph impact |
| New PRR workflow tests | 5 passed: discovery promotion/replay, acceptance protection, apply-time revalidation, planning/traceability/context, downstream impact and bounded review queues |
| New PRR MCP tests | 2 passed: actual MCP transport, required header preservation, conditional acceptance through input repair, rejected writes retaining source bytes and stale-checksum rejection |
| Common-fields/PRR MCP follow-up | 48 passed across `object-fields-contract.test.ts` and `prr-mcp.test.ts` after adding PRR-specific fixture fields |
| Model/export/CLI follow-up | 18 passed across `relations-declarations.test.ts`, `export-surface.test.ts` and `cli.test.ts` after updating additive expectations |
| `bun run typecheck` | Passed on the final code/test tree |
| `bun run biome:check` | Passed; 417 files checked, no fixes needed in the final run |
| `bun run build` | Passed for CLI/recovery bundles and browser model/types |
| `bun run smoke` | Passed against source CLI; 135 tools; CRUD/search, materialization, lexical excerpts, relaxed arguments, EOF shutdown and crashed-lock recovery |
| `OBJECT_MCP_CLI=dist/cli.js bun run smoke` | Passed against built CLI with the same 135-tool surface |
| Skill validation | Bundled skill-creator validator passed for Structree and writing-plans |
| Skill walkthrough | A separate agent used only the skill/references to handle overlapping accepted/proposed PRRs, a deferred cloud-sync idea, historical test evidence and an implementation handoff; it retained approved scope and the evidence limits |
| Documentation specimen | The guide's proposed PRR frontmatter decoded successfully through the actual `prr` registry schema |
| Relative links and diff whitespace | All 163 relative links checked at that stage resolved; `git diff --check` passed |

No production change was needed after the complete test sweep. Follow-up edits
corrected shared fixtures and the expected additive model/export/CLI surfaces.
Existing library/model export expectations were preserved. The example seed now
covers all fifteen registered types, including one proposed PRR.

## Complete test sweep and baseline comparison

`bun test --timeout 60000` exercised **1,276 tests across 154 files** in about
400 seconds. Its initial result was **1,262 passed, 4 skipped, 10 failed**.
Six failures were stale fixture/golden expectations for the added type; those
were corrected and all tests in their affected files passed on the follow-up
runs above. The four remaining failures reproduced on the unchanged merged
base in an isolated worktree using the same dependencies and runtime.

| Existing failing test | Observed cause on the merged base |
| --- | --- |
| `cache-recovery-sources-safety.test.ts`: nonregular Markdown Unix socket | Fixture could not listen on its temporary Unix-socket path |
| `doctor-boundaries.test.ts`: Markdown socket paths | Fixture could not listen on its temporary Unix-socket path |
| `cache-recovery-inspect.test.ts`: wrong ownership/schema headers | `new Database(file, { create: false })` raised `SQLITE_MISUSE` before the intended assertion |
| `cache-recovery-controller.test.ts`: residual WAL | The directory contained the expected files but `readdir` returned them in the opposite order from the assertion |

The baseline comparison command covered those four files and reported
**23 passed, 4 failed**. Their source was not changed by this feature. The four
skipped tests remain skipped; no passing execution is claimed for them.

## Independent review fixes

Review identified and corrected two bounded-report issues before the complete
sweep:

- Place PRR agreement sections explicitly after intent references in context
  priority, retaining core work context under a small byte budget.
- Preserve the captured impact's incomplete/truncated state in later review
  queues, exposing `capturedImpact` and `CAPTURED_IMPACT_INCOMPLETE` instead of
  implying that a wider queue scan recomputed earlier graph coverage.

Both fixes have focused regression coverage. Impact reports nominate evidence
for review; they do not rewrite historical results or infer semantic invalidity.

## Compatibility and licensing

Existing source records remain valid without the new optional PRR relations.
The registry grows from fourteen to fifteen types, adding five generic PRR MCP
tools. The new schema fingerprint requires ordinary regeneration of derived
materialized snapshots where those are used. No automatic source migration or
immutable accepted-baseline service was introduced.

`LICENSE` contains the MIT License with the notice
`Copyright (c) 2026 opencode-structree contributors`. `package.json` and the root
package entry in `package-lock.json` declare `MIT`. No dependency versions or
`bun.lock` entries changed. External reference material retains its own terms.
