"""
TÔNG CỤC BỘ (HM-RT-07) — Vùng sáng / Vùng tối THEO VÙNG + cân tông theo năm dải EV + bản đồ dải tông.

Tham khảo RawTherapee (GPL-3): `rtengine/iptoneequalizer.cc` (Tone Equalizer — port từ darktable, GPL-3) và
`rtengine/ipshadowshighlights.cc` (S/H có mặt nạ làm mượt bằng guided). Chỉ HỌC công thức — dải EV cách nhau
2 khẩu, cửa sổ Gauss phương sai 2, tâm ngoài hai đầu nhận giá trị thanh đầu mút, đọc độ sáng qua một trường
đã làm mượt bám biên — rồi VIẾT LẠI theo cách SKY (không chép dòng nào): làm trong LOG, chuẩn hoá đúng tổng
trọng số tại từng điểm (RT chia cho tổng ở 0 EV ⇒ gợn ~1e-4), gộp mọi phép thành MỘT bảng tra 1-D theo độ sáng
nền, và chặn đảo tông bằng cùng luật `_bril_guard` của Brilliance.

=================================================================================================
VÌ SAO CÓ — và vì sao KHÔNG phải công tắc «cục bộ» trên hai thanh Highlights/Shadows cũ
=================================================================================================
Highlights/Shadows của `color.highlights_shadows` là phép TỪNG PIXEL: mặt nạ đọc độ sáng của CHÍNH pixel.
Nâng vùng tối +60 thì trong một khuôn mặt nửa sáng nửa tối, phần tối được nâng nhiều hơn phần sáng — khoảng
cách sáng-tối (cái làm nên KHỐI mặt) co lại, mặt phẳng ra. Ở đây mặt nạ đọc ĐỘ SÁNG NỀN `S_nền` — guided
filter tự dẫn đường trên log độ sáng (`_nen_ha_mau`, khổ làm việc cố định 256 px): trong một mảng mượt
(mặt, váy, vest) cả mảng nhận CÙNG một hệ số ⇒ tỉ lệ sáng-tối bên trong giữ nguyên; ở biên mạnh (tóc–phông
trắng) nền bám biên ⇒ không quầng.

Đặc tả gốc đề nghị MỘT công tắc `hs_local` biến hai thanh cũ thành phép không gian. Không làm vậy vì bản khai
«loại phép» (HM-RT-25, `khai_loai.py`) là TĨNH theo trường: `highlights` là `diem` — khối LUT lúc kéo, app
chọn đường kéo, phép hoán vị của gate đều đọc lời khai đó. Một công tắc đổi loại của trường KHÁC là lời khai
có điều kiện, tức một sự thật thứ hai phải chép vào ba chỗ. Hai trường MỚI `local_highlights`/`local_shadows`
khai `khong_gian` là đủ — mọi máy canh tự theo, hai thanh cũ không đổi một bit.

=================================================================================================
MỘT HÀM ĐỘ LỢI THEO NỀN
=================================================================================================
    ra = vào · 2^G(S_nền)          G(x) = G_sh(x) + G_eq(x)   (khẩu), x = log2(lum_nền / MID_GRAY)

  · G_sh — ĐÚNG mặt nạ + biên độ + kẹp đơn điệu của Highlights/Shadows toàn cục (cùng năm núm `color_hi_*`,
    `color_lo_*`, cùng `_smoothstep`/`_log_gain`), chỉ khác biến vào là S_nền. Ở bán kính → 0 thanh cục bộ
    thoái hoá đúng về thanh toàn cục — cùng cảm giác tay.
  · G_eq — năm thanh theo dải EV tính TỪ TRẮNG (lum tuyến tính 1,0 = 0 EV): −8 · −6 · −4 · −2 · 0. Tâm phụ
    −16…−10 theo thanh −8, +2…+6 theo thanh 0 (khuôn RT). Mỗi tâm một cửa sổ exp(−(x−c)²/4); độ lợi là
    TRUNG BÌNH CÓ TRỌNG SỐ của các thanh ⇒ mọi thanh cùng đặt k thì cả ảnh +k·tầm khẩu, đúng như một thanh
    phơi sáng (RT chia cho tổng ở 0 EV, lệch ~1e-4 — ở đây chia cho tổng TẠI x, đúng tuyệt đối).
  · G chỉ phụ thuộc x ⇒ dựng MỘT bảng tra 1-D (`_N_BANG` mốc) và tra bằng `np.interp` trong `core.pmap` —
    không tính 12 hàm mũ cho từng pixel ở 45 MP.

Đơn điệu: trên mảng phẳng S_nền = S nên ảnh ra theo khẩu là x + G(x); cần 1 + G'(x) > 0. S/H tự kẹp sẵn
(`_log_gain`); năm thanh EQ thì không — hai thanh kề nhau +100/−100 cho độ dốc −2. `_chan_dao` co riêng phần
EQ (chia đôi 24 lượt) tới khi min(1 + G') ≥ `_SAN_DOC` — im lặng, cùng khế ước với `color._bril_guard`.

=================================================================================================
Ở ĐÂU TRONG CHUỖI — `color._doan_camera_raw`, sau `contrast`, trước `brilliance`
=================================================================================================
Cùng lý lẽ đặt Brilliance: phép nắn tông cục bộ đọc độ sáng để biết «vùng tối» là đâu, nên vùng ấy phải là
vùng tối SAU khi chuỗi tông toàn cục đã chốt. Đứng TRƯỚC Brilliance vì đây là quyết định phơi sáng theo
vùng; Brilliance/Clarity/Texture là gia vị bên trên. Mặc định (bảy thanh = 0) bước bị BỎ QUA — ảnh trùng bit.

`color_gpu.du_dieu_kien` khai lý do rơi CPU «tong-cuc-bo»: đường MLX chưa port (guided + bảng tra).
"""
from __future__ import annotations

