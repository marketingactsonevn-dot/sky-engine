"""
Phát hiện tóc con: trên DA, trên TRÁN, và tóc bay trên PHÔNG.

HAI CỬA CÔNG KHAI, hai tầng khác nhau — đừng gộp khi đọc:

  `detect()`            nhận MẢNH CẮT quanh mặt, trả head cho `analyzer` (khổ mảnh cắt là hợp
                        đồng `analyzer._map`). Trong đó có nhánh DA và nhánh TRÁN.
  `background_frame()`  nhận KHUNG, trả mask tóc bay trên phông. Nó ở ngoài `detect` vì tóc bay
                        nằm phía trên đầu và xa hơn mảnh cắt 0.55 IPD của pipeline, tức nó
                        KHÔNG BAO GIỜ có mặt trong tấm mà `detect` nhìn thấy.

Detector chạy ở một lưới có IPD cố định nên cùng một khuôn mặt ở preview và export dùng cùng
một bán kính, ngưỡng chiều dài và bề rộng. Riêng nhánh nền còn chuẩn hoá cả KHỔ DÒ
(`FRAME_DETECT_PX`) vì nó làm việc ở mức tương phản sát sàn — xem ghi chú tại hằng số đó.

Segmenter multiclass có sẵn chỉ đóng vai trò prior: nó giúp tăng độ tin cậy ở sợi nối với khối
tóc, nhưng không được quyền quyết định một mình vì lưới của model không thể nhìn thấy mọi sợi
tóc mảnh. Riêng lớp `person` và lớp `clothes` thì nhánh nền dùng như CỔNG, và khi segmenter
không chạy được thì nhánh nền im lặng thay vì đoán.

Đầu ra ở đây chỉ là NƠI có thể sửa. Việc thay pixel thuộc về `remove()` ở tầng sau.
"""
from __future__ import annotations

import hashlib
import heapq
from collections.abc import Callable, Sequence
from dataclasses import dataclass

import cv2
import numpy as np

from . import core, localmask, masks, segment
from .landmarks import Face
from .tuning import EngineTuning


def _subject_prior_cache_tag(subject_coarse: np.ndarray | None) -> str:
    """Khoá memo theo đúng prior hiệu dụng, không chỉ theo việc prior có hay không."""
    if subject_coarse is None:
        return "classic"
    try:
        prior = np.ascontiguousarray(np.asarray(subject_coarse, np.float32))
        digest = hashlib.blake2b(digest_size=16)
        digest.update(str(prior.shape).encode("ascii"))
        digest.update(prior.view(np.uint8))
        return f"subject:{prior.shape}:{digest.hexdigest()}"
    except Exception:
        # `_background_probe` sẽ rơi về detector cổ điển với prior lỗi. Tách
        # khoá này để một input hỏng không làm bẩn cache của input hợp lệ.
        kind = f"{type(subject_coarse).__module__}.{type(subject_coarse).__qualname__}"
        return f"subject-invalid:{kind}:{repr(subject_coarse)[:128]}"


# 160 giữ một sợi 0.012 IPD ở gần 2 px nhưng vẫn thấp hơn IPD của preview chân dung thực tế.
# Nhờ vậy preview lẫn export đều THU về cùng lưới thay vì preview phóng lên còn export thu xuống
# — hai bộ nội suy ngược chiều chính là nguồn lệch mask 20% đã đo ở bản 320.
WORK_IPD = 160.0
_CACHE_KEY = "retouch:multiclass-segment:v1"

#: Khổ CỐ ĐỊNH (cạnh dài, pixel) mà nhánh nền dò tóc bay trên khung — xem `background_frame`.
#: Cùng con số và cùng lập luận với `pipeline.FACE_DETECT_PX`: khổ người dùng NHÌN THẤY và bấm
#: duyệt. Đây không phải một núm hiệu năng; đổi nó là đổi mask mà bản xuất tạo ra.
FRAME_DETECT_PX = 1600

# ── SÀN ĐỘ PHÂN GIẢI của nhánh nền — vế còn thiếu của `FRAME_DETECT_PX` ──────────────────────
# `FRAME_DETECT_PX` chặn phía TRÊN: khung to hơn thì THU về khổ chuẩn. Nhưng phía DƯỚI thì chưa
# ai chặn, và đó là chỗ bất biến preview↔export còn rò: khung nhỏ hơn được dò TẠI CHỖ, rồi ROI
# của nó bị PHÓNG LÊN (INTER_CUBIC) mới vào được lưới làm việc WORK_IPD. Chính file này đã ghi
# lập luận cho vế trên — "phóng một tấm 900px lên 1600 không thêm thông tin nào, chỉ thêm
# ringing và thời gian" — hằng số dưới đây chỉ là vế dưới của đúng câu đó.
#
# ĐO TRÊN demo_train_7 (gốc 5464×8192), mask ánh xạ về hệ toạ độ GỐC, IoU đôi một:
#     nháp  600 px (ipd 124)  ↔ preview 1600   IoU 0.719   ← DƯỚI sàn, phải phóng ROI lên
#     nháp  900 px (ipd 186)  ↔ preview 1600   IoU 0.910
#     preview 1600 (ipd 329)  ↔ export FULL    IoU 0.982
# Bóc con số 0.719 ra: nháp xoá 70 024 px, khung nét xoá 86 255 px, giao 65 359 — tức nháp xoá
# 6.7% SAI CHỖ và bỏ sót 24.2% phần khung nét sẽ xoá. Nặng hơn con số đó là tính BẤT ĐỊNH: ở
# 600 px kết quả LẬT theo nhiễu landmark (cùng tấm ảnh, mặt dò tại chỗ cho 0 finding, mặt dò ở
# khổ chuẩn rồi thu về cho 1 finding), và trên demo_train_8 thì cả 600 lẫn 900 câm hoàn toàn
# trong khi 1600/export đều bắt được sợi. Một nhánh mà câu trả lời đổi theo sai số dưới một
# pixel của landmark thì nó không còn là phép đo.
#
# Cái giá phải trả nói thẳng: khung nháp KHÔNG còn xoá tóc bay trong lúc ngón tay đang kéo.
# Phần mất đi đo được là ≤ 376 px trên khung 400×600, tức 0.16% khung. Thà im lặng rồi hiện
# đúng lúc buông tay — cùng khế ước "lặng-mới-tính" mà trạm LaMa nền đang dùng — còn hơn nháy
# một phép xoá LỆCH phép xoá sẽ xuất ra.
#
# Sàn đặt đúng bằng `WORK_IPD` chứ không phải một số rời: dưới mức đó thì theo định nghĩa ROI
# phải phóng lên. Hai fixture đang khoá bộ kiểm nằm trên sàn (ipd 186.5 @900px và 194.6
# @1600px), nên đây là cổng cho khung NHÁP, không phải cổng cho preview.
FRAME_MIN_IPD = WORK_IPD


@dataclass(frozen=True)
class HairFinding:
    """Một thành phần dài và mảnh đã qua bộ lọc hình học."""

    area: int
    length: float
    width: float
    confidence: float
    region: str = "skin"


# ── Nhánh CHÍNH (sợi tối TRÊN DA): ba núm RỜI NHAU, đừng chỉnh chung ──────────────────────
# Ba việc khác nhau, ba hằng số khác nhau — gộp chúng lại là mỗi lần chỉnh một việc thì hai
# việc kia lặng lẽ đi theo (đúng bệnh mà nhánh nền đã phải gỡ ra ở `BG_PATCH_WIDTH` 20/08):
#   · DÒ  — ngưỡng/hình học của candidate (FH_*, BG_* và các ngưỡng trong `detect`);
#   · BỀ RỘNG VÁ — mask dày bao nhiêu quanh tim sợi (`SKIN_PATCH_WIDTH`);
#   · VÁ  — Telea lấy mẫu trong bán kính nào (`SKIN_TELEA_RADIUS`).
#
# `SKIN_PATCH_WIDTH` — SỐ ĐO ĐẶT RA NÓ (vòng quét 18/09).
# Ở WORK_IPD 160 hằng số này là một KERNEL NGUYÊN: `_odd(160 × w)` cho 5 px với 0.025/0.022 và
# 3 px với 0.020/0.018/0.016 — nên phép quét thật sự chỉ có HAI bậc, và 0.020 với 0.018 trùng
# bit nhau.
#
# HAI THƯỚC PHÂN BIỆT ĐƯỢC hai bậc ấy, và CHỈ hai thước này (cờ «còn thấy sợi» bằng `true` ở CẢ
# 15 hàng có mask, tức nó không phân biệt được gì):
#
#   ảnh                 w      đáp ứng sợi CÒN LẠI p95   vành dL sau khi vá
#   BCPP…L3_8         0.025          0.388                   +5.30
#   (= demo_train_7)  0.020          0.462                   +9.78
#   demo_train_29     0.025          0.191                   −1.19
#                     0.020          0.187                   −3.31
#
# Đọc thẳng: ca mạnh (BCPP) nói 0.025 hơn ở CẢ HAI thước — hẹp lại thì còn sót sợi nhiều hơn
# (0.388 → 0.462) và vành xa mức nền hơn (+5.3 → +9.8 L). Ca dt29 thì đáp ứng còn lại gần như
# không đổi (0.191 vs 0.187 — chênh dưới nhiễu) và vành vẫn nghiêng về 0.025 (−1.19 vs −3.31).
#
# PHẢI NÓI RA ĐỘ MỎNG CỦA BẰNG CHỨNG: bộ quét có 5 ảnh nhưng chỉ HAI ảnh nói được điều gì về
# hằng số này. demo_train_34 và demo_train_35 cho mask GIỐNG HỆT ở mọi bề rộng vì mask của chúng
# đến từ nhánh TRÁN (`FH_PATCH_WIDTH`), demo_train_49 im hoàn toàn (đối chứng đạt), còn
# demo_train_7 là BẢN SAO md5 của BCPP…L3_8 (1f6f3a17847d30fd8d52bbb0ab15ac00). Nên kết luận
# đúng mức là: KHÔNG có bằng chứng để đổi 0.025, chứ không phải đã chứng minh 0.025 là tối ưu.
# Giả thuyết cũ của sổ («0.025 → ~0.018 là hết vệt nhoè») thì bị chính bảng này bác bỏ.
SKIN_PATCH_WIDTH = 0.025
#: Bán kính lấy mẫu của Telea khi vá TRÊN DA (`remove`, `backdrop_fill=False`). Tách khỏi
#: `SKIN_PATCH_WIDTH` vì nó trả lời câu khác: «lấy màu da từ xa bao nhiêu», không phải «mask
#: dày bao nhiêu». Trên DA thì Telea vẫn đúng hơn mức nền closing và không được đổi — da có
#: gradient khối (má, sống mũi) mà closing sẽ làm phẳng.
SKIN_TELEA_RADIUS = 0.025



# ── Nhánh TRÁN: sợi lẻ trên trán mà parser gọi nhầm là "không phải da" ────────────────────
# Đo trên demo_train_28/35/38/49: sợi thật trên trán có p75 black-hat 0.19..0.47 nhưng
# editable≈0 ngay tại sợi (EasyPortrait xếp cụm tóc con vào background) nên nhánh chính không
# bao giờ dựng candidate ở đó. Nếp nhăn trán THẬT (demo_train_12/13/15, vùng không có tóc)
# chỉ đạt p95≈0.03..0.06 — sàn 0.18 đứng trên nó một khoảng an toàn, KHÔNG hạ sàn 0.16 cũ.
FH_ZONE_ABOVE_BROW = 0.10   # IPD — mép dưới của vùng trán, cách đỉnh lông mày
FH_MIN_LEN = 0.20           # IPD — ngắn hơn nhánh chính (0.45) nhưng kèm bằng chứng riêng
FH_MAX_WIDTH = 0.022        # IPD — tóc con thật đo 0.008..0.017; dày hơn là mảng, không vá
FH_PATCH_WIDTH = 0.018      # IPD — bề rộng vá: ≥2× sợi 0.017, mảnh hơn 0.025 của sợi trưởng thành
FH_MIN_SLENDER = 6.0        # chặt hơn 5.0 của nhánh chính
FH_MIN_STRENGTH = 0.18      # p75 black-hat; nhăn trán thật đo được ≤ ~0.06
# Vành quanh sợi phải là MÀU DA hai phía. Ngưỡng đặt theo số đo thật: sợi thật trên trán đạt
# 0.60..0.84 (vành bị pha loãng bởi da đổ bóng nhẹ dưới chân tóc); sợi nằm TRÊN khối tóc chỉ
# đạt ≤0.44 và đường ranh khối tóc lý thuyết ~0.5 vì nửa vành nằm trong khối — cả hai đều bị
# chặn kèm tầng hai FH_MAX_PRIOR.
FH_MIN_PURITY = 0.58
FH_SKIN_LEVEL = 0.35        # skinlike tối thiểu để một pixel vành được tính là "da"
# Pixel vành có black-hat trên mức này là một sợi KHÁC (kể cả sợi nhạt) — loại khỏi mẫu số
# purity. KHÔNG làm yếu lá chắn hairline: trong LÒNG khối tóc đặc black-hat ≈ 0 (khối lớn hơn
# kernel) nên khối vẫn nằm trong mẫu số và vẫn kéo purity của đường ranh xuống dưới ngưỡng.
FH_LINE_LEVEL = 0.05
FH_MAX_PRIOR = 0.75         # khối tóc theo multiclass (lõi ≥0.8) thì cấm; sợi lẻ ở dưới mức đó
# NỐI KHE NHỎ (bản công thức ≥ 8 — `noi_khe`, 26/09 tối, sổ «Stray hair — nhánh tóc trán vỡ ở 2×»). Support của
# candidate là da nở 2 px, cổng TỪNG ĐIỂM; sợi chạy sát mép khối tóc có đoạn chỉ cách da 2–3 px nên một nhiễu nội suy
# nhỏ (khổ xem ↔ khổ xuất) lật đúng 1 px support ⇒ sợi gãy đôi rồi cả hai mảnh rớt FH_MIN_LEN. Đo ffhq_10544: 1×
# một sợi 0,206 IPD, 2× hai mảnh 0,069 + 0,062 IPD, gãy ở ĐÚNG một điểm ảnh (đáp ứng 0,26 ≥ ngưỡng, thiếu support).
# Nối = điểm ảnh ĐỦ MẠNH trong vùng trán, kề ≥ 2 mảnh khác nhau trong cửa sổ `FH_NOI_KHE` (3 px ở WORK_IPD 160 — khe
# 1 px). Nhóm đã nối phải qua TRỌN bộ lọc (dài, rộng, thon, mạnh, purity, prior) như một sợi; trượt ⇒ các mảnh xét
# riêng như cũ, nên phép nối chỉ THÊM được một sợi gãy, không bao giờ bớt sợi đang nhận, và khối tóc (purity/prior)
# vẫn chặn như cũ. Mask ra vẫn nhân `allow` (da nở) ⇒ điểm khe không có da không bị vá.
FH_NOI_KHE = 0.0125         # IPD — bề rộng cửa sổ tìm hai mảnh quanh một điểm khe
# Bộ lọc KHÔNG đủ để giữ đường ranh chân tóc: đường tối chạy DỌC mép khối tóc (demo_train_40) vốn bị support cắt vụn
# thành đoạn < FH_MIN_LEN — chính sự vụn ấy đang che nó; nối lại thì nó qua cả purity (tóc phía trên có black-hat ≥
# FH_LINE_LEVEL nên rời mẫu số) lẫn prior. Thứ tách được là TỈ LỆ THÂN THIẾU support: sợi thật trên da chỉ mất support ở
# điểm lẻ (đo 26/09: 0,016–0,081 trên ffhq_10544 · BCPP ×2 · demo_train 24/29/34), đường ranh thì mất cả đoạn
# (demo_train_40: 0,171 ở 1× · 0,19 ở 2×). Trần 0,10 nằm giữa hai đám.
FH_NOI_THIEU = 0.10

# ── Nhánh NỀN: tóc bay trên phông studio quanh đầu/vai ───────────────────────────────────
# Đo trên demo_train_8/29/35/38: nền studio phẳng có median black-hat ≈0.001, MAD ≈0.001,
# còn sợi tóc bay đạt p75 0.07..0.47 — cách nhau hai bậc. Sàn 0.06 vẫn cao gấp ~50 MAD nền.
# Nền có texture (vải, bokeh ngoài trời) đẩy MAD lên: khi MAD vượt BG_MAX_MAD nhánh im lặng
# toàn phần, đó là van một chiều để FFHQ nền bận không bao giờ vào được nhánh này.
BG_CROP_PAD = 1.9           # IPD quanh bbox mặt — không quét cả ảnh
BG_PERSON_MAX = 0.30        # posterior person (face+body+hair) tối đa để tính là nền
BG_FLOOR = 0.06             # sàn tuyệt đối của ngưỡng black-hat trên nền
BG_MAD_K = 10.0             # ngưỡng thống kê: median + K × MAD
BG_MAX_MAD = 0.004          # nền không phẳng (MAD lớn hơn) → nhánh tắt hẳn
# ── CHIỀU DÀI TỐI THIỂU: thứ DUY NHẤT tách "sợi bay" khỏi "tơ tóc ở rìa kiểu đầu" ─────────
# Bài học từ ảnh soi demo_train_49 @1600px: rìa trên đỉnh đầu là một chùm tơ mảnh XOÈ RA, và
# từng sợi tơ đó — mảnh, tối, nằm trên phông, vành im ắng, mật độ thấp — trượt qua MỌI cổng
# quang học của nhánh này, vì về mặt tín hiệu chúng GIỐNG HỆT một sợi bay. Vá chúng là xoá mất
# cái xoè tự nhiên của kiểu đầu và thay bằng một vũng phẳng: chính lỗi "tóc bị mất tự nhiên".
#
# Khác biệt thật nằm ở CHIỀU DÀI. Đo trên ba ảnh (dài theo skeleton, IPD):
#     tơ rìa kiểu đầu   0.244 · 0.281
#     sợi bay thật      0.388 · 0.400 · 0.400 · 0.456 · 0.637 · 0.675 · 0.725
# Sàn 0.38 nằm đúng trong khe đó. Nhánh CHÍNH (trên da) đã dùng chính lập luận này với 0.45 IPD
# và ghi rõ "đoạn ngắn 0.12–0.40 IPD rất dễ lẫn" — chỗ này chỉ trả lại sự nhất quán, sau khi
# 0.20 IPD của bản đầu hoá ra là quá rộng tay.
BG_MIN_LEN = 0.38           # IPD — đo theo skeleton vì sợi bay cong hình C và hay đứt mảnh
# Sợi bay THẬT trên demo đo 0.007..0.017 IPD. Trần 0.020 loại hai thứ nguy hiểm cùng lúc:
# lọn tóc dày (0.025+ — xoá nó là đổi kiểu tóc, không phải cleanup, và Telea vá mảng to sẽ
# nhoè) và dải tối trong búi tóc ngoài nét mà multiclass bỏ sót (đo được FP 0.02..0.05 trên
# ảnh studio corpus).
BG_MAX_WIDTH = 0.020        # IPD
# Bề rộng VÁ của nhánh nền — tách khỏi default 0.025 của `_soft_line` (§3.5, 20/08/2026).
# SỐ ĐO ĐẶT RA NÓ (vòng quét {0.025, 0.022, 0.020, 0.018} đêm 20/08, bộ ảnh KHO-DO
# dt7/dt34/dt49/hai_mat/paneA/paneB @1600 — chỉ dt7 có finding nền, các ảnh khác mask 0 ở
# MỌI width nên bất biến):
#     0.025/0.022 → kernel 5px @WORK_IPD 160 → mask 1990 px, p90 bề dày 30,4‰ IPD
#     0.020/0.018 → kernel 3px               → mask 1233 px, p90 bề dày 18,2‰ IPD
# Đích là dải Evoto p90 11,5–21,1‰ (KHO-DO §1: sợi nền đọc 12,5‰; mask 0.025 cũ dày GẤP ĐÔI
# sợi). Thước vành demo_train_49-kiểu (px vành mask+3px lệch >10L sau remove-100): 0 px ở
# cả bốn width, max ΔL 0,2/255 — không tăng. Đơn điệu 25/50/75/100: giữ ở mọi width.
# → CHỌN 0.020: giá trị LỚN NHẤT đưa p90 vào dải Evoto (18,2‰) mà vành không tăng; 0.018
# cho pixel TRÙNG BIT 0.020 tại WORK_IPD 160 (cùng kernel 3px) nên không mua thêm gì.
# Nhánh MẶT đã có tiền lệ cùng lập luận: FH_PATCH_WIDTH = 0.018 ở trên.
BG_PATCH_WIDTH = 0.020      # IPD
BG_MIN_SLENDER = 6.0
BG_STRENGTH_MARGIN = 0.015  # p75 phải vượt ngưỡng một biên — chống nhấp nháy theo khổ
BG_JOIN = 0.030             # IPD — close nối các mảnh của cùng một sợi trước khi đo chiều dài
BG_RING_QUIET = 0.62        # vành quanh sợi phải im ắng (nền phẳng) ở tỉ lệ này
BG_RING_QUIET_LEVEL = 0.03  # "im ắng" nghĩa là black-hat dưới mức này
# Vành phải CÙNG MÀU với phông, không chỉ cùng độ sáng. Đo được hai FP prop trên demo:
# kẽ cánh hoa cài tóc (demo_train_25) và ranh vỏ–ruột lát chanh (demo_train_3) — cả hai có
# vành sáng ngang phông nhưng lệch sắc rõ (xanh lá / vàng trên phông hồng hoặc nâu tóc).
# Tóc bay thật có vành là CHÍNH phông nên ΔL lẫn Δab đều ≈ 0.
BG_RING_LUMA_TOL = 12.0     # Lab L, thang 0..100 — tương đương 0.12 thang xám cũ
BG_RING_CHROMA_TOL = 10.0   # sqrt(Δa² + Δb²) trong Lab
BG_RING_BACKDROP_SHARE = 0.90  # tỉ lệ vành phải là phông — chống sợi nằm dọc mép tóc, xem dưới
# Trần hình học theo toạ độ mặt-chuẩn, đo từ demo thật — không phải đoán:
#
# 1) Bèo/ren cổ áo trắng (cùng độ sáng với phông nên trượt lưới luma) đo được ở V ≥ 2.0 trên
#    demo_train_28/41/49. Nhưng trần V CHỈ chặn được vải ở khung bán thân — nó không phải lá
#    chắn vải, lá chắn là `BG_MAX_CLOTHES` ngay dưới đây.
#
# 2) Tóc bay thật kết thúc quanh vai: sợi ngang cằm và dưới tai đo demo_train_8/29/35 nằm ở
#    V tới ~1.3 (p75 0.09..0.53, hình học đạt). Trần 1.5/1.7 ôm trọn dải đó mà vẫn đứng dưới
#    dải bèo ren ở (1). Gate census `test_real_studio_loose_hair...` hiệu chỉnh theo scope
#    này: 100..2500 px @>0.35 — một lọn thật cạnh má chiếm ~805 px là true positive, trần
#    600 cũ của detector chỉ-trên-da chặn oan nó. Phần NGOÀI mảnh cắt 0.55 IPD của pipeline
#    do `background_frame` phủ (chạy trên khung đầy đủ — xem pipeline).
BG_MAX_MEAN_V = 1.5
BG_MAX_V = 1.7
BG_MAX_ABS_U = 2.8
# ── VẢI: cổng thay cho trần V ở tầng (1) ───────────────────────────────────────────────────
# Trần V một mình KHÔNG chặn được cổ áo, và đó là bài học từ ffhq_09665: người tì tay lên vai
# nên nếp gấp áo sơ mi trắng leo lên tới V = 0.11 (ngang mắt) — bốn "sợi" dài 0.23..1.34 IPD,
# rộng 0.013..0.019, vành trắng khớp cả L lẫn ab với phông trắng, ring-quiet đạt. Mọi tầng lọc
# quang học đều bị lừa vì nếp vải TRÔNG y như sợi tóc trên phông; thứ phân biệt được chúng
# không nằm trong ảnh xám mà nằm ở NGỮ NGHĨA, và multiclass có sẵn lớp đó.
#
# 0.25 chứ không phải 0.5: đây là cổng LOẠI TRỪ, nên nó phải bắt cả vùng model chỉ hơi nghi là
# vải. Cái giá là một sợi tóc nằm ĐÈ lên áo sẽ bị bỏ qua — chấp nhận, cùng lập luận với guard
# mắt 0.38 IPD: vá nhầm nếp áo thành một vệt mờ trên vai gây hại rõ hơn là bỏ sót một sợi.
BG_MAX_CLOTHES = 0.25
# ── KHOẢNG CÁCH TỚI KHỐI TỐI: mask phải chừa mép tóc một khe ──────────────────────────────
# `remove()` vá bằng Telea, tức LẤY MÀU LÂN CẬN. Nên một mẩu mask nằm sát mép khối tóc sẽ được
# tô bằng chính màu tóc và để lại vệt nâu nhoè trên phông — soi được đúng như vậy ở
# demo_train_49 @1600px, chỗ gốc sợi bay chạm vào đỉnh khối tóc.
#
# `person` KHÔNG chặn được: chỗ ấy chỉ có 1 px mask nằm trên hair-posterior > 0.5, vì lưới 512
# của segmenter quá thô cho khe vài pixel giữa sợi và mép tóc. Nên đo TRỰC TIẾP trên ảnh —
# closing của kênh L (0.055 IPD) xoá đường mảnh nhưng GIỮ NGUYÊN mép khối lớn, nên nó cho đúng
# "mức nền cục bộ": vẫn là phông ở chỗ có sợi, vẫn tối ở trong khối tóc.
#
# Mask của nhánh này được vá bằng `remove(..., backdrop_fill=True)`: màu lấy từ MỨC NỀN đo được
# chứ không suy từ lân cận, và closing giữ mép khối tóc nên không có gì để hút sang. Vì vậy khe
# chừa quanh khối tóc chỉ cần đủ để KHÔNG SƠN VÀO chính khối — chừa rộng hơn không mua thêm an
# toàn, nó chỉ cắt cụt sợi ở gốc, mà một sợi bị xoá nửa thân còn tệ hơn một sợi còn nguyên: thân
# bị cắt đọc ra như lỗi hậu kỳ chứ không như tóc.
BG_CLEARANCE = 0.030        # IPD — khe tới khối tối, đo trên chính ảnh
BG_DARK_TOL = 1.0           # × BG_RING_LUMA_TOL — mức L rời xa phông thì tính là khối, không phông
BG_HYST = 0.30              # nới mask theo sợi xuống 0.30 × ngưỡng, để đuôi sợi mờ dần cũng hết

