// 자동 업데이트 적용 (브라우저가 완전히 꺼진 뒤 컴퓨터의 node로 실행된다)
// 1) 브라우저가 꺼지길 기다림 2) 새 파일 복사 3) 부품 버전이 바뀌었으면 npm install 4) Claude 플러그인 갱신 5) 다시 실행
// 사용: node apply-update.js <새 파일 폴더> <앱 폴더> <브라우저 pid> <로그 파일> [relaunch]
const fs = require("fs");
const path = require("path");
const { spawnSync, spawn } = require("child_process");
const [from, to, pid, logFile, relaunch] = process.argv.slice(2);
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
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: to, encoding: "utf8", shell: process.platform === "win32", windowsHide: true, timeout: 15 * 60000 });
  log(`$ ${cmd} ${args.join(" ")} → ${r.status}`, ((r.stdout || "") + (r.stderr || "")).trim().split("\n").slice(-3).join(" | "));
  return r.status === 0;
};

(async () => {
  log("업데이트 시작:", from, "→", to);
  for (let i = 0; i < 240 && pid && alive(pid); i++) await sleep(250); // 최대 60초
  await sleep(800);
  try {
    copyDir(from, to);
    log("파일 복사 완료");
    const { depsOk } = require(path.join(to, "scripts", "deps-ok.js"));
    if (!depsOk(to)) {
      log("부품 버전이 바뀌어 다시 설치합니다 (npm install)");
      run("npm", ["install", "--no-audit", "--no-fund"]);
      if (!depsOk(to)) run(process.execPath, [path.join(to, "scripts", "install-electron.js")]);
      log("부품 설치 결과:", depsOk(to) ? "정상" : "확인 필요 (설치(Windows).bat을 실행하세요)");
    }
    if (!process.env.NCB_SKIP_PLUGIN) run(process.execPath, [path.join(to, "setup-claude.js"), "--auto"]); // Claude 플러그인도 새 버전으로
    try { fs.rmSync(from, { recursive: true, force: true }); } catch {}
    log("업데이트 완료");
  } catch (e) { log("업데이트 실패:", e.stack || e.message); }
  if (relaunch === "relaunch") {
    try {
      const electron = path.join(to, "node_modules", "electron", "dist", fs.readFileSync(path.join(to, "node_modules", "electron", "path.txt"), "utf8").trim());
      spawn(electron, [to], { detached: true, stdio: "ignore", cwd: to }).unref();
      log("브라우저 다시 실행");
    } catch (e) { log("다시 실행 실패:", e.message); }
  }
})();
