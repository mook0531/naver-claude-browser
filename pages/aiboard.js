const ago = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? `${s}초 전` : s < 3600 ? `${Math.floor(s / 60)}분 전` : `${Math.floor(s / 3600)}시간 전`; };
const dur = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? `${s}초` : `${Math.floor(s / 60)}분 ${s % 60}초`; };
const btn = (label, cls, fn) => { const b = el("button", "btn" + (cls ? " " + cls : ""), label); b.onclick = fn; return b; };
let last = "";
async function render() {
  const list = await api.call("aiBoard");
  const key = JSON.stringify(list.map((x) => [x.sid, x.paused, x.doing, x.steps, x.title, Math.floor((Date.now() - x.lastUsed) / 10000)]));
  if (key === last) return; last = key;
  const g = $("grid"); g.textContent = "";
  if (!list.length) { g.append(el("div", "empty", "지금 이 브라우저에서 일하는 AI가 없습니다. Claude·ChatGPT·Antigravity 앱에서 브라우저 작업을 맡기면 여기에 나타납니다.")); return; }
  for (const x of list) {
    const busy = !!x.doing && !x.paused, idle = !busy && !x.paused;
    const c = el("div", "space"); c.style.setProperty("--c", x.color || "#1a73e8");
    const h = el("h2"); h.append(el("span", "", "🤖 " + x.name), el("span", "st" + (x.paused ? " paused" : idle ? " idle" : ""), x.paused ? "멈춤" : busy ? "작업 중" : "대기"));
    c.append(h, el("div", "pg", x.title), el("div", "meta", `${x.url.slice(0, 80)}${x.win > 1 ? ` · 창 ${x.win}` : ""}`),
      el("div", "doing", x.paused ? "✋ 멈춘 상태입니다. 직접 조작하셔도 됩니다." : x.doing ? "▶ " + x.doing : `마지막 동작 ${ago(x.lastUsed)}`),
      el("div", "meta", `${x.steps}단계 · 시작한 지 ${dur(x.started)}`));
    if (x.recent.length) { const ul = el("ul", "recent"); for (const r of x.recent) ul.append(el("li", "", r)); c.append(ul); }
    const b = el("div", "btns");
    b.append(btn("탭 보기", "", () => api.call("aiBoardAct", x.tabId, "go")));
    if (x.paused) b.append(btn("▶ 다시 맡기기", "primary", async () => { await api.call("aiBoardAct", x.tabId, "resume"); last = ""; render(); }));
    else b.append(btn("⏸ 멈춤", "", async () => { await api.call("aiBoardAct", x.tabId, "pause"); last = ""; render(); }), btn("✋ 내가 이어받기", "", () => api.call("aiBoardAct", x.tabId, "takeover")));
    b.append(btn("작업 저장하기", "", () => { location.href = "ailog.html?save=" + encodeURIComponent(x.sid); }));
    c.append(b); g.append(c);
  }
}
render(); setInterval(render, 1000);
