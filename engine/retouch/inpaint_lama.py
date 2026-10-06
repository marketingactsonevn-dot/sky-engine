"""
LaMa inpainting — backend VÁ SINH DA cho retouch (mụn · tóc con · nếp nhăn).

=================================================================================================
VÌ SAO TỒN TẠI — và vì sao đường tần-số không đủ
=================================================================================================
Người dùng chốt sau khi thử đường giảm-biên-độ-dải-tần cho nếp nhăn: "nó đang giảm điểm đen chứ
không phải xoá nếp nhăn — cần học lại kiến thức từ các app chỉnh ảnh." Đúng: Evoto/Retouch4me
XOÁ nếp bằng inpaint sinh ảnh — vùng nếp được THAY bằng da tổng hợp từ da lân cận, nếp biến mất
hẳn mà lỗ chân lông vẫn còn. Thao tác tần-số chỉ làm NHẠT vệt tối; ceiling của nó là "mờ đi",
không bao giờ là "sạch".

Model: LaMa (Samsung AI, Apache-2.0), bản ONNX `Carve/LaMa-ONNX` `lama_fp32.onnx` (208 MB),
input CỐ ĐỊNH 512×512. ~2.2 s một lượt trên CPU máy này.

=================================================================================================
THANG ĐẦU VÀO: 0..1 VÀO — 0..255 RA. BẢN TRƯỚC GHI NGƯỢC, VÀ ĐÓ LÀ MỘT LỖI THẬT
=================================================================================================
Bản trước của chính file này ghi *"thang 0..255 (đo thực nghiệm: input 0..1 cho ra rác 3..255;
input 0..255 tái tạo vùng ngoài mask lệch < 1/255)"* và code làm đúng như thế. Đo lại 01/08 trên
**6 ảnh demo × 2 hình mask** (đốm tròn 40 px và dải 20×300 px), so đầu ra với đầu vào:

    đưa vào 0..255  →  NGOÀI mask lệch **250–252 / 255**   (ảnh ra gần như TRẮNG TOÀN BỘ)
    đưa vào 0..1    →  NGOÀI mask lệch **0.00 / 255**      (tái tạo chính xác từng bit)

Không có ngoại lệ nào trong 12 lượt. Đầu ra ở CẢ HAI trường hợp đều nằm thang 0..255, nên bước
"chia 255 sau khi chạy" của bản cũ vẫn đúng — chỗ sai chỉ là bước NHÂN 255 trước khi chạy.

Chuyện này giải thích một dấu vết cũ. Sổ nợ LaMa-nếp-nhăn tháng 7 (đã xoá) chẩn đoán LaMa hỏng vì mask nếp
nhăn bắt nhầm tóc con, và mô tả triệu chứng nguyên văn là *"LaMa vá thành VỆT KEM dọc sợi"*.
Vệt kem chính là ảnh trắng ở trên: mọi chỗ LaMa chạm vào đều bị đắp gần trắng, bất kể mask đúng
hay sai. Mask nếp nhăn có thể vẫn có vấn đề riêng, nhưng **chưa ai từng thấy LaMa vá đúng trong
app này** — con số nào đo trên nhánh đó cũng là đo trên một backend hỏng.

=================================================================================================
KHẾ ƯỚC HIỆU NĂNG — giống analyzer, KHÔNG giống slider
=================================================================================================
2.2 s không được phép nằm trên đường kéo slider. Người gọi PHẢI cache kết quả theo ẢNH + MASK
(MaskCache._memo), rồi để slider chỉ BLEND giữa ảnh gốc và bản đã vá. Mask vì thế phải dựng từ
những thứ không phụ thuộc biên độ slider (vùng nào đang bật thì có thể — một tổ hợp vùng là một
lần vá).
"""
from __future__ import annotations

import threading
import time
from pathlib import Path

import cv2
import numpy as np

from . import nha_model

