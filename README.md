# Envlo

Open-source email firewall and MCP server for agents.

| Package | What it is |
| ------- | ---------- |
| [`@envlo/core`](./packages/core) | Library. Strips hidden text from an email, turns the visible part into Markdown, and scores it. |
| [`@envlo/mcp`](./packages/mcp) | MCP server an agent runs. A normal start talks to the Envlo app. `--local` keeps mail on this machine and runs Core here. |

The hosted product is [app.envlo.dev](https://app.envlo.dev). Its API is `https://api.envlo.dev`. Core and MCP do not require that app.

Requires Node.js 22.12 or newer.

## Use with the Envlo app

```bash
npx @envlo/mcp
```

```json
{
  "mcpServers": {
    "envlo": {
      "command": "npx",
      "args": ["@envlo/mcp"]
    }
  }
}
```

The agent calls `setup`, which creates an organization, an API key, and an inbox. That process keeps the key. Save `apiKey` as `ENVLO_API_KEY` in the MCP settings so the next launch has it. The app cleans mail before it is stored. This process does not run Core on that mail.

## On this machine (`--local`)

`--local` does not call the Envlo app. Mail stays on this machine, and Core runs here.

```bash
npx @envlo/mcp --local
```

Local SMTP listens on `127.0.0.1:1025`. A webhook listens on port 8787. IMAP starts when `ENVLO_IMAP_*` is set. `--smtp-port`, `--no-smtp`, and `--no-http` only apply with `--local`.

## Install the library

```bash
npm install @envlo/core
```

## Development

This monorepo uses pnpm.

```bash
pnpm install
pnpm build
pnpm test
```

Publish `@envlo/core` first, then `@envlo/mcp`, with pnpm. MCP depends on Core, and pnpm rewrites that dependency to the published version.

## License

Apache License 2.0. See [`LICENSE`](./LICENSE).
