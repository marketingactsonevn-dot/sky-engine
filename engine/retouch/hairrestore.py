"""
PHỤC HỒI TÓC — làm MƯỢT sợi theo hướng và LẤP da đầu lộ, TRONG mặt nạ tóc. Không model mới.

=================================================================================================
VÌ SAO CÓ FILE NÀY (05/09/2026, feedback R2 mục 3.2)
=================================================================================================
Sổ đăng ký (nhóm 04 `hair_detection`) khai «Phục hồi tóc» là `PENDING` với module «—» từ 31/07:
một dòng giữ chỗ, không có mã. Hai việc người chụp thật sự cần khi nói «phục hồi tóc» đều đo được
trên ảnh và đều KHÔNG cần một model sinh ảnh:

  · MƯỢT — sợi tơ, frizz, vệt gợn NGANG sợi bên trong khối tóc. Nhiễu đó nằm vuông góc với hướng
    sợi; làm mờ DỌC theo hướng sợi (Gaussian dị hướng, xoay theo trường hướng của structure
    tensor) triệt nó mà giữ nguyên chi tiết dọc sợi — không có thứ gì bị «vẽ thêm».
  · DÀY — chỗ da đầu lộ qua tóc mỏng (đỉnh đầu, đường ngôi, thái dương). Pixel ở đó có màu DA
    trong khi nằm trong khối tóc; kéo chúng về màu tóc lân cận (trung bình có trọng số của
    chính mái tóc quanh đó, bán kính theo IPD) là «làm dày» mà không dựng sợi giả.

Cả hai đều là phép lọc CÓ ĐIỀU KIỆN trên pixel có thật, nên chúng đứng đúng bên «không thể sai
danh tính» của ranh giới mà `params.RestoreParams` đã vạch. Không có nhánh model nào ở đây; ngày
cần dựng sợi mới thật (LaMa/diffusion) thì đó là một entry KHÁC, không phải nới cái này.

=================================================================================================
LƯỚI LÀM VIỆC CỐ ĐỊNH THEO IPD — cùng lập luận với `strayhair.WORK_IPD`
=================================================================================================
Mọi bán kính ở đây là TỈ LỆ IPD, và phần tính toán nặng chạy trên một lưới mà IPD = `WORK_IPD`
pixel (chỉ THU về, không bao giờ phóng lên). Ảnh preview 1600 px (IPD ~330) và bản xuất 45 MP
(IPD ~1 700) vì thế chạy CÙNG một phép trên cùng lượng mẫu, rồi phần CHÊNH (delta) được phóng
về khổ thật và cộng vào trong mặt nạ. Đó là bất biến preview = export mà cả repo giữ; cái giá
phải nói ra: ở 45 MP, những sợi mảnh hơn lưới làm việc KHÔNG bị làm mượt — bản xuất giữ nhiều
chi tiết vi mô hơn preview khi soi 100 %. Cùng khoảng cách nhìn thì hai bản trùng nhau (đo ở
`tests/test_hairrestore.py`, bài «hai khổ»).

Vì sao `WORK_IPD = 320` chứ không phải 160 của tóc con: tóc con là bài DÒ (cần thấy sợi 0.012
IPD ≈ 2 px là đủ), còn đây là bài LỌC — nhiễu ngang sợi có chu kỳ 0.01–0.03 IPD, ở 160 px/IPD
nó là 1.6–5 px, tức nằm ngay ranh Nyquist và bộ lọc dị hướng không còn phân biệt được «dọc» với
«ngang». 320 cho 3–10 px: đủ để hướng có nghĩa, và ROI tóc của một chân dung 3:2 chỉ ~1–2 MP.

=================================================================================================
BA ĐIỀU CỐ Ý KHÔNG LÀM
=================================================================================================
  · Không đụng pixel NGOÀI mặt nạ tóc. Delta chỉ cộng nơi alpha tóc > `MASK_FLOOR`, có mép mềm.
    Bộ kiểm khoá điều này bằng số: Δ ngoài mặt nạ = 0 tuyệt đối.
  · Không lấp khi tóc CÙNG MÀU da (tóc vàng nhạt, bạc). Khi khoảng cách Lab tóc↔da dưới
    `FILL_SEP_LAB`, «da đầu lộ» và «sợi tóc sáng» không phân biệt được — thà không lấp còn hơn
    nhuộm cả mái tóc thành màu da. Cổng này là số đo, không phải sở thích: xem `_fill`.
  · Không chạy ở khung NHÁP (pipeline gọi với `draft=True` thì bỏ qua) — cùng khế ước
    «lặng-mới-tính» của `strayhair.background_frame` và bước `restore`.
"""
from __future__ import annotations

from typing import Any

import cv2
import numpy as np

from .core import norm, pbands, pmap

# ── LƯỚI & BÁN KÍNH — tất cả theo IPD ─────────────────────────────────────────────────────────
#: IPD (pixel) của lưới làm việc. Ảnh có IPD lớn hơn được THU về đây; nhỏ hơn thì giữ nguyên.
WORK_IPD = 320.0
#: Cửa sổ Gaussian của structure tensor — thang đo «hướng sợi» (0.02 IPD ≈ 6 px trên lưới).
SIGMA_ORIENT = 0.020
#: Tách tần cao: phần dưới σ này là «nền» tóc (lọn, sóng, bóng), phần trên là sợi + nhiễu ngang
#: sợi. 0.007 IPD ≈ 2.2 px trên lưới — bản đầu 0.010 kéo cả biến thiên lọn vào phần bị vuốt và
#: tóc thành «vẽ» (ffhq/41004 ở mức 100).
SIGMA_DETAIL = 0.007
#: Làm mượt DỌC sợi — chiều dài mà một vệt gợn bị trải ra (0.03 IPD ≈ 10 px trên lưới). Bản
#: đầu 0.045: tóc thành «nhựa» ở mức 100 trên ffhq/41004 (mất cả biến thiên bóng dọc sợi).
SIGMA_ALONG = 0.030
#: Phần nhiễu ngang sợi bị bỏ ở mức 100. Không 1.0: giữ lại 25 % để tóc còn «thở» — cùng lý do
#: `FILL_MAX` không phải 1.0.
SMOOTH_MAX = 0.65
#: Bước lấy mẫu DỌC đường (pixel lưới làm việc) và tầm với (bội số σ) của bộ lọc đường.
#: VÌ SAO LẤY MẪU THEO HƯỚNG TỪNG PIXEL chứ không phải ngân hàng 8 hướng xoay ảnh: đo trên sọc
#: tổng hợp chu kỳ 6 px (đúng cỡ sợi thật trên lưới này), ngân hàng 8 hướng lệch tới 11° so với
#: hướng thật, và σ dọc 14 px lệch 11° là 2,7 px nhoè NGANG sợi — biên độ sợi còn 5 %. Lấy mẫu
#: theo hướng đo được của chính pixel (sai số structure tensor ~1° ⇒ 0,25 px ngang) giữ 95 %.
LINE_SPACING = 1.5
LINE_REACH = 3.0
#: Tăng nhẹ chi tiết DỌC sợi khi thanh «mượt» kéo hết cỡ — để tóc không «bết» sau khi mượt.
GAIN_MAX = 0.25
#: Độ kết dính (coherence) của structure tensor dưới mức này ⇒ vùng KHÔNG có hướng (tóc xoăn
#: rối, bóng đen) ⇒ không mượt ở đó; chuyển tiếp mềm tới `COH_HI`.
COH_LO = 0.20
COH_HI = 0.60

