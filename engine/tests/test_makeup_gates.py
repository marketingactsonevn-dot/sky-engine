"""
Invariant gate of the Makeup tab — LIPS first.

Chạy trực tiếp, không pytest:

    engine/.venv/bin/python engine/tests/test_makeup_gates.py            # 9 ảnh, vòng lặp phiên
    engine/.venv/bin/python engine/tests/test_makeup_gates.py --full     # the WHOLE set

Mỗi gate chống đúng MỘT kiểu hỏng đã thấy khi mổ repo Virtual_Makeup:
    1. makeup mặc định ⇒ max|Δ| = 0.0 TỪNG BIT     (repo cộng +1 vào 74–97% pixel toàn ảnh)
    2. son amount=70 ⇒ Δ trên mask răng = 0        (son dính răng là lỗi người xem thấy ngay)
    3. Δ ngoài hợp-vùng-makeup = 0, và hợp-vùng    (hiệu ứng không được rò ra ngoài mask, và
       KHÔNG vượt trần vành lan theo IPD            vành lan `edge_soft` phải có TRẦN đo được)
    3b. vành lan giãn ĐƠN ĐIỆU theo `edge_soft`    (slider phải thật sự điều khiển bề rộng)
    4. tương quan gradient L* trong môi ≥ ngưỡng   (vân môi phải SỐNG sau son — chống decal)
    5. preview 900px vs render 1600px khớp nhau    (duyệt một đằng nhận một nẻo là lỗi nặng nhất)
    6. mascara qua pipeline thật (nối 31/07)       (0 ⇒ maxΔ=0.0; 60 ⇒ Δ chỉ trong vành mắt,
       Δ lông mày = 0 tuyệt đối, memo matte rẻ      lông mày là rủi ro số một của EyelashNet)

BỘ ẢNH — 9 ảnh "Demo" / "Ảnh Raw demo" đại diện, chọn bằng SỐ ĐO (quét cả bộ 31/07/2026 @900px:
yaw landmark + diện tích lớp TEETH của EasyPortrait, đơn vị IPD²):

    4 ảnh mẫu quen (mọi số đo hạ tầng đã hiệu chỉnh trên chúng):
        BCPP_03062026_L3_8.JPG   yaw  +9.9°, răng 0
        demo_train_1.JPG         yaw  −6.6°, răng 0
        demo_train_19.JPG        yaw +14.9°, răng 0 (ảnh tàn nhang — nền blemish suite)
        demo_train_26.JPG        yaw  +1.8°, răng 0 (ảnh bẫy: blob MÔI faceparse TÁCH RỜI
                                 blob mặt — đã làm lộ bug _keep_near xoá sạch lớp môi)
    3 ảnh RĂNG LỘ rõ nhất bộ:
        demo_train_27.JPG        yaw  +6.8°, răng 0.0957 IPD² (nhiều nhất bộ)
        demo_train_34.JPG        yaw +13.5°, răng 0.0769
        demo_train_15.JPG        yaw +16.0°, răng 0.0328
    2 ảnh NGHIÊNG mạnh, hai phía ngược nhau:
        demo_train_25.JPG        yaw +29.2° (nghiêng nhất bộ), răng 0.0095
        demo_train_11.jpg.jpg    yaw −23.0°, răng 0

THE WHOLE SET OF 54 PHOTOS — flag `--full` (Boss chose wide coverage and accepted the slowness).

Why 9 photos are the DEFAULT and not 54: this suite is in every session's edit-and-run loop, and
54 photos × 2 sizes at gate 5 is ~6× the time + ~6 GB of fixtures in RAM. The nine are not "picked
for speed" but picked BY MEASUREMENT to cover exactly the axes that break gates (visible teeth, yaw
both ways, the faceparse trap photo). The whole set runs whenever the lip mask/blend is TOUCHED.

Quét cả bộ 31/07/2026 @900px (bản này): gate 1/2/3 ĐẠT 54/54 — Δ răng max 0.0 trên đúng 30
ảnh có răng lộ, Δ ngoài-vùng max 0.0, mask môi nhỏ nhất 1437 px.

ĐỢT 2 — VIỀN SON MỀM `edge_soft`: mọi case dưới đây chạy ở ĐÚNG mặc định của app
(`edge_soft` = 35) trừ chỗ ghi rõ, và các case đụng hình học biên chạy thêm ở 100 (trần).
Quét cả bộ 54 ảnh cho đợt 2 (31/07, @900px): ở edge_soft=0 vành lan KHÔNG động một pixel
nào — 0.0/255 và 0.0 px khối lượng, đúng 54/54 ảnh. Ở edge_soft=100, đo trên 9 ảnh chọn
lọc, pixel bị động xa nhất nằm ở 0.811–0.995 lần trần 0.060·IPD (chưa ảnh nào chạm biên);
cả bộ 54 thì gate 3 tự chứng — nó ĐẠT với đúng cái trần ấy.

NGƯỠNG — mọi con số đo 31/07/2026 trên đúng 9 ảnh này (bảng trong phiên builder đợt 1),
lề ≥ 2× so với ca xấu nhất, ghi cạnh từng assert. Suite canh HÀNH VI, không canh chữ số lẻ.
"""

from __future__ import annotations

