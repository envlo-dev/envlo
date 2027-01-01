import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  MISSING_API_KEY,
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
  it("requires an API key before calling the API", async () => {
    const calls: Array<{ url: string }> = [];
    const fetchImpl = async (url: string) => {
      calls.push({ url });
      return new Response(JSON.stringify({ inboxes: [] }), { status: 200 });
    };
    const client = new EnvloApiClient(
      { baseUrl: "https://api.envlo.dev", apiKey: "" },
      fetchImpl,
    );

    await expect(client.request("GET", "/v1/inboxes")).rejects.toThrow(MISSING_API_KEY);
    expect(calls).toHaveLength(0);

    client.setApiKey(" envlo_test_secret ");
    await client.request("GET", "/v1/inboxes");
    expect(calls).toHaveLength(1);
  });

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

    const listed = await client.listTools();
    const names = listed.tools.map((tool) => tool.name);
    expect(names).not.toContain("setup");
    expect(names).toContain("claim");
    expect(names).not.toContain("create_api_key");
    expect(names).toContain("get_send_quota");
    expect(names).toContain("list_unread_messages");
    expect(names).toContain("list_unread_threads");
    expect(names).toContain("label_message");
    expect(names).toContain("mark_message_read");
    expect(names).toContain("create_webhook");
    expect(names).not.toContain("wait_for_email");
    expect(names).not.toContain("manage_draft_approval");

    expect(parsed.inbox.address).toBe("agent@dev.agent.envlomail.com");
    expect(calls[0]?.url).toBe("http://localhost:3000/v1/inboxes");
    expect(calls[0]?.init?.method).toBe("POST");
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      localPart: "agent",
      displayName: "Agent",
    });
  });

  it("lists unread mail and marks a message read", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (init?.method === "PATCH") {
        const body = init.body ? (JSON.parse(String(init.body)) as { read?: boolean; addLabels?: string[] }) : {};
        return new Response(
          JSON.stringify({
            message: {
              id: "msg_1",
              read: body.read ?? false,
              labels: body.addLabels ? ["billing"] : [],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes("/v1/threads")) {
        return new Response(
          JSON.stringify({
            threads: [{ id: "thr_1", subject: "Order", messageCount: 1 }],
            hasMore: false,
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          messages: [{ id: "msg_1", direction: "inbound", read: false, readAt: null }],
          hasMore: false,
        }),
        { status: 200 },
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

    const listed = await client.callTool({
      name: "list_unread_messages",
      arguments: { inboxId: "inb_1", limit: 50 },
    });
    const listedText = (listed.content as Array<{ text?: string }>)
      .map((part) => part.text ?? "")
      .join("");
    const unread = JSON.parse(listedText) as { messages: Array<{ id: string; read: boolean }> };
    expect(unread.messages[0]?.id).toBe("msg_1");
    expect(unread.messages[0]?.read).toBe(false);
    expect(calls[0]?.url).toBe(
      "http://localhost:3000/v1/messages?read=false&inboxId=inb_1&limit=50",
    );
    expect(calls[0]?.init?.method).toBe("GET");

    await client.callTool({
      name: "list_unread_messages",
      arguments: { order: "oldest" },
    });
    expect(calls[1]?.url).toBe("http://localhost:3000/v1/messages?read=false&order=oldest");

    const threads = await client.callTool({
      name: "list_unread_threads",
      arguments: { inboxId: "inb_1" },
    });
    const threadsText = (threads.content as Array<{ text?: string }>)
      .map((part) => part.text ?? "")
      .join("");
    expect(JSON.parse(threadsText).threads[0]?.id).toBe("thr_1");
    expect(calls[2]?.url).toBe("http://localhost:3000/v1/threads?read=false&inboxId=inb_1");

    await client.callTool({
      name: "list_unread_messages",
      arguments: { labels: ["billing", "replied"] },
    });
    expect(calls[3]?.url).toBe(
      "http://localhost:3000/v1/messages?read=false&labels=billing%2Creplied",
    );

    const labeled = await client.callTool({
      name: "label_message",
      arguments: { messageId: "msg_1", addLabels: ["Billing"], removeLabels: ["old"] },
    });
    const labeledText = (labeled.content as Array<{ text?: string }>)
      .map((part) => part.text ?? "")
      .join("");
    expect(JSON.parse(labeledText).message.labels).toEqual(["billing"]);
    expect(calls[4]?.init?.method).toBe("PATCH");
    expect(JSON.parse(String(calls[4]?.init?.body))).toEqual({
      addLabels: ["Billing"],
      removeLabels: ["old"],
    });

    const marked = await client.callTool({
      name: "mark_message_read",
      arguments: { messageId: "msg_1" },
    });
    const markedText = (marked.content as Array<{ text?: string }>)
      .map((part) => part.text ?? "")
      .join("");
    expect(JSON.parse(markedText).message.read).toBe(true);
    expect(calls[5]?.url).toBe("http://localhost:3000/v1/messages/msg_1");
    expect(calls[5]?.init?.method).toBe("PATCH");
    expect(JSON.parse(String(calls[5]?.init?.body))).toEqual({ read: true });
  });

  it("reads how many sends are left", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(
        JSON.stringify({
          plan: "free",
          canSend: true,
          sent: 1,
          limit: 2,
          remaining: 1,
          period: "day",
          resetsAt: "2026-12-13T00:00:00.000Z",
          reason: null,
        }),
        { status: 200 },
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

    const result = await client.callTool({ name: "get_send_quota", arguments: {} });
    const text = (result.content as Array<{ text?: string }>).map((part) => part.text ?? "").join("");
    const quota = JSON.parse(text) as { sent: number; remaining: number; reason: string | null };

    expect(quota.sent).toBe(1);
    expect(quota.remaining).toBe(1);
    expect(quota.reason).toBeNull();
    expect(calls[0]?.url).toBe("http://localhost:3000/v1/send-quota");
    expect(calls[0]?.init?.method).toBe("GET");
  });

  it("create_webhook registers the callback and returns the signing secret", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(
        JSON.stringify({
          webhook: { id: "whk_1", url: "https://example.com/envlo", inboxId: null },
          secret: "whsec_test",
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
      name: "create_webhook",
      arguments: { url: "https://example.com/envlo" },
    });
    const text = (result.content as Array<{ text?: string }>).map((part) => part.text ?? "").join("");
    const parsed = JSON.parse(text) as { secret: string; webhook: { id: string } };
    expect(parsed.secret).toBe("whsec_test");
    expect(parsed.webhook.id).toBe("whk_1");
    expect(calls[0]?.url).toBe("http://localhost:3000/v1/webhooks");
    expect(calls[0]?.init?.method).toBe("POST");
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ url: "https://example.com/envlo" });
  });

  it("supports inbox CRUD, thread search/delete, cross-inbox list_messages, and rich send fields", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith("/v1/inboxes/inb_1") && init?.method === "GET") {
        return new Response(JSON.stringify({ inbox: { id: "inb_1", status: "active" } }), { status: 200 });
      }
      if (url.endsWith("/v1/inboxes/inb_1") && init?.method === "PATCH") {
        return new Response(JSON.stringify({ inbox: { id: "inb_1", status: "paused" } }), { status: 200 });
      }
      if (url.endsWith("/v1/inboxes/inb_1") && init?.method === "DELETE") {
        return new Response(JSON.stringify({ deleted: "inb_1" }), { status: 200 });
      }
      if (url.endsWith("/v1/threads/thr_1") && init?.method === "DELETE") {
        return new Response(JSON.stringify({ deleted: "thr_1" }), { status: 200 });
      }
      if (url.startsWith("http://localhost:3000/v1/threads?")) {
        return new Response(JSON.stringify({ threads: [{ id: "thr_1" }], hasMore: false }), { status: 200 });
      }
      if (url.startsWith("http://localhost:3000/v1/messages?")) {
        return new Response(JSON.stringify({ messages: [{ id: "msg_1" }], hasMore: false }), { status: 200 });
      }
      return new Response(JSON.stringify({ thread: { id: "thr_2" } }), { status: 201 });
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

    await client.callTool({ name: "get_inbox", arguments: { inboxId: "inb_1" } });
    expect(calls[0]?.url).toBe("http://localhost:3000/v1/inboxes/inb_1");
    expect(calls[0]?.init?.method).toBe("GET");

    await client.callTool({
      name: "update_inbox",
      arguments: { inboxId: "inb_1", status: "paused", replyTo: "support@example.com" },
    });
    expect(calls[1]?.init?.method).toBe("PATCH");
    expect(JSON.parse(String(calls[1]?.init?.body))).toEqual({
      status: "paused",
      replyTo: "support@example.com",
    });

    await client.callTool({ name: "delete_inbox", arguments: { inboxId: "inb_1" } });
    expect(calls[2]?.init?.method).toBe("DELETE");

    await client.callTool({
      name: "list_threads",
      arguments: { inboxId: "inb_1", q: "Order #1042", read: true, limit: 25 },
    });
    expect(calls[3]?.url).toBe(
      "http://localhost:3000/v1/threads?read=true&inboxId=inb_1&q=Order+%231042&limit=25",
    );

    await client.callTool({
      name: "list_messages",
      arguments: { inboxId: "inb_1", read: true, labels: ["billing"] },
    });
    expect(calls[4]?.url).toBe(
      "http://localhost:3000/v1/messages?read=true&inboxId=inb_1&labels=billing",
    );

    await client.callTool({ name: "delete_thread", arguments: { threadId: "thr_1" } });
    expect(calls[5]?.url).toBe("http://localhost:3000/v1/threads/thr_1");
    expect(calls[5]?.init?.method).toBe("DELETE");

    await client.callTool({
      name: "send_email",
      arguments: {
        inboxId: "inb_1",
        to: ["customer@example.com"],
        cc: ["ops@example.com"],
        subject: "Invoice",
        html: "<p>Attached</p>",
        fromName: "Billing Bot",
        headers: { "X-Ticket": "1042" },
      },
    });
    expect(calls[6]?.url).toBe("http://localhost:3000/v1/inboxes/inb_1/threads");
    expect(JSON.parse(String(calls[6]?.init?.body))).toEqual({
      to: ["customer@example.com"],
      cc: ["ops@example.com"],
      subject: "Invoice",
      html: "<p>Attached</p>",
      fromName: "Billing Bot",
      headers: { "X-Ticket": "1042" },
    });
  });

  it("applies read filters when list_messages is given a threadId", async () => {
    const fetchImpl = async () =>
      new Response(
        JSON.stringify({
          thread: {
            id: "thr_1",
            inboxId: "inb_1",
            messages: [
              { id: "msg_read", inboxId: "inb_1", read: true, labels: ["billing"] },
              { id: "msg_unread", inboxId: "inb_1", read: false, labels: [] },
            ],
          },
        }),
        { status: 200 },
      );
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

    const listed = await client.callTool({
      name: "list_messages",
      arguments: { threadId: "thr_1", read: false },
    });
    const listedText = (listed.content as Array<{ text?: string }>)
      .map((part) => part.text ?? "")
      .join("");
    expect(JSON.parse(listedText)).toEqual({
      threadId: "thr_1",
      messages: [{ id: "msg_unread", inboxId: "inb_1", read: false, labels: [] }],
      hasMore: false,
    });

    await client.close();
    await server.close();
    await ctx.close();
  });
});
