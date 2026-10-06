# -*- coding: utf-8 -*-
"""
DÒ VẬT THỂ — YOLOX chạy ONNX Runtime, trả HỘP chứ không trả pixel.

=================================================================================================
NÓ SINH RA ĐỂ LÀM MỘT VIỆC DUY NHẤT: CHỈ CHỖ CHO LaMa
=================================================================================================
Nhóm 05/23 của sổ đăng ký (`registry.py`, id `object_detection`) đứng `pending` từ đầu, và câu
hỏi phải trả lời TRƯỚC khi viết một dòng là *«dò vật thể để làm gì trong một app chỉnh ảnh chân
dung?»*. Trả lời bằng thứ app ĐÃ CÓ, không bằng tưởng tượng:

  · App đã có bộ vá LaMa chạy thật (`inpaint_lama.py`, Apache-2.0) và một lối vào cho nó ở tab AI
    («Xoá vật thể», `lib/aiErase.ts`);
  · lối vào ấy đòi người dùng **tự quét cọ** lên người lạ / vật thừa trong khung. Trên một ảnh
    cưới 45 MP, quét kín một người đứng ở góc nền là vài chục nét tay;
  · ⇒ việc của bộ dò là **điền sẵn mặt nạ ấy**: một cú bấm vào «người · 0,91» là mặt nạ có ngay,
    rồi cọ tô bớt gọt lại. KHÔNG dựng đường xoá thứ hai — nó đổ nét vào ĐÚNG sổ nét mà cọ đang
    dùng, và cú bấm «Xoá vật thể» sau đó vẫn là cú bấm cũ, chạy đúng LaMa cũ.

Vì thế module này trả **hình học** (`{lớp, điểm, hộp}`), y như `autocrop.de_xuat_file` trả một
hộp cắt — nó KHÔNG chạm pixel ảnh ra, KHÔNG ghi file, KHÔNG biết LaMa là gì. Ngày Đại ca muốn
dùng hộp cho việc khác (lọc dải phim theo vật thể, đánh dấu vật lạ) thì cùng một câu trả lời ấy
dùng lại được, không phải sửa gì ở đây.

`Grounding DINO` (dò theo MÔ TẢ) vẫn là ứng viên đúng cho ca *«vật che mặt thì muôn hình»* mà sổ
đăng ký ghi — 80 lớp COCO không có «cái kính», «bàn tay», «micro». Hai bộ ấy KHÁC VIỆC chứ không
phải hai mức của một việc, nên mục ấy giữ nguyên `pending` với ghi chú đã sửa cho đúng.

=================================================================================================
GIẤY PHÉP LÀ CHẶN CỨNG — VÌ SAO **KHÔNG** PHẢI YOLOv8/v11
=================================================================================================
Cái tên «YOLO» hôm nay hầu hết trỏ về `ultralytics` (YOLOv8, YOLOv11). Chúng là **AGPL-3.0**:
dùng trong một app ĐÓNG GÓI BÁN RA buộc phải phát hành toàn bộ mã nguồn của app theo cùng giấy
phép, trừ khi mua giấy phép thương mại của Ultralytics. App này bán ra ⇒ **cửa đóng**, và không
có mẹo nào lách (gọi qua subprocess, tải model lúc chạy… đều là phái sinh/kết hợp). YOLOv6 cũng
GPL — loại.

Đã chọn **YOLOX** (Megvii, **Apache-2.0**, cả mã lẫn trọng số), và trọng số lấy từ **release
CHÍNH THỨC của chính repo ấy** dưới dạng `.onnx` — không phải một bản xuất lại của bên thứ ba như
ca Real-ESRGAN. Kiểm 04/09/2026:

    yolox_s.onnx     35 858 002 B   sha256 c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec…
    (yolox_tiny      20 219 662 B · yolox_nano 3 659 407 B — không dùng, xem khối «CHỈ MỘT FILE»)

⚠️ **NHÃN TRONG SỔ ĐĂNG KÝ ĐÃ ĐỔI THEO SỰ THẬT**: mục cũ tên «YOLO», nay là «YOLOX». Để nhãn
«YOLO» mà bên trong là YOLOX là đúng loại nói dối im lặng mà `registry.py` được dựng lên để chặn
— và nó còn nguy hơn thường lệ vì người đọc sẽ tưởng app đang dính AGPL.

=================================================================================================
CHỈ MỘT FILE TRỌNG SỐ — KHÔNG BÀY BA CỠ ĐỂ NGƯỜI DÙNG PHẢI CHỌN
=================================================================================================
Ba cỡ đều tải được, nhưng bày cả ba là bắt Đại ca trả lời một câu hỏi kỹ thuật («s hay tiny?»)
mà chính ta đã có số đo để trả lời hộ: `yolox_s` chạy 45 ms trên CPU máy này — dưới ngưỡng cảm
nhận — trong khi `tiny` đổi 25 ms lấy một mức chính xác thấp hơn hẳn trên vật NHỎ ở nền, mà vật
nhỏ ở nền chính là ca mà việc này sinh ra để giải. Nên: một file, không có núm chọn cỡ.

=================================================================================================
CPU HAY COREML — ĐO RỒI MỚI CHỌN, VÀ Ở ĐÂY KẾT LUẬN NGƯỢC VỚI Real-ESRGAN
=================================================================================================
Đo 04/09/2026 trên chính máy này (Apple Silicon, onnxruntime 1.19.2, `yolox_s.onnx`, khổ vào
640², trung vị 6 lượt):

    nạp session   CPU     14 ms      CoreML  1 337 ms
    một lượt      CPU     45 ms      CoreML     11 ms      → CoreML nhanh gấp 4,2

CoreML nhanh hơn 4 lần MỖI LƯỢT, và vẫn **thua** ở đây. Lý do là hình dạng của VIỆC, không phải
của mạng: bộ dò chạy **một lượt cho một cú bấm**, nên con số người dùng cảm được là
`nạp + một lượt`:

    cú bấm đầu tiên của phiên   CPU  59 ms        CoreML  1 348 ms   ← CoreML thua 23 lần
    cú bấm thứ hai trở đi       CPU  45 ms        CoreML     11 ms
    hoà vốn                     sau ~39 cú bấm trong CÙNG một phiên engine

45 ms là dưới ngưỡng cảm nhận rồi; 1,35 giây thì không. Đổi một khoảng chờ THẤY ĐƯỢC ở cú bấm
đầu lấy 34 ms mà không ai đo nổi ở những cú sau là một cuộc đổi lỗ. Nên mặc định là **CPU**, và
`RETOUCH_YOLOX_EP=coreml` mở cửa cho ca chạy hàng loạt (một ngày có bộ lọc dải phim «ảnh nào có
người lạ» thì đó là ca hoà vốn sau vài giây).

Đây KHÔNG phải bác bỏ kết luận của `upscale.py`. Cùng một luật *«đo trước rồi mới chọn»* cho ra
hai kết luận khác nhau vì hai việc khác nhau: bộ nâng ảnh chạy **690 ô cho một lượt xuất** nên
phí nạp 1,4 s tan biến; bộ dò chạy **một lượt cho một cú bấm** nên phí nạp là toàn bộ câu chuyện.

=================================================================================================
TRỌNG SỐ NẰM NGOÀI BẢN CÀI — CÙNG ĐƯỜNG VỚI Real-ESRGAN
=================================================================================================
Kho chung `/Users/Shared/AI_LIBRARY/SKY_Engine/YOLOX`, tải qua Trung tâm cấu hình
(`app/src-tauri/src/yolox.rs`). Kho hiệu lực: `RETOUCH_YOLOX_KHO` (env, cho test) →
`yolox-settings.json` (Rust ghi khi Đại ca dời kho) → `KHO_CHUNG`.

**Ba chuỗi `KHO_CHUNG` ở ba tầng (đây · `yolox.rs` · `lib/yolox/model.ts`) phải trùng từng ký
tự** — lệch một ký tự thì màn hình báo «đã có model» còn engine đi tìm ở thư mục khác.
"""
from __future__ import annotations

