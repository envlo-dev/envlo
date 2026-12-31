import { z } from "zod";

/** Tools registered with `--local`. They do not call the Envlo app. */
export const LOCAL_TOOL_NAMES = [
  "create_inbox",
  "list_inboxes",
  "list_messages",
  "read_thread",
  "wait_for_email",
  "reply_to_thread",
  "send_email",
  "forward_thread",
] as const;

/**
 * Tools registered on a normal start. Mail goes through the Envlo app.
 * `manage_draft_approval` is intentionally omitted.
 */
export const APP_TOOL_NAMES = [
  "claim",
  "create_inbox",
  "list_inboxes",
  "get_inbox",
  "update_inbox",
  "delete_inbox",
  "list_threads",
  "list_messages",
  "list_unread_messages",
  "list_unread_threads",
  "read_thread",
  "delete_thread",
  "create_webhook",
  "list_webhooks",
  "delete_webhook",
  "label_message",
  "mark_message_read",
  "reply_to_thread",
  "send_email",
  "forward_thread",
  "get_send_quota",
] as const;

/** Tools on `--local`. Same list as `LOCAL_TOOL_NAMES`. */
export const CORE_TOOL_NAMES = LOCAL_TOOL_NAMES;

export type LocalToolName = (typeof LOCAL_TOOL_NAMES)[number];
export type AppToolName = (typeof APP_TOOL_NAMES)[number];
export type CoreToolName = LocalToolName;

export const coreToolNameSchema = z.enum(CORE_TOOL_NAMES);

export function listLocalTools(): readonly LocalToolName[] {
  return LOCAL_TOOL_NAMES;
}

export function listAppTools(): readonly AppToolName[] {
  return APP_TOOL_NAMES;
}

export function listCoreTools(): readonly CoreToolName[] {
  return LOCAL_TOOL_NAMES;
}
