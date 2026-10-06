#!/usr/bin/env python3
"""
SOI ĐẶC TẢ GIẢI PHẪU `retouch.anatomy` BẰNG MẮT — bảng 1 dòng/slider, đối chiếu `ReshapeParams`, độ lệch
tâm trên ảnh thật, và (tuỳ chọn) một PNG overlay cho MỖI slider.

Bàn đo, không phải cổng: các bất biến (cân trái/phải, tất định, trần 149 điểm, biên độ khai = đo, cân
điểm sống) là test ở `tests/test_anatomy_bat_bien.py`. Overlay là cách DUY NHẤT bắt được lỗi «điểm đúng
nhưng hướng sai».

    engine/.venv/bin/python engine/bench/do_anatomy.py [--overlays]
"""
from __future__ import annotations

import dataclasses
import pathlib
import sys

import cv2
import numpy as np

ENGINE = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

from retouch import core, landmarks, tuning  # noqa: E402
from retouch.anatomy import (  # noqa: E402
    GROUP_RANK, ROLE_ANCHOR, ROLE_FRAME, ROLE_MOVING, ROLE_NAME, ROLE_SPINE, ROLE_SUPPORT, SPEC,
    WORST_PRESET, canonical, control_set, field, ring_uv,
)
from retouch.params import ReshapeParams  # noqa: E402

DEMO = ENGINE.parent / "Demo" / "Ảnh Raw demo"


def center_of(face, key: str) -> tuple[float, float]:
    """
    Tâm THẬT của slider = trọng tâm `moving_landmarks` trên chính khuôn mặt này.

    ĐIỀU KIỆN (d) ĐÚNG THEO ĐỊNH NGHĨA, không theo tinh chỉnh: `reshape.SLIDERS` khai `center`
    là HẰNG SỐ và đo được lệch tới 0.96 IPD khỏi trọng tâm giải phẫu (v_shape_r), 0.72 (jaw_r),
    0.51 (face_r). Ở đây tâm KHÔNG PHẢI một con số riêng để lệch được.
    """
    sp = SPEC[key]
    uv = canonical(face)
    idx = sp.moving_landmarks or tuple(range(len(uv)))
    c = uv[list(idx)].mean(0)
    return (float(c[0]), float(c[1]))


def table() -> str:
    """Bảng 48 dòng — đặc tả rút gọn, đủ để soi bằng mắt mà không mở code."""
    hd = (f"{'slider':<20}{'nhóm':<11}{'bên':<15}{'kiểu':<8}"
          f"{'sp':>3}{'mv':>4}{'sup':>4}{'anc':>4}{'syn':>4}  "
          f"{'biên độ':>10} {'bảo vệ':<28}{'che khuất'}")
    rows = [hd, "-" * len(hd)]
    for k in sorted(SPEC, key=lambda x: (GROUP_RANK[SPEC[x].group], x)):
        s = SPEC[k]
        amp = (f"{s.max_disp:.3f} IPD" if s.unit == "ipd" else
               f"{s.max_disp:.1f}°" if s.unit == "deg" else
               f"±{s.max_disp:.2f} {s.unit}")
        rows.append(f"{k:<20}{s.group:<11}{s.side:<15}{s.mode:<8}"
                    f"{len(s.spine):>3}{len(s.moving_landmarks):>4}"
                    f"{len(s.support_landmarks):>4}{len(s.fixed_anchors):>4}{len(s.synthetic):>4}  "
                    f"{amp:>10} {','.join(s.protection_masks):<28}{s.occlusion_behavior}")
    return "\n".join(rows)


#: Màu vẽ overlay (BGR). Ba vai trò ba màu khác nhau — đó là điều kiện để soi được bằng mắt.
OVERLAY_COLOR = {
    ROLE_SPINE:   (255, 255, 255),   # trắng — xương sống
    ROLE_FRAME:   (128, 128, 128),   # xám  — khung xương luôn có
    ROLE_ANCHOR:  (60, 60, 255),     # đỏ   — neo cứng, dịch = 0
    ROLE_MOVING:  (80, 220, 80),     # lục  — điểm DỊCH
    ROLE_SUPPORT: (255, 180, 60),    # lam  — hỗ trợ, vuốt về 0
}


