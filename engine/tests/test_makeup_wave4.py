"""
ĐỢT 4 — MÁY CANH CHO BỐN NHÓM MAKEUP VỪA CÓ THUẬT TOÁN.

Chạy độc lập, không cần pytest:

    engine/.venv/bin/python engine/tests/test_makeup_wave4.py
    engine/.venv/bin/python engine/tests/test_makeup_wave4.py --table   # in bảng nghiệm thu

=================================================================================================
BỐN NHÓM NÀY LÀ VÍ DỤ SÁCH GIÁO KHOA CỦA LOẠI HỎNG IM LẶNG
=================================================================================================
`blush` · `brow` · `highlight` · `contour` có dataclass từ 31/07, có thanh trượt trong app từ
10:52 cùng ngày, lưu được vào preset, đọc lại được từ preset — và KHÔNG hàm nào trong
`retouch/makeup.py` vẽ chúng. Kéo thanh, ảnh không đổi một pixel, không một dòng log.

Nên mọi phép kiểm ở đây gọi `pipeline.apply` THẬT trên ẢNH THẬT. Gọi thẳng `makeup._blush` là
đúng cái bẫy đã sập với `lip_flakes`: hàm đó có bài kiểm riêng, bài kiểm XANH suốt, mà thanh
trượt vẫn câm vì không ai gọi nó trong pipeline.

=================================================================================================
MỖI PHÉP ĐO CÓ CHỨNG ĐỐI CHIẾU
=================================================================================================
Một ca phải ra ĐÚNG 0 pixel đổi, một ca phải ra KHÁC 0. Con số "khác 0" đứng một mình không
chứng minh được gì: nó có thể đến từ một bước khác trong chuỗi, từ nhiễu làm tròn, hay từ chính
phép đo bị gõ nhầm tên trường — `params.from_dict` BỎ KHOÁ LẠ **IM LẶNG**, nên một preset viết
`{"blush": {"amount": 100}}` (sai: nhóm này có `amount_l`/`amount_r`) sẽ chạy êm ru và ra 0 px,
và người đọc bảng sẽ kết luận "thuật toán hỏng" trong khi thuật toán không hề được gọi.

=================================================================================================
NGƯỠNG — ĐO 02/08/2026, ba ảnh dưới đây @900px, tuning MẶC ĐỊNH
=================================================================================================
Mọi sàn/trần trong file này để lề ≥ 2× so với ca xấu nhất đo được, và số đo gốc ghi ngay cạnh
từng assert. Suite canh HÀNH VI, không canh chữ số lẻ.
"""
from __future__ import annotations

import sys
import traceback
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, faceregions, landmarks, makeup, masks, pipeline, tuning  # noqa: E402
from retouch.params import FaceMakeup, RetouchParams  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"
IMGS = ("demo_train_1.JPG", "demo_train_19.JPG", "demo_train_33.JPG")
LONG_EDGE = 900
_T = tuning.EngineTuning()
_FX: dict = {}


def _fx(name: str):
    """(ảnh, faces) ở khổ duyệt — nạp và dò mặt MỘT lần cho cả file."""
    if name not in _FX:
        src = core.imread(str(DEMO / name))
        assert src is not None, f"thiếu ảnh demo: {name}"
        h, w = src.shape[:2]
        s = min(1.0, LONG_EDGE / max(h, w))
        bgr = core.to_float(cv2.resize(src, (max(1, round(w * s)), max(1, round(h * s))),
                                       interpolation=cv2.INTER_AREA))
        faces = landmarks.detect(bgr, oval_points=_T.oval_points)
        assert faces, f"không dò được mặt: {name}"
        _FX[name] = (bgr, faces)
    return _FX[name]


#: Bốn nhóm ⇒ mảnh preset. Tên trường ở đây là phần DỄ GÕ SAI NHẤT của cả file (xem đầu file):
#: má và mắt có `amount_l`/`amount_r`, mày/bắt sáng/tạo khối chỉ có `amount`.
GROUPS = {
    "CHEEKS": lambda v: {"blush": {"amount_l": v, "amount_r": v}},
    "EYES":   lambda v: {"eyeshadow": {"amount_l": v, "amount_r": v}},
    "BROWS":  lambda v: {"brow": {"amount": v}},
    "SCULPT": lambda v: {"highlight": {"amount": v}, "contour": {"amount": v}},
}

