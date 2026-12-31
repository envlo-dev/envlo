import { z } from "zod";
import { WAIT_FOR_EMAIL_MAX_MS } from "./bridge/inbox-events.js";

export { WAIT_FOR_EMAIL_MAX_MS }; // re-export for callers / docs

const attachmentRefSchema = z
  .object({
    filePath: z.string().min(1).optional(),
    url: z.string().url().optional(),
    filename: z.string().min(1).optional(),
    mimeType: z.string().min(1).optional(),
  })
  .strict();

export const claimInputSchema = {
  apiKey: z
    .string()
    .min(1)
    .optional()
    .describe(
      "API key for this organization. When omitted, the key this process already holds is used.",
    ),
};

export const createInboxInputSchema = {
  address: z
    .string()
    .email()
    .optional()
    .describe(
      "Full inbox address. Required with --local, where you choose the whole address. Against the Envlo app, only the part before @ is kept and the app assigns the domain.",
    ),
  localPart: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Inbox name when talking to the Envlo app. The app assigns the domain. If omitted, the part before @ in address is used.",
    ),
  displayName: z.string().min(1).optional().describe("Optional display name"),
  replyTo: z.string().trim().email().optional().describe("Optional Reply-To email address."),
  metadata: z.record(z.string(), z.unknown()).optional(),
};

export const getInboxInputSchema = {
  inboxId: z.string().min(1).describe("Inbox id."),
};

export const updateInboxInputSchema = {
  inboxId: z.string().min(1).describe("Inbox id to update."),
  displayName: z
    .string()
    .trim()
    .max(80)
    .nullable()
    .optional()
    .describe("Display name. Pass null to clear."),
  replyTo: z
    .string()
    .trim()
    .email()
    .nullable()
    .optional()
    .describe("Reply-To email address. Pass null to clear."),
  status: z
    .enum(["active", "paused"])
    .optional()
    .describe("Set to paused to stop sending and receiving on this inbox, or active to resume."),
  metadata: z.record(z.string(), z.unknown()).optional().describe("Optional JSON object."),
};

export const deleteInboxInputSchema = {
  inboxId: z.string().min(1).describe("Inbox id to delete."),
};

export const listInboxesInputSchema = {};

export const getSendQuotaInputSchema = {};

const labelSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .describe(
    "Letters, numbers, hyphens, and underscores. Stored lowercase. read and unread are reserved.",
  );

const labelsField = z
  .array(labelSchema)
  .max(20)
  .optional()
  .describe("Labels stored on the message. A thread shows the labels of its messages.");

export const listMessagesInputSchema = {
  threadId: z.string().min(1),
};

export const listApiMessagesInputSchema = {
  threadId: z
    .string()
    .min(1)
    .optional()
    .describe("List messages in this thread (oldest first). Omit to list messages across inboxes."),
  inboxId: z
    .string()
    .min(1)
    .optional()
    .describe("Limit cross-inbox listing to one inbox. Ignored when threadId is set."),
  read: z
    .boolean()
    .optional()
    .describe("Filter by read state (true for read, false for unread). Omit for all messages."),
  limit: z
    .number()
    .int()
    .positive()
    .max(200)
    .optional()
    .describe("Page size when listing across inboxes. Defaults to 100. Maximum 200."),
  order: z
    .enum(["newest", "oldest"])
    .optional()
    .describe("Sort order when listing across inboxes. newest is the default."),
  offset: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Skip this many messages when listing across inboxes."),
  labels: z
    .array(labelSchema)
    .max(20)
    .optional()
    .describe("Require every label on the message when listing across inboxes."),
};

export const listThreadsInputSchema = {
  inboxId: z
    .string()
    .min(1)
    .optional()
    .describe("Limit to one inbox. Omit to include every inbox this key can see."),
  q: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Search subject, participants, or snippet."),
  read: z
    .boolean()
    .optional()
    .describe("Filter by read state (true for all-read threads, false for threads with unread mail). Omit for all threads."),
  limit: z
    .number()
    .int()
    .positive()
    .max(200)
    .optional()
    .describe("Page size. Defaults to 100. Maximum 200."),
  order: z
    .enum(["newest", "oldest"])
    .optional()
    .describe("newest is the default."),
  offset: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Skip this many threads."),
  labels: z
    .array(labelSchema)
    .max(20)
    .optional()
    .describe("Require every label somewhere in the thread."),
};

export const deleteThreadInputSchema = {
  threadId: z.string().min(1).describe("Thread id to delete."),
};

