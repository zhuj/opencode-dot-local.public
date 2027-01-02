import { afterEach, expect, test } from "bun:test";
import { createAgentTransport } from "./agent-workspace-transport.js";

const STORAGE_KEY = "dot-local.agent-workspace-token";

interface FakeHost {
  voiceContentType?: string;
  token: string;
  expiresAt: number;
  lifetimeMs: number;
  renewCalls: number;
  renewalsFail: boolean;
  config: (tokenHeader: string | undefined) => unknown;
  rotate: () => string;
}

function jsonResponse(status: number, data: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    body: null,
  };
}

const activity = {
  sequence: 0,
  sessions: [],
  runs: [],
  messages: [],
  attention: [],
  toolInvocations: [],
  counts: {},
};

let host: FakeHost;
let storageValues: Map<string, string>;
let saved: { fetch: typeof fetch; localStorage: PropertyDescriptor | undefined };

function installHost(lifetimeMs: number) {
  let serial = 0;
  host = {
    token: `token-${++serial}`,
    expiresAt: Date.now() + lifetimeMs,
    lifetimeMs,
    renewCalls: 0,
    renewalsFail: false,
    config(tokenHeader) {
      const valid = tokenHeader === host.token && Date.now() < host.expiresAt;
      return {
        enabled: true,
        token: valid ? host.token : null,
        tokenExpiresAt: host.expiresAt,
        tokenLifetimeMs: host.lifetimeMs,
        workspaceId: "workspace-1",
        profiles: [],
        limits: {},
      };
    },
    rotate() {
      host.token = `token-${++serial}`;
      host.expiresAt = Date.now() + host.lifetimeMs;
      return host.token;
    },
  };
  storageValues = new Map();
  saved = {
    fetch: globalThis.fetch,
    localStorage: Object.getOwnPropertyDescriptor(globalThis, "localStorage"),
  };
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => storageValues.get(key) ?? null,
      setItem: (key: string, value: string) => void storageValues.set(key, value),
      removeItem: (key: string) => void storageValues.delete(key),
    },
  });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input), "http://test").pathname;
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const presented = headers["X-Agent-Token"];
    if (path === "/api/agent/config") return jsonResponse(200, host.config(presented));
    if (path === "/api/agent/bootstrap") {
      const body = JSON.parse(String(init?.body ?? "{}")) as { code?: string };
      if (body.code !== "good-code")
        return jsonResponse(403, { error: { code: "AGENT_BOOTSTRAP_REQUIRED", message: "bad" } });
      return jsonResponse(200, host.config(host.token));
    }
    if (path === "/api/agent/bootstrap/renew") {
      host.renewCalls += 1;
      if (host.renewalsFail || presented !== host.token || Date.now() >= host.expiresAt)
        return jsonResponse(403, { error: { code: "AGENT_AUTH_REQUIRED", message: "stale" } });
      host.rotate();
      return jsonResponse(200, host.config(host.token));
    }
    if (path === "/api/agent/activity") {
      if (presented !== host.token || Date.now() >= host.expiresAt)
        return jsonResponse(403, { error: { code: "AGENT_AUTH_REQUIRED", message: "stale" } });
      return jsonResponse(200, activity);
    }
    if (path === "/api/agent/voice/transcribe") {
      host.voiceContentType = String((init?.headers as Record<string, string>)?.["Content-Type"]);
      if (presented !== host.token)
        return jsonResponse(403, { error: { code: "AGENT_AUTH_REQUIRED", message: "stale" } });
      return jsonResponse(200, {
        text: "transcribed text",
        provider: "Fake",
        attemptedProviders: ["Groq"],
      });
    }
    if (path === "/api/agent/voice/command") {
      if (presented !== host.token)
        return jsonResponse(403, { error: { code: "AGENT_AUTH_REQUIRED", message: "stale" } });
      const body = JSON.parse(String(init?.body ?? "{}")) as { transcript?: string };
      return jsonResponse(200, {
        transcript: body.transcript,
        action: { name: "search", args: { query: "release" } },
        provider: "Fake",
        attemptedProviders: [],
      });
    }
    if (path === "/api/agent/events") return jsonResponse(500, { error: { message: "no stream" } });
    return jsonResponse(404, { error: { message: "missing" } });
  }) as typeof fetch;
}

