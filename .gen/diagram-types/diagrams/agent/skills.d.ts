import { type AgentProfile, type AgentSkill } from "./contracts.ts";
export interface ProjectSkill extends AgentSkill {
    fingerprint: string;
    runtimeId: string;
    runtimeIdentityVerified: false;
    source: string;
    status: "local_unverified" | "shadowed_local";
}
export interface ProjectSkillOptions {
    profile?: AgentProfile;
    major?: 1 | 2;
    includeContent?: boolean;
}
export interface ProjectSkillCatalog {
    skills: ProjectSkill[];
    complete: boolean;
    diagnostics: string[];
}
/** Inspect bounded project files only. Native permissions and inherited winners remain runtime-owned. */
export declare function scanProjectSkills(projectRoot: string, options?: ProjectSkillOptions): Promise<ProjectSkillCatalog>;
export declare function discoverProjectSkills(projectRoot: string, options?: ProjectSkillOptions): Promise<ProjectSkill[]>;
export declare function loadProjectSkill(projectRoot: string, id: string, options?: ProjectSkillOptions): Promise<ProjectSkill>;
