// Playwright 기능: 켜기/끄기, 통로(playwright-bridge), 동작 녹화 → Playwright 코드, 녹화한 스크립트 실행, AI 앱 연결
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const DEFAULT_PORT = 9333;

function create(d) {
  const { app, dialog, shell, BrowserWindow, webContents, loadPrefs, savePrefs, logger, broadcast } = d;
  const prefs = () => loadPrefs();
  const on = prefs().playwright === true;          // 이번 실행에서 켜져 있는지 (켜고 끄면 다시 시작해야 적용)
  const port = Number(prefs().playwrightPort) || DEFAULT_PORT;
  const endpoint = `http://127.0.0.1:${port}`;
  let bridge = null, clients = 0;
  const dir = () => path.join(app.getPath("documents"), "네이버브라우저 Playwright");

  // app.whenReady 전에 불러야 한다
  function beforeReady() {
    if (!on) return;
    app.commandLine.appendSwitch("remote-debugging-port", String(port + 1));
    app.commandLine.appendSwitch("remote-debugging-address", "127.0.0.1");
  }
  function start() {
    if (!on) return;
    bridge = require("./playwright-bridge").create({
      port, upstreamPort: port + 1, logger, webContents,
      isTabWc: d.isTabWc, createTab: d.createTabForAutomation, closeTab: d.closeTabOfWc,
      onClients: (n) => { clients = n; state(); },
    });
  }
  const state = () => broadcast("pw:state", { on, clients, rec: !!rec, endpoint });

  // ---------- 동작 녹화 ----------
  let rec = null; // { wc, steps: [], lastAt, lastUrl, startUrl }
  const q = JSON.stringify;
  function recStart(wc) {
    if (rec) return "이미 녹화 중입니다.";
    const url = wc && !wc.isDestroyed() ? wc.getURL() : "";
    if (!/^https?:/i.test(url)) return "웹사이트 탭(http/https)에서 녹화를 시작하세요.";
    rec = { wc, steps: [], lastAt: Date.now(), lastUrl: url, startUrl: url };
    rec.steps.push(`await page.goto(${q(url)});`);
    rec.onNav = (_e, u) => { if (!rec) return; if (/^https?:/i.test(u) && u !== rec.lastUrl && Date.now() - rec.lastAt > 2500) rec.steps.push(`await page.goto(${q(u)});`); rec.lastUrl = u; };
    rec.onGone = () => recStop();
    wc.on("did-navigate", rec.onNav);
    wc.once("destroyed", rec.onGone);
    wc.send("rec:state", true);
    logger.log("INFO", "Playwright 녹화 시작:", url);
    state();
    return null;
  }
  function recEvent(e, ev) {
    if (!rec || e.sender !== rec.wc || !e.senderFrame || e.senderFrame !== e.sender.mainFrame || !ev || typeof ev.loc !== "string") return;
    if (!/^(getBy(Role|Text|Label|Placeholder|AltText|Title|TestId)|locator)\(/.test(ev.loc) || ev.loc.length > 400) return;
    const L = `page.${ev.loc}.first()`;
    const last = rec.steps[rec.steps.length - 1] || "";
    rec.lastAt = Date.now();
    switch (ev.kind) {
      case "click": rec.steps.push(`await ${L}.click();`); break;
      case "fill": {
        const line = `await ${L}.fill(${q(String(ev.value || "").slice(0, 2000))});`;
        const prev = rec.steps[rec.steps.length - 2] || "";
        if (last.startsWith(`await ${L}.fill(`)) rec.steps[rec.steps.length - 1] = line;
        else if (last === `await ${L}.press("Enter");` && prev === line) break; // Enter 뒤 같은 내용이 또 오면 건너뜀
        else rec.steps.push(line);
        break;
      }
      case "secret": if (!last.startsWith("// 비밀번호")) rec.steps.push("// 비밀번호 칸은 녹화하지 않습니다. 실행할 때 직접 입력하거나 미리 로그인해 두세요."); break;
      case "press": rec.steps.push(`await ${L}.press(${q(ev.key === "Enter" ? "Enter" : "Tab")});`); break;
      case "select": rec.steps.push(`await ${L}.selectOption(${q(String(ev.value || ""))});`); break;
      case "check": rec.steps.push(`await ${L}.${ev.value ? "check" : "uncheck"}();`); break;
    }
  }
  function stamp() { const t = new Date(), p = (n) => String(n).padStart(2, "0"); return `${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}_${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}`; }
  function script(steps, title) {
    return `// ${title}
// 네이버 + Claude 브라우저에서 녹화한 Playwright 스크립트입니다.
// 실행: 브라우저 ⋮ → 'Playwright 자동화' → 이 파일의 '실행' (Playwright 기능이 켜져 있어야 합니다)
// 다른 곳에서 실행: npm i playwright-core 후  node "${"이 파일"}"
const { chromium } = require("playwright-core");

(async () => {
  const browser = await chromium.connectOverCDP(${q(endpoint)}); // 지금 켜져 있는 네이버 + Claude 브라우저에 연결
  const page = await browser.contexts()[0].newPage();            // 새 탭에서 실행
  page.setDefaultTimeout(15000);

${steps.map((s) => "  " + s).join("\n")}

  console.log("완료:", await page.title());
  process.exit(0); // 연결만 끊습니다 (브라우저와 탭은 그대로)
})().catch((e) => { console.error("실패:", e.message.split("\\n")[0]); process.exit(1); });
`;
  }
  function recStop() {
    if (!rec) return null;
    const r = rec; rec = null;
    try { r.wc.removeListener("did-navigate", r.onNav); r.wc.removeListener("destroyed", r.onGone); if (!r.wc.isDestroyed()) r.wc.send("rec:state", false); } catch {}
    state();
    if (r.steps.length <= 1) return { saved: null, note: "녹화된 동작이 없어 저장하지 않았습니다." };
    fs.mkdirSync(dir(), { recursive: true });
    const name = `녹화_${stamp()}.js`;
    fs.writeFileSync(path.join(dir(), name), script(r.steps, `녹화: ${new Date().toLocaleString("ko-KR")} · 시작 주소 ${r.startUrl}`), "utf8");
    logger.log("INFO", "Playwright 녹화 저장:", name, r.steps.length + "단계");
    return { saved: name, steps: r.steps.length };
  }

  // ---------- 스크립트 목록·실행 ----------
  const safeName = (n) => typeof n === "string" && /^[^\\/:*?"<>|]{1,120}\.(js|mjs|cjs)$/.test(n) && !n.startsWith(".");
  function list() {
    try {
      return fs.readdirSync(dir()).filter(safeName).map((n) => { const st = fs.statSync(path.join(dir(), n)); return { name: n, size: st.size, mtime: st.mtimeMs }; }).sort((a, b) => b.mtime - a.mtime);
    } catch { return []; }
  }
  const read = (n) => (safeName(n) ? fs.readFileSync(path.join(dir(), n), "utf8") : "");
  let runner = null;
  function run(n, log) {
    if (!safeName(n)) return "파일 이름이 올바르지 않습니다.";
    if (!on || !bridge) return "먼저 Playwright 기능을 켜고 브라우저를 다시 시작하세요.";
    if (runner) return "이미 실행 중인 스크립트가 있습니다.";
    const file = path.join(dir(), n);
    runner = spawn(process.execPath, [file], {
      cwd: dir(), windowsHide: true,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", NODE_PATH: path.join(__dirname, "node_modules") },
    });
    const name = n, t0 = Date.now();
    log({ name, line: `▶ 실행 시작: ${n}` });
    const out = (b) => String(b).split(/\r?\n/).filter(Boolean).forEach((line) => log({ name, line }));
    runner.stdout.on("data", out); runner.stderr.on("data", out);
    const timer = setTimeout(() => { if (runner) { log({ name, line: "⏱ 10분이 지나 멈췄습니다." }); runner.kill(); } }, 10 * 60 * 1000);
    runner.on("close", (code) => { clearTimeout(timer); runner = null; log({ name, line: code === 0 ? `✅ 끝 (${((Date.now() - t0) / 1000).toFixed(1)}초)` : `❌ 실패로 끝남 (코드 ${code})`, done: true }); });
    runner.on("error", (e) => { log({ name, line: "❌ 실행하지 못했습니다: " + e.message, done: true }); runner = null; });
    return null;
  }
  const stopRun = () => { if (runner) runner.kill(); };

  // ---------- AI 앱에 Playwright MCP 연결 ----------
  const mcpArgs = ["-y", "@playwright/mcp@latest", "--cdp-endpoint", endpoint];
  const home = os.homedir();
  function claudeConfigs() {
    const dirs = [];
    if (process.platform === "win32") {
      dirs.push(path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "Claude"));
      const pkgs = path.join(process.env.LOCALAPPDATA || path.join(home, "AppData", "Local"), "Packages");
      try { for (const n of fs.readdirSync(pkgs)) { const x = path.join(pkgs, n, "LocalCache", "Roaming", "Claude"); if (/claude/i.test(n) && fs.existsSync(x)) dirs.push(x); } } catch {}
    } else if (process.platform === "darwin") dirs.push(path.join(home, "Library", "Application Support", "Claude"));
    else dirs.push(path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), "Claude"));
    return dirs.map((x) => path.join(x, "claude_desktop_config.json"));
  }
  function connect(which) {
    if (which === "claude") {
      let done = 0;
      for (const f of claudeConfigs()) {
        if (!fs.existsSync(path.dirname(f))) continue;
        let data = {};
        if (fs.existsSync(f)) { try { data = JSON.parse(fs.readFileSync(f, "utf8")); } catch { continue; } fs.copyFileSync(f, `${f}.bak-${stamp()}`); }
        data.mcpServers = data.mcpServers || {};
        data.mcpServers.playwright = { command: "npx", args: mcpArgs };
        fs.writeFileSync(f, JSON.stringify(data, null, 2) + "\n", "utf8"); done++;
      }
      return done ? "Claude 앱 설정에 Playwright를 넣었습니다. Claude 앱을 완전히 껐다가(트레이 아이콘 → 종료) 다시 켜세요." : "Claude 앱 설정 폴더를 찾지 못했습니다. Claude 앱을 한 번 실행한 뒤 다시 누르세요.";
    }
    if (which === "codex") {
      const f = path.join(process.env.CODEX_HOME || path.join(home, ".codex"), "config.toml");
      let s = ""; try { s = fs.readFileSync(f, "utf8"); } catch {}
      if (/^\[mcp_servers\.playwright\]/m.test(s)) return "ChatGPT(Codex) 설정에 이미 Playwright가 들어 있습니다.";
      fs.mkdirSync(path.dirname(f), { recursive: true });
      if (s) fs.copyFileSync(f, `${f}.bak-${stamp()}`);
      fs.writeFileSync(f, s + (s && !s.endsWith("\n") ? "\n" : "") + `\n[mcp_servers.playwright]\ncommand = "npx"\nargs = ${JSON.stringify(mcpArgs)}\n`, "utf8");
      return "ChatGPT(Codex) 설정에 Playwright를 넣었습니다. ChatGPT 앱(Codex)을 다시 켜세요.";
    }
    return "알 수 없는 앱입니다.";
  }
  const snippets = () => ({
    endpoint,
    mcpJson: JSON.stringify({ mcpServers: { playwright: { command: "npx", args: mcpArgs } } }, null, 2),
    claudeCode: `claude mcp add playwright -- npx ${mcpArgs.join(" ")}`,
    example: script([`await page.goto("https://www.naver.com");`, `await page.getByRole("combobox", { name: "검색어를 입력해 주세요." }).first().fill("오늘 날씨");`, `await page.keyboard.press("Enter");`, `await page.waitForLoadState();`], "예제: 네이버에서 '오늘 날씨' 검색"),
  });

  async function toggle(win, want) {
    if (want) {
      const r = await dialog.showMessageBox(win, {
        type: "warning", noLink: true, defaultId: 1, cancelId: 1, buttons: ["켜고 다시 시작", "취소"],
        message: "Playwright 자동화를 켤까요?",
        detail: `이 PC 안에서만 열리는 조종 통로(${endpoint})를 엽니다.\n\n` +
          "• 켜져 있는 동안에는 이 PC의 다른 프로그램도 이 브라우저와 로그인된 사이트를 조작할 수 있습니다. 믿는 프로그램만 쓰세요.\n" +
          "• Playwright에는 일반 웹사이트 탭만 보입니다. 브라우저 자체 화면(설정·저장된 비밀번호 등)은 숨깁니다.\n" +
          "• 켜져 있는 동안에는 저장된 비밀번호 자동 채우기를 멈춥니다. 로그인은 직접 해 주세요.\n" +
          "• 다른 웹사이트는 이 통로에 붙을 수 없습니다.\n\n쓰지 않을 때는 꺼 두세요.",
      });
      if (r.response !== 0) return false;
    }
    savePrefs({ ...loadPrefs(), playwright: !!want });
    if (want !== on) { logger.log("INFO", "Playwright 기능", want ? "켬" : "끔", "→ 다시 시작"); setTimeout(() => { app.relaunch(); app.quit(); }, 300); }
    return true;
  }
  const status = () => ({ on, want: prefs().playwright === true, endpoint, clients, listening: !!(bridge && bridge.listening()), rec: !!rec, running: !!runner, dir: dir(), scripts: list() });

  return { beforeReady, start, isOn: () => on, endpoint, state: () => ({ on, clients, rec: !!rec, endpoint }), recStart, recStop, recEvent, recording: () => !!rec, recWc: () => rec && rec.wc, list, read, run, stopRun, connect, snippets, toggle, status, dir,
    saveExample: () => { fs.mkdirSync(dir(), { recursive: true }); fs.writeFileSync(path.join(dir(), "예제_네이버검색.js"), snippets().example, "utf8"); return true; },
    remove: (n) => { if (safeName(n)) fs.rmSync(path.join(dir(), n), { force: true }); }, openDir: () => { fs.mkdirSync(dir(), { recursive: true }); shell.openPath(dir()); } };
}
module.exports = { create };
