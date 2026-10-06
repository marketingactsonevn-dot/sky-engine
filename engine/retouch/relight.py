# -*- coding: utf-8 -*-
"""
ÁNH SÁNG 3D — chiều sâu (Depth Anything V2 Small, ONNX) → pháp tuyến → ba việc THẬT.

=================================================================================================
BA VIỆC — VIỆC THỨ BA LÀ NỬA CÒN LẠI CỦA «DỜI ĐÈN»
=================================================================================================
`registry.py` treo hai mục `pending` từ đầu, mỗi mục một câu hẹn:

    lighting_engine › «Dựng lại ánh sáng»      — *«Chưa có. Cần model ước lượng pháp tuyến/chiều sâu.»*
    shadow_engine   › «Khử bóng đổ chân dung»  — *«Entry giữ chỗ theo danh sách 21 nhóm của Đại ca.»*

Bản 04/09 trả đúng hai lời hẹn ấy và tự khai thẳng chỗ nó KHÔNG làm: *«nó KHÔNG dời được ngọn
đèn đã có trong ảnh (muốn thế thì phải xoá bóng cũ trước, tức là phải biết albedo)»*. Đó chính
là lý do nhóm 11 mang chữ `partial` — và là việc thứ ba của file này từ 05/09:

  1. `dung_lai_anh_sang()` — THÊM một ngọn đèn ảo có hướng. Nó **cộng** ánh sáng theo `N·L`.
  2. `khu_bong_do()` — NÂNG những mảng tối trên da mà HÌNH HỌC KHÔNG GIẢI THÍCH ĐƯỢC. Nó
     KHÔNG xoá bóng đổ trên phông, không dựng lại chi tiết đã chìm hẳn vào đen.
  3. `lam_diu_den_co_san()` — SAN PHẲNG phần sáng-tối CÓ HƯỚNG mà ngọn đèn của buổi chụp để lại
     trên khối chủ thể. Kéo nó cùng núm 1 là DỜI được đèn: đèn cũ dịu đi, đèn mới rọi từ hướng
     khác. Xem khối «VIỆC THỨ BA» ngay dưới về việc nó tách albedo khỏi ánh sáng tới đâu — và
     nói thẳng tới đâu thì KHÔNG.

=================================================================================================
VIỆC THỨ BA — TÁCH ÁNH SÁNG KHỎI MÀU DA Ở TẦN SỐ THẤP, KHÔNG HƠN
=================================================================================================
Câu «phải biết albedo» của bản 04/09 đúng cho một phép tách ĐẦY ĐỦ (intrinsic decomposition) —
thứ cần một model riêng và vẫn là bài toán mở. Nhưng cái người dùng cần để «dời đèn» trên chân
dung studio hẹp hơn nhiều, và hẹp tới mức làm được bằng chính bốn hệ số mà `khu_bong_do` đã khớp:

    L(x) ≈ c₀ + c⃗ · N(x)     trên trường độ sáng TRƠN của vùng da (đã bỏ kết cấu)

Trong mô hình ấy `c₀` là nền sáng đều, `c⃗ · N` là phần CÓ HƯỚNG của đèn chính — đúng thứ làm
nửa mặt này sáng hơn nửa kia. «Làm dịu đèn» là đưa phần có hướng về mức TRUNG BÌNH của nó trên
da, bằng một hệ số NHÂN tính trên chính bản KHỚP (không phải trên ảnh đo được):

    tỉ_lệ(x) = (c₀ + trung_bình(c⃗·N)) / (c₀ + c⃗·N(x))      kẹp trong [1/NANG_TOI_DA, NANG_TOI_DA]
    hệ_số(x) = 1 + sức · (tỉ_lệ(x) − 1)                     rồi làm mềm, rồi nhân cả ba kênh

Ba hệ quả, mỗi cái là một lời hứa đo được ở `test_relight` bài 8–9:

  · Hệ số dựng từ bản khớp Lambert — một trường TRƠN theo định nghĩa — nên lỗ chân lông, sợi
    tóc, nếp da đi qua nguyên vẹn theo tỉ lệ; đây là cùng bài «nâng theo tỉ lệ» của `khu_bong_do`.
  · Nhân MỘT hệ số cho cả ba kênh ⇒ sắc độ bất biến; phần > 1 đi qua `_pha` (kẹp mềm, không
    cháy), phần < 1 nhân thẳng (làm tối thì không có gì để cắt).
  · Ước lượng lại hướng đèn SAU khi san (`uoc_luong_den`) phải cho «độ có hướng» thấp hơn hẳn
    trước khi san — đó là số đo nói nó làm đúng việc, không phải một nấc hạ phơi sáng.

NÓ KHÔNG LÀM ĐƯỢC GÌ, nói trước: bóng ĐỔ có biên cứng (mũi hắt lên má) không nằm trong mô hình
Lambert nên không được san — đó là việc của `khu_bong_do`, hai núm bổ sung nhau; điểm loá (specular)
là tần số cao nên giữ nguyên; vùng đã chìm hẳn vào đen không có gì để nhân; và trên PHÔNG nó không
đụng — phông phẳng thì N không đổi, không có gì có hướng để san.

=================================================================================================
VÌ SAO KHÔNG CÓ MODEL PHÁP TUYẾN RIÊNG
=================================================================================================
Lệnh 04/09 nói thẳng: *«Pháp tuyến suy từ bản đồ chiều sâu bằng gradient — KHÔNG cần model pháp
tuyến riêng.»* Đúng, và có lý do đo được chứ không chỉ là tiết kiệm: một model pháp tuyến thứ hai
là thêm ~100 MB tải về, thêm một lượt suy diễn 200 ms, và hai bản đồ ấy có thể MÂU THUẪN nhau
(pháp tuyến nói mặt nghiêng trái trong khi chiều sâu nói nghiêng phải). Suy từ chính bản đồ chiều
sâu thì hai thứ luôn nhất quán theo định nghĩa.

CÔNG THỨC, viết ra để người sau không phải đoán dấu:

    Coi bản đồ chiều sâu đã chuẩn hoá `d ∈ [0,1]` (LỚN = GẦN — Depth Anything trả nghịch đảo
    chiều sâu) là một MẶT ĐỘ CAO  z = d · K, với K tính bằng pixel (xem `NOI_KHOI`).
    Mặt độ cao z(x, y) có pháp tuyến:

        N ∝ ( −∂z/∂x , −∂z/∂y , 1 )        rồi chuẩn hoá  N ← N / ‖N‖

    Dấu trừ đến từ đạo hàm của mặt ẩn F(x,y,z) = z − f(x,y): ∇F = (−f_x, −f_y, 1). Trục y của
    ẢNH hướng XUỐNG, nên `ny` dương là «mặt hếch xuống dưới khung» — đúng quy ước mà `huong_den`
    dùng khi dựng vector đèn, và hai chỗ đó là hai chỗ DUY NHẤT biết về dấu của y.

    ∂z/∂x, ∂z/∂y lấy bằng Sobel 3×3 chia 8 (chuẩn hoá về «đơn vị mỗi pixel»). Trước đó bản đồ
    chiều sâu được LÀM MỀM nhẹ: model trả ở lưới 518 rồi phóng lên, nên đạo hàm thô là đạo hàm
    của bậc thang nội suy chứ không phải của khuôn mặt.

=================================================================================================
CHUẨN HOÁ CHIỀU SÂU THEO CHỦ THỂ — CHỖ NÀY QUYẾT ĐỊNH ĐÈN CÓ NHÌN RA HƯỚNG HAY KHÔNG
=================================================================================================
Bản đầu chuẩn hoá `d` theo min/max của CẢ KHUNG. Đo trên ảnh thật (`demo_train_44`, phông studio
xa): dải chiều sâu của khung là 0 → 1, nhưng riêng chủ thể chỉ chiếm 0,27 → 0,98 — và khuôn mặt
bên trong đó còn hẹp hơn nữa. Khối của cái mũi vì thế bị nén còn vài phần trăm của dải, `N` gần
như bằng (0, 0, 1) ở khắp mặt, và hậu quả là **đèn từ trái với đèn từ phải cho hai tấm ảnh gần
như trùng nhau** — một núm câm nhìn thì có vẻ chạy.

Nên `chieu_sau()` chuẩn hoá theo PHÂN VỊ 2/98 **bên trong mặt nạ chủ thể** khi có mặt nạ. Số đo
sau khi sửa (cùng ảnh, `NOI_KHOI = 0.8`, cao độ 20°, đo trên vùng da của `faceparse`):

    đèn từ TRÁI   s(nửa trái) 0,645   s(nửa phải) 0,516
    đèn từ PHẢI   s(nửa trái) 0,318   s(nửa phải) 0,436

=================================================================================================
PHA VÀO ẢNH: LÀM Ở KHÔNG GIAN SÁNG, KHÔNG ĐỤNG SẮC ĐỘ — VÀ KHÔNG CHÁY
=================================================================================================
Lệnh: *«giữ màu da tự nhiên (làm việc ở không gian sáng, không đụng sắc độ), không cháy vùng sáng
(kẹp mềm)»*. Cách làm ở đây thoả cả hai bằng ĐÚNG MỘT phép, và không cần đi vòng qua Lab:

    top   = max(B, G, R) của pixel      ← xem ngay dưới: vì sao KHÔNG phải độ sáng BT.601
    them  = phan · top                  ← ánh sáng thêm vào TỈ LỆ VỚI ALBEDO
    tran  = 1 − top                     ← khoảng trắng còn lại THẬT của pixel
    moi   = top + tran · (1 − e^(−them/tran))
    ra    = rgb · (moi / top)           ← MỘT hệ số cho cả ba kênh

Ba tính chất, cả ba đều là thứ đã phải trả giá ở chỗ khác trong repo:

  · **Sắc độ bất biến TUYỆT ĐỐI.** Nhân cả ba kênh cùng một hệ số thì tỉ lệ R:G:B không đổi ⇒
    hue và saturation (theo nghĩa HSV) không đổi. Cộng một hằng số vào ba kênh thì da nhạt dần
    về trắng — đúng cái vẻ «dán đèn» mà mắt nhận ra ngay.
  · **Không kênh nào vượt 1, nên không có phép cắt nào.** `1 − e^(−t/tran)` nằm trong [0, 1) ⇒
    `moi < top + tran = 1` ⇒ kênh lớn nhất còn dưới 1 ⇒ hai kênh kia đương nhiên cũng vậy.
    Pixel ĐANG là trắng có `tran = 0` ⇒ `moi = top` ⇒ **không bị đụng tới**, thay vì bị một
    phép kẹp cứng kéo tối xuống.
  · **Đen vẫn là đen.** `them` tỉ lệ với `top`: chỗ albedo bằng 0 (tóc đen, áo đen) không phản
    xạ gì cả — đó là vật lý, không phải tránh né. Cũng chính nhờ nó mà **cường độ 0 trả ảnh
    trùng bit**: `phan = 0 ⇒ moi = top ⇒ hệ số = 1`, và `test_relight` kiểm đúng điều này.

VÌ SAO NEO VÀO KÊNH LỚN NHẤT, KHÔNG NEO VÀO ĐỘ SÁNG. Bản đầu dùng `lum` (BT.601) làm mốc, và
gate bài 4 của `test_relight` bắt được ngay: pixel da sáng (0,98 · 0,80 · 0,72) có `lum = 0,83`,
tức trên giấy còn 0,17 khoảng trắng — nhưng kênh xanh lam của nó chỉ còn 0,02. Nhân lên là kênh
ấy vượt 1, bị `clip` cắt cụt, tỉ lệ ba kênh đổi, và **sắc độ trôi**: đo được lệch hue tới 9° ở
phân vị 99 trên vùng đã sáng lên. Neo vào `top` thì «khoảng trắng còn lại» là khoảng trắng của
chính pixel ấy, và con số đo lại được sau khi sửa là ≤ 1° (chỉ còn sai số làm tròn uint8).

=================================================================================================
LƯỚI LÀM VIỆC CỐ ĐỊNH — ĐỂ XEM-TRƯỚC VÀ ẢNH-XUẤT LÀ MỘT
=================================================================================================
Xem-trước chạy ở ~1600 px, ảnh xuất ở 8192 px. Nếu bản đồ chiếu sáng được tính ở khổ NGƯỜI GỌI
thì hai khổ ấy cho hai kết quả khác nhau — đúng lớp lỗi mà `faceparse.WORK_LONG_EDGE` đã dựng
lưới cố định để chặn. Nên ở đây cũng vậy: model chạy ở `LUOI_MODEL`, pháp tuyến và bản đồ chiếu
sáng dựng ở `LUOI_TRUONG`, chỉ **HỆ SỐ NHÂN** mới được phóng lên khổ thật. Hệ số là một trường
TRƠN (đã làm mềm), nên phóng nó lên bằng nội suy song tuyến không mất gì — trong khi phóng ảnh
thì mất.

Đó cũng là lý do file này KHÔNG cần chạy theo ô như `upscale.py`: phần đắt luôn ở khổ 518.

=================================================================================================
COREML THUA — ĐO RỒI MỚI CHỌN, VÀ LẦN NÀY NÓ NGƯỢC VỚI REAL-ESRGAN
=================================================================================================
Đo 04/09/2026 trên chính máy này (Apple Silicon, onnxruntime 1.19.2, ảnh 1024², lưới 518):

    nạp session     CPU     62 ms      CoreML   864 ms
    một lượt suy    CPU    210 ms      CoreML   863 ms      → CPU nhanh gấp 4,1

Và ORT nói thẳng vì sao, bằng đúng con số mà `inpaint_lama.py` và `upscale.py` đã trích cho hai
phía đối nghịch:

    LaMa                 : 621 mảnh / 7956 node   → CoreML THUA
    Real-ESRGAN          :   3 mảnh / 1024 node   → CoreML THẮNG
    Depth Anything V2 S  : 107 mảnh /  823 node   → CoreML THUA (ở đây)

107 mảnh trên 823 node nghĩa là đồ thị bị băm vụn và phí chuyển CPU↔ANE ăn hết phần thắng. Nên
mặc định là **CPU**, và `RETOUCH_DEPTH_EP=coreml` vẫn ép được cho ai muốn đo lại trên máy khác.

=================================================================================================
TRỌNG SỐ NẰM NGOÀI BẢN CÀI — CÙNG ĐƯỜNG VỚI REAL-ESRGAN
=================================================================================================
`/Users/Shared/AI_LIBRARY/SKY_Engine/DEPTH`, tải qua Trung tâm cấu hình. Ba chuỗi `KHO_CHUNG`
(đây · `app/src-tauri/src/depth.rs` · `app/src/lib/depth/model.ts`) phải trùng TỪNG KÝ TỰ.

XUẤT XỨ, nói thẳng vì nó không phải nguồn hiển nhiên — cùng thế khó của Real-ESRGAN:
`depth-anything/Depth-Anything-V2-Small` (nguồn gốc, **Apache-2.0**) CHỈ phát hành
`depth_anything_v2_vits.pth`, tức pickle của PyTorch, mà venv này cố ý không có torch. Bản dùng ở
đây là `onnx-community/depth-anything-v2-small` trên Hugging Face — **Apache-2.0**, khai
`base_model: depth-anything/Depth-Anything-V2-Small`, khổ vào động. Bản Base/Large của cùng nhà
là **CC-BY-NC-4.0 (cấm thương mại)** nên KHÔNG được đụng tới; chỉ bản Small mới sạch giấy tờ, và
đó là lý do danh sách trắng ở `depth.rs` chỉ có đúng một file.

SHA-256 `afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c`, 99 060 839 byte —
lấy từ `lfs.oid` của HF tree API và **đã kiểm khớp bằng `shasum -a 256` trên file tải về
04/09/2026**, không chép từ README.
"""
from __future__ import annotations

