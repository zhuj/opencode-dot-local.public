import type { EmbeddingConfig, EmbeddingProvider } from "../types.ts";
export type OpenAIEmbeddingConfig = Extract<EmbeddingConfig, {
    provider: "openai";
}>;
export type EmbeddingFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
export interface OpenAIProviderDependencies {
    readonly fetch?: EmbeddingFetch;
    readonly apiKey?: () => string | undefined;
}
export declare class OpenAIEmbeddingProvider implements EmbeddingProvider {
    private readonly config;
    readonly dimensions: number;
    readonly fingerprint: string;
    private readonly fetcher;
    private readonly resolveApiKey;
    private readonly requiresApiKey;
    private readonly lifetime;
    private readonly active;
    constructor(config: OpenAIEmbeddingConfig, dependencies?: OpenAIProviderDependencies);
    embed(texts: readonly string[], purpose: "query" | "document", signal?: AbortSignal): Promise<readonly Float32Array[]>;
    private run;
    private request;
    close(): Promise<void>;
}
