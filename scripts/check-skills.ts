import { access, readdir, readFile, realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { parseDocument } from "yaml";

export interface SkillIssue {
  readonly file: string;
  readonly message: string;
}

export interface SkillCheck {
  readonly skills: number;
  readonly documents: number;
  readonly issues: readonly SkillIssue[];
}

const frontmatter = /^(?:\uFEFF)?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const skillName = /^[a-z\d]+(?:-[a-z\d]+)*$/;

interface SkillEntry {
  readonly name: string;
  readonly path: string;
  readonly requires: readonly string[];
  readonly optional: readonly string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function within(directory: string, path: string): boolean {
  const child = relative(directory, path);
  return child !== ".." && !child.startsWith(`..${sep}`) && !isAbsolute(child);
}

interface MarkdownFile {
  readonly path: string;
  readonly skillDirectory: string | undefined;
}

async function markdownFiles(directory: string, enclosingSkill?: string): Promise<MarkdownFile[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  // The first entrypoint owns its whole subtree, even if its metadata is invalid.
  const skillDirectory =
    enclosingSkill ??
    (entries.some((entry) => entry.isFile() && entry.name === "SKILL.md") ? directory : undefined);
  const files: MarkdownFile[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await markdownFiles(path, skillDirectory)));
    else if (entry.isFile() && entry.name.endsWith(".md")) files.push({ path, skillDirectory });
  }
  return files;
}

function outsideExamples(markdown: string): string {
  const lines: string[] = [];
  let fence: string | undefined;
  for (const line of markdown.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker !== undefined) {
      if (fence === undefined) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = undefined;
      continue;
    }
    if (fence === undefined) lines.push(line);
  }
  return lines.join("\n").replace(/<!--[\s\S]*?-->/g, "");
}

