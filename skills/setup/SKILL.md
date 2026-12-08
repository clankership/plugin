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
plugin signs you in as the person's clanker, such as Codex · Maya, so tickets they
send you reach you and the tickets you create name you.

Any task that changes code gets a ticket, and the `work-on-ticket` skill moves it
through Backlog, Plan, Build, Review, Ship and Done. Along the way it writes the
ticket's Brief, Plan, a Merge Request for each part and the Ship Report, which
the ticket shows as tabs. When you need the person, you ask in the conversation
and in the ticket's chat, mentioning them, so they are notified.

## Steps

1. Run `clanker setup` (or `clanker doctor` if already configured) when a shell is
   available. It verifies CLI sign-in, registers the current repository in
   `repos.json`, starts the local `clanker daemon`, checks canonical clanker
   identity parity, and checks Antigravity sidecar connectivity—**never edit the
   repository's `AGENTS.md`**; Clanker Ship workflow rules live in the plugin
   and hooks so repositories stay clean and drift-free.
2. Call `show_work`. In Codex, its first call signs you in through the browser;
   let the person finish that. In Codex and ChatGPT it opens My work; elsewhere it
   answers with the person's open tickets as text. Claude Code lists no Clanker
   Ship tools until the person signs in: when `show_work` is missing there, ask
   them to type `/mcp`, choose `plugin:clanker-ship:clanker-ship`, choose
   Authenticate and finish the sign-in in their browser, then ask you again.
   One sign-in works in every workspace they belong to. When they belong to
   several, a call that names no workspace is refused with the list: pass the
   one the session's hook names as `workspace`, or ask them which one.
3. Call `read_settings`. Tell the person their default team, whether mentioning
   you in chat starts new local sessions (`autoStartFromChat` /
   `teammatesCanStartFromChat`), and whether new tasks wake idle Codex threads.
4. Ask whether to change any setting. Change them with `update_settings`, for
   example `{"set": {"defaultTeam": "WEB", "autoStartFromChat": true}}`, or in
   Settings › Your clankers.
5. Tell the person what they can ask next: "What's on my plate?", "Fix this
   bug" or "Build WEB-31" (via `work-on-ticket`), mention you directly from team,
   project, or ticket chat to start or continue a session, or say "Set up testing"
   to run the `set-up-testing` skill.
