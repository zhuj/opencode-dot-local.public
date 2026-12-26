import type { AgentProfileSummary } from "../agent/contracts.js";

interface DefinitionReport {
  schema?: { valid?: boolean; commit?: string; errors?: unknown[] };
  definition?: { id?: string; name?: string; version?: string };
  runtimes?: Array<{ id: string; backend?: string }>;
  compatibility?: Array<{ field: string; treatment: string; explanation: string }>;
  launcherOnly?: boolean;
  ready?: boolean;
  binding?: {
    profileId?: string;
    runtimeId?: string;
    commandMatches?: boolean;
    argumentsMatch?: boolean;
  };
  diagnostics?: unknown[];
}
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "") => {
  const value = document.createElement(tag);
  value.textContent = text;
  return value;
};

/** ADP inspection never runs commands or edits a trusted runtime profile. */
export function createAgentDefinitionUI(options: {
  profiles(): AgentProfileSummary[];
  validate(input: {
    source: string;
    profileId?: string;
    runtimeId?: string;
    launcherOnly?: boolean;
  }): Promise<DefinitionReport>;
}) {
  const root = node("details");
  root.className = "agent-definition";
  root.append(node("summary", "Agent definitions (ADP)"));
  const intro = node(
    "p",
    "Validate a definition and inspect how it binds to a configured runtime. Behavioral fields are reported explicitly.",
  );
  intro.className = "agent-help";
  const sourceLabel = node("label", "Definition source · JSON or YAML");
  const source = node("textarea");
  source.rows = 5;
  source.maxLength = 131_072;
  source.spellcheck = false;
  source.setAttribute("aria-label", "Agent Definition Protocol source");
  const file = node("input");
  file.type = "file";
  file.accept = ".json,.yaml,.yml,application/json,text/yaml";
  file.setAttribute("aria-label", "Open an agent definition file");
  const profileLabel = node("label", "Configured runtime profile");
  const profile = node("select");
  profile.setAttribute("aria-label", "Trusted runtime profile for ADP binding");
  const runtimeLabel = node("label", "Runtime declared by definition");
  const runtime = node("select");
  runtime.setAttribute("aria-label", "ADP runtime");
  runtime.append(new Option("Automatic selection", ""));
  const launcherLabel = node("label");
  launcherLabel.className = "agent-definition-checkbox";
  const launcher = node("input");
  launcher.type = "checkbox";
  launcherLabel.append(
    launcher,
    document.createTextNode("Use as launcher metadata only; ignore behavioral fields"),
  );
  const validate = node("button", "Validate and inspect binding");
  validate.type = "button";
  validate.className = "button secondary compact";
  const status = node("p");
  status.className = "agent-help";
  status.setAttribute("role", "status");
  const result = node("div");
  result.className = "agent-definition-report";
  sourceLabel.append(source);
  profileLabel.append(profile);
  runtimeLabel.append(runtime);
  root.append(
    intro,
    sourceLabel,
    file,
    profileLabel,
    runtimeLabel,
    launcherLabel,
    validate,
    status,
    result,
  );
  const display = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));
  file.addEventListener("change", async () => {
    const selected = file.files?.[0];
    if (!selected) return;
    if (selected.size > 131_072) {
      status.textContent = "Definition files are limited to 128 KiB.";
      file.value = "";
      return;
    }
    try {
      source.value = await selected.text();
      status.textContent = `${selected.name} opened. Validate to inspect it.`;
    } catch {
      status.textContent = "The selected file could not be read.";
    }
  });
  root.addEventListener("toggle", () => {
    if (!root.open) return;
    const previous = profile.value;
    profile.replaceChildren(
      new Option("Inspect without a profile binding", ""),
      ...options.profiles().map((value) => new Option(value.label, value.id)),
    );
    profile.value = options.profiles().some((value) => value.id === previous) ? previous : "";
  });
  validate.addEventListener("click", async () => {
    const text = source.value.trim();
    if (!text) {
      status.textContent = "Paste or open a definition first.";
      source.focus();
      return;
    }
    if (new TextEncoder().encode(text).length > 131_072) {
      status.textContent = "Definitions are limited to 128 KiB of UTF-8 text.";
      return;
    }
    validate.disabled = true;
    status.textContent = "Validating definition…";
    try {
      const report = await options.validate({
        source: text,
        ...(profile.value ? { profileId: profile.value } : {}),
        ...(runtime.value ? { runtimeId: runtime.value } : {}),
        launcherOnly: launcher.checked,
      });
      const selectedRuntime = runtime.value;
      runtime.replaceChildren(
        new Option("Automatic selection", ""),
        ...(report.runtimes ?? []).map(
          (value) =>
            new Option(`${value.id}${value.backend ? ` · ${value.backend}` : ""}`, value.id),
        ),
      );
      if ((report.runtimes ?? []).some((value) => value.id === selectedRuntime))
        runtime.value = selectedRuntime;
      result.replaceChildren();
      status.textContent = report.ready
        ? "Definition and selected binding are compatible."
        : "Review the compatibility report before using this definition.";
      const definition = report.definition;
      if (definition)
        result.append(
          node(
            "h4",
            [definition.name ?? definition.id, definition.version].filter(Boolean).join(" · "),
          ),
        );
      result.append(
        node(
          "p",
          `Schema: ${report.schema?.valid ? "valid" : "invalid or unverified"}${report.schema?.commit ? ` · ${report.schema.commit}` : ""}`,
        ),
      );
      if (report.binding)
        result.append(
          node(
            "p",
            `Binding: ${report.binding.profileId ?? "unselected"} / ${report.binding.runtimeId ?? "unselected"} · command ${report.binding.commandMatches ? "matches" : "does not match"} · arguments ${report.binding.argumentsMatch ? "match" : "do not match"}`,
          ),
        );
      if (report.compatibility?.length) {
        const table = node("table");
        const head = node("tr");
        head.append(node("th", "Field"), node("th", "Treatment"), node("th", "Meaning"));
        table.append(head);
        for (const item of report.compatibility) {
          const row = node("tr");
          row.append(
            node("td", item.field),
            node("td", item.treatment),
            node("td", item.explanation),
          );
          table.append(row);
        }
        result.append(table);
      }
      for (const value of [...(report.schema?.errors ?? []), ...(report.diagnostics ?? [])])
        result.append(node("p", display(value)));
      result.append(
        node(
          "p",
          "Inspection does not save or execute the definition. Persist the validated binding in the editor agent configuration to use it on later starts.",
        ),
      );
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      validate.disabled = false;
    }
  });
  return { element: root };
}