# ── MẬT ĐỘ ĐƯỜNG: thứ phân biệt SỢI LẺ với MÉP KHỐI TÓC ───────────────────────────────────
# Vành-im-ắng và người/nền đều KHÔNG chặn được mép tóc lơ thơ (vùng bán trong suốt ở rìa khối,
# nơi vài chục sợi mảnh chồng nhau trên phông): nó phẳng, cùng màu phông, và posterior của
# segmenter ở đó lưng chừng. Vá vào đó là XOÁ MẤT rìa tóc — đúng cái "tóc bị mất tự nhiên".
#
# Thứ khác nhau rõ giữa hai loại là MẬT ĐỘ: một sợi lẻ là MỘT đường mảnh trong cả một vùng
# rộng, còn mép khối là hàng chục đường chen nhau. Đo trên demo_train_49 @1600px, tỉ lệ pixel
# vượt ngưỡng trong ô bán kính 0.040 IPD:
#
#     sợi lẻ (xa khối tóc)     p50 0.10   p90 0.27
#     mép khối tóc lơ thơ      p50 0.59   p90 0.75
#     lõi khối tóc đặc         p50 0.05   ← black-hat ≈ 0 vì khối lớn hơn kernel; `person` lo phần này
#
# Hai phân bố cách nhau hẳn một khoảng, và ngưỡng nằm gọn trong khe đó. Bán kính 0.040 IPD cho
# khe rộng nhất (0.27 vs 0.59); 0.06 và 0.09 IPD đo được khe hẹp hơn.
#
# TRẦN 0.40 chứ không phải 0.50: bản trước để 0.50 thì vẫn còn 232 px bị làm sáng hơn 10 L ở rìa
# tóc demo_train_49. Soi đúng nhóm pixel đó thì chúng có mật độ 0.47 — nằm ngay dưới trần cũ —
# trong khi closing gọi chúng là "nền" (thin nên bị xoá) và hair-posterior chỉ 0.19. Cả hai cổng
# kia đều mù ở đây, chỉ mật độ nhìn thấy. 0.40 vẫn cách p90 của sợi lẻ (0.27) một khoảng.
BG_EDGE_RADIUS = 0.040          # IPD
BG_EDGE_DENSITY_ZERO = 0.40     # ≥ mức này: mép khối tóc, không đụng
# CẮT DỨT KHOÁT chứ không dốc mềm, và đây là bài học đắt nhất của khối này: dốc mềm để lại trọng
# số lưng chừng (~0.2) đúng trong vùng rìa, và một phép vá 20% ở rìa tóc không "nhẹ nhàng" — nó
# làm sáng rìa lên 10..33 L, tức xoá mất chính cái rìa. Vá thì vá HẲN, không thì đừng chạm.
# Lề 0.020 IPD để cả phần feather của mask (blur 0.010 IPD) và phần `remove` tự nới hard
# (0.008 IPD) cũng không liếm vào rìa.
BG_EDGE_MARGIN = 0.020          # IPD
# Hành lang cho phép hysteresis chảy quanh sợi đã nhận. 0.05 IPD ≈ ba lần bề rộng mask, đủ để
# bám theo một sợi cong mà không bắc sang sợi bên cạnh.
BG_GROW_CORRIDOR = 0.050        # IPD

# BiRefNet cached prior chỉ được hạ cổng quang học trong hành lang nó nhìn thấy. Detector hình
# học, vành nền, vải, mật độ và khoảng cách tới khối tóc phía dưới vẫn quyết định cuối.
BG_SUBJECT_PRIOR_MIN = 0.18
# Prior chỉ có giá trị ở dải biên mềm. Lõi subject gần 1.0 là khối tóc/người,
# không phải bằng chứng của một sợi bay; cho nó vào corridor sẽ nối cả khối texture
# thành component khổng lồ và làm mất luôn sợi mà nhánh classic đã bắt.
BG_SUBJECT_PRIOR_MAX = 0.95
BG_SUBJECT_RESPONSE_SCALE = 0.72

# ── VAN SỢI SÁNG (top-hat, 24/08/2026) ──────────────────────────────────────────────────────
#
# NHÁNH SỢI SÁNG. `strand_core` là black-hat = detector đường TỐI, nên tóc
# vàng/bạc bay trên phông tối là ĐIỂM MÙ đo được: pane A của bộ Evoto có 95,5% dấu chân nằm
# ngoài tầm nhìn black-hat, trong khi top-hat tại đúng dấu chân đó mạnh gấp đôi (KHO-DO §2.1).
# Rủi ro đã ghi: mọi highlight, sợi chỉ, DÂY CHUYỀN đều là đường sáng — nên nhánh sáng chạy
# TRỌN bộ cổng vành của cực tính mới trong `_bright_pass` (van MAD riêng, vành-im-ắng đo trên
# top-hat, vành cùng-màu-phông + backdrop_share, mật độ đo trên ứng viên SÁNG, khe khối đo
# bằng OPENING thay cho closing — xem chú thích tại hàm), không mượn một phép đo nào của cực
# tính tối. Ảnh đối chứng bắt buộc sạch: demo_train_34 (hộp phấn BBIA trong tay người mẫu).
BG_BRIGHT_ENABLE = True

# TỈA VÀNH FRIZZ (vá cả mảng vùng mật-độ-cao ôm silhouette bằng mức nền) đã thử và BÁC 25/08:
# bốn cấu hình khoá, hoặc còn VỆT TRẮNG dọc silhouette chỗ búi tơ bán-trong-suốt, hoặc tự khoá về
# 0. Ranh «sợi tỉa được / mép giữ lại» của một quầng đặc là biên liên tục — muốn sạch cần tách
# alpha (matting), tức một trạm khác, không phải một ngưỡng khác. Mask SỢI dưới đây không bao giờ
# tự liếm vào vành (xem `BG_EDGE_DENSITY_ZERO`/`BG_EDGE_MARGIN`).


# ── CỔNG «CÓ PHẢI MỘT SỢI KHÔNG» CHO NÉT NGƯỜI DÙNG TÔ THÊM (HAIR-01 + RT-02, 18/09) ──────
# BẰNG CHỨNG ĐẶT RA NÓ. Bản đầu của cọ sửa mask để nét tô thêm đi thẳng vào `strayhair.remove`:
# người dùng nói ở ĐÂU thì vá ở ĐÓ, không tầng chặn nào. Mở ảnh ra nhìn thì hỏng ngay ở ca dùng
# THẬT (demo_train_49 @1600, IPD 218):
# cỡ cọ MẶC ĐỊNH của app là 5 % cạnh dài — 80 px, tức 0,37 IPD — nên một nét quét dọc chân tóc
# để bắt sợi bay LUÔN LUÔN liếm vào khối tóc; và `remove` vá một MẢNG đặc bằng Telea cho ra một
# vũng màu da nhoè ngay giữa mái tóc (46 015 px đổi, đỉnh 234/255). Đó không phải «người dùng
# tự chịu»: đó là cây cọ mời người ta phá ảnh bằng một nét bình thường.
#
# CHỌN CÁCH CHẶN NÀO. Bản đồ HAIR-01 đề nghị nhân (1 − prior khối tóc). Ở đây dùng thước không
# cần model: chính ĐÁP ỨNG ĐƯỜNG mà cả ba nhánh dò đang dùng. Nhưng phải nói ngay điều mà phép
# ĐO 18/09 bác bỏ: giả thuyết đầu tiên là «giữa khối đặc black-hat ≈ 0» — SAI, vì mái tóc LÀM
# BẰNG đường (sợi, lằn chải, vệt bóng). Chỉ đáp ứng đường thôi thì nét quét ngang khối tóc vẫn
# còn 12 402 px lọt (so 29 502 px của bản không cổng). Nên cổng có HAI vế, và vế thứ hai mới là
# vế quyết định: MẬT ĐỘ đường (`ADD_DENSITY_ZERO`) — «đường ấy có đứng một mình không».
#
# HAI CỰC TÍNH, và đây là chỗ nó TRẢ LẠI một điểm mù đã đo: nhánh dò chính chỉ
# nhìn đường TỐI (black-hat), nên tóc vàng/bạc bay trên phông tối là điểm mù đo được 95,5 %
# (KHO-DO §2.1, pane A). Cổng này lấy max của HAI cực tính, nên đúng ca ấy người dùng tô tay
# được — câu trả lời cho «pane A: giới hạn có tài liệu + mask tay» của bản đồ RT-02.
#
# KHÔNG đụng một chữ nào của đường TỰ ĐỘNG: cổng chỉ nhân vào phần NGƯỜI DÙNG TÔ THÊM.
#: Kernel đo đường — CÙNG con số với nhánh dò chính (`detect`), cùng lưới WORK_IPD.
ADD_LINE_KERNEL = 0.055
#: SÀN TUYỆT ĐỐI — dưới mức này thì dù thống kê nói gì cũng coi là «không có sợi». Một PHẦN TƯ
#: `BG_FLOOR`, không phải bằng: `BG_FLOOR` là sàn của nhánh DÒ TỰ ĐỘNG trên phông studio phẳng,
#: còn cổng này chỉ phải trả lời «có cái gì mảnh ở đây không» cho một vùng NGƯỜI DÙNG ĐÃ CHỈ.
#: SỐ ĐẶT RA NÓ (đo 18/09) là phân bố đáp ứng trên chính
#: những pixel DETECTOR đã nhận là tóc con: p10/p50/p90 = 0,021/0,067/0,095 (demo_train_8) và
#: 0,035/0,164/0,360 (BCPP). Lấy thẳng `BG_FLOOR` = 0,060 làm sàn là cắt mất gần nửa số pixel
#: ấy ngay từ vạch xuất phát. Đối chứng âm cùng bảng: da/phông trơn đọc p50 0,004–0,010, tức
#: dưới sàn 0,015 này nhiều lần — sàn vẫn phân biệt được. Sàn quá cao là một cây cọ CÂM; sàn
#: quá thấp là một cây cọ PHÁ ảnh.
ADD_LINE_FLOOR = 0.25 * BG_FLOOR
#: NGƯỠNG TỰ HIỆU CHỈNH: `median + K × MAD` của chính cửa sổ đang tô — cùng khuôn
#: `BG_MAD_K` mà nhánh nền dùng, và đây là vế quan trọng hơn cả sàn. Câu hỏi thật không phải
#: «đáp ứng có lớn không» (tóc vàng trên phông tối cho đáp ứng bé, mái tóc đen cho đáp ứng lớn)
#: mà «cái này có NỔI LÊN so với chung quanh nó không». Trong lòng búi tóc thì không gì nổi lên
#: cả — median và MAD đều cao — nên ngưỡng tự nhảy lên và cổng đóng; trên phông có một sợi lẻ
#: thì median ≈ MAD ≈ 0 nên ngưỡng rơi về sàn và sợi qua.
ADD_MAD_K = 4.0
#: Dải dốc trên ngưỡng: mở hẳn ở `ngưỡng × ADD_LINE_FULL_X`. Dốc mềm để đuôi sợi nhạt dần không
#: bị cắt cụt thành bậc — cùng lý do `BG_HYST` tồn tại ở nhánh nền.
ADD_LINE_FULL_X = 2.0
#: Nới cổng ra quanh sợi đúng bằng bề rộng vá, để mask vá (rộng `SKIN_PATCH_WIDTH` quanh tim
#: sợi) không bị chính cổng cắt mất hai bên mép — cổng nói «vùng này CÓ sợi», không phải «đúng
#: từng pixel sợi».
ADD_LINE_GROW = SKIN_PATCH_WIDTH
#: VẾ THỨ HAI của cổng — MẬT ĐỘ. Đo 18/09: một mình đáp ứng đường KHÔNG chặn nổi khối tóc, vì
#: mái tóc LÀM BẰNG đường: nét cọ quét ngang khối tóc demo_train_8 vẫn còn 12 402 px lọt (so
#: 29 502 px của bản không cổng — mới giảm 2,4 lần, chưa đủ). Phép phân biệt đúng không phải
#: «có đường không» mà «đường ấy có ĐỨNG MỘT MÌNH không»: một sợi bay trên phông có vài phần
#: trăm lân cận là đường, còn trong lòng búi tóc thì gần như pixel nào cũng là đường. Đây đúng
#: là khái niệm `BG_EDGE_DENSITY_ZERO` mà nhánh nền đã dựng cho mép khối tóc — mượn BÁN KÍNH của
#: nó, nhưng NGƯỠNG thì phải quét riêng, vì hai việc hỏi hai câu khác nhau.
ADD_DENSITY_RADIUS = BG_EDGE_RADIUS
#: SỐ ĐẶT RA NÓ — vòng quét 18/09 trên hai ca ĐỐI NGHỊCH, đo ở đúng cửa sổ sản xuất (hộp của
#: nét cọ). «GIỮ» = tô một nét cỡ 0,20 IPD trùm một sợi mà DETECTOR đã nhận (BCPP) thì cổng còn
#: giữ bao nhiêu % sợi; «CHẶN» = nét cỡ mặc định 0,30 IPD quét ngang khối tóc (demo_train_49)
#: thì engine còn đổi bao nhiêu px / đỉnh bao nhiêu trên 255:
#:
#:      dens0  K=4      GIỮ sợi     CHẶN khối (px · đỉnh)
#:      (không cổng)        100 %      46 008 · 232,3      ← phá ảnh
#:      1.01 (tắt vế này)    73 %      21 829 · 212,4      ← vẫn phá
#:      0.95                 70 %      16 676 · 209,4
#:      0.80                 65 %      12 107 · 178,3
#:      0.60                 57 %       8 763 · 113,8      ← CHỌN
#:      0.40                 11 %       5 831 · 113,8      ← cọ gần như CÂM
#:
#: 0.40 (con số của nhánh nền) làm cọ mất 89 % sợi mà KHÔNG mua thêm được gì về đỉnh — đó là
#: chỗ đường cong gãy. 0.60 giữ hơn nửa sợi, đỉnh đã bằng 0.40, và diện tích hỏng còn 1/5 bản
#: không cổng. Đây là một phép ĐÁNH ĐỔI, không phải một phép chữa: xem phần «giới hạn» trong
#: báo cáo — tô một nét béo ngang mái tóc VẪN đổi ảnh, chỉ là không còn thành vũng.
ADD_DENSITY_ZERO = 0.60
#: VÙNG CẤM của vế TÔ THÊM — (mắt+mày, môi, mũi) tính theo IPD, đưa vào `_feature_exclusion`.
#: VÌ SAO CÓ NÓ: lông mày, lông mi, eyeliner, gọng kính ĐỀU là vật mảnh, nên vế «có đường không»
#: của cổng không bao giờ phân biệt được chúng với tóc con — thứ phân biệt được là giải phẫu.
#: Audit HAIR-01 đòi thẳng: «preserve eyebrows/lashes».
#:
#: VÌ SAO KHÔNG MƯỢN NGUYÊN bộ số của nhánh tự động (0.38 / 0.12 / 0.10): nới 0.38 IPD quanh
#: hình bao mắt+mày với lên tới GIỮA TRÁN, mà trán chính là chỗ cọ này sinh ra để làm việc
#: (nhánh `_forehead_branch` cũng đứng đó). Quét 18/09, BCPP_03062026_L3_8 @1600 (IPD 329,5),
#: HAI ca đối nghịch — TRÁN = nét 0.18 IPD ở canonical (0, −0.70), đúng nét của
#: `test_to_len_da_tron_thi_cong_phan_biet_duoc`; MÀY = bốn nét 0.10 IPD quét dọc chân mày ở
#: canonical y = −0.30/−0.34/−0.38/−0.42, đo trong HÌNH BAO mắt+mày (nới 0, 106 502 px):
#:
#:      nới mắt+mày   TRÁN: cổng>0.08 · px đổi   MÀY: cổng>0.08 · px đổi trong bao · đỉnh/255
#:      0.38 (tự động)      32 ·  28               0 ·     0 · 0,0     ← cọ mất 62 % việc ở trán
#:      0.10               129 ·  74             106 ·     0 · 0,0
#:      0.05               129 ·  74             106 ·     0 · 0,0     ← CHỌN
#:      0.025              129 ·  74             183 ·     0 · 0,0
#:      0 (chỉ hình bao)   129 ·  74             358 ·     4 · 2,6
#:      KHÔNG guard        129 ·  74           3 861 · 3 071 · 74,8    ← ăn mất chân mày
#:
#: Đọc bảng: từ 0.025 trở lên ca MÀY đã sạch tuyệt đối, nên vế ấy không chọn được số; chọn theo
#: vế TRÁN và theo BIÊN. 0.38 là mức duy nhất làm hỏng ca trán (74 → 28 px, mất 62 %). 0.05 và
#: 0.10 trùng nhau ở cả hai ca nên lấy số NHỎ hơn (ít rủi ro với nét nằm gần mày trên ảnh khác).
#: Không lấy 0.025 dù nó cũng cho 0 px hỏng: ở mức ấy mask vá chạm sát mép hình bao và Telea còn
#: lấy mẫu với bán kính `SKIN_TELEA_RADIUS` = 0.025 IPD xuyên qua mép — biên bằng 0. 0.05 = đúng
#: hai lần bề rộng vá, tức mask vá luôn cách chân mày trọn một bề rộng của chính nó.
#: Môi/mũi giữ nguyên số của nhánh tự động: không ca đo nào đòi đổi, và đổi là đổi thứ chưa đo.
ADD_FEATURE_GROW = (0.05, 0.12, 0.10)