export const listUnreadMessagesInputSchema = {
  inboxId: z
    .string()
    .min(1)
    .optional()
    .describe("Limit to one inbox. Omit to include every inbox this key can see."),
  limit: z
    .number()
    .int()
    .positive()
    .max(200)
    .optional()
    .describe("Page size. Defaults to 100. Unread mail is newest first."),
  order: z
    .enum(["newest", "oldest"])
    .optional()
    .describe("newest is the default. Pass oldest to list mail that has been waiting longest first."),
  offset: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Skip this many unread messages."),
  labels: z
    .array(labelSchema)
    .max(20)
    .optional()
    .describe("Require every label on the message. Combined with unread."),
};

export const listUnreadThreadsInputSchema = {
  inboxId: z
    .string()
    .min(1)
    .optional()
    .describe("Limit to one inbox. Omit to include every inbox this key can see."),
  limit: z
    .number()
    .int()
    .positive()
    .max(200)
    .optional()
    .describe("Page size. Defaults to 100. Threads are newest activity first."),
  order: z
    .enum(["newest", "oldest"])
    .optional()
    .describe("newest is the default. Pass oldest to list threads that have been waiting longest first."),
  offset: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Skip this many threads."),
  labels: z
    .array(labelSchema)
    .max(20)
    .optional()
    .describe(
      "Require every label somewhere in the thread. Labels on different messages still match.",
    ),
};

export const labelMessageInputSchema = {
  messageId: z.string().min(1),
  addLabels: z.array(labelSchema).max(20).optional(),
  removeLabels: z.array(labelSchema).max(20).optional(),
};

export const markMessageReadInputSchema = {
  messageId: z.string().min(1),
  read: z
    .boolean()
    .optional()
    .describe("true marks it read. false marks it unread again. Defaults to true."),
};

export const readThreadInputSchema = {
  threadId: z.string().min(1),
};

export const createWebhookInputSchema = {
  url: z.string().url(),
  inboxId: z.string().min(1).optional(),
};

export const listWebhooksInputSchema = {};

export const deleteWebhookInputSchema = {
  webhookId: z.string().min(1),
};

export const waitForEmailInputSchema = {
  inboxId: z.string().min(1),
  /**
   * Wait budget in ms. Values above 20_000 are clamped at runtime
   * (ticket #12 hard cap) — do not reject at schema validation.
   * Default 20_000.
   */
  timeoutMs: z.number().int().positive().optional(),
  /** When set, also wake on REJECTED_WITH_FEEDBACK for this thread. */
  threadId: z.string().min(1).optional(),
  fromContains: z.string().min(1).optional(),
  subjectContains: z.string().min(1).optional(),
};

const ccField = z
  .array(z.string().email())
  .max(50)
  .optional()
  .describe("Optional CC recipient addresses.");

const fromNameField = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .optional()
  .describe("Optional sender display name, up to 120 characters.");

const headersField = z
  .record(z.string(), z.string())
  .optional()
  .describe("Optional extra message headers as a JSON object of strings.");

export const replyToThreadInputSchema = {
  threadId: z.string().min(1),
  markdown: z.string().min(1),
  to: z.array(z.string().email()).min(1).optional(),
  cc: ccField,
  subject: z.string().optional(),
  fromName: fromNameField,
  headers: headersField,
  attachments: z.array(attachmentRefSchema).optional(),
  idempotencyKey: z.string().min(1).optional(),
  labels: labelsField,
};

export const apiReplyToThreadInputSchema = {
  threadId: z.string().min(1),
  markdown: z.string().min(1).optional().describe("Plain-text / markdown body. Provide markdown or html."),
  html: z.string().min(1).optional().describe("HTML body. Provide markdown or html."),
  to: z.array(z.string().email()).min(1).optional(),
  cc: ccField,
  subject: z.string().optional(),
  fromName: fromNameField,
  headers: headersField,
  attachments: z.array(attachmentRefSchema).optional(),
  idempotencyKey: z.string().min(1).optional(),
  labels: labelsField,
};

export const sendEmailInputSchema = {
  inboxId: z
    .string()
    .min(1)
    .optional()
    .describe("Required when starting a new email. Omit when threadId is set."),
  to: z.array(z.string().email()).min(1),
  cc: ccField,
  subject: z.string().min(1),
  markdown: z.string().min(1),
  /** Existing thread. When set, inboxId is not required. */
  threadId: z
    .string()
    .min(1)
    .optional()
    .describe("Reply on this thread. When set, inboxId is not required."),
  fromName: fromNameField,
  headers: headersField,
  attachments: z.array(attachmentRefSchema).optional(),
  idempotencyKey: z.string().min(1).optional(),
  labels: labelsField,
};

