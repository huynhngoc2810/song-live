const $ = id => document.getElementById(id);
const SERVER = "https://live-app-dbq.pages.dev";
const ids = ["src", "target", "model", "pw", "speed"];
let running = false;

function ui(st) {
  running = !!st.running;
  $("go").textContent = running ? "Tắt dịch" : "Bật dịch cho tab này";
  $("go").className = running ? "on" : "";
  if (running) $("st").textContent = st.status || "";
  else if (!$("st").textContent && st.last) $("st").textContent = st.last;
  $("pwbox").style.display = $("target").value === "vi" ? "" : "none";
}
async function refresh() { try { ui(await chrome.runtime.sendMessage({ t: "state" }) || {}); } catch (e) {} }

chrome.storage.local.get(ids).then(v => { ids.forEach(k => { if (v[k] != null) $(k).value = v[k]; }); refresh(); });
ids.forEach(k => $(k).addEventListener("change", () => { chrome.storage.local.set({ [k]: $(k).value }); $("pwbox").style.display = $("target").value === "vi" ? "" : "none"; }));
chrome.runtime.onMessage.addListener(m => { if (m && m.t === "status") { $("st").textContent = m.msg; if (m.fatal) refresh(); } });

$("go").onclick = async () => {
  try {
    if (running) { await chrome.runtime.sendMessage({ t: "stop" }); return refresh(); }
    const cfg = { src: $("src").value, target: $("target").value, model: $("model").value, speed: $("speed").value, password: $("pw").value, server: SERVER };
    if (cfg.target === "vi" && cfg.src !== "vi" && !cfg.password) { $("st").textContent = "Cần nhập mật khẩu quản trị để dịch sang tiếng Việt."; return; }
    await chrome.storage.local.set({ pw: cfg.password });
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https?:/.test(tab.url || "")) { $("st").textContent = "Hãy mở trang có video rồi bấm lại."; return; }
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["overlay.js"] });
    const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
    const r = await chrome.runtime.sendMessage({ t: "start", tabId: tab.id, streamId, cfg });
    if (r && r.ok === false) throw new Error(r.error);
    refresh();
  } catch (e) { $("st").textContent = "Lỗi: " + String(e.message || e); }
};
setInterval(refresh, 1500);
