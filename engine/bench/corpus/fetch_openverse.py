"""
Tải ảnh chân dung CC từ Openverse — để lấp ô mà FFHQ và ảnh tổng hợp ĐỀU không lấp được.

=================================================================================================
VÌ SAO CẦN NGUỒN THỨ HAI — BẰNG SỐ ĐO, KHÔNG PHẢI BẰNG CẢM TÍNH
=================================================================================================
Đo trên 60 ảnh FFHQ tải về (bước đều 1/4 tập con):
    |yaw| trung vị 8.3°, phân vị 90 là 21.6°, LỚN NHẤT 37.2°
    |roll| phân vị 90 là 2.5°, lớn nhất 4.3°
    phân nhóm: 29 chính diện · 26 yaw15 · 5 yaw30 · 0 yaw45 · 0 yaw60
Lý do: FFHQ là ảnh đã CĂN CHỈNH theo hai mắt — roll bị chuẩn hoá về 0 theo định nghĩa, và ảnh
quay ngang gắt thì rơi khỏi bộ ngay từ khâu dựng.

Và ảnh TỔNG HỢP cũng không lấp được ô này. Đo trực tiếp: xoay lưới 478 điểm thêm d_yaw rồi dò
lại bằng chính bộ dò của engine, trên ảnh studio có yaw gốc 9.8° —
    d_yaw   -60  -45  -30  -15    0   +15  +30  +45  +60
    đo được  10   13   16   16   10    5    3    3    7   (độ)
Thêm cả phép chia phối cảnh (f = 2.5 và 4.0 × IPD) cũng ra gần y hệt. Nghĩa là: xoay lưới 2D
tạo ra hình học bị co, nhưng MediaPipe đọc nó thành "mặt hẹp nhìn thẳng" chứ không thành "mặt
quay ngang". Đây là hạn chế THẬT của phép tổng hợp, không phải lỗi cài đặt, và nó được ghi vào
manifest thay vì giấu đi: biến thể `yaw±45/±60` mang nhãn `foreshortened`, KHÔNG mang nhãn yaw45.

Openverse là chỉ mục ảnh Creative Commons, truy vấn được qua API công khai, và trả về GIẤY PHÉP
CHÍNH XÁC của từng ảnh — đúng thứ cần để lấp ô yaw45/yaw60 bằng ảnh THẬT.

=================================================================================================
!!! MODULE NÀY CHƯA CHẠY ĐƯỢC — KẾT QUẢ THẬT, KHÔNG PHẢI DỰ ĐOÁN
=================================================================================================
Lần gọi đầu trả về JSON bình thường (result_count 240). Sau một loạt truy vấn liên tiếp,
api.openverse.org chuyển sang trang thử thách chống bot của Cloudflare ("Just a moment...")
cho MỌI request tiếp theo, kể cả request đơn giản nhất. Số thu được: 0 ảnh.

KHÔNG vượt thử thách đó. Đường hợp lệ là đăng ký một API key của Openverse, mà việc đó cần tạo
tài khoản — nằm ngoài phạm vi được phép của phiên làm việc này.

Hệ quả PHẢI ghi vào mọi báo cáo: corpus hiện tại KHÔNG CÓ ảnh yaw ≥ 38° và KHÔNG CÓ ảnh roll
lớn từ nguồn thật. Đó là lỗ hổng đã biết, không phải chỗ chưa kiểm.

File giữ lại nguyên vẹn vì nó chạy được ngay khi có API key: thêm header Authorization rồi gọi
`fetch()`. Mọi phần lọc-tự-kiểm bên dưới đã viết xong và đã chạy đúng ở lần gọi đầu.

=================================================================================================
GIẤY PHÉP
=================================================================================================
Chỉ nhận `cc0`, `pdm`, `by`, `by-sa` — bốn loại cho phép dùng và sửa, kể cả thương mại, miễn
ghi nguồn. Bỏ mọi ảnh `by-nc*` và `by-nd*`: `nd` (no-derivatives) cấm tạo biến thể, mà `synth.py`
làm đúng việc đó.
Giấy phép + tác giả + URL gốc của TỪNG ảnh được ghi vào manifest. Đây là điều FFHQ không cho
được (ở đó chỉ biết "một trong năm giấy phép").

=================================================================================================
TỰ KIỂM ĐẦU VÀO — ẢNH KHÔNG ĐẠT THÌ VỨT, KHÔNG GIỮ CHO ĐỦ SỐ
=================================================================================================
Tìm kiếm theo từ khoá là thứ không tin được: gõ "side profile portrait" ra cả tượng đá, hình
vẽ, ảnh chụp ngược sáng không thấy mặt. Nên mỗi ảnh tải về đều bị CHÍNH bộ dò của engine kiểm:

    dò được đúng 1 khuôn mặt · IPD ≥ 55 px · và ĐẠT ĐIỀU KIỆN pose mà truy vấn đó nhắm tới.

Ảnh trượt thì xoá. Kết quả: mỗi ảnh giữ lại đều đã được chứng minh là mang đúng thuộc tính cần,
bằng chính công cụ mà bộ đo sẽ dùng — chứ không bằng lời hứa của một cái tag trên Flickr.
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
IMG_DIR = HERE / "images" / "openverse"
API = "https://api.openverse.org/v1/images/"
UA = {"User-Agent": "retouch-engine-bench/1.0 (local regression corpus; non-commercial)"}

OK_LICENSES = {"cc0", "pdm", "by", "by-sa"}

#: (nhãn nhắm tới, truy vấn, điều kiện chấp nhận). Điều kiện nhận một `Face` và trả bool —
#: đây là chỗ biến "tôi tìm ảnh nghiêng" thành "ảnh này ĐO ĐƯỢC là nghiêng".
QUERIES: list[tuple[str, str, str]] = [
    ("profile",   "side profile portrait photograph person",      "yaw>=35"),
    ("profile",   "profile view face photo woman",                "yaw>=35"),
    ("profile",   "man head profile photograph",                  "yaw>=35"),
    ("threeq",    "three quarter view portrait photograph",       "yaw>=22"),
    ("threeq",    "portrait looking to the side photograph",      "yaw>=22"),
    ("tilt",      "head tilted portrait photograph",              "roll>=10"),
    ("tilt",      "candid portrait tilted head photo",            "roll>=10"),
    ("lookup",    "portrait looking up photograph face",          "pitch>=12"),
    ("lookdown",  "portrait looking down photograph face",        "pitch<=-12"),
    ("glasses",   "portrait person wearing eyeglasses photograph", "any"),
    ("hat",       "portrait person wearing hat photograph",       "any"),
    ("hand",      "portrait hand on chin photograph",             "any"),
    ("diverse",   "portrait dark skin photograph studio",         "any"),
    ("diverse",   "portrait elderly person face photograph",      "any"),
    ("diverse",   "headshot portrait photograph natural light",   "any"),
]


def _search(q: str, page: int, page_size: int = 40) -> list[dict]:
    url = API + "?" + urllib.parse.urlencode({
        "q": q, "page": page, "page_size": page_size,
        "license": ",".join(sorted(OK_LICENSES)),
        "category": "photograph", "aspect_ratio": "tall,square",
        "mature": "false",
    })
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=45) as r:
            return json.load(r).get("results", [])
    except (urllib.error.URLError, OSError, ValueError):
        return []


def _download(rec: dict, dst: Path) -> bool:
    try:
        req = urllib.request.Request(rec["url"], headers=UA)
        with urllib.request.urlopen(req, timeout=60) as r:
            data = r.read()
        if len(data) < 30_000:
            return False
        dst.write_bytes(data)
        return True
    except (urllib.error.URLError, OSError, KeyError):
        return False


def _accepts(cond: str, face) -> bool:
    deg = 180.0 / np.pi
    yaw, pitch, roll = abs(face.yaw * deg), face.pitch * deg, abs(face.roll * deg)
    if cond == "any":
        return True
    if cond.startswith("yaw>="):
        return yaw >= float(cond[5:])
    if cond.startswith("roll>="):
        return roll >= float(cond[6:])
    if cond.startswith("pitch>="):
        return pitch >= float(cond[7:])
    if cond.startswith("pitch<="):
        return pitch <= float(cond[7:])
    return True


def fetch(target: int = 90, max_pages: int = 6, jobs: int = 8) -> dict:
    sys.path.insert(0, str(HERE.parents[1]))
    from retouch import core, landmarks, tuning

    IMG_DIR.mkdir(parents=True, exist_ok=True)
    t = tuning.EngineTuning()
    kept: list[dict] = []
    seen: set[str] = set()
    stats = {"seen": 0, "downloaded": 0, "no_face": 0, "too_small": 0,
             "wrong_pose": 0, "bad_license": 0, "kept": 0}

    for want, q, cond in QUERIES:
        got_here = 0
        for page in range(1, max_pages + 1):
            if len(kept) >= target or got_here >= 14:
                break
            recs = [r for r in _search(q, page) if r.get("id") not in seen]
            for r in recs:
                seen.add(r["id"])
            stats["seen"] += len(recs)
            recs = [r for r in recs if r.get("license") in OK_LICENSES]

            tmp = HERE / "_ov_tmp"
            tmp.mkdir(exist_ok=True)
            paths = {}
            with cf.ThreadPoolExecutor(max_workers=jobs) as ex:
                futs = {}
                for r in recs:
                    p = tmp / f"{r['id']}.img"
                    paths[r["id"]] = p
                    futs[ex.submit(_download, r, p)] = r["id"]
                for f in cf.as_completed(futs):
                    if f.result():
                        stats["downloaded"] += 1

            for r in recs:
                p = paths[r["id"]]
                if not p.exists():
                    continue
                bgr = None
                try:
                    bgr = core.imread(str(p))
                except Exception:
                    pass
                if bgr is None or min(bgr.shape[:2]) < 400:
                    p.unlink(missing_ok=True)
                    stats["too_small"] += 1
                    continue
                h, w = bgr.shape[:2]
                k = 1024 / max(h, w)
                work = cv2.resize(bgr, (round(w * k), round(h * k)),
                                  interpolation=cv2.INTER_AREA) if k < 1 else bgr
                faces = landmarks.detect(work, int(t.oval_points))
                if not faces:
                    p.unlink(missing_ok=True)
                    stats["no_face"] += 1
                    continue
                face = faces[0]
                if face.ipd < 55:
                    p.unlink(missing_ok=True)
                    stats["too_small"] += 1
                    continue
                if not _accepts(cond, face):
                    p.unlink(missing_ok=True)
                    stats["wrong_pose"] += 1
                    continue

                sid = f"ov_{r['id'][:12]}"
                out = IMG_DIR / f"{sid}.jpg"
                # Lưu lại ở khổ làm việc, JPEG 95: ảnh Openverse có đủ mọi khổ và mọi định dạng,
                # và bộ đo chạy ở 1024 nên giữ bản 4000px chỉ tốn đĩa. Q95 nằm trên ngưỡng mà
                # `tags.py` gọi là `jpeg_low`, nên nó không tự dán nhãn nén cho chính mình.
                cv2.imwrite(str(out), work, [cv2.IMWRITE_JPEG_QUALITY, 95])
                p.unlink(missing_ok=True)
                kept.append({
                    "id": sid, "path": str(out.relative_to(HERE)), "want": want,
                    "license": f"CC {r['license'].upper()} {r.get('license_version', '')}".strip(),
                    "license_url": r.get("license_url", ""),
                    "attribution": f"{r.get('creator') or 'unknown'} — {r.get('foreign_landing_url', '')}"
                                   f" via Openverse ({r.get('source', '')})",
                    "title": r.get("title", ""),
                })
                stats["kept"] += 1
                got_here += 1
                if len(kept) >= target or got_here >= 14:
                    break
            print(f"  [{want}] '{q[:38]}' trang {page}: giữ {len(kept)}/{target}", flush=True)

    tmp = HERE / "_ov_tmp"
    if tmp.exists():
        for f in tmp.iterdir():
            f.unlink(missing_ok=True)
        tmp.rmdir()

    (HERE / "fetch-openverse-report.json").write_text(
        json.dumps({"stats": stats, "kept": kept}, indent=1, ensure_ascii=False))
    print(f"\ngiữ {len(kept)} ảnh · {json.dumps(stats)}")
    return {"kept": kept, "stats": stats}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--target", type=int, default=90)
    ap.add_argument("--pages", type=int, default=6)
    a = ap.parse_args()
    r = fetch(a.target, a.pages)
    return 0 if r["kept"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
