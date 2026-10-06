#!/usr/bin/env python3
"""
BẢN KHAI «LOẠI PHÉP / QUY TẮC TỈ LỆ» — MÁY CANH (HM-RT-25). Luật ở đầu `retouch/khai_loai.py`.

Lời khai chỉ có giá trị khi nó ĐÚNG và ĐỦ. File này canh cả hai, bằng PHÉP ĐO chứ không bằng danh sách:

  ĐỦ   · mọi trường lá của mọi nhóm CHUỖI MÀU (suy từ chữ ký `color.apply`) có lời khai — thiếu ⇒ đỏ đúng tên;
       · nhóm NGOÀI chuỗi màu: khai trọn, hoặc nằm trong sổ nợ `CHUA_KHAI` (chỉ được BỚT; khai nửa nhóm đỏ,
         nhóm mới không khai cũng đỏ);
       · nhóm chuỗi màu suy từ chữ ký TRÙNG lời gọi `color.apply` thật trong `pipeline.py` (AST).
  ĐÚNG · `diem`: bộ «mọi trường điểm cùng bật» trên ảnh quét sắc độ — hoán vị pixel trước hay sau
         `color.apply` cho cùng ảnh (phép điểm) — và TỪNG trường điểm có tác dụng trong bộ ấy (không thì
         bộ thử không chứng minh gì cho trường đó);
       · `khong_gian`: bật riêng TỪNG trường ⇒ phép hoán vị VỠ (khai thừa «không gian» là mất tốc độ oan);
       · `ban_kinh` trỏ núm có thật, đơn vị `×cạnh dài`, và có module engine đọc nó.
  TRÙNG BIT · khối LUT dựng qua bản khai (`lut_keo._ap` mới) TRÙNG BIT bản gõ tay cũ trên 50 công thức;
         đối chứng: bản KHÔNG tắt trường không gian khác bản cũ trên các công thức có thanh không gian.
  SINH · `app/src/lib/khaiLoaiPhep.ts` trên đĩa == đầu ra `app/scripts/retouch/gen-khai-loai.py`.
  K1   · trường giả khai không gian và trường giả CHƯA khai đều bị `_tat` đưa về mặc định (chậm, không sai),
         trường chưa khai ghi `_LOG.error`; ĐỐI CHỨNG: lối gõ tay cũ để lọt trường giả.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_khai_loai.py -q
Gate:  npm run check:retouch:khai-loai   (file này + test_lut_keo.py + nửa app check-khai-loai.ts)
"""
from __future__ import annotations

import ast
import dataclasses
import importlib.util
import logging
import random
import re
import sys
from pathlib import Path
from typing import get_type_hints

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import color, khai_loai, lut_keo, tuning  # noqa: E402
from retouch.khai_loai import DIEM, KHONG_GIAN, TI_LE_ANH, khai  # noqa: E402
from retouch.params import ColorParams, RetouchParams  # noqa: E402

KHO = ROOT.parent
T = tuning.EngineTuning()
pytestmark = pytest.mark.filterwarnings("ignore:.*encountered in matmul:RuntimeWarning")  # xem test_gpu_khai.py

#: Nhóm NGOÀI chuỗi màu CHƯA khai — sổ nợ có chủ, CHỈ ĐƯỢC BỚT. Chưa có người tiêu thụ `loai`/`scale` cho
#: chúng (khối LUT chỉ chạm chuỗi màu); khai khi làm «xuất nhanh ở khổ đích» hoặc khi nhóm có việc cần tới.
#: Làn Chi tiết (HM-RT-20/21/22) khai `sharpen`/`noise` rồi GỠ khỏi sổ. Nhóm MỚI không được vào sổ này.
CHUA_KHAI = frozenset({
    "sharpen", "noise", "vignette", "crop", "tone", "restore", "blemish", "wrinkle", "skin", "hair_restore",
    "light", "reshape", "heal", "liquify", "local", "background", "makeup", "design",
})

