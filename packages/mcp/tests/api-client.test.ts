import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  DEFAULT_ENVLO_API_URL,
  EnvloApiClient,
  createEnvloMcpContext,
  createEnvloMcpServer,
  readEnvloApiConfig,
} from "../src/index.js";

describe("Envlo API config", () => {
  it("stays off until an API key is set", () => {
    expect(readEnvloApiConfig({})).toBeNull();
  });

  it("defaults the base URL to production", () => {
    expect(readEnvloApiConfig({ ENVLO_API_KEY: " envlo_test_key " })).toEqual({
      baseUrl: DEFAULT_ENVLO_API_URL,
      apiKey: "envlo_test_key",
    });
  });

  it("uses ENVLO_API_URL when set", () => {
    expect(
      readEnvloApiConfig({
        ENVLO_API_KEY: "envlo_test_key",
        ENVLO_API_URL: "http://localhost:3000/",
      }),
    ).toEqual({
      baseUrl: "http://localhost:3000",
      apiKey: "envlo_test_key",
    });
  });
});

describe("Envlo API client", () => {
  it("sends the key and surfaces the API error", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ error: "This network already has the maximum number of organizations." }), {
        status: 429,
      });
    };
    const client = new EnvloApiClient(
      { baseUrl: "https://api.envlo.dev", apiKey: "envlo_test_key" },
      fetchImpl,
    );

    await expect(client.request("GET", "/v1/inboxes")).rejects.toThrow(
      "This network already has the maximum number of organizations.",
    );
    expect(calls[0]?.url).toBe("https://api.envlo.dev/v1/inboxes");
    const headers = calls[0]?.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer envlo_test_key");
  });
});

describe("API-backed tools", () => {
  it("creates an inbox through the Envlo API", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(
        JSON.stringify({
          inbox: {
            id: "inb_1",
            address: "agent@dev.agent.envlomail.com",
          },
        }),
        { status: 201 },
      );
    };
    const ctx = await createEnvloMcpContext({
      stateDriver: "memory",
      bootstrapSenderFromEnv: false,
      api: new EnvloApiClient(
        { baseUrl: "http://localhost:3000", apiKey: "envlo_test_key" },
        fetchImpl,
      ),
    });
    const server = createEnvloMcpServer({ context: ctx });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "0.0.0" });
    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const result = await client.callTool({
      name: "create_inbox",
      arguments: { localPart: "agent", displayName: "Agent" },
    });
    const text = (result.content as Array<{ text?: string }>).map((part) => part.text ?? "").join("");
    const parsed = JSON.parse(text) as { inbox: { address: string } };

    expect(parsed.inbox.address).toBe("agent@dev.agent.envlomail.com");
    expect(calls[0]?.url).toBe("http://localhost:3000/v1/inboxes");
    expect(calls[0]?.init?.method).toBe("POST");
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      localPart: "agent",
      displayName: "Agent",
    });
  });

  it("creates an API key before ENVLO_API_KEY is set", async () => {
    const previousUrl = process.env.ENVLO_API_URL;
    process.env.ENVLO_API_URL = "http://localhost:3000";
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response(
        JSON.stringify({
          apiKey: "envlo_test_secret",
          canSend: false,
          organization: { slug: "agent" },
        }),
        { status: 201 },
      );
    }) as typeof fetch;

    try {
      const ctx = await createEnvloMcpContext({
        stateDriver: "memory",
        bootstrapSenderFromEnv: false,
      });
      const server = createEnvloMcpServer({ context: ctx });
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: "test", version: "0.0.0" });
      await server.connect(serverTransport);
      await client.connect(clientTransport);

      const result = await client.callTool({
        name: "create_api_key",
        arguments: { name: "Colleague" },
      });
      const text = (result.content as Array<{ text?: string }>).map((part) => part.text ?? "").join("");
      const parsed = JSON.parse(text) as { apiKey: string; saveAs: string; canSend: boolean };

      expect(parsed.apiKey).toBe("envlo_test_secret");
      expect(parsed.canSend).toBe(false);
      expect(parsed.saveAs).toBe("ENVLO_API_KEY");
      expect(calls[0]?.url).toBe("http://localhost:3000/v1/agent/keys");
      expect(calls[0]?.init?.method).toBe("POST");
      const headers = calls[0]?.init?.headers as Record<string, string>;
      expect(headers.Authorization).toBeUndefined();
      expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ name: "Colleague" });
    } finally {
      globalThis.fetch = originalFetch;
      if (previousUrl === undefined) delete process.env.ENVLO_API_URL;
      else process.env.ENVLO_API_URL = previousUrl;
    }
  });
});
