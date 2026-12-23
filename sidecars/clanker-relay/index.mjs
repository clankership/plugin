import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { connect } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Antigravity plugin sidecar for Clanker Ship.
 * Connects to the local `clanker daemon` IPC socket, handles `deliver-task`, `start-session`, and
 * `rename-session` (via `ConversationService/UpdateConversation`), and polls Antigravity's local
 * Language Server for unarchived conversations so ticket sessions stay live across idle periods
 * and daemon restarts.
 */

const RECONNECT_MS = 1_500;
const POLL_INTERVAL_MS = 15_000;
const LIST_TIMEOUT_MS = 5_000;
const METADATA_TIMEOUT_MS = 5_000;
const METADATA_TTL_MS = 60_000;
const METADATA_CONCURRENCY = 4;
const MAX_LIST_PAGES = 20;
const MAX_TITLE_LENGTH = 120;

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
const RENAME_TIMEOUT_MS = 1_500;
const SCRIPT_PATH = fileURLToPath(import.meta.url);

function hashScript(path) {
  try {
    return createHash("sha256").update(readFileSync(path)).digest("hex");
  } catch {
    return null;
  }
}

const STARTUP_SCRIPT_HASH = hashScript(SCRIPT_PATH);

function exitIfScriptUpdated() {
  if (!STARTUP_SCRIPT_HASH) return;
  const current = hashScript(SCRIPT_PATH);
  if (current && current !== STARTUP_SCRIPT_HASH) {
    process.exit(0);
  }
}

async function renameConversation(conversationId, title) {
  const address = process.env.ANTIGRAVITY_LS_ADDRESS?.trim();
  const csrfToken = process.env.ANTIGRAVITY_CSRF_TOKEN?.trim();
  if (!address || !csrfToken || !conversationId || !title) {
    return { ok: false, error: "Missing ANTIGRAVITY_LS_ADDRESS or ANTIGRAVITY_CSRF_TOKEN." };
  }
  try {
    const res = await fetch(`http://${address}/product.v1.ConversationService/UpdateConversation`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Connect-Protocol-Version": "1",
        "x-antigravity-csrf-token": csrfToken,
      },
      body: JSON.stringify({ conversationId, annotations: { title } }),
      signal: AbortSignal.timeout(RENAME_TIMEOUT_MS),
    });
    return res.ok
      ? { ok: true }
      : { ok: false, error: `UpdateConversation returned ${res.status}` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function resolveAgentApi() {
  const exe = process.env.ANTIGRAVITY_AGENTAPI_EXE?.trim();
  if (exe && existsSync(exe)) return { bin: exe, prefix: ["agentapi"] };
  const defaultBin = join(homedir(), ".gemini", "antigravity", "bin", "agentapi");
  if (existsSync(defaultBin)) return { bin: defaultBin, prefix: [] };
  return { bin: "agentapi", prefix: [] };
}

function runAgentApi(args, cwd, timeoutMs = 0) {
  const { bin, prefix } = resolveAgentApi();
  const safeCwd = cwd && existsSync(cwd) ? cwd : undefined;
  return new Promise((resolve) => {
    const child = spawn(bin, [...prefix, ...args], {
      cwd: safeCwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(result);
    };
    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            child.kill("SIGKILL");
            finish({ ok: false, stdout, error: `agentapi timed out after ${timeoutMs}ms` });
          }, timeoutMs)
        : null;
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", (error) => finish({ ok: false, error: error.message, stdout: "" }));
    child.on("close", (code) => {
      if (code === 0) finish({ ok: true, stdout, error: "" });
      else {
        const detail = [stderr.trim(), stdout.trim()].filter(Boolean).join("\n");
        finish({ ok: false, stdout, error: detail || `agentapi exited ${code}` });
      }
    });
  });
}

