"""
HEALING TOOL — cọ rà xoá vết, kiểu Photoshop.

=================================================================================================
TWO SEPARATE BUTTONS, NOT ONE BUTTON THAT GUESSES
=================================================================================================
Boss decision E1 (row E1 of the table in §M1 of `docs/BAY-RETOUCH.md`): TWO separate buttons,
«xoá nhanh» (quick remove) and «xoá bằng AI» (AI remove); the user decides and knows beforehand
whether there will be a wait. So `mode` is chosen by the USER before brushing, never inferred by
this module from the blemish size. The two paths differ by 4 000×, and the person at the machine
must know which price they pay BEFORE clicking, not after:

    vá vùng cắt r=12 px   (cv2.inpaint TELEA)        0.2 ms
    vá vùng cắt r=30 px                              1.1 ms
    vá vùng cắt r=60 px                              4.5 ms
    vá CẢ KHUNG 1600px                               7.4 ms   ← 7–35 lần đắt hơn, cùng kết quả
    LaMa ONNX 512                                2 082 ms

=================================================================================================
TUYỆT ĐỐI KHÔNG CHẠY TRÊN CẢ KHUNG
=================================================================================================
Bảng trên là lý do. Một nét cọ rà là hàng chục lần vá liên tiếp trong lúc tay còn đang kéo; ở
7.4 ms/lần thì nét dài hơn hai giây là bắt đầu giật. Mọi phép vá ở đây đều chạy trên MẢNH CẮT
quanh vết, và mảnh cắt được tính từ hộp bao của nét chứ không từ khuôn mặt.

=================================================================================================
KHÔNG CÓ KHUÔN MẶT, KHÔNG CÓ IPD — ĐƠN VỊ LÀ TỈ LỆ CẠNH DÀI
=================================================================================================
Sổ ý tưởng 31/07 §4.3 (sổ đã bỏ; quy ước nay ở `docs/BAY-RETOUCH.md` §C-2) nêu đúng cái bẫy: cả engine đo theo IPD để preview khớp bản xuất, nhưng người
dùng rà cọ lên cổ, lên tay, lên phông, lên áo — và ảnh có thể không có khuôn mặt nào. Nên bán
kính cọ theo tỉ lệ CẠNH DÀI ảnh, đúng quy ước `background.spots`. Bất biến độ phân giải vẫn còn:
cùng một nét cho cùng một kết quả ở 1600px và 8192px, chỉ là neo vào khung thay vì vào mặt.

=================================================================================================
STAGE TOÀN KHUNG, KHÔNG NHÉT VÀO VÒNG LẶP MẶT
=================================================================================================
`blemish.remove` chạy trên mảnh cắt quanh mặt (`_crop_for`, lề `fs_crop_pad`). Một nét healing
trên cổ hay trên phông nằm NGOÀI mảnh đó và sẽ không stage nào chạm tới. Đây đúng là cái giá
`strayhair` đã trả (xem khối «TÓC BAY NGOÀI MẢNH CẮT» trong `pipeline._portrait`: nhánh nền
phải chạy lại trên khung đầy đủ). Nên `apply()` nhận KHUNG ĐẦY ĐỦ và tự cắt lấy mảnh của
riêng mình.

=================================================================================================
LaMa 2 GIÂY KHÔNG ĐƯỢC NẰM TRÊN ĐƯỜNG KÉO
=================================================================================================
Khế ước ghi sẵn trong `inpaint_lama.py`. Ở đây nó thành cache theo (ô cắt, mask, nội dung ảnh
trong ô) — băm nội dung ô cắt chứ không băm cả ảnh: ô cắt vài trăm pixel băm mất micro-giây,
còn ảnh 45 MP mất hàng trăm mili-giây và sẽ tự nó thành vấn đề. Kéo một thanh trượt màu không
đổi nội dung ô cắt (healing chạy TRƯỚC màu trong chuỗi), nên cache trúng.
"""
from __future__ import annotations

import dataclasses
import hashlib
from dataclasses import dataclass, field

import cv2
import numpy as np

from . import core, heal_van, inpaint_lama

#: BỐN giá trị `mode`, cho BA công cụ của Photoshop.
#:
#:   quick · ai   Spot Healing Brush. Cùng thao tác (rà lên vết, không chọn gì), hai đường vá
#:                chênh nhau ~1 000 lần thời gian — nên E1 cho chúng HAI NÚT RIÊNG chứ không
#:                một nút tự đoán theo cỡ vết.
#:   clone        Healing Brush. Người dùng Alt+bấm chọn NGUỒN, kết cấu lấy từ đó, sáng-tối và
#:                màu khớp theo ĐÍCH.
#:   patch        Patch Tool. Khoanh một VÙNG rồi kéo sang chỗ lành; vá bằng Poisson.
#:
#: Ba thuật toán KHÁC NHAU THẬT — `_quick_patch` (khuếch tán Telea + trả hạt), `_clone_patch`
#: (ghép tần cao của nguồn lên tần thấp của đích), `_patch_seamless` (`cv2.seamlessClone`).
#: Chúng không gọi lẫn nhau, trừ đúng một đường LUI đã ghi rõ ở mỗi chỗ.
#:
#:   nen          (ĐỢT 6 · V4) Xoá VẬT THỂ NỀN — dây điện, người lạ. Cùng thuật toán LaMa với
#:                `ai` nhưng mask là ĐA GIÁC KÍN người dùng khoanh (như `patch`, không cần
#:                offset — nội dung do AI sinh, không kéo từ chỗ khác), và vùng lớn tự đi
#:                đường Ô (`inpaint_lama.inpaint_lon_vao`). `ai` nét cọ khổ lớn cũng tự đi
#:                đường Ô — người dùng không phải biết chữ «tile» nghĩa là gì.
#:   move         (RT-03 · 18/09) DỜI VẬT THỂ — Content-Aware Move. Đa giác kín khoanh VẬT Ở
#:                NGUỒN + `offset` = vector nguồn → ĐÍCH (NGƯỢC chiều `patch`, vốn kéo từ đích
#:                sang chỗ lành). MỘT nét làm đủ ba việc theo thứ tự: chụp vật, lấp lỗ nguồn bằng
#:                đúng đường LaMa của `nen`, đắp vật vào đích — xem `_move_patch`. `patch` chép
#:                MỘT chiều và để nguyên phía kia; `nen` chỉ xoá; không cái nào là «dời».
#:   van          (HM-RT-12) VÁ GIỮ VÂN DA — Spot Healing Brush «Content-Aware». Cùng
#:                thao tác với `quick` (rà, không chọn gì) nhưng TỰ chọn một mảnh da có vành khớp
#:                nhất rồi chép VÂN THẬT + màng Laplace khớp tông mép, thay cho khuếch tán + hạt giả.
#:                Kiểu con ở `HealStroke.kieu`. Lõi C port từ Compositor (MIT) — xem `heal_van`.
MODES = ("quick", "ai", "clone", "patch", "nen", "move", "van")

#: Lề của mảnh cắt quanh nét, theo BÁN KÍNH cọ. `cv2.inpaint` khuếch tán từ vành ngoài mask vào
#: trong, nên vành phải đủ rộng để có màu mà lấy — 2.0 lần bán kính là đủ cho mọi bán kính đã
#: thử, và vẫn giữ mảnh cắt nhỏ hơn khung nhiều lần.
QUICK_PAD = 2.0

#: Bán kính lấy mẫu của TELEA, theo bán kính cọ — VÀ TRẦN CỦA NÓ.
#:
#: Đây là tham số ĐẮT NHẤT của cả module, và bản đầu để nó tự do đã trả giá: `inpaintRadius` vào
#: thẳng vòng lặp lân cận của thuật toán nên chi phí đi theo BÌNH PHƯƠNG. Đo trên cùng một nét,
#: cọ 96 px, mảnh cắt 684×673 (57 070 pixel mask):
#:
#:     inpaintRadius =  3   →    21.5 ms      · còn vệt sọc chéo thấy rõ
#:     inpaintRadius =  5   →    47.0 ms      · vệt mờ hẳn
#:     inpaintRadius =  8   →   103.4 ms      · gần sạch
#:     inpaintRadius = 17   →   426.3 ms
#:     inpaintRadius = 34   → 1 732.7 ms      ← 0.35·96, tức bản không có trần
#:
#: Trần 8 giữ cả hai đầu: cọ nhỏ (nơi người ta rà liên tục) vẫn 1–3 ms, cọ to trả một lần ~100 ms
#: cho MỘT nét chứ không phải mỗi khung — `SpotOverlay` chốt một lần khi nhả chuột. Muốn xoá vệt
#: to hơn nữa thì đó đúng là việc của nút "xoá bằng AI".
TELEA_R = 0.35
TELEA_R_MAX = 8

