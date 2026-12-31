// 화면 로직: 브라우저 조작 + 페이지 추출 + Claude 대화
const $ = (id) => document.getElementById(id);
const MAX_CHARS = 200000; // 한 번에 보낼 페이지 텍스트 상한
const HOME = "https://www.naver.com";
const params = new URLSearchParams(location.search);
const WIN_NO = params.get("win") || "1";
const INCOG = params.get("incog") === "1"; // 시크릿 창
if (INCOG) {
  document.documentElement.classList.add("incognito");
  window.addEventListener("DOMContentLoaded", () => {
    const b = document.createElement("span"); b.id = "incog-badge"; b.textContent = "🕶 시크릿";
    b.title = "시크릿 창: 방문 기록·쿠키·로그인이 이 PC에 남지 않고, 시크릿 창을 모두 닫으면 지워집니다.\nAI와 확장 프로그램은 이 창의 탭을 보거나 조작할 수 없습니다.\n다운로드한 파일과 북마크는 남습니다.";
    const tb = document.getElementById("tabbar"); tb.insertBefore(b, tb.firstChild);
  });
}
// 화면 테마: 어둡게면 창 테두리도 어둡게 (시크릿 창과 같은 색)
const setDark = (d) => document.documentElement.classList.toggle("dark", !!d);
window.api.themeGet().then(setDark).catch(() => {}); window.api.onTheme(setDark);
let BASE_TITLE = (INCOG ? "🕶 시크릿 · " : "") + "NR브라우저" + (WIN_NO !== "1" ? ` · 창 ${WIN_NO}` : "");
document.title = BASE_TITLE;
// 창 제목에 버전 표시 (어떤 버전이 깔렸는지 바로 보이게)
window.api.version().then((v) => { BASE_TITLE = (INCOG ? "🕶 시크릿 · " : "") + `NR브라우저 v${v}` + (WIN_NO !== "1" ? ` · 창 ${WIN_NO}` : ""); if (!document.title.startsWith("🤖")) document.title = BASE_TITLE; });

// ---------- 탭 ----------
// 페이지는 main 프로세스가 탭마다 WebContentsView로 띄운다. 여기서는 탭 막대를 그리고, 페이지 자리의 위치를 알려준다.
let state = { tabs: [], activeId: null };
const activeTab = () => state.tabs.find((t) => t.id === state.activeId) || {};
const tabsApi = window.api.tabs;

const CLOSE_SVG = '<svg viewBox="0 0 10 10"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7"/></svg>';
const NEWTAB_URL = "browser://newtab";
const isNewTab = (u) => !u || u === "about:blank" || u.startsWith(NEWTAB_URL);
let dragging = null; // 탭을 끌고 있는 중이면 다시 그리지 않는다

function tabIcon(t) {
  if (t.loading) { const s = document.createElement("span"); s.className = "spin"; return s; }
  const img = document.createElement("img");
  img.className = "fav";
  let origin = ""; try { origin = new URL(t.url).origin; } catch {}
  img.src = t.favicon || favMap[origin] || GLOBE;
  img.onerror = () => { img.onerror = null; img.src = GLOBE; };
  return img;
}

function renderTabs() {
  if (dragging) return;
  const bar = $("tabbar");
  bar.querySelectorAll(".tab, .tab-group").forEach((e) => e.remove());
  const groups = state.groups || {};
  const shownCount = state.tabs.filter((t) => !t.pinned && !(t.group && groups[t.group] && groups[t.group].collapsed)).length;
  const pinnedCount = state.tabs.filter((t) => t.pinned).length;
  const narrow = shownCount > 0 && (bar.clientWidth - 260 - pinnedCount * 42) / shownCount < 80;
  let prevGroup = null;
  for (const t of state.tabs) {
    const g = t.group && groups[t.group];
    if (g && t.group !== prevGroup) { // 그룹 이름표 (누르면 접기/펼치기, 오른쪽 클릭은 그룹 메뉴)
      const chip = document.createElement("div");
      chip.className = "tab-group" + (g.collapsed ? " collapsed" : "");
      chip.style.setProperty("--gc", g.color);
      const n = state.tabs.filter((x) => x.group === t.group).length;
      chip.textContent = g.name || (g.collapsed ? String(n) : "");
      if (!g.name) chip.classList.add("noname");
      chip.title = `${g.name || "이름 없는 그룹"} · 탭 ${n}개\n누르면 ${g.collapsed ? "펼치기" : "접기"} · 오른쪽 클릭: 이름·색깔·닫기`;
      chip.onclick = () => tabsApi.groupToggle(t.group);
      chip.oncontextmenu = (e) => { e.preventDefault(); tabsApi.groupMenu(t.group); };
      chip.ondblclick = (e) => e.stopPropagation();
      bar.insertBefore(chip, $("new-tab"));
    }
    prevGroup = t.group || null;
    const el = document.createElement("div");
    el.className = "tab" + (t.id === state.activeId ? " active" : "") + (narrow ? " narrow" : "")
      + (t.pinned ? " pinned" : "") + (g ? " grouped" : "") + (g && g.collapsed ? " collapsed" : "") + (t.sleeping ? " sleeping" : "");
    if (g) el.style.setProperty("--gc", g.color);
    el.dataset.id = t.id;
    el.title = (t.title || t.url || "") + (t.url && !isNewTab(t.url) ? "\n" + t.url : "") + (t.sleeping ? "\n💤 메모리 절약을 위해 쉬는 중 · 누르면 다시 불러옵니다" : "") + (t.pinned ? "\n📌 고정된 탭" : "");
    el.append(tabIcon(t));
    const title = document.createElement("span");
    title.className = "title";
    title.textContent = t.title || (isNewTab(t.url) ? "새 탭" : t.url);
    el.append(title);
    if (t.audible || t.muted) {
      const a = document.createElement("button");
      a.className = "audio"; a.textContent = t.muted ? "🔇" : "🔊"; a.title = t.muted ? "탭 소리 켜기" : "탭 음소거";
      a.onpointerdown = (e) => e.stopPropagation();
      a.onclick = (e) => { e.stopPropagation(); tabsApi.mute(t.id); };
      el.append(a);
    }
    if (t.claude) { // Claude 작업 공간: 색 띠 + 이름표 (작업 중이면 깜빡임, 멈추면 회색)
      el.classList.add("claude");
      if (t.working && !t.claude.paused) el.classList.add("working");
      if (t.claude.paused) el.classList.add("paused");
      el.style.setProperty("--claude-color", t.claude.color);
      const badge = document.createElement("span");
      badge.className = "claude-badge";
      badge.textContent = narrow ? "🤖" : "🤖 " + t.claude.name.replace("Claude ", "").replace("ChatGPT ", "GPT ");
      el.title = `${t.claude.name}의 작업 탭${t.claude.paused ? " (멈춤)" : t.working ? " · " + t.working : ""}\n` + el.title;
      el.append(badge);
    }
    const close = document.createElement("button");
    close.className = "close"; close.title = "탭 닫기 (Ctrl+W)"; close.innerHTML = CLOSE_SVG;
    close.onpointerdown = (e) => e.stopPropagation();
    close.onclick = (e) => { e.stopPropagation(); tabsApi.close(t.id); };
    el.append(close);
    el.onauxclick = (e) => { if (e.button === 1) tabsApi.close(t.id); }; // 가운데 클릭으로 닫기
    el.oncontextmenu = (e) => { e.preventDefault(); tabsApi.menu(t.id); };
    el.ondblclick = (e) => e.stopPropagation();
    makeTabDraggable(el, t);
    bar.insertBefore(el, $("new-tab"));
  }
  const a = activeTab();
  // 탭이 바뀌면 주소창도 그 탭 주소로 (입력 중이던 글자는 버림, 크롬과 같음)
  if (!urlDirty || lastShownTab !== state.activeId) { $("url").value = isNewTab(a.url) ? "" : a.url; urlDirty = false; }
  lastShownTab = state.activeId;
  const u = a.url || "";
  $("site-icon").className = /^https:/i.test(u) ? "secure" : /^http:/i.test(u) ? "insecure" : "search";
  $("site-icon").title = (/^https:/i.test(u) ? "보안 연결" : /^http:/i.test(u) ? "주의 요함: 안전하지 않은 연결" : "") + (/^https?:/i.test(u) ? "\n누르면 사이트 정보 · 알림·위치·카메라 권한" : "");
  $("back").disabled = !a.canGoBack;
  $("forward").disabled = !a.canGoForward;
  $("reload").classList.toggle("loading", !!a.loading);
  $("reload").title = a.loading ? "이 페이지 로드 중지" : "새로고침 (F5)";
  $("zoom-badge").hidden = !a.zoom || a.zoom === 100;
  $("zoom-badge").textContent = "🔍 " + (a.zoom || 100) + "%";
  if (lastActive !== state.activeId) { lastActive = state.activeId; if (!$("findbar").hidden) closeFind(); }
  updateStar();
  renderClaudeBar();
}
let lastActive = null;

// ---------- Claude 작업 막대: 멈춤 / 내가 이어받기 / 다시 맡기기 ----------
// 지금 보는 탭이 Claude 작업 탭이면, Claude가 일하는 동안과 끝난 뒤 1분 동안, 그리고 멈춘 동안 보인다
let claudeBarTimer = null;
function renderClaudeBar() {
  clearTimeout(claudeBarTimer);
  const t = activeTab(), c = t && t.claude, bar = $("claude-bar");
  const recent = c && Date.now() - c.lastUsed < 60000;
  if (!c || (!c.paused && !t.working && !recent)) { bar.hidden = true; return; }
  bar.hidden = false;
  bar.style.setProperty("--claude-color", c.color);
  bar.classList.toggle("paused", !!c.paused);
  bar.classList.toggle("working", !!t.working && !c.paused);
  $("claude-text").textContent = c.paused
    ? `✋ ${c.name} 작업을 멈췄습니다. 직접 조작하셔도 됩니다.`
    : `🤖 ${c.name}의 작업 탭 · ${t.working || "다음 동작 준비 중"}`;
  $("claude-pause").hidden = $("claude-takeover").hidden = !!c.paused;
  $("claude-resume").hidden = !c.paused;
  if (!c.paused && !t.working) claudeBarTimer = setTimeout(renderClaudeBar, Math.max(1000, 60000 - (Date.now() - c.lastUsed)));
}
$("claude-pause").onclick = () => window.api.claudePause(state.activeId, false);
$("claude-takeover").onclick = () => window.api.claudePause(state.activeId, true);
$("claude-resume").onclick = () => window.api.claudeResume(state.activeId);
let lastShownTab = null, urlDirty = false; // urlDirty: 사용자가 주소창에 입력 중