import cv2
import numpy as np

from . import color, core
from .tuning import EngineTuning

#: Hai thanh S/H theo vùng — cùng thang, cùng núm với cặp toàn cục.
TRUONG_SH: tuple[str, ...] = ("local_highlights", "local_shadows")
#: Năm thanh cân tông, theo thứ tự tâm dải.
TRUONG_EQ: tuple[str, ...] = ("toneeq_m8", "toneeq_m6", "toneeq_m4", "toneeq_m2", "toneeq_0")
#: MỘT danh sách cho mọi cổng (`touched`, `color._raw_cham`, `color_gpu.du_dieu_kien`) — thêm thanh là thêm ở đây.
TRUONG: tuple[str, ...] = TRUONG_SH + TRUONG_EQ

#: Tâm (EV tính từ trắng) của năm thanh EQ — nhãn trên UI đọc đúng các số này.
TAM_DAI: tuple[float, ...] = (-8.0, -6.0, -4.0, -2.0, 0.0)
#: Mọi tâm cửa sổ: −16…+6 cách 2 khẩu. Tâm ngoài hai đầu nhận giá trị thanh đầu mút.
_TAM = np.arange(-16.0, 7.0, 2.0, dtype=np.float64)
_DAI_CUA_TAM = np.clip(np.round((_TAM - TAM_DAI[0]) / 2.0), 0, len(TAM_DAI) - 1).astype(int)

#: log2(MID_GRAY) — đổi «khẩu từ xám» (thang của S/H và `_bril_nen`) sang «EV từ trắng» (thang EQ).
_XAM_EV = float(np.log2(color.MID_GRAY))
#: Kẹp thang khẩu (tính từ xám) TRƯỚC khi lọc — cùng lý do và cùng số với Brilliance.
_S_SAN, _S_TRAN = color._BRIL_S_FLOOR, color._BRIL_S_CEIL
#: Số mốc của bảng tra 1-D trên [_S_SAN, _S_TRAN] (12 khẩu ⇒ bước 0,003 khẩu, dưới 0,1 % độ lợi).
_N_BANG = 4097
#: Sàn độ dốc tông sau khi chặn — cùng số `color._BRIL_SLOPE_FLOOR`.
_SAN_DOC = color._BRIL_SLOPE_FLOOR


def touched(p) -> bool:
    """Có thanh tông cục bộ nào ≠ 0 không. Nhận `ColorParams`."""
    return any(getattr(p, k) for k in TRUONG)