MODEL = Path(__file__).resolve().parent.parent / "models" / "lama_fp32.onnx"

#: Khổ vào cố định của bản ONNX này.
_SIDE = 512

_SESSION = None
_FAILED = False

#: Thời gian (ms) của LƯỢT CHẠY GẦN NHẤT, và của lần NẠP model. UI cần cả hai để cái đồng hồ
#: đếm giây trên nút "xoá bằng AI" nói sự thật thay vì đoán: lượt đầu tiên của một phiên phải
#: cộng thêm thời gian nạp (đo được 2 721 ms) — hứa 2 giây rồi bắt chờ 5 giây là một lời nói dối
#: mà người dùng đo được bằng đồng hồ của chính họ.
LAST_MS: float = 0.0
LOAD_MS: float = 0.0

#: Measured on the reference machine (M1 Pro) — callers use it to show an estimate BEFORE the click.
TYPICAL_MS = 2082.0
TYPICAL_LOAD_MS = 2721.0


def available() -> bool:
    """Có model trên đĩa và chưa từng thất bại khi nạp."""
    return MODEL.exists() and not _FAILED


def loaded() -> bool:
    """Model đã nằm trong RAM chưa — quyết định lượt tới có phải trả phí nạp hay không."""
    return _SESSION is not None


#: Khoá NẠP model — từ khi có `preload()` (09/08/2026) session có thể được nạp từ HAI luồng
#: cùng lúc: luồng preload nền của service và lượt `inpaint()` đầu tiên. Không khoá thì cả hai
#: cùng dựng một InferenceSession 208 MB — một bản bị vứt, RAM đỉnh gấp đôi đúng lúc boot.
_LOAD_LOCK = threading.Lock()


def _session():
    global _SESSION, _FAILED, LOAD_MS
    if _SESSION is None and not _FAILED:
        with _LOAD_LOCK:
            if _SESSION is not None or _FAILED:      # luồng kia vừa nạp xong trong lúc chờ khoá
                return _SESSION
            try:
                import onnxruntime as ort
                # CPUExecutionProvider AND ONLY IT (§M2 and §K13 of `docs/BAY-RETOUCH.md`). Measured:
                # CoreML makes LaMa 3.4× SLOWER — 6 991 ms vs 2 082 ms, load 20 742 ms vs 2 721 ms. ONNX
                # Runtime states why: "number of partitions supported by CoreML: 621 / number of nodes
                # in the graph: 7956". The graph is chopped into 621 pieces and CPU↔ANE transfers eat
                # the gain. Do not "optimise" this.
                t0 = time.perf_counter()
                _SESSION = ort.InferenceSession(str(MODEL), providers=["CPUExecutionProvider"])
                LOAD_MS = (time.perf_counter() - t0) * 1000.0
            except Exception:
                # Thiếu model / onnxruntime hỏng → mọi người gọi rơi về backend cổ điển của họ.
                _FAILED = True
    return _SESSION


def preload(wait: bool = False) -> None:
    """
    Nạp session ORT TRƯỚC khi có ai bấm — gọi từ luồng nền của `service.serve()` ngay sau
    READY, để lượt LaMa đầu tiên của phiên không phải cõng 2,2–2,7 s phí nạp ngay giữa một
    request `/preview` (đúng khoản làm nổ watchdog 8 s của app, đo 09/08).

    AN TOÀN GỌI NHIỀU LẦN: đã nạp / đã hỏng / thiếu model là không-làm-gì; hai lời gọi đua
    nhau thì `_LOAD_LOCK` trong `_session` bảo đảm chỉ một lần nạp thật.

    `wait=True` nạp NGAY TRONG luồng gọi (dành cho chính luồng nền của service — nó đã là
    luồng riêng rồi, đẻ thêm một luồng nữa chỉ tốn một cái tên trong stack trace); mặc định
    `wait=False` đẻ luồng daemon và trả về tức thì, cho người gọi đang đứng trên đường nóng.
    """
    if not available() or loaded():
        return
    if wait:
        _session()
    else:
        threading.Thread(target=_session, name="lama-preload", daemon=True).start()