def _float_bgr(image: np.ndarray) -> np.ndarray:
    value = np.asarray(image)
    if value.dtype == np.uint8:
        value = value.astype(np.float32) / 255.0
    elif value.dtype != np.float32:
        value = value.astype(np.float32)
    return np.ascontiguousarray(np.clip(
        np.nan_to_num(value, nan=0.0, posinf=1.0, neginf=0.0), 0.0, 1.0))


def _odd(value: float, minimum: int = 3) -> int:
    return max(minimum, int(round(value))) | 1


def _smooth_gate(editable: np.ndarray) -> np.ndarray:
    """Đưa rìa mềm 0.05..0.20 thành một cổng bảo vệ 0..1."""
    x = np.clip((editable.astype(np.float32) - 0.05) / 0.15, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def _feature_exclusion(face: Face, crop: tuple[slice, slice],
                       roi_shape: tuple[int, int],
                       work_shape: tuple[int, int],
                       grow: "tuple[float, float, float] | None" = None,
                       *, to_work=None) -> np.ndarray:
    """
    Guard cho mắt/mày/kính, môi và mũi ở đúng lưới detector.

    `grow` = (mắt+mày, môi, mũi) tính theo IPD; None = bộ số của nhánh DÒ TỰ ĐỘNG. Một HÀM, hai
    bộ hiệu chỉnh — không phải hai hàm: hình bao (hull của landmark) là MỘT sự thật, chỉ khoảng
    nới ra là khác, vì hai người gọi trả lời hai câu khác nhau. Nhánh tự động hỏi «máy có được
    tự ý vá quanh mắt không» (không, kể cả phải bỏ sót — false-positive eyeliner/gọng kính đã
    khoá bằng ảnh thật), còn cọ tay hỏi «người đã CHỈ vào đây thì có được vá không» — ở đó chỉ
    phải giữ đúng chân mày/lông mi, xem `ADD_FEATURE_GROW`.

    `to_work(points (N, 2) float32) -> (N, 2)` (tuỳ chọn) thay phép chiếu mặc định
    `(p − gốc hộp) × work/roi`. Chỉ cổng `strand_gate` dùng nó: lưới của cổng có gốc ở một
    phân số pixel và bước KHÔNG bằng work/roi (xem `_gate_canvas`), nên phép chiếu phải do
    chính cổng đưa vào. Không truyền ⇒ đúng công thức cũ, từng phép tính — nhánh dò tự động
    không đổi một bit.
    """
    out = np.zeros(work_shape, np.uint8)
    ys, xs = crop
    x0, y0 = float(xs.start or 0), float(ys.start or 0)
    sx = work_shape[1] / max(roi_shape[1], 1)
    sy = work_shape[0] / max(roi_shape[0], 1)

    def add(keys: tuple[str, ...], grow_ipd: float):
        values = [face.regions[k] for k in keys if k in face.regions]
        if not values:
            return
        points = np.vstack(values).astype(np.float32)
        if to_work is not None:
            points = np.asarray(to_work(points), np.float32)
        else:
            points[:, 0] = (points[:, 0] - x0) * sx
            points[:, 1] = (points[:, 1] - y0) * sy
        hull = cv2.convexHull(np.rint(points).astype(np.int32))
        local = np.zeros_like(out)
        cv2.fillConvexPoly(local, hull, 1)
        radius = max(1, int(round(WORK_IPD * grow_ipd)))
        grow = 2 * radius + 1
        expanded = cv2.dilate(
            local, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (grow, grow)))
        np.maximum(out, expanded, out=out)

    # 0.38 IPD phủ luôn vành dưới của kính bản lớn. Auto cleanup không bao giờ nên inpaint
    # một đường dài quanh mắt, kể cả phải bỏ sót sợi tóc băng qua vùng đó: false-positive ở
    # eyeliner/gọng kính gây hại trực tiếp hơn false-negative và đã được khoá bằng ảnh thật.
    g_mat, g_moi, g_mui = (0.38, 0.12, 0.10) if grow is None else grow
    add(("eye_l", "brow_l"), g_mat)
    add(("eye_r", "brow_r"), g_mat)
    add(("lips",), g_moi)
    add(("nose",), g_mui)
    return out.astype(bool)


def _field_of(mc):
    """`SkinField` của segmenter cho ảnh của cache này — memo theo `mc`, hỏng thì None."""
    try:
        memo = getattr(mc, "_memo", None)
        return (memo(_CACHE_KEY, lambda: segment.segment(mc.bgr))
                if callable(memo) else segment.segment(mc.bgr))
    except Exception:
        # Model phụ trợ không được phép làm mất đường detector cổ điển.
        return None


def _field_for(mc, bgr: np.ndarray, tag: str):
    """
    `SkinField` của ĐÚNG tấm ảnh `bgr`, memo trong `mc` dưới khoá `tag`.

    `mc` ở đây chỉ là kho memo, còn ảnh được phép KHÁC `mc.bgr`: nhánh nền chạy trên khung đã
    chuẩn hoá khổ trong khi cache sống trên mảnh cắt quanh mặt (xem `background_frame`). Khoá
    phải do người gọi đặt chứ KHÔNG suy từ khổ ảnh: mảnh cắt và khung chuẩn hoá có thể tình cờ
    cùng khổ, và lúc đó một khoá suy-từ-khổ sẽ lặng lẽ trả field của tấm kia.

    Phép so `is` là ngoại lệ duy nhất được phép: cùng ĐỐI TƯỢNG thì chắc chắn cùng nội dung, nên
    dùng lại field của cache thay vì trả 138 ms cho một lần suy luận y hệt.
    """
    if bgr is None or not hasattr(bgr, "shape"):
        return None
    if bgr is getattr(mc, "bgr", None):
        return _field_of(mc)
    try:
        memo = getattr(mc, "_memo", None)
        key = f"{_CACHE_KEY}:{tag}"
        return (memo(key, lambda: segment.segment(bgr))
                if callable(memo) else segment.segment(bgr))
    except Exception:
        return None


def _grid_roi(grid: np.ndarray, shape: tuple[int, int], crop: tuple[slice, slice],
              work_shape: tuple[int, int]) -> np.ndarray | None:
    """
    Cắt một mặt phẳng hậu nghiệm của segmenter theo `crop` rồi resize về lưới làm việc.

    Mặt phẳng của `SkinField` trải trên TOÀN KHUNG theo toạ độ chuẩn hoá, ở lưới riêng của model.
    Cắt ngay trên lưới đó rồi mới resize giữ đúng ý nghĩa ấy và tránh cấp phát một map ở khổ ảnh
    đầy đủ (179 MB ở 44.8 MP) chỉ để lấy một mảnh.
    """
    grid = np.asarray(grid, np.float32)
    gh, gw = grid.shape[:2]
    h, w = shape
    ys, xs = crop
    x0 = int(np.floor((xs.start or 0) * gw / max(w, 1)))
    x1 = int(np.ceil((xs.stop or w) * gw / max(w, 1)))
    y0 = int(np.floor((ys.start or 0) * gh / max(h, 1)))
    y1 = int(np.ceil((ys.stop or h) * gh / max(h, 1)))
    x0, x1 = np.clip((x0, x1), 0, gw)
    y0, y1 = np.clip((y0, y1), 0, gh)
    if x1 <= x0 or y1 <= y0:
        return None
    roi = grid[int(y0):int(y1), int(x0):int(x1)]
    prior = cv2.resize(roi, (work_shape[1], work_shape[0]),
                       interpolation=cv2.INTER_LINEAR)
    return np.clip(prior, 0.0, 1.0).astype(np.float32)


def _hair_prior(field, shape: tuple[int, int], crop: tuple[slice, slice],
                work_shape: tuple[int, int]) -> np.ndarray:
    """
    Lớp hair của segmenter ở lưới làm việc. `field` là SkinField của ĐÚNG ảnh mang `shape`.

    Thiếu model thì trả zero: prior này chỉ CỘNG điểm tin cậy cho nhánh chính, nên không có nó
    detector cổ điển vẫn chạy đủ.
    """
    try:
        if field is None:
            return np.zeros(work_shape, np.float32)
        prior = _grid_roi(field.hair, shape, crop, work_shape)
        return np.zeros(work_shape, np.float32) if prior is None else prior
    except Exception:
        # Model phụ trợ không được phép làm mất đường detector cổ điển.
        return np.zeros(work_shape, np.float32)


def _person_prior(field, shape: tuple[int, int], crop: tuple[slice, slice],
                  work_shape: tuple[int, int]) -> np.ndarray | None:
    """
    Posterior person = face + body + hair của multiclass, cắt và resize như `_hair_prior`.

    Trả None khi segmenter không chạy được: nhánh nền KHÔNG có quyền đoán mò ranh giới
    người/nền — thiếu bằng chứng thì im lặng, giống mọi đường suy giảm khác của engine.

    KHÔNG gộp lớp clothes vào đây: `person` vừa là cổng vùng vừa là thứ làm mềm mép vá cuối
    (`0.45 - person`), nên cộng vải vào sẽ đổi cả hình dạng mask dọc silhouette. Vải có cổng
    riêng, xem `_clothes_prior`.
    """
    if field is None:
        return None
    try:
        grid = np.clip(
            np.asarray(field.face, np.float32)
            + np.asarray(field.body, np.float32)
            + np.asarray(field.hair, np.float32), 0.0, 1.0)
        return _grid_roi(grid, shape, crop, work_shape)
    except Exception:
        return None


def _clothes_prior(field, shape: tuple[int, int], crop: tuple[slice, slice],
                   work_shape: tuple[int, int]) -> np.ndarray | None:
    """
    Lớp VẢI ở lưới làm việc, hoặc None khi không biết (model cũ, segmenter hỏng).

    None nghĩa là "không có bằng chứng về vải", KHÔNG phải "không có vải" — người gọi phải giữ
    nguyên các tầng lọc còn lại thay vì coi như đã an toàn.
    """
    if field is None or getattr(field, "clothes", None) is None:
        return None
    try:
        return _grid_roi(field.clothes, shape, crop, work_shape)
    except Exception:
        return None


def _canonical_maps(face: Face, crop: tuple[slice, slice],
                    roi_shape: tuple[int, int],
                    work_shape: tuple[int, int]) -> tuple[np.ndarray, np.ndarray]:
    """Toạ độ mặt-chuẩn (u, v) cho từng pixel lưới làm việc — mọi vùng định nghĩa theo IPD."""
    ys, xs = crop
    x0, y0 = float(xs.start or 0), float(ys.start or 0)
    sx = work_shape[1] / max(roi_shape[1], 1)
    sy = work_shape[0] / max(roi_shape[0], 1)
    gy, gx = np.mgrid[0:work_shape[0], 0:work_shape[1]].astype(np.float32)
    pts = np.stack([gx.ravel() / sx + x0, gy.ravel() / sy + y0], axis=1)
    uv = face.to_canonical(pts)
    return (uv[:, 0].reshape(work_shape).astype(np.float32),
            uv[:, 1].reshape(work_shape).astype(np.float32))


def _skinlike(work: np.ndarray, gate: np.ndarray, tol: float = 2.4) -> np.ndarray | None:
    """
    Độ giống MÀU DA của chính người này, đo trong Lab như `masks.forehead_extension`.

    Nhánh trán cần một thước đo da KHÔNG phụ thuộc parser: EasyPortrait xếp cụm tóc con và da
    dưới nó vào background, nên `editable` bằng 0 đúng tại chỗ cần nhìn. Màu da tham chiếu lấy
    từ phần mask đã chắc chắn đúng; sợi tóc trượt phép lọc vì tối hơn và lệch sắc.
    """
    seed = gate > 0.6
    if int(seed.sum()) < 256:
        return None
    lab = cv2.cvtColor(work, cv2.COLOR_BGR2Lab)
    ref = np.array([float(np.median(lab[..., i][seed])) for i in range(3)], np.float32)
    spread = np.array(
        [max(float(np.percentile(np.abs(lab[..., i][seed] - ref[i]), 75)), 1e-3)
         for i in range(3)], np.float32)
    d = np.stack([(lab[..., i] - ref[i]) / spread[i] for i in range(3)], axis=-1)
    dist = np.sqrt(d[..., 0] ** 2 + 2.0 * d[..., 1] ** 2 + 2.0 * d[..., 2] ** 2)
    x = np.clip((tol - dist) / max(tol * 0.45, 1e-3), 0.0, 1.0)
    return (x * x * (3.0 - 2.0 * x)).astype(np.float32)


def _line_geometry(component: np.ndarray) -> tuple[float, float, float]:
    """
    Chiều dài CUNG theo skeleton, bề rộng và độ thon.

    `_component_geometry` đo hình chiếu lên trục chính nên một sợi cong hình C dài 0.8 IPD chỉ
    được tính ~0.35, tức rớt oan bộ lọc chiều dài. Đếm pixel skeleton phản ánh chiều dài thật
    của đường cong.

    NAY CHỈ NHÁNH TRÁN DÙNG. Nhánh nền đã chuyển sang đo trên ĐƯỜNG DÀI NHẤT của component
    (`_longest_centerline`) chứ không trên cả bộ xương — xem lý do tại chỗ dùng: một CHÙM tơ
    rìa kiểu đầu có bộ xương dài nhưng đường dài nhất thì ngắn, và chỉ cách đo sau mới phân
    biệt được nó với một sợi bay thật.
    """
    area = int(component.sum())
    if area < 2:
        return 0.0, float("inf"), 0.0
    length = float(cv2.countNonZero(_skeleton(component)))
    if length < 1.0:
        return 0.0, float("inf"), 0.0
    width = float(area) / length
    return length, width, length / max(width, 1.0)


def _ring(component: np.ndarray) -> np.ndarray:
    """Vành đo quanh component: bỏ lõi (tóc được phép tối), giữ vùng lân cận."""
    inner_r = _odd(WORK_IPD * 0.012)
    outer_r = _odd(WORK_IPD * 0.055)
    inner = cv2.dilate(
        component.astype(np.uint8),
        cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (inner_r, inner_r))) > 0
    outer = cv2.dilate(
        component.astype(np.uint8),
        cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (outer_r, outer_r))) > 0
    return outer & ~inner


def _soft_line(centerline: np.ndarray, width: "float | None" = None) -> np.ndarray:
    """
    Dựng bề rộng cố định quanh tim sợi. `None` = bề rộng của nhánh chính (`SKIN_PATCH_WIDTH`).

    ĐỌC HẰNG SỐ LÚC GỌI, không đặt nó làm giá trị mặc định: mặc định của tham số bị chụp lúc
    ĐỊNH NGHĨA hàm, nên một vòng quét (hay một ca kiểm) monkeypatch `SKIN_PATCH_WIDTH` sẽ lặng
    lẽ không tác dụng ở đây trong khi nó CÓ tác dụng ở nhánh chính — đúng loại «đo một đằng,
    chạy một nẻo» khó thấy nhất.
    """
    dilate_size = _odd(WORK_IPD * (SKIN_PATCH_WIDTH if width is None else width))
    soft = cv2.dilate(
        centerline,
        cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (dilate_size, dilate_size)))
    return cv2.GaussianBlur(
        soft.astype(np.float32),
        (_odd(WORK_IPD * 0.010), _odd(WORK_IPD * 0.010)), 0)


def _component_geometry(component: np.ndarray) -> tuple[float, float, float]:
    """Chiều dài, bề rộng trung bình và độ thon của một component."""
    yy, xx = np.nonzero(component)
    if len(xx) < 2:
        return 0.0, float("inf"), 0.0
    points = np.column_stack((xx, yy)).astype(np.float32)
    centered = points - points.mean(axis=0, keepdims=True)
    cov = centered.T @ centered / max(len(points) - 1, 1)
    values, vectors = np.linalg.eigh(cov)
    axis = vectors[:, int(np.argmax(values))]
    along = centered @ axis
    # Percentile chống một pixel nhiễu kéo dài bbox giả.
    length = float(np.percentile(along, 99) - np.percentile(along, 1) + 1.0)
    width = float(len(points) / max(length, 1.0))
    return length, width, length / max(width, 1.0)


def _skeleton(binary: np.ndarray) -> np.ndarray:
    """Thu component về tim 1 px để bề rộng mask không phụ thuộc nội suy nguồn."""
    ximgproc = getattr(cv2, "ximgproc", None)
    thinning = getattr(ximgproc, "thinning", None)
    if callable(thinning):
        return (thinning(binary.astype(np.uint8) * 255) > 0).astype(np.uint8)

    # Đường lùi không cần opencv-contrib.
    work = binary.astype(np.uint8).copy()
    out = np.zeros_like(work)
    kernel = cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))
    while cv2.countNonZero(work):
        opened = cv2.morphologyEx(work, cv2.MORPH_OPEN, kernel)
        out |= work & (1 - opened)
        work = cv2.erode(work, kernel)
    return out


def _longest_centerline(component: np.ndarray) -> np.ndarray:
    """
    Giữ đường geodesic dài nhất của skeleton, bỏ mọi nhánh răng cưa ngắn.

    Một component tóc là một line. Thinning thô có thể sinh nhánh 1–5 px khác nhau khi resize;
    dilate cả cây đó khiến preview/export khác mask dù thân sợi trùng nhau. Đường kính geodesic
    của cây giữ đúng thân dài nhất và vứt các nhánh không mang ý nghĩa giải phẫu.
    """
    skeleton = _skeleton(component)
    yy, xx = np.nonzero(skeleton)
    out = np.zeros_like(skeleton)
    if len(xx) < 3:
        return skeleton

    index = np.full(skeleton.shape, -1, np.int32)
    index[yy, xx] = np.arange(len(xx), dtype=np.int32)
    points = np.column_stack((yy, xx))
    adjacency: list[list[tuple[int, float]]] = [[] for _ in range(len(points))]
    for i, (y, x) in enumerate(points):
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                ny, nx = int(y + dy), int(x + dx)
                if 0 <= ny < index.shape[0] and 0 <= nx < index.shape[1]:
                    j = int(index[ny, nx])
                    if j >= 0:
                        adjacency[i].append((j, 1.41421356 if dx and dy else 1.0))
    endpoints = [i for i, edges in enumerate(adjacency) if len(edges) == 1]
    if len(endpoints) < 2:
        return skeleton

    def farthest(start: int, candidates: set[int]):
        dist = np.full(len(points), np.inf, np.float64)
        parent = np.full(len(points), -1, np.int32)
        dist[start] = 0.0
        queue = [(0.0, start)]
        while queue:
            d, node = heapq.heappop(queue)
            if d != dist[node]:
                continue
            for other, cost in adjacency[node]:
                nd = d + cost
                if nd < dist[other]:
                    dist[other] = nd
                    parent[other] = node
                    heapq.heappush(queue, (nd, other))
        reachable = [i for i in candidates if np.isfinite(dist[i])]
        end = max(reachable, key=lambda i: dist[i]) if reachable else start
        return end, parent

    ends = set(endpoints)
    first, _ = farthest(endpoints[0], ends)
    last, parent = farthest(first, ends)
    node = last
    while node >= 0:
        y, x = points[node]
        out[y, x] = 1
        if node == first:
            break
        node = int(parent[node])
    return out if cv2.countNonZero(out) else skeleton


