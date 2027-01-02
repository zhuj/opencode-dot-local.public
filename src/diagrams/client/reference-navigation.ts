import type { ModelDocument } from "../contracts.js";
import { ALL_VIEW_ID } from "../packs/view-types.js";
import { type ViewReferenceAddress, viewReferenceAddressSchema } from "../view-references.js";
import type { ModelObservation } from "./profile-load.js";

/** An explicit reference never inherits the current/default model or view. */
export function referenceNavigationAddress(
  modelId?: string,
  viewId?: string,
): ViewReferenceAddress {
  const parsed = viewReferenceAddressSchema.safeParse({ modelId, viewId });
  if (!parsed.success)
    throw new Error(
      `The referenced view address "${modelId ?? "(missing model)"}/${viewId ?? "(missing view)"}" is invalid.`,
    );
  return parsed.data;
}

export function assertReferencedView(
  document: Pick<ModelDocument, "id" | "views">,
  address: ViewReferenceAddress,
): void {
  const target = `${address.modelId}/${address.viewId}`;
  if (document.id !== address.modelId)
    throw new Error(`Referenced model "${address.modelId}" was not found for view "${target}".`);
  if (address.viewId !== ALL_VIEW_ID && !Object.hasOwn(document.views, address.viewId))
    throw new Error(`Referenced view "${target}" was not found.`);
}

/** Read the canonical target once, even if an older cache still contains it.
 * A superseded request cannot navigate or report an obsolete failure. */
export async function readReferencedModel<T extends ModelObservation>(
  address: ViewReferenceAddress,
  read: (modelId: string) => Promise<T>,
  isCurrent: () => boolean = () => true,
): Promise<T | undefined> {
  if (!isCurrent()) return;
  let observation: T;
  try {
    observation = await read(address.modelId);
  } catch (error) {
    if (!isCurrent()) return;
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not open referenced view "${address.modelId}/${address.viewId}": ${reason}`,
      { cause: error },
    );
  }
  if (!isCurrent()) return;
  assertReferencedView(observation.snapshot.document, address);
  return observation;
}
