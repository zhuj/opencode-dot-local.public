import type { ModelSnapshot, SafeCopyRequest, SafeCopyResult } from "../contracts.js";
import { createUuid } from "./id.js";
import {
  closeTransientInformation,
  disposeInformation,
  hasPinnedInformation,
  informationButton,
} from "./information-ui.js";
import "./safe-copy-ui.css";

interface SafeCopyContext {
  snapshot: ModelSnapshot;
  isCurrent(): boolean;
  submit(request: SafeCopyRequest): Promise<SafeCopyResult>;
  open(result: SafeCopyResult): Promise<void>;
}
function item<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  content?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  return node;
}
function countLabel(count: number, label: string): string {
  return `${count} ${label}${count === 1 ? "" : "s"}`;
}

export function openSafeCopyDialog(ctx: SafeCopyContext): void {
  if (!ctx.isCurrent() || document.querySelector("dialog[open]")) return;
  closeTransientInformation();
  const previous = document.activeElement;
  const model = ctx.snapshot.document;
  const dialog = item("dialog");
  dialog.className = "safe-copy-dialog";
  dialog.setAttribute("aria-labelledby", "safe-copy-title");
  const heading = item("h2", "Use unified SAFe");
  heading.id = "safe-copy-title";
  const intro = item(
    "p",
    "Create a copy that shares common concepts across Core and AI-Native SAFe and provides the full discipline and competency catalog.",
  );
  const counts = item(
    "p",
    [
      countLabel(Object.keys(model.entities).length, "node"),
      countLabel(Object.keys(model.relationships).length, "relationship"),
      countLabel(Object.keys(model.views).length, "saved view"),
    ].join(" · "),
  );
  const explanation = item(
    "p",
    "All objects, ports, view memberships and layouts are carried over. The original model remains available. Existing objects are kept individually.",
  );
  const visibility = item(
    "p",
    "Expanded preset definitions can reveal members that were hidden in older views.",
  );
  const form = item("form");
  const label = item("label", "New model name");
  label.htmlFor = "safe-copy-name";
  const name = item("input");
  name.id = "safe-copy-name";
  name.required = true;
  name.maxLength = 200;
  name.value = `${model.name} · Unified SAFe`.slice(0, 200);
  const hint = informationButton(
    {
      title: "Unified SAFe copy",
      summary: "Common Core and AI-Native types become one shared vocabulary in a new model.",
      details: [
        "ART and AI-Native ART share one type with an operating-model field, as do their teams. Distinct AI planning, review and pipeline concepts retain their meanings.",
        "Objects retain their identities, labels and properties. This does not combine two objects merely because their labels match.",
        "The copy keeps every saved occurrence. Expanded preset definitions can make previously hidden occurrences visible, with their existing positions and routes.",
        "The copy uses the saved model revision shown when this dialog opens. If the source changes, reopen the dialog before copying.",
      ],
      links: [{ label: "Scaled Agile Framework", url: "https://framework.scaledagile.com/" }],
    },
    { container: dialog, label: "About unified SAFe copy" },
  );
  const status = item("p");
  status.className = "safe-copy-status";
  status.setAttribute("role", "status");
  const actions = item("div");
  actions.className = "dialog-actions";
  const cancel = item("button", "Cancel");
  cancel.type = "button";
  cancel.className = "button secondary";
  const submit = item("button", "Create unified copy");
  submit.type = "submit";
  submit.className = "button primary";
  actions.append(cancel, submit);
  form.append(label, name, hint, status, actions);
  dialog.append(heading, intro, counts, explanation, visibility, form);
  let saving = false;
  const refresh = () => {
    if (saving) return;
    const current = ctx.isCurrent();
    submit.disabled = !current;
    if (!current)
      status.textContent =
        "The source model changed. Close and reopen this dialog to copy the latest revision.";
  };
  const timer = window.setInterval(refresh, 250);
  cancel.addEventListener("click", () => {
    if (!saving) dialog.close();
  });
  dialog.addEventListener("cancel", (event) => {
    if (saving || hasPinnedInformation(dialog)) event.preventDefault();
  });
  dialog.addEventListener(
    "close",
    () => {
      window.clearInterval(timer);
      disposeInformation(dialog);
      dialog.remove();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    },
    { once: true },
  );
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (saving || !ctx.isCurrent() || !name.value.trim()) {
      refresh();
      return;
    }
    saving = true;
    submit.disabled = true;
    cancel.disabled = true;
    name.disabled = true;
    status.textContent = "Creating a validated copy…";
    void ctx
      .submit({
        id: `model-safe-${createUuid().slice(0, 12)}`,
        name: name.value.trim(),
        expectedRevision: model.revision,
        expectedChecksum: ctx.snapshot.checksum,
      })
      .then(async (result) => {
        dialog.close();
        await ctx.open(result);
      })
      .catch((error) => {
        status.textContent = error instanceof Error ? error.message : String(error);
      })
      .finally(() => {
        saving = false;
        submit.disabled = false;
        cancel.disabled = false;
        name.disabled = false;
        refresh();
      });
  });
  document.body.append(dialog);
  dialog.showModal();
  name.focus();
  name.select();
  refresh();
}