import sys
import time
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, faceparse, landmarks, makeup, mascara, masks, pipeline, tuning  # noqa: E402
from retouch.keyframe import SKELETON  # noqa: E402
from retouch.params import MakeupParams, RetouchParams  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"

#: (tên file, có răng lộ đủ để gate 2 đo được không — theo bảng quét ở docstring).
#: `None` = "tự dò" — chỉ dùng ở chế độ `--full`, nơi không có bảng quét tay cho 54 ảnh.
CURATED: tuple[tuple[str, bool | None], ...] = (
    ("BCPP_03062026_L3_8.JPG", False),
    ("demo_train_1.JPG", False),
    ("demo_train_19.JPG", False),
    ("demo_train_26.JPG", False),
    ("demo_train_27.JPG", True),
    ("demo_train_34.JPG", True),
    ("demo_train_15.JPG", True),
    ("demo_train_25.JPG", True),
    ("demo_train_11.jpg.jpg", False),
)

FULL = "--full" in sys.argv


def _all_demo() -> tuple[tuple[str, None], ...]:
    """Cả bộ "Demo" / "Ảnh Raw demo" theo thứ tự tên — báo cáo phải lặp lại được từng chữ."""
    return tuple((f.name, None) for f in sorted(DEMO.iterdir())
                 if f.suffix.lower() in (".jpg", ".jpeg", ".png"))


IMGS: tuple[tuple[str, bool | None], ...] = _all_demo() if FULL else CURATED

_T = tuning.EngineTuning()
_FX: dict[tuple[str, int], tuple] = {}
#: Fixture memory ceiling. 0 = unlimited (9 photos: keeping them all is RIGHT, so no test re-detects
#: landmarks + faceparse). With `--full`, 54 photos × 2 sizes exceed the machine's RAM, so a sliding
#: window is kept — the trade-off is that each test re-detects, i.e. exactly the accepted "slower" cost.
_FX_MAX = 6 if FULL else 0


def _fx(name: str, size: int):
    """Ảnh + mặt + MaskCache ở khổ `size`, nạp MỘT lần — model là phần chậm."""
    key = (name, size)
    if key not in _FX:
        if _FX_MAX and len(_FX) >= _FX_MAX:
            del _FX[next(iter(_FX))]
        src = core.imread(str(DEMO / name))
        assert src is not None, f"thiếu ảnh demo: {name}"
        h, w = src.shape[:2]
        sc = min(1.0, size / max(h, w))
        bgr = core.to_float(cv2.resize(
            src, (max(1, round(w * sc)), max(1, round(h * sc))),
            interpolation=cv2.INTER_AREA))
        faces = landmarks.detect(bgr, oval_points=_T.oval_points)
        assert faces, f"không dò được mặt: {name}"
        _FX[key] = (bgr, faces[0], masks.MaskCache(bgr, faces[0], _T))
    return _FX[key]


def _son(amount=70.0, style="full", finish="tint", spread=50.0, gloss=50.0,
         edge_soft=35.0, enabled=True) -> MakeupParams:
    """`edge_soft` mặc định 35 = ĐÚNG mặc định của app: gate phải canh thứ người dùng nhận."""
    p = MakeupParams()
    p.enabled = enabled
    p.lips.amount = amount
    p.lips.style = style
    p.lips.finish = finish
    p.lips.spread = spread
    p.lips.gloss = gloss
    p.lips.edge_soft = edge_soft
    return p


def _outside_core(mc) -> np.ndarray:
    """
    Khoảng cách (px) từ mỗi pixel tới GIÁ ĐỠ mask LÕI — mốc độc lập để đo vành lan.

    Dựng bằng distanceTransform RIÊNG của test, không mượn `makeup.lip_bleed_dist`: gate
    phải là nhân chứng độc lập, mượn đúng cái trường mà module dùng để dựng vành thì phép
    đo chỉ còn là chép lại lời khai. Mốc là giá đỡ (m > 1e-5) chứ không phải lõi (m ≥ 0.5)
    vì giá đỡ chính là "hợp-vùng" của gate 3 bản đợt 1 — biên mới đo từ biên cũ.
    """
    sup = (makeup.lip_mask(mc) > 1e-5).astype(np.uint8)
    return cv2.distanceTransform(1 - sup, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)


def _grad_corr(b0: np.ndarray, b1: np.ndarray, sel: np.ndarray) -> float:
    """Tương quan Pearson của biên độ gradient L* (Sobel) trong vùng `sel`."""
    def gmag(bgr):
        L = core.to_lab(bgr)[:, :, 0]
        gx = cv2.Sobel(L, cv2.CV_32F, 1, 0, ksize=3)
        gy = cv2.Sobel(L, cv2.CV_32F, 0, 1, ksize=3)
        return np.sqrt(gx * gx + gy * gy)

    a, b = gmag(b0)[sel], gmag(b1)[sel]
    if a.std() < 1e-6 or b.std() < 1e-6:
        return 1.0
    return float(np.corrcoef(a, b)[0, 1])


# --------------------------------------------------------------------------------------
# Gate 1 — makeup mặc định ⇒ max|Δ| = 0.0 TỪNG BIT
# --------------------------------------------------------------------------------------


