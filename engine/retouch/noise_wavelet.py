"""
Khử nhiễu MÀU bằng wavelet à trous (ngưỡng MAD từng tầng) + khử ĐIỂM XUNG — HM-RT-22.

Hai công cụ cho ảnh tiệc tối ISO 3200–12800, cả hai MẶC ĐỊNH TẮT và chỉ được gọi từ `noise.reduce`:

    `chroma_wavelet(lab, …)`  thay bộ lọc guided của thanh «Color» khi `noise.chroma_method = "wavelet"`
    `impulse(lab, …)`         thanh «Impulse» — đốm li ti (bụi trên phông tối, pixel nóng)

Tham khảo RawTherapee (GPL-3) — HỌC CÔNG THỨC, VIẾT LẠI THEO CÁCH SKY, không chép mã:
  · `rtengine/FTblockDN.cc` `WaveletDenoiseAll_BiShrinkAB` + `ShrinkAllAB` — hệ số co ngót
    `(1 − e^(−w²/(k·σ²) − w_L²/(9·σ_L²)))`, σ là MAD của CHÍNH tầng ấy, vế thứ hai là «bảo vệ theo cạnh
    luma», rồi làm mượt hệ số co bằng lọc hộp và trộn `(f̄² + f²)/(f̄ + f)` để khỏi «nhiễu nhạc» (hệ số lẻ
    loi sống sót thành chấm màu).
  · `rtengine/impulse_denoise.cc` `impulse_nr` — pixel bị coi là XUNG khi độ lệch của nó so với ảnh mờ
    vượt k lần độ lệch TRUNG BÌNH của các láng giềng; thay bằng trung bình các láng giềng KHÔNG xung.

=================================================================================================
VÌ SAO À TROUS TỰ VIẾT, KHÔNG PyWavelets
=================================================================================================
Đặc tả đề xuất `pywt.swt2`. Venv ghim (numpy 2.0.2, Python 3.12) KHÔNG có PyWavelets, và thêm một gói vào
venv ghim là thêm một thứ phải đóng gói theo bản cài. Không cần nó: biến đổi à trous (starlet, B3-spline) là ĐÚNG loại «không decimate, bất
biến dịch» mà đặc tả đòi, và nó chỉ là một chuỗi phép lọc tách được mà `cv2.sepFilter2D` làm sẵn (đa luồng,
SIMD):

    g₀ = ảnh ;  g_{j+1} = g_j ∗ h_j   (h_j = [1 4 6 4 1]/16 chèn 2^j − 1 số 0 giữa các nhịp)
    w_j = g_j − g_{j+1}               (tầng chi tiết j — CÙNG KHỔ ảnh, không decimate)
    ảnh = g_J + Σ w_j                 (dựng lại là PHÉP CỘNG — không cần bộ lọc tổng hợp)

Không decimate nghĩa là không có khối và không có vòng sóng quanh cạnh khi co hệ số — cái giá mà
`wavedec2` trả (đặc tả nói rõ). Một mặt phẳng chi tiết mỗi tầng (đẳng hướng) chứ không ba hướng như DWT:
nhiễu màu không có hướng, và một mặt phẳng là một phần ba chi phí.

=================================================================================================
SỐ TẦNG THEO TỈ LỆ ẢNH (luật chung của `noise.py`)
=================================================================================================
Tầng j thấy chi tiết cỡ ~2^(j+1) px. Ở khung xem 1600 px, `TANG_REF` tầng phủ tới 2^TANG_REF px; ảnh xuất
8192 px có cùng một vệt loang màu to gấp 5,1 lần tính bằng pixel ⇒ cần thêm log₂(5,1) ≈ 2 tầng để tầng
thô nhất vẫn nhìn thấy đúng vệt ấy. Hai tầng mịn thêm ở khổ xuất là nhiễu dưới-một-pixel-khung-xem — khung
xem không có chúng (phép thu đã trung bình mất) nên khử chúng không làm lệch «xem thử = xuất».
"""
from __future__ import annotations

import math

import cv2
import numpy as np

