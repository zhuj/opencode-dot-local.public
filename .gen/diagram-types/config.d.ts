import { type LoadConfigOptions } from "./lib/config.ts";
import type { FrameworkConfig } from "./lib/types.ts";
/** Application-owned sections stay outside the reusable library's config schema. */
export declare const APPLICATION_CONFIG_SECTIONS: readonly ["progressFiles", "memoryFiles", "memoryReranker", "searchReranker", "garbageCollection", "migration"];
export declare function loadConfig(filename: string, options?: LoadConfigOptions): Promise<FrameworkConfig>;
export declare function loadDefaultConfig(options?: LoadConfigOptions): Promise<FrameworkConfig>;
