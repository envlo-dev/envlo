type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>;

/** How setup, claim, and create_api_key share one key for this process. */
export type ApiSession = {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: FetchImpl;
  /** Store a key so later mail tools in this process can use it. */
  rememberApiKey?: (apiKey: string) => void;
  /** Key already held by this process, when one exists. */
  currentApiKey?: () => string | undefined;
};

/** Explicit argument, then the key this process holds, then ENVLO_API_KEY. */
export function sessionApiKey(session: ApiSession, explicit?: string): string | undefined {
  const fromArgs = explicit?.trim();
  if (fromArgs) return fromArgs;
  const current = session.currentApiKey?.()?.trim();
  if (current) return current;
  const fromEnv = (session.env ?? process.env).ENVLO_API_KEY?.trim();
  return fromEnv || undefined;
}

export function rememberSessionKey(session: ApiSession, apiKey: string | undefined): void {
  const key = apiKey?.trim();
  if (key) session.rememberApiKey?.(key);
}
