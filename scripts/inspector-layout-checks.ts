import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { checkControlSpacing, checkDialogSpacing } from "./editor-spacing-checks.ts";

/** Run against the autosave fixture, where both endpoints and a manual joint are editable. */
export async function checkInspectorLayout(
  ui: Page,
  selection: "node" | "edge",
  screenshot: (name: string) => Promise<unknown>,
): Promise<void> {
  const panel = ui.locator("#inspector-content");
  const actions = panel.locator(":scope > .inspector-actions:first-child button");
  const divider = ui.locator("#inspector-resizer");
  const sameRow = async (selector: string, count: number) => {
    const rects = await panel.locator(selector).evaluateAll((elements) =>
      elements.map((element) => {
        const { top, left, right } = element.getBoundingClientRect();
        return { top, left, right };
      }),
    );
    assert.equal(rects.length, count, selector);
    const [first] = rects;
    assert(first, selector);
    let previousRight: number | undefined;
    for (const { top, left, right } of rects) {
      assert(right > left && Math.abs(top - first.top) < 2, selector);
      if (previousRight !== undefined) assert(left >= previousRight, selector);
      previousRight = right;
    }
  };
  const checks = await actions.evaluateAll((buttons) =>
    buttons.map((button) => ({
      title: button.getAttribute("title"),
      label: button.getAttribute("aria-label"),
      icon: !!button.querySelector('svg[aria-hidden="true"]'),
    })),
  );
  assert(checks.length >= 3);
  assert(checks.every(({ title, label, icon }) => title && title === label && icon));
  assert(checks.some(({ label }) => label === "Delete everywhere…"));
  assert(checks.some(({ label }) => label === "Remove from view"));
  const badge = ui.locator(".inspector-heading #inspector-badge");
  const type = selection === "node" ? "Business Actor" : "Association";
  assert.match((await badge.textContent()) ?? "", new RegExp(type));
  assert.equal(await panel.locator(".inspector-type-help").count(), 0);
  const aboutType = badge.getByRole("button", { name: `About ${type}`, exact: true });
  await aboutType.press("Enter");
  const typeHelp = ui.getByRole("dialog", { name: type, exact: true });
  const description = await typeHelp.locator(".information-summary").textContent();
  await typeHelp.getByRole("button", { name: "Close information" }).press("Enter");
  const infoPanel = ui.locator("#usage-popover");
  await panel.getByRole("button", { name: "Info", exact: true }).press("Enter");
  await infoPanel.getByRole("button", { name: "Pinned", exact: true }).click();
  assert.doesNotMatch((await infoPanel.textContent()) ?? "", /Use Pin|Double-click a node/);
  await infoPanel.getByRole("button", { name: "Pin", exact: true }).click();
  assert(description);
  assert.deepEqual(await infoPanel.locator(".usage-type-description").allTextContents(), [
    description,
  ]);
  assert.equal(await infoPanel.locator('[data-usage-focus="view:@all"]').count(), 0);
  assert.equal(await infoPanel.locator(".usage-row.current").count(), 1);
  assert.match((await infoPanel.locator(".usage-caption").textContent()) ?? "", /^1 view ·/);
  if (selection === "edge")
    assert.match((await infoPanel.locator(".usage-endpoints").textContent()) ?? "", /→/);
  await checkControlSpacing(infoPanel);
  await screenshot(`${selection}-info`);
  await infoPanel.getByRole("button", { name: "Close info" }).press("Enter");
  if (selection === "node") {
    assert.equal(await panel.locator(".node-geometry .information-button").count(), 0);
    const scope = panel.locator('[data-inspector-section="In this view"]');
    await scope.locator("h3").hover();
    const info = ui.getByRole("dialog", { name: "In this view", exact: true });
    await info.waitFor({ timeout: 3000 });
    assert.match((await info.textContent()) ?? "", /only to this occurrence/);
    const help = scope.getByRole("button", { name: "About In this view", exact: true });
    await help.press("Enter");
    assert.equal(await info.getAttribute("data-pinned"), "true");
    await info.getByRole("button", { name: "Close information" }).press("Enter");
    await info.waitFor({ state: "hidden" });
    assert(await help.evaluate((button) => button === document.activeElement));
    await panel.locator(".node-layout-hints > summary").click();
    await panel.locator(".ports-editor > summary").click();
    await panel.locator(".port-card > summary").click();
    assert.equal(
      await panel.getByText("Allowed relationships", { exact: true }).isVisible(),
      false,
    );
  } else {
    assert.equal(await panel.locator(".route-point .information-button").count(), 0);
    await panel.locator("#relationship-endpoints-summary").click();
  }
  for (const key of [undefined, "Home", "End"]) {
    if (key) await divider.press(key);
    const width = Number(await divider.getAttribute("aria-valuenow"));
    if (key === "Home") assert.equal(width, 220);
    else if (key === "End") assert(width >= 440);
    else assert.equal(width, 280);
    await screenshot(`${selection}-fields-${width}`);
    await checkControlSpacing(ui.locator("#inspector"));
    await sameRow(":scope > .inspector-actions button", checks.length);
    assert(await ui.locator("#inspector-body").evaluate((el) => el.scrollWidth <= el.clientWidth));
    if (selection === "node") {
      await sameRow("#node-x, #node-y", 2);
      await sameRow("#node-width, #node-height", 2);
      await sameRow("#node-layout-band, #node-layout-order", 2);
      await sameRow(
        '.port-card input[aria-label="Port ID"], .port-card input[aria-label="Label"]',
        2,
      );
      await sameRow(
        '.port-card [aria-label="Side in this view"], .port-card input[type="number"]',
        2,
      );
      if (key === "End") await sameRow(".node-geometry input", 4);
    } else {
      await sameRow(".route-point input", 2);
      await sameRow("#edge-routing, #edge-route-mode", 2);
      await sameRow(
        "#relationship-property-sourceMultiplicity, #relationship-property-targetMultiplicity",
        2,
      );
      for (const role of ["source", "target"]) {
        const id = `#relationship-${role}`;
        await sameRow(`${id}, button[aria-label="Choose ${role} object…"], ${id}-port`, 3);
      }
    }
  }
  if (selection === "edge") {
    const sticky = await ui.locator("#inspector-body").evaluate((body) => {
      const toolbar = body.querySelector(".inspector-actions");
      if (!toolbar) return false;
      body.scrollTop = body.scrollHeight;
      const bounds = toolbar.getBoundingClientRect();
      const visible = body.scrollTop > 0 && bounds.top >= body.getBoundingClientRect().top;
      body.scrollTop = 0;
      return visible;
    });
    assert(sticky, "Actions stay above the scrolled relationship fields");
  }
  await divider.dblclick();
  if (selection === "node") {
    await panel.locator(".ports-editor > summary").click();
    await panel.locator(".node-layout-hints > summary").click();
    await ui.locator("#new-model").click();
    const model = ui.locator("#model-dialog");
    await checkDialogSpacing(model, screenshot);
    await model.getByRole("button", { name: "About starting palette" }).press("Enter");
    assert.match(
      (await model.locator(".information-panel").textContent()) ?? "",
      /initial palette/,
    );
    await ui.keyboard.press("Escape");
    assert(await model.locator('.information-panel[data-pinned="true"]').isVisible());
    await model.getByRole("button", { name: "Close information" }).press("Enter");
    await ui.locator("#cancel-model").click();
    await ui.locator("#new-view").click();
    const view = ui.locator("#view-dialog");
    await checkDialogSpacing(view, screenshot);
    await view.getByRole("button", { name: "About Start with a purpose" }).press("Enter");
    assert.match((await view.locator(".information-panel").textContent()) ?? "", /view type/);
    await view.getByRole("button", { name: "Close information" }).press("Enter");
    await ui.locator("#cancel-view").click();
    await ui.locator('#canvas-host [data-node-id="node:a"]').click({
      button: "right",
      position: { x: 40, y: 30 },
    });
    await ui.locator('[data-action-id="node-actions"]').click();
    const dialog = ui.locator("#node-action-dialog");
    await checkDialogSpacing(dialog, screenshot);
    await dialog.getByRole("button", { name: "About Properties", exact: true }).press("Enter");
    assert.match((await dialog.locator(".information-panel").textContent()) ?? "", /inspector/);
    await dialog.getByRole("button", { name: "Close information" }).press("Enter");
    await screenshot("node-actions");
    await dialog.locator('[data-node-action="close"]').click();
  } else {
    const choose = panel.getByRole("button", { name: "Choose source object…" });
    await choose.press("Enter");
    await ui.getByRole("dialog", { name: "Source object" }).waitFor();
    await checkDialogSpacing(ui.getByRole("dialog", { name: "Source object" }), screenshot);
    await ui.keyboard.press("Escape");
    await ui.getByRole("dialog", { name: "Source object" }).waitFor({ state: "hidden" });
    assert(await choose.evaluate((button) => button === document.activeElement));
    await panel.locator("#relationship-endpoints-summary").click();
    await panel.getByRole("button", { name: "Edit conditions & evidence…" }).press("Enter");
    const editor = ui.locator(".assertion-editor");
    await editor.getByRole("button", { name: "About Evidence", exact: true }).press("Enter");
    assert.match((await editor.locator(".information-panel").textContent()) ?? "", /source URI/);
    await ui.keyboard.press("Escape");
    assert(await editor.locator('.information-panel[data-pinned="true"]').isVisible());
    await editor.getByRole("button", { name: "Close information" }).press("Enter");
    await editor.getByRole("button", { name: "Add evidence source" }).click();
    await editor.getByText("History, attribution & inference", { exact: true }).click();
    assert(
      await editor.evaluate((dialog) => {
        dialog.scrollTop = 0;
        const footer = dialog.querySelector("footer")?.getBoundingClientRect();
        if (!footer) return false;
        return (
          dialog.scrollHeight > dialog.clientHeight &&
          Math.abs(footer.bottom - dialog.getBoundingClientRect().bottom) < 2
        );
      }),
      "Cancel and Save should be visible above the fold in the long metadata dialog",
    );
    await screenshot("conditions-evidence");
    await checkDialogSpacing(editor, screenshot);
    // An empty evidence reference is invalid. Show the error alongside the actions, not offscreen.
    await editor.getByRole("button", { name: "Save statement metadata" }).press("Enter");
    const feedback = editor.locator("footer .assertion-error");
    await feedback.waitFor();
    assert.match((await feedback.textContent()) ?? "", /evidence/i);
    assert(
      await feedback.evaluate((notice) => {
        const rect = notice.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= window.innerHeight;
      }),
    );
    await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  }
}
