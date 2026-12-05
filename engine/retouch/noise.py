"""
Nhiễu — KHỬ ở ĐẦU chuỗi và THÊM ở CUỐI chuỗi. Hai việc ngược nhau, một file.

=================================================================================================
VÌ SAO BA CỔNG `reduces` / `adds` / `touched` PHẢI TÁCH RIÊNG
=================================================================================================
`pipeline` không gọi module này một lần. Nó gọi `reduce()` TRƯỚC bước dò khuôn mặt, và gọi
`add()` SAU phép kẹp biên cuối cùng — hai chỗ cách nhau mười mấy bước. Nếu chỉ có một cổng
`touched()` chung thì một preset chỉ bật hạt phải trả thêm 102 ms của bước khử nhiễu, và một
preset chỉ khử nhiễu phải trả thêm 55 ms để sinh 7,7 triệu số ngẫu nhiên rồi cộng 0 vào ảnh.
Cả hai con số lấy từ bảng ngay bên dưới, và cả hai là chi phí cho một bước KHÔNG đổi pixel nào.

Thứ tự trong `apply()` là KHỬ rồi mới THÊM, không đảo được. Thêm hạt trước rồi khử là tự tay
xoá đúng thứ vừa rải — và tệ hơn, bộ ước lượng sàn nhiễu ở `_denoise_luma` sẽ đo được chính lớp
hạt sáng tác đó rồi coi nó là nhiễu cảm biến, nên ngưỡng bị đội lên và vân da thật bị làm phẳng
theo. `test_apply_is_reduce_then_add` chốt thứ tự này bằng đẳng thức từng bit.

=================================================================================================
CHI PHÍ — ĐO THẬT, ẢNH 1600×1600 float32, Apple M1 Pro, NHỎ NHẤT của 5 lần chạy
(chạy lại: `engine/.venv/bin/python engine/bench/do_noise.py`)
=================================================================================================
    reduce  color=60 (chỉ khử màu)                       67,2 ms
    reduce  luminance=60 (chỉ khử sáng)                  50,5 ms
    reduce  cả hai                                      101,8 ms
    add     mono   (một trường, lưới thưa)               14,3 ms
    add     film   (ba trường, lưới thưa, + mặt nạ sáng) 42,1 ms
    add     digital (ba trường, đủ độ phân giải)         55,2 ms

Nhỏ nhất chứ không trung bình, và đó không phải là làm đẹp số liệu: tranh CPU chỉ làm một lần đo
TO RA. Xem ghi chú trong `bench/do_noise.py` — bản đo đầu lấy trung bình và cho ra "cả hai 151 ms" nhỏ hơn
"chỉ màu 228 ms", một kết quả bất khả thi đủ để biết phép đo hỏng chứ không phải code.

Tất cả dưới trần 150 ms nên KHÔNG hạ mẫu để tính — không có đánh đổi nào phải khai báo. Ba thứ
giữ được mức đó, và cả ba đều là quyết định chứ không phải may:

  · BỘ LỌC HỘP LÀ O(1) THEO BÁN KÍNH. Đo: nhân 9×9 hết 7,9 ms, nhân 89×89 hết 6,5 ms trên cùng
    một ảnh. Nghĩa là bán kính 44 px lúc xuất 5464 px KHÔNG đắt hơn bán kính 13 px lúc xem
    trước — đó là điều kiện để "mọi bán kính theo tỉ lệ ảnh" không phải trả giá gì.

  · TỰ VIẾT LẠI GUIDED FILTER CHO TRƯỜNG HỢP TỰ DẪN ĐƯỜNG: 115,1 ms → 24,5 ms mỗi kênh, đo
    trong cùng một lần chạy. Xem `_selfguided`.

  · `grain_roughness = 50` CHO SỐ MŨ ĐÚNG BẰNG 1, nên phép nắn hạt thoát ngay ở mặc định. Nó
    tốn 33 ms (luỹ thừa) trên 7,7 triệu số; bản đầu nội suy tuyến tính nên mặc định rơi vào số
    mũ 1,125 và trả tiền đó mỗi khung. Xem `ROUGH_GAMMA_SPAN`.

  ĐÃ THỬ VÀ BỎ — `cv2.fastNlMeansDenoising` cho kênh L: 1 048 ms ở 1600 px, chậm gấp 19 lần cả
  bước `reduce`, và vẫn bắt phải đổi sang u8 giữa chuỗi. Đổi sang u8 là ném mất dải động ngay
  trước khi Levels và Curve chạy tiếp — cái giá đó một mình đã đủ để loại, chưa cần tới thời gian.

=================================================================================================
HM-RT-22 — CÁCH KHỬ MÀU THỨ HAI + THANH ĐIỂM XUNG, CẢ HAI MẶC ĐỊNH TẮT
=================================================================================================
`chroma_method = "wavelet"` thay bộ lọc guided của thanh Color bằng à trous + ngưỡng MAD từng tầng
(`noise_wavelet.chroma_wavelet`); `impulse` 0..100 khử điểm xung TRƯỚC mọi bước khử khác
(`noise_wavelet.impulse`). Mặc định `guided` + 0 ⇒ `reduce` đi đúng đường cũ, TRÙNG BIT bản trước mục
(`tests/test_nr_wavelet.py` cửa 1 nạp bản cũ từ git và so trên 9 bộ thanh).

CHẤT LƯỢNG (`bench/do_nr_wavelet.py`, 4 ảnh R5m2 thu 1600 px + nhiễu tổng hợp, mức `color` tốt nhất
của MỖI cách; ΔE màu so ảnh sạch · ΔE trên 5% pixel có viền màu thật mạnh nhất · SSIM a/b):

                         chưa khử                guided                 wavelet
    nhẹ   (~ISO 3200)    2,27 · 2,36 · 0,935     1,38 · 2,45 · 0,975    1,25 · 2,15 · 0,978
    vừa   (~ISO 6400)    4,48 · 4,68 · 0,806     1,80 · 3,02 · 0,955    1,62 · 3,02 · 0,963
    nặng  (~ISO 12800)   8,65 · 9,15 · 0,549     3,86 · 4,85 · 0,843    2,11 · 3,68 · 0,942

Guided vẫn là mặc định: ở ảnh nhẹ hai cách gần nhau, và không một preset cũ nào được đổi pixel. Chỗ
wavelet thắng hẳn là ảnh tiệc tối — ngưỡng cạnh của guided là HẰNG (`CHROMA_EPS_MAX`), nhiễu màu vượt
ngưỡng ấy thì bị giữ như cạnh; ngưỡng của wavelet đo lại từ MAD của chính ảnh ở từng tầng. Guided ở
mức tốt nhất cho ảnh nhẹ còn làm viền LOANG hơn chưa khử (2,45 so với 2,36); wavelet thì không.

CHI PHÍ (`bench/do_nr_wavelet.py --gio` / `--45mp`, 24/09, hai lượt, máy đang tải load 5–13 / 18 nhân):
    1067×1600, nhỏ nhất 5 lần       guided color 43 ms · wavelet color 62–64 ms · impulse 29–31 ms ·
                                    wavelet + impulse 83–90 ms · guided + luminance 64–70 ms ·
                                    wavelet + luminance 87–91 ms
    5464×8192 (45 MP), một lần      guided 1,4–1,5 s · wavelet 2,6–2,9 s · impulse 1,5–1,6 s ·
                                    wavelet + impulse 3,4–3,8 s; RSS đỉnh của bước: guided +4,45 GB ·
                                    wavelet +5,13 GB · impulse +3,98 GB · cả hai +5,18 GB
Mọi ca ở khung xem vẫn dưới trần 150 ms nên KHÔNG hạ mẫu (cùng luật trên). Bước này ở TRƯỚC điểm cắt
PortraitCache như nhánh guided: kéo thanh nhóm SAU điểm cắt (làm nét, hạt, nền…) trúng đệm, không trả
lại giá này.

=================================================================================================
MỌI BÁN KÍNH THEO TỈ LỆ ẢNH, KHÔNG BAO GIỜ THEO PIXEL TUYỆT ĐỐI
=================================================================================================
Người dùng duyệt ở 1600 px rồi xuất ở 5464 px. Một bán kính 4 px cố định là 4 px ở bản xem
trước và vẫn 4 px ở bản xuất — tức là ở bản xuất nó chỉ còn tác dụng bằng 1/3,4. Hạt cũng vậy:
hạt 3,75 px cố định trên ảnh 5464 px, xem vừa khung, nhỏ đến mức biến mất. Nên mọi hằng số ở
đây là TỈ LỆ so với cạnh dài, và mốc quy chiếu là `GRAIN_CELL_REF = 1600`.
"""
from __future__ import annotations

