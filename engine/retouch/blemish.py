"""
Dò và xoá khuyết điểm — mụn, tàn nhang, nốt ruồi.

=================================================================================================
VÌ SAO DÒ RỒI MỚI XOÁ, THAY VÌ LÀM MỊN CẢ MẶT
=================================================================================================
Cách rẻ tiền là bôi một lớp bilateral lên toàn bộ da: mụn biến mất, nhưng lỗ chân lông cũng
biến mất theo, và đó chính là thứ khiến ảnh trông như nhựa. Cách đúng — cách Evoto làm — là
TÌM RA từng đốm một, rồi chỉ vá đúng chỗ đó. Da giữa các đốm không bị động tới một pixel nào.

Bốn bước, và mỗi bước loại đi một loại dương tính giả:

    DoG           băng tần khuyết điểm trên CẢ BA trục Lab, ở NHIỀU thang, ngưỡng đo trên
                  chính vùng da của ảnh đang xử lý          → `_bandpass`
    hình học      loại vệt dài (nếp nhăn, sợi tóc rơi xuống mặt) bằng độ tròn
    độ nổi        loại BÓNG GIẢI PHẪU (nếp cánh mũi, nhân trung, mí, nếp cười) và nhiễu
                  thiếu sáng: khuyết điểm là một cái HỐ so với MỌI hướng của vành, còn bóng
                  là điểm uốn của một dốc lớn               → veto trong `_classify`
    Lab           tách mụn / tàn nhang / nốt ruồi bằng a*, b*, L*   → `_classify`

BƯỚC MỘT PHẢI NHÌN CẢ BA TRỤC, KHÔNG CHỈ ĐỘ SÁNG. Bản trước chỉ chạy DoG trên L* và hậu quả đo
được là: một vết đỏ phẳng (ΔL* = 0, a*+10) — dạng mụn thường gặp nhất sau khi nốt xẹp — KHÔNG
BAO GIỜ được phát hiện, ở mọi đường kính. Mụn viêm là tín hiệu huyết sắc tố; nó sống ở a*, và
nốt mụn mủ sống ở b*. Recall trên bộ tổn thương tổng hợp đi từ 15% lên 96% khi nhìn đủ ba trục,
đủ dải thang, với ngưỡng thích nghi. Xem `_bandpass`.

=================================================================================================
BƯỚC PHÂN LOẠI LÀ THỨ ĐÁNG GIÁ NHẤT Ở ĐÂY
=================================================================================================
Trong RGB thì mụn và tàn nhang đều là "đốm nâu đỏ", không tách được. Trong Lab thì chúng nằm
hai hướng khác nhau so với da xung quanh:

    mụn viêm     máu tụ dưới da   → a* (đỏ)  cao hơn hẳn, b* KHÔNG lên
    tàn nhang    melanin          → b* (vàng) cao hơn, a* gần như không đổi
    nốt ruồi     melanin đậm đặc  → L* thấp hơn hẳn VÀ có chữ ký melanin

Chữ "VÀ" ở dòng cuối là quan trọng. Chỉ "tối" thôi thì chưa phải nốt ruồi: bản trước xếp mọi đốm
đủ tối vào 'mole', và vì 'mole' mặc định không xoá nên một nốt mụn viêm đủ tối thành ra KHÔNG
CHẠM TỚI ĐƯỢC ở bất kỳ giá trị thanh trượt nào. Xem `_classify`.

Nhờ tách được như vậy mới có HAI thanh trượt riêng: người mẫu muốn giữ tàn nhang nhưng xoá mụn
là yêu cầu rất thường gặp, và một slider duy nhất không phục vụ nổi.

NỐT RUỒI MẶC ĐỊNH KHÔNG XOÁ. Nốt ruồi là đặc điểm nhận diện của một con người; xoá nó mà không
hỏi là ra quyết định thay họ. `p.remove_moles` mặc định False, và phải người dùng tự bật.

=================================================================================================
XOÁ Ở LỚP LOW-FREQUENCY
=================================================================================================
`cv2.inpaint` vá được màu nhưng nó bịa ra kết cấu — vùng vá luôn mịn hơn da thật xung quanh, và
một đốm mịn phẳng nằm giữa vùng da có lỗ chân lông thì lộ y như chính cái mụn. Nên ở đây tách
tần số trước, CHỈ vá lớp low (màu), rồi cộng nguyên lớp high (kết cấu) trở lại. Kết quả: chỗ vừa
vá vẫn còn đủ lỗ chân lông của chính vùng da đó.

RANH GIỚI TÁCH LỚP LÀ `dog_large`, tức đỉnh của chính dải tần mà bộ dò gọi là khuyết điểm — chứ
KHÔNG phải `fs_radius` như bản trước. `fs_radius` = 0.045 IPD ≈ 2.8 mm nằm ngay giữa dải cỡ mụn,
nên mọi nốt to hơn thế rơi vào lớp high và `inpaint` không với tới. Đo được: nốt 3 mm kéo thanh
trượt hết cỡ chỉ mất 57% biên độ, mà chỗ vá vẫn còn một mảng mịn thấy được (kết cấu chỉ bằng
0.62 lần vùng da ngay cạnh). Đặt ranh giới ở `dog_large` cho 84% và 0.90. Xem `remove`.

Riêng nốt ruồi và mụn sưng có phần nổi ở lớp high; `blemish_high_suppress` giảm bớt phần đó,
nhưng chỉ giảm chứ không xoá — xoá sạch là quay về đúng vẻ nhựa vừa tránh được.
"""

from __future__ import annotations

import hashlib
import threading
import time
import weakref

import cv2
import numpy as np

from . import core, inpaint_lama, masks, nhip_keo
from .landmarks import Face


_LARGE_DIAMETER_MAX = 0.15
_LARGE_ROUNDNESS_MIN = 0.20

# --------------------------------------------------------------------------------------
# Núm CHƯA có trong tuning.py — xem báo cáo, cần thêm vào EngineTuning
#
# `_t` đọc từ tuning trước, chỉ rơi về giá trị dưới đây khi tuning chưa khai báo núm đó.
# Nhờ vậy thêm núm vào tuning.py là module này dùng ngay, không phải sửa một dòng nào.
# --------------------------------------------------------------------------------------

_FALLBACK = {
    # IPD chuẩn để CHẠY BƯỚC DÒ. Xem giải thích dài ở `detect`. Đơn vị: pixel — và đây là núm
    # duy nhất trong module tính bằng pixel một cách có chủ ý, vì nó định nghĩa chính cái
    # thang mà mọi thứ khác quy về.
    "detect_ipd": 320.0,
    # Vành so màu, nhân với bán kính đốm: bắt đầu ở `blob_ring_in`, kết thúc ở `blob_ring_out`.
    # Không cho vành bắt đầu sát đốm (1.9r): đo trên bốn ảnh mẫu thì ở 1.9r vành vẫn nằm trong
    # quầng mờ của chính cái đốm, và chênh lệch màu đo được tụt đi chừng một phần ba.
    "blob_ring_in": 2.5,
    "blob_ring_out": 4.5,
    # Ngưỡng b* để gọi là tàn nhang. Dưới ngưỡng này mà a* cũng không cao thì chỉ là đốm
    # tối chung chung, không quy được về melanin.
    "freckle_b_bias": 1.8,
    # Đốm phải nổi hơn ĐỘ GỢN CỦA CHÍNH VÙNG DA quanh nó bao nhiêu lần thì mới tính. Xem
    # giải thích dài ở `_classify`. Đây là núm đáng vặn nhất trong nhóm này.
    "blob_snr": 1.5,
    # Phần kết cấu bị hạ ở lớp high bên trong đốm. 0 = giữ nguyên bề mặt sần của nốt ruồi.
    "blemish_high_suppress": 0.55,

    # ── Dò đa tầng ──────────────────────────────────────────────────────────────────────
    # Số tầng DoG. Dải tầng KHÔNG phải núm riêng: nó suy ra từ `blob_min`/`blob_max` — hai núm
    # vốn đã khai báo "đốm to nhỏ cỡ nào thì tính là khuyết điểm". Xem `_bandpass`.
    "blob_scales": 3.0,

    # ── Ngưỡng dò, phần THÍCH NGHI ──────────────────────────────────────────────────────
    # Đây là chỗ thay thế hằng số `blob_contrast = 0.020`. Cùng một nốt mụn trên da sẫm màu cho
    # ΔL* nhỏ hơn hẳn (dải L* bị nén ở vùng tối), và cùng một máy ở ISO 3200 cho nền nhiễu gấp
    # mấy lần ISO 100 — một ngưỡng tuyệt đối sai ở CẢ HAI hướng. Ngưỡng ở đây là bội số của ĐỘ
    # GỢN BĂNG TẦN ĐO ĐƯỢC trên chính vùng da của ảnh đang xử lý. `blob_contrast` không bị bỏ
    # đi, nó trở thành ĐỘ NHẠY TƯƠNG ĐỐI (xem `blob_contrast_ref`).
    #
    # 6.0 KHÔNG phải con số đọc ra từ bốn ảnh mẫu, nó là một phát biểu về TỈ LỆ BÁO ĐỘNG GIẢ,
    # cộng một phép đổi đơn vị:
    #
    #   · Đáp ứng DoG trơn ở thang σ, nên số "ô phân giải độc lập" trên vùng da chỉ cỡ
    #     diện_tích/(2πσ²) — ở IPD dò 320 px là chừng 700–2400 ô tuỳ tầng. Muốn cả khuôn mặt
    #     chỉ có dưới một cụm nhiễu vượt ngưỡng thì xác suất mỗi ô phải dưới ~1/1000, và với
    #     biến chi 3 bậc tự do (ba trục Lab) mốc đó rơi vào 3.4–3.6 lần σ CỦA MỘT TRỤC.
    #   · Thống kê so sánh ở `_bandpass` đã TRẮNG HOÁ từng trục, tức mỗi trục chia cho σ riêng
    #     của nó. Với ba trục nhiễu ngang nhau, z trắng hoá lớn hơn z gộp đúng √3 lần. Nên
    #     3.46 × √3 = 6.0. Không có gì mới ở đây ngoài đơn vị.
    #
    # Đo lại đường đánh đổi trên bốn ảnh mẫu để đối chiếu (recall trên bộ tổn thương tổng hợp /
    # số đốm dò được trên ảnh KHÔNG sửa gì — bản gốc dò được 130):
    #     k = 4.5 → 92% / 230      k = 5.5 → 95% / 154      k = 6.5 → 94% / 114
    #     k = 5.0 → 93% / 193      k = 6.0 → 94% / 131
    # Đường này rất phẳng từ 5.5 tới 6.5, tức lựa chọn không nhạy — đúng dấu hiệu của một mốc
    # rút ra từ thống kê chứ không phải một mốc vặn cho vừa mắt trên một buổi chụp.
    "blob_sigma_k": 6.0,
    # Sàn tuyệt đối, đơn vị ΔE của CIELAB. 1.0 ΔE là ngưỡng vừa-đủ-thấy mà chính CIELAB được
    # thiết kế để bằng — tức là một hằng số của KHÔNG GIAN MÀU, không phải của buổi chụp này.
    # Nó chỉ có tác dụng trên ảnh đã khử nhiễu mạnh (σ ≈ 0): thiếu nó thì ngưỡng thích nghi tụt
    # về 0 và từng lỗ chân lông thành "khuyết điểm".
    "blob_dE_floor": 1.0,
    # Giá trị MẶC ĐỊNH của núm `blob_contrast` trong tuning.py. Tỉ số `blob_contrast/ref` là độ
    # nhạy tương đối: đúng 1.0 khi núm để nguyên, 0.5 khi người dựng preset hạ núm xuống một
    # nửa. Nhờ vậy núm cũ vẫn điều khiển được bộ dò mới mà không mang theo giá trị tuyệt đối.
    "blob_contrast_ref": 0.020,
    # Sàn của độ gợn Lab đo trên vành, đơn vị Lab. Suy từ ĐỘ SÂU BIT: một bước mã 8-bit của sRGB
    # quanh L*≈70 đổi chừng 0.3 L*, nên dưới mức đó "độ gợn" chỉ là lượng tử hoá. Không có sàn
    # thì một vành da cực phẳng cho mad ≈ 0 và tỉ số tín/gợn nổ ra vô cực.
    "lab_quant": 0.3,
    # Lõi phải sáng hơn vành bao nhiêu LẦN độ gợn của chính vành thì mới tính là mủ. So với
    # `mad` chứ không so với một mốc L* tuyệt đối — đó là điều làm nó đúng trên mọi tông da.
    # Thấp quá thì bóng dầu và vệt sáng bị gọi là mụn; cao quá thì đầu trắng nhạt bị bỏ sót.
    "pustule_lift": 2.0,
    # Bao nhiêu lần "phần a* mà riêng phép chuẩn hoá độ sáng có thể bịa ra" thì mới tin là máu.
    # Xem `_classify`. Đây là thứ giữ cho nốt ruồi thật không bị gọi thành mụn.
    # Tỉ lệ d_a/d_b tối thiểu để tin là HEMOGLOBIN chứ không phải melanin. Đo được: hemoglobin
    # nằm 2.47–4.11 và melanin nằm 0.82–0.92 qua dải tông da L*42–L*74, nên 1.5 nằm giữa hai
    # dải với biên rộng cả hai phía. Hạ xuống thì nốt ruồi nâu bị xoá; nâng lên thì mụn viêm sẫm
    # bị khoá lại.
    "haem_ratio": 1.5,
    # ĐỘ NỔI tối thiểu (L*) của lõi so với CUNG TỐI NHẤT của vành — xem `_disc_stats` và veto
    # trong `_classify`. 0.0 nghĩa là "lõi phải là một cực tiểu thật sự so với mọi hướng của
    # vành". Đo trên hai ảnh mẫu tàn nhang (demo_train_19/17): đốm thật nằm +3.5..+7.8, còn
    # bóng cánh mũi / sống mũi / nhân trung / mí và vật che nằm −8.0..+3.1 — hai phân bố chỉ
    # chờm nhau ở đúng dải 0..+3 nơi cả đốm mờ thật lẫn bóng nhẹ cùng sống, nên 0.0 là mốc
    # DUY NHẤT không phải nếm: nó chỉ loại thứ KHÔNG tối hơn được cả hướng sáng nhất quanh nó.
    "blob_prominence": 0.0,
}