#: Bán kính lấy MÀU TÓC quanh chỗ da đầu lộ (0.12 IPD — cỡ bề rộng một lọn).
FILL_RADIUS = 0.12
#: Phần lấp tối đa ở fullness = 100. Không 1.0: giữ 15 % màu gốc để chỗ lấp còn «thở».
FILL_MAX = 0.85
#: ΔE Lab (L nhân ½) giữa màu tóc và màu da để phép lấp MỞ HẾT; dưới nửa số này thì tắt hẳn.
#: ĐO 05/09: bản đầu 14 cho tóc vàng ffhq/41004 lọt qua (sep ≈ 20) và nhuộm CẢ MÁI thành màu
#: trung bình — vì với tóc sáng, «gần da hơn gần tóc» đúng với nửa số sợi. 28 tắt hẳn ca đó;
#: tóc nâu/đen của bộ demo đo sep 45–70, không bị chạm.
FILL_SEP_LAB = 28.0
#: Van diện tích: da đầu lộ thật chỉ là một phần nhỏ của mái (đường ngôi, thái dương). Vùng
#: «gap» vượt tỉ lệ này của mái là phân loại sai ⇒ hạ dần về 0 — không nhuộm cả mái theo một
#: lỗi phân loại.
FILL_AREA_MAX = 0.20
#: Alpha tóc tối thiểu của một pixel «lõi tóc» dùng để đo màu tóc tham chiếu.
CORE_ALPHA = 0.70
#: Phép lấp chỉ chạy ở phần LÕI của mặt nạ: trọng số theo khoảng cách tới biên (IPD), mềm từ
#: `FILL_EDGE_LO` tới `FILL_EDGE_HI`. Da đầu lộ thật (đường ngôi, đỉnh đầu) nằm sâu trong mái;
#: dải biên là chân tóc — lấp ở đó là kéo màu tóc ra trán (quầng mờ đo trên demo_train_1).
FILL_EDGE_LO = 0.03
FILL_EDGE_HI = 0.09

#: Mép mềm của mặt nạ khi cộng delta vào ảnh thật (0.025 IPD).
EDGE_FEATHER = 0.025
#: Dưới alpha này coi như ngoài tóc — delta = 0 tuyệt đối.
MASK_FLOOR = 0.02
#: Lề quanh hộp bao mặt nạ (IPD) — để bộ lọc dị hướng không thấy mép ROI.
ROI_PAD = 0.15

_ORIENT_KEY = "hairrestore:orient:v1"
#: Ô memo MỘT chỗ cho phần CHỈ phụ thuộc mặt nạ tóc (hộp ROI, lõi-cách-biên của phép lấp) —
#: xem `_memo_alpha`. Không bao giờ chứa thứ gì tính từ pixel đã qua Color/Tone.
_ALPHA_KEY = "hairrestore:alpha:v1"


# ── Tiện ích nhỏ ───────────────────────────────────────────────────────────────────────────────
def _smoothstep(x: np.ndarray, e0: float, e1: float) -> np.ndarray:
    d = e1 - e0
    if abs(d) < 1e-9:
        return (x >= e0).astype(np.float32)
    s = np.clip((x - e0) / d, 0.0, 1.0)
    return (s * s * (3.0 - 2.0 * s)).astype(np.float32)


def _gauss(img: np.ndarray, sigma: float) -> np.ndarray:
    if sigma <= 0.3:
        return img
    return cv2.GaussianBlur(img, (0, 0), sigmaX=float(sigma), sigmaY=float(sigma),
                            borderType=cv2.BORDER_REFLECT)


def _f32(bgr: np.ndarray) -> np.ndarray:
    if bgr.dtype == np.uint8:
        return bgr.astype(np.float32) / 255.0
    return np.ascontiguousarray(bgr, dtype=np.float32)


def _luma(bgr: np.ndarray) -> np.ndarray:
    return (0.114 * bgr[..., 0] + 0.587 * bgr[..., 1] + 0.299 * bgr[..., 2]).astype(np.float32)


