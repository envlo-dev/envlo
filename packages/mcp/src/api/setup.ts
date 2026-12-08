import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../result.js";
import { setupInputSchema, type SetupArgs } from "../schemas.js";
import { readEnvloApiBaseUrl } from "./config.js";

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * First call creates the organization, receive-only key, and inbox.
 * A call that sends the API key confirms that organization and creates nothing.
 */
export async function setupEnvlo(options: {
  baseUrl: string;
  name?: string;
  apiKey?: string;
  fetchImpl?: FetchImpl;
}): Promise<unknown> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (options.apiKey) headers.Authorization = `Bearer ${options.apiKey}`;

  const res = await fetchImpl(`${options.baseUrl}/v1/agent/setup`, {
    method: "POST",
    headers,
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
    throw new Error(message);
  }
  return parsed;
}

/** Available before ENVLO_API_KEY is set. Mail tools still need the key afterward. */
export function registerSetupTool(
  server: McpServer,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl?: FetchImpl,
): void {
  server.registerTool(
    "setup",
    {
      title: "Set up Envlo",
      description:
        "Set up Envlo. The first call creates an organization, a receive-only API key, and an inbox. The secret is returned once. Save it as ENVLO_API_KEY and start MCP again. Call setup again with that key to confirm the organization. A repeat does not create another organization.",
      inputSchema: setupInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (args: SetupArgs) => {
      try {
        const apiKey = args.apiKey?.trim() || env.ENVLO_API_KEY?.trim() || undefined;
        const created = await setupEnvlo({
          baseUrl: readEnvloApiBaseUrl(env),
          ...(args.name !== undefined ? { name: args.name } : {}),
          ...(apiKey ? { apiKey } : {}),
          ...(fetchImpl ? { fetchImpl } : {}),
        });
        const record =
          created && typeof created === "object" ? (created as Record<string, unknown>) : { created };
        return toolJson({
          ...record,
          ...(typeof record.apiKey === "string" ? { saveAs: "ENVLO_API_KEY" } : {}),
        });
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );
}