def test_gate1_default_is_bit_perfect_identity():
    for name, _ in IMGS:
        bgr, face, mc = _fx(name, 900)
        # Mặc định: enabled=True + mọi amount=0 — không một roundtrip màu nào được chạy.
        out = makeup.apply(bgr, face, MakeupParams(), _T, mc)
        assert out is bgr, f"{name}: makeup mặc định phải trả ĐÚNG mảng vào, không copy"
        # Toggle nhóm tắt (D.23) thắng mọi slider: amount=70 nhưng enabled=False ⇒ identity.
        out = makeup.apply(bgr, face, _son(amount=70, enabled=False), _T, mc)
        assert out is bgr, f"{name}: enabled=False phải bỏ qua stage dù amount=70"
        # Đổi MÀU ở amount=0 cũng không được đổi gì — màu chỉ có nghĩa khi có cường độ.
        # `edge_soft`=100 nằm trong cùng phép thử vì nó là tham số HÌNH HỌC: một mask nở
        # ra mà cường độ = 0 vẫn phải trả về đúng mảng vào, không copy, không roundtrip.
        p = _son(amount=0.0, style="ombre", finish="gloss", edge_soft=100)
        p.lips.color = [0.1, 0.1, 0.9]
        out = makeup.apply(bgr, face, p, _T, mc)
        assert out is bgr, f"{name}: amount=0 + đổi màu/style/finish/edge_soft vẫn phải identity"


def test_gate1_pipeline_default_makeup_changes_zero_pixels():
    """Đường THẬT của app: cả cây RetouchParams qua pipeline.apply, chỉ nhóm makeup có mặt
    (màu đã đổi, amount=0) — max|Δ|=0.0 tuyệt đối, đúng bất biến preset-rỗng của engine."""
    bgr, face, mc = _fx("BCPP_03062026_L3_8.JPG", 900)
    p = RetouchParams()
    p.makeup.lips.color = [0.1, 0.1, 0.9]
    p.makeup.lips.style = "ombre"
    out = pipeline.apply(bgr, p, _T, quality="fast", faces=[face])
    d = float(np.abs(out - bgr).max())
    assert d == 0.0, f"preset makeup-rỗng đổi ảnh qua pipeline: max|Δ|={d * 255:.4f}/255"


# --------------------------------------------------------------------------------------
# Gate 2 — son amount=70 ⇒ Δ trên mask răng = 0 (cả 4 finish)
# --------------------------------------------------------------------------------------


def test_gate2_teeth_delta_is_zero():
    checked = 0
    for name, has_teeth in IMGS:
        if has_teeth is False:
            continue
        bgr, face, mc = _fx(name, 900)
        par = mc.parse
        assert par is not None, f"{name}: gate răng cần model faceparse"
        teeth = par.alpha(bgr.shape[:2], faceparse.TEETH, guide=bgr, ipd=face.ipd) > 0.5
        if has_teeth is None and teeth.sum() == 0:
            continue    # `--full`: ảnh khép miệng — không có răng thì không có gì để đo
        assert teeth.sum() > 0, f"{name}: bảng quét nói có răng mà mask răng rỗng"
        # Quét CẢ BA mức `edge_soft`, không chỉ mặc định: vành lan mọc từ hạt giống ĐÃ trừ
        # răng nên nó lan NGƯỢC vào lòng miệng nếu lớp khoá không được nhân lại lên đuôi —
        # đúng cái bẫy mà thứ tự "trừ răng SAU khi nở" sinh ra. Mức 100 là ca xấu nhất.
        for finish in ("tint", "matte", "gloss", "velvet"):
            for edge in (0.0, 35.0, 100.0):
                out = makeup.apply(bgr, face, _son(amount=70, finish=finish, edge_soft=edge),
                                   _T, mc)
                d = float(np.abs(out - bgr).max(axis=2)[teeth].max())
                # Đo 31/07 trên 4 ảnh răng lộ × 4 finish × 3 mức edge_soft: đúng 0.000 —
                # lớp khoá răng là 0 TUYỆT ĐỐI nên cả lõi lẫn đuôi lan đều nhân ra 0.
                assert d == 0.0, (f"{name}/{finish}/edge_soft={edge:.0f}: son dính răng, "
                                  f"max|Δ|={d * 255:.4f}/255")
        checked += 1
    assert checked >= 3, f"gate răng phải chạy trên ≥3 ảnh răng lộ, mới chạy {checked}"


# --------------------------------------------------------------------------------------
# Gate 3 — Δ ngoài hợp-vùng-makeup = 0, và hợp-vùng có TRẦN theo IPD
# --------------------------------------------------------------------------------------


