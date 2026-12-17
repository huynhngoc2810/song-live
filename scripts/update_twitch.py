"""Lấy danh sách video phát lại mới nhất của các kênh Twitch trên trang bằng yt-dlp
(chỉ đọc danh sách, không tải video). Ghi ra data/twitch.json cùng định dạng với /api/twitch."""
import json, re, subprocess, time, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
html = (ROOT / "index.html").read_text(encoding="utf-8")
logins = sorted(set(re.findall(r'twL\("([a-z0-9_]+)"\)', html)))
out_path = ROOT / "data" / "twitch.json"
old = json.loads(out_path.read_text()) if out_path.exists() else {"vods": {}}

vods = {}
for lg in logins:
    try:
        r = subprocess.run(["yt-dlp", "--flat-playlist", "-J", "--playlist-items", "1:15",
                            f"https://www.twitch.tv/{lg}/videos?filter=archives&sort=time"],
                           capture_output=True, text=True, timeout=120)
        entries = json.loads(r.stdout).get("entries") or []
        lst = []
        for e in entries:
            vid = str(e.get("id", "")).lstrip("v")
            if not vid.isdigit():
                continue
            m = re.search(r"_(\d{10})//", e.get("thumbnail") or "")
            lst.append({"id": vid, "t": (e.get("title") or "")[:150],
                        "s": int(m.group(1)) if m else None, "d": int(e.get("duration") or 0)})
        vods[lg] = lst
        print(lg, len(lst))
    except Exception as ex:  # giữ dữ liệu cũ nếu một kênh lỗi
        print(lg, "error", ex)
        if lg in old.get("vods", {}):
            vods[lg] = old["vods"][lg]

new = {"vods": vods, "live": {}, "src": "yt-dlp"}
if new["vods"] != old.get("vods"):
    new["at"] = int(time.time())
    out_path.write_text(json.dumps(new, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("updated")
else:
    print("no change")
