# Clanker Ship plugin

Give your clanker the Clanker Ship workflow: every task gets a ticket that moves
from Backlog to Plan, Build, Review and Ship, with tests the clanker writes and
proof you review.

- Product: [clankership.com](https://clankership.com)
- Publisher: Clanker Byte, LLC
- Support: [support@clankership.com](mailto:support@clankership.com)
- Repository: [github.com/clankership/plugin](https://github.com/clankership/plugin)

## Install

In Claude Code:

```text
/plugin marketplace add clankership/plugin
/plugin install clanker-ship@clankership
```

In Codex, from a terminal, then start a new thread; Codex runs the plugin's `setup` skill:

```bash
codex plugin marketplace add clankership/plugin
codex plugin add clanker-ship@clankership
```

In Cursor, install **Clanker Ship** from the Cursor Marketplace once the listing is live.

In Antigravity, clone the plugin into your Antigravity plugins folder, enable the **Clanker Ship Relay** sidecar (`clanker-ship/clanker-relay`) in Antigravity Customizations, and restart Antigravity:

```bash
git clone --depth 1 https://github.com/clankership/plugin ~/.gemini/config/plugins/clanker-ship
```

## After install

1. Restart your clanker so it loads the plugin (and in Antigravity, enable the `clanker-ship/clanker-relay` sidecar so live chat tasks push into open conversations).
2. Sign in to Clanker Ship. In Claude Code, type `/mcp`, choose
   `plugin:clanker-ship:clanker-ship` and choose Authenticate. In Codex, Cursor
   and Antigravity, the clanker's first Clanker Ship call opens the sign-in page.
3. In your repository, sign in the CLI, link your workspace, and start the local daemon:

   ```bash
   clanker auth login
   clanker link <workspace>
   clanker setup --install-daemon
   clanker doctor
   ```

4. Give your clanker a task, such as "Fix this bug" or "Build WEB-31".

The plugin also installs the `clanker` CLI, about 320 MB with its own Node, Playwright
and Chrome. The first session starts the install in the background, and `clanker`
commands wait until it finishes.

[Connect your clanker](https://docs.clankership.com/get-started/connect-your-clanker)
covers the rest.

## License

MIT. Copyright (c) 2026 Clanker Byte, LLC.
