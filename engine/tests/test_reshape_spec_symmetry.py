#!/usr/bin/env python3
"""
BẤT BIẾN SPEC HAI BÊN — cái bịt chỗ mù mà thước `lever_arm` mở ra.

    engine/.venv/bin/python tests/test_reshape_spec_symmetry.py

=================================================================================================
VÌ SAO FILE NÀY TỒN TẠI — ĐỌC TRƯỚC KHI ĐỊNH XOÁ NÓ
=================================================================================================
Từ 02/08 đợt 6, cổng đối xứng (`bench/corpus/metrics.py`) chia dư lượng cho CÁNH TAY ĐÒN
(`anatomy.lever_arm`). Phép chia đó sửa đúng một lỗi thật — spec quay khai bằng ĐỘ mà cổng đọc
bằng PIXEL — nhưng nó mở ra một chỗ mù, và chỗ mù ấy đã được ĐO:

    cắt 4/14 điểm `moving` của `brow_tilt_r`   →   thước CŨ gào 19.29%
                                                   thước MỚI đọc  0.31%   ← MÙ

Cơ chế: cắt mất điểm xa trục quay nhất thì TỬ SỐ (đỉnh dịch chuyển) và MẪU SỐ (cánh tay đòn)
cùng co lại, và tỉ lệ giữa chúng gần như không đổi. Cổng nhìn thấy một slider vẫn "cân", trong
khi trong ảnh xuất ra nửa mày bên phải không nhúc nhích.

ĐÂY LÀ LOẠI LỖI REPO ĐÃ TỪNG DÍNH, không phải giả định: `brow_height_r` từng CHẾT hẳn (0.0 px)
vì tập điểm sinh bằng `face.pts[::12]` — bước nhảy 12 không trúng landmark nào của mày phải, và
không có gì báo động (xem `anatomy.py`, ghi chú của `brow_height_l`). Cả một slider im lặng
không hoạt động suốt nhiều bản.

BỊT BẰNG BẤT BIẾN, KHÔNG BẰNG THỐNG KÊ. Một cổng thống kê ("hai bên phải có cùng số điểm sống")
phải chạy cả corpus mới có số, phụ thuộc ảnh, và bỏ lọt ca cụt 2 điểm. Bất biến SPEC thì tất
định, chạy trong 0.1 giây, không cần một tấm ảnh nào, và bắt được cụt MỘT điểm.

Phép kiểm ở đây KHÔNG tin `_mirror_spec` đang làm đúng việc của nó — nó kiểm KẾT QUẢ trong
`SPEC`. Lý do: một ngày nào đó ai đó sẽ khai tay một spec `_r` để "sửa nhanh một bên", và đúng
lúc đó cơ chế sinh tự động không còn bảo vệ được gì.

=================================================================================================
BỐN MỆNH ĐỀ
=================================================================================================
    (1) Mọi cặp `_l`/`_r`: bốn tập điểm (moving, support, fixed_anchors, spine) và `scale_ref`
        phải là ẢNH GƯƠNG KHÍT của nhau qua `anatomy.MIRROR`.
    (2) Slider QUAY: trục quay hai bên phải là hai landmark soi gương của nhau. Trục lệch =
        hai bên quay quanh hai chỗ khác nhau, và cổng KHÔNG nhìn thấy vì nó chỉ đọc tỉ lệ.
    (3) Trên khuôn mặt ĐÃ ĐỐI XỨNG HOÁ, `lever_arm` hai bên phải bằng nhau tới 1e-6 — nghiệm
        thu đầu-cuối cho (1)+(2): mẫu số của thước mới không được lệch trên mặt cân.
    (4) CHÍNH PHÉP KIỂM NÀY PHẢI CÓ RĂNG: cụt 2 / 4 / 6 điểm `moving` của `brow_tilt_r` thì
        (1) và (3) phải ĐỎ ở cả ba ca. Đây là đối chứng âm, và nó là lý do tồn tại của file —
        một bộ kiểm bất biến chưa từng được thử bằng lỗi thật thì chỉ là một lời hứa.
"""
from __future__ import annotations

