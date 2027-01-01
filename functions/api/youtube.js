// Cloudflare Pages Function: /api/youtube
// Lấy video mới nhất của các kênh YouTube qua RSS công khai (không cần khóa).
// Bỏ Shorts. Lưu tạm trong KV (STORE), làm mới mỗi 3 tiếng.

const BUILTIN = ["UC2meuw0KeROP9cEIaKV1F2g", "UCK55e3i71X4pGaW6yTWG1aA", "UCcXeUyevFa8azJhNDJKM65w", "UCCDgKxclXBwVo2o0MVdKe-A", "UCrXYnHe5lRdHj0oU8UBInbQ", "UCEVp4oVHziYqM_ioZvnGNgg", "UCJJ64jnS8l1HJxtWxMwjkSw", "UCQUc6tjDQBCddTbjSD5vaGQ", "UC1pYnuoNOc-7u8IoTeCWTlg", "UCU8sUBgyofMGR69UwFoQJAQ", "UClbFnMu72DbIvh6aZebAHsA", "UCP5bTa60783urNxecAwbNlw", "UCkGL5oxaBH-AI_fFajS6tjQ", "UCHCFT2JZYPDvOOS7GHF-WrA", "UCaBfI1EW0UNXeOBG1WLCB5w", "UCyL1pORjgLJoGSIaRpoSutg", "UCaWEY2xnvuPicM_6Tb07_Cg", "UC8TrJcs5mTR2bAXZnIbhzog", "UC5amXj53M3nmrDT0q5K_ZKQ", "UCRcr5cyOCOuIbRzRwY97FGw", "UCaPAyiGNxEeOT54mY2gs8lw", "UCbBfR6bW7N0Vg8N4Ji4e8aw"];
const TTL = 3 * 3600;
const KEY = "yt_cache_v1";
const json = (o, s = 200, maxAge = 300) => new Response(JSON.stringify(o), {
  status: s, headers: { "content-type": "application/json", "cache-control": `public, max-age=${maxAge}` },
});
const unxml = s => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

async function feed(id) {
  const r = await fetch("https://www.youtube.com/feeds/videos.xml?channel_id=" + id, { headers: { "user-agent": "Mozilla/5.0 song-live" } });
  if (!r.ok) throw new Error("rss " + r.status);
  const xml = await r.text();
  const out = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1];
    if (/youtube\.com\/shorts\//.test(e)) continue;
    const vid = (e.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/) || [])[1];
    if (!vid) continue;
    out.push({ id: vid, t: unxml((e.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || ""), s: Date.parse((e.match(/<published>(.*?)<\/published>/) || [])[1]) / 1000 });
  }
  return out;
}

export async function onRequestGet({ env }) {
  if (!env.STORE) return json({ error: "no_store" }, 503, 0);
  const now = Math.floor(Date.now() / 1000);
  const ids = new Set(BUILTIN);
  try {
    for (const c of JSON.parse((await env.STORE.get("custom_channels_v1")) || "[]"))
      if (c && c.plat === "yt" && /^UC[\w-]{22}$/.test(c.ch || "")) ids.add(c.ch);
  } catch {}
  const cache = (await env.STORE.get(KEY, "json")) || { ch: {} };
  const need = [...ids].slice(0, 60).filter(id => !cache.ch[id] || now - cache.ch[id].at > TTL);
  let error = null;
  if (need.length) {
    const res = await Promise.allSettled(need.map(feed));
    res.forEach((r, i) => {
      if (r.status === "fulfilled") cache.ch[need[i]] = { at: now, list: r.value };
      else error = String(r.reason && r.reason.message || r.reason);
    });
    if (res.some(r => r.status === "fulfilled")) await env.STORE.put(KEY, JSON.stringify(cache));
  }
  const out = {};
  for (const id of ids) if (cache.ch[id]) out[id] = cache.ch[id].list;
  return json({ at: now, vods: out, error });
}
