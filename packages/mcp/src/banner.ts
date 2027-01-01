import { createCoreBanner } from "@envlo/core";

export const ENVLO_MCP_VERSION = "2.0.1" as const;

export function createMcpBanner(): string {
  return `@envlo/mcp@${ENVLO_MCP_VERSION} · ${createCoreBanner()}`;
}