def reset() -> None:
    """
    Thả phiên + cờ hỏng để lượt sau nạp lại (HM-AI-13). Cùng hợp đồng `detect.reset()` /
    `face_restore.reset()`. Trước HM-AI-13 module này KHÔNG có cửa nào để nhả 208 MB trọng số — và
    phần lớn hơn nhiều là kho cấp phát ORT lớn theo mỗi lượt (đo ở đầu `nha_model.py`). Người gọi
    đang cầm tham chiếu cục bộ vẫn chạy xong; sổ `nha_model` bảo đảm không ai đang mượn khi gọi.
    """
    global _SESSION, _FAILED
    with _LOAD_LOCK:
        _SESSION = None
        _FAILED = False


def inpaint_voi(sess, bgr: np.ndarray, mask: np.ndarray) -> np.ndarray | None:
    """
    `inpaint` nhưng chạy trên MỘT session ORT đưa vào — cho pool của `tools/wm_lama.py` (WM-01,
    10/09): hai session cùng model chạy song song, mỗi luồng cầm session riêng. Thân hàm là
    thân của `inpaint`; `inpaint` gọi lại hàm này với session của module. Một bản toán, hai
    chỗ gọi — không chép.

    `sess=None` trả None (cùng hợp đồng «backend không chạy được»). Lỗi lúc `run` KHÔNG ghi
    `_FAILED` toàn cục ở đây: session này là của người gọi, họ tự xử.
    """
    if sess is None:
        return None
    h, w = bgr.shape[:2]
    if h < 8 or w < 8 or not np.any(mask > 0.5):
        return bgr

    rgb = cv2.cvtColor((np.clip(bgr, 0.0, 1.0) * 255.0).astype(np.uint8), cv2.COLOR_BGR2RGB)
    rgb = cv2.resize(rgb, (_SIDE, _SIDE), interpolation=cv2.INTER_AREA).astype(np.float32)
    rgb *= np.float32(1.0 / 255.0)
    m = cv2.resize(np.clip(mask, 0.0, 1.0), (_SIDE, _SIDE), interpolation=cv2.INTER_LINEAR)
    mb = (m > 0.35).astype(np.float32)
    mb = cv2.dilate(mb, np.ones((3, 3), np.float32))
    try:
        y = sess.run(None, {"image": rgb.transpose(2, 0, 1)[None],
                            "mask": mb[None, None]})[0][0]
    except Exception:
        return None
    out512 = np.clip(y.transpose(1, 2, 0), 0.0, 255.0)
    out = cv2.resize(out512, (w, h), interpolation=cv2.INTER_CUBIC)
    out = cv2.cvtColor(out.astype(np.uint8), cv2.COLOR_RGB2BGR).astype(np.float32) / 255.0
    soft = np.clip(cv2.GaussianBlur(np.clip(mask, 0.0, 1.0), (0, 0), 1.5), 0.0, 1.0)
    return bgr * (1.0 - soft[..., None]) + out * soft[..., None]


@nha_model.dung("inpaint_lama")
def inpaint(bgr: np.ndarray, mask: np.ndarray) -> np.ndarray | None:
    """
    Vá vùng `mask` (float 0..1, 1 = vá) của `bgr` (float32 0..1). Trả mảng MỚI cùng khổ,
    hoặc None nếu backend không chạy được — người gọi tự rơi về đường cũ, không ném.

    Ảnh được đưa về 512×512 cho model rồi phóng lại; phần dán vào ảnh gốc CHỈ nằm trong mask
    (composite với mask mềm), nên độ mềm do phóng đại chỉ chạm đúng vùng vá — da ngoài mask
    giữ nguyên từng bit. Thân phép toán ở `inpaint_voi` (10/09) — đây chỉ là bản gọi với
    session của module, cộng hai sổ mà UI Retouch đọc: `LAST_MS` và cờ `_FAILED`.
    """
    sess = _session()
    if sess is None:
        return None
    global LAST_MS, _FAILED
    t0 = time.perf_counter()
    ra = inpaint_voi(sess, bgr, mask)
    LAST_MS = (time.perf_counter() - t0) * 1000.0
    if ra is None:
        _FAILED = True   # session của module vừa gãy — mọi người gọi sau rơi về backend cổ điển
    return ra


