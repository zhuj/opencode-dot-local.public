# Semantic workspace: identities, statements and evidence

The semantic workspace reads canonical sources as typed objects and
subject–predicate–object statements. It gives the editor, MCP tools and structured
memory a shared vocabulary for inspecting meaning, provenance and uncertainty.
It does not introduce another authoritative graph database: native records,
subsystem objects, relationships and isolated PM/PG files retain their owners.

Use the [unified object guide](unified-objects.md) for source operations and
[agent interface](agent-interface.md) for guarded changes and receipts. The
[ontology skill](../.opencode/skills/dot-local/dot-local-ontology/SKILL.md) routes agent tasks
through the implemented capabilities.

## Identity and the three-part statement

An object identity consists of its canonical source type and ID in the selected
workspace/scope. Its title can change without changing identity. A view occurrence
has its own presentation identity and references that same object. Examples:

```text
dot-local://object/project/payments
dot-local://object/node%3Aarchimate4%3AapplicationComponent/payments-api
dot-local://object/edge%3Auniversal%3Acustom/implements-payments
```

Use references returned by readers; do not derive identity from titles or decode
a canonical reference repeatedly. `objects_resolve_reference` also resolves
isolated `dot-local://memory/<id>` and `dot-local://progress/<id>` references
through their existing readers. It follows one selected reference without copying
the target, creating a reciprocal relation or changing lifecycle.

A statement preserves its subject, a qualified predicate and its object/value:

| Object kind | Meaning |
| --- | --- |
| `reference` with `reference` | Another canonical object or supported reference. |
| `literal` with `value` | An authored string, finite number or boolean; optional datatype, language and numeric unit retain interpretation. |
| `unknown` | An explicitly unknown value. |
| `none` | An explicit absence claim. |

An absent assertion, unknown value, explicit none, empty string and numeric zero
are different. A string resembling a URI stays a literal unless the schema says
it is a reference. A field predicate, such as `field:feature:title`, is distinct
from a named relationship such as `native:feature:project`. Model predicates use
their qualified vocabulary identity. Discover exact IDs with `semantic_catalog`.
Custom qualified predicates can be authored in memory; they do not automatically
create a catalog definition or a domain relationship rule.

Incoming display wording and visual flow do not reverse the stored predicate.
Generic links retain their local informational semantics: they do not complete
tasks, change queue membership, reschedule work or contribute to estimate totals.
Local identity/equivalence operations are governed by the
[equivalence and merge contract](object-equivalence-and-merge.md); an identity link
does not enable unrestricted OWL inference.

## Assertions, qualifiers and evidence

Structured memory can store an optional `assertions` array in its existing source.
Each item has `id`, canonical `subject`, qualified `predicate`, typed `object`
and optional `annotation`. Authored graph relationships can carry the same
annotation structure through their `assertion` field. Source-derived statements
also report where they came from, including available path, checksum, owner and
field path. The full contracts are in
[semantic contracts](../src/subsystems/semantics/contracts.ts) and
[validation](../src/subsystems/semantics/schemas.ts).

Annotation fields include:

- `origin`: authored, imported or inferred. An inferred assertion requires
  `derivedFrom` sources and a versioned `rule`; storage does not execute that rule.
- `reviewState`: proposed, accepted, disputed, superseded or retracted. Superseded
  and retracted claims require a nonblank reason. Acceptance is an authored
  decision, not an automatic truth certificate.
- `qualifiers`: additional predicate/value conditions, such as the environment
  in which a measurement applies. These affect meaning and stay with the claim.
- `evidence`: absolute source references with optional locator/checksum.
  A citation records claimed support; the server does not independently verify it.
- `validFrom` / `validUntil`, `recordedAt`, `attributedTo`, `derivedFrom`, `rule`
  and `reason`: explicit temporal, provenance and review context.

Literal datatypes, language tags, numeric units, real calendar/timestamp values,
temporal ordering, duplicate IDs and bounded sizes are validated. A unit requires
a numeric value; language tags apply to strings. These checks do not establish
that a measurement is correct or that all relevant evidence has been supplied.

### Memory revision retains claims