#: Bán kính cọ (px) mà trên nó phép vá được thu nhỏ ảnh lại rồi mới chạy.
#:
#: `cv2.inpaint` tốn theo DIỆN TÍCH mask × BÌNH PHƯƠNG bán kính lấy mẫu, nên cọ to đắt theo luỹ
#: thừa bốn. Nhưng Telea là phép KHUẾCH TÁN — đầu ra của nó không chứa tần số cao nào cả, vì
#: chính thế mà bước trả hạt bên dưới phải tồn tại. Vá một phiên bản thu nhỏ rồi phóng phần
#: CHÊNH LỆCH lên vì vậy gần như không mất gì: cái bị phóng là một mảng mượt.
#:
#: 24 px là chỗ hoà: dưới đó phép thu nhỏ không tiết kiệm đủ để bõ hai lần `resize`.
TELEA_FULL_PX = 24

#: Bán kính tách tần cho Healing Brush, theo bán kính cọ.
#:
#: Đây là con dao chia "kết cấu" (lấy từ NGUỒN) khỏi "sáng-tối và màu" (giữ theo ĐÍCH) — chính
#: là điều phân biệt Healing Brush với Clone Stamp. Quá nhỏ thì phần tần thấp của nguồn lọt sang
#: và vết vá mang theo cả độ sáng chỗ khác (đúng lỗi của Clone Stamp: một mảng sáng hơn dán lên
#: má); quá lớn thì lớp tần cao mang theo cả bóng đổ của nguồn. 0.6·r là chỗ hoà: đủ rộng để
#: nuốt trọn mọi biến thiên chậm trong phạm vi một nét cọ, đủ hẹp để không nuốt lỗ chân lông.
CLONE_SIGMA = 0.6

#: Lề của mảnh cắt quanh vùng Patch, theo bề rộng hoà biên (pixel).
#:
#: `cv2.seamlessClone` giải phương trình Poisson trên CẢ mảnh và đòi mặt nạ KHÔNG chạm mép mảnh
#: — chạm mép là nó ném `error: (-215)` hoặc trả về một mảng đen. Sáu pixel là sàn cứng; phần
#: cộng thêm theo hoà biên để vành ngoài còn chỗ cho gradient chạy.
PATCH_PAD = 6

#: Lề NGỮ CẢNH quanh lỗ nguồn của `move`, theo cạnh dài hộp bao vùng khoanh. `nen` đưa LaMa đúng
#: cái hộp của `_patch_mask` (vùng khoanh + vài chục pixel) nên model gần như chỉ thấy cái lỗ;
#: 1,0 cho hộp = 3× vùng khoanh — đúng `inpaint_lama.REGION_PAD` mà `region_box` vốn MUỐN có
#: nhưng bị kẹp theo khổ mảnh. Chỉ `move` dùng: `nen` giữ nguyên từng bit (test_lama_nen canh).
MOVE_CTX = 1.0


@dataclass
class HealStroke:
    """
    MỘT nét rà. Dataclass chứ không phải mảng số phẳng vì mỗi nét phải xoá/tắt được riêng —
    cùng lý do với `liquify.LiquifyStroke`. (`params._item_dataclass` đọc được `list[HealStroke]`.)
    """
    #: 'quick' · 'ai' · 'clone' · 'patch'. Chốt tại lúc thao tác, không đổi về sau — người dùng
    #: đã chọn công cụ và cái giá của nó rồi. Giá trị lạ rơi về `quick` chứ không ném: preset của
    #: bản sau phải mở được ở bản trước.
    mode: str = "quick"
    #: Bán kính cọ theo tỉ lệ CẠNH DÀI ảnh. Với `patch` đây là bề rộng HOÀ BIÊN, không phải cỡ cọ
    #: — Patch không có cọ nào.
    radius: float = 0.012
    #: Danh sách PHẲNG [x0,y0, x1,y1, …] tỉ lệ 0..1 của cạnh tương ứng.
    #: `quick`/`ai`/`clone`: đường rà. `patch`: ĐA GIÁC KÍN (đỉnh, không lặp lại đỉnh đầu).
    points: list[float] = field(default_factory=list)
    enabled: bool = True
    #: CHỈ `clone`: điểm nguồn `[x, y]` tỉ lệ 0..1 do người dùng Alt+bấm. Nguồn đi theo nét —
    #: chấm thứ k của nét lấy mẫu tại `source + (điểm_k − điểm_0)`, đúng kiểu "aligned" của
    #: Photoshop. Không có nó thì nét không tái dựng được, mà preset là thứ mở lại sau một tuần.
    source: list[float] = field(default_factory=list)
    #: CHỈ `patch`: vector kéo `[dx, dy]` tỉ lệ, từ vùng khoanh (ĐÍCH) sang chỗ lành (NGUỒN).
    offset: list[float] = field(default_factory=list)
    #: CHỈ `van` (HM-RT-12): kiểu chọn mảnh — "" vân thật (mặc định) · "gan" lân cận · "tao" tạo
    #: vân. Trường MỚI ở CUỐI, mặc định rỗng: preset/phiên cũ dựng lại y nguyên, mọi mode khác bỏ qua.
    kieu: str = ""


@dataclass
class HealParams:
    """Nhóm tham số Healing. `brush_radius` là cỡ cọ ĐANG chọn (thuộc về UI nhưng lưu cùng preset
    để mở lại ảnh là rà tiếp được ngay); `strokes` là việc đã làm."""
    brush_radius: float = 0.012
    strokes: list[HealStroke] = field(default_factory=list)


def usable(s: HealStroke) -> bool:
    """
    Nét có đủ dữ liệu để làm được việc không. NGƯỠNG KHÁC NHAU THEO CÔNG CỤ, và đó là cả điểm:

      · cọ    hai toạ độ là một cú bấm hợp lệ — vá đúng một chấm;
      · patch phải BA đỉnh trở lên. Hai đỉnh là một đoạn thẳng, `fillPoly` ra mặt nạ rỗng, và
              engine sẽ im lặng không làm gì — đúng kiểu "bấm mà không thấy gì xảy ra" đã bị báo
              lỗi một lần trong đợt này;
      · patch còn phải có vector kéo khác 0: vá một vùng bằng CHÍNH NÓ là phép đồng nhất;
      · clone phải có nguồn. Không có nguồn mà vẫn chạy nghĩa là engine tự đoán lấy nguồn — lúc
              đó Healing Brush đã biến thành Spot Healing Brush và hai nút làm cùng một việc,
              đúng thứ E1 cấm.
    """
    if not getattr(s, "enabled", True):
        return False
    if float(getattr(s, "radius", 0.0) or 0.0) <= 0.0:
        return False
    pts = getattr(s, "points", None) or []
    mode = str(getattr(s, "mode", "quick") or "quick")
    if mode in ("patch", "move"):
        # `move` cùng ngưỡng với `patch`: ba đỉnh + vector khác 0 — dời một vật về CHÍNH CHỖ NÓ là
        # phép đồng nhất, mà chạy thì vẫn tốn một lượt LaMa 2 giây và vẫn vẽ lại cái nền dưới vật.
        off = getattr(s, "offset", None) or []
        return (len(pts) >= 6 and len(off) == 2
                and (abs(float(off[0])) > 1e-4 or abs(float(off[1])) > 1e-4))
    if mode == "nen":
        # Đa giác kín như `patch` nhưng KHÔNG cần vector kéo: nội dung do LaMa sinh từ ngữ
        # cảnh quanh vùng, không chép từ một chỗ người dùng trỏ.
        return len(pts) >= 6
    if mode == "clone":
        return len(pts) >= 2 and len(getattr(s, "source", None) or []) == 2
    return len(pts) >= 2


