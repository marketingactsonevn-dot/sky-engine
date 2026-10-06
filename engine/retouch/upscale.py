# -*- coding: utf-8 -*-
"""
PHÓNG TO ẢNH BẰNG AI — Real-ESRGAN (RRDBNet) chạy ONNX Runtime, theo Ô.

=================================================================================================
VÌ SAO TỒN TẠI, VÀ VÌ SAO KHÔNG PHẢI `cv2.resize`
=================================================================================================
Nhóm 14/23 của Trung tâm cấu hình (`registry.py`, id `upscaler`) đứng `pending` từ đầu. Việc nó
giải là việc `INTER_CUBIC`/`INTER_LANCZOS4` KHÔNG giải được: nội suy chỉ trải lại đúng lượng
thông tin đang có ra một lưới lớn hơn — mép tóc, mi, đường viền môi nở ra thành dải mờ. Real-ESRGAN
DỰNG LẠI kết cấu: nó được huấn luyện trên cặp (ảnh xuống cấp → ảnh gốc) nên đầu ra có chi tiết mà
đầu vào không mang. Đó là hai việc khác nhau, không phải hai mức của một việc.

=================================================================================================
BÀI HỌC «LAMA CHẬM 3,4 LẦN TRÊN COREML» — ĐÃ ĐO LẠI, VÀ Ở ĐÂY NÓ NGƯỢC
=================================================================================================
Chính `registry.py` đã ghi sẵn lời cảnh báo cho nhóm này: *«LaMa chạy trên CoreML CHẬM hơn 3,4 lần
so với CPU — nên bộ nâng ảnh phải đo trên máy thật trước khi chọn, đừng tin nhãn tăng tốc phần
cứng»*. Đo 04/09/2026 trên chính máy này (Apple Silicon, onnxruntime 1.19.2, `real_esrgan_x4.onnx`):

    ô 128×128     CPU    981 ms      CoreML   118 ms      →  CoreML nhanh gấp  8,3
    ô 192×192     CPU  2 349 ms      CoreML   219 ms      →  CoreML nhanh gấp 10,7
    ô 256×256     CPU  4 608 ms      CoreML   454 ms      →  CoreML nhanh gấp 10,2
    nạp session   CPU     90 ms      CoreML 1 445 ms

CoreML THẮNG ĐẬM ở đây, ngược hẳn LaMa — và ONNX Runtime nói thẳng vì sao, bằng đúng con số mà
`inpaint_lama.py` đã trích cho phía thua:

    LaMa           : «partitions supported by CoreML: 621 / nodes in the graph: 7956»
    Real-ESRGAN    : «partitions supported by CoreML:   3 / nodes in the graph: 1024» (1022 chạy được)

621 mảnh nghĩa là đồ thị bị băm vụn và phí chuyển dữ liệu CPU↔ANE ăn hết phần thắng; 3 mảnh nghĩa
là gần như cả mạng chạy liền một hơi trên phần cứng. Nên lời cảnh báo trong sổ đăng ký KHÔNG bị
bác bỏ — nó được thi hành đúng như đã viết: **đo trước, rồi mới chọn**. Kết luận của lượt đo này
là chọn CoreML, và đó là kết luận của MỘT MODEL cụ thể, không phải một quy tắc chung.

Vẫn giữ đường lui: `RETOUCH_ESRGAN_EP=cpu` ép CPU, và mọi lỗi dựng session CoreML tự rơi về CPU.

=================================================================================================
VÌ SAO CHẠY THEO Ô — VÀ VÌ SAO MỌI Ô CÙNG MỘT KHỔ
=================================================================================================
Ảnh của Đại ca là 8192×5464 (44,8 MP). Đưa nguyên khung vào mạng là cấp phát activation cho 44,8
triệu pixel × 64 kênh — nổ RAM trước khi kịp ra một pixel nào. Nên: chia ô, đúng khuôn
`inpaint_lama.inpaint_lon_vao` đã trả giá để dựng.

Hai khác biệt so với LaMa, cả hai đều có lý do riêng:

  1. **Không hoà biên bằng ramp, mà CẮT PHẦN LỀ.** LaMa vá vào một mask nên biên phải hoà mềm;
     ở đây mỗi ô lõi được tính từ một cửa sổ RỘNG HƠN rồi ta VỨT phần lề — lề chính là vùng
     ngữ cảnh mà mạng cần để đoán đúng, và khi đã có đủ ngữ cảnh thì lõi của hai ô cạnh nhau
     đã gần trùng với bản chạy toàn khung. Đo 04/09 trên ảnh thật (`mat_demo.jpg`, so với bản
     chạy MỘT LƯỢT toàn khung — xem `tests/test_upscale.py`):

         ô 128 · lề  0 px   bước nhảy thừa tại đường nối 77,3/255   ← ĐƯỜNG NỐI THẤY RÕ
         ô 128 · lề 32 px   bước nhảy thừa                 1,1/255   ·   PSNR 75,2 dB   ← chọn

     «Bước nhảy thừa» = chênh lệch giữa độ nhảy ngang tại đúng cột đường nối và độ nhảy tại
     CÙNG cột trên bản toàn khung. Đo thô (chỉ nhìn độ nhảy) là đo nhầm chi tiết thật của ảnh
     thành đường nối — một ngưỡng dựng trên phép đo ấy sẽ xanh trên ảnh phẳng và đỏ trên ảnh nét.

  2. **MỌI lượt suy diễn có CÙNG khổ vào** `(TILE + 2·LE)²`, kể cả ô rìa — nhưng bằng cách
     TRƯỢT cửa sổ vào trong, KHÔNG đệm gương. Khổ cố định là điều kiện để CoreML không **biên
     dịch lại đồ thị theo từng khổ vào mới** (một lưới 8192×5464 có 3 khổ ô khác nhau ⇒ ba lần
     trả 1,4 giây giữa lô). Còn việc chọn «trượt» thay vì «đệm» là một lượt sửa CÓ SỐ ĐO: bản
     đệm gương cho PSNR 44,9 dB trong khi đường nối bên trong đã sạch (7,4/255) — thủ phạm là
     RÌA, nơi mạng dựng kết cấu theo pixel phản chiếu mà nó chưa từng thấy. Trượt cửa sổ vào
     trong đưa con số ấy lên **75,2 dB** và bước nhảy thừa xuống **1,1/255**. Chi tiết ở chính
     khối chú thích tại vòng ô của `nang_anh`.

=================================================================================================
TRẦN RAM — TỪ CHỐI CÓ LỜI, KHÔNG PHẢI SẬP MÁY
=================================================================================================
SeedVR2 đã dạy repo này một lần (xem `sdcpp.rs`, hằng `KHO_TOI_DA`): vượt ngưỡng RAM là **sập cả
app**, không phải một câu lỗi đỏ. Ảnh ra ×4 của một tấm 44,8 MP là 716 MP — 8,6 GB chỉ riêng mảng
float32, trên một máy mà đường xuất đã đo đỉnh RSS ~7,5 GB/ảnh.

Nên `tran_pixel_ra()` đi hỏi `ramtran` (đã có, đọc `hw.memsize` một lần lúc boot) và lấy **10% RAM
máy cho mảng float32 đầu ra** — 12 byte/pixel:

    16 GiB ⇒ 143 MP        32 GiB ⇒ 286 MP        64 GiB ⇒ 573 MP

Vượt trần thì `nang_anh` NÉM `QuaTran` kèm ba con số (khổ vào, khổ ra, trần) — người dùng đọc ra
được phải làm gì (hạ «Khổ ảnh» trong hộp thoại Xuất trước, rồi mới phóng to). KHÔNG tự hạ tỉ lệ
giúp: tự đổi ×4 thành ×2 là giao một file khác cái đã hứa trên màn hình.

Thứ tự trên đường xuất cũng là một phần của lưới này: `render_file` chạy `_fit_export` (thu về
«Khổ ảnh» đã chọn) TRƯỚC rồi mới phóng to. Nên «Vừa 2560 px + ×4» = 10 240 px ≈ 70 MP — trong
trần; chỉ «Chất lượng đầy đủ + ×4» mới chạm trần, và đó đúng là ca phải nói ra.

=================================================================================================
TRỌNG SỐ NẰM NGOÀI BẢN CÀI — CÙNG ĐƯỜNG VỚI FLUX, KHÔNG PHẢI CÙNG ĐƯỜNG VỚI LAMA
=================================================================================================
Sáu model trong `engine/models/` đi theo bản cài (636 MB, `dong-goi-engine.sh` chép nguyên). Hai
file này thì KHÔNG: chúng nằm ở kho chung `/Users/Shared/AI_LIBRARY/SKY_Engine/ESRGAN` và được TẢI
qua Trung tâm cấu hình, y hệt FLUX.2 và MiniMax. Ba lý do:

  · phóng to là tính năng CHỌN, không phải điều kiện để app chạy — bắt mọi người tải thêm 128 MB
    trong DMG cho một nút họ có thể không bao giờ bấm là sai phía;
  · kho chung nằm ngoài `.app` nên một lần cập nhật app không tải lại 128 MB;
  · đã có sẵn đường tải·xoá·dời·kiểm SHA-256 (`app/src-tauri/src/esrgan.rs`) — dựng đường thứ hai
    là hai chỗ để sửa.

Kho hiệu lực: `RETOUCH_ESRGAN_KHO` (env, cho test) → `esrgan-settings.json` (Đại ca chọn trong
Config Hub, do Rust ghi) → `KHO_CHUNG`. **Ba chuỗi `KHO_CHUNG` ở ba tầng (đây · `esrgan.rs` ·
`lib/esrgan/model.ts`) phải trùng từng ký tự** — lệch một ký tự thì màn hình báo «đã có model»
còn engine đi tìm ở thư mục khác, đúng triệu chứng `sdcpp.rs` đã ghi.

XUẤT XỨ TRỌNG SỐ, nói thẳng vì nó không phải nguồn hiển nhiên: `xinntao/Real-ESRGAN` (nguồn gốc,
BSD-3-Clause) chỉ phát hành `.pth` — định dạng pickle của PyTorch, mà venv này CỐ Ý không có torch
(`bootstrap.py`: *«KHÔNG cài torch: model đã được chuyển sang .onnx một lần… app chỉ cần runtime»*).
Nên dùng bản ONNX xuất 1:1 từ đúng hai file `.pth` ấy: `SceneWorks/real-esrgan-onnx` trên Hugging
Face, BSD-3-Clause, opset 17, khổ vào động — cùng lệ với LaMa của repo này (bản `Carve/LaMa-ONNX`,
cũng là một bản xuất lại của bên thứ ba). SHA-256 ghim ở `esrgan.rs` và đã kiểm khớp lúc tải.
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

#: PHẢI TRÙNG TỪNG KÝ TỰ với `KHO_CHUNG` ở `app/src-tauri/src/esrgan.rs` và
#: `app/src/lib/esrgan/model.ts`. Xem khối cuối docstring đầu file.
KHO_CHUNG = "/Users/Shared/AI_LIBRARY/SKY_Engine/ESRGAN"

#: Env ép kho — dành cho test và cho ca chạy engine ngoài vỏ app (không có file cài đặt).
ENV_KHO = "RETOUCH_ESRGAN_KHO"
#: Env ép execution provider: `cpu` | `coreml`. Vắng = tự chọn (CoreML trước, xem docstring).
ENV_EP = "RETOUCH_ESRGAN_EP"

#: Cài đặt do Rust ghi khi Đại ca đổi/dời kho trong Config Hub. Cạnh `sdcpp-settings.json`.
_CAI_DAT = "Library/Application Support/SKY Engine/esrgan-settings.json"

#: Tỉ lệ ⇢ tên file trọng số. Đây là TOÀN BỘ danh sách hợp lệ — `nang_anh` từ chối mọi tỉ lệ khác
#: thay vì ghép ×2 hai lần: ghép hai lượt là nhân đôi ảo giác của mạng, và không ai duyệt kết quả ấy.
TEN_FILE: dict[int, str] = {
    2: "real_esrgan_x2.onnx",
    4: "real_esrgan_x4.onnx",
}
TY_LE_HOP_LE = tuple(sorted(TEN_FILE))


def kho() -> Path:
    """Kho trọng số ĐANG hiệu lực. Một cửa duy nhất — mọi chỗ hỏi đường model đều qua đây."""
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


def duong_model(ty_le: int) -> Path:
    return kho() / TEN_FILE[ty_le]


def co_model(ty_le: int) -> bool:
    """Có file trọng số của tỉ lệ này trên đĩa không. HỎI ĐĨA mỗi lần — xem `registry._model_state`."""
    if ty_le not in TEN_FILE:
        return False
    try:
        return duong_model(ty_le).is_file()
    except OSError:
        return False


def ty_le_san_sang() -> list[int]:
    """Những tỉ lệ đang có trọng số. UI dùng để bật/tắt nút ×2/×4 — không vẽ nút giả."""
    return [s for s in TY_LE_HOP_LE if co_model(s)]


# ═════════════════════════════════════════════════════════════════════════════════════════════
# LỖI — CÂU TIẾNG NGƯỜI, KHÔNG PHẢI TRACEBACK
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Hai lỗi này là hai LỜI NHẮN, không phải hai sự cố: người dùng đọc xong biết phải làm gì tiếp.
# Chúng kế thừa `RuntimeError` để tầng job của `service.py` đã bắt sẵn (nó bắt `Exception` rồi
# đưa `str(exc)` ra UI) — nghĩa là không tầng nào phải thêm một nhánh `except` mới cho chúng.


class ThieuTrongSo(RuntimeError):
    """Chưa tải trọng số. Câu nói rõ tỉ lệ nào thiếu và tải ở đâu."""


class QuaTran(RuntimeError):
    """Khổ ra vượt trần RAM. Câu nói rõ ba con số và cách hạ xuống."""


# ═════════════════════════════════════════════════════════════════════════════════════════════
# SESSION — nạp lười, một session cho một tỉ lệ, có khoá
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: Cạnh Ô LÕI và bề rộng LỀ ngữ cảnh (px ảnh VÀO). Cửa sổ suy diễn = 256 + 2×32 = 320.
#: Xem bảng đo ở docstring đầu file cho lý do chọn 32; 256 là chỗ CoreML còn ~454 ms/ô mà số ô
#: trên ảnh 45 MP vẫn ở mức đếm được (≈ 690 ô), chứ không phải một con số tròn cho đẹp.
TILE = 256
LE = 32

#: Số đo TRỌN VẸN trên máy này (04/09/2026, `mat_demo.jpg` và `demo_train_10`) — UI dùng để dự báo
#: TRƯỚC khi bấm, y như `inpaint_lama.TYPICAL_MS`. Đơn vị: ms cho MỖI MEGAPIXEL ẢNH VÀO.
#:
#: ĐÂY LÀ SỐ ĐO ĐẦU-CUỐI, không phải số đo một ô nhân lên: cửa sổ 320² cho một lõi 256² là 1,56 lần
#: diện tích, và ô rìa còn đệm thêm — bảng «ms mỗi ô» ở docstring đầu file KHÔNG quy đổi thẳng ra
#: được. Bản đầu của hằng này đã ghi 6 900 (số ô ×4 quy đổi) và nó hụt gần một nửa.
#:
#: ×4 ĐẮT GẤP HƠN 4 LẦN ×2 dù cùng số ô: mạng x4 có thêm hai tầng nội suy-rồi-tích-chập ở đuôi,
#: chạy trên lưới đã ×2 rồi ×4. Nên hai tỉ lệ phải có hai con số — một hằng chung là hứa 3 giây
#: rồi bắt chờ 12.
MS_MOI_MPX: dict[str, dict[int, float]] = {
    "CoreMLExecutionProvider": {2: 3_000.0, 4: 12_500.0},
    "CPUExecutionProvider": {2: 36_500.0, 4: 172_000.0},
}
TYPICAL_LOAD_MS = 1_445.0

#: Lượt chạy gần nhất — cùng hợp đồng `inpaint_lama.LAST_MS`.
LAST_MS: float = 0.0
LOAD_MS: float = 0.0

_SESSIONS: dict[int, object] = {}
_HONG: set[int] = set()
_EP_DANG_DUNG: str = ""
#: DẤU của file đã nạp, THEO TỈ LỆ (ASTRA-AUD-006) — xem `dau_trong_so`. Phải theo tỉ lệ vì
#: ×2 và ×4 là HAI file trong cùng một kho: Đại ca thay file ×4 không được kéo ×2 nạp lại theo.
_DAU: dict[int, dau_trong_so.Dau] = {}
#: Khoá NẠP — cùng lý do `inpaint_lama._LOAD_LOCK`: hai luồng cùng dựng một session 64 MB thì
#: một bản bị vứt và RAM đỉnh gấp đôi đúng lúc đông việc nhất.
_KHOA_NAP = threading.Lock()


def _thu_tu_ep() -> list[str]:
    """CoreML trước, CPU sau — trừ khi env ép. Xem bảng đo ở docstring đầu file."""
    ep = (os.environ.get(ENV_EP) or "").strip().lower()
    if ep == "cpu":
        return ["CPUExecutionProvider"]
    if ep == "coreml":
        return ["CoreMLExecutionProvider"]
    return ["CoreMLExecutionProvider", "CPUExecutionProvider"]


def _session(ty_le: int):
    """
    Session ORT của một tỉ lệ. Nạp lười, nhớ lại, và **rơi về CPU khi CoreML dựng không nổi**.

    Rơi về CPU chứ không ném: một máy/bản macOS mà CoreML EP không dựng được vẫn phóng to được,
    chỉ chậm hơn 10 lần — và UI đọc `ep_dang_dung()` để nói ra điều đó thay vì im lặng chậm.
    """
    global LOAD_MS, _EP_DANG_DUNG
    s = _SESSIONS.get(ty_le)
    if s is not None or ty_le in _HONG:
        if dau_trong_so.dau(duong_model(ty_le)) == _DAU.get(ty_le, dau_trong_so.CHUA_NAP):
            return s
        reset(ty_le)     # trọng số đã đổi/xoá ⇒ quên session VÀ cờ hỏng, rồi nạp lại bên dưới
    with _KHOA_NAP:
        s = _SESSIONS.get(ty_le)
        if s is not None or ty_le in _HONG:
            return s
        p = duong_model(ty_le)
        _DAU[ty_le] = dau_trong_so.dau(p)
        if not p.is_file():
            return None                       # người gọi phân biệt «thiếu file» với «nạp hỏng»
        import onnxruntime as ort
        co = ort.get_available_providers()
        for ep in _thu_tu_ep():
            if ep not in co:
                continue
            try:
                t0 = time.perf_counter()
                s = ort.InferenceSession(str(p), providers=[ep])
                LOAD_MS = (time.perf_counter() - t0) * 1000.0
                _SESSIONS[ty_le] = s
                _EP_DANG_DUNG = ep
                return s
            except Exception:                 # noqa: BLE001 — EP kế tiếp, không giết lượt xuất
                continue
        _HONG.add(ty_le)
        return None


def reset(ty_le: int | None = None) -> None:
    """Thả phiên + cờ hỏng của MỘT tỉ lệ (hoặc tất cả khi `None`), để lượt sau nạp lại.

    Cùng hợp đồng `face_restore.reset()` / `ground.reset()`. Trước 06/09 mô đun này KHÔNG có
    cửa nào để quên một lần nạp hỏng — `_HONG` là một `set` chỉ lớn lên, nên một lần ORT từ
    chối file ×4 là mất nút ×4 tới khi mở lại app, kể cả sau khi Đại ca tải lại đúng file."""
    global _EP_DANG_DUNG
    with _KHOA_NAP:
        for t in ([ty_le] if ty_le is not None else list(TY_LE_HOP_LE)):
            _SESSIONS.pop(t, None)
            _HONG.discard(t)
            _DAU.pop(t, None)
        if not _SESSIONS:
            _EP_DANG_DUNG = ""


def ep_dang_dung() -> str:
    """`CoreMLExecutionProvider` / `CPUExecutionProvider` / rỗng khi chưa nạp lần nào."""
    return _EP_DANG_DUNG


def loaded(ty_le: int) -> bool:
    return ty_le in _SESSIONS


def du_bao_ms(px_vao: int, ty_le: int = 4) -> float:
    """
    Dự báo THÔ cho UI, tính trên khổ VÀO. Cộng phí nạp khi session chưa có — đúng bài học
    `inpaint_lama`: hứa 2 giây rồi bắt chờ 5 giây là một lời nói dối người dùng đo được bằng
    đồng hồ của chính họ.
    """
    ep = ep_dang_dung() or _thu_tu_ep()[0]
    bang = MS_MOI_MPX.get(ep) or MS_MOI_MPX["CPUExecutionProvider"]
    moi_mpx = bang.get(ty_le, bang[max(bang)])
    return px_vao / 1e6 * moi_mpx + (0.0 if loaded(ty_le) else TYPICAL_LOAD_MS)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# TRẦN RAM
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: Mảng ra là float32 3 kênh = 12 byte/pixel. Đây là con số duy nhất của phép tính trần.
_BYTE_MOI_PIXEL_RA = 12
#: Phần RAM máy dành cho MỘT mảng ra. 10% — xem khối «TRẦN RAM» ở docstring đầu file.
_PHAN_RAM = 0.10


def tran_pixel_ra() -> int:
    """
    Trần số pixel của ảnh RA. Đi hỏi `ramtran` (đã đọc `hw.memsize` một lần lúc boot) chứ không
    tự đọc lại — hai chỗ đọc RAM là hai chỗ có thể trả hai con số khác nhau cho cùng một máy.

    RAM không đọc được (0) ⇒ dùng 16 GiB, đúng phía an toàn mà `ramtran.gioi_han_phien` đã chọn.
    """
    ram = ramtran.ram_bytes_hieu_luc() or ramtran.NGUONG_16GB
    return int(ram * _PHAN_RAM / _BYTE_MOI_PIXEL_RA)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# PHÓNG TO
# ═════════════════════════════════════════════════════════════════════════════════════════════

def _suy_dien(s, cua_so: np.ndarray) -> np.ndarray:
    """
    Một lượt mạng. Vào/ra RGB float32 0..1, HWC. Mạng nhận NCHW.

    `np.ascontiguousarray` không phải trang trí: `transpose` trả VIEW, và ORT copy view rời rạc
    thành buffer liền ở tầng C mỗi lượt — với 690 ô thì đó là 690 lần copy thừa mà ta không thấy.
    """
    x = np.ascontiguousarray(np.transpose(cua_so, (2, 0, 1))[None])
    y = s.run(None, {s.get_inputs()[0].name: x})[0][0]
    return np.transpose(y, (1, 2, 0))


@nha_model.dung("upscale")
def nang_anh(rgb: np.ndarray, ty_le: int,
             moc: Callable[[int, int], None] | None = None) -> np.ndarray:
    """
    Phóng to `rgb` (float32 0..1, HWC, 3 kênh) lên đúng `ty_le` lần. Trả mảng MỚI.

    `moc(i, n)` gọi SAU MỖI Ô xong — điểm cắm tiến độ **và** huỷ, đúng khuôn
    `inpaint_lama.inpaint_lon_vao`. **Ngoại lệ từ `moc` CỐ Ý không bị nuốt**: đó là cách
    `pipeline._bao` ném `Cancelled` xuyên qua đây. Huỷ ở giữa chừng không để lại gì trên đĩa vì
    hàm này chưa chạm đĩa — file chỉ được đặt chỗ ở `_dat_cho_xuat`, tức là SAU.

    KHÔNG sửa `rgb` tại chỗ (khác `inpaint_lon_vao`): khổ ra khác khổ vào nên không có chỗ nào
    để sửa tại chỗ, và người gọi (`render_file`) còn dùng lại mảng vào cho kênh alpha.
    """
    if ty_le not in TEN_FILE:
        raise ValueError(f"upscale: tỉ lệ {ty_le} không có trong {TY_LE_HOP_LE}")
    if rgb.ndim != 3 or rgb.shape[2] != 3:
        raise ValueError(f"upscale: cần ảnh 3 kênh HWC, nhận {rgb.shape}")

    h, w = rgb.shape[:2]
    px_ra = h * w * ty_le * ty_le
    tran = tran_pixel_ra()
    if px_ra > tran:
        raise QuaTran(
            f"Phóng to ×{ty_le} tấm {w}×{h} cho ra {w * ty_le}×{h * ty_le} "
            f"({px_ra / 1e6:.0f} triệu điểm ảnh) — vượt trần {tran / 1e6:.0f} triệu của máy "
            f"{ramtran.che_do_gb(ramtran.ram_bytes_hieu_luc())} GB. "
            f"Hạ «Khổ ảnh» trong hộp thoại Xuất, hoặc chọn ×2.")

    s = _session(ty_le)
    if s is None:
        if not co_model(ty_le):
            raise ThieuTrongSo(
                f"Chưa có trọng số phóng to ×{ty_le} ({TEN_FILE[ty_le]}). "
                f"Mở Trung tâm cấu hình › Retouch › Phóng to bằng AI rồi bấm «Tải về» "
                f"(khoảng 64 MB). Kho đang tra: {kho()}")
        raise ThieuTrongSo(
            f"Không nạp được trọng số phóng to ×{ty_le}: {duong_model(ty_le)} có trên đĩa "
            f"nhưng ONNX Runtime từ chối. Xoá rồi tải lại trong Trung tâm cấu hình.")

    global LAST_MS
    t0 = time.perf_counter()
    ra = nang_voi_session(s, rgb, ty_le, moc)
    LAST_MS = (time.perf_counter() - t0) * 1000.0
    return ra


def nang_voi_session(s, rgb: np.ndarray, k: int,
                     moc: Callable[[int, int], None] | None = None) -> np.ndarray:
    """
    VÒNG Ô của `nang_anh`, tách ra (24/09, HM-AI-30) để đường phóng to VIDEO của MiniMax
    (`phong_to_video.py`, model compact `realesr-general-x4v3`) chạy ĐÚNG MỘT bản vòng ô với ảnh —
    cửa sổ trượt vào trong, cắt lề, khổ vào cố định. Hai bản vòng ô là hai chỗ để một lượt sửa
    đường nối quên một chỗ.

    `s` là session ORT bất kỳ theo hợp đồng Real-ESRGAN: NCHW, RGB float32 0..1, ra ×`k`, khổ vào
    động. KHÔNG kiểm trần RAM, KHÔNG nạp session — đó là việc của người gọi (`nang_anh` kiểm trần
    theo ảnh 45 MP; đường video làm từng khung ≤ 8 MP nên trần của nó là trần khổ ra của Rust).
    """
    h, w = rgb.shape[:2]

    # Vào phải liền mạch, float32, 0..1 — mạng được huấn luyện ở thang đó (đúng như LaMa, xem
    # khối «THANG ĐẦU VÀO» của `inpaint_lama.py`: sai thang là ảnh ra trắng toát chứ không phải
    # lệch nhẹ). Kẹp ở đây chứ không tin người gọi: `out` của pipeline có thể hơi vượt biên sau
    # sharpen, và một pixel 1.02 đưa vào mạng ra một vệt cháy.
    src = np.clip(np.asarray(rgb, dtype=np.float32), 0.0, 1.0)

    ra = np.empty((h * k, w * k, 3), dtype=np.float32)
    cac_o = [(y0, x0)
             for y0 in range(0, h, TILE)
             for x0 in range(0, w, TILE)]
    n = len(cac_o)
    canh = TILE + 2 * LE

    for i, (y0, x0) in enumerate(cac_o):
        y1, x1 = min(y0 + TILE, h), min(x0 + TILE, w)
        # ── CỬA SỔ: DỜI VÀO TRONG, KHÔNG ĐỆM GƯƠNG ────────────────────────────────────────
        # Cửa sổ lý tưởng là lõi + lề mỗi bên. Ở rìa ảnh thì lề ấy nằm ngoài khung, và có hai
        # cách chữa. Bản đầu chọn cách hiển nhiên — `copyMakeBorder(BORDER_REFLECT_101)` — và
        # gate `test_upscale` bài 2 ĐỎ vì nó: PSNR so bản chạy một lượt chỉ 44,9 dB thay vì
        # ~57. Đường nối bên trong vẫn sạch (7,4/255), nên thủ phạm không phải phép ghép mà là
        # RÌA: pixel gương là pixel mạng CHƯA TỪNG thấy trong đời, và nó dựng kết cấu theo cái
        # ảnh phản chiếu ấy rồi trả kết quả cho vùng sát mép thật.
        #
        # Cách đúng: giữ nguyên khổ cửa sổ nhưng TRƯỢT nó vào trong cho tới khi nằm trọn trong
        # ảnh. Ô rìa khi ấy có lề LỆCH (nhiều bên trong, không bên ngoài) — mà lề chỉ là ngữ
        # cảnh, không có luật nào bắt nó phải cân. Được cả ba: pixel thật, khổ vào cố định (điều
        # kiện để CoreML không biên dịch lại giữa lô), và không phải đệm gì.
        #
        # Chỉ khi ẢNH NHỎ HƠN CỬA SỔ mới còn phải đệm — lúc ấy không có chỗ nào để trượt vào.
        if h >= canh:
            wy0 = min(max(0, y0 - LE), h - canh)
            dem_y = 0
        else:
            wy0, dem_y = 0, canh - h
        if w >= canh:
            wx0 = min(max(0, x0 - LE), w - canh)
            dem_x = 0
        else:
            wx0, dem_x = 0, canh - w
        cua = src[wy0:wy0 + min(canh, h), wx0:wx0 + min(canh, w)]
        if dem_y or dem_x:
            cua = cv2.copyMakeBorder(cua, 0, dem_y, 0, dem_x, cv2.BORDER_REFLECT_101)

        o = _suy_dien(s, cua)
        # Cắt đúng phần LÕI: bù trừ theo chỗ cửa sổ THỰC SỰ bắt đầu, không theo `LE` — ô rìa
        # đã trượt nên hai con số ấy khác nhau, và lấy `LE` là lệch cả một ô.
        oy, ox = (y0 - wy0) * k, (x0 - wx0) * k
        lay = o[oy: oy + (y1 - y0) * k, ox: ox + (x1 - x0) * k]
        np.clip(lay, 0.0, 1.0, out=lay)
        ra[y0 * k: y1 * k, x0 * k: x1 * k] = lay

        if moc is not None:
            moc(i + 1, n)                     # ngoại lệ đi thẳng lên — xem docstring

    return ra


def nang_bgr(bgr: np.ndarray, ty_le: int,
             moc: Callable[[int, int], None] | None = None) -> np.ndarray:
    """
    Bản cho đường xuất: BGR vào, BGR ra (pipeline làm việc ở BGR như cv2).

    Đổi kênh bằng slice `[..., ::-1]` chứ không `cv2.cvtColor`: ở 45 MP đây là hai lần cấp phát
    537 MB mà slice + `ascontiguousarray` trong `_suy_dien` đã lo — và mạng không quan tâm thứ
    tự kênh nào là «đúng», nó chỉ cần vào và ra cùng một quy ước.
    """
    return nang_anh(np.ascontiguousarray(bgr[..., ::-1]), ty_le, moc)[..., ::-1]


def nang_alpha(alpha_u8: np.ndarray, ty_le: int) -> np.ndarray:
    """
    Kênh alpha đi bằng LANCZOS4, KHÔNG qua mạng — và đó là một quyết định, không phải tiện tay.

    Real-ESRGAN học trên ảnh MÀU tự nhiên; đưa một mặt nạ nhị phân qua nó là mời nó «dựng chi
    tiết» trên một thứ không có chi tiết nào — kết quả là biên chủ thể lăn tăn theo kết cấu ảo.
    Alpha chỉ cần đúng KHỔ và đúng CHỖ; Lanczos giữ được biên sắc mà không bịa.
    """
    h, w = alpha_u8.shape[:2]
    return cv2.resize(alpha_u8, (w * ty_le, h * ty_le), interpolation=cv2.INTER_LANCZOS4)


def trang_thai() -> dict:
    """Bản khai cho `GET /upscale` — mọi trường ĐO lúc hỏi, không nhớ từ lần trước."""
    san = ty_le_san_sang()
    return {
        "sanSang": bool(san),
        "kho": str(kho()),
        "tyLe": san,
        "tyLeHopLe": list(TY_LE_HOP_LE),
        "thieu": [TEN_FILE[s] for s in TY_LE_HOP_LE if s not in san],
        "ep": ep_dang_dung(),
        "epUuTien": _thu_tu_ep()[0],
        "tranPixelRa": tran_pixel_ra(),
        # Khoá là CHUỖI vì JSON không có khoá số — app đọc `msMoiMpx["4"]`.
        "msMoiMpx": {str(k): v
                     for k, v in (MS_MOI_MPX.get(ep_dang_dung() or _thu_tu_ep()[0])
                                  or MS_MOI_MPX["CPUExecutionProvider"]).items()},
        "napMs": TYPICAL_LOAD_MS,
        "tile": TILE,
        "le": LE,
    }


__all__ = [
    "KHO_CHUNG", "TEN_FILE", "TY_LE_HOP_LE", "TILE", "LE",
    "MS_MOI_MPX", "TYPICAL_LOAD_MS", "LAST_MS", "LOAD_MS",
    "ThieuTrongSo", "QuaTran",
    "kho", "duong_model", "co_model", "ty_le_san_sang", "ep_dang_dung", "loaded",
    "du_bao_ms", "tran_pixel_ra", "nang_anh", "nang_bgr", "nang_alpha", "trang_thai",
]


# Vào sổ nhả-khi-rảnh (HM-AI-13) — dùng lại `reset()` sẵn có, xem `nha_model.py`.
nha_model.khai("upscale", reset, lambda: bool(_SESSIONS))
