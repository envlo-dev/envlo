import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../result.js";
import { createApiKeyInputSchema, type CreateApiKeyArgs } from "../schemas.js";
import { readEnvloApiBaseUrl } from "./config.js";
import { requestJson } from "./public-request.js";
import { SAVE_API_KEY } from "./save-key.js";
import { rememberSessionKey, type ApiSession } from "./session.js";

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>;

type OrganizationResponse = {
  organization: { id: string; name: string; slug: string };
  bootstrapToken: string;
  purgeAt: string;
};

const DEFAULT_ENVIRONMENTS = [
  { name: "Development", slug: "dev", isProduction: false },
  { name: "Production", slug: "prod", isProduction: true },
] as const;

function postJson(fetchImpl: FetchImpl, url: string, body: unknown) {
  return requestJson(fetchImpl, url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

/**
 * Calls the organization, user, member, environment, and key APIs.
 * Each API creates one record. The key secret is returned once.
 */
export async function createAgentApiKey(options: {
  baseUrl: string;
  name?: string;
  organizationName?: string;
  fetchImpl?: FetchImpl;
}): Promise<unknown> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const organizationBody: { organizationName?: string } = {};
  if (options.organizationName) organizationBody.organizationName = options.organizationName;
  const organization = (await postJson(
    fetchImpl,
    `${options.baseUrl}/v1/agent/organizations`,
    organizationBody,
  )) as OrganizationResponse;

  const authBody = {
    organizationId: organization.organization.id,
    bootstrapToken: organization.bootstrapToken,
  };
  const user = (await postJson(fetchImpl, `${options.baseUrl}/v1/agent/users`, authBody)) as {
    user: { id: string; purgeAt: string };
  };
  await postJson(fetchImpl, `${options.baseUrl}/v1/agent/members`, {
    ...authBody,
    userId: user.user.id,
  });

  let environmentId = "";
  for (const environment of DEFAULT_ENVIRONMENTS) {
    const created = (await postJson(fetchImpl, `${options.baseUrl}/v1/agent/environments`, {
      ...authBody,
      ...environment,
    })) as { environment: { id: string } };
    if (environment.slug === "dev") environmentId = created.environment.id;
  }

  const keyBody: {
    organizationId: string;
    bootstrapToken: string;
    environmentId: string;
    name?: string;
  } = { ...authBody, environmentId };
  if (options.name) keyBody.name = options.name;
  const created = (await postJson(
    fetchImpl,
    `${options.baseUrl}/v1/agent/keys`,
    keyBody,
  )) as Record<string, unknown>;

  return { ...created, purgeAt: user.user.purgeAt };
}

/** Available before a key exists. The returned key is kept for later tools in this process. */
export function registerCreateApiKeyTool(server: McpServer, session: ApiSession = {}): void {
  const env = session.env ?? process.env;
  server.registerTool(
    "create_api_key",
    {
      title: "Create API key",
      description:
        "Create an Envlo organization, placeholder user, owner membership, development and production environments, then one API key bound to development. The result's environment is development. canSend true means the key is allowed to send. Sending still fails until a person claims the organization. Each of those is a separate API call. No login. Prefer setup when you also want an inbox. The secret is returned once. This process keeps the new key, so later tools in this session can use it. Tell the person to save it as ENVLO_API_KEY in the Envlo MCP settings so the next launch has it. Then call claim and have a person open the link within 7 days. If it is still unclaimed after 7 days, the organization, both environments, and the API key are deleted.",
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
