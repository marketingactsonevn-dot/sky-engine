#!/usr/bin/env python3
"""
Dựng môi trường engine — CHẠY ĐƯỢC TRÊN CẢ macOS VÀ WINDOWS.

    python engine/bootstrap.py                # dựng venv + cài thư viện + tải model
    python engine/bootstrap.py --model-only   # chỉ tải model
    python engine/bootstrap.py --check        # chỉ kiểm tra, không cài gì

Chạy bằng Python HỆ THỐNG (không phải python trong venv) — nó là thứ tạo ra venv.

=================================================================================================
NHỮNG CHỖ macOS VÀ WINDOWS KHÁC NHAU, VÀ ĐÃ XỬ LÝ Ở ĐÂY
=================================================================================================
1. ĐƯỜNG DẪN PYTHON TRONG VENV
       macOS/Linux   .venv/bin/python
       Windows       .venv/Scripts/python.exe
   Hardcode một trong hai là hỏng bên còn lại. Xem `venv_python()`.

2. TẢI FILE
   `curl` có trên macOS mặc định, Windows thì `curl.exe` chỉ có từ Win10 1803 và hành vi khác.
   Dùng `urllib` của Python — có sẵn ở mọi nơi, và báo lỗi rõ ràng hơn.

3. ĐƯỜNG DẪN CÓ DẤU TIẾNG VIỆT
   Thư mục dự án tên "App chỉnh ảnh", "Demo" / "Ảnh Raw demo". Trên Windows, `cv2.imread`/`imwrite` sẽ
   HỎNG IM LẶNG với các đường dẫn này vì chúng gọi `fopen` của C (dùng ANSI codepage, không
   phải UTF-8). Engine đã có `core.imread`/`core.imwrite` để vòng qua — script này kiểm tra
   lại điều đó ở bước `--check`.

4. GIỚI HẠN 260 KÝ TỰ CỦA WINDOWS
   Đường dẫn dài hơn sẽ lỗi trừ khi bật long-path. `--check` cảnh báo trước khi thành vấn đề.
   Đo bằng đường dẫn TƯƠNG ĐỐI, không phải tuyệt đối — xem `_check_path_limit()`: máy đang
   chạy là macOS, thư mục dự án ở đây dài bao nhiêu không nói lên điều gì về máy Windows.

5. ENCODING KHI IN RA CONSOLE
   Console Windows mặc định không phải UTF-8, in tiếng Việt sẽ ném UnicodeEncodeError.
   Xem `_setup_console()`.

6. GHI ĐÈ FILE MODEL ĐANG ĐƯỢC MỞ
   TFLite mmap thẳng file model từ đĩa. Trên POSIX, thay file đang mở là chuyện thường; trên
   Windows nó ném PermissionError. Chỉ gặp với `--force-model` khi app còn chạy — xem
   `_install()`, nó dịch lỗi hệ thống thành câu người dùng làm được gì.
"""

from __future__ import annotations

import argparse
import os
import platform
import subprocess
import sys
import urllib.request
from pathlib import Path
from typing import NamedTuple

ROOT = Path(__file__).resolve().parent
VENV = ROOT / ".venv"
MODELS = ROOT / "models"


class ModelSpec(NamedTuple):
    """
    Một file model cần có mặt trong `models/`.

    `magic` là vài byte nhận dạng ĐỊNH DẠNG, không phải checksum. Không ghim checksum vì cả hai
    URL đều trỏ vào bản "latest"/versioned của Google — ghim hash là tự hẹn ngày build đỏ vì một
    thứ không hỏng. Nhưng `min_bytes` một mình thì không đủ: mạng công ty trả về trang đăng nhập
    vẫn là "một file", và một file HTML 2 KB thì `min_bytes` bắt được, còn phản hồi lỗi dài thì
    không. Kiểm định dạng bắt cả hai kiểu.
    """
    file: Path
    url: str | None
    min_bytes: int
    magic: bytes
    what: str
    #: Chỉ đường LÀM LẠI file, dành cho model TỰ DỰNG (`url=None`).
    #:
    #: Vì sao cần thêm một trường nữa thay vì cứ để `url` rồi tải: có model không có chỗ tải.
    #: `eyelash_matting_768.onnx` được xuất tại chỗ từ trọng số PyTorch nằm trên một thư mục
    #: Google Drive — Drive không cho URL tải trực tiếp ổn định (link đổi, có trang chắn
    #: "quét virus" với file lớn), nên `urlopen` sẽ nhận về trang HTML chứ không phải model.
    #: Khai `url=None` là nói thẳng điều đó, thay vì ghim một URL sẽ hỏng vào ngày nào đó.
    #: Bù lại, MỌI CHỖ báo lỗi phải chỉ đúng đường — bảo người ta "chạy --model-only" cho một
    #: file không tải được là đẩy họ vào vòng lặp vô nghĩa. Xem `_fetch_one()` và `check()`.
    build: str | None = None