`memory_remember` accepts up to 32 assertions, with a 65536 UTF-8 byte limit for
the assertion array. `memory_revise` uses the latest owner checksum and
`changes.assertions` when changing claims. Omitted assertions survive.

A supplied array must retain all previous IDs and their subject, predicate and
object. Dropping an ID fails `ASSERTION_RETRACTION_REQUIRED`; changing its triple
in place fails `ASSERTION_IDENTITY_IMMUTABLE`. To correct a triple, add a new ID
and explicitly supersede the old claim. To retract, retain the claim and evidence
and change its annotation state with an authored reason. Preserve unrelated
assertions and annotations when supplying the replacement array.

These retained-ID/triple checks belong to the `memory_revise` intent workflow.
Arbitrary generic source edits retain their own existing contract; this does not
claim globally append-only memory history or fence every independent file writer.

The memory record's draft/active/superseded/obsolete lifecycle is separate from
each assertion's review state. Creating a record, completing a task or saving an
assertion does not activate or accept the other objects. PM file memory and PG
progress keep their existing narrative and reference schemas; this feature does
not mirror them into structured memory.

`memory_recall` includes structured terms in lexical retrieval and returns whole
assertions. If the response budget omits a claim, `assertionsOmitted` reports it;
the tool does not silently strip its qualifiers or evidence. Fetch the full
owner before editing or interpreting missing detail. `memory_review` reports
proposed/disputed claims and ended validity within its stated scan bounds, without
making truth judgments or repairs.

## Editor workflows

The editor uses the same identities and source rules:

| Action | Behavior |
| --- | --- |
| Workspace actions → **Facts & vocabulary…** | Opens **Statements**, **Object facts** and **Vocabulary** tabs over the current model's read projection. |
| New/generated view → **Start with a purpose** | **Trace intent**, **Explore dependencies**, **Estimate** and **Schedule** select existing compatible view types; **Review statements** opens Facts & vocabulary. Selecting a purpose does not persist a view before **Create**. |
| **Add relationship…** | Chooses subject/object identities, then uses Auto edge's compatible predicate choices. |
| Authored relationship Inspector → **Edit conditions & evidence…** | Edits validated assertion metadata as one explicit change. It does not infer a fact or complete work. |
| Inspector sections **Object** or **Statement**, **In this view**, **Evidence & history** | Distinguish shared meaning and evidence from occurrence presentation. |
| Source fields → **Choose linked object(s)…**; Model objects → **Choose existing objects…** | Uses the shared paginated identity chooser, retaining selections and showing label, type, owner and canonical ID. |
| Endpoint **Choose source/target object…** | Changes the semantic endpoint. **Attach source/target to another occurrence…** changes the view attachment only. |
| **Problems** → **Locate** / **Open source** | Uses diagnostic code, severity, message and target IDs to navigate to the affected object/source. |
| Connections → **Reverse shared relationships…** | Reviews before/after sentences and shared scope before reversing meaning; it does not silently substitute an inverse predicate. |
| View settings → View details & sources → **Explain view visibility…** | Explains membership, view type, representation, temporary filtering, notation/detail and layout; offers **Reveal retained types** and **Clear temporary filter** when applicable. |

Projected native relationships offer **Edit owning source…** and retain their
source/workflow guards. View type help identifies its renderer/interaction and
purpose; those presentation choices do not create another semantic type.

Copy/Paste retains existing semantic identities and relationships. Cut removes
selected occurrences and paste places those identities in the destination view.
**Duplicate as new objects** (`Ctrl+D`) and **Paste as new objects** explicitly
clone supported authored graph objects. Native source projections cannot be
cloned through that route. Default paste across models is rejected with guidance
rather than silently choosing a source migration. Removing an occurrence does
not delete its canonical object.

### Work types remain distinct

