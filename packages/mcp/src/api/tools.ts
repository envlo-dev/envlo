import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { APP_FILES_NOT_SENT, attachmentReport, toolError, toolJson } from "../result.js";
import {
  apiReplyToThreadInputSchema,
  apiSendEmailInputSchema,
  createInboxInputSchema,
  createWebhookInputSchema,
  deleteInboxInputSchema,
  deleteThreadInputSchema,
  deleteWebhookInputSchema,
  forwardThreadInputSchema,
  getInboxInputSchema,
  getSendQuotaInputSchema,
  listApiMessagesInputSchema,
  listInboxesInputSchema,
  listThreadsInputSchema,
  listUnreadMessagesInputSchema,
  listUnreadThreadsInputSchema,
  listWebhooksInputSchema,
  labelMessageInputSchema,
  markMessageReadInputSchema,
  readThreadInputSchema,
  updateInboxInputSchema,
  type ApiReplyToThreadArgs,
  type ApiSendEmailArgs,
  type CreateInboxArgs,
  type CreateWebhookArgs,
  type DeleteInboxArgs,
  type DeleteThreadArgs,
  type DeleteWebhookArgs,
  type ForwardThreadArgs,
  type GetInboxArgs,
  type ListApiMessagesArgs,
  type ListThreadsArgs,
  type ListUnreadMessagesArgs,
  type ListUnreadThreadsArgs,
  type LabelMessageArgs,
  type MarkMessageReadArgs,
  type ReadThreadArgs,
  type UpdateInboxArgs,
} from "../schemas.js";
import { EnvloApiClient } from "./client.js";

type ApiThread = {
  id: string;
  inboxId: string;
  subject: string;
  messageCount: number;
  lastMessageAt: string;
};

type ApiMessage = {
  id: string;
  inboxId?: string;
  direction: string;
  fromAddress: string;
  subject: string;
  textBody: string | null;
  read?: boolean;
  labels?: string[];
};

type ApiThreadDetail = ApiThread & { messages: ApiMessage[] };

function localPartFrom(args: CreateInboxArgs): string {
  const explicit = args.localPart?.trim().toLowerCase();
  if (explicit) return explicit;
  const address = args.address?.trim().toLowerCase() ?? "";
  const at = address.indexOf("@");
  return at > 0 ? address.slice(0, at) : address;
}

/**
 * Inbox and mail tools backed by the Envlo machine API instead of the local store.
 * Quota, unread lists, labels, read state, and webhooks exist only on this path.
 */
