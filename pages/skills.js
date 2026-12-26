// 저장된 작업(스킬) 목록: 보기·지우기. 저장은 Claude 대화에서 "이 작업 저장해 줘"라고 하면 된다.
async function render() {
  const items = (await api.call("skillsList")) || [];
  const q = $("q").value.trim().toLowerCase();
  const list = $("list"); list.textContent = "";
  const card = el("div", "card");
  card.append(el("h2", "", "Claude가 기억하는 작업"),
    el("div", "row sub", "Claude 대화에서 작업을 한 뒤 \"이 작업 저장해 줘\"라고 하면 여기에 저장됩니다. 다음에는 \"(작업 이름) 해 줘\"라고만 하면 Claude가 같은 순서로 합니다. 이 PC에만 저장됩니다."));
  const shown = items.filter((s) => !q || (s.name + " " + s.description + " " + s.steps).toLowerCase().includes(q));
  if (!shown.length) card.append(el("div", "empty", items.length ? "검색 결과가 없습니다." : "저장된 작업이 없습니다."));
  for (const s of shown) {
    const box = el("div");
    const row = el("div", "row");
    const main = el("div", "main");
    main.append(el("span", "t", "▶ " + s.name), el("span", "host", s.description || ""));
    const when = el("span", "time", `${s.runs || 0}회 실행`); when.style.width = "auto";
    const del = el("button", "icon-btn", "🗑"); del.title = "지우기";
    del.onclick = async (ev) => { ev.stopPropagation(); if (await api.call("skillsRemove", s.name)) render(); };
    row.append(main, when, del);
    row.onclick = () => box.classList.toggle("open");
    box.append(row, el("div", "steps", s.steps));
    card.append(box);
  }
  list.append(card);
}
$("q").oninput = render;
render();
