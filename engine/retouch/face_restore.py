# -*- coding: utf-8 -*-
"""
PHỤC HỒI CHI TIẾT KHUÔN MẶT & DA — RestoreFormer chạy ONNX Runtime, theo TỪNG MẶT.

=================================================================================================
VÌ SAO TỒN TẠI, VÀ NÓ KHÁC ĐƯỜNG SINH ẢNH Ở CHỖ NÀO
=================================================================================================
Sổ đăng ký (`registry.py`, nhóm `future_engines`) đã dặn sẵn một câu, và câu ấy là toàn bộ ranh
giới của file này: *«ĐỪNG nhầm với đường sinh ảnh: nó sinh ảnh MỚI, không phục hồi kết cấu của
ảnh đang có»*. FLUX.2 nhận một câu chữ và vẽ ra một người KHÔNG có thật. File này nhận đúng khuôn
mặt trong ảnh của khách và dựng lại phần kết cấu mà nén JPEG, thiếu sáng, hay một ống kính mềm đã
xoá đi — mắt, mi, chân mày, lỗ chân lông. Danh tính phải còn nguyên; đó là điều kiện nghiệm thu,
không phải một mong muốn.

Nó cũng KHÁC `upscale.py`: Real-ESRGAN nhân số điểm ảnh lên, còn ở đây khổ ảnh không đổi một pixel.
Hai việc khác nhau, và chúng ghép được với nhau (phục hồi ở khổ gốc rồi mới phóng to lúc xuất).

=================================================================================================
CHỌN MODEL — BA ỨNG VIÊN NỔI TIẾNG NHẤT ĐỀU BỊ LOẠI VÌ GIẤY PHÉP, ĐỌC KỸ TRƯỚC KHI ĐỔI
=================================================================================================
App này bán được tiền, nên «chạy tốt» chưa đủ; phải dùng thương mại được. Đọc TỪNG file LICENSE
ngày 04/09/2026, không tin nhãn trên trang chủ:

  · **CodeFormer** (`sczhou/CodeFormer`) — **S-Lab License 1.0. LOẠI.** Dòng đầu của LICENSE:
    *«Redistribution and use for non-commercial purpose…»*, và cuối file bắt liên hệ tác giả nếu
    muốn dùng thương mại. Đây là ứng viên số một về chất lượng và nó bị loại thẳng.
  · **GFPGAN v1.4** (`TencentARC/GFPGAN`) — **LOẠI, dù badge ghi Apache-2.0.** Chính file LICENSE
    viết *«licensed under the Apache License Version 2.0 EXCEPT for the third-party components
    listed below»*, và hai thành phần bị loại trừ nằm ngay trong bộ sinh của nó: **StyleGAN2**
    (giấy phép NVIDIA, §3.3 *«only may be used or intended for use non-commercially»*) và
    **DFDNet** (CC BY-NC-SA 4.0). Bộ giải mã của GFPGAN CHÍNH LÀ StyleGAN2 — không phải một phần
    phụ gỡ ra được. Rủi ro thật, không phải rủi ro giấy tờ.
  · **GPEN** (`yangxy/GPEN`) — **LOẠI: không có file LICENSE nào ở gốc repo** (GitHub API trả
    `license: null`). Không giấy phép = giữ nguyên mọi quyền, tức không có quyền dùng.

  · **RestoreFormer / RestoreFormer++** (`wzhouxiff/RestoreFormer`, `…/RestoreFormerPlusPlus`) —
    **CHỌN. Cả hai repo Apache-2.0** (GitHub API xác nhận `spdx_id: Apache-2.0`, và file LICENSE
    là bản Apache đầy đủ, KHÔNG có khối «except for the third-party components» như GFPGAN).
    Kiến trúc là VQ-VAE + attention chéo, dòng dõi Taming-Transformer (MIT) + BasicSR
    (Apache-2.0) — **không có StyleGAN2 trong đó**, nên cái bẫy giết GFPGAN không lặp lại.

**MỘT LỜI KHAI PHẢI GHI RA, KHÔNG GIẤU:** mọi model phục hồi mặt hiện nay — kể cả cái này — đều
huấn luyện trên **FFHQ**, mà bộ ẢNH FFHQ phát hành dưới CC BY-NC-SA 4.0 (phi thương mại). Giấy
phép của MÃ và TRỌNG SỐ là Apache-2.0 và đó là thứ ta nhận; câu hỏi «trọng số có phải tác phẩm
phái sinh của dữ liệu huấn luyện không» chưa có toà nào trả lời dứt khoát. Ghi ở đây để Đại ca
quyết có việc gì phải làm thêm, chứ không phải để lờ đi.

XUẤT XỨ FILE ONNX — venv này CỐ Ý không có torch (`bootstrap.py`), mà tác giả chỉ phát hành `.ckpt`
(pickle của PyTorch). Nên đi bản ONNX xuất lại của bên thứ ba, đúng lệ LaMa (`Carve/LaMa-ONNX`) và
Real-ESRGAN (`SceneWorks/real-esrgan-onnx`) của repo này. SHA-256 ghim ở `app/src-tauri/src/
facerestore.rs` và đã kiểm khớp trên file tải về ngày 04/09/2026.

⚠️ **MỘT BẢN XUẤT ĐÃ BỊ LOẠI SAU KHI ĐO — ghi lại để không ai tải lại nó.**
`dnnagy/RestoreFormerPlusPlus` (298 068 930 B, sha `d589614d…`) trông đúng nhất trên giấy: thẻ model
khai rõ nó xuất từ đúng file `RestoreFormer++.ckpt` của bản phát hành v1.0.0 chính chủ, và SHA-256
tải về KHỚP con số thẻ ấy công bố. **Nó vẫn hỏng.** Đồ thị có 16 output, trong đó ba cái tên
`onnx::ArgMin_1295`, `onnx::Shape_1298`, `onnx::MatMul_1314` là RUỘT của bộ lượng-tử-hoá vector bị
bỏ lửng ở ngoài — tức bước tra sổ mã (VQ) KHÔNG được xuất vào đồ thị, bộ giải mã chạy trên rác.
Đo được, không phải suy đoán: đưa hai ảnh vào khác thang (`[0,1]` và `[-1,1]`) cho ra output PSNR
**y hệt nhau tới hai chữ số** — đầu ra gần như không phụ thuộc đầu vào — và ảnh ra là nhiễu cầu
vồng. **BÀI HỌC:** SHA khớp chỉ chứng minh «đúng file người ta định đưa», không chứng minh «file
ấy chạy». Một bản xuất ONNX phải qua một lượt chạy trên ẢNH THẬT rồi mới được ghim.

=================================================================================================
CoreML THUA CPU Ở ĐÂY — ĐO RỒI MỚI CHỌN, VÀ LẦN NÀY LỜI CẢNH BÁO CỦA REGISTRY ĐÚNG
=================================================================================================
`upscale.py` đo được CoreML nhanh gấp 8–11 lần và đã chọn nó. Model này thì NGƯỢC, đo cùng máy
cùng ngày (Apple Silicon, onnxruntime 1.19.2, ảnh `bench/corpus/images/ffhq/00293.png`):

    một mặt, 512×512     CPU  1 127 – 1 153 ms      CoreML  1 114 – 1 155 ms   → HOÀ
    nạp session          CPU        101 ms          CoreML        200 ms
    RSS đỉnh             CPU      1 335 MB          CoreML      2 520 MB       → CoreML đắt hơn 1,2 GB

Và ORT nói thẳng vì sao, bằng đúng con số mà `upscale.py`/`inpaint_lama.py` đã trích cho hai phía:

    Real-ESRGAN  : partitions 3 / nodes 1024  — 1022 node CHẠY ĐƯỢC trên CoreML  → thắng đậm
    RestoreFormer: partitions 3 / nodes  976  — **10** node chạy được trên CoreML → hoà, tốn RAM

10/976. Thủ phạm in ra ngay trong log: `CoreML does not support input dim > 16384` cho từng
`InstanceNormalization` — mạng này chuẩn hoá trên tensor `{1,32,1048576}`, vượt xa trần của CoreML,
nên gần như cả đồ thị rơi về CPU và ta chỉ còn trả thêm 1,2 GB RAM cho một bộ đệm không dùng.

⇒ **Mặc định CPU.** `RETOUCH_FACERESTORE_EP=coreml` ép ngược cho ai muốn đo lại trên máy khác.
Đây không phải một quy tắc chung — nó là kết luận của MỘT model, y như kết luận ngược lại của
Real-ESRGAN là của một model khác.

=================================================================================================
CĂN MẶT VỀ 512 — VÀ VÌ SAO KHÔNG CẮT HỘP BAO
=================================================================================================
Mạng chỉ nhận đúng 512×512 và nó được huấn luyện trên ảnh FFHQ đã CĂN CHUẨN: hai mắt, mũi, hai
khoé miệng luôn rơi vào gần đúng năm vị trí cố định. Ném một hộp bao mặt vào đó là ném một phân
bố mà mạng chưa từng thấy — mặt nghiêng ra kết quả nghiêng thêm, mặt lệch tâm ra mắt lệch chỗ.

Nên: ước lượng một phép BIẾN ĐỔI TƯƠNG TỰ (xoay + co giãn đều + tịnh tiến, `estimateAffinePartial2D`)
đưa năm mốc của khuôn mặt về `MOC_CHUAN` — đúng bảng năm điểm của FFHQ ở khổ 512 mà cả GFPGAN,
CodeFormer và RestoreFormer đều dùng. Không dùng affine đầy đủ (6 bậc): nó cho phép cắt-trượt và
co giãn KHÁC NHAU theo hai trục, tức bóp méo tỉ lệ khuôn mặt trước khi mạng nhìn thấy.

BẮT CẶP MỐC ĐI QUA KHÔNG GIAN MẶT CHUẨN, KHÔNG SO HOÀNH ĐỘ. `MOC_CHUAN[0]` có x = 193 < 256 nên nó
là con mắt nằm bên TRÁI KHUNG khi đầu thẳng. Nhưng ảnh nghiêng 90° thì «bên trái khung» không còn
là bên nào cả. `Face.to_canonical` đã xoay theo trục hai mống mắt, nên trong không gian ấy mắt phải
của mẫu luôn ở u < 0 và mắt trái luôn ở u > 0 — bất biến với mọi góc nghiêng đầu. Hai khoé miệng
bắt cặp theo cùng một phép so, cùng một lý do.

=================================================================================================
DÁN TRẢ VỀ — BA LỚP CHỐNG ĐƯỜNG VIỀN, MỖI LỚP TRỊ MỘT NGUYÊN NHÂN KHÁC NHAU
=================================================================================================
Đường viền quanh mặt là bệnh kinh điển của mọi bộ phục hồi mặt, và nó có BA nguyên nhân độc lập —
chữa một cái mà bỏ hai cái kia thì vẫn thấy viền:

  1. **CHÊNH MÀU** (nguyên nhân nặng nhất). Mạng dựng lại toàn bộ ảnh 512, nên tông da nó trả về
     lệch nhẹ so với tông thật — đo trên ảnh mẫu là 1–3/255 mỗi kênh. Một bậc 2/255 chạy vòng
     quanh mặt thì mắt người đọc ra ngay là «đã dán». Chữa bằng KHỚP TRUNG BÌNH-ĐỘ LỆCH theo từng
     kênh (AdaIN), đo TRONG vùng mặt của chính ô cắt: kéo tông bản phục hồi về đúng tông ảnh gốc
     trước khi hoà. Sau bước này bậc màu ở biên xuống dưới ngưỡng đo được.
  2. **BIÊN CỨNG.** Mặt nạ là đa giác viền mặt `Face.oval`; cắt thẳng theo nó là một bậc 100%.
     Chữa bằng co vào trong rồi làm mờ Gauss với sigma TỈ LỆ THEO IPD (`_MEM_IPD`), không phải một
     số pixel cố định — cùng lý do mọi tham số của engine này đo bằng IPD: một ngưỡng pixel đúng
     trên ảnh 1600 px sẽ là một vệt loang trên ảnh 8192 px.
  3. **MẤT CHI TIẾT KHI MẶT LỚN HƠN 512.** Ảnh của Đại ca là 45 MP: khuôn mặt ở đó rộng ~2 500 px,
     tức ô cắt bị THU NHỎ 5 lần để vào mạng rồi phóng ngược lại. Dán thẳng là đổi một khuôn mặt
     sắc nét lấy một khuôn mặt 512 phóng to — mềm nhũn, và ranh giới giữa vùng mềm ấy với phần da
     cổ vẫn nét chính là một đường viền. Chữa bằng `_bu_chi_tiet`: cộng lại phần TẦN CAO của ảnh
     GỐC mà lưới 512 không chở nổi (`gốc − làm mờ(gốc)`, sigma suy từ đúng hệ số thu). Trên mặt
     nhỏ (thu < 1 lần, tức mặt bé hơn 512) bước này TẮT — ở đó không có dải tần nào bị mất, và
     cộng thêm là cộng lại nhiễu.

«Cường độ» 0..100 hoà tuyến tính giữa gốc và bản phục hồi. **0 trả về CHÍNH mảng vào, trùng bit** —
thoát trước khi chạm tới bất cứ phép nào; xem `test_face_restore.py`.

=================================================================================================
«PHỤC HỒI CHI TIẾT DA» ĐI CHUNG MỘT LƯỢT SUY DIỄN, KHÔNG PHẢI MỘT MODEL THỨ HAI
=================================================================================================
Hai mục của sổ đăng ký, một đường chạy. Lý do không dựng đường riêng: một lượt mạng tốn 1,15 s và
cái nó trả về là MỘT ảnh mặt đã dựng lại toàn bộ — trong đó phần da chỉ là một vùng của cùng tấm
ấy. Chạy hai lần là trả 2,3 s cho hai lát cắt của cùng một kết quả.

Khác nhau đúng hai điều, và cả hai đều nằm ở MẶT NẠ chứ không ở mạng:
  · **vùng**: da lấy thêm mặt phẳng `skin` của `faceparse.py` — lớp ấy ĐÃ TRỪ SẴN mắt/mày/môi/răng
    (xem bảng đo ở đầu `faceparse.py`), nên «chỉ trong vùng da» là một phép nhân, không phải một
    chuỗi trừ đa giác;
  · **pha yếu**: nhân thêm `_HE_SO_DA` = 0,5. Da là chỗ mạng dễ tay nhất — nó thay lỗ chân lông
    thật bằng lỗ chân lông nó tưởng tượng. Ở mức da thì ta muốn *dọn*, không muốn *thay*.

Hai núm cộng lại bằng `maximum`, KHÔNG phải cộng: chúng chồng lấn (vùng da nằm trong vòng oval), và
cộng là kéo tổng lên quá 1 rồi phải kẹp — tức hai núm ở 60 cho ra đúng kết quả của hai núm ở 100.

Thiếu model `faceparse` thì núm da tự rơi về mặt nạ oval của núm mặt (suy giảm, không hỏng) — cùng
lệ «hỏng thì trả None» mà `faceparse.py`/`segment.py` đã dựng.
"""
from __future__ import annotations

