---
id: "PM-TESTING-ad830116-aac1-40e4-9409-511ff1157af1"
title: "Distinguish TMPDIR-sensitive fixtures from standalone packaging failures"
category: "testing"
status: "active"
created: "2026-11-17T08:39:08.381Z"
updated: "2026-11-22T13:48:00Z"
summary: "Use a test-only HOME and canonical temporary paths when testing project/home confinement. A failure that reproduces on main is not necessarily environmental: independently test the bundled repair planner with no checkout dependencies and the coverage fixture with its own config."
scope:
  - "bun test"
  - "TMPDIR"
  - ".tmp symlink"
  - "symlink confinement tests"
  - "bundled CLI resolution"
  - "src/__tests__/source-repair-cli.test.ts"
tags:
  - "testing"
  - "environment"
  - "bun"
  - "symlink"
  - "baseline"
confidence: "verified"
review_after: "2027-02-17"
builds_on: []
supersedes: []
contradicts: []
related_to: []
implements: []
constrains: []
motivated_by: []
validated_by: []
---

# Distinguish TMPDIR-sensitive fixtures from standalone packaging failures

**Current guidance, 2026-11-22:** A temporary directory may live under the real user's home, or be reached through a symlink. Tests that require an outside-home path use a dedicated per-test home; tests comparing physical paths use a canonical temporary root. Do not change production confinement to satisfy a fixture. Keep standalone repair planning independent of the watcher module, and distinguish a coverage fixture from a project-wide coverage policy. The 31 failures are not a current blanket exemption.

Evidence: `test/helpers/isolated-home.ts`, `src/lib/storage-initialization.ts`, `src/__tests__/source-repair-cli.test.ts`, `src/__tests__/coverage-gate.test.ts` in the uncommitted post-`5c282bb` tree; `.tmp/dot-local-fixture-suite.7jblti` recorded 1,754 pass / 2 skip / 0 fail. See [November 22 review](../../.progress/2026-11-22-1342-review.md) for the audited baseline and limits. This updates interpretation, not the historical test outcomes.

## Historical evidence and limits (2026-11-17; interpretation superseded above)

- 2026-11-17, `d694d6f` (branch `feat/tasks-subsystem`): `TMPDIR="$PWD/.tmp/current" bun test --timeout 60000` → 1664 pass, 2 skip, 31 fail; all 31 attributed to symlink/home-confinement expectations of this host or to the bundled-CLI package-resolution failure below.
- A detached `main` worktree (`32f75a9`, worktree since removed) reproduced 30/31 failures by name under the same fixture layout. The remaining one, `bundled planning entry runs from an isolated directory without optional dependencies` (`src/__tests__/source-repair-cli.test.ts`), fails on this branch **and** on `main` when `TMPDIR` points outside the repository: the test's bundled `repair-cli.js` is byte-identical between main and this branch (`cmp` clean) but cannot resolve external `chokidar` from a fixture directory whose upward path has no `node_modules`.
- The repository's `.tmp` is a symlink to `/home/projector/.tmp/opencode/opencode-dot-local_git__8a96051d`; tests whose fixtures live there cannot resolve `node_modules` by walking up. Any bundle-resolution test that expects success outside the repo root or a worktree-root `node_modules` will fail for the same reason.
- Symlink/home-confinement failures (`allowed-symlinks`, `storage-source-boundary-sync`, `file-services`, `source-discovery`, `adapter`, `records`, `lifecycle`, `workflow-traceability`, `workflow-verification`, `storage-symlinks`, `allowed-symlinks.test`, `coverage-gate`, `application-config`, `framework`, `mcp-startup-directory`, `source-repair-cli`, `storage-symlink-runtime`) reproduce on `main` and are not regressions.
- Source task/record: `.local/.progress/2026-11-17-0645-tasks-subsystem-review.md` (Progress Log, "Checks and lanes"). Do not treat a failing full suite on this host as evidence of a branch defect; compare against a `main` worktree under the same `TMPDIR` before attributing blame. Limitations: this snapshot covers 2026-11-17 only; re-check after environment or `.tmp` layout changes.
