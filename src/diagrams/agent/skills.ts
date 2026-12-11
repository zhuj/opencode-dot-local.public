import { createHash } from "node:crypto";
import type { Dirent } from "node:fs";
import { constants } from "node:fs";
import { open, readdir, realpath } from "node:fs/promises";
import path from "node:path";
import { parseDocument } from "yaml";
import { readBoundedUtf8File } from "./bounded-file.ts";
import { AgentError, type AgentProfile, type AgentSkill } from "./contracts.ts";
import { parseJsonc } from "./native-mcp.ts";

const MAX_SKILL_BYTES = 128 * 1024;
const MAX_SKILLS = 256;
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const inside = (root: string, file: string) => file === root || file.startsWith(root + path.sep);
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

async function readBoundedSkill(root: string, source: string, file: string): Promise<string> {
  const canonical = await realpath(file);
  if (!inside(root, canonical) || !inside(source, canonical))
    throw new Error("Skill path leaves its admitted source.");
  const handle = await open(canonical, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > MAX_SKILL_BYTES)
      throw new Error("Skill exceeds its size budget.");
    const buffer = Buffer.alloc(MAX_SKILL_BYTES + 1);
    // DIA-08: loop on the already-confined handle until EOF so a short
    // read cannot silently truncate the skill (or its fingerprint).
    let size = 0;
    while (size < buffer.length) {
      const { bytesRead } = await handle.read(buffer, size, buffer.length - size, size);
      if (!bytesRead) break;
      size += bytesRead;
    }
    if (size > MAX_SKILL_BYTES) throw new Error("Skill exceeds its size budget.");
    const after = await realpath(file);
    if (after !== canonical || !inside(root, after))
      throw new Error("Skill source changed while reading.");
    return buffer.subarray(0, size).toString("utf8");
  } finally {
    await handle.close();
  }
}

function metadata(contents: string): { name?: string; description?: string; body: string } {
  if (!contents.startsWith("---\n") && !contents.startsWith("---\r\n")) return { body: contents };
  const match = contents.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/);
  if (!match || Buffer.byteLength(match[1]) > 32 * 1024)
    throw new Error("Invalid skill frontmatter.");
  const document = parseDocument(match[1], {
    uniqueKeys: true,
    merge: false,
    strict: true,
    logLevel: "silent",
  });
  if (document.errors.length || document.warnings.length)
    throw new Error("Invalid skill frontmatter.");
  const parsed = document.toJS({ maxAliasCount: 0 });
  if (!object(parsed)) throw new Error("Skill frontmatter must be an object.");
  return {
    body: match[2],
    ...(typeof parsed.name === "string" ? { name: parsed.name.slice(0, 160) } : {}),
    ...(typeof parsed.description === "string"
      ? { description: parsed.description.slice(0, 4000) }
      : {}),
  };
}

