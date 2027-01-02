# Choose a hierarchy

Name the reader and the decision first. Give each saved view a question, a stable ID, an explicit membership rule and one navigation parent where supported. Start with one small overview. Prefer the shallowest structure that lets the reader find a fact without losing its context.

| Question | Candidate view | Stop expanding when |
| --- | --- | --- |
| Why are we doing this? | Project, goal and selected features | The purpose and next navigation choices are clear. |
| Which obligations does this feature address? | Feature and its scoped requirements | Every shown link is supported by the source. |
| What happens in this case? | Scenario, actors and behavior | The trigger, outcome and relevant exceptions can be followed. |
| How would we verify it? | Criterion, scenario and test definition | The reader can identify the intended check and any evidence gap. |

Do not create all four levels by default. If several features use the same scenario, reference its existing detail view from the relevant contexts instead of creating multiple competing copies. Put a detail under the branch where readers will look for the narrower question. This does not establish a semantic dependency. Compare [membership and traces](membership-and-traces.md) before reparenting a view.
