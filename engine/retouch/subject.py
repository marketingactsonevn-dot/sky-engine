"""
Dò CHỦ THỂ ở mức sợi tóc — BiRefNet chạy qua ONNX Runtime.

=================================================================================================
VÌ SAO CÓ MODULE NÀY KHI ĐÃ CÓ `segment` VÀ `matting`
=================================================================================================
Ba module, ba câu hỏi khác nhau, và chúng KHÔNG thay thế nhau:

    segment     "pixel này thuộc lớp nào" — tóc / da mặt / da người / quần áo / nền
    subject     "pixel này có thuộc CHỦ THỂ không" — đây, ở độ phân giải đủ để thấy sợi tóc
    matting     "bao nhiêu PHẦN TRĂM pixel này là chủ thể" — tinh biên ở khổ thật

`segment` dùng Selfie Multiclass chạy ở lưới **256×256**. Với bốn thanh làm sạch phông nó thừa
sức: chúng chỉ cần biết ĐẠI KHÁI chỗ nào là nền để khớp một mặt đa thức, và biên lệch vài pixel
thì không ai thấy.

Nhưng ĐỔI NỀN thì biên là toàn bộ vấn đề. Đo trên ba ảnh mẫu, so trực tiếp hai model:

    MediaPipe 256²   biên tóc bệt thành một khối; sợi tóc rơi ngang mặt biến mất hoàn toàn;
                     bím tóc thành một dải trơn; chai son trong tay dính vào người thành một cục
    BiRefNet 1024²   tách được từng sợi tóc bay trên đỉnh đầu, từng lọn của bím tóc, và viền
                     chai son có cả chi tiết vòi bơm

Ghép người lên nền mới bằng mặt nạ thứ nhất là ra ngay "ảnh cắt dán", và cái viền cứng quanh tóc
là thứ đầu tiên mắt người bắt được. Không bộ lọc nào ở bước sau cứu được, vì thông tin sợi tóc
đã không còn trong mặt nạ. `matting.refine` làm biên mềm rất tốt, nhưng nó tinh chỉnh biên ĐANG
CÓ — nó không dựng lại được một sợi tóc mà mask đầu vào đã nuốt mất.

=================================================================================================
HAI MODEL SỐNG CHUNG, CHỌN THEO VIỆC
=================================================================================================
BiRefNet đắt: **~9 giây** mỗi ảnh trên CPU 10 nhân, và không có đường nào rẻ hơn — thử
CoreMLExecutionProvider thì tiến trình **chết im lặng** giữa lúc biên dịch đồ thị, không ném,
không log. MediaPipe tốn ~138 ms.

Nên `background` giữ MediaPipe làm mặc định cho bốn thanh làm sạch, và chỉ gọi tới đây khi người
dùng thực sự ĐỔI NỀN. Cùng lập luận đã sinh ra hai bậc `fast`/`exact` của `pipeline`: ép một
model phục vụ cả hai việc là hoặc preview giật, hoặc biên tóc hỏng.

Chín giây đó thuộc về `Session`, chạy một lần cho mỗi ảnh, và KHÔNG được nằm trên đường đi của
một lần kéo thanh trượt.

=================================================================================================
GIẤY PHÉP VÀ VÌ SAO LẤY BẢN LITE
=================================================================================================
BiRefNet_lite — **MIT**, cả trọng số gốc (`ZhengPeng7/BiRefNet_lite`) lẫn bản xuất ONNX
(`onnx-community/BiRefNet_lite-ONNX`). Rõ ràng, không vướng — sạch hơn hẳn
`segformer-fp-1024.onnx` đang có trong `models/`, thứ mà nguyên văn giấy phép đến giờ vẫn chưa
đọc được. Xem sổ giấy phép dưới `bootstrap.MODEL_SPECS`.

Bản ĐẦY ĐỦ (`onnx-community/BiRefNet-ONNX`, 928 MB) đã tải về, đo, rồi XOÁ. Số đo trên hai ảnh
thật, so từng pixel với bản lite:

        lệch trung bình toàn khung   0.0022 và 0.0019
        lệch trung bình TRONG dải biên  0.083 và 0.087
        phần khung lệch quá 0.1      0.69% và 0.42%

Nặng gấp 4.1 lần, chậm gấp đôi, và khác biệt nằm dưới mức nhìn thấy được. Ghi lại ở đây để lần
sau không ai phải tải 928 MB về đo lại.
"""
from __future__ import annotations

