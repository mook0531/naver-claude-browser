let data = { open: [], closed: [] }, items = [], sel = 0;
const multiWin = () => new Set(data.open.map((t) => t.win)).size > 1;
function render() {
  const q = $("q").value.trim().toLowerCase();
  const m = (x) => !q || (x.title + " " + x.url).toLowerCase().includes(q);
  const open = data.open.filter(m), closed = data.closed.filter(m);
  const list = $("list"); list.textContent = ""; items = [];
  const add = (x, kind) => {
    const it = el("div", "it");
    const img = x.favicon ? Object.assign(document.createElement("img"), { src: x.favicon }) : favicon(x.url);
    const tx = el("div", "tx"); tx.append(el("div", "t", (x.audible ? "🔊 " : "") + x.title), el("div", "u", x.url));
    it.append(img, tx);
    if (kind === "open" && multiWin()) it.append(el("span", "tag", x.here ? "이 창" : `창 ${x.win}`));
    if (kind === "open") { const c = el("button", "x c", "✕"); c.title = "탭 닫기"; c.onclick = async (ev) => { ev.stopPropagation(); await api.call("tsClose", x.id); load(); }; it.append(c); }
    it.onclick = () => go(items.indexOf(entry));
    const entry = { el: it, kind, x }; items.push(entry); list.append(it);
  };
  if (open.length) { list.append(el("div", "sec", `열린 탭 ${open.length}개`)); open.forEach((x) => add(x, "open")); }
  if (closed.length) { list.append(el("div", "sec", "최근에 닫은 탭")); closed.forEach((x) => add(x, "closed")); }
  if (!items.length) list.append(el("div", "empty", "찾는 탭이 없습니다."));
  sel = Math.min(sel, Math.max(0, items.length - 1)); mark();
}
function mark() { items.forEach((it, i) => it.el.classList.toggle("sel", i === sel)); const s = items[sel]; if (s) s.el.scrollIntoView({ block: "nearest" }); }
function go(i) { const it = items[i]; if (!it) return; if (it.kind === "open") api.call("tsGo", it.x.id); else api.call("tsReopen", it.x.i); }
async function load() { await loadFavs(); data = await api.call("tsList"); render(); }
$("q").oninput = () => { sel = 0; render(); };
$("q").onkeydown = (e) => {
  if (e.key === "ArrowDown") { sel = Math.min(items.length - 1, sel + 1); mark(); e.preventDefault(); }
  else if (e.key === "ArrowUp") { sel = Math.max(0, sel - 1); mark(); e.preventDefault(); }
  else if (e.key === "Enter") go(sel);
};
$("close").onclick = () => window.close();
load(); $("q").focus();