def touched(p: HealParams | None) -> bool:
    if p is None or not p.strokes:
        return False
    return any(usable(s) for s in p.strokes)


def signature(p: HealParams | None) -> tuple:
    if p is None:
        return ()
    return tuple(dataclasses.astuple(s) for s in p.strokes)


def uses_ai(p: HealParams | None) -> bool:
    """Có nét nào đi đường LaMa không — UI hỏi để biết có phải hiện đồng hồ chờ."""
    if p is None:
        return False
    return any(getattr(s, "enabled", True) and str(getattr(s, "mode", "")) in ("ai", "nen", "move")
               for s in p.strokes)


def _shift_box(box: tuple[slice, slice], dy: int, dx: int, h: int, w: int
               ) -> tuple[slice, slice]:
    """
    Hộp cắt NGUỒN = hộp đích dời đi (dx, dy), KÉO VỀ nếu tràn mép khung.

    Kéo về chứ không cắt bớt: hai mảnh phải BẰNG NHAU về khổ thì mới trừ nhau được, và cắt bớt
    một bên là lệch pha ngay — vết vá dịch đi vài pixel so với chỗ người dùng đã trỏ. Kéo về thì
    nguồn chỉ sai lệch đúng phần đã tràn, và phần tràn chỉ xảy ra khi người dùng cố tình trỏ
    nguồn ra sát mép ảnh.
    """
    ys, xs = box
    bh = ys.stop - ys.start
    bw = xs.stop - xs.start
    y0 = min(max(0, ys.start + dy), max(0, h - bh))
    x0 = min(max(0, xs.start + dx), max(0, w - bw))
    return (slice(y0, y0 + bh), slice(x0, x0 + bw))


# --------------------------------------------------------------------------------------
# Mask của một nét
# --------------------------------------------------------------------------------------


def _stroke_mask(shape: tuple[int, int], stroke: HealStroke
                 ) -> tuple[np.ndarray, tuple[slice, slice], int] | None:
    """
    Mask MỀM của một nét, CHỈ trong mảnh cắt. Trả (mask, hộp cắt, bán kính px) hoặc None.

    VẼ ĐƯỜNG LIỀN, KHÔNG PHẢI CHUỖI ĐĨA. Bài học đã trả giá ở lớp giao diện (`SpotOverlay`:
    *"nét brush hiển thị thành nhiều hình tròn chồng nối tiếp nhau, tạo cảm giác thiếu liền
    mạch"*) và nó đúng y hệt ở lớp engine: `cv2.polylines` với `LINE_AA` + đầu tròn cho một dải
    có bề rộng đều, còn đắp từng `cv2.circle` cho một dải gợn sóng theo mật độ chấm — mà mật độ
    chấm thì phụ thuộc tốc độ tay.
    """
    h, w = int(shape[0]), int(shape[1])
    pts = np.asarray(stroke.points or [], np.float32)
    n = pts.size // 2
    if n <= 0:
        return None
    pts = pts[: n * 2].reshape(n, 2)
    xy = np.empty((n, 2), np.float32)
    xy[:, 0] = np.clip(pts[:, 0], 0.0, 1.0) * w
    xy[:, 1] = np.clip(pts[:, 1], 0.0, 1.0) * h

    rp = max(1.0, float(stroke.radius) * float(max(w, h)))
    pad = rp * (1.0 + QUICK_PAD)
    x0 = max(0, int(np.floor(xy[:, 0].min() - pad)))
    x1 = min(w, int(np.ceil(xy[:, 0].max() + pad)) + 1)
    y0 = max(0, int(np.floor(xy[:, 1].min() - pad)))
    y1 = min(h, int(np.ceil(xy[:, 1].max() + pad)) + 1)
    if x1 - x0 < 4 or y1 - y0 < 4:
        return None

    box = (slice(y0, y1), slice(x0, x1))
    m = np.zeros((y1 - y0, x1 - x0), np.uint8)
    # `shift=4` = toạ độ theo 1/16 pixel. Cọ nhỏ (bán kính 4 px ở 1600px) mà làm tròn toạ độ về
    # số nguyên thì nét bị giật từng bậc một pixel, thấy rõ trên vệt chéo.
    local = np.round((xy - np.array([x0, y0], np.float32)) * 16.0).astype(np.int32)
    if n == 1:
        # `circle`: shift áp cho CẢ tâm LẪN bán kính (khác `polylines` — xem dưới).
        cv2.circle(m, (int(local[0, 0]), int(local[0, 1])), max(1, int(round(rp * 16))),
                   255, -1, cv2.LINE_AA, shift=4)
    else:
        # `polylines`: shift chỉ áp cho ĐỈNH, `thickness` vẫn tính bằng pixel thật.
        cv2.polylines(m, [local], False, 255, max(1, int(round(rp * 2))),
                      cv2.LINE_AA, shift=4)
    return m.astype(np.float32) / 255.0, box, int(round(rp))


def _patch_mask(shape: tuple[int, int], stroke: HealStroke
                ) -> tuple[np.ndarray, tuple[slice, slice], int] | None:
    """
    Mask của một VÙNG khoanh — đa giác ĐẶC, không phải một dải theo đường.

    Đây là khác biệt hình học giữa Patch và hai công cụ cọ, và nó không quy về nhau được:
    `_stroke_mask` vẽ một dải bề rộng 2·r dọc theo đường đi, còn ở đây cả phần BÊN TRONG đường
    khoanh đều là vùng phải vá. Dùng nhầm hàm kia cho Patch thì người dùng khoanh một vòng quanh
    vết và chỉ đúng cái VÒNG bị vá, còn cái vết ở giữa còn nguyên.

    Trả (mask mềm, hộp cắt, bề rộng hoà biên px).
    """
    h, w = int(shape[0]), int(shape[1])
    pts = np.asarray(stroke.points or [], np.float32)
    n = pts.size // 2
    if n < 3:
        return None
    pts = pts[: n * 2].reshape(n, 2)
    xy = np.empty((n, 2), np.float32)
    xy[:, 0] = np.clip(pts[:, 0], 0.0, 1.0) * w
    xy[:, 1] = np.clip(pts[:, 1], 0.0, 1.0) * h

    fp = max(1, int(round(float(stroke.radius) * float(max(w, h)))))
    pad = fp + PATCH_PAD
    x0 = max(0, int(np.floor(xy[:, 0].min())) - pad)
    x1 = min(w, int(np.ceil(xy[:, 0].max())) + pad + 1)
    y0 = max(0, int(np.floor(xy[:, 1].min())) - pad)
    y1 = min(h, int(np.ceil(xy[:, 1].max())) + pad + 1)
    if x1 - x0 < 8 or y1 - y0 < 8:
        return None

    box = (slice(y0, y1), slice(x0, x1))
    m = np.zeros((y1 - y0, x1 - x0), np.uint8)
    local = np.round(xy - np.array([x0, y0], np.float32)).astype(np.int32)
    cv2.fillPoly(m, [local], 255, cv2.LINE_AA)
    if not m.any():
        return None
    return m.astype(np.float32) / 255.0, box, fp


# --------------------------------------------------------------------------------------
# Vá nhanh
# --------------------------------------------------------------------------------------