function cleanTitle(raw) {
  if (typeof raw !== "string") return null;
  const line = raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((part) => part.trim())
    .find(Boolean);
  if (!line) return null;
  return line.length > MAX_TITLE_LENGTH ? `${line.slice(0, MAX_TITLE_LENGTH - 1)}…` : line;
}

function cleanString(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed || null;
}

function parseWorkspacePath(raw) {
  const value = cleanString(raw);
  if (!value) return "";
  if (value.startsWith("file://")) {
    try {
      return fileURLToPath(value);
    } catch {
      return "";
    }
  }
  return value;
}

function parseMetadata(stdout) {
  try {
    const parsed = JSON.parse(stdout);
    if (!parsed || typeof parsed !== "object") return null;
    const workspace = Array.isArray(parsed.workspaces) ? parsed.workspaces[0] : null;
    const cwd = parseWorkspacePath(workspace?.workspaceFolderAbsoluteUri);
    const repository = cleanString(
      workspace?.repository?.computedName ?? parsed.repository?.computedName,
    );
    const branch = cleanString(workspace?.branchName ?? parsed.branchName);
    return { cwd, repository, branch };
  } catch {
    return null;
  }
}

function lsBaseUrl(lsAddress) {
  const trimmed = lsAddress.trim().replace(/\/+$/, "");
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

async function listUnarchivedConversations(lsAddress, csrfToken) {
  const url = `${lsBaseUrl(lsAddress)}/product.v1.ConversationService/ListConversations`;
  const conversations = [];
  const seen = new Set();
  let pageToken = "";

  for (let page = 0; page < MAX_LIST_PAGES; page++) {
    const body = { pageSize: 100, includeArchived: false };
    if (pageToken) body.pageToken = pageToken;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Connect-Protocol-Version": "1",
        "x-antigravity-csrf-token": csrfToken,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(LIST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`ListConversations returned HTTP ${response.status}`);
    }
    const data = await response.json();
    const list = Array.isArray(data?.conversations) ? data.conversations : [];
    for (const item of list) {
      if (item?.annotations?.archived === true) continue;
      const id = cleanString(item?.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const name = cleanTitle(item?.annotations?.title) ?? cleanTitle(item?.state?.summary);
      const state = item?.state?.runState === "RUN_STATE_RUNNING" ? "busy" : "idle";
      conversations.push({ id, name, state });
    }
    const next = cleanString(data?.nextPageToken);
    if (!next || next === pageToken) break;
    pageToken = next;
  }

  return conversations;
}

const metadataCache = new Map();
const lastRunState = new Map();

async function fetchConversationMetadata(id) {
  const res = await runAgentApi(["get-conversation-metadata", id], undefined, METADATA_TIMEOUT_MS);
  if (!res.ok) return null;
  return parseMetadata(res.stdout);
}

async function mapWithConcurrency(items, limit, worker) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      await worker(items[index]);
    }
  });
  await Promise.all(runners);
}

function writeJson(socket, payload) {
  if (socket && !socket.destroyed && socket.writable) {
    socket.write(`${JSON.stringify(payload)}\n`);
  }
}

let activeSocket = null;
let pollInFlight = false;
let pollQueued = false;
let lastPollError = null;