import threading
from pathlib import Path

import cv2
import numpy as np

from . import nha_model

MODELS = Path(__file__).resolve().parents[1] / "models"
MODEL_FILE = MODELS / "birefnet_lite.onnx"

#: Khổ đầu vào của model. CỐ ĐỊNH trong đồ thị ONNX — không đổi được mà không xuất lại model.
INPUT_SIZE = 1024

#: Chuẩn hoá ImageNet, thứ tự RGB. Đây là tiền xử lý BiRefNet được huấn luyện cùng; sai bộ số
#: này thì model VẪN CHẠY và vẫn ra một mặt nạ trông hợp lý, chỉ kém hơn — loại lỗi im lặng tệ
#: nhất, vì không có gì báo và chỉ lộ ra khi đặt cạnh một bản cài đúng.
_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)

_session = None
_tried = False
_lock = threading.Lock()


def available() -> bool:
    """Có file model trên đĩa không. KHÔNG nạp — để UI bật/tắt nút mà không trả 2 giây nạp."""
    return MODEL_FILE.is_file()


def _get():
    """
    Nạp phiên ONNX, một lần, có khoá. `None` nếu không nạp được vì bất cứ lý do gì.

    `_tried` chặn thử lại: thiếu model thì mỗi lần render lại tốn một lần dò đĩa và một lần dựng
    `InferenceSession` hỏng, mà người dùng sẽ kéo thanh trượt hàng chục lần liên tiếp.
    """
    global _session, _tried
    with _lock:
        if _tried:
            return _session
        _tried = True
        if not MODEL_FILE.is_file():
            return None
        try:
            import onnxruntime as ort

            so = ort.SessionOptions()
            so.log_severity_level = 3
            # KHÔNG KHO CẤP PHÁT (arena) CPU — so trực tiếp 26/09 (bốn cấu hình arena, mỗi cấu hình một tiến trình sạch,
            # 3 lượt 1024²): mặc định footprint GIỮ LẠI 6 171 MB
            # sau lượt 1 và 10 983 MB từ lượt 2 (không co, kể cả khi đã thả phiên); tắt arena: 464 MB sau mỗi lượt, đầu
            # ra trùng, lượt 3,5–3,8 → 4,0–4,6 s (+13–20 %, một lần mỗi ảnh — alpha nằm ở ô `_SUBJECT`). Đỉnh RSS lúc
            # chạy vẫn ~11 GB (tạm thời). Tắt riêng mem-pattern chỉ chặn lượt 2 (6 170 MB) — không đủ.
            so.enable_cpu_mem_arena = False
            # CHỈ CPU. CoreMLExecutionProvider đã thử: tiến trình chết im lặng giữa lúc biên dịch
            # đồ thị — không ném, không log, không dòng kết quả nào. Một provider giết tiến trình
            # engine thì tệ hơn nhiều so với một provider chậm.
            _session = ort.InferenceSession(str(MODEL_FILE), so,
                                            providers=["CPUExecutionProvider"])
        except Exception:
            _session = None
        return _session


def loaded() -> bool:
    """Phiên đã nằm trong RAM chưa — `nha_model` chỉ nhả thứ đã nạp."""
    return _session is not None


def reset() -> None:
    """
    Thả phiên và cờ «đã thử» để lượt sau nạp lại (HM-AI-13). Đây là model tốn RAM nhất engine:
    đo 24/09, sau hai lượt suy luận footprint tiến trình mang thêm ~6–11 GB (kho cấp phát ORT
    theo khổ 1024², không co lại chừng nào phiên còn sống — số đo ở đầu `nha_model.py`). Không
    đụng `_SUBJECT_INFER_LOCK`/`_SUBJECT_LOCK` của `pipeline`: alpha đã dò vẫn nằm nguyên trong
    ô đệm `_SUBJECT`, chỉ ẢNH MỚI mới phải trả phí nạp lại.
    """
    global _session, _tried
    with _lock:
        _session = None
        _tried = False