def test_gate3_outside_makeup_zone_is_untouched():
    """
    HAI mệnh đề, và đợt 2 phải tách đôi ra chứ không được gộp.

    (a) Δ ngoài `makeup.zone` = 0 tuyệt đối. Mệnh đề này KHÔNG đổi ý nghĩa: module chỉ ghi
        pixel trong giá đỡ mask (`out[sel] = ...`) nên roundtrip Lab→BGR không rò ra ngoài.
        Cái ĐỔI là `zone` giờ gồm cả vành lan `edge_soft` — nếu vẫn so với mask LÕI thì gate
        sẽ tố cáo chính tính năng vừa đặt hàng là "rò ra ngoài".

    (b) VÌ THẾ phải thêm một mệnh đề mới, nếu không (a) tự nới theo mọi bug làm mask phình:
        hợp-vùng KHÔNG được vượt quá giá đỡ mask lõi nở thêm

            R = makeup_lip_bleed × IPD + 1 px = 0.060 × IPD + 1 px

        tức 7.1–12.2 px ở proxy 900px trên 9 ảnh này (IPD 101–187), ≈ 3.8 mm trên mặt thật.
        Đây KHÔNG phải ngưỡng kinh nghiệm mà là ĐỊNH LÝ của cách dựng: đuôi alpha là
        (1 − d/R)^gamma với d đo từ LÕI (m ≥ 0.5), triệt tiêu HẲN ở d = R; mà lõi ⊂ giá đỡ
        nên khoảng cách tới giá đỡ ≤ khoảng cách tới lõi. +1 px là lượng tử hoá lưới của
        distanceTransform. Đo 31/07 ở edge_soft=100 (trần slider): pixel bị động xa nhất
        nằm ở 0.811–0.995 × (0.060·IPD) trên 9 ảnh — chưa ảnh nào chạm biên.

    Chạy hai cấu hình vì chúng ép hai đường khác nhau: ombre+gloss ép đường RENDER (nhiều
    phép nhất), full+edge_soft=100 ép đường HÌNH HỌC (vành rộng nhất). Ombre không dùng để
    đo vành lan được: trường ombre chuẩn hoá về 0 đúng tại viền đa giác môi nên nó tự tắt
    màu ở đúng chỗ vành lan sống — ombre là kiểu son đã tan sẵn ở mép, không có gì để lan.
    """
    bound_ipd = float(_T.makeup_lip_bleed)
    for name, _ in IMGS:
        bgr, face, mc = _fx(name, 900)
        dist = _outside_core(mc)
        bound_px = bound_ipd * float(face.ipd) + 1.0
        far = dist > bound_px
        for p in (_son(amount=100, style="ombre", finish="gloss", spread=100, gloss=100,
                       edge_soft=100),
                  _son(amount=100, style="full", finish="gloss", gloss=100, edge_soft=100)):
            out = makeup.apply(bgr, face, p, _T, mc)
            m = makeup.zone(p, mc)
            dmap = np.abs(out - bgr).max(axis=2)
            # (a) — đo 31/07 trên cả 9 ảnh: đúng 0.0000. Đòi tuyệt đối (spec cho ≤ 1/255;
            # số thật là 0 thì gate giữ 0).
            d = float(dmap[m <= 1e-5].max())
            assert d == 0.0, f"{name}: hiệu ứng rò ngoài vùng makeup, max|Δ|={d * 255:.4f}/255"
            # (b) — cả HỢP-VÙNG lẫn Δ đều phải tắt hẳn ngoài trần. Kiểm cả hai vì chúng
            # hỏng theo hai kiểu khác nhau: mask phình mà không ai vẽ, hay vẽ ngoài mask.
            mz = float(m[far].max())
            dz = float(dmap[far].max())
            assert mz == 0.0, (f"{name}: hợp-vùng vượt trần vành lan {bound_px:.1f}px "
                               f"(mask={mz:.5f})")
            assert dz == 0.0, (f"{name}: son lan quá {bound_px:.1f}px ra ngoài giá đỡ lõi, "
                               f"max|Δ|={dz * 255:.4f}/255")
        # Sanity: mask phải THẬT SỰ có môi — gate ngoài-vùng vô nghĩa trên mask rỗng.
        # Đo 31/07: 1621–5664 px lõi (m>0.5) @900px; sàn 300 là lề >5× ca nhỏ nhất.
        assert int((makeup.lip_mask(mc) > 0.5).sum()) >= 300, f"{name}: mask môi teo bất thường"


