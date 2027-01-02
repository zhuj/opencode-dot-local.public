# The object model

**Scope: selected structured-object backend.** These recipes use registered
`work_item`, `memory` or project-intent objects. For PG/PM file owners, use
[file adapters](file-adapters.md) and the corresponding companion skill; do not
copy these schemas or state values into the separate file stores.

## Contents

- [Structured fields](#structured-fields)
- [Relation shapes](#relation-shapes)
- [Per type](#per-type)
- [Traceability and evidence](#traceability-and-evidence)

This reference covers shared object fields and storage rules. For native
project-intent types, use the [Structree route](../SKILL.md#structree-project-intent).
For `memory`, `work_item` and `task_queue`, prefer their [compact intent tools](agent-workflows.md)
for ordinary operations. Their full schemas are advertised by
`objects_definitions({ type: "memory" })` and
`objects_definitions({ type: "work_item" })`. Server-generated bookkeeping in
those intent tools does not change the caller-owned full-object CRUD contract
described here.

Queued tasks use the optional typed `work_item.task` extension and a `task_queue`
whose `relations.project` identifies its project. They share ordinary work-item
storage, lifecycle, claims and criterion-scoped evidence. The `tasks_*` tools
provide generated bookkeeping, hierarchy, typed task gates and stage/DoD
operations; load skill `dot-local:dot-local-tasks` before changing
this contract. A task kind such as `feature` does not make the work item a
project-intent `feature` object. Task guards validate actual queue/target
ownership and transition gates in addition to the generic field schema.

Every registered type shares the same base fields. All of them are required by
the schema, including the ones that are empty.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | lowercase portable filename string when stored | The stable handle, subject to the domain below. Unique within the type, and the target of every relation. An id is never renamed. The file base name is `<id>.md`, subject to filesystem spelling as described below. |
| `name` | string | A short machine-ish name, often the same as the id suffix. |
| `title` | string | The human-readable title. |
| `description` | string | One line. The detail belongs in the body. |
| `createdAt` | string | ISO timestamp. Set by the caller, immutable afterwards. |
| `updatedAt` | string | ISO timestamp. Set by the caller, moves forward on update. |
| `retiredAt` | string or null | Retirement timestamp, or null for an active object. A retired object is still listed and searchable; check this field to exclude it. |
| `tags` | object of string to string | Free-form labels. |
| `metadata` | object | Arbitrary JSON-compatible values, with no reserved keys. |
| `relations` | object | The edges, shaped per type. See below. |

The body is the Markdown content of the object. It is separate from
`description`, and it is what full-text search matches against.

A filesystem that folds case or normalizes names may spell the name differently
while the target still names the same file. The scanner accepts that spelling,
leaves the file unchanged and indexed at its actual path, and reports no issue.
Only a different file holding the target name is a conflict: both files remain
unchanged and the object is excluded with `RENAME_CONFLICT`. Nothing is overwritten.
Use [object operations](object-operations.md#diagnostics) to handle source
conflicts without overwriting recovered content.

Callers may send an id in any case; the framework lowercases it first and checks
the lowercased form against the stored-id domain. The stored id must be non-empty
and not entirely whitespace, equal to its lowercase form, contain neither `/`
nor `\`, be neither `.` nor `..`, and not start with
`.`. It contains no character below code point `0x0020` or equal to `0x007F` and no unpaired
UTF-16 surrogate. It must not be a Windows reserved device name (`con`, `prn`,
`aux`, `nul`, `com1` through `com9`, or `lpt1` through `lpt9`), and its UTF-8
encoding is at most 200 bytes.

An id read from a file is checked as written. A hand-written file whose
frontmatter id is not lowercase is an invalid object reported as a scan issue,
not normalized. The framework normalizes what it writes but reports what a human
wrote rather than rewriting authoritative file content.

## Structured fields

The fields below are optional top-level siblings of `metadata` and `relations`.
Once present, their nested fields are validated and unknown child fields are
rejected. `metadata` remains general-purpose JSON on every object, including
keys that resemble these fields. Keep existing metadata and legacy keys such as
`reviewedHead`, `reviewedAt`, `decisionDate`, and `execution` unchanged unless
explicitly updating their established meaning. Never silently migrate values
out of metadata or infer a top-level field from them.

| Field | Shape | Scope |
| --- | --- | --- |
| `fileBindings` | `{ root: "project", path, role, symbol? }[]` | Types whose live schema advertises the field |
| `evidences` | `{ id, kind, source, description, recordedAt? }[]` | Types whose live schema advertises the field |
| `reviews` | `{ id, reviewedAt, scope, limitations, workingTree, commit? }[]` | Types whose live schema advertises the field |
| `decision` | `{ status, decidedAt?, source? }` | Typed only on ADRs |

An evidence `source` or decision `source` is
`{ root: "project", path: string, locator?: string }`. Paths are project-relative
without absolute prefixes, backslashes, control characters, empty segments, or
`.`/`..` segments. `locator` can name a section, symbol, or line. Historical
citations need not exist today; CRUD never opens them. Do not invent a file path
to represent an unsaved conversation. Quote the relevant conversation outcome
and its known provenance in the body instead, without fabricating an evidence
source. If a real project-local progress/transcript file records it, cite that.

File-binding roles are `implementation`, `test`, or `documentation`. Normal CRUD
validates structure; materialization additionally requires confined existing
regular files. Unlike historical evidence, bindings describe current attachments.
An optional `symbol` is a label, not a resolved symbol guarantee.
Only top-level `fileBindings` produces derived attachments. A legacy
`metadata.fileBindings` value is opaque, even when it looks like a binding list.

Evidence kinds are `source`, `test-result`, `owner-decision`, and `documentation`.
Describe what the citation supports and its limitations. A `test-result` kind
does not itself assert pass, freshness, completeness, or execution authorization.

Review `scope` and `limitations` are string arrays; `workingTree` is `clean`,
`dirty`, or `unknown`. Use `unknown` when not inspected. Omit `commit` unless
known, and do not present a commit as the complete state of a dirty tree.
Review history records scoped observations, not a global verified flag.

Evidence/review IDs match `^[A-Za-z0-9][A-Za-z0-9._-]*$`, retain case, and are
unique within their own array. Preserve IDs and earlier entries when adding
history. `recordedAt`, `reviewedAt`, and `decidedAt` use RFC3339 with timezone and
valid calendar dates. Do not substitute record creation/update time for an
unknown decision or historical execution time.

### Decision statuses

Only ADRs accept `decision`. PRRs have their own `requirements` block; common
field tools do not edit it. Neither is inferred from metadata. For agreement
status, evidence and revision rules use the [Structree route](../SKILL.md#structree-project-intent).

There is no shared implementation/task status enum for intent types. Reuse a
verified project convention such as `tags.status` only with its established
meaning; otherwise describe proposed, implemented, verified, blocked, or canceled
state precisely in the body. Never invent top-level `status` or put those values
in `decision.status`. `retiredAt` is separate from decision status and
does not delete the record; do not retire objects merely because work completed
or a decision changed.

## Relation shapes

Use the selected type's schema. Where declared, `partOf` is one parent ID or
`null`. A required list must be present; omit an optional list only when that
matches the intended operation. Check minimum lengths. Use the named subfields
of a relation group, not a bare list in place of the group.

Portable syntax and lowercasing of an ID do not establish target existence.
Confirm the type, actual source and scope of each target. Additional workflow
guards still apply, including task queue/project membership and same-project
task targets. Traversal can reveal link defects only within its coverage.

## Per type

### Structree project intent

For the object questions, shared and specific fields, cardinality and exact
relation targets, when available:
Load skill `dot-local:dot-local-structree`, then read `references/fields.md` from its returned base.
Without it, inspect the live native schema and do not guess missing semantics.

### `task_queue`

Project-owned queue for queued tasks.

| Relation | Shape | Target |
| --- | --- | --- |
| `project` | string | `project` (required owner, immutable) |

Status is `active` or `archived`; archiving requires complete task-source
coverage and no open member tasks. Tasks are canonical `work_item` records
carrying the optional `task` extension. For the full contract:
Load skill `dot-local:dot-local-tasks`, then read `references/task-workflows.md` from its returned base.

## Traceability and evidence

Use `objects_trace` for [curated project-intent purpose and test paths](owner-index.md#reference-directory).
For source direction and coverage distinctions, when available:
Load skill `dot-local:dot-local-structree`, then read `references/relations.md` from its returned base.
A coverage link records intended traceability. Only applicable execution
evidence can establish that a behavior passed.