def _t(t, name: str) -> float:
    return float(getattr(t, name, _FALLBACK[name]))


def _sigma(ipd: float, k: float, minimum: float = 0.6) -> float:
    """
    Hệ số theo-IPD → SIGMA Gaussian (float), khác `core.px` vốn trả kernel lẻ.

    Vì sao không dùng `core.px` ở đây: `dog_small` mặc định 0.004, trên proxy IPD 190px ra 0.76
    và `px` làm tròn thành kernel 1 — tức là KHÔNG làm mờ gì cả. Cũng núm đó ở ảnh gốc IPD 650px
    ra 2.6 → kernel 3, có làm mờ. Hai độ phân giải cho hai kết quả khác nhau, đúng cái quy ước
    số 2 cấm. Giữ sigma ở dạng float rồi để OpenCV tự suy kernel thì tỉ lệ theo IPD đúng tuyệt
    đối ở mọi cỡ ảnh.
    """
    return max(float(minimum), float(ipd) * float(k))


def _gauss(img: np.ndarray, sigma: float) -> np.ndarray:
    return cv2.GaussianBlur(img, (0, 0), sigma, borderType=cv2.BORDER_REPLICATE)


#: σ (pixel) tối thiểu phải CÒN LẠI sau mỗi lần giảm mẫu. 1.6 là mốc quen thuộc của scale-space
#: (SIFT dùng đúng số này): dưới đó việc lấy mẫu lại bắt đầu gập tần số cao xuống dải đang đo.
#: Không phải con số đo từ ảnh nào — nó là điều kiện Nyquist của chính phép giảm mẫu.
_OCTAVE = 1.6


def _octave_for(sigma: float) -> int:
    """Hệ số giảm mẫu lớn nhất còn giữ được σ ≥ `_OCTAVE` pixel sau khi giảm."""
    n = int(np.floor(np.log2(max(float(sigma) / _OCTAVE, 1.0))))
    return 1 << max(0, min(n, 3))