| Type or surface | Owner and meaning |
| --- | --- |
| Native `work_item` | Resumable structured work, with its source lifecycle and evidence. |
| Queued task | The `task` extension on that same work item, linked to a project queue; claims, stages, DoD and dependencies use task workflows. |
| Planning task row | A reference to the canonical queued task, with scope membership and a shared schedule; no second task record. |
| **Estimation item** (`estimation:task`) | A sizing/decomposition item in an estimation tree. The stored type ID remains compatible; it is not a queued execution task. |
| Dependency/BPMN/WBS modeled objects | Notation-specific task, process or scope concepts; a matching label does not make them the same work item. |
| PG file | Independent file progress owner, retaining its own identity and lifecycle. |

Estimation inputs remain nonnegative story points with O≤M≤P. Explicit estimate
nodes contribute through the semantic hierarchy; informational cross-links do
not count work twice. Calendar planning reuses queued tasks and keeps planned
dates separate from task actual dates, deadlines, lifecycle and story points.
See [estimation](estimation-diagrams/README.md) and [planning](planning/README.md).

## Semantic tools and bounded scope

Call `dot_local_capabilities` and inspect actual advertised schemas. The `core`
catalog exposes a compact set of source/semantic/diagram entry points; the `full`
catalog can also expose domain and memory write workflows. Asking for capability
`detail:"full"` expands metadata only. Catalog, runtime readiness, startup profile
and user authorization are separate.

Capture/planning profiles enforce structured source checksum checks. In an
unprofiled compatibility host, ordinary memory/per-type update enforcement still
depends on effective `writes.checksumGuard`; inspect the capability concurrency
contract rather than assuming every supplied checksum is enforced. Prepared
diagram writes and unified source patches have their own guards. None grants
write permission or turns independent filesystem writers into one transaction.

| Tool | Purpose |
| --- | --- |
| `semantic_catalog` | Paged types, predicates and subsystem manifests; `modelId` adds the selected composed vocabulary. |
| `semantic_resolve` | Resolve one canonical object URI to identity, owner and available source checksum. |
| `semantic_query` | Filter statements by canonical subject/object URI or qualified predicate, with optional literals, review state and derived claims. |
| `semantic_explain` | Explain a returned stable statement ID and its source/predicate context. |
| `semantic_validate` | Check bounded source completeness, canonical references and endpoint resolution; report true/false/null with diagnostics. |
| `semantic_export` | Return JSON-LD statement records or the supported SHACL shape subset, using an explicit workspace namespace. |

Responses use `schemaVersion:1`, `data` and `coverage`, including scope,
completeness, truncation, inspected/returned counts, issues and observation time.
Follow `coverage.nextOffset` where returned. Page/scan limits describe bounded
projection over upstream source observations; they do not guarantee bounded
filesystem I/O or a cross-call transaction. Incomplete source reads or a final
bounded page cannot establish universal absence or falsity.

Current request bounds are 50 results per page by default (maximum 200), a
projection scan limit of 10000 by default (maximum 50000), and a structured
envelope budget of 512 KiB by default (`maxBytes` range 4 KiB–1 MiB). The budget
excludes MCP's duplicate text representation. Whole records are omitted with
coverage diagnostics rather than losing qualifiers/evidence within a claim; an
individual result that cannot fit fails `SEMANTIC_ITEM_EXCEEDS_BUDGET`. Narrow
the request or increase its budget. `observationRevision`, `schemaDigest` and
`consistency:"non-transactional"` describe the observation, not a retained
cross-request snapshot guarantee.

Without `modelId`, query/validation use native source observations. An explicit
model scope uses that model's composed source projection. A source may be present
outside the selected model/view; choose the scope deliberately. Strict-read-only
hosts retain native reads while unavailable modeled scope is reported explicitly;
they do not start a diagram runtime to fill the gap.
Referenced modeled identities can be resolved through the shared read adapter;
the native scope does not enumerate every unreferenced modeled object. Model
scope reads assertions from native memory owners present in the model and reports
unavailable, partial or changed source details instead of silently combining
inconsistent observations.

Query `reviewState:"current"` excludes superseded/retracted claims but can retain
proposed, disputed and unreviewed claims. Request `"all"` or an explicit state to
inspect retained history. `includeDerived` is opt-in. Neither option triggers
inference or upgrades a proposal to accepted knowledge.
Statement review filters are distinct from `memory_recall`'s current-guidance
eligibility policy and do not activate a memory record.

### Export meaning and limits

