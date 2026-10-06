#!/usr/bin/env python3
"""
SOI LỚP BẢO VỆ BÓP MẶT (`retouch.protect`) TRÊN ẢNH THẬT — in SỐ, không in ý kiến.

Mỗi slider × ảnh: rò vào tóc (tổng / NGOÀI miền giải phẫu), phần hiệu ứng giữ lại, nếp gấp trước/sau
mặt nạ và sau `unfold`, đường gãy ở biên (feather so với nhị phân), dịch mống mắt/răng; PNG từng lớp
mặt nạ vào `engine/bench/protect/`. Bốn phép soi phụ: khoá `revision` dùng chung nguồn, vật che dựng,
nhân trọng số ở lưới thô, thiếu cả hai model. Kết luận ĐẠT khi không có nếp gấp mới và mống mắt/răng
đứng yên tuyệt đối — cổng canh cùng lời hứa trên ảnh demo là `tests/test_reshape_regression.py`.

    engine/.venv/bin/python engine/bench/do_protect.py
"""
from __future__ import annotations

import glob
import os
import sys
import time
from pathlib import Path

import cv2
import numpy as np

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

from retouch import core, landmarks, masks, reshape, tuning  # noqa: E402
from retouch.protect import (  # noqa: E402
    BG_FADE_IN, BG_FADE_OUT, BG_SEG_FLOOR, BROW_FLOOR, CAVITY_FLOOR, DEFAULT_DISP_IPD, EAR_FLOOR,
    LASH_FLOOR, NECK_FLOOR, Sources, _SRC_MEMO, _ramp, _smoothstep, apply, field, foldover,
    quad_flips, reset, slider_amplitude, sources, unfold,
)

BENCH_DIR = str(ENGINE / "bench" / "protect")
DEMO_GLOB = str(ENGINE.parent / "Demo" / "Ảnh Raw demo" / "*.JPG")


def disp_amplitude(mx: np.ndarray, my: np.ndarray, ipd: float, step: int = 4) -> float:
    """
    Biên độ THẬT của một trường dịch chuyển, tính bằng IPD. Lấy mẫu thưa vì ta cần cực đại của
    một trường trơn, không cần từng pixel — ở 45 MP, `step=4` rẻ hơn 16 lần và lệch dưới 0.1%.
    """
    sub_x, sub_y = mx[::step, ::step], my[::step, ::step]
    h, w = sub_x.shape[:2]
    ix = (np.arange(w, dtype=np.float32) * step)[None, :]
    iy = (np.arange(h, dtype=np.float32) * step)[:, None]
    return float(np.hypot(sub_x - ix, sub_y - iy).max()) / max(float(ipd), 1e-6)


def seam_break(mx: np.ndarray, my: np.ndarray, w: np.ndarray) -> dict:
    """
    Có "đường gãy" ở biên mặt nạ không — đo bằng ĐỘ CONG của trường dịch chuyển.

    Mặt nạ nhị phân để lại bậc thang trong ĐẠO HÀM của trường, nên ở đó |Laplacian| vọt lên so
    với lân cận. Hàm này so p99.9 của |Laplacian| TRÊN DẢI BIÊN mặt nạ (10% pixel có |∇W| lớn
    nhất) với p99.9 của |Laplacian| ở phần còn lại của vùng đang biến dạng.

    `ratio` ≈ 1 nghĩa là biên mặt nạ không đặc biệt hơn chỗ nào khác — không có đường gãy. Con số
    này không có ngưỡng tuyệt đối; nó chỉ có nghĩa khi so BẢN CÓ FEATHER với BẢN NHỊ PHÂN của
    cùng ảnh, cùng slider. `main()` in cả hai cạnh nhau.
    """
    h, wd = mx.shape[:2]
    ix = np.arange(wd, dtype=np.float32)[None, :]
    iy = np.arange(h, dtype=np.float32)[:, None]
    dmag = np.hypot(mx - ix, my - iy).astype(np.float32)
    if dmag.max() <= 1e-9:
        return {"ratio": 0.0, "edge": 0.0, "bulk": 0.0}
    lap = np.abs(cv2.Laplacian(dmag, cv2.CV_32F, ksize=3))

    gm = np.hypot(cv2.Sobel(w, cv2.CV_32F, 1, 0, ksize=3),
                  cv2.Sobel(w, cv2.CV_32F, 0, 1, ksize=3))
    active = dmag > 0.02 * dmag.max()
    if not active.any():
        return {"ratio": 0.0, "edge": 0.0, "bulk": 0.0}
    thr = float(np.percentile(gm[active], 90.0))
    edge = active & (gm >= max(thr, 1e-9))
    bulk = active & (gm < max(thr, 1e-9))
    if not edge.any() or not bulk.any():
        return {"ratio": 0.0, "edge": 0.0, "bulk": 0.0}
    e = float(np.percentile(lap[edge], 99.9))
    b = float(np.percentile(lap[bulk], 99.9))
    return {"ratio": float(e / max(b, 1e-9)), "edge": e, "bulk": b}


