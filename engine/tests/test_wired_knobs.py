"""
ĐỢT 2 — MÁY CANH CHO SÁU NÚM VỪA ĐƯỢC NỐI VÀO `pipeline.apply`.

Chạy độc lập, không cần pytest:

    engine/.venv/bin/python engine/tests/test_wired_knobs.py

=================================================================================================
BỘ KIỂM NÀY CANH ĐÚNG MỘT LOẠI HỎNG, VÀ NÓ LÀ LOẠI HỎNG ĐẮT NHẤT REPO NÀY ĐÃ TRẢ
=================================================================================================
"Thuật toán có · bài kiểm xanh · KHÔNG AI GỌI." Người dùng kéo thanh trượt và ảnh không đổi
một pixel, không một dòng log nào. Sáu núm dưới đây đã sống đúng như vậy trong file preset:

    blemish.lip_flakes · blemish.nostril_cleanup · tone.unify_body · skin.grain_amount
    makeup.hair.amount · reshape.double_chin (nửa việc: có warp, thiếu lượt làm sáng bóng)

Nên mọi phép kiểm ở đây gọi `pipeline.apply` THẬT trên ẢNH THẬT, không gọi hàm thuật toán.
Gọi thẳng hàm thuật toán là đúng cái bẫy đã sập: `makeup.lip_flakes` có bài kiểm riêng, bài
kiểm đó XANH suốt, mà thanh trượt vẫn câm.

=================================================================================================
MỖI PHÉP ĐO PHẢI CÓ CHỨNG ĐỐI CHIẾU
=================================================================================================
Một ca phải ra ĐÚNG 0 pixel đổi, một ca phải ra KHÁC 0. Con số "khác 0" mà không kèm ca "đúng 0"
thì không chứng minh được gì: nó có thể đến từ một bước khác trong chuỗi, từ nhiễu làm tròn, hay
từ chính phép đo bị gõ nhầm tên trường (`params.from_dict` BỎ KHOÁ LẠ **IM LẶNG**).
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import core, landmarks, masks, params, pipeline, skintone, tuning  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DEMO = ROOT / "Demo" / "Ảnh Raw demo"

#: Ba ảnh, ba khuôn mặt khác nhau. Một ảnh là một mẫu — và cả file này sinh ra vì một mẫu đã
#: từng đủ để kết luận sai.
IMGS = ("demo_train_1.JPG", "demo_train_19.JPG", "demo_train_33.JPG")

#: 1000 px chứ không phải khổ gốc 44 MP: mọi tham số ở đây đo theo IPD nên hiệu ứng bất biến
#: theo khổ, còn một lượt `apply` ở khổ gốc là hàng chục giây × 3 ảnh × 6 núm.
LONG_EDGE = 1000

_FX: dict = {}


def _fx(name: str):
    """(ảnh, faces, tuning) — nạp và dò mặt MỘT LẦN cho cả file."""
    if name not in _FX:
        src = core.imread(str(DEMO / name))
        h, w = src.shape[:2]
        s = min(1.0, LONG_EDGE / max(h, w))
        bgr = core.to_float(cv2.resize(src, (max(1, round(w * s)), max(1, round(h * s))),
                                       interpolation=cv2.INTER_AREA))
        t = tuning.EngineTuning()
        faces = landmarks.detect(bgr, oval_points=t.oval_points)
        assert faces, f"fixture không dò được mặt: {name}"
        _FX[name] = (bgr, faces, t)
    return _FX[name]


def _caches(bgr, faces, t, p):
    """Đúng bộ MaskCache mà `apply` sẽ dùng — hộp cắt phụ thuộc MỘT bit của params."""
    out = []
    for f in faces:
        box = pipeline._crop_for(bgr.shape[:2], f, t, p)
        sub, sub_face = pipeline._crop(bgr, f, box)
        out.append(masks.MaskCache(sub, sub_face, t))
    return out


def _run(name: str, setter, value):
    """Chạy `pipeline.apply` với đúng một tham số được đặt. Trả (ảnh nền, ảnh ra)."""
    bgr, faces, t = _fx(name)
    p = params.RetouchParams()
    setter(p, value)
    return pipeline.apply(bgr, p, t, faces=list(faces), caches=_caches(bgr, faces, t, p))


def _base(name: str):
    bgr, faces, t = _fx(name)
    p = params.RetouchParams()
    return pipeline.apply(bgr, p, t, faces=list(faces), caches=_caches(bgr, faces, t, p))


def _delta(a, b):
    """(số pixel đổi, max|Δ| thang 0..255). Ngưỡng 0.5/255 = nửa bước lượng tử 8-bit."""
    d = np.abs(a.astype(np.float64) - b.astype(np.float64)).max(axis=2) * 255.0
    return int((d > 0.5).sum()), float(d.max())


def _knob(label: str, setter, hi, floor_px: int = 200, floor_delta: float = 1.0):
    """
    Một núm: ca 0 phải ra ĐÚNG 0 px, ca `hi` phải đổi thật, trên CẢ BA ảnh.

    `floor_px` / `floor_delta` là SÀN chứ không phải mốc: chúng chỉ đủ để phân biệt "có chạy"
    với "không chạy". Khoá chặt hơn là biến bộ kiểm thành bản chụp của một lần hiệu chỉnh, và
    ngày ai đó chỉnh hằng số hợp lệ thì nó đỏ mà không có lỗi nào.
    """
    for name in IMGS:
        base = _base(name)

        zero_n, zero_d = _delta(base, _run(name, setter, 0))
        assert zero_n == 0, (f"{label} · {name}: CHỨNG ĐỐI CHIẾU HỎNG — tham số 0 đổi "
                             f"{zero_n} px (max|Δ| {zero_d:.2f}/255). Bất biến preset-rỗng vỡ.")

        n, d = _delta(base, _run(name, setter, hi))
        assert n >= floor_px and d >= floor_delta, (
            f"{label} · {name}: kéo tới {hi} chỉ đổi {n} px, max|Δ| {d:.2f}/255 — "
            f"thanh trượt CÂM (sàn {floor_px} px / {floor_delta:.1f}/255)")


# =================================================================================================
# Sáu núm
# =================================================================================================


def test_w1_lip_flakes_is_wired():
    """Khử vân/vảy môi — `makeup.lip_flakes` có từ 01/08, chưa ai gọi cho tới đợt 2."""
    _knob("blemish.lip_flakes", lambda p, v: setattr(p.blemish, "lip_flakes", v), 100,
          floor_px=300)


def test_w2_nostril_cleanup_is_wired():
    """Làm sạch cánh mũi — `nostril.cleanup` viết ở đợt 2, cùng lúc với lời gọi."""
    _knob("blemish.nostril_cleanup", lambda p, v: setattr(p.blemish, "nostril_cleanup", v), 100,
          floor_px=200)


def test_w3_unify_body_is_wired():
    """Đều tông da thân — cần lớp body-skin của segmenter, KHÔNG có mask thì phải im."""
    _knob("tone.unify_body", lambda p, v: setattr(p.tone, "unify_body", v), 100,
          floor_px=2000)


def test_w4_skin_grain_amount_overrides_the_engine():
    """Hạt da chỉnh tay — `0 = TỰ ĐỘNG` phải giữ nguyên nghĩa cũ."""
    _knob("skin.grain_amount", lambda p, v: setattr(p.skin, "grain_amount", v), 100,
          floor_px=2000)


def test_w5_hair_dye_is_wired():
    """Nhuộm tóc — `makeup.apply_hair` có từ 01/08, chạy trên KHUNG ĐẦY ĐỦ, chưa ai gọi."""
    _knob("makeup.hair.amount", lambda p, v: setattr(p.makeup.hair, "amount", v), 100,
          floor_px=5000)


def test_w6_double_chin_now_also_lifts_the_shadow():
    """
    Cằm đôi — vế thứ hai (làm sáng bóng đổ) phải ĐỔI ẢNH, và CHỈ ở chiều dương.

    Đo bằng cách vô hiệu hoá đúng một hàm rồi so hai lượt `apply`: đó là cách duy nhất tách
    được đóng góp của lượt dodge khỏi đóng góp của phép warp, vì cả hai cùng nghe một thanh.
    """
    real = skintone.submental_lift
    try:
        for name in IMGS:
            for value, want in ((30, True), (-30, False), (0, False)):
                skintone.submental_lift = lambda b, *a, **k: b
                only_warp = _run(name, lambda p, v: setattr(p.reshape, "double_chin", v), value)
                skintone.submental_lift = real
                full = _run(name, lambda p, v: setattr(p.reshape, "double_chin", v), value)
                n, d = _delta(only_warp, full)
                if want:
                    assert n >= 500 and d >= 1.0, (
                        f"double_chin={value} · {name}: lượt làm sáng bóng dưới cằm chỉ đổi "
                        f"{n} px, max|Δ| {d:.2f}/255 — vế thứ hai vẫn CÂM")
                else:
                    assert n == 0, (
                        f"double_chin={value} · {name}: CHỨNG ĐỐI CHIẾU HỎNG — lượt dodge đổi "
                        f"{n} px (max|Δ| {d:.2f}/255) ở chỗ đáng ra nó không được chạy")
    finally:
        skintone.submental_lift = real


# =================================================================================================
# Bất biến RIÊNG của hai thuật toán mới
# =================================================================================================


def test_w7_nostril_cleanup_never_lightens_the_hole_itself():
    """
    LỖ MŨI PHẢI ĐEN NGUYÊN. Cả `nostril.py` tồn tại để chặn mọi phép sáng lên chạm vào đó —
    độ sâu của cái mũi trong ảnh 2D CHỈ do hai lỗ đó và bóng cánh mũi tạo ra.

    Bản đầu của `nostril.band` LÀM MỀM vành rồi mới trả về, và phép làm mềm bôi ngược vào
    trong: đo được Δ trong lõi lỗ 1.84 · 2.84 · 3.23 · 3.97 /255 trên bốn ảnh. Nhỏ, nhưng đó
    đúng là thứ phải bằng 0. Phép kiểm này canh dòng `× (1 − lỗ)` đã sửa nó.
    """
    from retouch import nostril

    for name in IMGS:
        bgr, faces, t = _fx(name)
        f = faces[0]
        box = pipeline._crop_for(bgr.shape[:2], f, t, params.RetouchParams())
        sub, sub_face = pipeline._crop(bgr, f, box)
        mc = masks.MaskCache(sub, sub_face, t)
        hole = nostril.cached(sub, sub_face, mc).mask
        core_px = hole > 0.9
        if int(core_px.sum()) < 20:
            continue                     # ảnh này không dò được lỗ mũi — không có gì để canh
        out = nostril.cleanup(sub, sub_face, 100.0, t, mc)
        d = np.abs(out - sub).max(axis=2) * 255.0
        inside = float(d[core_px].max())
        assert inside <= 0.5, (f"{name}: kéo Nostril Cleanup 100 làm sáng LÕI lỗ mũi "
                               f"{inside:.3f}/255 — mũi mất chiều sâu")
        assert float(d.max()) > 1.0, f"{name}: phép đo không nhạy — cả mảnh cắt cũng ra 0"


def test_w8_unify_body_leaves_the_face_alone():
    """
    Đều tông DA THÂN không được đụng vào DA MẶT: hai vùng có hai thanh riêng, và một thanh
    lấn sang vùng của thanh kia là người dùng mất quyền kiểm soát mà không biết vì sao.

    `masks.body_skin` trừ vòng oval mặt (nới 0.05 IPD) nên bất biến này là HỆ QUẢ của mask,
    không phải một phép kẹp thêm — phép kiểm canh đúng chỗ đó.
    """
    for name in IMGS:
        bgr, faces, t = _fx(name)
        base = _base(name)
        out = _run(name, lambda p, v: setattr(p.tone, "unify_body", v), 100)
        d = np.abs(out - base).max(axis=2) * 255.0

        # Lõi khuôn mặt: vòng oval CO VÀO, để phép kiểm không đổ lỗi cho vành mềm hợp lệ ở
        # ranh giới cằm/cổ — chính chỗ hai mask gặp nhau và cùng tắt dần.
        f = faces[0]
        oval = masks.face_oval(bgr.shape[:2], f)
        k = core.px(float(f.ipd), 0.18, minimum=3)
        inner = cv2.erode(oval, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))) > 0.5
        assert inner.sum() > 500, f"{name}: fixture hỏng — không dựng được lõi mặt"
        assert float(d[inner].max()) <= 0.5, (
            f"{name}: Unify Body đổi {float(d[inner].max()):.2f}/255 trong LÕI khuôn mặt")
        assert float(d.max()) > 1.0, f"{name}: phép đo không nhạy — cả khung cũng ra 0"


# =================================================================================================
# BRILLIANCE — thanh mới, và nó có ĐÚNG hình dạng của loại hỏng mà file này sinh ra để canh
# =================================================================================================


def test_w9_brilliance_is_wired():
    """
    Kéo RIÊNG `color.brilliance` phải đổi ảnh qua `pipeline.apply` THẬT.

    Bẫy ① của đợt này: `pipeline.py` chỉ gọi `color.apply` khi `color.touched()` True. Quên
    thêm `p.brilliance` vào hàm canh cổng đó thì thanh này CÂM HOÀN TOÀN khi nó là thanh màu duy
    nhất được kéo — mà vẫn chạy bình thường ngay khi người dùng chạm thêm một thanh màu bất kỳ.
    Đó là loại hỏng gần như không thể tái hiện theo yêu cầu, nên nó phải có lưới canh.

    `floor_px` để cao (20000): Brilliance là bước TOÀN ẢNH, nếu nó chạy thì gần như mọi pixel
    đổi. Một con số nhỏ ở đây nghĩa là nó chỉ chạy ở một góc nào đó — cũng là hỏng.
    """
    _knob("color.brilliance", lambda p, v: setattr(p.color, "brilliance", v), 60,
          floor_px=20000, floor_delta=2.0)


def test_w10_brilliance_survives_the_whole_pipeline_both_ways():
    """
    Hai chiều phải cho hai kết quả KHÁC NHAU, và khác cả ảnh nền.

    Một bản cài lấy `abs(amount)` — lỗi gõ nhầm rất dễ xảy ra khi có hai biên độ riêng cho hai
    chiều — vẫn qua được phép kiểm ở trên: nó đổi ảnh, chỉ là đổi sai chiều. Ở đây so thẳng
    +60 với −60.
    """
    for name in IMGS:
        plus = _run(name, lambda p, v: setattr(p.color, "brilliance", v), 60)
        minus = _run(name, lambda p, v: setattr(p.color, "brilliance", v), -60)
        n, d = _delta(plus, minus)
        assert n >= 20000 and d >= 4.0, (
            f"{name}: +60 và −60 chỉ khác nhau {n} px / {d:.2f}/255 — thanh này không phân biệt "
            f"được chiều kéo")
        # Chiều: kéo dương phải làm vùng TỐI của ảnh sáng lên (mặt nạ nâng là chuông ở −2,4 khẩu).
        base = _base(name)
        dark = core.to_float(base).mean(axis=2) < 0.12
        if int(dark.sum()) < 2000:
            continue
        up = float(core.to_float(plus).mean(axis=2)[dark].mean()
                   - core.to_float(base).mean(axis=2)[dark].mean())
        assert up > 0.0, f"{name}: brilliance=+60 làm vùng tối TỐI ĐI ({up:+.4f}) — sai chiều"


# --------------------------------------------------------------------------------------


def main() -> int:
    tests = [(k, v) for k, v in sorted(globals().items())
             if k.startswith("test_") and callable(v)]
    print(f"bộ ảnh: {len(IMGS)} ảnh @{LONG_EDGE}px — {', '.join(IMGS)}")
    bad = 0
    for name, fn in tests:
        tag = name.split("_")[1]
        try:
            fn()
            print(f"  ĐẠT  [{tag}] {name}")
        except AssertionError as exc:
            bad += 1
            print(f"  HỎNG [{tag}] {name}\n        {exc}")
        except Exception as exc:                       # noqa: BLE001
            bad += 1
            print(f"  LỖI  [{tag}] {name}\n        {type(exc).__name__}: {exc}")
    print("=" * 72)
    print(f"ĐẠT {len(tests) - bad}/{len(tests)} case" if bad else f"ĐẠT {len(tests)} case")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
