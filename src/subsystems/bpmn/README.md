# BPMN model vocabulary

Use sequence flows within one Process or Sub-Process and message flows between participants. Set the Process, Participant and Lane references on flow elements as needed; a Boundary Event references its attached activity. The vocabulary includes field help and section links to OMG BPMN 2.0.2.

`vocabulary.ts` defines the model types and endpoints; `validation.ts` checks references, process scopes and connection rules. These use model-local IDs, not native dot-local objects. The BPMN diagram pack adds styling and view presets without defining a second vocabulary.
