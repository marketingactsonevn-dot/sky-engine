# -*- coding: utf-8 -*-
"""
KHỬ BÓNG ĐỔ TRÊN PHÔNG — cái bóng NGƯỜI hắt lên tấm phông sau lưng, không phải bóng trên da.

=================================================================================================
VÌ SAO LÀ MỘT FILE RIÊNG, KHÔNG PHẢI MỘT THANH NỮA TRONG `background.py`
=================================================================================================
`registry.py` treo mục `shadow_engine › Khử bóng đổ trên phông` ở `pending` với đúng một câu:
*«Bóng người hắt lên phông cần vá nội dung (LaMa) theo mặt nạ bóng, không phải nâng sáng.»*
File này trả lời câu ấy, và nó phải nói ngay chỗ nó KHÔNG đồng ý — xem khối «HAI ĐƯỜNG» dưới.

`relight.khu_bong_do()` làm phần còn lại của cùng nhóm: bóng TRÊN DA. Nó ghi thẳng trong
docstring rằng nó *«không chạm phông»* — mặt nạ của nó là da, mô hình của nó là pháp tuyến suy
từ chiều sâu. Phông là một bài toán khác hẳn: không có khối, không có pháp tuyến đáng tin (một
tấm giấy phẳng thì `N ≈ (0,0,1)` ở khắp nơi nên mô hình `L ≈ c₀ + c⃗·N` suy biến về một hằng
số), và cái cần dựng lại không phải «vùng tối hình học không giải thích được» mà là **ánh sáng
mà tấm phông ĐÁNG LẼ nhận được nếu không có ai đứng chắn**.

Cái «đáng lẽ» ấy thì `background.py` đã biết đo từ 01/08: `_light_surface()` khớp một mặt đa
thức bậc 3 trên vùng nền cho `clean_backdrop`/`unify_lighting`. Nên file này KHÔNG dựng lại một
bộ máy thứ hai — nó mượn đúng cái mặt sáng ấy, chỉ đổi phép khớp sang BẤT ĐỐI XỨNG (xem khối
ngay dưới). Chỗ mới thật sự chỉ có ba: dò ra vùng nào là BÓNG, chứng minh nó không phải VẬT,
và chừa người ra.

=================================================================================================
KHỚP BẤT ĐỐI XỨNG — VÌ SAO KHỚP THƯỜNG LÀ SAI, VÀ SAI THEO HƯỚNG TỆ NHẤT
=================================================================================================
`_light_surface` khớp trên MỌI pixel nền, kể cả pixel đang nằm trong bóng. Một cái bóng chiếm
7–12% diện tích nền vì thế KÉO CHÍNH MẶT SÁNG TỤT XUỐNG quanh nó — mặt phẳng tham chiếu đi theo
cái bóng, và phần dư (thứ ta gọi là bóng) teo lại đúng ở chỗ bóng đậm nhất.

Cách chữa KHÔNG phải «khớp rồi loại pixel tối rồi khớp lại»: em thử trước và nó tự khoá — mặt
vòng 1 đã bị kéo tụt tới sát mức bóng, nên phép loại «tối hơn mặt 5%» không loại được chính cái
bóng ấy (đo: dựng lại được 3% độ sâu). Cách chạy được là BÌNH PHƯƠNG TỐI THIỂU BẤT ĐỐI XỨNG:
pixel nằm TRÊN mặt hiện tại nặng gấp 19 lần pixel nằm dưới (`P_TREN` = 0,95), lặp `VONG_KHOP`
lần. Mặt phẳng vì thế bò lên ôm lấy VÒM TRÊN của dữ liệu nền — đúng nghĩa «ánh sáng nếu không
có ai đứng chắn» — thay vì đi qua giữa đám mây điểm.

ĐO 04/09 trên bốn khung thử tổng hợp (bóng −38%, phủ 6,7–12,2% diện tích nền), độ sâu bóng dựng
lại được ở tâm, so với độ sâu THẬT:

    khớp thường (P_TREN = 0,5)     0,080 · 0,133 · 0,099 · 0,123      (30–49% độ sâu thật)
    bất đối xứng 0,95 × 6 vòng     0,262 · 0,219 · 0,195 · 0,218      (75–97% độ sâu thật)

Cái giá: trên ảnh studio SẠCH, phần dư p99 của mặt phẳng tăng 0,045 → 0,077. Đó là lý do
`NGUONG_VAO` phải là 0,10 chứ không phải 0,06.

=================================================================================================
BA CỔNG ĐỂ MỘT VÙNG TỐI ĐƯỢC GỌI LÀ BÓNG — và mỗi cổng loại một kiểu ảnh
=================================================================================================
Vùng nền tối hơn mặt sáng là điều kiện CẦN, không phải điều kiện đủ: một hoạ tiết trên phông,
một cái ghế, một mảng giấy sẫm màu cũng tối hơn. Ba cổng, theo thứ tự rẻ→đắt:

  1 · **CÙNG SẮC** (`SAC_TOI_DA`). Bóng là hiện tượng NHÂN trên hệ số phản xạ: nó hạ cả ba kênh
      theo cùng một tỉ lệ nên toạ độ sắc `c = kênh / (B+G+R)` KHÔNG đổi. Một vật màu thì đổi.
      Đây là cổng rẻ nhất và nó một mình loại sạch mọi hoạ tiết có màu.
  2 · **BIÊN MỀM** (`DOC_TOI_DA`). Một vật có biên sắc — chuyển từ sáng sang tối trong 1 px.
      Bóng người trên phông studio luôn có nửa tối (đèn softbox là nguồn RỘNG), chuyển trong
      hàng chục px. Đo bằng ĐỘ DỐC của phần dư ngay tại đường biên vùng, đơn vị «mỗi pixel
      lưới». Đây là cổng loại VẬT TRUNG TÍNH — cái mà cổng 1 không thấy. Đo được: bóng
      0,030–0,232 · vật biên dao cạo 0,341–0,348.
  3 · **DÍNH NGƯỜI** (thành phần liên thông chạm vành chủ thể). Bóng đổ luôn nối với chân/thân
      người vì nó là hình chiếu của chính người ấy. Một vệt tối ở góc khung không phải bóng của
      ai cả — hoặc nếu có thì cũng là bóng của một vật ngoài khung, và xoá nó là sửa bố cục của
      người chụp chứ không phải dọn phông.

Ba cổng đều là ĐIỀU KIỆN CẦN, nhân nhau. Không có cổng nào «đủ mạnh để bỏ qua hai cổng kia».

=================================================================================================
HAI ĐƯỜNG XỬ LÝ — VÀ VÌ SAO ĐƯỜNG MẶC ĐỊNH KHÔNG PHẢI LaMa
=================================================================================================
`registry` nói LaMa. Đo xong thì phải nói lại, và nói kèm số:

  · **NÂNG THEO TỈ LỆ** (`_nang`). Chia cho chính hệ số bóng: `ra = vào · surf/lum`. Đây KHÔNG
    phải «nâng sáng» theo nghĩa kéo thanh shadow — nó là phép NGHỊCH ĐẢO ĐÚNG của hiện tượng
    vật lý, vì bóng đổ trên một mặt phẳng khuếch tán là một phép NHÂN trên hệ số phản xạ (chính
    câu mà `background.GAIN_MAX` đã ghi từ 01/08). Nhân cả ba kênh cùng một số ⇒ sắc độ bất
    biến tuyệt đối; **và hạt phim sống sót**, vì hạt cũng bị nhân đúng bằng hệ số ấy.
  · **VÁ BẰNG LaMa** (`_va`). Dựng lại nội dung phông từ lân cận. Đúng khi hệ số cần vượt trần —
    chỗ đã chìm hẳn thì không có gì để nhân lên, y như `relight` đã ghi cho bóng trên da.

ĐO 04/09 trên BỐN khung thử tổng hợp (demo_train_7 · 44 · 20 · 30, bóng −38%), sai lệch tuyệt
đối trung bình so với ảnh SẠCH gốc, TRONG mặt nạ, thang 0..255:

    chưa xử lý          43,10   44,89   45,86   47,57
    nâng theo tỉ lệ     10,94   14,79   18,63   17,41    ← chọn làm đường mặc định
    LaMa, CÙNG mặt nạ   48,94   44,71   51,96   51,76    ← không cải thiện gì, có ca còn tệ hơn

LaMa thua ở đây không phải vì LaMa kém — mà vì nó trả lời SAI CÂU HỎI. Phông studio là một mặt
trơn có gradient; LaMa dựng lại nội dung từ lân cận nên nó đắp vào một mảng trơn KHÁC, lệch mức
với chính chỗ ấy. Phép nâng thì biết đúng mức phải trả về, vì mặt phẳng sáng đã đo được nó.

Và LaMa còn thua một lần nữa mà con số trên không nói ra: nó xoá hạt trong vùng vá (độ lệch
chuẩn thông cao trong mặt nạ, ảnh sạch 0,0139 · nâng 0,0135 · LaMa 0,0070 — mất 50%), đúng lỗi
«nền mịn như nhựa nằm cạnh da còn hạt» mà `background.blur_grain` đã phải dựng cả một núm để
chữa; và nó tốn hàng giây trong khi phép nâng là 130 ms cho cả lượt.

Nên: **nâng theo tỉ lệ là đường chính**, LaMa là nấc HAI và chỉ chạm phần mặt nạ mà hệ số cần
vượt `TRAN_NANG` — vùng đã chìm, nơi phép nhân hết nghĩa. Đo trên cùng khung thử với bóng −88%
(hơn 3 khẩu, tức đã sát đen): chưa xử lý 91,63 → chỉ nâng 29,39 → nâng + LaMa 28,43. Phần thắng
nhỏ, và nó nhỏ ĐÚNG NHƯ PHẢI THẾ: LaMa ở đó thắng vì không có đối thủ, không phải vì nó tốt hơn.
Nấc này chỉ mở khi phần cần vá vượt `DIEN_TOI_THIEU` — trên bốn khung thử với bóng ≤ −75% nó
KHÔNG mở lần nào. Kết quả được NHỚ theo nội dung ảnh + mặt nạ (`_MEMO`), đúng khế ước mà
`inpaint_lama.py` đòi: mặt nạ không phụ thuộc giá trị thanh trượt, nên một ảnh trả phí đúng một
lần (đo: lượt đầu 5 941 ms kể cả nạp model, lượt sau 113 ms).

=================================================================================================
CHỪA NGƯỜI RA — VÀ VÌ SAO VÀNH CẤM RỘNG HƠN MẶT NẠ
=================================================================================================
Ba thanh dọn phông chạy trên mặt nạ nền MediaPipe 256² (`background.Backdrop`), thô ở mức sợi
tóc. Với `clean_backdrop` thì thô là đủ — nó chỉ dịch một hệ số hồi quy. Với việc NÀY thì không:
một mặt nạ hụt vào trong người có nghĩa là ta nâng sáng (hoặc tệ hơn, LaMa vá) lên chính cái áo
sẫm màu của mẫu, và cái áo ấy thoả cả ba cổng trên — nó tối, nó trung tính, nó dính người.

Nên mặt nạ bóng bị nhân với `1 − nở(chủ thể)`: nở chủ thể ra `VANH_CAM` cạnh dài rồi làm mềm.
Cái giá là một dải sát chân người không được sửa; cái được là không có ca nào ăn vào mẫu. Đây là
đánh đổi CÓ CHỦ Ý và nó nằm đúng phía an toàn — một cái bóng nhạt đi 90% mà còn viền chân thì
người ta chấp nhận, một cái áo bị LaMa ăn mất thì không.

Khi `background.apply()` ĐÃ có matte chủ thể thật (đang đổi nền hoặc đang mờ nền, tức đã trả 9
giây cho BiRefNet), nó truyền chính matte ấy xuống đây — cùng đường mà ba thanh dọn phông đi.
Vành cấm vẫn giữ nguyên: matte tốt hơn không phải lý do để bỏ đai an toàn.

=================================================================================================
LƯỚI LÀM VIỆC CỐ ĐỊNH — HỢP ĐỒNG XEM-TRƯỚC = ẢNH-XUẤT
=================================================================================================
Toàn bộ phần DÒ chạy ở `LUOI_BONG` (cạnh dài 512), đúng lệ `FIT_GRID`/`CREASE_GRID`/`BLUR_GRID`
của `background.py` và `LUOI_TRUONG` của `relight.py`. Chỉ HỆ SỐ NHÂN — một trường trơn — mới
được phóng lên khổ thật. Nên preview 1600 px và ảnh xuất 8192 px cho cùng một mặt nạ, cùng một
hệ số, và một thanh trượt duyệt trên màn hình là thanh trượt xuất ra file.

Trần RAM: `tran_pixel()` theo `ramtran`, cùng công thức và cùng cách từ chối có lời như
`relight.tran_pixel()`. Huỷ: `moc(i, n)` sau mỗi mốc, ném `Huy` khi người gọi trả `False`.
"""
from __future__ import annotations

