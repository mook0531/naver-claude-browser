// 저장된 작업(스킬): 자주 하는 브라우저 작업의 순서를 이름을 붙여 저장해 두고, 다음에 이름만 부르면 Claude가 그대로 따라 한다.
// 이 PC의 사용자 데이터 폴더 skills.json에만 저장한다. 비밀번호·개인정보는 저장하지 않는다.
const fs = require("fs");
const path = require("path");

const SECRETISH = /(비밀번호|password|passwd|secret|시크릿|api[ _-]?key|토큰|token)\s*[:=]\s*\S+/i;

function createSkillStore(filePath) {
  const load = () => { try { const d = JSON.parse(fs.readFileSync(filePath, "utf8")); return Array.isArray(d) ? d : []; } catch { return []; } };
  const save = (list) => { fs.mkdirSync(path.dirname(filePath), { recursive: true }); fs.writeFileSync(filePath, JSON.stringify(list, null, 2)); };
  const norm = (n) => String(n || "").trim().toLowerCase().replace(/\s+/g, " ");
  const find = (list, name) => {
    const k = norm(name);
    return list.find((s) => norm(s.name) === k) || list.find((s) => norm(s.name).includes(k) || k.includes(norm(s.name)));
  };
  return {
    list: () => load(),
    get: (name) => find(load(), name) || null,
    save(name, description, steps) {
      name = String(name || "").trim();
      steps = String(steps || "").trim();
      if (!name) throw new Error("작업 이름이 필요합니다.");
      if (!steps) throw new Error("작업 순서(steps)가 필요합니다.");
      if (name.length > 60) throw new Error("작업 이름은 60자 이하로 해 주세요.");
      if (steps.length > 8000) throw new Error("작업 순서가 너무 깁니다(8000자 이하).");
      if (SECRETISH.test(steps) || SECRETISH.test(description || "")) throw new Error("비밀번호·키 같은 비밀 정보는 저장된 작업에 넣을 수 없습니다. 그 부분을 빼고 다시 저장하세요.");
      const list = load(), now = new Date().toISOString();
      const old = list.find((s) => norm(s.name) === norm(name));
      if (old) Object.assign(old, { description: String(description || old.description || ""), steps, updated: now });
      else list.push({ name, description: String(description || ""), steps, created: now, updated: now, runs: 0 });
      save(list);
      return { updated: !!old };
    },
    markRun(name) { const list = load(), s = find(list, name); if (s) { s.runs = (s.runs || 0) + 1; s.lastRun = new Date().toISOString(); save(list); } },
    remove(name) { const list = load(), s = find(list, name); if (!s) return false; save(list.filter((x) => x !== s)); return true; },
  };
}

module.exports = { createSkillStore };
