// Chạy trong trang offscreen: thu âm thanh tab, nghe bằng Whisper ngay trên máy, gửi phụ đề về.
import { pipeline, env } from "./lib/transformers.js";
import { Segmenter, cleanText } from "./segmenter.js";

env.allowLocalModels = false;
env.backends.onnx.wasm.wasmPaths = {
  mjs: chrome.runtime.getURL("lib/ort-wasm-simd-threaded.asyncify.mjs"),
  wasm: chrome.runtime.getURL("lib/ort-wasm-simd-threaded.asyncify.wasm"),
};
env.backends.onnx.wasm.numThreads = 1;

const MODELS = {
  base:  { id: "onnx-community/whisper-base",           gpu: { encoder_model: "fp32", decoder_model_merged: "q4" } },
  small: { id: "onnx-community/whisper-small",          gpu: { encoder_model: "fp32", decoder_model_merged: "q4" } },
  turbo: { id: "onnx-community/whisper-large-v3-turbo", gpu: { encoder_model: "fp16", decoder_model_merged: "q4" } },
};
let S = null;        // phiên đang chạy
const say = (msg, extra) => chrome.runtime.sendMessage({ t: "status", msg, ...(extra || {}) }).catch(() => {});

async function hasWebGPU() { try { return !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (e) { return false; } }

async function loadModel(cfg) {
  const m = MODELS[cfg.model] || MODELS.small;
  const gpu = await hasWebGPU();
  const files = {};
  const progress_callback = p => {
    if (p.status === "progress" && p.total) {
      files[p.file] = [p.loaded, p.total];
      let l = 0, t = 0; for (const k in files) { l += files[k][0]; t += files[k][1]; }
      say("Đang tải mô hình nghe: " + Math.round(l / t * 100) + "% (" + Math.round(t / 1e6) + " MB, chỉ tải lần đầu)");
    }
  };
  say(gpu ? "Đang nạp mô hình nghe lên card đồ họa..." : "Máy không có WebGPU, chạy bằng CPU (chậm hơn)...");
  try {
    return { asr: await pipeline("automatic-speech-recognition", m.id, { device: gpu ? "webgpu" : "wasm", dtype: gpu ? m.gpu : "q8", progress_callback }), gpu };
  } catch (e) {
    if (!gpu) throw e;
    say("Không chạy được trên card đồ họa (" + String(e.message || e).slice(0, 80) + "), chuyển sang CPU...");
    return { asr: await pipeline("automatic-speech-recognition", m.id, { device: "wasm", dtype: "q8", progress_callback }), gpu: false };
  }
}

async function translate(cfg, text, prev) {
  const r = await fetch(cfg.server + "/api/translate", { method: "POST", headers: { "content-type": "application/json", "x-admin-password": cfg.password || "" }, body: JSON.stringify({ text, prev, fast: cfg.speed !== "good" }) });
  if (r.status === 401) throw new Error("Sai mật khẩu dịch.");
  if (!r.ok) throw new Error("Lỗi dịch (" + r.status + ").");
  return (await r.json()).vi || "";
}

async function start(streamId, cfg) {
  await stop();
  const ses = S = { cfg, queue: [], busy: false, seq: 0, prev: "", alive: true, errShown: 0, tAsr: 0, tTr: 0 };
  try {
    ses.stream = await navigator.mediaDevices.getUserMedia({ audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: streamId } }, video: false });
    // Tab bị thu âm sẽ mất tiếng, nên phát lại ra loa.
    ses.play = new AudioContext(); ses.play.createMediaStreamSource(ses.stream).connect(ses.play.destination);
    const loaded = await loadModel(cfg);
    if (!ses.alive) return;
    ses.asr = loaded.asr;
    ses.cap = new AudioContext({ sampleRate: 16000 });
    await ses.cap.audioWorklet.addModule(chrome.runtime.getURL("worklet.js"));
    const node = new AudioWorkletNode(ses.cap, "sl-tap");
    ses.cap.createMediaStreamSource(ses.stream).connect(node);
    const seg = new Segmenter();
    node.port.onmessage = e => { const out = seg.push(e.data); if (out) { ses.queue.push(out); while (ses.queue.length > 2) ses.queue.shift(); pump(ses); } };
    ses.stream.getAudioTracks()[0].onended = () => say("Tab đã ngừng chia sẻ âm thanh.", { fatal: true });
    ses.label = "Đang nghe" + (loaded.gpu ? " (card đồ họa)" : " (CPU, chậm)");
    say(ses.label + "... phụ đề sẽ hiện khi streamer nói.", { ready: true });
  } catch (e) { say("Lỗi: " + String(e.message || e), { fatal: true }); }
}

async function pump(ses) {
  if (ses.busy || !ses.alive) return; ses.busy = true;
  try {
    while (ses.queue.length && ses.alive) {
      const audio = ses.queue.shift(), cfg = ses.cfg, t0 = performance.now();
      const opt = { task: cfg.target === "en" ? "translate" : "transcribe" };
      if (cfg.src && cfg.src !== "auto") opt.language = cfg.src;
      const out = await ses.asr(audio, opt);
      const text = cleanText(out && out.text);
      if (!text || text === ses.last) continue;
      ses.last = text;
      const id = ++ses.seq, ms = Math.round(performance.now() - t0);
      ses.tAsr = ms; const sec = x => (x / 1000).toFixed(1).replace(".", ",");
      const timing = () => say(ses.label + " · đoạn " + sec(audio.length / 16) + " giây · nghe " + sec(ses.tAsr) + " giây" + (ses.tTr ? " · dịch " + sec(ses.tTr) + " giây" : ""));
      timing();
      const needTr = cfg.target === "vi" && cfg.src !== "vi";
      chrome.runtime.sendMessage({ t: "cap", id, orig: text, vi: needTr ? "" : text, final: !needTr, ms }).catch(() => {});
      if (needTr) {
        const prev = ses.prev; ses.prev = text; const t1 = performance.now();
        translate(cfg, text, prev).then(vi => { ses.tTr = Math.round(performance.now() - t1); timing(); return chrome.runtime.sendMessage({ t: "cap", id, orig: text, vi: vi || text, final: true }).catch(() => {}); })
          .catch(e => { chrome.runtime.sendMessage({ t: "cap", id, orig: text, vi: text, final: true }).catch(() => {}); if (ses.errShown++ < 3) say(String(e.message || e) + " Đang hiện lời gốc."); });
      }
    }
  } catch (e) { say("Lỗi nhận dạng: " + String(e.message || e).slice(0, 120)); }
  finally { ses.busy = false; }
}

async function stop() {
  const ses = S; S = null; if (!ses) return;
  ses.alive = false;
  try { ses.stream && ses.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
  try { ses.play && ses.play.close(); } catch (e) {}
  try { ses.cap && ses.cap.close(); } catch (e) {}
  try { ses.asr && ses.asr.dispose && ses.asr.dispose(); } catch (e) {}
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m || m.target !== "os") return;
  if (m.t === "start") { start(m.streamId, m.cfg); reply({ ok: true }); }
  else if (m.t === "stop") { stop().then(() => reply({ ok: true })); return true; }
});
