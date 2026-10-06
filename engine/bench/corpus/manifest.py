"""
Kê khai corpus: lược đồ, đọc/ghi, và luật chia ba tập.

=================================================================================================
BA TẬP, VÀ VÌ SAO PHẢI LÀ BA CHỨ KHÔNG PHẢI HAI
=================================================================================================
    calibration   được phép nhìn khi CHỈNH hằng số. Nhìn bao nhiêu lần cũng được.
    validation    chạy sau MỖI patch để biết patch có làm hỏng gì không. Được nhìn kết quả.
    holdout       CHỈ chạy ở cổng nghiệm thu. KHÔNG BAO GIỜ dùng để chỉnh.

Hai tập là không đủ. Nếu chỉ có calibration + validation thì sau mười lần "sửa cho validation
xanh trở lại", validation đã trở thành calibration — chỉ là chỉnh gián tiếp qua tay người. Con
số cuối cùng lúc đó không còn nghĩa gì. Tập holdout tồn tại để CÓ một con số chưa bị nhiễm.

Cưỡng chế bằng code chứ không bằng kỷ luật: `metrics.run()` từ chối chạy holdout trừ khi được
truyền cờ tường minh, và `baseline.py` từ chối ghi đè baseline nếu không có cờ duyệt.

=================================================================================================
LUẬT CHIA — TẤT ĐỊNH VÀ PHÂN TẦNG
=================================================================================================
Chia ngẫu nhiên theo seed thì mỗi lần thêm ảnh là cả ba tập xáo lại, và baseline cũ mất nghĩa.
Ở đây chia theo BĂM của `id`, phân tầng theo (nguồn × dáng mặt × nhóm pose):

  * thêm ảnh mới KHÔNG làm ảnh cũ đổi tập;
  * mỗi tầng được chia theo đúng tỉ lệ 40/35/25, nên holdout không bị dồn toàn ảnh chính diện.

ẢNH TỔNG HỢP LUÔN THEO TẬP CỦA ẢNH GỐC. Nếu ảnh gốc ở calibration mà biến thể nghiêng-30° của
nó rơi vào holdout thì holdout đã thấy khuôn mặt đó — rò rỉ, và con số holdout lại thành vô
nghĩa. Đây là lý do trường `parent` bắt buộc có với mọi ảnh synthetic.
"""
from __future__ import annotations

import dataclasses
import hashlib
import json
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
MANIFEST = HERE / "manifest.json"

#: calibration / validation / holdout = 40 / 35 / 25. Bánh xe dưới đây là cách CƯỠNG CHẾ tỉ lệ đó
#: bên trong TỪNG tầng — chia theo `hash % 100 < 40` cho tỉ lệ đúng trên toàn bộ nhưng lệch tuỳ ý
#: bên trong một tầng 6 ảnh.
_WHEEL = (["calibration"] * 8 + ["validation"] * 7 + ["holdout"] * 5)

#: Bảy nhóm slider của giao diện. Montage sinh theo đúng nhóm này, không theo nhóm khác — để
#: ảnh montage nói được ngôn ngữ của người dùng chứ không của engine.
GROUPS: dict[str, list[str]] = {
    "1-FACE-SHAPE": ["face_l", "face_r", "temple_l", "temple_r", "cheekbone_l", "cheekbone_r",
                     "jaw_l", "jaw_r", "face_size", "v_shape_l", "v_shape_r", "jaw_length",
                     "face_width_l", "face_width_r", "symmetrize"],
    "2-CHIN": ["chin_taper", "chin_length", "chin_shape_l", "chin_shape_r", "double_chin"],
    "3-FACE-RATIO": ["forehead_height", "midface_length", "lower_face_length", "feature_spacing"],
    "4-EYEBROWS": ["brow_height_l", "brow_height_r", "brow_tilt_l", "brow_tilt_r"],
    "5-EYES": ["eye_size_l", "eye_size_r", "eye_height_l", "eye_height_r",
               "eye_width_l", "eye_width_r", "eye_distance", "eye_tilt_l", "eye_tilt_r"],
    "6-NOSE": ["nose_width", "nose_bridge_width", "nose_length", "nose_tip_size", "nose_tip_lift"],
    "7-MOUTH": ["mouth_size", "mouth_width", "upper_lip", "lower_lip", "mouth_corner_lift",
                "mouth_position"],
}

#: Slider gọt VIỀN mặt — dịch theo pháp tuyến đường viền. Chỉ với nhóm này thì "sai số biên da"
#: mới có nghĩa: điểm điều khiển của chúng PHẢI nằm trên đường da nhìn thấy được.
CONTOUR_SLIDERS = {
    "face_l", "face_r", "temple_l", "temple_r", "cheekbone_l", "cheekbone_r",
    "jaw_l", "jaw_r", "v_shape_l", "v_shape_r", "face_width_l", "face_width_r",
    "chin_taper", "chin_length", "chin_shape_l", "chin_shape_r", "jaw_length", "double_chin",
}