import dataclasses
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from retouch import anatomy  # noqa: E402

#: Tập điểm phải soi gương khít. `spine` so bằng TẬP (thứ tự của nó là thứ tự đi dọc cung, và
#: bản `_r` đi ngược chiều — so thứ tự sẽ báo hỏng oan); `scale_ref` có mặt vì nó là MẪU SỐ của
#: `_ref_extent`, tức cùng loại "cụt một bên thì cổng đọc ra số đẹp" như cánh tay đòn.
POINT_FIELDS = ("moving_landmarks", "support_landmarks", "fixed_anchors", "spine", "scale_ref")

OK, FAIL = [], []


def check(name: str, cond: bool, detail: str = "") -> None:
    (OK if cond else FAIL).append(name)
    print(f"  [{'ĐẠT ' if cond else 'HỎNG'}] {name}{('  — ' + detail) if detail else ''}")


def pair_problems(sl, sr) -> list[str]:
    """Danh sách vi phạm bất biến của MỘT cặp `_l`/`_r`. Rỗng = khít."""
    bad = []
    for f in POINT_FIELDS:
        a = set(anatomy._M(getattr(sl, f)))     # nửa trái, soi gương sang hệ của nửa phải
        b = set(getattr(sr, f))
        if a != b:
            bad.append(f"{f}: |L|={len(getattr(sl, f))} |R|={len(getattr(sr, f))} "
                       f"thiếu bên phải={sorted(a - b)} thừa bên phải={sorted(b - a)}")
    if sl.direction[0] == "rotate" or sr.direction[0] == "rotate":
        if sl.direction[0] != sr.direction[0]:
            bad.append(f"direction: {sl.direction[0]} ≠ {sr.direction[0]}")
        elif int(anatomy._M((sl.direction[1],))[0]) != int(sr.direction[1]):
            bad.append(f"trục quay: gương của {sl.direction[1]} là "
                       f"{int(anatomy._M((sl.direction[1],))[0])}, spec `_r` khai "
                       f"{sr.direction[1]}")
    return bad


def symmetric_uv() -> np.ndarray:
    """
    478 điểm trong không gian chuẩn, ĐỐI XỨNG TUYỆT ĐỐI quanh đường giữa (đường giữa = u 0).

    Không nạp MediaPipe: bài này kiểm HÌNH HỌC CỦA ĐẶC TẢ, không kiểm bộ dò. Dựng bằng dãy tất
    định rồi ép đối xứng bằng chính `MIRROR`, nên `midline()` của nó đúng bằng u = 0 (24 mốc
    sagittal đều tự soi gương về chính mình).
    """
    n = len(anatomy.MIRROR)
    i = np.arange(n, dtype=np.float64)
    p = np.stack([0.55 * np.sin(i * 0.37) + 0.11 * np.cos(i * 1.7),
                  0.80 * np.cos(i * 0.23) - 0.07 * np.sin(i * 2.1)], axis=1)
    m = np.asarray(anatomy.MIRROR, np.int64)
    q = p[m].copy()
    q[:, 0] *= -1.0                      # ảnh gương của điểm đối tác
    return ((p + q) * 0.5).astype(np.float32)


