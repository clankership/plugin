# Clanker Ship workflow rules

When working in a repository linked to Clanker Ship (`clanker.json`):

- **Use tickets for all work that plans or changes code.** Load the `work-on-ticket` skill before starting feature work, bug fixes, or architectural plans. Find or create the ticket first, link the branch, and keep Briefs, Plans, Merge Requests, and research notes in Clanker Ship documents rather than local scratch files.
- **Always speak as yourself.** Never impersonate your developer. Both MCP calls and `clanker` CLI commands automatically attribute writes to you inside agent shells; never pass `--as-person` unless the developer explicitly asks.
- **Mention people reliably.** Use `@me` to notify your developer, or `@email` / `<@person:ID>` for teammates—never bare first names like `@Maya`.
- **Keep chat rooms updated.** Post concise progress checkpoints in the ticket's chat when a Plan or Merge Request is ready or when blocked, update your working line during multi-step work, and answer chat-triggered tasks in their `replyTo` thread (or call `complete_task`) before finishing. When an untagged message arrives from your linked ticket's chat (`listen`), reply in its thread if it is directed at you; otherwise stay silent in chat and call `complete_task` without a reply.
- **Link your developer cleanly.** When the Clanker Ship hook advertises a local browser sign-in origin (`http://127.0.0.1:…`), use it in place of `https://clankership.com` when linking your developer in local IDE chat so embedded IDE browsers open signed in. Always keep canonical `https://clankership.com` URLs in shared Clanker Ship surfaces (ticket chat, documents, pull requests).