#: Cặp trái/phải — dùng cho phép đo đối xứng. Khoá là tên KHÔNG hậu tố.
def pairs() -> dict[str, tuple[str, str]]:
    out = {}
    for g in GROUPS.values():
        for k in g:
            if k.endswith("_l") and k[:-2] + "_r" in g:
                out[k[:-2]] = (k, k[:-2] + "_r")
    return out


# =================================================================================================
# LƯỢC ĐỒ
# =================================================================================================

@dataclass
class Entry:
    """
    Một ảnh trong corpus.

    `evidence` chỉ có hai giá trị và đây là trường QUAN TRỌNG NHẤT của cả file:
        "real"       ảnh chụp thật của một người thật.
        "synthetic"  do `synth.py` bịa ra từ một ảnh thật. Bằng chứng tổng hợp KHÔNG thay được
                     ảnh thật của người mẫu khác — nó tái dùng đúng cấu trúc xương, đúng kết
                     cấu da, đúng cách mọc tóc của người gốc. Nó chỉ chứng minh được engine
                     KHÔNG hỏng khi hình học đổi, không chứng minh được engine ĐÚNG với người khác.

    `tag_source` ghi mỗi nhãn đến từ đâu: "auto" (đo từ ảnh), "synthetic" (biết chắc vì tự dựng
    ra), "manual" (người gán), "unknown" (chưa ai xác nhận). Nhãn "unknown" ĐƯỢC PHÉP tồn tại —
    giả vờ biết còn tệ hơn nhiều so với thừa nhận không biết.
    """
    id: str
    path: str                                   # tương đối so với thư mục corpus
    source: str                                 # "ffhq" | "studio" | "synthetic"
    evidence: str                               # "real" | "synthetic"
    split: str = ""
    parent: str | None = None                   # id ảnh gốc, bắt buộc khi evidence=synthetic
    license: str = ""
    attribution: str = ""
    w: int = 0
    h: int = 0
    bytes: int = 0
    detect: dict[str, Any] = field(default_factory=dict)
    metrics_raw: dict[str, Any] = field(default_factory=dict)   # số đo thô của tagger
    tags: dict[str, Any] = field(default_factory=dict)
    tag_source: dict[str, str] = field(default_factory=dict)
    recipe: dict[str, Any] = field(default_factory=dict)        # tham số dựng, chỉ với synthetic

    def abspath(self) -> Path:
        return HERE / self.path


def _stratum(e: Entry) -> str:
    """Tầng phân chia. Thiếu nhãn thì rơi vào tầng '?', vẫn được chia đúng tỉ lệ trong tầng đó."""
    return f"{e.source}|{e.tags.get('face_shape', '?')}|{e.tags.get('pose', '?')}"


def _order(s: str) -> int:
    """Thứ tự TẤT ĐỊNH trong một tầng. Băm nội dung `id`, không phải `hash()` của Python —
    `hash()` của str bị ngẫu nhiên hoá theo tiến trình, nên tập sẽ đổi giữa hai lần chạy."""
    return int.from_bytes(hashlib.blake2b(s.encode(), digest_size=8).digest(), "big")


def assign_splits(entries: list[Entry]) -> list[Entry]:
    """
    Gán `split` cho mọi ảnh. Gọi lại bao nhiêu lần cũng ra kết quả y hệt.

    Ảnh THẬT được chia trước; ảnh TỔNG HỢP sau đó chỉ chép tập của ảnh gốc.
    """
    by_id = {e.id: e for e in entries}
    real = [e for e in entries if e.evidence == "real"]

    buckets: dict[str, list[Entry]] = defaultdict(list)
    for e in real:
        buckets[_stratum(e)].append(e)

    for st in sorted(buckets):
        grp = sorted(buckets[st], key=lambda e: _order(e.id))
        # Điểm bắt đầu của bánh xe lệch theo tầng — nếu mọi tầng đều bắt đầu ở vị trí 0 thì
        # tầng 1-2 ảnh luôn rơi hết vào calibration và holdout sẽ trống ở các tầng hiếm.
        off = _order(st) % len(_WHEEL)
        for i, e in enumerate(grp):
            e.split = _WHEEL[(off + i) % len(_WHEEL)]

    for e in entries:
        if e.evidence != "real":
            p = by_id.get(e.parent or "")
            # Không truy được ảnh gốc thì ĐẨY VÀO calibration, không đẩy vào holdout: một ảnh
            # lạc chỗ trong tập chỉnh chỉ làm nhiễu, còn lạc vào holdout thì làm hỏng bằng chứng.
            e.split = p.split if p is not None and p.split else "calibration"
    return entries


# =================================================================================================
# ĐỌC / GHI
# =================================================================================================

def save(entries: list[Entry], path: Path = MANIFEST, meta: dict | None = None) -> Path:
    doc = {
        "version": 1,
        "meta": meta or {},
        "counts": summary(entries),
        "entries": [dataclasses.asdict(e) for e in entries],
    }
    path.write_text(json.dumps(doc, indent=1, ensure_ascii=False))
    return path