# =================================================================================================
# VÁ THEO VÙNG CẮT — đường dùng cho Healing Tool (hồi sinh 01/08/2026)
# =================================================================================================
#
# VÌ SAO PHẢI CÓ, KHÔNG DÙNG LẠI `inpaint()` ĐƯỢC. Bản ONNX này có khổ vào CỐ ĐỊNH 512×512. Đưa
# cả khung 1600×1067 vào thì mọi thứ bị nén 3.1 lần trước khi model nhìn thấy, rồi phóng ngược
# lại — chỗ vá nhận đúng độ phân giải của một ảnh 512px. Người dùng xoá một sợi dây điện rộng
# 20 px sẽ thấy một vệt nhoè rộng 20 px. Cắt một ô 512 px NGAY QUANH vết rồi vá thì model làm
# việc ở tỉ lệ 1:1 và chỗ vá sắc bằng phần còn lại của ảnh.
#
# Ở 45 MP thì chuyện này không còn là "sắc hơn" mà là "dùng được hay không": tỉ lệ nén sẽ là 16
# lần, tức mỗi pixel model sinh ra phải phủ 256 pixel ảnh.
#
# NGỮ CẢNH LÀ NGUYÊN LIỆU, KHÔNG PHẢI PHẦN THỪA. LaMa sinh nội dung từ những gì nó NHÌN THẤY, nên
# hộp cắt phải rộng hơn vết vá đủ để chứa thứ cần chép: một vết trên trán cần thấy trán, một vết
# trên áo kẻ cần thấy đủ vài sọc. Lề dưới đây tính theo cạnh của vết chứ không phải hằng số pixel
# — vết to cần nhiều ngữ cảnh hơn vết nhỏ, và cùng một công thức phải đúng ở 1600px lẫn 8192px.

#: Lề quanh vết, theo cạnh dài của vết. 1.0 = hộp cắt rộng gấp ba lần vết (một lề mỗi bên).
REGION_PAD = 1.0

#: Sàn hộp cắt, tính theo cạnh dài ẢNH — hộp nhỏ hơn thế thì nội suy lên 512 là phóng đại, và
#: LaMa vẽ vào một tấm phóng to sẽ cho ra kết cấu to bất thường so với xung quanh.
REGION_MIN_FRAC = 0.10


def region_box(shape: tuple[int, int], mask: np.ndarray) -> tuple[slice, slice] | None:
    """
    Hộp cắt VUÔNG quanh vùng cần vá, hoặc None nếu mask rỗng.

    Vuông vì model vào 512×512: một hộp chữ nhật bị kéo méo trước khi model nhìn, và nó vẽ ra
    kết cấu méo đúng theo tỉ lệ đó. Hộp bị đẩy vào trong khung khi chạm mép chứ không bị cắt cụt
    — cắt cụt lại làm méo, đúng cái vừa tránh.
    """
    h, w = int(shape[0]), int(shape[1])
    ys, xs = np.where(mask > 0.5)
    if ys.size == 0:
        return None
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    side = max(y1 - y0, x1 - x0)
    side = int(round(side * (1.0 + 2.0 * REGION_PAD)))
    side = max(side, int(round(max(h, w) * REGION_MIN_FRAC)), 32)
    side = min(side, h, w)
    cy, cx = (y0 + y1) * 0.5, (x0 + x1) * 0.5
    ty = int(round(cy - side / 2.0))
    tx = int(round(cx - side / 2.0))
    ty = max(0, min(ty, h - side))
    tx = max(0, min(tx, w - side))
    return slice(ty, ty + side), slice(tx, tx + side)