import json
import hashlib
from collections import OrderedDict
import os
import threading
import time
from pathlib import Path
from typing import Callable, Sequence

import cv2
import numpy as np

from . import nha_model
from . import dau_trong_so, ramtran

# ═════════════════════════════════════════════════════════════════════════════════════════════
# KHO TRỌNG SỐ
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: PHẢI TRÙNG TỪNG KÝ TỰ với `KHO_CHUNG` ở `app/src-tauri/src/facerestore.rs` và
#: `app/src/lib/facerestore/model.ts`. Lệch một ký tự thì màn hình báo «đã có model» còn engine
#: đi tìm ở thư mục khác — đúng triệu chứng `sdcpp.rs` đã ghi.
KHO_CHUNG = "/Users/Shared/AI_LIBRARY/SKY_Engine/FaceRestore"

#: Env ép kho — cho test và cho ca chạy engine ngoài vỏ app (không có file cài đặt).
ENV_KHO = "RETOUCH_FACERESTORE_KHO"
#: Env ép execution provider: `cpu` | `coreml`. Vắng = CPU (xem bảng đo ở docstring đầu file).
ENV_EP = "RETOUCH_FACERESTORE_EP"

#: Cài đặt do Rust ghi khi Đại ca đổi/dời kho trong Config Hub. Cạnh `esrgan-settings.json`.
_CAI_DAT = "Library/Application Support/SKY Engine/facerestore-settings.json"

