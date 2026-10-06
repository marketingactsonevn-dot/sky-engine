"""
Biên mềm cho mask — tầng cuối, chạy SAU khi đã biết biên nằm ở đâu.

=================================================================================================
PHÂN CHIA TRÁCH NHIỆM: SEGMENTATION NÓI CHỖ NÀO, MATTING NÓI BAO NHIÊU
=================================================================================================
Segmentation trả lời "pixel này thuộc lớp nào" — câu hỏi chỉ có đáp án 0 hoặc 1. Ở chân tóc thì
câu hỏi đó SAI: pixel ở đó có vài sợi tóc chạy ngang, và đáp án trung thực là một PHÂN SỐ. Ép
về 0/1 rồi làm mịn phía trong ra đúng cái bậc thang người dùng chụp lại được.

Module này KHÔNG dời biên và không phán đoán lại vị trí. Nó trả lời câu hỏi thứ hai — "bao nhiêu
phần trăm pixel này là da" — bằng cách khớp một mô hình tuyến tính cục bộ giữa mask và chi tiết
thật của ảnh, ở đúng độ phân giải đang xử lý.

=================================================================================================
BA THỨ QUYẾT ĐỊNH KIẾN TRÚC FILE NÀY
=================================================================================================

1. PREVIEW PHẢI KHỚP EXPORT.
   Người dùng duyệt ở 1600px rồi xuất ở 5464px — hệ số 5.12 trên bốn ảnh mẫu. Hai chỗ chống đỡ
   bất biến đó:

   · Mọi kích thước là TỈ LỆ THEO IPD, và là SỐ THỰC. Cửa sổ của guided filter ở đây là Gaussian
     chứ không phải hộp, chính vì lý do này: bán kính hộp bắt buộc là số nguyên pixel. Đo bán
     kính hiệu dụng sau khi làm tròn, trên tám giá trị IPD của bốn ảnh mẫu ở hai khổ:
         IPD  182 → xin 3.64 px, được 4  (+9.9%)      IPD  936 → xin 18.7 px, được 20  (+6.8%)
         IPD  329 → xin 6.58 px, được 6  (−8.8%)      IPD 1707 → xin 34.1 px, được 36  (+5.4%)
     Cặp preview/export tệ nhất trong đó lệch nhau 15% chỉ vì làm tròn, và bề rộng biên tỉ lệ
     thẳng với bán kính nên nó đi nguyên vào kết quả. Sigma là số thực, chia cho hệ số hạ mẫu
     nguyên vẫn là số thực, nên sai số này bằng đúng 0.
   · Phần NẶNG (hệ số a, b và dải bất định) tính ở độ phân giải HẠ MẪU THEO IPD, không theo ảnh:
     hạ mẫu sao cho cửa sổ luôn rộng ~2.5 px dù ảnh 1600px hay 5464px. Hai đường vì thế chạy
     cùng một phép tính trên cùng lượng mẫu. Chỉ bước cuối `a·I + b` mới đọc ảnh ở độ phân giải
     thật — và đó đúng là chỗ DUY NHẤT được phép khác nhau, vì ở 5464px sợi tóc phân giải được
     còn ở 1600px thì không. Đó là vật lý, không phải lỗi.

   Đo được sau khi làm cả hai, trên 20 vùng cắt (4 ảnh × chân tóc/hai bên hàm/hai bên má), bề
   rộng biên quy theo IPD lệch giữa preview 1600px và export 5464px: TRUNG VỊ 4.2%, xấu nhất
   17.3% — và trường hợp xấu nhất luôn là chân tóc, nơi ở 5464px sợi tóc phân giải được. Cùng
   phép đo đó trên `core.feather` hiện tại: trung vị 34.1%, xấu nhất 52.3%, và LUÔN một chiều
   (ảnh xuất sắc hơn ảnh vừa duyệt) — xem đề xuất sửa trong `needsFromOwner`.
   Quét rộng hơn: cùng một vùng cắt qua CHÍN độ phân giải 800→5464 px, bề rộng theo IPD tản
   3.1–16.4% (trung vị 6.9% trên 20 chuỗi). Bảng số đầy đủ: `CALIB` ở `engine/bench/do_bien_matte.py`.

2. CHỈ TINH CHỈNH DẢI BẤT ĐỊNH.
   Trong lòng mặt mask đã đúng là 1, ngoài xa đã đúng là 0 — chạy filter ở đó là tính một phép
   đã biết trước kết quả. Đo được: ở 3.5 sigma tính từ biên, filter chỉ còn đổi được 0.002; ở
   5 sigma là 0.00006. Giới hạn theo dải cắt phần phải tính ở khổ xuất xuống còn hộp bao của
   dải, và quan trọng hơn là nó chặn đường guided filter bơm vân da vào mask ở những chỗ không
   liên quan.

3. KHÔNG BAO GIỜ NÉM LỖI.
   Thiếu mặt, mask rỗng, mask đặc kín, guide sai kích thước, ảnh không phải chân dung — mọi
   nhánh đó trả về mask đầu vào đã kẹp biên. Mask hơi thô vẫn dùng được; một exception giữa lúc
   xuất 300 ảnh thì không.

=================================================================================================
VÌ SAO GUIDED FILTER CHỨ KHÔNG PHẢI LÀM MỀM THÔNG THƯỜNG
=================================================================================================
Gaussian không biết gì về ảnh: nó trải biên đều ra hai phía, chỗ nào cũng mềm như nhau kể cả khi
ngay đó có một mép tóc sắc lẹm. Guided filter khớp `α = a·I + b` trên từng cửa sổ, nên nơi ảnh
có biên thì alpha có biên, nơi ảnh phẳng thì alpha chuyển mượt.

Đo thẳng điều đó: trên 20 vùng cắt, so BƯỚC NHẢY lớn nhất của alpha giữa hai pixel kề nhau với
TƯƠNG PHẢN luma thật của ảnh ngay tại biên đó —

    core.feather hiện tại:  tương quan r = +0.46, bước nhảy 0.165–0.271
    module này:             tương quan r = +0.81, bước nhảy 0.091–0.385

Con số 0.385 lớn hơn của feather, và đó KHÔNG phải chỗ tệ hơn — nó rơi đúng vào vùng có tương
phản ảnh 0.61, cao nhất trong cả bộ. Ở đó pixel thật sự hoặc là da hoặc không, và mask cứng là
câu trả lời đúng. Ngược lại, ở hai vùng có tương phản 0.013–0.015 (má chìm vào nền cùng độ
sáng), module này cho 0.091–0.150 với bề rộng 12–15 px, còn feather vẫn cho 0.165–0.169 bất kể.
Feather cứng ĐỀU nhau ở mọi nơi; cứng ở chỗ ảnh không có biên chính là thứ đọc ra thành viền
nhân tạo.

Quan hệ với `core.guided`: `guided_ab(..., window="box")` là ĐÚNG công thức đó, chỉ trả về hệ số
a, b thay vì kết quả (mục 1 cần nhân hệ số với ảnh ở độ phân giải đầy đủ). Đã kiểm: hai bản khớp
nhau tuyệt đối, sai khác 0.0. Mặc định là `window="gauss"` — cùng thuật toán, đổi cửa sổ hộp
thành Gaussian để bán kính thành số thực, xem mục 1.
KHÔNG đổi sang `cv2.ximgproc.guidedFilter`: đã đo, vừa chậm hơn vừa cho kết quả xấu hơn ở đây.

=================================================================================================
TIÊU CHÍ NGHIỆM THU, VÀ NÓ ĐÃ ĐƯỢC KIỂM TRÊN NHỮNG GÌ
=================================================================================================
"Không thấy bậc thang" là một câu định tính. Định nghĩa vận hành là `edge_report` (bộ đo ở
`engine/bench/do_bien_matte.py`, không đóng gói), và cái CHẶN là hai số:

    W10_90 ≥ 3 px ở độ phân giải đang xem   — dưới ngần đó thì chuyển tiếp chiếm quá ít mẫu để
                                              đọc ra một dốc, và mắt thấy một cạnh
    thiếu hụt trong lòng mask < 0.01        — mask phải thật sự bằng 1 ở trong

W tính theo IPD và độ gãy góc thì BÁO CÁO chứ không chặn: chỗ W hẹp nhất luôn trùng với chỗ ảnh
có tương phản cao nhất, và ở đó mask sắc là đúng.

Bốn ảnh mẫu không phải bằng chứng. Bộ kiểm chạy 520 phép đo: 4 ảnh × 5 vùng cắt × (9 độ phân
giải từ 800 tới 5464 px + 10 biến thể ảnh: ±1 khẩu, hai hướng cân bằng trắng, hai mức tông da,
tương phản thấp, nhiễu ISO cao, lệch nét + 7 kiểu mask đầu vào tệ đi: dịch, nở, co, mờ thêm,
nhị phân cứng, nhiễu). Kết quả: W/IPD p50 0.0416 p95 0.0486; thiếu hụt lớn nhất 0.0008; không
lần nào ném lỗi. Cộng thêm 40 trường hợp suy biến (không mặt, mask rỗng, mask đặc, NaN, guide
sai khổ, ảnh 4×4 px, ảnh không phải chân dung) — tất cả trả về mask dùng được.
"""