// 탭 끌기: 좌우로 끌면 순서 바꾸기, 아래·위로 끌어내면 새 창 (크롬과 같음)
function makeTabDraggable(el, t) {
  el.onpointerdown = (e) => {
    if (e.button !== 0) return;
    tabsApi.activate(t.id); // 크롬처럼 누르는 순간 탭이 바뀜
    const sx = e.clientX, sy = e.clientY;
    let started = false, detach = false, target = -1;
    const bar = $("tabbar");
    const move = (ev) => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!started) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        started = true; dragging = t.id; el.setPointerCapture(e.pointerId); el.classList.add("dragging"); overlayOn();
      }
      const tabs = [...bar.querySelectorAll(".tab")];
      const me = tabs.indexOf(el);
      const br = bar.getBoundingClientRect();
      detach = ev.clientY > br.bottom + 40 || ev.clientY < br.top - 40 || ev.clientX < -20 || ev.clientX > window.innerWidth + 20;
      el.classList.toggle("detaching", detach && state.tabs.length > 1);
      el.style.transform = `translate(${dx}px, ${detach ? dy : 0}px)`;
      // 놓일 자리 계산: 다른 탭의 가운데를 넘으면 그 자리로
      const w = el.getBoundingClientRect().width;
      target = me;
      tabs.forEach((o, i) => {
        if (o === el) return;
        const r = o.getBoundingClientRect(), mid = r.left + r.width / 2 - (o.style.transform ? parseFloat(o.style.transform.slice(11)) || 0 : 0);
        let shift = 0;
        if (!detach && i > me && ev.clientX > mid) { shift = -w; target = Math.max(target, i); }
        if (!detach && i < me && ev.clientX < mid) { shift = w; target = Math.min(target, i); }
        o.classList.add("shift");
        o.style.transform = shift ? `translateX(${shift}px)` : "";
      });
    };
    const up = (ev) => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      if (!started) return;
      dragging = null;
      overlayOff();
      bar.querySelectorAll(".tab").forEach((o) => { o.style.transform = ""; o.classList.remove("shift", "dragging", "detaching"); });
      if (detach && ev.type === "pointerup") tabsApi.detach(t.id, ev.screenX, ev.screenY);
      else if (target >= 0 && target !== state.tabs.findIndex((x) => x.id === t.id)) tabsApi.move(t.id, target);
      else renderTabs();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
}
tabsApi.onState((s) => { state = s; renderTabs(); });
tabsApi.onAskGroupName(async (gid) => {
  const g = (state.groups || {})[gid];
  const name = await askName("탭 그룹 이름", g ? g.name : "");
  if (name !== null) tabsApi.groupRename(gid, name);
});
tabsApi.getState().then((s) => { state = s; renderTabs(); });
window.api.onFocusAddress(() => { $("url").focus(); $("url").select(); });

// 페이지 자리(#views)의 위치·크기를 main에 알려 페이지를 거기에 맞춘다 (대화창 접기, 창 크기 변경 등)
let boundsRaf = 0;
function reportBounds() {
  cancelAnimationFrame(boundsRaf);
  boundsRaf = requestAnimationFrame(() => {
    const r = $("views").getBoundingClientRect();
    tabsApi.setBounds({ x: r.left, y: r.top, width: r.width, height: r.height });
  });
}
new ResizeObserver(reportBounds).observe($("views"));
new ResizeObserver(reportBounds).observe(document.body);
window.addEventListener("resize", reportBounds);
reportBounds();

const newTabFromUser = () => tabsApi.create(NEWTAB_URL, { activate: true, focus: "address" }); // 바로 주소를 칠 수 있게
$("new-tab").onclick = newTabFromUser;
$("new-window").onclick = () => window.api.newWindow();

// Claude 작업 확인 창 켜기/끄기 (모든 창에 같이 적용)
function showConfirm(on) { $("confirm-toggle").textContent = "확인 창: " + (on ? "켬" : "끔"); $("confirm-toggle").classList.toggle("on", on); }
window.api.getConfirm().then(showConfirm);
window.api.onConfirmChanged(showConfirm);
$("confirm-toggle").onclick = async () => showConfirm(await window.api.setConfirm(!$("confirm-toggle").classList.contains("on")));
window.api.onTabsShortcut((key) => {
  if (key === "bookmark") toggleBookmark();
  else if (key === "bookmarkbar") setBookmarkBar(document.body.classList.contains("bm-hidden"));
  else if (key === "panel") togglePanel();
});
// Ctrl+T / Ctrl+N / Ctrl+W / Ctrl+Tab / F5 는 앱 메뉴 단축키로 main에서 처리

// ---------- 브라우저 ----------
$("back").onclick = () => window.api.nav("back");
$("forward").onclick = () => window.api.nav("forward");
$("reload").onclick = () => window.api.nav(activeTab().loading ? "stop" : "reload");
$("zoom-badge").onclick = () => window.api.zoom(0);
$("menu-btn").onclick = () => { const r = $("menu-btn").getBoundingClientRect(); window.api.appMenu(r.right - 240, r.bottom + 4); };
$("tabbar").ondblclick = (e) => { if (e.target === $("tabbar") || e.target.classList.contains("spacer")) newTabFromUser(); }; // 빈 곳 더블클릭 = 새 탭

// ---------- 페이지에서 찾기 (Ctrl+F) ----------
let findText = "";
function openFind() {
  $("findbar").hidden = false;
  const a = activeTab();
  const q = $("find-q");
  q.focus(); q.select();
  if (q.value) window.api.find(q.value, { findNext: false });
}
function closeFind() {
  $("findbar").hidden = true;
  $("find-count").textContent = "";
  findText = "";
  window.api.stopFind();
}
function findGo(forward) {
  const v = $("find-q").value;
  if (!v) { window.api.stopFind(); $("find-count").textContent = ""; $("find-q").parentNode.classList.remove("none"); return; }
  window.api.find(v, { forward, findNext: v === findText });
  findText = v;
}
window.api.onFind(() => { if ($("findbar").hidden) openFind(); else findGo(true); });
window.api.onFindResult((r) => {
  $("find-count").textContent = `${r.total ? r.active : 0}/${r.total}`;
  $("find-q").parentNode.classList.toggle("none", r.total === 0);
});
$("find-q").addEventListener("input", (e) => { if (!e.isComposing) { findText = ""; findGo(true); } });
$("find-q").addEventListener("compositionend", () => { findText = ""; findGo(true); });
$("find-q").addEventListener("keydown", (e) => {
  if (e.key === "Escape") { e.preventDefault(); closeFind(); window.api.nav("focus"); }
  else if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); findGo(!e.shiftKey); }
});
$("find-next").onclick = () => findGo(true);
$("find-prev").onclick = () => findGo(false);
$("find-close").onclick = () => closeFind();

