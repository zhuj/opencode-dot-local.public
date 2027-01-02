export interface ConfirmActionOptions {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  cancelLabel?: string;
  preview?: HTMLElement;
}

let activeConfirm = false;
let confirmSequence = 0;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  className = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

/**
 * Shared replacement for window.confirm: resolves true only when the user
 * explicitly confirms. Esc, backdrop click, and Cancel all resolve false,
 * and a second request while one is open resolves false instead of stacking
 * a dialog the user may not be able to distinguish from the first.
 */
export function confirmAction(options: ConfirmActionOptions): Promise<boolean> {
  if (typeof document === "undefined" || activeConfirm) return Promise.resolve(false);
  activeConfirm = true;
  return new Promise((resolve) => {
    const prior = document.activeElement;
    const titleId = `confirm-action-title-${++confirmSequence}`;
    const dialog = element("dialog");
    dialog.dataset.testid = "confirm-action-dialog";
    dialog.setAttribute("aria-labelledby", titleId);
    const title = element("h2", options.title);
    title.id = titleId;
    const messageId = `confirm-action-message-${confirmSequence}`;
    const message = element("p", options.message);
    message.id = messageId;
    dialog.setAttribute("aria-describedby", messageId);
    const actions = element("div", "", "dialog-actions");
    const cancel = element("button", options.cancelLabel ?? "Cancel", "button secondary");
    cancel.type = "button";
    cancel.dataset.testid = "confirm-action-cancel";
    const confirm = element("button", options.confirmLabel, "button primary");
    confirm.type = "button";
    confirm.dataset.testid = "confirm-action-confirm";
    if (options.danger) {
      confirm.style.background = "var(--edit-danger)";
      confirm.style.borderColor = "var(--edit-danger)";
    }
    actions.append(cancel, confirm);
    dialog.append(title, message);
    if (options.preview) dialog.append(options.preview);
    dialog.append(actions);
    let finished = false;
    const end = (accepted: boolean) => {
      if (finished) return;
      finished = true;
      activeConfirm = false;
      try {
        dialog.close();
        dialog.remove();
        if ((prior instanceof HTMLElement || prior instanceof SVGElement) && prior.isConnected)
          prior.focus({ preventScroll: true });
      } catch {
        /* DIA-08: teardown failures must still settle (fail closed). */
      } finally {
        resolve(accepted);
      }
    };
    cancel.addEventListener("click", () => end(false));
    confirm.addEventListener("click", () => end(true));
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      end(false);
    });
    dialog.addEventListener("close", () => end(false));
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) end(false);
    });
    try {
      (document.body ?? document.documentElement).append(dialog);
      dialog.showModal();
      (options.danger ? cancel : confirm).focus({ preventScroll: true });
    } catch {
      end(false);
    }
  });
}
