# Native Structree fields

Use the deciding question to choose the record. Body suggestions are authoring guidance, not additional schema requirements.

### Shared persisted fields

| Field | What to put there |
| --- | --- |
| `id` | Required stable filename stem, unique within the type. Use a nonblank portable lowercase ID, at most 200 UTF-8 bytes: no slash, backslash, leading dot, ASCII control/DEL, unpaired surrogate or reserved device name. Native writes lowercase the ID and IDs in typed `relations`. |
| `name`, `title`, `description` | Required strings. Use a short durable name, a readable title, and a one-sentence scope or purpose. Details belong in the separate Markdown body. |
| `createdAt`, `updatedAt` | Required creation and last-edit timestamps, encoded as date-time strings. Preserve the original creation time on edits; neither is an agreement or execution date. |
| `retiredAt` | Required timestamp or `null` (active). Retirement does not itself hide a record from normal listing or search. |
| `archivedAt`, `deletedAt` | Optional timestamps or `null`; nonnull hides the source from normal reads. Leave absent on create; guarded writes manage these through lifecycle operations, not direct edits. |
| `tags`, `metadata` | Required maps, `{}` if unused. Tags take string values; metadata holds JSON-compatible supplemental values. Neither substitutes for typed fields. |

### Optional shared fields

These are top-level fields, not metadata keys. Omission is distinct from `null`; only fields described as nullable accept it. A question mark marks an optional member.

- **`fileBindings`**: List of `{ root: "project", path, role, symbol? }`. Cite files using role `implementation`, `test`, or `documentation`. Give optional string `symbol` for a class, function or test case. A binding is not a result.
- **`evidences`**: List of `{ id, kind, source, description, recordedAt? }`. Use kind `source`, `test-result`, `owner-decision`, or `documentation`. State what it establishes in string `description` and when recorded in optional `recordedAt`. A citation alone does not establish test execution, success or freshness.
- **`reviews`**: List of `{ id, reviewedAt, scope, limitations, workingTree, commit? }`. Give the review timestamp, lists of strings recording what was checked and what was not, tree state `clean`, `dirty`, or `unknown`, and optional commit string if known. Evidence and review IDs preserve case and must be unique in their respective list. Start with an ASCII alphanumeric; the remaining characters may also include dots, underscores and hyphens.
- **`knowledgeGraph`**: Supplemental authored context, not a substitute for typed relations. Optional members: `observations` (up to 2,000 strings of at most 4,000 characters each); `relations` (up to 1,000 entries `{ target: { type, id, instance? }, relationType }`); `entity` (authored alias identity `{ name, entityType, instance }`). Target IDs must be lowercase portable IDs. Type, instance and entity type strings are nonblank and up to 100 characters; relation type and entity name are nonblank and up to 200. The prefixes `native:` for relation types and `dot-local:` for entity names are reserved.
- **`flex`**: List of model-scoped extension cards `{ type, schemaVersion?, card, updatedAt? }`. Use a registered card type and its JSON-object payload, not an untyped duplicate of intent. Shape limits: 64 cards, 262,144 UTF-8 bytes serialized; `type` is 1–128 characters without surrounding whitespace and cannot be `__proto__`, `prototype` or `constructor`. `schemaVersion` is a positive safe integer (omission means 1); `updatedAt` is an optional timestamp.

A **`source`** citation is `{ root: "project", path, locator? }`: use a project-relative path and optional string locator such as heading, symbol or line. Citation and binding paths have slash-separated segments, with no empty, dot or parent segments, leading drive prefix, backslash or control characters. CRUD does not dereference or authenticate these paths; historical citations need not exist. Typed timestamps, including `recordedAt`, `reviewedAt`, `acceptedAt`, `decidedAt`, `runAt` and card `updatedAt`, require a valid RFC3339 calendar date with explicit timezone.

### Create inputs and relation notation

- The Markdown `body` is separate from the object and optional on create (empty by default). Response envelope fields such as `checksum` and storage `path` are not object attributes. Per-type `<type>_create` takes the complete object, including timestamps and required nullable keys. For mounted native sources, `structree_create` assigns `createdAt` and `updatedAt` and defaults omitted `retiredAt` to `null`. Still supply other required content and relation keys. Check the active tool declaration.
- All types require `relations`. Table paths are relative to that block and point **from the holder to the target ID**. **1**: required nonnull ID. **0..1**: required key with one ID or `null`. **0..***: required list, `[]` if none. **optional 0..***: omittable list. Dotted paths describe nested blocks. No implicit defaults for relation keys.
- Use `partOf` for a parent, `dependsOn` for a prerequisite, and commitments for the intent justifying the holder. Do not copy inverses onto target records. A valid shape does not prove targets exist, belong to the project, or are free of cycles. Resolve targets and review findings separately; avoid placeholder IDs. A schema-valid empty list does not mean traceability is complete.

## Choose the record family

- [Projects, goals, requirements, features, scenarios and criteria](fields-requirements.md)
- [Experiments and runs](fields-experiments.md)
- [Decisions, contracts, interfaces and entities](fields-architecture.md)
- [Unit, scenario and acceptance test definitions](fields-tests.md)

### Source of truth

Inventory and relation descriptors: `src/subsystems/structree/registry.ts`. Field shape and validation: `src/subsystems/structree/schemas/`. The older subsystem inventory omits experiments, runs and project view links; use the current declarations. Shared fields: `src/lib/base-schema.ts`, `src/subsystems/base/object-schema.ts`, `src/object-fields/schemas.ts`, `src/knowledge-graph-schema.ts`, `src/subsystems/base/flex-schema.ts`. Create contracts: `src/lib/mcp.ts` and `src/app/diagram-source.ts`. ADR field removal: `src/subsystems/structree/mcp.ts`.
