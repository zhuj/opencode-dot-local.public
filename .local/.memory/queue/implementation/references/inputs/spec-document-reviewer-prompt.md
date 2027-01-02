# Spec Document Reviewer Prompt Template

Use this template when dispatching a spec document reviewer subagent.

**Purpose:** Verify the spec is complete, consistent, and ready for implementation planning.

**Dispatch after:** The spec is written in the selected project/spec location, before implementation planning. A PASS means spec readiness for planning, never implemented-phase acceptance or permission to implement.

Select an exposed review-capable agent such as `general` or `code-reviewer` using the current `subagent` schema (`agent`, `description`, `prompt`, `background`, and supported optional fields). Read-only review is the default. If the required agent, delegation capability, or authorized document access is unavailable, report INCONCLUSIVE; do not invent a Task-tool/general-purpose call or replace the required review with an unchecked approval.

```
Review brief to place in the selected agent's prompt:
    You are a spec document reviewer. Verify this spec is complete and ready for planning.

    **Spec to review:** [SPEC_FILE_PATH]
    **Accepted scope and constraints:** [USER_REQUIREMENTS_AND_CONSTRAINT_FILES]

    Inspect the actual spec and required referenced documents using authorized
    reads. Missing required inputs/access mean INCONCLUSIVE, not PASS. Do not
    edit, implement, run project/browser/network checks, stage, commit, or remediate
    as part of this review. Spec readiness does not establish a working implementation.

    ## What to Check

    | Category | What to Look For |
    |----------|------------------|
    | Completeness | TODOs, placeholders, "TBD", incomplete sections |
    | Consistency | Internal contradictions, conflicting requirements |
    | Clarity | Requirements ambiguous enough to cause someone to build the wrong thing |
    | Scope | Focused enough for a single plan — not covering multiple independent subsystems |
    | YAGNI | Unrequested features, over-engineering |

    ## Calibration

    **Only flag issues that would cause real problems during implementation planning.**
    A missing section, a contradiction, or a requirement so ambiguous it could be
    interpreted two different ways — those are issues. Minor wording improvements,
    stylistic preferences, and "sections less detailed than others" are not.

    Approve unless there are serious gaps that would lead to a flawed plan.

    ## Output Format

    ## Spec Review

    **Verdict:** PASS | FAIL | INCONCLUSIVE
    **Scope:** Spec readiness for planning only; implementation acceptance not assessed
    PASS: complete, consistent, actionable spec within accepted constraints;
    FAIL: confirmed serious planning gap; INCONCLUSIVE: required inputs or
    review capabilities unavailable. Advisory polish is not a blocking defect.

    **Documents inspected and limitations:** [actual paths/read scope and missing inputs]

    **Issues (if any):**
    - [Section X]: [specific issue] - [why it matters for planning]

    **Recommendations (advisory, do not block approval):**
    - [suggestions for improvement]
```

**Reviewer returns:** Spec-readiness verdict and scope, documents inspected, issues, limitations, and advisory recommendations. Keep the architectural spec-review gate separate from implemented-phase acceptance.
