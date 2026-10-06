# -*- coding: utf-8 -*-
"""
GATE LOGO-MA (24/08/2026) — kênh có watermark + cắt tỉ lệ không được «nung» logo vào khung master.

=================================================================================================
CHUỖI BA MẮT XÍCH MÀ GATE 7 CỦA `test_kenh_xuat.py` KHÔNG THẤY
=================================================================================================
1. `_ep_ti_le` nhánh CẮT, khi ảnh «cao hơn» tỉ lệ kênh (w/h < tiLe: ảnh dọc → kênh vuông),
   chỉ cắt HÀNG — lát `out[y0:y0+nh, 0:w]` nguyên bề ngang là khối liền C-contiguous, nên
   `np.ascontiguousarray` trả về CHÍNH VIEW chia bộ nhớ với khung master `out`, không copy.
2. `_fit_export` là no-op khi cạnh dài sau cắt ≤ `maxLongEdge` (hoặc kênh «khổ gốc»,
   maxLongEdge=None) — view sống sót tới tận `_design_stage`.
3. `design.over` composite TẠI CHỖ: watermark của kênh ghi XUYÊN QUA view vào `out`, và mọi
   kênh đứng SAU trong vòng `for k in kenh_list` đọc lại chính cái `out` đã nhiễm — file «In»
   giao khách mang một dải logo mờ giữa khung mà không màn hình nào từng hiện nó.

Gate 7 dùng kênh maxLongEdge=600 KHÔNG tiLe (resize luôn copy), gate 5/6 cắt nhưng không có
design — tổ hợp «cắt-hàng + không-thu + watermark» chưa từng được kiểm. Bộ này kiểm đúng nó:

  gate 1  hàng rào trước `_design_stage` phải TÁCH BẢN: mảng nhận watermark KHÔNG chia bộ
          nhớ với khung master (đo bằng `np.shares_memory`, không phải danh tính `is` —
          chính lỗ hổng cũ). Kèm đối chứng âm: kênh watermark PHẢI có logo thật trên đĩa,
          để phép đo không xanh rỗng khi đường design chết.
  gate 2  kênh «khổ gốc» đứng SAU kênh watermark+cắt phải TRÙNG BIT với lượt xuất chỉ có
          mình nó (khuôn sha của gate 1 `test_kenh_xuat.py`) — bất biến số 1: ảnh giao
          bằng ảnh duyệt.

Ảnh nguồn là gradient tổng hợp 480×640 (không cần mặt, không cần params): bug nằm ở tầng
ghi-theo-kênh, sau toàn bộ retouch, nên bộ này chạy nhanh mà vẫn đo đúng đường thật.

Chạy:  engine/.venv/bin/python tests/test_kenh_watermark_view.py   (~10 s)
"""
from __future__ import annotations

import hashlib
import shutil
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, pipeline                  # noqa: E402

_TMP: Path | None = None

#: Khổ nguồn DỌC (w/h = 0,75 < 1,0) — ép kênh vuông 1:1 vào nhánh cắt-HÀNG, đúng nhánh trả view.
W, H = 480, 640


def _tmp() -> Path:
    global _TMP
    if _TMP is None:
        _TMP = Path(tempfile.mkdtemp(prefix="kenh-wm-view-"))
    return _TMP