def test_gate3b_bleed_band_grows_with_slider():
    """
    `edge_soft` phải THẬT SỰ điều khiển bề rộng vành lan — và chỉ vành lan.

    Ba mệnh đề, đo trong VÀNH = dải nằm hoàn toàn NGOÀI giá đỡ mask lõi (0 < d ≤ 0.060·IPD):

      · edge_soft = 0  ⇒  không một pixel nào trong vành bị động, và mask trùng KHÍT lõi.
        Đây là đường lui: bản đợt 1 tái lập được từng bit bằng đúng một slider.
      · khối lượng mask ngoài lõi tăng NGẶT theo slider, và 100 ≥ 3× của 35.
      · mean|Δ| trong vành tăng NGẶT theo slider, và 100 ≥ 2× của 35.

    NGƯỠNG — lấy từ QUÉT CẢ BỘ 54 ảnh @900px (31/07/2026, amount 70, style full), không
    lấy từ 9 ảnh chọn lọc: sàn tuyệt đối là loại ngưỡng gãy đúng ở ảnh chưa ai nhìn, và
    bản đầu của gate này (sàn 0.02/255 đặt theo 9 ảnh) đã gãy thật ở demo_train_18 khi
    chạy `--full` — 0.0160/255. Phân bố cả bộ:

        e0                          khối lượng 0.0 px và Δ 0.0/255 ĐÚNG 54/54 ảnh
        khối lượng mask ngoài lõi   e35 nhỏ nhất  4.38 px      tỉ lệ e100/e35 nhỏ nhất 4.92×
        mean|Δ| trong vành          e35 nhỏ nhất  0.0152/255   tỉ lệ e100/e35 nhỏ nhất 4.70×

    Sàn 2.0 px (lề 2.19×) và 0.008/255 (lề 1.90×); tỉ lệ đòi 3× (lề 1.64×) và 2× (lề
    2.35×). Hai ca nhỏ nhất là demo_train_30 (4.38 px · 0.0152/255) và demo_train_18
    (4.49 px · 0.0160/255) — mặt nhỏ trong khung, môi mảnh, tương phản môi/da thấp: vành
    lan CÓ tồn tại nhưng cả bề rộng lẫn biên độ màu đều bé. Sàn phải sống được với những
    mặt như vậy; nhiệm vụ của nó chỉ là phân biệt "có lan" với "slider câm". Tỉ lệ nhỏ
    nhất rơi vào demo_train_36 (Δ 4.70×) và demo_train_31 (khối lượng 4.92×).

    Vì sao đo mean trên CẢ vành 0.060·IPD chứ không riêng phần mà e35 phủ (0.021·IPD):
    một mẫu số CHUNG cho cả ba mức là điều kiện để so ba con số với nhau — đổi mẫu số
    theo mức là so hai đại lượng khác nhau rồi gọi đó là tăng.
    """
    for name, _ in IMGS:
        bgr, face, mc = _fx(name, 900)
        core_m = makeup.lip_mask(mc)
        dist = _outside_core(mc)
        ring = (dist > 0) & (dist <= float(_T.makeup_lip_bleed) * float(face.ipd))
        mass, delta = [], []
        for edge in (0.0, 35.0, 100.0):
            m = makeup.lip_mask_soft(mc, edge)
            mass.append(float(np.maximum(m - core_m, 0.0).sum()))
            out = makeup.apply(bgr, face, _son(amount=70, edge_soft=edge), _T, mc)
            delta.append(float(np.abs(out - bgr).max(axis=2)[ring].mean()) * 255.0)
        assert mass[0] == 0.0, f"{name}: edge_soft=0 vẫn nở mask ({mass[0]:.3f} px)"
        assert delta[0] == 0.0, f"{name}: edge_soft=0 vẫn động vào vành ({delta[0]:.5f}/255)"
        assert mass[1] >= 2.0 and mass[2] >= 3.0 * mass[1], (
            f"{name}: vành lan không giãn theo slider — khối lượng {mass}")
        assert delta[1] >= 0.008 and delta[2] >= 2.0 * delta[1], (
            f"{name}: vành lan không đậm lên theo slider — mean|Δ| {delta}")


# --------------------------------------------------------------------------------------
# Gate 4 — vân môi phải sống sau son
# --------------------------------------------------------------------------------------


def _lip_core_eroded(mc) -> np.ndarray:
    """
    Lõi môi ĐÃ CO đúng hai lần feather (`makeup_lip_feather`) — nhân chứng vân môi của gate 4.

    VÌ SAO CO (05/09, port GPUPixel): son nay đổi cả L* (độ sáng bám màu son, `makeup_lum_follow`),
    và MỌI phép đổi L* dưới một mask đều sinh một gradient MỚI ở mép mask — gradient ấy không
    phải «vân môi chết», nó là mép son. Đo trên lõi đầy (gồm mép) ở amount 70 tint ra 0.93–0.97
    chỉ vì mép. Gate đo THỨ NÓ CANH — vân trong lòng môi — chứ không đo mép.

    CO ÍT NHẤT 2 px, không phải «2 × feather»: ở khổ duyệt 900 px feather = 1 px, co 1 px thì
    pixel lõi kề mép vẫn có mép trong CHÂN Sobel 3×3 — chẩn đoán 05/09 trên demo_train_15: cộng
    ΔL HẰNG lên L* ra 0.9986, mà nhân ΔL với mask ra 0.980, tức ~0.02 lệch là của mép lọt vào
    phép đo chứ không phải của vân. Lõi co quá nhỏ (< 200 px) thì lùi về lõi đầy.
    """
    core_ = makeup.lip_mask(mc) > 0.5
    r = max(2 * core.px(mc.face.ipd, float(getattr(_T, "makeup_lip_feather", 0.012))), 2)
    k = 2 * r + 1
    er = cv2.erode(core_.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))) > 0
    return er if int(er.sum()) >= 200 else core_


def _hf_ratio(b0: np.ndarray, b1: np.ndarray, sel: np.ndarray, r: int) -> float:
    """Tỉ lệ biên độ TẦN CAO của L* (L − blur(L, r)) sau/trước trong `sel` — 1.0 = vân nguyên."""
    def hf(x):
        L = core.to_lab(x)[:, :, 0]
        return (L - core.blur(L, r))[sel]
    return float(hf(b1).std() / max(float(hf(b0).std()), 1e-6))


