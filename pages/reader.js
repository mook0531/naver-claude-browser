// 본문은 사이트에서 가져온 것이므로, 스크립트가 돌지 않는 상자(sandbox iframe) 안에만 보여 준다
let d = null, size = Number(localStorage.getItem("readerSize")) || 19, dark = localStorage.getItem("readerDark") === "1";
const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function render() {
  document.body.classList.toggle("dark", dark);
  $("theme").textContent = dark ? "☀ 밝게" : "🌙 어둡게";
  const wrap = $("wrap"); wrap.textContent = "";
  if (!d) { wrap.append(el("div", "none", "읽기 모드 내용이 없습니다. 원래 페이지에서 ⋮ → '읽기 모드'를 다시 눌러 주세요.")); return; }
  const fg = dark ? "#ddd" : "#222", bg = dark ? "#1f1f1f" : "#fbfaf7";
  const f = document.createElement("iframe");
  f.setAttribute("sandbox", "allow-popups allow-popups-to-escape-sandbox");
  f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><base href="${esc(d.url)}" target="_blank"><style>
    body{margin:0;background:${bg};color:${fg};font-family:"Malgun Gothic","Apple SD Gothic Neo",serif;font-size:${size}px;line-height:1.8}
    main{max-width:720px;margin:0 auto;padding:28px 24px 80px} h1{font-size:1.6em;line-height:1.35;margin:0 0 6px}
    .meta{color:#888;font-size:.75em;margin-bottom:24px} img,video{max-width:100%;height:auto} a{color:#1a73e8}
    pre{white-space:pre-wrap} table{border-collapse:collapse;max-width:100%} td,th{border:1px solid #ccc;padding:4px 8px}
  </style></head><body><main><h1>${esc(d.title)}</h1><div class="meta">${esc([d.siteName, d.byline].filter(Boolean).join(" · "))}</div>${d.content}</main></body></html>`;
  wrap.append(f);
  document.title = "읽기 모드 · " + (d.title || "");
  $("orig").href = d.url;
}
$("smaller").onclick = () => { size = Math.max(13, size - 2); localStorage.setItem("readerSize", size); render(); };
$("bigger").onclick = () => { size = Math.min(32, size + 2); localStorage.setItem("readerSize", size); render(); };
$("theme").onclick = () => { dark = !dark; localStorage.setItem("readerDark", dark ? "1" : "0"); render(); };
(async () => { d = await api.call("readerGet"); render(); })();
