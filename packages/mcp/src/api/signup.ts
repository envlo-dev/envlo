import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../result.js";
import {
  createApiKeyInputSchema,
  type CreateApiKeyArgs,
} from "../schemas.js";
import { EnvloApiError } from "./client.js";
import { readEnvloApiBaseUrl } from "./config.js";

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Creates an organization and a receive-only API key. No login and no existing key.
 * The secret is returned once.
 */
export async function createAgentApiKey(options: {
  baseUrl: string;
  name?: string;
  fetchImpl?: FetchImpl;
}): Promise<unknown> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const res = await fetchImpl(`${options.baseUrl}/v1/agent/keys`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(options.name ? { name: options.name } : {}),
  });
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = { error: text };
    }
  }
  if (!res.ok) {
    const message =
      parsed &&
      typeof parsed === "object" &&
      "error" in parsed &&
      typeof (parsed as { error: unknown }).error === "string"
        ? (parsed as { error: string }).error
        : `Envlo API ${res.status}`;
    throw new EnvloApiError(res.status, message);
  }
  return parsed;
}

/** Available before ENVLO_API_KEY is set. Inbox and mail tools still need the key. */
export function registerCreateApiKeyTool(
  server: McpServer,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl?: FetchImpl,
): void {
  server.registerTool(
    "create_api_key",
    {
      title: "Create API key",
      description:
        "Create an Envlo API key and organization. No login. The secret is returned once. Save it as ENVLO_API_KEY and start MCP again. The key can receive mail and cannot send until a human links an account.",
      inputSchema: createApiKeyInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (args: CreateApiKeyArgs) => {
      try {
        const created = await createAgentApiKey({
          baseUrl: readEnvloApiBaseUrl(env),
          ...(args.name !== undefined ? { name: args.name } : {}),
          ...(fetchImpl ? { fetchImpl } : {}),
        });
        return toolJson({
          ...(created && typeof created === "object" ? created : { created }),
          saveAs: "ENVLO_API_KEY",
        });
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );
}
