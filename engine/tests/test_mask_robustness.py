"""
Bộ đo ĐỘ BỀN của mask da — không phải bộ test "chạy không lỗi".

=================================================================================================
VÌ SAO FILE NÀY TỒN TẠI
=================================================================================================
Mask da hiện tại được dò tay trên BỐN tấm ảnh: cùng một người mẫu, cùng một buổi chụp, cùng một
setup đèn. Người dùng nói đúng: "sau này sẽ còn nhiều case khác nữa chứ ko phải mỗi các ảnh trong
demo này". Một tham số dò trên bốn tấm ảnh của một tông da thì không có gì bảo đảm nó đúng ở tông
da thứ hai — và không có cách nào BIẾT là nó sai, vì không ai đo.

File này biến câu "sẽ hỏng ở case khác" thành CON SỐ. Nó không sửa gì cả. Nó dựng ra các case khó
từ chính bốn tấm ảnh đó rồi đo mask hiện tại, và in ra bảng chỗ nào hỏng, hỏng bao nhiêu.

BẰNG CHỨNG TỔNG HỢP YẾU HƠN BẰNG CHỨNG THẬT — nói rõ ngay từ đầu. Ảnh tổng hợp ở đây chỉ dịch
màu / đổi sáng / bóp hình / dán che từ chính bốn tấm gốc, nên nó KHÔNG thay được một buổi chụp
thật với người mẫu da sẫm. Cái nó làm được: cô lập ĐÚNG MỘT biến mỗi lần (chỉ đổi tông, giữ
nguyên texture và bố cục), nên khi coverage tụt thì biết chắc là do biến nào. Mọi hàng trong bảng
đều có cột `evidence` ghi rõ synthetic hay real.

=================================================================================================
ĐO CÁI GÌ, VÀ VÌ SAO KHÔNG ĐO IoU VỚI MỘT MASK TỰ VẼ
=================================================================================================
Tự vẽ một mask "chuẩn" rồi đo IoU là tự chấm điểm bài của mình: mask chuẩn đó cũng do cùng một
người, cùng một trực giác dựng ra. Bốn nhóm số đo dưới đây mỗi nhóm neo vào một thứ ĐỘC LẬP với
mask đang đo:

  COVERAGE  — phủ được bao nhiêu phần da CHẮC CHẮN LÀ DA. "Chắc chắn" = giao của hai nguồn độc
              lập: (a) hình học từ landmark — bên trong oval đã co vào 0.15 IPD, đã trừ mắt/mày/
              môi, nên dù oval lệch vài phần trăm thì phần lõi vẫn nằm trong mặt; (b) nhãn
              face-skin của selfie_multiclass. Hai nguồn sai theo hai kiểu khác nhau, giao lại
              thì phần còn lại không cãi được.
  LEAKAGE   — tràn ra tóc / nền / áo / môi. Nhãn tóc-nền-áo lấy từ selfie_multiclass, nhãn môi
              lấy từ landmark (segmenter không có lớp môi).
  BOUNDARY  — hai thứ RIÊNG BIỆT mà người dùng nhìn thấy: biên mask NẰM ĐÚNG CHỖ chưa (khoảng
              cách tới biên da thật, tính bằng IPD), và biên đó là DỐC MỀM hay BẬC THANG. Ảnh
              chụp màn hình của người dùng có một đường kẻ rõ — đó là thuộc tính thứ hai, và nó
              phải được đo trực tiếp chứ không suy từ IoU. IoU không phân biệt được biên mềm với
              biên cứng đặt cùng chỗ.
  RES-STAB  — cùng ảnh ở 800 / 1600 / 3200 px phải ra cùng một mask. Đây là bất biến số 2
              (preview phải khớp export) đo ở TẦNG MASK, tức là trước khi nó kịp biến thành
              chênh lệch pixel trong `bench/compare_quality.py`.

CẢNH BÁO VỀ VÒNG LẶP LOGIC: selfie_multiclass vừa được dùng làm THƯỚC ở đây, vừa sắp được dùng
làm NGUỒN cho mask mới. Sau khi mask mới dùng segmenter, cột leakage đo bằng segmenter sẽ tự
động đẹp — nó đang so model với chính nó. Nên:
  * COVERAGE vẫn còn giá trị vì nó GIAO với hình học landmark (nguồn độc lập).
  * BOUNDARY (khoảng cách + độ dốc) đo ở độ phân giải đầy đủ, trong khi segmenter chạy ở 256×256
    rồi phóng to — mask mới bám segmenter thô sẽ lộ ra ở cột `ramp` và `edge_p90`.
  * LEAKAGE đo bằng segmenter thì phải đọc kèm chữ "reference = model", đã ghi trong tiêu đề
    bảng. Khi có ảnh thật của tông da khác, thay nhãn tham chiếu bằng nhãn tay là đủ.

=================================================================================================
CHẠY
=================================================================================================
    .venv/bin/python tests/test_mask_robustness.py            # đầy đủ, in mọi bảng (~35s)
    .venv/bin/python tests/test_mask_robustness.py --quick    # 2 ảnh, ít biến thể (~12s)
    .venv/bin/python tests/test_mask_robustness.py --dump out # kèm ảnh overlay để nhìn bằng mắt
    .venv/bin/python tests/test_mask_robustness.py --gate     # CHỈ bất biến 1 và 4, exit 0/1

Không cần pytest (venv hiện tại chưa có, và file này cố ý không thêm phụ thuộc mới). Ai có pytest
thì `python -m pytest tests/test_mask_robustness.py` chạy được luôn — ba hàm `test_*` ở cuối file.

HAI MỨC KHÁC NHAU, ĐỪNG TRỘN:
  * `--gate` là thứ BẮT BUỘC ĐÚNG NGAY BÂY GIỜ — bất biến 1 (preset rỗng đổi 0 pixel) và bất
    biến 4 (đầu vào rác trả mask LÀNH: không exception, không NaN, không ra ngoài [0,1]). Bản
    hiện tại qua cả hai. Bản mới cũng phải qua.
  * `BAR` là MỨC CẦN ĐẠT của bản mask MỚI. Bản HIỆN TẠI trượt 229/120 ca — đó là kết quả mong
    đợi của file này, không phải lỗi của file này. Chạy đầy đủ luôn trả exit code 1.

=================================================================================================
PHÉP THỬ KHÔNG THỂ TRƯỢT = PHÉP THỬ NÓI DỐI. Bảy chỗ đã sửa trong chính file này
=================================================================================================
Cả bảy đều cho ĐIỂM TỐT ở đúng lúc thứ đang đo hỏng nặng nhất — dạng lỗi nguy hiểm nhất, vì nó
biến "chưa ai kiểm" thành "đã kiểm rồi":

1. THIẾU MODEL → MỐC SO BIÊN LÀ CHÍNH FACE OVAL. `build_reference` đặt `edge_ref = oval`, mà
   `masks.skin` DỰNG mask từ face oval. Đo được khi giả lập thiếu model: edge_p50 = 0.000,
   edge_p90 = 0.000, align = 1.062 — điểm hoàn hảo tuyệt đối, trên đúng cấu hình mà mask yếu
   nhất. Giờ: `Reference.edge_ok = False`, `boundary()` trả `why`, và BẢNG 6 đếm ở cột
   `boundary`.
2. MASK SỤP → BIẾN MẤT KHỎI BẢNG. `boundary()` trả n=0 khi vùng ≥0.5 dưới 256 px hoặc viền nửa
   dưới mặt dưới 32 điểm, còn `report()` thì `continue` mọi hàng n=0. Giả lập mask nhân 0.4 (không
   pixel nào ≥ 0.5): TRƯỚC 0 lỗi, SAU 13 lỗi trên 13 ca.
3. NaN KHÔNG TÍNH LÀ TRƯỢT. `report.check` có `math.isfinite(v)` trong điều kiện trượt, nên mọi
   ô NaN được miễn. Mà NaN sinh ra CHÍNH TỪ việc vùng tham chiếu rỗng. Giả lập da lõi rỗng:
   TRƯỚC 0 lỗi, SAU 26 lỗi ở cột `unmeasured`.
   Cùng dạng: `run_degenerate` biết phát hiện "NaN ở region X" và "ngoài [0,1]" nhưng cả ba nơi
   đọc kết quả (report, --gate, pytest) lọc bằng `startswith("EXC") or == "NaN"` nên bỏ sót cả
   hai. Giả lập một region NaN: bộ lọc CŨ bắt 0 ca, bộ lọc MỚI bắt 3.
   Cùng dạng: `inv["delta"] > 0` bỏ sót delta = NaN (ảnh đổi KÍCH THƯỚC với preset rỗng).
4. NGƯỠNG ĐẶT BẰNG SỐ MÀ CODE ĐANG ĐO ĐƯỢC. `BAR["ramp"] = 0.020` đúng bằng dốc mask hiện tại
   → 0 ca trượt trên 120. Giờ lấy `fs_radius` (0.045), suy từ thuật toán mà mask này chặn:
   43 ca trượt. Xem `BAR_RAMP_WHY`.
5. `--gate` BÁO "OK" SAU KHI THỬ KHÔNG CA NÀO. `run_degenerate` trả `[]` khi ảnh nguồn không dò
   ra mặt, và cả ba nơi đọc nó (`--gate`, pytest, BẢNG 4) đọc rỗng thành "không có ca nào
   hỏng". Dựng đúng ca đó — một thư mục chỉ chứa tấm cắt từ vạt áo + phông — thì gate in
   "bất biến 4: … 0/0 qua  OK" và **exit 0**. Đây là phép thử mà file này tự khai là BẮT BUỘC
   ĐÚNG NGAY BÂY GIỜ, tức là thứ cuối cùng người khác chạy trước khi tin vào mask. Giờ
   `run_degenerate` trả về một HÀNG CỜ ĐỎ thay vì rỗng, nên cả ba nơi cùng hỏng đúng hướng.
6. CHẠY ĐẦY ĐỦ CŨNG VẬY: không tấm nào dò ra mặt → mọi vòng lặp `continue`, `fails` rỗng, exit
   0. Đo được trên cùng thư mục đó: "BẢNG 6 — 0 lần trượt ngưỡng trên 0 ca", exit 0 — trong khi
   con số đúng của bản hiện tại là 74 (quick) / 229 (đầy đủ). Giờ mỗi tấm không dùng được là
   một lần trượt ở cột `no_source`, và bất biến số 1 không còn bị gắn vào "tấm đầu có mặt".
7. `REF_QUANT_PX = 1600/256` LÀ HẰNG SỐ TRONG KHI `--work` LÀ CỜ. Chạy `--work 3200` thì sàn
   nhiễu của thước phải là 12.5px, bảng vẫn chấm theo 6.25 — và `edge_*` bị báo TRƯỢT ở đúng
   dải mà nhãn tham chiếu không đọc nổi. Giờ là hàm `ref_quant_px(work)`.

Và `Case.note` — chất lượng bằng chứng của từng ca, gồm cả dòng tự khai "KHÔNG dò được nguồn
thật → màu phẳng + hạt" — được ghi cẩn thận rồi KHÔNG BẢNG NÀO IN RA. Giờ nó là BẢNG 0, in
TRƯỚC mọi con số, và ca bằng chứng yếu bị đếm vào cột `evidence`.
"""

from __future__ import annotations

import argparse
import math
import sys
import time
import traceback
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

import cv2
import numpy as np

ENGINE = Path(__file__).resolve().parent.parent
if str(ENGINE) not in sys.path:
    sys.path.insert(0, str(ENGINE))

from retouch import landmarks, masks            # noqa: E402
from retouch.core import imread, to_float       # noqa: E402

PHOTOS = ENGINE.parent / "Demo" / "Ảnh Raw demo"
SEG_MODEL = ENGINE / "models" / "selfie_multiclass_256x256.tflite"

#: Độ phân giải làm việc mặc định. 1600 = đúng `pipeline.PREVIEW_MAX`, tức là mọi số trong bảng
#: là số người dùng NHÌN THẤY khi kéo slider, không phải số ở khổ xuất.
WORK = 1600

# Nhãn của selfie_multiclass_256x256 (theo model card).
BG, HAIR, BODY_SKIN, FACE_SKIN, CLOTHES, OTHERS = 0, 1, 2, 3, 4, 5


# =================================================================================================
# NGƯỠNG — "cái bar" mà bản cài đặt mới phải vượt
# =================================================================================================
# LUẬT ĐẶT NGƯỠNG: ngưỡng phải suy từ THỨ NGƯỜI XEM PHẢI KHÔNG THẤY, hoặc từ THAM SỐ CỦA CHÍNH
# THUẬT TOÁN BỊ MASK CHẶN. Ngưỡng đặt bằng số mà bản hiện tại đang đo được thì không bao giờ
# trượt, và một phép thử không thể trượt còn tệ hơn không có phép thử: nó biến "chưa ai kiểm"
# thành "đã kiểm rồi". Mỗi dòng dưới đây ghi rõ ngưỡng đến TỪ ĐÂU.
#
#   cov 0.90     [từ hậu quả] Mask là HỆ SỐ NHÂN cường độ, không phải công tắc. Da nằm ngoài
#                mask nhận đúng 0 hiệu ứng trong khi da bên cạnh nhận đủ — mắt đọc ra là một
#                mảng nhám cạnh một mảng mịn. 0.90 nghĩa là trung bình vùng da lõi được xử lý ở
#                ≥90% cường độ đã chọn; dưới mức đó thì slider "50" thật ra đang chạy ở 35 và
#                người dùng bù bằng cách kéo mạnh hơn, rồi vùng phủ đủ bị quá tay.
#   leak_* 0.02..0.05
#                [từ hậu quả] Tràn 0.05 lên tóc = làm mịn tóc ở 5% — chưa thấy. 0.15 thì sợi
#                tóc bắt đầu nhoè thành vệt. Lấy mốc chặt hơn một bậc so với ngưỡng nhìn thấy.
#   edge 0.02 IPD
#                [từ hậu quả] IPD ≈ 180px ở proxy 1600 và ≈ 620px ở khổ xuất 5464. 0.02 IPD =
#                3.6px trên preview, 12px khi xuất. Biên lệch hơn thế là thấy được khi zoom 100%.
#   ramp = fs_radius (0.045 IPD hôm nay)
#                [từ THUẬT TOÁN mà mask này chặn — xem BAR_RAMP_WHY ngay dưới]
#   align 0.70   [CHỌN TAY, và phải nói ra] Không có ngưỡng nào trong sách cho tỉ số này. Ý
#                nghĩa: biên mask phải nằm trên chỗ ảnh VỐN đã có cạnh, để chuyển tiếp cường độ
#                bị cạnh đó che (visual masking). 0.70 = "cạnh dưới biên mask mang ít nhất 70%
#                độ lớn gradient của biên da thật". ĐIỂM MÙ ĐÃ BIẾT: mẫu số là gradient tại biên
#                da thật, nên phông nền cùng tông với da (nền xám trên da sáng, nền đen trên tóc
#                đen) làm mẫu số nhỏ đi và tỉ số PHỒNG LÊN — phép thử dễ đi đúng lúc ảnh khó đi.
#                Ngày có ảnh thật nền tối/nền cùng tông, phải đo lại dải này trước khi tin.
#   res IoU 0.97 [từ hậu quả] Bất biến số 2. Mask lệch nhau 3% diện tích giữa preview và export
#                nghĩa là người dùng duyệt một tấm và nhận một tấm khác.

