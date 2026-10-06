"""
Bộ kiểm HÌNH HỌC của phép bóp mặt — nếp gấp, đối xứng, và tính nhất quán của target.

=================================================================================================
VÌ SAO FILE NÀY TỒN TẠI
=================================================================================================
`check.py` gốc (nghỉ hưu 23/09) ĐẠT 40/40 trong suốt thời gian trường warp đang gấp 1799 pixel. Nó
kiểm khoảng hợp lệ, an toàn JSON, token UI, font, build — KHÔNG kiểm hình học của phép biến dạng.
Một bộ kiểm không bao giờ đỏ được vì một lớp lỗi thì không chứng minh được gì về lớp lỗi đó.

Nếp gấp là lỗi NHÌN THẤY ĐƯỢC: định thức Jacobian âm nghĩa là hai vùng đích khác nhau lấy mẫu
cùng một vùng nguồn theo hai chiều ngược nhau — da gấp lên chính nó.

=================================================================================================
HAI LOẠI SAI SỐ, ĐỪNG TRỘN
=================================================================================================
    pre-MLS   sai số DỰNG LẠI tại knot: điểm dày nội suy ra có khớp đúng vector mà `field()` giao
              cho knot đó không. Đây là tính chất của KIẾN TRÚC nội suy, phải ≈ 0 tuyệt đối.
    post-MLS  sai số ĐẠT ĐƯỢC sau khi MLS giải: landmark có thật sự dời đúng khoảng đã yêu cầu
              không. Luôn > 0 vì MLS là xấp xỉ toàn cục, không phải nội suy chính xác.

Trộn hai số này lại là cách chắc chắn nhất để không biết mình đang sửa cái gì.

=================================================================================================
LỊCH SỬ — ba nguyên nhân đã cô lập, mỗi lần đổi ĐÚNG MỘT biến
=================================================================================================
 1. `ramp` khai theo TỈ LỆ cung ⇒ cung 4 đỉnh bị ăn hết hai đầu, 2/4 điểm moving dịch 0.00 px.
 2. Điểm dày tự gọi `_weight(d=0)` ⇒ dựng một field SONG SONG lệch với `field()`; sai số tại knot
    4.0–27.7 px, và hai ràng buộc lệch nhau ở cự ly vài pixel là định nghĩa của nếp gấp.
 3. Pháp tuyến dense của nửa `_r` quay ngược ~180° (dot trung vị −0.994) vì cung gương giữ nguyên
    thứ tự chỉ số nên chiều polyline đảo. Sửa riêng biến này: `jaw_r` 1062 → 0 px trên 03062026.

Chạy:  engine/.venv/bin/python tests/test_reshape_fold.py
(venv chưa có pytest; runner này chạy độc lập được và cũng để pytest thu gom được qua `test_*`.)
"""
from __future__ import annotations

import dataclasses
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import anatomy, core, landmarks, masks, protect, reshape, tuning   # noqa: E402
from retouch.reshape import ReshapeParams                                       # noqa: E402

DEMO = Path(__file__).resolve().parents[2] / "Demo" / "Ảnh Raw demo"
LONG_EDGE = 1400

CASES = {
    "jaw_l=100": dict(jaw_l=100.0),
    "jaw_r=100": dict(jaw_r=100.0),
    "jaw_l=jaw_r=100": dict(jaw_l=100.0, jaw_r=100.0),
    "jaw_l=jaw_r=-100": dict(jaw_l=-100.0, jaw_r=-100.0),
    "jaw+vshape": dict(jaw_l=100.0, jaw_r=100.0, v_shape_l=70.0, v_shape_r=70.0),
    "một bên": dict(jaw_l=100.0, v_shape_l=100.0),
    "face+temple": dict(face_l=100.0, face_r=100.0, temple_l=100.0, temple_r=100.0),
    "cheekbone+chin": dict(cheekbone_l=100.0, cheekbone_r=100.0,
                           chin_taper=100.0, chin_length=100.0),
    "jaw+vshape inward": dict(jaw_l=-100.0, jaw_r=-100.0,
                              v_shape_l=-100.0, v_shape_r=-100.0),
    "chin mixed": dict(chin_taper=-100.0, chin_length=100.0,
                       chin_shape_l=-100.0, chin_shape_r=-100.0, double_chin=100.0),
    "ratio mixed": dict(forehead_height=-100.0, midface_length=100.0,
                        lower_face_length=-100.0, feature_spacing=100.0),
    "brows mixed": dict(brow_height_l=100.0, brow_height_r=-100.0,
                        brow_tilt_l=100.0, brow_tilt_r=-100.0),
    # `eye_distance` hợp-nhất đã chết đời 68-thanh (soát 21/08, cùng chuyến với TABS của
    # test_reshape_all) — hợp đồng nay là CẶP l/r kéo đồng thời, giữ nguyên cường độ ca thử.
    "eyes mixed": dict(eye_size_l=100.0, eye_size_r=100.0,
                       eye_height_l=100.0, eye_height_r=100.0,
                       eye_width_l=-100.0, eye_width_r=-100.0,
                       eye_distance_l=-100.0, eye_distance_r=-100.0,
                       eye_tilt_l=100.0, eye_tilt_r=-100.0),
    "nose mixed": dict(nose_width=-100.0, nose_bridge_width=-100.0,
                       nose_length=100.0, nose_tip_size=-100.0, nose_tip_lift=100.0),
    "mouth mixed": dict(mouth_size=100.0, mouth_width=-100.0,
                        upper_lip=100.0, lower_lip=100.0,
                        mouth_corner_lift=100.0, mouth_position=-100.0),
    "all tabs realistic": dict(anatomy.WORST_PRESET),
}

