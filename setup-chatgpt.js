// ChatGPT 데스크톱 앱에 네이버 + Claude 브라우저 연결.
// ChatGPT 데스크톱 앱(그리고 Codex)은 ~/.codex/config.toml의 [mcp_servers.이름]에 적힌 로컬 도구(MCP)를 씁니다.
// 여기에 이 폴더의 mcp-bridge.js를 등록합니다. 다시 실행해도 같은 내용이 한 번만 들어갑니다.
const fs = require("fs");
const os = require("os");
const path = require("path");

const NAME = "naver-browser";
const BEGIN = "# >>> naver-browser (네이버 + Claude 브라우저, setup-chatgpt.js가 관리) >>>";
const END = "# <<< naver-browser <<<";
const home = process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
const file = path.join(home, "config.toml");
const remove = process.argv.includes("--remove");
const q = (s) => JSON.stringify(String(s)); // TOML 기본 문자열 (역슬래시·따옴표 처리)

let text = "";
try { text = fs.readFileSync(file, "utf8"); } catch {}
const lines = text.split(/\r?\n/);
const out = [];
let skip = false, inBlock = false, removed = 0;
for (const l of lines) {
  if (l.trim() === BEGIN) { inBlock = true; removed++; continue; }
  if (inBlock) { if (l.trim() === END) inBlock = false; continue; }
  // 예전에 손으로 넣은 같은 이름의 설정도 정리 ([mcp_servers.naver-browser], [mcp_servers.naver-browser.env] 등)
  const h = l.match(/^\s*\[([^\]]+)\]\s*$/);
  if (h) skip = h[1].trim() === `mcp_servers.${NAME}` || h[1].trim().startsWith(`mcp_servers.${NAME}.`) || h[1].trim() === `mcp_servers."${NAME}"`;
  if (skip) { removed++; continue; }
  out.push(l);
}
while (out.length && out[out.length - 1].trim() === "") out.pop();

if (!remove) {
  out.push("", BEGIN,
    `[mcp_servers.${NAME}]`,
    `command = ${q(process.execPath)}`,
    `args = [${q(path.join(__dirname, "mcp-bridge.js"))}, "--client=chatgpt"]`,
    "startup_timeout_sec = 30",
    "tool_timeout_sec = 120",
    END);
}
fs.mkdirSync(home, { recursive: true });
if (text) fs.copyFileSync(file, `${file}.bak-${new Date().toISOString().replace(/[:.]/g, "-")}`);
fs.writeFileSync(file, out.join("\n") + "\n", "utf8");

console.log(remove ? `\nChatGPT 연결을 지웠습니다: ${file}\n` : `
==============================================================
 ChatGPT 데스크톱 앱에 연결했습니다.
 설정 파일: ${file}

 1. ChatGPT 앱을 완전히 종료했다가 다시 실행하세요.
 2. ChatGPT 설정 → MCP servers 에 '${NAME}'이 보이는지 확인하세요.
    (대화 입력창에 /mcp 를 입력해도 연결된 도구가 보입니다)
 3. "네이버에서 오늘 날씨 검색해 줘" 라고 해 보세요.
    처음에는 도구 사용 허락을 물어봅니다.

 * 이 폴더(${__dirname})를 옮겼다면 이 파일을 다시 실행하세요.
==============================================================
`);
