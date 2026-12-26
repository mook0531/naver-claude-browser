// 저장된 비밀번호 (크롬 비밀번호 관리자처럼). 운영체제 암호화(safeStorage)로 암호화해 이 PC에만 저장.
// Claude(MCP 도구)에는 절대 넘기지 않는다.
const fs = require("fs");
const path = require("path");

function createPasswordStore(filePath, safeStorage) {
  const available = () => safeStorage.isEncryptionAvailable();
  function load() {
    try { return JSON.parse(fs.readFileSync(filePath(), "utf8")); } catch { return { entries: [], never: [] }; }
  }
  function save(d) {
    fs.mkdirSync(path.dirname(filePath()), { recursive: true });
    fs.writeFileSync(filePath(), JSON.stringify(d), { mode: 0o600 });
  }
  const enc = (s) => safeStorage.encryptString(s).toString("base64");
  const dec = (s) => safeStorage.decryptString(Buffer.from(s, "base64"));
  return {
    available,
    isNever: (origin) => load().never.includes(origin),
    addNever(origin) { const d = load(); if (!d.never.includes(origin)) d.never.push(origin); save(d); },
    removeNever(origin) { const d = load(); d.never = d.never.filter((o) => o !== origin); save(d); },
    // 같은 사이트·아이디가 있으면 { same: true/false }
    check(origin, username, password) {
      const e = load().entries.find((x) => x.origin === origin && x.username === username);
      if (!e) return null;
      try { return { same: dec(e.password) === password }; } catch { return { same: false }; }
    },
    get(origin) {
      if (!available()) return [];
      return load().entries.filter((e) => e.origin === origin)
        .sort((a, b) => (b.used || 0) - (a.used || 0))
        .map((e) => { try { return { username: e.username, password: dec(e.password) }; } catch { return null; } })
        .filter(Boolean);
    },
    set(origin, username, password) {
      if (!available()) throw new Error("이 PC에서는 비밀번호 암호화를 쓸 수 없어 저장하지 않았습니다.");
      const d = load();
      d.entries = d.entries.filter((e) => !(e.origin === origin && e.username === username));
      d.entries.push({ origin, username, password: enc(password), saved: Date.now(), used: Date.now() });
      save(d);
    },
    // 여러 개를 한 번에 저장 (크롬에서 내보낸 CSV 가져오기). 같은 사이트·아이디·비밀번호면 건너뛴다
    importMany(rows) {
      if (!available()) throw new Error("이 PC에서는 비밀번호 암호화를 쓸 수 없어 가져오지 않았습니다.");
      const d = load(); let added = 0, updated = 0, same = 0;
      for (const { origin, username, password } of rows) {
        const e = d.entries.find((x) => x.origin === origin && x.username === username);
        if (e) {
          let old = null; try { old = dec(e.password); } catch {}
          if (old === password) { same++; continue; }
          e.password = enc(password); e.saved = Date.now(); updated++;
        } else { d.entries.push({ origin, username, password: enc(password), saved: Date.now(), used: 0 }); added++; }
      }
      save(d);
      return { added, updated, same };
    },
    // 관리 화면용 목록 (비밀번호 값은 포함하지 않음)
    list() { const d = load(); return { entries: d.entries.map(({ origin, username, saved }) => ({ origin, username, saved })), never: d.never }; },
    remove(origin, username) { const d = load(); d.entries = d.entries.filter((e) => !(e.origin === origin && e.username === username)); save(d); },
    reveal(origin, username) { const e = load().entries.find((x) => x.origin === origin && x.username === username); return e ? dec(e.password) : ""; },
  };
}
module.exports = { createPasswordStore };
