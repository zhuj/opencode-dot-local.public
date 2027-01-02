#!/usr/bin/env node
// Validate checklist notation in PG progress records. Read-only: never writes
// records or gate ledgers, never executes a CHECK, never changes PG lifecycle.
// Zero dependencies. Node 16+.
//
//   node scripts/checklist-check.mjs [--json] [--strict] [--gate LEDGER ...] <record.md ...>
//
// Symbols follow checklist-conventions: one status per item, [x] means done
// AND verified, [!] needs a Blockers entry, [d]/[w]/[>] need owner/ETA/target
// context, and a legend lists only the extended symbols actually used.
// Acceptance Criteria may cite unlazy gates (`gate: GATES.md:G1`); with --gate
// ledgers supplied, [x] is an error unless that gate is currently met.
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";

const HELP = `usage: checklist-check.mjs [--json] [--strict] [--gate LEDGER ...] <record.md ...>

Validate PG checklist notation and optional unlazy gate references.
Read-only: executes no CHECK and writes nothing.
  --gate LEDGER   unlazy ledger for gate: cross-checks (repeatable)
  --strict        warnings fail (exit 1)
  --json          machine-readable report
exit codes: 0 ok, 1 findings, 2 usage or read error`;

const MAX_BYTES = 8 * 1024 * 1024;
const KEY_OF = new Map(Object.entries({
  " ": "pending", x: "done", X: "done", "✓": "done", v: "done",
  "•": "in-progress", "~": "in-progress", "!": "blocked", "-": "skipped",
  "?": "clarification", ">": "deferred", "#": "priority", "+": "added",
  r: "review", d: "delegated", w: "waiting", c: "cancelled",
}));
const EXTENDED = new Set([...KEY_OF.values()].filter((k) => k !== "pending" && k !== "done"));
const ITEM_RE = /^(\s*)- \[([^\]]{1,2})\]\s+(.*)$/;
const HEADING_RE = /^#{1,6}\s+(.*)$/;
const safe = (v, n = 300) => String(v).replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, " ").slice(0, n);

