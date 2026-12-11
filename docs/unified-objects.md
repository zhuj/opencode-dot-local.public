# Working with canonical objects across subsystems

SAFe, ArchiMate, tasks, and the other installed vocabularies share a canonical
object interface. Structree exposes each object's owning schema, fields, and
relations. Subsystem tools retain their domain behavior. The editor composes
those same sources into views; changing presentation does not create a second
definition of the object.

The implementation decision is recorded in
[ADR 0002](decisions/0002-unified-subsystem-objects.md). The existing
[domain object contract](domain-objects.md) describes envelope validation,
view identity, and presentation modes in more detail.

## Sources and aliases

In a new managed project, the relevant paths are:

| Source owner | Canonical source | Structree access |
| --- | --- | --- |
| Native SAFe | `.local/.safe/<registered-directory>/` | `.local/.structree/<registered-directory>` symlink |
| Tasks | `.local/.tasks/work-items/`, `.local/.tasks/task-queues/` | `.local/.structree/work-items`, `.local/.structree/task-queues` symlinks |
| ArchiMate | `.local/.archimate/nodes/`, `edges/` | `.local/.structree/.domains/archimate/nodes`, `edges` symlinks |
| SAFe graph vocabulary | `.local/.safe/nodes/`, `edges/` | `.local/.structree/.domains/safe/nodes`, `edges` symlinks |
| Generic relations | `.local/.relations/edges/` | `.local/.structree/.domains/relations/edges` symlink |
| Attributes of source-derived relations | `.local/.relations/annotations/` | `.local/.structree/.domains/relations/annotations` symlink |
| Annotation nodes | `.local/.annotations/nodes/` | `.local/.structree/.domains/annotations/nodes` symlink |
| File project memory | `.local/.memory/` | Isolated file backend; typed references only |
| File progress tracking | `.local/.progress/` | Isolated file backend; typed references only |

Other domain vocabularies use the same `.domains/<owner>/<collection>` pattern.
These aliases contain no second record body. Native Markdown and canonical
YAML/JSON keep their existing encodings and schemas. Historical native memory
objects in the private `.memory/.objects` namespace are distinct from the file
project-memory adapter; file discovery excludes that namespace.

New managed layouts use `.subsystem-layout-v2`. Existing v1 work items stay in
`.progress/.objects/work-items`, with their original IDs and checksums. An
existing flat or custom native vault remains at its configured location.
Opening a project does not silently move or merge its sources. Invalid alias
targets, incomplete layout claims, duplicate identities, and conflicting source
files stop the affected operation with a diagnostic.

Managed native directories use `sync.confineSourceDirectories`. After an
authorized top-level Structree symlink resolves to its owner, descendant reads,
writes, renames, deletion, and staged publication remain confined to that
physical source directory. A nested symlink cannot turn an edit to a task into
an edit to a memory record or another subsystem. The reusable library accepts
this generic policy without importing application-specific type names.

## Common tools and subsystem tools

The common tools are lazy: listing the MCP catalog does not open object storage.
An object call uses the existing source service and its workflow, checksum,
transaction, and recovery rules. Use `storageId` when multiple source scopes are
mounted; the common service refuses to choose an ambiguous scope.

| Tool | Purpose |
| --- | --- |
| `structree_types` | Discover native and domain source types, subsystem owners, and node/edge/view kinds |
| `structree_schema` | Read the owner's strict JSON Schema plus `x-structree.slots` |
| `structree_get`, `structree_list` | Read canonical sources without saved-view membership |
| `structree_create` | Create a schema-valid source in its owning subsystem |
| `structree_patch` | Apply an explicit field patch using the current source checksum |
| `structree_delete` | Perform guarded canonical deletion or native tombstoning |
| `structree_link` | Create a generic relation between source objects or existing relations |
| `structree_relations` | Inspect incoming/outgoing generic, domain, and native named-slot relations |
| `objects_resolve_reference` | Resolve one typed reference through its existing source reader |

