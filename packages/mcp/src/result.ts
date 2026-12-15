import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/** JSON tool result for MCP clients (text + structuredContent). */
export function toolJson(data: unknown, isError = false): CallToolResult {
  const text = JSON.stringify(data, null, 2);
  return {
    content: [{ type: "text", text }],
    structuredContent:
      data && typeof data === "object"
        ? (data as Record<string, unknown>)
        : { value: data },
    ...(isError ? { isError: true } : {}),
  };
}

/** Tell the agent whether the files it passed were part of the email. */
export function attachmentReport(
  requested: number | undefined,
  sent: boolean,
  notice: string,
): Record<string, unknown> {
  const count = requested ?? 0;
  if (count === 0) return {};
  if (sent) return { attachmentsSent: true, attachmentsNotSent: 0 };
  return { attachmentsSent: false, attachmentsNotSent: count, attachmentNotice: notice };
}

export const APP_FILES_NOT_SENT =
  "The email was sent. The files were not sent. The Envlo app does not attach files yet.";

export const LOCAL_FILES_NOT_SENT =
  "The email was not sent, so the files were not sent.";

export function toolError(message: string, details?: unknown): CallToolResult {
  return toolJson(
    {
      error: message,
      ...(details !== undefined ? { details } : {}),
    },
    true,
  );
}