import json
import os
import threading
import time
from pathlib import Path

import cv2
import numpy as np

from . import nha_model
from . import core, dau_trong_so

# ═════════════════════════════════════════════════════════════════════════════════════════════
# KHO TRỌNG SỐ
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: PHẢI TRÙNG TỪNG KÝ TỰ với `KHO_CHUNG` ở `app/src-tauri/src/yolox.rs` và
#: `app/src/lib/yolox/model.ts`. Xem khối cuối docstring đầu file.
KHO_CHUNG = "/Users/Shared/AI_LIBRARY/SKY_Engine/YOLOX"

ENV_KHO = "RETOUCH_YOLOX_KHO"
#: Env ép execution provider: `cpu` | `coreml`. Vắng = CPU (xem bảng đo ở docstring đầu file).
ENV_EP = "RETOUCH_YOLOX_EP"

_CAI_DAT = "Library/Application Support/SKY Engine/yolox-settings.json"

#: MỘT file, không có cỡ để chọn — lý do ở khối «CHỈ MỘT FILE» đầu file.
TEN_FILE = "yolox_s.onnx"
#: Khổ vào của đúng file trọng số ấy. Cố định trong đồ thị ONNX (`images: [1,3,640,640]`), nên
#: đây KHÔNG phải một hằng ta được chọn — đọc nó ra đây để phép thư (letterbox) khỏi đoán.
KHO_VAO = 640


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
        pass                      # file cài đặt hỏng ⇒ kho mặc định, không ném
    return Path(KHO_CHUNG)


