/** Browser-only export of the complete rendered graph, including sanitized HTML previews. */
export interface RenderedSvgScope {
  nodeIds: readonly string[];
  edgeIds: readonly string[];
}

const svgNamespace = "http://www.w3.org/2000/svg";
const xlinkNamespace = "http://www.w3.org/1999/xlink";
const chrome = [
  ".node-selection-ring",
  ".structree-selection-ring",
  ".node-feedback-ring",
  ".node-feedback-gap",
  ".connection-candidate",
  ".sprotty-resize-handle",
  ".sprotty-routing-handle",
  ".canvas-bend",
  ".canvas-endpoint",
  ".link-hit",
  ".port-hit",
  ".slot-toggle",
  "[data-container-handle]",
  ".sync-indicator",
  ".gesture-layer",
].join(",");
const inheritedStyle = [
  "color",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "font-variant",
  "letter-spacing",
  "line-height",
  "text-align",
  "text-anchor",
  "text-transform",
  "white-space",
  "word-break",
  "overflow-wrap",
  "visibility",
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-opacity",
  "paint-order",
  "dominant-baseline",
  "alignment-baseline",
  "list-style-type",
  "list-style-position",
  "border-collapse",
  "border-spacing",
];
const svgStyle = [
  "display",
  "opacity",
  "overflow",
  "vector-effect",
  "clip-path",
  "mask",
  "filter",
  "text-decoration",
];
const htmlStyle = [
  "display",
  "opacity",
  "box-sizing",
  "width",
  "height",
  "min-width",
  "max-width",
  "min-height",
  "max-height",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "border-top",
  "border-right",
  "border-bottom",
  "border-left",
  "border-radius",
  "background-color",
  "overflow-x",
  "overflow-y",
  "vertical-align",
  "table-layout",
  "grid-template-columns",
  "row-gap",
  "column-gap",
  "text-decoration",
  "text-underline-offset",
  "accent-color",
];

function localReferences(value: string, document: Document): string {
  return value.replace(/url\(["']?([^"')]+)["']?\)/g, (original, address: string) => {
    if (address.startsWith("#")) return `url(${address})`;
    try {
      const target = new URL(address, document.baseURI),
        current = new URL(document.URL);
      if (
        target.origin === current.origin &&
        target.pathname === current.pathname &&
        target.search === current.search &&
        target.hash
      )
        return `url(${target.hash})`;
    } catch {
      /* Unusable references cannot be made self-contained. */
    }
    return original;
  });
}

function inlineStyles(root: SVGSVGElement): void {
  const window = root.ownerDocument.defaultView!;
  const visit = (element: Element, parent?: CSSStyleDeclaration): void => {
    const computed = window.getComputedStyle(element);
    const style = (element as HTMLElement | SVGElement).style;
    const values: [string, string][] = [];
    for (const property of inheritedStyle) {
      const value = computed.getPropertyValue(property);
      if (value && (!parent || value !== parent.getPropertyValue(property)))
        values.push([property, value]);
    }
    for (const property of element.namespaceURI === svgNamespace ? svgStyle : htmlStyle) {
      const value = computed.getPropertyValue(property);
      if (value) values.push([property, value]);
    }
    // Read descendants before replacing styles, so their computed values all
    // describe the same browser layout (including relative Markdown sizing).
    for (const child of element.children) visit(child, computed);
    for (const [property, value] of values)
      style.setProperty(property, localReferences(value, root.ownerDocument));
    for (const attribute of [...element.attributes]) {
      if (attribute.name.startsWith("on") || attribute.name === "tabindex")
        element.removeAttribute(attribute.name);
      else if (attribute.value.includes("url("))
        element.setAttribute(attribute.name, localReferences(attribute.value, root.ownerDocument));
    }
  };
  visit(root);
}