#: `fs_radius` của engine — bán kính tách tần số mà mask da đang đóng/mở. Đọc SỐNG từ tuning
#: thay vì chép: ai chỉnh bán kính làm mịn thì ngưỡng biên đi theo, không lệch pha.
try:
    from retouch.tuning import DEFAULT as _TUNING     # noqa: E402
    _FS_RADIUS = float(_TUNING.fs_radius)
except Exception:                                     # noqa: BLE001
    _FS_RADIUS = 0.045

BAR_RAMP_WHY = f"""
NGƯỠNG `ramp` = fs_radius = {_FS_RADIUS} IPD. Bản cũ để 0.020 và KHÔNG BAO GIỜ TRƯỢT: 0.020 đúng
bằng dốc mà mask hiện tại đang cho (đo được 0.024-0.070 IPD trên 26 ca — mọi ca đều trên ngưỡng).
Một ngưỡng đặt bằng thứ code đang làm chỉ ghi lại hiện trạng, nó không đòi hỏi gì cả.

Hai đường suy độc lập, cùng ra một khoảng:

1. TỪ THUẬT TOÁN BỊ CHẶN. Trong vùng mask, `freqsep` thay lớp low bằng bản làm mờ bán kính
   fs_radius = {_FS_RADIUS} IPD; ngoài mask, không đổi. Nếu dốc mask HẸP HƠN bán kính đó thì
   năng lượng texture đổi nhanh hơn chính phép làm mờ đang tạo ra nó — tức là tồn tại một dải
   tần có ở bên này và biến mất ở bên kia trong vài pixel, và mắt đọc chuyện đó thành một ĐƯỜNG.
   Dốc rộng bằng hoặc hơn bán kính thì không có thang không gian nào mà cạnh chưa bị chính phép
   mờ làm mềm.
2. TỪ FILE GIAO CHO KHÁCH. Đo trên proxy 1_before với preset "female": max|Δ| = 32.3/255. Muốn
   bước nhảy ≤ 1 mức 8-bit mỗi pixel (dưới mức đó thì cái vệt KHÔNG TỒN TẠI trong file JPEG
   xuất ra) thì dốc phải trải ≥ 32 px Ở KHỔ XUẤT. App chạy IPD 620-1130 px khi xuất 5464px,
   nên 32 px = 0.028-0.052 IPD.

Hai đường cho 0.045 và 0.028-0.052. Lấy fs_radius vì nó tự đi theo engine. Preset mạnh hơn
(max|Δ| lớn hơn 32/255) thì đường số 2 đòi rộng hơn — lúc đó phải nâng ngưỡng, không phải nới.
"""

BAR = {
    "cov": 0.90,             # trọng số trung bình trên vùng da lõi
    "cov50": 0.95,           # tỉ lệ da lõi có trọng số ≥ 0.5
    "leak_hair": 0.05,
    "leak_bg": 0.02,
    "leak_cloth": 0.02,
    "leak_lip": 0.05,
    "leak_occl": 0.10,       # vật che (tay / son) không được nhận retouch
    "edge_p50": 0.02,        # IPD
    "edge_p90": 0.05,        # IPD
    "ramp": _FS_RADIUS,      # IPD — SÀN, càng lớn càng mềm. Xem BAR_RAMP_WHY.
    "align": 0.70,           # SÀN — biên mask phải nằm trên cạnh thật của ảnh
    "res_iou": 0.97,
    "res_delta": 0.02,
    #: Chênh lệch TƯƠNG ĐỐI của ipd/cạnh-dài giữa các khổ. 0.02 IPD (ngưỡng biên) ÷ 0.25 IPD
    #: (khoảng nới lớn nhất trong masks.skin) = 8%. Đo được 0.96%.
    "res_ipd": 0.08,
    # ── Ba "số đo" không có giá trị số: chúng đếm những ca KHÔNG ĐO ĐƯỢC. Trước đây các ca này
    # đóng góp ĐÚNG 0 lỗi, tức là mask sụp đổ trong vùng đang thử thì được điểm tuyệt đối.
    "unmeasured": 1.0,       # số đo ra NaN / không có → coi như trượt, xem `report.check`
    "boundary": 1.0,         # boundary() không đo nổi (mask rỗng, không còn viền, thiếu mốc)
    "evidence": 1.0,         # ca tổng hợp không dựng được từ nguồn thật → số đo không đọc được
}

#: Lưới nội bộ của selfie_multiclass. Model chạy ở 256×256 rồi phóng lên khổ làm việc.
REF_MODEL_PX = 256


def ref_quant_px(work: int) -> float:
    """
    Sai số của chính THƯỚC ĐO, tính bằng pixel ảnh.

    Một pixel của model = work/256 pixel ảnh. Mọi số `edge_*` nhỏ hơn ngần ấy là nhiễu của
    thước, không phải chất lượng của mask. Ở 1600px / IPD 330 thì đó là ~0.019 IPD — gần đúng
    bằng ngưỡng `edge_p50`, nên ngưỡng đó chỉ dùng để BÁO ĐỘNG, còn kết luận thì đọc ở
    `edge_p90` và `align` (cả hai đều lớn hơn nhiễu thước cả bậc).

    HÀM CHỨ KHÔNG PHẢI HẰNG SỐ, và đó là một lỗi đã sửa chứ không phải sở thích. Bản trước ghi
    `REF_QUANT_PX = 1600 / 256.0` ở mức module trong khi `--work` là một CỜ DÒNG LỆNH: chạy
    `--work 3200` thì nhãn tham chiếu sinh ra ở 3200px, một pixel model đáng 12.5px ảnh, mà sàn
    nhiễu vẫn báo 6.25. Sàn thấp đi một nửa nghĩa là `edge_p50`/`edge_p90` bị chấm TRƯỢT ở đúng
    dải mà thước không đọc nổi — bảng báo "biên lệch" trong khi con số đó là lượng tử hoá của
    chính nhãn tham chiếu. Đúng kiểu hằng số hiệu chỉnh theo MỘT cấu hình mà chủ dự án đã cấm.
    """
    return float(work) / REF_MODEL_PX


# =================================================================================================
# Tiện ích in bảng
# =================================================================================================


def _cell(v: Any) -> str:
    if v is None:
        return "-"
    if isinstance(v, float):
        if not math.isfinite(v):
            return "nan"
        return f"{v:.3f}" if abs(v) < 1000 else f"{v:.0f}"
    return str(v)


def table(title: str, headers: Sequence[str], rows: Sequence[Sequence[Any]],
          note: str = "") -> None:
    print()
    print("=" * 100)
    print(title)
    if note:
        for line in note.strip().splitlines():
            print("  " + line.strip())
    print("=" * 100)
    body = [[_cell(c) for c in r] for r in rows]
    w = [max(len(str(headers[i])), *(len(r[i]) for r in body)) if body else len(str(headers[i]))
         for i in range(len(headers))]
    print("  ".join(str(h).ljust(w[i]) for i, h in enumerate(headers)))
    print("  ".join("-" * w[i] for i in range(len(headers))))
    for r in body:
        print("  ".join(r[i].ljust(w[i]) for i in range(len(headers))))


def flag(value: Optional[float], bar: float, higher_is_better: bool = True) -> str:
    """Đánh dấu FAIL để mắt bắt được ngay trong bảng dài."""
    if value is None or not math.isfinite(value):
        return "??"
    ok = value >= bar if higher_is_better else value <= bar
    return "  " if ok else "!!"


# =================================================================================================
# Nhãn tham chiếu — NGUỒN SỰ THẬT ĐỘC LẬP VỚI MASK ĐANG ĐO
# =================================================================================================

_segmenter = None


def segmenter():
    """
    selfie_multiclass, nạp một lần. Trả None nếu thiếu model — harness vẫn chạy được, chỉ mất
    các cột leakage; coverage tụt về nhánh chỉ-hình-học (yếu hơn, có ghi trong bảng).
    """
    global _segmenter
    if _segmenter is None:
        if not SEG_MODEL.exists():
            return None
        try:
            from mediapipe.tasks import python as mpp
            from mediapipe.tasks.python import vision
            _segmenter = vision.ImageSegmenter.create_from_options(
                vision.ImageSegmenterOptions(
                    base_options=mpp.BaseOptions(model_asset_path=str(SEG_MODEL)),
                    running_mode=vision.RunningMode.IMAGE,
                    output_category_mask=True, output_confidence_masks=False))
        except Exception:
            traceback.print_exc()
            return False
    return _segmenter


def seg_labels(bgr: np.ndarray) -> Optional[np.ndarray]:
    """Bản đồ nhãn uint8 cùng kích thước ảnh. None nếu không dùng được segmenter."""
    s = segmenter()
    if not s:
        return None
    import mediapipe as mp
    u8 = np.clip(bgr * 255.0, 0, 255).astype(np.uint8) if bgr.dtype != np.uint8 else bgr
    res = s.segment(mp.Image(image_format=mp.ImageFormat.SRGB,
                             data=cv2.cvtColor(u8, cv2.COLOR_BGR2RGB)))
    return np.asarray(res.category_mask.numpy_view()).reshape(u8.shape[:2]).astype(np.uint8)


def poly_mask(shape: Tuple[int, int], pts: np.ndarray) -> np.ndarray:
    m = np.zeros(shape, np.uint8)
    cv2.fillPoly(m, [np.round(pts).astype(np.int32)], 255)
    return m > 0


def _erode(b: np.ndarray, r: int) -> np.ndarray:
    if r < 1:
        return b
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r * 2 + 1, r * 2 + 1))
    return cv2.erode(b.astype(np.uint8), k) > 0


def _dilate(b: np.ndarray, r: int) -> np.ndarray:
    if r < 1:
        return b
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r * 2 + 1, r * 2 + 1))
    return cv2.dilate(b.astype(np.uint8), k) > 0