#: MỘT file, khác `upscale.TEN_FILE` (dict theo tỉ lệ) — ở đây không có tỉ lệ nào để chọn.
TEN_FILE = "restoreformer.onnx"
BYTE_FILE = 292_022_041

#: Khổ vào/ra của mạng. Cố định trong chính đồ thị ONNX, không phải một lựa chọn của ta.
KHO_MANG = 512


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


def duong_model() -> Path:
    return kho() / TEN_FILE


def co_model() -> bool:
    """Có trọng số trên đĩa không. HỎI ĐĨA mỗi lần — xem `registry._model_state`."""
    try:
        return duong_model().is_file()
    except OSError:
        return False


# ═════════════════════════════════════════════════════════════════════════════════════════════
# LỖI — CÂU TIẾNG NGƯỜI, KHÔNG PHẢI TRACEBACK
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Kế thừa `RuntimeError` để tầng job của `service.py` (bắt `Exception`, đưa `str(exc)` ra UI) không
# phải thêm một nhánh `except` nào. Cùng hợp đồng `upscale.ThieuTrongSo` / `upscale.QuaTran`.


class ThieuTrongSo(RuntimeError):
    """Chưa tải trọng số. Câu nói rõ tải ở đâu và kho đang tra là kho nào."""


class QuaTran(RuntimeError):
    """Hộp mặt vượt trần RAM. Câu nói rõ ba con số và cách hạ xuống."""


# ═════════════════════════════════════════════════════════════════════════════════════════════
# SESSION — nạp lười, một session, có khoá
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: Số đo TRỌN VẸN trên máy này (04/09/2026) — ms cho MỖI KHUÔN MẶT, không phải mỗi megapixel:
#: khổ vào mạng luôn là 512×512 nên chi phí KHÔNG phụ thuộc khổ ảnh. Đây chính là chỗ nó khác
#: `upscale.MS_MOI_MPX`, và khác theo hướng có lợi: một tấm 45 MP tốn đúng bằng một tấm 2 MP.
MS_MOI_MAT: dict[str, float] = {
    "CPUExecutionProvider": 1_150.0,
    "CoreMLExecutionProvider": 1_150.0,
}
TYPICAL_LOAD_MS = 101.0

#: Lượt chạy gần nhất — cùng hợp đồng `upscale.LAST_MS` / `inpaint_lama.LAST_MS`.
LAST_MS: float = 0.0
LOAD_MS: float = 0.0

