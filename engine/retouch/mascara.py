"""
Mascara — ĐẬM và DÀY hàng mi THẬT, dựng trên matte sợi mi của EyelashNet.

=================================================================================================
VÌ SAO LÀ MATTE, KHÔNG PHẢI SPRITE — VÀ VÌ SAO KHÔNG SINH SỢI MỚI
=================================================================================================
Hai đường đã bị loại, cả hai vì lý do đo được chứ không vì khẩu vị:

  SPRITE (dán một bộ mi vẽ sẵn lên mí)  — dán CÙNG MỘT bộ mi cho mọi khuôn mặt, nên ai cũng ra
      một hàng mi giống nhau; và ở mắt nhắm/nheo thì mí không còn là cung cong nữa nên sprite
      trượt hẳn ra khỏi mí. Đây đúng là kiểu "dán decal" mà cả repo đang tránh.

  SINH SỢI MỚI (đẩy matte ra để mi dài thêm) — đã đo: đẩy matte ra ngoài KHÔNG làm mi dài thêm,
      0%. Lý do là hiển nhiên khi nhìn vào phép toán: chỗ đẩy tới KHÔNG CÓ alpha, mà nhân một
      cường độ với alpha = 0 thì ra 0. Muốn mi dài thật phải VẼ sợi mới theo hướng sợi cũ — đó
      là một model sinh ảnh khác, không phải việc của tầng này.

Còn lại đúng một việc làm được và làm thật: có matte TỪNG SỢI MI CỦA CHÍNH NGƯỜI ĐÓ thì
  · ĐẬM = hạ L* trong matte → sợi đang xám thành sợi đen, đúng thứ mascara làm ngoài đời;
  · DÀY = nở matte VUÔNG GÓC với sợi ~1 px → sợi to ra mà không dài ra.
Cả hai đều bám đúng sợi thật, nên mắt nhắm / mắt nheo / mi thưa đều ra kết quả của chính người
đó chứ không phải của người mẫu trong bộ sprite.

=================================================================================================
LÔNG MÀY — RỦI RO SỐ MỘT CỦA MODEL NÀY, VÀ HAI LỚP CHẶN
=================================================================================================
EyelashNet chuốt CẢ LÔNG MÀY. Không phải phỏng đoán: trên matte thô ở crop rộng, trung vị 48%
khối alpha là lông mày (đo lúc khảo sát ứng viên 31/07), và tự đo
lại ở đây trên crop 2×eye_w vẫn thấy tới 27.2% khối là mày (demo_train_7, mắt phải, trimap
"toàn chưa biết"). Tô đậm nhầm lông mày là hỏng ảnh ngay lập tức và rất khó ngờ.

Nên có HAI lớp chặn, cùng đứng trên MỘT con số hình học `GATE`:

  1. TRIMAP DỰNG TỪ LANDMARK — giết ở ĐẦU VÀO. Ngoài `GATE × eye_w` tính từ vòng mí, trimap
     đặt kênh 0 ("chắc chắn là nền"). Model không còn được phép đoán ở đó. Đo được: rò mày
     rơi từ 27.2% xuống 0.0–0.7%.
  2. CỔNG CỨNG SAU MODEL — ép alpha ngoài `GATE × eye_w` về 0 TUYỆT ĐỐI. Lớp này thừa trong
     mọi ca đã đo, và nó phải thừa: nó là LỜI HỨA, không phải phép lọc. Một model đổi bản,
     một trimap dựng sai, một khuôn mặt lạ — cổng vẫn giữ. Test `test_mascara.py` đo đúng nó.

VÌ SAO KHÔNG CÓ KÊNH 2 ("chắc chắn là mi") TRONG TRIMAP — đã thử và đã loại bằng ảnh:
vẽ một dải mỏng ch2 ôm sát vành mí làm model tô ĐẶC nguyên đường viền mắt, tức tự vẽ một
đường EYELINER giả chạy cả trên tròng trắng. Đo được: số px alpha > 0.8 nhảy 22 → 412
(demo_train_14) và 86 → 1171 (demo_train_7). Trimap ở đây vì thế chỉ có hai kênh sống:
ch1 = "chưa biết" trong dải quanh mí, ch0 = "chắc chắn nền" ở mọi chỗ khác.

=================================================================================================
GATE = 0.28 × eye_w — ĐẶT BẰNG SỐ ĐO, KHÔNG ĐOÁN
=================================================================================================
Con số này bị kẹp giữa hai ràng buộc, và nó phải nằm lọt giữa:

  TRẦN — quét CẢ 54 ảnh trong "Demo" / "Ảnh Raw demo", 108 mắt, đo khoảng cách nhỏ nhất từ đường
         skeleton LÔNG MÀY tới vòng mí (`keyframe.SKELETON`), chuẩn hoá theo eye_w:
             min 0.370 · p1 0.386 · p5 0.407 · trung vị 0.509 · max 0.675
         Tức GATE phải nằm rõ rệt DƯỚI 0.370, và 0.370 mới là ĐƯỜNG LANDMARK của mày — sợi
         mày thật còn thò xuống dưới nữa.

  SÀN — khối mi giữ lại được bao nhiêu theo bán kính (16 mắt, dải trimap cố tình nới 0.45 để
        hồ sơ không bị chính trimap cắt trước rồi ta lại đọc nhầm là "mi chỉ dài tới đây"):
             G      0.20    0.22    0.25    0.28    0.30    0.35
             min   85.1%   88.9%   93.3%   95.8%   97.0%   97.2%
             t.vị  96.3%   97.5%   98.7%   99.0%   99.2%   99.9%

  0.28 giữ ≥ 95.8% khối mi ở ca tệ nhất, và cách ca mày sát nhất 0.09 eye_w — dư 32%.

**Ghi thẳng một chỗ lệch với ghi chép cũ:** bàn giao nói "cổng 0.35×eye_w cắt sạch lông mày mà
mất 0.00% khối mi". Tự chạy lại thì KHÔNG đúng cả hai vế: ở 0.35 vẫn mất tới 2.8% khối mi
(demo_train_7 mắt phải), và quan trọng hơn — 0.35 nằm SÁT ngưỡng mày 0.370, dư chưa tới 6%.
Một ca mày thấp hơn bộ 54 ảnh này là cổng mở. Nên hạ về 0.28.

=================================================================================================
KHẾ ƯỚC HIỆU NĂNG — GIỐNG LaMa, KHÔNG GIỐNG SLIDER
=================================================================================================
Model chạy 1.30–2.19 s MỘT MẮT trên CPU máy này (đo trong venv engine thật, máy đang chạy
engine 8910 + vite). Một mặt hai mắt là ~3 s. Con số đó KHÔNG được phép nằm trên đường kéo
slider. Nên hợp đồng giống hệt `inpaint_lama`:

    matte phụ thuộc ẢNH + MẶT, KHÔNG phụ thuộc một slider nào.

Người gọi truyền vào `matte_cache` — một dict do CHÍNH NGƯỜI GỌI sở hữu (MaskCache._cache), và
slider chỉ còn blend trên matte đã có. Module này CỐ Ý không tự tạo cache toàn cục: một dict
toàn cục sẽ sống dai hơn cả ảnh, giữ vài chục MB matte của ảnh cũ và trả matte sai cho ảnh mới.

Khoá memo đã gồm khổ ảnh + hộp mắt, nên đổi độ phân giải preview/export không đọc nhầm matte cũ.

=================================================================================================
HƯỚNG DẪN NỐI VÀO PIPELINE — CHECKLIST, LÀM TRONG ~10 PHÚT
=================================================================================================
Module này CỐ Ý không import `params`/`pipeline`/`tuning`. Nối vào là 5 bước:

 1. `params.py` — thêm dataclass con và khai vào `MakeupParams` (tên trường phải khớp TỪNG CHỮ
    với bảng `P` trong `MakeupPanel.tsx` và `ParamPath` trong `app/src/lib/types.ts`):

        @dataclass
        class MascaraParams:
            amount_l: float = 0.0     # mi TRÊN, mắt trái ảnh   (0..100)
            amount_r: float = 0.0     # mi TRÊN, mắt phải ảnh
            lower_l: float = 0.0      # mi DƯỚI — MẶC ĐỊNH 0, Đại ca đã chốt "làm luôn, tắt sẵn"
            lower_r: float = 0.0
            #: BGR 0..1 — "Đen mềm" (#1A1614). KHÔNG dùng #000000: mi đen tuyệt đối là mảng
            #: dán, mi thật đen ngả nâu và vẫn còn chuyển sáng dọc sợi.
            color: list[float] = field(default_factory=lambda: [20 / 255, 22 / 255, 26 / 255])

        # trong MakeupParams:
        mascara: MascaraParams = field(default_factory=MascaraParams)

 2. `makeup.touched(p)` — thêm mascara vào điều kiện, nếu không cả stage bị bỏ qua và bốn
    thanh trượt CÂM (đúng lỗi đã trả giá 31/07 với blush/brow/highlight/contour).

 3. `pipeline.apply` — TRONG vòng lặp mặt, cùng chỗ stage makeup: SAU `skintone.tone`, TRƯỚC
    khối grain. Đặt trong `makeup.apply` là gọn nhất (mascara là một bộ phận của makeup):

        out = mascara.apply(out, [face],
                            amount_l=p.mascara.amount_l, amount_r=p.mascara.amount_r,
                            lower_l=p.mascara.lower_l,  lower_r=p.mascara.lower_r,
                            color=p.mascara.color, matte_cache=mc._cache)

    Sau `skintone.tone` vì mi phải nằm trên nền da đã xong; trước grain để hạt phủ LÊN mi
    (chống "dán decal"); trước reshape vì warp cuối — mi đi theo mắt khi bóp mặt.

 4. `MaskCache` — không phải viết property mới. Truyền thẳng `mc._cache` làm `matte_cache`;
    module tự đặt khoá tiền tố `"makeup:lash:…"`, đúng không gian tên `_memo` đang dùng.
    Nếu muốn một property cho gọn thì:

        @property
        def lash(self):
            return self._memo("makeup:lash", lambda: {})   # dict con, module tự điền

 5. `makeup.zone(p, mc)` — HỢP thêm vùng mi để grain-match phủ lên mi và để gate "Δ ngoài
    hợp-vùng = 0" không tố cáo nhầm:

        if norm(p.mascara.amount_l) > 0 or …:
            out = np.maximum(out, mascara.zone(mc.shape, [mc.face], …))

 6. UI — `MakeupPanel.tsx` đang có CHỖ GIỮ SẴN cần thay, không phải chỗ trống: dòng
    `pendingExtra: 'Mascara: EyelashNet (real lashes) — engine work in progress.'` (và cặp dịch
    của nó trong `app/src/lib/i18n.ts`). Thêm bốn thanh trượt thì phải xoá dòng đó, nếu không
    panel vừa có núm chạy được vừa báo "đang làm".

 KHÔNG CẦN LÀM (đã kiểm, còn xanh):
   · `engine/bootstrap.py` đã khai `EYELASH = ModelSpec(...)` và có trong `MODEL_SPECS`;
   · sổ giấy phép `bootstrap.NON_COMMERCIAL_OK` đã nhận `eyelash_matting_768.onnx`, và
     `tests/test_bat_bien_du_an.py` canh «models/ chỉ có model đã duyệt giấy phép».

 Núm tuning cần thêm (danh sách máy đọc được ở `PENDING_KNOBS` dưới đây): `mascara_max`,
 `mascara_gate`, `mascara_thick`, `mascara_thick_amount`. Chừng nào chưa có trong
 `EngineTuning` thì module chạy bằng hằng số ở đây — y như cách `skintone.py` treo núm.
 Thêm vào `EngineTuning` là module tự dùng ngay, không phải sửa một dòng nào ở đây.

=================================================================================================
HỆ TOẠ ĐỘ VÀ QUY ƯỚC TRÁI/PHẢI
=================================================================================================
`side="l"` là vòng mắt `keyframe.SKELETON["eye_left"]` (33/246…133 là "r", 263/466…362 là "l"),
tức ĐÚNG quy ước `Face.eye_l` / `regions["eye_l"]` của engine — không tự đặt quy ước mới.
Ảnh vào là BGR float32 0..1 (quy ước `core.to_float`), `face` ở CÙNG hệ toạ độ pixel với ảnh.
"""
from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np