export function registerApiTools(server: McpServer, api: EnvloApiClient): void {
  server.registerTool(
    "create_inbox",
    {
      title: "Create inbox",
      description:
        "Create an inbox in the Envlo API. Pass localPart. The API assigns the full address. Sending is refused until a person claims the organization.",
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
          ...(args.replyTo !== undefined ? { replyTo: args.replyTo } : {}),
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
    "get_inbox",
    {
      title: "Get inbox",
      description: "Fetch one inbox by id.",
      inputSchema: getInboxInputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args: GetInboxArgs) => {
      try {
        const result = await api.request(
          "GET",
          `/v1/inboxes/${encodeURIComponent(args.inboxId)}`,
        );
        return toolJson(result);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "update_inbox",
    {
      title: "Update inbox",
      description:
        "Update an inbox's displayName, replyTo, status (active or paused), or metadata.",
      inputSchema: updateInboxInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (args: UpdateInboxArgs) => {
      try {
        const body: Record<string, unknown> = {};
        if (args.displayName !== undefined) body.displayName = args.displayName;
        if (args.replyTo !== undefined) body.replyTo = args.replyTo;
        if (args.status !== undefined) body.status = args.status;
        if (args.metadata !== undefined) body.metadata = args.metadata;
        if (Object.keys(body).length === 0) {
          return toolError("Pass at least one of displayName, replyTo, status, or metadata.");
        }
        const updated = await api.request(
          "PATCH",
          `/v1/inboxes/${encodeURIComponent(args.inboxId)}`,
          body,
        );
        return toolJson(updated);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "delete_inbox",
    {
      title: "Delete inbox",
      description: "Permanently delete an inbox and its threads.",
      inputSchema: deleteInboxInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async (args: DeleteInboxArgs) => {
      try {
        const deleted = await api.request(
          "DELETE",
          `/v1/inboxes/${encodeURIComponent(args.inboxId)}`,
        );
        return toolJson(deleted);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "list_threads",
    {
      title: "List threads",
      description:
        "List or search threads in this environment. Pass q to search subject, participants, or snippet. Filter by inboxId, read (true/false), labels, order, limit, and offset.",
      inputSchema: listThreadsInputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args: ListThreadsArgs) => {
      try {
        const listed = await api.request("GET", threadsPath(args));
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
      description:
        "List messages in one thread (oldest first) when threadId is set, or list messages across inboxes. Filter by inboxId, read, labels, order, limit, and offset. Does not mark mail read.",
      inputSchema: listApiMessagesInputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args: ListApiMessagesArgs) => {
      try {
        if (args.threadId) {
          const detail = await api.request<{ thread: ApiThreadDetail }>(
            "GET",
            `/v1/threads/${encodeURIComponent(args.threadId)}`,
          );
          return toolJson({
            threadId: args.threadId,
            ...filterThreadMessages(detail.thread.messages, args),
          });
        }
        const listed = await api.request("GET", messagesPath(args));
        return toolJson(listed);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "list_unread_messages",
    {
      title: "List unread messages",
      description:
        "Check for mail the agent has not marked read. This returns immediately. Pass labels to require every label on the message. Pass order oldest for the reverse. Optional inboxId. Pass offset while hasMore is true. Sent mail is already read. Opening a thread does not mark mail read.",
      inputSchema: listUnreadMessagesInputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args: ListUnreadMessagesArgs) => {
      try {
        const listed = await api.request("GET", unreadMessagesPath(args));
        return toolJson(listed);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "list_unread_threads",
    {
      title: "List unread threads",
      description:
        "List threads that still have unread mail, newest activity first. Each thread includes the labels of its messages. Pass labels to require every label somewhere in the thread. Pass order oldest for the reverse. Optional inboxId. Pass offset while hasMore is true. A thread leaves this list once each unread message is marked read. Opening a thread does not mark mail read.",
      inputSchema: listUnreadThreadsInputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args: ListUnreadThreadsArgs) => {
      try {
        const listed = await api.request("GET", unreadThreadsPath(args));
        return toolJson(listed);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "label_message",
    {
      title: "Label message",
      description:
        "Add or remove labels on one message. The thread shows the labels of its messages. Pass addLabels, removeLabels, or both. A label in both stays removed. read and unread are reserved for the read flag.",
      inputSchema: labelMessageInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (args: LabelMessageArgs) => {
      try {
        if (!args.addLabels?.length && !args.removeLabels?.length) {
          return toolError("Pass addLabels, removeLabels, or both.");
        }
        const updated = await api.request(
          "PATCH",
          `/v1/messages/${encodeURIComponent(args.messageId)}`,
          {
            ...(args.addLabels?.length ? { addLabels: args.addLabels } : {}),
            ...(args.removeLabels?.length ? { removeLabels: args.removeLabels } : {}),
          },
        );
        return toolJson(updated);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "mark_message_read",
    {
      title: "Mark message read",
      description:
        "Mark one message read so the next list_unread_messages call skips it. Pass read false to mark it unread again.",
      inputSchema: markMessageReadInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (args: MarkMessageReadArgs) => {
      try {
        const updated = await api.request(
          "PATCH",
          `/v1/messages/${encodeURIComponent(args.messageId)}`,
          { read: args.read ?? true },
        );
        return toolJson(updated);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "read_thread",
    {
      title: "Read thread",
      description:
        "Read a thread and its messages from the Envlo API. The thread labels are the labels of its messages. This does not mark messages read.",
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
    "delete_thread",
    {
      title: "Delete thread",
      description: "Permanently delete a thread and all of its messages.",
      inputSchema: deleteThreadInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async (args: DeleteThreadArgs) => {
      try {
        const deleted = await api.request(
          "DELETE",
          `/v1/threads/${encodeURIComponent(args.threadId)}`,
        );
        return toolJson(deleted);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "create_webhook",
    {
      title: "Create webhook",
      description:
        "Register an https URL that receives message.received when new inbound mail is stored. The event contains inbox, thread, and message ids. Read the message with read_thread. The signing secret is returned once. The URL must answer the verification challenge before the webhook is saved.",
      inputSchema: createWebhookInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (args: CreateWebhookArgs) => {
      try {
        const created = await api.request("POST", "/v1/webhooks", {
          url: args.url,
          ...(args.inboxId ? { inboxId: args.inboxId } : {}),
        });
        return toolJson(created);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "list_webhooks",
    {
      title: "List webhooks",
      description: "List message.received webhooks for this environment. The signing secret is not included.",
      inputSchema: listWebhooksInputSchema,
      annotations: { readOnlyHint: true },
    },
    async () => {
      try {
        const listed = await api.request("GET", "/v1/webhooks");
        return toolJson(listed);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "delete_webhook",
    {
      title: "Delete webhook",
      description: "Stop sending message.received events to a webhook.",
      inputSchema: deleteWebhookInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async (args: DeleteWebhookArgs) => {
      try {
        const deleted = await api.request(
          "DELETE",
          `/v1/webhooks/${encodeURIComponent(args.webhookId)}`,
        );
        return toolJson(deleted);
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "reply_to_thread",
    {
      title: "Reply to thread",
      description:
        "Reply on a thread through the Envlo API. Call get_send_quota first to see how many sends are left. If that says to call claim, have a person open the claim link before sending.",
      inputSchema: apiReplyToThreadInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async (args: ApiReplyToThreadArgs) => {
      try {
        if (!args.markdown?.trim() && !args.html?.trim()) {
          return toolError("Provide markdown or html.");
        }
        const result = await api.request(
          "POST",
          `/v1/threads/${encodeURIComponent(args.threadId)}/messages`,
          {
            ...(args.markdown !== undefined ? { text: args.markdown } : {}),
            ...(args.html !== undefined ? { html: args.html } : {}),
            ...(args.to !== undefined ? { to: args.to } : {}),
            ...(args.cc !== undefined ? { cc: args.cc } : {}),
            ...(args.subject !== undefined ? { subject: args.subject } : {}),
            ...(args.fromName !== undefined ? { fromName: args.fromName } : {}),
            ...(args.headers !== undefined ? { headers: args.headers } : {}),
            ...(args.labels !== undefined ? { labels: args.labels } : {}),
          },
        );
        return toolJson({
          ...((result as object) ?? {}),
          ...attachmentReport(args.attachments?.length, false, APP_FILES_NOT_SENT),
        });
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "get_send_quota",
    {
      title: "Get send quota",
      description:
        "How many emails this organization has sent in the current period, and how many are left. Free organizations created from the same network share a daily limit. A pro organization has its own monthly limit. sent is the number already used, remaining is how many are left, and resetsAt is when the period starts again. When canSend is false, read reason. If it says to call claim, call claim and have a person open the link before sending.",
      inputSchema: getSendQuotaInputSchema,
      annotations: { readOnlyHint: true },
    },
    async () => {
      try {
        const quota = await api.request("GET", "/v1/send-quota");
        return toolJson(quota);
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
        "Send mail through the Envlo API. Pass inboxId to start a new email. Pass threadId to reply, and omit inboxId. Call get_send_quota first. If that says to call claim, have a person open the claim link before sending.",
      inputSchema: apiSendEmailInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async (args: ApiSendEmailArgs) => {
      try {
        if (!args.markdown?.trim() && !args.html?.trim()) {
          return toolError("Provide markdown or html.");
        }
        const shared = {
          ...(args.markdown !== undefined ? { text: args.markdown } : {}),
          ...(args.html !== undefined ? { html: args.html } : {}),
          to: args.to,
          ...(args.cc !== undefined ? { cc: args.cc } : {}),
          subject: args.subject,
          ...(args.fromName !== undefined ? { fromName: args.fromName } : {}),
          ...(args.headers !== undefined ? { headers: args.headers } : {}),
          ...(args.labels !== undefined ? { labels: args.labels } : {}),
        };
        if (args.threadId) {
          const result = await api.request(
            "POST",
            `/v1/threads/${encodeURIComponent(args.threadId)}/messages`,
            shared,
          );
          return toolJson({
            ...((result as object) ?? {}),
            ...attachmentReport(args.attachments?.length, false, APP_FILES_NOT_SENT),
          });
        }
        if (!args.inboxId) {
          return toolError("Pass inboxId to start a new email, or threadId to reply.");
        }
        const result = await api.request(
          "POST",
          `/v1/inboxes/${encodeURIComponent(args.inboxId)}/threads`,
          shared,
        );
        return toolJson({
          ...((result as object) ?? {}),
          ...attachmentReport(args.attachments?.length, false, APP_FILES_NOT_SENT),
        });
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
        "Forward a thread as a new message through the Envlo API. Call get_send_quota first to see how many sends are left. If that says to call claim, have a person open the claim link before sending.",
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
            ...(args.cc !== undefined ? { cc: args.cc } : {}),
            subject,
            text: text || `Forwarded thread ${args.threadId}`,
            ...(args.fromName !== undefined ? { fromName: args.fromName } : {}),
            ...(args.headers !== undefined ? { headers: args.headers } : {}),
            ...(args.labels !== undefined ? { labels: args.labels } : {}),
          },
        );
        return toolJson({
          ...((result as object) ?? {}),
          forwardedFrom: latest?.id ?? null,
          ...attachmentReport(args.attachments?.length, false, APP_FILES_NOT_SENT),
        });
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );
}

function filterThreadMessages(
  messages: ApiMessage[],
  args: ListApiMessagesArgs,
): { messages: ApiMessage[]; hasMore: boolean } {
  let next = messages;
  if (args.inboxId) {
    next = next.filter((message) => message.inboxId === args.inboxId);
  }
  if (args.read !== undefined) {
    next = next.filter((message) => Boolean(message.read) === args.read);
  }
  if (args.labels?.length) {
    const required = args.labels.map((label) => label.trim().toLowerCase());
    next = next.filter((message) =>
      required.every((label) => (message.labels ?? []).includes(label)),
    );
  }
  if (args.order === "newest") next = [...next].reverse();
  const offset = args.offset ?? 0;
  const sliced =
    args.limit !== undefined
      ? next.slice(offset, offset + args.limit)
      : next.slice(offset);
  return {
    messages: sliced,
    hasMore: offset + sliced.length < next.length,
  };
}

function listFilterQuery(args: {
  threadId?: string | undefined;
  inboxId?: string | undefined;
  q?: string | undefined;
  read?: boolean | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
  order?: "newest" | "oldest" | undefined;
  labels?: string[] | undefined;
}): URLSearchParams {
  const params = new URLSearchParams();
  if (args.read !== undefined) params.set("read", String(args.read));
  if (args.threadId) params.set("threadId", args.threadId);
  if (args.inboxId) params.set("inboxId", args.inboxId);
  if (args.q) params.set("q", args.q);
  if (args.limit !== undefined) params.set("limit", String(args.limit));
  if (args.offset !== undefined) params.set("offset", String(args.offset));
  if (args.order) params.set("order", args.order);
  if (args.labels?.length) params.set("labels", args.labels.join(","));
  return params;
}

function unreadQuery(args: ListUnreadMessagesArgs | ListUnreadThreadsArgs): URLSearchParams {
  return listFilterQuery({ ...args, read: false });
}

function messagesPath(args: ListApiMessagesArgs): string {
  const qs = listFilterQuery(args).toString();
  return qs ? `/v1/messages?${qs}` : "/v1/messages";
}

function threadsPath(args: ListThreadsArgs): string {
  const qs = listFilterQuery(args).toString();
  return qs ? `/v1/threads?${qs}` : "/v1/threads";
}

function unreadMessagesPath(args: ListUnreadMessagesArgs): string {
  return `/v1/messages?${unreadQuery(args).toString()}`;
}

function unreadThreadsPath(args: ListUnreadThreadsArgs): string {
  return `/v1/threads?${unreadQuery(args).toString()}`;
}