from __future__ import annotations

import cv2
import numpy as np

# =================================================================================================
# HẰNG SỐ ĐÃ HIỆU CHỈNH
# =================================================================================================
# Dò trên bốn ảnh mẫu (5464×8192, IPD 936–1707 px) × năm vùng cắt mỗi ảnh — chân tóc, hai bên
# hàm, hai bên má — ở cả khổ preview 1600px lẫn khổ gốc. Mask thử nghiệm lấy từ
# selfie_multiclass_256x256 chạy ở khổ làm việc 1024px rồi nội suy, tức đúng đường mà
# `masks.py` sẽ đi.
#
# ĐƠN VỊ: mọi thứ trong bảng này là TỈ LỆ SO VỚI IPD, hoặc bội số của sigma. Không có pixel nào.

#: Sigma của cửa sổ Gaussian, theo IPD. Đây là núm "mềm bao nhiêu", và nó đặt thẳng bề rộng
#: biên: đo trên 20 vùng cắt, W10_90 ≈ 3.02 × sigma, tuyến tính trên cả dải đã quét.
#:
#: Quét (W10_90 trung vị theo IPD / K·W² / biên dịch khỏi mức 0.5 của mask vào — xem
#: `edge_report` ở `engine/bench/do_bien_matte.py`; biên Gaussian lý tưởng có K·W² = 1.59):
#:      0.008 → 0.0255   K·W²  2.12   dịch 0.0052
#:      0.010 → 0.0307   K·W²  2.64   dịch 0.0052
#:      0.013 → 0.0398   K·W²  3.68   dịch 0.0053
#:      0.016 → 0.0481   K·W²  4.99   dịch 0.0053
#:      0.020 → 0.0599   K·W²  7.77   dịch 0.0055
#:      0.026 → 0.0767   K·W² 13.91   dịch 0.0070
#:
#: Chặn trên là chỗ profile MẤT ĐỐI XỨNG chứ không phải chỗ nó rộng quá. Ở 0.013 phía ngoài rơi
#: dứt khoát (0.29 → 0.12 → 0.04 → 0.01 → 0.00); ở 0.026 nó kéo một cái đuôi dài vào trong tóc
#: (0.43 → 0.30 → 0.19 → 0.13 → 0.09 → 0.07 → 0.04), nghĩa là hiệu ứng làm mịn ăn vào tóc ở mức
#: 5–10% trên một vành rộng — mà tóc bị làm mịn là thứ nhìn ra ngay. K·W² gấp đôi cùng lúc đó,
#: và biên bắt đầu trôi (0.0053 → 0.0070), dấu hiệu filter nhảy sang một biên KHÁC gần đó.
#: Chặn dưới: với khuôn mặt nhỏ ở khổ preview, bề rộng tụt xuống dưới 3 px và mắt đọc lại ra
#: bậc thang.
#:
#: 0.013 cho W10_90 trung vị 0.040 IPD: 8.0 px ở khổ preview, 43 px ở khổ xuất. Con số phải canh
#: là số NHỎ NHẤT chứ không phải trung vị, vì ngưỡng nhìn thấy bậc thang là tuyệt đối: nhỏ nhất
#: trong 400 phép đo ở khổ preview là 3.0 px, đúng bằng ngưỡng. Những chỗ hẹp nhất đó rơi vào
#: đúng các vùng có tương phản ảnh cao nhất (0.61) — ở đó mask sắc là câu trả lời đúng, không
#: phải lỗi. So với mask hình học hiện tại (0.023 IPD ở preview, 0.015 ở khổ xuất) thì mềm hơn
#: 1.7×, và đó là chiều đúng — thứ người dùng chụp lại là một bậc thang.
SIGMA = 0.013

