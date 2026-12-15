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

export const setupInputSchema = {
  organizationName: z
    .string()
    .min(1)
    .max(80)
    .optional()
    .describe(
      "Optional organization name. The slug is assigned from this name and stays fixed. Defaults to Agent.",
    ),
  name: z
    .string()
    .min(1)
    .max(80)
    .optional()
    .describe("Optional label for the first API key. Defaults to Agent."),
  apiKey: z
    .string()
    .min(1)
    .optional()
    .describe(
      "API key from an earlier setup call. When set, setup confirms the existing organization and does not create another.",
    ),
};

export const claimInputSchema = {
  apiKey: z
    .string()
    .min(1)
    .optional()
    .describe(
      "API key from setup. When omitted, the key this process already holds is used. The claim link is for that key's organization.",
    ),
};

export const createApiKeyInputSchema = {
  name: z
    .string()
    .min(1)
    .max(80)
    .optional()
    .describe("Optional label for the key. Defaults to Agent."),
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
  metadata: z.record(z.string(), z.unknown()).optional(),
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

export const replyToThreadInputSchema = {
  threadId: z.string().min(1),
  markdown: z.string().min(1),
  to: z.array(z.string().email()).min(1).optional(),
  subject: z.string().optional(),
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
  subject: z.string().min(1),
  markdown: z.string().min(1),
  /** Existing thread. When set, inboxId is not required. */
  threadId: z
    .string()
    .min(1)
    .optional()
    .describe("Reply on this thread. When set, inboxId is not required."),
  attachments: z.array(attachmentRefSchema).optional(),
  idempotencyKey: z.string().min(1).optional(),
  labels: labelsField,
};

export const forwardThreadInputSchema = {
  threadId: z.string().min(1),
  to: z.array(z.string().email()).min(1),
  /** Preface above the forwarded body (optional). */
  markdown: z.string().optional(),
  subject: z.string().optional(),
  attachments: z.array(attachmentRefSchema).optional(),
  idempotencyKey: z.string().min(1).optional(),
  labels: labelsField,
};

/** Runtime zod objects for handlers (MCP registerTool also accepts shapes). */
export const setupArgs = z.object(setupInputSchema);
export const claimArgs = z.object(claimInputSchema);
export const createApiKeyArgs = z.object(createApiKeyInputSchema);
export const createInboxArgs = z.object(createInboxInputSchema);
export const listInboxesArgs = z.object(listInboxesInputSchema);
export const listMessagesArgs = z.object(listMessagesInputSchema);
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
export const sendEmailArgs = z.object(sendEmailInputSchema);
export const forwardThreadArgs = z.object(forwardThreadInputSchema);

export type SetupArgs = z.infer<typeof setupArgs>;
export type ClaimArgs = z.infer<typeof claimArgs>;
export type CreateApiKeyArgs = z.infer<typeof createApiKeyArgs>;
export type CreateInboxArgs = z.infer<typeof createInboxArgs>;
export type ListMessagesArgs = z.infer<typeof listMessagesArgs>;
export type ListUnreadMessagesArgs = z.infer<typeof listUnreadMessagesArgs>;
export type ListUnreadThreadsArgs = z.infer<typeof listUnreadThreadsArgs>;
export type LabelMessageArgs = z.infer<typeof labelMessageArgs>;
export type MarkMessageReadArgs = z.infer<typeof markMessageReadArgs>;
export type ReadThreadArgs = z.infer<typeof readThreadArgs>;
export type CreateWebhookArgs = z.infer<typeof createWebhookArgs>;
export type DeleteWebhookArgs = z.infer<typeof deleteWebhookArgs>;
export type WaitForEmailArgs = z.infer<typeof waitForEmailArgs>;
export type ReplyToThreadArgs = z.infer<typeof replyToThreadArgs>;
export type SendEmailArgs = z.infer<typeof sendEmailArgs>;
export type ForwardThreadArgs = z.infer<typeof forwardThreadArgs>;
