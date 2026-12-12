import type { EnvloApiConfig } from "./config.js";

export class EnvloApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "EnvloApiError";
    this.status = status;
  }
}

type FetchImpl = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

/** Returned by mail tools until setup or create_api_key has stored a key in this process. */
export const CALL_SETUP_FIRST =
  "Call setup first. This process keeps the API key from setup, so later tools in this session can use it. Save that key as ENVLO_API_KEY in the Envlo MCP settings so the next launch has it.";

/**
 * Calls the Envlo machine API (`/v1`) with the configured API key.
 * The key can be empty at startup and set later by setup or create_api_key.
 */
export class EnvloApiClient {
  constructor(
    readonly config: EnvloApiConfig,
    private readonly fetchImpl: FetchImpl = fetch,
  ) {}

  /** Key held for later tools in this process. Empty until setup or the MCP config provides one. */
  currentApiKey(): string | undefined {
    const key = this.config.apiKey.trim();
    return key || undefined;
  }

  /** Keep a key from setup or create_api_key for the rest of this process. */
  setApiKey(apiKey: string): void {
    this.config.apiKey = apiKey.trim();
  }

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const apiKey = this.currentApiKey();
    if (!apiKey) throw new Error(CALL_SETUP_FIRST);

    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";

    const res = await this.fetchImpl(`${this.config.baseUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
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

    return parsed as T;
  }
}
