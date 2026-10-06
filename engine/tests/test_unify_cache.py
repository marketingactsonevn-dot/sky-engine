# -*- coding: utf-8 -*-
"""
UNIFY PHASE 5 ACCEPTANCE in the standing test suite — cache cleanup must NOT change pixels, only
speed.

Three checks (a fourth — export sha around a forced `don_tran` — is deliberately left out: it is
expensive, and the export path is already guarded by test_export_perf/test_collage_export and the
§A-1 before/after sha rule):

  1. slider 0 → output frame BIT-IDENTICAL to the source (invariant #1).
  2. preview: render(p) → WIPE every cache (mask + segment + session memo — heavier than anything
     `don_tran` may do) → render(p) again → compare bit by bit. If any cache stores something that
     cannot be rebuilt identically from its inputs, this fails immediately.
  3. like (2) but on a MULTI-FACE photo (two faces share one K=1 memo slot, so the miss/rebuild
     path is far more complex than with one face).

Blemish is OFF in the preset: blemish's BACKGROUND LaMa stage makes a frame differ by the CLOCK,
not by the cache, so measuring it here would measure noise.

Chạy:  engine/.venv/bin/python tests/test_unify_cache.py   (~1–3 phút)
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import masks, pipeline  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "Demo" / "Ảnh Raw demo"
ANH_A = RAW / "demo_train_1.JPG"


def _nang(p: RetouchParams) -> RetouchParams:
    """Preset NẶNG đúng bản nghiệm thu gốc: chạm màu + tách tần + nếp + tone + nét + hạt —
    đủ để mọi họ cache (mask, đoạn màu, memo cụm Q, ridge, frame) đều có hàng. KHÔNG bật
    blemish — xem docstring đầu file."""
    p.color.temperature = 12
    p.color.vibrance = 20
    p.skin.freq_sep = 40
    p.wrinkle.forehead = 40
    p.wrinkle.nasolabial = 40
    p.tone.radiance = 15
    p.sharpen.amount = 60
    p.noise.grain = 30
    return p


def _xoa_sach(s) -> None:
    """Nặng hơn mọi thứ `don_tran` được phép làm: xoá cả ô của phiên ĐANG CHỦ."""
    for mc in masks._mask_caches(s):
        mc._cache.clear()
        mc._lama_lru.clear()
        mc._lama_tuoi.clear()
        mc._ridge_lru.clear()
    for _nhan, _ten, o in masks._o_doan_cua(s):
        o.clear()
    s._frame_cache.clear()


def _anh_nhieu_mat() -> tuple[str | None, int]:
    """Ảnh ≥2 mặt — ưu tiên `Collage_retouched.jpg` (ảnh 2 mặt các bộ đo trước đã dùng),
    quét cả thư mục làm đường lui phòng khi nó biến mất (giữ nguyên fallback của bản gốc)."""
    ung_vien = [RAW / "retouched" / "Collage_retouched.jpg"]
    ung_vien += sorted(RAW.glob("*.JPG")) + sorted(RAW.glob("*.jpg"))
    for f in ung_vien:
        if not f.is_file():
            continue
        try:
            s_ = pipeline.session_for(str(f), 900)
            s_.unpin()
        except Exception:
            continue
        if len(s_.faces) >= 2:
            return str(f), len(s_.faces)
    return None, 0


class _OGia:
    """Ô đệm GIẢ đúng hình dáng mà `_o_doan_cua` dò: biết `clear()` và biết tự cân.

    Không dùng ảnh, không dùng model — phép 0 dưới đây phải chạy được cả trên máy trắng."""

    def __init__(self, doan: object = None) -> None:
        self._arr = np.zeros((4, 4), np.float32)
        if doan is not None:
            # Tên thuộc tính phải khớp `masks._KHOA_TU_KHAI` — đặt bằng chính hằng đó thì
            # ngày ai đổi tên khoá, phép kiểm này đi theo chứ không âm thầm kiểm nhầm.
            setattr(self, masks._KHOA_TU_KHAI, doan)

    def clear(self) -> None:                              # pragma: no cover - chỉ để hợp hình dáng
        self._arr = np.zeros((0,), np.float32)


class _PhienGia:
    """Chỉ cần có `__dict__` — `_o_doan_cua` đi qua `vars(s)`."""


def _kiem_nhan_doan(bao) -> None:
    """
    Đ2 (23/08/2026) — BA BẬC đặt nhãn đoạn của `_o_doan_cua`.

    Vì sao đáng một phép kiểm: nhãn sai KHÔNG làm phép nào khác đỏ, nó chỉ làm `doanBytes`
    ghi công nhầm đoạn — đúng loại lỗi sổ sách chỉ lộ ra khi có người ngồi đọc. Ô D2
    «da-sớm» của pha 2–3 sẽ hạ cánh với một tên thuộc tính hôm nay chưa ai biết, nên bậc 2
    (ô TỰ KHAI `_DOAN`) là đường duy nhất cho nó có nhãn tử tế mà không phải sửa masks.py.
    """
    s = _PhienGia()
    s._portrait = _OGia()                                 # bậc 1 — có tên trong `_TEN_DOAN`
    s._o_tu_khai = _OGia("D2")                            # bậc 2 — ô tự khai
    s._o_quen_khai = _OGia()                              # bậc 3 — nhãn xấu + log

    nhan = {ten: n for n, ten, _ in masks._o_doan_cua(s)}
    bao("0a bậc 1 — bảng `_TEN_DOAN` thắng", nhan.get("_portrait") == "D3D4",
        f"_portrait → {nhan.get('_portrait')!r}")
    bao("0b bậc 2 — ô tự khai `_DOAN` cho nhãn tử tế", nhan.get("_o_tu_khai") == "D2",
        f"_o_tu_khai → {nhan.get('_o_tu_khai')!r}")
    bao("0c bậc 3 — quên khai thì ỒN, không im", nhan.get("_o_quen_khai") == "D?:_o_quen_khai",
        f"_o_quen_khai → {nhan.get('_o_quen_khai')!r}")

    # Nhãn tự khai RỖNG không được coi là đã khai — nếu không thì một chuỗi rỗng lọt vào
    # `doanBytes` thành khoá "" và bảng mất hẳn cột đó trong im lặng.
    s2 = _PhienGia()
    s2._o_khai_rong = _OGia("   ")
    nhan2 = {ten: n for n, ten, _ in masks._o_doan_cua(s2)}
    bao("0d nhãn tự khai rỗng ⇒ rơi về bậc 3", nhan2.get("_o_khai_rong") == "D?:_o_khai_rong",
        f"_o_khai_rong → {nhan2.get('_o_khai_rong')!r}")


def main() -> int:
    ok = True

    def bao(ten: str, dat: bool, note: str = "") -> None:
        nonlocal ok
        ok = ok and dat
        print(f"  {'ĐẠT ' if dat else 'HỎNG'} {ten}  {note}")

    print("UNIFY PHA 5 — dọn cache không được đổi pixel (3 phép, blemish TẮT)")

    # ── 0 · nhãn đoạn (Đ2) — thuần Python, chạy trước mọi phép cần ảnh ─────────────
    _kiem_nhan_doan(bao)

    assert ANH_A.is_file(), f"thiếu ảnh demo: {ANH_A}"

    # ── 1 · slider 0: khung ra phải TRÙNG BIT ảnh nguồn ────────────────────────────
    s = pipeline.session_for(str(ANH_A), 1600)
    s.unpin()
    r0 = s.render(RetouchParams())
    bao("1 slider-0 trùng bit ảnh nguồn", bool(np.array_equal(r0, s.bgr)),
        f"max|Δ|={float(np.abs(r0 - s.bgr).max()):.6f}")

    # ── 2 · preview một mặt: xoá sạch mọi ô rồi render lại, so từng bit ────────────
    p = _nang(RetouchParams())
    a1 = s.render(p).copy()
    _xoa_sach(s)
    a2 = s.render(p).copy()
    bao("2 preview 1 mặt: trùng bit qua một lượt xoá sạch ô", bool(np.array_equal(a1, a2)),
        f"max|Δ|={float(np.abs(a1 - a2).max()):.8f}")

    # ── 3 · ảnh NHIỀU MẶT: cùng phép (2) ───────────────────────────────────────────
    f2, n2 = _anh_nhieu_mat()
    if f2:
        s2 = pipeline.session_for(f2, 1600)
        s2.unpin()
        b1 = s2.render(p).copy()
        _xoa_sach(s2)
        b2 = s2.render(p).copy()
        bao(f"3 preview {n2} mặt ({Path(f2).name}): trùng bit qua xoá sạch ô",
            bool(np.array_equal(b1, b2)), f"max|Δ|={float(np.abs(b1 - b2).max()):.8f}")
    else:
        bao("3 preview nhiều mặt", False, "không tìm được ảnh ≥2 mặt trong thư mục demo")

    print("=" * 64)
    print("ĐẠT HẾT" if ok else "CÓ MỤC HỎNG")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
