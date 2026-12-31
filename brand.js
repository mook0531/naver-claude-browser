// N브라우저: 작업 관리자에서 'N브라우저'(주황 아이콘)로 보이게.
// Windows에서는 실행 파일(electron.exe)의 이름·설명·아이콘이 작업 관리자에 그대로 나오므로,
// 같은 폴더에 NBrowser.exe(복사본)를 만들고 rcedit로 이름 'N브라우저'와 주황 아이콘을 넣는다.
// 다음 실행부터 실행 파일·바로가기가 NBrowser.exe를 쓴다. 실패하면 예전처럼 electron.exe로 실행된다.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");

const NAME = "N브라우저";
const EXE = "NBrowser.exe";
const distOf = (appDir) => path.join(appDir, "node_modules", "electron", "dist");
// 실행할 파일: NBrowser.exe가 있고 지금 엔진 버전과 맞으면 그것, 아니면 electron.exe
function launchExe(appDir) {
  const dist = distOf(appDir), b = path.join(dist, EXE);
  try {
    const stamp = fs.readFileSync(path.join(dist, "NBrowser.stamp"), "utf8").split("|")[0];
    const ver = fs.readFileSync(path.join(dist, "version"), "utf8").trim();
    if (fs.existsSync(b) && stamp === ver) return b;
  } catch {}
  return path.join(dist, "electron.exe");
}
function make(appDir, logger = console) {
  return new Promise((resolve) => {
    if (process.platform !== "win32") return resolve(null);
    const dist = distOf(appDir), src = path.join(dist, "electron.exe"), dst = path.join(dist, EXE), stampFile = path.join(dist, "NBrowser.stamp");
    const icon = path.join(appDir, "assets", "icon.ico");
    const rc = path.join(appDir, "node_modules", "rcedit", "bin", process.arch === "x64" || process.arch === "arm64" ? "rcedit-x64.exe" : "rcedit.exe");
    let ver = "", want = "";
    try {
      ver = fs.readFileSync(path.join(dist, "version"), "utf8").trim();
      want = `${ver}|${crypto.createHash("sha1").update(fs.readFileSync(icon)).digest("hex").slice(0, 12)}|2`;
      if (fs.existsSync(dst) && fs.readFileSync(stampFile, "utf8") === want) return resolve(dst); // 이미 최신
    } catch {}
    if (!fs.existsSync(src) || !fs.existsSync(rc) || !fs.existsSync(icon)) return resolve(null);
    const tmp = path.join(dist, "NBrowser.tmp.exe");
    try { fs.copyFileSync(src, tmp); } catch (e) { logger.log("WARN", "N브라우저 실행 파일 복사 실패:", e.message); return resolve(null); }
    const vs = (k, v) => ["--set-version-string", k, v];
    execFile(rc, [tmp, "--set-icon", icon, ...vs("FileDescription", NAME), ...vs("ProductName", NAME), ...vs("InternalName", "NBrowser"),
      ...vs("OriginalFilename", EXE), ...vs("CompanyName", "N브라우저"), ...vs("LegalCopyright", "")], { windowsHide: true, timeout: 60000 }, (err) => {
      if (err) { try { fs.unlinkSync(tmp); } catch {} logger.log("WARN", "N브라우저 이름·아이콘 넣기 실패:", err.message); return resolve(null); }
      try {
        try { fs.unlinkSync(dst); } catch {}
        fs.renameSync(tmp, dst);
        fs.writeFileSync(stampFile, want);
        logger.log("INFO", "N브라우저 실행 파일 준비:", dst);
        resolve(dst);
      } catch (e) { // 지금 NBrowser.exe로 실행 중이면 바꿀 수 없음 → 다음에 다시
        try { fs.unlinkSync(tmp); } catch {}
        logger.log("INFO", "N브라우저 실행 파일은 다음 실행 때 바꿉니다:", e.message);
        resolve(null);
      }
    });
  });
}
module.exports = { NAME, EXE, launchExe, make };