from . import nha_model
from .keyframe import SKELETON
from .landmarks import Face

MODEL = Path(__file__).resolve().parent.parent / "models" / "eyelash_matting_768.onnx"

#: Khổ vào CỐ ĐỊNH của bản ONNX này (im2col và hằng số `self_mask` đều phụ thuộc khổ — mỗi
#: khổ là một file model riêng, xem GHI-NGUON của vendor).
_SIDE = 768

#: Chuẩn hoá ImageNet — hợp đồng của file .onnx, chép từ `eyelash_test.py` của vendor.
_MEAN = np.array([0.485, 0.456, 0.406], np.float32).reshape(3, 1, 1)
_STD = np.array([0.229, 0.224, 0.225], np.float32).reshape(3, 1, 1)

_SESSION = None
_FAILED = False


# --------------------------------------------------------------------------------------
# Hằng số hình học — TẤT CẢ theo eye_w hoặc IPD, không một px tuyệt đối nào
#
# Đọc qua `_k()` để ngày `EngineTuning` có trường tương ứng thì module tự dùng giá trị mới.
# Cùng cách `skintone.py` treo núm chưa có.
# --------------------------------------------------------------------------------------

#: Nửa cạnh hộp crop, × eye_w. 1.0 ⇒ hộp 2×eye_w — đủ ôm trọn cả mi trên lẫn mi dưới kể cả
#: mi rất dài, mà không kéo nguyên lông mày vào khung (crop rộng 1.1× của phiên khảo sát cố ý
#: ôm cả mày để ĐO mày; ở đây thì ngược lại, càng ít mày trong khung càng ít việc cho cổng).
CROP_HALF = 1.00