import hashlib
import threading
from pathlib import Path
from typing import Callable

import cv2
import numpy as np

from . import ramtran

# ═════════════════════════════════════════════════════════════════════════════════════════════
# HAI HẰNG DƯỚI ĐÂY LÀ NÚM CỦA TRUNG TÂM CẤU HÌNH
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Sổ đăng ký khai `shadow_backdrop_nguong` / `shadow_backdrop_vanh_cam` từ 04/09 với
# `source="constant:backdrop_shadow.…"` kèm một lời hứa «ngày nối chỉ việc đổi một chữ». Đổi một
# chữ ở sổ mà không ai ĐỌC núm thì đó là một núm CHẾT — đúng cái bẫy `from_dict` nuốt khoá lạ.
# Nên chỗ nối nằm ở đây, và nó dùng lại NGUYÊN khuôn `background._tk`:
#   · `mat_na()` không nhận `tuning`, và `pipeline.apply()` không truyền xuống — thêm tham số là
#     sửa chữ ký một hàm nằm trên đường render của mọi ảnh;
#   · theo `mtime` để vặn núm có tác dụng NGAY, không phải khởi động lại engine;
#   · không có file cấu hình ⇒ trả về đúng hằng viết ở dưới, nên mặc định hai nguồn trùng số.
_tuning_cache: "tuple[float, object] | None" = None
_tuning_lock = threading.Lock()


