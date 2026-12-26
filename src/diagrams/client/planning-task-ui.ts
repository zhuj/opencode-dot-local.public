import type { TaskCreateRequest } from "../../subsystems/progress/queue/requests.ts";
import type { SourceMutationResult } from "../dot-local/storage-contracts.js";
import { createUuid } from "./id.js";
import { describeError } from "./request-errors.js";
import type { ApiRequest } from "./storage-ui.js";

interface TaskDialogContext {
  modelId: string;
  queues: { id: string; label: string }[];
  api: ApiRequest;
  openSources(): void;
  /** Local acceptance by the shared native transport queue, independent of backend duration. */
  submit?(request: TaskCreateRequest): Promise<void>;
  created?(result: SourceMutationResult): Promise<void>;
}
const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  content?: string,
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
};
const field = (label: string, node: HTMLElement) => {
  node.setAttribute("aria-label", label);
  const container = element("label", "planning-field");
  container.append(element("span", "", label), node);
  return container;
};

/** Uses the canonical retry-safe tasks contract; the queue may accept it before storage responds. */
export function openPlanningTaskDialog(context: TaskDialogContext): void {
  const dialog = element("dialog", "planning-dialog planning-task-dialog");
  dialog.setAttribute("aria-label", "Create canonical task");
  const form = element("form"),
    heading = element("header", "planning-dialog-heading");
  heading.append(element("h2", "", "Create task"));
  const body = element("div", "planning-dialog-body");
  const queue = element("select");
  queue.required = true;
  queue.append(...context.queues.map((item) => new Option(item.label, item.id)));
  const title = element("input");
  title.required = true;
  title.maxLength = 200;
  const description = element("textarea");
  description.required = true;
  description.maxLength = 4000;
  description.rows = 3;
  const owner = element("input");
  owner.maxLength = 200;
  const dod = element("textarea");
  dod.rows = 3;
  dod.placeholder = "One completion criterion per line";
  body.append(
    element(
      "p",
      "",
      "This creates a task in its existing queue. The same task can be used in several planning scopes.",
    ),
    field("Task queue", queue),
    field("Task title", title),
    field("Task description / outcome", description),
    field("Task owner (optional)", owner),
    field("Definition of done (optional)", dod),
  );
  const status = element("p", "planning-form-status");
  status.setAttribute("role", "status");
  const actions = element("footer", "planning-form-actions");
  const cancel = element("button", "button secondary", "Cancel");
  cancel.type = "button";
  const save = element("button", "button primary", "Create task");
  save.type = "submit";
  const sources = element("button", "button secondary", "Open Sources");
  sources.type = "button";
  sources.addEventListener("click", () => {
    dialog.close();
    context.openSources();
  });
  actions.append(sources, cancel, save);
  form.append(heading, body, status, actions);
  dialog.append(form);
  let pending = false,
    submitted: TaskCreateRequest | undefined,
    committed = false;
  cancel.addEventListener("click", () => {
    if (!pending) dialog.close();
  });
  dialog.addEventListener("cancel", (event) => {
    if (pending) event.preventDefault();
  });
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  if (!context.queues.length) {
    status.textContent =
      "No complete active task queue is available. Create a queue in Sources or with tasks_queue_create, then reopen this form.";
    save.disabled = true;
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (pending || committed || !form.reportValidity()) return;
    if (!title.value.trim() || !description.value.trim()) {
      status.textContent = "Enter a nonblank title and task outcome.";
      return;
    }
    const criteria = dod.value
      .split("\n")
      .map((value) => value.trim())
      .filter(Boolean);
    if (criteria.length > 50 || criteria.some((value) => value.length > 2000)) {
      status.textContent = "Use at most 50 criteria, each no longer than 2,000 characters.";
      return;
    }
    if (!submitted) {
      const identity = createUuid();
      submitted = {
        requestId: `planning-task-${identity}`,
        name: `task-${identity}`,
        queueId: queue.value,
        title: title.value.trim(),
        description: description.value.trim(),
        ...(owner.value.trim() ? { owner: owner.value.trim() } : {}),
        dod: criteria.map((text, index) => ({ id: `dod-${index + 1}`, text })),
      };
    }
    pending = true;
    save.disabled = cancel.disabled = sources.disabled = true;
    for (const node of [queue, title, description, owner, dod]) node.disabled = true;
    if (context.submit) {
      status.textContent = "Applying task…";
      void context
        .submit(submitted)
        .then(() => {
          committed = true;
          dialog.close();
        })
        .catch((error) => {
          // Admission failed before a request was queued. Keep the form and permit a corrected draft.
          status.textContent = describeError(error);
          submitted = undefined;
          for (const node of [queue, title, description, owner, dod]) node.disabled = false;
        })
        .finally(() => {
          pending = false;
          cancel.disabled = sources.disabled = false;
          save.disabled = committed;
        });
      return;
    }
    status.textContent = "Creating task…";
    void context
      .api<SourceMutationResult>(
        `/api/storages/${encodeURIComponent(context.modelId)}/planning/tasks`,
        "POST",
        submitted,
      )
      .then(async (result) => {
        committed = true;
        if ("committed" in result) {
          status.textContent = `Task ${result.receipt.id} was created. ${result.projection.message} Reopen the storage after resolving the projection issue; do not create the task again.`;
          save.hidden = true;
          cancel.textContent = "Close";
          return;
        }
        try {
          await context.created?.(result);
          dialog.close();
        } catch (error) {
          status.textContent = `Task ${result.source.id} was created. ${describeError(error)} Use Add existing task to include it in the scope.`;
          save.hidden = true;
          cancel.textContent = "Close";
        }
      })
      .catch((error) => {
        status.textContent = `${describeError(error)} Retry uses the same request and task identity.`;
        save.textContent = "Retry original request";
      })
      .finally(() => {
        pending = false;
        cancel.disabled = sources.disabled = false;
        save.disabled = committed;
      });
  });
  document.body.append(dialog);
  dialog.showModal();
  title.focus();
}
