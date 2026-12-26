/** Runtime boundary for the executable entry points; node:* APIs run inside Bun. */
export function requireBunRuntime(
  version = (globalThis as { Bun?: { version?: string } }).Bun?.version,
): void {
  const parts = version && /^(\d+)\.(\d+)\.(\d+)(?:([-+]).*)?$/.exec(version);
  if (!parts)
    throw new Error(
      "This project requires Bun 1.4.5 or newer. Start it with bun, not a Node.js executable.",
    );
  const [major, minor, patch] = parts.slice(1, 4).map(Number);
  if (
    major < 1 ||
    (major === 1 &&
      (minor < 4 || (minor === 4 && (patch < 5 || (patch === 5 && parts[4] === "-")))))
  ) {
    throw new Error(`Bun ${version} is too old. Install Bun 1.4.5 or newer.`);
  }
}
