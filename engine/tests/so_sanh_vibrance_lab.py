"""
SO SÁNH TẬP TRUNG — Vibrance nhận da Lab (mix 1) đối với thước cũ `(r − b)/r` (mix 0, recipe 1–7). Cổng MỞ Lab cho
một recipe (TAY-A20 (a)): chỉ bật khi «mới» đạt cả K1–K3. Dùng chung cho `tests/test_recipe7.py` và chạy tay:

    cd engine && .venv/bin/python tests/so_sanh_vibrance_lab.py [--json ra.json]

ĐỊNH NGHĨA (chốt TRƯỚC khi đo, 26/09 — TAY-A20 (a)):
  · da = hậu nghiệm face-skin + body-skin của `segment.segment` (selfie_multiclass) > 0,8, co 2 px — thước
    độc lập với cả hai bộ nhận da đang so;
  · ngoài da = face + body + hair < 0,05 (tóc bỏ ra: nâu/đỏ, sát biên da), co 2 px; «rực» = C* nguồn ≥ 20;
    «ấm» = sắc h* trong [0°, 100°] (đỏ → cam → vàng — đúng dải thước cũ nhận nhầm là da);
  · mỗi ảnh: TRUNG VỊ ΔC* (sau − trước) trên da, trung vị |Δh*| trên da có C* ≥ 5, trung vị ΔC* trên ngoài da ấm
    rực; vùng < `MIN_PX` pixel không tính; tổng hợp = trung bình các trung vị qua ảnh.
  · Vibrance +50 trên ảnh tuyến tính (đúng chỗ `color.saturation` đứng trong đoạn Camera Raw), đọc Lab sau gamma.

LUẬT ĐẠT (so với thước đang phát hành — không tuyệt đối, không chỉnh theo số đo):
  K1 da không rực thêm: ΔC*_da(mới) ≤ ΔC*_da(cũ) + 0,25
  K2 da không lệch sắc: |Δh*|_da(mới) ≤ |Δh*|_da(cũ) + 0,5°
  K3 màu ấm ngoài da lên ít nhất bằng thước cũ: ΔC*_ấm(mới) ≥ ΔC*_ấm(cũ)
Cột phụ (không vào luật): `ngoai_dC` = mọi sắc ngoài da rực.

KẾT QUẢ 26/09 (20 ảnh demo @800, +50): cũ da ΔC* 4,82 · |Δh*| 0,77° · ấm 5,60 — mới 2,31 · 0,31° · 3,28 ⇒ K1 K2 đạt,
K3 TRƯỢT (màu ấm ngoài da — nền be, gỗ, tường ấm C* 20–35 — lên ÍT hơn ~41 %; demo không có vùng đỏ/cam rực C* ≥ 50 đủ
lớn, đúng ca Lab nhắm tới) ⇒ recipe 7 KHÔNG bật Lab. Đối chứng: `hong_da` trượt K1, `hong_sac` K2, `hong_am` K3.
"""
from __future__ import annotations

import dataclasses
import json
import sys
from pathlib import Path

import cv2
import numpy as np

ENGINE = Path(__file__).resolve().parents[1]
if str(ENGINE) not in sys.path:
    sys.path.insert(0, str(ENGINE))

from retouch import color, core, pipeline, segment  # noqa: E402
from retouch.tuning import EngineTuning  # noqa: E402

DEMO = ENGINE.parent / "Demo" / "Ảnh Raw demo"
#: 20 ảnh demo cố định (không chọn theo kết quả): bốn BCPP + demo_train 1–16.
ANH = (["BCPP_03062026_L3_8.JPG", "BCPP_09072026_L1_12.JPG", "BCPP_16062026_L1_11.JPG", "BCPP_24062026_L1 - 22.JPG"]
       + [p.name for i in range(1, 17) for p in sorted(DEMO.glob(f"demo_train_{i}.*"))[:1]])
KHO = 800
VIB = 50.0
MIN_PX = 500


def _hue_deg(lab: np.ndarray) -> np.ndarray:
    return np.degrees(np.arctan2(lab[..., 2], lab[..., 1]))


def _vung(bgr: np.ndarray) -> "tuple[np.ndarray, np.ndarray] | None":
    sf = segment.segment(bgr)
    if sf is None:
        return None
    h, w = bgr.shape[:2]
    up = lambda a: cv2.resize(a, (w, h), interpolation=cv2.INTER_LINEAR)  # noqa: E731
    da_p = up(sf.face + sf.body)
    nguoi = up(sf.face + sf.body + sf.hair)
    k = np.ones((5, 5), np.uint8)
    da = cv2.erode((da_p > 0.8).astype(np.uint8), k).astype(bool)
    ngoai = cv2.erode((nguoi < 0.05).astype(np.uint8), k).astype(bool)
    return da, ngoai