/** Call while viewport culling and overview-label detachment are suspended. */
export function captureRenderedSvg(source: SVGSVGElement, scope: RenderedSvgScope): SVGSVGElement {
  const document = source.ownerDocument,
    root = source.cloneNode(true) as SVGSVGElement;
  const viewport = [...root.children].find((child) => child.localName === "g") as
    | SVGGElement
    | undefined;
  if (!viewport)
    throw new Error(
      "The rendered graph is not ready. Wait for the view to finish loading and export again.",
    );
  const nodes = new Set(scope.nodeIds),
    edges = new Set(scope.edgeIds);
  // Only logical graph objects belong to the file; tool feedback has no
  // occurrence identity. Keep each object's outer positioning wrapper.
  for (const child of [...viewport.children]) {
    const node = child.matches("[data-node-id]") ? child : child.querySelector("[data-node-id]");
    const edge = child.matches("[data-edge-id]") ? child : child.querySelector("[data-edge-id]");
    if (
      node
        ? !nodes.has(node.getAttribute("data-occurrence-id") ?? "")
        : edge
          ? !edges.has(edge.getAttribute("data-occurrence-id") ?? "")
          : child.localName !== "defs"
    )
      child.remove();
  }
  const capturedNodes = new Set(
    [...root.querySelectorAll("[data-node-id]")].map((node) =>
      node.getAttribute("data-occurrence-id"),
    ),
  );
  if (capturedNodes.size !== nodes.size || [...nodes].some((id) => !capturedNodes.has(id)))
    throw new Error(
      "The complete logical view has not finished rendering. Wait for the view to settle and export again.",
    );
  for (const element of root.querySelectorAll(chrome)) element.remove();
  for (const element of [root, ...root.querySelectorAll("*")]) {
    element.classList.remove("selected", "mouseover", "link-selected", "find-highlight");
    for (const attribute of [
      "data-connection-feedback",
      "data-gesture-muted",
      "data-sync-state",
      "data-detail-level",
    ])
      element.removeAttribute(attribute);
  }
  root.removeAttribute("id");
  root.removeAttribute("style");
  viewport.removeAttribute("transform");
  // Inert/offscreen elements still load images. Suppress every resource while
  // staging; explicit image geometry is enough to measure the scene. The later
  // inliner owns bounded, deduplicated reads of cross-model previews.
  const images = [...root.querySelectorAll("image")].map((image) => ({
    image,
    href: image.getAttribute("href"),
    xlink: image.getAttributeNS(xlinkNamespace, "href"),
  }));
  for (const { image } of images) {
    image.removeAttribute("href");
    image.removeAttributeNS(xlinkNamespace, "href");
  }
  // Resolve ordinary canvas/Markdown CSS on a noninteractive copy under the
  // same theme ancestors. Never remove selection or change zoom on the canvas.
  const staging = document.createElement("div");
  staging.setAttribute("aria-hidden", "true");
  staging.inert = true;
  const bounds = source.getBoundingClientRect();
  staging.style.cssText = `position:fixed;left:-100000px;top:0;width:${Math.max(1, bounds.width)}px;height:${Math.max(1, bounds.height)}px;pointer-events:none;`;
  source.parentElement!.append(staging);
  staging.append(root);
  try {
    const box = viewport.getBBox();
    if (![box.x, box.y, box.width, box.height].every(Number.isFinite))
      throw new Error("The rendered graph has invalid SVG bounds.");
    inlineStyles(root);
    const padding = 30,
      width = Math.max(1, box.width) + 2 * padding,
      height = Math.max(1, box.height) + 2 * padding;
    root.setAttribute("xmlns", svgNamespace);
    root.setAttribute("viewBox", `${box.x - padding} ${box.y - padding} ${width} ${height}`);
    root.setAttribute("width", String(width));
    root.setAttribute("height", String(height));
    root.style.removeProperty("width");
    root.style.removeProperty("height");
    root.style.setProperty("background", "transparent");
    root.style.setProperty("overflow", "hidden");
    root.setAttribute("data-export-renderer", "editor-rendered");
    return root;
  } finally {
    root.remove();
    staging.remove();
    for (const { image, href, xlink } of images) {
      if (href !== null) image.setAttribute("href", href);
      if (xlink !== null) image.setAttributeNS(xlinkNamespace, "href", xlink);
    }
  }
}

