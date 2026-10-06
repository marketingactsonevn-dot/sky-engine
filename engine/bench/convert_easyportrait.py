#!/usr/bin/env python3
"""
EasyPortrait SegFormer-B0 (mmsegmentation .pth) → ONNX. CHẠY MỘT LẦN, BỞI LẬP TRÌNH VIÊN.

=================================================================================================
KHÔNG BAO GIỜ CHẠY TRONG APP
=================================================================================================
File này nằm ở `engine/bench/` — thư mục KHÔNG đóng gói (`app/dong-goi-engine.sh` chỉ chép
`retouch/ server/ tools/ bootstrap.py`), và đó là ranh giới có ý nghĩa: nó cần torch (~200 MB) và
mmseg-style weights; venv chạy thật (`engine/.venv`) chỉ được có onnxruntime.

Nên nó TỰ DỰNG một venv tạm dưới thư mục temp của hệ thống rồi TỰ CHẠY LẠI CHÍNH MÌNH bên
trong đó. Gọi từ venv nào cũng được:

    engine/.venv/bin/python engine/bench/convert_easyportrait.py

Kết quả: `engine/models/segformer-fp-1024.onnx` (~15 MB). Venv tạm bị xoá, trừ khi `--keep-venv`.

=================================================================================================
VÌ SAO KHÔNG DÙNG mmsegmentation ĐỂ NẠP
=================================================================================================
Cách hiển nhiên là `pip install mmsegmentation mmcv-full` rồi gọi `init_segmentor`. Không làm,
vì ba lý do đo được:

  * mmcv-full 1.7.x KHÔNG có wheel cho macOS arm64 + Python 3.9; nó phải biên dịch từ nguồn với
    một chuỗi toolchain CUDA mà máy này không có.
  * mmseg 0.30 ghim `torch<2`. Cài được thì cũng là một cây phụ thuộc chết, và nó sẽ chết thêm
    mỗi năm.
  * Quan trọng nhất: DỰNG LẠI KIẾN TRÚC BẰNG TAY LÀ MỘT PHÉP KIỂM, KHÔNG PHẢI MỘT CÁI GIÁ.
    Xem phần dưới.

=================================================================================================
PHÉP KIỂM MẠNH NHẤT CỦA FILE NÀY: REMAP LÀ ÁNH XẠ ĐỒNG NHẤT
=================================================================================================
Đề bài nói "ánh xạ lại tên khoá". Ở đây KHÔNG có bảng ánh xạ, và đó là chủ ý.

Kiến trúc bên dưới đặt tên module TRÙNG KHÍT với mmseg 0.30 — `backbone.layers.{i}.0.projection`,
`...attn.attn.in_proj_weight`, `...ffn.layers.4`, `decode_head.fusion_conv.bn` — kể cả những chỗ
xấu như `nn.Identity()` chèn vào vị trí Dropout để chỉ số của `ffn.layers` không xê dịch. Nhờ vậy:

    model.load_state_dict(state_dict, strict=True)

trở thành PHÉP KIỂM. Một bảng remap viết tay thì im lặng khi sai — bỏ sót một khoá, hoặc ánh xạ
`norm1` sang `norm2`, vẫn chạy và vẫn ra một mask trông "gần đúng". `strict=True` với 192/192 khoá
khớp cả tên lẫn shape thì không im lặng được: thiếu một khoá là ném lỗi ngay.

RIÊNG `sr_ratio` — CHỖ ĐỀ BÀI CẢNH BÁO — THÌ `strict=True` PHỦ KÍN, và điều đó chứng minh được.
Cảnh báo là "đặt sai sr_ratio thì weights vẫn nạp và đầu ra sai âm thầm". Với checkpoint NÀY thì
không, vì `sr_ratio` được MÃ HOÁ TRONG SHAPE: `attn.sr.weight` có shape (C, C, s, s) đúng bằng
kernel = stride = sr_ratio. Nên
    sr_ratios sai ở stage nào ⇒ hoặc thiếu/thừa module `sr` ⇒ khoá thừa/thiếu ⇒ strict ném lỗi
                              ⇒ hoặc (C,C,4,4) ≠ (C,C,8,8) ⇒ lệch shape ⇒ strict ném lỗi
`--verify` bước 3 CHỨNG MINH điều này bằng cách cố tình nạp với ba bộ sr_ratios sai và cho thấy
cả ba đều ném lỗi. Không phải suy luận — chạy ra.

Cái `strict=True` KHÔNG phủ được là THỨ TỰ TÍNH TOÁN ở những chỗ không đổi shape: đảo `norm1` với
`norm2`, quên residual, nội suy sai `align_corners`. Mọi khoá vẫn khớp, model vẫn chạy, đầu ra vẫn
là một mask trông hợp lý. Nên phải có một phép kiểm NGỮ NGHĨA độc lập, ở `--verify` bước 4:

    * chạy trên ảnh chân dung THẬT, không phải nhiễu ngẫu nhiên;
    * đo khối lượng lớp `lips` / `eye` rơi vào bên trong đa giác landmark MediaPipe — MỘT NGUỒN
      SỰ THẬT ĐỘC LẬP, không phải chính model đang kiểm;
    * rồi CỐ TÌNH đảo `norm1`/`norm2` (vẫn nạp được strict=True, vẫn 192/192 khoá) và đo lại.
      Nếu con số không sụp thì phép kiểm vô dụng và không được tin.

Nhiễu ngẫu nhiên KHÔNG phát hiện được sai ngữ nghĩa: model nào cũng ra một phân bố nào đó, và
torch với ONNX vẫn khớp tới 1e-7 vì cả hai cùng sai như nhau.

=================================================================================================
KIẾN TRÚC — LẤY TỪ ĐÂU
=================================================================================================
KHÔNG đoán. Chính checkpoint mang theo `meta['config']` là file config mmseg nguyên văn:

    backbone  MixVisionTransformer  embed_dims=32  num_layers=[2,2,2,2]  num_heads=[1,2,5,8]
                                    patch_sizes=[7,3,3,3]  sr_ratios=[8,4,2,1]  mlp_ratio=4
                                    qkv_bias=True  out_indices=(0,1,2,3)
    decode_head SegformerHead       in_channels=[32,64,160,256]  channels=256  num_classes=8
                                    align_corners=False
    chuẩn hoá  mean=[143.553, 132.967, 126.949]  std=[60.263, 60.327, 59.310]  to_rgb=True
    lớp       ('background','skin','left brow','right brow','left eye','right eye','lips','teeth')
    huấn luyện mIoU tốt nhất 0.8406, epoch 68, mmseg 0.30.0, ảnh bộ `easyportrait_1024`

`--dump-config` in nguyên văn config đó ra để đối chiếu.

sr_ratios=[8,4,2,1] khớp với shape trong checkpoint (`layers.0.*.attn.sr.weight` = (32,32,8,8),
stage 3 KHÔNG có `attn.sr` — đúng như sr_ratio=1). Đây là chỗ đề bài cảnh báo, và checkpoint tự
xác nhận nó.

=================================================================================================
GRAPH XUẤT RA CHỨA GÌ — VÀ VÌ SAO CHỨA NHIỀU HƠN MODEL
=================================================================================================
Input `image`: float32 NCHW, **RGB**, thang **0..255**. Output `prob`: float32 (N,8,H,W), softmax.

Ba bước bị NHÉT VÀO graph thay vì để runtime làm, mỗi bước vì một lý do riêng:

 1. CHUẨN HOÁ (mean/std, RGB). Ba hằng số này là thứ dễ sai nhất trong cả cuộc chuyển đổi và sai
    thì KHÔNG ném lỗi — chỉ ra một mask tệ hơn. Nhét vào graph là file `.onnx` tự mang theo tiền
    xử lý của nó, và `faceparse.py` không thể chép sai một chữ số. Giá: một Sub + một Div.

 2. NỘI SUY LOGIT 1/4 → KHỔ ĐẦU VÀO. Đây KHÔNG phải tiện ích, mà là NGỮ NGHĨA CỦA MODEL.
    `EncoderDecoder` của mmseg nội suy LOGIT rồi mới softmax. `softmax(upsample(logit))` khác
    `upsample(softmax(logit))` — khác rõ nhất đúng ở dải chuyển tiếp quanh biên, tức chỗ duy nhất
    mà cả `segment.py` lẫn `faceparse.py` quan tâm. Để runtime tự làm là mời nó làm sai thứ tự.

 3. SOFTMAX. `faceparse.py` cần hậu nghiệm, không cần nhãn cứng (lý do: `segment.py` đo entropy
    vị trí biên 0.81 so với 0.998). Làm trong ORT bằng C rẻ hơn nhiều so với 8×exp trên numpy.

=================================================================================================
TRỤC ĐỘNG HAY 1024 CỐ ĐỊNH — CHỌN ĐỘNG, VÀ ĐÂY LÀ LÝ DO
=================================================================================================
Chọn: batch, H, W đều ĐỘNG.

Cố định 1024×1024 nghe có vẻ khớp tên model, nhưng nó buộc phải letterbox: khung 3:2 thành
1024×1024 thì 33% diện tích là viền xám. Ba hậu quả, cái thứ ba mới là cái nặng:
  * 33% thời gian tính vào viền xám;
  * hoặc bóp méo tỉ lệ khung hình, tức đổi hình dạng khuôn mặt mà model nhìn thấy;
  * model được huấn luyện trên ảnh chân dung THẬT ở bộ `easyportrait_1024`, không phải ảnh có
    viền xám. Một cạnh xám thẳng tắp là cạnh mạnh nhất trong khung, và attention có tầm nhìn toàn
    cục — nó KHÔNG bỏ qua được. Đây là thay đổi phân bố đầu vào, không phải chuyện thẩm mỹ.

Cố định một khổ chữ nhật (1024×688) thì gãy ngay ở ảnh dọc — mà chân dung dọc là thường hơn ngang.

Giá của trục động: ORT không gấp được vài phép tối ưu theo shape, và graph có thêm Shape/Gather
để tính kích thước nội suy. ĐO ĐƯỢC (macOS arm64, ORT 1.19.2, 4 luồng), cùng một ảnh 1024×688:
xem bảng thời gian ở phần VERIFY của README chạy `--verify`. Chênh lệch nằm trong nhiễu đo.

Đổi lại, `faceparse.py` KHÔNG được tự do chọn khổ: nó luôn gọi ở một lưới CỐ ĐỊNH, cạnh ngắn
lượng tử hoá theo bội số 32 (xem `faceparse.WORK_LONG_EDGE` / `_fit_grid` — lý do 32 chứ không
phải 8 nằm ở đó, và nó là hệ quả của `attn.sr` trong file này). Trục động là để MỘT file phục vụ
cả ảnh ngang lẫn ảnh dọc, không phải để mỗi lần gọi một khổ.

=================================================================================================
SỐ ĐO ĐÃ CHẠY (macOS arm64, torch 2.8.0 CPU, onnx 1.19.1, onnxruntime 1.19.2)
=================================================================================================
  load_state_dict(strict=True)     192/192 khoá khớp cả tên lẫn shape, 0 thiếu, 0 thừa
  torch vs ONNX, 4 ảnh thật 1024×672   max|Δ| trên mọi lớp = 2.98e-06     (ngưỡng 1e-3)
  torch vs ONNX, 5 khổ (kể cả dọc và lẻ)   max|Δ| = 2.7e-06 … 1.5e-05
  sr_ratios sai (3 bộ đã thử)      cả 3 bị `strict=True` chặn — không bộ nào đi lọt
  ngữ nghĩa: lips ∩ đa giác môi    1.000 / 1.000 / 1.000 / 1.000
      cùng checkpoint, ĐẢO norm1/norm2   0.118 / 0.117 / 0.123 / 0.308   (trung bình 0.167)
  kích thước file                  15.1 MB (3.72 M tham số), opset 17
  thời gian chạy cả script         ~2 phút, phần lớn là `pip install torch`

Chi tiết in ra khi chạy `--verify` (mặc định bật). Trượt bất kỳ bước nào thì file `.onnx` bị XOÁ,
để không ai lỡ ship một bản chuyển đổi sai.
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent          # engine/
MODELS = ROOT / "models"
OUT = MODELS / "segformer-fp-1024.onnx"

CKPT_URL = ("https://rndml-team-cv.obs.ru-moscow-1.hc.sbercloud.ru/datasets/easyportrait/"
            "experiments/models/segformer-fp-1024.pth")

#: Chuẩn hoá của EasyPortrait, lấy NGUYÊN VĂN từ `meta['config']` trong chính checkpoint. Không
#: phải ImageNet, không phải 0.5 — đừng "sửa" thành số quen thuộc.
NORM_MEAN = (143.55267075, 132.96705975, 126.94924335)
NORM_STD = (60.2625333, 60.32740275, 59.30988645)

CLASSES = ("background", "skin", "left brow", "right brow",
           "left eye", "right eye", "lips", "teeth")

#: mit_b0. Lấy từ `meta['config']`, không đoán.
EMBED_DIMS = 32
NUM_LAYERS = (2, 2, 2, 2)
NUM_HEADS = (1, 2, 5, 8)
PATCH_SIZES = (7, 3, 3, 3)
STRIDES = (4, 2, 2, 2)
SR_RATIOS = (8, 4, 2, 1)
MLP_RATIO = 4
HEAD_CHANNELS = 256
NUM_CLASSES = 8

OPSET = 17          # 17 có LayerNormalization gốc — ORT chạy nó bằng một kernel thay vì 6 op.


# =================================================================================================
# TẦNG NGOÀI — dựng venv tạm rồi tự chạy lại trong đó
# =================================================================================================

def _torch_available() -> bool:
    try:
        import torch  # noqa: F401
        import onnx  # noqa: F401
        import onnxruntime  # noqa: F401
        return True
    except Exception:
        return False


def _bootstrap_and_reexec(args: argparse.Namespace) -> int:
    """
    Dựng venv tạm có torch + onnx + onnxruntime, rồi chạy lại CHÍNH file này bên trong nó.

    VÌ SAO TỰ CHẠY LẠI thay vì bảo người dùng tự tạo venv: một quy trình chuyển đổi mà lời hướng
    dẫn nằm trong README thì sáu tháng nữa sẽ chạy với một bộ phiên bản khác, và không ai biết.
    Ở đây bộ phiên bản nằm trong code, cạnh chỗ nó có tác dụng.

    VENV NẰM Ở THƯ MỤC TEMP CỦA HỆ THỐNG, KHÔNG NẰM TRONG REPO. Đây là điều kiện cứng của đề bài
    và cũng là điều đúng: `engine/.venv` là môi trường CHẠY THẬT, thêm torch vào đó là thêm 200 MB
    và một cây phụ thuộc vào thứ được đóng gói đi.
    """
    tmp = Path(args.venv) if args.venv else Path(tempfile.mkdtemp(prefix="easyportrait-convert-"))
    tmp.mkdir(parents=True, exist_ok=True)
    venv = tmp / "venv"
    py = venv / ("Scripts/python.exe" if os.name == "nt" else "bin/python")

    try:
        if not py.exists():
            print(f"[1/4] venv tạm  {venv}", flush=True)
            subprocess.check_call([sys.executable, "-m", "venv", str(venv)])
            print("[2/4] pip install torch (CPU) + onnx + onnxruntime + mediapipe + … ", flush=True)
            subprocess.check_call([str(py), "-m", "pip", "install", "-q", "--upgrade", "pip"])
            # Chỉ mục CPU của PyTorch: bản mặc định trên PyPI kéo theo CUDA ~2 GB trên Linux.
            subprocess.check_call([str(py), "-m", "pip", "install", "-q", "torch",
                                   "--index-url", "https://download.pytorch.org/whl/cpu"])
            # opencv + numpy chỉ để phần `--verify` đọc được ảnh thật và so với landmark.
            # mediapipe KHÔNG phải để chạy model — nó là để phép kiểm NGỮ NGHĨA (bước 4 của
            # `--verify`) có một nguồn sự thật độc lập. Bỏ nó đi thì phép kiểm mạnh nhất bị
            # skip, và ta ship một file `.onnx` mà chưa ai kiểm nó đặt môi đúng chỗ hay không.
            subprocess.check_call([str(py), "-m", "pip", "install", "-q", "onnx", "onnxruntime",
                                   "numpy", "opencv-python-headless", "mediapipe"])
        else:
            print(f"[1/4] dùng lại venv  {venv}", flush=True)

        forward = [a for a in sys.argv[1:] if not a.startswith("--venv")]
        if "--venv" in sys.argv:                      # bỏ cả giá trị đi kèm
            i = sys.argv.index("--venv")
            drop = set(sys.argv[i:i + 2])
            forward = [a for a in sys.argv[1:] if a not in drop]
        # `flush` vì tiến trình con ghi thẳng ra cùng một terminal: không flush thì phần của cha
        # bị đệm lại và log hiện ra đảo ngược thứ tự, đọc như thể việc xảy ra trước khi venv dựng.
        print("[3/4] chạy lại bên trong venv tạm …\n", flush=True)
        return subprocess.call([str(py), str(Path(__file__).resolve()), *forward])
    finally:
        if not args.keep_venv and not args.venv:
            shutil.rmtree(tmp, ignore_errors=True)
            print(f"\n[4/4] đã xoá venv tạm  {tmp}")
        else:
            print(f"\n[4/4] GIỮ venv tạm  {tmp}  (chạy lại: --venv {tmp})")


def _download(url: str, dst: Path) -> Path:
    """
    Tải checkpoint. `urllib` chứ không phải `curl` — cùng lý do đã ghi trong `bootstrap.py`:
    `curl.exe` trên Windows chỉ có từ Win10 1803 và hành vi khác.

    Ghi ra file tạm rồi mới đổi tên: đứt mạng giữa chừng để lại một file 12 MB trông như thật, và
    lần chạy sau sẽ nạp nó rồi báo một lỗi pickle khó hiểu.
    """
    if dst.exists() and dst.stat().st_size > 40_000_000:
        print(f"      đã có {dst.name} ({dst.stat().st_size/1e6:.1f} MB)")
        return dst
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_suffix(dst.suffix + ".part")
    print(f"      tải {url}")
    with urllib.request.urlopen(url, timeout=120) as r, open(tmp, "wb") as f:
        shutil.copyfileobj(r, f)
    tmp.replace(dst)
    print(f"      {dst.name}  {dst.stat().st_size/1e6:.1f} MB")
    return dst


# =================================================================================================
# KIẾN TRÚC — tên module TRÙNG KHÍT mmseg 0.30 (xem docstring: remap là ánh xạ đồng nhất)
# =================================================================================================

def _build_torch_modules(sr_ratios=SR_RATIOS, break_norms: bool = False):
    """
    Dựng các lớp torch. Nằm trong hàm vì torch chỉ tồn tại ở tầng trong (venv tạm), còn tầng ngoài
    phải import được file này mà không có torch.

    `sr_ratios` và `break_norms` CHỈ để `--verify` tự phá model làm đối chứng âm. Đường thật luôn
    dùng mặc định.
    """
    import torch
    import torch.nn as nn
    import torch.nn.functional as F

    def nlc_to_nchw(x, hw):
        h, w = hw
        b, _, c = x.shape
        return x.transpose(1, 2).reshape(b, c, h, w)

    def nchw_to_nlc(x):
        return x.flatten(2).transpose(1, 2)

    class PatchEmbed(nn.Module):
        """
        mmcv `PatchEmbed`: conv sải bước + LayerNorm, trả kèm kích thước không gian.

        `padding = kernel // 2` là mặc định mmseg dùng cho MixVisionTransformer, và nó làm
        `out = ceil(H / stride)` — tính chất mà cả `faceparse._fit_grid` dựa vào.
        """

        def __init__(self, in_ch, embed_dims, kernel_size, stride):
            super().__init__()
            self.projection = nn.Conv2d(in_ch, embed_dims, kernel_size,
                                        stride=stride, padding=kernel_size // 2)
            self.norm = nn.LayerNorm(embed_dims)

        def forward(self, x):
            x = self.projection(x)
            hw = (x.shape[2], x.shape[3])
            return self.norm(nchw_to_nlc(x)), hw

    class EfficientMHA(nn.Module):
        """
        Attention có GIẢM CHIỀU KHÔNG GIAN (spatial-reduction attention) — chỗ đề bài cảnh báo.

        Query giữ nguyên độ phân giải; key/value bị một conv kernel=stride=`sr_ratio` nén lại
        trước, rồi LayerNorm. Đặt sai `sr_ratio` thì MỌI khoá vẫn nạp được (`sr.weight` có shape
        (C,C,s,s) nên s sai là shape sai — nhưng đảo hai stage cho nhau thì shape vẫn khớp ở
        stage có cùng C). Sai kiểu đó ra một model chạy được và cho mask sai. Xem `--verify`.

        `self.attn` là `nn.MultiheadAttention` THẬT, dựng chỉ để giữ đúng tên tham số
        (`attn.attn.in_proj_weight`). Forward thì tự viết: đường q ≠ kv của
        `F.multi_head_attention_forward` xuất ONNX ra một cụm op rối, còn bản viết tay là
        matmul + softmax thuần, an toàn với trục động.
        """

        def __init__(self, embed_dims, num_heads, sr_ratio):
            super().__init__()
            self.embed_dims = embed_dims
            self.num_heads = num_heads
            self.sr_ratio = sr_ratio
            self.attn = nn.MultiheadAttention(embed_dims, num_heads, bias=True, batch_first=True)
            if sr_ratio > 1:
                self.sr = nn.Conv2d(embed_dims, embed_dims, sr_ratio, stride=sr_ratio)
                self.norm = nn.LayerNorm(embed_dims)

        def forward(self, x, hw, identity):
            if self.sr_ratio > 1:
                kv = self.norm(nchw_to_nlc(self.sr(nlc_to_nchw(x, hw))))
            else:
                kv = x

            c = self.embed_dims
            w, b = self.attn.in_proj_weight, self.attn.in_proj_bias
            q = F.linear(x, w[:c], b[:c])
            k = F.linear(kv, w[c:2 * c], b[c:2 * c])
            v = F.linear(kv, w[2 * c:], b[2 * c:])

            nh, d = self.num_heads, c // self.num_heads
            bsz = x.shape[0]
            q = q.reshape(bsz, -1, nh, d).transpose(1, 2)
            k = k.reshape(bsz, -1, nh, d).transpose(1, 2)
            v = v.reshape(bsz, -1, nh, d).transpose(1, 2)
            # Nhân thang vào q TRƯỚC như `F.multi_head_attention_forward` làm. Nhân sau cho kết
            # quả toán học y hệt nhưng lệch ~1e-7 ở float32, và mình đang so với ngưỡng 1e-3 nên
            # cứ giống hệt cho khỏi phải giải thích.
            attn = torch.matmul(q * (d ** -0.5), k.transpose(-2, -1)).softmax(dim=-1)
            out = torch.matmul(attn, v).transpose(1, 2).reshape(bsz, -1, c)
            out = F.linear(out, self.attn.out_proj.weight, self.attn.out_proj.bias)
            return identity + out

    class MixFFN(nn.Module):
        """
        FFN của SegFormer: 1×1 → depthwise 3×3 → GELU → 1×1, chạy ở dạng NCHW.

        `nn.Identity()` ở vị trí 3 và 5 KHÔNG phải rác: mmseg đặt `nn.Dropout` ở đó, nên chỉ số
        của `fc2` là `layers.4`. Bỏ hai chỗ trống đi là `fc2` thành `layers.2` và 24 khoá lệch
        tên — `load_state_dict(strict=True)` sẽ bắt được, nhưng thà đúng ngay từ đầu.
        """

        def __init__(self, embed_dims, feedforward_channels):
            super().__init__()
            self.layers = nn.Sequential(
                nn.Conv2d(embed_dims, feedforward_channels, 1),
                nn.Conv2d(feedforward_channels, feedforward_channels, 3, padding=1,
                          groups=feedforward_channels),
                nn.GELU(),
                nn.Identity(),
                nn.Conv2d(feedforward_channels, embed_dims, 1),
                nn.Identity(),
            )

        def forward(self, x, hw, identity):
            return identity + nchw_to_nlc(self.layers(nlc_to_nchw(x, hw)))

    class Block(nn.Module):
        """
        Pre-norm: chuẩn hoá TRƯỚC, residual cộng BÊN TRONG attn/ffn (mmseg truyền `identity`).

        `break_norms` đảo `norm1` với `norm2`. Đây là ĐỐI CHỨNG ÂM của `--verify`: nó KHÔNG đổi
        một byte nào trong state_dict — 192/192 khoá vẫn khớp cả tên lẫn shape — nhưng model thì
        sai. Chính xác cái kiểu hỏng mà `strict=True` không thấy.
        """

        def __init__(self, embed_dims, num_heads, ffn_ch, sr_ratio):
            super().__init__()
            self.norm1 = nn.LayerNorm(embed_dims)
            self.attn = EfficientMHA(embed_dims, num_heads, sr_ratio)
            self.norm2 = nn.LayerNorm(embed_dims)
            self.ffn = MixFFN(embed_dims, ffn_ch)

        def forward(self, x, hw):
            n1, n2 = (self.norm2, self.norm1) if break_norms else (self.norm1, self.norm2)
            x = self.attn(n1(x), hw, identity=x)
            return self.ffn(n2(x), hw, identity=x)

    class MixVisionTransformer(nn.Module):
        """`layers[i] = ModuleList([patch_embed, ModuleList(blocks), norm])` — đúng khuôn mmseg."""

        def __init__(self):
            super().__init__()
            self.layers = nn.ModuleList()
            in_ch = 3
            for i, n in enumerate(NUM_LAYERS):
                dims = EMBED_DIMS * NUM_HEADS[i]
                self.layers.append(nn.ModuleList([
                    PatchEmbed(in_ch, dims, PATCH_SIZES[i], STRIDES[i]),
                    nn.ModuleList([Block(dims, NUM_HEADS[i], MLP_RATIO * dims, sr_ratios[i])
                                   for _ in range(n)]),
                    nn.LayerNorm(dims),
                ]))
                in_ch = dims

        def forward(self, x):
            outs = []
            for stage in self.layers:
                x, hw = stage[0](x)
                for blk in stage[1]:
                    x = blk(x, hw)
                # ĐỔI VỀ NCHW rồi mới sang stage sau. Bên trong một stage token sống ở dạng NLC
                # (B, N, C) vì attention cần thế, nhưng patch-embed của stage kế là một conv 2D và
                # cần NCHW. Quên bước này thì conv nhận tensor 3 chiều, torch coi nó là ảnh
                # KHÔNG có batch và báo "expected 32 channels, got 1" — một thông báo lỗi chỉ
                # đúng sự thật ở tầng cuối cùng.
                x = nlc_to_nchw(stage[2](x), hw)
                outs.append(x)
            return outs

    class ConvModule(nn.Module):
        """
        mmcv `ConvModule` conv → bn → relu. `bias='auto'` ⇒ conv KHÔNG có bias khi có norm; checkpoint
        xác nhận (`decode_head.convs.0.conv.weight` có, `conv.bias` không).

        SyncBN của lúc huấn luyện và BatchNorm2d ở đây là CÙNG một phép ở chế độ eval: cả hai chỉ
        dùng `running_mean`/`running_var`. Khác biệt duy nhất là cách gộp thống kê khi train.
        """

        def __init__(self, in_ch, out_ch):
            super().__init__()
            self.conv = nn.Conv2d(in_ch, out_ch, 1, bias=False)
            self.bn = nn.BatchNorm2d(out_ch)

        def forward(self, x):
            return F.relu(self.bn(self.conv(x)), inplace=True)

    class SegformerHead(nn.Module):
        """
        Bốn tầng đặc trưng → 1×1 về cùng 256 kênh → nội suy về khổ tầng 0 → nối → hợp nhất → lớp.

        `align_corners=False` lấy từ config. Nó khớp với quy ước half-pixel của `cv2.resize`, nên
        `faceparse.py` nội suy tiếp bằng OpenCV là cùng một phép — không có chỗ nào lệch nửa pixel.
        """

        def __init__(self):
            super().__init__()
            self.convs = nn.ModuleList([ConvModule(c, HEAD_CHANNELS)
                                        for c in (32, 64, 160, 256)])
            self.fusion_conv = ConvModule(HEAD_CHANNELS * 4, HEAD_CHANNELS)
            self.conv_seg = nn.Conv2d(HEAD_CHANNELS, NUM_CLASSES, 1)

        def forward(self, feats):
            size = feats[0].shape[2:]
            outs = [F.interpolate(conv(f), size=size, mode="bilinear", align_corners=False)
                    for conv, f in zip(self.convs, feats)]
            return self.conv_seg(self.fusion_conv(torch.cat(outs, dim=1)))

    class EncoderDecoder(nn.Module):
        def __init__(self):
            super().__init__()
            self.backbone = MixVisionTransformer()
            self.decode_head = SegformerHead()

        def forward(self, x):
            return self.decode_head(self.backbone(x))

    class Exported(nn.Module):
        """
        Thứ THẬT SỰ được xuất: chuẩn hoá + model + nội suy logit về khổ đầu vào + softmax.

        Xem docstring đầu file, mục "GRAPH XUẤT RA CHỨA GÌ". Ba bước này ở trong graph vì để ngoài
        là mời người tích hợp làm sai, và hai trong ba chỗ sai đó KHÔNG ném lỗi.
        """

        def __init__(self, net):
            super().__init__()
            self.net = net
            self.register_buffer("mean", torch.tensor(NORM_MEAN).view(1, 3, 1, 1).float())
            self.register_buffer("std", torch.tensor(NORM_STD).view(1, 3, 1, 1).float())

        def forward(self, image):
            logit = self.net((image - self.mean) / self.std)
            # `size=` chứ không phải `scale_factor=4`: với cạnh là bội số 32 thì hai cách cho kết
            # quả y hệt, nhưng `size=` còn ĐÚNG khi ai đó đưa vào một khổ lẻ. Đầu ra luôn bằng
            # đúng khổ đầu vào, không có ngoại lệ nào phải nhớ.
            logit = F.interpolate(logit, size=image.shape[2:], mode="bilinear",
                                  align_corners=False)
            return logit.softmax(dim=1)

    return EncoderDecoder, Exported


# =================================================================================================
# TẦNG TRONG — chạy bên trong venv tạm
# =================================================================================================

_STATE = {}


def _state_dict(ckpt: Path):
    """Đọc `.pth` một lần rồi nhớ — `--verify` dựng model bốn lần, tải lại 45 MB mỗi lần thì phí."""
    import torch

    key = str(ckpt)
    if key not in _STATE:
        _STATE[key] = torch.load(key, map_location="cpu", weights_only=False)
    return _STATE[key]


def _load(ckpt: Path, sr_ratios=SR_RATIOS, break_norms: bool = False):
    """
    Nạp checkpoint vào kiến trúc dựng tay. Trả `(net, exported, ck)`.

    `load_state_dict(strict=True)` LÀ phép kiểm phần tên/shape — xem docstring đầu file. Ném lỗi ở
    đây là ĐÚNG hành vi, không phải thiếu sót: file này chạy tay, một lần, bởi lập trình viên, và
    một remap sai KHÔNG được phép đi tiếp và biến thành một file `.onnx` trông bình thường.
    (Luật "suy giảm chứ không crash" là luật của `retouch/`, thứ chạy trên máy người dùng. Ở
    đồ một-lần của lập trình viên thì ngược lại: im lặng đi tiếp mới là hỏng.)
    """
    EncoderDecoder, Exported = _build_torch_modules(sr_ratios, break_norms)
    net = EncoderDecoder()

    ck = _state_dict(ckpt)
    sd = ck["state_dict"] if isinstance(ck, dict) and "state_dict" in ck else ck
    net.load_state_dict(sd, strict=True)
    net.eval()
    return net, Exported(net).eval(), ck


def _export(model, out: Path, sample) -> Path:
    import torch

    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".onnx.part")
    torch.onnx.export(
        model, (sample,), str(tmp),
        input_names=["image"], output_names=["prob"],
        # Batch động tuy không ai dùng (app xử lý một ảnh một lần) nhưng miễn phí; H/W động là
        # bắt buộc — xem mục "TRỤC ĐỘNG HAY 1024 CỐ ĐỊNH" ở đầu file.
        dynamic_axes={"image": {0: "N", 2: "H", 3: "W"},
                      "prob": {0: "N", 2: "H", 3: "W"}},
        opset_version=OPSET, do_constant_folding=True, dynamo=False)
    tmp.replace(out)
    return out


def _session(path: Path):
    import onnxruntime as ort

    so = ort.SessionOptions()
    so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    return ort.InferenceSession(str(path), so, providers=["CPUExecutionProvider"])


def _real_inputs(limit: int = 4):
    """
    Ảnh THẬT để kiểm, thu về 1024 cạnh dài, cạnh ngắn bội số 32 — đúng lưới mà `faceparse.py`
    dùng. Không có ảnh thì trả nhiễu, và nói rõ là nhiễu: nhiễu ngẫu nhiên KHÔNG phát hiện được
    sr_ratio sai (xem docstring), nên đó là phép kiểm yếu hơn hẳn.
    """
    import cv2
    import numpy as np

    folder = ROOT.parent / "Demo" / "Ảnh Raw demo"
    files = sorted(p for p in folder.glob("*") if p.suffix.lower() in
                   (".jpg", ".jpeg", ".png")) if folder.exists() else []
    out = []
    for p in files[:limit]:
        bgr = cv2.imread(str(p), cv2.IMREAD_COLOR)
        if bgr is None:
            continue
        h, w = bgr.shape[:2]
        s = 1024.0 / max(h, w)
        short = max(32, int(round(min(h, w) * s / 32)) * 32)
        tw, th = (1024, short) if w >= h else (short, 1024)
        out.append((p.name, cv2.resize(bgr, (tw, th), interpolation=cv2.INTER_AREA), bgr))
    if not out:
        rng = np.random.default_rng(0)
        out = [("NHIỄU (không có ảnh thật — phép kiểm yếu)",
                (rng.random((672, 1024, 3)) * 255).astype("uint8"), None)]
    return out


def _to_tensor(bgr):
    import numpy as np
    rgb = bgr[..., ::-1].astype(np.float32)
    return np.ascontiguousarray(rgb.transpose(2, 0, 1)[None])


def _verify(net, model, sess, ckpt: Path) -> bool:
    """
    Ba phép kiểm, theo thứ tự mạnh dần. Trả False nếu bất kỳ phép nào trượt.
    """
    import numpy as np
    import torch

    import cv2

    ok = True
    tol = 1e-3
    samples = _real_inputs()

    # ── 1. TORCH vs ONNX ───────────────────────────────────────────────────────────────────
    # Phép kiểm YẾU NHẤT trong bốn phép, và phải nói rõ vì sao: nó chỉ chứng minh ONNX làm ĐÚNG
    # NHỮNG GÌ TORCH LÀM. Nếu kiến trúc dựng sai thì cả hai cùng sai và bảng này vẫn đẹp.
    print("\n─── 1. torch vs ONNX (chỉ chứng minh XUẤT đúng, KHÔNG chứng minh KIẾN TRÚC đúng)")
    print("   " + " " * 43 + " ".join(f"{c.split()[-1][:5]:>7s}" for c in CLASSES))
    worst = 0.0
    for name, bgr, _ in samples:
        x = _to_tensor(bgr)
        with torch.no_grad():
            ref = model(torch.from_numpy(x)).numpy()
        got = sess.run(["prob"], {"image": x})[0]
        per = np.abs(ref - got).reshape(ref.shape[1], -1).max(axis=1)
        worst = max(worst, float(per.max()))
        print(f"   {bgr.shape[1]}×{bgr.shape[0]} {name[:30]:30s} "
              + " ".join(f"{v:7.1e}" for v in per))
    print(f"   max|Δ| toàn cục = {worst:.2e}   ngưỡng = {tol:.0e}   "
          + ("ĐẠT" if worst <= tol else "TRƯỢT"))
    ok &= worst <= tol

    # ── 2. TRỤC ĐỘNG THẬT SỰ ĐỘNG ──────────────────────────────────────────────────────────
    print("\n─── 2. trục H/W động — MỘT file, nhiều khổ, kể cả ảnh dọc và khổ lẻ")
    ref_bgr = samples[0][1]
    for th, tw in ((672, 1024), (1024, 672), (512, 512), (352, 544), (350, 545)):
        x = _to_tensor(cv2.resize(ref_bgr, (tw, th), interpolation=cv2.INTER_AREA))
        got = sess.run(["prob"], {"image": x})[0]
        with torch.no_grad():
            ref = model(torch.from_numpy(x)).numpy()
        d = float(np.abs(ref - got).max())
        good = got.shape == (1, NUM_CLASSES, th, tw) and d <= tol
        ok &= good
        note = "" if th % 32 == 0 and tw % 32 == 0 else "  (khổ LẺ — vẫn phải ra đúng khổ)"
        print(f"   {tw}×{th} → {tuple(got.shape)}  max|Δ|={d:.1e}  "
              + ("ĐẠT" if good else "TRƯỢT") + note)

    # ── 3. sr_ratio ĐƯỢC GHIM BỞI SHAPE — chứng minh, không suy luận ───────────────────────
    print("\n─── 3. sr_ratios sai có ĐI LỌT được không? (đề bài cảnh báo đúng chỗ này)")
    for bad in ((1, 4, 2, 1), (4, 4, 2, 1), (8, 4, 2, 2)):
        try:
            _load(ckpt, sr_ratios=bad)
            print(f"   sr_ratios={bad}  → NẠP ĐƯỢC  ‼️ TRƯỢT: nó đi lọt")
            ok = False
        except (RuntimeError, KeyError) as e:
            why = str(e).strip().splitlines()[0][:64]
            print(f"   sr_ratios={bad}  → strict=True CHẶN  ({why}…)")
    print(f"   sr_ratios đúng {SR_RATIOS} là bộ DUY NHẤT nạp được — shape của "
          "`attn.sr.weight` (C,C,s,s) ghim nó.")

    # ── 4. NGỮ NGHĨA — phép kiểm duy nhất bắt được lỗi KHÔNG đổi shape ─────────────────────
    print("\n─── 4. ngữ nghĩa: lớp của model có rơi đúng chỗ giải phẫu không?")
    print("   nguồn sự thật ĐỘC LẬP = đa giác landmark MediaPipe, không phải chính model này.")
    print("   đối chứng âm = ĐẢO norm1/norm2 — vẫn nạp strict=True, 192/192 khoá, model vẫn chạy.")
    good_scores = _anatomy(model, samples)
    if good_scores is None:
        print("   BỎ QUA — venv tạm không có mediapipe, hoặc thiếu models/face_landmarker.task.")
        print("   Đây là phép kiểm QUAN TRỌNG NHẤT; bỏ qua nó là ship mà chưa biết đúng sai,")
        print("   nên nó tính là TRƯỢT. Chạy `python engine/bootstrap.py --model-only` rồi thử lại.")
        ok = False
    else:
        _, broken, _ = _load(ckpt, break_norms=True)
        bad_scores = _anatomy(broken, samples)
        print(f"\n   {'ảnh':32s} {'lips':>7s} {'mắt':>7s}  │ đảo norm: {'lips':>7s} {'mắt':>7s}")
        for (n, a, b), (_, c, d) in zip(good_scores, bad_scores):
            print(f"   {n[:32]:32s} {a:7.3f} {b:7.3f}  │           {c:7.3f} {d:7.3f}")
        g = float(np.mean([a for _, a, _ in good_scores]))
        bd = float(np.mean([a for _, a, _ in bad_scores]))
        sane = g > 0.5 and g > bd * 2.0
        ok &= sane
        print(f"   trung bình lips: đúng {g:.3f}  vs  đảo norm {bd:.3f}   "
              + ("ĐẠT — và phép kiểm CÓ răng" if sane else "TRƯỢT"))
    return bool(ok)


def _anatomy(model, samples):
    """
    Với mỗi ảnh: phần khối lượng lớp `lips` (và `left/right eye`) nằm BÊN TRONG đa giác landmark
    tương ứng. Gần 1 nghĩa là model đặt môi vào đúng chỗ có môi.

    Đây là phép kiểm ngữ nghĩa, và nó dùng MỘT NGUỒN SỰ THẬT ĐỘC LẬP (MediaPipe FaceMesh), không
    phải chính model đang kiểm.
    """
    import numpy as np
    import torch

    try:
        sys.path.insert(0, str(ROOT))
        from retouch import landmarks          # cần mediapipe — thường KHÔNG có trong venv tạm
    except Exception:
        return None

    out = []
    for name, bgr, full in samples:
        if full is None:
            continue
        try:
            faces = landmarks.detect(bgr)
        except Exception:
            return None
        if not faces:
            continue
        f = faces[0]
        with torch.no_grad():
            p = model(torch.from_numpy(_to_tensor(bgr))).numpy()[0]
        out.append((name, _inside(p[6], f.regions["lips"], bgr.shape[:2]),
                    max(_inside(p[4], f.regions["eye_l"], bgr.shape[:2]),
                        _inside(p[4], f.regions["eye_r"], bgr.shape[:2]))))
    return out


def _inside(plane, poly, shape) -> float:
    import cv2
    import numpy as np

    m = np.zeros(shape, np.uint8)
    cv2.fillPoly(m, [np.round(poly).astype(np.int32)], 1)
    # Nới 1.5% cạnh dài: đa giác landmark là viền môi/mắt, còn model gán nhãn cả mép ngoài. Không
    # nới thì điểm số bị phạt vì một chuyện đúng.
    k = max(3, int(round(max(shape) * 0.015)) | 1)
    m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    tot = float(plane.sum())
    return float((plane * m).sum() / tot) if tot > 1e-6 else 0.0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1],
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--checkpoint", type=Path, default=None,
                    help="đường dẫn .pth; không có thì tải về thư mục tạm")
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--venv", type=Path, default=None, help="dùng lại venv tạm đã có")
    ap.add_argument("--keep-venv", action="store_true")
    ap.add_argument("--no-verify", action="store_true")
    ap.add_argument("--dump-config", action="store_true",
                    help="in nguyên văn config mmseg nhúng trong checkpoint rồi thoát")
    args = ap.parse_args()

    if not _torch_available():
        return _bootstrap_and_reexec(args)

    import torch

    work = Path(tempfile.gettempdir()) / "easyportrait-ckpt"
    ckpt = args.checkpoint or _download(CKPT_URL, work / "segformer-fp-1024.pth")

    if args.dump_config:
        ck = torch.load(str(ckpt), map_location="cpu", weights_only=False)
        print(ck["meta"]["config"])
        return 0

    print(f"[nạp] {ckpt}")
    net, model, ck = _load(ckpt)
    n_par = sum(p.numel() for p in net.parameters())
    meta = ck.get("meta", {})
    print(f"      strict=True ĐẠT — {len(ck['state_dict'])} khoá khớp cả tên lẫn shape")
    print(f"      {n_par/1e6:.2f} M tham số · mmseg {meta.get('mmseg_version','?')} · "
          f"epoch {meta.get('epoch','?')} · mIoU {meta.get('hook_msgs',{}).get('best_score','?')}")
    print(f"      lớp: {', '.join(f'{i} {c}' for i, c in enumerate(CLASSES))}")

    sample = torch.zeros(1, 3, 672, 1024)
    out = _export(model, args.out, sample)
    print(f"[xuất] {out}  {out.stat().st_size/1e6:.1f} MB  opset {OPSET}")

    if args.no_verify:
        return 0
    sess = _session(out)
    ok = _verify(net, model, sess, ckpt)
    print("\n" + ("TẤT CẢ ĐẠT — .onnx dùng được." if ok else
                  "CÓ PHÉP KIỂM TRƯỢT — KHÔNG được ship file này."))
    if not ok:
        out.unlink(missing_ok=True)     # trượt thì không để lại file, để không ai lỡ dùng
        print("Đã xoá file .onnx vừa xuất.")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