_SESSION = None
_HONG = False
_EP_DANG_DUNG: str = ""
#: DẤU của file đã nạp (ASTRA-AUD-006) — xem `dau_trong_so`. Trọng số đổi giữa phiên là chuyện
#: THƯỜNG ở đây (Trung tâm cấu hình tải/dời/xoá được ngay), nên session phải biết nó đang giữ
#: file nào chứ không chỉ biết «đã nạp rồi».
_DAU: dau_trong_so.Dau = dau_trong_so.CHUA_NAP
#: Khoá NẠP — hai luồng cùng dựng một session 292 MB thì một bản bị vứt và RAM đỉnh gấp đôi đúng
#: lúc đông việc nhất. Cùng lý do `inpaint_lama._LOAD_LOCK`.
_KHOA_NAP = threading.Lock()


def _thu_tu_ep() -> list[str]:
    """
    CPU TRƯỚC — ngược `upscale._thu_tu_ep`, và ngược VÌ ĐÃ ĐO (bảng ở docstring đầu file).

    Vẫn giữ danh sách hai phần tử thay vì trả thẳng `["CPU…"]`: nếu một bản onnxruntime sau này
    nới trần `InstanceNormalization` của CoreML thì chỗ phải sửa là MỘT dòng, và bảng đo ngay
    trên đầu file nói rõ phải đo lại cái gì trước khi sửa nó.
    """
    ep = (os.environ.get(ENV_EP) or "").strip().lower()
    if ep == "coreml":
        return ["CoreMLExecutionProvider", "CPUExecutionProvider"]
    if ep == "cpu":
        return ["CPUExecutionProvider"]
    return ["CPUExecutionProvider"]


def _session():
    """
    Session ORT. Nạp lười, nhớ lại, `None` khi thiếu file HOẶC nạp hỏng — người gọi phân biệt
    hai ca ấy bằng `co_model()`, đúng khuôn `upscale._session`.
    """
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
            return None                       # «thiếu file» ≠ «nạp hỏng»; đừng đóng dấu _HONG
        try:
            import onnxruntime as ort
        except Exception:                     # noqa: BLE001 — venv chưa bootstrap
            _HONG = True
            return None
        co = ort.get_available_providers()
        for ep in _thu_tu_ep():
            if ep not in co:
                continue
            try:
                t0 = time.perf_counter()
                so = ort.SessionOptions()
                so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
                s = ort.InferenceSession(str(p), so, providers=[ep])
                LOAD_MS = (time.perf_counter() - t0) * 1000.0
                _SESSION = s
                _EP_DANG_DUNG = ep
                return s
            except Exception:                 # noqa: BLE001 — EP kế tiếp, không giết lượt xuất
                continue
        _HONG = True
        return None


def reset() -> None:
    """
    Quên session và cờ hỏng. Có mặt vì trọng số được TẢI lúc chạy (Config Hub): một tiến trình
    khởi động khi kho còn rỗng sẽ kẹt ở `_HONG` mãi dù file đã về từ lâu. Cùng lý do
    `faceparse.reset()` / `segment.reset()`.
    """
    global _SESSION, _HONG, _DAU, _EP_DANG_DUNG
    with _KHOA_NAP:
        _SESSION = None
        _HONG = False
        _DAU = dau_trong_so.CHUA_NAP
        _EP_DANG_DUNG = ""
        with _INFER_LOCK:
            _INFER_CACHE.clear()


def ep_dang_dung() -> str:
    """`CPUExecutionProvider` / `CoreMLExecutionProvider` / rỗng khi chưa nạp lần nào."""
    return _EP_DANG_DUNG


def loaded() -> bool:
    return _SESSION is not None


def du_bao_ms(so_mat: int) -> float:
    """
    Dự báo THÔ cho UI. Cộng phí nạp khi session chưa có — đúng bài học `inpaint_lama`: hứa 1 giây
    rồi bắt chờ 3 là một lời nói dối người dùng đo được bằng đồng hồ của chính họ.
    """
    ep = ep_dang_dung() or _thu_tu_ep()[0]
    moi = MS_MOI_MAT.get(ep, MS_MOI_MAT["CPUExecutionProvider"])
    return max(0, int(so_mat)) * moi + (0.0 if loaded() else TYPICAL_LOAD_MS)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# TRẦN RAM
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: Byte mỗi pixel của HỘP MẶT trong lúc dán: ảnh gốc float32 3 kênh (12) + bản phục hồi (12) +
#: mặt nạ float32 (4). Đây là con số duy nhất của phép tính trần — mạng thì luôn 512×512 nên nó
#: KHÔNG tham gia: chi phí ấy cố định, không co giãn theo ảnh.
_BYTE_MOI_PIXEL_HOP = 28
#: Phần RAM máy dành cho MỘT hộp mặt. Cùng 10% mà `upscale._PHAN_RAM` đã chọn — hai trần khác
#: nhau cho cùng một loại quyết định là hai con số sẽ lệch nhau lúc ai đó sửa một cái.
_PHAN_RAM = 0.10


def tran_pixel_hop() -> int:
    """
    Trần số pixel của MỘT hộp mặt. Đi hỏi `ramtran` chứ không tự đọc lại RAM — hai chỗ đọc là hai
    chỗ có thể trả hai con số khác nhau cho cùng một máy. RAM không đọc được (0) ⇒ 16 GiB, đúng
    phía an toàn mà `ramtran.gioi_han_phien` đã chọn.
    """
    ram = ramtran.ram_bytes_hieu_luc() or ramtran.NGUONG_16GB
    return int(ram * _PHAN_RAM / _BYTE_MOI_PIXEL_HOP)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# CĂN MẶT
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: Năm mốc chuẩn FFHQ ở khổ 512 — mắt phải · mắt trái · chóp mũi · khoé miệng phải · khoé miệng
#: trái (phải/trái theo MẪU, tức bên có hoành độ nhỏ trong bảng là bên trái KHUNG khi đầu thẳng).
#: Bảng này KHÔNG được hiệu chỉnh: nó là bảng mà chính bộ dữ liệu huấn luyện dùng để căn ảnh, nên
#: sửa nó là đưa mạng ra ngoài phân bố nó đã học.
MOC_CHUAN = np.array([[192.98138, 239.94708],
                      [318.90277, 240.19366],
                      [256.63416, 314.01935],
                      [201.26117, 371.41043],
                      [313.08905, 371.15118]], dtype=np.float32)