# ── CHIA DẢI (25/09) — cùng phép, cùng thứ tự, chỉ khác nhân nào chạy hàng nào ─────────────────
# Đo trên công thức thật của Boss (44,8 MP, xem 1800 px, ROI tóc 1589×1097 ở lưới 1:1): `restore`
# mất ~390 ms mỗi nấc kéo MỘT thanh màu/son bất kỳ, gần 2/3 là numpy MỘT luồng (dựng bảng toạ
# độ cho 40 lần `remap`, trung vị, chuẩn Lab, smoothstep). Sau khi chia dải + ô memo alpha: ~147 ms
# (trung vị 7 lượt), phần còn lại chủ yếu là GaussianBlur (~39 ms) và remap — việc của OpenCV.
# Mọi chỗ chia dải dưới đây là phép TỪNG PIXEL hoặc gom theo hàng nên ra TRÙNG TỪNG BIT với bản
# một luồng — hàng kiểm ở `tests/test_pmap.py` (mục «hairrestore»); so với bản trước 25/09 trên
# đầu vào thật ở 1600/1800/3000/8192 px: trùng từng bit. Blur/distanceTransform/cvtColor ở ngoài dải.
def _gom(arr: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """`arr[mask]` (mask 2-D trên hai trục đầu) — gom theo dải hàng, CÙNG thứ tự C của bản gốc."""
    off = np.zeros(mask.shape[0] + 1, np.intp)
    np.cumsum(np.count_nonzero(mask, axis=1), out=off[1:])
    out = np.empty((int(off[-1]),) + arr.shape[mask.ndim:], arr.dtype)

    def dai(a: int, b: int) -> None:
        out[off[a]:off[b]] = arr[a:b][mask[a:b]]

    pbands(dai, mask.shape[0])
    return out


def _median0(x: np.ndarray, keep: np.ndarray | None = None) -> np.ndarray:
    """
    `np.median(x[keep], axis=0)` cho `x` (N, C) — mỗi CỘT một luồng. Trùng bit: trung vị là
    thống kê thứ tự (giá trị duy nhất, bất kể thuật toán chọn) và với N chẵn cả hai đường đều
    lấy `mean` của đúng hai phần tử giữa trong dtype của `x`. `overwrite_input` chỉ bỏ một bản
    sao — cột ở đây là mảng tạm của chính hàm này.
    """
    ra: list = [None] * x.shape[1]

    def cot(a: int, b: int) -> None:
        for c in range(a, b):
            v = x[:, c][keep] if keep is not None else np.array(x[:, c])
            ra[c] = np.median(v, overwrite_input=True)

    pbands(cot, x.shape[1], min_rows=1)
    return np.array(ra)


def work_scale(ipd: float) -> float:
    """Hệ số THU về lưới làm việc — không bao giờ > 1 (không phóng ảnh nhỏ lên)."""
    ipd = float(ipd) if np.isfinite(ipd) and ipd > 0 else WORK_IPD
    return float(min(1.0, WORK_IPD / ipd))


def roi_of(alpha: np.ndarray, ipd: float) -> tuple[slice, slice] | None:
    """Hộp bao của `alpha > MASK_FLOOR`, nới `ROI_PAD` IPD. None khi mặt nạ rỗng."""
    ys, xs = np.nonzero(alpha > MASK_FLOOR)
    if ys.size == 0:
        return None
    h, w = alpha.shape[:2]
    pad = int(round(ROI_PAD * float(ipd)))
    y0, y1 = max(0, int(ys.min()) - pad), min(h, int(ys.max()) + 1 + pad)
    x0, x1 = max(0, int(xs.min()) - pad), min(w, int(xs.max()) + 1 + pad)
    if y1 - y0 < 4 or x1 - x0 < 4:
        return None
    return slice(y0, y1), slice(x0, x1)


# ── Trường hướng sợi ───────────────────────────────────────────────────────────────────────────
def orientation(L: np.ndarray, sigma_px: float) -> tuple[np.ndarray, np.ndarray]:
    """
    Trường HƯỚNG SỢI (radian, 0..π, theo toạ độ ảnh y-xuống) và ĐỘ KẾT DÍNH (0..1) của
    structure tensor. Hướng sợi vuông góc với hướng gradient trội.
    """
    gx = cv2.Sobel(L, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(L, cv2.CV_32F, 0, 1, ksize=3)
    jxx = _gauss(gx * gx, sigma_px)
    jyy = _gauss(gy * gy, sigma_px)
    jxy = _gauss(gx * gy, sigma_px)
    # Hướng gradient trội θg = ½·atan2(2Jxy, Jxx − Jyy); hướng sợi = θg + π/2.
    theta = 0.5 * np.arctan2(2.0 * jxy, jxx - jyy) + np.pi / 2.0
    theta = np.mod(theta, np.pi).astype(np.float32)
    tr = jxx + jyy
    coh = np.sqrt((jxx - jyy) ** 2 + 4.0 * jxy * jxy) / (tr + 1e-6)
    # Vùng phẳng (gradient ≈ 0) không có hướng: ép coherence về 0 thay vì để 0/0 nhiễu quyết.
    flat = tr < (1e-4 * float(tr.max(initial=0.0)) + 1e-9)
    coh = np.where(flat, 0.0, coh).astype(np.float32)
    return theta, np.clip(coh, 0.0, 1.0)


def oriented_blur(src: np.ndarray, angle_rad: float, s_along: float, s_across: float) -> np.ndarray:
    """
    Gaussian DỊ HƯỚNG theo MỘT góc cho cả ảnh: xoay để hướng `angle_rad` nằm ngang, làm mờ tách
    biến, xoay ngược. Không nằm trên đường xử lý (xem `along_strand`) — giữ làm THƯỚC ĐO cho bộ
    kiểm: nó là định nghĩa độc lập của «thành phần dọc một hướng đã biết».
    """
    h, w = src.shape[:2]
    d = int(np.ceil(np.hypot(h, w))) + 2
    ang = float(np.degrees(angle_rad))
    m = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), ang, 1.0)
    m[0, 2] += (d - w) / 2.0
    m[1, 2] += (d - h) / 2.0
    rot = cv2.warpAffine(src, m, (d, d), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    rot = cv2.GaussianBlur(rot, (0, 0), sigmaX=float(s_along), sigmaY=float(max(s_across, 0.3)),
                           borderType=cv2.BORDER_REFLECT)
    inv = cv2.invertAffineTransform(m)
    return cv2.warpAffine(rot, inv, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)


def along_strand(img: np.ndarray, theta: np.ndarray, s_along: float,
                 weight: np.ndarray | None = None) -> np.ndarray:
    """
    Làm mờ Gaussian 1-D DỌC THEO HƯỚNG CỦA TỪNG PIXEL (`theta`, radian): lấy mẫu ảnh tại
    p ± k·h·(cosθ, sinθ) bằng `cv2.remap` (song tuyến), trọng số Gaussian theo khoảng cách dọc
    đường. Không có thành phần ngang sợi nào ngoài sai số hướng của chính structure tensor.

    `weight` (0..1, cùng khổ) ⇒ TÍCH CHẬP CHUẨN HOÁ: mẫu nào rơi ngoài mặt nạ (weight ≈ 0) không
    góp vào trung bình. VÌ SAO BẮT BUỘC: đường dọc sợi dài ±3σ ≈ 29 px trên lưới; gần chân tóc
    hay cạnh mảng da đầu lộ, một nửa số mẫu rơi lên DA và trung bình kéo màu da vào tóc — đo trên
    cảnh tổng hợp có mảng da: giảm nhiễu −11 % (có xuyên biên) so với −41 % (không có mảng da);
    trên demo_train_1 đó là quầng mờ ở chân tóc. Hai kênh (ảnh·w, w) đi chung MỘT lần `remap`
    nên chi phí không đổi.

    CHIA DẢI THEO HÀNG RA (25/09): mỗi dải tự dựng đúng các hàng bảng toạ độ của nó (cùng phép
    float32 `x + d·cosθ`, cùng thứ tự tap k) và `remap` từ ảnh nguồn NGUYÊN VẸN — pixel ra chỉ
    phụ thuộc ô bảng của chính nó, nên dải nào đọc pixel ở dải nào cũng được. Bộ đệm dựng tại
    chỗ thay vì cấp mới mỗi tap. Đo trên ROI tóc thật 1589×1097 (6 luồng): 113 → ~40 ms, trùng
    từng bit. `remap` gọi từ 6 luồng cùng lúc KHÔNG sập như `GaussianBlur` chồng nhau (đo 25/09:
    hai blur chồng nhau 36 → 372 ms) — nên chỉ remap được đưa vào dải, blur vẫn ở ngoài.
    """
    h_, w_ = img.shape[:2]
    spacing = float(max(1.0, min(LINE_SPACING, s_along / 4.0)))
    K = int(np.ceil(LINE_REACH * s_along / spacing))
    taps = []
    wsum = 0.0
    for k in range(-K, K + 1):
        d = k * spacing
        wk = float(np.exp(-0.5 * (d / s_along) ** 2))
        taps.append((k, d, wk))
        wsum += wk
    if weight is None:
        src = np.ascontiguousarray(img, dtype=np.float32)
        out = np.empty(src.shape, np.float32)
    else:
        w = np.asarray(weight, np.float32)
        if img.ndim == 2:
            src = np.empty((h_, w_, 2), np.float32)

            def nguon(a: int, b: int) -> None:
                wb = np.clip(w[a:b], 0.0, 1.0)
                src[a:b, :, 0] = img[a:b] * wb
                src[a:b, :, 1] = wb

            pbands(nguon, h_)
        else:
            w = np.clip(w, 0.0, 1.0)
            src = np.ascontiguousarray(np.dstack([img * w, w]).astype(np.float32))
        out = np.empty((h_, w_), np.float32)
    acc = np.zeros(src.shape, np.float32)
    # `np.mgrid[...].astype(float32)` tách theo hàng/cột: cùng số nguyên đổi float32.
    xrow = np.arange(w_).astype(np.float32)[None, :]

    def dai(a: int, b: int) -> None:
        cs = np.cos(theta[a:b]).astype(np.float32)
        sn = np.sin(theta[a:b]).astype(np.float32)
        ycol = np.arange(a, b).astype(np.float32)[:, None]
        mx = np.empty(cs.shape, np.float32)
        my = np.empty(cs.shape, np.float32)
        ac = acc[a:b]
        r = np.empty(ac.shape, np.float32)
        for k, d, wk in taps:
            if k == 0:
                rr = np.multiply(src[a:b], wk, out=r)
            else:
                np.add(xrow, np.multiply(cs, d, out=mx), out=mx)
                np.add(ycol, np.multiply(sn, d, out=my), out=my)
                rr = cv2.remap(src, mx, my, cv2.INTER_LINEAR, dst=r, borderMode=cv2.BORDER_REFLECT)
                np.multiply(rr, wk, out=rr)
            np.add(ac, rr, out=ac)
        if weight is None:
            out[a:b] = ac / wsum
        else:
            den = ac[..., 1]
            o = ac[..., 0] / np.maximum(den, 1e-3)
            # Pixel mà cả đường gần như không có mẫu trong mặt nạ (mép ngoài): trả chính nó.
            out[a:b] = np.where(den > 1e-3, o, img[a:b])

    pbands(dai, h_)
    return out


# ── Hai phép: MƯỢT và LẤP ──────────────────────────────────────────────────────────────────────
def _ban_kinh_gauss(sigma: float) -> int:
    """Bán kính nhân mà `cv2.GaussianBlur(…, (0, 0), σ)` dựng cho ảnh float: ksize = làm tròn(σ·8 + 1) | 1."""
    return (int(round(float(sigma) * 8.0 + 1.0)) | 1) // 2


def _vung_phu_muot(a_w: np.ndarray, memo: dict) -> np.ndarray:
    """
    Pixel mà đầu ra của phép MƯỢT có thể đọc: mặt nạ tóc `a_w > 0` NỞ theo bán kính `lp` (+2 an toàn).
    Vì sao đủ: `dL` nhân `a_w(p)` ⇒ chỉ p trong tóc có giá trị; `hp_dir(p)` là tích chập CHUẨN HOÁ theo `a_w` — mẫu
    song tuyến lấy `hp·a_w`, nên `hp` ở pixel ngoài tóc góp 0 dù nó là gì; `hp(q) = L(q) − lp(q)` với `lp` Gaussian
    bán kính `_ban_kinh_gauss(SIGMA_DETAIL·WORK_IPD)` (9 px) ⇒ `dL` chỉ phụ thuộc `L` trong vùng này. Chỉ phụ thuộc mặt
    nạ ⇒ ô memo alpha. Hình vuông (Chebyshev) ⊇ đĩa tròn.
    """
    got = memo.get("muot_phu")
    if got is None or got.shape != a_w.shape:
        r = _ban_kinh_gauss(SIGMA_DETAIL * WORK_IPD) + 2
        got = cv2.dilate((a_w > 0).astype(np.uint8), np.ones((2 * r + 1, 2 * r + 1), np.uint8)) > 0
        memo["muot_phu"] = got
    return got


def _lech_trong(x: np.ndarray, y: np.ndarray, vung: np.ndarray) -> bool:
    """Có pixel nào TRONG `vung` mà x ≠ y (từng bit; NaN ⇒ lệch) — theo dải, dừng ở dải lệch đầu tiên."""
    lech = [False]

    def so(a: int, b: int) -> None:
        if not lech[0] and bool(np.any((x[a:b] != y[a:b]) & vung[a:b])):
            lech[0] = True

    pbands(so, x.shape[0])
    return lech[0]


def _smooth(bgr_w: np.ndarray, a_w: np.ndarray, theta: np.ndarray, coh: np.ndarray,
            amt: float, memo: dict | None = None) -> np.ndarray:
    """
    Delta luma (lưới làm việc): mượt ngang sợi + tăng nhẹ dọc sợi, gate theo coherence.

    MEMO CHÍNH XÁC (25/09): cùng núm, cùng trường hướng, và `L` không đổi một bit nào TRONG `_vung_phu_muot` ⇒ trả đúng
    `dL` lượt trước (đầu ra không đọc gì ngoài vùng ấy). Kéo son/makeup mặt: môi nằm ngoài vùng ⇒ bỏ `along_strand`
    (~20 ms khung tạm). Có pixel tóc (hay sát tóc) đổi ⇒ tính lại.
    """
    L = pmap(_luma, bgr_w)
    got = memo.get("muot") if memo is not None else None
    if (got is not None and got[0] == amt and got[1] is theta and got[2] is coh and got[3].shape == L.shape
            and not _lech_trong(got[3], L, _vung_phu_muot(a_w, memo))):
        return got[4]
    lp = _gauss(L, SIGMA_DETAIL * WORK_IPD)
    hp = pmap(np.subtract, L, lp)
    hp_dir = along_strand(hp, theta, SIGMA_ALONG * WORK_IPD, weight=a_w)
    k = SMOOTH_MAX * amt
    tang = 1.0 + GAIN_MAX * amt

    def duoi(hd, h, lo, lu, c, a):
        hp_new = hd * tang * k + h * (1.0 - k)
        L_new = lo + hp_new
        gate = _smoothstep(c, COH_LO, COH_HI) * a
        return ((L_new - lu) * gate).astype(np.float32)

    dL = pmap(duoi, hp_dir, hp, lp, L, coh, a_w)
    if memo is not None:
        memo["muot"] = (amt, theta, coh, L, dL)
    return dL


def _lab(bgr_f32: np.ndarray) -> np.ndarray:
    lab = cv2.cvtColor(pmap(lambda x: np.clip(x, 0.0, 1.0), bgr_f32), cv2.COLOR_BGR2Lab)
    # L nhân ½: bóng đổ trên da đầu lộ hạ L nhiều mà không đổi sắc — khoảng cách màu ở đây phải
    # đọc SẮC là chính, độ sáng là phụ.
    def nua(a: int, b: int) -> None:
        lab[a:b, ..., 0] *= 0.5

    pbands(nua, lab.shape[0])
    return lab


def _loi_trong(a_w: np.ndarray, memo: dict | None) -> tuple[np.ndarray, float]:
    """
    (`interior`, `hair_area`) của `_fill` — CHỈ phụ thuộc `a_w`, nên nằm trong ô memo alpha
    (`_memo_alpha`): kéo thanh màu không dựng lại distanceTransform (~3,3 ms, một luồng).
    """
    got = memo.get("loi") if memo is not None else None
    if got is None:
        inside = pmap(lambda x: (x > 0.5).astype(np.uint8), a_w)
        dist = cv2.distanceTransform(inside, cv2.DIST_L2, 5) if inside.any() else np.zeros_like(a_w)
        interior = pmap(lambda x: _smoothstep(x / WORK_IPD, FILL_EDGE_LO, FILL_EDGE_HI), dist)
        got = (interior, max(float(np.count_nonzero(inside)), 1.0))
        if memo is not None:
            memo["loi"] = got
    return got


def _trung_bit(x: np.ndarray, y: np.ndarray) -> bool:
    """Hai mảng trùng TỪNG phần tử (cùng khổ, cùng kiểu) — so theo dải, dừng ở dải lệch đầu tiên. NaN ⇒ lệch."""
    if x.shape != y.shape or x.dtype != y.dtype:
        return False
    lech = [False]

    def so(a: int, b: int) -> None:
        if not lech[0] and not np.array_equal(x[a:b], y[a:b]):
            lech[0] = True

    pbands(so, x.shape[0])
    return not lech[0]


def _lech_max(x: np.ndarray, y: np.ndarray) -> float:
    """max |x − y| theo dải; khác khổ ⇒ vô cùng; NaN ⇒ NaN (mọi phép so ≤ ngưỡng đều sai ⇒ tính lại)."""
    if x.shape != y.shape:
        return float("inf")
    kq: list[float] = []

    def so(a: int, b: int) -> None:
        kq.append(float(np.max(np.abs(x[a:b] - y[a:b]), initial=0.0)))

    pbands(so, x.shape[0])
    return max(kq, default=0.0)


#: Khoá cờ trong `frame_cache` của PHIÊN NHÁP (`Session.draft`) — phiên chỉ sinh khung TẠM của kéo sống (khung tương
#: tác, `render_tuong_tac`), không bao giờ sinh khung chốt hay file xuất. Có cờ ⇒ `_gauss_lap` được dùng lại gần đúng.
KHOA_KHUNG_TAM = "hairrestore:khung_tam"

#: Dung sai dùng lại `num`/`den` ở khung TẠM: max|Δw| và max|Δbw| so với lượt ĐÃ TÍNH gần nhất (không so với lượt dùng
#: lại — sai lệch không cộng dồn quá ngưỡng). Đo 25/09, công thức thật của Boss, khổ tương tác 1105: đổi son làm màu da
#: tham chiếu `skin_ref` (trung vị da mặt, gồm mép môi) nhích ⇒ `gap` ⇒ |Δw| 3,3e-4 mỗi 6 nấc son, 8,4e-3 cho 55 → 100,
#: 2,4e-2 cho 55 → 0 — memo trùng-bit trượt 8/13 nấc dù phép lấp gần như không đổi. DÙNG LẠI KHÔNG NGƯỠNG suốt chuỗi
#: 55 → 100 → 0 → 30 lệch khung tính đủ ≤ 3 mức 8-bit ở ≤ 122 px (PSNR ≥ 86 dB; tầng khung tạm vốn lệch khung nét
#: ~41,8 dB); ngưỡng 1e-2 (≈ ±40 nấc son) nằm dưới mức lệch ấy. Khung NÉT (phiên thường) không bao giờ dùng lại gần đúng.
LAP_TAM_DUNG_SAI = 1e-2

#: Hệ số THU lưới của hai Gaussian phép lấp ở khung TẠM (làn Y, 25/09). σ ≈ 38 px lưới thông thấp tới mức tính ở ¼ lưới
#: (σ/4) rồi nội suy song tuyến về gần như không mất gì: đo trên công thức thật của Boss @992 (kéo phơi sáng neo «trước
#: màu», 25/09), khung cuối lệch 11/655 051 px đúng MỘT mức 8-bit (max 0,46/255); khung tương tác 162 → 95 ms p50 (tương
#: đối, tải 9–11, xen kẽ 8 khung). Khung NÉT / xuất không bao giờ đi đường này (không cờ `tam`) — trùng bit.
LAP_TAM_THU = 4


def _gauss_thu(img: np.ndarray, sigma: float) -> np.ndarray:
    """`_gauss` ở lưới thu `LAP_TAM_THU` rồi nội suy về khổ cũ — chỉ cho khung tạm (xem `LAP_TAM_THU`)."""
    h, w = img.shape[:2]
    nho = cv2.resize(img, (max(8, w // LAP_TAM_THU), max(8, h // LAP_TAM_THU)), interpolation=cv2.INTER_AREA)
    return cv2.resize(_gauss(nho, sigma / LAP_TAM_THU), (w, h), interpolation=cv2.INTER_LINEAR)


def _gauss_lap(w: np.ndarray, bw: np.ndarray, r: float, memo: dict | None,
               tam: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """
    `num`/`den` của phép lấp: hai Gaussian σ = FILL_RADIUS·WORK_IPD (~38 px lưới) — ~94 ms trong khung tạm ~180 ms
    của cú kéo son trên công thức thật của Boss (25/09).

    MEMO CHÍNH XÁC (mọi phiên): `w`/`bw` trùng TỪNG BIT lượt đã tính ⇒ trả đúng đầu ra của lượt ấy (cùng phép, cùng
    đầu vào ⇒ cùng số). Kéo một thanh không chạm tóc lẫn da tham chiếu ⇒ hai mảng y hệt, phép so thay hai Gaussian.

    DÙNG LẠI GẦN ĐÚNG (chỉ `tam` — phiên nháp của khung tương tác): lệch ≤ `LAP_TAM_DUNG_SAI` ⇒ trả đầu ra của lượt đã
    tính; lượt phải tính thì tính ở lưới thu `LAP_TAM_THU`. Khung tạm vốn là xấp xỉ có cờ «đang tinh chỉnh»; buông/dừng
    tay ⇒ khung NÉT tính đủ trên phiên thường.
    Ô nằm trong memo alpha (`_memo_alpha`): mặt nạ đổi ⇒ ô mới.
    """
    got = memo.get("lap") if memo is not None else None
    if got is not None:
        if tam:
            if _lech_max(got[0], w) <= LAP_TAM_DUNG_SAI and _lech_max(got[1], bw) <= LAP_TAM_DUNG_SAI:
                return got[2], got[3]
        elif _trung_bit(got[0], w) and _trung_bit(got[1], bw):
            return got[2], got[3]
    g = _gauss_thu if tam else _gauss
    num = g(bw, r)
    den = g(w, r)[..., None]
    if memo is not None:
        memo["lap"] = (w, bw, num, den)
    return num, den


def _fill(bgr_w: np.ndarray, a_w: np.ndarray, skin_w: np.ndarray | None,
          amt: float, memo: dict | None = None, tam: bool = False) -> tuple[np.ndarray, dict[str, float]]:
    """
    Delta BGR (lưới làm việc) lấp da đầu lộ; kèm số đo để bộ kiểm và overlay đọc.

    `skin_w` là alpha DA MẶT (cùng lưới) để đo màu da tham chiếu; None ⇒ rơi về bộ lọc tông da
    YCrCb bên trong mặt nạ tóc (kém hơn, nhưng không ném).
    `memo`   ô memo alpha của `restore` (xem `_memo_alpha`) — None thì tính lại, cùng kết quả.
    `tam`    khung TẠM (phiên nháp) — cho phép `_gauss_lap` dùng lại gần đúng.
    """
    info = {"fill_sep": 0.0, "fill_guard": 0.0, "gap_area": 0.0}
    lab = _lab(bgr_w)
    core = pmap(lambda x: x >= CORE_ALPHA, a_w)
    if int(np.count_nonzero(core)) < 64:
        return np.zeros_like(bgr_w), info

    if skin_w is not None and float(skin_w.max(initial=0.0)) > 0.5 and int((skin_w > 0.5).sum()) >= 64:
        skin_ref = _median0(_gom(lab, skin_w > 0.5))
    else:
        from . import masks
        # `skin_tone` là cvtColor + inRange TỪNG PIXEL nên chia dải trùng bit; đo 7,2 → 3,3 ms
        # (OpenCV tự chia luồng bên trong mỗi dải nhưng ở khổ này không tranh nhau tới mức chậm đi).
        sel = pmap(lambda x, a: (masks.skin_tone(x) > 0.5) & (a < 0.3), bgr_w, a_w)
        if int(np.count_nonzero(sel)) < 64:
            return np.zeros_like(bgr_w), info
        skin_ref = _median0(_gom(lab, sel))

    # Màu tóc tham chiếu: lõi tóc, LOẠI những pixel gần màu da hơn màu tóc (lặp hai lượt để
    # trung vị không bị chính chỗ da đầu lộ kéo về phía da).
    hair_px = _gom(lab, core)
    hair_ref = _median0(hair_px)
    keep = np.empty(hair_px.shape[0], bool)

    def gan_toc(a: int, b: int) -> None:
        x = hair_px[a:b]
        keep[a:b] = np.linalg.norm(x - hair_ref, axis=1) <= np.linalg.norm(x - skin_ref, axis=1)

    for _ in range(2):
        pbands(gan_toc, hair_px.shape[0])
        if int(np.count_nonzero(keep)) < 32:
            break
        hair_ref = _median0(hair_px, keep)

    sep = float(np.linalg.norm(hair_ref - skin_ref))
    guard = float(_smoothstep(np.float32(sep), FILL_SEP_LAB * 0.5, FILL_SEP_LAB))
    info["fill_sep"] = round(sep, 2)
    info["fill_guard"] = round(guard, 3)
    if guard <= 1e-3:
        return np.zeros_like(bgr_w), info

    interior, hair_area = _loi_trong(a_w, memo)
    gap = np.empty(a_w.shape, np.float32)
    dem: list[int] = []

    def ho(a: int, b: int) -> None:
        lb = lab[a:b]
        d_hair = np.linalg.norm(lb - hair_ref.reshape(1, 1, 3), axis=2)
        d_skin = np.linalg.norm(lb - skin_ref.reshape(1, 1, 3), axis=2)
        # Hai điều kiện TUYỆT ĐỐI theo `sep`, không phải «gần da hơn gần tóc»: pixel phải nằm trong
        # ¼ sep quanh màu da VÀ cách màu tóc hơn ½ sep. Phép so tương đối cũ nhận nửa mái tóc sáng.
        near_skin = _smoothstep(d_skin, 0.55 * sep, 0.25 * sep)
        far_hair = _smoothstep(d_hair, 0.50 * sep, 0.80 * sep)
        g = near_skin * far_hair * a_w[a:b] * guard * interior[a:b]
        gap[a:b] = g
        dem.append(int(np.count_nonzero(g > 0.5)))

    pbands(ho, gap.shape[0])
    frac = float(sum(dem)) / hair_area
    info["gap_area"] = round(frac, 4)
    if frac > FILL_AREA_MAX:
        # Van diện tích: hạ tuyến tính, gấp đôi trần là tắt hẳn.
        gap *= float(np.clip(2.0 - frac / FILL_AREA_MAX, 0.0, 1.0))
    if float(gap.max(initial=0.0)) <= 1e-3:
        return np.zeros_like(bgr_w), info

    # Màu tóc LÂN CẬN: trung bình có trọng số của chính mái tóc quanh đó (trừ chỗ lộ).
    r = FILL_RADIUS * WORK_IPD
    w = np.empty(a_w.shape, np.float32)
    bw = np.empty(bgr_w.shape, np.float32)

    def trong_so(a: int, b: int) -> None:
        w[a:b] = a_w[a:b] * (1.0 - gap[a:b])
        bw[a:b] = bgr_w[a:b] * w[a:b, :, None]

    pbands(trong_so, w.shape[0])
    num, den = _gauss_lap(w, bw, r, memo, tam)
    # Giữ vân: cộng lại phần tần cao của luma gốc (50 %) để miếng lấp không phẳng như dán giấy.
    L = pmap(_luma, bgr_w)
    L_lp = _gauss(L, SIGMA_DETAIL * WORK_IPD)
    delta = np.empty(bgr_w.shape, np.float32)

    def lap(a: int, b: int) -> None:
        col = num[a:b] / np.maximum(den[a:b], 1e-4)
        hp = (L[a:b] - L_lp[a:b])[..., None] * 0.5
        target = np.clip(col + hp, 0.0, 1.0)
        delta[a:b] = (target - bgr_w[a:b]) * (gap[a:b] * FILL_MAX * amt)[..., None]

    pbands(lap, delta.shape[0])
    return delta, info


# ── Cửa công khai ──────────────────────────────────────────────────────────────────────────────
def effective_alpha(a: np.ndarray, skin_masks) -> np.ndarray:
    """
    Mặt nạ tóc HIỆU DỤNG = alpha segmenter TRỪ da mặt. Segmenter 256² bệt biên nên lớp `hair` rò
    sang trán/thái dương một dải; vuốt dọc hướng trên vạt da ấy sinh vệt sóng ở chân tóc (đo
    ffhq/41004). `skin_masks` là alpha da mặt khổ khung (từ vòng lặp mặt); trống ⇒ trả nguyên.
    """
    a = np.asarray(a, np.float32)
    if not skin_masks:
        return a
    sk = np.zeros(a.shape[:2], np.float32)
    for m in skin_masks:
        if m is not None and getattr(m, "shape", None) is not None and m.shape[:2] == sk.shape:
            sk = np.maximum(sk, np.asarray(m, np.float32))
    if float(sk.max(initial=0.0)) <= 0.0:
        return a
    return np.clip(a * (1.0 - np.clip(sk, 0.0, 1.0)), 0.0, 1.0)


def touched(p: Any) -> bool:
    """Nhóm có việc không — cùng khuôn `makeup.touched_hair`."""
    if p is None:
        return False
    return norm(getattr(p, "smooth", 0.0)) > 0.0 or norm(getattr(p, "fullness", 0.0)) > 0.0


def _memo_alpha(cache: dict | None, a: np.ndarray, ipd: float) -> dict:
    """
    Ô memo MỘT CHỖ trong `cache` (`frame_cache` của phiên) cho những thứ CHỈ phụ thuộc mặt nạ
    tóc hiệu dụng `a` và `ipd`: hộp ROI (`roi_of` quét cả khung, ~4,7 ms) và `interior`/
    `hair_area` của `_fill` (distanceTransform một luồng). Kéo thanh màu/son không đổi `a` nên
    mỗi nấc bỏ được phần ấy; thứ gì đọc pixel đã qua Color/Tone thì KHÔNG BAO GIỜ vào đây.

    Khoá là CHÍNH `a`: cùng đối tượng (ca thường — không có mặt nạ da, `effective_alpha` trả
    nguyên mảng memo của `makeup.hair_alpha`) hoặc cùng từng giá trị (có mặt nạ da ⇒ mảng mới
    mỗi khung; so ~0,6 ms ở 1800 px). Lệch ⇒ thay ô — một ô duy nhất nên RAM có trần: ở 1800 px
    là một `interior` float32 khổ ROI tóc (~7 MB) cộng tham chiếu tới `a`. `cache` None ⇒ dict
    rỗng dùng một lần, tức tính lại y như chưa có memo.
    """
    if cache is None:
        return {}
    got = cache.get(_ALPHA_KEY)
    if got is not None and got["ipd"] == ipd and (got["a"] is a or np.array_equal(got["a"], a)):
        return got
    got = {"a": a, "ipd": ipd}
    cache[_ALPHA_KEY] = got
    return got


def restore(bgr: np.ndarray, faces, p: Any, t=None, *, cache: dict | None = None,
            src: np.ndarray | None = None, skin_masks=None,
            alpha: np.ndarray | None = None) -> np.ndarray:
    """
    Phục hồi tóc trên KHUNG ĐẦY ĐỦ. Hai núm 0 / không mặt / không mặt nạ ⇒ trả ĐÚNG mảng vào.

    `bgr`    ảnh được VẼ LÊN (float 0..1 hoặc uint8; trả về cùng dtype).
    `src`    ảnh dựng MẶT NẠ — tấm CHƯA qua Color/Tone (cùng cạm bẫy `makeup.apply_hair` đã ghi:
             mask memo theo ảnh, còn `bgr` đổi theo từng nấc thanh màu). Trống ⇒ dùng `bgr`.
    `cache`  dict memo của MỘT tấm ảnh (`frame_cache`) — mặt nạ tóc và trường hướng sống ở đó.
    `skin_masks`  danh sách alpha DA MẶT khổ khung (từ vòng lặp mặt) để đo màu da tham chiếu.
    `alpha`  mặt nạ tóc có sẵn (bộ kiểm dùng) — bỏ trống thì hỏi `makeup.hair_alpha`.
    """
    if not touched(p) or not faces:
        return bgr
    smooth = norm(getattr(p, "smooth", 0.0))
    fill = norm(getattr(p, "fullness", 0.0))
    ipd = float(faces[0].ipd)
    if not np.isfinite(ipd) or ipd <= 0:
        return bgr

    a = alpha
    if a is None:
        from . import makeup
        a = makeup.hair_alpha(src if src is not None else bgr, ipd, t, cache)
    if a is None or a.shape[:2] != bgr.shape[:2]:
        return bgr
    a = effective_alpha(a, skin_masks)
    if float(a.max(initial=0.0)) <= MASK_FLOOR:
        return bgr

    memo = _memo_alpha(cache, a, ipd)
    if "roi" not in memo:
        memo["roi"] = roi_of(a, ipd)
    roi = memo["roi"]
    if roi is None:
        return bgr
    ys, xs = roi
    is_u8 = bgr.dtype == np.uint8
    img = pmap(_f32, bgr[ys, xs])
    a_roi = np.asarray(a[ys, xs], np.float32)
    h, w = img.shape[:2]
    s = work_scale(ipd)
    ww, hw = max(8, int(round(w * s))), max(8, int(round(h * s)))
    down = (lambda x: cv2.resize(x, (ww, hw), interpolation=cv2.INTER_AREA)) if s < 1.0 else (lambda x: x)
    img_w = down(img)
    a_w = pmap(lambda x: np.clip(x, 0.0, 1.0), down(a_roi))

    delta_w = np.zeros_like(img_w)

    def cong(d: np.ndarray) -> None:
        # `delta_w += d` theo dải — cùng phép cộng float32 từng phần tử.
        pbands(lambda a0, b0: np.add(delta_w[a0:b0], d[a0:b0], out=delta_w[a0:b0]), delta_w.shape[0])

    if smooth > 0.0:
        key = f"{_ORIENT_KEY}:{ys.start},{ys.stop},{xs.start},{xs.stop}:{s:.4f}"
        got = cache.get(key) if cache is not None else None
        if got is None:
            base = _f32((src if src is not None else bgr)[ys, xs])
            got = orientation(_luma(down(base)), SIGMA_ORIENT * WORK_IPD)
            if cache is not None:
                cache[key] = got
        theta, coh = got
        dL = _smooth(img_w, a_w, theta, coh, smooth, memo=memo)
        cong(dL[..., None])
    if fill > 0.0:
        skin_w = None
        if skin_masks:
            sk = np.zeros(bgr.shape[:2], np.float32)
            for m in skin_masks:
                if m is not None and m.shape[:2] == sk.shape:
                    sk = np.maximum(sk, np.asarray(m, np.float32))
            skin_w = down(sk[ys, xs])
        dF, _ = _fill(pmap(lambda x, d: np.clip(x + d, 0.0, 1.0), img_w, delta_w), a_w, skin_w, fill,
                      memo=memo, tam=bool(cache is not None and cache.get(KHOA_KHUNG_TAM)))
        cong(dF)

    if s < 1.0:
        delta = cv2.resize(delta_w, (w, h), interpolation=cv2.INTER_LINEAR)
    else:
        delta = delta_w
    # Cổng mép ở khổ thật: delta phóng lên có thể rò qua ranh mặt nạ vài pixel — chặn bằng chính
    # alpha khổ thật, mép mềm theo IPD.
    # Chỉ phụ thuộc mặt nạ + ROI + IPD ⇒ ô memo alpha (khoá theo `a`), cùng lẽ `roi`/`loi`.
    khoa_gate = ("gate", ys.start, ys.stop, xs.start, xs.stop, ipd)
    gate = memo.get(khoa_gate)
    if gate is None:
        gate = pmap(lambda g, ar: np.where(ar > MASK_FLOOR, _smoothstep(g, MASK_FLOOR, 0.35), 0.0).astype(np.float32),
                    cv2.GaussianBlur(a_roi, (0, 0), max(EDGE_FEATHER * ipd, 0.5)), a_roi)
        memo[khoa_gate] = gate

    # Chép khung + dán ROI trong CÙNG một lượt chia dải (bản cũ: `bgr.copy()` rồi gán ROI — hai
    # lượt một luồng qua 26 MB ở 1800 px). Từng pixel vẫn là đúng phép cũ.
    out = np.empty(bgr.shape, bgr.dtype)
    y0, y1 = ys.start, ys.stop

    def ghep(a0: int, b0: int) -> None:
        out[a0:b0] = bgr[a0:b0]
        r0, r1 = max(a0, y0), min(b0, y1)
        if r1 <= r0:
            return
        i0, i1 = r0 - y0, r1 - y0
        o = np.clip(img[i0:i1] + delta[i0:i1] * gate[i0:i1, :, None], 0.0, 1.0)
        if is_u8:
            out[r0:r1, xs] = np.clip(o * 255.0 + 0.5, 0, 255).astype(np.uint8)
        else:
            out[r0:r1, xs] = o.astype(bgr.dtype, copy=False)

    pbands(ghep, out.shape[0])
    return out


def zone(bgr: np.ndarray, faces, p: Any, t=None, *, cache: dict | None = None,
         src: np.ndarray | None = None) -> np.ndarray | None:
    """Vùng `restore` ĐƯỢC PHÉP ghi lên (alpha > MASK_FLOOR), khổ khung — cho gate «Δ ngoài = 0»."""
    if not touched(p) or not faces:
        return None
    from . import makeup
    a = makeup.hair_alpha(src if src is not None else bgr, float(faces[0].ipd), t, cache)
    if a is None:
        return None
    return (a > MASK_FLOOR).astype(np.float32)


def trang_thai() -> dict[str, Any]:
    """
    Bản khai cho `GET /hair` — ĐO lúc hỏi. Hai model đều nằm TRONG bản cài (`engine/models/`),
    không phải kho chung, nên không có luồng tải; nhưng file có thể bị xoá tay và Hub phải nói ra.
    """
    from . import mascara, segment
    seg_ok = bool(segment.is_available())
    lash_ok = bool(mascara.available())
    thieu = []
    if not seg_ok:
        thieu.append(segment.MODEL.name)
    if not lash_ok:
        thieu.append(mascara.MODEL.name)
    return {
        "sanSang": seg_ok,
        "phanVung": seg_ok, "phanVungFile": segment.MODEL.name,
        "longMi": lash_ok, "longMiFile": mascara.MODEL.name,
        "thieu": thieu,
        "luoiIpd": WORK_IPD,
    }


# ── Overlay ba mặt nạ cho giao diện («Dò tóc & lông mi») ──────────────────────────────────────
#: Màu BGR + alpha tối đa của từng lớp. Cố định phía engine (cùng lý do `region_overlay`: UI chỉ
#: dán PNG, hai bên không thể quy đổi khác nhau).
LAYER_COLOR = {
    "hair": ((11, 158, 245), 130),     # #f59e0b hổ phách — khối tóc
    "lash": ((239, 70, 217), 200),     # #d946ef tím hồng — lông mi
    "stray": ((68, 68, 239), 220),     # #ef4444 đỏ — tóc con / tóc bay
    # MASK-01 (18/09) — «chốt chặn TỰ ĐỘNG»: phần TRONG viền mặt mà các phép dọn da (vá đốm ·
    # nếp nhăn · làm mịn) tự từ chối đụng vào: mắt, mày, môi, lỗ mũi, chân tóc. Lớp thứ tư của
    # CÙNG route vì nó cùng loại việc (soi đúng mask engine dùng) và cùng hình học; lớp mặc định
    # của route KHÔNG gồm nó nên người gọi cũ nhận đúng PNG cũ.
    "guard": ((166, 148, 13), 120),    # #0d94a6 xanh mòng két — cùng họ màu với cọ Bảo vệ
}


def mask_overlay(path, params: dict[str, Any] | None, max_size: int = 1600,
                 layers: tuple[str, ...] = ("hair", "lash", "stray")) -> dict[str, Any]:
    """
    Ba mặt nạ mà nhóm «Dò tóc & lông mi» THẬT SỰ dùng, tô màu sẵn thành một PNG RGBA khổ ảnh
    đã render (crop/xoay xong) — kèm số đo từng lớp. Cùng khuôn `pipeline.region_overlay`.

    Lớp `hair` là ĐÚNG alpha mà `restore()` và `makeup.apply_hair` ghi lên; `lash` là matte
    EyelashNet mà `mascara.apply` dùng; `stray` là head tóc con của analyzer (mảnh mặt) hợp với
    nhánh tóc bay trên khung — cùng hai mask mà `strayhair.remove` nhận. Vẽ thứ khác với thứ
    engine sửa là lớp chẩn đoán nói dối (bài `landmark_overlay` cũ).
    """
    import base64
    import time

    from . import analyzer, giai_ma_sau, geometry, localmask, makeup, mascara, pipeline, strayhair
    from .params import PIPELINE_VERSION_BAN_8, RetouchParams, pipeline_version_of

    t0 = time.perf_counter()
    # Cùng phiên với khung xem thử (HM-RT-33): công thức ≥ 7 của RAW mang khoá phiên có chế độ giải mã.
    s = pipeline.session_for(path, max_size, **giai_ma_sau.kw(giai_ma_sau.che_do_giai_ma(path, params)))
    try:
        p = RetouchParams.from_dict(params) if params else RetouchParams()
        bgr = s.bgr
        h, w = bgr.shape[:2]
        m = geometry.point_matrix((h, w), p.crop, s.anchor)
        ow, oh = geometry.output_size_exact((h, w), p.crop, s.anchor)

        def encode(rgba: np.ndarray) -> str:
            ok, buf = cv2.imencode(".png", rgba, [cv2.IMWRITE_PNG_COMPRESSION, 4])
            if not ok:
                raise RuntimeError("không mã hoá được PNG mặt nạ tóc")
            return base64.b64encode(buf.tobytes()).decode("ascii")

        out: dict[str, Any] = {"w": int(ow), "h": int(oh), "faces": len(s.faces),
                               "coordinate_space": "normalized_0_1_of_rendered_image",
                               "layers": {}}
        planes: dict[str, np.ndarray] = {}
        if not s.faces:
            out["png"] = encode(np.zeros((oh, ow, 4), np.uint8))
            out["ms"] = round((time.perf_counter() - t0) * 1000.0, 1)
            return out
        ipd = float(s.faces[0].ipd)
        out["ipd"] = round(ipd, 1)
        frame_area = float(h * w)

        if "hair" in layers:
            a = makeup.hair_alpha(bgr, ipd, s.t, s._frame_cache)
            if a is None:
                out["layers"]["hair"] = {"ok": False, "reason": "segmenter"}
            else:
                # ĐÚNG mặt nạ mà `restore()` ghi lên: alpha segmenter trừ da mặt (cùng `frame_skin`
                # của pipeline — ở đây dựng lại từ `MaskCache.skin` của từng mặt, đặt vào khung).
                skins = []
                for i in range(len(s.faces)):
                    fs = np.zeros((h, w), np.float32)
                    ys, xs = s.boxes[i]
                    sub = np.asarray(s.caches[i].skin, np.float32)
                    if fs[ys, xs].shape == sub.shape:
                        fs[ys, xs] = sub
                        skins.append(fs)
                a = effective_alpha(a, skins)
                planes["hair"] = np.asarray(a, np.float32)
                out["layers"]["hair"] = {"ok": True,
                                         "area": round(float((a > 0.5).sum()) / frame_area, 4)}

        if "lash" in layers:
            if not mascara.available():
                out["layers"]["lash"] = {"ok": False, "reason": "model",
                                         "file": mascara.MODEL.name}
            else:
                plane = np.zeros((h, w), np.float32)
                n_eyes = 0
                for f in s.faces:
                    for side in ("l", "r"):
                        mt = mascara.lash_matte(bgr, f, side=side, matte_cache=s._frame_cache, t=s.t)
                        if mt is None:
                            continue
                        x0, y0, x1, y1 = mascara.eye_box(f, side)
                        # Hộp mắt có thể thò ra ngoài khung — cắt phần giao.
                        sx0, sy0 = max(0, x0), max(0, y0)
                        sx1, sy1 = min(w, x1), min(h, y1)
                        if sx1 <= sx0 or sy1 <= sy0:
                            continue
                        sub = mt[sy0 - y0:sy1 - y0, sx0 - x0:sx1 - x0]
                        plane[sy0:sy1, sx0:sx1] = np.maximum(plane[sy0:sy1, sx0:sx1], sub)
                        n_eyes += 1
                planes["lash"] = plane
                # Ngưỡng 0,25 chứ không 0,5: matte mi là alpha MỀM từng sợi (ffhq 1024 px: mi 2–3 px,
                # đỉnh alpha hiếm khi qua 0,5) — đếm ở 0,5 ra «0,00 %» cho một hàng mi có thật.
                out["layers"]["lash"] = {"ok": n_eyes > 0, "eyes": n_eyes,
                                         "area": round(float((plane > 0.25).sum()) / frame_area, 5)}

        if "stray" in layers:
            plane = np.zeros((h, w), np.float32)
            n_find = 0
            for i, f in enumerate(s.faces):
                mc = s.caches[i]
                # ĐÚNG head mà công thức này vá (bản ≥ 8: nhánh trán nối khe — `analyzer.analyze(noi_khe=…)`).
                ana = analyzer.analyze(mc.bgr, mc.face, s.t, mc,
                                       noi_khe=pipeline_version_of(p) >= PIPELINE_VERSION_BAN_8)
                ys, xs = s.boxes[i]
                sub = np.asarray(ana.stray_hair, np.float32)
                tgt = plane[ys, xs]
                if sub.shape == tgt.shape:
                    plane[ys, xs] = np.maximum(tgt, sub)
                    n_find += int(cv2.connectedComponents((sub > 0.5).astype(np.uint8))[0] - 1)
                try:
                    fm, findings = strayhair.background_frame(
                        bgr, f, mc,
                        subject_coarse=s._frame_cache.get(pipeline._STRAYHAIR_SUBJECT_KEY),
                        subject_cache_tag=s._frame_cache.get(pipeline._STRAYHAIR_SUBJECT_TAG_KEY))
                except Exception:
                    fm, findings = None, ()
                if fm is not None and fm.shape == plane.shape:
                    plane = np.maximum(plane, np.asarray(fm, np.float32))
                    n_find += len(findings)
            # NÉT CỌ CỦA NGƯỜI DÙNG (HAIR-01, 18/09) — CÙNG hàm, CÙNG thứ tự mà `pipeline.apply`
            # dùng ở hai nhánh của nó (`strayhair.user_edits` + `localmask.apply_edits`). Đây là lý do
            # tồn tại của lớp này: người dùng tô rồi phải NHÌN THẤY mask sẽ được vá. Dựng lại
            # bằng một công thức khác ở đây là đẻ ra đúng cái lỗi «hai vật cùng mang một sự
            # thật» — lớp phủ nói một đằng, bản xuất làm một nẻo.
            # Mask này ở toạ độ ảnh NGUỒN (chưa cắt/xoay), đúng hệ của `local.strokes`; phép
            # chiếu sang khung đã render nằm ở `warpPerspective` bên dưới cho MỌI lớp.
            # `source_canvas`: CÙNG tấm chuẩn cổng mà `Session.render` và bản xuất đọc — lớp đỏ
            # ở khổ xem 2400 phải là vùng bản xuất vá, không phải vùng của một tấm thu hai lần.
            plane = localmask.apply_edits(
                plane, None,
                edits=strayhair.user_edits((h, w), p.local, ipd, bgr, s.faces,
                                           source_canvas=s.gate_canvas),
                protect=localmask.build_protect((h, w), p.local))
            planes["stray"] = plane
            out["layers"]["stray"] = {"ok": True, "count": int(n_find),
                                      "area": round(float((plane > 0.5).sum()) / frame_area, 5)}

        if "guard" in layers:
            # ĐÚNG mask mà solver nhận: `analysis.protected` = 1 − editable (da × protect × lỗ
            # mũi). Nhân với viền mặt vì ngoài viền mặt `protected` = 1 ở MỌI nơi (phông, áo) —
            # tô kín cả khung thì không còn nói được điều gì. Cọ Bảo vệ của NGƯỜI DÙNG không vẽ
            # ở đây: nó đã hiện trên `MaskOverlay` khi cầm cọ, và hai thứ khác màu khác nghĩa.
            plane = np.zeros((h, w), np.float32)
            for i in range(len(s.faces)):
                mc = s.caches[i]
                ana = analyzer.analyze(mc.bgr, mc.face, s.t, mc)
                ys, xs = s.boxes[i]
                sub = np.asarray(ana.protected, np.float32) * np.asarray(mc.oval, np.float32)
                tgt = plane[ys, xs]
                if sub.shape == tgt.shape:
                    plane[ys, xs] = np.maximum(tgt, sub)
            planes["guard"] = plane
            out["layers"]["guard"] = {"ok": True,
                                      "area": round(float((plane > 0.5).sum()) / frame_area, 5)}

        rgba = np.zeros((oh, ow, 4), np.uint8)
        acc = np.zeros((oh, ow, 4), np.float32)
        for name in ("guard", "hair", "lash", "stray"):  # thứ tự vẽ: lớp nhỏ đè lên lớp lớn
            pl = planes.get(name)
            if pl is None:
                continue
            if not geometry.is_identity(p.crop):
                pl = cv2.warpPerspective(pl, m, (ow, oh), flags=cv2.INTER_LINEAR,
                                         borderMode=cv2.BORDER_CONSTANT, borderValue=0.0)
            (b, g, r), amax = LAYER_COLOR[name]
            al = np.clip(pl, 0.0, 1.0) ** 0.9 * (amax / 255.0)
            # «Over» compositing: lớp sau che lớp trước theo alpha của nó.
            acc[..., 0] = acc[..., 0] * (1 - al) + b * al
            acc[..., 1] = acc[..., 1] * (1 - al) + g * al
            acc[..., 2] = acc[..., 2] * (1 - al) + r * al
            acc[..., 3] = acc[..., 3] + al * 255.0 * (1 - acc[..., 3] / 255.0)
        rgba[...] = np.clip(acc + 0.5, 0, 255).astype(np.uint8)
        out["png"] = encode(rgba)
        out["ms"] = round((time.perf_counter() - t0) * 1000.0, 1)
        return out
    finally:
        s.unpin()          # đường chỉ-đọc, không render — tự trả ghim, xem `Session._pins`


__all__ = [
    "WORK_IPD", "SIGMA_ORIENT", "SIGMA_DETAIL", "SIGMA_ALONG", "LINE_SPACING", "LINE_REACH",
    "SMOOTH_MAX", "GAIN_MAX", "COH_LO", "COH_HI", "FILL_RADIUS", "FILL_MAX", "FILL_SEP_LAB",
    "FILL_AREA_MAX", "CORE_ALPHA", "FILL_EDGE_LO", "FILL_EDGE_HI",
    "EDGE_FEATHER", "MASK_FLOOR", "ROI_PAD",
    "work_scale", "roi_of", "orientation", "oriented_blur", "along_strand",
    "effective_alpha", "touched", "restore", "zone", "trang_thai", "mask_overlay", "LAYER_COLOR",
]
