"""
Regression cho MATTE CHỦ THỂ — tầng dò sợi từ ảnh («tầng (b)», 02/08) của `subject.at`.

Chạy độc lập, không cần pytest và KHÔNG cần model nào:

    engine/.venv/bin/python engine/tests/test_hair_matte.py

Cảnh dựng sẵn thay cho ảnh thật, vì ở đây cần biết TRƯỚC sợi tóc nằm ở đâu — trên ảnh thật thì
không có đáp án đó, và mọi phép đo chỉ còn là so hai mask với nhau. Cảnh này mô phỏng hai thứ đã
đo được trên "Demo" / "Ảnh Raw demo":

  · alpha chủ thể của BiRefNet sống ở lưới mịn hơn ảnh xem nên nó CÓ độ phủ của sợi, dưới dạng
    giá trị phân số
  · sợi thật nằm ngoài khối tóc 0.4 IPD, đúng dải `strayhair.BG_MIN_LEN` đo được (0.388–0.725)

Hai lời hứa được khoá ở đây:
  1. Trên cảnh chuẩn, matte của `subject.at` giữ sợi ĐẬM HƠN HẲN bản không có tầng dò sợi — và
     vượt cả trần mặt nạ thô, điều mà một chuỗi chỉ-phóng-rồi-tinh-biên không thể làm được.
  2. Phông có vân → van MAD câm và matte TRÙNG BIT đường cũ; ảnh không có mặt (ipd=None) cũng
     vậy — tầng dò sợi chỉ được phép cộng khi đủ bằng chứng, thiếu thì phải vô hình.
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import matting, subject      # noqa: E402

#: Khổ cảnh dựng và IPD của nó. IPD 70 px trên ảnh 480 px cho khuôn mặt rộng ~0.3 khung, đúng
#: tầm một ảnh bán thân studio.
SIZE, IPD = 480, 70.0
STRAND_LEN = 30.0        # px ≈ 0.43 IPD


def _scene():
    """
    Trả `(guide, coarse, sợi, lòng_tóc)`.

    `coarse` đóng vai alpha BiRefNet: dựng ở lưới 240² từ mặt nạ chủ thể THẬT (có sợi) bằng
    INTER_AREA, nên sợi còn lại dưới dạng giá trị phân số — đúng cách một matte thật hành xử.
    """
    bg, hair_c, skin_c, strand_c = 0.92, 0.12, 0.75, 0.22

    head = np.zeros((SIZE, SIZE), np.uint8)
    cv2.ellipse(head, (240, 300), (110, 140), 0, 0, 360, 1, -1)
    facem = np.zeros((SIZE, SIZE), np.uint8)
    cv2.ellipse(facem, (240, 330), (70, 92), 0, 0, 360, 1, -1)
    hairm = (head & ~facem).astype(np.uint8)

    strand = np.zeros((SIZE, SIZE), np.uint8)
    for i in range(9):
        ang = np.deg2rad(-140.0 + i * 12.5)
        x0 = int(240 + 96 * np.cos(ang))
        y0 = int(300 + 122 * np.sin(ang))
        x1 = int(x0 + STRAND_LEN * np.cos(ang))
        y1 = int(y0 + STRAND_LEN * np.sin(ang))
        cv2.line(strand, (x0, y0), (x1, y1), 1, 1, cv2.LINE_8)
    strand = (strand & ~head).astype(np.uint8)

    guide = np.full((SIZE, SIZE, 3), bg, np.float32)
    guide[hairm > 0] = hair_c
    guide[facem > 0] = skin_c
    guide[strand > 0] = strand_c

    subj = np.clip(head.astype(np.float32) + strand.astype(np.float32), 0.0, 1.0)
    coarse = cv2.resize(subj, (240, 240), interpolation=cv2.INTER_AREA)

    core = cv2.erode(hairm, np.ones((9, 9), np.uint8)) > 0
    return guide, coarse, strand > 0, core


def _subject_at_before_b(guide, coarse, ipd=IPD):
    """
    Đường của `subject.at` TRƯỚC khi có tầng (b): phóng lên rồi `matting.refine`, không dò sợi.

    Dựng lại bằng đúng hai phép của thân hàm cũ chứ không gọi lại `subject.at` với cờ nào —
    tầng (b) không có công tắc, và bản đối chứng phải là thứ KHÔNG THỂ bị tầng mới chạm vào.
    """
    up = cv2.resize(np.asarray(coarse, np.float32), (SIZE, SIZE),
                    interpolation=cv2.INTER_LINEAR)
    return np.clip(matting.refine(up, guide, ipd), 0.0, 1.0)


def test_subject_at_strand_boost_beats_the_coarse_ceiling():
    """Lời hứa 1 — con số của việc «biên tóc hướng (b)» (duyệt 02/08)."""
    guide, coarse, strand, core = _scene()
    old = _subject_at_before_b(guide, coarse)
    new = subject.at(coarse, (SIZE, SIZE), guide=guide, ipd=IPD)
    assert new is not None, "subject.at trả None trên cảnh hợp lệ"

    ceiling = float(cv2.resize(np.asarray(coarse, np.float32), (SIZE, SIZE),
                               interpolation=cv2.INTER_LINEAR)[strand].mean())
    s_old, s_new = float(old[strand].mean()), float(new[strand].mean())
    # Đo 02/08: trần 0.3329 · không có (b) 0.0964 · có (b) 0.8694. Ngưỡng đặt giữa các mốc đó,
    # đủ xa để nhiễu nội suy không lật, đủ gần để một nửa tầng chết là case đỏ.
    assert s_new > ceiling + 0.10, \
        f"không vượt trần mặt nạ thô: {s_new:.4f} (trần {ceiling:.4f})"
    assert s_new > 3.0 * s_old, f"không hơn hẳn bản không có (b): {s_new:.4f} vs {s_old:.4f}"
    assert float(new[core].mean()) > 0.97, \
        f"lòng khối tóc bị đụng: {float(new[core].mean()):.4f}"

    # Phông sạch XA chủ thể phải im: tầng (b) chỉ được nhận sợi mọc từ chủ thể, nên bốn góc
    # khung — nơi không sợi nào với tới — không được sáng thêm dù chỉ một giá trị đo được.
    far_bg = np.zeros((SIZE, SIZE), bool)
    for sy in (slice(0, 60), slice(SIZE - 60, SIZE)):
        for sx in (slice(0, 60), slice(SIZE - 60, SIZE)):
            far_bg[sy, sx] = True
    f_old, f_new = float(old[far_bg].mean()), float(new[far_bg].mean())
    assert f_new <= f_old + 1e-4, f"tầng (b) lem ra phông sạch: {f_new:.5f} (cũ {f_old:.5f})"


def test_subject_at_textured_backdrop_or_no_face_is_bitwise_the_old_path():
    """Lời hứa 2 — thiếu bằng chứng thì tầng (b) phải VÔ HÌNH, không phải «nhẹ tay»."""
    guide, coarse, _, _ = _scene()

    # Phông có vân: nhiễu 0.035 — cùng biên độ với ca «nền texture» của test_strayhair_reach,
    # nơi van MAD của nhánh nền strayhair đã được khoá là phải câm.
    rng = np.random.default_rng(5)
    noisy = np.clip(guide + rng.normal(0.0, 0.035, guide.shape).astype(np.float32), 0.0, 1.0)
    old = _subject_at_before_b(noisy, coarse)
    new = subject.at(coarse, (SIZE, SIZE), guide=noisy, ipd=IPD)
    assert new is not None
    d = float(np.abs(new - old).max())
    assert d == 0.0, f"phông có vân mà matte vẫn lệch đường cũ {d:.3e}"

    # Ảnh không có mặt: không có IPD thì hình học của tầng dò vô nghĩa — thà không lãi còn hơn
    # cộng nhầm. Phải trùng bit, không phải «gần bằng».
    old_none = _subject_at_before_b(guide, coarse, ipd=None)
    new_none = subject.at(coarse, (SIZE, SIZE), guide=guide, ipd=None)
    assert new_none is not None
    d = float(np.abs(new_none - old_none).max())
    assert d == 0.0, f"ipd=None mà matte vẫn lệch đường cũ {d:.3e}"


TESTS = [
    test_subject_at_strand_boost_beats_the_coarse_ceiling,
    test_subject_at_textured_backdrop_or_no_face_is_bitwise_the_old_path,
]


def main() -> int:
    ok = True
    for fn in TESTS:
        try:
            fn()
            print(f"  ĐẠT  {fn.__name__}")
        except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
            ok = False
            print(f"  HỎNG {fn.__name__}: {type(exc).__name__}: {exc}")
    print("\n" + "=" * 72)
    print(("ĐẠT" if ok else "HỎNG") + f" {len(TESTS)} case · matte tóc")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
