import { access, readdir, readFile, realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { parseDocument } from "yaml";

export interface SkillIssue {
  readonly file: string;
  readonly message: string;
}

interface SkillAdvisory extends SkillIssue {
  readonly kind:
    | "entrypoint-size"
    | "discovery-length"
    | "discovery-overlap"
    | "repeated-instructions"
    | "required-chain"
    | "schema-section-size";
}

export interface SkillCheck {
  readonly skills: number;
  readonly documents: number;
  readonly issues: readonly SkillIssue[];
  readonly advisories: readonly SkillAdvisory[];
}

const frontmatter = /^(?:\uFEFF)?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const skillName = /^[a-z\d]+(?:-[a-z\d]+)*$/;
const bundledDirectory = resolve(import.meta.dirname, "../skills");
const localOptionalSkill = "checklist-conventions";

// The repository owns this MCP catalog, so qualified references can be checked offline.
function bundledSkillName(selector: string): string {
  const prefix = "dot-local:";
  return selector.startsWith(prefix) ? selector.slice(prefix.length) : selector;
}

interface SkillEntry {
  readonly name: string;
  readonly path: string;
  readonly description: string;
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
  for (const line of markdown
    .replace(frontmatter, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker !== undefined) {
      if (fence === undefined) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = undefined;
      continue;
    }
    if (fence === undefined) lines.push(line);
  }
  return lines.join("\n");
}

interface LocalLink {
  readonly target: string;
  readonly path: string;
  readonly fragment: string;
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function localLinks(markdown: string): LocalLink[] {
  // Hide inline examples without losing links whose labels contain code.
  const text = outsideExamples(markdown).replace(/(`+)[\s\S]*?\1/g, "");
  const targets = new Set(
    Array.from(
      text.matchAll(
        /\[[^\]]*\]\(\s*(<[^>\n]+>|[^\s)]+)[^)]*\)|^ {0,3}\[[^\]]+\]:[ \t]*(<[^>\n]+>|\S+)/gm,
      ),
      (match) => (match[1] ?? match[2] ?? "").replace(/^<|>$/g, ""),
    ),
  );
  return [...targets].flatMap((target) => {
    if (/^[a-z][a-z\d+.-]*:/i.test(target) || target.startsWith("//")) return [];
    const hash = target.indexOf("#");
    const path = decode((hash === -1 ? target : target.slice(0, hash)).split("?")[0] ?? "");
    const fragment = hash === -1 ? "" : decode(target.slice(hash + 1));
    return path || fragment ? [{ target, path, fragment }] : [];
  });
}

function markdownAnchors(markdown: string): ReadonlySet<string> {
  const anchors = new Set<string>();
  const usedSlugs = new Set<string>();
  const text = outsideExamples(markdown);
  for (const match of text.matchAll(
    /<(?:[a-z][\w-]*)\b[^>]*?\s(?:id|name)=["']([^"']+)["'][^>]*>/gi,
  )) {
    if (match[1]) anchors.add(match[1]);
  }
  for (const match of text.matchAll(
    /^ {0,3}#{1,6}[ \t]+(.+?)\s*$|^ {0,3}([^\s#<>][^\n]*)\n {0,3}(?:=+|-+)[ \t]*$/gm,
  )) {
    const title = match[1] ?? match[2] ?? "";
    const slug = title
      .replace(/[ \t]+#+$/, "")
      .replace(/(`+)[^\n]*?\1|<[^>]+>/g, (match, delimiter) => (delimiter ? match : ""))
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/&amp;/gi, "&")
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}_\s-]/gu, "")
      .replace(/ /g, "-");
    if (!slug) continue;
    let unique = slug;
    for (let suffix = 1; usedSlugs.has(unique); suffix += 1) unique = `${slug}-${suffix}`;
    usedSlugs.add(unique);
    anchors.add(unique);
  }
  return anchors;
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
  const valid = names.filter((selector) => {
    if (validSkillSelector(selector)) return true;
    issues.push({ file, message: `Invalid ${field} skill ID: ${selector}` });
    return false;
  });
  if (new Set(valid.map(bundledSkillName)).size !== valid.length)
    issues.push({ file, message: `Duplicate skill ID in ${field}.` });
  return [...new Set(valid)];
}