#: Model tìm 468 mốc trên mặt + ma trận tư thế. Thiếu nó là không có bước chân dung nào chạy.
LANDMARKER = ModelSpec(
    file=MODELS / "face_landmarker.task",
    url=("https://storage.googleapis.com/mediapipe-models/face_landmarker/"
         "face_landmarker/float16/1/face_landmarker.task"),
    min_bytes=3_000_000,
    magic=b"PK\x03\x04",          # .task là một file zip (bundle nhiều tflite bên trong)
    what="face landmarker (3.8 MB)")

#: Model phân vùng 6 lớp: 0 nền · 1 tóc · 2 da người · 3 da mặt · 4 quần áo · 5 khác.
#: Dùng để đặt ĐÚNG CHỖ mask da — FACE_OVAL chỉ là hình bầu dục xấp xỉ, ở quai hàm nó cắt vào
#: trong da hoặc tràn ra nền, và không có bộ lọc màu nào sửa được một đường biên đặt sai chỗ.
#: Apache-2.0 nên dùng được cho công cụ studio thương mại (khác CelebAMask-HQ: chỉ nghiên cứu).
SEGMENTER = ModelSpec(
    file=MODELS / "selfie_multiclass_256x256.tflite",
    url=("https://storage.googleapis.com/mediapipe-models/image_segmenter/"
         "selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite"),
    min_bytes=15_000_000,
    magic=b"TFL3",                # mã định dạng nằm ngay đầu flatbuffer của TFLite
    what="segmenter đa lớp (16.4 MB)")

#: Model tách CHỦ THỂ ở 1024² — BiRefNet_lite. Dùng cho việc ĐỔI NỀN, và chỉ việc đó.
#:
#: Vì sao cần thêm một model phân vùng nữa khi đã có SEGMENTER: cái kia chạy ở 256², thừa sức
#: cho bốn thanh làm sạch phông nhưng bệt hết biên tóc. Đo trên ba ảnh mẫu, nó nuốt sạch sợi tóc
#: rơi ngang mặt và biến bím tóc thành một dải trơn. Ghép người lên nền mới bằng mặt nạ đó là ra
#: ngay "ảnh cắt dán". Xem `retouch/subject.py`.
#:
#: MIT, cả trọng số gốc lẫn bản xuất ONNX — giấy phép sạch nhất trong bốn file của `models/`.
#:
#: Bản ĐẦY ĐỦ (928 MB) đã tải về, đo, rồi loại: lệch trung bình 0.0022 so với bản lite, tức dưới
#: mức nhìn thấy được, mà nặng gấp 4.1 lần và chậm gấp đôi.
SUBJECT = ModelSpec(
    file=MODELS / "birefnet_lite.onnx",
    url=("https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/main/"
         "onnx/model.onnx"),
    min_bytes=200_000_000,
    magic=b"\x08",               # protobuf field 1 (ir_version) — byte đầu của mọi file ONNX
    what="tách chủ thể BiRefNet_lite (214 MB)")

#: LaMa inpainting (Samsung AI) — backend VÁ SINH DA cho retouch (mụn/tóc con/nếp nhăn).
#: Apache-2.0 cả trọng số gốc (saic-mdal/lama) lẫn bản ONNX (Carve/LaMa-ONNX) — sạch, thương
#: mại được. Đang chạy ở vá nếp nhăn (`wrinkle`), vá mụn (`blemish`), xoá bằng AI và gỡ
#: watermark video (`tools/wm_lama.py`) — xem `retouch/inpaint_lama.py`.
INPAINT = ModelSpec(
    file=MODELS / "lama_fp32.onnx",
    url="https://huggingface.co/Carve/LaMa-ONNX/resolve/main/lama_fp32.onnx",
    min_bytes=190_000_000,
    magic=b"\x08",
    what="vá sinh da LaMa fp32 (208 MB)")

