// 확장 프로그램 관리: 설치된 확장 보기·삭제, 크롬에 설치된 확장을 웹 스토어에서 추가
$("store").onclick = () => api.call("extStore");
async function render() {
  const [mine, chrome] = await Promise.all([api.call("extList"), api.call("extChrome")]);
  const list = $("list"); list.textContent = "";
  const card = el("div", "card");
  card.append(el("h2", "", `설치된 확장 프로그램 (${mine.length})`),
    el("div", "row sub", "크롬 웹 스토어에서 'Chrome에 추가'를 누르면 설치됩니다. 확장은 Claude가 작업하는 탭에서도 동작하니 믿을 수 있는 것만 설치하세요. 크롬과 달리 일부 기능은 동작하지 않을 수 있습니다."));
  if (!mine.length) card.append(el("div", "empty", "설치된 확장 프로그램이 없습니다."));
  for (const x of mine) {
    const row = el("div", "row");
    const img = el("img"); img.src = x.icon || ""; img.onerror = () => img.replaceWith(el("span", "ico", "🧩"));
    const main = el("div", "main"); main.append(el("span", "t", x.name), el("span", "host", `v${x.version}  ${x.description || ""}`));
    const del = el("button", "icon-btn", "🗑"); del.title = "삭제";
    del.onclick = async () => { if (await api.call("extRemove", x.id, x.name)) render(); };
    row.append(img, main, del);
    card.append(row);
    if (x.perms.length) card.append(el("div", "perm", "권한: " + x.perms.join(" · ")));
  }
  list.append(card);
  const notMine = chrome.filter((c) => !c.installed);
  if (chrome.length) {
    const c2 = el("div", "card");
    c2.append(el("h2", "", `크롬에 설치된 확장 프로그램 (${chrome.length})`),
      el("div", "row sub", "'웹 스토어에서 추가'를 누르면 그 확장의 크롬 웹 스토어 페이지가 열립니다. 거기서 'Chrome에 추가'를 누르면 이 브라우저에 설치됩니다(구글이 확인한 원본을 새로 받음)."));
    for (const x of chrome) {
      const row = el("div", "row");
      const main = el("div", "main"); main.append(el("span", "t", x.name), el("span", "host", "v" + x.version));
      if (x.installed) row.append(el("span", "ico", "🧩"), main, el("span", "tag", "설치됨"));
      else { const b = el("button", "btn", "웹 스토어에서 추가"); b.style.flex = "none"; b.onclick = () => api.call("extStore", x.id); row.append(el("span", "ico", "🧩"), main, b); }
      c2.append(row);
    }
    if (!notMine.length) c2.append(el("div", "row sub", "크롬의 확장을 모두 설치했습니다."));
    list.append(c2);
  }
}
render();
window.addEventListener("focus", render);
