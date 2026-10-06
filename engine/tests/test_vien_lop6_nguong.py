#!/usr/bin/env python3
"""
NGƯỠNG CÓ TÊN cho Lớp 6 «vá viền» — mức lệch preview↔export ĐẠI CA ĐÃ DUYỆT, ghim thành gate.

WHY THIS FILE EXISTS. The layer-6 patch (the «VÁ VIỀN» block in `retouch/reshape.py`) makes the
1600 preview and the large export differ A LITTLE MORE along the subject edge — Telea texture is
patched on a fixed grid and then upscaled, so the two sizes are never bit-identical. The extra
offset measured when the patch shipped is **+0.48…+0.94/255** (on top of the engine's existing
size-difference floor of 0.82–1.87), and Boss approved it TWICE — first "fine, fix it in an
advanced version if it ever gets too far off", then «CHẤP NHẬN, BẬT NGAY» (accept, turn it on
now). The repo rule is "report, never wave through", so the threshold must live in a TEST: RED if a
later patch exceeds the approved offset, and nobody may "tighten" an approved thing or silently
widen it.

THƯỚC ĐO LÀ THƯỚC CŨ, KHÔNG CHẾ THƯỚC MỚI: nạp thẳng `bench/vien_lop6.py` (giám khảo đã sinh ra
con số Đại ca duyệt) và dùng chính `_params` / `_warp_ab` / `_thuoc` của nó — cùng 3 ảnh, cùng
khổ đối chiếu 4000, cùng dải viền-trong-warp. Đổi thước là đổi nghĩa của con số đã duyệt.

BA BẪY CỦA CHECK.PY ĐỀU NÉ SẴN (học từ `test_tuning_snapshot.py`):
    · mẫu số 0: ảnh nào mất vùng viền-trong-warp là ĐỎ (thước teo lặng lẽ tệ hơn thước đỏ);
    · tập rỗng: phải đo đủ cả 3 ảnh của bộ đã duyệt, thiếu ảnh nào là ĐỎ;
    · ĐỐI CHỨNG ÂM tự chạy: bơm lệch nhân tạo vào đúng dải viền rồi khẳng định phép thử ĐỎ —
      một phép thử không thể trượt thì tệ hơn không có phép thử.

Chạy:  engine/.venv/bin/python engine/tests/test_vien_lop6_nguong.py   (~3–5 phút: 2 khổ × 3 ảnh)
(Runs standalone with `python <file>` and reports ĐẠT/HỎNG through the exit code — the
`run_all.py` pattern, with a real __main__ block so it is not a hollow net; see §P-10 of
`docs/BAY-CHUNG.md`.)
"""
from __future__ import annotations

import importlib.util
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import cv2                                    # noqa: E402
import numpy as np                            # noqa: E402
from retouch import pipeline, reshape         # noqa: E402

# ── Nạp GIÁM KHẢO cũ làm bộ thước (bench/ không phải package nên nạp theo đường file) ──────────
_spec = importlib.util.spec_from_file_location("vien_lop6_bench", ROOT / "bench" / "vien_lop6.py")
assert _spec is not None and _spec.loader is not None
vl = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(vl)

# =================================================================================================
# APPROVED THRESHOLD — accepted by Boss («CHẤP NHẬN, BẬT NGAY»).
# This is the CEILING of the extra offset (preview↔export difference CAUSED BY THE PATCH, /255,
# measured on the edge-inside-warp band with exactly the ruler `bench/vien_lop6.py --doi-chieu-kho`).
# Changing this number changes a Boss decision ⇒ it NEEDS a new dated order; nobody may loosen it on
# their own (not even "to make it less flaky").
# =================================================================================================
NGUONG_COI_THEM_DUYET = 0.94        # /255 — đầu trên của dải +0,48…+0,94 Đại ca đã chấp nhận
KHO_DOI_CHIEU = 4000                # cạnh dài «export» — cùng khổ với số đã duyệt
SO_ANH = 3                          # ba ảnh đầu của vl.PHOTOS — cùng bộ với số đã duyệt
#: Lệch nhân tạo cho đối chứng âm, /255. Chọn 8: lớn hơn hẳn mọi d_sau từng đo (≤2,6) nên
#: |x+δ−y| ≥ δ−|x−y| bảo đảm «cơi thêm» giả vượt ngưỡng BẤT KỂ số đo thật hôm chạy là bao nhiêu.
DOI_CHUNG_DELTA = 8.0

FAILS: list[str] = []


def _check(ten: str, ok: bool, chi_tiet: str = "") -> None:
    print(("  ✓ " if ok else "  ✗ ") + ten + (f" — {chi_tiet}" if chi_tiet else ""))
    if not ok:
        FAILS.append(ten)


def _dat(coi_them: float) -> bool:
    """Phán quyết DUY NHẤT của gate — tách hàm để đối chứng âm chạy đúng phán quyết này."""
    return coi_them <= NGUONG_COI_THEM_DUYET


