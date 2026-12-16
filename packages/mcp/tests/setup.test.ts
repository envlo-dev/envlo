import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { EnvloApiClient, createEnvloMcpContext, createEnvloMcpServer } from "../src/index.js";
import { SAVE_API_KEY } from "../src/api/setup.js";
import { ENVLO_MCP_INSTRUCTIONS } from "../src/server.js";

function provisionResponse(url: string, init?: RequestInit): Response {
  const path = String(url);
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
  if (path.endsWith("/v1/agent/organizations")) {
    return new Response(
      JSON.stringify({
        organization: { id: "org1", name: "Agent", slug: "agent" },
        bootstrapToken: "boot",
        purgeAt: "2026-12-23T00:00:00.000Z",
      }),
      { status: 201 },
    );
  }
  if (path.endsWith("/v1/agent/users")) {
    return new Response(
      JSON.stringify({ user: { id: "user1", purgeAt: "2026-12-23T00:00:00.000Z" } }),
      { status: 201 },
    );
  }
  if (path.endsWith("/v1/agent/members")) {
    return new Response(JSON.stringify({ member: { id: "member1", userId: "user1" } }), { status: 201 });
  }
  if (path.endsWith("/v1/agent/environments")) {
    const slug = body.slug === "prod" ? "prod" : "dev";
    return new Response(
      JSON.stringify({
        environment: { id: slug === "prod" ? "env-prod" : "env-dev", slug, name: body.name, isProduction: slug === "prod" },
      }),
      { status: 201 },
    );
  }
  if (path.endsWith("/v1/agent/keys")) {
    return new Response(
      JSON.stringify({ apiKey: "envlo_test_secret", organization: { id: "org1", slug: "agent" } }),
      { status: 201 },
    );
  }
  if (init?.method === "GET") {
    return new Response(JSON.stringify({ inboxes: [] }), { status: 200 });
  }
  return new Response(
    JSON.stringify({ inbox: { id: "inb1", address: "inbox@dev.agent.envlomail.com" } }),
    { status: 201 },
  );
}

async function callSetup(args: Record<string, unknown>) {
  const ctx = await createEnvloMcpContext({
    stateDriver: "memory",
    bootstrapSenderFromEnv: false,
    api: new EnvloApiClient({ baseUrl: "http://127.0.0.1:3000", apiKey: "" }),
  });
  const server = createEnvloMcpServer({ context: ctx });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const result = await client.callTool({ name: "setup", arguments: args });
  const text = (result.content as Array<{ text?: string }>).map((part) => part.text ?? "").join("");
  return { isError: Boolean(result.isError), body: JSON.parse(text) as Record<string, unknown> };
}

