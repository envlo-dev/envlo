import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { clampWaitTimeoutMs } from "../bridge/wait.js";
import { toolError, toolJson } from "../result.js";
import {
  createInboxInputSchema,
  forwardThreadInputSchema,
  listInboxesInputSchema,
  listMessagesInputSchema,
  readThreadInputSchema,
  replyToThreadInputSchema,
  sendEmailInputSchema,
  waitForEmailInputSchema,
  type CreateInboxArgs,
  type ForwardThreadArgs,
  type ListMessagesArgs,
  type ReadThreadArgs,
  type ReplyToThreadArgs,
  type SendEmailArgs,
  type WaitForEmailArgs,
} from "../schemas.js";
import { EnvloApiClient } from "./client.js";

type ToolExtra = { signal: AbortSignal };

type ApiThread = {
  id: string;
  inboxId: string;
  subject: string;
  messageCount: number;
  lastMessageAt: string;
};

type ApiMessage = {
  id: string;
  direction: string;
  fromAddress: string;
  subject: string;
  textBody: string | null;
};

type ApiThreadDetail = ApiThread & { messages: ApiMessage[] };

function localPartFrom(args: CreateInboxArgs): string {
  const explicit = args.localPart?.trim().toLowerCase();
  if (explicit) return explicit;
  const address = args.address?.trim().toLowerCase() ?? "";
  const at = address.indexOf("@");
  return at > 0 ? address.slice(0, at) : address;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

function signature(thread: ApiThread): string {
  return `${thread.messageCount}:${thread.lastMessageAt}`;
}

/**
 * The same eight tools, backed by the Envlo machine API instead of the local store.
 */
export function registerApiTools(server: McpServer, api: EnvloApiClient): void {
  server.registerTool(
    "create_inbox",
    {
      title: "Create inbox",
      description:
        "Create an inbox in the Envlo API. Pass localPart. The API assigns the full address. Sending stays off until a human links an account.",
      inputSchema: createInboxInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (args: CreateInboxArgs) => {
      try {
        const localPart = localPartFrom(args);
        if (!localPart) {
          return toolError("Pass localPart, or an address whose part before @ will be used.");
        }
        const created = await api.request<{ inbox: unknown }>("POST", "/v1/inboxes", {
          localPart,
          ...(args.displayName !== undefined ? { displayName: args.displayName } : {}),
          ...(args.metadata !== undefined ? { metadata: args.metadata } : {}),
        });
        return toolJson(created);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "list_inboxes",
    {
      title: "List inboxes",
      description: "List inboxes for this API key's organization and environment.",
      inputSchema: listInboxesInputSchema,
      annotations: { readOnlyHint: true },
    },
    async () => {
      try {
        const listed = await api.request<{ inboxes: unknown[] }>("GET", "/v1/inboxes");
        return toolJson(listed);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "list_messages",
    {
      title: "List messages",
      description: "List messages in a thread from the Envlo API, oldest first.",
      inputSchema: listMessagesInputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args: ListMessagesArgs) => {
      try {
        const detail = await api.request<{ thread: ApiThreadDetail }>(
          "GET",
          `/v1/threads/${encodeURIComponent(args.threadId)}`,
        );
        return toolJson({
          threadId: args.threadId,
          messages: detail.thread.messages,
        });
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "read_thread",
    {
      title: "Read thread",
      description: "Read a thread and its messages from the Envlo API.",
      inputSchema: readThreadInputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args: ReadThreadArgs) => {
      try {
        const detail = await api.request<{ thread: ApiThreadDetail }>(
          "GET",
          `/v1/threads/${encodeURIComponent(args.threadId)}`,
        );
        return toolJson(detail);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "wait_for_email",
    {
      title: "Wait for email",
      description:
        "Poll the Envlo API until a new message arrives in the inbox, or the wait ends (max 20s).",
      inputSchema: waitForEmailInputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args: WaitForEmailArgs, extra: ToolExtra) => {
      try {
        return toolJson(await waitForApiEmail(api, args, extra.signal));
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return toolJson({
            matched: false,
            reason: "aborted",
            inboxId: args.inboxId,
            threadId: args.threadId ?? null,
            message: null,
          });
        }
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "reply_to_thread",
    {
      title: "Reply to thread",
      description:
        "Reply on a thread through the Envlo API. A receive-only key is rejected until a human links an account.",
      inputSchema: replyToThreadInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async (args: ReplyToThreadArgs) => {
      try {
        const result = await api.request(
          "POST",
          `/v1/threads/${encodeURIComponent(args.threadId)}/messages`,
          {
            text: args.markdown,
            ...(args.to !== undefined ? { to: args.to } : {}),
            ...(args.subject !== undefined ? { subject: args.subject } : {}),
          },
        );
        return toolJson(result);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "send_email",
    {
      title: "Send email",
      description:
        "Send mail through the Envlo API. A receive-only key is rejected until a human links an account.",
      inputSchema: sendEmailInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async (args: SendEmailArgs) => {
      try {
        if (args.threadId) {
          const result = await api.request(
            "POST",
            `/v1/threads/${encodeURIComponent(args.threadId)}/messages`,
            { text: args.markdown, to: args.to, subject: args.subject },
          );
          return toolJson(result);
        }
        const result = await api.request(
          "POST",
          `/v1/inboxes/${encodeURIComponent(args.inboxId)}/threads`,
          { to: args.to, subject: args.subject, text: args.markdown },
        );
        return toolJson(result);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "forward_thread",
    {
      title: "Forward thread",
      description:
        "Forward a thread as a new message through the Envlo API. A receive-only key is rejected until a human links an account.",
      inputSchema: forwardThreadInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async (args: ForwardThreadArgs) => {
      try {
        const detail = await api.request<{ thread: ApiThreadDetail }>(
          "GET",
          `/v1/threads/${encodeURIComponent(args.threadId)}`,
        );
        const thread = detail.thread;
        const latest = thread.messages.at(-1);
        const quoted = thread.messages
          .map((message) => {
            const body = message.textBody?.trim() || "(no body)";
            return `From: ${message.fromAddress}\n${body}`;
          })
          .join("\n\n");
        const preface = args.markdown?.trim();
        const text = preface ? `${preface}\n\n${quoted}` : quoted;
        const subject =
          args.subject ??
          (thread.subject.toLowerCase().startsWith("fwd:")
            ? thread.subject
            : `Fwd: ${thread.subject}`);
        const result = await api.request(
          "POST",
          `/v1/inboxes/${encodeURIComponent(thread.inboxId)}/threads`,
          {
            to: args.to,
            subject,
            text: text || `Forwarded thread ${args.threadId}`,
          },
        );
        return toolJson({ ...((result as object) ?? {}), forwardedFrom: latest?.id ?? null });
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );
}

async function waitForApiEmail(
  api: EnvloApiClient,
  args: WaitForEmailArgs,
  signal: AbortSignal,
) {
  const timeoutMs = clampWaitTimeoutMs(args.timeoutMs);
  const started = Date.now();
  const listPath = `/v1/threads?inboxId=${encodeURIComponent(args.inboxId)}`;
  const initial = await api.request<{ threads: ApiThread[] }>("GET", listPath);
  const seen = new Map(initial.threads.map((thread) => [thread.id, signature(thread)]));

  while (Date.now() - started < timeoutMs) {
    const remaining = timeoutMs - (Date.now() - started);
    await sleep(Math.min(1000, remaining), signal);
    const listed = await api.request<{ threads: ApiThread[] }>("GET", listPath);
    for (const thread of listed.threads) {
      if (args.threadId && thread.id !== args.threadId) continue;
      if (seen.get(thread.id) === signature(thread)) continue;
      const detail = await api.request<{ thread: ApiThreadDetail }>(
        "GET",
        `/v1/threads/${encodeURIComponent(thread.id)}`,
      );
      const message = newestMatch(detail.thread.messages, args);
      if (!message) {
        seen.set(thread.id, signature(thread));
        continue;
      }
      return {
        matched: true,
        reason: "inbound",
        waitedMs: Date.now() - started,
        timeoutMs,
        inboxId: args.inboxId,
        threadId: thread.id,
        message,
        subject: message.subject,
        fromAddress: message.fromAddress,
      };
    }
    for (const thread of listed.threads) seen.set(thread.id, signature(thread));
  }

  return {
    matched: false,
    reason: "timeout",
    waitedMs: Date.now() - started,
    timeoutMs,
    inboxId: args.inboxId,
    threadId: args.threadId ?? null,
    message: null,
    subject: null,
    fromAddress: null,
  };
}

function newestMatch(messages: ApiMessage[], args: WaitForEmailArgs): ApiMessage | null {
  const from = args.fromContains?.toLowerCase();
  const subject = args.subjectContains?.toLowerCase();
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (!message) continue;
    if (from && !message.fromAddress.toLowerCase().includes(from)) continue;
    if (subject && !message.subject.toLowerCase().includes(subject)) continue;
    return message;
  }
  return null;
}
