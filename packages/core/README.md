# @envlo/core

Library that prepares an email for an agent. The Envlo app runs it when mail arrives.

`ingestRawMime` parses the raw message, strips hidden HTML and zero-width characters, turns the visible mail into Markdown, and scores that text. Pass `customClassifier` to let your own model raise the score. It cannot lower the built-in score.

```bash
npm install @envlo/core
```

Requires Node.js 22.12 or newer. The firewall itself has no native addons.

You can also run this library outside the Envlo app. `@envlo/mcp --local` does that, and the mailbox is a SQLite file at `~/.envlo/state.db` on that machine. The Envlo app keeps its mail in its own database.

## License

Apache License 2.0.