#: Nghiệm thu của MAP ĐƯỢC GIAO. `raw` vẫn in nhưng không gate: khi topology flow kích hoạt,
#: trường MLS đó là VẬN TỐC đầu vào, không phải ánh xạ endpoint gửi tới `cv2.remap`.
GATE = {"final": 0, "quad": 0, "pre_mls_ipd": 1e-6, "budget": 149,
        "min_effect_ratio": 0.95}


def _load(name: str):
    bgr = core.imread(str(DEMO / name))
    if bgr is None:
        return None
    h, w = bgr.shape[:2]
    s = LONG_EDGE / max(h, w)
    return core.to_float(cv2.resize(bgr, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA))


def _metrics(bgr, f, t, mc, kw):
    """Mọi con số cho MỘT ca. Trả dict — không in gì, để test khác dùng lại được."""
    h, w = bgr.shape[:2]
    p = dataclasses.replace(ReshapeParams(), **kw)
    reshape._DISP_MEMO.clear()
    uv = anatomy.canonical(f)
    nm = anatomy.oval_normals(uv)

    src, dst = anatomy.build(f, p, budget=reshape._ANATOMY_BUDGET)

    # ── pre-MLS: điểm dày nội suy có khớp vector authoritative tại knot không ──────────────
    pre = 0.0
    dots = []
    for key, val in kw.items():
        sp = anatomy.SPEC.get(key)
        if sp is None or sp.mode != "contour" or len(sp.spine) < 2:
            continue
        mi, md = anatomy.field(f, key, val, uv=uv, nrm_map=nm)
        fmap = {int(k): md[j] for j, k in enumerate(mi)}
        path, _, _, ids = anatomy._contour_path(sp, uv)
        got = anatomy._dense_contrib(sp, uv, fmap, nm, path)
        z = np.zeros(2, np.float32)
        want = np.stack([np.asarray(fmap.get(int(k), z), np.float32) for k in ids])
        pre = max(pre, float(np.abs(got - want).max()))
        # COSINE GIỮA `got` VÀ `want`, không phải giữa `got` và một pháp tuyến tĩnh. Slider giá
        # trị ÂM cho vector ngược pháp tuyến — đó là ĐÚNG, và so với pháp tuyến sẽ báo −1.000
        # như một lỗi giả. So hai vector với nhau thì dương cả ở chiều âm lẫn chiều dương.
        gn = np.linalg.norm(got, axis=1)
        wn = np.linalg.norm(want, axis=1)
        live = (gn > 1e-9) & (wn > 1e-9)
        if live.any():
            dots.extend(((got[live] * want[live]).sum(1) / (gn[live] * wn[live])).tolist())

    # ── trường dịch chuyển, trước và sau bảo vệ ───────────────────────────────────────────
    reshape._GROUP_GRID_MEMO.clear()
    fields = reshape._group_grid_fields((h, w), f, p, t)
    group_budget = max((item[4] for item in fields), default=0)
    mx, my, _ = reshape._grouped_protected_displacement((h, w), f, p, t, mc)
    det_raw = protect.jacobian_det(mx.astype(np.float32), my.astype(np.float32))
    ix = np.arange(w, dtype=np.float32)[None, :].repeat(h, 0)
    iy = np.arange(h, dtype=np.float32)[:, None].repeat(w, 1)
    # HÀNG RÀO TÔ-PÔ — đúng thứ `warp()` chạy ở production. Đo sau nó mới là đo cái người dùng
    # thật sự nhận; đo trước là đo một trạng thái không bao giờ tới màn hình.
    gx, gy, guard = reshape.finalize_displacement(mx, my, f, p)
    det_fin = protect.jacobian_det(gx.astype(np.float32), gy.astype(np.float32))

    # `protect.quad_flips` đo DIỆN TÍCH CÓ DẤU của từng ô lưới — đó mới là tự cắt. Bản trước
    # đếm đổi dấu Jacobian theo ĐƯỜNG CHÉO, một đại lượng khác hẳn và không có nghĩa hình học.
    quad = int(protect.quad_flips(gx.astype(np.float32), gy.astype(np.float32))["count"])

    # ── post-MLS [CHẨN ĐOÁN XẤP XỈ — KHÔNG PHẢI TIÊU CHÍ] ─────────────────────────────────
    # Ba chỗ chưa chính xác, ghi rõ để không ai dùng nó kết luận về thuật toán:
    #   1. `mx/my` là ánh xạ NGHỊCH (đích → nguồn), còn ở đây đọc nó như dịch chuyển thuận.
    #   2. Ca nhiều slider so trường MLS ĐÃ TỔNG HỢP với từng slider RIÊNG lẻ.
    #   3. Chưa đánh giá ánh xạ nghịch tại toạ độ ĐÍCH.
    post = 0.0
    for key, val in kw.items():
        if anatomy.SPEC[key].mode == "global":
            continue
        mi, md = anatomy.field(f, key, val, uv=uv, nrm_map=nm)
        if not len(mi):
            continue
        P = f.pts[mi]
        yy = np.clip(P[:, 1].astype(int), 0, h - 1)
        xx = np.clip(P[:, 0].astype(int), 0, w - 1)
        got = np.stack([mx[yy, xx] - P[:, 0], my[yy, xx] - P[:, 1]], 1)
        want = f.from_canonical(uv[mi] + md) - f.from_canonical(uv[mi])
        post = max(post, float(np.abs(np.linalg.norm(got, axis=1)
                                      - np.linalg.norm(want, axis=1)).max()))

    return {
        "n": group_budget,
        "raw": int((det_raw <= 0).sum()),
        "final": int((det_fin <= 0).sum()),
        "quad": quad,
        "pre": pre,
        "post": post,
        "dot_min": min(dots) if dots else float("nan"),
        "amp_px": float(guard["reshape_requested_amplitude"]) * float(f.ipd),
        "clamp": guard["reshape_clamp_factor"],
        "eff_amp": guard["reshape_effective_amplitude"],
        "req_amp": guard["reshape_requested_amplitude"],
        "blocked": bool(guard["blocked"]),
        "method": str(guard.get("topology_method", "unknown")),
    }


