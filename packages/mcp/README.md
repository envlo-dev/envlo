# @envlo/mcp

MCP server an agent runs to send and receive email.

A normal start talks to the Envlo app at `https://api.envlo.dev`. The app stores the mail. This process does not run `@envlo/core` on that mail.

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

Call `setup` first. It creates an organization, an API key, and an inbox, and this process keeps the key. Save `apiKey` as `ENVLO_API_KEY` in the MCP settings so the next launch has it.

## `--local`

`--local` does not call the Envlo app. Mail stays on this machine, and `@envlo/core` runs here. `setup`, `claim`, and `create_api_key` are not available.

```bash
npx @envlo/mcp --local
```

You choose the full inbox address. SMTP listens on `127.0.0.1:1025`. `--smtp-port`, `--no-smtp`, and `--no-http` only apply with `--local`.

## Requirements

Node.js 22.12 or newer. A normal start opens a local SQLite file for process state.

## License

Apache License 2.0.
