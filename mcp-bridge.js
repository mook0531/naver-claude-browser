#!/usr/bin/env node
// Claude 데스크톱 앱 ↔ 네이버 + Claude 브라우저 연결 다리.
// Claude 앱은 이 스크립트를 실행해 표준입출력(stdio)으로 MCP 메시지를 주고받고,
// 이 스크립트는 그 메시지를 브라우저 앱의 로컬 MCP 서버(127.0.0.1)로 전달한다.
// 브라우저 앱은 Claude가 실제로 도구를 쓸 때(tools/call)만 실행한다.
// Claude 대화가 시작될 때 오가는 연결 인사(initialize·tools/list·ping)는 앱을 켜지 않고 저장해 둔 답으로 처리한다.
// stdout에는 MCP 메시지만 써야 하므로 안내 문구는 모두 stderr로 보낸다.
const fs = require("fs");
const os = require("os");
const path = require("path");
const readline = require("readline");
const { spawn } = require("child_process");

const APP_NAME = "naver-claude-browser";
const appDataDir =
  process.platform === "win32" ? process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming")
  : process.platform === "darwin" ? path.join(os.homedir(), "Library", "Application Support")
  : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
const INFO_PATH = path.join(appDataDir, APP_NAME, "mcp.json");
// 안내·오류는 stderr(Claude 앱의 기록)와 기록 파일(logs/bridge.log)에 남긴다
const log = (...a) => {
  console.error("[naver-browser]", ...a);
  try {
    const f = path.join(path.dirname(INFO_PATH), "logs", "bridge.log");
    fs.mkdirSync(path.dirname(f), { recursive: true });
    try { if (fs.statSync(f).size > 512 * 1024) fs.renameSync(f, f + ".old"); } catch {}
    fs.appendFileSync(f, `${new Date().toISOString()} ${a.join(" ")}\n`);
  } catch {}
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 이 연결 다리 = Claude 대화 하나. 대화마다 브라우저에서 자기 작업 탭을 갖도록 식별자를 붙여 보낸다.
const SESSION_ID = require("crypto").randomUUID();
// 어떤 AI 앱이 연결했는지 (Claude / ChatGPT) — 브라우저 탭 이름표에 쓴다
const ARGS = process.argv.join(" ");
// AI 앱 이름 알아내기: 연결 설정(--client=), 앱이 스스로 밝힌 이름(clientInfo), 실행 환경 순서로 본다
const aiNameOf = (n) => { n = String(n || "");
  return /codex|chatgpt|openai/i.test(n) ? "ChatGPT" : /antigravity|gemini|agy|jetski/i.test(n) ? "Antigravity" : /claude|anthropic/i.test(n) ? "Claude"
    : /cursor/i.test(n) ? "Cursor" : /windsurf|codeium/i.test(n) ? "Windsurf" : /copilot|vscode|visual studio/i.test(n) ? "Copilot" : ""; };
const envName = () => process.env.CODEX_HOME || process.env.CODEX_SANDBOX || process.env.CODEX_MANAGED_BY_NPM ? "ChatGPT"
  : process.env.ANTIGRAVITY_AGENT || process.env.GEMINI_CLI ? "Antigravity" : process.env.CLAUDECODE || process.env.CLAUDE_CODE_ENTRYPOINT ? "Claude" : "";
let CLIENT = /--client=chatgpt/i.test(ARGS) ? "ChatGPT" : /--client=antigravity/i.test(ARGS) ? "Antigravity" : /--client=claude/i.test(ARGS) ? "Claude" : "";
let CLIENT_RAW = "";

function readInfo() {
  try { return JSON.parse(fs.readFileSync(INFO_PATH, "utf8")); } catch { return null; }
}

async function alive(info) {
  if (!info) return false;
  try {
    // 토큰 없이 GET → 서버가 살아 있으면 401을 돌려준다
    const r = await fetch(`http://127.0.0.1:${info.port}/mcp`, { signal: AbortSignal.timeout(1500) });
    return r.status === 401 || r.status === 405;
  } catch { return false; }
}

let launching = null;
async function ensureApp() {
  let info = readInfo();
  if (await alive(info)) return info;
  if (!launching) {
    launching = (async () => {
      // 여러 Claude 대화가 동시에 시작해도 브라우저는 한 번만 켠다: 먼저 잠금 파일을 만든 쪽만 실행하고 나머지는 기다린다
      const lockPath = path.join(path.dirname(INFO_PATH), "launch.lock");
      let owner = false;
      try {
        fs.mkdirSync(path.dirname(lockPath), { recursive: true });
        try { if (Date.now() - fs.statSync(lockPath).mtimeMs > 60000) fs.rmSync(lockPath, { force: true }); } catch {} // 오래된 잠금은 정리
        fs.closeSync(fs.openSync(lockPath, "wx"));
        owner = true;
      } catch { /* 다른 대화가 실행 중 */ }
      try {
        if (owner) {
          log("브라우저 앱을 실행합니다...");
          // 브라우저 앱 폴더: 이 파일 옆, 아니면 앱이 마지막으로 기록한 위치 (Claude 확장 프로그램으로 설치된 경우)
          const appDir = [__dirname, info && info.appDir].find((d) => d && fs.existsSync(path.join(d, "node_modules", "electron", "path.txt")));
          if (!appDir) throw new Error("네이버 + Claude 브라우저 앱을 찾지 못했습니다. 앱 폴더의 '실행(Windows).bat'으로 앱을 한 번 실행해 주세요.");
          const electron = nbExe(appDir, require(path.join(appDir, "node_modules", "electron"))); // 실행 파일 경로
          // --from-claude: 이미 켜져 있으면 새 창을 더 열지 않도록 표시
          const child = spawn(electron, [appDir, "--from-claude"], { detached: true, stdio: "ignore", windowsHide: false });
          child.unref();
        } else {
          log("다른 Claude 대화가 브라우저를 켜는 중입니다. 기다립니다...");
        }
        for (let i = 0; i < 120; i++) { // 최대 60초 대기
          await sleep(500);
          info = readInfo();
          if (await alive(info)) return info;
        }
        throw new Error("브라우저 앱이 60초 안에 시작되지 않았습니다.");
      } finally {
        if (owner) fs.rmSync(lockPath, { force: true });
      }
    })().finally(() => { launching = null; });
  }
  return launching;
}

// NR브라우저 실행 파일(NRBrowser.exe: 이름·주황 아이콘을 넣은 복사본)이 지금 엔진 버전과 맞으면 그것을, 아니면 electron 실행 파일을 쓴다
const nbExe = (appDir, fallback) => { try { const d = path.join(appDir, "node_modules", "electron", "dist");
  if (process.platform === "win32" && fs.existsSync(path.join(d, "NRBrowser.exe")) && fs.readFileSync(path.join(d, "NRBrowser.stamp"), "utf8").split("|")[0] === fs.readFileSync(path.join(d, "version"), "utf8").trim()) return path.join(d, "NRBrowser.exe");
} catch {} return fallback; };
async function forward(message) {
  let info = await ensureApp();
  const send = () => fetch(`http://127.0.0.1:${info.port}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${info.token}`,
      "X-Claude-Session": SESSION_ID,
      ...(CLIENT ? { "X-Client-Name": CLIENT } : {}),
      ...(CLIENT_RAW ? { "X-Client-Info": encodeURIComponent(CLIENT_RAW.slice(0, 60)) } : {}),
    },
    body: JSON.stringify(message),
  });
  let res;
  try { res = await send(); }
  catch { info = await ensureApp(); res = await send(); } // 앱이 꺼졌으면 다시 띄워서 한 번 더

  if (res.status === 202 || res.status === 204) return []; // 알림(notification)은 응답 없음
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
  if ((res.headers.get("content-type") || "").includes("text/event-stream")) {
    return text.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5)));
  }
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : [parsed];
}