#: Số tầng à trous ở khung quy chiếu `TANG_REF_PX` (1600 = `pipeline.PREVIEW_MAX`, cũng là mốc
#: `noise.GRAIN_CELL_REF`). Tầng 0..3 phủ chi tiết tới ~16 px — vệt loang màu của ảnh ISO cao đã thu về
#: khung xem nằm trọn trong đó. CHỐT BẰNG ĐO (`bench/do_nr_wavelet.py --quet`, 24/09: ΔE màu trung bình so
#: ảnh sạch, nhiễu nhẹ / vừa / nặng, mức `color` tốt nhất của từng cấu hình): 3 tầng 1,23 / 1,71 / 2,57 ·
#: **4 tầng 1,25 / 1,62 / 2,11** · 5 tầng 1,36 / 1,81 / 2,22. Tầng thứ 5 (cỡ 32 px) ở khung xem đã là NỘI
#: DUNG màu thật nhiều hơn nhiễu, MAD của nó đo nội dung ⇒ co nó là làm phẳng màu thật (tệ hơn ở cả ba
#: mức); 3 tầng ngang 4 ở nhiễu nhẹ nhưng bỏ sót vệt loang to của ảnh ồn (2,57 so với 2,11).
TANG_REF = 4
TANG_REF_PX = 1600.0
#: Trần/sàn số tầng. Ảnh 8192 px cần 6 (4 + log₂ 5,12 làm tròn); trần 7 để khổ in lớn hơn nữa vẫn đúng
#: luật tỉ lệ mà không mở tới nhân 513 nhịp.
TANG_MIN, TANG_MAX = 2, 7

#: Hệ số ngưỡng ở `color = 100`, đơn vị σ (MAD) của tầng: hệ số chi tiết cỡ T·σ giữ (1 − e⁻¹)² ≈ 40%.
#: Thang tuyến tính theo thanh: T = T_MAX · color/100. CHỐT BẰNG ĐO (cùng bàn): với T_MAX = 8 mức tốt nhất
#: rơi ở color 50 cho nhiễu nhẹ và 100 cho nhiễu vừa/nặng — nhiễu nhẹ nằm giữa thanh; T_MAX 5 đẩy cả
#: nhiễu nhẹ về 80 và kém hơn ở nhiễu nặng (2,22 so với 2,11); T_MAX 10 cho cùng ΔE với 8 (1,25 / 1,62 /
#: 2,10) — không có gì để đổi.
T_MAX = 8.0

#: Mẫu số của vế BẢO VỆ LUMA ở `color_detail = 50`: hệ số màu nằm cùng chỗ một hệ số L cỡ √K·σ_L được giữ
#: ≥ (1 − e⁻¹)². RawTherapee dùng 9 (`9·mad_L`); đo ở đây (cùng bàn) 36 ngang 9 ở nhiễu nhẹ và tốt hơn hẳn
#: ở ảnh ồn — ảnh ồn thì nhiễu L cũng lớn, và 9 «bảo vệ» luôn cả nhiễu màu nằm trên hạt nhiễu sáng: ΔE
#: 1,24 → 1,25 · 1,71 → 1,62 · nhiễu nặng 2,40 → 2,11, viền màu ở nhiễu nặng 4,06 → 3,68. 144 thua 36 ở
#: nhiễu nhẹ/vừa (1,28 / 1,65). `color_detail` nhân/chia theo 4^(1 − 2d): d = 100 ⇒ 9 (đúng mức RawTherapee
#: — giữ mọi viền có bóng sáng), d = 0 ⇒ 144 (gần như bỏ bảo vệ).
K_LUMA_REF = 36.0

#: Hằng MAD → σ của phân phối chuẩn.
_MAD_SIGMA = 0.6745

#: Nhân B3-spline gốc. Tổng = 1 ⇒ `g_J` giữ nguyên trung bình màu của ảnh.
_B3 = np.array([1.0, 4.0, 6.0, 4.0, 1.0], dtype=np.float32) / 16.0


def so_tang(shape) -> int:
    """Số tầng cho một ảnh — `TANG_REF` ở 1600 px, cộng log₂ tỉ lệ cạnh dài, kẹp [TANG_MIN, TANG_MAX]."""
    dai = float(max(int(shape[0]), int(shape[1])))
    j = int(round(TANG_REF + math.log2(max(dai, 1.0) / TANG_REF_PX)))
    return max(TANG_MIN, min(TANG_MAX, j))