def _forehead_branch(work: np.ndarray, response: np.ndarray, gate: np.ndarray,
                     prior: np.ndarray, face: Face, crop: tuple[slice, slice],
                     roi_shape: tuple[int, int], bans: tuple[bool, ...] = (False,)
                     ) -> list[tuple[np.ndarray | None, list[HairFinding]]]:
    """
    Sợi lẻ trên TRÁN — bằng chứng riêng, không hạ ngưỡng nhánh chính. Một kết quả cho mỗi cờ `noi_khe` trong `bans`:
    mọi bước chung (màu da, vùng, candidate, xét từng mảnh) chạy MỘT lần; bản ≥ 8 chỉ thêm phần xét nhóm nối khe.
    Hai bản cho cùng kết quả (không sợi nào) ⇒ CÙNG một đối tượng — người gọi nhận ra bằng `is`.

    Vì sao nhánh chính miss (đo trên demo thật): EasyPortrait gọi cụm tóc con + dải da quanh nó
    là background nên `gate≈0` ngay tại sợi → không có support, candidate không bao giờ hình
    thành; guard mắt/mày nới 0.38 IPD phủ nửa dưới trán; và min_length 0.45 IPD quá dài cho
    tóc con. Nhánh này thay từng chỗ đó bằng bằng chứng khác: support từ MÀU DA đo trực tiếp,
    vùng hình học phía TRÊN lông mày (eyeliner/gọng kính không thể với tới), và sợi ngắn hơn
    phải trả bằng bộ lọc chặt hơn ở mọi tiêu chí còn lại.
    """
    wh = (response.shape[1], response.shape[0])
    skinlike = _skinlike(work, gate)
    rong = [(None, [])] * len(bans)
    if skinlike is None:
        return rong
    try:
        brows = np.vstack([face.regions[k] for k in ("brow_l", "brow_r")
                           if k in face.regions]).astype(np.float32)
    except ValueError:
        return rong
    if brows.size == 0:
        return rong
    brow_top = float(face.to_canonical(brows)[:, 1].min())
    U, V = _canonical_maps(face, crop, roi_shape, (wh[1], wh[0]))
    # Mép dưới cách đỉnh mày FH_ZONE_ABOVE_BROW: eyeliner, mi, vành kính đều nằm DƯỚI mức đó
    # theo giải phẫu, nên hai regression ffhq_04979/ffhq_15230 không thể lọt vào nhánh này.
    zone = (V < brow_top - FH_ZONE_ABOVE_BROW) & (V > brow_top - 1.8) & (np.abs(U) < 1.15)
    if not zone.any():
        return rong

    support_radius = _odd(WORK_IPD * 0.030)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE,
                                       (support_radius, support_radius))
    # 0.35 chứ không phải 0.5: da vùng sát chân tóc tối hơn mid-face (đổ bóng nhẹ) nên đứng
    # thấp hơn trên thang skinlike dù vẫn là da; tolerance MÀU (2.4) không đổi.
    skin_area = (skinlike > FH_SKIN_LEVEL) & zone
    support = cv2.dilate(skin_area.astype(np.uint8), kernel) > 0
    candidate = ((response >= FH_MIN_STRENGTH * 0.85) & support & zone).astype(np.uint8)
    candidate = cv2.morphologyEx(
        candidate, cv2.MORPH_CLOSE,
        cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))

    count, labels, stats, _ = cv2.connectedComponentsWithStats(candidate, 8)

    def xet(component: np.ndarray, area: int) -> tuple[np.ndarray, HairFinding] | None:
        """(tim sợi, finding) nếu `component` là một sợi lẻ trên trán, ngược lại None."""
        length, width, slender = _line_geometry(component)
        if (length < WORK_IPD * FH_MIN_LEN or width > WORK_IPD * FH_MAX_WIDTH
                or slender < FH_MIN_SLENDER):
            return None
        strength = float(np.percentile(response[component], 75))
        if strength < FH_MIN_STRENGTH:
            return None
        # Sợi lẻ có DA hai phía; đường ranh của khối tóc/mảng mai chỉ có da một phía. Đo bằng
        # skinlike chứ không bằng gate vì gate là thứ đã sai ở chính vùng này. Mẫu số bỏ các
        # pixel là SỢI KHÁC (black-hat cao): một cụm vài sợi song song trên trán vẫn là da nền,
        # còn khối tóc đặc thì black-hat THẤP (nó là mảng lớn, không phải line) nên vẫn nằm
        # trong mẫu số và kéo purity xuống — đúng phía cần bảo vệ.
        surround = _ring(component) & (response < FH_LINE_LEVEL)
        purity = (float((skinlike[surround] > FH_SKIN_LEVEL).mean())
                  if surround.any() else 0.0)
        if purity < FH_MIN_PURITY:
            return None
        # Không nhận thứ segmenter coi là một phần của khối tóc — chống bào lẹm hairline.
        if float(prior[component].mean()) > FH_MAX_PRIOR:
            return None
        # Skeleton ĐẦY ĐỦ: tóc con hay đi thành cặp sợi song song trong một component; giữ mỗi
        # đường dài nhất là chừa lại sợi thứ hai thành chấm lốm đốm sau khi vá (soi demo_train_28).
        line = _skeleton(component)
        if cv2.countNonZero(line) < 3:
            return None
        return line, HairFinding(
            area=area, length=length / WORK_IPD, width=width / WORK_IPD,
            confidence=float(np.clip(
                (strength - FH_MIN_STRENGTH) / 0.10 + 0.60, 0.0, 1.0)),
            region="forehead")

    # Mỗi mảnh xét MỘT lần, theo thứ tự nhãn (thứ tự finding của bản ≤ 7 như cũ).
    manh_nhan: list[tuple[int, np.ndarray, tuple]] = []
    for label in range(1, count):
        area = int(stats[label, cv2.CC_STAT_AREA])
        if area < 10:
            continue
        component = labels == label
        k = xet(component, area)
        if k is not None:
            manh_nhan.append((label, component, k))

    # NỐI KHE NHỎ (bản ≥ 8) — khối chú thích ở `FH_NOI_KHE`. Nhóm nối được nhận ⇒ các mảnh của nó không xét riêng nữa.
    nhom_nhan: list[tuple[np.ndarray, np.ndarray, tuple]] = []
    if any(bans) and count > 2:
        manh = (response >= FH_MIN_STRENGTH * 0.85) & zone & (candidate == 0)
        k_khe = cv2.getStructuringElement(cv2.MORPH_RECT, (_odd(WORK_IPD * FH_NOI_KHE),) * 2)
        nhan_f = labels.astype(np.float32)
        lon = cv2.dilate(nhan_f, k_khe)
        nho = cv2.erode(np.where(labels > 0, nhan_f, np.float32(count)), k_khe)
        cau = manh & (lon > nho)                 # kề ≥ 2 mảnh KHÁC nhau
        if cau.any():
            _, nhom = cv2.connectedComponents((candidate | cau).astype(np.uint8), connectivity=8)
            for j in np.unique(nhom[cau]):
                g = nhom == j
                goc = np.unique(labels[g])
                goc = goc[goc > 0]
                # Khe THƯA, không phải sợi bám mép khối tóc: ≤ FH_NOI_THIEU thân nhóm được thiếu support.
                if len(goc) >= 2 and float((~support[g]).mean()) <= FH_NOI_THIEU:
                    k = xet(g, int(g.sum()))
                    if k is not None:
                        nhom_nhan.append((goc, g, k))
    if not manh_nhan and not nhom_nhan:
        return rong

    # Chỉ được sống trên nền DA THẬT trong vùng trán; cấm tràn vào khối tóc (prior cao).
    allow = cv2.dilate(skin_area.astype(np.uint8), kernel).astype(np.float32)
    allow *= (prior < FH_MAX_PRIOR).astype(np.float32) * zone.astype(np.float32)
    ra = []
    for noi_khe in bans:
        centerline = np.zeros_like(candidate)
        than_soi = np.zeros_like(candidate)
        findings: list[HairFinding] = []
        da_noi: set[int] = set()
        for goc, g, (line, f) in (nhom_nhan if noi_khe else ()):
            centerline |= line
            than_soi[g] = 1
            findings.append(f)
            da_noi.update(int(x) for x in goc)
        for label, component, (line, f) in manh_nhan:
            if label in da_noi:
                continue
            centerline |= line
            than_soi[component] = 1
            findings.append(f)
        if not findings:
            ra.append(rong[0])
            continue
        soft = _soft_line(centerline, FH_PATCH_WIDTH)
        if noi_khe:
            # Vá phủ TRỌN thân sợi đã nhận, không chỉ tim ± FH_PATCH_WIDTH: làm mảnh một sợi dày 2 px gặm đầu mút 1–3 px
            # và gặm KHÁC nhau theo khổ (ffhq_10544: mút dưới lệch 2–3 px giữa 1× và 2×) ⇒ sót mẩu tối ở mút sau khi vá.
            # Thân sợi = candidate (đáp ứng ≥ ngưỡng) nên mút theo ảnh, không theo phép làm mảnh. Bề rộng gần như không
            # đổi (thân nằm trong dải tim ± 1 px, trừ mút). `allow`/prior/zone vẫn chặn như cũ.
            soft = np.maximum(soft, than_soi.astype(np.float32))
        soft *= allow
        ra.append((np.clip(soft, 0.0, 1.0), findings))
    return ra


def strand_core(work: np.ndarray, bg_zone: np.ndarray) -> tuple[np.ndarray, np.ndarray,
                                                                float, np.ndarray,
                                                                np.ndarray, np.ndarray] | None:
    """
    LÕI QUANG HỌC của nhánh nền, tách riêng để dùng lại — hai người gọi, một bộ số:

        `_background_probe`  (ở đây)      tìm sợi bay để XOÁ khỏi phông
        `subject._strand_boost`           tìm sợi bay để CỘNG vào matte chủ thể khi đổi nền

    Cả hai cần đúng một câu hỏi: "trên nền phẳng quanh người, pixel nào là một ĐƯỜNG tối mảnh".
    Tách lõi thay vì để `subject` gọi `background_frame` vì hàm đó đòi `Face` + segmenter và
    cực tính của nó là đường XOÁ (mask trả về là chỗ vá đi); ở đây chỉ là phép đo, chưa quyết
    định gì.

    `work`     ảnh BGR float 0..1 ĐÃ ở lưới làm việc ~WORK_IPD — người gọi tự đưa về lưới đó,
               vì đó chính là bất biến độ phân giải của cả nhánh (mọi kernel dưới đây tính bằng
               WORK_IPD, không bằng pixel của ảnh gốc).
    `bg_zone`  bool, "pixel này là PHÔNG" — nguồn khác nhau giữa hai người gọi (person-posterior
               thấp / matte chủ thể thấp) nhưng vai trò như nhau: nơi lấy thống kê nền.

    Trả `None` khi van MAD kêu «phông không phẳng» — vải hoa văn, bokeh, ngoài trời. Người gọi
    phải IM LẶNG toàn phần khi nhận None, không được hạ ngưỡng để đoán tiếp.
    Ngược lại trả `(candidate, response, threshold, density, lab, bg_ref)`:

        candidate  u8 0/1, pixel vượt ngưỡng ĐÃ close-join nối mảnh của cùng một sợi
        response   black-hat float — độ tối của đường tại từng pixel, thước đo độ đậm
        threshold  ngưỡng thống kê đã dùng (median + K·MAD, sàn BG_FLOOR)
        density    mật độ đường quanh từng pixel, đo TRƯỚC close-join — phân biệt sợi lẻ với
                   mép khối tóc lơ thơ (xem BG_EDGE_DENSITY_ZERO)
        lab        ảnh Lab của `work` — để người gọi đối chiếu MÀU vành quanh sợi
        bg_ref     màu Lab đại diện của phông — vành không CÙNG MÀU phông thì không phải sợi bay
    """
    gray = cv2.cvtColor(work, cv2.COLOR_BGR2GRAY)
    kernel_size = _odd(WORK_IPD * 0.055)
    response = cv2.morphologyEx(
        gray, cv2.MORPH_BLACKHAT,
        cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel_size, kernel_size)),
        borderType=cv2.BORDER_REPLICATE)

    sample = response[bg_zone]
    median = float(np.median(sample))
    mad = float(np.median(np.abs(sample - median)))
    if mad > BG_MAX_MAD:
        return None
    threshold = max(BG_FLOOR, median + BG_MAD_K * max(mad, 1.0 / 1024.0))
    # MÀU đại diện của PHÔNG (Lab) — mọi vành hợp lệ phải khớp cả độ sáng lẫn sắc. Áo tối/màu,
    # cánh hoa, lát chanh: phẳng và có line mảnh y như phông, nhưng không CÙNG MÀU phông.
    lab = cv2.cvtColor(work, cv2.COLOR_BGR2Lab)
    bg_ref = np.array([float(np.median(lab[..., i][bg_zone])) for i in range(3)],
                      np.float32)

    candidate = ((response >= threshold) & bg_zone).astype(np.uint8)
    # MẬT ĐỘ ĐƯỜNG quanh mỗi pixel — thước phân biệt sợi lẻ với mép khối tóc lơ thơ. Đo TRƯỚC
    # bước close-join, vì join làm dày cấu trúc và sẽ thổi phồng mật độ của chính sợi lẻ.
    edge_r = _odd(WORK_IPD * BG_EDGE_RADIUS)
    density = cv2.blur(candidate.astype(np.float32), (edge_r, edge_r))
    # Sợi bay mất nét đứt thành mảnh 0.05..0.2 IPD (đo demo_train_8/29); close theo bán kính
    # IPD nối lại các mảnh của CÙNG một sợi trước khi đo chiều dài, trên nền phẳng không có
    # cấu trúc nào khác để bị nối oan.
    join = _odd(WORK_IPD * BG_JOIN)
    candidate = cv2.morphologyEx(
        candidate, cv2.MORPH_CLOSE,
        cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (join, join)))
    return candidate, response, threshold, density, lab, bg_ref


def _bright_pass(work: np.ndarray, bg_zone: np.ndarray, person: np.ndarray,
                 clothes: np.ndarray | None, lab: np.ndarray, bg_ref: np.ndarray,
                 U: np.ndarray, V: np.ndarray
                 ) -> tuple[np.ndarray, list[HairFinding]] | None:
    """
    VAN 1 — sợi SÁNG trên phông tối (top-hat), bộ cổng vành dựng RIÊNG cho cực tính mới.

    Không mượn một phép đo nào của nhánh tối, vì hai lý do đã trả giá ở cực tính kia:
      · Van MAD phải đo trên CHÍNH top-hat: một phông phẳng với black-hat có thể lổn nhổn
        với top-hat (hạt bụi sáng, gân vải bắt sáng) — van của cực tính này phải nghe đúng
        tai của nó.
      · Khe khối (`BG_CLEARANCE`) phải đo bằng OPENING chứ không closing: closing GIỮ NGUYÊN
        đường sáng (closing là phép mở rộng, bằng đúng f tại đỉnh sáng) nên chính sợi sáng
        sẽ bị đọc là «khối» và tự phủ quyết mask của mình. Opening xoá đường sáng nhỏ hơn
        kernel nhưng giữ mép khối sáng LẪN mọi thứ tối — tức khối tóc tối và hộp sản phẩm
        sáng đều vẫn được khe bảo vệ, còn sợi thì không tự chặn mình. Giá nói thẳng: một
        ĐƯỜNG tối cũng sống sót opening và thành «khối», nên sợi sáng nằm cạnh sợi tối sẽ
        mất khe 0.03 IPD quanh sợi tối — hướng sai an toàn, chấp nhận.

    Mọi ngưỡng còn lại dùng chung hằng số với nhánh tối (chiều dài, bề rộng, vành im ắng,
    cùng-màu-phông, mật độ, V/U, vải): chúng định nghĩa «một sợi tóc trông ra sao», không
    phụ thuộc cực tính. Ảnh đối chứng bắt buộc sạch: demo_train_34 (hộp phấn BBIA) — mọi
    glint trên hộp có vành là HỘP chứ không phải phông nên chết ở backdrop_share.

    Trả None khi van MAD sáng kêu hoặc không có finding — người gọi bỏ qua nhánh, không đoán.
    """
    gray = cv2.cvtColor(work, cv2.COLOR_BGR2GRAY)
    kernel_size = _odd(WORK_IPD * 0.055)
    se = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel_size, kernel_size))
    response = cv2.morphologyEx(gray, cv2.MORPH_TOPHAT, se,
                                borderType=cv2.BORDER_REPLICATE)
    sample = response[bg_zone]
    median = float(np.median(sample))
    mad = float(np.median(np.abs(sample - median)))
    if mad > BG_MAX_MAD:
        return None
    threshold = max(BG_FLOOR, median + BG_MAD_K * max(mad, 1.0 / 1024.0))

    candidate = ((response >= threshold) & bg_zone).astype(np.uint8)
    # Mật độ đo trên ứng viên SÁNG, trước close-join — rìa khối tóc vàng lơ thơ là hàng chục
    # đường SÁNG chen nhau, cổng mật độ của cực tính tối mù hoàn toàn ở đó.
    edge_r = _odd(WORK_IPD * BG_EDGE_RADIUS)
    density = cv2.blur(candidate.astype(np.float32), (edge_r, edge_r))
    join = _odd(WORK_IPD * BG_JOIN)
    candidate = cv2.morphologyEx(
        candidate, cv2.MORPH_CLOSE,
        cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (join, join)))

    count, labels, stats, _ = cv2.connectedComponentsWithStats(candidate, 8)
    centerline = np.zeros_like(candidate)
    findings: list[HairFinding] = []
    for label in range(1, count):
        area = int(stats[label, cv2.CC_STAT_AREA])
        if area < 10:
            continue
        # Đường tim là tập con của component nên length ≤ area: component bé hơn sàn chiều
        # dài thì không thể qua cổng phía dưới — né phép Dijkstra geodesic (đắt nhất vòng
        # lặp) cho hàng trăm mẩu vụn. Đầu ra TRÙNG BIT với bản không có dòng này.
        if area < WORK_IPD * BG_MIN_LEN:
            continue
        component = labels == label
        line = _longest_centerline(component)
        length = float(cv2.countNonZero(line))
        if length < 3.0:
            continue
        width = float(area) / length
        slender = length / max(width, 1.0)
        if (length < WORK_IPD * BG_MIN_LEN or width > WORK_IPD * BG_MAX_WIDTH
                or slender < BG_MIN_SLENDER):
            continue
        strength = float(np.percentile(response[component], 75))
        if strength < threshold + BG_STRENGTH_MARGIN:
            continue
        surround = _ring(component) & (response < threshold)
        if surround.any():
            quiet = float(((response[surround] < BG_RING_QUIET_LEVEL)
                           & (person[surround] < 0.60)).mean())
            ring_lab = np.array(
                [float(np.median(lab[..., i][surround])) for i in range(3)], np.float32)
        else:
            quiet, ring_lab = 0.0, None
        if quiet < BG_RING_QUIET:
            continue
        if abs(float(ring_lab[0] - bg_ref[0])) > BG_RING_LUMA_TOL:
            continue
        if float(np.hypot(ring_lab[1] - bg_ref[1], ring_lab[2] - bg_ref[2])) \
                > BG_RING_CHROMA_TOL:
            continue
        backdrop_share = float(
            ((np.abs(lab[..., 0][surround] - bg_ref[0]) <= BG_RING_LUMA_TOL)
             & (np.hypot(lab[..., 1][surround] - bg_ref[1],
                         lab[..., 2][surround] - bg_ref[2]) <= BG_RING_CHROMA_TOL)).mean())
        if backdrop_share < BG_RING_BACKDROP_SHARE:
            continue
        if float(person[component].mean()) > 0.35:
            continue
        if clothes is not None and float(clothes[component].mean()) > BG_MAX_CLOTHES:
            continue
        if float(np.median(density[component])) >= BG_EDGE_DENSITY_ZERO:
            continue
        comp_v = V[component]
        comp_u = U[component]
        if (float(comp_v.mean()) > BG_MAX_MEAN_V or float(comp_v.max()) > BG_MAX_V
                or float(np.abs(comp_u).max()) > BG_MAX_ABS_U):
            continue
        centerline |= line
        findings.append(HairFinding(
            area=area, length=length / WORK_IPD, width=width / WORK_IPD,
            confidence=float(np.clip(
                (strength - threshold) / 0.08 + 0.55, 0.0, 1.0)),
            region="background"))

    if not findings:
        return None
    # Hysteresis cùng luật với nhánh tối — hành lang quanh sợi đã nhận, một đường một blob.
    lo = ((response >= BG_HYST * threshold) & bg_zone
          & (V < BG_MAX_V)).astype(np.uint8)
    accepted = np.zeros_like(candidate)
    accepted[centerline > 0] = 1
    corridor = _odd(WORK_IPD * BG_GROW_CORRIDOR)
    lo &= cv2.dilate(accepted, cv2.getStructuringElement(
        cv2.MORPH_ELLIPSE, (corridor, corridor)))
    accepted = cv2.dilate(accepted, cv2.getStructuringElement(
        cv2.MORPH_ELLIPSE, (3, 3)))
    grown = accepted & lo
    for _ in range(64):
        expanded = cv2.dilate(grown, cv2.getStructuringElement(
            cv2.MORPH_ELLIPSE, (3, 3))) & lo
        if int((expanded != grown).sum()) == 0:
            break
        grown = expanded
    if cv2.countNonZero(grown):
        blobs, blob_labels = cv2.connectedComponents(grown, 8)
        for blob in range(1, blobs):
            centerline = np.maximum(
                centerline, _longest_centerline(blob_labels == blob))
    soft = _soft_line(centerline, BG_PATCH_WIDTH)
    soft *= np.clip((0.45 - person) / 0.15, 0.0, 1.0)
    # Khe khối bằng OPENING — xem docstring. BG_DARK_TOL giữ nguyên nghĩa «mức L rời xa phông».
    base_l = cv2.morphologyEx(
        lab[..., 0], cv2.MORPH_OPEN, se, borderType=cv2.BORDER_REPLICATE)
    mass = (np.abs(base_l - bg_ref[0]) > BG_DARK_TOL * BG_RING_LUMA_TOL).astype(np.uint8)
    gap = _odd(WORK_IPD * BG_CLEARANCE)
    keep = cv2.dilate(
        mass, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (gap, gap))) == 0
    soft *= keep.astype(np.float32)
    fringe = (density >= BG_EDGE_DENSITY_ZERO).astype(np.uint8)
    margin = _odd(WORK_IPD * BG_EDGE_MARGIN)
    forbid = cv2.dilate(
        fringe, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (margin, margin))) > 0
    soft *= (~forbid).astype(np.float32)
    return np.clip(soft, 0.0, 1.0), findings


