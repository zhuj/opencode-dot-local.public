# Validation with explicit scope

## Four levels

| Level | Evidence | What a pass does not prove |
|---|---|---|
| Structural preflight | Readable supported XML; covered IDs and references resolve | Complete schema or metamodel validity |
| Pinned XSD | Selected local schema accepts the document | Relationship permission, derivation semantics, or architecture quality |
| Language/tool validation | Exact edition's element/relationship rules and notation checked | Stakeholder intent, observed truth, or completeness |
| Architecture review | Claims, assumptions, concerns, options and decisions inspected | That unobserved future behavior is guaranteed |

Report each result separately. A failed or unrun higher level does not disappear because a lower level passed.

## Bundled checker

Run from the resolved skill base:

```bash
python3 scripts/exchange_check.py /work/model.xml
python3 scripts/exchange_check.py /work/model.xml --warnings-as-errors
python3 -B scripts/test_exchange_check.py
```

The JSON report identifies its scope and has `xsd_validated: false` and `metamodel_validated: false`. Exit code `0` means no covered structural errors; `1` means covered errors, or warnings when the strict flag is requested; `2` means unsupported input, XML/IO failure, or the configured size limit. The default input limit is 64 MiB and can be changed with `--max-mib`. No files are written.

Covered checks: supported namespace/root, required IDs for the inspected objects, duplicate identifiers, element/relationship type presence, relationship endpoint references, covered reference attributes/elements, diagram connection endpoints within the same view, and required references for basic typed diagram occurrences. Diagram/semantic endpoint disagreement produces a review warning because notation and tool handling require interpretation. Names that repeat are not automatically duplicate identities.

Limitations: no XSD validation, enumeration/multiplicity checks, datatype validation, all possible extension references, relationship permission matrix, junction evaluation, derivation calculus, containment semantics, language-edition inference, visual layout assessment or native Archi parsing. Foreign-namespace extensions are not interpreted. Unknown type names are not rejected by this checker; the XSD/metamodel stages own that decision. These boundaries keep the checker useful without falsely certifying a model.

DTD declarations are rejected by an encoding-aware XML parser callback, including UTF-16 input. The script does not retrieve a schema or resolve external entities. Treat a rejected file as a reportable input problem; do not disable the guard to inspect it.

## Pinned local schemas

Acquire the official schema package for the agreed exchange profile through its official distribution, or preserve the exact schema shipped by the chosen importer. Record origin, revision and checksums. Keep included/imported schemas local and configure the validator with network access disabled. Missing imports, such as `xml.xsd`, are validation setup failures, not evidence the model is invalid. [T18, T19]

The Archi repository's `org.opengroup.archimate.xmlexchange/xsd/` directory contains Model, View, Diagram, Dublin Core and XML namespace schemas. They are implementation-shipped copies. Do not silently treat these 3.1 files as a new v4 exchange package. [T18, T19]

## Installed tool checks

Archi's validator reports relationship, nesting, viewpoint and other modeling issues. Record which checks were enabled. Some findings are warnings that need context: an unused concept can be an intentionally maintained inventory item. [T2]

jArchi `$.model.isAllowedRelationship(...)` provides a focused query against the installed metamodel (see tools reference, T4). A `true` result for one triple does not validate a whole model; junction rules, inferred relations, consistency across views and evidence remain separate checks.

## Acceptance record

Return file/profile, counts, exact validator versions, commands actually run, findings with object IDs, unresolved warnings and conversion losses. Keep standards violations, tool limitations, organization modeling conventions and uncertain architecture facts in separate fields. If the receiving application is unavailable, state “import not executed” and provide the artifact and checks that were possible.