_NHAN: dict[int, np.ndarray] = {}


def _nhan(j: int) -> np.ndarray:
    """Nhân B3 CÓ LỖ của tầng j: 5 nhịp cách nhau 2^j px (4·2^j + 1 phần tử). Tính một lần."""
    k = _NHAN.get(j)
    if k is None:
        s = 1 << int(j)
        k = np.zeros(4 * s + 1, dtype=np.float32)
        k[::s] = _B3
        _NHAN[j] = k
    return k


def _muot(x: np.ndarray, j: int) -> np.ndarray:
    """g_{j+1} = g_j ∗ h_j — tách được, biên phản xạ (không lặp mép: lặp mép kéo màu viền vào trong)."""
    k = _nhan(j)
    return cv2.sepFilter2D(x, -1, k, k, borderType=cv2.BORDER_REFLECT_101)


def _mad_sigma(w: np.ndarray, buoc: int) -> float:
    """
    σ nhiễu của MỘT kênh chi tiết = trung vị |w| / 0,6745, trên lưới thưa (bước `buoc`).

    Trung vị chứ không trung bình — cùng lẽ `noise._denoise_luma`: đa số hệ số của một tầng là nhiễu
    trên vùng phẳng, cạnh thật là thiểu số và không kéo được trung vị. Lấy thưa KHÔNG ngẫu nhiên (bước suy
    từ khổ) nên hai lượt render cùng ảnh ra cùng σ.
    """
    return float(np.median(np.abs(w[::buoc, ::buoc]))) / _MAD_SIGMA


def _he_so_giu(x: np.ndarray, am_nghich: float, e_l: "np.ndarray | None") -> np.ndarray:
    """
    Hệ số GIỮ của một kênh màu ở một tầng: `(1 − e^(−x²·am_nghich + e_l))²`, mảng MỚI cùng khổ `x`.

    `am_nghich` = 1/(T²σ²) (đã có dấu dương), `e_l` = −w_L²/(K·σ_L²) (đã mang dấu âm, hoặc None khi tầng L
    phẳng tuyệt đối). BÌNH PHƯƠNG hệ số — đúng dạng `BiShrinkAB` của RawTherapee cho các tầng dưới tầng
    thô nhất. Đo so cách làm mượt hệ số của `ShrinkAllAB` (lọc hộp 3×3 rồi trộn `(f̄² + f²)/(f̄ + f)`,
    `bench/do_nr_wavelet.py --quet`): bình phương 1,25 / 1,62 / 2,11, bản RT 1,22 / 1,65 / 2,30 — bình
    phương thắng ở nhiễu vừa và nặng (đúng ca của tính năng này), thua 0,03 ở nhiễu nhẹ, rẻ hơn (không
    lọc hộp) và KHÔNG có vòng `+ eps` nào làm hệ số ở cạnh mạnh tụt dưới 1 (bản trộn nhân mọi hệ số với
    2/2,01 kể cả khi f = 1).

    Toàn bộ bằng hàm cv2 trên mảng LIỀN (đo 24/09, 1600×1600, cùng lượt): `np.exp` trên 2,56 triệu số tốn
    5,1 ms, `cv2.exp` 1,2 ms; nhân trên lát kênh KHÔNG liền (`d[:, :, 1:3]`) 19,5 ms so với 0,6 ms cho hai
    mặt phẳng liền.
    """
    f = cv2.multiply(x, x, scale=-float(am_nghich))
    if e_l is not None:
        f += e_l
    f = cv2.exp(f)
    np.subtract(np.float32(1.0), f, out=f)
    np.multiply(f, f, out=f)
    return f


#: Ngưỡng số pixel để chuyển sang chạy theo DẢI NGANG có vành halo chính xác (`pad = 2·(2^J − 1)`).
#: Ảnh xem trước (≤ 1600 px ≈ 1,7 MP) chạy một lượt tại chỗ nhanh nhất; ảnh xuất lớn (12–45 MP) chạy
#: theo dải để cắt đỉnh RAM từ ~10 mặt phẳng (~1,8 GB ở 45 MP) xuống ~3 mặt phẳng (~530 MB), đồng thời
#: cho kết quả TRÙNG BIT (`max|Δ| == 0.0`) nhờ lấy mẫu σ MAD toàn cục trên đúng lưới `[::buoc, ::buoc]`.
_TILE_NGUONG_PX = 4_000_000