def _tk(name: str, default: float) -> float:
    """Giá trị núm `name` của Trung tâm cấu hình, hoặc `default` khi chưa có gì đè lên."""
    global _tuning_cache
    try:
        from . import tuning as _tuning_mod

        cfg = Path(__file__).resolve().parents[1] / "config" / "tuning.json"
        if not cfg.exists():
            return float(getattr(_tuning_mod.DEFAULT, name, default))
        stamp = cfg.stat().st_mtime
        with _tuning_lock:
            if _tuning_cache is None or _tuning_cache[0] != stamp:
                _tuning_cache = (stamp, _tuning_mod.EngineTuning.load(cfg))
            t = _tuning_cache[1]
        return float(getattr(t, name, default))
    except Exception:                                          # noqa: BLE001
        return float(default)

# ═════════════════════════════════════════════════════════════════════════════════════════════
# LƯỚI VÀ TRẦN
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: Lưới CỐ ĐỊNH cho toàn bộ phần dò — cạnh dài, pixel. 512 chứ không phải 256 của `FIT_GRID`:
#: cổng «biên mềm» đo bề rộng nửa tối tính bằng PIXEL LƯỚI, và ở 256 thì một nửa tối rộng 1,2%
#: cạnh dài chỉ còn 3 px — cùng bậc với chính nhân Sobel, tức phép đo tự nó thành nhiễu.
#: Cũng là lưới của `segment.WORK_LONG_EDGE`, nên mặt nạ nền không phải nội suy hai lần.
LUOI_BONG = 512

#: Byte mỗi pixel ảnh vào cho phép ước RAM đỉnh: một mảng float32 BGR ra (12) + một trường hệ số
#: float32 khổ thật (4) + đệm của `cv2.resize` (4). Đo lại ở §SỐ ĐO của báo cáo.
_BYTE_MOI_PIXEL = 20
#: Phần RAM máy được phép dùng cho một lượt — cùng con số và cùng lý do với `relight._PHAN_RAM`.
_PHAN_RAM = 0.10


class QuaTran(RuntimeError):
    """Ảnh vượt trần RAM của máy. Câu tiếng người, ba con số, hai đường ra."""


class Huy(RuntimeError):
    """Người dùng huỷ giữa chừng — `moc()` trả `False`."""


def tran_pixel() -> int:
    """Số pixel tối đa cho một lượt trên máy này. 0 = không đọc được RAM ⇒ không chặn."""
    ram = ramtran.ram_bytes_hieu_luc()
    if ram <= 0:
        return 0
    return int(ram * _PHAN_RAM / _BYTE_MOI_PIXEL)


