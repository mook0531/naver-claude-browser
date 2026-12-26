// 자동 업데이트: GitHub에 새 버전이 올라오면 내려받아 두고, 다시 시작할 때(또는 브라우저를 끌 때) 적용한다.
// 받는 곳은 이 앱의 공개 저장소 하나로 고정 (https). 회사 키 파일(naver-api-key.json)과 사용자 데이터는 건드리지 않는다.
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { spawn, spawnSync } = require("child_process");

const REPO = "mook0531/naver-claude-browser";
const BRANCH = "main";

const parse = (v) => String(v || "0").replace(/^v/, "").split(".").map((x) => parseInt(x, 10) || 0);
function newer(a, b) { const x = parse(a), y = parse(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; }

// 작은 zip 풀기 (zlib만 사용). prefix 폴더 아래 파일만 outDir에 푼다
function unzip(buf, outDir) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("zip 파일이 아닙니다.");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  let n = 0;
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("zip 목록이 손상되었습니다.");
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString("utf8");
    p += 46 + nlen + xlen + clen;
    const rel = name.split("/").slice(1).join("/"); // 맨 위 폴더(저장소-브랜치) 빼기
    if (!rel || rel.endsWith("/")) continue;
    if (rel.split("/").some((s) => s === ".." || s === "") || path.isAbsolute(rel)) throw new Error("잘못된 경로: " + rel);
    const lnl = buf.readUInt16LE(off + 26), lxl = buf.readUInt16LE(off + 28);
    const data = buf.slice(off + 30 + lnl + lxl, off + 30 + lnl + lxl + csize);
    const out = method === 0 ? data : method === 8 ? zlib.inflateRawSync(data) : null;
    if (!out) throw new Error("지원하지 않는 압축: " + rel);
    const dst = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, out);
    n++;
  }
  return n;
}

function createUpdater({ appDir, userDataDir, currentVersion, fetchFn, log, onReady }) {
  const stageRoot = path.join(userDataDir, "update");
  let ready = null; // { version, dir, notes }
  let checking = null;
  const devCheckout = fs.existsSync(path.join(appDir, ".git")); // 개발용 폴더는 자동으로 덮어쓰지 않음

  async function check({ manual = false } = {}) {
    if (checking) return checking;
    checking = (async () => {
      const r = await fetchFn(`https://raw.githubusercontent.com/${REPO}/${BRANCH}/package.json?t=${Date.now()}`);
      if (!r.ok) throw new Error(`새 버전 확인 실패 (HTTP ${r.status})`);
      const remote = (await r.json()).version;
      if (!newer(remote, currentVersion)) return { latest: true, remote };
      if (ready && ready.version === remote) return { ready };
      log("INFO", `새 버전 ${remote} 내려받는 중 (지금 ${currentVersion})`);
      const z = await fetchFn(`https://codeload.github.com/${REPO}/zip/refs/heads/${BRANCH}`);
      if (!z.ok) throw new Error(`새 버전 내려받기 실패 (HTTP ${z.status})`);
      const buf = Buffer.from(await z.arrayBuffer());
      const dir = path.join(stageRoot, "v" + remote);
      fs.rmSync(dir, { recursive: true, force: true });
      const files = unzip(buf, dir);
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
      if (pkg.version !== remote || !fs.existsSync(path.join(dir, "main.js")) || !fs.existsSync(path.join(dir, "scripts", "apply-update.js")))
        throw new Error("내려받은 파일이 올바르지 않습니다.");
      let notes = "";
      try { notes = (fs.readFileSync(path.join(dir, "CHANGELOG.md"), "utf8").split(/\n## /)[1] || "").split("\n").slice(1).join("\n").trim(); } catch {}
      ready = { version: remote, dir, notes };
      log("INFO", `새 버전 ${remote} 준비됨 (파일 ${files}개)`);
      onReady(ready, manual);
      return { ready };
    })().finally(() => { checking = null; });
    return checking;
  }

  // 컴퓨터에 설치된 node 찾기 (엔진 파일을 바꾸려면 브라우저 자신(electron)이 아닌 node로 적용해야 함)
  function systemNode() {
    const r = spawnSync(process.platform === "win32" ? "where" : "which", ["node"], { encoding: "utf8", windowsHide: true });
    const p = (r.stdout || "").split(/\r?\n/).find((l) => l.trim());
    return p ? p.trim() : null;
  }

  // 브라우저가 꺼진 뒤 적용하는 도우미를 띄운다
  function applyOnExit(relaunch) {
    if (!ready || devCheckout) return false;
    const node = systemNode();
    const script = path.join(ready.dir, "scripts", "apply-update.js");
    const logFile = path.join(userDataDir, "logs", "update.log");
    const args = [script, ready.dir, appDir, String(process.pid), logFile, relaunch ? "relaunch" : ""];
    const env = { ...process.env };
    let cmd = node;
    if (!cmd) { cmd = process.execPath; env.ELECTRON_RUN_AS_NODE = "1"; } // node가 없으면 브라우저 엔진으로 (부품 재설치는 못 함)
    spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: true, env, cwd: path.dirname(appDir) }).unref();
    log("INFO", `업데이트 적용 도우미 실행 (${ready.version}, node: ${node || "없음"})`);
    ready.applying = true;
    return true;
  }

  return { check, applyOnExit, getReady: () => ready, devCheckout };
}

module.exports = { createUpdater, newer, unzip };
