# Markdown object content

The inspector and the detail dialog opened by double-clicking an object render its Markdown content. Native source records show their Markdown body. Authored objects render declared content fields such as `text`, `description`, `documentation`, `notes`, and `summary`. Identity strings and opaque metadata keep their literal representation.

The same renderer is used for current/proposed Markdown in the [object merge review](object-equivalence-and-merge.md). This makes a body conflict readable before choosing one source or explicitly combining the bodies.

## Annotation notes

An annotation's **Note** field (`properties.text`) is Markdown. Ordinary annotation
cards render its headings, emphasis, lists, links, tables, and code directly on
the canvas. The **Label** remains the annotation's title. The note is clipped to
the node's available body area; enlarge the node to display more of it.

Select an annotation to edit **Note** in the inspector's **Visual** editor.
**Source** and **Preview** are available in the same compact control. Changes
autosave through the inspector, and save acknowledgements retain the visual
editor's focus, caret, and Undo/Redo history. Merely opening the note or changing
editing modes preserves its original Markdown exactly. Unsupported syntax uses
the existing lossless Source fallback described below.

Canvas notes use the same sanitized renderer as other Markdown previews. Their
links and checkboxes do not intercept node selection or dragging. The editor's
rendered SVG export includes the formatted note, using XHTML-in-SVG as described
in the [export guide](editor-preview-svg-export.md).

In graph views, **View embedded content** displays Markdown and selected subsystem
details inside supported nodes. The node retains its color, shape, and icon, with
its title above the preview. **Show reference as card** returns that occurrence to
its compact presentation. Memory and view-reference previews use a rounded inner
panel with the same background as the view's working area.
See the [embedded content catalog](diagram-embedded-content.md)
for supported kinds, fields, and preview limits.

## Edit a native Markdown body

Open the object's **Edit source** form and scroll to **Markdown body**. The editor provides three modes:

| Mode | Use it for | Saving behavior |
| --- | --- | --- |
| **Visual** | Editing ordinary formatted text, headings, lists, tasks, block quotes, code, and existing tables. | A real edit serializes the supported document to Markdown. |
| **Source** | Exact syntax, unsupported extensions, or large documents. | Saves the Markdown text entered in the source field. |
| **Preview** | Reading the current draft as formatted content. | Viewing does not change the draft. |

The formatting toolbar has **Bold**, **Italic**, **Heading**, **List**, **Numbered**, **Tasks**, **Quote**, and **Code** controls. **Undo** and **Redo** operate on visual edits. Source mode also offers the formatting controls as Markdown insertion helpers. The Markdown source field is 440 px high on desktop and 360 px on narrow screens, with scrolling inside longer content.

![Visual Markdown editor on desktop](assets/markdown-object-editor.png)

The toolbar wraps on narrow screens, and the form retains its normal source validation and save controls:

![Visual Markdown editor on a narrow screen](assets/markdown-object-editor-mobile.png)

## Preserve the source

Opening a document, switching modes, or previewing it preserves its original Markdown exactly. The visual editor first checks whether parsing and serialization preserve its supported Markdown meaning. If that check fails, **Visual** is unavailable and the editor explains why. The complete source remains editable in **Source**.

HTML and comments, images, reference definitions, footnotes, math, custom blocks, and other unsupported constructs stay in Source mode. This avoids silently losing syntax or definitions through a rich-text conversion. If visual Undo returns to the document as it was when Visual mode was entered, the editor restores that original raw Markdown rather than retaining a normalized version.

Documents longer than 100,000 characters also stay in Source mode. Rendered previews show the first 100,000 characters with an explicit notice; the editor retains the complete source. The native source's own length limits still apply when saving.

Source capability and workflow restrictions continue to apply. Objects without a body capability do not receive an editable body. Read-only or immutable sources cannot be changed through the rich editor. Partial records still require the existing source repair workflow.

## Rendered content and links

Rendered HTML is sanitized through DOMPurify with an explicit element and attribute allowlist. Task checkboxes in a reading preview are disabled. Links accept HTTP, HTTPS, and email destinations and open with the normal external-link protections. Embedded images are displayed as explicit links, so opening a model does not automatically request remote image resources.

The visual editor uses pinned Tiptap packages; `marked` handles the common renderer and semantic round-trip comparison. The authoritative stored content remains Markdown.

## Implementation and verification

- [Markdown renderer and editor](../src/diagrams/client/markdown-ui.ts)
- [Eligibility, source preservation, and content-field recognition](../src/diagrams/client/markdown-state.ts)
- [State regressions](../src/diagrams/__tests__/markdown-ui-state.test.ts)
- [Annotation canvas renderer](../src/diagrams/client/annotation-markdown.ts)
- [Annotation rendering and export regression](../scripts/smoke-annotation-markdown.ts)
- [Annotation inspector and autosave regression](../scripts/smoke-annotation-inspector.ts)
- [Real-browser merge, Markdown, and selection-generation regression](../scripts/smoke-object-merge.ts)

Run the browser regression with a real Chromium executable:

```sh
CHROMIUM_PATH=/path/to/chromium bun run smoke:object-merge
CHROMIUM_PATH=/path/to/chromium bun run smoke:annotations
```

It uses disposable test projects. It checks authored and native content rendering, actual visual editing and saving, exact unedited source preservation, unsupported syntax, sanitization, desktop and narrow-screen layouts, and current/proposed native Markdown during a reviewed merge. Screenshots and observations are written beneath `.tmp/object-merge-smoke/` unless `OBJECT_MERGE_ARTIFACTS` supplies another output directory.
