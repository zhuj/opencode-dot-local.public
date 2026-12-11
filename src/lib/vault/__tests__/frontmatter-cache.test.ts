import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, stat, unlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { MarkdownCodec, MarkdownFrontmatterCache } from "../codec.ts";
import { ConfinedFilesystem } from "../confined-filesystem.ts";
import { Vault } from "../vault.ts";

class CountingCache extends MarkdownFrontmatterCache {
  hits = 0;
  override get(policy: string, source: string): Record<string, unknown> | undefined {
    const result = super.get(policy, source);
    if (result) this.hits++;
    return result;
  }
}

const passthrough = {
  decode: (value: unknown) => value as Record<string, unknown>,
  encode: (value: Record<string, unknown>) => value,
};

test("cached frontmatter still runs mutable custom header codecs on each read", () => {
  const cache = new CountingCache();
  let decodes = 0,
    encodes = 0,
    rejected = false;
  const codec = new MarkdownCodec(
    {
      decode(value: unknown) {
        decodes++;
        if (rejected) throw new Error("schema changed");
        const input = value as { items: string[] };
        input.items.push("decoded");
        return input;
      },
      encode(value: { items: string[] }) {
        encodes++;
        return value;
      },
    },
    { frontmatterCache: cache },
  );
  const source = "---\nitems: [original]\n---\n";
  const first = codec.parse(`${source}first body`);
  expect(first.partial).not.toBe(true);
  if (first.partial) throw new Error("Expected valid source");
  first.header.items.push("caller mutation");
  const second = codec.parse(`${source}second body`);
  expect(second).toMatchObject({ body: "second body", header: { items: ["original", "decoded"] } });
  expect(second.checksum).not.toBe(first.checksum);
  rejected = true;
  expect(codec.parse(source)).toMatchObject({
    partial: true,
    json: { items: ["original"] },
    issues: [{ code: "VALIDATION" }],
  });
  expect({ decodes, encodes, hits: cache.hits }).toEqual({ decodes: 3, encodes: 2, hits: 2 });
});

test("shared syntax caches preserve YAML policy limits and never reuse invalid syntax", () => {
  const cache = new CountingCache();
  const allowed = new MarkdownCodec(passthrough, { maxAliasCount: 50, frontmatterCache: cache });
  const strict = new MarkdownCodec(passthrough, { maxAliasCount: 0, frontmatterCache: cache });
  const raw = "---\nitems: &items [original]\ncopy: *items\n---\nbody";
  expect(allowed.parse(raw).partial).not.toBe(true);
  expect(allowed.parse(raw).partial).not.toBe(true);
  expect(cache.hits).toBe(1);
  expect(strict.parse(raw)).toMatchObject({ partial: true, issues: [{ code: "YAML" }] });
  const malformed = "---\nitems: [unterminated\n---\nbody";
  const uncached = new MarkdownCodec(passthrough, { frontmatterCache: false });
  expect(allowed.parse(malformed)).toEqual(uncached.parse(malformed));
  expect(allowed.parse(malformed)).toEqual(uncached.parse(malformed));
  expect(cache.hits).toBe(1);
});

test("warm vault parsing still reads changed bytes, reports removal and respects cancellation", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "frontmatter-freshness-"));
  const files = new ConfinedFilesystem(directory);
  const cache = new CountingCache();
  const vault = new Vault(files, new MarkdownCodec(passthrough, { frontmatterCache: cache }));
  const filename = path.join(directory, "source.md");
  try {
    await files.initialize();
    const original = "---\nlabel: Alpha\n---\nbody";
    await writeFile(filename, original);
    const first = await vault.read("source.md");
    await vault.read("source.md");
    expect(cache.hits).toBe(1);
    const before = await stat(filename);
    await writeFile(filename, original.replace("Alpha", "Bravo"));
    await utimes(filename, before.atime, before.mtime);
    expect((await readFile(filename)).length).toBe(Buffer.byteLength(original));
    const changed = await vault.read("source.md");
    expect(changed).toMatchObject({ header: { label: "Bravo" } });
    expect(changed.checksum).not.toBe(first.checksum);
    const reason = new Error("cancelled read");
    await expect(vault.read("source.md", AbortSignal.abort(reason))).rejects.toBe(reason);
    await unlink(filename);
    await expect(vault.read("source.md")).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    await files.close();
    await rm(directory, { recursive: true, force: true });
  }
});
