import { fileURLToPath } from "node:url";
import type { ServerExtension } from "@modelcontextprotocol/server";
import {
  SKILLS_EXTENSION_ID,
  type SkillCatalog,
  type SkillFileEntry,
  type SkillFiles,
  SkillsExtension,
} from "@modelcontextprotocol/server/ext/skills";
import { nodeSkillFiles } from "@modelcontextprotocol/server/ext/skills/node";

let catalog: Promise<SkillCatalog> | undefined;

// Group folders organize the checkout, but changing a published skill URI would
// change the identity of both its entry point and every supporting resource.
function publishedGroup(group: string, skill: string): string {
  if (group === "project-workflows") return "";
  if (group === "enterprise-architecture") return skill === "togaf-architecture" ? "" : "archimate";
  if (group === "dot-local-diagrams" || skill === "dot-local-safe") return "dot-local";
  return group;
}

/** Project only the two packaging levels. The SDK still walks each actual skill tree. */
async function publishedFiles(files: SkillFiles): Promise<SkillFiles> {
  const root: SkillFileEntry[] = [];
  const groups = new Map<string, SkillFileEntry[]>([["", root]]);
  const sources = new Map<string, string>();
  for (const group of await files.list("")) {
    if (group.kind !== "directory") continue;
    for (const skill of await files.list(group.name)) {
      if (skill.kind !== "directory") continue;
      const directory = `${group.name}/${skill.name}`;
      // A checkout can retain empty directories from an older layout.
      if (!(await files.list(directory)).some((entry) => entry.name === "SKILL.md")) continue;
      const prefix = publishedGroup(group.name, skill.name);
      const base = prefix ? `${prefix}/${skill.name}` : skill.name;
      if (sources.has(base) || groups.has(base) || sources.has(prefix)) {
        throw new Error(`Conflicting bundled skill path: ${base}`);
      }
      let children = groups.get(prefix);
      if (!children) {
        root.push({ name: prefix, kind: "directory" });
        children = [];
        groups.set(prefix, children);
      }
      children.push(skill);
      sources.set(base, directory);
    }
  }

  function source(path: string): string {
    const [first, second] = path.split("/", 2);
    if (!first) throw new Error("Expected a nonempty bundled skill path.");
    const base = groups.has(first) ? `${first}/${second}` : first;
    const directory = sources.get(base);
    if (!directory) throw new Error(`Unknown bundled skill path: ${path}`);
    return directory + path.slice(base.length);
  }
  return {
    list: async (dir) => groups.get(dir) ?? files.list(source(dir)),
    read: (path) => files.read(source(path)),
  };
}

async function loadBundledSkills(): Promise<SkillCatalog> {
  // The same path works from src/, dist/, and the portable bundle's libs/.
  const root = fileURLToPath(new URL("../skills/", import.meta.url));
  return SkillsExtension.load(await publishedFiles(nodeSkillFiles(root)), { strict: true });
}

/** Serve only the distribution's skills, never the workspace or user's skills. */
export const bundledSkills: ServerExtension = {
  id: SKILLS_EXTENSION_ID,
  async setup(ctx) {
    catalog ??= loadBundledSkills();
    const skills = await catalog;
    skills.setup(ctx);
  },
};
