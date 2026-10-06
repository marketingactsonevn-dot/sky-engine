"""
ĐỢT 3 — MÁY CANH CHO 57 NÚM VỪA ĐƯỢC NÂNG LÊN TRUNG TÂM CẤU HÌNH.

Chạy độc lập, không cần pytest:

    engine/.venv/bin/python engine/tests/test_hub_knobs.py

=================================================================================================
BỘ KIỂM NÀY CANH BA LOẠI HỎNG, VÀ CẢ BA ĐỀU IM LẶNG
=================================================================================================
1. **Nâng một hằng số lên thành núm mà GÕ SAI GIÁ TRỊ MẶC ĐỊNH.** Engine đổi hành vi ngay lập
   tức trên MỌI ảnh, không một dòng log. Đây là loại hỏng tệ nhất của cả đợt: người dùng chưa
   chạm vào Hub mà ảnh đã khác. Cổng `bit-parity` so từng bit mặc định mới với hằng số module.

2. **Khai dải [min, max] không chứa chính giá trị mặc định.** `EngineTuning.from_dict` KẸP
   cứng vào dải, nên chỉ cần một lần lưu-rồi-nạp là mặc định bị kéo về mép dải — và cũng không
   một dòng log. Cổng `dải chứa mặc định` + `lưu-nạp không đổi số` canh chỗ đó.

3. **Núm có mặt trên bảng mà KHÔNG MODULE NÀO ĐỌC.** Repo đã dọn 15 núm như vậy và vừa dọn
   tiếp 6 núm khác ở đợt 2. Cổng `sống` gọi `pipeline.apply` THẬT trên ẢNH THẬT, và mỗi ca có
   CHỨNG ĐỐI CHIẾU: đặt núm về đúng mặc định phải ra ĐÚNG 0 px.

Cổng `sống` chỉ chạy 6 núm đại diện (một cho mỗi họ) vì mỗi lượt `apply` là vài giây. Bảng đo
đầy đủ 57 núm × 3 ảnh nằm trong báo cáo đợt 3; ở đây là lưới an toàn thường ngày.
"""
from __future__ import annotations

import dataclasses
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import (blemish, core, freqsep, landmarks, makeup, masks,        # noqa: E402
                     params, pipeline, registry, skintone, tuning)

ROOT = Path(__file__).resolve().parents[2]
DEMO = ROOT / "Demo" / "Ảnh Raw demo"
LONG_EDGE = 900

#: 57 núm đợt 3 chia theo BẢNG DỰ PHÒNG mà module đang đọc. Bảng nào cũng đọc qua
#: `getattr(t, tên, mặc_định)`, nên chỉ cần trường tồn tại là module tự dùng — đó là lý do
#: đợt này KHÔNG phải sửa một dòng nào trong blemish/freqsep/makeup/skintone.
PROMOTED: dict[str, dict] = {
    "blemish.py": blemish._FALLBACK,
    "freqsep.py": freqsep._PENDING,
    "makeup.py": makeup.PENDING_KNOBS,
    "skintone.py": skintone.PENDING_KNOBS,
}

#: Hai núm CỐ Ý ở lại làm hằng nội bộ, kèm số đo chứng minh. Bộ kiểm giữ tên chúng để ngày ai
#: đó nâng lên thì phải nâng kèm một phép đo mới, chứ không nâng vì "cho đủ bộ".
KEPT_INTERNAL = {
    "lab_quant": "sàn chống chia-cho-0 của độ gợn Lab; 0.3 → 1.0 đổi ĐÚNG 0 px trên 3 ảnh",
    "submental_radius": "0.020 → 0.150 chỉ đổi 0–5 px, max|Δ| ≤ 0.53/255 (dưới nửa bước 8-bit)",
}

_FX: dict = {}


def _fx(name: str):
    if name not in _FX:
        src = core.imread(str(DEMO / name))
        h, w = src.shape[:2]
        s = min(1.0, LONG_EDGE / max(h, w))
        bgr = core.to_float(cv2.resize(src, (max(1, round(w * s)), max(1, round(h * s))),
                                       interpolation=cv2.INTER_AREA))
        t = tuning.EngineTuning()
        faces = landmarks.detect(bgr, oval_points=t.oval_points)
        assert faces, f"fixture không dò được mặt: {name}"
        _FX[name] = (bgr, faces, t)
    return _FX[name]