Choose an absolute HTTP(S) or `urn:` workspace namespace without a fragment.
The namespace makes local identities explicit for export; the implementation
does not guess global equivalence from matching labels or local IDs.

JSON-LD uses an **assertion-record** representation: each statement retains its
subject/predicate/object and provenance, conditions, evidence and review state.
It does not automatically assert the qualified or proposed triple as a timeless
entity property. Units, unknown/none values and source observations are retained.

SHACL export includes an assertion-record shape and a subset of shapes for
normalized entity graphs: declared cardinality, required values, scalar types,
bounds, enum choices and supported relationship ranges. Those normalized entity
shapes do not turn the assertion-record export into an asserted entity graph.
Cross-field, topology, lifecycle and evidence rules remain authoritative runtime
checks. Export executes neither SHACL validation nor OWL inference and fetches no
evidence. These contracts are implemented in
[the export module](../src/subsystems/semantics/export.ts).
The exported JSON-LD or shape document is returned as `data.document` alongside
format/namespace and coverage. JSON-LD uses statement query filters; SHACL pages
type definitions and does not apply statement-state filters as entity constraints.

## Worked example: preserve and correct a scoped claim

This example uses illustrative values and source references, not an executed
benchmark. Assume `project/payments` already exists, the selected full catalog
advertises memory writes, the task authorizes this knowledge change, and a narrow
search found no existing memory owner for this question. Otherwise revise the
existing owner instead. Replace example identities with values actually read.

First discover capabilities and resolve the subject:

```json
{"name":"dot_local_capabilities","arguments":{}}
```

```json
{"name":"semantic_resolve","arguments":{"reference":"dot-local://object/project/payments"}}
```

Inspect source/coverage before relying on the result. Use `semantic_catalog` to
find declared predicates. Here `ops:p95Latency` is an explicitly authored local
predicate; it is not presented as a preinstalled domain constraint. Record the
claim with its condition and evidence:

```json
{
  "name": "memory_remember",
  "arguments": {
    "name": "payments-latency",
    "title": "Payments staging latency observation",
    "body": "Illustrative measurement claim, pending evidence review.",
    "assertions": [{
      "id": "latency-run-42",
      "subject": "dot-local://object/project/payments",
      "predicate": "ops:p95Latency",
      "object": {"kind":"literal","value":180,"datatype":"xsd:double","unit":"ms"},
      "annotation": {
        "origin": "authored",
        "reviewState": "proposed",
        "qualifiers": [{"predicate":"ops:environment","value":{"kind":"literal","value":"staging"}}],
        "evidence": [{"reference":"https://example.test/benchmark/run-42","locator":"p95","checksum":"fixture-revision-1"}],
        "recordedAt": "2026-11-30T12:00:00Z"
      }
    }]
  }
}
```

Creation retains the ordinary draft/low-confidence defaults. Query the statement
and pass its returned ID, unchanged, to `semantic_explain`:

```json
{"name":"semantic_query","arguments":{"subject":"dot-local://object/project/payments","predicate":"ops:p95Latency","reviewState":"all","limit":20,"maxScan":100}}
```

```json
{"name":"semantic_explain","arguments":{"statementId":"<id returned by semantic_query>","maxScan":100}}
```

For a custom predicate, the explanation can have no matching catalog descriptor;
that does not create one implicitly. Inspect the owner and evidence, not only the
displayed sentence. Suppose review finds the load generator invalid. Read the
full memory and current checksum through `objects_get` or its advertised memory
reader. Send `memory_revise` with the actual ID/checksum and the complete retained
assertion array. Keep the same triple, qualifier and evidence; change only the
intended annotation:

```json
{
  "name": "memory_revise",
  "arguments": {
    "id": "payments-latency",
    "expectedChecksum": "<checksum from the current memory source>",
    "changes": {
      "assertions": [{
        "id": "latency-run-42",
        "subject": "dot-local://object/project/payments",
        "predicate": "ops:p95Latency",
        "object": {"kind":"literal","value":180,"datatype":"xsd:double","unit":"ms"},
        "annotation": {
          "origin": "authored",
          "reviewState": "retracted",
          "reason": "The reviewed load generator did not implement the intended workload.",
          "qualifiers": [{"predicate":"ops:environment","value":{"kind":"literal","value":"staging"}}],
          "evidence": [{"reference":"https://example.test/benchmark/run-42","locator":"p95","checksum":"fixture-revision-1"}],
          "recordedAt": "2026-11-30T12:00:00Z"
        }
      }]
    }
  }
}
```