import json
import os
import threading
import time
from pathlib import Path
from typing import Callable

import cv2
import numpy as np

from . import nha_model
from . import dau_trong_so, ramtran

# ═════════════════════════════════════════════════════════════════════════════════════════════
# KHO TRỌNG SỐ
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: PHẢI TRÙNG TỪNG KÝ TỰ với `KHO_CHUNG` ở `app/src-tauri/src/depth.rs` và
#: `app/src/lib/depth/model.ts`. Xem khối cuối docstring đầu file.
KHO_CHUNG = "/Users/Shared/AI_LIBRARY/SKY_Engine/DEPTH"

#: Env ép kho — dành cho test và cho ca chạy engine ngoài vỏ app (không có file cài đặt).
ENV_KHO = "RETOUCH_DEPTH_KHO"
#: Env ép execution provider: `cpu` | `coreml`. Vắng = CPU (xem bảng đo ở đầu file).
ENV_EP = "RETOUCH_DEPTH_EP"

#: Cài đặt do Rust ghi khi Đại ca đổi/dời kho. Cạnh `esrgan-settings.json`.
_CAI_DAT = "Library/Application Support/SKY Engine/depth-settings.json"

#: Một file, và chỉ một — bản Small là bản DUY NHẤT của họ này có license thương mại được.
TEN_FILE = "depth_anything_v2_vits.onnx"
BYTE_FILE = 99_060_839


