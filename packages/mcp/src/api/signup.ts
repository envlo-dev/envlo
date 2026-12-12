import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../result.js";
import {
  createApiKeyInputSchema,
  type CreateApiKeyArgs,
} from "../schemas.js";
import { EnvloApiError } from "./client.js";
import { readEnvloApiBaseUrl } from "./config.js";
import { rememberSessionKey, type ApiSession } from "./session.js";
import { SAVE_API_KEY } from "./setup.js";

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Creates an organization and an API key with every permission. No login and no existing key.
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

/** Available before a key exists. The returned key is kept for later tools in this process. */
export function registerCreateApiKeyTool(server: McpServer, session: ApiSession = {}): void {
  const env = session.env ?? process.env;
  server.registerTool(
    "create_api_key",
    {
      title: "Create API key",
      description:
        "Create an Envlo API key and organization. No login. Prefer setup when you also want an inbox. The secret is returned once. This process keeps the new key, so later tools in this session can use it. Tell the person to save it as ENVLO_API_KEY in the Envlo MCP settings so the next launch has it. Then call claim and have a person open the link. Sending is refused until that person claims the organization.",
      inputSchema: createApiKeyInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (args: CreateApiKeyArgs) => {
      try {
        const created = await createAgentApiKey({
          baseUrl: readEnvloApiBaseUrl(env),
          ...(args.name !== undefined ? { name: args.name } : {}),
          ...(session.fetchImpl ? { fetchImpl: session.fetchImpl } : {}),
        });
        const record =
          created && typeof created === "object"
            ? (created as Record<string, unknown>)
            : { created };
        rememberSessionKey(session, typeof record.apiKey === "string" ? record.apiKey : undefined);
        return toolJson({
          requiredAction: SAVE_API_KEY,
          saveAs: "ENVLO_API_KEY",
          ...record,
        });
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );
}