def _do_mot_anh(p, name: str):
    """
    Đo «cơi thêm» của MỘT ảnh — chép đúng phép đo `vl._doi_chieu_kho` (không gọi thẳng vì hàm ấy
    chỉ in ra chứ không trả số), nhưng mọi DỤNG CỤ (_warp_ab, _thuoc, _vien_alpha, mask viền)
    đều mượn của giám khảo cũ để hai nơi không bao giờ đo hai kiểu.
    Trả (d_truoc, d_sau, ve16_sau, goc16_sau, vien) — ba mảng cuối cho đối chứng âm; vien=None
    nghĩa là ảnh mất vùng đo (người gọi quyết ĐỎ, không phải chỗ này lặng lẽ bỏ qua).
    """
    s16 = pipeline.session_for(vl.DIR / name, 1600)
    sxx = pipeline.session_for(vl.DIR / name, KHO_DOI_CHIEU)
    h16, w16 = s16.bgr.shape[:2]

    t16, s16_sau, *_ = vl._warp_ab(s16.bgr, s16.faces[0], p, s16.t, s16.reshape_caches[0])
    tx, sx_sau, *_ = vl._warp_ab(sxx.bgr, sxx.faces[0], p, sxx.t, sxx.reshape_caches[0])

    # Vùng chấm: quanh viền chủ thể TRONG vùng warp — đúng nơi bản vá đổi pixel (y hệt bench).
    _, _, zone = vl._thuoc(s16.bgr, s16.faces[0], s16.reshape_caches[0], p, s16.t, (h16, w16))
    a16 = reshape._vien_alpha(s16.reshape_caches[0], (h16, w16))
    k = np.ones((17, 17), np.uint8)
    hard = (a16 > 0.35).astype(np.uint8)
    vien = (cv2.dilate(hard, k) != cv2.erode(hard, k)) & (zone > 0.2)
    if not vien.any():
        return 0.0, 0.0, None, None, None

    def _ve16(img):
        return cv2.resize(img, (w16, h16), interpolation=cv2.INTER_AREA)

    d_truoc = float(np.abs(_ve16(tx)[vien] - t16[vien]).mean()) * 255
    ve16_sau = _ve16(sx_sau)
    d_sau = float(np.abs(ve16_sau[vien] - s16_sau[vien]).mean()) * 255
    return d_truoc, d_sau, ve16_sau, s16_sau, vien


def main() -> int:
    print("NGƯỠNG LỚP 6 «VÁ VIỀN» — cơi thêm preview↔export ≤ "
          f"{NGUONG_COI_THEM_DUYET}/255 (Đại ca chấp nhận 24/08)")

    # ── (0) Cờ phải ĐANG BẬT — lệnh 24/08 là «CHẤP NHẬN, BẬT NGAY» ────────────────────────────
    # The flag was once switched off for a trial and then FORGOTTEN for weeks while the docs said
    # the feature was live. Pinned here so that cannot recur: switching it off needs a new Boss
    # order (and an edit of this line with date + reason).
    _check("cờ VIEN_LOP6_BAT đang BẬT trong engine (lệnh «bật ngay» 24/08)",
           reshape.VIEN_LOP6_BAT is True, f"giá trị hiện tại: {reshape.VIEN_LOP6_BAT!r}")

    # ── (1) Đo thật — cùng thước, cùng 3 ảnh, cùng khổ với con số đã duyệt ────────────────────
    p = vl._params()
    ket: list[tuple[str, float, float]] = []
    cuoi = None                     # mảng của ảnh đo được cuối cùng — mồi cho đối chứng âm
    for name in vl.PHOTOS[:SO_ANH]:
        t0 = time.perf_counter()
        d_truoc, d_sau, ve16_sau, goc16_sau, vien = _do_mot_anh(p, name)
        dt = time.perf_counter() - t0
        if vien is None:
            # Mẫu số 0 là ĐỎ: thước teo lặng lẽ (mất segment/mất vùng warp) tệ hơn thước đỏ.
            _check(f"[{name[:14]}] có vùng viền-trong-warp để đo", False, "vùng đo RỖNG")
            continue
        coi = d_sau - d_truoc
        ket.append((name, d_truoc, coi))
        cuoi = (d_truoc, ve16_sau, goc16_sau, vien)
        _check(f"[{name[:14]}] cơi thêm {coi:+.2f} ≤ {NGUONG_COI_THEM_DUYET}/255", _dat(coi),
               f"sàn {d_truoc:.2f} → sau {d_sau:.2f} /255 · {dt:.0f}s")

    # ── (2) Tập rỗng là ĐỎ: phải đo đủ bộ ảnh đã duyệt ───────────────────────────────────────
    _check(f"đo đủ {SO_ANH}/{SO_ANH} ảnh của hồ sơ duyệt", len(ket) == SO_ANH,
           f"đo được {len(ket)}")

    # ── (3) ĐỐI CHỨNG ÂM: bơm lệch {DOI_CHUNG_DELTA}/255 vào đúng dải viền → phép thử PHẢI ĐỎ ─
    # Chứng minh cả chuỗi (mask viền + phép đo + phán quyết _dat) còn biết bắt lệch thật, chứ
    # không phải xanh vì thước chết. Không đụng engine — chỉ chọc vào bản sao mảng đã đo.
    if cuoi is not None:
        d_truoc, ve16_sau, goc16_sau, vien = cuoi
        gia = ve16_sau.copy()
        gia[vien] += DOI_CHUNG_DELTA / 255.0
        d_sau_gia = float(np.abs(gia[vien] - goc16_sau[vien]).mean()) * 255
        coi_gia = d_sau_gia - d_truoc
        _check(f"đối chứng âm: lệch giả {coi_gia:+.2f} bị phán ĐỎ", not _dat(coi_gia),
               f"bơm {DOI_CHUNG_DELTA}/255 vào dải viền")
    else:
        _check("đối chứng âm chạy được", False, "không có ảnh nào đo được để làm mồi")

    print(("ĐẠT HẾT" if not FAILS else f"HỎNG {len(FAILS)} phép: " + " · ".join(FAILS)))
    return 0 if not FAILS else 1


if __name__ == "__main__":
    raise SystemExit(main())