`objects_get` and `objects_list` also accept qualified `node:` and `edge:` types.
The native `objects_definitions` catalog remains the reusable registry contract;
use `structree_types` and `structree_schema` for the composed catalog.

ArchiMate has `archimate_types`, `archimate_schema`, `archimate_get`,
`archimate_list`, `archimate_create`, `archimate_patch`, and
`archimate_relations`. They call the same service with an enforced architecture
scope. `safe_schema`/`safe_relations` and `tasks_schema`/`tasks_relations` expose
the common schema and cross-subsystem links alongside the existing SAFe and task
workflow tools. The `tasks` owner filter includes native `work_item` and
`task_queue` while retaining their historical notation identities.

Native task creation, readiness, completion, queue membership, and SAFe
observation restrictions remain governed by the subsystem. A common source
patch does not bypass those restrictions. The full tool catalog includes
subsystem adapters; the compact core catalog includes the common Structree tools.
The strict-read-only host retains its existing source-only native and file
readers and does not initialize the writable diagram/domain runtime. Qualified
domain reads on that profile report an unavailable backend.

### Schema-derived slots

`x-structree.slots` lists schema paths, their value schemas, required status, and
relation targets where declared. Examples include a native `relations.parent`
field and a domain edge's `sourceId` and `targetId`. Declared ports are exposed
through `x-studio.slots`. Arbitrary keys in metadata remain opaque authored
attributes; they are not invented schema slots.

For example:

```json
{"type":"node:archimate4:applicationComponent"}
```

passed to `structree_schema` or `archimate_schema` describes the same source
contract. The canonical payload's `type` is
`archimate4:applicationComponent`; the `node:` prefix distinguishes its source
API namespace from an edge type.

### Field-preserving edits

The patch operation validates the final object against the complete owner
schema. It does not replace a whole source with a projection containing only the
fields understood by the caller.

| Patch input | Result |
| --- | --- |
| Omitted field or Markdown body | Preserve the current source value |
| Nonempty object/map | Recursively merge explicitly supplied entries |
| Explicit empty map `{}` | Clear that selected map |
| Array | Replace the supplied array |
| Domain ports array | Patch by stable port ID; omitted ports survive |
| Empty ports array `[]` | Clear ports explicitly |
| Explicit `null` | Validate it as a value against the owning schema |
| Unknown schema field, invalid value, `undefined`, identity change, stale checksum | Reject without writing |

Thus a subsystem edit to `metadata.architecture.owner` preserves
`metadata.structree`, tags, flex cards, and unrelated architecture fields. A
Structree edit to a label preserves subsystem properties and endpoints.

```json
{
  "type":"node:archimate4:applicationComponent",
  "id":"payments",
  "expectedChecksum":"<current 64-character source checksum>",
  "patch":{"metadata":{"architecture":{"owner":"platform"}}}
}
```

The source HTTP API accepts the equivalent `PATCH` body containing `patch`,
`expectedChecksum`, and optionally `body`. Existing source update calls also
preserve omitted semantic fields. Explicit whole-field low-level diagram
operations remain replacements so deliberate attribute edits and undo restore
exact values. The editor's attribute helper preserves omitted arguments; its
clear controls send explicit clears. Native map clears become `{}` and card
clears become `[]` before source validation.

## Generic relations and relations as objects

The generic edge vocabulary uses canonical relation sources:

| Relation | Intended use |
| --- | --- |
| `universal:relates` | General association |
| `universal:depends-on` | Informational prerequisite |
| `universal:custom` | Named association with a required `verb` |
| `universal:annotates` | Attach an annotation node to an object or relation |

Use typed subsystem edges when their semantics are intended. Generic links do
not contribute to estimation rollups, adjust planning dates, complete tasks, or
establish queue membership.

For example, `structree_link` accepts:

```json
{
  "id":"task-explains-component",
  "source":{"type":"work_item","id":"implement-payments"},
  "target":{"type":"node:archimate4:applicationComponent","id":"payments"},
  "relation":"custom",
  "verb":"implements"
}
```

