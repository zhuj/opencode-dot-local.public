import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import DOMPurify from "dompurify";
import { Marked } from "marked";
import type { MarkdownIcon } from "./markdown-icons.js";
import {
  MarkdownDraft,
  markdownExtensions,
  markdownVisualEligibility,
  markdownVisualLimit,
} from "./markdown-state.js";
import { markdownButton, markdownToolbar } from "./markdown-toolbar.js";
import "./markdown-ui.css";

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!,
  );
const parser = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    image({ href, text }) {
      return `<a href="${escapeHtml(href)}">Image: ${escapeHtml(text || href)}</a>`;
    },
  },
});
let sequence = 0;
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  return element;
};

export function markdownElement(markdown: string, label = "Markdown content"): HTMLElement {
  const element = node("div", "", "studio-markdown");
  element.dataset.testid = "rendered-markdown";
  element.setAttribute("aria-label", label);
  const visible = markdown.slice(0, markdownVisualLimit);
  const fragment = DOMPurify.sanitize(parser.parse(visible, { async: false }), {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: [
      "p",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "blockquote",
      "ul",
      "ol",
      "li",
      "strong",
      "em",
      "del",
      "code",
      "pre",
      "hr",
      "br",
      "a",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
      "input",
    ],
    ALLOWED_ATTR: [
      "href",
      "title",
      "class",
      "align",
      "colspan",
      "rowspan",
      "checked",
      "disabled",
      "type",
      "start",
    ],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
  // DOMPurify 3.5.1 types the fragment return as possibly null.
  if (fragment) {
    for (const input of fragment.querySelectorAll("input")) {
      if (input.type !== "checkbox") input.remove();
      else {
        input.disabled = true;
        input.tabIndex = -1;
      }
    }
    for (const link of fragment.querySelectorAll("a")) {
      try {
        const url = new URL(link.getAttribute("href") ?? "", window.location.href);
        if (!["http:", "https:", "mailto:"].includes(url.protocol)) link.removeAttribute("href");
        else {
          link.target = "_blank";
          link.rel = "noopener noreferrer";
        }
      } catch {
        link.removeAttribute("href");
      }
    }
    element.append(fragment);
  }
  if (markdown.length > visible.length)
    element.append(
      node(
        "p",
        "Preview shows the first 100,000 characters. The complete Markdown is retained in Source mode.",
        "studio-markdown-note",
      ),
    );
  return element;
}

export { isMarkdownProperty } from "./markdown-state.js";

export interface MarkdownEditor {
  element: HTMLElement;
  refresh(): void;
  destroy(): void;
}
type MarkdownMode = "visual" | "source" | "preview";

/** The textarea remains the form's exact source of truth and honors its native read-only/disabled state. */
export function markdownEditor(
  textarea: HTMLTextAreaElement,
  label = "Markdown body",
): MarkdownEditor {
  const element = node("section", "", "studio-markdown-editor");
  element.dataset.testid = "markdown-editor";
  const prefix = `markdown-editor-${++sequence}`,
    tabs = node("div", "", "studio-markdown-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", `${label} editing mode`);
  const bar = node("div", "", "studio-markdown-bar");
  const visual = node("div", "", "studio-markdown-visual"),
    preview = node("div", "", "studio-markdown-preview");
  const notice = node("p", "", "studio-markdown-note");
  notice.setAttribute("role", "status");
  const surface = node("div", "", "studio-markdown-surface");
  surface.id = `${prefix}-panel`;
  surface.setAttribute("role", "tabpanel");
  textarea.classList.add("studio-markdown-source");
  textarea.setAttribute("aria-label", `${label} source`);
  textarea.spellcheck = false;
  visual.setAttribute("aria-label", `${label} visual editor`);
  preview.setAttribute("aria-label", `${label} rendered preview`);
  surface.append(textarea, visual, preview);
  element.append(bar, surface, notice);
  const draft = new MarkdownDraft(textarea.value);
  let mode: MarkdownMode = textarea.readOnly ? "preview" : "source";
  let rich: Editor | undefined,
    destroyed = false,
    syncing = false,
    refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let eligibility = markdownVisualEligibility(textarea.value);
  const buttons = new Map<MarkdownMode, HTMLButtonElement>();
  const canEdit = () => !textarea.readOnly && !textarea.disabled;
  const writeRich = () => {
    if (!rich || syncing || !canEdit()) return;
    const markdown = rich.getMarkdown();
    if (textarea.maxLength > 0 && markdown.length > textarea.maxLength) {
      notice.textContent = `The Markdown body is limited to ${textarea.maxLength.toLocaleString()} characters.`;
      syncing = true;
      rich.commands.setContent(draft.value, { contentType: "markdown", emitUpdate: false });
      syncing = false;
      return;
    }
    textarea.value = draft.visualEdit(rich.getJSON(), markdown);
    syncing = true;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    syncing = false;
    paintTools();
  };
  const ensureRich = () => {
    if (rich || destroyed) return;
    rich = new Editor({
      element: visual,
      extensions: [
        ...markdownExtensions(),
        Markdown.configure({
          markedOptions: { gfm: true, breaks: false },
          indentation: { style: "space", size: 2 },
        }),
      ],
      content: textarea.value,
      contentType: "markdown",
      editable: canEdit(),
      injectCSS: false,
      editorProps: {
        attributes: {
          "aria-label": `${label} visual editor`,
          role: "textbox",
          "aria-multiline": "true",
          spellcheck: "true",
        },
      },
      onUpdate: writeRich,
      onSelectionUpdate: () => paintTools(),
    });
    draft.enterVisual(rich.getJSON());
  };
  const sourceFormat = (before: string, after = before) => {
    if (!canEdit()) return;
    const start = textarea.selectionStart,
      end = textarea.selectionEnd,
      selected = textarea.value.slice(start, end);
    textarea.setRangeText(`${before}${selected}${after}`, start, end, "select");
    textarea.focus();
    textarea.setSelectionRange(start + before.length, start + before.length + selected.length);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const commands: Array<{
    label: string;
    active: MarkdownIcon;
    source: [string, string];
    run(editor: Editor): void;
  }> = [
    {
      label: "Bold",
      active: "bold",
      source: ["**", "**"],
      run: (editor) => {
        editor.chain().focus().toggleBold().run();
      },
    },
    {
      label: "Italic",
      active: "italic",
      source: ["*", "*"],
      run: (editor) => {
        editor.chain().focus().toggleItalic().run();
      },
    },
    {
      label: "Heading",
      active: "heading",
      source: ["\n## ", "\n"],
      run: (editor) => {
        editor.chain().focus().toggleHeading({ level: 2 }).run();
      },
    },
    {
      label: "Bulleted list",
      active: "bulletList",
      source: ["\n- ", "\n"],
      run: (editor) => {
        editor.chain().focus().toggleBulletList().run();
      },
    },
    {
      label: "Numbered list",
      active: "orderedList",
      source: ["\n1. ", "\n"],
      run: (editor) => {
        editor.chain().focus().toggleOrderedList().run();
      },
    },
    {
      label: "Task list",
      active: "taskList",
      source: ["\n- [ ] ", "\n"],
      run: (editor) => {
        editor.chain().focus().toggleTaskList().run();
      },
    },
    {
      label: "Block quote",
      active: "blockquote",
      source: ["\n> ", "\n"],
      run: (editor) => {
        editor.chain().focus().toggleBlockquote().run();
      },
    },
    {
      label: "Code block",
      active: "codeBlock",
      source: ["\n```\n", "\n```\n"],
      run: (editor) => {
        editor.chain().focus().toggleCodeBlock().run();
      },
    },
  ];
  const formats = commands.map((command) => {
    const button = markdownButton(command.label, command.active);
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => {
      if (mode === "visual" && rich) command.run(rich);
      else sourceFormat(...command.source);
    });
    return button;
  });
  const history = (["undo", "redo"] as const).map((command) => {
    const button = markdownButton(command === "undo" ? "Undo" : "Redo", command);
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => rich?.chain().focus()[command]().run());
    return { button, command };
  });
  const toolbar = markdownToolbar(`${prefix}-more`, [
    formats.slice(0, 3),
    formats.slice(3, 6),
    formats.slice(6),
    history.map(({ button }) => button),
  ]);
  bar.append(toolbar.tools, tabs);
  function paintTools(): void {
    toolbar.tools.hidden = mode === "preview" || !canEdit();
    if (toolbar.tools.hidden) toolbar.close();
    for (const [index, button] of formats.entries()) {
      if (mode === "visual" && rich)
        button.setAttribute("aria-pressed", String(rich.isActive(commands[index].active)));
      else button.removeAttribute("aria-pressed");
    }
    for (const { button, command } of history)
      toolbar.setDisabled(button, mode !== "visual" || !rich?.can()[command]());
  }
  function setMode(next: MarkdownMode, focus = true): void {
    if (destroyed) return;
    eligibility = markdownVisualEligibility(textarea.value);
    if (next === "visual" && !eligibility.allowed) next = "source";
    if (next === "visual") {
      ensureRich();
      syncing = true;
      rich?.commands.setContent(textarea.value, { contentType: "markdown", emitUpdate: false });
      syncing = false;
      draft.replaceSource(textarea.value);
      if (rich) draft.enterVisual(rich.getJSON());
    }
    mode = next;
    element.dataset.markdownMode = mode;
    textarea.hidden = mode !== "source";
    visual.hidden = mode !== "visual";
    preview.hidden = mode !== "preview";
    if (mode === "preview")
      preview.replaceChildren(markdownElement(textarea.value, `${label} rendered preview`));
    for (const [key, button] of buttons) {
      button.setAttribute("aria-selected", String(key === mode));
      button.tabIndex = key === mode ? 0 : -1;
      button.disabled = key === "visual" && !eligibility.allowed;
      if (key === "visual") button.title = eligibility.reason ?? "Edit formatted Markdown";
    }
    surface.setAttribute("aria-labelledby", `${prefix}-${mode}`);
    notice.textContent =
      eligibility.reason ??
      (canEdit()
        ? "Visual edits normalize Markdown. Source preserves exact syntax."
        : "This source is read-only.");
    rich?.setEditable(canEdit(), false);
    paintTools();
    if (focus) {
      if (mode === "source") textarea.focus();
      else if (mode === "visual") rich?.commands.focus();
      else {
        preview.tabIndex = 0;
        preview.focus();
      }
    }
  }
  for (const [key, label] of [
    ["visual", "Visual"],
    ["source", "Source"],
    ["preview", "Preview"],
  ] as const) {
    const button = markdownButton(label, key);
    if (key === "source") button.title = "Markdown source";
    button.id = `${prefix}-${key}`;
    button.dataset.markdownModeButton = key;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", surface.id);
    button.addEventListener("click", () => setMode(key));
    button.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      const eligible = [...buttons].filter(([, control]) => !control.disabled);
      const index = eligible.findIndex(([value]) => value === key);
      const next =
        event.key === "Home"
          ? eligible[0]
          : event.key === "End"
            ? eligible.at(-1)
            : eligible[
                (index + (event.key === "ArrowRight" ? 1 : eligible.length - 1)) % eligible.length
              ];
      if (next) {
        event.preventDefault();
        setMode(next[0], false);
        next[1].focus();
      }
    });
    buttons.set(key, button);
    tabs.append(button);
  }
  const refresh = () => {
    if (destroyed) return;
    draft.replaceSource(textarea.value);
    eligibility = markdownVisualEligibility(textarea.value);
    if (mode === "visual") setMode(eligibility.allowed ? "visual" : "source", false);
    else setMode(mode, false);
  };
  const input = () => {
    if (syncing) return;
    draft.replaceSource(textarea.value);
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refresh, 150);
  };
  textarea.addEventListener("input", input);
  const observer = new MutationObserver(() => {
    rich?.setEditable(canEdit(), false);
    paintTools();
  });
  observer.observe(textarea, { attributes: true, attributeFilter: ["readonly", "disabled"] });
  queueMicrotask(() => {
    if (!destroyed)
      setMode(textarea.readOnly ? "preview" : eligibility.allowed ? "visual" : "source", false);
  });
  return {
    element,
    refresh,
    destroy() {
      destroyed = true;
      clearTimeout(refreshTimer);
      observer.disconnect();
      toolbar.destroy();
      textarea.removeEventListener("input", input);
      rich?.destroy();
    },
  };
}
