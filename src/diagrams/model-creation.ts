import { ModelCreatedProjectionError, type ModelSnapshot } from "./contracts.js";

export interface CommittedModelProjectionBlock {
  readonly committed: true;
  readonly receipt: { readonly modelId: string };
  readonly projection: {
    readonly status: "blocked";
    readonly code: string;
    readonly message: string;
  };
}

export async function modelCreationOutcome(
  work: Promise<ModelSnapshot>,
): Promise<{ readonly snapshot: ModelSnapshot } | CommittedModelProjectionBlock> {
  try {
    return { snapshot: await work };
  } catch (error) {
    if (!(error instanceof ModelCreatedProjectionError)) throw error;
    return {
      committed: true,
      receipt: { modelId: error.modelId },
      projection: { status: "blocked", code: error.projectionCode, message: error.message },
    };
  }
}