If the owner contains other assertions, retain them too. Inspect the write result.
The default current statement query excludes this retraction; `reviewState:"all"`
still exposes the retained claim. Export that bounded history explicitly:

```json
{"name":"semantic_export","arguments":{"format":"jsonld","namespace":"urn:workspace:payments-demo:","subject":"dot-local://object/project/payments","predicate":"ops:p95Latency","reviewState":"all","limit":20,"maxScan":100}}
```

For graph relationship evidence, read the relation and model/profile, then use an
advertised `updateRelationship` operation with its `assertion` field through
`diagram_preview_changes({prepare:true,...})`. Apply the returned `changeSet.id`
with one logical `requestId`; use `diagram_get_change_receipt` after a lost
response. A committed source and a blocked projection are separate outcomes.
Do not delete/recreate the relation to attach evidence or duplicate a derived
relation pointer as a new fact owner.

## Vocabulary dependencies across packs

Profiles can declare exact cross-pack dependencies without redeclaring the target
node type. For example, these fields belong to a `design@1.0.0` profile whose
local node type is `component`:

```json
{
  "dependencies": [{"id":"delivery","version":"1.0.0"}],
  "nodeReferences": ["delivery:feature"],
  "edgeTypes": [{"id":"realizes","label":"Realizes","sources":["component"],"targets":["delivery:feature"]}]
}
```

`dependencies` is an optional array of exact `{id,version}` pins. `nodeReferences`
declares the qualified external node IDs used by the profile. Existing canonical
native references remain supported. An external reference needs an explicitly
versioned dependency; self-dependencies, undeclared endpoints, unavailable types
and mismatched versions are rejected. This reuses one target type rather than
copying it into every subsystem. It does not add general implicit edge imports.

Installing a newer `delivery` version does not silently satisfy a dependency on
`1.0.0`. If normal composition would select the newer version, the model needs
an explicit compatible systems pin, for example:

```json
{"profile":{"id":"design","version":"1.0.0"},"systems":[{"id":"delivery","version":"1.0.0"}]}
```

This is a model pin fragment, not a complete model document. Composition fails
with `vocabulary_dependency` until exact dependencies resolve; do not rewrite
existing model pins automatically. The behavior is covered by
[vocabulary dependency tests](../src/diagrams/__tests__/vocabulary-dependencies.test.ts).

## Verification boundaries

Run `bun run smoke:semantic` to exercise the compiled editor's identity chooser,
statement evidence, vocabulary navigation, endpoint scope, reversal review and
shared paste behavior. Run `bun run smoke:inspector` for autosave and overlapping
edit regressions. Set `CHROMIUM_PATH` to the local Chromium executable when
running the browser checks outside the supplied development environment.

Focused source tests cover
[semantic projections and coverage](../src/app/__tests__/semantic-service.test.ts),
[MCP discovery/scopes](../src/app/__tests__/semantic-mcp.test.ts),
[typed assertion/export rules](../src/subsystems/semantics/__tests__/assertions.test.ts),
[memory correction and recall budgets](../src/subsystems/memory/__tests__/memory-assertions.test.ts),
and [clipboard identity](../src/diagrams/__tests__/clipboard-identity.test.ts).
[Skill contract fixtures](../scripts/__tests__/skill-tool-examples.test.ts) check
advertised core/full schemas and exact operation examples without opening a model
runtime. Their existence is not a claim that a particular deployment or browser
passed a gate; run the repository's focused/full checks for that revision.

The [skill evaluation scenarios](../.opencode/skills/evaluations.md) separately
describe agent behavior to test. Format/schema validation does not certify
reasoning quality, empirical truth, external ontology conformance, regulatory
compliance or authorization to mutate a user's sources.
