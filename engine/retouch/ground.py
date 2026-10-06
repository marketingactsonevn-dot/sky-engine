# -*- coding: utf-8 -*-
"""
DÒ VẬT THỂ THEO MÔ TẢ — Grounding DINO tiny chạy ONNX Runtime, trả HỘP cho một CÂU CHỮ.

=================================================================================================
NÓ LẤP ĐÚNG CÁI LỖ MÀ `detect.py` VÀ `segment_anything.py` ĐỂ LẠI
=================================================================================================
Sổ đăng ký (nhóm 05/23 `object_detection`) ghi rõ hai bộ đang chạy KHÁC VIỆC nhau và không bộ nào
thay được bộ này:

  · YOLOX (`detect.py`) biết «ở đâu có một vật thuộc 80 lớp COCO» — nhưng 80 lớp ấy không có
    «cái kính», «bàn tay», «micro», «dây chuyền», «kẹp tóc»: đúng những thứ che mặt trong ảnh
    chân dung studio;
  · SAM 2.1 (`segment_anything.py`) khoanh được BẤT KỲ vật nào — nhưng phải có người CHỈ VÀO nó
    trước. Nó không biết vật tên gì và không tự tìm.

Bộ này là chỗ nối: gõ «glasses» là ra hộp của cái kính, rồi hộp ấy đi tiếp ĐÚNG đường cũ — SAM
nhận hộp, trả mặt nạ ôm sát, đổ vào cùng sổ nét mà cọ và hộp YOLOX đang dùng. Vì thế hình dạng
câu trả lời ở đây CHÉP NGUYÊN của `detect.do()` (`lop · lopVi · diem · hop · hopTyLe · dienTich`),
thêm đúng một trường `moTa` để app biết hộp này đến từ câu chữ nào. App không cần một đường thứ
hai để bấm.

=================================================================================================
VÌ SAO LÀ GROUNDING DINO TINY, VÀ VÌ SAO KHÔNG PHẢI OWLv2 / YOLO-World
=================================================================================================
Ba ứng viên ONNX không cần torch được xét 05/09/2026, đo trên chính máy này (Apple Silicon,
onnxruntime 1.19.2, CPU), cùng 12 ảnh bench, hộp chuẩn vẽ tay TRƯỚC khi chạy model (bàn đo nháp,
không còn trong kho). Tóm tắt — GDINO fp32 1 180–1 270 ms/lượt, OWLv2 1 900–2 050 ms; điểm kính/micro
0,86–0,91 (IoU 0,94–0,98) so với 0,70–0,72 của OWLv2:

  · **Grounding DINO tiny** (IDEA-Research, Apache-2.0; bản ONNX `onnx-community`, cùng giấy
    phép) — Swin-T + BERT, 719 MB fp32. Bắt được kính · micro · bàn tay · mũ · hoa · dây chuyền
    trên ảnh thật của bench, hộp ôm sát. Đây là ứng viên sổ đăng ký đã ghi tên từ đầu, và số đo
    không cho lý do nào để đổi.
  · **OWLv2 base** (Google, Apache-2.0) — 614 MB, khổ vào 960², ViT-B/16 ⇒ 3 600 patch, chậm hơn
    hẳn trên CPU và hộp lỏng hơn trên vật nhỏ (kính, micro) — đúng ca này sinh ra để giải.
  · **YOLO-World** — bản Ultralytics là AGPL-3.0 (chốt «không thương mại» KHÔNG gỡ ràng buộc
    AGPL, xem `detect.py`); bản gốc AILab-CVC là GPL-3.0 và cần thêm CLIP text encoder 254 MB.
    Loại vì giấy phép trước khi đo.

Bản **fp32** chứ không phải bản lượng tử hoá int8 (204 MB): int8 của bản xuất này chạy CHẬM HƠN
fp32 trên ORT arm64 (đo cùng ngày) và điểm tụt — nhỏ hơn 3,5 lần trên đĩa không đổi được gì khi
cả tốc độ lẫn chất lượng đều thua. Một file, không có cỡ để chọn — cùng luật với `detect.py`.

=================================================================================================
TOKENIZER VIẾT TAY, KHÔNG KÉO `tokenizers`/`transformers` VÀO VENV
=================================================================================================
Grounding DINO đọc câu chữ qua BERT uncased. Tokenizer của BERT là WordPiece trên một `vocab.txt`
30 522 dòng: hạ chữ thường, bỏ dấu, tách dấu câu, rồi ghép tham lam từ trái sang phải với tiền tố
`##`. Đó là ~60 dòng Python thuần và KHÔNG có phần nào cần một thư viện: kéo `tokenizers` (một
wheel Rust) vào venv chỉ để làm việc này là thêm một thứ phải đóng gói, phải kiểm bundle, và phải
giải thích cho bản cài — trong khi `vocab.txt` (231 KB) đi cùng kho model như một file trọng số
thứ hai và được kiểm SHA-256 y hệt.

Bỏ dấu là chuyện CÓ Ý NGHĨA cho tiếng Việt: «kính» sẽ thành «kinh», và BERT tiếng Anh không biết
«kinh» là gì. Nên trước khi tokenize, mỗi cụm đi qua một bảng từ Việt → Anh (`TU_DIEN`) cho những
thứ hay gặp trong ảnh chân dung; cụm không có trong bảng thì coi là tiếng Anh và gửi nguyên. Câu
trả lời giữ CẢ HAI chữ: `lop` là chữ Anh đã gửi cho model, `lopVi` là chữ Đại ca gõ — để danh sách
trên màn hình đọc đúng thứ vừa gõ.

=================================================================================================
MỖI CỤM MỘT LƯỢT RIÊNG — KHÔNG GHÉP «glasses . hand» VÀO MỘT CÂU, DÙ MODEL CHO PHÉP
=================================================================================================
Grounding DINO nhận một câu nhiều cụm («glasses . microphone . hand») và trả điểm theo từng vị trí
chữ, nên cách rẻ nhất là MỘT lượt cho cả câu. Đo 05/09 trên ảnh bench, và cách rẻ ấy hỏng theo hai
kiểu mà một bảng điểm trung bình không thấy:

    demo_train_16 (tay giơ)   «hand»              tay 0,44
                              «glasses . hand»    tay 0,27  ← tụt dưới ngưỡng 0,30, mất
                              «hand . glasses»    tay 0,46  ← ĐỔI THỨ TỰ, tay lại về
    ffhq/06151 (micro)        «microphone»        micro 0,86
                              «glasses . microphone . hand»   KHÔNG còn hộp micro, mọc «glasses» 0,33

Điểm của một cụm phụ thuộc vào cụm ĐỨNG CẠNH nó và THỨ TỰ gõ — tức «kính, tay» và «tay, kính» ra
hai danh sách khác nhau, và người dùng không có cách nào biết vì sao. Nên ở đây mỗi cụm chạy MỘT
lượt riêng trên cùng một tensor ảnh (tiền xử lý một lần): K cụm = K × ~1,2 s, đổi lấy kết quả của
từng cụm ĐỘC LẬP với những cụm khác và với thứ tự. Trần 6 cụm (~7 s) — ai cần hơn thì gõ đợt hai.
`test_ground.py` canh đúng tính bất biến ấy: «glasses . hand» và «hand . glasses» phải ra cùng hộp
tay với cùng điểm.

=================================================================================================
CHẶN, CÓ HUỶ THẬT — `RunOptions.terminate`
=================================================================================================
Một lượt tốn vài giây (xem `MS_MOT_LUOT`) — đủ dài để cú Huỷ có nghĩa (khác SAM: cú bấm đầu
0,7 s, sau đó 15 ms, nên `/segment` không có cửa huỷ). ORT cho phép đặt `RunOptions.terminate =
True` từ luồng khác và lượt `run()` đang chạy sẽ ném ra giữa chừng. `huy()` làm đúng việc ấy cho mọi
lượt đang mở; lượt bị cắt ném `DaHuy` để route trả 499, không phải 500.
"""
from __future__ import annotations