#: Tách MI MẮT ra khỏi nền — EyelashNet (SIGGRAPH Asia 2021), xương sống GCA-Matting.
#: Vào crop mắt 768×768, ra alpha matte TỪNG SỢI MI THẬT của chính người trong ảnh.
#:
#: Đây là hạ tầng cho thanh MASCARA: có matte sợi thật thì tô đậm/dày đúng sợi của người ta.
#: Hướng dán "sprite" mi dựng sẵn đã thử và LOẠI — nó dán cùng một bộ mi cho mọi khuôn mặt và
#: vỡ hẳn ở mắt nhắm; model này bám đúng mi từng người (đo trên 18/18 mắt).
#:
#: KHÔNG CÓ CHỖ TẢI: trọng số gốc `best_model.pth` nằm trên thư mục Google Drive của nhóm tác
#: giả, và file .onnx này thì không tồn tại ở đâu trên mạng — nó được xuất tại máy từ bản
#: vendor. Nên `url=None` và `build` chỉ đường làm lại. Xem `build` bên dưới.
#:
#: GIẤY PHÉP: PHI THƯƠNG MẠI. README của EyelashNet nói rõ "The code, pretrained models and
#: dataset are available for non-commercial research purposes only". File LICENSE trong repo
#: ghi MIT nhưng đó là giấy phép THỪA KẾ TỪ GCA-Matting (Copyright 2019 Li Yaoyi) cho phần mã
#: — nó KHÔNG nới điều kiện mà nhóm EyelashNet đặt cho TRỌNG SỐ. Chủ dự án đã xác nhận
#: 31/07/2026 rằng app dùng NỘI BỘ, không thương mại, nên dùng được. Cùng diện với
#: `segformer-fp-1024.onnx`; xem sổ giấy phép (`NON_COMMERCIAL_OK`) dưới `MODEL_SPECS`.
EYELASH = ModelSpec(
    file=MODELS / "eyelash_matting_768.onnx",
    url=None,
    min_bytes=95_000_000,
    magic=b"\x08",               # protobuf field 1 (ir_version) — byte đầu của mọi file ONNX
    what="tách mi mắt EyelashNet 768 (101 MB)",
    build="tự dựng, KHÔNG tải được — xuất từ checkpoint EyelashNet (không kèm trong kho) "
          "bằng export_eyelash_onnx.py trong venv có torch")

#: Phân vùng KHUÔN MẶT theo bộ phận — EasyPortrait SegFormer-B0, dùng bởi `retouch/faceparse.py`.
#:
#: VÌ SAO NÓ TỪNG KHÔNG CÓ MẶT Ở ĐÂY, VÀ VÌ SAO ĐÓ LÀ MỘT LỖ HỔNG:
#: file này vốn chỉ được nhắc trong sổ giấy phép (`NON_COMMERCIAL_OK`) — tức là
#: bảng "đã duyệt giấy phép" biết nó, còn bảng "phải có mặt để app chạy" thì không. Hệ quả trên
#: một máy mới: `bootstrap` báo đủ model, `check` báo models/ sạch, mà `faceparse.MODEL` trỏ vào
#: một đường dẫn KHÔNG tồn tại. Không có tiếng nổ nào — mask da lặng lẽ rơi về nhánh YCrCb dự
#: phòng, và nhánh đó đã đo được là sập 72–75% khi đèn ám xanh (b* −18). Nghĩa là app vẫn chạy,
#: chỉ là chỉnh da sai ở đúng những tấm khó. Đó là kiểu hỏng tệ nhất của repo này: im lặng.
#:
#: KHÔNG CÓ CHỖ TẢI, cùng lý do với EyelashNet nhưng khác đường: trọng số gốc là checkpoint
#: mmsegmentation `.pth`, và bản `.onnx` được xuất TẠI MÁY bằng `bench/convert_easyportrait.py`
#: (script tự dựng venv tạm có torch rồi tự chạy lại trong đó). Nên `url=None` và `build` chỉ
#: đúng lệnh, thay vì ghim một URL sẽ hỏng.
#:
#: GIẤY PHÉP: PHI THƯƠNG MẠI (EasyPortrait — CC BY-NC-SA). Cùng diện với EyelashNet; Đại ca đã
#: xác nhận 31/07/2026 app dùng NỘI BỘ. Quyết định ghi ở `NON_COMMERCIAL_OK`.
FACEPARSE = ModelSpec(
    file=MODELS / "segformer-fp-1024.onnx",
    url=None,
    min_bytes=14_000_000,
    magic=b"\x08",               # protobuf field 1 (ir_version) — byte đầu của mọi file ONNX
    what="phân vùng khuôn mặt EasyPortrait SegFormer-B0 (15 MB)",
    build="tự dựng, KHÔNG tải được — chạy "
          "engine/.venv/bin/python engine/bench/convert_easyportrait.py "
          "(script tự dựng venv tạm có torch, ~200 MB, rồi tự xoá)")

