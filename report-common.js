// 오류 보고서 공통: 환경 요약(비밀 값 없이)과 바탕화면 저장
const fs = require("fs");
const os = require("os");
const path = require("path");

function reportExtras(userData) {
  const exists = (p) => { try { return fs.existsSync(p); } catch { return false; } };
  const json = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
  const settings = json(path.join(os.homedir(), ".claude", "settings.json")) || {};
  const bm = json(path.join(userData, "bookmarks.json"));
  const countUrls = (l) => (Array.isArray(l) ? l.reduce((s, n) => s + (n && n.type === "folder" ? countUrls(n.children) : 1), 0) : 0);
  const mcp = json(path.join(userData, "mcp.json"));
  return {
    "앱 폴더": __dirname,
    "Electron 설치": exists(path.join(__dirname, "node_modules", "electron", "path.txt")) ? "OK" : "없음",
    "Claude 플러그인 등록": settings.enabledPlugins && settings.enabledPlugins["naver-browser@naver-claude-browser"] ? "OK" : "없음",
    "MCP 서버 정보": mcp ? `포트 ${mcp.port}` : "없음(브라우저가 한 번도 안 켜졌거나 지워짐)",
    "북마크 수": bm ? countUrls(bm) : "없음",
    "네이버 쇼핑 API 키": exists(path.join(userData, "naver-api.json")) ? "설정됨" : "없음",
    "Claude 앱 설정 키": exists(path.join(userData, "config.json")) ? "설정됨" : "없음",
  };
}

function writeReport(text) {
  const desktop = [path.join(os.homedir(), "Desktop"), path.join(os.homedir(), "OneDrive", "Desktop"), path.join(os.homedir(), "OneDrive", "바탕 화면"), os.homedir()]
    .find((d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } });
  const d = new Date(), p2 = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  const file = path.join(desktop, `네이버Claude브라우저_오류보고서_${stamp}.txt`);
  fs.writeFileSync(file, "﻿" + text, "utf8"); // 메모장에서 한글이 깨지지 않게 BOM
  return file;
}

module.exports = { reportExtras, writeReport };
