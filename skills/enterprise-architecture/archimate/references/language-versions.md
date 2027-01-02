# Language versions and migration

Checked: 2026-11-27. Read this before choosing a metamodel, interpreting an older model, migrating a repository, or claiming conformance. Source IDs resolve in [version-sources.md](version-sources.md).

## Contents

- [Verified release facts](#verified-release-facts)
- [ArchiMate 4 vocabulary orientation](#archimate-4-vocabulary-orientation)
- [Keep six version decisions separate](#keep-six-version-decisions-separate)
- [Choose the working version](#choose-the-working-version)
- [Migration options](#migration-options)
- [Migration procedure](#migration-procedure)
- [What remains unverified](#what-remains-unverified)
- [Access and evidence boundaries](#access-and-evidence-boundaries)
- [Update procedure](#update-procedure)

## Verified release facts

ArchiMate 4 (C260) is adopted, published 27 April 2026, and supersedes 3.2. Its public change list removes Business/Application/Technology Interaction, Constraint, Contract, Gap and Representation; merges domain-specific Process, Function, Event, Service and Collaboration; replaces Business Role with Role and Implementation Event with Event; renames layers to domains; introduces Common Domain instead of Generic Metamodel; moves Path there; replaces Path aggregation of technology active structure with active-structure realization of Path; and adds relationship multiplicity. The framework illustration changes from a matrix to a concentric hexagon. [AM4-C260]

These are verified publication facts. They do not constitute a complete metamodel or prove that an existing model can be converted without loss.

## ArchiMate 4 vocabulary orientation

This orientation groups familiar retained and common names for reading a v4
model. It is not a palette, endpoint matrix or full conformance check. Check
exact types and relationships against a version-matched source. The framework
classifies concepts; it does not dictate the arrangement of a view.

| Domain or concern | Vocabulary examples |
|---|---|
| Motivation | Stakeholder, Driver, Assessment, Goal, Outcome, Principle, Requirement, Meaning, Value |
| Strategy | Resource, Capability, Value Stream, Course of Action |
| Common | Role, Collaboration, Path, Service, Process, Function, Event, Grouping, Location |
| Business | Business Actor, Business Interface, Business Object, Product |
| Application | Application Component, Application Interface, Data Object |
| Technology (including physical) | Node, Device, System Software, Technology Interface, Communication Network, Artifact, Equipment, Facility, Distribution Network, Material |
| Implementation and Migration | Work Package, Deliverable, Plateau |

Make a common behavior's recorded allocation or domain context visible if it
matters; context inferred from position alone is not model evidence. Display
recorded relationship multiplicity only if useful to the view's question, and
do not infer it from repeated occurrences.

## Keep six version decisions separate

Record the following in the model brief or delivery manifest. Use `unknown` when evidence is absent.

| Decision | Evidence to record | Failure it prevents |
|---|---|---|
| Language | Standard name, edition, document identifier | Interpreting an old concept under a newer meaning |
| Metamodel and rules | Rule-set version, provenance, validation coverage | Treating a partial relationship lookup as the entire language |
| Notation | Palette/profile and explicit conventions | Inferring semantic types solely from colors or shapes |
| Serialization | Native file version or exchange namespace/schema | Writing concept names that an importer cannot parse |
| Tool | Exact product/build, enabled plugins, tested import/export path | Equating a current application release with current language support |
| Certification | Exam/program name, syllabus date, official current scope | Assuming the latest language is already the exam syllabus |

For example, a conceptual model can use a newer language while the selected editor still requires an older serialization. That is a compatibility issue to resolve explicitly; changing a file extension or namespace does not solve it.

## Choose the working version

1. Inspect the supplied model and its provenance before making changes. Existing native files and declared repository conventions take precedence over an assumption based on the current date.
2. Keep an existing 3.2 model in its declared language unless migration is requested or necessary for the agreed result. Explain old concepts using their original semantics before offering a conversion.
3. For a new conceptual model explicitly requested in v4, use the verified vocabulary and identify any relation that still requires normative checking. Deliver a concept inventory and relationship statements even when the chosen editor cannot import the result.
4. For a tool-specific deliverable, confirm the tool's actual language and serialization support first. If only an older format is supported, label the result with that version or provide a separate conceptual target plus a conversion decision record.
5. For exam preparation, read the current official program page. The retrieved support FAQ names ArchiMate 3 certification aligned with 3.2, and also contains a stale claim about the latest language; its certification scope and release-status prose need separate checks. [AM-EXAM-FAQ]

Do not mix versions in one unqualified legend. If a comparison needs both, label each panel and maintain an explicit mapping between their element identifiers.

## Migration options

The following are interpretation candidates explained by Marc Lankhorst, a lead developer of the language, rather than a complete conversion algorithm. He describes consolidation as a way to delay manual/automated allocation and to model mixed human/software participation. [AM4-AUTHOR-DELTA]

| Original intent | Candidate in the target model | Review question |
|---|---|---|
| Layer-specific behavior | Common Process, Function, Service or Event; retain execution context | Are these distinct behaviors or duplicates introduced by the old partition? |
| Interaction | Process with its participating elements | Is the cooperative nature still explicit? |
| Contract | Business Object, retaining contractual purpose | Are obligations and counterparties preserved? |
| Constraint | Requirement expressing the limitation | Has the prohibition or bound retained its force? |
| Gap | Assessment comparing Plateaus | Can a reader identify both compared states? |
| Representation | Material for physical paper; Data Object or Artifact for digital content | Which meaning was intended: content, carrier, or implementation? |

Preserve domain-specific information as documented context or specialization where appropriate. A project property or stereotype is a local convention until its conformance has been checked; do not present its spelling as an official type.

## Migration procedure

### 1. Establish a reversible baseline

Work on an isolated copy or branch. Record the original file hash, repository revision, language, tool build, schema, and relevant extensions. Inventory elements, relationships, views, properties, documentation, identifiers, and external references. Preserve the original export.

### 2. Define acceptance criteria

Write the stakeholder questions the migrated model must still answer. Include at least one trace through business intent, a dependency question, a change-planning question, and any organization-specific conventions that affect interpretation. The original diagram's appearance alone is an insufficient acceptance criterion.

### 3. Build an explicit mapping register

For every affected concept, record:

| Field | Purpose |
|---|---|
| Original identifier and type | Make the change reversible and traceable |
| Target identifier and proposed type | Identify the actual output |
| Preserved meaning and context | Explain what the old element represented |
| Transformation rule and evidence | Distinguish an official rule from a local decision |
| Incident relationships and affected views | Expose dependent changes |
| Information loss or unresolved ambiguity | Prevent silent degradation |
| Reviewer and decision status | Make semantic acceptance explicit |

Default to stable identifiers for unchanged concepts. Use explicit lineage when one concept becomes several or several are merged. Similar names are insufficient evidence for merging: two processes can share a label while differing in owner, timing, obligations, or architecture state.

### 4. Convert concept meaning before diagram appearance

Apply a candidate mapping to a small representative submodel. Preserve original type and source identifier in migration metadata. Reassess each incident relationship against the target semantics rather than copying it merely because both endpoints still exist.

Review endpoint order, role names, access modes, and any existing constraints. When a relationship's meaning cannot be represented confidently, report an unresolved migration finding. Do not silently replace it with Association, delete it, or reverse it to satisfy a validator.

### 5. Validate in distinct passes

| Pass | Evidence required | Claim it supports |
|---|---|---|
| Structural integrity | Unique identifiers, resolved references, valid view membership | The graph is internally connected as recorded |
| Serialization | Named local schema and parser result | The file matches that schema |
| Tool round trip | Import, save, export, and semantic comparison in named builds | That specific tool path preserves the tested content |
| Language rules | Version-matched authoritative rules or documented validator coverage | Only the rules actually checked |
| Meaning and usability | Scenario walkthrough with before/after traces | The model still supports its intended decisions |

Schema validity does not establish language conformance. A successful import does not prove that unknown properties or relationship attributes survived. Compare identifiers, types, endpoints, attributes, documentation, and view references, not only counts.

### 6. Deliver the change with its limits

Provide the migrated model, mapping register, semantic differences, unresolved findings, validation evidence, and rollback reference. State whether the output is a conceptual draft, schema-checked file, tool-tested model, or model checked against a specified set of language rules. Avoid an undifferentiated “fully compliant” label.

## What remains unverified

The full v4 normative text was not accessible in this research. The official HTML endpoint redirected to sign-in; the publication records exposed metadata and download conditions. Consequently this skill does not supply a complete, authoritative v4 relationship matrix. [AM4-HTML; AM4-I260]

Check the following against an authorized normative source before making a formal claim:

- Legal source/type/target combinations and any restrictions on special cases.
- Which relationships are explicit, derivable, or only potentially derivable, and the conditions of each derivation.
- Multiplicity placement, endpoint interpretation, syntax, defaults, and serialization in the selected exchange format.
- Junction behavior, relationship-to-relationship cases, and exact customization constraints.
- Complete conversion rules, including situations where meaning must be split, qualified, or manually reviewed.

The presence of multiplicity in the language does not establish a particular XML attribute or JSON field. Do not invent wire-format names. Similarly, independent OWL/SHACL implementations are useful executable interpretations, but their rule coverage and departures must be evaluated before treating them as validators. [LINKED-ARCHI-4; LINKED-ARCHI-CATALOG]

## Access and evidence boundaries

The inspected member/evaluation download pages display sign-in, acceptance, redistribution conditions, and an AI-use restriction. No agreement was accepted and no restricted standard text was retrieved or bundled. The official companion rationale W262 was located through its public catalog record, but its login-gated PDF was not read. [AM4-I260; AM4-W262]

Use public release records for version claims, first-hand public explanations for attributed interpretation, and licensed or supplied material only within the authorization that actually applies. Do not claim that a catalog entry, an indexed snippet, or a third-party matrix is the full specification. Record the access gap while continuing the conceptual work that can be supported.

For reused examples, verify the individual artifact's source, version, and license. The community introduction is contributed guidance under CC BY-SA 4.0 and explicitly disclaims official endorsement; it also contains older layer-specific vocabulary. It can inform teaching and reading practice without serving as a v4 normative source. [AM-COMMUNITY-101]

## Update procedure

1. Reopen the official publication record and identify adoption status, publication date, supersession, and errata links.
2. Check current tool documentation and the applicable exchange specification independently; record exact versions and access dates.
3. Recheck the exam syllabus only when certification is relevant.
4. Maintain a claim ledger: statement, source URL, document version, inspected section, access class, and confidence. Distinguish full-text inspection from catalog-only or search-index evidence.
5. Revisit only affected examples, mappings, and automated rules. Preserve the earlier version's profile for existing models.
6. Run representative import/export and migration scenarios after executable changes. Report changes in preservation or validation coverage.
7. Update this reference's checked date and the source ledger. If authoritative content remains inaccessible, retain the unresolved status instead of filling it from memory.
