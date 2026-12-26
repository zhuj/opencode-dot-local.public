import { lookup } from "node:dns/promises";
import type { IncomingMessage, Server } from "node:http";
import { isIP } from "node:net";
import { DomainError } from "../contracts.js";

/** A bind address, not a URL or a host:port pair. */
export function normalizeHost(input: string): string {
  if (typeof input !== "string" || !input || input !== input.trim()) {
    throw new DomainError(
      "INVALID_HOST_OPTION",
      "--host must be an IP address or hostname.",
      [],
      400,
    );
  }
  const host = input.startsWith("[") && input.endsWith("]") ? input.slice(1, -1) : input;
  if (isIP(host)) {
    // Scoped IPv6 literals cannot be represented in browser URL authorities.
    if (host.includes("%"))
      throw new DomainError(
        "INVALID_HOST_OPTION",
        "--host does not support scoped IPv6 addresses.",
        [],
        400,
      );
    return canonicalHostname(host);
  }
  if (
    host.length > 253 ||
    !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.?$/.test(
      host,
    )
  ) {
    throw new DomainError(
      "INVALID_HOST_OPTION",
      "--host must be an IP address or hostname without a scheme, path, or port.",
      [],
      400,
    );
  }
  try {
    return canonicalHostname(host);
  } catch {
    throw new DomainError(
      "INVALID_HOST_OPTION",
      "--host must be a valid IP address or hostname.",
      [],
      400,
    );
  }
}

function canonicalHostname(host: string): string {
  const bare = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  const value = new URL(`http://${isIP(bare) === 6 ? `[${bare}]` : bare}`).hostname;
  return value.startsWith("[") ? value.slice(1, -1) : value.toLowerCase();
}

function addresses(host: string): string[] {
  const normalized = canonicalHostname(host);
  // Node reports IPv4 clients of a dual-stack IPv6 socket as mapped IPv6.
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(normalized);
  if (!mapped) return [normalized];
  const high = Number.parseInt(mapped[1], 16),
    low = Number.parseInt(mapped[2], 16);
  return [normalized, [high >> 8, high & 255, low >> 8, low & 255].join(".")];
}

function isLoopback(host: string): boolean {
  // IP literals only: a hostname such as "127.example.com" must never pass
  // on text alone (it need not resolve to a loopback interface).
  if (isIP(host) === 4) return host.startsWith("127.");
  return host === "::1";
}

/** True when a bound socket address is a loopback address (incl. v4-mapped). */
export function isLoopbackAddress(address: string): boolean {
  return addresses(address).some(isLoopback);
}

/**
 * True when a bind host resolves exclusively to loopback addresses. IP
 * literals are checked directly; hostnames (including "localhost") are
 * resolved and every result must be loopback. Resolution failure is false.
 */
export async function isLoopbackBindHost(host: string): Promise<boolean> {
  const normalized = canonicalHostname(host);
  if (isIP(normalized)) return isLoopback(normalized);
  try {
    const resolved = await lookup(normalized, { all: true, verbatim: true });
    return resolved.length > 0 && resolved.every((entry) => isLoopback(entry.address));
  } catch {
    return false;
  }
}

export function serverUrl(host: string, port: number): string {
  const target = host === "0.0.0.0" ? "127.0.0.1" : host === "::" ? "::1" : host;
  return `http://${isIP(target) === 6 ? `[${target}]` : target}:${port}`;
}

/** Shared by HTTP and WebSocket upgrades, including wildcard and IPv6 binds. */
export function validateServerRequest(
  request: IncomingMessage,
  server: Server,
  configuredHost?: string,
  requireOrigin = false,
): URL {
  const address = server.address();
  if (!address || typeof address === "string")
    throw new DomainError("SERVER_NOT_LISTENING", "The HTTP server is not listening.", [], 503);
  const authority = request.headers.host;
  if (!authority || authority.length > 320 || /[\s\\/@?#]/.test(authority)) {
    throw new DomainError("INVALID_HOST", "A valid Host header is required.", [], 403);
  }
  let origin: URL;
  try {
    origin = new URL(`http://${authority}`);
  } catch {
    throw new DomainError("INVALID_HOST", "The Host header is invalid.", [], 403);
  }
  if (Number(origin.port || 80) !== address.port)
    throw new DomainError("INVALID_HOST", "The Host header must use the listening port.", [], 403);

  const allowed = new Set<string>();
  for (const host of [configuredHost, address.address, request.socket.localAddress]) {
    if (host) for (const alias of addresses(host)) allowed.add(alias);
  }
  if ([...allowed].some(isLoopback)) {
    allowed.add("localhost");
    allowed.add("127.0.0.1");
    allowed.add("::1");
  }
  if (!allowed.has(canonicalHostname(origin.hostname))) {
    throw new DomainError(
      "INVALID_HOST",
      "Use the configured hostname or this server’s IP address.",
      [],
      403,
    );
  }
  const suppliedOrigin = request.headers.origin;
  if ((requireOrigin || suppliedOrigin !== undefined) && suppliedOrigin !== origin.origin) {
    throw new DomainError("INVALID_ORIGIN", "Cross-origin requests are not allowed.", [], 403);
  }
  if (request.headers["sec-fetch-site"] === "cross-site")
    throw new DomainError("INVALID_ORIGIN", "Cross-site requests are not allowed.", [], 403);
  let url: URL;
  try {
    url = new URL(request.url ?? "/", origin);
  } catch {
    throw new DomainError("INVALID_URL", "The request URL is invalid.", [], 400);
  }
  if (url.origin !== origin.origin)
    throw new DomainError(
      "INVALID_URL",
      "Absolute external request targets are not allowed.",
      [],
      400,
    );
  return url;
}

export function contentSecurityPolicy(origin?: string): string {
  const websocket = origin ? ` ${origin.replace(/^http:/, "ws:")}` : "";
  return (
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'" +
    websocket +
    "; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"
  );
}
