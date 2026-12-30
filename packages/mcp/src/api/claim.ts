import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../result.js";
import { claimInputSchema, type ClaimArgs } from "../schemas.js";
import { MISSING_API_KEY } from "./client.js";
import { readEnvloApiBaseUrl } from "./config.js";
import { sessionApiKey, type ApiSession } from "./session.js";

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Asks the API for a claim link for the organization behind this API key.
 * The person opens the link and signs in. No email is sent to the API.
 */
export async function createClaimLink(options: {
  baseUrl: string;
  apiKey: string;
  fetchImpl?: FetchImpl;
}): Promise<unknown> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const res = await fetchImpl(`${options.baseUrl}/v1/agent/claim`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${options.apiKey}`,
      "Content-Type": "application/json",
    },
    body: "{}",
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

/** What the agent should tell the person when it hands them the claim link. */
const CLAIM_ADVANTAGES = [
  "You can sign in and open this organization in the Envlo dashboard.",
  "You can rename it, invite other people, and manage inboxes.",
  "Sending stays off until you claim this organization. The API key the agent already has can send after that.",
  "After you claim it, deleting the organization keeps the data for 30 days. Before a verified person claims it, deletion removes it immediately.",
  "If nobody claims it within 7 days of creation, the organization, inbox, and API key are deleted.",
];

/** Uses the key this process holds. A person needs to open the link within 7 days. */
export function registerClaimTool(server: McpServer, session: ApiSession = {}): void {
  const env = session.env ?? process.env;
  server.registerTool(
    "claim",
    {
      title: "Claim organization",
      description:
        "Create a link a person can open to claim this Envlo organization. Call it after POST /v1/agent/setup and have a person open it within 7 days. If it is still unclaimed after 7 days, the organization, inbox, and API key are deleted. On that page they sign up or sign in with a name and password, or with Google or GitHub. Do not ask for or send their email. When the result includes tellTheUser, say those advantages to the person along with the link. Uses the API key this process already has.",
      inputSchema: claimInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (args: ClaimArgs) => {
      try {
        const apiKey = sessionApiKey(session, args.apiKey);
        if (!apiKey) {
          return toolError(MISSING_API_KEY);
        }
        const created = await createClaimLink({
          baseUrl: readEnvloApiBaseUrl(env),
          apiKey,
          ...(session.fetchImpl ? { fetchImpl: session.fetchImpl } : {}),
        });
        const record =
          created && typeof created === "object" ? (created as Record<string, unknown>) : { created };
        return toolJson({
          ...record,
          ...(record.alreadyClaimed === true ? {} : { tellTheUser: CLAIM_ADVANTAGES }),
        });
      } catch (err) {
        return toolError(err instanceof Error ? err.message : String(err));
      }
    },
  );
}
