// package.json의 버전을 Claude 플러그인·확장 프로그램에도 똑같이 적는다 (npm run build:extension 때 실행)
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const { version } = require(path.join(root, "package.json"));
for (const f of ["extension/manifest.json", "claude-plugin/.claude-plugin/plugin.json"]) {
  const p = path.join(root, f);
  const d = JSON.parse(fs.readFileSync(p, "utf8"));
  if (d.version !== version) { d.version = version; fs.writeFileSync(p, JSON.stringify(d, null, 2) + "\n"); console.log(`${f}: ${version}`); }
}