def duong_model() -> Path:
    return kho() / TEN_FILE


def co_model() -> bool:
    """HỎI ĐĨA mỗi lần — cùng lý do `registry._model_state`: trạng thái phải ĐO, không phải khai."""
    try:
        return duong_model().is_file()
    except OSError:
        return False


# ═════════════════════════════════════════════════════════════════════════════════════════════
# LỖI — CÂU TIẾNG NGƯỜI, KHÔNG PHẢI TRACEBACK
# ═════════════════════════════════════════════════════════════════════════════════════════════

class ThieuTrongSo(RuntimeError):
    """Chưa tải trọng số. Câu nói rõ thiếu file nào và tải ở đâu. Kế thừa `RuntimeError` để tầng
    job/route của `service.py` (đã bắt `Exception` rồi đưa `str(exc)` ra UI) không phải thêm
    nhánh `except` nào."""


def _thieu() -> ThieuTrongSo:
    return ThieuTrongSo(
        f"Chưa có trọng số dò vật thể ({TEN_FILE}) trong kho {kho()}. "
        f"Mở Trung tâm cấu hình › Retouch › Dò vật thể để tải (36 MB)."
    )


# ═════════════════════════════════════════════════════════════════════════════════════════════
# 80 LỚP COCO — TÊN MÁY, TÊN VIỆT, THEO ĐÚNG THỨ TỰ CHỈ SỐ CỦA MODEL
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Thứ tự là HỢP ĐỒNG với trọng số, không phải một danh sách để sắp lại cho đẹp: model trả chỉ số
# 0..79 và bảng này là thứ duy nhất dịch chỉ số ấy ra chữ. Đảo một dòng là mọi hộp «người» thành
# «xe đạp» mà không có gì đỏ lên — nên có một phép kiểm độ dài ngay dưới đây, chạy lúc import.

LOP_EN: tuple[str, ...] = (
    "person", "bicycle", "car", "motorcycle", "airplane", "bus", "train", "truck", "boat",
    "traffic light", "fire hydrant", "stop sign", "parking meter", "bench", "bird", "cat",
    "dog", "horse", "sheep", "cow", "elephant", "bear", "zebra", "giraffe", "backpack",
    "umbrella", "handbag", "tie", "suitcase", "frisbee", "skis", "snowboard", "sports ball",
    "kite", "baseball bat", "baseball glove", "skateboard", "surfboard", "tennis racket",
    "bottle", "wine glass", "cup", "fork", "knife", "spoon", "bowl", "banana", "apple",
    "sandwich", "orange", "broccoli", "carrot", "hot dog", "pizza", "donut", "cake", "chair",
    "couch", "potted plant", "bed", "dining table", "toilet", "tv", "laptop", "mouse", "remote",
    "keyboard", "cell phone", "microwave", "oven", "toaster", "sink", "refrigerator", "book",
    "clock", "vase", "scissors", "teddy bear", "hair drier", "toothbrush",
)

