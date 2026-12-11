import { applicationCooperation } from "./archimate/application-cooperation.js";
import { applicationUsage } from "./archimate/application-usage.js";
import { capabilityRealization } from "./archimate/capability-realization.js";
import { eventProcess } from "./archimate/event-process.js";
import { organization } from "./archimate/organization.js";
import { serviceRealization } from "./archimate/service-realization.js";
import { technologyDeployment } from "./archimate/technology-deployment.js";
import type { PrefillRecipe } from "./contracts.js";
import { crossSubsystemRecipes } from "./cross-subsystem.js";
import { connectSelected } from "./generic/connect-selected.js";
import { expandNeighborhood } from "./generic/expand-neighborhood.js";
import { artDelivery } from "./safe/art-delivery.js";
import { epicTraceability } from "./safe/epic-traceability.js";
import { piObjectives } from "./safe/pi-objectives.js";
import { teamDelivery } from "./safe/team-delivery.js";
import { changeImpact } from "./structree/change-impact.js";
import { contractsInterfaces } from "./structree/contracts-interfaces.js";
import { decisionsEvidence } from "./structree/decisions-evidence.js";
import { experimentEvidence } from "./structree/experiment-evidence.js";
import { featureTraceability } from "./structree/feature-traceability.js";
import { projectOverview } from "./structree/project-overview.js";
import { requirementsCoverage } from "./structree/requirements-coverage.js";
import { scenarioVerification } from "./structree/scenario-verification.js";
import { typeInventory } from "./type-inventory.js";

/** Each entry owns its dialog schema, query plan and source links in a separate TS file. */
export const viewPrefillCatalog: readonly PrefillRecipe[] = [
  ...crossSubsystemRecipes,
  typeInventory,
  expandNeighborhood,
  connectSelected,
  teamDelivery,
  artDelivery,
  piObjectives,
  epicTraceability,
  organization,
  eventProcess,
  serviceRealization,
  applicationUsage,
  applicationCooperation,
  technologyDeployment,
  capabilityRealization,
  projectOverview,
  featureTraceability,
  requirementsCoverage,
  scenarioVerification,
  contractsInterfaces,
  changeImpact,
  decisionsEvidence,
  experimentEvidence,
];