def _background_probe(bgr: np.ndarray, face: Face, field,
                      shape: tuple[int, int],
                      subject_coarse: np.ndarray | None = None
                      ) -> tuple[tuple[slice, slice],
                                                       np.ndarray,
                                                       list[HairFinding]] | None:
    """
    Tóc bay trên NỀN studio quanh đầu/vai. Trả (hộp cắt, mask ở LƯỚI LÀM VIỆC, findings).

    Nhánh chính không thể thấy vùng này theo thiết kế (`editable` chặn tuyệt đối ngoài da),
    nên đây là một đường dò RIÊNG trên vùng person-posterior thấp, với crop rộng hơn
    (BG_CROP_PAD IPD quanh bbox mặt, kẹp vào ảnh được đưa). Van an toàn quan trọng nhất:
    thống kê nền phải PHẲNG (MAD ≤ BG_MAX_MAD) — phông vải hoa văn, bokeh, cảnh ngoài trời
    làm MAD vượt trần và nhánh im lặng toàn phần thay vì đoán.

    Trả mask ở LƯỚI LÀM VIỆC (~WORK_IPD) chứ không ở khổ ảnh, vì `background_frame` memo kết
    quả này: ở khổ export một mask float32 toàn khung là 179 MB, còn lưới làm việc là ~2 MB và
    `_place` dựng lại khổ ảnh trong vài ms khi cần.

    """
    crop = masks.crop_box(shape, face, pad=BG_CROP_PAD)
    roi = np.asarray(bgr)[crop]
    if roi.size == 0:
        return None
    roi_shape = tuple(roi.shape[:2])
    scale = WORK_IPD / max(float(face.ipd), 1.0)
    wh = (
        max(8, int(round(roi_shape[1] * scale))),
        max(8, int(round(roi_shape[0] * scale))),
    )
    person = _person_prior(field, shape, crop, (wh[1], wh[0]))
    if person is None:
        return None
    subject_prior = None
    if subject_coarse is not None:
        try:
            subject_prior = _grid_roi(
                np.asarray(subject_coarse, np.float32),
                shape,
                crop,
                (wh[1], wh[0]),
            )
        except Exception:
            # Prior phụ lỗi phải trả đúng đường detector cổ điển.
            subject_prior = None
    bg_zone = person < BG_PERSON_MAX
    # Vải bị loại khỏi vùng nền TRƯỚC mọi phép đo, không chỉ khỏi tập ứng viên: `bg_ref` (màu
    # đại diện của phông) và cặp median/MAD đều lấy mẫu trong `bg_zone`. Áo sơ mi trắng trên
    # phông trắng mà còn nằm trong mẫu thì chính nếp gấp của nó nâng MAD và kéo màu tham chiếu
    # về phía nó — tức là tự phá hai van an toàn quan trọng nhất của nhánh này.
    clothes = _clothes_prior(field, shape, crop, (wh[1], wh[0]))
    if clothes is not None:
        bg_zone &= clothes < BG_MAX_CLOTHES
    if int(bg_zone.sum()) < 400:
        return None

    # Nhánh CUBIC nay là đường lùi, không phải đường thường: người gọi duy nhất
    # (`background_frame`) đã chặn mọi khung có ipd < WORK_IPD ở cổng `FRAME_MIN_IPD`, nên
    # `scale ≤ 1` và mọi lần vào lưới làm việc đều là phép THU. Giữ nhánh kia để một người gọi
    # mới không im lặng gãy, nhưng đừng hiệu chỉnh ngưỡng dựa vào nó.
    interpolation = cv2.INTER_AREA if scale < 1.0 else cv2.INTER_CUBIC
    # THU NHỎ TRƯỚC rồi mới đổi sang float: nhánh này chạy cả trên khung đầy đủ, và ở 44.8 MP
    # một bản float32 của ROI 1.9 IPD là ~420 MB cấp phát chỉ để lập tức thu về lưới 900px.
    work = np.clip(_float_bgr(cv2.resize(roi, wh, interpolation=interpolation)), 0.0, 1.0)
    # Lõi quang học dùng chung với `subject._strand_boost` — xem `strand_core`. Mọi phép đo và
    # ngưỡng ở nguyên chỗ cũ, chỉ chuyển nhà; None = van MAD kêu, nhánh im lặng như trước.
    probe = strand_core(work, bg_zone)
    if probe is None:
        return None
    candidate, response, threshold, density, lab, bg_ref = probe
    prior_corridor = None
    relaxed_pixels = None
    if subject_prior is not None:
        prior_corridor = ((subject_prior >= BG_SUBJECT_PRIOR_MIN)
                          & (subject_prior <= BG_SUBJECT_PRIOR_MAX)
                          & (person < 0.60))
        classic_pixels = (response >= threshold) & bg_zone
        relaxed_seed = ((response >= BG_SUBJECT_RESPONSE_SCALE * threshold)
                        & prior_corridor & ~classic_pixels)

        # Alpha 1024² co về lưới WORK_IPD làm một sợi 1–2 px đứt thành nhiều mẩu. Chỉ nối các
        # mẩu vừa nằm trong prior VỪA còn response >= hysteresis; prior đơn độc không bao giờ
        # được thành candidate. Mỗi component sau nối còn phải chứa hạt giống >= 0.72 ngưỡng.
        # Ràng buộc response này cũng ngăn cả dải silhouette BiRefNet rộng bị đổ vào candidate.
        bridge = _odd(WORK_IPD * BG_GROW_CORRIDOR)
        optical_corridor = (prior_corridor & (response >= BG_HYST * threshold))
        connected_prior = cv2.morphologyEx(
            optical_corridor.astype(np.uint8),
            cv2.MORPH_CLOSE,
            cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (bridge, bridge)),
        )
        relaxed_pixels = np.zeros_like(prior_corridor)
        n_prior, prior_labels = cv2.connectedComponents(connected_prior, 8)
        for prior_label in range(1, n_prior):
            prior_component = prior_labels == prior_label
            if np.any(prior_component & relaxed_seed):
                relaxed_pixels |= prior_component
        relaxed_pixels &= ~classic_pixels
        raw = (classic_pixels | relaxed_pixels).astype(np.uint8)
        # Giữ nguyên cổng mật độ, nhưng đo nó trên đúng tập ứng viên mới trước close-join.
        edge_r = _odd(WORK_IPD * BG_EDGE_RADIUS)
        density = cv2.blur(raw.astype(np.float32), (edge_r, edge_r))
        join = _odd(WORK_IPD * BG_JOIN)
        candidate = cv2.morphologyEx(
            raw,
            cv2.MORPH_CLOSE,
            cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (join, join)),
        )
    # Cùng con số với kernel black-hat trong `strand_core`: closing phía dưới (mức nền cục bộ
    # quanh khối tối) phải xoá được đúng những đường mà black-hat nhìn thấy.
    kernel_size = _odd(WORK_IPD * 0.055)
    U, V = _canonical_maps(face, crop, roi_shape, (wh[1], wh[0]))

    count, labels, stats, _ = cv2.connectedComponentsWithStats(candidate, 8)
    centerline = np.zeros_like(candidate)
    findings: list[HairFinding] = []
    for label in range(1, count):
        area = int(stats[label, cv2.CC_STAT_AREA])
        if area < 10:
            continue
        # Đường tim là tập con của component nên length ≤ area: component bé hơn sàn chiều
        # dài không thể qua cổng BG_MIN_LEN phía dưới — né phép Dijkstra geodesic cho các
        # mẩu vụn. Đầu ra TRÙNG BIT (đã đối chứng sha 25/08), chỉ đổi chi phí.
        if area < WORK_IPD * BG_MIN_LEN:
            continue
        component = labels == label
        # ĐO VÀ VÁ THEO MỘT ĐƯỜNG DUY NHẤT — đường geodesic dài nhất của component, không phải
        # cả bộ xương. Bản đầu lấy cả bộ xương với lập luận "trên nền phẳng, vá dư vài pixel nền
        # là vô hại", và chính lập luận đó sai ở đỉnh đầu: close-join 0.030 IPD gộp cả CHÙM TƠ
        # xoè ra ở rìa kiểu đầu thành MỘT component, nên mask phủ trọn cái chùm và phép vá xoá
        # sạch nó — thành một vũng phẳng thay cho mảng tơ. Soi demo_train_49 @1600px thấy rõ.
        #
        # Lấy một đường sửa luôn cả hai đầu: mask chỉ còn ôm đúng sợi đã được nhận (tơ bên cạnh
        # còn nguyên), và hình học được đo trên đường đó nên một CHÙM có diện tích lớn so với
        # đường dài nhất của nó sẽ dày lên và bị chính trần BG_MAX_WIDTH loại — đúng như nhánh
        # chính vẫn làm với `_longest_centerline`.
        line = _longest_centerline(component)
        length = float(cv2.countNonZero(line))
        if length < 3.0:
            continue
        width = float(area) / length
        slender = length / max(width, 1.0)
        if (length < WORK_IPD * BG_MIN_LEN or width > WORK_IPD * BG_MAX_WIDTH
                or slender < BG_MIN_SLENDER):
            continue
        uses_relaxed = bool(
            relaxed_pixels is not None and np.any(relaxed_pixels & component)
        )
        if uses_relaxed:
            if float(np.median(subject_prior[component])) < BG_SUBJECT_PRIOR_MIN:
                continue
            strength_floor = BG_SUBJECT_RESPONSE_SCALE * threshold
            evidence = (component & prior_corridor
                        & (response >= BG_SUBJECT_RESPONSE_SCALE * threshold))
        else:
            strength_floor = threshold
            evidence = component
        # Các pixel prior dùng để nối khe bị resample có response thấp có chủ ý; lực phải đo
        # trên hạt giống quang học, không để chính pixel cầu nối kéo p75 xuống dưới cổng.
        strength = float(np.percentile(response[evidence], 75))
        margin = 0.0 if uses_relaxed else BG_STRENGTH_MARGIN
        if strength < strength_floor + margin:
            continue
        # Sợi bay có nền im ắng hai phía. Mẫu số bỏ pixel thuộc SỢI KHÁC (≥ threshold): một
        # chùm tóc bay vẫn nằm trên nền phẳng. Halo chuyển tiếp dọc silhouette tóc thì ở mức
        # lưng chừng (0.03..threshold) nên vẫn nằm trong mẫu số và kéo quiet xuống — đường
        # ranh khối tóc/vai tiếp tục bị loại.
        surround = _ring(component) & (response < threshold)
        if surround.any():
            quiet = float(((response[surround] < BG_RING_QUIET_LEVEL)
                           & (person[surround] < 0.60)).mean())
            ring_lab = np.array(
                [float(np.median(lab[..., i][surround])) for i in range(3)], np.float32)
        else:
            quiet, ring_lab = 0.0, None
        # `quiet = 0.0` khi vành rỗng, nên nhánh dưới đã chặn luôn ca `ring_lab is None`.
        if quiet < BG_RING_QUIET:
            continue
        if abs(float(ring_lab[0] - bg_ref[0])) > BG_RING_LUMA_TOL:
            continue
        if float(np.hypot(ring_lab[1] - bg_ref[1], ring_lab[2] - bg_ref[2])) \
                > BG_RING_CHROMA_TOL:
            continue
        # …và PHẢI là phông ở TỈ LỆ LỚN của vành, không chỉ ở median. Median chỉ cần hơn một nửa
        # vành là phông, nên nó cho qua đúng ca xấu nhất: sợi nằm DỌC mép tóc, nửa vành là phông
        # nửa là tóc. Vá sợi đó là đoán "sau nó là phông" trong khi sau nó là TÓC, và kết quả là
        # một vệt sáng chạy dọc rìa đầu (soi demo_train_49 @1600px).
        #
        # Đo trên năm ảnh thật, tỉ lệ pixel vành khớp cả luma lẫn chroma với phông:
        #     sợi nằm dọc mép tóc   0.82  ← vệt sáng đến từ đúng nó
        #     sợi xoá sạch, đẹp     0.91 · 0.95 · 0.96 · 0.98
        # Sàn 0.90 nằm trong khe đó.
        backdrop_share = float(
            ((np.abs(lab[..., 0][surround] - bg_ref[0]) <= BG_RING_LUMA_TOL)
             & (np.hypot(lab[..., 1][surround] - bg_ref[1],
                         lab[..., 2][surround] - bg_ref[2]) <= BG_RING_CHROMA_TOL)).mean())
        if backdrop_share < BG_RING_BACKDROP_SHARE:
            continue
        if float(person[component].mean()) > 0.35:
            continue
        # Tầng hai của cổng vải: `bg_zone` chặn từng pixel, nhưng close-join 0.030 IPD có thể
        # nối một mẩu trên phông với một mẩu sát mép áo thành cùng một component.
        if clothes is not None and float(clothes[component].mean()) > BG_MAX_CLOTHES:
            continue
        # Nằm CHỦ YẾU trong vùng nhiều đường chen nhau thì đây là mép khối tóc, không phải sợi
        # lẻ — xem BG_EDGE_DENSITY_ZERO. Median để một cái gốc dày không loại oan cả sợi.
        if float(np.median(density[component])) >= BG_EDGE_DENSITY_ZERO:
            continue
        # Cổ áo/bèo ren trắng cùng độ sáng với phông nằm sâu dưới cằm; tóc bay thật kết thúc
        # quanh vai. Trần V/U đo từ demo thật, không phải đoán.
        comp_v = V[component]
        comp_u = U[component]
        if (float(comp_v.mean()) > BG_MAX_MEAN_V or float(comp_v.max()) > BG_MAX_V
                or float(np.abs(comp_u).max()) > BG_MAX_ABS_U):
            continue
        centerline |= line
        findings.append(HairFinding(
            area=area, length=length / WORK_IPD, width=width / WORK_IPD,
            confidence=float(np.clip(
                (strength - threshold) / 0.08 + 0.55, 0.0, 1.0)),
            region="background"))

    # ── VAN SỢI SÁNG chạy SAU vòng lặp sợi tối: mask riêng, hợp bằng max ở cuối ──────────────
    # Đường sợi tối phía dưới giữ NGUYÊN TỪNG DÒNG — ảnh chỉ có sợi tối phải ra đúng từng bit
    # như khi chưa có van (đối chứng âm của đợt 25/08: sha dt7/dt8 @100 trùng khít).
    bright = (_bright_pass(work, bg_zone, person, clothes, lab, bg_ref, U, V)
              if BG_BRIGHT_ENABLE else None)
    if not findings and bright is None:
        return None

    # Khe quanh mọi KHỐI TỐI đo trên chính ảnh (xem BG_CLEARANCE) — cho mask sợi lẻ. `person`
    # quá thô cho khe vài pixel ở gốc sợi.
    base_l = cv2.morphologyEx(
        lab[..., 0], cv2.MORPH_CLOSE,
        cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel_size, kernel_size)),
        borderType=cv2.BORDER_REPLICATE)
    mass = (np.abs(base_l - bg_ref[0]) > BG_DARK_TOL * BG_RING_LUMA_TOL).astype(np.uint8)
    gap = _odd(WORK_IPD * BG_CLEARANCE)
    keep = cv2.dilate(
        mass, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (gap, gap))) == 0

    soft = np.zeros(candidate.shape, np.float32)
    if findings:
        # Hysteresis: nới mask dọc THEO CHÍNH sợi đã nhận xuống BG_HYST × ngưỡng, không nhận
        # component mới. Không nới thì mask cụt ở chỗ sợi mờ dần và inpaint để lại một mẩu thừa
        # lơ lửng (soi demo_train_28). Reconstruct bằng dilate lặp có chặn trong vùng cho phép.
        #
        # HAI DÂY BUỘC, cả hai đều học từ đỉnh đầu demo_train_49. Không có chúng, phép nới này
        # chảy từ sợi đã nhận sang MỌI thứ mờ nối với nó — mà ở rìa kiểu đầu thì cái "mọi thứ"
        # đó là cả chùm tơ, và bộ xương của chùm ấy thành mask, thành một vũng phẳng sau khi vá:
        #
        #   · HÀNH LANG — chỉ được chảy trong một dải hẹp quanh chính sợi đã nhận. Hysteresis
        #     phải KÉO DÀI MỘT ĐƯỜNG, không phải làm ngập một vùng.
        #   · MỘT ĐƯỜNG MỘT BLOB — lấy đường geodesic dài nhất của từng blob đã nới, không lấy
        #     cả bộ xương, cùng lý do như ở vòng lặp component phía trên.
        lo = ((response >= BG_HYST * threshold) & bg_zone
              & (V < BG_MAX_V)).astype(np.uint8)
        accepted = np.zeros_like(candidate)
        accepted[centerline > 0] = 1
        corridor = _odd(WORK_IPD * BG_GROW_CORRIDOR)
        lo &= cv2.dilate(accepted, cv2.getStructuringElement(
            cv2.MORPH_ELLIPSE, (corridor, corridor)))
        accepted = cv2.dilate(accepted, cv2.getStructuringElement(
            cv2.MORPH_ELLIPSE, (3, 3)))
        grown = accepted & lo
        for _ in range(64):
            expanded = cv2.dilate(grown, cv2.getStructuringElement(
                cv2.MORPH_ELLIPSE, (3, 3))) & lo
            if int((expanded != grown).sum()) == 0:
                break
            grown = expanded
        if cv2.countNonZero(grown):
            blobs, blob_labels = cv2.connectedComponents(grown, 8)
            for blob in range(1, blobs):
                centerline = np.maximum(
                    centerline, _longest_centerline(blob_labels == blob))
        # Bề rộng vá theo `BG_PATCH_WIDTH` (đọc qua globals để vòng đo/quét monkeypatch được) —
        # không dùng default 0.025 của `_soft_line` nữa, xem chú thích tại hằng số.
        soft = _soft_line(centerline, BG_PATCH_WIDTH)
        # Không sơn vào silhouette người: mềm theo person để mép vá không liếm vào khối tóc.
        soft *= np.clip((0.45 - person) / 0.15, 0.0, 1.0)
        soft *= keep.astype(np.float32)
        # …và tắt HẲN ở chỗ nhiều đường chen nhau kèm một lề: đó là RÌA KHỐI TÓC, vá vào đấy là
        # xoá mất rìa. Sợi nào chạy dọc rìa thì chỉ mất đoạn nằm trên phông sạch, còn đoạn trong
        # rìa ở lại — đúng như thợ retouch làm, và là chỗ mắt người cũng không phân biệt được
        # sợi với tóc.
        fringe = (density >= BG_EDGE_DENSITY_ZERO).astype(np.uint8)
        margin = _odd(WORK_IPD * BG_EDGE_MARGIN)
        forbid = cv2.dilate(
            fringe, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (margin, margin))) > 0
        soft *= (~forbid).astype(np.float32)
    if bright is not None:
        soft = np.maximum(soft, bright[0])
        findings.extend(bright[1])
    if not findings:
        return None
    return crop, np.clip(soft, 0.0, 1.0), findings


def _place(shape: tuple[int, int], crop: tuple[slice, slice],
           soft_work: np.ndarray, scale: float = 1.0) -> np.ndarray:
    """
    Đưa mask từ lưới làm việc về khổ ảnh, đúng trong hộp cắt của probe.

    `scale` = khổ probe / khổ đích: hộp cắt được đo trên khung CHUẨN HOÁ (xem
    `FRAME_DETECT_PX`) nên phải nhân về toạ độ của khung người gọi trước khi dán.
    """
    ys, xs = crop
    inv = 1.0 / max(float(scale), 1e-9)
    # `stop is None` nghĩa là "tới hết mép", không phải 0 — nhầm chỗ này cho ra một hộp rỗng và
    # mask biến mất trong im lặng.
    y0 = int(np.clip(round((ys.start or 0) * inv), 0, shape[0]))
    y1 = (shape[0] if ys.stop is None
          else int(np.clip(round(ys.stop * inv), 0, shape[0])))
    x0 = int(np.clip(round((xs.start or 0) * inv), 0, shape[1]))
    x1 = (shape[1] if xs.stop is None
          else int(np.clip(round(xs.stop * inv), 0, shape[1])))
    out = np.zeros(shape, np.float32)
    if y1 <= y0 or x1 <= x0:
        return out
    out[y0:y1, x0:x1] = np.clip(
        cv2.resize(soft_work, (x1 - x0, y1 - y0), interpolation=cv2.INTER_LINEAR), 0.0, 1.0)
    return out


