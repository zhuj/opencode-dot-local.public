# Project Memory Templates

Use these templates when dot-local MCP is unavailable or when a category
needs a richer hand-written entry. Keep scalar frontmatter values on one line;
write every non-empty list as a block sequence with one item per line. Empty
lists may remain compact.

For manual writes, follow the single-lock protocol in
[concurrency](concurrency.md). Don't hold a manual lock while invoking MCP
mutators. Templates describe valid content, not a prerequisite for discovery:
malformed files remain inspectable and are labeled invalid until repaired.

## Metadata Contract

```yaml
---
id: "PM-LESSONS-4f71e9e5-32e8-4a60-a312-fc5949a278d2"
title: "Build cache key includes generated schema"
category: "lessons"
status: "active"
created: "2026-08-01T15:01:22.000Z"
updated: "2026-08-01T15:01:22.000Z"
summary: "Changing the schema requires invalidating the generated-code cache."
scope:
  - "src/schema/**"
  - "scripts/generate.ts"
tags:
  - "build"
  - "cache"
  - "schema"
confidence: "high"
review_after: "2027-08-01"
builds_on: []
supersedes: []
contradicts: []
related_to: []
implements: []
constrains: []
motivated_by: []
validated_by: []
---
```

### Required authoring fields

These are the skill’s authoring conventions, not a claim that the file parser
checks every field or enforces category-path agreement for existing files.

| Field | Meaning |
|---|---|
| `id` | Stable project-wide identifier. Never reuse an ID. |
| `title` | Precise human-readable title. |
| `category` | Exactly one primary category directory name. |
| `status` | `draft`, `active`, `superseded`, or `obsolete`. |
| `created` | ISO-8601 timestamp of first creation. |
| `updated` | ISO-8601 timestamp of latest meaningful change. |
| `summary` | One sentence sufficient for an index entry. |
| `scope` | Project-relative paths, components, environments, or `"**"`. |
| `tags` | Small retrieval vocabulary; prefer established project terms. |
| `confidence` | `low`, `medium`, `high`, or `verified`. |

### Recommended fields

| Field | Meaning |
|---|---|
| `review_after` | Date after which freshness must be verified. Empty only when aging is irrelevant. |
| relationship arrays | Typed links to entry IDs. Keep empty arrays rather than inventing links. |

New tool-generated IDs are `PM-<CATEGORY>-<UUID>`, generated once and stable across
moves. Preserve legacy IDs and relationship targets. The ID above is illustrative;
generate a fresh unique ID for each new entry rather than copying it. Human
templates may use unique illustrative IDs, but a filename or leaf-derived ID
isn't guaranteed unique. Exact path reads can inspect missing or duplicate IDs;
ID lookup rejects ambiguous duplicates; the file adapter has no traversal tool.

### Status semantics

- `draft`: useful working memory but not yet confirmed or accepted.
- `active`: current guidance or verified history.
- `superseded`: replaced by another entry; retain links and reason.
- `obsolete`: no longer applicable, invalid, or intentionally retired.

Validation is separate from lifecycle. `valid` primarily checks the parsed
frontmatter and recognized category and ID; noted or ambiguous documents can
still have `valid: true`. Only valid active non-note unambiguous records are
eligible for current guidance. Missing folder indexes do not invalidate source
content.

For a decision that is proposed or rejected, keep lifecycle `status` separate
from the body’s decision outcome. For example, an accepted historical decision
is usually `active`; a rejected proposal may also be `active` as a valid record
of what was rejected.

### Confidence semantics

- `low`: early report, weak evidence, or incomplete reproduction.
- `medium`: plausible and supported, but not independently verified.
- `high`: directly observed or accepted with good evidence.
- `verified`: reproduced, tested, or checked against an authoritative source.

Confidence does not replace status. An active rule may have verified authority;
an active lesson may be high-confidence but still narrowly scoped.

## Optional Body-Level Claim Provenance

Use this optional body section only when a material claim needs more provenance
than its surrounding category template already supplies. Keep it in the body.
Do not add nested OKF frontmatter, new metadata fields, or parser/schema
requirements. See [evidence and provenance](evidence.md) for selection and
freshness rules.

```markdown
### Claim: {concise material claim}

- **Evidence:** {exact paths, commands, tests, artifacts, or authorities}
- **Basis:** {observation, measurement, specification, interpretation, or inference}
- **Scope:** {applicable components, paths, versions, environments, and exclusions}
- **Producer:** {person, agent, tool, or process}
- **Verification state:** {state, verifier, and check when applicable}
- **Freshness limits:** {baseline and invalidation trigger}
```

This is not a replacement for required frontmatter, typed relationships, or
category-specific evidence sections. Omit it for trivial claims and when the
same facts are already explicit nearby.

---

## Root Index Template

Use the [copy-ready root index](../assets/memory-template/index.md). The root maps categories and task routes and holds recent changes. Keep permanent navigation outside the recent-change block. Refresh updates the root's marked recent-change block; repair missing indexes and marker pairs before refreshing.

## Category Index Template

Each folder index routes its immediate entries and may include authored child-folder links and an authored relationship map. Keep permanent navigation and diagrams outside the generated block. Refresh fills the block in an existing index; preserve exactly one ordered entries marker pair, even in an empty seed. Use a topical purpose for a topic index. Missing indexes do not hide entry files.

````markdown
# {Category Title}

> {One-sentence purpose.}

**Put here:** {concise inclusion rule}

**Do not put here:** {concise exclusion rule}

This index routes immediate entries and child folders. Only valid active
entries are current guidance; invalid entries remain visible for inspection.

## Relationship Map

_Optional authored diagram; keep it consistent with entry metadata._

## Entries and Child Folders

<!-- project-memory:entries:start -->
_No entries yet._
<!-- project-memory:entries:end -->

## Grooming Notes

- Review trigger: {category-specific trigger}.
- Preserve superseded and obsolete entries in the generated list.
- Add manual notes only when they improve routing or explain a migration.
````

## Choose a body template

- [Lesson, approach and rule templates](templates-practice.md)
- [Architecture, decision, interface and domain templates](templates-design.md)
- [Environment, operations, testing, security and investigation templates](templates-delivery.md)

## Supersession Note

When marking an entry superseded or obsolete, add this near the top of the body:

```markdown
> **Lifecycle note:** Superseded on YYYY-MM-DD by
> [`PM-CATEGORY-ID`](../category/replacement.md) because {specific reason}.
```

Update `status`, `updated`, relationship fields, and an explicit return link in
the retired entry. Use the current file lifecycle workflow and verify the
retained source, routing and cache separately. These
are writer obligations; adding `supersedes` doesn't automatically change the
target's status or create an inverse edge. See [relationships](relationships.md).
