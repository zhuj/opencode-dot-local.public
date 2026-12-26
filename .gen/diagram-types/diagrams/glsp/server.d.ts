import "reflect-metadata";
import type { Server } from "node:http";
import { type PlatformService } from "../contracts.js";
export declare function attachGlsp(server: Server, service: PlatformService, options?: {
    host?: string;
}): Promise<{
    dispose(): Promise<void>;
}>;