#: ĐỘ SÂU TRƯỜNG ẢNH — Depth Anything V2 **Small**, cho thanh xoá phông.
#:
#: VÌ SAO CẦN: nền mờ ĐỀU một mức đọc ra là "dán một lớp mờ", không phải "chụp bằng khẩu độ mở".
#: Ống kính thật làm mọi thứ càng xa càng mờ. Đại ca chốt 01/08/2026 sau khi xem bản mờ-đều đầu
#: tiên: "tôi muốn nó như chức năng ảnh chân dung của apple iphone… thuật toán cần tự nhiên".
#:
#: PHẢI LÀ BẢN **SMALL**, VÀ ĐÂY KHÔNG PHẢI CHUYỆN DUNG LƯỢNG. Trong họ Depth Anything V2 chỉ
#: bản Small mang giấy phép Apache-2.0; Base/Large/Giant đều là CC-BY-NC-4.0 (phi thương mại).
#: App này dùng nội bộ nên cả hai đều hợp lệ, nhưng chọn bản có giấy phép sạch thì sổ giấy phép
#: bớt được một dòng ràng buộc — và ngày nào đó Đại ca đổi ý về chuyện thương mại thì không phải
#: đi gỡ một model đã ăn sâu vào chuỗi xử lý. Đừng "nâng cấp" lên Base cho nét hơn mà không đọc
#: dòng này: bản đồ độ sâu ở đây chỉ để chia nền thành các lớp xa gần, không ai nhìn nó.
#:
#: ĐO TRÊN CHÍNH MÁY NÀY (M1 Pro, CPUExecutionProvider, ảnh demo_train_7 5464×8192):
#:      392² → 232 ms      518² → 427 ms
#: Rẻ hơn hẳn mức ước lượng 1–2 s. Bản đồ độ sâu không cần độ phân giải cao vì nó chỉ điều
#: khiển ĐỘ MỜ, mà độ mờ vốn là một đại lượng trơn — 392² là đủ.
DEPTH = ModelSpec(
    file=MODELS / "depth_anything_v2_small.onnx",
    url=("https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/"
         "onnx/model.onnx"),
    min_bytes=90_000_000,
    magic=b"\x08",               # protobuf field 1 (ir_version) — byte đầu của mọi file ONNX
    what="ước lượng độ sâu Depth Anything V2 Small (99 MB)")

MODEL_SPECS = (LANDMARKER, SEGMENTER, SUBJECT, INPAINT, EYELASH, FACEPARSE, DEPTH)