#: Epsilon của guided filter, trên phương sai của ảnh dẫn đường luma 0..1. eps = t², với t là
#: mức chênh sáng phân định "đây là BIÊN" với "đây là VÂN DA".
#:
#: Hai số đo quyết định con số này, cả hai đo trong cửa sổ đúng bằng cửa sổ filter:
#:   · độ tản luma trong lòng da:  trung vị 0.0176, p90 0.0287  → phương sai 3.1e-4 … 8.2e-4
#:   · tương phản qua biên thật:   p10 0.151, trung vị 0.316    → phương sai cửa sổ ~5.7e-3 …
#: Hai dải này CHẠM NHAU. Không có eps nào vừa bám mọi biên vừa bỏ qua mọi vân — phải chọn.
#:
#: Đo riêng lượng vân bị bơm vào mask (đặt một biên THẲNG nhân tạo qua vùng da phẳng, nơi ảnh
#: không có biên nào; đáp án đúng ở đó chỉ phụ thuộc khoảng cách, nên mọi cấu trúc còn lại trong
#: alpha đều là vân bị kéo vào), trung vị trên bốn ảnh:
#:      1e-4 → 0.0233     1e-3 → 0.0065     4e-3 → 0.0023     1e-2 → 0.0010     2e-2 → 0.0005
#: 1e-4 nghĩa là mask dao động ±2.3% theo lỗ chân lông — đúng thứ vừa được làm mịn nay hiện về
#: dưới dạng bóng ma trong cường độ hiệu ứng.
#:
#: 0.004 (t = 6.3%) bơm vân 0.3%, và vẫn bám ở mức trên một nửa với biên tương phản ≥ 0.126 —
#: dưới cả p10 của biên đo được. Biên yếu hơn nữa thì filter chuyển êm về dốc trơn thay vì bám;
#: đó là kiểu hỏng đúng: mask vẫn mềm, chỉ là không sắc thêm được.
EPS = 0.004

