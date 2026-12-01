const dayName = (t) => {
  const d = new Date(t), today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((today - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  const s = d.toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "long" });
  return diff === 0 ? "오늘 - " + s : diff === 1 ? "어제 - " + s : s;
};
async function render() {
  await loadFavs();
  const items = await api.call("history", $("q").value.trim());
  const list = $("list"); list.textContent = "";
  if (!items.length) { list.append(el("div", "empty", $("q").value ? "검색 결과가 없습니다." : "방문 기록이 없습니다.")); return; }
  let card = null, day = "";
  for (const h of items) {
    const dn = dayName(h.last);
    if (dn !== day) { day = dn; card = el("div", "card"); card.append(el("h2", "", dn)); list.append(card); }
    const row = el("div", "row");
    const a = el("a", "main"); a.href = h.url; a.title = h.url;
    a.append(el("span", "t", h.title || h.url), el("span", "host", hostOf(h.url)));
    const del = el("button", "icon-btn", "✕"); del.title = "기록에서 삭제";
    del.onclick = async () => { await api.call("historyDelete", h.url); row.remove(); };
    row.append(el("span", "time", new Date(h.last).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })), favicon(h.url), a, del);
    card.append(row);
  }
}
let t; $("q").oninput = () => { clearTimeout(t); t = setTimeout(render, 150); };
$("clear").onclick = async () => { if (await api.call("historyClear")) render(); };
render();
