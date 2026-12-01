// 탭 페이지마다 실행되는 보조 스크립트 (페이지와 분리된 공간에서 실행되어 웹페이지는 이 코드에 접근할 수 없다)
//  1) 이 브라우저의 내부 화면(새 탭·방문 기록·다운로드·비밀번호)에만 기능 API를 연다
//  2) 웹페이지: 크롬처럼 로그인할 때 비밀번호 저장을 제안하고, 로그인 칸을 누르면 저장된 비밀번호를 채운다
const { contextBridge, ipcRenderer } = require("electron");

let base = "";
try { base = ipcRenderer.sendSync("internal:base"); } catch {}
const isInternal = base && location.href.startsWith(base);

if (isInternal) {
  contextBridge.exposeInMainWorld("browserApi", {
    call: (name, ...args) => ipcRenderer.invoke("internal:" + name, ...args),
    on: (name, cb) => ipcRenderer.on("internal:" + name, (_e, data) => cb(data)),
  });
} else if (/^https?:$/.test(location.protocol)) {
  const isPw = (el) => el && el.tagName === "INPUT" && (el.type || "").toLowerCase() === "password";
  const isUser = (el) => el && el.tagName === "INPUT" && ["text", "email", "tel", ""].includes((el.getAttribute("type") || "").toLowerCase());
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const scopeOf = (el) => el.form || el.closest("form") || document;
  // 비밀번호 칸 앞쪽에 있는 아이디 칸
  function userFieldFor(pw) {
    const all = [...scopeOf(pw).querySelectorAll("input")].filter(visible);
    const i = all.indexOf(pw);
    for (let k = i - 1; k >= 0; k--) if (isUser(all[k])) return all[k];
    return all.find(isUser) || null;
  }
  // 리액트 등에서도 값이 반영되게 기본 setter로 넣고 이벤트를 보낸다
  function setVal(el, v) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // --- 저장 제안: 로그인 버튼·Enter·폼 제출 순간의 값을 기억했다가 main에 알린다 ---
  let lastSent = "";
  function capture(from) {
    const pws = [...document.querySelectorAll("input")].filter((el) => isPw(el) && el.value && visible(el));
    if (!pws.length) return;
    const pw = from && isPw(from) ? from : pws[0];
    const user = userFieldFor(pw);
    const username = user ? user.value.trim() : "";
    const key = username + "\u0000" + pw.value;
    if (key === lastSent) return;
    lastSent = key;
    ipcRenderer.send("pw:submitted", { username, password: pw.value });
  }
  document.addEventListener("submit", (e) => capture(e.target.querySelector && e.target.querySelector("input[type=password]")), true);
  document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.isTrusted && (isPw(e.target) || isUser(e.target))) capture(isPw(e.target) ? e.target : null); }, true);
  document.addEventListener("click", (e) => {
    if (!e.isTrusted) return;
    const b = e.target.closest && e.target.closest("button, input[type=submit], input[type=image], a, [role=button]");
    if (b && document.querySelector("input[type=password]")) capture(null);
  }, true);

  // --- 자동 채우기: 사용자가 아이디·비밀번호 칸을 누르면 채운다 ---
  let filling = false;
  document.addEventListener("focusin", async (e) => {
    const el = e.target;
    if (filling || !(isPw(el) || isUser(el))) return;
    const pw = isPw(el) ? el : [...scopeOf(el).querySelectorAll("input")].find((x) => isPw(x) && visible(x));
    if (!pw || pw.value) return;
    filling = true;
    try {
      const user = userFieldFor(pw);
      const list = await ipcRenderer.invoke("pw:get");
      if (!list || !list.length) return;
      const typed = user && user.value.trim();
      const hit = (typed && list.find((c) => c.username === typed)) || (!typed && list[0]);
      if (!hit) return;
      if (user && !user.value && hit.username) setVal(user, hit.username);
      setVal(pw, hit.password);
      pw.style.backgroundColor = "#e8f0fe"; // 크롬처럼 채워진 칸 표시
      pw.addEventListener("input", () => { pw.style.backgroundColor = ""; }, { once: true });
    } catch {} finally { filling = false; }
  }, true);
}
