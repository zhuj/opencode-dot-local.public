import { archimateApplicationCooperation } from "../packs/archimate/layouts/application-cooperation.js";
import { archimateCapabilityMap } from "../packs/archimate/layouts/capability-map.js";
import { archimateDeployment } from "../packs/archimate/layouts/deployment.js";
import { archimateImplementation } from "../packs/archimate/layouts/implementation.js";
import { archimateMotivation } from "../packs/archimate/layouts/motivation.js";
import { archimateOrganization } from "../packs/archimate/layouts/organization.js";
import { archimateProcessSpine } from "../packs/archimate/layouts/process-spine.js";
import {
  consumerStack,
  informationHierarchy,
  motivationUp,
  traceability,
} from "../packs/archimate/layouts/reading-patterns.js";
import { archimateRealizationLayers } from "../packs/archimate/layouts/realization-layers.js";
import { safeDeliveryLanes } from "../packs/safe/layouts/delivery-lanes.js";
import { safeGovernance } from "../packs/safe/layouts/governance.js";
import { safeOutcomeEvidence } from "../packs/safe/layouts/outcome-evidence.js";
import { safePiBoard } from "../packs/safe/layouts/pi-board.js";
import { safeWorkBreakdown } from "../packs/safe/layouts/work-breakdown.js";
import type { TypedViewLayout } from "./contracts.js";

/** Algorithms live with their owning subsystem; the editor only discovers and invokes this contract. */
export const typedViewLayouts: readonly TypedViewLayout[] = [
  safePiBoard,
  safeWorkBreakdown,
  safeOutcomeEvidence,
  safeGovernance,
  safeDeliveryLanes,
  archimateOrganization,
  archimateProcessSpine,
  archimateRealizationLayers,
  archimateApplicationCooperation,
  archimateDeployment,
  archimateCapabilityMap,
  archimateMotivation,
  archimateImplementation,
  consumerStack,
  informationHierarchy,
  motivationUp,
  traceability,
];
