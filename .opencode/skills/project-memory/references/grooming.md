# Grooming Project Memory

Grooming preserves signal, history, and trust. It is not a periodic rewrite for
style. Every change should improve retrieval, correctness, or category
boundaries while retaining the chronological record.

## When to Groom

Run a focused or full grooming pass when:

- the user explicitly asks to groom, review, generalize, merge, prune, clean, or
  verify project memory,
- a category exceeds roughly 20 active entries,
- a new entry overlaps two or more existing entries,
- an active recommendation conflicts with current code, configuration, tests,
  or an authoritative document,
- one topic is scattered across several category files,
- review dates are overdue,
- an investigation is resolved or stale,
- an accepted decision was reversed,
- a workaround was fixed upstream,
- links, indexes, or Mermaid edges are broken,
- agents repeatedly route the same kind of content to different categories.

A category-specific pass is preferable when the problem is local. A full pass
is appropriate after major architecture changes, repository migrations, or a
large accumulation of stale entries.

---

## Lifecycle States

### Draft

Use when content is useful but not yet sufficiently verified, accepted, or
complete. Drafts must not be treated as binding guidance.

A draft should have:

- a clear owner or resolution path,
- a short `review_after` date,
- explicit uncertainty,
- no normative wording unless it is clearly a proposal.

### Active

Use when the entry is current and can guide work. Active does not mean eternal;
it means verified or accepted for the stated scope.

This assumes valid metadata and placement. Invalid entries remain inspectable
and visibly labeled invalid, even if their raw status says `active`. Missing
indexes alone don't invalidate content. An active investigation records current
uncertainty, not an established conclusion.

### Superseded

Use when another entry replaces the recommendation, decision, contract, or
current-state description. Preserve the old entry, reason, date, and typed link
to the replacement.

### Obsolete

Use when the entry no longer applies and has no direct replacement: a removed
component, fixed upstream workaround, abandoned investigation, or invalidated
claim. Preserve the reason and evidence.

Never delete an entry merely because it is stale. Deletion is appropriate only
for accidental duplicate files with no unique history, secrets that must be
removed, or content that never belonged in memory. Record the cleanup in the
index or version control when safe.

---

## Suggested Review Cadence

These are defaults, not rigid calendars. Review sooner when the underlying
source changes.

| Category | Default review horizon | Review immediately when… |
|---|---:|---|
| Lessons | 12 months | recommendation is contradicted or underlying behavior changes |
| Approaches | 6 months | repeated failure, new supported workflow, or dependencies change |
| Rules | 6 months | authority changes, enforcement disappears, or exceptions proliferate |
| Architecture | 3 months | components, ownership, persistence, or data flow changes |
| Decisions | 12 months | consequences change or a replacement choice is proposed |
| Interfaces | 3 months | schema, protocol, compatibility, consumer, or version changes |
| Domain | 6 months | product meaning, lifecycle, or source of truth changes |
| Environment | 2 months | runtime, SDK, OS, browser, database, or toolchain version changes |
| Operations | 3 months | runbook is used, fails, or deployment topology changes |
| Testing | 3 months | commands, fixtures, test topology, or known gaps change |
| Security | 2 months | trust boundary, threat, control, exception, or dependency changes |
| Investigations | 30 days | evidence arrives, exit date passes, or work is no longer relevant |

A review date is a prompt to verify, not an automatic declaration that the
entry is false.

---

## Full Grooming Procedure

### 1. Inventory

Read:

1. `.local/.memory/index.md` if present,
2. every existing folder `index.md`, including nested topics and retired entries,
3. regular entry files and authorized project/home file links, including invalid and missing-index files,
4. drafts and investigations that are overdue,
5. replacement targets for superseded entries.

Run structural checks first so broken links and missing files do not distort the
review:

