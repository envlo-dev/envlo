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

/** Returned by mail tools when this process has no API key. */
export const MISSING_API_KEY =
  "Set ENVLO_API_KEY. Create one with POST https://api.envlo.dev/v1/agent/setup.";

/**
 * Calls the Envlo machine API (`/v1`) with the configured API key.
 */
export class EnvloApiClient {
  constructor(
    readonly config: EnvloApiConfig,
    private readonly fetchImpl: FetchImpl = fetch,
  ) {}

  /** Key held by this process. */
  currentApiKey(): string | undefined {
    const key = this.config.apiKey.trim();
    return key || undefined;
  }

  /** Keep a key for the rest of this process. */
  setApiKey(apiKey: string): void {
    this.config.apiKey = apiKey.trim();
  }

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const apiKey = this.currentApiKey();
    if (!apiKey) throw new Error(MISSING_API_KEY);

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
