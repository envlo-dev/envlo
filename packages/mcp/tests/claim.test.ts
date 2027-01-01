import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MISSING_API_KEY, EnvloApiClient, createEnvloMcpContext, createEnvloMcpServer } from "../src/index.js";

async function callClaim(options: { envKey?: string; clientKey?: string } = {}) {
  const previousKey = process.env.ENVLO_API_KEY;
  if (options.envKey === undefined) delete process.env.ENVLO_API_KEY;
  else process.env.ENVLO_API_KEY = options.envKey;
  const ctx = await createEnvloMcpContext({
    stateDriver: "memory",
    bootstrapSenderFromEnv: false,
    api: new EnvloApiClient({
      baseUrl: "http://127.0.0.1:3000",
      apiKey: options.clientKey ?? "",
    }),
  });
  const server = createEnvloMcpServer({ context: ctx });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const listed = await client.listTools();
  const claim = listed.tools.find((tool) => tool.name === "claim");
  const result = await client.callTool({ name: "claim", arguments: {} });
  const text = (result.content as Array<{ text?: string }>).map((part) => part.text ?? "").join("");
  if (previousKey === undefined) delete process.env.ENVLO_API_KEY;
  else process.env.ENVLO_API_KEY = previousKey;
  return {
    isError: Boolean(result.isError),
    body: JSON.parse(text) as Record<string, unknown>,
    inputSchema: claim?.inputSchema,
  };
}

describe("claim tool", () => {
  it("asks for the API key when none is available", async () => {
    const { isError, body, inputSchema } = await callClaim();
    expect(isError).toBe(true);
    expect(body.error).toBe(MISSING_API_KEY);
    expect(inputSchema?.properties ?? {}).toEqual({});
  });

  it("sends the process API key and returns the claim link", async () => {
    const previousUrl = process.env.ENVLO_API_URL;
    process.env.ENVLO_API_URL = "http://127.0.0.1:3000";
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response(
        JSON.stringify({
          alreadyClaimed: false,
          url: "http://localhost:5174/claim/token",
          organization: { slug: "acme" },
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    try {
      const { isError, body } = await callClaim({ clientKey: "envlo_test_secret" });
      expect(isError).toBe(false);
      expect(body.url).toBe("http://localhost:5174/claim/token");
      expect(body.tellTheUser).toEqual([
        "You can sign in and open this organization in the Envlo dashboard.",
        "You can rename it, invite other people, and manage inboxes.",
        "Sending stays off until you claim this organization. The API key the agent already has can send after that.",
        "After you claim it, deleting the organization keeps the data for 30 days. Before a verified person claims it, deletion removes it immediately.",
        "If nobody claims it within 7 days of creation, the organization, inbox, and API key are deleted.",
      ]);
      expect(calls[0]?.url).toBe("http://127.0.0.1:3000/v1/agent/claim");
      const headers = calls[0]?.init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer envlo_test_secret");
    } finally {
      globalThis.fetch = originalFetch;
      if (previousUrl === undefined) delete process.env.ENVLO_API_URL;
      else process.env.ENVLO_API_URL = previousUrl;
    }
  });
});