def test_gate4_lip_texture_survives():
    """
    Vân môi phải SỐNG sau son amount=70, cả 3 finish đại diện (velvet nằm giữa tint và matte
    nên không đo riêng). Hai phép, trên lõi ĐÃ CO (xem `_lip_core_eroded`):
        · tương quan gradient L* (Sobel) ≥ 0.98
        · biên độ tần cao L* (bán kính 0.03 IPD) giữ ≥ 90 %

    NGƯỠNG — BIỆN MINH BẰNG SỐ. Bản 31/07 (L* giữ nguyên, lõi ĐẦY, 9 ảnh @900px):
        tint 0.9975–0.9997 · matte 0.9960–0.9985 · gloss 0.9938–0.9979   → ngưỡng 0.98.
    Bản 05/09 (port GPUPixel: L* bám màu son ở tần thấp, `makeup_lum_follow` 0.5), lõi ĐÃ CO
    ≥ 2 px, 9 ảnh @900px, amount 70:
        tint 0.9877–0.9994 · matte 0.9857–0.9975 · gloss 0.9813–0.9988
        tần cao 0.944–1.012 (thấp nhất demo_train_11, cả ba finish 0.944–0.949)
    Ca xấu nhất 0.9813 (gloss, demo_train_15 — môi nhỏ nhất bộ, lõi co còn 987 px) lệch 0.019
    so với 1.0. Ngưỡng 0.98 chỉ còn lề 0.0013 — gate sẽ nhấp nháy theo nhiễu số học, nên hạ về
    0.97 (lề 0.011) và thêm nhân chứng thứ hai, trực tiếp hơn: biên độ TẦN CAO của L* giữ
    ≥ 90 % (ca xấu nhất 0.944, lề 0.044 ≈ 4×). Hai số cùng nói một điều: vân trong lòng môi
    còn nguyên biên độ, chỉ mức sáng trung bình đổi theo màu son. Repo tham khảo (blend cộng
    BGR) và multiply NGUYÊN KHỐI của GPUPixel (tương quan 0.50–0.80, tần cao 75–90 %) đều trượt
    cả hai phép: chính loại gate này mới phân biệt được son với decal, và phân biệt được «port
    có chọn lọc» với «chép nguyên».
    """
    for name, _ in IMGS:
        bgr, face, mc = _fx(name, 900)
        sel = _lip_core_eroded(mc)
        r_hf = core.px(face.ipd, 0.03)
        for finish in ("tint", "matte", "gloss"):
            out = makeup.apply(bgr, face, _son(amount=70, finish=finish), _T, mc)
            c = _grad_corr(bgr, out, sel)
            assert c >= 0.97, f"{name}/{finish}: vân môi chết, corr gradient L* = {c:.4f}"
            hf = _hf_ratio(bgr, out, sel, r_hf)
            assert hf >= 0.90, f"{name}/{finish}: tần cao môi chỉ còn {100 * hf:.1f} %"


# --------------------------------------------------------------------------------------
# Gate 5 — preview khớp export
# --------------------------------------------------------------------------------------


def test_gate5_preview_matches_export_scale():
    """
    Cùng params (son ombre spread 50, amount 70) render ở 900px và 1600px, thu 1600 về
    900, so trong vùng môi (mask > 0.05).

    NGƯỠNG — đo 31/07/2026 trên 9 ảnh: mean|Δ| 1.39–1.97/255, p99 6.3–15.2/255. Nguồn
    lệch là nội suy INTER_AREA + landmark dò lại ở khổ khác — không phải thuật toán son
    (mọi bán kính đã theo IPD). Đòi mean ≤ 4/255 (lề 2.0×) và p99 ≤ 30/255 (lề 2.0×).

    ĐỢT 2 thêm cấu hình full + `edge_soft` = 100 (vành lan rộng nhất) và đo trong vùng ĐÃ
    GỒM vành: vành lan là thứ dễ vỡ bất biến độ phân giải nhất của cả module — nó dựng
    trên một trường distanceTransform tính bằng PIXEL, và chỉ đúng vì trường ấy được chia
    cho IPD ngay khi dựng. Quên phép chia đó thì ở 900px vành 7px còn ở 1600px vẫn 7px,
    tức mỏng đi gần hai lần trên cùng khuôn mặt — đúng loại lỗi mà gate 5 sinh ra để bắt.
    Đo 31/07 ở cấu hình mới: mean 1.19–1.63/255, p99 5.7–12.1/255 — nằm gọn trong dải của
    cấu hình cũ, nên hai cấu hình dùng CHUNG ngưỡng, lề vẫn ≥ 2.0×.
    """
    for name, _ in IMGS:
        b1, f1, mc1 = _fx(name, 900)
        b2, f2, mc2 = _fx(name, 1600)
        for p, wide in ((_son(amount=70, style="ombre", spread=50), False),
                        (_son(amount=70, style="full", edge_soft=100), True)):
            o1 = makeup.apply(b1, f1, p, _T, mc1)
            o2 = makeup.apply(b2, f2, p, _T, mc2)
            o2s = cv2.resize(o2, (b1.shape[1], b1.shape[0]), interpolation=cv2.INTER_AREA)
            zsel = (makeup.lip_mask_soft(mc1, 100) if wide else makeup.lip_mask(mc1)) > 0.05
            dz = np.abs(o2s - o1).max(axis=2)[zsel]
            mean = float(dz.mean()) * 255.0
            p99 = float(np.percentile(dz, 99)) * 255.0
            tag = "full/edge100" if wide else "ombre"
            assert mean <= 4.0, f"{name}/{tag}: preview lệch export, mean|Δ| = {mean:.3f}/255"
            assert p99 <= 30.0, f"{name}/{tag}: preview lệch export, p99|Δ| = {p99:.3f}/255"


# --------------------------------------------------------------------------------------
# Tích hợp — stage nằm ĐÚNG chỗ trong pipeline
# --------------------------------------------------------------------------------------


