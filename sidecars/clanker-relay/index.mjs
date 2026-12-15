import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { connect } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Antigravity plugin sidecar for Clanker Ship.
 * Connects to the local `clanker daemon` IPC socket and handles `deliver-task` (via
 * `agentapi send-message --as-user`) and `start-session` (via `agentapi new-conversation`).
 */

function resolveSocketPath() {
  if (process.platform === "win32") return "\\\\.\\pipe\\clanker-ship-daemon";
  const preferred = join(
    process.env.XDG_CONFIG_HOME?.trim() || join(homedir(), ".config"),
    "clanker",
    "daemon.sock",
  );
  if (preferred.length <= 96) return preferred;
  const hash = createHash("sha256").update(preferred).digest("hex").slice(0, 12);
  return join(tmpdir(), `clanker-${hash}.sock`);
}

const SOCKET_PATH = resolveSocketPath();
const RECONNECT_MS = 3_000;

function resolveAgentApi() {
  const exe = process.env.ANTIGRAVITY_AGENTAPI_EXE?.trim();
  if (exe && existsSync(exe)) return { bin: exe, prefix: ["agentapi"] };
  const defaultBin = join(homedir(), ".gemini", "antigravity", "bin", "agentapi");
  if (existsSync(defaultBin)) return { bin: defaultBin, prefix: [] };
  return { bin: "agentapi", prefix: [] };
}

function runAgentApi(args, cwd) {
  const { bin, prefix } = resolveAgentApi();
  const safeCwd = cwd && existsSync(cwd) ? cwd : undefined;
  return new Promise((resolve) => {
    const child = spawn(bin, [...prefix, ...args], {
      cwd: safeCwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", (error) => resolve({ ok: false, error: error.message, stdout: "" }));
    child.on("close", (code) => {
      if (code === 0) resolve({ ok: true, stdout, error: "" });
      else {
        const detail = [stderr.trim(), stdout.trim()].filter(Boolean).join("\n");
        resolve({ ok: false, stdout, error: detail || `agentapi exited ${code}` });
      }
    });
  });
}

function parseConversationId(stdout) {
  try {
    const parsed = JSON.parse(stdout);
    if (typeof parsed.conversationId === "string" && parsed.conversationId)
      return parsed.conversationId;
    if (typeof parsed.id === "string" && parsed.id) return parsed.id;
  } catch {
    // Fall back to UUID regex.
  }
  const match = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.exec(stdout);
  return match ? match[0] : null;
}

async function handlePush(socket, msg) {
  if (msg.type === "deliver-task") {
    const res = await runAgentApi(["send-message", "--as-user", "--", msg.sessionKey, msg.prompt]);
    socket.write(
      `${JSON.stringify({
        type: "deliver-result",
        requestId: msg.requestId,
        ok: res.ok,
        ...(res.ok ? {} : { error: res.error }),
      })}\n`,
    );
    return;
  }
  if (msg.type === "start-session") {
    const res = await runAgentApi(
      ["new-conversation", `--title=${msg.title}`, "--", msg.prompt],
      msg.repoPath,
    );
    const sessionKey = res.ok ? parseConversationId(res.stdout) : null;
    socket.write(
      `${JSON.stringify({
        type: "deliver-result",
        requestId: msg.requestId,
        ok: Boolean(res.ok && sessionKey),
        ...(sessionKey ? { sessionKey } : { error: res.error || "Missing conversationId." }),
      })}\n`,
    );
  }
}

function connectToDaemon() {
  const socket = connect(SOCKET_PATH);
  let buffer = "";
  let reconnecting = false;

  const scheduleReconnect = () => {
    if (reconnecting) return;
    reconnecting = true;
    setTimeout(connectToDaemon, RECONNECT_MS);
  };

  socket.on("connect", () => {
    socket.write(`${JSON.stringify({ type: "sidecar-hello", client: "antigravity" })}\n`);
  });

  socket.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    for (;;) {
      const nl = buffer.indexOf("\n");
      if (nl === -1) break;
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.type === "deliver-task" || msg.type === "start-session") {
          void handlePush(socket, msg);
        }
      } catch {
        // Ignore malformed IPC lines.
      }
    }
  });

  socket.on("error", scheduleReconnect);
  socket.on("close", scheduleReconnect);
}

connectToDaemon();
