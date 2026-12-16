import { EnvloApiError } from "./client.js";

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>;

/** JSON request that does not require an API key. */
export async function requestJson(
  fetchImpl: FetchImpl,
  url: string,
  init: RequestInit,
): Promise<unknown> {
  const res = await fetchImpl(url, init);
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