def kho() -> Path:
    """Kho trọng số ĐANG hiệu lực. Một cửa duy nhất — cùng hợp đồng `upscale.kho()`."""
    env = (os.environ.get(ENV_KHO) or "").strip()
    if env:
        return Path(env)
    try:
        p = Path.home() / _CAI_DAT
        if p.is_file():
            chon = json.loads(p.read_text(encoding="utf-8")).get("kho")
            if isinstance(chon, str) and chon.strip():
                return Path(chon)
    except (OSError, ValueError):
        pass                      # file cài đặt hỏng/không đọc được ⇒ kho mặc định, không ném
    return Path(KHO_CHUNG)


#: BẢN ĐI KÈM APP. `bootstrap.MODEL_SPECS` đã tải chính file này cho `background.py` (làm mờ nền
#: theo chiều sâu) từ 01/08 — `engine/models/depth_anything_v2_small.onnx`, TRÙNG TỪNG BYTE với file
#: kho chung (sha256 afb6a5c2…, 99 060 839 B, kiểm 04/09). Không soi nó là mời Đại ca tải lại 99 MB
#: đã nằm sẵn trên máy — đúng cái Trung tâm cấu hình đang làm trước hôm nay.
_BAN_DI_KEM = Path(__file__).resolve().parents[1] / "models" / "depth_anything_v2_small.onnx"


def duong_model() -> Path:
    """Kho chung trước (Đại ca tự tải/dời được), rồi mới tới bản đi kèm app.

    THỨ TỰ NÀY LÀ CỐ Ý: file trong kho chung là file NGƯỜI DÙNG cầm — dời kho, đổi model, xoá đi
    đều phải có hiệu lực ngay. Bản đi kèm chỉ là lưới đỡ để tính năng chạy được ngay sau khi cài,
    không cần một lượt tải nào."""
    trong_kho = kho() / TEN_FILE
    if trong_kho.is_file():
        return trong_kho
    if _BAN_DI_KEM.is_file():
        return _BAN_DI_KEM
    return trong_kho


def co_model() -> bool:
    """HỎI ĐĨA mỗi lần — người dùng có thể xoá file giữa hai lượt xuất."""
    try:
        return duong_model().is_file()
    except OSError:
        return False


# ═════════════════════════════════════════════════════════════════════════════════════════════
# LỖI — CÂU TIẾNG NGƯỜI, KHÔNG PHẢI TRACEBACK
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Kế thừa `RuntimeError` để tầng job của `service.py` (bắt `Exception`, đưa `str(exc)` ra UI) đã
# lo sẵn — không tầng nào phải thêm một nhánh `except` mới.


class ThieuTrongSo(RuntimeError):
    """Chưa tải model chiều sâu. Câu nói rõ tải ở đâu."""


class QuaTran(RuntimeError):
    """Khổ ảnh vượt trần RAM của phép này. Câu nói rõ ba con số."""


# ═════════════════════════════════════════════════════════════════════════════════════════════
# SESSION
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: Cạnh dài lưới CHẠY MODEL. 518 = 37 × 14, và 14 là kích thước patch của backbone ViT-S —
#: khổ vào phải chia hết cho 14, còn 518 là khổ huấn luyện của chính checkpoint.
LUOI_MODEL = 518
#: Bội số bắt buộc của cạnh vào.
LUONG_TU = 14

#: Cạnh dài lưới dựng PHÁP TUYẾN + BẢN ĐỒ CHIẾU SÁNG. Bằng lưới model: dựng trường ở khổ lớn hơn
#: chỉ là nội suy lại chính bản đồ 518 rồi lấy đạo hàm của phép nội suy ấy.
LUOI_TRUONG = 518

#: Chuẩn hoá ImageNet — đúng bộ tiền xử lý của `DPTImageProcessor` mà bản ONNX này được xuất kèm.
#: Sai thang ở đây KHÔNG ném lỗi, nó chỉ trả một bản đồ chiều sâu vô nghĩa; xem cùng bài học ở
#: `inpaint_lama.py` khối «THANG ĐẦU VÀO».
_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)

#: Số đo trên máy này (04/09/2026, ảnh 1024², CPU EP) — UI dùng để dự báo TRƯỚC khi bấm, cùng
#: hợp đồng `upscale.MS_MOI_MPX`. Phép này chạy ở lưới CỐ ĐỊNH nên chi phí gần như KHÔNG phụ
#: thuộc khổ ảnh vào: đây là ms cho MỘT LƯỢT, không phải ms mỗi megapixel.
MS_MOI_LUOT: dict[str, float] = {
    "CPUExecutionProvider": 210.0,
    "CoreMLExecutionProvider": 863.0,
}
TYPICAL_LOAD_MS = 62.0

LAST_MS: float = 0.0
LOAD_MS: float = 0.0

_SESSION = None
_HONG = False
_EP_DANG_DUNG: str = ""
#: DẤU của file đã nạp (ASTRA-AUD-006) — xem `dau_trong_so`. Ở đây dấu còn bắt được cú RƠI VỀ
#: BẢN ĐI KÈM: xoá file trong kho là `duong_model()` đổi đường, dấu đổi theo, session nạp lại.
_DAU: dau_trong_so.Dau = dau_trong_so.CHUA_NAP
#: Cùng lý do `upscale._KHOA_NAP`: hai luồng cùng dựng một session 99 MB thì một bản bị vứt.
_KHOA_NAP = threading.Lock()
#: Khoá quanh CHÍNH lượt suy diễn — cùng lẽ `faceparse._infer_lock`: hai lượt song song ở lưới
#: 518 là hai lần cấp phát trung gian trên một máy đã giữ ảnh 45 MP.
_KHOA_CHAY = threading.Lock()


def _thu_tu_ep() -> list[str]:
    """CPU trước — NGƯỢC với `upscale.py`, và đó là kết luận của phép đo, xem đầu file."""
    ep = (os.environ.get(ENV_EP) or "").strip().lower()
    if ep == "coreml":
        return ["CoreMLExecutionProvider", "CPUExecutionProvider"]
    if ep == "cpu":
        return ["CPUExecutionProvider"]
    return ["CPUExecutionProvider"]


def _session():
    """Session ORT. Nạp lười, nhớ lại, `None` khi thiếu file hoặc ORT từ chối."""
    global _SESSION, _HONG, _DAU, LOAD_MS, _EP_DANG_DUNG
    if _SESSION is not None or _HONG:
        if dau_trong_so.dau(duong_model()) == _DAU:
            return _SESSION
        reset()          # trọng số đã đổi/xoá ⇒ quên session VÀ cờ hỏng, rồi nạp lại bên dưới
    with _KHOA_NAP:
        if _SESSION is not None or _HONG:
            return _SESSION
        p = duong_model()
        _DAU = dau_trong_so.dau(p)
        if not p.is_file():
            return None                       # phân biệt «thiếu file» với «nạp hỏng»
        import onnxruntime as ort
        co = ort.get_available_providers()
        for ep in _thu_tu_ep():
            if ep not in co:
                continue
            try:
                t0 = time.perf_counter()
                s = ort.InferenceSession(str(p), providers=[ep])
                LOAD_MS = (time.perf_counter() - t0) * 1000.0
                _SESSION = s
                _EP_DANG_DUNG = ep
                return s
            except Exception:                 # noqa: BLE001 — EP kế tiếp, không giết lượt xuất
                continue
        _HONG = True
        return None


def ep_dang_dung() -> str:
    return _EP_DANG_DUNG


def loaded() -> bool:
    return _SESSION is not None


def du_bao_ms() -> float:
    """Dự báo THÔ cho UI. Cộng phí nạp khi session chưa có — bài học `inpaint_lama`."""
    ep = ep_dang_dung() or _thu_tu_ep()[0]
    return MS_MOI_LUOT.get(ep, MS_MOI_LUOT["CPUExecutionProvider"]) + (0.0 if loaded() else TYPICAL_LOAD_MS)


def reset() -> None:
    """Quên session (test đổi kho giữa chừng). Cùng hợp đồng `faceparse.reset()`."""
    global _SESSION, _HONG, _DAU, _EP_DANG_DUNG
    with _KHOA_NAP:
        _SESSION = None
        _HONG = False
        _DAU = dau_trong_so.CHUA_NAP
        _EP_DANG_DUNG = ""