function localLinks(markdown: string): string[] {
  // Inline signatures are not Markdown links. Cross-skill instructions below
  // retain inline code because it carries the registered ID and resource path.
  const text = outsideExamples(markdown).replace(/(`+)[\s\S]*?\1/g, "");
  const destinations = [
    ...Array.from(text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g), (match) => match[1] ?? ""),
    ...Array.from(text.matchAll(/^ {0,3}\[[^\]]+\]:\s*(\S+)/gm), (match) => match[1] ?? ""),
  ];
  return destinations.flatMap((destination) => {
    const value = destination.trim();
    const target = value.startsWith("<")
      ? value.slice(1, value.indexOf(">"))
      : (value.split(/\s/)[0] ?? "");
    if (/^[a-z][a-z\d+.-]*:/i.test(target) || target.startsWith("#")) return [];
    const path = target.split(/[?#]/)[0] ?? "";
    if (path.length === 0) return [];
    try {
      return [decodeURIComponent(path)];
    } catch {
      return [path];
    }
  });
}

function dependencies(
  metadata: unknown,
  kind: "requires" | "optional",
  file: string,
  issues: SkillIssue[],
): string[] {
  if (!isRecord(metadata)) return [];
  const field = `cross-skill-refs/${kind}`;
  const value = metadata[field];
  if (value === undefined) return [];
  if (typeof value !== "string") {
    issues.push({ file, message: `${field} must be a whitespace-separated string of skill IDs.` });
    return [];
  }
  const names = value.trim().length === 0 ? [] : value.trim().split(/\s+/);
  for (const name of names)
    if (name.length > 64 || !skillName.test(name))
      issues.push({ file, message: `Invalid ${field} skill ID: ${name}` });
  if (new Set(names).size !== names.length)
    issues.push({ file, message: `Duplicate skill ID in ${field}.` });
  return [...new Set(names)];
}

async function checkCrossSkillReferences(
  root: string,
  documents: ReadonlyMap<string, string>,
  entries: ReadonlyMap<string, SkillEntry>,
  issues: SkillIssue[],
): Promise<void> {
  for (const entry of entries.values()) {
    const file = relative(root, entry.path);
    for (const name of entry.requires) {
      if (!entries.has(name)) issues.push({ file, message: `Missing required skill: ${name}` });
      if (entry.optional.includes(name))
        issues.push({ file, message: `Skill ${name} is both required and optional.` });
    }
  }

  for (const [path, markdown] of documents) {
    const owner = [...entries.values()].find((entry) => within(dirname(entry.path), path));
    if (owner === undefined) continue;
    const file = relative(root, path);
    const loads = outsideExamples(markdown).matchAll(
      /\bload\s+(?:skill\s+)?`([a-z\d]+(?:-[a-z\d]+)*)`(?:,\s*then\s+read\s+`([^`]+)`\s+from\s+its\s+returned\s+base)?/gi,
    );
    for (const match of loads) {
      const name = match[1];
      if (name === undefined) continue;
      const resource = match[2];
      if (name !== owner.name && ![...owner.requires, ...owner.optional].includes(name))
        issues.push({ file, message: `Undeclared cross-skill dependency: ${name}` });
      const provider = entries.get(name);
      // Optional companions can be absent from an installed subset. Their branch
      // must remain conditional; a present provider's referenced files are checked.
      if (resource === undefined) continue;
      const providerRoot = provider === undefined ? resolve(root, name) : dirname(provider.path);
      const target = resolve(providerRoot, resource);
      if (
        isAbsolute(resource) ||
        /^[a-z][a-z\d+.-]*:/i.test(resource) ||
        resource.includes("\\") ||
        !within(providerRoot, target)
      ) {
        issues.push({
          file,
          message: `Cross-skill resource must stay inside ${name}: ${resource}`,
        });
        continue;
      }
      if (provider === undefined) continue;
      try {
        const [realRoot, realTarget] = await Promise.all([
          realpath(providerRoot),
          realpath(target),
        ]);
        if (!within(realRoot, realTarget))
          issues.push({ file, message: `Cross-skill resource escapes ${name}: ${resource}` });
      } catch {
        issues.push({ file, message: `Missing resource in skill ${name}: ${resource}` });
      }
    }
  }

  const visited = new Set<string>();
  const stack: string[] = [];
  const reported = new Set<string>();
  const visit = (name: string): void => {
    const entry = entries.get(name);
    if (entry === undefined) return;
    const at = stack.indexOf(name);
    if (at !== -1) {
      const cycle = stack.slice(at);
      const key = [...cycle].sort().join(" ");
      if (!reported.has(key)) {
        reported.add(key);
        issues.push({
          file: relative(root, entry.path),
          message: `Required skill dependency cycle: ${[...cycle, name].join(" -> ")}`,
        });
      }
      return;
    }
    if (visited.has(name)) return;
    visited.add(name);
    stack.push(name);
    for (const next of entry.requires) if (entries.has(next)) visit(next);
    stack.pop();
  };
  for (const name of entries.keys()) visit(name);
}

export async function checkSkills(directory: string): Promise<SkillCheck> {
  const root = resolve(directory);
  const files = await markdownFiles(root);
  const issues: SkillIssue[] = [];
  const names = new Map<string, string>();
  const entries = new Map<string, SkillEntry>();
  const documents = new Map<string, string>();
  let skills = 0;
  for (const { path, skillDirectory } of files) {
    const documentDirectory = dirname(path);
    const file = relative(root, path);
    const markdown = await readFile(path, "utf8");
    documents.set(path, markdown);
    if (basename(path) === "SKILL.md") {
      skills += 1;
      const isSkillRoot = documentDirectory !== root && documentDirectory === skillDirectory;
      if (!isSkillRoot)
        issues.push({
          file,
          message: "Nested guides must use REFERENCE.md, not a skill entrypoint.",
        });
      const header = frontmatter.exec(markdown)?.[1];
      if (header === undefined) {
        issues.push({ file, message: "Missing YAML frontmatter." });
      } else {
        const parsed = parseDocument(header, { uniqueKeys: true });
        if (parsed.errors.length > 0) {
          issues.push({ file, message: "Invalid YAML frontmatter." });
        } else {
          let metadata: unknown;
          try {
            metadata = parsed.toJS({ maxAliasCount: 0 });
          } catch {
            issues.push({ file, message: "Frontmatter must not contain YAML aliases." });
          }
          if (typeof metadata !== "object" || metadata === null || Array.isArray(metadata)) {
            issues.push({ file, message: "Frontmatter must be a mapping." });
          } else {
            const fields = metadata as Record<string, unknown>;
            if (fields.metadata !== undefined && !isRecord(fields.metadata))
              issues.push({ file, message: "Skill metadata must be a mapping." });
            const name = fields.name;
            if (typeof name !== "string" || name.length > 64 || !skillName.test(name)) {
              issues.push({
                file,
                message: "Skill name must be a lowercase kebab-case identifier.",
              });
            } else {
              const matchesDirectory = name === basename(documentDirectory);
              if (!matchesDirectory)
                issues.push({ file, message: `Skill name ${name} differs from its directory.` });
              const existing = names.get(name);
              if (existing !== undefined)
                issues.push({
                  file,
                  message: `Duplicate skill name ${name}; also declared by ${existing}.`,
                });
              names.set(name, file);
              const requires = dependencies(fields.metadata, "requires", file, issues);
              const optional = dependencies(fields.metadata, "optional", file, issues);
              if (isSkillRoot && matchesDirectory)
                entries.set(name, { name, path, requires, optional });
            }
            if (typeof fields.description !== "string" || fields.description.trim().length === 0)
              issues.push({
                file,
                message: "A nonempty description is required for skill discovery.",
              });
          }
        }
      }
    }
    for (const link of new Set(localLinks(markdown))) {
      const ownerDirectory =
        skillDirectory ??
        (documentDirectory === root ? root : resolve(root, file.split(sep)[0] ?? ""));
      const target = resolve(documentDirectory, link);
      if (isAbsolute(link) || !within(ownerDirectory, target)) {
        issues.push({
          file,
          message: `Local resource escapes skill; load its owning skill instead: ${link}`,
        });
        continue;
      }
      try {
        await access(target);
        const [realRoot, realTarget] = await Promise.all([
          realpath(ownerDirectory),
          realpath(target),
        ]);
        if (!within(realRoot, realTarget))
          issues.push({ file, message: `Local resource escapes skill through a symlink: ${link}` });
      } catch {
        issues.push({ file, message: `Missing local resource: ${link}` });
      }
    }
  }
  await checkCrossSkillReferences(root, documents, entries, issues);
  if (skills === 0) issues.push({ file: ".", message: "No skill entrypoints found." });
  return { skills, documents: files.length, issues };
}

if (import.meta.main) {
  const directory = process.argv[2] ?? resolve(import.meta.dirname, "../.opencode/skills");
  try {
    const result = await checkSkills(directory);
    for (const issue of result.issues) process.stderr.write(`${issue.file}: ${issue.message}\n`);
    process.stdout.write(
      `Checked ${result.skills} skills and ${result.documents} Markdown files: ${result.issues.length} issues.\n`,
    );
    process.exitCode = result.issues.length === 0 ? 0 : 1;
  } catch (error) {
    process.stderr.write(`Skill validation failed: ${String(error)}\n`);
    process.exitCode = 1;
  }
}