import json
import os
import threading
import time
import unicodedata
from pathlib import Path

import cv2
import numpy as np

from . import nha_model
from . import core, dau_trong_so
from .detect import nms

# ═════════════════════════════════════════════════════════════════════════════════════════════
# KHO TRỌNG SỐ
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: PHẢI TRÙNG TỪNG KÝ TỰ với `KHO_CHUNG` ở `app/src-tauri/src/gdino.rs` và
#: `app/src/lib/gdino/model.ts`. Cùng cảnh báo ở `detect.py`: lệch một ký tự là màn hình báo «đã
#: có model» còn engine đi tìm ở thư mục khác.
KHO_CHUNG = "/Users/Shared/AI_LIBRARY/SKY_Engine/GDINO"

ENV_KHO = "RETOUCH_GDINO_KHO"
#: Env ép execution provider: `cpu` | `coreml`. Vắng = CPU.
ENV_EP = "RETOUCH_GDINO_EP"

_CAI_DAT = "Library/Application Support/SKY Engine/gdino-settings.json"

#: Hai file, theo đúng thứ tự bộ tải bên Rust liệt kê — để câu «còn thiếu cái nào» đọc như nhau
#: ở hai tầng. Tên đặt lại từ `onnx/model.onnx` của bản xuất: trong một kho chung, một file tên
#: `model.onnx` là một file không ai biết của ai.
TEN_MODEL = "grounding_dino_tiny.onnx"
TEN_VOCAB = "vocab.txt"
TEN_FILE: tuple[str, ...] = (TEN_MODEL, TEN_VOCAB)

#: Khổ vào — CỐ ĐỊNH trong đồ thị ONNX (`pixel_values: [1,3,800,800]`, `pixel_mask: [1,800,800]`),
#: không phải một hằng ta được chọn.
KHO_VAO = 800
#: Chuẩn hoá ImageNet của `GroundingDinoImageProcessor` (`preprocessor_config.json` của chính bản
#: xuất này): RGB, chia 255, trừ mean chia std. Bỏ một bước là mạng vẫn chạy, chỉ là điểm tụt.
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)
#: Số vị trí chữ tối đa mà model đọc (`max_text_len` trong `config.json`).
TOI_DA_TOKEN = 256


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
    return kho() / TEN_MODEL