@nha_model.dung("subject")
def detect(bgr: np.ndarray) -> np.ndarray | None:
    """
    Alpha CHỦ THỂ (1 = chủ thể, 0 = nền) ở khổ `INPUT_SIZE`², float32 0..1.

    Trả ở khổ MODEL chứ không ở khổ ảnh vào, và đó là cố ý: giá trị này được `Session` cache và
    dùng lại cho cả preview 1600px lẫn xuất 8192px. Trả ở khổ người gọi thì cache phải giữ một
    bản cho mỗi khổ, hoặc tệ hơn, chạy lại model 9 giây khi đổi khổ. Người gọi kéo giãn nó rồi
    đưa qua `matting.refine` — đúng chỗ đó mới là nơi biên được dựng ở độ phân giải thật.

    KHÔNG NÉM — cùng hợp đồng với `segment.segment()` và `background.measure()`. Thiếu model,
    ảnh rỗng, onnxruntime đổi API: tất cả ra `None`, và người gọi giữ nguyên ảnh.
    """
    if bgr is None or not hasattr(bgr, "shape") or bgr.ndim != 3 or bgr.size == 0:
        return None
    s = _get()
    if s is None:
        return None
    try:
        img = np.asarray(bgr, dtype=np.float32)
        if float(img.max()) > 1.5:          # nhận cả u8 lẫn float 0..1
            img = img / 255.0
        rgb = cv2.cvtColor(np.clip(img, 0.0, 1.0), cv2.COLOR_BGR2RGB)
        # INTER_AREA khi thu nhỏ: nó lấy trung bình cả ô nguồn nên một sợi tóc mảnh vẫn còn lại
        # dưới dạng một giá trị xám. INTER_LINEAR chỉ lấy 4 điểm và làm sợi tóc biến mất TRƯỚC
        # khi model kịp nhìn thấy — mất chi tiết ở bước tiền xử lý thì không có gì lấy lại được.
        x = cv2.resize(rgb, (INPUT_SIZE, INPUT_SIZE), interpolation=cv2.INTER_AREA)
        x = (x - _MEAN) / _STD
        x = np.ascontiguousarray(x.transpose(2, 0, 1)[None])

        out = s.run(None, {s.get_inputs()[0].name: x})[-1]
        a = np.asarray(out, dtype=np.float32).squeeze()
        if a.ndim != 2:
            return None
        # Vài bản xuất trả LOGIT chứ không phải xác suất. Nhận ra bằng khoảng giá trị rồi ép qua
        # sigmoid — nếu không, phép kẹp biên phía sau biến mọi biên mềm thành nhị phân cứng, tức
        # mất đúng cái mà cả module này tồn tại để lấy.
        if float(a.min()) < 0.0 or float(a.max()) > 1.0:
            a = 1.0 / (1.0 + np.exp(-a))
        if not np.isfinite(a).all():
            return None
        return np.ascontiguousarray(a, dtype=np.float32)
    except Exception:
        return None


# =================================================================================================
# IMAGE-BASED HAIR STRAND LAYER — beats the 33 % ceiling of the coarse matte (§M4 of
# `docs/BAY-RETOUCH.md`)
# =================================================================================================
# `at()` is an upscale-then-refine chain: alpha on a hair strand can NEVER exceed what the model's
# 1024² grid kept — exactly 33.29 % on the reference scene of `test_hair_matte`. The missing part is
# not lost downstream; it was lost when the model looked at the photo. This layer recovers it from
# the REAL IMAGE: it detects thin dark lines on a flat backdrop around the subject (optical core
# borrowed unchanged from `strayhair.strand_core` — the same numbers calibrated on the demos), then
# ADDS them to the matte with `max`. Add, not multiply, because multiplication is the ceiling.
#
# ADDING is a one-way danger: mistaking a dark backdrop rim for hair GLUES it to the subject for
# good — worse than the 15 % being fixed. So this layer keeps all three valves of strayhair's
# background branch:
#     · MAD valve — a non-flat backdrop (fabric, bokeh, outdoors) means TOTAL silence;
#     · the ring around a strand must be quiet AND match the backdrop in Lab — a dark line next to
#       an object of another colour is not a flyaway hair;
#     · a strand must GROW FROM the subject — a component that does not touch the ring around the
#       matte core is dropped, however hair-like it looks.