LOP_VI: tuple[str, ...] = (
    "người", "xe đạp", "ô tô", "xe máy", "máy bay", "xe buýt", "tàu hoả", "xe tải", "thuyền",
    "đèn giao thông", "trụ cứu hoả", "biển báo dừng", "cột tính giờ đỗ xe", "ghế băng", "chim",
    "mèo", "chó", "ngựa", "cừu", "bò", "voi", "gấu", "ngựa vằn", "hươu cao cổ", "ba lô", "ô dù",
    "túi xách", "cà vạt", "va li", "đĩa ném", "ván trượt tuyết", "ván trượt ngang", "bóng",
    "diều", "gậy bóng chày", "găng bóng chày", "ván trượt", "ván lướt sóng", "vợt tennis",
    "chai", "ly rượu", "cốc", "nĩa", "dao", "thìa", "bát", "chuối", "táo", "bánh mì kẹp", "cam",
    "súp lơ xanh", "cà rốt", "xúc xích kẹp", "pizza", "bánh vòng", "bánh ngọt", "ghế", "ghế dài",
    "chậu cây", "giường", "bàn ăn", "bồn cầu", "tivi", "laptop", "chuột máy tính",
    "điều khiển từ xa", "bàn phím", "điện thoại", "lò vi sóng", "lò nướng", "máy nướng bánh",
    "bồn rửa", "tủ lạnh", "sách", "đồng hồ", "lọ hoa", "kéo", "gấu bông", "máy sấy tóc",
    "bàn chải đánh răng",
)

#: Số lớp của đầu ra model. Kiểm ngay lúc import: đồ thị trả `[1, 8400, 85]` = 4 hộp + 1 điểm
#: vật + 80 điểm lớp. Bảng chữ lệch số ấy là bảng dịch sai, và nó phải chết ở đây chứ không phải
#: ở một cái nhãn sai trên màn hình của Đại ca.
SO_LOP = 80
if len(LOP_EN) != SO_LOP or len(LOP_VI) != SO_LOP:
    raise AssertionError(
        f"detect: bảng lớp lệch — LOP_EN={len(LOP_EN)}, LOP_VI={len(LOP_VI)}, cần {SO_LOP}")

#: Lớp mà việc «xoá người lạ khỏi ảnh cưới» thật sự cần. Không phải một bộ lọc cứng — chỉ là thứ
#: tự sắp lên đầu danh sách ở UI. Xem `do()`.
LOP_HAY_DUNG = frozenset({"person", "chair", "bottle", "cup", "handbag", "backpack",
                          "cell phone", "car", "potted plant", "dining table", "tv", "umbrella"})


# ═════════════════════════════════════════════════════════════════════════════════════════════
# SESSION — nạp lười, có khoá, rơi về CPU khi EP xin không dựng nổi
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: Số đo trên máy này 04/09/2026 — UI dùng để dự báo TRƯỚC cú bấm, y như `inpaint_lama.TYPICAL_MS`.
MS_MOT_LUOT: dict[str, float] = {
    "CPUExecutionProvider": 45.0,
    "CoreMLExecutionProvider": 11.0,
}
MS_NAP: dict[str, float] = {
    "CPUExecutionProvider": 14.0,
    "CoreMLExecutionProvider": 1_337.0,
}

#: Lượt chạy gần nhất — cùng hợp đồng `inpaint_lama.LAST_MS` / `upscale.LAST_MS`.
LAST_MS: float = 0.0
LOAD_MS: float = 0.0

_SESSION: object | None = None
_HONG = False
_EP_DANG_DUNG: str = ""
#: DẤU của file đã nạp (ASTRA-AUD-006) — xem `dau_trong_so`.
_DAU: dau_trong_so.Dau = dau_trong_so.CHUA_NAP
_KHOA_NAP = threading.Lock()


def _thu_tu_ep() -> list[str]:
    """CPU trước — NGƯỢC `upscale._thu_tu_ep`, và có số đo. Xem bảng đo ở docstring đầu file."""
    ep = (os.environ.get(ENV_EP) or "").strip().lower()
    if ep == "coreml":
        return ["CoreMLExecutionProvider", "CPUExecutionProvider"]
    if ep == "cpu":
        return ["CPUExecutionProvider"]
    return ["CPUExecutionProvider"]


def _session():
    """Session ORT. Nạp lười, nhớ lại. `None` = thiếu file HOẶC nạp hỏng — người gọi phân biệt
    bằng `co_model()`."""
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
            return None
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
            except Exception:            # noqa: BLE001 — EP kế tiếp, không giết cú bấm
                continue
        _HONG = True
        return None


