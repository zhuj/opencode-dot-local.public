import type { Page } from "playwright-core";

/** Observe caught CSP failures as well as errors, including in disposable workers. */
export async function observeContentSecurityPolicy(
  page: Page,
  violations: unknown[],
): Promise<void> {
  const prefix = "[smoke CSP] ";
  const observer = `
globalThis.addEventListener("securitypolicyviolation", event => {
  console.warn(${JSON.stringify(prefix)} + JSON.stringify({
    realm: typeof document === "undefined" ? "worker" : "document",
    blockedURI: event.blockedURI,
    directive: event.effectiveDirective,
    sourceFile: event.sourceFile,
    lineNumber: event.lineNumber
  }));
});
`;
  page.on("console", (message) => {
    if (message.text().startsWith(prefix))
      violations.push(JSON.parse(message.text().slice(prefix.length)));
  });
  await page.addInitScript({ content: observer });
  // Worker violations do not reach the document. Prepend a listener before these
  // self-contained bundles initialize; retain the server's production CSP headers.
  await page.route(
    /\/assets\/(?:query|schematic-layout|force-layout)-worker\.js(?:\?.*)?$/,
    async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: observer + (await response.text()) });
    },
  );
}
