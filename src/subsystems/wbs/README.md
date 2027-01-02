# Work Breakdown Structure model vocabulary

Use `decomposes` to break project scope into phases, deliverables, control accounts and packages. The endpoint rules specify which children each element may have, and the forest constraint allows at most one parent per child with no cycles. Properties describe the WBS dictionary, including scope, ownership and budget where applicable.

`vocabulary.ts` owns the model-local types, constraints, field help and references. The WBS diagram pack adds styling and view presets. WBS model elements are not native dot-local objects.