def reset() -> None:
    """Thả phiên + cờ hỏng để lượt sau nạp lại. Cùng hợp đồng `ground.reset()` /
    `face_restore.reset()`; trước 06/09 mô đun này KHÔNG có cửa nào để quên một lần nạp hỏng."""
    global _SESSION, _HONG, _DAU, _EP_DANG_DUNG
    with _KHOA_NAP:
        _SESSION = None
        _HONG = False
        _DAU = dau_trong_so.CHUA_NAP
        _EP_DANG_DUNG = ""


def ep_dang_dung() -> str:
    return _EP_DANG_DUNG


def loaded() -> bool:
    return _SESSION is not None


def du_bao_ms() -> float:
    """Dự báo THÔ cho UI. Cộng phí nạp khi session chưa có — hứa 45 ms rồi bắt chờ 1,4 giây là
    một lời nói dối người dùng đo được bằng mắt."""
    ep = ep_dang_dung() or _thu_tu_ep()[0]
    return MS_MOT_LUOT.get(ep, 45.0) + (0.0 if loaded() else MS_NAP.get(ep, 14.0))


# ═════════════════════════════════════════════════════════════════════════════════════════════
# TIỀN XỬ LÝ — THƯ ẢNH (letterbox), ĐÚNG PHÉP MÀ TRỌNG SỐ ĐƯỢC HUẤN LUYỆN CÙNG
# ═════════════════════════════════════════════════════════════════════════════════════════════
# `demo/ONNXRuntime/onnx_inference.py` của chính YOLOX: thu ảnh theo MỘT tỉ lệ chung
# `r = min(640/h, 640/w)`, dán vào GÓC TRÊN-TRÁI của một khung 640² nền xám 114, **không chuẩn
# hoá** (không trừ mean, không chia std — chuẩn `Exp` của YOLOX ăn thẳng 0..255), giữ nguyên thứ
# tự kênh BGR mà `core.imread` trả (cùng thứ tự `cv2.imread` của bản demo ấy).
#
# Ba chỗ dễ sai và cả ba đều hỏng IM LẶNG (mạng vẫn chạy, vẫn ra hộp, chỉ là hộp sai):
#   · đổi sang RGB      → điểm tụt, vật tối biến mất;
#   · chia 255          → điểm tụt gần hết;
#   · dán vào GIỮA khung thay vì góc trên-trái → mọi hộp lệch đi nửa phần đệm.
# Nên phép nghịch ở cuối `do` chỉ là `/ r` — không trừ offset, vì offset bằng 0 theo đúng cách
# dán ở trên.


def _thu_anh(bgr: np.ndarray) -> tuple[np.ndarray, float]:
    """Trả `(tensor NCHW float32, r)`. `r` là tỉ lệ thu — dùng để vẽ hộp ngược về ảnh gốc."""
    h, w = bgr.shape[:2]
    r = min(KHO_VAO / max(1, h), KHO_VAO / max(1, w))
    nw, nh = max(1, int(w * r)), max(1, int(h * r))
    khung = np.full((KHO_VAO, KHO_VAO, 3), 114, dtype=np.uint8)
    khung[:nh, :nw] = cv2.resize(bgr, (nw, nh), interpolation=cv2.INTER_LINEAR)
    x = khung.transpose(2, 0, 1)[None]
    return np.ascontiguousarray(x, dtype=np.float32), r


# ═════════════════════════════════════════════════════════════════════════════════════════════
# GIẢI MÃ — TRỌNG SỐ CHÍNH THỨC XUẤT RA LƯỚI **CHƯA GIẢI**, KHÔNG PHẢI HỘP
# ═════════════════════════════════════════════════════════════════════════════════════════════
# `yolox_s.onnx` của release chính thức xuất với `decode_in_inference=False`: đầu ra
# `[1, 8400, 85]` là **toạ độ tương đối trong ô lưới**, chưa cộng lưới, chưa nhân bước. 8400 =
# 80² + 40² + 20² cho ba bước 8/16/32 trên khung 640².
#
# Nếu bỏ bước này thì mã vẫn chạy, vẫn ra hộp, và mọi hộp đều nằm dúm ở góc trên-trái với cạnh
# vài pixel — đúng kiểu hỏng mà một `assert` không bắt được nhưng phép kiểm «hộp nằm trong biên»
# của `test_detect.py` thì bắt được.