def _telea_delta(sub: np.ndarray, hard: np.ndarray, rp: int) -> np.ndarray:
    """
    Phần CHÊNH LỆCH mà Telea đắp vào lỗ, float32 thang 0..1, cỡ bằng `sub`.

    CỘNG CHÊNH LỆCH thay vì lấy thẳng ảnh đã inpaint: `cv2.inpaint` chỉ nhận uint8, lấy thẳng
    kết quả của nó là lượng tử hoá cả mảnh về 8 bit và để lại dải sọc (banding) trên vùng chuyển
    màu mượt như má. Chênh lệch chỉ khác 0 bên trong chỗ vá, nên phần còn lại giữ nguyên độ chính
    xác float. (Bài học chép từ `blemish.remove`.)

    THU NHỎ TRƯỚC KHI VÁ với cọ to — xem `TELEA_FULL_PX`. Mask sau khi thu nhỏ được lấy ngưỡng
    `> 0` rồi NỞ thêm một pixel: thu nhỏ một dải mảnh có thể làm nó ĐỨT, và một mắt xích đứt
    trong mask là một chấm KHÔNG được vá nằm giữa vùng đã vá — thấy rõ hơn cả vết ban đầu.

    ĐƯỜNG THU NHỎ PHẢI TRỪ THÊM CHI TIẾT CỦA ẢNH GỐC, và đây là chỗ bản đầu SAI IM LẶNG. Nếu chỉ
    lấy `resize(inpaint(small) − small)` rồi cộng vào `sub`, thì phần TẦN CAO của `sub` bên trong
    lỗ **không bị trừ đi** — cái nốt ruồi vẫn còn nguyên kết cấu của nó, chỉ mất phần tối. Bộ
    kiểm bắt được nó qua một con số vô lý: hạt trong lõi vá đo ra **1.28 lần** hạt của vành da,
    trong khi chỗ vừa vá lẽ ra phải ÍT hạt hơn (đó là lý do bước trả hạt tồn tại).

    Cộng thêm `resize(small) − sub` chữa đúng theo đại số: bên trong mask,
        sub + [resize(inp) − resize(small)] + [resize(small) − sub]  =  resize(inp)
    tức đúng bằng bản vá đã phóng, không còn dấu vết của ảnh gốc. Ngoài mask thì cả cụm được
    nhân với mặt nạ mềm nên bằng 0.
    """
    scale = min(1.0, TELEA_FULL_PX / max(float(rp), 1e-6))
    if scale < 0.999:
        h, w = sub.shape[:2]
        sw, sh = max(8, int(round(w * scale))), max(8, int(round(h * scale)))
        small = cv2.resize(sub, (sw, sh), interpolation=cv2.INTER_AREA)
        m = cv2.resize(hard, (sw, sh), interpolation=cv2.INTER_LINEAR)
        m = cv2.dilate((m > 0).astype(np.uint8), np.ones((3, 3), np.uint8))
        u8 = core.to_u8(small)
        inp = cv2.inpaint(u8, m, int(np.clip(round(rp * scale * TELEA_R), 3, TELEA_R_MAX)),
                          cv2.INPAINT_TELEA)
        d = (inp.astype(np.float32) - u8.astype(np.float32)) * np.float32(1 / 255.0)
        up = cv2.resize(d, (w, h), interpolation=cv2.INTER_CUBIC)
        lost = cv2.resize(small, (w, h), interpolation=cv2.INTER_CUBIC) - sub
        return up + lost
    u8 = core.to_u8(sub)
    inp = cv2.inpaint(u8, hard, int(np.clip(round(rp * TELEA_R), 3, TELEA_R_MAX)),
                      cv2.INPAINT_TELEA)
    return (inp.astype(np.float32) - u8.astype(np.float32)) * np.float32(1 / 255.0)


def _quick_patch(sub: np.ndarray, soft: np.ndarray, rp: int) -> np.ndarray:
    """
    Vá một mảnh bằng `cv2.inpaint` TELEA rồi TRẢ HẠT về chỗ vá.

    VÌ SAO PHẢI TRẢ HẠT. Telea là phép KHUẾCH TÁN: nó giải một phương trình truyền màu từ vành
    mask vào trong, nên chỗ vá ra tuyệt đối trơn — không lỗ chân lông, không hạt phim, không sợi
    vải. `blemish.remove` né được chuyện đó bằng cách chỉ vá lớp tần thấp và giữ nguyên lớp tần
    cao của chính vùng đó; ở đây KHÔNG dùng được mẹo ấy, vì cái người dùng muốn xoá (nốt ruồi,
    sợi dây, vết bẩn) nằm cả ở tần cao — giữ tần cao là giữ luôn thứ vừa xoá.
    Nên hạt được ĐO ở vành xung quanh rồi rắc lại đúng lượng đó vào lỗ. Vùng mịn tuyệt đối nằm
    cạnh vùng có hạt là dấu hiệu lộ liễu nhất của ảnh đã qua xử lý — rõ hơn cả việc mất chi tiết.

    CỘNG CHÊNH LỆCH thay vì lấy thẳng ảnh đã inpaint: `cv2.inpaint` chỉ nhận uint8, lấy thẳng là
    lượng tử hoá cả mảnh về 8 bit và để lại dải sọc trên vùng chuyển màu mượt. Chênh lệch chỉ
    khác 0 bên trong chỗ vá. (Bài học chép từ `blemish.remove`.)
    """
    hard = (soft > 0.5).astype(np.uint8)
    if not hard.any():
        return sub
    delta = _telea_delta(sub, hard, rp)

    # Mask MỀM ở mép để không để lại một vòng tròn sắc cạnh — `soft` do `LINE_AA` sinh ra đã mềm
    # một pixel; nới thêm theo bán kính cọ.
    blend = cv2.GaussianBlur(soft, (0, 0), max(0.8, rp * 0.18))
    out = sub + delta * blend[..., None]

    # Vành đo hạt = PHẦN CÒN LẠI CỦA MẢNH CẮT. Mảnh cắt đã được dựng với lề `QUICK_PAD`·r quanh
    # nét (xem `_stroke_mask`), nên "trong mảnh mà ngoài mask" đúng là vành da sát chỗ vá.
    #
    # Bản đầu dựng vành bằng `cv2.dilate` với hạt nhân ellipse bán kính 1.2·r. ĐO RA HỎNG: ở cọ
    # 96 px hạt nhân thành 231×231 và riêng phép nở mất ~1 900 ms — gấp gần nghìn lần ngân sách
    # của cả công cụ. Một phép trừ mask cho đúng con số đó với chi phí 0.
    ring = (soft <= 0.5)
    if ring.any():
        sigma = core.measure_noise(sub, ring.astype(np.float32))
        if sigma > 1e-4:
            out = core.add_grain(out, sigma, blend)
    return np.clip(out, 0.0, 1.0)


# --------------------------------------------------------------------------------------
# Healing Brush — kết cấu của NGUỒN, sáng-tối và màu của ĐÍCH
# --------------------------------------------------------------------------------------


def _clone_patch(dst: np.ndarray, src: np.ndarray, soft: np.ndarray, rp: int) -> np.ndarray:
    """
    Ghép TẦN CAO của nguồn lên TẦN THẤP của đích. Đây là cả định nghĩa của Healing Brush, và là
    chỗ nó khác Clone Stamp.

    Clone Stamp chép thẳng pixel: dán một mảng da lấy từ trán xuống má thì mang theo cả độ sáng
    của trán, và vết dán hiện ra thành một mảng sáng hơn có viền. Healing Brush chỉ mượn KẾT CẤU:

        healed = src − blur(src) + blur(dst)
                 └── tần cao của nguồn ──┘   └ tần thấp của đích ┘

    Hai số hạng đầu là lỗ chân lông, sợi vải, hạt phim của chỗ nguồn; số hạng cuối là ánh sáng và
    màu của đúng chỗ đang vá. Cộng lại được một mảnh có kết cấu thật mà vẫn nằm đúng trong khối
    sáng của khuôn mặt. Cùng phép tách tần mà `freqsep.py` dùng, chỉ khác ở chỗ hai lớp đến từ
    hai VỊ TRÍ khác nhau chứ không từ cùng một chỗ.

    `CLONE_SIGMA` là con dao chia hai lớp — xem ghi chú của nó về cái giá của việc đặt sai.
    """
    sigma = max(1.5, rp * CLONE_SIGMA)
    healed = src - cv2.GaussianBlur(src, (0, 0), sigma) + cv2.GaussianBlur(dst, (0, 0), sigma)
    # Mép mềm để không để lại một vòng tròn sắc cạnh — cùng công thức với `_quick_patch`.
    blend = cv2.GaussianBlur(soft, (0, 0), max(0.8, rp * 0.18))
    return np.clip(dst + (healed - dst) * blend[..., None], 0.0, 1.0)


# --------------------------------------------------------------------------------------
# Patch Tool — vá cả một vùng bằng Poisson
# --------------------------------------------------------------------------------------