#: Ngưỡng số quyết định — giải thích đầy đủ ở `PENDING_KNOBS` ngay dưới.
GATE = 0.28
MASCARA_MAX = 0.85
THICK_IPD = 0.005
THICK_AMOUNT = 1.0

#: tên núm `EngineTuning`  →  tên HẰNG SỐ MODULE giữ giá trị đang sống.
#:
#: VÌ SAO PHẢI CÓ BẢNG NÀY thay vì để `_k` đọc thẳng số trong `PENDING_KNOBS`: bản đầu làm
#: đúng như vậy và `GATE = 0.28` ở trên trở thành MÃ CHẾT — sửa `GATE` không đổi một pixel
#: nào. Bắt được không phải nhờ đọc lại code mà nhờ phép thử phá hoại: nới cổng lên 0.80 mà
#: Δ trong vùng lông mày vẫn đúng 0.0000, tức cái thước lẽ ra phải đỏ thì lại xanh. Hai nguồn
#: sự thật cho một con số luôn kết thúc như thế. `PENDING_KNOBS` từ đây chỉ còn là BẢN MÔ TẢ
#: cho Control Center; đường chạy thật đi qua bảng này. `test_mascara.py` chốt hai bên khớp.
_KNOB_CONST: dict[str, str] = {
    "mascara_gate": "GATE",
    "mascara_max": "MASCARA_MAX",
    "mascara_thick": "THICK_IPD",
    "mascara_thick_amount": "THICK_AMOUNT",
}

PENDING_KNOBS: dict[str, tuple[float, str, str]] = {
    "mascara_gate": (GATE, "eye_w",
                     "Bán kính tính từ VÒNG MÍ mà mi được phép tồn tại — dùng cho CẢ dải "
                     "'chưa biết' của trimap lẫn cổng cứng sau model. Trần cứng là khe "
                     "mày→mí nhỏ nhất đo được trên 108 mắt: 0.370 eye_w. Nới quá số đó là "
                     "mở cửa cho model chuốt luôn lông mày."),
    "mascara_max": (MASCARA_MAX, "",
                    "Trần alpha ở slider 100. Không để 1.0: alpha 1 trên matte nghĩa là "
                    "THAY HẲN pixel bằng màu mascara, tức xoá sạch chuyển sáng dọc sợi và "
                    "biến hàng mi thành một vệt dán."),
    "mascara_thick": (THICK_IPD, "ipd",
                      "Bán kính nở matte VUÔNG GÓC sợi. 0.005×IPD ra đúng 1 px ở IPD 200 "
                      "(khổ preview) và 5 px ở IPD 1000 (khổ export) — cùng một độ dày "
                      "THỊ GIÁC ở mọi độ phân giải, đó là lý do nó theo IPD chứ không theo px."),
    "mascara_thick_amount": (THICK_AMOUNT, "×",
                             "Phần độ dày chạy theo slider. 1.0 = kéo slider vừa làm đậm vừa "
                             "làm dày; 0 = chỉ đậm, không dày."),
}

#: Số hướng lượng tử hoá của phép nở vuông góc sợi (0° · 45° · 90° · 135°).
_N_DIR = 4

#: Cổng ĐỘ MẠCH LẠC của tensor cấu trúc — dưới `_COH_LO` thì không nở, trên `_COH_HI` nở đủ.
#: Xem `thicken`: đây là thứ chặn phép nở kéo dài ĐẦU SỢI. Đặt theo số đo trên bài thử sợi
#: tổng hợp (thân 1.000 · từ đầu sợi trở ra 0.55/0.18/0.21), chừa dải mềm để không nhấp nháy.
_COH_LO, _COH_HI = 0.55, 0.85

#: Góc mắt (ngoài, trong) cho mỗi bên — chỉ dùng để lấy TÂM và BỀ NGANG mắt.
_CORNER = {"l": (263, 362), "r": (33, 133)}


def _k(t, name: str) -> float:
    """
    Đọc núm từ `EngineTuning` nếu đã có, không thì lấy HẰNG SỐ MODULE đang sống.

    Đọc qua `globals()` chứ không đọc `PENDING_KNOBS[name][0]`: tuple kia được dựng LÚC IMPORT
    nên nó là ảnh chụp, không phải giá trị. Xem chú thích của `_KNOB_CONST` để biết cái bẫy này
    đã bị bắt bằng cách nào.
    """
    v = getattr(t, name, None) if t is not None else None
    return float(v) if v is not None else float(globals()[_KNOB_CONST[name]])


def _arcs(side: str) -> tuple[tuple[int, ...], tuple[int, ...]]:
    """
    Cắt vòng mí thành CUNG TRÊN và CUNG DƯỚI tại hai góc mắt.

    Lấy vòng từ `keyframe.SKELETON` rồi cắt bằng chỉ số — KHÔNG chép tay danh sách id. Chép tay
    một bộ 16 id ở đây là dựng một nguồn sự thật thứ hai, và ngày ai đó sửa vòng bên keyframe
    thì mi trên/mi dưới lặng lẽ chia sai mà không một test nào đỏ.

    Cung đi từ góc NGOÀI tới góc TRONG theo đúng thứ tự vòng là cung TRÊN — đúng với cả hai
    bên trong bảng của MediaPipe (bên "l" ra 466/388…398, bên "r" ra 246/161…173, đều là mí
    trên). `test_mascara.py` chốt lại điều này bằng phép đo theo góc nghiêng đầu, để nó không
    còn là một câu khẳng định suông.
    """
    ring = SKELETON["eye_left" if side == "l" else "eye_right"][0][0]
    outer, inner = _CORNER[side]
    i0, i1 = ring.index(outer), ring.index(inner)
    upper = ring[i0:i1 + 1] if i0 < i1 else ring[i0:] + ring[:i1 + 1]
    lower = ring[i1:] + ring[:i0 + 1] if i0 < i1 else ring[i1:i0 + 1]
    return upper, lower