BUOC = (8, 16, 32)


def _luoi(kho_vao: int = KHO_VAO) -> tuple[np.ndarray, np.ndarray]:
    """`(lưới [1,N,2], bước [1,N,1])` cho một khổ vào. Tính một lần rồi nhớ — nó chỉ phụ thuộc
    khổ vào, mà khổ vào thì cố định trong đồ thị."""
    luoi, buoc = [], []
    for b in BUOC:
        n = kho_vao // b
        xv, yv = np.meshgrid(np.arange(n), np.arange(n))
        g = np.stack((xv, yv), 2).reshape(1, -1, 2)
        luoi.append(g)
        buoc.append(np.full((1, g.shape[1], 1), b))
    return (np.concatenate(luoi, 1).astype(np.float32),
            np.concatenate(buoc, 1).astype(np.float32))


_LUOI_NHO: dict[int, tuple[np.ndarray, np.ndarray]] = {}


def _giai_ma(ra: np.ndarray, kho_vao: int = KHO_VAO) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    `[1, N, 85]` thô → `(hộp xyxy [M,4], điểm [M], lớp [M])` trong hệ toạ độ khung 640².

    Điểm = `điểm_vật × điểm_lớp`, đúng công thức của YOLOX. Lấy riêng `điểm_lớp` là bỏ mất câu
    «ở đây CÓ một vật» và sinh hộp ma trên nền phẳng.
    """
    if kho_vao not in _LUOI_NHO:
        _LUOI_NHO[kho_vao] = _luoi(kho_vao)
    luoi, buoc = _LUOI_NHO[kho_vao]
    o = ra[0]                                        # [N, 85]
    tam = (o[:, :2] + luoi[0]) * buoc[0]             # tâm hộp, px khung
    canh = np.exp(np.clip(o[:, 2:4], -20.0, 20.0)) * buoc[0]   # clip: chặn `exp` tràn thành inf
    diem_vat = o[:, 4]
    diem_lop = o[:, 5:]
    lop = np.argmax(diem_lop, axis=1)
    diem = diem_vat * diem_lop[np.arange(diem_lop.shape[0]), lop]
    hop = np.empty((o.shape[0], 4), dtype=np.float32)
    hop[:, 0] = tam[:, 0] - canh[:, 0] / 2
    hop[:, 1] = tam[:, 1] - canh[:, 1] / 2
    hop[:, 2] = tam[:, 0] + canh[:, 0] / 2
    hop[:, 3] = tam[:, 1] + canh[:, 1] / 2
    return hop, diem.astype(np.float32), lop.astype(np.int32)


def nms(hop: np.ndarray, diem: np.ndarray, nguong_iou: float) -> list[int]:
    """
    NMS thuần numpy, trả CHỈ SỐ giữ lại, theo thứ tự điểm giảm dần.

    Viết tay chứ không gọi `cv2.dnn.NMSBoxes`: hàm ấy nhận `list` Python và tự đổi hệ toạ độ
    (xywh), tức là hai phép chuyển đổi nữa cho một vòng lặp mà numpy làm gọn hơn — và nó không
    phải thứ ta muốn phải nhớ lại quy ước mỗi lần đọc. Hàm này ĐƯỢC PHƠI RA để `test_detect.py`
    kiểm thẳng bằng hộp dựng tay, không phải qua model.
    """
    if hop.shape[0] == 0:
        return []
    x1, y1, x2, y2 = hop[:, 0], hop[:, 1], hop[:, 2], hop[:, 3]
    dt = np.maximum(0.0, x2 - x1) * np.maximum(0.0, y2 - y1)
    thu_tu = diem.argsort()[::-1]
    giu: list[int] = []
    while thu_tu.size > 0:
        i = int(thu_tu[0])
        giu.append(i)
        if thu_tu.size == 1:
            break
        con = thu_tu[1:]
        xx1 = np.maximum(x1[i], x1[con])
        yy1 = np.maximum(y1[i], y1[con])
        xx2 = np.minimum(x2[i], x2[con])
        yy2 = np.minimum(y2[i], y2[con])
        chung = np.maximum(0.0, xx2 - xx1) * np.maximum(0.0, yy2 - yy1)
        iou = chung / np.maximum(1e-9, dt[i] + dt[con] - chung)
        thu_tu = con[iou <= nguong_iou]
    return giu


# ═════════════════════════════════════════════════════════════════════════════════════════════
# DÒ
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: Ngưỡng điểm mặc định. 0,35 chứ không phải 0,25 của demo YOLOX: danh sách này để BẤM VÀO, nên
#: một hộp sai trong danh sách đắt hơn một hộp đúng bị bỏ sót — bỏ sót thì còn cây cọ, còn bấm
#: nhầm là vá mất một mảng ảnh và phải hoàn tác.
NGUONG_DIEM = 0.35
NGUONG_IOU = 0.45
#: Trần số hộp trả về. Một ảnh phố đông có thể ra hàng trăm hộp — một danh sách 200 dòng thì
#: không ai bấm, và nó biến một cú bấm thành một việc tìm kiếm.
TOI_DA = 30


@nha_model.dung("detect")
def do(bgr: np.ndarray, nguong: float = NGUONG_DIEM, iou: float = NGUONG_IOU,
       toi_da: int = TOI_DA) -> list[dict]:
    """
    Dò vật thể trên một ảnh BGR uint8. Trả danh sách hộp, **sắp theo DIỆN TÍCH giảm dần**.

    VÌ SAO SẮP THEO DIỆN TÍCH CHỨ KHÔNG THEO ĐIỂM: danh sách này để CHỌN THỨ CẦN XOÁ. Vật choán
    khung là thứ mắt nhìn thấy trước và tay muốn bấm trước; điểm tin cậy là câu chuyện của mạng,
    không phải của người đang nhìn ảnh. Điểm vẫn đi kèm từng hộp để người dùng đọc.

    Toạ độ trả ra là PIXEL ẢNH GỐC (`hop`) **và** tỉ lệ 0..1 (`hopTyLe`). Hai đơn vị cho cùng một
    hộp, không phải hai nguồn sự thật: app ghi mặt nạ theo tỉ lệ (`LocalMaskStroke.points` chuẩn
    hoá 0..1) còn người đọc log cần pixel để đối chiếu — đúng lệ `autocrop` đã đặt.

    Ném `ThieuTrongSo` khi chưa tải model. KHÔNG trả danh sách rỗng thay cho lỗi: rỗng nghĩa là
    «đã dò, không thấy gì», và trộn hai câu ấy là bắt người dùng đoán.
    """
    global LAST_MS
    s = _session()
    if s is None:
        # Hai câu KHÁC NHAU cho hai sự cố khác nhau: «chưa tải» thì bảo người ta đi tải, «tải rồi
        # mà dựng không nổi» thì bảo người ta tải LẠI. Gộp thành một câu là để người dùng bấm
        # đúng cái nút không giải quyết được gì.
        if not co_model():
            raise _thieu()
        raise RuntimeError(
            f"Không dựng được phiên ONNX cho {duong_model()} — file có thể hỏng hoặc tải cụt, "
            f"thử xoá rồi tải lại trong Trung tâm cấu hình.")
    if bgr is None or bgr.size == 0:
        return []
    if bgr.ndim == 2:
        bgr = cv2.cvtColor(bgr, cv2.COLOR_GRAY2BGR)
    elif bgr.shape[2] == 4:
        bgr = bgr[:, :, :3]
    h, w = bgr.shape[:2]

    t0 = time.perf_counter()
    x, r = _thu_anh(bgr)
    ra = s.run(None, {s.get_inputs()[0].name: x})[0]
    LAST_MS = (time.perf_counter() - t0) * 1000.0

    hop, diem, lop = _giai_ma(ra)
    du = diem >= nguong
    hop, diem, lop = hop[du], diem[du], lop[du]
    if hop.shape[0] == 0:
        return []

    # NMS **THEO TỪNG LỚP**: một cái ghế đứng trước một người là hai hộp chồng nhau HỢP LỆ, và
    # một NMS chung sẽ nuốt mất cái sau. Tách lớp bằng cách dịch hộp đi một khoảng theo chỉ số
    # lớp — thủ thuật chuẩn, rẻ hơn một vòng lặp Python trên 80 lớp.
    lech = lop.astype(np.float32) * (KHO_VAO * 2.0)
    giu = nms(hop + lech[:, None], diem, iou)

    # Vẽ ngược về ảnh gốc: chỉ chia tỉ lệ thu, KHÔNG trừ offset (ảnh dán ở góc trên-trái).
    ra_ds: list[dict] = []
    for i in giu:
        x1 = float(np.clip(hop[i, 0] / r, 0, w))
        y1 = float(np.clip(hop[i, 1] / r, 0, h))
        x2 = float(np.clip(hop[i, 2] / r, 0, w))
        y2 = float(np.clip(hop[i, 3] / r, 0, h))
        bw, bh = x2 - x1, y2 - y1
        if bw < 1.0 or bh < 1.0:
            continue                              # hộp mỏng hơn một pixel không vá được
        k = int(lop[i])
        ra_ds.append({
            "lopId": k,
            "lop": LOP_EN[k],
            "lopVi": LOP_VI[k],
            "diem": round(float(diem[i]), 4),
            "hop": [round(x1, 1), round(y1, 1), round(bw, 1), round(bh, 1)],
            "hopTyLe": [round(x1 / w, 6), round(y1 / h, 6), round(bw / w, 6), round(bh / h, 6)],
            "dienTich": round(bw * bh / max(1.0, float(w * h)), 6),
            "hayDung": LOP_EN[k] in LOP_HAY_DUNG,
        })
    ra_ds.sort(key=lambda d: d["dienTich"], reverse=True)
    return ra_ds[:toi_da]


def do_file(duong: str, nguong: float = NGUONG_DIEM, iou: float = NGUONG_IOU,
            toi_da: int = TOI_DA) -> dict:
    """
    Payload for `POST /detect`. Reads the file, detects, and returns boxes plus the frame size so
    the app never has to guess.

    Reads through `core.imread` (BGR, the space the weights expect) — the engine's shared reader,
    not `cv2.imread`, which cannot open HEIC/RAW (both selectable in `pick.ts`), drops the ICC
    profile, and returns None for Vietnamese paths on Windows (§B-16 of `docs/BAY-RETOUCH.md`).
    An unreadable image raises `FileNotFoundError` naming the
    file: `imread` returns `None` silently for both missing and corrupt files, and letting that
    `None` travel on ends as an `AttributeError` far below.
    """
    p = Path(duong)
    if not p.is_file():
        raise FileNotFoundError(f"không thấy ảnh: {duong}")
    bgr = core.imread(p, cv2.IMREAD_COLOR)
    if bgr is None:
        raise FileNotFoundError(f"không mở được ảnh (định dạng lạ hoặc file hỏng): {duong}")
    hop = do(bgr, nguong=nguong, iou=iou, toi_da=toi_da)
    h, w = bgr.shape[:2]
    return {
        "hop": hop,
        "khung": {"w": int(w), "h": int(h)},
        "nguong": nguong,
        "ms": round(LAST_MS, 1),
        "ep": ep_dang_dung(),
    }


def trang_thai() -> dict:
    """Bản khai cho `GET /detect` — mọi trường ĐO lúc hỏi, không nhớ từ lần trước."""
    co = co_model()
    return {
        "sanSang": co,
        "kho": str(kho()),
        "file": TEN_FILE,
        "thieu": [] if co else [TEN_FILE],
        "ep": ep_dang_dung(),
        "epUuTien": _thu_tu_ep()[0],
        "daNap": loaded(),
        "msDuBao": round(du_bao_ms(), 1),
        "nguong": NGUONG_DIEM,
        "toiDa": TOI_DA,
        "soLop": SO_LOP,
    }


__all__ = [
    "KHO_CHUNG", "TEN_FILE", "KHO_VAO", "SO_LOP", "LOP_EN", "LOP_VI", "LOP_HAY_DUNG",
    "NGUONG_DIEM", "NGUONG_IOU", "TOI_DA", "MS_MOT_LUOT", "MS_NAP", "LAST_MS", "LOAD_MS",
    "ThieuTrongSo",
    "kho", "duong_model", "co_model", "ep_dang_dung", "loaded", "du_bao_ms",
    "nms", "do", "do_file", "trang_thai",
]


# Vào sổ nhả-khi-rảnh (HM-AI-13) — dùng lại `reset()` sẵn có, xem `nha_model.py`.
nha_model.khai("detect", reset, loaded)
