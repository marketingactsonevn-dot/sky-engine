"""
MỊN DA ĐA TẦNG — tháp à trous 6 tầng không thu nhỏ (HM-RT-21, 24/09). Phương pháp THỨ HAI của thanh
«Frequency Separation», chọn bằng `SkinParams.smooth_method = "cbdl"`. Mặc định `"freqsep"` ⇒ module này
không chạy, ảnh trùng bit bản cũ.

Tham khảo ý tưởng: RawTherapee (GPL-3), bộ cân chi tiết theo tầng (`rtengine/dirpyr_equalizer.cc`) — tháp
không decimate, mỗi tầng nhân một hệ số. VIẾT LẠI theo cách SKY, không chép mã: SKY không có bộ nhận da theo
sắc độ của repo ấy mà có MaskCache da × bảo vệ, bước tầng đi theo IPD chứ không theo pixel, và phép «giữ biên»
là cổng biên độ trên từng hệ số (dưới đây) chứ không phải nhân miền 5×5.

=================================================================================================
VÌ SAO CẦN PHƯƠNG PHÁP THỨ HAI
=================================================================================================
Tách tần số (`freqsep.py`) chia da làm HAI dải ở một bán kính `fs_radius` ≈ 0,045 IPD: dưới ngưỡng là kết cấu
(giữ), trên ngưỡng là màu/sắc độ (làm mịn). Đốm và loang TẦN TRUNG — thâm mụn cũ, mảng đỏ cỡ 1–4 mm — nằm vắt
ngang ngưỡng ấy: một nửa rơi vào dải «kết cấu» nên không bị đụng, nửa kia bị làm mịn cùng với bóng khối của mặt.
Tháp sáu tầng tách được ba khúc mà hai dải không tách được:

    tầng 1–2   ≲ 0,014 IPD (≈ 0,9 mm)   lỗ chân lông, lông tơ, vân da   ← thanh «Fine Texture», mặc định 0 = GIỮ
    tầng 3–4   0,014–0,056 IPD (≈ 3,5 mm) đốm, thâm, loang nhỏ         ← thanh «Blotches», mặc định 70
    tầng 5–6   0,056–0,22 IPD (≈ 14 mm)   loang lớn, da không đều màu   ← thanh «Broad Unevenness», mặc định 30
    phần dư    > 0,22 IPD                 khối mặt, bóng đổ, ánh sáng   ← không bao giờ đụng

(Số mm lấy IPD ≈ 63 mm. Biên dải = σ tích luỹ của tháp, xem `_BUOC_TANG`.) Thanh chính (`freq_sep`) là cường độ
chung; ba thanh con là TỈ LỆ của cường độ ấy dành cho từng khúc — cùng khuôn với High/Low Frequency của tách tần số.

=================================================================================================
BA QUYẾT ĐỊNH
=================================================================================================
1. LỌC CHUẨN HOÁ THEO MASK DA. Mỗi tầng lọc `A(x·m) / A(m)` chứ không `A(x)`: chỉ điểm ảnh DA góp vào trung
   bình. Lọc thẳng thì ở tầng 5–6 (bán kính ~70 px trên khung xem) màu tóc, lông mày, phông kéo loang vào má và
   phần «chi tiết» cạnh chân tóc thành một quầng — làm mịn nó là vẽ quầng. Viền ảnh cắt đệm 0 (BORDER_CONSTANT)
   nên ngoài hộp cắt có trọng số 0 ⇒ xử lý trong hộp TRÙNG xử lý toàn khung (mask da đã bằng 0 ngoài hộp —
   `freqsep._crop` kiểm đúng điều đó).
2. CỔNG BIÊN ĐỘ GIỮ CẠNH. Hệ số tầng lớn (sống mũi, rãnh má, viền cằm) là HÌNH của mặt, không phải khuyết điểm.
   Phần giảm của mỗi hệ số nhân `exp(−(r/τ)²)` với r = biên độ sáng của hệ số, τ = `_TAU` ≈ 0,05 (13/255): đốm
   2–10/255 bị giảm gần trọn, cạnh 25/255 trở lên gần như giữ nguyên. Cổng đọc MỘT r chung cho ba kênh để không
   đổi sắc của cạnh.
3. KHÔNG GIAN GAMMA, như `freqsep.py` (xem đầu file ấy): trực giác bán kính của thợ retouch gắn với dữ liệu sRGB.

Không clip (pipeline clip một lần ở bước xuất). Không sửa `bgr` tại chỗ.
"""

