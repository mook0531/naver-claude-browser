let all = [], who = "";
const two = (n) => String(n).padStart(2, "0");
function render() {
  const q = $("q").value.trim().toLowerCase();
  const names = [...new Set(all.map((x) => x.who))];
  const f = $("filters"); f.textContent = "";
  for (const n of ["", ...names]) { const b = el("button", "chip" + (who === n ? " on" : ""), n || "전체"); b.onclick = () => { who = n; render(); }; f.append(b); }
  const items = all.filter((x) => (!who || x.who === who) && (!q || (x.say + " " + x.title + " " + x.url).toLowerCase().includes(q))).slice(-500).reverse();
  const list = $("list"); list.textContent = "";
  if (!items.length) { list.append(el("div", "empty", all.length ? "찾는 기록이 없습니다." : "아직 AI가 이 브라우저에서 한 일이 없습니다.")); return; }
  let day = "", card = null;
  for (const x of items) {
    const d = new Date(x.t), dk = d.toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "short" });
    if (dk !== day) { day = dk; list.append(el("div", "day", dk)); card = el("div", "card"); list.append(card); }
    const row = el("div", "row");
    const body = el("div"); body.style.flex = "1"; body.style.minWidth = "0";
    body.append(el("div", "t", x.say), el("div", "sub", x.title ? `${x.title} · ${x.url}` : x.url));
    row.append(el("div", "tm", `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`), el("span", "who", x.who), body);
    row.title = "눌러서 그 탭(또는 페이지)으로 가기";
    row.onclick = () => api.call("aiLogGo", x.tabId, x.url);
    card.append(row);
  }
}
(async () => { all = await api.call("aiLogList"); render(); })();
api.on("ailog", (x) => { all.push(x); render(); });
$("q").oninput = render;
$("clear").onclick = async () => { if (await api.call("aiLogClear")) { all = []; render(); } };