// ---------- 다운로드 버튼 (다운로드가 있으면 도구 막대에 보임) ----------
window.api.onDownloads((d) => {
  const b = $("downloads-btn");
  if (d.any) b.hidden = false;
  b.classList.toggle("active", d.active > 0);
  b.style.setProperty("--p", d.percent);
  b.title = d.active ? `다운로드 중 ${d.active}개 (${d.percent}%)` : "다운로드 (Ctrl+J)";
});
window.api.onDownloadDone((d) => {
  const b = $("downloads-btn");
  b.hidden = false; b.classList.add("done");
  setTimeout(() => b.classList.remove("done"), 4000);
  showNotice("⬇ 다운로드 완료: " + d.filename + "  (Ctrl+J로 목록 보기)");
});
$("downloads-btn").onclick = () => window.api.command("downloads");
window.api.onHtmlFull((on) => document.body.classList.toggle("html-full", on));
$("home").onclick = () => window.api.nav("home");
// 한글 입력 중(조합 중)에 Enter를 누르면 마지막 글자가 아직 확정되지 않았으므로, 확정된 뒤에 처리한다
function onEnterAfterIme(el, handler, needCtrl = false) {
  let pending = false, timer = null, last = 0;
  const fire = () => { clearTimeout(timer); timer = null; pending = false; if (Date.now() - last < 150) return; last = Date.now(); handler(); };
  el.addEventListener("keydown", (e) => {
    const isEnter = e.key === "Enter" || e.code === "Enter" || e.code === "NumpadEnter";
    if (!isEnter) return;
    if (needCtrl && !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    if (e.isComposing || e.keyCode === 229) { pending = true; return; } // 조합 중: 확정(compositionend)을 기다림
    fire(); // 일반 Enter, 또는 Windows에서 확정 직후 한 번 더 오는 Enter (한 번만 실행)
  });
  el.addEventListener("compositionend", () => {
    if (!pending) return;
    clearTimeout(timer);
    timer = setTimeout(fire, 30); // 확정된 글자가 값에 들어간 뒤 실행 (그 사이 Enter가 또 오면 그쪽에서 한 번만)
  });
}

// ---------- 크롬처럼: 주소창 바로 답 (계산기 · 평↔㎡ 변환) ----------
function calc(src) { // eval 없이 사칙연산·괄호·%·거듭제곱만 계산
  const s = src.replace(/[×xX]/g, "*").replace(/÷/g, "/").replace(/,/g, "").replace(/\s+/g, "");
  if (!/^[\d.+\-*/()%^]+$/.test(s) || !/\d/.test(s) || !/[+\-*/%^]/.test(s.replace(/^-/, ""))) return null;
  let i = 0;
  const num = () => { const m = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(s.slice(i)); if (!m) throw 0; i += m[0].length; return parseFloat(m[0]); };
  const atom = () => { if (s[i] === "-") { i++; return -atom(); } if (s[i] === "+") { i++; return atom(); } if (s[i] === "(") { i++; const v = expr(); if (s[i++] !== ")") throw 0; return v; } let v = num(); if (s[i] === "%") { i++; v /= 100; } return v; };
  const pow = () => { const b = atom(); if (s[i] === "^") { i++; return Math.pow(b, pow()); } return b; };
  const term = () => { let v = pow(); while (s[i] === "*" || s[i] === "/") { const o = s[i++], r = pow(); v = o === "*" ? v * r : v / r; } return v; };
  const expr = () => { let v = term(); while (s[i] === "+" || s[i] === "-") { const o = s[i++], r = term(); v = o === "+" ? v + r : v - r; } return v; };
  try { const v = expr(); return i === s.length && isFinite(v) ? v : null; } catch { return null; }
}
const fmtNum = (v) => (Math.round(v * 1e6) / 1e6).toLocaleString("ko-KR", { maximumFractionDigits: 6 });
function quickAnswer(q) {
  const t = q.trim();
  let m = /^([\d.,]+)\s*평$/.exec(t);
  if (m) { const v = parseFloat(m[1].replace(/,/g, "")) * 3.305785; return { label: `${t} = ${fmtNum(Math.round(v * 100) / 100)}㎡`, copy: String(Math.round(v * 100) / 100) }; }
  m = /^([\d.,]+)\s*(㎡|m2|m²|제곱미터|평방미터)$/i.exec(t);
  if (m) { const v = parseFloat(m[1].replace(/,/g, "")) / 3.305785; return { label: `${t} = ${fmtNum(Math.round(v * 100) / 100)}평`, copy: String(Math.round(v * 100) / 100) }; }
  if (/^\d+([-./]\d+){2,3}$/.test(t) || /^0\d*-\d+$/.test(t)) return null; // 전화번호·날짜(010-1234-5678, 2026.12.31)는 계산하지 않음
  const v = calc(t.replace(/=$/, ""));
  if (v !== null) return { label: `${t.replace(/=$/, "")} = ${fmtNum(v)}`, copy: String(Math.round(v * 1e6) / 1e6) };
  return null;
}

function goFromAddressBar() {
  urlDirty = false;
  const pickCopy = sgOpen && sgSel >= 0 && sgItems[sgSel] && sgItems[sgSel].copy;
  if (pickCopy) { closeSuggest(); navigator.clipboard.writeText(pickCopy).catch(() => {}); showNotice(`📋 ${pickCopy} 복사했습니다`); return; }
  const pickTab = sgOpen && sgSel >= 0 && sgItems[sgSel] && sgItems[sgSel].tabId;
  const pick = suggestPick();  // 추천 목록에서 고른 항목이 있으면 그것
  closeSuggest();
  if (pickTab) { window.api.switchToTab(pickTab); $("url").value = activeTab().url || ""; $("url").blur(); return; } // 크롬처럼 열린 탭으로 전환
  if (pick) { window.api.nav("load", pick); return; }
  const v = $("url").value.trim();
  if (!v) return;
  // 주소처럼 보이면 열고(포트·localhost 포함), 아니면 네이버 검색
  if (/^browser:\/\//i.test(v)) { window.api.nav("load", v); return; }
  const looksLikeUrl = /^https?:\/\//i.test(v) || /^(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?(\/.*)?$/i.test(v);
  if (looksLikeUrl) window.api.nav("load", /^https?:/i.test(v) ? v : "https://" + v);
  else window.api.nav("search", v); // 설정한 기본 검색 엔진(네이버·구글·다음·빙)으로 검색
}
onEnterAfterIme($("url"), goFromAddressBar);
$("url").addEventListener("input", () => { urlDirty = true; });
$("url").addEventListener("blur", () => { setTimeout(() => { if (document.activeElement !== $("url")) { urlDirty = false; renderTabs(); } }, 150); });

// ---------- 주소창 자동완성 (북마크 + 방문 기록) ----------
let sgItems = [], sgSel = -1, sgOpen = false, sgReq = 0, composing = false;
const urlBox = $("url");
const bareUrl = (u) => String(u).replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
const looksUrl = (v) => /^https?:\/\//i.test(v) || /^(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?(\/.*)?$/i.test(v);

async function openSuggest() {
  if (sgOpen) return;
  sgOpen = true;
  const shot = await window.api.overlay(true); // 페이지를 그림으로 바꿔 목록이 가려지지 않게
  if (!sgOpen) { window.api.overlay(false); return; }
  $("views").style.backgroundImage = shot ? `url("${shot}")` : "";
  $("suggest").hidden = false;
}
function closeSuggest() {
  if (!sgOpen) return;
  sgOpen = false; sgItems = []; sgSel = -1;
  $("suggest").hidden = true;
  window.api.overlay(false).then(() => { $("views").style.backgroundImage = ""; });
}
function suggestPick() {
  if (!sgOpen || sgSel < 0 || !sgItems[sgSel]) return null;
  return sgItems[sgSel].url || null; // url 없는 항목(검색/열기)은 주소창 값으로 처리
}
function renderSuggest(typed) {
  const box = $("suggest");
  box.innerHTML = "";
  sgItems.forEach((it, i) => {
    const el = document.createElement("div");
    el.className = "sg" + (i === sgSel ? " sel" : "");
    const ic = document.createElement("span"); ic.className = "ic"; ic.textContent = it.icon;
    const t = document.createElement("span"); t.className = "t"; t.textContent = it.label;
    el.append(ic, t);
    if (it.url) { const u = document.createElement("span"); u.className = "u"; u.textContent = bareUrl(it.url); el.append(u); }
    el.onmousedown = (e) => { e.preventDefault(); sgSel = i; goFromAddressBar(); }; // blur보다 먼저
    box.appendChild(el);
  });
}
let engineName = "네이버";
async function updateSuggest(inlineOk) {
  window.api.searchEngine().then((n) => { engineName = n || "네이버"; }).catch(() => {});
  const typed = urlBox.value.slice(0, urlBox.selectionStart).trim();
  if (!typed) { closeSuggest(); return; }
  const req = ++sgReq;
  const found = await window.api.suggest(typed);
  if (req !== sgReq || document.activeElement !== urlBox) return; // 더 최근 입력이 있으면 버림
  const qa = !looksUrl(typed) && quickAnswer(typed);
  sgItems = [
    ...(qa ? [{ icon: "🧮", label: qa.label + "  · 누르면 복사", copy: qa.copy }] : []),
    looksUrl(typed) ? { icon: "↗", label: `${typed} 열기` } : { icon: "🔍", label: `${engineName}에서 "${typed}" 검색` },
    ...found.map((f) => f.type === "tab" ? { icon: "⇥", label: `${f.title || bareUrl(f.url)}  · 탭으로 전환`, url: f.url, tabId: f.tabId }
      : { icon: f.type === "bookmark" ? "★" : "🕘", label: f.title, url: f.url }),
  ];
  sgSel = qa ? 0 : -1; // 계산 결과가 있으면 Enter로 바로 복사
  // 크롬처럼 주소 앞부분이 맞으면 나머지를 미리 채움 (지우는 중이거나 한글 조합 중에는 하지 않음)
  const top = found.find((f) => f.prefix);
  if (inlineOk && top && !composing && urlBox.selectionStart === urlBox.value.length) {
    const full = bareUrl(top.url);
    if (full.toLowerCase().startsWith(typed.toLowerCase()) && full.length > typed.length) {
      urlBox.value = typed + full.slice(typed.length);
      urlBox.setSelectionRange(typed.length, full.length);
      sgSel = sgItems.findIndex((it) => it.url === top.url);
    }
  }
  renderSuggest(typed);
  openSuggest();
}
urlBox.addEventListener("compositionstart", () => { composing = true; });
urlBox.addEventListener("compositionend", () => { composing = false; updateSuggest(false); });
urlBox.addEventListener("input", (e) => {
  const inlineOk = e.inputType === "insertText" && !e.isComposing; // 글자를 더할 때만 미리 채움
  updateSuggest(inlineOk);
});
urlBox.addEventListener("keydown", (e) => {
  if (!sgOpen || e.isComposing) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const n = sgItems.length;
    sgSel = e.key === "ArrowDown" ? (sgSel + 1) % n : (sgSel - 1 + n) % n;
    const it = sgItems[sgSel];
    if (it && it.url) urlBox.value = bareUrl(it.url);
    renderSuggest();
  } else if (e.key === "Escape") {
    e.preventDefault(); closeSuggest();
    const a = activeTab(); urlBox.value = a.url || "";
  }
});
urlBox.addEventListener("blur", () => setTimeout(closeSuggest, 120));
urlBox.addEventListener("focus", () => urlBox.select());
// ---------- 북마크 (크롬처럼: 아이콘, 폴더 펼침 메뉴, » 넘침, 끌어서 옮기기) ----------
// bookmarks = 트리. 맨 위 배열 = 북마크 막대. "기타 북마크"·"모바일 북마크" 폴더는 크롬처럼 오른쪽 끝에.
let bookmarks = [];
let favMap = {};
const bmApi = window.api.bookmarks;
const RIGHT_FOLDERS = ["기타 북마크", "모바일 북마크"];
const normUrl = (u) => String(u || "").replace(/\/$/, "");
const currentUrl = () => activeTab().url || "";
const GLOBE = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5" fill="none" stroke="#5f6368" stroke-width="1.3"/><path d="M1.5 8h13M8 1.5c2 2 2 11 0 13M8 1.5c-2 2-2 11 0 13" fill="none" stroke="#5f6368" stroke-width="1.1"/></svg>');
const FOLDER_SVG = '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 3.5h4.2l1.5 1.5h7.3v7.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z" fill="none" stroke="#5f6368" stroke-width="1.3" stroke-linejoin="round"/></svg>';

function findBookmarkByUrl(list, url) {
  for (const n of list) {
    if (n.type === "url" && normUrl(n.url) === normUrl(url)) return n;
    if (n.type === "folder") { const f = findBookmarkByUrl(n.children, url); if (f) return f; }
  }
  return null;
}
// 항목의 위치: { node, parentId(null=막대), index, list }
function locate(id, list = bookmarks, parentId = null) {
  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    if (n.id === id) return { node: n, parentId, index: i, list };
    if (n.type === "folder") { const r = locate(id, n.children, n.id); if (r) return r; }
  }
  return null;
}
const countUrls = (n) => n.type === "url" ? 1 : n.children.reduce((s, c) => s + countUrls(c), 0);
function updateStar() {
  if (!state.activeId) return;
  const on = !!findBookmarkByUrl(bookmarks, currentUrl());
  const btn = $("bookmark");
  btn.classList.toggle("on", on);
  btn.textContent = on ? "★" : "☆";
  btn.title = on ? "북마크 수정·삭제 (Ctrl+D)" : "이 페이지 북마크 (Ctrl+D)";
}
const below = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.bottom + 2]; };
// 아이콘을 받아오지 못한 사이트는 다시 시도하지 않는다 (인증서가 맞지 않는 사이트 등에서 같은 오류가 반복되지 않게)
const failedIcons = new Set(JSON.parse((() => { try { return localStorage.getItem("failedIcons") || "[]"; } catch { return "[]"; } })()));
function iconFor(node) {
  if (node.type === "folder") { const s = document.createElement("span"); s.innerHTML = FOLDER_SVG; return s.firstChild; }
  const img = document.createElement("img");
  img.className = "ico";
  let origin = "";
  try { origin = new URL(node.url).origin; } catch {}
  // 방문해서 기록된 아이콘이 있으면 그것, 없으면 사이트의 기본 아이콘을 한 번만 시도
  const src = favMap[origin] || (origin && !failedIcons.has(origin) ? origin + "/favicon.ico" : "");
  img.src = src || GLOBE;
  img.onerror = () => {
    img.onerror = null;
    img.src = GLOBE;
    if (origin && !favMap[origin]) {
      failedIcons.add(origin);
      try { localStorage.setItem("failedIcons", JSON.stringify([...failedIcons].slice(-500))); } catch {}
    }
  };
  return img;
}
const modeOf = (e) => (e.ctrlKey || e.metaKey || e.button === 1 ? "background" : e.shiftKey ? "newwindow" : "here");