# ── SỔ GIẤY PHÉP MODEL — `models/` CHỈ được chứa file có tên trong `MODEL_SPECS` ─────────────
# Thư mục này đi thẳng vào bản cài, nên nó là ranh giới pháp lý chứ không phải chỗ để file. Một
# file nằm im trong models/ mà không code nào gọi vẫn được đóng gói, và không ai phát hiện bằng
# mắt vì nó không gây lỗi gì (canh ở `tests/test_bat_bien_du_an.py`). Cập nhật khi thêm model:
#   face_landmarker.task              Apache-2.0.  Rõ ràng, không vướng.
#   selfie_multiclass_256x256.tflite  Apache-2.0.  Rõ ràng, không vướng.
#   birefnet_lite.onnx                MIT — cả trọng số gốc (ZhengPeng7/BiRefNet_lite) lẫn bản xuất
#                                     ONNX (onnx-community/BiRefNet_lite-ONNX). Bản ĐẦY ĐỦ 928 MB đã
#                                     tải, đo, rồi xoá: lệch trung bình 0.0022 mà nặng gấp 4.1 lần.
#   segformer-fp-1024.onnx            EasyPortrait, "một BIẾN THỂ của CC BY-SA 4.0". CHƯA ĐỌC ĐƯỢC
#                                     nguyên văn (PDF font nhúng). PHI THƯƠNG MẠI — xem dưới.
#   lama_fp32.onnx                    Apache-2.0 — trọng số gốc (saic-mdal/lama, Samsung) lẫn bản
#                                     ONNX (Carve/LaMa-ONNX). Sạch, thương mại được.
#   eyelash_matting_768.onnx          EyelashNet (SIGGRAPH Asia 2021) — PHI THƯƠNG MẠI. README
#                                     nguyên văn: "non-commercial research purposes only". CẨN THẬN
#                                     CÁI BẪY: file LICENSE ghi MIT là giấy phép THỪA KẾ từ
#                                     GCA-Matting cho phần MÃ, không nới điều kiện của TRỌNG SỐ.
#   depth_anything_v2_small.onnx      Apache-2.0 (bản Small; các bản lớn hơn là CC BY-NC).
#   CelebAMask-HQ (BiSeNet, SegFormer)  LOẠI TỪ ĐẦU — dataset chỉ cho nghiên cứu phi thương mại.
# File .pth là ĐẦU VÀO để chuyển đổi, không phải thứ được ship — nó không nằm ở đây.
#
#: QUYẾT ĐỊNH CÓ CHỦ Ý: hai file chỉ được dùng PHI THƯƠNG MẠI, và chủ dự án đã xác nhận app dùng
#: NỘI BỘ (segformer — sau khi được cho biết nguyên văn giấy phép chưa đọc được và rằng «không
#: bán app» khác «không bán ảnh chỉnh ra từ app»; eyelash — 31/07/2026). Cờ tồn tại để quyết định
#: đó HIỆN RA trong code: ngày ai đó định thương mại hoá, họ phải xoá cờ và đọc được lý do tại chỗ.
NON_COMMERCIAL_OK = frozenset({"segformer-fp-1024.onnx", "eyelash_matting_768.onnx"})

# GHIM ĐÚNG PHIÊN BẢN (V4, đợt 7 — chuẩn bị sẵn môi trường cho máy Windows): hai máy không
# ghim là hai engine KHÁC NHAU chạy cùng một bộ ảnh — mọi số đo pixel trong bench/tests đều
# canh trên bộ dưới đây (pip freeze từ venv đang chạy thật 02/08/2026, macOS arm64, Python
# 3.9). Nâng phiên bản là một QUYẾT ĐỊNH có đo lại (chạy tests/run_all.py + px_capture
# trước/sau), không phải chuyện pip tự quyết lúc cài máy mới.
REQUIREMENTS = [
    "numpy==2.0.2",
    # Bản CONTRIB, không phải opencv-python thường — venv thật đang chạy contrib.
    "opencv-contrib-python==5.0.0.93",
    "mediapipe==1.0.0",
    "scipy==1.13.1",
    "scikit-image==0.24.0",
    "pillow==11.3.0",
    # HEIC/HEIF: ảnh iPhone mặc định là định dạng này, mà OpenCV build nào cũng không đọc được.
    # Đọc qua Pillow trong `core.imread`. ~10 MB, có bánh xe dựng sẵn cho cả macOS lẫn Windows.
    "pillow-heif==1.1.1",
    # RAW máy ảnh (.CR3/.CR2/.NEF/.ARW) — bọc LibRaw. Boss ra lệnh mở RAW ngày 12/09; trước
    # đó studio phải đi vòng qua Lightroom. ~2 MB bánh xe dựng sẵn cho macOS arm64.
    # KHÔNG cài `imageio`: `core.imread` gọi thẳng rawpy rồi đưa mảng cho OpenCV.
    "rawpy==0.27.1",
    # EasyPortrait SegFormer-B0 chạy bằng ONNX. ~60 MB, có bánh xe dựng sẵn cho macOS arm64 và
    # Windows x64. KHÔNG cài torch: model đã được chuyển sang .onnx một lần bằng
    # `engine/bench/convert_easyportrait.py`, và app chỉ cần runtime.
    "onnxruntime==1.19.2",
]

IS_WINDOWS = os.name == "nt"

