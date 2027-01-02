---
name: dot-local-safe
description: Read or author native dot-local SAFe records, PI context, WSJF, outcomes and observations. Separate hypothetical diagrams from canonical data. For method selection use safe-framework.
metadata:
  cross-skill-refs/requires: "dot-local:safe-framework dot-local:dot-local"
  cross-skill-refs/optional: "dot-local:safe-planning dot-local:safe-portfolio dot-local:safe-architecture dot-local:safe-ai-native dot-local:dot-local-diagrams"
---

# SAFe with dot-local

Load skill `dot-local:safe-framework`, then read `references/version-and-reading.md` from its returned base. Load skill `dot-local:dot-local`, then read `references/access-and-effects.md` from its returned base. Distinguish Core SAFe, AI-Native SAFe and older AI-Empowered guidance. An authored `safe_pi.mode` (`core`, `ai-native` or `hybrid`) describes that record, not organizational adoption or a framework release.

## Route the request

| Intent | Domain skill when available | Dot-local starting point |
| --- | --- | --- |
| PI planning, teams, dates, dependencies, objectives, or ROAM | `dot-local:safe-planning` | `safe_context({projectId})`, `safe_pi_board({piId})`, `safe_validate({piId})` |
| Portfolio, value streams, prioritization | `dot-local:safe-portfolio` | `safe_context({projectId})`; `safe_wsjf({piId, cohort})` only for one comparable cohort |
| Runway, enablers, NFRs and assurance | `dot-local:safe-architecture` | Read canonical Structree decisions, requirements and scenarios, linked work, and `progress_verification({id})` for current criterion evidence |
| AI-Native outcomes, governance, or migration | `dot-local:safe-ai-native` | `safe_context`, `safe_outcome_history({objectiveId})`, and canonical work; do not infer an operating model from a label or tool choice |
| Hypothetical organization or operating-model visualization | `dot-local:dot-local-diagrams` | Inspect the composed `safe` profile and use guarded diagram operations, not native planning writes |

If a specialist is unavailable, use the framework skill for bounded work and state the missing specialist guidance. If the connected host lacks the native SAFe tools, use authorized source reads or prepare an unpersisted recommendation; a diagram is not a substitute for planning evidence. See [native planning and diagram recipes](references/workflows.md) for coverage and write rules.

When the task needs a specific method, read just the applicable resource:

- For objectives, risks or dependencies: Load skill `dot-local:safe-planning`, then read `references/objectives-risks-dependencies.md` from its returned base.
- For prioritization: Load skill `dot-local:safe-portfolio`, then read `references/economics-wsjf.md` from its returned base.
- For runway and enablers: Load skill `dot-local:safe-architecture`, then read `references/runway-and-enablers.md` from its returned base.
- For AI-Native outcome planning: Load skill `dot-local:safe-ai-native`, then read `references/outcome-planning.md` from its returned base.
- For diagram discovery and placement use `dot-local:dot-local-diagrams` when available. Before an authorized model edit: Load skill `dot-local:dot-local-diagrams`, then read `references/changes.md` from its returned base.
