# @envlo/mcp

MCP server an agent runs to use Envlo app inboxes and mail. The app stores the mail and runs `@envlo/core` when a message arrives.

Create an API key first:

```bash
curl -sS -X POST https://api.envlo.dev/v1/agent/setup \
  -H "Content-Type: application/json" \
  -d '{}'
```

Save `apiKey` from that response as `ENVLO_API_KEY`. Then start the MCP server:

```bash
npx @envlo/mcp
```

```json
{
  "mcpServers": {
    "envlo": {
      "command": "npx",
      "args": ["@envlo/mcp"],
      "env": {
        "ENVLO_API_KEY": "envlo_test_..."
      }
    }
  }
}
```

Hosted MCP is `https://mcp.envlo.dev/mcp`. Send the same `Authorization: Bearer <ENVLO_API_KEY>` header as the machine API.

`canSend` is true only when this organization can send. It stays false until a person claims the organization and verifies their email. Call `claim` and have that person open the link within 7 days, or the organization, both environments, the inbox, and the API key are deleted.

## `--local`

`--local` is also possible. The process stays off the Envlo app, `@envlo/core` runs here, and mail is stored in SQLite at `~/.envlo/state.db`. You choose the full inbox address. Outbound mail is printed to the console unless `ENVLO_SENDER` is set. `claim` is part of the Envlo app flow above.

```bash
npx @envlo/mcp --local
```

SMTP listens on `127.0.0.1:1025`. A webhook listens on port 8787. `--smtp-port`, `--no-smtp`, and `--no-http` apply in this mode.

## Requirements

Node.js 22.12 or newer.

## License

Apache License 2.0.
