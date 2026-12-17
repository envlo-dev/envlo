# @envlo/mcp

MCP server an agent runs to set up on the Envlo app and use its inboxes and mail. The app stores the mail and runs `@envlo/core` when a message arrives.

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

Call `setup` first. It creates an organization, a development environment, a production environment, an API key bound to development, and an inbox. The result's `environment` is development. `canSend: true` means the key is allowed to send; sending still fails until a verified person claims the organization. This process keeps the key. Save `apiKey` as `ENVLO_API_KEY` in the MCP settings so the next launch has it. That person needs to claim the organization within 7 days, or the organization, both environments, the inbox, and the API key are deleted.

## `--local`

`--local` is also possible. The process stays off the Envlo app, `@envlo/core` runs here, and mail is stored in SQLite at `~/.envlo/state.db`. You choose the full inbox address. Outbound mail is printed to the console unless `ENVLO_SENDER` is set. `setup`, `claim`, and `create_api_key` are part of the Envlo app flow above.

```bash
npx @envlo/mcp --local
```

SMTP listens on `127.0.0.1:1025`. A webhook listens on port 8787. `--smtp-port`, `--no-smtp`, and `--no-http` apply in this mode.

## Requirements

Node.js 22.12 or newer.

## License

Apache License 2.0.