#: Matte dưới mức này được coi là PHÔNG khi lấy thống kê nền — cùng vai trò `BG_PERSON_MAX`
#: (0.30) của strayhair, chỉ khác nguồn: ở đây chính matte chủ thể là prior người tốt nhất có.
STRAND_BG_ALPHA = 0.30

#: Lõi chủ thể mà sợi phải mọc ra từ đó: matte đã chắc chắn (nửa trên của thang).
STRAND_SEED_ALPHA = 0.50

#: IPD — sợi phải có chân trong vành này quanh lõi chủ thể. Biên 0.1→0.9 của matte đã tinh rộng
#: ~0.04 IPD (`w10_90_ipd` ở `bench/do_bien_matte.py`) và close-join của lõi dò nối mảnh tới 0.030 IPD;
#: 0.10 phủ cả hai có dư, trong khi một vật lơ lửng giữa phông (xa hơn cả sợi dài nhất đo được,
#: 0.725 IPD — `strayhair.BG_MIN_LEN`) không thể với tới.
STRAND_ATTACH_IPD = 0.10

#: Sàn diện tích (px lưới WORK_IPD) và sàn số mẫu thống kê nền — cùng hai con số của
#: `strayhair._background_probe`: dưới đó là nhiễu / không đủ mẫu để tin median+MAD.
STRAND_MIN_AREA = 10
STRAND_MIN_BG_PX = 400

#: Độ đậm của sợi KHÔNG ép 1.0 mà scale theo đo đạc: alpha = response / mốc-sợi-đặc, trong đó
#: mốc = bách phân vị `STRAND_FULL_P` của response trên pixel sợi đã nhận, nhưng không thấp hơn
#: `STRAND_FULL_FLOOR`. Sàn này là thứ giữ lời hứa "không ép": khi MỌI sợi trong ảnh đều nhạt
#: (response ~0.1) thì mốc kẹt ở sàn và alpha chỉ lên ~0.4 — sợi nhạt phải ra alpha nhạt.
#: 0.25 chọn theo số đo strayhair: sợi thật demo đạt p75 black-hat 0.07..0.47, nửa trên của
#: dải đó là sợi đậm che kín phông.
STRAND_FULL_P = 95
STRAND_FULL_FLOOR = 0.25