def test_pipeline_stage_paints_lips_and_nothing_else():
    """
    Qua pipeline.apply thật: son đổi môi rõ rệt, ngoài hợp-vùng giữ nguyên từng bit.

    Mask đối chiếu dựng theo ĐÚNG đường pipeline — trên MẢNH CẮT quanh mặt với MaskCache
    của mảnh đó (faceparse nhìn bố cục mảnh khác bố cục khung đầy, mask lệch vài pixel ở
    rìa) — rồi dán về khung. Cùng bài học đã ghi ở test hồi quy blemish: test phải đo đúng
    con đường app chạy, không phải một đường gần giống.
    """
    bgr, face, _ = _fx("BCPP_03062026_L3_8.JPG", 900)
    p = RetouchParams()
    p.makeup.lips.amount = 70.0
    out = pipeline.apply(bgr, p, _T, quality="fast", faces=[face])
    box = pipeline._crop_for(bgr.shape[:2], face, _T, p)
    sub, sub_face = pipeline._crop(bgr, face, box)
    sub_mc = masks.MaskCache(sub, sub_face, _T)
    m = np.zeros(bgr.shape[:2], np.float32)
    m[box[0], box[1]] = makeup.zone(p.makeup, sub_mc)
    d = np.abs(out - bgr).max(axis=2)
    inside = float(d[m > 0.5].mean()) * 255.0
    outside = float(d[m <= 1e-5].max()) * 255.0
    # Đo 31/07: mean trong môi 19.1/255 @amount 70 — sàn 4.0 là lề 4.8×.
    assert inside >= 4.0, f"stage makeup câm trong pipeline: meanΔ môi = {inside:.2f}/255"
    assert outside == 0.0, f"stage makeup rò ngoài vùng qua pipeline: {outside:.4f}/255"


# --------------------------------------------------------------------------------------
# Gate 6 — MASCARA qua pipeline thật (nối 31/07: stage makeup, sau skintone.tone)
# --------------------------------------------------------------------------------------


def _brow_band(shape, face, k: float = 0.10) -> np.ndarray:
    """
    Dải LÔNG MÀY nở `k`×IPD quanh skeleton mày — CÙNG thước với `test_mascara.py`.

    Cố ý nở RỘNG (0.10×IPD ≈ nửa bề dày một hàng mày): matte chỉ liếm vào RÌA mày cũng phải
    bị bắt, không đợi tới lúc nó tô giữa mày. Lông mày là RỦI RO SỐ MỘT của model EyelashNet
    (nó chuốt cả mày — 27.2% khối alpha khi không chặn), nên gate pipeline phải đo lại đúng
    phép đo đó trên ĐƯỜNG THẬT của app chứ không tin kết quả của suite module.
    """
    m = np.zeros(shape[:2], np.uint8)
    th = max(3, int(round(face.ipd * k)))
    for side in ("brow_left", "brow_right"):
        for ids, _closed in SKELETON[side]:
            cv2.polylines(m, [face.pts[list(ids)].astype(np.int32)], False, 255, th)
    return m > 0


def _eye_ring_dist_ew(shape, face) -> np.ndarray:
    """Khoảng cách tới VÒNG MÍ gần nhất, chuẩn hoá theo eye_w từng bên — đơn vị của GATE."""
    best = np.full(shape[:2], np.inf, np.float32)
    for side in ("l", "r"):
        ring = SKELETON["eye_left" if side == "l" else "eye_right"][0][0]
        _c, ew = mascara.eye_geometry(face, side)
        m = np.zeros(shape[:2], np.uint8)
        cv2.polylines(m, [face.pts[list(ring)].astype(np.int32)], True, 255, 1)
        best = np.minimum(best, cv2.distanceTransform(255 - m, cv2.DIST_L2, 3) / max(ew, 1e-6))
    return best