import os
import threading

import cv2
import numpy as np

from . import core, noise_wavelet
from .params import NoiseParams

#: Hệ số độ sáng Rec.709 theo thứ tự BGR. Chép lại thay vì import từ `grading` — `grading` là
#: module màu, và bắt một module nhiễu phụ thuộc vào nó chỉ để lấy ba con số là buộc hai thứ
#: không liên quan vào nhau.
_LUMA_BGR = np.array([0.0722, 0.7152, 0.2126], dtype=np.float32)

#: Thang của kênh Lab do OpenCV trả về cho ảnh float32: L trong 0..100, a/b quanh ±127.
#: Chia về 0..1 trước khi lọc để mọi hằng số ngưỡng bên dưới đọc được như "bao nhiêu phần của
#: dải" thay vì "bao nhiêu đơn vị Lab" — hai thang khác nhau 128 lần, và trộn nhầm là ngưỡng
#: lệch hai bậc độ lớn mà không có gì kêu lên.
_L_SCALE = 100.0
_AB_SCALE = 128.0


# =================================================================================================
# Ba cổng
# =================================================================================================


def reduces(p: NoiseParams | None) -> bool:
    """CHỈ phần khử. `pipeline` hỏi cổng này trước khi dò mặt. Thanh «Impulse» (HM-RT-22) là phần khử."""
    return p is not None and (core.norm(p.luminance) > 0.0 or core.norm(p.color) > 0.0
                              or _impulse_of(p) > 0.0)


def adds(p: NoiseParams | None) -> bool:
    """CHỈ phần thêm. `pipeline` hỏi cổng này sau phép kẹp biên cuối."""
    return p is not None and core.norm(p.grain_amount) > 0.0


def touched(p: NoiseParams | None) -> bool:
    """Có khử HOẶC có thêm. Dùng cho chỗ nào cần biết cả nhóm có động vào ảnh không."""
    return reduces(p) or adds(p)


#: Hai cách khử nhiễu MÀU cho thanh «Color» (HM-RT-22). `guided` = bộ lọc guided tự dẫn đường có từ trước
#: — MẶC ĐỊNH, trùng bit với mọi preset cũ. `wavelet` = à trous + ngưỡng MAD từng tầng
#: (`noise_wavelet.chroma_wavelet`), cho ảnh tiệc tối ISO 3200–12800. Giá trị lạ ⇒ `guided`.
CHROMA_METHODS = ("guided", "wavelet")


def chroma_method(p: NoiseParams | None) -> str:
    """Cách khử màu ĐÃ CHUẨN HOÁ. Preset cũ không có khoá ⇒ mặc định dataclass `guided`; rác ⇒ `guided`."""
    v = getattr(p, "chroma_method", "guided")
    return "wavelet" if isinstance(v, str) and v.strip().lower() == "wavelet" else "guided"


def _impulse_of(p: NoiseParams | None) -> float:
    """Thanh «Impulse» chuẩn hoá 0..1. Trường MỚI nên đọc nhẹ tay: rác (chuỗi, None) ⇒ 0 = tắt, không ném —
    một khoá hỏng của thanh mới không được kéo đổ cả bước khử nhiễu mà preset cũ vẫn chạy."""
    try:
        return core.norm(getattr(p, "impulse", 0.0))
    except (TypeError, ValueError):
        return 0.0


# =================================================================================================
# KHỬ NHIỄU
# =================================================================================================

#: Bán kính guided filter cho hai kênh màu, tính theo tỉ lệ CẠNH DÀI. 0,008 → 13 px ở 1600,
#: 44 px ở 5464.
#:
#: Lớn gấp hơn ba lần bán kính kênh sáng, và đó là toàn bộ mẹo của khử nhiễu màu: mắt người phân
#: giải màu kém hơn độ sáng khoảng ba lần (đó cũng là lý do JPEG dám lấy mẫu màu 4:2:0), nên có
#: thể làm mượt màu tới mức phá nát nếu làm thế với độ sáng, mà nhìn không thấy mất gì.
CHROMA_RADIUS_FRAC = 0.008

#: Ngưỡng cạnh MÀU của guided filter ở `color_detail = 0`, đơn vị a/b đã chia 128.
#:
#: 0,15 ≈ 19 đơn vị Lab. Chọn theo đo thật chứ không theo cảm giác: chênh lệch a* giữa má hồng
#: và trán trên cùng một khuôn mặt là 6–11 đơn vị, còn ranh giới giữa áo đỏ và nền xám là 40+.
#: Đặt trần ở 19 nghĩa là ngay cả khi kéo `color_detail` về 0, ranh giới quần áo/nền vẫn đứng
#: yên trong khi vệt nhiễu màu trên da bị san phẳng. Thử 0,40 trước: đúng là sạch hơn, nhưng
#: viền cổ áo đỏ loang ra nền 30 px — lỗi kinh điển "color bleeding" của khử nhiễu màu.
CHROMA_EPS_MAX = 0.15

#: Bán kính guided filter cho kênh sáng, theo tỉ lệ cạnh dài. 0,0025 → 4 px ở 1600, 14 px ở 5464.
#:
#: Nhỏ vì nhiễu sáng là thứ tần số CAO. Bán kính lớn không khử được nhiều hơn (nhiễu đã hết sau
#: 3–4 px) mà chỉ ăn thêm vào vân da và tóc.
LUMA_RADIUS_FRAC = 0.0025