describe("setup tool", () => {
  it("creates an organization when no API key is sent", async () => {
    const previousUrl = process.env.ENVLO_API_URL;
    const previousKey = process.env.ENVLO_API_KEY;
    delete process.env.ENVLO_API_KEY;
    process.env.ENVLO_API_URL = "http://127.0.0.1:3000";
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return provisionResponse(String(url), init);
    }) as typeof fetch;

    try {
      const { isError, body } = await callSetup({ name: "First organization" });
      expect(isError).toBe(false);
      expect(body.apiKey).toBe("envlo_test_secret");
      expect(body.saveAs).toBe("ENVLO_API_KEY");
      expect(body.requiredAction).toBe(SAVE_API_KEY);
      expect(calls.map((call) => new URL(call.url).pathname)).toEqual([
        "/v1/agent/organizations",
        "/v1/agent/users",
        "/v1/agent/members",
        "/v1/agent/environments",
        "/v1/agent/environments",
        "/v1/agent/keys",
        "/v1/inboxes",
      ]);
      expect(calls[0]?.init?.method).toBe("POST");
      const orgHeaders = calls[0]?.init?.headers as Record<string, string>;
      expect(orgHeaders.Authorization).toBeUndefined();
      expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({});
      expect(JSON.parse(String(calls[5]?.init?.body))).toEqual({
        organizationId: "org1",
        bootstrapToken: "boot",
        environmentId: "env-dev",
        name: "First organization",
      });
      const keyHeaders = calls[5]?.init?.headers as Record<string, string>;
      expect(keyHeaders.Authorization).toBeUndefined();
      expect(JSON.parse(String(calls[6]?.init?.body))).toEqual({
        localPart: "inbox",
        displayName: "First organization",
      });
      const inboxHeaders = calls[6]?.init?.headers as Record<string, string>;
      expect(inboxHeaders.Authorization).toBe("Bearer envlo_test_secret");
    } finally {
      globalThis.fetch = originalFetch;
      if (previousUrl === undefined) delete process.env.ENVLO_API_URL;
      else process.env.ENVLO_API_URL = previousUrl;
      if (previousKey === undefined) delete process.env.ENVLO_API_KEY;
      else process.env.ENVLO_API_KEY = previousKey;
    }
  });

  it("sends an organization name when the agent provides one", async () => {
    const previousKey = process.env.ENVLO_API_KEY;
    delete process.env.ENVLO_API_KEY;
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return provisionResponse(String(url), init);
    }) as typeof fetch;

    try {
      const { isError, body } = await callSetup({
        name: "Acme agent",
        organizationName: "Acme",
      });
      expect(isError).toBe(false);
      expect(body.saveAs).toBe("ENVLO_API_KEY");
      expect(String(body.requiredAction)).toContain("cannot be recovered");
      expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
        organizationName: "Acme",
      });
      const keyCall = calls.find((call) => call.url.endsWith("/v1/agent/keys"));
      expect(JSON.parse(String(keyCall?.init?.body))).toEqual({
        organizationId: "org1",
        bootstrapToken: "boot",
        environmentId: "env-dev",
        name: "Acme agent",
      });
    } finally {
      globalThis.fetch = originalFetch;
      if (previousKey === undefined) delete process.env.ENVLO_API_KEY;
      else process.env.ENVLO_API_KEY = previousKey;
    }
  });

  it("sends the API key on a repeat call and does not invent a new secret", async () => {
    const previousKey = process.env.ENVLO_API_KEY;
    delete process.env.ENVLO_API_KEY;
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      const path = String(url);
      if (path.endsWith("/v1/whoami")) {
        return new Response(
          JSON.stringify({
            organizationId: "org1",
            environment: { id: "env1", slug: "dev", name: "Development" },
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          inboxes: [{ id: "inb1", address: "inbox@dev.agent.envlomail.com" }],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    try {
      const { isError, body } = await callSetup({ apiKey: "envlo_test_secret" });
      expect(isError).toBe(false);
      expect(body.apiKey).toBeUndefined();
      expect(body.saveAs).toBeUndefined();
      expect(body.requiredAction).toBeUndefined();
      expect(body.alreadySetup).toBe(true);
      expect(calls.map((call) => new URL(call.url).pathname)).toEqual([
        "/v1/whoami",
        "/v1/inboxes",
      ]);
      const headers = calls[0]?.init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer envlo_test_secret");
      expect(calls[0]?.init?.method).toBe("GET");
    } finally {
      globalThis.fetch = originalFetch;
      if (previousKey === undefined) delete process.env.ENVLO_API_KEY;
      else process.env.ENVLO_API_KEY = previousKey;
    }
  });

  it("keeps the setup key for later tools in this process", async () => {
    const previousUrl = process.env.ENVLO_API_URL;
    const previousKey = process.env.ENVLO_API_KEY;
    delete process.env.ENVLO_API_KEY;
    process.env.ENVLO_API_URL = "http://127.0.0.1:3000";
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return provisionResponse(String(url), init);
    }) as typeof fetch;

    try {
      const api = new EnvloApiClient({ baseUrl: "http://127.0.0.1:3000", apiKey: "" });
      const ctx = await createEnvloMcpContext({
        stateDriver: "memory",
        bootstrapSenderFromEnv: false,
        api,
      });
      const server = createEnvloMcpServer({ context: ctx });
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: "test", version: "0.0.0" });
      await server.connect(serverTransport);
      await client.connect(clientTransport);

      expect(client.getInstructions()).toBe(ENVLO_MCP_INSTRUCTIONS);

      const before = await client.callTool({ name: "list_inboxes", arguments: {} });
      expect(Boolean(before.isError)).toBe(true);

      const setup = await client.callTool({ name: "setup", arguments: { name: "Agent" } });
      expect(Boolean(setup.isError)).toBe(false);

      const after = await client.callTool({ name: "list_inboxes", arguments: {} });
      expect(Boolean(after.isError)).toBe(false);
      const listCall = calls.find((call) => call.url.endsWith("/v1/inboxes"));
      const headers = listCall?.init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer envlo_test_secret");
      expect(calls.some((call) => call.url.endsWith("/v1/inboxes") && !call.init?.headers)).toBe(false);
    } finally {
      globalThis.fetch = originalFetch;
      if (previousUrl === undefined) delete process.env.ENVLO_API_URL;
      else process.env.ENVLO_API_URL = previousUrl;
      if (previousKey === undefined) delete process.env.ENVLO_API_KEY;
      else process.env.ENVLO_API_KEY = previousKey;
    }
  });
});