def region_share(mx: np.ndarray, my: np.ndarray, region: np.ndarray) -> float:
    """Tỉ lệ TỔNG dịch chuyển rơi vào một vùng. Đây là định nghĩa của "rò rỉ" dùng xuyên suốt."""
    h, wd = mx.shape[:2]
    ix = np.arange(wd, dtype=np.float32)[None, :]
    iy = np.arange(h, dtype=np.float32)[:, None]
    d = np.hypot(mx - ix, my - iy)
    tot = float(d.sum())
    return 0.0 if tot <= 1e-9 else float((d * region).sum() / tot)


def max_shift(mx: np.ndarray, my: np.ndarray, region: np.ndarray) -> float:
    """Dịch chuyển LỚN NHẤT bên trong một vùng, tính bằng pixel. Dùng cho mống mắt và răng."""
    h, wd = mx.shape[:2]
    ix = np.arange(wd, dtype=np.float32)[None, :]
    iy = np.arange(h, dtype=np.float32)[:, None]
    d = np.hypot(mx - ix, my - iy)
    sel = region > 0.5
    return float(d[sel].max()) if sel.any() else 0.0


def _demo_images(limit: int = 4) -> list[str]:
    return sorted(glob.glob(DEMO_GLOB))[:limit]


def _check_revision(bgr, face, t) -> None:
    """
    Preview và export có dùng CHUNG một nguồn mask không?

    Hai câu hỏi khác nhau, đo riêng:
      1. Cùng `revision` ⇒ cùng đối tượng `Sources` (không chạy lại model). Phải là `True`.
      2. Không có `revision`, hai khổ khác nhau ⇒ hai lần chạy model. In IoU để biết giá phải trả.
    """
    reset()
    a = sources(bgr, revision=("rev-test",))
    b = sources(bgr, revision=("rev-test",))
    same = a is b
    half = cv2.resize(bgr, (bgr.shape[1] // 2, bgr.shape[0] // 2), interpolation=cv2.INTER_AREA)
    reset()
    s1 = sources(bgr)
    reset()
    s2 = sources(half)
    if s1.has_hair and s2.has_hair:
        x, y = s1.skin.hair > 0.5, s2.skin.hair > 0.5
        u = int((x | y).sum())
        iou = float((x & y).sum() / u) if u else 1.0
    else:
        iou = float("nan")
    f1 = field(bgr, face, t, revision=("rev-test",))
    f2 = field(bgr, face, t, revision=("rev-test",))
    print("\n[revision] cùng khoá ⇒ cùng Sources: %s · cùng ProtectField: %s"
          % (same, f1 is f2))
    print("[revision] KHÔNG có khoá, hai khổ khác nhau ⇒ IoU lớp tóc = %.4f "
          "(đây là giá của việc không truyền `revision`)" % iou)
    reset()


def _check_occluder(bgr, face, t) -> None:
    """
    Nhánh CONFIDENCE có thật sự bắt được vật che không.

    Bốn ảnh mẫu không có kính, không có tay che, không có sản phẩm — nên nhánh này chỉ kiểm được
    bằng vật che DỰNG NHÂN TẠO. Nói thẳng giới hạn: đây là bằng chứng cho việc "cơ chế chạy",
    KHÔNG phải bằng chứng cho việc "chạy đúng trên ca thật".

    Vật che: một hình chữ nhật xám phẳng dán lên má, cỡ 0.5×0.6 IPD.
    """
    reset()
    img = bgr.copy()
    c = face.center
    ipd = face.ipd
    x0 = int(c[0] + 0.15 * ipd)
    y0 = int(c[1] + 0.35 * ipd)
    x1, y1 = int(x0 + 0.50 * ipd), int(y0 + 0.60 * ipd)
    x0, y0 = max(0, x0), max(0, y0)
    x1, y1 = min(img.shape[1], x1), min(img.shape[0], y1)
    img[y0:y1, x0:x1] = (60, 70, 200)          # BGR: một mảng màu phẳng, không phải da

    f0 = field(bgr, face, t, revision=("occ", 0))
    conf0 = float(cv2.resize(f0.conf, (bgr.shape[1], bgr.shape[0]),
                             interpolation=cv2.INTER_LINEAR)[y0:y1, x0:x1].mean())
    reset()
    f1 = field(img, face, t, revision=("occ", 1))
    conf1 = float(cv2.resize(f1.conf, (img.shape[1], img.shape[0]),
                             interpolation=cv2.INTER_LINEAR)[y0:y1, x0:x1].mean())
    w0 = float(f0.weights("cheekbone_l", 0.05)[y0:y1, x0:x1].mean())
    w1 = float(f1.weights("cheekbone_l", 0.05)[y0:y1, x0:x1].mean())
    print("[vật che dựng] conf trên mảng che: %.3f → %.3f · trọng số cheekbone_l: %.3f → %.3f"
          % (conf0, conf1, w0, w1))
    reset()


def _check_coarse(bgr, face, t) -> None:
    """Nhân trọng số ở LƯỚI THÔ (đường rẻ khi export) lệch bao nhiêu so với nhân ở khổ đầy đủ."""
    tt = tuning.EngineTuning()
    h, w = bgr.shape[:2]
    f = field(bgr, face, t, revision=("coarse",))
    g = int(tt.mls_grid)
    worst = 0.0
    for k in list(reshape.SLIDERS)[:12]:
        p = reshape.ReshapeParams()
        setattr(p, k, 100.0)
        mx0, my0 = reshape.displacement((h, w), face, p, tt)
        amp = disp_amplitude(mx0, my0, face.ipd)
        if amp <= 1e-6:
            continue
        ix = np.arange(w, dtype=np.float32)[None, :]
        iy = np.arange(h, dtype=np.float32)[:, None]
        dx, dy = mx0 - ix, my0 - iy
        W = f.weights(k, amp)
        Wg = cv2.resize(f.work_weights(k, amp), (g, g), interpolation=cv2.INTER_LINEAR)
        bx = cv2.resize(cv2.resize(dx, (g, g), interpolation=cv2.INTER_AREA) * Wg, (w, h),
                        interpolation=cv2.INTER_CUBIC)
        by = cv2.resize(cv2.resize(dy, (g, g), interpolation=cv2.INTER_AREA) * Wg, (w, h),
                        interpolation=cv2.INTER_CUBIC)
        worst = max(worst, float(np.hypot(dx * W - bx, dy * W - by).max()))
    print("[lưới thô] nhân trọng số ở lưới MLS %d² lệch tối đa %.3f px = %.3f%% IPD "
          "so với nhân ở khổ đầy đủ" % (g, worst, 100 * worst / face.ipd))
    reset()


def _check_degraded(bgr, face, t) -> None:
    """Mất cả hai model thì mặt nạ vẫn phải dựng được, không ném lỗi, và vẫn cấm mống mắt."""
    reset()
    _SRC_MEMO.put(("degraded",), Sources(skin=None, parse=None))
    f = field(bgr, face, t, revision=("degraded",))
    W = f.weights("temple_l", 0.04)
    iris = np.zeros(bgr.shape[:2], np.float32)
    for cpt in (face.eye_l, face.eye_r):
        cv2.circle(iris, (int(round(float(cpt[0]))), int(round(float(cpt[1])))),
                   max(1, int(round(float(face.iris_r_px)))), 1.0, -1)
    print("[thiếu model] tóc=%s bộ-phận=%s · W trong [%.3f, %.3f] · W max ở mống mắt = %.2e"
          % (f.has_hair, f.has_parts, float(W.min()), float(W.max()),
             float(W[iris > 0.5].max())))
    reset()


def main(long_edge: int = 1400, limit: int = 4) -> int:
    """
    Tự kiểm trên ảnh THẬT. In SỐ, không in ý kiến.
    """

    paths = _demo_images(limit)
    if not paths:
        print("KHÔNG có ảnh mẫu ở", DEMO_GLOB)
        return 1
    os.makedirs(BENCH_DIR, exist_ok=True)

    t = tuning.EngineTuning()
    keys = list(reshape.SLIDERS.keys())
    rows: list[tuple] = []
    tot = {"fold_raw": 0, "fold_now": 0, "fold_new": 0, "fold_fix": 0, "fold_added": 0,
           "quad_new": 0, "iris": 0.0, "teeth": 0.0, "ms": [], "seam_soft": [], "seam_bin": [],
           "wmax_iris": 0.0, "wmax_teeth": 0.0}
    first = None

    for path in paths:
        bgr = core.imread(path)
        h0, w0 = bgr.shape[:2]
        s = long_edge / max(h0, w0)
        bgr = cv2.resize(bgr, (int(round(w0 * s)), int(round(h0 * s))),
                         interpolation=cv2.INTER_AREA)
        faces = landmarks.detect(bgr, int(t.oval_points))
        if not faces:
            print("bỏ qua (không dò được mặt):", os.path.basename(path))
            continue
        face = faces[0]
        mc = masks.MaskCache(bgr, face, t)
        h, w = bgr.shape[:2]
        if first is None:
            first = (bgr, face)

        t0 = time.time()
        f = field(bgr, face, t, revision=("selftest", path))
        t_build = (time.time() - t0) * 1000

        # Vùng dùng để chấm điểm, ở khổ ảnh.
        hair_full = cv2.resize((f.d_hair <= 0.0).astype(np.float32), (w, h),
                               interpolation=cv2.INTER_LINEAR)
        # MỐNG MẮT THẬT, dựng thẳng ở khổ ảnh với bán kính THẬT (không nhân `protect_iris`).
        # Không lấy lõi ở lưới làm việc rồi phóng lên: hai phép nội suy khác nhau (NEAREST cho
        # vùng, LINEAR cho trọng số) lệch nhau đúng một ô ở biên, và ô đó làm phép đo báo 0.38 px
        # trong khi mặt nạ hoàn toàn đúng. Đo bằng chính hình tròn giải phẫu thì không có khe đó.
        iris_full = np.zeros((h, w), np.float32)
        for cpt in (face.eye_l, face.eye_r):
            cv2.circle(iris_full, (int(round(float(cpt[0]))), int(round(float(cpt[1])))),
                       max(1, int(round(float(face.iris_r_px)))), 1.0, -1)
        # RĂNG: co lõi vào 2 ô lưới trước khi phóng, cùng lý do.
        te = (f.d_teeth <= 0.0).astype(np.uint8)
        te = cv2.erode(te, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
        teeth_full = (cv2.resize(te.astype(np.float32), (w, h),
                                 interpolation=cv2.INTER_LINEAR) > 0.99).astype(np.float32)

        print("\n== %s  %dx%d  ipd=%.1f  yaw=%.1f°  tóc=%s bộ-phận=%s  dựng trường %.0f ms"
              % (os.path.basename(path), w, h, face.ipd, np.degrees(face.yaw),
                 f.has_hair, f.has_parts, t_build))
        print("   %-19s %6s %6s %6s %6s %5s %5s %5s %5s %5s %5s"
              % ("slider", "tóc0", "tóc1", "xa0", "xa1", "phủ", "giữ", "fold0", "fold1", "gỡ", "ms"))

        for k in keys:
            p = reshape.ReshapeParams()
            setattr(p, k, 100.0)
            mx0, my0 = reshape.displacement((h, w), face, p, t)
            amp = disp_amplitude(mx0, my0, face.ipd)
            if amp <= 1e-6:
                continue                                     # slider chết — không có gì để đo

            t0 = time.time()
            W = f.weights(k, amp)
            t_w = (time.time() - t0) * 1000
            mx, my = apply(mx0, my0, W)

            base_hair = region_share(mx0, my0, hair_full)
            new_hair = region_share(mx, my, hair_full)

            env = cv2.resize(f.envelope(k), (w, h), interpolation=cv2.INTER_LINEAR)
            # "TÓC XA": phần dịch chuyển rơi vào tóc NẰM NGOÀI miền giải phẫu của slider. Đây mới
            # là ĐỊNH HƯỚNG SAI thật sự. Tóc nằm ĐÚNG trên thái dương thì việc slider "thái dương"
            # làm nó dịch là đúng, không phải rò rỉ — lập luận này về sau thắng hẳn: 03/08/2026
            # lớp bảo vệ tóc bị gỡ, nên hai cột `tóc0`/`tóc1` nay ĐO chứ không còn chấm. Chỉ số tổng
            # (`tóc0`/`tóc1`) giữ lại để so được với con số 40%/38%/31% trong bản đánh giá cũ.
            far_hair = hair_full * (env < 0.5).astype(np.float32)
            base_far = region_share(mx0, my0, far_hair)
            new_far = region_share(mx, my, far_hair)

            # "giữ%": tổng dịch chuyển TRONG chính vùng giải phẫu của slider, sau / trước. Đây
            # là cái GIÁ của việc siết, và không in nó ra là giấu nửa sự thật.
            anat = (env > 0.85).astype(np.float32)
            ix = np.arange(w, dtype=np.float32)[None, :]
            iy = np.arange(h, dtype=np.float32)[:, None]
            d0 = float((np.hypot(mx0 - ix, my0 - iy) * anat).sum())
            d1 = float((np.hypot(mx - ix, my - iy) * anat).sum())
            keep_pct = 100.0 * d1 / max(d0, 1e-9)

            f_raw = foldover(mx0, my0)["count"]
            f_now = foldover(*apply(mx0, my0, mc.protect))["count"]     # engine hiện tại
            f_new = foldover(mx, my)["count"]
            mxu, myu, st = unfold(mx, my, face.ipd, pin=f.hard(k, amp))
            q_new = quad_flips(mxu, myu)["count"]

            sm_soft = seam_break(mx, my, W)["ratio"]
            Wb = (W > 0.5).astype(np.float32)                # cùng mặt nạ, nhưng NHỊ PHÂN
            sm_bin = seam_break(*apply(mx0, my0, Wb), Wb)["ratio"]

            tot["fold_raw"] += f_raw
            tot["fold_now"] += f_now
            tot["fold_new"] += f_new
            tot["fold_fix"] += st["after"]
            tot["fold_added"] += max(0, f_new - f_raw)
            tot["quad_new"] += q_new
            tot["wmax_iris"] = max(tot["wmax_iris"], float(W[iris_full > 0.5].max()))
            if (teeth_full > 0.5).any():
                tot["wmax_teeth"] = max(tot["wmax_teeth"], float(W[teeth_full > 0.5].max()))
            tot["iris"] = max(tot["iris"], max_shift(mxu, myu, iris_full))
            tot["teeth"] = max(tot["teeth"], max_shift(mxu, myu, teeth_full))
            tot["ms"].append(t_w)
            if sm_soft > 0:
                tot["seam_soft"].append(sm_soft)
            if sm_bin > 0:
                tot["seam_bin"].append(sm_bin)
            rows.append((k, 100 * base_hair, 100 * new_hair, keep_pct,
                         100 * base_far, 100 * new_far))
            print("   %-19s %6.1f %6.1f %6.1f %6.1f %5.2f %5.1f %5d %5d %5d %5.1f"
                  % (k, 100 * base_hair, 100 * new_hair, 100 * base_far, 100 * new_far,
                     f.hair_coverage(k), keep_pct, f_raw, f_new, st["after"], t_w))

        # ── xuất PNG để nhìn bằng mắt ──────────────────────────────────────────────────────
        stem = os.path.splitext(os.path.basename(path))[0].replace(" ", "")
        fh, fs = f.feathers(DEFAULT_DISP_IPD)
        layers = {
            "iris": _ramp(f.d_iris, 0.0, fh), "teeth": _ramp(f.d_teeth, 0.0, fh),
            # KHÔNG có lớp "hair": vẽ ra một lớp bảo vệ đã gỡ là nói dối bằng hình.
            "neck": _ramp(f.d_neck, NECK_FLOOR, fs),
            "ear": _ramp(f.d_ear, EAR_FLOOR, fs), "brow": _ramp(f.d_brow, BROW_FLOOR, fs),
            "lash": _ramp(f.d_lash, LASH_FLOOR, fs),
            "cavity": _ramp(f.d_cavity, CAVITY_FLOOR, fs),
            "conf": f.conf,
            "bg": (_smoothstep((BG_FADE_OUT - f.d_out) / (BG_FADE_OUT - BG_FADE_IN))
                   * (1.0 - (1.0 - BG_SEG_FLOOR) * f.seg_bg)),
        }
        for nm, pl in layers.items():
            cv2.imwrite(os.path.join(BENCH_DIR, f"{stem}__layer_{nm}.png"),
                        np.clip(cv2.resize(np.asarray(pl, np.float32), (w, h),
                                           interpolation=cv2.INTER_LINEAR) * 255,
                                0, 255).astype(np.uint8))
        for k in ("temple_l", "temple_r", "jaw_r", "chin_length", "eye_size_l", "mouth_width"):
            cv2.imwrite(os.path.join(BENCH_DIR, f"{stem}__W_{k}.png"),
                        np.clip(f.weights(k, slider_amplitude(k)) * 255, 0, 255).astype(np.uint8))

    if not rows:
        print("không đo được gì")
        return 1

    b = np.array([r[1] for r in rows])
    a = np.array([r[2] for r in rows])
    g = np.array([r[3] for r in rows])
    fb = np.array([r[4] for r in rows])
    fa = np.array([r[5] for r in rows])
    print("\n---- TỔNG (%d cặp slider × ảnh) ----" % len(rows))
    print("rò vào tóc  TRƯỚC : TB %5.1f%%  p90 %5.1f%%  max %5.1f%%"
          % (b.mean(), np.percentile(b, 90), b.max()))
    print("rò vào tóc   SAU  : TB %5.1f%%  p90 %5.1f%%  max %5.1f%%"
          % (a.mean(), np.percentile(a, 90), a.max()))
    print("tóc XA miền  TRƯỚC: TB %5.1f%%  p90 %5.1f%%  max %5.1f%%"
          % (fb.mean(), np.percentile(fb, 90), fb.max()))
    print("tóc XA miền   SAU : TB %5.1f%%  p90 %5.1f%%  max %5.1f%%"
          % (fa.mean(), np.percentile(fa, 90), fa.max()))
    over5 = [(r[0], r[2]) for r in rows if r[2] > 5.0]
    if over5:
        print("ca rò > 5%% sau bảo vệ (%d/%d): %s" % (
            len(over5), len(rows),
            ", ".join("%s %.0f%%" % x for x in sorted(over5, key=lambda x: -x[1])[:8])))
    print("giữ hiệu ứng      : TB %5.1f%%  p10 %5.1f%%  min %5.1f%%"
          % (g.mean(), np.percentile(g, 10), g.min()))
    print("fold-over  MLS thô: %5d px   engine hiện tại (mc.protect): %5d px"
          % (tot["fold_raw"], tot["fold_now"]))
    print("fold-over  mặt nạ : %5d px   trong đó DO MẶT NẠ SINH RA: %d px"
          % (tot["fold_new"], tot["fold_added"]))
    print("fold-over sau gỡ  : %5d px   tự cắt lưới: %d ô" % (tot["fold_fix"], tot["quad_new"]))
    print("trọng số tại vùng HARD: mống mắt max %.2e · răng max %.2e (phải là 0)"
          % (tot["wmax_iris"], tot["wmax_teeth"]))
    if tot["seam_soft"]:
        print("đường gãy ở biên  : feather %.2f  vs  NHỊ PHÂN %.2f  (p99.9 |∇²d| biên / lân cận)"
              % (float(np.mean(tot["seam_soft"])), float(np.mean(tot["seam_bin"]))))
    print("dịch mống mắt max : %.4f px    dịch răng max: %.4f px" % (tot["iris"], tot["teeth"]))
    print("weights() mỗi lần : TB %.1f ms  p95 %.1f ms  (khổ %d px)"
          % (float(np.mean(tot["ms"])), float(np.percentile(tot["ms"], 95)), long_edge))
    print("PNG mask đã ghi   :", BENCH_DIR)

    if first is not None:
        _check_revision(first[0], first[1], t)
        _check_occluder(first[0], first[1], t)
        _check_coarse(first[0], first[1], t)
        _check_degraded(first[0], first[1], t)

    ok = (tot["fold_fix"] == 0 and tot["quad_new"] == 0
          and tot["fold_added"] == 0
          and tot["wmax_iris"] == 0.0 and tot["wmax_teeth"] == 0.0
          and tot["iris"] < 1e-6 and tot["teeth"] < 1e-6)
    print("KẾT LUẬN:", "ĐẠT" if ok else "KHÔNG ĐẠT")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
