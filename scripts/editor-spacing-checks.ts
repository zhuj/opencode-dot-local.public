import assert from "node:assert/strict";
import type { Locator, Page } from "playwright-core";

/** Compare actual hit boxes, including nested controls and rows below the fold. */
export async function checkControlSpacing(scope: Locator) {
  const result = await scope.evaluate((root) => {
    const problems = new Set<string>();
    const name = (el: Element) =>
      el.id || el.getAttribute("aria-label") || el.className || el.tagName;
    const controls = root.querySelectorAll<HTMLElement>(
      "button, input, textarea, select, summary, [role=button], a[href]",
    );
    const boxes = [];
    for (const control of controls) {
      // Closed disclosures can retain measurable boxes, but they are not hit targets.
      if (!control.checkVisibility({ visibilityProperty: true })) continue;
      const rect = control.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) continue;
      let layer: Element = root;
      for (let parent = control.parentElement; parent; parent = parent.parentElement) {
        const css = getComputedStyle(parent);
        if (css.overflowX !== "visible" || parent === root) {
          const left = parent.getBoundingClientRect().left + parent.clientLeft;
          if (rect.left < left - 1 || rect.right > left + parent.clientWidth + 1)
            problems.add(`${name(control)} overflows ${name(parent)}`);
        }
        // A sticky header/footer floats over scrolling content, not over its own siblings.
        if (css.position === "sticky" || css.position === "fixed" || parent === root) {
          layer = parent;
          break;
        }
        if (css.overflowY === "auto" || css.overflowY === "scroll") {
          layer = parent;
          break;
        }
      }
      boxes.push({ control, rect, layer });
    }
    boxes.sort((a, b) => a.rect.top - b.rect.top);
    for (const [i, a] of boxes.entries()) {
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        if (b === undefined) throw new Error("Missing measured control.");
        if (b.rect.top >= a.rect.bottom + 1.99) break;
        if (a.layer !== b.layer || a.control.contains(b.control) || b.control.contains(a.control))
          continue;
        const dx = Math.max(b.rect.left - a.rect.right, a.rect.left - b.rect.right);
        const dy = b.rect.top - a.rect.bottom;
        if (dx < 1.99) {
          const gap = Math.round(Math.max(dx, dy) * 10) / 10;
          problems.add(`${name(a.control)} / ${name(b.control)}: ${gap}px`);
        }
      }
    }
    return { count: boxes.length, problems: [...problems].slice(0, 15) };
  });
  assert(result.count > 0, `No controls in ${scope}`);
  assert.deepEqual(
    result.problems,
    [],
    `Control spacing in ${scope}: ${result.problems.join(", ")}`,
  );
}

export async function checkSidebarSpacing(
  ui: Page,
  screenshot: (name: string) => Promise<unknown>,
) {
  const divider = ui.locator("#sidebar-resizer");
  const sections = ui.locator(".sidebar-section > .section-content");
  const filters = ui.locator(".palette-filter-toggle");
  await filters.click();
  const insets = await sections.evaluateAll((elements) =>
    elements.map((section) => {
      const style = getComputedStyle(section);
      const child = section.firstElementChild?.getBoundingClientRect();
      if (!child) throw new Error(`Empty ${section.id}`);
      const top = child.top + section.scrollTop - section.getBoundingClientRect().top;
      return { id: section.id, padding: style.padding, top };
    }),
  );
  for (const key of [undefined, "Home", "End"]) {
    if (key) await divider.press(key);
    await checkControlSpacing(ui.locator("#sidebar"));
    if (key === "Home") {
      await screenshot("sidebar-minimum");
      await ui.locator("#browse-tab").click();
      await ui.locator("#browser-results .object-row").first().waitFor();
      await checkControlSpacing(ui.locator("#model-browser"));
      await screenshot("sidebar-objects");
      await ui.locator("#create-tab").click();
    }
  }
  await divider.dblclick();
  await filters.click();
  await checkControlSpacing(ui.locator(".topbar"));
  await checkControlSpacing(ui.locator("#canvas-tools"));
  assert.equal(insets.length, 3);
  assert(
    insets.every(({ top }) => top >= 1 && top <= 2),
    JSON.stringify(insets),
  );
}

export async function checkDialogSpacing(
  dialog: Locator,
  screenshot: (name: string) => Promise<unknown>,
) {
  const ui = dialog.page();
  const size = ui.viewportSize();
  assert(size);
  await dialog.waitFor();
  await checkControlSpacing(dialog);
  await ui.setViewportSize({ width: 390, height: 650 });
  await ui.locator('#workspace[data-compact="true"]').waitFor();
  await checkControlSpacing(dialog);
  const id = await dialog.evaluate((el) => el.id || el.classList[0]);
  await screenshot(`${id}-narrow`);
  await ui.setViewportSize(size);
  await ui.locator('#workspace[data-compact="false"]').waitFor();
}