def _chroma_wavelet_mot_luot(f32: np.ndarray, tang: int, t2: float, k_l: float,
                             buoc: int, dst: "np.ndarray | None" = None) -> np.ndarray:
    """Đường một lượt tối ưu tái dùng bộ đệm (cho ảnh ≤ 4 MP — khung xem trước)."""
    h, w = int(f32.shape[0]), int(f32.shape[1])
    g_l = np.ascontiguousarray(f32[:, :, 0])
    g_ab = [np.ascontiguousarray(f32[:, :, 1]), np.ascontiguousarray(f32[:, :, 2])]
    acc = [np.zeros((h, w), dtype=np.float32), np.zeros((h, w), dtype=np.float32)]
    tmp = np.empty((h, w), dtype=np.float32)
    for j in range(tang):
        k = _nhan(j)
        cv2.sepFilter2D(g_l, -1, k, k, dst=tmp, borderType=cv2.BORDER_REFLECT_101)
        cv2.subtract(g_l, tmp, dst=g_l)                         # g_l giữ wl tại chỗ
        s_l = _mad_sigma(g_l, buoc)
        if s_l > 0.0:
            cv2.multiply(g_l, g_l, dst=g_l, scale=-1.0 / (k_l * s_l * s_l))
            e_l = g_l
        else:
            e_l = None
        next_l = tmp.copy() if j + 1 < tang else None
        for i in (0, 1):
            cv2.sepFilter2D(g_ab[i], -1, k, k, dst=tmp, borderType=cv2.BORDER_REFLECT_101)
            cv2.subtract(g_ab[i], tmp, dst=g_ab[i])             # g_ab[i] giữ x tại chỗ
            s_c = _mad_sigma(g_ab[i], buoc)
            if s_c <= 0.0 or t2 <= 0.0:
                acc[i] += g_ab[i]
            else:
                giu = _he_so_giu(g_ab[i], 1.0 / (t2 * s_c * s_c), e_l)
                np.multiply(giu, g_ab[i], out=giu)
                acc[i] += giu
                del giu
            g_ab[i][:] = tmp
        g_l = next_l
    del g_l, tmp
    g_ab[0] += acc[0]
    g_ab[1] += acc[1]
    del acc
    out = dst if dst is not None else np.empty((h, w, 2), dtype=np.float32)
    out[:, :, 0] = g_ab[0]
    out[:, :, 1] = g_ab[1]
    return out