def available() -> bool:
    """
    Có model trên đĩa và chưa từng thất bại khi nạp.

    KHÔNG ném khi thiếu model — người gọi rơi về "không làm gì", y hệt `inpaint_lama.available`.
    Một máy chưa tải model 100 MB vẫn phải mở được app và kéo được mọi slider khác.
    """
    return MODEL.exists() and not _FAILED


def _session():
    global _SESSION, _FAILED
    if _SESSION is None and not _FAILED:
        try:
            import onnxruntime as ort
            # KHÔNG đặt `intra_op_num_threads`: đo được ép tay còn HẠI (mặc định 1.24 s,
            # ép 8–10 luồng thành 1.73 s) — ort tự chọn theo số nhân HIỆU NĂNG, ép tay là
            # rải việc sang cả nhân tiết kiệm điện của M-series.
            _SESSION = ort.InferenceSession(str(MODEL), providers=["CPUExecutionProvider"])
        except Exception:
            _FAILED = True
    return _SESSION


def loaded() -> bool:
    """Phiên model mi đã nằm trong RAM chưa — `nha_model` chỉ nhả thứ đã nạp."""
    return _SESSION is not None


def reset() -> None:
    """Thả phiên model mi (HM-AI-13, làn R 26/09) — lượt sau nạp lại; `_FAILED` giữ nguyên (thiếu model vẫn là thiếu).
    Matte đã tính nằm trong memo `MaskCache` của phiên ảnh (`makeup:lash:`), không mất."""
    global _SESSION
    _SESSION = None


# --------------------------------------------------------------------------------------
# Hình học vùng mắt
# --------------------------------------------------------------------------------------


def eye_geometry(face: Face, side: str) -> tuple[np.ndarray, float]:
    """Tâm mắt (2,) và bề ngang mắt `eye_w` (px) — hai đại lượng mọi thứ khác quy về."""
    outer, inner = _CORNER[side]
    a, b = face.pts[outer].astype(np.float64), face.pts[inner].astype(np.float64)
    return (a + b) / 2.0, float(np.hypot(*(a - b)))


def eye_box(face: Face, side: str) -> tuple[int, int, int, int]:
    """
    Hộp crop `(x0, y0, x1, y1)` quanh một mắt — HÀM THUẦN của `face`, không đọc ảnh.

    Tách ra làm hàm công khai vì `lash_matte` trả matte theo khổ CROP chứ không full-frame, nên
    người gọi cần biết dán vào đâu. Full-frame là lựa chọn đắt vô lý ở đây: một matte float32
    cỡ ảnh 6000×4000 là 96 MB CHO MỘT MẮT, trong khi hộp mắt ở cùng ảnh đó chỉ ~2 MB — mà phần
    ngoài hộp thì theo đúng định nghĩa của cổng là 0 hết.
    """
    c, ew = eye_geometry(face, side)
    half = max(12.0, ew * CROP_HALF)
    # Cạnh tính MỘT LẦN rồi cộng vào gốc, chứ không làm tròn riêng hai mép. Làm tròn riêng
    # thì `round(cx+half) - round(cx-half)` phụ thuộc phần lẻ của tâm, nên hộp ra 161×162 —
    # hộp không vuông, mà mọi trường ở dưới (khoảng cách, trimap) đều dựng vuông (n,n) và
    # vỡ ngay ở phép gán mask. Đã trả giá đúng lỗi này một lần.
    n = max(8, int(round(2.0 * half)))
    x0, y0 = int(round(c[0] - half)), int(round(c[1] - half))
    return (x0, y0, x0 + n, y0 + n)


def _crop(bgr: np.ndarray, box) -> np.ndarray:
    """
    Cắt theo hộp, đệm REPLICATE khi hộp tràn ra ngoài ảnh.

    Đệm chứ không cắt cụt: cắt cụt làm hộp mất tính vuông, mà bước sau resize về 768×768 vuông
    — tức mắt bị kéo méo trước khi vào model. Model học trên mi không méo.
    """
    x0, y0, x1, y1 = box
    h, w = bgr.shape[:2]
    sub = bgr[max(0, y0):min(h, y1), max(0, x0):min(w, x1)]
    pl, pt = max(0, -x0), max(0, -y0)
    pr, pb = max(0, x1 - w), max(0, y1 - h)
    if sub.size == 0:
        return np.zeros((max(1, y1 - y0), max(1, x1 - x0), 3), bgr.dtype)
    if pl or pt or pr or pb:
        sub = cv2.copyMakeBorder(sub, pt, pb, pl, pr, cv2.BORDER_REPLICATE)
    return sub


def _poly_in_box(face: Face, ids, box, scale: float) -> np.ndarray:
    """Toạ độ một chuỗi landmark, đổi về hệ của hộp crop rồi nhân tỉ lệ về khổ đích."""
    p = face.pts[list(ids)].astype(np.float64) - (box[0], box[1])
    return (p * scale).astype(np.int32)


def _ring_dist(n: int, face: Face, side: str, box, chains=None) -> np.ndarray:
    """
    Trường khoảng cách (px của khổ n) tới vòng mí — hoặc tới các cung được chỉ định.

    Dùng `distanceTransform` trên ảnh đã vẽ đường: rẻ hơn hẳn tính khoảng-cách-tới-đa-giác cho
    từng pixel, và đây là trường được dùng lại ba lần (trimap · cổng · chia trên/dưới) nên nó
    phải rẻ.
    """
    scale = n / float(box[2] - box[0])
    m = np.zeros((n, n), np.uint8)
    if chains is None:
        ring = SKELETON["eye_left" if side == "l" else "eye_right"][0][0]
        cv2.polylines(m, [_poly_in_box(face, ring, box, scale)], True, 255, 1)
    else:
        for ids in chains:
            cv2.polylines(m, [_poly_in_box(face, ids, box, scale)], False, 255, 1)
    if not m.any():                      # vòng suy biến (mặt cực nhỏ) → coi như xa vô cùng
        return np.full((n, n), 1e9, np.float32)
    return cv2.distanceTransform(255 - m, cv2.DIST_L2, 3)