def inpaint_region(bgr: np.ndarray, mask: np.ndarray) -> np.ndarray | None:
    """
    Như `inpaint()` nhưng chỉ đưa MỘT Ô CẮT quanh vết vào model. Trả mảng MỚI cỡ ảnh, hoặc None
    nếu backend không chạy được.

    Phần ngoài ô cắt được CHÉP, không đi qua model — nên nó giữ nguyên từng bit. Bên trong ô,
    `inpaint()` vẫn composite theo mask mềm, nên da ngoài mask cũng giữ nguyên.
    """
    box = region_box(bgr.shape[:2], mask)
    if box is None:
        return bgr
    ys, xs = box
    patched = inpaint(np.ascontiguousarray(bgr[ys, xs]),
                      np.ascontiguousarray(mask[ys, xs]))
    if patched is None:
        return None
    out = bgr.copy()
    out[ys, xs] = patched
    return out


# =================================================================================================
# VÁ VÙNG LỚN THEO Ô — đường cho mặt nạ NGƯỜI VẼ khổ lớn (ĐỢT 6 · V4, Đại ca chọn 24/08/2026)
# =================================================================================================
#
# VÌ SAO `inpaint_region` KHÔNG DÙNG ĐƯỢC CHO VÙNG LỚN — hai con số đo 26/08 trên khung tổng hợp
# 8192×5464 (44,8 MP), nét 'ai' giả lập dây điện chéo ~60% bề ngang:
#   · CHẤT LƯỢNG: hộp vuông một-lượt bị kẹp `min(side, h, w)` = 1401 px → nén 2,7× trước khi
#     model nhìn thấy; dây dài hết khung thì side chạm 5464 → nén 10,7× — mỗi pixel model sinh
#     phải phủ hơn trăm pixel thật, vá ra một vệt nhoè.
#   · PHỦ SÓT: hộp VUÔNG kẹp theo cạnh ngắn không chứa nổi một mask dài — nét 5114 px ngang chỉ
#     được vá đúng 1401 px ở giữa, ~70% sợi dây CÒN NGUYÊN mà không một lỗi nào được ném. Đây
#     chính là «trần kích thước mask» ẩn của đường hôm nay.
# Đường Ô chữa cả hai: cắt mặt nạ thành các Ô LÕI phủ kín hộp bao, mỗi Ô vá ở cửa sổ có LỀ ngữ
# cảnh (nén ≤ 1,5×), Ô sau nhìn thấy Ô trước đã vá (ngữ cảnh nối liền), và hoà biên cosine trên
# phần lề chồng nhau để mối nối không lộ bậc thang.

#: Trần cạnh hộp cho đường MỘT LƯỢT cũ. 896 px → nén 896/512 = 1,75× — cùng hạng với sàn
#: `REGION_MIN_FRAC` ở khổ xuất hôm nay (0,10 × 8192 = 819 px, nén 1,6×) vốn đã được chấp nhận
#: cho vết nhỏ. Hộp cần to hơn thế (hoặc mask không lọt hộp vuông) thì đi đường Ô.
LON_NGUONG = 896

#: Cạnh Ô LÕI (px ảnh thật). Các lõi xếp KHÍT phủ kín hộp bao mask — mọi pixel mask thuộc đúng
#: một lõi, nên mọi pixel mask đều được vá TRỌN bởi một Ô (trọng số 1), không có pixel «nửa vá».
TILE_LOI = 512

#: Lề ngữ cảnh + hoà biên quanh lõi. Cửa sổ = lõi ± lề = 768 px → model nhìn ở nén 1,5×; phần lề
#: chồng sang lõi hàng xóm là dốc cosine 0→1 — hai Ô cạnh nhau pha vào nhau trên 128 px thay vì
#: gặp nhau ở một đường cứng.
TILE_LE = 128