async function pollAndSync(socket) {
  exitIfScriptUpdated();
  const lsAddress = cleanString(process.env.ANTIGRAVITY_LS_ADDRESS);
  const csrfToken = cleanString(process.env.ANTIGRAVITY_CSRF_TOKEN);
  if (!lsAddress || !csrfToken) return;
  if (!socket || socket.destroyed || !socket.writable) return;

  if (pollInFlight) {
    pollQueued = true;
    return;
  }
  pollInFlight = true;
  try {
    const conversations = await listUnarchivedConversations(lsAddress, csrfToken);
    lastPollError = null;
    const now = Date.now();
    const activeIds = new Set(conversations.map((item) => item.id));
    for (const id of metadataCache.keys()) {
      if (!activeIds.has(id)) metadataCache.delete(id);
    }
    for (const id of lastRunState.keys()) {
      if (!activeIds.has(id)) lastRunState.delete(id);
    }

    const toRefresh = conversations.filter((item) => {
      const cached = metadataCache.get(item.id);
      if (!cached) return true;
      if (item.state === "busy") return true;
      if (lastRunState.get(item.id) !== item.state) return true;
      return now - cached.fetchedAt >= METADATA_TTL_MS;
    });

    await mapWithConcurrency(toRefresh, METADATA_CONCURRENCY, async (item) => {
      const meta = await fetchConversationMetadata(item.id);
      if (meta) metadataCache.set(item.id, { ...meta, fetchedAt: Date.now() });
    });

    const sessions = conversations.map((item) => {
      lastRunState.set(item.id, item.state);
      const cached = metadataCache.get(item.id);
      return {
        sessionKey: item.id,
        cwd: cached?.cwd ?? "",
        repository: cached?.repository ?? null,
        branch: cached?.branch ?? null,
        state: item.state,
        name: item.name,
      };
    });

    writeJson(socket, {
      type: "sync-sidecar-sessions",
      client: "antigravity",
      lsAddress,
      sessions,
    });
  } catch (error) {
    // Leave existing live sessions untouched until the next poll succeeds; log once per error streak.
    const detail = error instanceof Error ? error.message : String(error);
    if (detail !== lastPollError) {
      lastPollError = detail;
      process.stderr.write(`clanker-relay: poll failed: ${detail}\n`);
    }
  } finally {
    pollInFlight = false;
    if (pollQueued) {
      pollQueued = false;
      if (activeSocket && !activeSocket.destroyed && activeSocket.writable) {
        void pollAndSync(activeSocket);
      }
    }
  }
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
    writeJson(socket, {
      type: "deliver-result",
      requestId: msg.requestId,
      ok: res.ok,
      ...(res.ok ? {} : { error: res.error }),
    });
    void pollAndSync(socket);
    return;
  }
  if (msg.type === "start-session") {
    const res = await runAgentApi(
      ["new-conversation", `--title=${msg.title}`, "--", msg.prompt],
      msg.repoPath,
    );
    const sessionKey = res.ok ? parseConversationId(res.stdout) : null;
    if (sessionKey && msg.title) {
      await renameConversation(sessionKey, msg.title).catch(() => {});
    }
    writeJson(socket, {
      type: "deliver-result",
      requestId: msg.requestId,
      ok: Boolean(res.ok && sessionKey),
      ...(sessionKey ? { sessionKey } : { error: res.error || "Missing conversationId." }),
    });
    void pollAndSync(socket);
    return;
  }
  if (msg.type === "restart-sidecar") {
    process.exit(0);
  }
  if (msg.type === "rename-session") {
    const res = await renameConversation(msg.sessionKey, msg.title);
    writeJson(socket, {
      type: "deliver-result",
      requestId: msg.requestId,
      ok: res.ok,
      ...(res.ok ? {} : { error: res.error }),
    });
  }
}

function connectToDaemon() {
  const socket = connect(SOCKET_PATH);
  let buffer = "";
  let reconnecting = false;

  const scheduleReconnect = () => {
    if (activeSocket === socket) activeSocket = null;
    if (reconnecting) return;
    reconnecting = true;
    setTimeout(connectToDaemon, RECONNECT_MS);
  };

  socket.on("connect", () => {
    activeSocket = socket;
    writeJson(socket, { type: "sidecar-hello", client: "antigravity", supportsRestart: true });
    void pollAndSync(socket);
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
        if (
          msg.type === "deliver-task" ||
          msg.type === "start-session" ||
          msg.type === "rename-session" ||
          msg.type === "restart-sidecar"
        ) {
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

process.on("SIGTERM", () => process.exit(0));

setInterval(() => {
  if (activeSocket && !activeSocket.destroyed && activeSocket.writable) {
    void pollAndSync(activeSocket);
  }
}, POLL_INTERVAL_MS);

connectToDaemon();
