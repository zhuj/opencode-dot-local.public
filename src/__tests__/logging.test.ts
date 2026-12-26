import { expect, spyOn, test } from "bun:test";
import { formatLogMessage, withLogTimestamp } from "../logging.ts";

test("diagnostics use Unix epoch milliseconds sampled for each emission", () => {
  const now = spyOn(Date, "now").mockReturnValue(1795939200123);
  try {
    const diagnostic = { level: "warning", message: "Storage is busy.", details: { retry: 2 } };
    const logged = withLogTimestamp(diagnostic);
    expect(logged).toEqual({ ...diagnostic, timestamp: 1795939200123 });
    expect(logged.details).toBe(diagnostic.details);
    expect(diagnostic).not.toHaveProperty("timestamp");
    expect(formatLogMessage("[mcp] Storage is busy.")).toBe(
      "[1795939200123] [mcp] Storage is busy.",
    );

    now.mockReturnValue(1795939200456);
    expect(withLogTimestamp({ ...diagnostic, timestamp: 1 }).timestamp).toBe(1795939200456);
    expect(formatLogMessage("Retry finished.")).toBe("[1795939200456] Retry finished.");
  } finally {
    now.mockRestore();
  }
});
