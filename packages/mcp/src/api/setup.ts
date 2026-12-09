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

/** Shown with a new secret. The agent must persist it; Envlo cannot show it again. */
const SAVE_API_KEY =
  "Save apiKey as ENVLO_API_KEY now, before you do anything else. This secret is shown only this once and cannot be recovered. claim and every later Envlo tool fail without it.";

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
        "Set up Envlo. The first call creates an organization, a receive-only API key, and an inbox. Pass organizationName when you know the organization; otherwise it is Agent. The slug comes from that name and stays fixed. When the result includes requiredAction, you must do it immediately: save apiKey as ENVLO_API_KEY. The secret is shown only once and cannot be recovered. Without it, claim and every later tool fail. Restart MCP with ENVLO_API_KEY set. Call setup again with that key to confirm the organization. A repeat does not create another organization.",
      inputSchema: setupInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (args: SetupArgs) => {
      try {
        const apiKey = args.apiKey?.trim() || env.ENVLO_API_KEY?.trim() || undefined;
        const created = await setupEnvlo({
          baseUrl: readEnvloApiBaseUrl(env),
          ...(args.name !== undefined ? { name: args.name } : {}),
          ...(args.organizationName !== undefined
            ? { organizationName: args.organizationName }
            : {}),
          ...(apiKey ? { apiKey } : {}),
          ...(fetchImpl ? { fetchImpl } : {}),
        });
        const record =
          created && typeof created === "object" ? (created as Record<string, unknown>) : { created };
        return toolJson(
          typeof record.apiKey === "string"
            ? { requiredAction: SAVE_API_KEY, saveAs: "ENVLO_API_KEY", ...record }
            : record,
        );
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );
}