def _so(n: int) -> str:
    """Số có dấu phân nhóm bằng KHOẢNG TRẮNG — dấu phẩy là dấu thập phân trong tiếng Việt."""
    return f"{int(n):,}".replace(",", " ")


def _kiem_tran(hw: tuple) -> None:
    px = int(hw[0]) * int(hw[1])
    tran = tran_pixel()
    if tran and px > tran:
        raise QuaTran(
            f"Khử bóng trên phông trên tấm {hw[1]}×{hw[0]} ({_so(px)} điểm ảnh) vượt trần "
            f"{_so(tran)} điểm ảnh của máy {ramtran.che_do_gb(ramtran.ram_bytes_hieu_luc())} GB. "
            f"Hạ «Khổ ảnh» trong hộp thoại Xuất, hoặc hạ thanh «Khử bóng trên phông» về 0.")


# ═════════════════════════════════════════════════════════════════════════════════════════════
# HẰNG SỐ CỦA PHÉP DÒ — mỗi con số một câu vì sao và một cách hỏng
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: Độ BẤT ĐỐI XỨNG của phép khớp lặp (asymmetric least squares): pixel NẰM TRÊN mặt hiện tại
#: được trọng số `P_TREN`, pixel nằm dưới được `1 − P_TREN`. Lặp `VONG_KHOP` lần.
#: 0,95 ⇒ tỉ lệ 19:1, tức mặt phẳng bị kéo lên ôm lấy VÒM TRÊN của dữ liệu nền.
#: THẤP hơn (0,5 = khớp thường): cái bóng kéo tụt chính mặt tham chiếu — đo trên bốn khung thử,
#: khớp thường chỉ dựng lại 30–50% độ sâu thật của bóng, 0,95×6 vòng dựng lại 75–97%.
#: CAO hơn (0,98): mặt phẳng bắt đầu ôm lấy điểm sáng chói và hạt, phần dư trên ảnh SẠCH tăng.
P_TREN = 0.95
VONG_KHOP = 6

#: Ngưỡng TIN theo ĐỘ THIẾU SÁNG tương đối `1 − lum/surf`: dưới mức này không có LÕI nào được
#: sinh ra, tức thanh trượt không đụng một pixel nào.
#:
#: 0,10 KHÔNG CHỌN CHO ĐẸP MÀ ĐO TỪ CHÍNH PHÉP KHỚP. Trên bốn ảnh studio SẠCH của
#: `bench/corpus/images/real`, phần dư của mặt bất-đối-xứng trên vùng nền có p99 = 0,050 · 0,055
#: · 0,065 · 0,077 — tức 0,10 nằm trên p99 của cả bốn, và những gì còn vượt là các đốm vụn mà
#: sàn diện tích loại nốt. Hạ xuống 0,06 (mức của phép khớp THƯỜNG) là mời mọi gợn của đa thức
#: bậc 3 vào mặt nạ.
#: Giá phải trả, nói thẳng: bóng nhạt hơn 0,10 (≈ 0,15 EV) KHÔNG được bắt. Một cái bóng nhạt
#: đến thế thì mắt cũng không đọc ra là bóng, nhưng đây là trần thật của phép dò chứ không phải
#: một lựa chọn thẩm mỹ.
NGUONG_VAO = 0.10

#: NGƯỠNG LAN — hai ngưỡng như Canny, và đây là chỗ cả phép dò đứng hay ngã.
#:
#: `NGUONG_VAO` là ngưỡng để TIN («chỗ này chắc chắn là bóng»). Nhưng cái bóng thật không dừng ở
#: đó: nửa tối của một softbox trải hàng chục pixel với độ thiếu sáng tụt dần về 0. Sửa đúng phần
#: lõi rồi bỏ nguyên nửa tối là đổi một cái bóng lấy một cái bóng có viền — tệ hơn ảnh gốc.
#:
#: Nên vùng LÕI được nới ra tới `NGUONG_LAN`, và chỉ trong bán kính `BAN_KINH_LAN` quanh lõi.
#: Giới hạn bán kính là thứ giữ cho phép nới không bò khắp phông: gợn của đa thức bậc 3 trên ảnh
#: sạch cũng vượt 0,035 ở nhiều chỗ, nhưng chúng không nằm cạnh một cái lõi nào.
#: 0,035 ≈ 9 điểm 8-bit — hệ số nâng ở mức ấy là ×1,036, tức phép sửa tự nó tắt dần theo độ sâu.
NGUONG_LAN = 0.035
#: Bán kính nới, tỉ lệ cạnh dài. 0,05 × 5464 = 273 px ở khổ xuất. Suy từ bề rộng nửa tối: một
#: softbox 1 m cách phông 2 m cho nửa tối cỡ 3–6% cạnh dài trên khung chân dung.
BAN_KINH_LAN = 0.05

#: Alpha nền tối thiểu để một pixel được xét. 0,85 chứ không 0,5: ở 0,5 là ĐÚNG đường biên, chỗ
#: mặt nạ thô sai nhiều nhất, và cũng là chỗ tóc/vai nằm.
NEN_CHAC = 0.85

#: Vành CẤM quanh chủ thể, tỉ lệ cạnh dài. 0,010 × 5464 = 55 px ở khổ xuất, 16 px ở preview.
#: Suy từ sai số mặt nạ MediaPipe 256²: một pixel lưới 256 là 0,39% cạnh dài, và biên của nó
#: lệch 1–2 pixel lưới ⇒ 0,4–0,8%. 1,0% là hai lần rưỡi sai số điển hình.
VANH_CAM = 0.010