def duong_vocab() -> Path:
    return kho() / TEN_VOCAB


def thieu_file() -> list[str]:
    """Tên những file CÒN THIẾU. HỎI ĐĨA mỗi lần — trạng thái phải ĐO, không phải khai."""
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
    """Chưa tải trọng số. Kế thừa `RuntimeError` để tầng route của `service.py` không phải thêm
    nhánh `except` nào."""


class DaHuy(RuntimeError):
    """Lượt đã bị `huy()` cắt ngang."""


def _thieu() -> ThieuTrongSo:
    con = thieu_file()
    # «thiếu N trong M file», không viết `N/M`: `check:windows` đọc `}/{` là nối đường dẫn tay.
    return ThieuTrongSo(
        f"Chưa có trọng số dò theo mô tả (Grounding DINO) trong kho {kho()} — còn thiếu "
        f"{len(con)} trong {len(TEN_FILE)} file ({', '.join(con)}). "
        f"Mở Trung tâm cấu hình › Retouch › Dò theo mô tả để tải (719 MB)."
    )


# ═════════════════════════════════════════════════════════════════════════════════════════════
# TỪ ĐIỂN VIỆT → ANH — cho những thứ hay che mặt / hay thừa trong ảnh chân dung
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Không phải bộ dịch: một bảng tra cho cụm NGẮN mà thợ ảnh hay gõ. Cụm không có ở đây được gửi
# nguyên (coi là tiếng Anh). Khoá là chữ thường có dấu; `_chuan_khoa` bỏ dấu cả hai vế nên gõ
# «kinh» hay «kính» đều tra ra. Mỗi khoá một cụm Anh — không bịa từ đồng nghĩa dài dòng: Grounding
# DINO đọc câu ngắn tốt hơn câu dài.
TU_DIEN: dict[str, str] = {
    "kính": "glasses", "kính mắt": "glasses", "mắt kính": "glasses", "kính râm": "sunglasses",
    "kính đen": "sunglasses", "gọng kính": "glasses",
    "micro": "microphone", "mic": "microphone", "mi-crô": "microphone", "míc": "microphone",
    "tay": "hand", "bàn tay": "hand", "ngón tay": "finger", "cánh tay": "arm",
    "điện thoại": "phone", "điện thoại di động": "phone",
    "mũ": "hat", "nón": "hat", "mũ lưỡi trai": "cap", "mũ nồi": "beret",
    "hoa": "flower", "bó hoa": "bouquet",
    "dây chuyền": "necklace", "vòng cổ": "necklace", "khuyên tai": "earring", "bông tai": "earring",
    "vòng tay": "bracelet", "lắc tay": "bracelet", "nhẫn": "ring", "đồng hồ": "watch",
    "kẹp tóc": "hair clip", "băng đô": "headband", "nơ": "bow",
    "son": "lipstick", "thỏi son": "lipstick", "phấn": "compact powder", "hộp phấn": "compact powder",
    "cọ trang điểm": "makeup brush", "gương": "mirror",
    "ly": "cup", "cốc": "cup", "chai": "bottle", "chai nước": "bottle",
    "người": "person", "người lạ": "person", "trẻ em": "child", "chó": "dog", "mèo": "cat",
    "ghế": "chair", "bàn": "table", "túi": "bag", "túi xách": "handbag", "ba lô": "backpack",
    "dây điện": "cable", "dây": "cord", "biển hiệu": "sign", "chữ": "text", "logo": "logo",
    "cà vạt": "tie", "khăn": "scarf", "khăn quàng": "scarf", "khẩu trang": "face mask",
    "tai nghe": "headphones", "máy ảnh": "camera", "ô": "umbrella", "dù": "umbrella",
    "bánh mì": "bread", "chanh": "lemon", "táo": "apple", "trái cây": "fruit",
    "nốt ruồi": "mole", "mụn": "pimple", "sẹo": "scar", "hình xăm": "tattoo",
}


