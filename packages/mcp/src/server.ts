import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ENVLO_MCP_VERSION } from "./banner.js";
import type { EnvloMcpContext } from "./context.js";
import { registerCoreTools } from "./tools.js";

/**
 * Shown to the model when the server connects. A normal start talks to the Envlo API.
 */
export const ENVLO_MCP_INSTRUCTIONS = [
  "Envlo sends and receives email for an agent through https://api.envlo.dev.",
  "Call setup first when this process has no API key. setup creates an organization, a development environment, a production environment, an API key bound to development, and an inbox. The result's environment is development. This process keeps that key, so later tools in this session use it. Tell the person to save apiKey as ENVLO_API_KEY in the Envlo MCP settings so the next launch has it.",
  "Call claim after setup and have a person open the link within 7 days. canSend true means the key is allowed to send. Sending still fails until that person claims the organization. The same API key can send after that. If it is still unclaimed after 7 days, the organization, both environments, the inbox, and the API key are deleted. Call get_send_quota before sending.",
  "Fetching a thread does not mark mail read. Call mark_message_read after you have handled a message.",
  "New inbound mail is pushed to a webhook you register with create_webhook. The event contains inbox, thread, and message ids. Read the message with read_thread. Call list_unread_messages to check for mail yourself. That call returns immediately.",
].join(" ");

/** Shown when the process was started with --local. */
export const ENVLO_LOCAL_MCP_INSTRUCTIONS =
  "This process was started with --local. It does not call the Envlo app. The inbox, mail, and Core stay on this machine. A normal start, without --local, talks to https://api.envlo.dev.";

export type CreateEnvloMcpServerOptions = {
  context: EnvloMcpContext;
  /** Override server name (default `@envlo/mcp`). */
  name?: string;
  version?: string;
};

/**
 * Build an MCP server with the Envlo tools registered.
 * A context with an API client talks to the Envlo API. Without one, tools use the local store.
 */
export function createEnvloMcpServer(
  options: CreateEnvloMcpServerOptions,
): McpServer {
  const server = new McpServer(
    {
      name: options.name ?? "@envlo/mcp",
      version: options.version ?? ENVLO_MCP_VERSION,
    },
    {
      instructions: options.context.api
        ? ENVLO_MCP_INSTRUCTIONS
        : ENVLO_LOCAL_MCP_INSTRUCTIONS,
    },
  );
  registerCoreTools(server, options.context);
  return server;
}