def _run(name: str, setter, over: dict):
    bgr, faces, t0 = _fx(name)
    t = dataclasses.replace(t0, **over) if over else t0
    p = params.RetouchParams()
    setter(p)
    caches = []
    for f in faces:
        box = pipeline._crop_for(bgr.shape[:2], f, t, p)
        sub, sub_face = pipeline._crop(bgr, f, box)
        caches.append(masks.MaskCache(sub, sub_face, t))
    return pipeline.apply(bgr, p, t, faces=list(faces), caches=caches)


def _delta(a, b) -> tuple[int, float]:
    d = np.abs(a.astype(np.float64) - b.astype(np.float64)).max(axis=2) * 255.0
    return int((d > 0.5).sum()), float(d.max())


# =================================================================================================
# Cổng 1 — MẶC ĐỊNH MỚI PHẢI TRÙNG HẰNG SỐ MODULE TỪNG BIT
# =================================================================================================

def gate_bit_parity() -> list[str]:
    """
    Nâng một hằng lên thành núm KHÔNG ĐƯỢC PHÉP đổi hành vi mặc định của engine.

    Gõ 0.55 thành 0.5 ở đây là mọi ảnh xuất ra từ hôm nay khác mọi ảnh đã duyệt hôm qua, mà
    không có gì báo. Bảng dự phòng của module vẫn giữ con số gốc, nên so hai bên là bắt được.
    """
    t = tuning.EngineTuning()
    bad = []
    for src, table in PROMOTED.items():
        for name, raw in table.items():
            if not hasattr(t, name):
                continue
            want = raw[0] if isinstance(raw, tuple) else raw
            if isinstance(want, dict):
                continue
            got = float(getattr(t, name))
            if abs(got - float(want)) > 1e-12:
                bad.append(f"{src}:{name} tuning={got!r} ≠ hằng module={want!r}")
    return bad


# =================================================================================================
# Cổng 2 — DẢI KHAI BÁO PHẢI CHỨA CHÍNH MẶC ĐỊNH
# =================================================================================================

def gate_range_contains_default() -> list[str]:
    """
    `from_dict` KẸP giá trị vào [lo, hi]. Khai dải không chứa mặc định thì lần lưu cấu hình đầu
    tiên đã lặng lẽ kéo mặc định về mép dải — và đó là bài học `params.from_dict` bỏ khoá lạ
    IM LẶNG, chỉ đổi chỗ xảy ra.
    """
    bad = []
    for k in tuning.EngineTuning.schema():
        d = k["default"]
        if isinstance(d, (list, tuple, bool, str)):
            continue
        if not (k["min"] <= d <= k["max"]):
            bad.append(f"{k['key']}: mặc định {d} ngoài dải [{k['min']}, {k['max']}]")
    return bad


def gate_roundtrip() -> list[str]:
    """Lưu rồi nạp lại phải ra ĐÚNG con số cũ — phép thử thật cho cổng 2."""
    t0 = tuning.EngineTuning()
    t1 = tuning.EngineTuning.from_dict({k["key"]: k["default"]
                                        for k in tuning.EngineTuning.schema()})
    bad = []
    for f in dataclasses.fields(t0):
        a, b = getattr(t0, f.name), getattr(t1, f.name)
        if isinstance(a, float) and abs(a - float(b)) > 1e-12:
            bad.append(f"{f.name}: {a} → {b} sau một vòng lưu-nạp")
    return bad


# =================================================================================================
# Cổng 3 — SỔ ĐĂNG KÝ PHẢI CÓ MÔ TẢ CHO MỌI NÚM MỚI
# =================================================================================================

def gate_described() -> list[str]:
    """
    Núm không có câu "vặn lên thì sao / vặn xuống thì sao" là núm người dùng không dám chạm.

    Đó là yêu cầu Đại ca đặt cho cả Trung tâm cấu hình, nên nó là một CỔNG chứ không phải một
    lời khuyên. Chỉ soi 57 núm đợt 3 — các núm cũ đang được đổ dần và không phải việc của file
    này.
    """
    t = tuning.EngineTuning()
    new = {n for table in PROMOTED.values() for n in table if hasattr(t, n)}
    spec = {p.key: p for g in registry.REGISTRY for p in g.params}
    bad = []
    for name in sorted(new):
        p = spec.get(name)
        if p is None:
            bad.append(f"{name}: sổ đăng ký không có dòng nào")
            continue
        for fld in ("higher_vi", "higher_en", "lower_vi", "lower_en"):
            if not getattr(p, fld).strip():
                bad.append(f"{name}: thiếu {fld}")
    return bad


def gate_kept_internal() -> list[str]:
    """Hai hằng cố ý giữ lại KHÔNG được lặng lẽ trở thành núm."""
    t = tuning.EngineTuning()
    return [f"{n} đã lên EngineTuning — nếu cố ý thì phải kèm số đo mới ({why})"
            for n, why in KEPT_INTERNAL.items() if hasattr(t, n)]


