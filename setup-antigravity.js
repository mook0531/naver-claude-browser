// Google Antigravity에 네이버 + Claude 브라우저 연결.
// Antigravity는 ~/.gemini/config/mcp_config.json(예전 버전은 ~/.gemini/antigravity/mcp_config.json)의
// "mcpServers"에 적힌 로컬 도구(MCP)를 씁니다. 여기에 이 폴더의 mcp-bridge.js를 등록합니다.
// 다시 실행해도 한 번만 들어가고, 다른 설정은 건드리지 않습니다. --remove 로 지웁니다.
const fs = require("fs");
const os = require("os");
const path = require("path");

const NAME = "naver-browser";
const gem = path.join(os.homedir(), ".gemini");
const files = [path.join(gem, "config", "mcp_config.json")];
if (fs.existsSync(path.join(gem, "antigravity"))) files.push(path.join(gem, "antigravity", "mcp_config.json"));
const remove = process.argv.includes("--remove");

const done = [];
for (const file of files) {
  let cfg = {}, text = "";
  try { text = fs.readFileSync(file, "utf8"); cfg = JSON.parse(text || "{}"); }
  catch (e) { if (text) { console.log(`설정 파일을 읽지 못해 건너뜁니다 (JSON 오류): ${file}\n  ${e.message}`); continue; } }
  if (!cfg || typeof cfg !== "object") cfg = {};
  cfg.mcpServers = cfg.mcpServers || {};
  if (remove) delete cfg.mcpServers[NAME];
  else cfg.mcpServers[NAME] = { command: process.execPath, args: [path.join(__dirname, "mcp-bridge.js"), "--client=antigravity"] };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (text) fs.copyFileSync(file, `${file}.bak-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n", "utf8");
  done.push(file);
}

console.log(remove ? `\nAntigravity 연결을 지웠습니다:\n  ${done.join("\n  ")}\n` : `
==============================================================
 Google Antigravity에 연결했습니다.
 설정 파일:
  ${done.join("\n  ")}

 1. Antigravity를 완전히 종료했다가 다시 실행하세요.
 2. 에이전트 창의 ⋯ → MCP Servers (또는 /mcp) 에서 '${NAME}'이 보이는지 확인하세요.
 3. "네이버에서 오늘 날씨 검색해 줘" 라고 해 보세요.

 * 이 폴더(${__dirname})를 옮겼다면 이 파일을 다시 실행하세요.
==============================================================
`);