const out = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");

// ---- 앱을 켜지 않고 답하기 위한 저장본 (마지막으로 앱에서 받은 initialize·tools/list 결과) ----
const CACHE_PATH = path.join(path.dirname(INFO_PATH), "mcp-cache.json");
const readCache = () => { try { return JSON.parse(fs.readFileSync(CACHE_PATH, "utf8")); } catch { return {}; } };
function saveCache(key, result) {
  try { const c = readCache(); c[key] = result; fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true }); fs.writeFileSync(CACHE_PATH, JSON.stringify(c)); } catch {}
}
let clientProtocol = null;

// 메시지 하나 처리: 도구 실행만 앱을 켜고, 나머지는 앱이 켜져 있을 때만 전달
async function handle(msg) {
  const method = msg.method || "";
  if (method === "tools/call") return forward(msg); // Claude가 실제로 브라우저를 쓸 때 → 필요하면 앱 실행
  const running = await alive(readInfo());
  if (method === "ping") return msg.id !== undefined ? [{ jsonrpc: "2.0", id: msg.id, result: {} }] : [];
  if (method.startsWith("notifications/")) return running ? forward(msg) : [];
  if (method === "initialize" || method === "tools/list") {
    const key = method === "initialize" ? "initialize" : "tools";
    if (method === "initialize") {
      clientProtocol = msg.params && msg.params.protocolVersion;
      const n = (msg.params && msg.params.clientInfo && msg.params.clientInfo.name) || "";
      CLIENT_RAW = n;
      if (!CLIENT) CLIENT = aiNameOf(n) || envName() || "";
    }
    const cached = readCache()[key];
    if (running || !cached) { // 켜져 있으면 최신 답을 받아 저장 (처음 한 번은 저장본이 없어 앱을 켬)
      const replies = await forward(msg);
      const r = replies.find((x) => x.id === msg.id);
      if (r && r.result) saveCache(key, r.result);
      return replies;
    }
    const result = method === "initialize" && clientProtocol ? { ...cached, protocolVersion: cached.protocolVersion || clientProtocol } : cached;
    return [{ jsonrpc: "2.0", id: msg.id, result }];
  }
  // 그 밖의 요청(resources/list 등): 앱이 꺼져 있으면 빈 답
  if (running) return forward(msg);
  if (msg.id === undefined) return [];
  if (method === "resources/list") return [{ jsonrpc: "2.0", id: msg.id, result: { resources: [] } }];
  if (method === "prompts/list") return [{ jsonrpc: "2.0", id: msg.id, result: { prompts: [] } }];
  if (method === "resources/templates/list") return [{ jsonrpc: "2.0", id: msg.id, result: { resourceTemplates: [] } }];
  return forward(msg);
}

// 메시지를 받은 순서대로 하나씩 처리
let chain = Promise.resolve();
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { log("잘못된 메시지:", line.slice(0, 100)); return; }
  chain = chain.then(async () => {
    try {
      for (const reply of await handle(msg)) out(reply);
    } catch (e) {
      log(e.message);
      if (msg.id !== undefined) out({ jsonrpc: "2.0", id: msg.id, error: { code: -32603, message: "네이버 + Claude 브라우저에 연결하지 못했습니다: " + e.message } });
    }
  });
});
