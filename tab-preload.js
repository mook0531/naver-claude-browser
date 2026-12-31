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

// --- Playwright 동작 녹화: 켜져 있을 때만 클릭·입력을 Playwright 코드 조각으로 보낸다 (비밀번호 칸 내용은 보내지 않음) ---
if (!isInternal && /^https?:$/.test(location.protocol) && window.top === window) {
  let rec = false;
  ipcRenderer.on("rec:state", (_e, v) => { rec = !!v; });
  ipcRenderer.invoke("rec:is").then((v) => { rec = !!v; }, () => {});
  const send = (kind, el, value, key) => { try { const loc = locOf(el); if (loc) ipcRenderer.send("rec:event", { kind, loc, value, key }); } catch {} };
  const q = (s) => JSON.stringify(s);
  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const ROLE = { A: "link", BUTTON: "button", SELECT: "combobox", TEXTAREA: "textbox", H1: "heading", H2: "heading", H3: "heading" };
  const roleOf = (el) => {
    const r = el.getAttribute("role"); if (r) return r;
    if (el.tagName === "A" && el.hasAttribute("href")) return "link";
    if (el.tagName === "INPUT") {
      const t = (el.type || "text").toLowerCase();
      if (["button", "submit", "reset", "image"].includes(t)) return "button";
      if (t === "checkbox") return "checkbox"; if (t === "radio") return "radio";
      if (t === "search") return el.hasAttribute("list") ? "combobox" : "searchbox";
      return el.hasAttribute("list") ? "combobox" : "textbox";
    }
    return ROLE[el.tagName] && (el.tagName !== "A") ? ROLE[el.tagName] : null;
  };
  const nameOf = (el) => clean(el.getAttribute("aria-label") || (el.labels && el.labels[0] && el.labels[0].innerText) || (el.tagName === "INPUT" ? el.value || el.getAttribute("title") || el.getAttribute("alt") : el.innerText) || el.getAttribute("title")).slice(0, 60);
  const cssEsc = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : s);
  function cssPath(el) {
    const parts = [];
    for (let e = el, i = 0; e && e.nodeType === 1 && i < 5; e = e.parentElement, i++) {
      if (e.id && /^[A-Za-z][\w-]*$/.test(e.id)) { parts.unshift("#" + e.id); break; }
      let s = e.tagName.toLowerCase();
      const cls = [...e.classList].filter((c) => /^[A-Za-z][\w-]{1,30}$/.test(c)).slice(0, 2);
      if (cls.length) s += "." + cls.map(cssEsc).join(".");
      const p = e.parentElement;
      if (p) { const same = [...p.children].filter((c) => c.tagName === e.tagName); if (same.length > 1) s += `:nth-of-type(${same.indexOf(e) + 1})`; }
      parts.unshift(s);
    }
    return parts.join(" > ");
  }
  function locOf(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.id && /^[A-Za-z][\w-]*$/.test(el.id) && document.querySelectorAll("#" + el.id).length === 1) return `locator(${q("#" + el.id)})`;
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      if (el.getAttribute("placeholder")) return `getByPlaceholder(${q(clean(el.getAttribute("placeholder")))})`;
      if (el.getAttribute("aria-label")) return `getByLabel(${q(clean(el.getAttribute("aria-label")))})`;
      if (el.name) return `locator(${q(`${tag.toLowerCase()}[name="${el.name.replace(/"/g, '\\"')}"]`)})`;
    }
    const role = roleOf(el), name = nameOf(el);
    if (role && name) return `getByRole(${q(role)}, { name: ${q(name)} })`;
    const text = clean(el.innerText);
    if (text && text.length <= 40 && !el.children.length) return `getByText(${q(text)}, { exact: true })`;
    return `locator(${q(cssPath(el))})`;
  }
  const isPwd = (el) => el && el.tagName === "INPUT" && (el.type || "").toLowerCase() === "password";
  const typeable = (el) => el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !["button", "submit", "reset", "image", "checkbox", "radio", "file", "hidden"].includes((el.type || "text").toLowerCase())) || el.isContentEditable);
  document.addEventListener("click", (e) => {
    if (!rec || !e.isTrusted) return;
    let el = e.target && e.target.closest ? e.target.closest("a[href],button,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],input,select,textarea,label,summary,[onclick]") || e.target : null;
    if (!el || typeable(el) || el.tagName === "SELECT") return;  // 입력 칸은 fill로 남긴다
    if (el.tagName === "INPUT" && /^(checkbox|radio)$/i.test(el.type)) return send("check", el, el.checked);
    send("click", el);
  }, true);
  document.addEventListener("change", (e) => {
    if (!rec || !e.isTrusted) return;
    const el = e.target;
    if (isPwd(el)) return send("secret", el);
    if (el.tagName === "SELECT") return send("select", el, el.value);
    if (typeable(el)) send("fill", el, el.isContentEditable ? el.innerText : el.value);
  }, true);
  document.addEventListener("keydown", (e) => {
    if (!rec || !e.isTrusted || e.key !== "Enter" || e.isComposing) return;
    const el = e.target;
    if (!typeable(el)) return;
    if (isPwd(el)) send("secret", el); else send("fill", el, el.isContentEditable ? el.innerText : el.value);
    send("press", el, null, "Enter");
  }, true);
}
