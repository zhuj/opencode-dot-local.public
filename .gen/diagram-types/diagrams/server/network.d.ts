import type { IncomingMessage, Server } from "node:http";
/** A bind address, not a URL or a host:port pair. */
export declare function normalizeHost(input: string): string;
/** True when a bound socket address is a loopback address (incl. v4-mapped). */
export declare function isLoopbackAddress(address: string): boolean;
/**
 * True when a bind host resolves exclusively to loopback addresses. IP
 * literals are checked directly; hostnames (including "localhost") are
 * resolved and every result must be loopback. Resolution failure is false.
 */
export declare function isLoopbackBindHost(host: string): Promise<boolean>;
export declare function serverUrl(host: string, port: number): string;
/** Shared by HTTP and WebSocket upgrades, including wildcard and IPv6 binds. */
export declare function validateServerRequest(request: IncomingMessage, server: Server, configuredHost?: string, requireOrigin?: boolean): URL;
export declare function contentSecurityPolicy(origin?: string): string;
