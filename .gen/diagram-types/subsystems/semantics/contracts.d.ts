/** Portable semantic values. References use the existing canonical dot-local URI syntax. */
export type AssertionValue = {
    kind: "reference";
    reference: string;
} | {
    kind: "literal";
    value: string | number | boolean;
    datatype?: string;
    language?: string;
    unit?: string;
} | {
    kind: "unknown";
} | {
    kind: "none";
};
/** Conditions change meaning; evidence records support. Neither establishes workflow completion. */
export interface AssertionAnnotation {
    origin?: "authored" | "imported" | "inferred";
    reviewState?: "proposed" | "accepted" | "disputed" | "superseded" | "retracted";
    qualifiers?: readonly {
        predicate: string;
        value: AssertionValue;
    }[];
    evidence?: readonly {
        reference: string;
        locator?: string;
        checksum?: string;
    }[];
    validFrom?: string;
    validUntil?: string;
    recordedAt?: string;
    attributedTo?: string;
    derivedFrom?: readonly string[];
    rule?: {
        id: string;
        version: string;
    };
    reason?: string;
}
/** An independently reviewed claim lives in its canonical memory record, not a graph cache. */
export interface SemanticAssertion {
    id: string;
    subject: string;
    predicate: string;
    object: AssertionValue;
    annotation?: AssertionAnnotation;
}