# --------------------------------------------------------------------------------------
# Tiền xử lý — hợp đồng của file .onnx, numpy thuần
# --------------------------------------------------------------------------------------


def _norm_image(bgr_u8: np.ndarray) -> np.ndarray:
    """BGR uint8 (S,S,3) → (1,3,S,S) float32 RGB đã /255 và chuẩn hoá ImageNet."""
    x = bgr_u8[:, :, ::-1].transpose(2, 0, 1).astype(np.float32) / 255.0
    return ((x - _MEAN) / _STD)[None].astype(np.float32)


def _trimap(n: int, dist: np.ndarray, radius_px: float) -> np.ndarray:
    """
    Trimap one-hot (1,3,n,n): ch1 = "chưa biết" trong bán kính, ch0 = "chắc chắn nền" ngoài.

    KHÔNG có ch2 — xem khối "VÌ SAO KHÔNG CÓ KÊNH 2" ở đầu file. Dựng one-hot thẳng ở đây
    thay vì đi qua nhãn uint8 rồi ngưỡng lại như vendor: vendor cần ngưỡng vì họ đọc trimap từ
    FILE ẢNH: ta dựng từ landmark nên biết chính xác pixel nào thuộc kênh nào, thêm một vòng
    mã hoá-giải mã qua 0/128/255 chỉ là thêm một chỗ để sai.
    """
    oh = np.zeros((3, n, n), np.float32)
    unknown = dist <= radius_px
    oh[1][unknown] = 1.0
    oh[0][~unknown] = 1.0
    return oh[None]


# --------------------------------------------------------------------------------------
# Matte
# --------------------------------------------------------------------------------------


@nha_model.dung("mascara")
def _run_matte(bgr: np.ndarray, face: Face, side: str, t=None):
    """
    Một lượt suy luận cho MỘT mắt. Trả `(alpha, w_up, box)` ở khổ HỘP CROP, hoặc None.

    Chạy MỘT LẦN cho cả mi trên lẫn mi dưới rồi mới chia — chia sau là chia trên cùng một
    matte, còn chạy hai lượt là trả 1.3–2.2 s để lấy về hai matte hơi khác nhau ở chỗ giao
    nhau, tức vừa đắt gấp đôi vừa sinh đường nối.
    """
    sess = _session()
    if sess is None:
        return None
    box = eye_box(face, side)
    bw = box[2] - box[0]
    if bw < 8:
        return None
    _, ew = eye_geometry(face, side)
    if ew < 4.0:
        return None

    sub = _crop(bgr, box)
    u8 = np.clip(sub * 255.0, 0, 255).astype(np.uint8) if sub.dtype != np.uint8 else sub
    crop = cv2.resize(u8, (_SIDE, _SIDE), interpolation=cv2.INTER_AREA)

    gate = _k(t, "mascara_gate")
    scale = _SIDE / float(bw)
    dist_hi = _ring_dist(_SIDE, face, side, box)
    tri = _trimap(_SIDE, dist_hi, gate * ew * scale)

    try:
        alpha = sess.run(None, {"image": _norm_image(crop), "trimap": tri})[0][0, 0]
    except Exception:
        global _FAILED
        _FAILED = True
        return None

    return _ve_hop(alpha, face, side, box, t)


def _ve_hop(alpha: np.ndarray, face: Face, side: str, box, t=None):
    """
    Phần SAU model của `_run_matte`: alpha vuông ở khổ BẤT KỲ → `(alpha, w_up, box)` ở khổ hộp `box`, đã ép cổng và
    chia mi trên/dưới theo hình học của `face`. Tách riêng cho `gieo_matte` (matte của khổ khác thu về khổ này).
    """
    bw = box[2] - box[0]
    _, ew = eye_geometry(face, side)
    gate = _k(t, "mascara_gate")
    # Về khổ hộp. INTER_AREA khi thu nhỏ (trung bình hoá — sợi mảnh không nhấp nháy), LINEAR
    # khi phóng to (AREA lúc phóng chỉ là nearest, sinh bậc thang trên sợi).
    interp = cv2.INTER_AREA if bw < alpha.shape[1] else cv2.INTER_LINEAR
    a = np.clip(cv2.resize(alpha, (bw, box[3] - box[1]), interpolation=interp), 0.0, 1.0)

    # ── CỔNG CỨNG: ngoài GATE×eye_w là 0 TUYỆT ĐỐI ──────────────────────────────────
    # Ép ở khổ HỘP chứ không ở khổ 768 rồi mới resize: resize sau khi ép sẽ trải một chút
    # alpha ra ngoài biên cổng, và "một chút" thì không phải là lời hứa nữa.
    dist = _ring_dist(bw, face, side, box)
    a[dist > gate * ew] = 0.0

    # ── Chia MI TRÊN / MI DƯỚI theo cung nào GẦN HƠN ────────────────────────────────
    # Chia theo cung gần nhất chứ không theo nửa mặt phẳng qua hai góc mắt: ở mắt nhắm/cụp,
    # mí trên hạ xuống dưới đường nối hai góc mắt, nên nửa-mặt-phẳng sẽ gán mi TRÊN thành mi
    # DƯỚI — đúng ca mà cả tính năng này phải sống sót.
    up_ids, lo_ids = _arcs(side)
    d_up = _ring_dist(bw, face, side, box, chains=[up_ids])
    d_lo = _ring_dist(bw, face, side, box, chains=[lo_ids])
    # Chuyển tiếp MỀM trên bề rộng ~0.02 eye_w: biên cứng giữa hai nửa sẽ hiện thành một
    # vạch khi hai slider trên/dưới lệch nhau.
    soft = max(1.0, 0.02 * ew)
    w_up = np.clip(0.5 + (d_lo - d_up) / (2.0 * soft), 0.0, 1.0).astype(np.float32)
    return a.astype(np.float32), w_up, box


