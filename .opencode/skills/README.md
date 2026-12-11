# Dot-local repository skills

This collection contains 22 discoverable skill entrypoints. Use methods for
reasoning, adapters for the available workspace operations, and the existing
source owner for persistence. Installing or reading a skill grants no write
authority and does not change the connected server's catalog or profile.

## Choose by task

| Task | Skills |
| --- | --- |
| Find the existing project owner or recover context | `dot-local` |
| Resume PG work or retrieve PM knowledge | `progress-tracking`, `project-memory` |
| Render a status list without changing authoritative work | `checklist-conventions` |
| Read/edit a model, reuse objects in views, prepare changes or recover receipts | `dot-local-diagrams` |
| Estimate scope and review three-point coverage | `dot-local-estimation` |
| Review or edit canonical-task calendar schedules | `dot-local-planning` |
| Inspect predicates, statements, provenance or conflicting assertions | `dot-local-ontology` |
| Use a domain in this workspace | `dot-local-archimate`, `dot-local-safe`, `dot-local-bpmn`, `dot-local-dfd`, `dot-local-wbs` |
| Interpret/design/exchange architecture models | `archimate`, `archimate-design`, `archimate-tooling`, `togaf-architecture` |
| Coordinate view sets, dense access coverage, migration comparisons or protected layout changes | `archimate-design`, `dot-local-diagrams`, `dot-local-archimate` |
| Choose or apply a SAFe method | `safe-framework`, `safe-planning`, `safe-portfolio`, `safe-architecture`, `safe-ai-native` |

File PM/PG records, structured memory/work, queued tasks and modeled objects
retain separate ownership and workflow semantics. Reusing an object in a view
does not copy its source. A statement projection or export does not become an
additional authoritative store.

## References and distribution

Keep each skill's directory and internal resources intact. Include its declared
`cross-skill-refs/requires` providers; optional companions can be omitted and
their branches must remain bounded. Load by registered skill name, then resolve
resources from its returned base. Do not assume sibling installation paths.
Shared procedures stay with their owning skill rather than a new common-reference
package. The task router loads only the reference needed for the current task.

The method skills' source registers retain their research dates and access
limits; the initial ArchiMate/TOGAF and SAFe baseline is 27 November 2026. A
framework release, application profile version, exchange format and tool-library
version are different claims. The optional ArchiMate Python checker checks Open
Exchange 3.x structural integrity, not full XSD/metamodel/ArchiMate 4 conformance.
ArchiMate XML/PlantUML examples remain explicitly 3.2. Do not infer native tool
round-trip or rendering success from those artifacts.

## Validate changes

From the repository, run `bun run check:skills` for frontmatter, local resources,
canonical cross-skill references, required/optional declarations and hard cycles.
Run `bun test scripts/__tests__/check-skills.test.ts scripts/__tests__/skill-tool-examples.test.ts`
for validator regressions and examples checked against live composed tool schemas.
The examples are illustrative fixture inputs; their IDs/checksums are not write
tokens for a user's project. Existing task-contract tests also check advertised
arguments and bounds.

[Behavioral evaluations](evaluations.md) define fresh-task scenarios for routing,
identity, recovery, evidence and truthful reporting. A passing format/schema test
does not imply these agent evaluations ran or passed. Record the observed call
trace and source delta when executing them. Keep historical validation claims
scoped to the tested skill subset and actual commands.