// ---- 페이지 위에 HTML을 띄울 때: 페이지를 그림으로 바꿔 보여줌 (여러 곳이 함께 써도 되게 횟수로 관리) ----
let overlayCount = 0;
async function overlayOn() {
  if (overlayCount++ > 0) return;
  const shot = await window.api.overlay(true);
  if (overlayCount > 0) $("views").style.backgroundImage = shot ? `url("${shot}")` : "";
}
function overlayOff() {
  if (overlayCount === 0 || --overlayCount > 0) return;
  window.api.overlay(false).then(() => { if (overlayCount === 0) $("views").style.backgroundImage = ""; });
}

// ---- 이름 입력 창 ----
function askName(title, value = "") {
  return new Promise(async (resolve) => {
    closeMenus();
    await overlayOn();
    const box = $("modal"), input = $("modal-input");
    $("modal-title").textContent = title;
    input.value = value;
    box.hidden = false;
    input.focus(); input.select();
    let done = false;
    const finish = (v) => { if (done) return; done = true; box.hidden = true; overlayOff(); resolve(v); };
    onEnterAfterIme(input, () => finish(input.value.trim() || null)); // 한글 이름도 끝 글자까지
    input.onkeydown = (e) => { if (e.key === "Escape") finish(null); };
    $("modal-ok").onclick = () => finish(input.value.trim() || null);
    $("modal-cancel").onclick = () => finish(null);
  });
}
async function handleBmAction(act) {
  if (!act) return;
  if (act.action === "rename") {
    const name = await askName("이름 바꾸기", act.title);
    if (name) await bmApi.rename(act.id, name);
  } else if (act.action === "newfolder") {
    const name = await askName("새 폴더 이름", "새 폴더");
    if (name) await bmApi.newFolder(name, act.parentId || null);
  } else if (act.action === "newfolder-move") {
    const name = await askName("새 폴더 이름 (이 북마크를 넣을 폴더)", "새 폴더");
    if (name) { const fid = await bmApi.newFolder(name, null); await bmApi.move(act.id, fid); }
  } else if (act.action === "hidebar") setBookmarkBar(false);
}
async function contextFor(id, e) {
  e.preventDefault(); e.stopPropagation();
  const act = await bmApi.menu(id);
  closeMenus();
  handleBmAction(act);
}