def gieo_matte(nguon: dict, bgr_nguon: np.ndarray, face_nguon: Face,
               dich: dict, bgr: np.ndarray, face: Face, t=None) -> None:
    """
    GIEO memo matte của (ảnh, mặt) ĐÍCH từ memo của CÙNG mặt ở khổ khác (làn Z, 25/09): phiên tương tác 992 phái sinh
    từ phiên nét 1600 lấy matte mi nét thu về hộp mắt khổ tạm (`_ve_hop`: ép lại cổng + chia trên/dưới ở hình học
    đích) thay vì chạy model (768 cố định ⇒ ~615 ms MỖI MẮT dù khổ nhỏ — 51 % giá làm ấm lạnh, làn B đo).
    Chỉ KHUNG TẠM dùng. Lệch so với tự chạy model ở khổ tạm: ảnh Boss @992 469 px > 2/255 (max 11,3/255), toàn ở hộp
    mắt — và GẦN khung nét hơn (ảnh demo @560: 552 so với 1 121 px > 2/255 ở hộp mắt; model trên hộp mắt ~34 px phóng
    lên 768 còn xa nét hơn cả khung nét TẮT mascara).
    Chỉ đọc `nguon` bằng `get` (nguyên tử, an toàn từ luồng nền); không đè khoá đích đã có; bỏ qua mắt nguồn None
    (đích tự chạy — mắt hỏng/không model thì hỏng nhanh).
    """
    for side in ("l", "r"):
        got = nguon.get(_cache_key(bgr_nguon, face_nguon, side))
        kd = _cache_key(bgr, face, side)
        if got is None or kd in dich:
            continue
        box = eye_box(face, side)
        if box[2] - box[0] < 8 or eye_geometry(face, side)[1] < 4.0:
            continue                      # đích quá nhỏ: `_run_matte` tự trả None, không chạy model
        bn = eye_box(face_nguon, side)
        k = max(bgr.shape[:2]) / max(bgr_nguon.shape[:2])
        if abs((box[2] - box[0]) - round((bn[2] - bn[0]) * k)) > 1:
            continue                      # hộp chạm sàn 12 px ở một khổ ⇒ hai hộp không co cùng tỉ lệ: matte sẽ giãn/lệch
        dich[kd] = _ve_hop(got[0], face, side, box, t)


def _cache_key(bgr: np.ndarray, face: Face, side: str) -> str:
    """
    Khoá memo. Tiền tố `"makeup:lash"` để nằm đúng không gian tên `MaskCache._memo`.

    Gộp khổ ảnh + hộp mắt vào khoá: dict là của người gọi, mà người gọi có thể vô tình dùng
    lại một dict cho hai độ phân giải (preview 900 px và export đầy khổ). Khoá trần
    `"makeup:lash:l"` khi đó trả matte của khổ kia — sai lệch lặng lẽ, khó ngờ nhất trong họ.
    """
    h, w = bgr.shape[:2]
    return f"makeup:lash:{side}:{h}x{w}:{'_'.join(map(str, eye_box(face, side)))}"


def lash_matte(bgr: np.ndarray, face: Face, *, side: str, lower: bool = False,
               matte_cache: dict | None = None, t=None) -> np.ndarray | None:
    """
    Matte alpha 0..1 của hàng mi MỘT bên, khổ = HỘP MẮT (`eye_box(face, side)`).

    `side` ∈ {"l","r"} theo đúng quy ước `Face.eye_l`/`regions["eye_l"]` của engine.
    `lower=False` ⇒ mi TRÊN, `lower=True` ⇒ mi DƯỚI. Cả hai lấy từ CÙNG một lượt suy luận.

    Trả `None` khi không chạy được (thiếu model · onnxruntime hỏng · mắt quá nhỏ) — KHÔNG ném,
    người gọi tự bỏ qua.

    `matte_cache` là dict do NGƯỜI GỌI sở hữu, phải ứng với đúng một (ảnh, mặt) — xem khối
    "KHẾ ƯỚC HIỆU NĂNG" ở đầu file.
    """
    key = _cache_key(bgr, face, side)
    got = matte_cache.get(key) if matte_cache is not None else None
    if got is None:
        got = _run_matte(bgr, face, side, t)
        if matte_cache is not None:
            # Ghi cả None: một mắt đã hỏng thì lượt sau vẫn hỏng, và mỗi lần thử lại là
            # thêm ~1.5 s cho một kết quả đã biết.
            matte_cache[key] = got
    if got is None:
        return None
    a, w_up, _box = got
    return a * ((1.0 - w_up) if lower else w_up)


# --------------------------------------------------------------------------------------
# Nở VUÔNG GÓC SỢI — phần "dày"
# --------------------------------------------------------------------------------------


def _dir_kernels(r: int) -> list[np.ndarray]:
    """
    Bốn phần tử cấu trúc hình ĐOẠN THẲNG ở 0° · 45° · 90° · 135°, mỗi đoạn chạm tới MÉP
    của cửa sổ (2r+1)².

    Chuẩn hoá theo chuẩn CHEBYSHEV (`/max(|cos|,|sin|)`) chứ không theo chuẩn Euclid, và đây
    là chỗ đã đo ra sai lệch thật: chia theo Euclid thì đoạn 45° chỉ với tới pixel (1,1) —
    cách tâm √2 chứ không phải r — nên sợi CHÉO dày lên 2.89× trong khi sợi NGANG dày lên
    4.92× ở cùng bán kính. Mi mọc theo mọi hướng, nên một phép nở mạnh yếu tuỳ hướng là một
    phép nở sai. Chebyshev kéo đoạn chéo ra đủ 2r+1 bậc, thu chênh lệch đó lại còn ~13%.

    Phần dư ~13% là GIỚI HẠN CỦA LƯỚI VUÔNG, không phải lỗi còn sót: hai pixel kề nhau theo
    đường chéo cách nhau √2, nên một đoạn chéo 2r+1 bậc chỉ dày được (2r+1)/√2 theo phương
    vuông góc. Muốn hết hẳn thì phải bỏ hình thái học mà đi đường trường-khoảng-cách dị hướng
    — đắt hơn nhiều cho một chênh lệch dưới nửa pixel ở bán kính 1–5 px đang dùng.
    """
    n = 2 * r + 1
    ks = []
    for b in range(_N_DIR):
        th = np.pi * b / _N_DIR
        c, s = np.cos(th), np.sin(th)
        d = np.array([c, s]) * r / max(abs(c), abs(s))
        k = np.zeros((n, n), np.uint8)
        cv2.line(k, tuple(np.round([r - d[0], r - d[1]]).astype(int)),
                 tuple(np.round([r + d[0], r + d[1]]).astype(int)), 1, 1)
        k[r, r] = 1
        ks.append(k)
    return ks