async function responseText(response: Response, limit: number): Promise<string> {
  if (!response.ok)
    throw new Error(`Referenced view preview could not be exported (HTTP ${response.status}).`);
  if (Number(response.headers.get("content-length")) > limit)
    throw new Error("A referenced view preview exceeds the SVG export budget.");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Referenced view preview returned no SVG.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit)
        throw new Error("A referenced view preview exceeds the SVG export budget.");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return new TextDecoder().decode(bytes);
}

function safePreviewSvg(content: string, endpointWrapper = false): string {
  const parsed = new DOMParser().parseFromString(content, "image/svg+xml");
  if (
    parsed.documentElement.localName !== "svg" ||
    parsed.querySelector("parsererror, script, foreignObject, iframe, object, embed")
  )
    throw new Error("A referenced view preview is invalid or contains nested embedded content.");
  const images = [...parsed.querySelectorAll("image")];
  if (images.length) {
    // The cross-model endpoint adds a revision footer around one target image.
    // Flatten only that transport wrapper; the target itself must be embed-free.
    const image = images[0],
      href = image.getAttribute("href") ?? "";
    if (
      !endpointWrapper ||
      images.length !== 1 ||
      image.parentElement !== parsed.documentElement ||
      !href.startsWith("data:image/svg+xml;charset=utf-8,")
    )
      throw new Error("A referenced view preview contains nested embedded content.");
    const target = safePreviewSvg(decodeURIComponent(href.slice(href.indexOf(",") + 1)));
    const nested = parsed.importNode(
      new DOMParser().parseFromString(target, "image/svg+xml").documentElement,
      true,
    );
    for (const attribute of ["x", "y", "width", "height", "preserveAspectRatio"]) {
      const value = image.getAttribute(attribute);
      if (value !== null) nested.setAttribute(attribute, value);
    }
    image.replaceWith(nested);
  }
  for (const element of parsed.querySelectorAll("*"))
    for (const attribute of element.attributes) {
      if (
        attribute.name.startsWith("on") ||
        (attribute.localName === "href" && !attribute.value.startsWith("#"))
      )
        throw new Error("A referenced view preview contains an external resource.");
    }
  return new XMLSerializer().serializeToString(parsed.documentElement);
}

/** Embed target SVG bytes so the downloaded file never depends on editor API URLs. */
export async function inlineRenderedSvgImages(
  root: SVGSVGElement,
  maxBytes: number,
): Promise<void> {
  const images = [...root.querySelectorAll<SVGImageElement>("image")];
  const resources = new Map<string, Promise<string>>();
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 10_000);
  let total = 0,
    cursor = 0;
  const resource = (href: string): Promise<string> => {
    const cached = resources.get(href);
    if (cached) return cached;
    const pending = (async () => {
      if (href.startsWith("data:image/svg+xml;charset=utf-8,")) {
        safePreviewSvg(decodeURIComponent(href.slice(href.indexOf(",") + 1)));
        return href;
      }
      const url = new URL(href, root.ownerDocument.baseURI),
        current = new URL(root.ownerDocument.URL);
      if (
        url.origin !== current.origin ||
        !/^\/api\/models\/[^/]+\/view-preview$/.test(url.pathname)
      )
        throw new Error("SVG export cannot include an image outside the editor preview endpoint.");
      const content = safePreviewSvg(
        await responseText(
          await fetch(url, { credentials: "same-origin", signal: controller.signal }),
          Math.min(maxBytes, 256 * 1024),
        ),
        true,
      );
      total += new TextEncoder().encode(content).byteLength;
      if (total > maxBytes) throw new Error("Rendered previews exceed the SVG export budget.");
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`;
    })();
    resources.set(href, pending);
    return pending;
  };
  try {
    await Promise.all(
      Array.from({ length: Math.min(4, images.length) }, async () => {
        while (cursor < images.length) {
          const image = images[cursor++];
          const href = image.getAttribute("href") ?? image.getAttributeNS(xlinkNamespace, "href");
          if (!href) continue;
          image.setAttribute("href", await resource(href));
          image.removeAttributeNS(xlinkNamespace, "href");
        }
      }),
    );
  } finally {
    controller.abort();
    clearTimeout(timer);
  }
}
