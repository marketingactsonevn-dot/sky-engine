#!/usr/bin/env python3
"""
CỌ TÔ HIỆU ỨNG CỤC BỘ — vế hai: BỐN NHÓM DA chạy TRONG VÒNG LẶP KHUÔN MẶT.

Ba nhóm đầu (`test_local_brush.py`) là một lời gọi TOÀN KHUNG, nên ở đó chỉ cần kiểm chính
`localmask.build/blend`. Bốn nhóm ở đây thì khác hẳn về bản chất và bộ kiểm phải khác theo:
chúng chạy trên MẢNH CẮT quanh từng khuôn mặt, mà nét cọ lại là toạ độ của CẢ ẢNH. Sai một
phép đổi hệ toạ độ ở đó thì mask vẫn dựng được, hiệu ứng vẫn ra — chỉ nằm lệch chỗ, hoặc nhảy
sang khuôn mặt bên cạnh. Nên mọi ca dưới đây đo PIXEL THẬT qua `pipeline.apply`, không ca nào
kiểm mỗi hàm mask.

Ánh xạ id nhóm PANEL → lời gọi engine (`PortraitPanel.GROUPS` ↔ `pipeline._stages`):
    'blemish'  → blemish.remove · makeup.lip_flakes · nostril.cleanup
                 + skintone.reduce_shine · skintone.dark_circles   (hai chỗ rời nhau)
    'wrinkle'  → wrinkle.reduce                                     (1:1, nhóm sạch nhất)
    'skin'     → freqsep.smooth_skin + dodgeburn.even/sculpt + nhánh grain TỰ KHỚP
    'tone'     → skintone.unify + skintone.tone + skintone.unify_body (vế ba là TOÀN KHUNG)

Năm lời hứa:
1. `from_dict` giữ nét cho cả bốn nhóm — con đường UI → engine phải sống.
2. Nhóm KHÔNG có nét → đường cũ TRÙNG BIT (kể cả khi ảnh có nét của nhóm khác).
3. Nét TÔ THÊM → hiệu ứng CHỈ trong nét: ngoài nét 0 điểm lệch, max 0.0 — không lề, không ngưỡng.
4. Nét TÔ BỚT → LÕI nét trùng bit ảnh CHƯA có hiệu ứng.
5. Ảnh HAI MẶT: nét vẽ lên mặt A không chạm một pixel nào của mặt B.

Chạy:  engine/.venv/bin/python tests/test_local_brush_faces.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import landmarks, localmask, pipeline, tuning  # noqa: E402
from retouch.core import imread, to_float  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DEMO = ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_1.JPG"

#: Khổ thử. 1000px là chỗ cân bằng: đủ để MediaPipe dò chắc và mọi bộ lọc chạy đúng nhánh
#: thật, mà cả bộ vẫn dưới ngân sách thời gian của `run_all.py`.
LONG_EDGE = 1000

#: MỘT nhóm bật MỘT LẦN, các nhóm khác im lặng — cố ý, và đây là điều kiện để phép đo có
#: nghĩa: các bước sau trong chuỗi đều là bộ lọc CÓ BÁN KÍNH, nên bật hai nhóm cùng lúc là
#: chênh lệch của nhóm này lan ra ngoài nét qua bán kính của nhóm kia, và số "ngoài nét = 0"
#: không còn đo cái nó tưởng đang đo.
PRESETS: dict[str, dict] = {
    "blemish": {"blemish": {"blemish_amount": 100.0, "reduce_shine": 100.0,
                            "dark_circles": 100.0, "eye_bags": 100.0,
                            "nostril_cleanup": 100.0, "lip_flakes": 100.0}},
    "wrinkle": {"wrinkle": {"forehead": 100.0, "eye_wrinkles": 100.0, "nasal": 100.0,
                            "smile_line_l": 100.0, "smile_line_r": 100.0,
                            "cheek": 100.0, "marionette": 100.0, "perioral": 100.0}},
    "skin": {"skin": {"freq_sep": 100.0, "textured_smoothing": 100.0,
                      "skin_softening": 100.0, "even": 100.0, "sculpt": 100.0}},
    # `unify_body` CÓ TRONG bộ này dù nó chạy ngoài vòng lặp mặt và trên KHUNG ĐẦY ĐỦ — chính
    # vì thế: đó là vế duy nhất của nhóm 'tone' đi qua nhánh `box=None` của `blend_win`, bỏ nó
    # ra là nhánh đó không có ai kiểm.
    "tone": {"tone": {"unify_face": 100.0, "unify_body": 100.0, "temperature": 60.0,
                      "tint": 40.0, "radiance": 100.0, "rosy": 60.0}},
}


def _load(long_edge: int = LONG_EDGE, twin: bool = False) -> np.ndarray:
    src = imread(str(DEMO))
    h, w = src.shape[:2]
    k = long_edge / max(h, w)
    small = cv2.resize(src, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
    if twin:
        # HAI MẶT từ một tấm: bản gốc cạnh bản lật ngang. Lật chứ không chép nguyên, để hai
        # khuôn mặt không phải cùng một tập pixel — nếu chép nguyên thì một lỗi "áp nhầm sang
        # mặt kia" vẫn có thể lọt qua vì hai bên vốn giống nhau.
        small = np.hstack([small, cv2.flip(small, 1)])
    return to_float(small)


def _stroke_on(bgr: np.ndarray, f: landmarks.Face, frac: float = 0.45) -> dict:
    """Nét ngang vắt qua giữa một khuôn mặt — toạ độ TỈ LỆ 0..1 của CẢ khung, đúng chuẩn app."""
    h, w = bgr.shape[:2]
    x0, y0, x1, y1 = f.bbox(0.0)
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
    half = (x1 - x0) * frac / 2.0
    return {"radius": float((y1 - y0) * 0.10 / max(h, w)),
            "points": [float((cx - half) / w), float(cy / h),
                       float((cx + half) / w), float(cy / h)]}


def _params(group: str, stroke: dict | None, *, erase: bool = False,
            stroke_group: str | None = None) -> RetouchParams:
    d = {k: dict(v) for k, v in PRESETS[group].items()}
    if stroke is not None:
        d["local"] = {"strokes": [{**stroke, "group": stroke_group or group,
                                   "erase": erase}]}
    return RetouchParams.from_dict(d)


def _diff(a: np.ndarray, b: np.ndarray, sel: np.ndarray) -> tuple[int, float]:
    d = np.abs(a - b).max(axis=2)
    return int((d[sel] > 0).sum()), float(d[sel].max(initial=0.0))


def main() -> int:
    ok = True
    t = tuning.EngineTuning()
    bgr = _load()
    faces = landmarks.detect(bgr, oval_points=t.oval_points)
    assert faces, f"fixture không dò được mặt: {DEMO}"
    stroke = _stroke_on(bgr, faces[0])

    # ── 1 · from_dict giữ nét cho CẢ BỐN nhóm ───────────────────────────────────────────
    p = RetouchParams.from_dict({"local": {"strokes": [
        {"group": g, "radius": 0.02 + i / 100.0, "points": [0.1, 0.5, 0.3, 0.5],
         "erase": bool(i % 2)}
        for i, g in enumerate(("blemish", "wrinkle", "skin", "tone"))]}})
    got = [(s.group, round(s.radius, 4), s.erase) for s in p.local.strokes]
    good = got == [("blemish", 0.02, False), ("wrinkle", 0.03, True),
                   ("skin", 0.04, False), ("tone", 0.05, True)]
    ok &= good
    print(f"  {'ĐẠT' if good else 'HỎNG'}  from_dict giữ nét bốn nhóm da: {got}")

    # ── 2 · Nhóm không có nét → TRÙNG BIT ────────────────────────────────────────────────
    # Không so với "chưa sửa code" (không chạy lại được) mà so hai lượt CÙNG bản này: một lượt
    # không có `local` nào, một lượt có nét nhưng mang tên nhóm KHÁC. Nếu lời gọi mới rò một
    # phép tính nào vào đường cũ thì hai lượt này đã lệch.
    base_line = pipeline.apply(bgr, _params("skin", None), t, faces=list(faces))
    other = pipeline.apply(bgr, _params("skin", stroke, stroke_group="sharpen"), t,
                           faces=list(faces))
    good = np.array_equal(base_line, other)
    ok &= good
    print(f"  {'ĐẠT' if good else 'HỎNG'}  không nét cho nhóm → trùng bit đường cũ "
          f"(nét nhóm 'sharpen' đi qua vòng lặp mặt mà không đổi một bit)")
    # Và kiểm thẳng cái bản lề: không nét → mask None → `blend_win` trả ĐÚNG object vào.
    a = np.zeros((8, 8, 3), np.float32)
    b = np.ones((8, 8, 3), np.float32)
    good = (localmask.build_boxed((8, 8), []) is None
            and localmask.blend_win(a, b, None, (slice(0, 8), slice(0, 8))) is b)
    ok &= good
    print(f"  {'ĐẠT' if good else 'HỎNG'}  build_boxed([]) là None và blend_win trả thẳng "
          f"object 'effected' — không một phép nhân nào chen vào")

    # ── 3+4 · Bốn nhóm: tô thêm chỉ trong nét · tô bớt khoét đúng nét ───────────────────
    # `off` là ảnh KHÔNG bật nhóm nào — dựng MỘT lần cho cả bốn nhóm vì preset rỗng cho cùng
    # một kết quả, và mỗi lượt render ở khổ này là vài trăm ms.
    off = pipeline.apply(bgr, RetouchParams(), t, faces=list(faces))
    for g in ("blemish", "wrinkle", "skin", "tone"):
        add = pipeline.apply(bgr, _params(g, stroke), t, faces=list(faces))
        ers = pipeline.apply(bgr, _params(g, stroke, erase=True), t, faces=list(faces))

        m = localmask.build(bgr.shape[:2], localmask.strokes_for(
            _params(g, stroke).local, g))
        inside, outside = m > 0.0, m <= 0.0
        core = m >= 0.999          # lõi nét — bỏ vành khử răng cưa (0<m<1 = hiệu ứng một phần)

        n_in, mx_in = _diff(add, off, inside)
        n_out, mx_out = _diff(add, off, outside)
        good = n_in > 0 and n_out == 0 and mx_out == 0.0
        ok &= good
        print(f"  {'ĐẠT' if good else 'HỎNG'}  «{g}» tô thêm: TRONG nét {n_in:,} px lệch "
              f"(max {mx_in:.5f}) · NGOÀI nét {n_out} px (max {mx_out})")

        n_core, mx_core = _diff(ers, off, core)
        good = n_core == 0
        ok &= good
        print(f"  {'ĐẠT' if good else 'HỎNG'}  «{g}» tô bớt: LÕI nét {n_core} px lệch so ảnh "
              f"CHƯA có hiệu ứng (max {mx_core:.3e}) — hiệu ứng bị khoét đúng chỗ")

    # ── 5 · HAI MẶT: nét ở mặt A không chạm mặt B ───────────────────────────────────────
    # Đây là ca mà "dựng mask theo cỡ mảnh cắt" chết ngay: mask dựng ở hệ toạ độ mảnh thì nét
    # vẽ giữa mặt A sẽ hiện lại y nguyên ở giữa mặt B.
    two = _load(twin=True)
    tfaces = landmarks.detect(two, oval_points=t.oval_points)
    if len(tfaces) < 2:
        # HỎNG chứ không BỎ QUA: ca này là ca đắt nhất của cả file, và một ca tự lặng lẽ tắt
        # đi là ca không còn canh gác gì — đúng bệnh «khai báo nhưng không ai chạy».
        ok = False
        print(f"  HỎNG  ảnh hai mặt: dựng được fixture mà detector chỉ thấy {len(tfaces)} mặt "
              f"— ca đối chứng đa khuôn mặt KHÔNG chạy, không được coi là đạt")
    else:
        # Mặt A = mặt nằm bên TRÁI khung.
        order = sorted(tfaces, key=lambda f: float(f.bbox(0.0)[0]))
        st2 = _stroke_on(two, order[0])
        off2 = pipeline.apply(two, RetouchParams(), t, faces=list(tfaces))
        add2 = pipeline.apply(two, _params("skin", st2), t, faces=list(tfaces))
        m2 = localmask.build(two.shape[:2], localmask.strokes_for(
            _params("skin", st2).local, "skin"))
        # Nửa PHẢI khung = trọn khuôn mặt B, và nét không chạm tới đó.
        right = np.zeros(two.shape[:2], bool)
        right[:, two.shape[1] // 2:] = True
        n_a, _ = _diff(add2, off2, m2 > 0.0)
        n_b, mx_b = _diff(add2, off2, right)
        good = n_a > 0 and n_b == 0 and mx_b == 0.0
        ok &= good
        print(f"  {'ĐẠT' if good else 'HỎNG'}  hai mặt: nét ở mặt A đổi {n_a:,} px trong nét · "
              f"cả nửa khung của mặt B {n_b} px (max {mx_b})")

    print("=" * 64)
    print("ĐẠT HẾT" if ok else "CÓ MỤC HỎNG")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
