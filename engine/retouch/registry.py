"""
SỔ ĐĂNG KÝ ENGINE — bản đồ "app này có những cỗ máy nào, chúng nằm ở đâu, ai vặn được gì".

=================================================================================================
NÓ TRẢ LỜI CÂU HỎI MÀ `tuning.py` KHÔNG TRẢ LỜI ĐƯỢC
=================================================================================================
`tuning.py` đã mô tả rất kỹ TỪNG NÚM: nhãn, dải, bước, câu trợ giúp song ngữ. Nhưng nó không
biết — và không nên biết — những điều sau:

    · núm này thuộc CỖ MÁY nào (`blob_min` là của bộ dò khuyết điểm, `mls_grid` là của bộ bóp mặt)
    · cỗ máy đó chạy bằng MODEL nào, model ấy có trên đĩa không, giấy phép ra sao
    · những cỗ máy CHƯA CÓ (ví dụ cũ 04/09: khử bóng đổ, đổi hướng đèn, Grounding DINO — cả ba đã
      ACTIVE ngày 05/09; sổ nay 0 nhóm dở) — thứ không có núm nào
      để mà mô tả. *(Hai ví dụ cũ ở dòng này, «nâng ảnh» và «YOLO», đã nối thật 04/09 — sửa luôn
      chứ không để một docstring nêu tên hai thứ đang chạy làm ví dụ cho «chưa có».)*

Ba câu đó là nội dung của Trung tâm cấu hình mà Đại ca đặt hàng 31/07: 21 nhóm, mỗi nhóm nói rõ
"làm được gì" và "đang dùng engine nào", kể cả nhóm chưa có gì để sau này chỉ cần nối backend.

=================================================================================================
VÌ SAO LÀ PYTHON CHỨ KHÔNG PHẢI MỘT FILE JSON
=================================================================================================
Một bảng JSON tĩnh sẽ chết im lặng theo đúng cái cách repo này đã trả giá nhiều lần:

  1. **Gõ sai tên núm.** JSON ghi `"blob_minimum"` thì UI hiện một hàng trống, không ai biết.
     Ở đây mỗi `ParamSpec` (dựng qua `_D(...)`) **kiểm `hasattr(EngineTuning, ...)` NGAY LÚC IMPORT
     MODULE NÀY** — sai một chữ là ném, và vì `service.py` import file này lười nên phát ném rơi vào
     lượt `GET /registry` đầu tiên: HTTP 500 kèm câu chỉ đúng chỗ phải sửa (đo 26/08/2026; xem khối
     trên `_ten_cap_module`). Đây đúng bài học `mascara._KNOB_CONST`: hai nguồn sự thật cho một con
     số luôn kết thúc bằng mã chết.
  2. **Trạng thái phải ĐO, không phải khai.** "Model có trên đĩa không" là câu hỏi của lúc CHẠY,
     không phải của lúc viết file. `snapshot()` đi hỏi đĩa mỗi lần serve.
  3. **Số không được tồn tại hai nơi.** Registry KHÔNG chép lại default/min/max/step/label/help —
     chúng đã đi ra qua `/tuning`. UI ghép hai bảng bằng `key`. Sổ này chỉ mang phần MỚI: nhóm,
     engine, và (đợt 2) mô tả tăng/giảm + cảnh báo.

=================================================================================================
BA THỨ SỔ NÀY CỐ Ý KHÔNG LÀM
=================================================================================================
  · **Không kẹp giá trị.** Kẹp cứng [lo, hi] đã nằm ở `EngineTuning.from_dict` và không đổi.
  · **Không đọc/ghi giá trị.** Đọc là `GET /tuning`, ghi là `PUT /tuning`, y như cũ.
  · **Không quyết định gì lúc chạy pipeline.** Không module xử lý ảnh nào import file này —
    nó chỉ phục vụ `GET /registry`. Sổ tra cứu mà làm thay việc của engine thì lần sau sửa
    engine sẽ phải sửa hai chỗ.

Source of the grouping: Boss's decision of 23 GROUPS, not 21 — «căn mặt» (face alignment) merged into
«dò mặt» (face detection), plus Bóp mặt (reshape) · Trang điểm (makeup) · Tự động phân tích (auto
analysis), because 46 knobs had no home in the 21-group list.
"""
from __future__ import annotations

import ast
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from .tuning import EngineTuning

MODELS = Path(__file__).resolve().parent.parent / "models"
#: Thư mục `retouch/` — nơi tìm module đích của mọi trích dẫn `constant:` / `literal:`.
_GOI = Path(__file__).resolve().parent

# ═════════════════════════════════════════════════════════════════════════════════════════════
# TRẠNG THÁI — sáu chữ, dùng cho cả engine lẫn nhóm
# ═════════════════════════════════════════════════════════════════════════════════════════════
#: Có engine chạy thật, đang được pipeline gọi.
ACTIVE = "active"
#: Có một phần: engine chạy nhưng chưa phủ hết ý nghĩa của nhóm (vd Lighting mới có D&B 2D,
#: chưa có relight thật).
PARTIAL = "partial"
#: Model + module ĐÃ CÓ nhưng tầng gọi bị treo có chủ ý.
#: HÔM NAY KHÔNG ENGINE NÀO MANG CHỮ NÀY (soát 23/08/2026). Ví dụ cũ ghi ở đây là LaMa «theo
#: lệnh 30/07» — cờ treo ấy đã được gỡ từ lâu ở tầng gọi (blemish + wrinkle gọi thật), nên
#: chính dòng chú thích này từng là chỗ giữ lời khai sai lâu nhất. Giữ hằng lại vì UI
#: (`ControlCenter.tsx`) và `test_registry.py` đều biết năm chữ; đừng nêu tên engine ở đây nữa
#: — nêu tên là hẹn ngày nói dối lần nữa.
SUSPENDED = "suspended"
#: Chưa có backend. Có entry ở đây để ngày nối chỉ việc đổi trạng thái, UI không phải sửa.
PENDING = "pending"
#: Chưa có và cũng chưa chắc cần — giữ chỗ để không ai phải hỏi lại "app có cái này không".
PLANNED = "planned"


@dataclass(frozen=True)
class EngineRef:
    """Một cỗ máy — model AI hoặc thuật toán thuần."""

    name: str
    module: str
    status: str
    license: str
    #: Tên file trong `models/`. None = thuật toán thuần, không cần model.
    model_file: str | None = None
    note_vi: str = ""
    note_en: str = ""


@dataclass(frozen=True)
class WarnRule:
    """
    Một lời NHẮC khi giá trị rơi vào vùng "hợp lệ nhưng dại".

    KHÔNG PHẢI PHÉP KẸP. Kẹp cứng [lo, hi] đã nằm ở `EngineTuning.from_dict` và không đổi; luật
    ở đây bắt loại lỗi khác hẳn — con số nằm trong dải cho phép, engine nhận, không có gì hỏng,
    mà kết quả thì tệ đi hoặc máy chậm hẳn. Án lệ đã trả giá: `mls_grid = 512` là giá trị hoàn
    toàn hợp lệ và nó làm engine chậm **7 lần** trong im lặng suốt nhiều ngày.

    Đại ca chốt 01/08: **CHỈ NHẮC, VẪN CHO LƯU**. Người dựng preset studio có quyền thử thứ bất
    thường; việc của app là nói trước hậu quả, không phải giành quyền quyết định.

    `when` cố ý là một TỪ KHOÁ chứ không phải biểu thức chuỗi để `eval`: một biểu thức chuỗi thì
    phía giao diện phải tự dựng bộ phân tích cú pháp, và bộ ấy sẽ lặng lẽ hiểu sai một luật nào
    đó vào ngày người ta viết luật thứ ba mươi.

        gt / ge / lt / le / eq   so `value` với giá trị núm
        inverted                 núm là một CẶP [lo, hi] mà lo > hi — mask rỗng, không phải hẹp
    """

    when: str
    level: str                      # 'warn' (vàng — chậm/lệch) | 'danger' (đỏ — hỏng kết quả)
    msg_vi: str
    msg_en: str
    value: float | None = None

    def __post_init__(self) -> None:
        if self.when not in {"gt", "ge", "lt", "le", "eq", "inverted"}:
            raise ValueError(f"registry: WarnRule.when={self.when!r} không phải từ khoá đã định")
        if self.when != "inverted" and self.value is None:
            raise ValueError(f"registry: WarnRule.when={self.when!r} phải có `value`")
        if self.level not in {"warn", "danger"}:
            raise ValueError(f"registry: WarnRule.level={self.level!r} phải là 'warn' hoặc 'danger'")


def _W(when: str, level: str, vi: str, en: str, value: float | None = None) -> WarnRule:
    return WarnRule(when=when, level=level, msg_vi=vi, msg_en=en, value=value)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# CỔNG TRÍCH DẪN — «núm này đang nằm ở đâu» phải là một địa chỉ MÁY KIỂM ĐƯỢC
# ═════════════════════════════════════════════════════════════════════════════════════════════
# VÌ SAO CÓ KHỐI NÀY (rà 26/08/2026, đo tay từng dòng đích):
# Trường `source` từng ghi địa chỉ theo DÒNG — `"constant:strayhair.py:39"`. Trong 14 trích dẫn
# kiểu ấy, **12 trỏ sai**: một cái lệch 3 602 dòng (`session_limit` trỏ `pipeline.py:1969`,
# hằng thật ở `:5571`), một cái trỏ vào DÒNG TRỐNG (`stray_bg_min_len` → `strayhair.py:104`),
# sáu cái lệch 46 dòng, và bốn cái `export_*` trỏ vào một BẢNG ĐO TỐC ĐỘ rồi hứa những hằng
# KHÔNG HỀ TỒN TẠI. Chuỗi này đi thẳng ra `GET /registry` và hiện trong Trung tâm cấu hình, nên
# người nhận bàn giao mở đúng dòng ấy sẽ kết luận sai về engine.
#
# Không ai làm sai cả — số dòng RỮA theo mọi lần chèn một chú thích ở phía trên, còn cổng tự
# kiểm của file này chỉ soi `source == "tuning"`, nên mọi chuỗi `"constant:…"` trôi tự do suốt
# nhiều đợt sửa. Đây đúng bài học §C-8 «không hai nguồn sự thật» mà chính docstring đầu file
# viết ra: một địa chỉ không ai kiểm là một địa chỉ sẽ sai.
#
# CÁCH CHỮA: trỏ theo TÊN (`constant:strayhair.WORK_IPD`) và bắt máy giải cái tên đó LÚC IMPORT
# — y hệt khuôn `hasattr(EngineTuning, key)` mà file này đã tự viết cho `source="tuning"`, chỉ
# là chưa từng áp cho `constant`. Tên thì không trôi khi ai đó chèn một dòng; và nếu tên bị đổi
# hay bị xoá thật thì cổng NÉM, kèm một câu nói rõ phải sửa gì, thay vì để lại một địa chỉ nói
# dối trên giao diện.
#
# NÉM Ở ĐÂU, ĐO 26/08/2026 BẰNG CÁCH GÕ SAI MỘT TÊN RỒI CHẠY ENGINE THẬT — đừng tin câu «engine
# không khởi động» — nó SAI: `service.py` import `retouch.registry` **LƯỜI**, ngay trong thân
# `_registry_get`. Nên:
#   · engine vẫn lên bình thường, `GET /health` vẫn 200, mọi đường sửa ảnh vẫn chạy;
#   · phát đạn rơi vào lượt `GET /registry` ĐẦU TIÊN → HTTP 500, thân là đúng câu của cổng;
#   · hệ quả người dùng: MỘT màn hình Trung tâm cấu hình chết hẳn, phần còn lại của app không
#     hề hấn. Đó vẫn là chiều đúng (kêu to, không nói dối), nhưng nó KHÔNG phải một lỗi lúc
#     khởi động, và ai đi tìm nó trong log lúc boot sẽ không thấy gì.
# Muốn nó thật sự chết lúc khởi động thì phải nâng `from retouch import registry` lên đầu
# `service.py` — một việc riêng, và phải cân với lý do khiến nó được import lười ngay từ đầu.
#
# ĐỌC BẰNG AST, KHÔNG IMPORT MODULE ĐÍCH. Hai lý do, cả hai đều cứng:
#   1. `import pipeline` từ đây là kéo cv2/numpy/mediapipe vào mỗi lượt `GET /registry`, và
#      dựng một chiều phụ thuộc mới mà docstring đầu file cấm đúng theo chiều ngược lại — sổ
#      tra cứu không được dính vào đường xử lý ảnh.
#   2. Import là CHẠY mã cấp module của file kia. Cổng kiểm chính tả không được có tác dụng phụ.
# Giá phải trả: ~29 ms cho ba file (pipeline 6 431 dòng + strayhair + landmarks) một lần duy
# nhất lúc import, có `lru_cache` chặn parse lại. Engine mất ~1 giây chỉ để nạp model dò mặt.
#
# GIẢ ĐỊNH DUY NHẤT: bản cài mang theo file `.py` nguồn. Đúng với bộ này — `dong-goi-engine.sh`
# chép nguyên cây `engine/`, và `make-dmg.sh` còn CHỦ ĐỘNG dọn sạch `__pycache__`/`.pyc` khỏi
# bundle (nếu không thì seal codesign đỏ). Ngày nào đóng gói kiểu chỉ-bytecode thì khối này là
# chỗ phải sửa đầu tiên.


#: Hai dạng trích dẫn ↔ LOẠI khai báo mà chúng được phép trỏ tới. Xem `_kiem_tri_dan` về việc
#: vì sao chỉ kiểm TÊN thôi là chưa đủ.
_LOAI_HOP_LE = {"constant": "bien", "literal": "ham"}


@lru_cache(maxsize=None)
def _ten_cap_module(module: str) -> frozenset[tuple[str, str]]:
    """
    Mọi TÊN cấp module mà `retouch/<module>.py` khai, kèm LOẠI: `"ham"` · `"lop"` · `"bien"`.

    Chỉ nhìn tầng ngoài cùng (`tree.body`) đúng như ý nghĩa của «tên cấp module»: một hằng nằm
    trong thân hàm thì không phải thứ trích dẫn `constant:` được phép trỏ tới.

    LOẠI ĐI KÈM TÊN, KHÔNG PHẢI TRANG SỨC — nó là thứ vá lỗ hổng mà chính cổng này vừa để lọt
    một địa chỉ sai qua (soát 26/08/2026): `min_face_*_confidence` khai
    `literal:landmarks._detector`, và cổng cho qua vì `landmarks.py` TÌNH CỜ có một biến cache
    tên `_detector = None` ở cấp module. Hai con số ấy thật ra viết thẳng trong thân HÀM
    `_get_detector`. Trùng tên mà khác loại là đúng kiểu địa chỉ nói dối vẫn xanh — nên từ nay
    `constant:` phải trỏ vào một PHÉP GÁN và `literal:` phải trỏ vào một HÀM.
    """
    duong = _GOI / f"{module}.py"
    try:
        cay = ast.parse(duong.read_text(encoding="utf-8"), filename=str(duong))
    except OSError as exc:                      # hẹp: chỉ bắt «không đọc được file», không nuốt
        raise FileNotFoundError(                # SyntaxError của module kia phải nổi lên nguyên
            f"registry: trích dẫn trỏ tới module {module!r} nhưng không đọc được {duong} "
            f"({exc}). Gõ sai tên module, hay file đã đổi nhà?") from exc

    ten: set[tuple[str, str]] = set()
    for nut in cay.body:
        if isinstance(nut, (ast.FunctionDef, ast.AsyncFunctionDef)):
            ten.add((nut.name, "ham"))
        elif isinstance(nut, ast.ClassDef):
            ten.add((nut.name, "lop"))
        elif isinstance(nut, ast.Assign):
            for dich in nut.targets:
                if isinstance(dich, ast.Name):
                    ten.add((dich.id, "bien"))
        elif isinstance(nut, ast.AnnAssign) and isinstance(nut.target, ast.Name):
            ten.add((nut.target.id, "bien"))    # `_SESSIONS: OrderedDict[...] = OrderedDict()`
    return frozenset(ten)


def _kiem_tri_dan(key: str, source: str) -> None:
    """
    Giải một `source` kiểu `constant:<module>.<TÊN>` / `literal:<module>.<HÀM>`, ném nếu sai.

    Ném — không cảnh báo — là cố ý: một địa chỉ sai trên Trung tâm cấu hình là lời nói dối im
    lặng, và cả file này được dựng lên để lời nói dối im lặng không sống nổi qua lúc import.

    KIỂM CẢ LOẠI, KHÔNG CHỈ TÊN. `constant:` phải trỏ vào một phép GÁN cấp module, `literal:`
    phải trỏ vào một HÀM. Lý do đã trả giá ngay trong đợt dựng cổng này — xem đoạn về
    `landmarks._detector` trong docstring của `_ten_cap_module`.
    """
    loai, _, phan_con = source.partition(":")
    # Bắt riêng khuôn CŨ `constant:<file>.py:<dòng>` để câu báo lỗi nói thẳng phải làm gì —
    # `rpartition('.')` sẽ nuốt nó thành tên `'py:39'` và báo một câu khó hiểu.
    if ":" in phan_con:
        raise ValueError(
            f"registry: núm {key!r} khai source={source!r} theo khuôn CŨ (trỏ số dòng). Khuôn "
            f"ấy đã bị bỏ vì 12/14 địa chỉ của nó trôi thành sai — trỏ theo TÊN, ví dụ "
            f"'constant:strayhair.WORK_IPD'. Xem khối chú thích trên `_ten_cap_module`.")
    module, _, ten = phan_con.rpartition(".")
    if not module or not ten or "." in module:
        raise ValueError(
            f"registry: núm {key!r} khai source={source!r} sai khuôn. Phải là "
            f"'{loai}:<module>.<TÊN>' với module là một file phẳng trong `retouch/` — "
            f"ví dụ 'constant:strayhair.WORK_IPD'. Trỏ theo SỐ DÒNG đã bị bỏ (xem khối chú "
            f"thích ngay trên `_ten_cap_module`).")
    khai = dict(_ten_cap_module(module))
    if ten not in khai:
        raise AttributeError(
            f"registry: núm {key!r} khai source={source!r} nhưng `retouch/{module}.py` không "
            f"khai tên {ten!r} ở cấp module. Tên đã đổi, đã bị xoá, hay gõ sai? Sửa trích dẫn "
            f"cho khớp mã — đừng bỏ cổng này, nó chính là thứ vừa bắt được 12 địa chỉ sai.")
    can = _LOAI_HOP_LE[loai]
    if khai[ten] != can:
        doi = {"ham": "một HÀM", "lop": "một LỚP", "bien": "một phép GÁN"}
        raise TypeError(
            f"registry: núm {key!r} khai source={source!r}, nhưng `retouch/{module}.py` khai "
            f"{ten!r} là {doi[khai[ten]]} chứ không phải {doi[can]}. `constant:` dành cho HẰNG "
            f"cấp module, `literal:` dành cho giá trị viết thẳng trong THÂN HÀM — trùng tên mà "
            f"khác loại là địa chỉ trỏ nhầm chỗ (đúng ca `landmarks._detector` vs "
            f"`_get_detector` đã bắt được 26/08).")


@dataclass(frozen=True)
class ParamSpec:
    """
    Một núm thuộc nhóm này.

    `source` nói núm ấy đang SỐNG Ở ĐÂU — và đó là toàn bộ phép nối cho tương lai:

        "tuning"                     field thật của `EngineTuning`, Hub đọc/ghi được ngay
        "constant:<module>.<TÊN>"    đang là HẰNG cấp module, chưa nâng thành núm
        "literal:<module>.<HÀM>"     giá trị viết THẲNG trong thân hàm đó — không có hằng nào
                                     để mà trỏ tới, và khai như vậy là nói đúng sự thật
        "pending:<nhóm>"             đã có mô tả trong PENDING_KNOBS, chờ thêm field
        "per-image"                  là tham số của TỪNG ẢNH (preset), không phải cấu hình engine

    BA DẠNG ĐẦU ĐỀU ĐƯỢC MÁY GIẢI LÚC IMPORT MODULE NÀY, không dạng nào là chữ suông:
    `"tuning"` qua `hasattr(EngineTuning, key)` ngay dưới đây · hai dạng còn lại qua
    `_kiem_tri_dan`. Sai một chữ là ném — mà vì `service.py` import file này LƯỜI (trong thân
    `_registry_get`), phát ném ấy rơi vào lượt `GET /registry` đầu tiên thành HTTP 500, chứ
    KHÔNG phải một lỗi lúc engine khởi động; đo tay 26/08/2026. Vì sao phải thế — và vì sao
    khuôn cũ `"constant:<file>:<dòng>"` đã bị bỏ sau khi 12/14 địa chỉ của nó hoá ra trỏ sai —
    đọc khối chú thích trên `_ten_cap_module`.

    Ngày nối một núm: thêm field vào `EngineTuning` rồi đổi `source` thành `"tuning"`.
    **UI không sửa dòng nào** — đúng yêu cầu "chỉ cần nối backend sau" của Đại ca.
    """

    key: str
    source: str = "tuning"
    #: Engine CÓ ĐỌC núm này không.
    #:
    #: `False` = núm có thật trong `EngineTuning`, hiện trên màn hình, kéo được, lưu được — mà
    #: KHÔNG module xử lý ảnh nào đọc tới. Vặn nó không đổi một pixel nào. Quét toàn bộ 152 núm
    #: ngày 01/08/2026 tìm ra 15 núm như vậy: một số bị hằng số module trong chính file của nó
    #: che mất (`wrinkle.py` từng có `_RIDGE_GROW_K = 2.0` trong khi `wrinkle_ridge_grow` nằm chờ),
    #: một số là dải chuyển tiếp mềm của `auto.py` chưa bao giờ được nối.
    #:
    #: Đây là kiểu hỏng tệ nhất của repo này — im lặng. Người dùng vặn, thấy ảnh không đổi, rồi
    #: kết luận mắt mình có vấn đề chứ không nghĩ núm hỏng. Nên nó phải HIỆN RA trên giao diện,
    #: không nằm trong một dòng chú thích.
    #:
    #: TRẠNG THÁI 01/08/2026 CUỐI NGÀY: cả 15 đã nối, không núm nào còn mang cờ này. Giữ lại
    #: trường và cả đoạn văn trên vì lần sau ai đó thêm núm rồi quên sửa chỗ dùng thì đây là
    #: chỗ khai — và vì cách hỏng ấy đã xảy ra ba lần trong một ngày, nó sẽ xảy ra lần nữa.
    #: Cờ này là KHAI BÁO, không phải phép đo: khai `True` cho một núm chưa nối thì sổ nói dối
    #: đúng cái điều nó sinh ra để vạch mặt — `auto_occlusion_ref` đã ở đúng tình trạng đó tới
    #: sáng 01/08. Sửa chỗ dùng xong hãy đổi cờ, và ĐO ảnh trước khi tin.
    wired: bool = True
    #: "Tăng lên thì sao / giảm xuống thì sao" — đúng dạng câu Đại ca đặt hàng. Viết bằng HỆ QUẢ
    #: NHÌN THẤY ĐƯỢC trên ảnh, không phải bằng thuật ngữ: người vặn núm là thợ ảnh, không phải
    #: người viết engine. Trống = chưa viết (đợt 2 đang đổ dần), và giao diện chỉ đơn giản không
    #: vẽ phần đó — thà thiếu còn hơn bịa một câu nghe hợp lý mà sai.
    higher_vi: str = ""
    higher_en: str = ""
    lower_vi: str = ""
    lower_en: str = ""
    warnings: tuple[WarnRule, ...] = ()

    def __post_init__(self) -> None:
        # Chốt chặn của cả file: núm khai `source="tuning"` thì PHẢI có field cùng tên trong
        # EngineTuning. Sai một chữ là ném ngay lúc import module này — tức lượt `GET /registry`
        # đầu tiên trả 500 (xem khối trên `_ten_cap_module` về chỗ ném thật), thay vì một hàng
        # trống trên UI mà không ai biết đã mất núm nào.
        if self.source == "tuning" and not hasattr(EngineTuning, self.key):
            raise AttributeError(
                f"registry: núm {self.key!r} khai source='tuning' nhưng EngineTuning không có "
                f"field nào tên vậy. Gõ sai tên, hay núm đã bị xoá khỏi tuning.py?")
        # Cùng một luật, áp cho hai dạng còn lại: địa chỉ nào tự khai thì phải khai đúng.
        if self.source.startswith(("constant:", "literal:")):
            _kiem_tri_dan(self.key, self.source)


def _D(key: str, hi_vi: str, hi_en: str, lo_vi: str, lo_en: str,
       *warns: WarnRule, wired: bool = True) -> ParamSpec:
    """Núm CÓ mô tả hai chiều (và có thể có cảnh báo)."""
    return ParamSpec(key=key, higher_vi=hi_vi, higher_en=hi_en,
                     lower_vi=lo_vi, lower_en=lo_en, warnings=warns, wired=wired)


@dataclass(frozen=True)
class EngineGroup:
    """Một nhóm trong Hub — tương ứng một dòng trong bảng §2 của spec."""

    id: str
    title_vi: str
    title_en: str
    desc_vi: str
    desc_en: str
    status: str
    engines: tuple[EngineRef, ...] = ()
    params: tuple[ParamSpec, ...] = ()
    #: Nhóm núm của `tuning.py` được giữ làm mục con (Beauty Engine gom 8 nhóm cũ).
    subgroups: tuple[str, ...] = ()


# ═════════════════════════════════════════════════════════════════════════════════════════════
# ENGINE — khai một lần, dùng lại ở nhiều nhóm
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Vài cỗ máy phục vụ nhiều nhóm cùng lúc (selfie_multiclass vừa dò da vừa dò tóc vừa dò vật cầm).
# Khai một chỗ rồi tham chiếu lại, để hai nhóm không bao giờ mô tả lệch nhau về cùng một model.

_LANDMARKER = EngineRef(
    name="MediaPipe Face Landmarker", module="retouch/landmarks.py", status=ACTIVE,
    license="Apache-2.0", model_file="face_landmarker.task",
    note_vi="478 mốc + ma trận tư thế. Thiếu nó là KHÔNG bước chân dung nào chạy.",
    note_en="478 landmarks + pose matrix. Without it NO portrait step runs.")

_SEGMENTER = EngineRef(
    name="MediaPipe Selfie Multiclass", module="retouch/segment.py", status=ACTIVE,
    license="Apache-2.0", model_file="selfie_multiclass_256x256.tflite",
    note_vi="Chạy ở 256² — đủ cho mảng lớn (da/tóc/người/phông) và cho kênh `others` bắt VẬT "
            "CẦM, nhưng bệt biên tóc nên không dùng để ghép nền.",
    note_en="Runs at 256² — enough for coarse regions (skin/hair/body/background) and for the "
            "`others` channel that catches HELD OBJECTS, but it smears hair edges so it is "
            "never used for background replacement.")

_FACEPARSE = EngineRef(
    name="EasyPortrait SegFormer-B0", module="retouch/faceparse.py", status=ACTIVE,
    license="non-commercial", model_file="segformer-fp-1024.onnx",
    note_vi="Phân vùng theo BỘ PHẬN (da, môi, răng, mày, mắt) ở 1024. Giấy phép phi thương mại "
            "— Đại ca xác nhận 31/07/2026 app dùng nội bộ.",
    note_en="Part-level parsing (skin, lips, teeth, brows, eyes) at 1024. Non-commercial "
            "licence — confirmed 31/07/2026 that this app is internal use only.")

_SUBJECT = EngineRef(
    name="BiRefNet_lite", module="retouch/subject.py", status=ACTIVE,
    license="MIT", model_file="birefnet_lite.onnx",
    note_vi="Tách chủ thể ở 1024² cho việc ĐỔI NỀN, và chỉ việc đó. Bản đầy đủ 928 MB đã đo rồi "
            "loại: lệch 0.0022 (dưới mức nhìn thấy) mà nặng gấp 4.1 lần.",
    note_en="1024² subject cutout for BACKGROUND REPLACEMENT only. The full 928 MB build was "
            "measured then dropped: 0.0022 difference (below visible) at 4.1× the size.")

_EYELASH = EngineRef(
    name="EyelashNet (GCA-Matting)", module="retouch/mascara.py", status=ACTIVE,
    license="non-commercial", model_file="eyelash_matting_768.onnx",
    note_vi="Alpha matte TỪNG SỢI MI THẬT của chính người trong ảnh. Hướng dán mi dựng sẵn đã "
            "thử và loại — nó dán cùng một bộ mi cho mọi khuôn mặt.",
    note_en="Per-strand alpha matte of the subject's OWN lashes. The pre-made sprite approach "
            "was tried and dropped — it pastes the same lashes onto every face.")

#: LaMa — ACTIVE, chạy THẬT ở ba chỗ: `blemish._lama_patch` + `blemish._tram_lama_worker` ·
#: `wrinkle._lama_mask` (có `inpaint_lama.available()` gác, vùng mắt vẫn ở lại đường tần-số theo
#: phán quyết LAMA_SAFE 30/07) · `healing._ai_patch` và `healing.apply` (lõi Healing Tool;
#: `GET /heal/cost`, số liệu do `healing.cost_estimate` trả). Nhãn trạng thái sai không làm test
#: nào đỏ — chỉ người đọc Trung tâm điều khiển bị lừa. Địa chỉ ghi theo TÊN HÀM, không theo số
#: dòng (số dòng trôi — cùng thuốc với cổng `_kiem_tri_dan` ở dưới).
_LAMA = EngineRef(
    name="LaMa fp32", module="retouch/inpaint_lama.py", status=ACTIVE,
    license="Apache-2.0", model_file="lama_fp32.onnx",
    note_vi="Vá sinh da — model AI DUY NHẤT của nhóm chỉnh da. Chạy ở khuyết điểm (vá nốt to), "
            "nếp nhăn (rãnh sâu; vùng mắt cố ý KHÔNG đi đường này) và là lõi Healing Tool. "
            "Thiếu model thì mọi chỗ gọi tự rơi về đường thuật toán, không ném lỗi.",
    note_en="Generative skin fill — the only AI model inside the skin group. Runs for blemishes "
            "(large spots), wrinkles (deep folds; the eye area deliberately stays off this "
            "path) and is the core of the Healing Tool. Without the model every call site "
            "silently falls back to the algorithmic path.")


# ═════════════════════════════════════════════════════════════════════════════════════════════
# 23 NHÓM — theo đúng thứ tự Đại ca liệt kê 31/07
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Tiêu đề cũ ở đây ghi «21 NHÓM». Sai từ lúc các điểm quyết 31/07 chốt lại 23 (gộp «căn
# mặt» vào «dò mặt» rồi thêm Bóp mặt · Trang điểm · Tự động phân tích) — docstring đầu file đã
# kể đúng chuyện đó suốt, chỉ dòng này còn giữ con số cũ. Sửa 26/08/2026.
#
# MỤC LỤC — mỗi nhóm có một dòng mốc `# ─── NN/23 · <id> · …` cắm ngay trên `EngineGroup(` của
# nó, nên tìm nhanh bằng `grep -n '# ─── [0-9]' registry.py` hoặc nhảy thẳng tới `id="<tên>"`.
# (Cắm 26/08/2026: file 5 200+ dòng này trước đó KHÔNG có một mốc mục nào, người mới muốn tìm
# nhóm «Bóp mặt» chỉ còn cách cuộn. Mốc ghi kèm số engine/số núm để thấy ngay nhóm nào nặng.)
#
#   01 background_removal   07 beauty_engine    13 crop_engine   19 ai_models
#   02 face_detection       08 face_reshape     14 upscaler      20 auto_analysis
#   03 skin_detection       09 color_engine     15 ocr           21 logging
#   04 hair_detection       10 makeup_engine    16 export        22 debug
#   05 object_detection     11 lighting_engine  17 performance   23 future_engines
#   06 mask_generation      12 shadow_engine    18 cache
#
# BA NHÓM CHIẾM GẦN TRỌN FILE: `beauty_engine` (106 núm), `makeup_engine` (55), `auto_analysis`
# (32) và `color_engine` (23) — 216 trong 254 núm khai. Mười nhóm còn lại khai 0 núm vì chúng là
# chỗ GIỮ SẴN cho backend chưa có; xem `PENDING` / `PLANNED` ở đầu file, đó là điểm chính của cả
# màn hình Trung tâm cấu hình chứ không phải phần bỏ dở.

REGISTRY: tuple[EngineGroup, ...] = (

    # ─── 01/23 · background_removal · Tách nền · 3 engine · 5 núm ──────────────────────────────
    EngineGroup(
        id="background_removal",
        title_vi="Tách nền", title_en="Background Removal",
        desc_vi="Tách người ra khỏi phông để đổi nền, và bốn thanh làm sạch phông cũ (khử vệt, "
                "đều sáng, xoá nếp vải). Lần tách đầu của mỗi ảnh mất khoảng 9 giây — cố ý chờ "
                "cho xong chứ không vẽ dở, vì một biên tóc sai thì cả tấm thành ảnh cắt dán.",
        desc_en="Cuts the subject out for background replacement, plus the four backdrop "
                "clean-up sliders (streaks, evenness, fabric creases). The first cutout takes "
                "about 9 seconds per photo — deliberately blocking, because a wrong hair edge "
                "turns the whole frame into a paste-up.",
        status=ACTIVE,
        engines=(_SUBJECT, _SEGMENTER,
                 EngineRef(name="Tinh biên alpha", module="retouch/matting.py", status=ACTIVE,
                           license="thuật toán thuần",
                           note_vi="Kéo biên mềm bám sợi tóc sau khi có mask thô.",
                           note_en="Refines the coarse mask edge back onto individual hairs.")),
        # Năm núm dưới tầng thanh Background Blur + gỡ trộn biên tóc + hạt trả về nền. Chúng đến
        # cùng đợt phông nền 01/08 và LÀM ĐỎ bộ kiểm suốt từ đó tới giờ, vì `tuning.py` có mà sổ
        # chưa nhận — đúng loại hỏng im lặng mà gate1 sinh ra để bắt.
        params=(
            _D("bg_blur_curve_floor",
               "Thanh Background Blur trở lại thang thẳng: mỗi nấc thêm đúng một lượng mờ như "
               "nhau, dễ đoán, nhưng nửa dưới thanh (mờ nhẹ — khoảng hay dùng nhất cho ảnh "
               "studio) chỉ còn vài nấc để chọn.",
               "Background Blur goes back to a straight ramp: every step adds the same amount "
               "of blur, predictable, but the bottom half of the slider — gentle blur, the "
               "range studio work actually lives in — is left with only a few usable steps.",
               "Dồn độ phân giải về phía mờ NHẸ: nhiều nấc hơn ở đoạn hay dùng. Hạ quá thì mấy "
               "nấc đầu tiên chết hẳn — bán kính của chúng tụt dưới nửa pixel nên kéo mà ảnh "
               "không đổi gì. Đo trên demo_train_7 @1600px: 0.60 để lại ĐÚNG MỘT nấc chết, "
               "0.40 để lại ba, 0.28 để lại bốn.",
               "Packs resolution into the GENTLE end: more usable steps where the work happens. "
               "Too low and the first few steps die outright — their radius falls below half a "
               "pixel, so dragging changes nothing. Measured on demo_train_7 @1600px: 0.60 "
               "leaves EXACTLY ONE dead step, 0.40 leaves three, 0.28 leaves four.",
               _W("lt", "warn",
                  "Dưới 0.40: từ ba nấc đầu thanh trở lên không đổi nổi một pixel — người dùng "
                  "kéo mà tưởng tính năng hỏng.",
                  "Below 0.40 three or more of the first steps stop changing a single pixel — "
                  "the user drags and concludes the feature is broken.", 0.40)),
            _D("bg_blur_curve_power",
               "Nửa dưới thanh nhẹ đi và nửa trên dốc lên: chỉnh mờ nhẹ tinh tế hơn, đổi lại "
               "đoạn cuối thanh nhảy nhanh, khó dừng đúng chỗ khi muốn xoá phông thật nhiều.",
               "The lower half gets gentler and the upper half steeper: finer control over "
               "subtle blur, at the cost of the top end jumping fast and being hard to land on "
               "when you want a heavily thrown-out backdrop.",
               "Về 1.0 là thanh thẳng hoàn toàn — không còn phần cong, mỗi nấc như nhau từ đầu "
               "tới cuối.",
               "At 1.0 the response is perfectly straight — no curve left, every step equal "
               "from end to end."),
            _D("bg_unmix_eps",
               "Thận trọng hơn khi gỡ màu tóc khỏi màu phông ở biên: an toàn, không sinh quầng, "
               "nhưng sợi tóc mảnh nhạt dần đi. Đo độ đậm sợi giữ được: 0.40 → 85–86%, tức bằng "
               "đúng bản chưa hiệu chuẩn — vặn tới đó là vứt cả phép hiệu chuẩn.",
               "More cautious when separating hair colour from backdrop colour at the edge: "
               "safe, no halo, but fine strands fade. Strand density retained: 0.40 → 85–86%, "
               "exactly the uncalibrated build — turning it that far throws the calibration away.",
               "Tin phép gỡ trộn ở cả những chỗ chỉ còn một chút tóc trong cửa sổ: sợi tóc đậm "
               "và đầy hơn, nhưng dưới 0.10 thì phép sửa bị khuếch đại quá và biên tóc thành "
               "MỘT QUẦNG TỐI viền quanh đầu (đo: 0.05 → 101–107% so với mức đáng có).",
               "Trusts the unmix even where barely any hair is left in the window: fuller, "
               "denser strands, but below 0.10 the correction is over-amplified and the hair "
               "edge turns into A DARK HALO around the head (measured: 0.05 → 101–107% of the "
               "correct value).",
               _W("lt", "danger",
                  "Dưới 0.10: viền tóc bị đẩy quá 100% mức đáng có — hiện thành một quầng tối "
                  "viền quanh đầu.",
                  "Below 0.10 the hair edge is pushed past 100% of its correct density — it "
                  "shows as a dark halo around the head.", 0.10)),
            _D("bg_depth_levels",
               "Chuyển mờ giữa gần và xa mịn hơn — bức tường nghiêng hay hậu cảnh sâu không còn "
               "vành. Trên 4 lớp gần như không thấy khác nữa vì bản đồ độ sâu vốn đã trơn, mà "
               "chi phí thì tăng gần tuyến tính theo số lớp.",
               "Smoother blur transition between near and far — a slanted wall or deep backdrop "
               "stops banding. Past 4 levels there is almost nothing more to see, because the "
               "depth map is already smooth, while cost grows nearly linearly with the count.",
               "Ít lớp hơn nên nhanh hơn. Về 2 là chỉ còn 'nét' và 'mờ hết': một bức tường "
               "nghiêng sẽ hiện VÀNH — ranh giới thấy rõ giữa hai mức mờ.",
               "Fewer levels, so faster. At 2 you only get 'sharp' and 'fully blurred': a "
               "slanted wall shows BANDING — a visible seam between the two blur levels.",
               _W("le", "warn",
                  "Từ 2 lớp trở xuống: hậu cảnh có chiều sâu (tường nghiêng, phông xa dần) hiện "
                  "vành giữa hai mức mờ.",
                  "At 2 levels or fewer a backdrop with real depth (a slanted wall, a receding "
                  "set) bands between the two blur levels.", 2),
               _W("ge", "warn",
                  "Từ 7 lớp: chi phí tăng gần gấp đôi mức 4 lớp mà mắt gần như không phân biệt "
                  "được.",
                  "At 7 levels or more the cost is nearly double the 4-level build for a "
                  "difference the eye can barely find.", 7)),
            _D("bg_grain_max",
               "Phông giữ lại nhiều hạt hơn sau khi làm mờ — hoà với vùng da còn nguyên hạt. "
               "Mốc thật: phim Portra 400 quét 4000 dpi cho ~4/255 ở trung gian, máy số ISO "
               "800–1600 cho 2–5/255. Vượt xa mốc đó là phông thành nhiễu, không phải hạt.",
               "The backdrop keeps more grain after blurring — matching still-grainy skin. Real "
               "references: Portra 400 scanned at 4000 dpi gives ~4/255 in the midtones, a "
               "digital camera at ISO 800–1600 gives 2–5/255. Far beyond that the backdrop "
               "reads as noise, not grain.",
               "Phông mịn hơn. Đặt 0 là TẮT HẲN đường trả hạt — nền mịn như nhựa nằm cạnh vùng "
               "da còn nguyên hạt, và đó là dấu hiệu ghép ảnh rõ nhất có thể để lại.",
               "Smoother backdrop. At 0 grain restoration is switched OFF entirely — a "
               "plastic-smooth background next to still-grainy skin, the most blatant composite "
               "giveaway there is.",
               _W("eq", "warn",
                  "Bằng 0: nền mịn phẳng cạnh da còn hạt — dấu hiệu ghép ảnh lộ nhất.",
                  "At 0 a flat-smooth backdrop sits next to grainy skin — the most obvious "
                  "composite tell.", 0.0),
               _W("gt", "warn",
                  "Trên 10/255: vượt gấp đôi mức ồn nhất của máy số ISO 1600 — phông đọc ra là "
                  "nhiễu chứ không phải hạt phim.",
                  "Above 10/255 you are past double the noisiest ISO 1600 digital frame — the "
                  "backdrop reads as noise, not film grain.", 10.0)),
        ),
    ),

    # ─── 02/23 · face_detection · Dò mặt & căn mặt · 2 engine · 3 núm ──────────────────────────
    EngineGroup(
        id="face_detection",
        title_vi="Dò mặt & căn mặt", title_en="Face Detection & Alignment",
        desc_vi="Tìm mặt trong ảnh và dựng hệ quy chiếu cho MỌI bước chân dung: 478 mốc, khung "
                "xương 160 điểm, khoảng cách hai mắt (IPD) làm đơn vị đo. Căn mặt không phải một "
                "model riêng — nó là hệ toạ độ mà cả engine dùng chung, nên gộp chung một nhóm.",
        desc_en="Finds faces and builds the frame of reference for EVERY portrait step: 478 "
                "landmarks, a 160-point skeleton, and inter-pupil distance as the unit of "
                "measure. Alignment is not a separate model — it is the shared coordinate "
                "system, hence one group.",
        status=ACTIVE,
        engines=(_LANDMARKER,
                 EngineRef(name="Chuẩn 2 lớp (mesh + khung xương)", module="retouch/keyframe.py",
                           status=ACTIVE, license="thuật toán thuần",
                           note_vi="Vành mở rộng bao trọn mép mặt — mesh thô của MediaPipe thụt "
                                   "vào 0.24–0.51 IPD nên không dùng làm biên.",
                           note_en="Extended ring that actually reaches the face edge — the raw "
                                   "MediaPipe oval sits 0.24–0.51 IPD inside it.")),
        params=(_D("oval_points",
                   "Đường viền mặt mượt hơn khi kéo hàm — nhiều điểm hơn thì đường bao ít gợn.",
                   "Smoother face outline when the jaw is pulled — more points, fewer ripples.",
                   "Viền mặt gợn sóng lúc gọt hàm. Dưới 100 điểm là thấy rõ trên ảnh xuất.",
                   "Rippled jawline when reshaping. Below 100 points it shows on the export.",
                   _W("lt", "warn",
                      "Dưới 100 điểm: viền mặt bắt đầu gợn khi kéo hàm mạnh.",
                      "Below 100 points the jawline starts to ripple under a strong pull.",
                      100)),
                # ĐỢT 3 · viết lại mô tả cho đúng chuyên môn. Trước đợt này hai dòng dưới chỉ
                # khai tên núm, không một chữ nào nói nó làm gì, nên trên Hub
                # chúng hiện ra như hai cái tên kỹ thuật không ai đọc nổi.
                #
                # HAI NÚM NÀY VẪN LÀ HẰNG SỐ, VÀ ĐÓ KHÔNG PHẢI LƯỜI: bộ dò mặt được dựng MỘT LẦN
                # cho cả tiến trình (nạp model 3.7 MB + dựng đồ thị TFLite ≈ 1 giây) rồi dùng
                # lại cho mọi ảnh. Hai ngưỡng này là tham số LÚC DỰNG. Muốn vặn được thật thì
                # phải dựng lại bộ dò mỗi lần đổi giá trị, tức phải thêm khoá phiên bản vào chỗ
                # nhớ bộ dò — đó là sửa `landmarks.py`, ngoài phạm vi đợt này. Khai `_D` ở đây
                # để ngày nối chỉ việc đổi `constant:` thành `tuning`.
                ParamSpec(
                    key="min_face_detection_confidence", source="literal:landmarks._get_detector",
                    higher_vi="Chỉ nhận những khuôn mặt model rất chắc chắn. Ảnh nhóm có người "
                              "đứng xa, quay nghiêng nhiều hay bị che một phần sẽ bị BỎ QUA — "
                              "và mặt không được dò thì KHÔNG MỘT BƯỚC CHÂN DUNG NÀO chạy trên "
                              "người đó: không mịn da, không xoá mụn, không bóp mặt.",
                    higher_en="Only faces the model is highly certain about are accepted. In a "
                              "group shot, people standing far back, turned sharply away or "
                              "partly hidden get SKIPPED — and an undetected face means NO "
                              "PORTRAIT STEP runs on that person: no smoothing, no blemish "
                              "removal, no reshaping.",
                    lower_vi="Bắt được cả mặt nghiêng, mặt xa, mặt bị che một phần — hữu ích cho "
                             "ảnh nhóm và ảnh phóng sự. Hạ quá thì model bắt đầu dựng 'khuôn "
                             "mặt' trên những thứ KHÔNG PHẢI mặt (hoa văn phông, mặt trên áo "
                             "in, gương mặt trong tranh treo tường), và app sẽ đi làm mịn da "
                             "cho chúng.",
                    lower_en="Catches profile, distant and partly hidden faces — useful for "
                             "group and reportage shots. Too low and the model starts fitting "
                             "'faces' onto things that are NOT faces (backdrop patterns, a "
                             "printed face on a shirt, a portrait hanging on the wall), and the "
                             "app will go and smooth their skin.",
                    warnings=(
                        _W("lt", "warn",
                           "Dưới 0.25: bắt đầu dựng mốc trên vật KHÔNG PHẢI mặt — hoa văn phông, "
                           "mặt in trên áo, chân dung treo tường.",
                           "Below 0.25 landmarks start being fitted onto NON-faces — backdrop "
                           "patterns, a printed face on a shirt, a portrait on the wall.", 0.25),
                        _W("gt", "warn",
                           "Trên 0.7: mặt quay nghiêng mạnh trong ảnh nhóm bị bỏ qua, và người "
                           "đó không được chỉnh gì cả.",
                           "Above 0.7 strongly turned faces in a group shot are skipped, and "
                           "that person gets no retouching at all.", 0.7))),
                ParamSpec(
                    key="min_face_presence_confidence", source="literal:landmarks._get_detector",
                    higher_vi="Sau khi đã tìm ra mặt, model còn phải chắc chắn tới mức này thì "
                              "BỘ MỐC mới được giữ. Đây là hàng rào thứ hai và nó canh một thứ "
                              "khác hẳn: không phải 'có mặt ở đây không' mà 'bộ 478 mốc vừa "
                              "khớp có đáng tin không'. Nâng cao thì mặt bị tay/tóc/micro che "
                              "một phần bị loại, dù đã dò ra.",
                    higher_en="Once a face is found, the model must still be this confident for "
                              "the LANDMARK SET to be kept. This is the second gate and it "
                              "guards something different: not 'is there a face here' but 'is "
                              "the 478-point fit trustworthy'. Raise it and faces partly covered "
                              "by a hand, hair or a microphone are dropped even though they were "
                              "detected.",
                    lower_vi="Giữ lại bộ mốc cả khi model không chắc. Bộ mốc kém tin cậy nguy "
                             "hiểm HƠN là không có mốc: mọi vùng giải phẫu (môi, mắt, viền mặt) "
                             "đều suy từ nó, nên một bộ mốc lệch sẽ đặt son ra ngoài môi và kéo "
                             "hàm sai chỗ — mà không có gì báo lỗi.",
                    lower_en="Keeps the landmark set even when the model is unsure. An "
                             "unreliable landmark set is MORE dangerous than none: every "
                             "anatomical region (lips, eyes, face outline) is derived from it, "
                             "so a skewed fit paints lipstick outside the lips and pulls the jaw "
                             "in the wrong place — with nothing raising an error.",
                    warnings=(
                        _W("lt", "danger",
                           "Dưới 0.25: giữ lại cả bộ mốc model không tin — son ra ngoài môi, "
                           "bóp mặt sai chỗ, và không có thông báo lỗi nào.",
                           "Below 0.25 landmark sets the model does not trust are kept — "
                           "lipstick outside the lips, reshaping in the wrong place, and no "
                           "error message anywhere.", 0.25),))),
    ),

    # ─── 03/23 · skin_detection · Dò da · 3 engine · 6 núm ─────────────────────────────────────
    EngineGroup(
        id="skin_detection",
        title_vi="Dò da", title_en="Skin Detection",
        desc_vi="Quyết định chỗ nào trên ảnh được coi là DA — nền của mọi chức năng chỉnh da. "
                "Có ba tầng: phân vùng theo bộ phận (chuẩn nhất), phân vùng thô 256, và công "
                "thức màu YCrCb dự phòng. Tầng dự phòng đã đo được là sập 72–75% khi đèn ám "
                "xanh, nên nó chỉ là lưới cuối chứ không phải đường chính.",
        desc_en="Decides what counts as SKIN — the base of every skin edit. Three tiers: "
                "part-level parsing (most accurate), coarse 256 segmentation, and a YCrCb "
                "colour formula as fallback. The fallback measured 72–75% collapse under a "
                "blue cast, so it is a last resort, not the main path.",
        status=ACTIVE,
        engines=(_FACEPARSE, _SEGMENTER,
                 EngineRef(name="Dự phòng YCrCb", module="retouch/masks.py", status=ACTIVE,
                           license="thuật toán thuần",
                           note_vi="Chỉ chạy khi hai tầng trên không dùng được.",
                           note_en="Only runs when neither tier above is available.")),
        params=(
            _D("skin_feather",
               "Biên vùng da mềm hơn, khó lộ đường ranh giới — nhưng hiệu ứng bắt đầu tràn ra "
               "ngoài mặt (tóc, cổ áo).",
               "Softer skin edge, less visible boundary — but the effect starts bleeding past "
               "the face onto hair and collar.",
               "Biên sắc nét, hiệu ứng dừng đúng chỗ — nhưng dễ lộ một đường ranh giới trên má. "
               "Đây là nguyên nhân số một của viền lộ.",
               "Crisp edge, effect stops exactly where it should — but a visible boundary line "
               "on the cheek becomes likely. This is the number one cause of visible edges.",
               _W("eq", "warn",
                  "Bằng 0 là mask cứng hoàn toàn — gần như chắc chắn lộ viền quanh vùng chỉnh.",
                  "Zero means a hard mask — a visible seam around the edited area is near certain.",
                  0.0)),
            _D("skin_cb_range",
               "Nới rộng: bắt được cả da rất sáng và rất tối — nhưng dễ nhận nhầm môi và phông "
               "màu ấm là da.",
               "Wider: catches both very light and very dark skin — but easily mistakes lips and "
               "warm backdrops for skin.",
               "Siết lại: chỉ đúng tông da giữa — nhưng bỏ sót vùng má ửng và da ở rìa sáng.",
               "Tighter: only mid skin tones — but misses flushed cheeks and skin at the light edge.",
               _W("inverted", "danger",
                  "Cận dưới đang LỚN HƠN cận trên — mask da rỗng hoàn toàn, mọi chức năng chỉnh "
                  "da sẽ không làm gì cả.",
                  "The lower bound is ABOVE the upper bound — the skin mask is empty and every "
                  "skin tool silently does nothing.")),
            _D("skin_cr_range",
               "Nới rộng: ít bỏ sót da hơn — nhưng bắt nhầm môi và phông ấm nhiều hơn.",
               "Wider: misses less skin — but grabs lips and warm backdrops more often.",
               "Siết lại: sạch hơn ở phông ấm — nhưng mất vùng má ửng.",
               "Tighter: cleaner against warm backdrops — but loses flushed cheeks.",
               _W("inverted", "danger",
                  "Cận dưới đang LỚN HƠN cận trên — mask da rỗng hoàn toàn, mọi chức năng chỉnh "
                  "da sẽ không làm gì cả.",
                  "The lower bound is ABOVE the upper bound — the skin mask is empty and every "
                  "skin tool silently does nothing.")),
            _D("protect_iris",
               "Vùng cấm quanh mống mắt rộng ra — con ngươi chắc chắn không bị đụng, nhưng vùng "
               "da sát mí cũng được tha luôn.",
               "A wider no-touch zone around the iris — the pupil is certainly safe, but skin "
               "right at the lid gets skipped too.",
               "Vùng cấm hẹp lại — chỉnh được sát mí hơn, nhưng con ngươi có nguy cơ bị làm mịn "
               "hoặc méo, và đó là dấu hiệu lộ liễu nhất của ảnh đã chỉnh.",
               "A tighter no-touch zone — you can work closer to the lash line, but the pupil "
               "risks being smoothed or warped, the most obvious giveaway of a retouched photo."),
            _D("forehead_reach",
               "Vùng da phủ cao lên trán hơn, tới sát chân tóc thật — nhưng nới quá tay thì bắt "
               "sang tóc và tóc sẽ bị làm mịn.",
               "Skin coverage reaches higher up the forehead, close to the real hairline — but "
               "overshoot and it grabs hair, which then gets smoothed.",
               "Phủ thấp, an toàn với tóc — nhưng để lại một dải trán chưa chỉnh, và mắt đọc dải "
               "đó thành một đường kẻ ngang trán.",
               "Lower coverage, safe from hair — but leaves an untouched forehead band, which "
               "the eye reads as a horizontal line across the forehead.",
               _W("eq", "warn",
                  "Bằng 0 là tắt hẳn phần nới trán — đo trên bốn ảnh mẫu, mask dừng sớm 414–660 "
                  "px ở khổ xuất và để lại một đường kẻ ngang trán.",
                  "Zero disables the forehead extension — measured on four samples, the mask "
                  "stops 414–660 px short at export size, leaving a line across the forehead.",
                  0.0)),
            _D("forehead_tol",
               "Dễ dãi hơn khi nhận da — phủ được cả trán đổ bóng hoặc có tóc con che, nhưng tóc "
               "sáng màu dễ bị bắt nhầm.",
               "More permissive skin test — covers shadowed foreheads and stray-hair areas, but "
               "light-coloured hair gets caught more often.",
               "Khắt khe hơn — tóc sáng không bị bắt nhầm, nhưng trán đổ bóng sẽ bị bỏ sót.",
               "Stricter — light hair is not mistaken for skin, but shadowed foreheads get missed."),
        ),
        subgroups=("Mask",),
    ),

    # ─── 04/23 · hair_detection · Dò tóc & lông mi · 4 engine · 16 núm ─────────────────────────
    # 05/09 (feedback R2 §3.1–3.2): PARTIAL → ACTIVE SAU KHI đã làm và đo. Ba mặt nạ mà nhóm
    # dùng nay có cửa cho người xem (`POST /hair/masks`, lớp dán «Dò tóc & lông mi» ở panel
    # Chân dung), và «Phục hồi tóc» có module thật `retouch/hairrestore.py` chạy trong
    # `pipeline._portrait` (hai núm `params.hair_restore`). Bộ kiểm: `tests/test_hairrestore.py`.
    EngineGroup(
        id="hair_detection",
        title_vi="Dò tóc & lông mi", title_en="Hair & Lash Detection",
        desc_vi="Ba việc khác nhau dưới một tên, nay mỗi việc có mặt nạ RIÊNG xem được trên ảnh "
                "(bật ở nhóm «Tóc & lông mi», tab Chân dung): mảng tóc lớn (segmenter + guided "
                "filter, TRỪ da mặt — cùng mặt nạ mà nhuộm tóc và phục hồi tóc ghi lên), lông "
                "mi từng sợi (EyelashNet — cùng matte mà mascara dùng), và tóc con / tóc bay "
                "(ba nhánh dò — cùng mask mà thanh xoá tóc con vá). «Phục hồi tóc» (05/09) là "
                "hai núm không cần model mới: làm MƯỢT ngang sợi theo hướng sợi đo bằng "
                "structure tensor, và làm DÀY bằng cách kéo chỗ da đầu lộ về màu tóc lân cận — "
                "tự tắt khi tóc cùng màu da. Chưa dựng sợi MỚI (không sinh ảnh).",
        desc_en="Three jobs under one name, each now with its OWN mask visible on the photo "
                "(toggle in the 'Hair & Lashes' group, Portrait tab): the hair mass (segmenter + "
                "guided filter, minus face skin — the same mask hair dye and hair restoration "
                "write on), per-strand lashes (EyelashNet — the matte mascara uses), and stray / "
                "flyaway hairs (three detector branches — the mask the removal slider patches). "
                "'Hair Restoration' (05/09) is two model-free knobs: SMOOTH across-strand noise "
                "along the measured strand direction (structure tensor), and FULLNESS that pulls "
                "visible scalp toward the neighbouring hair colour — self-disabling when hair "
                "and skin share a colour. It does not synthesise NEW strands (no generative model).",
        status=ACTIVE,
        engines=(_EYELASH, _SEGMENTER,
                 EngineRef(name="Dò tóc con 3 nhánh", module="retouch/strayhair.py",
                           status=ACTIVE, license="thuật toán thuần",
                           note_vi="Ba nhánh riêng: trên da, trên trán, trên phông.",
                           note_en="Three separate branches: on skin, on forehead, on backdrop."),
                 EngineRef(name="Phục hồi tóc", module="retouch/hairrestore.py", status=ACTIVE,
                           license="thuật toán thuần",
                           note_vi="Mượt (dọc hướng sợi) + dày (lấp da đầu lộ) trong mặt nạ tóc, "
                                   "lưới IPD cố định 320 px nên preview = xuất (tương quan Δ "
                                   "0,91–1,00 trên 4 ảnh, 05/09). ~0,2 s/lượt ở 1600 px, ~1,3 s "
                                   "ở 45 MP. Không sinh sợi mới; tóc cùng màu da thì phần dày "
                                   "tự tắt (ffhq/41004).",
                           note_en="Smooth (along strand direction) + fullness (fill visible "
                                   "scalp) inside the hair mask, on a fixed 320 px-IPD grid so "
                                   "preview = export (delta correlation 0.91-1.00 on 4 photos, "
                                   "05/09). ~0.2 s per pass at 1600 px, ~1.3 s at 45 MP. No new "
                                   "strands; fullness disables itself when hair matches skin "
                                   "colour (ffhq/41004).")),
        params=(
            # ═══ PHỤC HỒI TÓC — SÁU HẰNG ĐÁNG VẶN (05/09) ═════════════════════════════════
            # Khai `constant:` như sáu núm tóc con bên dưới: `hairrestore.py` không đọc trường nào
            # của `EngineTuning`. Ngày nâng thành núm: thêm field rồi đổi `source` — UI không sửa.
            ParamSpec(
                key="hair_work_ipd", source="constant:hairrestore.WORK_IPD",
                higher_vi="Lưới làm việc mịn hơn: sợi mảnh hơn được xét, mỗi lượt tốn hơn theo "
                          "bình phương; preview 1600 px (IPD ~330) đã ở sát 320 nên nâng nữa là "
                          "PHÓNG preview lên trong khi bản xuất vẫn thu xuống — hai bộ nội suy "
                          "ngược chiều, đúng nguồn lệch mask 20 % mà tóc con từng đo.",
                higher_en="Finer working grid: thinner strands are considered, each pass costs "
                          "quadratically more; the 1600 px preview (IPD ~330) already sits at "
                          "320, so going higher UPSAMPLES the preview while export downsamples — "
                          "the same opposite-interpolator mismatch stray hair measured at 20%.",
                lower_vi="Nhanh hơn, nhưng dưới ~200 thì sợi thật (chu kỳ ~0,02 IPD) còn dưới "
                         "4 px và bộ lọc dị hướng không còn phân biệt được dọc với ngang sợi.",
                lower_en="Faster, but below ~200 a real strand (~0.02 IPD period) is under 4 px "
                         "and the anisotropic filter can no longer tell along from across."),
            ParamSpec(
                key="hair_sigma_along", source="constant:hairrestore.SIGMA_ALONG",
                higher_vi="Vuốt dài hơn dọc sợi: frizz biến mất mạnh hơn, nhưng cả biến thiên "
                          "bóng dọc sợi cũng bị san — đo 0,045 trên ffhq/41004: tóc thành «nhựa» "
                          "ở mức 100.",
                higher_en="Longer smoothing along the strand: frizz vanishes harder, but the "
                          "natural shine variation along a strand is flattened too — 0.045 "
                          "measured on ffhq/41004: hair turns to plastic at 100.",
                lower_vi="Giữ vân dọc sợi hơn; dưới ~0,015 IPD thì một vệt gợn dài hơn cửa sổ và "
                         "không còn gì để trải ra — thanh «mượt» gần như không đổi ảnh.",
                lower_en="Keeps more along-strand texture; below ~0.015 IPD a ripple is longer "
                         "than the window and there is nothing left to spread — the slider "
                         "barely changes the image."),
            ParamSpec(
                key="hair_smooth_max", source="constant:hairrestore.SMOOTH_MAX",
                higher_vi="Ở mức 100 bỏ nhiều nhiễu ngang sợi hơn; 1.0 là bỏ hết và tóc không "
                          "còn «thở» — cùng lý do `FILL_MAX` không phải 1.0.",
                higher_en="At 100 more across-strand noise is removed; 1.0 removes all of it "
                          "and the hair stops breathing — same reason FILL_MAX is not 1.0.",
                lower_vi="Mức 100 nhẹ tay hơn; dưới ~0,4 thì kéo hết thanh vẫn thấy frizz.",
                lower_en="Full slider is gentler; below ~0.4 frizz is still visible at 100."),
            ParamSpec(
                key="hair_fill_sep_lab", source="constant:hairrestore.FILL_SEP_LAB",
                higher_vi="Phép làm dày đòi tóc và da khác màu nhiều hơn mới chạy — an toàn hơn "
                          "cho tóc sáng, nhưng tóc nâu nhạt (sep ~30) bắt đầu bị tắt oan.",
                higher_en="Fullness demands a bigger hair/skin colour gap before it runs — safer "
                          "for light hair, but light brown hair (sep ~30) starts being refused.",
                lower_vi="Chạy cả trên tóc gần màu da; đo 14 trên ffhq/41004 (tóc vàng, sep ≈ 20): "
                         "«da đầu lộ» trùng với nửa số sợi sáng và CẢ MÁI bị nhuộm màu trung bình.",
                lower_en="Runs on hair close to skin colour; 14 measured on ffhq/41004 (blonde, "
                         "sep ≈ 20): 'visible scalp' matched half the light strands and the WHOLE "
                         "head was repainted with the average colour."),
            ParamSpec(
                key="hair_fill_area_max", source="constant:hairrestore.FILL_AREA_MAX",
                higher_vi="Cho phép vùng «da đầu lộ» chiếm phần lớn hơn của mái trước khi van "
                          "diện tích hạ cường độ — tóc thưa thật được lấp trọn, nhưng một lỗi "
                          "phân loại cũng được tô trọn.",
                higher_en="Lets 'visible scalp' cover a larger share of the hair before the area "
                          "valve throttles — truly thin hair gets fully filled, but so does a "
                          "misclassification.",
                lower_vi="Van đóng sớm — tóc rất thưa chỉ được lấp một phần.",
                lower_en="The valve closes early — very thin hair is only partly filled."),
            ParamSpec(
                key="hair_fill_edge_hi", source="constant:hairrestore.FILL_EDGE_HI",
                higher_vi="Chỉ lấp sâu trong lõi mái; đường ngôi hẹp sát chân tóc không được lấp.",
                higher_en="Fills only deep inside the hair mass; a narrow parting near the "
                          "hairline is skipped.",
                lower_vi="Lấp tới sát biên mặt nạ; dưới ~0,03 IPD thì màu tóc bị kéo ra trán "
                         "thành quầng mờ ở chân tóc (đo demo_train_1 trước khi có trọng số lõi).",
                lower_en="Fills up to the mask edge; below ~0.03 IPD hair colour bleeds onto the "
                         "forehead as a soft halo at the hairline (measured on demo_train_1 "
                         "before the interior weight existed)."),
            _D("mascara_gate",
               "Cho phép mi tồn tại xa vòng mí hơn — bắt được mi dài, nhưng tiến gần vùng lông "
               "mày và có nguy cơ chuốt luôn lông mày.",
               "Lets lashes exist further from the lid line — catches long lashes, but creeps "
               "toward the brow and risks mascara-ing the eyebrow.",
               "Bó sát vòng mí — lông mày tuyệt đối an toàn, nhưng phần ngọn mi dài sẽ bị cắt cụt.",
               "Hugs the lid line — brows are absolutely safe, but the tips of long lashes get "
               "clipped.",
               _W("gt", "warn",
                  "Trên 0.33: khe hẹp nhất giữa mày và mí đo trên 108 mắt là 0.370 — vượt gần "
                  "mức đó là mở cửa cho model chuốt luôn lông mày.",
                  "Above 0.33: the narrowest brow-to-lid gap measured across 108 eyes is 0.370 — "
                  "going near it invites the model to mascara the eyebrow.",
                  0.33)),
            _D("mascara_max",
               "Mi đậm hơn ở mức kéo hết cỡ — nhưng càng gần 1.0 thì màu càng phủ đặc, xoá sạch "
               "chuyển sáng dọc sợi và biến hàng mi thành một vệt dán.",
               "Darker lashes at full slider — but the closer to 1.0, the more it becomes flat "
               "paint, killing the light falloff along each strand and turning lashes into a decal.",
               "Mi nhẹ nhàng, sợi vẫn thấy rõ — nhưng kéo hết cỡ vẫn chưa đủ đậm cho ảnh cần "
               "mạnh.",
               "Subtle lashes with visible strands — but full slider may not be dark enough for "
               "a bold look.",
               _W("ge", "warn",
                  "Từ 1.0: mi thành một vệt màu đặc, mất hẳn chuyển sáng dọc sợi.",
                  "At 1.0 the lashes become solid paint with no light falloff along the strands.",
                  1.0)),
            _D("mascara_thick",
               "Sợi mi to ra (dày, không dài thêm) — giống chuốt nhiều lớp.",
               "Strands get thicker (not longer) — like several coats of mascara.",
               "Chỉ làm đậm màu, sợi giữ nguyên độ mảnh. Bằng 0 là tắt hẳn phần làm dày.",
               "Darkens only, strands keep their original thinness. Zero disables thickening."),
            _D("mascara_thick_amount",
               "Kéo thanh mascara vừa làm đậm vừa làm dày dần — đúng thứ tự chuốt mi thật.",
               "Dragging the mascara slider both darkens and thickens — the way real coats build.",
               "Thanh mascara chỉ làm đậm, không bao giờ làm dày.",
               "The mascara slider only darkens, never thickens."),

            # ═══ ĐỢT 3 · BỘ DÒ TÓC CON — SÁU HẰNG ĐÁNG VẶN ════════════════════════════
            # `strayhair.py` (1.310 dòng) KHÔNG đọc một trường nào của `EngineTuning`: hàm
            # nhận `t` nhưng chưa bao giờ dùng tới. Nên sáu núm dưới đây khai `constant:` chứ
            # không khai `tuning` — khai `tuning` mà module không đọc thì đúng là "núm chết",
            # thứ repo vừa mất một đợt để dọn.
            #
            # NỐI CHÚNG LÀ MỘT VIỆC NHỎ VÀ ĐÃ CÓ KHUÔN SẴN: thêm đúng hàm `_k(t, name)` kiểu
            # `skintone._k` vào `strayhair.py` rồi thay sáu chỗ đọc hằng. Không nằm trong danh
            # sách file được sửa của đợt này.
            ParamSpec(
                key="stray_work_ipd", source="constant:strayhair.WORK_IPD",
                higher_vi="Bộ dò tóc con làm việc trên lưới mịn hơn nên bắt được sợi mảnh hơn; "
                          "đổi lại mỗi lần dò tốn nhiều thời gian hơn, và quan trọng hơn: ở "
                          "lưới quá mịn thì preview PHÓNG LÊN còn bản xuất THU XUỐNG — hai bộ "
                          "nội suy ngược chiều, và đó chính là nguồn lệch mask 20% đã đo ở bản "
                          "cũ (320).",
                higher_en="Stray-hair detection runs on a finer grid and catches thinner strands; "
                          "in exchange each pass costs more, and more importantly: on too fine a "
                          "grid the preview UPSAMPLES while the export DOWNSAMPLES — two "
                          "interpolators pulling opposite ways, which is exactly the source of "
                          "the 20% mask mismatch measured on the old build (320).",
                lower_vi="Nhanh hơn và ổn định hơn giữa hai khổ; nhưng thấp quá thì một sợi "
                         "0.012 IPD mỏng hơn hai pixel và bộ dò không còn thấy nó.",
                lower_en="Faster and more stable across sizes; but too low and a 0.012 IPD strand "
                         "is under two pixels wide, so the detector stops seeing it at all."),
            ParamSpec(
                key="stray_fh_min_len", source="constant:strayhair.FH_MIN_LEN",
                higher_vi="Trên TRÁN, sợi phải dài hơn mới bị xoá: nếp nhăn trán và lông mày "
                          "thưa chắc chắn không bị nhận nhầm là tóc con — đổi lại sợi ngắn rơi "
                          "lòa xòa trên trán ở lại.",
                higher_en="ON THE FOREHEAD a strand must be longer before it is removed: "
                          "forehead lines and sparse brow hairs are certainly not mistaken for "
                          "stray hair — in exchange short wisps on the forehead stay.",
                lower_vi="Xoá được cả sợi ngắn; hạ quá thì NẾP NHĂN TRÁN bắt đầu bị vá như thể "
                         "là tóc, và đó là xoá một thứ có thật trên khuôn mặt.",
                lower_en="Even short wisps go; too low and FOREHEAD LINES start getting patched "
                         "as if they were hair, which erases something real about the face."),
            ParamSpec(
                key="stray_fh_max_width", source="constant:strayhair.FH_MAX_WIDTH",
                higher_vi="Nhận cả sợi dày hơn là 'tóc con'; nới quá thì một MẢNG tóc thật bị "
                          "coi là sợi lẻ và bị vá mất — để lại một khoảng trống giữa mái tóc.",
                higher_en="Thicker strands still count as 'stray hair'; too wide and a real LOCK "
                          "of hair is treated as a loose strand and patched away — leaving a gap "
                          "in the hair.",
                lower_vi="Chỉ sợi rất mảnh mới bị xoá — an toàn tuyệt đối cho mảng tóc, nhưng "
                         "sợi trưởng thành lòa xòa vẫn còn. Đo trên bộ demo: tóc con thật rộng "
                         "0.008–0.017 IPD.",
                lower_en="Only very fine strands are removed — completely safe for the hair mass, "
                         "but thicker loose hairs remain. Measured on the demo set: real stray "
                         "hairs are 0.008–0.017 IPD wide."),
            ParamSpec(
                key="stray_bg_min_len", source="constant:strayhair.BG_MIN_LEN",
                higher_vi="TRÊN PHÔNG, sợi phải dài hơn mới bị xoá — vệt bụi, xước phông và hạt "
                          "nhiễu chắc chắn không bị nhận nhầm; đổi lại sợi bay ngắn ở lại.",
                higher_en="ON THE BACKDROP a strand must be longer before removal — dust marks, "
                          "backdrop scuffs and noise specks are certainly not mistaken for hair; "
                          "in exchange short flyaways stay.",
                lower_vi="Xoá được cả sợi bay ngắn. Đo trên bộ demo: sợi bay thật dài "
                         "0.388–0.725 IPD và sàn 0.38 nằm ngay dưới ca ngắn nhất — hạ nữa là "
                         "bước ra khỏi khe an toàn đó và bắt đầu vá cả vết bẩn trên phông.",
                lower_en="Short flyaways go too. Measured on the demo set: real flyaways run "
                         "0.388–0.725 IPD and the 0.38 floor sits just under the shortest case — "
                         "go lower and you step out of that gap and start patching backdrop "
                         "blemishes."),
            ParamSpec(
                key="stray_bg_mad_k", source="constant:strayhair.BG_MAD_K",
                higher_vi="Trên phông, một chỗ phải nổi hơn hẳn độ gợn đo được của chính tấm "
                          "phông mới bị coi là sợi tóc — gần như không bắt nhầm, nhưng sợi mảnh "
                          "mờ trên phông tối sẽ bị bỏ qua.",
                higher_en="On the backdrop a mark must stand well above the backdrop's own "
                          "measured ripple to count as hair — almost no false catches, but faint "
                          "strands on a dark backdrop are skipped.",
                lower_vi="Bắt được cả sợi mờ; hạ quá thì hạt nhiễu và vân vải của phông vượt "
                         "ngưỡng, và bộ vá sẽ đi 'xoá tóc' khắp một tấm phông không có sợi nào.",
                lower_en="Faint strands get caught; too low and noise grain and the backdrop's "
                         "own fabric weave cross the threshold, and the patcher goes 'removing "
                         "hair' all over a backdrop that has none."),
            ParamSpec(
                key="stray_bg_max_mad", source="constant:strayhair.BG_MAX_MAD",
                higher_vi="Chấp nhận phông gợn hơn mà vẫn chạy nhánh dò trên phông. Phông càng "
                          "không phẳng (vải nhăn, phông vẽ, hậu cảnh thật) thì ngưỡng thống kê "
                          "càng vô nghĩa — nới quá là bật một nhánh dò trên nền mà nó không có "
                          "cơ sở để phân biệt sợi tóc với vân nền.",
                higher_en="Tolerates a rougher backdrop and still runs the backdrop branch. The "
                          "less flat the backdrop (creased cloth, painted canvas, a real "
                          "location), the more meaningless the statistical threshold — raise it "
                          "too far and you enable a detector on a background where it cannot "
                          "tell hair from texture.",
                lower_vi="Nhánh dò trên phông TỰ TẮT sớm hơn khi phông không đủ phẳng — an toàn "
                         "tuyệt đối, nhưng ảnh phông vải hơi gợn sẽ không được xoá sợi bay nào "
                         "và người dùng tưởng tính năng hỏng.",
                lower_en="The backdrop branch SWITCHES ITSELF OFF sooner when the backdrop is not "
                         "flat enough — completely safe, but a slightly textured cloth backdrop "
                         "gets no flyaway removal at all and the user concludes the feature is "
                         "broken."),
        ),
    ),

    # ─── 05/23 · object_detection · Dò vật thể · 2 engine · 2 núm ──────────────────────────────
    EngineGroup(
        id="object_detection",
        title_vi="Dò vật thể", title_en="Object Detection",
        desc_vi="Dò vật thể theo HAI lưới, cùng trả HỘP để bấm ở lối «Xoá vật thể» của tab AI: "
                "YOLOX dò 80 lớp COCO (người, ghế, chai, điện thoại, chậu cây…) trong 45 ms; "
                "và từ 05/09, Grounding DINO dò theo MÔ TẢ — gõ «kính, micro, bàn tay» vào ô "
                "«Tìm gì?» là ra hộp của đúng thứ ấy (~1,2 s), phủ được VẬT CHE MẶT mà 80 lớp "
                "cố định không gọi tên nổi. Hai nguồn đổ vào MỘT danh sách và một sổ chọn: bấm "
                "một dòng là hộp đi tiếp qua SAM 2.1 (nhóm 06) thành mặt nạ ÔM SÁT vật, điền "
                "sẵn cho LaMa — khỏi quét cọ kín một người lạ ở góc nền hay dò từng tấm bằng "
                "tay. Kênh phụ của bộ phân vùng (vật cầm, 11/15 ca) và cửa sổ độ sâu vẫn còn "
                "cho đường tự động không có người gõ chữ.",
        desc_en="Object detection on TWO grids, both returning BOXES to click in the AI tab's "
                "'Erase Object' path: YOLOX finds the 80 COCO classes (person, chair, bottle, "
                "phone, potted plant…) in 45 ms; and since 05/09 Grounding DINO finds objects "
                "BY DESCRIPTION — type 'glasses, microphone, hand' into 'Find what?' and the "
                "boxes of exactly those come back (~1.2 s), covering the face OCCLUDERS that a "
                "fixed 80-class list cannot name. Both sources feed ONE list and one selection "
                "ledger: tapping a row sends the box through SAM 2.1 (group 06) for a mask that "
                "HUGS the object, pre-filling LaMa — no brushing over a whole stranger, no "
                "pointing photo by photo. The segmenter's spare channel (held objects, 11/15) "
                "and the depth window remain for the automatic path where nobody types.",
        # ACTIVE từ 05/09: lời hứa «dò vật thể» nay phủ cả ca che mặt (kính, micro, bàn tay)
        # bằng đường dò theo mô tả — đo thật trên ảnh bench: kính IoU 0,98/0,94, micro 0,96, tay
        # 0,97 so với hộp vẽ tay (`tests/test_ground.py`). Trước đó nhóm đứng PARTIAL đúng vì
        # thiếu đúng nửa này, không phải vì YOLOX thiếu gì.
        status=ACTIVE,
        engines=(EngineRef(name="YOLOX-s", module="retouch/detect.py", status=ACTIVE,
                           license="Apache-2.0",
                           note_vi="80 lớp COCO ở khổ 640², ~45 ms/ảnh trên CPU (đo 04/09, kể "
                                   "cả thu ảnh 45 MP). CoreML nhanh gấp 4 mỗi lượt nhưng nạp "
                                   "mất 1,34 s nên THUA ở việc một-lượt-một-cú-bấm — mặc định "
                                   "CPU, `RETOUCH_YOLOX_EP=coreml` mở cửa cho ca chạy lô. "
                                   "GIẤY PHÉP LÀ LÝ DO CHỌN — nhưng đọc cho đúng cớ: YOLOv8/v11 "
                                   "của Ultralytics là AGPL-3.0, tức PHẢI MỞ MÃ CẢ APP cho ai "
                                   "nhận bản dựng, chứ không phải «cấm bán» (câu cũ ở đây viết "
                                   "vậy — sửa 04/09 sau khi Đại ca chốt app KHÔNG thương mại: "
                                   "chốt ấy KHÔNG gỡ ràng buộc AGPL). YOLOX của Megvii "
                                   "Apache-2.0 cả mã lẫn trọng số, và ONNX là release CHÍNH "
                                   "THỨC của repo ấy. Trọng số 36 MB nằm ở kho chung, tải qua "
                                   "Trung tâm cấu hình.",
                           note_en="80 COCO classes at 640², ~45 ms/image on CPU (measured "
                                   "04/09, including downscaling a 45 MP file). CoreML is 4× "
                                   "faster per run but costs 1.34 s to load, so it LOSES on a "
                                   "one-run-per-click job — CPU by default, "
                                   "`RETOUCH_YOLOX_EP=coreml` for batch work. THE LICENCE IS "
                                   "WHY: Ultralytics YOLOv8/v11 are AGPL-3.0, closed to a "
                                   "packaged product; Megvii's YOLOX is Apache-2.0 for both "
                                   "code and weights, and the ONNX file is that repo's own "
                                   "official release. The 36 MB weight lives in the shared "
                                   "store, downloaded from Config Hub."),
                 EngineRef(name="Grounding DINO", module="retouch/ground.py", status=ACTIVE,
                           license="Apache-2.0",
                           note_vi="CHẠY THẬT từ 05/09 — bản tiny (Swin-T + BERT, IDEA-Research "
                                   "Apache-2.0; bản xuất ONNX của onnx-community cũng khai "
                                   "Apache-2.0), 719 MB fp32 ở kho chung, tải qua Trung tâm cấu "
                                   "hình. Nó là chỗ nối mà YOLOX và SAM 2.1 đều không thay được "
                                   "— vì lý do NGƯỢC NHAU: YOLOX biết 'ở đâu có vật thuộc 80 "
                                   "lớp' nhưng 80 lớp không có 'cái kính'; SAM khoanh được BẤT "
                                   "KỲ vật nào nhưng phải có người CHỈ VÀO. Gõ chữ ⇒ hộp ⇒ SAM "
                                   "nhận hộp ⇒ mặt nạ ôm sát. ĐO 05/09 trên máy này (CPU, ORT "
                                   "1.19): ~1,2 s MỖI CỤM kể cả ảnh 45 MP (mỗi cụm một lượt "
                                   "riêng — ghép nhiều cụm vào một câu làm điểm tụt và phụ "
                                   "thuộc thứ tự gõ, đo: tay 0,44 → 0,27; trần 6 cụm), nạp "
                                   "0,45 s, huỷ cắt giữa lượt sau 0,4–0,5 s; kính IoU 0,98 và "
                                   "0,94, micro 0,96, bàn tay 0,97 so với hộp vẽ tay. ĐÃ ĐO "
                                   "RỒI MỚI CHỌN: "
                                   "OWLv2 base (Apache-2.0, 614 MB) ra hộp tương đương nhưng "
                                   "1,9–2,0 s/lượt và điểm thấp hơn (0,70 so với 0,91 trên "
                                   "kính); bản int8 của chính GDINO (204 MB) CHẬM HƠN fp32 "
                                   "(1,4 s) trên arm64 và điểm tụt; YOLO-World loại vì "
                                   "AGPL/GPL. Tokenizer BERT viết tay trong engine, không thêm "
                                   "gói nào vào venv; có bảng từ Việt → Anh cho cụm hay gõ "
                                   "(kính, micro, tay, dây chuyền…). Câu chữ tiếng Anh dò tốt "
                                   "nhất — model học bằng chú thích tiếng Anh.",
                           note_en="RUNNING since 05/09 — the tiny variant (Swin-T + BERT, "
                                   "IDEA-Research Apache-2.0; the onnx-community ONNX export "
                                   "declares Apache-2.0 too), 719 MB fp32 in the shared store, "
                                   "downloaded from Config Hub. It is the join neither YOLOX "
                                   "nor SAM 2.1 can replace — for OPPOSITE reasons: YOLOX knows "
                                   "'where a thing of the 80 classes is' but the 80 have no "
                                   "'glasses'; SAM can outline ANY object but only once a human "
                                   "POINTS at it. Type ⇒ box ⇒ SAM takes the box ⇒ tight mask. "
                                   "MEASURED 05/09 on this Mac (CPU, ORT 1.19): ~1.2 s PER "
                                   "PHRASE including a 45 MP file (one run per phrase — packing "
                                   "phrases into one sentence lowers scores and makes them "
                                   "order-dependent, measured: hand 0.44 → 0.27; cap 6 "
                                   "phrases), 0.45 s load, cancel cuts mid-run after 0.4–0.5 s; "
                                   "glasses IoU 0.98 and 0.94, microphone "
                                   "0.96, hand 0.97 against hand-drawn boxes. MEASURED BEFORE "
                                   "CHOSEN: OWLv2 base (Apache-2.0, 614 MB) gives similar boxes "
                                   "at 1.9–2.0 s per run with lower scores (0.70 vs 0.91 on "
                                   "glasses); GDINO's own int8 export (204 MB) is SLOWER than "
                                   "fp32 (1.4 s) on arm64 with lower scores; YOLO-World is out "
                                   "on AGPL/GPL. The BERT tokenizer is hand-written in the "
                                   "engine — no new venv package; a Vietnamese → English table "
                                   "covers common phrases (kính, micro, tay, dây chuyền…). "
                                   "English prompts work best — the model learnt from English "
                                   "captions.")),
        # SAM 2.1 CỐ Ý KHÔNG khai lại ở đây dù từ chiều 04/09 nó đã CHẠY THẬT và là bước kế
        # đúng của đường này (hộp YOLOX / hộp Grounding DINO → mặt nạ ôm sát). Nó có MỘT bản khai ở nhóm 06
        # `mask_generation`, và khối «ENGINE — khai một lần, dùng lại ở nhiều nhóm» đầu file cấm
        # đúng việc mô tả một model ở hai chỗ: hai chỗ là hai chỗ sẽ lệch nhau.
        params=(
            _D("auto_occlusion_max",
               "Dễ dãi hơn với vùng bị che — app vẫn tin số đo dù có tóc, tay hay dây chuyền "
               "nằm đè lên, nên tự động đề xuất được nhiều vùng hơn nhưng dễ đọc nhầm bóng của "
               "vật che thành khuyết điểm da.",
               "More tolerant of occlusion — the app still trusts a region's measurement with "
               "hair, a hand or a necklace over it, so auto-suggest covers more ground but may "
               "read the occluder's shadow as a skin flaw.",
               "Khắt khe hơn — vùng nào bị che là bỏ qua số đo, giữ nguyên mức của preset. An "
               "toàn hơn nhưng tự động đề xuất sẽ im lặng ở nhiều vùng.",
               "Stricter — any occluded region is skipped and keeps the preset value. Safer, but "
               "auto-suggest stays silent over more of the face."),
            _D("auto_occlusion_ref",
               "Coi mức che nền của mỗi vùng là cao hơn thực tế — dễ tha thứ hơn, ít vùng bị loại.",
               "Treats each region's baseline occlusion as higher than it is — more forgiving, "
               "fewer regions rejected.",
               "Coi mức che nền thấp hơn thực tế — khắt khe hơn. Lưu ý vùng đuôi mắt LÚC NÀO "
               "cũng có hàng mi nằm trong, nên hạ quá tay là loại oan chính vùng đó.",
               "Treats baseline occlusion as lower than it is — stricter. Note the outer-eye "
               "region ALWAYS has lashes in it, so pushing this down wrongly rejects that region."),
        ),
    ),

    # ─── 06/23 · mask_generation · Dựng mặt nạ · 4 engine · 2 núm ──────────────────────────────
    EngineGroup(
        id="mask_generation",
        title_vi="Dựng mặt nạ", title_en="Mask Generation",
        desc_vi="Xưởng chung trả lời câu 'vùng X nằm ở đâu trên ảnh này' cho mọi chức năng, và "
                "giữ kết quả lại để không tính đi tính lại. Mặt nạ phụ thuộc ẢNH và KHUÔN MẶT, "
                "KHÔNG phụ thuộc vị trí thanh trượt — nên kéo thanh không làm tính lại mặt nạ.",
        desc_en="The shared workshop answering 'where is region X in this photo' for every "
                "feature, and caching the answer. Masks depend on the IMAGE and the FACE, NOT "
                "on slider positions — so dragging a slider never recomputes them.",
        status=ACTIVE,
        engines=(EngineRef(name="Kho mặt nạ", module="retouch/masks.py", status=ACTIVE,
                           license="thuật toán thuần",
                           note_vi="Bộ nhớ đệm theo ảnh+mặt.",
                           note_en="Cache keyed by image + face."),
                 EngineRef(name="Vùng khuôn mặt", module="retouch/faceregions.py", status=ACTIVE,
                           license="thuật toán thuần",
                           note_vi="API chuẩn cho mọi module hỏi vùng.",
                           note_en="The standard API every module asks."),
                 EngineRef(name="Che chắn khi bóp mặt", module="retouch/protect.py",
                           status=ACTIVE, license="thuật toán thuần",
                           note_vi="Giữ tóc, tai, phông và VẬT CẦM đứng yên khi kéo mặt.",
                           note_en="Keeps hair, ears, backdrop and HELD OBJECTS still while the "
                                   "face is warped."),
                 # ⚠️ NHÃN ĐÃ ĐỔI THEO SỰ THẬT 04/09 chiều: mục cũ tên «SAM2», nay là
                 # «SAM 2.1 tiny» — đúng bản đang chạy. Cỡ model là một lựa chọn ĐÃ ĐO (xem
                 # `segment_anything.py`), không phải một chi tiết bỏ được: «SAM2» trơn để
                 # người đọc tưởng đang có bản large 900 MB.
                 EngineRef(name="SAM 2.1 tiny", module="retouch/segment_anything.py",
                           status=ACTIVE, license="Apache-2.0 (bản xuất ONNX không khai riêng)",
                           note_vi="CHẠY THẬT từ 04/09 chiều. Bấm một chấm lên vật ⇒ mặt nạ ôm "
                                   "sát nó, đổ thẳng vào cùng sổ nét mà cây cọ và hộp YOLOX "
                                   "đang dùng; chấm thêm bằng cọ tô bớt là «không phải cái "
                                   "này». Đo trên ảnh thật của bench: IoU 0,886 và 0,945 so "
                                   "với mặt nạ chủ thể BiRefNet, tràn ra nền 1,2 % và 2,1 %. "
                                   "MẤU CHỐT LÀ BỘ NHỚ ĐỆM: encoder chạy MỘT LẦN cho mỗi ảnh "
                                   "(~0,64 s) rồi được giữ lại, nên mỗi cú chấm sau chỉ tốn "
                                   "decoder ~15 ms — đo được 890 ms → 20 ms, nhanh gấp 44. "
                                   "CPU, không CoreML: CoreML chậm gấp đôi ở encoder và NGÃ "
                                   "hẳn ở decoder khi gợi ý không có hộp. GIỚI HẠN THẬT: chấm "
                                   "âm KHÔNG đục được lỗ giữa một vật mà SAM tin là một khối "
                                   "liền (đo: co 0,8 %) — việc ấy là của cọ tô bớt. Trọng số "
                                   "149 MB, BỐN file, nằm ở kho chung, tải qua Trung tâm cấu "
                                   "hình. GIẤY PHÉP: SAM 2.1 của Meta là Apache-2.0 cả mã lẫn "
                                   "trọng số; bản xuất ONNX dùng ở đây là của onnx-community "
                                   "và thẻ model ấy không khai giấy phép riêng — ghi rõ chỗ "
                                   "khác ấy thay vì làm tròn.",
                           note_en="LIVE since the afternoon of 04/09. Dab a point on a thing "
                                   "and the mask hugs it, feeding the same stroke list the "
                                   "brush and the YOLOX box already use; an eraser-brush dab "
                                   "means 'not this'. Measured on real bench photos: IoU 0.886 "
                                   "and 0.945 against BiRefNet's subject mask, 1.2 % and 2.1 % "
                                   "spill onto the background. THE CACHE IS THE POINT: the "
                                   "encoder runs ONCE per image (~0.64 s) and is kept, so every "
                                   "later dab costs only the decoder ~15 ms — measured 890 ms → "
                                   "20 ms, 44× faster. CPU, not CoreML: CoreML is 2× slower on "
                                   "the encoder and FAILS outright on the decoder when the "
                                   "prompt carries no box. REAL LIMIT: a negative dab does NOT "
                                   "punch a hole through an object SAM reads as one whole thing "
                                   "(measured: 0.8 % shrink) — that is the eraser brush's job. "
                                   "The 149 MB weight is FOUR files in the shared store, "
                                   "downloaded from Config Hub. LICENCE: Meta's SAM 2.1 is "
                                   "Apache-2.0 for code and weights; the ONNX export used here "
                                   "is onnx-community's and its model card declares no licence "
                                   "of its own — said plainly rather than rounded off.")),
        params=(
            _D("warp_fade_in",
               "Biến dạng giữ nguyên biên độ xa ra ngoài viền mặt hơn — gọt hàm ăn sâu và mượt, "
               "nhưng phần ngoài mặt bắt đầu bị kéo theo.",
               "The warp keeps full strength further outside the face edge — jaw sculpting bites "
               "deeper and smoother, but areas outside the face start moving with it.",
               "Biến dạng tắt sớm ngay tại viền — an toàn cho tóc và tai, nhưng đường hàm sẽ bị "
               "bậc vì phép gọt cần lấy mẫu từ phía ngoài viền hiện tại.",
               "The warp stops right at the edge — safe for hair and ears, but the jawline steps "
               "because sculpting needs to sample from outside the current edge.",
               _W("eq", "warn",
                  "Bằng 0 là cắt ngay tại viền mặt — đường hàm sẽ bị bậc thấy rõ.",
                  "Zero cuts right at the face edge — the jawline will visibly step.",
                  0.0)),
            _D("warp_fade_out",
               "Vùng ảnh hưởng lan xa hơn — đường hàm có nhiều biên độ hơn, nhưng tóc, tai và "
               "vật cầm gần mặt bắt đầu biến dạng theo.",
               "The influence reaches further — more room for the jawline, but hair, ears and "
               "objects held near the face start deforming with it.",
               "Vùng ảnh hưởng bó sát — tóc và vật cầm đứng yên tuyệt đối, nhưng đường hàm mất "
               "biên độ. Bàn tay và vật cầm đo được nằm 0.23–1.57 ngoài viền (giữa là 0.91).",
               "Influence stays tight — hair and held objects are rock still, but the jawline "
               "loses range. Hands and props measure 0.23–1.57 outside the edge (median 0.91)."),
        ),
    ),

    # ─── 07/23 · beauty_engine · Chỉnh da & chân dung · 8 engine · 106 núm ─────────────────────
    EngineGroup(
        id="beauty_engine",
        title_vi="Chỉnh da & chân dung", title_en="Beauty Engine",
        desc_vi="Lõi của app và cũng là nhóm lớn nhất — 80 núm chia 8 mục con: tách tần số, "
                "khuyết điểm, nếp nhăn, sáng-tối khối, tông da, vùng dưới mắt, chống lộ, tương "
                "phản cục bộ. Gần như toàn bộ là thuật toán thuần — NGOẠI TRỪ LaMa, model AI "
                "duy nhất của nhóm, chạy khi vá nốt to và rãnh sâu. Mọi kích thước đều đo theo "
                "khoảng cách hai mắt nên ảnh to nhỏ đều ra một kết quả.",
        desc_en="The heart of the app and the largest group — 80 knobs across 8 sub-sections: "
                "frequency separation, blemishes, wrinkles, dodge & burn, skin tone, under-eye, "
                "grain matching, local contrast. Almost all plain algorithms — EXCEPT LaMa, the "
                "group's only AI model, which runs for large spots and deep folds. Every size "
                "is measured in inter-pupil distance so results hold across resolutions.",
        status=ACTIVE,
        engines=(EngineRef(name="Tách tần số", module="retouch/freqsep.py", status=ACTIVE,
                           license="thuật toán thuần",
                           note_vi="Tách nét khỏi mảng màu — nền của mọi bước làm mịn.",
                           note_en="Splits detail from tone — the base of all smoothing."),
                 EngineRef(name="Khuyết điểm", module="retouch/blemish.py", status=ACTIVE,
                           license="thuật toán thuần"),
                 EngineRef(name="Nếp nhăn", module="retouch/wrinkle.py", status=ACTIVE,
                           license="thuật toán thuần"),
                 EngineRef(name="Sáng-tối khối", module="retouch/dodgeburn.py", status=ACTIVE,
                           license="thuật toán thuần"),
                 EngineRef(name="Tông da", module="retouch/skintone.py", status=ACTIVE,
                           license="thuật toán thuần"),
                 EngineRef(name="Hạt phim", module="retouch/noise.py", status=ACTIVE,
                           license="thuật toán thuần",
                           note_vi="Trả lại hạt cho vùng đã làm mịn, để không lộ 'đã chỉnh'.",
                           note_en="Puts grain back where smoothing removed it, so the edit "
                                   "does not read as plastic."),
                 EngineRef(name="Làm nét", module="retouch/sharpen.py", status=ACTIVE,
                           license="thuật toán thuần"),
                 _LAMA),
        params=(
            _D("fs_radius",
               "Nhiều chi tiết da hơn được xếp vào lớp KẾT CẤU nên lỗ chân lông và tơ măng "
               "chắc chắn sống sót qua mọi thanh làm mịn; đổi lại vết thâm và mảng ửng cỡ vài "
               "milimet cũng chui lên lớp đó, và Freq Sep kéo hết cỡ vẫn không xoá nổi chúng.",
               "More skin detail is filed under TEXTURE, so pores and vellus hair are certain "
               "to survive every smoothing slider; in exchange dark marks and flushed patches a "
               "few millimetres across move up there too, and Freq Sep at full throw still "
               "cannot remove them.",
               "Ranh giới hạ xuống nên vết thâm nằm gọn trong lớp màu và bị xoá sạch; nhưng lỗ "
               "chân lông rơi xuống theo và bị làm mịn mất — đó đúng là con đường dẫn tới khuôn "
               "mặt nhựa mà cả module này dựng lên để tránh.",
               "The boundary drops, so dark marks sit inside the colour layer and get wiped "
               "clean; but pores fall in with them and are smoothed away — which is exactly the "
               "road to the plastic face this whole module exists to avoid.",
               _W("ge", "warn",
                  "Chạm bán kính bilateral của Textured Smoothing (0.090 ipd), vốn PHẢI lớn hơn "
                  "hẳn bán kính này: hai bước cùng làm việc trên một dải, và lượt vuốt lại thứ "
                  "hai không còn gì để vuốt.",
                  "Reaches the Textured Smoothing bilateral radius (0.090 ipd), which MUST stay "
                  "well above this one: the two steps then work on the same band, and the "
                  "second pass has nothing left to smooth.", 0.09),
               ),
            _D("fs_guided_eps",
               "Bộ lọc bớt bám biên nên mảng loang trên má được kéo phẳng nhanh hơn — nhưng nó "
               "bắt đầu ăn cả vi tương phản và màu hai bên một biên thật (mép mũi, chân tóc) "
               "lấn sang nhau.",
               "The filter hugs edges less, so blotches on the cheek flatten faster — but it "
               "starts eating micro-contrast, and colour bleeds across real edges such as the "
               "nose wing or the hairline.",
               "Bám biên chặt hơn nên quanh mép mũi và chân tóc tuyệt đối không loang màu — đổi "
               "lại hạ quá thì mọi thứ đều bị coi là biên và thanh Freq Sep gần như không làm "
               "phẳng được gì.",
               "It hugs edges harder, so nothing bleeds around the nose wing or hairline — but "
               "taken too low everything reads as an edge and the Freq Sep slider flattens "
               "almost nothing.",
               _W("ge", "warn",
                  "Bằng eps của bước Skin Softening — bước vốn CỐ Ý ăn cả vi tương phản. Lớp "
                  "màu mất vai trò 'chỉ chỉnh mảng màu' và da bắt đầu bệt ngay ở giữa thanh "
                  "trượt.",
                  "Equal to the Skin Softening epsilon — a step that DELIBERATELY eats micro- "
                  "contrast. The colour layer loses its 'colour patches only' role and skin "
                  "starts going flat at mid-slider.", 0.01),
               ),
            _D("fs_high_keep",
               "Ở 1.0 lớp kết cấu được cộng lại nguyên vẹn: lỗ chân lông, vân da và tơ măng "
               "còn đủ, và đó là mức duy nhất mà thanh High Frequency một mình quyết định phải "
               "bớt bao nhiêu. Không có gì để 'được thêm' trên 1.0 vì thang dừng ở đó.",
               "At 1.0 the texture layer is added back untouched: pores, skin grain and vellus "
               "hair are all still there, and that is the only setting where the High Frequency "
               "slider alone decides how much to give up. There is nothing to gain above 1.0 — "
               "the scale stops there.",
               "Da mịn hẳn ngay cả khi mọi thanh trượt ở 0, hợp với da rất thô; nhưng đây là "
               "phép nhân thẳng vào lớp kết cấu ở MỌI ảnh và MỌI preset, nên ở 0.5 thì một nửa "
               "biên độ lỗ chân lông biến mất khỏi cả lô ảnh mà không ai vặn thanh nào — và "
               "kết cấu mất rồi thì không có đường lấy lại.",
               "Skin turns smooth even with every slider at 0, which suits very coarse skin; "
               "but this multiplies the texture layer directly on EVERY photo and EVERY preset, "
               "so at 0.5 half the pore amplitude vanishes across a whole batch without anyone "
               "touching a slider — and once texture is gone there is no way back.",
               _W("le", "danger",
                  "Mất 20% biên độ kết cấu ở mọi ảnh trước khi thanh trượt nào được kéo: đây "
                  "đúng là khác biệt giữa app này và một app làm mờ.",
                  "20% of the texture amplitude is gone on every photo before any slider is "
                  "touched: this is precisely the difference between this app and a blur app.",
                  0.8),
               ),
            _D("fs_high_max",
               "Thanh High Frequency kéo hết cỡ hạ kết cấu mạnh tay hơn, hợp da rất thô — nhưng "
               "đây là núm DUY NHẤT có thể xoá hẳn lỗ chân lông, và mất rồi thì không lấy lại "
               "được.",
               "At full throw the High Frequency slider cuts texture harder, which suits very "
               "coarse skin — but this is the ONLY knob that can erase pores outright, and once "
               "erased they never come back.",
               "Nửa trên thanh High Frequency hiền hẳn, gần như không thể làm hỏng kết cấu — "
               "đổi lại da thô thật sự thì kéo hết cỡ vẫn thấy chưa đủ mịn.",
               "The upper half of the High Frequency slider turns mild and can barely damage "
               "texture — in exchange, genuinely coarse skin still looks under-smoothed at full "
               "throw.",
               _W("gt", "danger",
                  "Vượt trần 0.35 đặt sẵn: ở High Frequency = 100, lớp kết cấu mất hơn 35% biên "
                  "độ và lỗ chân lông bắt đầu biến mất — kiểu hỏng không lùi lại được.",
                  "Past the built-in 0.35 cap: at High Frequency = 100 the texture layer loses "
                  "more than 35% of its amplitude and pores start disappearing — damage that "
                  "cannot be undone.", 0.35),
               ),
            _D("fs_high_gamma",
               "Đường cong cong hơn nên nửa dưới thanh High Frequency gần như vô hại, muốn ăn "
               "thật phải kéo lên cao — an toàn hơn, nhưng khoảng giữa thanh trượt mất độ phân "
               "giải và chỉnh nhẹ rất khó.",
               "A steeper curve makes the lower half of the High Frequency slider nearly "
               "harmless and forces a high pull for real effect — safer, but the middle of the "
               "slider loses resolution and fine adjustment gets hard.",
               "Đường cong thẳng dần, mỗi mức kéo ăn ngay một lượng tương ứng nên dễ đoán — "
               "nhưng vùng an toàn ở nửa dưới biến mất và ngay giá trị mặc định đã bắt đầu bào "
               "kết cấu.",
               "The curve straightens, so each step of the pull bites a matching amount and "
               "behaviour is predictable — but the safe zone in the lower half vanishes and "
               "even the default value starts shaving texture.",
               _W("lt", "warn",
                  "Càng về 1.0 thì nửa dưới thanh trượt càng hết an toàn: đo ở gamma 1.0, High "
                  "Frequency = 10 (mặc định Evoto) đã ăn 10% dải cao và năng lượng kết cấu tụt "
                  "còn 94.5% — dưới ngưỡng nghiệm thu 95%.",
                  "The closer to 1.0, the less safe the lower half of the slider: measured at "
                  "gamma 1.0, High Frequency = 10 (Evoto's default) already eats 10% of the "
                  "high band and texture energy drops to 94.5% — below the 95% acceptance "
                  "threshold.", 1.5),
               ),
            _D("fs_low_neutral",
               "Cả thanh Low Frequency hiền đi, cùng một giá trị cho lượng làm phẳng ít hơn nên "
               "dễ chỉnh nhẹ — nhưng phải kéo cao hơn mới đủ, và mốc 50 quen thuộc của Evoto "
               "không còn tương ứng ×1.0.",
               "The whole Low Frequency slider turns milder — the same value flattens less, so "
               "gentle work is easier — but it has to be pulled further, and the familiar Evoto "
               "mark of 50 no longer means ×1.0.",
               "Thanh Low Frequency ăn mạnh hơn ở mọi vị trí, da đều màu rất nhanh — nhưng nó "
               "chạm trần sớm, nên phần hành trình phía trên không còn đổi gì và mức làm mịn "
               "thật luôn cao hơn con số đọc trên thanh.",
               "The Low Frequency slider bites harder at every position and skin evens out fast "
               "— but it saturates early, so the upper part of its travel changes nothing and "
               "the real amount of smoothing always exceeds the number on the slider.",
               _W("le", "warn",
                  "Với Freq Sep để cao, thanh Low Frequency chạm trần ngay quanh giá trị này: "
                  "phần hành trình còn lại không đổi gì nữa, còn ở nửa dưới thì làm phẳng đã "
                  "mạnh hơn nhiều so với con số đang hiển thị.",
                  "With Freq Sep set high, the Low Frequency slider saturates right around this "
                  "value: the rest of its travel changes nothing, while in its lower half the "
                  "flattening is already far stronger than the displayed number suggests.", 20),
               ),
            _D("fs_bilateral_radius",
               "Bilateral với tới thang lớn hơn hẳn thang đã làm phẳng nên thanh Textured "
               "Smoothing thật sự đổi được da (đo ở 0.090: kéo hết cỡ đổi 0.73/255) — đổi lại "
               "nó bắt đầu san cả chuyển khối sáng-tối trên má.",
               "The bilateral reaches well beyond the scale already flattened, so the Textured "
               "Smoothing slider genuinely changes skin (measured at 0.090: a full pull moves "
               "0.73/255) — in exchange it starts levelling the light-to-shadow modelling on "
               "the cheek.",
               "Chỉ vuốt lại những gợn rất nhỏ nên khối mặt an toàn tuyệt đối — nhưng càng gần "
               "bán kính tách tần số thì thanh trượt càng vô dụng (đo ở 0.030: kéo hết cỡ chỉ "
               "đổi 0.19/255).",
               "It only smooths very small ripples, so facial modelling is perfectly safe — but "
               "the closer it gets to the separation radius the more useless the slider becomes "
               "(measured at 0.030: a full pull moves only 0.19/255).",
               _W("le", "warn",
                  "Sát bán kính tách tần số (0.045): lớp màu đã phẳng ở đúng thang đó, nên "
                  "Textured Smoothing kéo hết cỡ chỉ đổi 0.19/255 — dưới mức mắt thấy, coi như "
                  "thanh trượt chết.",
                  "Right at the separation radius (0.045): the colour layer is already flat at "
                  "that scale, so a full pull on Textured Smoothing moves only 0.19/255 — below "
                  "the visible threshold, effectively a dead slider.", 0.05),
               ),
            _D("fs_bilateral_sigma",
               "Coi nhiều chênh lệch màu hơn là 'phẳng' nên vuốt được cả mảng loang đậm — nhưng "
               "nó bắt đầu làm mịn xuyên qua biên thật: bóng cánh mũi và mép hàm loang sang "
               "vùng da bên cạnh.",
               "It treats bigger colour differences as 'flat' and can smooth even strong "
               "blotches — but it starts smoothing across real edges: the nose-wing shadow and "
               "the jaw line bleed into the skin beside them.",
               "Chỉ những chỗ gần như cùng màu mới được trộn nên mọi biên giữ nguyên sắc — đổi "
               "lại phần lớn gợn da bị coi là biên và thanh Textured Smoothing gần như không "
               "đổi gì.",
               "Only near-identical colours get blended, so every edge keeps its bite — in "
               "exchange most skin ripple counts as an edge and the Textured Smoothing slider "
               "barely changes anything.",
               _W("ge", "warn",
                  "0.15 là chênh 38/255, trong khi mặc định 0.055 chỉ là 14/255. Quá mức này "
                  "bilateral thôi phân biệt biên với kết cấu và hành xử như một phép làm mờ "
                  "thường trong vùng da.",
                  "0.15 means a difference of 38/255, where the default 0.055 is only 14/255. "
                  "Past this the bilateral stops telling edges from texture and behaves like a "
                  "plain blur inside the skin.", 0.15),
               ),
            _D("fs_bilateral_work",
               "Bilateral chạy trên lưới gần độ phân giải thật hơn nên chính xác hơn — nhưng "
               "chi phí tăng theo bình phương: đo được chạy ở khổ đầy đủ mất 284 ms trên ảnh "
               "proxy, và ở ảnh gốc 5464 px thành hàng giây cho MỘT lần kéo.",
               "The bilateral runs on a grid closer to full resolution, so it is more accurate "
               "— but cost grows with the square of the diameter: measured at full size it "
               "takes 284 ms on the proxy, and on a 5464 px original it becomes seconds for ONE "
               "pull.",
               "Thu nhỏ mạnh tay hơn nên mỗi lần kéo nhanh hơn nhiều (đo được: nhanh gấp 22 "
               "lần, 284 ms còn 13 ms) — đổi lại lưới làm việc thô đi, và đây vốn đã là bước "
               "duy nhất cho kết quả lệch chút ít giữa xử lý trong hộp cắt với xử lý toàn "
               "khung.",
               "A harder downscale makes every pull much faster (measured: 22× faster, 284 ms "
               "down to 13 ms) — in exchange the working grid gets coarse, and this is already "
               "the one step whose result differs slightly between cropped-box and full-frame "
               "processing.",
               _W("ge", "warn",
                  "Gần như không còn thu nhỏ: bilateral chạy ở khổ đầy đủ, đo được 284 ms mỗi "
                  "lần kéo trên ảnh proxy và hàng giây trên ảnh gốc — trong khi mức mặc định "
                  "chỉ lệch 0.097/255 so với nó.",
                  "Almost no downscaling left: the bilateral runs at full size, measured at 284 "
                  "ms per pull on the proxy and seconds on the original — while the default "
                  "setting differs from it by only 0.097/255.", 20),
               ),
            _D("fs_textured_max",
               "Thanh Textured Smoothing kéo hết cỡ mạnh tay hơn, mảng da lổn nhổn đều được "
               "nhanh — nhưng bilateral bán kính lớn ở mức đầy đủ biến da thành nhựa, và không "
               "có dấu hiệu nào báo trước điểm đó nằm ở đâu.",
               "At full throw the Textured Smoothing slider bites harder and lumpy skin evens "
               "out fast — but a large-radius bilateral at full strength turns skin to plastic, "
               "with no warning sign of where that point sits.",
               "Trần thấp giữ thanh trượt luôn ở vùng còn tự nhiên, rất khó làm hỏng — đổi lại "
               "da thô thật thì kéo hết cỡ vẫn thấy chưa đủ.",
               "A low ceiling keeps the slider inside the natural range and makes damage hard — "
               "in exchange genuinely coarse skin still looks under-treated at full throw.",
               _W("gt", "warn",
                  "Vượt trần 0.85 đặt sẵn: ở 1.0, kéo hết cỡ là thay hoàn toàn lớp màu bằng bản "
                  "bilateral bán kính lớn — đúng chỗ da đọc ra 'nhựa'.",
                  "Past the built-in 0.85 cap: at 1.0 a full pull replaces the colour layer "
                  "entirely with the large-radius bilateral version — exactly where skin reads "
                  "as 'plastic'.", 0.85),
               ),
            _D("fs_soften_radius",
               "Lượt làm mềm cuối với tới cả mảng loang rộng nên bề mặt đọc ra đều và mượt hơn "
               "hẳn — nhưng nó cào phẳng mọi thứ nhỏ hơn thang đó, kể cả vân da và lỗ chân lông "
               "nằm bên dưới.",
               "The final softening pass reaches broad blotches, so the surface reads far more "
               "even and silky — but it flattens everything finer than that scale, skin grain "
               "and the pores underneath included.",
               "Chỉ vuốt phần rất nhỏ nên khối và mảng sáng tối giữ nguyên — đổi lại thang này "
               "nằm sát thang đã tách tần số, thanh Skin Softening đổi được rất ít mà lại nhằm "
               "đúng dải vân da mịn nhất.",
               "It only touches very fine detail, so modelling and light patches stay intact — "
               "in exchange this scale sits close to the separation scale, the Skin Softening "
               "slider changes little, and what it does change is the finest skin grain.",
               ),
            _D("fs_soften_eps",
               "Bước làm mềm thôi phân biệt biên với kết cấu nên bề mặt mượt rất nhanh — nhưng "
               "vi tương phản của da mất sạch và da bắt đầu đọc ra như một mảng phẳng có màu.",
               "The softening step stops telling edges from texture, so the surface turns silky "
               "very fast — but the skin's micro-contrast is wiped out and the skin starts "
               "reading as a flat coloured patch.",
               "Bám biên hơn nên chỉ những mảng thật sự loang mới bị kéo, vi tương phản còn "
               "nguyên — đổi lại nó gần trùng vai với bước làm mịn lớp màu và thanh Skin "
               "Softening bớt hẳn khác biệt.",
               "It hugs edges more, so only genuinely blotchy areas get pulled and micro- "
               "contrast survives — in exchange it nearly duplicates the colour-layer smoothing "
               "step and the Skin Softening slider loses its distinct character.",
               ),
            _D("fs_soften_max",
               "Thanh Skin Softening kéo hết cỡ cho bề mặt mềm hẳn, hợp ảnh beauty — nhưng bước "
               "này CỐ Ý ăn vi tương phản, nên nó cũng là núm dễ làm hỏng ảnh nhất trong nhóm.",
               "At full throw the Skin Softening slider gives a genuinely soft surface, right "
               "for beauty work — but this step INTENTIONALLY eats micro-contrast, which makes "
               "it the easiest knob in the group to ruin an image with.",
               "Giữ thanh Skin Softening ở mức luôn lùi lại được, da vẫn còn chiều sâu — đổi "
               "lại nhu cầu 'mềm như ảnh quảng cáo mỹ phẩm' thì kéo hết cỡ vẫn chưa tới.",
               "It keeps Skin Softening at a level that can always be backed out of and skin "
               "keeps its depth — in exchange a full pull still falls short of the cosmetics-ad "
               "softness some jobs ask for.",
               _W("gt", "danger",
                  "Vượt trần 0.55 đặt sẵn cho núm ăn vi tương phản mạnh nhất nhóm: quá mức này "
                  "da mất chiều sâu tới mức hạ thanh trượt xuống chút ít không cứu lại được.",
                  "Past the built-in 0.55 cap on the group's most micro-contrast-hungry knob: "
                  "beyond it skin loses depth to a degree that easing the slider back a little "
                  "cannot repair.", 0.55),
               ),
            _D("dog_small",
               "Dải tần dò khuyết điểm hẹp lại nên nhiễu và lỗ chân lông ít lọt vào, gần như "
               "không bắt nhầm — đổi lại đáp ứng của bộ lọc yếu đi và nốt mờ, nốt nhỏ bắt đầu "
               "bị bỏ sót.",
               "The blemish frequency band narrows, so noise and pores rarely slip in and false "
               "catches become rare — in exchange the filter's response weakens and faint or "
               "small spots start being missed.",
               "Dải tần rộng ra, nốt mờ và nốt nhỏ nổi rõ hơn với bộ dò — đổi lại kết cấu da và "
               "nhiễu cảm biến cũng lọt vào cùng dải, và đó là nguồn dương tính giả rải trên "
               "má.",
               "The band widens and faint or small spots stand out better to the detector — in "
               "exchange skin texture and sensor noise enter the same band, which is where the "
               "false positives scattered over the cheek come from.",
               ),
            _D("dog_large",
               "Bộ dò và bước vá nhìn ở cỡ lớn hơn nên đốm to lọt vào tầm ngắm — nhưng ranh "
               "giới tách lùi khỏi dải cỡ mụn: đo ở 0.045 IPD (≈ 2.8 mm) thì nốt 3 mm kéo hết "
               "cỡ chỉ mất 57% biên độ, mà chỗ vá còn một mảng mịn (kết cấu bằng 0.62 lần da "
               "ngay cạnh).",
               "Detection and patching look at a larger size, so big spots come into range — "
               "but the split boundary moves off the acne size band: measured at 0.045 IPD "
               "(about 2.8 mm), a 3 mm spot at full throw loses only 57% of its amplitude while "
               "the patch keeps a visible smooth area (texture at 0.62× the skin right beside "
               "it).",
               "Trọn cái nốt nằm trong lớp màu nên vá sạch hơn hẳn — đổi lại lớp màu bắt đầu "
               "nuốt cả lỗ chân lông: đo được kết cấu trong chỗ vá tụt còn 0.86 lần da cạnh ở "
               "0.008 IPD và 0.75 ở 0.005.",
               "The whole spot falls into the colour layer, so the patch comes out far cleaner "
               "— in exchange the colour layer starts swallowing pores too: measured texture "
               "inside the patch drops to 0.86× the neighbouring skin at 0.008 IPD and 0.75× at "
               "0.005.",
               _W("le", "warn",
                  "Kết cấu trong chỗ vừa vá tụt còn 0.86 lần vùng da ngay cạnh (đo ở 0.008 IPD) "
                  "— chỗ vá bắt đầu đọc ra là một mảng mịn giữa vùng da còn lỗ chân lông.",
                  "Texture inside the fresh patch drops to 0.86× the skin right beside it "
                  "(measured at 0.008 IPD) — the patch starts reading as a smooth area amid "
                  "skin that still has pores.", 0.008),
               _W("le", "danger",
                  "Ở 0.005 IPD kết cấu chỗ vá chỉ còn 0.75 lần da cạnh: lớp màu đã nuốt cả lỗ "
                  "chân lông và inpaint xoá chúng theo — đúng vẻ nhựa mà bước này sinh ra để "
                  "tránh.",
                  "At 0.005 IPD the patch keeps only 0.75× the neighbouring texture: the colour "
                  "layer has swallowed the pores and inpainting erases them with the spot — "
                  "exactly the plastic look this step exists to avoid.", 0.005),
               _W("ge", "warn",
                  "Ranh giới rơi vào giữa dải cỡ mụn (0.045 IPD ≈ 2.8 mm): đo được nốt 3 mm kéo "
                  "hết cỡ vẫn còn 43% biên độ và chỗ vá chỉ đạt 0.62 lần kết cấu da cạnh — vừa "
                  "xoá không sạch vừa để lại mảng mịn.",
                  "The boundary lands in the middle of the acne size band (0.045 IPD is about "
                  "2.8 mm): measured, a 3 mm spot at full throw still keeps 43% of its "
                  "amplitude and the patch reaches only 0.62× the neighbouring texture — it "
                  "neither removes cleanly nor patches invisibly.", 0.045),
               ),
            _D("blob_min",
               "Chỉ nốt to mới được tính là khuyết điểm nên kết cấu da an toàn tuyệt đối — đổi "
               "lại mụn nhỏ và tàn nhang li ti bị xếp vào 'lỗ chân lông' và không thanh trượt "
               "nào chạm tới chúng.",
               "Only larger spots count as blemishes, so skin texture is perfectly safe — in "
               "exchange small pimples and tiny freckles are filed as 'pores' and no slider can "
               "reach them.",
               "Bắt được cả những nốt rất nhỏ nên da sạch hơn nhiều sau khi vá — nhưng dưới một "
               "cỡ nào đó thì thứ bị vá chính là lỗ chân lông, tức xoá đúng thứ app này tồn tại "
               "để giữ.",
               "Even very small spots get caught and the skin comes out much cleaner — but "
               "below a certain size what gets patched is the pores themselves, erasing the "
               "very thing this app exists to preserve.",
               _W("le", "danger",
                  "Ở IPD dò 320, đường kính này cho diện tích đốm nhỏ nhất chỉ ~2 pixel — sát "
                  "sàn lượng tử hoá: tập đốm trở nên bấp bênh và lỗ chân lông bắt đầu bị vá như "
                  "khuyết điểm.",
                  "At the 320 detection IPD this diameter leaves a smallest-spot area of only "
                  "about 2 pixels — right at the quantization floor: the spot set turns "
                  "unstable and pores start being patched as blemishes.", 0.005),
               _W("ge", "warn",
                  "0.03 IPD ≈ 1.9 mm, trong khi mụn thật nằm trong dải 2–5 mm — phần lớn nốt "
                  "nhỏ bị xếp vào lỗ chân lông và hai thanh Acne/Freckle không với tới.",
                  "0.03 IPD is about 1.9 mm while real acne spans 2-5 mm — most small lesions "
                  "get filed as pores and neither the Acne nor the Freckle slider can reach "
                  "them.", 0.03),
               ),
            _D("blob_max",
               "Nốt to và mảng thâm rộng cũng vào diện xoá được, dải tầng dò tự nới theo — "
               "nhưng bóng giải phẫu (nếp cánh mũi, nhân trung, hốc mắt) và đặc điểm khuôn mặt "
               "bắt đầu lọt vào diện 'khuyết điểm'.",
               "Large spots and wide dark patches become removable and the scale ladder widens "
               "with them — but anatomical shadows (nose crease, philtrum, eye socket) and "
               "facial features start counting as 'blemishes'.",
               "Bộ dò chỉ nhìn đốm nhỏ nên gần như không thể vá nhầm vào bóng đổ — đổi lại dải "
               "tầng thu hẹp và nốt to bị bỏ qua hoàn toàn.",
               "The detector only looks at small spots, so patching a shadow by mistake becomes "
               "almost impossible — in exchange the scale ladder narrows and larger spots are "
               "ignored entirely.",
               _W("le", "warn",
                  "Dải tầng dò co lại gần như còn một tầng duy nhất — đúng lỗi cũ đã đo: nốt 4 "
                  "mm phải sâu 11.1 L* và nốt 5 mm phải sâu 27.8 L* mới vượt ngưỡng, tức gần "
                  "như không bao giờ dò ra.",
                  "The detection ladder collapses to essentially a single scale — exactly the "
                  "old measured bug: a 4 mm spot needs 11.1 L* of depth and a 5 mm spot 27.8 L* "
                  "to pass threshold, so in practice they are never found.", 0.03),
               _W("ge", "warn",
                  "≈ 9.5 mm — cỡ của nếp cánh mũi, hốc mắt, nhân trung. Theo đúng định nghĩa "
                  "của núm này, những thứ đó chuyển từ 'đặc điểm khuôn mặt' sang 'khuyết điểm' "
                  "và có thể bị vá đè lên.",
                  "About 9.5 mm — the size of the nose crease, the eye socket, the philtrum. By "
                  "this knob's own definition those move from 'facial feature' to 'blemish' and "
                  "can be patched over.", 0.15),
               ),
            _D("blob_contrast",
               "Ngưỡng dò khắt khe hơn, chỉ nốt rõ mới được tính nên gần như không vá nhầm — "
               "đổi lại đốm mờ, vết thâm nhạt và tàn nhang nhạt bị bỏ qua hết.",
               "The detection threshold tightens and only clear spots count, so mistaken "
               "patches become rare — in exchange faint spots, light marks and pale freckles "
               "are all skipped.",
               "Bắt được cả đốm mờ nên da sạch hơn — nhưng lỗ chân lông và nhiễu cũng vượt "
               "ngưỡng theo: đo ở mức 0.015, số đốm dò trên một ảnh không cần sửa nhảy từ 131 "
               "lên 230 mà tỉ lệ bắt trúng lại tụt từ 94% xuống 92%.",
               "Faint spots get caught and the skin comes out cleaner — but pores and noise "
               "cross the threshold too: measured at 0.015 the spot count on an image needing "
               "no work jumps from 131 to 230 while the hit rate actually falls from 94% to "
               "92%.",
               _W("le", "warn",
                  "Đo được: ở mức này số đốm dò trên ảnh không cần sửa nhảy từ 131 lên 230 "
                  "trong khi tỉ lệ bắt trúng TỤT từ 94% xuống 92% — phần thêm ra gần như toàn "
                  "dương tính giả, và vá chúng là bào kết cấu da.",
                  "Measured: at this level the spot count on an image needing no work jumps "
                  "from 131 to 230 while the hit rate FALLS from 94% to 92% — the extra finds "
                  "are almost all false positives, and patching them shaves skin texture.", 0.015),
               _W("ge", "warn",
                  "Gấp 2.5 lần độ nhạy mặc định: ngưỡng leo lên 15 lần độ gợn của da, trong khi "
                  "đường đo chỉ còn phẳng tới mức tương đương 0.0217. Ngoài vài nốt đậm nhất "
                  "thì gần như không gì lọt qua, hai thanh Acne/Freckle coi như tắt.",
                  "2.5× the default sensitivity: the threshold climbs to 15× the skin ripple, "
                  "whereas the measured curve stays flat only up to the equivalent of 0.0217. "
                  "Beyond the very darkest spots almost nothing passes and the Acne and Freckle "
                  "sliders are effectively off.", 0.05),
               ),
            _D("blob_roundness",
               "Chỉ vật thể gần tròn hoàn hảo mới được tính nên nếp nhăn và sợi tóc chắc chắn "
               "không bị vá — đổi lại nốt bị nhiễu cắt méo hoặc nốt dính cụm cũng bị vứt theo "
               "và không xoá được.",
               "Only near-perfect circles count, so wrinkles and stray hairs are certain not to "
               "be patched — in exchange spots broken up by noise or clustered together get "
               "thrown out with them and stay.",
               "Nhận cả nốt méo, nốt dính nhau nên ít bỏ sót — đổi lại vệt dài bắt đầu lọt: nếp "
               "nhăn và sợi tóc rơi trên mặt bị bộ xoá mụn vá đè lên.",
               "Misshapen and clustered spots are accepted, so less gets missed — in exchange "
               "elongated shapes slip in: wrinkles and hairs fallen across the face get patched "
               "over by the blemish remover.",
               _W("le", "warn",
                  "Bộ lọc hình dạng gần như tắt: vệt dài lọt vào diện khuyết điểm — đo được một "
                  "vành khuyết bị vỡ chỉ đạt độ tròn 0.211, và nếp nhăn với sợi tóc nằm cùng "
                  "khoảng đó.",
                  "The shape filter is effectively off: elongated shapes count as blemishes — a "
                  "broken ring was measured at a roundness of 0.211, and wrinkles and hairs "
                  "fall in the same range.", 0.2),
               ),
            _D("acne_a_bias",
               "Chỉ vết đỏ rõ mới vào nhóm mụn, và cổng chống bóng đổ chặn sạch hơn — đổi lại "
               "vết đỏ PHẲNG (nốt mụn đã xẹp, không còn hố sáng-tối) mất quyền miễn trừ và bị "
               "bỏ sót, đúng dạng tổn thương thường gặp nhất.",
               "Only clearly red spots enter the acne class and the anti-shadow gate blocks "
               "more cleanly — in exchange FLAT red marks (a collapsed pimple with no light- "
               "dark pit) lose their exemption and get missed, which is the most common lesion "
               "of all.",
               "Nhận cả vết đỏ nhạt vào đúng thanh Acne, hợp da nhiều vết thâm sau mụn — nhưng "
               "ngưỡng này cũng là cửa miễn trừ của cổng chống bóng đổ, hạ thấp là nếp cánh "
               "mũi, nhân trung và mí trên da ửng đỏ bắt đầu bị vá như mụn.",
               "Faint red marks land on the Acne slider where they belong, which suits skin "
               "with many post-acne marks — but this threshold is also the exemption door for "
               "the anti-shadow gate, so lowering it lets the nose crease, the philtrum and the "
               "eyelid on flushed skin get patched as acne.",
               _W("le", "warn",
                  "Đo được: sau chuẩn hoá độ sáng, trung vị d_a* của đốm thường đã nằm ở "
                  "+1.5..+2.9 — đặt ngưỡng vào đúng khoảng đó thì phần lớn đốm tối tự khai là "
                  "'có bằng chứng đỏ' và được miễn trừ khỏi cổng chống bóng đổ.",
                  "Measured: after lightness normalization the median d_a* of ordinary spots "
                  "already sits at +1.5 to +2.9 — putting the threshold inside that range lets "
                  "most dark spots declare themselves 'red evidence' and win exemption from the "
                  "anti-shadow gate.", 1.5),
               ),
            _D("mole_darkness",
               "Chỉ nốt rất sẫm mới được coi là nốt ruồi nên vết thâm đậm và mụn đã xẹp vẫn xoá "
               "được — đổi lại nốt ruồi nhạt rơi xuống nhóm tàn nhang hoặc đốm chung và bị xoá "
               "cùng, mất đặc điểm nhận diện của người trong ảnh.",
               "Only very dark spots count as moles, so deep marks and collapsed pimples stay "
               "removable — in exchange lighter moles fall into the freckle or generic-spot "
               "class and get erased with them, costing the person their identifying feature.",
               "Càng nhiều đốm tối được xếp vào nốt ruồi và được GIỮ mặc định, an toàn cho ảnh "
               "chân dung — nhưng vết thâm và sẹo mờ cũng núp trong nhóm đó, kéo thanh trượt "
               "hết cỡ chúng vẫn nằm nguyên.",
               "More dark spots are classed as moles and KEPT by default, which is safe for "
               "portraits — but old marks and faded scars hide in that class too, and they stay "
               "put no matter how far the slider is pulled.",
               _W("ge", "danger",
                  "Phải chênh trên 25 L* mới được coi là nốt ruồi: nốt ruồi thường nhạt hơn thế "
                  "nhiều nên rơi xuống nhóm tàn nhang/đốm chung và bị thanh trượt xoá mất — lỗi "
                  "nặng nhất bước này phải tránh.",
                  "A spot must be more than 25 L* darker to count as a mole: real moles are "
                  "usually far lighter, so they drop into the freckle or generic-spot class and "
                  "get erased by the sliders — the gravest mistake this step must avoid.", 0.25),
               _W("le", "warn",
                  "Chênh 4–6 L* chỉ là mức của một vết thâm mờ: gần như mọi đốm tối bị xếp vào "
                  "'nốt ruồi', mà nốt ruồi mặc định KHÔNG xoá — hai thanh Acne/Freckle như bị "
                  "chết.",
                  "A 4-6 L* difference is the level of a faint mark: nearly every dark spot "
                  "gets classed as a 'mole', and moles are NOT removed by default — the Acne "
                  "and Freckle sliders go dead.", 0.06),
               ),
            _D("inpaint_pad",
               "Vá rộng ra khỏi cái đốm nên quầng mờ quanh nó cũng được thay, không còn viền — "
               "nhưng vùng da lành quanh đốm bị bịa lại theo, và các đốm gần nhau dính thành "
               "một mảng vá lớn.",
               "The patch reaches past the spot so its blur halo is replaced too and no rim is "
               "left — but healthy skin around the spot gets invented along with it, and nearby "
               "spots merge into one large patched area.",
               "Chỉ đụng đúng cái đốm nên da lành xung quanh nguyên vẹn — đổi lại quầng mờ của "
               "chính cái đốm nằm ngoài vùng vá và để lại một viền tối quanh chỗ vừa xoá.",
               "It touches only the spot itself so the healthy skin around it stays untouched — "
               "in exchange the spot's own blur halo lies outside the patch and leaves a dark "
               "rim around what was just removed.",
               _W("le", "warn",
                  "Đo được ở 1.9×: vành so màu vẫn còn nằm trong quầng mờ của chính cái đốm — "
                  "vá tới 1.4× thì chắc chắn còn viền quầng quanh chỗ vừa xoá.",
                  "Measured at 1.9×: the colour-reference ring still sits inside the spot's own "
                  "blur halo — patching out to only 1.4× is certain to leave a halo rim around "
                  "the removed spot.", 1.4),
               _W("ge", "warn",
                  "Đĩa vá rộng gấp hơn 6 lần diện tích cái đốm: inpaint bịa lại cả vùng da lành "
                  "quanh nó, và các đốm gần nhau nhập thành một mảng phẳng.",
                  "The patched disc covers more than 6× the spot's area: inpainting invents the "
                  "healthy skin around it as well, and nearby spots fuse into one flat area.", 2.6),
               ),
            _D("detect_ipd",
               "Bước dò làm việc trên nhiều pixel hơn nên nốt nhỏ và nốt mờ nổi rõ hơn — nhưng "
               "chi phí tăng theo bình phương, và nền nhiễu mịn đi nên tập đốm dò được đổi khác "
               "so với mức đang dùng.",
               "Detection works on more pixels, so small and faint spots stand out better — but "
               "cost grows with the square of the IPD, and the noise floor gets finer, so the "
               "resulting spot set differs from the one in use today.",
               "Dò nhanh hơn hẳn vì ít pixel hơn — nhưng đốm nhỏ nhất co lại tới mức chỉ còn "
               "vài pixel, và tập đốm bắt đầu đổi giữa ảnh xem trước với ảnh xuất, tức xem một "
               "đằng ra một nẻo.",
               "Detection gets much faster because there are fewer pixels — but the smallest "
               "spot shrinks to a handful of pixels and the spot set starts differing between "
               "the preview and the export, so what is seen is not what is delivered.",
               _W("le", "warn",
                  "Đo được ở 200 px: diện tích đốm nhỏ nhất chỉ còn ~2 pixel — sát sàn lượng tử "
                  "hoá, và tập đốm dò được KHÁC nhau giữa ảnh xem trước với ảnh xuất.",
                  "Measured at 200 px: the smallest spot area is down to about 2 pixels — right "
                  "at the quantization floor, and the detected spot set DIFFERS between the "
                  "preview and the export.", 220),
               _W("ge", "warn",
                  "Chi phí dò tăng theo bình phương IPD: ở 640 px là gấp bốn lần mức mặc định "
                  "(đo được 37–69 ms ở 320), trong khi bước dò nằm trên đường đi của mỗi lần "
                  "ảnh đổi.",
                  "Detection cost grows with the square of the IPD: at 640 px it is four times "
                  "the default (measured 37-69 ms at 320), and detection sits on the path of "
                  "every image change.", 500),
               ),
            _D("blob_ring_in",
               "Vành so màu lùi hẳn khỏi quầng mờ của đốm nên 'màu da xung quanh' đo đúng hơn "
               "và đốm nổi rõ hơn với bộ dò — nhưng vành mỏng dần, số pixel lấy mẫu ít đi nên "
               "trung vị và độ gợn của vành nhảy theo vài pixel lẻ.",
               "The reference ring pulls clear of the spot's blur halo, so 'surrounding skin "
               "colour' is measured more truthfully and the spot stands out better — but the "
               "ring thins, the sample shrinks, and the ring's median and ripple start swinging "
               "on a few stray pixels.",
               "Vành ôm sát đốm nên chắc chắn vẫn là da ngay cạnh, ít nguy cơ chạm sang vùng "
               "tông khác — đổi lại nó nằm trong chính quầng mờ của cái đốm: đo ở 1.9× thì "
               "chênh lệch màu tụt đi một phần ba và đốm thật bị coi là nhạt.",
               "The ring hugs the spot so it is certainly the skin right beside it, with little "
               "risk of reaching another tone — in exchange it sits inside the spot's own blur "
               "halo: measured at 1.9× the colour difference drops by a third and a real spot "
               "reads as faint.",
               _W("le", "warn",
                  "Đo được ở 1.9×: vành vẫn nằm trong quầng mờ của chính cái đốm và chênh lệch "
                  "màu tụt đi một phần ba — đốm thật trượt khỏi cổng tín/gợn và không được xoá.",
                  "Measured at 1.9×: the ring still sits inside the spot's own blur halo and "
                  "the colour difference drops by a third — real spots fall below the signal- "
                  "to-ripple gate and never get removed.", 2),
               _W("ge", "warn",
                  "Sát mép ngoài mặc định (4.5×): vành chỉ còn chưa tới một phần ba diện tích "
                  "thường lệ, mẫu quá ít nên phân loại mụn/tàn nhang bấp bênh; dưới 8 pixel da "
                  "thì đốm bị bỏ hẳn.",
                  "Right up against the default outer edge (4.5×): the ring keeps under a third "
                  "of its usual area, the sample is too small and acne-versus-freckle "
                  "classification turns unstable; under 8 skin pixels the spot is dropped "
                  "entirely.", 4),
               ),
            _D("blob_ring_out",
               "Vành rộng lấy được nhiều pixel da hơn nên trung vị và độ gợn ổn định hơn — "
               "nhưng nó với sang vùng da tông khác (má sang thái dương, sang quai hàm) và 'màu "
               "nền' không còn đại diện cho chỗ quanh cái đốm.",
               "A wider ring samples more skin pixels so the median and the ripple estimate "
               "steady up — but it reaches into skin of a different tone (cheek into temple or "
               "jaw) and the reference colour no longer represents the spot's surroundings.",
               "Vành gọn quanh đốm nên màu nền đúng là da ngay cạnh — đổi lại số pixel lấy mẫu "
               "ít đi, và co quá thì vành chạm mép trong, chẳng còn pixel nào để so.",
               "A tight ring keeps the reference colour to the skin right beside the spot — in "
               "exchange the sample shrinks, and squeezed too far the ring meets its inner edge "
               "and there is nothing left to compare against.",
               _W("le", "danger",
                  "Chạm mép trong (mặc định 2.5×): vành rỗng hoặc dưới 8 pixel da, không đốm "
                  "nào phân loại được — toàn bộ bước xoá khuyết điểm ngừng hoạt động.",
                  "It meets the inner edge (default 2.5×): the ring is empty or under 8 skin "
                  "pixels, no spot can be classified — the whole blemish removal step stops "
                  "working.", 2.6),
               _W("ge", "warn",
                  "Vành với ra 6.5 lần bán kính đốm: trên má nó đã sang thái dương hoặc quai "
                  "hàm, màu nền so sánh không còn là da quanh đốm — đốm bị đo sai cả hướng lẫn "
                  "biên độ, tức phân loại và mức vá đều lệch.",
                  "The ring reaches 6.5× the spot radius: on the cheek it already covers temple "
                  "or jaw, the reference colour is no longer the skin around the spot — the "
                  "spot is measured wrong in both direction and amplitude, so classification "
                  "and patch strength both go off.", 6.5),
               ),
            _D("freckle_b_bias",
               "Chỉ đốm ngả vàng rõ mới được gọi là tàn nhang nên mụn viêm không bị đẩy nhầm "
               "sang thanh Freckle — đổi lại tàn nhang rơi xuống nhóm 'đốm chung', mà nhóm này "
               "đi theo thanh trượt LỚN HƠN trong hai, nên ý định 'giữ tàn nhang, xoá mụn' "
               "không còn thực hiện được.",
               "Only clearly yellow spots count as freckles, so inflamed acne is not pushed "
               "onto the Freckle slider by mistake — in exchange freckles drop into the "
               "generic-spot class, which follows the LARGER of the two sliders, so the intent "
               "'keep freckles, remove acne' can no longer be carried out.",
               "Tàn nhang nhạt cũng vào đúng thanh Freckle nên hai thanh trượt tách bạch hơn — "
               "nhưng cổng hạ thấp thì bất kỳ đốm nào hơi ngả vàng cũng thành tàn nhang, mụn "
               "viêm đi nhầm thanh trượt và kéo Acne không thấy gì đổi.",
               "Pale freckles land on the Freckle slider too, so the two sliders separate more "
               "cleanly — but with the gate low any faintly yellow spot becomes a freckle, "
               "inflamed acne goes to the wrong slider, and pulling Acne changes nothing.",
               _W("ge", "warn",
                  "Tàn nhang không còn được gán đúng loại mà rơi vào nhóm 'đốm chung' — nhóm "
                  "này theo thanh trượt LỚN HƠN trong hai, nên yêu cầu 'giữ tàn nhang mà vẫn "
                  "xoá mụn' không thực hiện được nữa.",
                  "Freckles stop being labelled as such and fall into the generic-spot class — "
                  "which follows the LARGER of the two sliders, so the request 'keep the "
                  "freckles but remove the acne' can no longer be honoured.", 5),
               _W("le", "warn",
                  "Cổng gần như tắt: mọi đốm hơi ngả vàng đều bị gọi là tàn nhang, kể cả mụn "
                  "viêm — kéo thanh Acne sẽ không có gì xảy ra.",
                  "The gate is effectively off: every faintly yellow spot is called a freckle, "
                  "inflamed acne included — pulling the Acne slider does nothing at all.", 0.5),
               ),
            _D("blob_snr",
               "Chỉ đốm nổi hẳn so với độ gợn của chính vùng da đó mới được vá nên kết cấu da "
               "an toàn — đổi lại đốm mờ bị bỏ hết; ngay ở mức mặc định 1.5 đã loại 27/48 vật "
               "thể trên một ảnh da sạch.",
               "Only spots standing well above their own patch of skin ripple get patched, so "
               "texture is safe — in exchange faint spots are all skipped; even at the 1.5 "
               "default it already rejected 27 of 48 objects on a clean-skin image.",
               "Bắt được cả đốm chỉ nhỉnh hơn kết cấu da một chút nên ít bỏ sót — nhưng đo trên "
               "hai ảnh da sạch, trung vị tỉ số chỉ 1.4 và 1.6, tức phần lớn thứ dò được ở đó "
               "chính là kết cấu da, và vá chúng là bào mất kết cấu.",
               "Spots barely above the skin texture get caught, so less is missed — but on two "
               "clean-skin images the median ratio measured only 1.4 and 1.6, meaning most of "
               "what is found there is skin texture itself, and patching it shaves that texture "
               "away.",
               _W("le", "danger",
                  "Đo được: trên hai ảnh da sạch trung vị tỉ số nổi/gợn chỉ 1.4 và 1.6 — dưới "
                  "1.0 thì gần như mọi gợn da đều đủ tiêu chuẩn 'khuyết điểm', và vá chúng là "
                  "bào mất kết cấu chứ không phải xoá mụn.",
                  "Measured: on two clean-skin images the median spot-to-ripple ratio was only "
                  "1.4 and 1.6 — below 1.0 nearly every skin ripple qualifies as a 'blemish', "
                  "and patching those shaves texture instead of removing acne.", 1),
               _W("ge", "warn",
                  "Chỉ nốt nổi gấp 3 lần độ gợn da mới còn được xoá; ở mức mặc định 1.5 đã loại "
                  "27/48 vật thể trên một ảnh da sạch, nâng tiếp là tàn nhang nhạt và vết thâm "
                  "mờ không còn được đụng tới.",
                  "Only spots standing 3× above the skin ripple survive; the 1.5 default "
                  "already rejected 27 of 48 objects on a clean-skin image, and raising it "
                  "further leaves pale freckles and faint marks untouched.", 3),
               ),
            _D("blemish_high_suppress",
               "Phần nổi sần của nốt ruồi và mụn sưng bị hạ mạnh nên chỗ vá phẳng hẳn với da "
               "xung quanh — nhưng lỗ chân lông TRONG chỗ vá cũng bị hạ theo, để lại một đĩa "
               "nhẵn giữa vùng da còn kết cấu.",
               "The raised, bumpy part of moles and swollen pimples is pushed down hard so the "
               "patch sits flush with the skin — but the pores INSIDE the patch go down with "
               "it, leaving a smooth disc amid skin that still has texture.",
               "Kết cấu trong chỗ vá giữ nguyên nên vết vá không lộ — đổi lại nốt sưng và nốt "
               "ruồi nổi vẫn còn gờ sần dù màu đã được vá phẳng.",
               "Texture inside the patch is kept intact so the repair does not show — in "
               "exchange swollen pimples and raised moles keep their bumpy relief even though "
               "the colour has been patched flat.",
               _W("ge", "danger",
                  "Kết cấu bên trong chỗ vá bị xoá gần sạch: một đĩa nhẵn tuyệt đối nằm giữa "
                  "vùng da còn lỗ chân lông, và mắt bắt cái đĩa đó nhanh hơn bắt chính cái mụn "
                  "vừa xoá.",
                  "Texture inside the patch is all but wiped out: a perfectly smooth disc "
                  "sitting in skin that still has pores, and the eye catches that disc faster "
                  "than it ever caught the pimple just removed.", 0.9),
               ),
            _D("wrinkle_scales",
               "Tầng dò to lên thì bắt được rãnh sâu và rộng như rãnh cười, đổi lại nếp mảnh ở "
               "đuôi mắt lọt lưới và ranh giới giữa 'nếp nhăn' với khối sáng tối của khuôn mặt "
               "bị đẩy xuống — chỗ vừa xử lý bắt đầu bẹt đi.",
               "Larger detection scales catch deep, wide folds such as the smile line, at the "
               "cost of missing fine lines at the eye corners and pushing the boundary between "
               "'wrinkle' and the face's light-and-shade form downward — the treated area "
               "starts to flatten.",
               "Chỉ còn thấy nếp li ti; hạ cả ba tầng xuống thì dải tần được xử lý co lại gần "
               "bằng không (biên trên của dải đã chốt ở 0.008 IPD) và kéo thanh trượt hết cỡ "
               "nếp vẫn gần như nguyên.",
               "Only the finest creases are seen; drop all three scales and the treated "
               "frequency band shrinks to almost nothing (its upper edge is fixed at 0.008 "
               "IPD), so the slider at full travel leaves wrinkles nearly untouched.",
               ),
            _D("wrinkle_beta",
               "Nhận cả những vệt tối ngắn, cong hoặc gãy khúc nên nếp không thẳng cũng được xử "
               "lý; đẩy cao thì lỗ chân lông to, nốt ruồi và đầu mụn cũng bị coi là nếp và bị "
               "làm nhạt theo.",
               "Short, curved or broken dark marks are accepted too, so non-straight wrinkles "
               "get treated; push it high and large pores, moles and pimple heads also count as "
               "wrinkles and get faded along with them.",
               "Chỉ đường thật thẳng và dài mới lọt nên không đụng nhầm vào đốm tròn, đổi lại "
               "nếp cong ở khoé miệng và chân chim gãy khúc gần như không nhúc nhích.",
               "Only genuinely straight, long lines pass, so round spots are never touched by "
               "mistake — in exchange, curved creases at the mouth corners and broken crow's "
               "feet barely move at all.",
               _W("ge", "warn",
                  "Từ đây một đốm TRÒN hoàn hảo vẫn giữ khoảng 80% lực của một nếp thật — bộ "
                  "lọc mất đúng khả năng đã sinh ra nó: loại lỗ chân lông và nốt ruồi ra khỏi "
                  "bản đồ nếp.",
                  "From here a perfectly ROUND spot still keeps about 80% of the strength of a "
                  "real wrinkle — the filter loses the very ability it exists for: keeping "
                  "pores and moles out of the wrinkle map.", 1.5),
               _W("le", "warn",
                  "Cửa hình dạng hẹp tới mức chỉ đường gần như hoàn hảo mới lọt: nếp thật trên "
                  "da không đủ thẳng, và cả nhóm Wrinkles kéo hết cỡ cũng gần như không thấy "
                  "đổi.",
                  "The shape gate is so narrow that only near-perfect lines pass: real wrinkles "
                  "on skin are not that straight, and the whole Wrinkles group at full travel "
                  "barely changes anything.", 0.15),
               ),
            _D("wrinkle_gamma",
               "Chỉ nếp hằn sâu, tương phản mạnh mới được xử lý — da trẻ và nếp mờ trên trán bị "
               "bỏ qua hoàn toàn, thanh trượt trông như điếc.",
               "Only deep, high-contrast folds get treated — young skin and faint forehead "
               "lines are skipped entirely, and the slider looks deaf.",
               "Bắt được cả nếp mờ nhất, nhưng ngưỡng tụt xuống dưới mức nhiễu thì hạt nhiễu và "
               "vi cấu trúc da cũng thành 'nếp' — da bị bào một lớp mỏng khắp vùng thay vì chỉ "
               "ở rãnh.",
               "Even the faintest lines are caught, but once the threshold sinks below the "
               "noise level, grain and skin microstructure count as 'wrinkles' too — a thin "
               "layer is shaved off the whole region instead of just the grooves.",
               _W("le", "warn",
                  "Ngưỡng tương phản xuống dưới biên độ nhiễu: trên ảnh thiếu sáng hoặc da sẫm "
                  "chụp cận, bản đồ nếp trở nên dày đặc và phủ cả mảng da chứ không chỉ rãnh.",
                  "The contrast threshold drops below the noise level: on low-light shots or "
                  "dark skin in close-up, the wrinkle map turns dense and covers whole patches "
                  "of skin, not just grooves.", 0.015),
               _W("ge", "warn",
                  "Phần lớn nếp thật không đủ tương phản để vượt ngưỡng, và khi đỉnh của vùng "
                  "tụt dưới sàn 0.02 thì bước chuẩn hoá theo vùng cũng tắt — thanh trượt gần "
                  "như không đổi gì.",
                  "Most real wrinkles lack the contrast to clear the threshold, and once the "
                  "region's peak falls under the 0.02 floor the per-region normalization "
                  "switches off too — the slider changes almost nothing.", 0.2),
               ),
            _D("wrinkle_max_reduce",
               "Nếp nhạt đi rõ hơn ở cùng một mức thanh trượt; càng sát 1.0 thì rãnh càng bị "
               "lấy sạch và mặt người có tuổi thành mặt nhựa — không còn nhận ra là họ.",
               "Wrinkles fade noticeably more at the same slider setting; the closer to 1.0, "
               "the more completely the grooves are wiped, and an older face turns plastic — no "
               "longer recognizably that person.",
               "Vết thời gian được giữ nên ảnh vẫn ra người thật, đổi lại người có nếp sâu thì "
               "kéo hết thanh trượt vẫn thấy nguyên nếp và dễ tưởng chức năng bị hỏng.",
               "Traces of age are kept so the photo still reads as a real person; in exchange, "
               "on deeply lined faces the slider at full travel leaves the wrinkles clearly "
               "there, which easily reads as a broken feature.",
               _W("ge", "warn",
                  "Sát trần tuyệt đối: rãnh gần như bị xoá hết, vùng da đó phẳng hơn hẳn da "
                  "xung quanh và mắt bắt được ngay. (Mặc định nay là 0.95 — hiệu chỉnh theo "
                  "chuẩn Evoto 08/08; ngưỡng cảnh báo dời theo.)",
                  "Right at the absolute ceiling: grooves are nearly wiped out, that patch of "
                  "skin ends up visibly flatter than its surroundings, and the eye catches it "
                  "at once. (The default is now 0.95 — calibrated against Evoto on 08/08; the "
                  "warning threshold moved with it.)", 0.98),
               _W("ge", "danger",
                  "Ở 1.0 toàn bộ dải chứa nếp bị trừ sạch trong rãnh — nếp biến mất hoàn toàn, "
                  "mặt thành nhựa, và đó là đổi người chứ không còn là retouch.",
                  "At 1.0 the entire wrinkle-bearing band is subtracted away inside the groove "
                  "— wrinkles vanish completely, the face goes plastic, and that is replacing "
                  "the person rather than retouching them.", 1),
               ),
            _D("wrinkle_sigma_min_px",
               "Tầng dò nhỏ nhất bị ép thô ra, nên hạt nhiễu và lượng tử hoá 8-bit thôi bị đọc "
               "nhầm thành nếp: bản đồ nếp sạch hẳn trên ảnh ISO cao. Đổi lại nếp mảnh thật — "
               "vết chân chim, nếp môi — biến mất khỏi bản đồ, và các thanh nếp nhăn kéo lên "
               "cũng không tìm thấy gì để giảm.",
               "The finest detection scale is forced coarser, so grain and 8-bit quantization "
               "stop being read as wrinkles: the wrinkle map comes out clean on a high-ISO "
               "frame. In exchange genuinely fine lines — crow's feet, lip lines — drop off the "
               "map, and raising the wrinkle sliders finds nothing to reduce.",
               "Bắt được nếp mảnh nhất, cần khi khuôn mặt nhỏ trong khung và mọi thứ đo bằng "
               "pixel đều co lại; nhưng dưới ~0.6 px đạo hàm Gaussian bậc hai chỉ còn là nhiễu "
               "lượng tử hoá, nên bản đồ đầy đường ma và giảm nếp bắt đầu bôi cả vân da lẫn "
               "hạt.",
               "Catches the finest lines, which matters when the face is small in frame and "
               "everything measured in pixels shrinks; but below ~0.6 px the second-order "
               "Gaussian derivative is nothing but quantization noise, so the map fills with "
               "phantom lines and the reduction starts smearing skin grain along with them.",
               _W("lt", "warn",
                  "Dưới mốc mà đạo hàm bậc hai còn nghĩa: bản đồ nếp bắt đầu nhận hạt nhiễu, "
                  "và các thanh nếp nhăn kéo lên sẽ bôi vân da chứ không phải giảm nếp.",
                  "Below the point where the second derivative still means anything: the map "
                  "starts picking up grain, and raising the wrinkle sliders smears skin texture "
                  "instead of reducing lines.", 0.6),
               ),
            _D("wrinkle_band_lo",
               "Dải bị trừ nới xuống phía cấu trúc thô, nên nếp SÂU và RỘNG — rãnh cười, rãnh "
               "khoé miệng — mất luôn cả vệt bóng rộng chứ không chỉ mất cái lõi mảnh; đổi lại "
               "khối sáng-tối của gò má và quai hàm cũng nằm trong dải đó và bị san theo, mặt "
               "phẳng đi thấy rõ.",
               "The subtracted band reaches down into coarse structure, so DEEP, WIDE folds — "
               "smile lines, marionette lines — lose their broad shadow as well as their thin "
               "core; in exchange the light-and-shade form of the cheekbone and jaw lives in "
               "that band too and gets levelled with it, visibly flattening the face.",
               "Dải hẹp lại quanh đúng cỡ nếp, nên khối khuôn mặt tuyệt đối không bị đụng tới; "
               "nhưng một rãnh sâu chỉ mất phần lõi mảnh, còn vệt bóng rộng của rãnh vẫn nằm "
               "đó — nếp trông nhạt đi mà vẫn còn nguyên hình.",
               "The band narrows onto wrinkle-sized structure, so the face's form is untouched; "
               "but a deep fold only loses its thin core while the fold's broad shadow stays "
               "put — the line looks lighter yet keeps its shape.",
               ),
            _D("wrinkle_ridge_grow",
               "Bản đồ nếp phủ rộng ra ngoài hai mép rãnh nên chắc chắn không còn viền quầng; "
               "đổi lại phần sửa tràn sang da lành quanh nếp và để lại một mảng sáng mờ rộng "
               "hơn chính nếp — nhìn kỹ là thấy một vệt bợt quanh khoé miệng.",
               "The wrinkle map spreads past both banks of the groove so no halo rim can "
               "survive; in exchange the correction runs onto clean skin around the line and "
               "leaves a soft bright patch wider than the wrinkle itself — look closely and "
               "there is a washed smudge around the mouth corner.",
               "Phần sửa bám sát đúng rãnh nên da quanh nếp không bị đụng tới; nhưng ở 0 thì "
               "chỉ đáy rãnh được kéo sáng còn hai mép giữ nguyên tương phản, và kết quả là nếp "
               "trông như được viền bằng bút chì — lỗi nhìn ra ngay.",
               "The correction hugs the groove so the skin around it is untouched; but at 0 "
               "only the groove floor is lifted while both banks keep their contrast, and the "
               "wrinkle ends up looking outlined in pencil — a mistake that reads instantly.",
               _W("le", "warn",
                  "Không nở thì hai mép rãnh giữ nguyên tương phản: giảm xong nếp nào cũng có "
                  "viền sáng-tối hai bên, đúng vẻ 'ảnh đã bị sửa'.",
                  "Without dilation both banks keep their contrast: every reduced wrinkle ends "
                  "up rimmed light-and-dark, the classic 'this photo was worked on' look.", 0),
               ),
            _D("wrinkle_ridge_feather",
               "Phần sửa tan dần ra ngoài nên tuyệt đối không có cạnh cứng nào trên da; đổi lại "
               "đỉnh của bản đồ bị làm bẹt, nên chính chỗ rãnh sâu nhất lại được giảm ít đi và "
               "vùng ảnh hưởng loang rộng ra da lành.",
               "The correction fades outward so no hard edge can appear on skin; in exchange "
               "the map's peak is flattened, so the deepest part of the groove gets reduced "
               "less while the affected area bleeds wider onto clean skin.",
               "Phần sửa dồn đúng vào rãnh nên giảm mạnh nhất ở chỗ cần nhất; nhưng ở 0 thì bản "
               "đồ có biên CỨNG, và một mảng sửa có cạnh cắt nằm trên da phẳng lộ ra thành vệt "
               "— dễ thấy hơn cả chính nếp nhăn.",
               "The correction concentrates on the groove, hitting hardest where it matters; "
               "but at 0 the map has a HARD boundary, and a correction patch with a cut edge "
               "lying on flat skin shows up as a streak — more visible than the wrinkle was.",
               _W("le", "warn",
                  "Bản đồ giữ nguyên biên cứng của phép nở: vệt sửa có cạnh cắt hiện rõ trên da "
                  "nhẵn quanh nếp.",
                  "The map keeps the hard boundary left by the dilation: the correction patch "
                  "shows a cut edge on the smooth skin around the line.", 0),
               ),
            _D("even_radius",
               "Chỉ mảng loang cỡ lớn lọt vào bản đồ nên chi tiết da tuyệt đối an toàn; đổi lại "
               "vệt đỏ nhỏ quanh cánh mũi bị bỏ sót, và ở mép trên bán kính tiến gần lớp nền "
               "nên hiệu ứng yếu hẳn.",
               "Only large blotches enter the map, so skin detail is absolutely safe; in "
               "exchange small red marks around the nostrils are missed, and near the top of "
               "the range the radius approaches the base layer, so the effect weakens sharply.",
               "Bắt được cả mảng nhỏ, nhưng bán kính tiến gần cỡ kết cấu da thì lỗ chân lông "
               "lọt vào bản đồ mảng loang — và 'làm đều' nó đi chính là làm mịn da, đúng thứ "
               "phép này sinh ra để tránh.",
               "Small patches are caught too, but once the radius approaches skin-texture "
               "scale, pores enter the blotch map — and 'evening' them out is skin smoothing, "
               "exactly what this step exists to avoid.",
               _W("le", "warn",
                  "Lớp thông thấp chỉ còn mềm cỡ kết cấu da (thang 0.008 IPD mà app dùng làm "
                  "định nghĩa 'texture'): lỗ chân lông lọt vào bản đồ và Even chuyển thành làm "
                  "mịn.",
                  "The low-pass layer is now only as soft as skin texture (the 0.008 IPD scale "
                  "the app uses as its definition of 'texture'): pores enter the map and Even "
                  "turns into smoothing.", 0.05),
               ),
            _D("sculpt_contour_gain",
               "Hàm thon lại, mũi cao lên, ảnh trông 'đắt tiền' hơn hẳn; quá tay thì dải tối "
               "chạm trần lệch L* và biến thành mảng phẳng dọc quai hàm — đúng kiểu trang điểm "
               "sân khấu.",
               "The jaw slims, the nose rises, the photo looks distinctly 'expensive'; overdo "
               "it and the dark band hits the L* ceiling and turns into a flat patch along the "
               "jawline — exactly the stage-makeup look.",
               "Không vẽ thêm bóng nào nên ảnh trung thực tuyệt đối, đổi lại mặt bè hơn và mũi "
               "mất chiều sâu, ảnh nhìn phẳng như chụp bằng đèn đánh thẳng.",
               "No shadow is painted in at all, so the photo stays perfectly honest; in "
               "exchange the face reads wider and the nose loses depth, leaving the picture as "
               "flat as direct on-camera flash.",
               _W("ge", "warn",
                  "Tiến vào vùng đã đo là quá tay: ở cường độ 0.5, 15% diện tích da chạm trần 6 "
                  "L* và chỗ chạm trần bị cắt cụt thành mảng phẳng.",
                  "Entering the range measured as overdone: at a gain of 0.5, 15% of the skin "
                  "area hits the 6 L* ceiling and every clipped spot becomes a flat patch.", 0.4),
               ),
            _D("sculpt_feature_gain",
               "Vùng T và tam giác dưới mắt bật sáng, mặt tươi và mở ra; quá tay thì hai vùng "
               "đó chạm trần lệch L* và thành mảng sáng bệt như bôi kem giữa trán.",
               "The T-zone and the under-eye triangles light up, opening the face and making it "
               "look fresh; overdo it and those areas hit the L* ceiling and become flat bright "
               "patches, like cream smeared across the forehead.",
               "Giữ đúng ánh sáng của buổi chụp, không thêm gì; đổi lại vùng dưới mắt trũng lại "
               "và giữa khuôn mặt tối hơn, mặt kém nổi.",
               "The shoot's own lighting is kept with nothing added; in exchange the under-eye "
               "area sinks and the centre of the face stays darker, so the face stands out "
               "less.",
               _W("ge", "warn",
                  "Đo ở mặc định 0.13, đỉnh làm sáng đã là 4.0–4.1 L*; gấp ba mức đó thì trường "
                  "sáng chạm trần 6 L* và chỗ chạm trần bị cắt cụt thành mảng phẳng.",
                  "Measured at the 0.13 default, the dodge peak is already 4.0–4.1 L*; at "
                  "triple that the field hits the 6 L* ceiling and every clipped spot flattens "
                  "into a patch.", 0.4),
               ),
            _D("even_knee",
               "Coi cả chênh lệch lớn là mảng loang nên vết thâm nặng cũng được san bớt; biên "
               "độ hiệu chỉnh tự chặn ở 0.607 lần ngưỡng, tức ở 25 là tới ~15 L* — đủ để xoá "
               "luôn khối sáng tối của khuôn mặt.",
               "Even large deviations count as blotches, so heavy dark marks get levelled too; "
               "the correction self-limits at 0.607 times the threshold, i.e. about 15 L* at a "
               "setting of 25 — enough to erase the face's light-and-shade form as well.",
               "Chỉ chênh lệch rất nhỏ mới bị đụng nên khối mặt an toàn tuyệt đối, đổi lại mảng "
               "thâm và mảng đỏ đậm — vốn lệch xa hơn ngưỡng — gần như không được xử lý, thanh "
               "Even trông như không chạy.",
               "Only very small deviations are touched, so the face's form is absolutely safe; "
               "in exchange dark marks and strong red patches — which deviate further than the "
               "threshold — are barely treated, and the Even slider looks dead.",
               _W("ge", "warn",
                  "Hiệu chỉnh có thể lên tới ~12 L* (0.607 lần ngưỡng), trong khi quá 8 L* là "
                  "mắt đã đọc ra 'được vẽ lên' — khối của khuôn mặt bị san chứ không chỉ mảng "
                  "loang.",
                  "The correction can reach about 12 L* (0.607 times the threshold), while "
                  "anything past 8 L* already reads as 'painted on' — the face's form gets "
                  "levelled, not just the blotches.", 20),
               ),
            _D("even_base_radius",
               "Mốc so sánh tiến về một mức chung cho cả khuôn mặt, nên chênh lệch giữa hai nửa "
               "mặt cũng bị tính là mảng loang — đúng cái bẫy đã đo được: 5 trong 7 điểm phần "
               "trăm 'đều hơn' chỉ là do khối sáng của softbox bị ép phẳng.",
               "The reference drifts toward a single level for the whole face, so the "
               "difference between its two halves counts as a blotch too — exactly the measured "
               "trap: 5 of the 7 percentage points of 'more even' came purely from flattening "
               "the softbox's lighting form.",
               "Mốc bám sát từng vùng nên đèn được giữ tuyệt đối; bám sát quá thì chính mảng "
               "loang trở thành mốc của nó, mảng biến mất khỏi bản đồ và thanh Even gần như hết "
               "tác dụng.",
               "The reference hugs each local area, so the lighting is preserved absolutely; "
               "hug too closely and a blotch becomes its own reference, disappears from the "
               "map, and the Even slider all but stops working.",
               _W("le", "warn",
                  "Bán kính nền tiến gần bán kính làm đều (mặc định 0.11): hai lớp thông thấp "
                  "gần trùng nhau, hiệu của chúng còn rất ít và Even chạy mà ảnh gần như không "
                  "đổi.",
                  "The base radius closes in on the evening radius (default 0.11): the two low- "
                  "pass layers nearly coincide, little is left of their difference, and Even "
                  "runs with almost no visible change.", 0.25),
               ),
            _D("even_keep_light",
               "Khối sáng của đèn được giữ nguyên vẹn, chỉ mảng loang bị xoá; ở 1.0 thì không "
               "còn chút cân bằng nào giữa hai nửa mặt, nên mặt bị đèn đánh lệch vẫn lệch y như "
               "cũ.",
               "The lighting's form is kept fully intact and only blotches are erased; at 1.0 "
               "there is no balancing at all between the two halves of the face, so an unevenly "
               "lit face stays just as uneven.",
               "Hai nửa mặt được kéo về gần nhau hơn, nhưng hạ sâu là ép phẳng luôn khối của "
               "softbox — ở 0 thì mặt mất hết chiều sâu, thành hình cắt giấy.",
               "The two halves of the face are pulled closer together, but drop it far and the "
               "softbox's form is flattened as well — at 0 the face loses all depth and becomes "
               "a paper cutout.",
               _W("le", "danger",
                  "Phép này quay về bản chỉ-dùng-trung-vị đã đo trên bốn ảnh: phần lớn cái 'đều "
                  "hơn' đến từ việc ép phẳng khối đèn, còn mảng loang cục bộ chỉ giảm 0.7–3.6% "
                  "và trên hai ảnh còn TĂNG.",
                  "This reverts to the median-only version measured on four photos: most of the "
                  "'more even' result came from flattening the lighting, while local blotches "
                  "dropped only 0.7–3.6% — and on two of the photos they actually INCREASED.", 0.2),
               ),
            _D("sculpt_blur",
               "Trường sáng-tối trải rất rộng nên tuyệt đối không lộ mép của vùng nào; đổi lại "
               "nó thôi bám theo đường quai hàm và biến thành một mảng tối chung ở nửa dưới "
               "khuôn mặt — mặt trông tối đi chứ không thon lại.",
               "The light-and-shade field spreads very wide so no region edge can show; in "
               "exchange it stops following the jawline and turns into a general darkening of "
               "the lower face — the face reads darker rather than slimmer.",
               "Khối bám sát đường hàm và cánh mũi nên tác dụng thon gọn rõ hơn; nhưng làm mềm "
               "ít thì hình dạng của chính các vùng hiện ra: mặt phẳng thẳng của đa giác viền "
               "mặt, và cái lỗ hình lông mày khoét giữa vùng T — bản đầu của module để 0.07 và "
               "in ra đúng như một hình dán lên mặt.",
               "The shading hugs the jaw and nose wing so the slimming reads more clearly; but "
               "with little softening the regions' own shapes appear: the straight facets of "
               "the face-outline polygon, and the eyebrow-shaped hole in the T-zone — the "
               "module's first version used 0.07 and printed out looking like a sticker on the "
               "face.",
               _W("le", "warn",
                  "Dưới mức làm mềm tối thiểu: bản đồ Dodge & Burn còn nguyên mép thẳng của đa "
                  "giác viền mặt và lỗ hình lông mày giữa trán.",
                  "Below the minimum softening: the Dodge & Burn map still shows the straight "
                  "facets of the face-outline polygon and an eyebrow-shaped hole on the "
                  "forehead.", 0.25),
               ),
            _D("sculpt_nose_side",
               "Dải tối hai bên mũi rộng và mềm hơn; rộng quá thì bóng leo lên gò má thành hai "
               "vệt bẩn chạy dọc mặt, không ai đọc ra đó là mũi cao.",
               "The dark band beside the nose gets wider and softer; too wide and the shadow "
               "climbs onto the cheekbones as two dirty streaks running down the face, which "
               "nobody reads as a higher nose bridge.",
               "Bóng ép sát cánh mũi nên mũi gọn hẳn, nhưng hẹp quá thì nó thành một đường kẻ "
               "chì hai bên sống mũi thay vì một bóng đổ — nhìn ra ngay là vẽ.",
               "The shadow hugs the nostril wings so the nose reads much slimmer, but too "
               "narrow and it becomes a pencil line on either side of the bridge instead of a "
               "cast shadow — obviously drawn on.",
               _W("ge", "warn",
                  "Dải rộng gần bằng cả bề ngang mũi: bóng tràn lên gò má thành hai vệt bẩn "
                  "thay vì bám dọc cánh mũi.",
                  "The band is nearly as wide as the nose itself: the shadow spills onto the "
                  "cheekbones as two dirty streaks instead of hugging the nostril wings.", 0.85),
               ),
            _D("sculpt_max_l",
               "Nới trần thì hai núm cường độ mới thực sự đi hết vào ảnh; nhưng khối mặt đẹp "
               "nằm trong 4–6 L*, quá 8 L* là mắt đọc ra ngay 'được vẽ lên'.",
               "Raising the ceiling lets the two strength knobs actually reach the image in "
               "full; but good facial modelling lives in 4–6 L*, and past 8 L* the eye "
               "immediately reads it as 'painted on'.",
               "Chặn chặt nên không bao giờ quá tay; hạ xuống 2–3 L* thì trường tạo khối chạm "
               "trần trên diện rộng (đo ở mặc định, đỉnh đã là 5.2–5.8 L*) và chỗ chạm trần bị "
               "cắt cụt thành mảng phẳng có gờ.",
               "A tighter cap makes overdoing it impossible; drop it to 2–3 L* and the "
               "sculpting field hits the ceiling over a wide area (measured at defaults, peaks "
               "are already 5.2–5.8 L*), where it is clipped into flat patches with a visible "
               "ridge.",
               _W("ge", "warn",
                  "Trần trên 8 L* thì không còn là rào chắn: khối đẹp nằm ở 4–6 L*, và quá 8 L* "
                  "là ảnh đọc ra ngay là được vẽ lên.",
                  "A ceiling above 8 L* is no longer a guard rail: good modelling sits at 4–6 "
                  "L*, and past 8 L* the photo immediately reads as painted.", 9),
               _W("le", "warn",
                  "Đo ở mặc định, đỉnh tạo khối đã là 5.2–5.8 L* — trần dưới 3 cắt cụt trường "
                  "trên diện rộng và để lại mảng phẳng có gờ ở rìa.",
                  "Measured at defaults, the sculpting peaks already reach 5.2–5.8 L* — a "
                  "ceiling under 3 clips the field over a wide area, leaving flat patches with "
                  "a ridge at their edge.", 3),
               ),
            _D("shine_max",
               "Vết bóng bị nén sâu hơn ở cùng mức thanh trượt; tới 1.0 là lấy sạch phần sáng "
               "vượt ngưỡng, mặt bệt như tượng sáp và không bước nào ở sau chữa lại được.",
               "Shine is pressed down harder at the same slider setting; at 1.0 everything "
               "above the threshold is taken away, the face goes as flat as a wax statue, and "
               "no later step can bring it back.",
               "Da giữ được phản xạ nên vẫn trông ẩm và sống, đổi lại mặt đổ dầu nhiều thì kéo "
               "Shine hết cỡ vẫn còn nguyên vệt bóng trên trán và sống mũi.",
               "Skin keeps its reflections so it still looks moist and alive; in exchange, on a "
               "very oily face the Shine slider at full travel still leaves the patches on the "
               "forehead and nose bridge.",
               _W("ge", "danger",
                  "Ở 1.0 không còn 15% phản xạ được giữ lại như ở mặc định 0.85 — mặt bệt như "
                  "tượng sáp và thông tin bề mặt mất hẳn.",
                  "At 1.0 nothing is left of the 15% reflection the 0.85 default preserves — "
                  "the face goes flat as a wax statue and the surface information is gone for "
                  "good.", 1),
               ),
            _D("shine_threshold",
               "Sàn dâng lên gần trung vị độ sáng da (đo trên bốn ảnh studio: 0.86) nên phần "
               "lớn diện tích da bị loại khỏi phép dò — an toàn tuyệt đối, nhưng thanh Shine "
               "gần như vô hiệu trên ảnh phơi sáng bình thường.",
               "The floor rises toward the median skin brightness (measured on four studio "
               "photos: 0.86), so most of the skin area is excluded from detection — perfectly "
               "safe, but the Shine slider becomes nearly useless on normally exposed shots.",
               "Cho ngưỡng thích nghi làm việc được cả trên ảnh thiếu sáng hay da sẫm; hạ quá "
               "thì sàn không còn chặn gì và vùng da phía khuất sáng cũng có cơ hội bị tính là "
               "bóng dầu rồi bị hạ thêm.",
               "Lets the adaptive threshold work on low-light shots and dark skin as well; drop "
               "it too far and the floor stops guarding anything, so skin on the shadow side "
               "can also be counted as shine and darkened further.",
               _W("ge", "warn",
                  "Từ mốc trung vị độ sáng da đo được (0.86) trở lên, sàn cắt gần hết vùng da: "
                  "bóng dầu thật cũng không được nhận và thanh Shine như không chạy.",
                  "From the measured median skin brightness (0.86) upward, the floor cuts away "
                  "nearly the whole skin area: even real shine goes undetected and the Shine "
                  "slider appears dead.", 0.86),
               ),
            _D("shine_radius",
               "Chỉ mảng bóng cỡ lớn được nhận và trường nén trải rộng nên chuyển tiếp rất mềm; "
               "rộng quá thì da bình thường quanh vết bóng cũng bị hạ theo, ra một mảng xỉn to "
               "hơn hẳn vết bóng.",
               "Only large shine patches are detected and the suppression field spreads wide, "
               "so transitions are very soft; too wide and the normal skin around a shine spot "
               "is pulled down too, leaving a dull patch much larger than the shine itself.",
               "Bám sát từng vết bóng nhỏ, nhưng ở mép dưới của khoảng (0.02 ipd ≈ 3.6 px trên "
               "proxy IPD 182) lớp nền bám luôn từng chi tiết: mỗi lỗ chân lông bắt sáng và "
               "từng sợi tóc đều bị tính là bóng dầu.",
               "Hugs each small shine spot, but at the range's lower edge (0.02 ipd ≈ 3.6 px on "
               "an IPD-182 proxy) the base layer clings to every fine detail: every light- "
               "catching pore and every hair strand counts as shine.",
               _W("le", "warn",
                  "Ở 0.02 ipd (≈3.6 px trên proxy IPD 182) lớp nền bám sát từng chi tiết nhỏ, "
                  "nên phép dò mất đúng tính chất 'bóng dầu là mảng cỡ lớn' và bắt cả lỗ chân "
                  "lông lẫn sợi tóc.",
                  "At 0.02 ipd (≈3.6 px on an IPD-182 proxy) the base layer clings to every "
                  "small detail, so detection loses exactly the property that 'shine is a "
                  "large-scale patch' and starts catching pores and hair strands.", 0.025),
               ),
            _D("shine_base_pct",
               "Mức 'da khuếch tán' đặt cao nên chỉ vài điểm sáng nhất trên sống mũi bị tính là "
               "bóng: da an toàn tuyệt đối, đổi lại trán đổ dầu cả mảng vẫn còn nguyên.",
               "The 'diffuse skin' level is set high so only the few brightest points on the "
               "nose bridge count as shine: the skin is perfectly safe, but a whole oily "
               "forehead is left untouched.",
               "Nhận rộng tay hơn nên vệt bóng mờ cũng được xử lý; hạ sâu thì theo đúng định "
               "nghĩa, phần lớn diện tích da nằm trên mức nền và bị hạ sáng — cả khuôn mặt xỉn "
               "đi và mất khối.",
               "Detection gets more generous so faint shine is treated too; drop it far and, by "
               "definition, most of the skin area sits above the base level and gets darkened — "
               "the whole face dulls down and loses its form.",
               _W("le", "warn",
                  "Mức nền lấy ở phân vị 35 nghĩa là 65% diện tích da nằm TRÊN nó và bị coi là "
                  "bóng dầu: cả mặt bị nén sáng chứ không riêng vết bóng.",
                  "Taking the base at the 35th percentile means 65% of the skin area lies ABOVE "
                  "it and counts as shine: the whole face gets compressed, not just the shiny "
                  "spots.", 35),
               ),
            _D("shine_span",
               "Chuyển tiếp mềm ra nên quanh đốm bóng không còn viền; rộng quá thì cả vùng má "
               "hứng sáng cũng nằm trong tầm và bị nén xuống theo, mặt mất chỗ sáng nhất và bẹt "
               "đi.",
               "The transition softens so no rim forms around a shine spot; too wide and light- "
               "catching cheek areas fall within reach and get compressed too, so the face "
               "loses its brightest areas and flattens.",
               "Vết bóng bị bắt dứt khoát và chỉ đúng chỗ bóng; hẹp quá thì quanh mỗi đốm hiện "
               "một viền nhìn thấy được — mắt cực nhạy với chỗ gãy trên một bề mặt trơn.",
               "Shine is caught decisively and only where it truly is; too narrow and every "
               "spot gets a visible rim around it — the eye is acutely sensitive to a break on "
               "a smooth surface.",
               _W("le", "warn",
                  "Dải hẹp gần như một ngưỡng cứng: mỗi đốm bóng sau khi hạ để lại một viền "
                  "thấy rõ trên da.",
                  "The ramp is nearly a hard threshold: every suppressed shine spot leaves a "
                  "clearly visible rim on the skin.", 3),
               ),
            _D("shine_sat_lo",
               "Cửa mở rộng nên bóng dầu nhạt cũng nhận đủ lực; đẩy sát mức 'hết tính là bóng' "
               "thì da chỉ đơn thuần được chiếu sáng mạnh cũng bị hạ — gò má tối lại và khuôn "
               "mặt mất khối.",
               "The gate opens wider so faint shine also gets full strength; push it near the "
               "'zero-shine' level and merely well-lit skin gets pulled down too — the "
               "cheekbones darken and the face loses its form.",
               "Chỉ phản xạ gương thật nhạt màu mới được tính đủ nên khối mặt an toàn; đổi lại "
               "vệt bóng còn giữ chút sắc da chỉ được xử lý một phần và vẫn nhìn thấy.",
               "Only genuinely desaturated specular reflection gets full weight, so the face's "
               "form is safe; in exchange shine that still carries some skin colour is only "
               "partly treated and stays visible.",
               _W("ge", "warn",
                  "Gần trùng mức 'hết tính là bóng' (mặc định 1.02): cửa bão hoà co lại thành "
                  "một ngưỡng cứng nằm ngay giữa phân bố bão hoà của da, nên da bình thường bị "
                  "nhận nhầm là bóng và gò má bị hạ xuống.",
                  "Almost level with the 'zero-shine' setting (default 1.02): the saturation "
                  "gate collapses into a hard threshold sitting right in the middle of the "
                  "skin's saturation distribution, so normal skin is misread as shine and the "
                  "cheekbones get pulled down.", 0.95),
               ),
            _D("shine_sat_hi",
               "Cửa mở qua khỏi mức da bình thường nên chuyển tiếp rất mềm và không sót vệt "
               "bóng nào; mở quá thì da còn nguyên sắc cũng nhận một phần lực và vùng nén lan "
               "ra ngoài vết bóng.",
               "The gate opens past normal skin so transitions are very soft and no shine is "
               "missed; open it too far and fully coloured skin also takes a share of the "
               "effect, spreading the suppression beyond the shine itself.",
               "Siết vào đúng phần nhạt màu, nhưng mốc so là trung vị bão hoà của chính vùng da "
               "— đóng cửa ở 1.0 hay thấp hơn là cắt mất nửa phân bố, và vết bóng bị xử lý "
               "loang lổ.",
               "Tightens onto the desaturated part only, but the reference is the skin region's "
               "own saturation median — closing the gate at 1.0 or below cuts off half the "
               "distribution and shine gets treated patchily.",
               _W("le", "warn",
                  "Đóng cửa ngay tại hoặc dưới trung vị bão hoà của da là cắt mất nửa phân bố: "
                  "nhiều điểm bóng thật rơi ra ngoài cửa và vùng xử lý thành loang lổ.",
                  "Closing the gate at or below the skin's saturation median cuts off half the "
                  "distribution: many genuinely shiny points fall outside it and the treated "
                  "area comes out patchy.", 1),
               ),
            _D("shine_chroma_restore",
               "Vùng vừa hạ bóng lấy lại sắc da nên không còn mảng xám; ở 1.0 thì cả vùng bị ép "
               "về đúng một màu và mất chuyển sắc, thành một mảng màu phẳng giữa khuôn mặt.",
               "The de-shined area gets its skin colour back so no gray patch remains; at 1.0 "
               "the whole area is forced to a single colour and loses its gradation, becoming a "
               "flat patch of colour in the middle of the face.",
               "Màu gốc được giữ nguyên tuyệt đối, nhưng bóng dầu vốn làm bạc màu da — hạ sáng "
               "mà không trả màu thì để lại một mảng xám giữa khuôn mặt hồng, giả hơn cả vết "
               "bóng ban đầu.",
               "The original colour is preserved absolutely, but shine washes skin colour out — "
               "darkening without restoring colour leaves a gray patch in the middle of a pink "
               "face, faker-looking than the original shine.",
               _W("eq", "warn",
                  "Tắt hẳn phần trả màu: chỗ vừa hạ bóng thành mảng xám giữa khuôn mặt hồng.",
                  "Colour restoration is switched off entirely: the de-shined spot turns into a "
                  "gray patch in the middle of a pink face.", 0),
               _W("ge", "warn",
                  "Cả vùng bóng bị ép về đúng một màu da: chuyển sắc trong vùng biến mất, để "
                  "lại một mảng màu phẳng.",
                  "The whole shine region is forced to one single skin colour: the gradation "
                  "inside it disappears, leaving a flat patch of colour.", 1),
               ),
            _D("shine_field_smooth",
               "Trường nén trơn hơn nên lỗ chân lông trong vùng bóng sống nguyên vẹn; mượt quá "
               "thì phần nén trải sang cả da tối quanh đốm và để lại một quầng xỉn rộng hơn vết "
               "bóng.",
               "The suppression field gets smoother so pores inside the shine area survive "
               "intact; smooth it too much and the suppression spreads onto the darker skin "
               "around the spot, leaving a dull halo wider than the shine.",
               "Phần nén bám sát đúng đốm bóng; nhưng để 0 là tắt hẳn bước này — đo trên bốn "
               "ảnh, biên độ chi tiết trong vùng bóng tụt 15–25% ở thanh trượt 100, tức kết cấu "
               "bị bào đúng chỗ vừa xử lý.",
               "The suppression hugs the shine spot exactly; but 0 turns the step off entirely "
               "— measured on four photos, detail amplitude inside the shine area drops 15–25% "
               "at slider 100, i.e. texture is shaved off right where the work was done.",
               _W("eq", "warn",
                  "Tắt hẳn: đo trên bốn ảnh, biên độ chi tiết trong vùng bóng tụt 15–25% ở "
                  "thanh trượt 100 — da mất kết cấu đúng chỗ vừa xử lý.",
                  "Switched off entirely: measured on four photos, detail amplitude in the "
                  "shine region drops 15–25% at slider 100 — the skin loses texture exactly "
                  "where it was just worked on.", 0),
               ),
            _D("unify_strength",
               "Mảng đỏ cánh mũi và mảng ngả vàng ở trán biến mất nhanh; ở 1.0 thì cả vùng da "
               "bị ép về đúng một sắc — má ửng tự nhiên mất sạch và da thành mảng màu đồng nhất "
               "như ma-nơ-canh.",
               "Red patches around the nostrils and yellowish areas on the forehead vanish "
               "quickly; at 1.0 the whole skin area is forced to a single hue — the natural "
               "cheek flush goes with it and the skin turns into one uniform colour, like a "
               "mannequin.",
               "Giữ nguyên chuyển sắc tự nhiên của da, đổi lại loang màu quanh mũi và quanh "
               "miệng gần như không đổi dù kéo thanh Unify hết cỡ.",
               "The skin's natural colour gradation is kept as is; in exchange the colour "
               "blotches around the nose and mouth barely change even with the Unify slider at "
               "full travel.",
               _W("ge", "warn",
                  "Kéo gần như toàn bộ pixel da về đúng một màu: má ửng và chuyển sắc giữa "
                  "trán, má, cằm biến mất cùng lúc, da đọc ra là màu tô chứ không phải da.",
                  "Pulls nearly every skin pixel to one single colour: the cheek flush and the "
                  "colour gradation between forehead, cheeks and chin disappear together, and "
                  "the skin reads as paint rather than skin.", 0.9),
               ),
            _D("unify_sample_pct",
               "Tông đích kéo về phía mảng da ĐẬM và ẤM nhất của khuôn mặt, nên vùng nhợt quanh "
               "miệng và cằm được kéo lên bằng phần còn lại; đổi lại cả khuôn mặt ngả sang hồng-"
               "vàng và bắt đầu lệch màu so với cổ, tai và bàn tay — ba chỗ Unify không đụng tới.",
               "The target tone moves toward the DEEPEST, warmest patch of skin on the face, so "
               "the pale zone around the mouth and chin is lifted to match the rest; in exchange "
               "the whole face drifts pink-yellow and starts to mismatch the neck, ears and "
               "hands — the three places Unify never touches.",
               "Tông đích kéo về phía mảng da NHẠT nhất, nên vết ửng đỏ cánh mũi và quanh miệng "
               "bị dập mạnh nhất; nhưng cả khuôn mặt cũng bợt theo và lệch màu so với cổ và tay "
               "theo chiều ngược lại. Ở đúng 50 là trung vị — mốc duy nhất miễn nhiễm với một "
               "vết ửng lớn kéo lệch phép thống kê.",
               "The target tone moves toward the PALEST patch, so the flush on the nose wing and "
               "around the mouth is knocked down hardest; but the whole face washes out with it "
               "and mismatches the neck and hands the other way. Exactly 50 is the median — the "
               "one setting immune to a large flush skewing the statistic.",
               ),
            _D("tone_temp_gain",
               "Thanh Temperature ăn mạnh, cứu được ảnh ám xanh nặng; đẩy cao thì ở ±100 chỉ "
               "riêng vùng da đổi màu còn cổ và tay giữ nguyên — ranh giới dọc quai hàm hiện "
               "ra.",
               "The Temperature slider bites harder and can rescue a heavy blue cast; push it "
               "high and at ±100 only the skin changes colour while the neck and hands stay put "
               "— a boundary appears along the jawline.",
               "Chỉnh nhiệt màu da rất nhẹ tay, gần như không thể làm hỏng; về 0 thì thanh "
               "Temperature của nhóm Tông da hết tác dụng và phải sửa ám màu ở nhóm Màu toàn "
               "ảnh.",
               "Skin temperature adjusts very gently and is almost impossible to ruin; at 0 the "
               "Skin Tone group's Temperature slider does nothing and any cast has to be fixed "
               "in the whole-image Color group.",
               _W("ge", "warn",
                  "Ở ±100, riêng vùng da bị dịch màu quá mạnh trong khi cổ, tai và bàn tay "
                  "không đổi — mặt và người thành hai màu, ranh giới lộ dọc quai hàm.",
                  "At ±100 the skin alone shifts far too much while the neck, ears and hands "
                  "stay unchanged — face and body end up two different colours, with the "
                  "boundary showing along the jawline.", 20),
               ),
            _D("tone_tint_gain",
               "Dập được ám lục của đèn huỳnh quang; nhưng mắt bắt sắc hồng-lục sai trên da "
               "nhanh hơn hẳn sắc vàng-lam — biên độ lớn thì lỡ tay một chút là da ngả lục và "
               "ảnh đọc ra ngay là hỏng.",
               "Strong enough to kill the green cast of fluorescent lighting; but the eye "
               "catches a wrong pink-green cast on skin far faster than a yellow-blue one — "
               "with a large gain, a slight overshoot turns skin greenish and the photo "
               "instantly reads as broken.",
               "Rất khó làm hỏng màu da; đổi lại ảnh ám hồng hay ám lục thật thì kéo Tint hết "
               "cỡ cũng không kéo lại được.",
               "Very hard to ruin skin colour; in exchange, a genuinely pink or green cast "
               "cannot be corrected even with the Tint slider at full travel.",
               _W("ge", "warn",
                  "Biên độ Tint vượt xa biên độ Temperature (mặc định 9) là đi ngược lý do nó "
                  "được đặt thấp hơn: da ngả lục đọc ra ngay là ảnh hỏng, trong khi da ngả vàng "
                  "còn đọc được là ánh đèn.",
                  "A Tint gain far above the Temperature gain (default 9) reverses the reason "
                  "it was set lower: greenish skin instantly reads as a broken photo, while "
                  "yellowish skin can still read as lamp light.", 15),
               ),
            _D("radiance_gain",
               "Vùng tối của da được mở sáng, mặt tươi và nở ra; quá tay thì nửa tối bắt kịp "
               "nửa sáng, khối mặt biến mất và ảnh đọc ra là bị kéo shadow chứ không phải da "
               "rạng rỡ.",
               "The dark side of the skin opens up and the face looks fresher and fuller; "
               "overdo it and the shadow side catches up with the lit side, the face's form "
               "vanishes, and the result reads as lifted shadows rather than radiant skin.",
               "Nâng nhẹ nên khối mặt được giữ nguyên; về 0 thì thanh Radiance hết tác dụng và "
               "vùng khuất sáng vẫn đục như cũ.",
               "A gentle lift keeps the face's form intact; at 0 the Radiance slider does "
               "nothing and the shadow side stays as murky as before.",
               _W("ge", "warn",
                  "Ở thanh trượt 100, vùng tối được nâng 20 L* trở lên — gấp nhiều lần biên độ "
                  "4–6 L* của cả phép tạo khối, nên khối của khuôn mặt bị san gần hết.",
                  "At slider 100 the dark areas are lifted 20 L* or more — several times the "
                  "4–6 L* range of the whole sculpting step, so the face's form is almost "
                  "entirely levelled.", 20),
               ),
            _D("radiance_lo",
               "Nhiều vùng được nâng đủ biên độ nên hiệu ứng mạnh và đều tay; đẩy sát mốc trên "
               "thì dải chuyển tiếp hẹp lại và ranh giới nâng hiện thành một đường vắt ngang "
               "má.",
               "More of the face receives the full lift so the effect is strong and even; push "
               "it near the upper point and the transition band narrows until the lift boundary "
               "shows as a line across the cheek.",
               "Chỉ chỗ tối nhất mới được nâng hết và chuyển tiếp trải rộng nên tuyệt đối không "
               "lộ; đổi lại vùng khuất sáng chỉ được nâng một phần, nhìn như thanh trượt không "
               "chạy.",
               "Only the darkest spots get the full lift and the transition spreads wide so "
               "nothing ever shows; in exchange the shadow side is lifted only partly and the "
               "slider looks inactive.",
               _W("ge", "warn",
                  "Sát mốc 'trên mức này không nâng' (mặc định 0.85): dải chuyển tiếp còn quá "
                  "hẹp và chỗ hết nâng hiện thành một đường thấy được trên má.",
                  "Close to the 'no lift above' point (default 0.85): the transition band is "
                  "left too narrow and the end of the lift shows as a visible line across the "
                  "cheek.", 0.65),
               ),
            _D("radiance_hi",
               "Phần được nâng vươn lên cả vùng sáng nên da sáng đều hơn; kéo sát 1.0 là nâng "
               "luôn chỗ đã gần trắng thành cháy — mà cháy là mất thông tin, không bước nào ở "
               "sau chữa lại được.",
               "The lift reaches up into the bright areas so skin brightens more evenly; drag "
               "it toward 1.0 and near-white areas get lifted into clipping — and clipping "
               "destroys information no later step can bring back.",
               "Chỉ vùng thật tối được nâng nên vùng sáng an toàn tuyệt đối; hạ sát mốc dưới "
               "thì dải chuyển tiếp co lại và chỗ hết nâng hiện thành ranh giới thấy được trên "
               "da.",
               "Only genuinely dark areas are lifted so the highlights are perfectly safe; "
               "lower it near the bottom point and the transition band shrinks until the end of "
               "the lift shows as a visible boundary on the skin.",
               ),
            _D("radiance_radius",
               "Bản đồ độ sáng trơn hơn nên phần nâng ra mềm như ánh sáng; lớn quá thì tóc và "
               "lông mày bị kéo vào phép đo, dải da sát chân tóc bị đọc là tối rồi được nâng "
               "lên — thành quầng sáng viền quanh mặt.",
               "The brightness map gets smoother so the lift reads like light; too large and "
               "hair and eyebrows get pulled into the measurement, the strip of skin beside the "
               "hairline reads as dark and gets lifted — leaving a bright halo around the face.",
               "Bám sát chi tiết nên nâng đúng chỗ tối thật; nhỏ quá thì đọc gần như trên ảnh "
               "đầy đủ, nhiễu và đáy lỗ chân lông được nâng theo — da sạn lên đúng chỗ vừa 'làm "
               "rạng rỡ'.",
               "Hugs the detail so the lift lands exactly on truly dark areas; too small and it "
               "reads almost the full image, lifting noise and pore floors along with it — the "
               "skin turns gritty right where it was just 'made radiant'.",
               _W("le", "warn",
                  "Lớp nền chỉ còn mềm cỡ kết cấu da: nhiễu và đáy lỗ chân lông được nâng cùng "
                  "vùng tối — mà vùng tối đúng là nơi nhiễu lộ nhất.",
                  "The base layer is only as soft as skin texture: noise and pore floors get "
                  "lifted along with the shadows — and shadows are exactly where noise shows "
                  "most.", 0.03),
               ),
            _D("rosy_gain",
               "Má ửng rõ, cứu được da tái dưới đèn studio; đẩy cao thì ở ±100 hai gò má hồng "
               "tách hẳn khỏi màu da còn lại, và kéo về chiều âm thì thành hai mảng xám xanh.",
               "The cheeks flush clearly, rescuing pale skin under studio lights; push it high "
               "and at ±100 the two cheekbones separate outright from the rest of the skin "
               "colour, while the negative direction leaves two grayish-green patches.",
               "Ửng rất kín đáo nên gần như không thể lộ; về 0 thì thanh Rosy hết tác dụng và "
               "da tái vẫn tái.",
               "The flush stays so discreet it can hardly ever show; at 0 the Rosy slider does "
               "nothing and pale skin stays pale.",
               ),
            _D("undereye_max",
               "Quầng thâm được kéo về gần màu và độ sáng gò má hơn, vết thâm nhạt đi rõ; càng "
               "gần 1.0 thì hốc mắt bị san bằng theo và khuôn mặt mất khối, phẳng như dán "
               "decal.",
               "Dark circles get pulled closer to the cheek's tone and brightness, so the "
               "shadow clearly fades; the nearer to 1.0, the more the eye socket is levelled "
               "along with it and the face loses its form, flat like a stuck-on decal.",
               "Hốc mắt giữ nguyên khối nên khuôn mặt còn chiều sâu, đổi lại quầng nặng chỉ "
               "nhạt đi một phần dù thanh trượt đã kéo hết cỡ.",
               "The eye socket keeps its form so the face keeps its depth, at the cost of heavy "
               "circles only partly fading even with the slider at full throw.",
               _W("ge", "danger",
                  "Ở 1.0 không còn trần nào: chỗ có sắc quầng bị kéo bằng đúng gò má, hốc mắt "
                  "biến mất và mặt đọc ra phẳng lì.",
                  "At 1.0 nothing caps the operation: wherever there is a cast, the area is "
                  "pulled level with the cheekbone, the socket disappears and the face reads "
                  "dead flat.", 1),
               ),
            _D("undereye_b_gain",
               "Sắc lam-tím của quầng được trả về sắc da mạnh hơn nên vết thâm mờ đi thật chứ "
               "không chỉ sáng lên; đẩy quá 1.0 là bù vượt cả gò má, dưới mắt ngả vàng thành "
               "một mảng khác tông với mặt.",
               "The circle's blue-violet cast is pushed back toward skin color harder, so the "
               "shadow genuinely fades instead of merely brightening; past 1.0 it overshoots "
               "the cheekbone and the under-eye turns yellowish, a patch out of tone with the "
               "rest of the face.",
               "Ít can thiệp vào màu vùng dưới mắt, nhưng phần nâng sáng vẫn chạy — kết quả là "
               "một vệt XÁM sáng, trông giả hơn cả quầng ban đầu vì mắt người đọc 'sáng mà "
               "không có sắc da' là 'đã bị chỉnh'.",
               "Less interference with under-eye color, but the brightening still runs — the "
               "result is a bright GRAY streak that looks faker than the original circle, "
               "because the eye reads 'bright but without skin color' as 'edited'.",
               _W("le", "danger",
                  "Phần nâng sáng KHÔNG giảm theo núm này, nên để thấp là được đúng vệt xám "
                  "sáng — hỏng hơn cả để nguyên quầng.",
                  "The brightening does NOT scale down with this knob, so keeping it low "
                  "produces exactly that bright gray streak — worse than leaving the circle "
                  "alone.", 0.4),
               _W("gt", "warn",
                  "Hệ số nhân vào phần đã bị `undereye_chroma_cap` chặn (mặc định 9), nên trên "
                  "1.0 thì trần a*/b* hết tác dụng và màu dưới mắt có thể vọt qua màu má.",
                  "The gain multiplies a value already limited by `undereye_chroma_cap` "
                  "(default 9), so above 1.0 that cap stops capping and the under-eye color can "
                  "overshoot the cheek's.", 1),
               ),
            _D("undereye_a_gain",
               "Quầng ám tím hoặc ám đỏ được trung hoà mạnh hơn, đổi lại vùng dưới mắt mất bớt "
               "sắc hồng tự nhiên của da và dễ ngả xám khi để cao.",
               "Violet or reddish circles are neutralised harder, at the cost of the under-eye "
               "losing some of the skin's natural pink and drifting toward gray when set high.",
               "Chỉ chữa trục xanh-vàng nên an toàn cho cả hai loại quầng (tím có a* cao, xanh "
               "có a* thấp); quầng ám tím rõ thì còn sót sắc tím dù độ sáng đã được nâng.",
               "Only the blue-yellow axis is corrected, which is safe for both circle types "
               "(violet ones have high a*, blue ones low a*); a clearly violet circle keeps a "
               "violet trace even after the brightness is lifted.",
               _W("gt", "warn",
                  "Trên 1.0 hệ số nhân vượt qua chính trần a*/b* (mặc định 9): phần bù có thể "
                  "đẩy vùng dưới mắt lệch tông sang phía đối nghịch thay vì về đúng màu má.",
                  "Above 1.0 the gain overrides the a*/b* cap itself (default 9): the "
                  "compensation can push the under-eye past the cheek's color into the opposite "
                  "hue instead of matching it.", 1),
               ),
            _D("undereye_l_floor",
               "Cả vùng dưới mắt được mở sáng đều, kể cả nơi không đo được sắc lam-tím — hợp "
               "khi da đã đều màu sẵn, nhưng đó cũng chính là kiểu 'dán một lớp sáng lên hốc "
               "mắt' làm mặt mất khối.",
               "The whole under-eye is opened up evenly, including where no blue-violet cast is "
               "measured — useful when the skin is already even-toned, but this is also exactly "
               "the 'paste a bright layer over the socket' look that flattens the face.",
               "Chỉ nâng sáng đúng chỗ thật sự có sắc quầng nên hốc mắt còn nguyên khối; chỗ "
               "tối do đổ bóng thì để nguyên, mắt vẫn có thể trông nặng.",
               "Brightening runs only where a real cast is present, so the socket keeps its "
               "form; areas dark from shadow are left alone, and the eyes may still look heavy.",
               _W("ge", "danger",
                  "Từ 0.7 phần nâng sáng gần như bỏ qua điều kiện có sắc quầng: cả hốc mắt bị "
                  "nâng đều và vùng mắt mất khối. Bóng của bọng là việc của thanh Eye Bags, "
                  "không phải của núm này.",
                  "From 0.7 up, the lift all but ignores the cast condition: the entire socket "
                  "is raised evenly and the eye area loses its form. Bag shadows are the Eye "
                  "Bags slider's job, not this knob's.", 0.7),
               ),
            _D("undereye_cap",
               "Quầng thật sâu được bù trọn vẹn hơn; nhưng hàng mi, khoé mắt và bóng sống mũi "
               "lọt vào rìa vùng cũng được bù theo, thành hai mảng sáng vẽ đè lên cấu trúc con "
               "mắt.",
               "Genuinely deep circles get compensated more fully; but lashes, the eye corner "
               "and nose-bridge shadow straying into the region's rim get compensated too, "
               "painting two bright patches over the structure of the eye.",
               "Chỉ chạm tới phần lệch nông nên cấu trúc quanh mắt an toàn; quầng thâm vốn sâu "
               "4–8 L* so với gò má, đặt trần quá thấp thì phép bù bão hoà trước khi chữa xong "
               "và vẫn thấy vệt.",
               "Only shallow deviations are touched, so the structures around the eye stay "
               "safe; dark circles run 4–8 L* below the cheekbone, and too low a cap saturates "
               "before the correction is finished, leaving the streak visible.",
               _W("ge", "danger",
                  "Đo trước khi có trần: sai lệch cực đại rò ra ngoài vùng lên tới 20.9 L*. Đặt "
                  "trần trên mức đó là coi như không còn trần — mảng sáng đè lên mi và khoé mắt "
                  "quay lại.",
                  "Measured before the cap existed: peak error leaking outside the region "
                  "reached 20.9 L*. Setting the cap above that is the same as having no cap — "
                  "the bright patches over lashes and eye corners come back.", 21),
               _W("le", "warn",
                  "Quầng thâm sâu 4–8 L* so với gò má; trần từ 6 trở xuống bão hoà ngay trong "
                  "dải đó nên quầng bình thường cũng chỉ chữa được một phần.",
                  "Dark circles run 4–8 L* below the cheekbone; a cap of 6 or less saturates "
                  "inside that very range, so even an ordinary circle is only partly corrected.", 6),
               ),
            _D("undereye_chroma_cap",
               "Quầng xanh nặng (lệch b* tới 10 đơn vị) được chữa hết màu; đổi lại sắc rò ra "
               "rìa vùng nhiều hơn — nới từ 6 lên 9 đổi 2.0 lấy 2.7 b* rò ra rìa.",
               "Heavy blue circles (deviating up to 10 units in b*) get their color fully "
               "corrected; in exchange more cast leaks at the region's rim — loosening from 6 "
               "to 9 traded 2.0 for 2.7 b* of rim leak.",
               "Rìa vùng sạch hơn, mi và khoé mắt ít bị đụng tới; nhưng quầng nặng còn sót màu, "
               "và vì cửa nâng sáng đo theo chính trần này nên hạ nó xuống lại làm phần nâng "
               "sáng chạy rộng hơn.",
               "The rim stays cleaner and lashes and eye corners are touched less; but heavy "
               "circles keep residual color, and since the brightening gate is measured against "
               "this very cap, lowering it makes the lift run more widely.",
               _W("le", "warn",
                  "Ở 6, sai lệch màu còn lại là 7.75 dE trên bài thử quầng tổng hợp, so với "
                  "7.11 dE ở 9 — quầng xanh nặng chữa không hết.",
                  "At 6 the residual color error is 7.75 dE on the synthetic dark-circle test, "
                  "versus 7.11 dE at 9 — heavy blue circles are left half-corrected.", 6),
               _W("ge", "warn",
                  "Gấp rưỡi mức lệch b* của quầng xanh nặng nhất ghi nhận được (10 đơn vị): "
                  "trần không còn chặn gì thật, sắc bị bù lan sang hàng mi và khoé mắt.",
                  "Half again the b* deviation of the heaviest recorded blue circle (10 units): "
                  "the cap no longer limits anything real, and the color correction spreads "
                  "onto lashes and eye corners.", 15),
               ),
            _D("eyebag_radius",
               "Trường sáng đọc ra KHỐI nên bóng bọng rộng được làm phẳng gọn ghẽ; quá lớn thì "
               "cả chuyển sáng của gò má bị tính là bọng và nửa dưới hốc mắt mất chuyển khối.",
               "The light field reads VOLUME, so a wide bag shadow is flattened cleanly; too "
               "large and the cheekbone's own falloff counts as a bag, and the lower half of "
               "the socket loses its modelling.",
               "Bám sát bóng nhỏ, ít động tới gò má; nhỏ quá là trường sáng đọc nếp mi dưới "
               "thành bọng và san phẳng luôn — không bước nào ở sau dựng lại được thứ đó.",
               "Hugs small shadows and barely touches the cheekbone; too small and the light "
               "field reads the lower lid crease as a bag and flattens it — nothing downstream "
               "can rebuild that.",
               _W("le", "danger",
                  "Mặc định 0.090 ra ~16px trên proxy IPD 182px. Còn một nửa thì bán kính xuống "
                  "ngang nếp mi dưới: trường sáng coi nếp mi là bọng và xoá nó, mất là mất hẳn.",
                  "The 0.090 default is ~16px on an IPD-182px proxy. At half that, the radius "
                  "drops to the scale of the lower lid crease: the light field treats the "
                  "crease as a bag and erases it — gone for good.", 0.045),
               ),
            _D("eyebag_softness",
               "Vùng làm phẳng với xuống thấp hơn — tới 1.25 lần bán kính ellipse ở mức 0.5 — "
               "nên bắt được nếp gấp của bọng, vốn nằm dưới ellipse quầng thâm, và tan ra không "
               "để lại mép. Đổi lại phần đủ lực co về giữa (ở 0.55 chỉ còn trong 0.71 bán kính, "
               "ở 1.0 gần như mất hẳn), nên bọng được làm phẳng nhẹ đi, và cái vạt loe ra chạm "
               "tới hàng mi với cánh mũi — đúng lý do trần `eyebag_cap` phải tồn tại.",
               "The flattening zone reaches lower — out to 1.25× the ellipse radius at 0.5 — so "
               "it catches the bag's fold, which sits below the dark-circle ellipse, and fades "
               "out leaving no edge. In exchange the full-strength core pulls inward (at 0.55 "
               "only within 0.71 of the radius, at 1.0 practically gone), so the bag is "
               "flattened less, and the widened skirt reaches the lashes and the nose wing — "
               "exactly why the `eyebag_cap` ceiling has to exist.",
               "Vùng thành một mảng gọn, đủ lực gần như tới sát mép ellipse (ở 0.1 là 0.99 bán "
               "kính), nên bọng bị làm phẳng dứt khoát ngay chỗ ellipse phủ; nhưng chuyển tiếp "
               "chỉ còn trong khoảng 0.99-1.09 bán kính, tức gần như một cạnh cắt hiện ra quanh "
               "vùng dưới mắt, và nếp gấp của bọng nằm thấp hơn thì không được chạm tới.",
               "The zone becomes a compact patch at full strength almost to the ellipse edge "
               "(0.99 of the radius at 0.1), so the bag is flattened decisively right where the "
               "ellipse sits; but the transition is squeezed into 0.99-1.09 of the radius — "
               "practically a cut edge around the under-eye area — and the bag's fold, which "
               "sits lower, is never reached.",
               ),
            _D("eyebag_cap",
               "Bọng sâu, bóng đổ nặng được nâng trọn vẹn hơn; nhưng vùng đã nới rộng chạm hàng "
               "mi và cánh mũi nên chúng cũng bị nâng theo thành mảng sáng.",
               "Deep bags with heavy shadow get lifted more fully; but the widened region "
               "touches the lashes and the nose wing, so those are lifted too, into bright "
               "patches.",
               "Chỉ chạm tới bóng NÔNG, đúng bản chất của bọng, nên mi và cánh mũi an toàn; "
               "bọng nặng thì chỉ dịu đi một phần.",
               "Only SHALLOW shadow is touched, which is what a bag actually is, so lashes and "
               "the nose wing stay safe; heavy bags only partly soften.",
               _W("ge", "warn",
                  "Bọng là bóng NÔNG nên trần này cố ý đặt thấp hơn trần quầng thâm (16 L*). "
                  "Bằng hoặc cao hơn nghĩa là coi bóng hàng mi và bóng cánh mũi cũng là bọng.",
                  "Bags are SHALLOW shadows, so this cap deliberately sits below the dark- "
                  "circle cap (16 L*). At or above it, lash shadow and nose-wing shadow get "
                  "treated as bags too.", 16),
               _W("ge", "danger",
                  "Đo trước khi có trần, phép này nâng tới 20.9 L* ở hàng mi và cánh mũi. Đặt "
                  "trần trên mức đó là quay lại đúng lỗi cũ.",
                  "Measured before the cap existed, this operation lifted up to 20.9 L* at the "
                  "lashes and the nose wing. Setting the cap above that walks straight back "
                  "into the old bug.", 21),
               ),
            _D("eyebag_max",
               "Bọng được làm phẳng gần như hoàn toàn, vùng mắt trông nhẹ hẳn; đổi lại nếp mi "
               "dưới mờ đi, mà đó là một trong vài chi tiết nói cho mắt người biết đây là khuôn "
               "mặt thật.",
               "Bags are flattened almost completely and the eye area looks visibly lighter; in "
               "exchange the lower lid crease fades, and that crease is one of the few details "
               "telling the human eye this is a real face.",
               "Giữ nếp mi dưới và độ thật của vùng mắt, đổi lại bọng nặng chỉ dịu đi chứ không "
               "hết dù kéo hết thanh trượt.",
               "Keeps the lower lid crease and the realism of the eye area, at the cost of "
               "heavy bags only softening rather than disappearing even at full slider throw.",
               _W("ge", "danger",
                  "Gần 1.0 là làm phẳng tuyệt đối trường sáng: nếp mi dưới mất hẳn và vùng mắt "
                  "đọc ra như hình vẽ chứ không phải mặt người.",
                  "Near 1.0 the light field is flattened outright: the lower lid crease is gone "
                  "and the eye area reads as a painting rather than a human face.", 0.95),
               ),
            _D("grain_match",
               "Hạt được trả lại nhiều hơn nên vùng da đã làm mịn hoà vào phần ảnh chưa xử lý; "
               "quá tay thì da lại rõ hạt hơn cả nền, vẫn là dấu hiệu 'đã chỉnh', chỉ ngược "
               "chiều.",
               "More grain is put back, so smoothed skin blends into the untouched parts of the "
               "frame; overdone, the skin ends up grainier than the background — still a "
               "giveaway, just in the other direction.",
               "Da sạch và mịn hơn, nhưng vùng da mịn tuyệt đối nằm cạnh nền còn nhiễu là dấu "
               "hiệu lộ liễu nhất — rõ hơn cả việc mất lỗ chân lông.",
               "Cleaner, smoother skin, but perfectly smooth skin sitting next to a still-noisy "
               "background is the most blatant giveaway there is — clearer than lost pores.",
               ),
            #: Núm của đợt 6 · V4 (26/08) — khớp hạt cho VÙNG VÁ AI (cọ ai + xoá vật thể nền).
            #: Khác `grain_match` ngay trên: cái đó trả hạt cho DA đã làm mịn toàn khuôn, cái này
            #: đo phần hạt THIẾU của riêng mảnh LaMa vừa vá so với vành lân cận rồi rắc đúng phần
            #: đó (cơ chế V3 `core.add_grain(khop_hat=…)`). Đại ca duyệt grain-match 24/08.
            _D("heal_khop_hat",
               "Vùng AI vá nhận lại đúng phần hạt còn thiếu so với da/nền lân cận — mảnh vá thôi "
               "trơ như miếng dán; vùng đã đủ hạt nhận đúng 0, không rắc chồng.",
               "The AI-patched area gets back exactly the grain it lacks versus the surrounding "
               "skin/backdrop — the patch stops reading as a smooth sticker; an already-grainy "
               "patch receives exactly 0, never doubled.",
               "Tắt (0) là đường vá cũ TRÙNG BIT — mảnh LaMa giữ nguyên độ trơn của model, nằm "
               "cạnh nền còn hạt sẽ lộ đúng kiểu 'vá ảnh' mà núm này sinh ra để chữa.",
               "Off (0) is the old patch path bit-for-bit — the LaMa patch keeps the model's "
               "smoothness and, next to grainy surroundings, shows exactly the 'patched photo' "
               "look this knob exists to cure.",
               ),
            _D("fs_texture_radius",
               "Texture chuyển sang nhấn vân da và mảng nhỏ thay vì lỗ chân lông: da trông "
               "'dày' hơn nhưng chi tiết mịn nhất không còn được nhấn.",
               "Texture shifts to emphasising skin grain and small patches rather than pores: "
               "skin looks 'thicker' but the finest detail no longer gets any lift.",
               "Bám đúng dải cao nhất — lỗ chân lông và vân da; nhưng nhỏ quá thì trên ảnh xem "
               "thử bán kính chạm sàn pixel và thanh trượt không đổi gì nữa, trong khi bản xuất "
               "vẫn đổi.",
               "Sits on the highest band — pores and skin grain; but too small and on the "
               "preview the radius hits the pixel floor and the slider stops changing anything, "
               "while the export still changes.",
               _W("le", "warn",
                  "Ở cỡ mặt proxy (IPD 91–331px), mọi giá trị từ đây trở xuống đều rơi về cùng "
                  "sàn 3px nên preview giống hệt nhau; trên bản xuất 44MP thì chúng khác hẳn — "
                  "chỉnh mà không xem trước được.",
                  "At proxy face sizes (IPD 91–331px) every value from here down collapses to "
                  "the same 3px floor, so previews look identical; on a 44MP export they differ "
                  "sharply — tuning with no way to preview it.", 0.008),
               ),
            _D("fs_texture_gain",
               "Cùng một mức Texture cho ra lỗ chân lông và vân da rõ hơn hẳn; trên 1.2 bắt đầu "
               "thấy quầng sáng quanh lỗ chân lông, tức ảnh đọc ra là 'đã qua sharpen'.",
               "The same Texture setting brings out pores and skin grain far more strongly; "
               "above 1.2, halos start showing around pores and the image reads as 'sharpened'.",
               "An toàn, không sinh quầng sáng quanh lỗ chân lông; đổi lại thanh Texture kéo "
               "hết cỡ cũng chỉ nhấn được rất nhẹ, ảnh dễ trông mềm và thiếu chất da.",
               "Safe, with no halos around pores; in exchange even a full Texture pull lifts "
               "very little and the image tends to look soft and short on skin character.",
               _W("gt", "warn",
                  "Trên 1.2 bắt đầu thấy quầng sáng quanh lỗ chân lông — ảnh đọc ra là đã qua "
                  "sharpen chứ không phải da có kết cấu.",
                  "Above 1.2, halos start showing around pores — the image reads as sharpened "
                  "rather than as skin with texture.", 1.2),
               ),
            # ĐÃ NỐI 01/08/2026 — núm chết đầu tiên trong 15 núm được đưa về sống.
            _D("fs_texture_min_px",
               "Texture giữ được tác dụng cả khi khuôn mặt nhỏ trong khung — nhưng sàn càng cao "
               "thì dải tần Texture ăn vào càng thô, lỗ chân lông nhường chỗ cho mảng da, và ở "
               "mặt lớn thanh trượt bắt đầu nhấn khối chứ không còn nhấn vân da.",
               "Texture keeps working even when the face is small in frame — but the higher the "
               "floor, the coarser the band it bites into, trading pores for skin patches, and "
               "on a large face the slider starts lifting form rather than skin grain.",
               "Texture bám đúng lỗ chân lông ở mặt lớn — nhưng ở mặt nhỏ trong khung thì bán "
               "kính tính theo mắt rơi xuống 1 pixel, và Gaussian kernel 1 KHÔNG LÀM GÌ CẢ: đo "
               "trước khi có sàn, Texture=+100 đổi 1.56/255 ở IPD 331 nhưng 0.00/255 ở IPD 91 — "
               "thanh câm ở màn hình xem trước rồi lại chạy khi xuất ảnh.",
               "Texture tracks pores precisely on a large face — but on a small face the "
               "eye-based radius drops to 1 pixel, and a Gaussian kernel of 1 DOES NOTHING: "
               "measured before the floor existed, Texture=+100 changed 1.56/255 at IPD 331 but "
               "0.00/255 at IPD 91 — silent in preview, then working again on export."),
            _D("fs_clarity_radius",
               "Clarity ăn vào khối lớn — gò má, sống mũi — nên da trông dày và có chiều; quá "
               "lớn thì thành kiểu HDR, khuôn mặt vừa bẩn vừa bẹt.",
               "Clarity bites into large forms — cheekbones, the nose bridge — so skin looks "
               "thick and dimensional; too large and it turns into an HDR look, the face both "
               "dirty and flat.",
               "Bám vào chi tiết cỡ trung nên ít làm bẩn khối mặt; xuống thấp thì dải của "
               "Clarity tụt xuống gần dải của Texture và hai thanh trượt cùng nhấn một chỗ.",
               "Sits on mid-scale detail so it dirties the face's form less; go low and "
               "Clarity's band drops close to Texture's, with both sliders lifting the same "
               "thing.",
               _W("le", "warn",
                  "Ở cỡ mặt proxy, cửa sổ của Clarity co lại gần bằng bán kính Texture: hai "
                  "thanh trượt cộng dồn trên cùng một dải, thành nhấn gấp đôi ở lỗ chân lông.",
                  "At proxy face sizes Clarity's window shrinks to nearly Texture's radius: the "
                  "two sliders stack on the same band, doubling the lift on pores.", 0.025),
               ),
            _D("fs_clarity_eps",
               "Nền của Clarity mượt dần về kiểu blur thường nên hiệu ứng mạnh và đều tay hơn; "
               "đổi lại quầng sáng ở biên mũi, quai hàm, chân tóc quay lại — đúng thứ guided "
               "filter được chọn để tránh.",
               "Clarity's base drifts toward a plain blur, so the effect is stronger and more "
               "even-handed; in exchange bright halos return along the nose, jawline and "
               "hairline — exactly what the guided filter was chosen to avoid.",
               "Nền bám sát biên nên không sinh quầng sáng nào; bám quá sát thì gần như không "
               "còn phần chênh lệch để nhấn, thanh Clarity kéo mà ảnh gần như không đổi.",
               "The base hugs edges tightly so no halos form; hug too tightly and there is "
               "almost no difference left to amplify — the Clarity slider moves but the image "
               "barely does.",
               ),
            _D("fs_clarity_gain",
               "Mỗi nấc của thanh Clarity ăn mạnh hơn, nên da trông dày và có chiều mà không "
               "phải kéo thanh lên kịch; đổi lại dải này mang KHỐI của khuôn mặt, nên đẩy cao là "
               "gò má với sống mũi bị nhấn quá tay, ra vẻ HDR — mặt vừa bẩn vừa bẹt.",
               "Every notch of the Clarity slider bites harder, so skin looks thick and "
               "dimensional without pushing the slider to the end; in exchange this band carries "
               "the FORM of the face, so a high gain over-lifts the cheekbones and nose bridge "
               "into an HDR look — the face both dirty and flat.",
               "Thanh Clarity hiền hẳn, khối khuôn mặt sạch và khó chỉnh quá tay; nhưng ở gần 0 "
               "thì kéo hết cỡ vẫn gần như không thấy gì, và người dùng sẽ đi tìm hiệu ứng ở "
               "thanh khác — thường là Texture, nơi nó sẽ nhấn lỗ chân lông thay vì nhấn khối.",
               "The Clarity slider turns gentle, keeping the face's form clean and hard to "
               "overdo; but near 0 even a full throw shows almost nothing, and the user goes "
               "looking for the effect on another slider — usually Texture, where it lifts pores "
               "instead of form.",
               _W("le", "danger",
                  "Thanh Clarity thành thanh CÂM: kéo từ -100 tới +100 không đổi một pixel nào.",
                  "The Clarity slider goes DEAD: dragging it from -100 to +100 changes not one "
                  "pixel.", 0),
               ),

            # ═══ ĐỢT 3 · 25 NÚM VỪA NỐI ═══════════════════════════════════════════════
            # Bảy núm dò đốm + mười núm kết cấu bề mặt + tám núm tông da thân/cằm đôi. Cả 25
            # đã sống trong bảng dự phòng của module từ trước và người dùng KHÔNG chỉnh được
            # — `EngineTuning` không có trường trùng tên nên `getattr` luôn rơi về hằng số.
            # Số đo của từng núm nằm trong `help` bên `tuning.py`.

            # ── Dò đốm ───────────────────────────────────────────────────────────────
            _D("blob_scales",
               "Bộ dò soi thêm nhiều cỡ đốm nên đốm cỡ trung gian ít lọt lưới hơn; đổi lại mỗi "
               "tầng là một lượt lọc nữa trên cả vùng da, và kéo thanh Blemish chờ lâu hơn.",
               "The detector looks at more spot sizes, so in-between sizes slip through less "
               "often; in exchange each scale is another filter pass over the whole skin area, "
               "and every Blemish drag waits longer.",
               "Nhanh hơn, nhưng chỉ còn soi một cỡ đốm: mụn to và tàn nhang li ti không thể "
               "cùng vào lưới, và loại nào lệch cỡ nhất sẽ bị bỏ qua.",
               "Faster, but only one spot size is examined: big pimples and tiny freckles can no "
               "longer both be caught, and whichever is furthest off-size gets ignored.",
               _W("le", "warn",
                  "Một tầng: bộ dò chỉ còn thấy đúng một cỡ đốm — cỡ khác bị bỏ qua im lặng.",
                  "One scale: the detector sees exactly one spot size — every other size is "
                  "silently ignored.", 1)),
            _D("blob_sigma_k",
               "Chỉ những chỗ nổi hẳn lên mới bị coi là khuyết điểm: gần như không bắt nhầm, "
               "nhưng đốm mờ và tàn nhang nhạt bị bỏ qua hẳn — kéo Blemish hết cỡ chúng vẫn còn.",
               "Only clearly standing-out spots count: almost nothing is caught by mistake, but "
               "faint spots and pale freckles are skipped entirely — they survive a full Blemish "
               "throw.",
               "Bắt được cả đốm mờ; nhưng hạ sâu thì lỗ chân lông và nhiễu ảnh cũng vượt ngưỡng, "
               "và bộ vá sẽ đi 'chữa' hàng trăm chỗ vốn là da bình thường.",
               "Faint spots get caught; but push it low and pores and image noise cross the "
               "threshold too, and the patcher goes off 'fixing' hundreds of places that were "
               "just skin.",
               _W("le", "danger",
                  "Dưới 4.5: số đốm dò được trên ảnh mẫu nhảy từ 131 lên 230 mà độ bắt đúng "
                  "không tăng — phần thêm ra là bắt nhầm.",
                  "Below 4.5 the spot count on the sample frame jumps from 131 to 230 with no "
                  "gain in recall — the extra finds are false ones.", 4.5)),
            _D("blob_dE_floor",
               "Sàn cao thì ảnh đã khử nhiễu mạnh không còn bị coi từng lỗ chân lông là khuyết "
               "điểm; đẩy quá cao là chính những vết thâm nhạt cũng nằm dưới sàn và không bao "
               "giờ được xoá.",
               "A high floor stops a heavily denoised frame from treating every pore as a "
               "blemish; push it too high and genuine faint marks fall under the floor and are "
               "never removed.",
               "Bắt được cả vết cực nhạt; nhưng trên ảnh đã khử nhiễu mạnh thì ngưỡng thích nghi "
               "tụt về gần 0 và TỪNG LỖ CHÂN LÔNG bị tính là khuyết điểm.",
               "Even the faintest marks are caught; but on a heavily denoised frame the adaptive "
               "threshold collapses toward 0 and EVERY PORE counts as a blemish."),
            _D("blob_contrast_ref",
               "CHIỀU NGƯỢC VỚI TRỰC GIÁC: nâng mốc này làm bộ dò NHẠY HƠN (bắt nhiều hơn), vì "
               "nó là MẪU SỐ của độ nhạy tương đối. Nâng cao là quay về đúng bệnh của một ngưỡng "
               "tuyệt đối: bắt nhầm trên da sẫm màu và trên ảnh ISO cao.",
               "COUNTER-INTUITIVE: raising this makes detection MORE sensitive (more spots), "
               "because it is the DENOMINATOR of relative sensitivity. Raise it far and you are "
               "back to the disease of an absolute threshold: false positives on dark skin and "
               "high-ISO frames.",
               "Hạ mốc là bộ dò dè dặt hơn ở cùng một vị trí thanh Contrast. Hạ quá thì thanh "
               "Contrast của người dùng gần như không còn tác dụng nới lỏng.",
               "Lowering it makes the detector more conservative at the same Contrast slider "
               "position. Too low and the user's Contrast slider all but loses its ability to "
               "loosen anything."),
            _D("pustule_lift",
               "Chỉ đầu mụn mủ trắng rõ mới được nhận; đầu trắng nhạt bị bỏ sót và ở lại nguyên "
               "trên ảnh.",
               "Only clearly white pustule heads are recognised; pale whiteheads are missed and "
               "stay on the photo.",
               "Nhận cả đầu mụn nhạt; nhưng hạ sâu thì bóng dầu và vệt bắt sáng trên mũi cũng bị "
               "gọi là mụn, và bộ vá sẽ dập tắt chính những chỗ bắt sáng làm nên khối khuôn mặt.",
               "Pale heads are recognised too; but push it low and oil sheen or a highlight on "
               "the nose gets called acne, and the patcher kills the very highlights that give "
               "the face its form."),
            _D("haem_ratio",
               "Ranh giới dịch về phía 'nâu': mụn viêm sẫm màu bị xếp thành tàn nhang, nên nó "
               "nghe theo thanh Freckle chứ không theo thanh Acne — người dùng kéo Acne mà mụn "
               "không đi.",
               "The boundary shifts toward 'brown': dark inflamed acne is filed as a freckle, so "
               "it obeys the Freckle slider instead of Acne — the user drags Acne and the pimple "
               "stays.",
               "Ranh giới dịch về phía 'đỏ': NỐT RUỒI NÂU bị kéo sang phía mụn và bị xoá theo "
               "thanh Acne. Nốt ruồi là đặc điểm nhận diện của một người — xoá nhầm là quyết "
               "định thay họ.",
               "The boundary shifts toward 'red': BROWN MOLES are pulled onto the acne side and "
               "erased by the Acne slider. A mole is part of how a person is recognised — "
               "removing it by accident decides for them.",
               _W("lt", "danger",
                  "Dưới 0.9: chạm vào dải melanin đo được (0.82–0.92) — nốt ruồi nâu bắt đầu bị "
                  "xếp thành mụn viêm và bị xoá.",
                  "Below 0.9 you reach into the measured melanin band (0.82–0.92) — brown moles "
                  "start being filed as inflamed acne and erased.", 0.9)),
            _D("blob_prominence",
               "Đòi hỏi đốm phải trũng sâu hơn hẳn vành da quanh nó: bóng cánh mũi, nhân trung "
               "và mí mắt chắc chắn không bị nhận nhầm — đổi lại đốm mờ thật cũng bị loại theo, "
               "vì hai phân bố đo được chờm nhau đúng ở dải 0..+3.",
               "Demands the spot dip well below its surrounding ring: nostril-wing shadow, "
               "philtrum and eyelid are certainly not mistaken for spots — at the cost of losing "
               "genuinely faint spots too, because the two measured distributions overlap "
               "precisely in the 0..+3 band.",
               "Nhận cả đốm rất mờ; dưới 0 là bỏ hẳn phép kiểm 'phải tối hơn ở mọi hướng', và "
               "bóng đổ thoải một chiều (cạnh mũi, mép mí) bắt đầu bị vá như thể là mụn.",
               "Even very faint spots are accepted; below 0 the 'darker in every direction' test "
               "is abandoned altogether, and one-sided shading (nose side, lid crease) starts "
               "getting patched as if it were acne.",
               _W("lt", "warn",
                  "Dưới 0: bỏ phép kiểm 'lõi phải tối hơn vành ở MỌI hướng' — bóng đổ một chiều "
                  "bắt đầu lọt vào tập đốm.",
                  "Below 0 the 'core must be darker than the ring in EVERY direction' test is "
                  "dropped — one-sided shading starts entering the spot set.", 0)),

            # ── Kết cấu bề mặt (Matte / Satin / Dewy) ────────────────────────────────
            _D("surf_field_smooth",
               "Trường sửa mượt hơn nên bốn nút bề mặt chỉ động vào mảng lớn, lỗ chân lông sống "
               "nguyên; nới quá thì hiệu ứng loang ra khỏi đúng chỗ đáng xử lý.",
               "A smoother correction field keeps the four surface presets working on broad "
               "areas only, leaving pores intact; too wide and the effect bleeds beyond where it "
               "belongs.",
               "Bám sát hơn; nhưng về 0 thì phép trừ mang cả tần số cao và nó BÀO MẤT LỖ CHÂN "
               "LÔNG ngay tại chỗ vừa xử lý — đúng lỗi mà cả bước này dựng lên để tránh.",
               "Tighter tracking; but at 0 the subtraction carries high frequencies and SCRAPES "
               "THE PORES off right where it just worked — exactly the fault this step exists to "
               "avoid.",
               _W("le", "danger",
                  "Ở 0 không còn làm mượt: phép trừ ăn thẳng vào lỗ chân lông.",
                  "At 0 there is no smoothing left: the subtraction cuts straight into the "
                  "pores.", 0)),
            _D("surf_broad_radius",
               "Coi đốm bắt sáng là thứ TOÈ RỘNG. Vượt quá cỡ một mảng trên mặt thì 'lobe rộng' "
               "thoái hoá thành độ sáng chung của cả khuôn mặt, và bốn nút bề mặt biến thành một "
               "thanh phơi sáng trá hình.",
               "Treats highlights as BROAD and spread. Past the size of one facet of the face, "
               "the 'broad lobe' degenerates into overall face brightness and the four surface "
               "presets become a disguised exposure slider.",
               "Coi đốm bắt sáng là thứ GỌN. Hạ về 0.10 thì lõi hẹp chỉ còn 0.8–2.3/255 biên độ "
               "— Satin và Dewy chỉ lệch nhau 2/255, tức bốn nút bề mặt gần như thành một nút.",
               "Treats highlights as TIGHT. Down at 0.10 the tight core is only 0.8–2.3/255 — "
               "Satin and Dewy end up 2/255 apart, i.e. the four surface presets collapse into "
               "roughly one.",
               _W("le", "warn",
                  "Ở 0.10 trở xuống: Satin và Dewy chỉ lệch nhau 2/255 — dưới ngưỡng mắt thấy, "
                  "bốn nút bề mặt gần như hoá một.",
                  "At 0.10 or below Satin and Dewy differ by 2/255 — below what the eye "
                  "resolves; the four surface presets become nearly one.", 0.10)),
            _D("surf_base_pct",
               "Coi ít da là 'đang bóng' hơn: bốn nút bề mặt chỉ động vào đúng đỉnh sáng. Đẩy "
               "cao quá thì gần như không còn gì để tạo hình và các nút bề mặt hiền đi hẳn.",
               "Less skin counts as 'shiny': the four presets touch only the very peaks. Push it "
               "too high and there is almost nothing left to shape, so the presets go limp.",
               "Coi nhiều da là 'đang bóng' hơn nên hiệu ứng mạnh và trải rộng; hạ sâu thì cả da "
               "khuếch tán bình thường cũng bị tính là phản xạ gương và Matte làm bẹt cả khuôn "
               "mặt.",
               "More skin counts as 'shiny', so the effect is strong and broad; drop it low and "
               "ordinary diffuse skin is counted as specular, and Matte flattens the whole face."),
            _D("surf_top_pct",
               "Đỉnh bóng lấy sát mức sáng nhất nên biên độ đo được lớn và bốn nút bề mặt ăn "
               "đúng tay; ở 100 thì một pixel cháy sáng đơn lẻ có thể định nghĩa cả biên độ.",
               "The specular peak is read near the very brightest value, so the measured "
               "amplitude is large and the presets land right; at 100 a single blown pixel can "
               "define the whole amplitude.",
               "Đỉnh lấy thấp xuống nên biên độ đo được nhỏ lại và cả bốn nút bề mặt nhẹ tay "
               "hẳn — Dewy kéo hết cỡ cũng chỉ còn hơi ẩm.",
               "The peak is read lower, so the measured amplitude shrinks and all four presets "
               "go gentle — a full-throw Dewy barely dampens the skin."),
            _D("surf_gloss_span",
               "Thanh Glossiness kéo được xa hơn quanh nút bề mặt đang chọn — chỉnh thô hơn, dễ "
               "vượt quá chất da mà nút bề mặt định ra.",
               "The Glossiness slider reaches further either side of the chosen preset — coarser "
               "control, easier to overshoot the surface character the preset defines.",
               "Thanh Glossiness hiền hơn, bám sát chất da của nút bề mặt. Ở 0 thì thanh CÂM "
               "HẲN: kéo từ đầu này sang đầu kia không đổi một pixel nào.",
               "The Glossiness slider gets gentle and stays close to the preset's character. At "
               "0 it goes COMPLETELY DEAD: dragging end to end changes not one pixel.",
               _W("le", "danger",
                  "Ở 0 thanh Glossiness thành thanh câm — nút bề mặt vẫn chạy nhưng thanh không "
                  "còn tác dụng.",
                  "At 0 the Glossiness slider is dead — the preset still applies but the slider "
                  "does nothing.", 0)),
            _D("surf_base_radius",
               "Mức 'da bình thường ở chỗ này' lấy trên vùng rộng hơn. Vượt quá bề ngang khuôn "
               "mặt (≈2.5) là nó thoái hoá thành nền TOÀN CỤC và quay lại đúng lỗi cũ: đèn chia "
               "đôi mặt thì nửa sáng bị xử mạnh gấp đôi nửa tối (tỉ số đo được 4.00 → 3.12).",
               "The 'normal skin here' level is read over a wider area. Past face width (≈2.5) "
               "it degenerates into a GLOBAL baseline and the old fault returns: with split "
               "lighting the bright half gets treated twice as hard as the dark half (measured "
               "ratio 4.00 → 3.12).",
               "Bám sát ánh sáng cục bộ hơn; nhưng xuống dưới ~1.0 thì chính đốm bắt sáng kéo "
               "nền lên theo và bước này TỰ TRIỆT TIÊU — nút bề mặt vẫn bấm được mà hiệu quả "
               "teo lại.",
               "Tracks local light more closely; but below ~1.0 the highlight itself lifts the "
               "baseline and the step CANCELS ITSELF OUT — the preset still clicks but its "
               "effect shrivels.",
               _W("ge", "warn",
                  "Từ 2.4 trở lên: nền thoái hoá về toàn cục, đèn chia đôi mặt cho tỉ số lệch "
                  "2.02 (mốc tốt là ≤1.36).",
                  "At 2.4 and above the baseline degenerates toward global; split lighting gives "
                  "a 2.02 imbalance ratio (the good mark is ≤1.36).", 2.4)),
            _D("surf_head_pct",
               "Chừa ít khoảng trống dưới trắng hơn nên Dewy ăn mạnh hơn; ở 100 thì hết dự "
               "phòng và Dewy bắt đầu ĐỐT CHÁY vùng sáng — đúng bệnh của bản cũ.",
               "Less headroom below white, so Dewy bites harder; at 100 there is no headroom "
               "left and Dewy starts BLOWING OUT the highlights — the old build's disease.",
               "Chừa nhiều khoảng trống nên chắc chắn không cháy sáng, đổi lại Dewy nhẹ tay hẳn: "
               "đo được p99.5 chỉ đổi thêm 0,13 điểm % vùng chạm trần so với p98, tức phần lớn "
               "biên độ bị cắt để mua một thứ không ai nhìn thấy.",
               "Plenty of headroom so clipping is impossible, but Dewy goes noticeably gentle: "
               "measured, p99.5 changes clipped-pixel share by only 0.13 pp against p98 — most "
               "of the amplitude is spent buying something nobody sees."),
            _D("surf_field_ipd",
               "Lưới tính mịn hơn nên trường sửa chi tiết hơn; đổi lại một nhân lọc 0.30 IPD ở "
               "ảnh 45 MP phình tới hàng nghìn pixel và mỗi lượt xuất file phải trả thêm.",
               "A finer working grid gives a more detailed correction field; in exchange a 0.30 "
               "IPD kernel on a 45 MP frame swells to thousands of pixels and every export pays "
               "for it.",
               "Nhanh hơn — nhưng ĐÂY KHÔNG PHẢI NÚM HIỆU NĂNG THUẦN: hạ về 40 làm đổi tới "
               "27.291 px với max|Δ| 18.5/255, tức trường sửa thô hẳn và chi tiết bị mất thấy rõ.",
               "Faster — but THIS IS NOT A PURE SPEED KNOB: dropping to 40 changes up to 27,291 "
               "px with max|Δ| 18.5/255, i.e. a visibly coarser field and visibly lost detail.",
               _W("lt", "danger",
                  "Dưới 160: trường sửa thô hẳn — đo được 27.291 px đổi, max|Δ| 18.5/255 ở mức "
                  "40. Đây là mất chất lượng, không phải lãi tốc độ.",
                  "Below 160 the correction field goes coarse — measured 27,291 px changed, "
                  "max|Δ| 18.5/255 at 40. That is lost quality, not gained speed.", 160)),
            _D("surf_smooth_radius",
               "Coi mảng loang cỡ lớn hơn là thứ cần làm đều: da đọc ra sạch hơn, nhưng nới quá "
               "là bắt đầu ăn vào KHỐI sáng-tối thật của khuôn mặt và mặt bẹt đi.",
               "Larger blotches count as things to even out: skin reads cleaner, but too wide "
               "and it starts eating the face's real light-and-shade FORM, flattening it.",
               "Chỉ làm đều những gợn rất nhỏ — an toàn cho khối khuôn mặt, nhưng mảng loang "
               "trên má và trán vẫn còn nguyên.",
               "Only the finest ripples are evened — safe for the face's form, but the blotches "
               "on cheeks and forehead stay put."),
            _D("surf_smooth_eps",
               "Làm đều tay hơn trên cả vùng, nhưng bắt đầu để lại QUẦNG dọc chân tóc và cạnh "
               "hàm — chính lý do bước này dùng bộ lọc bám cạnh chứ không dùng làm mờ thường.",
               "Evens more uniformly across the area, but starts leaving a HALO down the "
               "hairline and jaw — the very reason this step uses an edge-aware filter rather "
               "than a plain blur.",
               "Bám cạnh rất chặt nên tuyệt đối không sinh quầng ở chân tóc và cạnh hàm; đổi lại "
               "phép làm đều dè dặt và mảng loang chỉ nhạt đi một phần.",
               "Hugs edges tightly so no halo can form at the hairline or jaw; in exchange the "
               "evening is timid and blotches only partly fade."),

            # ── Tông da thân + bóng dưới cằm ─────────────────────────────────────────
            _D("unify_body_strength",
               "Cổ và vai khớp màu mặt sát hơn; ở 1.0 là khớp tuyệt đối, tức DÁN MÀU MẶT LÊN CỔ "
               "— mà cổ vốn luôn hơi khác vì nằm trong bóng cằm, nên hai vùng bằng nhau từng số "
               "là thứ người xem đọc ra ngay.",
               "Neck and shoulders match the face colour more closely; at 1.0 the match is "
               "perfect, i.e. THE FACE COLOUR IS PASTED ONTO THE NECK — and the neck is always "
               "slightly different because it sits in the chin's shadow, so a digit-for-digit "
               "match is something viewers spot at once.",
               "Chỉ kéo lại một phần chênh lệch, giữ nét tự nhiên của cổ; về 0 là thanh Đều tông "
               "da thân không còn tác dụng dù kéo hết cỡ.",
               "Only part of the gap is closed, keeping the neck natural; at 0 the Body Tone "
               "slider does nothing even at full throw.",
               _W("ge", "danger",
                  "Ở 1.0: cổ khớp mặt tuyệt đối — đọc ra là hai mảng dán vào nhau, không phải "
                  "một người.",
                  "At 1.0 the neck matches the face exactly — it reads as two patches stuck "
                  "together, not one person.", 1.0),
               _W("le", "warn",
                  "Ở 0 thanh Đều tông da thân thành thanh câm.",
                  "At 0 the Body Tone slider is dead.", 0.0)),
            _D("unify_body_cap",
               "Cho phép dịch màu mạnh hơn ở mỗi pixel: cổ lệch nhiều vẫn kéo về được; đổi lại "
               "chỗ mask liếm nhầm sang mép áo hay lọn tóc sẽ bị NHUỘM THÀNH MÀU DA.",
               "Allows a bigger per-pixel colour shift: even a badly mismatched neck can be "
               "pulled back; in exchange wherever the mask licks onto a collar or a lock of hair "
               "gets REPAINTED AS SKIN.",
               "Trần chặt nên chỗ mask nhầm chỉ nhích nhẹ, an toàn tuyệt đối cho áo và tóc; đổi "
               "lại cổ lệch nặng sẽ không kéo về hết.",
               "A tight ceiling means mask errors only nudge, which is completely safe for "
               "clothing and hair; in exchange a badly mismatched neck cannot be fully corrected."),
            _D("unify_body_feather",
               "Ranh giới cổ/cằm tan mềm hơn, không còn đường ngang; nới quá thì vùng sửa loang "
               "lên tận đường hàm và chồng lấn phần việc của các thanh trên mặt.",
               "The neck/chin border fades more softly, with no horizontal line; too wide and "
               "the correction bleeds up to the jawline and overlaps what the face sliders do.",
               "Biên gọn, sửa đúng vùng thân; nhưng biên quá cứng ở chỗ hai mặt nạ gặp nhau sẽ "
               "vẽ ra MỘT ĐƯỜNG NGANG CỔ — thứ nhìn ra ngay trên ảnh chân dung.",
               "A tight edge that corrects exactly the body area; but too hard an edge where the "
               "two masks meet draws A HORIZONTAL LINE ACROSS THE NECK — immediately visible in "
               "a portrait."),
            _D("submental_max",
               "Vệt tối dưới cằm được xoá mạnh hơn nên cằm đôi biến mất rõ; ở 1.0 là bù kín "
               "tuyệt đối — cổ phẳng lì không còn bóng, tức ĐẦU BỊ DÁN LÊN THÂN.",
               "The under-chin shadow is erased harder so the double chin clearly goes; at 1.0 "
               "it is filled completely — a shadowless flat neck, i.e. A HEAD PASTED ONTO A BODY.",
               "Giữ lại nhiều bóng thật dưới cằm, cổ còn khối; đổi lại thanh Cằm đôi chỉ còn "
               "phần kéo hình, và vệt tối — thứ người xem thật sự đọc ra là 'cằm đôi' — vẫn còn.",
               "More real under-chin shadow is kept and the neck keeps its form; in exchange the "
               "Double Chin slider is reduced to its warp half, and the dark band — what viewers "
               "actually read as 'double chin' — remains.",
               _W("ge", "danger",
                  "Ở 1.0: bóng dưới cằm bị xoá sạch, cổ phẳng lì — đầu đọc ra như dán lên thân.",
                  "At 1.0 the under-chin shadow is wiped out and the neck goes flat — the head "
                  "reads as pasted onto the body.", 1.0)),
            _D("submental_cap",
               "Cho phép nâng sáng mạnh hơn mỗi pixel nên bóng cằm đôi nặng cũng gỡ được; đổi "
               "lại cổ áo, khuyên tai và tóc rủ xuống cổ — vốn tối hơn tham chiếu 20–40 bậc — bị "
               "VẼ ĐÈ MỘT MẢNG SÁNG lên.",
               "Allows a bigger per-pixel lift so even a heavy double-chin shadow can be cleared; "
               "in exchange collars, earrings and hair on the neck — 20–40 steps darker than the "
               "reference — get A BRIGHT PATCH PAINTED OVER THEM.",
               "Trần chặt nên áo và tóc tuyệt đối an toàn; đổi lại bóng cằm đôi nặng chỉ nhạt đi "
               "một phần.",
               "A tight ceiling keeps clothing and hair completely safe; in exchange a heavy "
               "double-chin shadow only partly fades."),
            _D("submental_top",
               "Vùng làm sáng bắt đầu thấp hơn, xa mép cằm hơn — mép cằm để yên cho các thanh "
               "trên mặt lo; nhưng hạ quá thì đúng chỗ tối nhất (ngay sát dưới cằm) lại nằm "
               "ngoài vùng xử lý.",
               "The lift zone starts lower, further from the chin edge — leaving the chin edge "
               "to the face sliders; but too low and the darkest part (right under the chin) "
               "falls outside the treated zone.",
               "Vùng làm sáng bắt đầu ngay tại mép cằm: bắt trọn vệt tối, nhưng chồng lên phần "
               "việc của các thanh bóp mặt và hai bước sẽ đánh nhau ở đúng đường viền cằm.",
               "The lift zone starts right at the chin edge: it catches the whole shadow, but "
               "overlaps the reshape sliders' territory and the two steps fight over the chin "
               "contour itself."),
            _D("submental_reach",
               "Vùng làm sáng với xuống sâu hơn nên bóng cằm đôi dài cũng gỡ hết; nới quá là làm "
               "sáng CẢ CÁI CỔ, và cổ sáng bằng mặt lại đúng là 'dán đầu lên thân'.",
               "The lift zone reaches further down so even a long double-chin shadow clears; too "
               "far and you brighten THE WHOLE NECK, and a neck as bright as the face is again "
               "'a head pasted on a body'.",
               "Chỉ với tới ngay dưới cằm nên cổ giữ nguyên bóng tự nhiên; đổi lại phần đuôi của "
               "vệt tối nằm ngoài vùng và bị bỏ lại.",
               "Reaches only just below the chin so the neck keeps its natural shadow; in "
               "exchange the tail of the dark band lies outside the zone and is left behind."),
            _D("submental_ref_pct",
               "Lấy mức sáng đích cao hơn nên vùng dưới cằm được kéo lên gần với phần sáng nhất "
               "của chính nó — mạnh tay; quá cao là lấy một vài pixel bắt sáng làm đích cho cả "
               "vùng và mảng bù trở nên gắt.",
               "Takes a higher target brightness, pulling the under-chin area up toward its own "
               "brightest part — a strong correction; too high and a handful of highlight pixels "
               "become the target for the whole zone, making the fill harsh.",
               "Đích thấp lại gần trung vị. Vì QUÁ NỬA vùng đó ĐANG nằm trong bóng, lấy trung vị "
               "là lấy chính cái bóng làm đích — và thanh Cằm đôi gần như không làm gì nữa.",
               "The target drops toward the median. Since MORE THAN HALF that zone IS the "
               "shadow, taking the median makes the shadow its own target — and the Double Chin "
               "slider all but stops working.",
               _W("le", "warn",
                  "Từ 55 trở xuống: đích rơi vào chính vùng bóng, phần làm sáng của thanh Cằm "
                  "đôi yếu hẳn.",
                  "At 55 or below the target falls inside the shadow itself and the lift half of "
                  "the Double Chin slider goes weak.", 55.0)),
        ),
        subgroups=("Tách tần số", "Khuyết điểm", "Nếp nhăn", "Dodge & Burn", "Tông da",
                   "Vùng dưới mắt", "Chống lộ", "Local contrast"),
    ),

    # ─── 08/23 · face_reshape · Bóp mặt · 2 engine · 2 núm ─────────────────────────────────────
    EngineGroup(
        id="face_reshape",
        title_vi="Bóp mặt", title_en="Face Reshape",
        desc_vi="Kéo hình khuôn mặt: dáng mặt, mắt, mũi, miệng. Biến dạng chạy trên một lưới "
                "mềm, và vùng ngoài mặt được che chắn để tóc, tai, phông, vật cầm không bị kéo "
                "theo. Có TRẦN biên độ — kéo hết cỡ vẫn phải ra người thật.",
        desc_en="Warps facial shape: face, eyes, nose, mouth. The deformation runs on a soft "
                "grid, and everything outside the face is shielded so hair, ears, backdrop and "
                "held objects stay put. Amplitude is CAPPED — full throw must still look human.",
        status=ACTIVE,
        engines=(EngineRef(name="Bóp mặt (MLS)", module="retouch/reshape.py", status=ACTIVE,
                           license="thuật toán thuần",
                           note_vi="Trần biên độ + lùi mềm 3 tầng khi chạm giới hạn hình học.",
                           note_en="Amplitude ceiling plus a 3-stage soft retreat when the "
                                   "geometry runs out of room."),
                 EngineRef(name="Giải phẫu khuôn mặt", module="retouch/anatomy.py", status=ACTIVE,
                           license="thuật toán thuần")),
        params=(
            _D("mls_alpha",
               "Biến dạng bám sát điểm điều khiển hơn — kéo đâu ăn đó, nhưng vùng quanh điểm dễ "
               "bị nhíu lại.",
               "The warp follows the control points more tightly — what you pull is what moves, "
               "but the area around each point can pinch.",
               "Biến dạng lan mềm ra xung quanh — mượt hơn, nhưng kéo một chỗ thì cả vùng lân "
               "cận cùng dịch theo.",
               "The warp spreads more softly — smoother, but pulling one spot drags its "
               "neighbourhood along."),
            _D("mls_grid",
               "Lưới tính mịn hơn. KHÔNG đẹp hơn — 192 đã đủ mịn cho mắt; cao hơn chỉ tốn thời "
               "gian, và tốn rất nhanh.",
               "A finer computation grid. NOT better looking — 192 is already past what the eye "
               "resolves; higher only costs time, and it costs fast.",
               "Lưới thô hơn, nhanh hơn — nhưng dưới 128 thì biến dạng bắt đầu thấy gãy khúc ở "
               "vùng cong như má và cằm.",
               "A coarser grid, faster — but below 128 the warp starts to look faceted on curved "
               "areas like cheeks and chin.",
               _W("gt", "warn",
                  "Trên 256: án lệ đã trả giá — đặt 512 làm engine chậm 7 LẦN trong im lặng, mà "
                  "kết quả không đẹp hơn một chút nào.",
                  "Above 256: a lesson already paid for — setting 512 made the engine 7× SLOWER "
                  "in silence, with no visible gain at all.",
                  256)),
        ),
    ),

    # ─── 09/23 · color_engine · Màu · 3 engine · 23 núm ────────────────────────────────────────
    EngineGroup(
        id="color_engine",
        title_vi="Màu", title_en="Colour Engine",
        desc_vi="Bước chạy ĐẦU TIÊN, trước mọi chỉnh sửa chân dung: các thanh kiểu Camera Raw "
                "(sáng tối, tương phản, trong trẻo, khử mờ, rực rỡ) chạy trong không gian "
                "tuyến tính. Đường cong, phối màu và LUT là tham số của TỪNG ẢNH, không phải "
                "cấu hình engine — nên chúng không có núm ở đây, đúng thiết kế.",
        desc_en="The FIRST step, before any portrait edit: Camera Raw-style sliders "
                "(highlights, shadows, contrast, clarity, dehaze, vibrance) in linear space. "
                "Curves, colour grading and LUTs are PER-PHOTO parameters, not engine config — "
                "by design they have no knobs here.",
        status=ACTIVE,
        engines=(EngineRef(name="Màu tuyến tính", module="retouch/color.py", status=ACTIVE,
                           license="thuật toán thuần"),
                 EngineRef(name="Đường cong", module="retouch/tonecurve.py", status=ACTIVE,
                           license="thuật toán thuần"),
                 EngineRef(name="Phối màu & LUT", module="retouch/grading.py", status=ACTIVE,
                           license="thuật toán thuần",
                           note_vi="Đọc file .cube; kho LUT nằm ở vendor/luts.",
                           note_en="Reads .cube files; the LUT library lives in vendor/luts.")),
        params=(
            _D("color_hi_from",
               "Mặt nạ chỉ mở ra ở phần sát cháy, nên thanh Highlights cứu được mảng trắng trên "
               "trán và vai áo mà tông da và nền vẫn đứng yên; đổi lại một gò má hơi quá sáng — "
               "chỉ hơn xám trung tính một hai khẩu — thì nằm ngoài mặt nạ và kéo hết cỡ cũng "
               "không chạm tới.",
               "The mask only opens near clipping, so the Highlights slider rescues the white "
               "patch on a forehead or a shirt shoulder while skin tone and background stay put; "
               "in exchange a slightly hot cheekbone — one or two stops above neutral gray — "
               "falls outside the mask and a full throw never reaches it.",
               "Mặt nạ với xuống cả vùng trung gian, nên kéo Highlights là cả khuôn mặt tối "
               "xuống theo — cách nhanh nhất để cứu một ảnh dư sáng đều; nhưng cũng chính là "
               "cách nhanh nhất làm mặt bẹt và xám, vì phần mang khối của khuôn mặt bị kéo cùng "
               "một lượng với phần cháy.",
               "The mask reaches down into the midtones, so pulling Highlights takes the whole "
               "face down with it — the fastest way to rescue a uniformly overexposed frame; and "
               "also the fastest way to make the face flat and gray, because the part carrying "
               "its form is pulled by the same amount as the blown part.",
               _W("ge", "warn",
                  "Chạm mép trên của mặt nạ (`color_hi_to` mặc định 4.0 khẩu): dải chuyển tiếp "
                  "co về gần 0 và thanh Highlights thành một cạnh cắt trên đường tông.",
                  "Reaches the mask's upper edge (`color_hi_to`, default 4.0 stops): the "
                  "transition collapses toward zero and the Highlights slider becomes a cut edge "
                  "in the tone curve.", 3),
               ),
            _D("color_hi_to",
               "Dải chuyển tiếp dài ra, mặt nạ mượt và không để lại viền; nhưng mặt nạ không "
               "kịp đóng kín trong dải sáng của ảnh nên thanh Highlight yếu hẳn, kéo hết cỡ vẫn "
               "không dập nổi mảng cháy.",
               "The transition band gets longer, so the mask is smooth and leaves no edge; but "
               "it never closes within the image's brightness range, so the Highlight slider "
               "goes weak and cannot tame a blown patch even at full throw.",
               "Mặt nạ đóng kín sớm nên Highlight dập vùng sáng dứt khoát, cứu được mảng cháy "
               "chỉ với nửa thanh; nhưng dải chuyển tiếp ngắn lại và ranh giới mặt nạ dễ lộ "
               "thành vệt trên da.",
               "The mask closes early, so Highlight tames bright areas decisively and rescues a "
               "blown patch with half the slider; but the transition band shortens and the mask "
               "boundary tends to show as a streak on skin.",
               _W("ge", "warn",
                  "Trắng tinh chỉ nằm khoảng 2,4 khẩu trên xám trung tính, nên mặt nạ mới đạt "
                  "chừng một phần ba — kéo hết thanh Highlight vẫn gần như không cứu được vùng "
                  "cháy.",
                  "Pure white sits only about 2.4 stops above neutral gray, so the mask reaches "
                  "barely a third — the Highlight slider at full throw still recovers almost "
                  "nothing.", 6),
               _W("le", "warn",
                  "Dải chuyển tiếp chỉ còn 1,5 khẩu tính từ mốc bắt đầu (mặc định 0) — chỗ mặt "
                  "nạ đổi hiện thành vệt loang trên da.",
                  "Only 1.5 stops of transition left from the mask start (default 0) — the "
                  "point where the mask changes shows as a blotchy edge on skin.", 1.5),
               ),
            _D("color_hi_strength",
               "Thanh Highlights ở -100 kéo được sâu hơn, nên một hậu cảnh cháy hoặc mảng dầu "
               "trên trán vẫn còn đường cứu; đổi lại ở 1.0 nó kéo vùng sáng xuống gần như đen, "
               "và chỉ cần lỡ tay là mảng sáng thành mảng chì xám, mất sạch chi tiết đáng lẽ vừa "
               "cứu được.",
               "At -100 the Highlights slider pulls deeper, so a blown background or an oily "
               "patch on the forehead still has a way back; in exchange at 1.0 it drags "
               "highlights down to nearly black, and one heavy hand turns a bright area into "
               "flat gray, losing the very detail it was meant to recover.",
               "Mỗi nấc kéo nhẹ đi nên thanh trượt dễ điều khiển, khó chỉnh quá tay và giữ được "
               "vẻ tự nhiên của vùng sáng; nhưng ở mép dưới thang thì -100 cũng không kéo nổi "
               "một hậu cảnh cháy thật về lại, và người dùng sẽ tưởng chức năng hỏng.",
               "Each notch pulls less, so the slider is easy to steer, hard to overdo and keeps "
               "highlights looking natural; but at the bottom of the scale even -100 cannot "
               "bring a genuinely blown background back, and the user will read that as a broken "
               "feature.",
               ),
            _D("color_lo_from",
               "Cả vùng tối được nâng đều tay hơn, kể cả bóng nhẹ ở nếp áo; đổi lại ranh giới "
               "với trung gian gấp khúc và engine tự kẹp lượng nâng để tông không bị đảo, nên "
               "thanh Shadow yếu đi so với biên độ đã đặt.",
               "The whole dark range lifts more evenly, shallow shadows in fabric folds "
               "included; in exchange the boundary with the midtones turns abrupt and the "
               "engine clamps the lift to keep tones from inverting, so Shadow delivers less "
               "than the strength setting promises.",
               "Chỉ chỗ gần như đen tuyệt đối mới được nâng hết mức, chuyển tiếp dài và mượt "
               "nên không thấy ranh giới; nhưng bóng vừa phải ở tóc và nếp áo gần như đứng yên, "
               "thanh Shadow trông như không ăn.",
               "Only near-absolute black gets the full lift and the long transition leaves no "
               "visible boundary; but moderate shadows in hair and fabric folds barely move, "
               "making the Shadow slider look broken.",
               _W("ge", "warn",
                  "Cách mốc hết che (mặc định 0) chưa tới 2 khẩu — engine buộc phải kẹp lượng "
                  "nâng, nên kéo hết thanh Shadow vẫn nâng ít hơn cài đặt và ranh giới mặt nạ "
                  "lộ trên vùng tối.",
                  "Less than 2 stops from the mask-end point (default 0) — the engine has to "
                  "clamp the lift, so full Shadow throw raises less than configured and the "
                  "mask boundary shows in the dark areas.", -2),
               _W("le", "warn",
                  "Chỉ chỗ gần như đen tuyệt đối mới được nâng: bóng ở tóc và nếp áo gần như "
                  "không đổi dù kéo hết thanh Shadow.",
                  "Only near-absolute black gets lifted: shadows in hair and fabric folds stay "
                  "put even at full Shadow throw.", -6),
               ),
            _D("color_lo_to",
               "Lượng nâng lan lên trung gian nên mở sáng cả khuôn mặt chỉ bằng một thanh; "
               "nhưng tông da bạc màu, ảnh mất chiều sâu và thanh Shadow bắt đầu giẫm chân "
               "Exposure.",
               "The lift spreads up into the midtones, opening up the whole face with a single "
               "slider; but skin tones go milky, the photo loses depth, and Shadow starts "
               "stepping on Exposure's toes.",
               "Lượng nâng bị giữ đúng trong vùng tối nên trung gian và tông da sạch, không "
               "bạc; nhưng dải chuyển tiếp hẹp lại và bóng vừa phải khó nâng, phải kéo thanh "
               "Shadow xa hơn.",
               "The lift stays confined to the shadows, so midtones and skin stay clean and "
               "unmilked; but the transition band narrows and moderate shadows resist lifting, "
               "forcing the Shadow slider further.",
               _W("ge", "warn",
                  "Thanh Shadow nâng luôn cả tông da trung gian: ảnh bạc màu, mất chiều sâu, và "
                  "Shadow với Exposure làm cùng một việc.",
                  "The Shadow slider now lifts midtone skin as well: the photo turns milky, "
                  "loses depth, and Shadow ends up doing Exposure's job.", 1),
               _W("le", "warn",
                  "Cách mốc che hoàn toàn (mặc định −4) chưa tới 2 khẩu — engine kẹp lượng "
                  "nâng, thanh Shadow yếu hẳn và ranh giới mặt nạ dễ lộ.",
                  "Less than 2 stops from the full-mask point (default −4) — the engine clamps "
                  "the lift, so Shadow goes noticeably weak and the mask boundary tends to "
                  "show.", -2),
               ),
            _D("color_lo_strength",
               "Thanh Shadows ở +100 nâng cao hơn, nên chi tiết trong tóc đen và trong nếp vải "
               "tối lộ ra; đổi lại vùng tối bợt như phủ sương, mất chiều sâu, và hạt nhiễu vốn "
               "nằm im trong bóng tối bị kéo lên theo — thấy rõ nhất ở phông sau gáy.",
               "At +100 the Shadows slider lifts higher, so detail inside dark hair and in the "
               "folds of dark fabric comes out; in exchange the shadows go milky and lose their "
               "depth, and the grain that was sitting quietly in the dark is lifted with them — "
               "most visible on the backdrop behind the head.",
               "Vùng tối giữ được độ sâu và sạch hạt, ảnh trông chắc; nhưng ở mép dưới thang thì "
               "+100 cũng không mở nổi một hậu cảnh tối thật, và người dùng sẽ kéo sang Exposure "
               "— thứ nâng cả ảnh chứ không chỉ nâng bóng.",
               "The shadows keep their depth and stay clean, so the frame reads solid; but at "
               "the bottom of the scale even +100 cannot open a genuinely dark background, and "
               "the user reaches for Exposure instead — which lifts the whole frame, not just "
               "the shadows.",
               ),
            _D("color_brilliance_radius",
               "Vùng 'xung quanh' rộng ra, nên Brilliance đọc cả mảng phông chứ không đọc từng "
               "mảng nhỏ — hiệu ứng êm, không thấy chỗ nào chuyển; đổi lại một khuôn mặt sáng "
               "nằm giữa phông sáng bị coi chung là một mảng và bị kéo xuống cùng mức với phông, "
               "tức mất đúng cái tách người khỏi nền.",
               "The 'surround' grows, so Brilliance reads whole backdrop areas rather than small "
               "patches — the effect is smooth with no visible transitions; in exchange a bright "
               "face sitting on a bright backdrop is treated as one area and pulled down with the "
               "backdrop, losing exactly what separated the subject from the background.",
               "Vùng thu nhỏ lại, nên Brilliance tách được mặt khỏi phông và giữ khối tốt hơn; "
               "nhưng dưới khoảng 3% cạnh dài nó bắt đầu đọc vân da và nếp vải, và thanh này "
               "thoái hoá thành một bản Clarity thứ hai — hai thanh làm cùng một việc.",
               "The surround shrinks, so Brilliance separates face from backdrop and holds form "
               "better; but below about 3% of the long edge it starts reading skin texture and "
               "fabric folds, and the slider degenerates into a second Clarity — two sliders "
               "doing one job.",
               _W("lt", "warn",
                  "Dưới 0.03: đo trên iPhone cho R² đỉnh ở 6–10% cạnh dài. Dưới ngưỡng này nền "
                  "không còn là 'nền' nữa mà là chi tiết, và Brilliance đổi hẳn tính chất.",
                  "Below 0.03: the iPhone measurements peak in R² at 6–10% of the long edge. "
                  "Under this the surround stops being a surround and becomes detail, and "
                  "Brilliance changes character entirely.",
                  0.03)),
            _D("color_brilliance_lift",
               "Vùng tối-vừa mở mạnh hơn, ảnh 'trong' hơn thấy rõ ngay ở nhịp đầu; nhưng bóng "
               "dưới cằm và trong tóc bợt đi, khuôn mặt mất khối, và ở ảnh chụp ISO cao thì hạt "
               "nhiễu trong bóng bị lôi lên theo.",
               "Lower midtones open up harder and the frame reads 'clearer' from the first nudge; "
               "but the shading under the chin and inside the hair goes flat, the face loses its "
               "form, and on high-ISO frames the grain in the shadows is dragged up with it.",
               "Bóng giữ nguyên độ sâu, mặt vẫn có khối; nhưng kéo hết thanh cũng chỉ đổi được "
               "chút ít, và người dùng sẽ quay sang Shadows — thứ nâng theo bậc, không chừa đen "
               "sâu, tức đúng cái Brilliance sinh ra để tránh.",
               "The shadows keep their depth and the face keeps its form; but a full throw barely "
               "changes anything and the user falls back on Shadows — which lifts as a step and "
               "does not spare deep black, exactly what Brilliance exists to avoid.",
               ),
            _D("color_brilliance_pull",
               "Mảng sáng bị kéo xuống mạnh hơn, phông cháy và trán bóng lấy lại được khối; "
               "nhưng quá tay thì ảnh có vẻ 'HDR' — vùng sáng xám lại và mất cảm giác có đèn.",
               "Bright areas get pulled down harder, so a blown backdrop and a shiny forehead "
               "regain their form; but overdone it reads 'HDR' — the highlights go gray and the "
               "sense of a lit scene disappears.",
               "Vùng sáng gần như đứng yên, ảnh giữ được độ tương phản gốc; nhưng thanh này mất "
               "đúng nửa việc của nó, và cái còn lại thì Shadows đã làm rồi.",
               "Highlights stay nearly put and the frame keeps its original contrast; but the "
               "slider loses half of its job, and the remaining half is what Shadows already did.",
               ),
            _D("color_brilliance_local",
               "Mặt nạ đọc nền xung quanh nhiều hơn, nên hai vùng cùng độ sáng mà khác bối cảnh "
               "được xử lý khác nhau — đây chính là thứ làm Brilliance khác Highlights/Shadows; "
               "nhưng đẩy sát 1.0 thì một pixel gần như chỉ còn nghe theo hàng xóm, và mép giữa "
               "hai mảng sáng-tối lớn bắt đầu thấy chuyển.",
               "The mask leans more on the surround, so two areas of equal brightness in "
               "different contexts are treated differently — this is precisely what separates "
               "Brilliance from Highlights/Shadows; but pushed near 1.0 a pixel listens almost "
               "only to its neighbours, and the boundary between two large light/dark areas "
               "starts to show a transition.",
               "Về 0 là thanh này thoái hoá thành ĐƯỜNG CONG TOÀN ẢNH: trùng việc với "
               "Highlights/Shadows, và số đo trên iPhone nói rõ Apple KHÔNG làm vậy — biên độ "
               "cục bộ đo được 0,140 còn lớn hơn cả hiệu ứng toàn ảnh 0,053.",
               "At 0 the slider degenerates into a GLOBAL CURVE: duplicating Highlights/Shadows, "
               "and the iPhone measurements say plainly that Apple does not do that — the "
               "measured surround spread of 0.140 is larger than the 0.053 global effect itself.",
               _W("eq", "danger",
                  "Bằng 0: Brilliance không còn cục bộ, và nó trở thành bản sao của cặp "
                  "Highlights/Shadows đã có sẵn trong app.",
                  "At 0 Brilliance is no longer local, and it becomes a copy of the "
                  "Highlights/Shadows pair the app already has.",
                  0.0)),
            _D("color_brilliance_chroma",
               "Mảng sáng bị kéo xuống giữ lại được màu — nền tím ra tím đậm thay vì xám đục; "
               "nhưng quá tay thì mảng sáng thành mảng màu bệt, và ở ảnh có phông màu mạnh thì "
               "màu tràn sang cảm giác 'poster'.",
               "Pulled-down bright areas keep their colour — a purple backdrop stays deep purple "
               "instead of turning muddy gray; but overdone the bright area becomes a flat slab "
               "of colour, and on strongly coloured backdrops it drifts toward a 'poster' look.",
               "Về 0 thì mọi mảng bị kéo xuống đều bợt màu: kéo độ sáng xuống mà không bù sắc độ "
               "là đúng công thức làm ra màu xám đục, và người dùng sẽ chữa bằng Vibrance — thứ "
               "tăng màu CẢ ở tóc và bóng, tức lôi nhiễu màu lên.",
               "At 0 every pulled-down area washes out: dropping luminance without restoring "
               "chroma is the recipe for muddy gray, and the user will fix it with Vibrance — "
               "which boosts colour in hair and shadows too, dragging colour noise up with it.",
               ),
            # Tông cục bộ (HM-RT-07) — `retouch/tong_cuc_bo.py`.
            _D("color_tcb_radius",
               "Cả khuôn mặt, cả bộ vest được coi là một mảng và nâng cùng một mức — vân, khối giữ "
               "nguyên hơn; nhưng mảng lớn vắt qua ranh tóc–phông thì phông sát tóc bị nâng theo "
               "thành một quầng sáng mờ.",
               "A whole face or suit counts as one area and is lifted by one amount — texture and "
               "volume survive better; but a large area straddles the hair-to-backdrop edge, so "
               "the backdrop next to the hair is lifted along with it into a faint halo.",
               "Mảng nhỏ bám sát từng chi tiết, không quầng; nhưng dưới khoảng 2% cạnh dài thanh "
               "cục bộ thoái hoá về đúng thanh Highlights/Shadows từng pixel — nén vân như cũ.",
               "Small areas follow every detail with no halo; but below about 2% of the long edge "
               "the regional sliders degenerate into the per-pixel Highlights/Shadows — texture "
               "gets compressed just as before.",
               ),
            _D("color_tcb_eps",
               "Nền mượt qua cả biên vừa phải, vân và khối trong mảng giữ tốt hơn; đổi lại biên "
               "mạnh (tóc sẫm trên phông trắng) cũng bị làm mềm, sinh quầng.",
               "The surround smooths across moderate edges, so texture and volume inside an area "
               "survive better; in exchange strong edges (dark hair on a white backdrop) soften "
               "too, producing a halo.",
               "Nền bám mọi biên, không quầng; nhưng mảng có vân (tóc, vải) bị coi là toàn biên "
               "nên chỉnh từng pixel — mất đúng cái lợi của thanh cục bộ.",
               "The surround hugs every edge with no halo; but textured areas (hair, fabric) read "
               "as all-edge and get per-pixel treatment — losing the very benefit of the regional "
               "sliders.",
               ),
            _D("color_toneeq_range",
               "Mỗi thanh cân tông kéo được nhiều khẩu hơn — hạ váy cháy hay mở vest sâu trong "
               "một cú; nhưng hai thanh kề nhau kéo ngược chiều dễ chạm trần chống đảo tông, "
               "engine tự co lại.",
               "Each tone band moves more stops — pulling a blown dress down or opening a deep "
               "suit in one go; but two neighbouring bands pulled in opposite directions hit the "
               "anti-inversion limit sooner and the engine scales them back.",
               "Kéo hết thanh chỉ đổi chút ít, an toàn cho tinh chỉnh; nhưng ảnh lệch sáng nhiều "
               "thì năm thanh không đủ tầm và người dùng quay sang Phơi sáng.",
               "A full throw changes little, safe for fine tuning; but a badly exposed frame is "
               "out of reach of the five bands and the user falls back on Exposure.",
               ),
            _D("color_white_range",
               "Thanh White có tầm rộng, đưa được ảnh flat lên trắng tinh trong một nhịp; nhưng "
               "chỉ nhích nhẹ đã cháy, chi tiết váy trắng và phông trắng mất sạch, không cứu "
               "lại được.",
               "The White slider gets a wide reach and can take a flat frame to clean white in "
               "one move; but a small nudge already clips, wiping out detail in white dresses "
               "and white backdrops beyond recovery.",
               "Điểm trắng đi từng bước nhỏ nên chi tiết vùng sáng an toàn, dễ canh đúng chỗ; "
               "nhưng ảnh chụp phông trắng phải kéo hết thanh mà vẫn chưa đủ trắng, phải mượn "
               "thêm Exposure.",
               "The white point moves in small steps, keeping highlight detail safe and easy to "
               "land; but a white-backdrop shot still is not white enough at full throw and has "
               "to borrow from Exposure.",
               _W("ge", "warn",
                  "Kéo hết thanh White là điểm trắng tụt xuống còn một nửa: mọi thứ sáng hơn "
                  "mức đó cháy thành mảng trắng phẳng, không còn chi tiết để cứu.",
                  "At full White throw the white point drops to half: everything brighter clips "
                  "into a flat white patch with no detail left to recover.", 0.5),
               ),
            _D("color_black_range",
               "Thanh Black dập được đen sâu, ảnh có chân dứt khoát và hết vẻ mờ sương; nhưng "
               "vùng tối nghẽn rất nhanh, tóc và áo đen bết thành một mảng phẳng.",
               "The Black slider can set a deep black, giving the image a firm footing and "
               "killing any haze; but shadows crush fast, and dark hair and clothing merge into "
               "one flat patch.",
               "Vùng tối nhích từng chút nên chi tiết trong tóc và áo tối được giữ — mắt vốn "
               "cực nhạy với chỗ này; nhưng ảnh mờ sương kéo hết thanh Black vẫn chưa đủ đậm.",
               "Shadows move in tiny steps so detail in dark hair and clothing survives — "
               "exactly where the eye is most sensitive; but a hazy frame still is not deep "
               "enough at full Black throw.",
               ),
            _D("color_contrast_slope",
               "Thanh Contrast có lực, ảnh studio flat dựng lại được ngay bằng nửa thanh; nhưng "
               "kéo hơi tay là hai đầu bết — chi tiết trong tóc và trong vùng sáng mất cùng "
               "lúc.",
               "The Contrast slider gets real power and can rebuild a flat studio frame with "
               "half its travel; but a touch too far crushes both ends at once, losing detail "
               "in hair and in the highlights together.",
               "Contrast đi rất từ tốn, dễ dừng đúng chỗ và hai đầu luôn an toàn; nhưng ảnh "
               "flat kéo hết thanh vẫn thiếu lực, phải mượn thêm đường cong hoặc Levels.",
               "Contrast moves gently, is easy to land and keeps both ends safe; but a flat "
               "frame still lacks punch at full throw and has to borrow from Curves or Levels.",
               _W("ge", "warn",
                  "Kéo hết thanh Contrast cho độ dốc 1,8× (mặc định 0,5 cho 1,5×) — hai đầu bết "
                  "lại, chi tiết trong tóc và vùng sáng mất luôn.",
                  "Full Contrast throw gives a 1.8× slope (default 0.5 gives 1.5×) — both ends "
                  "crush and detail in hair and highlights is gone.", 0.8),
               ),
            _D("color_texture_radius",
               "Bắt vào chi tiết to hơn — sợi vải, lọn tóc — nên ảnh nhìn có chất hơn; nhưng "
               "lấn sang đúng dải của Clarity, hai thanh chồng lên nhau và viền bắt đầu có "
               "quầng.",
               "It grabs coarser detail — fabric weave, locks of hair — so the image reads as "
               "having more substance; but it creeps into Clarity's band, the two sliders "
               "overlap and edges start to halo.",
               "Chỉ ăn vào chi tiết li ti như lỗ chân lông nên da giữ được vẻ thật, không lộ "
               "tay chỉnh; nhưng hiệu ứng mỏng đi và hạt nhiễu nổi lên cùng với chi tiết.",
               "It touches only the finest detail such as pores, so skin keeps a believable "
               "look with no visible handiwork; but the effect thins out and grain rises along "
               "with the detail.",
               _W("le", "danger",
                  "Ở khổ duyệt 1600px bán kính chạm sàn 3 pixel còn ảnh xuất 5464px thì không — "
                  "ảnh giao đi nét khác hẳn ảnh vừa duyệt, đúng cái mà bán kính theo tỉ lệ sinh "
                  "ra để chặn.",
                  "At the 1600px preview size the radius hits the 3-pixel floor while the "
                  "5464px export does not — the delivered file sharpens differently from the "
                  "frame that was approved, the exact failure fractional radii exist to "
                  "prevent.", 0.0015),
               ),
            _D("color_texture_strength",
               "Lỗ chân lông, sợi tóc và vân vải nổi rõ, ảnh có chất da thật; nhưng mụn, nếp "
               "nhăn và hạt ISO nổi theo, và các bước làm da phía sau phải đi dọn lại từ đầu.",
               "Pores, hair strands and fabric weave come through and skin reads as real; but "
               "blemishes, wrinkles and ISO grain surface with them, and the later skin steps "
               "have to clean it all up again.",
               "Da mềm và sạch ngay từ tầng màu, để lại ít việc cho bước retouch; nhưng thanh "
               "Texture kéo hết vẫn không lấy lại được chất da, ảnh dễ trôi về vẻ nhựa.",
               "Skin comes out soft and clean straight from the color stage, leaving less for "
               "retouch to do; but even at full throw Texture cannot bring the skin texture "
               "back and the photo drifts toward plastic.",
               _W("ge", "warn",
                  "Kéo hết thanh Texture là mụn, nếp nhăn và hạt ISO nổi hết cùng lúc, kèm viền "
                  "sáng mảnh chạy quanh sợi tóc.",
                  "At full Texture throw blemishes, wrinkles and ISO grain all surface at once, "
                  "with thin bright rims running along hair strands.", 2.5),
               ),
            _D("color_clarity_radius",
               "Khối mặt và nếp gấp vải dựng lên rõ, ảnh dày dặn hơn; nhưng quầng sáng bám "
               "quanh viền tóc và vai trên nền — đúng vẻ HDR ai cũng nhận ra.",
               "Facial form and fabric folds gain volume and the image reads heavier; but halos "
               "cling to hair and shoulder edges against the backdrop — the unmistakable HDR "
               "look.",
               "Không còn quầng viền, hiệu ứng sạch và an toàn với chân dung; nhưng mất tác "
               "dụng dựng khối, Clarity thu lại gần bằng Texture và hai thanh làm cùng một "
               "việc.",
               "Halos disappear and the effect stays clean and portrait-safe; but it stops "
               "building form, shrinking Clarity close to Texture so the two sliders do the "
               "same job.",
               _W("ge", "warn",
                  "Quầng sáng hiện rõ quanh viền tóc và vai trên nền — vẻ HDR mắt nhận ra ngay "
                  "và không xoá được ở bước sau.",
                  "Halos become obvious around hair and shoulders against the backdrop — an HDR "
                  "look the eye catches instantly and no later step removes.", 0.06),
               ),
            _D("color_clarity_strength",
               "Mặt có khối, ảnh trông chắc tay dưới ánh sáng phẳng; nhưng bán kính lớn khiến "
               "cùng con số ăn mạnh hơn Texture nhiều — da xỉn lại, hốc mắt và rãnh mũi-má bị "
               "khoét sâu nên mẫu già đi.",
               "The face gains volume and the shot looks confident even under flat light; but "
               "the large radius makes the same number hit far harder than Texture — skin "
               "dulls, eye sockets and nasolabial folds get gouged deeper and the subject ages.",
               "Da sạch, đều và trẻ, không bị đào hốc; nhưng ảnh thiếu khối, mặt bẹt ra dưới "
               "ánh sáng phẳng và phải bù bằng dodge & burn.",
               "Skin stays clean, even and young with nothing hollowed out; but the image lacks "
               "form, the face flattens under flat light and dodge & burn has to compensate.",
               _W("ge", "warn",
                  "Da xỉn hẳn, hốc mắt và rãnh mũi-má bị khoét sâu thấy rõ, kèm quầng quanh "
                  "viền tương phản mạnh — mẫu trông già đi.",
                  "Skin dulls noticeably, eye sockets and nasolabial folds are visibly gouged, "
                  "and halos appear along strong edges — the subject looks older.", 1.6),
               ),
            _D("color_clarity_falloff",
               "Clarity ăn đều trên cả dải tông nên không có chỗ nào bị bỏ sót; nhưng nó lan "
               "xuống vùng tối và đào rỗng tóc, áo tối và bóng đổ thành mảng bẩn.",
               "Clarity works evenly across the whole tonal range with no zone left out; but it "
               "spreads into the shadows and hollows out hair, dark clothing and cast shadows "
               "into dirty patches.",
               "Clarity bị nhốt chặt trong trung gian nên vùng tối sạch và vùng sáng không bị "
               "đụng; nhưng chuông hẹp làm chỗ được tăng và chỗ không tách nhau rõ, dễ thành "
               "vệt trên nền chuyển đều.",
               "Clarity is locked tightly into the midtones, leaving shadows clean and "
               "highlights untouched; but the narrow bell separates treated from untreated "
               "tones sharply, which can band across a smooth gradient backdrop.",
               _W("ge", "warn",
                  "Chuông trải xuống tận vùng tối: tóc và bóng đổ bị đào rỗng thành mảng bẩn, "
                  "và quầng bắt đầu bám quanh viền tối.",
                  "The bell now reaches deep into the shadows: hair and cast shadows get "
                  "hollowed into dirty patches and halos start forming along dark edges.", 50),
               ),
            _D("color_dehaze_radius",
               "Lớp mù đo được mượt và đúng khối hơn nên cắt sạch mà không phá chi tiết; nhưng "
               "bản đồ mù trườn qua viền, quanh mép tóc và vai với nền dễ xuất hiện vành sáng.",
               "The measured haze layer comes out smoother and truer to the actual veil, so it "
               "cuts cleanly without eating detail; but the haze map bleeds across edges and "
               "bright rims tend to appear where hair and shoulders meet the backdrop.",
               "Bản đồ mù bám sát viền vật thể nên không có vành sáng quanh mép; nhưng nó bắt "
               "luôn cả chi tiết nhỏ, trừ đi là mất tương phản cục bộ và ảnh trông rỗ, bẩn.",
               "The haze map hugs object edges so no bright rims form; but it also picks up "
               "fine detail, and subtracting that costs local contrast and leaves the image "
               "looking pitted and dirty.",
               ),
            _D("color_dehaze_strength",
               "Cắt mù dứt khoát, ảnh chụp qua kính hay ngoài trời mù trong hẳn lên; nhưng vùng "
               "tối bị nghẽn thành đen phẳng và màu trong bóng đổ chuyển đậm bất thường.",
               "The haze cut is decisive and a shot through glass or in outdoor murk clears "
               "right up; but shadows crush into flat black and colors inside them shift "
               "unnaturally heavy.",
               "Vùng tối an toàn, không nghẽn và màu giữ đúng; nhưng ảnh mù nặng kéo hết thanh "
               "Dehaze vẫn còn một lớp màng trắng đục phủ trên.",
               "Shadows stay safe from crushing and colors stay true; but a heavily hazy frame "
               "still keeps a milky film over it at full Dehaze throw.",
               _W("ge", "warn",
                  "Lớp mù bị trừ gần như toàn bộ: vùng tối nghẽn thành đen phẳng và màu trong "
                  "bóng đổ chuyển đậm bất thường.",
                  "Nearly the entire haze layer gets subtracted: shadows crush into flat black "
                  "and colors inside them shift unnaturally heavy.", 0.95),
               ),
            _D("color_vibrance_strength",
               "Màu đang nhạt — phông vải, hậu cảnh, áo màu bệt — lên rõ chỉ với một nhịp nhỏ; "
               "nhưng vượt ngưỡng là màu vón thành mảng và chuyển sắc trên phông mất mượt.",
               "Muted colors — cloth backdrops, background, dull clothing — come alive with "
               "just a small move; but past a point colors clump into patches and gradients "
               "across the backdrop lose their smoothness.",
               "Màu lên từ tốn, dễ dừng đúng chỗ và chuyển sắc giữ nguyên độ mượt; nhưng ảnh "
               "màu nhợt kéo hết thanh Vibrance vẫn chưa đủ, phải mượn thêm Saturation.",
               "Color builds gently, is easy to land and gradients stay smooth; but a washed- "
               "out frame still is not enough at full Vibrance throw and has to borrow from "
               "Saturation.",
               _W("ge", "warn",
                  "Kéo hết thanh Vibrance là màu nhạt bị đẩy vọt lên nhiều lần: phông và các "
                  "chuyển sắc trên nền vón thành mảng, mất hẳn chuyển tiếp.",
                  "At full Vibrance throw muted colors get multiplied several times over: the "
                  "backdrop and its gradients clump into flat patches with the transitions "
                  "gone.", 2.5),
               ),
            _D("color_skin_protect",
               "Vibrance gần như bỏ qua dải cam-đỏ, nên áo, hoa và phông lên màu trong khi tông "
               "da đứng đúng chỗ nó vốn có — đây là thứ giữ cho ảnh không có vẻ 'chỉnh quá tay'. "
               "Đổi lại một khuôn mặt nhợt hoặc ám xám thì Vibrance không kéo lại được, phải đi "
               "đường khác (Rosy, Tông da) mới có màu.",
               "Vibrance all but skips the orange-red range, so clothing, flowers and the "
               "backdrop gain colour while skin tone stays exactly where it was — this is what "
               "keeps a photo from looking over-edited. In exchange a pale or gray-cast face "
               "cannot be brought back with Vibrance at all; it needs another route (Rosy, Skin "
               "Tone) to gain colour.",
               "Da được nâng màu cùng mọi thứ khác, nên một gương mặt thiếu sắc có thể hồng hào "
               "lại chỉ bằng một thanh trượt; nhưng ở 0 thì da rực lên đúng cùng nhịp với áo và "
               "phông — dấu hiệu kinh điển của ảnh chỉnh quá tay, và là thứ khách nhận ra trước "
               "cả khi họ gọi được tên nó.",
               "Skin is lifted along with everything else, so a colourless face can be brought "
               "back with a single slider; but at 0 the skin flares in step with the clothes and "
               "the backdrop — the classic sign of an over-edited photo, and the thing a client "
               "notices before they can name it.",
               ),
            _D("color_skin_lab_mix",
               "Vibrance nhận da bằng bộ hộp Lab (độ sáng, sắc, độ rực): áo dài đỏ, váy cam, hoa và "
               "gỗ không còn bị coi là da nên lên màu theo thanh, trong khi má vẫn được chừa — kể cả "
               "người đứng xa không dò được mặt. Đổi lại da ám nặng (sai cân bằng trắng) có thể trượt "
               "khỏi hộp và rực lên theo.",
               "Vibrance recognises skin with the Lab box detector (lightness, hue, chroma): a red "
               "dress, orange clothing, flowers and wood are no longer mistaken for skin and gain "
               "colour with the slider, while cheeks are still held back — even for people too far "
               "away to detect a face. In exchange heavily cast skin (wrong white balance) can slip "
               "out of the box and flare up.",
               "Vibrance giữ đúng thước cũ «đỏ hơn lam bao nhiêu» — ảnh cũ ra y hệt từng bit; đổi lại "
               "mọi thứ đỏ/cam (áo, hoa, gỗ, phông ấm) bị chừa như da nên kéo Vibrance mà chúng đứng "
               "im.",
               "Vibrance keeps the old 'how much redder than blue' rule — old photos come out "
               "bit-identical; in exchange everything red/orange (clothing, flowers, wood, warm "
               "backdrops) is held back like skin, so Vibrance leaves it flat.",
               ),
            # CÔNG TẮC, KHÔNG PHẢI THANH TRƯỢT (C07, 12/09) — «vặn lên/vặn xuống» ở đây nghĩa
            # là bật/tắt. Nó đứng trong nhóm Màu vì thứ nó đổi chỗ tính là ĐÚNG đoạn Camera Raw
            # của nhóm này, không phải một tầng nào khác.
            _D("gpu_mau_xem_truoc",
               "Đoạn màu chạy trên GPU Apple: khung xem trước 1600 px đo được 109 → 54 ms "
               "(2,03×), kéo thanh trượt mượt gấp đôi và lượt xuất cũng nhanh lên; đổi lại ảnh "
               "ra KHÔNG còn trùng từng bit với máy chạy CPU (lệch tối đa 0,77/255 — dưới "
               "ngưỡng mắt thấy, nhưng khác 0), nên cùng một ảnh cùng một preset xuất trên hai "
               "máy khác nhau sẽ ra hai file không giống hệt.",
               "The colour stage runs on the Apple GPU: a 1600 px preview frame measured 109 → "
               "54 ms (2.03×), so dragging a slider is twice as smooth and exports speed up "
               "too; in exchange the output is no longer bit-identical to a CPU machine (up to "
               "0.77/255 — below the visible threshold, but not zero), so the same photo with "
               "the same preset exported on two different machines will not be byte-identical.",
               "Mọi thứ chạy trên CPU như hôm nay: cùng ảnh + cùng preset ⇒ CÙNG file trên mọi "
               "máy, không một bit lệch; đổi lại mỗi khung xem trước 1600 px tốn thêm ~55 ms và "
               "máy có mlx chở theo một đường tính không ai dùng.",
               "Everything stays on the CPU as it is today: same photo + same preset ⇒ the SAME "
               "file on every machine, not one bit apart; in exchange every 1600 px preview "
               "frame costs ~55 ms more and a machine with mlx carries a compute path nobody "
               "uses.",
               ),
        ),
        subgroups=("Màu",),
    ),

    # ─── 10/23 · makeup_engine · Trang điểm · 4 engine · 60 núm ────────────────────────────────
    #
    # VÌ SAO NHÓM NÀY TỪNG PARTIAL. Lời hứa gốc là 30 câu chốt
    # 31/07: «đủ 9 nhóm · kẻ mắt MÍ TRÊN · …». Chín nhóm đã chạy từ 02/08, nhưng KẺ MẮT thì không
    # có một dòng mã nào — trong khi sổ nợ cũ khai «bản cơ bản đang chạy». Đó là chỗ nhóm thiếu so với chính lời hứa của nó. Nay có nhóm thứ mười
    # (`makeup.liner_mask` / `_eyeliner`, `EyelinerParams`, tab Mắt của MakeupPanel), năm núm
    # `makeup_liner_*`, và gate `test_makeup_eyeliner` 8 phép trên ba ảnh demo. Kèm hai sửa lời
    # khai: bộ phân vùng 256² (`_SEGMENTER`) là engine của đường NHUỘM TÓC và phải có mặt ở đây.
    EngineGroup(
        id="makeup_engine",
        title_vi="Trang điểm", title_en="Makeup Engine",
        desc_vi="Mười nhóm trang điểm của 30 câu chốt 31/07: son (ombre, bốn chất son), má hồng, "
                "phấn mắt, KẺ MẮT mí trên (05/09 — nét bám bờ mi thật, đuôi vuốt tuỳ chọn), chân "
                "mày, mascara, kính áp tròng, nhuộm tóc, bắt sáng và tạo khối có sắc; mỗi mặt một "
                "bộ riêng. Màu son bám theo vùng môi do bộ phân vùng bộ phận trả về, mascara bám "
                "theo sợi mi thật của từng người, tóc bám theo mask tóc của bộ phân vùng 256².",
        desc_en="The ten makeup groups of the 30-sentence brief of 31/07: lips (ombre, four "
                "finishes), blush, eyeshadow, upper-lid EYELINER (05/09 — hugs the real lash line, "
                "optional wing), brow tint, mascara, contact lenses, hair dye, tinted highlight "
                "and contour; one set per face. Lip colour follows the lip region from part-level "
                "parsing, mascara follows each person's real lash strands, hair dye follows the "
                "256² segmenter's hair mask.",
        status=ACTIVE,
        engines=(_FACEPARSE, _EYELASH, _SEGMENTER,
                 EngineRef(name="Trang điểm", module="retouch/makeup.py", status=ACTIVE,
                           license="thuật toán thuần · son/má port GPUPixel (Apache-2.0)",
                           note_vi="Mười nhóm, mười thuật toán thuần trên landmark + mask sẵn có; "
                                   "không phép đè phẳng nào trừ kẻ mắt (mực phủ đặc, có trần). 05/09 "
                                   "port từ GPUPixel: độ sáng son bám màu son (multiply ở tần thấp), "
                                   "má hồng tan về mọi phía. Gate: `test_makeup_gates` · `_wave4` · "
                                   "`_perface` · `_eyeliner` · `_port`.",
                           note_en="Ten groups, ten pure algorithms on existing landmarks + masks; "
                                   "no flat overlay except eyeliner (opaque ink, capped). 05/09 "
                                   "ported from GPUPixel: lip luminance follows the swatch "
                                   "(low-band multiply), blush fades in every direction. Gates: "
                                   "`test_makeup_gates` · `_wave4` · `_perface` · `_eyeliner` · "
                                   "`_port`.")),
        params=(
            _D("makeup_lip_feather",
               "Mép son mềm hơn — nhưng quá tay thì thành son lem ra ngoài viền môi.",
               "Softer lip edge — but overdone it reads as lipstick smeared past the lip line.",
               "Mép son sắc nét — nhưng quá sắc thì trông như son vẽ bằng bút, không phải son "
               "thật trên môi.",
               "Crisper lip edge — but too crisp looks like lipstick drawn with a pen rather "
               "than worn on lips."),
            _D("makeup_lip_grow",
               "Son tràn ra ngoài viền môi — dùng khi cố ý kẻ môi rộng hơn (overline).",
               "Lipstick spreads past the lip line — for deliberately overlined lips.",
               "Son thu vào trong lòng môi — mỏng hơn viền môi thật.",
               "Lipstick pulls inside the lip — thinner than the real lip line."),
            _D("makeup_lip_bleed",
               "Đuôi son lan xa ra ngoài mép hơn khi kéo thanh độ mềm — giống son thật, vốn "
               "không dừng ở một đường kẻ.",
               "The lipstick's tail reaches further past the edge as the softness slider goes "
               "up — like real lipstick, which never stops at a drawn line.",
               "Son dừng gọn ở mép môi — sạch sẽ nhưng dễ trông như dán.",
               "Lipstick stops neatly at the lip edge — clean, but can look pasted on."),
            _D("makeup_max",
               "Son đậm hơn ở mức kéo hết cỡ — gần 1.0 là phủ đặc kiểu sân khấu, vân môi và sắc "
               "gốc bị xoá sạch.",
               "Bolder lips at full slider — near 1.0 it becomes stage-level opaque paint that "
               "erases lip texture and the natural undertone.",
               "Son trong hơn, vân môi vẫn thở — nhưng kéo hết cỡ vẫn chỉ ở mức son tint.",
               "More translucent, lip texture still breathes — but full slider only reaches a "
               "tint."),
            _D("makeup_teeth_thresh",
               "Chỉ loại răng khi model rất chắc chắn đó là răng — cười hở lợi và răng ở rìa dễ "
               "bị dính son.",
               "Only excludes teeth when the model is very sure — gummy smiles and teeth at the "
               "edge risk catching lipstick.",
               "Loại răng sớm và rộng tay — an toàn tuyệt đối cho răng, nhưng cắt bớt cả phần "
               "môi sát răng khi cười lớn.",
               "Excludes teeth early and generously — absolutely safe for teeth, but also trims "
               "lip right next to them in a wide smile."),

            # ── Răng: làm trắng tự nhiên (MK-02, 18/09) ──────────────────────────────
            _D("makeup_teeth_conf",
               "Chỉ làm trắng chỗ model rất chắc là răng — an toàn cho lưỡi, lợi, đốm bóng son, "
               "nhưng răng trong bóng ở khoé miệng bị bỏ lại, dễ lộ hai tông.",
               "Only whitens where the model is very sure it is teeth — safe for tongue, gums and "
               "gloss highlights, but shadowed teeth near the mouth corners are left behind and "
               "two tones may show.",
               "Phủ kín răng tới sát khoé miệng hơn — nhưng dễ bắt nhầm lưỡi hoặc đốm bóng trên "
               "môi thành răng.",
               "Covers teeth closer to the mouth corners — but may mistake the tongue or a lip "
               "highlight for teeth."),
            _D("makeup_teeth_min_area",
               "Chỉ làm khi răng lộ rõ — miệng hé nhỏ bị bỏ qua hoàn toàn (hai thanh răng không "
               "đổi gì trên ảnh đó).",
               "Acts only when teeth show clearly — a slightly parted mouth is skipped entirely "
               "(the two teeth sliders change nothing on that photo).",
               "Làm cả khi răng chỉ hé vài pixel — dễ thành làm sáng khe miệng thay vì răng.",
               "Acts even on a few visible pixels — prone to brightening the mouth slit rather "
               "than teeth."),
            _D("makeup_teeth_b_max",
               "Kéo hết thanh thì răng trắng hơn hẳn — gần 0.9 là trắng sứ, mất sắc ngà tự nhiên.",
               "Full slider gives clearly whiter teeth — near 0.9 it reads as porcelain and the "
               "natural ivory is gone.",
               "Kéo hết thanh vẫn còn ngà — tự nhiên hơn, nhưng răng ố nặng không sạch hẳn.",
               "Full slider still leaves some ivory — more natural, but heavy staining is not "
               "fully cleared."),
            _D("makeup_teeth_l_max",
               "Răng sáng bật hơn ở mức kéo hết — quá ~12 là răng sáng hơn lòng trắng mắt, lộ sửa.",
               "Brighter teeth at full slider — beyond ~12 they outshine the eye whites and the "
               "edit shows.",
               "Răng chỉ sáng lên nhẹ dù kéo hết thanh — kín đáo, hợp ảnh thiếu sáng nhẹ.",
               "Teeth lift only slightly even at full slider — discreet, suited to mildly "
               "underexposed photos."),

            # ═══ ĐỢT 3 · 32 NÚM TRANG ĐIỂM VỪA NỐI ════════════════════════════════════
            # Bốn nhóm: chất son (điều biến + ombre + finish + hình mask), kính áp tròng, khử
            # vảy môi (thanh nằm ở tab Retouch), nhuộm tóc. Cả 32 đã sống trong
            # `makeup.PENDING_KNOBS` và người dùng KHÔNG chỉnh được. Số đo ở `tuning.py`.

            # ── Son: bám khối sáng-tối của chính đôi môi ──────────────────────────────
            _D("makeup_shade_radius",
               "Son bám theo mảng bóng LỚN của môi: màu ổn định, không nhấp nháy; nới quá thì nó "
               "chỉ còn bám cái khối chung và son mất chiều sâu ở từng nếp môi.",
               "Lipstick follows the LARGE shading masses of the lip: stable colour, no flicker; "
               "too wide and it only tracks the overall form, losing depth in each lip fold.",
               "Bám theo chi tiết nhỏ hơn nên son có chiều sâu hơn; nhưng nhỏ quá là bám theo "
               "chính VÂN MÔI, và màu sẽ nhấp nháy theo kết cấu — nhìn ra ngay.",
               "Follows finer detail so the colour has more depth; but too fine and it follows "
               "the LIP TEXTURE itself, making the colour flicker with the grain — instantly "
               "visible."),
            _D("makeup_shade_gain",
               "Son bám khối mạnh hơn: chỗ tối trầm hẳn, chỗ sáng nhạt hẳn — có chiều nhưng đẩy "
               "cao là hai nửa môi lệch tông như hai màu son khác nhau.",
               "The colour follows the form harder: shadows go deep, highlights go pale — more "
               "dimension, but pushed high the two halves of the lip read as two different "
               "lipsticks.",
               "Son phủ đều hơn; về 0 là tắt hẳn phần bám khối và đôi môi thành MỘT MẢNG MÀU "
               "DÁN, đúng lỗi mà cả module này dựng lên để tránh.",
               "Flatter coverage; at 0 the follow is off entirely and the lips become A PASTED "
               "PATCH OF COLOUR — the very fault this module exists to avoid.",
               _W("le", "warn",
                  "Ở 0: son phủ đều tăm tắp, không còn khối — đọc ra là decal.",
                  "At 0 the coverage is perfectly flat with no form — it reads as a decal.",
                  0.0)),
            _D("makeup_shade_lo",
               "Chỗ bắt sáng trên môi giữ được nhiều màu hơn — son đều hơn; sát 1.0 là bỏ hẳn "
               "phần làm nhạt ở đốm sáng, và đốm bóng tự nhiên của môi bị phủ màu kín.",
               "Highlights on the lip keep more colour — more even lipstick; near 1.0 the "
               "lightening at highlights is gone and the lip's natural shine is painted over.",
               "Chỗ bắt sáng nhạt màu hơn, giữ được đốm bóng tự nhiên; hạ quá thì đỉnh sáng gần "
               "như không ăn son và môi trông loang lổ.",
               "Highlights take less colour and keep their natural shine; too low and the peaks "
               "barely take colour at all, leaving the lip patchy."),
            _D("makeup_shade_hi",
               "Khe môi và nếp gấp nhận màu đậm hơn — son sâu, có khối; đẩy cao thì khe môi ĐỔ "
               "VỀ ĐEN BỆT và mất hẳn chi tiết.",
               "The lip line and folds take deeper colour — rich, dimensional lipstick; pushed "
               "high the lip line COLLAPSES TO FLAT BLACK and loses all detail.",
               "Vùng bóng không được đậm thêm; ở 1.0 là bỏ hẳn phần làm đậm trong bóng và son "
               "mỏng đi ở đúng chỗ đáng dày nhất.",
               "Shadowed areas get no extra depth; at 1.0 the deepening is gone entirely and the "
               "colour thins out exactly where it should be richest."),

            # ── Son: độ sáng theo màu son (port multiply GPUPixel, 05/09) ─────────────
            _D("makeup_lum_follow",
               "Môi tối đi theo màu son như sắc tố thật hút sáng — đỏ gạch ở 100 ra đúng đỏ "
               "gạch; đẩy lên 1.0 thì môi sáng cũng bị kéo tối hơn cả swatch.",
               "The lip darkens with the shade the way real pigment absorbs light — brick red "
               "at 100 reads as brick red; at 1.0 even bright lips are pulled darker than the "
               "swatch.",
               "Giữ nguyên độ sáng của môi (cách pha cũ) — son trong hơn, nhưng màu trầm ở "
               "mức 100 ra một bản sáng hơn của chính nó: đỏ gạch thành cam san hô.",
               "Keeps the lip's own luminance (the original blend) — sheerer, but a deep shade at "
               "100 comes out as a lighter version of itself: brick red turns coral."),

            # ── Son: giới hạn gam màu của son trầm (MK-01) ─────────────────────────────
            _D("makeup_gamut_knee",
               "Màu son giữ trọn độ rực tới sát trần gam rồi mới bị nén — gần 1.0 là giới hạn "
               "cứng: vẫn giữ sắc và nếp môi, nhưng chroma gãy góc ở đúng biên gam.",
               "The shade keeps its full saturation right up to the gamut ceiling before being "
               "compressed — near 1.0 it is a hard limit: hue and creases still kept, but chroma "
               "kinks exactly at the gamut boundary.",
               "Nén chroma sớm và êm hơn ở khe môi/khoé miệng; về 0 là TẮT hẳn — quay lại đường "
               "cũ kẹp từng kênh: khe môi nông đi và ửng đỏ chói dưới son trầm.",
               "Chroma compresses earlier and more gently in lip creases and mouth corners; at 0 "
               "it is OFF — back to the old per-channel clip: creases lift and glow neon red "
               "under deep shades."),

            # ── Son: kiểu ombre ──────────────────────────────────────────────────────
            _D("makeup_ombre_gamma_lo",
               "Ombre ở mức lan tối đa tan sớm hơn — vẫn còn thấy rõ là ombre; nâng quá thì "
               "Spread 100 gần như không khác Spread 50 và nửa trên thanh Spread thành vô nghĩa.",
               "At maximum spread the ombré fades sooner — it still clearly reads as an ombré; "
               "raised too far, Spread 100 barely differs from Spread 50 and the top half of the "
               "Spread slider becomes meaningless.",
               "Ombre ở mức lan tối đa phủ gần kín môi; hạ quá là kéo Spread lên 100 mà kết quả "
               "gần bằng son phủ đều — ombre lan hết vẫn phải là ombre.",
               "At maximum spread the ombré covers nearly the whole lip; too low and Spread 100 "
               "is practically a flat lip — a fully spread ombré must still be an ombré."),
            _D("makeup_ombre_gamma_hi",
               "Ở Spread 0 màu dồn chặt hơn vào lõi quanh khe miệng — đúng dáng son lòng môi "
               "Hàn; đẩy quá thì lõi thu lại thành một vệt hẹp trông như vẽ.",
               "At Spread 0 the colour packs tighter into the core around the lip line — the "
               "Korean gradient-lip shape; pushed too far the core shrinks to a narrow stripe "
               "that looks drawn on.",
               "Ở Spread 0 màu đã lan rộng sẵn; về 1.0 là ombre gần như biến mất ngay cả ở đầu "
               "thanh Spread, tức nút 'ombre' không còn khác nút 'phủ đều'.",
               "At Spread 0 the colour is already spread out; at 1.0 the ombré all but vanishes "
               "even at the bottom of the Spread slider, so the 'ombré' style stops differing "
               "from 'full'."),
            _D("makeup_ombre_core_w",
               "Lõi đậm của ombre nở rộng ra: vùng đậm nhất dày hơn. Đây là tham số DỰNG, không "
               "phải bề rộng vệt son — nới quá thì lõi đậm chiếm cả lòng môi và mất dáng chuyển.",
               "The ombré's dark core grows: the deepest band gets thicker. This is a "
               "CONSTRUCTION parameter, not the colour band width — too wide and the dark core "
               "fills the whole inner lip, losing the gradient.",
               "Lõi mảnh lại, dáng chuyển mượt từ khe miệng ra; nhỏ quá thì phép đo khoảng cách "
               "mất mốc và ombre có thể lệch tâm.",
               "A thinner core with a smooth gradient out from the lip line; too thin and the "
               "distance measurement loses its anchor, so the ombré can sit off-centre."),

            # ── Son: bốn chất son ────────────────────────────────────────────────────
            _D("makeup_matte_strength",
               "Matte dập đốm bóng mạnh hơn, môi lì rõ; dập gần hết là MÔI BỆT NHƯ TƯỢNG, mất "
               "hẳn chất ẩm — cùng bài học với trần 0.85 của Reduce Shine.",
               "Matte suppresses shine harder for a clearly flat lip; suppress nearly all of it "
               "and the LIPS GO FLAT AS PLASTER, with no moisture left — the same lesson as "
               "Reduce Shine's 0.85 cap.",
               "Matte hiền, môi vẫn còn chút ẩm tự nhiên; về 0 là nút Matte không còn khác nút "
               "Tint.",
               "A gentle Matte that leaves some natural moisture; at 0 the Matte button no "
               "longer differs from Tint."),
            _D("makeup_matte_cap",
               "Cho phép nén sâu hơn nên đốm gloss cực gắt cũng dập được; đổi lại chỗ bóng nhất "
               "có thể bị kéo xuống thành MỘT CHẤM TỐI — đổi khuyết điểm sáng lấy khuyết điểm "
               "tối.",
               "Allows deeper compression so even a blazing gloss spot can be flattened; in "
               "exchange the shiniest point may be dragged down into A DARK DOT — trading a "
               "bright flaw for a dark one.",
               "Trần chặt nên không bao giờ để lại chấm tối; đổi lại đốm bóng rất gắt chỉ nén "
               "được một phần và vẫn còn thấy.",
               "A tight ceiling never leaves a dark dot; in exchange a very hard gloss spot is "
               "only partly compressed and remains visible."),
            _D("makeup_matte_pct",
               "Coi ít phần môi là 'đang bóng' hơn nên Matte chỉ động vào đúng đỉnh sáng — nhẹ "
               "và an toàn, nhưng lớp bóng mỏng trải rộng thì không đụng tới.",
               "Less of the lip counts as 'shiny', so Matte touches only the peaks — gentle and "
               "safe, but a broad thin sheen is left alone.",
               "Coi nhiều phần môi là 'đang bóng' nên Matte ăn sâu và rộng; hạ quá thì cả vùng "
               "màu bình thường bị tính là bóng và đôi môi bị hạ sáng cả mảng.",
               "More of the lip counts as 'shiny', so Matte bites deep and wide; too low and "
               "ordinary lip colour is counted as shine, darkening the lip in one block."),
            _D("makeup_velvet_scale",
               "Velvet tiến gần Matte về độ lì; ở 1.0 thì hai chất chỉ còn khác nhau ở phần ghìm "
               "rực rỡ, tức bảng bốn chất son mất một lựa chọn.",
               "Velvet moves toward Matte in flatness; at 1.0 the two finishes differ only in "
               "saturation damping, so the four-finish palette effectively loses one option.",
               "Velvet tiến gần Tint; về 0 thì nó không dập bóng nữa và chất nhung chỉ còn nằm ở "
               "phần màu.",
               "Velvet moves toward Tint; at 0 it stops suppressing shine and the velvet "
               "character survives only in the colour."),
            _D("makeup_velvet_sat",
               "Màu Velvet ít bị ghìm hơn nên rực hơn; ở 1.0 là mất hẳn nét 'bão hoà trầm' của "
               "nhung — cái làm Velvet khác Matte.",
               "Velvet's colour is damped less, so it glows more; at 1.0 the 'muted saturation' "
               "that defines velvet — and separates it from Matte — is gone.",
               "Màu chìm sâu, đúng chất nhung; ghìm quá thì màu son xỉn hẳn và không còn nhận ra "
               "sắc mình đã chọn.",
               "The colour sinks deep, true velvet; damped too far the lipstick goes dull and "
               "the chosen shade is no longer recognisable."),
            _D("makeup_gloss_gain",
               "Đốm bóng của chất Gloss sáng hơn — môi mọng rõ; vượt xa mức này là ĐỐM BÓNG "
               "NHỰA, thứ mắt đọc ra là đồ hoạ chứ không phải son.",
               "The Gloss highlight gets brighter — clearly plump lips; far past this it becomes "
               "a PLASTIC SHINE SPOT, which the eye reads as graphics rather than lipstick.",
               "Bóng kín đáo, môi vẫn tự nhiên; về 0 là nút Gloss không còn khác nút Tint.",
               "A discreet shine with natural lips; at 0 the Gloss button no longer differs from "
               "Tint."),
            _D("makeup_gloss_span",
               "Đốm bóng mọc từ một dải sáng rộng hơn nên loang mềm xuống cả vùng trung gian; "
               "rộng quá là cả đôi môi sáng lên chứ không còn là một đốm bóng.",
               "The shine grows from a wider brightness band, spilling softly into the midtones; "
               "too wide and the whole lip brightens instead of showing a highlight.",
               "Bóng chỉ bám đúng đỉnh sáng — gọn, sắc; hẹp quá thì đốm bóng nhỏ tới mức trông "
               "như một chấm trắng dán lên.",
               "The shine clings to the very peaks — tight and crisp; too narrow and the "
               "highlight shrinks to what looks like a white dot stuck on."),

            # ── Son: hình dạng vùng ăn màu ───────────────────────────────────────────
            _D("makeup_bleed_gamma",
               "Đuôi son dồn sát mép môi rồi tắt gấp — viền gọn hơn; quá cao thì phần lem gần "
               "như biến mất và thanh Độ mềm viền mất tác dụng.",
               "The colour tail hugs the lip edge and cuts off quickly — a tidier edge; too high "
               "and the bleed all but disappears, leaving the Edge Softness slider without "
               "effect.",
               "Đuôi lem trải xa và đều hơn; xuống dưới 1.0 thì đuôi KHÔNG tắt hẳn ở đầu mút và "
               "để lại một ĐƯỜNG CẮT MỜ đúng ở bán kính lem — thứ trông như son bị quệt.",
               "The bleed spreads further and more evenly; below 1.0 the tail does NOT reach "
               "zero and leaves a FAINT CUT LINE right at the bleed radius — which looks like "
               "smudged lipstick.",
               _W("le", "warn",
                  "Từ 1.0 trở xuống: đuôi son không tắt hẳn, để lại một đường cắt mờ ở đúng bán "
                  "kính lem.",
                  "At 1.0 or below the colour tail does not reach zero and leaves a faint cut "
                  "line at the bleed radius.", 1.0)),
            _D("makeup_hole_grow",
               "Khe an toàn quanh mép trong rộng ra nên cười lớn cũng không dây son vào răng; "
               "nới quá thì lòng môi bị chừa thành MỘT VỆT KHÔNG ĂN SON.",
               "The safety gap at the inner mouth line widens so even a broad smile keeps "
               "lipstick off the teeth; too wide and the inner lip is left as A BARE UNPAINTED "
               "BAND.",
               "Son phủ tới sát mép trong, môi đầy đặn; về 0 thì mốc landmark trượt một chút lúc "
               "cười là son dây vào răng.",
               "Colour reaches right to the inner line for a full lip; at 0 the slightest "
               "landmark drift in a smile puts lipstick on the teeth."),

            # ── Kính áp tròng ───────────────────────────────────────────────────────
            _D("makeup_lens_feather",
               "Biên mống mắt mềm hơn, không có vòng sắc; nhưng mống mắt chỉ rộng ~0.24 IPD nên "
               "biên mềm quá SẼ ĂN VÀO GIỮA MỐNG và làm nhạt màu ở đúng chỗ đáng đậm nhất.",
               "A softer iris edge with no hard ring; but the iris is only ~0.24 IPD wide, so too "
               "much softness EATS INTO THE MIDDLE OF THE IRIS, washing out the colour exactly "
               "where it should be strongest.",
               "Biên sắc nét, màu đậm đều tới mép mống; sắc quá thì thấy rõ ranh giới đĩa màu — "
               "đúng kiểu 'dán decal lên mắt'.",
               "A crisp edge with full colour right to the rim; too crisp and the coloured disc's "
               "boundary shows — the classic 'decal stuck on the eye' look."),
            _D("makeup_lens_dark",
               "Nhiều phần tối được coi là đồng tử nên chắc chắn không nhuộm nhầm con ngươi; đẩy "
               "cao thì cả vân mống tối cũng bị loại và lens chỉ còn ăn ở vành ngoài.",
               "More of the dark area counts as pupil, so the pupil is certainly never tinted; "
               "pushed high, dark iris fibre is excluded too and the lens only colours the outer "
               "rim.",
               "Nhuộm được cả vùng tối của mống; hạ quá thì ĐỒNG TỬ bị dịch màu — con ngươi CÓ "
               "MÀU là thứ mắt người đọc ra là giả ngay lập tức.",
               "Even dark iris areas take colour; too low and the PUPIL itself shifts hue — a "
               "COLOURED PUPIL is something the eye reads as fake instantly."),
            _D("makeup_lens_dark_span",
               "Chuyển từ đồng tử ra vân mống mượt hơn; rộng quá thì phần lớn mống mắt nằm trong "
               "dải chuyển và màu lens nhạt đi khắp nơi.",
               "A smoother blend from pupil into iris fibre; too wide and most of the iris sits "
               "inside the ramp, diluting the lens colour everywhere.",
               "Chuyển gọn, màu đậm ngay sát đồng tử; hẹp quá là cắt ngang và hiện MỘT VÒNG TRÒN "
               "SẮC quanh con ngươi.",
               "A tight transition with full colour right next to the pupil; too narrow and it "
               "cuts abruptly, showing A HARD RING around the pupil."),
            _D("makeup_lens_bright",
               "Ít phần sáng bị coi là đốm bắt sáng nên lens ăn màu rộng hơn; hạ quá là ĐỐM BẮT "
               "SÁNG bị dịch màu — mà catchlight là chi tiết người xem nhìn đầu tiên trong mắt.",
               "Less of the bright area counts as catchlight, so the lens colours more of the "
               "iris; too low and the CATCHLIGHT shifts hue — and the catchlight is the first "
               "detail anyone looks at in an eye.",
               "Bảo vệ đốm bắt sáng rộng tay; nâng quá thì cả vân mống sáng cũng bị loại và lens "
               "chỉ còn ăn ở vùng tối, trông loang lổ.",
               "Generously protects the catchlight; raised too far, bright iris fibre is excluded "
               "too and the lens only colours the dark parts, looking patchy."),
            _D("makeup_lens_bright_span",
               "Chuyển vào đốm bắt sáng mượt hơn; rộng quá thì vùng quanh catchlight nhạt màu cả "
               "một mảng.",
               "A smoother blend into the catchlight; too wide and a whole patch around the "
               "catchlight loses colour.",
               "Chuyển gọn, màu đậm tới sát đốm sáng; hẹp quá là hiện một viền sắc quanh "
               "catchlight.",
               "A tight transition with colour right up to the highlight; too narrow and a hard "
               "rim appears around the catchlight."),
            _D("makeup_lens_limbal_w",
               "Vành limbal dày lên, mống mắt trông sâu hơn; dày quá thì vành ăn vào giữa mống "
               "và không còn đọc ra là VÀNH nữa mà là một mống mắt bị tối đi.",
               "A thicker limbal ring makes the iris look deeper; too thick and the ring creeps "
               "into the middle of the iris, no longer reading as a RING but as a darkened iris.",
               "Vành mảnh, kín đáo; về gần 0 thì vành biến mất và mống mắt đổi màu trông như một "
               "ĐĨA MÀU DÁN — lens thật luôn có vành này.",
               "A thin, discreet ring; near 0 the ring disappears and the recoloured iris looks "
               "like A PASTED COLOUR DISC — real lenses always have this ring."),
            _D("makeup_lens_limbal_gain",
               "Vành limbal đậm hơn, mắt sắc nét hơn; quá đậm là MỘT VÒNG KẺ ĐEN quanh mống — "
               "kiểu lens fantasy, không phải lens tự nhiên.",
               "A darker limbal ring gives a sharper eye; too dark and it becomes A BLACK OUTLINE "
               "around the iris — fantasy lenses, not natural ones.",
               "Vành nhạt, tự nhiên; về 0 là thanh Limbal không còn tác dụng.",
               "A pale, natural ring; at 0 the Limbal slider does nothing."),

            # ── Khử vân/vảy môi (thanh ở tab Retouch) ────────────────────────────────
            _D("makeup_flake_scale",
               "Coi cả những vảy rộng hơn là khuyết điểm nên môi khô nặng cũng sạch được; nới "
               "quá là bắt đầu CẠO CẢ KHỐI MÔI THẬT, và đôi môi mất chiều.",
               "Wider flakes count as defects, so badly chapped lips can be cleared; too wide "
               "and it starts SHAVING THE LIP'S REAL FORM, flattening it.",
               "Chỉ bắt vảy rất mảnh — an toàn tuyệt đối cho khối môi, nhưng vảy khô cỡ trung "
               "bình vẫn còn nguyên. Đo trên bộ demo: vảy thật nằm trong 0.006–0.018.",
               "Only very fine flakes are caught — completely safe for the lip's form, but "
               "medium flakes remain. Measured on the demo set: real flakes fall in 0.006–0.018."),
            _D("makeup_flake_cap",
               "Cho phép hạ sáng sâu hơn nên vảy cháy sáng cũng dập được; đổi lại vảy gắt có thể "
               "bị kéo quá tay và để lại MỘT CHẤM TỐI ở đúng chỗ vừa xử lý.",
               "Allows deeper darkening so a blown-out flake can be cleared; in exchange a harsh "
               "flake may be overshot, leaving A DARK DOT right where it was treated.",
               "Trần chặt nên không bao giờ để lại chấm tối; đổi lại vảy sáng gắt chỉ mờ đi một "
               "phần.",
               "A tight ceiling never leaves a dark dot; in exchange a harsh bright flake only "
               "partly fades."),
            _D("makeup_flake_crack",
               "Rãnh tối trên môi được nâng mạnh hơn, môi mịn hẳn; ở 1.0 thì VÂN MÔI THẬT bị xoá "
               "sạch và đôi môi thành môi nhựa — vân môi không phải khuyết điểm.",
               "Dark lip creases get lifted harder for visibly smoother lips; at 1.0 the REAL LIP "
               "TEXTURE is wiped out and the lips go plastic — lip creases are not a defect.",
               "Rãnh môi giữ nguyên, chỉ vảy khô bị xử lý; về 0 là thanh chỉ còn xử phần vảy "
               "sáng, và môi nứt nẻ nặng vẫn còn thấy rõ các đường nứt.",
               "Lip creases are kept and only dry flakes are treated; at 0 the slider handles "
               "bright flakes only, so badly cracked lips still show their cracks.",
               _W("ge", "danger",
                  "Ở 1.0: rãnh môi bị xử ngang hàng với vảy khô — vân môi thật bị xoá sạch, môi "
                  "thành môi nhựa.",
                  "At 1.0 lip creases are treated on a par with dry flakes — the real lip "
                  "texture is wiped out and the lips go plastic.", 1.0)),
            _D("makeup_flake_max",
               "Kéo hết cỡ thì xoá được nhiều vảy hơn; sát 1.0 là xoá sạch biên độ đo được và "
               "môi mất luôn chất da — cùng lệ với trần 0.85 của Reduce Shine.",
               "At full throw more of the flaking is removed; near 1.0 the entire measured "
               "amplitude goes and the lips lose their skin character — the same rule as Reduce "
               "Shine's 0.85 cap.",
               "Trần thấp nên môi luôn còn chất thật; hạ quá thì kéo thanh hết cỡ vẫn không đủ "
               "cho môi khô nặng.",
               "A low cap always leaves real texture; too low and a full throw is not enough for "
               "badly chapped lips."),

            # ── Nhuộm tóc ───────────────────────────────────────────────────────────
            _D("makeup_hair_floor",
               "Cắt sàn cao hơn nên phông chắc chắn không bị ám màu thuốc nhuộm; nâng quá thì "
               "những sợi mảnh ở rìa mái mất luôn và mái tóc có một mép cứng.",
               "A higher cutoff certainly keeps the dye off the backdrop; raised too far, the "
               "fine strands at the hair's edge vanish and the hair gets a hard rim.",
               "Giữ lại cả sợi rất mảnh, mép mái mềm; hạ về 0 thì cái NỀN MỜ ~0.017 mà bộ phân "
               "vùng trả trên KHẮP KHUNG cũng bị nhuộm — nhuộm mạnh sẽ ÁM MÀU CẢ TẤM PHÔNG.",
               "Keeps even the finest strands and a soft hair rim; at 0 the ~0.017 FAINT FLOOR "
               "the segmenter returns across the WHOLE FRAME gets dyed too — strong dye TINTS "
               "THE ENTIRE BACKDROP.",
               _W("le", "danger",
                  "Ở 0: nền mờ ~0.017 của bộ phân vùng phủ khắp khung cũng ăn màu — nhuộm mạnh "
                  "làm ám màu cả phông.",
                  "At 0 the segmenter's ~0.017 floor across the whole frame takes colour too — "
                  "strong dye tints the entire backdrop.", 0.0)),
            _D("makeup_hair_feather",
               "Biên mask tóc mềm hơn, chuyển ra phông êm hơn; nới quá là PHÁ LẠI công của bước "
               "bám cạnh (đo được: mức bám cạnh 0.556–0.703 đã được kéo lên 0.791–0.971) và màu "
               "nhuộm loang ra ngoài mái.",
               "A softer hair-mask edge blends into the backdrop more gently; too wide and it "
               "UNDOES the edge-aware pass (measured: adherence lifted from 0.556–0.703 to "
               "0.791–0.971), letting the dye bleed past the hair.",
               "Biên bám sát sợi thật; sắc quá thì thấy được ranh giới giữa phần nhuộm và phần "
               "không nhuộm ở rìa mái.",
               "The edge hugs the real strands; too crisp and the boundary between dyed and "
               "undyed shows at the hair's rim."),
            _D("makeup_hair_shade_gain",
               "Thuốc nhuộm bám khối tóc mạnh hơn — sợi có chiều; nhưng dải sáng-tối của MÁI TÓC "
               "rộng gấp nhiều lần của ĐÔI MÔI, nên đẩy cao là vùng bóng vượt trần và vùng bắt "
               "sáng bạc về gần xám.",
               "The dye follows the hair's form harder — strands get dimension; but a HEAD OF "
               "HAIR spans a far wider light-to-dark range than a pair of LIPS, so pushed high "
               "the shadows exceed the ceiling and the highlights wash out toward grey.",
               "Thuốc nhuộm phủ đều hơn; về 0 là mái tóc thành MỘT MẢNG MÀU DÁN, mất hết ánh "
               "sáng viền và bóng đổ — đây là núm mạnh tay nhất của cả nhóm Trang điểm.",
               "Flatter dye coverage; at 0 the hair becomes A PASTED PATCH OF COLOUR with no rim "
               "light and no shadow left — this is the strongest knob in the whole Makeup group.",
               _W("le", "warn",
                  "Ở 0: nhuộm phủ đều tăm tắp — mái tóc đọc ra là một mảng màu dán.",
                  "At 0 the dye covers perfectly flat — the hair reads as a pasted colour patch.",
                  0.0)),
            _D("makeup_hair_shade_lo",
               "Sợi bắt sáng giữ được nhiều màu nhuộm hơn — mái tóc đều màu; sát 1.0 là bỏ hẳn "
               "phần làm nhạt ở chỗ bắt sáng, và ánh sáng viền trên tóc bị phủ màu kín.",
               "Highlighted strands keep more dye — more even colour; near 1.0 the lightening at "
               "highlights is gone and the rim light on the hair is painted over.",
               "Sợi bắt sáng nhạt màu, giữ được ánh sáng viền tự nhiên; hạ quá thì đỉnh sáng gần "
               "như không ăn màu và mái tóc trông loang lổ.",
               "Highlighted strands take less dye and keep their natural rim light; too low and "
               "the peaks barely take colour, leaving the hair patchy."),
            _D("makeup_hair_shade_hi",
               "Vùng tóc trầm nhận màu đậm hơn — mái tóc sâu và dày; đẩy cao thì vùng bóng đổ về "
               "đen bệt và mất chi tiết sợi.",
               "The darkest hair takes deeper colour — rich, thick-looking hair; pushed high the "
               "shadows collapse to flat black and strand detail is lost.",
               "Vùng bóng không được đậm thêm; ở 1.0 là bỏ hẳn phần làm đậm trong bóng và màu "
               "nhuộm mỏng đi ở đúng chỗ đáng dày nhất.",
               "Shadows get no extra depth; at 1.0 the deepening is gone entirely and the dye "
               "thins out exactly where it should be richest."),

            # ═══ ĐỢT 4 · 17 NÚM CỦA BỐN NHÓM VỪA CÓ THUẬT TOÁN ═════════════════════════
            # Má hồng · Phấn mắt · Chân mày · Khối có sắc. Bốn nhóm này đã có thanh trượt
            # và có preset từ 31/07 mà engine KHÔNG VẼ GÌ; 17 núm dưới đây là phần engine
            # của chúng, ra đời cùng lúc với thuật toán chứ không phải nâng cấp từ hằng số.

            # ── Má hồng ────────────────────────────────────────────────────────────────
            _D("makeup_blush_max",
               "Má hồng ăn đậm hơn ở mức kéo hết cỡ — hợp ảnh cưới, ảnh kỷ yếu; quá tay thì "
               "hai gò má đọc ra là hai MẢNG PHẤN dán chứ không phải da ửng hồng.",
               "Blush bites harder at full slider — right for weddings and yearbook work; "
               "overdone, the cheeks read as two PATCHES OF POWDER rather than flushed skin.",
               "Má hồng trong hơn, gần như chỉ gợi ý; hạ quá thì kéo hết thanh vẫn không thấy "
               "khác gì và người dùng kết luận núm hỏng.",
               "More translucent blush, barely a hint; too low and pulling the slider all the "
               "way changes nothing visible — the user concludes the knob is broken."),
            _D("makeup_blush_keep_l",
               "Má hồng giữ nguyên độ sáng của da, chỉ đổi sắc — mặt tươi, không bị dìm; sát "
               "1.0 thì kênh đỏ bị đẩy quá và vùng bắt sáng trên gò má có thể CHÁY TRẮNG.",
               "Blush keeps the skin's brightness and only shifts hue — a fresh face that is "
               "never dimmed; near 1.0 the red channel is pushed too far and cheek highlights "
               "can CLIP TO WHITE.",
               "Má hồng trầm xuống như phấn bột dày, gò má có chiều sâu hơn; về 0 thì cả vùng "
               "má tối đi thấy rõ và nửa mặt trông như thiếu sáng.",
               "The blush sinks like a thick powder and the cheekbone gains depth; at 0 the "
               "whole cheek visibly darkens and half the face looks underlit."),
            _D("makeup_blush_rise",
               "Phấn dồn lên ĐỈNH GÒ MÁ — dáng trang điểm hiện đại, mặt trông nâng lên; đẩy "
               "hết thì phấn sát bờ mi dưới và dễ lẫn với quầng thâm.",
               "The powder gathers on the CHEEKBONE — the modern placement, lifting the face; "
               "pushed to the end it sits against the lower lash line and can read as "
               "under-eye shadow.",
               "Phấn hạ xuống giữa má, phủ đều cả gò má lẫn phần dưới — dáng cổ điển; về 0 là "
               "phủ kín cả má tới sát mép môi, kiểu trang điểm sân khấu.",
               "The powder drops to mid-cheek, covering the whole cheek evenly — the classic "
               "placement; at 0 it covers all the way down to the lip line, a stage look."),
            _D("makeup_blush_spread",
               "Phấn loang rộng, chuyển cực êm — an toàn nhất cho ảnh in khổ lớn; rộng quá thì "
               "cả má một màu và núm nâng-lên-gò-má mất tác dụng.",
               "The powder spreads wide with an extremely soft transition — the safest choice "
               "for large prints; too wide and the whole cheek is one tone, making the "
               "cheekbone-lift knob pointless.",
               "Phấn thu vào một vệt hẹp bám đúng gò má — dáng contour hơn là dáng ửng hồng; "
               "hẹp quá thì thành một vệt màu rõ đường đi.",
               "The powder pulls into a narrow sweep hugging the cheekbone — closer to contour "
               "than to a flush; too narrow and it becomes a stroke with a visible path."),
            _D("makeup_blush_spread_u",
               "Đốm phấn loang rộng theo chiều ngang, tới gần cánh mũi và mép ngoài má — về 2.0 "
               "gần như là bản 02/08 (phấn dừng ở mép vùng má chứ không tan).",
               "The patch spreads wide horizontally, toward the nostril and the outer cheek — at "
               "2.0 it is nearly the 02/08 build (powder stops at the region edge instead of "
               "fading).",
               "Phấn tụ thành một đốm tròn trên táo má, tan về mọi phía — dáng má hồng búp bê; "
               "hẹp quá thì thành hai chấm.",
               "The powder gathers into a round dot on the apple, fading in every direction — "
               "the doll-cheek look; too narrow and it becomes two dots."),

            # ── Phấn mắt ───────────────────────────────────────────────────────────────
            _D("makeup_lid_max",
               "Phấn mắt ăn đậm hơn ở mức kéo hết cỡ — hợp ảnh dạ tiệc; sát 1.0 là nhân thẳng "
               "màu vào da, nếp mí biến mất dưới một mảng màu phẳng.",
               "Eyeshadow bites harder at full slider — right for evening looks; near 1.0 the "
               "colour multiplies in raw and the lid crease vanishes under a flat wash.",
               "Phấn mắt trong, chỉ gợi một tầng bóng nhẹ; hạ quá thì kéo hết thanh vẫn không "
               "ra được look trang điểm nào.",
               "Translucent shadow, only a hint of depth; too low and the slider cannot reach "
               "any made-up look at all."),
            _D("makeup_lid_reach",
               "Phấn tán CAO lên phía chân mày — look mắt khói; nhưng trần thật vẫn là mép dưới "
               "hàng mày của chính người đó, nên quá một mức là núm không còn tác dụng.",
               "The shadow blends HIGHER toward the brow — a smoky look; but the real ceiling "
               "is that person's own lower brow edge, so past a point the knob stops doing "
               "anything.",
               "Phấn chỉ bám sát bờ mi — look 'không trang điểm', tự nhiên nhất cho ảnh chân "
               "dung công sở; hẹp quá thì phấn lẫn hẳn vào hàng mi và gần như không thấy.",
               "The shadow hugs the lash line — the most natural, no-makeup look for corporate "
               "portraits; too narrow and it merges into the lashes and all but disappears."),
            _D("makeup_lid_wing",
               "Đuôi mắt dày hơn hẳn khoé trong — dáng 'mắt mèo', mắt trông dài và hếch lên; "
               "quá tay thì thành một vệt kéo dài ra thái dương.",
               "The outer corner is far thicker than the inner — a cat-eye shape that "
               "lengthens and lifts the eye; overdone it becomes a streak running to the "
               "temple.",
               "Dải phấn đều từ khoé trong tới đuôi — về 0 là hình một MIẾNG BĂNG DÁN đặt trên "
               "mí, vì không ai đánh phấn đều như thế.",
               "The band is even from inner to outer corner — at 0 it has the shape of a "
               "STICKING PLASTER laid on the lid, because nobody shades an eye evenly."),
            _D("makeup_lid_feather",
               "Phấn tan mềm hơn, không còn thấy chỗ nào là mép — điều kiện để phấn mắt không "
               "lộ; nới quá thì phấn nhạt hẳn vì cùng lượng màu bị trải trên một dải rộng hơn.",
               "The shadow fades more softly with no edge anywhere — the condition for "
               "eyeshadow not to show; widened too far it goes pale, the same pigment spread "
               "over a wider band.",
               "Phấn có biên rõ hơn, màu dồn lại đậm; sắc quá thì thấy được ĐƯỜNG VIỀN của dải "
               "phấn, và một đường viền trên mí là dấu hiệu ảnh bị vẽ.",
               "The shadow has a firmer edge and richer colour; too crisp and the band's "
               "OUTLINE becomes visible, and an outline on the lid is the mark of a painted "
               "photo."),

            # ── Chân mày ───────────────────────────────────────────────────────────────
            _D("makeup_brow_feather",
               "Màu mày tan xa hơn ra vùng da quanh hàng mày — nhuộm đậm tới đâu cũng không "
               "thấy một đường cắt nào; rộng quá thì màu lem lên trán và mí trên thành một "
               "quầng mờ.",
               "The brow tint fades further into the skin around the brow — no cut line shows "
               "however hard you tint; too wide and the colour smudges onto the forehead and "
               "upper lid as a faint halo.",
               "Biên mày gọn lại, màu dồn trong hàng mày — mày sắc nét hơn ở ảnh cận; hẹp quá "
               "thì nhuộm đậm lộ ĐƯỜNG VIỀN quanh mày, đúng dấu vết 'vẽ lên ảnh'.",
               "The brow edge tightens and the colour stays inside the brow — crisper brows in "
               "close-ups; too narrow and heavy tinting shows an OUTLINE around the brow, the "
               "exact mark of a painted-on photo."),
            _D("makeup_brow_dark",
               "Mày đậm hơn hẳn ở cùng mức thanh trượt — hợp ảnh chân dung cần nét mặt mạnh; "
               "quá cao thì sợi mày đổ về ĐEN BỆT và cả hàng mày thành một vệt.",
               "Brows go noticeably darker at the same slider value — right for portraits "
               "needing strong features; too high and the strands collapse to FLAT BLACK and "
               "the brow becomes one smear.",
               "Mày chỉ đậm nhẹ, giữ đúng sắc gốc — an toàn cho ảnh trẻ em và ảnh hồ sơ; hạ "
               "quá thì kéo hết thanh vẫn gần như không thấy khác.",
               "Only a light deepening that keeps the natural tone — safe for children and ID "
               "work; too low and the full slider is nearly indistinguishable from zero."),
            _D("makeup_brow_span",
               "Cả bóng nhạt quanh mỗi sợi cũng ăn màu — mày dày dặn hơn, lấp được chỗ thưa; "
               "rộng quá thì sợi và da giữa sợi nhoè vào nhau và mày thành một MẢNG.",
               "The soft shadow around each strand takes colour too — fuller brows that fill "
               "sparse patches; too wide and strands blur into the skin between them, turning "
               "the brow into a PATCH.",
               "Chỉ đúng lõi sợi ăn màu — mày ra sợi rất rõ, hợp cận cảnh; hẹp quá thì mày thưa "
               "nhìn còn thưa hơn vì chỉ vài sợi đậm nhất được nhấn.",
               "Only strand cores take colour — very crisp strand definition for close-ups; too "
               "narrow and sparse brows look sparser still, as only the darkest few are "
               "picked up."),
            _D("makeup_brow_gamma_hi",
               "Ở mức kéo NHẸ chỉ những sợi đậm nhất ăn màu — đúng động tác dặm nhẹ bằng chì, "
               "nấc đầu của thanh trượt rất an toàn; quá cao thì nửa dưới của thanh gần như "
               "không làm gì.",
               "At LIGHT settings only the deepest strands take colour — the motion of a light "
               "pencil touch-up, making the first notches very safe; too high and the bottom "
               "half of the slider does almost nothing.",
               "Ngay ở nấc đầu tiên da giữa sợi đã ăn màu — mày dày lên nhanh; về 1.0 là mất "
               "hẳn dáng sợi ngay từ mức 20, đúng lỗi 'hai con sâu'.",
               "Even the first notch puts colour on the skin between strands — brows thicken "
               "fast; at 1.0 the strand look is gone by slider 20, exactly the "
               "'two-caterpillars' fault."),
            _D("makeup_brow_gamma_lo",
               "Kéo hết cỡ vẫn giữ chọn lọc theo sợi — mày đậm mà không bao giờ bệt; bằng hoặc "
               "cao hơn núm chọn-lọc-khi-nhẹ thì NỬA TRÊN của thanh chỉ còn làm đậm, không còn "
               "làm đầy, và mày thưa mãi thưa.",
               "Even at full strength the selectivity holds — dark brows that never go solid; "
               "at or above the light-setting knob the TOP HALF of the slider only deepens and "
               "never fills, so sparse brows stay sparse.",
               "Kéo hết cỡ thì da giữa sợi cũng ăn màu và mày được LẤP ĐẦY — đúng cây chì tô "
               "mạnh; hạ quá thì mức 100 thành một mảng kín, mất hết sợi.",
               "At full strength the skin between strands takes colour and the brow FILLS IN — "
               "a pencil pressed hard; too low and slider 100 becomes a solid block with no "
               "strands left."),
            _D("makeup_brow_tint",
               "Sợi mày mang đúng sắc đã chọn — dùng khi cố ý đổi mày đen sang nâu cho hợp màu "
               "tóc; quá cao thì mày đổi sắc rõ trong khi tóc vẫn màu cũ, và hai thứ đá nhau.",
               "The strands take exactly the chosen hue — for deliberately taking black brows "
               "to brown to match the hair; too high and the brows shift visibly while the "
               "hair does not, and the two fight.",
               "Chỉ làm đậm, giữ nguyên sắc mày gốc — an toàn tuyệt đối và là lựa chọn đúng cho "
               "ảnh chân dung nghiêm túc; về 0 thì bảng màu chân mày thành đồ trang trí.",
               "Darkening only, keeping the brow's own hue — perfectly safe and the right "
               "answer for a straight portrait; at 0 the brow colour swatches become "
               "decorative."),

            # ── Khối có sắc (Bắt sáng + Tạo khối của tab Makeup) ───────────────────────
            _D("makeup_sculpt_hl_gain",
               "Chỗ bắt sáng nâng lên mạnh hơn ở cùng mức thanh — sống mũi cao rõ, mặt mở ra; "
               "quá tay thì vùng T bóng như đổ dầu, và trần cứng sẽ cắt phẳng đỉnh sáng.",
               "Highlights lift harder at the same slider value — a clearly raised nose bridge "
               "and an opened-up face; overdone the T-zone looks oily, and the hard cap will "
               "flatten the peaks.",
               "Bắt sáng nhẹ nhàng, gần như chỉ gợi ý khối; hạ quá thì kéo hết thanh vẫn không "
               "thấy sống mũi nhấc lên chút nào.",
               "A gentle highlight that barely suggests form; too low and the full slider never "
               "lifts the nose bridge at all."),
            _D("makeup_sculpt_ct_gain",
               "Bóng ăn sâu hơn ở cùng mức thanh — mặt thon và gọn rõ rệt; quá tay thì viền hàm "
               "thành một VỆT TỐI có đường đi, dấu hiệu kinh điển của contour hỏng.",
               "Shadows bite deeper at the same slider value — a markedly slimmer, tighter "
               "face; overdone the jawline becomes a DARK STREAK with a visible path, the "
               "classic sign of failed contouring.",
               "Bóng nhạt, chỉ đủ gợi cạnh hàm; hạ quá thì thanh tạo khối gần như không đổi gì "
               "và người dùng đi tìm lỗi ở chỗ khác.",
               "A faint shadow that only hints at the jaw edge; too low and the contour slider "
               "changes almost nothing, sending the user hunting elsewhere for the fault."),
            _D("makeup_sculpt_max_l",
               "Cho phép khối của tab Makeup mạnh hơn trước khi bị chặn — hợp ảnh thời trang "
               "cần nét gãy; quá 8 L* là mắt người đọc ra ngay 'mặt này ĐƯỢC VẼ LÊN'.",
               "Lets the Makeup tab's sculpting go further before the guard rail — suited to "
               "fashion work with hard planes; past 8 L* the eye instantly reads 'this face "
               "was PAINTED'.",
               "Rào chắn siết lại, khối không bao giờ vượt một mức rất an toàn; hạ quá thì đỉnh "
               "sáng và đáy bóng bị CẮT PHẲNG thành mảng, và mảng phẳng còn lộ hơn khối mạnh.",
               "The guard rail tightens and the sculpting never passes a very safe level; too "
               "low and both the lit peaks and the shadow cores get CLIPPED FLAT, and a flat "
               "patch shows more than strong form."),
            _D("makeup_sculpt_tint",
               "Chỗ sáng ngả rõ theo màu phấn bắt sáng, chỗ tối ngả rõ theo màu bóng — khối có "
               "sắc như trang điểm thật; quá cao thì gò má vàng khè và viền hàm xám xanh, đọc "
               "ra là hai VỆT MÀU chứ không phải ánh sáng.",
               "Lit areas clearly take the highlighter's hue and shadows the contour's — "
               "coloured form like real makeup; too high and the cheekbones go yellow and the "
               "jawline grey-blue, reading as two SMEARS OF COLOUR rather than as light.",
               "Khối thuần sáng-tối, không mang sắc nào; về 0 là hai bảng màu Bắt sáng và Tạo "
               "khối trở thành ĐỒ TRANG TRÍ — đổi swatch không đổi một pixel nào.",
               "Pure light and shade with no hue; at 0 the Highlighter and Contour colour "
               "swatches become DECORATIVE — changing a swatch changes not a single pixel.",
               _W("le", "warn",
                  "Ở 0: đổi màu bắt sáng / tạo khối KHÔNG đổi một pixel nào.",
                  "At 0, changing the highlighter or contour colour changes nothing at all.",
                  0.0)),

            # ═══ 05/09 · 5 NÚM KẺ MẮT — nhóm thứ mười, ra đời cùng thuật toán ════════════
            _D("makeup_liner_max",
               "Nét kẻ đặc hơn ở mức thanh kéo hết; 1.0 là mực phủ 100 % — nét vẽ bằng bút bi, "
               "không còn chút chuyển sáng nào dọc bờ mi.",
               "A more solid line at full slider; 1.0 is 100 % ink — a ballpoint stroke with no "
               "shading left along the lash line.",
               "Nét trong hơn, bờ mi thật còn thấy qua; thấp quá thì kéo hết thanh vẫn chỉ như "
               "chì kẻ nhạt.",
               "A sheerer line with the real lash line showing through; too low and the full "
               "slider is still only a faint pencil."),
            _D("makeup_liner_width",
               "Nét dày hơn ở đuôi — look đậm, mắt to hơn; dày quá thì thành dải phấn thứ hai "
               "chồng lên phấn mắt và mí trông nặng.",
               "A thicker tail — a bolder look, a bigger-reading eye; too thick and it becomes a "
               "second band stacked on the eyeshadow, and the lid looks heavy.",
               "Nét mảnh — kiểu kẻ tự nhiên; ở khổ duyệt 900 px dưới 0.012 IPD nét chỉ còn một "
               "pixel và gần như biến mất.",
               "A fine line — the natural style; at the 900 px preview below 0.012 IPD it is a "
               "single pixel and all but vanishes.",
               _W("lt", "warn",
                  "Dưới 0.012 IPD nét chỉ còn ~1 px ở khổ duyệt: thanh kẻ mắt trông như câm "
                  "trong lúc kéo dù bản xuất vẫn có nét.",
                  "Below 0.012 IPD the line is ~1 px at preview size: the slider looks mute while "
                  "dragging even though the export still carries the line.", 0.012)),
            _D("makeup_liner_taper",
               "Khoé trong dày gần bằng đuôi — nét đều; 1.0 là một cái vạch dán, không ai kẻ "
               "mắt đều tăm tắp.",
               "The inner corner is nearly as thick as the tail — an even line; 1.0 is a "
               "stuck-on stripe, nobody lines an eye perfectly evenly.",
               "Nét mảnh dần về khoé trong — đúng đường đi của cây kẻ thật; thấp quá thì nửa "
               "trong của mí gần như không có nét.",
               "The line tapers toward the inner corner — the way a real pencil travels; too low "
               "and the inner half of the lid has almost no line."),
            _D("makeup_liner_wing",
               "Thanh «Đuôi mắt» = 100 cho đuôi dài hơn — cat-eye rõ; dài quá thì đuôi chạm gò má "
               "hay đuôi mày, và ở mặt nghiêng đuôi bên xa ống kính bay ra ngoài mặt.",
               "Wing 100 gives a longer flick — a clearer cat-eye; too long and it touches the "
               "cheekbone or brow tail, and on a turned face the far wing leaves the face.",
               "Đuôi ngắn ở mọi nấc; ngắn quá thì thanh «Đuôi mắt» gần như không thấy khác.",
               "A short flick at every notch; too short and the Wing slider barely reads."),
            _D("makeup_liner_feather",
               "Mép TRÊN của nét và đuôi mềm hơn, tan vào phấn mắt; mềm quá thì một nét mỏng bị "
               "feather nuốt gần hết — nét nhạt hẳn dù thanh kéo cao.",
               "The TOP edge and the wing soften and melt into the eyeshadow; too soft and a "
               "thin line is mostly eaten by the feather — faint despite a high slider.",
               "Nét sắc cạnh cả hai mép — kiểu gel liner; sắc quá thì răng cưa của đa giác "
               "16 đỉnh lộ ở mép trên khi phóng to.",
               "Crisp on both edges — the gel-liner style; too crisp and the 16-vertex polygon's "
               "jaggies show on the top edge when zoomed in."),

            # ── Mắt: cửa che chắn của tóc (MK-03/G1, 18/09) ───────────────────────────
            _D("makeup_lid_occlude",
               "Lọn tóc rủ qua mí được CHỪA RA hoàn toàn — phấn và nét kẻ dừng ở mép sợi tóc; "
               "nếu segmenter nhận nhầm một mảng mí tối thành tóc thì chỗ đó mất phấn.",
               "A lock of hair falling over the lid is left ALONE entirely — shadow and line stop "
               "at the strand's edge; if the segmenter mistakes a dark patch of lid for hair, "
               "that patch loses its shadow.",
               "Tóc rủ qua mí vẫn bị nhuộm và bị kẻ xuyên qua (đường cũ) — về 0 là TẮT hẳn cửa "
               "này, dùng để so A/B chứ không phải để dùng thường.",
               "Hair over the lid still gets tinted and inked through (the old path) — 0 turns "
               "the gate off completely, for A/B comparison rather than everyday use."),

            # ── Mắt: lòng trắng + độ sáng (MK-03, 18/09) ──────────────────────────────
            _D("makeup_eye_white_chroma",
               "Kéo hết thanh thì lòng trắng sạch ố rõ — cao quá là mắt mất sắc ngà, đọc ra như "
               "dán hai miếng giấy trắng.",
               "Full slider clears the cast noticeably — too high and the sclera loses its ivory, "
               "reading like two pieces of white paper.",
               "Kéo hết thanh vẫn còn ố — kín đáo, nhưng mắt vàng nặng không sạch hẳn.",
               "Full slider still leaves some cast — discreet, but heavily yellowed eyes are not "
               "fully cleared."),
            _D("makeup_eye_white_l",
               "Lòng trắng bật sáng hơn ở mức kéo hết — quá tay là lòng trắng sáng hơn cả chỗ "
               "sáng nhất của da, dấu hiệu ảnh sửa ai cũng nhận ra.",
               "Brighter sclera at full slider — overdone, the white outshines the brightest skin, "
               "the edit everyone recognises.",
               "Thanh «Làm sáng lòng trắng» chỉ khử ố, gần như không nâng sáng — an toàn nhất; "
               "về 0 là tắt hẳn phần nâng sáng của thanh ấy.",
               "The Eye White slider only clears the cast and barely lifts — the safest setting; "
               "0 disables that slider's brightening entirely."),
            _D("makeup_eye_bright_l",
               "Mắt mở bừng hơn ở mức kéo hết — quá ~10 thì mống nhạt màu mất sắc, mắt trông "
               "như chụp thiếu nét.",
               "A more open, lifted eye at full slider — beyond ~10 a pale iris loses colour and "
               "the eye looks softly focused.",
               "Chỉ sáng lên rất nhẹ dù kéo hết; về 0 là thanh «Độ sáng mắt» câm.",
               "Only a faint lift even at full slider; 0 mutes the Eye Brightness slider."),
            _D("makeup_eye_min_area",
               "Chỉ làm khi lòng trắng lộ đủ rộng — mắt nhắm và mặt quá nhỏ bị bỏ qua hoàn toàn "
               "(bốn thanh mắt không đổi gì trên ảnh đó). Mắt nheo/bị che thì cửa này không bắt "
               "được: xem `makeup_eye_sclera_floor`.",
               "Acts only when the sclera shows widely enough — closed eyes and very small faces "
               "are skipped entirely (the four eye sliders change nothing on that photo). A "
               "squinting or occluded eye is not caught here: see `makeup_eye_sclera_floor`.",
               "Làm cả khi lòng trắng chỉ hé vài pixel — dễ thành làm sáng khe mi thay vì mắt.",
               "Acts even on a few visible pixels — prone to brightening the lid slit rather than "
               "the eye."),
            _D("makeup_eye_sclera_floor",
               "Chỉ làm khi khe mắt sáng đúng như một mặt trắng dưới ánh sáng của khuôn mặt đó — "
               "mắt nheo, mắt bị tóc/vật che bị bỏ qua hoàn toàn; nâng quá cao thì mắt mở nằm "
               "trong bóng cũng bị bỏ qua.",
               "Acts only when the eye aperture is as bright as a white surface under that face's "
               "own light — squinting eyes and eyes behind hair or an object are skipped "
               "entirely; set too high, an open eye in shadow is skipped as well.",
               "Nhận cả khe mắt tối làm lòng trắng — về 0 là TẮT cửa, quay lại bản chỉ so tương "
               "đối: mắt nheo bị làm sáng ngay trong khe mí (đo ffhq_16694: Δ đỉnh 14.75/255).",
               "Accepts a dark aperture as sclera — 0 turns the gate OFF, back to the purely "
               "relative version: a squinting eye gets brightened right inside the lid slit "
               "(measured on ffhq_16694: peak Δ 14.75/255)."),
        ),
        subgroups=("Makeup",),
    ),

    # ─── 11/23 · lighting_engine · Ánh sáng · 4 engine · 5 núm ─────────────────────────────────
    #
    # VÌ SAO NHÓM NÀY TỪNG PARTIAL, VÀ HAI VIỆC ĐÃ LÀM:
    #   (a) Câu tự khai của chính mô tả cũ: «ngọn đèn CÓ SẴN trong ảnh thì không dời được». Nay
    #       `relight.lam_diu_den_co_san` san phần sáng-tối có hướng của đèn cũ ở tần số thấp (khớp
    #       Lambert trên pháp tuyến từ chiều sâu, nhân theo tỉ lệ) — kéo cùng «Cường độ đèn» là dời
    #       được đèn. Số đo `test_relight` bài 8–9 ghi ngay trong ghi chú engine bên dưới.
    #   (b) Nặng hơn (a) và không ai khai: năm thanh «Ánh sáng 3D» của tab Chỉnh chân dung CÂM từ
    #       04/09 tới 05/09 — nhóm `light` vắng mặt trong `PARAM_GROUPS`/`TEMPLATE` phía app nên
    #       `toPlainParams` rụng nó, engine chưa từng nhận một giá trị. `check:relight` xanh suốt vì
    #       chỉ đo engine. Đã nối dây (`app/src/lib/types.ts`), gate `check:retouch` §RT-LIGHT canh.
    #   Kèm: bốn hằng `relight` lên núm (`light_*`, nhóm tuning «Ánh sáng 3D» mà `subgroups` ở đây
    #   đã nhắc tên từ 04/09 mà không có núm nào).
    EngineGroup(
        id="lighting_engine",
        title_vi="Ánh sáng", title_en="Lighting Engine",
        desc_vi="Ánh sáng khối 2D (làm đều mảng loang, đắp khối theo đường nét) và ánh sáng 3D "
                "theo khối thật của chủ thể — chiều sâu do model ước lượng, pháp tuyến suy từ "
                "chiều sâu bằng gradient. Ba việc 3D: THÊM một ngọn đèn ảo có hướng · LÀM DỊU đèn "
                "có sẵn (san phần sáng-tối có hướng mà đèn của buổi chụp để lại, khớp mô hình "
                "Lambert trên da rồi nhân theo tỉ lệ) · KHỬ bóng đổ trên da. Dịu đèn cũ rồi thêm "
                "đèn mới là dời được đèn — trong giới hạn tần số thấp: bóng đổ biên cứng và điểm "
                "loá không tách được, và không có phép tách albedo đầy đủ nào ở đây.",
        desc_en="2D shaping (evening blotches, sculpting along contours) plus 3D lighting on the "
                "subject's real form — depth from a model, normals derived from depth by "
                "gradient. Three 3D passes: ADD one directional virtual lamp · FADE the existing "
                "light (flatten the directional shading the shoot's key light left, by fitting a "
                "Lambert model on skin and multiplying in proportion) · REMOVE cast shadows on "
                "skin. Fading the old light and adding a new one moves the light — within the "
                "low-frequency limit: hard-edged cast shadows and specular hot-spots are not "
                "separated, and there is no full albedo decomposition here.",
        status=ACTIVE,
        engines=(EngineRef(name="Sáng-tối khối", module="retouch/dodgeburn.py", status=ACTIVE,
                           license="thuật toán thuần"),
                 EngineRef(name="Dựng lại ánh sáng", module="retouch/relight.py", status=ACTIVE,
                           license="thuật toán thuần",
                           note_vi="Đèn ảo có hướng, tô theo N·L rồi pha ở không gian độ sáng "
                                   "(giữ nguyên sắc độ, kẹp mềm nên không cháy). Chỉ rọi lên "
                                   "chủ thể — phông phẳng không có khối để mà rọi.",
                           note_en="A directional virtual lamp shaded by N·L and blended in "
                                   "luminance space (hue untouched, soft-clipped so nothing "
                                   "blows out). Subject only — a flat backdrop has no form."),
                 EngineRef(name="Làm dịu đèn có sẵn", module="retouch/relight.py", status=ACTIVE,
                           license="thuật toán thuần",
                           note_vi="Khớp L ≈ c₀ + c⃗·N trên độ sáng TRƠN của da (cùng bốn hệ số "
                                   "với khử bóng đổ), rồi đưa phần c⃗·N về mức trung bình của nó "
                                   "bằng một hệ số NHÂN trên chủ thể — kết cấu đi qua theo tỉ lệ, "
                                   "sắc độ bất biến. Số đo 05/09 trên ffhq 02929 (nắng gắt một "
                                   "bên): xem `check:relight` bài 8–9 — độ có hướng của đèn và "
                                   "lệch sáng hai bên mặt đều giảm, và san rồi rọi đèn từ phía đối "
                                   "diện thì dấu lệch đảo hẳn. Không san bóng biên cứng, không "
                                   "đụng điểm loá, không đụng phông.",
                           note_en="Fits L ≈ c₀ + c⃗·N on the SMOOTH skin luminance (the same "
                                   "four coefficients as cast-shadow removal), then brings the "
                                   "c⃗·N part to its mean with a MULTIPLY over the subject — "
                                   "texture passes through in proportion, hue is invariant. "
                                   "Measured 05/09 on ffhq 02929 (hard one-sided sun): see "
                                   "`check:relight` cases 8–9 — the light's directionality and "
                                   "the left/right face gap both drop, and fading then relighting "
                                   "from the opposite side flips the gap's sign. Hard-edged "
                                   "shadows, speculars and the backdrop are left alone."),
                 EngineRef(name="Depth Anything V2 Small", module="retouch/relight.py",
                           status=ACTIVE, license="Apache-2.0",
                           note_vi="Model chiều sâu dùng chung cho cả hai núm ánh sáng. Nằm ở "
                                   "kho chung /Users/Shared/AI_LIBRARY/SKY_Engine/DEPTH (99 MB), "
                                   "tải qua Trung tâm cấu hình — KHÔNG đi theo bản cài. Bản "
                                   "Base/Large của cùng nhà là CC-BY-NC (cấm thương mại) nên "
                                   "không được dùng; chỉ bản Small sạch giấy tờ. CoreML CHẬM hơn "
                                   "CPU 4,1 lần ở model này (107 mảnh/823 node) ⇒ mặc định CPU.",
                           note_en="Shared depth model for both lighting knobs. Lives in the "
                                   "common store /Users/Shared/AI_LIBRARY/SKY_Engine/DEPTH "
                                   "(99 MB), downloaded from the Config Hub — it does not ship "
                                   "with the installer. The Base/Large siblings are CC-BY-NC "
                                   "(non-commercial) and must not be used; only Small is clean. "
                                   "CoreML is 4.1× SLOWER than CPU here (107 partitions of 823 "
                                   "nodes), so CPU is the default.")),
        # Năm núm `light_*` (05/09): bốn hằng của `relight.py` + bán kính trường sáng lên
        # `EngineTuning`, nhóm «Ánh sáng 3D». Mặc định trùng hằng số, `relight._knob` đọc.
        params=(
            _D("light_noi_khoi",
               "Khối nổi rõ hơn nên đèn ảo ra hướng rõ hơn và phép san đèn cũ đọc được nhiều "
               "khối hơn; quá tay thì hốc mắt, cánh mũi đen kịt và biên tóc, gọng kính thành "
               "khối giả — mặt đọc ra là mặt nạ thạch cao.",
               "More relief, so the virtual lamp reads more directional and the fade pass sees "
               "more form; too far and eye sockets and nostrils go black while hair edges and "
               "glasses become false form — the face reads as a plaster mask.",
               "Khối phẳng dần, đèn từ trái với đèn từ phải cho hai ảnh gần trùng nhau — đúng "
               "cái núm câm mà bảng đo 04/09 bắt được ở 0,15.",
               "Form flattens out; a lamp from the left and one from the right give nearly the "
               "same image — the mute knob the 04/09 table caught at 0.15.",
               _W("gt", "warn",
                  "Trên 1,0 lỗi của bản đồ chiều sâu (biên tóc, gọng kính) bị khuếch đại thành "
                  "khối giả; tới 1,6 hốc mắt đen kịt.",
                  "Above 1.0 depth-map errors (hair edge, glasses) are amplified into false "
                  "form; by 1.6 the eye sockets go black.", 1.0)),
            _D("light_mem_toi_da",
               "Mọi nấc của thanh «Độ mềm của đèn» mềm hơn — softbox to hơn; nới quá thì ngay "
               "nấc thấp cũng không còn đèn cứng, thanh mất nửa dưới.",
               "Every notch of Light Softness gets softer — a bigger softbox; too wide and even "
               "the low notches no longer give a hard lamp, the slider loses its lower half.",
               "Đèn cứng hơn ở mọi nấc; siết quá thì kéo hết 100 vẫn còn thấy mép sáng-tối gắt.",
               "Harder at every notch; too tight and even 100 still shows a crisp light edge."),
            _D("light_cuong_toi_da",
               "Thanh «Cường độ đèn» = 100 rọi mạnh hơn; quá cao thì kẹp mềm nuốt hết và nửa "
               "trên của thanh hoá câm — đèn không sáng thêm, chỉ bệt lại.",
               "Relight 100 shines harder; too high and the soft clip swallows it — the upper "
               "half of the slider goes mute, the lamp gets no brighter, only flatter.",
               "Đèn ảo nhẹ tay hơn ở mọi nấc; thấp quá thì kéo hết thanh vẫn chưa thấy đèn.",
               "A gentler lamp at every notch; too low and the full slider still shows no lamp.",
               _W("gt", "warn",
                  "Trên 2,0 phần lớn dải thanh nằm sau kẹp mềm: kéo thêm không sáng thêm.",
                  "Above 2.0 most of the slider sits behind the soft clip: dragging further adds "
                  "no light.", 2.0)),
            _D("light_nang_toi_da",
               "Khử bóng nâng được mảng tối sâu hơn và san đèn phẳng được ca lệch nặng hơn; cao "
               "quá thì vùng bóng kéo lên kèm nhiễu, ảnh đọc ra là «kéo shadow».",
               "Cast-shadow removal lifts deeper patches and the fade pass flattens harsher "
               "lighting; too high and shadows come up with their noise — the photo reads as "
               "\"shadows dragged\".",
               "Cả hai phép dè dặt hơn, bóng sâu và đèn lệch nặng chỉ được sửa một phần.",
               "Both passes hold back; deep shadows and strongly one-sided light are only "
               "partly corrected.",
               _W("ge", "warn",
                  "Từ 2,5 (+1,3 EV) vùng bóng được nhân kèm toàn bộ nhiễu của nó.",
                  "From 2.5 (+1.3 EV) shadow areas are multiplied together with all their "
                  "noise.", 2.5)),
            _D("light_mem_truong",
               "Trường sáng trên da trơn hơn, mô hình đèn bám khối LỚN — ổn định; rộng quá thì "
               "chính cái bóng bị làm mờ vào nền và khử bóng không còn gì để nâng.",
               "A smoother skin light field, the lamp model tracks LARGE form — stable; too wide "
               "and the shadow itself blurs into the base, leaving nothing to lift.",
               "Bám chi tiết nhỏ hơn; hẹp quá thì trường bám theo kết cấu da và phép nâng thành "
               "một bộ lọc mài nhoè.",
               "Follows finer detail; too narrow and the field tracks skin texture, turning the "
               "lift into a smear."),
        ),
        subgroups=("Dodge & Burn", "Ánh sáng 3D"),
    ),

    # ─── 12/23 · shadow_engine · Bóng đổ · 2 engine · 2 núm ────────────────────────────────────
    EngineGroup(
        id="shadow_engine",
        title_vi="Bóng đổ", title_en="Shadow Engine",
        desc_vi="Hai cái bóng, hai bài toán khác hẳn nhau, nay đã có đủ hai engine. Bóng TRÊN DA "
                "khớp một mô hình chiếu sáng theo pháp tuyến (suy từ chiều sâu) rồi chỉ nâng "
                "phần tối mà hình học KHÔNG giải thích được — bóng mũi hắt lên má, tóc mái đổ "
                "xuống trán; nửa mặt tối vì quay khỏi đèn nằm trong mô hình ấy nên KHÔNG bị "
                "đụng, đó là khối chứ không phải bóng đổ. Bóng người trên PHÔNG thì không có "
                "khối để đọc: nó đo xem tấm phông SẼ sáng thế nào nếu không ai đứng chắn, rồi "
                "nhân vùng tối trở lại đúng mức ấy. Một vùng chỉ được gọi là bóng khi qua đủ ba "
                "cổng — cùng sắc với phông, biên nửa tối mềm, và dính người — nên hoa văn in "
                "hay vật sẫm trên phông không bị xoá nhầm.",
        desc_en="Two shadows, two genuinely different problems, and now an engine for each. "
                "Shadows ON SKIN fit a normal-based lighting model (normals from depth) and lift "
                "only the darkness geometry cannot explain — the nose shadow on the cheek, a "
                "fringe across the forehead; the half-face turned away from the key light is "
                "part of that model and is left alone: that is form, not a cast shadow. A body "
                "shadow on the BACKDROP has no form to read, so that engine measures how bright "
                "the backdrop would be with nobody standing in front of it and multiplies the "
                "darkened area back to that level. An area only counts as a shadow once it "
                "passes three gates — backdrop colour, soft penumbra edge, touching the subject "
                "— so a printed pattern or a dark object on the backdrop survives untouched.",
        status=ACTIVE,
        engines=(EngineRef(name="Khử bóng đổ chân dung", module="retouch/relight.py",
                           status=ACTIVE, license="thuật toán thuần",
                           note_vi="Nâng THEO TỈ LỆ trên trường độ sáng trơn (trần ×1,9) nên kết "
                                   "cấu da giữ nguyên. Ba việc nó KHÔNG làm, nói trước: chỗ đã "
                                   "chìm hẳn vào đen không có gì để nhân lên; biên cứng của một "
                                   "cái bóng vẫn còn biên sau khi nâng, chỉ mờ đi; và nó không "
                                   "chạm phông. Số đo 04/09 trên ảnh nắng gắt có bóng thật "
                                   "(ffhq 02929): lệch sáng hai bên mặt 63,8 → 57,5 / 255 (giảm 10,0%) — chạy lại 04/09, số cũ 57,1 sai.",
                           note_en="A PROPORTIONAL lift on a smooth luminance field (capped at "
                                   "×1.9), so skin texture survives. Three things it does not "
                                   "do, said up front: areas already crushed to black have "
                                   "nothing to multiply; a hard shadow edge is still an edge "
                                   "afterwards, only softer; and it never touches the backdrop. "
                                   "Measured 04/09 on a real hard-sun shadow (ffhq 02929): "
                                   "left/right face brightness gap 63.8 → 57.5 of 255 (a 10.0% drop) — re-run 04/09; the earlier 57.1 was wrong."),
                 EngineRef(name="Khử bóng đổ trên phông", module="retouch/backdrop_shadow.py",
                           status=ACTIVE, license="thuật toán thuần (+ LaMa cho nấc hai)",
                           note_vi="Ghi chú cũ ở đây hẹn LaMa; ĐO XONG THÌ ĐỔI, và nói kèm số. "
                                   "Mặt phẳng sáng của phông khớp BẤT ĐỐI XỨNG (bậc 3, pixel "
                                   "trên mặt nặng gấp 19 lần pixel dưới, 6 vòng) — khớp thường "
                                   "bị chính cái bóng kéo tụt, chỉ dựng lại 30–49% độ sâu, bất "
                                   "đối xứng dựng lại 75–97%. Chữa bằng phép NHÂN, vì bóng trên "
                                   "mặt khuếch tán là hiện tượng nhân trên hệ số phản xạ: sắc độ "
                                   "bất biến và HẠT PHIM SỐNG SÓT. Đo 04/09 trên bốn khung thử "
                                   "tổng hợp (bóng −38% trên bốn ảnh studio thật của "
                                   "bench/corpus), sai lệch so ảnh sạch trong mặt nạ, thang 255: "
                                   "chưa xử lý 43,1–47,6 → nâng 10,9–18,6, trong khi LaMa trên "
                                   "CÙNG mặt nạ cho 44,7–52,0, tức không hơn gì và có ca tệ hơn "
                                   "— phông studio là mặt trơn có gradient, LaMa đắp vào một "
                                   "mảng trơn KHÁC mức. LaMa vì thế xuống làm NẤC HAI, chỉ chạm "
                                   "phần đã chìm quá ×2,6 (bóng hơn 3 khẩu: 91,6 → 29,4 chỉ "
                                   "nâng → 28,4 có LaMa). BA VIỆC NÓ KHÔNG LÀM: bóng nhạt dưới "
                                   "10% mức phông không được bắt (dưới đó là gợn của chính mặt "
                                   "đa thức); một dải rộng 1% cạnh dài quanh người được CHỪA cố "
                                   "ý làm lề an toàn, nên bóng sát chân còn viền; và nó không "
                                   "chạy khi đang đổi nền vì cái phông ấy đã bị vứt.",
                           note_en="The old note here promised LaMa; the measurements said "
                                   "otherwise and the numbers are on the record. The backdrop "
                                   "light surface is fitted ASYMMETRICALLY (cubic, points above "
                                   "the surface weighted 19:1, six passes) — a plain fit is "
                                   "dragged down by the shadow itself and recovers only 30–49% "
                                   "of its depth, the asymmetric fit recovers 75–97%. The fix is "
                                   "a MULTIPLY, because a shadow on a diffuse surface is a "
                                   "multiply on reflectance: hue is invariant and THE GRAIN "
                                   "SURVIVES. Measured 04/09 on four synthetic frames (a −38% "
                                   "shadow over four real studio photos from bench/corpus), mean "
                                   "error against the clean original inside the mask, 0–255: "
                                   "43.1–47.6 untouched → 10.9–18.6 lifted, while LaMa on the "
                                   "SAME mask gives 44.7–52.0 — no better, sometimes worse, "
                                   "because a studio backdrop is a smooth gradient and LaMa "
                                   "paints in a different smooth patch. LaMa is therefore the "
                                   "SECOND tier, touching only what has sunk past ×2.6 (a 3-stop "
                                   "shadow: 91.6 → 29.4 lifted → 28.4 with LaMa). THREE THINGS "
                                   "IT DOES NOT DO: shadows shallower than 10% of the backdrop "
                                   "level are not detected (below that is the cubic's own "
                                   "ripple); a band 1% of the long edge around the subject is "
                                   "deliberately skipped as a safety margin, so a shadow at the "
                                   "feet keeps a rim; and it does not run while the background "
                                   "is being replaced, since that backdrop is already gone.")),
        # NGÀY NỐI ĐÃ TỚI. Bản trước khai `constant:` với lời hứa
        # «ngày nối chỉ việc đổi một chữ»: `shadow_backdrop_nguong` / `shadow_backdrop_vanh_cam`
        # nay là field thật của `EngineTuning`, và `backdrop_shadow._tk()` ĐỌC chúng trong
        # `mat_na()` theo mtime — vặn núm là đổi mặt nạ ngay, không phải khởi động lại engine.
        # Hệ quả người dùng thấy: nhóm này thôi nằm trong câu «chưa có núm» của Trung tâm cấu
        # hình và mọc ra hai hàng thật trong tab Nâng cao.
        params=(
            ParamSpec(
                key="shadow_backdrop_nguong", source="tuning",
                higher_vi="Chỉ bóng ĐẬM mới được bắt. An toàn tuyệt đối với ảnh phông sạch, "
                          "nhưng một cái bóng nhạt — thứ hay gặp nhất trên phông studio — thì "
                          "thanh trượt kéo hết cỡ cũng không đụng tới.",
                higher_en="Only DEEP shadows are detected. Absolutely safe on a clean backdrop, "
                          "but a light shadow — the commonest kind in a studio — is left alone "
                          "no matter how far the slider goes.",
                lower_vi="Bắt được cả bóng nhạt; hạ quá thì chính GỢN của mặt đa thức bậc 3 "
                         "cũng thành «bóng». Đo trên bốn ảnh studio SẠCH của bench/corpus, phần "
                         "dư của mặt bất đối xứng có p99 = 0,050 · 0,055 · 0,065 · 0,077 — nên "
                         "0,10 nằm trên p99 của cả bốn, còn 0,06 thì nằm dưới ba trong bốn và "
                         "một tấm không có ai đổ bóng vẫn bị sửa.",
                lower_en="Light shadows get caught too; too low and the cubic surface's own "
                         "RIPPLE reads as a shadow. On four clean studio frames in bench/corpus "
                         "the asymmetric surface's residual has p99 = 0.050 · 0.055 · 0.065 · "
                         "0.077, so 0.10 sits above all four while 0.06 sits below three of "
                         "them — and a photo with no cast shadow gets edited anyway."),
            ParamSpec(
                key="shadow_backdrop_vanh_cam", source="tuning",
                higher_vi="Vành CẤM quanh người rộng ra: mặt nạ bóng không thể nào chạm tới mẫu, "
                          "kể cả khi mặt nạ nền thô sai vài pixel. Đổi lại phần bóng sát chân "
                          "và sát vai không được sửa, để lại một viền tối ôm lấy người.",
                higher_en="The FORBIDDEN band around the subject grows: the shadow mask cannot "
                          "reach the model even if the coarse background mask is a few pixels "
                          "out. In exchange the shadow right at the feet and shoulders is left, "
                          "as a dark rim hugging the subject.",
                lower_vi="Sửa được sát người hơn, viền tối mỏng đi; hạ quá thì sai số của mặt "
                         "nạ nền 256² lọt vào và phép nâng ăn lên chính cái áo sẫm của mẫu — "
                         "đúng ca hỏng mà vành này sinh ra để chặn. Sai số biên điển hình của "
                         "mặt nạ ấy là 0,4–0,8% cạnh dài; 1,0% là hai lần rưỡi mức đó.",
                lower_en="The fix reaches closer in and the dark rim thins; too low and the "
                         "coarse 256² mask's own error slips through, so the lift climbs onto "
                         "the model's dark shirt — precisely the failure this band exists to "
                         "stop. That mask's typical edge error is 0.4–0.8% of the long edge; "
                         "1.0% is two and a half times that."),
        ),
    ),

    # ─── 13/23 · crop_engine · Cắt & xoay · 2 engine · 2 núm ───────────────────────────────────
    EngineGroup(
        id="crop_engine",
        title_vi="Cắt & xoay", title_en="Crop Engine",
        desc_vi="Xoay theo nấc 90°, lật, sửa phối cảnh, xoay tự do và cắt khung — tất cả là tham "
                "số của TỪNG ẢNH nên không có núm. Vignette chạy SAU khi cắt, để viền tối bám "
                "khung mới chứ không bám khung cũ. Hai núm duy nhất ở đây thuộc về nút «Cắt tự "
                "động»: khoảng chừa trên đỉnh đầu và dưới cằm — đó là GU BỐ CỤC của studio, "
                "giống nhau ở mọi tấm, nên chúng thuộc về cấu hình chứ không thuộc về một ảnh.",
        desc_en="90° rotation, flip, perspective correction, free rotation and cropping — all "
                "PER-PHOTO parameters, hence no knobs. Vignette runs AFTER the crop so the "
                "darkened edge follows the new frame. The only two knobs here belong to the "
                "Auto-crop button: the room left above the crown and below the chin — that is "
                "the studio's composition taste, identical on every frame, so it belongs to "
                "configuration rather than to one photo.",
        status=ACTIVE,
        engines=(EngineRef(name="Hình học", module="retouch/geometry.py", status=ACTIVE,
                           license="thuật toán thuần"),
                 EngineRef(name="Cắt khung tự động", module="retouch/autocrop.py",
                           status=ACTIVE, license="thuật toán thuần",
                           note_vi="Bốn quy tắc bố cục viết thành bất đẳng thức, KHÔNG phải model "
                                   "chấm điểm thẩm mỹ: hai mắt lên đường 1/3 trên (trượt trong dải "
                                   "0,28–0,40 khi biên ảnh ép), giữ đỉnh đầu + 0,25 IPD khoảng thở, "
                                   "giữ cằm + 0,35 IPD, và cạnh dưới né chỗ THẮT của bóng chủ thể "
                                   "(cổ tay/khuỷu/gối) trong dải ±0,55 IPD. Đường mắt và cằm đo bằng "
                                   "MediaPipe Face Landmarker; đỉnh đầu (kể cả tóc) và bóng người đọc "
                                   "từ mặt nạ BiRefNet_lite — không tải thêm model nào. Không có mặt "
                                   "thì bám hộp bao chủ thể; không có cả chủ thể thì trả khung giữa và "
                                   "nói thẳng «không thấy chủ thể». Mỗi khung về kèm điểm tin cậy và "
                                   "một câu lý do. GIỚI HẠN: không phân biệt được từng khớp (chỉ đọc "
                                   "chỗ thắt của bóng), không chấm thẩm mỹ nền/đường nét, và nhánh "
                                   "không-có-mặt đặt đường mắt bằng ước lượng 0,12 chiều cao hộp bao "
                                   "nên chỉ đúng với người đứng thẳng.",
                           note_en="Four composition rules written as inequalities, NOT an aesthetic "
                                   "scoring model: eyes on the upper-third line (sliding within "
                                   "0.28–0.40 when the source forces it), crown kept with 0.25 IPD of "
                                   "headroom, chin kept with 0.35 IPD, and the bottom edge steered off "
                                   "the NARROWINGS of the subject silhouette (wrist/elbow/knee) within "
                                   "±0.55 IPD. Eye line and chin come from MediaPipe Face Landmarker; "
                                   "the crown (hair included) and the silhouette are read off the "
                                   "BiRefNet_lite mask — no new model. No face falls back to the "
                                   "subject bounding box; nothing at all returns a centred frame and "
                                   "says so. Every frame carries a confidence and a one-line reason. "
                                   "LIMITS: it cannot name individual joints (only silhouette "
                                   "narrowings), does not score background or leading lines, and the "
                                   "no-face path places the eye line at an estimated 0.12 of the "
                                   "bounding-box height, which only holds for an upright person.")),
        # Hai khoảng chừa của `autocrop.py` là núm. Chúng đọc
        # qua `autocrop._chua_dinh_dau()` / `_chua_cam()` ở CẢ HAI chỗ dùng, nên vặn núm là đổi
        # khung ngay ở lượt bấm «Cắt tự động» kế tiếp — không phải khởi động lại engine.
        params=(
            ParamSpec(
                key="crop_headroom_ipd", source="tuning",
                higher_vi="Chừa nhiều trời hơn phía trên đỉnh đầu — kiểu tạp chí. Khung phải cao "
                          "hơn để chứa khoảng ấy, nên phép cắt lấy đi ít hơn và ảnh bán thân dễ "
                          "hoá thành ảnh toàn thân.",
                higher_en="More space above the crown — the magazine look. The frame must grow "
                          "taller to hold it, so the crop takes less away and a half-body shot "
                          "drifts toward a full-body one.",
                lower_vi="Ôm sát đỉnh đầu, đúng gu ảnh hồ sơ. Hạ quá thì đỉnh đầu DÍNH mép khung "
                         "— lỗi bố cục dễ thấy nhất, và ở 0,05 IPD một lọn tóc bay cũng đủ chạm.",
                lower_en="Tight over the crown, the ID-photo taste. Too low and the crown TOUCHES "
                         "the frame edge — the most visible composition error there is, and at "
                         "0.05 IPD a single flyaway strand is enough to reach it."),
            ParamSpec(
                key="crop_chin_ipd", source="tuning",
                higher_vi="Cạnh dưới lùi xuống, khung lấy thêm cổ, vai và ngực — an toàn tuyệt "
                          "đối với cằm, đổi lại mặt nhỏ đi trong khung.",
                higher_en="The bottom edge moves down and the frame takes in neck, shoulders and "
                          "chest — absolutely safe for the chin, at the price of a smaller face "
                          "in frame.",
                lower_vi="Khung ôm sát cằm hơn. Hạ quá thì cạnh dưới LIẾM vào cằm — trông như "
                         "một tai nạn chứ không phải một lựa chọn, đúng ca mà con số này chặn.",
                lower_en="The frame hugs the chin more closely. Too low and the bottom edge LICKS "
                         "the chin — it reads as an accident rather than a choice, precisely the "
                         "case this number exists to stop."),
        ),
    ),

    # ─── 14/23 · upscaler · Nâng độ phân giải · 2 engine · 0 núm ───────────────────────────────
    EngineGroup(
        id="upscaler",
        title_vi="Nâng độ phân giải", title_en="Upscaler",
        desc_vi="Phóng to ×2/×4 bằng Real-ESRGAN, chạy theo ô nên ảnh 45 MP không nổ RAM. Bật "
                "trong hộp thoại Xuất; trọng số (~64 MB mỗi tỉ lệ) tải riêng ở Trung tâm cấu "
                "hình, KHÔNG đi kèm bản cài. Bài học đã trả giá của nhóm này đã được thi hành "
                "chứ không bị bỏ qua: LaMa chạy CoreML chậm hơn CPU 3,4 lần, nên bộ này được "
                "ĐO LẠI trên chính máy — và ra kết quả ngược, CoreML nhanh hơn CPU 8–10 lần "
                "(đồ thị chỉ bị băm 3 mảnh, LaMa bị băm 621). Kết luận đi theo số đo của từng "
                "model, không theo nhãn dán.",
        desc_en="×2/×4 upscaling with Real-ESRGAN, tiled so a 45 MP frame does not blow up RAM. "
                "Switched on in the Export dialog; the weights (~64 MB per factor) are a "
                "separate download in the Config Hub, NOT shipped in the installer. This "
                "group's hard-won lesson was applied rather than ignored: LaMa ran 3.4× slower "
                "on CoreML, so this model was RE-MEASURED on the actual machine — and came out "
                "the other way, CoreML 8–10× faster than CPU (its graph splits into 3 "
                "partitions; LaMa's into 621). The verdict follows the measurement of each "
                "model, never the marketing label.",
        status=ACTIVE,
        engines=(EngineRef(name="Real-ESRGAN", module="retouch/upscale.py", status=ACTIVE,
                           license="BSD-3-Clause",
                           note_vi="RRDBNet 23 khối, bản ONNX opset 17 xuất 1:1 từ "
                                   "RealESRGAN_x2plus/x4plus của xinntao (nguồn gốc chỉ phát "
                                   "hành .pth, mà venv này cố ý không có torch). Trọng số nằm "
                                   "ở kho chung AI_LIBRARY/SKY_Engine/ESRGAN (xem retouch/upscale.py) nên "
                                   "cột «model» ở đây để trống — Trung tâm cấu hình mới là chỗ "
                                   "khai có/không, vì nó hỏi đúng kho Đại ca đang chọn.",
                           note_en="23-block RRDBNet, ONNX opset 17 exported 1:1 from xinntao's "
                                   "RealESRGAN_x2plus/x4plus (upstream ships only .pth, and "
                                   "this venv deliberately has no torch). The weights live in "
                                   "the shared store AI_LIBRARY/SKY_Engine/ESRGAN (see retouch/upscale.py), "
                                   "so the model column here is blank — the Config Hub is the "
                                   "place that reports presence, because it asks the store the "
                                   "user actually picked."),
                 # ─── 04/09: SwinIR ĐÃ BỎ HẲN theo lệnh Đại ca. Nó trùng hoàn toàn việc của
                 # Real-ESRGAN đã chạy (phóng to ảnh), bản chính thức chỉ có .pth nên nối
                 # nó là kéo torch vào bản cài, mà phần thắng PSNR trên ảnh chân dung thì nhỏ.
                 # Đừng thêm lại nếu không có lý do MỚI ngoài «cho đủ danh sách».
                 ),
        params=(),
    ),

    # ─── 04/09: nhóm OCR ĐÃ BỎ HẲN theo lệnh Đại ca. Nó là một nhóm RỖNG (0 engine, 0 núm)
    # từ ngày đặt ra, và một app chân dung không có việc gì cần đọc chữ trong ảnh. Ngày nào
    # tab Thiết kế cần thật thì macOS đã có Vision framework — 0 MB model, không phải nhóm này.


    # ─── 16/23 · export · Xuất ảnh · 2 engine · 4 núm ──────────────────────────────────────────
    EngineGroup(
        id="export",
        title_vi="Xuất ảnh", title_en="Export",
        desc_vi="Thư mục ra, đuôi tên file, định dạng và mức nén. Đây là thiết lập của TỪNG LẦN "
                "xuất chứ không phải của engine, nên hộp thoại Xuất vẫn được đè lên từng lô; "
                "Hub quản giá trị mặc định.",
        desc_en="Output folder, filename suffix, format and compression. These are per-JOB "
                "settings rather than engine config, so the Export dialog still overrides per "
                "batch; the Hub owns the defaults.",
        status=ACTIVE,
        engines=(EngineRef(name="Xuất file", module="retouch/pipeline.py", status=ACTIVE,
                           license="thuật toán thuần",
                           note_vi="Mặc định: thư mục con `retouched`, đuôi `_retouched`, JPEG "
                                   "chất lượng 95. Ép PNG khi nền trong suốt.",
                           note_en="Defaults: `retouched` subfolder, `_retouched` suffix, JPEG "
                                   "quality 95. Forces PNG when the background is transparent."),
                 EngineRef(name="Ghép lớp thiết kế", module="retouch/design.py", status=ACTIVE,
                           license="thuật toán thuần",
                           note_vi="Dán lớp thiết kế lên ảnh lúc xuất, theo dải để không ngốn "
                                   "bộ nhớ ở ảnh 44 MP.",
                           note_en="Composites the design layer at export time, in bands so a "
                                   "44 MP frame does not blow up memory.")),
        # ═══ ĐỢT 3 · BỐN MẶC ĐỊNH XUẤT ẢNH — KHAI RA CHỖ CHÚNG ĐANG NẰM ═══════════════
        # Hiện KHÔNG có chỗ lưu: ba hàm ghi file của `pipeline.py` đọc chúng từ `settings` do
        # hộp thoại Xuất gửi lên, và khi khoá vắng mặt thì rơi về một giá trị VIẾT THẲNG trong
        # thân hàm. Hệ quả người dùng thấy: đặt lại thư mục ra và mức nén cho MỖI LẦN xuất,
        # không có cách nào lưu thói quen của studio.
        #
        # Ba hàm ghi thật là `render_file` (ảnh thường) · `_render_collage_file` ·
        # `_render_canvas_file`. Chỗ bốn mặc định đang nằm:
        #   · thư mục ra  → `_thu_muc_mac_dinh()` (Desktop, lệnh 07/08; rơi về HOME nếu máy
        #     không có `~/Desktop`) — MỘT chỗ cho cả ba đường ghi.
        #   · đuôi tên    → `"_retouched"` viết thẳng, LẶP BA LẦN: trong `render_file`,
        #     `_render_collage_file`, `_render_canvas_file`.
        #   · định dạng   → `"jpg"` viết thẳng, LẶP BA LẦN ở đúng ba hàm ấy.
        #   · chất lượng  → `95` viết thẳng ở `_params_ghi` (đường ghi chung) và lặp lại một
        #     lần nữa ở `_mot_kenh` (đường xuất theo kênh).
        # Bốn `source` dưới đây vì thế khai `literal:<module>.<HÀM>` — nói đúng rằng chưa có
        # hằng nào để trỏ tới. Gom chúng về ba hằng cấp module là việc ĐÁNG LÀM và đã có trong
        # bản đồ dọn 26/08, nhưng nó ĐỔI MÃ TRÊN ĐƯỜNG XUẤT (§C-27 buộc trang album giữ
        # `quality=95, subsampling=0`), nên phải kèm phép «preset rỗng ⇒ ảnh trùng BIT» — không
        # phải việc của một đợt chữa chú thích.
        #
        # HAI LÝ DO CHÚNG CHƯA LÊN `EngineTuning`, cả hai đều là việc thật chứ không phải quên:
        #   1. `Knob` hiện chỉ mô tả được SỐ (có lo/hi/step). Thư mục ra và đuôi tên là CHỮ,
        #      nên phải thêm một kiểu núm mới vào `tuning.py` — và giao diện Hub cũng phải biết
        #      vẽ ô nhập chữ, tức đụng `app/src`, ngoài phạm vi đợt này.
        #   2. Ngay cả `quality` (thuần số) cũng cần `pipeline.py` đổi
        #      `settings.get("quality", 95)` thành `settings.get("quality", t.export_quality)`;
        #      thiếu vế đó thì trường mới là NÚM CHẾT.
        params=(
            ParamSpec(
                key="export_dir", source="literal:pipeline._thu_muc_mac_dinh",
                higher_vi="", higher_en="",
                lower_vi="Hiện là Desktop (lệnh 07/08), trừ khi hộp thoại Xuất chỉ định chỗ "
                         "khác. Không có chỗ lưu mặc định riêng của studio.",
                lower_en="Currently the Desktop (per the 07/08 decision) unless the Export "
                         "dialog says otherwise. There is no place to store a studio's "
                         "own default."),
            ParamSpec(
                key="export_suffix", source="literal:pipeline.render_file",
                higher_vi="", higher_en="",
                lower_vi="Hiện là `_retouched` gắn sau tên file gốc. Studio nào đặt tên theo "
                         "quy ước khác phải sửa lại ở mỗi lần xuất.",
                lower_en="Currently `_retouched` appended to the original filename. A studio "
                         "with a different naming convention has to retype it every export."),
            ParamSpec(
                key="export_format", source="literal:pipeline.render_file",
                higher_vi="", higher_en="",
                lower_vi="Hiện mặc định `jpg`. Chế độ nền trong suốt ÉP sang PNG bất kể giá trị "
                         "này — JPEG không mang kênh alpha, nên 'trong suốt + jpg' là một mâu "
                         "thuẫn phải giải chứ không phải một lựa chọn để tôn trọng.",
                lower_en="Currently defaults to `jpg`. Transparent-background mode FORCES PNG "
                         "regardless — JPEG carries no alpha channel, so 'transparent + jpg' is "
                         "a contradiction to resolve, not a choice to honour."),
            ParamSpec(
                key="export_quality", source="literal:pipeline._params_ghi",
                higher_vi="File nét hơn, ít vết nén quanh biên tóc và mí mắt — đổi lại file "
                          "nặng hơn nhiều. Trên 95 thì phần tăng gần như chỉ là dung lượng.",
                higher_en="Cleaner file with fewer compression artefacts around hair edges and "
                          "eyelids — at the cost of a much larger file. Above 95 the increase is "
                          "almost purely file size.",
                lower_vi="File nhẹ hơn; nhưng JPEG nén mạnh để lại vết ô 8×8 ở đúng chỗ engine "
                         "vừa làm việc kỹ nhất — biên tóc, mí mắt, chuyển da — nên phần công "
                         "sức retouch bị chính bước lưu file phá đi.",
                lower_en="Smaller file; but heavy JPEG compression leaves 8×8 block artefacts "
                         "exactly where the engine worked hardest — hair edges, eyelids, skin "
                         "gradients — so the retouching is undone by the save step itself.",
                warnings=(
                    _W("lt", "warn",
                       "Dưới 85: vết nén ô 8×8 bắt đầu thấy được ở biên tóc và mí mắt trên ảnh "
                       "chân dung khổ lớn.",
                       "Below 85 the 8×8 block artefacts become visible at hair edges and "
                       "eyelids on a large portrait.", 85),)),
        ),
    ),

    # ─── 17/23 · performance · Hiệu năng · 1 engine · 5 núm ────────────────────────────────────
    EngineGroup(
        id="performance",
        title_vi="Hiệu năng", title_en="Performance",
        desc_vi="Những núm quyết định app chạy nhanh hay chậm: vùng cắt quanh mặt và độ mịn của "
                "lưới tính. Đây là chỗ dễ tự bắn vào chân nhất — đã có án lệ: một núm lưới đặt "
                "512 làm engine chậm 7 lần mà kết quả không đẹp hơn, và không có gì báo.",
        desc_en="The knobs that decide whether the app feels fast: the crop around the face and "
                "the grid resolution. This is the easiest place to shoot yourself in the foot — "
                "one grid knob set to 512 once made the engine 7× slower with no visible gain, "
                "and nothing warned about it.",
        status=ACTIVE,
        engines=(EngineRef(name="Vùng cắt quanh mặt", module="retouch/freqsep.py", status=ACTIVE,
                           license="thuật toán thuần"),),
        params=(
            _D("fs_crop_pad",
               "Lề quanh mặt rộng ra nên biên hộp cắt chắc chắn nằm ngoài tầm với của mọi bộ "
               "lọc — không có đường lạ nào trên má; đổi lại MỌI bước từng-pixel chạy trên một "
               "mảnh lớn hơn, và cái giá là thời gian chờ mỗi lần kéo thanh trượt (đo 31/07: "
               "nới pad cho cả bốn mép làm render thường chậm thêm 18-31%).",
               "The margin around the face widens so the crop boundary sits safely beyond every "
               "filter's reach — no stray line across the cheek; in exchange EVERY per-pixel "
               "step runs on a bigger tile, and the price is wait time on each slider drag "
               "(measured 31/07: padding all four edges slowed a regular render by 18-31%).",
               "Mảnh cắt nhỏ lại nên mọi bước chạy nhanh hơn và kéo thanh trượt mượt hơn; nhưng "
               "khi lề tụt xuống dưới bán kính lọc lớn nhất cộng độ mềm biên mask thì biên hộp "
               "cắt hiện thành MỘT ĐƯỜNG THẲNG vắt ngang má — lỗi trông như ảnh bị ghép.",
               "The tile shrinks so every step runs faster and slider drags feel smoother; but "
               "once the margin falls below the largest filter radius plus the mask feather, the "
               "crop boundary shows up as A STRAIGHT LINE across the cheek — a fault that reads "
               "as a paste-up.",
               _W("le", "danger",
                  "Bằng bán kính bilateral của Textured Smoothing (0.090 ipd) cộng độ mềm biên: "
                  "biên hộp cắt bắt đầu lộ thành đường trên má.",
                  "Down at the Textured Smoothing bilateral radius (0.090 ipd) plus the mask "
                  "feather: the crop boundary starts showing as a line across the cheek.", 0.35),
               ),
            _D("fs_neck_pad",
               "Đáy hộp cắt hạ sâu hơn dưới cằm nên ellipse cổ nằm trọn bên trong và Neck "
               "Wrinkles tắt dần đúng như thiết kế; đổi lại hộp NECK cao thêm và mỗi lần kéo "
               "thanh cổ phải chờ lâu hơn — đó là lý do đáy nới ĐỘNG chứ không nới cố định cho "
               "cả bốn mép.",
               "The crop bottom drops further below the chin so the neck ellipse fits entirely "
               "inside and Neck Wrinkles fades out as designed; in exchange the NECK tile grows "
               "taller and every drag of the neck slider waits longer — which is why the bottom "
               "is padded DYNAMICALLY instead of padding all four edges.",
               "Hộp cổ thấp lại nên render nhanh hơn; nhưng ellipse cổ giải phẫu chỉ tắt hẳn ở "
               "1.225 ipd dưới cằm, cộng độ mềm biên da thân là 1.275 — hạ dưới mốc đó là phần "
               "giảm nếp cổ bị CẮT NGANG bằng một đường thẳng đúng ở đáy hộp.",
               "The neck tile shortens so renders speed up; but the anatomical neck ellipse only "
               "dies out 1.225 ipd below the chin, plus the body-skin feather that is 1.275 — go "
               "below that and the neck-wrinkle reduction is CUT OFF by a straight horizontal "
               "line at the bottom of the tile.",
               _W("lt", "danger",
                  "Dưới 1.275 ipd (ellipse cổ tắt ở 1.225 + độ mềm biên da thân 0.05): phần "
                  "giảm nếp cổ bị cắt ngang bằng một đường thẳng ở đáy hộp cắt.",
                  "Below 1.275 ipd (the neck ellipse dies at 1.225 plus the 0.05 body-skin "
                  "feather): neck-wrinkle reduction is cut off by a straight line at the bottom "
                  "of the tile.", 1.275),
               ),
            # ĐỢT 3 · viết lại mô tả cho đúng chuyên môn. Hai dòng này trước đó chỉ khai tên
            # núm — trên Hub chỉ hiện đúng cái tên biến. Cả hai VẪN là hằng số của
            # `pipeline.py`, và lý do nằm ngay trong mô tả: chúng là tham số LÚC DỰNG PHIÊN,
            # đổi giữa chừng thì mọi phiên đang mở phải bị vứt.
            #
            # SỐ RAM Ở HAI NÚM DƯỚI ĐÂY ĐÃ ĐO LẠI 08/09/2026 (S5-bytes). Bốn chỗ trong khối này
            # từng khai theo lứa số ĐỜI ĐẦU «67,6 MB một phiên» — và cả bốn đều sai cùng một
            # bậc, vì đều là phép nhân của chính con số ấy: 6×67,6 = 406 MB, 8×67,6 = 540 MB,
            # «>2000px ~100 MB». Đo lại bằng chính sổ của app (`pipeline.cache_stats()` +
            # `masks.so_ram()`, hai sổ khớp TỪNG BYTE ở mọi mốc) trên `demo_train_36.JPG`
            # (8192×5464 = 44,8 MP), preset đầy đủ 8 nhóm + crop 2,5°, trạng thái dừng sau 7
            # khung khác giá trị:
            #
            #       1600px  353,3 MB/phiên  (mặt nạ 188,2)      900px  160,7 MB  (mặt nạ 110,2)
            #       hai phiên nét 688,3 MB  ⇒  ĐÃ VƯỢT trần 480 MB của `masks._TRAN_TONG_BYTES`
            #
            # ĐỐI CHỨNG DƯƠNG của lượt đo (không có nó thì không được tin sổ): mở thêm MỘT phiên
            # nữa cùng lượt, cùng máy đo — `sessions` 1→2 và `bytesHeld` +335,0 MB @1600 /
            # +155,7 MB @900. Sổ rỗng lúc chưa mở phiên nào đọc ra đúng 0.
            #
            # BẪY MÀ BẢN SỬA NÀY CHẶN: một con số đo-một-lần được trích lại qua bốn chỗ rồi tự
            # nhân lên thành «ngân sách», và người đọc Hub tin nó. §K10 của `BAY-RETOUCH.md`
            # đã dặn «đừng trích lại 67,6 MB» từ 18/08 mà mã vẫn trích — nên nay có cổng
            # `check:hub:soram` canh, xem `app/scripts/retouch/check-so-ram-hub.mjs`.
            ParamSpec(
                key="preview_max", source="constant:pipeline.PREVIEW_MAX",
                higher_vi="Ảnh duyệt nét hơn, gần với file xuất hơn — chấm mụn và biên tóc nhìn "
                          "rõ hơn lúc duyệt. Cái giá trả bằng HAI thứ: mỗi lần kéo thanh trượt "
                          "lâu hơn (mọi bước từng-pixel chạy trên nhiều pixel hơn), và mỗi phiên "
                          "ảnh ăn nhiều RAM hơn — đo lại 08/09/2026 trên ảnh 44,8 MP, preset "
                          "đầy đủ: 1600px tốn ~353 MB một phiên, 900px ~161 MB (riêng mặt nạ đã "
                          "188 MB / 110 MB). Trần byte của cả app là 480 MB, nên HAI phiên nét "
                          "đã chạm trần.",
                higher_en="The preview is sharper and closer to the exported file — spots and "
                          "hair edges read properly while reviewing. The price is TWO things: "
                          "every slider drag takes longer (all per-pixel work runs on more "
                          "pixels), and each photo session eats more RAM — re-measured "
                          "08/09/2026 on a 44.8 MP frame with a full preset: 1600px costs "
                          "≈353 MB per session, 900px ≈161 MB (masks alone are 188 / 110 MB). "
                          "The app-wide byte ceiling is 480 MB, so TWO sharp sessions hit it.",
                lower_vi="Kéo thanh trượt mượt hơn và mở được nhiều ảnh cùng lúc hơn. Nhưng ảnh "
                         "duyệt càng nhỏ thì càng ÍT GIỐNG file xuất: chi tiết cỡ pixel — hạt "
                         "da, sợi tóc con, mép son — không tồn tại ở khổ nhỏ, nên thứ Đại ca "
                         "duyệt không còn là thứ khách nhận.",
                lower_en="Slider drags feel smoother and more photos can stay open at once. But "
                         "the smaller the preview, the LESS it matches the export: pixel-scale "
                         "detail — skin grain, stray hairs, the lip edge — does not exist at a "
                         "small size, so what you approve is no longer what the client receives.",
                warnings=(
                    _W("lt", "warn",
                       "Dưới 1200 px: hạt da và sợi tóc con biến mất khỏi ảnh duyệt — thứ duyệt "
                       "trên màn hình không còn đại diện cho file xuất.",
                       "Below 1200 px skin grain and stray hairs vanish from the preview — what "
                       "you approve on screen no longer represents the exported file.", 1200),
                    _W("gt", "warn",
                       "Trên 2000 px: nội suy theo diện tích từ 353 MB đo ở 1600 (ảnh 44,8 MP, "
                       "preset đầy đủ), MỘT phiên đã ~550 MB — tự nó vượt trần byte 480 MB.",
                       "Above 2000 px, scaling the 353 MB measured at 1600 (44.8 MP frame, full "
                       "preset) by area, a SINGLE session is ≈550 MB — past the 480 MB ceiling.",
                       2000))),
            ParamSpec(
                key="session_limit", source="constant:pipeline._SESSION_LIMIT",
                higher_vi="Giữ được nhiều ảnh 'đang mở' hơn nên duyệt qua lại giữa chúng là tức "
                          "thì. Cái giá là RAM, và nó cộng tuyến tính: đo 08/09/2026, một "
                          "phiên nét trên ảnh 44,8 MP với preset đầy đủ là ~353 MB, nên 6 phiên "
                          "là ~2 120 MB — gấp hơn bốn lần trần byte 480 MB. Thứ chặn thật vì thế "
                          "là TRẦN BYTE (dọn bớt khi vượt), không phải con số phiên này.",
                higher_en="More photos stay 'open', so flipping back and forth between them is "
                          "instant. The price is RAM, and it adds up linearly: measured "
                          "08/09/2026, one sharp session on a 44.8 MP frame with a full preset "
                          "is ≈353 MB, so 6 sessions is ≈2,120 MB — over four times the 480 MB "
                          "byte ceiling. What actually holds the line is that BYTE ceiling, not "
                          "this session count.",
                lower_vi="Tốn ít RAM hơn. Nhưng vượt quá số phiên cho phép là RƠI XUỐNG VÁCH ĐÁ "
                         "chứ không phải chậm dần: ảnh bị đẩy ra khỏi bộ nhớ phải nạp và dò mặt "
                         "lại từ đầu — đo được chậm hơn 67 lần. Đó là lý do nhóm Bộ nhớ đệm ở "
                         "Hub đợt này CHỈ HIỂN THỊ, không cho vặn: không nên để ai vô tình chạm "
                         "vào một con số như thế.",
                lower_en="Uses less RAM. But going over the session limit is FALLING OFF A CLIFF, "
                         "not a gradual slowdown: an evicted photo must be reloaded and "
                         "re-detected from scratch — measured 67× slower. That is why the Cache "
                         "group in the Hub is DISPLAY ONLY this round: nobody should trip over a "
                         "number like that by accident.",
                warnings=(
                    _W("le", "danger",
                       "Từ 2 phiên trở xuống: duyệt qua lại hai ảnh là đủ đẩy nhau ra khỏi bộ "
                       "nhớ — mỗi lần quay lại trả trọn giá nạp lại (đo: chậm 67 lần).",
                       "At 2 sessions or fewer, flipping between two photos is enough to evict "
                       "each other — every return pays the full reload (measured 67× slower).",
                       2),
                    _W("ge", "warn",
                       "Từ 8 phiên: ~2 800 MB chỉ riêng phiên làm việc trên ảnh 44,8 MP — "
                       "nhưng trần byte 480 MB đã cắt từ rất sớm (đo: HAI phiên nét = 688 MB).",
                       "At 8 sessions that is ≈2,800 MB for working sessions alone on a 44.8 MP "
                       "frame — but the 480 MB byte ceiling cuts in far earlier (measured: TWO "
                       "sharp sessions = 688 MB).", 8))),
            # HM-AI-13: núm này KHÔNG đổi pixel — nó đổi lúc nào model AI rời RAM. Đứng ở
            # Hiệu năng vì cái giá nó trả là giây (lượt đầu sau khi nhả), cái được là RAM.
            _D("nha_model_ranh_phut",
               "Model ở lại RAM lâu hơn sau lần dùng cuối trước khi bị nhả: ít lượt AI phải trả "
               "phí nạp lại hơn; đổi lại engine giữ hàng GB kho cấp phát của ONNX Runtime lâu hơn "
               "dù không ai dùng tới (đo 24/09, ảnh 800×600: ~11,7 GB sau một buổi LaMa + "
               "BiRefNet).",
               "Models stay in RAM longer after their last use before being released: fewer AI "
               "runs pay a reload; in exchange the engine holds gigabytes of ONNX Runtime arena "
               "memory for longer even when nothing uses it (measured 24/09, 800×600 frame: "
               "~11.7 GB after a LaMa + BiRefNet session).",
               "Model rời RAM sớm hơn sau mỗi quãng nghỉ: engine trả lại hàng GB (cùng lượt đo: "
               "~11,7 → ~0,2 GB) cho MiniMax, sd.cpp và máy 16 GB; đổi lại lượt AI đầu tiên sau "
               "mỗi lần nhả phải nạp lại model — LaMa ~2,3 → ~4,0 s, BiRefNet ~4,4 → ~5,7 s — ảnh "
               "ra vẫn trùng từng bit. Riêng 0 là TẮT: engine không bao giờ tự nhả — model đã nạp "
               "ở lại RAM tới khi tắt engine hoặc tự tay dọn RAM.",
               "Models leave RAM sooner after each pause: the engine hands back gigabytes (same "
               "measurement: ~11.7 → ~0.2 GB) to MiniMax, sd.cpp and 16 GB machines; in exchange "
               "the first AI run after each release reloads the model — LaMa ~2.3 → ~4.0 s, "
               "BiRefNet ~4.4 → ~5.7 s — and the image is still bit-identical. 0 alone means OFF: "
               "the engine never releases on its own — a loaded model stays in RAM until the engine "
               "quits or you free RAM by hand.",
               _W("gt", "warn",
                  "Trên 60 phút: gần như không bao giờ nhả trong một buổi làm việc — nếu cần RAM "
                  "cho MiniMax, đặt 5–15 phút.",
                  "Above 60 minutes: almost never releases within a working session — if "
                  "MiniMax needs the RAM, use 5–15 minutes.", 60),
               ),
        ),
        subgroups=("Hiệu năng",),
    ),

    # ─── 18/23 · cache · Bộ nhớ đệm · 2 engine · 0 núm ─────────────────────────────────────────
    EngineGroup(
        id="cache",
        title_vi="Bộ nhớ đệm", title_en="Cache",
        desc_vi="Giữ lại kết quả nặng để không tính lại: phiên làm việc theo ảnh, mặt nạ, ảnh "
                "tách nền. Đợt này chỉ HIỂN THỊ, chưa cho vặn — vì vượt số phiên cho phép là "
                "rơi xuống vách đá 67 lần chậm hơn, một con số không nên để ai vô tình chạm.",
        desc_en="Keeps expensive results around: per-photo sessions, masks, cutouts. This round "
                "is DISPLAY ONLY, not adjustable — going over the session limit falls off a "
                "67× cliff, a number nobody should hit by accident.",
        status=ACTIVE,
        engines=(EngineRef(name="Phiên làm việc (LRU)", module="retouch/pipeline.py",
                           status=ACTIVE, license="thuật toán thuần",
                           note_vi="6 phiên. Đo 08/09/2026: ~353 MB mỗi phiên ảnh nét (1600px, "
                                   "ảnh 44,8 MP, preset đầy đủ) — nên thứ canh thật là TRẦN "
                                   "BYTE 480 MB, không phải số ô.",
                           note_en="6 sessions. Measured 08/09/2026: ≈353 MB per full-detail "
                                   "session (1600px, 44.8 MP frame, full preset) — so the real "
                                   "guard is the 480 MB BYTE ceiling, not the slot count."),
                 EngineRef(name="Kho mặt nạ", module="retouch/masks.py", status=ACTIVE,
                           license="thuật toán thuần")),
        params=(),
    ),

    # ─── 19/23 · ai_models · Model AI · 7 engine · 0 núm ───────────────────────────────────────
    # SỬA 04/09/2026 (mũi rà soát) — thẻ này khai SÁU file / 557 MB suốt từ 23/08, trong khi
    # `bootstrap.MODEL_SPECS` tải BẢY file. File thứ bảy là `depth_anything_v2_small.onnx`
    # (99 060 839 B, Apache-2.0), về từ 01/08 cùng đợt Background Blur theo chiều sâu và chạy
    # thật ở `retouch/background.py::_DEPTH_MODEL`. Đếm lại trên đĩa: 667 124 277 B (667 MB
    # thập phân / 636 MiB). Con số 557 MB cũ không khớp phép cộng nào — bỏ, ghi số đo được.
    EngineGroup(
        id="ai_models",
        title_vi="Model AI", title_en="AI Models",
        desc_vi="Bảy file model trên đĩa, tổng 667 MB (636 MiB) — đo 04/09/2026, đúng bằng "
                "`bootstrap.MODEL_SPECS`: tên, dung lượng, giấy phép, trạng thái, và nguồn lấy "
                "về. Cả bảy đều ĐANG CHẠY. Hai file là PHI THƯƠNG MẠI — dùng được vì Đại ca "
                "xác nhận app dùng nội bộ (chốt lại 04/09: app KHÔNG thương mại); badge đó hiện "
                "công khai ở đây chứ không giấu trong một dòng chú thích. Trọng số của bốn "
                "engine mới 04/09 (Real-ESRGAN · RestoreFormer · YOLOX-s · Depth Anything cho "
                "ánh sáng 3D) KHÔNG nằm ở đây: chúng ở kho chung "
                "`/Users/Shared/AI_LIBRARY/SKY_Engine/`, tải riêng trong Trung tâm cấu hình.",
        desc_en="Seven model files on disk, 667 MB (636 MiB) in total — measured 04/09/2026, "
                "exactly `bootstrap.MODEL_SPECS`: name, size, licence, status, and where each "
                "came from. All seven are ACTIVE. Two are NON-COMMERCIAL — usable because this "
                "app is internal only (re-confirmed 04/09: this app is NOT commercial); that "
                "badge is shown openly here rather than buried in a comment. The weights of the "
                "four engines added on 04/09 (Real-ESRGAN · RestoreFormer · YOLOX-s · Depth "
                "Anything for 3D lighting) are NOT here: they live in the shared store "
                "`/Users/Shared/AI_LIBRARY/SKY_Engine/`, downloaded from the Config Hub.",
        status=ACTIVE,
        engines=(_LANDMARKER, _SEGMENTER, _FACEPARSE, _SUBJECT, _EYELASH, _LAMA,
                 EngineRef(name="Depth Anything V2 Small (độ sâu nền)",
                           module="retouch/background.py", status=ACTIVE, license="Apache-2.0",
                           model_file="depth_anything_v2_small.onnx",
                           note_vi="Bản đồ độ sâu cho Background Blur theo lớp xa-gần (01/08). "
                                   "SOÁT 04/09: file này BYTE-TRÙNG (sha256 `afb6a5c2…`) với "
                                   "`DEPTH/depth_anything_v2_vits.onnx` mà `retouch/relight.py` "
                                   "bắt tải riêng 99 MB ở kho chung — cùng một model, hai bản "
                                   "sao. Xem mục «dư thừa» trong báo cáo rà soát 04/09.",
                           note_en="The depth map behind layered Background Blur (01/08). "
                                   "AUDITED 04/09: this file is BYTE-IDENTICAL (sha256 "
                                   "`afb6a5c2…`) to `DEPTH/depth_anything_v2_vits.onnx`, which "
                                   "`retouch/relight.py` makes the user download again as a "
                                   "separate 99 MB — one model, two copies.")),
        params=(),
    ),

    # ─── 20/23 · auto_analysis · Tự động phân tích · 2 engine · 32 núm ─────────────────────────
    EngineGroup(
        id="auto_analysis",
        title_vi="Tự động phân tích", title_en="Auto Analysis",
        desc_vi="Bộ đọc ảnh rồi tự đề xuất mức chỉnh: nhận trẻ em, người lớn tuổi, râu, mày "
                "rậm, độ bóng da, vật che mặt — mỗi thứ một ngưỡng và một dải chuyển tiếp mềm "
                "để không có bước nhảy giữa hai tấm gần giống nhau.",
        desc_en="The reader that looks at a photo and proposes edit amounts: children, elderly "
                "skin, beards, thick brows, shine level, occluders — each with a threshold and "
                "a soft transition band so two near-identical photos never jump apart.",
        status=ACTIVE,
        engines=(EngineRef(name="Tự động", module="retouch/auto.py", status=ACTIVE,
                           license="thuật toán thuần"),
                 EngineRef(name="Đọc ảnh", module="retouch/analyzer.py", status=ACTIVE,
                           license="thuật toán thuần")),
        params=(
            _D("auto_gain_lo",
               "Nâng sàn thì ảnh da vốn đã đẹp vẫn được chỉnh thấy rõ, nhưng phần tự động mất "
               "khả năng lùi lại: da sạch cũng nhận gần đủ mức của preset và bị làm mịn thừa.",
               "Raise the floor and already-clean skin still gets a visibly applied edit, but "
               "the automation loses its ability to hold back: clear skin receives nearly the "
               "full preset amount and ends up over-smoothed.",
               "Hạ sàn thì ảnh da đẹp gần như được để yên — đúng tinh thần; nhưng thấp quá thì "
               "bấm nút mà ảnh gần như không đổi, trông y hệt nút hỏng.",
               "Lower the floor and beautiful skin is left almost untouched — the right "
               "instinct; but too low and pressing the button changes almost nothing, which "
               "looks exactly like a broken button.",
               _W("ge", "warn",
                  "Sàn sát 1.0: không ảnh nào còn được chỉnh nhẹ hơn preset, kể cả ảnh da đã "
                  "sạch — phần đo đạc chỉ còn tăng chứ không giảm.",
                  "With the floor near 1.0 no photo is ever edited more lightly than the "
                  "preset, not even one with clean skin — the measurement can only push up, "
                  "never down.", 0.9),
               _W("le", "warn",
                  "Ảnh da đẹp chỉ còn nhận một phần rất nhỏ giá trị preset: bấm nút mà gần như "
                  "không thấy gì đổi.",
                  "Photos with good skin receive only a tiny fraction of the preset value: "
                  "pressing the button shows almost no change.", 0.15),
               ),
            _D("auto_gain_hi",
               "Nâng trần thì ảnh da xấu được xử lý mạnh tay, đỡ phải chỉnh tay thêm; nhưng "
               "vượt quá mức con người thường chọn là da thành nhựa và lỗ chân lông biến mất.",
               "Raise the ceiling and bad skin gets a heavy hand, saving manual work "
               "afterwards; but past what a person would normally choose the skin turns plastic "
               "and the pores vanish.",
               "Hạ trần giữ cho không ảnh nào bị chỉnh quá tay; nhưng về 1.0 thì dù đo ra da "
               "xấu đến mấy, không slider nào được vượt giá trị preset và ảnh xấu luôn thiếu.",
               "Lower the ceiling and no photo is ever over-edited; but at 1.0, however bad the "
               "skin measures, no slider may exceed its preset value and bad photos are always "
               "under-treated.",
               _W("ge", "danger",
                  "Ảnh da xấu nhận tới 2.5 lần giá trị preset — mức làm mịn đó xoá luôn lỗ chân "
                  "lông và ra mặt nhựa.",
                  "Photos with bad skin receive up to 2.5x the preset value — that much "
                  "smoothing erases the pores and yields a plastic face.", 2.5),
               _W("le", "warn",
                  "Trần bằng 1.0: phần đo đạc chỉ còn giảm được, không bao giờ tăng — da xấu "
                  "tới đâu cũng chỉ được xử lý bằng preset.",
                  "At a ceiling of 1.0 the measurement can only reduce, never increase — "
                  "however bad the skin, the edit never goes beyond the preset.", 1),
               ),
            _D("auto_curve",
               "Đẩy lên gần 1.0 là mức chỉnh bám sát mức khuyết điểm đo được, ảnh xấu được xử "
               "lý đúng tầm; nhưng trên 1.0 thì chênh lệch nhỏ bị phóng đại, ảnh chỉ hơi xấu "
               "cũng bị đẩy tới trần.",
               "Push it toward 1.0 and the edit tracks the measured defect level, so bad photos "
               "get treated proportionally; but above 1.0 small differences are magnified and a "
               "slightly-worse photo is driven straight to the ceiling.",
               "Hạ xuống là nén mạnh: khoảng cách giữa ảnh đẹp và ảnh xấu thu hẹp lại nên an "
               "toàn hơn, nhưng thấp quá thì ảnh nào cũng nhận gần đúng giá trị preset và phép "
               "đo coi như vô nghĩa.",
               "Lower it and the response compresses: the gap between good and bad photos "
               "narrows, which is safer, but too low and every photo receives almost exactly "
               "the preset value, making the measurement pointless.",
               _W("gt", "warn",
                  "Trên 1.0 là phóng đại thay vì nén: ảnh chỉ hơi nhiều khuyết điểm hơn cũng bị "
                  "đẩy tới trần hệ số và chỉnh quá tay.",
                  "Above 1.0 the curve expands instead of compressing: a photo with only "
                  "slightly more defects is pushed to the factor ceiling and over-edited.", 1),
               _W("le", "warn",
                  "Nén quá mạnh: ảnh đo gấp đôi mức tham chiếu chỉ nhận thêm chừng 1.3 lần — "
                  "mọi ảnh gần như cùng một mức chỉnh.",
                  "Over-compressed: a photo measuring twice the reference gets only about 1.3x "
                  "more — every photo ends up at nearly the same edit level.", 0.4),
               ),
            _D("auto_blemish_ref",
               "Nâng lên là phải nhiều đốm hơn mới được coi là da trung bình: ảnh thường được "
               "xoá đốm nhẹ tay và giữ được kết cấu da, nhưng mụn thật cũng bị bỏ sót.",
               "Raise it and a photo needs more spots to count as average skin: ordinary photos "
               "get a light hand and keep their skin texture, but real blemishes get missed "
               "too.",
               "Hạ xuống là ảnh nào cũng bị coi là nhiều đốm: xoá sạch hơn hẳn, nhưng da vốn đã "
               "sạch cũng bị làm mịn tối đa và mất kết cấu.",
               "Lower it and every photo is treated as spotty: cleaner removal, but already- "
               "clear skin is smoothed to the maximum and loses its texture.",
               _W("le", "warn",
                  "Cả bốn ảnh mẫu (4.6-8.4 đốm/ipd²) đều chạm trần hệ số: ảnh nào cũng nhận mức "
                  "xoá đốm tối đa.",
                  "All four sample photos (4.6-8.4 spots/ipd²) hit the factor ceiling: every "
                  "photo receives maximum spot removal.", 2),
               _W("ge", "warn",
                  "Xa hẳn dải đo được của bốn ảnh mẫu (4.6-8.4): ảnh sạch nhất tụt về sàn hệ "
                  "số, mụn thật cũng chỉ được xoá lấy lệ.",
                  "Far outside the four samples' measured range (4.6-8.4): the cleanest photo "
                  "drops to the factor floor and real blemishes get only a token removal.", 15),
               ),
            _D("auto_ridge_floor",
               "Nâng sàn thì chỉ rãnh sâu mới được tính là nếp nhăn, bớt hẳn chuyện lỗ chân "
               "lông bị đếm nhầm; nhưng nếp nhăn thật nằm trong khoảng 2-8 L*, nâng cao là vứt "
               "luôn nếp nhăn mờ.",
               "Raise the floor and only deep grooves count as wrinkles, so pores stop being "
               "counted; but real wrinkles live in the 2-8 L* range, so raising it throws away "
               "the faint ones.",
               "Hạ sàn thì nếp nhăn mờ cũng được đếm, máy nhạy hơn với người mới có dấu tuổi; "
               "nhưng dưới ngưỡng này phần lớn là nhiễu và lỗ chân lông, và da trẻ nhẵn sẽ đo "
               "ra đầy nếp nhăn.",
               "Lower the floor and faint wrinkles get counted, making the reader sensitive to "
               "early signs of age; but below this mark most of what is there is noise and "
               "pores, and smooth young skin measures as full of wrinkles.",
               _W("ge", "warn",
                  "Nếp nhăn thật nằm ở 2-8 L*: sàn từ 6 L* trở lên chỉ còn giữ vài rãnh sâu "
                  "nhất, phần lớn nếp nhăn không được đếm.",
                  "Real wrinkles sit at 2-8 L*: a floor of 6 L* or more keeps only the deepest "
                  "few grooves and leaves most wrinkles uncounted.", 6),
               _W("le", "warn",
                  "Dưới 1 L* là vùng của nhiễu và lỗ chân lông: da trẻ nhẵn cũng đo ra mật độ "
                  "nếp nhăn cao và bị chỉnh như da có tuổi.",
                  "Below 1 L* is the territory of noise and pores: smooth young skin measures a "
                  "high wrinkle density and gets edited like aged skin.", 1),
               ),
            _D("auto_ridge_ceil",
               "Nâng trần thì rãnh sâu cũng được tính là nếp nhăn, hợp với rãnh thật sâu của "
               "người lớn tuổi; nhưng tóc, hàng mi và dây chuyền nằm ở 15-40 L*, và chúng sẽ "
               "chảy thẳng vào con số nếp nhăn.",
               "Raise the ceiling and deep grooves count as wrinkles too, which suits the truly "
               "deep folds of elderly faces; but hair, lashes and necklaces live at 15-40 L*, "
               "and they flow straight into the wrinkle figure.",
               "Hạ trần là gạt tóc và hàng mi ra khỏi phép đo dứt khoát hơn; nhưng nếp nhăn "
               "thật sâu 2-8 L* nằm ngay dưới đó, hạ tới gần 8 là vứt luôn nếp nhăn thật của "
               "người lớn tuổi.",
               "Lower the ceiling and hair and lashes are excluded more decisively; but real "
               "wrinkles are 2-8 L* deep, sitting just below, so lowering it toward 8 also "
               "discards the genuine wrinkles of older faces.",
               _W("ge", "danger",
                  "Chạm đúng dải độ sâu của tóc, hàng mi và dây chuyền (15-40 L*): một ảnh có "
                  "tóc loà xoà trước trán từng đo ra mật độ trán 0.038, gấp 26 lần ảnh không "
                  "tóc, dù cả hai trán đều nhẵn.",
                  "This reaches the depth range of hair, lashes and necklaces (15-40 L*): one "
                  "photo with loose hair over the forehead measured a forehead density of "
                  "0.038, 26 times that of a hair-free photo, though both foreheads were "
                  "smooth.", 15),
               _W("le", "warn",
                  "Trần chạm mép trên của nếp nhăn thật (2-8 L*): rãnh sâu của người lớn tuổi "
                  "bị tính là tóc và bị loại khỏi phép đo.",
                  "The ceiling now touches the upper edge of real wrinkles (2-8 L*): the deep "
                  "grooves of elderly faces are treated as hair and dropped from the "
                  "measurement.", 8),
               ),
            _D("auto_ridge_base",
               "Bán kính lớn thì nền da mượt, độ sâu rãnh đo ổn định trên da đều; nhưng càng "
               "lớn càng giống trung vị toàn mặt, mà mặt đánh sáng một bên có nửa tối thấp hơn "
               "cả chục L* nên nửa đó bị đọc sai.",
               "A large radius gives a smooth skin base and a stable depth reading on evenly "
               "lit skin; but the larger it grows the closer it gets to a whole-face median, "
               "and on a face lit from one side the dark half sits a good ten L* lower, so that "
               "half is read wrong.",
               "Bán kính nhỏ thì nền bám sát từng vùng, mặt đánh sáng lệch vẫn đo đúng; nhưng "
               "nhỏ quá thì nền bám theo chính rãnh nếp nhăn, độ sâu đo ra gần bằng 0 và nếp "
               "nhăn biến mất khỏi phép đo.",
               "A small radius hugs each local area, so a side-lit face still measures "
               "correctly; but too small and the base follows the groove itself, the measured "
               "depth collapses toward 0 and wrinkles disappear from the measurement.",
               ),
            _D("auto_wrinkle_ref",
               "Nâng lên là hạ độ nhạy ở cả mười vùng cùng lúc: bớt báo nhầm do hàng mi và "
               "eyeliner, nhưng nếp nhăn thật cũng bị coi là bình thường và slider nếp nhăn tụt "
               "về sàn.",
               "Raising it lowers sensitivity across all ten regions at once: fewer false "
               "alarms from lashes and eyeliner, but real wrinkles are also read as normal and "
               "the wrinkle sliders sink to the floor.",
               "Hạ xuống là bắt máy nhạy hơn với nếp nhăn ở mọi vùng; nhưng nó cũng thổi phồng "
               "điểm tuổi, và người trẻ da nhẵn bắt đầu bị xếp vào nhóm lớn tuổi.",
               "Lowering it makes the reader more sensitive to wrinkles in every region; but it "
               "also inflates the age score, and young smooth-skinned subjects start getting "
               "classed as elderly.",
               _W("le", "danger",
                  "Bốn người trẻ mẫu đo 0.93×-1.59× mức nền; nhân đôi độ nhạy đẩy họ lên "
                  "1.9×-3.2× và người cao nhất vượt ngưỡng lớn tuổi 3.0× — người trẻ nhận "
                  "preset lớn tuổi với cả mười slider nếp nhăn bật sẵn.",
                  "The four young samples measured 0.93x-1.59x of baseline; doubling the "
                  "sensitivity lifts them to 1.9x-3.2x and the highest crosses the 3.0x elderly "
                  "threshold — a young subject then gets the elderly preset with all ten "
                  "wrinkle sliders switched on.", 0.5),
               _W("ge", "warn",
                  "Bốn người trẻ mẫu tụt xuống dưới 0.8× mức nền: gần như không ảnh nào còn đo "
                  "ra nếp nhăn, và trục tuổi không bao giờ bật.",
                  "The four young samples drop below 0.8x of baseline: almost no photo "
                  "registers a wrinkle any more, and the age axis never fires.", 2),
               ),
            _D("auto_wrinkle_wake",
               "Bật lên là cho phép máy mở những slider nếp nhăn mà preset để tắt, hợp với "
               "studio chụp nhiều người lớn tuổi; đổi lại một slider đang tắt có thể bị đẩy lên "
               "tới quá nửa giá trị núm này chỉ vì một sợi tóc hay đường eyeliner.",
               "Turning it up lets the automation switch on wrinkle sliders the preset left "
               "off, which suits a studio shooting many elderly subjects; in exchange, a slider "
               "that was off can be pushed to more than half this knob's value because of a "
               "single hair strand or a line of eyeliner.",
               "Về 0 là tắt hẳn cơ chế: slider nào preset để tắt thì vẫn tắt, không có cú mở "
               "bất ngờ nào; đổi lại nếp nhăn thật ở vùng preset bỏ qua sẽ phải chỉnh tay.",
               "At 0 the mechanism is off entirely: a slider the preset left off stays off, "
               "with no surprise activations; in exchange, a real wrinkle in a region the "
               "preset ignores has to be handled by hand.",
               _W("gt", "warn",
                  "Trên bốn ảnh mẫu, MỌI lần cơ chế này định mở thêm một slider đều do tóc, dây "
                  "chuyền hoặc eyeliner — không lần nào do nếp nhăn thật.",
                  "On the four sample photos, EVERY time this mechanism tried to switch on an "
                  "extra slider it was hair, a necklace or eyeliner — not once a real wrinkle.", 0),
               ),
            _D("auto_unify_ref",
               "Nâng lên là phải loang lổ hơn mới bị coi là loang: ảnh thường giữ được chuyển "
               "màu tự nhiên của da, nhưng da thật sự loang lổ cũng chỉ được đều màu qua loa.",
               "Raise it and skin has to be blotchier before it counts as blotchy: ordinary "
               "photos keep their natural tonal transitions, but genuinely blotchy skin is only "
               "evened out half-heartedly.",
               "Hạ xuống là mọi ảnh đều được đều màu mạnh tay; nhưng bốn ảnh mẫu chỉ đo "
               "3.95-4.56, nên hạ sâu là da vốn đã đều cũng bị san phẳng, má hết ửng hồng.",
               "Lower it and every photo gets a strong evening pass; but the four samples "
               "measured only 3.95-4.56, so going deep flattens already-even skin and the "
               "cheeks lose their natural flush.",
               _W("le", "warn",
                  "Cả bốn ảnh mẫu (3.95-4.56) đều chạm trần hệ số: ảnh nào cũng bị đều màu tối "
                  "đa và mất chuyển màu tự nhiên trên má.",
                  "All four samples (3.95-4.56) hit the factor ceiling: every photo is evened "
                  "out to the maximum and loses the natural colour transition across the "
                  "cheeks.", 2),
               _W("ge", "warn",
                  "Xa hẳn dải đo được (3.95-4.56): ảnh loang lổ nhất trong nhóm cũng chỉ còn "
                  "nhận chừng 0.6 lần giá trị preset.",
                  "Far outside the measured range (3.95-4.56): even the blotchiest photo in the "
                  "group receives only about 0.6x the preset value.", 8),
               ),
            _D("auto_shine_ref",
               "Nâng lên là phải bóng dầu nhiều hơn mới bị xử lý: giữ được điểm sáng làm mặt có "
               "khối, nhưng trán và mũi bóng nhẫy vẫn bị bỏ qua.",
               "Raise it and skin has to be oilier before anything happens: the highlights that "
               "give the face its form survive, but a shiny forehead and nose still get left "
               "alone.",
               "Hạ xuống là ảnh nào cũng bị coi là bóng dầu; nhưng bốn ảnh mẫu chỉ đo "
               "0.040-0.062, nên hạ sâu là điểm sáng bị xoá theo và mặt bẹt như dán giấy.",
               "Lower it and every photo is treated as oily; but the four samples measured only "
               "0.040-0.062, so going deep wipes out the highlights too and the face flattens "
               "like pasted paper.",
               _W("le", "warn",
                  "Cả bốn ảnh mẫu (0.040-0.062) đều chạm trần hệ số: mọi ảnh bị khử bóng tối "
                  "đa, mặt mất điểm sáng và trông bẹt.",
                  "All four samples (0.040-0.062) hit the factor ceiling: every photo is de- "
                  "shined to the maximum, losing its highlights and looking flat.", 0.015),
               _W("ge", "warn",
                  "Xa hẳn dải đo được (0.040-0.062): ảnh bóng nhất trong nhóm cũng chỉ còn nhận "
                  "khoảng một nửa giá trị preset.",
                  "Far outside the measured range (0.040-0.062): even the shiniest photo in the "
                  "group receives only about half the preset value.", 0.15),
               ),
            _D("auto_dark_ref",
               "Nâng lên là phải thâm nặng hơn mới được xử lý: giữ được bóng tự nhiên tạo hốc "
               "mắt, nhưng quầng thâm vừa phải sẽ bị bỏ qua.",
               "Raise it and the circles have to be darker before anything is done: the natural "
               "shadow that gives the eye socket its depth is preserved, but moderate dark "
               "circles are ignored.",
               "Hạ xuống là quầng thâm nào cũng được làm sáng; nhưng bốn ảnh mẫu chỉ đo 4.5-6.7 "
               "L*, nên hạ sâu là vùng dưới mắt bị nâng phẳng thành hai mảng sáng không còn hốc "
               "mắt.",
               "Lower it and every dark circle gets lifted; but the four samples measured only "
               "4.5-6.7 L*, so going deep raises the under-eye into two flat bright patches "
               "with no eye socket left.",
               _W("le", "warn",
                  "Cả bốn ảnh mẫu (4.5-6.7 L*) đều chạm trần hệ số: dưới mắt bị nâng tối đa, "
                  "thành hai vệt sáng phẳng.",
                  "All four samples (4.5-6.7 L*) hit the factor ceiling: the under-eye is "
                  "lifted to the maximum and becomes two flat bright streaks.", 2),
               _W("ge", "warn",
                  "Xa hẳn dải đo được (4.5-6.7 L*): ảnh thâm nhất trong nhóm cũng chỉ còn nhận "
                  "chừng 0.6 lần giá trị preset.",
                  "Far outside the measured range (4.5-6.7 L*): even the darkest-circled photo "
                  "in the group receives only about 0.6x the preset value.", 12),
               ),
            _D("auto_child_face_h",
               "Nâng ngưỡng là dễ nhận ra trẻ em hơn, ít bỏ sót trẻ mặt dài; nhưng bốn người "
               "lớn mẫu đo 2.60-2.88, nâng tới đó là người lớn mặt ngắn cũng ăn điểm trẻ em và "
               "nhận preset gần như không chỉnh gì.",
               "Raise the threshold and children are recognised more readily, with fewer long- "
               "faced children missed; but the four adult samples measured 2.60-2.88, so "
               "raising it that far lets short-faced adults earn child score and receive a "
               "preset that does almost nothing.",
               "Hạ ngưỡng là chỉ mặt thật ngắn mới tính trẻ em, người lớn không bị nhận nhầm; "
               "đổi lại trẻ mặt dài bị xếp vào nhóm người lớn và bị làm mịn theo mức của người "
               "lớn.",
               "Lower the threshold and only a genuinely short face counts as a child, so "
               "adults are not misread; in exchange, longer-faced children are grouped with "
               "adults and get an adult's amount of smoothing.",
               _W("ge", "warn",
                  "Người mặt ngắn nhất trong bốn người lớn mẫu (2.60-2.88) rơi xuống dưới "
                  "ngưỡng và ăn quá nửa điểm trẻ em.",
                  "The shortest-faced person among the four adult samples (2.60-2.88) now falls "
                  "below the threshold and earns more than half the child score.", 2.65),
               ),
            _D("auto_child_forehead",
               "Nâng ngưỡng là chỉ trán thật cao mới tính trẻ em, người lớn trán cao không bị "
               "nhận nhầm; nhưng trẻ có tóc mái che hoặc trán thấp sẽ bị bỏ sót và nhận preset "
               "người lớn.",
               "Raise the threshold and only a genuinely tall forehead counts as a child, so "
               "high-browed adults are not misread; but children with bangs or a lower forehead "
               "get missed and receive the adult preset.",
               "Hạ ngưỡng là bắt trẻ em nhạy hơn; nhưng bốn người lớn mẫu đo 0.214-0.237, và "
               "đây là manh mối dễ bị tóc mái với đường chân tóc làm lệch nhất trong ba manh "
               "mối trẻ em.",
               "Lower the threshold and children are caught more readily; but the four adult "
               "samples measured 0.214-0.237, and of the three child cues this is the one most "
               "easily skewed by bangs and the hairline.",
               _W("le", "warn",
                  "Người trán cao nhất trong bốn người lớn mẫu (0.237) đã vượt ngưỡng và ăn quá "
                  "nửa điểm trẻ em.",
                  "The highest-browed of the four adult samples (0.237) now crosses the "
                  "threshold and earns more than half the child score.", 0.235),
               ),
            _D("auto_child_eye",
               "Nâng ngưỡng là chỉ mắt thật to so với mặt mới tính trẻ em, người lớn mắt to "
               "không bị nhận nhầm; đổi lại nhiều trẻ em bị bỏ sót vì tỉ lệ này vốn rất chật.",
               "Raise the threshold and only eyes that are genuinely large relative to the face "
               "count as a child, so wide-eyed adults are not misread; in exchange many "
               "children are missed, because this ratio is inherently a tight one.",
               "Hạ ngưỡng là dễ nhận trẻ em hơn; nhưng bốn người lớn mẫu đo 0.185-0.196 nằm sát "
               "ngay dưới, hạ một chút là cả nhóm người lớn bắt đầu ăn điểm trẻ em.",
               "Lower the threshold and children are caught more readily; but the four adult "
               "samples measured 0.185-0.196, sitting immediately below, so a small drop "
               "already has the whole adult group earning child score.",
               _W("le", "warn",
                  "Người mắt to nhất trong bốn người lớn mẫu (0.196) đã vượt ngưỡng và ăn quá "
                  "nửa điểm trẻ em.",
                  "The widest-eyed of the four adult samples (0.196) now crosses the threshold "
                  "and earns more than half the child score.", 0.195),
               ),
            _D("auto_elderly_ridge",
               "Nâng ngưỡng là phải nhiều nếp nhăn hơn hẳn mới bị xếp nhóm lớn tuổi: người "
               "trung niên không bị bật sẵn cả mười slider nếp nhăn, đổi lại người lớn tuổi "
               "thật cũng có thể bị bỏ qua và phải chỉnh tay.",
               "Raise the threshold and a face needs decisively more wrinkles to be classed "
               "elderly: middle-aged subjects do not get all ten wrinkle sliders switched on, "
               "but genuinely elderly subjects may be passed over and have to be handled by "
               "hand.",
               "Hạ ngưỡng là bắt nhóm lớn tuổi nhạy hơn, ít bỏ sót; nhưng bốn người trẻ mẫu đo "
               "0.93×-1.59× mức nền, hạ tới gần đó là người trẻ nhận preset lớn tuổi.",
               "Lower the threshold and the elderly group is caught more readily, with fewer "
               "misses; but the four young samples measured 0.93x-1.59x of baseline, so "
               "lowering it that far hands young subjects the elderly preset.",
               _W("le", "danger",
                  "Chạm vào dải của bốn người trẻ mẫu (0.93×-1.59×): người trẻ da nhẵn bị xếp "
                  "nhóm lớn tuổi và bị bật sẵn cả mười slider nếp nhăn.",
                  "This reaches into the four young samples' range (0.93x-1.59x): smooth- "
                  "skinned young subjects get classed as elderly and have all ten wrinkle "
                  "sliders switched on.", 1.5),
               ),
            _D("auto_beard_dark",
               "Nâng ngưỡng là phải sạm rõ mới tính có râu: phụ nữ có bóng đổ dưới cằm không bị "
               "nhận nhầm là nam, nhưng râu lún phún sẽ lọt, và một khuôn mặt nam bị làm mịn "
               "theo mức nữ thì ra mặt nhựa.",
               "Raise the threshold and the zone must be clearly darkened to count as a beard: "
               "women with a shadow under the chin are not misread as men, but stubble slips "
               "through, and a male face smoothed at a woman's setting turns plastic.",
               "Hạ ngưỡng là bắt râu nhạy hơn, nam mặt nhẵn ít bị bỏ sót; nhưng bốn ảnh mẫu đều "
               "là nữ không râu mà đã đo tới 6.8 L* ở phân vị 75, nên hạ sâu là bóng đổ dưới "
               "cằm cũng bị tính là râu.",
               "Lower the threshold and beards are caught more readily, so clean-shaven men are "
               "missed less often; but the four samples are all beardless women and already "
               "measured up to 6.8 L* at the 75th percentile, so going deep counts a shadow "
               "under the chin as a beard.",
               _W("le", "warn",
                  "Ảnh nữ có vùng cằm sạm nhất trong bốn mẫu (6.8 L* ở phân vị 75) vượt hẳn "
                  "ngưỡng và ăn trọn điểm sạm râu.",
                  "The female sample with the darkest chin zone (6.8 L* at the 75th percentile) "
                  "now sits well past the threshold and earns the full beard-darkening score.", 5),
               ),
            _D("auto_beard_texture",
               "Khó ăn điểm râu bằng độ ráp hơn: viền môi, răng hở và da thô không còn bị đọc "
               "nhầm thành râu, nên phụ nữ không bị đẩy sang preset nam và vẫn được làm mịn đúng "
               "mức. Đổi lại râu lởm chởm mới cạo hoặc râu thưa không đủ điểm, chủ nhân nhận "
               "preset nữ và bị làm mịn mạnh thành mặt nhựa — chiều sai nặng hơn.",
               "Harder to earn beard score from roughness: lip edges, visible teeth and coarse "
               "skin stop being read as a beard, so women are not pushed into the male preset "
               "and keep the smoothing they should get. In exchange light stubble or a sparse "
               "beard no longer scores, its owner gets the female preset and is smoothed into a "
               "plastic face — the more costly direction of error.",
               "Râu nhạt cũng đủ điểm, nên đàn ông cạo chưa sạch vẫn được xếp đúng nhóm và giữ "
               "được kết cấu da; nhưng ngưỡng sát 1.0 nghĩa là chỉ cần vùng ria-cằm ráp bằng gò "
               "má là tính có râu — viền môi và răng hở đủ đưa số đo lên đó. Cái chặn duy nhất "
               "là phép LẤY MIN với manh mối sạm: ráp mà không sạm thì vẫn không kết luận nam.",
               "Faint stubble scores too, so a man who shaved badly still lands in the right "
               "group and keeps his skin texture; but a threshold near 1.0 means the "
               "mustache-chin zone only has to be as rough as the cheek to count as bearded — "
               "lip edges and visible teeth are enough to push it there. The one thing holding "
               "the line is the MIN with the darkness cue: rough but not dark still cannot "
               "conclude male.",
               _W("le", "warn",
                  "Ngưỡng ngang mức gò má: mọi khuôn mặt có viền môi rõ hoặc răng hở đều đạt "
                  "manh mối kết cấu, và điểm râu chỉ còn phụ thuộc một manh mối sạm duy nhất.",
                  "The threshold sits level with the cheek: every face with defined lip edges or "
                  "visible teeth passes the texture cue, leaving the beard score resting on the "
                  "darkness cue alone.", 1.05),
               ),
            _D("auto_brow_thick",
               "Nâng ngưỡng là chỉ chân mày thật rậm mới nghiêng về nam, chân mày kẻ đậm hết "
               "kéo lệch kết luận; đổi lại manh mối này gần như không đóng góp gì và mọi thứ "
               "dồn hết vào râu.",
               "Raise the threshold and only genuinely thick brows lean male, so drawn-on brows "
               "stop skewing the conclusion; in exchange this cue contributes almost nothing "
               "and everything rests on the beard.",
               "Hạ ngưỡng là chân mày góp tiếng nói nhiều hơn, nam chân mày rậm ít bị bỏ sót; "
               "nhưng bốn ảnh mẫu (đều là nữ) đo 0.127-0.134, hạ tới đó là cả bốn ăn điểm chân "
               "mày và bằng chứng râu cần thiết giảm hẳn.",
               "Lower the threshold and the brows carry more weight, so thick-browed men are "
               "missed less often; but the four samples (all female) measured 0.127-0.134, so "
               "lowering it that far has all four earning brow score and sharply reduces the "
               "beard evidence still required.",
               _W("le", "warn",
                  "Cả bốn ảnh mẫu (0.127-0.134, đều là nữ) ăn gần trọn điểm chân mày: ở trọng "
                  "số mặc định 0.25 và mức tối thiểu 0.55, điểm râu chỉ cần 0.4 thay vì 0.73 là "
                  "đủ kết luận nam.",
                  "All four samples (0.127-0.134, all female) earn nearly the full brow score: "
                  "at the default weight of 0.25 and minimum of 0.55, a beard score of just 0.4 "
                  "instead of 0.73 is enough to conclude male.", 0.115),
               ),
            _D("auto_male_needs",
               "Nâng lên là gần như bắt buộc phải có râu rõ mới kết luận nam, phụ nữ không bị "
               "nhận nhầm; nhưng nam mặt nhẵn hoặc mới cạo sẽ bị xếp nhóm nữ rồi làm mịn mạnh — "
               "đúng cái sai nặng ra mặt nhựa.",
               "Raise it and a clear beard becomes nearly mandatory before concluding male, so "
               "women are never misread; but clean-shaven men are grouped with women and "
               "smoothed hard — exactly the severe error that produces a plastic face.",
               "Hạ xuống là nam dễ được nhận đúng hơn, giữ lại kết cấu da nam; đổi lại phụ nữ "
               "có bóng dưới cằm hoặc chân mày đậm bị xếp nhóm nam và giữ lại phần kết cấu đáng "
               "lẽ nên làm mịn.",
               "Lower it and men are recognised correctly more often, keeping male skin "
               "texture; in exchange, women with a chin shadow or strong brows get grouped as "
               "male and keep texture that should have been smoothed.",
               _W("ge", "danger",
                  "Kể cả chân mày rậm hết cỡ vẫn cần điểm râu từ 0.8 trở lên mới kết luận nam: "
                  "nam cạo nhẵn bị xếp nhóm nữ và bị làm mịn thành mặt nhựa.",
                  "Even with maximum brow score, a beard score of 0.8 or more is still required "
                  "to conclude male: clean-shaven men are grouped as women and smoothed into a "
                  "plastic face.", 0.85),
               _W("le", "warn",
                  "Chân mày đậm cộng điểm râu 0.13 đã đủ kết luận nam: phụ nữ có bóng đổ dưới "
                  "cằm bị giữ nguyên phần kết cấu đáng lẽ nên làm mịn.",
                  "Strong brows plus a beard score of 0.13 already conclude male: women with a "
                  "shadow under the chin keep texture that should have been smoothed.", 0.35),
               ),
            _D("auto_child_face_h_band",
               "Nới rộng thì hai tấm chụp cùng một người không còn nhảy sang hai nhóm khác "
               "nhau; nhưng ở mặc định mép trên đã chạm đúng người mặt ngắn nhất trong bốn "
               "người lớn mẫu (2.60), nới thêm là người lớn mặt ngắn bắt đầu ăn điểm trẻ em.",
               "Widen it and two shots of the same person stop landing in different groups; but "
               "at the default the upper edge already touches exactly the shortest-faced of the "
               "four adult samples (2.60), so widening further starts giving short-faced adults "
               "child score.",
               "Siết hẹp là ranh giới trẻ em/người lớn dứt khoát, dễ đọc ra vì sao máy chọn "
               "nhóm đó; nhưng hẹp quá thì mức méo vài phần trăm do góc chụp cũng đủ lật quyết "
               "định, cùng một người ra hai preset.",
               "Tighten it and the child/adult boundary is decisive, making it easy to read why "
               "the machine chose a group; but too tight and the few percent of distortion from "
               "shooting angle is enough to flip the decision, giving the same person two "
               "different presets.",
               _W("ge", "warn",
                  "Vùng lưỡng lự thành 2.15-2.75: người mặt ngắn nhất trong bốn người lớn mẫu "
                  "(2.60) bắt đầu ăn điểm trẻ em thay vì đúng 0 như ở mặc định.",
                  "The undecided zone becomes 2.15-2.75: the shortest-faced of the four adult "
                  "samples (2.60) starts earning child score instead of exactly 0 as at the "
                  "default.", 0.6),
               _W("le", "warn",
                  "Vùng lưỡng lự chỉ còn 2.40-2.50, ngang với mức méo do góc chụp: cùng một "
                  "người chụp hai kiểu có thể ra hai nhóm khác nhau.",
                  "The undecided zone shrinks to 2.40-2.50, on the same order as the distortion "
                  "caused by shooting angle: the same person shot twice can land in two "
                  "different groups.", 0.1),
               ),
            _D("auto_child_forehead_band",
               "Nới rộng thì tóc mái và đường chân tóc xê dịch một chút không lật được quyết "
               "định; nhưng bốn người lớn mẫu chỉ đo 0.214-0.237, nới nhiều là cả nhóm lọt vào "
               "vùng lưỡng lự và ăn một phần điểm trẻ em.",
               "Widen it and a slight shift of bangs or hairline can no longer flip the "
               "decision; but the four adult samples measured only 0.214-0.237, so widening a "
               "lot pulls the whole group into the undecided zone where they earn part of the "
               "child score.",
               "Siết hẹp là manh mối trán dứt khoát, người lớn trán cao không còn ăn điểm trẻ "
               "em; nhưng đây là manh mối dễ lệch nhất vì tóc mái, hẹp quá là ảnh chụp trước và "
               "sau khi vuốt tóc cho hai nhóm khác nhau.",
               "Tighten it and the forehead cue turns decisive, so high-browed adults stop "
               "earning child score; but this is the cue most easily skewed by bangs, so too "
               "tight and a shot before and after brushing the hair land in different groups.",
               _W("ge", "warn",
                  "Vùng lưỡng lự thành 0.205-0.305, nuốt trọn cả bốn người lớn mẫu "
                  "(0.214-0.237): người trán cao nhất ăn gần một phần tư điểm trẻ em.",
                  "The undecided zone becomes 0.205-0.305, swallowing all four adult samples "
                  "(0.214-0.237): the highest-browed one earns nearly a quarter of the child "
                  "score.", 0.1),
               _W("le", "warn",
                  "Vùng lưỡng lự chỉ còn 0.248-0.263, hẹp hơn cả khoảng cách giữa bốn người lớn "
                  "mẫu (0.214-0.237): tóc mái xê dịch một chút là lật quyết định.",
                  "The undecided zone shrinks to 0.248-0.263, narrower than the spread across "
                  "the four adult samples (0.214-0.237): a slight shift of the bangs flips the "
                  "decision.", 0.015),
               ),
            _D("auto_child_eye_band",
               "Nới rộng thì số đo nhích một chút không lật quyết định; nhưng cả trẻ em lẫn "
               "người lớn nằm trong một khoảng rất mỏng, nới nhiều là nuốt luôn cả hai và manh "
               "mối mắt hết phân biệt được gì.",
               "Widen it and a small wobble in the measurement no longer flips the decision; "
               "but children and adults both live in a very thin range, so widening a lot "
               "swallows both groups and the eye cue stops distinguishing anything.",
               "Siết hẹp là manh mối mắt dứt khoát, người lớn mắt to (0.185-0.196) không ăn "
               "điểm trẻ em; nhưng hẹp quá thì chênh lệch nhỏ hơn cả khoảng cách giữa hai người "
               "lớn cũng đủ lật quyết định.",
               "Tighten it and the eye cue turns decisive, so wide-eyed adults (0.185-0.196) "
               "earn no child score; but too tight and a difference smaller than the gap "
               "between two adults is enough to flip the decision.",
               _W("ge", "warn",
                  "Vùng lưỡng lự thành 0.175-0.235, nuốt trọn cả bốn người lớn mẫu "
                  "(0.185-0.196): người mắt to nhất ăn gần 0.3 điểm trẻ em.",
                  "The undecided zone becomes 0.175-0.235, swallowing all four adult samples "
                  "(0.185-0.196): the widest-eyed one earns nearly 0.3 of the child score.", 0.06),
               _W("le", "warn",
                  "Vùng lưỡng lự chỉ còn 0.200-0.210, hẹp hơn khoảng cách giữa bốn người lớn "
                  "mẫu (0.185-0.196): manh mối này thành cỗ máy lật trạng thái.",
                  "The undecided zone shrinks to 0.200-0.210, narrower than the spread across "
                  "the four adult samples (0.185-0.196): this cue becomes a state-flipping "
                  "machine.", 0.01),
               ),
            _D("auto_elderly_ridge_band",
               "Nới rộng thì một khuôn mặt sát ngưỡng không nhảy hẳn sang nhóm lớn tuổi giữa "
               "hai lần chụp; nhưng mép dưới tụt xuống, và bốn người trẻ mẫu (0.93×-1.59×) bắt "
               "đầu ăn điểm tuổi thay vì đúng 0.",
               "Widen it and a face near the threshold stops jumping fully into the elderly "
               "group between two shots; but the lower edge sinks, and the four young samples "
               "(0.93x-1.59x) start earning age score instead of exactly 0.",
               "Siết hẹp là trục tuổi dứt khoát, người trẻ chắc chắn không ăn điểm tuổi; nhưng "
               "hẹp quá thì một nếp nhăn đo lệch vài phần trăm cũng đủ bật cả mười slider nếp "
               "nhăn của preset lớn tuổi.",
               "Tighten it and the age axis turns decisive, so young subjects certainly earn no "
               "age score; but too tight and a wrinkle measurement off by a few percent is "
               "enough to switch on all ten wrinkle sliders of the elderly preset.",
               _W("gt", "warn",
                  "Mép dưới của vùng lưỡng lự tụt xuống dưới 1.5× mức nền, lọt vào dải của bốn "
                  "người trẻ mẫu (0.93×-1.59×): người trẻ bắt đầu ăn điểm tuổi.",
                  "The lower edge of the undecided zone sinks below 1.5x of baseline, into the "
                  "range of the four young samples (0.93x-1.59x): young faces start earning age "
                  "score.", 1),
               ),
            _D("auto_beard_dark_band",
               "Nới rộng thì bóng đổ nhích một chút không lật kết luận giới tính; nhưng ở 8.0 "
               "vùng lưỡng lự thành 4.0-12.0 L*, và mọi phụ nữ có bóng dưới cằm đều ăn một phần "
               "điểm râu.",
               "Widen it and a slight change in the chin shadow no longer flips the gender "
               "conclusion; but at 8.0 the undecided zone becomes 4.0-12.0 L* and every woman "
               "with a shadow under her chin earns part of the beard score.",
               "Siết hẹp là điểm râu dứt khoát, phụ nữ có bóng dưới cằm không ăn điểm nam; "
               "nhưng hẹp quá thì cùng một người nam, ánh sáng đổi một chút là điểm râu nhảy "
               "0→1 giữa hai tấm.",
               "Tighten it and the beard score turns decisive, so women with a chin shadow earn "
               "no male score; but too tight and for the same man a small change of light makes "
               "the beard score jump 0 to 1 between two frames.",
               _W("ge", "warn",
                  "Vùng lưỡng lự thành 4.0-12.0 L*: ảnh nữ có cằm sạm nhất trong bốn mẫu (6.8 "
                  "L*) ăn gần 0.3 điểm sạm râu thay vì 0.1 như ở mặc định.",
                  "The undecided zone becomes 4.0-12.0 L*: the female sample with the darkest "
                  "chin (6.8 L*) earns nearly 0.3 of the beard-darkening score instead of the "
                  "0.1 it gets at the default.", 8),
               ),
            _D("auto_beard_texture_band",
               "Nới rộng thì độ nét của ảnh không còn quyết định điểm râu; nhưng hai manh mối "
               "râu lấy giá trị NHỎ, nên nới riêng dải này không tự nó kết luận được nam mà chỉ "
               "làm manh mối kết cấu nhạt đi.",
               "Widen it and the photo's sharpness no longer decides the beard score; but the "
               "two beard cues take the SMALLER value, so widening this band alone cannot "
               "conclude male by itself — it only dilutes the texture cue.",
               "Siết hẹp là manh mối kết cấu dứt khoát, viền môi và răng hở khó lọt hơn; nhưng "
               "hẹp quá thì điểm râu nhảy 0→1 chỉ vì ảnh nét hơn một chút hoặc lấy nét lệch ra "
               "sau.",
               "Tighten it and the texture cue turns decisive, so lip edges and visible teeth "
               "slip through less often; but too tight and the beard score jumps 0 to 1 just "
               "because a photo is slightly sharper or focus landed slightly behind.",
               _W("le", "warn",
                  "Siết cùng với dải sạm râu thì điểm râu nhảy 0→1 chỉ vì ảnh nét hơn một chút "
                  "hoặc lấy nét lệch ra sau — hai tấm cùng buổi chụp ra hai nhóm giới tính.",
                  "Tightened together with the beard-darkening band, the beard score jumps 0 to "
                  "1 just because a photo is slightly sharper or focus landed slightly behind — "
                  "two frames from the same session land in two gender groups.", 0.1),
               ),
            _D("auto_brow_thick_band",
               "Nới rộng là kéo mép trên của dải lên trên bề dày chân mày thật, nên chân mày "
               "bớt đẩy điểm nam: đo lại 01/08 trên bốn ảnh mẫu được 0.208-0.227 ipd, tức mọi "
               "ảnh đang NẰM TRÊN dải và góp trọn 1.0 — phải nới quá 0.11 mới bắt đầu hạ được "
               "điểm nam xuống.",
               "Widening lifts the band's upper edge above the real brow thickness, so the "
               "brows push the male score less: re-measured 01/08 on the four samples at "
               "0.208-0.227 ipd, every one sits ABOVE the band and contributes a full 1.0 — you "
               "have to widen past 0.11 before the male score starts coming down.",
               "Siết hẹp là giữ nguyên trạng: cả bốn ảnh mẫu vẫn nằm trên dải và vẫn góp trọn "
               "1.0, nên vặn xuống không đổi gì trên da studio bình thường; nó chỉ có tác dụng "
               "khi bề dày chân mày rơi đúng vào quanh ngưỡng.",
               "Tightening keeps things as they are: all four samples still sit above the band "
               "and still contribute a full 1.0, so turning it down changes nothing on ordinary "
               "studio skin; it only bites when the brow thickness lands right around the "
               "threshold.",
               ),
            _D("auto_brow_weight",
               "Chân mày nói to hơn trong kết luận giới tính: đàn ông cạo nhẵn nhưng mày rậm "
               "được xếp đúng nhóm nam và giữ được kết cấu da; đổi lại phụ nữ kẻ mày đậm bị đẩy "
               "về phía nam, mất phần làm mịn mà preset nữ vốn cho. Trần 0.5 là có lý do: "
               "`auto_male_needs` mặc định 0.55 nên riêng chân mày KHÔNG BAO GIỜ kết luận nổi "
               "nam — đo trên bốn ảnh mẫu, kéo hết thang chỉ đưa điểm nam từ 0.00 lên 0.50.",
               "The brows speak louder in the gender decision: a clean-shaven man with heavy "
               "brows lands in the male group and keeps his skin texture; in exchange a woman "
               "with drawn-on brows is pushed toward male and loses the smoothing the female "
               "preset would have given. The 0.5 ceiling has a reason: `auto_male_needs` "
               "defaults to 0.55, so brows alone can NEVER conclude male — measured on the four "
               "samples, sweeping the whole scale moves the male score only from 0.00 to 0.50.",
               "Râu thành bằng chứng gần như duy nhất: kẻ chân mày đậm không còn kéo được phụ "
               "nữ sang nhóm nam, nên da nữ được làm mịn đúng như preset định. Đổi lại ở 0 thì "
               "manh mối chân mày bị bỏ hẳn và đàn ông cạo nhẵn phải tự mình đạt điểm râu 0.55 "
               "mới thoát nhóm nữ — không đạt thì bị làm mịn mạnh thành mặt nhựa.",
               "A beard becomes almost the only evidence: drawn-on brows can no longer drag a "
               "woman into the male group, so female skin gets the smoothing its preset "
               "intends. In exchange, at 0 the brow cue is dropped entirely and a clean-shaven "
               "man must reach a beard score of 0.55 on his own to escape the female group — "
               "fail that and he is smoothed hard into a plastic face.",
               _W("le", "warn",
                  "Bỏ gần hết manh mối chân mày: đàn ông cạo nhẵn phải đạt điểm râu từ 0.53 trở "
                  "lên mới được xếp nhóm nam, mà râu cạo nhẵn thì gần như không bao giờ đạt.",
                  "The brow cue is all but dropped: a clean-shaven man needs a beard score of "
                  "0.53 or more to be grouped as male, and a clean shave almost never gets "
                  "there.", 0.05),
               ),
            _D("auto_ridge_band_soft",
               "Đẩy lên gần 1.0 là cửa sổ độ sâu mở dứt khoát ngay tại sàn, ranh giới rõ ràng; "
               "nhưng rãnh sâu 1.99 L* đếm 0 còn 2.01 L* đếm đủ, và mật độ của cùng một khuôn "
               "mặt nhảy giữa hai lần chụp.",
               "Push it toward 1.0 and the depth window opens decisively right at the floor, "
               "giving a clean boundary; but a 1.99 L* groove counts 0 while a 2.01 L* groove "
               "counts in full, and the density of the same face jumps between two shots.",
               "Hạ xuống là cửa sổ mở sớm và mềm, số đo không nhảy giữa hai lần chụp; nhưng về "
               "gần 0 là mở ngay từ mặt phẳng da, và nhiễu với lỗ chân lông bắt đầu góp vào mật "
               "độ nếp nhăn — đúng thứ sàn độ sâu dựng lên để loại.",
               "Lower it and the window opens early and softly, so the measurement stops "
               "jumping between shots; but near 0 it opens right from the skin plane and noise "
               "and pores start contributing to wrinkle density — exactly what the depth floor "
               "was built to exclude.",
               _W("ge", "warn",
                  "Gần như ngưỡng cứng: rãnh 1.99 L* đếm 0 còn 2.01 L* đếm đủ, mật độ của cùng "
                  "một khuôn mặt nhảy giữa hai lần chụp.",
                  "Effectively a hard threshold: a 1.99 L* groove counts 0 while a 2.01 L* "
                  "groove counts in full, and the same face's density jumps between two shots.", 0.9),
               _W("le", "warn",
                  "Cửa sổ mở gần như ngay từ mặt phẳng da: nhiễu và lỗ chân lông góp vào mật độ "
                  "nếp nhăn, da trẻ nhẵn cũng đo ra cao.",
                  "The window opens almost right at the skin plane: noise and pores feed into "
                  "wrinkle density, and smooth young skin measures high.", 0.05),
               ),
            _D("auto_ridge_occl_soft",
               "Nới rộng là cửa sổ đóng chậm, rãnh sâu nằm ngay trên trần không bị vứt sạch; "
               "nhưng đường tối SÂU cũng lọt theo — ở 2.5, với trần mặc định 12 L*, một sợi tóc "
               "sâu 20 L* vẫn được tính hơn nửa là nếp nhăn.",
               "Widen it and the window closes slowly, so grooves just above the ceiling are "
               "not discarded outright; but DEEP dark lines leak through with them — at 2.5, "
               "with the default 12 L* ceiling, a hair strand 20 L* deep still counts more than "
               "half as a wrinkle.",
               "Kéo sát 1.0 là biên gần như cứng ngay tại trần, tóc và dây chuyền bị gạt sạch; "
               "nhưng cửa sổ đóng gọn trong 12-13.2 L*, chênh nhau 1 L* là ranh giới giữa 'nếp "
               "nhăn' và 'tóc', nên rãnh sâu của người lớn tuổi bị vứt theo.",
               "Pull it toward 1.0 and the edge is nearly hard right at the ceiling, sweeping "
               "hair and necklaces out cleanly; but the window then closes within 12-13.2 L*, "
               "where 1 L* separates 'wrinkle' from 'hair', so the deep grooves of elderly "
               "faces are discarded along with it.",
               _W("ge", "warn",
                  "Cửa sổ đóng kéo dài tới 30 L* (trần mặc định 12 × 2.5): sợi tóc sâu 20 L* "
                  "vẫn được tính 58% là nếp nhăn thay vì bị loại sạch.",
                  "The closing ramp stretches to 30 L* (the default 12 ceiling x 2.5): a hair "
                  "strand 20 L* deep still counts 58% as a wrinkle instead of being excluded "
                  "entirely.", 2.5),
               _W("le", "warn",
                  "Biên gần như cứng tại trần: rãnh 13.5 L* bị vứt sạch thay vì được tính gần "
                  "đủ, và mật độ nhảy giữa hai lần chụp cùng một người.",
                  "An almost hard edge at the ceiling: a 13.5 L* groove is discarded outright "
                  "instead of counting nearly in full, and the density jumps between two shots "
                  "of the same person.", 1.1),
               ),

            # ═══ ĐỢT 3 · `auto.BASELINE` — 9 VÙNG × 2 CỘT, KHAI RA CHỖ CHÚNG ĐANG NẰM ══
            # Bảng 18 con số `auto.BASELINE` là "da trẻ, nhẵn, không bị che thì đọc ra bao
            # nhiêu" cho từng vùng. Hôm nay chỉ có HAI hệ số nhân TOÀN CỘT là `auto_wrinkle_ref`
            # và `auto_occlusion_ref`; muốn hiệu chỉnh riêng một vùng thì không có đường nào.
            #
            # ĐO ĐƯỢC 02/08 (nhân đôi cột 1 của từng vùng, hoặc chia mười cột 2, rồi so slider
            # nếp nhăn mà `auto_params` đề xuất — demo_train_1/19/33 @1000px):
            #   · cột 1 (mức nền nếp nhăn) SỐNG ở 12/27 ca vùng×ảnh, đổi slider từ −0,96 tới
            #     −57,75 điểm. Vùng nào KHÔNG đổi là vùng mà slider của nó đang ở 0 sẵn.
            #   · cột 2 (mức nền che khuất) SỐNG: chia mười cột 2 của `eye_wrinkles` trên
            #     demo_train_33 đổi slider −23,32 điểm. Nhân đôi thì KHÔNG đổi gì — đúng như
            #     thiết kế, vì nhân đôi chỉ đẩy vùng ra XA cổng che khuất hơn nữa.
            #   · BỐN VÙNG CÓ TẦM VỚI TOÀN CỤC: `smile_line · marionette · perioral · cheek`
            #     là bốn vùng đo tuổi, nên vặn nền của MỘT trong bốn vùng đó làm đổi TOÀN BỘ
            #     mười thanh nếp nhăn — đo được: nhân đôi cột 1 của `marionette` trên
            #     demo_train_33 kéo cả mười thanh xuống (−9,0 tới −57,75). Năm vùng còn lại chỉ
            #     đổi đúng thanh của chính nó. Đây là thứ phải hiện trên Hub, vì nhìn cái tên
            #     "nền vùng cằm-má" không ai đoán được nó động tới thanh Trán.
            #
            # VÌ SAO CHƯA LÊN `EngineTuning`: `auto.py` đọc THẲNG `BASELINE[zone]`, không qua
            # `getattr(t, ...)`. Thêm 18 trường mà không sửa `auto.py` là dựng 18 NÚM CHẾT.
            # `auto.py` không nằm trong danh sách file được sửa của đợt này. Bản vá cần thiết
            # dài đúng hai dòng — xem báo cáo đợt 3.
            ParamSpec(
                key="auto_ridge_ref_zone", source="pending:auto.BASELINE cột 1",
                higher_vi="Nâng mức nền nếp nhăn CỦA MỘT VÙNG = bảo app 'da bình thường ở vùng "
                          "này vốn đã nhiều rãnh sẵn', nên nó đề xuất giảm nếp nhăn NHẸ TAY hơn "
                          "ở đúng vùng đó. Dùng khi một vùng cứ bị chỉnh quá tay trên mọi ảnh "
                          "của studio (thường là trán, nơi tóc rủ xuống làm mật độ đọc ra cao).",
                higher_en="Raising ONE ZONE's wrinkle baseline tells the app 'normal skin here "
                          "already has this much groove', so it proposes a GENTLER wrinkle "
                          "reduction for that zone only. Use it when one zone is consistently "
                          "overdone across a studio's whole output (usually the forehead, where "
                          "falling hair inflates the reading).",
                lower_vi="Hạ mức nền = app coi vùng đó là 'đáng lẽ phải nhẵn', nên đề xuất giảm "
                         "nếp nhăn MẠNH TAY hơn. Hạ quá thì vùng đó bị làm phẳng trên cả những "
                         "khuôn mặt vốn không có nếp nhăn nào.",
                lower_en="Lowering it makes the app treat that zone as 'ought to be smooth', so "
                         "it proposes a STRONGER reduction. Too low and the zone gets flattened "
                         "even on faces that have no wrinkles there.",
                warnings=(
                    _W("eq", "warn",
                       "BỐN vùng smile_line · marionette · perioral · cheek cũng là vùng ĐO "
                       "TUỔI: vặn nền của chúng đổi CẢ MƯỜI thanh nếp nhăn, không chỉ thanh của "
                       "vùng đó (đo được −9,0 tới −57,75 điểm trên demo_train_33).",
                       "The four zones smile_line · marionette · perioral · cheek are also the "
                       "AGE-READING zones: changing their baseline moves ALL TEN wrinkle "
                       "sliders, not just their own (measured −9.0 to −57.75 points on "
                       "demo_train_33).", 0),)),
            ParamSpec(
                key="auto_occl_ref_zone", source="pending:auto.BASELINE cột 2",
                higher_vi="Nâng mức nền CHE KHUẤT của một vùng = 'vùng này vốn luôn có thứ che "
                          "lên' (đuôi mắt lúc nào cũng có hàng mi), nên app khó kết luận nó "
                          "đang bị che hơn và vẫn tự chỉnh vùng đó. Nâng quá thì tóc rủ xuống "
                          "trán hay tay chống cằm không còn bị nhận ra, và app tự tin chỉnh đè "
                          "lên chúng.",
                higher_en="Raising ONE ZONE's occlusion baseline says 'something always covers "
                          "this area' (the eye corner always has lashes), so the app is less "
                          "likely to declare it occluded and keeps auto-adjusting it. Too high "
                          "and hair over the forehead or a hand on the chin stops being "
                          "recognised, and the app confidently edits over them.",
                lower_vi="Hạ mức nền = vùng DỄ bị kết luận 'đang bị che', và khi đó thanh của nó "
                         "GIỮ NGUYÊN giá trị preset thay vì được tự chỉnh — an toàn, nhưng hạ "
                         "quá thì phần tự động gần như không còn động tới vùng đó. Đo: chia "
                         "mười nền che khuất của `eye_wrinkles` trên demo_train_33 kéo thanh "
                         "xuống −23,32 điểm.",
                lower_en="Lowering it makes the zone EASILY declared 'occluded', and its slider "
                         "then KEEPS the preset value instead of being auto-set — safe, but too "
                         "low and the automatic pass effectively stops touching that zone. "
                         "Measured: dividing eye_wrinkles' occlusion baseline by ten on "
                         "demo_train_33 moved the slider −23.32 points."),
        ),
        subgroups=("Tự động",),
    ),

    # ─── 21/23 · logging · Nhật ký · 2 engine · 0 núm ──────────────────────────────────────────
    #
    # 04/09/2026 — LÀM XONG, `pending` → `active`. Ba thứ thiếu của bản cũ (không cấp độ, xoay
    # vòng hai file 5 MB, không che gì) nay có đủ; xem `engine/server/nhatky.py` và bộ kiểm
    # `engine/tests/test_logging.py` (24 phép, có đối chứng âm cho lưới che).
    EngineGroup(
        id="logging",
        title_vi="Nhật ký", title_en="Logging",
        desc_vi="Bốn cấp độ (DEBUG · INFO · CẢNH BÁO · LỖI), mặc định INFO, đổi bằng biến môi "
                "trường `RETOUCH_LOG_LEVEL`. Ghi ra `<dữ liệu app>/logs/engine.log`, xoay vòng "
                "5 file × 2 MB, và vẫn in ra màn hình đúng khuôn cũ. Đường dẫn ảnh của khách chỉ "
                "còn TÊN FILE, tên đăng nhập thành `~`, token/mật khẩu/cookie thành `***` — che "
                "ngay lúc ghi, vì chính file này là thứ nút «Gửi log» gói lên Desktop.",
        desc_en="Four levels (DEBUG · INFO · WARNING · ERROR), INFO by default, changed via the "
                "`RETOUCH_LOG_LEVEL` environment variable. Written to "
                "`<app data>/logs/engine.log`, rotated 5 files × 2 MB, still printed to stdout in "
                "the old format. Client photo paths are reduced to the FILENAME, the login name "
                "becomes `~`, tokens/passwords/cookies become `***` — redacted at write time, "
                "because this file is exactly what the “Collect logs” button zips to the Desktop.",
        status=ACTIVE,
        engines=(
            EngineRef(name="Bộ nhật ký", module="engine/server/nhatky.py",
                      status=ACTIVE, license="thuật toán thuần",
                      note_vi="Thuần thư viện chuẩn (`logging` + `RotatingFileHandler`), không "
                              "thêm phụ thuộc. File mang cấp độ + tên module; traceback đầy đủ "
                              "chỉ vào FILE, ra màn hình đúng một dòng gọn.",
                      note_en="Pure standard library (`logging` + `RotatingFileHandler`), no new "
                              "dependency. File lines carry level + module name; full tracebacks "
                              "go to the FILE only, stdout gets a single short line."),
            EngineRef(name="Nhật ký máy chủ", module="engine/server/service.py",
                      status=ACTIVE, license="thuật toán thuần",
                      note_vi="`log()` giữ nguyên chữ ký cũ (hơn ba chục chỗ gọi) và thêm hai cửa "
                              "`log_warn` · `log_err`. Cầu `logging` của `retouch/*` vẫn đổ về "
                              "cùng file, nay mang đúng cấp độ gốc (kể cả DEBUG).",
                      note_en="`log()` keeps its old signature (three dozen call sites) and gains "
                              "`log_warn` · `log_err`. The `logging` bridge from `retouch/*` still "
                              "lands in the same file, now with its real level (DEBUG included)."),
        ),
        params=(),
    ),

    # ─── 22/23 · debug · Chẩn đoán · 1 engine · 0 núm ──────────────────────────────────────────
    EngineGroup(
        id="debug",
        title_vi="Chẩn đoán", title_en="Debug",
        desc_vi="Các lớp phủ để nhìn thấy thứ engine đang thấy: khung mặt, mốc, khung xương. "
                "Kèm số liệu của lần dựng ảnh gần nhất (mất bao lâu, bắt được mấy mặt).",
        desc_en="Overlays that show what the engine sees: face frame, landmarks, skeleton. "
                "Plus stats from the most recent render (how long, how many faces).",
        status=ACTIVE,
        engines=(EngineRef(name="Lớp phủ khuôn mặt", module="retouch/pipeline.py", status=ACTIVE,
                           license="thuật toán thuần",
                           note_vi="Luật: KHÔNG hiển thị vòng oval thô của MediaPipe — nó thụt "
                                   "vào trong mép mặt thật và làm người xem tin nhầm.",
                           note_en="Rule: never draw MediaPipe's raw oval — it sits inside the "
                                   "true face edge and misleads whoever reads it."),),
        params=(),
    ),

    # ─── 23/23 · future_engines · AI sinh ảnh & phục hồi tại máy · 4 engine · 0 núm ────────────
    #
    # Id giữ `future_engines` vì app khoá theo nó (`hubDich.ts`, `ControlCenter.tsx`); tên hiển thị
    # nói đúng nội dung. Bài học chung với LaMa (xem `_LAMA`): một dòng khai sai trong sổ này KHÔNG
    # làm test nào đỏ — chỉ người đọc Trung tâm cấu hình bị lừa. Nên mỗi câu dưới đây đi kèm chỗ đo
    # lại được: đường sinh ảnh đo bằng `do:sdcpp:sinh` (engine + trọng số thật, số ở `note_vi` của
    # từng engine), bốn chế độ sinh ảnh là bốn mục của ô «Image generation mode» trong `AiPanel.tsx`.
    EngineGroup(
        id="future_engines",
        title_vi="AI sinh ảnh & phục hồi tại máy", title_en="Local AI Generation & Restoration",
        desc_vi="Các cỗ máy AI nặng của app, tất cả chạy thật tại máy: SINH ẢNH bằng `sd-cli` "
                "Metal + FLUX.2-klein-4B (không gửi ảnh ra mạng; tiến độ theo bước, Huỷ giết tiến "
                "trình, ảnh lên canvas rồi Giữ/Bỏ; kho 6,97 GB tải/xoá/dời ở Trung tâm cấu "
                "hình) với bốn chế độ ở tab AI — sinh từ lời, đổi phong cách ảnh (img2img), thay "
                "vùng tô (vẽ lại theo mặt nạ) và mở rộng canvas (hai chế độ sau còn gắn nhãn thử "
                "nghiệm: mép sinh ra có thể lộ hoặc lệch màu) — và hai thanh PHỤC HỒI CHI TIẾT "
                "mặt/da (RestoreFormer, tab Chỉnh chân dung).",
        desc_en="The app's heavy AI engines, all running locally for real: IMAGE GENERATION "
                "through Metal `sd-cli` + FLUX.2-klein-4B (no image leaves the machine; per-step "
                "progress, Cancel kills the process, the image lands on the canvas for "
                "Keep/Discard; the 6.97 GB store is downloaded/deleted/moved from the Config Hub) "
                "with four modes in the AI tab — text to image, restyle this photo (img2img), "
                "replace painted area (mask repaint) and expand canvas (the last two are labelled "
                "experimental: generated edges may show or differ in colour) — and the two DETAIL "
                "RESTORATION sliders for face/skin (RestoreFormer, Portrait Retouching).",
        status=ACTIVE,
        engines=(EngineRef(name="Sinh ảnh AI tại máy (sd-cli + FLUX.2-klein-4B)",
                           module="app/src-tauri/src/sdcpp.rs", status=ACTIVE,
                           license="MIT (sd-cli) + Apache-2.0 (trọng số)",
                           note_vi="Sinh ảnh ngay trên máy, ảnh không rời máy. Đo lại 05/09 "
                                   "(`do:sdcpp:sinh`, engine + trọng số thật): 256×256, 4 bước ⇒ "
                                   "18,3 s trọn lượt, trong đó nạp 7 GB mất 15,2 s và bốn nhịp "
                                   "vẽ 0,82–0,84 s; huỷ lúc đang nạp ⇒ sạch tiến trình trong 2 s "
                                   "(số 31/08 «5,86 s» là thời gian VẼ, không tính nạp). Trọng số "
                                   "6,97 GB (3 file, Apache-2.0), mặc định cạnh MiniMax-H3; đổi "
                                   "thư mục ở khối AI IMAGE ENGINE.",
                           note_en="Generates on this machine; images never leave it. Re-measured "
                                   "05/09 (`do:sdcpp:sinh`, real engine + weights): 256×256, 4 "
                                   "steps ⇒ 18.3 s end to end, of which loading 7 GB takes 15.2 s "
                                   "and the four drawing steps 0.82–0.84 s; cancelling during the "
                                   "load leaves no process within 2 s (the 31/08 \"5.86 s\" was "
                                   "drawing time only). Weights 6.97 GB (3 files, Apache-2.0), by "
                                   "default next to MiniMax-H3; the folder can be changed in the "
                                   "AI IMAGE ENGINE block."),
                 # Hai mục phục hồi dưới chạy bằng MỘT model và MỘT lượt suy diễn (`face_restore.py`);
                 # khác nhau ở MẶT NẠ và ở hệ số pha, không phải ở mạng.
                 EngineRef(name="Phục hồi chi tiết da",
                           module="engine/retouch/face_restore.py", status=ACTIVE,
                           license="Apache-2.0 (RestoreFormer)",
                           note_vi="Núm `restore.skin_detail` ở tab Chỉnh chân dung. CÙNG một "
                                   "lượt suy diễn với mục dưới, khác ở mặt nạ: chỉ vùng da của "
                                   "`faceparse.py` (đã trừ mắt/mày/môi/răng) và pha yếu một nửa "
                                   "— ở mức da ta muốn DỌN, không muốn THAY. Vẫn không phải "
                                   "đường sinh ảnh ở trên: nó sinh ảnh MỚI, còn cái này dựng lại "
                                   "kết cấu của chính tấm ảnh đang có.",
                           note_en="The `restore.skin_detail` slider in Portrait Retouching. It "
                                   "shares ONE inference with the entry below and differs only "
                                   "in the mask: the skin plane from `faceparse.py` (eyes, brows, "
                                   "lips and teeth already excluded) at half strength — on skin "
                                   "we want a CLEAN-UP, not a REPLACEMENT. Still not the "
                                   "generation engine above: that one makes NEW images, this one "
                                   "rebuilds the texture of the photo you already have."),
                 EngineRef(name="Phục hồi chi tiết khuôn mặt",
                           module="engine/retouch/face_restore.py", status=ACTIVE,
                           license="Apache-2.0 (RestoreFormer)",
                           note_vi="RestoreFormer ONNX 292 MB ở kho chung, tải trong Trung tâm "
                                   "cấu hình. Căn mặt về 512 theo năm mốc FFHQ, dán trả bằng mặt "
                                   "nạ mềm + khớp tông + bù tần cao nên KHÔNG có đường viền. "
                                   "SỬA SỐ 04/09 (mũi rà soát): con số cũ «1,15 s mỗi mặt» là "
                                   "MỘT LƯỢT SUY DIỄN trần, không phải cái người dùng chờ. Chạy "
                                   "lại `check:facerestore` hai lượt trên ảnh 45 MP một mặt: "
                                   "**2,17 s và 2,47 s** trọn việc (dò mặt + căn + suy diễn + "
                                   "dán trả), RAM đỉnh 3 024 → 3 597 MB. Trần gate là 8 s. "
                                   "CodeFormer và GFPGAN bị LOẠI vì giấy phép phi thương mại — "
                                   "cớ ấy NAY ĐÃ MỞ LẠI (Đại ca chốt 04/09: app không thương "
                                   "mại), nên nếu cần chất lượng cao hơn thì hai model kia là "
                                   "ứng viên hợp lệ; đọc khối đầu `face_restore.py` trước khi "
                                   "định đổi.",
                           note_en="RestoreFormer ONNX, 292 MB in the shared model folder, "
                                   "downloaded from the Config Hub. Faces are aligned to 512 on "
                                   "the five FFHQ landmarks and pasted back with a feathered "
                                   "mask, tone matching and high-frequency restitution, so there "
                                   "is NO seam. FIGURE CORRECTED 04/09 (audit pass): the old "
                                   "\"1.15 s per face\" was a bare inference, not what the user "
                                   "waits for. Two fresh `check:facerestore` runs on a 45 MP "
                                   "one-face image: **2.17 s and 2.47 s** end to end (detect + "
                                   "align + infer + paste back), peak RAM 3,024 → 3,597 MB; the "
                                   "gate ceiling is 8 s. CodeFormer and GFPGAN were REJECTED on "
                                   "non-commercial licence terms — that objection is NOW LIFTED "
                                   "(04/09: this app is not commercial), so both are valid "
                                   "candidates if higher quality is wanted; read the header of "
                                   "`face_restore.py` before swapping the model.")),
        params=(),
    ),
)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# SERIALISE — trạng thái ĐO lúc serve, không phải khai lúc viết file
# ═════════════════════════════════════════════════════════════════════════════════════════════

def _model_state(name: str | None) -> dict[str, Any]:
    """
    Model có thật trên đĩa không, và bao nhiêu byte.

    Đi hỏi đĩa mỗi lần chứ không nhớ: một file model bị xoá giữa phiên thì Hub phải nói ra ngay,
    chứ không tiếp tục khoe một dấu tích xanh của lần khởi động trước.
    """
    if not name:
        return {"present": None}
    p = MODELS / name
    try:
        return {"present": p.is_file(), "bytes": p.stat().st_size if p.is_file() else 0}
    except OSError:
        return {"present": False, "bytes": 0}


def _engine_json(e: EngineRef) -> dict[str, Any]:
    return {"name": e.name, "module": e.module, "status": e.status, "license": e.license,
            "model_file": e.model_file, "note_vi": e.note_vi, "note_en": e.note_en,
            **_model_state(e.model_file)}


def _param_json(p: ParamSpec) -> dict[str, Any]:
    return {"key": p.key, "source": p.source, "wired": p.wired,
            "higher_vi": p.higher_vi, "higher_en": p.higher_en,
            "lower_vi": p.lower_vi, "lower_en": p.lower_en,
            "warnings": [{"when": w.when, "value": w.value, "level": w.level,
                          "msg_vi": w.msg_vi, "msg_en": w.msg_en} for w in p.warnings]}


def snapshot() -> dict[str, Any]:
    """
    Toàn bộ sổ dưới dạng JSON cho `GET /registry`.

    KHÔNG kèm giá trị núm và KHÔNG kèm dải min/max — hai thứ đó đã đi ra qua `GET /tuning`.
    Giao diện ghép hai bảng bằng `key`. Không con số nào tồn tại ở hai nơi.
    """
    groups = []
    for g in REGISTRY:
        groups.append({
            "id": g.id,
            "title_vi": g.title_vi, "title_en": g.title_en,
            "desc_vi": g.desc_vi, "desc_en": g.desc_en,
            "status": g.status,
            "engines": [_engine_json(e) for e in g.engines],
            "params": [_param_json(p) for p in g.params],
            "subgroups": list(g.subgroups),
        })
    return {"groups": groups, "n_groups": len(groups),
            "n_params": sum(len(g.params) for g in REGISTRY)}


def coverage() -> dict[str, Any]:
    """
    Núm nào của `tuning.py` CHƯA được nhóm nào nhận — phép tự kiểm của sổ này.

    Tồn tại vì một sổ tra cứu thiếu sót thì tệ hơn không có: người dùng mở Hub, không thấy núm
    mình cần, và kết luận app không cho chỉnh thứ đó. Bộ kiểm gọi hàm này và bắt phải rỗng.
    """
    known = {p.key for g in REGISTRY for p in g.params if p.source == "tuning"}
    all_keys = {k["key"] for k in EngineTuning.schema()}
    return {"missing": sorted(all_keys - known),
            "extra": sorted(known - all_keys),
            "n_tuning": len(all_keys), "n_mapped": len(known & all_keys)}
