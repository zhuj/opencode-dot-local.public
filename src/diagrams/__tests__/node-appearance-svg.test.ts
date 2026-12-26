import { describe, expect, test } from "bun:test";
import { ARCHIMATE_TYPES } from "../archimate-glyphs.js";
import type { DiagramDisplayOptions, NodeType, Profile } from "../contracts.js";
import { createDocument } from "../domain.js";
import { archimateProfile } from "../packs/archimate.js";
import { bpmnProfile } from "../packs/bpmn.js";
import { dfdProfile } from "../packs/dfd.js";
import { safeUnifiedProfile } from "../packs/safe-unified.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { renderViewSvg } from "../svg-preview.js";

function fixture(profile: Profile, types: NodeType[] = profile.nodeTypes) {
  const document = createDocument(
    { id: "notation-export", name: "Notation export", profileId: profile.id },
    profile,
  );
  for (const [index, type] of types.entries()) {
    const id = `n-${index}`;
    document.entities[id] = { id, type: type.id, label: `Example <${type.label}>`, properties: {} };
    document.views.main.nodes[id] = {
      id,
      entityId: id,
      x: (index % 4) * 340,
      y: Math.floor(index / 4) * 160,
      width: 300,
      height: 110,
    };
  }
  return {
    document,
    render: (display: DiagramDisplayOptions = {}, maxBytes = 1024 * 1024) =>
      renderViewSvg(
        { document, checksum: "notation" },
        profile,
        projectView(document, profile, "main"),
        maxBytes,
        display,
      ),
  };
}

/** Extract a top-level occurrence while retaining nested glyph groups and masks. */
function node(svg: string, notation: string, kind: string): string {
  const start = svg.indexOf(`data-${notation}-type="${kind}"`);
  expect(start).toBeGreaterThanOrEqual(0);
  const opening = svg.lastIndexOf("<g ", start);
  const tags = /<\/?g\b[^>]*>/g;
  tags.lastIndex = opening;
  let depth = 0;
  for (let match = tags.exec(svg); match; match = tags.exec(svg)) {
    depth += match[0].startsWith("</") ? -1 : 1;
    if (!depth) return svg.slice(opening, tags.lastIndex);
  }
  throw new Error(`Unclosed exported ${notation}:${kind} occurrence`);
}