#: Ngưỡng cạnh của guided filter dựng ẢNH NỀN kênh sáng, đơn vị L đã chia 100. 0,06 ≈ 15/255.
#:
#: Cố định chứ không suy từ ảnh, và có lý do: bước ước lượng sàn nhiễu bên dưới CẦN một ảnh nền
#: để lấy phần dư ra mà đo. Suy ngưỡng từ chính phần dư đó là vòng tròn. Đặt cố định ở mức
#: "cạnh thật" rồi để bước sau tự hiệu chỉnh theo ảnh là cách gỡ vòng tròn ấy.
#:
#: ĐÃ THỬ 0,02 TRƯỚC, VÀ HỎNG — đáng ghi lại vì nó nghe hợp lý hơn. 0,02 ≈ 5/255 đúng bằng mức
#: nhiễu điển hình, nên trực giác là "đặt ngưỡng ngay tại sàn nhiễu". Nhưng `eps` của guided
#: filter là ngưỡng PHƯƠNG SAI và hệ số của nó là `v/(v+eps)`: đặt `eps` bằng đúng phương sai
#: nhiễu cho hệ số 0,5, tức ẢNH NỀN GIỮ LẠI MỘT NỬA LƯỢNG NHIỄU. Đo được: phương sai vùng phẳng
#: chỉ tụt 39,4% ở `luminance = 100`, trong khi thiết kế nhắm trên 70%. Thanh trượt kéo hết cỡ
#: mà ảnh vẫn nhiễu — người dùng kết luận núm hỏng.
#:
#: 0,06 đẩy hệ số ở vùng phẳng xuống 0,1 (ảnh nền gần như là trung bình hộp) trong khi ở một
#: cạnh biên độ 0,30 nó vẫn là 0,86. Vân da và sợi tóc mảnh KHÔNG mất theo, vì chúng không được
#: ảnh nền bảo vệ mà được phép co ngót bên dưới trả lại — xem `_denoise_luma`. Đó chính là lý do
#: thiết kế tách làm hai tầng: tầng nền được phép làm mạnh tay.
LUMA_EPS = 0.06

#: Ngưỡng co ngót ở `luminance_detail = 0`, tính bằng BAO NHIÊU LẦN sàn nhiễu đo được.
#:
#: 4,0 nghĩa là vùng nào có độ lệch chuẩn cục bộ dưới 4× sàn nhiễu thì bị coi là phẳng và bị san.
#: Đó là mức mạnh nhất còn dùng được: ở 6,0 thì lông mi và sợi tóc lẻ (biên độ ~3–5× sàn) bắt
#: đầu tan ra thành vệt.
LUMA_K_MAX = 4.0


def _selfguided(x: np.ndarray, r: int, eps: float) -> np.ndarray:
    """
    Guided filter TỰ DẪN ĐƯỜNG — làm mượt mà giữ cạnh của chính nó. Bằng `core.guided(x, x, …)`.

    Viết lại thay vì gọi `core.guided` vì trường hợp tự dẫn đường rút gọn được một nửa số phép
    lọc hộp, và ở đây nó chạy ba lần mỗi khung nên phần rút gọn là thật:

        `core.guided` tính `mean_p = box(ch)` và `cov = box(g·ch) − mean_g·mean_p` như hai đại
        lượng riêng. Khi `g` chính là `ch` thì `mean_p ≡ mean_g` và `cov ≡ var_g` — hai phép lọc
        hộp trên 2,5 triệu pixel để tính lại đúng thứ vừa tính xong, cộng hai mảng tạm cỡ ảnh.
        Đo trong CÙNG một lần chạy, ảnh 1600×1600, r = 13: 115,1 ms so với 24,5 ms cho cùng một
        kết quả. (Con số tuyệt đối trôi khá mạnh theo tải máy — 40 ms ở lần đo khác; tỉ số giữa
        hai bản đo trong một lần chạy mới là thứ đáng tin.)

    KHÔNG sửa `core.guided` cho nó tự nhận ra trường hợp này: hàm đó là của cả engine, có tám
    chỗ gọi với ảnh dẫn đường KHÁC ảnh vào, và thêm một nhánh `if guide is src` vào đó là đặt
    một cái bẫy cho bảy chỗ còn lại. Bản rút gọn nằm ở đây, nơi duy nhất dùng nó.

    `test_selfguided_matches_core` chốt hai bản cho cùng một kết quả — không có phép kiểm đó thì
    đây chỉ là một bản sao chép sẽ trôi dạt khỏi bản gốc.
    """
    k = (2 * int(r) + 1, 2 * int(r) + 1)
    box = lambda a: cv2.boxFilter(a, -1, k, borderType=cv2.BORDER_REPLICATE)   # noqa: E731
    mean = box(x)
    var = box(x * x) - mean * mean
    a = var / (var + float(eps))
    return (box(a) * x + box(mean - a * mean)).astype(np.float32)


def _radius(shape, frac: float, minimum: int = 1) -> int:
    """
    Tỉ lệ → bán kính pixel, quy chiếu theo CẠNH DÀI của ảnh.

    Cạnh dài chứ không phải cạnh ngắn hay diện tích: người dùng xem ảnh vừa khung, và cái quyết
    định "một chi tiết to bằng bao nhiêu trên màn hình" là cạnh dài. Dùng cạnh ngắn thì ảnh
    panorama 5000×1200 nhận cùng bán kính với ảnh vuông 1200×1200, dù trên màn hình chúng được
    thu nhỏ khác nhau hơn bốn lần.
    """
    ref = float(max(int(shape[0]), int(shape[1])))
    return max(int(minimum), int(round(ref * float(frac))))