def _ladder(img: np.ndarray, sigmas, want) -> list[tuple[np.ndarray, int]]:
    """
    Chuỗi ảnh mờ dần theo scale-space — mỗi bậc chỉ mờ THÊM, không mờ lại từ ảnh gốc, và HẠ ĐỘ
    PHÂN GIẢI khi bậc đã đủ mờ để nửa số pixel là dư thừa.

    Tính chất bán nhóm của Gaussian: G(σ₁) ∘ G(σ₂) = G(√(σ₁²+σ₂²)). Nên bậc thứ n chỉ tốn một
    lần mờ với sigma phụ trội √(σₙ² − σₙ₋₁²), nhỏ hơn hẳn σₙ. Cộng thêm việc `img` là mảng BA
    KÊNH nên OpenCV mờ cả ba trong một lần gọi. Đo trên bốn ảnh mẫu ở khổ dò: dựng đủ 6 bậc kiểu
    này tốn 13.5–47 ms, còn gọi riêng từng kênh và mờ lại từ ảnh gốc ở mỗi bậc tốn 28–97 ms.

    VÌ SAO PHẢI GIẢM MẪU, VÀ VÌ SAO KHÔNG PHẢI ĐỂ "CHO NHANH HƠN MỘT CHÚT". Một lần
    `GaussianBlur` σ = 12 trên ảnh ba kênh cỡ ảnh dò tốn 8 ms ở bề rộng 984 px nhưng 40–134 ms ở
    bề rộng 918 px — cùng máy, cùng số pixel gần bằng nhau, chênh nhau tới mười sáu lần. Đó là
    xung đột tập hợp cache ở bước lọc dọc, và bề rộng ảnh dò thì phụ thuộc vào khuôn mặt nằm đâu
    trong khung, tức là NGẪU NHIÊN theo từng ảnh. Vá bằng cách đệm bề rộng cho "đẹp" là hiệu
    chỉnh theo đúng một con chip. Giảm mẫu thì không: nó bỏ đi số pixel vốn đã không mang thông
    tin, nên vừa nhanh hơn vừa kéo σ lớn nhất phải chạy xuống dưới ngưỡng gây bệnh.

    `want[i]` là hệ số giảm mẫu MONG MUỐN ở bậc i, do bên gọi tính từ σ nhỏ của tầng dùng bậc đó.
    Chuỗi chỉ giảm chứ không tăng lại, nên `want` phải không giảm dần.
    """
    out: list[tuple[np.ndarray, int]] = []
    cur = img
    dec = 1
    prev = 0.0
    for s, w in zip(sigmas, want):
        while dec < int(w) and min(cur.shape[:2]) >= 64:
            # INTER_AREA (trung bình ô 2×2) tự nó là bộ lọc chống răng cưa; nó cộng thêm chừng
            # σ = 0.58 px vào lớp mờ đang có, tức dưới 2% khi bậc đã ở σ ≥ 3.2 px.
            cur = cv2.resize(cur, (cur.shape[1] // 2, cur.shape[0] // 2),
                             interpolation=cv2.INTER_AREA)
            dec *= 2
        s = float(s)
        d2 = s * s - prev * prev
        if d2 > 1e-4:
            cur = _gauss(cur, float(np.sqrt(d2)) / dec)
            prev = s
        out.append((cur, dec))
    return out


# --------------------------------------------------------------------------------------
# Dò
# --------------------------------------------------------------------------------------


#: Vector cộng ba kênh — `cv2.transform` với ma trận 1×3 nhanh gấp 2.5 lần `a[:,:,0]+a[:,:,1]+…`
#: và gấp 9 lần `np.einsum`, vì nó chạy SIMD trên bộ nhớ liên tục. Đo trên 1133×1003×3:
#: 0.42 ms / 1.05 ms / 3.85 ms.
_SUM3 = np.ones((1, 3), np.float32)


def _bandpass(lab: np.ndarray, skin: np.ndarray, ipd: float, t):
    """
    Đáp ứng băng tần của khuyết điểm — ĐA KÊNH, ĐA TẦNG — kèm ngưỡng tự đo trên chính ảnh này.

    Trả `(mag, hit)`: `mag` là biên độ tính bằng ΔE/100 (cùng thang với `blob_contrast` cũ, để
    `score` giữ nguyên ý nghĩa), `hit` là mặt nạ đã qua cả hai cổng ngưỡng.

    =====================================================================================
    VÌ SAO PHẢI CÓ a* — VÀ b* — CHỨ KHÔNG CHỈ ĐỘ SÁNG
    =====================================================================================
    Bản cũ chỉ chạy DoG trên L*. Quét một nốt tổng hợp 2.5 mm trên da má thật cắt từ bốn ảnh
    mẫu: ở dL* = 0 và −1 nó TRƯỢT ở mọi mức a* từ 0 tới +20 — tức "vết đỏ phẳng", dạng mụn phổ
    biến nhất sau khi nốt xẹp, không bao giờ được dò ra. Với nốt dL* = −2 / a* +12, đỉnh DoG
    trên L* là 0.0131 (dưới ngưỡng, 0 pixel lọt) trong khi đỉnh DoG trên a* là 0.0647 — gấp
    4.9 lần, ở đúng kênh mà code không hề nhìn.

    Đó không phải chuyện ngưỡng đặt sai mà là chuyện SINH LÝ: mụn viêm là tín hiệu HUYẾT SẮC
    TỐ. Haemoglobin hấp thụ chọn lọc ở vùng lục-lam nên nó đẩy a* lên mạnh và có thể gần như
    không đụng tới độ sáng. Melanin thì đẩy cả a* lẫn b* và hạ L*. Nốt mụn mủ lại có lõi vàng
    trắng: L* TĂNG, b* tăng mạnh. Ba loại đó chỉ có đúng một mẫu số chung — chúng là một chỗ
    LỆCH MÀU CỤC BỘ so với da xung quanh, theo hướng tối hơn / đỏ hơn / vàng hơn.

    Nên đáp ứng ở đây là chuẩn Euclid của ba phần lệch đó, tức phần ΔE nằm trong đúng góc phần
    tám của khuyết điểm. Hướng ngược lại (sáng hơn, xanh lục hơn, xanh lam hơn) CỐ Ý bỏ qua:
    đó là bóng dầu, là catchlight, là mạch máu ánh xanh — mỗi thứ đã có bước riêng lo, và bắt
    chúng ở đây là biến bộ xoá mụn thành bộ xoá highlight.

    =====================================================================================
    DẢI TẦNG SUY TỪ `dog_large`/`blob_max`, KHÔNG PHẢI TỪ MỘT SIGMA DUY NHẤT
    =====================================================================================
    Bản cũ dùng đúng MỘT tầng, σ_lớn = 0.014·IPD — ở IPD dò 320 px là 4.48 px, khớp với đốm
    đường kính ~1.5 mm, trong khi mụn thật 2–5 mm. Hậu quả đo được: để tâm đốm vượt ngưỡng cần
    sâu 2.8 L* ở 1.5 mm nhưng 11.1 L* ở 4 mm và 27.8 L* ở 5 mm; và trên ~3 mm thì vùng vượt
    ngưỡng là một VÀNH KHUYÊN chứ không phải đĩa, nên bộ lọc độ tròn (0.211 so với cổng 0.45)
    vứt nốt đi ngay sau đó.

    σ_lớn cần lớn tới đâu thì suy được bằng giấy bút, không cần dò. Với đĩa bán kính R sâu D,
    đáp ứng tại TÂM bằng  D·[exp(−R²/2σ_lớn²) − exp(−R²/2σ_nhỏ²)]  ≈ D·exp(−R²/2σ_lớn²) khi
    σ_nhỏ ≪ R. Hàm đó KHÔNG có đỉnh theo σ — nó tăng đơn điệu rồi bão hoà về D. Nên mốc hợp lý
    là σ_lớn ≈ R: ở đó đáp ứng đạt 61% D, còn ở σ = R/√2 (mốc chọn-thang cổ điển của LoG, vốn
    dành cho bộ lọc HẸP chứ không phải DoG tỉ số 3.5 như ở đây) chỉ đạt 37%. Đo lại đúng chỗ
    này: nốt 4.5 mm dL*−4/b*+4 cho z = 3.06 ở σ_lớn = 8.49 nhưng 3.9 ở σ_lớn = 12.

    Vậy dải tầng chạy từ `dog_large` (giữ nguyên hành vi cũ ở đầu nhỏ) lên tới R_max, với
    R_max = 0.5·`blob_max`·IPD — tức chính cái núm đã khai báo "đốm to tới đâu thì còn tính là
    khuyết điểm". Studio nào chỉnh `blob_max` là dải tầng đi theo, không phải vặn tay hai núm
    cho khớp nhau, và không có con số nào ở đây được đọc ra từ bốn ảnh mẫu.

    Tỉ số σ_lớn/σ_nhỏ giữ nguyên bằng `dog_large/dog_small` ở mọi tầng, để hình dạng bộ lọc tự
    đồng dạng theo thang — nếu dùng chung một σ_nhỏ thì tầng lớn có dải thông rộng gấp bảy lần
    tầng nhỏ và nhiễu tần cao lọt vào đúng tầng cần sạch nhất.

    =====================================================================================
    HAI CỔNG NGƯỠNG GỘP THÀNH MỘT SỐ VÔ HƯỚNG MỖI TẦNG
    =====================================================================================
    Cổng theo z (bội số độ gợn) và cổng theo ΔE (sàn tuyệt đối) đều so với một hằng số của
    tầng, nên so BÌNH PHƯƠNG là tương đương mà bỏ được phép căn trên mảng đầy đủ. Cùng với việc
    dùng `cv2` thay `numpy` cho mọi phép trên mảng lớn (`np.einsum` 3.85 ms → `cv2.transform`
    0.42 ms; `np.maximum` tại chỗ 1.74 ms → `cv2.max` 0.55 ms, đo trên 1133×1003×3), hàm này
    chạy 37–69 ms trên bốn ảnh mẫu. Bước dò vốn nằm trên đường đi của MỖI lần kéo thanh trượt,
    nên phần còn lại được xử bằng bộ nhớ đệm theo ảnh — xem `_detect_cached`.
    """
    # Ba kênh trong MỘT mảng, và đã đảo dấu a*/b* để "khuyết điểm ⇒ giá trị THẤP" ở cả ba —
    # nhờ vậy dùng chung đúng một công thức DoG (mờ nhiều − mờ ít) cho cả ba, phần dương của nó
    # luôn là bằng chứng, và OpenCV mờ cả ba kênh trong một lần gọi.
    # Nhân 0.01 để a*/b* về cùng thang với L*/100: trong CIELAB ba trục vốn cân bằng nhau theo
    # thiết kế, nên cộng chúng theo Euclid ở cùng hệ số chính là tính ΔE.
    cha = lab * np.array([0.01, -0.01, -0.01], np.float32)

    ratio = float(t.dog_large) / max(float(t.dog_small), 1e-6)
    ratio = float(min(max(ratio, 1.3), 8.0))
    s_lo = _sigma(ipd, float(t.dog_large))
    s_hi = max(s_lo, 0.5 * float(t.blob_max) * float(ipd))
    n = max(1, int(round(_t(t, "blob_scales"))))
    larges = ([s_lo] if (n == 1 or s_hi <= s_lo * 1.05)
              else list(np.geomspace(s_lo, s_hi, n)))

    smalls = [max(L / ratio, 0.6) for L in larges]

    # Độ phân giải làm việc CỦA TỪNG TẦNG: tầng nào có σ nhỏ đủ lớn thì cả tầng ấy chạy trên ảnh
    # đã giảm mẫu, vì lúc đó nửa số pixel không còn mang thông tin nào (xem `_ladder`). Bản đồ
    # kết quả được phóng lại về khổ đầy đủ ở cuối vòng lặp.
    #
    # Chỉ làm được khi MỌI σ nhỏ đều dưới MỌI σ lớn — đúng với mặc định (tỉ số 3.5 rộng hơn dải
    # tầng 2.68) nhưng không đúng nếu ai đó siết `dog_large/dog_small` lại rất hẹp. Lúc ấy lùi
    # về chạy toàn bộ ở khổ đầy đủ: chậm hơn, vẫn đúng.
    decs = ([_octave_for(s) for s in smalls]
            if (larges and max(smalls) < min(larges)) else [1] * len(larges))

    sig = sorted({round(v, 4) for v in (smalls + larges)})
    idx = {v: i for i, v in enumerate(sig)}
    want = [1] * len(sig)
    for L, d in zip(larges, decs):
        i = idx[round(L, 4)]
        want[i] = max(want[i], d)
    for i in range(1, len(want)):        # chuỗi chỉ được giảm mẫu, không tăng lại
        want[i] = max(want[i], want[i - 1])
    lad = _ladder(cha, sig, want)

    # `blob_contrast` không còn là ngưỡng tuyệt đối mà là ĐỘ NHẠY TƯƠNG ĐỐI — đúng 1.0 ở giá trị
    # mặc định của chính nó — nên núm cũ trong Control Center vẫn điều khiển đúng chiều.
    sens = float(t.blob_contrast) / max(_t(t, "blob_contrast_ref"), 1e-6)
    z2 = (_t(t, "blob_sigma_k") * sens) ** 2
    e2 = (_t(t, "blob_dE_floor") * 0.01 * sens) ** 2

    full = (skin.shape[1], skin.shape[0])
    samp = _skin_samples(skin)
    best = None      # mag² lớn nhất qua các tầng, ở khổ đầy đủ
    hit = None
    for L, s_small, d in zip(larges, smalls, decs):
        hi, d_hi = lad[idx[round(L, 4)]]
        lo, d_lo = lad[idx[round(s_small, 4)]]
        if d_lo != d_hi:             # đưa bậc mịn hơn về đúng khổ của bậc thô hơn
            lo = cv2.resize(lo, (hi.shape[1], hi.shape[0]), interpolation=cv2.INTER_AREA)
        r = cv2.subtract(hi, lo)
        # Độ gợn của CHÍNH tầng này trên CHÍNH vùng da này, TỪNG TRỤC MỘT. Băng thông nên có
        # trung vị ~0, vậy trung vị trị tuyệt đối × 1.4826 là ước lượng σ bền với chính các đốm
        # đang tìm (đốm chiếm dưới 1% diện tích da, không kéo nổi trung vị).
        sd = _ripple(r, samp, max(d_hi, d_lo))
        cv2.max(r, 0.0, dst=r)       # chỉ giữ hướng KHUYẾT ĐIỂM: tối hơn / đỏ hơn / vàng hơn
        cv2.multiply(r, r, dst=r)

        # HAI phép cộng ba kênh, cho HAI câu hỏi khác nhau:
        #   m2 — biên độ ΔE² thật, để so với sàn tuyệt đối và để làm `score`.
        #   zz — cùng lượng đó nhưng mỗi trục đã CHIA CHO ĐỘ GỢN CỦA CHÍNH TRỤC ĐÓ.
        # Phải chia riêng từng trục chứ không chia chung một σ gộp: tàn nhang là tín hiệu gần
        # như thuần b*, và bắt nó vượt qua nền nhiễu CỦA CẢ BA trục là phạt nó √3 lần vô cớ. Đo
        # được: recall tàn nhang tổng hợp 3.5–5.0 mm là 24/64 khi dùng σ gộp, 47/64 khi tách.
        # Sàn 1e-6 chỉ để khỏi chia cho 0 (ảnh xám tuyệt đối có σ_a = σ_b = 0); thứ thật sự
        # chặn một trục "quá yên tĩnh" khỏi nhạy vô hạn là cổng ΔE ở dưới.
        m2 = cv2.transform(r, _SUM3)
        zz = cv2.transform(r, (1.0 / np.maximum(sd, 1e-6) ** 2).reshape(1, 3).astype(np.float32))
        if m2.shape[::-1] != full:
            m2 = cv2.resize(m2, full, interpolation=cv2.INTER_LINEAR)
            zz = cv2.resize(zz, full, interpolation=cv2.INTER_LINEAR)
        h = (zz > z2) & (m2 > e2)
        if best is None:
            best, hit = m2, h
        else:
            np.maximum(best, m2, out=best)
            np.logical_or(hit, h, out=hit)
    np.maximum(best, 0.0, out=best)      # nội suy tuyến tính có thể cho số âm cực nhỏ
    return np.sqrt(best, out=best), hit


#: Số mẫu tối đa dùng để ước lượng độ gợn. Trung vị là O(n); lấy toàn bộ 100k+ pixel da cho ba
#: tầng tốn 11 ms, còn ở 20 000 mẫu sai số ước lượng σ đã dưới 1% — đúng loại đánh đổi nên làm
#: khi hàm này nằm trên đường đi của mỗi lần kéo thanh trượt.
_RIPPLE_SAMPLES = 20000

#: Phần diện tích đĩa và vành BẮT BUỘC phải nằm trong mask da thì phép đo mới có nghĩa và phép
#: vá mới lấy được màu đúng. Xem giải thích dài ở `_disc_stats`.
_SKIN_PURE = 0.75

#: Sàn TUYỆT ĐỐI của phần da trên vành — dưới mức này thì "màu da xung quanh" không đo nổi và
#: đốm bị loại vô điều kiện, như cũ. Giữa sàn này và `_SKIN_PURE` là vùng "vành bẩn nhưng mẫu
#: da vẫn thừa" (nốt ruồi sát chân mày: vành 63% da nhưng 3 037 pixel da — trung vị trên mẫu
#: đó vững hơn nhiều so với mức tối thiểu 8 pixel vốn vẫn được chấp nhận ở vành sạch). Đốm
#: trong vùng đó KHÔNG được nới suông: nó phải qua thêm cổng độ-nổi (xem `_classify`) — một
#: điều kiện CHẶT HƠN thay thế, không phải một cái gate mở rộng.
_RING_SKIN_FRAC = 1.0 / 3.0

#: Số cung tối thiểu (trên 8) đo được trung vị L* thì "độ nổi so với cung tối nhất" mới có
#: nghĩa; mỗi cung cần tối thiểu 4 pixel da. Dưới mức đó `_disc_stats` trả prom = None và
#: `_classify` giữ nguyên hành vi cũ — không veto trên số liệu mỏng.
_SECTOR_MIN = 5


def _skin_samples(skin: np.ndarray):
    """Chỉ số của một mẫu thưa, ĐỀU, các pixel da — dùng lại cho cả ba tầng."""
    ys, xs = np.nonzero(skin > 0.5)
    if ys.size < 64:
        return None
    step = max(1, ys.size // _RIPPLE_SAMPLES)
    return (ys[::step], xs[::step])


def _ripple(r: np.ndarray, samp, dec: int) -> np.ndarray:
    """σ bền vững của TỪNG TRỤC, đo trên vùng da ở đúng độ phân giải của `r`."""
    if samp is None:
        return np.zeros(3, np.float64)
    ys, xs = samp
    if dec > 1:
        ys = np.minimum(ys // dec, r.shape[0] - 1)
        xs = np.minimum(xs // dec, r.shape[1] - 1)
    # `nan_to_num` không phải phòng xa suông: ngưỡng của cả tầng là MỘT số suy từ mẫu này, nên
    # đúng một pixel NaN lọt vào mẫu là ngưỡng thành NaN, mọi phép so trả False, và bộ dò IM
    # LẶNG không tìm thấy gì trên toàn ảnh. Chặn ở đây thì NaN chỉ hỏng đúng chỗ có NaN.
    v = np.median(np.abs(np.nan_to_num(r[ys, xs], nan=0.0, posinf=0.0, neginf=0.0)), axis=0)
    return v.astype(np.float64) * 1.4826


def _fill_holes(binary: np.ndarray) -> np.ndarray:
    """
    Lấp mọi lỗ KÍN bên trong vùng vượt ngưỡng, bất kể lỗ to nhỏ.

    Bản cũ dùng morphological close 3×3, và ghi chú của nó nói rõ mục đích là "khép lỗ do điểm
    sáng phản quang ở giữa nốt mụn" — nhưng kernel 3×3 chỉ bắc được qua lỗ RỘNG 1 PIXEL. Đo:
    nốt mụn mủ 2.5 mm có lõi trắng vàng cho lỗ đường kính 6–9 px ở IPD dò 320, tức close không
    chạm tới, vùng vượt ngưỡng ở lại dạng vành khuyên và độ tròn 0.21 vứt nó đi.

    Lấp theo cách này KHÔNG có hằng số kích thước nào: tràn từ biên ảnh vào, phần nền không tới
    được chính là lỗ. Nhờ vậy nó đúng với mọi cỡ nốt và mọi độ phân giải.
    """
    h, w = binary.shape
    inv = (binary == 0).astype(np.uint8)
    # Đệm một vòng nền quanh ảnh để chỗ vượt ngưỡng chạm mép ảnh vẫn có đường cho nước tràn.
    pad = cv2.copyMakeBorder(inv, 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=1)
    ff = np.zeros((h + 4, w + 4), np.uint8)
    cv2.floodFill(pad, ff, (0, 0), 2)
    holes = (pad[1:-1, 1:-1] == 1).astype(np.uint8)
    return binary | holes


def detect(bgr: np.ndarray, face: Face, t, mc) -> list[dict]:
    """
    Tìm mọi khuyết điểm trên da mặt.

    Trả về danh sách dict `{x, y, r, kind, score, large}`, toạ độ tính bằng PIXEL của ảnh truyền vào
    (không phải của vùng crop), `r` là bán kính đốm, `kind` ∈ {'acne','freckle','mole','spot'},
    `score` là biên độ tương phản DoG tại đỉnh đốm (0..1) — dùng để sắp xếp mức ưu tiên.

    Sắp theo `score` giảm dần: đốm rõ nhất đứng trước, để UI muốn hiển thị "20 đốm đáng chú ý
    nhất" thì chỉ việc cắt đầu danh sách.

    ---------------------------------------------------------------------------------------
    BƯỚC DÒ CHẠY Ở MỘT IPD CỐ ĐỊNH, KHÔNG PHẢI Ở ĐỘ PHÂN GIẢI CỦA ẢNH
    ---------------------------------------------------------------------------------------
    Quy tham số theo IPD là ĐIỀU KIỆN CẦN nhưng chưa đủ cho bước dò. Đo thử: cùng một ảnh, cùng
    preset, chạy ở ba cỡ 0.6× / 1.0× / 1.8× cho ra mật độ 0.99 / 4.72 / 12.62 đốm trên mỗi
    IPD² da — lệch tới mười hai lần, dù mọi bán kính đều đã theo IPD.

    Lý do là bước dò không chỉ phụ thuộc hình học mà còn phụ thuộc BĂNG TẦN NHIỄU, và cái đó
    không co giãn theo IPD: ảnh càng nhiều pixel thì nhiễu cảm biến càng mịn so với khuôn mặt,
    MAD trên vành càng nhỏ, càng nhiều đốm mờ lọt qua ngưỡng. Không núm nào sửa được, vì bản
    thân bài toán đã khác nhau ở hai độ phân giải.

    Cách sửa đúng là bỏ hẳn biến số đó đi: đưa vùng mặt về đúng `detect_ipd` pixel rồi mới dò.
    Khi ấy mọi ảnh — proxy 1600px hay bản gốc 5464px — đều được phân tích trên cùng một số
    pixel với cùng một băng tần nhiễu, nên ra cùng một danh sách đốm. Toạ độ và bán kính được
    quy ngược về pixel ảnh gốc ở cuối hàm, còn việc VÁ vẫn làm ở độ phân giải thật.

    Tiện thể, nó làm bước dò có chi phí CỐ ĐỊNH: dò trên ảnh 45 MP tốn đúng bằng dò trên proxy.
    """
    h, w = bgr.shape[:2]

    # Chỉ tính trên hộp quanh mặt. Ở ảnh gốc 45 MP khuôn mặt chiếm chừng 8% khung, và DoG trên
    # phông nền chỉ để rồi bị mask da vứt đi là phí 92% thời gian.
    ys, xs = masks.crop_box((h, w), face, pad=0.35)
    y0, x0 = ys.start, xs.start
    sub = bgr[ys, xs]
    skin = mc.skin[ys, xs]
    if sub.size == 0 or float(skin.max()) <= 0:
        return []

    # Đưa về IPD chuẩn. INTER_AREA khi thu nhỏ (lấy trung bình cả ô, đúng cách khử răng cưa),
    # INTER_LINEAR khi phóng to.
    scale = _t(t, "detect_ipd") / max(face.ipd, 1e-6)
    if abs(scale - 1.0) > 0.02:
        interp = cv2.INTER_AREA if scale < 1.0 else cv2.INTER_LINEAR
        nw = max(8, int(round(sub.shape[1] * scale)))
        nh = max(8, int(round(sub.shape[0] * scale)))
        sub = cv2.resize(sub, (nw, nh), interpolation=interp)
        skin = cv2.resize(skin, (nw, nh), interpolation=interp)
    else:
        scale = 1.0
    ipd = face.ipd * scale

    lab = core.to_lab(sub)

    # Băng tần khuyết điểm trên cả ba trục Lab, ở nhiều tầng thang, đã qua NGƯỠNG ĐO ĐƯỢC TRÊN
    # CHÍNH VÙNG DA CỦA ẢNH NÀY thay cho hằng số `blob_contrast` cũ. Xem `_bandpass`.
    dog, hit = _bandpass(lab, skin, ipd, t)

    binary = (hit & (skin > 0.5)).astype(np.uint8)
    if not binary.any():
        return []

    # Khép các chỗ ĐỨT của vành, rồi lấp các lỗ KÍN bên trong. Hai việc khác nhau: nốt mụn có
    # điểm sáng phản quang ở giữa cho một lỗ kín (lấp được bằng flood fill, không cần hằng số),
    # còn nốt bị nhiễu cắt rời thì cần close bắc qua. Kernel lấy theo `dog_large` — tức theo
    # đúng dải tần đang dò — chứ không theo `dog_small` như bản cũ: ở IPD dò 320 thì dog_small
    # cho kernel 1 và `minimum=3` phải cứu, nghĩa là con số thật sự đang chạy là hằng số 3 px
    # chứ không phải một tỉ lệ theo IPD.
    k = core.px(ipd, t.dog_large, minimum=3)
    binary = cv2.morphologyEx(
        binary, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    binary = _fill_holes(binary)

    d_min = ipd * float(t.blob_min)
    d_max = ipd * float(t.blob_max)
    d_large_max = ipd * _LARGE_DIAMETER_MAX
    a_min = np.pi * (d_min * 0.5) ** 2
    a_max = np.pi * (d_max * 0.5) ** 2
    a_large_max = np.pi * (d_large_max * 0.5) ** 2

    contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)

    out: list[dict] = []
    for c in contours:
        area = float(cv2.contourArea(c))
        if area < a_min or area > a_large_max:
            continue
        perim = float(cv2.arcLength(c, True))
        if perim <= 0:
            continue
        # Độ tròn đẳng chu: 1.0 cho hình tròn hoàn hảo, tiến về 0 khi vệt càng dài.
        # Đây là bộ lọc loại nếp nhăn và sợi tóc — chúng dài và mảnh, không tròn.
        roundness = 4.0 * np.pi * area / (perim * perim)
        if roundness < _LARGE_ROUNDNESS_MIN:
            continue
        standard_geometry = (
            area <= a_max and roundness >= float(t.blob_roundness)
        )

        m = cv2.moments(c)
        if m["m00"] <= 0:
            continue
        cx = m["m10"] / m["m00"]
        cy = m["m01"] / m["m00"]
        r = float(np.sqrt(area / np.pi))

        kind, score = _classify(lab, dog, skin, cx, cy, r, t)
        if kind is None:
            continue
        # Cổng nới chỉ dành cho bằng chứng sinh học rõ (đỏ/melanin). Mole và spot vẫn đi qua
        # cổng hình học cũ để không mở lại bóng mũi, chân tóc và rãnh giải phẫu.
        if not standard_geometry and kind not in {"acne", "freckle"}:
            continue
        # Quy ngược về pixel của ẢNH TRUYỀN VÀO.
        #
        # LỖI NỬA PIXEL: `cx / scale + x0` KHÔNG phải nghịch đảo của cv2.resize. OpenCV lấy mẫu
        # theo TÂM pixel, nên ánh xạ xuôi là  dst = (src + 0.5) * scale - 0.5,  và nghịch đảo
        # đúng là  src = (dst + 0.5) / scale - 0.5.  Bỏ qua hai số 0.5 đó thì tâm đốm lệch
        # (1/scale - 1)/2 pixel — ở scale 0.6 là 0.33px trên ảnh dò, nhưng quy về ảnh gốc
        # 44.8 MP thì thành vài pixel, đủ để vùng vá lệch khỏi cái đốm nó định xoá.
        out.append({"x": float((cx + 0.5) / scale - 0.5 + x0),
                    "y": float((cy + 0.5) / scale - 0.5 + y0),
                    "r": float(r / scale), "kind": kind, "score": float(score),
                    "large": bool(not standard_geometry)})

    out.sort(key=lambda s: -s["score"])
    return out


# --------------------------------------------------------------------------------------
# Nhớ kết quả dò theo từng ẢNH — quy ước số 3
# --------------------------------------------------------------------------------------
#
# Bước dò KHÔNG phụ thuộc một giá trị slider nào: nó chỉ đọc ảnh, khuôn mặt và bảng tuning. Theo
# đúng quy ước "việc phụ thuộc ảnh chạy MỘT LẦN", nó thuộc về `MaskCache`. Nhưng `pipeline.apply`
# gọi `remove()` KHÔNG kèm `spots`, nên hiện nó chạy lại mỗi khung hình khi kéo thanh trượt.
#
# Cách sạch nhất là pipeline dò một lần rồi truyền `spots` xuống — đã ghi vào phần bàn giao. Ở
# đây làm phần nằm trong tầm với: nhớ theo đúng ẢNH ĐÃ TRUYỀN VÀO, treo vào chính đối tượng
# MaskCache bằng một `WeakKeyDictionary` để không đụng vào `masks.py` và không giữ ảnh sống lâu
# hơn cache của nó.
#
# So sánh bằng `np.array_equal` chứ không phải một chữ ký băm: `remove` nhận ẢNH SAU bước
# `skintone.unify`, nên khi người dùng kéo thanh tông màu thì đầu vào ĐỔI THẬT và phải dò lại.
# Chữ ký lấy mẫu thưa có thể trùng nhau ở hai ảnh khác nhau, và kết quả sai kiểu đó — vá nhầm
# chỗ — sẽ rất khó truy. memcmp 4 MB tốn 0.4 ms, rẻ hơn 45 ms dò lại tới trăm lần.
_SPOT_CACHE: "weakref.WeakKeyDictionary" = weakref.WeakKeyDictionary()


def _tuning_sig(t) -> tuple:
    """Chữ ký của những núm mà `detect()` thật sự đọc. Đổi núm khác thì không cần dò lại."""
    names = ("dog_small", "dog_large", "detect_ipd", "blob_min", "blob_max",
             "blob_contrast", "blob_roundness", "blob_snr", "acne_a_min", "freckle_b_min",
             "mole_l_max", "blob_prominence")
    return tuple(getattr(t, n, None) for n in names)


def _detect_cached(bgr: np.ndarray, face: Face, t, mc) -> list[dict]:
    # Khoá theo GIÁ TRỊ của các núm liên quan, không theo `id(t)`. `id()` của một đối tượng vừa
    # bị thu hồi có thể được cấp lại cho đối tượng khác, và khi đó cache trả kết quả của bộ tuning
    # CŨ mà không có gì báo. `pipeline._tuning()` giờ đã cache nên `id` cũng ổn định, nhưng khoá
    # theo giá trị thì đúng bất kể ai gọi và gọi thế nào.
    key = (_tuning_sig(t), float(face.ipd), bgr.shape)
    try:
        ent = _SPOT_CACHE.get(mc)
        if ent is not None and ent[0] == key and np.array_equal(ent[1], bgr):
            return ent[2]
    except TypeError:
        # `mc` không tạo weakref được (dict, SimpleNamespace trong bài thử…). Không nhớ, vẫn chạy.
        return detect(bgr, face, t, mc)
    spots = detect(bgr, face, t, mc)
    try:
        _SPOT_CACHE[mc] = (key, bgr.copy(), spots)
    except TypeError:
        pass
    return spots


def _disc_stats(lab: np.ndarray, skin: np.ndarray, cx: float, cy: float,
                r: float, r_in: float, r_out: float):
    """
    Lab trung vị bên TRONG đốm, trên VÀNH bao quanh, ĐỘ GỢN của vành — và ĐỘ NỔI theo cung.

    Dùng trung vị chứ không phải trung bình: vành hay dính rìa của một đốm khác, hoặc rìa
    tóc, và một giá trị lạc đủ để kéo trung bình lệch mấy đơn vị a* — vừa đúng bằng ngưỡng
    tách mụn khỏi tàn nhang.

    Trả `(trong, vành, mad, prom, ring_sạch)`:
      · `mad` — vector ba phần tử, độ lệch tuyệt đối trung vị của L*, a*, b* trên vành, tức
        "vùng da này vốn gợn bao nhiêu TRÊN TỪNG TRỤC". `_classify` lấy nó làm mẫu số. Phải
        là cả ba trục chứ không riêng L*: vết đỏ phẳng không nổi lên chút nào ở L* nhưng nổi
        rõ ở a*, và nếu mẫu số chỉ có L* thì cổng tín/gợn vứt nó đi ngay khi bộ dò vừa tìm ra.
      · `prom` — trung vị L* của CUNG TỐI NHẤT trong 8 cung của vành (chỉ pixel da, cung nào
        dưới 4 pixel bị bỏ) TRỪ trung vị L* trong đốm. Dương = lõi tối hơn vành ở MỌI hướng,
        tức một cái hố thật. None nếu dưới `_SECTOR_MIN` cung đo được. Vì sao theo cung chứ
        không theo trung vị cả vành: bóng ở nếp cánh mũi hay nhân trung là ĐIỂM UỐN của một
        dốc lớn — trung vị cả vành trộn nửa sáng nửa tối thành một số ở giữa và đốm vẫn "sâu",
        nhưng cung tối nhất của vành chính là phần nối dài của cái dốc đó và lõi KHÔNG tối hơn
        nó. Đo trên demo_train_19/17: đốm thật +3.5..+7.8, bóng/vật che −8.0..+3.1.
      · `ring_sạch` — vành đạt chuẩn `_SKIN_PURE` hay chỉ đạt sàn `_RING_SKIN_FRAC`.

    ---------------------------------------------------------------------------------------
    VÌ SAO VÀNH CÓ HAI MỨC CHỨ KHÔNG PHẢI MỘT
    ---------------------------------------------------------------------------------------
    Vành và đĩa phải CHỦ YẾU là da thì "màu da xung quanh" mới có nghĩa — khi đốm nằm sát môi
    hoặc trên vật che mặt (ảnh mẫu 0: cây son trước cằm), phần lớn vành là thứ khác. 0.5 là
    KHÔNG ĐỦ cho bước VÁ: `cv2.inpaint` lấy màu từ vùng bao quanh, và một đốm ở ranh giới
    da/tóc được vá bằng màu tóc — đo trên ảnh mẫu 2: dương tính giả ở đường hàm kéo tóc đen
    loang vào da 95.3/255. Siết lên 0.75 chữa được ca đó mà recall tổng hợp không đổi.

    Nhưng 0.75 áp cho HÌNH HỌC của vành cũng loại luôn nốt ruồi nằm sát chân mày — ca bị sót
    rõ nhất trên bộ ảnh demo (demo_train_19: DoG 0.103, thuộc nhóm mạnh nhất ảnh, vành 63% da
    nhưng 3 037 pixel da — trung vị trên mẫu đó không thiếu một chữ số nào). Nên tách hai vai:
      · dưới `_RING_SKIN_FRAC` (1/3): loại vô điều kiện, như cũ — không đo nổi thì không đoán;
      · từ 1/3 tới `_SKIN_PURE`: cho qua NHƯNG `_classify` bắt đốm đó phải có độ nổi dương
        thật sự (cổng prom, KHÔNG có miễn trừ) — dương tính giả ở ranh giới da/tóc kiểu đường
        hàm không phải một cái hố so với phần da của vành nên vẫn bị loại, còn nốt ruồi thật
        thì hố sâu hơn mọi cung da quanh nó nhiều lần ngưỡng;
      · đĩa TRONG vẫn giữ nguyên chuẩn 0.75 — đốm mà phần lớn KHÔNG nằm trên da là thứ nằm
        trên vật che, không phải khuyết điểm.
    """
    h, w = skin.shape
    x0 = max(0, int(np.floor(cx - r_out)))
    x1 = min(w, int(np.ceil(cx + r_out)) + 1)
    y0 = max(0, int(np.floor(cy - r_out)))
    y1 = min(h, int(np.ceil(cy + r_out)) + 1)
    if x1 - x0 < 2 or y1 - y0 < 2:
        return None

    yy, xx = np.mgrid[y0:y1, x0:x1]
    d2 = (xx - cx) ** 2 + (yy - cy) ** 2
    roi = lab[y0:y1, x0:x1]
    sk = skin[y0:y1, x0:x1] > 0.5

    inner_geom = d2 <= r * r
    inner = inner_geom & sk
    ring_geom = (d2 > r_in * r_in) & (d2 <= r_out * r_out)
    ring = ring_geom & sk
    if inner.sum() < 3 or ring.sum() < 8:
        return None

    if (ring.sum() < _RING_SKIN_FRAC * max(int(ring_geom.sum()), 1)
            or inner.sum() < _SKIN_PURE * max(int(inner_geom.sum()), 1)):
        return None
    ring_pure = ring.sum() >= _SKIN_PURE * max(int(ring_geom.sum()), 1)

    v_ring = roi[ring]
    med_ring = np.median(v_ring, axis=0)
    mad = np.median(np.abs(v_ring - med_ring), axis=0)
    # Lab của đốm lấy trên đĩa HÌNH HỌC, không lọc qua mask da. Mask da dựng từ MÀU DA, nên
    # chính những pixel sẫm nhất của một nốt ruồi bị nó loại trước — đo qua mask là kiểm duyệt
    # đúng phần lõi cần đo, và đốm càng sẫm thì tương phản đo được càng bị kéo về không (đo
    # trên nốt ruồi chân mày demo_train_19: median lọc-da 54.1 L*, median hình học thấp hơn —
    # phần bị loại chính là 24% tối nhất của đĩa). Bối cảnh "đốm này nằm trên da" đã được cổng
    # purity 0.75 ở trên bảo đảm rồi; với đốm purity 1.0 hai phép đo trùng nhau từng bit, nên
    # thay đổi này chỉ chạm đúng dải 0.75–1.0 — nơi phép đo cũ bị lệch hệ thống.
    med_inner = np.median(roi[inner_geom], axis=0)

    # Độ nổi theo cung — L* của cung tối nhất trừ L* của lõi. HAI thước cho hai câu hỏi:
    #   `prom`  so với TRUNG VỊ đĩa — "phần lớn thành phần này có chìm dưới mọi hướng của
    #           vành không?" — dùng cho veto bóng đổ (một điểm uốn của dốc thì cả đĩa lẫn cung
    #           tối của vành cùng nằm trên dốc, trung vị đĩa không thắng nổi cung tối).
    #   `deep`  so với PHÂN VỊ 25 của đĩa — "trong thành phần này có một cái HỐ thật không?" —
    #           dùng cho cổng nhận khi vành bẩn. Phải là phân vị thấp chứ không phải trung vị,
    #           vì với đốm mạnh thì DoG + close + fill thổi thành phần rộng ra quanh đốm (đo
    #           trên nốt ruồi chân mày demo_train_19: thành phần r = 10.5 cho nốt thật ~5.5,
    #           nên trung vị đĩa 53.5 L* bị pha loãng trong khi lõi thật nằm ở p25 = 46.6).
    #           25 vẫn dưới điểm gãy của cổng purity đĩa (75% da): phần tư tối nhất không thể
    #           toàn là pixel ngoài-da.
    L = roi[..., 0]
    sector = ((np.arctan2(yy - cy, xx - cx) + np.pi) * (4.0 / np.pi)).astype(np.int32) % 8
    meds = []
    for s8 in range(8):
        m8 = ring & (sector == s8)
        if int(m8.sum()) >= 4:
            meds.append(float(np.median(L[m8])))
    if len(meds) >= _SECTOR_MIN:
        dark = min(meds)
        prom = dark - float(med_inner[0])
        deep = dark - float(np.percentile(L[inner_geom], 25.0))
    else:
        prom = deep = None
    return (med_inner, med_ring, mad, prom, deep, ring_pure)


def _classify(lab, dog, skin, cx: float, cy: float, r: float, t):
    """
    So màu trong đốm với vành xung quanh rồi gán loại.

    ---------------------------------------------------------------------------------------
    PHẢI CHUẨN HOÁ a*/b* THEO ĐỘ SÁNG, KHÔNG ĐƯỢC TRỪ THẲNG
    ---------------------------------------------------------------------------------------
    Trừ thẳng `a_trong − a_vành` là cái bẫy, và đo trên bốn ảnh mẫu thì nó hỏng hoàn toàn:
    trung vị ra +0.2 a* trong khi ngưỡng `acne_a_bias` là 3.0 — tức là KHÔNG ĐỐM NÀO trên cả
    bốn ảnh được phân loại, tất cả rơi hết vào nhóm chung.

    Lý do là colorimetry chứ không phải ngưỡng đặt sai: trong CIELAB, cùng một sắc tố mà tối
    đi thì a*/b* CO LẠI gần như tỉ lệ với L*. Một đốm melanin vừa sẫm hơn (L* giảm) vừa nâu
    hơn (hướng màu dịch đi), và hai tác động đó gần như triệt tiêu nhau trong hiệu số thô.

    Nên phải hỏi đúng câu hỏi: "đốm này có ĐỎ HƠN mức mà chỉ riêng việc tối đi giải thích
    được không?" — tức là so với vành đã được co về cùng độ sáng. Sau khi chuẩn hoá, trung vị
    d_a* nhảy từ +0.2 lên +1.5..+2.9 và đuôi trên lên tới +16: tín hiệu tách hẳn khỏi nhiễu,
    và ngưỡng 3.0 có sẵn trong tuning trở nên đúng nghĩa.

    Thứ tự kiểm tra cũng có chủ ý: nốt ruồi TRƯỚC. Nốt ruồi là melanin đậm đặc nên a* và b*
    của nó đều cao; hỏi 'mụn?' trước thì phần lớn nốt ruồi bị gán nhầm thành mụn rồi bị xoá —
    đúng cái sai nghiêm trọng nhất module này phải tránh.

    ---------------------------------------------------------------------------------------
    NGƯỠNG TƯƠNG PHẢN TUYỆT ĐỐI KHÔNG ĐỦ — PHẢI SO VỚI ĐỘ GỢN CỦA CHÍNH VÙNG DA ĐÓ
    ---------------------------------------------------------------------------------------
    `blob_contrast` là một con số cố định cho cả tấm ảnh, nên nó không phân biệt nổi "đốm rõ
    trên vùng má phẳng" với "một hạt trong đám lỗ chân lông vốn đã lổn nhổn". Đo trên bốn ảnh
    mẫu: ảnh 1 (tàn nhang thật) có trung vị tỉ số nổi/gợn là 6.8, còn ảnh 0 và 2 (da sạch)
    chỉ 1.4 và 1.6 — tức là phần lớn thứ dò được ở hai ảnh sau chỉ nhỉnh hơn kết cấu da một
    chút, và vá chúng là bào mất kết cấu chứ không phải xoá khuyết điểm.

    Chia cho MAD trên vành làm mẫu số thì ngưỡng tự thích nghi theo từng vùng da: chỗ má phẳng
    chỉ cần chênh nhẹ đã vượt, chỗ trán rỗ thì phải chênh nhiều hơn. Ngưỡng 1.5 giữ lại 24/30
    đốm ở ảnh 1 nhưng loại 27/48 ở ảnh 0 — đúng cái khác biệt cần phản ánh.

    Đây cũng là thứ dọn sạch chùm dương tính giả bám quanh chân mày và hàng mi: sợi lông tơ
    nằm trên nền da lổn nhổn nên MAD ở đó cao, và chúng bị loại theo.

    Mẫu số phải là CẢ BA TRỤC, không riêng L*. Bản cũ so `ΔL*` với `mad_L*` và thoát sớm khi
    không đủ — nghĩa là mọi vết đỏ phẳng (ΔL* ≈ 0) bị vứt ở đúng dòng đó dù bộ dò vừa tìm ra
    nó trong kênh a*. Giờ tổng hợp theo Mahalanobis: mỗi trục chia cho độ gợn CỦA CHÍNH TRỤC
    ĐÓ trên vành, rồi lấy chuẩn Euclid. Chỉ tính phần lệch theo hướng khuyết điểm (tối hơn,
    đỏ hơn, vàng hơn) — hướng ngược lại là bóng dầu và vệt sáng, không phải khuyết điểm.
    """
    stats = _disc_stats(lab, skin, cx, cy, r,
                        r * _t(t, "blob_ring_in"), r * _t(t, "blob_ring_out"))
    if stats is None:
        return None, 0.0
    inside, around, mad, prom, deep, ring_pure = stats

    # Vành bẩn (1/3..0.75 da) thì KHÔNG có đường vòng: đốm phải chứa một cái hố dương thật sự
    # (`deep` — phần tư tối nhất của đĩa so với cung da tối nhất của vành), không miễn trừ.
    # Xem `_disc_stats` — đây là điều kiện thay thế CHẶT HƠN cho chuẩn 0.75, và là thứ giữ cho
    # ca "vá đốm ở đường hàm bằng màu tóc" (95.3/255, ảnh mẫu 2) không quay lại: mảng nhiễu ở
    # ranh giới da/tóc không tối hơn được phần DA của chính vành nó.
    prom_floor = _t(t, "blob_prominence")
    if not ring_pure and (deep is None or deep <= prom_floor):
        return None, 0.0

    d_l100 = float(around[0] - inside[0])          # ΔL*, dương = đốm TỐI hơn vành
    d_l = d_l100 * 0.01                            # cùng thang 0..1 với mole_darkness

    # Co vành về đúng độ sáng của đốm rồi mới trừ. Xem giải thích ở docstring.
    k = float(inside[0]) / max(float(around[0]), 1e-6)
    d_a = float(inside[1]) - k * float(around[1])
    d_b = float(inside[2]) - k * float(around[2])

    # Tín / gợn, gộp ba trục. Sàn `lab_quant` là mức lượng tử hoá 8-bit: vành da cực phẳng cho
    # mad ≈ 0 và không có sàn thì tỉ số nổ ra vô cực, tức cổng này tự tắt đúng lúc cần nhất.
    q = _t(t, "lab_quant")
    m = np.maximum(np.asarray(mad, np.float64), q)
    e = np.array([max(d_l100, 0.0), max(d_a, 0.0), max(d_b, 0.0)], np.float64)
    if float(np.sqrt(((e / m) ** 2).sum())) < _t(t, "blob_snr"):
        return None, 0.0

    # Biên độ tương phản tại đỉnh đốm — dùng làm score.
    h, w = skin.shape
    yi, xi = int(round(cy)), int(round(cx))
    rr = max(1, int(round(r)))
    score = float(dog[max(0, yi - rr):min(h, yi + rr + 1),
                      max(0, xi - rr):min(w, xi + rr + 1)].max())

    b_bias = _t(t, "freckle_b_bias")

    # ---------------------------------------------------------------------------------
    # CỔNG "NỐT RUỒI" KHÔNG ĐƯỢC KHOÁ CỨNG THEO ĐỘ TỐI
    # ---------------------------------------------------------------------------------
    # Bản cũ: hễ `d_l > mole_darkness` là 'mole', và `_weight` trả 0.0 cho 'mole' khi công tắc
    # `remove_moles` tắt — tức thanh trượt KHÔNG tác động ở bất kỳ giá trị nào. Đo trên nốt
    # tổng hợp 2.5 mm a*+12: ở dL* = −13 nó là 'acne' và bị xoá 39.3/255, ở dL* = −15 nó thành
    # 'mole' và delta đúng 0.0/255. Cùng một nốt viêm, chỉ tối thêm 2 L*, và thanh trượt chết
    # hẳn. Trên bốn ảnh mẫu có 9 vật thể 'mole', trong đó một vật thể có chữ ký thuần huyết sắc
    # tố (d_a = +4.24, d_b = −0.72) — người dùng không có cách nào chạm tới nó.
    #
    # Nốt ruồi PHẢI giữ mặc-định-không-xoá, đó là quyết định đúng và cố ý: nốt ruồi là đặc
    # điểm nhận diện của một con người. Nhưng "tối" một mình không phải bằng chứng của melanin.
    #
    # Lối thoát là chữ ký huyết sắc tố, và nó phải vượt qua một cái bẫy đo lường: phép chuẩn
    # hoá độ sáng ở trên TỰ NÓ bịa ra một lượng dương cho CẢ d_a LẪN d_b ở mọi đốm tối trung
    # tính. Lượng bịa đúng bằng  màu_vành × (ΔL*/L*_vành)  — với da a*≈13, b*≈20, L*≈70 thì một
    # nốt tối 22 L* hoàn toàn trung tính vẫn cho d_a ≈ +4.1 (vượt `acne_a_bias` = 3.0) và
    # d_b ≈ +6.3 (vượt `freckle_b_bias` = 1.8). Cả hai đều là ảo.
    #
    # Hai vế nên xử khác nhau vì hỏi hai câu khác nhau:
    #   a* — hỏi "CÓ bằng chứng đỏ không?", nên phải vượt lượng bịa một BIÊN AN TOÀN, nếu không
    #        mọi nốt ruồi đen đủ sâu đều tự khai là mụn.
    #   b* — hỏi "CÓ VẮNG mặt melanin không?", nên trần phải được nới đúng bằng lượng bịa, nếu
    #        không thì không nốt viêm nào đủ tối lọt qua nổi. Đây chính là chỗ bản trước còn
    #        kẹt: đo trên nốt đỏ 2.5 mm a*+12, ở dL* = −22 thì 15/16 lần vẫn bị gọi là 'mole'
    #        vì d_b ảo = 6.3 đã phá điều kiện `d_b ≤ 1.8`. Sau khi nới, 16/16 lần ra 'acne' và
    #        thanh trượt xoá được 81.3/255.
    #
    # Lượng bịa tính lại cho TỪNG ĐỐM từ chính màu vành của nó, không phải một hằng số. Trên da
    # sẫm hơn (a*/b* vành cao hơn) lượng bịa lớn hơn và cả hai vế tự siết theo.
    # ── MELANIN hay HEMOGLOBIN — phân biệt bằng TỈ LỆ d_a/d_b ────────────────────────────
    #
    # Đây là chỗ quyết định một đốm tối là NỐT RUỒI (để yên, đó là đặc điểm nhận diện của người
    # ta) hay MỤN VIÊM SẪM (xoá theo slider). Phân biệt sai theo chiều nào cũng tệ.
    #
    # ĐỪNG SO d_a VỚI MỘT NGƯỠNG SUY TỪ ĐỘ SÁNG (bản cũ: `2.5 * a_ring * ΔL*/L*_ring`). `L*_ring`
    # nằm ở MẪU SỐ nên ngưỡng TĂNG khi da sẫm đi. Đo được trên cùng một nốt viêm a+6, chỉ đổi tông
    # da nền:
    #
    #     L* nền   74.3    62.3    50.2    42.3
    #     d_a      7.07    7.56    8.19    8.62      (+22%)
    #     ngưỡng   5.44    6.48    8.17    9.64      (+77%)  ← vượt lên trên tín hiệu
    #
    # Hậu quả đo được: nốt viêm L−20 cho ra `acne` trên da L*74 và L*62, nhưng thành `mole` trên
    # L*50 và L*42 — và `_weight("mole")` trả 0.0, tức THANH TRƯỢT CHẾT ở mọi giá trị. Cùng một
    # khuyết điểm, chỉ khác tông da người mẫu.
    #
    # TỈ LỆ THÌ KHÔNG CÓ VẤN ĐỀ ĐÓ, vì nó là tính chất của SẮC TỐ chứ không của tông da:
    #   · melanin hấp thụ rộng phổ  → đẩy CẢ a* lẫn b* (nâu)
    #   · hemoglobin hấp thụ chọn lọc → đẩy a* mạnh, gần như không đụng b* (đỏ)
    #
    # Đo trên cùng bốn tông da:
    #     hemoglobin  +3.32  +3.08  +2.81  +2.47   (trôi 26%)
    #     melanin     +0.82  +0.86  +0.89  +0.92   (trôi 12%)
    # Khoảng cách hẹp nhất là 2.47 / 0.92 = gấp 2.7 lần, và hai dải KHÔNG BAO GIỜ chạm nhau.
    #
    # Sàn `lab_quant` ở mẫu số vì lý do cũ: vành da phẳng cho d_b ≈ 0 và tỉ lệ nổ ra vô cực.
    # `fake_b` VẪN CẦN, và nó không liên quan gì tới lỗi trên. Phép chuẩn hoá độ sáng
    # (`k = L_lõi/L_vành < 1` với đốm tối) tự sinh ra `d_b` dương GIẢ bằng `b_ring*(1-k)`, nên
    # không bù thì mọi đốm tối đều vượt `b_gate` và bị gọi là tàn nhang (bỏ nó ra: cả bốn tông
    # da đều trả về "freckle").
    dl_pos = max(d_l100, 0.0)
    l_ring = max(float(around[0]), 1e-6)
    fake_a = max(float(around[1]), 0.0) * dl_pos / l_ring
    fake_b = max(float(around[2]), 0.0) * dl_pos / l_ring
    b_gate = float(_t(t, "freckle_b_bias")) + fake_b

    # TRỪ phần giả trên CẢ HAI trục, không phải một.
    #
    # Chỉ trừ ở một trục thì hỏng, số đo chỉ thẳng ra: với một nốt ruồi
    # a+3 b+6 L−20, `d_a` leo 5.55 → 7.56 (+36%) khi da sẫm đi trong khi `d_b` đã trừ thì phẳng
    # ở 4.83. Tỉ lệ vì thế leo 1.15 → 1.57 và vượt ngưỡng ở tông sẫm nhất — nốt ruồi bị gọi
    # thành tàn nhang rồi bị xoá. Chính là kiểu phụ thuộc tông da mà thay đổi này sinh ra để
    # loại bỏ, chỉ đổi sang chiều ngược lại.
    #
    # `fake_a` của bản cũ ĐÚNG với vai trò là lượng phải TRỪ; nó chỉ sai khi bị dùng làm ngưỡng
    # phải VƯỢT (`d_a > 2.5 * fake_a`). Trừ đi thì đại lượng trở nên bất biến theo tông da; nhân
    # lên thì chính cái ngưỡng trở nên phụ thuộc tông da.
    d_a_true = d_a - fake_a
    d_b_true = d_b - fake_b
    ratio = d_a_true / max(abs(d_b_true), _t(t, "lab_quant"))
    haem = d_a > float(t.acne_a_bias) and ratio > _t(t, "haem_ratio")

    # ── VETO ĐỘ NỔI: khuyết điểm là một cái HỐ, bóng đổ là ĐIỂM UỐN của một dốc ────────────
    #
    # Họ dương tính giả lớn nhất còn lại sau mọi cổng ở trên là BÓNG GIẢI PHẪU: nếp cánh mũi,
    # nhân trung, chóp mũi, sống mũi sát mí, và mảng nhiễu/sheen trên ảnh thiếu sáng. Chúng
    # tối hơn TRUNG VỊ vành thật (nên qua cổng tín/gợn), tròn vừa đủ (sau close + fill), và
    # trên da ửng đỏ thì ấm vừa đủ để d_a/d_b dương. Không mask nào cứu được: đo trên
    # demo_train_19/17 thì editable = 1.00 tại đúng các điểm đó (nostril.protect không phủ
    # nhân trung, không phủ nếp má-mũi).
    #
    # Thứ chúng KHÔNG có là ĐỘ NỔI: một đốm melanin/máu là cực tiểu địa phương so với MỌI
    # hướng, còn bóng ở nếp gấp thì cung vành phía nếp chính là phần nối dài của nó — lõi
    # không tối hơn cung đó. Số đo (L*, so cung tối nhất, hai ảnh mẫu tàn nhang):
    #     đốm thật (11 + 6 ca gắn nhãn tay):  +3.5 .. +7.8
    #     bóng mũi/mí/vật che (12 ca):         −8.0 .. +3.1  (9/12 dưới 0)
    #     ffhq_03807 (thiếu sáng, 47 đốm):     22 ca dưới 0 — toàn bộ là nhiễu/sheen
    #
    # HAI MIỄN TRỪ, và cả hai là các ca module này từng trả giá để dò được:
    #   · `haem` — vết đỏ PHẲNG (ΔL* ≈ 0, chứng cứ nằm trọn ở a*). Nó không có hố L* theo
    #     định nghĩa, và chữ ký hemoglobin (tỉ lệ d_a/d_b, bất biến tông da) đã là bằng chứng
    #     mạnh hơn bất kỳ số đo độ sáng nào. Veto nó là hồi sinh đúng con bug recall 15%.
    #   · `bright_sig` — mụn mủ: lõi SÁNG hơn vành là chính chữ ký của nó, prom âm là tất yếu.
    # Veto CHỈ áp cho vành sạch: họ vành bẩn đã bị cổng `deep` không-miễn-trừ ở trên cai quản,
    # và với thành phần bị DoG thổi phồng quanh một đốm mạnh thì trung vị đĩa bị pha loãng —
    # bắt nó qua thêm cổng trung vị là giết lại đúng ca vừa cứu (xem `_disc_stats`).
    bright = -d_l100                                # dương = lõi SÁNG hơn vành
    bright_sig = bright > _t(t, "pustule_lift") * float(m[0]) and d_b > b_bias
    if (ring_pure and prom is not None and prom <= prom_floor
            and not haem and not bright_sig):
        return None, 0.0

    if d_l > float(t.mole_darkness) and not haem:
        return "mole", score
    # Mụn viêm là HEMOGLOBIN: nó đẩy a* lên mà gần như không đụng tới b*. Melanin thì đẩy CẢ
    # HAI. Nên điều kiện 'b* không cao' là thứ tách được mụn khỏi tàn nhang sẫm — chỉ xét
    # riêng a* thì mọi tàn nhang đủ đậm cũng vượt ngưỡng và bị gọi nhầm là mụn.
    # MỤN MỦ / ĐẦU TRẮNG — phải xét TRƯỚC nhánh tàn nhang.
    #
    # Lõi mủ SÁNG HƠN vùng da quanh nó (d_l100 âm) và ngả vàng-trắng (b* cao). Phép chuẩn hoá
    # độ sáng ở trên chia vành cho `k = L_lõi / L_vành > 1`, nên `d_a` bị kéo xuống ÂM — và
    # nhánh `acne` yêu cầu `d_a > acne_a_bias` nên không bao giờ chạy. Đo được: 62/64 nốt mủ
    # tổng hợp bị dò ra rồi phân loại 100% thành "freckle", tức là chúng đi vào nhầm thanh
    # trượt và người dùng kéo Acne thì không có gì xảy ra.
    #
    # Điều kiện tách sạch, và nó là SINH HỌC chứ không phải ngưỡng dò được: MELANIN CHỈ LÀM DA
    # TỐI ĐI. Một đốm vừa SÁNG hơn xung quanh vừa ngả vàng thì không thể là tàn nhang — chỉ có
    # thể là mủ. Ngưỡng so với `mad` của chính vành nên nó tự đúng với mọi tông da: da sẫm có
    # cùng độ gợn tương đối, và bài toán là "sáng hơn NỀN CỦA NÓ", không phải "sáng hơn một mốc".
    # (`bright_sig` tính ở khối veto phía trên, cùng một công thức.)
    if bright_sig:
        return "acne", score

    if d_a > float(t.acne_a_bias) and d_b <= b_gate:
        return "acne", score
    if d_b > b_gate:
        return "freckle", score
    # Tối hơn xung quanh nhưng không quy được về melanin hay viêm: vết thâm cũ, sẹo mờ.
    # Vẫn là khuyết điểm, vẫn xoá theo slider tổng, chỉ không thuộc hai sub-slider nào.
    return "spot", score


# --------------------------------------------------------------------------------------
# Xoá
# --------------------------------------------------------------------------------------

def _weight(kind: str, p) -> float:
    """
    Trọng số của một đốm, lấy từ sub-slider tương ứng.

    'spot' — đốm tối không quy được về melanin hay viêm — theo giá trị LỚN HƠN trong hai
    sub-slider. Cho nó cứng 1.0 thì kéo cả hai sub-slider về 0 mà da vẫn bị sửa, và người
    dùng không có cách nào tắt: đo trên ảnh mẫu 1 thì vẫn còn 234 pixel bị đổi. Lấy max giữ
    được cả hai đầu: hai slider bằng 0 là tắt hẳn, hai slider đầy là xoá hết.
    """
    if kind == "acne":
        return core.norm(p.acne_weight)
    if kind == "freckle":
        return core.norm(p.freckle_weight)
    if kind == "mole":
        # Nốt ruồi có công tắc riêng, và mặc định là TẮT.
        return 1.0 if getattr(p, "remove_moles", False) else 0.0
    return max(core.norm(p.acne_weight), core.norm(p.freckle_weight))


def _lama_khoa(bgr: np.ndarray, binary_mask: np.ndarray):
    """
    Khoá memo LaMa theo NỘI DUNG (ảnh mảnh cắt + binary mask) — nguyên văn khuôn khoá cũ,
    chỉ tách ra để đường thăm-dò/trạm-nền dùng chung. Trả `(key, sub, mask)` với `sub`/`mask`
    là bản CONTIGUOUS đã dùng để băm — trạm nền cầm đúng hai mảng này làm snapshot job.
    """
    sub = np.ascontiguousarray(bgr, np.float32)
    m = np.ascontiguousarray(binary_mask, np.uint8)
    h = hashlib.blake2b(digest_size=16)
    h.update(sub.tobytes())
    h.update(m.tobytes())
    return f"retouch:blemish-lama:v1:{bgr.shape}:{h.hexdigest()}", sub, m


def _lama_patch(bgr: np.ndarray, binary_mask: np.ndarray, mc) -> np.ndarray | None:
    """
    Memo LaMa theo đúng ảnh + binary mask; slider/weight chỉ blend lại patch đã có.

    Đường ĐỒNG BỘ CHỜ-ĐỦ (export/`/tile`/caller cũ). Bài CM-1 của wrinkle («HIT-đang-treo
    trả bản thiếu LaMa cho đường xuất») Ở ĐÂY KHÔNG THỂ TÁI PHẠM theo cấu tạo: trạng thái
    «đang treo» của blemish KHÔNG bao giờ được ghi vào `mc._cache` (chỉ trạm nền ghi ô đã
    XONG), nên đường này hoặc trúng ô trọn vẹn, hoặc miss và tự tính NGAY TẠI CHỖ — chính
    là «chạy nốt job tại chỗ»; job trùng khoá còn nằm trong hàng đợi trạm sẽ bị worker bỏ
    qua vì `key in cache` (xem `_tram_lama_worker`). Xuất sớm = xuất muộn cùng một khoá
    nội-dung, cùng một phép tính → trùng bit.
    """
    key, sub, m = _lama_khoa(bgr, binary_mask)
    make = lambda: inpaint_lama.inpaint_region(sub, m)
    memo = getattr(mc, "_memo", None)
    return memo(key, make) if callable(memo) else make()


# --------------------------------------------------------------------------------------
# TRẠM NỀN LaMa của blemish — UNIFY PHA 1 (luật ở `docs/BAY-RETOUCH.md` §K4; cổng `check:lamawait`)
#
# BỆNH (đo 09/08): `_lama_patch` khoá nội-dung-SAU-MÀU và chạy ĐỒNG BỘ trong khung render —
# kéo bất kỳ thanh nào đứng TRƯỚC blemish là byte đổi → khoá mới → LaMa (~3,3 s) chạy lại
# NGUYÊN mỗi khung: color 5 472 ms/khung · HSL 3 493 · LUT 3 508 (đối chứng bỏ LaMa:
# 518/281/197). Đây là bản sao đúng của bệnh wrinkle-LaMa đã chữa 08–09/08 (trạm nền +
# gate lặng) — dưới đây chép đúng khuôn đó, giản lược được vì memo của blemish là
# CONTENT-KEYED per-cell (không có tuple K=1 nào phải ghi đè, không cần so src/key khi ghi).
#
# ĐƯỜNG ĐI: khung preview NÉT miss ô → trả NGAY kết quả Telea/tần-số (fallback CÓ SẴN của
# `remove`) + giương cờ `lamaPending` DÙNG CHUNG với wrinkle (app poll sẵn ~400 ms) + xếp
# job cho MỘT luồng nền; worker qua gate «LẶNG-MỚI-TÍNH» 1,5 s rồi tính và ghi ô vào
# `mc._memo` (đã có trần LRU — masks._lama_tran); lượt poll cùng params băm ra CÙNG khoá
# → thăm-dò trúng → khung đầy, trùng bit bản đồng bộ. Đường XUẤT không đi qua đây.
# --------------------------------------------------------------------------------------

#: Gate «LẶNG-MỚI-TÍNH» — CÙNG con số 1,5 s của `wrinkle._LAMA_NEN_YEN_S` (đo 09/08:
#: nhịp trượt khi kéo = thời-gian-một-khung 0,6–1,0 s, ngưỡng phải VƯỢT nhịp đó; giá phải
#: trả là LaMa về muộn ≤1,5 s sau khi buông tay, app poll 400 ms tự đắp êm).
_LAMA_NEN_YEN_S = 1.5

#: Trần suất hàng đợi — cùng con số 8 của `_LopMemo.want` (ảnh nhiều mặt xếp cạnh nhau,
#: tràn thì đuổi suất CŨ nhất = job lỗi thời nhất).
_TRAM_WANT_MAX = 8

#: Mốc «ô CHƯA có» cho thăm-dò `mc._tham` — phân biệt với ô None thật (model hỏng, xem
#: chú thích poison-pill trong `_tram_lama_worker`).
_VANG = object()


class _TramLamaNen:
    """Trạm điều phối LaMa nền của blemish — khuôn `wrinkle._LopMemo.want/worker` rút gọn.

    Hàng đợi `want` khoá theo `id(mc)` (mỗi mặt × phiên một suất — mc SỐNG ỔN ĐỊNH qua các
    khung kéo nhờ `Session._caches_for`, và value giữ strong-ref mc nên id không bị cấp
    lại chừng nào suất còn sống): khung kéo mới của CÙNG mặt THAY job cũ (nội dung cũ đã
    lỗi thời — không ai còn hỏi khoá đó), mặt KHÁC xếp cạnh nhau — đúng ngữ nghĩa
    «cùng khoá thay, khác khoá xếp» của wrinkle, chỉ khác đơn vị khoá vì khoá nội-dung
    của blemish đổi theo TỪNG khung kéo."""

    __slots__ = ("lock", "want", "worker", "doi_ts")

    def __init__(self) -> None:
        self.lock = threading.Lock()
        #: {id(mc): (key, sub_ro, mask_ro, mc)} — dict giữ thứ tự chèn, worker nhấc CŨ nhất.
        self.want: dict = {}
        #: MỘT luồng nền cho cả tiến trình, hết việc tự chết (khuôn `_lama_nen_worker`).
        self.worker: threading.Thread | None = None
        #: `time.monotonic()` của lần NỘI DUNG ĐỔI THẬT gần nhất (khoá mới so với lần xếp
        #: trước của cùng mặt). Lượt poll 400 ms xếp lại CÙNG khoá thì CỐ Ý không đóng dấu
        #: — đóng là worker không bao giờ chạy, treo vĩnh viễn (bài học `_LopMemo.doi_ts`).
        self.doi_ts: float = 0.0


_TRAM = _TramLamaNen()

#: Khoá LaMa xếp gần nhất của TỪNG mc — để phân biệt «kéo tiếp (khoá đổi → đóng dấu gate)»
#: với «poll lại (cùng khoá → không đóng dấu)». WeakKey như `_SPOT_CACHE`: không giữ mc
#: sống lâu hơn phiên của nó; mc không weakref được (mock trong test) thì bỏ qua.
_LAMA_LAST: "weakref.WeakKeyDictionary" = weakref.WeakKeyDictionary()


def _tram_lama_worker() -> None:
    """
    Thân LUỒNG NỀN — sống chừng nào `want` còn job, hết việc tự chết. KHÔNG cầm khoá nào
    của render trong lúc tính (model ~3,3 s); gate lặng ngủ NGOÀI khoá trạm.

    Ghi kết quả qua `mc._memo` (một cửa với đường đồng bộ → cùng sổ LRU/trần). Job lỗi
    thời (mặt đã bị kéo tiếp) vẫn vô hại: ô content-keyed đúng vĩnh viễn cho nội dung đó,
    chỉ tốn một lượt model — và job mới cùng mặt đã THAY nó trong hàng đợi từ trước.

    «SUY GIẢM, KHÔNG SẬP» + POISON-PILL: model lỗi thì ghi `None` DƯỚI ĐÚNG KHOÁ — lượt
    poll sau thăm-dò TRÚNG ô None → hiểu «nội dung này không có LaMa», đi Telea chung cuộc
    và HẠ pending (không thì mỗi lượt poll lại xếp job → model lỗi chạy lại ~3,3 s/poll).
    Đúng ngữ nghĩa nhánh lỗi của worker wrinkle (lop mang (None,None,None), pending=False).
    """
    m = _TRAM
    while True:
        with m.lock:
            if not m.want:
                m.worker = None
                return
            cho = _LAMA_NEN_YEN_S - (time.monotonic() - m.doi_ts)
            if cho > 0.0:
                viec = None                       # còn giữa chuỗi kéo — chưa nhấc
            else:
                viec = m.want.pop(next(iter(m.want)))
        if viec is None:
            time.sleep(min(cho, 0.25))            # ngủ NGOÀI khoá — render không bị bóp
            continue
        key, sub, mask, mc = viec
        cache = getattr(mc, "_cache", None)
        xong = isinstance(cache, dict) and key in cache
        if xong:
            pass    # đường xuất vừa tính đồng bộ xong đúng ô này — khỏi trả tiền model
        else:
            try:
                patch = inpaint_lama.inpaint_region(sub, mask)
            except Exception:
                patch = None                      # poison-pill — xem docstring
            if isinstance(patch, np.ndarray):
                patch.setflags(write=False)       # ruột đệm không cấp mảng ghi được
            memo = getattr(mc, "_memo", None)
            if callable(memo):
                try:
                    memo(key, lambda: patch)
                    xong = True
                except Exception:
                    pass
        if xong:
            # UNIFY PHA 2 GHÉP VÀO PHA 1: ô đệm khung Portrait/Geom nay giữ bản PENDING
            # đóng dấu số-đời — khoá NÀY được trả lời xong (kể cả trả lời «không có LaMa»
            # = poison-pill, và kể cả khi đường xuất đã trả lời hộ) là phải TĂNG số-đời
            # để ô pending tự trượt ở lượt poll kế; lượt dựng lại thăm-dò TRÚNG ô này nên
            # khung mới là bản CHUNG CUỘC, không pending — không có vòng trượt vô tận.
            # Thứ tự bắt buộc memo-trước-số-đời-sau: xem docstring `wrinkle.tang_lama_moc`.
            from . import wrinkle
            wrinkle.tang_lama_moc()


def _tram_xep(mc, key: str, sub: np.ndarray, mask: np.ndarray) -> None:
    """Xếp job LaMa cho trạm nền (đường preview NÉT, sau khi thăm-dò miss)."""
    # Snapshot TỰ ĐỦ: `_lama_khoa` trả bản contiguous — slice bao giờ cũng bị copy
    # (base != None thì copy nốt cho chắc); khoá chỉ-đọc để luồng nền không thể bị ai
    # ghi đè nội dung giữa chừng.
    if sub.base is not None:
        sub = sub.copy()
    if mask.base is not None:
        mask = mask.copy()
    sub.setflags(write=False)
    mask.setflags(write=False)

    # Đóng dấu gate CHỈ khi nội dung mặt này ĐỔI THẬT so với lần xếp trước (kéo tiếp);
    # poll lại cùng khoá thì không — xem `_TramLamaNen.doi_ts`.
    try:
        doi = _LAMA_LAST.get(mc) != key
        if doi:
            _LAMA_LAST[mc] = key
    except TypeError:
        doi = True                                # mc không weakref được (mock) — coi là đổi
    m = _TRAM
    with m.lock:
        if doi:
            m.doi_ts = nhip_keo.moc_lang(time.monotonic(), _LAMA_NEN_YEN_S)  # khung CHỐT mở cổng lặng ngay — xem nhip_keo
        mid = id(mc)
        m.want.pop(mid, None)                     # job cũ của CÙNG mặt: lỗi thời, thay
        while len(m.want) >= _TRAM_WANT_MAX:
            m.want.pop(next(iter(m.want)))
        m.want[mid] = (key, sub, mask, mc)
        if m.worker is None or not m.worker.is_alive():
            m.worker = threading.Thread(target=_tram_lama_worker,
                                        name="blemish-lama-nen", daemon=True)
            m.worker.start()


def _bao_pending() -> None:
    """
    Giương cờ `lamaPending` DÙNG CHUNG với wrinkle (quyết định Pha 1: một cờ, một hợp đồng
    app — pipeline đọc `wrinkle.lama_pending()` cho meta lẫn nhãn pending của ô đệm khung,
    app poll sẵn ~400 ms). Import lười để không thêm cạnh import module-level nào.
    Chỉ GIƯƠNG, không bao giờ hạ ở đây — `render_preview` hạ một lần mỗi render, đúng
    luật thread-local của `wrinkle._TLS`.
    """
    from . import wrinkle
    danh_dau = getattr(wrinkle, "mark_lama_pending", None)   # API chung từ UNIFY PHA 2
    if callable(danh_dau):
        danh_dau()
    else:
        wrinkle._TLS.lama_pending = True


def _ban_do_dia(spots: list[dict], p, t, shape: tuple[int, int], y0: int, x0: int,
                chi_lon: bool = False, bo_lon: bool = False):
    """
    BẢN ĐỒ ĐĨA MỀM của một tập đốm — `(wmap, hard, so_dem)` ở toạ độ mảnh cắt `shape`.

    MỘT BẢN, HAI NGƯỜI DÙNG (18/09): `remove` (Telea + hạ lớp high, chạy SAU màu) và `va_cum_lon`
    (LaMa cụm lớn, chạy TRƯỚC màu). Trước hôm nay hình học này chỉ có một chỗ gọi nên nằm thẳng
    trong `remove`; tách ra vì hai chỗ dựng đĩa bằng hai vòng lặp chép tay là đúng cái khuôn «mấy
    vật cùng mang một sự thật» — lệch một dấu `<=` giữa hai bản là mép vá lệch mà không ai thấy.

    Mềm dần từ tâm ra chứ không phải đĩa cứng: một đĩa cứng để lại đúng một vòng tròn sắc cạnh trên
    da, và mắt bắt vòng tròn đó nhanh hơn bắt cái mụn vừa xoá.

    `chi_lon` = chỉ đốm `large` (trạm LaMa). `bo_lon` = bỏ đốm `large` (vòng lặp, khi trạm đã vá).
    """
    sh, sw = shape
    wmap = np.zeros((sh, sw), np.float32)
    hard = np.zeros((sh, sw), np.uint8)
    pad = float(t.inpaint_pad)
    solid = 0.5 * (1.0 + pad)               # đầy đủ tới đây, rồi tắt dần tới r*pad
    dem = 0
    for s in spots:
        lon = bool(s.get("large", False))
        if (chi_lon and not lon) or (bo_lon and lon):
            continue
        wt = _weight(s["kind"], p)
        if wt <= 0:
            continue
        cx, cy, r = s["x"] - x0, s["y"] - y0, s["r"]
        r_out = r * pad
        ax0 = max(0, int(np.floor(cx - r_out)))
        ax1 = min(sw, int(np.ceil(cx + r_out)) + 1)
        ay0 = max(0, int(np.floor(cy - r_out)))
        ay1 = min(sh, int(np.ceil(cy + r_out)) + 1)
        if ax1 - ax0 < 2 or ay1 - ay0 < 2:
            continue
        yy, xx = np.mgrid[ay0:ay1, ax0:ax1]
        d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2).astype(np.float32)
        f = np.clip((r_out - d) / max(r_out - r * solid, 1e-6), 0.0, 1.0)
        f = f * f * (3 - 2 * f)             # smoothstep
        np.maximum(wmap[ay0:ay1, ax0:ax1], f * wt, out=wmap[ay0:ay1, ax0:ax1])
        hard[ay0:ay1, ax0:ax1] |= (d <= r_out).astype(np.uint8)
        dem += 1
    return wmap, hard, dem


def va_cum_lon(bgr: np.ndarray, face: Face, p, t, mc, spots: list[dict] | None = None,
               editable: np.ndarray | None = None,
               lama_nen: bool = False) -> "tuple[np.ndarray, bool]":
    """
    VÁ CỤM KHUYẾT ĐIỂM LỚN BẰNG LaMa — TRẠM TRƯỚC BƯỚC MÀU. Trả `(ảnh mới, đã_vá)`.

    `đã_vá=False` (ô LaMa còn treo · model hỏng · không có cụm lớn nào) = ẢNH TRẢ VỀ KHÔNG ĐỔI MỘT
    BIT, và người gọi PHẢI để `blemish.remove` vá cụm lớn bằng Telea như trước — nếu không thì
    khung tạm (lúc trạm nền còn chạy) hiện cụm mụn KHÔNG ĐƯỢC ĐỘNG TỚI, tệ hơn hẳn bản 1.9 vốn
    luôn có Telea đắp tạm. Đây là lý do hàm trả hai giá trị chứ không chỉ một ảnh.

    Cùng nội dung với nhánh «cụm lớn» vẫn nằm trong `remove` tới 17/09 (cùng `large_wmap`, cùng
    `large_hard`, cùng lá chắn da, cùng `core.blend(..., strength)`), chỉ khác ẢNH nó chạy trên:
    mảnh cắt TRƯỚC màu. Vì sao dời — và giá phải trả là bao nhiêu pixel — viết ở chỗ gọi nó
    (`pipeline._portrait`, khối «VÁ CỤM MỤN LỚN»): ô memo LaMa băm nội dung mảnh cắt, nên đứng sau
    bước màu là mỗi cú chốt màu trả thêm một lượt suy luận 512² (đo: 1 349 ms → 265 ms).

    `lama_nen=True` (preview NÉT): miss ô thì trả NGUYÊN ảnh vào + giương `lamaPending` + xếp job
    trạm nền — đúng hợp đồng của `remove`. Đường xuất/tile để mặc định False: đồng bộ chờ-đủ, sha
    không phụ thuộc đồng hồ.
    """
    out = bgr.copy()
    amount = core.norm(p.blemish_amount)
    if amount <= 0:
        return out, False
    strength = 1.0 - (1.0 - amount) ** 2
    if spots is None:
        spots = _detect_cached(bgr, face, t, mc)
    if not spots:
        return out, False

    h, w = bgr.shape[:2]
    ys, xs = masks.crop_box((h, w), face, pad=0.35)
    sub = bgr[ys, xs]
    wmap, hard, dem = _ban_do_dia(spots, p, t, sub.shape[:2], ys.start, xs.start, chi_lon=True)
    if dem == 0 or not hard.any():
        return out, False

    # Đĩa có thể tràn qua môi hoặc mí khi đốm nằm sát rìa — mask da chặn lại.
    guard = mc.skin if editable is None else np.minimum(
        mc.skin, np.asarray(editable, np.float32))
    wmap *= guard[ys, xs]
    hard &= (guard[ys, xs] > 0.5).astype(np.uint8)
    if float(wmap.max()) <= 0.0 or not hard.any():
        return out, False

    arr = None
    try:
        tham = getattr(mc, "_tham", None)
        if lama_nen and callable(tham):
            # PREVIEW NÉT: thăm-dò KHÔNG-model (khuôn `chi_memo` của wrinkle). Miss ⇒ khung này
            # đi tiếp KHÔNG vá, `remove` đắp Telea, trạm nền tính, app được đánh thức bởi
            # `/lama-wait` và xin lại — cùng params ⇒ cùng byte ⇒ cùng khoá ⇒ trúng ô.
            key, sub_ct, mask_ct = _lama_khoa(sub, hard)
            got = tham(key, _VANG)
            if got is _VANG:
                _tram_xep(mc, key, sub_ct, mask_ct)
                _bao_pending()
                got = None
            # Ô None THẬT (poison-pill: model hỏng) cũng rơi xuống đây — Telea chung cuộc, KHÔNG
            # pending: «suy giảm, không sập».
            arr = got
        else:
            arr = _lama_patch(sub, hard, mc)
    except Exception:
        arr = None
    # LaMa là backend PHỤ: bất kỳ lỗi, None, sai shape hoặc NaN nào đều trả ảnh vào NGUYÊN VẸN —
    # và khi đó vòng lặp dưới vẫn vá cụm lớn bằng Telea như cũ (xem `remove(bo_cum_lon=…)`).
    if not (isinstance(arr, np.ndarray) and arr.shape == sub.shape and np.isfinite(arr).all()):
        return out, False
    out[ys, xs] = np.clip(core.blend(sub, np.asarray(arr, np.float32), wmap, strength), 0.0, 1.0)
    return out, True


def remove(bgr: np.ndarray, face: Face, p, t, mc, spots: list[dict] | None = None,
           editable: np.ndarray | None = None, lama: bool = True,
           lama_nen: bool = False, bo_cum_lon: bool = False) -> np.ndarray:
    """
    Vá các khuyết điểm đã dò được. Trả về mảng MỚI.

    `spots` cho phép truyền vào kết quả `detect` đã có sẵn — UI dò một lần rồi để người dùng
    kéo slider, không việc gì phải chạy lại DoG mỗi lần kéo.

    `lama`/`lama_nen` (UNIFY PHA 1, 09/08/2026) — CÙNG hợp đồng với `wrinkle.reduce`:
      · `lama=False` = TẦNG NHÁP LÚC KÉO: tắt hẳn nhánh LaMa (Telea + tần-số vẫn chạy đủ).
        Kéo thanh màu đổi byte mỗi khung → khoá nội-dung mới mỗi khung → nháp mà bật LaMa
        là mỗi khung một job vô ích (đo: khung nháp 2 116–3 122 ms). Nháp chấp
        nhận lệch pixel so tầng đầy — hợp đồng sẵn của tầng nháp.
      · `lama_nen=True` = CHỈ PREVIEW NÉT: miss ô LaMa thì trả ngay Telea + `lamaPending`
        (cờ chung với wrinkle) + job trạm nền; đường XUẤT/`/tile` giữ mặc định False —
        đồng bộ chờ-đủ, sha không phụ thuộc đồng hồ (xem `_lama_patch`).
    """
    out = bgr.copy()
    amount = core.norm(p.blemish_amount)
    if amount <= 0:
        return out
    strength = 1.0 - (1.0 - amount) ** 2

    if spots is None:
        spots = _detect_cached(bgr, face, t, mc)
    if not spots:
        return out

    h, w = bgr.shape[:2]
    ipd = face.ipd
    ys, xs = masks.crop_box((h, w), face, pad=0.35)
    y0, x0 = ys.start, xs.start
    sub = bgr[ys, xs]
    sh, sw = sub.shape[:2]

    # ---- bản đồ trọng số: mỗi đốm một đĩa mềm, giá trị = trọng số của loại nó ----------
    # Hình học của đĩa nay nằm ở `_ban_do_dia` — MỘT bản, dùng chung với trạm `va_cum_lon`.
    #
    # `bo_cum_lon=True` (18/09): trạm TRƯỚC MÀU đã vá xong cụm lớn bằng LaMa ⇒ chúng bị loại khỏi
    # `wmap`/`hard` ở đây. Không loại là vá hai lần lên cùng một vùng: Telea trên một vùng đã mịn
    # gần như vô hại, nhưng `blemish_high_suppress` nhân lớp high với (1 − wmap·strength·sup) —
    # mà lớp high trong đĩa vá CHÍNH LÀ vân da LaMa vừa dựng, nên hạ nó là xoá đúng cái vừa dựng.
    # `False` (nháp · trạm không vá được · người gọi cũ) = hành vi cũ TỪNG BIT.
    wmap, hard, counted = _ban_do_dia(spots, p, t, (sh, sw), y0, x0, bo_lon=bo_cum_lon)
    if counted == 0 or not hard.any():
        return out
    large_wmap, large_hard, _ = ((np.zeros((sh, sw), np.float32), np.zeros((sh, sw), np.uint8), 0)
                                 if bo_cum_lon else
                                 _ban_do_dia(spots, p, t, (sh, sw), y0, x0, chi_lon=True))

    # Đĩa có thể tràn qua môi hoặc mí khi đốm nằm sát rìa — mask da chặn lại.
    guard = mc.skin if editable is None else np.minimum(
        mc.skin, np.asarray(editable, np.float32))
    wmap *= guard[ys, xs]
    large_wmap *= guard[ys, xs]
    large_hard &= (guard[ys, xs] > 0.5).astype(np.uint8)

    # ---- tách tần số, vá lớp low ------------------------------------------------------
    #
    # RANH GIỚI TÁCH LỚP PHẢI Ở ĐỈNH DẢI KHUYẾT ĐIỂM, KHÔNG PHẢI Ở `fs_radius`.
    # Bản cũ dùng guided filter bán kính `fs_radius` = 0.045 IPD ≈ 2.8 mm — tức NẰM GIỮA dải cỡ
    # mụn (1.5–5 mm). Hậu quả: mọi nốt lớn hơn chừng đó không nằm trong lớp low, `cv2.inpaint`
    # không chạm tới, và thứ duy nhất tác động lên chúng là `blemish_high_suppress` = 0.55 — vốn
    # hạ ĐỀU cả nốt lẫn lỗ chân lông. Đo trên nốt tổng hợp 3 mm, kéo thanh trượt hết cỡ: còn lại
    # 43% biên độ ΔE của nốt, ĐỒNG THỜI kết cấu trong chỗ vừa vá chỉ còn 0.62 lần mật độ kết cấu
    # của vành da ngay cạnh — vừa xoá không sạch vừa để lại một mảng mịn thấy được.
    #
    # Đặt ranh giới ở `dog_large` — đúng cạnh trên của dải tần mà bộ dò GỌI LÀ khuyết điểm — thì
    # mọi thứ bộ dò nhận ra đều rơi vào lớp low và được vá đàng hoàng, còn kết cấu da (nằm dưới
    # `dog_small`, thấp hơn 3.5 lần) ở lại lớp high và sống sót. Đo lại cùng phép trên:
    #
    #     ranh giới            còn lại của nốt 1.5/3.0/4.5 mm     kết cấu lõi vá / vành da
    #     guided fs_radius      45% / 43% / 38%                   0.62
    #     dog_large (ở đây)     33% / 16% / 10%                   0.90
    #
    # Tốt hơn ở CẢ HAI chiều, nên không phải một phép đánh đổi. Quét thêm 0.008 và 0.005 IPD thì
    # nốt bị xoá sạch hơn nữa nhưng kết cấu tụt về 0.86 rồi 0.75 — lúc đó lớp low đã nuốt cả lỗ
    # chân lông và `inpaint` xoá chúng theo, đúng vẻ nhựa mà module này sinh ra để tránh.
    #
    # Gaussian chứ không phải guided: đo riêng, việc bám biên KHÔNG phải thứ tạo ra khác biệt
    # (guided với eps 0.02 và 0.2 đều cho 46%), toàn bộ khác biệt nằm ở THANG ĐO. Và lớp này chỉ
    # được dùng bên trong `wmap`, nơi đã là da theo mask, nên không có biên nào để mà bám.
    low = _gauss(sub, _sigma(ipd, float(t.dog_large)))
    high = sub - low

    low_u8 = core.to_u8(low)
    inp = cv2.inpaint(low_u8, hard, max(3, core.px(ipd, t.dog_large)), cv2.INPAINT_TELEA)

    # Cộng CHÊNH LỆCH thay vì lấy thẳng ảnh đã inpaint: `cv2.inpaint` chỉ nhận uint8, và lấy
    # thẳng kết quả của nó là lượng tử hoá cả lớp low về 8 bit — lớp low là mảng màu rất mượt,
    # 8 bit trên đó cho ra dải sọc (banding) thấy rõ ở vùng má. Chênh lệch thì chỉ khác 0 bên
    # trong chỗ vá, nên phần da còn lại giữ nguyên độ chính xác float.
    delta = (inp.astype(np.float32) - low_u8.astype(np.float32)) * np.float32(1 / 255.0)
    low_out = core.blend(low, low + delta, wmap, strength)

    # Phần nổi của nốt ruồi / mụn sưng nằm ở lớp high. Giảm bớt, không xoá.
    sup = _t(t, "blemish_high_suppress")
    high_out = high * (1.0 - (wmap * strength * sup)[..., None]) if sup > 0 else high

    sub_out = np.clip(low_out + high_out, 0.0, 1.0)

    # Cụm lớn cần nội suy cấu trúc da chứ Telea low-frequency đơn thuần chỉ làm nhạt. LaMa là
    # backend phụ: bất kỳ lỗi, None, sai shape hoặc NaN nào đều giữ nguyên kết quả Telea.
    # `lama=False` (tầng nháp) bỏ cả nhánh — xem docstring.
    if float(large_wmap.max()) > 0.0 and bool(large_hard.any()) and lama:
        lama_arr = None
        try:
            tham = getattr(mc, "_tham", None)
            if lama_nen and callable(tham):
                # ── PREVIEW NÉT: thăm-dò không-model (khuôn `chi_memo` của wrinkle) ──────
                key, sub_ct, mask_ct = _lama_khoa(sub, large_hard)
                got = tham(key, _VANG)
                if got is _VANG:
                    # Miss → khung này đi Telea NGAY, LaMa tính ở trạm nền, app poll lại
                    # ~400 ms; cùng params → cùng byte → cùng khoá → lượt poll trúng ô và
                    # trả đúng bản mà đường đồng bộ sẽ trả — trùng bit theo cấu tạo.
                    _tram_xep(mc, key, sub_ct, mask_ct)
                    _bao_pending()
                    got = None
                # Ô None thật (poison-pill model hỏng) rơi xuống đây với got=None:
                # Telea chung cuộc, KHÔNG pending — «suy giảm, không sập».
                lama_arr = got
            else:
                # ── ĐỒNG BỘ CHỜ-ĐỦ: xuất/tile/caller cũ (mc mock không có `_tham` cũng
                # về đây — hành vi cũ nguyên văn) ────────────────────────────────────────
                lama_arr = _lama_patch(sub, large_hard, mc)
        except Exception:
            lama_arr = None
        if (isinstance(lama_arr, np.ndarray) and lama_arr.shape == sub.shape
                and np.isfinite(lama_arr).all()):
            sub_out = core.blend(
                sub_out,
                np.asarray(lama_arr, np.float32),
                large_wmap,
                strength,
            )

    out[ys, xs] = np.clip(sub_out, 0.0, 1.0)
    return out


# --------------------------------------------------------------------------------------
# Tiện ích cho UI
# --------------------------------------------------------------------------------------