# ═════════════════════════════════════════════════════════════════════════════════════════════
# TRẦN RAM
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Phép này KHÔNG phóng to ảnh, nhưng nó vẫn cấp phát ở khổ NGƯỜI GỌI: một hệ số float32 (4 B/px)
# + ảnh ra float32 3 kênh (12 B/px) + bản đồ độ sáng (4 B/px). 20 B/px. Trên tấm 45 MP của Đại ca
# là 900 MB — đủ để đáng một lời từ chối CÓ SỐ, thay vì một cú OOM giết cả app (bài học SeedVR2,
# xem `sdcpp.rs` hằng `KHO_TOI_DA`).

_BYTE_MOI_PIXEL = 20
#: Phần RAM máy dành cho MỘT lượt. 10% — cùng con số `upscale._PHAN_RAM`, cùng lý do.
_PHAN_RAM = 0.10


def tran_pixel() -> int:
    """Trần số pixel ảnh VÀO. RAM không đọc được ⇒ 16 GiB, phía an toàn của `ramtran`."""
    ram = ramtran.ram_bytes_hieu_luc() or ramtran.NGUONG_16GB
    return int(ram * _PHAN_RAM / _BYTE_MOI_PIXEL)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# CHIỀU SÂU + PHÁP TUYẾN
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: NỔI KHỐI — hệ số đổi «chiều sâu chuẩn hoá 0..1» thành «độ cao tính bằng pixel»:
#:     z = d · NOI_KHOI · max(H, W)
#: Nhân với cạnh dài chứ không phải một số pixel tuyệt đối: nhờ vậy trường pháp tuyến BẤT BIẾN
#: theo khổ ảnh (cả z lẫn bước lấy đạo hàm cùng co giãn), tức xem-trước và ảnh xuất cùng một khối.
#:
#: 0,8 là con số ĐO, không phải số tròn. Bảng dựng 04/09 trên `demo_train_44` (đèn 20°, đo `s`
#: trên vùng da của `faceparse`, chênh lệch hai nửa mặt càng lớn càng «ra hướng»):
#:     0,15  → chênh 0,08   đèn gần như không nhìn ra hướng
#:     0,35  → chênh 0,13
#:     0,80  → chênh 0,19   ← chọn
#:     1,60  → chênh 0,26   nhưng hốc mắt và cánh mũi đen kịt: ảnh đọc ra là MẶT NẠ THẠCH CAO
#: Trên 1,0 thì lỗi của bản đồ chiều sâu (biên tóc, gọng kính) bị khuếch đại thành khối giả.
NOI_KHOI = 0.8

#: Bán kính làm mềm chiều sâu TRƯỚC khi lấy đạo hàm, theo tỉ lệ cạnh dài của LƯỚI TRƯỜNG.
#: Không có bước này thì Sobel đọc bậc thang của phép nội suy 518 → khổ gốc chứ không đọc mặt.
MEM_CHIEU_SAU = 0.006

#: Phân vị chuẩn hoá chiều sâu TRONG mặt nạ chủ thể. 2/98 chứ không phải 0/100: một pixel biên
#: tóc lệch là cả dải bị kéo, và khi ấy khối của khuôn mặt lại bị nén — xem khối «CHUẨN HOÁ» đầu file.
PHAN_VI = (2.0, 98.0)


def _fit_luoi(bgr: np.ndarray, canh_dai: int) -> np.ndarray:
    """Thu ảnh về lưới cạnh dài `canh_dai`, hai cạnh bội của `LUONG_TU`."""
    h, w = bgr.shape[:2]
    sc = canh_dai / float(max(h, w))
    nh = max(LUONG_TU, int(round(h * sc / LUONG_TU)) * LUONG_TU)
    nw = max(LUONG_TU, int(round(w * sc / LUONG_TU)) * LUONG_TU)
    interp = cv2.INTER_AREA if sc < 1.0 else cv2.INTER_LINEAR
    return cv2.resize(bgr, (nw, nh), interpolation=interp)


@nha_model.dung("relight")
def chieu_sau(bgr: np.ndarray, *, sub_alpha: np.ndarray | None = None) -> np.ndarray:
    """
    Bản đồ chiều sâu chuẩn hoá 0..1 ở **LƯỚI TRƯỜNG** (không phải khổ người gọi). LỚN = GẦN.

    `bgr` float32 0..1 hoặc uint8, BGR. `sub_alpha` ở khổ NGƯỜI GỌI (hoặc None) — dùng để chọn
    dải chuẩn hoá theo chủ thể; xem khối «CHUẨN HOÁ CHIỀU SÂU THEO CHỦ THỂ» đầu file.

    Ném `ThieuTrongSo` khi chưa có model — câu tiếng người, không traceback.
    """
    s = _session()
    if s is None:
        if not co_model():
            raise ThieuTrongSo(
                f"Chưa có model chiều sâu ({TEN_FILE}). Mở Trung tâm cấu hình › Retouch › "
                f"Ánh sáng 3D rồi bấm «Tải về» (khoảng 99 MB). Kho đang tra: {kho()}")
        raise ThieuTrongSo(
            f"Không nạp được model chiều sâu: {duong_model()} có trên đĩa nhưng ONNX Runtime "
            f"từ chối. Xoá rồi tải lại trong Trung tâm cấu hình.")

    u8 = bgr if bgr.dtype == np.uint8 else np.clip(bgr * 255.0, 0, 255).astype(np.uint8)
    nho = _fit_luoi(u8, LUOI_MODEL)
    rgb = nho[:, :, ::-1].astype(np.float32) / 255.0
    x = np.ascontiguousarray(((rgb - _MEAN) / _STD).transpose(2, 0, 1)[None])

    global LAST_MS
    t0 = time.perf_counter()
    with _KHOA_CHAY:
        d = s.run(None, {s.get_inputs()[0].name: x})[0][0]
    LAST_MS = (time.perf_counter() - t0) * 1000.0

    d = np.asarray(d, dtype=np.float32)
    truong = _fit_luoi(u8, LUOI_TRUONG).shape[:2]
    if d.shape[:2] != truong:
        d = cv2.resize(d, (truong[1], truong[0]), interpolation=cv2.INTER_CUBIC)

    # ── DẢI CHUẨN HOÁ: theo CHỦ THỂ khi có mặt nạ, theo cả khung khi không ────────────────
    mau = d
    if sub_alpha is not None and sub_alpha.size:
        a = cv2.resize(np.asarray(sub_alpha, dtype=np.float32), (d.shape[1], d.shape[0]),
                       interpolation=cv2.INTER_LINEAR)
        trong = a > 0.5
        # Sàn 1%: mặt nạ gần rỗng (dò hụt chủ thể) thì phân vị trên vài chục pixel là ngẫu
        # nhiên — thà lùi về cả khung, suy giảm chứ không sai.
        if trong.sum() >= 0.01 * trong.size:
            mau = d[trong]
    lo, hi = (float(v) for v in np.percentile(mau, PHAN_VI))
    return np.clip((d - lo) / max(hi - lo, 1e-6), 0.0, 1.0).astype(np.float32)