from __future__ import annotations

import cv2
import numpy as np

from .core import norm
from .freqsep import _crop, _face_mask, _m3
from .landmarks import Face
from .masks import MaskCache
from .params import SkinParams
from .tuning import EngineTuning

__all__ = ["smooth", "bat", "chon", "SO_TANG"]

#: Sáu tầng — ba cặp, mỗi cặp một thanh con.
SO_TANG = 6

#: Bước lỗ (hole) của tầng 1 theo IPD; tầng k có bước ≈ `_BUOC_TANG · IPD · 2^(k−1)` (làm tròn, tối thiểu 1 px).
#: Nhân B3 [1 4 6 4 1]/16 có phương sai đúng 1 ô ⇒ σ của một tầng = bước lỗ của nó; σ tích luỹ sau tầng k
#: ≈ 1,15 × bước tầng k. 0,006 IPD đặt biên tầng 2|3 ở ≈ 0,014 IPD — ngay trên cỡ lỗ chân lông — và biên 4|5 ở
#: ≈ 0,056 IPD, ngay trên cỡ vết thâm mụn (khớp dải khuyết điểm của `blemish.py`).
_BUOC_TANG = 0.006

#: Ngưỡng biên độ của cổng giữ cạnh (đơn vị 0..1 trên ảnh gamma). Đo trên corpus: đốm/loang ở tầng 3–6 có biên
#: độ 0,01–0,04; cạnh khối mặt ≥ 0,08. Xem `engine/bench/do_cbdl.py`.
_TAU = 0.05

#: Trọng số sáng của ba kênh BGR khi đo biên độ hệ số (Rec.601, như `cv2.cvtColor` BGR→GRAY).
_LUMA = np.array([0.114, 0.587, 0.299], np.float32)

_EPS = 1e-4


def chon(p: SkinParams) -> bool:
    """
    Thanh `freq_sep` có thuộc về tháp đa tầng không — MỘT câu hỏi cho pipeline (tách tần số nhận `freq_sep = 0`)
    và cho `bat`. Chỉ đúng chuỗi `"cbdl"`; giá trị lạ (preset sửa tay, số, None) rơi về tách tần số — đường cũ.
    """
    return getattr(p, "smooth_method", "freqsep") == "cbdl"


def bat(p: SkinParams) -> bool:
    """Phương pháp đa tầng có làm gì không — cùng một câu hỏi cho pipeline, cho gate và cho `smooth`."""
    if not chon(p) or norm(p.freq_sep) <= 0.0:
        return False
    return max(norm(p.cbdl_fine), norm(p.cbdl_mid), norm(p.cbdl_coarse)) > 0.0


def _buoc(ipd: float) -> list[int]:
    return [max(1, int(round(float(ipd) * _BUOC_TANG * (1 << k)))) for k in range(SO_TANG)]


def _atrous(x: np.ndarray, h: int) -> np.ndarray:
    """
    Một lượt lọc B3 [1 4 6 4 1]/16 có lỗ `h`, tách được theo hai trục, đệm 0 (xem quyết định 1).

    Năm phép cộng mỗi trục BẤT KỂ `h` — lý do dùng à trous chứ không Gaussian: σ tầng 6 ở ảnh xuất 45 MP lên
    tới ~200 px, Gaussian cỡ ấy là ~1 200 nhịp mỗi trục.
    """
    p = 2 * h
    pad = cv2.copyMakeBorder(x, p, p, p, p, cv2.BORDER_CONSTANT, value=0)
    rows, cols = x.shape[:2]
    # trục dọc
    v = pad[0:rows] + pad[4 * h:4 * h + rows]
    v += 4.0 * (pad[h:h + rows] + pad[3 * h:3 * h + rows])
    v += 6.0 * pad[p:p + rows]
    # trục ngang
    out = v[:, 0:cols] + v[:, 4 * h:4 * h + cols]
    out += 4.0 * (v[:, h:h + cols] + v[:, 3 * h:3 * h + cols])
    out += 6.0 * v[:, p:p + cols]
    out *= 1.0 / 256.0
    return out


