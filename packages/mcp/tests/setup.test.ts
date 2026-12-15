import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { EnvloApiClient, createEnvloMcpContext, createEnvloMcpServer } from "../src/index.js";
import { SAVE_API_KEY } from "../src/api/setup.js";
import { ENVLO_MCP_INSTRUCTIONS } from "../src/server.js";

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
      return new Response(
        JSON.stringify({
          apiKey: "envlo_test_secret",
          organization: { slug: "agent" },
          inbox: { address: "inbox@dev.agent.envlomail.com" },
        }),
        { status: 201 },
      );
    }) as typeof fetch;

    try {
      const { isError, body } = await callSetup({ name: "First organization" });
      expect(isError).toBe(false);
      expect(body.apiKey).toBe("envlo_test_secret");
      expect(body.saveAs).toBe("ENVLO_API_KEY");
      expect(body.requiredAction).toBe(SAVE_API_KEY);
      expect(calls[0]?.url).toBe("http://127.0.0.1:3000/v1/agent/setup");
      expect(calls[0]?.init?.method).toBe("POST");
      const headers = calls[0]?.init?.headers as Record<string, string>;
      expect(headers.Authorization).toBeUndefined();
      expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ name: "First organization" });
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
      return new Response(
        JSON.stringify({
          apiKey: "envlo_test_secret",
          organization: { name: "Acme", slug: "acme" },
          inbox: { address: "inbox@dev.acme.envlomail.com" },
        }),
        { status: 201 },
      );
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
        name: "Acme agent",
        organizationName: "Acme",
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
      return new Response(
        JSON.stringify({
          organization: { slug: "agent" },
          inbox: { address: "inbox@dev.agent.envlomail.com" },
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
      const headers = calls[0]?.init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer envlo_test_secret");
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
      if (String(url).endsWith("/v1/inboxes")) {
        return new Response(JSON.stringify({ inboxes: [] }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          apiKey: "envlo_test_secret",
          organization: { slug: "agent" },
          inbox: { address: "inbox@dev.agent.envlomail.com" },
        }),
        { status: 201 },
      );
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