def run_regression() -> bool:
    imgs = sorted(p.name for p in DEMO.glob("*.JPG"))
    assert imgs, ("KHÔNG có ảnh trong 'Ảnh Raw demo' — ca nghiệm thu chính phải thực sự chạy, "
                  "không được lặng lẽ pass")

    ok = True
    print(f"{'ảnh':<10}{'ca':<19}{'điểm':>5}{'raw':>6}{'final':>6}{'quad':>6}"
          f"{'preMLS':>10}{'clamp':>7}{'ampIPD':>8}{'hiệu lực':>9}")
    print("-" * 92)
    for name in imgs:
        bgr = _load(name)
        if bgr is None:
            continue
        t = tuning.EngineTuning()
        faces = landmarks.detect(bgr, oval_points=int(t.oval_points))
        if not faces:
            continue
        f = faces[0]
        mc = masks.MaskCache(bgr, f, t)
        for tag, kw in CASES.items():
            m = _metrics(bgr, f, t, mc, kw)
            bad = []
            if m["final"] > GATE["final"]:
                bad.append("final")
            if m["quad"] > GATE["quad"]:
                bad.append("quad")
            if m["pre"] > GATE["pre_mls_ipd"]:
                bad.append("preMLS")
            if m["n"] > GATE["budget"]:
                bad.append("budget")
            if m["blocked"]:
                bad.append("blocked")
            ratio = m["eff_amp"] / max(m["req_amp"], 1e-9)
            if ratio < GATE["min_effect_ratio"]:
                bad.append("effect")
            if bad:
                ok = False
            flag = " ⚠co mạnh" if m["clamp"] < 0.80 else ""
            print(f"{name[5:13]:<10}{tag:<19}{m['n']:>5}{m['raw']:>6}{m['final']:>6}"
                  f"{m['quad']:>6}{m['pre']:>10.1e}{m['clamp']:>7.2f}{m['req_amp']:>8.3f}"
                  f"{m['eff_amp']:>9.3f}  {'·'.join(bad)}{flag}")
    print("-" * 92)
    print(f"nghiệm thu: final=0 · quad=0 · không blocked · giữ ≥"
          f"{GATE['min_effect_ratio']*100:.0f}% biên độ · preMLS≤{GATE['pre_mls_ipd']:.0e} IPD "
          f"· điểm≤{GATE['budget']}")
    print("raw chỉ là chẩn đoán của trường MLS đầu vào; khi flow chạy, nó là VẬN TỐC chứ không")
    print("phải map endpoint giao cho cv2.remap, nên Jacobian raw âm không phải lỗi đầu ra.")
    print("clamp = hệ số hàng rào tô-pô đã co. 1.00 = không phải co. <0.80 = hiệu ứng yếu thấy được.")
    print("ampIPD = biên độ YÊU CẦU, hiệu lực = biên độ THỰC SỰ giao. Hai số này khác nhau là")
    print("chuyện phải nói ra, không phải chuyện giấu đi.")
    print("=" * 92)
    print("ĐẠT" if ok else "HỎNG")
    return ok


def test_reshape_no_fold():
    """Cổng cho pytest. `run_regression` trả bool; ở đây phải ASSERT, nếu không pytest vẫn xanh."""
    assert run_regression(), "bóp mặt còn nếp gấp / sai số dựng lại — xem bảng in ở trên"


def main() -> int:
    return 0 if run_regression() else 1


if __name__ == "__main__":
    raise SystemExit(main())