#: Bước lỗ tối đa trên LƯỚI đang tính. Tầng có lỗ ≥ ngưỡng này thì lưới được thu một nửa trước (INTER_AREA) và
#: lỗ chia đôi theo — xem «LƯỚI THU DẦN» trong `_giam`.
_LO_TOI_DA = 4


def _giam(src: np.ndarray, m: np.ndarray, ipd: float, w_cap: tuple[float, float, float]) -> np.ndarray:
    """
    Phần TRỪ của phép mịn, ở độ phân giải của `src`: Σ_k w(k) · d_k · cổng(d_k), `w(k)` = thanh của cặp chứa tầng k.

    Ba kênh màu và mask đi CHUNG một lượt lọc (mảng 4 kênh `[B·m, G·m, R·m, m]`): tử và mẫu của phép lọc chuẩn
    hoá cùng một lần đệm, cùng một chuỗi cộng.

    LƯỚI THU DẦN (đo 24/09: bản không thu 240 ms / khung xem 1600, tách tần số 58 ms — gấp 4). Trước tầng có lỗ
    ≥ `_LO_TOI_DA` ô của lưới hiện tại, lưới thu một nửa (INTER_AREA) và lỗ chia đôi: `cur` lúc ấy đã là lowpass
    σ ≥ 2,3 ô lưới mới nên phần bị bỏ khi thu gần như không còn gì (và phần ấy chỉ bị GIỮ, không bị làm mịn — chiều
    an toàn). Hệ số của tầng thô ở lưới nhỏ; cuối cùng gộp từ lưới nhỏ nhất lên (phóng INTER_LINEAR từng nấc, như
    dựng lại một tháp Laplace) — mỗi nấc phóng một lần chứ không phóng từng tầng về khổ gốc. Hệ quả tốt thứ hai:
    lỗ trên lưới luôn ở 2–3 ô bất kể độ phân giải, nên khung xem và ảnh xuất đi cùng một tháp (tỉ lệ theo IPD) và
    ảnh 45 MP không đắt hơn khung xem theo bình phương cỡ ảnh. Cái giá: lưới thu neo góc trái trên của hộp cắt —
    cùng hạn chế đã ghi của `freqsep._bilateral_low`; pipeline luôn dùng cùng một hộp cho cùng một mặt.
    """
    cuoi = max(2 * c + 1 for c in range(3) if w_cap[c] > 0.0)   # tầng cuối cần tính — sau nó không ai đọc
    cur = np.ascontiguousarray(src, dtype=np.float32)
    mm = np.ascontiguousarray(m, dtype=np.float32)
    inv_tau2 = 1.0 / (_TAU * _TAU)
    luoi: list[list] = [[cur.shape[:2], None]]          # mỗi lưới: [(cao, rộng), tổng hệ số đã cân của lưới ấy]
    for k, h in enumerate(_buoc(ipd)[:cuoi + 1]):
        f = 1 << (len(luoi) - 1)
        while h // f >= _LO_TOI_DA and min(cur.shape[:2]) >= 64:
            nho = (max(1, (cur.shape[1] + 1) // 2), max(1, (cur.shape[0] + 1) // 2))
            cur = cv2.resize(cur, nho, interpolation=cv2.INTER_AREA)
            mm = cv2.resize(mm, nho, interpolation=cv2.INTER_AREA)
            luoi.append([cur.shape[:2], None])
            f *= 2
        x4 = np.empty(cur.shape[:2] + (4,), np.float32)
        np.multiply(cur, mm[..., None], out=x4[..., :3])
        x4[..., 3] = mm
        a4 = _atrous(x4, max(1, int(round(h / f))))
        # Chỗ mẫu ≈ 0 (ngoài da) thì trung bình vô nghĩa — nhưng nó là tổ hợp LỒI của các điểm da (không nổ) và bị
        # nhân mask ≈ 0 ở cả tầng sau (`cur · m`) lẫn lúc ghép (`· m3`) ⇒ không cần nhánh riêng.
        nxt = a4[..., :3] / np.maximum(a4[..., 3:], _EPS)
        wk = w_cap[k // 2]
        if wk > 0.0:
            d = cur - nxt
            r = d @ _LUMA                                   # biên độ SÁNG của hệ số — một số cho ba kênh
            r *= r
            r *= -inv_tau2
            d *= (np.exp(r) * np.float32(wk))[..., None]
            o = luoi[-1]
            o[1] = d if o[1] is None else o[1] + d
        cur = nxt
    tong = None
    for (cao, rong), d in reversed(luoi):
        if tong is not None:
            tong = cv2.resize(tong, (rong, cao), interpolation=cv2.INTER_LINEAR)
            if d is not None:
                tong += d
        else:
            tong = d
    return tong if tong is not None else np.zeros_like(cur)


def _core(src: np.ndarray, m: np.ndarray, ipd: float, p: SkinParams,
          giu: np.ndarray | None = None) -> np.ndarray:
    """Tháp + cổng + ghép, trên một mảnh ảnh đã kèm mask tương ứng. `src` float32 BGR, `m` float32 HxW.
    `giu` (HxW, 0..1) nhân thêm vào phần TRỪ ở bước ghép — chỉ `smooth(bao_ve_chan_toc=True)` truyền."""
    w_cap = (norm(p.cbdl_fine), norm(p.cbdl_mid), norm(p.cbdl_coarse))
    giam = _giam(src, m, ipd, w_cap)
    giam *= np.float32(norm(p.freq_sep)) * _m3(np.asarray(m, np.float32))
    if giu is not None:
        giam *= giu[..., None]
    return src - giam


# ═══ BẢO VỆ CHÂN TÓC Ở MỨC CỰC (chốt 26/09 — sổ «Mịn da Đa tầng mức cực làm cứng chân tóc») ═══════════════════
# Đo 26/09 (BCPP_03062026_L3_8 45 MP, mảnh 33 MP, IPD 1 700; phép canh `tests/test_cbdl_chan_toc.py`):
# trên dải chân tóc (lớp hair của selfie-segmenter nở 0,06 IPD, trên chân mày), năng lượng dải tóc tơ (DoG 0,002–
# 0,008 IPD) còn 0,921 ở 100 (100/100/100) và 0,906 ở riêng fine 100; mặc định (0/70/30) 1,007 · «vừa» 60 1,004.
# Chữa bằng mặt nạ bảo vệ ĐÃ CÓ: `MaskCache.hairline_delta` — hành lang da ĐÒI LẠI từ chân tóc (sợi tóc lơ thơ trên
# da; LaMa của nếp đã cấm gieo ở đó). Ở mức cực, phần TRỪ tại hành lang ấy giảm theo `_muc_cuc` (bước ghép, không
# đổi trọng số lọc ⇒ không lan ra trán). Mức ≤ `_CUC_TU` ⇒ không đụng một bit; cờ tắt ⇒ đường cũ nguyên vẹn.
# CỜ, KHÔNG TỰ BẬT: bật cho công thức đã lưu (bản 1–6) là đổi pixel công thức của khách — người gọi (pipeline) chỉ
# được bật cho một BẢN công thức mới (`params.PIPELINE_VERSION_*`), việc của người tích hợp.
_CUC_TU = 0.7

#: HÀNH LANG SÂU (bản công thức ≥ 8 — `smooth(hanh_lang_sau=True)`, 26/09 tối, sổ «… mức cực — phần còn lại»). Hành lang
#: bản 7 chỉ phủ 67 % dải đo vì nó là phần da ĐÒI LẠI từ parser — sâu tới ~0,045 IPD tính từ tóc (p90 phần phủ), trong khi
#: dải chuyển tiếp tóc–da đo 0,06 IPD. Soi 6 ảnh (BCPP ×4, demo_train_28/35, khổ 2400): phần HỞ là VIỀN TRONG phía da,
#: cách tóc p50 0,039–0,050 IPD — không phải chỗ khác trên trán. Nới hành lang ĐÚNG phần thiếu (0,06 − 0,04) vào phía da,
#: cùng một mặt nạ (không model mới, không đổi trọng số lọc ⇒ không lan ra trán giữa). Bản ≤ 7 ⇒ hành lang cũ nguyên vẹn.
_NOI_HANH_LANG = 0.02


def _muc_cuc(p: SkinParams) -> float:
    """0 khi mọi khúc `freq_sep · cbdl_*` ≤ `_CUC_TU` (mặc định 0/70/30 ở MỌI thanh chính, và mức vừa); smoothstep
    lên 1 khi một khúc chạm 1,0 (thanh chính 100 × thanh con 100)."""
    x = (norm(p.freq_sep) * max(norm(p.cbdl_fine), norm(p.cbdl_mid), norm(p.cbdl_coarse)) - _CUC_TU) / (1.0 - _CUC_TU)
    x = min(max(x, 0.0), 1.0)
    return x * x * (3.0 - 2.0 * x)


def _giu_chan_toc(mc: MaskCache, p: SkinParams, ipd: float, sau: bool = False) -> np.ndarray | None:
    """1 − mức cực × hành lang chân tóc (mềm 0,01 IPD). None = không đụng gì (mức không cực / không có hành lang).
    `sau` — hành lang nới `_NOI_HANH_LANG` (bản ≥ 8)."""
    a = _muc_cuc(p)
    hd = mc.hairline_delta
    if a <= 0.0 or hd is None:
        return None
    hd = np.asarray(hd, np.float32)
    if sau:
        # Nới theo khoảng cách L2 — một lượt O(N): 45 MP 104 ms (đĩa trùng bit `dilate_ellipse` 253 ms); hành lang còn qua
        # lớp mềm 0,01 IPD ngay dưới nên nửa pixel mép đĩa không đáng giá ấy.
        xa = cv2.distanceTransform((hd <= 0.05).astype(np.uint8), cv2.DIST_L2, 5)
        hd = np.maximum(hd, (xa <= max(1, int(round(_NOI_HANH_LANG * float(ipd))))).astype(np.float32))
    hl = cv2.GaussianBlur(hd, (0, 0), max(0.5, 0.01 * float(ipd)))
    return (1.0 - np.float32(a) * np.clip(hl, 0.0, 1.0)).astype(np.float32)


def smooth(bgr: np.ndarray, face: Face, p: SkinParams, t: EngineTuning,
           mc: MaskCache, editable: np.ndarray | None = None,
           bao_ve_chan_toc: bool = False, hanh_lang_sau: bool = False) -> np.ndarray:
    """
    Mịn da đa tầng. Trả MẢNG MỚI float32 BGR; `bat(p)` sai ⇒ bản sao trùng bit của đầu vào.

    Mask = `freqsep._face_mask` (da × bảo vệ × `editable`) — CÙNG hàm với tách tần số, không dựng mask thứ hai.
    Hộp cắt = `freqsep._crop` (0,55 IPD, trả None khi mask còn giá trị ngoài hộp).
    `bao_ve_chan_toc` — khối «BẢO VỆ CHÂN TÓC Ở MỨC CỰC» ngay trên; mặc định tắt (trùng bit mọi công thức).
    `hanh_lang_sau` — hành lang ấy nới `_NOI_HANH_LANG` (bản ≥ 8); chỉ có nghĩa khi `bao_ve_chan_toc`.
    """
    if not bat(p):
        return np.ascontiguousarray(bgr, dtype=np.float32).copy()
    src = np.ascontiguousarray(bgr, dtype=np.float32)
    m = _face_mask(mc, editable)
    giu = _giu_chan_toc(mc, p, face.ipd, hanh_lang_sau) if bao_ve_chan_toc else None
    sl = _crop(src.shape[:2], face, t, m)
    if sl is None:
        return _core(src, m, face.ipd, p, giu)
    out = src.copy()
    out[sl] = _core(np.ascontiguousarray(src[sl]), m[sl], face.ipd, p, None if giu is None else giu[sl])
    return out
