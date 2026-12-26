# Read, explain, review, and analyze

## Contents

- Evidence routes
- Four-pass reading
- Separate review questions
- Analysis recipes
- Images and incomplete models
- Findings and walkthroughs

## Evidence routes

This is an original review procedure. Use the vocabulary in
[element selection](element-selection.md), [relationship semantics](relationship-semantics.md),
and the boundaries in [language versions](language-versions.md).

| Input | First operation | Can establish | Qualify |
|---|---|---|---|
| Native model | Inventory IDs, relations, properties, views | Repository content and explicit assertions | Tool extensions and real-world truth |
| Exchange XML | Inspect namespaces/metadata, then references/types | Serialized graph and views present | Native features lost; language claims |
| Screenshot/PDF | Read legend; transcribe visible nodes/edges | Visible propositions and presentation | Hidden edges, exact IDs, ambiguous glyphs |
| Diagram-as-code | Inspect include/library version and macros | Source labels and renderer instructions | Model repository versus drawing |
| Prose/notes | Extract identities and claims with source locations | What participants stated | Conflicting terms and informal relations |
| Code/config | Inspect components, interfaces, deployment evidence | Technical structures in that snapshot | Business purpose and full runtime landscape |

Prefer the underlying model for formal conclusions. When only an image exists,
provide the useful reading and identify precisely what the image cannot establish.

## Four-pass reading

### 1. Orient

Start with the view's subject and question, not a recital of every type. State
audience, architecture state/date, organizational/system boundary, external
parties, language/legend, and granularity. If unknown, retain that uncertainty.

### 2. Extract assertions

| Item | Capture |
|---|---|
| Concept | ID, label, type, state, transcription confidence |
| Relationship | ID, source, kind, target, label, access/influence attributes |
| Evidence | File/view/page/location; statement versus inference |
| Presentation | Nesting, repeated appearances, hidden endpoints, legend |

Temporary transcription IDs are acceptable for an image if distinguished from
repository IDs. Read important edges as propositions. At crossings, resolve
endpoints before constructing a narrative. Say when an arrowhead is ambiguous.

### 3. Explain the architecture

Follow the parts actually supported by evidence:

1. What outcome or concern motivates it?
2. What service/capability addresses that concern, and who benefits?
3. What behavior supplies the result, and who/what performs it?
4. Which information is used or produced?
5. Which application/technology structures support it?
6. Which transition changes those statements?

This is a reading order, not a mandatory six-edge path. Do not invent motivation
or migration concepts when a view describes only applications.

### 4. Explain implications

“X serves Y” is a model assertion. “Changing X may affect Y” is an impact
hypothesis. “X is a single point of failure” needs evidence about failure modes,
redundancy, alternatives, and operating state. Keep these claim strengths distinct.

## Separate review questions

| Review | Question | Useful evidence | Example finding |
|---|---|---|---|
| Identity/integrity | Are IDs and references consistent? | Parser/reference checks | A view node refers to an absent element |
| Serialization | Does the file meet its format/schema? | Named schema and parser output | Unsupported attribute |
| Language | Are typed edges and derivations legal in this edition? | Matching rule source/validator | Disallowed endpoint combination |
| Meaning | Does the model express the intended architecture? | Definitions and owner/implementation evidence | Service used to mean its API entry point |
| Consistency | Do views/states agree about shared identities? | Cross-view/state comparison | Same target component both active and retired |
| Purpose coverage | Can the question be answered? | Concern-to-evidence mapping | Retirement lacks consumer/retention evidence |
| Communication | Can the audience interpret the view? | Reader walkthrough | Color alone distinguishes architecture states |
| Decision quality | Are options and consequences considered? | Decision record/scenario evidence | Preferred option lacks tradeoff rationale |

Completeness is question-specific. A motivation view need not show deployment.
An inventory can contain isolated entries with dependencies still unknown.
Do not turn that uncertainty into a language violation.

## Analysis recipes

### What is this for?