def background_frame(bgr: np.ndarray, face: Face, mc,
                     *, expand: bool = True,
                     subject_coarse: np.ndarray | None = None,
                     subject_cache_tag: str | None = None,
                     draft: bool = False,
                     ) -> tuple[np.ndarray | None,
                                                      tuple[HairFinding, ...]]:
    """
    Nhánh nền chạy trên KHUNG NGƯỜI GỌI ĐƯA, không bị mảnh cắt 0.55 IPD của pipeline giới hạn.

    VÌ SAO TÁCH KHỎI `detect`: `detect` nhận đúng mảnh mà solver sẽ sửa (`fs_crop_pad` = 0.55
    IPD) vì mọi head của analyzer phải cùng khổ với mảnh đó — hợp đồng `analyzer._map`. Nhưng
    tóc bay thì nằm PHÍA TRÊN đầu và xa hơn 0.55 IPD, tức ngoài mảnh, nên nhánh nền không bao
    giờ thấy nó dù đã sẵn sàng nhìn BG_CROP_PAD = 1.9 IPD. Hàm này là cửa cho pipeline gọi lại
    đúng nhánh đó trên khung đầy đủ; `remove()` tự cắt quanh mask nên chi phí vá không đổi.

    `face` phải ở TOẠ ĐỘ CỦA `bgr`. `mc` chỉ dùng làm kho memo — ảnh của nó là mảnh cắt, còn
    field và probe ở đây thuộc khung. Ảnh truyền vào phải là ảnh KHÔNG ĐỔI theo slider (nguồn
    của cache), nếu không memo sẽ trả kết quả của một tấm ảnh khác.

    `expand=False` chỉ tính và giữ probe trong memo — dùng ở `Session.warm()` để frame kéo
    slider đầu tiên không cõng 367 ms segmenter+probe (đo ở 1600px; memo sau đó là 0.0 ms).
    """
    if bgr is None or not hasattr(bgr, "shape") or getattr(bgr, "size", 0) == 0:
        return None, ()
    shape = tuple(bgr.shape[:2])
    # ── DÒ Ở MỘT KHỔ DUY NHẤT, rồi thu phóng mask ────────────────────────────────────────────
    # Không phải để tiết kiệm: đây là điều kiện để preview và export cho CÙNG một mask. Sợi tóc
    # bay trên phông chỉ nhô lên khỏi sàn tương phản tuyệt đối (BG_FLOOR) một chút, và độ tương
    # phản đó lại NHẠT DẦN về phía đuôi sợi — nên một phép lấy mẫu lại khác đi vài phần trăm sẽ
    # dịch điểm cắt ngưỡng đi cả một đoạn dài. Đo trên demo_train_49/8 khi để nhánh này chạy ở
    # khổ người gọi đưa: cùng một tấm ảnh, mask ở khổ 1x và 2x chỉ đạt IoU-1px 0.34 và 0.84, tức
    # DƯỚI mức 0.90 mà bộ kiểm đòi ở nhánh chính. Đã thử chữa bằng ngưỡng (p75 ≥ 1.5..2.5 ×
    # threshold) và bằng hysteresis chặt hơn (0.6 → 1.2): không cấu hình nào đạt 0.90 ở cả hai
    # ảnh, và cái chặt nhất còn ĐỔI CHIỀU lệch của demo_train_8 (0.84 → 0.56) trong khi giết
    # true positive. Vì bản chất là ngưỡng hoá một đường tối dần, không có ngưỡng nào chữa được.
    #
    # Nên áp đúng cách engine đã giải bài này hai lần: `pipeline.FACE_DETECT_PX` và
    # `SUBJECT_DETECT_PX` — chạy ở một khổ CỐ ĐỊNH rồi thu phóng kết quả. "Không có khổ nào chính
    # xác hơn để chọn, chỉ có nhất quán hay không." Đánh đổi nói thẳng: ở ảnh 44.8 MP, dò ở
    # 1600px thấy ít sợi mảnh hơn so với dò ở khổ đầy — nhưng bù lại ảnh xuất ra xoá ĐÚNG những
    # sợi người dùng đã thấy mất trên màn hình.
    #
    # CHỈ THU, KHÔNG PHÓNG: khung nhỏ hơn 1600 (bậc nháp 900px của UI) được dò tại chỗ. Phóng
    # một tấm 900px lên 1600 không thêm thông tin nào, chỉ thêm ringing và thời gian.
    scale = min(1.0, float(FRAME_DETECT_PX) / max(max(shape), 1))
    if scale < 1.0:
        canon = cv2.resize(np.asarray(bgr),
                           (max(8, int(round(shape[1] * scale))),
                            max(8, int(round(shape[0] * scale)))),
                           interpolation=cv2.INTER_AREA)
        canon_face = face.scaled(scale)
    else:
        canon, canon_face, scale = bgr, face, 1.0
    # …VÀ KHÔNG PHÓNG Ở BƯỚC SAU NỮA. Khung dưới sàn `FRAME_MIN_IPD` thì ROI phải phóng lên mới
    # vào được lưới WORK_IPD, và mask thu được KHÁC hẳn mask của khung nét (IoU 0.719 ở nháp
    # 600px) — xem khối số tại hằng số đó. Im lặng ở đây là câu trả lời TẤT ĐỊNH và rẻ nhất:
    # không segmenter, không probe, 0 ms cho mọi khung nháp.
    # `draft` là CỜ, không phải suy đoán từ ipd (phản biện 10/08): cổng cũ chỉ đo
    # `canon_face.ipd < FRAME_MIN_IPD` nên khung nháp có MẶT TO vẫn lọt — đo dt7 @900:
    # ipd 185,3 ⇒ vẫn dò, tốn 337 ms và IoU chỉ 0,874 so khung nét. Khổ phiên nháp (tầng tương
    # tác) đi theo khổ khung chứ không cố định, nên cổng theo ipd không đoán được nó. Nháp thì
    # im TUYỆT ĐỐI, không phụ thuộc mặt to hay nhỏ.
    if draft or float(canon_face.ipd) < FRAME_MIN_IPD:
        return None, ()
    canon_shape = tuple(canon.shape[:2])
    memo = getattr(mc, "_memo", None)
    tag = f"frame:{canon_shape[0]}x{canon_shape[1]}"

    def make_classic():
        return _background_probe(
            canon,
            canon_face,
            _field_for(mc, canon, tag),
            canon_shape,
            None,
        )

    classic_key = f"retouch:strayhair-{tag}:v4:classic"
    classic = memo(classic_key, make_classic) if callable(memo) else make_classic()
    if subject_coarse is None:
        probe = classic
    else:
        def make_guided():
            return _background_probe(
                canon,
                canon_face,
                _field_for(mc, canon, tag),
                canon_shape,
                subject_coarse,
            )

        prior_tag = (subject_cache_tag
                     if isinstance(subject_cache_tag, str) and subject_cache_tag
                     else _subject_prior_cache_tag(subject_coarse))
        guided_key = f"retouch:strayhair-{tag}:v4:guided:{prior_tag}"
        guided = memo(guided_key, make_guided) if callable(memo) else make_guided()
        # Prior là nhánh BỔ SUNG, không phải nhánh thay thế. Một matte mềm rộng có
        # thể nối các response yếu thành component lớn; nếu chỉ lấy guided, component đó
        # có thể bị cổng hình học loại và làm mất luôn sợi classic đã chắc chắn.
        if classic is None:
            probe = guided
        elif guided is None:
            probe = classic
        else:
            crop_classic, mask_classic, findings_classic = classic
            crop_guided, mask_guided, findings_guided = guided
            if crop_classic != crop_guided or mask_classic.shape != mask_guided.shape:
                # Cùng ảnh/face phải cùng lưới; fallback an toàn nếu hợp đồng bị phá.
                probe = classic
            else:
                findings = list(findings_classic)
                findings.extend(item for item in findings_guided if item not in findings)
                probe = (crop_classic,
                         np.maximum(mask_classic, mask_guided),
                         findings)
    if probe is None:
        return None, ()
    crop, soft_work, findings = probe
    if not expand:
        return None, tuple(findings)
    return _place(shape, crop, soft_work, scale), tuple(findings)


def detect(bgr: np.ndarray, face: Face, editable: np.ndarray,
           t: EngineTuning, mc, noi_khe: bool = False) -> tuple[np.ndarray, tuple[HairFinding, ...]]:
    """Mask tóc con của MỘT bản công thức — xem `_detect`. `noi_khe` = bản ≥ 8 (`FH_NOI_KHE`)."""
    return _detect(bgr, face, editable, t, mc, (noi_khe,))[0]


def detect_hai_ban(bgr: np.ndarray, face: Face, editable: np.ndarray, t: EngineTuning, mc):
    """(bản ≤ 7, bản ≥ 8) trong MỘT lượt: mọi bước chung (nhánh chính, black-hat, vùng cấm — ~130 ms ở mảnh 1600),
    riêng nhánh trán chạy hai lần (~10 ms). Người dùng: `analyzer` — head bản 8 thành sẵn cùng lúc `Session.warm`, nên
    ảnh bản 8 không trả thêm một lượt dò lúc kéo thanh đầu tiên."""
    return tuple(_detect(bgr, face, editable, t, mc, (False, True)))


def _detect(bgr: np.ndarray, face: Face, editable: np.ndarray, t: EngineTuning, mc,
            bans: tuple[bool, ...]) -> list[tuple[np.ndarray, tuple[HairFinding, ...]]]:
    """
    Trả mask tóc con float32 0..1 và danh sách thành phần — một cặp cho mỗi phần tử `bans` (cờ `noi_khe`).

    `editable` là hợp đồng bảo vệ dùng chung. Nhánh CHÍNH giữ nguyên hợp đồng cũ: đầu ra bị
    cổng này chặn tuyệt đối ở mắt, môi, lỗ mũi và ngoài vùng da.

    ĐÚNG MỘT nhánh mở rộng chạy ở đây: nhánh TRÁN (`_forehead_branch`) — sợi lẻ trên da thật mà
    parser gọi nhầm là background. Nó có bằng chứng riêng và vùng riêng, không nới bất kỳ ngưỡng
    nào của nhánh chính, và vùng của nó nằm hoàn toàn phía trên lông mày nên mắt/môi/mũi vẫn
    tuyệt đối an toàn.

    Nhánh NỀN không ở đây — xem ghi chú "VÌ SAO KHÔNG CÓ NHÁNH NỀN Ở ĐÂY" ở cuối hàm.
    """
    del t  # Giữ trong API để detector chia sẻ hợp đồng với các solver retouch khác.
    if bgr is None or not hasattr(bgr, "shape"):
        return [(np.zeros((1, 1), np.float32), ())] * len(bans)
    shape = tuple(bgr.shape[:2])
    empty = np.zeros(shape, np.float32)
    if bgr.size == 0 or np.asarray(editable).shape != shape:
        return [(empty, ())] * len(bans)

    crop = masks.crop_box(shape, face, pad=0.48)
    image_roi = _float_bgr(bgr[crop])
    edit_roi = np.asarray(editable[crop], np.float32)
    if image_roi.size == 0 or edit_roi.size == 0:
        return [(empty, ())] * len(bans)

    scale = WORK_IPD / max(float(face.ipd), 1.0)
    wh = (
        max(8, int(round(image_roi.shape[1] * scale))),
        max(8, int(round(image_roi.shape[0] * scale))),
    )
    interpolation = cv2.INTER_AREA if scale < 1.0 else cv2.INTER_CUBIC
    work = cv2.resize(image_roi, wh, interpolation=interpolation)
    # INTER_CUBIC có thể overshoot nhẹ ở đường đen rất mảnh; black-hat trên giá trị >1 sẽ làm
    # ngưỡng phụ thuộc khổ. Kẹp lại đúng miền ảnh trước khi đo quang học.
    work = np.clip(work, 0.0, 1.0)
    gate = _smooth_gate(cv2.resize(edit_roi, wh, interpolation=cv2.INTER_LINEAR))

    gray = cv2.cvtColor(work, cv2.COLOR_BGR2GRAY)
    kernel_size = _odd(WORK_IPD * 0.055)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE,
                                        (kernel_size, kernel_size))
    response = cv2.morphologyEx(gray, cv2.MORPH_BLACKHAT, kernel,
                                borderType=cv2.BORDER_REPLICATE)

    valid = gate > 0.25
    sample = response[valid]
    skin_visible = sample.size >= 64
    findings: list[HairFinding] = []
    roi_out = np.zeros(image_roi.shape[:2], np.float32)
    ket = None                  # [(roi_out, findings)] mỗi bản — nhánh trán điền; da không đủ thì mọi bản như nhau
    # MỘT lần suy luận segmenter cho cả ba nhánh của lời gọi này. `mc.bgr` là chính tấm ảnh
    # `bgr` ở mọi đường production (analyzer gọi `detect(mc.bgr, ...)`), nên field khớp crop.
    field = _field_for(mc, bgr, "crop")

    if skin_visible:
        median = float(np.median(sample))
        mad = float(np.median(np.abs(sample - median)))
        # Tóc đậm tạo black-hat rất rõ; nếp nhăn đối chứng chỉ đạt 0.145. Sàn 0.16 làm detector
        # bảo thủ: slider tự động thà bỏ sót một sợi quá nhạt còn hơn xoá nhầm cấu trúc da.
        threshold = max(0.16, median + 8.0 * max(mad, 1.0 / 1024.0))
        # Cho detector NHÌN xuyên qua lỗ mảnh mà face parser tạo đúng tại sợi tóc. Nếu chặn
        # candidate bằng `valid` ngay đây, đường bị cắt thành nhiều mảnh ngắn rồi rớt bộ lọc
        # chiều dài. Đầu ra vẫn bị `gate` chặn tuyệt đối ở dưới.
        support_radius = _odd(WORK_IPD * 0.030)
        support = cv2.dilate(
            valid.astype(np.uint8),
            cv2.getStructuringElement(cv2.MORPH_ELLIPSE,
                                      (support_radius, support_radius))) > 0
        feature_guard = _feature_exclusion(
            face, crop, image_roi.shape[:2], (wh[1], wh[0]))
        strong = (response >= threshold) & support
        candidate = strong.astype(np.uint8)
        candidate = cv2.morphologyEx(
            candidate, cv2.MORPH_CLOSE,
            cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))

        prior = _hair_prior(field, shape, crop, (wh[1], wh[0]))
        prior = cv2.GaussianBlur(
            prior, (_odd(WORK_IPD * 0.035), _odd(WORK_IPD * 0.035)), 0)

        count, labels, stats, _ = cv2.connectedComponentsWithStats(candidate, 8)
        accepted = np.zeros_like(candidate)
        centerline = np.zeros_like(candidate)
        # Auto cleanup chỉ nhận sợi đủ dài. Đoạn ngắn 0.12–0.40 IPD rất dễ lẫn với lông mày,
        # nếp gấp hoặc cạnh highlight và dao động theo nội suy preview/export. Chấm mụn ngắn đã
        # có detector riêng; detector tóc không được giành phần việc đó.
        min_length = WORK_IPD * 0.45
        max_width = WORK_IPD * 0.045

        for label in range(1, count):
            area = int(stats[label, cv2.CC_STAT_AREA])
            if area < 12:
                continue
            component = labels == label
            length, width, slenderness = _component_geometry(component)
            if length < min_length or width > max_width or slenderness < 5.0:
                continue

            # Một sợi nằm TRÊN da có da ở cả hai phía. Đường ranh chính giữa khối tóc và trán
            # chỉ có da một phía; vá nó sẽ bào lẹm hairline. Đo purity trên vành quanh
            # component, bỏ chính lõi tối mà face parser có quyền gọi là tóc.
            inner_r = _odd(WORK_IPD * 0.012)
            outer_r = _odd(WORK_IPD * 0.055)
            inner = cv2.dilate(
                component.astype(np.uint8),
                cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (inner_r, inner_r))) > 0
            outer = cv2.dilate(
                component.astype(np.uint8),
                cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (outer_r, outer_r))) > 0
            surround = outer & ~inner
            skin_both_sides = float((gate[surround] > 0.25).mean()) if surround.any() else 0.0
            if skin_both_sides < 0.68:
                continue

            strength = float(np.percentile(response[component], 75))
            prior_score = float(prior[component].mean()) if component.any() else 0.0
            # Prior chỉ cộng điểm; một sợi rõ vẫn được nhận nếu segmenter không thấy nó.
            confidence = float(np.clip(
                (strength - threshold) / max(0.18 - threshold, 0.04)
                + 0.20 * prior_score + 0.55, 0.0, 1.0))
            if confidence < 0.58:
                continue
            # Nhìn toàn bộ sợi trước, chỉ cắt vùng cấm ở ĐẦU RA. Nếu cắt candidate trước khi
            # nối component, một sợi tóc thật đi ngang mắt bị bẻ thành hai đoạn ngắn rồi rớt
            # min_length. Eyeliner/gọng kính sống trọn trong feature_guard nên sau bước này
            # không còn pixel.
            component_line = _longest_centerline(component)
            component_line &= (~feature_guard).astype(np.uint8)
            if cv2.countNonZero(component_line) < 3:
                continue
            accepted[component & ~feature_guard] = 1
            centerline |= component_line
            findings.append(HairFinding(
                area=area,
                length=length / WORK_IPD,
                width=width / WORK_IPD,
                confidence=confidence,
            ))

        if findings:
            # Thu về tim rồi dựng lại bề rộng cố định. Nếu dilate thẳng component, cùng một sợi
            # được resize từ preview và export có thể rộng lệch 20%; đó chính là kiểu bất biến
            # engine cấm.
            if not cv2.countNonZero(centerline):
                centerline = _skeleton(accepted)
            dilate_size = _odd(WORK_IPD * SKIN_PATCH_WIDTH)
            soft = cv2.dilate(
                centerline,
                cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (dilate_size, dilate_size)))
            soft = cv2.GaussianBlur(
                soft.astype(np.float32),
                (_odd(WORK_IPD * 0.010), _odd(WORK_IPD * 0.010)), 0)
            soft *= (~feature_guard).astype(np.float32)
            # Mask detection đã được feather; không nhân thêm độ dốc của skin alpha vì làm vậy
            # khiến cùng một sợi đổi biên theo posterior segmenter ở mỗi khổ. Cổng nhị phân vẫn
            # giữ bất biến an toàn bắt buộc: editable < .05 luôn bằng 0 tuyệt đối.
            soft = np.clip(soft * (gate > 0.0), 0.0, 1.0)

            roi_out = cv2.resize(soft, (image_roi.shape[1], image_roi.shape[0]),
                                 interpolation=cv2.INTER_LINEAR)
            # Chỉ chặn pixel bằng 0 TUYỆT ĐỐI (lõi anatomical guard), không dùng ngưỡng
            # posterior `.05` như bản đầu. Ngưỡng `.05` làm cùng một sợi nhận hai biên khác
            # nhau theo khổ segmenter; kiểm `> 0` chỉ dọn rò nội suy đúng trên lõi mắt/môi mà
            # không cắt soft skin.
            roi_out *= (edit_roi > 0.0).astype(np.float32)

        # ── Nhánh TRÁN: chạy trên cùng lưới, bằng chứng riêng, KHÔNG bị `editable` chặn ─────
        # vì chính parser sai ở đó (xem _forehead_branch). Vùng của nó nằm hoàn toàn phía trên
        # lông mày nên mắt/môi/lỗ mũi — các bất biến tuyệt đối — không thể bị đụng.
        fh = _forehead_branch(work, response, gate, prior, face, crop, image_roi.shape[:2], bans)
        ket = []
        for i, (soft_fh, fh_findings) in enumerate(fh):
            if i and fh[i] is fh[0]:
                ket.append(ket[0])               # hai bản như nhau ⇒ CÙNG đối tượng (analyzer nhận ra bằng `is`)
                continue
            r_ban, f_ban = roi_out, list(findings)
            if soft_fh is not None:
                fh_roi = cv2.resize(soft_fh, (image_roi.shape[1], image_roi.shape[0]),
                                    interpolation=cv2.INTER_LINEAR)
                r_ban = np.maximum(roi_out, np.clip(fh_roi, 0.0, 1.0))
                f_ban.extend(fh_findings)
            ket.append((r_ban, f_ban))
    if ket is None:
        ket = [(roi_out, findings)] * len(bans)
    ra = []
    for i, (r, f) in enumerate(ket):
        ra.append(ra[0] if i and ket[i] is ket[0] else _dat_vao(shape, crop, r, f))
    return ra


def _dat_vao(shape: tuple, crop: tuple[slice, slice], roi_out: np.ndarray,
             findings: list[HairFinding]) -> tuple[np.ndarray, tuple[HairFinding, ...]]:
    """Đặt mask mảnh cắt vào khung của `detect` (0 ngoài hộp) — phần đuôi chung của mọi bản."""
    out = np.zeros(shape, np.float32)
    out[crop] = np.clip(roi_out, 0.0, 1.0)

    # ── VÌ SAO KHÔNG CÓ NHÁNH NỀN Ở ĐÂY ────────────────────────────────────────────────────
    # Bản trước chạy nhánh nền cả ở đây (trên mảnh cắt) lẫn ở `background_frame` (trên khung), và
    # đó là một lỗi kiến trúc: CÙNG một sợi tóc bay bị hai mask khác nhau mô tả rồi hai phép vá
    # khác nhau sửa — Telea cho mask này, `backdrop_fill` cho mask kia. Hệ quả đo được:
    #
    #   · vá hai lần lên cùng pixel, và vệt nhoè do Telea hút màu tóc vẫn xuất hiện dù bản khung
    #     đã vá đúng;
    #   · mọi ngưỡng của nhánh nền phải nhân đôi thành hai "hồ sơ" theo cách vá, tức hai bộ số
    #     phải nuôi song song cho một hiện tượng;
    #   · mảnh cắt KHÔNG chuẩn hoá khổ dò (xem FRAME_DETECT_PX) nên chính nó là chỗ bất biến
    #     preview↔export bị rò: một sợi mờ nằm sát sàn chiều dài được nhận ở khổ 2x mà không được
    #     nhận ở khổ 1x, đo được IoU tụt còn 0.71.
    #
    # Nên nhánh nền sống ĐÚNG MỘT CHỖ: `background_frame`, ở tầng khung, nơi nó thấy trọn vùng
    # 1.9 IPD và có phép vá phù hợp với phông phẳng. `detect` giữ đúng phần thuộc về mảnh da:
    # sợi trên da và sợi trên trán.
    if not findings:
        return np.zeros(shape, np.float32), ()
    return np.ascontiguousarray(np.clip(out, 0.0, 1.0)), tuple(findings)


def _inpaint_float_delta(src: np.ndarray, hard: np.ndarray, radius: int) -> np.ndarray:
    """Inpaint lớp màu float mà không lượng tử hoá cả crop về 8 bit."""
    u8 = core.to_u8(src)
    fixed = cv2.inpaint(u8, hard, radius, cv2.INPAINT_TELEA)
    delta = (fixed.astype(np.float32) - u8.astype(np.float32)) * np.float32(1.0 / 255.0)
    return src + delta


