const size = (n) => n >= 1 << 30 ? (n / (1 << 30)).toFixed(1) + " GB" : n >= 1 << 20 ? (n / (1 << 20)).toFixed(1) + " MB" : n >= 1024 ? Math.round(n / 1024) + " KB" : (n || 0) + " B";
const STATE = { progressing: "다운로드 중", completed: "", cancelled: "취소됨", interrupted: "실패", paused: "일시 중지됨" };
function render(items) {
  const q = $("q").value.trim().toLowerCase();
  const list = $("list"); list.textContent = "";
  items = items.filter((d) => !q || (d.filename + " " + d.url).toLowerCase().includes(q));
  if (!items.length) { list.append(el("div", "empty", "다운로드한 파일이 여기에 표시됩니다.")); return; }
  const card = el("div", "card"); list.append(card);
  for (const d of items) {
    const row = el("div", "row");
    const body = el("div"); body.style.flex = "1"; body.style.minWidth = "0";
    const name = el(d.state === "completed" && d.exists ? "a" : "span", "t", d.filename);
    if (d.state === "completed" && d.exists) { name.href = "#"; name.onclick = (e) => { e.preventDefault(); api.call("dlOpen", d.id); }; name.style.color = "var(--blue)"; }
    else if (d.state !== "progressing") name.style.textDecoration = "line-through";
    body.append(name, el("div", "sub", hostOf(d.url) + " · " + (d.state === "progressing" ? `${size(d.received)} / ${size(d.total)}` : d.state === "completed" ? (d.exists ? size(d.total || d.received) : "삭제됨") : STATE[d.state] || d.state)));
    if (d.state === "progressing") { const bar = el("div", "bar"), f = el("div"); f.style.width = (d.total ? Math.round(d.received / d.total * 100) : 30) + "%"; bar.append(f); body.append(bar); }
    const links = el("div", "links");
    const btn = (label, fn) => { const b = el("button", "", label); b.onclick = fn; links.append(b); };
    if (d.state === "completed" && d.exists) btn("폴더에서 보기", () => api.call("dlShow", d.id));
    if (d.state === "progressing") { btn(d.paused ? "다시 시작" : "일시 중지", () => api.call(d.paused ? "dlResume" : "dlPause", d.id)); btn("취소", () => api.call("dlCancel", d.id)); }
    if (d.state === "interrupted" || d.state === "cancelled") btn("다시 시도", () => api.call("dlRetry", d.id));
    body.append(links);
    const del = el("button", "icon-btn", "✕"); del.title = "목록에서 삭제"; del.onclick = () => api.call("dlRemove", d.id);
    row.append(el("span", "ico", "📄"), body, del);
    card.append(row);
  }
}
let cache = [];
const refresh = async () => { cache = await api.call("downloads"); render(cache); };
api.on("downloads", (items) => { cache = items; render(cache); });
$("q").oninput = () => render(cache);
$("clear").onclick = () => api.call("dlClear");
$("folder").onclick = () => api.call("dlFolder");
refresh();
