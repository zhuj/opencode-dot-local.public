# Data Flow Diagram model vocabulary

Describe how processes transform data and exchange it with external entities or stores. A data flow has at least one Process endpoint and a required, single-line `data` caption of up to 256 characters. It represents data movement, not execution order.

`vocabulary.ts` owns the model-local types, field help and endpoint rules; `validation.ts` checks the caption. The diagram pack supplies context, overview and detail presets. These do not enforce decomposition or balancing across views, and DFD model elements are not native dot-local objects.