def _chroma_wavelet_theo_dai(f32: np.ndarray, tang: int, t2: float, k_l: float,
                             buoc: int, dst: "np.ndarray | None" = None) -> np.ndarray:
    """
    Đường chia dải ngang cho ảnh lớn (> 4 MP, đặc biệt 45 MP 8192×5464).

    Tổng bán kính hỗ trợ của chuỗi J tầng lọc B3 có lỗ là đúng `pad = 2·(2^J − 1)` (126 px ở 6 tầng):
    mọi pixel trong `[y0, y1)` chỉ phụ thuộc hàng `[max(0, y0 − pad), min(h, y1 + pad))`, biên trên/dưới
    ảnh dùng đúng `BORDER_REFLECT_101` nên đầu ra TRÙNG BIT từng float với chạy nguyên khung.
    """
    h, w = int(f32.shape[0]), int(f32.shape[1])
    pad = 2 * ((1 << tang) - 1)
    dai_h = max(512, pad * 2)
    # Ghi trực tiếp vào `dst` (khi `noise.reduce` cung cấp `out_lab[:, :, 1:3]` KHÔNG trùng bộ nhớ `f32`)
    # để tránh cấp thêm 192–358 MB bản sao (h, w, 2) ở ảnh 24–45 MP.
    out = dst if (dst is not None and not np.shares_memory(dst, f32)) else np.empty((h, w, 2), dtype=np.float32)

    # Lượt 1: thu đúng tập mẫu thưa `[::buoc, ::buoc]` toàn cục cho MAD từng tầng, giải phóng dải ngay.
    mau_l: list[list[np.ndarray]] = [[] for _ in range(tang)]
    mau_a: list[list[np.ndarray]] = [[] for _ in range(tang)]
    mau_b: list[list[np.ndarray]] = [[] for _ in range(tang)]
    for y0 in range(0, h, dai_h):
        y1 = min(h, y0 + dai_h)
        sy0 = max(0, y0 - pad)
        sy1 = min(h, y1 + pad)
        dy1 = y1 - sy0
        r0 = ((y0 + buoc - 1) // buoc) * buoc - sy0
        g_l = np.ascontiguousarray(f32[sy0:sy1, :, 0])
        g_a = np.ascontiguousarray(f32[sy0:sy1, :, 1])
        g_b = np.ascontiguousarray(f32[sy0:sy1, :, 2])
        tmp = np.empty_like(g_l)
        for j in range(tang):
            k = _nhan(j)
            cv2.sepFilter2D(g_l, -1, k, k, dst=tmp, borderType=cv2.BORDER_REFLECT_101)
            cv2.subtract(g_l, tmp, dst=g_l)
            if r0 < dy1:
                mau_l[j].append(np.abs(g_l[r0:dy1:buoc, ::buoc]).ravel())
            g_l[:] = tmp
            for g_c, dich in ((g_a, mau_a), (g_b, mau_b)):
                cv2.sepFilter2D(g_c, -1, k, k, dst=tmp, borderType=cv2.BORDER_REFLECT_101)
                cv2.subtract(g_c, tmp, dst=g_c)
                if r0 < dy1:
                    dich[j].append(np.abs(g_c[r0:dy1:buoc, ::buoc]).ravel())
                g_c[:] = tmp
        del g_l, g_a, g_b, tmp

    sig_l = [float(np.median(np.concatenate(s))) / _MAD_SIGMA if s else 0.0 for s in mau_l]
    sig_a = [float(np.median(np.concatenate(s))) / _MAD_SIGMA if s else 0.0 for s in mau_a]
    sig_b = [float(np.median(np.concatenate(s))) / _MAD_SIGMA if s else 0.0 for s in mau_b]
    del mau_l, mau_a, mau_b

    # Lượt 2: co ngót và cộng dồn từng dải vào `out[y0:y1]` bằng đúng σ toàn cục.
    for y0 in range(0, h, dai_h):
        y1 = min(h, y0 + dai_h)
        sy0 = max(0, y0 - pad)
        sy1 = min(h, y1 + pad)
        dy0, dy1 = y0 - sy0, y1 - sy0
        sh = sy1 - sy0
        g_l = np.ascontiguousarray(f32[sy0:sy1, :, 0])
        g_ab = [np.ascontiguousarray(f32[sy0:sy1, :, 1]), np.ascontiguousarray(f32[sy0:sy1, :, 2])]
        acc = [np.zeros((sh, w), dtype=np.float32), np.zeros((sh, w), dtype=np.float32)]
        tmp = np.empty((sh, w), dtype=np.float32)
        for j in range(tang):
            k = _nhan(j)
            cv2.sepFilter2D(g_l, -1, k, k, dst=tmp, borderType=cv2.BORDER_REFLECT_101)
            cv2.subtract(g_l, tmp, dst=g_l)
            s_l = sig_l[j]
            if s_l > 0.0:
                cv2.multiply(g_l, g_l, dst=g_l, scale=-1.0 / (k_l * s_l * s_l))
                e_l = g_l
            else:
                e_l = None
            next_l = tmp.copy() if j + 1 < tang else None
            for i, s_c in ((0, sig_a[j]), (1, sig_b[j])):
                cv2.sepFilter2D(g_ab[i], -1, k, k, dst=tmp, borderType=cv2.BORDER_REFLECT_101)
                cv2.subtract(g_ab[i], tmp, dst=g_ab[i])
                if s_c <= 0.0 or t2 <= 0.0:
                    acc[i] += g_ab[i]
                else:
                    giu = _he_so_giu(g_ab[i], 1.0 / (t2 * s_c * s_c), e_l)
                    np.multiply(giu, g_ab[i], out=giu)
                    acc[i] += giu
                    del giu
                g_ab[i][:] = tmp
            g_l = next_l
        out[y0:y1, :, 0] = g_ab[0][dy0:dy1] + acc[0][dy0:dy1]
        out[y0:y1, :, 1] = g_ab[1][dy0:dy1] + acc[1][dy0:dy1]
        del g_l, g_ab, acc, tmp
    if dst is not None and out is not dst:
        dst[...] = out
        return dst
    return out


def chroma_wavelet(lab: np.ndarray, strength: float, detail: float,
                   *, dst: "np.ndarray | None" = None) -> np.ndarray:
    """
    Khử nhiễu kênh a*/b* bằng à trous + co ngót theo MAD từng tầng, bảo vệ theo cạnh luma.

    `lab` float32 (h, w, 3) theo thang `core.to_lab` (L 0..100, a/b quanh ±128). `strength`, `detail` đã
    chuẩn hoá 0..1 (`core.norm`). Trả mảng MỚI (h, w, 2) — hoặc ghi thẳng vào `dst` nếu truyền vào —
    cùng thang Lab. `noise.reduce` lo phần ghép vào ảnh (cùng lối `bgr + Δ` của nhánh guided).
    """
    h, w = int(lab.shape[0]), int(lab.shape[1])
    tang = so_tang(lab.shape)
    t2 = (T_MAX * float(strength)) ** 2
    k_l = K_LUMA_REF * 4.0 ** (1.0 - 2.0 * float(detail))
    buoc = max(1, min(h, w) // 128)
    f32 = lab if lab.dtype == np.float32 else lab.astype(np.float32)
    if h * w > _TILE_NGUONG_PX:
        return _chroma_wavelet_theo_dai(f32, tang, t2, k_l, buoc, dst=dst)
    return _chroma_wavelet_mot_luot(f32, tang, t2, k_l, buoc, dst=dst)


# =================================================================================================
# KHỬ ĐIỂM XUNG
# =================================================================================================

#: σ của ảnh mờ quy chiếu và bán kính cửa sổ láng giềng, ở 1600 px; nhân theo tỉ lệ cạnh dài (luật chung).
#: 2 px ở khung xem là mức của RawTherapee (`max(2, thresh − 1)` và cửa sổ 5×5).
XUNG_SIGMA_REF = 2.0
XUNG_R_REF = 2

#: Pixel là XUNG khi độ lệch ΔE của nó so với ảnh mờ vượt k × độ lệch TRUNG BÌNH của các láng giềng
#: trong cửa sổ (trừ chính nó). `impulse` → k tuyến tính: 0⁺ ⇒ K_MAX, 100 ⇒ K_MIN.
#:
#: CHỐT BẰNG ĐO (`bench/do_nr_wavelet.py --xung`, 24/09) trên 6 ảnh R5m2 SẠCH thu 1600 px (số pixel bị
#: coi là xung — cái giá phải trả trên ảnh không có xung nào) và trên ảnh nhiễu tổng hợp có 300 xung một
#: kênh ở vùng TỐI (tỉ lệ bắt; xung «mạnh» lệch 0,35–0,8 · «yếu» 0,12–0,3; nhiễu nhẹ … nặng):
#:     impulse 30  →  36–198 px sạch bị chạm         · mạnh 100% … 82%  · yếu 80% … 6%
#:     impulse 60  →  482–1 202 px (≤ 0,07%)         · mạnh 100% … 95%  · yếu 92% … 23%
#:     impulse 100 →  12–30 nghìn px (≤ 1,8%)        · mạnh 100%        · yếu 99% … 76%
#: K_MIN 1,5 (gần mức 1 của RT) chạm 2,1–6,0% pixel ảnh sạch ở cuối thanh — vân vải, sợi tóc — so với
#: 0,7–1,8% ở K_MIN 2, nên sàn là 2.
XUNG_K_MAX, XUNG_K_MIN = 6.0, 2.0

#: Sàn tuyệt đối, ΔE76: lệch dưới mức này không bao giờ là xung — vùng phẳng tuyệt đối (nền trơn, vùng cháy)
#: có láng giềng lệch ~0 nên phép so tỉ lệ ở trên thành «0 > k·0» mong manh. 4 ΔE ≈ ngưỡng thấy được.
XUNG_E_MIN = 4.0

_MOT_BA = np.ones((1, 3), dtype=np.float32)


def _xung_hinh_hoc(shape) -> tuple[float, int]:
    """(σ ảnh mờ, bán kính cửa sổ) theo tỉ lệ cạnh dài so với 1600 px."""
    tl = float(max(int(shape[0]), int(shape[1]))) / TANG_REF_PX
    return max(1.0, XUNG_SIGMA_REF * tl), max(XUNG_R_REF, int(round(XUNG_R_REF * tl)))


def impulse_mask(lab: np.ndarray, strength: float) -> np.ndarray:
    """
    Mặt nạ bool (h, w) các pixel XUNG. Tham khảo `impulse_denoise.cc` (RawTherapee, GPL-3), viết lại:

      · RT đo lệch trên RIÊNG kênh L; ở đây đo ΔE (L, a, b cùng lúc) — pixel nóng của cảm biến hay lệch
        MỘT kênh màu (đỏ/lam), lệch sáng của nó nhỏ hơn hẳn lệch màu.
      · RT cộng láng giềng bằng vòng lặp 5×5 cố định; ở đây `cv2.boxFilter(normalize=False)` — O(1) theo
        bán kính, nên cửa sổ lớn theo tỉ lệ ảnh ở khổ xuất không đắt hơn.
    """
    sigma, r = _xung_hinh_hoc(lab.shape)
    lp = cv2.GaussianBlur(lab, (0, 0), sigma, borderType=cv2.BORDER_REFLECT_101)
    d = cv2.subtract(lab, lp)
    del lp
    e = cv2.sqrt(cv2.transform(cv2.multiply(d, d), _MOT_BA))
    del d
    n = (2 * r + 1) ** 2
    tong = cv2.boxFilter(e, -1, (2 * r + 1, 2 * r + 1), normalize=False,
                         borderType=cv2.BORDER_REFLECT_101)
    k = XUNG_K_MIN + (XUNG_K_MAX - XUNG_K_MIN) * (1.0 - float(strength))
    # e > k · (tổng − e)/(n − 1)  ⇔  e·(n − 1 + k) > k·tổng  — một phép so, không chia.
    return (e * np.float32(n - 1 + k) > tong * np.float32(k)) & (e > np.float32(XUNG_E_MIN))


def impulse(lab: np.ndarray, strength: float) -> np.ndarray:
    """
    Khử điểm xung. `lab` như `chroma_wavelet`. Trả CHÍNH `lab` khi không có pixel nào phải thay (người gọi
    so `is`), ngược lại một mảng MỚI trong đó mỗi pixel xung được thay bằng trung bình Gauss của các láng
    giềng KHÔNG xung (L, a, b cùng lúc). Pixel không xung giữ nguyên từng bit.

    Trung bình có trọng số của láng giềng sạch = hai phép Gauss (ảnh × mặt nạ sạch, và mặt nạ sạch) rồi
    chia; RT dùng trọng số 1/(ΔL² + ε) trong vòng lặp 5×5 cho từng xung. Một cụm xung to hơn cửa sổ không
    có láng giềng sạch nào (mẫu số ≈ 0) ⇒ để nguyên, không bịa màu. Làm TỪNG KÊNH và chỉ giữ lại giá trị ở
    pixel xung: ở 45 MP một mảng Lab ba kênh là 537 MB, hai bản ba kênh tạm (ảnh × mặt nạ, và kết quả lọc)
    là 1,07 GB đỉnh chỉ để đọc lấy vài nghìn điểm.
    """
    xung = impulse_mask(lab, strength)
    if not xung.any():
        return lab
    sigma, _ = _xung_hinh_hoc(lab.shape)
    sach = (~xung).astype(np.float32)
    mau = cv2.GaussianBlur(sach, (0, 0), sigma, borderType=cv2.BORDER_REFLECT_101)
    thay = xung & (mau > np.float32(1e-3))
    if not thay.any():
        return lab
    mau_thay = mau[thay]
    del mau
    out = lab.copy()
    for c in range(3):
        tu = cv2.GaussianBlur(np.ascontiguousarray(lab[:, :, c]) * sach, (0, 0), sigma,
                              borderType=cv2.BORDER_REFLECT_101)
        out[:, :, c][thay] = tu[thay] / mau_thay
    return out