def _src() -> Path:
    """Gradient hai chiều — mỗi pixel một giá trị, để «trùng bit» là một phép đo có răng."""
    dst = _tmp() / "src.png"
    if dst.exists():
        return dst
    ys = np.linspace(0, 255, H, dtype=np.float32)[:, None]
    xs = np.linspace(0, 255, W, dtype=np.float32)[None, :]
    img = np.stack([ys + 0 * xs, xs + 0 * ys, (ys + xs) / 2], axis=-1).astype(np.uint8)
    core.imwrite(dst, img, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    return dst


def _sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def _kenh(kid: str, thu_muc: str, canh: int | None = None, ti_le: float | None = None,
          kieu: str = "cat") -> dict[str, Any]:
    return {"id": kid, "thuMucCon": thu_muc, "maxLongEdge": canh, "tiLe": ti_le,
            "kieuVua": kieu, "mauVien": None, "format": "png", "quality": 95,
            "jpegChroma": None}


def _lop_wm() -> Path:
    """Lớp watermark RGBA đúng khổ kênh vuông sau cắt (480×480 — `load_layer` kiểm ±0,5%)."""
    p = _tmp() / "wm.png"
    if p.exists():
        return p
    lop = np.zeros((W, W, 4), np.uint8)
    lop[: W // 4, : W // 4, :3] = (32, 200, 240)      # vuông ĐẶC góc trên-trái, như gate 7
    lop[: W // 4, : W // 4, 3] = 255
    core.imwrite(p, lop, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    return p


#: Kênh 1: vuông 1:1, CẮT, KHÔNG THU (maxLongEdge=None) + watermark — đúng tổ hợp sinh view.
#: Kênh 2: «khổ gốc» không watermark, đứng SAU — nạn nhân của logo ma nếu hàng rào thủng.
KENH_WM = _kenh("wm", "WM", None, 1.0, "cat")
KENH_GOC = _kenh("goc", "")


def _render_hai_kenh() -> dict[str, Any]:
    goc = _tmp() / "hai_kenh"
    goc.mkdir(parents=True, exist_ok=True)
    photo: dict[str, Any] = {"path": str(_src()), "params": {}, "outName": "ANH_TEST",
                             "designTheoKenh": {"wm": {"path": str(_lop_wm())}}}
    return pipeline.render_file(photo, {"outputDir": str(goc), "format": "png",
                                        "quality": 95, "kenh": [KENH_WM, KENH_GOC]})


def test_gate1_hang_rao_tach_ban_truoc_khi_dan() -> None:
    """
    Đo TRỰC TIẾP tại seam: mảng `o2` mà vòng kênh đưa vào `_design_stage` cho kênh có design
    không được chia bộ nhớ với khung master (mảng `out` đi vào lời gọi `_ep_ti_le` đầu tiên).

    Bọc hai hàm module-level bằng bản ghi-lại rồi gọi ĐÚNG đường sản xuất (`render_file`) —
    không chép lại vòng kênh, vì bản chép sẽ xanh mãi kể cả khi vòng thật đổi. Bản chưa chữa
    đỏ ở đây: hàng rào cũ kiểm `o2 is out` (danh tính), view cắt-hàng lọt qua.
    """
    bat: dict[str, Any] = {}
    that_ep = pipeline._ep_ti_le
    that_design = pipeline._design_stage

    def ep_ghi(out, alpha, *a, **kw):                     # noqa: ANN001, ANN202
        bat.setdefault("master", out)   # lời gọi đầu: `out` chính là khung master của vòng kênh
        return that_ep(out, alpha, *a, **kw)

    def design_ghi(photo, settings, o2, a2):              # noqa: ANN001, ANN202
        if isinstance(photo.get("design"), dict) and "master" in bat:
            bat["chia_bo_nho"] = bool(np.shares_memory(o2, bat["master"]))
        return that_design(photo, settings, o2, a2)

    pipeline._ep_ti_le = ep_ghi                           # type: ignore[assignment]
    pipeline._design_stage = design_ghi                   # type: ignore[assignment]
    try:
        r = _render_hai_kenh()
    finally:
        pipeline._ep_ti_le = that_ep                      # type: ignore[assignment]
        pipeline._design_stage = that_design              # type: ignore[assignment]

    # Đối chứng âm trước (mẫu-số-0): phép đo phải THẤY một lượt dán design thật.
    assert "chia_bo_nho" in bat, (
        "phép đo không bắt được lượt _design_stage nào có design — bộ kiểm tự hỏng, "
        "không nói được gì về hàng rào")
    ra = {m["kenh"]: m for m in r["kenhOutputs"]}
    wm = core.imread(Path(ra["wm"]["output"]))
    assert wm is not None and wm.shape[:2] == (W, W), f"kênh wm sai khổ: {None if wm is None else wm.shape}"
    goc_mau = wm[5, 5][:3]
    assert abs(int(goc_mau[0]) - 32) <= 6 and abs(int(goc_mau[1]) - 200) <= 6 \
        and abs(int(goc_mau[2]) - 240) <= 6, (
        f"kênh «wm» không có watermark ({goc_mau}) — đường design không chạy, gate xanh rỗng")

    assert bat["chia_bo_nho"] is False, (
        "mảng nhận watermark CHIA BỘ NHỚ với khung master: `design.over` (composite tại chỗ) "
        "sẽ nung logo xuyên view vào `out`, mọi kênh đứng sau nhận logo ma — hàng rào trước "
        "`_design_stage` phải kiểm np.shares_memory, không chỉ `is`")


def test_gate2_kenh_sau_trung_bit_luot_xuat_mot_kenh() -> None:
    """
    Bất biến người dùng thấy: file kênh «khổ gốc» của lô [wm+cắt, gốc] phải TRÙNG BIT với file
    của lô chỉ có [gốc]. Đo bằng sha256 trên ĐĨA (khuôn gate 1 `test_kenh_xuat.py`): `max|Δ|=0`
    vẫn để lọt đổi nén/đổi kênh màu, còn sha thì không.
    """
    r2 = _render_hai_kenh()
    ra = {m["kenh"]: m for m in r2["kenhOutputs"]}

    mot = _tmp() / "mot_kenh"
    mot.mkdir(parents=True, exist_ok=True)
    photo: dict[str, Any] = {"path": str(_src()), "params": {}, "outName": "ANH_TEST"}
    r1 = pipeline.render_file(photo, {"outputDir": str(mot), "format": "png",
                                      "quality": 95, "kenh": [KENH_GOC]})

    sha_hai, sha_mot = _sha(Path(ra["goc"]["output"])), _sha(Path(r1["output"]))
    assert sha_hai == sha_mot, (
        f"kênh «goc» đứng sau kênh watermark+cắt ĐÃ ĐỔI BIT ({sha_hai[:16]} ≠ {sha_mot[:16]}) "
        "— logo của kênh trước đã nung vào khung master")


TESTS = [
    ("hàng rào", "gate1_tach_ban_truoc_khi_dan", test_gate1_hang_rao_tach_ban_truoc_khi_dan),
    ("trùng bit", "gate2_kenh_sau_sach", test_gate2_kenh_sau_trung_bit_luot_xuat_mot_kenh),
]


def main() -> int:
    ok = True
    print(f"ảnh nguồn tổng hợp {W}×{H} · kênh [vuông 1:1 cắt + watermark, khổ gốc]")
    try:
        for group, name, fn in TESTS:
            t0 = time.time()
            try:
                fn()
                print(f"  ĐẠT  [{group}] {name}  ({time.time() - t0:.1f}s)")
            except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
                ok = False
                print(f"  HỎNG [{group}] {name}: {type(exc).__name__}: {exc}")
    finally:
        if _TMP is not None:
            shutil.rmtree(_TMP, ignore_errors=True)
    print("=" * 72)
    print(("ĐẠT" if ok else "HỎNG") + f" {len(TESTS)} case · {len({g for g, _, _ in TESTS})} nhóm")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