def _inpaint_signed_detail(high: np.ndarray, hard: np.ndarray, radius: int) -> np.ndarray:
    """
    Vá residual có dấu bằng một mã hoá đối xứng.

    Không lấy thẳng ảnh uint8 đã giải mã cho toàn crop: chỉ pixel hard nhận giá trị mới, phần
    còn lại giữ nguyên residual float từng bit.
    """
    outside = hard == 0
    sample = np.abs(high[outside])
    bound = max(float(np.percentile(sample, 99.5)) * 1.25 if sample.size else 0.0,
                4.0 / 255.0)
    encoded = np.clip(high / (2.0 * bound) + 0.5, 0.0, 1.0)
    encoded_u8 = core.to_u8(encoded)
    fixed_u8 = cv2.inpaint(encoded_u8, hard, radius, cv2.INPAINT_TELEA)
    decoded = (fixed_u8.astype(np.float32) / 255.0 - 0.5) * (2.0 * bound)
    out = high.copy()
    out[hard > 0] = decoded[hard > 0]
    return out


def _backdrop_level(src: np.ndarray, radius: int) -> np.ndarray:
    """
    MỨC NỀN cục bộ: closing hình thái từng kênh.

    Closing (dilate rồi erode) xoá mọi cấu trúc TỐI nhỏ hơn kernel nhưng GIỮ NGUYÊN vị trí mép
    của khối tối lớn. Đúng hai thứ cần cho tóc bay trên phông: sợi bị xoá sạch, còn mép khối tóc
    ở lại đúng chỗ — nên một pixel cách khối tóc 2 px vẫn nhận màu PHÔNG, không phải màu tóc.
    """
    return cv2.morphologyEx(
        src, cv2.MORPH_CLOSE,
        cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (radius, radius)),
        borderType=cv2.BORDER_REPLICATE)


def gate_gray(frame: np.ndarray) -> np.ndarray:
    """
    TẤM XÁM của cổng `strand_gate` dựng từ một khung BGR (uint8 hoặc float 0..1): float32 một
    kênh, CHỈ-ĐỌC. Xám hoá MỘT lần cho cả tấm thay vì từng mảnh cắt của từng nét — phép xám là
    phép từng-pixel nên hai cách cho cùng giá trị, còn một lần thì rẻ hơn mọi nét cộng lại.

    Đây là phép DUY NHẤT biến «tấm chuẩn của nguồn» thành thứ cổng đọc: `pipeline.gate_canvas_at`
    (đường sản xuất) và `_gate_canvas` (người gọi trần) đều đi qua nó.
    """
    gray = cv2.cvtColor(_float_bgr(frame), cv2.COLOR_BGR2GRAY)
    gray.setflags(write=False)
    return gray


def _gate_canvas(bgr: np.ndarray,
                 source: "np.ndarray | None" = None) -> "tuple[np.ndarray, float, float]":
    """
    TẤM XÁM mà cổng `strand_gate` đọc, và thang (px người gọi / px tấm ấy) theo hai trục.

    ── `source` — TẤM CHUẨN CỦA NGUỒN (đường sản xuất, bản sửa chiều 19/09) ───────────────────
    `pipeline.gate_canvas_at(path)`: ảnh ĐỌC TỪ FILE ở `FRAME_DETECT_PX` bằng đúng
    `_load(path, FRAME_DETECT_PX, true_aspect=True)`, đã qua `gate_gray`. Có nó thì cổng KHÔNG đọc
    pixel nào của `bgr` — `bgr` chỉ còn cho biết khổ người gọi (thang sx, sy). Vì tấm ấy là hàm
    của FILE chứ không của khung người gọi, MỌI khổ — khổ xem 1600, 1601, 1680…2600 của màn Retina,
    bản xuất khổ gốc, bản xuất «Nhanh» — đọc ĐÚNG MỘT tấm, trùng từng bit.

    VÌ SAO KHÔNG ĐƯỢC DỰNG TỪ KHUNG NGƯỜI GỌI (lỗi của bản sáng 19/09, phản biện dựng lại được):
    dựng tấm chuẩn bằng cách thu khung người gọi về 1600 chỉ trùng tấm xem khi khung người gọi
    LÀ khung 1600 hoặc khung gốc. App xin khổ xem = max(w,h)×DPR làm tròn xuống bội 120, kẹp
    1600…2600, lật bit chẵn-lẻ sau `invalidateSessions` — tức trên máy Retina gần như KHÔNG BAO
    GIỜ là 1600. Khi ấy khổ xem bị thu HAI lần (gốc → uint8 khổ xem → 1600) còn bản xuất thu MỘT
    lần (gốc → 1600): hai tấm khác nhau; ở khổ 2160–2520 còn khác cả KHỔ (1057×1585 vs 1066×1598,
    vì `proxy_size` của một khung đã-thu-một-lần). Đo 19/09 trên bản trước khi sửa (3 ảnh
    chứng): IoU mức 0,08 / 0,5 của vùng
    qua cổng giữa khổ xem và bản xuất 0,875 / 0,847 ở 1600 nhưng 0,735 / 0,499 ở 1601 và
    0,745 / 0,559 ở 2400. Hai vật cùng mang một sự thật («tấm cổng đọc») ⇒ sửa bằng cách chỉ để
    MỘT vật mang nó: file nguồn.

    ── `source` None — NGƯỜI GỌI TRẦN (test, bench, `compare_quality`) ─────────────────────────
    Không có đường dẫn file thì dựng từ chính `bgr`: khung to hơn `FRAME_DETECT_PX` thu về
    `core.proxy_size(w, h, FRAME_DETECT_PX)` bằng INTER_AREA rồi LÀM TRÒN VỀ 1/255 (tấm xem của
    `Session` là uint8); khung nhỏ hơn thì đọc nguyên. Đúng cho khung gốc và khung 1600 (lệch tấm
    xem 61–72 trên 5,1 triệu giá trị, mỗi chỗ 1/255 — đo sáng 19/09), SAI cho mọi khổ khác như
    đoạn trên. Đường sản xuất (`Session`, `_render_full`, `hairrestore.mask_overlay`) LUÔN đưa
    `source`; bài `test_moi_duong_san_xuat_dua_tam_nguon_cho_cong` canh điều đó.
    """
    h, w = bgr.shape[:2]
    if source is None:
        if max(h, w) <= FRAME_DETECT_PX:
            return gate_gray(bgr), 1.0, 1.0
        wc, hc = core.proxy_size(w, h, FRAME_DETECT_PX)
        small = cv2.resize(np.asarray(bgr), (wc, hc), interpolation=cv2.INTER_AREA)
        if small.dtype != np.uint8:
            small = np.floor(np.clip(np.nan_to_num(small.astype(np.float32), nan=0.0),
                                     0.0, 1.0) * 255.0 + 0.5) / 255.0
        source = gate_gray(small)
    elif source.ndim == 3:
        source = gate_gray(source)
    hc, wc = source.shape[:2]
    return source, w / float(wc), h / float(hc)


def _area_axis(a: np.ndarray, axis: int, start: float, pitch: float, n: int) -> np.ndarray:
    """
    Trung bình DIỆN TÍCH đúng từng phần pixel theo một trục: phần tử k của kết quả = trung bình
    của `a` (hằng số trên mỗi ô, ô m phủ [m, m+1)) trên đoạn [start + k·pitch, start + (k+1)·pitch).

    Tích phân tích luỹ của một hàm hằng-từng-ô là hàm TUYẾN TÍNH từng đoạn, nên nội suy tuyến
    tính của `cumsum` tại một mép phân số cho ĐÚNG diện tích — không xấp xỉ. Đây là thứ
    `cv2.resize(INTER_AREA)` làm, trừ một điều: gốc và bước ở đây là SỐ THỰC do người gọi đặt,
    còn `cv2.resize` tự suy bước từ hai khổ nguyên và luôn đặt gốc ở pixel 0 của mảng vào.
    """
    a = np.moveaxis(np.asarray(a, np.float64), axis, 0)
    size = a.shape[0]
    cum = np.zeros((size + 1,) + a.shape[1:], np.float64)
    np.cumsum(a, axis=0, out=cum[1:])
    edge = np.clip(start + pitch * np.arange(n + 1, dtype=np.float64), 0.0, float(size))
    i = np.minimum(np.floor(edge).astype(np.int64), size - 1)
    shape = (-1,) + (1,) * (a.ndim - 1)
    at = cum[i] + (edge - i).reshape(shape) * (cum[i + 1] - cum[i])
    width = np.maximum(np.diff(edge), 1e-12).reshape(shape)
    return np.moveaxis((at[1:] - at[:-1]) / width, 0, axis)


def _area_linear_axis(a: np.ndarray, axis: int, start: float, pitch: float, n: int) -> np.ndarray:
    """
    Trung bình DIỆN TÍCH của NỘI SUY TUYẾN TÍNH theo một trục: mẫu `a[k]` nằm ở tâm ô, toạ độ
    k + ½ (ô k phủ [k, k+1)); giữa hai tâm là đường thẳng, ngoài hai đầu giữ mép. Phần tử j của
    kết quả = trung bình của hàm ấy trên [start + j·pitch, start + (j+1)·pitch).

    Đây là nửa CHIỀU VỀ của mô hình lấy mẫu trong `strand_gate`: cổng là MỘT trường liên tục
    (song tuyến qua các tâm ô lưới), và mỗi khổ người gọi nhận trung bình của trường ấy trên
    diện tích TỪNG pixel của mình — nên bản xuất 45 MP thu về 1600 bằng INTER_AREA ra đúng cái
    khổ xem đã nhận. Lấy mẫu điểm tại tâm pixel (song tuyến thường) thì hai khổ lệch nhau ở
    mọi chỗ trường cong trong một pixel khổ xem — đo 19/09: IoU mức 0,5 thấp hơn 0,04 (xem
    docstring `strand_gate`). Tích phân của hàm tuyến tính từng đoạn là bậc hai từng đoạn, nên
    công thức dưới là ĐÚNG, không xấp xỉ.
    """
    a = np.moveaxis(np.asarray(a, np.float64), axis, 0)
    pad = 3
    v = np.concatenate([np.repeat(a[:1], pad, axis=0), a, np.repeat(a[-1:], pad, axis=0)], axis=0)
    size = v.shape[0]                                 # nút j ở toạ độ j − pad + ½
    cum = np.zeros((size,) + a.shape[1:], np.float64)
    np.cumsum(0.5 * (v[1:] + v[:-1]), axis=0, out=cum[1:])
    shape = (-1,) + (1,) * (a.ndim - 1)
    t = np.clip(start + pitch * np.arange(n + 1, dtype=np.float64) + pad - 0.5, 0.0, size - 1.0)
    j = np.minimum(np.floor(t).astype(np.int64), size - 2)
    u = (t - j).reshape(shape)
    at = cum[j] + u * v[j] + 0.5 * u * u * (v[j + 1] - v[j])
    width = np.diff(t)
    out = (at[1:] - at[:-1]) / np.maximum(width, 1e-12).reshape(shape)
    # Ô nằm TRỌN ngoài vùng có nút (không xảy ra với hộp của `strand_gate`, đề phòng): giá trị
    # mép gần nhất thay vì 0 của phép chia.
    lot = width <= 1e-12
    if lot.any():
        near = np.where(t[1:] <= 0.0, 0, size - 1)
        out[lot] = v[near[lot]]
    return np.moveaxis(out, 0, axis)


