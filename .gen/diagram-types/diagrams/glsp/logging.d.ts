import { ContainerModule } from "inversify";
/** Load after createAppModule; its LoggerFactory resolves this binding dynamically. */
export declare function glspLoggingModule(): ContainerModule;
