let st = null, snip = null, openName = null, sig = "";
const fmt = (ms) => new Date(ms).toLocaleString("ko-KR");
async function refresh() {
  st = await api.call("plStatus");
  $("dot").className = "dot" + (st.on ? " on" : "");
  $("st").textContent = st.on ? (st.listening ? "켜짐 · 연결 주소 " + st.endpoint : "켜짐 · 통로를 여는 중이거나 열지 못했습니다 (오류 보고서 확인)") : "꺼짐";
  $("st2").textContent = st.on ? `지금 연결된 프로그램 ${st.clients}개` + (st.rec ? " · ⏺ 녹화 중" : "") : (st.want ? "다시 시작하면 켜집니다." : "켜면 브라우저가 다시 시작됩니다.");
  $("toggle").textContent = st.on ? "끄기 (다시 시작)" : "켜기 (다시 시작)";
  const ns = JSON.stringify([st.on, st.running, openName, st.scripts.map((s) => s.name + s.mtime)]);
  if (ns !== sig) { sig = ns; renderList(); }
}
function renderList() {
  const list = $("list"); list.textContent = "";
  if (!st.scripts.length) { list.append(el("div", "empty", "아직 저장된 스크립트가 없습니다. 녹화하거나 예제를 저장해 보세요.")); return; }
  const card = el("div", "card"); list.append(card);
  for (const s of st.scripts) {
    const row = el("div", "row");
    const body = el("div"); body.style.flex = "1"; body.style.minWidth = "0";
    body.append(el("div", "t", s.name), el("div", "sub", fmt(s.mtime) + " · " + Math.ceil(s.size / 1024) + "KB"));
    const view = el("button", "btn", openName === s.name ? "닫기" : "보기");
    view.onclick = () => { openName = openName === s.name ? null : s.name; sig = ""; refresh(); };
    const run = el("button", "btn", st.running ? "실행 중…" : "▶ 실행"); run.disabled = !st.on || st.running;
    if (!st.on) run.title = "먼저 위에서 Playwright를 켜세요";
    run.onclick = async () => { $("log").hidden = false; $("log").textContent = ""; const err = await api.call("plRun", s.name); if (err) addLog(err); refresh(); };
    const del = el("button", "icon-btn", "✕"); del.title = "삭제"; del.onclick = async () => { if (await api.call("plRemove", s.name)) refresh(); };
    row.append(body, view, run, del); card.append(row);
    if (openName === s.name) {
      const box = el("div", "pad"); const pre = el("pre"); box.append(pre);
      api.call("plRead", s.name).then((t) => { pre.textContent = t; });
      const cp = el("button", "btn", "코드 복사"); cp.onclick = () => api.call("plCopy", pre.textContent).then(() => { cp.textContent = "복사됨 ✓"; });
      const b = el("div", "btns"); b.append(cp); if (st.running) { const stop = el("button", "btn", "■ 실행 멈춤"); stop.onclick = () => api.call("plStop"); b.append(stop); }
      box.append(b); card.append(box);
    }
  }
}
function addLog(line) { const l = $("log"); l.hidden = false; l.textContent += line + "\n"; l.scrollTop = l.scrollHeight; }
api.on("pllog", (m) => { addLog(m.line); if (m.done) refresh(); });
$("toggle").onclick = async () => { await api.call("plToggle", !st.on); refresh(); };
$("cClaude").onclick = async () => { $("cMsg").textContent = await api.call("plConnect", "claude"); };
$("cCodex").onclick = async () => { $("cMsg").textContent = await api.call("plConnect", "codex"); };
$("openDir").onclick = () => api.call("plOpenDir");
document.querySelectorAll("[data-copy]").forEach((b) => { b.onclick = async () => { await api.call("plCopy", $(b.dataset.copy).textContent); const t = b.textContent; b.textContent = "복사됨 ✓"; setTimeout(() => (b.textContent = t), 1500); }; });
$("saveEx").onclick = async () => { await api.call("plSaveExample"); refresh(); };
(async () => {
  snip = await api.call("plSnippets");
  $("ep").textContent = snip.endpoint; $("mcpJson").textContent = snip.mcpJson; $("claudeCode").textContent = snip.claudeCode; $("example").textContent = snip.example;
  refresh(); setInterval(refresh, 3000);
})();
