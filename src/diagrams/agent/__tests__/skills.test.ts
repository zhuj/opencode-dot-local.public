import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { discoverProjectSkills, loadProjectSkill, scanProjectSkills } from "../skills.ts";

test("project skill references have source/digest provenance, on-demand bodies, and explicit local-only precedence", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "editor-project-skills-"));
  const put = async (file: string, content: string) => {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), content);
  };
  try {
    await put(
      ".agents/skills/review/SKILL.md",
      "---\nname: Compatible Review\ndescription: Earlier local definition\n---\nOld instructions.",
    );
    await put(
      ".opencode/skills/review.md",
      "---\nname: Review Changes\ndescription: Check a selected change\n---\nRead references/checks.md.",
    );
    await put(
      ".opencode/skills/team/build/SKILL.md",
      "---\nname: Build\ndescription: Build tasks\n---\nBuild instructions.",
    );
    await put(".opencode/skills/team/build/nested/SKILL.md", "Nested skill must not be indexed.");
    await put(".opencode/skill/singular/SKILL.md", "Singular directory remains supported.");
    await put("opencode.json", JSON.stringify({ skills: { paths: ["./custom-skills"] } }));
    await put("custom-skills/custom.md", "Configured local path remains supported.");
    const list = await discoverProjectSkills(root);
    assert.equal(list.length, 5);
    assert.ok(list.some((skill) => skill.runtimeId === "singular"));
    assert.ok(list.some((skill) => skill.runtimeId === "custom"));
    assert.ok(list.every((skill) => skill.content === undefined));
    const review = list.find((skill) => skill.source === ".opencode/skills/review.md")!;
    assert.equal(review.runtimeId, "review");
    assert.equal(review.name, "Review Changes");
    assert.equal(review.status, "local_unverified");
    assert.equal(review.runtimeIdentityVerified, false);
    assert.equal(
      list.find((skill) => skill.source.startsWith(".agents/"))!.status,
      "shadowed_local",
    );
    const loaded = await loadProjectSkill(root, review.id);
    assert.equal(loaded.content, "Read references/checks.md.");
    assert.match(loaded.fingerprint, /^[0-9a-f]{64}$/);
    assert.match(loaded.digest!, /^[0-9a-f]{64}$/);
    await assert.rejects(loadProjectSkill(root, "../outside/SKILL.md"), /not found/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("skill source symlink escape and duplicate YAML frontmatter cannot become attachments", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "editor-skill-confinement-"));
  const root = path.join(directory, "project");
  const external = path.join(directory, "outside");
  try {
    await mkdir(path.join(root, ".claude"), { recursive: true });
    await mkdir(path.join(root, ".opencode/skills/bad"), { recursive: true });
    await mkdir(path.join(external, "hidden"), { recursive: true });
    await writeFile(path.join(external, "hidden/SKILL.md"), "DO NOT ATTACH EXTERNAL CONTENT");
    await symlink(external, path.join(root, ".claude/skills"));
    await writeFile(
      path.join(root, ".opencode/skills/bad/SKILL.md"),
      "---\nname: first\nname: second\n---\nAmbiguous instructions.",
    );
    const catalog = await scanProjectSkills(root, { includeContent: true });
    assert.deepEqual(catalog.skills, []);
    assert.equal(catalog.complete, false);
    assert.ok(catalog.diagnostics.some((message) => message.includes("symlink")));
    assert.equal(JSON.stringify(catalog).includes("DO NOT ATTACH"), false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