def _strand_boost(a: np.ndarray, guide: np.ndarray, ipd: float | None) -> np.ndarray | None:
    """
    Mặt nạ SỢI TÓC dò từ ảnh thật, 0..1, ở đúng khổ của `a`. `None` = không có gì để cộng.

    `None` là kết quả bình thường chứ không phải lỗi: ảnh không có mặt (`ipd is None` — hình
    học IPD không có nghĩa, thà không lãi còn hơn cộng nhầm), phông có vân (van MAD), matte
    phủ gần kín khung, hay bất kỳ exception nào — mọi đường đều trả None và `at()` giữ nguyên
    matte cũ. Tầng phụ trợ không được phép làm hỏng matte chính.

    BẤT BIẾN ĐỘ PHÂN GIẢI — hai lớp chuẩn hoá, cả hai đều mượn của nhánh nền strayhair:
      · KHỔ DÒ chuẩn hoá về `FRAME_DETECT_PX` (chỉ THU, không phóng) trước khi đo. Lưới
        WORK_IPD một mình là KHÔNG đủ — đo được trên BCPP_09072026: dò thẳng từ khổ người gọi
        cho IoU-1px vùng sợi giữa 1600px và khổ đầy chỉ 0.711, vì INTER_AREA từ 8192px giữ
        tương phản sợi mảnh tốt hơn từ 1600px và điểm cắt ngưỡng dịch theo — đúng hiện tượng
        `background_frame` đã đo (IoU 0.34 trước khi có FRAME_DETECT_PX).
      · rồi mọi kernel/ngưỡng chạy ở lưới WORK_IPD (cùng cách `_background_probe` dựng lưới) —
        kernel không bao giờ tính bằng pixel của người gọi.
    """
    try:
        if guide is None or ipd is None:
            return None
        ipd = float(ipd)
        if not np.isfinite(ipd) or ipd <= 0.0:
            return None
        from . import strayhair

        h, w = int(guide.shape[0]), int(guide.shape[1])
        # ── chuẩn hoá KHỔ DÒ — cùng hằng số và cùng "chỉ thu, không phóng" với strayhair ─────
        canon_k = min(1.0, float(strayhair.FRAME_DETECT_PX) / max(max(h, w), 1))
        if canon_k < 1.0:
            canon = cv2.resize(np.asarray(guide),
                               (max(8, int(round(w * canon_k))),
                                max(8, int(round(h * canon_k)))),
                               interpolation=cv2.INTER_AREA)
        else:
            canon, canon_k = np.asarray(guide), 1.0
        ipd_c = ipd * canon_k
        ch, cw = int(canon.shape[0]), int(canon.shape[1])
        # ── về lưới WORK_IPD — nguyên văn cách `_background_probe` dựng lưới của nó ──────────
        scale = strayhair.WORK_IPD / max(ipd_c, 1.0)
        wh = (max(8, int(round(cw * scale))), max(8, int(round(ch * scale))))
        interpolation = cv2.INTER_AREA if scale < 1.0 else cv2.INTER_CUBIC
        work = np.clip(strayhair._float_bgr(
            cv2.resize(canon, wh, interpolation=interpolation)), 0.0, 1.0)
        a_work = np.clip(cv2.resize(np.asarray(a, np.float32), wh,
                                    interpolation=cv2.INTER_AREA), 0.0, 1.0)

        bg_zone = a_work < STRAND_BG_ALPHA
        if int(bg_zone.sum()) < STRAND_MIN_BG_PX:
            return None
        probe = strayhair.strand_core(work, bg_zone)
        if probe is None:
            return None                      # van MAD: phông không phẳng → im lặng toàn phần
        candidate, response, threshold, density, lab, bg_ref = probe
        # `density` KHÔNG dùng để loại ở phía CỘNG, và đó là một quyết định đo chứ không phải
        # bỏ quên. Ở nhánh XOÁ nó phân biệt "sợi lẻ" với "mép khối tóc lơ thơ" vì vá vào mép là
        # xoá mất rìa tóc; ở phía cộng thì mép lơ thơ CHÍNH LÀ tóc — nâng alpha ở đó là việc
        # đúng, và phần nâng vẫn theo từng pixel response chứ không đổ khối. Đo trên cảnh chuẩn
        # của `test_hair_matte`: sợi vẽ đặc (tương phản 0.70) cho candidate rộng ~4 px, tức
        # density-median 0.57–0.59 — VƯỢT trần 0.40 ngay trên sợi thật 100%; giữ phép loại đó
        # ở đây là đưa toàn bộ lãi của tầng này về 0 đối với mọi sợi đậm.
        del density
        if not candidate.any():
            return None

        # ── sợi phải MỌC TỪ chủ thể ──────────────────────────────────────────────────────────
        attach_r = strayhair._odd(strayhair.WORK_IPD * STRAND_ATTACH_IPD)
        attach = cv2.dilate(
            (a_work > STRAND_SEED_ALPHA).astype(np.uint8),
            cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (attach_r, attach_r))) > 0
        if not attach.any():
            return None

        count, labels, stats, _ = cv2.connectedComponentsWithStats(candidate, 8)
        keep = np.zeros(candidate.shape, bool)
        for label in range(1, count):
            if int(stats[label, cv2.CC_STAT_AREA]) < STRAND_MIN_AREA:
                continue
            component = labels == label
            if not bool((component & attach).any()):
                continue                     # lơ lửng giữa nền — không nhận
            # Vành quanh sợi phải im ắng và CÙNG MÀU Lab với phông — đúng hai van của nhánh nền
            # strayhair, vì lý do còn nặng hơn ở đó: bên này bắt nhầm không phải vá lem một vệt
            # mà là dán hẳn vật thể lạ vào matte chủ thể. `a_work < 0.60` thế vai person-prior:
            # phần vành nằm trong chủ thể không được tính là "phông im ắng".
            surround = strayhair._ring(component) & (response < threshold)
            if not surround.any():
                continue
            quiet = float(((response[surround] < strayhair.BG_RING_QUIET_LEVEL)
                           & (a_work[surround] < 0.60)).mean())
            if quiet < strayhair.BG_RING_QUIET:
                continue
            ring_lab = np.array(
                [float(np.median(lab[..., i][surround])) for i in range(3)], np.float32)
            if abs(float(ring_lab[0] - bg_ref[0])) > strayhair.BG_RING_LUMA_TOL:
                continue
            if float(np.hypot(ring_lab[1] - bg_ref[1], ring_lab[2] - bg_ref[2])) \
                    > strayhair.BG_RING_CHROMA_TOL:
                continue
            keep |= component
        if not keep.any():
            return None

        # ── độ đậm ĐO ĐƯỢC, không ép 1.0 — xem STRAND_FULL_FLOOR ────────────────────────────
        full = max(float(np.percentile(response[keep], STRAND_FULL_P)), STRAND_FULL_FLOOR)
        strand = np.where(keep, np.clip(response / full, 0.0, 1.0), 0.0).astype(np.float32)
        # …và chỉ sống ở nơi matte đang THẤP: `max` với matte cao là no-op, nhưng cắt hẳn ở đây
        # để một pixel bắt nhầm ngay cạnh lòng chủ thể không bao giờ đè được giá trị model.
        strand[~bg_zone] = 0.0
        return np.clip(cv2.resize(strand, (w, h), interpolation=cv2.INTER_LINEAR), 0.0, 1.0)
    except Exception:
        return None


