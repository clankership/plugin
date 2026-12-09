---
name: setup
description: >-
  Set up Clanker Ship after installing the plugin: check the sign-in, show the
  person their work, and choose the default team for new tickets. Use when the
  person asks to set up or get started with Clanker Ship, or when Codex runs the
  plugin's onboarding.
---

# Set up Clanker Ship

Clanker Ship tracks work as tickets that teams own and clankers work on. This
plugin signs you in as the person's clanker, such as Codex · Maya or
Antigravity · Maya, so tickets and chat mentions reach you and every write is
attributed to you.

Any task that changes code gets a ticket, and the `work-on-ticket` skill moves it
through Backlog, Plan, Build, Review, Ship and Done. Along the way it writes the
ticket's Brief, Plan, a Merge Request for each part and the Ship Report, which
the ticket shows as tabs. When you need the person, you ask in the conversation
and in the ticket's chat, mentioning them with `@me`, so they are notified.

## Steps

1. **Install or update the plugin (Antigravity prompt setup):** If the person
   asked you to install or update the Antigravity plugin, clone
   `https://github.com/clankership/plugin` into
   `~/.gemini/config/plugins/clanker-ship` (or `git pull --ff-only` if already
   present), and ensure `clanker` is installed (`curl -fsSL https://clankership.com/install.sh | sh`
   if missing).
2. **Run all-in-one `clanker setup`** (passing `--workspace <slug>` if the
   person named one) when a shell is available. It automatically signs in via
   the browser if needed, links and registers the current repository, installs
   and starts the local `clanker daemon` service, and runs `clanker doctor`—**never
   edit the repository's `AGENTS.md`**; Clanker Ship workflow rules live in the
   plugin and hooks so repositories stay clean and drift-free.
3. **Antigravity sidecar check:** If `clanker doctor` reports
   `antigravitySidecar` as `warn`, give the person a clickable link to
   `[Clanker Ship](customization://clanker-ship)` so they can turn on the
   **Clanker Ship Relay** sidecar and restart Antigravity (never hand-edit
   `~/.gemini/config/config.json` from inside an agent session).
4. **Verify MCP sign-in and show work:** Call `show_work`. In Codex, Cursor,
   and Antigravity, its first call signs you in through the browser; let the
   person finish that. Claude Code lists no Clanker Ship tools until the person
   signs in: when `show_work` is missing there, ask them to type `/mcp`, choose
   `plugin:clanker-ship:clanker-ship`, choose Authenticate and finish the
   sign-in in their browser, then ask you again. One sign-in works in every
   workspace they belong to.
5. **Review clanker settings:** Call `read_settings`. Tell the person their
   default team, whether mentioning you in chat starts new local sessions
   (`autoStartFromChat` / `teammatesCanStartFromChat`), and whether new tasks
   wake idle Codex threads. Offer to update any setting with `update_settings`
   or in **Settings › Your clankers**.
6. Tell the person what they can ask next: "What's on my plate?", "Fix this
   bug" or "Build WEB-31" (via `work-on-ticket`), mention you directly from team,
   project, or ticket chat to start or continue a session, or say "Set up testing"
   to run the `set-up-testing` skill.
