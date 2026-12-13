import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../result.js";
import { setupInputSchema, type SetupArgs } from "../schemas.js";
import { readEnvloApiBaseUrl } from "./config.js";
import { rememberSessionKey, sessionApiKey, type ApiSession } from "./session.js";

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * First call creates the organization, a full-permission key, and an inbox.
 * A call that sends the API key confirms that organization and creates nothing.
 */
export async function setupEnvlo(options: {
  baseUrl: string;
  name?: string;
  organizationName?: string;
  apiKey?: string;
  fetchImpl?: FetchImpl;
}): Promise<unknown> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (options.apiKey) headers.Authorization = `Bearer ${options.apiKey}`;

  const body: { name?: string; organizationName?: string } = {};
  if (options.name) body.name = options.name;
  if (options.organizationName) body.organizationName = options.organizationName;

  const res = await fetchImpl(`${options.baseUrl}/v1/agent/setup`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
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
    throw new Error(message);
  }
  return parsed;
}

/** Shown with a new secret. The person saves it in MCP settings for the next launch. */
export const SAVE_API_KEY =
  "Save apiKey as ENVLO_API_KEY in the Envlo MCP settings so the next launch has it. This secret is shown only this once and cannot be recovered. This process already has the key, so later tools in this session can use it. Then call claim and have a person open the link. Sending is refused until that person claims the organization.";

/** Available before a key exists. The returned key is kept for later tools in this process. */
export function registerSetupTool(server: McpServer, session: ApiSession = {}): void {
  const env = session.env ?? process.env;
  server.registerTool(
    "setup",
    {
      title: "Set up Envlo",
      description:
        "Recommended first step for Envlo. It creates an organization, an API key, and an inbox together. Pass organizationName when you know the organization; otherwise it is Agent. The slug comes from that name and stays fixed. This process keeps the new key, so later tools in this session can use it. When the result includes requiredAction, tell the person to save apiKey as ENVLO_API_KEY in the Envlo MCP settings so the next launch has it, then call claim and have a person open the link before sending. The secret is shown only once and cannot be recovered. Call setup again with that key to confirm the organization. A repeat does not create another organization.",
      inputSchema: setupInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (args: SetupArgs) => {
      try {
        const apiKey = sessionApiKey(session, args.apiKey);
        const created = await setupEnvlo({
          baseUrl: readEnvloApiBaseUrl(env),
          ...(args.name !== undefined ? { name: args.name } : {}),
          ...(args.organizationName !== undefined
            ? { organizationName: args.organizationName }
            : {}),
          ...(apiKey ? { apiKey } : {}),
          ...(session.fetchImpl ? { fetchImpl: session.fetchImpl } : {}),
        });
        const record =
          created && typeof created === "object" ? (created as Record<string, unknown>) : { created };
        const returnedKey = typeof record.apiKey === "string" ? record.apiKey : undefined;
        rememberSessionKey(session, returnedKey ?? apiKey);
        return toolJson(
          returnedKey
            ? { requiredAction: SAVE_API_KEY, saveAs: "ENVLO_API_KEY", ...record }
            : record,
        );
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );
}