#: Chỉ số MediaPipe: chóp mũi, và hai khoé miệng. Mắt lấy từ `Face.eye_r/eye_l` (tâm mống mắt —
#: hai điểm đáng tin nhất trên khuôn mặt, xem `landmarks.py`), không lấy từ đa giác mắt.
_MUI = 1
_KHOE_MIENG = (61, 291)

#: Sigma làm mềm biên mặt nạ, tính bằng PHẦN CỦA IPD. 0,10 ≈ 25 px trên khuôn mặt IPD 256 —
#: đủ dài để mắt không đọc ra bậc, đủ ngắn để không liếm ra tóc và cổ áo.
_MEM_IPD = 0.10
#: Co vòng oval vào trong trước khi làm mềm, cũng theo IPD. Không co thì nửa ngoài của dải mềm
#: nằm NGOÀI mặt và ta hoà bản phục hồi lên tóc — chỗ mạng không được phép chạm.
_CO_IPD = 0.06
#: Pha yếu cho núm DA. Xem khối «PHỤC HỒI CHI TIẾT DA» ở docstring đầu file.
_HE_SO_DA = 0.5
#: Dưới hệ số thu này mới bù tần cao (mặt lớn hơn 512/0,9 ≈ 570 px giữa hai mắt-cằm). Trên nó thì
#: lưới 512 đã chở đủ và cộng thêm là cộng lại nhiễu cảm biến.
_NGUONG_BU = 0.9


def _nam_moc(face) -> np.ndarray:
    """
    Năm mốc của một `landmarks.Face`, ĐÃ bắt cặp đúng thứ tự của `MOC_CHUAN`.

    Bắt cặp qua `to_canonical` chứ không so hoành độ — xem khối «CĂN MẶT VỀ 512» ở đầu file.
    """
    khoe = face.pts[list(_KHOE_MIENG)]
    u = face.to_canonical(khoe)[:, 0]
    trai, phai = (0, 1) if u[0] < u[1] else (1, 0)
    return np.stack([face.eye_r, face.eye_l, face.pts[_MUI],
                     khoe[trai], khoe[phai]]).astype(np.float32)


def _phep_can(face) -> "np.ndarray | None":
    """Ma trận 2×3 đưa khuôn mặt về `MOC_CHUAN`. `None` khi năm mốc suy biến (mặt nghiêng gắt)."""
    src = _nam_moc(face)
    if not np.isfinite(src).all():
        return None
    # LMEDS chứ không RANSAC: chỉ có NĂM điểm, và RANSAC trên năm điểm là bốc thăm. LMEDS dùng
    # trung vị bình phương sai số nên một mốc lệch (khoé miệng bị tóc che) không kéo cả phép căn.
    m, _ = cv2.estimateAffinePartial2D(src, MOC_CHUAN, method=cv2.LMEDS)
    return None if m is None else m.astype(np.float32)


def _he_so_thu(m: np.ndarray) -> float:
    """Hệ số co giãn của phép tương tự — `< 1` nghĩa là ô cắt bị THU NHỎ để vào mạng."""
    return float(np.sqrt(abs(m[0, 0] * m[1, 1] - m[0, 1] * m[1, 0])))


# ═════════════════════════════════════════════════════════════════════════════════════════════
# SUY DIỄN
# ═════════════════════════════════════════════════════════════════════════════════════════════

# Bốn ô 512² float32 (~12 MiB), dùng chung preview/export. Khoá bao gồm session
# thực (không id có thể tái sử dụng) + toàn bộ pixel; không đổi chất lượng suy diễn.
_INFER_CACHE: OrderedDict = OrderedDict()
_INFER_LOCK = threading.Lock()


def _suy_dien(s, bgr512: np.ndarray) -> np.ndarray:
    pixels = np.ascontiguousarray(bgr512, dtype=np.float32)
    key = (s, pixels.shape, hashlib.sha256(pixels.tobytes()).digest())
    with _INFER_LOCK:
        cached = _INFER_CACHE.get(key)
        if cached is not None:
            _INFER_CACHE.move_to_end(key)
            return cached
        result = _suy_dien_that(s, pixels)
        result.setflags(write=False)
        _INFER_CACHE[key] = result
        while len(_INFER_CACHE) > 4:
            _INFER_CACHE.popitem(last=False)
        return result


def _suy_dien_that(s, bgr512: np.ndarray) -> np.ndarray:
    """
    Một lượt mạng. Vào/ra BGR float32 0..1, HWC 512×512.

    THANG VÀO LÀ `[-1, 1]` VÀ KÊNH LÀ RGB — hai điều này không suy được từ file ONNX, chúng là
    quy ước của BasicSR (`img2tensor(bgr2rgb=True)` rồi `normalize(0.5, 0.5)`), và sai một trong
    hai thì ảnh ra vẫn LÀ MỘT KHUÔN MẶT, chỉ là sai màu — tức một lỗi không ném gì cả.
    Đối chứng đo được: đúng quy ước cho PSNR 23,6 dB so ảnh vào; đảo kênh cho 9,6 dB.

    `ascontiguousarray` không phải trang trí: `transpose` trả VIEW và ORT phải copy nó thành
    buffer liền ở tầng C mỗi lượt — với một lô 300 ảnh × 2 mặt thì đó là 600 lần copy thừa.
    """
    x = (np.ascontiguousarray(bgr512[:, :, ::-1].transpose(2, 0, 1)[None]) - 0.5) / 0.5
    y = s.run(["output"], {"input": x.astype(np.float32)})[0][0]
    # `clip(-1, 1)` TRƯỚC khi đổi thang: đầu ra thật đo được nằm trong [-3,6 .. 1,9] — đuôi vượt
    # biên là chỗ mạng «hét», và đổi thang trước rồi mới kẹp cho ra cùng kết quả nhưng đi qua một
    # mảng có giá trị 2,3 mà ai đọc log cũng tưởng là lỗi.
    return np.clip(y.transpose(1, 2, 0), -1.0, 1.0)[:, :, ::-1] * 0.5 + 0.5


