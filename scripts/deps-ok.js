// node_modules가 package-lock.json과 맞는지 확인 (업데이트로 부품 버전이 바뀌었으면 npm install이 필요)
// 명령줄: node scripts/deps-ok.js → 맞으면 종료 코드 0, 다시 설치해야 하면 1
const fs = require("fs");
const path = require("path");

function depsOk(appDir) {
  let lock;
  try { lock = JSON.parse(fs.readFileSync(path.join(appDir, "package-lock.json"), "utf8")); } catch { return false; }
  const want = (lock.packages && lock.packages[""] && { ...lock.packages[""].dependencies }) || {};
  for (const name of Object.keys(want)) {
    const locked = lock.packages["node_modules/" + name];
    let have = null;
    try { have = JSON.parse(fs.readFileSync(path.join(appDir, "node_modules", name, "package.json"), "utf8")).version; } catch {}
    if (!locked || have !== locked.version) return false;
  }
  const exe = process.platform === "win32" ? "electron.exe" : process.platform === "darwin" ? "Electron.app" : "electron";
  const dist = path.join(appDir, "node_modules", "electron", "dist");
  try { // 엔진 파일까지 같은 버전인지
    if (!fs.existsSync(path.join(dist, exe))) return false;
    const v = fs.readFileSync(path.join(dist, "version"), "utf8").trim().replace(/^v/, "");
    if (v !== lock.packages["node_modules/electron"].version) return false;
  } catch { return false; }
  return true;
}

module.exports = { depsOk };
if (require.main === module) process.exit(depsOk(path.join(__dirname, "..")) ? 0 : 1);