#: Tác dụng tối thiểu (float 0..1) để coi một trường là «có chạm» trong bộ thử — ~0,1/255.
TAC_DUNG_MIN = 4e-4
#: Trần lệch của phép hoán vị cho phép ĐIỂM — số đo thật ở docstring `test_khai_diem_la_phep_diem_that`.
HOAN_VI_DIEM_MAX = 1e-5
#: Sàn lệch của phép hoán vị cho phép KHÔNG GIAN — ~0,26/255, cách trần điểm HAI bậc. Đo 24/09 (ảnh thử 64²):
#: riêng từng thanh ở 60 ⇒ brilliance 0,047 · dehaze 0,113 · clarity 0,326 · texture 0,491; chồng lên bộ nặng
#: (đối chứng dưới) brilliance còn 0,0078 — nên sàn đặt theo trần điểm, không theo độ lớn «trông rõ».
HOAN_VI_KG_MIN = 1e-3


# =================================================================================================
# Đầu vào
# =================================================================================================


def _hints() -> dict:
    return get_type_hints(RetouchParams)


def _chuoi() -> list[str]:
    return [nhom for _, nhom in khai_loai.nhom_chuoi_mau()]


@pytest.fixture(scope="module")
def anh() -> np.ndarray:
    """Ảnh BGR float32 64×64: 48 hàng quét SẮC ĐỘ theo cột (đủ tám dải HSL / chín dải selective) × ba mức bão
    hoà × tám mức sáng, 16 hàng XÁM tuyến tính (trung tính / trắng / đen cho selective). Tổng hợp để mọi dải
    màu chắc chắn có pixel — ảnh mặt thật không có lục/lam/tím đủ để phép «có tác dụng» tin được."""
    n = 64
    hsv = np.zeros((48, n, 3), np.float32)
    hsv[..., 0] = np.linspace(0.0, 360.0, n, endpoint=False, dtype=np.float32)[None, :]
    hang = np.arange(48)
    hsv[..., 1] = (0.25 + 0.375 * ((hang // 8) % 3))[:, None]
    hsv[..., 2] = (0.10 + 0.85 * (hang % 8) / 7.0)[:, None]
    mau = cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR)
    xam = np.repeat(np.linspace(0.0, 1.0, 16 * n, dtype=np.float32).reshape(16, n)[..., None], 3, axis=2)
    return np.ascontiguousarray(np.clip(np.vstack([mau, xam]), 0.0, 1.0))


@pytest.fixture(scope="module")
def lut(tmp_path_factory) -> str:
    """LUT tổng hợp 9³ (ấm + nén lam) — không phụ thuộc `vendor/luts` (symlink ngoài git)."""
    n = 9
    dong = [f"LUT_3D_SIZE {n}"]
    for b in range(n):
        for g in range(n):
            for r in range(n):
                dong.append(f"{(r / (n - 1)) ** 0.8:.6f} {g / (n - 1):.6f} {b / (n - 1) * 0.85:.6f}")
    f = tmp_path_factory.mktemp("lut") / "hm_rt_25.cube"
    f.write_text("\n".join(dong) + "\n", encoding="utf-8")
    return str(f)


def _bo_nang(lut_path: str) -> dict:
    """MỌI trường ĐIỂM của chuỗi màu cùng bật, ở mức có tác dụng trên ảnh thử (tác dụng từng trường được đo)."""
    dai = ("red", "orange", "yellow", "green", "aqua", "blue", "purple", "magenta")
    dai_sel = ("reds", "yellows", "greens", "cyans", "blues", "magentas", "whites", "neutrals", "blacks")
    return {
        "color": {"temperature": 30, "tint": -20, "exposure": 0.4, "contrast": 25, "highlights": -30,
                  "shadows": 30, "whites": 15, "blacks": -15, "vibrance": 40, "saturation": 20,
                  "lut_path": lut_path, "lut_amount": 70,
                  # HM-RT-06 — trường PHỤ của saturation: chỉ chạm ảnh khi saturation DƯƠNG (nên −20 cũ ⇒ +20).
                  "saturation_skin_protect": 70},
        "levels": {"in_black": 12, "in_white": 238, "gamma": 1.25, "out_black": 10, "out_white": 242,
                   "channel": "g",
                   # HM-RT-11 — ba bộ kênh, mỗi trường lệch mặc định để bộ thử CHẠM từng lá.
                   **{k: {"in_black": 8 + i, "in_white": 246 - i, "gamma": 1.1 + 0.05 * i,
                          "out_black": 4 + i, "out_white": 250 - i} for i, k in enumerate("rgb")}},
        "curve": {"rgb": [0, 0, 0.3, 0.26, 0.7, 0.76, 1, 1], "r": [0, 0, 0.5, 0.56, 1, 1],
                  "g": [0, 0, 0.5, 0.45, 1, 1], "b": [0, 0.04, 0.5, 0.53, 1, 0.97],
                  "para_highlights": -20, "para_lights": 15, "para_darks": -12, "para_shadows": 18,
                  "split_shadow": 0.22, "split_mid": 0.53, "split_highlight": 0.78,
                  "mode": "filmlike"},   # HM-RT-04 — chế độ ≠ mặc định để bộ thử CHẠM trường này
        "hsl": {d: {"hue": 25, "saturation": -30, "luminance": 20} for d in dai},
        "selective": {**{d: {"cyan": 25, "magenta": -20, "yellow": 15, "black": 20} for d in dai_sel},
                      "mode": "absolute"},
        "grading": {"shadows": {"hue": 220, "sat": 35, "lum": -10}, "midtones": {"hue": 30, "sat": 25, "lum": 8},
                    "highlights": {"hue": 50, "sat": 30, "lum": 6}, "master": {"hue": 300, "sat": 15, "lum": 5},
                    "blending": 70, "balance": 15},
        "calibration": {"shadow_tint": 25, "red_hue": 25, "red_sat": -25, "green_hue": -25, "green_sat": 25,
                        "blue_hue": 25, "blue_sat": -25},
    }


def _don_memo() -> None:
    color._MEMO = color._DoanMemo()


def _ap(anh: np.ndarray, p: RetouchParams) -> np.ndarray:
    """Chuỗi màu ĐẦY ĐỦ (không tắt gì) của công thức `p` — memo trinh mỗi lượt."""
    _don_memo()
    kw = {ts: getattr(p, nhom) for ts, nhom in khai_loai.nhom_chuoi_mau()}
    return np.asarray(color.apply(anh.copy(), t=T, **kw), dtype=np.float32)


def _dat(d: dict, duong: str, v) -> dict:
    """Bản sao sâu của dict công thức với `a.b.c` = v."""
    import copy
    ra = copy.deepcopy(d)
    o = ra
    ks = duong.split(".")
    for k in ks[:-1]:
        o = o.setdefault(k, {})
    o[ks[-1]] = v
    return ra


def _mac_dinh_la(nhom: str, duong: str):
    o = getattr(RetouchParams(), nhom)
    for k in duong.split("."):
        o = getattr(o, k)
    return o


def _lech_hoan_vi(anh: np.ndarray, p: RetouchParams) -> float:
    """max|f(P·x) − P·f(x)| với P là một hoán vị pixel cố định."""
    h, w, _ = anh.shape
    hv = np.random.default_rng(25).permutation(h * w)
    xao = anh.reshape(-1, 3)[hv].reshape(h, w, 3)
    a = _ap(np.ascontiguousarray(xao), p).reshape(-1, 3)
    b = _ap(anh, p).reshape(-1, 3)[hv]
    return float(np.abs(a - b).max())


# =================================================================================================
# ĐỦ
# =================================================================================================


def test_nhom_chuoi_mau_trung_loi_goi_color_apply_that():
    """Chữ ký `color.apply` (nguồn suy) ⟺ lời gọi THẬT trong `pipeline.py`: cùng tham số, cùng nhóm."""
    cay = ast.parse((ROOT / "retouch" / "pipeline.py").read_text(encoding="utf-8"))
    goi = [n for n in ast.walk(cay) if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)
           and n.func.attr == "apply" and isinstance(n.func.value, ast.Name) and n.func.value.id == "color"]
    assert len(goi) == 1, f"pipeline.py có {len(goi)} lời gọi color.apply — phép so cần đúng một"
    (g,) = goi

    def nhom_cua(nut) -> str | None:
        if isinstance(nut, ast.Attribute) and isinstance(nut.value, ast.Name) and nut.value.id == "params":
            return nut.attr
        return None

    that = {("p", nhom_cua(g.args[1]))} | {(k.arg, nhom_cua(k.value)) for k in g.keywords if nhom_cua(k.value)}
    assert that == set(khai_loai.nhom_chuoi_mau()), (sorted(that), khai_loai.nhom_chuoi_mau())


def test_moi_truong_chuoi_mau_deu_khai():
    thieu = {nhom: khai_loai.chua_khai(_hints()[nhom]) for nhom in _chuoi()}
    thieu = {k: v for k, v in thieu.items() if v}
    assert not thieu, ("trường chuỗi màu CHƯA KHAI loại phép — thêm `metadata=khai(...)` trong params.py "
                       f"(luật ở đầu retouch/khai_loai.py): {thieu}")
    assert sum(len(khai_loai.la_khai(_hints()[n])) for n in _chuoi()) > 100      # đối chứng: có mà đếm


def test_nhom_ngoai_chuoi_khai_tron_hoac_nam_trong_so():
    hints = _hints()
    nhom_goc = {ten for ten, kieu in hints.items() if isinstance(kieu, type) and dataclasses.is_dataclass(kieu)}
    ngoai = sorted(nhom_goc - set(_chuoi()))
    assert CHUA_KHAI <= set(ngoai), f"sổ CHUA_KHAI có tên không phải nhóm ngoài chuỗi: {sorted(CHUA_KHAI - set(ngoai))}"
    loi = []
    for nhom in ngoai:
        co, chua = len(khai_loai.la_khai(hints[nhom])), khai_loai.chua_khai(hints[nhom])
        if nhom in CHUA_KHAI and co:
            loi.append(f"{nhom}: đã khai {co} trường — khai TRỌN rồi gỡ khỏi CHUA_KHAI" if chua
                       else f"{nhom}: đã khai trọn — gỡ khỏi CHUA_KHAI")
        if nhom not in CHUA_KHAI and chua:
            loi.append(f"{nhom}: nhóm mới/đã gỡ khỏi sổ mà còn {len(chua)} trường chưa khai: {chua[:6]}")
    assert not loi, loi


def test_tu_vung_nem_ngay_luc_khai():
    for sai in (lambda: khai("khac"), lambda: khai(DIEM, TI_LE_ANH), lambda: khai(KHONG_GIAN),
                lambda: khai(DIEM, ban_kinh="color_texture_radius"), lambda: khai(KHONG_GIAN, "cm")):
        with pytest.raises(ValueError):
            sai()


def test_ban_kinh_tro_num_that_don_vi_canh_dai_va_co_nguoi_doc():
    num = {f.name: f.metadata.get("knob") for f in dataclasses.fields(tuning.EngineTuning)}
    nguon = "\n".join(p.read_text(encoding="utf-8") for p in (ROOT / "retouch").glob("*.py")
                      if p.name != "tuning.py")
    co = 0
    for nhom in _chuoi():
        for duong, kh in khai_loai.la_khai(_hints()[nhom]).items():
            if not kh.ban_kinh:
                continue
            co += 1
            assert kh.ban_kinh in num, f"{nhom}.{duong}: núm {kh.ban_kinh} không có trong EngineTuning"
            assert num[kh.ban_kinh].unit == "×cạnh dài", (duong, num[kh.ban_kinh].unit)
            assert re.search(rf"\.{kh.ban_kinh}\b", nguon), f"{kh.ban_kinh}: không module engine nào đọc"
    # hôm nay: brilliance/texture/clarity/dehaze + bảy thanh tông cục bộ (HM-RT-07, cùng núm color_tcb_radius)
    # — đổi thì sửa số, đừng bỏ phép
    assert co == 11, co


# =================================================================================================
# ĐÚNG — phép hoán vị pixel
# =================================================================================================


def test_khai_diem_la_phep_diem_that(anh, lut):
    """
    Bộ «mọi trường điểm cùng bật»: f(P·x) = P·f(x). Đo 24/09 trên ảnh thử 64²: lệch 0,0 tuyệt đối (mọi bước
    của chuỗi là phép từng-pixel; `core.pmap` chia DẢI HÀNG nên hoán vị không đổi phép tính của pixel nào).
    Trần `HOAN_VI_DIEM_MAX` 1e-5 chừa cho SIMD/đuôi hàng của cv2 — vẫn cách sàn không gian ba bậc.
    """
    bo = _bo_nang(lut)
    p = RetouchParams.from_dict(bo)
    lech = _lech_hoan_vi(anh, p)
    assert lech <= HOAN_VI_DIEM_MAX, f"bộ phép ĐIỂM không bất biến hoán vị: lệch {lech:.3g} — có trường khai `diem` đọc láng giềng?"
    # ĐỐI CHỨNG: cùng bộ + MỘT thanh không gian (như thể ai đó khai nhầm nó là `diem` rồi thêm vào bộ) ⇒ vỡ
    # rõ. Phép đo mù với láng giềng thì ca này xanh và file đỏ.
    for k in ("brilliance", "clarity"):
        sai = _lech_hoan_vi(anh, RetouchParams.from_dict(_dat(bo, f"color.{k}", 60.0)))
        assert sai >= HOAN_VI_KG_MIN, (k, sai)


#: Trường mà bộ nặng PHẢI để ở mặc định (giá trị khác làm câm trường anh em) — phép «chạm» đổi nó sang giá trị
#: này thay vì về mặc định. `color.lut_stage` (HM-RT-31): «cuoi» dời LUT khỏi `color.apply` ⇒ để «cuoi» trong bộ
#: nặng là `lut_path`/`lut_amount` không còn tác dụng; đổi SANG «cuoi» thì LUT biến mất khỏi khối — chạm rõ.
DOI_THU: dict[str, object] = {"color.lut_stage": "cuoi"}


def test_moi_truong_diem_co_tac_dung_trong_bo_thu(anh, lut):
    """Không thì phép hoán vị ở trên không chứng minh gì cho trường đó — bộ thử phải chạm TỪNG trường điểm."""
    bo = _bo_nang(lut)
    goc = _ap(anh, RetouchParams.from_dict(bo))
    khong_cham, so = [], 0
    for nhom in _chuoi():
        for duong, kh in khai_loai.la_khai(_hints()[nhom]).items():
            if kh.loai != DIEM:
                continue
            so += 1
            bo2 = _dat(bo, f"{nhom}.{duong}", DOI_THU.get(f"{nhom}.{duong}", _mac_dinh_la(nhom, duong)))
            tac = float(np.abs(_ap(anh, RetouchParams.from_dict(bo2)) - goc).max())
            if tac < TAC_DUNG_MIN:
                khong_cham.append(f"{nhom}.{duong} ({tac:.2g})")
    assert not khong_cham, f"bộ thử không chạm {len(khong_cham)}/{so} trường điểm — sửa `_bo_nang`: {khong_cham}"
    assert so > 100, so


def test_khai_khong_gian_la_khong_gian_that(anh):
    """Bật riêng TỪNG trường khai `khong_gian` ⇒ phép hoán vị VỠ rõ. Khai thừa là mất đường LUT oan."""
    so, oan = 0, []
    for nhom in _chuoi():
        for duong, kh in khai_loai.la_khai(_hints()[nhom]).items():
            if kh.loai != KHONG_GIAN:
                continue
            so += 1
            p = RetouchParams.from_dict({nhom: _dat({}, duong, 60.0)})
            lech = _lech_hoan_vi(anh, p)
            if lech < HOAN_VI_KG_MIN:
                oan.append(f"{nhom}.{duong} (lệch hoán vị {lech:.3g})")
    assert so >= 1 and not oan, f"khai không gian mà hành xử như phép điểm: {oan}"


# =================================================================================================
# TRÙNG BIT — khối LUT dựng qua bản khai vs bản gõ tay cũ
# =================================================================================================


def _ap_cu(grid: np.ndarray, p: RetouchParams, t) -> np.ndarray:
    """`lut_keo._ap` VERBATIM as before HM-RT-25 — the bit-identical ruler."""
    c = dataclasses.replace(p.color, brilliance=0.0, texture=0.0, clarity=0.0, dehaze=0.0)
    out = color.apply(grid.copy(), c, t, levels=p.levels, curve=p.curve, hsl=p.hsl,
                      selective=p.selective, grade=p.grading, calibration=p.calibration)
    return np.clip(np.asarray(out, dtype=np.float32), 0.0, 1.0).reshape(-1, 3)


def _ap_khong_tat(grid: np.ndarray, p: RetouchParams, t) -> np.ndarray:
    """Đối chứng: KHÔNG tắt trường không gian nào."""
    out = color.apply(grid.copy(), t=t, **{ts: getattr(p, n) for ts, n in khai_loai.nhom_chuoi_mau()})
    return np.clip(np.asarray(out, dtype=np.float32), 0.0, 1.0).reshape(-1, 3)


def _cong_thuc_ngau_nhien(r: random.Random, lut_path: str) -> dict:
    d = lambda: round(r.uniform(-100.0, 100.0), 1)  # noqa: E731
    mau = {k: d() for k in ("temperature", "tint", "contrast", "highlights", "shadows", "whites", "blacks",
                            "vibrance", "saturation", "brilliance", "texture", "clarity", "dehaze")
           if r.random() < 0.45}
    if r.random() < 0.5:
        mau["exposure"] = round(r.uniform(-2.0, 2.0), 2)
    if r.random() < 0.3:
        mau.update(lut_path=lut_path, lut_amount=round(r.uniform(20, 100)))
    p = {"color": mau}
    if r.random() < 0.4:
        p["levels"] = {"in_black": round(r.uniform(0, 40)), "gamma": round(r.uniform(0.6, 1.8), 2),
                       "channel": r.choice(["rgb", "r", "b"])}
    if r.random() < 0.4:
        p["curve"] = {"rgb": [0, 0, 0.3, round(r.uniform(0.15, 0.45), 3), 1, 1], "para_darks": d()}
    if r.random() < 0.4:
        p["hsl"] = {b: {"hue": d(), "saturation": d(), "luminance": d()} for b in r.sample(
            ["red", "orange", "yellow", "green", "aqua", "blue", "purple", "magenta"], 3)}
    if r.random() < 0.3:
        p["selective"] = {"neutrals": {"cyan": d(), "black": d()}, "mode": r.choice(["relative", "absolute"])}
    if r.random() < 0.3:
        p["grading"] = {"midtones": {"hue": round(r.uniform(0, 360)), "sat": round(r.uniform(0, 60))},
                        "balance": d() / 2}
    if r.random() < 0.25:
        p["calibration"] = {"red_hue": d() / 2, "blue_sat": d() / 2}
    return p


def test_khoi_lut_qua_ban_khai_trung_bit_ban_go_tay_cu_50_cong_thuc(lut):
    grid = lut_keo._luoi(lut_keo.N_LUT)
    r = random.Random(2509)
    bo = [RetouchParams.from_dict(_cong_thuc_ngau_nhien(r, lut)) for _ in range(50)]
    co_kg = khac_doi_chung = 0
    for p in bo:
        _don_memo()
        moi = lut_keo._ap(grid, p, T)
        _don_memo()
        cu = _ap_cu(grid, p, T)
        assert moi.tobytes() == cu.tobytes(), "khối LUT qua bản khai LỆCH bản gõ tay cũ"
        if any(getattr(p.color, k) for k in ("brilliance", "texture", "clarity", "dehaze")):
            co_kg += 1
            _don_memo()
            if not np.array_equal(_ap_khong_tat(grid, p, T), cu):
                khac_doi_chung += 1
    # đối chứng: bộ thử CÓ thanh không gian, và bỏ bước tắt thì khối KHÁC (phép so trùng bit không mù)
    assert co_kg >= 20 and khac_doi_chung == co_kg, (co_kg, khac_doi_chung)


# =================================================================================================
# K1 — trường giả: khai không gian / chưa khai ⇒ về mặc định (chậm, không sai)
# =================================================================================================


def test_truong_gia_khong_gian_va_chua_khai_tu_ve_mac_dinh(caplog):
    Gia = dataclasses.make_dataclass("ColorParamsGiaHmRt25", [
        ("gia_khong_gian", float, dataclasses.field(default=0.0, metadata=khai(KHONG_GIAN, TI_LE_ANH))),
        ("gia_chua_khai", float, dataclasses.field(default=0.0)),
    ], bases=(ColorParams,))
    o = Gia(exposure=1.0, clarity=30.0, gia_khong_gian=50.0, gia_chua_khai=20.0)
    with caplog.at_level(logging.ERROR, logger="retouch.khai_loai"):
        t = khai_loai._tat(o)
    assert (t.exposure, t.clarity, t.gia_khong_gian, t.gia_chua_khai) == (1.0, 0.0, 0.0, 0.0)
    assert "gia_chua_khai" in caplog.text and "gia_khong_gian" not in caplog.text
    assert khai_loai.chua_khai(Gia) == ["gia_chua_khai"]
    loai = dict(khai_loai.loai_cap_1(Gia))
    assert loai["gia_khong_gian"] == loai["gia_chua_khai"] == KHONG_GIAN and loai["exposure"] == DIEM
    # ĐỐI CHỨNG: lối gõ tay cũ của `lut_keo._ap` để lọt cả hai trường giả vào khối — đúng lỗi mục này chặn
    cu = dataclasses.replace(o, brilliance=0.0, texture=0.0, clarity=0.0, dehaze=0.0)
    assert (cu.gia_khong_gian, cu.gia_chua_khai) == (50.0, 20.0)


def test_khong_co_gi_de_tat_thi_giu_nguyen_doi_tuong():
    p = RetouchParams()
    kw = khai_loai.chuoi_diem(p)
    assert kw["levels"] is p.levels and kw["hsl"] is p.hsl       # nhóm toàn điểm: không chép, không cấp phát
    assert kw["p"] is not p.color and kw["p"] == p.color          # nhóm có trường không gian: bản sao, cùng giá trị


# =================================================================================================
# SINH — file TS của app khớp nguồn
# =================================================================================================


def test_file_ts_sinh_khop_ban_khai():
    duong = KHO / "app" / "scripts" / "retouch" / "gen-khai-loai.py"
    spec = importlib.util.spec_from_file_location("gen_khai_loai", duong)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    tren_dia = mod.RA.read_text(encoding="utf-8") if mod.RA.exists() else ""
    assert tren_dia == mod.sinh(), ("app/src/lib/khaiLoaiPhep.ts LỆCH bản khai engine — chạy "
                                    "`cd app && ../engine/.venv/bin/python scripts/retouch/gen-khai-loai.py`")
    for nhom in _chuoi():                                                       # đối chứng: file có nội dung
        assert f"\n  {nhom}: {{\n" in tren_dia, nhom


# ── CHẠY THẲNG: `python tests/test_khai_loai.py` — uỷ cho pytest, không chép một runner thứ hai ──
if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