def _khop_tong(phuc_hoi: np.ndarray, goc: np.ndarray, trong: np.ndarray) -> np.ndarray:
    """
    Kéo tông bản phục hồi về tông ảnh gốc — khớp TRUNG BÌNH và ĐỘ LỆCH CHUẨN theo từng kênh, đo
    trong `trong` (mặt nạ 0..1 của vùng mặt). Đây là lớp chống-viền số 1, xem docstring đầu file.

    Có TRẦN cho hệ số co giãn (`0,7 .. 1,4`): trên một ô cắt gần như phẳng (mặt bị cháy sáng) độ
    lệch chuẩn của gốc tiến về 0 và tỉ số nổ, biến khớp-tông thành một bộ tăng tương phản. Kẹp là
    chỗ duy nhất của hàm này có một con số không đo được — nó là hàng rào, không phải một tinh
    chỉnh, nên nó rộng.
    """
    w = trong.astype(np.float32)
    tong = float(w.sum())
    if tong < 16.0:                      # gần như không có pixel nào để đo ⇒ đừng đoán
        return phuc_hoi
    out = np.empty_like(phuc_hoi)
    for c in range(3):
        mg = float((goc[:, :, c] * w).sum() / tong)
        mp = float((phuc_hoi[:, :, c] * w).sum() / tong)
        sg = float(np.sqrt(max(((goc[:, :, c] - mg) ** 2 * w).sum() / tong, 1e-8)))
        sp = float(np.sqrt(max(((phuc_hoi[:, :, c] - mp) ** 2 * w).sum() / tong, 1e-8)))
        k = min(max(sg / sp, 0.7), 1.4)
        out[:, :, c] = (phuc_hoi[:, :, c] - mp) * k + mg
    return out


def _bu_chi_tiet(dan: np.ndarray, goc: np.ndarray, he_so: float) -> np.ndarray:
    """
    Cộng lại dải TẦN CAO mà lưới 512 không chở nổi. Lớp chống-viền số 3, xem docstring đầu file.

    `he_so` là hệ số THU của phép căn (`_he_so_thu`); `1/he_so` là số lần ô cắt bị thu nhỏ. Sigma
    của bộ lọc thấp qua đặt ở `0,5 / he_so` pixel ẢNH GỐC — đó là bán kính mà một pixel của lưới
    512 phủ trên ảnh gốc, tức đúng ranh giới giữa «mạng có chở được» và «mạng đã vứt».

    Cộng vào bản ĐÃ DÁN chứ không vào bản 512: phần bù phải đo trên lưới của ảnh gốc, nơi chi tiết
    ấy còn tồn tại.
    """
    if he_so >= _NGUONG_BU:
        return dan
    sigma = 0.5 / max(he_so, 1e-3)
    thap = cv2.GaussianBlur(goc, (0, 0), sigmaX=sigma, sigmaY=sigma)
    return dan + (goc - thap)


def _mem_oval(hop_hw: tuple, oval: np.ndarray, ipd: float) -> np.ndarray:
    """
    Mặt nạ mềm của vòng viền mặt, ở toạ độ HỘP. Lớp chống-viền số 2.

    Co vào trong bằng `erode` với hạt nhân TRÒN (không phải vuông): hạt vuông co bốn góc ít hơn
    bốn cạnh, và trên một hình gần tròn như khuôn mặt thì đó là một vòng dày mỏng không đều —
    thấy được sau khi làm mờ.
    """
    h, w = hop_hw
    m = np.zeros((h, w), np.float32)
    # `fillPoly`, KHÔNG `fillConvexPoly`: viền mặt của `landmarks._resample_closed` là đường bao
    # THẬT (140 điểm nội suy theo topology), và nó LÕM ở hai hõm thái dương. `fillConvexPoly` trên
    # một đa giác lõm không báo lỗi — nó chỉ tô sai, và tô THÊM ra ngoài đúng chỗ có tóc.
    cv2.fillPoly(m, [np.round(oval).astype(np.int32)], 1.0, lineType=cv2.LINE_AA)
    co = max(1, int(round(_CO_IPD * ipd)))
    nhan = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * co + 1, 2 * co + 1))
    m = cv2.erode(m, nhan)
    sigma = max(1.0, _MEM_IPD * ipd)
    return cv2.GaussianBlur(m, (0, 0), sigmaX=sigma, sigmaY=sigma)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# CỬA CHÍNH
# ═════════════════════════════════════════════════════════════════════════════════════════════