def test_gate6_mascara_pipeline_zero_then_confined():
    """
    HAI mệnh đề, cả hai qua `pipeline.apply` THẬT (không gọi module trần):

    (a) mascara = 0 (mặc định — kể cả khi ĐỔI MÀU mi) ⇒ max|Δ| = 0.0 từng bit. Màu chỉ có
        nghĩa khi có cường độ; và mi dưới mặc định 0 phải là "không làm gì" thật.

    (b) mi trên 60/60 ⇒ Δ CHỈ trong vành mắt và Δ vùng LÔNG MÀY = 0 tuyệt đối:
          · mọi pixel đổi cách vòng mí ≤ 0.32 eye_w — cổng 0.28 + phần nở dày, ĐÚNG ngưỡng
            `FAR_MAX_EW` mà `test_mascara.py` đã đo (max thực 0.299 ở amount 100; 60 chỉ
            thấp hơn vì phần dày chạy theo slider);
          · Δ trong dải lông mày (nở 0.10×IPD) = 0 — hình học bảo đảm (khe mày→mí nhỏ nhất
            0.370 eye_w > cổng 0.28), nên ngưỡng là 0 tuyệt đối, không phải dung sai.

    Chạy với `caches` truyền vào như Session thật để đo luôn khế ước hiệu năng: lần 1 trả
    tiền model (~1.3–2.2 s/mắt), lần 2 phải đọc memo trong `mc._cache` và cho ẢNH GIỐNG
    TỪNG BIT — memo mà lệch một bit là preview nhấp nháy theo mỗi lần kéo slider.
    """
    bgr, face, _ = _fx("BCPP_03062026_L3_8.JPG", 900)

    # (a) — bốn thanh 0 + đổi màu mi: pipeline phải trả ảnh y hệt từng bit.
    p0 = RetouchParams()
    p0.makeup.mascara.color = [0.1, 0.2, 0.5]
    out0 = pipeline.apply(bgr, p0, _T, quality="fast", faces=[face])
    d0 = float(np.abs(out0 - bgr).max())
    assert d0 == 0.0, f"mascara=0 + đổi màu vẫn đổi ảnh qua pipeline: max|Δ|={d0 * 255:.4f}/255"

    # (b) — cần model thật; máy thiếu model 100 MB thì gate này phải nói thẳng thay vì đỏ mờ.
    assert mascara.available(), \
        "gate mascara cần models/eyelash_matting_768.onnx — tải model rồi chạy lại"
    p = RetouchParams()
    p.makeup.mascara.amount_l = 60.0
    p.makeup.mascara.amount_r = 60.0

    box = pipeline._crop_for(bgr.shape[:2], face, _T, p)
    sub, sub_face = pipeline._crop(bgr, face, box)
    mc = masks.MaskCache(sub, sub_face, _T)
    t0 = time.perf_counter()
    out = pipeline.apply(bgr, p, _T, quality="fast", faces=[face], caches=[mc])
    t_1 = time.perf_counter() - t0
    t0 = time.perf_counter()
    out2 = pipeline.apply(bgr, p, _T, quality="fast", faces=[face], caches=[mc])
    t_2 = time.perf_counter() - t0
    assert np.array_equal(out, out2), "hai lượt pipeline cùng cache cho ảnh KHÁC nhau — memo hỏng"

    d = np.abs(out - bgr).max(axis=2)
    changed = d > 1e-6
    rd = _eye_ring_dist_ew(bgr.shape, face)
    in_rim = float(d[rd <= 0.32].max()) * 255.0
    out_rim = float(d[rd > 0.32].max()) * 255.0
    brow = _brow_band(bgr.shape, face)
    d_brow = float(d[brow].max()) * 255.0
    print(f"        · mascara 60 qua pipeline: max|Δ| trong vành = {in_rim:.2f}/255, "
          f"ngoài vành = {out_rim:.4f}/255, mày = {d_brow:.4f}/255 · "
          f"lần 1 = {t_1:.2f} s, lần 2 = {t_2:.2f} s")
    # Stage không được CÂM — đo 31/07 @900px: max|Δ| trong vành 44.5/255; sàn 8 là lề 5.6×.
    assert changed.any() and in_rim >= 8.0, \
        f"mascara 60 qua pipeline gần như không đổi gì (max|Δ| trong vành = {in_rim:.2f}/255)"
    assert out_rim == 0.0, f"Δ rò ra ngoài vành mắt 0.32 eye_w: max|Δ| = {out_rim:.4f}/255"
    far = float(rd[changed].max()) if changed.any() else 0.0
    assert far <= 0.32, f"pixel đổi xa vòng mí nhất {far:.3f} eye_w — vượt cổng + phần dày"
    assert d_brow == 0.0, f"mascara chạm LÔNG MÀY qua pipeline: max|Δ| = {d_brow:.4f}/255"
    # Memo phải rẻ hơn hẳn lần trả tiền model — đo 31/07: 3.69 s → 0.01 s (~370×); đòi ≥ 3×
    # là lề hai bậc cho máy chậm/nhiễu CI, đủ bắt ca "mỗi lần kéo slider lại chạy model".
    assert t_2 * 3.0 <= t_1, f"lượt 2 không rẻ hơn hẳn lượt 1 ({t_1:.2f} s → {t_2:.2f} s)"


TESTS = [
    ("gate1", "test_gate1_default_is_bit_perfect_identity",
     test_gate1_default_is_bit_perfect_identity),
    ("gate1", "test_gate1_pipeline_default_makeup_changes_zero_pixels",
     test_gate1_pipeline_default_makeup_changes_zero_pixels),
    ("gate2", "test_gate2_teeth_delta_is_zero", test_gate2_teeth_delta_is_zero),
    ("gate3", "test_gate3_outside_makeup_zone_is_untouched",
     test_gate3_outside_makeup_zone_is_untouched),
    ("gate3", "test_gate3b_bleed_band_grows_with_slider",
     test_gate3b_bleed_band_grows_with_slider),
    ("gate4", "test_gate4_lip_texture_survives", test_gate4_lip_texture_survives),
    ("gate5", "test_gate5_preview_matches_export_scale",
     test_gate5_preview_matches_export_scale),
    ("pipeline", "test_pipeline_stage_paints_lips_and_nothing_else",
     test_pipeline_stage_paints_lips_and_nothing_else),
    ("gate6", "test_gate6_mascara_pipeline_zero_then_confined",
     test_gate6_mascara_pipeline_zero_then_confined),
]


def main() -> int:
    ok = True
    print(f"bộ ảnh: {len(IMGS)} ảnh" + (" — CẢ BỘ (--full)" if FULL else " — bộ chọn lọc"))
    for group, name, fn in TESTS:
        try:
            fn()
            print(f"  ĐẠT  [{group}] {name}")
        except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
            ok = False
            print(f"  HỎNG [{group}] {name}: {type(exc).__name__}: {exc}")
    print("=" * 72)
    print(("ĐẠT" if ok else "HỎNG") + f" {len(TESTS)} case")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
