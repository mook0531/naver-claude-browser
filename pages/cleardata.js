$("close").onclick = $("cancel").onclick = () => window.close();
$("go").onclick = async () => {
  const o = { range: $("range").value, history: $("history").checked, downloads: $("downloads").checked, cache: $("cache").checked, cookies: $("cookies").checked };
  if (!o.history && !o.downloads && !o.cache && !o.cookies) { $("msg").textContent = "지울 항목을 하나 이상 고르세요."; return; }
  if (o.cookies && !confirm("쿠키를 지우면 네이버 등 사이트에서 로그아웃됩니다. 계속할까요?")) return;
  $("go").disabled = true; $("go").textContent = "지우는 중…";
  const done = await api.call("cdRun", o);
  $("msg").textContent = "✅ 지웠습니다: " + (done || []).join(", ");
  $("go").textContent = "완료"; setTimeout(() => window.close(), 1800);
};
