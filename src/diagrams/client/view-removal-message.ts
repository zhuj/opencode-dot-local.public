import type { DiagramView } from "../contracts.js";

export function viewRemovalMessage(message: string, view?: Pick<DiagramView, "sources">): string {
  return view?.sources?.some((source) => source.enabled !== false)
    ? `${message} A source refresh can restore matching placements. To keep them out, edit the view’s source rules.`
    : message;
}
