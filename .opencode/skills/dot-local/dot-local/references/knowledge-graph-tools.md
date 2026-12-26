# Knowledge graph tools

Read this when the request asks for project-wide entities and authored observations or links. The knowledge graph is a bounded projection of structured sources, not a separate graph database, a GLSP view, or proof of an inferred relationship.

| Need | Starting tool |
| --- | --- |
| Browse a page, optionally filtered by exact entity type | `read_graph({entityTypes?, limit?, offset?})` |
| Find entities by text in their name, type or authored observations | `search_nodes({query, limit?, offset?})` |
| Read a known graph identity with its observed incident links | `open_nodes({names})` using exact names from prior results |
| Trace typed native relations from a specific record | `objects_relations({type, id, mode: "neighbors"})` or `mode: "impact"` when available |

Check `dot_local_capabilities` and the live schemas first. Read coverage and truncation metadata before interpreting results. Offset pages are observations, not pinned snapshots; an omitted name, link, or observation is not proof of absence. Similar titles do not identify a record. For authoritative details, re-read the native record by type and ID.

For an authorized graph write, use `create_entities` only for new concepts that should become draft domain memory. Existing names do not merge observations on create. `add_observations` appends authored statements, not verified results. `create_relations` records directed, authored links between existing entities; use explicit verbs and the exact source and target names. Use the owning subsystem instead for typed native relations, lifecycle changes, progress verification, or immutable SAFe observations. Do not use graph mutations or a diagram as a fallback for an unavailable or denied native operation.