#: Ô «ngập mask» (mask phủ quá tỉ lệ này của cửa sổ) thì LaMa gần như không còn ngữ cảnh để chép
#: — nới lề ×4 (cửa sổ tối đa 1536 px, nén 3×) đổi độ nét lấy nội dung có nghĩa. Chỉ xảy ra ở
#: mảng đặc rất lớn (người lạ choán nửa khung), không xảy ra với dây điện mảnh.
TILE_NGAP = 0.60

#: Tiến độ của lượt vá Ô GẦN NHẤT — service/UI đọc để hiện «đang vá ô 3/12» (cùng kiểu sổ đo
#: một chiều như `LAST_MS`; không phải API điều khiển).
TIEN_DO = {"xong": 0, "tong": 0}


def _doc_ramp(n: int, len_dau: int, len_cuoi: int) -> np.ndarray:
    """Hồ sơ trọng số 1D cho một trục cửa sổ: dốc cosine 0→1 trên `len_dau` px đầu, 1 ở giữa,
    1→0 trên `len_cuoi` px cuối. Lề bị kẹp mất (cửa sổ chạm mép vùng) thì len = 0 → w = 1 tới
    tận mép — ở đó không có Ô hàng xóm nào để pha."""
    w = np.ones(n, np.float32)
    if len_dau > 0:
        i = np.arange(1, len_dau + 1, dtype=np.float32)
        w[:len_dau] = 0.5 - 0.5 * np.cos(np.pi * i / (len_dau + 1))
    if len_cuoi > 0:
        i = np.arange(1, len_cuoi + 1, dtype=np.float32)
        w[n - len_cuoi:] = (0.5 - 0.5 * np.cos(np.pi * i / (len_cuoi + 1)))[::-1]
    return w