Inventory is files-first: missing indexes must not exclude files. Under explicit
read-only/no-init instructions, inspect existing files without creating layout.
If repairs are permitted, apply the global-lock protocol in
[concurrency](concurrency.md) for every manual write. Release a manual lock before
calling MCP mutators. `memory_files_refresh` regenerates marked blocks in
existing indexes; add missing indexes or repair markers explicitly and check
source routing and cache receipts separately. `memory_files_doctor` reports
source/metadata/routing diagnostics. Run refresh only with write permission.
Use block YAML sequences as the authoring convention; do not assume the runtime
enforces every formatting rule. These are tool calls, not shell commands:

```json
{ "name": "memory_files_doctor", "arguments": {} }
{ "name": "memory_files_refresh", "arguments": {} }
{ "name": "memory_files_list", "arguments": { "limit": 100, "offset": 0 } }
```

Record a temporary grooming worksheet outside durable memory if the pass is
large. Do not add a permanent “grooming task” entry.

### 2. Verify Against Sources of Truth

For each active claim with meaningful impact:

- inspect the linked code/config/test/specification,
- verify exact paths, symbols, commands, versions, and owners,
- distinguish implementation drift from stale memory,
- update confidence and review date only after verification,
- open an investigation when evidence is contradictory or incomplete.

Do not “refresh” dates without checking the substance.

### 3. Detect Duplicates and Overlap

Group entries by:

- same primary question,
- overlapping scope/path/component,
- shared tags and nearly identical recommendation,
- repeated lessons with the same root cause,
- rules whose obligations are equivalent,
- architecture/interface files that describe the same boundary.

Choose one of four actions:

- **Merge:** same question and same scope.
- **Generalize:** several narrow observations support a reusable pattern.
- **Split:** one file owns multiple independent questions.
- **Cross-link:** distinct questions are merely related.

Do not merge solely because entries mention the same component.

### 4. Generalize and Promote

#### Lessons to Approach

When three or more lessons share a cause or successful method:

1. create or update one `approaches` entry,
2. cite each lesson as evidence,
3. define applicability and counterexamples,
4. leave narrow lessons active if they retain unique gotchas,
5. supersede only lessons whose actionable content is fully represented.

#### Lessons or Approaches to Rule

Promote only when the project explicitly wants an obligation:

1. identify authority,
2. state exact scope and strength,
3. add enforcement or verification,
4. link the motivating lessons/decision,
5. avoid turning a convenient preference into a mandatory rule by accident.

#### Investigation to Durable Knowledge

On resolution:

1. record the verified outcome in the correct category,
2. record a decision if alternatives were chosen among,
3. update current-state categories affected by the result,
4. link the investigation to all promoted entries,
5. mark it superseded or obsolete with a concise resolution.

#### Decision to Current State

An accepted decision is not sufficient by itself. Ensure the current consequence
appears in architecture, rules, interfaces, environment, operations, testing,
or security as appropriate.

### 5. Merge Safely

When two entries truly own the same topic:

1. select the file with the clearest stable identity or most complete evidence,
2. preserve unique context, evidence, exceptions, and links,
3. keep `created` from the surviving entry and update `updated`,
4. add source IDs to relationships or a migration note,
5. mark the other entry superseded with the reason,
6. refresh the owning folder indexes and relationship maps,
7. never create a redirect loop.

Do not physically delete the superseded file unless it was an accidental empty
duplicate and version history already preserves it.

### 6. Split Overloaded Entries

Split when a file has:

- more than one independently reviewable rule,
- several unrelated architecture boundaries,
- a mix of current truth and historical lesson,
- both an approach and an exact runbook,
- an investigation that resolved into several distinct outcomes.

After splitting:

- give each entry one primary question,
- preserve shared evidence via links,
- update the original entry to a short supersession map when historical value
  remains,
- repair indexes and inbound relationships.

### 7. Supersede or Mark Obsolete

A lifecycle note must answer:

- when the entry stopped being current,
- what replaced it, if anything,
- why it changed,
- whether any narrow scope still applies.

Common reasons:

- fixed in dependency/runtime version,
- component removed or renamed,
- decision reversed,
- interface version retired,
- rule authority withdrawn,
- investigation resolved or abandoned,
- recommendation invalidated by evidence.

### 8. Re-index and Re-diagram

After content changes:

- route each entry in its immediate parent index, not duplicate it in a
  recursive category list,
- route child folders at each level, including permanent root topic navigation,
- preserve draft, superseded, obsolete, and invalid source documents; generated
  rows include only structurally valid titled documents, not every source,
- update root recent changes without relying on that bounded list for topic routing,
- repair relative links,
- remove Mermaid edges to missing IDs,
- encode meaningful edges with the eight fields in [relationships](relationships.md);
  "superseded by" and "derived from" are conceptual prose labels, not new fields,
- avoid graphs so dense that they no longer aid scanning.

The relationship metadata is authoritative; diagrams are a fast visual map.
Lifecycle edits, explicit inverse navigation, and avoiding cycles are human
obligations, not automatic file-adapter enforcement. Preserve stable IDs on moves,
including legacy IDs. Exact path reads can inspect missing or duplicate IDs;
ID lookup rejects duplicates. If creation retained a file after index failure,
read the saved file before taking further action, resolve the specific issue,
release any manual lock, refresh if authorized, and diagnose. Do not call
`memory_files_create` again for the saved claim.

### 9. Check Category Balance

A large category may indicate misrouting:

- many procedural `lessons` may need `approaches`,
- many normative `approaches` may need `rules`,
- detailed protocol fields in `architecture` may need `interfaces`,
- unresolved claims in current-state files may need `investigations`,
- exact commands in `approaches` may need `operations`,
- tool versions mixed into lessons may need `environment`.

Do not split categories mechanically. Use the primary-question test.

### 10. Report the Pass

Provide a compact report containing:

- entries verified,
- entries merged or split,
- lessons generalized,
- investigations resolved,
- entries superseded or marked obsolete and why,
- unresolved contradictions or overdue reviews,
- structural errors repaired,
- any category still needing deeper review.

Do not claim a full verification if only indexes or metadata were checked.

---

## Focused Grooming Recipes

### Category Exceeds 20 Active Entries

1. Sort by scope and tags.
2. Identify same-question clusters.
3. Generalize recurring lessons.
4. Split broad catch-all files.
5. Supersede stale entries.
6. Keep the index summary terse enough to scan.

The goal is not an arbitrary count below 20; the goal is a navigable category.

### A Recommendation Is Now Wrong

1. Verify the new behavior.
2. Identify all entries depending on the old recommendation.
3. Create/update the replacement current-state entry.
4. Supersede the old entry with date and reason.
5. Update runbooks/tests/rules that encoded the old behavior.
6. Add a lesson if the drift itself is surprising and reusable.

### A Workaround Was Fixed Upstream

1. Verify the exact version containing the fix.
2. Update `environment` support/version constraints.
3. Mark the workaround approach/rule/lesson obsolete: “fixed in vX”.
4. Remove enforcement only after supported environments have upgraded.
5. Update tests and operations that still assume the workaround.

### Two Active Entries Contradict

1. Do not pick the newest automatically.
2. Compare scope, authority, evidence, and source freshness.
3. Open an investigation if resolution is not immediate.
4. Mark the conflict in both indexes or entries so agents see it.
5. Resolve through evidence or a decision.
6. Supersede the losing guidance; update current-state entries.

### Investigation Is Stale

1. Check whether the blocked decision still matters.
2. If resolved elsewhere, link the outcome and close it.
3. If no longer relevant, mark obsolete with reason.
4. If still important, narrow the question, assign new exit criteria, and set a
   short review date.
5. Do not keep indefinite “research someday” entries active.

---

## Grooming Anti-patterns

- Deleting history to make the index look clean.
- Updating `review_after` without checking evidence.
- Merging entries merely because they share tags.
- Converting every repeated preference into a rule.
- Rewriting accepted decisions to match current hindsight.
- Leaving a resolved investigation active.
- Copying canonical source documentation into a generalized memory file.
- Producing an enormous Mermaid graph that is slower to read than the index.
- Treating “most recently edited” as “most authoritative”.
- Marking a lesson obsolete before the replacement preserves its narrow
  applicability or evidence.
