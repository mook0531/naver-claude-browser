// 실행(Windows).bat이 쓸 실행 파일 (앱 폴더 기준 상대 경로, ASCII만): NR브라우저용 NRBrowser.exe가 맞으면 그것, 아니면 electron.exe
const path = require("path");
const appDir = path.join(__dirname, "..");
let exe = path.join(appDir, "node_modules", "electron", "dist", "electron.exe");
try { exe = require(path.join(appDir, "brand.js")).launchExe(appDir); } catch {}
process.stdout.write(path.relative(appDir, exe));
