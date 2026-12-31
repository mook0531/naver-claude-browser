// NR브라우저: 작업 관리자에서 'NR브라우저'(주황 아이콘)로 보이게.
// Windows에서는 실행 파일(electron.exe)의 이름·설명·아이콘이 작업 관리자에 그대로 나오므로,
// 같은 폴더에 NRBrowser.exe(복사본)를 만들고 rcedit로 이름 'NR브라우저'와 주황 아이콘을 넣는다.
// 다음 실행부터 실행 파일·바로가기가 NRBrowser.exe를 쓴다. 실패하면 예전처럼 electron.exe로 실행된다.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");

const NAME = "NR브라우저";
const EXE = "NRBrowser.exe";
let lastErr = "";
const lastError = () => lastErr;
const distOf = (appDir) => path.join(appDir, "node_modules", "electron", "dist");
// 실행할 파일: NRBrowser.exe가 있고 지금 엔진 버전과 맞으면 그것, 아니면 electron.exe
function launchExe(appDir) {
  const dist = distOf(appDir), b = path.join(dist, EXE);
  try {
    const stamp = fs.readFileSync(path.join(dist, "NRBrowser.stamp"), "utf8").split("|")[0];
    const ver = fs.readFileSync(path.join(dist, "version"), "utf8").trim();
    if (fs.existsSync(b) && stamp === ver) return b;
  } catch {}
  return path.join(dist, "electron.exe");
}
// rcedit가 설치되지 않았으면(업데이트 때 부품 설치를 건너뛴 경우) npm 공식 저장소에서 그 파일만 받아 둔다
const RCEDIT_TGZ = "https://registry.npmjs.org/rcedit/-/rcedit-5.0.2.tgz";
function fetchBuf(url, n = 0) {
  return new Promise((ok, no) => require("https").get(url, (res) => {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && n < 5) { res.resume(); return fetchBuf(res.headers.location, n + 1).then(ok, no); }
    if (res.statusCode !== 200) { res.resume(); return no(new Error("HTTP " + res.statusCode)); }
    const parts = []; res.on("data", (d) => parts.push(d)); res.on("end", () => ok(Buffer.concat(parts))); res.on("error", no);
  }).on("error", no));
}
async function ensureRcedit(appDir, rc) {
  if (fs.existsSync(rc)) return true;
  const tar = require("zlib").gunzipSync(await fetchBuf(RCEDIT_TGZ));
  const want = "package/bin/" + path.basename(rc);
  for (let off = 0; off + 512 <= tar.length;) {
    const name = tar.toString("utf8", off, off + 100).replace(/\0.*$/s, "");
    if (!name) break;
    const size = parseInt(tar.toString("utf8", off + 124, off + 136).replace(/\0.*$/s, "").trim() || "0", 8);
    if (name === want) { fs.mkdirSync(path.dirname(rc), { recursive: true }); fs.writeFileSync(rc, tar.subarray(off + 512, off + 512 + size)); return true; }
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return false;
}
function make(appDir, logger = console) {
  const rc0 = path.join(appDir, "node_modules", "rcedit", "bin", process.arch === "x64" || process.arch === "arm64" ? "rcedit-x64.exe" : "rcedit.exe");
  if (process.platform === "win32" && !fs.existsSync(rc0)) {
    return ensureRcedit(appDir, rc0).catch((e) => { logger.log("WARN", "rcedit 받기 실패:", e.message); return false; }).then(() => make2(appDir, logger));
  }
  return make2(appDir, logger);
}
function make2(appDir, logger) {
  return new Promise((resolve) => {
    if (process.platform !== "win32") return resolve(null);
    lastErr = "";
    const fail = (msg) => { lastErr = msg; logger.log("WARN", "NR브라우저:", msg); resolve(null); };
    const dist = distOf(appDir), src = path.join(dist, "electron.exe"), dst = path.join(dist, EXE), stampFile = path.join(dist, "NRBrowser.stamp");
    const icon = path.join(appDir, "assets", "icon.ico");
    const rc = path.join(appDir, "node_modules", "rcedit", "bin", process.arch === "x64" || process.arch === "arm64" ? "rcedit-x64.exe" : "rcedit.exe");
    let ver = "", want = "";
    try {
      ver = fs.readFileSync(path.join(dist, "version"), "utf8").trim();
      want = `${ver}|${crypto.createHash("sha1").update(fs.readFileSync(icon)).digest("hex").slice(0, 12)}|3`;
      for (const old of ["NBrowser.exe", "NBrowser.stamp"]) { try { fs.unlinkSync(path.join(dist, old)); } catch {} } // 예전 이름(N브라우저) 파일 정리
      if (fs.existsSync(dst) && fs.readFileSync(stampFile, "utf8") === want) return resolve(dst); // 이미 최신
    } catch {}
    if (!fs.existsSync(src)) return fail("electron.exe가 없습니다");
    if (!fs.existsSync(rc)) return fail("이름 바꾸는 도구(rcedit)가 설치되지 않았습니다 — '실행(Windows).bat'을 한 번 실행해 주세요");
    if (!fs.existsSync(icon)) return fail("아이콘 파일이 없습니다");
    const tmp = path.join(dist, "NRBrowser.tmp.exe");
    try { fs.copyFileSync(src, tmp); } catch (e) { return fail("실행 파일 복사 실패: " + e.message); }
    const vs = (k, v) => ["--set-version-string", k, v];
    execFile(rc, [tmp, "--set-icon", icon, ...vs("FileDescription", NAME), ...vs("ProductName", NAME), ...vs("InternalName", "NRBrowser"),
      ...vs("OriginalFilename", EXE), ...vs("CompanyName", "NR브라우저"), ...vs("LegalCopyright", "")], { windowsHide: true, timeout: 60000 }, (err) => {
      if (err) { try { fs.unlinkSync(tmp); } catch {} return fail("이름·아이콘 넣기 실패 (백신 프로그램이 막았을 수 있음): " + err.message); }
      try {
        try { fs.unlinkSync(dst); } catch {}
        fs.renameSync(tmp, dst);
        fs.writeFileSync(stampFile, want);
        logger.log("INFO", "NR브라우저 실행 파일 준비:", dst);
        resolve(dst);
      } catch (e) { // 지금 NRBrowser.exe로 실행 중이면 바꿀 수 없음 → 다음에 다시
        try { fs.unlinkSync(tmp); } catch {}
        logger.log("INFO", "NR브라우저 실행 파일은 다음 실행 때 바꿉니다:", e.message);
        resolve(fs.existsSync(dst) ? dst : null);
      }
    });
  });
}
module.exports = { NAME, EXE, launchExe, make, lastError, ensureRcedit };