function usage(message) { console.error("checklist-check: " + safe(message)); console.error(HELP); process.exit(2); }
function parseArgs(argv) {
  const o = { json: false, strict: false, gates: [], files: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { o.files.push(...argv.slice(i + 1)); break; }
    if (a === "--json") o.json = true;
    else if (a === "--strict") o.strict = true;
    else if (a === "--help" || a === "-h") { console.log(HELP); process.exit(0); }
    else if (a === "--gate") { const v = argv[++i]; if (!v) usage("--gate needs a ledger path"); o.gates.push(v); }
    else if (a.startsWith("-")) usage("unknown option " + a);
    else o.files.push(a);
  }
  if (!o.files.length) usage("name at least one progress record");
  return o;
}
function readBounded(path) {
  const st = statSync(path);
  if (!st.isFile()) throw new Error("not a regular file: " + path);
  if (st.size > MAX_BYTES) throw new Error("file exceeds 8 MiB: " + path);
  return readFileSync(path, "utf8");
}
function sectionOf(title) {
  const t = title.toLowerCase();
  if (t.includes("acceptance criteria")) return "ac";
  if (t.includes("detailed checklist")) return "checklist";
  if (t.includes("blocker")) return "blockers";
  if (t.includes("legend")) return "legend";
  return "other";
}
const titleOf = (text) => text.replace(/^(AC\d+|G\d+|N\d+):\s*/, "").split(" — ")[0].replace(/\*\*/g, "").trim().toLowerCase();
const gateRefsOf = (text) => {
  const m = text.match(/gates?:\s*([^\s—]+(?:\s*,\s*[^\s—]+)*)/i);
  return m ? m[1].split(",").map((s) => s.trim().replace(/^[`"']|[`"'.;:)]+$/g, "")).filter(Boolean) : [];
};

function parseRecord(text) {
  const items = [], blockers = [], legendSymbols = new Set();
  const findings = [];
  let section = "other", fence = null;
  const lines = text.split(/\r?\n/);
  lines.forEach((line, idx) => {
    const n = idx + 1;
    const fenceMatch = line.match(/^\s*(```+|~~~+)/);
    if (fenceMatch) {
      if (!fence) fence = fenceMatch[1][0];
      else if (fenceMatch[1][0] === fence) fence = null;
      return;
    }
    if (fence) return;
    const heading = line.match(HEADING_RE);
    if (heading) { section = sectionOf(heading[1]); return; }
    if (/legend/i.test(line) || section === "legend") {
      for (const m of line.matchAll(/\[([^\]])\]/g)) { const k = KEY_OF.get(m[1]); if (k) legendSymbols.add(k); }
    }
    if (section === "blockers") {
      const b = line.match(/^\s*-\s+(.*)$/);
      if (b) blockers.push(b[1].replace(/\*\*/g, ""));
      return;
    }
    if (section !== "ac" && section !== "checklist") return;
    const item = line.match(ITEM_RE);
    if (!item) {
      if (/^\s*-\s+\S/.test(line)) findings.push({ line: n, level: "warn", rule: "ordinary-bullet-in-checklist", message: "status items must not mix with ordinary bullets" });
      return;
    }
    const key = KEY_OF.get(item[2]);
    if (item[1].length % 2) findings.push({ line: n, level: "warn", rule: "odd-indent", message: "nest subtasks with two spaces per level" });
    if (!key) { findings.push({ line: n, level: "error", rule: "unknown-symbol", message: "unknown checklist symbol [" + safe(item[2], 10) + "]" }); return; }
    items.push({ section, line: n, indent: item[1].length, key, text: item[3] });
  });
  return { items, blockers, legendSymbols, findings };
}

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
function parseGates(text, label) {
  const gates = new Map(), abandoned = new Set();
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    const ab = line.match(/^ABANDON:\s*(\S+)/);
    if (ab) { abandoned.add(ab[1].replace(/:$/, "")); continue; }
    const g = line.match(/^- \[( |x|X)\] ([\w.-]+):\s*(.*)$/);
    if (g) { cur = { checked: g[1].toLowerCase() === "x", check: null, expect: null, evidence: null, cwd: null }; gates.set(g[2], cur); continue; }
    const a = cur && line.match(/^\s+(CHECK|EXPECT|EVIDENCE|CWD):\s?(.*)$/);
    if (a) cur[a[1].toLowerCase()] = a[2].trim();
  }
  const stem = basename(label).replace(/\.md$/i, "");
  const stateOf = (gate, id) => {
    if (abandoned.has(id)) return "abandoned";
    if (!gate.checked) return "unmet";
    if (gate.check && gate.expect) {
      const d = sha256(JSON.stringify(["unlazy.gate-definition", 1, gate.check, gate.expect, gate.cwd ?? null]));
      const ev = gate.evidence || "";
      const ok = ev.length <= 900 && ev.startsWith(`automatic-evidence=v1; definition-sha256=${d}; exit=0; EXPECT=matched; output-sha256=`);
      return ok ? "met" : "stale-unmet";
    }
    const ev = (gate.evidence || "").trim();
    return ev && !/^pending$/i.test(ev) && !ev.startsWith("automatic-evidence=") && !ev.startsWith("exit=0; shell=") ? "met" : "unmet";
  };
  const byQualified = new Map(), byBare = new Map();
  for (const [id, gate] of gates) {
    byQualified.set(stem + ":" + id, stateOf(gate, id));
    if (byBare.has(id)) byBare.set(id, "ambiguous");
    else byBare.set(id, stateOf(gate, id));
  }
  return { byQualified, byBare };
}
function lookupGate(ref, ledgers) {
  const norm = ref.replace(/\.md:/, ":").split("/").pop();
  for (const l of ledgers) if (l.byQualified.has(norm)) return l.byQualified.get(norm);
  if (!norm.includes(":")) {
    const hits = ledgers.map((l) => l.byBare.get(norm)).filter(Boolean);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) return "ambiguous";
  }
  return undefined;
}

function checkRecord(path, gateLedgers) {
  const { items, blockers, legendSymbols, findings } = parseRecord(readBounded(path));
  const add = (item, level, rule, message) => findings.push({ line: item.line, level, rule, message });
  const usedExtended = new Set(items.map((i) => i.key).filter((k) => EXTENDED.has(k)));
  for (const item of items) {
    const { text, key } = item;
    if (key === "blocked") {
      const t = titleOf(text);
      const hit = blockers.find((b) => t.length >= 4 && (b.toLowerCase().includes(t) || t.includes(titleOf(b.split(" — ")[0]))));
      if (!hit) add(item, "error", "blocked-without-blocker", "[!] needs a matching entry in Blockers");
      else if (!(/owner\s*:/i.test(hit) && /(unblocks|next action|resolution)/i.test(hit)))
        add(item, "warn", "blocker-context-weak", "Blockers entry should name owner: and unblocks when:/next action");
    }
    if (key === "delegated" && !/(owner\s*:|→)/i.test(text)) add(item, "error", "delegated-without-owner", "[d] needs a named owner (owner: … or → name)");
    if (key === "waiting" && !/(waiting on|ETA|unknown)/i.test(text)) add(item, "error", "waiting-without-eta", "[w] needs the dependency and ETA or ETA unknown");
    if (key === "deferred" && !/(target\s*:|unknown)/i.test(text)) add(item, "error", "deferred-without-target", "[>] needs target: cycle/date or explicit unknown");
    if (key === "skipped" && !/ — \S/.test(text)) add(item, "warn", "skipped-without-reason", "[-] needs why it does not apply (— reason)");
    if (item.section === "ac" && key === "done" && !/(gate\s*:|evidence|verified|passed|\.md\b|https?:)/i.test(text))
      add(item, "warn", "ac-done-without-evidence", "AC [x] should cite evidence (gate:, evidence:, or a report)");
    for (const ref of gateRefsOf(text)) {
      if (!gateLedgers.length) { add(item, "warn", "gate-ref-unchecked", "gate " + ref + " cited but no --gate ledger supplied"); continue; }
      const state = lookupGate(ref, gateLedgers);
      if (state === undefined || state === "ambiguous") add(item, "error", "gate-ref-unknown", "gate " + ref + " not found unambiguously in supplied ledgers");
      else if (key === "done" && state !== "met") add(item, "error", "gate-not-met", "gate " + ref + " is " + state + ", not met");
      else if (key !== "done" && state === "met") add(item, "warn", "gate-met-but-item-open", "gate " + ref + " is met but item is not [x]");
    }
  }
  const missingLegend = [...usedExtended].filter((k) => !legendSymbols.has(k));
  if (missingLegend.length) findings.push({ line: 0, level: "warn", rule: "legend-missing", message: "no legend for extended symbol(s): " + missingLegend.join(", ") });
  const unusedLegend = [...legendSymbols].filter((k) => EXTENDED.has(k) && !usedExtended.has(k));
  if (unusedLegend.length) findings.push({ line: 0, level: "warn", rule: "legend-unused-symbol", message: "legend lists unused symbol(s): " + unusedLegend.join(", ") });
  if (!items.some((i) => i.section === "checklist")) findings.push({ line: 0, level: "warn", rule: "no-checklist-items", message: "no Detailed Checklist items found" });

  const tasks = items.filter((i) => i.section === "checklist");
  const leafItems = tasks.filter((item, idx) => !(tasks[idx + 1] && tasks[idx + 1].indent > item.indent));
  const leaf = {};
  for (const i of leafItems) leaf[i.key] = (leaf[i.key] || 0) + 1;
  const applicable = leafItems.length - (leaf.skipped || 0) - (leaf.cancelled || 0);
  leaf.total = applicable;
  leaf.items = leafItems.length;
  const summary = `Progress (leaf tasks): ${leaf.done || 0}/${applicable} done · ${leaf["in-progress"] || 0} in progress · ${leaf.pending || 0} pending · ${leaf.blocked || 0} blocked · ${leaf.waiting || 0} waiting`;
  findings.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
  return { file: path, leaf, summary, findings };
}

const opts = parseArgs(process.argv.slice(2));
let gateLedgers = [];
try {
  gateLedgers = opts.gates.map((g) => parseGates(readBounded(g), g));
} catch (error) { console.error("checklist-check: cannot read gate ledger: " + safe(error.message)); process.exit(2); }
const reports = [];
for (const file of opts.files) {
  try { reports.push(checkRecord(file, gateLedgers)); }
  catch (error) { console.error("checklist-check: cannot read " + safe(file) + ": " + safe(error.message)); process.exit(2); }
}
const errors = reports.reduce((n, r) => n + r.findings.filter((f) => f.level === "error").length, 0);
const warnings = reports.reduce((n, r) => n + r.findings.filter((f) => f.level === "warn").length, 0);
const failed = errors > 0 || (opts.strict && warnings > 0);

if (opts.json) {
  console.log(JSON.stringify({
    ok: !failed, errors, warnings,
    files: reports.map((r) => ({ file: r.file, leaf: r.leaf, summary: r.summary, findings: r.findings })),
  }, null, 2));
} else {
  for (const r of reports) {
    console.log(safe(r.file, 512));
    for (const f of r.findings) console.log(`  ${f.level === "error" ? "ERROR" : "WARN "} line ${f.line} [${f.rule}] ${safe(f.message)}`);
    console.log("  " + r.summary);
  }
  console.log(failed ? `CHECKLIST FINDINGS: ${errors} error(s), ${warnings} warning(s)` : `CHECKLIST OK${warnings ? ` (${warnings} warning(s))` : ""}`);
}
process.exitCode = failed ? 1 : 0;
