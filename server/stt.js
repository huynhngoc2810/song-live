// Dịch lời streamer sang tiếng Việt bằng Workers AI (chỉ nhận chữ; phần nghe chạy trên máy người dùng).
export const TR_MODEL = "@cf/google/gemma-4-26b-a4b-it";      // dịch kỹ (~1,4 giây)
export const TR_FAST = "@cf/zai-org/glm-4.7-flash";          // dịch nhanh (~0,6 giây)

export function llmText(r) {
  if (!r) return "";
  if (typeof r === "string") return r;
  if (typeof r.response === "string") return r.response;
  const c = r.choices && r.choices[0];
  return (c && c.message && c.message.content) || "";
}
export const SYS = "Bạn là phiên dịch phụ đề trực tiếp cho livestream game Liên Minh Huyền Thoại. Dịch lời streamer sang tiếng Việt tự nhiên, ngắn gọn như phụ đề. Giữ nguyên tên tướng, tên người và thuật ngữ game quen thuộc (gank, bot lane, jungle, dragon, baron...). Câu có thể bị cắt dở: cứ dịch phần có được. Chỉ trả về bản dịch, không giải thích, không thêm ngoặc.";
export async function translate(env, text, prev, fast) {
  const msgs = [{ role: "system", content: SYS }];
  if (prev) msgs.push({ role: "user", content: "(Câu trước, chỉ để hiểu ngữ cảnh, không dịch lại): " + prev.slice(-300) }, { role: "assistant", content: "Đã hiểu." });
  msgs.push({ role: "user", content: text });
  const r = await env.AI.run(fast ? TR_FAST : TR_MODEL, { messages: msgs, max_tokens: 300, temperature: 0.2, chat_template_kwargs: { enable_thinking: false } });
  return llmText(r).trim();
}
