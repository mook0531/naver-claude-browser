// 자동 업데이트 적용 (브라우저가 완전히 꺼진 뒤 컴퓨터의 node로 실행된다)
// 1) 브라우저가 꺼지길 기다림 2) 새 파일 복사 3) 부품 버전이 바뀌었으면 npm install 4) Claude 플러그인 갱신 5) 다시 실행
// 사용: node apply-update.js <새 파일 폴더> <앱 폴더> <브라우저 pid> <로그 파일> [relaunch]
const fs = require("fs");
const path = require("path");
const { spawnSync, spawn } = require("child_process");
const VISIBLE = process.argv.includes("--visible");
const [from, to, pid, logFile, relaunch] = process.argv.slice(2).filter((a) => a !== "--visible");
const say = (m) => { if (VISIBLE) console.log(m); };
const log = (...a) => { try { fs.mkdirSync(path.dirname(logFile), { recursive: true }); fs.appendFileSync(logFile, `${new Date().toISOString()} ${a.join(" ")}\n`); } catch {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (p) => { try { process.kill(Number(p), 0); return true; } catch (e) { return e.code === "EPERM"; } };
const KEEP = new Set(["node_modules", ".git", "naver-api-key.json"]);

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const n of fs.readdirSync(src)) {
    if (KEEP.has(n) && src === from) continue;
    const s = path.join(src, n), d = path.join(dst, n);
    if (fs.statSync(s).isDirectory()) copyDir(s, d);
    else {
      for (let i = 0; ; i++) { // 윈도우에서 잠깐 잠겨 있으면 다시 시도
        try { fs.copyFileSync(s, d); break; } catch (e) { if (i >= 20) throw e; spawnSync(process.execPath, ["-e", "setTimeout(()=>{},250)"]); }
      }
    }
  }
}
const run = (cmd, args, timeout = 15 * 60000) => {
  const r = spawnSync(cmd, args, { cwd: to, encoding: "utf8", shell: process.platform === "win32", windowsHide: true, timeout, stdio: ["ignore", "pipe", "pipe"] });
  log(`$ ${cmd} ${args.join(" ")} → ${r.status}`, ((r.stdout || "") + (r.stderr || "")).trim().split("\n").slice(-3).join(" | "));
  return r.status === 0;
};

// 윈도우: 숨은 채로 불렸으면 진행 상황이 보이는 작은 창으로 다시 실행 (사용자가 "아무것도 안 뜬다"고 느끼지 않게)
if (process.platform === "win32" && !VISIBLE && !process.env.NCB_NO_WINDOW) {
  try {
    const q = (x) => `"${x}"`;
    spawn("cmd.exe", ["/c", "start", q("Naver Claude Browser - Update"), q(process.execPath), q(__filename), ...[from, to, pid, logFile, relaunch || "-"].map(q), "--visible"],
      { detached: true, stdio: "ignore", windowsHide: true, windowsVerbatimArguments: true }).unref();
    log("진행 창으로 다시 실행");
    process.exit(0);
  } catch (e) { log("진행 창 실행 실패, 숨은 채로 진행:", e.message); }
}

// NR브라우저 실행 파일(NRBrowser.exe: 이름·주황 아이콘을 넣은 복사본)이 지금 엔진 버전과 맞으면 그것을, 아니면 electron 실행 파일을 쓴다
const nbExe = (appDir, fallback) => { try { const d = path.join(appDir, "node_modules", "electron", "dist");
  if (process.platform === "win32" && fs.existsSync(path.join(d, "NRBrowser.exe")) && fs.readFileSync(path.join(d, "NRBrowser.stamp"), "utf8").split("|")[0] === fs.readFileSync(path.join(d, "version"), "utf8").trim()) return path.join(d, "NRBrowser.exe");
} catch {} return fallback; };
async function relaunchBrowser() {
  if (relaunch !== "relaunch") return;
  try {
    try { await require(path.join(to, "brand.js")).make(to, { log: (...a) => log(...a) }); } catch (e) { log("NR브라우저 실행 파일 준비 실패:", e.message); } // 바로 'NR브라우저'로 다시 켜지게
    const electron = nbExe(to, path.join(to, "node_modules", "electron", "dist", fs.readFileSync(path.join(to, "node_modules", "electron", "path.txt"), "utf8").trim()));
    spawn(electron, [to], { detached: true, stdio: "ignore", cwd: to }).unref();
    log("브라우저 다시 실행"); say("브라우저를 다시 켰습니다.");
  } catch (e) { log("다시 실행 실패:", e.message); say("브라우저를 다시 켜지 못했습니다. 바탕화면 아이콘으로 실행해 주세요."); }
}

(async () => {
  say("NR브라우저 업데이트 중입니다. 이 창은 끝나면 저절로 닫힙니다.\n");
  log("업데이트 시작:", from, "→", to);
  for (let i = 0; i < 240 && pid && alive(pid); i++) await sleep(250); // 최대 60초
  await sleep(800);
  try {
    say("1/3 새 파일 복사 중...");
    copyDir(from, to);
    log("파일 복사 완료");
    const { depsOk } = require(path.join(to, "scripts", "deps-ok.js"));
    if (!depsOk(to)) {
      log("부품 버전이 바뀌어 다시 설치합니다 (npm install)");
      say("2/3 새 부품 설치 중... (1~3분 걸릴 수 있습니다)");
      run("npm", ["install", "--no-audit", "--no-fund"]);
      if (!depsOk(to)) run(process.execPath, [path.join(to, "scripts", "install-electron.js")]);
      log("부품 설치 결과:", depsOk(to) ? "정상" : "확인 필요 (설치(Windows).bat을 실행하세요)");
    }
  } catch (e) { log("업데이트 실패:", e.stack || e.message); say("업데이트 중 문제가 생겼습니다: " + e.message); }
  await relaunchBrowser(); // 브라우저를 먼저 다시 켜고, Claude 플러그인 갱신은 그 뒤에
  try {
    if (!process.env.NCB_SKIP_PLUGIN) { say("3/3 Claude 연결 갱신 중..."); run(process.execPath, [path.join(to, "setup-claude.js"), "--auto"], 3 * 60000); }
    try { fs.rmSync(from, { recursive: true, force: true }); } catch {}
    log("업데이트 완료"); say("\n업데이트 완료!");
  } catch (e) { log("플러그인 갱신 실패:", e.message); }
  if (VISIBLE) await sleep(2500);
})();