@nha_model.dung("face_restore")
def phuc_hoi(bgr: np.ndarray, faces: Sequence, *,
             cuong_do_mat: float = 0.0, cuong_do_da: float = 0.0,
             da_alpha: "np.ndarray | None" = None,
             moc: Callable[[int, int], None] | None = None) -> np.ndarray:
    """
    Phục hồi chi tiết cho MỌI khuôn mặt trong `bgr` (float32 0..1, HWC 3 kênh, khổ bất kỳ).

    `faces`         danh sách `landmarks.Face` ở ĐÚNG khổ của `bgr` (đã `Face.scaled` nếu cần).
    `cuong_do_mat`  0..100 — hoà toàn khuôn mặt.
    `cuong_do_da`   0..100 — chỉ trong vùng da, và pha yếu hơn (`_HE_SO_DA`).
    `da_alpha`      mặt nạ DA 0..1 ở khổ của `bgr` (từ `faceparse`). `None` ⇒ núm da dùng chung
                    mặt nạ oval — suy giảm, không hỏng.
    `moc(i, n)`     gọi SAU MỖI MẶT xong: điểm cắm tiến độ **và** huỷ. **Ngoại lệ từ `moc` CỐ Ý
                    không bị nuốt** — đó là cách `pipeline._bao` ném `Cancelled` xuyên qua đây.

    Trả MẢNG MỚI khi có việc; trả CHÍNH `bgr` (trùng bit, không copy) khi không có việc gì —
    hai núm ở 0, không có mặt nào, hoặc mọi khuôn mặt đều suy biến.

    Huỷ giữa chừng không để lại gì trên đĩa: hàm này không chạm đĩa. File chỉ được đặt chỗ ở
    `pipeline._dat_cho_xuat`, tức là SAU.
    """
    s_mat = float(np.clip(cuong_do_mat, 0.0, 100.0)) / 100.0
    s_da = float(np.clip(cuong_do_da, 0.0, 100.0)) / 100.0 * _HE_SO_DA
    # ── CỬA TRÙNG BIT ────────────────────────────────────────────────────────────────────
    # Thoát TRƯỚC mọi phép, kể cả trước `co_model()`: một preset không bật núm nào không được
    # phép hỏi đĩa, và càng không được phép ném `ThieuTrongSo`. Đây là điều kiện để 100% lô cũ
    # chạy qua bản mới mà file ra trùng byte — xem `test_face_restore.py`.
    if (s_mat <= 0.0 and s_da <= 0.0) or not faces:
        return bgr
    if bgr.ndim != 3 or bgr.shape[2] != 3:
        raise ValueError(f"face_restore: cần ảnh 3 kênh HWC, nhận {bgr.shape}")

    s = _session()
    if s is None:
        if not co_model():
            raise ThieuTrongSo(
                f"Chưa có trọng số phục hồi chi tiết ({TEN_FILE}). Mở Trung tâm cấu hình › "
                f"Retouch › Phục hồi chi tiết rồi bấm «Tải về» (khoảng 292 MB). "
                f"Kho đang tra: {kho()}")
        raise ThieuTrongSo(
            f"Không nạp được trọng số phục hồi chi tiết: {duong_model()} có trên đĩa nhưng ONNX "
            f"Runtime từ chối. Xoá rồi tải lại trong Trung tâm cấu hình.")

    global LAST_MS
    t0 = time.perf_counter()
    H, W = bgr.shape[:2]
    ra = None                                 # cấp phát LƯỜI: mặt suy biến hết ⇒ trả bgr trùng bit
    n = len(faces)
    tran = tran_pixel_hop()

    for i, face in enumerate(faces):
        m = _phep_can(face)
        if m is None:
            if moc is not None:
                moc(i + 1, n)
            continue

        k = _he_so_thu(m)

        # ── HAI HỘP, KHÔNG PHẢI MỘT — VÀ ĐÂY LÀ CHỖ BẢN ĐẦU ĐÃ SAI ───────────────────────
        # Bản đầu dùng MỘT hộp = viền mặt + lề mềm, cho cả lượt cắt vào mạng lẫn lượt dán ra.
        # Nó HỎNG, và hỏng thầm lặng ở ảnh này thì nhẹ, ở ảnh kia thì tan nát: cửa sổ căn 512 của
        # FFHQ RỘNG HƠN NHIỀU so với vòng oval — nó ôm cả trán, cằm và một vành phông quanh đầu,
        # vì đó là khung mà mạng được huấn luyện để nhìn. Cắt từ một hộp bé hơn cửa sổ ấy thì
        # `BORDER_REPLICATE` bơm những HÀNG PIXEL CUỐI CÙNG kéo dài vào phần thiếu, và mạng dựng
        # kết cấu trên các vệt kéo ấy. Đo được trên `bench/corpus/images/ffhq`: mốc khuôn mặt sau
        # phục hồi lệch tới **41% IPD** ở ảnh xấu nhất (`01757.png` — ảnh ra là những dải màu vắt
        # ngang trán), và ngay ảnh «trông ổn» cũng có một vệt lạ trên trán.
        #
        #   HỘP VÀO  = DẤU CHÂN của ô 512 chiếu ngược về ảnh — đúng bằng thứ mạng cần thấy.
        #   HỘP RA   = viền mặt + lề mềm — đúng bằng thứ ta được phép ghi đè.
        #
        # Chúng khác nhau tới vài lần diện tích, và tách ra là được cả hai: mạng nhìn đủ, còn
        # phép dán vẫn chỉ cấp phát trên vùng nó thật sự chạm. Hộp vào chỉ CẮT (một lát mảng) rồi
        # THU ngay xuống 512 — nó không sống lâu.
        nghich_khung = cv2.invertAffineTransform(m)
        goc4 = cv2.transform(
            np.array([[[0, 0], [KHO_MANG, 0], [KHO_MANG, KHO_MANG], [0, KHO_MANG]]], np.float32),
            nghich_khung)[0]
        vx0 = max(0, int(np.floor(goc4[:, 0].min())))
        vy0 = max(0, int(np.floor(goc4[:, 1].min())))
        vx1 = min(W, int(np.ceil(goc4[:, 0].max())) + 1)
        vy1 = min(H, int(np.ceil(goc4[:, 1].max())) + 1)

        le = int(round((_MEM_IPD * 3 + _CO_IPD) * face.ipd)) + 2
        x0, y0, x1, y1 = face.bbox()
        x0, y0 = max(0, x0 - le), max(0, y0 - le)
        x1, y1 = min(W, x1 + le), min(H, y1 + le)
        if x1 - x0 < 8 or y1 - y0 < 8 or vx1 - vx0 < 8 or vy1 - vy0 < 8:
            if moc is not None:
                moc(i + 1, n)
            continue
        # Trần đo trên HỘP VÀO: nó là mảng lớn nhất của cả lượt (hộp ra nằm gọn trong nó).
        px = (vx1 - vx0) * (vy1 - vy0)
        if px > tran:
            raise QuaTran(
                f"Hộp khuôn mặt {vx1 - vx0}×{vy1 - vy0} ({px / 1e6:.0f} triệu điểm ảnh) vượt "
                f"trần {tran / 1e6:.0f} triệu của máy "
                f"{ramtran.che_do_gb(ramtran.ram_bytes_hieu_luc())} GB. "
                f"Hạ «Khổ ảnh» trong hộp thoại Xuất rồi thử lại.")

        nguon = ra if ra is not None else bgr
        goc = np.ascontiguousarray(nguon[y0:y1, x0:x1], dtype=np.float32)

        # ── CĂN VỀ 512 ───────────────────────────────────────────────────────────────────
        # THU BẰNG `INTER_AREA` TRƯỚC, WARP SAU. `warpAffine` không có `INTER_AREA`, và thu 5 lần
        # bằng `INTER_LINEAR` là lấy mẫu điểm trên một lưới thưa — răng cưa đi thẳng vào mạng, và
        # mạng đọc răng cưa thành kết cấu. Bản đầu chữa bằng một lượt Gauss trước warp; `INTER_AREA`
        # vừa đúng hơn (trung bình đủ ô, không phải xấp xỉ Gauss) vừa rẻ hơn nhiều — nó thu mảng
        # 20 MP xuống 512² TRƯỚC khi warp thay vì warp trên 20 MP.
        vao = np.ascontiguousarray(nguon[vy0:vy1, vx0:vx1], dtype=np.float32)
        if k < 0.9:
            rw = max(1, int(round((vx1 - vx0) * k)))
            rh = max(1, int(round((vy1 - vy0) * k)))
            # Hệ số THẬT sau khi làm tròn về pixel nguyên — dùng con số này, không dùng `k`:
            # lệch nửa pixel ở đây là lệch nửa pixel trên toàn phép căn.
            scx, scy = rw / (vx1 - vx0), rh / (vy1 - vy0)
            vao = cv2.resize(vao, (rw, rh), interpolation=cv2.INTER_AREA)
        else:
            scx = scy = 1.0
        # p_anh = (vx0, vy0) + p_thu / sc  ⇒  M2 = [A/sc | A·(vx0, vy0) + b]
        mv = np.array([[m[0, 0] / scx, m[0, 1] / scy, m[0, 0] * vx0 + m[0, 1] * vy0 + m[0, 2]],
                       [m[1, 0] / scx, m[1, 1] / scy, m[1, 0] * vx0 + m[1, 1] * vy0 + m[1, 2]]],
                      np.float32)
        cat = cv2.warpAffine(vao, mv, (KHO_MANG, KHO_MANG), flags=cv2.INTER_LINEAR,
                             borderMode=cv2.BORDER_REPLICATE)
        del vao                                # 20 MP float32 — thả ngay, đừng giữ qua lượt mạng

        # `mh` = phép căn tính ở toạ độ HỘP RA, cho lượt dán ngược.
        mh = np.array([[m[0, 0], m[0, 1], m[0, 0] * x0 + m[0, 1] * y0 + m[0, 2]],
                       [m[1, 0], m[1, 1], m[1, 0] * x0 + m[1, 1] * y0 + m[1, 2]]], np.float32)

        moi = _suy_dien(s, np.clip(cat, 0.0, 1.0))

        # ── KHỚP TÔNG NGAY TRÊN LƯỚI 512 ─────────────────────────────────────────────────
        # Đo trên lưới của mạng chứ không sau khi dán: ở đây hai ảnh cùng khổ, cùng phép căn, nên
        # phép so là so đúng pixel với pixel. Vùng đo là một elip nội tiếp ô 512 — nó phủ khuôn
        # mặt và loại bốn góc (tóc, phông, cổ áo), tức đo tông DA chứ không đo tông cả bức.
        do = np.zeros((KHO_MANG, KHO_MANG), np.float32)
        cv2.ellipse(do, (KHO_MANG // 2, int(KHO_MANG * 0.55)),
                    (int(KHO_MANG * 0.33), int(KHO_MANG * 0.40)), 0, 0, 360, 1.0, -1)
        moi = _khop_tong(moi, np.clip(cat, 0.0, 1.0), do)

        # ── DÁN NGƯỢC ────────────────────────────────────────────────────────────────────
        nghich = cv2.invertAffineTransform(mh)
        dan = cv2.warpAffine(moi, nghich, (x1 - x0, y1 - y0), flags=cv2.INTER_LANCZOS4,
                             borderMode=cv2.BORDER_REPLICATE)
        dan = _bu_chi_tiet(dan, goc, k)
        np.clip(dan, 0.0, 1.0, out=dan)

        # ── MẶT NẠ ───────────────────────────────────────────────────────────────────────
        oval = face.oval - np.array([x0, y0], np.float32)
        mem = _mem_oval((y1 - y0, x1 - x0), oval, face.ipd)
        w = mem * s_mat
        if s_da > 0.0:
            if da_alpha is not None:
                w = np.maximum(w, mem * da_alpha[y0:y1, x0:x1] * s_da)
            else:
                w = np.maximum(w, mem * s_da)
        if float(w.max()) <= 0.0:
            if moc is not None:
                moc(i + 1, n)
            continue

        # CẤP PHÁT Ở ĐÂY, không phải đầu hàm: mọi nhánh «bỏ qua mặt này» ở trên đều `continue`
        # trước chỗ này, nên một ảnh mà mọi khuôn mặt đều suy biến vẫn trả `bgr` TRÙNG BIT thay vì
        # trả một bản sao bằng nhau — hai thứ đó khác nhau ở chính bài kiểm không-đổi-gì.
        # `goc` KHÔNG cần lấy lại từ `ra`: nó đã chép đúng những pixel ấy từ `nguon` ở trên.
        if ra is None:
            ra = np.array(bgr, dtype=np.float32, copy=True)
        w3 = w[:, :, None]
        ra[y0:y1, x0:x1] = goc * (1.0 - w3) + dan * w3

        if moc is not None:
            moc(i + 1, n)                     # ngoại lệ đi thẳng lên — xem docstring

    LAST_MS = (time.perf_counter() - t0) * 1000.0
    return bgr if ra is None else ra


def trang_thai() -> dict:
    """Bản khai trạng thái để chẩn đoán (test, dòng lệnh) — mọi trường ĐO lúc hỏi, không nhớ từ lần
    trước. Không route HTTP nào phơi nó: app hỏi kho trọng số qua tầng Rust (`facerestore.rs`)."""
    co = co_model()
    return {
        "sanSang": co,
        "kho": str(kho()),
        "file": TEN_FILE,
        "byte": BYTE_FILE,
        "thieu": [] if co else [TEN_FILE],
        "ep": ep_dang_dung(),
        "epUuTien": _thu_tu_ep()[0],
        "tranPixelHop": tran_pixel_hop(),
        "msMoiMat": MS_MOI_MAT.get(ep_dang_dung() or _thu_tu_ep()[0],
                                   MS_MOI_MAT["CPUExecutionProvider"]),
        "napMs": TYPICAL_LOAD_MS,
        "khoMang": KHO_MANG,
        "heSoDa": _HE_SO_DA,
    }


__all__ = [
    "KHO_CHUNG", "TEN_FILE", "BYTE_FILE", "KHO_MANG", "MOC_CHUAN",
    "MS_MOI_MAT", "TYPICAL_LOAD_MS", "LAST_MS", "LOAD_MS",
    "ThieuTrongSo", "QuaTran",
    "kho", "duong_model", "co_model", "reset", "ep_dang_dung", "loaded",
    "du_bao_ms", "tran_pixel_hop", "phuc_hoi", "trang_thai",
]


# Vào sổ nhả-khi-rảnh (HM-AI-13) — dùng lại `reset()` sẵn có, xem `nha_model.py`.
nha_model.khai("face_restore", reset, loaded)