An endpoint can instead be `{"relationId":"existing-relation-id"}` from
`structree_relations`. This works for a dedicated canonical edge and for an edge
derived from a native named relation field. A canonical edge source can also be
addressed directly by its qualified `edge:` type and ID.

When a relation is linked or placed as an object, the projection derives a
`universal:relation` pointer with only the backing `relationshipId`. Its stable
node ID is derived from that relationship ID. No node source is written, and
the source-type catalog/palette excludes independent creation of this type.
Pointer attributes and source-edit actions route to the backing edge; direct
pointer semantic mutations are rejected. Automatic layout does not persist
unused pointers. Explicit saved-view occurrences and geometry remain
presentation data.

Deleting a backing relation while another relation or saved-view occurrence
refers to it is rejected. Removing an occurrence only hides that presentation.
Deleting a node does not implicitly cascade into unrelated subsystem links.

Authored native `knowledgeGraph.relations` are also projected with stable IDs,
including qualified domain-node targets. Their source remains the owning native
record. Generic links are available to common and subsystem relation tools and
render in Subsystem, Structree, and Structree with slots modes. Estimation and
planning canvases retain generic cross-links as informational relationships.
Saved views still control membership and filters; a relation outside a saved
view is not forcibly inserted into it.

Native edge attributes use shared `.relations/annotations` records. These are
strict attribute sidecars, not a second edge definition. See
[relationship attributes](domain-objects/relationship-attributes.md) for guarded
legacy promotion, conflict handling, and model-local flex-card validation.

## References from isolated memory and progress

File project-memory and progress-tracking documents remain independently owned.
Their existing `relations`/`related` strings can contain canonical references:

```text
dot-local://object/node%3Aarchimate4%3AapplicationComponent/payments
dot-local://object/edge%3Auniversal%3Acustom/task-explains-component
dot-local://memory/architecture-decision
dot-local://progress/implementation-review
```

Memory and progress `read`/`context` results expose recognized typed references
while retaining the original strings, including legacy links. Projections are
bounded to 128 references and report truncation. Parsing validates canonical
encoding once and does not treat the value as a filesystem path or network URL.

`objects_resolve_reference` performs exactly one selected source read. It does
not follow references recursively, create reciprocal links, initialize a file
cache, copy a memory/progress record into Structree, or change a lifecycle.
Memory and progress references resolve in the server's project scope;
`storageId` is reserved for object references. Ambiguous or unavailable targets
retain the reader's errors. References do not imply acceptance, completion, or
the validity of the target's assertions.

## Further expansion

These are proposals beyond the implemented contract:

| Priority | Improvement | Useful scenarios and design constraint |
| --- | --- | --- |
| 1 | Unified backlinks and impact queries | Show incoming generic links, native slots, view occurrences, and isolated file references with source provenance; keep backlink indexes derived |
| 1 | Shared schema registry for flex cards | Reuse the same card definitions across models; version schemas explicitly and preview migrations before changing existing cards |
| 1 | Named-slot connect/disconnect operations | Edit one schema-owned relation by path with cardinality and workflow checks; preview all affected views |
| 2 | Bulk refactor and migration previews | Rename/move related objects across owners in one reviewable guarded transaction; list collisions and affected references before applying |
| 2 | Reference navigation in the editor | Open memory/progress evidence in an isolated panel, then jump to the referred object or edge without adding graph copies |
| 2 | Saved mixed-subsystem lenses | Combine architecture, planned work, estimates, and annotations using reusable filters, useful for release planning and change review |
| 3 | Source baselines and semantic diffs | Compare approved architecture or plans to current sources independently of layout changes |
| 3 | Source-only domain reader | Expose the composed strict catalog in strict-read-only hosts without initializing model writers or indexes |
| 3 | Cross-project references | Add explicit workspace identity and resolution policy before allowing references across project trust boundaries |

The first three proposals build directly on the new type/slot catalog and
relation interface. Bulk changes need an explicit transaction contract; they
should not be implemented as an unreported sequence of independent writes.