def _denoise_luma(lum: np.ndarray, strength: float, detail: float, shape) -> np.ndarray:
    """
    Khử nhiễu kênh L. `lum` đã chia về 0..1. Trả mảng cùng dạng.

    ==========================================================================================
    VÌ SAO KHÔNG CHỈ LÀ MỘT BỘ LỌC BẢO TOÀN CẠNH
    ==========================================================================================
    Bilateral hay guided một mình phân biệt được CẠNH với vùng phẳng, nhưng không phân biệt được
    VÂN với NHIỄU — cả hai đều là dao động biên độ nhỏ, và đó đúng là thứ `luminance_detail`
    phải điều khiển. Nên ở đây bộ lọc chỉ dựng ẢNH NỀN, còn quyết định giữ lại bao nhiêu nằm ở
    một phép co ngót kiểu Wiener trên phần dư:

        nền   = guided(L, tự dẫn đường)
        dư    = L − nền
        v     = phương sai cục bộ của dư
        w     = v / (v + t²)          → 0 ở vùng phẳng, → 1 ở cạnh và vân mạnh
        giữ   = w + (1 − w)·(1 − strength)
        ra    = nền + dư · giữ

    Ở `strength = 0` thì `giữ = 1` nên `ra = nền + dư = L` ĐÚNG TỪNG BIT, bất kể bộ lọc nền làm
    gì. Bất biến "mặc định không đổi ảnh" không phải nhờ một câu `if` chặn ở ngoài mà nằm trong
    chính công thức — thứ duy nhất không hỏng được khi ai đó sửa chỗ khác.

    ==========================================================================================
    `t` SUY TỪ CHÍNH BỨC ẢNH, KHÔNG PHẢI HẰNG SỐ
    ==========================================================================================
    Bản đầu tiên đặt `t` cố định theo `luminance_detail`. Kết quả: ảnh ISO 100 sạch bị san phẳng
    hết vân da ở cùng một vị trí thanh trượt mà ảnh ISO 6400 gần như không nhúc nhích. Người
    dùng phải học lại thanh trượt cho từng bức, tức là thanh trượt vô nghĩa.

    Bây giờ `t = K(detail) × sàn nhiễu`, với sàn nhiễu = TRUNG VỊ của độ lệch chuẩn cục bộ trên
    toàn ảnh. Trung vị chứ không phải trung bình: nửa số pixel của một bức ảnh chân dung là nền
    và da phẳng, nên trung vị rơi đúng vào vùng phẳng — chính là định nghĩa của sàn nhiễu. Trung
    bình thì bị tóc và vải kéo lên gấp ba.

    Ở `detail = 100` thì `K = 0`, `t = 0`, `w = 1` ở mọi nơi có dao động → KHÔNG làm phẳng gì
    hết, đúng như hợp đồng mô tả. Không phải "gần như không": bằng 0 tuyệt đối.
    """
    r = _radius(shape, LUMA_RADIUS_FRAC, 1)
    base = _selfguided(lum, r, LUMA_EPS * LUMA_EPS)
    d = lum - base

    k = (2 * r + 1, 2 * r + 1)
    v = cv2.boxFilter(d * d, -1, k, borderType=cv2.BORDER_REPLICATE)

    # Lấy mẫu thưa để tính trung vị: `np.median` trên 2,5 triệu số là ~45 ms, trên 40 nghìn số
    # là dưới 1 ms, và sai số ước lượng trung vị với 40 nghìn mẫu là dưới 1%. Bước nhảy suy từ
    # kích thước ảnh nên KHÔNG ngẫu nhiên — hai lần render cùng ảnh cho cùng một sàn nhiễu.
    st = max(1, min(int(lum.shape[0]), int(lum.shape[1])) // 128)
    floor = float(np.median(np.sqrt(np.maximum(v[::st, ::st], 0.0))))

    t = floor * (LUMA_K_MAX * (1.0 - detail) ** 2)
    if t <= 0.0:
        return lum
    w = v / (v + t * t)
    keep = w + (1.0 - w) * (1.0 - strength)
    return (base + d * keep).astype(np.float32)


def reduce(bgr: np.ndarray, p: NoiseParams | None) -> np.ndarray:
    """
    Khử nhiễu. `bgr` float32 BGR 0..1 GAMMA. Trả mảng mới, KHÔNG kẹp biên.

    ==========================================================================================
    VÌ SAO TRẢ VỀ `bgr + Δ` CHỨ KHÔNG TRẢ THẲNG ẢNH DỰNG LẠI TỪ Lab
    ==========================================================================================
    Hai lý do, và cả hai đều là lỗi thật đã gặp:

    1. `core.to_lab` KẸP đầu vào về 0..1, còn `core.from_lab` kẹp đầu ra. Bước này chạy ngay sau
       bước màu, nơi Levels và Curve hoàn toàn có thể đẩy một kênh lên 1,3 một cách hợp lệ —
       chuỗi còn nhiều bước phía sau để kéo nó về. Trả thẳng ảnh từ Lab là CẮT CỤT vùng sáng ở
       giữa chuỗi, đúng cái mà `pipeline` ghi rõ là chỉ được làm một lần ở cuối. Lấy hiệu rồi
       cộng vào ảnh gốc thì phần vượt biên đi thẳng qua, nguyên vẹn.

    2. Phép quay vòng BGR→Lab→BGR của OpenCV ở float32 sai số cỡ 3e-5 (đo trên ảnh ngẫu nhiên
       48×48). Nhỏ, nhưng nó là sai số MỘT CHIỀU và nó có mặt ngay cả khi không khử gì. Lấy
       hiệu của hai lần dựng lại — một từ Lab gốc, một từ Lab đã sửa — thì sai số ấy TRỪ ĐI
       nhau. Nhờ vậy `color = 0` mà `luminance > 0` không hề đụng vào a/b, và ngược lại.

    Cái giá là một lần `cvtColor` thêm (~6 ms ở 1600 px). Đổi 6 ms lấy hai bất biến trên là rẻ.
    """
    if p is None or not reduces(p):
        return bgr
    try:
        img = bgr if bgr.dtype == np.float32 else bgr.astype(np.float32)
        lab = core.to_lab(img)
        # HM-RT-22 — KHỬ XUNG TRƯỚC MỌI BƯỚC KHỬ KHÁC: một pixel nóng lọt vào bộ lọc màu/sáng bị trải thành
        # vết loang cỡ bán kính lọc, và bộ ước lượng sàn nhiễu/MAD đọc nó thành nhiễu. `nguon` LÀ `lab` (cùng
        # mảng) khi thanh ở 0 hoặc không có xung nào ⇒ mọi dòng dưới chạy đúng như trước, trùng bit. `ref`
        # vẫn dựng từ `lab` GỐC — phần xung bị thay đi vào `out − ref` như mọi thay đổi khác.
        xs = _impulse_of(p)
        nguon = noise_wavelet.impulse(lab, xs) if xs > 0.0 else lab
        # `nguon` MỚI (đã thay xung) thì ghi thẳng lên nó — bớt một bản 537 MB ở 45 MP. An toàn vì mỗi
        # bước dưới đọc xong kênh của nó (ra mảng mới) rồi mới ghi đúng kênh ấy, và không bước nào đọc
        # lại kênh bước trước đã ghi. `nguon is lab` (mặc định) thì PHẢI chép: `lab` còn dựng `ref`.
        out_lab = nguon if nguon is not lab else lab.copy()

        cs = core.norm(p.color)
        if cs > 0.0 and chroma_method(p) == "wavelet":
            # Khi `out_lab` khác bộ nhớ với `nguon`, ghi thẳng từng dải wavelet vào `out_lab[:, :, 1:3]`
            # để tránh thêm một bản sao 192–358 MB trên ảnh 24–45 MP.
            if out_lab is not nguon:
                noise_wavelet.chroma_wavelet(nguon, cs, core.norm(p.color_detail), dst=out_lab[:, :, 1:3])
            else:
                out_lab[:, :, 1:3] = noise_wavelet.chroma_wavelet(nguon, cs, core.norm(p.color_detail))
        elif cs > 0.0:
            r = _radius(img.shape, CHROMA_RADIUS_FRAC, 2)
            # `eps` của guided filter là ngưỡng PHƯƠNG SAI, nên phải bình phương biên độ cạnh.
            # Quên bình phương là ngưỡng lệch đúng 6,7 lần ở giữa thang — vẫn "chạy", vẫn đổi
            # ảnh, chỉ là bảo toàn cạnh sai hẳn mức. Không phép đo max|Δ| nào bắt được.
            eps = (CHROMA_EPS_MAX * (1.0 - core.norm(p.color_detail))) ** 2 + 1e-9
            for ch in (1, 2):
                v = nguon[:, :, ch] * (1.0 / _AB_SCALE)
                sm = _selfguided(v, r, eps)
                out_lab[:, :, ch] = (v + cs * (sm - v)) * _AB_SCALE

        ls = core.norm(p.luminance)
        if ls > 0.0:
            lum = nguon[:, :, 0] * (1.0 / _L_SCALE)
            out_lab[:, :, 0] = _denoise_luma(
                lum, ls, core.norm(p.luminance_detail), img.shape) * _L_SCALE

        # Giải phóng lần lượt `lab`/`nguon` → `out_lab` → `ref` và cộng dồn tại chỗ trên `out`:
        # giữ đúng thứ tự float32 `(out - ref) + img` (trùng bit từng float) mà cắt đỉnh RAM gần một nửa.
        if nguon is not lab and nguon is not out_lab:
            del nguon
        else:
            nguon = None
        ref = core.from_lab(lab)
        del lab
        out = core.from_lab(out_lab)
        del out_lab
        out -= ref
        del ref
        out += img
        return out
    except Exception:
        # Hợp đồng của engine: hỏng thì trả ảnh vào, không ném. Một bức trong lô 400 tấm có
        # kênh lạ hay kích thước 1 px không được phép làm chết cả lượt xuất.
        return bgr


# =================================================================================================
# THÊM HẠT
# =================================================================================================

#: Độ lệch chuẩn của hạt ở `grain_amount = 100`, thang gamma 0..1. 0,05 ≈ 12,8/255.
#:
#: Đo trên phim thật để chọn: Portra 400 quét 4000 dpi cho sigma ~4/255 ở trung gian, Tri-X đẩy
#: 1600 cho ~11/255. Đặt trần ở 12,8 nghĩa là thanh kéo hết cỡ vừa qua mức phim hạt to nhất còn
#: được coi là đẹp — cao hơn nữa chỉ còn là hỏng ảnh, và người dùng không cần một nửa thanh
#: trượt để chọn giữa các mức độ hỏng.
GRAIN_SIGMA = 0.05

#: Độ lệch chuẩn của hạt DA ở `skin.grain_amount = 100`, thang gamma 0..1. 0,0235 ≈ 6/255.
#:
#: KHÁC HẲN `GRAIN_SIGMA` ở trên, và để chung file này chính là để không ai nhầm hai cái:
#:   `noise.grain_amount`  lớp hạt SÁNG TÁC phủ TOÀN ảnh, trần 12,8/255 (chất phim)
#:   `skin.grain_amount`   lượng hạt TRẢ LẠI cho vùng DA sau khi làm mịn, trần 6/255
#: Hai thanh, hai việc, hai trần — dùng chung một trần là thanh da kéo tới nửa đường đã rắc
#: lượng hạt của một cuộn Tri-X đẩy 1600 lên đúng chỗ vừa bỏ công làm mịn.
#:
#: 6/255 LÀ SỐ ĐO, KHÔNG PHẢI SỐ CHỌN. Lượng hạt mà engine TỰ đo được (`measure_noise` ở vùng
#: ngoài mask da × `t.grain_match`, tức đúng mức thanh này ghi đè) trên sáu ảnh studio của repo,
#: ở cả hai khổ 1200 và 1600 px:
#:
#:     demo_train_1   1,72–1,88     demo_train_19  2,99–3,01     demo_train_20  2,55–2,56
#:     demo_train_33  2,05–2,06     demo_train_44  2,14–2,38     BCPP_03062026  1,56–1,67
#:
#: Dải thật là 1,56–3,01/255. Trần 6 cho ĐÚNG GẤP ĐÔI ca ồn nhất đo được — đủ để người chụp ISO
#: cao kéo lên mà không biến thanh này thành thanh hạt-nghệ-thuật thứ hai. Trùng số với
#: `background.BG_GRAIN_MAX` (hạt trả về nền sau khi làm mờ) là CỐ Ý: cùng một câu hỏi ("bù lại
#: lượng hạt đã mất"), cùng một mức trần, nên hai thanh nói cùng một ngôn ngữ.
SKIN_GRAIN_MAX = 6.0 / 255.0

#: Cỡ Ô LƯỚI sinh nhiễu, tính bằng pixel TRÊN ẢNH QUY CHIẾU 1600 px, ứng với `grain_size` 0 và
#: 100. Ở kích thước khác, nhân theo tỉ lệ cạnh dài — đó là toàn bộ cơ chế giữ cho hạt trông
#: cùng cỡ ở 1600 và ở 5464.
GRAIN_CELL_MIN, GRAIN_CELL_MAX = 1.0, 12.0
GRAIN_CELL_REF = 1600.0

#: Mức TÁCH KÊNH của ba loại hạt: 0 = ba kênh dùng chung một trường nhiễu (đơn sắc tuyệt đối),
#: 1 = ba kênh độc lập hoàn toàn.
#:
#: Ba con số này là thứ làm ba loại NHÌN KHÁC NHAU chứ không phải ba hệ số biên độ:
#:   film 0,35 — phim màu có ba lớp thuốc nhuộm, hạt ba lớp không trùng nhau nên có màu, nhưng
#:               chúng nằm chồng và tương quan mạnh, nên tách vừa phải.
#:   digital 0,70 — nhiễu cảm biến qua ma trận Bayer và khử khảm: nhiễu màu là thứ NỔI BẬT nhất,
#:               rõ hơn cả nhiễu sáng. Đây chính là cái làm ảnh ISO cao trông "bẩn".
#:   mono 0 — chỉ kênh sáng. Bằng 0 CHÍNH XÁC, không phải 0,01: bộ kiểm đo phương sai kênh màu
#:               phải ra đúng số 0, và chỉ có `k = 0` mới cho điều đó sau khi qua cả phép nắn
#:               `_shape` lẫn phép chuẩn hoá.
_KIND_SPLIT = {"film": 0.35, "digital": 0.70, "mono": 0.0}

#: Số mũ của mặt nạ độ sáng cho hạt phim. `w = (4·Y·(1−Y))^FILM_TOE`.
#:
#: Hạt phim là các tinh thể bạc ĐÃ PHẢN ỨNG. Vùng cháy thì mọi tinh thể đều phản ứng nên không
#: còn chỗ cho biến thiên; vùng đen thì không tinh thể nào phản ứng. Cả hai đầu đều MỊN, và
#: trung gian là nơi hạt to nhất. Đây là khác biệt lớn nhất giữa hạt phim và nhiễu số, và cũng
#: là thứ mà một bản cài "ba loại chỉ khác biên độ" không bao giờ tái tạo được.
#:
#: 0,7 chứ không phải 1,0: với số mũ 1 thì ở Y = 0,15 mặt nạ chỉ còn 0,51, tức là vùng tối gần
#: như sạch hạt và ảnh trông như bị khử nhiễu một nửa. 0,7 nâng chỗ đó lên 0,63 — vẫn nhẹ hơn
#: trung gian rõ rệt mà không thành hai vùng tách bạch.
FILM_TOE = 0.7

#: Số mũ nắn hạt ở `grain_roughness = 0`; ở 100 là NGHỊCH ĐẢO của nó, ở 50 đúng bằng 1.
#:
#: >1 dồn giá trị về gần 0 nên hạt thưa và mềm; <1 đẩy giá trị ra hai biên nên hạt đanh, gần
#: nhị phân, giống phim đẩy sáng. Biên độ KHÔNG đổi theo thanh này — sau khi nắn, trường nhiễu
#: được chuẩn hoá lại về độ lệch chuẩn 1. Nếu không chuẩn hoá thì `grain_roughness` biến thành
#: thanh `grain_amount` thứ hai, và người dùng có hai núm làm cùng một việc.
#:
#: Nội suy trong thang LOGARIT (`2,2^(1−2r)`) chứ không tuyến tính giữa 1,8 và 0,45, vì hai lý
#: do và cái thứ hai mới là lý do thật:
#:   · số mũ là đại lượng nhân, nên "mềm gấp đôi" và "đanh gấp đôi" phải đối xứng qua 1,0. Thang
#:     tuyến tính đặt điểm trung tính ở 59,3 trên thanh trượt — lệch tâm mà không ai giải thích được.
#:   · ở ĐÚNG mặc định 50 thì số mũ bằng 1,0 CHÍNH XÁC, nên `_shape` thoát ngay. Phép luỹ thừa
#:     trên 7,7 triệu số float32 tốn 33 ms và `np.sign` thêm 38 ms nữa; thang tuyến tính cho số
#:     mũ 1,125 ở mặc định, tức là trả 71 ms mỗi khung cho một phép nắn gần như không nhìn thấy.
ROUGH_GAMMA_SPAN = 2.2


def _seed(h: int, w: int) -> int:
    """
    Seed suy từ KÍCH THƯỚC ảnh, không bao giờ từ thời gian.

    Đây không phải chuyện sạch sẽ mà là chuyện dùng được: preview render lại mỗi lần kéo bất kỳ
    thanh nào. Nhiễu đổi giữa hai khung là ảnh RUNG lên như nhiễu TV, và người dùng không thể
    đánh giá được thanh trượt họ đang kéo. Seed theo kích thước cũng có nghĩa là hai bức khác
    kích thước trong cùng một lô nhận hai trường hạt khác nhau — đúng điều mong muốn, vì hạt
    giống hệt nhau trên hai bức liền kề trông như vết bẩn trên ống kính.

    Hai số nhân là hằng số băm không gian quen thuộc (Teschner 2003); XOR chúng phân tán tốt
    cho các cặp (h, w) gần nhau, thứ mà `h * 10000 + w` không làm được.
    """
    return ((int(h) * 73856093) ^ (int(w) * 19349663) ^ 0x5F3759DF) & 0x7FFFFFFF


def _cell_px(size: float, h: int, w: int) -> float:
    """Cỡ ô lưới bằng pixel THỰC của ảnh này, quy đổi từ mốc 1600 px."""
    s = core.norm(size)
    ref = GRAIN_CELL_MIN + (GRAIN_CELL_MAX - GRAIN_CELL_MIN) * s
    return ref * float(max(int(h), int(w))) / GRAIN_CELL_REF


def _lattice(h: int, w: int, k: float, cell: float, rng) -> np.ndarray:
    """
    Trường nhiễu Gauss sinh ở LƯỚI THƯA, tách kênh NGAY TRÊN LƯỚI, rồi mới phóng to.

    ==========================================================================================
    VÌ SAO LƯỚI THƯA CHỨ KHÔNG PHẢI "NHIỄU TRẮNG RỒI LÀM MỜ"
    ==========================================================================================
    Làm mờ cho phổ Gauss trơn — nhìn ra SƯƠNG MÙ chứ không ra hạt, vì hạt cần có RÌA. Tệ hơn:
    biên độ tụt theo bán kính làm mờ, nên `grain_size` kéo theo `grain_amount` và hai thanh
    trượt không còn trực giao. Phóng to từ lưới thưa giữ được rìa của từng ô, và đó là cái làm
    hạt trông có HÌNH.

    INTER_CUBIC chứ không INTER_LINEAR: nội suy tuyến tính cho các ô hình thoi cạnh thẳng, và ở
    `grain_size` lớn thì lưới ô vuông hiện rõ thành ca-rô. Cubic vượt biên một chút ở mỗi ô,
    chính phần vượt biên đó bo tròn hạt lại.

    ==========================================================================================
    TÁCH KÊNH TRÊN LƯỚI, KHÔNG PHẢI SAU KHI PHÓNG TO
    ==========================================================================================
    `m + k·(n − m)` là phép TUYẾN TÍNH theo pixel, và `cv2.resize` cũng tuyến tính, nên hai phép
    đổi chỗ được cho ra cùng một kết quả. Làm trên lưới thì nó chạy trên 427×427 thay vì
    1600×1600 — ít hơn 14 lần số phần tử. Đo được: riêng `n.mean(axis=2)` ở đủ độ phân giải tốn
    19 ms, cộng thêm ~15 ms cho ba mảng tạm của `k·(n − m)`.

    Viết dạng `k·n + (1−k)·m` thay vì `m + k·(n − m)`: cùng một biểu thức, nhưng dạng sau cần
    một mảng tạm `(n − m)` cỡ đủ ba kênh, còn dạng trước gộp được `(1−k)/3` vào lúc cộng ba kênh.

    ==========================================================================================
    `cell <= 1`: KHÔNG có lưới nào thưa hơn pixel
    ==========================================================================================
    Sinh thẳng ở đủ độ phân giải. Đây cũng là lý do hạt MỊN NHẤT không bất biến độ phân giải khi
    xuống dưới ~1600 px: ở ảnh 800 px, `grain_size = 0` đòi ô 0,5 px, mà nửa pixel thì không tồn
    tại. Giới hạn vật lý chứ không phải lỗi cài đặt — và nó chỉ chạm tới `grain_size` dưới ~15;
    từ đó trở lên ô đã trên 2 px ngay cả ở 800 px, và bất biến giữ đúng.
    """
    mono = k <= 0.0
    if cell <= 1.0:
        lh, lw = h, w
    else:
        lh = max(2, int(round(h / cell)))
        lw = max(2, int(round(w / cell)))

    if mono:
        lat = rng.standard_normal((lh, lw), dtype=np.float32)
    else:
        n = rng.standard_normal((lh, lw, 3), dtype=np.float32)
        m = (n[:, :, 0] + n[:, :, 1] + n[:, :, 2]) * np.float32((1.0 - k) / 3.0)
        lat = n * np.float32(k) + m[..., None]

    if (lh, lw) != (h, w):
        lat = cv2.resize(lat, (w, h), interpolation=cv2.INTER_CUBIC)
    lat = lat.astype(np.float32, copy=False)
    # Đơn sắc trả về mảng 2 chiều rồi mở trục kênh bằng `None` — đó là một KHUNG NHÌN, ba kênh
    # dùng chung đúng một vùng nhớ. Nhờ vậy hiệu giữa hai kênh bằng 0 tuyệt đối, không phải
    # "nhỏ hơn epsilon". `np.repeat` sẽ sao chép ra ba mảng và đánh mất tính chất đó ngay khi có
    # ai đó thêm một phép tính theo kênh vào giữa.
    return lat[..., None] if lat.ndim == 2 else lat


def _shape(d: np.ndarray, rough: float) -> np.ndarray:
    """
    Nắn độ tương phản của hạt bằng một hàm luỹ thừa LẺ, giữ nguyên dấu.

    Chia cho đỉnh trước khi luỹ thừa để đối số luôn nằm trong 0..1 — ngoài khoảng đó thì `x^0,45`
    và `x^2,2` đi ngược chiều nhau và thanh trượt đảo tác dụng ở đuôi phân bố.

    Hàm lẻ và đơn điệu nên nó KHÔNG sinh ra màu: nếu ba kênh đang bằng nhau (loại "mono") thì sau
    khi nắn chúng vẫn bằng nhau ĐÚNG TỪNG BIT. Bản đầu tiên nắn theo độ lớn của vector ba kênh
    rồi chia lại — toán học đẹp hơn, nhưng nó làm rò 1e-7 sang phương sai kênh màu của "mono",
    và bộ kiểm đòi con số đó bằng 0 chứ không phải nhỏ.

    VIẾT `d · (|d|/đỉnh)^(g−1)` CHỨ KHÔNG `dấu(d) · (|d|/đỉnh)^g · đỉnh`. Hai biểu thức bằng
    nhau về đại số — nhân `|d|` vào trong luỹ thừa là xong — nhưng dạng thứ hai gọi `np.sign`,
    và `np.sign` trên 7,7 triệu số float32 tốn 38,2 ms. Đo được, không phải phỏng đoán: nó là
    khoản đắt thứ hai của cả hàm `add`, sau chính bộ sinh ngẫu nhiên.
    """
    g = float(ROUGH_GAMMA_SPAN) ** (1.0 - 2.0 * rough)
    if abs(g - 1.0) < 1e-6:
        return d
    a = np.abs(d)
    peak = float(a.max())
    if peak < 1e-8:
        return d
    np.multiply(a, np.float32(1.0 / peak), out=a)
    # Sàn 1e-9: ở `g < 1` thì `0^(g−1)` là chia cho 0. Một mẫu Gauss bằng đúng 0,0 là chuyện
    # hiếm nhưng `cv2.resize` thì sinh ra số 0 thật ở chỗ hai ô lưới trái dấu cắt nhau.
    np.maximum(a, np.float32(1e-9), out=a)
    return (d * (a ** np.float32(g - 1.0))).astype(np.float32)


# =================================================================================================
# MEMO TRƯỜNG HẠT — R1 track C (số đo do2/do5 06/08 lúc dựng; nghiệm thu `engine/tests/test_roi_brush.py`)
# =================================================================================================
# Trường hạt KHÔNG phụ thuộc nội dung ảnh: seed suy từ (h, w) (`_seed`), lưới dựng từ shape,
# chuẩn hoá bằng sd của CHÍNH trường. Cùng khoá ⇒ cùng chuỗi phép ⇒ cùng mảng TỪNG BIT (do2 §5
# đã đo: hai lần sinh cùng khung trùng bit tuyệt đối). Memo trả lại ĐÚNG mảng đã sinh lần trước
# nên đầu ra trùng bit THEO CẤU TẠO — mặc định bật, không cần đo từng ảnh.
#
# Giá đo @1600 (do5): sinh trường 6,2 ms trong 24,9 ms của cả `add` — memo bỏ đúng phần đó ở MỌI
# khung render có hạt bật, kể cả khung heal (nét heal đổi nội dung ảnh nhưng KHÔNG đổi shape).
#
# `grain_amount` CỐ Ý không vào khoá (nhân SAU memo, dòng cuối `add`) ⇒ kéo thanh amount vẫn HIT.
# `grain_size` vào qua `cell` — digital ép cell=1.0 nên đổi size vẫn HIT, đúng hành vi
# bỏ-qua-size hiện có. `rng` tạo BÊN TRONG từ seed(h, w) — không nhận rng ngoài, khỏi lệ thuộc
# trạng thái người gọi.

#: Trần khổ được memo: preview ≤1600 (20,4 MB trường (h,w,3) f32) lọt; khổ xuất 45 MP (trường
#: 239 MB) đi đường cũ — xuất chạy MỘT lần mỗi ảnh, memo không cứu gì mà RAM thì nổ. Cùng con
#: số với trần các đệm khung khác (2,3 MP ↔ 1600×1440).
_FIELD_MEMO_MAX_PX = 2_300_000

#: TẮT MEMO ĐỂ ĐO ĐỐI CHỨNG: `RETOUCH_NO_FIELD_MEMO=1` — cùng khuôn `RETOUCH_NO_COLOR_MEMO`/
#: `RETOUCH_NO_PORTRAIT_CACHE`/`RETOUCH_NO_GEOM_CACHE`. Tắt CẢ memo trường hạt lẫn memo field
#: vignette (vignette.py đọc cùng tên biến) — một công tắc cho trọn R1.
_FIELD_MEMO_OFF = os.environ.get("RETOUCH_NO_FIELD_MEMO") == "1"


class _TruongMemo:
    """Một ô memo K=1 cho tiến trình — khuôn y hệt `color._DoanMemo`."""

    __slots__ = ("lock", "key", "arr")

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.key: "tuple | None" = None
        self.arr: "np.ndarray | None" = None


_TRUONG_MEMO = _TruongMemo()


def _truong_hat(h: int, w: int, kind: str, cell: float, rough: float) -> "np.ndarray | None":
    """
    Trường hạt đã CHUẨN HOÁ sd=1 — đúng ba dòng `_lattice → _shape → d·(1/sd)` của `add` cũ,
    nguyên văn từng phép để giữ trùng bit. Trả `None` khi trường suy biến (sd < 1e-8, giữ lối
    thoát cũ của `add`).

    Mảng memo bị KHOÁ CHỈ-ĐỌC ngay khi cất — bất biến chung với ba ô đệm khung. Các phép sau
    trong `add` (`d * wgt`, `img + d*k`) đều SINH MẢNG MỚI, không ghi vào `d`; test ghi-thử
    phải ném `ValueError` (tests/test_roi_brush.py).
    """
    key = (int(h), int(w), kind, float(cell), float(rough))
    dung_memo = (not _FIELD_MEMO_OFF) and int(h) * int(w) <= _FIELD_MEMO_MAX_PX
    if dung_memo:
        with _TRUONG_MEMO.lock:
            if _TRUONG_MEMO.arr is not None and _TRUONG_MEMO.key == key:
                return _TRUONG_MEMO.arr
    rng = np.random.default_rng(_seed(h, w))
    d = _lattice(h, w, _KIND_SPLIT[kind], cell, rng)
    d = _shape(d, rough)
    sd = float(d.std())
    if sd < 1e-8:
        return None
    d = d * (1.0 / sd)
    if dung_memo:
        d.setflags(write=False)
        with _TRUONG_MEMO.lock:
            _TRUONG_MEMO.key = key
            _TRUONG_MEMO.arr = d
    return d


def add(bgr: np.ndarray, p: NoiseParams | None,
        cua_so: "tuple[int, int, int, int] | None" = None, *, don_sac: bool = False) -> np.ndarray:
    """
    Rải hạt. `bgr` float32 BGR 0..1 GAMMA. Trả mảng mới, KHÔNG kẹp biên.

    `don_sac=True` (HM-RT-05 — pipeline truyền khi ĐEN TRẮNG bật): trường hạt lấy mức tách kênh
    của «mono» (k = 0 — ba kênh cùng một vùng nhớ) nhưng GIỮ cỡ ô lưới và mặt nạ độ sáng của loại đang
    chọn. Hạt phim đen trắng là bạc, không có màu: đo 24/09 (mat_demo @1200, đen trắng bật) hạt «film» 100
    để lại chênh kênh u8 TB 6,1 · p99 21 · max 44 (80,6 % pixel ≥ 3), «digital» 100 TB 17,5 — lấm tấm màu
    trên ảnh xám. Trường đã chuẩn hoá sd = 1 nên cường độ hạt không đổi. Mặc định False = đường cũ từng phép.

    `cua_so = (y0, x0, H, W)`: `bgr` chỉ là MẢNH của một khung H×W, gốc mảnh tại (y0, x0) —
    đường ROI đuôi (pipeline `_thu_roi_duoi`). Khi đó seed, cỡ ô lưới
    và trường hạt đều tính theo KHUNG ĐẦY (H, W) rồi CẮT LÁT đúng cửa sổ — tuyệt đối KHÔNG
    sinh trường theo shape mảnh: seed suy từ (h, w) nên trường mảnh là một trường KHÁC HẲN,
    đo được lệch 43,8/255 khi dựng đường ROI đuôi. Lát cắt của trường memo
    R1 thì trùng bit theo cấu tạo: cùng mảng, cùng phần tử. Mặc định `None` = đường cũ nguyên
    văn từng phép.

    ==========================================================================================
    BA KÊNH ĐƯỢC TÁCH BẰNG BA LẦN BỐC, KHÔNG PHẢI BỐN — chi tiết ở `_lattice`
    ==========================================================================================
    Cách hiển nhiên là bốc một trường "sáng" và ba trường "màu" rồi trộn — bốn lần bốc. Ở đây
    bốc ba trường độc lập rồi tách bằng `k·n + (1−k)·trung_bình_ba_kênh`.

    Ba lần bốc thay vì bốn là bớt 25% chi phí ngẫu nhiên, và với "digital" ở 5464 px thì đó là
    20 triệu số — không nhỏ. Quan trọng hơn: ở `k = 0` thì cả ba kênh là cùng MỘT vùng nhớ, nên
    hiệu hai kênh màu bằng 0 tuyệt đối chứ không phải "gần 0". Cách bốn-trường không cho được
    điều đó vì nó cộng `0 × trường_màu`, và `0 × x` vẫn phải đi qua một phép nhân float.

    ==========================================================================================
    CHUẨN HOÁ ĐỘ LỆCH CHUẨN VỀ 1 TRƯỚC KHI NHÂN BIÊN ĐỘ — BẮT BUỘC
    ==========================================================================================
    Ba thứ làm tụt (hoặc đội) độ lệch chuẩn của trường nhiễu, mỗi thứ một kiểu. Sigma ĐO ĐƯỢC
    trước khi chuẩn hoá, `grain_size` mặc định, ảnh 1600×1600:

        mono 0,857      digital 0,812      film 0,552

    Tức là ở cùng một `grain_amount`, hạt phim sẽ NHẠT HƠN hạt mono 36% — người dùng đổi loại
    hạt và thấy cường độ tụt, rồi đi kéo `grain_amount` để bù. Ba nguồn của khoảng chênh đó:
      · tách kênh — var = 1/3 + 2k²/3, tức 0,33 ở mono và 0,66 ở digital. Đây là nguồn LỚN NHẤT.
      · phóng to từ lưới thưa: sigma còn 0,857. Đo ở bốn cỡ ô 2 / 3,75 / 6 / 12 px và ra
        0,853–0,858 — gần như KHÔNG phụ thuộc cỡ ô, trái với phỏng đoán ban đầu là "ô càng to
        càng tụt". Cubic giữ phương sai tốt hơn hẳn phép làm mờ, và đó là thêm một lý do chọn nó.
      · nắn `_shape`: đo được 0,288× ở `roughness = 0` và 2,168× ở 100 — swing 7,5 lần. Không
        chuẩn hoá thì `grain_roughness` là một thanh `grain_amount` thứ hai, mạnh hơn cả cái thật.

    Chuẩn hoá một lần ở đây làm bốn thanh trực giao. `test_grain_amount_is_linear_and_calibrated`
    chốt lại: cả ba loại đều ra đúng 12,75/255 ở `grain_amount = 100`.
    """
    if p is None or not adds(p):
        return bgr
    try:
        img = bgr if bgr.dtype == np.float32 else bgr.astype(np.float32)
        h, w = int(img.shape[0]), int(img.shape[1])
        # Khổ QUY CHIẾU cho seed/cell/trường: khung đầy khi đi đường ROI, chính mảnh khi không.
        if cua_so is None:
            y0, x0, H, W = 0, 0, h, w
        else:
            y0, x0, H, W = (int(v) for v in cua_so)
        kind = p.grain_kind if p.grain_kind in _KIND_SPLIT else "film"

        # "digital" là nhiễu ĐỌC của cảm biến: mỗi photosite một giá trị, không có cơ chế vật lý
        # nào làm hai pixel cạnh nhau giống nhau. Nên nó BỎ QUA `grain_size` — cho nó cỡ hạt là
        # biến nó thành phim mờ, và mất đúng thứ phân biệt hai loại.
        cell = 1.0 if kind == "digital" else _cell_px(p.grain_size, H, W)

        # Trường hạt qua MEMO (R1) — cùng khoá là trả lại ĐÚNG mảng cũ, trùng bit theo cấu tạo.
        # Mảng có thể CHỈ-ĐỌC: hai phép dưới (`d * wgt`, `img + d*k`) đều sinh mảng mới.
        d = _truong_hat(H, W, "mono" if don_sac else kind, cell, core.norm(p.grain_roughness))
        if d is None:
            return img
        if cua_so is not None:
            # LÁT CẮT của trường khung đầy — view chỉ-đọc, các phép sau đều sinh mảng mới.
            d = d[y0:y0 + h, x0:x0 + w]

        if kind == "film":
            y = np.clip(np.tensordot(img, _LUMA_BGR, axes=([2], [0])), 0.0, 1.0)
            wgt = np.power(np.clip(4.0 * y * (1.0 - y), 0.0, 1.0), FILM_TOE).astype(np.float32)
            d = d * wgt[..., None]

        return (img + d * (core.norm(p.grain_amount) * GRAIN_SIGMA)).astype(np.float32)
    except Exception:
        return bgr


def apply(bgr: np.ndarray, p: NoiseParams | None) -> np.ndarray:
    """
    Khử rồi mới thêm — thứ tự đó và không đảo được. Xem docstring đầu file.

    `pipeline` KHÔNG dùng hàm này: nó cần hai nửa ở hai chỗ cách nhau mười mấy bước. Hàm này cho
    những chỗ chỉ cần "áp cả nhóm nhiễu" trong một lần gọi — bộ kiểm, xem trước từng nhóm, và
    các công cụ dòng lệnh.
    """
    return add(reduce(bgr, p), p)
