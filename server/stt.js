// Nghe (Whisper) + dịch sang tiếng Việt bằng Workers AI. Dùng chung cho /api/translate.
export const STT_MODEL = "@cf/openai/whisper-large-v3-turbo";
export const TR_MODEL = "@cf/google/gemma-4-26b-a4b-it";

export function toB64(buf) {
  const u = new Uint8Array(buf); let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
export function llmText(r) {
  if (!r) return "";
  if (typeof r === "string") return r;
  if (typeof r.response === "string") return r.response;
  const c = r.choices && r.choices[0];
  return (c && c.message && c.message.content) || "";
}
// Câu Whisper hay "bịa" khi chỉ có nhạc hoặc im lặng.
const JUNK = /^(thank(s| you)( so much)?( for watching)?[.!]*|you|bye[.!]*|\.+|字幕.*|請不吝.*|ご視聴ありがとうございました。?|시청해주셔서 감사합니다\.?|subtitles by.*|amara\.org.*|\[.*\]|\(.*\)|♪.*)$/i;

export async function transcribe(env, buf, src) {
  const inp = { audio: toB64(buf), vad_filter: true };
  if (src && src !== "auto") inp.language = src;
  const w = await env.AI.run(STT_MODEL, inp);
  const text = String((w && w.text) || "").trim();
  const lang = (w && w.transcription_info && w.transcription_info.language) || src || "";
  return { text: JUNK.test(text) ? "" : text, lang };
}
export const SYS = "Bạn là phiên dịch phụ đề trực tiếp cho livestream game Liên Minh Huyền Thoại. Dịch lời streamer sang tiếng Việt tự nhiên, ngắn gọn như phụ đề. Giữ nguyên tên tướng, tên người và thuật ngữ game quen thuộc (gank, bot lane, jungle, dragon, baron...). Câu có thể bị cắt dở: cứ dịch phần có được. Chỉ trả về bản dịch, không giải thích, không thêm ngoặc.";
export async function translate(env, text, prev) {
  const msgs = [{ role: "system", content: SYS }];
  if (prev) msgs.push({ role: "user", content: "(Câu trước, chỉ để hiểu ngữ cảnh, không dịch lại): " + prev.slice(-300) }, { role: "assistant", content: "Đã hiểu." });
  msgs.push({ role: "user", content: text });
  const r = await env.AI.run(TR_MODEL, { messages: msgs, max_tokens: 300, temperature: 0.2 });
  return llmText(r).trim();
}