def thicken(alpha: np.ndarray, radius_px: int) -> np.ndarray:
    """
    Nở matte theo hướng VUÔNG GÓC với sợi — làm mi DÀY mà không làm mi DÀI.

    Nở đẳng hướng (dilate hình tròn) cũng làm sợi to ra, nhưng nó kéo dài luôn cả ĐẦU SỢI, tức
    lặng lẽ làm đúng cái việc "sinh sợi mới" đã bị loại vì không có cơ sở — mi dài thêm ra từ
    hư không, và ở đầu sợi thì alpha vốn thấp nên phần kéo dài đó ra một cái chóp mờ trông như
    bẩn ảnh chứ không như mi.

    Hướng sợi lấy từ TENSOR CẤU TRÚC: J = blur([[gx², gxgy],[gxgy, gy²]]), vector riêng trội của
    J là hướng GRADIENT, mà gradient thì vuông góc với sợi — nên nở DỌC THEO vector riêng trội
    chính là nở vuông góc sợi. Dùng tensor chứ không dùng thẳng gradient vì gradient đổi dấu hai
    bên một sợi mảnh và triệt tiêu nhau khi làm mượt; tensor bình phương lên nên không đổi dấu.

    Góc được lượng tử hoá về 4 hướng rồi nở 4 lần, chọn theo bin của từng pixel: nở với nhân
    xoay theo từng pixel là O(số pixel × diện tích nhân) và không có hàm OpenCV nào làm, còn
    4 lượt dilate trên một hộp mắt thì gần như miễn phí. Sai số góc tối đa 22.5°, ở bán kính
    1–5 px là dưới một pixel — nhỏ hơn chính thứ đang đo.

    CỔNG ĐỘ MẠCH LẠC — và vì sao KHÔNG có nó thì phép nở tự phản bội chính mình:
    ở ĐẦU SỢI, gradient không còn vuông góc sợi nữa mà toả ra mọi phía, nên vector riêng trội
    quay về DỌC THEO sợi và phép nở kéo dài đúng cái đầu sợi mà nó hứa không đụng tới. Đây
    không phải lo xa: bài thử sợi ngang tổng hợp bắt được ngay, sợi dài 41 px nở ra thành
    45 px. Độ mạch lạc `(λ₁−λ₂)/(λ₁+λ₂)` phân biệt sạch hai chỗ đó — đo trên chính bài thử ấy:
    thân sợi 1.000, còn từ đầu sợi trở ra 0.55 · 0.18 · 0.21. Nở theo cổng MỀM 0.55→0.85 thay
    vì ngưỡng cứng: matte thật có sợi mảnh chồng nhau, một ngưỡng cứng sẽ tắt/bật nhấp nháy
    dọc một sợi và để lại vệt đứt quãng.
    """
    r = int(radius_px)
    if r < 1 or not np.any(alpha > 0):
        return alpha
    gx = cv2.Sobel(alpha, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(alpha, cv2.CV_32F, 0, 1, ksize=3)
    # Làm mượt tensor trên đúng bề rộng đang nở: mượt quá thì mất hướng của sợi lẻ, ít quá
    # thì hướng nhiễu theo từng pixel và bin nhảy loạn dọc một sợi.
    ks = (2 * r + 1) | 1
    jxx = cv2.GaussianBlur(gx * gx, (ks, ks), 0, borderType=cv2.BORDER_REPLICATE)
    jyy = cv2.GaussianBlur(gy * gy, (ks, ks), 0, borderType=cv2.BORDER_REPLICATE)
    jxy = cv2.GaussianBlur(gx * gy, (ks, ks), 0, borderType=cv2.BORDER_REPLICATE)
    theta = 0.5 * np.arctan2(2.0 * jxy, jxx - jyy)          # hướng gradient trội, mod π
    b = np.round((theta % np.pi) / (np.pi / _N_DIR)).astype(np.int32) % _N_DIR

    tr = jxx + jyy
    coh = np.where(tr > 1e-12,
                   np.sqrt((jxx - jyy) ** 2 + 4.0 * jxy * jxy) / np.maximum(tr, 1e-12), 0.0)
    w = np.clip((coh - _COH_LO) / (_COH_HI - _COH_LO), 0.0, 1.0)
    w = (w * w * (3.0 - 2.0 * w)).astype(np.float32)        # smoothstep

    grown = alpha.copy()
    for i, k in enumerate(_dir_kernels(r)):
        d = cv2.dilate(alpha, k)
        sel = b == i
        grown[sel] = np.maximum(grown[sel], d[sel])
    return alpha + (grown - alpha) * w


# --------------------------------------------------------------------------------------
# Render
# --------------------------------------------------------------------------------------


def _weight(bgr: np.ndarray, face: Face, side: str, amt_up: float, amt_lo: float,
            matte_cache, t) -> tuple[np.ndarray, tuple[int, int, int, int]] | None:
    """Trọng số per-pixel `alpha × cường độ` cho một mắt, ở khổ hộp. None nếu không có matte."""
    key = _cache_key(bgr, face, side)
    got = matte_cache.get(key) if matte_cache is not None else None
    if got is None:
        got = _run_matte(bgr, face, side, t)
        if matte_cache is not None:
            matte_cache[key] = got
    if got is None:
        return None
    a, w_up, box = got
    # Một matte, hai cường độ. Vì w_up + w_lo = 1, khi hai slider bằng nhau thì rút gọn về
    # đúng `a × amt` — không có đường nối nào để mà lộ.
    amt = w_up * amt_up + (1.0 - w_up) * amt_lo
    if float(amt.max()) <= 0.0:
        return None

    r = int(round(face.ipd * _k(t, "mascara_thick")))
    if r >= 1:
        # Phần DÀY chạy theo slider: ở amount thấp chỉ đậm lên, tới amount cao mới dày ra —
        # đúng thứ tự của việc chuốt mascara thật (lớp đầu bám màu, lớp sau mới lên khối).
        ka = _k(t, "mascara_thick_amount") * float(np.max([amt_up, amt_lo]))
        a = a + (thicken(a, r) - a) * np.clip(ka, 0.0, 1.0)
    return (np.clip(a, 0.0, 1.0) * amt).astype(np.float32), box


def zone(bgr: np.ndarray, faces, *, amount_l: float = 0.0, amount_r: float = 0.0,
         lower_l: float = 0.0, lower_r: float = 0.0,
         matte_cache: dict | None = None, t=None) -> np.ndarray:
    """
    HỢP mọi vùng mi đang bật, khổ ẢNH — cho `makeup.zone` gộp vào và cho grain-match phủ lên.

    Trả về đúng GIÁ ĐỠ mà `apply` ghi lên (đã gồm phần nở dày), không phải một xấp xỉ: gate
    "Δ ngoài hợp-vùng = 0" đo trên chính nó, nên trả lõi ở đây là tự tố cáo phần dày hợp lệ
    thành "rò ra ngoài".
    """
    out = np.zeros(bgr.shape[:2], np.float32)
    amts = {"l": (_amt(amount_l), _amt(lower_l)), "r": (_amt(amount_r), _amt(lower_r))}
    for face in faces or ():
        for side, (au, al) in amts.items():
            if au <= 0 and al <= 0:
                continue
            got = _weight(bgr, face, side, au, al, matte_cache, t)
            if got is None:
                continue
            w, box = got
            _accum_max(out, w, box)
    return out


def _accum_max(dst: np.ndarray, w: np.ndarray, box) -> None:
    """Ghi `max` phần hộp giao với ảnh — hộp có thể thò ra ngoài biên (đã đệm lúc crop)."""
    x0, y0, x1, y1 = box
    h, wd = dst.shape[:2]
    sx0, sy0 = max(0, x0), max(0, y0)
    sx1, sy1 = min(wd, x1), min(h, y1)
    if sx1 <= sx0 or sy1 <= sy0:
        return
    sub = w[sy0 - y0:sy1 - y0, sx0 - x0:sx1 - x0]
    np.maximum(dst[sy0:sy1, sx0:sx1], sub, out=dst[sy0:sy1, sx0:sx1])


def _amt(v) -> float:
    """Slider 0..100 → 0..1. KHÔNG HỮU HẠN → 0 — cùng luật `core.norm` (preset JSON có NaN thật)."""
    v = float(v)
    if not np.isfinite(v):
        return 0.0
    return float(np.clip(v, 0.0, 100.0)) / 100.0


def apply(bgr: np.ndarray, faces, *, amount_l: float = 0.0, amount_r: float = 0.0,
          lower_l: float = 0.0, lower_r: float = 0.0,
          color=(20 / 255, 22 / 255, 26 / 255),
          matte_cache: dict | None = None, t=None) -> np.ndarray:
    """
    Chuốt mascara: ĐẬM (hạ L* trong matte) + DÀY (nở matte vuông góc sợi).

    BẤT BIẾN PRESET RỖNG — mọi cường độ = 0 ⇒ trả về ĐÚNG MẢNG VÀO, không copy, không một
    roundtrip Lab nào. Không phải để tiết kiệm: Lab→BGR không bit-exact, nên chỉ cần đi qua
    một vòng chuyển màu là mọi pixel nhích ±1e-4 và `max|Δ| = 0.0` chết, dù mắt không thấy gì.

    `color` là BGR 0..1 (quy ước `background.color`/`LipsParams.color` — thứ tự OpenCV).

    KHÔNG BAO GIỜ LÀM SÁNG SỢI MI. Mi vốn đã tối; nếu một sợi tối hơn cả màu mascara thì kéo
    nó về màu mascara là LÀM SÁNG nó lên — mascara ngoài đời không có phép đó. Phần L* vì thế
    chỉ nhận phần âm của hiệu.
    """
    au_l, au_r = _amt(amount_l), _amt(amount_r)
    al_l, al_r = _amt(lower_l), _amt(lower_r)
    if max(au_l, au_r, al_l, al_r) <= 0.0 or not available():
        return bgr

    amts = {"l": (au_l, al_l), "r": (au_r, al_r)}
    lay: list[tuple[np.ndarray, tuple[int, int, int, int]]] = []
    for face in faces or ():
        for side, (au, al) in amts.items():
            if au <= 0 and al <= 0:
                continue
            got = _weight(bgr, face, side, au, al, matte_cache, t)
            if got is not None:
                lay.append(got)
    if not lay:
        return bgr

    # Trần "tự nhiên": slider 100 ⇒ alpha = MASCARA_MAX, không phải 1.0 (xem PENDING_KNOBS).
    gain = _k(t, "mascara_max")
    c = np.clip(np.asarray(color, np.float32).reshape(1, 1, 3), 0.0, 1.0)
    tgt = cv2.cvtColor(c, cv2.COLOR_BGR2Lab)[0, 0]
    L_t, a_t, b_t = float(tgt[0]), float(tgt[1]), float(tgt[2])

    out = bgr
    for w, box in lay:
        x0, y0, x1, y1 = box
        h, wd = bgr.shape[:2]
        sx0, sy0, sx1, sy1 = max(0, x0), max(0, y0), min(wd, x1), min(h, y1)
        if sx1 <= sx0 or sy1 <= sy0:
            continue
        ww = w[sy0 - y0:sy1 - y0, sx0 - x0:sx1 - x0] * gain
        if float(ww.max()) <= 1e-6:
            continue
        if out is bgr:
            out = bgr.copy()                 # chỉ copy khi CHẮC CHẮN sẽ ghi
        patch = out[sy0:sy1, sx0:sx1]
        lab = cv2.cvtColor(np.clip(patch, 0.0, 1.0), cv2.COLOR_BGR2Lab)
        L, a, b = lab[:, :, 0], lab[:, :, 1], lab[:, :, 2]
        # Chỉ phần ÂM: mascara làm tối, không bao giờ làm sáng (xem docstring).
        lab[:, :, 0] = L + np.minimum(L_t - L, 0.0) * ww
        lab[:, :, 1] = a + (a_t - a) * ww
        lab[:, :, 2] = b + (b_t - b) * ww
        conv = np.clip(cv2.cvtColor(lab, cv2.COLOR_Lab2BGR), 0.0, 1.0)
        # Ghi lại CHỈ nơi có matte. Blend cả mảnh là mọi pixel trong hộp nhích ±1e-4 do
        # roundtrip Lab — đủ phá gate "Δ ngoài hợp-vùng = 0" mà không ai nhìn thấy gì.
        sel = ww > 1e-5
        patch[sel] = conv[sel]
    return out


nha_model.khai("mascara", reset, loaded)

__all__ = ["MODEL", "GATE", "CROP_HALF", "PENDING_KNOBS", "available", "eye_box",
           "eye_geometry", "lash_matte", "thicken", "zone", "apply"]