def _outer(b: np.ndarray) -> np.ndarray:
    """
    Bịt lỗ, giữ đúng thành phần liên thông LỚN NHẤT — tức là chỉ còn ĐƯỜNG VIỀN NGOÀI.

    KHÔNG PHẢI TỐI ƯU, LÀ SỬA LỖI ĐO. `mask - erode(mask)` cho ra CẢ biên trong: mask da khoét
    mắt, lông mày, môi, nên nó có 5 cái lỗ, và biên của những lỗ đó nằm giữa khuôn mặt, cách biên
    da thật cả trăm pixel. Bản đo đầu tiên của tôi gộp chúng vào và đọc ra "biên lệch 0.10-0.20
    IPD" ở CẢ ảnh gốc — con số đó là biên của cái lỗ môi, không phải chất lượng đường hàm.
    """
    u = b.astype(np.uint8)
    cnts, _ = cv2.findContours(u, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not cnts:
        return np.zeros_like(b, bool)
    big = max(cnts, key=cv2.contourArea)
    out = np.zeros_like(u)
    cv2.drawContours(out, [big], -1, 1, -1)
    return out > 0


def _rim(b: np.ndarray) -> np.ndarray:
    u = b.astype(np.uint8)
    return (u - cv2.erode(u, np.ones((3, 3), np.uint8))) > 0


@dataclass
class Reference:
    """
    Nhãn tham chiếu của MỘT tấm ảnh gốc. Tính một lần rồi WARP theo từng biến thể — không tính
    lại trên ảnh đã biến đổi.

    Vì sao phải vậy: nếu chạy segmenter trên ảnh đã dịch tông sang da sẫm, segmenter cũng có thể
    hỏng theo, vùng "da chắc chắn" co lại, và coverage sẽ trông vẫn đẹp trong khi mask thật đã
    mất nửa khuôn mặt. Thước phải đứng yên thì mới đo được thứ đang chuyển động.
    """
    shape: Tuple[int, int]
    ipd: float
    core: np.ndarray          # da CHẮC CHẮN là da
    hair: np.ndarray
    bg: np.ndarray
    cloth: np.ndarray
    lips: np.ndarray
    skin_soft: np.ndarray     # da (mặt + người) dạng float, dùng để TỔNG HỢP biến thể tông da
    skin_hard: np.ndarray     # biên da thật — mốc so cho khoảng cách biên. RỖNG nếu không có mốc
                              # độc lập; xem `edge_ok`.
    face_box: Tuple[int, int, int, int]
    seg_ok: bool
    ita: float                # tông da đo được, độ ITA
    edge_ok: bool = True      # có mốc so BIÊN độc lập với mask đang đo hay không


def build_reference(bgr: np.ndarray, face: landmarks.Face) -> Reference:
    h, w = bgr.shape[:2]
    ipd = face.ipd
    oval = poly_mask((h, w), face.oval)
    feat = np.zeros((h, w), bool)
    for key in ("eye_l", "eye_r", "brow_l", "brow_r", "lips"):
        feat |= poly_mask((h, w), face.regions[key])
    feat = _dilate(feat, int(round(ipd * 0.05)))

    # Co oval vào 0.15 IPD: đó là biên độ sai của FACE_OVAL mà chính docstring của `masks.region`
    # đã đo (một bên hàm chỉ phủ 36%). Co vào ngần ấy thì phần còn lại nằm trong mặt kể cả khi
    # oval lệch.
    core_geo = _erode(oval, int(round(ipd * 0.15))) & (~feat)

    lbl = seg_labels(bgr)
    seg_ok = lbl is not None
    if seg_ok:
        # MỐC SO CHO BIÊN LÀ face-skin RIÊNG, KHÔNG PHẢI face-skin ∪ body-skin. Ở nửa dưới khuôn
        # mặt, "biên da" của hợp hai lớp chính là đường viền CỔ VÀ VAI — mask dừng ở quai hàm là
        # ĐÚNG, mà so với viền vai thì nó lệch nửa IPD. Đo như vậy là chấm điểm mask cho một câu
        # hỏi khác với câu đang hỏi.
        edge_ref = lbl == FACE_SKIN
        core = core_geo & _erode(edge_ref, int(round(ipd * 0.03)))
        if core.sum() < 512:                    # segmenter trượt → về nhánh hình học
            core = core_geo
        hair = lbl == HAIR
        bg = lbl == BG
        cloth = lbl == CLOTHES
        skin_any = edge_ref | (lbl == BODY_SKIN)
    else:
        # KHÔNG ĐƯỢC LẤY FACE_OVAL LÀM MỐC SO BIÊN. Bản trước viết `edge_ref = skin_any = oval`,
        # và đó là một vòng lặp logic hoàn hảo: `masks.skin` DỰNG mask từ chính face oval, nên
        # đo "biên mask cách biên tham chiếu bao xa" thành ra đo oval với oval. Kết quả: thiếu
        # model thì edge_p50/edge_p90 tụt gần 0, `align` = 1, cả mục BIÊN im lặng đạt điểm tuyệt
        # đối — đúng cột mà cả file này sinh ra để đo, và đúng lúc harness yếu nhất.
        #
        # Không có mốc độc lập thì câu trả lời trung thực là "KHÔNG ĐO ĐƯỢC", và `report()` đếm
        # nó vào cột `boundary` như một lần trượt, không phải một lần đạt.
        core = core_geo
        hair = bg = cloth = np.zeros((h, w), bool)
        edge_ref = np.zeros((h, w), bool)
        skin_any = oval          # chỉ để TỔNG HỢP biến thể tông da, không dùng để chấm điểm

    x0, y0, x1, y1 = face.bbox(0.5)
    box = (max(0, x0), max(0, y0), min(w, x1), min(h, y1))
    near = np.zeros((h, w), bool)
    near[box[1]:box[3], box[0]:box[2]] = True

    # Leakage chỉ đo QUANH khuôn mặt. Tóc ở gáy hay nền ở góc ảnh không bao giờ dính mask (mask
    # đã cắt theo oval), lấy trung bình trên đó chỉ pha loãng con số về 0 và giấu mất chỗ hỏng.
    r_amb = int(round(ipd * 0.02))              # bỏ dải mập mờ sát biên của chính nhãn tham chiếu
    ref = Reference(
        shape=(h, w), ipd=ipd,
        core=core,
        hair=_erode(hair, r_amb) & near,
        bg=_erode(bg, r_amb) & near,
        cloth=_erode(cloth, r_amb) & near,
        lips=_erode(poly_mask((h, w), face.regions["lips"]), r_amb),
        skin_soft=cv2.GaussianBlur(skin_any.astype(np.float32), (5, 5), 0),
        skin_hard=_outer(edge_ref) if seg_ok else np.zeros((h, w), bool),
        face_box=box, seg_ok=seg_ok, ita=0.0, edge_ok=seg_ok)

    ref.ita = measure_ita(bgr, core)
    return ref


def measure_ita(bgr: np.ndarray, core: np.ndarray) -> float:
    """
    ITA° (Individual Typology Angle) — thước tông da dùng trong da liễu, ITA = atan((L*-50)/b*).

    Dùng nó thay vì "sáng/tối" vì nó có THANG CHUẨN đọc được: >55 rất sáng, 41-55 sáng, 28-41
    trung bình, 10-28 ngăm, -30..10 nâu, <-30 sẫm. Nhờ vậy câu trả lời cho "hỏng ở tông nào" là
    một con số so được với dân số thật, không phải "khi tôi kéo thanh trượt xuống 0.5".
    """
    if not core.any():
        return float("nan")
    lab = cv2.cvtColor(np.clip(bgr, 0, 1).astype(np.float32), cv2.COLOR_BGR2Lab)
    L = float(np.median(lab[..., 0][core]))
    b = float(np.median(lab[..., 2][core]))
    return math.degrees(math.atan2(L - 50.0, max(b, 1e-3)))


# =================================================================================================
# SỐ ĐO
# =================================================================================================


def coverage(mask: np.ndarray, core: np.ndarray) -> Tuple[float, float]:
    """
    Trung bình trọng số trên da lõi, và tỉ lệ đạt ≥0.5.

    Đo TRUNG BÌNH TRỌNG SỐ chứ không chỉ đếm nhị phân, vì kiểu hỏng đặc trưng của mask này không
    phải "mất hẳn vùng da" mà là "cả mặt tụt xuống 0.25" — `masks.skin` có sàn cứng
    `np.maximum(skin_tone, 0.25)`. Nhị phân sẽ báo 0% và nghe như mất trắng; trung bình báo 0.25
    và nói đúng chuyện đang xảy ra: toàn bộ hiệu ứng chạy ở một phần tư cường độ người dùng chọn.
    """
    if not core.any():
        return float("nan"), float("nan")
    v = mask[core]
    return float(v.mean()), float((v >= 0.5).mean())


def leak(mask: np.ndarray, region: np.ndarray) -> float:
    if region is None or not region.any():
        return float("nan")
    return float(mask[region].mean())


def boundary(mask: np.ndarray, bgr: np.ndarray, ref: Reference,
             face: Optional[landmarks.Face] = None,
             lower_only: bool = True) -> Dict[str, Any]:
    """
    BA tính chất RIÊNG BIỆT của biên mask. Ba, không phải một — và IoU không thấy cái nào cả.

    1. ĐẶT ĐÚNG CHỖ CHƯA (`edge_p50`, `edge_p90`, `spill`)
       Khoảng cách từ viền ngoài của mask tới viền da mặt tham chiếu, đơn vị IPD. `spill` tách
       hai kiểu lệch: ra ngoài (ăn vào tóc/nền) khác hẳn vào trong (bỏ sót da), một con số
       khoảng cách gộp chúng lại thì mất thông tin cần để sửa.

    2. MỀM HAY BẬC THANG (`ramp`, `hard`)
       Dốc tuyến tính rộng W px thì |∇m| = 1/W ngay tại chỗ cắt 0.5. Nghịch đảo gradient ở đó
       CHÍNH LÀ bề rộng dốc — đo trực tiếp, không giả định hình dạng. Đây là con số tương ứng
       với đường kẻ trong ảnh chụp màn hình người dùng gửi.

    3. CÓ BÁM VÀO CẠNH THẬT CỦA ẢNH KHÔNG (`align`)  ← thứ giải thích VÌ SAO thấy đường kẻ
       Tỉ số: độ lớn gradient ẢNH tại viền mask, chia cho độ lớn gradient ảnh tại viền da thật.
       ≈1 nghĩa là mask kết thúc ngay chỗ ảnh cũng đổi (chân tóc, quai hàm cắt nền) — mắt không
       tách được biên mask khỏi biên có sẵn. ≪1 nghĩa là mask kết thúc giữa một mảng má PHẲNG,
       nơi không có gì che, nên chuyển tiếp cường độ là thứ DUY NHẤT ở đó và mắt đọc ra ngay.
       Một mask hình học không thể đạt ≈1 dù dò tay bao lâu; guided filter theo luma thì có.

    ===================================================================================
    KHÔNG ĐO ĐƯỢC ≠ ĐO XONG KHÔNG SAO
    ===================================================================================
    Bản trước `return out` với n=0 và toàn NaN ở BA nhánh dưới đây, còn `report()` thì bỏ qua
    mọi hàng n=0. Cộng lại: mask SỤP ĐỔ ngay trong vùng đang thử → không hàng nào in ra, không
    lần trượt nào ghi nhận, tổng kết đẹp hơn ca mà mask chỉ hơi lệch. Ba nhánh đó là:

      · `filled < 256 px`  — vùng mask ≥0.5 gần như biến mất. Trong app: kéo slider mà KHÔNG
        CÓ GÌ XẢY RA trên mặt (hoặc cả ảnh bị xử lý ở mức nền), im lặng.
      · `ref.skin_hard` rỗng — không có mốc so độc lập (thiếu segmenter). Không phải lỗi của
        mask, nhưng cũng KHÔNG PHẢI một điểm tốt: cả mục biên chưa được kiểm.
      · `rim < 32 điểm` ở nửa dưới mặt — mask không còn biên nào ở má/hàm. Đúng chỗ người dùng
        chụp màn hình gửi, và là chỗ duy nhất bảng này nói về.

    Nên bây giờ trả kèm `why`, và `report()` ghi nó thành một lần trượt ở cột `boundary`.
    """
    out: Dict[str, Any] = {"edge_p50": float("nan"), "edge_p90": float("nan"),
                           "spill": float("nan"), "ramp": float("nan"),
                           "hard": float("nan"), "align": float("nan"), "n": 0,
                           "why": ""}
    filled = _outer(mask >= 0.5)
    if filled.sum() < 256:
        out["why"] = f"mask ≥0.5 chỉ còn {int(filled.sum())} px — vùng xử lý đã SỤP"
        return out
    if not ref.edge_ok or not ref.skin_hard.any():
        out["why"] = ("không có mốc so biên độc lập (thiếu segmenter) — KHÔNG kiểm được biên, "
                      "và face oval thì không dùng làm mốc được vì mask dựng từ chính nó")
        return out

    rim = _rim(filled)
    ref_rim = _rim(ref.skin_hard)
    if lower_only and face is not None:
        # Chỉ nửa dưới khuôn mặt — má và hàm, đúng chỗ người dùng chỉ ra. Nửa trên là chân tóc,
        # ở đó biên "đúng" là chuyện khác hẳn (có `forehead_extension` lo riêng), trộn chung vào
        # thì trung vị bị kéo và không đọc được gì.
        _, gv = masks.canonical_grid(mask.shape, face)
        rim = rim & (gv > 0.25)
        ref_rim = ref_rim & (gv > 0.25)
    if rim.sum() < 32 or ref_rim.sum() < 32:
        out["why"] = (f"nửa dưới mặt chỉ còn {int(rim.sum())} điểm biên mask / "
                      f"{int(ref_rim.sum())} điểm biên tham chiếu — không đủ để đo má và hàm")
        return out

    dt = cv2.distanceTransform(np.where(ref_rim, 0, 255).astype(np.uint8), cv2.DIST_L2, 3)
    d = dt[rim] / ref.ipd
    out["edge_p50"] = float(np.percentile(d, 50))
    out["edge_p90"] = float(np.percentile(d, 90))
    out["spill"] = float((~ref.skin_hard)[rim].mean())

    # Scharr chia 32 = xấp xỉ đạo hàm thật (tổng nhân kernel 3+10+3 = 16, nhân 2 cho khoảng
    # cách hai pixel).
    gx = cv2.Scharr(mask.astype(np.float32), cv2.CV_32F, 1, 0) / 32.0
    gy = cv2.Scharr(mask.astype(np.float32), cv2.CV_32F, 0, 1) / 32.0
    ramp = np.clip(1.0 / np.maximum(np.hypot(gx, gy)[rim], 1e-6), 0.0, ref.ipd)
    out["ramp"] = float(np.median(ramp) / ref.ipd)
    out["hard"] = float((ramp / ref.ipd < BAR["ramp"]).mean())

    # Làm mờ nhẹ trước khi lấy gradient ảnh: lỗ chân lông và nhiễu cũng là gradient, và ở 45 MP
    # chúng át hẳn cạnh thật. Bán kính theo IPD nên số đo không đổi theo độ phân giải.
    lum = cv2.cvtColor(np.clip(bgr, 0, 1).astype(np.float32), cv2.COLOR_BGR2GRAY)
    lum = cv2.GaussianBlur(lum, (0, 0), max(ref.ipd * 0.012, 0.8))
    ig = np.hypot(cv2.Scharr(lum, cv2.CV_32F, 1, 0) / 32.0,
                  cv2.Scharr(lum, cv2.CV_32F, 0, 1) / 32.0)
    ref_g = float(np.median(ig[ref_rim]))
    out["align"] = float(np.median(ig[rim]) / max(ref_g, 1e-6))
    out["n"] = int(rim.sum())
    return out


# =================================================================================================
# SINH CASE KHÓ TỪ CHÍNH BỐN TẤM ẢNH
# =================================================================================================


#: Dấu hiệu "ca này KHÔNG dựng được từ nguồn thật". Đặt thành hằng số vì nó được GHI ở một chỗ
#: (`occl_variants.paste`) và ĐỌC ở một chỗ khác (`report`) — chép chuỗi hai lần thì một ngày nào
#: đó sửa một bên, và cột chất lượng bằng chứng lặng lẽ trở về "tất cả đều tốt".
WEAK_MARK = "KHÔNG dò được nguồn thật"


@dataclass
class Case:
    name: str
    group: str
    image: np.ndarray
    evidence: str = "synth"
    warp: Optional[Callable[[np.ndarray], np.ndarray]] = None   # đưa mask tham chiếu sang hệ ảnh mới
    occluder: Optional[np.ndarray] = None
    #: CHẤT LƯỢNG BẰNG CHỨNG của riêng ca này: nguồn dán lấy từ đâu, dò trúng bao nhiêu phần
    #: trăm, có phải màu phẳng bịa ra không. Trước đây trường này được ghi cẩn thận rồi KHÔNG
    #: BẢNG NÀO IN RA — kể cả dòng "KHÔNG dò được nguồn thật → màu phẳng + hạt", tức là một ca
    #: đã tự khai mình không thử được thứ nó nói vẫn nằm im giữa bảng kết quả như mọi ca khác.
    #: Giờ in ở BẢNG 0 và đếm vào cột `evidence`.
    note: str = ""

    def weak(self) -> bool:
        return WEAK_MARK in self.note


def warp_ref(ref: Reference, case: Case) -> Reference:
    """Đưa toàn bộ nhãn tham chiếu sang hệ toạ độ của biến thể."""
    if case.warp is None and case.occluder is None:
        return ref
    f = case.warp or (lambda a: a)

    def b(x: np.ndarray) -> np.ndarray:
        return f(x.astype(np.float32)) > 0.5

    occ = case.occluder
    core = b(ref.core)
    if occ is not None:
        core = core & (~_dilate(occ > 0.15, int(round(ref.ipd * 0.02))))
    out = Reference(
        shape=case.image.shape[:2], ipd=ref.ipd, core=core,
        hair=b(ref.hair), bg=b(ref.bg), cloth=b(ref.cloth), lips=b(ref.lips),
        skin_soft=f(ref.skin_soft),
        skin_hard=b(ref.skin_hard) & (~(occ > 0.5) if occ is not None else True),
        face_box=ref.face_box, seg_ok=ref.seg_ok, ita=ref.ita, edge_ok=ref.edge_ok)
    return out


# ---- tông da -------------------------------------------------------------------------------

def tone_variants(bgr: np.ndarray, ref: Reference,
                  gains: Sequence[float]) -> List[Case]:
    """
    Dịch tông da trong Lab, GIỮ TEXTURE.

    L nhân chứ không cộng: nhân giữ nguyên TỈ LỆ tương phản của lỗ chân lông và nếp nhăn, nên da
    sẫm ra vẫn còn vân da. Cộng một hằng số vào L thì biên độ texture giữ nguyên trong khi nền
    tối đi — ra một khuôn mặt trông như bị phủ khói, và lúc đó không biết coverage tụt vì tông da
    hay vì texture đã hỏng.

    Chỉ áp trong vùng DA tham chiếu (feather 2px): đúng như một người mẫu tông khác dưới cùng bộ
    đèn — tóc, áo, phông giữ nguyên. Nếu tối cả khung thì đó là bài test thiếu sáng, không phải
    bài test tông da; hai thứ đó nằm ở hai nhóm khác nhau trong file này.

    HẠN CHẾ ĐÃ BIẾT: biên vùng áp màu lấy từ nhãn của segmenter, nên nó sai đúng bằng chỗ
    segmenter sai. Ở dải 1-2px sát chân tóc, ảnh tổng hợp có một chút màu da cũ còn sót. Không
    ảnh hưởng coverage (đo ở lõi), nhưng đừng đọc `edge_*` của nhóm này quá chặt.
    """
    lab = cv2.cvtColor(np.clip(bgr, 0, 1).astype(np.float32), cv2.COLOR_BGR2Lab)
    alpha = np.clip(ref.skin_soft, 0, 1)[..., None]
    out: List[Case] = []
    for g in gains:
        L = lab[..., 0] * g
        # Da sẫm không chỉ tối hơn: melanin đẩy b* (vàng) và a* (đỏ) lên. Hệ số lấy sao cho ITA
        # đo được sau biến đổi trải đúng thang da liễu — giá trị ITA THẬT SỰ ĐẠT ĐƯỢC in ra ở
        # bảng, không dùng con số đặt trước.
        a2 = lab[..., 1] + (1.0 - g) * 6.0
        b2 = lab[..., 2] + (1.0 - g) * 11.0
        mod = cv2.cvtColor(np.stack([np.clip(L, 0, 100), a2, b2], -1), cv2.COLOR_Lab2BGR)
        img = np.clip(bgr * (1 - alpha) + mod * alpha, 0, 1).astype(np.float32)
        ita = measure_ita(img, ref.core)
        out.append(Case(f"tone g={g:.2f} ITA={ita:+.0f}", "SKIN TONE", img,
                        note=f"ITA {ita:+.1f}"))
    return out


# ---- ánh sáng ------------------------------------------------------------------------------

def light_variants(bgr: np.ndarray, ref: Reference) -> List[Case]:
    """
    Đổi ánh sáng ở KHÔNG GIAN TUYẾN TÍNH — đúng vật lý. Nhân trong không gian gamma cho ra tối
    kiểu "kéo brightness", không giống đèn yếu đi, và bài test sẽ dễ hơn thực tế.
    """
    from retouch.core import gamma, linear
    lin = linear(bgr)
    h, w = bgr.shape[:2]
    out: List[Case] = []

    def push(name: str, l2: np.ndarray, note: str = "") -> None:
        out.append(Case(name, "LIGHTING", np.clip(gamma(np.clip(l2, 0, None)), 0, 1)
                        .astype(np.float32), note=note))

    push("underexp -1.5EV", lin * 0.35)
    push("underexp -2.5EV", lin * 0.177)
    push("blown +1.2EV", lin * 2.3, "clip ở 1.0")

    # Đèn tạt ngang: hệ số biến thiên theo x qua toàn khung, mạnh 1.6 → yếu 0.30. Nửa mặt vào
    # bóng là ca kinh điển làm sập bộ lọc theo ngưỡng màu cố định.
    x0, _, x1, _ = ref.face_box
    t = np.clip((np.arange(w) - x0) / max(x1 - x0, 1), 0, 1).astype(np.float32)
    ramp = (1.6 + (0.30 - 1.6) * t)[None, :, None]
    push("side light 1.6->0.30", lin * ramp)
    push("side light 0.30->1.6", lin * ramp[:, ::-1, :])

    # Ám màu: tungsten (ấm) và huỳnh quang (xanh lá). Bộ lọc YCrCb có Cr/Cb cố định, mà ám màu
    # dịch thẳng Cr/Cb — đây là phép thử trực diện nhất cho nó.
    push("cast tungsten", lin * np.array([0.72, 0.96, 1.28], np.float32))
    push("cast fluoro-green", lin * np.array([0.92, 1.18, 0.86], np.float32))

    # Giảm bão hoà: chuyển động THẲNG về phía tâm hộp Cr/Cb (128, 128), mà mép dưới của hộp Cr
    # là 133 — tức chỉ cần đi được 5 đơn vị là cả khuôn mặt rơi ra ngoài. Ảnh chụp qua kính mờ,
    # ảnh có sương/khói trường quay, ảnh bị flare rửa màu đều đi theo hướng này, và bảng suy
    # biến đã cho thấy ảnh xám tuyệt đối làm mask tụt xuống sàn 0.25.
    lab = cv2.cvtColor(np.clip(bgr, 0, 1).astype(np.float32), cv2.COLOR_BGR2Lab)
    for s in (0.55, 0.30):
        m = lab.copy()
        m[..., 1] *= s
        m[..., 2] *= s
        out.append(Case(f"desaturate {s:.2f}", "LIGHTING",
                        np.clip(cv2.cvtColor(m, cv2.COLOR_Lab2BGR), 0, 1).astype(np.float32),
                        note="a*/b* ×s, giữ nguyên L"))
    return out


# ---- tư thế --------------------------------------------------------------------------------

def _rot_case(bgr: np.ndarray, deg: float) -> Case:
    h, w = bgr.shape[:2]
    M = cv2.getRotationMatrix2D((w / 2, h / 2), deg, 1.0)
    cos, sin = abs(M[0, 0]), abs(M[0, 1])
    nw, nh = int(h * sin + w * cos), int(h * cos + w * sin)
    M[0, 2] += nw / 2 - w / 2
    M[1, 2] += nh / 2 - h / 2
    img = cv2.warpAffine(bgr, M, (nw, nh), flags=cv2.INTER_LINEAR,
                         borderMode=cv2.BORDER_REPLICATE)

    def warp(a: np.ndarray) -> np.ndarray:
        return cv2.warpAffine(a.astype(np.float32), M, (nw, nh), flags=cv2.INTER_LINEAR,
                              borderMode=cv2.BORDER_CONSTANT, borderValue=0)

    return Case(f"roll {deg:+.0f}deg", "POSE", img, warp=warp)


def _yaw_case(bgr: np.ndarray, face: landmarks.Face, deg: float) -> Case:
    """
    Tăng góc quay ngang bằng cách coi đầu là một HÌNH TRỤ.

    Bốn ảnh mẫu chỉ quay 10-21°, nên không có gì trong repo trả lời được câu "mask ra sao ở 45°".
    Điểm trên mặt trụ ở góc θ chiếu ra x = R·sinθ; muốn quay thêm Δ thì pixel ở x lấy từ
    R·sin(asin(x/R) + Δ). Bán kính R lấy theo TỪNG HÀNG từ bề rộng oval ở hàng đó, nên trán và
    cằm không bị kéo cùng một lượng như gò má.

    Đây là XẤP XỈ, và nó phải được đọc như xấp xỉ: đầu không phải hình trụ, phần khuất sau mũi
    không thể sinh ra từ ảnh 2D. Nó đủ để trả lời "landmark và oval có còn bám không", không đủ
    để kết luận về chất lượng ảnh xuất.
    """
    h, w = bgr.shape[:2]
    ov = poly_mask((h, w), face.oval)
    cols = np.arange(w, dtype=np.float32)
    cx = np.zeros(h, np.float32)
    R = np.zeros(h, np.float32)
    wr = np.zeros(h, np.float32)
    for y in range(h):
        row = np.flatnonzero(ov[y])
        if row.size > 4:
            cx[y] = (row[0] + row[-1]) * 0.5
            R[y] = max((row[-1] - row[0]) * 0.5, 4.0)
            wr[y] = 1.0
    if wr.sum() < 8:
        return Case(f"yaw {deg:+.0f}deg", "POSE", bgr.copy(), note="oval rỗng, bỏ warp")
    # Nới mềm lên trên/xuống dưới oval để không tạo vết cắt ngang ở đỉnh trán và dưới cằm.
    pad = max(int(round(face.ipd * 0.5)), 3)
    k = np.ones(pad * 2 + 1, np.float32) / (pad * 2 + 1)
    idx = np.flatnonzero(wr)
    cx = np.interp(np.arange(h), idx, cx[idx]).astype(np.float32)
    R = np.interp(np.arange(h), idx, R[idx]).astype(np.float32)
    wr = np.convolve(wr, k, mode="same").astype(np.float32)
    cx = np.convolve(cx, k, mode="same") / np.maximum(np.convolve(np.ones(h), k, "same"), 1e-6)
    R = np.convolve(R, k, mode="same") / np.maximum(np.convolve(np.ones(h), k, "same"), 1e-6)

    d = math.radians(deg)
    xn = (cols[None, :] - cx[:, None]) / np.maximum(R[:, None], 1e-3)
    src = np.sin(np.arcsin(np.clip(xn, -1, 1)) + d)
    disp = (src - np.clip(xn, -1, 1)) * R[:, None]
    fall = np.clip((1.6 - np.abs(xn)) / 0.6, 0, 1)          # tắt dần ra ngoài viền mặt
    disp = disp * fall * wr[:, None]
    map_x = (cols[None, :] + disp).astype(np.float32)
    map_y = np.repeat(np.arange(h, dtype=np.float32)[:, None], w, axis=1)
    img = cv2.remap(bgr, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

    def warp(a: np.ndarray) -> np.ndarray:
        return cv2.remap(a.astype(np.float32), map_x, map_y, cv2.INTER_LINEAR,
                         borderMode=cv2.BORDER_CONSTANT, borderValue=0)

    return Case(f"yaw {deg:+.0f}deg", "POSE", img, warp=warp,
                note="xấp xỉ hình trụ")


# ---- che khuất -----------------------------------------------------------------------------

def _blob_alpha(shape: Tuple[int, int], face: landmarks.Face,
                blobs: Sequence[Tuple[float, float, float, float, float]],
                soft_px: int = 3) -> np.ndarray:
    m = np.zeros(shape, np.uint8)
    for cu, cv_, ru, rv, ang in blobs:
        c = face.from_canonical(np.array([[cu, cv_]], np.float32))[0]
        cv2.ellipse(m, (int(round(c[0])), int(round(c[1]))),
                    (int(round(ru * face.ipd)), int(round(rv * face.ipd))),
                    math.degrees(face.roll) + ang, 0, 360, 255, -1)
    return cv2.GaussianBlur(m.astype(np.float32) / 255.0,
                            (soft_px * 2 + 1, soft_px * 2 + 1), 0)


def _best_shift(alpha: np.ndarray, target: np.ndarray, ipd: float,
                reach: float = 2.6, min_shift: float = 0.9,
                reach_u: float = 1.6) -> Tuple[float, float, float]:
    """
    Tìm phép tịnh tiến sao cho NGUỒN của vùng dán rơi trọn vào `target`.

    KHÔNG PHẢI TIỆN NGHI — LÀ ĐIỀU KIỆN ĐỂ CASE CÓ NGHĨA. Bản đầu tôi dán bằng một độ dời cố
    định ("lấy nội dung dưới cằm 0.95 IPD, đó là cổ"). Nhìn ảnh sinh ra thì trên tấm
    BCPP_09072026 chỗ đó là BẢNG PHẤN MẮT và mấy ngón tay, còn "lọn tóc" thì hoá ra là vệt da
    nhạt với cái chóp đen của mũ nồi. Case vẫn chạy, số vẫn ra, và số đó vô nghĩa — tệ hơn cả
    không có case.

    Một độ dời cố định chỉ đúng với bố cục của MỘT tấm ảnh, tức là mắc đúng cái lỗi mà cả bộ
    test này sinh ra để bắt. Nên phải DÒ: thử một lưới độ dời, chấm bằng tỉ lệ pixel nguồn nằm
    trong nhãn cần (da chắc chắn / tóc), lấy điểm cao nhất. Dò trên ảnh thu nhỏ 4 lần cho rẻ.
    """
    small_a = cv2.resize(alpha, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA) > 0.3
    small_t = cv2.resize(target.astype(np.float32), None, fx=0.25, fy=0.25,
                         interpolation=cv2.INTER_AREA)
    if small_a.sum() < 16 or small_t.max() <= 0:
        return 0.0, 0.0, 0.0
    hs, ws = small_t.shape
    k = ipd * 0.25
    best = (0.0, 0.0, 0.0)
    for dv in np.arange(-reach, reach + 1e-6, 0.4):
        for du in np.arange(-reach_u, reach_u + 1e-6, 0.4):
            # Đòi độ dời TỐI THIỂU: dời 0.2 IPD thì miếng dán trùng gần hết với chỗ nó che, ảnh
            # sinh ra gần như không đổi, và số đo trên nó không nói lên điều gì.
            if math.hypot(du, dv) < min_shift:
                continue
            M = np.array([[1, 0, du * k], [0, 1, dv * k]], np.float32)
            src = cv2.warpAffine(small_t, M, (ws, hs), flags=cv2.INTER_NEAREST,
                                 borderMode=cv2.BORDER_CONSTANT, borderValue=0)
            frac = float(src[small_a].mean())
            if frac > best[0]:
                best = (frac, float(du), float(dv))
    return best


def _composite(bgr: np.ndarray, src: np.ndarray, alpha: np.ndarray, ipd: float) -> np.ndarray:
    """
    Dán `src` qua `alpha`, KÈM BÓNG TIẾP XÚC.

    Bóng là thứ bắt buộc, không phải trang trí. Vật thật nằm trước mặt thì chặn đèn và để lại
    một vệt tối ôm theo mép nó — đó là dấu hiệu DUY NHẤT trong ảnh 2D nói rằng vật này ở TRƯỚC
    chứ không phải là một mảng da khác màu. Dán phẳng không bóng thì khi vật che có tông da (ca
    bàn tay) tấm ảnh sinh ra không còn chứa thông tin nào để phân biệt, và lúc đó đòi mask phải
    dừng ở đó là đòi một thứ không đo được.
    """
    ring = np.clip(cv2.GaussianBlur(alpha, (0, 0), max(ipd * 0.05, 1.5)) - alpha, 0, 1)
    shaded = bgr * (1.0 - 0.35 * ring[..., None])
    return np.clip(shaded * (1 - alpha[..., None]) + src * alpha[..., None], 0, 1).astype(np.float32)


def occl_variants(bgr: np.ndarray, face: landmarks.Face, ref: Reference) -> List[Case]:
    """
    Ba kiểu che, DÁN TỪ CHÍNH TẤM ẢNH ĐÓ nên texture, nhiễu và ánh sáng đều thật.

    Bàn tay: dán DA THẬT của chính người đó lên má và quai hàm. Đây là ca đáng sợ nhất cho mọi
    mask dựa vào màu: vật che có ĐÚNG tông da, ĐÚNG nhiễu, ĐÚNG ánh sáng của khuôn mặt, nên
    không bộ lọc màu nào loại được nó — mà nó vẫn không phải mặt.

    Tóc xoã: dán TÓC THẬT thành vài lọn cắt ngang má và hàm, đúng chỗ biên mask chạy qua.

    Vật thể (thỏi son): thứ DUY NHẤT phải vẽ tổng hợp — trong ảnh không có vật nào cắt ra được
    ở độ phân giải cần. Màu và ánh kim là bịa; hình dạng và vị trí thì không.

    Nguồn dán do `_best_shift` dò ra, và tỉ lệ dò được ghi vào `note` — nếu nó thấp thì case đó
    phải bị nghi ngờ chứ không được đọc như một kết quả.
    """
    h, w = bgr.shape[:2]
    ipd = face.ipd
    out: List[Case] = []
    side = 1.0 if face.yaw >= 0 else -1.0

    def shifted(du: float, dv: float) -> np.ndarray:
        M = np.array([[1, 0, du * ipd], [0, 1, dv * ipd]], np.float32)
        return cv2.warpAffine(bgr, M, (w, h), flags=cv2.INTER_LINEAR,
                              borderMode=cv2.BORDER_REPLICATE)

    #: Dưới mức này thì QUÁ NỬA nội dung dán vào không mang nhãn nó tự nhận, và ca đó không còn
    #: thử được thứ nó nói mình thử. Một con số, dùng cho CẢ HAI nhánh dán (bàn tay và tóc) —
    #: trước đây nhánh tóc ghi tỉ lệ dò được vào note rồi KHÔNG dùng nó vào việc gì, nên một ca
    #: dán 0% đúng nhãn vẫn tự xưng là "tóc thật" và không ai đọc ra.
    src_ok = 0.5

    def paste(name: str, alpha: np.ndarray, target: np.ndarray, what: str,
              gain: float = 1.0) -> None:
        frac, du, dv = _best_shift(alpha, target, ipd)
        if frac < src_ok:
            # Không tìm được nguồn thật → lấp bằng màu trung vị của chính vùng đó cộng hạt
            # nhiễu đo được. Yếu hơn hẳn, nên phải ghi rõ vào note.
            med = np.median(bgr[target], axis=0) if target.any() else np.array([0.5, 0.5, 0.5])
            rng = np.random.default_rng(11)
            src = np.clip(med[None, None, :] +
                          rng.normal(0, 0.02, (h, w, 1)).astype(np.float32), 0, 1)
            note = f"{what}: {WEAK_MARK} (frac {frac:.2f}) → màu phẳng + hạt"
        else:
            src = shifted(du, dv) * gain
            note = f"{what} thật, dời ({du:+.1f},{dv:+.1f}) IPD, {frac * 100:.0f}% nguồn đúng nhãn"
        out.append(Case(name, "OCCLUSION", _composite(bgr, src, alpha, ipd),
                        occluder=alpha, note=note))

    # Bàn tay đặt VẮT QUA QUAI HÀM, không phải giữa má: biên mask chạy ở đó, và câu hỏi là biên
    # có bám theo vật che hay xuyên thẳng qua nó.
    hand = _blob_alpha((h, w), face, [
        (side * 0.60, 1.55, 0.40, 0.34, -15 * side),        # lòng bàn tay ở quai hàm
        (side * 0.28, 0.95, 0.11, 0.42, -8 * side),         # ba ngón vắt lên má
        (side * 0.58, 0.88, 0.11, 0.44, 0.0),
        (side * 0.88, 0.92, 0.10, 0.40, 10 * side),
    ], soft_px=max(2, int(ipd * 0.012)))
    paste("hand across cheek", hand, ref.core, "da", gain=0.93)

    # Tóc phải dò độ dời TỪNG LỌN MỘT. Tóc nằm hai bên đầu, còn các lọn thì trải ngang hết mặt
    # — không có một phép tịnh tiến chung nào đưa cả năm lọn vào vùng tóc cùng lúc (đo được:
    # 36-40% khi dò chung, so với >80% khi dò riêng). Dò chung rồi rơi xuống nhánh "màu phẳng"
    # là biến một case tóc thật thành một vệt xám, tức mất luôn thứ cần thử: tóc có VÂN SỢI, và
    # vân sợi mới là thứ làm bộ lọc theo màu bối rối.
    strand_img = bgr.copy()
    strand_a = np.zeros((h, w), np.float32)
    rng = np.random.default_rng(7)
    fr = []
    for i in range(5):
        u0 = -1.0 + 0.5 * i + float(rng.uniform(-0.06, 0.06))
        one = np.zeros((h, w), np.uint8)
        pts_uv = np.stack([u0 + 0.28 * np.sin(np.linspace(0, 2.4, 24) + i),
                           np.linspace(-0.4, 2.1, 24)], axis=1).astype(np.float32)
        cv2.polylines(one, [np.round(face.from_canonical(pts_uv)).astype(np.int32)],
                      False, 255, max(3, int(ipd * (0.05 + 0.02 * (i % 2)))), cv2.LINE_AA)
        a = cv2.GaussianBlur(one.astype(np.float32) / 255.0, (5, 5), 0)
        f_, du, dv = _best_shift(a, ref.hair, ipd, reach_u=2.8, min_shift=0.6)
        fr.append(f_)
        strand_img = np.clip(strand_img * (1 - a[..., None]) +
                             shifted(du, dv) * a[..., None], 0, 1).astype(np.float32)
        strand_a = np.maximum(strand_a, a)
    hair_frac = float(np.mean(fr)) if fr else 0.0
    out.append(Case("hair across face", "OCCLUSION",
                    _composite(bgr, strand_img, strand_a, ipd), occluder=strand_a,
                    note=(f"tóc thật, dò từng lọn, nguồn đúng nhãn {hair_frac * 100:.0f}%"
                          if hair_frac >= src_ok else
                          f"tóc: {WEAK_MARK} — chỉ {hair_frac * 100:.0f}% nguồn đúng nhãn tóc, "
                          f"phần còn lại là da/nền dán lên mặt nên KHÔNG có vân sợi, mà vân sợi "
                          f"mới là thứ làm bộ lọc theo màu bối rối")))

    tube = np.zeros((h, w), np.uint8)
    p0 = face.from_canonical(np.array([[-0.95, 1.72]], np.float32))[0]
    p1 = face.from_canonical(np.array([[0.75, 2.05]], np.float32))[0]
    cv2.line(tube, tuple(np.round(p0).astype(int)), tuple(np.round(p1).astype(int)),
             255, max(5, int(ipd * 0.20)), cv2.LINE_AA)
    tube_a = cv2.GaussianBlur(tube.astype(np.float32) / 255.0, (5, 5), 0)
    obj = np.zeros_like(bgr)
    obj[:] = np.array([0.19, 0.05, 0.29], np.float32)
    spec = cv2.GaussianBlur(tube.astype(np.float32) / 255.0, (0, 0), max(2.0, ipd * 0.02))
    obj = np.clip(obj + (spec ** 3)[..., None] * 0.55, 0, 1)
    out.append(Case("object over jaw", "OCCLUSION",
                    _composite(bgr, obj, tube_a, ipd), occluder=tube_a,
                    note="vật thể vẽ tổng hợp — màu và ánh kim là bịa, vị trí thì không"))
    return out


# ---- suy biến ------------------------------------------------------------------------------

def degenerate_inputs(bgr: np.ndarray, face: landmarks.Face) -> List[Tuple[str, np.ndarray, str]]:
    """
    Đầu vào mà pipeline PHẢI sống sót. Bất biến số 4: hỏng thì trả mask hợp lý hoặc rơi về mask
    hình học — tuyệt đối không ném exception. Một exception ở đây trong app thật là "mở ảnh lên
    thì app đứng", và người dùng không có cách nào đoán ra vì sao.
    """
    h, w = bgr.shape[:2]
    x0, y0, x1, y1 = face.bbox(0.35)
    out: List[Tuple[str, np.ndarray, str]] = []

    out.append(("no face (background crop)",
                bgr[0:min(h, 420), 0:min(w, 420)].copy(), "cắt góc ảnh, không có mặt"))

    two = np.hstack([bgr, cv2.flip(bgr, 1)])
    out.append(("two faces", cv2.resize(two, None, fx=0.6, fy=0.6,
                                        interpolation=cv2.INTER_AREA), "ghép ảnh + ảnh lật"))

    # Mặt bị cắt ở mép khung: lấy nửa phải khuôn mặt làm mép trái ảnh.
    cut = bgr[max(0, y0):min(h, y1), max(0, (x0 + x1) // 2):w].copy()
    out.append(("face at frame edge", cut, "cắt dọc giữa mặt"))

    for target_ipd in (14.0, 6.0):
        s = target_ipd / face.ipd
        small = cv2.resize(bgr, (max(2, int(w * s)), max(2, int(h * s))),
                           interpolation=cv2.INTER_AREA)
        out.append((f"tiny face ipd~{target_ipd:.0f}px", small,
                    f"thu {s:.3f}x — dưới ngưỡng ipd<8 của detect()"))

    g = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    out.append(("grayscale", cv2.cvtColor(g, cv2.COLOR_GRAY2BGR), "3 kênh nhưng Cr=Cb=128"))

    out.append(("1x1 px", np.full((1, 1, 3), 0.5, np.float32), "kích thước tối thiểu"))
    out.append(("solid black", np.zeros((256, 256, 3), np.float32), ""))
    out.append(("solid white", np.ones((256, 256, 3), np.float32), ""))
    rng = np.random.default_rng(3)
    out.append(("uniform noise", rng.random((256, 256, 3)).astype(np.float32), ""))
    # Không phải chân dung: ảnh mẫu xoay 90° rồi cắt lấy phần áo/nền.
    out.append(("not a portrait", cv2.rotate(bgr[int(h * 0.75):, :], cv2.ROTATE_90_CLOCKWISE),
                "vạt áo + phông"))
    return out


# =================================================================================================
# CHẠY
# =================================================================================================


def load(path: Path, size: int) -> np.ndarray:
    img = imread(path)
    if img is None:
        raise FileNotFoundError(path)
    s = size / max(img.shape[:2])
    if s < 1.0:
        img = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    return to_float(img)


def build_mask(bgr: np.ndarray, face: landmarks.Face) -> Tuple[np.ndarray, float]:
    """Mask da HIỆN TẠI, đúng đường mà production đi (qua MaskCache, tuning mặc định)."""
    t = time.perf_counter()
    m = masks.MaskCache(bgr, face).skin
    return m, (time.perf_counter() - t) * 1000.0


def evaluate(case_img: np.ndarray, ref: Reference) -> Dict[str, Any]:
    row: Dict[str, Any] = {"faces": 0, "err": ""}
    try:
        faces = landmarks.detect(case_img)
    except Exception as e:                                  # noqa: BLE001
        row["err"] = f"detect: {type(e).__name__}"
        return row
    row["faces"] = len(faces)
    if not faces:
        return row
    f = faces[0]
    try:
        m, ms = build_mask(case_img, f)
    except Exception as e:                                  # noqa: BLE001
        row["err"] = f"skin: {type(e).__name__}: {e}"[:60]
        return row
    if not np.isfinite(m).all():
        row["err"] = "NaN trong mask"
    row["ms"] = ms
    row["ipd"] = f.ipd
    row["mask"] = m
    cov, cov50 = coverage(m, ref.core)
    row["cov"], row["cov50"] = cov, cov50
    row["leak_hair"] = leak(m, ref.hair)
    row["leak_bg"] = leak(m, ref.bg)
    row["leak_cloth"] = leak(m, ref.cloth)
    row["leak_lip"] = leak(m, ref.lips)
    row.update(boundary(m, case_img, ref, face=f))

    # Phân rã nguyên nhân: oval đặt sai chỗ, hay bộ lọc tông da loại nhầm?  Không có hai cột này
    # thì bảng chỉ nói "hỏng" mà không nói hỏng ở đâu, và người sửa phải đoán.
    tone = masks.skin_tone(case_img)
    oval = masks.face_oval(case_img.shape[:2], f)
    row["cov_oval"] = float(oval[ref.core].mean()) if ref.core.any() else float("nan")
    row["cov_tone"] = float(tone[ref.core].mean()) if ref.core.any() else float("nan")

    # Cr/Cb THẬT SỰ đo được trên da lõi, so với hộp cứng cr 133-173 / cb 77-127. Đây là câu trả
    # lời trực tiếp cho "tông nào thì nó sập": không phải suy từ coverage, mà là khoảng cách còn
    # lại tới thành hộp.
    if ref.core.any():
        u8 = np.clip(case_img * 255, 0, 255).astype(np.uint8)
        ycc = cv2.cvtColor(u8, cv2.COLOR_BGR2YCrCb)
        cr, cb = ycc[..., 1][ref.core], ycc[..., 2][ref.core]
        row["cr"] = float(np.median(cr))
        row["cb"] = float(np.median(cb))
        row["ita"] = measure_ita(case_img, ref.core)
        # KHOẢNG HỞ còn lại tới thành hộp gần nhất, tính bằng đơn vị Cr/Cb. Đây là con số nói
        # thẳng vấn đề của một ngưỡng cứng: không phải "nó đúng hay sai trên bốn ảnh này" mà là
        # "còn cách chỗ sai bao xa". Hở 5 đơn vị nghĩa là một lần đổi đèn là rơi ra ngoài.
        row["head"] = float(min(row["cr"] - 133.0, 173.0 - row["cr"],
                                row["cb"] - 77.0, 127.0 - row["cb"]))
    return row


def run_photo(path: Path, args) -> Dict[str, Any]:
    bgr = load(path, args.work)
    faces = landmarks.detect(bgr)
    if not faces:
        return {"path": path, "ok": False}
    face = faces[0]
    ref = build_reference(bgr, face)

    cases: List[Case] = [Case("ORIGINAL", "BASELINE", bgr, evidence="REAL")]
    gains = ([1.12, 0.85, 0.62, 0.45] if args.quick
             else [1.25, 1.12, 0.92, 0.78, 0.62, 0.52, 0.45, 0.38])
    cases += tone_variants(bgr, ref, gains)
    if not args.quick:
        cases += light_variants(bgr, ref)
        cases += [_rot_case(bgr, d) for d in (-30, -15, 15, 30, 90)]
        # Tới 60° là gần nghiêng hẳn. Bốn ảnh mẫu chỉ có 10-21°, nên đây là chỗ DUY NHẤT trong
        # repo trả lời được câu "bán nghiêng thì sao" trước khi có ảnh thật.
        cases += [_yaw_case(bgr, face, d) for d in (15, 30, 45, 60)]
    else:
        cases += light_variants(bgr, ref)[:3]
        cases += [_rot_case(bgr, 30), _yaw_case(bgr, face, 35)]
    cases += occl_variants(bgr, face, ref)

    rows = []
    for c in cases:
        r = evaluate(c.image, warp_ref(ref, c))
        if c.occluder is not None and r.get("mask") is not None:
            core_occ = _erode(c.occluder > 0.6, int(round(ref.ipd * 0.03)))
            r["leak_occl"] = leak(r["mask"], core_occ)
        r["case"], r["group"], r["evidence"], r["note"] = c.name, c.group, c.evidence, c.note
        r["weak"] = c.weak()
        r.pop("mask", None)
        rows.append(r)
        if args.dump:
            _dump(Path(args.dump), path.stem, c, ref)
    return {"path": path, "ok": True, "ref": ref, "face": face, "rows": rows, "bgr": bgr}


def _dump(out: Path, stem: str, case: Case, ref: Reference) -> None:
    out.mkdir(parents=True, exist_ok=True)
    try:
        faces = landmarks.detect(case.image)
        if not faces:
            return
        m, _ = build_mask(case.image, faces[0])
        img = np.clip(case.image, 0, 1)
        vis = img.copy()
        vis[..., 2] = np.clip(vis[..., 2] * (1 - m) + m, 0, 1)
        s = 700 / max(vis.shape[:2])
        vis = cv2.resize(vis, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
        name = f"{stem}__{case.name.replace(' ', '_').replace('/', '-')}.jpg"
        cv2.imwrite(str(out / name), np.clip(vis * 255, 0, 255).astype(np.uint8))
    except Exception:                                       # noqa: BLE001
        pass


def run_resolution(path: Path, sizes=(800, 1600, 3200)) -> List[Dict[str, Any]]:
    """
    BẤT BIẾN SỐ 2, ĐO Ở TẦNG MASK.

    Người dùng duyệt ở 1600 và xuất ở 5464. Nếu mask ở hai khổ khác nhau về CẤU TRÚC thì mọi phép
    phía sau đều lệch theo, và `compare_quality` sẽ báo một con số delta không ai truy được về
    nguyên nhân. Đo thẳng ở đây thì biết ngay là do mask hay do phép lọc.

    Cách so: đưa cả ba về cùng lưới 1600 (mask sống trong toạ độ chuẩn hoá, nên resize là phép
    đổi hệ hợp lệ), rồi lấy IoU@0.5 và |Δ| trung bình so với 1600.
    """
    out: List[Dict[str, Any]] = []
    got: Dict[int, np.ndarray] = {}
    for s in sizes:
        bgr = load(path, s)
        faces = landmarks.detect(bgr)
        if not faces:
            out.append({"size": s, "err": "no face"})
            continue
        f = faces[0]
        m, ms = build_mask(bgr, f)
        got[s] = m
        # `ipd_norm` = IPD chia cạnh dài ảnh. Landmark là toạ độ chuẩn hoá nên con số này phải
        # GIỐNG NHAU ở mọi khổ; lệch là dấu hiệu bộ dò hành xử khác theo độ phân giải, và lúc đó
        # mọi tham số theo-IPD đều lệch theo.
        out.append({"size": s, "ipd": f.ipd, "ipd_norm": f.ipd / max(bgr.shape[:2]), "ms": ms,
                    "area": float((m >= 0.5).mean())})
    base = got.get(1600)
    if base is not None:
        H, W = base.shape
        for row in out:
            if "err" in row:
                row["iou"] = row["delta"] = float("nan")
                continue
            m = got[row["size"]]
            mr = m if m.shape == base.shape else cv2.resize(m, (W, H),
                                                            interpolation=cv2.INTER_AREA)
            a, b = mr >= 0.5, base >= 0.5
            row["iou"] = float((a & b).sum() / max((a | b).sum(), 1))
            row["delta"] = float(np.abs(mr - base).mean())
    return out


#: Những trạng thái được coi là LÀNH ở bảng 4. Mọi thứ khác là hỏng.
#:
#: Trước đây ba chỗ (report, --gate, pytest) cùng lọc bằng
#:     status.startswith("EXC") or status == "NaN"
#: và bộ lọc đó BỎ SÓT đúng hai trạng thái mà chính `run_degenerate` biết cách phát hiện:
#:     "NaN ở region <tên>"      — không bắt đầu bằng EXC, không bằng đúng "NaN"
#:     "ngoài [0,1]: a..b"       — mask có giá trị âm hoặc >1
#: Cả hai đều được TÍNH RA, GHI VÀO BẢNG, rồi không ai đếm. Trong app, một region NaN nghĩa là
#: `blend` cho ra NaN trên vùng đó và ảnh xuất có một mảng đen/trắng cứng; mask ngoài [0,1] thì
#: `base*(1-m) + layer*m` ngoại suy quá đầu hai lớp, ra viền sáng chói quanh vùng chỉnh. Bất
#: biến số 4 nói "xuống cấp, không sập" — chứ không nói "được phép trả NaN im lặng".
#:
#: Danh sách theo TRẮNG (chỉ hai câu này là lành) chứ không theo ĐEN: thêm một kiểu hỏng mới ở
#: `run_degenerate` thì nó tự động bị tính là hỏng, không cần nhớ sửa bộ lọc ở ba nơi.
DEG_OK = ("ok", "no face -> caller phải fallback")

#: Câu mở đầu của hàng "không dựng được ca nào". Đặt thành hằng số vì `main(--gate)` phải nhận
#: ra nó để thử tấm tiếp theo, còn `deg_bad` phải tính nó là HỎNG — hai nơi, một chuỗi.
DEG_NO_SOURCE = "KHÔNG DỰNG ĐƯỢC CA NÀO"


def deg_bad(row: Dict[str, Any]) -> bool:
    return str(row.get("status", "")) not in DEG_OK


def run_degenerate(path: Path, work: int) -> List[Dict[str, Any]]:
    """
    Bất biến số 4, đo trên 11 đầu vào rác dựng từ `path`.

    KHÔNG TRẢ VỀ DANH SÁCH RỖNG KHI KHÔNG DÒ RA MẶT — và đây là sửa lỗi, không phải làm đẹp.
    Bản trước `return []`, và cả BA nơi đọc kết quả đều đọc nhầm nó thành "không có ca nào
    hỏng":

      · `main(--gate)`: `bad = [r for r in deg if deg_bad(r)]` → rỗng → in ra
        "bất biến 4: đầu vào suy biến trả mask lành — 0/0 qua  OK" và **exit 0**. Dựng đúng ca
        đó (thư mục chỉ có một tấm vạt-áo-và-phông): gate báo OK sau khi thử KHÔNG CA NÀO.
        `--gate` là thứ file này tự khai là "BẮT BUỘC ĐÚNG NGAY BÂY GIỜ", nên nó là phép thử
        cuối cùng người khác chạy trước khi tin vào mask — và nó nói dối.
      · `test_no_exception_on_degenerate_input`: `assert not bad` → qua.
      · BẢNG 4 trong `report`: không hàng nào, không lần trượt nào.

    Trả về một hàng cờ đỏ thì cả ba nơi cùng hỏng theo đúng hướng, không nơi nào phải nhớ sửa —
    cùng lý do `DEG_OK` là danh sách TRẮNG chứ không phải danh sách đen.
    """
    bgr = load(path, work)
    faces = landmarks.detect(bgr)
    if not faces:
        return [{"case": "dựng ca suy biến", "px": f"{bgr.shape[1]}x{bgr.shape[0]}",
                 "note": f"nguồn: {Path(path).name}", "faces": 0,
                 "status": f"{DEG_NO_SOURCE} — không dò ra mặt trên ảnh nguồn, nên bất biến 4 "
                           f"KHÔNG được kiểm trên tấm này"}]
    rows = []
    for name, img, note in degenerate_inputs(bgr, faces[0]):
        r: Dict[str, Any] = {"case": name, "px": f"{img.shape[1]}x{img.shape[0]}",
                             "note": note, "faces": 0, "status": "ok"}
        try:
            fs = landmarks.detect(img)
            r["faces"] = len(fs)
        except Exception as e:                              # noqa: BLE001
            r["status"] = f"EXC detect {type(e).__name__}"
            rows.append(r)
            continue
        if not fs:
            r["status"] = "no face -> caller phải fallback"
            rows.append(r)
            continue
        try:
            mc = masks.MaskCache(img, fs[0])
            m = mc.skin
            r["mean"] = float(m.mean())
            r["max"] = float(m.max())
            if not np.isfinite(m).all():
                r["status"] = "NaN"
            elif m.max() > 1.0001 or m.min() < -1e-6:
                r["status"] = f"ngoài [0,1]: {m.min():.3f}..{m.max():.3f}"
            # 21 vùng giải phẫu cũng phải sống sót — chúng dùng chung `canonical_grid`, và một
            # IPD nhỏ bất thường là chỗ dễ sinh chia-cho-0 nhất.
            for rn in masks.REGION_NAMES:
                rm = mc.region(rn)
                if not np.isfinite(rm).all():
                    r["status"] = f"NaN ở region {rn}"
                    break
            masks.body_skin(img, fs)
        except Exception as e:                              # noqa: BLE001
            r["status"] = f"EXC {type(e).__name__}: {e}"[:56]
        rows.append(r)
    return rows


def run_zero_delta(path: Path, work: int) -> Dict[str, Any]:
    """
    BẤT BIẾN SỐ 1 — preset rỗng đổi đúng 0 pixel.

    Để ở đây vì mask mới là thứ dễ phá nó nhất: chỉ cần một bước nào đó chạy "luôn luôn" thay vì
    "khi amount > 0" là toàn bộ thư viện preset của người dùng đổi nghĩa mà không ai báo.
    """
    from retouch import pipeline
    from retouch.params import RetouchParams
    bgr = load(path, work)
    t = time.perf_counter()
    out = pipeline.apply(bgr, RetouchParams())
    ms = (time.perf_counter() - t) * 1000
    if out.shape != bgr.shape:
        return {"delta": float("nan"), "ms": ms, "note": f"shape đổi {bgr.shape}->{out.shape}"}
    return {"delta": float(np.abs(out - bgr).max()), "ms": ms, "note": ""}


# =================================================================================================
# BÁO CÁO
# =================================================================================================


@dataclass
class Fail:
    metric: str
    case: str
    photo: str
    value: float
    bar: float
    higher: bool


def report(results: List[Dict[str, Any]], args) -> Dict[str, Any]:
    fails: List[Fail] = []
    quant = ref_quant_px(args.work)          # sàn nhiễu của thước, theo khổ ĐANG chạy

    # ===========================================================================================
    # KHÔNG ĐO ĐƯỢC GÌ = TRƯỢT. Đây là bẫy "tập rỗng" ở dạng nặng nhất của cả file.
    # ===========================================================================================
    # `run_photo` trả `{"ok": False}` khi không dò ra mặt, và MỌI vòng lặp dưới đây mở đầu bằng
    # `if not res["ok"]: continue`. Nên một thư mục ảnh mà không tấm nào dò ra mặt cho ra: bảng
    # trống, `fails` rỗng, `main` trả về 0 — ĐIỂM TUYỆT ĐỐI. Trong khi chính docstring đầu file
    # nói bản hiện tại PHẢI trượt 74-229 ca, tức exit 0 là tín hiệu mạnh nhất mà file này biết
    # phát ra, và nó vừa được phát ra bởi việc không đo gì cả.
    #
    # Đã dựng đúng ca đó: một thư mục chứa duy nhất một tấm cắt từ vạt áo + phông của ảnh mẫu.
    # TRƯỚC: "BẢNG 6 — 0 lần trượt ngưỡng trên 0 ca", exit 0. SAU: mỗi tấm không dùng được là
    # một lần trượt ở cột `no_source`, exit 1.
    #
    # Thật ra đây KHÔNG phải lỗi của mask — nhưng nó cũng tuyệt đối không phải một điểm tốt, và
    # đó đúng là ranh giới mà cả file này tồn tại để giữ.
    for res in results:
        if not res.get("ok"):
            fails.append(Fail("no_source", f"{Path(res['path']).name}: không dò ra mặt trên ảnh "
                                           f"NGUỒN nên không dựng được ca nào từ nó",
                              Path(res["path"]).stem[-10:], 0.0, 1.0, True))

    def check(metric: str, r: Dict[str, Any], stem: str, higher: bool = True,
              bar: Optional[float] = None) -> str:
        """
        Ghi nhận một số đo, trả về ô đã kèm dấu '!!' để in vào bảng.

        `math.isfinite(v)` TRONG ĐIỀU KIỆN TRƯỢT LÀ MỘT LỖ HỔNG, không phải một phép bảo vệ.
        Nó nói: số đo ra NaN thì không tính là trượt. Mà NaN ở đây không phải chuyện hiếm —
        `coverage` trả NaN khi vùng da lõi RỖNG, `leak` trả NaN khi vùng tham chiếu RỖNG,
        `boundary` trả NaN khi mask sụp. Nghĩa là: nhãn tham chiếu càng hỏng thì bảng càng đẹp,
        và ca hỏng nặng nhất — không còn gì để đo — được điểm tuyệt đối.

        Giờ NaN / thiếu khoá được ghi vào cột `unmeasured`. Nó KHÔNG kết luận mask sai; nó nói
        "ca này chưa được kiểm", và một tổng kết trung thực phải phân biệt hai chuyện đó.
        """
        v = r.get(metric, None)
        bar = BAR[metric] if bar is None else bar
        if not isinstance(v, float) or not math.isfinite(v):
            fails.append(Fail("unmeasured", f"{r.get('case', '?')} · {metric}", stem,
                              float("nan"), 1.0, True))
            return "nan!!" if isinstance(v, float) else "-!!"
        if (v < bar if higher else v > bar):
            fails.append(Fail(metric, r.get("case", "?"), stem, v, bar, higher))
        return f"{v:.3f}{flag(v, bar, higher)}"

    def edge_bar(r: Dict[str, Any], metric: str) -> float:
        """
        Ngưỡng biên phải LỚN HƠN nhiễu của chính thước đo.

        Nhãn tham chiếu sinh ở 256×256 rồi phóng lên khổ làm việc, nên một pixel của model là
        work/256 pixel ảnh. Quy ra IPD thì sàn đó phụ thuộc CỠ MẶT: ảnh mẫu có IPD 330 px cho
        sàn 0.019 IPD, nhưng ảnh có IPD 182 px cho sàn 0.034 IPD — gấp rưỡi ngưỡng cố định.
        Chấm cùng một ngưỡng cho cả hai là báo "hỏng" ở chỗ mà thước không đọc nổi.

        Sàn tính từ `args.work` ĐANG CHẠY, không phải từ 1600 gõ sẵn — xem `ref_quant_px`.
        """
        return max(BAR[metric], quant / max(r.get("ipd", 1.0), 1.0))

    seg = segmenter()
    print()
    print("#" * 100)
    print("# ĐỘ BỀN MASK DA — bản cài đặt HIỆN TẠI (FACE_OVAL ∩ YCrCb cố định − mắt/mày/môi)")
    print(f"# ảnh làm việc: {args.work}px   nhãn tham chiếu: "
          f"{'selfie_multiclass + landmark' if seg else 'CHỈ landmark (thiếu segmenter!)'}")
    print("# 'synth' = ca tổng hợp từ chính bốn ảnh mẫu — bằng chứng YẾU HƠN một buổi chụp thật.")
    if not seg:
        print("# CẢNH BÁO: KHÔNG CÓ SEGMENTER. Cột leakage và TOÀN BỘ BẢNG 2 (biên) không đo được;")
        print("#           chúng sẽ hiện 'nan!!' và được đếm vào 'unmeasured' / 'boundary', KHÔNG")
        print("#           phải đếm là đạt. Chạy engine/bootstrap.py --model-only rồi đo lại.")
    print("#" * 100)

    # ---- bảng 0: CHẤT LƯỢNG BẰNG CHỨNG
    # In TRƯỚC mọi con số, vì nó quyết định con số nào được phép đọc. `Case.note` ghi nguồn dán
    # lấy từ đâu và dò trúng bao nhiêu — trước đây không bảng nào in ra, kể cả dòng tự khai
    # "KHÔNG dò được nguồn thật → màu phẳng + hạt". Một ca như vậy vẫn cho ra cov/leak/edge đầy
    # đủ, trông y hệt các ca khác, mà thứ nó dán lên mặt là một vệt màu trung vị cộng nhiễu —
    # không có vân da, không có sợi tóc, tức là KHÔNG chứa cái đặc tính mà nó nói mình đang thử.
    rows = []
    for res in results:
        if not res["ok"]:
            continue
        stem = res["path"].stem[-10:]
        for r in res["rows"]:
            if not r.get("note") and r.get("evidence") != "REAL":
                continue
            weak = bool(r.get("weak"))
            rows.append([stem, r["case"], r.get("evidence", ""),
                         "YẾU !!" if weak else "dùng được", r.get("note", "")])
            if weak:
                fails.append(Fail("evidence", r["case"], stem, 0.0, 1.0, True))
    if rows:
        table("BẢNG 0 — CHẤT LƯỢNG BẰNG CHỨNG CỦA TỪNG CA (đọc trước khi đọc số)",
              ["ảnh", "case", "ev", "dùng được?", "nguồn dựng ca này"], rows,
              note="'YẾU' = ca không dựng được từ nội dung thật của tấm ảnh, phải lấp bằng màu\n"
                   "phẳng + hạt nhiễu. Số đo của hàng đó KHÔNG đọc được như kết quả: vật che\n"
                   "không có vân, nên câu hỏi 'mask có dừng ở vật che không' chưa được hỏi.\n"
                   "Nó được đếm vào cột `evidence` ở BẢNG 6 để không ai đọc lướt qua.")

    # ---- bảng 1: coverage & leakage
    rows = []
    for res in results:
        if not res["ok"]:
            continue
        stem = res["path"].stem[-10:]
        for r in res["rows"]:
            r["_stem"] = stem
            if r.get("err") or not r.get("faces"):
                rows.append([stem, r["case"], r["evidence"], r.get("faces", 0),
                             r.get("err") or "KHÔNG DÒ RA MẶT",
                             "", "", "", "", "", "", "", "", "", ""])
                fails.append(Fail("detect", r["case"], stem, float(r.get("faces", 0)), 1.0, True))
                continue
            rows.append([
                stem, r["case"], r["evidence"], r["faces"],
                f"{r.get('ita', float('nan')):+.0f}",
                f"{r.get('cr', float('nan')):.0f}/{r.get('cb', float('nan')):.0f}",
                f"{r.get('head', float('nan')):+.0f}",
                check("cov", r, stem), check("cov50", r, stem),
                f"{r.get('cov_oval', float('nan')):.2f}",
                f"{r.get('cov_tone', float('nan')):.2f}",
                check("leak_hair", r, stem, False),
                check("leak_bg", r, stem, False),
                check("leak_cloth", r, stem, False),
                check("leak_lip", r, stem, False),
            ])
    table("BẢNG 1 — PHỦ DA và TRÀN RA NGOÀI",
          ["ảnh", "case", "ev", "n", "ITA", "Cr/Cb", "hở", "cov", "cov50", "oval", "tone",
           "leak_hair", "leak_bg", "leak_cloth", "leak_lip"], rows,
          note="ITA   = tông da đo được (>55 rất sáng · 41-55 sáng · 28-41 trung bình ·\n"
               "        10-28 ngăm · -30..10 nâu · <-30 sẫm). Cr/Cb = trung vị trên da lõi;\n"
               "        HỘP CỨNG trong masks.skin_tone là Cr 133-173, Cb 77-127.\n"
               "hở    = khoảng cách còn lại tới thành hộp GẦN NHẤT. Âm = đã ra ngoài hộp.\n"
               "cov   = trọng số TRUNG BÌNH trên da chắc-chắn-là-da (landmark ∩ face-skin).\n"
               f"        Ngưỡng {BAR['cov']}. '!!' = trượt ngưỡng.\n"
               "oval  = phần da lõi nằm trong FACE_OVAL; tone = phần lọt bộ lọc YCrCb.\n"
               "        Hai cột này TÁCH NGUYÊN NHÂN: oval thấp → biên đặt sai; tone thấp →\n"
               "        hộp Cr/Cb loại nhầm da. Nhớ mask có SÀN 0.25 nên tone=0 vẫn ra cov≈0.25.\n"
               "leak_* = trọng số trung bình trên tóc/nền/áo/môi QUANH MẶT. Nhãn tóc-nền-áo lấy\n"
               "        từ selfie_multiclass (reference = MODEL, không phải nhãn tay); nhãn môi\n"
               "        lấy từ landmark nên độc lập hoàn toàn với segmenter.")

    # ---- bảng 2: biên
    rows = []
    for res in results:
        if not res["ok"]:
            continue
        stem = res["path"].stem[-10:]
        for r in res["rows"]:
            if r.get("err") or not r.get("faces"):
                continue
            # HÀNG KHÔNG ĐO ĐƯỢC PHẢI Ở LẠI TRONG BẢNG. Bản trước `continue` khi n=0, nên ba
            # tình huống — mask sụp dưới 256px, không còn viền nào ở nửa dưới mặt, không có mốc
            # so — đều biến mất khỏi bảng VÀ khỏi tổng kết. Ca hỏng nặng nhất thành ca không tồn
            # tại, và bảng 6 đếm ít lỗi hơn đúng bằng số ca hỏng nặng.
            if not r.get("n"):
                rows.append([stem, r["case"], "KHÔNG ĐO ĐƯỢC !!", r.get("why", "") or "n=0",
                             "", "", "", "", "", "", ""])
                fails.append(Fail("boundary", f"{r['case']}: {r.get('why', 'n=0')}", stem,
                                  0.0, 1.0, True))
                continue
            ramp = r.get("ramp", float("nan"))
            rows.append([
                stem, r["case"],
                check("edge_p50", r, stem, False, edge_bar(r, "edge_p50")),
                check("edge_p90", r, stem, False, edge_bar(r, "edge_p90")),
                f"{quant / max(r.get('ipd', 1.0), 1.0):.3f}",
                f"{r['spill']:.3f}",
                check("ramp", r, stem), f"{ramp * r.get('ipd', 0):.1f}",
                f"{r.get('hard', float('nan')) * 100:.0f}%",
                check("align", r, stem),
                check("leak_occl", r, stem, False) if "leak_occl" in r else "-",
            ])
    table("BẢNG 2 — CHẤT LƯỢNG BIÊN (chỉ nửa dưới khuôn mặt: má và hàm)",
          ["ảnh", "case", "edge_p50", "edge_p90", "nhiễu", "spill", "ramp_ipd", "ramp_px",
           "hard%", "align", "leak_occl"], rows,
          note="edge_* = khoảng cách từ VIỀN NGOÀI mask (đã bịt lỗ mắt/môi) tới viền face-skin,\n"
               f"         đơn vị IPD. 'nhiễu' = sàn của chính thước ({quant:.1f}px vì model\n"
               "         chạy 256×256, chia IPD). Ngưỡng đã tự nới lên trên sàn đó.\n"
               "spill  = tỉ lệ điểm biên nằm NGOÀI da mặt (mask phình ra tóc/nền/cổ).\n"
               "ramp   = bề rộng dốc = 1/|∇mask| tại chỗ cắt 0.5. NHỎ = ĐƯỜNG KẺ CỨNG.\n"
               f"         Ngưỡng SÀN {BAR['ramp']} IPD = fs_radius, tức bán kính làm mờ mà mask\n"
               "         này đang đóng/mở — dốc hẹp hơn nó thì texture đổi nhanh hơn chính phép\n"
               "         mờ tạo ra nó, và mắt đọc chuyện đó thành một ĐƯỜNG (xem BAR_RAMP_WHY).\n"
               "         hard% = tỉ lệ điểm biên hẹp hơn ngưỡng.\n"
               "align  = |∇ảnh| tại viền mask ÷ |∇ảnh| tại viền da thật. ≈1 = biên mask trùng\n"
               "         cạnh có sẵn nên vô hình; ≪1 = biên rơi giữa mảng má PHẲNG, và ở đó\n"
               "         chuyển tiếp cường độ là thứ duy nhất mắt nhìn thấy → ĐƯỜNG KẺ.\n"
               "'KHÔNG ĐO ĐƯỢC' = mask sụp / hết viền / thiếu mốc so — tính là TRƯỢT, không\n"
               "         phải bỏ qua: đây đúng là những ca hỏng nặng nhất.")

    # ---- bảng 3: ổn định theo độ phân giải
    rows = []
    for res in results:
        if not res["ok"]:
            continue
        stem = res["path"].stem[-10:]
        got = run_resolution(res["path"])
        for r in got:
            if "err" in r:
                # KHÔNG DÒ RA MẶT Ở MỘT KHỔ LÀ MỘT LẦN TRƯỢT, không phải một hàng ghi chú.
                # App dò mặt ở preview 1600 và dò LẠI ở khổ xuất 5464; hỏng ở một khổ nghĩa là
                # người dùng chỉnh xong rồi bản xuất ra không có bước chân dung nào.
                rows.append([stem, r["size"], "", "", "", f"{r['err']} !!", ""])
                fails.append(Fail("res_iou", f"@{r['size']}px: {r['err']}", stem, 0.0,
                                  BAR["res_iou"], True))
                continue
            r["case"] = f"@{r['size']}px"
            # KHỔ 1600 LÀ MỐC, KHÔNG PHẢI MỘT PHÉP ĐO. So nó với chính nó luôn ra IoU 1.000 và
            # |Δ| 0.000 — một hàng "đạt" không thể trượt, làm bảng trông chắc hơn thực tế.
            base_row = (r["size"] == 1600)
            rows.append([stem, r["size"], f"{r['ipd']:.1f}", f"{r['ipd_norm']:.5f}",
                         f"{r['area']:.4f}",
                         "(mốc)" if base_row else
                         check("res_iou", {"res_iou": r.get("iou"), "case": r["case"]}, stem),
                         "(mốc)" if base_row else
                         check("res_delta", {"res_delta": r.get("delta"), "case": r["case"]},
                               stem, False)])

        # `ipd/cạnh dài` được IN RA kèm câu "phải là HẰNG SỐ" từ đầu — mà không ai kiểm. Một con
        # số có ghi ngưỡng bằng lời nhưng không có ngưỡng bằng code thì không phải phép thử.
        # NGƯỠNG TỪ ĐÂU: sai số IPD tương đối ε đẩy MỌI khoảng cách theo-IPD đi ε lần chính nó.
        # Khoảng lớn nhất trong `masks.skin` là grow = 0.25 IPD, nên biên mask dịch 0.25·ε IPD.
        # Muốn nó nằm dưới ngưỡng biên đã có (edge_p50 = 0.02 IPD) thì ε ≤ 0.02/0.25 = 8%.
        # Đo được: 0.20822 / 0.20631 / 0.20830 → spread 0.96%, còn 8 lần chỗ thở.
        norms = [r["ipd_norm"] for r in got if "err" not in r]
        if len(norms) >= 2:
            spread = (max(norms) - min(norms)) / max(float(np.median(norms)), 1e-9)
            rows.append([stem, "spread", "", f"{spread * 100:.2f}%",
                         "", "", "!!" if spread > BAR["res_ipd"] else ""])
            if spread > BAR["res_ipd"]:
                fails.append(Fail("res_ipd", f"ipd/cạnh dài lệch {spread * 100:.1f}% giữa các khổ",
                                  stem, spread, BAR["res_ipd"], False))
        if args.quick:
            break
    table("BẢNG 3 — ỔN ĐỊNH THEO ĐỘ PHÂN GIẢI (bất biến số 2: preview phải khớp export)",
          ["ảnh", "px", "ipd", "ipd/cạnh dài", "area", "IoU vs 1600", "|Δ| vs 1600"], rows,
          note="ipd/cạnh-dài phải là HẰNG SỐ giữa các khổ — lệch nghĩa là bộ dò landmark hành xử\n"
               "khác theo độ phân giải, và khi đó MỌI tham số theo-IPD lệch theo. Hàng 'spread'\n"
               f"đo đúng điều đó; ngưỡng {BAR['res_ipd'] * 100:.0f}% = 0.02 IPD (ngưỡng biên) chia\n"
               "cho 0.25 IPD (khoảng nới lớn nhất trong masks.skin).\n"
               "IoU và |Δ| so mask sau khi đưa cả ba về cùng lưới 1600; hàng @1600 là MỐC nên\n"
               "không tự chấm điểm cho mình.")

    # ---- bảng 4: suy biến
    rows, deg_rows = [], []
    # `if not res["ok"]: continue` Ở ĐÂY LÀ MỘT LỖ HỔNG: không tấm nào dò ra mặt thì BẢNG 4
    # trống trơn và bất biến 4 — cái duy nhất trong file này bắt buộc đúng ngay bây giờ — không
    # được kiểm, không ai được báo. Giờ vẫn ưu tiên tấm có mặt, nhưng KHÔNG có tấm nào thì vẫn
    # chạy trên tấm đầu để `run_degenerate` phát ra hàng cờ đỏ.
    for res in ([r for r in results if r.get("ok")] or results[:1]):
        deg_rows = run_degenerate(res["path"], args.work)
        for r in deg_rows:
            rows.append([r["case"], r["px"], r["faces"], r["status"],
                         f"{r.get('mean', float('nan')):.3f}", r["note"]])
        break                      # đầu vào suy biến không phụ thuộc tấm ảnh nào
    table("BẢNG 4 — ĐẦU VÀO SUY BIẾN (bất biến số 4: KHÔNG BAO GIỜ ĐƯỢC NÉM EXCEPTION)",
          ["case", "px", "faces", "status", "mask_mean", "ghi chú"], rows,
          note="'no face' KHÔNG phải lỗi của mask — nhưng nó là hợp đồng mà người gọi phải theo:\n"
               "detect() trả [] và mọi thứ phía sau phải có nhánh dự phòng, không được index [0].\n"
               f"LÀNH = đúng một trong {DEG_OK}. Mọi status khác tính là TRƯỢT, kể cả\n"
               "'NaN ở region …' và 'ngoài [0,1]' — hai thứ bộ lọc cũ bỏ sót.")
    for r in deg_rows:
        if deg_bad(r):
            fails.append(Fail("degenerate", f"{r['case']}: {r['status']}", "-", 0.0, 1.0, True))

    # ---- bảng 5: bất biến 1 + thời gian
    # BỎ ĐIỀU KIỆN `results[0]["ok"]`. Bất biến số 1 là "preset rỗng đổi 0 pixel" — nó KHÔNG cần
    # khuôn mặt nào cả, `pipeline.apply` phải trả đúng từng bit trên ảnh phong cảnh y như trên
    # ảnh chân dung (đó chính là nhánh dự phòng). Gắn nó vào "tấm đầu có mặt" nghĩa là bất biến
    # quan trọng nhất của cả dự án lặng lẽ không được kiểm đúng lúc bộ dò mặt hỏng.
    inv = run_zero_delta(results[0]["path"], args.work) if results else None
    if inv:
        table("BẢNG 5 — BẤT BIẾN SỐ 1 (preset rỗng = 0 pixel thay đổi) + THỜI GIAN",
              ["phép đo", "giá trị", "ngưỡng"],
              [["max|delta| preset rỗng", f"{inv['delta']:.8f}", "0.00000000"],
               ["pipeline.apply(rỗng) ms", f"{inv['ms']:.0f}", "-"],
               ["mask da / ảnh, ms @1600",
                # `np.median([])` trả NaN kèm RuntimeWarning — in ra "nan" thì đọc như một số
                # đo tồi, chứ không đọc như "không có ca nào để đo".
                (f"{np.median(_ms):.0f}" if (_ms := [r['ms'] for res in results if res['ok']
                                                     for r in res['rows'] if 'ms' in r])
                 else "không dựng được ca nào"),
                "≤ 300 (chạy 1 lần / ảnh, bất biến số 3)"]],
              note=inv["note"])
        # `inv["delta"] > 0` LÀ SAI KHI delta = NaN: `nan > 0` là False, nên nhánh hỏng nặng
        # nhất — `pipeline.apply` trả về ảnh KHÁC KÍCH THƯỚC với preset rỗng, `run_zero_delta`
        # đặt delta = NaN — lại được tính là ĐẠT. Bất biến số 1 phải là "bằng đúng 0", và mọi
        # thứ không phải 0 (kể cả không đo được) đều là trượt.
        if not (inv["delta"] == 0.0):
            fails.append(Fail("zero_delta", f"empty preset {inv['note'] or ''}".strip(), "-",
                              inv["delta"], 0.0, False))

    # ---- tổng kết: BẢNG chỗ hỏng, không phải danh sách dài
    #
    # DANH SÁCH NÀY PHẢI PHỦ HẾT `Fail.metric`. Một metric quên ghi vào đây thì mọi lần trượt của
    # nó không hiện ở bảng tổng kết — vẫn tính vào exit code, nhưng người đọc bảng không thấy.
    # Nên: duyệt theo thứ tự đã khai, rồi QUÉT NỐT phần còn lại thay vì bỏ im.
    n_meas = sum(1 for res in results if res["ok"] for r in res["rows"] if r.get("faces"))
    order = ("no_source", "detect", "cov", "cov50", "leak_hair", "leak_bg", "leak_cloth",
             "leak_lip", "leak_occl", "edge_p50", "edge_p90", "ramp", "align", "res_iou",
             "res_delta", "res_ipd", "degenerate", "zero_delta",
             # ba cột "không đo được / không đọc được" — thêm ở lần sửa này
             "boundary", "unmeasured", "evidence")
    seen = list(order) + sorted({f.metric for f in fails} - set(order))
    rows = []
    for metric in seen:
        hit = [f for f in fails if f.metric == metric]
        if not hit:
            continue
        worst = (min(hit, key=lambda f: f.value) if hit[0].higher
                 else max(hit, key=lambda f: f.value))
        cases = sorted({f.case.split(" ITA")[0] for f in hit})
        rows.append([metric, f"{'≥' if hit[0].higher else '≤'}{hit[0].bar}", len(hit),
                     f"{worst.value:.4f}", f"{worst.case} [{worst.photo}]"[:60],
                     ", ".join(cases)[:56] + ("…" if len(", ".join(cases)) > 56 else "")])
    table(f"BẢNG 6 — CHỖ HỎNG CỦA BẢN HIỆN TẠI ({len(fails)} lần trượt ngưỡng trên {n_meas} ca)",
          ["số đo", "ngưỡng", "số ca trượt", "tệ nhất", "ca tệ nhất", "các ca trượt"], rows,
          note="Đây LÀ kết quả mong đợi của file này. Bản hiện tại được dò tay trên bốn ảnh gốc;\n"
               "bảng này định lượng chuyện nó không mang sang được ca khác. Bản MỚI phải làm\n"
               "bảng này rỗng — hoặc giải thích được từng dòng còn lại.\n"
               "\n"
               "no_source  = một tấm trong thư mục KHÔNG dò ra mặt, nên không dựng được ca nào\n"
               "             từ nó. Không phải lỗi của mask; nhưng nếu KHÔNG tấm nào dựng được\n"
               "             thì bảng này rỗng và exit code = 0, tức là điểm tuyệt đối cho việc\n"
               "             không đo gì cả. Đó là lý do dòng này tồn tại.\n"
               "\n"
               "BA DÒNG CUỐI KHÔNG NÓI 'MASK SAI', CHÚNG NÓI 'CHƯA ĐO ĐƯỢC' — và đó cũng là lý do\n"
               "chúng phải nằm đây thay vì bị bỏ qua như trước:\n"
               "  boundary   = boundary() không đo nổi (mask sụp / hết viền ở má-hàm / thiếu mốc)\n"
               "  unmeasured = một ô ra NaN vì vùng tham chiếu rỗng. Càng hỏng thì càng nhiều NaN,\n"
               "               nên bỏ qua NaN là thưởng điểm cho ca hỏng nặng. ĐỌC KÈM TÊN CỘT:\n"
               "               `· leak_cloth` trên một tấm cắt sát đầu-vai nghĩa là quanh mặt\n"
               "               KHÔNG CÓ vạt áo nào để tràn vào — ngưỡng đó chưa được thử trên\n"
               "               tấm ấy, không phải mask sai. Vẫn đếm, vì 'chưa thử' phải nhìn\n"
               "               thấy được; muốn hết thì cần ảnh có áo trong khung.\n"
               "  evidence   = ca tổng hợp phải lấp bằng màu phẳng + hạt, không dựng được từ nội\n"
               "               dung thật của ảnh. Xem BẢNG 0.")
    return {"fails": fails}


def main(argv: Optional[Sequence[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    ap.add_argument("--photos", default=str(PHOTOS))
    ap.add_argument("--work", type=int, default=WORK)
    ap.add_argument("--quick", action="store_true", help="2 ảnh, ít biến thể")
    ap.add_argument("--dump", default="", help="thư mục ghi ảnh overlay để nhìn bằng mắt")
    ap.add_argument("--gate", action="store_true",
                    help="chỉ kiểm bất biến 1 và 4 (thứ PHẢI đúng ngay bây giờ), exit 0/1")
    args = ap.parse_args(argv)

    d = Path(args.photos)
    files = sorted([p for p in d.glob("*") if p.suffix.lower() in (".jpg", ".jpeg", ".png", ".tif")])
    if not files:
        print(f"Không có ảnh nào trong {d}", file=sys.stderr)
        return 2
    if args.quick:
        files = files[:2]

    if args.gate:
        inv = run_zero_delta(files[0], args.work)
        # Bất biến 4 cần một tấm CÓ MẶT để dựng 11 ca suy biến từ đó. Duyệt cho tới khi tìm
        # được — một tấm phong cảnh nằm đầu thư mục không phải lý do để báo hỏng. Nhưng nếu
        # KHÔNG tấm nào có mặt thì `run_degenerate` trả hàng cờ đỏ và gate HỎNG, thay vì
        # "0/0 qua  OK" như bản trước.
        deg = []
        for p in files:
            deg = run_degenerate(p, args.work)
            if not any(str(r["status"]).startswith(DEG_NO_SOURCE) for r in deg):
                break
        bad = [r for r in deg if deg_bad(r)]
        table("GATE — bất biến BẮT BUỘC", ["kiểm tra", "kết quả"],
              [["bất biến 1: preset rỗng đổi 0 pixel",
                f"max|delta| = {inv['delta']:.8f}"
                + ("  OK" if inv["delta"] == 0 else f"  HỎNG {inv['note']}")],
               ["bất biến 4: đầu vào suy biến trả mask lành",
                f"{len(deg) - len(bad)}/{len(deg)} qua"
                + ("  OK" if not bad else
                   "  HỎNG: " + "; ".join(f"{r['case']} → {r['status']}" for r in bad))]])
        return 0 if (inv["delta"] == 0 and not bad) else 1

    results = []
    for p in files:
        t = time.perf_counter()
        r = run_photo(p, args)
        results.append(r)
        print(f"[{p.name}] {len(r.get('rows', []))} case, {(time.perf_counter() - t):.1f}s",
              file=sys.stderr)
    out = report(results, args)
    return 0 if not out["fails"] else 1


# =================================================================================================
# Lối vào pytest — cùng một harness, chỉ khác là assert theo NGƯỠNG
# =================================================================================================

_CACHE: Dict[str, Any] = {}


def _run_once():
    if "res" not in _CACHE:
        args = argparse.Namespace(photos=str(PHOTOS), work=WORK, quick=True, dump="")
        files = sorted([p for p in Path(args.photos).glob("*")
                        if p.suffix.lower() in (".jpg", ".jpeg", ".png")])[:2]
        _CACHE["res"] = [run_photo(p, args) for p in files]
        _CACHE["args"] = args
    return _CACHE["res"], _CACHE["args"]


def test_harness_runs_end_to_end():
    res, args = _run_once()
    assert any(r["ok"] for r in res), "không dò được mặt trên ảnh mẫu nào"
    report(res, args)


def test_no_exception_on_degenerate_input():
    """Bất biến số 4. Đây là test DUY NHẤT trong file này mà bản hiện tại phải qua ngay."""
    res, args = _run_once()
    ok = [r for r in res if r["ok"]]
    assert ok
    rows = run_degenerate(ok[0]["path"], args.work)
    # ĐẾM TRƯỚC, KIỂM SAU. `assert not bad` một mình ĐẠT khi `rows` rỗng — tức là "không dựng
    # được ca nào" đọc y hệt "mười một ca đều lành". `run_degenerate` giờ tự phát hàng cờ đỏ nên
    # rỗng là chuyện không xảy ra nữa, nhưng phép đếm ở lại: nó rẻ, và nó là thứ chặn lỗi này
    # quay lại nếu ai đó đổi cách dựng ca.
    assert rows, "run_degenerate không dựng được ca suy biến nào — bất biến 4 chưa được kiểm"
    bad = [r for r in rows if deg_bad(r)]
    assert not bad, ("đầu vào suy biến làm hỏng engine: "
                     + "; ".join(f"{r['case']} → {r['status']}" for r in bad))


def test_empty_preset_changes_nothing():
    """Bất biến số 1."""
    res, args = _run_once()
    ok = [r for r in res if r["ok"]]
    assert ok
    inv = run_zero_delta(ok[0]["path"], args.work)
    assert inv["delta"] == 0.0, f"preset rỗng đổi {inv['delta']}"


if __name__ == "__main__":
    raise SystemExit(main())
