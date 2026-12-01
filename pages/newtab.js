const looksUrl = (v) => /^https?:\/\//i.test(v) || /^(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?(\/.*)?$/i.test(v);
$("f").onsubmit = (e) => {
  e.preventDefault();
  const v = $("q").value.trim(); if (!v) return;
  location.href = looksUrl(v) ? (/^https?:/i.test(v) ? v : "https://" + v) : "https://search.naver.com/search.naver?query=" + encodeURIComponent(v);
};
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
