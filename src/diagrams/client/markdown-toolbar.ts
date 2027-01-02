import { iconButton } from "./icons.js";
import { type MarkdownIcon, markdownIcon } from "./markdown-icons.js";

export function markdownButton(label: string, icon: MarkdownIcon): HTMLButtonElement {
  const button = iconButton(
    document.createElement("button"),
    label,
    markdownIcon(icon),
    "markdown-tool",
  );
  button.type = "button";
  return button;
}

/** Keep the mode switch in its own tab order and give formatting only the remaining width. */
export function markdownToolbar(id: string, groups: HTMLButtonElement[][]) {
  const tools = document.createElement("div");
  tools.className = "studio-markdown-toolbar";
  tools.setAttribute("role", "toolbar");
  tools.setAttribute("aria-label", "Markdown formatting");
  const more = markdownButton("More formatting", "more");
  const overflow = document.createElement("div");
  overflow.className = "studio-markdown-overflow";
  overflow.id = id;
  overflow.hidden = true;
  more.setAttribute("aria-controls", id);
  more.setAttribute("aria-expanded", "false");
  const actions = groups.flat();
  for (const group of groups.slice(1)) group[0].classList.add("markdown-divider");
  tools.append(...actions, more, overflow);

  const enabled = () =>
    [...tools.querySelectorAll<HTMLButtonElement>("button:enabled")].filter(
      (button) => !button.closest("[hidden]"),
    );
  function tabStop(button: HTMLButtonElement) {
    for (const control of [...actions, more]) control.tabIndex = control === button ? 0 : -1;
  }
  function close() {
    if (overflow.hidden) return;
    if (overflow.contains(document.activeElement)) more.focus();
    overflow.hidden = true;
    more.setAttribute("aria-expanded", "false");
    tabStop(more);
  }
  more.addEventListener("click", () => {
    if (!overflow.hidden) return close();
    overflow.hidden = false;
    more.setAttribute("aria-expanded", "true");
    (overflow.querySelector<HTMLButtonElement>("button:enabled") ?? more).focus();
  });
  tools.addEventListener("focusin", (event) => {
    if (event.target instanceof HTMLButtonElement) tabStop(event.target);
  });
  tools.addEventListener("focusout", (event) => {
    if (!(event.relatedTarget instanceof Node && tools.contains(event.relatedTarget))) close();
  });
  tools.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("button") !== more) close();
  });
  tools.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !overflow.hidden) {
      event.preventDefault();
      event.stopPropagation();
      close();
      more.focus();
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const buttons = enabled();
    if (!(event.target instanceof HTMLButtonElement)) return;
    const index = buttons.indexOf(event.target);
    if (index < 0) return;
    event.preventDefault();
    const step = event.key === "ArrowLeft" ? -1 : 1;
    const next =
      event.key === "Home" ? 0 : event.key === "End" ? -1 : (index + step) % buttons.length;
    buttons.at(next)?.focus();
  });

  // Reuse the same buttons (including pressed/disabled state) across every layout.
  let visible = -1;
  function setDisabled(button: HTMLButtonElement, disabled: boolean) {
    button.disabled = disabled;
    if (disabled && button.tabIndex === 0) tabStop(visible ? actions[0] : more);
  }
  const resize = new ResizeObserver(([entry]) => {
    const width = entry.contentRect.width;
    if (!width) return;
    const size = (more.hidden ? actions[0] : more).offsetWidth;
    const style = getComputedStyle(tools);
    const gap = Number.parseFloat(style.columnGap);
    const divider = Number.parseFloat(style.getPropertyValue("--markdown-divider"));
    let used = 0;
    let count = 0;
    for (const button of actions) {
      used +=
        size + (count ? gap : 0) + (button.classList.contains("markdown-divider") ? divider : 0);
      const reserve = count < actions.length - 1 ? size + gap : 0;
      if (used + reserve > width) break;
      count++;
    }
    if (visible === count) return;
    const focused = tools.contains(document.activeElement);
    close();
    visible = count;
    more.hidden = count === actions.length;
    more.before(...actions.slice(0, count));
    overflow.replaceChildren(...actions.slice(count));
    const first = count ? actions[0] : more;
    tabStop(first);
    if (focused) first.focus({ preventScroll: true });
  });
  resize.observe(tools);
  return { tools, close, setDisabled, destroy: () => resize.disconnect() };
}