#: Sắc lệch tối đa để còn được gọi là bóng. Toạ độ `c = kênh/(B+G+R)`, mỗi kênh quanh 0,333.
#: 0,030 = 9% tương đối. Đo trên khung thử: bóng thật lệch 0,0004; hoạ tiết xanh lệch 0,10.
SAC_TOI_DA = 0.030

#: ĐỘ DỐC tối đa của phần dư TẠI ĐƯỜNG BIÊN của vùng, mỗi pixel `LUOI_BONG` (phân vị 90 của
#: |∇thiếu| trên vành cưỡi biên). Trên ngưỡng này thì biên quá sắc để là một cái bóng.
#:
#: 0,28 ĐO RA, không chọn. Trên bốn khung thử (mỗi khung ba biến thể bóng: −38%, −88%, và một
#: bóng biên sắc hơn ba lần) độ dốc biên nằm trong 0,030 – 0,232; trên chính bốn khung ấy với
#: một mảng chữ nhật sẫm BIÊN DAO CẠO đặt đúng chỗ cái bóng vừa nằm, độ dốc là 0,341 – 0,348.
#: 0,28 nằm giữa, cách mỗi phía 1,2 lần.
#:
#: NÓI THẲNG CÁI NÓ TỪ CHỐI: một cái bóng của NGUỒN ĐIỂM — đèn cóc trần, nắng lọt cửa sổ — có
#: biên dao cạo y hệt một vật đặt trên phông, và engine này CỐ Ý từ chối nó. Hai thứ ấy không
#: phân biệt được bằng bất cứ phép đo cục bộ nào; chọn phía nào cũng sai một nửa số ca, nên
#: chọn phía mà cái sai nhẹ hơn: bỏ sót một cái bóng gắt thì người ta thấy ngay và tự xử,
#: còn xoá mất một vật có thật trên phông thì họ chỉ phát hiện khi ảnh đã giao.
#:
#: VÀNH PHẢI CƯỠI LÊN BIÊN — xem chú thích tại chỗ đo trong `mat_na`.
DOC_TOI_DA = 0.28

#: Diện tích tối thiểu của một thành phần, tỉ lệ diện tích khung. 0,0015 = 0,15% ≈ 400 px lưới.
#: Dưới mức ấy là hạt bụi/nhiễu, và một mặt nạ vụn chỉ tạo ra lấm tấm sáng trên phông.
DIEN_TOI_THIEU = 0.0015

#: Bán kính LÀM MỀM mặt nạ cuối, tỉ lệ cạnh dài. 0,006 ≈ nửa bề rộng chuyển tối thiểu — đủ để
#: không còn bậc thang ở mép mặt nạ, chưa đủ để kéo phần sửa lấn ra ngoài vùng bóng.
MEM_MAT_NA = 0.006

#: Trần hệ số nâng. 2,6 ≈ +1,38 EV. Trên nữa thì nhiễu bóng sâu bị khuếch đại lên thấy được —
#: `background.GAIN_MAX` = 4,0 (2 stop) là trần cho một phép áp TOÀN nền có trọng số nhỏ, còn
#: đây áp full lực trong một vùng liền khối nên trần phải chặt hơn. Phần cần vượt trần đi LaMa.
TRAN_NANG = 2.6

#: Sàn mẫu số của phép chia. Một bậc lượng tử 8-bit — dưới đó pixel là đen, không có gì để nhân.
SAN_SANG = 1.0 / 255.0

#: Phần mặt nạ đi LaMa: chỗ hệ số cần vượt `TRAN_NANG` này. 0,98 (không phải 1,0) để một vùng
#: chớm chạm trần không bị cắt thành hai nửa hai đường xử lý — mối nối ấy sẽ nhìn thấy được.
SAU_DI_VA = TRAN_NANG * 0.98


# ═════════════════════════════════════════════════════════════════════════════════════════════
# PHỤ TRỢ — dùng lại của `background.py` chứ không viết bản thứ hai
# ═════════════════════════════════════════════════════════════════════════════════════════════

def _bg():
    """Import trễ: `background` import module này ⇒ import thẳng ở đầu file là vòng."""
    from . import background
    return background


def _luoi(shape: tuple) -> tuple:
    return _bg()._grid_shape(shape, LUOI_BONG)


def _mat_sang(g: np.ndarray, w: np.ndarray) -> np.ndarray:
    """
    Mặt «ánh sáng nếu không có ai đứng chắn», ở lưới của `g`. KHỚP LẶP BẤT ĐỐI XỨNG — xem đầu file.

    `g` luma và `w` trọng số nền, cùng khổ, đã ở lưới làm việc.
    """
    bg = _bg()
    surf = bg._grow(bg._light_surface(g, w), g.shape[:2])
    for _ in range(VONG_KHOP):
        w2 = w * np.where(g >= surf, np.float32(P_TREN), np.float32(1.0 - P_TREN))
        # Còn quá ít mẫu (nền teo tới mức phép khớp thành nội suy nhiễu) ⇒ giữ mốc đang có.
        if float(w2.sum()) < 64.0:
            break
        surf = bg._grow(bg._light_surface(g, w2), g.shape[:2])
    return surf


def _sac(bgr: np.ndarray) -> np.ndarray:
    """Toạ độ sắc `c = kênh/(B+G+R)`, hình (h, w, 3). Pixel gần đen ⇒ (1/3, 1/3, 1/3)."""
    s = np.sum(bgr, axis=2, dtype=np.float32)
    an = s < np.float32(3.0 * SAN_SANG)
    c = bgr / np.maximum(s, np.float32(3.0 * SAN_SANG))[..., None]
    c[an] = np.float32(1.0 / 3.0)
    return c


