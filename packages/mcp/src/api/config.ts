/** Production machine API. Override with ENVLO_API_URL for a local server. */
export const DEFAULT_ENVLO_API_URL = "https://api.envlo.dev";

export type EnvloApiConfig = {
  baseUrl: string;
  apiKey: string;
};

/** API host. Defaults to production. ENVLO_API_URL overrides it. */
export function readEnvloApiBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.ENVLO_API_URL?.trim() || DEFAULT_ENVLO_API_URL;
  return raw.replace(/\/$/, "");
}

/**
 * Present only when ENVLO_API_KEY is set. The base URL defaults to production.
 */
export function readEnvloApiConfig(
  env: NodeJS.ProcessEnv = process.env,
): EnvloApiConfig | null {
  const apiKey = env.ENVLO_API_KEY?.trim();
  if (!apiKey) return null;
  return { baseUrl: readEnvloApiBaseUrl(env), apiKey };
}
