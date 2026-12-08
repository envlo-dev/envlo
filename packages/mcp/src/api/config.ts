/** Production machine API. Override with ENVLO_API_URL for a local server. */
export const DEFAULT_ENVLO_API_URL = "https://api.envlo.dev";

export type EnvloApiConfig = {
  baseUrl: string;
  apiKey: string;
};

/**
 * Present only when ENVLO_API_KEY is set. The base URL defaults to production.
 */
export function readEnvloApiConfig(
  env: NodeJS.ProcessEnv = process.env,
): EnvloApiConfig | null {
  const apiKey = env.ENVLO_API_KEY?.trim();
  if (!apiKey) return null;
  const raw = env.ENVLO_API_URL?.trim() || DEFAULT_ENVLO_API_URL;
  return { baseUrl: raw.replace(/\/$/, ""), apiKey };
}