function caption(body: string, notation: string, part: string): string {
  const text =
    new RegExp(`<text\\b[^>]*data-${notation}-caption="${part}"[^>]*>([\\s\\S]*?)</text>`).exec(
      body,
    )?.[1] ?? "";
  return text
    .replace(/<\/tspan>/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

describe("shared notation in SVG handoffs", () => {
  test("registers authored ArchiMate defaults and exports every native shell, type caption and glyph", () => {
    const profile = new ProfileRegistry().get("archimate4");
    expect(profile.nodeTypes).toHaveLength(44);
    expect(
      profile.nodeTypes.every(
        (type) => type.systemId === undefined && type.localTypeId === undefined,
      ),
    ).toBe(true);
    const { document, render } = fixture(profile),
      before = structuredClone(document);
    const output = render();
    expect(output.nodes).toBe(44);
    expect(output.omittedNodes).toBe(0);
    for (const type of profile.nodeTypes) {
      const definition = ARCHIMATE_TYPES[type.id as keyof typeof ARCHIMATE_TYPES];
      const body = node(output.svg, "archimate", type.id);
      expect(body).toContain(`fill="${type.fill}"`);
      expect(body).toContain(`stroke="${type.color}"`);
      if (definition.family === "Junctions") {
        expect(body).toContain("<circle");
        expect(caption(body, "archimate", "type")).toBe("");
        expect(body).not.toContain("data-archimate-glyph=");
      } else {
        expect(caption(body, "archimate", "type")).toBe(type.label);
        expect(caption(body, "archimate", "title")).toContain("Example &lt;");
        expect(body).toContain(`data-archimate-glyph="${type.id}"`);
        expect(body).toContain('viewBox="0 0 160 160"');
        expect(body).not.toContain("data-archimate-status-part=");
      }
      if (definition.family === "Motivation") {
        const polygon = /<polygon\b[^>]*points="([^"]+)"[^>]*data-archimate-part="body"/.exec(body);
        expect(polygon?.[1].trim().split(/\s+/)).toHaveLength(8);
      }
    }
    expect(document).toEqual(before);
  });

  test("keeps masks local to each occurrence and independent exported SVG document", () => {
    const component = archimateProfile.nodeTypes.find(
      (type) => type.id === "applicationComponent",
    )!;
    const { render } = fixture(archimateProfile, [component, component]);
    const first = render().svg,
      second = render().svg;
    const ids = (svg: string) =>
      [...svg.matchAll(/<mask\b[^>]*\bid="([^"]+)"/g)].map((match) => match[1]!);
    const firstIds = ids(first),
      secondIds = ids(second);
    expect(firstIds).toHaveLength(4);
    expect(new Set(firstIds).size).toBe(4);
    expect(firstIds.filter((id) => secondIds.includes(id))).toEqual([]);
    for (const svg of [first, second]) {
      const ownIds = ids(svg);
      const references = [...svg.matchAll(/mask="url\(#([^()]+)\)"/g)].map((match) => match[1]!);
      expect(references.length).toBeGreaterThan(0);
      for (const reference of references) expect(ownIds).toContain(reference);
      for (const mask of svg.matchAll(/<mask\b[^>]*>([\s\S]*?)<\/mask>/g)) {
        expect(mask[1]).toContain('fill="white"');
        expect(mask[1]).toContain('fill="black"');
      }
    }
  });

  test("preserves explicit custom shapes, paints and text icons while escaping source text", () => {
    const goal: NodeType = {
      ...archimateProfile.nodeTypes.find((type) => type.id === "goal")!,
      shape: "ellipse",
      color: "#DAE9FF",
      fill: "#10213A",
      icon: "<&>",
    };
    const profile: Profile = { ...archimateProfile, nodeTypes: [goal] };
    const { document, render } = fixture(profile);
    document.entities["n-0"]!.label = "<script>never executable</script>";
    const body = node(render().svg, "archimate", "goal");
    expect(body).toContain("<ellipse");
    expect(body).toContain('fill="#10213A"');
    expect(body).toContain('stroke="#DAE9FF"');
    expect(body).toContain('fill="#F8FAFC" data-archimate-caption="title"');
    expect(body).toContain('data-archimate-part="custom-icon">&lt;&amp;&gt;</text>');
    expect(body).not.toContain("data-archimate-glyph=");
    expect(body).not.toContain("<script>");
    expect(body).toContain("&lt;script&gt;");
  });

  test("renders general and SAFe nodes with separate title, full type and authored-only neutral status", () => {
    const general: Profile = {
      id: "custom",
      label: "Custom",
      description: "",
      version: "1.0.0",
      constraints: [],
      edgeTypes: [],
      nodeTypes: [
        {
          id: "feature",
          label: "Custom Feature",
          shape: "rounded",
          color: "#445566",
          icon: "package",
        },
      ],
    };
    const selected = safeUnifiedProfile.nodeTypes.filter((type) =>
      ["art", "agileTeam", "feature", "aiAgent"].includes(type.id),
    );
    for (const profile of [general, { ...safeUnifiedProfile, nodeTypes: selected }]) {
      const { document, render } = fixture(profile),
        before = structuredClone(document);
      const notation = profile.id === "safe" ? "safe" : "general";
      for (const type of profile.nodeTypes) {
        const body = node(render().svg, notation, type.id);
        expect(caption(body, notation, "type")).toBe(type.label);
        expect(caption(body, notation, "status")).toBe("");
        expect(caption(body, notation, "title")).toContain("Example &lt;");
      }
      expect(document).toEqual(before);
      document.entities["n-0"]!.properties.status = "in_progress";
      const status = node(render().svg, notation, profile.nodeTypes[0]!.id);
      expect(caption(status, notation, "status")).toBe("In progress");
      expect(status).toContain(`data-${notation}-status-part="status-chip"`);
    }
    const { document, render } = fixture(safeUnifiedProfile, selected);
    const teamId = selected.findIndex((type) => type.id === "agileTeam");
    document.entities[`n-${teamId}`]!.properties.operatingModel = "AI-Native";
    expect(caption(node(render().svg, "safe", "agileTeam"), "safe", "type")).toBe(
      "Agile Team · AI-Native",
    );
    expect(caption(node(render().svg, "safe", "aiAgent"), "safe", "type")).toBe("AI Agent");
  });

  test("uses generic source cards in alternate presentations and preserves geometry and source records", () => {
    const profile = archimateProfile;
    const { document, render } = fixture(profile, profile.nodeTypes.slice(0, 3));
    const before = structuredClone(document);
    for (const mode of ["structree", "structree-with-slots"] as const) {
      const output = render({ mode });
      expect(output.nodes).toBe(3);
      expect(output.svg).not.toContain("data-archimate-glyph=");
      expect(output.svg).not.toContain('data-node-notation="archimate"');
      expect(output.svg).toContain('data-general-caption="type"');
    }
    expect(document).toEqual(before);
  });

  test("qualified native source IDs keep their mapped SAFe glyph in exports", () => {
    for (const id of ["safe_art", "dot-local:safe_art"]) {
      const native: NodeType = {
        id,
        label: "Stored train",
        systemId: "dot-local",
        localTypeId: "safe_art",
        sourceKind: "dot-local",
        shape: "rounded",
        color: "#52657C",
      };
      const profile: Profile = {
        id: "source-preview",
        label: "Native source preview",
        version: "1.0.0",
        description: "",
        nodeTypes: [native],
        edgeTypes: [],
        constraints: [],
      };
      const { document, render } = fixture(profile);
      document.entities["n-0"]!.properties.safeModeledType = "art";
      const original = structuredClone(document);
      const body = node(render().svg, "safe", "art");
      expect(body).toContain('data-safe-part="safe-art-train');
      expect(body).not.toContain("custom-icon");
      expect(document).toEqual(original);
    }
  });

  test("keeps BPMN and DFD specialized rendering ahead of general decoration", () => {
    for (const [profile, kind, notation] of [
      [bpmnProfile, "parallel-gateway", "bpmn"],
      [dfdProfile, "data-store", "dfd"],
    ] as const) {
      const type = profile.nodeTypes.find((type) => type.id === kind)!;
      const output = fixture(profile, [type]).render();
      expect(output.nodes).toBe(1);
      const body = node(output.svg, notation, kind);
      expect(body).toContain(`data-${notation}-part=`);
      expect(caption(body, notation, "title")).toContain("Example");
      expect(body).not.toContain("data-general-");
      expect(body).not.toContain("data-archimate-");
    }
  });

  test("retains the byte budget for large native glyphs without mutating callers", () => {
    const { document, render } = fixture(archimateProfile),
      before = structuredClone(document);
    const output = render({}, 24 * 1024);
    expect(Buffer.byteLength(output.svg)).toBeLessThanOrEqual(24 * 1024);
    expect(output.nodes).toBeGreaterThan(0);
    expect(output.omittedNodes).toBeGreaterThan(0);
    expect(document).toEqual(before);
  });
});
