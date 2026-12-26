// 확장 프로그램의 백그라운드(서비스 워커)에서 이 브라우저 엔진에 없는 크롬 기능을 빈 기능으로 채운다.
// 없으면 시작하다 멈추는 확장이 있다 (예: Dark Reader가 chrome.commands, chrome.extension.isAllowedFileSchemeAccess를 씀).
const { contextBridge } = require("electron");
const fill = () => {
  if (typeof chrome === "undefined") return;
  const ev = () => ({ addListener() {}, removeListener() {}, hasListener() { return false; }, hasListeners() { return false; } });
  const cbOrPromise = (v) => (cb) => (typeof cb === "function" ? (setTimeout(() => cb(v), 0), undefined) : Promise.resolve(v));
  if (!chrome.commands) chrome.commands = { onCommand: ev(), getAll: cbOrPromise([]) };
  if (chrome.extension) {
    if (!chrome.extension.isAllowedFileSchemeAccess) chrome.extension.isAllowedFileSchemeAccess = cbOrPromise(false);
    if (!chrome.extension.isAllowedIncognitoAccess) chrome.extension.isAllowedIncognitoAccess = cbOrPromise(false);
  }
  if (!chrome.fontSettings) chrome.fontSettings = { getFontList: cbOrPromise([]) };
};
try { contextBridge.executeInMainWorld({ func: fill }); } catch (e) { console.error("확장 보조 기능을 넣지 못함:", e.message); }