# =================================================================================================
# Bảng độ lợi 1-D
# =================================================================================================


def _g_eq(x_trang: np.ndarray, ev: np.ndarray) -> np.ndarray:
    """Độ lợi (khẩu) của năm thanh EQ tại x (EV từ trắng): trung bình có trọng số Gauss của các thanh."""
    w = np.exp(-((x_trang[:, None] - _TAM[None, :]) ** 2) / 4.0)
    return (w * ev[_DAI_CUA_TAM][None, :]).sum(axis=1) / w.sum(axis=1)


def _g_sh(x: np.ndarray, h: float, s: float, t: EngineTuning) -> np.ndarray:
    """Độ lợi (khẩu) của cặp S/H theo vùng — nguyên công thức `color.highlights_shadows`, biến vào là x."""
    g = np.zeros_like(x)
    if h != 0.0:
        m = color._smoothstep(t.color_hi_from, t.color_hi_to, x).astype(np.float64)
        g += np.log2(color._log_gain(-h * t.color_hi_strength, m, t.color_hi_to - t.color_hi_from))
    if s != 0.0:
        m = 1.0 - color._smoothstep(t.color_lo_from, t.color_lo_to, x).astype(np.float64)
        g += np.log2(color._log_gain(s * t.color_lo_strength, m, t.color_lo_to - t.color_lo_from))
    return g


def _chan_dao(x: np.ndarray, g_sh: np.ndarray, g_eq: np.ndarray) -> float:
    """Hệ số co k ∈ [0, 1] cho phần EQ để min(1 + G') ≥ sàn. 1 = không co (mọi ca thường)."""
    def doc_min(k: float) -> float:
        return float((1.0 + np.gradient(g_sh + k * g_eq, x)).min())

    san = min(_SAN_DOC, doc_min(0.0))          # S/H tự kẹp > 0; sàn không được cao hơn chỗ S/H đã đứng
    if doc_min(1.0) >= san:
        return 1.0
    lo, hi = 0.0, 1.0
    for _ in range(24):
        mid = 0.5 * (lo + hi)
        if doc_min(mid) >= san:
            lo = mid
        else:
            hi = mid
    return lo


def bang_do_loi(p, t: EngineTuning) -> tuple[np.ndarray, np.ndarray]:
    """`(x, G)` — bảng tra độ lợi (khẩu) theo độ sáng nền x (khẩu từ xám), đã chặn đảo tông."""
    x = np.linspace(_S_SAN, _S_TRAN, _N_BANG, dtype=np.float64)
    g_sh = _g_sh(x, core.bipolar(p.local_highlights), core.bipolar(p.local_shadows), t)
    ev = np.array([core.bipolar(getattr(p, k)) * t.color_toneeq_range for k in TRUONG_EQ], np.float64)
    g_eq = _g_eq(x + _XAM_EV, ev) if ev.any() else np.zeros_like(x)
    k = _chan_dao(x, g_sh, g_eq) if ev.any() else 1.0
    return x.astype(np.float32), (g_sh + k * g_eq).astype(np.float32)


# =================================================================================================
# Độ sáng nền + áp
# =================================================================================================


#: Cạnh dài của khổ làm việc cho trường nền. Nhỏ hơn `color._BRIL_NEN_CANH` (512) CÓ CHỦ Ý — xem `_nen_ha_mau`.
_NEN_CANH = 256


