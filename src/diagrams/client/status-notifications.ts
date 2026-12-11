import { FeatureModule, onAction, StatusAction } from "@eclipse-glsp/client";

/** The workspace owns loading progress; keep server failures on its existing notification path. */
export function statusNotificationsModule(
  report: (message: string, severity: string) => void,
): FeatureModule {
  return new FeatureModule(
    (bind, _unbind, isBound) => {
      onAction({ bind, isBound }, StatusAction.KIND, (action) => {
        if (!StatusAction.is(action) || !action.message.trim()) return;
        if (
          action.severity === "WARNING" ||
          action.severity === "ERROR" ||
          action.severity === "FATAL"
        ) {
          report(action.message, action.severity);
        }
        // INFO/NONE/OK are consumed here instead of creating the SDK's duplicate status overlay.
      });
    },
    { featureId: Symbol("workspaceStatusNotifications") },
  );
}
