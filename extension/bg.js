// Điều phối: popup -> (bg) -> offscreen (thu âm + Whisper) -> (bg) -> overlay trong tab.
const KEY = "sl_state";
async function getState() { return (await chrome.storage.session.get(KEY))[KEY] || { running: false }; }
async function setState(s) { await chrome.storage.session.set({ [KEY]: s }); }

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({ url: "offscreen.html", reasons: ["USER_MEDIA"], justification: "Thu âm thanh của tab để tạo phụ đề dịch." });
}
async function toOffscreen(msg) {
  for (let i = 0; i < 20; i++) {
    try { return await chrome.runtime.sendMessage({ target: "os", ...msg }); }
    catch (e) { await new Promise(r => setTimeout(r, 250)); }
  }
  throw new Error("Không gọi được trang xử lý âm thanh.");
}
async function toTab(tabId, msg) { try { await chrome.tabs.sendMessage(tabId, msg); } catch (e) {} }

async function stop(reason) {
  const st = await getState();
  try { if (await chrome.offscreen.hasDocument()) { try { await chrome.runtime.sendMessage({ target: "os", t: "stop" }); } catch (e) {} await chrome.offscreen.closeDocument(); } } catch (e) {}
  if (st.tabId != null) await toTab(st.tabId, { t: "sl-off", reason: reason || "" });
  await setState({ running: false, last: reason || "" });
  chrome.action.setBadgeText({ text: "" });
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m || m.target === "os") return;
  (async () => {
    if (m.t === "start") {
      await stop();
      await setState({ running: true, tabId: m.tabId, status: "Đang khởi động..." });
      chrome.action.setBadgeBackgroundColor({ color: "#e5252a" }); chrome.action.setBadgeText({ text: "ON" });
      await ensureOffscreen();
      await toOffscreen({ t: "start", streamId: m.streamId, cfg: m.cfg });
      reply({ ok: true });
    } else if (m.t === "stop") { await stop("Đã tắt."); reply({ ok: true }); }
    else if (m.t === "state") { reply(await getState()); }
    else if (m.t === "status" || m.t === "cap") {           // từ offscreen
      const st = await getState();
      if (m.t === "status") { st.status = m.msg; await setState(st); }
      if (st.tabId != null) await toTab(st.tabId, { ...m, t: "sl-" + m.t });
      if (m.fatal) await stop(m.msg);
    }
  })().catch(e => { try { reply({ ok: false, error: String(e.message || e) }); } catch (_) {} });
  return m.t === "start" || m.t === "stop" || m.t === "state";
});
chrome.tabs.onRemoved.addListener(async id => { const st = await getState(); if (st.running && st.tabId === id) stop(); });