def strand_gate(bgr: np.ndarray, ipd: float,
                box: "tuple[slice, slice] | None" = None,
                faces: "Sequence[Face] | None" = None,
                *, canvas: "tuple[np.ndarray, float, float] | None" = None) -> np.ndarray:
    """
    «Ở đây có một SỢI không» — cổng 0..1 cho phần mask mà NGƯỜI DÙNG tô thêm (HAIR-01, 18/09).

    Trả về mảng cỡ đúng cửa sổ `box` (None = cả `bgr`). 1.0 = có vật mảnh đáng vá; 0.0 = khối
    đặc, mặt phẳng trơn, hoặc vùng cấm mắt/mày/môi/mũi — tô lên đó thì KHÔNG vá gì. Vì sao cần
    và vì sao là phép đo này: xem khối ghi chú ở `ADD_LINE_KERNEL` phía trên. `canvas` = kết quả
    `_gate_canvas(bgr, source)` dựng sẵn (tấm XÁM + thang) — `user_edits` dựng MỘT lần cho mọi
    nét; None = tự dựng từ chính `bgr` (người gọi trần, chỉ đúng ở khung 1600 hoặc khung gốc).

    ── MÔ HÌNH LẤY MẪU: MỘT LƯỚI CHUẨN, NEO THEO KHUNG, KHÔNG THEO HỘP NÉT (lane HAIR, 19/09) ──
    Câu hỏi của cổng được đặt trên lưới `WORK_IPD`, nên nó chỉ bất biến khổ khi HAI khổ đọc
    ĐÚNG CÙNG những mẫu. Bản 18/09 không làm được điều đó ở hai chỗ, và đây là cách chữa cả hai:

      1. NGUỒN — bản cũ thu ROI của người gọi thẳng về lưới (hai lần `cv2.resize`), nên khổ xem
         đọc tấm uint8 1598 px còn bản xuất đọc tấm 45 MP qua một chuỗi thu khác. Nay MỌI khổ
         đọc MỘT tấm của FILE: `pipeline.gate_canvas_at(path)` = xám của tấm xem 1600 mà
         `Session` dựng, trùng từng bit (xem `_gate_canvas`). Bản sáng 19/09 dựng tấm ấy từ
         khung NGƯỜI GỌI — chỉ đúng khi khổ xem là 1600, trong khi màn Retina xin 1601,
         1680…2600; phản biện chiều 19/09 dựng lại được, và đó là lý do tấm nay là của file.
      2. PHA và BƯỚC — bản cũ cắt ROI ở biên pixel NGUYÊN của khổ người gọi rồi để
         `cv2.resize` suy bước từ hai khổ đã làm tròn, nên lưới hai bên lệch nhau tới nửa ô và
         bước lệch theo phần làm tròn. Nay lưới là MỘT lưới của cả khung: ô m phủ
         [m·pc, (m+1)·pc) trên tấm chuẩn, bước SỐ THỰC pc = IPD_tấm-chuẩn / `WORK_IPD`, gốc ở
         góc khung. Hộp nét chỉ CHỌN những ô nào được đọc (mọi ô chạm hộp), không dời lưới. Thu
         bằng trung bình DIỆN TÍCH chính xác (`_area_axis`), phóng (mặt nhỏ, pc < 1) bằng
         INTER_CUBIC tại đúng tâm ô — cùng hai bộ lọc bản cũ đã chọn, chỉ khác là gốc/bước nay
         là số thực đúng.
    Ở đường sản xuất (`pipeline.faces_at` dò MỘT lần rồi thu phóng; tấm của file) IPD đổi về tấm
    chuẩn của khổ xem và bản xuất trùng nhau, nên MỌI khổ dựng ĐÚNG một lưới và đọc ĐÚNG một
    tấm ⇒ cùng một cổng trên lưới. ĐÃ THỬ và KHÔNG lấy: neo lưới ở tâm TỪNG nét thay vì góc khung (để lưới khỏi «trôi»
    khi hai khổ dò mặt riêng, IPD lệch tới 1,2 %). Đo 19/09: đường sản xuất 0,918 vs 0,908
    (trung bình IoU mức 0,08, 18 nét) — ngang nhau trong nhiễu; đường dò-riêng thì cả hai
    đều ở mức nhiễu của bản cũ. Không mua được gì mà phải đổi hợp đồng `add_gate` ⇒ bỏ.
    Trả cổng về khổ người gọi là trung bình DIỆN TÍCH của MỘT trường song tuyến trên từng pixel
    (`_area_linear_axis`) — mọi khổ lấy mẫu CÙNG một trường liên tục theo cùng một phép, nên
    bản xuất chiếu về khổ xem bằng INTER_AREA ra đúng cái khổ xem đã nhận.

    SỐ ĐO 19/09 — bàn `engine/bench/do_cong_soi_bat_bien.py` (chạy lại được); «bản cũ» = mã trước
    khi sửa cổng; bảng dưới chép nguyên từ biên nhận của lượt đo. Khổ xem của `Session` (1598) ↔ bản
    xuất khổ gốc (8192), đường sản xuất (`faces_at`), MỘT nét tỉ lệ, vùng tô thêm đã qua cổng chiếu
    về khổ xem bằng INTER_AREA. CÙNG hai mức cho cả vùng qua cổng lẫn đối chứng hình học — lượt đo
    cũ đặt 0,08 của cổng cạnh 0,5 của hình học, hai thước khác nhau:

        ca                                 mức 0,08  CŨ → MỚI        mức 0,5  CŨ → MỚI
        BCPP_03062026 trán (0,18 IPD)       0,290 → 0,756           6/0 px → 0/0 px (không đo được)
        demo_train_8 khối (0,30 IPD)        0,634 → 0,937           0,220 → 0,771
        demo_train_49 khối (0,30 IPD)       0,782 → 0,932           0,801 → 0,924
        4 ảnh thêm, 16 nét — trung vị       0,734 → 0,957 (15/15↑)  0,497 → 0,922 (10/12↑)
        nét có số ở CẢ HAI bản (18 / 14) —
          trung bình · thấp nhất            0,679 · 0,290 → 0,923 · 0,618   0,495 · 0 → 0,821 · 0
        đối chứng hình học (vòng cọ chưa qua cổng), cả hai mức: 0,966 … 0,990
        RIÊNG cổng (chưa nhân vòng cọ), 18 nét: trung bình 0,711 → 0,973 (0,08) · 0,544 → 0,945
        (0,5); thấp nhất 0,376 → 0,806 · 0 → 0,837 (`05_cong_don_sanxuat.json`).

    VÌ SAO CẦN ĐỦ CẢ BA BƯỚC (A/B có khoá, cùng bàn, trung bình trên mọi nét có số — 18 / 15 —
    mức 0,08 / 0,5): lưới đúng pha nhưng đọc THẲNG khung gốc 0,621 / 0,373 — TỆ HƠN bản cũ
    0,679 / 0,462, vì cổng nhạy tới mức một lớp mờ 1 px khổ xem cộng làm tròn uint8 đã đủ lật
    quyết định; thêm tấm chuẩn (chưa làm tròn) 0,886 / 0,730; làm tròn 1/255 0,908 / 0,789; trả
    về bằng trung bình diện tích thay song tuyến điểm 0,923 / 0,833. Thứ quyết định là NGUỒN
    TRÙNG BIT; pha đúng chỉ có ích khi nguồn đã trùng (`02_bien_the.json`).

    PHẦN CÒN LỆCH nay nằm ở HÌNH HỌC NÉT (`healing._stroke_mask`), không ở cổng: khổ xem vẽ nét
    dày hơn bề rộng đúng 1,5–2,8 px (làm tròn `thickness` + mép AA) còn bản xuất chỉ dư 0,3–0,5 px
    khổ xem, nên sợi nằm ngay mép vòng cọ có ở khổ xem mà không có ở bản xuất (ca tệ nhất,
    BCPP_09072026 trán: 150 vs 96 px, trong khi RIÊNG cổng hai bên trùng 0,967). Hàm ấy là của
    MỌI cây cọ — không sửa ở đây.

    Đường KHÔNG phải sản xuất — mỗi khổ TỰ dò mặt (IPD lệch tới 1,2 %, landmark lệch 1–2 px):
    trung bình theo cặp 0,678 → 0,644 (0,08, 18 nét) · 0,409 → 0,438 (0,5, 15 nét) — nhiễu. Hai khổ khi ấy
    không cùng một lưới, nên không mô hình lấy mẫu nào cứu được; `faces_at` là thứ cứu.

    ĐỘ NHẠY PHA còn lại ở CHÍNH một khổ (dời gốc lưới ¼–¾ ô, `08_do_nhay_pha.json`, khổ xem 1600):
    ca khối tóc đứng vững (5 056–5 178 px ở mức 0,08), ca da trán sát sàn thì không (38–128 px).
    Tức «trán 129 px» của 18/09 là MỘT lần rút thăm pha; bản này rút 48 — và nay khổ xem với bản
    xuất rút CÙNG một lá. Làm cổng hết nhạy pha (lấy trung bình nhiều pha) là việc khác, tốn ×K.

    MỌI KHỔ XEM APP XIN (19/09 chiều, sau khi tấm cổng thành tấm của FILE) — cùng bàn, cùng 7 ảnh /
    18 nét, nét TỈ LỆ lưu một lần (như app), bản xuất khổ gốc, 20 khổ xem 1600/1601/1680/…/2601
    trung bình theo cặp mức 0,08 · 0,5:

        khổ xem                        bản cũ            bản sáng 19/09    bản này
        1600 (đối chứng)               0,679 · 0,495     0,923 · 0,821     0,923 · 0,821
        1601 (sau invalidateSessions)  0,657 · 0,430     0,674 · 0,430     0,925 · 0,822
        1680…2601 (18 khổ Retina)      0,599–0,699 ·     0,677–0,826 ·     0,926–0,965 ·
                                       0,403–0,484       0,405–0,618       0,818–0,876
        đối chứng hình học (vòng cọ chưa qua cổng), mọi khổ: 0,966–0,990

    Ở MỖI khổ, 18/18 nét tốt hơn bản cũ ở mức 0,08. Bản xuất «Nhanh» (3000/4000) với khổ xem
    1600/1601/2400: 0,932–0,972 · 0,853–0,886 (bản sáng 0,712–0,862 · 0,469–0,744). Ở 1600 bản
    này và bản sáng TRÙNG từng số — khung phiên LÀ tấm chuẩn, tức bản sửa không đổi gì ở khổ đã đúng.

    Hệ quả phải nói cho người dùng: lớp phủ đỏ ở khổ xem — ở BẤT KỲ khổ nào app xin — và vùng bản
    xuất thật sự vá nay là CÙNG một quyết định của cổng; phần còn lệch là mép vòng cọ, ghi ở
    trên, không giấu.

    SÀN `FRAME_MIN_IPD` — ĐÃ THỬ VÀ BÁC BỎ Ở HÀM NÀY (đo 18/09 trên mô hình lấy mẫu cũ). Nhánh
    nền IM khi khung dưới sàn, nên đề xuất tự nhiên là cổng cũng đừng phóng lên mà đo tại chỗ.
    Đo mới thấy ngược: khung nháp 600 px so với khổ xem 1600, vùng tô thêm đã qua cổng, IoU ở
    mức 0,08 —

        ảnh              IPD nháp   KẸP (đo tại chỗ)   PHÓNG (đang dùng)   px mốc/KẸP/PHÓNG
        BCPP               124,0        0,505               0,679           858 / 1 105 / 897
        demo_train_8        73,0        0,184               0,500         4 134 / 1 327 / 5 163
        demo_train_49       82,8        0,280               0,416         5 002 / 4 994 / 5 794

    Lý do hiểu được sau khi thấy số: đo tại chỗ giữ được ảnh SẮC nhưng kernel `ADD_LINE_KERNEL`
    khi ấy không còn là 0,055 IPD nữa (mặt nhỏ ⇒ kernel hoá ra dày hơn theo IPD), tức cổng trả
    lời một CÂU KHÁC. Phóng lên thì ảnh có nội suy nhưng câu hỏi giữ nguyên. Với một phép đo
    «vật này có mảnh không» thì giữ đúng câu hỏi thắng. Nên ở đây KHÔNG kẹp — khác nhánh nền,
    và khác chỗ ấy là có lý do đo được, không phải quên. Lưới mới giữ đúng lựa chọn ấy (pc < 1
    ⇒ phóng bằng INTER_CUBIC), chỉ đặt gốc/bước cho đúng.

    ── VÙNG CẤM MẮT/MÀY/MÔI/MŨI ──────────────────────────────────────────────────────────────
    `faces` (toạ độ CÙNG hệ với `bgr`) bật `_feature_exclusion` — ĐÚNG hàm mà nhánh dò tự động
    dùng, chỉ khác khoảng nới (`ADD_FEATURE_GROW`), không phải một bản sao. Audit HAIR-01 đòi
    «preserve eyebrows/lashes»; đo 18/09 trên BCPP @1600 cho thấy bản đầu vi phạm thẳng: bốn nét
    0.10 IPD quét dọc chân mày mở cổng ở 3 861 px và engine đổi 3 071 px TRONG hình bao mắt+mày,
    đỉnh 74,8/255 — cọ ăn mất chân mày. Có guard: 0 px. Lông mày/mi/eyeliner/gọng kính ĐỀU là
    vật mảnh, nên vế «có đường không» không bao giờ phân biệt được chúng với tóc con; thứ phân
    biệt được là giải phẫu, và nó đã có sẵn trong file này. Landmark chiếu vào lưới bằng CÙNG
    phép chiếu của lưới (`to_work`), không bằng tỉ lệ work/roi của bản cũ.
    Chỉ vế TÔ THÊM bị chặn — vế TÔ BỚT («giữ sợi này») phải luôn được nghe, xem `user_edits`.
    """
    h, w = bgr.shape[:2]
    ys, xs = (slice(0, h), slice(0, w)) if box is None else box
    y0, y1, _ = ys.indices(h)
    x0, x1, _ = xs.indices(w)
    rh, rw = max(0, y1 - y0), max(0, x1 - x0)
    if rh == 0 or rw == 0:
        return np.zeros((rh, rw), np.float32)
    can, sx, sy = _gate_canvas(bgr) if canvas is None else canvas
    hc, wc = can.shape[:2]
    # BƯỚC của lưới trên tấm chuẩn. IPD đổi sang tấm chuẩn theo CẠNH DÀI — đúng quy ước của
    # `pipeline.faces_at` (k = cạnh dài đích / cạnh dài đã dò).
    ipd_c = max(float(ipd) * max(hc, wc) / float(max(h, w)), 1.0)
    pc = ipd_c / WORK_IPD
    px, py = pc * sx, pc * sy                        # px người gọi / ô lưới
    # Ô lưới NÀO được đọc: mọi ô chạm hộp, chỉ những ô nằm TRỌN trong tấm chuẩn. Ô m phủ
    # [m·pc, (m+1)·pc) — MỘT lưới cho cả khung, gốc ở góc khung; `ex`/`ey` = mép TRÁI/TRÊN của
    # ô đầu tiên (toạ độ tấm chuẩn), `lat` = số ô (dòng, cột).
    m0 = max(0, int(np.floor(x0 / px)))
    m1 = min(int(np.floor(wc / pc + 1e-9)), int(np.ceil(x1 / px)))
    n0 = max(0, int(np.floor(y0 / py)))
    n1 = min(int(np.floor(hc / pc + 1e-9)), int(np.ceil(y1 / py)))
    if m1 <= m0 or n1 <= n0:
        return np.zeros((rh, rw), np.float32)
    ex, ey = m0 * pc, n0 * pc
    lat = (n1 - n0, m1 - m0)
    # XÁM TRƯỚC, lấy mẫu SAU: cả hai phép đều tuyến tính nên thứ tự không đổi kết quả (ngoài làm
    # tròn float), còn lấy mẫu MỘT kênh thay vì ba thì rẻ đi ba lần — cổng chạy lại cho MỌI nét
    # ở MỖI lượt dựng khung xem. Tấm đã xám sẵn (`gate_gray`, một lần cho cả tấm).
    if pc >= 1.0:
        c0 = max(0, int(np.floor(ex)))
        c1 = min(wc, int(np.ceil(ex + lat[1] * pc)))
        r0 = max(0, int(np.floor(ey)))
        r1 = min(hc, int(np.ceil(ey + lat[0] * pc)))
        patch = can[r0:r1, c0:c1]
        gray = _area_axis(_area_axis(patch, 1, ex - c0, pc, lat[1]),
                          0, ey - r0, pc, lat[0]).astype(np.float32)
    else:
        # PHÓNG (mặt nhỏ hơn `WORK_IPD` trên tấm chuẩn): lấy mẫu INTER_CUBIC tại ĐÚNG tâm ô,
        # đọc dư 2 px quanh cửa sổ cho đủ chân kernel bậc ba.
        c0 = max(0, int(np.floor(ex)) - 2)
        c1 = min(wc, int(np.ceil(ex + lat[1] * pc)) + 2)
        r0 = max(0, int(np.floor(ey)) - 2)
        r1 = min(hc, int(np.ceil(ey + lat[0] * pc)) + 2)
        patch = np.ascontiguousarray(can[r0:r1, c0:c1])
        m = np.array([[pc, 0.0, ex + 0.5 * pc - c0 - 0.5],
                      [0.0, pc, ey + 0.5 * pc - r0 - 0.5]], np.float64)
        gray = cv2.warpAffine(patch, m, (lat[1], lat[0]),
                              flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP,
                              borderMode=cv2.BORDER_REPLICATE)
    gray = np.clip(gray, 0.0, 1.0)
    k = cv2.getStructuringElement(
        cv2.MORPH_ELLIPSE, (_odd(WORK_IPD * ADD_LINE_KERNEL),) * 2)
    # HAI CỰC TÍNH: black-hat bắt đường TỐI (tóc sẫm trên da/phông sáng), top-hat bắt đường
    # SÁNG (tóc vàng/bạc trên phông tối — điểm mù 95,5 % của nhánh dò chính, KHO-DO §2.1).
    resp = np.maximum(
        cv2.morphologyEx(gray, cv2.MORPH_BLACKHAT, k, borderType=cv2.BORDER_REPLICATE),
        cv2.morphologyEx(gray, cv2.MORPH_TOPHAT, k, borderType=cv2.BORDER_REPLICATE))
    med = float(np.median(resp))
    mad = float(np.median(np.abs(resp - med)))
    thr = max(ADD_LINE_FLOOR, med + ADD_MAD_K * mad)
    g = np.clip((resp - thr) / max((ADD_LINE_FULL_X - 1.0) * thr, 1e-6), 0.0, 1.0)
    grow = _odd(WORK_IPD * ADD_LINE_GROW)
    g = cv2.dilate(g, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (grow, grow)))
    # VẾ MẬT ĐỘ — «đường ấy có đứng một mình không». Xem `ADD_DENSITY_ZERO`: một mình vế đáp
    # ứng không chặn nổi khối tóc vì mái tóc làm bằng đường. Đo trên chính lưới WORK, bán kính
    # và ngưỡng mượn nguyên của nhánh nền.
    dr = _odd(WORK_IPD * ADD_DENSITY_RADIUS)
    density = cv2.blur((resp > thr).astype(np.float32), (dr, dr))
    g *= np.clip((ADD_DENSITY_ZERO - density) / max(0.5 * ADD_DENSITY_ZERO, 1e-6), 0.0, 1.0)
    # VÙNG CẤM giải phẫu — hợp của MỌI khuôn mặt, không chỉ mặt thứ nhất: thang IPD thì phải
    # chọn một (xem `user_edits`), nhưng guard là phép HỢP nên ảnh hai người không có ai bị bỏ
    # rơi. Landmark (quy ước DIỆN TÍCH: x = tỉ lệ × khổ) → toạ độ TÂM ô: (x/sx − ex)/pc − ½.
    if faces:
        def to_work(p: np.ndarray) -> np.ndarray:
            q = np.empty_like(p)
            q[:, 0] = (p[:, 0] / sx - ex) / pc - 0.5
            q[:, 1] = (p[:, 1] / sy - ey) / pc - 0.5
            return q

        for f in faces:
            g *= (~_feature_exclusion(f, (ys, xs), (rh, rw), lat, ADD_FEATURE_GROW,
                                      to_work=to_work)).astype(np.float32)
    # VỀ KHỔ NGƯỜI GỌI: pixel i của hộp phủ [x0 + i, x0 + i + 1) (quy ước diện tích), tức đoạn
    # [(x0 + i)/sx − ex, …)/pc trên lưới. Mỗi pixel nhận trung bình của CÙNG một trường song
    # tuyến trên diện tích của chính nó (`_area_linear_axis`); ra ngoài lưới thì giữ mép.
    out = _area_linear_axis(_area_linear_axis(g, 1, (x0 / sx - ex) / pc, 1.0 / px, rw),
                            0, (y0 / sy - ey) / pc, 1.0 / py, rh)
    return np.clip(out, 0.0, 1.0).astype(np.float32)


def user_edits(shape: "tuple[int, int]", local, ipd: float,
               bgr: np.ndarray,
               faces: "Sequence[Face] | None" = None,
               *, source_canvas: "Callable[[], np.ndarray] | None" = None
               ) -> "localmask.OrderedEdits | None":
    """
    Dãy nét SỬA MASK tóc con của người dùng, ĐÃ qua cổng «ở đây có sợi không» (HAIR-01, 18/09).

    MỘT hàm cho cả ba nơi cầm mask tóc con — hai nhánh của `pipeline.apply` và lớp «stray» của
    `hairrestore.mask_overlay`. Ai cũng gọi đúng nó thì cái người dùng NHÌN THẤY trên lớp phủ
    bằng đúng cái engine VÁ; dựng lại công thức ở nơi thứ hai là đẻ ra «hai vật cùng mang một
    sự thật», và lần này cái giá là lớp phủ hứa một đằng bản xuất làm một nẻo.

    `bgr` phải là tấm CHƯA qua Color/Tone (cùng nguồn mà detector đọc) và `ipd` là IPD của
    khuôn mặt THỨ NHẤT ở khổ ấy: mask nét là của CẢ KHUNG, không của một khuôn mặt, nên cổng
    cũng phải có đúng một thang. Ảnh hai người khác cỡ mặt ⇒ thang lấy theo người thứ nhất; sai
    số ấy nhỏ hơn nhiều so với việc hai nhánh dùng hai thang khác nhau.

    `faces` (CÙNG hệ toạ độ với `bgr`, thường là chính danh sách mà `ipd` lấy ra) bật vùng cấm
    mắt/mày/môi/mũi cho vế TÔ THÊM — xem `strand_gate`. Vế TÔ BỚT KHÔNG bị chặn gì cả, và đó là
    một quyết định chứ không phải một chỗ quên: «giữ sợi này» là người dùng bảo engine ĐỪNG sửa,
    một lệnh chỉ có thể làm ảnh GIỐNG bản gốc hơn. Chặn nó thì cọ mất luôn đường lùi.

    `source_canvas` — hàm không đối số trả TẤM CHUẨN CỦA NGUỒN (`pipeline.gate_canvas_at`, xem
    `_gate_canvas`). ĐƯỜNG SẢN XUẤT PHẢI ĐƯA: đó là thứ duy nhất làm khổ xem ở MỌI cỡ màn hình và
    bản xuất đọc cùng một tấm. None = người gọi trần (test, bench): tấm dựng từ chính `bgr`, chỉ
    đúng khi `bgr` là khung 1600 hoặc khung gốc.

    Tấm chuẩn của cổng dựng LƯỜI, MỘT lần cho mọi nét của lượt này, và chỉ khi có nét tô thêm —
    nét tô bớt không đọc ảnh, và một lượt không có nét tô thêm thì `source_canvas` không bị gọi.
    """
    tam: list = []

    def gate(box):
        if not tam:
            tam.append(_gate_canvas(bgr, source_canvas() if source_canvas is not None else None))
        return strand_gate(bgr, ipd, box, faces, canvas=tam[0])

    return localmask.build_edits(
        shape, localmask.strokes_for(local, localmask.CLEANUP_GROUP), localmask.CLEANUP_FEATHER,
        add_gate=gate)


def remove(bgr: np.ndarray, face: Face, amount: float, mask: np.ndarray,
           *, backdrop_fill: bool = False) -> np.ndarray:
    """
    Vá tóc con ở hai dải tần, chỉ trong mask detector.

    Lớp low mang màu/độ sáng của sợi; lớp high mang lỗ chân lông và chi tiết nhỏ. Vá cả hai
    riêng rẽ cho phép lấy màu da lân cận mà vẫn tái tạo được residual có dấu, thay vì để lại
    một đường mịn phẳng như inpaint RGB trực tiếp.

    `backdrop_fill` đổi CÁCH lấy màu cho lớp low, và chỉ dành cho mask nằm trên PHÔNG PHẲNG
    (nhánh nền — xem `background_frame`). Telea lấy màu lân cận, nên sợi bay có gốc chạm khối tóc
    bị tô bằng chính màu tóc và để lại vệt nâu nhoè trên phông; đo được độ lệch p95 tới 20.6 L ở
    demo_train_49. Trên phông phẳng thì không cần suy đoán màu: mức nền cục bộ ĐO ĐƯỢC bằng
    closing, và closing giữ mép khối tóc nên không có gì để hút sang. Lớp high vẫn đi đường
    residual có dấu như cũ — nó là chi tiết trung bình 0, không mang màu tóc, và giữ nó là cách
    hạt phim/nhiễu cảm biến không biến mất thành một vũng phẳng.

    Trên DA thì Telea vẫn đúng hơn và không được đổi: da có gradient khối (má, sống mũi) mà
    closing sẽ làm phẳng.
    """
    strength = core.norm(amount)
    if strength <= 0.0:
        return bgr.copy()
    if bgr is None or bgr.size == 0:
        return bgr.copy()
    soft_full = np.asarray(mask, np.float32)
    if soft_full.shape != bgr.shape[:2] or float(soft_full.max(initial=0.0)) <= 0.0:
        return bgr.copy()

    active = soft_full > 0.005
    yy, xx = np.nonzero(active)
    if len(xx) == 0:
        return bgr.copy()

    pad = max(5, int(round(face.ipd * 0.08)))
    h, w = bgr.shape[:2]
    x0 = max(0, int(xx.min()) - pad)
    x1 = min(w, int(xx.max()) + pad + 1)
    y0 = max(0, int(yy.min()) - pad)
    y1 = min(h, int(yy.max()) + pad + 1)
    sl = (slice(y0, y1), slice(x0, x1))

    src = _float_bgr(bgr[sl])
    soft = np.clip(soft_full[sl], 0.0, 1.0)
    hard = (soft > 0.08).astype(np.uint8)
    if not cv2.countNonZero(hard):
        return bgr.copy()

    # Nới hard một pixel theo thang IPD để Telea không lấy mẫu đúng mép tối của sợi.
    expand = _odd(face.ipd * 0.008)
    hard = cv2.dilate(
        hard, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (expand, expand)))
    sigma = max(0.8, float(face.ipd) * 0.020)
    low = cv2.GaussianBlur(src, (0, 0), sigma,
                           borderType=cv2.BORDER_REPLICATE)
    high = src - low
    radius = max(3, int(round(face.ipd * SKIN_TELEA_RADIUS)))

    if backdrop_fill:
        # Kernel closing phải LỚN HƠN chính vũng tối cần xoá, nếu không sợi còn lại một vệt mờ.
        # Bề rộng vũng = bề rộng mask + hai lần sigma của phép tách dải tần (sợi trong lớp low đã
        # bị làm loe ra bằng đúng sigma đó). Đo bằng distance transform của mask thay vì đoán,
        # nên một chùm sợi dày cũng tự được kernel rộng hơn.
        spread = float(cv2.distanceTransform(hard, cv2.DIST_L2, 3).max())
        # Trần 0.10 IPD: closing với kernel quá lớn thì mép khối tóc BỊ ĂN (dilate nong phông
        # vào trong khối xa hơn erode kéo lại được), và mask nằm sát mép sẽ nhận màu sáng của
        # phông thay vì màu tóc — hiện thành viền trắng dọc rìa tóc.
        close_r = _odd(min(2.0 * spread + 2.0 * sigma + 3.0, face.ipd * 0.10))
        level = _backdrop_level(low, close_r)
        # ── SỢI SÁNG (van 1, 24/08): closing là phép MỞ RỘNG (closing(f) ≥ f, bằng đúng f tại
        # đỉnh sáng) nên tại một sợi SÁNG `level` vẫn là chính sợi — vá thành no-op và sợi
        # không bao giờ biến mất. Mức nền cho pixel sáng phải đến từ OPENING: xoá đường sáng
        # nhỏ hơn kernel, giữ mép khối (gương của lập luận `_backdrop_level`). Nhận diện từng
        # pixel bằng hai phép thử CÓ BIÊN, để mọi mask thuần sợi tối đi nguyên đường cũ TỪNG
        # BIT (đối chứng âm 25/08: sha dt7@100 trước/sau trùng khít):
        #   · closing gần như không nâng pixel (lift < BG_FLOOR/2) — phép vá tối vô dụng ở đây;
        #   · opening hạ pixel ít nhất sàn dò (drop ≥ BG_FLOOR) — đúng nghĩa một ĐƯỜNG sáng.
        luma_low = cv2.cvtColor(low, cv2.COLOR_BGR2GRAY)
        lift = cv2.cvtColor(level, cv2.COLOR_BGR2GRAY) - luma_low
        bright_sel = (hard > 0) & (lift < 0.5 * BG_FLOOR)
        level_o = None
        if bool(np.any(bright_sel)):
            level_o = cv2.morphologyEx(
                low, cv2.MORPH_OPEN,
                cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (close_r, close_r)),
                borderType=cv2.BORDER_REPLICATE)
            drop = luma_low - cv2.cvtColor(level_o, cv2.COLOR_BGR2GRAY)
            bright_sel &= drop >= BG_FLOOR
            if not bool(np.any(bright_sel)):
                level_o = None
        # KHỬ LỆCH SÁNG. Closing là dilate-rồi-erode nên nó lệch về phía SÁNG: đo được vùng vừa
        # vá sáng hơn phông quanh nó ~5/255 — trên phông studio phẳng thì một vệt sáng 2% vẫn
        # nhìn ra. Lấy chính vành quanh mask làm mốc: ở đó đã biết mức thật, nên hiệu
        # (level − src) trên vành CHÍNH LÀ lệch của phép ước lượng, trừ ra là hết. Median chứ
        # không mean để một sợi khác cắt qua vành không kéo lệch con số.
        skirt = (cv2.dilate(hard, cv2.getStructuringElement(
            cv2.MORPH_ELLIPSE, (close_r, close_r))) > 0) & (hard == 0)
        if int(skirt.sum()) >= 32:
            bias = np.median((level - low)[skirt], axis=0).astype(np.float32)
            level = level - bias.reshape(1, 1, -1)
            if level_o is not None:
                # Opening lệch về phía TỐI — cùng phép khử, mốc riêng của chính nó.
                bias_o = np.median((level_o - low)[skirt], axis=0).astype(np.float32)
                level_o = level_o - bias_o.reshape(1, 1, -1)
        if level_o is not None:
            level = np.where(bright_sel[..., None], level_o, level)
        low_fixed = np.where(hard[..., None] > 0, level, low)
    else:
        low_fixed = _inpaint_float_delta(low, hard, radius)
    high_fixed = _inpaint_signed_detail(high, hard, radius)
    repaired = np.clip(low_fixed + high_fixed, 0.0, 1.0)

    out = bgr.copy()
    out[sl] = core.blend(src, repaired, soft, strength)
    return out


__all__ = ["HairFinding", "background_frame", "detect", "remove", "strand_gate", "user_edits"]
