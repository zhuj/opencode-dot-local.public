import type { NotationVocabulary } from "./notation.ts";

export const UNIVERSAL_SYSTEM_ID = "universal";

const sharedNodes = ["concept", "annotation"];
const endpoints = {
  sources: sharedNodes,
  targets: sharedNodes,
  allowSelf: true,
  allowParallel: true,
};

/** Cross-system graph semantics. A reference to a saved view is presentation-owned. */
export const universalVocabulary: NotationVocabulary = {
  id: UNIVERSAL_SYSTEM_ID,
  version: "1.0.0",
  label: "Universal",
  description: "General objects, view references, annotations, and relationships across systems.",
  nodeTypes: [
    { id: "concept", label: "Concept", description: "An object without a system-specific type." },
    {
      id: "annotation",
      label: "Annotation",
      description: "A shared note that can annotate objects in the model.",
      special: "annotation",
      properties: { text: { type: "string", label: "Note" } },
    },
  ],
  edgeTypes: [
    {
      ...endpoints,
      id: "is-the-same",
      label: "Is the same",
      description:
        "Assert that two objects represent the same thing. Equivalence is undirected and transitive; each object is implicitly equivalent to itself.",
      universalKind: "is-the-same",
      allowSelf: false,
      allowParallel: false,
    },
    {
      ...endpoints,
      id: "relates",
      label: "Relates",
      description: "Connect two objects without direction.",
      universalKind: "relates",
    },
    {
      ...endpoints,
      id: "depends-on",
      label: "Depends on",
      description: "Point from an object to its prerequisite.",
      universalKind: "depends-on",
    },
    {
      ...endpoints,
      id: "custom",
      label: "Custom relationship",
      description: "Connect two objects with a verb that describes the relationship.",
      universalKind: "custom",
      properties: { verb: { type: "string", label: "Verb", required: true } },
    },
    {
      ...endpoints,
      id: "annotates",
      label: "Annotates",
      description: "Point from a shared annotation to an object.",
      sources: ["annotation"],
      universalKind: "annotates",
    },
  ],
  constraints: [],
};