def load(path: Path = MANIFEST) -> list[Entry]:
    if not path.exists():
        return []
    doc = json.loads(path.read_text())
    keep = {f.name for f in dataclasses.fields(Entry)}
    return [Entry(**{k: v for k, v in d.items() if k in keep}) for d in doc["entries"]]


def select(entries: list[Entry], *, split: str | None = None, evidence: str | None = None,
           source: str | None = None, tag: tuple[str, Any] | None = None) -> list[Entry]:
    out = entries
    if split:
        out = [e for e in out if e.split == split]
    if evidence:
        out = [e for e in out if e.evidence == evidence]
    if source:
        out = [e for e in out if e.source == source]
    if tag:
        k, v = tag
        out = [e for e in out if e.tags.get(k) == v
               or (isinstance(e.tags.get(k), list) and v in e.tags[k])]
    return out


def summary(entries: list[Entry]) -> dict:
    """Đếm theo tập, theo bằng chứng, và theo từng nhãn — dùng để thấy NGAY chỗ corpus còn trống."""
    out: dict[str, Any] = {"total": len(entries)}
    for key in ("split", "evidence", "source"):
        c: dict[str, int] = defaultdict(int)
        for e in entries:
            c[getattr(e, key)] += 1
        out[key] = dict(sorted(c.items()))
    tagc: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for e in entries:
        for k, v in e.tags.items():
            for one in (v if isinstance(v, list) else [v]):
                tagc[k][str(one)] += 1
    out["tags"] = {k: dict(sorted(v.items(), key=lambda kv: -kv[1])) for k, v in tagc.items()}
    return out


#: Các nhóm mà corpus PHẢI phủ. Khoá = tên nhãn, giá trị = các giá trị bắt buộc có mặt.
#: `coverage()` so danh sách này với thực tế và trả về CHỖ CÒN TRỐNG — đó là điểm của cả bảng.
REQUIRED: dict[str, list[str]] = {
    "face_shape": ["oval", "round", "square", "long", "heart", "diamond"],
    "jaw": ["wide", "medium", "narrow"],
    "cheekbone": ["high", "normal"],
    "chin": ["short", "medium", "long"],
    "asymmetry": ["low", "medium", "high"],
    "pose": ["frontal", "yaw15", "yaw30", "yaw45", "yaw60"],
    "pitch": ["up", "level", "down"],
    "roll": ["upright", "tilted"],
    "expression": ["neutral", "smile", "mouth_open", "pucker", "brow_raise", "squint"],
    "occlusion": ["none", "bangs", "hair_one_side", "hair_on_jaw", "glasses", "hat",
                  "hand", "product", "earring"],
    "condition": ["studio", "high_contrast", "lowlight", "soft_focus", "jpeg_low",
                  "closeup", "half_body"],
    "skin_tone": ["very_light", "light", "intermediate", "tan", "brown", "dark"],
}


def coverage(entries: list[Entry], min_per_cell: int = 3) -> dict:
    """
    Nhóm nào ĐỦ, nhóm nào THIẾU, nhóm nào TRỐNG HẲN — trên ảnh thật và trên toàn bộ, tách riêng.

    Tách riêng vì một ô chỉ được lấp bằng ảnh tổng hợp thì KHÔNG bằng ô có ảnh thật, và người
    đọc báo cáo phải thấy được điều đó mà không cần hỏi.
    """
    real = [e for e in entries if e.evidence == "real"]

    def count(pool: list[Entry], k: str, v: str) -> int:
        n = 0
        for e in pool:
            t = e.tags.get(k)
            if t == v or (isinstance(t, list) and v in t):
                n += 1
        return n

    rows = {}
    for k, vals in REQUIRED.items():
        rows[k] = {v: {"real": count(real, k, v), "all": count(entries, k, v)} for v in vals}
    gaps = [f"{k}={v}" for k, vs in rows.items() for v, c in vs.items() if c["all"] < min_per_cell]
    synth_only = [f"{k}={v}" for k, vs in rows.items() for v, c in vs.items()
                  if c["real"] == 0 and c["all"] >= min_per_cell]
    return {"min_per_cell": min_per_cell, "cells": rows,
            "gaps": sorted(gaps), "synthetic_only": sorted(synth_only)}


def main() -> int:
    es = load()
    if not es:
        print("chưa có manifest.json — chạy bench/corpus/run.py build")
        return 1
    s = summary(es)
    print(json.dumps({k: s[k] for k in ("total", "split", "evidence", "source")},
                     indent=1, ensure_ascii=False))
    cov = coverage(es)
    print(f"\nô còn trống (<{cov['min_per_cell']} ảnh): {len(cov['gaps'])}")
    for g in cov["gaps"]:
        print("   ", g)
    print(f"\nô CHỈ có ảnh tổng hợp: {len(cov['synthetic_only'])}")
    for g in cov["synthetic_only"]:
        print("   ", g)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
