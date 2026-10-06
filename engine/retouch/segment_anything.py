# -*- coding: utf-8 -*-
"""
CHỌN VÙNG THEO GỢI Ý — SAM 2.1 (Hiera-tiny) chạy ONNX Runtime, trả MẶT NẠ chứ không trả hộp.

=================================================================================================
NÓ SINH RA ĐỂ LÀM MỘT VIỆC: ĐÓNG CÁI KHE MÀ MŨI YOLOX ĐỂ LẠI
=================================================================================================
04/09 mũi dò vật thể (`detect.py`) đã cho «Xoá vật thể» ở tab AI một cú bấm để **điền sẵn mặt
nạ** thay vì bắt Đại ca quét cọ kín một người lạ ở góc nền. Nhưng nó trả **HỘP CHỮ NHẬT**, và
một người đứng nghiêng trong một hộp chữ nhật thì hơn nửa hộp là nền: vá cả hộp là vá thừa cả
khoảng nền quanh họ, rồi phải cầm cọ tô bớt bốn góc. Chính báo cáo của mũi ấy đã ghi tên món nợ
này, và sổ đăng ký (`registry.py`, nhóm 06 `mask_generation`) khai SAM2 là ứng viên cho «công cụ
chọn vùng tự do (chỉ vào đâu chọn đó)».

Module này trả **mặt nạ ôm sát vật** cho một GỢI Ý — một điểm, nhiều điểm dương/âm, hoặc một
hộp — và nó đổ vào **đúng cái cửa `datNet()`** mà cây cọ và hộp YOLOX đang dùng. Không có đường
xoá thứ hai, không có `mode` mặt nạ mới cho engine: cùng lý do đã viết ở khối «HỘP DÒ ĐƯỢC → NÉT
CỌ» của `lib/aiErase.ts` — payload engine đóng gói CŨ HƠN mã, nên một dạng nét mới sẽ chết câm
trên máy Đại ca.

Vì thế câu trả lời ra là **HÌNH HỌC** (`dai` — những dải ngang chuẩn hoá 0..1), không phải một
ảnh PNG mặt nạ: app dựng nét cọ bằng toạ độ 0..1, và trả một tấm PNG là bắt nó đi giải mã rồi
dò biên trong webview cho thứ engine vừa biết sẵn. Cùng lệ `autocrop` trả hộp và `detect` trả
`hopTyLe`.

=================================================================================================
GIẤY PHÉP — GHI ĐÚNG, KỂ CẢ KHI NÓ KHÔNG CÒN LÀ CHẶN
=================================================================================================
Đại ca chốt 04/09: app KHÔNG thương mại ⇒ giấy phép hết là cửa đóng. Nhưng sổ đăng ký khai giấy
phép để NÓI THẬT chứ không phải để xin phép, nên ghi cho đúng ba tầng:

  · **SAM 2.1 (Meta)** — mã lẫn trọng số **Apache-2.0**. Đây là thứ đang chạy.
  · **Bản xuất ONNX** dùng ở đây là `onnx-community/sam2.1-hiera-tiny-ONNX` trên Hugging Face —
    thẻ model **không khai giấy phép riêng**. Nó là một bản CHUYỂN ĐỊNH DẠNG của trọng số
    Apache-2.0, không phải một mạng huấn luyện lại; nhưng khác ca YOLOX (release chính thức của
    chính repo gốc), đây là bản của bên thứ ba — ghi rõ chỗ khác ấy thay vì làm tròn thành
    «Apache-2.0» trơn.
  · **KHÔNG dùng** bản ONNX nào của các repo bọc SAM có mã AGPL/GPL (Ultralytics `SAM`,
    `FastSAM`). Chốt «không thương mại» KHÔNG gỡ ràng buộc AGPL — nó chỉ đổi cái giá phải trả.

=================================================================================================
VÌ SAO TINY, VÀ VÌ SAO KHÔNG PHẢI MobileSAM / EfficientSAM
=================================================================================================
`sam2.1-hiera-tiny` fp32 nặng **155 610 424 B** (bốn file — xem khối «BỐN FILE» dưới). Đó là bản
NHỎ NHẤT của họ SAM 2.1, và nó đã đủ: đo bằng `tests/test_sam.py` trên hai ảnh thật của
`bench/corpus`, một cú bấm giữa người cho mặt nạ **IoU 0,886** (chân dung 1024²) và **0,945**
(ảnh 45 MP) so với mặt nạ chủ thể của BiRefNet (`subject.py` — mốc mà app đã tin để đổi nền),
tràn ra nền **1,2 %** và **2,1 %**. Không có lý do nào để trả thêm 3 lần dung lượng cho
`small`/`base+`.

MobileSAM và EfficientSAM chỉ là ứng viên DỰ PHÒNG cho ca «bản ONNX công khai không chạy được»
(thiếu op, sai opset). Ca ấy KHÔNG xảy ra: cả hai file nạp và chạy sạch trên `onnxruntime 1.19.2`
của bản cài này ngay lần đầu. Nên nhãn trong sổ đăng ký giữ đúng tên thật — **SAM 2.1 tiny** —
chứ không phải một chữ «SAM2» chung chung; xem khối cuối.

=================================================================================================
CPU, VÀ LẦN NÀY COREML KHÔNG CHỈ CHẬM MÀ CÒN NGÃ
=================================================================================================
Đo 04/09/2026 trên chính máy này (Apple Silicon, onnxruntime 1.19.2, trung vị 4–6 lượt):

    encoder   nạp   CPU     75 ms      CoreML  1 949 ms
    encoder   lượt  CPU    640 ms      CoreML  1 261 ms      → CoreML CHẬM gấp 2,0
    decoder   nạp   CPU     41 ms
    decoder   lượt  CPU     15 ms      CoreML  **NGÃ**

Câu cuối là một sự thật cứng, không phải một con số để cân nhắc: đồ thị decoder nhận
`input_boxes` hình dạng động, và một cú bấm chỉ có ĐIỂM thì tensor ấy rỗng (`[1, 0, 4]`) —
CoreML EP từ chối thẳng («has a dynamic shape but the runtime shape has zero elements»). Tức là
đường CoreML **không chạy nổi ca dùng chính**. Nên `RETOUCH_SAM_EP=coreml` vẫn còn (để ai đó đo
lại khi ORT lên bản mới) nhưng mặc định là **CPU**, và ở đây CPU thắng cả hai vế chứ không phải
thắng vì phí nạp như ca `detect.py`.

=================================================================================================
ĐIỂM MẤU CHỐT CỦA CẢ TÍNH NĂNG: **ENCODER CHẠY MỘT LẦN, DECODER CHẠY MỖI CÚ BẤM**
=================================================================================================
SAM tách làm hai phần đúng để làm được việc này, và nếu ta chạy cả hai cho mỗi cú bấm thì đã
vứt đi lý do tồn tại của kiến trúc ấy:

    cú bấm ĐẦU trên một ảnh    encoder 640 ms + decoder 15 ms  =  655 ms
    cú bấm THỨ HAI trở đi                      decoder 15 ms   =   15 ms   ← **nhanh gấp ~43**

655 ms là một khoảng chờ thấy được nhưng chấp nhận được cho cú đầu; 15 ms là **dưới ngưỡng cảm
nhận**, tức là thêm một điểm dương/âm để gọt lại vùng chọn cho cảm giác TỨC THÌ. Đó chính là
trải nghiệm «chỉ vào đâu chọn đó» mà sổ đăng ký hứa. Không có bộ nhớ đệm này thì mỗi lần tinh
chỉnh là 0,65 giây, và người ta sẽ ngừng tinh chỉnh.

Nên `_NHO` (dưới) giữ ba tensor nhúng theo khoá `(đường ảnh, mtime_ns, cỡ file)`. `mtime_ns` +
cỡ file nằm trong khoá chứ không phải chỉ đường dẫn: Đại ca sửa ảnh rồi ghi đè lên chính file ấy
là chuyện thường trong app này, và một bộ nhớ đệm khoá theo tên sẽ trả mặt nạ của tấm CŨ mà
không có gì đỏ lên.

=================================================================================================
TRẦN RAM — HỎI `ramtran`, KHÔNG TỰ ĐỌC LẠI
=================================================================================================
Một mục nhớ = 32·256² + 64·128² + 256·64² số thực 4 byte = **đúng 16 MiB**. Số mục = 2 % RAM
máy, kẹp trong `[1, 6]` (xem `so_o_nho`). Trên máy 16 GB: 327 MB / 16 MiB = 20 ⇒ kẹp còn **6**.
Trần là để một phiên engine chạy cả buổi trên dải phim 300 ảnh không lặng lẽ giữ 5 GB.

Ảnh VÀO không cần trần: encoder LUÔN thu ảnh về 1024² trước khi chạy, nên một file 45 MP và một
file 1 MP tốn RAM như nhau ở phần mạng. Chỗ tốn RAM duy nhất theo khổ ảnh là `core.imread`, và
đó là hàng rào đã có của cả engine.

=================================================================================================
BỐN FILE, KHÔNG PHẢI HAI — VÀ KHÔNG ĐƯỢC ĐỔI TÊN
=================================================================================================
    vision_encoder.onnx                     354 238 B   (đồ thị)
    vision_encoder.onnx_data            134 084 864 B   (trọng số ngoài)
    prompt_encoder_mask_decoder.onnx        213 114 B
    prompt_encoder_mask_decoder.onnx_data 20 958 208 B

`.onnx_data` là **external data** của ONNX: tên file ấy nằm CỨNG bên trong `.onnx`, nên đổi tên
cho «đẹp» là ORT nạp xong đồ thị rồi không tìm thấy trọng số. Hai file phải nằm CÙNG THƯ MỤC.
Đó cũng là lý do bốn cái tên chung chung này được giữ nguyên — chúng ở trong thư mục riêng
`.../SKY_Engine/SAM2` nên không đụng ai.

⚠️ **Ba chuỗi `KHO_CHUNG` ở ba tầng (đây · `sam.rs` · `lib/sam/model.ts`) phải trùng từng ký
tự** — lệch một ký tự thì màn hình báo «đã có model» còn engine đi tìm ở thư mục khác. Cùng
cảnh báo đã dán ở `detect.py`, `esrgan.rs`, `sdcpp.rs`.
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
from . import core, dau_trong_so, ramtran

# ═════════════════════════════════════════════════════════════════════════════════════════════
# KHO TRỌNG SỐ
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: PHẢI TRÙNG TỪNG KÝ TỰ với `KHO_CHUNG` ở `app/src-tauri/src/sam.rs` và `app/src/lib/sam/model.ts`.
KHO_CHUNG = "/Users/Shared/AI_LIBRARY/SKY_Engine/SAM2"

ENV_KHO = "RETOUCH_SAM_KHO"
#: Env ép execution provider: `cpu` | `coreml`. Vắng = CPU (xem bảng đo ở docstring đầu file —
#: CoreML ở đây không chỉ chậm hơn mà còn NGÃ ở ca chỉ-có-điểm).
ENV_EP = "RETOUCH_SAM_EP"

_CAI_DAT = "Library/Application Support/SKY Engine/sam-settings.json"

TEN_ENCODER = "vision_encoder.onnx"
TEN_DECODER = "prompt_encoder_mask_decoder.onnx"
#: Trọng số ngoài — tên nằm CỨNG trong `.onnx`, không đổi được (xem khối «BỐN FILE»).
TEN_ENCODER_DATA = "vision_encoder.onnx_data"
TEN_DECODER_DATA = "prompt_encoder_mask_decoder.onnx_data"

#: Bốn file, theo đúng thứ tự mà bộ tải bên Rust liệt kê — để câu «còn thiếu cái nào» đọc như nhau
#: ở hai tầng.
TEN_FILE: tuple[str, ...] = (TEN_ENCODER, TEN_ENCODER_DATA, TEN_DECODER, TEN_DECODER_DATA)

#: Khổ vào của encoder. SAM 2 **BÓP THẲNG** ảnh về 1024×1024 (không giữ tỉ lệ, không đệm) —
#: khác SAM 1 vốn thu theo cạnh dài rồi đệm. Nhờ vậy phép đổi toạ độ ở đây chỉ là nhân/chia
#: tuyến tính theo từng trục, và một toạ độ chuẩn hoá 0..1 của ảnh gốc CHÍNH LÀ toạ độ chuẩn hoá
#: của khung 1024². Dán một quy ước letterbox của `detect.py` vào đây là lệch mọi gợi ý.
KHO_VAO = 1024

#: Chuẩn hoá của `Sam2ImageProcessorFast` (`preprocessor_config.json` của chính bản xuất này):
#: RGB, chia 255, rồi trừ mean chia std kiểu ImageNet. Cả ba bước đều BẮT BUỘC và cả ba đều hỏng
#: IM LẶNG nếu bỏ — mạng vẫn chạy, vẫn ra mặt nạ, chỉ là mặt nạ sai chỗ.
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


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


def duong_encoder() -> Path:
    return kho() / TEN_ENCODER


def duong_decoder() -> Path:
    return kho() / TEN_DECODER


def thieu_file() -> list[str]:
    """Tên những file CÒN THIẾU. HỎI ĐĨA mỗi lần — cùng lý do `registry._model_state`: trạng thái
    phải ĐO, không phải khai."""
    k = kho()
    try:
        return [t for t in TEN_FILE if not (k / t).is_file()]
    except OSError:
        return list(TEN_FILE)


def co_model() -> bool:
    return not thieu_file()


# ═════════════════════════════════════════════════════════════════════════════════════════════
# LỖI — CÂU TIẾNG NGƯỜI, KHÔNG PHẢI TRACEBACK
# ═════════════════════════════════════════════════════════════════════════════════════════════

class ThieuTrongSo(RuntimeError):
    """Chưa tải trọng số. Kế thừa `RuntimeError` để tầng route của `service.py` (đã bắt
    `Exception` rồi đưa `str(exc)` ra UI) không phải thêm nhánh `except` nào."""


def _thieu() -> ThieuTrongSo:
    con = thieu_file()
    return ThieuTrongSo(
        f"Chưa có trọng số chọn vùng SAM 2.1 trong kho {kho()} — còn thiếu {len(con)}/"
        f"{len(TEN_FILE)} file ({', '.join(con)}). "
        f"Mở Trung tâm cấu hình › Retouch › Chọn vùng để tải (149 MB)."
    )


# ═════════════════════════════════════════════════════════════════════════════════════════════
# SESSION — HAI PHIÊN, NẠP LƯỜI RIÊNG, CÓ KHOÁ
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Hai phiên tách rời chứ không gộp một biến: chúng có phí nạp lệch nhau 15 lần (75 ms · 41 ms)
# và **vòng đời khác nhau** — decoder chạy cho MỌI cú bấm, encoder chỉ chạy khi đổi ảnh. Ngày
# nào cần thả bớt RAM thì thứ thả được là encoder, và một biến gộp thì không thả riêng được.

#: Số đo trên máy này 04/09/2026 — UI dùng để dự báo TRƯỚC cú bấm, y như `detect.MS_MOT_LUOT`.
MS_ENCODER: dict[str, float] = {
    "CPUExecutionProvider": 640.0,
    "CoreMLExecutionProvider": 1_261.0,
}
MS_DECODER: dict[str, float] = {
    "CPUExecutionProvider": 15.0,
}
MS_NAP: dict[str, float] = {
    "CPUExecutionProvider": 116.0,          # 75 (encoder) + 41 (decoder)
    "CoreMLExecutionProvider": 1_949.0,
}

#: Lượt chạy gần nhất — cùng hợp đồng `detect.LAST_MS` / `upscale.LAST_MS`.
LAST_ENCODER_MS: float = 0.0
LAST_DECODER_MS: float = 0.0
LOAD_MS: float = 0.0

_ENC: object | None = None
_DEC: object | None = None
_HONG = False
_EP_DANG_DUNG: str = ""
#: DẤU của BỐN file đã nạp (ASTRA-AUD-006) — xem `dau_trong_so`. Phải đủ bốn: trọng số ngoài
#: (`*.onnx_data`) mới là chỗ chứa gần hết số byte, đổi mình nó thì `.onnx` không nhúc nhích.
_DAU: dau_trong_so.Dau = dau_trong_so.CHUA_NAP
_KHOA_NAP = threading.Lock()


def _thu_tu_ep() -> list[str]:
    """CPU trước, và ở đây CPU thắng cả hai vế — xem bảng đo ở docstring đầu file."""
    ep = (os.environ.get(ENV_EP) or "").strip().lower()
    if ep == "coreml":
        return ["CoreMLExecutionProvider", "CPUExecutionProvider"]
    return ["CPUExecutionProvider"]


def _dau_bon_file() -> dau_trong_so.Dau:
    k = kho()
    return dau_trong_so.dau(*(k / t for t in TEN_FILE))


def _phien() -> tuple[object, object] | None:
    """Cặp `(encoder, decoder)`. Nạp lười, nhớ lại. `None` = thiếu file HOẶC nạp hỏng — người gọi
    phân biệt bằng `co_model()`."""
    global _ENC, _DEC, _HONG, _DAU, LOAD_MS, _EP_DANG_DUNG
    if (_ENC is not None and _DEC is not None) or _HONG:
        if _dau_bon_file() == _DAU:
            return (_ENC, _DEC) if _ENC is not None and _DEC is not None else None
        reset()          # trọng số đã đổi/xoá ⇒ quên phiên VÀ cờ hỏng, rồi nạp lại bên dưới
    with _KHOA_NAP:
        if _ENC is not None and _DEC is not None:
            return _ENC, _DEC
        if _HONG:
            return None
        _DAU = _dau_bon_file()
        if thieu_file():
            return None
        import onnxruntime as ort
        co = ort.get_available_providers()
        for ep in _thu_tu_ep():
            if ep not in co:
                continue
            try:
                t0 = time.perf_counter()
                e = ort.InferenceSession(str(duong_encoder()), providers=[ep])
                d = ort.InferenceSession(str(duong_decoder()), providers=[ep])
                LOAD_MS = (time.perf_counter() - t0) * 1000.0
                _ENC, _DEC, _EP_DANG_DUNG = e, d, ep
                return e, d
            except Exception:            # noqa: BLE001 — EP kế tiếp, không giết cú bấm
                _ENC = _DEC = None
                continue
        _HONG = True
        return None


def ep_dang_dung() -> str:
    return _EP_DANG_DUNG


def loaded() -> bool:
    return _ENC is not None and _DEC is not None


def reset() -> None:
    """Thả phiên + bộ nhớ đệm. Cho `test` và cho đường `/cache/drop`."""
    global _ENC, _DEC, _HONG, _DAU, _EP_DANG_DUNG
    with _KHOA_NAP:
        _ENC = _DEC = None
        _HONG = False
        _DAU = dau_trong_so.CHUA_NAP
        _EP_DANG_DUNG = ""
    xoa_nho()


# ═════════════════════════════════════════════════════════════════════════════════════════════
# BỘ NHỚ ĐỆM NHÚNG — LÝ DO TỒN TẠI CỦA CẢ TÍNH NĂNG (xem khối cùng tên ở docstring đầu file)
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: Một mục = 32·256² + 64·128² + 256·64² float32 = đúng 16 MiB. Hằng này để `so_o_nho` tính trần
#: và để người đọc log biết ngay «6 ô là bao nhiêu RAM».
BYTE_MOT_NHO = (32 * 256 * 256 + 64 * 128 * 128 + 256 * 64 * 64) * 4

#: Phần RAM máy dành cho bộ nhớ đệm nhúng, và hai đầu kẹp. 2 % là con số nhỏ có chủ ý: đây là
#: tiện nghi, không phải năng lực — mất bộ nhớ đệm thì chậm đi, không hỏng.
TY_LE_NHO = 0.02
O_NHO_TOI_THIEU = 1
O_NHO_TOI_DA = 6


def so_o_nho() -> int:
    """Số ảnh giữ được nhúng cùng lúc. Đi hỏi `ramtran` chứ không tự đọc lại RAM — hai chỗ đọc là
    hai chỗ sẽ lệch (cùng lẽ `upscale.tran_pixel_ra`). RAM không đọc được (0) ⇒ 16 GiB, đúng phía
    an toàn mà `ramtran.gioi_han_phien` đã chọn."""
    ram = ramtran.ram_bytes_hieu_luc() or (16 * ramtran.GIB)
    return max(O_NHO_TOI_THIEU, min(O_NHO_TOI_DA, int(ram * TY_LE_NHO // BYTE_MOT_NHO)))


#: Khoá chèn theo thứ tự dùng (Python 3.7+ giữ thứ tự chèn) ⇒ đẩy mục CŨ NHẤT ra khi đầy.
_NHO: dict[tuple, tuple] = {}
_KHOA_NHO = threading.Lock()


def _khoa_anh(p: Path) -> tuple:
    """Khoá bộ nhớ đệm. `mtime_ns` + cỡ file nằm trong khoá chứ không riêng đường dẫn — xem khối
    «ĐIỂM MẤU CHỐT» ở đầu file: app này ghi đè lên chính file ảnh là chuyện thường."""
    st = p.stat()
    return (str(p.resolve()), st.st_mtime_ns, st.st_size)


def xoa_nho() -> int:
    """Thả toàn bộ nhúng, trả SỐ BYTE thật đã thả (không phải số mục) — cùng hợp đồng
    `/cache/drop`, nơi con số ấy hiện thẳng ra màn hình."""
    with _KHOA_NHO:
        n = len(_NHO)
        _NHO.clear()
    return n * BYTE_MOT_NHO


def byte_nho() -> int:
    with _KHOA_NHO:
        return len(_NHO) * BYTE_MOT_NHO


def du_bao_ms(co_nho: bool = False) -> float:
    """Dự báo THÔ cho UI. `co_nho=True` = ảnh này đã có nhúng ⇒ chỉ còn decoder. Cộng phí nạp khi
    phiên chưa dựng — hứa 15 ms rồi bắt chờ 0,7 giây là một lời nói dối đo được bằng mắt."""
    ep = ep_dang_dung() or _thu_tu_ep()[0]
    ms = MS_DECODER.get(ep, 15.0)
    if not co_nho:
        ms += MS_ENCODER.get(ep, 640.0)
    if not loaded():
        ms += MS_NAP.get(ep, 116.0)
    return ms


# ═════════════════════════════════════════════════════════════════════════════════════════════
# ENCODER
# ═════════════════════════════════════════════════════════════════════════════════════════════

def _tien_xu_ly(bgr: np.ndarray) -> np.ndarray:
    """BGR uint8 → tensor `[1,3,1024,1024]` float32 theo đúng `Sam2ImageProcessorFast`.

    BỐN BƯỚC, BỎ BƯỚC NÀO CŨNG HỎNG IM LẶNG: đổi sang **RGB** (cv2 trả BGR), **bóp thẳng** về
    1024² (không giữ tỉ lệ — xem `KHO_VAO`), chia 255, rồi `(x - mean) / std`.
    """
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    nho = cv2.resize(rgb, (KHO_VAO, KHO_VAO), interpolation=cv2.INTER_LINEAR)
    x = nho.astype(np.float32) / 255.0
    x = (x - MEAN) / STD
    return np.ascontiguousarray(x.transpose(2, 0, 1)[None], dtype=np.float32)


def _phien_hoac_nem() -> tuple[object, object]:
    """Cặp phiên, hoặc một CÂU TIẾNG NGƯỜI. Hai câu KHÁC NHAU cho hai sự cố khác nhau: «chưa
    tải» thì bảo người ta đi tải, «tải rồi mà dựng không nổi» thì bảo người ta tải LẠI. Gộp
    thành một câu là để người dùng bấm đúng cái nút không giải quyết được gì — lệ `detect.do`."""
    ph = _phien()
    if ph is not None:
        return ph
    if not co_model():
        raise _thieu()
    raise RuntimeError(
        f"Không dựng được phiên ONNX cho {duong_encoder()} — file có thể hỏng hoặc tải cụt, "
        f"thử xoá rồi tải lại trong Trung tâm cấu hình.")


@nha_model.dung("segment_anything")
def nhung_anh(bgr: np.ndarray) -> tuple:
    """Chạy ENCODER — phần đắt duy nhất. Phơi ra để `phan_vung_file` giữ lại kết quả; xem khối
    «ĐIỂM MẤU CHỐT» ở đầu file."""
    global LAST_ENCODER_MS
    enc, _ = _phien_hoac_nem()
    t0 = time.perf_counter()
    ra = enc.run(None, {enc.get_inputs()[0].name: _tien_xu_ly(bgr)})
    LAST_ENCODER_MS = (time.perf_counter() - t0) * 1000.0
    return tuple(ra)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# DECODER + CHỌN PHƯƠNG ÁN
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Decoder trả **BA** mặt nạ cho một gợi ý, và đó KHÔNG phải ba mức chất lượng — nó là ba câu trả
# lời khác nhau cho một câu hỏi mơ hồ. Đo trên `ffhq/00293.png`, bấm một điểm lên MÁ:
#
#     phương án 0   phủ 69 % khung   điểm SAM 0,38   ← cả người (tóc + thân)
#     phương án 1   phủ 29 % khung   điểm SAM 0,74   ← da mặt
#     phương án 2   phủ 31 % khung   điểm SAM 0,98   ← da mặt + răng
#
# `argmax(điểm SAM)` — công thức mà mọi demo SAM dùng — chọn phương án 2, và **nó không sai**:
# ngón tay chỉ vào cái má thì «cái mặt» đúng là câu trả lời sát nghĩa nhất. Nhưng việc ở đây là
# XOÁ MỘT NGƯỜI LẠ khỏi ảnh cưới, và một cái lỗ hình khuôn mặt trên một người thì không bao giờ
# là thứ ai muốn.
#
# Nên luật chọn là **DIỆN TÍCH LỚN NHẤT**, không phải `argmax(điểm)`. Hai lý do, cả hai đo được:
#
#   · SAI VỀ PHÍA NÀO THÌ CHỮA ĐƯỢC. Mặt nạ rộng quá thì cầm cọ tô bớt — đường ấy đã có, đã được
#     `gotMatNa` canh, và mũi YOLOX đã trả giá một lần để nó chạy đúng trên nét máy sinh. Mặt nạ
#     hẹp quá thì để lại một vành vật thừa quanh chỗ vừa vá, và không cây cọ nào lấy lại được
#     phần LaMa đã vá sai.
#   · «CÁI NÀO TO NHẤT» LÀ MỘT PHÉP ĐẾM, không phải một niềm tin về thứ tự kênh. Đo trên 5 ca ở
#     hai ảnh thật của `bench/corpus`, phương án lớn nhất luôn là VẬT (cả người 0,72 · bông phấn
#     trong tay 0,025 · mảng phông 0,23) chứ chưa lần nào là «cả bức ảnh».
#
# Và cả ba phương án vẫn được TRẢ RA (`phuongAn`) kèm diện tích + điểm, để app cho bấm «Hẹp hơn»
# mà không phải chạy lại encoder — 15 ms cho một lần đổi ý, thay vì 655 ms.
#
# ─── GIỚI HẠN THẬT CỦA ĐIỂM ÂM, ĐO ĐƯỢC VÀ PHẢI NÓI RA ───────────────────────────────────────
# Điểm âm CÓ tác dụng, và đo được: một điểm âm trơ trọi cho mặt nạ **rỗng** (diện tích 0,000);
# đổi nhãn của điểm thứ hai từ dương sang âm co mặt nạ từ **0,605 xuống 0,231** (−62 %).
#
# Nhưng nó KHÔNG đục được một lỗ giữa một vật mà SAM tin là một khối liền: chấm âm lên tóc, lên
# áo len, lên gấu váy của chính người đang chọn chỉ đổi diện tích 0,698 → 0,691 (−1 %). Đó là
# SAM đang đúng chứ không phải đang hỏng — nó trả lời «vật nào», không phải «vùng nào». Ai muốn
# khoét một mảng giữa vật thì công cụ đúng là CÂY CỌ TÔ BỚT đang có, và giao diện phải nói vậy
# thay vì mời người ta chấm âm mười lần rồi kết luận tính năng hỏng.


#: Mặt nạ được phép RỘNG HƠN hộp gợi ý tối đa bấy nhiêu lần trước khi bị coi là «vật khác».
#: 1,6 chứ không 1,0: mặt nạ đã NỞ (`no`) và hộp của một bộ dò ôm sát vật nên mặt nạ đúng vẫn
#: thò ra ngoài hộp một vành mỏng; nhưng một mặt nạ gấp mười hộp thì không còn là vật trong hộp.
TRAN_TRAN_HOP = 1.6


def _chon_phuong_an(dien_tich: np.ndarray, diem: np.ndarray | None = None,
                    dien_tich_hop: float | None = None) -> int:
    """
    Chọn một trong ba phương án. HAI LUẬT cho HAI loại gợi ý, và chúng KHÔNG đổi chỗ được:

      · CHỈ CÓ CHẤM  ⇒ **diện tích lớn nhất** (khối chú thích ngay trên). Chấm không nói vật
        to hay nhỏ, và sai về phía rộng thì cọ tô bớt chữa được.
      · CÓ HỘP       ⇒ **điểm iou cao nhất trong những phương án còn nằm trong hộp** (diện tích
        ≤ hộp × `TRAN_TRAN_HOP`). Hộp ĐÃ nói vật to bao nhiêu — nó là câu trả lời của bộ dò —
        nên phương án tràn khỏi hộp là một vật KHÁC chứ không phải «vật này, rộng hơn».

    VÌ SAO PHẢI TÁCH, ĐO ĐƯỢC (05/09, `demo_train_6.jpg.jpg` 5464×8192, người cầm điện thoại):
    hộp «cell phone 0,86» choán 3,2 % khung. Gợi ý bằng chấm giữa điện thoại, luật «lớn nhất»
    chọn phương án **52,4 % khung** (cả người, iou 0,047) thay vì 1,4 % (điện thoại, iou 0,946)
    — đúng ca «chọn điện thoại, xoá cả người» của FEEDBACK 05/09 §1.4. Gợi ý bằng HỘP, cả ba
    phương án đều ôm sát điện thoại (1,2–1,8 %, iou 0,87–0,96) và luật iou chọn đúng cái sát
    nhất. Không phương án nào lọt trần thì lùi về argmax iou — vẫn là câu trả lời sát hộp nhất.
    """
    if dien_tich_hop is None or diem is None or dien_tich_hop <= 0.0:
        return int(np.argmax(dien_tich))
    tran = float(dien_tich_hop) * TRAN_TRAN_HOP
    hop_le = np.nonzero(dien_tich <= tran)[0]
    if hop_le.size == 0:
        return int(np.argmax(diem))
    return int(hop_le[int(np.argmax(diem[hop_le]))])


# ═════════════════════════════════════════════════════════════════════════════════════════════
# MẶT NẠ → DẢI NGANG
# ═════════════════════════════════════════════════════════════════════════════════════════════
# VÌ SAO DẢI NGANG chứ không phải đường viền đa giác: engine vá (`healing._stroke_mask`) vẽ một
# DẢI bề rộng `2r` dọc theo đường đi bằng `cv2.polylines`, nên một đường viền chạy quanh vật chỉ
# vá đúng cái viền và để nguyên ruột — đúng cái bẫy mà `netTuHop` của `lib/aiErase.ts` đã ghi
# lại. Lấp bằng những dải ngang là làm cùng một việc với hợp đồng ĐANG CHẠY.
#
# VÌ SAO KHÔNG TRẢ MỘT ẢNH PNG MẶT NẠ: app phải đổi nó thành `LocalMaskStroke` để cây cọ tô thêm
# / tô bớt lên trên được, và phép đổi ấy là dò biên trong webview cho thứ engine vừa biết sẵn.

#: Số làn ngang tối đa cho MỘT mặt nạ. 64 làn trên một vật choán cả khung là mỗi làn ~1,5 % chiều
#: cao — đủ để bám hình người; nhiều hơn chỉ đội số nét phải đi qua JSON và số Ô mà LaMa phải
#: chạy nối nhau.
LAN_TOI_DA = 64
#: Trần số DẢI trả về. Một mặt nạ răng cưa (lá cây, tóc bay) có thể cho hàng chục đoạn mỗi làn.
DAI_TOI_DA = 240

#: NỞ mặt nạ trước khi cắt dải, theo phần trăm cạnh NGẮN của ảnh. Cùng lý do `NO_HOP` của
#: `lib/aiErase.ts`: SAM cắt sát VẬT, còn thứ phải xoá là vật CỘNG cái bóng và cái viền nhoè của
#: nó — vá đúng khít biên để lại một đường viền ma mà mắt thấy ngay còn phép đo thì không. 0,6 %
#: chứ không 4 % của ca hộp: mặt nạ đã ôm sát nên chỉ cần một vành mỏng, và nở tay ở đây là ăn
#: lại đúng phần nền mà cả module này sinh ra để tránh.
NO_MAC_DINH = 0.006


def _canvas(w: int, h: int) -> tuple[int, int]:
    """Khổ khung làm việc để cắt dải. Cạnh dài kẹp ở 1024 — mặt nạ của model sinh ra ở lưới 256²
    rồi nội suy lên, nên một khung lớn hơn chỉ cho biên mượt hơn chứ KHÔNG thêm chi tiết nào.
    Nó cũng là thứ giữ RAM phẳng: một ảnh 45 MP và một ảnh 1 MP cắt dải trên cùng một khung."""
    canh = max(w, h)
    if canh <= KHO_VAO:
        return max(1, w), max(1, h)
    r = KHO_VAO / canh
    return max(1, int(round(w * r))), max(1, int(round(h * r)))


def cat_dai(mat: np.ndarray, lan: int = LAN_TOI_DA) -> tuple[list[list[float]], float]:
    """
    Mặt nạ nhị phân `[H,W]` → `(dai, cao)`, mọi số CHUẨN HOÁ 0..1 theo khung của chính mặt nạ.

    Mỗi phần tử `dai` là `[y_tâm, x_trái, x_phải]` của một đoạn liền. `cao` là chiều cao MỘT làn
    theo trục dọc (app đổi ra bán kính nét).

    Làn lấy **hợp của mọi dòng trong làn** (`np.any`) chứ không lấy dòng giữa: một cái chân người
    hẹp dần sẽ biến mất ở dòng giữa của làn cuối, và một mặt nạ hụt mất bàn chân là một vệt nền
    còn lại sau khi vá — đúng loại lỗi mắt thấy mà phép đo diện tích không thấy. Hợp làm mặt nạ
    NỞ RA theo trục dọc đúng nửa làn ở hai đầu; đó là phía an toàn.

    Hàm THUẦN — `test_sam.py` gọi thẳng bằng mặt nạ dựng tay, không cần trọng số.
    """
    h, w = mat.shape[:2]
    if h == 0 or w == 0 or not mat.any():
        return [], 0.0
    ys = np.nonzero(mat.any(axis=1))[0]
    y0, y1 = int(ys[0]), int(ys[-1]) + 1
    so_lan = max(1, min(int(lan), y1 - y0))
    buoc = (y1 - y0) / so_lan

    ra: list[list[float]] = []
    for i in range(so_lan):
        a = y0 + int(round(i * buoc))
        b = max(a + 1, y0 + int(round((i + 1) * buoc)))
        hang = mat[a:b].any(axis=0)
        if not hang.any():
            continue
        # Biên đoạn chạy: so hàng với chính nó dịch một ô. Rẻ hơn hẳn một vòng Python trên 1024 ô.
        d = np.diff(np.concatenate(([0], hang.view(np.uint8), [0])))
        dau = np.nonzero(d == 1)[0]
        cuoi = np.nonzero(d == -1)[0]
        yc = (a + b) / 2.0 / h
        for s, e in zip(dau, cuoi):
            ra.append([round(float(yc), 6),
                       round(float(s) / w, 6),
                       round(float(e) / w, 6)])
    # Đoạn DÀI đứng trước: trần `DAI_TOI_DA` cắt đuôi, và thứ đáng giữ lại là thân vật chứ không
    # phải mấy hạt lẻ một pixel ở rìa.
    ra.sort(key=lambda d: d[2] - d[1], reverse=True)
    return ra[:DAI_TOI_DA], round(float(buoc / h), 6)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# CHỌN VÙNG
# ═════════════════════════════════════════════════════════════════════════════════════════════

def _diem_vao(diem, nhan) -> tuple[np.ndarray, np.ndarray, int]:
    """Gợi ý điểm chuẩn hoá 0..1 → tensor của đồ thị (toạ độ trong khung 1024², `[1,1,N,2]`)."""
    if not diem:
        return (np.zeros((1, 1, 0, 2), np.float32), np.zeros((1, 1, 0), np.int64), 0)
    p = np.asarray(diem, dtype=np.float32).reshape(-1, 2) * KHO_VAO
    if nhan is None:
        l = np.ones((p.shape[0],), np.int64)
    else:
        l = np.asarray(nhan, dtype=np.int64).reshape(-1)
    if l.shape[0] != p.shape[0]:
        raise ValueError(f"số nhãn ({l.shape[0]}) khác số điểm ({p.shape[0]})")
    return p[None, None], l[None, None], int(p.shape[0])


def _hop_vao(hop) -> np.ndarray:
    """Hộp `[x, y, w, h]` chuẩn hoá → `[1,1,4]` kiểu `x0,y0,x1,y1` trong khung 1024²."""
    if hop is None:
        return np.zeros((1, 0, 4), np.float32)
    x, y, w, h = (float(v) for v in hop)
    return np.array([[[x * KHO_VAO, y * KHO_VAO, (x + w) * KHO_VAO, (y + h) * KHO_VAO]]], np.float32)


@nha_model.dung("segment_anything")
def giai_ma(nhung: tuple, diem=None, nhan=None, hop=None) -> tuple[np.ndarray, np.ndarray]:
    """
    DECODER trần: `(điểm iou [3], logit [3, 256, 256])` cho MỘT gợi ý trên nhúng đã có — logit trên lưới
    256² của khung ĐÃ BÓP về 1024² (toạ độ chuẩn hoá 0..1 trùng khung gốc theo từng trục). `phan_vung`
    (tab AI) và phép bám vật qua các khung (`mat_na_vat`, HM-AI-15) cùng đi qua đây — một lời gọi decoder,
    không bản chép thứ hai. Ném `ValueError` khi gợi ý rỗng/lệch.
    """
    global LAST_DECODER_MS
    _, dec = _phien_hoac_nem()
    ip, il, so_diem = _diem_vao(diem, nhan)
    if so_diem == 0 and hop is None:
        raise ValueError("thiếu gợi ý: cần ít nhất một điểm hoặc một hộp")
    t0 = time.perf_counter()
    ra = dec.run(None, {
        "input_points": ip, "input_labels": il, "input_boxes": _hop_vao(hop),
        "image_embeddings.0": nhung[0],
        "image_embeddings.1": nhung[1],
        "image_embeddings.2": nhung[2],
    })
    LAST_DECODER_MS = (time.perf_counter() - t0) * 1000.0
    return np.asarray(ra[0]).reshape(-1), np.asarray(ra[1])[0, 0]


@nha_model.dung("segment_anything")
def phan_vung(bgr: np.ndarray | None, diem=None, nhan=None, hop=None, *,
              phuong_an: int | None = None, no: float = NO_MAC_DINH,
              lan: int = LAN_TOI_DA, nhung: tuple | None = None,
              kho_anh: tuple[int, int] | None = None) -> dict:
    """
    Chọn vùng theo gợi ý trên một ảnh BGR uint8. Trả bản khai đã mô tả ở `phan_vung_file`.

    `nhung` cho phép người gọi bơm nhúng lấy từ bộ nhớ đệm vào — đó là toàn bộ lý do tách hàm
    này khỏi `phan_vung_file`: phần thuần không được đi hỏi đĩa, và phần đắt nhất (encoder) phải
    bỏ qua được. Khi có `nhung` thì `bgr` được phép là `None` và `kho_anh=(h, w)` thay chỗ nó —
    tấm ảnh 45 MP không được giải nén lại chỉ để lấy hai con số đã biết.

    Ném `ThieuTrongSo` khi chưa tải model, `ValueError` khi gợi ý rỗng hoặc lệch. KHÔNG trả mặt
    nạ rỗng thay cho lỗi — «đã chạy, không thấy gì» và «chưa chạy được» là hai câu khác nhau,
    và trộn chúng là bắt người dùng đoán.
    """
    _phien_hoac_nem()
    if nhung is None:
        if bgr is None or bgr.size == 0:
            raise ValueError("ảnh rỗng")
        if bgr.ndim == 2:
            bgr = cv2.cvtColor(bgr, cv2.COLOR_GRAY2BGR)
        elif bgr.shape[2] == 4:
            bgr = bgr[:, :, :3]
        h, w = bgr.shape[:2]
    else:
        if not kho_anh:
            raise ValueError("có nhúng thì phải kèm kho_anh=(h, w)")
        h, w = int(kho_anh[0]), int(kho_anh[1])

    _, _, so_diem = _diem_vao(diem, nhan)
    if so_diem == 0 and hop is None:
        raise ValueError("thiếu gợi ý: cần ít nhất một điểm hoặc một hộp")

    tu_nho = nhung is not None
    if not tu_nho:
        nhung = nhung_anh(bgr)

    iou, logit = giai_ma(nhung, diem, nhan, hop)            # [3] · [3, 256, 256]

    cw, ch = _canvas(w, h)
    # Nở bằng một đĩa, KHÔNG phải hình vuông: một mặt nạ vuông-hoá ở góc là một góc nền bị ăn.
    r_no = int(round(max(0.0, float(no)) * min(w, h) * (cw / max(1, w))))
    nhan_no = (cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r_no + 1, 2 * r_no + 1))
               if r_no >= 1 else None)

    mats: list[np.ndarray] = []
    for k in range(logit.shape[0]):
        m = cv2.resize(logit[k], (cw, ch), interpolation=cv2.INTER_LINEAR) > 0.0
        if nhan_no is not None:
            m = cv2.dilate(m.view(np.uint8), nhan_no).view(bool)
        mats.append(m)
    dt = np.array([float(m.mean()) for m in mats], np.float32)

    # Diện tích hộp gợi ý (tỉ lệ khung) — đưa cho phép chọn để nó biết vật to bao nhiêu.
    dt_hop = None
    if hop is not None:
        _, _, hw, hh = (float(v) for v in hop)
        dt_hop = max(0.0, hw) * max(0.0, hh)
    chon = int(phuong_an) if phuong_an is not None else _chon_phuong_an(dt, iou, dt_hop)
    chon = max(0, min(len(mats) - 1, chon))
    mat = mats[chon]

    dai, cao_lan = cat_dai(mat, lan=lan)
    # `cao` chuẩn hoá theo CẠNH DÀI, không theo chiều cao khung: `LocalMaskStroke.radius` của app
    # là tỉ lệ cạnh dài, và trộn hai quy ước là lệch bán kính nét theo tỉ lệ khung — đúng cái bẫy
    # mà `gotMatNa` đã ghi lại một lần.
    cao = round(float(cao_lan * ch / max(1, max(cw, ch))), 6)

    ys, xs = np.nonzero(mat)
    if ys.size:
        hop_ty_le = [round(float(xs.min()) / cw, 6), round(float(ys.min()) / ch, 6),
                     round(float(xs.max() + 1 - xs.min()) / cw, 6),
                     round(float(ys.max() + 1 - ys.min()) / ch, 6)]
    else:
        hop_ty_le = [0.0, 0.0, 0.0, 0.0]

    return {
        "dai": dai,
        "cao": cao,
        "hopTyLe": hop_ty_le,
        "dienTich": round(float(dt[chon]), 6),
        "diem": round(float(iou[chon]), 4),
        "chon": chon,
        "phuongAn": [{"i": k, "diem": round(float(iou[k]), 4), "dienTich": round(float(dt[k]), 6)}
                     for k in range(len(mats))],
        "khung": {"w": int(w), "h": int(h)},
        "luoi": {"w": int(cw), "h": int(ch)},
        "soDiem": so_diem,
        "no": round(float(no), 5),
        "tuNho": tu_nho,
        "msEncoder": 0.0 if tu_nho else round(LAST_ENCODER_MS, 1),
        "msDecoder": round(LAST_DECODER_MS, 1),
        "ep": ep_dang_dung(),
    }


@nha_model.dung("segment_anything")
def phan_vung_file(duong: str, diem=None, nhan=None, hop=None, *,
                   phuong_an: int | None = None, no: float = NO_MAC_DINH,
                   lan: int = LAN_TOI_DA) -> dict:
    """
    Bản khai cho `POST /segment`. Đọc file, **tra bộ nhớ đệm nhúng**, chọn vùng.

    Đây là chỗ DUY NHẤT chạm bộ nhớ đệm — `phan_vung` ở trên cố ý không biết gì về đĩa, để
    `test_sam.py` gọi được nó với nhúng dựng tay.

    Đọc bằng `core.imread` (BGR, đúng hệ mà `_tien_xu_ly` chờ; cửa đọc chung — HEIC/RAW/ICC/
    đường dẫn Unicode, xem `detect.do_file`). Ảnh không mở được ⇒
    `FileNotFoundError` với câu chỉ đúng file — `imread` trả `None` lặng lẽ cho cả file thiếu lẫn
    file hỏng, và để `None` ấy đi tiếp là một `AttributeError` ở tận đáy.
    """
    p = Path(duong)
    if not p.is_file():
        raise FileNotFoundError(f"không thấy ảnh: {duong}")
    # Phiên phải dựng TRƯỚC khi đọc một file 45 MP: thiếu trọng số thì câu trả lời đúng là
    # «chưa tải model», và bắt người dùng chờ 2 giây giải nén JPEG để nghe câu ấy là vô ích.
    if _phien() is None and not co_model():
        raise _thieu()

    khoa = _khoa_anh(p)
    with _KHOA_NHO:
        muc = _NHO.get(khoa)
        if muc is not None:              # chạm ⇒ đẩy về cuối (mục cũ nhất mới là mục bị hất)
            _NHO[khoa] = _NHO.pop(khoa)

    if muc is None:
        bgr = core.imread(p, cv2.IMREAD_COLOR)
        if bgr is None:
            raise FileNotFoundError(f"không mở được ảnh (định dạng lạ hoặc file hỏng): {duong}")
        hw = (int(bgr.shape[0]), int(bgr.shape[1]))
        nhung = nhung_anh(bgr)
        ra = phan_vung(None, diem, nhan, hop, phuong_an=phuong_an, no=no, lan=lan,
                       nhung=nhung, kho_anh=hw)
        ra["tuNho"] = False
        ra["msEncoder"] = round(LAST_ENCODER_MS, 1)
        # Ghi vào sổ SAU khi chạy xong: một lượt hỏng giữa chừng (decoder ném, gợi ý lệch) không
        # được để lại dấu vết của một việc chưa xong.
        with _KHOA_NHO:
            _NHO[khoa] = (nhung, hw)
            while len(_NHO) > so_o_nho():
                _NHO.pop(next(iter(_NHO)))
        return ra

    # Nhúng có rồi ⇒ KHÔNG giải nén lại ảnh. Đây là nửa còn lại của phép tăng tốc: một ảnh
    # cưới 45 MP mất hàng trăm ms chỉ để `imread`, tức là cùng bậc với chính encoder — bỏ
    # qua nó mới đưa cú bấm thứ hai xuống dưới ngưỡng cảm nhận thật sự.
    return phan_vung(None, diem, nhan, hop, phuong_an=phuong_an, no=no, lan=lan,
                     nhung=muc[0], kho_anh=muc[1])


def trang_thai() -> dict:
    """Bản khai cho `GET /segment` — mọi trường ĐO lúc hỏi, không nhớ từ lần trước."""
    thieu = thieu_file()
    return {
        "sanSang": not thieu,
        "kho": str(kho()),
        "file": list(TEN_FILE),
        "thieu": thieu,
        "ep": ep_dang_dung(),
        "epUuTien": _thu_tu_ep()[0],
        "daNap": loaded(),
        "msDuBao": round(du_bao_ms(False), 1),
        "msDuBaoCoNho": round(du_bao_ms(True), 1),
        "soONho": so_o_nho(),
        "byteNho": byte_nho(),
        "lanToiDa": LAN_TOI_DA,
        "no": NO_MAC_DINH,
    }


__all__ = [
    "KHO_CHUNG", "TEN_FILE", "KHO_VAO", "LAN_TOI_DA", "DAI_TOI_DA", "NO_MAC_DINH",
    "BYTE_MOT_NHO", "MS_ENCODER", "MS_DECODER", "MS_NAP",
    "LAST_ENCODER_MS", "LAST_DECODER_MS", "LOAD_MS",
    "ThieuTrongSo",
    "kho", "duong_encoder", "duong_decoder", "thieu_file", "co_model", "reset",
    "ep_dang_dung", "loaded", "du_bao_ms", "so_o_nho", "xoa_nho", "byte_nho",
    "cat_dai", "phan_vung", "phan_vung_file", "trang_thai",
]


# Vào sổ nhả-khi-rảnh (HM-AI-13) — dùng lại `reset()` sẵn có, xem `nha_model.py`.
nha_model.khai("segment_anything", reset, loaded)
