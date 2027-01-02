import assert from "node:assert/strict";
import type { Page } from "playwright-core";

export async function checkSectionMemory(
  ui: Page,
  chooseNode: (id: string) => Promise<void>,
  chooseEdge: () => Promise<void>,
) {
  const panel = ui.locator("#inspector-content");
  const open = (selector: string) =>
    panel.locator(selector).evaluate((el) => el.hasAttribute("open"));
  const toggle = (selector: string) => panel.locator(`${selector} > summary`).press("Enter");
  await toggle(".node-layout-hints");
  await toggle(".usage-views");
  await chooseNode("b");
  assert(await open(".node-layout-hints"), "Nodes share schematic layout visibility");
  assert(await open(".usage-views"), "Nodes remember the views section");
  await chooseEdge();
  assert(!(await open(".usage-views")), "Node preferences must not expand relationship sections");
  await toggle("#relationship-endpoints");
  await chooseNode("a");
  assert(await open(".usage-views"));
  await toggle(".usage-views");
  assert(await open(".node-layout-hints"));
  await toggle(".node-layout-hints");
  await ui.reload();
  await ui.locator('#canvas-host [data-node-id="node:a"]').waitFor();
  await chooseEdge();
  assert(await open("#relationship-endpoints"), "Relationship endpoints stay open");
  await toggle("#relationship-endpoints");
  await chooseNode("a");
  assert(!(await open(".node-layout-hints")), "An immediate reload retains the last collapse");
}

export async function checkCanvasFocus(ui: Page, screenshot: (name: string) => Promise<unknown>) {
  const focus = ui.getByRole("button", { name: "Canvas focus mode", exact: true });
  assert(await focus.isVisible(), "A focus mode toggle is available in the toolbar");
  const width = () => ui.locator("#canvas-host").evaluate((host) => host.clientWidth);
  const viewport = ui.viewportSize();
  assert(viewport);
  await ui.locator("#toggle-views-section").click();
  await ui.locator("#inspector-resizer").press("Home");
  const initial = await width();
  await focus.press("Enter");
  assert.equal(await focus.getAttribute("aria-pressed"), "true");
  assert((await width()) > initial + 400);
  for (const id of ["sidebar", "inspector", "sidebar-resizer", "inspector-resizer"]) {
    assert(!(await ui.locator(`#${id}`).isVisible()), id);
  }
  await screenshot("canvas-focus");
  await ui.setViewportSize({ width: 600, height: 600 });
  await ui.locator('#workspace[data-compact="true"]').waitFor();
  assert.equal(await width(), 600);
  await focus.press("Space");
  assert(await ui.locator("#sidebar-rail").isVisible());
  assert(await ui.locator("#toggle-inspector").isVisible());
  assert(!(await ui.locator("#inspector-badge").isVisible()));
  await ui.locator("#toggle-inspector").press("Enter");
  assert(await ui.locator("#inspector-badge").isVisible());
  await ui.keyboard.press("Escape");
  assert(!(await ui.locator("#inspector-badge").isVisible()));
  await ui.setViewportSize(viewport);
  await ui.locator('#workspace[data-compact="false"]').waitFor();
  assert.equal(await width(), initial);
  assert.equal(await ui.locator("#inspector-resizer").getAttribute("aria-valuenow"), "220");
  assert(await ui.locator("#toggle-views-section-rail").isVisible());
  assert(await ui.locator("#entity-label").isVisible());
  await ui.locator("#toggle-views-section-rail").click();
  await ui.locator("#inspector-resizer").dblclick();
}

export async function checkPaletteShortcuts(
  ui: Page,
  screenshot: (name: string) => Promise<unknown>,
) {
  const palette = ui.locator("#palette");
  const filters = palette.locator(".palette-filter-toggle");
  const system = palette.getByLabel("Palette system", { exact: true });
  const search = palette.getByLabel("Search palette", { exact: true });
  await search.waitFor();
  assert.equal(await filters.getAttribute("aria-expanded"), "false");
  assert(!(await system.isVisible()));
  await filters.press("Enter");
  await system.selectOption("archimate4");
  await filters.press("Space");
  assert.equal(await filters.textContent(), "Filters (1)");
  assert(
    await palette.locator(".palette-filter-actions").evaluate((row) => row.clientHeight <= 28),
    "Active filters, count and reset fit a single row at the default width",
  );
  assert(await palette.getByRole("button", { name: "Reset filters" }).isVisible());
  await search.fill("Business Actor");
  const actor = palette.locator('.palette-item:has([aria-label="Add Business Actor"])');
  const pin = actor.locator(".palette-pin");
  const count = palette.locator(".palette-result-count");
  const before = await count.textContent();
  await pin.press("Space");
  assert.equal(await pin.getAttribute("aria-pressed"), "true");
  assert(await pin.evaluate((button) => button === document.activeElement));
  assert.equal(await count.textContent(), before);
  const pinned = palette.locator('[data-palette-section="pinned"]');
  const recent = palette.locator('[data-palette-section="recent"]');
  const shortcut = pinned.locator("[data-shortcut-tool]");
  const dragType = await shortcut.evaluate((item) => {
    const dataTransfer = new DataTransfer();
    item.dispatchEvent(new DragEvent("dragstart", { dataTransfer, cancelable: true }));
    item.dispatchEvent(new DragEvent("dragend", { dataTransfer }));
    return dataTransfer.getData("application/x-glsp-node-type");
  });
  assert.equal(dragType, "businessActor", "Drag uses the type ID in the current model");
  await shortcut.press("Enter");
  await actor.locator('.palette-tool[aria-pressed="true"]').waitFor();
  await ui.keyboard.press("Escape");
  await actor.locator('.palette-tool[aria-pressed="false"]').waitFor();
  assert(!(await recent.isVisible()), "Pinned tools are not repeated in Recent");
  await search.fill("Association");
  assert(!(await pinned.isVisible()));
  const connect = palette.getByRole("button", { name: "Connect Association", exact: true });
  await connect.press("Enter");
  await palette.locator('[aria-label="Connect Association"][aria-pressed="true"]').waitFor();
  await ui.keyboard.press("Escape");
  await ui.reload();
  await ui.locator('#canvas-host [data-node-id="node:a"]').waitFor();
  await pinned.locator("[data-shortcut-tool]").waitFor();
  assert.match((await pinned.textContent()) ?? "", /Business Actor/);
  assert.match((await recent.textContent()) ?? "", /Association/);
  await screenshot("palette-shortcuts");
  await pinned.locator(".palette-pin").press("Enter");
  assert(!(await pinned.isVisible()));
  assert.equal(await recent.locator("[data-shortcut-tool]").count(), 2);
  assert(
    await recent
      .locator('[data-shortcut-id="businessActor"] .palette-pin')
      .evaluate((button) => button === document.activeElement),
    "Keyboard focus follows the tool when unpinning it",
  );
  await palette.getByRole("button", { name: "Reset filters" }).click();
  assert.equal(await system.inputValue(), "");
  assert(await search.evaluate((field) => field === document.activeElement));
}
