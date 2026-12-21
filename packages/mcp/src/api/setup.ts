import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../result.js";
import { setupInputSchema, type SetupArgs } from "../schemas.js";
import { createAgentApiKey } from "./signup.js";
import { readEnvloApiBaseUrl } from "./config.js";
import { requestJson } from "./public-request.js";
import { SAVE_API_KEY } from "./save-key.js";
import { rememberSessionKey, sessionApiKey, type ApiSession } from "./session.js";

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>;

type InboxRecord = { id?: string; address?: string };

/**
 * First call creates the organization, a full-permission key, and an inbox, as separate API calls.
 * A call that sends the API key reads that organization and creates nothing.
 */
export async function setupEnvlo(options: {
  baseUrl: string;
  name?: string;
  organizationName?: string;
  apiKey?: string;
  fetchImpl?: FetchImpl;
}): Promise<unknown> {
  const fetchImpl = options.fetchImpl ?? fetch;
  if (options.apiKey) {
    const headers = {
      Accept: "application/json",
      Authorization: `Bearer ${options.apiKey}`,
    };
    const keyInfo = (await requestJson(fetchImpl, `${options.baseUrl}/v1/key`, {
      method: "GET",
      headers,
    })) as { organizationId?: string; environment?: unknown };
    const listed = (await requestJson(fetchImpl, `${options.baseUrl}/v1/inboxes`, {
      method: "GET",
      headers,
    })) as { inboxes?: InboxRecord[] };
    const inboxes = Array.isArray(listed.inboxes) ? listed.inboxes : [];
    const inbox =
      inboxes.find((item) => typeof item.address === "string" && item.address.startsWith("inbox@")) ??
      inboxes[0] ??
      null;
    return {
      alreadySetup: true,
      organization: { id: keyInfo.organizationId ?? null },
      environment: keyInfo.environment ?? null,
      inbox: inbox?.id && inbox.address ? { id: inbox.id, address: inbox.address } : null,
    };
  }

  const name = options.name?.trim() || "Agent";
  const created = (await createAgentApiKey({
    baseUrl: options.baseUrl,
    name,
    ...(options.organizationName !== undefined ? { organizationName: options.organizationName } : {}),
    fetchImpl,
  })) as Record<string, unknown>;
  const apiKey = typeof created.apiKey === "string" ? created.apiKey : "";
  if (!apiKey) {
    throw new Error("Envlo did not return an API key");
  }

  try {
    const inbox = (await requestJson(fetchImpl, `${options.baseUrl}/v1/inboxes`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        localPart: "inbox",
        displayName: name,
      }),
    })) as { inbox?: unknown };
    return { ...created, inbox: inbox.inbox ?? null };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ...created,
      inbox: null,
      inboxError: message,
    };
  }
}

export { SAVE_API_KEY } from "./save-key.js";

/** Available before a key exists. The returned key is kept for later tools in this process. */
export function registerSetupTool(server: McpServer, session: ApiSession = {}): void {
  const env = session.env ?? process.env;
  server.registerTool(
    "setup",
    {
      title: "Set up Envlo",
      description:
        "Recommended first step for Envlo. It calls the organization, user, member, environment, API key, and inbox APIs. It creates a development environment and a production environment, then binds the API key to development. The result's environment is that development environment. canSend true means the key is allowed to send. Sending still fails until a person claims the organization. Pass organizationName when you know the organization; otherwise it is Agent. The slug comes from that name and stays fixed. This process keeps the new key, so later tools in this session can use it. When the result includes requiredAction, tell the person to save apiKey as ENVLO_API_KEY in the Envlo MCP settings so the next launch has it, then call claim and have a person open the link within 7 days. If it is still unclaimed after 7 days, the organization, both environments, the inbox, and the API key are deleted. The secret is shown only once and cannot be recovered. Call setup again with that key to confirm the organization. A repeat does not create another organization.",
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
