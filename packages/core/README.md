# @envlo/core

Library that prepares an email for an agent.

`ingestRawMime` parses the raw message, strips hidden HTML and zero-width characters, turns the visible mail into Markdown, and scores that text. Pass `customClassifier` to let your own model raise the score. It cannot lower the built-in score.

This package does not send or receive mail, and it does not know about the Envlo app. The app calls it when a message arrives. `@envlo/mcp` calls it when started with `--local`.

```bash
npm install @envlo/core
```

Requires Node.js 22.12 or newer for the SQLite mailbox store. The firewall itself has no native addons.

## License

Apache License 2.0.