#: Tầm với của dải bất định, tính bằng SỐ LẦN SIGMA (không phải tỉ lệ IPD — xem `band_weight`).
#: Cửa sổ Gaussian chạy hai lượt nên độ lệch chuẩn hiệu dụng là σ√2.
#: Đo thiếu hụt của alpha so với 1.0 ở k lần sigma tính vào trong, dải mở hết cỡ:
#:      2σ → 0.032     3σ → 0.0060     3.5σ → 0.0022     4σ → 0.0007     5σ → 0.00006
#: Tại 3.5σ filter chỉ còn đổi được 0.2%, và đoạn chuyển tiếp `CROSS` kéo tiếp tới 5σ nơi con số
#: là 6e-5. Xa hơn nữa là tính một phép đã biết trước kết quả.
REACH = 3.5

#: Bề dài đoạn chuyển tiếp về mask gốc, cũng tính bằng số lần sigma.
CROSS = 1.5

#: Ngưỡng "mask đầu vào đã chắc chắn". Ngoài khoảng này thì không còn gì để hỏi.
#: Đặt 0.02 chứ không phải 0 vì mask nội suy song tuyến tính có đuôi rất dài và mỏng; đòi đúng 0
#: thì dải phình ra vô cớ. Sai lệch 0.02 ở chỗ nối là 1/50 của một bước — không thấy được.
CONF_LO, CONF_HI = 0.02, 0.98

#: Cửa sổ rộng bao nhiêu pixel ở độ phân giải hạ mẫu. Đây là mấu chốt của bất biến preview=export
#: (mục 1 đầu file): hạ mẫu sao cho a, b luôn được ước lượng từ cùng một lượng mẫu.
#: He 2015 (Fast Guided Filter) chỉ ra a, b gần như không đổi khi hạ mẫu vì chúng vốn là đại
#: lượng trung bình cục bộ. Đo trên ảnh mẫu: so với bản không hạ mẫu, alpha lệch trung bình
#: 0.0012 (p99 = 0.018, max 0.089 và max rơi đúng vào mép sợi tóc), đổi lại thời gian ở 5464px
#: giảm khoảng 6 lần. Dưới 2 px thì phương sai cửa sổ ước lượng từ quá ít mẫu và alpha lốm đốm.
SUB_PX = 2.5

#: Sàn tuyệt đối cho sigma, tính bằng pixel. CHỈ để chống cửa sổ suy biến.
#: Với IPD ≥ 77 px thì SIGMA·IPD ≥ 1 và sàn này không chạm tới — mọi ảnh chân dung thật ở khổ
#: preview 1600px đều có IPD 180–330 px. Nó tồn tại cho ảnh mà khuôn mặt chỉ là một chấm, và ở
#: đó thì không có độ phân giải nào để mà giữ bất biến cả. DƯỚI mốc này bất biến #2 không còn
#: đúng: preview bị kẹp sàn còn export thì không.
MIN_SIGMA_PX = 1.0


# =================================================================================================
# Tiện ích nội bộ
# =================================================================================================