def do_anh(bgr: np.ndarray, vung, bien_the: dict[str, EngineTuning]) -> dict[str, dict[str, float]]:
    """Ba số của mỗi biến thể tuning trên một ảnh (NaN khi vùng quá nhỏ)."""
    da, ngoai = vung
    lab0 = core.to_lab(bgr)
    c0, h0 = np.hypot(lab0[..., 1], lab0[..., 2]), _hue_deg(lab0)
    am = ngoai & (c0 >= 20.0) & (h0 >= 0.0) & (h0 <= 100.0)
    da_sac = da & (c0 >= 5.0)
    lin = core.linear(bgr)
    ra = {}
    for ten, t in bien_the.items():
        lab = core.to_lab(np.clip(core.gamma(np.clip(color.saturation(lin.copy(), VIB, 0.0, t), 0, 1)), 0, 1))
        c1 = np.hypot(lab[..., 1], lab[..., 2])
        dh = np.abs((_hue_deg(lab) - h0 + 180.0) % 360.0 - 180.0)
        med = lambda a, m: float(np.median(a[m])) if int(m.sum()) >= MIN_PX else float("nan")  # noqa: E731
        ra[ten] = {"da_dC": med(c1 - c0, da), "da_dh": med(dh, da_sac), "am_dC": med(c1 - c0, am),
                   "ngoai_dC": med(c1 - c0, ngoai & (c0 >= 20.0)), "n_da": int(da.sum()), "n_am": int(am.sum())}
    return ra


def bien_the_chuan(t: EngineTuning | None = None) -> dict[str, EngineTuning]:
    """cũ = thước đang phát hành (mix 0); mới = recipe 7; hai ĐỐI CHỨNG hỏng cố ý (phải trượt đúng luật của nó)."""
    t = t or EngineTuning()
    return {
        "cu": dataclasses.replace(t, color_skin_lab_mix=0.0),
        "moi": dataclasses.replace(t, color_skin_lab_mix=1.0),
        # hỏng K1/K2: bỏ chừa da ⇒ da rực lên như mọi màu nhạt
        "hong_da": dataclasses.replace(t, color_skin_lab_mix=1.0, color_skin_protect=0.0),
        # hỏng K3: thước cũ chừa TỐI ĐA ⇒ màu ấm ngoài da (bị thước cũ nhận là da) bị ghìm hơn bản phát hành
        "hong_am": dataclasses.replace(t, color_skin_lab_mix=0.0, color_skin_protect=1.0),
        # hỏng K2: bỏ chừa da + biên độ gấp đôi (trần núm 3,0) ⇒ sắc da trôi
        "hong_sac": dataclasses.replace(t, color_skin_lab_mix=1.0, color_skin_protect=0.0, color_vibrance_strength=3.0),
    }


def tong_hop(ds: list[dict]) -> dict[str, dict[str, float]]:
    ten = ds[0].keys()
    return {k: {m: float(np.nanmean([d[k][m] for d in ds])) for m in ("da_dC", "da_dh", "am_dC", "ngoai_dC")}
            for k in ten}


def dat(tong: dict, ten: str) -> dict[str, bool]:
    cu, x = tong["cu"], tong[ten]
    return {"K1": x["da_dC"] <= cu["da_dC"] + 0.25, "K2": x["da_dh"] <= cu["da_dh"] + 0.5,
            "K3": x["am_dC"] >= cu["am_dC"]}


def chay(anh: list[str] = ANH) -> tuple[dict, list]:
    bt = bien_the_chuan(pipeline._tuning())
    ds, chi_tiet = [], []
    for ten in anh:
        bgr, _ = pipeline._load(DEMO / ten, KHO)
        vung = _vung(bgr)
        if vung is None:
            continue
        d = do_anh(bgr, vung, bt)
        ds.append(d)
        chi_tiet.append({"anh": ten, **{k: {m: round(v, 3) for m, v in x.items()} for k, x in d.items()}})
    return tong_hop(ds), chi_tiet


if __name__ == "__main__":
    tong, ct = chay()
    for dong in ct:
        print(dong["anh"], {k: (v["da_dC"], v["da_dh"], v["am_dC"], v["n_am"]) for k, v in dong.items() if k != "anh"})
    print("\nTỔNG (trung bình trung vị):")
    for k, v in tong.items():
        print(f"  {k:8s} da ΔC* {v['da_dC']:.3f} · da |Δh*| {v['da_dh']:.3f}° · ấm ngoài da ΔC* {v['am_dC']:.3f}"
              f" · (mọi sắc ngoài da {v['ngoai_dC']:.3f})  {dat(tong, k)}")
    if "--json" in sys.argv:
        Path(sys.argv[sys.argv.index("--json") + 1]).write_text(
            json.dumps({"tong": tong, "dat": {k: dat(tong, k) for k in tong}, "anh": ct}, indent=1, ensure_ascii=False))