def _sac_nen(c: np.ndarray, w: np.ndarray, sig: float) -> np.ndarray:
    """
    Sắc THAM CHIẾU của phông tại mỗi điểm: trung bình có trọng số bán kính rộng trên vùng nền
    SÁNG. Chia cho tổng trọng số chứ không làm mờ thẳng `c·w` — cùng bài học `relight.khu_bong_do`.
    """
    k = (0, 0)
    tu = cv2.GaussianBlur(c * w[..., None], k, sig, borderType=cv2.BORDER_REPLICATE)
    mau = cv2.GaussianBlur(w, k, sig, borderType=cv2.BORDER_REPLICATE)
    return tu / np.maximum(mau, np.float32(1e-4))[..., None]


# ═════════════════════════════════════════════════════════════════════════════════════════════
# MẶT NẠ BÓNG
# ═════════════════════════════════════════════════════════════════════════════════════════════

def mat_na(bgr: np.ndarray, a_nen: np.ndarray) -> tuple[np.ndarray, np.ndarray, dict] | None:
    """
    Mặt nạ BÓNG TRÊN PHÔNG + hệ số nâng, cả hai ở `LUOI_BONG`. `None` khi không có gì để làm.

    `bgr`    float32 0..1 BGR ở khổ người gọi.
    `a_nen`  alpha NỀN (1 = nền) ở đúng khổ `bgr` — `background.alpha_for()` hoặc `1 − matte`.

    Trả `(m, he_so, sochi)`:
        `m`       float32 0..1 ở lưới — 1 = chắc chắn bóng, đã trừ vành cấm, đã làm mềm.
        `he_so`   float32 ≥ 1 ở lưới — `surf/lum`, CHƯA kẹp trần (người gọi kẹp và tách nấc).
        `sochi`   vài con số để test và báo cáo đọc, không phải để UI hiện.

    KHÔNG NÉM (trừ `Huy`/`QuaTran` của người gọi): mọi ca lạ trả `None`, và người gọi khi đó
    không đụng một pixel nào.
    """
    if bgr is None or bgr.ndim != 3 or bgr.shape[2] < 3 or bgr.size == 0:
        return None
    bg = _bg()
    hw = _luoi(bgr.shape[:2])
    gh, gw = hw
    canh = float(max(gh, gw))

    small = bg._shrink(np.ascontiguousarray(bgr[..., :3], dtype=np.float32), hw)
    g = bg._luma(small)
    a = np.clip(bg._shrink(np.asarray(a_nen, dtype=np.float32), hw), 0.0, 1.0)
    if float((a > NEN_CHAC).mean()) < bg.MIN_BG_AREA:
        return None                       # gần như không có nền ⇒ không có phông để dọn

    surf = _mat_sang(g, a)
    thieu = np.clip(1.0 - g / np.maximum(surf, np.float32(SAN_SANG)), 0.0, 1.0).astype(np.float32)

    # ── CỔNG 1 · CÙNG SẮC ────────────────────────────────────────────────────────────────
    c = _sac(small)
    # Sắc tham chiếu lấy trên phần nền SÁNG — pixel đạt tới mặt phẳng, tức không nằm trong bóng.
    sang = a * (g >= surf).astype(np.float32)
    c_ref = _sac_nen(c, sang, max(2.0, 0.08 * canh))
    d_sac = np.max(np.abs(c - c_ref), axis=2)
    cung_sac = d_sac <= np.float32(SAC_TOI_DA)

    # Hai giá trị đọc MỘT LẦN cho cả lượt dò (không đọc lại giữa các cổng): một lượt phải chạy
    # trọn bằng cùng một bộ số, kể cả khi Đại ca đang kéo thanh ở Trung tâm cấu hình.
    nguong_vao = _tk("shadow_backdrop_nguong", NGUONG_VAO)
    vanh_cam = _tk("shadow_backdrop_vanh_cam", VANH_CAM)

    tho = (thieu >= np.float32(nguong_vao)) & (a > np.float32(NEN_CHAC)) & cung_sac
    if not tho.any():
        return None

    # ── CỔNG 3 · DÍNH NGƯỜI (làm trước cổng 2 vì nó rẻ hơn và cắt bớt số thành phần) ──────
    nguoi = (a <= 0.5).astype(np.uint8)
    r_cam = max(1, int(round(vanh_cam * canh)))
    vanh = cv2.dilate(nguoi, np.ones((r_cam * 2 + 1,) * 2, np.uint8))
    # Vành TIẾP GIÁP rộng gấp đôi vành cấm: thành phần phải chạm được vào đây mới coi là dính
    # người. Rộng gấp đôi vì chính vành cấm đã đẩy mặt nạ ra xa người `r_cam` px rồi.
    ke = cv2.dilate(nguoi, np.ones((r_cam * 4 + 1,) * 2, np.uint8)) > 0

    n, nhan, thongke, _ = cv2.connectedComponentsWithStats(tho.astype(np.uint8), 8)
    dien_san = max(16.0, DIEN_TOI_THIEU * float(gh * gw))
    giu = np.zeros(n, bool)
    mem_do: list[float] = []
    for i in range(1, n):
        if float(thongke[i, cv2.CC_STAT_AREA]) < dien_san:
            continue
        comp = nhan == i
        if not bool((comp & ke).any()):
            continue                       # ── CỔNG 3: không dính người
        # ── CỔNG 2 · BIÊN MỀM ────────────────────────────────────────────────────────────
        # Bề rộng chuyển ≈ (độ sâu trong vùng) / (độ dốc TẠI biên), đơn vị px lưới.
        #
        # VÀNH PHẢI CƯỠI LÊN BIÊN, KHÔNG ĐƯỢC NẰM NGOÀI NÓ. Bản đầu lấy vành 2 px BÊN NGOÀI
        # thành phần, và nó cho kết quả NGƯỢC: nhân Sobel 3×3 chỉ với tới 1 px, nên ở 2 px
        # ngoài một bậc thang thì độ dốc đo được gần bằng 0, `rong` hoá vô cùng lớn, và một
        # mảng sẫm biên dao cạo được chấm là «mềm». Bốn ảnh của bài 5 đều ĐỎ vì đúng chỗ này.
        # Vành `dilate − erode` cưỡi lên đường biên nên nhân Sobel nhìn thấy trọn bậc.
        cu8 = comp.astype(np.uint8)
        k3 = np.ones((3, 3), np.uint8)
        ring = (cv2.dilate(cu8, k3) > 0) & (cv2.erode(cu8, k3) == 0)
        if not ring.any():
            continue
        gx = cv2.Sobel(thieu, cv2.CV_32F, 1, 0, ksize=3) * 0.125
        gy = cv2.Sobel(thieu, cv2.CV_32F, 0, 1, ksize=3) * 0.125
        # Phân vị 90 chứ không trung bình: một vành dài chạy qua cả đoạn phẳng lẫn đoạn dốc, và
        # câu hỏi ở đây là «chỗ DỐC NHẤT của biên dốc bao nhiêu», không phải «biên dốc trung bình».
        doc = float(np.percentile(np.hypot(gx[ring], gy[ring]), 90))
        mem_do.append(doc)
        if doc > DOC_TOI_DA:
            continue                       # ── CỔNG 2: biên sắc ⇒ là VẬT, không phải bóng
        giu[i] = True

    if not giu.any():
        return None
    loi = giu[nhan]

    # ── NỚI RA NỬA TỐI ───────────────────────────────────────────────────────────────────
    # Hai ngưỡng như Canny: lõi để TIN, `NGUONG_LAN` để NỚI, và phép nới bị chặn trong bán kính
    # `BAN_KINH_LAN` quanh lõi — xem chú thích của hai hằng số ấy.
    r_lan = max(1, int(round(BAN_KINH_LAN * canh)))
    gan = cv2.dilate(loi.astype(np.uint8), np.ones((r_lan * 2 + 1,) * 2, np.uint8)) > 0
    vung = loi | (gan & (thieu >= np.float32(NGUONG_LAN))
                  & (a > np.float32(NEN_CHAC)) & cung_sac)

    # ── MẶT NẠ MỀM ───────────────────────────────────────────────────────────────────────
    # Độ thuộc chạy 0→1 trên dải 0..`NGUONG_LAN` chứ không 0..`NGUONG_VAO`: bên trong `vung` thì
    # câu hỏi «có phải bóng không» đã trả lời rồi, còn lại chỉ là «sâu bao nhiêu» — và chính hệ
    # số `surf/lum` lo phần ấy, nó tự về 1 ở chỗ thiếu sáng về 0.
    m = bg._smoothstep(thieu / np.float32(NGUONG_LAN))
    m = m * vung.astype(np.float32) * np.clip((a - NEN_CHAC) / (1.0 - NEN_CHAC), 0.0, 1.0)
    m = cv2.GaussianBlur(m, (0, 0), max(1.0, MEM_MAT_NA * canh),
                         borderType=cv2.BORDER_REPLICATE)
    # VÀNH CẤM ÁP CUỐI CÙNG, sau phép làm mềm — làm mềm sau vành cấm là kéo chính mặt nạ trở
    # lại vào trong vành vừa cấm, và số đo «lệch trong chủ thể» nhảy từ 0,3 lên 8,3 điểm 8-bit.
    cam = cv2.GaussianBlur(vanh.astype(np.float32), (0, 0), max(1.0, 0.35 * r_cam),
                           borderType=cv2.BORDER_REPLICATE)
    m = m * (1.0 - np.clip(cam, 0.0, 1.0))
    m = np.clip(m, 0.0, 1.0).astype(np.float32)
    if float(m.max()) <= 1e-3:
        return None

    he_so = (surf / np.maximum(g, np.float32(SAN_SANG))).astype(np.float32)
    np.maximum(he_so, 1.0, out=he_so)
    sochi = {
        "phu": float((m > 0.5).mean()),
        "thieu_p90": float(np.percentile(thieu[m > 0.5], 90)) if bool((m > 0.5).any()) else 0.0,
        "heso_p90": float(np.percentile(he_so[m > 0.5], 90)) if bool((m > 0.5).any()) else 1.0,
        "doc_bien": float(max(mem_do)) if mem_do else 0.0,
        "luoi": (gh, gw),
    }
    return m, he_so, sochi