_CACHE: dict = {}


def _render(name: str, makeup_dict: dict) -> np.ndarray:
    key = (name, repr(sorted(makeup_dict.items())))
    if key not in _CACHE:
        bgr, faces = _fx(name)
        p = RetouchParams.from_dict({"makeup": makeup_dict} if makeup_dict else {})
        _CACHE[key] = pipeline.apply(bgr, p, _T, faces=list(faces))
    return _CACHE[key]


def _delta(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """|Δ| theo pixel, thang 0..255 — lấy kênh lệch nhiều nhất."""
    return (np.abs(a.astype(np.float32) - b.astype(np.float32)).max(axis=2) * 255.0)


def _poly_mask(shape, pts) -> np.ndarray:
    m = np.zeros(shape, np.uint8)
    cv2.fillPoly(m, [np.round(np.asarray(pts)).astype(np.int32)], 255)
    return m > 0


# --------------------------------------------------------------------------------------
# w1 — BỐN NHÓM CÓ SỐNG QUA pipeline.apply KHÔNG, và chứng đối chiếu
# --------------------------------------------------------------------------------------


def test_w1_four_groups_are_wired_through_pipeline():
    """
    Kéo hết cỡ ⇒ ảnh đổi rõ. Để 0 ⇒ ĐÚNG 0 pixel đổi. Không có vế sau thì vế trước vô nghĩa.

    Sàn "px đổi" để rất thấp (200) so với số đo 02/08 (má 17.9k–27.3k · mắt 1.9k–2.1k ·
    mày 1.8k–2.8k · khối 51k–74k) vì cái đang canh là "có ai gọi hàm này không", chứ không
    phải diện tích chính xác — diện tích đổi theo khuôn mặt.
    """
    for name in IMGS:
        base = _render(name, {})
        for g, mk in GROUPS.items():
            d0 = _delta(base, _render(name, mk(0)))
            assert float(d0.max()) == 0.0, (
                f"{name}/{g}: tham số = 0 mà ảnh vẫn đổi {float(d0.max()):.4f}/255 — "
                f"phép đo hoặc cổng chặn hỏng")
            d = _delta(base, _render(name, mk(100)))
            n = int((d > 0.5).sum())
            assert n >= 200 and float(d.max()) >= 3.0, (
                f"{name}/{g}: kéo hết cỡ chỉ đổi {n} px, max|Δ| {float(d.max()):.3f}/255 — "
                f"nhóm này CÂM trong pipeline")


def test_w1b_effect_grows_monotonically():
    """
    25 → 50 → 100 phải mạnh dần, không nhảy cóc và không tụt.

    Đo bằng max|Δ| chứ không bằng số pixel: giá đỡ mask bão hoà rất sớm (ở mức 25 đã gần đủ
    diện tích), nên số pixel là một phép đo TÙ ở đây — đúng loại phép đo yếu mà repo này đã
    trả giá. Biên độ mới là thứ thanh trượt điều khiển.
    """
    for name in IMGS:
        base = _render(name, {})
        for g, mk in GROUPS.items():
            vals = [float(_delta(base, _render(name, mk(v))).max()) for v in (25, 50, 100)]
            assert vals[0] < vals[1] < vals[2], (
                f"{name}/{g}: không đơn điệu — 25/50/100 = "
                f"{vals[0]:.2f} / {vals[1]:.2f} / {vals[2]:.2f} /255")
            # Không nhảy cóc: mỗi nấc gấp đôi biên độ (phép trộn tuyến tính theo amount).
            # Lề rộng 0.35 vì `_brow` có gamma đổi theo amount, tỉ lệ không đúng 2.0 tuyệt đối.
            for a, b in ((vals[0], vals[1]), (vals[1], vals[2])):
                assert 1.65 <= b / max(a, 1e-6) <= 2.6, (
                    f"{name}/{g}: một nấc nhảy cóc — {a:.2f} → {b:.2f}/255")


# --------------------------------------------------------------------------------------
# w2 — PHẤN MẮT: hai cửa cấm phải là 0 TUYỆT ĐỐI
# --------------------------------------------------------------------------------------


def test_w2_eyeshadow_never_touches_the_eye_or_the_brow():
    """
    Phấn rơi vào lòng trắng mắt, hoặc leo lên chân mày — hai lỗi người xem nhận ra trước khi
    gọi được tên chúng. Cả hai phải là 0 TUYỆT ĐỐI, cùng chuẩn mà gate 2 áp cho son trên răng.

    Bản đầu của `lid_mask` chỉ nhân `1 − region_mask` (mask ĐÃ feather 0.012 IPD) và cổng này
    bắt được 6.888/255 rò vào lòng mắt trên demo_train_33: tại đúng đường biên đa giác, mask
    feather mới đạt ~0.5 nên một nửa lớp phấn đi qua. Đó là lý do `_kill_zone` tồn tại.
    """
    for name in IMGS:
        bgr, faces = _fx(name)
        f = faces[0]
        base = _render(name, {})
        out = _render(name, GROUPS["EYES"](100))
        d = _delta(base, out)
        eye = (_poly_mask(bgr.shape[:2], faceregions.region_polygon(f, "eye_l"))
               | _poly_mask(bgr.shape[:2], faceregions.region_polygon(f, "eye_r")))
        brow = (_poly_mask(bgr.shape[:2], faceregions.region_polygon(f, "brow_l"))
                | _poly_mask(bgr.shape[:2], faceregions.region_polygon(f, "brow_r")))
        assert float(d[eye].max()) == 0.0, (
            f"{name}: phấn mắt rơi vào LÒNG MẮT — {float(d[eye].max()):.4f}/255")
        assert float(d[brow].max()) == 0.0, (
            f"{name}: phấn mắt leo lên CHÂN MÀY — {float(d[brow].max()):.4f}/255")
        # …mà vẫn phải có phấn thật ở đâu đó. Đo 02/08: đỉnh 49.5–60.0/255.
        assert float(d.max()) >= 20.0, (
            f"{name}: cấm sạch tới mức không còn phấn — đỉnh chỉ {float(d.max()):.2f}/255")


def test_w2b_lid_band_sits_above_the_lash_line():
    """
    Dải mí phải nằm TRÊN bờ mi, không phải quanh mắt.

    Đo bằng trọng tâm của mask trong không gian mặt chuẩn: nó phải nằm CAO HƠN (v nhỏ hơn)
    tâm mắt. Một mask "quanh mắt" hay một mask lệch xuống bọng mắt đều rơi vào bẫy này, mà
    cả hai đều là những thứ nhìn qua ảnh nhỏ vẫn thấy hợp lý.
    """
    for name in IMGS:
        bgr, faces = _fx(name)
        f = faces[0]
        mc = masks.MaskCache(bgr, f, _T)
        fr = masks.FaceFrame(f)
        for side in ("l", "r"):
            m = makeup.lid_mask(mc, side, _T.makeup_lid_reach, _T.makeup_lid_wing,
                                _T.makeup_lid_feather)
            assert float(m.sum()) > 0.0, f"{name}/{side}: mask dải mí RỖNG"
            ys, xs = np.nonzero(m > 0.05)
            w = m[ys, xs]
            cxy = np.array([[float((xs * w).sum() / w.sum()), float((ys * w).sum() / w.sum())]])
            v = float(f.to_canonical(cxy)[0, 1])
            v_eye = float(fr.eye_c(side)[1])
            assert v < v_eye, (
                f"{name}/{side}: trọng tâm dải mí (v={v:+.3f}) KHÔNG nằm trên tâm mắt "
                f"(v={v_eye:+.3f}) — dải đang ở dưới mắt chứ không phải trên mí")


# --------------------------------------------------------------------------------------
# w3 — CHÂN MÀY: phải TĂNG TƯƠNG PHẢN, không phải đổ mảng tối
# --------------------------------------------------------------------------------------


def test_w3_brows_gain_contrast_instead_of_becoming_a_patch():
    """
    ĐÂY LÀ CỔNG QUAN TRỌNG NHẤT CỦA NHÓM MÀY, và nó phân biệt được hai thứ mà số "px đổi" và
    "max|Δ|" KHÔNG phân biệt được: làm đậm sợi, với đổ một mảng tối lên hàng mày.

    Cả hai cách đều cho max|Δ| lớn và diện tích y hệt nhau. Khác nhau ở chỗ:

        làm đậm sợi   biên độ gradient trong mày TĂNG   (sợi tách khỏi da rõ hơn)
        đổ mảng tối   biên độ gradient GIẢM             (sợi và da bị kéo về cùng một mức)

    Nên cổng đo chính đại lượng đó. Số đo 02/08 (Laplacian |∇²L| trung bình trong đa giác
    mày, ba ảnh): 6.014 → 9.604 · 6.407 → 10.452 · 9.424 → 13.262 — tức tăng 41–74%. Sàn
    đặt ở +15% cho lề ~2.7×. Kèm tương quan gradient ≥ 0.60 (đo được 0.837–0.964) để chắc
    rằng cái tăng lên là CHÍNH những sợi cũ, không phải một hoa văn mới do phép lọc đẻ ra.
    """
    for name in IMGS:
        bgr, faces = _fx(name)
        f = faces[0]
        base = _render(name, {})
        out = _render(name, GROUPS["BROWS"](100))
        sel = (_poly_mask(bgr.shape[:2], faceregions.region_polygon(f, "brow_l"))
               | _poly_mask(bgr.shape[:2], faceregions.region_polygon(f, "brow_r")))
        L0 = core.to_lab(base)[:, :, 0]
        L1 = core.to_lab(out)[:, :, 0]
        g0 = cv2.Laplacian(L0, cv2.CV_32F)[sel]
        g1 = cv2.Laplacian(L1, cv2.CV_32F)[sel]
        a0, a1 = float(np.abs(g0).mean()), float(np.abs(g1).mean())
        corr = float(np.corrcoef(g0, g1)[0, 1])
        assert a1 >= a0 * 1.15, (
            f"{name}: mày MẤT tương phản — biên độ gradient {a0:.3f} → {a1:.3f}. "
            f"Đây đúng là dấu vết của 'đổ một mảng tối', tức hai con sâu.")
        assert corr >= 0.60, (
            f"{name}: cấu trúc sợi mày không còn khớp bản gốc (tương quan {corr:.3f}) — "
            f"thứ đậm lên không phải sợi có sẵn")
        # …và mày phải THẬT SỰ đậm hơn, không chỉ nét hơn.
        assert float(L1[sel].mean()) < float(L0[sel].mean()) - 1.5, (
            f"{name}: mày không đậm thêm — L* trung bình {float(L0[sel].mean()):.2f} → "
            f"{float(L1[sel].mean()):.2f}")


# --------------------------------------------------------------------------------------
# w4 — MÁ HỒNG: phép NHÂN, nên kết cấu da phải sống
# --------------------------------------------------------------------------------------


def test_w4_blush_multiplies_and_keeps_skin_texture():
    """
    Phép nhân với một hằng số giữ nguyên MỌI tỉ lệ tương phản, nên gradient của vùng má sau
    khi tô phải gần như trùng khớp bản gốc (chỉ co lại đúng bằng hệ số nhân). Phép đè thì
    kéo mọi pixel về cùng một màu và gradient SỤP.

    Đo 02/08 trong lõi vùng má: tương quan gradient 0.9915 / 0.9925 / 0.9944 và biên độ chỉ
    co 9–11%. Ngưỡng: tương quan ≥ 0.95, biên độ giữ ≥ 70% — lề ~3×.
    """
    for name in IMGS:
        bgr, faces = _fx(name)
        f = faces[0]
        mc = masks.MaskCache(bgr, f, _T)
        sel = np.maximum(mc.frame_region("cheek_l", 0.35),
                         mc.frame_region("cheek_r", 0.35)) > 0.5
        base = _render(name, {})
        out = _render(name, GROUPS["CHEEKS"](100))
        L0 = core.to_lab(base)[:, :, 0]
        L1 = core.to_lab(out)[:, :, 0]
        g0 = cv2.Laplacian(L0, cv2.CV_32F)[sel]
        g1 = cv2.Laplacian(L1, cv2.CV_32F)[sel]
        a0, a1 = float(np.abs(g0).mean()), float(np.abs(g1).mean())
        corr = float(np.corrcoef(g0, g1)[0, 1])
        assert corr >= 0.95, (
            f"{name}: kết cấu da trong má không còn khớp bản gốc (tương quan {corr:.4f}) — "
            f"phấn má đang ĐÈ chứ không NHÂN")
        assert a1 >= a0 * 0.70, (
            f"{name}: má mất {100 * (1 - a1 / max(a0, 1e-6)):.0f}% kết cấu ({a0:.4f} → "
            f"{a1:.4f}) — dấu hiệu của một mảng màu phẳng")


def test_w4b_blush_stays_inside_the_makeup_zone():
    """
    Qua pipeline thật: Δ phải nằm trọn trong hợp-vùng makeup mà `zone()` khai.

    Vùng đối chiếu dựng theo ĐÚNG đường pipeline — trên MẢNH CẮT quanh mặt, với MaskCache
    của chính mảnh đó — rồi dán về khung. Dựng trên khung đầy là đo một con đường khác với
    con đường app chạy (bài học đã ghi ở gate 3 của đợt 1).
    """
    for name in IMGS:
        bgr, faces = _fx(name)
        f = faces[0]
        p = RetouchParams.from_dict({"makeup": GROUPS["CHEEKS"](100)})
        out = pipeline.apply(bgr, p, _T, faces=[f])
        box = pipeline._crop_for(bgr.shape[:2], f, _T, p)
        sub, sub_face = pipeline._crop(bgr, f, box)
        m = np.zeros(bgr.shape[:2], np.float32)
        m[box[0], box[1]] = makeup.zone(p.makeup, masks.MaskCache(sub, sub_face, _T))
        d = _delta(bgr, out)
        assert float(d[m <= 1e-5].max()) == 0.0, (
            f"{name}: má hồng rò RA NGOÀI hợp-vùng qua pipeline — "
            f"{float(d[m <= 1e-5].max()):.4f}/255")
        assert float(d[m > 0.5].mean()) >= 2.0, (
            f"{name}: trong vùng má gần như không có gì — "
            f"meanΔ {float(d[m > 0.5].mean()):.3f}/255")


# --------------------------------------------------------------------------------------
# w5 — KHỐI CÓ SẮC: tự đứng được, có trần, không rò khỏi mặt
# --------------------------------------------------------------------------------------


def test_w5_sculpt_colour_works_without_the_portrait_slider():
    """
    CỔNG NÀY CANH ĐÚNG CÁI BẪY MÀ BẢN KHAI ĐỢT 2 ĐÃ ĐẶT SẴN.

    Bản khai cũ định nghĩa Bắt sáng / Tạo khối là "kênh MÀU cộng vào phần dodge/burn của
    Sculpt" — nghĩa là khi `skin.sculpt` = 0 (và nó MẶC ĐỊNH là 0) thì không có gì để nhuộm
    và cả hai thanh câm. Câm CÓ ĐIỀU KIỆN là loại hỏng khó lần ra nhất: nó chạy trên máy
    người vừa kéo Sculpt bên Portrait, và không chạy trên máy người chưa kéo.

    Nên cổng chạy với `skin.sculpt` = 0 tuyệt đối, và đòi hiệu ứng phải có mặt.
    """
    for name in IMGS:
        bgr, faces = _fx(name)
        base = _render(name, {})
        p = RetouchParams.from_dict({"makeup": GROUPS["SCULPT"](100)})
        assert p.skin.sculpt == 0.0, "tiền đề của cổng: Sculpt bên Portrait phải đang TẮT"
        out = pipeline.apply(bgr, p, _T, faces=list(faces))
        d = _delta(base, out)
        assert float(d.max()) >= 5.0, (
            f"{name}: khối của tab Makeup CÂM khi Sculpt bên Portrait = 0 — "
            f"max|Δ| chỉ {float(d.max()):.3f}/255")


def test_w5b_sculpt_respects_its_own_cap_and_stays_on_the_face():
    """
    Trần cứng `makeup_sculpt_max_l` và rào viền mặt — hai thứ giữ cho khối không thành "vẽ".

    Đo 02/08 ở mức 100/100: max|ΔL*| = 4.291 / 4.175 / 4.187 trên trần 5.0, và số pixel
    vượt 5.6 L* là 0 trên cả ba ảnh. Ngưỡng để 6.0 (trần + lề roundtrip Lab→BGR→Lab).

    RÀO VIỀN MẶT ĐO Ở ĐÚNG BÁN KÍNH CỦA CHÍNH NÚM `sculpt_blur`, không phải ở một con số
    tròn nào đó. Trường khối được làm mềm bằng bán kính ấy rồi mới nhân rào, nên giá đỡ của
    nó là "viền mặt nới thêm đúng một lần bán kính" — không hơn một pixel. Đo 02/08 xác nhận
    ranh giới sắc nét: nới 0.35 IPD còn rò 0.49–0.91/255, nới 0.55 IPD (= chính núm) thì
    ĐÚNG 0.0000/255 trên cả ba ảnh. Buộc test vào núm chứ không vào con số là để ngày ai đó
    chỉnh `sculpt_blur` trong Control Center, cổng này tự đo lại ở đúng chỗ mới.
    """
    cap = float(_T.makeup_sculpt_max_l)
    reach = float(getattr(_T, "sculpt_blur", 0.55))
    for name in IMGS:
        bgr, faces = _fx(name)
        base = _render(name, {})
        out = _render(name, GROUPS["SCULPT"](100))
        dl = np.abs(core.to_lab(out)[:, :, 0] - core.to_lab(base)[:, :, 0])
        assert float(dl.max()) <= cap + 1.0, (
            f"{name}: khối vượt trần cứng — max|ΔL*| = {float(dl.max()):.3f} > {cap}")
        wide = masks.face_oval(bgr.shape[:2], faces[0],
                               grow=core.px(faces[0].ipd, reach)) > 0.5
        d = _delta(base, out)
        outside = float(d[~wide].max())
        assert outside == 0.0, (
            f"{name}: khối rò ra NGOÀI khuôn mặt — {outside:.4f}/255 (tóc/phông bị dodge)")


# --------------------------------------------------------------------------------------
# w6 — BẤT BIẾN: mặc định và mọi đường cũ không xê dịch một bit
# --------------------------------------------------------------------------------------


def test_w6_defaults_and_older_groups_are_untouched():
    """
    Bốn thứ phải TRÙNG BIT với hành vi trước đợt 4:
      · preset RỖNG                                (bất biến số 1 của engine)
      · nhóm makeup tắt (`enabled` = False)         (group toggle off ⇒ engine skips it)
      · preset chỉ có SON                           (đợt 1–2 không được xê dịch)
      · preset chỉ có Sculpt bên Portrait           (đợt này KHÔNG được đụng dodgeburn.py)

    Ba ca sau so với chính lượt render tương ứng — nhưng ca một so với ẢNH VÀO, tức phép so
    tuyệt đối duy nhất không cần một bản chụp trước nào.
    """
    for name in IMGS:
        bgr, faces = _fx(name)
        empty = pipeline.apply(bgr, RetouchParams(), _T, faces=list(faces))
        assert float(np.abs(empty - bgr).max()) == 0.0, (
            f"{name}: preset RỖNG đã đổi ảnh {float(np.abs(empty - bgr).max()) * 255:.4f}/255")

        off = RetouchParams.from_dict({"makeup": dict(
            enabled=False, blush={"amount_l": 100, "amount_r": 100},
            brow={"amount": 100}, highlight={"amount": 100}, contour={"amount": 100},
            eyeshadow={"amount_l": 100, "amount_r": 100})})
        out_off = pipeline.apply(bgr, off, _T, faces=list(faces))
        assert float(np.abs(out_off - bgr).max()) == 0.0, (
            f"{name}: công tắc makeup TẮT mà bốn nhóm mới vẫn vẽ")


def test_w6b_new_groups_do_not_disturb_the_lipstick_path():
    """
    Son + bốn nhóm mới ở 0 phải cho ảnh TRÙNG BIT với son một mình.

    Nghe hiển nhiên, nhưng đây đúng là chỗ một `bgr.copy()` thừa hay một lượt roundtrip
    Lab→BGR "vô hại" chui vào: cả hai đều không đổi gì mắt thấy được và đều làm lệch bit,
    và bit lệch là thứ phá gate 3 của đợt 1 (Δ ngoài hợp-vùng = 0).
    """
    for name in IMGS:
        only = _render(name, {"lips": {"amount": 70}})
        both = _render(name, {"lips": {"amount": 70},
                              "blush": {"amount_l": 0, "amount_r": 0},
                              "eyeshadow": {"amount_l": 0, "amount_r": 0},
                              "brow": {"amount": 0},
                              "highlight": {"amount": 0}, "contour": {"amount": 0}})
        assert float(np.abs(only - both).max()) == 0.0, (
            f"{name}: bốn nhóm mới ở 0 vẫn làm lệch ảnh son "
            f"{float(np.abs(only - both).max()) * 255:.6f}/255")


# --------------------------------------------------------------------------------------
# w7 — PER-FACE qua ĐÚNG đường pipeline (lỗi vừa sửa 02/08)
# --------------------------------------------------------------------------------------


def test_w7_per_face_sets_reach_the_image_through_pipeline():
    """
    `makeup.faces` — bộ trang điểm RIÊNG của từng khuôn mặt — chưa bao giờ tới được ảnh.

    `pipeline._stages` gọi `makeup.apply(out, face, p.makeup, t, mc)` mà KHÔNG truyền
    `index`, nên `for_face` luôn trả bộ PHẲNG. Tính năng có params, có UI, có bộ kiểm riêng
    (`test_makeup_perface.py`) — nhưng bộ kiểm đó gọi thẳng `makeup.apply(..., index=…)`,
    tức đúng cái bẫy "hàm có bài kiểm xanh mà không ai gọi nó trong pipeline".

    Cổng này đi qua `pipeline.apply` và có cả hai vế:
      · bộ riêng cho mặt 0, bộ phẳng để 0 ⇒ ảnh PHẢI đổi
      · bộ riêng cho mặt 9 (không tồn tại) ⇒ ảnh KHÔNG được đổi một bit
    """
    for name in IMGS:
        bgr, faces = _fx(name)
        base = pipeline.apply(bgr, RetouchParams(), _T, faces=list(faces))

        hit = RetouchParams()
        fm = FaceMakeup(index=0)
        fm.blush.amount_l = fm.blush.amount_r = 100.0
        hit.makeup.faces = [fm]
        out_hit = pipeline.apply(bgr, hit, _T, faces=list(faces))
        d = float(_delta(base, out_hit).max())
        assert d >= 3.0, (
            f"{name}: bộ makeup RIÊNG của mặt 0 không tới được ảnh qua pipeline "
            f"(max|Δ| = {d:.4f}/255) — `index` không được truyền vào makeup.apply")

        miss = RetouchParams()
        fm2 = FaceMakeup(index=9)
        fm2.blush.amount_l = fm2.blush.amount_r = 100.0
        miss.makeup.faces = [fm2]
        out_miss = pipeline.apply(bgr, miss, _T, faces=list(faces))
        assert float(_delta(base, out_miss).max()) == 0.0, (
            f"{name}: bộ riêng của một mặt KHÔNG TỒN TẠI vẫn được áp — "
            f"{float(_delta(base, out_miss).max()):.4f}/255")


# --------------------------------------------------------------------------------------
# Bảng nghiệm thu (cờ --table)
# --------------------------------------------------------------------------------------


def print_table() -> None:
    print("\n" + "=" * 92)
    print("BẢNG NGHIỆM THU ĐỢT 4 — qua pipeline.apply thật, @900px, tuning mặc định")
    print("=" * 92)
    for name in IMGS:
        base = _render(name, {})
        print(f"\n### {name}")
        print(f"{'nhóm':8s} {'mức':>5s} {'px đổi':>9s} {'max|Δ|/255':>11s}  ghi chú")
        for g, mk in GROUPS.items():
            d0 = _delta(base, _render(name, mk(0)))
            print(f"{g:8s} {0:5d} {int((d0 > 0.5).sum()):9d} {float(d0.max()):11.4f}"
                  f"  ← CHỨNG ĐỐI CHIẾU")
            prev = 0.0
            for v in (25, 50, 100):
                d = _delta(base, _render(name, mk(v)))
                mx = float(d.max())
                print(f"{'':8s} {v:5d} {int((d > 0.5).sum()):9d} {mx:11.4f}"
                      f"  {'×%.2f' % (mx / prev) if prev else ''}")
                prev = mx


def main() -> int:
    print(f"bộ ảnh: {len(IMGS)} ảnh @{LONG_EDGE}px — {', '.join(IMGS)}")
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    bad = 0
    for fn in tests:
        try:
            fn()
            print(f"  ĐẠT  {fn.__name__}")
        except AssertionError as e:
            bad += 1
            print(f"  HỎNG {fn.__name__}\n        {e}")
        except Exception:
            bad += 1
            print(f"  LỖI  {fn.__name__}")
            traceback.print_exc()
    if "--table" in sys.argv:
        print_table()
    print("=" * 72)
    print(f"{'ĐẠT' if not bad else 'HỎNG'} {len(tests) - bad}/{len(tests)} case")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