# mlx TỪNG bị cài tay ngoài danh sách (phát hiện 19/08 khi soát venv để nâng 3.12): reshape.py
# nuốt ImportError có chủ đích — thiếu mlx là GPU path lặng lẽ rơi về CPU, không lỗi, chỉ chậm,
# RẤT khó phát hiện. Ghim vào đây để venv dựng lại không bao giờ thiếu. Chỉ Apple Silicon:
# mlx không có wheel cho Windows/Intel, và các máy đó vốn đi đường CPU/onnx.
if not IS_WINDOWS and platform.machine() == "arm64":
    REQUIREMENTS.append("mlx==0.29.3")


def _setup_console() -> None:
    """
    Console Windows mặc định dùng codepage cũ (cp1252/cp437), in tiếng Việt là ném
    UnicodeEncodeError và script chết ở giữa chừng vì một dòng log. Ép UTF-8.
    """
    if IS_WINDOWS:
        for stream in (sys.stdout, sys.stderr):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass


def venv_python() -> Path:
    """Đường dẫn tới python trong venv, đúng theo hệ điều hành."""
    return VENV / ("Scripts/python.exe" if IS_WINDOWS else "bin/python")


def _run(cmd: list[str], **kw) -> subprocess.CompletedProcess:
    print("  $", " ".join(str(c) for c in cmd))
    return subprocess.run([str(c) for c in cmd], check=True, **kw)


def make_venv() -> Path:
    py = venv_python()
    if py.exists():
        print(f"venv đã có: {py}")
        return py
    print(f"Tạo venv tại {VENV} …")
    _run([sys.executable, "-m", "venv", str(VENV)])
    if not py.exists():
        raise RuntimeError(f"Tạo venv xong nhưng không thấy {py}")
    return py


def install_deps(py: Path) -> None:
    print("Cài thư viện …")
    _run([py, "-m", "pip", "install", "--upgrade", "pip", "--quiet"])
    _run([py, "-m", "pip", "install", "--quiet", *REQUIREMENTS])


def verify_model(spec: ModelSpec, path: Path | None = None) -> str | None:
    """
    Kiểm một file model đã tải xong. Trả về câu mô tả vấn đề, hoặc None nếu file dùng được.

    MỘT hàm cho cả ba nơi cần biết điều này — lúc tải xong, lúc quyết định có tải lại không, và
    lúc `--check`. Ba chỗ kiểm ba kiểu là kiểu bug mà bootstrap báo "xong" còn engine báo model
    hỏng.
    """
    p = path or spec.file
    if not p.exists():
        return "THIẾU"
    size = p.stat().st_size
    if size < spec.min_bytes:
        return (f"chỉ {size/1e6:.1f} MB, cần ≥ {spec.min_bytes/1e6:.0f} MB — "
                "file tải dở hoặc mạng trả về trang lỗi")
    with open(p, "rb") as f:
        head = f.read(64)
    if spec.magic not in head:
        return (f"không phải model ({spec.magic!r} không có trong 64 byte đầu) — "
                "nhiều khả năng là trang đăng nhập của mạng công ty được lưu thành file")
    return None


def _install(tmp: Path, dst: Path) -> None:
    """
    Đổi file .part thành file thật. Tách riêng vì đây là chỗ Windows khác POSIX.
    """
    try:
        tmp.replace(dst)
    except OSError as e:
        tmp.unlink(missing_ok=True)
        raise RuntimeError(
            f"Không ghi đè được {dst.name}: {e}\n"
            "Trên Windows, file model đang được app mở thì không thay được (TFLite mmap thẳng "
            "từ đĩa). Đóng app Retouch rồi chạy lại.") from e