function validSkillSelector(selector: string): boolean {
  const name = bundledSkillName(selector);
  return name.length <= 64 && skillName.test(name);
}

function checkRegisteredSkill(
  selector: string,
  entries: ReadonlyMap<string, SkillEntry>,
  file: string,
  issues: SkillIssue[],
  optional: boolean,
): void {
  const name = bundledSkillName(selector);
  if (selector === localOptionalSkill && optional) return;
  if (!entries.has(name)) {
    if (optional) issues.push({ file, message: `Unknown registered skill: ${selector}` });
  } else if (selector === name) {
    issues.push({
      file,
      message: `Expected registered skill ID dot-local:${name}, got ${selector}.`,
    });
  }
}

async function checkCrossSkillReferences(
  root: string,
  documents: ReadonlyMap<string, string>,
  entries: ReadonlyMap<string, SkillEntry>,
  issues: SkillIssue[],
  bundled: boolean,
): Promise<void> {
  for (const entry of entries.values()) {
    const file = relative(root, entry.path);
    const optionalNames = new Set(entry.optional.map(bundledSkillName));
    if (bundled) {
      for (const selector of entry.requires)
        checkRegisteredSkill(selector, entries, file, issues, false);
      for (const selector of entry.optional)
        checkRegisteredSkill(selector, entries, file, issues, true);
    }
    for (const selector of entry.requires) {
      const name = bundledSkillName(selector);
      if (!entries.has(name)) issues.push({ file, message: `Missing required skill: ${selector}` });
      if (optionalNames.has(name))
        issues.push({ file, message: `Skill ${selector} is both required and optional.` });
    }
  }

  for (const [path, markdown] of documents) {
    const owner = [...entries.values()].find((entry) => within(dirname(entry.path), path));
    if (owner === undefined) continue;
    const file = relative(root, path);
    const loads = outsideExamples(markdown).matchAll(
      /\bload\s+(?:(?:(?:the\s+)?companion\s+)?skill\s+)?`([^`\r\n]*)`(?:,\s*then\s+read\s+`([^`]+)`\s+from\s+its\s+returned\s+base)?/gi,
    );
    for (const match of loads) {
      const selector = match[1];
      if (selector === undefined) continue;
      if (!validSkillSelector(selector)) {
        // A bare “load” can refer to an ordinary path or tool argument.
        if (/^load\s+(?:(?:the\s+)?companion\s+)?skill\b/i.test(match[0]))
          issues.push({ file, message: `Invalid loaded skill ID: ${selector}` });
        continue;
      }
      const name = bundledSkillName(selector);
      const resource = match[2];
      const declared = [...owner.requires, ...owner.optional].includes(selector);
      if (name !== owner.name && !declared)
        issues.push({ file, message: `Undeclared cross-skill dependency: ${selector}` });
      if (bundled && !declared && name === owner.name)
        checkRegisteredSkill(selector, entries, file, issues, false);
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
          message: `Cross-skill resource must stay inside ${selector}: ${resource}`,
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
          issues.push({ file, message: `Cross-skill resource escapes ${selector}: ${resource}` });
      } catch {
        issues.push({ file, message: `Missing resource in skill ${selector}: ${resource}` });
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
    for (const next of entry.requires) visit(bundledSkillName(next));
    stack.pop();
  };
  for (const name of entries.keys()) visit(name);
}

// These budgets are advisory, not publication gates.
const budgets = {
  entrypointWords: 500,
  descriptionChars: 250,
  repeatedChars: 120,
  requiredDepth: 4,
  schemaChars: 12_000,
};

