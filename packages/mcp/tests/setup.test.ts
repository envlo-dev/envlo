import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createEnvloMcpContext, createEnvloMcpServer } from "../src/index.js";

async function callSetup(args: Record<string, unknown>) {
  const ctx = await createEnvloMcpContext({
    stateDriver: "memory",
    bootstrapSenderFromEnv: false,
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
      expect(body.requiredAction).toBe(
        "Save apiKey as ENVLO_API_KEY now, before you do anything else. This secret is shown only this once and cannot be recovered. claim and every later Envlo tool fail without it.",
      );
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
});
