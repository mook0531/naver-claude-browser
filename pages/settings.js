const KINDS = [["notifications", "🔔 알림"], ["geolocation", "📍 위치"], ["media", "🎥 카메라·마이크"]];
let cache = [];
function render() {
  const q = $("q").value.trim().toLowerCase();
  const list = $("list"); list.textContent = "";
  const items = cache.filter((p) => !q || p.host.toLowerCase().includes(q));
  if (!items.length) { list.append(el("div", "empty", q ? "찾는 사이트가 없습니다." : "아직 권한을 정한 사이트가 없습니다. 사이트가 알림 등을 요청하면 여기에 표시됩니다.")); return; }
  const card = el("div", "card"); list.append(card);
  for (const p of items) {
    const row = el("div", "row");
    const body = el("div"); body.style.flex = "1"; body.style.minWidth = "0";
    body.append(el("div", "t", p.host), el("div", "sub", p.origin));
    const perms = el("div"); perms.style.display = "flex"; perms.style.flexWrap = "wrap"; perms.style.marginTop = "6px";
    for (const [k, name] of KINDS) {
      const w = el("label", "perm", name + " ");
      const s = el("select");
      for (const [v, t] of [["ask", "묻기(기본)"], ["allow", "허용"], ["block", "차단"]]) { const o = el("option", "", t); o.value = v; s.append(o); }
      s.value = p[k] || "ask";
      s.onchange = async () => { cache = await api.call("permSet", p.origin, k, s.value); render(); };
      w.append(s); perms.append(w);
    }
    body.append(perms);
    const del = el("button", "icon-btn", "✕"); del.title = "이 사이트 권한 모두 초기화"; del.onclick = async () => { cache = await api.call("permRemove", p.origin); render(); };
    row.append(favicon(p.origin), body, del);
    card.append(row);
  }
}
(async () => {
  await loadFavs();
  const nd = await api.call("notifyDefault");
  document.querySelectorAll("input[name=nd]").forEach((r) => { r.checked = r.value === nd; r.onchange = () => api.call("notifyDefault", r.value); });
  cache = await api.call("perms"); render();
})();
api.on("perms", (items) => { cache = items; render(); });
$("q").oninput = render;
$("test").onclick = () => { new Notification("네이버 + Claude 브라우저", { body: "알림이 이렇게 표시됩니다 🔔" }); };