# ═════════════════════════════════════════════════════════════════════════════════════════════
# HAI ĐƯỜNG XỬ LÝ
# ═════════════════════════════════════════════════════════════════════════════════════════════

def _nang(bgr: np.ndarray, he_so_lon: np.ndarray) -> np.ndarray:
    """Nhân MỘT hệ số cho cả ba kênh ⇒ sắc độ bất biến tuyệt đối, hạt phim được nhân theo."""
    return bgr * he_so_lon[..., None]


#: Nhớ kết quả LaMa theo (nội dung ảnh, mặt nạ) — mặt nạ KHÔNG phụ thuộc thanh trượt, nên một
#: ảnh trả 2,1 s đúng một lần dù kéo bao nhiêu nấc. Cùng lệ `background._depth_key`.
_MEMO: dict[str, np.ndarray] = {}
_MEMO_MAX = 4
_KHOA_MEMO = threading.Lock()


def _khoa(bgr: np.ndarray, m: np.ndarray) -> str:
    h = hashlib.blake2b(digest_size=16)
    for a in (bgr, m):
        x = np.ascontiguousarray(a, dtype=np.float32)
        h.update(str(x.shape).encode())
        # Mẫu thưa: băm 45 M pixel là 180 MB đi qua hàm băm mỗi lần kéo thanh. Bước 7 là số
        # nguyên tố nên lưới mẫu không trùng chu kỳ của hạt/ô JPEG.
        h.update(np.ascontiguousarray(x[::7, ::7]).tobytes())
    return h.hexdigest()


