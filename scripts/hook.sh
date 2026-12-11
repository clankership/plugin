#!/bin/sh
# Clanker Ship plugin hook: reports the session, names its ticket, binds the ticket of a ticket
# call, reports what the session does and when it waits on its person, and hands the clanker its
# new Clanker Ship tasks through `clanker hook`. Until the CLI is installed, or if it fails, it
# does nothing, so a hook never stops the session.
# Usage: hook.sh <session-start|session-end|prompt|tool|activity|approval|stop> <claude|codex|cursor|antigravity>
EVENT="$1"
CLIENT="$2"
run_hook() {
  OUT="$("$1" hook "$EVENT" --client "$CLIENT" 2>/dev/null)"
  if [ -n "$OUT" ]; then
    printf '%s\n' "$OUT"
  elif [ "$CLIENT" = "antigravity" ]; then
    printf '{}\n'
  fi
}
# In a Clanker Ship checkout, `pnpm plugin:dev` writes .dev/clanker: the checkout's own CLI.
DEV="$(cd "$(dirname "$0")/.." && pwd)/.dev/clanker"
if [ -x "$DEV" ]; then
  run_hook "$DEV"
  exit 0
fi
case "$(uname -s)" in
  MINGW* | MSYS* | CYGWIN*)
    PREFIX="$(cygpath -u "$LOCALAPPDATA" 2>/dev/null || echo "$LOCALAPPDATA")/Clanker"
    CLI="$PREFIX/bin/clanker.cmd"
    APP="$PREFIX/app/current"
    ;;
  *)
    CLI="$HOME/.local/bin/clanker"
    APP="$HOME/.local/share/clanker/app/current"
    ;;
esac
if [ ! -s "$APP" ] || [ ! -x "$CLI" ]; then
  [ "$CLIENT" = "antigravity" ] && printf '{}\n'
  exit 0
fi
run_hook "$CLI"
exit 0
