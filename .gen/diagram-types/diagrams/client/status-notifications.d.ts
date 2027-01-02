import { FeatureModule } from "@eclipse-glsp/client";
/** The workspace owns loading progress; keep server failures on its existing notification path. */
export declare function statusNotificationsModule(report: (message: string, severity: string) => void): FeatureModule;
