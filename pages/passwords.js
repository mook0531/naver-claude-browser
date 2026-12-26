async function render() {
  await loadFavs();
  const { entries, never, available } = await api.call("pwList");
  const q = $("q").value.trim().toLowerCase();
  const list = $("list"); list.textContent = "";
  if (!available) { const c = el("div", "card"); c.append(el("div", "row", "이 PC에서는 비밀번호 암호화를 쓸 수 없어 비밀번호를 저장하지 않습니다.")); list.append(c); }
  const info = el("div", "card"); info.append(el("h2", "", "저장된 비밀번호"),
    el("div", "row sub", "로그인할 때 저장한 비밀번호입니다. 이 PC에만 암호화해서 저장되며, Claude에게는 전달되지 않습니다. 로그인 칸을 누르면 자동으로 채워집니다."));
  const imp = el("div", "row");
  const impText = el("div", "main"); impText.append(el("span", "sub", "크롬 비밀번호 가져오기: 크롬 주소창에 chrome://password-manager/settings 입력 → '비밀번호 내보내기' → 파일 저장 → 아래 버튼으로 그 파일을 고르세요."));
  const impBtn = el("button", "btn", "크롬에서 가져오기"); impBtn.style.flex = "none";
  impBtn.onclick = async () => { if (await api.call("pwImportCsv")) render(); };
  imp.append(impText, impBtn); info.append(imp);
  const shown = entries.filter((e) => !q || (e.origin + " " + e.username).toLowerCase().includes(q));
  if (!shown.length) info.append(el("div", "empty", "저장된 비밀번호가 없습니다."));
  for (const e of shown) {
    const row = el("div", "row");
    const main = el("div", "main"); main.append(el("span", "t", hostOf(e.origin)), el("span", "host", e.username || "(아이디 없음)"));
    const pw = el("span", "sub", "••••••••"); pw.style.width = "140px";
    const eye = el("button", "icon-btn", "👁"); eye.title = "비밀번호 보기";
    eye.onclick = async () => { if (pw.dataset.shown) { pw.textContent = "••••••••"; delete pw.dataset.shown; return; }
      const v = await api.call("pwReveal", e.origin, e.username); if (v) { pw.textContent = v; pw.dataset.shown = "1"; } };
    const del = el("button", "icon-btn", "🗑"); del.title = "삭제";
    del.onclick = async () => { if (await api.call("pwRemove", e.origin, e.username)) render(); };
    row.append(favicon(e.origin), main, pw, eye, del);
    info.append(row);
  }
  list.append(info);
  if (never.length) {
    const c = el("div", "card"); c.append(el("h2", "", "저장하지 않는 사이트"));
    for (const o of never) { const row = el("div", "row"); const b = el("button", "icon-btn", "✕"); b.title = "목록에서 삭제";
      b.onclick = async () => { await api.call("pwNeverRemove", o); render(); };
      row.append(favicon(o), el("span", "t", hostOf(o)), el("span", "main"), b); c.append(row); }
    list.append(c);
  }
}
$("q").oninput = render;
render();