def _fetch_one(spec: ModelSpec, force: bool = False) -> None:
    problem = verify_model(spec)
    if problem is None and not force:
        print(f"model đã có: {spec.file.name} ({spec.file.stat().st_size/1e6:.1f} MB)")
        return
    if spec.url is None:
        # Model TỰ DỰNG. Không có gì để tải, và đây KHÔNG phải lỗi của bootstrap — nên
        # không ném ngoại lệ: ném là chặn luôn cả việc tải bốn model còn lại. Chỉ nói rõ
        # thiếu cái gì và làm lại bằng cách nào; `check()` mới là chỗ tính nó thành vấn đề.
        print(f"model tự dựng {spec.file.name}: {problem}\n    {spec.build}")
        return

    if problem is not None and problem != "THIẾU":
        # File có sẵn nhưng hỏng — nói ra rồi tải đè, đừng im lặng dùng tiếp.
        print(f"model {spec.file.name} không dùng được ({problem}) — tải lại")

    print(f"Tải {spec.what} …\n  {spec.url}")
    tmp = spec.file.with_name(spec.file.name + ".part")
    got = 0
    try:
        with urllib.request.urlopen(spec.url, timeout=60) as r, open(tmp, "wb") as f:
            # Content-Length để bắt tải THIẾU. File segmenter 16.4 MB gấp 4.4 lần file
            # landmarker; mạng rớt giữa chừng để lại 15.x MB vẫn qua được `min_bytes` mà
            # TFLite thì nạp lỗi với thông báo không ai đoán ra. Có header thì so, không có
            # thì thôi — không phải server nào cũng gửi.
            total = int(r.headers.get("Content-Length") or 0)
            show = sys.stdout.isatty()   # ghi log ra file thì đừng rải hàng trăm dòng %
            while chunk := r.read(1 << 16):
                f.write(chunk)
                got += len(chunk)
                if total and show:
                    print(f"\r  {got/1e6:5.1f}/{total/1e6:.1f} MB", end="", flush=True)
        if total and show:
            print()
    except Exception as e:
        tmp.unlink(missing_ok=True)
        raise RuntimeError(
            f"Không tải được model: {e}\n"
            f"Tải tay từ {spec.url}\nrồi đặt vào {spec.file}") from e

    if total and got != total:
        tmp.unlink(missing_ok=True)
        raise RuntimeError(
            f"Tải thiếu: nhận {got/1e6:.1f} MB trên {total/1e6:.1f} MB. Mạng rớt giữa chừng — "
            "chạy lại lệnh này.")
    problem = verify_model(spec, tmp)
    if problem is not None:
        tmp.unlink(missing_ok=True)
        raise RuntimeError(f"File tải về không dùng được: {problem}")

    _install(tmp, spec.file)
    print(f"  xong: {spec.file.stat().st_size/1e6:.1f} MB")


def fetch_model(force: bool = False) -> None:
    """Tải MỌI model engine cần. Thiếu một cái là hỏng một mảng chức năng, không phải cả app."""
    MODELS.mkdir(parents=True, exist_ok=True)
    for spec in MODEL_SPECS:
        _fetch_one(spec, force)


WIN_PATH_LIMIT = 260


def _check_path_limit() -> int:
    """
    Giới hạn 260 ký tự của Windows. Trả về số vấn đề.

    ĐO ĐƯỜNG DẪN TƯƠNG ĐỐI, KHÔNG PHẢI TUYỆT ĐỐI. Bản trước lấy `len(str(p))` của đường dẫn
    tuyệt đối trên máy đang chạy — mà máy đang chạy là macOS, nơi 260 ký tự chẳng có ý nghĩa gì.
    Con số đó vừa bi quan (thư mục dự án ở đây dài 39 ký tự, trên Windows có thể là C:\\Retouch
    = 10) vừa lạc quan (người dùng để trong OneDrive của công ty thì phần đầu dài 60+). Cái
    KHÔNG đổi khi chép dự án sang máy khác là phần đuôi tương đối — đo cái đó, rồi nói thẳng
    thư mục chứa dự án trên Windows được phép dài bao nhiêu.

    Quét cả `node_modules` và `src-tauri/target` là cố ý: chính chúng sinh ra đường dẫn
    dài nhất (đo được ở đây: 188 ký tự tuyệt đối, 145 tương đối, đều nằm trong target/debug/
    incremental của Rust), và chúng cũng sẽ được sinh lại y như vậy trên máy Windows.
    """
    base = ROOT.parent
    rels = [len(str(p.relative_to(base))) for p in base.rglob("*") if ".venv" not in str(p)]
    # Model có thể chưa tải về lúc chạy `--check`; vẫn tính vào vì rồi nó sẽ nằm đó.
    rels += [len(str(s.file.relative_to(base))) for s in MODEL_SPECS]
    longest = max(rels, default=0)

    # +1 cho dấu phân cách giữa thư mục chứa và tên dự án
    room = WIN_PATH_LIMIT - longest - 1
    here = len(str(base))
    if room < 20:
        print(f"[X] đuôi đường dẫn dài nhất {longest} ký tự — thư mục chứa dự án trên Windows "
              f"chỉ còn {room} ký tự. Rút ngắn tên file, hoặc bật long-path.")
        return 1
    print(f"[v] đuôi đường dẫn dài nhất {longest} ký tự → trên Windows thư mục chứa dự án phải "
          f"ngắn hơn {room} ký tự (ví dụ C:\\Retouch = 10; ở máy này đang là {here})")
    return 0