def _nen_ha_mau(S: np.ndarray, r: int, eps: float) -> np.ndarray:
    """
    Guided tự dẫn đường chạy TRỌN ở khổ `_NEN_CANH` rồi nâng mẫu CHÍNH TRƯỜNG NỀN (không nâng hệ số a, b).

    KHÁC `color._bril_nen` (nâng a, b rồi áp `A·S + B` ở khổ đầy) — và khác vì đo: cách của Brilliance đưa phần
    `A` của chi tiết khổ đầy (vân tóc, vân vải) vào nền ⇒ mặt nạ đọc lại chi tiết ⇒ nâng tối vẫn nén chi tiết
    y như thanh từng-pixel. Bàn `bench/do_tong_cuc_bo.py --khoi` (6 ảnh chân dung khác nhau, 1600 px, vùng tối
    +60, 24/09): giữ chi tiết σ1 % 0,874 (cách a, b @512, r 0,06 eps 2; quầng p99 0,049 khẩu) → 0,919 (cách này
    @256, r 0,10 eps 2; quầng 0,046) so với 0,854 của thanh cũ từng-pixel. Giá: biên nền mềm cỡ một điểm khổ làm
    việc (0,4 % cạnh dài) — đã nằm trong số quầng vừa kể. Khổ làm việc CỐ ĐỊNH ⇒ xem trước và xuất đọc cùng một
    nền (bất biến 2).
    """
    h, w = S.shape
    canh = max(h, w)
    k = min(1.0, _NEN_CANH / canh)
    hs, ws = max(8, int(round(h * k))), max(8, int(round(w * k)))
    g = S if k == 1.0 else cv2.resize(S, (ws, hs), interpolation=cv2.INTER_AREA)
    rr = max(1, int(round(r * k)))
    ker = (rr * 2 + 1, rr * 2 + 1)
    box = lambda a: cv2.boxFilter(a, -1, ker, borderType=cv2.BORDER_REPLICATE)  # noqa: E731
    mg = box(g)
    a = np.maximum(box(g * g) - mg * mg, 0.0)          # phương sai âm vài ulp trên mảng phẳng — xem `_bril_nen`
    a /= a + np.float32(eps)
    b = mg - a * mg
    q = box(a) * g + box(b)
    return q if k == 1.0 else cv2.resize(q, (w, h), interpolation=cv2.INTER_LINEAR)


def do_sang_nen(lin: np.ndarray, t: EngineTuning) -> np.ndarray:
    """S_nền (khẩu từ xám): guided tự dẫn đường trên log độ sáng đã kẹp, khổ làm việc cố định (`_nen_ha_mau`).

    Bán kính theo TỈ LỆ ẢNH (`color._radius`) ⇒ xem trước 1600 và xuất 45 MP đọc cùng một trường nền (luật
    bất biến 2 — bán kính theo cạnh dài)."""
    lum = color.luminance(lin)
    S = np.clip(np.log2(np.maximum(lum, 1e-5) / color.MID_GRAY), _S_SAN, _S_TRAN).astype(np.float32)
    r = color._radius(lin.shape, t.color_tcb_radius)
    return _nen_ha_mau(S, r, float(t.color_tcb_eps))


def apply(lin: np.ndarray, p, t: EngineTuning) -> np.ndarray:
    """Áp tông cục bộ lên ảnh TUYẾN TÍNH `lin` (H×W×3). Bảy thanh = 0 ⇒ trả CHÍNH `lin` (không sao chép)."""
    if not touched(p):
        return lin
    x, g = bang_do_loi(p, t)
    if not np.any(g):
        return lin
    nen = do_sang_nen(lin, t)

    def band(a: np.ndarray, sn: np.ndarray) -> np.ndarray:
        # Từng pixel thuần (tra bảng + nhân) ⇒ chia dải trùng bit, điều kiện của `core.pmap`.
        k = np.exp2(np.interp(sn, x, g)).astype(np.float32)
        return np.maximum(a * k[..., None], 0.0)

    return core.pmap(band, lin, nen)


# =================================================================================================
# Bản đồ dải tông — lớp phủ «mặt đang rơi dải nào»
# =================================================================================================

#: Màu năm dải (RGB) — theo khuôn nghĩa bản đồ của RT: đen tím · tối sâu lam · tối xám · sáng vàng · trắng đỏ.
MAU_DAI: tuple[tuple[int, int, int], ...] = (
    (139, 92, 246), (59, 130, 246), (156, 163, 175), (250, 204, 21), (239, 68, 68),
)
#: Độ đục lớp phủ (0..255): đủ đọc màu mà vẫn thấy ảnh bên dưới.
_ALPHA_BAN_DO = 150


def chi_so_dai(lin: np.ndarray, t: EngineTuning) -> np.ndarray:
    """Chỉ số dải (0..4, uint8) của TỪNG pixel theo S_nền — đúng biến mà năm thanh EQ đọc."""
    x_trang = do_sang_nen(lin, t) + _XAM_EV
    return np.clip(np.round((x_trang - TAM_DAI[0]) / 2.0), 0, len(TAM_DAI) - 1).astype(np.uint8)


