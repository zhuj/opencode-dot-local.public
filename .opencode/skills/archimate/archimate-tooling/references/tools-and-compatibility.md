# Tools and compatibility

Research checked 2026-11-27. These are project-reported capabilities, not an endorsement or a certification assessment. Re-check release notes and installed builds before relying on a newer feature. Sources are in [sources.md](sources.md).

## Selection table

| Tool | Useful role | Verified boundary | Source/license |
|---|---|---|---|
| Archi | Desktop model authoring, review, native persistence, exchange and reporting | Live download page: 5.12.0, 2026-11-23; explicitly ArchiMate 3.2 | T1, T2, T22; MIT project |
| jArchi | JavaScript queries, controlled batch edits, model-driven reports | Operates inside Archi; semantic support follows installed Archi and API version | T3, T4; MIT source; ready-built distribution has separate contribution arrangements |
| coArchi | Collaboration on Archi models through Git | Pin plugin and repository format; old/new coArchi formats are not interchangeable by assumption | T5; MIT source |
| coArchi2 | Newer collaboration implementation to evaluate | Repository currently says work in progress and not for production; verify again before adoption | T6; MIT source |
| PlantUML ArchiMate macros | Text-based rendered views for documentation | Macros render shapes and relationships; do not infer metamodel validation or native v4 support | T7, T8 |
| pyArchimate | Python batch model generation, import/export, queries | Project advertises ArchiMate 3.x, Exchange/native read-write and CSV write; no verified v4 support | T9; GPL-3.0 |
| Linked.Archi | Experiment with RDF knowledge graphs, queries, provenance and SHACL rules | Independent project's v3/v4 mappings and validation assets; not normative Open Group schemas or proven certification | T10, T11 |

Product major numbers are unrelated to language editions: Archi 5.x is not “ArchiMate 5”; a commercial product “version 4” can support ArchiMate 3.1. For a certification claim, look up the exact product and language version in the official register (T12).

## Archi and jArchi

Archi's native file is a repository artifact; individual diagram objects reference the semantic model. Use the installed validator after imports and inspect its issue categories. Unused elements or repeated names can be deliberate; do not delete them automatically. [T2]

jArchi's documented relationship permission query is:

```javascript
var permitted = $.model.isAllowedRelationship(
  "assignment-relationship", "business-actor", "business-role"
);
console.log(permitted);
```

It consults the installed tool's relationship rules. It does not establish why the relation is architecturally appropriate, prove derived paths, or validate v4 in a 3.2 tool. Use the selected current model explicitly; inspect IDs and counts before destructive scripts. [T4]

## Archi CLI

Check available providers on the actual installation; plugins can add commands. The following patterns are documented by the project (T13):

```bash
Archi -application com.archimatetool.commandline.app -consoleLog -nosplash --help
Archi -application com.archimatetool.commandline.app -consoleLog -nosplash --abortOnException --loadModel /work/source.archimate --xmlexchange.export /work/out/model.xml
Archi -application com.archimatetool.commandline.app -consoleLog -nosplash --abortOnException --xmlexchange.import /work/in/model.xml --saveModel /work/out/imported.archimate
```

These are command templates, not proof that Archi is installed or an import succeeded. Linux automation may still require GTK/display support; use the project's documented headless setup when needed. CLI provider priorities determine operation order, so do not build a workflow around textual option order. Retain logs and compare the saved output. [T13]

## PlantUML

Use the bundled standard library (`!include <archimate/Archimate>`) for a reproducible local diagram. Preserve aliases as stable view identifiers. Distinguish layout direction from semantic source/target; changing a `_Up`/`_Down` macro is a layout instruction, not a reason to reverse a relationship. Verify the actual expanded macro/rendered arrow. The included `.puml` uses established 3.x macros; do not relabel it v4 without checking the new notation and types. [T7, T8]

Keep semantic records elsewhere when cross-view reuse, impact queries, or controlled exchange matters. A rendered diagram cannot demonstrate repository completeness.

## Libraries and graph projects

For pyArchimate, pin a release and run representative read-write tests before processing real models. Its README mixes evolving layout/SVG features with older limitations; consult the code/API for the selected release. Do not treat a library's self-reported compliance as an independent conformance result. [T9]

Linked.Archi describes OWL/RDF vocabularies, SPARQL queries and SHACL validation, with separate ArchiMate 3.2/4 assets. Its qualified relationship pattern can preserve relation identity and provenance. Evaluate conversion fidelity and validation scope on a sample; graph rules can encode team policy as well as language constraints, and those are different claims. Do not promote its inferred mappings to normative ArchiMate rules. [T10, T11]

## Reference models to study

The Open Group-hosted ArchiMate Community provides model sharing and a patterns area. Check each artifact's edition, license and review status; general community content is not automatically normative. GEMMA is a maintained municipal reference architecture with native collaboration and Exchange downloads; its visible 2026 exports retain a 3.1 profile. Use it to study repository conventions and reuse, not as a v4 conformance test. The old `archimatetool/ArchiModels` repository is archived and explicitly outdated. [T14–T17]
