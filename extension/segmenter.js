// Cắt dòng âm thanh 16 kHz thành từng đoạn ngắn để nhận dạng.
// Cắt khi gặp khoảng lặng (sau tối thiểu MIN giây) hoặc khi đủ MAX giây. Bỏ đoạn im lặng.
export class Segmenter {
  constructor(o = {}) {
    this.sr = o.sr || 16000; this.min = o.min || 2.0; this.max = o.max || 7.0;
    this.quiet = o.quiet || 0.35; this.thr = o.thr || 0.008;
    this.chunks = []; this.len = 0; this.rms = [];           // rms từng khối
  }
  push(block) {                                              // block: Float32Array (~100 ms)
    let s = 0; for (let i = 0; i < block.length; i++) s += block[i] * block[i];
    this.chunks.push(block); this.len += block.length; this.rms.push([Math.sqrt(s / block.length), block.length]);
    const dur = this.len / this.sr;
    if (dur >= this.max) return this._cut();
    if (dur >= this.min && this._tailQuiet()) return this._cut();
    if (dur >= 1.0 && this._allQuiet()) { this._reset(); return null; }   // toàn im lặng: bỏ
    return null;
  }
  _tailQuiet() { let need = this.quiet * this.sr; for (let i = this.rms.length - 1; i >= 0 && need > 0; i--) { if (this.rms[i][0] >= this.thr) return false; need -= this.rms[i][1]; } return need <= 0; }
  _allQuiet() { return this.rms.every(r => r[0] < this.thr); }
  _reset() { this.chunks = []; this.len = 0; this.rms = []; }
  _cut() {
    const loud = this.rms.some(r => r[0] >= this.thr);
    const out = new Float32Array(this.len); let o = 0;
    for (const c of this.chunks) { out.set(c, o); o += c.length; }
    this._reset();
    return loud ? out : null;
  }
}
// Câu Whisper hay "bịa" khi chỉ có nhạc hoặc tiếng game.
const JUNK = /^(thank(s| you)( so much| very much)?( for watching)?[.!]*|you[.!]*|bye[.! ]*(bye[.!]*)?|\.+|字幕.*|请不吝.*|請不吝.*|谢谢(观看|大家).*|ご視聴ありがとうございました。?|시청해\s?주셔서 감사합니다\.?|subtitles? by.*|amara\.org.*|\[[^\]]*\]|\([^)]*\)|[♪\s]+)$/i;
export function cleanText(t) { t = String(t || "").replace(/\s+/g, " ").trim(); return JUNK.test(t) ? "" : t; }
