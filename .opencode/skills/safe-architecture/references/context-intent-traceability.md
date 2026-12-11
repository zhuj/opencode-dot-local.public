# Context, intent, and traceability

## Contents

- Official anchors
- Discover the operating context
- Keep fixed and variable intent distinct
- Build useful traceability
- Read and maintain the knowledge
- Apply proportional detail

## Official anchors

Solution Context addresses the environment in which the solution must work. Solution Intent records current and intended behavior/design and can include fixed and variable specifications, decisions, models, tests, and traceability. Sources: [A05](sources.md#a05), [A02](sources.md#a02).

The information structures below are original implementation suggestions. Solution intent is a knowledge responsibility; it does not require one monolithic document or a specific software product.

## Discover the operating context

Identify users and operators, their tasks, surrounding systems, deployment locations, connectivity, physical conditions, support arrangements, and external constraints. Include conditions that differ from a developer's environment.

Observe at least one important end-to-end workflow or inspect credible evidence of it. Ask where the solution is installed, how it is upgraded, who supports failure, which data it can trust, and what happens when a dependency is absent.

Separate what the team controls from what it must accommodate. A third-party rate limit, a factory maintenance window, or a device's power budget changes design choices. Record the evidence source and how often it needs refreshing.

A context review should reveal constraints on delivery and operation as well as functional requirements. Source anchor: [A05](sources.md#a05). The review questions are practical synthesis.

## Keep fixed and variable intent distinct

| Classification | Meaning in the working record | Treatment |
| --- | --- | --- |
| Fixed constraint | A requirement or established behavior that the team cannot change unilaterally | Record source, authority, verification, and change route |
| Variable specification | A choice or assumption still open to learning | Record alternatives, experiment, and decision timing |
| Current behavior | What the implemented system demonstrably does | Link configuration and observed evidence |
| Intended behavior | What an accepted or proposed change aims to establish | Link status, delivery work, and confirmation |

Fixed does not mean eternally unchangeable; it means its change needs the appropriate authority and evidence. Variable does not mean unimportant; unresolved choices can carry major risk.

Keep the difference visible during planning. Do not present an exploration assumption as a supplier contract or an accepted user requirement. Preserve uncertainty until evidence or an authorized decision resolves it. Official concept anchor: [A02](sources.md#a02).

## Build useful traceability

Create stable identifiers for the artifacts that matter. Link intent to a delivered configuration and to the evidence that supports a claim. Favor meaningful relationship types such as “constrains,” “implemented by,” “verified by,” “observed in,” and “supersedes.”

A useful navigation chain is: outcome or need → behavior/quality scenario → decision/interface/component → delivery work → test or review evidence → released configuration → operational observation. This is an original search aid, not a compulsory one-parent hierarchy.

Relationships are often many-to-many. Several stories may implement one quality scenario; one contract test may support multiple features. Do not force every local requirement into a portfolio epic when no such strategic initiative exists. Sources for requirements and traceability anchors: [A11](sources.md#a11), [A02](sources.md#a02).

Record test results against the relevant version, environment, inputs, and limitations. A link to a test definition is not proof the test passed against the release being discussed. A passing result does not prove a broader property than the test exercised.

## Read and maintain the knowledge

When reading an unfamiliar repository, start with the context and major decisions, then follow links into code, contracts, tests, and operational evidence. Mark broken or stale relationships that affect a conclusion.

Assign stewardship for cross-team interfaces and shared models. Update related intent when code changes material behavior. Use automation for stable links and reproducible evidence where it saves effort, and manual review where interpretation matters.

For an older system with missing documentation, distinguish observed structure from inferred intent. Reconstruct a useful baseline incrementally. Do not create false precision or fabricate an original approval date.

## Apply proportional detail

A small internal service may need a context diagram, a few quality scenarios, interface contracts, and selective decisions. A large system may need formal baselines, multi-domain models, and richer evidence.

Choose detail according to decisions, consequences, and explicit obligations. Documentation volume is not an assurance measure. Make information easy to answer: what is this for, what constrains it, why was it chosen, how is it verified, and which version is in operation? Sources: [A01](sources.md#a01), [A09](sources.md#a09).