def _bo_dau(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def _chuan_khoa(s: str) -> str:
    return " ".join(_bo_dau(s).lower().replace("đ", "d").split())


_TU_DIEN_KHONG_DAU: dict[str, str] = {_chuan_khoa(k): v for k, v in TU_DIEN.items()}


def dich_cum(cum: str) -> str:
    """Một cụm Đại ca gõ → cụm tiếng Anh gửi cho model. Không có trong bảng ⇒ trả nguyên (đã
    gọt khoảng trắng và hạ chữ thường — BERT uncased không phân biệt hoa/thường)."""
    goc = " ".join(cum.split())
    if not goc:
        return ""
    return _TU_DIEN_KHONG_DAU.get(_chuan_khoa(goc), goc.lower())


#: Trần số cụm một lượt gọi — mỗi cụm là một lượt ORT ~1,2 s (xem khối «MỖI CỤM MỘT LƯỢT RIÊNG»).
TOI_DA_CUM = 6


def tach_cum(mo_ta: str, toi_da: int = TOI_DA_CUM) -> list[str]:
    """
    Câu Đại ca gõ → danh sách cụm. Ngăn cách bằng dấu chấm, phẩy, chấm phẩy, gạch đứng hoặc xuống
    dòng — «kính, micro . bàn tay» là ba cụm. Cụm trùng (sau dịch) bỏ; trần `toi_da` cụm vì mỗi
    cụm là một lượt model riêng.
    """
    ra: list[str] = []
    thay: set[str] = set()
    for phan in mo_ta.replace("|", ".").replace(";", ".").replace(",", ".").replace("\n", ".").split("."):
        c = " ".join(phan.split())
        if not c:
            continue
        en = dich_cum(c)
        if not en or en in thay:
            continue
        thay.add(en)
        ra.append(c)
        if len(ra) >= toi_da:
            break
    return ra


# ═════════════════════════════════════════════════════════════════════════════════════════════
# TOKENIZER BERT (WordPiece, uncased) — thuần Python, đọc `vocab.txt`
# ═════════════════════════════════════════════════════════════════════════════════════════════

def _la_dau_cau(c: str) -> bool:
    o = ord(c)
    if (33 <= o <= 47) or (58 <= o <= 64) or (91 <= o <= 96) or (123 <= o <= 126):
        return True
    return unicodedata.category(c).startswith("P")


def _la_cjk(o: int) -> bool:
    return ((0x4E00 <= o <= 0x9FFF) or (0x3400 <= o <= 0x4DBF) or (0x20000 <= o <= 0x2A6DF)
            or (0x2A700 <= o <= 0x2B73F) or (0x2B740 <= o <= 0x2B81F) or (0x2B820 <= o <= 0x2CEAF)
            or (0xF900 <= o <= 0xFAFF) or (0x2F800 <= o <= 0x2FA1F))


def tach_co_ban(text: str) -> list[str]:
    """BasicTokenizer của BERT uncased: hạ chữ thường, bỏ dấu, tách dấu câu và chữ CJK thành
    token riêng."""
    ra: list[str] = []
    for c in text:
        o = ord(c)
        if o == 0 or o == 0xFFFD or unicodedata.category(c).startswith("C"):
            continue
        if _la_cjk(o):
            ra.append(" ")
            ra.append(c)
            ra.append(" ")
        else:
            ra.append(c)
    chu = _bo_dau("".join(ra).lower())
    out: list[str] = []
    for tu in chu.split():
        dang: list[str] = []
        for c in tu:
            if _la_dau_cau(c):
                if dang:
                    out.append("".join(dang))
                    dang = []
                out.append(c)
            else:
                dang.append(c)
        if dang:
            out.append("".join(dang))
    return out


class TokenizerBert:
    """WordPiece tham lam theo `vocab.txt`. Đủ cho Grounding DINO: `[CLS] … [SEP]`, mọi
    `token_type_ids` = 0."""

    def __init__(self, vocab: dict[str, int]):
        self.vocab = vocab
        self.cls = vocab["[CLS]"]
        self.sep = vocab["[SEP]"]
        self.unk = vocab["[UNK]"]
        self.cham = vocab["."]

    @classmethod
    def tu_file(cls, duong: Path) -> "TokenizerBert":
        vocab: dict[str, int] = {}
        with open(duong, encoding="utf-8") as f:
            for i, dong in enumerate(f):
                vocab.setdefault(dong.rstrip("\n").rstrip("\r"), i)
        for bat_buoc in ("[CLS]", "[SEP]", "[UNK]", "."):
            if bat_buoc not in vocab:
                raise ValueError(f"vocab.txt thiếu token {bat_buoc!r} — không phải vocab BERT uncased")
        return cls(vocab)

    def wordpiece(self, tu: str) -> list[int]:
        if len(tu) > 100:
            return [self.unk]
        ra: list[int] = []
        dau = 0
        while dau < len(tu):
            cuoi = len(tu)
            tim: int | None = None
            while dau < cuoi:
                manh = tu[dau:cuoi]
                if dau > 0:
                    manh = "##" + manh
                if manh in self.vocab:
                    tim = self.vocab[manh]
                    break
                cuoi -= 1
            if tim is None:
                return [self.unk]
            ra.append(tim)
            dau = cuoi
        return ra

    def ma_hoa_cum(self, cum: str) -> list[int]:
        ids: list[int] = []
        for tu in tach_co_ban(cum):
            ids.extend(self.wordpiece(tu))
        return ids


def ma_hoa(tok: TokenizerBert, cum_en: list[str]) -> tuple[np.ndarray, list[tuple[int, int]]]:
    """
    Danh sách cụm tiếng Anh → `input_ids [1, L]` theo khuôn Grounding DINO
    (`[CLS] cụm1 . cụm2 . [SEP]`) và VỊ TRÍ `(đầu, cuối)` của từng cụm trong dãy ấy.

    Vị trí là thứ giải mã cần: model trả 256 điểm cho mỗi hộp, một điểm cho một VỊ TRÍ CHỮ, và
    «hộp này là của cụm nào» = cụm có điểm cao nhất trên chính những vị trí của nó. Cắt ở
    `TOI_DA_TOKEN` (giữ chỗ cho `[SEP]`) — cụm nào không còn chỗ thì bỏ, không cắt giữa cụm.
    """
    ids: list[int] = [tok.cls]
    vi_tri: list[tuple[int, int]] = []
    for c in cum_en:
        manh = tok.ma_hoa_cum(c)
        if not manh:
            continue
        if len(ids) + len(manh) + 2 > TOI_DA_TOKEN:
            break
        vi_tri.append((len(ids), len(ids) + len(manh)))
        ids.extend(manh)
        ids.append(tok.cham)
    ids.append(tok.sep)
    return np.asarray(ids, dtype=np.int64)[None], vi_tri


# ═════════════════════════════════════════════════════════════════════════════════════════════
# SESSION — nạp lười, có khoá
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: Số đo trên máy này 05/09/2026 (xem BAO-CAO) — UI dùng để dự báo TRƯỚC cú bấm và để vẽ thanh
#: tiến trình theo thời gian, y như `inpaint_lama.TYPICAL_MS`.
MS_MOT_LUOT: dict[str, float] = {
    "CPUExecutionProvider": 1_900.0,
}
MS_NAP: dict[str, float] = {
    "CPUExecutionProvider": 1_400.0,
}

LAST_MS: float = 0.0
LOAD_MS: float = 0.0

_SESSION: object | None = None
_TOK: TokenizerBert | None = None
_HONG = False
_EP_DANG_DUNG: str = ""
#: DẤU của model + vocab đã nạp (ASTRA-AUD-006) — xem `dau_trong_so`. `vocab.txt` phải nằm
#: trong dấu: nó là thứ `TokenizerBert.tu_file` đọc, và nó cũng là thứ đã đóng dấu `_HONG` khi
#: hỏng — sửa lại vocab mà không quên cờ ấy thì mọi cú gõ chữ vẫn báo hỏng.
_DAU: dau_trong_so.Dau = dau_trong_so.CHUA_NAP
_KHOA_NAP = threading.Lock()


def _thu_tu_ep() -> list[str]:
    ep = (os.environ.get(ENV_EP) or "").strip().lower()
    if ep == "coreml":
        return ["CoreMLExecutionProvider", "CPUExecutionProvider"]
    return ["CPUExecutionProvider"]


def _dau_hai_file() -> dau_trong_so.Dau:
    return dau_trong_so.dau(duong_model(), duong_vocab())


def _phien() -> tuple[object, TokenizerBert] | None:
    """`(session, tokenizer)`. Nạp lười, nhớ lại. `None` = thiếu file HOẶC nạp hỏng — người gọi
    phân biệt bằng `co_model()`."""
    global _SESSION, _TOK, _HONG, _DAU, LOAD_MS, _EP_DANG_DUNG
    if (_SESSION is not None and _TOK is not None) or _HONG:
        if _dau_hai_file() == _DAU:
            return (_SESSION, _TOK) if _SESSION is not None and _TOK is not None else None
        reset()          # trọng số/vocab đã đổi ⇒ quên phiên VÀ cờ hỏng, rồi nạp lại bên dưới
    with _KHOA_NAP:
        if _SESSION is not None and _TOK is not None:
            return _SESSION, _TOK
        if _HONG:
            return None
        _DAU = _dau_hai_file()
        if not co_model():
            return None
        import onnxruntime as ort
        try:
            tok = TokenizerBert.tu_file(duong_vocab())
        except (OSError, ValueError):
            _HONG = True
            return None
        co = ort.get_available_providers()
        for ep in _thu_tu_ep():
            if ep not in co:
                continue
            try:
                t0 = time.perf_counter()
                s = ort.InferenceSession(str(duong_model()), providers=[ep])
                LOAD_MS = (time.perf_counter() - t0) * 1000.0
                _SESSION, _TOK, _EP_DANG_DUNG = s, tok, ep
                return s, tok
            except Exception:            # noqa: BLE001 — EP kế tiếp, không giết cú bấm
                continue
        _HONG = True
        return None


def reset() -> None:
    """Thả phiên để lần sau nạp lại — dùng khi Đại ca vừa tải/dời/xoá trọng số trong cùng phiên
    engine, và cho bộ kiểm."""
    global _SESSION, _TOK, _HONG, _DAU, _EP_DANG_DUNG
    with _KHOA_NAP:
        _SESSION, _TOK, _HONG, _EP_DANG_DUNG = None, None, False, ""
        _DAU = dau_trong_so.CHUA_NAP


def ep_dang_dung() -> str:
    return _EP_DANG_DUNG


def loaded() -> bool:
    return _SESSION is not None


def du_bao_ms(so_cum: int = 1) -> float:
    """Dự báo THÔ cho UI, cho `so_cum` cụm (mỗi cụm một lượt). Cộng phí nạp khi phiên chưa có —
    hứa 2 giây rồi bắt chờ 3,5 là một lời nói dối người dùng đo được bằng mắt."""
    ep = ep_dang_dung() or _thu_tu_ep()[0]
    return (MS_MOT_LUOT.get(ep, 1_900.0) * max(1, so_cum)
            + (0.0 if loaded() else MS_NAP.get(ep, 1_400.0)))


# ═════════════════════════════════════════════════════════════════════════════════════════════
# LƯỢT & HUỶ — mỗi lượt một `RunOptions`, `huy()` bật cờ terminate của mọi lượt đang mở
# ═════════════════════════════════════════════════════════════════════════════════════════════

_KHOA_LUOT = threading.Lock()
_LUOT_KE = 0
_LUOT_MO: dict[int, object] = {}      # lượt → RunOptions (để `huy()` với tới)
_LUOT_HUY: set[int] = set()


def _mo_luot() -> int:
    global _LUOT_KE
    with _KHOA_LUOT:
        _LUOT_KE += 1
        _LUOT_MO[_LUOT_KE] = None
        return _LUOT_KE


def _dong_luot(luot: int) -> None:
    with _KHOA_LUOT:
        _LUOT_MO.pop(luot, None)
        _LUOT_HUY.discard(luot)


def _soat_huy(luot: int) -> None:
    with _KHOA_LUOT:
        bi = luot in _LUOT_HUY
    if bi:
        raise DaHuy("đã huỷ lượt dò theo mô tả")


def _gan_run_options(luot: int, ro: object) -> None:
    with _KHOA_LUOT:
        if luot in _LUOT_MO:
            _LUOT_MO[luot] = ro
        if luot in _LUOT_HUY:
            ro.terminate = True          # huỷ đến TRƯỚC khi run bắt đầu vẫn phải thắng


def huy() -> int:
    """Xin huỷ MỌI lượt đang chạy — bật `terminate` trên `RunOptions` của chúng để `run()` ném ra
    giữa chừng. Trả số lượt đã đánh dấu; 0 = không có gì để huỷ."""
    with _KHOA_LUOT:
        for luot, ro in _LUOT_MO.items():
            _LUOT_HUY.add(luot)
            if ro is not None:
                ro.terminate = True
        return len(_LUOT_MO)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# TIỀN XỬ LÝ — thư ảnh (letterbox) vào khung 800² + pixel_mask
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Khổ vào cố định 800×800 mà ảnh chân dung thì 2:3. Hai cách nhét: BÓP THẲNG (méo vật) hay THƯ
# ẢNH giữ tỉ lệ rồi che phần đệm bằng `pixel_mask = 0`. Chọn thư ảnh: đó đúng là cách model được
# huấn luyện (ảnh trong một lô được đệm và che), vật giữ hình, và hộp trả về chuẩn hoá theo vùng
# ảnh THẬT (position embedding của DETR chuẩn hoá theo mask) — nên phép nghịch chỉ là nhân với
# khổ ảnh gốc, cùng cách `GroundingDinoProcessor.post_process_grounded_object_detection` làm.


def _thu_anh(bgr: np.ndarray) -> tuple[np.ndarray, np.ndarray, float]:
    """Trả `(pixel_values [1,3,800,800] f32, pixel_mask [1,800,800] i64, r)`."""
    h, w = bgr.shape[:2]
    r = min(KHO_VAO / max(1, h), KHO_VAO / max(1, w))
    nw, nh = max(1, int(round(w * r))), max(1, int(round(h * r)))
    nho = cv2.resize(bgr, (nw, nh), interpolation=cv2.INTER_AREA if r < 1.0 else cv2.INTER_LINEAR)
    rgb = cv2.cvtColor(nho, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
    rgb = (rgb - MEAN) / STD
    khung = np.zeros((KHO_VAO, KHO_VAO, 3), dtype=np.float32)
    khung[:nh, :nw] = rgb
    mask = np.zeros((1, KHO_VAO, KHO_VAO), dtype=np.int64)
    mask[0, :nh, :nw] = 1
    x = np.ascontiguousarray(khung.transpose(2, 0, 1)[None], dtype=np.float32)
    return x, mask, r


def _sigmoid(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-np.clip(x, -50.0, 50.0)))


def giai_ma(logits: np.ndarray, pred_boxes: np.ndarray, vi_tri: list[tuple[int, int]],
            nguong: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    `logits [900, 256]` + `pred_boxes [900, 4]` (cx, cy, w, h chuẩn hoá) → `(hộp xyxy chuẩn hoá
    [M,4], điểm [M], chỉ số cụm [M])` cho những hộp qua ngưỡng.

    Điểm của một hộp với một cụm = MAX của xác suất trên các vị trí chữ của cụm ấy — cách của
    `get_phrases_from_posmap` trong repo gốc, thay vì cách của HF (lấy max trên cả 256 vị trí rồi
    dò ngược token nào > ngưỡng chữ): với nhiều cụm trong một câu, cách HF hay ghép nhãn của hai
    cụm vào một hộp («glasses hand»), còn cách này trả đúng một cụm.
    """
    if not vi_tri:
        return np.zeros((0, 4), np.float32), np.zeros(0, np.float32), np.zeros(0, np.int32)
    xs = _sigmoid(logits.astype(np.float32))                       # [900, 256]
    diem_cum = np.stack([xs[:, a:b].max(axis=1) for a, b in vi_tri], axis=1)   # [900, K]
    cum = diem_cum.argmax(axis=1)
    diem = diem_cum[np.arange(diem_cum.shape[0]), cum]
    giu = diem >= nguong
    if not giu.any():
        return np.zeros((0, 4), np.float32), np.zeros(0, np.float32), np.zeros(0, np.int32)
    b = pred_boxes[giu].astype(np.float32)
    hop = np.empty_like(b)
    hop[:, 0] = b[:, 0] - b[:, 2] / 2
    hop[:, 1] = b[:, 1] - b[:, 3] / 2
    hop[:, 2] = b[:, 0] + b[:, 2] / 2
    hop[:, 3] = b[:, 1] + b[:, 3] / 2
    return np.clip(hop, 0.0, 1.0), diem[giu].astype(np.float32), cum[giu].astype(np.int32)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# DÒ
# ═════════════════════════════════════════════════════════════════════════════════════════════

#: Ngưỡng điểm mặc định. HF mặc định 0,25; ở đây 0,30 vì danh sách này để BẤM VÀO — một hộp sai
#: đắt hơn một hộp đúng bị sót (sót thì còn cây cọ). Vẫn thấp hơn 0,35 của YOLOX vì điểm của
#: Grounding DINO là xác suất theo chữ, thường thấp hơn điểm vật×lớp của YOLOX cho cùng một vật.
NGUONG_DIEM = 0.30
NGUONG_IOU = 0.5
TOI_DA = 30
#: `lopId` của hộp theo mô tả = 1000 + chỉ số cụm — nằm ngoài 0..79 của COCO để `idVatThe` bên
#: app không bao giờ trùng khoá với một hộp YOLOX cùng toạ độ.
LOP_ID_GOC = 1000


@nha_model.dung("ground")
def do(bgr: np.ndarray, mo_ta: str, nguong: float = NGUONG_DIEM, iou: float = NGUONG_IOU,
       toi_da: int = TOI_DA, luot: int | None = None) -> list[dict]:
    """
    Dò theo mô tả trên một ảnh BGR uint8. Trả danh sách hộp, **sắp theo DIỆN TÍCH giảm dần** —
    cùng hình dạng và cùng lý do với `detect.do()`, thêm `moTa` (cụm đã gõ) mỗi hộp. Mỗi cụm
    trong `mo_ta` là MỘT lượt model riêng (xem khối «MỖI CỤM MỘT LƯỢT RIÊNG» đầu file), nên
    `LAST_MS` là tổng của K lượt.

    Ném `ThieuTrongSo` khi chưa tải model, `ValueError` khi câu rỗng, `DaHuy` khi bị cắt.
    """
    global LAST_MS
    ph = _phien()
    if ph is None:
        if not co_model():
            raise _thieu()
        raise RuntimeError(
            f"Không dựng được phiên ONNX cho {duong_model()} — file có thể hỏng hoặc tải cụt, "
            f"thử xoá rồi tải lại trong Trung tâm cấu hình.")
    s, tok = ph
    cum_goc = tach_cum(mo_ta)
    if not cum_goc:
        raise ValueError("chưa gõ mô tả — cần ít nhất một cụm, ví dụ «glasses»")
    cum_en = [dich_cum(c) for c in cum_goc]
    if bgr is None or bgr.size == 0:
        return []
    if bgr.ndim == 2:
        bgr = cv2.cvtColor(bgr, cv2.COLOR_GRAY2BGR)
    elif bgr.shape[2] == 4:
        bgr = bgr[:, :, :3]
    h, w = bgr.shape[:2]

    import onnxruntime as ort
    if luot is not None:
        _soat_huy(luot)

    t0 = time.perf_counter()
    x, mask, _ = _thu_anh(bgr)                    # tiền xử lý MỘT lần cho mọi cụm
    hop_ds: list[np.ndarray] = []
    diem_ds: list[np.ndarray] = []
    cum_ds: list[np.ndarray] = []
    # MỖI CỤM MỘT LƯỢT — lý do và số đo ở khối cùng tên đầu file. Cửa huỷ soát TRƯỚC mỗi lượt và
    # `RunOptions` gắn vào lượt để `huy()` cắt được GIỮA lượt đang chạy.
    for k, en in enumerate(cum_en):
        if luot is not None:
            _soat_huy(luot)
        ro = ort.RunOptions()
        if luot is not None:
            _gan_run_options(luot, ro)
        ids, vi_tri = ma_hoa(tok, [en])
        dau_vao = {
            "pixel_values": x,
            "pixel_mask": mask,
            "input_ids": ids,
            "token_type_ids": np.zeros_like(ids),
            "attention_mask": np.ones_like(ids),
        }
        try:
            logits, boxes = s.run(None, dau_vao, run_options=ro)
        except Exception as exc:                                       # noqa: BLE001
            if ro.terminate or "terminate" in str(exc).lower():
                raise DaHuy("đã huỷ lượt dò theo mô tả") from None
            raise
        h1, d1, _ = giai_ma(logits[0], boxes[0], vi_tri, nguong)
        hop_ds.append(h1)
        diem_ds.append(d1)
        cum_ds.append(np.full(h1.shape[0], k, np.int32))
    LAST_MS = (time.perf_counter() - t0) * 1000.0
    if luot is not None:
        _soat_huy(luot)

    hop = np.concatenate(hop_ds, axis=0) if hop_ds else np.zeros((0, 4), np.float32)
    diem = np.concatenate(diem_ds, axis=0) if diem_ds else np.zeros(0, np.float32)
    cum = np.concatenate(cum_ds, axis=0) if cum_ds else np.zeros(0, np.int32)
    if hop.shape[0] == 0:
        return []
    # NMS THEO TỪNG CỤM — cùng thủ thuật dịch hộp theo chỉ số lớp của `detect.do()`.
    lech = cum.astype(np.float32) * 2.0
    giu = nms(hop + lech[:, None], diem, iou)

    ra_ds: list[dict] = []
    for i in giu:
        x1, y1, x2, y2 = (float(v) for v in hop[i])
        bw, bh = (x2 - x1) * w, (y2 - y1) * h
        if bw < 1.0 or bh < 1.0:
            continue
        k = int(cum[i])
        ra_ds.append({
            "lopId": LOP_ID_GOC + k,
            "lop": cum_en[k],
            "lopVi": cum_goc[k],
            "moTa": cum_goc[k],
            "diem": round(float(diem[i]), 4),
            "hop": [round(x1 * w, 1), round(y1 * h, 1), round(bw, 1), round(bh, 1)],
            "hopTyLe": [round(x1, 6), round(y1, 6), round(bw / w, 6), round(bh / h, 6)],
            "dienTich": round(bw * bh / max(1.0, float(w * h)), 6),
            "hayDung": False,
        })
    ra_ds.sort(key=lambda d: d["dienTich"], reverse=True)
    return ra_ds[:toi_da]


@nha_model.dung("ground")
def do_file(duong: str, mo_ta: str, nguong: float = NGUONG_DIEM, iou: float = NGUONG_IOU,
            toi_da: int = TOI_DA) -> dict:
    """
    Bản khai cho `POST /ground`. Đọc file, dò, trả hộp kèm khung + số đo — cùng khuôn `detect.do_file`.

    Phiên phải dựng TRƯỚC khi đọc một file 45 MP: thiếu trọng số thì câu trả lời đúng là «chưa
    tải model», và bắt người dùng chờ giải nén JPEG để nghe câu ấy là vô ích.
    """
    luot = _mo_luot()
    try:
        _soat_huy(luot)
        p = Path(duong)
        if not p.is_file():
            raise FileNotFoundError(f"không thấy ảnh: {duong}")
        if _phien() is None and not co_model():
            raise _thieu()
        # `core.imread` (cửa đọc chung — HEIC/RAW/ICC/đường dẫn Unicode, xem `detect.do_file`) áp
        # orientation EXIF như đường dò YOLOX và đường vá — ba đường cùng một hệ toạ độ, nên
        # `hopTyLe` của hộp này đổ thẳng vào sổ nét được. `khung` khai khổ đã xoay, cùng hợp đồng
        # với `/detect`.
        bgr = core.imread(p, cv2.IMREAD_COLOR)
        if bgr is None:
            raise FileNotFoundError(f"không mở được ảnh (định dạng lạ hoặc file hỏng): {duong}")
        _soat_huy(luot)
        ds = do(bgr, mo_ta, nguong=nguong, iou=iou, toi_da=toi_da, luot=luot)
        return {
            "hop": ds,
            "khung": {"w": int(bgr.shape[1]), "h": int(bgr.shape[0])},
            "moTa": mo_ta,
            "cum": [{"goc": c, "en": dich_cum(c)} for c in tach_cum(mo_ta)],
            "nguong": float(nguong),
            "ms": round(LAST_MS, 1),
            "ep": ep_dang_dung(),
        }
    finally:
        _dong_luot(luot)


def trang_thai() -> dict:
    """Bản khai cho `GET /ground` — mọi trường ĐO lúc hỏi, không nhớ từ lần trước."""
    thieu = thieu_file()
    return {
        "sanSang": not thieu,
        "kho": str(kho()),
        "file": list(TEN_FILE),
        "thieu": thieu,
        "ep": ep_dang_dung(),
        "epUuTien": _thu_tu_ep()[0],
        "daNap": loaded(),
        # Cho MỘT cụm (đã cộng phí nạp nếu chưa dựng phiên). Mỗi cụm là một lượt riêng — UI nhân
        # với số cụm Đại ca gõ, `msMoiCum` là phần tăng thêm cho mỗi cụm kế.
        "msDuBao": round(du_bao_ms(1), 1),
        "msMoiCum": MS_MOT_LUOT.get(ep_dang_dung() or _thu_tu_ep()[0], 1_900.0),
        "toiDaCum": TOI_DA_CUM,
        "nguong": NGUONG_DIEM,
        "toiDa": TOI_DA,
        "viDu": ["glasses", "microphone", "hand"],
    }


# Vào sổ nhả-khi-rảnh (HM-AI-13) — dùng lại `reset()` sẵn có, xem `nha_model.py`.
nha_model.khai("ground", reset, loaded)
