# Source register: language, reading, and practice

Checked: **2026-11-27**. This register records inspected sources; it does not
redistribute specifications. See [version sources](version-sources.md) for v4
publication status, migration rationale, certification, and access limits.

## Contents

- Authority and scope
- Archi language hints
- Archi relationship table
- Adjacent standards and methods
- Vendor patterns
- Community and reference models
- Maintenance rules

## Authority and scope

Use the governing normative edition for formal conformance. The official public
release record proves release identity and listed changes; it is not the full
standard. The Archi sources below are primary implementation documentation for
a named 3.2 implementation. Community and vendor sources explain their own
practices. The skill's review workflows, metadata suggestions, decision recipes,
and examples are original practical synthesis, not official requirements.

Full ArchiMate 4 and TOGAF standard text could not be read through the sign-in
protected official endpoints. No licensed specification is bundled. Formal v4
endpoint, derivation, customization, and multiplicity claims remain subject to
authoritative verification.

## Archi language hints

Repository: [archimatetool/archi](https://github.com/archimatetool/archi).
Inspected commit: `9826e95b764aa1072ddb54b0e5b36835ec5a9bef`.
The [official download page](https://www.archimatetool.com/download/) on the
checked date identifies Archi 5.12.0 and support for ArchiMate 3.2. Individual
HTML sources were read directly through the GitHub connector. Their short
concept meanings support the skill's paraphrased selection aids; exact
definitions and permitted endpoints still belong to the governing standard.

| Topic | Inspected primary source |
|---|---|
| business actor | [business_actor.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/business_actor.html) |
| business role | [business_role.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/business_role.html) |
| business process | [business_process.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/business_process.html) |
| business function | [business_function.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/business_function.html) |
| business service | [business_service.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/business_service.html) |
| business interface | [business_interface.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/business_interface.html) |
| business object | [business_object.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/business_object.html) |
| business collaboration | [business_collaboration.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/business_collaboration.html) |
| business event | [business_event.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/business_event.html) |
| application component | [application_component.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/application_component.html) |
| application function | [application_function.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/application_function.html) |
| application service | [application_service.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/application_service.html) |
| application interface | [application_interface.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/application_interface.html) |
| data object | [data_object.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/data_object.html) |
| node | [node.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/node.html) |
| device | [device.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/device.html) |
| system software | [system_software.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/system_software.html) |
| technology service | [technology_service.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/technology_service.html) |
| technology interface | [technology_interface.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/technology_interface.html) |
| technology function | [technology_function.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/technology_function.html) |
| artifact | [artifact.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/artifact.html) |
| path | [path.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/path.html) |
| communication network | [communication_network.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/communication_network.html) |
| facility | [facility.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/facility.html) |
| equipment | [equipment.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/equipment.html) |
| material | [material.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/material.html) |
| distribution network | [distribution_network.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/distribution_network.html) |
| product | [product.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/product.html) |
| capability | [capability.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/capability.html) |
| resource | [resource.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/resource.html) |
| value stream | [value_stream.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/value_stream.html) |
| course of action | [course_of_action.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/course_of_action.html) |
| stakeholder | [stakeholder.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/stakeholder.html) |
| driver | [driver.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/driver.html) |
| assessment | [assessment.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/assessment.html) |
| goal | [goal.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/goal.html) |
| outcome | [outcome.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/outcome.html) |
| principle | [principle.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/principle.html) |
| requirement | [requirement.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/requirement.html) |
| meaning | [meaning.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/meaning.html) |
| value | [value.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/value.html) |
| workpackage | [workpackage.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/workpackage.html) |
| deliverable | [deliverable.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/deliverable.html) |
| plateau | [plateau.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/plateau.html) |
| grouping | [grouping.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/grouping.html) |
| location | [location.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/location.html) |
| serving | [serving.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/serving.html) |
| realization | [realization.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/realization.html) |
| assignment | [assignment.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/assignment.html) |
| access | [access.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/access.html) |
| composition | [composition.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/composition.html) |
| aggregation | [aggregation.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/aggregation.html) |
| specialization | [specialization.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/specialization.html) |
| flow | [flow.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/flow.html) |
| triggering | [triggering.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/triggering.html) |
| influence | [influence.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/influence.html) |
| association | [association.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/association.html) |
| junction | [junction.html](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.help/hints/junction.html) |

## Archi relationship table

[relationships.xml at the inspected commit](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.model/model/relationships.xml)
declares version 3.2. Source/target entries were inspected for the small example
patterns in this collection. This is implementation evidence, not proof of a
complete v4 metamodel, formal derivation correctness, or a model's truth.

The source file is linked rather than copied into the skill. If importing code,
data, or schemas in future, inspect that artifact's license and attribution
requirements separately.

## Adjacent standards and methods

| ID | Source | Read/access scope | Use |
|---|---|---|---|
| TOGAF-SCOPE | [Understanding the TOGAF Standard](https://help.opengroup.org/hc/en-us/articles/32726995273362-Understanding-the-TOGAF-Standard), updated 2026-01-21 | Official public help text read | 10th Edition structure; Fundamental Content and Series Guides |
| TOGAF-LANGUAGE | [How ArchiMate and TOGAF complement each other](https://help.opengroup.org/hc/en-us/articles/32115987894930-How-the-ArchiMate-Language-and-the-TOGAF-Standard-Complement-Each-Other), updated 2025-12-26 | Official public help text read | Method versus language; older vocabulary needs edition checks |
| ISO-42010 | [ISO/IEC/IEEE 42010:2022](https://www.iso.org/standard/74393.html) | Official abstract/status read; full standard not read | Architecture-description scope; do not claim full ISO conformance |
| BPMN | [OMG BPMN 2.0.2](https://www.omg.org/spec/BPMN/2.0.2/) | Official specification index and normative-document links read | Link detailed behavioral contracts; full PDF not analyzed here |
| UML | [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/) | Official specification index and metamodel links read | Software modeling boundary; no automatic mapping claim |
| C4 | [C4 model, Simon Brown](https://c4model.com/) | Creator's public overview read; CC BY 4.0 stated | Software abstractions and notation/tool independence; no diagrams copied |
| C4-DEPLOYMENT | [C4 deployment diagram](https://c4model.com/diagrams/deployment) | Primary public indexed text inspected | Deployment/environment distinction |

The OpenAPI/AsyncAPI, ER, ADR, and test links described in the ecosystem reference
are integration recommendations, not claims that those full specifications were
reviewed or that a particular version is supported.

## Vendor patterns

These pages were read as primary documentation of the vendor's own practices,
not as authoritative definitions of the language:

| ID | Source | Distinction retained |
|---|---|---|
| BOC-CAPABILITY | [ADOIT capability modelling](https://docs.boc-group.com/adoit/en/lib_archimate_docs/capability-modelling/) | Flat capabilities are this pattern's choice, not a universal language ban on decomposition |
| BOC-PORTFOLIO | [ADOIT application portfolio management](https://docs.boc-group.com/adoit/en/lib_archimate_docs/application-portfolio-management/) | Responsible/Informed are explicitly vendor-specific relations |
| BOC-DATA | [ADOIT enterprise data model](https://docs.boc-group.com/adoit/en/lib_archimate_docs/enterprise-data-model/) | A deliberately limited conceptual-data view, not a physical schema |
| BOC-API | [ADOIT APIs](https://docs.boc-group.com/adoit/en/lib_archimate_docs/APIs/) | Provider/consumer direction simplifies information transfer; not evidence for all actual requests/responses |

## Community and reference models

| Source | Inspected evidence | Limitation |
|---|---|---|
| [ArchiMate 101](https://archimate-community.pages.opengroup.org/workgroups/archimate-101/) | Public guide, contributor notice and CC BY-SA 4.0 | Community guidance; not endorsed normative text; older vocabulary |
| [ArchiMate Community](https://archimate-community.org/) | Search-indexed primary description of models/patterns and contribution conditions | Direct retrieval returned a JavaScript shell; inspect individual artifacts |
| [GEMMA exported models](https://www.gemmaonline.nl/wiki/DisplayArchiMateExports) | Indexed 2026 export metadata and declared 3.1 edition | Models are not automatically v4; the complete model was not imported |
| [GEMMA model inventory](https://www.gemmaonline.nl/wiki/DisplayArchiMateModels) | Indexed model counts/provenance | A reference-model catalogue, not proof of local applicability |

ArchiSurance access and other tooling projects are documented in the companion
skills. No research conclusion depends on the oversized third-party cookbook:
retrieval exceeded the web tool's content-size limit and its full text was not
analyzed.

## Maintenance rules

Record claim, source, edition/date, inspected section or file, access class, and
the applicable scope. Recheck release-sensitive claims when they matter. Distinguish
a genuine newer release from stale support/exam prose. Do not promote a vendor
convention to a standard rule, or a successful file parse to language conformance.
