// 실행(Windows).bat이 브라우저를 켜기 전에: 작업 관리자에 'NR브라우저'로 보이는 실행 파일(NRBrowser.exe)을 준비 (이미 있으면 바로 끝)
const path = require("path");
const appDir = path.join(__dirname, "..");
require(path.join(appDir, "brand.js")).make(appDir, { log: (lvl, ...a) => { if (lvl !== "INFO") console.log(...a); } }).then(() => process.exit(0), () => process.exit(0));
