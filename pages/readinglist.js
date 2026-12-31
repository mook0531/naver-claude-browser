let all = [];
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 60 ? `${Math.max(1, m)}분 전` : m < 1440 ? `${Math.round(m / 60)}시간 전` : `${Math.round(m / 1440)}일 전`; };
function render() {
  const q = $("q").value.trim().toLowerCase();
  const items = all.filter((x) => !q || (x.title + " " + x.url).toLowerCase().includes(q));
  const list = $("list"); list.textContent = "";
  if (!all.length) { list.append(el("div", "empty", "읽기 목록이 비어 있습니다. ⋮ → 읽기 목록 → '이 페이지를 읽기 목록에 추가', 또는 링크를 오른쪽 클릭해서 추가하세요.")); return; }
  for (const [label, rows] of [["안 읽은 글", items.filter((x) => !x.read)], ["읽은 글", items.filter((x) => x.read)]]) {
    if (!rows.length) continue;
    list.append(el("div", "sec", `${label} (${rows.length})`));
    const card = el("div", "card"); list.append(card);
    for (const x of rows) {
      const row = el("div", "row" + (x.read ? " read" : ""));
      const body = el("div"); body.style.flex = "1"; body.style.minWidth = "0";
      body.append(el("div", "t", x.title || x.url), el("div", "sub", hostOf(x.url)));
      const act = el("div", "act");
      const b1 = el("button", "", x.read ? "안 읽음으로" : "읽음으로"); b1.onclick = (e) => { e.stopPropagation(); api.call("readingSet", x.url, !x.read); };
      const b2 = el("button", "", "삭제"); b2.onclick = (e) => { e.stopPropagation(); api.call("readingRemove", x.url); };
      act.append(b1, b2);
      row.append(favicon(x.url), body, el("div", "when", ago(x.added)), act);
      row.title = x.url;
      row.onclick = () => api.call("readingOpen", x.url);
      card.append(row);
    }
  }
}
(async () => { await loadFavs(); all = await api.call("readingList"); render(); })();
api.on("reading", (l) => { all = l; render(); });
$("q").oninput = render;