export const apiSendEmailInputSchema = {
  inboxId: z
    .string()
    .min(1)
    .optional()
    .describe("Required when starting a new email. Omit when threadId is set."),
  to: z.array(z.string().email()).min(1),
  cc: ccField,
  subject: z.string().min(1),
  markdown: z.string().min(1).optional().describe("Plain-text / markdown body. Provide markdown or html."),
  html: z.string().min(1).optional().describe("HTML body. Provide markdown or html."),
  /** Existing thread. When set, inboxId is not required. */
  threadId: z
    .string()
    .min(1)
    .optional()
    .describe("Reply on this thread. When set, inboxId is not required."),
  fromName: fromNameField,
  headers: headersField,
  attachments: z.array(attachmentRefSchema).optional(),
  idempotencyKey: z.string().min(1).optional(),
  labels: labelsField,
};

export const forwardThreadInputSchema = {
  threadId: z.string().min(1),
  to: z.array(z.string().email()).min(1),
  cc: ccField,
  /** Preface above the forwarded body (optional). */
  markdown: z.string().optional(),
  subject: z.string().optional(),
  fromName: fromNameField,
  headers: headersField,
  attachments: z.array(attachmentRefSchema).optional(),
  idempotencyKey: z.string().min(1).optional(),
  labels: labelsField,
};

/** Runtime zod objects for handlers (MCP registerTool also accepts shapes). */
export const claimArgs = z.object(claimInputSchema);
export const createInboxArgs = z.object(createInboxInputSchema);
export const getInboxArgs = z.object(getInboxInputSchema);
export const updateInboxArgs = z.object(updateInboxInputSchema);
export const deleteInboxArgs = z.object(deleteInboxInputSchema);
export const listInboxesArgs = z.object(listInboxesInputSchema);
export const listMessagesArgs = z.object(listMessagesInputSchema);
export const listApiMessagesArgs = z.object(listApiMessagesInputSchema);
export const listThreadsArgs = z.object(listThreadsInputSchema);
export const deleteThreadArgs = z.object(deleteThreadInputSchema);
export const listUnreadMessagesArgs = z.object(listUnreadMessagesInputSchema);
export const listUnreadThreadsArgs = z.object(listUnreadThreadsInputSchema);
export const labelMessageArgs = z.object(labelMessageInputSchema);
export const markMessageReadArgs = z.object(markMessageReadInputSchema);
export const readThreadArgs = z.object(readThreadInputSchema);
export const createWebhookArgs = z.object(createWebhookInputSchema);
export const listWebhooksArgs = z.object(listWebhooksInputSchema);
export const deleteWebhookArgs = z.object(deleteWebhookInputSchema);
export const waitForEmailArgs = z.object(waitForEmailInputSchema);
export const replyToThreadArgs = z.object(replyToThreadInputSchema);
export const apiReplyToThreadArgs = z.object(apiReplyToThreadInputSchema);
export const sendEmailArgs = z.object(sendEmailInputSchema);
export const apiSendEmailArgs = z.object(apiSendEmailInputSchema);
export const forwardThreadArgs = z.object(forwardThreadInputSchema);

export type ClaimArgs = z.infer<typeof claimArgs>;
export type CreateInboxArgs = z.infer<typeof createInboxArgs>;
export type GetInboxArgs = z.infer<typeof getInboxArgs>;
export type UpdateInboxArgs = z.infer<typeof updateInboxArgs>;
export type DeleteInboxArgs = z.infer<typeof deleteInboxArgs>;
export type ListMessagesArgs = z.infer<typeof listMessagesArgs>;
export type ListApiMessagesArgs = z.infer<typeof listApiMessagesArgs>;
export type ListThreadsArgs = z.infer<typeof listThreadsArgs>;
export type DeleteThreadArgs = z.infer<typeof deleteThreadArgs>;
export type ListUnreadMessagesArgs = z.infer<typeof listUnreadMessagesArgs>;
export type ListUnreadThreadsArgs = z.infer<typeof listUnreadThreadsArgs>;
export type LabelMessageArgs = z.infer<typeof labelMessageArgs>;
export type MarkMessageReadArgs = z.infer<typeof markMessageReadArgs>;
export type ReadThreadArgs = z.infer<typeof readThreadArgs>;
export type CreateWebhookArgs = z.infer<typeof createWebhookArgs>;
export type DeleteWebhookArgs = z.infer<typeof deleteWebhookArgs>;
export type WaitForEmailArgs = z.infer<typeof waitForEmailArgs>;
export type ReplyToThreadArgs = z.infer<typeof replyToThreadArgs>;
export type ApiReplyToThreadArgs = z.infer<typeof apiReplyToThreadArgs>;
export type SendEmailArgs = z.infer<typeof sendEmailArgs>;
export type ApiSendEmailArgs = z.infer<typeof apiSendEmailArgs>;
export type ForwardThreadArgs = z.infer<typeof forwardThreadArgs>;