/** Inspect bounded project files only. Native permissions and inherited winners remain runtime-owned. */
export async function scanProjectSkills(
  projectRoot: string,
  options: ProjectSkillOptions = {},
): Promise<ProjectSkillCatalog> {
  const root = await realpath(projectRoot);
  const env = { ...process.env, ...options.profile?.env };
  const sources = [
    path.join(root, ".agents/skills"),
    path.join(root, ".opencode/skill"),
    path.join(root, ".opencode/skills"),
  ];
  if (
    !["true", "1"].includes(env.OPENCODE_DISABLE_CLAUDE_CODE ?? "") &&
    !["true", "1"].includes(env.OPENCODE_DISABLE_CLAUDE_CODE_SKILLS ?? "")
  )
    sources.unshift(path.join(root, ".claude/skills"));
  const diagnostics: string[] = [];
  for (const name of [
    "opencode.json",
    "opencode.jsonc",
    ".opencode/opencode.json",
    ".opencode/opencode.jsonc",
  ]) {
    const file = path.join(root, name);
    try {
      const config = parseJsonc(await readBoundedUtf8File(file, 512 * 1024));
      if (!object(config)) continue;
      const configured = Array.isArray(config.skills)
        ? config.skills
        : object(config.skills) && Array.isArray(config.skills.paths)
          ? config.skills.paths
          : [];
      for (const source of configured) {
        if (
          typeof source !== "string" ||
          /^https?:/.test(source) ||
          source.startsWith("~") ||
          source.includes("{")
        ) {
          diagnostics.push(
            "A configured skill source needs native resolution and was not read by the editor.",
          );
          continue;
        }
        const resolved = path.resolve(root, source);
        if (!inside(root, resolved)) {
          diagnostics.push(
            "A configured skill source lies outside the project and was not read by the editor.",
          );
          continue;
        }
        sources.push(resolved);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        diagnostics.push(`Could not inspect skill configuration: ${name}.`);
    }
  }
  const skills: ProjectSkill[] = [];
  let examined = 0;
  let bytes = 0;
  const files = new Set<string>();
  for (const sourcePath of [...new Set(sources)].slice(0, 32)) {
    let source: string;
    try {
      source = await realpath(sourcePath);
      if (!inside(root, source)) {
        diagnostics.push("A skill source symlink leaves the project.");
        continue;
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        diagnostics.push("A skill source could not be opened.");
      continue;
    }
    const pending = [{ directory: source, depth: 0 }];
    while (
      pending.length &&
      skills.length < MAX_SKILLS &&
      examined < 4096 &&
      bytes <= 4 * 1024 * 1024
    ) {
      const { directory, depth } = pending.shift()!;
      let entries: Dirent[];
      try {
        entries = (await readdir(directory, { withFileTypes: true })).sort((a, b) =>
          a.name.localeCompare(b.name),
        );
      } catch {
        diagnostics.push(`Skill directory could not be read: ${path.relative(root, directory)}.`);
        continue;
      }
      const skillFile = entries.find((entry) => entry.isFile() && entry.name === "SKILL.md");
      const candidates = skillFile
        ? [skillFile]
        : depth === 0
          ? entries.filter(
              (entry) =>
                entry.isFile() && !entry.name.startsWith(".") && entry.name.endsWith(".md"),
            )
          : [];
      for (const entry of candidates) {
        const file = path.join(directory, entry.name);
        if (files.has(file) || skills.length >= MAX_SKILLS) continue;
        files.add(file);
        try {
          const contents = await readBoundedSkill(root, source, file);
          bytes += Buffer.byteLength(contents);
          if (bytes > 4 * 1024 * 1024) {
            diagnostics.push("Project skills exceeded the aggregate content budget.");
            break;
          }
          const meta = metadata(contents);
          const pathId =
            entry.name === "SKILL.md" ? path.basename(directory) : entry.name.slice(0, -3);
          const runtimeId = options.major === 1 && meta.name ? meta.name : pathId;
          const relative = path.relative(root, file).split(path.sep).join("/");
          skills.push({
            id: `skill-${createHash("sha256").update(relative).digest("hex").slice(0, 24)}`,
            name: meta.name || pathId,
            description: meta.description,
            source: relative,
            status: "local_unverified",
            runtimeId,
            runtimeIdentityVerified: false,
            fingerprint: createHash("sha256").update(contents).digest("hex"),
            digest: createHash("sha256").update(meta.body).digest("hex"),
            ...(options.includeContent ? { content: meta.body } : {}),
          });
        } catch {
          diagnostics.push(`Skill could not be read or parsed: ${path.relative(root, file)}.`);
        }
      }
      examined += entries.length;
      if (!skillFile && depth < 6)
        for (const entry of entries) {
          if (entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules")
            pending.push({ directory: path.join(directory, entry.name), depth: depth + 1 });
        }
    }
  }
  // Only local duplicates are marked. Configured/global/native policy may choose
  // another winner, so even the last local entry is not described as loaded.
  const localWinner = new Map<string, ProjectSkill>();
  for (const skill of skills) {
    const previous = localWinner.get(skill.runtimeId);
    if (previous) previous.status = "shadowed_local";
    localWinner.set(skill.runtimeId, skill);
  }
  if (skills.length >= MAX_SKILLS || examined >= 4096)
    diagnostics.push("Project skill discovery reached its entry budget.");
  diagnostics.push(
    "The editor catalog contains local project references. Native inherited sources, command collisions, and skill permissions have not been resolved.",
  );
  return { skills, complete: false, diagnostics };
}

export async function discoverProjectSkills(
  projectRoot: string,
  options: ProjectSkillOptions = {},
): Promise<ProjectSkill[]> {
  return (await scanProjectSkills(projectRoot, { ...options, includeContent: false })).skills;
}
export async function loadProjectSkill(
  projectRoot: string,
  id: string,
  options: ProjectSkillOptions = {},
): Promise<ProjectSkill> {
  if (!/^skill-[0-9a-f]{24}$/.test(id))
    throw new AgentError("AGENT_SKILL_NOT_FOUND", "Project skill was not found.", 404);
  const skill = (
    await scanProjectSkills(projectRoot, { ...options, includeContent: true })
  ).skills.find((item) => item.id === id);
  if (!skill)
    throw new AgentError("AGENT_SKILL_NOT_FOUND", "Project skill is no longer available.", 404);
  return skill;
}
