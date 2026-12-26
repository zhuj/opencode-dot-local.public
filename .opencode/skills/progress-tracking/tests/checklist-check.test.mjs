#!/usr/bin/env node
// Behavioral CLI tests for scripts/checklist-check.mjs. Zero dependencies.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../scripts/checklist-check.mjs", import.meta.url));
const digest = (check, expect, cwd = null) => createHash("sha256")
  .update(JSON.stringify(["unlazy.gate-definition", 1, check, expect, cwd])).digest("hex");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (error) { console.error("FAIL " + name + "\n" + error.stack); process.exitCode = 1; }
}
function run(args) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
  return { status: r.status, out: r.stdout + r.stderr };
}
function record(dir, body, name = "rec.md") {
  const path = join(dir, name);
  writeFileSync(path, body);
  return path;
}
const wrap = (sections) => `---\nid: PG-2026-01-01-0000-x\nstatus: active\n---\n\n# T\n\n${sections}`;

const dir = mkdtempSync(join(tmpdir(), "pg-checklist-"));
try {
  test("clean record passes and counts leaf tasks only, excluding skipped/cancelled from denominator", () => {
    const p = record(dir, wrap(`## 4. Acceptance Criteria\n\n- [x] AC1: importer works — evidence: gate met\n\n## 7. Detailed Checklist\n\n- [•] Parent step — owner: a\n  - [x] Child done\n  - [ ] Child pending\n- [-] Docs sweep — not applicable to CLI\n- [c] Old export — cancelled in scope review\n\n<!-- Status legend: [•] In progress -->\n`));
    const r = run([p]);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /Progress \(leaf tasks\): 1\/2 done/);
    assert.match(r.out, /CHECKLIST OK/);
  });

  test("[!] without a Blockers entry fails", () => {
    const p = record(dir, wrap(`## 7. Detailed Checklist\n\n- [!] Publish package\n\n<!-- Status legend: [!] Blocked -->\n`), "b1.md");
    const r = run([p]);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /blocked-without-blocker/);
  });

  test("[!] with owner/unblocks blocker entry passes", () => {
    const p = record(dir, wrap(`## 7. Detailed Checklist\n\n- [!] Publish package\n\n## 8. Blockers & Risks\n\n- **Publish package** — cause: approval missing; owner: release lead; unblocks when approval recorded.\n\n<!-- Status legend: [!] Blocked -->\n`), "b2.md");
    const r = run([p]);
    assert.equal(r.status, 0, r.out);
  });

  test("extended symbols without legend warn by default and fail with --strict", () => {
    const p = record(dir, wrap(`## 7. Detailed Checklist\n\n- [•] Active step\n`), "l1.md");
    assert.equal(run([p]).status, 0);
    const s = run(["--strict", p]);
    assert.equal(s.status, 1, s.out);
    assert.match(s.out, /legend-missing/);
  });

  test("legend listing an unused symbol warns", () => {
    const p = record(dir, wrap(`## 7. Detailed Checklist\n\n- [•] Active step\n\n<!-- Status legend: [•] In progress [w] Waiting -->\n`), "l2.md");
    const r = run([p]);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /legend-unused-symbol/);
  });

  test("[d] without owner, [w] without ETA/unknown, [>] without target fail", () => {
    const p = record(dir, wrap(`## 7. Detailed Checklist\n\n- [d] Inspect schema\n- [w] Validate staging\n- [>] Add export format\n\n<!-- Status legend: [d] Delegated [w] Waiting [>] Deferred -->\n`), "c1.md");
    const r = run([p]);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /delegated-without-owner/);
    assert.match(r.out, /waiting-without-eta/);
    assert.match(r.out, /deferred-without-target/);
  });

  test("ordinary bullet mixed into Detailed Checklist warns", () => {
    const p = record(dir, wrap(`## 7. Detailed Checklist\n\n- [ ] Real step\n- just a note\n`), "o1.md");
    const r = run([p]);
    assert.match(r.out, /ordinary-bullet-in-checklist/);
  });

  test("fenced checklist examples are ignored", () => {
    const p = record(dir, wrap("## 7. Detailed Checklist\n\n```markdown\n- [!] Example only\n```\n\n- [ ] Real step\n"), "f1.md");
    const r = run([p]);
    assert.equal(r.status, 0, r.out);
    assert.doesNotMatch(r.out, /blocked-without-blocker/);
  });

  const ledger = (evidence) => {
    const check = "node verify.mjs", expect = "verify passed";
    const ev = evidence === "current"
      ? `automatic-evidence=v1; definition-sha256=${digest(check, expect)}; exit=0; EXPECT=matched; output-sha256=${"a".repeat(64)}; output-bytes=17; shell=/bin/sh`
      : "pending";
    const path = join(dir, "GATES.md");
    writeFileSync(path, `# Gates\n\n- [x] G1: importer works\n  CHECK: ${check}\n  EXPECT: ${expect}\n  EVIDENCE: ${ev}\n`);
    return path;
  };

  test("AC [x] referencing a currently met unlazy gate passes with --gate", () => {
    const g = ledger("current");
    const p = record(dir, wrap(`## 4. Acceptance Criteria\n\n- [x] AC1: importer works — gate: GATES.md:G1\n`), "g1.md");
    const r = run(["--gate", g, p]);
    assert.equal(r.status, 0, r.out);
  });

  test("AC [x] referencing a stale unlazy gate fails; open AC with met gate warns", () => {
    const g = ledger("pending");
    const p = record(dir, wrap(`## 4. Acceptance Criteria\n\n- [x] AC1: importer works — gate: GATES.md:G1\n`), "g2.md");
    const r = run(["--gate", g, p]);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /gate-not-met/);
    const g2 = ledger("current");
    const p2 = record(dir, wrap(`## 4. Acceptance Criteria\n\n- [ ] AC1: importer works — gate: GATES.md:G1\n`), "g3.md");
    const r2 = run(["--gate", g2, p2]);
    assert.equal(r2.status, 0, r2.out);
    assert.match(r2.out, /gate-met-but-item-open/);
    assert.equal(run(["--strict", "--gate", g2, p2]).status, 1);
  });

  test("AC [x] referencing an unknown gate fails", () => {
    const g = ledger("current");
    const p = record(dir, wrap(`## 4. Acceptance Criteria\n\n- [x] AC1: importer works — gate: GATES.md:G9\n`), "g4.md");
    const r = run(["--gate", g, p]);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /gate-ref-unknown/);
  });

  test("--json is parseable and inputs are never mutated", () => {
    const g = ledger("current");
    const p = record(dir, wrap(`## 4. Acceptance Criteria\n\n- [x] AC1: importer works — gate: GATES.md:G1\n\n## 7. Detailed Checklist\n\n- [•] Step\n  - [x] Sub done\n`), "j1.md");
    const before = readFileSync(p, "utf8") + readFileSync(g, "utf8");
    const r = run(["--json", "--gate", g, p]);
    assert.equal(r.status, 0, r.out);
    const report = JSON.parse(r.out);
    assert.equal(report.ok, true);
    assert.equal(report.files[0].leaf.done, 1);
    assert.equal(report.files[0].leaf.total, 1);
    assert.equal(readFileSync(p, "utf8") + readFileSync(g, "utf8"), before);
  });

  test("usage errors exit 2", () => {
    assert.equal(run([]).status, 2);
    assert.equal(run(["--nope", "x.md"]).status, 2);
    assert.equal(run([join(dir, "missing.md")]).status, 2);
  });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed`);
