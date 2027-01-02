import type { McpServer } from "@modelcontextprotocol/server";
import type { DoctorCheckOptions } from "./doctor/checks.ts";
import type { DoctorProbe } from "./doctor/index.ts";
export interface DoctorToolHostOptions extends Omit<DoctorCheckOptions, "sourceRoot" | "projectRoot"> {
    readonly root: string;
    readonly projectRoot: string;
}
type ProbeLoader = (options: DoctorCheckOptions) => Promise<readonly DoctorProbe[]>;
export declare function registerDoctorTools(server: McpServer, host: DoctorToolHostOptions, load?: ProbeLoader): void;
export {};
