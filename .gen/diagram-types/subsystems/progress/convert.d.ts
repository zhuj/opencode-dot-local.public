/**
 * Conversion engines for legacy Progress artifacts. The native engine
 * (convert-native.ts) rewrites stored work-item `dependsOn: string[]`
 * records; the diagram engine (convert-diagram.ts) converts legacy
 * diagram planning artifacts to native sources. This barrel preserves
 * the single import surface for existing callers.
 */
export * from "./convert-diagram.ts";
export * from "./convert-native.ts";