// ---- 끌어서 옮기기 ----
let dragId = null, hoverOpenTimer = null;
function clearDropMarks() { document.querySelectorAll(".drop-before,.drop-after,.drop-into").forEach((el) => el.classList.remove("drop-before", "drop-after", "drop-into")); }
// el: 대상 요소, node: 대상 항목, vertical: 메뉴 안(위·아래)이면 true, 막대(좌·우)면 false
function makeDraggable(el, node, vertical) {
  el.draggable = true;
  el.addEventListener("dragstart", (e) => { dragId = node.id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", node.type === "url" ? node.url : node.title); el.classList.add("dragging"); });
  el.addEventListener("dragend", () => { dragId = null; el.classList.remove("dragging"); clearDropMarks(); clearTimeout(hoverOpenTimer); });
  el.addEventListener("dragover", (e) => {
    if (!dragId || dragId === node.id) return;
    e.preventDefault(); e.stopPropagation();
    const r = el.getBoundingClientRect();
    const t = vertical ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    const where = node.type === "folder" && t > 0.25 && t < 0.75 ? "into" : t < 0.5 ? "before" : "after";
    if (!el.classList.contains("drop-" + where)) {
      clearDropMarks(); el.classList.add("drop-" + where);
      clearTimeout(hoverOpenTimer);
      // 끌고 가다 폴더 위에 잠깐 있으면 펼침 (크롬처럼)
      if (where === "into") hoverOpenTimer = setTimeout(() => openFolderMenu(node.id, el, vertical ? "side" : "below", vertical ? menuLevelOf(el) + 1 : 0), 600);
    }
  });
  el.addEventListener("dragleave", () => { el.classList.remove("drop-before", "drop-after", "drop-into"); });
  el.addEventListener("drop", async (e) => {
    e.preventDefault(); e.stopPropagation();
    const id = dragId; dragId = null;
    const where = el.classList.contains("drop-into") ? "into" : el.classList.contains("drop-before") ? "before" : "after";
    clearDropMarks(); clearTimeout(hoverOpenTimer);
    if (!id) return;
    try {
      if (where === "into") await bmApi.move(id, node.id, null);
      else { const loc = locate(node.id); await bmApi.move(id, loc.parentId, loc.index + (where === "after" ? 1 : 0)); }
    } catch (err) { /* 폴더를 자기 안으로 옮기는 경우 등은 무시 */ }
  });
}

// ---- 폴더 펼침 메뉴 (HTML, 크롬처럼 아이콘·하위 폴더 옆으로 펼침) ----
const menus = []; // [{ el, key }]
const menuLevelOf = (el) => { const m = el.closest(".bm-menu"); return m ? Number(m.dataset.level) : -1; };
function closeMenus(fromLevel = 0) {
  while (menus.length > fromLevel) { menus.pop().el.remove(); }
  if (fromLevel === 0 && menuOverlay) { menuOverlay = false; overlayOff(); }
}
let menuOverlay = false;
// key: 폴더 id 또는 "overflow"(» 버튼). where: below(막대 아래) | side(옆으로)
async function openFolderMenu(key, anchor, where = "below", level = 0) {
  if (menus[level] && menus[level].key === key) return;
  closeMenus(level);
  if (!menuOverlay) { menuOverlay = true; overlayOn(); }
  const items = key === "overflow" ? overflowItems : (locate(key) || {}).node?.children || [];
  const m = document.createElement("div");
  m.className = "bm-menu";
  m.dataset.level = level;
  for (const n of items) {
    const row = document.createElement("div");
    row.className = "bm-row" + (n.type === "folder" ? " is-folder" : "");
    row.title = n.type === "url" ? `${n.title}\n${n.url}` : n.title;
    const label = document.createElement("span"); label.className = "t"; label.textContent = n.title;
    row.append(iconFor(n), label);
    if (n.type === "folder") {
      const arrow = document.createElement("span"); arrow.className = "arrow"; arrow.textContent = "›"; row.append(arrow);
      let t = null;
      row.addEventListener("mouseenter", () => { t = setTimeout(() => openFolderMenu(n.id, row, "side", level + 1), 180); });
      row.addEventListener("mouseleave", () => clearTimeout(t));
      row.addEventListener("click", () => openFolderMenu(n.id, row, "side", level + 1));
    } else {
      row.addEventListener("mouseenter", () => { if (menus.length > level + 1) closeMenus(level + 1); });
      row.addEventListener("click", (e) => { closeMenus(); bmApi.open(n.url, modeOf(e)); });
      row.addEventListener("auxclick", (e) => { if (e.button === 1) { closeMenus(); bmApi.open(n.url, "background"); } });
    }
    row.addEventListener("contextmenu", (e) => contextFor(n.id, e));
    makeDraggable(row, n, true);
    m.appendChild(row);
  }
  if (!items.length) { const empty = document.createElement("div"); empty.className = "bm-row empty"; empty.textContent = "(비어 있음)"; m.appendChild(empty); }
  // 빈 곳에 놓으면 이 폴더 맨 끝으로
  m.addEventListener("dragover", (e) => { if (dragId && key !== "overflow") e.preventDefault(); });
  m.addEventListener("drop", async (e) => { e.preventDefault(); const id = dragId; dragId = null; clearDropMarks(); if (id && key !== "overflow" && id !== key) { try { await bmApi.move(id, key, null); } catch {} } });
  const total = key === "overflow" ? items.filter((n) => n.type === "url").length : items.reduce((s, c) => s + countUrls(c), 0);
  if (total) {
    const sep = document.createElement("div"); sep.className = "bm-sep"; m.appendChild(sep);
    const all = document.createElement("div"); all.className = "bm-row"; all.textContent = `모두 새 탭으로 열기 (${total}개)`;
    all.addEventListener("click", () => {
      const urls = []; const walk = (l) => l.forEach((x) => (x.type === "url" ? urls.push(x.url) : walk(x.children)));
      walk(key === "overflow" ? items.filter((n) => n.type === "url") : items);
      closeMenus();
      urls.slice(0, 30).forEach((u, i) => bmApi.open(u, i === 0 ? "newtab" : "background"));
    });
    m.appendChild(all);
  }
  document.body.appendChild(m);
  // 위치: 막대 아래 또는 옆. 창 밖으로 나가면 반대쪽으로.
  const a = anchor.getBoundingClientRect(), mw = m.offsetWidth, vw = window.innerWidth, vh = window.innerHeight;
  let left = where === "below" ? a.left : a.right - 4, top = where === "below" ? a.bottom + 2 : a.top - 6;
  if (left + mw > vw - 8) left = where === "below" ? Math.max(8, vw - mw - 8) : Math.max(8, a.left - mw + 4);
  m.style.left = left + "px";
  m.style.top = top + "px";
  m.style.maxHeight = Math.max(120, vh - top - 12) + "px";
  menus[level] = { el: m, key };
}
document.addEventListener("mousedown", (e) => { if (menus.length && !e.target.closest(".bm-menu") && !e.target.closest("#bookmarks")) closeMenus(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && menus.length) closeMenus(); });

// ---- 북마크 막대 ----
let overflowItems = [];
function barButton(n) {
  const btn = document.createElement("button");
  btn.className = "bm" + (n.type === "folder" ? " bm-folder" : "");
  const label = document.createElement("span"); label.className = "t"; label.textContent = n.title;
  btn.append(iconFor(n), label);
  if (n.type === "folder") {
    btn.title = n.title;
    btn.onclick = () => (menus[0] && menus[0].key === n.id ? closeMenus() : openFolderMenu(n.id, btn, "below", 0));
    // 메뉴가 열린 상태에서 다른 폴더로 마우스를 옮기면 그 폴더가 열림 (크롬처럼)
    btn.onmouseenter = () => { if (menus.length && menus[0].key !== n.id && !dragId) openFolderMenu(n.id, btn, "below", 0); };
  } else {
    btn.title = `${n.title}\n${n.url}`;
    btn.onclick = (e) => bmApi.open(n.url, modeOf(e));
    btn.onauxclick = (e) => { if (e.button === 1) bmApi.open(n.url, "background"); };
  }
  btn.oncontextmenu = (e) => contextFor(n.id, e);
  makeDraggable(btn, n, false);
  return btn;
}
function renderBookmarks() {
  const bar = $("bookmarks");
  bar.innerHTML = "";
  const main = document.createElement("div"); main.id = "bm-items";
  const chev = document.createElement("button"); chev.id = "bm-chevron"; chev.className = "bm"; chev.textContent = "»"; chev.title = "다른 북마크"; chev.hidden = true;
  chev.onclick = () => (menus[0] && menus[0].key === "overflow" ? closeMenus() : openFolderMenu("overflow", chev, "below", 0));
  const right = document.createElement("div"); right.id = "bm-right";
  const barItems = bookmarks.filter((n) => !(n.type === "folder" && RIGHT_FOLDERS.includes(n.title)));
  for (const n of barItems) main.appendChild(barButton(n));
  for (const n of bookmarks.filter((n) => n.type === "folder" && RIGHT_FOLDERS.includes(n.title))) right.appendChild(barButton(n));
  if (!bookmarks.length) { const hint = document.createElement("span"); hint.className = "bm-hint"; hint.textContent = "북마크를 추가하려면 ☆(Ctrl+D)을 누르세요"; main.appendChild(hint); }
  bar.append(main, chev, right);
  // 빈 곳에 놓으면 막대 맨 끝으로
  main.addEventListener("dragover", (e) => { if (dragId) e.preventDefault(); });
  main.addEventListener("drop", async (e) => { if (e.target !== main) return; e.preventDefault(); const id = dragId; dragId = null; clearDropMarks(); if (id) { try { await bmApi.move(id, null, null); } catch {} } });
  layoutBar();
}
// 다 들어가지 않는 북마크는 숨기고 » 메뉴로 (크롬처럼)
function layoutBar() {
  const main = $("bm-items"), chev = $("bm-chevron");
  if (!main) return;
  const btns = [...main.querySelectorAll(":scope > .bm")];
  btns.forEach((b) => (b.hidden = false));
  chev.hidden = true;
  overflowItems = [];
  const barItems = bookmarks.filter((n) => !(n.type === "folder" && RIGHT_FOLDERS.includes(n.title)));
  const limit = main.clientWidth;
  let cut = btns.findIndex((b) => b.offsetLeft + b.offsetWidth > limit);
  if (cut === -1) return;
  chev.hidden = false;
  const limit2 = main.clientWidth; // » 가 자리를 차지한 뒤 다시 계산
  cut = btns.findIndex((b) => b.offsetLeft + b.offsetWidth > limit2);
  if (cut === -1) cut = btns.length;
  btns.slice(cut).forEach((b) => (b.hidden = true));
  overflowItems = barItems.slice(cut);
}
new ResizeObserver(() => layoutBar()).observe($("bookmarks"));

// 막대 빈 곳 우클릭: 새 폴더, 크롬에서 가져오기, 막대 숨기기
$("bookmarks").addEventListener("contextmenu", async (e) => {
  if (e.target.closest(".bm")) return;
  e.preventDefault();
  handleBmAction(await bmApi.barMenu());
});
// Ctrl+Shift+B: 북마크 막대 보이기/숨기기 (크롬처럼)
function setBookmarkBar(show) {
  document.body.classList.toggle("bm-hidden", !show);
  try { localStorage.setItem("bookmarkBar", show ? "1" : "0"); } catch {}
}
try { setBookmarkBar(localStorage.getItem("bookmarkBar") !== "0"); } catch { setBookmarkBar(true); }

async function toggleBookmark() {
  const url = currentUrl();
  if (!/^https?:/i.test(url)) return;
  const existing = findBookmarkByUrl(bookmarks, url);
  // 크롬처럼: 없으면 추가하고 폴더 고르기, 이미 있으면 같은 메뉴로 폴더·이름 바꾸기·삭제
  const id = existing ? existing.id : await bmApi.add(activeTab().title || url, url, null);
  handleBmAction(await bmApi.chooseFolder(id, ...below($("bookmark"))));
}
$("bookmark").onclick = toggleBookmark;
bmApi.onChanged((tree) => { bookmarks = tree; closeMenus(); renderBookmarks(); updateStar(); });
bmApi.onFavicons((f) => { favMap = f; renderBookmarks(); });
Promise.all([bmApi.list(), bmApi.favicons()]).then(([tree, f]) => { bookmarks = tree; favMap = f || {}; renderBookmarks(); updateStar(); });


async function getPage() {
  const p = await tabsApi.extract(); // main이 현재 탭에서 글을 뽑아 준다
  const usingSelection = Boolean(p.selection);
  let body = (usingSelection ? p.selection : p.text).replace(/\n{3,}/g, "\n\n").trim();
  const truncated = body.length > MAX_CHARS;
  if (truncated) body = body.slice(0, MAX_CHARS);
  return { ...p, body, usingSelection, truncated };
}

// ---------- 짧은 안내 (예: 네이버 쇼핑을 크롬에서 열었음) ----------
let noticeTimer = null;
function showNotice(text) {
  clearTimeout(noticeTimer);
  $("mcp-activity").textContent = text;
  $("mcp-activity").hidden = false;
  noticeTimer = setTimeout(() => { $("mcp-activity").hidden = true; }, 5000);
}
window.api.onNotice(showNotice);

// ---------- Claude 앱(MCP)이 조작 중일 때 표시 ----------
let mcpTimer = null;
window.api.onMcpActivity((label, who) => {
  clearTimeout(mcpTimer);
  if (label) {
    const shownIsClaude = activeTab() && activeTab().claude && !activeTab().claude.paused && activeTab().working; // 작업 막대가 이미 보여 줌
    $("mcp-activity").textContent = `🤖 ${who || "AI"}가 다른 탭에서 조작 중 · ` + label; $("mcp-activity").hidden = !!shownIsClaude; document.title = "🤖 " + label;
  }
  else mcpTimer = setTimeout(() => { $("mcp-activity").hidden = true; document.title = BASE_TITLE; }, 1500);
});

// ---------- AI 앱이 브라우저로 일할 때: 대화창에 대화하듯 "작업 중" 말풍선 ----------
const talks = new Map(); // sid → { el, list, lines, timer, n }
const AI_ICON = { Claude: ["✳", "#d97757"], ChatGPT: ["G", "#10a37f"], Antigravity: ["A", "#4285f4"] };
// 주소창 옆 큰 버튼: 'AI 작업 중 · 지금 하는 일 · 👁 보기' (AI가 숨은 창에서 일해도 여기서 바로 찾기)
const workers = new Map(); // sid → { who, say, tabId, at, done }
function renderAiWork() {
  const b = $("ai-work"), now = Date.now();
  for (const [k, w] of workers) if (w.done && now - w.at > 60000) workers.delete(k); // 끝나고 1분 지나면 없앰
  const list = [...workers.values()].sort((a, b) => (a.done - b.done) || (b.at - a.at));
  if (!list.length) { b.hidden = true; return; }
  const top = list[0], name = (w) => (w.who.no ? `${w.who.client} ${w.who.no}` : w.who.client);
  const busy = list.filter((w) => !w.done).length;
  b.hidden = false;
  b.className = busy ? "busy" : "done";
  b.style.setProperty("--wc", (AI_ICON[top.who.client] || [, "#03c75a"])[1]);
  b.innerHTML = "";
  const dot = document.createElement("span"); dot.className = "aw-dot"; dot.textContent = busy ? "" : "✓";
  const txt = document.createElement("span"); txt.className = "aw-txt";
  txt.textContent = busy ? `${name(top)} 작업 중${top.say ? " · " + top.say : ""}${busy > 1 ? ` 외 ${busy - 1}` : ""}` : `${name(top)} 작업 끝`;
  const eye = document.createElement("span"); eye.className = "aw-eye"; eye.textContent = "👁 보기";
  b.append(dot, txt, eye);
  b.title = list.map((w) => `${w.done ? "✓" : "●"} ${name(w)}: ${w.done ? "작업 끝" : w.say || "작업 중"}`).join("\n") + "\n\n누르면 AI가 일하는 화면을 엽니다" + (list.length > 1 ? " (여럿이면 골라서)" : "");
  b._list = list;
}
$("ai-work").onclick = (ev) => {
  const list = $("ai-work")._list || [];
  if (list.length <= 1) { if (list[0]) window.api.showAiWork(list[0].tabId); return; }
  // 여럿이면 고르는 메뉴
  const r = $("ai-work").getBoundingClientRect();
  window.api.aiWorkMenu(list.map((w) => ({ tabId: w.tabId, label: `${w.done ? "✓" : "●"} ${w.who.no ? w.who.client + " " + w.who.no : w.who.client} · ${w.done ? "작업 끝" : w.say || "작업 중"}` })), r.left, r.bottom + 4);
};
setInterval(renderAiWork, 15000);
window.api.onAiTalk(({ sid, who, say, tabId }) => {
  if (sid) {
    const w = workers.get(String(sid)) || { who, say: "", tabId, at: 0, done: false };
    w.who = who; if (tabId) w.tabId = tabId;
    if (say) { w.say = say; w.done = false; clearTimeout(w.t); }
    else { clearTimeout(w.t); w.t = setTimeout(() => { w.done = true; w.at = Date.now(); renderAiWork(); }, 6000); }
    w.at = Date.now();
    workers.set(String(sid), w);
    renderAiWork();
  }
  if (!sid) return;
  const key = String(sid);
  let t = talks.get(key);
  if (say) {
    if (!t || t.done) {
      const [ic, color] = AI_ICON[who.client] || ["🤖", "#03c75a"];
      const el = document.createElement("div"); el.className = "msg ai-work"; el.style.setProperty("--wc", who.color || color);
      const head = document.createElement("div"); head.className = "aw-head";
      head.innerHTML = `<i style="background:${color}">${ic}</i><b></b><span class="aw-state">작업 중<span class="dots"><s>.</s><s>.</s><s>.</s></span></span>`;
      head.querySelector("b").textContent = who.no ? `${who.client} ${who.no}` : who.client;
      const list = document.createElement("div"); list.className = "aw-list";
      el.append(head, list);
      const chat = $("chat"), atBottom = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 60;
      chat.appendChild(el); if (atBottom || !t) chat.scrollTop = chat.scrollHeight;
      t = { el, list, n: 0, last: "" }; talks.set(key, t);
    }
    clearTimeout(t.timer);
    t.el.classList.remove("done");
    if (say !== t.last) { // 같은 말 반복은 한 줄로
      const prev = t.list.lastElementChild; if (prev) prev.classList.add("past");
      const line = document.createElement("div"); line.className = "aw-line"; line.textContent = say; t.list.append(line);
      t.last = say; t.n++;
      while (t.list.children.length > 6) t.list.firstElementChild.remove(); // 최근 6줄만
      const chat = $("chat"); if (chat.scrollHeight - chat.scrollTop - chat.clientHeight < 120) chat.scrollTop = chat.scrollHeight;
    }
  } else if (t && !t.done) {
    clearTimeout(t.timer);
    t.timer = setTimeout(() => { // 몇 초 동안 다음 동작이 없으면 끝난 것으로
      t.done = true; t.el.classList.add("done");
      const last = t.list.lastElementChild; if (last) last.classList.add("past");
      t.el.querySelector(".aw-state").textContent = `작업 끝 · ${t.n}단계 · 답은 ${t.el.querySelector("b").textContent.replace(/ \d+$/, "")} 앱에서 확인하세요`;
    }, 6000);
  }
});

// ---------- 앱 안의 Claude 패널 접기/펴기 (창이 좁으면 기본으로 접힘) ----------
function setPanel(show) {
  document.body.classList.toggle("panel-hidden", !show);
  $("toggle-panel").classList.toggle("on", show);
  try { localStorage.setItem("panel", show ? "1" : "0"); } catch {}
}
{
  let saved = null;
  try { saved = localStorage.getItem("panel"); } catch {}
  setPanel(saved === null ? window.innerWidth >= 1100 : saved === "1");
}
const togglePanel = () => setPanel(document.body.classList.contains("panel-hidden"));
$("toggle-panel").onclick = togglePanel;
$("collapse-panel").onclick = () => setPanel(false);

// ---------- 설정 ----------
// 대화할 AI 고르기 (Claude · ChatGPT · Gemini). 고른 AI와 AI별 모델은 다음 실행 때도 기억
let providers = [], provider = "anthropic";
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const pInfo = () => providers.find((p) => p.id === provider) || { id: provider, name: "Claude", keyHint: "API 키" };
const aiName = () => pInfo().name;
const PV_LOOK = { anthropic: ["✳", "#d97757"], openai: ["G", "#10a37f"], gemini: ["✦", "#4285f4"], codex: ["G", "#10a37f"], agy: ["A", "#4285f4"], claude: ["✳", "#d97757"], codexweb: ["G", "#10a37f"] };
async function selectProvider(id, { quiet } = {}) {
  if (current) return; // 답변 받는 중에는 바꾸지 않음
  provider = id; ls.set("provider", id);
  syncAgent();
  // 고른 AI의 색과 이름으로 대화창·대화창 버튼을 바꾼다
  const [mark, color] = PV_LOOK[id] || PV_LOOK.anthropic;
  document.documentElement.style.setProperty("--ai-accent", color);
  $("toggle-panel").textContent = `${mark} ${pInfo().name} 대화창`;
  syncAgent();

  $("key").placeholder = pInfo().keyHint || "API 키";
  $("send").textContent = `${aiName()}에게 보내기`;
  const models = await window.api.aiModels(id);
  const sel = $("model"); sel.textContent = "";
  for (const m of models) { const o = document.createElement("option"); o.value = m.id; o.textContent = m.label; sel.append(o); }
  const saved = ls.get("model:" + id) || (id === "anthropic" ? ls.get("model") : null);
  if (id === "codex" || id === "agy") setStatus(quiet ? "" : `${pInfo().name} 앱(내 계정 로그인)으로 대화합니다. 처음이면 로그인 안내가 나옵니다.`);
  if (saved && models.some((m) => m.id === saved)) sel.value = saved;
  syncPick();
  const has = await window.api.hasKey(id);
  // Claude는 넣어 둔 키로 바로 대화, ChatGPT·Gemini는 그 회사 웹사이트를 대화창에 띄워 내 계정으로
  const isApp = id === "codex" || id === "agy" || id === "claude";
  applyMode(isApp || (id === "anthropic" && has) ? "api" : "web", isApp || has, quiet);
}
// 연결 방식: web = AI 웹사이트에 내 계정으로 로그인해서 (API 키 없음), api = API 키로
function applyMode(mode, has, quiet) {
  const web = mode === "web";
  document.body.classList.toggle("panel-web", web);
  $("web-bar").hidden = !web; $("web-slot").hidden = !web; $("side-help").hidden = true;
  $("chat").hidden = web; $("composer").hidden = web; $("model").hidden = web; $("settings").hidden = web; $("clear").hidden = web;
  $("key-box").hidden = web || has;
  window.api.sideOpen(web ? provider : null);
  reportSide();
  if (!quiet && !web) setStatus(has ? `${aiName()}와 대화합니다.` : `${aiName()}를 쓰려면 API 키를 입력하세요. (키 받기 → 발급 페이지)`);
}
let sideRaf = 0;
function reportSide() {
  cancelAnimationFrame(sideRaf);
  sideRaf = requestAnimationFrame(() => {
    const el = $("web-slot"), r = el.getBoundingClientRect();
    const visible = !el.hidden && !document.body.classList.contains("panel-hidden");
    window.api.sideBounds(visible ? { x: r.left, y: r.top, width: r.width, height: r.height } : { x: 0, y: 0, width: 0, height: 0 });
  });
}
new ResizeObserver(reportSide).observe($("web-slot"));
new ResizeObserver(reportSide).observe(document.body);
new MutationObserver(reportSide).observe(document.body, { attributes: true, attributeFilter: ["class"] });
window.addEventListener("resize", reportSide);
// 구글 로그인은 구글이 이 브라우저에서 막아서, 대화창 안에서는 이메일로 로그인해야 한다
const GOOGLE_HELP = {
  anthropic: "구글 로그인은 이 브라우저에서 막혀 있습니다.\n① 'Google로 계속하기' 대신 아래 칸에 구글 계정과 같은 이메일(…@gmail.com)을 입력하고 '이메일로 계속하기'\n② 메일로 온 인증 코드(숫자)를 입력하세요.\n※ 메일 속 링크를 누르면 크롬에서 로그인되니, 꼭 코드를 입력하세요.",
  openai: "구글 로그인은 이 브라우저에서 막혀 있습니다.\n① 'Google로 계속하기' 대신 구글 계정과 같은 이메일(…@gmail.com)을 입력하고 '계속'\n② 비밀번호 또는 메일로 온 인증 코드를 입력하세요.\n※ 비밀번호를 만든 적이 없어 안 되면, 이미 연결된 ChatGPT 앱이나 '크롬에서 열기'로 쓰세요.",
  gemini: "Gemini는 구글 계정으로만 로그인할 수 있는데, 구글이 이 브라우저에서의 로그인을 막고 있습니다.\n위의 '크롬에서 열기'를 눌러 크롬에서 쓰시거나, Claude·ChatGPT를 고르세요.",
};
window.api.onSideGoogle((p) => {
  const k = p || provider;
  $("side-help-text").textContent = GOOGLE_HELP[k === "codexweb" ? "openai" : k] || GOOGLE_HELP.anthropic;
  $("side-help").hidden = false; reportSide();
});
$("side-help-x").onclick = () => { $("side-help").hidden = true; reportSide(); };
$("web-reload").onclick = () => window.api.sideReload();
$("web-chrome").onclick = () => window.api.sideChrome(provider);
$("web-insert").onclick = async () => {
  try {
    const p = await getPage();
    const text = `다음은 내가 보고 있는 웹페이지${p.usingSelection ? "에서 선택한 부분" : ""}이야.\n제목: ${p.title}\n주소: ${p.url}\n\n${p.body}\n\n`;
    await window.api.sideInsert(text);
    showNotice(`📎 ${p.usingSelection ? "선택한 부분" : "페이지 내용"}을 ${aiName()} 입력칸에 넣었습니다. 질문을 덧붙여 보내세요. (안 들어갔으면 입력칸을 누르고 Ctrl+V)`);
  } catch (e) { showNotice("페이지 내용을 읽지 못했습니다: " + e.message); }
};
$("model").onchange = () => ls.set("model:" + provider, $("model").value);
// 대화창 맨 위: AI와 버전을 고르는 칸 하나 (Claude는 버전별, ChatGPT·Gemini는 웹사이트)
async function buildPick() {
  const pick = $("ai-pick"); pick.textContent = "";
  const hasClaude = await window.api.hasKey("anthropic");
  const claudeModels = hasClaude ? await window.api.aiModels("anthropic") : [];
  const add = (group, items) => { const g = document.createElement("optgroup"); g.label = group; for (const [v, t] of items) { const o = document.createElement("option"); o.value = v; o.textContent = t; g.append(o); } pick.append(g); };
  add("✳ Claude", [...(hasClaude ? claudeModels.map((m) => ["anthropic:" + m.id, "Claude " + m.label]) : [["anthropic:", "Claude (claude.ai)"]]), ["claude:", "Claude 앱 (Claude 계정 · Claude Code)"]]);
  add("G ChatGPT", [["codex:", "ChatGPT 앱 (ChatGPT 계정 · Codex)"], ["codexweb:", "ChatGPT Codex 웹 화면 (chatgpt.com/codex)"]]);
  add("A Antigravity", [["agy:", "Antigravity 앱 (구글 계정)"]]);
  syncPick();
}
function syncPick() {
  const pick = $("ai-pick"), want = provider + ":" + (provider === "anthropic" && !$("model").hidden ? $("model").value : "");
  if ([...pick.options].some((o) => o.value === want)) pick.value = want;
  else { const o = [...pick.options].find((x) => x.value.startsWith(provider + ":")); if (o) pick.value = o.value; }
}
$("ai-pick").onchange = async () => {
  const [p, m] = $("ai-pick").value.split(":");
  if (m) ls.set("model:" + p, m);
  // 다른 AI·버전을 골라도 지난 대화는 그대로 남긴다 (구분선만 넣음)
  await selectProvider(p);
  if (m && [...$("model").options].some((o) => o.value === m)) { $("model").value = m; syncPick(); }
  if ($("chat").children.length) logMsg("switch", `${$("ai-pick").selectedOptions[0].textContent}(으)로 바꿨어요`);
};
$("settings").onclick = () => { $("key-box").hidden = !$("key-box").hidden; };
$("get-key").onclick = () => window.api.aiOpenKeyPage(provider);
$("save-key").onclick = async () => {
  if (!$("key").value.trim()) return;
  await window.api.saveKey($("key").value, provider);
  $("key").value = "";
  $("key-box").hidden = true;
  setStatus(`${aiName()} API 키를 저장했습니다.`);
  selectProvider(provider, { quiet: true }); // 키로 실제 모델 목록 다시 받기
};
window.api.aiProviders().then((list) => { providers = list; const old = { openai: "codex", gemini: "agy" }[ls.get("provider")]; return selectProvider(old || ls.get("provider") || "anthropic", { quiet: true }); }).then(buildPick);

// ---------- 대화 ----------
let history = [];        // AI에게 보내는 대화 기록 (AI를 바꿔도 이어서 보냄)
// 대화 기록 저장: 창을 닫거나 AI를 바꿔도 남는다 (이 PC에만, 최근 200개)
const CHAT_KEY = "chatLog:v1";
let chatLog = [];
function saveChat() {
  try {
    chatLog = chatLog.slice(-200);
    let h = history.slice(-40), json = JSON.stringify({ log: chatLog, history: h });
    while (json.length > 3e6 && h.length > 2) { h = h.slice(2); json = JSON.stringify({ log: chatLog, history: h }); } // 페이지 첨부가 크면 오래된 것부터 뺌
    localStorage.setItem(CHAT_KEY, json);
  } catch {}
}
function logMsg(cls, text, meta, ai) {
  const el = cls === "switch" ? addSwitch(text) : addMsg(cls, text, meta);
  if (ai) el.dataset.ai = ai;
  chatLog.push({ cls, text, meta: meta || "", ai: ai || "", t: Date.now() });
  saveChat();
  return el;
}
function addSwitch(text) {
  const el = document.createElement("div"); el.className = "msg switch"; el.textContent = text;
  $("chat").appendChild(el); $("chat").scrollTop = $("chat").scrollHeight; return el;
}
function restoreChat() {
  try {
    const d = JSON.parse(localStorage.getItem(CHAT_KEY) || "null"); if (!d) return;
    chatLog = d.log || []; history = d.history || [];
    for (const m of chatLog) { const el = m.cls === "switch" ? addSwitch(m.text) : addMsg(m.cls, m.text, m.meta || undefined); if (m.ai) el.dataset.ai = m.ai; }
    if (chatLog.length) $("chat").scrollTop = $("chat").scrollHeight;
  } catch {}
}
function clearChat() {
  if (current) return;
  history = []; chatLog = []; $("chat").innerHTML = ""; saveChat(); setStatus("대화 기록을 지웠습니다.");
}
$("chat").addEventListener("contextmenu", (ev) => {
  if (ev.target.closest("a") || window.getSelection().toString()) return; // 링크·선택 글자는 기본 메뉴
  ev.preventDefault();
  if (chatLog.length && confirm("대화 기록을 모두 지울까요?\n(지우면 AI도 앞의 대화를 잊습니다)")) clearChat();
});
let current = null;      // { requestId, el }

function addMsg(cls, text, meta) {
  const el = document.createElement("div");
  el.className = "msg " + cls;
  if (cls === "assistant") setRich(el, text); else el.textContent = text;
  if (meta) { const m = document.createElement("div"); m.className = "meta"; m.textContent = meta; el.appendChild(m); }
  $("chat").appendChild(el);
  $("chat").scrollTop = $("chat").scrollHeight;
  return el;
}
// 답변 속 링크(https://..., [글자](주소))를 눌러서 이 브라우저 새 탭으로 열기
const LINK_RE = /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]+)\)|<?(https?:\/\/[^\s<>"'\]]+)>?/g;
function setRich(el, text) {
  el._raw = text;
  const frag = document.createDocumentFragment();
  let last = 0, m;
  LINK_RE.lastIndex = 0;
  while ((m = LINK_RE.exec(text))) {
    let url = m[2] || m[3], label = m[1];
    let tail = "";
    if (!m[2]) { // 문장 끝 쉼표·마침표·닫는 괄호는 링크에서 뺀다 (주소 안에 짝이 맞는 괄호는 둔다)
      for (;;) { const c = url.slice(-1); if (!c) break;
        if (/[.,;:!?\]}'"’”。、]/.test(c) || (c === ")" && (url.match(/\(/g) || []).length < (url.match(/\)/g) || []).length)) { tail = c + tail; url = url.slice(0, -1); } else break; } }
    frag.append(text.slice(last, m.index));
    const a = document.createElement("a");
    a.href = url; a.textContent = label || url; a.title = url + "\n누르면 새 탭에서 열기 (Shift: 새 창)"; a.className = "chat-link";
    frag.append(a);
    if (tail) frag.append(tail);
    last = m.index + m[0].length;
  }
  frag.append(text.slice(last));
  const meta = el.querySelector(":scope > .meta");
  el.textContent = ""; el.append(frag); if (meta) el.append(meta);
}
$("chat").addEventListener("click", (ev) => {
  const a = ev.target.closest("a.chat-link"); if (!a) return;
  ev.preventDefault();
  bmApi.open(a.href, ev.shiftKey ? "newwindow" : ev.ctrlKey || ev.metaKey ? "background" : "newtab");
});
$("chat").addEventListener("auxclick", (ev) => { const a = ev.target.closest("a.chat-link"); if (a && ev.button === 1) { ev.preventDefault(); bmApi.open(a.href, "background"); } });
function setStatus(t) { $("status").textContent = t; }
function busy(on) { $("send").disabled = on; $("stop").hidden = !on; }

window.api.onDelta(({ requestId, text }) => {
  if (current && current.requestId === requestId) {
    setRich(current.el, (current.el._raw || "") + text);
    $("chat").scrollTop = $("chat").scrollHeight;
  }
});

async function send(question) {
  question = question.trim();
  if (!question || current) return;

  let content = question;
  let meta = "";
  const agent = !$("agent-wrap").hidden && $("agent").checked;
  if (agent) meta = "🤖 브라우저 일 시키기";
  else if ($("attach").checked) {
    try {
      const p = await getPage();
      content =
        `<page title="${p.title.replace(/"/g, "'")}" url="${p.url}">\n${p.body}\n</page>\n\n` +
        `${p.usingSelection ? "(위 내용은 사용자가 선택한 부분입니다)\n" : ""}질문: ${question}`;
      meta = `📎 ${p.usingSelection ? "선택한 텍스트" : "페이지"} 첨부: ${p.title} (${p.body.length.toLocaleString()}자` +
        `${p.truncated ? `, ${MAX_CHARS.toLocaleString()}자에서 잘림` : ""})`;
    } catch (e) {
      addMsg("error", "페이지 내용을 읽지 못했습니다: " + e.message);
      return;
    }
  }

  logMsg("user", question, meta);
  history.push({ role: "user", content });
  $("question").value = "";

  const requestId = crypto.randomUUID();
  current = { requestId, el: addMsg("assistant", "") };
  busy(true);
  const who = aiName();
  current.el.dataset.ai = who;
  setStatus(agent ? `🤖 ${who}가 브라우저에서 일하는 중... (중단 버튼으로 멈춤)` : `${who}가 생각 중...`);
  if (agent) current.agentSteps = 0;

  const res = await window.api.ask(requestId, history, $("model").value, provider, agent);
  if (res.ok) {
    setRich(current.el, res.text);
    history.push({ role: "assistant", content: res.text });
    chatLog.push({ cls: "assistant", text: res.text, meta: "", ai: who, t: Date.now() }); saveChat();
    setStatus(`완료 (${who} · ${$("model").selectedOptions[0].text.split(" ·")[0]}) · 입력 ${res.usage.input_tokens.toLocaleString()} / 출력 ${res.usage.output_tokens.toLocaleString()} 토큰`);
  } else {
    if (!current.el._raw) current.el.remove();
    const errEl = addMsg("error", res.error);
    if (res.setup) { // 앱 설치·로그인이 필요: 버튼 하나로 안내 창 열기
      const b = document.createElement("button"); b.className = "setup-btn"; b.textContent = `${aiName()} 앱 설치·로그인 하기`;
      b.onclick = () => window.api.appSetup(res.setup);
      const tip = document.createElement("div"); tip.className = "meta"; tip.textContent = "까만 창이 열리고 브라우저에서 내 계정으로 로그인합니다. 끝나면 다시 질문하세요.";
      errEl.append(document.createElement("br"), b, tip);
    }
    history.pop(); // 실패한 질문은 대화 기록에서 제거
    saveChat();
    setStatus("");
  }
  current = null;
  busy(false);
}

$("send").onclick = () => send($("question").value);
// Ego Lite처럼: 페이지에서 고른 글을 오른쪽 클릭 → AI에게 물어보기
window.api.onAskSelection((sel) => {
  setPanel(true);
  if (!$("agent-wrap").hidden) { $("agent").checked = false; syncAgent(); }
  $("attach").checked = true; // 선택한 부분을 같이 보냄
  $("question").value = "선택한 부분을 쉽게 설명해 줘";
  $("question").focus(); $("question").select();
  showNotice(`🤖 '${sel.length > 30 ? sel.slice(0, 30) + "…" : sel}' 부분을 AI에게 보냅니다. 질문을 고치고 Enter`);
});
// Ego Lite처럼: 예약한 저장된 작업을 정한 시각에 '브라우저 일 시키기'로 실행
window.api.onRunTask((t) => {
  if (current) { window.api.taskAck(t.name, "busy"); return; } // 다른 대답 중이면 1분 뒤 다시
  if ($("agent-wrap").hidden) {
    window.api.taskAck(t.name, "noagent");
    addMsg("error", `⏰ 예약 작업 '${t.name}' 시간이 됐지만, 지금 고른 AI는 브라우저를 직접 조작할 수 없습니다. 위쪽에서 'Claude 앱' 또는 'ChatGPT 앱'을 고르면 다음부터 예약 작업이 실행됩니다.`);
    return;
  }
  setPanel(true);
  $("agent").checked = true; syncAgent();
  window.api.taskAck(t.name, "started");
  send(`${t.manual ? "" : "⏰ 예약 작업 · "}저장된 작업 '${t.name}'을(를) 아래 순서대로 해 줘. 결제·충전·비밀번호 입력·글 올리기/지우기가 나오면 멈추고 나에게 넘겨 줘.\n\n${t.steps}`);
});
onEnterAfterIme($("question"), () => send($("question").value), true);
document.querySelectorAll("#quick button[data-q]").forEach((b) => (b.onclick = () => send(b.dataset.q)));
// 브라우저 일 시키기: AI가 도구를 쓸 때마다 상태 줄에 표시 (작업 말풍선은 따로 뜸)
window.api.onTool(({ requestId, name }) => {
  if (!current || current.requestId !== requestId) return;
  current.agentSteps = (current.agentSteps || 0) + 1;
  setStatus(`🤖 ${aiName()}가 브라우저에서 일하는 중 · ${current.agentSteps}단계 (${name})`);
});
function syncAgent() {
  $("agent-wrap").hidden = !(provider === "codex" || provider === "claude");
  const on = !$("agent-wrap").hidden && $("agent").checked;
  document.body.classList.toggle("agent-mode", on);
  $("question").placeholder = on ? `${pInfo().name}에게 시킬 일을 쓰세요 (예: 네이버 부동산에서 청담동 1층 상가 임대 매물 찾아서 표로 정리해 줘)` : `${pInfo().name}에게 질문하세요 (Ctrl+Enter 전송)`;
}
$("agent").onchange = () => { ls.set("agent", $("agent").checked ? "1" : ""); syncAgent(); };
$("agent").checked = ls.get("agent") === "1";
$("stop").onclick = () => { duoStop = true; if (current) window.api.abort(current.requestId); };

// ---------- 🤝 Claude ↔ ChatGPT Codex 서로 대화 ----------
// 입력칸의 주제(와 지금 페이지 내용)를 두고 두 AI가 번갈아 말한다. 한쪽의 답을 다른 쪽에게 넘겨 주는 방식.
let duoStop = false;
const DUO_TURNS = 6; // Claude 3번, Codex 3번
async function duo() {
  if (current) return;
  const topic = $("question").value.trim();
  if (!topic) { setStatus("입력칸에 두 AI가 이야기할 주제를 쓰고 '🤝 Claude↔Codex 대화'를 누르세요."); $("question").focus(); return; }
  if (document.body.classList.contains("panel-web")) await selectProvider("claude", { quiet: true });
  let page = "";
  if ($("attach").checked) { try { const p = await getPage(); page = `\n\n[참고: 사용자가 보고 있는 웹페이지${p.usingSelection ? "에서 선택한 부분" : ""}]\n제목: ${p.title}\n주소: ${p.url}\n${String(p.body).slice(0, 30000)}`; } catch {} }
  const hasKey = await window.api.hasKey("anthropic");
  const A = { id: hasKey ? "anthropic" : "claude", name: "Claude", model: ls.get("model:anthropic") || "" };
  const B = { id: "codex", name: "ChatGPT Codex", model: "default" };
  const said = [];
  $("question").value = "";
  logMsg("switch", `🤝 Claude ↔ ChatGPT Codex 대화 시작 · 주제: ${topic.slice(0, 60)}`);
  logMsg("user", topic, page ? "📎 페이지 내용 첨부" : "");
  duoStop = false;
  for (let i = 0; i < DUO_TURNS && !duoStop; i++) {
    const me = i % 2 ? B : A, other = i % 2 ? A : B, last = i >= DUO_TURNS - 2;
    const prompt = [
      `너는 ${me.name}이다. 지금 ${other.name}와(과) 함께 사용자가 준 주제를 두고 서로 대화하고 있다. 사용자는 둘의 대화를 지켜본다.`,
      "- 상대의 마지막 말에 직접 반응해서 동의·반박·보완하고, 새 관점이나 구체적인 근거를 하나 더해라.",
      "- 한국어로, 6문장 이내로 짧게. 인사말·자기소개·상대 칭찬은 하지 마라.",
      last ? "- 이번이 너의 마지막 차례다. 끝에 '정리:'로 시작해 둘의 결론을 3줄로 정리해라." : "",
      "", `주제: ${topic}${page}`, "",
      said.length ? "지금까지의 대화:\n" + said.map((s) => `[${s.who}] ${s.text}`).join("\n\n") : "(네가 먼저 말한다.)",
      "", `이제 ${me.name}의 차례다. ${me.name}의 말만 써라.`,
    ].filter((x) => x !== "").join("\n");
    const requestId = crypto.randomUUID();
    current = { requestId, el: addMsg("assistant", "") };
    current.el.dataset.ai = me.name; current.el.classList.add("duo");
    busy(true); setStatus(`🤝 ${me.name}가 생각 중... (${i + 1}/${DUO_TURNS})`);
    const res = await window.api.ask(requestId, [{ role: "user", content: prompt }], me.model, me.id);
    if (res.ok) {
      setRich(current.el, res.text);
      said.push({ who: me.name, text: res.text });
      chatLog.push({ cls: "assistant", text: res.text, meta: "", ai: me.name, t: Date.now() }); saveChat();
    } else {
      if (!current.el._raw) current.el.remove();
      const errEl = addMsg("error", `${me.name}: ${res.error}`);
      if (res.setup) { const b = document.createElement("button"); b.className = "setup-btn"; b.textContent = `${me.name} 앱 설치·로그인 하기`; b.onclick = () => window.api.appSetup(res.setup); errEl.append(document.createElement("br"), b); }
      duoStop = true;
    }
    current = null; busy(false);
  }
  setStatus(duoStop ? "🤝 대화를 멈췄습니다." : "🤝 두 AI의 대화가 끝났습니다.");
  logMsg("switch", "🤝 대화 끝");
}
$("duo").onclick = duo;
$("clear").onclick = clearChat;
restoreChat();

// ---------- 자동 업데이트 알림 ----------
function showUpdate(r) {
  if (!r) return;
  $("update-text").textContent = `🔄 새 버전 v${r.version}이 준비됐습니다.` + (r.notes ? " " + r.notes.split("\n")[0].replace(/^- /, "").slice(0, 80) : "");
  $("update-bar").title = r.notes || "";
  $("update-bar").hidden = false;
}
window.api.onUpdateReady(showUpdate);
window.api.updateStatus().then(showUpdate);
$("update-now").onclick = () => { $("update-text").textContent = "업데이트하는 중입니다. 잠시 뒤 다시 켜집니다..."; window.api.updateNow(); };
$("update-later").onclick = () => { $("update-bar").hidden = true; };

// ---------- 연결된 AI 표시 (Claude · ChatGPT · Antigravity) ----------
const CHIP_TO_PANEL = { Claude: "anthropic", ChatGPT: "codex", Antigravity: "agy" };
const AI_LOOK = { Claude: { mark: "✳", color: "#d97757" }, ChatGPT: { mark: "G", color: "#10a37f" }, Antigravity: { mark: "A", color: "#4285f4" } };
function renderAi(list) {
  const box = $("ai-chips"); box.textContent = "";
  for (const a of list || []) {
    if (!a.configured && !a.seen) continue; // 연결 설정도, 사용 기록도 없으면 숨김 (⋮ → AI 연결에서 연결)
    const look = AI_LOOK[a.name] || { mark: a.name[0], color: "#5f6368" };
    const b = document.createElement("button");
    // live = 방금 이 브라우저를 씀, on = 앱이 켜져 있고 연결 설정됨, idle = 앱이 꺼져 있음
    const st = a.working ? "working" : a.paused ? "paused" : a.live ? "live" : a.running && a.configured ? "on" : "idle";
    b.className = "ai-chip " + st;
    b.style.setProperty("--ai", look.color);
    b.innerHTML = `<span class="ai-mark"></span><span class="ai-name"></span><span class="ai-dot"></span>`;
    b.querySelector(".ai-mark").textContent = look.mark;
    // 연결된(쓰는 중인) AI는 이름까지 보이게
    const many = (list || []).filter((x) => x.live || x.working || x.paused).length > 1; // 여러 개면 자리를 덜 차지하게 이름만
    b.querySelector(".ai-name").textContent = st === "idle" || st === "on" ? "" : `${a.name}${st === "working" ? " 작업 중" : st === "paused" ? " 멈춤" : many ? "" : " 연결됨"}`;
    const n = a.sessions.length;
    b.title = `${a.name}: ` + ({ working: "작업 중", paused: "멈춤", live: "연결됨 (이 브라우저 사용 중)", on: "연결됨 (앱 켜짐 · 대기 중)",
      idle: a.running ? "앱은 켜져 있지만 연결 설정이 안 됨" : a.configured ? "연결 안 됨 (앱이 꺼져 있음)" : "연결 안 됨" })[st] + (n ? ` · 작업 탭 ${n}개` : "") + "\n누르면 대화창에서 " + (a.name === "Antigravity" ? "Gemini(구글 AI)와" : a.name + "와") + " 대화 · 오른쪽 클릭: 작업 탭·멈춤·연결 설정";
    // 누르면 그 AI와 대화창에서 대화 (Antigravity는 웹 대화가 없어 같은 구글 AI인 Gemini로), 오른쪽 클릭은 작업 탭·연결 메뉴
    b.onclick = () => { setPanel(true); selectProvider(CHIP_TO_PANEL[a.name] || "anthropic"); };
    b.oncontextmenu = (ev) => { ev.preventDefault(); const r = b.getBoundingClientRect(); window.api.aiMenu(a.name, r.left, r.bottom + 4); };
    box.append(b);
  }
}
window.api.onAiState(renderAi);
window.api.aiState().then(renderAi);

// ---------- 업데이트 확인 버튼 ----------
function renderVer(u) {
  if (!u) return;
  const b = $("ver-btn"), when = u.at ? new Date(u.at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }) : "";
  b.classList.toggle("checking", !!u.checking);
  b.classList.toggle("ready", !!u.ready);
  b.classList.toggle("warn", !u.ready && !!u.error);
  b.title = `현재 버전 v${u.version}\n` + (u.checking ? "업데이트 확인 중..." : u.ready ? `새 버전 v${u.ready} 준비됨 — 누르면 업데이트` :
    u.error ? `마지막 확인 실패 (${when}): 인터넷 연결 확인` : u.at ? `최신 버전입니다 (마지막 확인 ${when})` : "누르면 지금 업데이트 확인");
}
$("ver-btn").onclick = () => window.api.updateCheck();
window.api.onUpdateInfo(renderVer);
window.api.onUpdateReady(() => window.api.updateInfo().then(renderVer));
window.api.updateInfo().then(renderVer);

// 주소창 왼쪽 자물쇠: 사이트 정보·권한 메뉴 (크롬과 같음)
$("site-icon").addEventListener("click", () => { const r = $("site-icon").getBoundingClientRect(); window.api.siteMenu(r.left, r.bottom + 6); });

// 주소창 옆 Playwright 표시: 켜짐 / 연결된 프로그램 수 / 녹화 중(누르면 중지)
function renderPw(s) {
  const b = $("pw-chip"); if (!b || !s) return;
  b.hidden = !s.on && !s.rec;
  b.classList.toggle("rec", !!s.rec); b.classList.toggle("live", !!s.clients);
  b.textContent = s.rec ? "⏹ 녹화 중지" : s.clients ? `🎭 Playwright 연결 ${s.clients}` : "🎭 Playwright";
  b.title = s.rec ? "누르면 녹화를 끝내고 Playwright 코드로 저장합니다" : `Playwright 통로 켜짐: ${s.endpoint}\n누르면 Playwright 자동화 화면`;
}
window.api.pwState().then(renderPw); window.api.onPwState(renderPw);
$("pw-chip").addEventListener("click", () => window.api.pwChip());

$("tab-search").addEventListener("click", () => window.api.tabSearch());