def main() -> int:
    print("BẤT BIẾN SPEC HAI BÊN — chống lỗi CỤT TẬP ĐIỂM mà thước `lever_arm` không thấy\n")

    pairs = [(k, k[:-2] + "_r") for k in anatomy.SPEC if k.endswith("_l")]
    pairs = [(a, b) for a, b in pairs if b in anatomy.SPEC]
    check("có cặp để kiểm", len(pairs) >= 13, f"{len(pairs)} cặp")

    # ── (1) + (2) trên SPEC thật ────────────────────────────────────────────────────────────
    bad_pairs = {f"{a}/{b}": pair_problems(anatomy.SPEC[a], anatomy.SPEC[b]) for a, b in pairs}
    bad_pairs = {k: v for k, v in bad_pairs.items() if v}
    check("(1)+(2) mọi cặp _l/_r soi gương khít: 4 tập điểm + scale_ref + trục quay",
          not bad_pairs, "; ".join(f"{k}: {v}" for k, v in bad_pairs.items()) or f"{len(pairs)} cặp")

    # ── (3) cánh tay đòn hai bên trên mặt đối xứng ──────────────────────────────────────────
    uv = symmetric_uv()
    a_mid, b_mid = anatomy.midline(uv)
    check("(3a) mặt dựng cho phép kiểm thực sự đối xứng (đường giữa ≡ u 0)",
          abs(a_mid) < 1e-6 and abs(b_mid) < 1e-6, f"u = {a_mid:.2e}·v + {b_mid:.2e}")

    lev_bad = []
    for a, b in pairs:
        la = anatomy.lever_arm(None, a, uv)
        lb = anatomy.lever_arm(None, b, uv)
        if abs(la - lb) > 1e-6:
            lev_bad.append(f"{a}/{b}: {la:.9f} vs {lb:.9f}")
    check("(3b) `lever_arm` hai bên bằng nhau tới 1e-6 trên mặt đối xứng",
          not lev_bad, "; ".join(lev_bad) or f"{len(pairs)} cặp")

    check("(3c) `lever_arm` = 1.0 CHÍNH XÁC cho mọi spec không quay (thước không rò ra ngoài)",
          all(anatomy.lever_arm(None, k, uv) == 1.0
              for k, s in anatomy.SPEC.items() if s.direction[0] != "rotate"),
          f"{sum(1 for s in anatomy.SPEC.values() if s.direction[0] != 'rotate')}/"
          f"{len(anatomy.SPEC)} slider không quay")

    # ── (4) ĐỐI CHỨNG ÂM: phép kiểm phải ĐỎ khi tập điểm bị cụt ─────────────────────────────
    #
    # Đúng ba ca đã đo ở đợt 6: cắt 2 / 4 / 6 điểm `moving` của `brow_tilt_r` cho thước mới đọc
    # 1.69 / 0.31 / 3.62% — cả ba đều dưới ngưỡng 5.0, tức cổng corpus IM LẶNG. Bất biến dưới
    # đây phải kêu ở cả ba, TRƯỚC khi corpus kịp chạy.
    sl = anatomy.SPEC["brow_tilt_l"]
    sr0 = anatomy.SPEC["brow_tilt_r"]
    for cut in (2, 4, 6):
        sr = dataclasses.replace(sr0, moving_landmarks=sr0.moving_landmarks[:-cut])
        prob = pair_problems(sl, sr)
        la, lb = anatomy.lever_arm(None, "brow_tilt_l", uv), _lever_of(sr, uv)
        check(f"(4) cụt {cut}/{len(sr0.moving_landmarks)} điểm `moving` của brow_tilt_r → bất biến ĐỎ",
              bool(prob), f"{prob[0] if prob else 'KHÔNG BẮT ĐƯỢC — chỗ mù còn nguyên'}"
                          f" · cánh tay đòn {la:.4f} → {lb:.4f}")

    print("\n" + "=" * 78)
    print(f"{'ĐẠT' if not FAIL else 'HỎNG'} — {len(OK)} đạt, {len(FAIL)} hỏng")
    for f in FAIL:
        print("   hỏng:", f)
    return 1 if FAIL else 0


def _lever_of(sp, uv: np.ndarray) -> float:
    """`lever_arm` cho một spec RỜI (chưa nằm trong `SPEC`) — chỉ dùng cho đối chứng âm."""
    if sp.direction[0] != "rotate":
        return 1.0
    piv = uv[sp.direction[1]]
    return float(max(np.linalg.norm(uv[list(sp.moving_landmarks)] - piv, axis=1).max(), 1e-6))


def test_reshape_spec_symmetry() -> None:
    assert main() == 0


if __name__ == "__main__":
    raise SystemExit(main())