def check(py: Path) -> int:
    """Kiểm tra môi trường. Trả về số vấn đề tìm thấy."""
    print(f"\n{'='*70}\nKIỂM TRA MÔI TRƯỜNG\n{'='*70}")
    print(f"hệ điều hành : {platform.system()} {platform.release()} ({platform.machine()})")
    print(f"python hệ thống: {sys.version.split()[0]}")
    problems = 0

    if not py.exists():
        print(f"[X] không thấy python của venv: {py}")
        return problems + 1
    print(f"venv python  : {py}")

    # thư viện
    code = (
        "import json,sys\n"
        "out={}\n"
        "for m in ['cv2','numpy','mediapipe','scipy','skimage','PIL','pillow_heif','onnxruntime']:\n"
        "    try:\n"
        "        mod=__import__(m); out[m]=getattr(mod,'__version__','?')\n"
        "    except Exception as e: out[m]='THIẾU'\n"
        "print(json.dumps(out))"
    )
    r = subprocess.run([str(py), "-c", code], capture_output=True, text=True)
    if r.returncode == 0:
        import json
        for k, v in json.loads(r.stdout).items():
            ok = v != "THIẾU"
            print(f"{'[v]' if ok else '[X]'} {k:12s} {v}")
            problems += 0 if ok else 1
    else:
        print("[X] không chạy được python của venv:", r.stderr.strip()[:200])
        problems += 1

    # model — mỗi file một dòng, vì thiếu mỗi cái hỏng một thứ khác nhau
    for spec in MODEL_SPECS:
        problem = verify_model(spec)
        if problem is None:
            print(f"[v] {spec.file.name:32s} {spec.file.stat().st_size/1e6:.1f} MB")
        else:
            # Chỉ đúng đường: model tải được thì bảo tải, model tự dựng thì bảo dựng.
            hint = spec.build if spec.url is None else "chạy: python engine/bootstrap.py --model-only"
            print(f"[X] {spec.file.name:32s} {problem}\n    {hint}")
            problems += 1

    # đường dẫn Unicode — chỗ Windows hay hỏng nhất
    r = subprocess.run([str(py), "-c",
        "import sys,tempfile,pathlib,numpy as np;"
        "sys.path.insert(0,r'" + str(ROOT) + "');"
        "from retouch.core import imread,imwrite;"
        "d=pathlib.Path(tempfile.mkdtemp())/'Ảnh Raw demo';d.mkdir(parents=True);"
        "p=d/'thử nghiệm.jpg';"
        "w=imwrite(p,np.full((16,16,3),128,np.uint8));"
        "print('OK' if (w and imread(p) is not None) else 'FAIL')"],
        capture_output=True, text=True, encoding="utf-8")
    if "OK" in (r.stdout or ""):
        print("[v] đọc/ghi ảnh đường dẫn có dấu")
    else:
        print("[X] đọc/ghi ảnh đường dẫn có dấu HỎNG:", (r.stderr or "")[:200])
        problems += 1

    problems += _check_path_limit()

    print(f"{'='*70}")
    print("Môi trường sẵn sàng." if problems == 0 else f"Còn {problems} vấn đề.")
    return problems


def main() -> int:
    _setup_console()
    ap = argparse.ArgumentParser(description="Dựng môi trường engine Retouch")
    ap.add_argument("--model-only", action="store_true",
                    help=f"chỉ tải model ({len(MODEL_SPECS)} file)")
    ap.add_argument("--check", action="store_true", help="chỉ kiểm tra")
    ap.add_argument("--force-model", action="store_true", help="tải lại model dù đã có")
    a = ap.parse_args()

    if a.model_only:
        fetch_model(a.force_model)
        return 0
    if a.check:
        return 1 if check(venv_python()) else 0

    py = make_venv()
    install_deps(py)
    fetch_model(a.force_model)
    return 1 if check(py) else 0


if __name__ == "__main__":
    sys.exit(main())