function storedToken(): { token: string; expiresAt: number } | undefined {
  const raw = storageValues.get(STORAGE_KEY);
  return raw ? (JSON.parse(raw) as { token: string; expiresAt: number }) : undefined;
}

async function until(predicate: () => boolean, timeoutMs = 4_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error("Timed out waiting for transport state.");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

afterEach(() => {
  globalThis.fetch = saved.fetch;
  if (saved.localStorage) Object.defineProperty(globalThis, "localStorage", saved.localStorage);
  else Reflect.deleteProperty(globalThis, "localStorage");
});

function transport(prompt: () => Promise<string | undefined>) {
  return createAgentTransport(
    () => {},
    () => {},
    () => {},
    () => {},
    prompt,
  );
}

test("exchanged token persists locally and a fresh transport reuses it without prompting", async () => {
  installHost(600_000);
  let prompts = 0;
  const first = transport(async () => {
    prompts += 1;
    return "good-code";
  });
  try {
    const bootstrap = await first.start();
    expect(prompts).toBe(1);
    expect(bootstrap?.token).toBe(host.token);
    expect(storedToken()?.token).toBe(host.token);
  } finally {
    first.dispose();
  }
  const second = transport(async () => {
    prompts += 1;
    return undefined;
  });
  try {
    const bootstrap = await second.start();
    expect(prompts).toBe(1);
    expect(bootstrap?.token).toBe(host.token);
  } finally {
    second.dispose();
  }
});

test("background renewal rotates the token after 75% of its lifetime and persists the fresh one", async () => {
  installHost(400);
  const client = transport(async () => "good-code");
  try {
    await client.start();
    const firstToken = storedToken()?.token;
    expect(firstToken).toBe(host.token);
    await until(() => host.renewCalls >= 1 && storedToken()?.token !== firstToken);
    expect(storedToken()?.token).toBe(host.token);
    expect(host.token).not.toBe(firstToken);
  } finally {
    client.dispose();
  }
});

test("failed renewals retry each cycle, then an obsolete token is dropped and renewal stays silent", async () => {
  installHost(400);
  host.renewalsFail = true;
  const client = transport(async () => "good-code");
  try {
    await client.start();
    await until(() => host.renewCalls >= 2);
    await until(() => storedToken() === undefined);
    const callsWhenObsolete = host.renewCalls;
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(host.renewCalls).toBe(callsWhenObsolete);
  } finally {
    client.dispose();
  }
});

test("an expired stored token is discarded and the user is prompted for a fresh code", async () => {
  installHost(600_000);
  storageValues.set(
    STORAGE_KEY,
    JSON.stringify({
      token: "stale-token",
      expiresAt: Date.now() - 1_000,
      lifetimeMs: 600_000,
      workspaceId: "workspace-1",
    }),
  );
  let prompts = 0;
  const client = transport(async () => {
    prompts += 1;
    return "good-code";
  });
  try {
    const bootstrap = await client.start();
    expect(prompts).toBe(1);
    expect(bootstrap?.token).toBe(host.token);
    expect(storedToken()?.token).toBe(host.token);
  } finally {
    client.dispose();
  }
});

test("transcribeAudio posts the blob with the session token and returns the transcript", async () => {
  installHost(600_000);
  const client = transport(async () => "good-code");
  try {
    await client.start();
    const result = await client.transcribeAudio(new Blob(["spoken"], { type: "audio/webm" }), {
      language: "en",
    });
    expect(result).toEqual({
      text: "transcribed text",
      provider: "Fake",
      attemptedProviders: ["Groq"],
    });
    expect(host.voiceContentType).toBe("audio/webm");
  } finally {
    client.dispose();
  }
});

test("interpretCommand posts the transcript and returns the validated action", async () => {
  installHost(600_000);
  const client = transport(async () => "good-code");
  try {
    await client.start();
    const result = await client.interpretCommand("find release");
    expect(result).toEqual({
      action: { name: "search", args: { query: "release" } },
      provider: "Fake",
      attemptedProviders: [],
    });
  } finally {
    client.dispose();
  }
});