# =================================================================================================
# Cổng 4 — SỐNG THẬT: vặn trường THẬT thì ảnh đổi, để mặc định thì ĐÚNG 0 px
# =================================================================================================

def _a_unify(p):
    p.tone.unify_body = 100.0


def _a_chin(p):
    p.reshape.double_chin = 30.0


def _a_blemish(p):
    p.blemish.blemish_amount = 100.0
    p.blemish.remove_moles = True


def _a_surface(p):
    p.skin.texture_preset = "dewy"
    p.skin.glossiness = 100.0


def _a_lips(p):
    p.makeup.enabled = True
    p.makeup.lips.amount = 100.0


def _a_hair(p):
    p.makeup.enabled = True
    p.makeup.hair.amount = 100.0


#: Một ca cho mỗi HỌ núm. Giá trị thử chọn đủ xa mặc định để chắc chắn ra khác 0, còn sàn
#: `min_px` chỉ đủ để phân biệt "có chạy" với "không chạy" — khoá chặt hơn là biến bộ kiểm
#: thành bản chụp của một lần hiệu chỉnh.
LIVE_CASES = [
    ("unify_body_strength", _a_unify, 0.30, 2000),
    ("submental_max", _a_chin, 0.25, 500),
    ("blob_sigma_k", _a_blemish, 3.0, 100),
    ("surf_base_pct", _a_surface, 40.0, 2000),
    ("makeup_shade_gain", _a_lips, 0.0, 200),
    ("makeup_hair_shade_gain", _a_hair, 0.0, 2000),
]


def gate_live(img: str = "demo_train_1.JPG") -> list[str]:
    bad = []
    base_cache: dict = {}
    for name, act, val, min_px in LIVE_CASES:
        if act.__name__ not in base_cache:
            base_cache[act.__name__] = _run(img, act, {})
        base = base_cache[act.__name__]

        dflt = getattr(_fx(img)[2], name)
        z, zd = _delta(base, _run(img, act, {name: dflt}))
        if z != 0:
            bad.append(f"{name}: CHỨNG ĐỐI CHIẾU HỎNG — đặt về đúng mặc định {dflt} vẫn đổi "
                       f"{z} px (max|Δ| {zd:.2f}/255)")

        n, d = _delta(base, _run(img, act, {name: val}))
        if n < min_px:
            bad.append(f"{name}: vặn {dflt} → {val} chỉ đổi {n} px (max|Δ| {d:.2f}/255) — "
                       f"NÚM CÂM, sàn {min_px} px")
        else:
            print(f"    {name:26s} {dflt!s:>7} → {val!s:<7} {n:8d} px · max|Δ| {d:5.2f}/255 "
                  f"· mặc định {z} px", flush=True)
    return bad


# =================================================================================================

def main() -> int:
    t = tuning.EngineTuning()
    n_new = len({n for table in PROMOTED.values() for n in table if hasattr(t, n)})
    print(f"bảng núm: {len(tuning.EngineTuning.schema())} núm · trong đó {n_new} núm đọc qua "
          f"bảng dự phòng của module\n")

    rows = [
        ("mặc định mới trùng hằng số module từng bit", gate_bit_parity()),
        ("dải khai báo chứa chính mặc định", gate_range_contains_default()),
        ("lưu rồi nạp lại không đổi một con số nào", gate_roundtrip()),
        ("mọi núm mới có mô tả tăng/giảm song ngữ", gate_described()),
        ("hai hằng cố ý giữ nội bộ vẫn ở ngoài bảng", gate_kept_internal()),
    ]
    print("  đang chạy cổng SỐNG (gọi pipeline.apply thật)…", flush=True)
    rows.append(("núm sống thật + chứng đối chiếu = 0 px", gate_live()))

    bad_total = 0
    for label, bad in rows:
        bad_total += len(bad)
        print(f"  [{'  ok  ' if not bad else ' HỎNG '}] {label:48s} "
              f"{'đạt' if not bad else bad[0]}")
        for extra in bad[1:6]:
            print(f"{'':11s}{extra}")
    print("\n" + "=" * 92)
    print(f"{'ĐẠT' if not bad_total else 'HỎNG'} — {len(rows) - sum(1 for _, b in rows if b)}"
          f"/{len(rows)} cổng")
    return 1 if bad_total else 0


def test_hub_knobs() -> None:
    assert main() == 0


if __name__ == "__main__":
    raise SystemExit(main())