function* toolSchemaSections(markdown: string) {
  // Any top-level or peer heading ends a tool section, even if it is not a tool.
  const headings = [...markdown.matchAll(/^#{1,2}[ \t]+[^\n]*/gm)];
  for (const [index, heading] of headings.entries()) {
    const name = /^##[ \t]+\x60([a-z][a-z0-9_]+)\x60[ \t]*\r?$/.exec(heading[0])?.[1];
    if (name) {
      const end = headings[index + 1]?.index ?? markdown.length;
      yield { name, section: markdown.slice(heading.index, end) };
    }
  }
}

function checkToolReferences(
  root: string,
  documents: ReadonlyMap<string, string>,
  issues: SkillIssue[],
  advisories: SkillAdvisory[],
): void {
  const catalogPaths = [...documents.keys()].filter((path) => basename(path) === "tool-schemas.md");
  if (catalogPaths.length === 0) return;
  const tools = new Set<string>();
  const signatures = new Map<string, Set<string>>();
  const schemaPages = new Map<string, Set<string>>();
  const addSection = (pages: Map<string, Set<string>>, path: string, name: string): void => {
    const names = pages.get(path) ?? new Set<string>();
    names.add(name);
    pages.set(path, names);
  };
  const measure = (path: string, name: string, size: number): void => {
    if (size > budgets.schemaChars)
      advisories.push({
        kind: "schema-section-size",
        file: relative(root, path),
        message: `Schema for ${name} is ${size} characters (budget ${budgets.schemaChars}).`,
      });
  };
  for (const index of catalogPaths) {
    // A standalone catalog can contain its tool headings directly.
    for (const { name } of toolSchemaSections(documents.get(index) ?? "")) {
      addSection(signatures, index, name);
    }
    for (const { path, fragment } of localLinks(documents.get(index) ?? "")) {
      if (!path || !fragment || /-(?:inputs|outputs)\.md$/.test(path)) continue;
      const target = resolve(dirname(index), path);
      if (within(dirname(index), target) && documents.has(target))
        addSection(signatures, target, fragment);
    }
  }
  for (const [path, names] of signatures) {
    for (const { name, section } of toolSchemaSections(documents.get(path) ?? "")) {
      if (!names.has(name)) continue;
      tools.add(name);
      measure(path, name, section.length);
      const stem = basename(path, ".md");
      for (const link of localLinks(section)) {
        if (
          link.fragment !== name ||
          ![`${stem}-inputs.md`, `${stem}-outputs.md`].includes(link.path)
        )
          continue;
        const target = resolve(dirname(path), link.path);
        if (documents.has(target)) addSection(schemaPages, target, name);
      }
    }
  }
  // Data-only pages contribute measurements, not executable tool IDs.
  for (const [path, names] of schemaPages) {
    for (const { name, section } of toolSchemaSections(documents.get(path) ?? "")) {
      if (names.has(name)) measure(path, name, section.length);
    }
  }
  if (tools.size === 0) return;
  const invocation =
    /\b(call|invoke|run|use)\s+(?:(?:the|a|bounded)\s+){0,2}(?:(?:MCP\s+)?tool\s+)?\x60([a-z][a-z0-9]*(?:_[a-z0-9]+)+)(?:\([^\x60\n]*\))?\x60/gi;
  const nextTool =
    /^\s*(?:\/|,\s*(?:(?:and|or)\s+)?|(?:and|or)\b)\s*\x60([a-z][a-z0-9]*(?:_[a-z0-9]+)+)(?:\([^\x60\n]*\))?\x60/i;
  const nonExecutable =
    /^(?:the |an? )?(?:type|field|property|enum|flag|key|kind|value|record|object|parameter|argument|table|column|mode|status|predicate|slot|entity|format|string|option|level)\b/i;
  for (const [path, markdown] of documents) {
    if (catalogPaths.includes(path) || signatures.has(path) || schemaPages.has(path)) continue;
    const unknown = new Set<string>();
    let exampleLevel: number | undefined;
    let prose = "";
    for (const line of outsideExamples(markdown).split("\n")) {
      const heading = /^ {0,3}(#{1,6})\s+(.+)$/.exec(line);
      if (heading?.[1] && heading[2]) {
        const level = heading[1].length;
        if (exampleLevel !== undefined && level <= exampleLevel) exampleLevel = undefined;
        if (
          exampleLevel === undefined &&
          /^(?:(?:worked|usage|illustrative)\s+)?examples?\b/i.test(heading[2])
        )
          exampleLevel = level;
      }
      if (exampleLevel === undefined) prose += `${line}\n`;
    }
    for (const paragraph of prose.split(/\n\s*\n/)) {
      const sentence = paragraph.replace(/\n\s*/g, " ");
      for (const match of sentence.matchAll(invocation)) {
        const [, verb, name] = match;
        if (!name) continue;
        let rest = sentence.slice(match.index + match[0].length);
        let explicitTool = /\(|\btool\s/i.test(match[0]);
        const references = [name];
        for (let next = nextTool.exec(rest); next?.[1]; next = nextTool.exec(rest)) {
          references.push(next[1]);
          explicitTool ||= next[0].includes("(");
          rest = rest.slice(next[0].length);
        }
        const before = sentence
          .slice(0, match.index)
          .replace(/^[\s\S]*[.!?;]\s+/, "")
          .replace(/[*_]/g, "");
        const after = rest.trimStart();
        if (
          /\b(?:never|do not|must not|should not|don['’]t|without|avoid|instead of|rather than|previously|formerly|historically|for example|example:|used to)\b/i.test(
            before,
          )
        )
          continue;
        // “Use” also names data. Require an action or a tool cue for bare IDs.
        if (
          verb?.toLowerCase() === "use" &&
          !explicitTool &&
          (nonExecutable.test(after) ||
            (!references.some((reference) => tools.has(reference)) &&
              !/^(?:to|for|when|with|before|after|if|tool|as advertised)\b/i.test(after)))
        )
          continue;
        for (const reference of references) if (!tools.has(reference)) unknown.add(reference);
      }
    }
    for (const name of unknown)
      issues.push({
        file: relative(root, path),
        message: `Unsupported executable tool reference: ${name}`,
      });
  }
}

function checkReadingBurden(
  root: string,
  documents: ReadonlyMap<string, string>,
  entries: ReadonlyMap<string, SkillEntry>,
  advisories: SkillAdvisory[],
): void {
  const descriptions: { entry: SkillEntry; triggers: Set<string> }[] = [];
  const repeated = new Map<string, string>();
  const chain = (names: readonly string[]): readonly string[] | undefined => {
    if (names.length > budgets.requiredDepth) return names;
    const current = names.at(-1);
    if (current === undefined) return;
    for (const selector of entries.get(current)?.requires ?? []) {
      const next = bundledSkillName(selector);
      if (names.includes(next) || !entries.has(next)) continue;
      const long = chain([...names, next]);
      if (long !== undefined) return long;
    }
  };
  for (const entry of entries.values()) {
    const file = relative(root, entry.path);
    const body = (documents.get(entry.path) ?? "").replace(frontmatter, "");
    const words = body.match(/\S+/g)?.length ?? 0;
    if (words > budgets.entrypointWords)
      advisories.push({
        kind: "entrypoint-size",
        file,
        message: `Entrypoint is ${words} words (budget ${budgets.entrypointWords}).`,
      });
    if (entry.description.length > budgets.descriptionChars)
      advisories.push({
        kind: "discovery-length",
        file,
        message: `Discovery description is ${entry.description.length} characters (budget ${budgets.descriptionChars}).`,
      });
    const triggers = new Set(entry.description.toLowerCase().match(/[a-z][a-z-]{4,}/g));
    for (const word of [
      "about",
      "across",
      "before",
      "including",
      "through",
      "using",
      "when",
      "where",
      "which",
      "while",
    ])
      triggers.delete(word);
    for (const other of descriptions) {
      const common = [...triggers].filter((word) => other.triggers.has(word)).length;
      const total = triggers.size + other.triggers.size - common;
      if (common >= 5 && common / total >= 0.7)
        advisories.push({
          kind: "discovery-overlap",
          file,
          message: `Discovery triggers overlap with ${relative(root, other.entry.path)} (${common} shared terms).`,
        });
    }
    descriptions.push({ entry, triggers });
    const long = chain([entry.name]);
    if (long !== undefined)
      advisories.push({
        kind: "required-chain",
        file,
        message: `Required dependency chain exceeds ${budgets.requiredDepth - 1} loads: ${long.join(" -> ")}.`,
      });
  }
  for (const [path, markdown] of documents) {
    if (basename(path).startsWith("tool-schemas")) continue;
    const file = relative(root, path);
    const peers = new Set<string>();
    for (const paragraph of outsideExamples(markdown).split(/\n\s*\n/)) {
      const text = paragraph.trim().replace(/\s+/g, " ");
      if (text.length < budgets.repeatedChars || !/^(?:[-*] |\d+\. )?(?:[A-Z]|\x60)/.test(text))
        continue;
      const original = repeated.get(text);
      if (original === undefined) repeated.set(text, file);
      else if (original !== file) peers.add(original);
    }
    for (const peer of peers)
      advisories.push({
        kind: "repeated-instructions",
        file,
        message: `Substantial prose is repeated in ${peer}.`,
      });
  }
}

export async function checkSkills(
  directory: string,
  options: { readonly bundled?: boolean } = {},
): Promise<SkillCheck> {
  const root = resolve(directory);
  const bundled = options.bundled ?? root === bundledDirectory;
  const files = await markdownFiles(root);
  const issues: SkillIssue[] = [];
  const advisories: SkillAdvisory[] = [];
  const anchors = new Map<string, ReadonlySet<string>>();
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
                entries.set(name, {
                  name,
                  path,
                  requires,
                  optional,
                  description:
                    typeof fields.description === "string" ? fields.description.trim() : "",
                });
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
    for (const { target: link, path: linkPath, fragment } of localLinks(markdown)) {
      const ownerDirectory =
        skillDirectory ??
        (documentDirectory === root ? root : resolve(root, file.split(sep)[0] ?? ""));
      const target = linkPath ? resolve(documentDirectory, linkPath) : path;
      if (isAbsolute(linkPath) || !within(ownerDirectory, target)) {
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
        else if (fragment && /\.md$/i.test(realTarget)) {
          let known = anchors.get(realTarget);
          if (known === undefined) {
            known = markdownAnchors(
              realTarget === path ? markdown : await readFile(realTarget, "utf8"),
            );
            anchors.set(realTarget, known);
          }
          if (!known.has(fragment))
            issues.push({ file, message: `Missing local fragment: ${link}` });
        }
      } catch {
        issues.push({ file, message: `Missing local resource: ${link}` });
      }
    }
  }
  await checkCrossSkillReferences(root, documents, entries, issues, bundled);
  checkToolReferences(root, documents, issues, advisories);
  checkReadingBurden(root, documents, entries, advisories);
  if (skills === 0) issues.push({ file: ".", message: "No skill entrypoints found." });
  return { skills, documents: files.length, issues, advisories };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const details = args.includes("--details");
  const directory = args.find((argument) => argument !== "--details") ?? bundledDirectory;
  try {
    const result = await checkSkills(directory);
    for (const issue of result.issues) process.stderr.write(`${issue.file}: ${issue.message}\n`);
    if (details) {
      for (const { kind, file, message } of result.advisories)
        process.stdout.write(`Advisory [${kind}] ${file}: ${message}\n`);
    }
    process.stdout.write(
      `Checked ${result.skills} skills and ${result.documents} Markdown files: ${result.issues.length} issues, ${result.advisories.length} advisories${details || result.advisories.length === 0 ? "" : " (use --details to list)"}.\n`,
    );
    process.exitCode = result.issues.length === 0 ? 0 : 1;
  } catch (error) {
    process.stderr.write(`Skill validation failed: ${String(error)}\n`);
    process.exitCode = 1;
  }
}