def _patch_seamless(dst: np.ndarray, src: np.ndarray, soft: np.ndarray, fp: int) -> np.ndarray:
    """
    Đắp `src` vào vùng `soft` của `dst` bằng `cv2.seamlessClone` (Poisson, NORMAL_CLONE).

    VÌ SAO POISSON CHỨ KHÔNG PHẢI HOÀ MỀM. Patch Tool khác hai công cụ kia ở QUY MÔ: vùng khoanh
    thường lớn gấp hàng chục lần vết cọ, và trên một vùng lớn thì chênh lệch sáng giữa nguồn và
    đích không còn là một hằng số cộng — nó là một GRADIENT. Hoà mềm theo mặt nạ chỉ giấu được
    biên; ruột mảnh vẫn mang nguyên khối sáng của chỗ nguồn, và kết quả là một mảng lệch tông
    hình đúng cái vòng vừa khoanh. Poisson giải lại trường ảnh sao cho GRADIENT bằng gradient của
    nguồn còn GIÁ TRỊ ở biên bằng giá trị của đích — tức là đúng phát biểu "lấy nội dung chỗ kia,
    ánh sáng chỗ này". Photoshop dựng Patch Tool trên cùng phép toán.

    CỘNG CHÊNH LỆCH, không lấy thẳng kết quả: `seamlessClone` chỉ nhận uint8, lấy thẳng là lượng
    tử hoá cả mảnh về 8 bit và để lại dải sọc trên vùng chuyển màu mượt như má. Bên ngoài mặt nạ,
    `seamlessClone` trả lại đúng `dst` nên chênh lệch ở đó bằng 0 — phần còn lại của mảnh giữ
    nguyên độ chính xác float. (Bài học chép từ `blemish.remove`, y như `_telea_delta`.)

    ĐƯỜNG LUI. `seamlessClone` ném khi mặt nạ chạm mép mảnh hoặc quá nhỏ. Rơi về phép ghép tần
    của Healing Brush chứ không trả nguyên `dst`: người dùng đã khoanh và đã kéo, trả lại ảnh y
    nguyên là im lặng nuốt mất công của họ.
    """
    hard = (soft > 0.5).astype(np.uint8) * 255
    if not hard.any():
        return dst
    # Mặt nạ PHẢI cách mép mảnh ít nhất một pixel, nếu không Poisson không có điều kiện biên.
    hard[0, :] = 0
    hard[-1, :] = 0
    hard[:, 0] = 0
    hard[:, -1] = 0
    if not hard.any():
        return _clone_patch(dst, src, soft, fp)

    u8_dst = core.to_u8(dst)
    u8_src = core.to_u8(src)
    # NEO THEO TÂM MẶT NẠ, KHÔNG PHẢI TÂM MẢNH. `seamlessClone` không đắp tại chỗ: nó cắt
    # `boundingRect(mask)` ra khỏi `src` rồi ĐẶT LẠI hình chữ nhật ấy sao cho TÂM nó trùng điểm
    # neo. Cho tâm mảnh là đúng chừng nào mặt nạ còn nằm CHÍNH GIỮA mảnh — mà `_patch_mask` chỉ
    # canh giữa được khi hộp KHÔNG bị mép khung kẹp (`max(0,…)`/`min(w,…)`), và `_move_patch` còn
    # cắt cả mảnh lẫn mặt nạ khi đích thò ra ngoài khung. Đo trực tiếp trên OpenCV 5.0.0 của làn
    # (mặt nạ đĩa r=45 lệch tâm mảnh 40 px ⇒ vá rơi lệch đúng +40 px; lệch 20 ⇒ +20; canh giữa ⇒ 0)
    # và trên chính `_patch_mask` (đa giác r=58 sát mép trái khung 800: lệch +6 px ở radius 0,01;
    # +14 ở 0,03; +26 ở 0,06 — cộng +1 px dọc CẢ KHI KHÔNG bị cắt, do hộp có thêm một pixel bên
    # phải/dưới). Vá lệch chỗ thì `edge` bên dưới vẫn nhân đúng vị trí mặt nạ, nên người dùng
    # không thấy một mảnh trôi đi — họ thấy vùng khoanh bị đắp một trường sáng của CHỖ KHÁC.
    bx, by, bw, bh = cv2.boundingRect(hard)
    try:
        res = cv2.seamlessClone(u8_src, u8_dst, hard, (bx + bw // 2, by + bh // 2), cv2.NORMAL_CLONE)
    except cv2.error:
        return _clone_patch(dst, src, soft, fp)
    delta = (res.astype(np.float32) - u8_dst.astype(np.float32)) * np.float32(1 / 255.0)
    # Hoà biên NGOÀI Poisson: `fillPoly` cho một mép cứng một pixel, và một pixel cứng vẫn nhìn
    # ra được ở 100%. Nở mặt nạ trước khi làm mờ để phần RUỘT vẫn ăn trọn 100% bản vá — làm mờ
    # thẳng mặt nạ thì đúng ở biên hệ số chỉ còn 0.5 và vết vá bị pha loãng đúng chỗ quan trọng.
    k = max(1, fp // 2)
    grown = cv2.dilate(hard, np.ones((2 * k + 1, 2 * k + 1), np.uint8))
    edge = cv2.GaussianBlur(grown.astype(np.float32) / 255.0, (0, 0), max(0.8, fp * 0.5))
    return np.clip(dst + delta * edge[..., None], 0.0, 1.0)


# --------------------------------------------------------------------------------------
# Vá bằng AI
# --------------------------------------------------------------------------------------
#
# Cache theo (chữ ký nét, hộp cắt, băm nội dung ô cắt). Ô cắt nhỏ nên băm rẻ; băm cả ảnh thì
# ở 45 MP tự nó thành một khoản 300 ms cho mỗi khung hình. Một ô nhớ cho MỖI nét AI — số nét AI
# trên một ảnh đếm bằng đầu ngón tay, còn giữ "vài cái gần đây" của một ảnh 45 MP là cách chắc
# chắn nhất để ăn hết RAM (bài học `reshape._DISP_MEMO`).
_AI_MEMO: dict[tuple, np.ndarray] = {}
_AI_MEMO_MAX = 24

#: Trần Ô CẮT được memo — cùng con số «không cache khi w×h > 4 000 000» của
#: `reshape.MEMO_PREVIEW_PX` (BAY-RETOUCH §K10: mục 537 MB phải bị CHẶN Ở CỬA, không phải
#: bị đuổi sau). Đo 26/08: một nét dây điện trên khung 44,8 MP cho ô cắt 5114×1401 — riêng băm
#: khoá đã 116 ms và MỖI mục memo giữ 82 MB (mask 30% khung: 186 MB); 24 mục như thế là 2–4,5 GB.
#: Trên trần này thì bỏ memo LUÔN CẢ PHÉP BĂM: đường xuất chỉ chạy một lần mỗi ảnh, memo không
#: cứu gì mà hash + RAM thì trả thật; đường preview (≤1600 px → ô cắt ≤ 2,7 MP) vẫn dưới trần
#: nên cú kéo thanh vẫn trúng memo như cũ.
_AI_MEMO_MAX_PX = 4_000_000


def _ai_key(sub: np.ndarray, soft: np.ndarray, khop_hat: bool) -> tuple:
    """Khoá = KHỔ + băm nội dung ô cắt + băm mask + CỜ KHỚP HẠT. Không đưa chính `HealStroke`
    vào khoá: `dataclasses.astuple` trả về một tuple CÓ CHỨA LIST (`points`) và list thì không
    băm được — `dict.get` ném `TypeError: unhashable type: 'list'` ngay lần gọi đầu. Mà cũng
    không cần: nét nào sinh ra mask nào thì mask đã nằm trong khoá rồi.

    `khop_hat` PHẢI nằm trong khoá — bài học 08/08 nguyên văn (§K1): «cờ `lama` không nằm trong
    `_lop_key`» từng làm tuple draft trả nhầm cho khung đầy. Đổi núm khớp hạt mà khoá không đổi
    thì memo trả bản CŨ với lớp hạt của cấu hình cũ, im lặng."""
    h = hashlib.blake2b(digest_size=16)
    h.update(np.ascontiguousarray(sub, np.float32).tobytes())
    h.update(np.ascontiguousarray(soft, np.float32).tobytes())
    return (sub.shape, bool(khop_hat), h.digest())


def _khop_hat_vung(vung: np.ndarray, soft: np.ndarray) -> None:
    """
    Khớp hạt vùng vá (V3 → V4): đo phần hạt CÒN THIẾU của chỗ vá so với vành lân cận rồi rắc
    đúng phần đó — toàn bộ phép đo là `core._hat_thieu_vung_va` (hiệu căn bậc hai, vùng đủ
    hạt nhận đúng 0.0 và KHÔNG một pixel nào bị ghi).

    SỬA `vung` TẠI CHỖ — cùng khế ước với `inpaint_lama.inpaint_lon_vao`: người gọi đưa mảng
    CHÍNH MÌNH SỞ HỮU (bản vá tươi từ `inpaint_region`, hoặc view trên bản copy của `apply`).

    RẮC THEO DẢI ngang ≤ `_KHOP_DAI_PX`, không gọi `add_grain(khop_hat=True)` một phát trên cả
    vùng: V3 đã đo trường Gaussian trên khung đầy 45 MP là 502,7 ms + 360 MB float64 — lệnh V4
    ghi rõ CẤM. Dải 4 MP giữ mỗi lượt cấp phát ≤ 32 MB + 13–25 ms (13,3 ms/mảnh-1200px, số V3
    25/08). Sigma đo MỘT lần cho cả vùng (một mức hạt đều — hai dải chung một sigma); mỗi dải
    một seed lệch nhau: nhiễu Gaussian trắng không có tương quan không gian nên hai dải kề
    nhau KHÔNG có mối nối nào để lộ.
    """
    sigma = core._hat_thieu_vung_va(vung, soft)
    if sigma <= 0.0:
        return
    h, w = vung.shape[:2]
    cao = max(1, _KHOP_DAI_PX // max(w, 1))
    for i, y in enumerate(range(0, h, cao)):
        b = slice(y, min(h, y + cao))
        sm = soft[b]
        if not np.any(sm > 0.0):
            continue
        vung[b] = core.add_grain(vung[b], sigma, sm, seed=12345 + i)


#: Trần pixel một dải khớp hạt — 4 MP: trường float64 32 MB, ngang trần memo `_AI_MEMO_MAX_PX`.
_KHOP_DAI_PX = 4_000_000


def _ai_patch(sub: np.ndarray, soft: np.ndarray, khop_hat: bool = False) -> np.ndarray | None:
    dung_memo = sub.shape[0] * sub.shape[1] <= _AI_MEMO_MAX_PX
    key = _ai_key(sub, soft, khop_hat) if dung_memo else None
    if key is not None:
        hit = _AI_MEMO.get(key)
        if hit is not None:
            return hit
    out = inpaint_lama.inpaint_region(sub, soft)
    if out is None:
        return None
    if khop_hat:
        # `out` là bản tươi từ `inpaint_region` (bgr.copy()) — sửa tại chỗ TRƯỚC khi cất memo,
        # để mục memo đã mang sẵn lớp hạt (khoá có cờ, không lẫn với bản không hạt).
        _khop_hat_vung(out, soft)
    if key is not None:
        if len(_AI_MEMO) >= _AI_MEMO_MAX:
            _AI_MEMO.clear()
        _AI_MEMO[key] = out
    return out


def _hop_mot_luot(soft: np.ndarray) -> bool:
    """
    Nét/vùng này còn đi được đường MỘT LƯỢT `inpaint_region` cũ không.

    Hai điều kiện, mỗi cái chặn một bệnh đã ĐO (26/08, khung 8192×5464):
      · hộp vuông phải CHỨA TRỌN mask — hộp bị kẹp `min(side, h, w)` theo cạnh ngắn ô cắt,
        nét dây 5114 px ngang chỉ được vá 1401 px giữa, ~70% còn nguyên KHÔNG lỗi nào ném;
      · cạnh hộp ≤ `inpaint_lama.LON_NGUONG` (896) — trên đó model nhìn ảnh nén > 1,75×,
        chỗ vá nhoè thấy được cạnh phần ảnh còn lại.
    Vết nhỏ hôm nay đều đậu cả hai ⇒ đi nguyên đường cũ TỪNG BIT (test_lama_nen canh).
    """
    box = inpaint_lama.region_box(soft.shape[:2], soft)
    if box is None:
        return True                      # mask rỗng — đường cũ tự no-op
    side = box[0].stop - box[0].start
    ys, xs = np.where(soft > 0.5)
    rong = int(max(ys.max() - ys.min(), xs.max() - xs.min())) + 1
    return side >= rong and side <= inpaint_lama.LON_NGUONG


# --------------------------------------------------------------------------------------
# Dời vật thể — Content-Aware Move (RT-03)
# --------------------------------------------------------------------------------------


def _move_paste(dst: np.ndarray, obj: np.ndarray, soft: np.ndarray, fp: int) -> np.ndarray:
    """
    Đắp mảnh `obj` (chụp ở nguồn) vào `dst` (mảnh cùng khổ ở đích) trong vùng `soft`.

    LÕI GIỮ NGUYÊN PIXEL, VÀNH ĐI POISSON. Hai phép thuần đã đo trên NĂM ca có ĐÁP ÁN
    (sai số ×255 so với ảnh dựng thẳng vật ở đích):
      · hoà alpha thuần: vành khoanh lỏng mang nguyên NỀN NGUỒN sang đích — nền đích sáng/tối
        khác nguồn là lộ một quầng đúng hình cái vòng vừa khoanh (vành 39,4 ở ca 1);
      · Poisson thuần (`_patch_seamless`): vành liền tuyệt đối (1,2) nhưng CẢ VẬT bị kéo tông
        theo chênh lệch nền (lỗi lõi 72,0) — đúng lỗi «Poisson nhuộm vật» bản đồ scout cảnh báo.
    Nên: Poisson lo điều kiện BIÊN, rồi trả dần về pixel thật của vật theo khoảng cách vào trong.

    BỀ RỘNG DẢI PHẢI CO THEO VÙNG KHOANH, KHÔNG PHẢI CHỈ THEO `fp`. `sau` đo từ ĐƯỜNG KHOANH chứ
    không từ mép vật — engine không biết vật nằm đâu trong vùng người dùng khoanh. Bản đầu lấy
    cứng `2·fp`: ở cỡ thật của app (xem trước 1598×1066, `radius` mặc định 0,012 ⇒ fp = 19 ⇒ dải
    38 px) người dùng phải khoanh cách vật HƠN 38 px thì ruột mới sống. Đo 18/09,
    vật r=40 khoanh dư 20 px: sai so với bản
    chụp 10,9/255 (đỉnh 34,9) và CHỈ 28,0% diện tích vật còn trùng bit. Kẹp thêm theo NỬA BÁN
    KÍNH NỘI TIẾP của vùng khoanh (`sau.max()`): 2,8/255 và 57,4% trùng bit. Trên ảnh THẬT (kẹp
    tóc trên `demo_train_1`, khoanh r=26) còn rõ hơn — 0,0% ⇒ 29,1% trùng bit. Bốn ca khoanh lỏng
    (`1`–`4`, fp=8) KHÔNG đổi một con số nào: ở đó `2·fp` vẫn là cái nhỏ hơn, nên cái kẹp này
    không đụng tới ca vốn đã tốt.

    CÁI GIÁ, NÓI THẲNG. Dải này vẫn tính từ đường khoanh, nên phần VÀNH NGOÀI của vật nằm trong
    dải vẫn bị khớp sáng theo đích — đó là chủ ý (mép vật ăn sáng môi trường mới thì ghép mới
    tin được), nhưng nó KHÔNG phải «ruột vật trùng bản chụp» vô điều kiện. Ca `5-khoanh-SAT-mep-vat`
    (khoanh dư 3 px) là ca LAI THUA: lỗi lõi 17,6 so với 6,4 của alpha thuần, p95 60,4 so với
    38,4 — đổi lấy vành 3,5 (alpha 10,2) và bậc ở đường khoanh 1,4 (alpha 3,4). Giữ LAI vì vành
    và đường khoanh là thứ mắt bắt trước, và vì khoanh sát mép vật là ca người dùng ít làm nhất.
    Vật bị mép khung cắt: `distanceTransform` chỉ đo tới pixel 0 CÓ MẶT trong mảnh, nên cạnh bị
    cắt không bị coi là biên vùng khoanh — nó giữ nguyên độ đặc, không bị làm mờ oan.
    """
    hard = (soft > 0.5).astype(np.uint8)
    if not hard.any():
        return dst
    lien = _patch_seamless(dst, obj, soft, fp)
    sau = cv2.distanceTransform(hard, cv2.DIST_L2, 3)
    dai = max(2, min(2 * fp, int(float(sau.max()) * 0.5)))
    t = np.clip(sau / float(dai), 0.0, 1.0)
    loi = (t * t * (3.0 - 2.0 * t))[..., None]           # smoothstep: không gãy ở hai đầu dải
    tron = np.clip(lien + (obj - lien) * loi, 0.0, 1.0)
    # VÙNG ĐỠ = ĐÚNG VÙNG KHOANH, và ruột = ĐÚNG pixel đã chụp. `seamlessClone` giải Poisson trên
    # cả hộp bao nên ngoài mặt nạ nó trả `dst` ± 1/255 chứ không trùng bit (đo 18/09: 1 572 pixel
    # lệch đúng 0,0039 quanh đích), và `a + (b − a)·1` trong float32 cũng không trả lại đúng `b`.
    # `np.where` biến hai cái «gần bằng» ấy thành «bằng tuyệt đối»; mép 1 px của `fillPoly` hoà
    # theo chính độ phủ AA của nó. Poisson đã khớp biên với `dst` nên cắt ở đây không lộ đường.
    ra = np.where(loi >= 1.0, obj, tron)
    phu = soft[..., None]
    return np.where(phu >= 1.0, ra, np.where(phu <= 0.0, dst, dst + (ra - dst) * phu))


def _move_patch(out: np.ndarray, stroke: HealStroke, soft: np.ndarray,
                box: tuple[slice, slice], fp: int, khop_hat: bool, tien_do) -> None:
    """
    DỜI một vật: chụp → lấp lỗ nguồn → đắp vào đích. SỬA `out` TẠI CHỖ (bản copy của `apply`).

    THỨ TỰ LÀ THUẬT TOÁN. Chụp TRƯỚC khi lấp, đắp SAU khi lấp: đích chồng lên nguồn (nhích vật
    một đoạn ngắn hơn chính nó) thì lỗ vẫn được lấp trọn rồi vật mới nằm đè lên — lấp sau khi
    đắp là LaMa xoá luôn nửa vật vừa đặt xuống.

    LỖ NGUỒN = vùng khoanh NỞ thêm `fp`: khoanh sát mép vật thì vành ngoài còn dính viền / bóng
    của vật, và LaMa thấy viền ấy là vẽ lại một bóng ma của vật. Đường vá là ĐÚNG đường của
    `nen` (một-lượt có memo → Ô → Telea khi model vắng), chỉ khác cái hộp NGỮ CẢNH rộng hơn
    (`MOVE_CTX`) — và làm việc trên VIEW của `out`, không chép vùng (45 MP: 82–186 MB một bản).

    ĐÍCH bị CẮT theo khung, không kéo về như `_shift_box`: kéo về là vật rơi xuống một chỗ người
    dùng không hề trỏ. Ra ngoài khung bao nhiêu thì mất bấy nhiêu; ra hẳn thì nét này còn lại
    đúng nghĩa «xoá» — không ném, không quấn vòng sang mép kia.
    """
    h, w = out.shape[:2]
    ys, xs = box
    off = stroke.offset
    dx = int(round(float(off[0]) * w))
    dy = int(round(float(off[1]) * h))

    # 1 · CHỤP vật (cỡ hộp vùng khoanh — bản sao DUY NHẤT của cả nét).
    vat = out[ys, xs].copy()

    # 2 · LẤP lỗ nguồn trong hộp ngữ cảnh.
    canh = max(ys.stop - ys.start, xs.stop - xs.start)
    le = max(fp + PATCH_PAD, int(round(canh * MOVE_CTX)))
    cy0, cy1 = max(0, ys.start - le), min(h, ys.stop + le)
    cx0, cx1 = max(0, xs.start - le), min(w, xs.stop + le)
    lo = np.zeros((cy1 - cy0, cx1 - cx0), np.float32)
    k = max(1, int(fp))
    cung = cv2.dilate((soft > 0.5).astype(np.uint8), cv2.getStructuringElement(
        cv2.MORPH_ELLIPSE, (2 * k + 1, 2 * k + 1)))
    # Hộp vùng khoanh có lề `fp + PATCH_PAD` ≥ k nên phần nở vẫn nằm trọn trong hộp ấy.
    lo[ys.start - cy0:ys.stop - cy0, xs.start - cx0:xs.stop - cx0] = np.maximum(soft, cung.astype(np.float32))
    vung = out[cy0:cy1, cx0:cx1]
    if _hop_mot_luot(lo):
        sub = np.ascontiguousarray(vung)
        va = _ai_patch(sub, lo, khop_hat)
        out[cy0:cy1, cx0:cx1] = va if va is not None else _quick_patch(sub, lo, fp)
    elif inpaint_lama.inpaint_lon_vao(vung, lo, moi_o=tien_do):
        if khop_hat:
            _khop_hat_vung(vung, lo)
    else:
        sub = np.ascontiguousarray(vung)
        rp_lui = max(fp, int(round(max(sub.shape[:2]) * TELEA_FULL_PX / 1000.0)))
        out[cy0:cy1, cx0:cx1] = _quick_patch(sub, lo, rp_lui)

    # 3 · ĐẮP vào đích, CẮT theo khung.
    ty0, tx0 = ys.start + dy, xs.start + dx
    gy0, gy1 = max(0, ty0), min(h, ty0 + vat.shape[0])
    gx0, gx1 = max(0, tx0), min(w, tx0 + vat.shape[1])
    if gy1 - gy0 < 2 or gx1 - gx0 < 2:
        return
    cat = (slice(gy0 - ty0, gy1 - ty0), slice(gx0 - tx0, gx1 - tx0))
    dich = np.ascontiguousarray(out[gy0:gy1, gx0:gx1])
    out[gy0:gy1, gx0:gx1] = _move_paste(dich, vat[cat], soft[cat], fp)


# --------------------------------------------------------------------------------------
# Cửa chính
# --------------------------------------------------------------------------------------


def apply(bgr: np.ndarray, p: HealParams | None, *,
          khop_hat: bool = False, tien_do=None) -> np.ndarray:
    """
    Chạy mọi nét đang bật, theo THỨ TỰ NGƯỜI DÙNG RÀ. Trả ảnh mới, hoặc chính `bgr` nếu không có
    nét nào (không copy — ở 45 MP một bản sao vô ích là 537 MB).

    `khop_hat` (V4 nối V3): bật thì SAU mỗi lượt LaMa (`ai` nhỏ, `ai` lớn, `nen`) rắc lại phần
    hạt còn thiếu của chỗ vá — xem `_khop_hat_vung`. MẶC ĐỊNH False nên mọi call-site cũ
    (tests, bench) trùng bit; pipeline đọc núm `heal_khop_hat` rồi truyền vào đây.

    `tien_do(i, n)` chuyển tiếp cho từng Ô của đường vá lớn — pipeline nối vào `step("heal")`
    để mỗi Ô (~2,2 s) là một tick tiến độ kiêm ĐIỂM HUỶ trên đường xuất (xem `Cancelled`).

    Thứ tự có nghĩa: rà đè lên chỗ vừa vá là chuyện bình thường, và kết quả phải giống hệt lúc
    người dùng làm việc đó. Nên KHÔNG gộp mọi nét thành một mask rồi vá một lần — gộp thì hai
    nét chồng nhau cho ra một kết quả thứ ba mà người dùng chưa từng thấy.

    Nét `ai` mà LaMa không nạp được thì rơi về đường `quick` chứ không bỏ qua: người dùng đã rà
    rồi, trả lại ảnh y nguyên là im lặng nuốt mất công của họ.

    SÁU `mode`, BỐN THUẬT TOÁN, và chúng đọc dữ liệu khác nhau chứ không chỉ khác một tham số:

        quick   mask dải theo nét  → khuếch tán Telea từ vành ngoài + trả hạt
        ai      mask dải theo nét  → LaMa sinh lại nội dung (rơi về `quick` khi model vắng)
        clone   mask dải theo nét  + hộp NGUỒN dời theo `source` → ghép tần cao/tần thấp
        patch   mask ĐA GIÁC ĐẶC   + hộp NGUỒN dời theo `offset` → Poisson
        nen     mask ĐA GIÁC ĐẶC   → LaMa theo Ô (`inpaint_lon_vao`), Telea khi model vắng
        move    mask ĐA GIÁC ĐẶC   + `offset` là NGUỒN→ĐÍCH → chụp vật, lấp lỗ như `nen`, đắp
                vào đích (`_move_patch`)
        van     mask dải theo nét  → tự chọn mảnh theo vành ở lưới chuẩn, chép vân + màng Laplace
                (`heal_van.va`, lõi C); thư viện vắng ⇒ rơi về `quick`

    `clone` và `patch` phải đọc pixel ở CHỖ KHÁC trong khung, nên chúng cắt thêm một mảnh thứ hai
    KÉO VỀ TRONG KHUNG (`_shift_box`) — đó là lý do vòng lặp này không rút gọn được thành "một
    mask, một hàm vá". `move` KHÔNG dùng `_shift_box`: nó CẮT theo khung thay vì kéo về, vì kéo
    về là thả vật xuống một chỗ người dùng không hề trỏ (xem `_move_patch`).
    """
    if not touched(p):
        return bgr
    assert p is not None
    h, w = bgr.shape[:2]
    out = bgr
    copied = False
    for stroke in p.strokes:
        if not usable(stroke):
            continue
        mode = str(getattr(stroke, "mode", "quick") or "quick")
        if mode not in MODES:
            mode = "quick"
        made = _patch_mask(out.shape[:2], stroke) if mode in ("patch", "nen", "move") \
            else _stroke_mask(out.shape[:2], stroke)
        if made is None:
            continue
        soft, box, rp = made
        if not np.any(soft > 0.5):
            continue
        if not copied:
            out = bgr.copy()
            copied = True
        ys, xs = box

        if mode == "move":
            # Tự lo cả hai đầu (lỗ nguồn + đích) và tự chọn đường LaMa một-lượt / Ô / Telea.
            _move_patch(out, stroke, soft, box, rp, khop_hat, tien_do)
            continue

        # ── VÙNG LỚN (V4): `ai`/`nen` không đậu đường một-lượt thì đi đường Ô ──────────────
        # Đứng TRƯỚC cú `ascontiguousarray` bên dưới là cố ý: bản sao ô cắt của một nét dây
        # điện trên khung 44,8 MP là 82 MB (mask 30% khung: 186 MB) — đường Ô làm việc thẳng
        # trên VIEW của `out` (bản copy apply() sở hữu), chỉ cấp phát từng cửa sổ ≤ 1536 px.
        if mode in ("ai", "nen") and not _hop_mot_luot(soft):
            vung = out[ys, xs]
            if inpaint_lama.inpaint_lon_vao(vung, soft, moi_o=tien_do):
                if khop_hat:
                    _khop_hat_vung(vung, soft)
                continue
            # LaMa vắng/gãy → Telea TRỌN mask, đè lên mọi Ô đã vá dở (cv2.inpaint chỉ đọc
            # VÀNH mask nên nội dung dở bên trong không ảnh hưởng kết quả — vùng ra nhất
            # quán một kiểu vá). `rp` bị ép sàn để `_telea_delta` thu nhỏ về ~1000 px trước
            # khi vá: Telea nguyên khổ trên mask cỡ này là hàng chục giây tới hàng phút.
            sub = np.ascontiguousarray(vung)
            rp_lui = max(rp, int(round(max(sub.shape[:2]) * TELEA_FULL_PX / 1000.0)))
            out[ys, xs] = _quick_patch(sub, soft, rp_lui)
            continue

        if mode == "van" and heal_van.va(out, stroke, soft, box, _stroke_mask):
            # HM-RT-12: sửa TẠI CHỖ trên `out` (chỉ pixel trong vết). Thư viện C vắng ⇒ `va` trả
            # False ⇒ rơi xuống đường `quick` dưới — cùng lẽ `ai` khi LaMa vắng.
            continue

        sub = np.ascontiguousarray(out[ys, xs])

        if mode == "clone":
            # Nguồn NEO VÀO ĐẦU NÉT ("aligned" của Photoshop): chấm thứ k lấy mẫu tại
            # `source + (điểm_k − điểm_0)`. Nên độ dời của cả hộp cắt cũng chính là
            # `source − điểm_0` — một phép trừ, không phải một vòng lặp theo từng chấm.
            src_xy = stroke.source
            dx = int(round((float(src_xy[0]) - float(stroke.points[0])) * w))
            dy = int(round((float(src_xy[1]) - float(stroke.points[1])) * h))
            sys_, sxs = _shift_box(box, dy, dx, h, w)
            src = np.ascontiguousarray(out[sys_, sxs])
            out[ys, xs] = _clone_patch(sub, src, soft, rp)
            continue

        if mode == "patch":
            off = stroke.offset
            dx = int(round(float(off[0]) * w))
            dy = int(round(float(off[1]) * h))
            sys_, sxs = _shift_box(box, dy, dx, h, w)
            src = np.ascontiguousarray(out[sys_, sxs])
            out[ys, xs] = _patch_seamless(sub, src, soft, rp)
            continue

        patched = None
        if mode in ("ai", "nen"):
            patched = _ai_patch(sub, soft, khop_hat)
        if patched is None:
            patched = _quick_patch(sub, soft, rp)
        out[ys, xs] = patched
    return out


def cost_estimate(p: HealParams | None) -> dict:
    """
    Dự báo thời gian cho UI — nút "xoá bằng AI" phải hiện đồng hồ NÓI THẬT.

    Lượt đầu của một phiên phải cộng phí nạp model (đo được 2 721 ms). Con số trả ra là mili
    giây; UI tự đổi ra giây.
    """
    n_ai = 0
    if p is not None:
        # `nen` cũng là một lượt LaMa (nhiều Ô thì nhiều lượt — con số ở đây là CẬN DƯỚI;
        # tiến độ theo Ô thật đọc ở `inpaint_lama.TIEN_DO` trong lúc chạy).
        n_ai = sum(1 for s in p.strokes
                   if getattr(s, "enabled", True)
                   and str(getattr(s, "mode", "")) in ("ai", "nen", "move"))
    load = 0.0 if inpaint_lama.loaded() else inpaint_lama.TYPICAL_LOAD_MS
    # Lượt gần nhất ĐO ĐƯỢC thắng con số điển hình chép sẵn: máy này, ảnh này, cỡ vết này. Chỉ
    # rơi về `TYPICAL_MS` khi phiên chưa chạy lần nào — lúc đó không có gì để đo.
    one = inpaint_lama.LAST_MS if inpaint_lama.LAST_MS > 0 else inpaint_lama.TYPICAL_MS
    return {
        "ai_strokes": n_ai,
        "ai_ms": round(load + n_ai * inpaint_lama.TYPICAL_MS, 1),
        # Cái NÚT cần con số này, không cần tổng: người dùng đang hỏi "bấm thêm một nét nữa thì
        # chờ bao lâu", không hỏi "vẽ lại cả ảnh mất bao lâu".
        "next_ai_ms": round(load + one, 1),
        "model_loaded": inpaint_lama.loaded(),
        "model_available": inpaint_lama.available(),
        "last_ai_ms": round(inpaint_lama.LAST_MS, 1),
    }


__all__ = [
    "MODES", "HealStroke", "HealParams",
    "usable", "touched", "signature", "uses_ai", "apply", "cost_estimate",
]