def phap_tuyen(d: np.ndarray, *, noi_khoi: float = NOI_KHOI
               ) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Pháp tuyến `(nx, ny, nz)` suy từ bản đồ chiều sâu bằng gradient. Công thức ở đầu file.

    `ny` theo trục y CỦA ẢNH (hướng XUỐNG). Đơn vị của z là pixel của chính lưới `d`.
    """
    h, w = d.shape[:2]
    sig = max(1.0, MEM_CHIEU_SAU * max(h, w))
    ds = cv2.GaussianBlur(d, (0, 0), sig, borderType=cv2.BORDER_REPLICATE)
    z = ds * (float(noi_khoi) * max(h, w))
    # Sobel/8 = xấp xỉ đạo hàm trung tâm có làm mượt ngang trục kia. Chia 8 là chuẩn hoá về
    # «đơn vị z mỗi pixel»; bỏ nó thì `noi_khoi` mang một hằng số 8 giấu trong người.
    gx = cv2.Sobel(z, cv2.CV_32F, 1, 0, ksize=3) / 8.0
    gy = cv2.Sobel(z, cv2.CV_32F, 0, 1, ksize=3) / 8.0
    n = np.sqrt(gx * gx + gy * gy + 1.0, dtype=np.float32)
    return (-gx / n).astype(np.float32), (-gy / n).astype(np.float32), (1.0 / n).astype(np.float32)


def huong_den(ngang_do: float, cao_do: float) -> tuple[float, float, float]:
    """
    Vector ĐƠN VỊ trỏ từ mặt phẳng ảnh về phía ngọn đèn, từ hai góc tính bằng ĐỘ.

    Quy ước, chọn theo cách một thợ ảnh dựng đèn chứ không theo toạ độ cầu của sách:

        `ngang_do`  quay đèn trong mặt phẳng NGANG.  0 = đèn ngay trên trục ống kính;
                    ÂM = đèn sang TRÁI khung; DƯƠNG = sang PHẢI khung.
        `cao_do`    nâng đèn.                        0 = ngang tầm mắt;
                    DƯƠNG = đèn CAO hơn; ÂM = đèn thấp hơn (đèn hắt từ dưới).

        Lx = sin(ngang) · cos(cao)
        Ly = −sin(cao)              ← trục y của ẢNH hướng xuống, nên đèn cao là Ly ÂM
        Lz = cos(ngang) · cos(cao)  ← dương = về phía máy ảnh

    Vector đã có chuẩn 1 sẵn (không cần chuẩn hoá lại): Lx²+Ly²+Lz² = cos²(cao)+sin²(cao) = 1.

    Ở (0, 0) đèn trùng trục ống kính ⇒ `N·L = nz` ⇒ ánh sáng phẳng, đúng thứ người dùng chờ đợi
    khi cả hai núm hướng để ở giữa.
    """
    a = np.deg2rad(float(ngang_do))
    e = np.deg2rad(float(cao_do))
    return (float(np.sin(a) * np.cos(e)), float(-np.sin(e)), float(np.cos(a) * np.cos(e)))


# ═════════════════════════════════════════════════════════════════════════════════════════════
# PHA ÁNH SÁNG VÀO ẢNH — MỘT CỬA DUY NHẤT CHO CẢ HAI NÚM
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: Hệ số BT.601. Cùng bộ số `cv2.COLOR_BGR2GRAY` dùng — hai công thức độ sáng khác nhau trong
#: một repo là hai vùng «trắng» khác nhau, và phép kẹp mềm ở dưới dựa vào đúng định nghĩa này.
_W_BGR = np.array([0.114, 0.587, 0.299], dtype=np.float32)


def _do_sang(bgr: np.ndarray) -> np.ndarray:
    return (bgr[:, :, 0] * _W_BGR[0] + bgr[:, :, 1] * _W_BGR[1]
            + bgr[:, :, 2] * _W_BGR[2]).astype(np.float32)


def _pha(bgr: np.ndarray, phan: np.ndarray) -> np.ndarray:
    """
    Thêm ánh sáng theo TỈ PHẦN `phan` (không thứ nguyên, ≥ 0), kẹp mềm, giữ nguyên sắc độ.

    Công thức + ba tính chất: xem khối «PHA VÀO ẢNH» ở đầu file. `phan ≡ 0` ⇒ trả về **chính
    mảng vào**, không phải một bản sao có cùng giá trị — người gọi ở `pipeline` so `is` được, và
    gate «cường độ 0 trùng bit» của `test_relight` là bài kiểm của đúng nhánh này.

    VÌ SAO NEO VÀO KÊNH LỚN NHẤT CHỨ KHÔNG VÀO ĐỘ SÁNG. Bản đầu tính khoảng trắng còn lại trên
    ĐỘ SÁNG (`lum`), và gate bài 4 bắt được ngay: một pixel da sáng (0,98 · 0,80 · 0,72) có
    `lum = 0,83`, tức trên giấy còn 0,17 khoảng trắng — nhưng kênh xanh lam của nó chỉ còn 0,02.
    Nhân lên là kênh ấy vượt 1, bị `clip` cắt cụt, và tỉ lệ R:G:B đổi ⇒ **sắc độ trôi**: đo được
    lệch hue tới 9° ở phân vị 99. Neo vào `top = max(B, G, R)` thì khoảng trắng là khoảng trắng
    THẬT của pixel: không kênh nào chạm 1, không có phép cắt nào, và tỉ lệ ba kênh bất biến
    TUYỆT ĐỐI (sai số duy nhất còn lại là làm tròn về uint8).

    Đổi lại, chỗ có một kênh gần bão hoà nhận ít ánh sáng hơn — đó là vật lý, không phải nhượng
    bộ: kênh ấy KHÔNG CÒN chỗ để sáng thêm mà vẫn giữ được màu.
    """
    if not np.any(phan > 0.0):
        return bgr
    top = bgr.max(axis=2)
    them = phan * top                      # ánh sáng thêm TỈ LỆ VỚI ALBEDO — xem đầu file
    tran = np.maximum(1.0 - top, 1e-6)
    moi = top + tran * (1.0 - np.exp(-them / tran))
    # `top` bằng 0 ⇒ `them` cũng bằng 0 ⇒ hệ số 1. Nhánh `where` chỉ để không chia 0.
    he_so = np.where(top > 1e-6, moi / np.maximum(top, 1e-6), 1.0).astype(np.float32)
    return np.clip(bgr * he_so[:, :, None], 0.0, 1.0, dtype=np.float32)


def _len_kho(truong: np.ndarray, shape: tuple) -> np.ndarray:
    """Phóng một TRƯỜNG TRƠN từ lưới làm việc lên khổ người gọi. Song tuyến là đủ — xem đầu file."""
    if truong.shape[:2] == tuple(shape[:2]):
        return truong
    return cv2.resize(truong, (int(shape[1]), int(shape[0])), interpolation=cv2.INTER_LINEAR)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# NÚM 1 — DỰNG LẠI ÁNH SÁNG
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: Bán kính làm mềm bản đồ `N·L`, theo tỉ lệ cạnh dài lưới trường, ở `do_mem = 1`. Softbox to
#: làm mềm ĐƯỜNG CHUYỂN sáng-tối; làm mềm bản đồ chiếu sáng là xấp xỉ rẻ và đúng hướng của nó.
MEM_TOI_DA = 0.05
#: Cường độ 1,0 của núm ⇒ ánh sáng thêm bằng đúng độ sáng sẵn có ở chỗ `N·L = 1`. Trần này giữ
#: núm nằm trong vùng còn đọc ra là ánh sáng; trên nữa thì kẹp mềm nuốt hết và núm hoá câm.
CUONG_TOI_DA = 1.2


# ─── NÚM TRUNG TÂM CẤU HÌNH (05/09) ────────────────────────────────────────────────────────────
# Bốn hằng số của file này (`NOI_KHOI` · `MEM_TOI_DA` · `CUONG_TOI_DA` · `NANG_TOI_DA`) nay có
# bản NÚM trong `EngineTuning` (nhóm «Ánh sáng 3D», `light_*`). Hằng số vẫn là MẶC ĐỊNH và là lưới
# đỡ khi hàm được gọi không kèm `t` (test, gate, mọi lời gọi cũ) — đúng khuôn `dodgeburn._knob`:
# thêm trường vào tuning là module tự đọc giá trị mới, không sửa một dòng nào ở chỗ dùng.
# Vì sao không đọc thẳng `t.light_noi_khoi`: `relight` cố ý không import `tuning` (nó là module
# xử lý ảnh, sổ núm là chuyện của `pipeline`), và một `AttributeError` ở đây giết cả lượt xuất
# vì một bản tuning cũ thiếu trường.


def _knob(t, name: str, fallback: float) -> float:
    v = getattr(t, name, None) if t is not None else None
    return fallback if v is None else float(v)


def tran_cuong(t=None) -> float:
    """Trần của `cuong_do` — `pipeline` nhân thang núm 0..1 với số này. MỘT chỗ, không hai."""
    return max(0.0, _knob(t, "light_cuong_toi_da", CUONG_TOI_DA))


def dung_lai_anh_sang(bgr: np.ndarray, *, ngang_do: float, cao_do: float,
                      cuong_do: float, do_mem: float,
                      sub_alpha: np.ndarray | None = None,
                      moc: Callable[[int, int], None] | None = None,
                      t=None) -> np.ndarray:
    """
    Thêm MỘT ngọn đèn ảo có hướng. `bgr` float32 0..1 BGR ở khổ bất kỳ; trả mảng MỚI (hoặc
    CHÍNH `bgr` khi `cuong_do <= 0` — xem `_pha`).

    `ngang_do`, `cao_do`  độ, quy ước ở `huong_den`.
    `cuong_do`            0..`tran_cuong(t)`. 0 ⇒ không đụng một bit nào.
    `do_mem`              0..1, độ mềm của đường chuyển sáng-tối.
    `sub_alpha`           mặt nạ chủ thể ở khổ `bgr`, hoặc None.
    `t`                   `EngineTuning` hoặc None — xem khối «NÚM TRUNG TÂM CẤU HÌNH» ở trên.

    VÌ SAO NHÂN VỚI MẶT NẠ CHỦ THỂ. Phông studio là một mặt PHẲNG: `N·L` trên đó là một hằng số,
    nên «thêm đèn» ở đó chỉ là tăng phơi sáng cái phông — trong khi bản đồ chiều sâu ở vùng phông
    lại chính là chỗ model đoán tệ nhất (không có gì để bám). Nên đèn chỉ rọi lên CHỦ THỂ, và
    câu ấy được nói thẳng trong `registry`. Không có mặt nạ ⇒ rọi cả khung, suy giảm chứ không tắt.

    `moc(i, n)` gọi sau mỗi chặng — điểm cắm tiến độ VÀ huỷ; ngoại lệ từ `moc` cố ý không bị
    nuốt (đó là đường `pipeline._bao` ném `Cancelled` xuyên qua đây), đúng khuôn `upscale.nang_anh`.
    """
    if bgr.ndim != 3 or bgr.shape[2] != 3:
        raise ValueError(f"relight: cần ảnh 3 kênh HWC, nhận {bgr.shape}")
    cuong = float(np.clip(cuong_do, 0.0, tran_cuong(t)))
    if cuong <= 0.0:
        return bgr
    _kiem_tran(bgr)

    if moc is not None:
        moc(0, 2)
    d = chieu_sau(bgr, sub_alpha=sub_alpha)
    nx, ny, nz = phap_tuyen(d, noi_khoi=_knob(t, "light_noi_khoi", NOI_KHOI))
    if moc is not None:
        moc(1, 2)

    lx, ly, lz = huong_den(ngang_do, cao_do)
    # Kẹp ở 0: mặt quay LƯNG lại đèn không nhận gì cả. Không dùng «wrap lighting» (cho phép âm
    # rồi dời gốc) — nó làm mềm ảnh đẹp hơn nhưng biến ngọn đèn có hướng thành một lớp sáng đều,
    # tức là đúng cái núm câm mà cả file này sinh ra để tránh.
    s = np.clip(nx * lx + ny * ly + nz * lz, 0.0, None).astype(np.float32)
    mem = float(np.clip(do_mem, 0.0, 1.0))
    if mem > 0.0:
        sig = max(1.0, mem * _knob(t, "light_mem_toi_da", MEM_TOI_DA) * max(s.shape[:2]))
        s = cv2.GaussianBlur(s, (0, 0), sig, borderType=cv2.BORDER_REPLICATE)

    s = _len_kho(s, bgr.shape)
    if sub_alpha is not None and sub_alpha.size:
        s = s * _len_kho(np.asarray(sub_alpha, dtype=np.float32), bgr.shape)

    src = np.clip(np.asarray(bgr, dtype=np.float32), 0.0, 1.0)
    ra = _pha(src, cuong * s)
    if moc is not None:
        moc(2, 2)
    return ra


# ═════════════════════════════════════════════════════════════════════════════════════════════
# NÚM 2 — KHỬ BÓNG ĐỔ CHÂN DUNG
# ═════════════════════════════════════════════════════════════════════════════════════════════
#
# BÀI TOÁN, PHÁT BIỂU CHO ĐÚNG. «Bóng đổ» trên một khuôn mặt không phải là «chỗ tối». Nửa mặt
# quay khỏi đèn cũng tối, nhưng đó là KHỐI — xoá nó đi là làm phẳng khuôn mặt, đúng lỗi mà
# `dodgeburn.even` đã trả giá («5 điểm phần trăm trong đó đến từ việc ÉP PHẲNG khối sáng của đèn
# softbox»). Bóng ĐỔ là chỗ tối mà HÌNH HỌC KHÔNG GIẢI THÍCH ĐƯỢC: mũi hắt lên má, tóc mái đổ
# xuống trán, vành mũ cắt ngang mắt.
#
# CÁCH PHÂN BIỆT — MỘT PHÉP BÌNH PHƯƠNG TỐI THIỂU BỐN ẨN, KHÔNG PHẢI MỘT NGƯỠNG.
# Với một nguồn sáng có hướng + một nền sáng đều, độ sáng trên một bề mặt Lambert là hàm TUYẾN
# TÍNH của pháp tuyến:
#
#     L(x) ≈ c₀ + c⃗ · N(x)          (c₀ = nền, c⃗ = hướng × cường độ đèn chính)
#
# Nên: lấy trường độ sáng TRƠN của vùng da (làm mờ mạnh để bỏ kết cấu), khớp bốn hệ số
# (c₀, cx, cy, cz) bằng bình phương tối thiểu TRÊN CHÍNH TẤM ẢNH ẤY, rồi nhìn PHẦN DƯ:
#
#     thiếu(x) = max(0, dự_đoán(x) − đo_được(x))
#
# Chỗ nào tối hơn hẳn mức mà hình học của chính nó cho phép — đó là bóng đổ. Nửa mặt tối vì quay
# khỏi đèn thì đã nằm trong `c⃗ · N` rồi, nên phần dư của nó bằng 0 và phép này KHÔNG đụng vào.
# Đó là toàn bộ lý do đi qua chiều sâu: không có `N` thì không có cách nào tách hai thứ ấy.
#
# NÂNG THEO TỈ LỆ, KHÔNG NÂNG TUYỆT ĐỐI. Hệ số nhân, và nhân trên trường TRƠN — nên tỉ số giữa
# một lỗ chân lông và vùng da quanh nó không đổi. Cộng một hằng số vào vùng bóng thì kết cấu bị
# nén lại và da hoá nhựa; đó là cách hỏng mà `blemish`/`freqsep` đã gặp ở dạng khác.
#
# NÓ KHÔNG LÀM ĐƯỢC GÌ, nói ra để `registry` khai đúng: chỗ đã chìm hẳn vào đen (`lum → 0`)
# không có gì để nhân lên; bóng đổ trên PHÔNG không được đụng tới (mặt nạ là da); và một cái
# bóng có BIÊN CỨNG vẫn còn biên sau khi nâng — nó mờ đi, không biến mất.

#: Bán kính lấy trường độ sáng TRƠN, theo tỉ lệ cạnh dài lưới trường. 3% ≈ bề rộng một cánh mũi
#: ở khổ chân dung: nhỏ hơn thì trường bám theo kết cấu da (và phép nâng thành một bộ lọc mài
#: nhoè), lớn hơn thì chính cái bóng bị làm mờ vào nền và phần dư biến mất cùng nó.
MEM_TRUONG = 0.03
#: Trần hệ số nâng. 1,9 ≈ +0,93 EV. Trên nữa thì vùng bóng sâu bị kéo lên kèm theo cả nhiễu của
#: nó, và ảnh đọc ra là «kéo shadow» — đúng cách hỏng mà `registry` đã ghi cho `tone.radiance`.
NANG_TOI_DA = 1.9
#: Sàn độ sáng ở mẫu số của phép nâng tỉ lệ. Không có nó thì một pixel gần đen cho hệ số vô hạn.
SAN_SANG = 0.04


class _KhopDen:
    """
    Kết quả của MỘT phép khớp Lambert trên vùng da — dùng chung cho `khu_bong_do`,
    `lam_diu_den_co_san` và `uoc_luong_den`. Mọi trường ở LƯỚI TRƯỜNG (`hw`), không phải khổ ảnh.

        he        (c₀, cx, cy, cz) — bốn hệ số của `L ≈ c₀ + c⃗·N`
        du_doan   bản khớp, tức độ sáng mà HÌNH HỌC dự đoán cho từng điểm
        truong    độ sáng TRƠN đo được trên da (normalized convolution)
        sk        mặt nạ da ở lưới trường, 0..1
        sig       sigma đã dùng để lấy `truong` — phép làm mềm lần hai của người gọi lấy nửa số này
        nx ny nz  pháp tuyến
    """

    __slots__ = ("he", "du_doan", "truong", "sk", "sig", "nx", "ny", "nz", "hw")

    def __init__(self, he, du_doan, truong, sk, sig, nx, ny, nz, hw):
        self.he, self.du_doan, self.truong, self.sk, self.sig = he, du_doan, truong, sk, sig
        self.nx, self.ny, self.nz, self.hw = nx, ny, nz, hw


def _mat_na_da(bgr: np.ndarray, skin_alpha):
    """Mặt nạ da ở khổ người gọi — tự hỏi `faceparse` khi không được đưa; None = không dò được."""
    if skin_alpha is not None:
        return skin_alpha
    from . import faceparse
    return faceparse.skin_alpha(np.clip(bgr * 255.0, 0, 255).astype(np.uint8))


def _khop_den(src: np.ndarray, skin_alpha: np.ndarray, sub_alpha, *, t=None,
              moc: Callable[[int, int], None] | None = None) -> "_KhopDen | None":
    """
    Khớp `L ≈ c₀ + c⃗·N` trên vùng da. `src` float32 0..1 đã kẹp. None = không đủ da để khớp.

    TÁCH RA 05/09 để việc thứ ba dùng CHUNG với `khu_bong_do` — hai núm phải nhìn CÙNG một mô
    hình đèn, nếu không «khử bóng» và «làm dịu đèn» sẽ cãi nhau về hướng đèn trên cùng khuôn mặt.
    Thứ tự phép giữ nguyên từng bước so với bản 04/09 nằm trong `khu_bong_do`, nên kết quả của
    núm khử bóng không nhúc nhích một bit vì lần tách này (gate bài 5 canh).
    """
    if moc is not None:
        moc(0, 2)
    d = chieu_sau(src, sub_alpha=sub_alpha)
    nx, ny, nz = phap_tuyen(d, noi_khoi=_knob(t, "light_noi_khoi", NOI_KHOI))
    hw = d.shape[:2]
    if moc is not None:
        moc(1, 2)

    # Cả phép khớp chạy ở LƯỚI TRƯỜNG: 518² thay vì 45 M pixel, và `lstsq` trên 250 nghìn hàng
    # đã thừa thãi cho bốn ẩn. Chỉ hệ số nhân mới đi lên khổ thật.
    sk = np.clip(_thu(np.asarray(skin_alpha, dtype=np.float32), hw), 0.0, 1.0)
    lum_nho = _thu(_do_sang(src), hw)

    sig = max(1.0, _knob(t, "light_mem_truong", MEM_TRUONG) * max(hw))
    tu = cv2.GaussianBlur(lum_nho * sk, (0, 0), sig, borderType=cv2.BORDER_REPLICATE)
    mau = cv2.GaussianBlur(sk, (0, 0), sig, borderType=cv2.BORDER_REPLICATE)
    # Chia cho tổng TRỌNG SỐ chứ không phải làm mờ thẳng `lum·sk`: bản kia kéo nền tối ngoài
    # mặt vào trong biên da, và cả vành mặt trở thành «thiếu sáng» giả.
    truong = tu / np.maximum(mau, 1e-4)

    trong = sk > 0.5
    # Sàn 500 pixel LƯỚI TRƯỜNG (≈ 0,2% của 518²): dưới mức ấy `lstsq` khớp nhiễu, và một bộ hệ
    # số khớp nhiễu cho một bản đồ «thiếu sáng» phủ khắp mặt.
    if int(trong.sum()) < 500:
        return None
    A = np.stack([np.ones(int(trong.sum()), np.float32),
                  nx[trong], ny[trong], nz[trong]], axis=1)
    try:
        he, *_ = np.linalg.lstsq(A, truong[trong], rcond=None)
    except np.linalg.LinAlgError:
        return None                     # ma trận suy biến (mặt phẳng tuyệt đối) — không ép
    du_doan = he[0] + he[1] * nx + he[2] * ny + he[3] * nz
    return _KhopDen(he, du_doan, truong, sk, sig, nx, ny, nz, hw)


def khu_bong_do(bgr: np.ndarray, *, suc: float,
                skin_alpha: np.ndarray | None = None,
                sub_alpha: np.ndarray | None = None,
                moc: Callable[[int, int], None] | None = None,
                t=None) -> np.ndarray:
    """
    Nâng những mảng tối trên DA mà hình học không giải thích được. `bgr` float32 0..1 BGR.

    `suc`         0..1. 0 ⇒ không đụng một bit nào.
    `skin_alpha`  mặt nạ DA ở khổ `bgr` (`faceparse`/`masks.MaskCache.skin()`). Không có thì
                  hàm tự gọi `faceparse.skin_alpha`; không dò được mặt ⇒ trả nguyên ảnh vào
                  (KHÔNG lùi về «cả khung»: nâng bóng ngoài vùng da là nâng bóng của cái phông).
    `moc(i, n)`   tiến độ + huỷ, cùng hợp đồng `dung_lai_anh_sang`.
    `t`           `EngineTuning` hoặc None — núm `light_*`, xem khối trên `_knob`.
    """
    if bgr.ndim != 3 or bgr.shape[2] != 3:
        raise ValueError(f"relight: cần ảnh 3 kênh HWC, nhận {bgr.shape}")
    suc = float(np.clip(suc, 0.0, 1.0))
    if suc <= 0.0:
        return bgr
    _kiem_tran(bgr)

    skin_alpha = _mat_na_da(bgr, skin_alpha)
    if skin_alpha is None:
        return bgr

    src = np.clip(np.asarray(bgr, dtype=np.float32), 0.0, 1.0)
    k = _khop_den(src, skin_alpha, sub_alpha, t=t, moc=moc)
    if k is None:
        return bgr

    thieu = np.clip(k.du_doan - k.truong, 0.0, None).astype(np.float32)
    he_so = 1.0 + suc * thieu / np.maximum(k.truong, SAN_SANG)
    np.clip(he_so, 1.0, _knob(t, "light_nang_toi_da", NANG_TOI_DA), out=he_so)
    # Làm mềm LẦN HAI, bán kính nửa: `thieu` thừa hưởng biên của mặt nạ da, và một hệ số nhảy
    # bậc ở mép mặt là một đường viền sáng chạy quanh cằm.
    he_so = cv2.GaussianBlur(he_so, (0, 0), max(1.0, k.sig * 0.5),
                             borderType=cv2.BORDER_REPLICATE)
    he_so = 1.0 + (he_so - 1.0) * k.sk

    he_so = _len_kho(he_so, src.shape)
    ra = _pha(src, he_so - 1.0)
    if moc is not None:
        moc(2, 2)
    return ra


# ═════════════════════════════════════════════════════════════════════════════════════════════
# NÚM 3 — LÀM DỊU ĐÈN CÓ SẴN (05/09) — nửa còn lại của «dời đèn», xem khối «VIỆC THỨ BA» đầu file
# ═════════════════════════════════════════════════════════════════════════════════════════════


def _nhan_mem(src: np.ndarray, he_so: np.ndarray) -> np.ndarray:
    """
    Nhân một hệ số HAI CHIỀU vào cả ba kênh: phần < 1 nhân thẳng, phần > 1 đi qua `_pha`.

    Làm tối thì không có gì để cắt nên nhân thẳng là đúng; làm sáng thì phải kẹp mềm cùng công
    thức với hai núm kia — không viết một phép kẹp thứ hai, vì hai phép kẹp là hai vùng «trắng».
    """
    giam = np.minimum(he_so, 1.0).astype(np.float32)
    ra = np.clip(src * giam[:, :, None], 0.0, 1.0, dtype=np.float32)
    return _pha(ra, np.maximum(he_so - 1.0, 0.0).astype(np.float32))


def lam_diu_den_co_san(bgr: np.ndarray, *, suc: float,
                       skin_alpha: np.ndarray | None = None,
                       sub_alpha: np.ndarray | None = None,
                       moc: Callable[[int, int], None] | None = None,
                       t=None) -> np.ndarray:
    """
    San phẳng phần sáng-tối CÓ HƯỚNG của ngọn đèn đã có trong ảnh. `bgr` float32 0..1 BGR.

    `suc`         0..1. 0 ⇒ trả CHÍNH mảng vào. 1 ⇒ phần có hướng về hẳn mức trung bình của nó
                  trên da (trong trần `light_nang_toi_da` cả hai chiều).
    `skin_alpha`  mặt nạ da — nơi KHỚP mô hình đèn (da là bề mặt gần Lambert nhất và gần đồng
                  màu nhất trên người). Không có thì tự hỏi `faceparse`; không dò được ⇒ trả nguyên.
    `sub_alpha`   mặt nạ chủ thể — nơi ÁP hệ số: cùng một ngọn đèn rọi cả mặt lẫn cổ, tóc, vai,
                  nên dịu đèn chỉ trên mặt là mặt phẳng ra giữa một cái cổ vẫn đổ khối về phía cũ.
                  Không có thì áp trên da, suy giảm chứ không tắt.

    Công thức và ba lời hứa: khối «VIỆC THỨ BA» đầu file. Vì sao hệ số tính trên BẢN KHỚP chứ
    không trên ảnh đo được: chia ảnh cho chính nó là san mọi thứ kể cả bóng đổ, đốm thâm và
    kết cấu — tức phá đúng cái mà `khu_bong_do` và `dodgeburn.even` đã tốn công giữ. Bản khớp
    chỉ chứa thứ HÌNH HỌC giải thích được, nên san nó là san đúng ngọn đèn, không hơn.
    """
    if bgr.ndim != 3 or bgr.shape[2] != 3:
        raise ValueError(f"relight: cần ảnh 3 kênh HWC, nhận {bgr.shape}")
    suc = float(np.clip(suc, 0.0, 1.0))
    if suc <= 0.0:
        return bgr
    _kiem_tran(bgr)

    skin_alpha = _mat_na_da(bgr, skin_alpha)
    if skin_alpha is None:
        return bgr

    src = np.clip(np.asarray(bgr, dtype=np.float32), 0.0, 1.0)
    k = _khop_den(src, skin_alpha, sub_alpha, t=t, moc=moc)
    if k is None:
        return bgr

    # Phần CÓ HƯỚNG của bản khớp và mức trung bình của nó trên da. `c₀ + trung_bình` là độ sáng
    # mà «cùng ngọn đèn ấy, trải đều» sẽ cho — giữ phơi sáng chung của khuôn mặt, chỉ bỏ hướng.
    huong = k.he[1] * k.nx + k.he[2] * k.ny + k.he[3] * k.nz
    tb = float((huong * k.sk).sum() / max(float(k.sk.sum()), 1e-6))
    muc = float(k.he[0]) + tb
    tran = max(1.0 + 1e-3, _knob(t, "light_nang_toi_da", NANG_TOI_DA))
    ti_le = muc / np.maximum(k.du_doan, SAN_SANG)
    np.clip(ti_le, 1.0 / tran, tran, out=ti_le)

    he_so = (1.0 + suc * (ti_le - 1.0)).astype(np.float32)
    # Vùng áp: chủ thể nếu có (cùng ngọn đèn rọi cả người), không thì da. Làm mềm bán kính nửa
    # cùng lý do `khu_bong_do`: mặt nạ có biên, hệ số không được nhảy bậc ở mép.
    vung = k.sk
    if sub_alpha is not None and np.asarray(sub_alpha).size:
        vung = np.clip(_thu(np.asarray(sub_alpha, dtype=np.float32), k.hw), 0.0, 1.0)
    he_so = cv2.GaussianBlur(he_so, (0, 0), max(1.0, k.sig * 0.5),
                             borderType=cv2.BORDER_REPLICATE)
    he_so = 1.0 + (he_so - 1.0) * vung

    ra = _nhan_mem(src, _len_kho(he_so.astype(np.float32), src.shape))
    if moc is not None:
        moc(2, 2)
    return ra


def uoc_luong_den(bgr: np.ndarray, *, skin_alpha: np.ndarray | None = None,
                  sub_alpha: np.ndarray | None = None, t=None) -> dict | None:
    """
    Ngọn đèn ĐANG CÓ trong ảnh, đọc từ bốn hệ số Lambert — theo đúng quy ước của `huong_den`.

        ngang_do  âm = đèn bên TRÁI khung · cao_do  dương = đèn CAO hơn tầm mắt
        co_huong  |c⃗| / (|c₀| + |c⃗|), 0..1 — bao nhiêu phần độ sáng trên da là DO HƯỚNG đèn;
                  0 = ánh sáng hoàn toàn đều, 1 = không có nền, chỉ có đèn chính.

    None khi không dò được da hoặc không đủ da để khớp. Số này là thứ `test_relight` bài 9 đo
    trước/sau `lam_diu_den_co_san`, và là thứ một màn hình sau này có thể hiện cho người dùng
    («đèn của buổi chụp ở bên trái, cao 25°») — tính ở lưới 518, rẻ như một lượt suy diễn.
    """
    if bgr.ndim != 3 or bgr.shape[2] != 3:
        raise ValueError(f"relight: cần ảnh 3 kênh HWC, nhận {bgr.shape}")
    skin_alpha = _mat_na_da(bgr, skin_alpha)
    if skin_alpha is None:
        return None
    src = np.clip(np.asarray(bgr, dtype=np.float32), 0.0, 1.0)
    k = _khop_den(src, skin_alpha, sub_alpha, t=t)
    if k is None:
        return None
    c0, cx, cy, cz = (float(v) for v in k.he)
    manh = float(np.sqrt(cx * cx + cy * cy + cz * cz))
    if manh <= 1e-6:
        return {"ngang_do": 0.0, "cao_do": 0.0, "co_huong": 0.0}
    lx, ly, lz = cx / manh, cy / manh, cz / manh
    # Nghịch đảo của `huong_den`: Lx = sin(ngang)·cos(cao), Ly = −sin(cao), Lz = cos(ngang)·cos(cao).
    return {
        "ngang_do": float(np.degrees(np.arctan2(lx, lz))),
        "cao_do": float(np.degrees(np.arcsin(np.clip(-ly, -1.0, 1.0)))),
        "co_huong": manh / (abs(c0) + manh),
    }


def _thu(a: np.ndarray, hw: tuple) -> np.ndarray:
    """Thu một trường về lưới làm việc. `INTER_AREA` — trung bình vùng, không lấy mẫu điểm."""
    if a.shape[:2] == tuple(hw):
        return a
    return cv2.resize(a, (int(hw[1]), int(hw[0])), interpolation=cv2.INTER_AREA)


def _so(n: int) -> str:
    """Số có dấu phân nhóm bằng KHOẢNG TRẮNG — dấu phẩy là dấu thập phân trong tiếng Việt."""
    return f"{int(n):,}".replace(",", " ")


def _kiem_tran(bgr: np.ndarray) -> None:
    px = int(bgr.shape[0]) * int(bgr.shape[1])
    tran = tran_pixel()
    if px > tran:
        raise QuaTran(
            f"Ánh sáng 3D trên tấm {bgr.shape[1]}×{bgr.shape[0]} ({_so(px)} điểm ảnh) vượt "
            f"trần {_so(tran)} điểm ảnh của máy "
            f"{ramtran.che_do_gb(ramtran.ram_bytes_hieu_luc())} GB. "
            f"Hạ «Khổ ảnh» trong hộp thoại Xuất.")


def trang_thai() -> dict:
    """Bản khai trạng thái để chẩn đoán (dòng lệnh) — mọi trường ĐO lúc hỏi, không nhớ từ lần trước.
    Không route HTTP nào phơi nó: app hỏi kho model chiều sâu qua tầng Rust (`depth.rs`)."""
    co = co_model()
    return {
        "sanSang": co,
        "kho": str(kho()),
        "tenFile": TEN_FILE,
        "thieu": [] if co else [TEN_FILE],
        "byte": BYTE_FILE,
        "ep": ep_dang_dung(),
        "epUuTien": _thu_tu_ep()[0],
        "tranPixel": tran_pixel(),
        "msMoiLuot": MS_MOI_LUOT.get(ep_dang_dung() or _thu_tu_ep()[0],
                                     MS_MOI_LUOT["CPUExecutionProvider"]),
        "napMs": TYPICAL_LOAD_MS,
        "luoi": LUOI_TRUONG,
    }


__all__ = [
    "KHO_CHUNG", "TEN_FILE", "BYTE_FILE", "LUOI_MODEL", "LUOI_TRUONG",
    "NOI_KHOI", "MEM_TOI_DA", "CUONG_TOI_DA", "NANG_TOI_DA", "MS_MOI_LUOT", "TYPICAL_LOAD_MS",
    "LAST_MS", "LOAD_MS",
    "ThieuTrongSo", "QuaTran",
    "kho", "duong_model", "co_model", "ep_dang_dung", "loaded", "du_bao_ms", "reset",
    "tran_pixel", "chieu_sau", "phap_tuyen", "huong_den", "tran_cuong",
    "dung_lai_anh_sang", "khu_bong_do", "lam_diu_den_co_san", "uoc_luong_den", "trang_thai",
]


# Vào sổ nhả-khi-rảnh (HM-AI-13) — dùng lại `reset()` sẵn có, xem `nha_model.py`.
nha_model.khai("relight", reset, loaded)
