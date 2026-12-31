// 대화창에서 "앱"으로 대화: API 키 없이, 그 회사 계정으로 로그인해 둔 명령줄 앱을 불러 답을 받는다.
//  - ChatGPT 앱 = OpenAI Codex (ChatGPT 계정 로그인)   codex exec --json  (질문은 표준입력으로)
//  - Claude 앱 = Claude Code (Claude 계정 로그인)        claude -p --output-format stream-json (질문은 표준입력으로)
//  - Antigravity 앱 = Antigravity CLI (구글 계정 로그인) agy --input-format stream-json --output-format stream-json
// 대화 중에는 파일 수정·명령 실행을 하지 않도록 읽기 전용·빈 작업 폴더에서 돌린다.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

const isWin = process.platform === "win32";
function which(name) {
  const r = spawnSync(isWin ? "where" : "which", [name], { encoding: "utf8", windowsHide: true });
  const list = (r.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  return isWin ? (list.find((p) => /\.exe$/i.test(p)) || list.find((p) => /\.(cmd|bat)$/i.test(p)) || list[0]) : list[0];
}
function findExe(app) {
  if (app === "agy") {
    const local = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "agy", "bin");
    for (const n of isWin ? ["agy.exe", "agy.cmd"] : ["agy"]) if (fs.existsSync(path.join(local, n))) return path.join(local, n);
    const home = path.join(os.homedir(), ".local", "bin", "agy");
    if (!isWin && fs.existsSync(home)) return home;
    return which("agy");
  }
  if (app === "claude") {
    const local = path.join(os.homedir(), ".local", "bin", isWin ? "claude.exe" : "claude");
    if (fs.existsSync(local)) return local;
    return which("claude");
  }
  return which("codex");
}

const APPS = {
  codex: { name: "ChatGPT", login: "codex login", install: "npm install -g @openai/codex" },
  claude: { name: "Claude", login: "claude", install: "npm install -g @anthropic-ai/claude-code" },
  agy: { name: "Antigravity", login: "agy login",
    install: isWin ? "powershell -NoProfile -ExecutionPolicy Bypass -Command \"irm https://antigravity.google/cli/install.ps1 | iex\"" : "curl -fsSL https://antigravity.google/cli/install.sh | bash" },
};

function transcript(system, messages) {
  const lines = [system, ""];
  const prev = messages.slice(0, -1);
  if (prev.length) {
    lines.push("지금까지의 대화:");
    for (const m of prev) lines.push(`${m.role === "assistant" ? "[도우미]" : "[사용자]"} ${m.content}`);
    lines.push("");
  }
  lines.push("[사용자] " + messages[messages.length - 1].content);
  return lines.join("\n");
}

function killTree(child) {
  if (!child || child.exitCode != null) return;
  if (isWin) spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true }); else child.kill("SIGTERM");
}