def _gray(img: np.ndarray) -> np.ndarray:
    """
    Ảnh dẫn đường → một kênh float32. Nhận BGR hoặc xám, uint8 hoặc float 0..1.

    KHÔNG kẹp biên và không sao chép nếu đã đúng kiểu: ở 45 MP mỗi bản sao thừa là 180 MB, và
    chi phí thật của nó không phải phép tính mà là lỗi trang khi chạm vào vùng nhớ mới — đo được
    417 ms cho một biểu thức lẽ ra 17 ms, chỉ vì bộ nhớ chưa được ánh xạ. Guide chỉ dùng để dò
    biên nên vài giá trị ngoài 0..1 không làm sai điều gì.
    """
    g = img
    if g.ndim == 3:
        g = cv2.cvtColor(g, cv2.COLOR_BGR2GRAY)
    if g.dtype == np.uint8:
        return g.astype(np.float32) / np.float32(255.0)
    return g if g.dtype == np.float32 else g.astype(np.float32)


def _shrink(img: np.ndarray, sub: int) -> np.ndarray:
    """Hạ mẫu nguyên lần bằng INTER_AREA — trung bình hộp, không sinh alias."""
    if sub <= 1:
        return img
    h, w = img.shape[:2]
    return cv2.resize(img, (max(1, (w + sub - 1) // sub), max(1, (h + sub - 1) // sub)),
                      interpolation=cv2.INTER_AREA)


def guided_ab(p: np.ndarray, g: np.ndarray, size: float, eps: float,
              window: str = "gauss") -> tuple[np.ndarray, np.ndarray]:
    """
    Hệ số của guided filter (He et al. 2010): trả về `mean_a`, `mean_b` chứ không phải kết quả.

    `core.guided` trả thẳng `box(a)·g + box(b)`. Ở đây cần hai hệ số RIÊNG, vì chúng được tính ở
    độ phân giải hạ mẫu rồi mới nhân với ảnh ở độ phân giải đầy đủ — xem mục 1 đầu file.

    `window="box"`  → `size` là bán kính hộp (số nguyên pixel). Y HỆT `core.guided`; test khẳng
                      định ghép lại cho sai khác 0.0.
    `window="gauss"`→ `size` là sigma (SỐ THỰC pixel). Đây là mặc định, và lý do là bất biến độ
                      phân giải: bán kính hộp phải làm tròn về số nguyên, sigma thì không.
    """
    if window == "box":
        r = max(1, int(round(size)))
        k = (r * 2 + 1, r * 2 + 1)
        smooth = lambda a: cv2.boxFilter(a, -1, k, borderType=cv2.BORDER_REPLICATE)
    else:
        s = max(float(size), 0.35)
        smooth = lambda a: cv2.GaussianBlur(a, (0, 0), s, borderType=cv2.BORDER_REPLICATE)

    mean_g = smooth(g)
    mean_p = smooth(p)
    var_g = smooth(g * g) - mean_g * mean_g
    cov = smooth(g * p) - mean_g * mean_p

    # Sàn cho eps: trên một ảnh dẫn đường phẳng tuyệt đối (nền studio cháy trắng, vùng bóng đổ
    # bẹt) phương sai bằng đúng 0, và eps=0 cho 0/0 = NaN — NaN đó rồi đi thẳng vào mask.
    a = cov / (var_g + max(float(eps), 1e-8))
    b = mean_p - a * mean_g
    return smooth(a), smooth(b)


def band_weight(mask: np.ndarray, sigma_px: float, level: float = 0.5, *,
                reach: float = REACH, cross: float = CROSS,
                lo: float = CONF_LO, hi: float = CONF_HI) -> np.ndarray | None:
    """
    Trọng số dải bất định: 1 ở nơi cần tinh chỉnh, 0 ở nơi mask đầu vào đã chắc chắn.

    DẢI KHÔNG PHẢI MỘT BỀ RỘNG CỐ ĐỊNH. Nó là hợp của hai tập:

      1. Phần mà GUIDED FILTER có thể đổi được — trong vòng `reach` × sigma quanh đường mức
         `level`. Xa hơn thế thì cửa sổ chỉ thấy toàn 1 hoặc toàn 0, phương sai bằng 0, mô hình
         tuyến tính suy biến về hằng số, và kết quả trả về ĐÚNG giá trị nhị phân. Đo được: quá
         mốc này alpha bằng 1.000000 / 0.000000. Tính tiếp là tính thứ đã biết trước.

      2. Phần mà MASK ĐẦU VÀO còn lưỡng lự — `lo < mask < hi`.

    Tập 2 là chỗ bản đầu tiên sai, và sai theo kiểu chỉ lộ ra khi đo. Mask của
    selfie_multiclass đi qua lưới 256×256 rồi nội suy lên, nên dốc của nó rộng 0.10–0.24 IPD —
    RỘNG HƠN dải cố định 0.11 IPD mà tôi đặt lúc đầu. Hậu quả: ngay ngoài dải, giá trị đi thẳng
    ra ngoài là 0.92 chứ không phải 1.00 (đo ở 3–4× bán kính tính vào trong, cả bốn ảnh mẫu).
    Tức là một vành quanh mặt nhận hiệu ứng yếu đi 8% mà không vì lý do gì.

    Định nghĩa theo TẬP CHẮC CHẮN thì chỗ nối luôn kín, với mọi mask đầu vào: tại đúng nơi trọng
    số về 0, mask đã là 0 hoặc 1 tới sai số `1 - hi`, mà kết quả guided filter ở đó cũng là 0
    hoặc 1. Hai bên bằng nhau nên không có bậc — và không ai phải chỉnh lại `reach` khi đổi sang
    bộ segmenter khác.

    Trả `None` khi mask không có biên nào (rỗng hoặc đặc kín) — không có gì để làm.
    """
    core = (mask >= level).astype(np.uint8)
    if not core.any() or core.all():
        return None
    s = max(float(sigma_px), 0.5)
    # DIST_L2 mặt nạ 5×5 là xấp xỉ, sai số dưới 2% so với chính xác nhưng nhanh hơn nhiều. Dải
    # rộng vài chục pixel nên 2% của nó nằm dưới một phần nghìn IPD — không nhìn thấy được.
    sd = np.abs(cv2.distanceTransform(1 - core, cv2.DIST_L2, 5)
                - cv2.distanceTransform(core, cv2.DIST_L2, 5))
    seed = ((sd <= reach * s) | ((mask > lo) & (mask < hi))).astype(np.uint8)
    if seed.all():
        return np.ones(mask.shape, np.float32)
    d = cv2.distanceTransform(1 - seed, cv2.DIST_L2, 5)

    # Chuyển tiếp dài `cross` sigma. Smoothstep chứ không tuyến tính: đạo hàm liên tục ở cả hai
    # đầu, nên chỗ nối không để lại nếp gấp nào cho mắt bắt.
    t = np.clip(1.0 - d / max(cross * s, 1.0), 0.0, 1.0)
    return (t * t * (3.0 - 2.0 * t)).astype(np.float32)


def _plan(sigma_full: float, sub_px: float, max_sub: int) -> tuple[int, float]:
    """
    Chọn hệ số hạ mẫu. Trả `(sub, sigma_nhỏ)` với `sigma_nhỏ = sigma_full / sub` CHÍNH XÁC.

    Không có phép làm tròn nào chạm vào sigma — chỉ `sub` là số nguyên, và sigma ở thang nhỏ tự
    chia theo. Đó là điều mà cửa sổ hộp không làm được, và là lý do file này dùng Gaussian.

    `max_sub` chặn trên để ảnh hạ mẫu không teo tới mức mất cả khuôn mặt — chỉ chạm tới khi ảnh
    quá nhỏ so với IPD được khai, tức khi người gọi đưa vào một con số vô lý.
    """
    sub = int(min(max(1, round(sigma_full / max(sub_px, 0.5))), max(1, max_sub)))
    return sub, sigma_full / sub


def _roi_from(w_small: np.ndarray, pad: int, full_hw, sub: int):
    """
    Hộp bao của dải, ở toạ độ ảnh nhỏ và ảnh đầy đủ.

    Nới `pad` để mọi thứ ở rìa hộp có trọng số 0 — nhờ vậy sai lệch nửa pixel khi phóng a, b
    theo hộp (thay vì theo toàn ảnh) bị nhân với 0 và không đi vào kết quả.
    """
    ys, xs = np.nonzero(w_small > 0.0)
    if len(ys) == 0:
        return None
    sh, sw = w_small.shape
    h, w = full_hw
    y0s, y1s = max(0, int(ys.min()) - pad), min(sh, int(ys.max()) + 1 + pad)
    x0s, x1s = max(0, int(xs.min()) - pad), min(sw, int(xs.max()) + 1 + pad)
    y0, x0 = y0s * sub, x0s * sub
    y1, x1 = min(h, y1s * sub), min(w, x1s * sub)
    if y1 - y0 < 2 or x1 - x0 < 2:
        return None
    return (y0s, y1s, x0s, x1s), (y0, y1, x0, x1)


def _upsample(small: np.ndarray, sub: int, out_h: int, out_w: int) -> np.ndarray:
    """
    Phóng ảnh nhỏ lên đúng lưới pixel của mảnh ảnh đầy đủ.

    Phóng theo bội số NGUYÊN rồi mới cắt phần thừa, chứ không phóng thẳng tới `(out_w, out_h)`:
    cách thứ hai làm tỉ lệ thực tế lệch khỏi `sub` khi hộp bị cắt ở mép ảnh, và chỗ lệch đó rơi
    đúng vào mép khung — nơi preview và export sẽ không còn khớp nhau nữa.
    """
    sh, sw = small.shape[:2]
    up = cv2.resize(small, (sw * sub, sh * sub), interpolation=cv2.INTER_LINEAR)
    return up[:out_h, :out_w]


# =================================================================================================
# Hàm chính
# =================================================================================================


def refine(mask: np.ndarray, guide: np.ndarray, ipd: float | None = None, *,
           sigma: float = SIGMA, eps: float = EPS, reach: float = REACH,
           sub_px: float = SUB_PX, level: float = 0.5) -> np.ndarray:
    """
    Trả về alpha mềm: mask đầu vào, với riêng dải quanh biên được tinh chỉnh bám theo `guide`.

    `mask`   float 0..1, hai chiều. Mask VỊ TRÍ — đường mức `level` của nó là chỗ người gọi cho
             rằng biên nằm ở đó.
    `guide`  ảnh đang xử lý, CÙNG kích thước `mask`: BGR float 0..1, BGR uint8, hoặc một kênh.
             Nhận sẵn kênh xám nếu người gọi đã có — nhưng đo rồi thì chênh lệch nằm trong nhiễu
             (−22…+46 ms ở 5464px), nên đừng cache riêng vì lý do tốc độ. `cv2.cvtColor` trên
             float32 45 MP chỉ mất ~7 ms; con số 690 ms tôi đo lúc đầu là lỗi trang của phiên
             bản chưa tối ưu bộ nhớ, không phải chi phí đổi màu.
    `ipd`    khoảng cách hai đồng tử tính bằng pixel CỦA ẢNH NÀY. Đây là thước đo duy nhất khiến
             preview khớp export. Không có mặt thì để `None`: hàm lấy `max(h, w) × 0.08`, đúng
             quy ước dự phòng của `masks.body_skin`.

    TRONG DẢI, GIÁ TRỊ ĐẦU VÀO BỊ THAY THẾ HOÀN TOÀN, KHÔNG PHẢI ĐƯỢC LÀM MỊN THÊM. Đây là chủ
    đích: độ dốc mà segmentation trả về không mang thông tin gì về độ phủ thật của sợi tóc — nó
    là vết nội suy từ lưới 256×256 của model. Đo trên bốn ảnh mẫu: dốc đó rộng 0.10–0.24 IPD,
    tức 100–230 px ở khổ xuất, và nó KHÔNG nằm đúng chỗ có sợi tóc. Giữ lại là giữ một con số
    bịa. Thứ thay vào là `a·I + b` khớp từ chính ảnh, nên nó bám vật thật.

    NGOÀI DẢI, GIÁ TRỊ ĐẦU VÀO ĐI QUA NGUYÊN VẸN. Không nâng lên 1, không dìm xuống 0. Người gọi
    có thể đã cố tình để 0.25 ở vùng bóng đổ (`masks.skin` có sàn đúng giá trị đó); ép về nhị
    phân là xoá mất chủ đích đó.

    CẢNH BÁO THỨ TỰ: gọi hàm này TRƯỚC khi trừ đa giác mắt/lông mày/môi. Các đa giác đó được nở
    thêm 0.02 IPD có chủ đích để chừa hàng mi; guided filter sẽ hút biên mask về đúng mép mí và
    ăn mất phần chừa đó.
    """
    try:
        m = np.asarray(mask, dtype=np.float32)
        if m.ndim == 3 and m.shape[2] == 1:
            m = m[..., 0]
        if m.ndim != 2 or m.size == 0:
            return np.clip(np.asarray(mask, dtype=np.float32), 0.0, 1.0)
        # min/max một lượt bắt cả NaN, vô cực lẫn giá trị ngoài 0..1 — `np.min` trả về NaN khi
        # có NaN, và `nan >= 0.0` là False, nên một phép so sánh là đủ cho cả ba. Đường nhanh
        # (mask hợp lệ, tức mọi lần gọi thật) không cấp phát gì; `np.clip` vô điều kiện ở 45 MP
        # là 180 MB mới toanh mỗi lần gọi, và cái giá của nó là lỗi trang chứ không phải phép so.
        #
        # KHÔNG dùng `cv2.checkRange` ở đây: binding Python của nó trả về TUPLE `(ok, pos)`, mà
        # tuple thì luôn truthy — `if not cv2.checkRange(...)` không bao giờ đúng. Bản đầu tiên
        # của hàm này viết đúng như thế, và bộ thử suy biến bắt được: mask có NaN đi thẳng qua
        # và ra kết quả NaN.
        if not (float(m.min()) >= 0.0 and float(m.max()) <= 1.0):
            m = np.clip(np.nan_to_num(m, nan=0.0, posinf=1.0, neginf=0.0), 0.0, 1.0)

        h, w = m.shape
        if guide is None or guide.shape[0] != h or guide.shape[1] != w:
            return m

        scale = float(ipd) if ipd and np.isfinite(ipd) and ipd > 0 else max(h, w) * 0.08
        s_full = max(float(sigma) * scale, float(MIN_SIGMA_PX))
        sub, s_small = _plan(s_full, sub_px, min(h, w) // 16)

        # Dải bất định tính ở độ phân giải hạ mẫu — nó là vật hình học thô, và tính ở đó thì nó
        # GIỐNG HỆT NHAU ở preview và export khi quy về IPD.
        w_s = band_weight(_shrink(m, sub), s_small, level, reach=reach)
        if w_s is None:
            return m                                     # mask rỗng hoặc đặc kín: không có biên

        roi = _roi_from(w_s, int(reach * s_small) + 2, (h, w), sub)
        if roi is None:
            return m
        (y0s, y1s, x0s, x1s), (y0, y1, x0, x1) = roi
        sh, sw, dh, dw = y1s - y0s, x1s - x0s, y1 - y0, x1 - x0

        g_roi = _gray(guide[y0:y1, x0:x1])
        m_roi = m[y0:y1, x0:x1]

        # TRIMAP: đầu vào của guided filter là mask NHỊ PHÂN, không phải mask gốc. Nhị phân hoá ở
        # độ phân giải ĐẦY ĐỦ rồi mới hạ mẫu bằng INTER_AREA — làm ngược lại thì biên bị lượng tử
        # về lưới hạ mẫu, tức lệch tới sub/2 px (6 px ở khổ xuất). `cv2.threshold` chứ không phải
        # `(m >= level).astype`: 2.8 ms so với 32 ms ở 45 MP, và không sinh mảng bool trung gian.
        hard = cv2.threshold(m_roi, float(level) - 1e-6, 1.0, cv2.THRESH_BINARY)[1]
        p_s = cv2.resize(hard, (sw, sh), interpolation=cv2.INTER_AREA)
        del hard
        g_s = cv2.resize(g_roi, (sw, sh), interpolation=cv2.INTER_AREA)
        a_s, b_s = guided_ab(p_s, g_s, s_small, float(eps))

        # Từ đây là phần DUY NHẤT chạy ở độ phân giải thật. Mọi phép ghi đè lên chính bộ đệm
        # `q` — ở 45 MP mỗi mảng trung gian là 180 MB, và cái giá của nó là lỗi trang chứ không
        # phải phép tính: cùng một biểu thức đo được 17 ms khi bộ nhớ đã nóng và 417 ms khi chưa.
        q = _upsample(a_s, sub, dh, dw)
        if not q.flags["C_CONTIGUOUS"] or q.base is not None:
            q = np.ascontiguousarray(q)
        cv2.multiply(q, g_roi, dst=q)
        cv2.add(q, _upsample(b_s, sub, dh, dw), dst=q)
        # Guide hỏng (NaN trong ảnh vào) là cách duy nhất còn lại để NaN lọt tới đây — `np.clip`
        # KHÔNG dọn NaN, nó để nguyên. Kiểm là một lượt 5 ms ở 45 MP, và nhánh sửa gần như không
        # bao giờ chạy.
        if not np.isfinite(q).all():
            np.nan_to_num(q, copy=False, nan=0.0, posinf=1.0, neginf=0.0)
        np.clip(q, 0.0, 1.0, out=q)

        # q ← m + w·(q − m), tại chỗ.
        cv2.subtract(q, m_roi, dst=q)
        cv2.multiply(q, _upsample(w_s[y0s:y1s, x0s:x1s], sub, dh, dw), dst=q)
        cv2.add(q, m_roi, dst=q)

        if (dh, dw) == (h, w):
            return q                                     # dải phủ hết khung: khỏi chép lần nữa
        out = m.copy()
        out[y0:y1, x0:x1] = q
        return out
    except Exception:
        # Bất biến #4: mask thô vẫn dùng được, exception giữa lúc xuất hàng loạt thì không.
        return np.clip(np.nan_to_num(np.asarray(mask, dtype=np.float32)), 0.0, 1.0)
