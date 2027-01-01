"""Nguồn dự phòng cho video YouTube khi RSS của YouTube lỗi: đọc tab Video và Trực tiếp
của từng kênh bằng yt-dlp (chỉ đọc danh sách). Ghi ra data/youtube.json.
Ngày đăng lấy kiểu này chỉ là gần đúng (a=1)."""
import json, re, subprocess, time, pathlib, urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = "https://live-app-dbq.pages.dev"
out_path = ROOT / "data" / "youtube.json"
old = json.loads(out_path.read_text(encoding="utf-8")) if out_path.exists() else {"vods": {}}

ids = set(re.findall(r'"(UC[\w-]{22})"', (ROOT / "index.html").read_text(encoding="utf-8")))
try:  # kênh bạn tự thêm trong mục Quản trị
    req = urllib.request.Request(SITE + "/api/channels", headers={"user-agent": "song-live-bot"})
    for c in json.load(urllib.request.urlopen(req, timeout=30)):
        if c.get("plat") == "yt" and re.fullmatch(r"UC[\w-]{22}", c.get("ch") or ""):
            ids.add(c["ch"])
except Exception as ex:
    print("custom channels skipped:", ex)

def tab(ch, name):
    r = subprocess.run(["yt-dlp", "--flat-playlist", "-J", "--playlist-items", "1:15",
                        "--extractor-args", "youtubetab:approximate_date",
                        f"https://www.youtube.com/channel/{ch}/{name}"],
                       capture_output=True, text=True, timeout=120)
    if r.returncode and "does not have a" in r.stderr:
        return []
    return json.loads(r.stdout).get("entries") or []

def title(vid, fallback):
    """Tiêu đề gốc: máy chủ GitHub hay nhận bản YouTube tự dịch sang tiếng Anh."""
    try:
        u = f"https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v={vid}"
        return json.load(urllib.request.urlopen(u, timeout=20))["title"]
    except Exception:
        return fallback

def channel(ch):
    known = {v["id"]: v for v in old.get("vods", {}).get(ch, [])}
    found, ok = {}, False
    for name in ("videos", "streams"):
        try:
            entries = tab(ch, name)
        except Exception as ex:
            print(ch, name, "error", str(ex)[:120])
            continue
        ok = True
        for e in entries:
            vid = e.get("id") or ""
            if len(vid) != 11 or e.get("live_status") == "is_upcoming":
                continue
            if e.get("availability") in ("subscriber_only", "premium_only", "private"):
                continue
            s = known.get(vid, {}).get("s") or e.get("timestamp")
            if not s and e.get("live_status") == "is_live":
                s = int(time.time())
            if s:
                t = known[vid]["t"] if vid in known else title(vid, e.get("title") or "")
                found[vid] = {"id": vid, "t": t[:150], "s": int(s), "a": 1}
    lst = sorted(found.values(), key=lambda v: -v["s"])[:15]
    if not ok or not lst:  # giữ dữ liệu cũ nếu kênh lỗi
        lst = old.get("vods", {}).get(ch, [])
    print(ch, len(lst))
    return ch, lst

with ThreadPoolExecutor(4) as pool:
    vods = {ch: lst for ch, lst in pool.map(channel, sorted(ids)) if lst}

sig = lambda v: {k: [(x["id"], x["t"]) for x in l] for k, l in v.items()}
if sig(vods) != sig(old.get("vods", {})):
    out_path.write_text(json.dumps({"at": int(time.time()), "vods": vods}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("updated")
else:
    print("no change")