// 반환: { text, usage } / 실패: Error (code: "NOT_INSTALLED" | "NOT_LOGGED_IN")
// agent: Ego Lite처럼 '브라우저 일 시키기' — 이 브라우저의 도구(MCP)를 붙여서, AI가 직접 브라우저를 조작해 일을 한다.
//   claude: --mcp-config 파일로 naver-browser만 붙이고 그 도구만 허용 (명령 실행·파일 수정은 계속 막음)
//   codex : ~/.codex/config.toml의 [mcp_servers.naver-browser] (ChatGPT 연결로 등록됨)를 쓰려고 사용자 설정을 읽게 한다
function ask(app, { system, messages, onText, onTool, workDir, signal, agent, bridge }) {
  return new Promise((resolve, reject) => {
    const A = APPS[app];
    const exe = findExe(app);
    if (!exe) return reject(Object.assign(new Error(`${A.name} 앱(${app})이 이 PC에 설치되어 있지 않습니다.`), { code: "NOT_INSTALLED" }));
    fs.mkdirSync(workDir, { recursive: true });
    const prompt = transcript(system, messages);
    const args = app === "codex"
      ? ["exec", "--json", "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "-s", "read-only", "-"]
      : app === "claude"
        ? ["-p", "--output-format", "stream-json", "--verbose", "--disallowedTools", "Bash,Edit,Write,NotebookEdit,MultiEdit"]
        : ["--input-format", "stream-json", "--output-format", "stream-json"];
    const shell = isWin && /\.(cmd|bat)$/i.test(exe); // npm으로 깐 codex.cmd 같은 경우 (인자는 고정된 짧은 값만)
    const qa = (s) => (shell && /[\s&()^]/.test(s) ? `"${s}"` : s);
    if (agent && app === "codex") {
      args.splice(args.indexOf("--ignore-user-config"), 1); // 사용자 설정의 naver-browser 도구를 쓰려고
      args.splice(args.length - 1, 0, "-c", "approval_policy=never"); // 무인 실행: 묻지 않음 (명령 실행은 read-only로 계속 막힘)
    }
    if (agent && app === "claude") {
      const cfg = path.join(workDir, "naver-browser-mcp.json");
      fs.writeFileSync(cfg, JSON.stringify({ mcpServers: { "naver-browser": { command: process.execPath, args: [bridge, "--client=claude"], env: { ELECTRON_RUN_AS_NODE: "1" } } } }));
      args.push("--mcp-config", qa(cfg), "--strict-mcp-config", "--allowedTools", "mcp__naver-browser");
    }
    const child = spawn(shell ? `"${exe}"` : exe, args, { cwd: workDir, windowsHide: true, shell, env: { ...process.env, NO_COLOR: "1" } });
    let out = "", err = "", text = "", usage = null, done = false, failMsg = "";
    const finish = (fn) => { if (done) return; done = true; clearTimeout(timer); fn(); };
    const LIMIT = agent ? 20 : 5;
    const timer = setTimeout(() => { killTree(child); finish(() => reject(new Error(`${A.name} 앱이 ${LIMIT}분 안에 끝내지 못했습니다.`))); }, LIMIT * 60000);
    if (signal) signal.addEventListener("abort", () => { killTree(child); finish(() => reject(Object.assign(new Error("중단했습니다."), { aborted: true }))); });
    const onLine = (line) => {
      let j; try { j = JSON.parse(line); } catch { return; }
      if (app === "codex") {
        if (onTool && j.type === "item.started" && j.item && j.item.type === "mcp_tool_call") onTool(String(j.item.tool || ""));
        if (j.type === "item.completed" && j.item && j.item.type === "agent_message" && j.item.text) { const t = (text ? "\n\n" : "") + j.item.text; text += t; onText(t); }
        if (j.type === "turn.completed" && j.usage) usage = { input_tokens: j.usage.input_tokens || 0, output_tokens: j.usage.output_tokens || 0 };
        if (j.type === "turn.failed" || j.type === "error") failMsg = (j.error && j.error.message) || j.message || failMsg;
      } else if (app === "claude") {
        if (j.type === "assistant" && j.message && Array.isArray(j.message.content)) {
          for (const c of j.message.content) if (onTool && c.type === "tool_use") onTool(String(c.name || "").replace(/^mcp__naver-browser__/, ""));
          for (const c of j.message.content) if (c.type === "text" && c.text) { const t = (text ? "\n\n" : "") + c.text; text += t; onText(t); }
        }
        if (j.type === "result") {
          if (j.usage) usage = { input_tokens: j.usage.input_tokens || 0, output_tokens: j.usage.output_tokens || 0 };
          if (j.is_error) { failMsg = String(j.result || j.subtype || "error"); text = ""; }
          else if (!text && j.result) { text = j.result; onText(j.result); }
        }
      } else {
        const su = j.event === "step_update" && j.step_update;
        if (su && su.step_type === "agent_response" && su.text_delta) { text += su.text_delta; onText(su.text_delta); }
        if (j.event === "result" && j.result) {
          const r = j.result;
          if (r.usage) usage = { input_tokens: r.usage.input_tokens || 0, output_tokens: r.usage.output_tokens || 0 };
          if (!text && r.response) { text = r.response; onText(r.response); }
          if (r.status && r.status !== "SUCCESS") failMsg = (r.error && (r.error.message || r.error)) || r.status;
        }
      }
    };
    child.stdout.on("data", (d) => { out += d; let i; while ((i = out.indexOf("\n")) >= 0) { onLine(out.slice(0, i).trim()); out = out.slice(i + 1); } });
    child.stderr.on("data", (d) => { err += d; if (err.length > 20000) err = err.slice(-20000); });
    child.on("error", (e) => finish(() => reject(Object.assign(new Error(`${A.name} 앱을 실행하지 못했습니다: ${e.message}`), { code: "NOT_INSTALLED" }))));
    child.on("close", (code) => {
      if (out.trim()) onLine(out.trim());
      finish(() => {
        if (text) return resolve({ text, usage: usage || { input_tokens: 0, output_tokens: 0 } });
        const all = `${failMsg}\n${err}`;
        if (/not logged in|authentication required|login|sign in|unauthori[sz]ed|401/i.test(all)) return reject(Object.assign(new Error(`${A.name} 앱에 로그인이 필요합니다.`), { code: "NOT_LOGGED_IN" }));
        reject(new Error(`${A.name} 앱이 답하지 못했습니다 (종료 코드 ${code}). ${(failMsg || err).trim().split("\n").slice(-3).join(" ").slice(0, 300)}`));
      });
    });
    // 질문 보내기 (표준입력)
    const input = app === "codex" || app === "claude" ? prompt : JSON.stringify({ event: "user", message: { content: prompt } }) + "\n";
    child.stdin.on("error", () => {});
    child.stdin.end(input, "utf8");
  });
}

module.exports = { APPS, ask, findExe };