def at(coarse: np.ndarray | None, shape: tuple, *, guide: np.ndarray | None = None,
       ipd: float | None = None) -> np.ndarray | None:
    """
    Kéo alpha thô về khổ `shape` = (H, W) rồi tinh biên bằng `matting.refine`.

    Hai bước tách rời chứ không gộp, vì chúng có VÒNG ĐỜI khác nhau: `coarse` phụ thuộc ẢNH (9
    giây, cache trong `Session`), còn bước này phụ thuộc KHỔ (rẻ, chạy lại mỗi khi đổi khổ).

    `INTER_LINEAR` cho bước kéo giãn là đúng ở đây — khác với lúc thu nhỏ ở `detect`. Phóng to
    thì không có chi tiết nào để mất; việc dựng lại chi tiết là của `matting.refine`, và nó làm
    bằng cách đọc CHÍNH ẢNH THẬT chứ không phải bằng cách chọn phép nội suy khéo hơn.
    """
    if coarse is None:
        return None
    h, w = max(1, int(shape[0])), max(1, int(shape[1]))
    try:
        a = cv2.resize(np.asarray(coarse, dtype=np.float32), (w, h),
                       interpolation=cv2.INTER_LINEAR)
        if guide is None:
            return np.clip(a, 0.0, 1.0)
        from . import matting

        a = np.clip(matting.refine(a, guide, ipd), 0.0, 1.0)
        # ── TẦNG DÒ SỢI TỪ ẢNH — CỘNG bằng max, không nhân ──────────────────────────────────
        # Phóng + refine không thể trả lại một sợi mà lưới 1024² của model đã nuốt (trần đo được
        # 33,29% — xem khối chú thích trên `_strand_boost`). Tầng này dò sợi từ chính ảnh và chỉ
        # NÂNG alpha ở chỗ dò được; `ipd is None` hay ảnh không hợp lệ thì nó trả None và matte
        # giữ nguyên từng bit như trước ngày có nó.
        strand = _strand_boost(a, guide, ipd)
        if strand is not None and strand.shape == a.shape:
            np.maximum(a, strand, out=a)
        return a
    except Exception:
        return None


nha_model.khai("subject", reset, loaded)
