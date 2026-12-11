import { enhanceSearchableSelect } from "./searchable-select.js";

/** Enhance controls as dialogs/inspector rows appear; native listboxes keep their selection model. */
export function watchSearchableSelects(root: Document | HTMLElement = document): () => void {
  const enhance = (node: Node) => {
    if (node instanceof HTMLSelectElement) enhanceSearchableSelect(node);
    if (node instanceof Element || node instanceof Document)
      for (const select of node.querySelectorAll<HTMLSelectElement>("select"))
        enhanceSearchableSelect(select);
  };
  enhance(root);
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") enhance(record.target);
      else for (const node of record.addedNodes) enhance(node);
    }
  });
  observer.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["multiple", "size"],
  });
  return () => observer.disconnect();
}