def overlay(bgr, face, key: str, value: float = 100.0):
    """
    Vẽ tập điểm của MỘT slider lên ảnh: mỗi vai trò một màu, kèm mũi tên dịch chuyển thật.

    Đây không phải hình minh hoạ cho đẹp — nó là cách DUY NHẤT bắt được lỗi "điểm đúng nhưng
    hướng sai". Bảng số nói `jaw_r` có 14 điểm; chỉ nhìn mới thấy 14 điểm đó nằm trên đường hàm
    hay nằm lệch xuống cổ.
    """
    import cv2
    img = np.ascontiguousarray(bgr).copy()
    sp = SPEC[key]
    uv = canonical(face)
    cs = control_set({key: value}, focus=key)
    ipd = float(face.ipd)

    ring = np.asarray(face.from_canonical(ring_uv(cs["ring"])), np.float32)
    for x, y in ring:
        cv2.circle(img, (int(x), int(y)), 3, (200, 0, 200), -1, cv2.LINE_AA)

    r = max(2, int(round(ipd * 0.018)))
    for i, role in zip(cs["idx"], cs["role"]):
        x, y = face.pts[i]
        cv2.circle(img, (int(x), int(y)), r, OVERLAY_COLOR[role], -1, cv2.LINE_AA)
        cv2.circle(img, (int(x), int(y)), r, (0, 0, 0), 1, cv2.LINE_AA)

    if sp.spine:                                        # nối xương sống để thấy nó là ĐƯỜNG
        pts = np.round(face.pts[list(sp.spine)]).astype(np.int32)
        cv2.polylines(img, [pts], False, (255, 255, 255), max(1, r // 2), cv2.LINE_AA)

    for a, du, dv in sp.synthetic:
        x, y = face.from_canonical((uv[a] + np.array([du, dv], np.float32))[None])[0]
        cv2.drawMarker(img, (int(x), int(y)), (255, 0, 255), cv2.MARKER_TILTED_CROSS, 3 * r, 2)

    if sp.mode != "global":
        mi, md = field(face, key, value, uv=uv)
        p0 = np.asarray(face.from_canonical(uv[mi]), np.float32)
        p1 = np.asarray(face.from_canonical(uv[mi] + md * 4.0), np.float32)   # ×4 cho nhìn được
        for (x0, y0), (x1, y1) in zip(p0, p1):
            if np.hypot(x1 - x0, y1 - y0) > 1.5:
                cv2.arrowedLine(img, (int(x0), int(y0)), (int(x1), int(y1)),
                                (0, 235, 235), 1, cv2.LINE_AA, tipLength=0.3)

    amp = (f"{sp.max_disp:.3f} IPD" if sp.unit == "ipd" else
           f"{sp.max_disp:.1f} deg" if sp.unit == "deg" else f"{sp.max_disp:.2f} {sp.unit}")
    lines = [f"{key}   [{sp.side}]  {sp.mode}",
             f"{sp.semantic_region}",
             f"spine {len(sp.spine)}  moving {len(sp.moving_landmarks)}  "
             f"support {len(sp.support_landmarks)}  anchor {len(sp.fixed_anchors)}",
             f"amp {amp}   depth {sp.depth:.2f}   pts {cs['total']}   (mui ten x4)",
             f"protect: {','.join(sp.protection_masks)}   occl: {sp.occlusion_behavior}"]
    for n, tx in enumerate(lines):
        cv2.putText(img, tx, (10, 24 + 20 * n), cv2.FONT_HERSHEY_SIMPLEX, 0.48,
                    (0, 0, 0), 3, cv2.LINE_AA)
        cv2.putText(img, tx, (10, 24 + 20 * n), cv2.FONT_HERSHEY_SIMPLEX, 0.48,
                    (255, 255, 255), 1, cv2.LINE_AA)
    return img


def export_overlays(out_dir: str, img_path: str | None = None, long_edge: int = 1400) -> int:
    """Xuất một PNG cho MỖI slider. Trả số file đã ghi."""
    import cv2
    out = pathlib.Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    if img_path is None:
        cand = sorted(DEMO.glob("*.JPG"))
        if not cand:
            return 0
        img_path = str(cand[0])
    bgr = core.imread(str(img_path))
    h, w = bgr.shape[:2]
    s = long_edge / max(h, w)
    bgr = cv2.resize(bgr, (int(round(w * s)), int(round(h * s))), interpolation=cv2.INTER_AREA)
    if bgr.dtype != np.uint8:
        bgr = np.clip(bgr * 255.0, 0, 255).astype(np.uint8)
    faces = landmarks.detect(bgr, int(tuning.EngineTuning().oval_points))
    if not faces:
        return 0
    f = faces[0]
    n = 0
    for k in sorted(SPEC):
        cv2.imwrite(str(out / f"{k}.png"), overlay(bgr, f, k, 100.0))
        n += 1
    # thêm một tấm CHÚ GIẢI + một tấm preset xấu nhất, để thấy tập hợp lúc đông nhất
    legend = bgr.copy()
    for i, (role, col) in enumerate(sorted(OVERLAY_COLOR.items())):
        cv2.circle(legend, (24, 30 + 26 * i), 8, col, -1, cv2.LINE_AA)
        cv2.putText(legend, ROLE_NAME[role], (42, 36 + 26 * i), cv2.FONT_HERSHEY_SIMPLEX,
                    0.6, (0, 0, 0), 3, cv2.LINE_AA)
        cv2.putText(legend, ROLE_NAME[role], (42, 36 + 26 * i), cv2.FONT_HERSHEY_SIMPLEX,
                    0.6, (255, 255, 255), 1, cv2.LINE_AA)
    cv2.imwrite(str(out / "_LEGEND.png"), legend)

    cs = control_set(dict(WORST_PRESET))
    worst = bgr.copy()
    rr = max(2, int(round(f.ipd * 0.018)))
    for i, role in zip(cs["idx"], cs["role"]):
        x, y = f.pts[i]
        cv2.circle(worst, (int(x), int(y)), rr, OVERLAY_COLOR[role], -1, cv2.LINE_AA)
    for x, y in np.asarray(f.from_canonical(ring_uv(cs["ring"])), np.float32):
        cv2.circle(worst, (int(x), int(y)), 3, (200, 0, 200), -1, cv2.LINE_AA)
    cv2.putText(worst, f"WORST_PRESET  {len(cs['sliders'])} slider  {cs['total']} diem"
                       f"  (thin={cs['thinned']})", (10, 26), cv2.FONT_HERSHEY_SIMPLEX,
                0.6, (0, 0, 0), 3, cv2.LINE_AA)
    cv2.putText(worst, f"WORST_PRESET  {len(cs['sliders'])} slider  {cs['total']} diem"
                       f"  (thin={cs['thinned']})", (10, 26), cv2.FONT_HERSHEY_SIMPLEX,
                0.6, (255, 255, 255), 1, cv2.LINE_AA)
    cv2.imwrite(str(out / "_WORST_PRESET.png"), worst)
    return n + 2


def main() -> int:
    print(table())
    print()
    n_l = sum(1 for k in SPEC if k.endswith("_l"))
    print(f"tổng control: {len(SPEC)}   (cặp trái/phải: {n_l}, còn lại: {len(SPEC) - 2 * n_l})")
    want = {f.name for f in dataclasses.fields(ReshapeParams)}
    print(f"khớp ReshapeParams: thiếu={sorted(want - set(SPEC))} thừa={sorted(set(SPEC) - want)}")

    faces = []
    for q in sorted(DEMO.glob("*.JPG")):
        bgr = core.imread(str(q))
        hh, ww = bgr.shape[:2]
        k = 1400 / max(hh, ww)
        bgr = cv2.resize(bgr, (int(round(ww * k)), int(round(hh * k))), interpolation=cv2.INTER_AREA)
        if bgr.dtype != np.uint8:
            bgr = np.clip(bgr * 255.0, 0, 255).astype(np.uint8)
        fs = landmarks.detect(bgr, int(tuning.EngineTuning().oval_points))
        if fs:
            faces.append(fs[0])
    if faces:
        off = max(float(np.hypot(*(np.array(center_of(f, k)) -
                                   canonical(f)[list(SPEC[k].moving_landmarks)].mean(0))))
                  for f in faces for k in SPEC if SPEC[k].moving_landmarks)
        print(f"lệch tâm trên {len(faces)} ảnh thật: max {off:.4f} IPD "
              f"(bảng cũ `reshape.SLIDERS`: trung vị 0.132, max 1.029 — v_shape_r)")

    if "--overlays" in sys.argv:
        d = str(ENGINE / "bench" / "anatomy2")
        print(f"\nđã ghi {export_overlays(d)} PNG vào {d}")
    else:
        print("\n(thêm --overlays để xuất PNG mỗi slider vào bench/anatomy2/)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
