# Roles, capability coverage and culture

## Contents

- Team and ART responsibilities
- AI Value Architect
- Local decision design
- Human capability and improvement

## Team and ART responsibilities

**Official baseline.** AI-Native Teams combine Product, Builder, Domain Expert and AI capabilities. They use flow-oriented alignment, sensing and response, within ART-level synchronization. The team-size guidance is typical, not an instruction to remove people. AI contributes execution and analysis; people retain responsibility for quality and decisions. [A07](sources.md#a07)

AI-Native ARTs coordinate teams around one or more products. Their purpose includes alignment, shared learning, technical coherence, common AI capabilities and responsible operation. The framework preserves human accountability for product direction and significant decisions. [A08](sources.md#a08)

**Original design method.** Map capabilities onto people before assigning new titles. A small team can cover several capabilities through one person, but cannot eliminate a capability merely by combining job titles. Record dependencies on specialists outside the team and how quickly they can respond. An external reviewer with a two-week queue is a real constraint, not an invisible shared service.

Use the following practical capability questions:

| Capability | Evidence that it is covered |
| --- | --- |
| Product | Someone understands the customer, chooses among problems and owns outcome interpretation |
| Builder | Someone can integrate, verify, deploy and maintain the actual system, including generated components |
| Domain | Someone can detect plausible but consequential domain errors and explain context-specific exceptions |
| AI | Approved tools and bounded workflows can perform the delegated work; people understand their limits |

Do not assume that using a model supplies missing product or domain expertise. Models can help investigate uncertainty, but accountable humans decide whether the evidence is adequate.

## AI Value Architect

**Official role.** The AI Value Architect helps teams and ARTs realize value from AI through coaching, better workflows, connecting business and technology, supporting AI solution development and outcome measurement. The role can support a team, several teams, a solution or an ART. Existing coaches, product practitioners or architects may transition into it; it is not simply another name for the model developer. [A09](sources.md#a09), [A22](sources.md#a22)

**Original working agreement.** Agree the role's scope, time allocation and interfaces. Typical useful outputs are a prioritized workflow improvement backlog, evidence from tool experiments, a capability-development plan, and resolved gaps between prototype, operation and adoption. Avoid creating a single approver for every prompt or a central team that must implement all local AI work.

Distinguish the AI Value Architect from the System Architect. One focuses on enabling effective AI adoption and value across the system of work; the other retains the relevant technical architecture responsibilities. A person may cover both where competent and available, but write the two responsibilities explicitly.

## Local decision design

This table is an original operating-agreement template, not a mandatory SAFe RACI. Adapt names and authority to the organization. Portfolio Leadership combines business, technology and finance perspectives; AI governance also involves portfolio support structures. [A34](sources.md#a34), [A13](sources.md#a13)

| Decision | Accountable human function | Required contribution | Agent contribution |
| --- | --- | --- | --- |
| Which customer outcome to pursue | Product/business authority at the relevant level | Customer evidence, strategic intent, economics | Summarize evidence and compare options |
| Whether an experiment is worth funding | Delegated investment owner | Hypothesis, uncertainty, time and cost bounds | Prepare scenarios with assumptions |
| Whether data is fit and permitted | Data owner/steward | Provenance, access rights, quality, retention | Profile/classify under authorized access |
| Whether a solution is technically fit | Engineering/architecture owner | Tests, integration, operations and failure evidence | Generate candidates and run permitted checks |
| Whether a material risk is acceptable | Authorized risk/business owner | Severity, controls, residual risk and alternatives | Assemble evidence; never self-authorize |
| Whether to release or roll back | Named release/operations authority | Acceptance evidence, customer impact and recovery | Execute only within the approved action boundary |

Specify delegation scope: product, environment, action, duration and revocation. Approval of one prototype does not authorize unrestricted production actions. Preserve the organization's established authority and the current user's authorization rather than inventing a new approval bureaucracy.

## Human capability and improvement

**Official grounding.** Building an AI organization spans employee capability and AI-enabled products, supported by leadership, data, infrastructure and responsible use. Human-centric AI guidance emphasizes learning, judgment and augmentation. [A19](sources.md#a19), [A20](sources.md#a20)

**Original management practices.** Provide practice time on representative tasks, access to approved tools, examples of good evaluation, and a path to ask for specialist help. Let people report failed experiments and unsafe behavior without rewarding concealment. Evaluate the workflow's overall result rather than ranking individuals by AI utilization.

When a tool saves effort, decide how the capacity will be reinvested: customer research, accessibility, debt reduction, experimentation or another explicit outcome. Do not pre-announce a capacity multiplier that the team has not demonstrated. Review effects on cognitive load, interruptions and correction work along with cycle time.

Keep change local and observable: a hypothesis, a short trial, paired human review, a comparison against baseline and a decision to retain, modify or retire the practice. Share successful patterns with evidence and limits so another team can judge whether they apply.