def _va(bgr: np.ndarray, m_sau: np.ndarray) -> np.ndarray | None:
    """
    Nấc HAI: vá nội dung bằng LaMa cho phần bóng đã chìm quá `TRAN_NANG`.

    `None` khi backend không chạy được — người gọi giữ kết quả của phép nâng, không ném.
    """
    from . import inpaint_lama
    if not inpaint_lama.available() or not bool((m_sau > 0.5).any()):
        return None
    k = _khoa(bgr, m_sau)
    with _KHOA_MEMO:
        cu = _MEMO.get(k)
    if cu is not None and cu.shape == bgr.shape:
        return cu
    try:
        ra = inpaint_lama.inpaint_region(bgr, m_sau)
    except Exception:
        return None
    if ra is None:
        return None
    with _KHOA_MEMO:
        if len(_MEMO) >= _MEMO_MAX:
            _MEMO.pop(next(iter(_MEMO)))
        _MEMO[k] = ra
    return ra


def reset() -> None:
    """Xoá bộ nhớ LaMa — cho test và cho `/cache` dọn phiên."""
    with _KHOA_MEMO:
        _MEMO.clear()


# ═════════════════════════════════════════════════════════════════════════════════════════════
# CỬA DUY NHẤT
# ═════════════════════════════════════════════════════════════════════════════════════════════

def khu(bgr: np.ndarray, *, suc: float, a_nen: np.ndarray | None,
        moc: Callable[[int, int], bool] | None = None) -> np.ndarray:
    """
    Khử bóng người trên phông. `bgr` float32 0..1 BGR, trả mảng MỚI (hoặc CHÍNH `bgr` khi no-op).

    `suc`    0..1. **0 ⇒ trả về chính mảng vào, trùng bit** — có phép thử canh.
    `a_nen`  alpha NỀN ở đúng khổ `bgr`. `None` ⇒ không đụng gì: đoán bừa «cả khung là nền» ở
             đây nghĩa là nâng sáng chính khuôn mặt.
    `moc`    `moc(i, n)` trả `False` ⇒ ném `Huy`. Ba mốc: dò · nâng · vá.

    Ném `QuaTran` khi ảnh vượt trần RAM, `Huy` khi bị huỷ. Mọi hỏng hóc khác ⇒ trả ảnh vào.
    """
    suc = float(np.clip(suc, 0.0, 1.0))
    if suc <= 0.0 or bgr is None or not hasattr(bgr, "shape") or bgr.ndim != 3:
        return bgr
    if a_nen is None:
        return bgr
    _kiem_tran(bgr.shape[:2])

    def tick(i: int, n: int) -> None:
        if moc is not None and moc(i, n) is False:
            raise Huy("Đã huỷ khử bóng trên phông.")

    tick(0, 3)
    try:
        do = mat_na(bgr, a_nen)
    except (Huy, QuaTran):
        raise
    except Exception:
        return bgr
    if do is None:
        return bgr
    m, he_so, _ = do
    tick(1, 3)

    bg = _bg()
    src = np.asarray(bgr, dtype=np.float32)
    hw = src.shape[:2]

    # ── NẤC MỘT · NÂNG THEO TỈ LỆ ────────────────────────────────────────────────────────
    # Trường hệ số dựng TRỌN VẸN ở lưới rồi mới phóng: `he_so` và `m` đều đã lọc thông thấp,
    # nên phóng chúng bằng nội suy song tuyến là ĐÚNG chứ không phải xấp xỉ — cùng lập luận
    # `_clean_and_unify` dùng để bỏ ba mảng 179 MB.
    k_luoi = 1.0 + suc * m * (np.clip(he_so, 1.0, TRAN_NANG) - 1.0)
    k = bg._grow(k_luoi, hw)
    out = _nang(src, k)
    tick(2, 3)

    # ── NẤC HAI · VÁ NỘI DUNG CHO PHẦN ĐÃ CHÌM ───────────────────────────────────────────
    # Chỉ phần mà phép nhân hết nghĩa. `m_sau` là mặt nạ CỨNG cho LaMa (nó nhận nhị phân), còn
    # phép hoà lại dùng `m` mềm — nên mép vùng vá không thành một đường.
    sau_luoi = (m > 0.5) & (he_so >= np.float32(SAU_DI_VA))
    if bool(sau_luoi.any()) and float(sau_luoi.mean()) >= DIEN_TOI_THIEU:
        m_sau = bg._grow(sau_luoi.astype(np.float32), hw)
        va = _va(out, (m_sau > 0.5).astype(np.float32))
        if va is not None:
            hoa = np.clip(m_sau * bg._grow(m, hw) * suc, 0.0, 1.0)
            out = out * (1.0 - hoa[..., None]) + va * hoa[..., None]
    tick(3, 3)

    return out if bg._finite(out) else bgr


__all__ = [
    "LUOI_BONG", "NGUONG_VAO", "NGUONG_LAN", "BAN_KINH_LAN", "NEN_CHAC", "VANH_CAM",
    "SAC_TOI_DA",
    "DOC_TOI_DA", "DIEN_TOI_THIEU", "TRAN_NANG", "SAU_DI_VA",
    "QuaTran", "Huy", "tran_pixel", "mat_na", "khu", "reset",
]
