const looksUrl = (v) => /^https?:\/\//i.test(v) || /^(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?(\/.*)?$/i.test(v);
$("f").onsubmit = (e) => {
  e.preventDefault();
  const v = $("q").value.trim(); if (!v) return;
  if (looksUrl(v)) location.href = /^https?:/i.test(v) ? v : "https://" + v;
  else api.call("searchUrl", v).then((u) => { location.href = u; });
};
api.call("searchUrl", "").then((u) => { const n = { "search.naver.com": "네이버", "www.google.com": "구글", "search.daum.net": "다음", "www.bing.com": "빙" }[new URL(u).host]; if (n) $("q").placeholder = `${n}에서 검색하거나 주소 입력`; }).catch(() => {});
async function render() {
  await loadFavs();
  const sites = await api.call("topSites");
  const box = $("tiles"); box.textContent = "";
  for (const s of sites) {
    const a = el("a", "tile"); a.href = s.url; a.title = s.title + "\n" + s.url;
    const ic = el("div", "ic"); ic.append(favicon(s.url));
    const x = el("button", "icon-btn x", "✕"); x.title = "삭제";
    x.onclick = async (e) => { e.preventDefault(); await api.call("hideTopSite", s.url); render(); };
    a.append(ic, el("div", "n", s.title || hostOf(s.url)), x);
    box.append(a);
  }
}
render();
