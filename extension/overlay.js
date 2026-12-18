// Khung phụ đề nổi trên trang. Được chèn vào tab khi bật dịch.
(() => {
  if (window.__slOverlay) { window.__slOverlay.show(); return; }
  const box = document.createElement("div");
  box.id = "sl-dich-overlay";
  box.style.cssText = "position:fixed;left:50%;bottom:6%;transform:translateX(-50%);z-index:2147483647;max-width:min(900px,86vw);min-width:260px;background:rgba(10,10,14,.82);color:#fff;border-radius:12px;padding:10px 14px 12px;font:600 20px/1.4 system-ui,'Segoe UI',Roboto,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5);cursor:move;user-select:none;text-align:center";
  const bar = document.createElement("div");
  bar.style.cssText = "display:flex;gap:8px;justify-content:space-between;align-items:center;font:500 11px system-ui,sans-serif;color:#aab;margin-bottom:4px";
  const stat = document.createElement("span"); stat.textContent = "Sóng Live Dịch";
  stat.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;flex:1";
  const btns = document.createElement("span"); btns.style.cssText = "white-space:nowrap";
  const mk = (t, title, fn) => { const b = document.createElement("button"); b.textContent = t; b.title = title; b.style.cssText = "all:unset;cursor:pointer;padding:0 6px;color:#ccd;font:600 13px system-ui"; b.onclick = e => { e.stopPropagation(); fn(); }; btns.appendChild(b); };
  let size = 20;
  try { size = +localStorage.getItem("slDichSize") || 20; } catch (e) {}
  const setSize = () => { box.style.fontSize = size + "px"; try { localStorage.setItem("slDichSize", size); } catch (e) {} };
  mk("A−", "Chữ nhỏ hơn", () => { size = Math.max(12, size - 2); setSize(); });
  mk("A+", "Chữ to hơn", () => { size = Math.min(44, size + 2); setSize(); });
  mk("✕", "Ẩn khung (tắt hẳn trong nút tiện ích)", () => { box.style.display = "none"; });
  bar.appendChild(stat); bar.appendChild(btns);
  const lines = document.createElement("div");
  box.appendChild(bar); box.appendChild(lines); setSize();
  (document.body || document.documentElement).appendChild(box);

  let drag = null;
  box.addEventListener("pointerdown", e => { if (e.target.tagName === "BUTTON") return; const r = box.getBoundingClientRect(); drag = [e.clientX - r.left, e.clientY - r.top]; box.setPointerCapture(e.pointerId); });
  box.addEventListener("pointermove", e => { if (!drag) return; box.style.transform = "none"; box.style.bottom = "auto"; box.style.left = Math.max(0, Math.min(innerWidth - 80, e.clientX - drag[0])) + "px"; box.style.top = Math.max(0, Math.min(innerHeight - 40, e.clientY - drag[1])) + "px"; });
  box.addEventListener("pointerup", () => { drag = null; });

  const items = [];                                   // {id, el}
  function cap(m) {
    let it = items.find(x => x.id === m.id);
    if (!it) {
      it = { id: m.id, el: document.createElement("div") }; items.push(it); lines.appendChild(it.el);
      while (items.length > 2) lines.removeChild(items.shift().el);
      items.forEach((x, i) => { x.el.style.opacity = i === items.length - 1 ? "1" : ".55"; x.el.style.fontSize = i === items.length - 1 ? "1em" : ".8em"; });
    }
    it.el.textContent = m.vi || m.orig;
    it.el.style.color = m.vi ? "#fff" : "#b9c0d0";
    it.el.style.fontStyle = m.vi ? "normal" : "italic";
    it.el.title = m.orig || "";
  }
  chrome.runtime.onMessage.addListener(m => {
    if (!m) return;
    if (m.t === "sl-cap") { box.style.display = ""; cap(m); }
    else if (m.t === "sl-status") { stat.textContent = m.msg; }
    else if (m.t === "sl-off") { box.remove(); window.__slOverlay = null; }
  });
  window.__slOverlay = { show() { box.style.display = ""; if (!box.isConnected) (document.body || document.documentElement).appendChild(box); } };
})();
