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
    const when = el("span", "time", `${s.runs || 0}회 실행` + (s.schedule && s.schedule.on ? ` · ⏰ ${s.schedule.days === "weekdays" ? "평일" : "매일"} ${s.schedule.time}` : "")); when.style.width = "auto";
    const del = el("button", "icon-btn", "🗑"); del.title = "지우기";
    del.onclick = async (ev) => { ev.stopPropagation(); if (await api.call("skillsRemove", s.name)) render(); };
    row.append(main, when, del);
    row.onclick = () => box.classList.toggle("open");
    // 예약: 매일/평일 정한 시각에 AI가 이 작업을 '브라우저 일 시키기'로 실행 (Claude 앱·ChatGPT 앱을 골라 두었을 때)
    const sch = el("div", "sched");
    const time = document.createElement("input"); time.type = "time"; time.value = (s.schedule && s.schedule.time) || "09:00";
    const days = document.createElement("select");
    for (const [v, t] of [["daily", "매일"], ["weekdays", "평일만"]]) { const o = document.createElement("option"); o.value = v; o.textContent = t; days.append(o); }
    days.value = (s.schedule && s.schedule.days) || "daily";
    const on = el("button", "", s.schedule && s.schedule.on ? "예약 바꾸기" : "⏰ 예약하기");
    on.onclick = async (ev) => { ev.stopPropagation(); try { await api.call("skillSchedule", s.name, { time: time.value, days: days.value }); render(); } catch (e) { alert(e.message); } };
    const off = el("button", "", "예약 끄기"); off.hidden = !(s.schedule && s.schedule.on);
    off.onclick = async (ev) => { ev.stopPropagation(); await api.call("skillSchedule", s.name, null); render(); };
    const now = el("button", "", "▶ 지금 실행");
    now.onclick = async (ev) => { ev.stopPropagation(); await api.call("skillRunNow", s.name); };
    for (const x of [time, days]) x.onclick = (ev) => ev.stopPropagation();
    sch.append(el("span", "sub", "예약 실행:"), time, days, on, off, now);
    box.append(row, sch, el("div", "steps", s.steps));
    card.append(box);
  }
  list.append(card);
}
$("q").oninput = render;
render();