def ban_do_rgba(idx: np.ndarray) -> np.ndarray:
    """Ảnh BGRA uint8 (thứ tự cv2) tô màu theo dải — engine tô sẵn, app chỉ dán (cùng lệ `region_overlay`)."""
    bang = np.zeros((len(MAU_DAI), 4), np.uint8)
    for i, (r, g, b) in enumerate(MAU_DAI):
        bang[i] = (b, g, r, _ALPHA_BAN_DO)
    return bang[idx]


def ti_le_dai(idx: np.ndarray) -> list[float]:
    """Phần diện tích mỗi dải (tổng = 1) — chú giải cạnh công tắc lớp phủ."""
    n = max(int(idx.size), 1)
    return [round(float(c) / n, 4) for c in np.bincount(idx.ravel(), minlength=len(TAM_DAI))]


def ban_do_overlay(path: str, params: dict, max_size: int) -> dict:
    """
    `POST /tone/bands` — lớp phủ bản đồ dải tông ở khổ ĐÃ render (cắt/xoay xong), engine tô sẵn.

    ĐỌC ĐÚNG ẢNH MÀ BƯỚC TÔNG CỤC BỘ ĐỌC: ảnh phiên (khổ xem trước) qua `color._tong_toan_cuc` — cùng hàm mà
    `_doan_camera_raw` gọi ngay trước bước này, không chép lại thứ tự sáu bước. Xấp xỉ duy nhất, cố ý: bỏ qua
    các bước chân dung đứng TRƯỚC màu (vá, mụn, nếp — thay đổi cục bộ nhỏ, không dời dải tông của một mảng).
    Hình học theo đúng cặp `point_matrix`/`output_size_exact` của `pipeline.region_overlay`; ngoài khung nguồn
    (vùng cắt/xoay lộ nền) là trong suốt.
    """
    import base64

    from . import geometry, giai_ma_sau, grading, pipeline
    from .params import RetouchParams

    p = RetouchParams.from_dict(params) if params else RetouchParams()
    # Phiên CỦA công thức (bản 7: RAW giải mã sâu / luật mặt riêng) — cùng cửa `che_do_giai_ma` với `/preview`.
    s = pipeline.session_for(path, max_size, **giai_ma_sau.kw(giai_ma_sau.che_do_giai_ma(path, p)))
    try:
        t = s.t
        cal_on = grading.calibration_touched(p.calibration)
        lin = color._tong_toan_cuc(core.linear(core.to_float(s.bgr)), p.color, t, p.calibration, cal_on)
        idx = chi_so_dai(lin, t)
        h, w = idx.shape
        ow, oh = geometry.output_size_exact((h, w), p.crop, s.anchor)
        if not geometry.is_identity(p.crop):
            m = geometry.point_matrix((h, w), p.crop, s.anchor)
            # NEAREST: chỉ số dải là nhãn, nội suy ra «dải 2,5» là vô nghĩa. 255 = ngoài khung nguồn.
            idx = cv2.warpPerspective(idx, m, (ow, oh), flags=cv2.INTER_NEAREST,
                                      borderMode=cv2.BORDER_CONSTANT, borderValue=255)
        trong = idx == 255
        rgba = ban_do_rgba(np.where(trong, 0, idx).astype(np.uint8))
        rgba[trong] = 0
        ok, buf = cv2.imencode(".png", rgba, [cv2.IMWRITE_PNG_COMPRESSION, 4])
        if not ok:
            raise RuntimeError("không mã hoá được PNG bản đồ dải tông")
        return {
            "w": int(ow), "h": int(oh),
            "png": base64.b64encode(buf.tobytes()).decode("ascii"),
            "tam": list(TAM_DAI),
            "mau": ["#%02x%02x%02x" % c for c in MAU_DAI],
            "ti_le": ti_le_dai(idx[~trong]) if (~trong).any() else [0.0] * len(TAM_DAI),
            "coordinate_space": "normalized_0_1_of_rendered_image",
        }
    finally:
        s.unpin()          # đường chỉ-đọc, không render — tự trả ghim (cùng lệ `region_overlay`)