@nha_model.dung("inpaint_lama")     # mượn TRỌN lượt nhiều Ô — nhả giữa hai Ô là nạp lại giữa chừng
def inpaint_lon_vao(anh: np.ndarray, mask: np.ndarray, moi_o=None) -> bool:
    """
    Vá vùng `mask` (float 0..1) của `anh` (float32 BGR 0..1) theo Ô. Trả True nếu vá xong,
    False nếu backend không chạy được — NGƯỜI GỌI tự lo đường lui (Telea), như `inpaint()`.

    SỬA `anh` TẠI CHỖ — ngoại lệ CÓ CHỦ Ý của luật «không module nào sửa ảnh đầu vào tại chỗ»
    (bất biến A6), và chỉ với khế ước: người gọi đưa vào MẢNH CỦA BẢN SAO CHÍNH MÌNH SỞ HỮU
    (`healing.apply` đưa view `out[ys, xs]` của bản copy nó vừa dựng). Vì sao phải thế: một
    buffer trung gian cỡ vùng là 82 MB cho một nét dây điện và 186 MB cho mask 30% khung ở
    44,8 MP — đường này sinh ra để giữ trần RAM, không phải để phá nó. Pixel NGOÀI mask
    (mask == 0) tuyệt đối không bị ghi — bất biến «ngoài mask trùng bit» giữ nguyên, có
    `tests/test_lama_nen.py` canh.

    THỨ TỰ Ô LÀ THUẬT TOÁN, không phải chi tiết: Ô sau đọc `anh` đã chứa Ô trước (kiểu «bóc
    hành») nên nội dung sinh ra nối liền qua biên Ô; đổi thứ tự là đổi kết quả. Thứ tự cố định
    theo hàng → cột, nên cùng (ảnh, mask) cho cùng kết quả — điều kiện để preview và export
    không lệch vì chuyện xếp Ô.

    `moi_o(i, n)` gọi sau MỖI Ô xong — điểm cắm tiến độ + huỷ (pipeline nối vào `step("heal")`,
    nơi `_bao` được phép ném `Cancelled`). Ngoại lệ từ `moi_o` CỐ Ý không bị nuốt: huỷ giữa
    chừng để lại vùng vá dở trên BẢN SAO của lượt render đã bị vứt — không chạm gì tới ảnh gốc.
    """
    if _session() is None:
        return False
    hard = mask > 0.5
    ys_, xs_ = np.where(hard)
    if ys_.size == 0:
        return True
    h, w = anh.shape[:2]
    # Hộp bao NỞ 4 px: mask mềm (`LINE_AA`) còn một viền ≤ 0,5 loang ra ngoài hộp cứng — nở để
    # viền đó vẫn nằm trong lõi của một Ô, không rơi vào dải trọng số < 1.
    by0 = max(0, int(ys_.min()) - 4); by1 = min(h, int(ys_.max()) + 5)
    bx0 = max(0, int(xs_.min()) - 4); bx1 = min(w, int(xs_.max()) + 5)

    # Lưới lõi phủ kín hộp bao; chỉ giữ Ô có mask thật.
    cac_o = []
    for cy in range(by0, by1, TILE_LOI):
        for cx in range(bx0, bx1, TILE_LOI):
            c = (cy, min(cy + TILE_LOI, by1), cx, min(cx + TILE_LOI, bx1))
            if hard[c[0]:c[1], c[2]:c[3]].any():
                cac_o.append(c)
    TIEN_DO["xong"], TIEN_DO["tong"] = 0, len(cac_o)

    for i, (cy0, cy1, cx0, cx1) in enumerate(cac_o):
        le = TILE_LE
        wy0, wy1 = max(0, cy0 - le), min(h, cy1 + le)
        wx0, wx1 = max(0, cx0 - le), min(w, cx1 + le)
        # Ô ngập mask → nới lề ×4 cho model còn thứ để chép (xem `TILE_NGAP`).
        if float(hard[wy0:wy1, wx0:wx1].mean()) > TILE_NGAP:
            le = TILE_LE * 4
            wy0, wy1 = max(0, cy0 - le), min(h, cy1 + le)
            wx0, wx1 = max(0, cx0 - le), min(w, cx1 + le)

        sub = np.ascontiguousarray(anh[wy0:wy1, wx0:wx1])
        msub = np.ascontiguousarray(mask[wy0:wy1, wx0:wx1])
        patched = inpaint(sub, msub)
        if patched is None:
            return False        # model gãy giữa chừng — người gọi phủ Telea trọn mask lên trên

        wy = _doc_ramp(wy1 - wy0, cy0 - wy0, wy1 - cy1)
        wx = _doc_ramp(wx1 - wx0, cx0 - wx0, wx1 - cx1)
        w2 = (wy[:, None] * wx[None, :])[..., None]
        # CHỈ ghi pixel trong mask: ngoài mask `patched` đã bằng `sub` từng bit (composite của
        # `inpaint`), nhưng `sub·(1−w) + patched·w` qua số thực có thể lệch 1 ulp — chọn lọc
        # theo mask là cách rẻ nhất biến «gần bằng» thành «bằng tuyệt đối».
        sel = msub > 0.0
        if sel.any():
            tron = sub * (1.0 - w2) + patched * w2
            anh[wy0:wy1, wx0:wx1][sel] = tron[sel]
        TIEN_DO["xong"] = i + 1
        if moi_o is not None:
            moi_o(i + 1, len(cac_o))
    return True


nha_model.khai("inpaint_lama", reset, loaded)

__all__ = ["MODEL", "TYPICAL_MS", "TYPICAL_LOAD_MS", "LAST_MS", "LOAD_MS",
           "available", "loaded", "preload", "reset", "inpaint", "region_box", "inpaint_region",
           "LON_NGUONG", "TILE_LOI", "TILE_LE", "TIEN_DO", "inpaint_lon_vao"]
