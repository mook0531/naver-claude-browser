// 브라우저가 켜지지 않을 때도 오류 보고서를 만들 수 있게: 기록 파일을 읽어 바탕화면에 저장한다
// (오류보고서(Windows).bat 이 실행)
const fs = require("fs");
const os = require("os");
const path = require("path");
const logger = require("./logger");
const { reportExtras, writeReport } = require("./report-common");

const appData = process.platform === "win32" ? process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming")
  : process.platform === "darwin" ? path.join(os.homedir(), "Library", "Application Support")
  : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
const userData = path.join(appData, "naver-claude-browser");
logger.setLogDir(path.join(userData, "logs"));
const file = writeReport(logger.buildReport({ appVersion: require("./package.json").version, extra: { ...reportExtras(userData), "만든 곳": "오류보고서(Windows).bat (브라우저 밖)" } }));
console.log("\n오류 보고서를 만들었습니다:\n  " + file + "\n\n이 파일을 그대로 보내 주세요. (API 키·토큰 같은 비밀 값은 가려져 있습니다)\n");