Locate supplied behavior, consumers, capabilities, requirements, and stakeholder
concerns where recorded. Return explanatory paths with IDs and each relation's
meaning. When a link is missing, say where the purpose trace ends. A component's
name is not verified business rationale.

### What breaks if we remove this?

Define state, timing, removal scope, and replacement assumptions. Separate direct
consumers from possible downstream effects. Inspect information retention,
ownership, jobs, external interfaces, operational dependencies, and alternate
providers. Return each candidate impact with its typed path and confidence.
Confirm consequences with owners or implementation evidence.

### How is this implemented?

Follow meaningful Realization and Assignment paths from abstractions toward
realizers and executors. Include hosting only where relevant and recorded. Keep
logical component, deployment artifact, and deployed instance distinct. Explain
whether a shortcut is explicit, derived by a named rule, or merely hypothesized.

### How is this tested or justified?

Do not invent a universal ArchiMate Test element. Link external test/evidence IDs
through documented properties or a reviewed specialization. Distinguish the
requirement, architectural realizer, and test result. A requirement linked to an
implementation is not thereby verified. Report passed with scope, failed,
untested, or unknown from actual evidence.

### Which applications/capabilities are duplicates?

Compare scope, function, consumers, owner, lifecycle, geography, information, and
constraints. Separate duplicate identities for one thing from intentional
overlapping solutions. Provide candidates and discriminating evidence. Never
merge solely by similar labels.

### Are these data flows safe?

Identify information, transfer direction, trust boundaries, processing purpose,
access intent, and controls. Serving does not enumerate requests and responses.
Link detailed threat analysis and control/test evidence. A control drawn in a
model is not proof of implementation or legal compliance.

### What changed between baseline and target?

Match stable IDs and declared lineage first. Compare types, definitions, endpoints,
critical properties, state, and evidence. Separate semantic change from
label/style/layout change. Classify additions, retirement, replacement,
consolidation, and changed responsibility. Preserve unchanged identities.

### Is the roadmap viable?

Check each transition's achievable state, dependencies, acceptance evidence,
coexistence/data migration, rollback conditions, and decision owner. Distinguish
Work Package, Deliverable, and Plateau. Dates and ordering do not demonstrate
feasibility. Gap analysis remains useful when the selected edition lacks Gap.

### What is the impact of an unverified assumption?

Identify conclusions that depend on it, then compare a credible alternative.
Change one assumption at a time; record the affected paths and decisions. Avoid
inventing numerical probabilities from model connectivity. Request measurements
or analysis appropriate to the decision if quantitative certainty is needed.

## Images and incomplete models

Mark claims `visible`, `inferred`, or `unresolved`. Transcription confidence and
architecture truth are separate. A readable claim can still be wrong.

Read a custom legend or nesting convention before assigning semantics. Without
one, explain plausible readings and ask only for details needed for the decision.
Do not guess cropped labels, off-canvas edges, or type from yellow/blue/green.

Prefer “not shown in this view” to “does not exist.” Distinguish external concepts
from dangling references. Do not assume every diagram describes the current
architecture. Preserve IDs and original labels when translating; translation
does not create a new concept.

## Findings and walkthroughs

Rank findings by consequence for the requested decision:

| Priority | Meaning | Action |
|---|---|---|
| Critical | A central conclusion would likely be materially wrong or unsafe | Resolve before relying on it |
| Major | Central concern cannot be answered or a consequential contradiction exists | Repair or qualify |
| Minor | Reading or maintenance is unnecessarily difficult | Improve with the next agreed edit |
| Observation | Suggestion or unresolved hypothesis | Record without claiming a violation |

For each finding give affected IDs/view, observed evidence, rule or convention,
edition, consequence, proposed correction, confidence, and verification needed.
Separate passed, failed, and not checked. Use [the review template](../assets/model-review.md).

Walk a concrete scenario across views using the same IDs. Include normal behavior,
a relevant failure, and a planned change when warranted. At boundaries, identify
new assumptions and the evidence that could verify them. Stop expanding when the
stakeholder's decision can be made with stated confidence.
