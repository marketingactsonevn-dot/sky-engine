"""
Ghép chuỗi xử lý — nơi 5 module rời trở thành một engine.

=================================================================================================
THỨ TỰ LÀ MỘT PHẦN CỦA THUẬT TOÁN, KHÔNG PHẢI TUỲ Ý
=================================================================================================
    1  giải mã              →  float32 BGR 0..1
    2  màu & tone              ở KHÔNG GIAN LINEAR, rồi trả về gamma
    3  face mesh + mask        CHẠY MỘT LẦN, CACHE — xem masks.MaskCache
    4  tông da (unify)         đều MÀU trước, để bước dò đốm không bắt nhầm mảng loang
    5  xoá khuyết điểm         trước khi làm mịn, nếu không mụn bị tán ra thành vệt mờ
    6  nếp nhăn                dải tần trung, trước khi lớp low bị làm phẳng
    7  làm mịn da              frequency separation
    8  bóng dầu, quầng thâm    sau khi da đã đều
    9  dodge & burn            tạo khối trên nền da đã sạch
   10  local contrast          texture / clarity — NGƯỢC CHIỀU làm mịn, nên phải sau nó
   11  bóp mặt (MLS)           LUÔN CUỐI. Warp resample pixel; làm trước thì texture đã bị
                               nội suy và mọi bước trên chạy trên dữ liệu đã nhoè.
   12  grain + xuất            trả lại nhiễu, clip MỘT LẦN DUY NHẤT
   13  hình học                xoay / lật / cắt — SAU CẢ BƯỚC 11. Xem `geometry.py`: mọi toạ độ
                               trong `faces` và mọi `MaskCache` dựng trên ảnh CHƯA xoay, nên
                               xoay sớm là vứt cache (435ms/nấc thanh Angle) và cắt nhầm chỗ.

Đổi thứ tự hai bước bất kỳ đều cho ảnh khác — đây không phải danh sách việc cần làm, nó là
thuật toán.

=================================================================================================
HAI BẬC CHẤT LƯỢNG
=================================================================================================
    'fast'   preview khi kéo slider. Được phép xấp xỉ (bilateral thu nhỏ, bỏ bước đắt).
    'exact'  export. Không xấp xỉ gì cả.

Có hai bậc vì hai đường đi có ràng buộc trái ngược: preview phải phản hồi dưới ~100ms trên
proxy 1600px, còn export chạy trên 44.8 MP và người dùng chấp nhận chờ. Ép một bậc phục vụ cả
hai là hoặc preview giật, hoặc export kém hơn mức máy làm được.

NHƯNG hai bậc PHẢI RA GẦN NHƯ CÙNG MỘT ẢNH, nếu không người dùng duyệt một đằng nhận một nẻo.
Cổng canh điều đó ở CÙNG khổ là `tests/test_duyet_sao_xuat_vay.py` (`npm run check:motcua`: hai cửa
preview↔xuất trùng bit); khoảng cách GIỮA HAI KHỔ (preview so với bản gốc thu nhỏ) do bàn đo
`engine/bench/compare_quality.py` đo.
"""

from __future__ import annotations

import dataclasses
import errno
import hashlib
import json
import logging
import math
import os
import re
import threading
import time
import weakref
from collections import OrderedDict
from pathlib import Path
from typing import Any, Callable, NamedTuple

import cv2
import numpy as np
# numpy 2 nạp `numpy.random` LƯỜI — lần đầu ở `core._truong_gauss` (hạt khớp da) là 18–23 ms ngay giữa khung kéo Da thứ
# hai (vết native 3.5: `importlib` < `_truong_gauss`, bước grain 22,8 so ~2 ms). Nạp ở đây = trả MỘT lần lúc engine khởi động.
import numpy.random  # noqa: F401,E402

from . import (analyzer, anatomy, auto, background, blemish, color, contour, design,
               dodgeburn, faceregions, freqsep, geometry, landmarks, makeup, mascara, masks, noise,
               nostril, reshape, sharpen, skintone, strayhair, subject, vignette, wrinkle)
from . import healing, liquify, localmask, nhip_keo
from . import bw   # HM-RT-05: đen trắng sáu kênh — bước hoàn thiện muộn, xem `_hoan_thien_muon`
from . import cbdl   # HM-RT-21: mịn da đa tầng — phương pháp thứ hai của thanh `freq_sep`, bước «smooth»
from . import defringe   # HM-RT-23: khử viền màu tím/lục quanh mép tương phản cao, bảo vệ da & môi
from . import localadj   # HM-RT-08: lớp chỉnh cục bộ gradient/tròn — xem bước «localadj» trong `_portrait`
from . import spotpick   # SPOT-01 (18/09): chọn từng đốm — thuần stdlib, xem đầu file ấy
from . import giai_ma_sau   # HM-RT-33/KT-28: giải mã sâu cho công thức ≥ 7 — xem đầu file ấy
from .preview_memo import MemoAnh
#: Phục hồi chi tiết (04/09). Import ở tầng module CHỨ KHÔNG trong hàm: nó chỉ kéo cv2/numpy —
#: onnxruntime và 292 MB trọng số nằm sau `_session()` nạp lười, nên dòng này không tốn gì cho
#: một lô không bật núm nào. Cùng lệ `upscale` mà `_phong_to_ai` đã dựng.
from . import face_restore
#: Phục hồi tóc (05/09). Cùng lệ: chỉ cv2/numpy, mặt nạ tóc hỏi `makeup.hair_alpha` (memo theo
#: ảnh trong `frame_cache`), không có model nào nạp thêm.
from . import hairrestore
# Bí danh `exif_mod`: `exif` là tên BIẾN cục bộ ở `_ghi_file_xuat`/`_chen_app_jpeg` (khối EXIF
# đang ghi). Nhập thẳng tên `exif` là hai nghĩa cho một chữ trong cùng một file.
from . import exif as exif_mod
from .core import (add_grain, bipolar, imread, imwrite, measure_noise, norm, pbands, pmap,
                   proxy_size, to_float, to_u8)
from .params import (PIPELINE_VERSION_HEADPOSE_CANONICAL, PIPELINE_VERSION_FACE_SIZE_LOCAL, PIPELINE_VERSION_NEP_TRUOC_MAU, PIPELINE_VERSION_PHUC_HOI_TRUOC_MAU,
                     PIPELINE_VERSION_VA_MUN_TRUOC_MAU, PIPELINE_VERSION_MAT_LON_RAW_SAU, PIPELINE_VERSION_BAN_8,
                     RetouchParams, pipeline_version_of, preset_for)
from .tuning import DEFAULT, EngineTuning
from . import mmapalloc
from . import ramtran   # trần phiên theo RAM máy (hiệu năng 04/09) — thuần stdlib, không cv2
from .ghi_ben import chot_file_ben, ghi_ben   # HM-KT-23: ép đĩa trước/sau đổi tên — thuần stdlib
from . import huy_preview   # HM-KT-06: sổ lượt /preview đang tính (huỷ ở ranh bước) — thuần stdlib
# Phóng to AI (04/09). Import ở TẦNG MODULE được, không như onnxruntime của LaMa: `upscale` chỉ
# kéo cv2/numpy/ramtran — thứ file này đã có. Session ORT vẫn nạp LƯỜI bên trong nó, nên lô nào
# không bật «Phóng to» thì không trả một byte RAM nào cho 64 MB trọng số.
from . import upscale
#: Ánh sáng 3D (04/09). Cùng lệ `upscale`/`face_restore`: import ở tầng module chỉ kéo
#: cv2/numpy/ramtran, còn 99 MB trọng số và onnxruntime nằm sau `_session()` nạp lười — lô nào
#: không kéo hai núm ánh sáng thì không trả một byte nào cho nó.
from . import relight
# SH-08: hàm thuần stdlib ở server/ — engine/ nằm trên sys.path (service.py & tests đều chèn).
from server.quyen_tcc import giai_thich_loi_quyen
from server import ap_luc_ram   # TAY-A12: bậc áp lực bộ nhớ của máy (đo) — thuần stdlib

# Bộ cấp phát mmap cho mảng ≥ 32 MB (EN-03) — cắm NGAY khi pipeline nạp, trước mọi mảng lớn.
# Không cắm được thì engine chạy y như cũ (hàm tự nuốt lỗi và ghi log).
mmapalloc.install()

#: Nhật ký phía SERVER. Engine chạy sau một endpoint HTTP, nên một lỗi bị nuốt trong overlay
#: chẩn đoán là một lỗi KHÔNG AI THẤY: người dùng chỉ thấy lớp vẽ đè trông "hơi sai", còn máy
#: thì im lặng. `landmark_overlay` là chỗ đã trả giá đúng như vậy — xem khối contour ở đó.
_LOG = logging.getLogger(__name__)

PREVIEW_MAX = 1600
_STRAYHAIR_SUBJECT_KEY = "strayhair:subject_coarse"
_STRAYHAIR_SUBJECT_TAG_KEY = "strayhair:subject_cache_tag"


def _cached_strayhair_subject(path: str | Path, amount: float) -> np.ndarray | None:
    """Chỉ lấy BiRefNet prior đã có; slider 0 và cache lạnh đều không phát sinh inference."""
    if float(amount) <= 0.0:
        return None
    try:
        return subject_at(path, compute=False)
    except Exception:
        # Prior phụ không được làm hỏng preview hoặc đường detector cổ điển.
        return None


# =================================================================================================
# Chuỗi xử lý
# =================================================================================================
#
# ┌───────────────────────────────────────────────────────────────────────────────────────────┐
# │ THÊM MỘT BƯỚC MỚI THÌ ĐỤNG ĐÂU — TÁM CHỖ, VÀ HAI TRONG SỐ ĐÓ QUÊN LÀ IM LẶNG              │
# └───────────────────────────────────────────────────────────────────────────────────────────┘
#
# VÌ SAO CÓ DANH SÁCH NÀY. Thêm một THAM SỐ vào nhóm đã có thì máy tự dạy: vân tay lược đồ
# `DOAN_PORTRAIT.van_tay` làm engine chết lúc import và in đúng việc phải làm, `registry.ParamSpec`
# kiểm tên núm lúc import, `tests/test_wired_knobs.py` canh bệnh «có thuật toán, xanh test,
# không ai gọi». Nhưng thêm một BƯỚC (stage) mới thì KHÔNG có bảng khai nào cả — bước sống
# thành một khối `if` viết tay bên trong `_portrait`, và tám chỗ dưới đây không chỗ nào suy ra
# được từ chỗ nào. Rà 26/08/2026 đếm ra đúng tám; danh sách này là để không ai phải đếm lại.
#
# VIẾT THEO TÊN, KHÔNG THEO SỐ DÒNG — có lý do đã trả giá: cùng ngày rà, `registry.py` bị bắt
# 12/14 trích dẫn `file.py:NNN` đã trôi thành sai (một cái lệch 3 602 dòng). Số dòng rữa theo
# mọi lần chèn một chú thích ở phía trên. Tên thì không.
#
#   ① KHỐI `if` TRONG `_portrait` — chỗ bước thật sự chạy, kèm một lời `step("<tên>")`.
#      Quên: không thể quên, vì không viết thì bước không tồn tại.
#
#   ② `_BUOC_APPLY` — tuple mốc dịch tên `step()` sang phần trăm thanh tiến trình (KHÔNG ghi số
#      mốc ở đây: bản cũ ghi «21» trong khi tuple đã 24, rồi thiếu luôn `vanep` — sổ tay trôi).
#      ⚠ QUÊN LÀ IM LẶNG. Không lỗi, không log: `_moc_apply` chỉ đơn giản không tìm thấy tên
#      trong tuple nên giữ nguyên frac cũ. Triệu chứng là thanh tiến trình ĐỨNG IM suốt bước
#      mới — người dùng kết luận app treo. Chính vì «bước lạ giữ nguyên frac gần nhất, không
#      vỡ» mà nó không kêu một tiếng nào. MÁY CANH từ HM-RT-32: `tests/test_khai_buoc.py`.
#
#   ③ `DOAN_PORTRAIT.doc` — khai nhóm params nào mà PHẦN TRƯỚC ĐIỂM CẮT PortraitCache đọc.
#      Bước mới đọc một nhóm đang khai `()` («prefix không đọc gì») thì lời khai thành sai.
#
#   ④ `DOAN_PORTRAIT.van_tay` — vân tay lược đồ của chín nhóm nguy hiểm.
#      Quên KHÔNG im: engine đẩy cả nhóm vào khoá và ghi `_LOG.error`, `portrait_key_audit()`
#      phơi ra cho CI. Chậm và ồn, chứ không nhanh và sai. Đây là chiều an toàn — đừng «sửa».
#
#   ⑤ CHỌN PHÍA CỦA ĐIỂM CẮT PortraitCache — bước mới đứng TRƯỚC hay SAU điểm cắt (ngay trước
#      khối «BÓP MẶT» của `_stages`).
#      ⚠ QUÊN LÀ IM LẶNG, VÀ ĐÂY LÀ CÁI ĐẮT NHẤT. Đặt một bước ĐỌC nhóm X vào phía trước điểm
#      cắt trong khi `doc` khai X là `()` ⇒ khoá đoạn chân dung không mang X ⇒ kéo thanh X
#      trúng ô đệm và ĐỆM TRẢ ẢNH CŨ. Không ngoại lệ, không log, chỉ là người dùng kéo một
#      thanh và ảnh đứng im. Xem trọn khối `DANH SÁCH "KHÔNG VÀO KHOÁ"` ngay trên `DOAN_PORTRAIT`
#      — nó khai theo chiều ngược lại chính vì lớp lỗi này, và `tests/test_cache_key_fields.py`
#      tiêm đúng bug ấy để chứng minh lưới bắt được.
#
#   ⑥ `params.py` — trường/nhóm mới trên cây `RetouchParams`. Đó là schema của FILE PRESET, nên
#      còn kéo theo `_split_legacy_keys` nếu là đổi tên. Preset cũ phải mở được ở bản mới.
#      Trường của nhóm CHUỖI MÀU phải khai `metadata=khai(...)` (loại phép, HM-RT-25 — luật ở đầu
#      `khai_loai.py`); quên thì chậm chứ không sai, và `check:retouch:khai-loai` đỏ đúng tên.
#
#   ⑦ `tuning.py` + `registry.py` — núm vặn được và ô của nó trong Trung tâm cấu hình. Hai file
#      này có cổng riêng ném lúc import, nên quên ở đây là ồn, không im. Ồn ở ĐÂU thì phải nói
#      cho đúng (đo 26/08/2026): `service._registry_get` import `retouch.registry` LƯỜI, nên tiếng nổ
#      rơi vào lượt `GET /registry` đầu tiên — HTTP 500, một màn hình Trung tâm cấu hình chết,
#      engine vẫn lên và `/health` vẫn 200. Đi tìm nó trong log lúc boot là không thấy.
#
#   ⑧ `app/src/lib/types.ts` — bản sao TypeScript của cây params. Lệch là front-end gửi lên một
#      preset mà engine bỏ qua khoá lạ (`from_dict` cố ý bỏ qua) — im lặng ở cả hai đầu.
#
# QUÊN ② HOẶC ⑤ THÌ KHÔNG CÓ LỖI NÀO CẢ. Đó là toàn bộ lý do danh sách này tồn tại — repo đã
# trả giá đúng lớp lỗi im lặng ấy NĂM VỤ TRONG BẢY NGÀY (xem khối «BẢN KHAI CỦA ĐOẠN», mục kể
# năm commit). Sáu chỗ còn lại đều có máy canh; hai chỗ này trước HM-RT-32 chỉ có danh sách này.
# TỪ HM-RT-32 CẢ HAI ĐỀU CÓ MÁY, đi chung một cổng `npm run check:retouch:khai-buoc`:
# ② `tests/test_khai_buoc.py` (AST: tên `step()` ⟺ `_BUOC_APPLY`) · ③④ `tests/test_doan_khai.py` ·
# ⑤ `tests/test_cache_key_fields.py` · ⑦ `tests/test_registry.py` · ⑧ `tests/test_param_wiring.py`.
# Bước mới ĐỔI MÀU còn một chỗ thứ chín: đường GPU của đoạn Camera Raw (`color_gpu.py`) — phải tính
# được trường mới, hoặc khai lý do rơi CPU trong `color_gpu.du_dieu_kien`; `tests/test_gpu_khai.py`
# bật riêng từng trường của `ColorParams`, chạy hai đường và đỏ khi GPU lệch quá trần đã đo.
# =================================================================================================


class _PhanTichLuoi:
    """
    Uỷ quyền LƯỜI cho `analyzer.analyze` — tính đúng MỘT lần, ở lần đọc thuộc tính đầu tiên.

    VÌ SAO (E4 27/08): trong `_stages`, `analysis` được dựng cho MỖI mặt nhưng chỉ bốn stage
    đọc nó, và cả bốn đều tự thoát sớm khi thanh của mình ở 0. Với preset không đụng nhóm
    chân dung (ca thật: ảnh 60,2 MP của Đại ca — chỉ LUT + reshape + heal + tách nền), lượt
    XUẤT vẫn trả 3,6 s cho analyze (mc.skin + detector tóc/mụn/nostril) rồi vứt. Các chỗ đọc
    đã gate theo đúng thoát-sớm của từng callee, nên lớp này chỉ còn nhiệm vụ: AI ĐỌC THÌ
    MỚI TÍNH, và tính bằng đúng bộ đối số bất biến đã đóng gói trong closure.

    KHÔNG phải cache xuyên khung: đời sống của nó là MỘT lượt `_stages` cho MỘT mặt, y như
    biến `analysis` cũ; kết quả thật vẫn nằm trong memo `retouch_analysis:v1` của MaskCache
    như trước, nên đường preview (Session.warm đã đắp memo) không đổi một nhịp nào.

    `editable` có cửa RIÊNG (`goi_ed`, làn RP 26/09): làm mịn da chỉ đọc head ấy — đọc nó không
    được đánh thức tóc con + mụn (159 ms ở khổ tạm của phiên nháp chưa phân tích). Cùng memo với
    `analyze` ⇒ cùng một mảng dù đi cửa nào trước.
    """

    __slots__ = ("_goi", "_goi_ed", "_kq")

    def __init__(self, goi, goi_ed=None):
        self._goi = goi
        self._goi_ed = goi_ed
        self._kq = None

    def __getattr__(self, ten):
        # Chỉ rơi vào đây với thuộc tính KHÔNG có trên proxy (mọi head của RetouchAnalysis);
        # `_goi`/`_kq` là slot nên không đệ quy.
        if self._kq is None:
            if ten == "editable" and self._goi_ed is not None:
                return self._goi_ed()
            self._kq = self._goi()
        return getattr(self._kq, ten)


#: TRẠM VÁ CỤM MỤN LỚN ĐỨNG TRƯỚC BƯỚC MÀU (CORE-01b) — **THỨ TỰ LÀ DỮ LIỆU CỦA CÔNG THỨC** (19/09).
#:
#: Ai chọn thứ tự: `params.pipeline_version` (xem khối «Phiên bản ngữ nghĩa xử lý» trong `params.py`).
#:   · bản 1 (`PIPELINE_VERSION_LEGACY`, MẶC ĐỊNH của mọi dữ liệu thiếu trường) = thứ tự của bản 1.9
#:     TỪNG BIT: nhánh LaMa cụm lớn nằm trong `blemish.remove` (SAU màu), và đường nào không đưa
#:     `caches` (XUẤT · `compare_quality` · bench · test) tự dựng `MaskCache` từ mảnh cắt ảnh ĐÃ QUA
#:     màu. Mỗi cú chốt màu trả thêm một lượt suy luận 512² (1 349 ms đo trên demo_train_19 @1600).
#:   · bản 2 (`PIPELINE_VERSION_VA_MUN_TRUOC_MAU`) = thứ tự mới: trạm chạy trước màu, và cả ba đường dò
#:     đốm trên ảnh NGUỒN. Lý do, bảng số và cái giá pixel viết ở khối «VÁ CỤM MỤN LỚN» trong `_portrait`.
#:
#: KHÔNG CÓ CÔNG TẮC TIẾN TRÌNH NÀO (không biến môi trường, không biến module, không đối số ép): lật
#: một hằng tiến trình là đổi pixel của MỌI công thức đã lưu cùng lúc — đúng điều bản giao không được
#: làm. Công thức cũ mang bản 1 (thiếu trường ⇒ bản 1), công thức mới do app đóng dấu bản HIỆN HÀNH
#: (`PIPELINE_VERSION_CURRENT`), và engine đọc đúng một chỗ: `pipeline_version_of`. Test/bàn đo muốn
#: thứ tự nào thì đặt `pipeline_version` lên công thức — cùng một cửa với sản phẩm.
#:
#: `apply` (và `render_tuong_tac`) VIẾT LẠI `pipeline_version` ĐÃ CHUẨN HOÁ vào công thức trước khi làm
#: gì khác, nên mọi khoá phía dưới (`DOAN_GEOM`/`DOAN_PORTRAIT`/hai ô da/sổ kẹp — tất cả dựng từ
#: `fields(params)`) mang đúng thứ tự đã chạy. §C-57 cũ («công tắc không vào khoá, lật giữa chừng thì
#: phải vứt ô») hết hiệu lực: thứ tự NAY LÀ một trường của công thức, và nó VÀO khoá.


def la_thu_tu_moi(params: RetouchParams) -> bool:
    """Công thức này (ĐÃ qua `apply`, tức đã mang thứ tự hiệu lực) có chạy trạm vá trước màu không."""
    return pipeline_version_of(params) >= PIPELINE_VERSION_VA_MUN_TRUOC_MAU


def apply(bgr: np.ndarray, params: RetouchParams, tuning: EngineTuning | None = None,
          *, quality: str = "exact", draft: bool = False, lama_nen: "bool | None" = None,
          faces: list[landmarks.Face] | None = None,
          caches: list | None = None, anchor: geometry.Anchor | None = None,
          backdrop=None, subject_alpha=None, skin_field=None,
          reshape_caches: list | None = None, frame_cache: dict | None = None,
          skip_crop: bool = False, progress=None,
          geom_cache: "GeomCache | None" = None,
          portrait_cache: "PortraitCache | None" = None,
          omemo: "OMemoPhien | None" = None,
          token: "TokenNgoai | None" = None,
          detect_subject: bool = True,
          gate_canvas: "Callable[[], np.ndarray] | None" = None,
          diem_neo: "tuple[str, np.ndarray] | None" = None,
          canh_goc: "int | None" = None) -> np.ndarray:
    """
    Áp toàn bộ chuỗi lên một ảnh float32 BGR 0..1. Trả về mảng mới.

    `canh_goc` (HM-RT-20) — cạnh dài của ẢNH GỐC trên đĩa (px). Chỉ làm nét giải chập (`rld`) đọc:
    bán kính của nó đo bằng điểm ảnh gốc (`sharpen.sigma_rl`). Hai đường sản xuất (`Session.render`,
    `_render_full`) truyền từ `meta`; bỏ trống = khung này là ảnh gốc (bench, test, gọi trần).

    `gate_canvas` — hàm không đối số trả TẤM CHUẨN của cổng tóc con cho ảnh nguồn này
    (`gate_canvas_at(path)`), đưa thẳng xuống `strayhair.user_edits`. Đường sản xuất
    (`Session.render`, `_render_full`) BẮT BUỘC truyền: thiếu nó thì cổng dựng tấm từ chính `bgr`,
    và vùng cọ tô thêm được vá ở khổ xem ≠ 1600 không còn là vùng bản xuất vá (xem
    `strayhair._gate_canvas`). Chỉ bị gọi khi có nét TÔ THÊM của nhóm 'cleanup'.

    `faces` VÀ `caches` truyền vào được, và trên đường preview thì BẮT BUỘC phải truyền —
    xem `Session`. Dựng lại MaskCache mỗi lần gọi là mất 435ms ở 1600px, tức là mỗi lần kéo
    slider phải trả lại toàn bộ chi phí mà cache sinh ra để tránh.

    `anchor` cũng vậy, và vì một lý do KHÁC `faces`: nó phải đo ở khổ chuẩn 1024px để preview
    và export xoay cùng một góc (xem `geometry`). Không truyền thì hàm tự đo — đúng nhưng mất
    thêm 22ms mỗi lần gọi, ngang một khung preview, nên đường preview phải truyền.

    `geom_cache` là ĐỆM CHO TAB CẮT ẢNH — xem `GeomCache`. Chỉ đường preview truyền; đường xuất
    file cố ý không, vì nó chạy đúng một lần cho mỗi ảnh nên không có gì để đệm.

    `omemo` là BỘ Ô MEMO K=1 CỦA PHIÊN (UNIFY PHA 3) — xem `OMemoPhien`. Cùng hợp đồng với hai
    ô trên: chỉ đường preview truyền. Bỏ trống (đường xuất `_render_full`, `compare_quality`,
    bench, test) là ba memo dùng ô dự bị toàn-tiến-trình như trước pha 3 — KHÔNG đổi một bit
    nào của bản xuất, và đó là ràng buộc chứ không phải tiện tay: đường xuất không có phiên
    nào để gắn vòng đời, mà chế một ô tạm cho nó là trả thêm 61 MB cho một lượt chạy đúng
    một lần.

    `token` là TOKEN MẢNG NGOÀI (UNIFY PHA 4) — xem `TokenNgoai`. Nó vào KHOÁ của hai ô đệm
    khung, thay cho các lời gọi `cache.clear()` rải rác trong `Session._render_locked` trước
    pha 4 (prior tóc con đổi, matte về). Bỏ trống = mọi token là `None`, tức đường xuất/test
    giữ nguyên hành vi cũ từng bit; hai ô đệm chỉ đường preview truyền nên đó là đường DUY
    NHẤT token có nghĩa.

    `portrait_cache` là ĐỆM CHO TAB BÓP MẶT — xem `PortraitCache`. Cùng hợp đồng, chỉ khác chỗ
    cắt: `geom_cache` cắt sau TOÀN BỘ `_stages`, `portrait_cache` cắt giữa nó (sau makeup, trước
    warp). Hai ô LỒNG NHAU chứ không loại trừ nhau: một cú kéo crop trúng `geom_cache` và không
    chạm tới `portrait_cache`; một cú kéo reshape trật `geom_cache` rồi trúng `portrait_cache`.

    HÀM NÀY CHIA LÀM HAI, VÀ CHỖ CHIA LÀ CÓ NGHĨA:
        `_stages()`  toàn bộ chuỗi cho tới hết blend `master_amount`
        phần đuôi    hình học + vignette — hai bước DUY NHẤT đứng sau, và là hai bước duy nhất
                     mà tab Cắt ảnh đụng tới
    Nhờ vậy một cú kéo trong tab Cắt ảnh chỉ chạy lại phần đuôi. Đuôi vẫn nằm ở ĐÂY, không bị
    chép sang `Session`, nên preview và export vẫn không thể lệch nhau — đúng ràng buộc ghi ở
    khối "HÌNH HỌC: SAU TẤT CẢ" bên dưới.
    """
    t = tuning or DEFAULT
    step = (lambda s: progress(s)) if progress else (lambda s: None)

    # ── THỨ TỰ CHUỖI: CHỐT MỘT LẦN, VIẾT VÀO CHÍNH CÔNG THỨC (CORE-01b, 19/09) ─────────────────
    # Từ dòng này trở xuống chỉ có MỘT vật mang thứ tự: `params.pipeline_version`, ĐÃ CHUẨN HOÁ
    # (thiếu/rác ⇒ bản 1, lớn hơn bản engine biết ⇒ bản mới nhất) và gấp vào công thức ngay đây, nên
    # mọi khoá ô đệm dựng từ `fields(params)` phía dưới mang đúng thứ tự đã chạy — không có ô nào giữ
    # pixel của thứ tự này dưới khoá của thứ tự kia. `replace` là bản sao NÔNG (các nhóm con dùng
    # chung) — đủ, vì chuỗi không bao giờ ghi vào params.
    _tt = pipeline_version_of(params)
    if params.pipeline_version != _tt:
        params = dataclasses.replace(params, pipeline_version=_tt)

    # KẸP DO CÔNG THỨC MÀU GÂY RA — dọn sổ đầu mỗi lượt dựng (xem `_ti_le_kep_moi`). `None` =
    # «lượt này KHÔNG chạy bước màu» (trúng ô đệm, hoặc công thức không có nhóm màu nào), khác
    # hẳn `0.0` = «có chạy, và không kẹp thêm pixel nào». `_render_preview_than` phân biệt hai
    # cái đó: cái đầu phải đi tra lại số cũ của CÙNG công thức, cái sau là câu trả lời thật.
    _KEP_TLS.moi = None

    # ── Neo khuôn mặt cho bước hình học: đo TRÊN ẢNH GỐC, TRƯỚC BƯỚC MÀU ─────────────────
    # Trước bước màu là bắt buộc, không phải tiện tay: `Session` đo neo này trên `self.bgr`
    # tức ảnh vừa đọc từ đĩa. Nếu ở đây lại đo trên `out` sau khi đã chỉnh màu thì hai đường
    # đưa hai tấm ảnh khác nhau cho MediaPipe, và góc xoay lệch nhau — đúng cái mà việc chuẩn
    # hoá về 1024px vừa dập tắt. Truyền `bgr` thẳng, không `to_float`: ở 44.8 MP một bản sao
    # float32 là 537 MB, mà `face_anchor` thu nhỏ về 1024px ngay dòng đầu.
    #
    # NGOÀI cửa đệm: neo là thứ bước hình học cần, mà bước hình học chạy ở MỌI lượt kể cả lượt
    # trúng đệm.
    if anchor is None and (params.crop.eye_alignment or params.crop.subject_locate):
        step("anchor")
        anchor = geometry.face_anchor(
            bgr, sap_truoc_cat=pipeline_version_of(params) >= PIPELINE_VERSION_MAT_LON_RAW_SAU)

    # ── SỐ-ĐỜI LaMa NỀN: đọc MỘT LẦN, TRƯỚC KHI DỰNG (UNIFY PHA 2) ──────────────────────
    # Con dấu cho các `put` bên dưới. Phải đọc TRƯỚC khi khung được dựng chứ không đọc tươi
    # lúc put: worker LaMa ghi memo xong GIỮA lúc dựng thì khung đang dựng vẫn là bản THIẾU —
    # đóng dấu số cũ để lượt kế trượt ô đúng luật; đóng dấu số mới là ghim bản thiếu «hợp lệ»
    # vĩnh viễn dưới số-đời mới (app poll trúng mãi, kẹt bản thiếu — đúng cái luật cũ sợ).
    lama_moc = wrinkle.lama_moc()
    out = geom_cache.get(params, token) if geom_cache is not None else None
    if out is None and geom_cache is not None and portrait_cache is not None and faces:
        # ── ROI ĐUÔI (R3, bật mặc định) — xem khối `_thu_roi_duoi` ─────────────────────────
        # Chỉ đường preview với tới đây (hai ô đệm chỉ preview truyền); `faces` bắt buộc vì
        # prefix trong ô chân dung chỉ hợp lệ khi lượt này cũng có mặt (cùng cổng với `_stages`).
        # None = đi đường toàn khung như hôm nay, không mất gì ngoài một phép so khoá.
        # Nguồn ROI (snapshot/peek) coi ô pending như KHÔNG CÓ nên nhánh này không bao giờ
        # ghép từ bản thiếu LaMa — `pending` dưới đây chỉ là dấu vết phòng thủ, bình thường False.
        roi = _thu_roi_duoi(bgr, params, step, geom_cache, portrait_cache, token)
        if roi is not None:
            out = geom_cache.put(params, roi, pending=wrinkle.lama_pending(), moc=lama_moc,
                                 token=token)
    if out is None:
        out = _stages(bgr, params, t, step, quality=quality, draft=draft,
                      lama_nen=lama_nen, faces=faces, caches=caches,
                      backdrop=backdrop, subject_alpha=subject_alpha, skin_field=skin_field,
                      reshape_caches=reshape_caches, frame_cache=frame_cache,
                      detect_subject=detect_subject, portrait_cache=portrait_cache,
                      omemo=omemo, lama_moc=lama_moc, token=token, gate_canvas=gate_canvas,
                      diem_neo=diem_neo, canh_goc=canh_goc)
        if geom_cache is not None:
            # Nhận LẠI mảng từ `put` như bên `portrait_cache`: hai nhánh trúng/trật ô phải cư
            # xử GIỐNG HỆT nhau (cùng chỉ-đọc), không có loại lỗi "đúng lần đầu, sai lần hai".
            # Khung tần-số-chờ-LaMa VẪN VÀO ô, mang nhãn `pending` + số-đời — ô tự trượt khi LaMa về (xem khối
            # Ô PENDING trong `GeomCache`), cùng một luật cho cả hai tầng đệm như ở `_stages`.
            out = geom_cache.put(params, out, pending=wrinkle.lama_pending(), moc=lama_moc,
                                 token=token)

    # ── HÌNH HỌC: SAU TẤT CẢ, KỂ CẢ SAU BLEND ────────────────────────────────────────────
    # Đặt trong `apply()` chứ không ở `Session.render` và `render_file` riêng, và đó là quyết
    # định có chủ ý: hai đường đi đó đều gọi hàm này, nên gọi ở đây là CÁCH DUY NHẤT bảo đảm
    # chúng không thể lệch nhau. Wire riêng từng đường thì sớm muộn sẽ có một đường bị quên,
    # và triệu chứng là ảnh xuất ra không giống ảnh vừa duyệt — lỗi nặng nhất app này có thể có.
    #
    # Sau blend `master_amount` chứ không trước: blend cần `to_float(bgr)` ở KHỔ GỐC, mà bước
    # hình học thì đổi khổ. Cắt trước là ValueError vì lệch shape.
    step("geometry")
    # `skip_crop` CHỈ bỏ hộp cắt, không bỏ xoay/lật — xem `_crop_for_render`.
    out = geometry.apply(out, _crop_for_render(params.crop, skip_crop), anchor)

    # ── VIGNETTE: SAU BƯỚC HÌNH HỌC, VÀ LÀ BƯỚC DUY NHẤT ĐỨNG SAU NÓ ────────────────────
    # "Post-crop" là toàn bộ ý nghĩa của nó: vùng tối phải ôm bốn góc của KHUNG CUỐI CÙNG. Chạy
    # trước bước cắt thì một khung cắt lệch tâm sẽ mang theo vùng tối lệch tâm, và người dùng
    # phải tự bù bằng `midpoint` — việc không ai làm được bằng mắt. Lightroom tách hẳn hai panel
    # ("Lens Corrections" và "Post-Crop Vignetting") đúng vì lý do này.
    #
    # CÓ MẶT Ở CẢ HAI nhánh của `_stages`, kể cả nhánh "không tìm thấy mặt": cắt, xoay và
    # vignette là thao tác của người dàn khung, chúng không cần biết trong ảnh có ai.
    #
    # KHÔNG SỬA TẠI CHỖ mảng vào — `vignette.apply` trả mảng mới, `geometry.apply` cũng vậy trừ
    # khi không đổi gì. Đó là điều kiện để `geom_cache` giữ được một mảng dùng lại nhiều lượt.
    return vignette.apply(out, params.vignette)


def _stages(bgr: np.ndarray, params: RetouchParams, t: EngineTuning, step,
            *, quality: str, draft: bool = False, lama_nen: "bool | None" = None,
            faces: "list[landmarks.Face] | None", caches: "list | None",
            backdrop, subject_alpha, skin_field,
            reshape_caches: "list | None", frame_cache: "dict | None" = None,
            detect_subject: bool = True,
            portrait_cache: "PortraitCache | None" = None,
            omemo: "OMemoPhien | None" = None,
            lama_moc: "int | None" = None,
            token: "TokenNgoai | None" = None,
            gate_canvas: "Callable[[], np.ndarray] | None" = None,
            diem_neo: "tuple[str, np.ndarray] | None" = None,
            canh_goc: "int | None" = None) -> np.ndarray:
    """
    Mọi bước TRƯỚC hình học, trả ảnh float32 0..1 ở khổ gốc (chưa cắt, chưa xoay, chưa vignette).

    Tách ra khỏi `apply()` chỉ để có một chỗ cho `geom_cache` bám vào. Không có logic mới ở đây —
    đọc `apply()` trước.

    HÀM NÀY CHIA LÀM HAI Ở ĐIỂM ĐỆM CHÂN DUNG, và chỗ chia là có nghĩa — xem `PortraitCache`:
        `_portrait()`        chuỗi chân dung, hết `makeup.apply_hair`
        `_after_portrait()`  bóp mặt · phông nền · làm nét · hạt · blend master

    `portrait_cache` chỉ đường preview truyền (`Session.render`). Đường xuất file cố ý không —
    nó chạy đúng một lần cho mỗi ảnh nên không có gì để đệm, và một ô 45 MP là 537 MB.
    """
    # ── KHUNG TƯƠNG TÁC (B1, 19/09): đi từ ĐIỂM NEO của phiên nét, không qua ô nào ─────────────────────────────
    # "chan_dung" = mảng của `PortraitCache` phiên nét (hết chuỗi chân dung) ⇒ chỉ còn đuôi; "truoc_da" = khung
    # trước bước làm mịn ⇒ `_portrait` chạy từ bước ấy (`diem_neo`); "truoc_mau" (làn Y, 25/09) = `(khung trước bước
    # màu, mặt đã vá cụm)` ⇒ `_portrait` chạy từ bước màu (`neo_mau`). Người gọi (`render_tuong_tac`) đã kiểm khoá.
    if diem_neo is not None and faces:
        loai, neo = diem_neo
        if loai == "chan_dung":
            out = neo
        else:
            out, faces = _portrait(bgr, params, t, step, quality=quality, draft=draft,
                                   lama_nen_ep=lama_nen, faces=faces, caches=caches,
                                   skin_field=skin_field, frame_cache=frame_cache,
                                   gate_canvas=gate_canvas,
                                   diem_neo=None if loai == "truoc_mau" else neo,
                                   neo_mau=neo if loai == "truoc_mau" else None)
        return _after_portrait(out, bgr, params, t, step, quality=quality, faces=faces,
                               backdrop=backdrop, subject_alpha=subject_alpha,
                               skin_field=skin_field, reshape_caches=reshape_caches,
                               detect_subject=detect_subject, canh_goc=canh_goc)
    hit = None
    # Ô chỉ được dùng khi người gọi ĐÃ có sẵn khuôn mặt: lượt trúng ô bỏ qua `_portrait()`, tức
    # bỏ luôn cả bước dò mặt bên trong nó, nên `faces=None` mà trúng ô là phần đuôi chạy với
    # `faces` rỗng — bóp mặt câm. `Session.render` luôn truyền, đường gọi trần thì không.
    if portrait_cache is not None and faces:
        hit = portrait_cache.get(params, token)
    if hit is not None:
        out = hit
    else:
        out, faces = _portrait(bgr, params, t, step, quality=quality, draft=draft,
                               lama_nen_ep=lama_nen, faces=faces,
                               caches=caches, skin_field=skin_field, frame_cache=frame_cache,
                               omemo=omemo, gate_canvas=gate_canvas,
                               # Điểm neo «trước da» chỉ phiên NÉT của preview ghi (có `omemo`, không nháp).
                               khoa_neo=(khoa_truoc_da(params, token)
                                         if omemo is not None and not draft else None),
                               # Neo «trước màu» (làn Y): cùng người ghi, và chỉ bản ≥ 4 — bản cũ còn LaMa/phục hồi SAU
                               # màu, khung tương tác không dựng lại được (`Session.diem_neo_cho` từ chối) nên khỏi giữ.
                               khoa_neo_mau=(khoa_truoc_mau(params, token)
                                             if omemo is not None and not draft
                                             and pipeline_version_of(params) >= PIPELINE_VERSION_NEP_TRUOC_MAU
                                             else None))
        # NHÁNH KHÔNG CÓ MẶT KHÔNG ĐƯỢC VÀO Ô — nhưng từ 17/08 nó KHÔNG được thoát sớm nữa.
        #
        # Lịch sử của chỗ này là một lỗi im lặng đúng nghĩa: lối tắt `return out` được viết khi
        # `_after_portrait` chưa có bước phông nền (background chỉ được nối vào chuỗi ngày
        # 08/08), và ngày nối không ai quay lại đây. Hệ quả đo được ngày 17/08: ảnh SẢN PHẨM
        # (không mặt) + «đổi nền» → matte BiRefNet dựng xong, `Session.subject_alpha` trả alpha
        # 27% chuẩn, `background.apply` gọi tay ăn 73,5% khung — mà preview đổi đúng 0,00% pixel,
        # vì cả chuỗi không bao giờ đi tới chỗ gọi nó. Người dùng kết luận hợp lý duy nhất có
        # thể: «app không tách được vật, chỉ tách được người» — trong khi model tách vật đẹp.
        #
        # Nay nhánh không-mặt chạy TIẾP `_after_portrait` như mọi ảnh khác: bóp mặt tự bỏ qua
        # (`if faces and …`), phông nền / làm nét / hạt chạy bình thường — ba nhóm đó không phải
        # bước chân dung, và một buổi chụp luôn lẫn ảnh sản phẩm cần đủ cả ba. Preset rỗng vẫn
        # trùng bit (mọi stage đuôi có cổng `touched()` riêng; clip là idempotent).
        #
        # Riêng luật KHÔNG VÀO Ô thì giữ nguyên: `_portrait` nhánh không-mặt trả ảnh đã clip,
        # không phải một prefix chân dung — đệm nó là lượt trúng ô sau chạy đuôi lên một tấm đã
        # qua đuôi một lần.
        if not faces:
            return _after_portrait(out, bgr, params, t, step, quality=quality, faces=faces,
                                   backdrop=backdrop, subject_alpha=subject_alpha,
                                   skin_field=skin_field, reshape_caches=reshape_caches,
                                   detect_subject=detect_subject, canh_goc=canh_goc)
        # KHUNG THIẾU LaMa VẪN VÀO Ô, mang nhãn. Luật cũ «cấm cả khung» phòng đúng một hoạ: app poll
        # CÙNG params sau ~400 ms, trúng đệm là nhận lại khung tần-số vĩnh viễn. Nhưng nó cấm QUÁ
        # TAY — chặn cả GeomCache lẫn ô này cho MỌI nhóm thanh trong suốt lúc worker chưa xong
        # (worker tranh CPU với render nên trong cú kéo thật không bao giờ xong): đo 0 HIT/68 lượt,
        # reshape 421 ms thay vì 184, background 382 thay vì 220.
        # Hoạ kia nay bị trị bằng SỐ-ĐỜI: ô pending đóng dấu `lama_moc` (đọc ở đầu `apply`);
        # worker ghi memo xong là số-đời tăng → lượt poll kế TRƯỢT ô đúng luật và dựng bản
        # đầy từ memo (cụm Q trúng, chỉ ghép — rẻ). Chừng nào worker chưa về, lượt poll trúng
        # ô pending và `get` tự khai lại `lamaPending` cho app poll tiếp — không kẹt bản thiếu.
        if portrait_cache is not None:
            out = portrait_cache.put(params, out, pending=wrinkle.lama_pending(),
                                     moc=lama_moc, token=token)
    return _after_portrait(out, bgr, params, t, step, quality=quality, faces=faces,
                           backdrop=backdrop, subject_alpha=subject_alpha,
                           skin_field=skin_field, reshape_caches=reshape_caches,
                           detect_subject=detect_subject, canh_goc=canh_goc)


#: Ô nhớ `faceparse.parse` THEO NỘI DUNG cho Restore bản 3 (ảnh trước màu không đổi theo thanh màu). Khoá = sha256
#: của cả khung — một nét vá tay nhỏ cũng đổi khoá (lấy mẫu thưa thì một nét cục bộ có thể lọt, trả mask cũ).
#: Hai ô: ảnh đang sửa + ảnh vừa rời. Bản 1/2 không dùng (đầu vào sau màu đổi mỗi nấc ⇒ chỉ tốn công băm).
_PARSE_NHO: "OrderedDict" = OrderedDict()
_PARSE_NHO_KHOA = threading.Lock()


def _phuc_hoi_chi_tiet(out: np.ndarray, faces, params: RetouchParams, step, *, nho_parse: bool = False) -> np.ndarray:
    """Khối PHỤC HỒI CHI TIẾT (Restore) — MỘT thân cho hai chỗ đặt: sau màu (bản 1/2) hoặc trước màu (bản 3)."""
    step("restore")
    # Import TRONG hàm — đúng lệ của cả chín chỗ gọi `faceparse` trong `retouch/` (contour,
    # makeup, masks, protect, relight): nó kéo onnxruntime, và một lô không bật núm da không
    # phải trả phí dựng module ấy.
    from . import faceparse
    da_alpha = None
    if params.restore.skin_detail > 0 and faceparse.is_available():
        field = None
        if nho_parse:
            khoa = (out.shape, hashlib.sha256(np.ascontiguousarray(out).tobytes()).digest())
            with _PARSE_NHO_KHOA:
                if khoa in _PARSE_NHO:
                    _PARSE_NHO.move_to_end(khoa)
                    field = _PARSE_NHO[khoa]
            if field is None:
                field = faceparse.parse(out)
                with _PARSE_NHO_KHOA:
                    _PARSE_NHO[khoa] = field
                    while len(_PARSE_NHO) > 2:
                        _PARSE_NHO.popitem(last=False)
        else:
            field = faceparse.parse(out)
        if field is not None:
            da_alpha = field.alpha(out.shape[:2], faceparse.SKIN, guide=out,
                                   ipd=faces[0].ipd)
    out = face_restore.phuc_hoi(
        out, faces,
        cuong_do_mat=params.restore.face_detail,
        cuong_do_da=params.restore.skin_detail,
        da_alpha=da_alpha,
        # Mỗi MẶT một tick — cú Huỷ trên một ảnh nhiều người về trong ≤ 1,15 s thay vì phải
        # chờ hết cả nhóm. Cùng hợp đồng `moc` của `upscale.nang_anh`.
        moc=lambda _i, _n: step("restore"))
    return out


def _portrait(bgr: np.ndarray, params: RetouchParams, t: EngineTuning, step,
              *, quality: str, faces: "list[landmarks.Face] | None", caches: "list | None",
              skin_field, frame_cache: "dict | None" = None, draft: bool = False,
              lama_nen_ep: "bool | None" = None,
              omemo: "OMemoPhien | None" = None,
              gate_canvas: "Callable[[], np.ndarray] | None" = None,
              diem_neo: "np.ndarray | None" = None,
              khoa_neo: "tuple | None" = None,
              neo_mau: "tuple[np.ndarray, frozenset] | None" = None,
              khoa_neo_mau: "tuple | None" = None
              ) -> "tuple[np.ndarray, list[landmarks.Face]]":
    """
    CHUỖI CHÂN DUNG — từ `to_float` tới hết `makeup.apply_hair`. Đây là phần được đệm.

    Trả `(ảnh, faces)`. `faces` RỖNG mang một nghĩa riêng và người gọi phải tôn trọng nó: ảnh
    trả về khi đó là kết quả CUỐI CÙNG của `_stages`, không phải một prefix — nhánh không-có-mặt
    cố ý bỏ qua làm nét, hạt và blend `master_amount`.

    `frame_cache` là dict memo của MỘT TẤM ẢNH cho phần việc chạy trên KHUNG ĐẦY ĐỦ — hôm nay chỉ
    có mask tóc của `makeup.apply_hair` (segmenter + guided filter, ~138 ms, KHÔNG phụ thuộc một
    thanh trượt nào). Cùng hợp đồng với `caches`: bỏ trống thì vẫn chạy đúng, chỉ là mỗi nấc kéo
    thanh nhuộm trả lại trọn 138 ms — nên đường preview BẮT BUỘC phải truyền, xem `Session`.

    KHÔNG NHẬN `backdrop`/`subject_alpha`/`reshape_caches`: cả ba chỉ phục vụ các node SAU điểm
    đệm. Việc chúng không có mặt trong chữ ký này chính là bằng chứng máy kiểm được rằng nhóm
    `background`, `reshape` và `liquify` không chảy ngược vào phần được đệm.

    `omemo` là bộ ô memo K=1 của phiên (UNIFY PHA 3) — ba stage đọc nó: `color.apply` (đoạn
    Camera Raw), `wrinkle.reduce` (cụm Q), `skintone.reduce_shine` (lớp ΔLab bóng dầu). None
    ⇒ cả ba dùng ô dự bị toàn-tiến-trình, tức hành vi trước pha 3 từng bit.

    THỨ TỰ CHUỖI = `params.pipeline_version` (xem khối «TRẠM VÁ CỤM MỤN LỚN ĐỨNG TRƯỚC BƯỚC MÀU» trên
    `la_thu_tu_moi`, và `apply` — nơi bản đã chuẩn hoá được gấp vào công thức). Hàm này là chỗ DUY
    NHẤT thứ tự ấy có nghĩa: nó chọn giữa hai thứ tự, và ba khối dưới đây đều rẽ nhánh theo nó —
    cộng lời gọi `wrinkle.reduce(lama_dung_cho=…)` trong vòng lặp mặt.
    """
    #: Ba mảnh của cùng một lời khai — tách ra một chỗ để không có stage nào «quên» truyền
    #: tier trong khi truyền memo (khoá thiếu tầng là loại lỗi im lặng).
    o_mau = omemo.mau if omemo is not None else None
    o_lop = omemo.lop if omemo is not None else None
    o_shine = omemo.shine if omemo is not None else None
    o_tier = omemo.tier if omemo is not None else None
    if omemo is None and neo_mau is not None:
        # Khung tương tác «trước màu» chạy lại màu · nếp · bóng dầu ở khổ tạm — không được ghi đè ô DỰ BỊ toàn tiến trình
        # (của đường xuất/tile, không ai đếm byte: ~24 MB @992, rà soát làn Y) ⇒ ô dùng-một-lần, chết theo lượt.
        o_mau, o_lop, o_shine = color.tao_memo(), wrinkle.tao_memo(), skintone.tao_memo()

    #: THỨ TỰ, chốt MỘT LẦN ở đầu lượt dựng — ba khối dưới phải cùng đọc một giá trị. Đọc từ CÔNG
    #: THỨC (đã mang thứ tự hiệu lực — `apply` viết nó vào), không đọc biến module: biến ấy lật giữa
    #: chừng thì khoá ô đệm đã dựng theo công thức vẫn nói đúng thứ tự của lượt này.
    co_va_mun = la_thu_tu_moi(params)
    #: Bản 3: Restore đọc ảnh TRƯỚC màu — xem khối «PHỤC HỒI CHI TIẾT: TRƯỚC MÀU» ngay trước bước màu.
    phuc_hoi_som = pipeline_version_of(params) >= PIPELINE_VERSION_PHUC_HOI_TRUOC_MAU
    #: Bản 4: lớp LaMa của giảm nếp dựng + đắp TRƯỚC màu — xem khối «VÁ NẾP SÂU: TRƯỚC MÀU» ngay trước bước màu.
    nep_som = pipeline_version_of(params) >= PIPELINE_VERSION_NEP_TRUOC_MAU

    moc_da = wrinkle.lama_moc()
    #: KHUNG TƯƠNG TÁC (B1, 19/09 — xem `render_tuong_tac`): `diem_neo` = khung «TRƯỚC DA» của phiên NÉT (đã qua vá
    #: tay · vá cụm · phục hồi · màu · khử nhiễu, và trong hộp mặt đã qua tông · mụn · nếp) THU về khổ của phiên này.
    #: Có nó thì MỌI bước trước điểm ấy bị bỏ (chúng đã chạy ở phiên nét, trên đúng công thức — khoá `khoa_neo` bảo
    #: đảm), vòng mặt chạy từ bước làm mịn. Không suy luận nặng nào (LaMa, phục hồi) chạy ở khổ tương tác.
    dung_neo = diem_neo is not None
    #: HAI MEMO K=1 CỦA KHUNG TẠM (làn X, 25/09): «trước son» (`makeup.apply(memo=…)`) + «Δ bước tóc» (cuối hàm). CHỈ khi
    #: dựng từ điểm neo; sống trong `frame_cache` của PHIÊN TƯƠNG TÁC ⇒ chết theo `Session.release`, `nbytes` tự đếm.
    memo_tam = dung_neo and frame_cache is not None and not _MEMO_TAM_OFF
    #: Neo «TRƯỚC MÀU» (làn Y, 25/09 — feedback sau 3.0 §2): `neo_mau` = (khung ngay trước bước màu của phiên NÉT thu về
    #: khổ này, mặt đã vá cụm). Có nó thì bốn khối trước màu (vá tay · vá cụm LaMa · phục hồi sớm · vá nếp LaMa) bị bỏ —
    #: khung tương tác chạy `draft=False` nên thiếu cờ này là chạy LaMa/phục hồi ở khổ tạm — và từ bước màu trở đi chạy
    #: ĐỦ (màu · lớp cục bộ · khử nhiễu · vòng mặt · đuôi). Khoá `khoa_neo_mau` (`khoa_truoc_mau`) bảo đảm neo đúng công thức.
    dung_mau = neo_mau is not None
    out = to_float(bgr)
    #: ẢNH NGUỒN — mọi bước dưới trả mảng MỚI nên biến này giữ nguyên ảnh trước cả `heal`. Khi cờ
    #: thứ tự BẬT đây là NGUỒN DÒ DUY NHẤT của chuỗi chân dung: `Session.__init__` dựng `MaskCache`
    #: trên đúng ảnh này, và nhánh «người gọi không đưa cache» (đường XUẤT, `compare_quality`,
    #: tests) cũng vậy — xem khối `hop_mat`/`mcs` bên dưới. BẢN 1 thì không ai đọc biến này.
    nguon = out

    # ── VÁ TAY: TRƯỚC MÀU, VÀ TRÊN TOÀN KHUNG ────────────────────────────────────────────
    # Trước màu vì bộ nhớ đệm LaMa băm NỘI DUNG ô cắt (`healing._ai_key`): chạy sau bước màu thì
    # mỗi nấc nhiệt độ màu đổi nội dung ô cắt và mọi nét AI phải chạy lại 2 giây một lượt.
    # Toàn khung vì người ta rà lên cổ, lên áo, lên phông — những chỗ nằm ngoài mảnh cắt quanh
    # mặt mà các stage chân dung làm việc trên đó.
    if healing.touched(params.heal) and not dung_neo and not dung_mau:
        step("heal")
        # `khop_hat` — núm `heal_khop_hat` (ĐỢT 6 · V4 nối V3): vùng LaMa vá xong được rắc lại
        # phần hạt còn thiếu so với vành lân cận. Núm nằm trong bảng tuning nên tự vào khoá đệm
        # (§K1 «toàn bộ bảng tuning»); tắt (< 0,5) thì healing đi nguyên đường cũ từng bit.
        # `tien_do` → `step("heal")`: mỗi Ô LaMa (~2,2 s) của một vùng vá lớn là một tick — trên
        # đường xuất, `_bao` biến tick đó thành ĐIỂM HUỶ nên nút Huỷ đáp ứng trong ≤ một Ô thay
        # vì phải chờ trọn một vùng vá vài chục Ô.
        out = healing.apply(out, params.heal,
                            khop_hat=float(getattr(t, "heal_khop_hat", 0.0)) >= 0.5,
                            tien_do=lambda _i, _n: step("heal"))

    # ── DÒ MẶT: TRƯỚC MÀU (dời lên 18/09) ────────────────────────────────────────────────
    # Hai đường THẬT (preview `Session.render`, xuất `_render_full`) luôn TỰ đưa `faces` vào, và cả
    # hai lấy từ `faces_at()` — tức dò trên ảnh NGUỒN, chưa qua màu. Chỉ nhánh gọi trần
    # (`compare_quality`, bench, tests) mới rơi vào `landmarks.detect` ở đây, và nó là nhánh DUY NHẤT
    # dò sau màu: cùng ảnh, cùng params, hai bộ landmark khác nhau tuỳ ai gọi. Dời lên đây thì cả ba
    # đường dò trên cùng một loại ảnh — và trạm vá cụm lớn ngay dưới CẦN `faces` trước bước màu.
    # Nhánh KHÔNG CÓ MẶT vẫn thoát ở chỗ cũ (sau màu + khử nhiễu): màu phải chạy cho ảnh sản phẩm.
    #
    # BẢN 1 (`pipeline_version` 1 — mọi dữ liệu thiếu trường) ⇒ lời gọi này NẰM NGUYÊN CHỖ CŨ, sau
    # màu + khử nhiễu — xem khối `if faces
    # is None` thứ hai bên dưới. Hai khối loại trừ nhau bằng đúng một cờ, không có đường nào dò
    # hai lần: nhánh nào chạy thì `faces` hết `None`.
    if co_va_mun and faces is None:
        step("face")
        faces = landmarks.detect(out, oval_points=t.oval_points,
                                 sap_truoc_cat=pipeline_version_of(params) >= PIPELINE_VERSION_MAT_LON_RAW_SAU)

    # ── HỘP MẶT + MaskCache: DỰNG MỘT LẦN, TRÊN ẢNH NGUỒN ────────────────────────────────
    # MỘT NGUỒN DÒ CHO CẢ PREVIEW LẪN XUẤT (sửa 18/09). Trước hôm nay `mc` được chọn trong vòng lặp
    # khuôn mặt: người gọi có `caches` (đường preview — dựng trên `Session.bgr`, tức NGUỒN) thì dùng,
    # KHÔNG có (đường xuất) thì dựng tại chỗ từ mảnh cắt của `out` — mà ở đó `out` đã qua heal + màu
    # + khử nhiễu + phục hồi. Hệ quả đo được trên 6 ảnh thật (công thức exposure 0,35 · temp 12 ·
    # contrast 14): số đốm dò được lệch 8–56 %, còn DIỆN TÍCH cụm lớn
    # — vùng LaMa vá — lệch từ −70 % (bcpp 1 931 → 576 px) tới +1 394 % (dt_48 658 → 9 830 px). Tức
    # bản duyệt và bản xuất vá HAI vùng khác nhau, im lặng. Khoảng cách preview↔xuất (khuôn
    # `compare_quality`, đã trừ nền) sau khi thống nhất nguồn: 0,072→0,000 · 0,042→0,000 ·
    # 0,034→0,000 (ba ảnh cùng khổ) · 0,174→0,063 · 0,134→0,076 · 0,109→0,101 (ba ảnh phải thu nhỏ).
    # Cùng lập luận và cùng lời văn với `rs_caches` của `_render_full` («PHẢI cùng nguồn với đường
    # preview»), chỉ là lần này áp cho MaskCache của chuỗi chân dung thay vì cache bóp mặt.
    #
    # BẢN 1 (thiếu trường) ⇒ hai sổ này ở lại RỖNG và vòng lặp khuôn mặt tự chọn/tự dựng `mc` tại chỗ
    # như bản 1.9 — tức đường XUẤT lại dò đốm trên ảnh SAU MÀU. Đó là cái giá của việc giữ nguyên
    # pixel bản giao: khoảng cách preview↔xuất 0,034–0,174 (số đo trên) VẪN CÒN ở công thức bản 1.
    hop_mat: "list" = []
    mcs: "list" = []
    for _i, _f in enumerate(faces if co_va_mun else ()):
        _box = _crop_for(nguon.shape[:2], _f, t, params)
        _sub, _sub_face = _crop(nguon, _f, _box)
        _mc = caches[_i] if (caches and _i < len(caches)) else None
        # GUARD LỆCH HỘP — hộp phụ thuộc một bit của params (neck 0↔>0, xem `_crop_for`), nên cache
        # người gọi đưa có thể là của hộp KIA. Kiểm bằng SHAPE là đủ: hai hộp của cùng khuôn mặt chỉ
        # khác mỗi ĐÁY. Người gọi tử tế (`Session._caches_for`) không bao giờ rơi vào nhánh này.
        if _mc is None or _mc.shape != _sub.shape[:2]:
            # BẢN SAO LIỀN Ô, KHÔNG PHẢI LÁT CẮT. `MaskCache.__init__` giữ thẳng mảng đưa vào
            # (`self.bgr = bgr`), nên một lát cắt của `nguon` GHIM nguyên khung nguồn suốt `_portrait`:
            # ở ảnh xuất 44,8 MP đó là ~538 MB float32 (3 kênh × 4 byte) sống thêm trọn chuỗi chân
            # dung, chỉ để dùng một mảnh ~20 % của nó. Chép mảnh (≈108 MB/mặt ở 45 MP) rồi nhả `nguon` ngay sau trạm thì
            # đỉnh RAM thấp hơn. Đường preview KHÔNG đi nhánh này (Session đưa cache sẵn, và chính
            # Session giữ ảnh nguồn theo vòng đời phiên). Không đổi một bit pixel nào.
            _mc = masks.MaskCache(np.ascontiguousarray(_sub), _sub_face, t)
        hop_mat.append(_box)
        mcs.append(_mc)

    # ── NÉT CỌ CỤC BỘ: dựng lười, dùng chung cho trạm vá cụm lớn VÀ vòng lặp khuôn mặt ────
    # `frame_hw` PHẢI chốt ở đây chứ không đọc `out.shape` trong vòng lặp: trong đó `out` là MẢNH
    # CẮT, và dựng mask theo cỡ mảnh cắt là nét cọ nhảy chỗ theo từng khuôn mặt. Bước màu/khử nhiễu
    # không đổi khổ nên chốt trước hay sau màu đều cùng một con số.
    #
    # ĐỆM CHỈ SỐNG TRONG MỘT LƯỢT `apply`, cố ý — KHÔNG đẩy sang `MaskCache`/`Session`. Nét cọ là
    # THAM SỐ, nó đổi ở mỗi lần nhấc bút, còn `MaskCache` khoá theo ảnh và hộp cắt. Nhét mask nét
    # vào đó là vừa vẽ xong một nét mà khung xem trả lại mask của nét trước — đúng luật "mask không
    # phụ thuộc slider" mà masks.py đã dặn, chỉ là vi phạm từ phía ngược lại.
    frame_hw = out.shape[:2]
    _lm: dict = {}

    def lprotect():
        """Mask BẢO VỆ của người dùng (MASK-01) — nhóm giả 'protect', dựng CÓ THỨ TỰ, một lần."""
        if localmask.PROTECT_GROUP not in _lm:
            _lm[localmask.PROTECT_GROUP] = localmask.build_protect(frame_hw, params.local)
        return _lm[localmask.PROTECT_GROUP]

    def lcleanup():
        """Nét SỬA MASK tóc con (HAIR-01) — nhóm 'cleanup', dựng CÓ THỨ TỰ, một lần cho cả khung.

        Nhóm này KHÔNG đi qua `lmask()`: nét của nó không trộn hiệu ứng mà cộng/trừ vào chính
        mask detector (xem `localmask.PROTECT_SCOPE`). Cùng một `OrderedEdits` được dùng ở CẢ
        HAI chỗ pipeline cầm mask tóc con (mảnh cắt + khung), nên hai nhánh không thể lệch nhau,
        và `hairrestore.mask_overlay` dựng lại bằng CÙNG `strayhair.user_edits`.

        `user_edits` đã nhân sẵn cổng «ở đây có sợi không» vào vế TÔ THÊM — xem
        `strayhair.ADD_LINE_KERNEL`: thiếu nó thì một nét cọ cỡ MẶC ĐỊNH quét dọc chân tóc sẽ
        vá cả một mảng tóc thành vũng da nhoè. Không nét thêm ⇒ không đo ảnh, trả object cũ."""
        if localmask.CLEANUP_GROUP not in _lm:
            # Thang IPD: khuôn mặt THỨ NHẤT. Không có mặt nào thì hàm này không bao giờ được gọi
            # (cả hai chỗ gọi đều nằm trong vòng lặp mặt), nhưng dự phòng vẫn phải AN TOÀN —
            # `ipd = 1` sẽ phóng ảnh lên 160 lần trong `strand_gate`. Quy ước dự phòng chung của
            # kho: 8 % cạnh dài (xem `masks.body_skin`, `matting.refine`).
            # `faces` là danh sách mặt ở toạ độ KHUNG — cùng hệ với `bgr` và với nét cọ. Cổng
            # dùng nó để chừa mắt/mày/môi/mũi (audit HAIR-01: «preserve eyebrows/lashes»); đưa
            # mặt của MẢNH CẮT vào đây là chừa nhầm chỗ, lệch đúng bằng gốc hộp cắt.
            # `gate_canvas` = tấm chuẩn của NGUỒN (`gate_canvas_at`) — thứ làm khổ xem ở mọi cỡ
            # màn hình và bản xuất đọc CÙNG một tấm (xem `strayhair._gate_canvas`).
            _lm[localmask.CLEANUP_GROUP] = strayhair.user_edits(
                frame_hw, params.local,
                float(faces[0].ipd) if faces else max(frame_hw) * 0.08, bgr, faces,
                source_canvas=gate_canvas)
        return _lm[localmask.CLEANUP_GROUP]

    def lmask(group: str):
        """Mask hộp-bao của một nhóm da. Dựng lần đầu ai hỏi, sau đó trả lại bản cũ.

        CỌ BẢO VỆ (MASK-01, 18/09): nhóm nằm trong `localmask.PROTECT_SCOPE` được nhân thêm
        (1 − P) ngay TẠI ĐÂY — một chỗ, nên mọi lời `blend_win(…, lmask(g), …)` bên dưới tự nghe
        theo mà không sửa từng chỗ gọi. 'tone' CỐ Ý đứng ngoài (audit: chỉnh tông không được
        âm thầm thừa hưởng mặt nạ dọn da). Ảnh không có nét 'protect' ⇒ `combine_protect` trả
        ĐÚNG object cũ (kể cả None) ⇒ mọi công thức cũ trùng bit.

        Vì sao nhân vào MASK HIỆU ỨNG chứ không trộn ảnh cuối với ảnh gốc: pixel được bảo vệ
        trả về `was` ở TỪNG bước, nên bước sau (freqsep đọc lân cận) nhìn thấy nốt ruồi THẬT
        chứ không phải bản đã bị bước trước vá — và các phép ngoài phạm vi (tông, makeup,
        restore) vẫn chạy bình thường trên vùng ấy."""
        if group not in _lm:
            bm = localmask.build_boxed(
                frame_hw, localmask.strokes_for(params.local, group))
            if group in localmask.PROTECT_SCOPE:
                bm = localmask.combine_protect(bm, lprotect())
            _lm[group] = bm
        return _lm[group]

    # ── VÁ CỤM MỤN LỚN (LaMa): TRƯỚC MÀU, CẠNH VÁ TAY ────────────────────────────────────
    # CÙNG MỘT LÝ DO ĐÃ VIẾT CHO VÁ TAY MƯỜI DÒNG TRÊN, chỉ là lần này cho bộ vá TỰ ĐỘNG: ô memo
    # LaMa băm NỘI DUNG mảnh cắt (`blemish._lama_khoa`). Để nhánh ấy đứng SAU bước màu — chỗ nó nằm
    # tới 17/09 — thì mỗi cú CHỐT màu/LUT/tone đổi byte ⇒ khoá mới ⇒ một lượt suy luận 512² nữa.
    # Đo trên demo_train_19, khổ 1600, cùng tiến trình:
    #
    #       lượt dựng                     thứ tự CŨ            thứ tự MỚI (đây)
    #       C1 nguội                      1 lượt LaMa · 3 823 ms   1 lượt · 2 104 ms
    #       C1 lần 2 (cùng màu)           0 lượt ·   142 ms        0 lượt ·   146 ms
    #       C2 ĐỔI MÀU                    1 lượt LaMa · 1 349 ms   0 lượt ·   265 ms
    #       C3 đổi màu lần nữa            1 lượt LaMa · 1 341 ms   0 lượt ·   263 ms
    #       đổi thanh DA (không đổi màu)  0 lượt ·   169 ms        0 lượt ·   165 ms
    #
    # ĐỔI PIXEL — và đây là số đo của cái giá ấy, 6 ảnh thật có cụm lớn: |Δ| trung bình toàn
    # khung 0,0022–0,0176/255 (hiệu ứng của CHÍNH thanh mụn trên cùng ảnh: 0,0091–0,0836 — tức
    # 6–34 % của nó); vùng lệch quá 3/255 gom lại chỉ 0,13–3,91 ‰ hộp mặt; cụm lệch lớn nhất có
    # trung bình 3,6–8,1/255 và nằm TRỌN trong đĩa vá — không có cụm nào «vá ở bản này, không vá ở
    # bản kia». Soi ảnh cắt khớp ở khổ gốc thì hai bản không phân biệt được bằng mắt; chỉ khi phóng
    # |Δ|×20 mới thấy vân bên trong đĩa vá khác nhau. Khoảng cách preview↔xuất KHÔNG đổi một phần
    # nghìn nào giữa hai thứ tự (0,101/0,101 · 0,063/0,063 · 0,076/0,076 · 0/0 · 0/0 · 0/0).
    #
    # VÌ SAO KHÔNG DỜI CẢ `blemish.remove` LÊN: phần Telea + hạ lớp high phải đọc ảnh CUỐI (nó cân
    # theo vân da sau màu/khử nhiễu/phục hồi). Chỉ nhánh cụm lớn lên đây — và vòng lặp dưới nhận
    # `bo_cum_lon=True` để KHÔNG vá lần hai lên chính vùng vừa vá (Telea + hạ lớp high trên một
    # vùng LaMa vừa dựng là xoá đúng cái vân vừa dựng).
    #
    # TẦNG NHÁP (`draft`) KHÔNG đi đường này: ở đó `lama=False` vốn đã bỏ hẳn nhánh cụm lớn, nên bật
    # trạm lên là thêm việc AI vào đúng tầng sinh ra để không có việc AI. Nháp trùng bit với hôm qua.
    #
    # BẢN 1 (thiếu trường) ⇒ trạm KHÔNG chạy một lượt nào, `da_va_cum` ở lại RỖNG, và vòng lặp dưới
    # gọi `blemish.remove(lama=not draft, bo_cum_lon=False)` — tức nhánh LaMa cụm lớn quay về đứng
    # SAU bước màu, đúng chỗ nó nằm tới 17/09.
    _lama_nen = (lama_nen_ep if lama_nen_ep is not None else (quality == "fast" and not draft))
    #: Mặt nào trạm ĐÃ vá xong — chỉ những mặt ấy mới được vòng lặp bỏ cụm lớn. Ô LaMa còn treo
    #: (khung tạm) ⇒ vắng mặt ⇒ `blemish.remove` đắp Telea như bản 1.9: bản tạm KHÔNG được tệ hơn.
    #: TẬP chứ không phải danh sách theo `len(faces)`: bản 1 thì `faces` ở đây còn có thể là `None`
    #: (chưa dò), mà một sổ rỗng thì không cần biết có bao nhiêu mặt.
    da_va_cum: "set[int]" = set()
    if (co_va_mun and faces and norm(params.blemish.blemish_amount) > 0.0 and not draft and not dung_neo
            and not dung_mau):
        step("vamun")
        for _i, _f in enumerate(faces):
            _box = hop_mat[_i]
            _mc = mcs[_i]
            _sub, _sub_face = _crop(out, _f, _box)
            if _sub.shape[:2] != _mc.shape:
                continue                     # hộp lệch (không nên xảy ra) — bỏ trạm, vòng lặp lo
            # CÙNG bộ đối số với `analysis` của vòng lặp (`mc.bgr`/`face`/`t`/`mc` bất biến suốt
            # lượt này) ⇒ cùng kết quả, và `analyzer` nhớ theo `mc` nên chỉ tính MỘT lần cho cả hai.
            _an = analyzer.analyze(_mc.bgr, _sub_face, t, _mc,
                                   noi_khe=pipeline_version_of(params) >= PIPELINE_VERSION_BAN_8)
            # CHỌN TỪNG ĐỐM (R07, 24/09): trạm này vá đốm `large` — nó PHẢI nhận cùng danh sách ĐÃ LỌC
            # `spots_off` như lời gọi `blemish.remove` ở vòng mặt (cùng `box`/`frame_hw`), nếu không đốm
            # Boss đã tắt vẫn bị LaMa vá trên đường xuất (không nháp) dù khung xem giữ nó. `spots_off`
            # rỗng ⇒ `filter_spots` trả đúng đối tượng đã nhận — công thức không tắt đốm nào trùng bit.
            _va, _xong = blemish.va_cum_lon(_sub, _sub_face, params.blemish, t, _mc,
                                            spots=spotpick.filter_spots(list(_an.spots),
                                                                        params.blemish.spots_off,
                                                                        _box, frame_hw),
                                            editable=_an.editable,
                                            lama_nen=_lama_nen)
            if not _xong:
                continue                     # không đổi một bit — khỏi chép mảng, khỏi blend
            # CỌ CỤC BỘ nhóm «Blemish Removal» — cùng mask, cùng cửa với lời gọi `blemish.remove`
            # trong vòng lặp. Bỏ cửa này là nét cọ của người dùng chặn được Telea mà không chặn
            # được LaMa: hiệu ứng rò ra ngoài vùng họ đã tô, im lặng.
            _ys, _xs = _box
            out = out.copy() if out is nguon else out   # không ghi đè ảnh nguồn của lượt này
            out[_ys, _xs] = localmask.blend_win(_sub, _va, lmask("blemish"), _box)
            da_va_cum.add(_i)
    # NHẢ ẢNH NGUỒN — từ đây không ai cần nó nữa (`mcs` đã giữ bản sao mảnh cắt của mình, xem trên).
    # `to_float` LUÔN chép (`astype` chép cả khi cùng dtype), nên giữ tên này tới hết hàm là cõng thêm
    # một khung float32 đầy suốt chuỗi chân dung: ~538 MB ở ảnh xuất 44,8 MP, cho một thứ đã dùng
    # xong.
    nguon = None

    # ── PHỤC HỒI CHI TIẾT: TRƯỚC MÀU — BẢN 3 (19/09 chiều) ─────────────────────────────────
    # Bản 1/2 đặt Restore SAU màu («mạng học trên ảnh đã cân bằng trắng» — khối cũ bên dưới). Cái giá đo được:
    # mọi nấc màu đổi đầu vào của mạng ⇒ suy luận ~1,2 s chạy lại ở MỖI khung chốt màu (1 438–1 510 ms/khung,
    # bước restore 1 231 ms, engine ấm 19/09). Bản 3 cho mạng đọc ảnh nguồn ĐÃ vá tay + vá cụm mụn — thứ không
    # đổi theo thanh màu — nên ô suy luận theo nội dung (`face_restore._INFER_CACHE`, sha256 điểm ảnh) trúng ở
    # mọi nấc màu; màu, khử nhiễu và cả chuỗi chân dung chạy SAU trên ảnh đã phục hồi. `faces` đã có từ khối
    # «DÒ MẶT: TRƯỚC MÀU» (bản ≥ 2). Không mặt ⇒ không phục hồi, đúng như bản cũ (nó chạy sau cửa `if not faces`).
    if phuc_hoi_som and faces and not draft and not dung_neo and not dung_mau and (
            params.restore.face_detail > 0 or params.restore.skin_detail > 0):
        out = _phuc_hoi_chi_tiet(out, faces, params, step, nho_parse=True)

    # ── VÁ NẾP SÂU: TRƯỚC MÀU — BẢN 4 (19/09 tối, feedback PRO-NEXT §4 B2) ──────────────────────────────────────
    # Bản 1–3 dựng lớp LaMa của giảm nếp (rãnh sâu, thanh > 50) TRONG `wrinkle.reduce`, trên mảnh SAU màu: ô cụm Q so
    # byte nội dung ⇒ mỗi nấc màu trượt ô ⇒ ~1,2 s suy luận + `lamaPending` + vòng đuổi. Bản cài 2.1, rãnh cười 75 ·
    # trán 20 · mắt 25: chốt màu 1 622–1 657 ms (v2 lẫn v3). Bản 4 dựng lớp ấy Ở ĐÂY — trên ảnh nguồn đã vá tay + vá
    # cụm + phục hồi, thứ không đổi theo thanh màu — rồi ĐẮP vào ảnh bằng đúng trọng số ramp của đuôi `reduce`
    # (`wrinkle._lam_lama`); màu, khử nhiễu và cả chuỗi chân dung chạy SAU trên da đã vá, và bước giảm nếp sau màu chỉ
    # còn phần tần-số (`lama=False` ở vòng mặt). Ô trạm là ô RIÊNG của phiên (`OMemoPhien.lop_som`) — không tranh ô K=1
    # với bước tần-số sau màu. Đường xuất đi CÙNG khối này (một nguồn dò: `hop_mat`/`mcs`), đồng bộ chờ-đủ.
    # Cọ «Facial Wrinkles» (`lmask("wrinkle")`) + cọ Bảo vệ đi qua cùng cửa `blend_win` như ở vòng mặt. Nháp và khung
    # tương tác không vào (không suy luận nặng ở đó). Bản ≤ 3 KHÔNG chạy một lượt nào — trùng bit hôm qua.
    if (nep_som and co_va_mun and faces and not draft and not dung_neo and not dung_mau
            and any(norm(float(getattr(params.wrinkle, f, 0.0))) > 0.0 for f in wrinkle.SLIDER_REGIONS)):
        o_lop_som = omemo.lop_som if omemo is not None else None
        _nep_lama_nen = (lama_nen_ep if lama_nen_ep is not None else (quality == "fast" and not draft))
        _da_chep = False
        step("vanep")
        for _i, _f in enumerate(faces):
            _box = hop_mat[_i]
            _mc = mcs[_i]
            _sub, _sub_face = _crop(out, _f, _box)
            if _sub.shape[:2] != _mc.shape:
                continue                     # hộp lệch (không nên xảy ra) — bỏ trạm, vòng mặt lo phần tần-số
            _an = analyzer.analyze(_mc.bgr, _sub_face, t, _mc,
                                   noi_khe=pipeline_version_of(params) >= PIPELINE_VERSION_BAN_8)
            _va = wrinkle.va_nep_truoc_mau(_sub, _sub_face, params.wrinkle, t, _mc,
                                           editable=_an.editable, hair=_an.stray_hair,
                                           lama_nen=_nep_lama_nen, memo=o_lop_som, tier=o_tier,
                                           kiem_huy=(lambda: step("vanep")))
            if _va is None:
                continue                     # không đổi một bit
            _ys, _xs = _box
            if not _da_chep:                 # MỘT bản chép cho cả lượt: không ghi vào mảng mà bước trước/ô nào có thể giữ
                out = out.copy()
                _da_chep = True
            out[_ys, _xs] = localmask.blend_win(_sub, _va, lmask("wrinkle"), _box)

    # ── MÀU: bước TOÀN CỤC, chạy đầu tiên và không cần khuôn mặt ──────────────────────────
    # Đứng trước mọi thao tác chân dung là cố ý. Các bước chân dung đọc màu da để dựng mask và
    # để lấy tông tham chiếu (gò má, vùng dưới mắt); chỉnh cân bằng trắng SAU chúng thì mọi
    # ngưỡng đó được đo trên một ảnh khác với ảnh cuối cùng, và mask da sẽ lệch khi người dùng
    # kéo nhiệt độ màu.
    # PHẢI truyền cả sáu nhóm. Bốn nhóm `levels/curve/hsl/selective` sống trong `tonecurve` và
    # được `color.apply` gọi hộ, nhưng nếu chỗ này chỉ truyền `params.color` thì chúng nhận
    # `None` và cả bốn im lặng không chạy — UI có đủ thanh trượt, engine có đủ thuật toán, mà
    # kéo thì ảnh không đổi. Cùng một kiểu lỗi "khai báo nhưng không ai đọc" như `texture_preset`.
    _tone = (params.levels, params.curve, params.hsl, params.selective,
             params.grading, params.calibration)
    if dung_mau:
        out, da_va_cum = neo_mau[0], set(neo_mau[1])
    #: Khung NGAY TRƯỚC bước màu — mẫu so của `_ti_le_kep_moi` và điểm neo «trước màu». Đây đúng là nội dung
    #: của B′ mà lớp LUT kéo dùng làm nền (crop/heal/reshape/liquify), chỉ khác là chưa qua hình học; hình học
    #: chạy SAU và chạy cho cả hai vế nên phép so TỪNG PIXEL ở đây vẫn khớp. `color.apply` trả mảng MỚI nên
    #: biến này không bị ghi đè.
    truoc_mau = out
    if color.touched(params.color, *_tone) and not dung_neo:
        step("color")
        # `gpu=(quality == "fast")` — cổng preview/export cho đường GPU của ĐOẠN CAMERA RAW
        # (Đích 2), cùng khuôn và cùng lập luận với lời gọi `reshape.warp` bên dưới: `quality`
        # LÀ cái phân biệt hai đường, so BẰNG `== "fast"` vì đó là danh sách CHO PHÉP — một
        # `quality` lạ rơi về CPU. Cờ `RETOUCH_GPU` tắt (mặc định) thì tham số này không đổi
        # một bit nào — xem `color._doan_qua_memo`.
        # `and not draft` (phản biện 09/08): khung NHÁP 600px đã ~20 ms — vòng np→GPU→np có
        # phí cố định, cho draft vào cổng là có thể ăn ngược chính tầng nhanh nhất. GPU chỉ
        # phục vụ khung NÉT của preview; draft và export đều CPU.
        # `memo`/`tier` (UNIFY PHA 3): ô đoạn Camera Raw của PHIÊN này. Trước pha 3 nó là một
        # biến toàn cục — liếc ảnh B là ô của ảnh A chết, đo T1 5,4–7,3 s/khung khi quay lại.
        out = color.apply(out, params.color, t, levels=params.levels, curve=params.curve,
                          hsl=params.hsl, selective=params.selective,
                          grade=params.grading, calibration=params.calibration,
                          gpu=(quality == "fast" and not draft),
                          # `moi_duong` (23/08/2026) — CỬA THỨ HAI của Đích 2, sau cờ
                          # `RETOUCH_GPU_MAU` (MẶC ĐỊNH TẮT; lý do đầy đủ ở khối chú thích
                          # `reshape.gpu_mau_dang_dung`). Khác cửa cũ ở đúng một chỗ: nó
                          # KHÔNG hỏi `quality`, tức mở cho preview nét VÀ export cùng lúc.
                          # Mở một mà không mở kia là tự chế ra «duyệt một đằng nhận một
                          # nẻo» — chính cái bất biến mà cổng ④ sinh ra để bảo vệ.
                          # `not draft` giữ nguyên: khung nháp 600 px đã ~20 ms, vòng
                          # np→GPU→np có phí cố định nên cho draft vào cổng là ăn ngược
                          # đúng tầng nhanh nhất (phản biện 09/08, vẫn đúng).
                          moi_duong=(not draft),
                          memo=o_mau, tier=o_tier)
        _KEP_TLS.moi = _ti_le_kep_moi(truoc_mau, out)
    # ── ĐIỂM NEO «TRƯỚC MÀU» (làn Y, 25/09) — phiên NÉT ghi, cùng người ghi với neo «trước da» ────────────────────
    # Kéo màu trên khung cháy vì công thức: lớp LUT không dựng lại được cái đã xén (`lutKeo.KEP_TRAN`), còn khung nét
    # mỗi nấc tốn cả chuỗi. Khung tương tác chạy lại màu…hết chuỗi ở khổ tạm từ khung này (đo 25/09, công thức Boss, 5
    # cú kéo phơi sáng: hộp mặt |Δ|·255 TB 0,74–0,78 · p99 6–8 so khung nét thu cùng khổ; công thức LUT 2,1–3,5 · p99
    # 13–24 — làn A với khối 33³ thật: 4,9–5,6 · p99 22–29). Pending đọc TẠI ĐÂY: khung thiếu
    # lớp LaMa trước màu thì neo cũng thiếu, số-đời tăng là neo hết hạn. Khung = CHÍNH `mau.src` khi ô màu vừa xác nhận
    # trùng từng byte (`color._DoanMemo.vua`) — 0 byte thêm; không thì giữ khung trước màu của lượt này.
    # Chỉ khi có mặt VÀ màu thật sự chạy (không màu ⇒ app không bao giờ đi đường này; không mặt ⇒ `khong-mat`): neo vô
    # dụng không được giữ khung (rà soát làn Y: +20 MB/phiên @1600). `vua`/`src` đọc MỘT lần dưới khoá ô — phiên có thể
    # bị `_claim_frame_caches` dọn ô giữa chừng.
    if (omemo is not None and khoa_neo_mau is not None and not draft and not dung_neo and not dung_mau and faces
            and color.touched(params.color, *_tone)):
        with o_mau.lock:
            _vua, _src = (o_mau.vua() if o_mau.vua is not None else None), o_mau.src
        omemo.truoc_mau = (khoa_neo_mau, _src if (_vua is truoc_mau and _src is not None) else truoc_mau,
                           frozenset(da_va_cum), bool(wrinkle.lama_pending()), int(moc_da))

    # ── LỚP CHỈNH CỤC BỘ (HM-RT-08): SAU MÀU TOÀN CỤC, TRƯỚC KHỬ NHIỄU ──────────────────────
    # Gradient tuyến tính / tròn, mỗi lớp một bộ thanh riêng (`localadj.py`). Sau `color` vì lớp chỉnh
    # đứng TRÊN ảnh đã chỉnh màu toàn cục (mask Lightroom sau Basic); trước khử nhiễu và mọi bước chân dung
    # vì cùng lý do bước màu đứng trước chúng (mask da đọc màu cuối). Không lớp sống ⇒ không vào — trùng bit.
    # Khung tương tác có neo bỏ bước (neo đã mang nó: `khoa_truoc_da` giữ TRỌN `local.layers`).
    if localadj.touched(params.local) and not dung_neo:
        step("localadj")
        out = localadj.apply(out, params.local)

    # ── KHỬ NHIỄU: SỚM, TRƯỚC MỌI BƯỚC CHÂN DUNG ─────────────────────────────────────────
    # Nhiễu là thuộc tính của CẢM BIẾN, không phải của khuôn mặt, nên nó phải bị gỡ trước khi
    # bất kỳ bước nào đi đọc chi tiết. Đặt muộn hơn thì:
    #   · bước dò đốm bắt nhiễu thành mụn và đi "chữa" hàng nghìn chấm không tồn tại
    #   · phép tách dải tần đẩy nhiễu lên hết lớp high, rồi lớp đó bị làm mịn — tức là ta trả
    #     tiền hai lần cho cùng một việc, và lần thứ hai còn kéo theo cả vân da thật
    #   · `measure_noise` ở bước khớp hạt đo được một con số đã bị chính ta làm sai
    # Lightroom cũng đặt nó ở đúng chỗ này, và vì đúng những lý do đó.
    if noise.reduces(params.noise) and not dung_neo:
        step("noise")
        # Cọ cục bộ nhóm «Khử nhiễu» — tên nhóm là id UI 'noise.reduce' vì thanh trượt khử và
        # thanh hạt là HAI nhóm trên panel dù chung một file noise.py. Khuôn 3 dòng của sharpen.
        res = noise.reduce(out, params.noise)
        out = localmask.blend(out, res, localmask.build(
            out.shape[:2], localmask.strokes_for(params.local, "noise.reduce")))

    # ── DÒ MẶT: CHỖ CŨ (sau màu + khử nhiễu) — nhánh BẢN 1 ───────────────────────────────
    # Đây là lời gọi của bản 1.9, giữ nguyên vị trí để nhánh bản 1 trùng bit. Bản 2 thì
    # `faces` đã có từ khối «DÒ MẶT: TRƯỚC MÀU» nên `if` này không bao giờ vào — hai khối loại
    # trừ nhau, không đường nào dò hai lần.
    if faces is None:
        step("face")
        faces = landmarks.detect(out, oval_points=t.oval_points,
                                 sap_truoc_cat=pipeline_version_of(params) >= PIPELINE_VERSION_MAT_LON_RAW_SAU)

    # ── KHỬ VIỀN MÀU QUANG SAI (HM-RT-23): SAU DÒ MẶT ĐỂ BẢO VỆ DA/MÔI, CHẠY CẢ ẢNH KHÔNG MẶT ──
    if defringe.touched(params.noise) and not dung_neo:
        step("defringe")
        res = defringe.apply(out, params.noise, faces=faces)
        out = localmask.blend(out, res, localmask.build(
            out.shape[:2], localmask.strokes_for(params.local, "noise.reduce")))

    if not faces:
        # Không có mặt thì mọi bước CHÂN DUNG là vô nghĩa — làm mịn cả tấm ảnh phong cảnh vì
        # không thấy mặt là app không dùng được. Nhưng MÀU thì đã chạy ở trên rồi: một buổi
        # chụp luôn lẫn ảnh sản phẩm, ảnh hậu trường, ảnh toàn cảnh, và chúng vẫn phải chỉnh
        # màu được như thường.
        #
        # Hình học cũng vậy, và còn đúng hơn: cắt/xoay/lật là thao tác của người dàn khung, nó
        # không cần biết trong ảnh có ai.
        #
        # KHÔNG suy ra `NO_FACE` từ việc `faces` rỗng, dù rất cám dỗ vì nó tiết kiệm ~300ms:
        # `faces` dò ở khổ ảnh đang cầm (1600px hay 8192px), còn `anchor` dò ở khổ chuẩn 1024px,
        # và hai phép dò đó có thể bất đồng ở ranh giới. Để `geometry` tự quyết là cách duy nhất
        # bảo đảm preview và export cùng kết luận, và nó chỉ là 22ms một lần.
        #
        # Nhánh này chỉ bỏ qua các bước CHÂN DUNG (vòng lặp khuôn mặt bên dưới). Phần đuôi —
        # PHÔNG NỀN, làm nét, hạt — do `_stages` chạy tiếp qua `_after_portrait`, chung đường
        # với nhánh có mặt (sửa 17/08: bản cũ thoát sớm ở `_stages` làm «đổi nền ảnh sản phẩm»
        # chết câm — xem chú thích dài tại đó). Đuôi hình học + vignette vẫn của `apply()`.
        #
        # `faces` rỗng là TÍN HIỆU cho `_stages`: ĐỪNG ĐỆM vào ô chân dung. Chỉ vậy — không còn
        # nghĩa «đừng chạy phần sau» nữa. Clip ở đây idempotent với clip cuối chuỗi.
        return pmap(lambda a: np.clip(a, 0, 1), out), faces

    # ── PHỤC HỒI CHI TIẾT: NGAY SAU DÒ MẶT, TRƯỚC MỌI BƯỚC CHÂN DUNG ─────────────────────
    # VỊ TRÍ LÀ MỘT QUYẾT ĐỊNH, cả ba vế:
    #
    #   · SAU dò mặt — nó cần năm mốc để căn ô cắt về 512. Chạy trước là không có gì để căn.
    #   · TRƯỚC vòng lặp chân dung — bốn nhóm Blemish · Wrinkle · Skin · Tone đều ĐỌC KẾT CẤU
    #     da để dựng mask và để quyết định làm mịn bao nhiêu. Phục hồi sau chúng là làm mịn một
    #     kết cấu rồi mới dựng lại nó — trả tiền hai lần cho hai việc triệt tiêu nhau. Cùng
    #     đúng một lập luận mà khối «KHỬ NHIỄU: SỚM» ở trên đã viết cho nhiễu.
    #   · SAU màu — mạng học trên ảnh đã cân bằng trắng; đưa một tấm ám xanh vào là đưa một
    #     phân bố nó chưa thấy. (Và `color.apply` đứng trước dò mặt sẵn rồi.)
    #
    # KHÔNG chạy ở khung NHÁP: một lượt mạng là ~1,15 s mỗi mặt, mà khung nháp 600 px tồn tại
    # để trả lời trong ~20 ms lúc người dùng đang KÉO. Khung nét (và đường xuất) chạy thật, và
    # `PortraitCache` giữ kết quả cho tới khi một núm chân dung nào đó đổi.
    #
    # `da_alpha` (trong `_phuc_hoi_chi_tiet`) chỉ dựng khi núm DA > 0: `faceparse.parse` mất
    # 392–612 ms trên ảnh 45 MP, và núm mặt một mình không cần nó. Không có model faceparse ⇒
    # `None` ⇒ núm da rơi về mặt nạ oval (suy giảm, không hỏng) — engine tự lo, chỗ này không
    # phải kiểm.
    # BẢN 3 đã chạy khối này TRƯỚC màu (xem khối «PHỤC HỒI CHI TIẾT: TRƯỚC MÀU») — không chạy lần hai.
    if not phuc_hoi_som and not draft and not dung_neo and (params.restore.face_detail > 0
                                                          or params.restore.skin_detail > 0):
        out = _phuc_hoi_chi_tiet(out, faces, params, step)

    #: Mask da MẶT ở toạ độ KHUNG ĐẦY ĐỦ, gom trong vòng lặp. `skintone.unify_body` cần chúng
    #: để đo tông ĐÍCH trên đúng vùng da mặt — không có thì nó phải lấy mẫu trong vòng oval, tức
    #: lấy cả môi, mày và tròng mắt vào phép đo trung vị.
    frame_skin: list = []

    # ── ĐIỂM NEO «TRƯỚC DA» (B1, 19/09) ──────────────────────────────────────────────────────────
    # Phiên NÉT của preview (`omemo` có mặt, không nháp) GHI LẠI khung ngay trước vòng mặt + từng mảnh mặt ngay sau
    # bước nếp — tức mọi thứ KHÔNG đổi khi người dùng kéo Da/Makeup. Chỉ giữ THAM CHIẾU (mảng mới của chính lượt này,
    # không ai ghi tại chỗ sau đó), nên không chép byte nào. Khung tương tác (`dung_neo`) thì ngược lại: nó THAY khung
    # đầu vòng bằng `diem_neo` và bỏ khối tông/mụn/nếp (xem `hit_som` dưới).
    ghi_neo = omemo is not None and khoa_neo is not None and not draft and not dung_neo
    if dung_neo:
        out = diem_neo
    neo_f0 = out
    neo_mat: list = []

    # ── CỌ CỤC BỘ CHO BỐN NHÓM DA — dựng MỘT LẦN, mọi khuôn mặt dùng chung ──────────────────
    # Khác hẳn khuôn ba dòng của sharpen/noise ở trên, và khác vì một lý do đo được: bốn nhóm
    # Blemish · Wrinkle · Skin · Tone chạy TRONG vòng lặp dưới đây, trên MẢNH CẮT quanh mặt.
    # Dựng mask ngay tại chỗ gọi là dựng lại cho từng mặt × từng nhóm — ở ảnh xuất 45 MP mỗi
    # lần là 180 MB. Nên mask dựng ở toạ độ KHUNG (nét cọ là của CẢ ẢNH, không thuộc mặt nào),
    # nhớ trong `_lm` cho trọn lượt `apply`, và `blend_win` cắt phần giao với mảnh cắt.
    #
    # `lmask`/`frame_hw` nay DỰNG SỚM HƠN — ngay trước bước màu, cạnh trạm vá cụm lớn, vì trạm ấy
    # cũng phải đi qua đúng nét cọ của nhóm «Blemish Removal». Một bản, hai người dùng.

    for i, face in enumerate(faces):
        # ── CẮT VÙNG MẶT RA XỬ LÝ ────────────────────────────────────────────────────────
        # Mọi phép chân dung đều CỤC BỘ: chúng chỉ đọc và ghi trong phạm vi mask da, và mask
        # da nằm gọn trong viền mặt. Chạy chúng trên toàn khung là ném thời gian vào phông nền.
        #
        # Đo trên ảnh mẫu 1067x1600, khuôn mặt IPD 182: hộp mặt kèm lề chiếm ~0.35 MP so với
        # 1.7 MP toàn khung — gấp gần 5 lần số pixel không cần đụng tới.
        #
        # Lề `fs_crop_pad` PHẢI lớn hơn bán kính lọc lớn nhất cộng độ mềm biên mask, nếu không
        # biên hộp cắt sẽ hiện thành một đường thẳng trên má. Đó là lý do nó là một núm trong
        # Control Center chứ không phải hằng số.
        # BẢN 2: hộp và `MaskCache` đã chốt MỘT LẦN ở đầu hàm, trên ảnh NGUỒN — xem khối
        # `hop_mat`/`mcs`. BẢN 1 (thiếu trường): tự chọn/tự dựng tại chỗ như bản 1.9 — và chính vì
        # thế đường xuất dò đốm trên ảnh SAU MÀU. Hai nhánh cho ra CÙNG `box` (`_crop_for` chỉ
        # đọc khổ khung, mà bước màu/khử nhiễu không đổi khổ) và CÙNG `mc` khi người gọi có đưa
        # `caches`; khác nhau đúng ở nhánh KHÔNG có `caches`, tức đường xuất.
        if co_va_mun:
            box = hop_mat[i]
            mc = mcs[i]
        else:
            box = _crop_for(out.shape[:2], face, t, params)
            mc = (caches[i] if caches and i < len(caches) else None)
        sub, sub_face = _crop(out, face, box)
        if mc is None or mc.shape != sub.shape[:2]:
            # GUARD LỆCH HỘP — hộp phụ thuộc MỘT bit của params (neck 0↔>0, xem `_crop_for`), nên
            # cache người gọi đưa có thể là của hộp KIA. Dùng nó là loại lỗi im lặng tệ nhất file
            # này đã dặn ở `_crop`: mask vẫn dựng được nhưng lệch đúng bằng chênh hộp. Kiểm bằng
            # SHAPE là đủ vì hai hộp của cùng khuôn mặt chỉ khác mỗi ĐÁY.
            mc = masks.MaskCache(sub, sub_face, t)
        #: Khuôn mặt ở toạ độ KHUNG ĐẦY ĐỦ — nhánh tóc bay trên nền cần nó, xem cuối vòng lặp.
        frame_face = face
        face = sub_face
        prev_out, out = out, sub
        p = params
        # Phân tích trên nguồn của cache, không trên ảnh đã qua Color/Tone. Kết quả chỉ phụ
        # thuộc ảnh và face nên sống xuyên suốt mọi frame kéo slider trong chính MaskCache này.
        #
        # LƯỜI, KHÔNG PHẢI HĂNG HÁI (E4 27/08). Bản cũ gọi `analyzer.analyze` VÔ ĐIỀU KIỆN
        # cho mỗi mặt, mà analyze = mc.skin (hairline_reclaim + geodesic) + detector tóc con
        # + detector mụn + nostril — đo trên ảnh xuất 60,2 MP thật của Đại ca: **3,6 s**,
        # trong khi CẢ BỐN người dùng nó (stray_hair · blemish · wrinkle · freq_sep) đều
        # đang ở 0 ở preset đó và tự thoát sớm không đọc một byte nào của nó. Trên đường
        # preview thì `Session.warm` đã đắp memo `retouch_analysis:v1` sẵn nên lười hay
        # hăng đều trúng cache — chỉ đường XUẤT (MaskCache mảnh cắt dựng mới) trả giá.
        # Bốn chỗ đọc `analysis.<head>` bên dưới gate bằng ĐÚNG biểu thức thoát-sớm của
        # từng callee (chép nguyên văn, ghi rõ tại chỗ); gate mở thì `_PhanTichLuoi` tính
        # đúng một lần với đúng bộ đối số cũ — mc.bgr/face/t/mc đều bất biến suốt vòng lặp
        # này nên tính sớm hay muộn TRÙNG BIT (test_analysis_luoi.py canh cả hai phía).
        # Công thức ≥ 8: head tóc con của nhánh trán nối khe (`analyzer.analyze(noi_khe=…)`); mọi head khác y hệt.
        # Head `editable` riêng (làm mịn chỉ cần nó) — không đánh thức tóc con + mụn (làn RP, «Da lạnh»).
        analysis = _PhanTichLuoi(lambda mc=mc, face=face: analyzer.analyze(
            mc.bgr, face, t, mc, noi_khe=pipeline_version_of(params) >= PIPELINE_VERSION_BAN_8),
                                 lambda mc=mc, face=face: analyzer.editable(mc.bgr, face, mc))

        # ── MASK TÓC CON CỦA MẢNH CẮT, ĐÃ SỬA BẰNG NÉT CỌ — MỘT nguồn cho HAI người đọc ────
        # Người đọc 1: `strayhair.remove` trong mảnh (bước "blemish" ngay dưới).
        # Người đọc 2: mốc TRỪ của nhánh tóc bay toàn khung ở cuối vòng lặp — nó phải trừ theo
        # mask ĐÃ SỬA, nếu không một nét tô thêm nằm trong mảnh cắt bị vá HAI lần.
        # Là HÀM (memo trong list) chứ không phải một phép gán thẳng, vì bước "blemish" nằm
        # trong nhánh `else` của memo `da_som`: trúng memo thì nhánh ấy KHÔNG chạy, mà nhánh
        # khung dưới kia vẫn cần mốc trừ. Lười ⇒ preset stray_hair = 0 không đánh thức
        # `analysis` (xem ghi chú «LƯỜI, KHÔNG PHẢI HĂNG HÁI» ngay trên).
        _stray_win_memo: list = []

        def stray_win(box=box, analysis=analysis, _memo=_stray_win_memo):
            if not _memo:
                _memo.append(
                    localmask.apply_edits(analysis.stray_hair, box,
                                          edits=lcleanup(), protect=lprotect()))
            return _memo[0]

        # Đệm vùng da sớm: đổi Skin/Makeup không tính lại Tone + Blemish + Wrinkle.
        # So mọi trường khác và toàn bộ pixel vào; tuning, tier, face index đều trong khoá.
        # Số đời LaMa chặn dùng lại khung pending sau khi worker đã trả kết quả.
        key_som = (i, _freeze(t), quality, draft, moc_da, tuple(
            (f.name, _freeze(getattr(p, f.name))) for f in dataclasses.fields(p)
            if f.name not in ("skin", "makeup")))
        memo_som = omemo.da_som if omemo is not None else None
        hit_som = ((out, False) if dung_neo
                   else (memo_som.get(out, key_som) if memo_som is not None else None))
        src_som = out
        if hit_som is not None:
            out, pending = hit_som
            if pending:
                wrinkle.mark_lama_pending()
        else:
            step("tone")
            # CỌ CỤC BỘ nhóm «Skin Tone» — id panel 'tone'. Nhóm này chạm ảnh ở BA chỗ rời nhau
            # (đều màu mặt ở đây · nhiệt/sắc/rạng rỡ ở cuối vòng lặp · đều màu THÂN sau vòng lặp),
            # nên nó có ba lần trộn chứ không một. Cùng một mask, cùng một nét — người dùng bấm cọ
            # trên tiêu đề «Skin Tone» và cả sáu thanh của nhóm đều nghe theo vùng đã tô.
            was = out
            out = skintone.unify(out, face, p.tone, t, mc)
            out = localmask.blend_win(was, out, lmask("tone"), box)
            step("blemish")
            # Gate = đúng thoát-sớm của `strayhair.remove`: `core.norm(amount) <= 0 → return
            # bgr.copy()` TRƯỚC khi đọc `mask` — nên truyền None khi tắt là trùng bit tuyệt đối.
            # CỌ BẢO VỆ (MASK-01): thanh Stray Hair thuộc nhóm panel 'cleanup' — nằm trong
            # `PROTECT_SCOPE`. Đây là phép VÁ THEO MASK (Telea đọc lân cận), nên bảo vệ đi vào
            # chính MASK DETECTOR qua `apply_edits` chứ không trộn ảnh sau khi vá: sợi trong
            # vùng bảo vệ không bị vá ngay từ đầu, không có nửa sợi nhoè ở mép. `apply_edits`
            # KHÔNG ghi vào mask của analyzer (nó sống trong memo `mc`) và trả đúng object cũ
            # khi không có nét 'protect' ⇒ trùng bit.
            # CỌ SỬA MASK (HAIR-01, 18/09): nét nhóm 'cleanup' đi vào CÙNG lời gọi ấy qua
            # `edits` — thêm ⇒ `max`, bớt ⇒ nhân (1 − m), theo đúng thứ tự vẽ, rồi MỚI nhân
            # (1 − Bảo vệ). Thứ tự ấy là lời hứa của hai công cụ: cọ Bảo vệ luôn thắng, kể cả
            # khi người dùng lỡ tô thêm đè lên vùng đã bảo vệ.
            # `stray_win()` là CÙNG mảng mà nhánh khung ở cuối vòng lặp lấy làm mốc trừ — xem
            # ghi chú của nó ngay sau `analysis`.
            out = strayhair.remove(out, face, p.blemish.stray_hair,
                                   (stray_win() if norm(p.blemish.stray_hair) > 0.0 else None))
            # CỌ CỤC BỘ nhóm «Blemish Removal» — id panel 'blemish'. Mốc `was` đặt SAU `strayhair`
            # là cố ý: thanh Stray Hair Removal nằm ở nhóm panel 'cleanup', KHÔNG phải 'blemish',
            # nên nó không được đi theo mask của nhóm này. Cùng lý do, nhánh tóc bay toàn khung ở
            # cuối vòng lặp cũng để nguyên.
            was = out
            # `lama`/`lama_nen` (UNIFY PHA 1, 09/08): CÙNG biểu thức với lời gọi wrinkle.reduce
            # phía dưới — nháp tắt LaMa; preview NÉT miss ô thì trả Telea + lamaPending + trạm
            # nền (khuôn trạm nền của wrinkle-LaMa); export/tile (`quality == "exact"`) và thước QA
            # (`lama_nen_ep=False` từ compare_quality) đồng bộ chờ-đủ. Trước Pha 1 LaMa blemish
            # chạy ĐỒNG BỘ mỗi khung kéo: đo color 5 472 ms/khung · HSL 3 493 · LUT 3 508
            # (đối chứng bỏ LaMa: 518/281/197; luật trạm nền ở `docs/BAY-RETOUCH.md` §K4).
            # Gate = đúng thoát-sớm của `blemish.remove`: `core.norm(p.blemish_amount) <= 0 →
            # return` TRƯỚC khi đọc `spots`/`editable` (spots=None khi đó chưa kịp rơi vào nhánh
            # `_detect_cached` — nhánh ấy chỉ chạy sau cổng amount). Tắt thì None, trùng bit.
            _blemish_mo = norm(p.blemish.blemish_amount) > 0.0
            # CHỌN TỪNG ĐỐM (SPOT-01, 18/09): bỏ khỏi danh sách những đốm Boss đã tắt bằng tay.
            # Danh tính là HÌNH HỌC ở hệ khung chuẩn hoá (`box` + `frame_hw` đổi pixel mảnh cắt
            # sang hệ ấy) nên proxy 1600 px và bản xuất 8192 px tắt CÙNG một đốm; loại trừ không
            # khớp ứng viên nào bị bỏ qua, không bao giờ rơi sang đốm khác. `spots_off` rỗng ⇒
            # `filter_spots` trả đúng đối tượng danh sách đã nhận — đường cũ trùng bit.
            out = blemish.remove(
                out, face, p.blemish, t, mc,
                spots=(spotpick.filter_spots(list(analysis.spots), p.blemish.spots_off,
                                             box, frame_hw)
                       if _blemish_mo else None),
                editable=(analysis.editable if _blemish_mo else None),
                # BẢN 2 ⇒ `lama=False` KHÔNG ĐIỀU KIỆN: nhánh LaMa của `remove` khi ấy thuộc về
                # trạm TRƯỚC MÀU, không còn ai trên đường này gọi nó. Ba ca, cùng một kết luận:
                # nháp vốn đã `lama=False`; trạm vá xong thì gọi lần hai là vá chồng; trạm CHƯA vá
                # xong (ô còn treo) thì gọi lần hai là xếp thêm một job LaMa khoá SAU MÀU — đúng
                # cái job mà cả việc dời trạm sinh ra để khỏi phải chạy.
                # BẢN 1 (thiếu trường) ⇒ `lama=not draft`, tức nhánh cụm lớn chạy Ở ĐÂY, sau màu,
                # đúng như bản 1.9. `remove` vẫn giữ nhánh ấy cho người gọi TRỰC TIẾP (tests,
                # bench/retouch_contact_sheet.py) — đường đồng bộ, tự đủ.
                lama=(False if co_va_mun else not draft),
                lama_nen=_lama_nen,
                # Cụm lớn đã do trạm TRƯỚC MÀU vá ⇒ bỏ chúng khỏi cả Telea lẫn bước hạ lớp high ở
                # đây (xem khối `vamun` đầu hàm). Trạm CHƯA vá được — hoặc cờ TẮT nên không có
                # trạm nào — ⇒ False ⇒ Telea đắp tạm y như bản 1.9.
                bo_cum_lon=(i in da_va_cum))
            # ── KHỬ VÂN/VẢY MÔI — bước BLEMISH, không phải bước MAKEUP ──────────────────────
            # Người dùng thấy: môi khô hết bong vảy, mà vân môi vẫn còn. Đây là "dưỡng môi", và
            # ngoài đời dưỡng môi đi TRƯỚC son — nên nó phải đứng trước stage makeup ở dưới, nếu
            # không thì lớp son được đánh lên trước rồi mới bị top-hat cạo, tức cạo chính lớp son.
            # The parameter is in the blemish group (Retouch tab, by Boss order) while the algorithm
            # lives in makeup.py, because the lip mask is there and has no second copy — see the docstring.
            out = makeup.lip_flakes(out, face, p.blemish.lip_flakes, t, mc)
            # ── LÀM SẠCH VÙNG CÁNH MŨI ──────────────────────────────────────────────────────
            # Người dùng thấy: mấy chấm đen và vệt bẩn quanh hai cánh mũi mờ đi, mà hai lỗ mũi
            # vẫn đen y như cũ. Đứng ngay sau bộ vá đốm vì cùng loại việc (xoá khuyết điểm nhỏ),
            # và TRƯỚC bước làm mịn — để freqsep làm việc trên vùng đã sạch chứ không phải đi
            # kéo nhoè mấy chấm đen ra thành vệt xám.
            out = nostril.cleanup(out, face, p.blemish.nostril_cleanup, t, mc)
            # Chốt vế thứ nhất của nhóm «Blemish Removal»: vá đốm + dưỡng môi + cánh mũi.
            out = localmask.blend_win(was, out, lmask("blemish"), box)
            step("wrinkle")
            # CỌ CỤC BỘ nhóm «Facial Wrinkles» — id panel 'wrinkle', khớp 1:1 với đúng một lời gọi.
            # Đây là nhóm sạch nhất trong bốn nhóm: cả chín thanh của panel đều vào `wrinkle.reduce`.
            was = out
            # `hair=analysis.stray_hair` (07/08/2026): head tóc con analyzer ĐÃ TÍNH sẵn mỗi mặt
            # nhưng trước đây chỉ `editable` được truyền — với Frangi, sợi tóc là "đường tối
            # thuôn dài" hoàn hảo nên nó vừa ăn lực oan vừa định thang p95 dìm nếp thật. Mask
            # này vào khoá memo lớp Q của wrinkle (so byte như editable) — xem `_lop_qua_memo`.
            # `lama=not draft` (08/08 đêm — briefing nhap600): khung NHÁP lúc kéo tắt nhánh
            # LaMa — kéo thanh màu đổi byte ảnh mỗi khung làm memo cụm Q trượt, ô LaMa dựng lại
            # MỖI khung ~1,9s cho patch mà amount≤50 còn không dùng. Phiên nét/xuất giữ True.
            # `lama_nen` CHỈ preview nét (09/08 — chữa «engine stopped answering»): khung nét
            # đầu của một cụm Q mới từng phải đứng chờ nạp ORT + ≤4 ô × ~2,1 s NGAY TRONG một
            # request /preview (đo 13 970 ms — nổ watchdog 8 s của app). Nay khung đó trả ngay
            # bản tần-số + `lamaPending` trong meta, LaMa đắp ở luồng nền, app xin lại sau
            # ~400 ms. `quality == "exact"` (xuất + tile) KHÔNG treo — bản xuất phải trọn.
            # Gate = đúng vòng lặp của `wrinkle._weights`: mọi thanh trong SLIDER_REGIONS có
            # `norm(...) <= 0` đều bị `continue`, w toàn 0, `reduce` thoát ở `np.any(w > 1e-3)`
            # — `editable`/`hair` khi đó chỉ bị `np.minimum` với mảng 0 (kết quả vẫn 0) hoặc
            # không được đọc. Duyệt bằng CHÍNH `wrinkle.SLIDER_REGIONS` chứ không chép tay danh
            # sách trường (bẫy J-1: 5 thanh câm vì lệch một chữ).
            _wrinkle_mo = any(norm(float(getattr(p.wrinkle, f, 0.0))) > 0.0
                              for f in wrinkle.SLIDER_REGIONS)
            out = wrinkle.reduce(out, face, p.wrinkle, t, mc,
                                 editable=(analysis.editable if _wrinkle_mo else None),
                                 hair=(analysis.stray_hair if _wrinkle_mo else None),
                                 # BẢN 4: lớp LaMa đã dựng + đắp TRƯỚC màu (khối «VÁ NẾP SÂU») ⇒ ở đây chỉ tần-số.
                                 lama=not draft and not nep_som,
                                 # `lama_nen_ep` (phản biện 09/08 — compare_quality): thước QA
                                 # fast-vs-exact phải ÉP đồng bộ, không thì bản fast vĩnh viễn
                                 # thiếu LaMa (MaskCache mới mỗi lượt → probe luôn trượt) và
                                 # delta thổi phồng với preset có wrinkle.
                                 lama_nen=(lama_nen_ep if lama_nen_ep is not None
                                           else (quality == "fast" and not draft)),
                                 # Ô cụm Q của PHIÊN (UNIFY PHA 3). TRẠM LaMa nền thì KHÔNG theo
                                 # phiên — một luồng nền cho cả tiến trình, xem `wrinkle._TRAM`.
                                 memo=o_lop, tier=o_tier,
                                 # BẢN ≥ 2 (19/09, phản biện lane CORE): đuôi LaMa đọc ramp ĐÚNG
                                 # CHỖ và KHÔNG dựng lớp LaMa khi mọi thanh (trừ mắt) ≤ 50 — lớp
                                 # ấy nhân 0 ở mọi pixel, mà ô của nó băm nội dung SAU màu nên
                                 # mỗi cú chốt màu trả lại 1–4 lượt suy luận + `lamaPending`.
                                 # Năm chip chủ thể của app đều ≤ 50. BẢN 1: đuôi 1.9 từng bit
                                 # (kể cả chỗ ramp lệch hộp) — xem `wrinkle.reduce`.
                                 lama_dung_cho=co_va_mun,
                                 kiem_huy=(lambda: step("wrinkle")))
            out = localmask.blend_win(was, out, lmask("wrinkle"), box)
            if memo_som is not None:
                memo_som.put(src_som, out, key_som, wrinkle.lama_pending())
        if ghi_neo:
            neo_mat.append((box, out))
        key_muon = (i, _freeze(t), quality, draft, moc_da, tuple(
            (f.name, _freeze(getattr(p, f.name))) for f in dataclasses.fields(p)
            if f.name != "makeup"))
        memo_muon = (omemo.da_muon if omemo is not None else
                     frame_cache.setdefault((_KHOA_DA_MUON_TAM, i), MemoAnh()) if memo_tam else None)
        hit_muon = memo_muon.get(out, key_muon) if memo_muon is not None else None
        src_muon = out
        if hit_muon is not None:
            out, pending = hit_muon
            if pending:
                wrinkle.mark_lama_pending()
        else:
            step("smooth")
            # CỌ CỤC BỘ nhóm «Skin Retouching» — id panel 'skin'. Nhóm này chạm ảnh ở HAI chỗ: làm
            # mịn ở đây, và dodge&burn ở dưới. `skin.texture`/`clarity`/`glossiness` KHÔNG thuộc
            # nhóm này — panel để chúng ở nhóm riêng 'texture', và nhóm ấy có cọ RIÊNG từ 18/09
            # (`lmask("texture")` bọc `local_contrast` + nhánh hạt TAY ở dưới).
            was = out
            # Gate = đúng thoát-sớm của `freqsep.smooth_skin` (ba vế, chép nguyên văn): tắt cả
            # ba thì hàm trả bản sao TRƯỚC khi đọc `editable` — None trùng bit tuyệt đối.
            # HM-RT-21: phương pháp «cbdl» thì thanh `freq_sep` thuộc về tháp đa tầng ⇒ tách tần số nhận bản
            # `freq_sep = 0` (hai thanh Textured Smoothing / Skin Softening vẫn chạy như cũ), rồi `cbdl.smooth`
            # ngay sau, cùng mốc `was` + cọ 'skin'. Phương pháp «freqsep» (mặc định) ⇒ `sk_fs is p.skin` —
            # đúng đối tượng cũ, `cbdl.smooth` trả bản sao ⇒ trùng bit.
            sk_fs = dataclasses.replace(p.skin, freq_sep=0.0) if cbdl.chon(p.skin) else p.skin
            out = freqsep.smooth_skin(out, face, sk_fs, t, mc,
                                      editable=(analysis.editable
                                                if (norm(sk_fs.freq_sep) > 0.0
                                                    or norm(sk_fs.textured_smoothing) > 0.0
                                                    or norm(sk_fs.skin_softening) > 0.0)
                                                else None))
            if cbdl.bat(p.skin):
                # Công thức ≥ 7: chân tóc được giữ khi thanh con × độ mạnh vượt ngưỡng cực (`cbdl._giu_chan_toc`);
                # ≥ 8: hành lang sâu thêm (`cbdl._NOI_HANH_LANG`). Mức vừa/mặc định trùng bit, công thức 1–6 không đổi.
                out = cbdl.smooth(out, face, p.skin, t, mc, editable=analysis.editable,
                                  bao_ve_chan_toc=pipeline_version_of(p) >= PIPELINE_VERSION_MAT_LON_RAW_SAU,
                                  hanh_lang_sau=pipeline_version_of(p) >= PIPELINE_VERSION_BAN_8)
            out = localmask.blend_win(was, out, lmask("skin"), box)
            step("shine")
            # Vế thứ hai của «Blemish Removal»: Reduce Face Shine · Dark Circles · Eye Bags — ba
            # thanh này đọc `p.blemish` và nằm trong nhóm panel 'blemish' dù thuật toán ở skintone.py.
            was = out
            # Ô lớp ΔLab bóng dầu của PHIÊN (UNIFY PHA 3) — cùng lẽ với hai ô trên.
            out = skintone.reduce_shine(out, face, p.blemish, t, mc, o_shine, o_tier)
            out = skintone.dark_circles(out, face, p.blemish, t, mc)
            out = localmask.blend_win(was, out, lmask("blemish"), box)
            step("dodgeburn")
            # Vế thứ hai của «Skin Retouching»: Even + Sculpt. `submental_lift` ngay dưới KHÔNG vào
            # mốc này — nó đọc `p.reshape.double_chin`, tức thanh của panel Reshape.
            was = out
            out = dodgeburn.even(out, face, p.skin, t, mc)
            out = dodgeburn.sculpt(out, face, p.skin, t, mc)
            out = localmask.blend_win(was, out, lmask("skin"), box)
            # ── CẰM ĐÔI, VẾ THỨ HAI: LÀM SÁNG BÓNG ĐỔ DƯỚI CẰM ──────────────────────────────
            # Người dùng thấy: kéo Double Chin thì cái ngấn vừa gọn lại VỪA mờ đi.
            #
            # Vế thứ nhất (kéo đường viền lên) nằm ở bước bóp mặt cuối chuỗi; `reshape.SLIDERS` đã
            # ghi nguyên văn từ trước rằng "chỉ warp là chưa đủ… pipeline kết hợp thêm một lượt
            # dodge", và lượt dodge đó chưa từng tồn tại cho tới đợt này. Ở đây chứ không ở bước
            # warp vì đây là phép về SẮC ĐỘ, nó cần mask da và MaskCache của mảnh cắt; warp thì
            # chạy toàn khung và sau mọi bộ lọc.
            #
            # TRƯỚC warp là đúng thứ tự: vệt tối được làm mờ rồi mới bị kéo lên cùng với đường
            # viền, nên hai vế đi cùng nhau. Làm sáng SAU warp là làm sáng theo một hình học cũ.
            out = skintone.submental_lift(out, face, p.reshape.double_chin, t, mc)
            step("contrast")
            # Nhóm panel 'texture' (Surface · Glossiness · Texture · Clarity). Mốc `was` có từ
            # MASK-01 (18/09) vì 'texture' nằm trong `PROTECT_SCOPE`: Clarity +100 trên một nốt
            # ruồi đã bảo vệ vẫn làm nó đậm lên nếu bước này đứng ngoài. Không nét 'texture' và
            # không nét 'protect' ⇒ `lmask` trả None ⇒ `blend_win` trả ĐÚNG `out` — trùng bit.
            was = out
            out = freqsep.local_contrast(out, face, p.skin, t, mc)
            out = localmask.blend_win(was, out, lmask("texture"), box)
            # Vế thứ hai của «Skin Tone»: Temperature · Tint · Radiance · Rosy. `local_contrast`
            # ngay trên đứng NGOÀI mốc — nó là nhóm panel 'texture'.
            was = out
            out = skintone.tone(out, face, p.tone, t, mc)
            out = localmask.blend_win(was, out, lmask("tone"), box)

            # ── MAKEUP: AFTER skintone.tone, BEFORE grain-match (a Boss decision) ────────────────
            # After the LAST skin step, because lipstick must sit on a base already cleared of
            # blemishes, smoothed and evened — earlier, freqsep would blur the lipstick edge and the
            # dodge&burn ops would read dyed skin colour.
            # Before grain so the grain covers the lipstick (anti-"sticker" — see the grain block below).
            # Before reshape, naturally: the warp is last, lip colour follows the lips when the face is
            # reshaped, and the mask need not be rebuilt. `touched` guards the door: a group toggled
            # off or every amount = 0 ⇒ skip the WHOLE stage, not one colour round trip — the
            # empty-preset invariant holds bit for bit.
            # `mk_idx` — chỉ số khuôn mặt cho đường per-face (G2). CHỈ khác None khi preset thật
            # sự có danh sách `faces`, đúng lệ nhánh nhuộm tóc ở cuối hàm: `None` nghĩa là "dùng
            # bộ phẳng", tức hành vi trước 01/08 từng bit, nên preset không có `faces` đi qua đây
            # không đổi một phép tính nào.
            #
            # BẢN TRƯỚC 02/08 KHÔNG TRUYỀN CHỈ SỐ NÀY, và đó là một thanh trượt câm im lặng nữa:
            # `makeup.apply` mặc định `index=None` ⇒ `for_face` luôn trả bộ PHẲNG ⇒ mọi bộ makeup
            # riêng của từng khuôn mặt mà Đại ca tinh chỉnh trong app KHÔNG BAO GIỜ tới được ảnh.
            # Tính năng có params, có UI, có bộ kiểm riêng (`test_makeup_perface.py` — nhưng nó
            # gọi thẳng `makeup.apply` với `index=…`, đúng cái bẫy đã sập với `lip_flakes`), mà
            # đường duy nhất người dùng đi qua thì bỏ quên đúng một đối số.
            if memo_muon is not None:
                memo_muon.put(src_muon, out, key_muon, wrinkle.lama_pending())
        mk_idx = i if getattr(p.makeup, "faces", None) else None
        if makeup.touched(p.makeup):
            step("makeup")
            out = makeup.apply(out, face, p.makeup, t, mc, index=mk_idx,
                               memo=(frame_cache.setdefault((_KHOA_TRUOC_SON, i), MemoAnh())
                                     if memo_tam else None))

        # ── GRAIN: bù lại thứ đã mất, ngay trên mảnh cắt ────────────────────────────────
        # Grain KHÔNG phải hiệu ứng độc lập — nó bù lại kết cấu mà bước làm mịn lấy đi. Nên
        # lượng grain tỉ lệ với mức làm mịn THỰC SỰ chạy: không làm mịn thì không thêm gì, và
        # preset rỗng phải trả về ảnh y hệt ảnh vào.
        #
        # Đo nhiễu ở vùng NGOÀI mask da của chính mảnh cắt (tóc, phông), rồi trả lại đúng lượng
        # đó vào vùng da. Vùng da mịn tuyệt đối nằm cạnh phông còn nhiễu là dấu hiệu lộ liễu
        # nhất của ảnh đã qua xử lý — rõ hơn cả việc mất lỗ chân lông.
        sk = p.skin
        # `blemish_amount` KHÔNG còn trong công thức này — và đây là một lỗi đo được chứ không
        # phải dọn dẹp: kéo "Freckles & Acne" 100 làm grain rắc lên TOÀN vùng da (đo trên
        # demo_train_19: 45.6k px đổi, hai mảng má 33k + trán 12k, meanΔ≈14/255) trong khi phần
        # vá đốm thật chỉ chạm 2.2k px — người dùng đọc đúng hiện tượng: "xoá mụn làm toàn bộ
        # ảnh giảm chất lượng, mất nét". Vá đốm ngày nay là phép CỤC BỘ giữ kết cấu 0.90 lần
        # vành da (xem blemish.remove, ranh giới dog_large) — không lấy đi texture toàn vùng
        # nào để mà phải bù. Grain chỉ còn theo ba thanh làm mịn THẬT.
        smoothing = max(sk.freq_sep, sk.textured_smoothing, sk.skin_softening) / 100.0
        # ── AI QUYẾT LƯỢNG HẠT: người dùng trước, engine sau ────────────────────────────
        # `skin.grain_amount` = 0 giữ nguyên nghĩa "TỰ ĐỘNG" — engine đo nhiễu vùng ngoài da rồi
        # khớp lại, đúng từng bit như trước. Kéo lên khỏi 0 là người dùng nói "tôi biết tôi muốn
        # bao nhiêu", và lúc đó cả ba thứ engine dùng để tự quyết đều bị gạt sang một bên:
        # `measure_noise`, hệ số `t.grain_match`, VÀ mức làm mịn.
        #
        # KHÔNG gác thêm điều kiện `smoothing > 0` cho nhánh tay, dù nghe có lý ("hạt là để bù
        # phần làm mịn lấy đi"): gác thế là thanh trượt lại CÂM trên mọi preset không làm mịn —
        # đúng cái bệnh mà đợt này đi chữa, chỉ hẹp hơn một chút. Cũng không gác `grain_match`:
        # công tắc đó nói "đừng TỰ khớp", không nói "cấm tôi tự đặt".
        manual = norm(sk.grain_amount)
        if manual > 0.0:
            skin = mc.skin
            if makeup.touched(p.makeup):
                skin = np.maximum(skin, makeup.zone(p.makeup, mc, index=mk_idx))
            step("grain")
            # Nhánh TAY thuộc nhóm panel 'texture' ⇒ nghe theo cọ Bảo vệ qua `lmask("texture")`
            # (MASK-01). Không nét ⇒ None ⇒ trùng bit đường cũ.
            was = out
            out = add_grain(out, manual * noise.SKIN_GRAIN_MAX, skin)
            out = localmask.blend_win(was, out, lmask("texture"), box)
        elif sk.grain_match and smoothing > 0:
            skin = mc.skin
            # Grain COVERS the makeup area too (a Boss decision): the skin mask deliberately SUBTRACTS
            # the lips, so without widening it lipstick becomes a flat patch next to grainy skin —
            # recreating exactly the flaw grain-match exists to fix. The makeup area is also
            # EXCLUDED from the noise-measurement side (1 − skin) — measuring on freshly dyed lips
            # measures a number we just falsified ourselves.
            # When makeup does not run, `skin` stays EXACTLY mc.skin — not one bit changes.
            if makeup.touched(p.makeup):
                skin = np.maximum(skin, makeup.zone(p.makeup, mc, index=mk_idx))
            sigma = measure_noise(sub, 1.0 - skin) * t.grain_match * smoothing
            if sigma > 1e-4:
                step("grain")
                # NHÁNH TỰ KHỚP ĐI THEO CỌ CỦA NHÓM «Skin Retouching», dù công tắc Match Grain
                # nằm ở nhóm panel 'texture'. Lý do nằm ngay ở câu mở đầu khối này: grain-match
                # KHÔNG phải hiệu ứng độc lập, nó BÙ lại kết cấu mà bước làm mịn lấy đi. Làm
                # mịn giờ chỉ chạy trong vùng tô, nên rắc hạt ra cả khuôn mặt là rắc lên chỗ
                # chưa hề bị lấy đi gì — người dùng tô mịn đúng một bên má rồi thấy cả mặt nổi
                # hạt, và bất biến "ngoài nét 0 điểm lệch" chết ngay tại đây.
                # Nhánh TAY (`manual > 0`, thanh Grain Amount) giữ nguyên toàn vùng da: đó là
                # người dùng tự đặt lượng hạt, không phải phần bù của ai cả.
                was = out
                out = add_grain(out, sigma, skin)
                out = localmask.blend_win(was, out, lmask("skin"), box)

        # Ghép mảnh đã xử lý trở lại khung. Không cần làm mềm mối nối: mọi phép ở trên đều
        # blend qua mask da, và mask da bằng 0 ở rìa mảnh cắt (đó chính là điều kiện `fs_crop_pad`
        # bảo đảm), nên pixel ở rìa mảnh ra bằng đúng pixel vào.
        y, x = box
        full = prev_out.copy()
        full[y, x] = out
        out = full

        # Dán mask da mặt ra khung — CHỈ khi có người dùng tới, vì ở 44.8 MP mỗi mảng là 180 MB.
        if float(params.tone.unify_body) > 0.0:
            fs = np.zeros(out.shape[:2], np.float32)
            fs[y, x] = mc.skin
            frame_skin.append(fs)

        # ── TÓC BAY NGOÀI MẢNH CẮT: nhánh nền chạy lại trên KHUNG ĐẦY ĐỦ ──────────────────
        # Mảnh cắt ở trên chừa 0.55 IPD quanh bbox mặt, đủ cho mọi bộ lọc CỤC BỘ vì chúng chỉ
        # ghi trong mask da. Tóc bay thì KHÔNG cục bộ theo nghĩa đó: nó nằm phía TRÊN đầu và
        # xa hơn 0.55 IPD, tức detector nhìn thấy đúng phần bị cắt mất — nhánh nền sẵn sàng
        # nhìn 1.9 IPD mà chưa bao giờ nhận được nhiều hơn 0.55.
        #
        # Nới `fs_crop_pad` là cách sai để chữa: mảnh cắt là hộp của MỌI solver và mọi ngưỡng
        # mask đã hiệu chỉnh theo nó, cộng ~4× số pixel cho từng bộ lọc. Nên chỉ nhánh nền
        # chạy lại ở khung, và chỉ khi thanh Cleanup thật sự bật: đo ở 1600px, một frame kéo
        # slider đi từ 11 ms lên 53 ms (phần thêm gần như toàn bộ nằm ở `remove`, vì hộp vá
        # rộng hơn mảnh cắt), còn preset rỗng giữ nguyên 10 ms. Trong ngân sách ~100 ms của
        # preview ghi ở đầu file.
        #
        # ẢNH NGUỒN là `bgr` — THAM SỐ của hàm, tức tấm CHƯA qua Color/Tone. Điều kiện bắt buộc
        # là nó KHÔNG ĐỔI theo slider, vì kết quả được memo trong `mc`: đưa `out` vào đây thì mỗi
        # nấc thanh màu là một tấm ảnh khác trong khi memo vẫn trả kết quả cũ — sai một cách im
        # lặng. Trên đường `Session` thì `bgr` CHÍNH LÀ nguồn của cache, nên nó trùng khít hợp
        # đồng `analyzer.analyze(mc.bgr, ...)`. Khi người gọi không truyền `caches`, `apply` tự
        # dựng cache từ mảnh cắt của `out` (đã qua màu) — hai nguồn lệch nhau đúng bằng bước màu,
        # y như đường `render_file` vẫn lệch từ trước; ghi ra đây để người sau khỏi tưởng là mới.
        if p.blemish.stray_hair > 0:
            subject_coarse = (
                frame_cache.get(_STRAYHAIR_SUBJECT_KEY)
                if frame_cache is not None else None
            )
            subject_cache_tag = (
                frame_cache.get(_STRAYHAIR_SUBJECT_TAG_KEY)
                if frame_cache is not None else None
            )
            # API HAI GIÁ TRỊ, không phải ba. Bản mở rộng nguồn-lấp của stray-nền đã bị trả lại
            # (nó ăn nhầm vật thể cầm tay và vai — dấu chân trùm hộp phấn trên demo_train_34) và
            # không còn trong mã; call-site phải khớp API đang chạy.
            frame_mask, _ = strayhair.background_frame(
                bgr,
                frame_face,
                mc,
                subject_coarse=subject_coarse,
                subject_cache_tag=subject_cache_tag,
                # Khung NHÁP im tuyệt đối — mask nháp lệch mask khung nét (IoU 0,87 ở 900px)
                # nên nháy nó lúc kéo là hiện một phép xoá KHÁC phép xoá sẽ xuất ra; và nó
                # tốn 337 ms/khung đúng lúc cần nhẹ nhất. Xem `strayhair.FRAME_MIN_IPD`.
                draft=draft,
            )
            # PHÔNG CÓ PHẲNG KHÔNG — câu hỏi này quyết định CÁCH VÁ ở cuối khối. Nhánh nền chỉ
            # trả về mask khi nó đo được một mức nền phẳng (`BG_MAX_MAD`); nó trả None thì hoặc
            # không có sợi nào, hoặc phông KHÔNG phẳng.
            phong_phang = frame_mask is not None
            if frame_mask is None and not draft and localmask.has_add(lcleanup()):
                # NGƯỜI DÙNG TÔ THÊM mà detector im (không tìm ra sợi nào, hoặc nhánh nền tự
                # tắt vì phông không phẳng). Không có mask nền
                # để sửa thì dựng một mask KHÔNG, rồi để `apply_edits` cộng nét vào: thiếu bước
                # này thì cọ chết đúng ở ca người ta cần nó nhất. Khung NHÁP vẫn im như cũ —
                # `draft` không được hiện một phép xoá khác phép xoá sẽ xuất ra.
                frame_mask = np.zeros(frame_hw, np.float32)
            if frame_mask is not None:
                # THỨ TỰ (HAIR-01): sửa mask TRƯỚC rồi mới trừ phần mảnh cắt. Ngược lại thì nét
                # tô thêm nằm trong mảnh cắt sẽ được cộng LẠI vào mask khung sau khi vừa bị trừ
                # đi, tức vá hai lần lên cùng pixel. Với ảnh không có nét 'cleanup'/'protect'
                # `apply_edits` trả ĐÚNG object vào, và hai phép còn lại đều là phép NHÂN từng
                # phần tử nên đổi chỗ cho nhau không đổi kết quả ⇒ đường cũ trùng bit.
                frame_mask = localmask.apply_edits(frame_mask, None,
                                                   edits=lcleanup(), protect=lprotect())
                # Trừ phần mảnh cắt ĐÃ vá: hai lần inpaint lên cùng pixel là công vô ích, còn
                # sợi mà bản trong mảnh từ chối thì vẫn được bản khung vá TRỌN, kể cả đoạn nằm
                # trong mảnh. Ngưỡng 0.08 chứ không phải 0.005: `remove` chỉ thật sự vá ở
                # `soft > 0.08` (xem `hard` trong hàm đó), nên trừ theo 0.005 là trừ cả cái vành
                # feather mà bản mảnh cắt KHÔNG hề vá — để lại một dải mảnh không ai sửa.
                # Mốc trừ là `stray_win()` — mask mảnh cắt ĐÃ SỬA, không phải mask detector thô:
                # nét tô thêm trong mảnh đã được nhánh trên vá, nét tô bớt thì nhánh trên KHÔNG
                # vá nên phần ấy phải ở lại cho nhánh khung (rồi chính `apply_edits` trên kia
                # xoá nó khỏi mask khung luôn — cùng một dãy nét, không thể lệch).
                frame_mask[y, x] *= (stray_win() <= 0.08).astype(np.float32)
                # Kiểm nội dung TRƯỚC khi gọi: `remove` trả `bgr.copy()` khi mask rỗng, và ở
                # 44.8 MP một bản sao vô ích là 537 MB.
                if float(frame_mask.max(initial=0.0)) > 0.005:
                    # `backdrop_fill`: mask này nằm trên PHÔNG, nên lấy màu từ mức nền đo
                    # được thay vì để Telea suy từ lân cận — xem `strayhair.remove`. Không có nó
                    # thì gốc sợi chạm khối tóc bị tô bằng màu tóc, và để tránh vệt đó thì phải
                    # cắt cụt mask ở gốc, tức xoá sợi nửa vời — thứ trông tệ hơn cả sợi nguyên.
                    #
                    # NHƯNG `backdrop_fill` ĐỨNG TRÊN MỘT GIẢ ĐỊNH: phông PHẲNG. Nó đo mức nền
                    # bằng closing/opening, và trên phông có vân (vải, bokeh, tường gạch) phép
                    # ấy trả về một vũng bệt — vá xong là một vệt trơn nằm giữa vân. Khi nhánh
                    # nền trả None mà mask này hoàn toàn do NGƯỜI DÙNG tô (HAIR-01, 18/09) thì
                    # giả định ấy chưa bao giờ được kiểm: chính `BG_MAX_MAD` đã từ chối ảnh này.
                    # Nên ca đó đi đường Telea — suy từ lân cận, tệ hơn trên phông phẳng nhưng
                    # KHÔNG BAO GIỜ bệt trên phông có vân. Chọn theo cái đã ĐO được (phông có
                    # phẳng không), không theo cái mong muốn.
                    out = strayhair.remove(out, frame_face, p.blemish.stray_hair, frame_mask,
                                           backdrop_fill=phong_phang)

    # Điểm neo «trước da» của phiên NÉT: ghi SAU vòng mặt để một lượt dựng hỏng giữa chừng không để lại neo dở. Cờ
    # pending + số-đời đọc ĐÚNG lúc này — khung này thiếu LaMa thì neo cũng thiếu, và số-đời tăng là neo hết hạn
    # (`Session.diem_neo_cho`), y luật ô pending của `PortraitCache`.
    if ghi_neo:
        omemo.truoc_da = (khoa_neo, neo_f0, tuple(neo_mat), bool(wrinkle.lama_pending()), int(moc_da))

    # ── ĐỀU TÔNG DA THÂN: KHUNG ĐẦY ĐỦ, NGAY SAU VÒNG LẶP MẶT ────────────────────────────
    # Người dùng thấy: cổ/vai/tay hết lệch tông với mặt.
    #
    # KHUNG ĐẦY ĐỦ vì cổ, vai và tay nằm NGOÀI mảnh cắt 0.55 IPD — chạy trong vòng lặp là sửa
    # được đúng cái vành cổ sát cằm rồi dừng, để lại một đường ngang. Cùng lý do đã dựng nên
    # nhánh tóc bay ngay trên.
    #
    # SAU vòng lặp chứ không trước, và đây là phần đắt giá của quyết định: tông ĐÍCH đo trên da
    # mặt, mà da mặt vừa đi qua unify/blemish/dodgeburn/tone. Đo trước là khớp cổ vào một khuôn
    # mặt KHÔNG PHẢI khuôn mặt sẽ xuất ra — càng chỉnh mặt mạnh thì càng lệch, tức lỗi lớn dần
    # đúng ở những tấm cần nút này nhất.
    #
    # `field` (SkinField, ~138 ms) tự dò khi người gọi không truyền — cùng hợp đồng đã ghi ở
    # nhánh `background` bên dưới: thà chậm còn hơn để lời gọi trần lặng lẽ thành no-op. Đường
    # preview và export đều truyền sẵn.
    if float(params.tone.unify_body) > 0.0:
        step("body")
        field = skin_field
        if field is None:
            try:
                from . import segment as _segment
                # Dò trên `bgr` (THAM SỐ của hàm, CHƯA qua Color/Tone) chứ không trên `out`:
                # `Session` và `render_file` đều dò trên đúng tấm ấy, và một mask phụ thuộc
                # thanh màu là vi phạm thẳng luật "mask không phụ thuộc slider" của masks.py.
                field = _segment.segment(bgr)
            except Exception:
                field = None
        # Vế thứ ba của «Skin Tone», và là vế TOÀN KHUNG: `box=None` vì `out` ở đây đúng là cả
        # khung, không phải mảnh cắt. Bỏ vế này ra ngoài mask là cọ «tông da» chạy đúng năm
        # thanh trong sáu — thanh Unify Body vẫn đổ ra toàn ảnh trong khi năm thanh kia đã bị
        # giữ trong vùng tô. Đó là loại nửa vời tệ hơn cả chưa nối.
        was = out
        out = skintone.unify_body(out, faces, params.tone, t, field=field,
                                  face_masks=frame_skin, cache=frame_cache)
        out = localmask.blend_win(was, out, lmask("tone"))

    # ── NHUỘM TÓC: KHUNG ĐẦY ĐỦ, NGOÀI VÒNG LẶP MẶT ─────────────────────────────────────
    # Người dùng thấy: cả mái tóc đổi màu, kể cả phần trên đỉnh đầu và phần rủ xuống vai.
    #
    # KHÔNG chạy trong stage makeup của vòng lặp, và đó là số đo chứ không phải sở thích: chỉ
    # 27,9–64,9% khối lượng mask tóc nằm trong hộp cắt mặt (8 ảnh demo @900px — xem docstring
    # `makeup.apply_hair`). Nhuộm trong hộp đó là để lại một CẠNH CHỮ NHẬT giữa mái tóc.
    #
    # TRƯỚC bóp mặt: mask tóc dựng trên `bgr` (ảnh CHƯA warp), nên vẽ sau warp là dán màu theo
    # một mái tóc đã dịch chỗ. Trước đổi nền cũng vậy — tóc là chủ thể, và phép tách nền phải
    # nhìn thấy màu tóc cuối cùng.
    #
    # ẢNH DỰNG MASK là `bgr` (tham số của hàm, CHƯA qua Color/Tone) còn ảnh được VẼ LÊN là
    # `out`. Hai vai khác nhau và `apply_hair` tách sẵn chúng — xem docstring hàm đó: mask được
    # memo trong `frame_cache`, mà `out` thì đổi theo từng nấc thanh màu.
    # ── PHỤC HỒI TÓC (05/09): KHUNG ĐẦY ĐỦ, TRƯỚC nhuộm ─────────────────────────────────────
    # Cùng vị trí và cùng ba lý do với khối nhuộm ngay dưới (mặt nạ tóc là của cả khung, dựng
    # trên `bgr` chưa qua Color/Tone, phải xong trước bóp mặt). TRƯỚC nhuộm vì nhuộm đọc L* gốc
    # để điều biến — sửa xong rồi mới đổi màu, đúng thứ tự tay làm. KHÔNG chạy ở khung nháp
    # (~150 ms/lượt ở ROI tóc 1 MP; khung nháp 600 px tồn tại để trả lời trong ~20 ms).
    # `frame_skin` là alpha da MẶT gom trong vòng lặp — màu da tham chiếu cho phép lấp.
    #
    # MEMO Δ BƯỚC TÓC — CHỈ KHUNG TẠM (làn X, 25/09). Kéo son 992 px trên ảnh Boss: phục hồi tóc + nhuộm = 22 ms trong
    # khung 63 ms, mà cú kéo makeup mặt gần như không chạm tóc. Giữ Δ = ra − vào của lượt tính gần nhất; khung sau =
    # vào + Δ — XẤP XỈ, nên KHÔNG BAO GIỜ ở khung nét/chốt/xuất (chúng không có neo). Khoá: danh tính điểm neo (weakref —
    # neo mới là trượt) + `draft` + khoá đoạn chân dung với bốn nhóm makeup mặt (son · phấn mắt · mày · lens) hạ về mặc
    # định. Lệch so khung tính đủ (đo 25/09, ảnh Boss @992): +25 nấc son 0,49 · phấn mắt 0,46 · mày 0,51 · lens 0; CẢ DẢI son
    # 0→100 0,96 · mày 0,84 (ảnh demo 1,42)/255 — dưới dung sai 1e-2 của lấp gần đúng ở phiên nháp. `skin.*` Ở LẠI khoá:
    # rà soát đối kháng đo cả dải `skin.even` 0→100 3,48 · `skin.texture` −100→100 6,10/255 (72 px > 2/255) — quá dung sai.
    # Má · highlight · contour (làn B: tới 1,49/255) cũng ở lại; `hair_restore.*`, `makeup.hair.*` và mọi nhóm khác vào khoá.
    # MEMO Δ TÓC QUA CÚ KÉO MÀU (làn R, 26/09 — feedback sau 3.3 §A2). Đường neo «trước màu» (kéo phơi sáng/nhiệt… trên
    # khung cháy vì công thức) KHÔNG có `diem_neo` ⇒ trước làn R cả hai memo tạm TẮT ở đây và mỗi khung dựng lại đủ bước
    # tóc (51 ms trong khung 115 ms @1116, ảnh Boss). Đầu ra bước tóc phụ thuộc màu (lấp theo màu tóc/da tham chiếu, mượt
    # theo luma) ⇒ không có ô trùng bit nào qua cú kéo màu; ô ở đây là XẤP XỈ CÓ CHẶN: khoá bỏ bảy nhóm chuỗi màu, Δ cộng
    # của lượt tính gần nhất, và chỉ dùng khi đầu vào bước tóc TRƯỢT ít (TB |Δ vào|·255 trên pixel tóc bị sửa, lưới thưa 4,
    # ≤ `TOC_MAU_TRUOT`) — trượt quá ⇒ tính lại + gieo lại (sai số không cộng dồn: luôn so với lượt ĐÃ TÍNH). Khung ĐẦU
    # gieo từ Δ tóc của khung NÉT vừa chốt (`OMemoPhien.toc`, nhánh dưới). Đo 26/09 ảnh Boss, cú kéo ma trận +0,25 → −0,2 EV
    # @1116 (so khung-từng-khung trên chính cú kéo ấy): khung p50 117 → 65,5 ms, khung đầu 120 → 70; so tính đủ TB
    # 0,15–0,31 · p99,9 ≤ 3,7 · max ≤ 13,5/255 (≤ 29 px > 8); so khung NÉT (sự thật) TB 0,20–0,37 vs tính đủ 0,27–0,31 — dưới
    # sai số tầng LUT kéo màu đã chấp nhận trên khung sạch (hộp mặt TB 1,48 · p99 7). Khung nét/chốt/xuất không bao giờ vào
    # (không neo). `RETOUCH_NO_TOC_MAU=1` tắt để đo đối chứng.
    # LÀN R2 (26/09): (a) cú kéo DA đi cùng nhánh có chặn này (`_NHOM_TOC_TRUOT` gồm `skin`); (b) trượt đã quá nửa trần ⇒
    # neo lại Δ ở luồng nền (`_neo_toc_nen`) thay vì để một khung sau vượt trần đứng tính lại bước tóc.
    khoa_toc = khoa_toc_mau = o_toc = None
    memo_toc = memo_tam or (dung_mau and frame_cache is not None and not _MEMO_TAM_OFF and not _TOC_MAU_OFF)
    neo_toc = neo_mau[0] if dung_mau else diem_neo
    if memo_toc:
        mk = params.makeup
        p_toc = dataclasses.replace(
            params, makeup=dataclasses.replace(
                mk, lips=type(mk.lips)(), eyeshadow=type(mk.eyeshadow)(), brow=type(mk.brow)(),
                lens=type(mk.lens)()))
        khoa_toc = (draft, khoa_doan(DOAN_PORTRAIT, p_toc))
        khoa_toc_mau = _khoa_toc_mau(params) if not draft else None
        o_toc = frame_cache.get(_KHOA_DELTA_TOC)
    hop_toc = o_toc is not None and o_toc[0]() is neo_toc and o_toc[2].shape == out.shape
    if hop_toc and o_toc[1] == khoa_toc:
        step("hair")
        out = np.clip(out + o_toc[2], 0.0, 1.0)     # hai bước thật đều kẹp [0,1]; Δ xấp xỉ không được đẩy ra ngoài
    elif (hop_toc and khoa_toc_mau is not None and o_toc[3] == khoa_toc_mau
          and (truot_toc := _truot_toc(out, o_toc[4])) <= TOC_MAU_TRUOT):
        step("hair")
        if truot_toc >= TOC_MAU_TRUOT * TOC_NEO_NEN and not _NEO_TOC_NEN_OFF:
            _neo_toc_nen(frame_cache, o_toc, out, khoa_toc,
                         lambda x: _buoc_toc(x, faces, params, t, frame_cache, bgr, frame_skin, draft, lambda _t: None))
        out = np.clip(out + o_toc[2], 0.0, 1.0)
    elif (not hop_toc and khoa_toc_mau is not None
          and (net_toc := _toc_thu(frame_cache.get(_KHOA_TOC_NET), khoa_toc_mau, out.shape)) is not None
          and _truot_tb(out, net_toc) <= TOC_MAU_TRUOT):
        # Khung tạm ĐẦU sau một lượt chốt (ô trống cho neo này — mỗi khung nét đổi công thức trước điểm kéo là neo mới):
        # Δ tóc của khung NÉT vừa chốt (cùng công thức trừ makeup mặt/màu, `render_tuong_tac` gửi qua `_KHOA_TOC_NET`) thu
        # về khổ này — không tính bước tóc ở khổ tạm; trượt màu so khung nét đo bằng TB màu đầu vào trên pixel Δ ≠ 0 (hai
        # khổ khác lưới). Gieo ô: các khung sau đo trượt so khung này. Đo 26/09 (ảnh kiểm): khung đầu gần khung NÉT hơn
        # đường tính đủ ở khổ tạm (kéo màu TB 0,42 so 0,50/255; kéo son xem `test_memo_khung_tam`). Ảnh Boss, kéo son ngay
        # sau chốt đổi màu: khung đầu 97 ms (tóc 49) — khung sau 36 ms.
        step("hair")
        vao_toc = out
        out = np.clip(out + net_toc[0], 0.0, 1.0)
        frame_cache[_KHOA_DELTA_TOC] = (weakref.ref(neo_toc), khoa_toc, net_toc[0], khoa_toc_mau,
                                        _mau_toc(vao_toc, net_toc[0]))
    else:
        vao_toc = out
        out = _buoc_toc(out, faces, params, t, frame_cache, bgr, frame_skin, draft, step)
        if memo_toc and out is not vao_toc:
            d_toc = out - vao_toc
            frame_cache[_KHOA_DELTA_TOC] = (weakref.ref(neo_toc), khoa_toc, d_toc, khoa_toc_mau,
                                            _mau_toc(vao_toc, d_toc) if khoa_toc_mau is not None else None)
        # Khung NÉT có neo tương tác ⇒ giữ Δ tóc (hộp khác 0) cho khung tạm ĐẦU của cú kéo kế (`OMemoPhien.toc`).
        if (omemo is not None and (omemo.truoc_da is not None or omemo.truoc_mau is not None)
                and not draft and not dung_neo and not dung_mau):
            omemo.toc = _hop_toc(params, out, vao_toc) if out is not vao_toc else None

    # ══ ĐIỂM ĐỆM CHÂN DUNG ═══════════════════════════════════════════════════════════════
    # Hết chuỗi chân dung. Mọi thứ dưới đây (bóp mặt, phông nền, làm nét, hạt, blend master)
    # đọc đúng bảy nhóm params mà `DOAN_PORTRAIT.doc` khai là "prefix không đọc" — đó là toàn bộ
    # lý do cắt ở ĐÂY chứ không sớm hơn hay muộn hơn. Xem `PortraitCache`.
    return out, faces


def _buoc_toc(out: np.ndarray, faces, params: RetouchParams, t: EngineTuning, frame_cache, bgr: np.ndarray,
              frame_skin, draft: bool, step) -> np.ndarray:
    """BƯỚC TÓC của `_portrait` (phục hồi tóc + nhuộm, khung đầy đủ) — tách ra để lượt NEO LẠI NỀN (`_neo_toc_nen`) chạy
    đúng cùng mã. Không đụng gì ⇒ trả CHÍNH `out`."""
    if not draft and faces and hairrestore.touched(params.hair_restore):
        step("hair")
        out = hairrestore.restore(out, faces, params.hair_restore, t, cache=frame_cache,
                                  src=bgr, skin_masks=frame_skin)
    for i in range(len(faces)):
        # Vòng theo mặt vì mỗi mặt có thể mang một bộ makeup riêng (per-face, G2), và
        # `apply_hair` tự chia mái tóc theo vùng ảnh hưởng của từng mặt. Ảnh MỘT mặt —
        # gần hết ảnh chân dung studio — vẫn chỉ đi qua đúng một lượt.
        idx = i if getattr(params.makeup, "faces", None) else None
        if makeup.touched_hair(params.makeup, idx):
            step("hair")
            out = makeup.apply_hair(out, faces, params.makeup, t,
                                    cache=frame_cache, index=idx, src=bgr)
        if idx is None:
            break
    return out


def _neo_toc_nen(frame_cache: dict, o_toc: tuple, vao: np.ndarray, khoa_toc: tuple,
                 tinh: "Callable[[np.ndarray], np.ndarray]") -> None:
    """NEO LẠI Δ TÓC Ở NỀN (làn R2, 26/09) — thay cho khung đứng tính lại bước tóc khi trượt vượt trần (vết native kéo phơi
    sáng: một khung/cú kéo 138–184 ms, bước tóc 65–111 ms). Trượt đã qua `TOC_NEO_NEN` × trần mà khung vẫn dùng Δ cũ ⇒ MỘT
    luồng nền tính bước tóc trên đầu vào của CHÍNH khung này (bản sao) và thay ô bằng Δ mới — neo mới ĐÚNG cho khung ấy, các
    khung sau đo trượt so với nó. Chặn: một lượt mỗi phiên tương tác (lượt đang bay ⇒ bỏ qua); ô đã đổi trong lúc tính (khung
    tính lại/gieo mới, neo khác, `release`) ⇒ kết quả CŨ, vứt. Không kịp mà trượt vượt trần ⇒ khung tính lại như cũ. Luồng
    nền chạy dải `pmap`/`pbands` NGAY trong nó (`_IN_BAND`) — không xếp hàng trong `core.POOL` trước dải của khung."""
    dang = frame_cache.get(_KHOA_NEO_TOC_NEN)
    if dang is not None and dang.is_alive():
        return
    vao = vao.copy()

    def chay() -> None:
        from . import core as _core
        _core._IN_BAND.on = True
        try:
            ra = tinh(vao)
            if ra is not vao and frame_cache.get(_KHOA_DELTA_TOC) is o_toc:
                d = ra - vao
                frame_cache[_KHOA_DELTA_TOC] = (o_toc[0], khoa_toc, d, o_toc[3], _mau_toc(vao, d))
        except Exception:                      # hỏng thì như cũ: khung vượt trần tự tính lại
            _LOG.exception("neo lại Δ tóc ở nền hỏng")
        finally:
            _core._IN_BAND.on = False
    th = threading.Thread(target=chay, name="neo-toc-nen", daemon=True)
    frame_cache[_KHOA_NEO_TOC_NEN] = th
    th.start()


#: Biên GÓC của hai núm hướng đèn, độ. Thanh trượt −100..100 ánh xạ tuyến tính vào ±70°.
#:
#: 70 chứ không phải 90: ở đúng 90° ngọn đèn nằm TRONG mặt phẳng ảnh (`Lz = 0`), và khi ấy mọi
#: bề mặt quay thẳng vào ống kính — tức phần lớn khuôn mặt — có `N·L = 0` và không nhận một tia
#: nào. Núm kéo hết cỡ mà ảnh sáng ÍT hơn nửa đường là một núm người dùng đọc ra là hỏng. Ở 70°
#: vẫn còn `cos 70° = 0,34` cho mặt phẳng trực diện, đủ để đầu thanh còn là ánh sáng.
GOC_TOI_DA = 70.0


def _anh_sang_3d(out: np.ndarray, params: RetouchParams, *, subject_alpha, mc_day,
                 step, t: EngineTuning | None = None) -> np.ndarray:
    """
    Ba núm ÁNH SÁNG 3D (`relight.py`) — KHÔNG-LÀM-GÌ khi cả ba đều bằng 0.

    THỨ TỰ (05/09): làm dịu đèn cũ → thêm đèn mới → khử bóng đổ. Dịu đèn ĐI TRƯỚC vì nó là nửa
    «xoá» của việc dời đèn: rọi đèn mới lên một khuôn mặt còn nguyên khối của đèn cũ là hai ngọn
    đèn chồng nhau. Khử bóng đi CUỐI vì nó khớp lại mô hình đèn trên ảnh đã có đèn mới — phần
    dư của một ngọn đèn Lambert bằng 0 nên hai bước trước không bị nó «khử» nhầm. Preset không
    kéo núm thứ ba ra cùng ảnh từng bit với bản 04/09 (`test_relight` bài «pipeline»).

    `t` (05/09): `EngineTuning` để `relight` đọc bốn núm `light_*` của Trung tâm cấu hình; None
    là dùng hằng số mặc định của chính `relight.py` — mọi lời gọi cũ không phải sửa.

    ĐỨNG ĐẦU `_after_portrait`, tức NGOÀI ô đệm chân dung và TRƯỚC bóp mặt. Cả ba vế có lý do:

      · NGOÀI ô đệm — `_portrait` cố ý không nhận `subject_alpha` (docstring của nó nói thẳng
        rằng việc thiếu ba đối số ấy là BẰNG CHỨNG máy kiểm được rằng nhóm nền/bóp mặt không
        chảy ngược vào phần được đệm). Phép này cần mặt nạ chủ thể để chuẩn hoá chiều sâu —
        thêm nó vào `_portrait` là phá đúng cái bằng chứng ấy để đổi lấy một lần đệm.
      · TRƯỚC bóp mặt — warp lấy mẫu lại toàn khung; rọi đèn sau warp là ước lượng chiều sâu
        trên một khuôn mặt đã bị kéo, tức bịa khối cho một hình học không có thật.
      · TRƯỚC phông nền — `background` làm việc trên phông, mà đèn ở đây chỉ rọi lên CHỦ THỂ
        (xem `relight.dung_lai_anh_sang`): đảo thứ tự cũng ra cùng ảnh, nhưng đặt ở đây thì
        toàn bộ chuỗi «đọc chiều sâu» nằm gọn một chỗ.

    GIÁ PHẢI TRẢ, nói ra vì nó đo được: nằm ngoài ô đệm nghĩa là MỖI nấc kéo bất kỳ thanh nào
    cũng chạy lại model chiều sâu (≈ 210 ms) khi hai núm này khác 0. Cổng thoát-sớm ở dòng đầu
    là thứ giữ cho lô KHÔNG bật ánh sáng không trả một mili-giây nào — và đó là mọi lô hôm nay.

    `mc_day` là `MaskCache` TOÀN KHUNG của khuôn mặt đầu (đường `Session` có sẵn, xem
    `reshape_caches`). Không có thì `relight.khu_bong_do` tự gọi `faceparse` — chậm hơn nửa
    giây, không sai kết quả.
    """
    p = params.light
    if not anh_sang_3d_bat(params):
        return out
    cuong = norm(p.relight)
    suc = norm(p.shadow_removal)
    diu = norm(getattr(p, "neutralize", 0.0))
    step("lighting")
    # Mặt nạ da lấy MỘT lần cho cả hai núm cần nó; `None` để `relight` tự hỏi `faceparse`.
    da = mc_day.skin() if mc_day is not None else None
    if diu > 0.0:
        out = relight.lam_diu_den_co_san(
            out, suc=diu, skin_alpha=da, sub_alpha=subject_alpha, t=t)
    if cuong > 0.0:
        out = relight.dung_lai_anh_sang(
            out,
            ngang_do=bipolar(p.light_yaw) * GOC_TOI_DA,
            cao_do=bipolar(p.light_pitch) * GOC_TOI_DA,
            # Thang núm 0..100 trải hết dải mà `relight` còn coi là ánh sáng, không phải 0..1:
            # trần nằm ở MỘT chỗ (`relight.tran_cuong`, đọc núm `light_cuong_toi_da`) để đổi nó
            # không phải sửa hai file.
            cuong_do=cuong * relight.tran_cuong(t),
            do_mem=norm(p.light_softness),
            sub_alpha=subject_alpha, t=t)
    if suc > 0.0:
        out = relight.khu_bong_do(
            out, suc=suc, skin_alpha=da, sub_alpha=subject_alpha, t=t)
    return out


def anh_sang_3d_bat(params: RetouchParams) -> bool:
    """Ánh sáng 3D có việc không — câu hỏi DUY NHẤT, `_anh_sang_3d` và điều kiện 4 của ROI đuôi cùng hỏi."""
    p = params.light
    return norm(p.relight) > 0.0 or norm(p.shadow_removal) > 0.0 or norm(getattr(p, "neutralize", 0.0)) > 0.0


def hoan_thien_muon_bat(params: RetouchParams) -> bool:
    """Bước hoàn thiện muộn có việc không — look «cuối chuỗi» (HM-RT-31) hoặc đen trắng (HM-RT-05)."""
    return color.look_cuoi(params.color) or bw.touched(params.bw)


def _hoan_thien_muon(out: np.ndarray, params: RetouchParams, step) -> np.ndarray:
    """
    BƯỚC HOÀN THIỆN MUỘN (HM-RT-31 + HM-RT-05): look «cuối chuỗi» rồi đen trắng.

    ĐỨNG SAU PHÔNG, TRƯỚC LÀM NÉT — và vị trí là toàn bộ lý do tồn tại. LUT ở bước MÀU chạy TRƯỚC son,
    nhuộm tóc, phông; đo 24/09 (hai ảnh chân dung @1200): LUT đen trắng + son đỏ ⇒ môi còn C* 43–47
    (áp cùng LUT lên ảnh cuối: 0,03); look ấm + phông thay màu ⇒ phông lệch ΔE 10,1–10,3; + nhuộm tóc
    ⇒ tóc lệch ΔE 11,1–11,9. Đen trắng đặt ở bước màu còn tệ hơn: mọi món màu phía sau tô lại lên ảnh
    xám. Trước làm nét vì làm nét chạy trên kênh độ sáng của ảnh CUỐI, và hạt (sau clip) phải rải lên ảnh
    đã đen trắng — hạt màu trên ảnh xám là lỗi lộ.

    Thứ tự bên trong: look TRƯỚC, đen trắng SAU (quyết định 24 của Boss: «đen trắng SAU LUT») — LUT màu
    rồi mới chọn mức xám, như một lớp Black & White đặt trên cùng.

    SAU ĐIỂM CẮT PortraitCache (đang ở `_after_portrait`): nhóm `bw` khai `()` trong `DOAN_PORTRAIT.doc`
    nên kéo thanh đen trắng TRÚNG ô chân dung. `color.lut_stage` thì vào khoá (nhóm `color` vào trọn) —
    đổi giai đoạn look là đổi ảnh prefix, đúng. Phép TỪNG PIXEL ⇒ đường ROI đuôi gọi đúng hàm này trên
    băng trọn bề ngang mà vẫn trùng bit khung đầy (`tests/test_bw.py`).

    Cả hai tắt (mặc định) ⇒ trả NGUYÊN mảng vào, không một phép nào — trùng bit mọi bản trước.
    """
    look = color.look_cuoi(params.color)
    den = bw.touched(params.bw)
    if not (look or den):
        return out
    step("hoanthien")
    if look:
        out = color.ap_look(out, params.color)
    if den:
        out = bw.apply(out, params.bw)
    return out


def _after_portrait(out: np.ndarray, bgr: np.ndarray, params: RetouchParams, t: EngineTuning,
                    step, *, quality: str, faces: "list[landmarks.Face]",
                    backdrop, subject_alpha, skin_field,
                    reshape_caches: "list | None", detect_subject: bool = True,
                    canh_goc: "int | None" = None) -> np.ndarray:
    """
    Phần SAU điểm đệm chân dung: bóp mặt · phông nền · làm nét · clip · hạt phim · blend master.

    `out` có thể là MẢNG CHỈ ĐỌC (mảng đang nằm trong `PortraitCache`) — xem docstring lớp đó.
    Mọi bước ở đây phải trả mảng MỚI hoặc trả nguyên mảng vào, không được ghi tại chỗ. Cái
    `pmap(np.clip, ...)` ở giữa hàm là chỗ mảng chỉ-đọc chắc chắn bị bỏ lại phía sau, nên từ
    dòng đó trở xuống không còn ràng buộc.

    `bgr` vẫn cần: blend `master_amount` đọc ảnh GỐC ở khổ gốc.
    """
    # ── ÁNH SÁNG 3D: đầu tiên của phần sau-đệm, trước warp ──────────────────────────────
    out = _anh_sang_3d(out, params, subject_alpha=subject_alpha,
                       mc_day=(reshape_caches[0]
                               if reshape_caches is not None and reshape_caches else None),
                       step=step, t=t)

    # ── grain: bước chống-lộ ─────────────────────────────────────────────────────────────
    # Đo nhiễu ở vùng KHÔNG bị xử lý (ngoài mask da), rồi trả lại đúng lượng đó vào vùng đã
    # làm mịn. Vùng da mịn tuyệt đối nằm cạnh phông còn nhiễu là dấu hiệu lộ liễu nhất của ảnh
    # đã qua xử lý — rõ hơn cả việc mất lỗ chân lông.
    # ── BÓP MẶT: LUÔN CUỐI, VÀ TRÊN TOÀN KHUNG ──────────────────────────────────────────
    # Warp KHÔNG chạy trên mảnh cắt như các bộ lọc, và đó là khác biệt bản chất chứ không phải
    # tối ưu: bộ lọc CỤC BỘ (chỉ đọc/ghi trong mask da) nên cắt được, còn warp TOÀN CỤC — nó
    # cần hậu cảnh thật để đặt điểm neo vào. Mảnh cắt chỉ chừa 0.55 IPD quanh mặt, và đo được
    # biên mảnh vẫn dịch 44.8/255 khi kéo hàm hết cỡ, tức nền bị kéo cong.
    #
    # Và nó phải là bước CUỐI vì warp lấy mẫu lại pixel: chạy trước thì mọi bộ lọc ở trên sẽ
    # làm việc trên dữ liệu đã qua nội suy bicubic một lần.
    # Nét Liquify KHÔNG cần khuôn mặt (§E3 — nó cố ý không đọc landmark), nên điều kiện phải
    # gồm cả nó. Thiếu vế này thì kéo Liquify trên ảnh không có mặt, hoặc trên ảnh có mặt mà 48
    # thanh trượt còn ở 0, sẽ không chạy một dòng nào — đúng kiểu hỏng im lặng "có thuật toán,
    # có giao diện, mà kéo thì ảnh không đổi".
    if faces and (not reshape.is_identity(params.reshape) or liquify.touched(params.liquify)):
        step("reshape")
        # KẸP HÌNH HỌC CỦA CẢ KHUNG = mặt bị kẹp NẶNG NHẤT (chặn trước, rồi hệ số nhỏ nhất). `warp` ghi bộ ba mỗi mặt,
        # mặt chạy sau đè mặt trước — ảnh nhóm (mặt xếp lớn trước) mà mặt chính bị kẹp/chặn thì khung báo «không kẹp».
        # Làn RP 26/09 (R4): gộp MỌI khoá theo mặt, không riêng bộ ba — mỗi mặt một bản chụp sổ; khung báo:
        # khoá theo mặt (`topology_method`, `vien_lop6`, số nếp gấp…) của CHÍNH mặt kẹp hình học nặng nhất, và
        # `reshape_groups` (chở `gate_scale` của cổng Head Pose) của mặt bị cổng ấy hạ NHIỀU nhất khi có mặt bị hạ —
        # không còn «dòng Head Pose nói về mặt nền chạy cuối». Khoá chỉ vài mặt ghi (nét Liquify ở mặt đầu) giữ nguyên.
        nang, chup, goc_so = None, [], dict(reshape.LAST_GUARD)
        for i, face in enumerate(faces):
            reshape.LAST_GUARD.clear()
            reshape.LAST_GUARD.update(goc_so)
            # `reshape_caches` là cache TOÀN KHUNG sống theo PHIÊN (xem `Session.reshape_caches`).
            # Dựng `MaskCache` mới tại đây mỗi khung là lỗi đã đo được 460 ms/khung: contour +
            # faceparse + segment chỉ phụ thuộc ẢNH mà bị chạy lại theo TỪNG nấc slider, vì memo
            # của chúng treo vào đúng cái cache dùng-một-lần này (`reshape:estimated_contour`).
            # Docstring `reshape._DISP_MEMO` đã cảnh báo nguyên văn cạm bẫy đó cho displacement
            # và né được — đường contour thì dính, và trả giá 549–678 ms/khung kéo jaw ở 1600px.
            # Đường không truyền (render_file một phát ăn ngay, apply() gọi trần) giữ hành vi cũ.
            full_mc = (reshape_caches[i]
                       if reshape_caches is not None and i < len(reshape_caches)
                       else masks.MaskCache(out, face, t))
            # ── CỔNG PREVIEW/EXPORT CHO ĐƯỜNG GPU (xem `reshape.gpu_dang_dung`) ─────────────
            # `quality` LÀ cái phân biệt hai đường, và nó đã có sẵn ở đây từ đầu: `_render_full`
            # (đường xuất file, và đường `/tile` soi 1:1 đi qua nó) gọi `apply(quality="exact")`,
            # còn `Session.render` (đường `/preview`) gọi `apply(quality="fast")`. KHÔNG đoán
            # theo khổ ảnh: ảnh nguồn nhỏ hơn 1600 px cho khổ xem trước BẰNG khổ xuất, và một
            # cổng an toàn đoán sai đúng ở ảnh nhỏ là một cổng không có.
            #
            # SO BẰNG `== "fast"` chứ không `!= "exact"`: danh sách CHO PHÉP. Một `quality` lạ
            # (người gọi mới, lỗi gõ) rơi về CPU — hướng sai duy nhất chấp nhận được ở đây.
            #
            # Nét Liquify chỉ hợp vào ánh xạ MỘT LẦN, ở khuôn mặt đầu tiên: trường của nó là
            # trường TOÀN KHUNG, cộng lại ở mặt thứ hai là kéo gấp đôi.
            out = reshape.warp(out, face, params.reshape, t, full_mc,
                               params.liquify if i == 0 else None,
                               gpu=(quality == "fast"),
                               face_size_local=pipeline_version_of(params) >= PIPELINE_VERSION_FACE_SIZE_LOCAL,
                             headpose_canonical=pipeline_version_of(params) >= PIPELINE_VERSION_HEADPOSE_CANONICAL,
                             tail_subject=pipeline_version_of(params) >= PIPELINE_VERSION_BAN_8,
                             eye_exact=pipeline_version_of(params) >= PIPELINE_VERSION_BAN_8)
            g = dict(reshape.LAST_GUARD)
            chup.append(g)
            if "reshape_clamp_factor" in g and (nang is None or (not g.get("blocked"), g["reshape_clamp_factor"]) <
                                                (not nang.get("blocked"), nang["reshape_clamp_factor"])):
                nang = g
        if len(chup) > 1:
            gop = {k: v for g in chup for k, v in g.items()}            # hợp các mặt (mặt sau đè) — nền cũ
            gop.update(nang if nang is not None else chup[0])

            def _cong(g: dict) -> float:
                return min((float(r["gate_scale"]) for r in g.get("reshape_groups") or ()
                            if isinstance(r, dict) and r.get("name") == "headpose"
                            and isinstance(r.get("gate_scale"), (int, float))), default=1.0)
            dau = min(chup, key=_cong)
            if _cong(dau) < 1.0 and "reshape_groups" in dau:
                gop["reshape_groups"] = dau["reshape_groups"]
            reshape.LAST_GUARD.clear()
            reshape.LAST_GUARD.update(gop)
    elif liquify.touched(params.liquify):
        # Không có mặt nào (hoặc `faces` không được truyền) mà vẫn có nét nắn — đi đường riêng.
        step("liquify")
        out = reshape.liquify_warp(out, params.liquify)

    # ── PHÔNG NỀN: SAU bóp mặt, TRƯỚC grain ─────────────────────────────────────────────
    # Sau warp vì warp lấy mẫu lại TOÀN KHUNG, kể cả nền: làm sạch phông trước rồi warp là kéo
    # nhoè đúng phần vừa làm sạch. Trước grain vì grain phải rải đều lên kết quả cuối, không
    # phải lên một cái nền đã bị làm mượt riêng.
    #
    # `background.py` có 1045 dòng và một API hoàn chỉnh (`apply`, `touched`, `measure`, cùng ba
    # móc cache) nhưng `pipeline` CHƯA BAO GIỜ gọi nó — đo được cả bốn thanh Background đổi ảnh
    # đúng 0.00/255. Không phải lỗi thuật toán; module chỉ chưa được nối vào chuỗi.
    if background.touched(params.background):
        step("background")
        # ── TỰ DÒ KHI KHÔNG ĐƯỢC TRUYỀN — cùng hợp đồng với `faces` và `anchor` ───────────
        # Không có dòng này thì gọi `apply()` trực tiếp làm CẢ MƯỜI BỐN núm đổi nền chết câm:
        # `replace()` nhận `fg=None` và trả lại ảnh vào, đúng như thiết kế phòng thủ của nó,
        # nên không có ngoại lệ nào, không có log nào. Một cuộc rà soát toàn bộ tham số đo được
        # đúng 0.00/255 cho `background.mode`, `color`, `fit`, sáu núm gradient và ba núm tinh
        # biên — chúng chỉ sống trên đường `Session.render` và `render_file`, hai chỗ CÓ truyền.
        #
        # Đây đúng loại lỗi "khai báo nhưng không ai đọc" mà file này đã dặn hai lần, chỉ khác
        # chỗ: lần này thứ bị bỏ quên không phải một tham số mà là một ĐỐI SỐ CỦA HÀM.
        #
        # ĐẮT: ~9 giây. Nhưng cùng lập luận đã dựng nên `anchor` — thà chậm còn hơn để hai
        # đường đi lặng lẽ cho ra hai kết quả khác nhau. Đường preview và đường export đều
        # truyền sẵn, nên nhánh này chỉ chạy cho người gọi trực tiếp (script, bộ kiểm, rà soát).
        # `detect_subject=False` = "người gọi ĐÃ quyết định rồi, đừng tự dò". Đường `/preview`
        # đi lối đó, và đây là cánh cửa thứ hai phải khoá cùng lúc với `Session.subject_alpha`:
        # khoá một mình cửa kia thì `subject_alpha` về None và nhánh dưới đây lại chạy BiRefNet
        # ngay giữa lượt render — TỰ ĐO 01/08 trên BCPP_03062026 @1600px: khung "đổi nền lúc
        # chưa có mặt nạ" vẫn mất 11718 ms, tức vẫn quá hạn 8 giây của app và người dùng vẫn
        # ăn nguyên chip "preview đã cũ". Tệ hơn `subject_at`: nhánh này KHÔNG cache gì cả, nên
        # nó trả lại chín giây ở MỌI khung hình.
        # `needs_matte`, cùng lý do và cùng con số như ở `render_file` — xem chú thích tại đó.
        # Đây là đường người gọi TRỰC TIẾP `pipeline.apply` (không qua Session), nên nó lệch thì
        # bộ đo corpus và mọi script bench đều đo một engine khác với engine người dùng chạy.
        if subject_alpha is None and detect_subject and background.needs_matte(params.background):
            coarse = subject.detect(out)
            if coarse is not None:
                subject_alpha = subject.at(coarse, out.shape[:2], guide=out,
                                           ipd=(float(faces[0].ipd) if faces else None))
        out = background.apply(out, params.background,
                               backdrop=backdrop, subject_alpha=subject_alpha,
                               ipd=(float(faces[0].ipd) if faces else None),
                               # `field` cho lá chắn da của cọ rà (`punch_spots`) — nguồn là
                               # `Session.skinfield`, 138 ms MỘT lần mỗi ảnh. Không có thì cọ
                               # vẫn chạy, chỉ mất lớp bảo vệ ngón tay/da.
                               field=skin_field,
                               # `preview` mở tấm caro cho chế độ trong suốt. Suy từ `quality`
                               # chứ không thêm cờ mới: "fast" ĐÃ là định nghĩa của preview
                               # trong toàn bộ file này.
                               preview=(quality != "exact"))

    # ── HOÀN THIỆN MUỘN: LOOK «CUỐI CHUỖI» + ĐEN TRẮNG — SAU PHÔNG, TRƯỚC LÀM NÉT ───────────────
    # Xem `_hoan_thien_muon`. Đường ROI đuôi (`_roi_duoi_manh`) gọi CÙNG hàm ấy — sửa ở đó, không ở đây.
    out = _hoan_thien_muon(out, params, step)

    # ── LÀM NÉT: SAU WARP, SAU ĐỔI NỀN, TRƯỚC GRAIN ──────────────────────────────────────
    # Sau warp vì phép bóp mặt LẤY MẪU LẠI toàn khung: làm nét trước rồi warp là nội suy lại
    # chính cái viền nét vừa dựng, và kết quả mềm hơn cả khi không làm nét.
    # Trước grain vì hạt phải nằm TRÊN ảnh đã nét — làm nét sau grain là đi làm nét chính hạt,
    # và hạt được làm nét trông như bụi bẩn trên cảm biến chứ không như phim.
    if sharpen.touched(params.sharpen):
        step("sharpen")
        # CỌ CỤC BỘ (P0 đợt 9): không nét nào → toàn khung như hôm nay, TRÙNG BIT. Có nét thì
        # trộn theo mask — «làm nét mắt, không làm nét da». Sharpening là nhóm ĐẦU TIÊN nhận
        # cọ (một stage một dòng gọi — rẻ nhất, xem trinh sát 02/08); nhóm sau chép đúng ba
        # dòng này với group id của nó.
        res = sharpen.apply(out, params.sharpen, canh_goc=canh_goc)
        out = localmask.blend(out, res, localmask.build(
            out.shape[:2], localmask.strokes_for(params.local, "sharpen")))

    # CLIP MỘT LẦN DUY NHẤT, ở đây. Các module không tự clip: bước chỉnh màu có thể đẩy giá
    # trị vượt 1.0 một cách hợp lệ, và clip giữa chuỗi sẽ cắt cụt vùng sáng vĩnh viễn.
    # Chia dải: clip là phép từng-pixel — đo 2,89× (4,9 → 1,7 ms). Hàng kiểm: tests/test_pmap.py.
    out = pmap(lambda a: np.clip(a, 0.0, 1.0), out)

    # ── THÊM HẠT: SAU CLIP, TRƯỚC HÌNH HỌC ───────────────────────────────────────────────
    # Sau clip vì hạt phải rải trên dải giá trị THẬT sẽ hiện ra màn hình; rải trước rồi clip là
    # cắt cụt nửa trên của mỗi hạt ở vùng sáng, và vùng sáng mất hạt trong khi vùng tối còn đủ.
    # Trước hình học vì xoay/cắt lấy mẫu lại: hạt đi qua một phép nội suy bicubic sẽ nhoè thành
    # vệt, và cỡ hạt không còn khớp với cỡ người dùng vừa duyệt.
    #
    # KHÁC với `skin.grain_match` ở bước 12 trong vòng lặp khuôn mặt: cái kia KHỚP lại lượng
    # nhiễu đã bị làm mịn xoá đi trên da, để vùng da không phẳng lì cạnh vùng nền còn nhiễu.
    # Cái này là một lớp hạt SÁNG TÁC phủ toàn ảnh. Hai việc khác nhau, và dùng chung được.
    if noise.adds(params.noise):
        step("grain")
        # Cọ cục bộ nhóm «Hạt phim» ('noise.grain') — «hạt chỉ phủ nền, mặt để yên» là đúng
        # kiểu việc cọ này sinh ra để làm.
        # Đen trắng bật ⇒ hạt ĐƠN SẮC (`noise.add(don_sac=…)`, HM-RT-05) — hạt màu trên ảnh xám là lỗi lộ.
        res = np.clip(noise.add(out, params.noise, don_sac=bw.touched(params.bw)), 0.0, 1.0)
        out = localmask.blend(out, res, localmask.build(
            out.shape[:2], localmask.strokes_for(params.local, "noise.grain")))

    # Blend cuối với ảnh gốc. Mặc định 100, nhưng để người dùng lùi lại được là điều kiện để
    # họ tin vào công cụ.
    amt = float(np.clip(params.master_amount, 0, 100)) / 100.0
    if amt < 1.0:
        out = to_float(bgr) * (1 - amt) + out * amt

    # Đuôi (hình học + vignette) nằm ở `apply()`, chung cho cả nhánh không-có-mặt ở trên.
    return out


# =================================================================================================
# ĐỆM CHO TAB CẮT ẢNH — vì sao nó tồn tại, đo trên demo_train_1.JPG (5464×8192)
# =================================================================================================
#
# Bước hình học chạy CUỐI chuỗi. Nên khi người dùng kéo Nắn thẳng / Phối cảnh, MỌI THỨ đứng
# trước nó cho ra đúng cùng một mảng pixel — mà engine vẫn tính lại từ đầu ở mỗi khung hình.
#
# Giá của việc tính lại đó, ở khổ nháp 900px mà cú kéo dùng:
#
#       ảnh chưa chỉnh gì        6 ms      ← số này là lý do lỗi không ai thấy suốt thời gian qua
#       ảnh đã bật da+màu+bóp  172 ms      ← ảnh THẬT của một buổi chụp
#
# Tức trên ảnh thật, 96% thời gian của mỗi khung kéo crop là làm lại nguyên xi công việc của
# khung trước. Đệm lại kết quả ngay trước bước hình học biến 172 ms thành phần đuôi thuần tuý.
#
# KHOÁ LÀ TOÀN BỘ PARAMS TRỪ HAI NHÓM CHẠY SAU ĐIỂM ĐỆM: `crop` và `vignette`. Bất kỳ ai dời
# một bước khác xuống sau `geometry.apply` đều PHẢI khai nhóm đó keyless ở `DOAN_GEOM` — nếu không,
# núm của bước đó sẽ kéo mà ảnh đứng im.
#
# GIỮ MẢNG CHO TỐI ĐA `_CACHE_OWNER_LIMIT` PHIÊN TRONG CẢ TIẾN TRÌNH (hiện 2 — khổ tương tác +
# khổ nét; lý do ở chính hằng số): một mảng 1600px là 20 MB, và sáu phiên mỗi phiên một mảng là
# +123 MB chồng lên nền phiên đã ghi ở `_SESSION_LIMIT` (353 MB một phiên nét, đo 08/09/2026).
# Người dùng chỉ kéo trên MỘT tấm ảnh tại một thời điểm.

# =================================================================================================
# KHOÁ ĐỆM — ẢNH CHỤP BẤT BIẾN, KHÔNG PHẢI THAM CHIẾU TỚI CÂY CỦA NGƯỜI GỌI
# =================================================================================================
#
# LỖI ĐANG CHỮA. `GeomCache._key_of` cũ dùng `dataclasses.replace`, và
# `replace` là bản sao **NÔNG**: khoá lưu lại CHÍNH các object nhóm của người gọi.
#
#       key.color IS p.color ?  True
#       put(p) → p.color.dehaze = 99 → get(p) trúng ô?  True     ← PHẢI là False
#
# Tức sửa params TẠI CHỖ rồi render lại là nhận khung CŨ, im lặng. Production hôm nay chưa dính
# vì mỗi request dựng cây mới bằng `RetouchParams.from_dict`, nhưng đó là may chứ không phải
# thiết kế — một lời gọi thư viện trực tiếp (script, bộ kiểm, đường batch tương lai) là dính.
#
# BA CÁCH ĐÃ CÂN, VÀ VÌ SAO CHỌN CÁCH THỨ BA:
#
#   1. `copy.deepcopy(params)` — đúng, nhưng dựng lại ~250 object dataclass mỗi khung chỉ để
#      vứt đi ở khung sau, và bản sao vẫn là cây MUTABLE nên nó chỉ dời chỗ rủi ro chứ không
#      xoá nó. **Đo 04/08 trên preset đầy đủ: 0,395 ms/khung.**
#   2. Băm nội dung (`blake2b` cây params, hay tệ hơn là băm ẢNH) — đã đo và loại:
#      `hash(dataclasses.astuple(params))` NÉM `TypeError` vì 7 nhóm chứa `list`; băm ảnh f32
#      1600 tốn 22,0 ms/node, ở 45 MP là 610,4 ms/node. So `==` cả cây chỉ 62,2 µs.
#   3. **ẢNH CHỤP BẤT BIẾN** — `_freeze()` đổi cây thành TUPLE lồng nhau. Đây là cái được chọn.
#
# Vì sao (3) thắng cả (1) lẫn (2):
#   · Tuple KHÔNG THỂ bị sửa tại chỗ, và nó không giữ tham chiếu tới `list` nào của người gọi
#     (mọi `list` đã thành `tuple`) ⇒ lỗi §3.2a không còn CHỖ để xảy ra, không phải chỉ được
#     vá một lần.
#   · So sánh là `tuple.__eq__` — vòng lặp C, thoát sớm ở phần tử đầu tiên khác nhau. **Đo
#     04/08: dựng khoá chân dung 0,217 ms · dựng-rồi-so 0,218 ms**, tức phép so chìm dưới
#     nhiễu đo. Rẻ hơn `deepcopy` 1,8 lần và không phải dọn rác 250 object.
#   · Nó BĂM ĐƯỢC (đây chính là thứ `dataclasses.astuple` không làm được, vì `astuple` giữ
#     `list`). Hôm nay K=1 nên chưa cần, nhưng ngày mở K>1 thì cấu trúc đã sẵn sàng làm khoá
#     dict, không phải viết lại.
#
# GIÁ PHẢI TRẢ, nói thẳng: 0,217 ms mỗi khung để dựng khoá, trên một khung 34–262 ms — tức
# 0,08–0,6%. Khoá của `GeomCache` giữ nhiều nhóm hơn nên đắt hơn: 0,304 ms.


def _freeze(v):
    """
    Cây params → tuple lồng nhau. Bất biến, băm được, so bằng `==` chính xác từng bit.

    KHÔNG dùng `dataclasses.astuple`: nó `deepcopy` mọi giá trị không-dataclass, nên `list`
    vẫn ra `list` — vừa chậm hơn vừa KHÔNG băm được, tức mất đúng hai thứ hàm này tồn tại vì
    chúng. Ở đây `list` → `tuple`, đệ quy tới tận đáy.

    Cây params là JSON thuần (`to_json` dùng `asdict`), nên không có `ndarray` nào lọt vào —
    nếu ngày nào có, `==` của tuple sẽ trả về mảng và `if key != ...` ném ValueError NGAY,
    chứ không âm thầm trả HIT sai. Hỏng ồn ào là đúng thứ muốn ở đây.
    """
    import dataclasses
    if dataclasses.is_dataclass(v) and not isinstance(v, type):
        return tuple(_freeze(getattr(v, f.name)) for f in dataclasses.fields(v))
    if isinstance(v, (list, tuple)):
        return tuple(_freeze(x) for x in v)
    if isinstance(v, dict):
        return tuple(sorted((k, _freeze(x)) for k, x in v.items()))
    return v


# =================================================================================================
# BẢN KHAI CỦA ĐOẠN — «thêm trường mới là KHOÁ TỰ CÓ» (UNIFY PHA 4)
# =================================================================================================
#
# SÁU VỤ TRONG BẢY NGÀY, CÙNG MỘT LỚP BUG: khoá giữ tham chiếu cây người gọi · prior tóc con
# không vào khoá · mask tóc không vào memo lớp Q · cờ lama không vào `_lop_key` · nhãn GPU không
# vào khoá đoạn màu · ridge không có thành phần nội dung («trúng memo 8/9 khung = SAI 8/9 khung»,
# đỉnh lệch 22,5/255 trong khi cả hiệu ứng wrinkle chỉ 26–35/255).
#
# MẪU SỐ CHUNG, nói thẳng: mỗi ô đệm tự chế luật khoá BẰNG TAY, nên mỗi lần thêm một đầu vào
# mới là một lần ai đó phải NHỚ. Ai quên thì không có ngoại lệ, không có log — chỉ có người
# dùng kéo một thanh và ảnh đứng im, hoặc tệ hơn: ảnh đổi nhưng đổi SAI.
#
# CHIỀU AN TOÀN DUY NHẤT đã chứng minh chạy được trong repo này là khuôn bảng-đọc (`DoanSpec.doc`) +
# vân tay lược đồ: **khai cái đoạn ĐỌC; cái gì không khai thì vào khoá TRỌN VẸN**. Quên khai =
# chậm-và-ồn (MISS oan, ảnh vẫn đúng) chứ không nhanh-và-sai. Khối này tổng quát hoá đúng khuôn
# đó cho MỌI đoạn, để cả `GeomCache` lẫn `PortraitCache` dùng CHUNG một bộ luật thay vì hai bộ
# chép tay song song — hai bộ là hai chỗ để quên.
#
# BA THỨ MỘT BẢN KHAI PHẢI NÓI, và cả ba đều đã có tiền lệ đắt trong repo:
#   1. `doc`        — trường params đoạn ĐỌC. Không khai ⇒ vào khoá trọn vẹn.
#   2. `van_tay`    — vân tay lược đồ lúc phân loại. Ai thêm trường vào một nhóm ĐÃ KHAI thì
#                     vân tay lệch ⇒ engine đẩy CẢ NHÓM vào khoá + `_LOG.error`. Đây là cái
#                     làm cho «thêm trường mới là khoá tự có» đúng cả ở chiều nguy hiểm.
#   3. `mang_ngoai` — MẢNG NGOÀI cây params mà đoạn đọc (prior tóc con, matte chủ thể…). Bài
#                     học ridge: mảng ngoài không vào khoá thì memo trúng bao nhiêu SAI
#                     bấy nhiêu. Chúng vào khoá bằng TOKEN (băm rẻ/số-đời) — xem `TokenNgoai`.
#
# GIÁ: `khoa_doan` là đúng vòng lặp của `_portrait_key` cũ (đo 0,217 ms) cộng một tuple token
# ~1 µs. Không đổi một phép toán nào của chuỗi render, nên bất biến trùng-bit không bị đụng.


def _schema_digest(cls: type) -> str:
    """Vân tay tên trường của một nhóm params. Đổi thứ tự cũng là đổi vân tay — cố ý: khoá
    được dựng theo thứ tự `fields()`, nên đảo thứ tự là đổi ý nghĩa của khoá."""
    names = ",".join(f.name for f in dataclasses.fields(cls))
    return hashlib.blake2b(names.encode("utf-8"), digest_size=6).hexdigest()


@dataclasses.dataclass(frozen=True)
class TokenNgoai:
    """
    MẢNG NGOÀI cây params, rút về token so-được. Một trường mỗi mảng, tên trùng tên khai trong
    `DoanSpec.mang_ngoai` — đó là cách khoá tự lấy đúng phần nó cần mà không ai phải nhớ.

    VÌ SAO TOKEN CHỨ KHÔNG PHẢI `cache.clear()` TAY: dọn-bằng-tay là anh em ruột của
    quên-trường-khoá. Quên dọn = HIT giả (bệnh 01/08: render sau `/matte` trúng ô cũ, người
    dùng chờ đủ chín giây rồi ảnh KHÔNG ĐỔI GÌ, |Δ| = 0,0000 trong khi số đúng là 0,8000 trên
    20,1 % khung). Token nằm TRONG khoá thì không có chỗ để quên: mảng đổi ⇒ token đổi ⇒ khoá
    đổi ⇒ MISS, ở mọi đường gọi cùng một lúc.

    `None` mang nghĩa «mảng này KHÔNG có» và phải phân biệt được với «có, nội dung X» — nên
    hàm dựng token không bao giờ trả `None` cho một mảng đang tồn tại (xem `_matte_token`).
    """

    #: Prior BiRefNet của Stray Hair (node 11, TRƯỚC điểm cắt chân dung). Băm nội dung sẵn có
    #: (`_SUBJECT_TAG`); rơi về `id()` khi không tra được tag — tệ nhất là bằng
    #: đúng phép `old is not new` mà mã trước pha 4 đang dùng, không bao giờ tệ hơn.
    stray: "str | int | None" = None
    #: Matte chủ thể cho đổi nền (node 29, SAU điểm cắt chân dung ⇒ chỉ đoạn đuôi khai nó).
    matte: "str | None" = None


@dataclasses.dataclass(frozen=True)
class DoanSpec:
    """
    Bản khai của MỘT đoạn chuỗi. Đọc `doc` theo đúng chiều an toàn: khai cái đoạn ĐỌC.

    `ten`         tên đoạn, dùng làm khoá sổ trong `_DOAN`.
    `doc`         nhóm ĐỨNG SAU đoạn → tuple trường mà đoạn VẪN đọc. `()` = đoạn không đọc gì
                  của nhóm đó ⇒ nhóm rơi HẲN khỏi khoá. Nhóm KHÔNG có tên ở đây ⇒ vào khoá
                  trọn vẹn (mặc định an toàn — thêm thanh mới mà không khai là MISS oan).
    `van_tay`     nhóm → vân tay `_schema_digest` lúc phân loại. Lệch ⇒ nhóm bị GẠT khỏi bảng
                  (về khoá trọn vẹn) + `_LOG.error`.
    `net_duoi`    nhóm NÉT CỌ chạy SAU đoạn — thành phần `local` của khoá bị chiếu bỏ chúng
                  (R2 track C). `()` = giữ `local` TRỌN VẸN.
    `mang_ngoai`  tên trường của `TokenNgoai` mà đoạn phụ thuộc, THEO THỨ TỰ vào khoá.
    """

    ten: str
    doc: "dict[str, tuple[str, ...]]"
    van_tay: "dict[str, str]"
    net_duoi: "tuple[str, ...]" = ()
    mang_ngoai: "tuple[str, ...]" = ()


#: Sổ các đoạn đã khai, `ten` → spec. `doan_key_audit()` và lưới test máy sinh duyệt sổ này,
#: nên một đoạn MỚI được khai là nó tự có đủ phép kiểm — không phải chép thêm test.
_DOAN: "dict[str, DoanSpec]" = {}
#: `ten` → bảng phân loại ĐÃ QUA KIỂM LƯỢC ĐỒ (nhóm trôi vân tay đã bị gạt). Đây là bảng mà
#: `khoa_doan` thật sự đọc; `_DOAN[ten].doc` là thứ người ta KHAI, hai cái có thể lệch nhau và
#: chỗ lệch chính là thứ `doan_key_audit()["schema_drift"]` phải chỉ ra.
_DOAN_KEEP: "dict[str, dict[str, tuple[str, ...]]]" = {}


def _duyet_khai(spec: DoanSpec) -> "dict[str, tuple[str, ...]]":
    """
    Bản khai đã qua kiểm lược đồ. Nhóm nào lệch vân tay bị GẠT KHỎI bảng, tức nó rơi về mặc
    định an toàn "vào khoá trọn vẹn".

    Tên nhóm/trường sai chính tả thì NÉM ngay lúc import: đó là lỗi của người sửa bản khai, và
    nó phải nổ trên máy người đó chứ không biến thành một cái HIT giả ở máy người dùng.
    """
    base = RetouchParams()
    keep: "dict[str, tuple[str, ...]]" = {}
    known = {f.name for f in dataclasses.fields(base)}
    for group, reads in spec.doc.items():
        if group not in known:
            raise RuntimeError(
                f"DoanSpec {spec.ten!r} khai nhóm không có trong RetouchParams: {group!r}")
        val = getattr(base, group)
        if not dataclasses.is_dataclass(val):
            # Trường VÔ HƯỚNG ở gốc cây (`master_amount`). Không có lược đồ để trôi.
            if reads:
                raise RuntimeError(
                    f"DoanSpec {spec.ten!r}: {group!r} là vô hướng, không có trường con")
            keep[group] = ()
            continue
        names = {f.name for f in dataclasses.fields(val)}
        bad = [n for n in reads if n not in names]
        if bad:
            raise RuntimeError(
                f"DoanSpec {spec.ten!r}: {group!r} khai trường không tồn tại: {bad}")
        now = _schema_digest(type(val))
        if spec.van_tay.get(group) != now:
            _LOG.error(
                "ĐOẠN %r: nhóm %r đã đổi lược đồ (vân tay %s → %s). Nhóm này bị đẩy VÀO KHOÁ "
                "trọn vẹn — ảnh vẫn ĐÚNG, chỉ mất phần tăng tốc. Phân loại lại trường mới "
                "trong bản khai rồi cập nhật van_tay[%r] = %r.",
                spec.ten, group, spec.van_tay.get(group), now, group, now)
            continue
        keep[group] = tuple(reads)
    return keep


def dang_ky_doan(spec: DoanSpec) -> DoanSpec:
    """Ghi bản khai vào sổ + duyệt lược đồ NGAY LÚC IMPORT. Trả lại chính spec để dùng như
    một phép gán (`DOAN_X = dang_ky_doan(DoanSpec(...))`)."""
    _DOAN[spec.ten] = spec
    _DOAN_KEEP[spec.ten] = _duyet_khai(spec)
    return spec


def _token_cho(spec: DoanSpec, token: "TokenNgoai | None") -> tuple:
    """
    Phần MẢNG NGOÀI của khoá đoạn, lấy ĐÚNG theo bản khai — đây là chỗ «khoá tự có» áp cho
    mảng ngoài: thêm một mảng vào `TokenNgoai` + khai tên nó trong `mang_ngoai` là xong, không
    có dòng nào khác phải sửa.

    Độ dài CỐ ĐỊNH theo bản khai (thiếu token thì là `None`), nên khoá của cùng một đoạn luôn
    so được với nhau — đường không truyền token (xuất file, bench `compare_quality`, test cũ) ra
    đúng bộ `None`, tức nguyên trạng trước pha 4.
    """
    return tuple(getattr(token, n, None) if token is not None else None
                 for n in spec.mang_ngoai)


def khoa_doan(spec: DoanSpec, params: RetouchParams,
              token: "TokenNgoai | None" = None) -> tuple:
    """
    KHOÁ CỦA MỘT ĐOẠN, dựng TỪ BẢN KHAI. Đây là helper duy nhất — không ô đệm khung nào được
    tự chế luật khoá nữa (xem khối đầu mục cho danh sách năm vụ đã trả giá).

    Cấu trúc: `(token mảng ngoài, phần params theo thứ tự fields(RetouchParams))`. Token đứng
    ĐẦU có chủ ý: nó là phần rẻ nhất để so, nên `tuple.__eq__` thoát sớm ngay ở đó khi mảng
    ngoài vừa đổi (matte về, prior tóc con xuất hiện) — đúng lúc mà mọi thành phần params còn
    lại thường giống hệt nhau.
    """
    keep = _DOAN_KEEP[spec.ten]
    parts: list = [_token_cho(spec, token)]
    for f in dataclasses.fields(params):
        # `local`: CHIẾU GIÁ TRỊ — loại nét thuộc nhóm chạy SAU đoạn (R2, `_TAIL_LOCAL_GROUPS`).
        # Vân tay MaskStroke lệch hoặc `RETOUCH_NO_BRUSH_ROI=1` ⇒ rơi về khoá trọn vẹn như cũ.
        if f.name == "local" and spec.net_duoi and _LOCAL_TAIL_SPLIT_OK and not _BRUSH_ROI_OFF:
            parts.append(_local_key_prefix(getattr(params, f.name), spec.net_duoi))
            continue
        k = keep.get(f.name, None)
        if k is None:                          # nhóm không khai ⇒ vào khoá TRỌN VẸN
            parts.append(_freeze(getattr(params, f.name)))
        elif k:                                # nhóm khai một phần ⇒ chỉ phần đoạn đọc
            g = getattr(params, f.name)
            parts.append(tuple(_freeze(getattr(g, n)) for n in k))
        # k == () ⇒ bỏ hẳn khỏi khoá
    return tuple(parts)


def ten_thanh_phan(spec: DoanSpec) -> "tuple[str, ...]":
    """
    Tên từng thành phần của khoá đoạn, ĐÚNG THỨ TỰ `khoa_doan` sinh ra. Ai cần chỉ số của một
    thành phần (đường ROI đuôi so khoá cũ/mới ở `_thu_roi_duoi`) phải hỏi hàm này chứ KHÔNG
    được đếm tay — đếm tay là sai lệch đúng một ô khi bản khai đổi, và lệch một ô thì phép so
    khoá đọc nhầm trường, tức HIT oan.
    """
    # `fields()` trên LỚP, không trên thể hiện: hàm này chạy trong `_thu_roi_duoi`, tức trên
    # đường rê cọ (khung 22,9 ms), và dựng một cây `RetouchParams` chỉ để hỏi tên trường là
    # trả ~100 µs cho một thông tin tĩnh.
    keep = _DOAN_KEEP[spec.ten]
    ten = ["@token"]
    for f in dataclasses.fields(RetouchParams):
        if keep.get(f.name, None) != ():
            ten.append(f.name)
    return tuple(ten)


# ── BẢN KHAI ĐOẠN ĐUÔI (D1..D5) = khoá của `GeomCache` ────────────────────────────────────────
# Hai nhóm chạy SAU điểm đệm — xem khối "ĐỆM CHO TAB CẮT ẢNH" bên trên. KHÔNG phải danh sách
# "không quan trọng": ai dời một bước khác xuống sau `geometry.apply` thì phải thêm nhóm đó vào
# đây, nếu không núm của bước đó kéo mà ảnh đứng im.
#
# `local` GIỮ TRỌN (`net_duoi=()`), và đây là chỗ khác `DOAN_PORTRAIT` một cách có tính toán:
# nét cọ nhóm đuôi ("sharpen"/"noise.grain") ĐỔI nội dung ảnh trước bước hình học (sharpen là
# node 29 < geometry 33), nên chiếu bỏ chúng khỏi khoá này là HIT oan.
#
# `mang_ngoai`: đoạn đuôi đọc CẢ HAI mảng ngoài — prior tóc con (node 11) và matte chủ thể
# (node 29). Trước pha 4 hai thứ này được dọn bằng tay ở `_render_locked` (`self._geom.clear()`
# hai chỗ); nay chúng nằm trong khoá.
DOAN_GEOM = dang_ky_doan(DoanSpec(
    ten="duoi",
    doc={"crop": (), "vignette": ()},
    van_tay={"crop": "593339990e50", "vignette": "d820fdc110ce"},
    net_duoi=(),
    mang_ngoai=("stray", "matte"),
))

class GeomCache:
    """
    Ảnh đã retouch xong nhưng CHƯA cắt/xoay, giữ lại giữa các khung hình của một cú kéo crop.

    Khoá là ẢNH CHỤP BẤT BIẾN (`_freeze`) chứ không phải cây dataclass của người gọi — xem khối
    "KHOÁ ĐỆM" ngay trên. Bản trước dùng `dataclasses.replace`, tức sao chép NÔNG, và trả HIT
    giả khi ai đó sửa params tại chỗ.
    """

    __slots__ = ("_key", "_arr", "_guard", "_lock", "hits", "misses", "_pending", "_moc")

    def __init__(self) -> None:
        self._key: "tuple | None" = None
        self._arr: "np.ndarray | None" = None
        self._guard: dict = {}
        self.hits = 0
        self.misses = 0
        # ── Ô PENDING ───────────────────────────────────────────────────────────────────
        # Khung thiếu ô LaMa (wrinkle đang tính nền) nay VẪN VÀO đệm: bản tần-số là bản hợp
        # lệ của trạng thái «LaMa chưa về». Nhưng khoá ô CHỈ theo params (`_key_of`) — không
        # tự phân biệt bản pending với bản đầy, nên ô mang thêm cặp:
        #   `_pending`  ô này là bản THIẾU LaMa;
        #   `_moc`      số-đời `wrinkle.lama_moc()` LÚC BẮT ĐẦU dựng khung (đầu `apply`).
        # Luật sống (xem `_cell_song`): ô pending chỉ hợp lệ chừng nào số-đời CHƯA tăng —
        # worker ghi memo xong là số-đời tăng, ô tự trượt, lượt kế dựng bản đầy. Đó là cái
        # thay cho luật cũ «cấm cả khung vào đệm» (quá tay: đo 0 HIT/68 lượt, reshape 421 ms
        # thay vì 184 khi wrinkle bật).
        self._pending: bool = False
        self._moc: int = 0
        # `put` đặt `_key` rồi mới đặt `_arr`. Một luồng đọc XEN GIỮA hai dòng đó nhận khoá MỚI
        # kèm mảng CŨ — tức đúng tấm ảnh sai, không lỗi, không log. `Session._lock` đã nối tiếp
        # các lượt render của CÙNG phiên, nhưng `_claim_frame_caches` gọi `clear()` của phiên
        # KHÁC từ luồng khác, nên ô này vẫn bị hai luồng chạm. Khoá cho hết đường suy luận.
        self._lock = threading.Lock()

    def _cell_song(self) -> bool:
        """Ô còn HỢP LỆ không (gọi khi ĐANG cầm `_lock`). Bản đầy sống theo khoá như xưa;
        bản pending chết thêm một cửa: `wrinkle.lama_moc()` đã tăng = kết quả LaMa mới đã
        nằm trong memo nội-dung = bản tần-số này hết là đại diện hợp lệ."""
        return self._arr is not None and (not self._pending
                                          or self._moc == wrinkle.lama_moc())

    @staticmethod
    def _key_of(params: RetouchParams, token: "TokenNgoai | None" = None) -> tuple:
        """Khoá đoạn đuôi, dựng TỪ BẢN KHAI `DOAN_GEOM` (UNIFY PHA 4) — trước pha 4 là một
        vòng lặp chép tay ngay tại đây, tức bộ luật khoá THỨ HAI chạy song song với
        `_portrait_key`. Đo 0,304 ms/lượt; phần token thêm ~1 µs."""
        return khoa_doan(DOAN_GEOM, params, token)

    def get(self, params: RetouchParams,
            token: "TokenNgoai | None" = None) -> "np.ndarray | None":
        k = self._key_of(params, token)
        with self._lock:
            if not self._cell_song() or self._key != k:
                self.misses += 1
                return None
            self.hits += 1
            if self._pending:
                # Trả bản pending là khung này VẪN thiếu LaMa — phải dựng lại cờ theo-luồng
                # để meta khai `lamaPending` và app tiếp tục poll (lượt trúng ô không chạy
                # `wrinkle.reduce` nên không ai khác dựng); app ngừng poll là khung thiếu
                # đứng trên màn tới lần kéo kế.
                wrinkle.mark_lama_pending()
            # `render_preview` xoá `reshape.LAST_GUARD` rồi đọc lại sau khi render, để báo ra
            # UI/QA hàng rào tô-pô đã co hiệu ứng bóp mặt bao nhiêu. Lượt trúng đệm không chạy
            # bước bóp mặt nên nó sẽ báo RỖNG — đúng kiểu "con số tự nhiên biến mất" mà không
            # ai debug nổi. Trả lại đúng bộ số của lượt đã tính ra mảng này.
            reshape.LAST_GUARD.update(self._guard)
            return self._arr

    def put(self, params: RetouchParams, arr: "np.ndarray", *,
            pending: bool = False, moc: "int | None" = None,
            token: "TokenNgoai | None" = None) -> "np.ndarray":
        """
        Nhận mảng, KHOÁ CHỈ-ĐỌC, trả về chính nó — nửa còn lại của bất biến «mảng đệm là chỉ
        đọc» mà `PortraitCache.put` đã lắp (xem docstring lớp đó cho ba phương án đã cân).

        `pending`/`moc` (UNIFY PHA 2): nhãn «bản thiếu LaMa» + số-đời lúc dựng — xem khối
        Ô PENDING ở `__init__`. Mặc định `pending=False` giữ nguyên hành-vi-từng-bit cho mọi
        đường không dính LaMa (slider 0, preset không wrinkle, test cũ).

        This cell used to hand out a WRITABLE reference straight into the cache (`out is
        GeomCache._arr → True`, `writeable → True`): writing `out[:] = 0` and rendering the SAME
        params again gave a dirty image off by 1.000000, with no error and no log. No app path
        writes into it (`jpeg() → to_u8()` only reads), so it was a trap waiting; the project owner
        approved locking it so an accidental write RAISES `ValueError` on the first frame instead
        of failing silently. Whoever really needs to modify the returned array calls `arr.copy()`.

        An toàn với đường render thật vì hợp đồng «không sửa tại chỗ» đã có sẵn ở hạ nguồn:
        `geometry.apply` và `vignette.apply` trả mảng MỚI trừ khi không đổi gì (chú thích ngay
        chỗ gọi trong `apply()`) — khoá chỉ biến hợp đồng ngầm thành máy kiểm.
        """
        k = self._key_of(params, token)
        g = dict(reshape.LAST_GUARD)
        arr.flags.writeable = False
        with self._lock:
            self._key, self._arr, self._guard = k, arr, g
            # `moc` là số-đời đọc Ở ĐẦU `apply` (TRƯỚC khi dựng khung), truyền xuống — cố ý
            # KHÔNG đọc tươi ở đây: worker ghi memo xong GIỮA lúc dựng thì mảng này vẫn là
            # bản THIẾU; đóng dấu số mới là ô pending «hợp lệ» vĩnh viễn với đúng bản thiếu
            # (app poll trúng mãi, không ai dựng lại — kẹt). Đóng dấu số cũ thì lượt kế
            # trượt đúng luật. None (đường gọi trần/test cũ) mới rơi về đọc tươi.
            self._pending = bool(pending)
            self._moc = wrinkle.lama_moc() if moc is None else int(moc)
        return arr

    def clear(self) -> None:
        with self._lock:
            self._key = None
            self._arr = None
            self._guard = {}
            self._pending = False
            self._moc = 0

    def snapshot(self) -> "tuple[tuple | None, np.ndarray | None]":
        """
        (khoá, mảng) đang giữ — cho đường ROI đuôi (`_thu_roi_duoi`) SO khoá cũ với khoá mới.

        KHÔNG đụng sổ hits/misses và KHÔNG cập nhật `reshape.LAST_GUARD` như `get`: đây là
        phép NHÌN chứ không phải phép dùng ô — lượt render này đã bị `get` đếm MISS ở cửa
        `apply()` rồi, đếm thêm là sổ sai. Mảng trả về CHỈ-ĐỌC (bất biến của `put`).

        Ô PENDING coi như KHÔNG CÓ (trả `(None, None)`) — hai lý do: (1) ô pending hết hạn
        theo số-đời y như trong `get`; (2) đường ROI ghép đuôi lên bản thiếu LaMa là đẻ ra
        ô ghép thiếu mà KHÔNG có ai dựng cờ pending (phép nhìn không được dựng cờ — dựng ở
        đây rồi ROI bỏ cuộc là khung ĐẦY bị khai pending oan, app poll suông 30 s). ROI bỏ
        cuộc → đi đường toàn khung — kết cục an toàn duy nhất, đúng hợp đồng `_thu_roi_duoi`.
        """
        with self._lock:
            if not self._cell_song() or self._pending:
                return None, None
            return self._key, self._arr


#: TẮT ĐỆM ĐỂ ĐO ĐỐI CHỨNG: `RETOUCH_NO_GEOM_CACHE=1`. Chỉ dùng cho phép đo trước/sau — mọi
#: con số "nhanh hơn bao nhiêu" trong báo cáo đều là hai lần chạy cùng một mã, khác đúng biến này.
_GEOM_CACHE_OFF = os.environ.get("RETOUCH_NO_GEOM_CACHE") == "1"

#: Số phiên được phép giữ mảng đệm CÙNG LÚC. HAI: cú kéo Skin/Reshape vẽ khung TẠM ở khổ tương
#: tác (`khoTuongTac` của app, mặc định 0,62× khổ nét), còn khung nét lúc buông tay chạy ở khổ
#: nét — HAI phiên khác nhau. Với hạn mức 1, hai khổ đá nhau ra khỏi ô và cú kéo KẾ TIẾP lại trả
#: nguyên giá một lượt tính đầy đủ ở khung đầu (đo 1145 ms trên ảnh chỉnh nặng, hồi cặp khổ còn là
#: nháp 900 px / nét 1600 px). Với hạn mức 2 thì cả hai cùng ấm. Giá: ô khổ nét ~20 MB (1600 px),
#: ô khổ tương tác nhỏ hơn, chồng lên nền phiên của `_SESSION_LIMIT` — 353 MB một phiên nét (đo
#: 08/09/2026) — tức vài phần trăm, không phải nửa ngân sách.
_CACHE_OWNER_LIMIT = 2

#: Các phiên đang giữ mảng đệm, mới nhất ở CUỐI. `weakref` để không níu một phiên đã bị LRU đẩy
#: ra khỏi `_SESSIONS`.
_CACHE_OWNERS: "list[weakref.ReferenceType]" = []

#: `_CACHE_OWNERS` bị đọc-ghi từ nhiều luồng request — xem khoá luồng ở `PortraitCache`.
_CACHE_OWNER_LOCK = threading.Lock()


#: TẮT MEMO-THEO-PHIÊN ĐỂ ĐO ĐỐI CHỨNG: `RETOUCH_NO_SESSION_MEMO=1` — mọi memo K=1 quay về
#: chỗ ở cũ (ô dự bị toàn-tiến-trình trong color/wrinkle/skintone), tức nguyên trạng trước
#: UNIFY PHA 3. Cùng khuôn với `RETOUCH_NO_GEOM_CACHE`/`RETOUCH_NO_PORTRAIT_CACHE`: mọi con
#: số «nhanh hơn bao nhiêu» của pha này phải là hai lần chạy CÙNG MÃ, khác đúng biến này.
_SESSION_MEMO_OFF = os.environ.get("RETOUCH_NO_SESSION_MEMO") == "1"


class OMemoPhien:
    """
    BỘ Ô MEMO K=1 CỦA MỘT PHIÊN — `color._DoanMemo` + `wrinkle._LopMemo` + `skintone._ShineMemo`
    gom về một chỗ, sống và chết cùng `Session` (UNIFY PHA 3, 10/08; luật ở `docs/BAY-RETOUCH.md`
    §K2).

    VÌ SAO TỒN TẠI, bằng số đo 09/08 lúc dựng UNIFY: ba memo đó vốn là BA BIẾN TOÀN CỤC, mỗi cái
    đúng MỘT ô cho cả tiến trình, khoá so BYTE nguồn. Hễ nguồn đổi là ô bị chiếm — mà «nguồn đổi»
    gồm cả những chuyện người dùng làm liên tục:
      · liếc ảnh B rồi quay lại ảnh A (T1): 0,8–1,0 s/khung thành **5,4–7,3 s/khung**;
      · máy yếu bật tầng nháp 600 xen giữa tầng nét 1600 (T2): mỗi lần đổi tầng một lần trượt,
        khung nét sau chuỗi nháp đo được tới 2 701 ms.
    Mỗi phiên một bộ ô thì mỗi (ảnh × tầng) giữ phần của mình và cả hai kịch bản hết sạch —
    `_SESSIONS` khoá đúng `(path, max_size, draft)`, tức PHIÊN CHÍNH LÀ TẦNG.

    TRẦN RAM KHÔNG ĐƯỢC PHÉP THẢ NỔI. Đo thật trên demo_train_1 @1600 (1598×1066), tổng
    **90,6 MB/phiên**: memo màu 61,3 (src 20,44 + lin 20,44 + out 20,44) · cụm Q 11,6 · lớp
    bóng dầu 16,9 (hai cái sau là mảnh cắt quanh mặt). Nhân với 6 phiên của `_SESSION_LIMIT`
    là ~544 MB cho một thứ chỉ ai đang kéo mới cần. Nên bộ ô này đi CHUNG hạn mức «2 phiên
    chủ» với `GeomCache`/`PortraitCache` — xem `_claim_frame_caches`: phiên thứ ba chạm vào
    là phiên cũ nhất bị nhả ô. Ngân sách RAM tính trên đúng hai chủ; phiên NHÁP
    600 chỉ giữ 13,3 MB nên cặp «nét + nháp cùng ảnh» tốn 104 MB chứ không phải 181.

    `tier` — nhãn TẦNG đi vào khoá của cả ba ô. Với ô theo phiên nó là hằng (một phiên là một
    tầng), nên nó là BẢO HIỂM chứ không phải cơ chế: ai sau này cho một phiên render ở hai khổ
    thì khoá đã sẵn sàng, thay vì trả ảnh khổ khác một cách im lặng.
    """

    __slots__ = ("tier", "mau", "lop", "lop_som", "shine", "da_som", "da_muon", "truoc_da", "truoc_mau", "neo_thu",
                 "toc")

    def __init__(self, tier: tuple) -> None:
        self.tier = tier
        self.mau = color.tao_memo()
        self.lop = wrinkle.tao_memo()
        #: Ô cụm Q của TRẠM VÁ NẾP TRƯỚC MÀU (bản 4, B2 19/09 tối) — riêng với `lop` (bước tần-số SAU màu): chung một ô
        #: K=1 thì hai lượt gọi mỗi khung đá nhau ra, và ô trạm (thứ đắt, mang lớp LaMa) trượt ở mọi nấc màu.
        self.lop_som = wrinkle.tao_memo()
        self.shine = skintone.tao_memo()
        self.da_som = MemoAnh()
        self.da_muon = MemoAnh()
        #: ĐIỂM NEO «TRƯỚC DA» (B1, 19/09) — `(khoá, khung đầu vòng mặt, ((hộp, mảnh sau nếp), …), pending, số-đời)`
        #: của khung NÉT gần nhất; nguồn của khung tương tác khi kéo Da (xem `render_tuong_tac`). Chỉ THAM CHIẾU
        #: tới mảng của chính lượt dựng ấy — khung đầu vòng thường chính là mảng ô màu đang giữ, nên phần RAM thêm
        #: thật là mảnh mặt; `nbytes` vẫn đếm đủ (khử trùng theo buffer gốc).
        self.truoc_da: "tuple | None" = None
        #: ĐIỂM NEO «TRƯỚC MÀU» (làn Y, 25/09) — `(khoá, khung ngay trước bước màu, frozenset mặt đã vá cụm, pending,
        #: số-đời)` của khung NÉT gần nhất (bản ≥ 4); nguồn của khung tương tác khi kéo màu trên khung cháy vì công thức.
        #: Khung là CHÍNH `mau.src` khi ô màu vừa xác nhận trùng từng byte (0 byte thêm), không thì là khung trước màu
        #: của lượt ấy (+1 khung float32 khổ nét) — xem `_portrait`.
        self.truoc_mau: "tuple | None" = None
        # One reduced interactive anchor, owned/budgeted with the sharp anchor. Retain the source object
        # rather than its id (allocator reuse cannot alias a different sharp frame).
        self.neo_thu: "tuple | None" = None
        #: Δ BƯỚC TÓC của khung NÉT gần nhất có neo tương tác (làn R, 26/09) — `(khoá Δ tóc bỏ makeup mặt + chuỗi màu,
        #: hộp (ys, xs), Δ trong hộp, TB màu đầu vào, khổ khung)`; khung tạm ĐẦU sau lượt chốt (kéo son, kéo màu) dùng nó
        #: thu về khổ tạm thay vì tính bước tóc ở khổ tạm (`_toc_thu`). Chỉ phần hộp Δ ≠ 0 (vùng tóc), trần một khung float32
        #: khổ nét; cùng chủ/cùng hạn mức 2 phiên với các ô trên.
        self.toc: "tuple | None" = None

    def clear(self) -> None:
        """Nhả mọi ô — `_claim_frame_caches` (mất quyền) và `Session.release` (bị đuổi)."""
        self.mau.clear()
        self.lop.clear()
        self.lop_som.clear()
        self.shine.clear()
        self.da_som.clear()
        self.da_muon.clear()
        self.truoc_da = None
        self.truoc_mau = None
        self.neo_thu = None
        self.toc = None

    def nbytes(self) -> int:
        """Byte các ô đang giữ, KHỬ TRÙNG theo buffer gốc — cùng phép của `Session.nbytes`."""
        seen: dict[int, int] = {}

        def dem(a) -> None:
            if isinstance(a, np.ndarray):
                base = a
                while base.base is not None:
                    base = base.base
                seen[id(base)] = int(getattr(base, "nbytes", 0))

        for a in (self.mau.src, self.mau.lin, self.mau.out,
                  self.lop.src, self.lop.edit, self.lop.hair,
                  self.lop_som.src, self.lop_som.edit, self.lop_som.hair, self.shine.src):
            dem(a)
        for tup in (self.lop.lop, self.lop_som.lop, self.shine.lop):
            for a in (tup or ()):
                dem(a)
        neo = self.truoc_da
        if neo is not None:
            dem(neo[1])
            for _hop, manh in neo[2]:
                dem(manh)
        neo_m = self.truoc_mau
        if neo_m is not None:
            dem(neo_m[1])
        if self.toc is not None:
            dem(self.toc[2])
        if self.neo_thu is not None:
            loai, source, _size, small = self.neo_thu
            dem(small)
            if loai == "chan_dung":
                dem(source)
            else:
                dem(source[1])
                for _hop, manh in (source[2] if loai == "truoc_da" else ()):
                    dem(manh)
        return sum(seen.values()) + self.da_som.nbytes() + self.da_muon.nbytes()


def _claim_frame_caches(s: "Session") -> "tuple[GeomCache, PortraitCache]":
    """
    Trao quyền giữ mảng đệm KHUNG cho `s`, thu hồi của phiên cũ nhất khi quá hạn mức.

    BA ô đi cùng nhau chứ không tách: `GeomCache`, `PortraitCache` và bộ memo K=1
    (`OMemoPhien`, thêm ở UNIFY PHA 3) đều là mảng của CÙNG một phiên, cùng khổ, cùng vòng
    đời. Thu hồi cái này mà để lại cái kia là giữ hàng chục MB cho một phiên mà người dùng đã
    rời đi — đúng thứ hạn mức này sinh ra để chặn. Và giữ chúng dưới CÙNG một hạn mức là điều
    kiện để ngân sách RAM («×2 chủ») còn đúng.
    """
    with _CACHE_OWNER_LOCK:
        alive = [r for r in _CACHE_OWNERS if r() is not None and r() is not s]
        alive.append(weakref.ref(s))
        while len(alive) > _CACHE_OWNER_LIMIT:
            old = alive.pop(0)()
            if old is not None:
                old._geom.clear()
                old._portrait.clear()
                old._omemo.clear()
        _CACHE_OWNERS[:] = alive
        s._omemo.da_som.activate()
        s._omemo.da_muon.activate()
    return s._geom, s._portrait


# =================================================================================================
# ĐỆM CHÂN DUNG — điểm cắt SAU makeup, TRƯỚC bóp mặt. Anh em với `GeomCache`, chỉ dời chỗ cắt lên
# =================================================================================================
#
# VÌ SAO NÓ TỒN TẠI — SỐ ĐO LẠI 04/08, A/B trong CÙNG một tiến trình, CÙNG tải máy, đảo thứ tự
# hai nhánh để khử trôi. `demo_train_36.JPG`, một mặt, preset đầy đủ 8 nhóm, 7 khung mỗi khung
# một giá trị KHÁC, `reshape._DISP_MEMO` dọn sạch trước MỖI nhánh (xem cảnh báo ở cuối khối):
#
#                       TRƯỚC p50 → SAU p50      TRƯỚC p95 → SAU p95     cắt
#       Reshape  @900      282–288 → 143–153        294 → 144–183       −47%
#       Reshape  @1600     691–707 → 258–262      720–822 → 264–294     −62%
#       Sharpen  @900      169–173 → 34,5–35,7      172 → 36–38         −79%
#       Sharpen  @1600     515–516 → 95,0–97,6      519 → 98–109        −81%
#       Hạt phim @900      168–169 → 34,3–34,5      170 → 35            −80%
#       Temperature @900   172–173 → 171–172   (KHÔNG hồi quy, ±0,7%)
#       Freq-Sep @900      170     → 170       (KHÔNG hồi quy, ±0,1%)
#
#       126 khung so BẬT-vs-TẮT ở 9 nhóm × 2 khổ: **0 khung lệch một bit**.
#
# ─────────────────────────────────────────────────────────────────────────────────────────────
# HỒ SƠ CŨ HỨA «Reshape 275,9 → 77,8». KHÔNG ĐẠT ĐƯỢC, VÀ ĐÂY LÀ VÌ SAO — đọc trước khi sửa
# ─────────────────────────────────────────────────────────────────────────────────────────────
# Con số 77,8 ms là MỘT ẢO ẢNH ĐO, không phải một mục tiêu bị lỡ. Nó **nhỏ hơn chính chi phí của
# node mà người dùng đang kéo**: cùng lượt đo ghi `reshape.warp` = 109,7 ms @900
# khi trượt memo. Không đệm nào ở TRƯỚC warp có thể đưa một cú kéo warp xuống dưới giá của warp.
#
# Nguồn của ảo ảnh: bàn đo nháp `arb2_prefix.py` (04/08, không còn trong kho) gọi `timed(...)`
# HAI LẦN với CÙNG bộ giá trị (`v0=1.0`, bước 0,37) cho nhánh TRƯỚC rồi nhánh SAU, và lấy `min`
# qua 7 khung. `_DISP_MEMO` giữ 3 ô ở khổ preview, nên nhánh chạy SAU thừa hưởng ô của nhánh
# chạy TRƯỚC và `min` nhặt đúng khung trúng memo (2,69 ms thay vì 109,7 ms). Nhánh TRƯỚC chạy với
# memo lạnh nên trả đủ.
#
# KIỂM CHỨNG SỐ HỌC, và nó khớp tới 1 ms: phần đuôi sau điểm cắt đo được 34,5 ms @900 (ca kéo
# Sharpen, ở đó warp TRÚNG memo). Ca kéo Reshape đo 143,2 ms. Hiệu = **108,7 ms** — đúng bằng
# `109,7 − 1,0` mà bảng §1.1 khai cho `reshape.warp` trượt/trúng memo @900. Nghĩa là bản vá này
# đã cắt SẠCH mọi thứ nó có thể cắt; phần còn lại là đúng một node, và nó là node người dùng
# đang kéo. Muốn hạ tiếp thì phải hạ `reshape.warp`, không phải thêm đệm.
#
# ĐIỂM CẮT NẰM Ở ĐÂU, CHÍNH XÁC. Ngay TRƯỚC khối "BÓP MẶT" của `_stages`, tức sau `makeup.apply`
# (trong vòng lặp mặt), sau `skintone.unify_body` và sau `makeup.apply_hair`. Cả ba đều là bước
# CHÂN DUNG và không có bước nào sau chúng đọc lại params của chúng.
#
# PHẠM VI TUYÊN BỐ — HẸP, VÀ CỐ Ý HẸP. Bản này CHỈ tăng tốc `reshape`/`liquify`, `background`,
# `sharpen`, phần THÊM hạt của `noise`, `master_amount`, `crop`, `vignette`. KHÔNG tăng tốc
# Sculpt, Texture, Makeup, Grain-match — bốn thứ đó nằm TRƯỚC điểm cắt và muốn cứu chúng thì
# phải có điểm cắt THỨ HAI, việc đã bị hoãn sang đợt sau.
#
# ─────────────────────────────────────────────────────────────────────────────────────────────
# DANH SÁCH "KHÔNG VÀO KHOÁ" — KHAI THEO CHIỀU NGƯỢC, VÀ ĐÂY LÀ PHẦN QUAN TRỌNG NHẤT CỦA FILE
# ─────────────────────────────────────────────────────────────────────────────────────────────
# Cách hỏng tệ nhất của một prefix cache là khoá THIẾU một nhóm: không ngoại lệ, không log, chỉ
# là người dùng kéo một thanh và ảnh đứng im. Nên bảng dưới đây khai chiều AN TOÀN:
#
#       khai cái mà PREFIX ĐỌC.  Nhóm không có tên trong bảng ⇒ vào khoá TRỌN VẸN.
#
# Hệ quả: thêm một thanh trượt mới vào `blemish`, `skin`, `tone`, `wrinkle`, `makeup`, `local`,
# `heal`, hay bất kỳ nhóm nào không liệt kê dưới đây, thì nó tự động VÀO KHOÁ ⇒ MISS ⇒ đúng
# ảnh, chỉ mất phần tăng tốc. Không ai phải nhớ sửa file này.
#
# CÒN CHÍN NHÓM DƯỚI ĐÂY THÌ NGƯỢC LẠI — thêm trường vào chúng là thêm vào phần KHÔNG vào khoá,
# tức chiều NGUY HIỂM. Nên mỗi nhóm mang một VÂN TAY LƯỢC ĐỒ (`DOAN_PORTRAIT.van_tay`) sinh từ
# `fields()` của chính nó. Lệch vân tay = có người thêm/xoá/đổi tên trường mà chưa phân loại
# lại ⇒ engine ĐẨY CẢ NHÓM ĐÓ VÀO KHOÁ và ghi `_LOG.error`. Chậm và ồn, chứ không nhanh và sai.
# `portrait_key_audit()` ở cuối file phơi trạng thái đó ra cho CI đọc.


# BẢN KHAI ĐOẠN CHÂN DUNG (D1..D4) = khoá của `PortraitCache`. Từ UNIFY PHA 4 nó là một
# `DoanSpec` chứ không phải ba hằng rời — cùng một helper `khoa_doan` với `DOAN_GEOM`, nên
# không còn hai bộ luật khoá chép tay song song để lệch nhau.
#
#: `doc` — nhóm → các trường mà PHẦN TRƯỚC ĐIỂM CẮT thật sự đọc. `()` = prefix không đọc gì.
#: Mỗi dòng kèm số hiệu node và dòng mã đã đọc nó — đây là bằng chứng, không phải chú thích.
DOAN_PORTRAIT = dang_ky_doan(DoanSpec(
    ten="chan-dung",
    doc={
        # `p.reshape.double_chin` → `skintone.submental_lift` (node 18, TRONG vòng lặp mặt).
        # Đúng MỘT trường trong ~90. Vế thứ nhất của Double Chin (kéo viền lên) mới nằm ở
        # `reshape.warp` sau điểm cắt; vế thứ hai (làm sáng bóng đổ) là phép SẮC ĐỘ và phải
        # chạy trên mảnh cắt có MaskCache, nên nó buộc đứng trước. Bỏ sót trường này = kéo
        # Double Chin thì ngấn cằm gọn lại mà vệt tối KHÔNG mờ đi — sai im lặng, và chỉ lộ ở
        # đúng một thanh trong bốn mươi bảy. (Lưới `test_cache_key_fields` tiêm đúng bug này
        # để chứng minh nó bắt được — xem ca `reshape.double_chin` của
        # `test_tiem_bug_xoa_truong_khoi_ban_khai_thi_luoi_do`.)
        "reshape": ("double_chin",),
        # `noise.reduces`/`noise.reduce` (node 03) + `defringe` (HM-RT-23) đọc TÁM trường khử
        # (`luminance*`, `color*`, `chroma_method`, `impulse`, `defringe`, `defringe_radius`);
        # `noise.adds`/`noise.add` (node 31) đọc bốn trường `grain_*` và chỉ chúng.
        "noise": ("luminance", "luminance_detail", "color", "color_detail", "chroma_method", "impulse",
                  "defringe", "defringe_radius"),
        # Node 29. `sharpen.touched` + `sharpen.apply`, không chỗ nào khác trong `apply`.
        "sharpen": (),
        # Bước hoàn thiện muộn (HM-RT-05) — `_hoan_thien_muon`, giữa phông và làm nét. `bw.touched`
        # + `bw.apply`, không chỗ nào khác trong `apply`.
        "bw": (),
        # Node 28 `background.apply`. BẪY ĐÃ CÂN: `Session.render` suy ba đối số từ nhóm này —
        # `backdrop`, `subject_alpha`, `skin_field`. Hai cái đầu chỉ chảy vào node 28. Cái thứ
        # ba thì CÓ chảy ngược lên prefix (`skintone.unify_body`, node 24) — nhưng chỉ khi
        # `tone.unify_body > 0`, và khi đó `spots_on` đã True BẤT KỂ background, nên `skin_field`
        # không đổi theo nhóm này. Kiểm lại điều kiện `spots_on` nếu ai sửa `Session.render`.
        "background": (),
        # Node 26/27. `liquify.touched` + `reshape.warp(..., params.liquify)` + `liquify_warp`.
        "liquify": (),
        # Đuôi của `apply()`, sau cả `_stages`. Đã là nhóm keyless của `DOAN_GEOM` từ trước.
        "crop": (),
        "vignette": (),
        # Blend cuối, dòng áp chót của `_stages`. Vô hướng, không phải nhóm.
        "master_amount": (),
    },
    #: Vân tay lược đồ lúc PHÂN LOẠI. Sinh từ `fields()` — xem `_schema_digest`. Đổi một trường
    #: trong chín nhóm trên là đổi vân tay, và engine tự đẩy nhóm đó vào khoá.
    #: CÁCH SỬA khi CI kêu: mở nhóm bị báo, quyết định trường mới nằm TRƯỚC hay SAU điểm cắt,
    #: sửa `doc` cho đúng, rồi dán vân tay mới mà log vừa in ra vào đây.
    van_tay={
        "reshape": "645479a0a4b5",       # +eye_symmetry/brow_length_l/r: geometry tail only (22/09)
        "noise": "23522f968244",         # 12 trường: 8 khử (trước cắt, HM-RT-22 +2, HM-RT-23 +2) + 4 hạt (sau cắt)
        "sharpen": "b81bc72553eb",       # HM-RT-20 +method/threshold/halo — node 29, sau điểm cắt
        "bw": "ed17afef1a8e",            # HM-RT-05: mọi trường đọc ở `_hoan_thien_muon`, sau điểm cắt
        # 04/09: + `shadow_backdrop` (node 28, `backdrop_shadow.khu`). Nó đọc alpha nền và
        # ảnh SAU điểm cắt như ba thanh dọn phông kia ⇒ `doc` vẫn là `()`, chỉ vân tay đổi.
        "background": "f0c4bf0ad96f",
        "liquify": "f740d85916a8",
        "crop": "593339990e50",
        "vignette": "d820fdc110ce",
    },
    #: Hai nhóm NÉT CỌ chạy sau điểm cắt — xem khối `_TAIL_LOCAL_GROUPS` ngay dưới cho phép
    #: chiếu giá trị và cho danh sách "ai đọc `local.strokes` ở đâu".
    net_duoi=("sharpen", "noise.grain"),
    #: MẢNG NGOÀI đoạn chân dung đọc: ĐÚNG MỘT — prior tóc con của Stray Hair (node 11). Matte
    #: chủ thể KHÔNG có ở đây vì `background.apply` là node 29, tức SAU điểm cắt; chính vì hai
    #: đoạn phụ thuộc hai bộ mảng khác nhau mà `mang_ngoai` khai theo TỪNG đoạn thay vì một
    #: bảng chung — bảng chung là bắt đoạn chân dung trượt ô mỗi lần `/matte` chạy xong.
    mang_ngoai=("stray",),
))

def khoa_truoc_da(params: RetouchParams, token: "TokenNgoai | None" = None) -> tuple:
    """
    Khoá ĐIỂM NEO «trước da» (B1, 19/09) = khoá đoạn chân dung với `skin`/`makeup` hạ về mặc định.

    Đoạn trước bước làm mịn không đọc hai nhóm ấy — đúng bản khai mà ô `da_som` của vòng mặt đã dựa vào từ
    UNIFY PHA 3 (khoá `key_som` bỏ đúng hai nhóm này). Mọi nhóm khác đi theo bản khai `DOAN_PORTRAIT` (nhóm nào
    bản khai không nhắc thì vào khoá TRỌN — chiều an toàn), nên đổi màu, nếp, mụn, tông, hình học trước điểm cắt…
    đều làm neo hết hạn. `reshape.double_chin` vẫn ở trong khoá (bản khai giữ nó): kéo thanh ấy không có neo.
    """
    return khoa_doan(DOAN_PORTRAIT, dataclasses.replace(
        params, skin=type(params.skin)(), makeup=type(params.makeup)()), token)


#: Bảy nhóm CHUỖI MÀU — `color.apply` đọc đúng chúng (xem lời gọi trong `_portrait`); đoạn trước bước màu không đọc nhóm nào.
_NHOM_CHUOI_MAU = ("color", "levels", "curve", "hsl", "selective", "grading", "calibration")


def khoa_truoc_mau(params: RetouchParams, token: "TokenNgoai | None" = None) -> tuple:
    """
    Khoá ĐIỂM NEO «trước màu» (làn Y, 25/09 — feedback sau 3.0 §2) = khoá «trước da» với thêm bảy nhóm chuỗi màu hạ về
    mặc định. Đoạn trước bước màu (vá tay · vá cụm LaMa · phục hồi sớm · vá nếp LaMa, bản ≥ 4) không đọc chúng — cùng
    lập luận thứ tự chuỗi đã dời bốn khối ấy lên trước màu. Mọi nhóm khác đi theo bản khai `DOAN_PORTRAIT` như
    `khoa_truoc_da` (lớp cục bộ, khử nhiễu, tông… chạy SAU màu nhưng vẫn ở trong khoá — chiều an toàn: kéo chúng thì
    không có neo này, chỉ mất tốc độ).
    """
    return khoa_truoc_da(dataclasses.replace(
        params, **{g: type(getattr(params, g))() for g in _NHOM_CHUOI_MAU}), token)


# =================================================================================================
# TÁCH `local.strokes` THEO NHÓM TRONG KHOÁ — R2 track C (06/08; nghiệm thu `engine/tests/test_roi_brush.py`)
# =================================================================================================
# `local` không có tên trong `DOAN_PORTRAIT.doc` ⇒ vào khoá TRỌN VẸN ⇒ MỘT nét cọ mask nhóm ĐUÔI
# cũng đánh trượt PortraitCache: đo 04–06/08 @1600 preset nặng 203,4 ms/nét trong khi phần đuôi
# thuần chỉ ~83 ms (do3). Nhưng `DOAN_PORTRAIT.doc` là bảng cấp-TRƯỜNG, mà `local` chỉ có MỘT trường
# `strokes` cả hai bên điểm cắt cùng đọc ⇒ phải lọc theo GIÁ TRỊ: thành phần `local` của khoá chỉ
# giữ những nét mà PREFIX đọc, nét nhóm đuôi bị loại.
#
# AI ĐỌC `local.strokes` Ở ĐÂU (kiểm 06/08 bằng grep `params.local` toàn file — đủ, không sót):
#   TRƯỚC điểm cắt ⇒ Ở TRONG khoá:  "noise.reduce" (node 03, ~dòng 274) + bốn nhóm da
#       "tone"/"blemish"/"wrinkle"/"skin" qua `lmask()` (~dòng 328); từ 18/09 thêm "texture"
#       qua `lmask()` (MASK-01), nhóm giả "protect" qua `lprotect()` (MASK-01) và "cleanup" qua
#       `lcleanup()` (HAIR-01) — cả ba đều chạy TRONG vòng lặp mặt, tức trước điểm cắt, và tự ở
#       lại khoá theo «chiều an toàn» dưới đây.
#   SAU điểm cắt ⇒ loại khỏi khoá:  "sharpen" (node 29, ~dòng 760) · "noise.grain" (node 31,
#       ~dòng 782) — ĐÚNG hai literal của `_TAIL_LOCAL_GROUPS`.
#
# CHIỀU AN TOÀN: chỉ LOẠI nét thuộc nhóm đuôi ĐÃ BIẾT; nét nhóm lạ/mới Ở LẠI khoá ⇒ MISS oan
# (chậm một khung) chứ không bao giờ HIT oan (sai ảnh). Chiếu giá trị là hàm không trạng thái
# trên danh sách nét ⇒ thêm nét, xoá nét (undo), sửa nét, tắt `enabled` đều tự đúng — không có
# «diff», chỉ có khoá được tính lại mỗi lượt.
#
# `GeomCache` GIỮ NGUYÊN khoá trọn với `local` — nét đuôi đổi NỘI DUNG ảnh trước geometry
# (sharpen node 29 < geometry 33), nên `DOAN_GEOM.net_duoi` phải để RỖNG.
#
# Từ UNIFY PHA 4 danh sách này SỐNG TRONG BẢN KHAI (`DOAN_PORTRAIT.net_duoi`) — tên dưới đây
# là bí danh, giữ vì mã R3 và bộ kiểm đọc nó.
_TAIL_LOCAL_GROUPS = DOAN_PORTRAIT.net_duoi

#: Vân tay lược đồ `MaskStroke` lúc phân loại (06/08/2026) — cùng cơ chế `DOAN_PORTRAIT.van_tay`: ai
#: thêm/xoá/đổi trường của `MaskStroke` (localmask.py) mà chưa phân loại lại thì phép chiếu TẮT,
#: `local` về khoá TRỌN VẸN + `_LOG.error`. Chậm-và-ồn, không nhanh-và-sai.
_MASKSTROKE_SCHEMA_SEEN = "90b85d1e02d9"    # group · radius · points · enabled · erase

#: TẮT PHÉP CHIẾU ĐỂ ĐO ĐỐI CHỨNG: `RETOUCH_NO_BRUSH_ROI=1` — cùng khuôn ba công tắc sẵn có.
#: Tắt là `local` vào khoá trọn vẹn như trước 06/08: nét đuôi lại MISS, ảnh không đổi một bit.
_BRUSH_ROI_OFF = os.environ.get("RETOUCH_NO_BRUSH_ROI") == "1"


def _maskstroke_schema_ok() -> bool:
    """Kiểm vân tay `MaskStroke` lúc import — lệch là phép chiếu tự TẮT, y hệ vân tay chín nhóm
    của `DOAN_PORTRAIT`: nhóm nét mới có thể được một node TRƯỚC điểm cắt đọc, và người thêm nó
    phải tự phân loại trước khi phép chiếu được chạy tiếp."""
    now = _schema_digest(localmask.MaskStroke)
    if _MASKSTROKE_SCHEMA_SEEN != now:
        _LOG.error(
            "PortraitCache: MaskStroke đã đổi lược đồ (vân tay %s → %s). Phép chiếu nhóm đuôi "
            "R2 TẮT — `local` vào khoá TRỌN VẸN, ảnh vẫn ĐÚNG, chỉ mất phần tăng tốc. Phân "
            "loại lại nhóm nét quanh điểm cắt (bảng cạnh _TAIL_LOCAL_GROUPS) rồi cập nhật "
            "_MASKSTROKE_SCHEMA_SEEN = %r.", _MASKSTROKE_SCHEMA_SEEN, now, now)
        return False
    return True


_LOCAL_TAIL_SPLIT_OK = _maskstroke_schema_ok()


def _local_key_prefix(local, net_duoi: "tuple[str, ...]") -> tuple:
    """Thành phần `local` của khoá một đoạn: chỉ giữ nét mà ĐOẠN đọc — xem khối trên. Nhóm nét
    chạy sau đoạn (`net_duoi`) bị loại; `getattr` phòng thủ vì params có thể tới từ `from_dict`
    của bản app cũ/mới hơn.

    MỌI TRƯỜNG KHÁC của `LocalParams` (HM-RT-08: `layers` — lớp chỉnh cục bộ, chạy TRƯỚC điểm cắt) vào
    khoá TRỌN, theo chiều an toàn. Bản trước chỉ đông lạnh `strokes`: một trường mới của túi này sẽ nằm
    NGOÀI khoá ⇒ kéo thanh của lớp trúng ô đệm và ảnh đứng im (`test_localadj.py` cửa 4 đỏ đúng ca ấy).
    Trường khác đều ở mặc định RỖNG ⇒ trả ĐÚNG giá trị cũ (khoá của công thức cũ không đổi một phần tử)."""
    net = _freeze([s for s in (getattr(local, "strokes", []) or [])
                   if getattr(s, "group", None) not in net_duoi])
    if not dataclasses.is_dataclass(local):
        return net
    khac = tuple(_freeze(getattr(local, f.name)) for f in dataclasses.fields(local) if f.name != "strokes")
    return net if all(k == () for k in khac) else (net,) + khac


def _portrait_key(params: RetouchParams, token: "TokenNgoai | None" = None) -> tuple:
    """
    Khoá đoạn chân dung, dựng TỪ BẢN KHAI `DOAN_PORTRAIT` (UNIFY PHA 4) — trước pha 4 là một
    vòng lặp chép tay ngay tại đây, song song với `GeomCache._key_of`.

    Đo 04/08 trên preset đầy đủ: **0,217 ms** một lượt dựng-và-so. Khoá của `GeomCache` đắt
    hơn (0,304 ms) vì nó giữ cả `reshape`, `sharpen`, `background`, `liquify`, `noise`.
    """
    return khoa_doan(DOAN_PORTRAIT, params, token)


#: TRẦN KHỔ ĐƯỢC ĐỆM. Một khung f32 BGR là 20,44 MB @1600 · 6,45 MB @900 · **537 MB ở khổ xuất
#: 45 MP**. Đệm ở khổ xuất là nhồi nửa gigabyte vào một ô mà đường xuất chạy đúng một lần cho
#: mỗi ảnh — không có gì để dùng lại. Ngưỡng lấy đúng `reshape.MEMO_PREVIEW_PX` đang dùng.
_PORTRAIT_MAX_PX = 4_000_000

#: TẮT ĐỆM ĐỂ ĐO ĐỐI CHỨNG: `RETOUCH_NO_PORTRAIT_CACHE=1`. Người nghiệm thu cần biến này để so
#: TRÙNG BIT hai nhánh — bật/tắt phải là hai lần chạy CÙNG một mã, khác đúng một biến môi trường.
_PORTRAIT_CACHE_OFF = os.environ.get("RETOUCH_NO_PORTRAIT_CACHE") == "1"

#: TẮT HAI MEMO CỦA KHUNG TẠM (làn X, 25/09 — xem `memo_tam` trong `_portrait`) để đo đối chứng: `RETOUCH_NO_MEMO_TAM=1`,
#: cùng khuôn ba công tắc trên. Tắt là khung tạm dựng đủ chuỗi makeup + bước tóc mỗi khung như trước làn X.
_MEMO_TAM_OFF = os.environ.get("RETOUCH_NO_MEMO_TAM") == "1"
#: Khoá của hai memo ấy trong `frame_cache` của phiên tương tác: Δ bước tóc (một ô) · «trước son» (một `MemoAnh` mỗi mặt).
_KHOA_DELTA_TOC = "tam:delta_toc"
_KHOA_TRUOC_SON = "tam:truoc_son"
#: «TRƯỚC MAKEUP» của khung tạm (làn R 26/09 sau 3.4, feedback «son còn ~40 ms engine»): ô `da_muon` (chuỗi da từ làm mịn tới
#: tông — cùng khoá «mọi nhóm trừ makeup» của ô phiên nét) cho khung dựng từ neo «trước da». Kéo BẤT KỲ thành phần makeup
#: nào thì chuỗi ấy cho đúng một kết quả mỗi khung (đo native: bóng dầu ~5 ms + làm mịn/dodge/tương phản mỗi khung son).
_KHOA_DA_MUON_TAM = "tam:da_muon"
#: Δ tóc của khung NÉT (`OMemoPhien.toc` của phiên nét) mà `render_tuong_tac` gửi cho lượt dựng khung tạm — tham chiếu,
#: không chép; lượt kế ghi đè.
_KHOA_TOC_NET = "tam:toc_net"
#: Tắt memo Δ tóc qua cú kéo màu (đường neo «trước màu», làn R 26/09) để đo đối chứng: `RETOUCH_NO_TOC_MAU=1`.
_TOC_MAU_OFF = os.environ.get("RETOUCH_NO_TOC_MAU") == "1"
#: Trần TRƯỢT đầu vào bước tóc (TB |vào − vào lượt đã tính|·255 trên pixel tóc bị sửa) để còn dùng lại Δ qua cú kéo màu.
TOC_MAU_TRUOT = 6.0
#: Nhóm ra khỏi khoá Δ tóc nhưng CHỈ dùng lại dưới trần trượt (nhánh `khoa_toc_mau` của `_portrait`): bảy nhóm chuỗi màu (làn R)
#: + `skin` (làn R2, 26/09 — quyết định người tích hợp: cú kéo Da dùng lại Δ tóc như cú kéo màu; trước đó `skin.*` nằm
#: trong khoá ⇒ MỖI khung tạm kéo Da tính lại bước tóc, 48 ms/khung native). Lệch đo ở `test_memo_khung_tam`.
_NHOM_TOC_TRUOT = _NHOM_CHUOI_MAU + ("skin",)
#: Trượt ≥ `TOC_NEO_NEN` × `TOC_MAU_TRUOT` ⇒ khung vẫn dùng Δ cũ nhưng bắt đầu NEO LẠI ở nền (`_neo_toc_nen`); ô luồng đang bay.
TOC_NEO_NEN = 0.5
_KHOA_NEO_TOC_NEN = "tam:neo_toc_nen"
#: Tắt neo lại nền để đo đối chứng: `RETOUCH_NO_NEO_TOC_NEN=1` (khung vượt trần tính lại như trước làn R2).
_NEO_TOC_NEN_OFF = os.environ.get("RETOUCH_NO_NEO_TOC_NEN") == "1"


def _khoa_toc_mau(params: RetouchParams) -> tuple:
    """Khoá Δ tóc bỏ bốn nhóm makeup mặt + các nhóm `_NHOM_TOC_TRUOT` — cùng phép của ô `_KHOA_DELTA_TOC` (khung tương tác
    dựng `draft=False`, nên vế `draft` là False ở cả khung nét lẫn khung tạm)."""
    mk = params.makeup
    p = dataclasses.replace(params, makeup=dataclasses.replace(
        mk, lips=type(mk.lips)(), eyeshadow=type(mk.eyeshadow)(), brow=type(mk.brow)(), lens=type(mk.lens)()),
        **{g: type(getattr(params, g))() for g in _NHOM_TOC_TRUOT})
    return (False, khoa_doan(DOAN_PORTRAIT, p))


def _hop_toc(params: RetouchParams, out: np.ndarray, vao: np.ndarray) -> "tuple | None":
    """`(khoá, (ys, xs), Δ trong hộp khác 0, TB màu đầu vào trên pixel |Δ| > 1/255)` của bước tóc khung nét — xem
    `OMemoPhien.toc`."""
    hang = np.zeros(out.shape[0], bool)
    cot: list[np.ndarray] = []

    def quet(a: int, b: int) -> None:                     # theo dải: khung nét đi qua đây MỖI lượt có neo màu
        nz = np.any(out[a:b] != vao[a:b], axis=2)
        hang[a:b] = nz.any(axis=1)
        cot.append(nz.any(axis=0))

    pbands(quet, out.shape[0])
    ys, xs = np.nonzero(hang)[0], np.nonzero(np.logical_or.reduce(cot))[0]
    if not ys.size:
        return None
    hop = (slice(int(ys[0]), int(ys[-1]) + 1), slice(int(xs[0]), int(xs[-1]) + 1))
    d4, v4 = out[::4, ::4] - vao[::4, ::4], vao[::4, ::4]
    sua = np.abs(d4).max(axis=2) > (1.0 / 255.0)
    tb = v4[sua].mean(axis=0) if sua.any() else np.zeros(3, np.float32)
    return _khoa_toc_mau(params), hop, np.subtract(out[hop], vao[hop]), tb, out.shape[:2]


def _toc_thu(toc: "tuple | None", khoa: tuple, shape: tuple) -> "tuple[np.ndarray, np.ndarray] | None":
    """`(Δ tóc khung nét thu về `shape`, TB màu đầu vào của nó)` nếu `toc` (`OMemoPhien.toc`) đúng khoá — xem `_portrait`."""
    if toc is None or toc[0] != khoa:
        return None
    d = np.zeros((*toc[4], 3), np.float32)
    d[toc[1]] = toc[2]
    if d.shape[:2] != tuple(shape[:2]):
        d = cv2.resize(d, (int(shape[1]), int(shape[0])), interpolation=cv2.INTER_AREA)
    return d, toc[3]


def _truot_tb(out: np.ndarray, net_toc: "tuple[np.ndarray, np.ndarray]") -> float:
    """max kênh |TB màu đầu vào bước tóc bây giờ − TB của khung nét|·255 trên pixel Δ tóc ≠ 0 (lưới thưa 4)."""
    d, tb = net_toc
    sua = np.abs(d[::4, ::4]).max(axis=2) > (1.0 / 255.0)
    if not sua.any():
        return 0.0
    return float(np.abs(out[::4, ::4][sua].mean(axis=0) - tb).max()) * 255.0


def _mau_toc(vao: np.ndarray, d: np.ndarray) -> "tuple[np.ndarray, np.ndarray]":
    """Mẫu đầu vào bước tóc trên lưới thưa 4, chỉ ở pixel bước tóc sửa (|Δ| > 1/255) — cho `_truot_toc`."""
    m = np.abs(d[::4, ::4]).max(axis=2) > (1.0 / 255.0)
    return m, vao[::4, ::4][m]


def _truot_toc(out: np.ndarray, mau: "tuple[np.ndarray, np.ndarray] | None") -> float:
    """TB |đầu vào bước tóc bây giờ − mẫu lượt đã tính|·255 trên đúng các pixel mẫu (xem `_mau_toc`)."""
    if mau is None:
        return float("inf")
    m, v = mau
    return float(np.abs(out[::4, ::4][m] - v).mean()) * 255.0 if v.size else 0.0


class PortraitCache:
    """
    Ảnh đã xong CHUỖI CHÂN DUNG nhưng chưa bóp mặt, giữ giữa các khung của một cú kéo Reshape.

    K=1, y như `GeomCache`, và quyền giữ ô trao cho TỐI ĐA 2 phiên (`_CACHE_OWNER_LIMIT`) —
    người dùng kéo trên MỘT thanh của MỘT ảnh tại một thời điểm, còn 2 là để phiên nét 1600 và
    phiên nháp 900 của cùng tấm ảnh cùng ấm.

    GIÁ RAM, ĐO 04/08 qua `cache_stats()`: tổng `portraitBytes` của CẢ tiến trình đứng yên ở
    **19,49 MiB với 1 phiên · 38,99 MiB từ phiên thứ 2 trở đi**, kể cả khi mở 7 ảnh. Nó KHÔNG
    nhân theo số phiên — đó là điều `_CACHE_OWNER_LIMIT` mua. (19,49 MiB = 20,44 MB thập phân,
    đúng cỡ một khung f32 BGR ở 1600.)

    ────────────────────────────────────────────────────────────────────────────────────────
    BẤT BIẾN KHÓ NHẤT: MẢNG ĐƯỢC ĐỆM LÀ MẢNG *CHỈ ĐỌC*
    ────────────────────────────────────────────────────────────────────────────────────────
    Luật của file này là node bị bỏ qua trả CHÍNH mảng cũ, không phải bản sao (`a is b`), và có
    mã dựa vào đó. Nhưng một prefix cache đưa cùng MỘT mảng cho NHIỀU lượt render, nên chỉ cần
    một bước phía sau ghi tại chỗ là mọi khung sau đó nhận dữ liệu đã bị bẩn — và bẩn dần, tức
    triệu chứng là "kéo càng lâu ảnh càng sai", thứ không ai debug nổi.

    Ba cách đã cân:
      · trả BẢN SAO ở mỗi lượt trúng — an toàn nhưng trả lại 20,44 MB memcpy (5–8 ms @1600) đúng
        vào chỗ vừa tiết kiệm, và phá luôn `a is b`;
      · tin rằng không ai ghi tại chỗ — đó là cách hỏng câm, chính thứ file này cấm;
      · **khoá mảng lại** (`writeable = False`). Cái này được chọn.
    Ghi tại chỗ vào mảng khoá ném `ValueError` NGAY, ở khung ĐẦU TIÊN, kể cả lượt TRẬT ô — vì
    `put()` khoá mảng rồi mới trả nó cho phần đuôi chạy tiếp. Hai nhánh trúng/trật cư xử GIỐNG
    HỆT nhau, nên không có loại lỗi "chạy đúng lần đầu, sai lần thứ hai".
    Phần đuôi có `pmap(np.clip, out)` chạy VÔ ĐIỀU KIỆN và luôn cấp phát mảng mới, nên mảng bị
    khoá không bao giờ đi ra ngoài `_stages` — người gọi `Session.render` vẫn nhận mảng ghi được.

    KHOÁ LUỒNG. `service.py` chạy `ThreadingHTTPServer`, và `usePreviewScheduler` đã ghi rõ:
    `AbortController` KHÔNG dừng được engine. Một khung bị huỷ phía app vẫn chạy tới cùng phía
    server, nên hai lượt render CÓ THỂ cùng bay trên một phiên. `GeomCache` bản đầu đặt `_key`
    TRƯỚC `_arr` không khoá — một luồng đọc xen giữa hai dòng đó nhận khoá MỚI kèm mảng CŨ,
    tức đúng tấm ảnh sai; nay CẢ HAI ô đều khoá trọn `get`/`put`, và từ 06/08/2026 cả hai cùng
    khoá mảng chỉ-đọc trong `put`. `Session.render` còn có khoá riêng.
    """

    __slots__ = ("_key", "_arr", "_lock", "hits", "misses", "_pending", "_moc")

    def __init__(self) -> None:
        self._key: "tuple | None" = None
        self._arr: "np.ndarray | None" = None
        self._lock = threading.Lock()
        self.hits = 0
        self.misses = 0
        # Ô PENDING — cùng luật, cùng lý do với `GeomCache` (xem khối Ô PENDING bên đó):
        # bản tần-số chờ LaMa vào đệm với nhãn pending + số-đời; số-đời tăng là ô tự trượt.
        self._pending: bool = False
        self._moc: int = 0

    def _cell_song(self) -> bool:
        """Ô còn hợp lệ không (gọi khi ĐANG cầm `_lock`) — xem `GeomCache._cell_song`."""
        return self._arr is not None and (not self._pending
                                          or self._moc == wrinkle.lama_moc())

    def get(self, params: RetouchParams,
            token: "TokenNgoai | None" = None) -> "np.ndarray | None":
        k = _portrait_key(params, token)
        with self._lock:
            if self._cell_song() and self._key == k:
                self.hits += 1
                if self._pending:
                    # Cùng lý do với `GeomCache.get`: lượt trúng ô pending không chạy
                    # `wrinkle.reduce`, phải tự khai «khung này thiếu LaMa» cho meta/app poll.
                    wrinkle.mark_lama_pending()
                return self._arr
            self.misses += 1
            return None

    def put(self, params: RetouchParams, arr: np.ndarray, *,
            pending: bool = False, moc: "int | None" = None,
            token: "TokenNgoai | None" = None) -> np.ndarray:
        """
        Nhận mảng prefix, KHOÁ nó lại, trả về chính nó để phần đuôi chạy tiếp.

        Trả về mảng chứ không trả None: người gọi phải dùng ĐÚNG cái mảng đã bị khoá, nếu
        không thì nhánh trật ô ghi được còn nhánh trúng ô thì không — xem docstring lớp.

        `pending`/`moc` (UNIFY PHA 2): nhãn «bản thiếu LaMa» + số-đời lúc dựng, cùng hợp
        đồng với `GeomCache.put` — `moc` là số đọc Ở ĐẦU `apply`, không đọc tươi ở đây.
        """
        if arr.shape[0] * arr.shape[1] > _PORTRAIT_MAX_PX:
            return arr                       # khổ xuất: 537 MB một ô, không có gì để dùng lại
        arr.flags.writeable = False
        with self._lock:
            self._key = _portrait_key(params, token)
            self._arr = arr
            self._pending = bool(pending)
            self._moc = wrinkle.lama_moc() if moc is None else int(moc)
        return arr

    def clear(self) -> None:
        with self._lock:
            self._key = None
            self._arr = None
            self._pending = False
            self._moc = 0

    def peek(self, params: RetouchParams,
             token: "TokenNgoai | None" = None) -> "np.ndarray | None":
        """
        Như `get` nhưng KHÔNG ghi sổ hits/misses — cho đường ROI đuôi (`_thu_roi_duoi`) hỏi
        «prefix có sẵn không» TRƯỚC khi quyết định đi đường nào. Nếu ROI bỏ cuộc giữa chừng
        thì `_stages` sẽ gọi `get` như thường và sổ chỉ bị đếm đúng MỘT lần.

        Ô PENDING coi như KHÔNG CÓ — cùng hai lý do với `GeomCache.snapshot`: phép nhìn
        không được dựng cờ pending, mà ghép ROI lên prefix thiếu LaMa thì phải dựng. ROI
        bỏ cuộc, đi đường toàn khung; `get` phía sau vẫn trúng ô pending như thường.
        """
        k = _portrait_key(params, token)
        with self._lock:
            if self._cell_song() and not self._pending and self._key == k:
                return self._arr
            return None

    def nhin(self, params: RetouchParams,
             token: "TokenNgoai | None" = None) -> "tuple[np.ndarray | None, bool]":
        """
        `(mảng, pending)` nếu ô còn sống dưới ĐÚNG khoá — cho khung TƯƠNG TÁC (B1, 19/09, `Session.diem_neo_cho`).
        Khác `peek` ở một chỗ có chủ ý: ô pending ĐƯỢC nhận (chừng nào số-đời chưa đổi — `_cell_song`), vì khung
        tương tác là bản tạm tự khai, không bao giờ vào ô nào và không dựng cờ pending của lượt dựng. Không ghi sổ.
        """
        k = _portrait_key(params, token)
        with self._lock:
            if self._cell_song() and self._key == k:
                return self._arr, bool(self._pending)
            return None, False

    def nbytes(self) -> int:
        a = self._arr
        return int(a.nbytes) if a is not None else 0


# =================================================================================================
# ROI ĐUÔI CHO CỌ MASK ĐUÔI — R3 track C (thiết kế + prototype đo 06/08, bàn đo nháp không còn trong kho)
# =================================================================================================
# Nét cọ nhóm ĐUÔI (`sharpen`/`noise.grain`) sau R2 cho portrait HIT nhưng vẫn chạy lại TOÀN
# khung phần đuôi (~83 ms @1600 preset nặng, do3). Hai stage đó là phép điểm-theo-điểm + lân cận
# bán kính BIẾT TRƯỚC (sharpen ≤17 px hiệu dụng đo từ lề 32, do2), còn hiệu ứng của nét chỉ sống
# TRONG mask nét (localmask.blend) ⇒ chỉ cần render lại CỬA SỔ quanh các nét ĐÃ ĐỔI rồi ghép vào
# khung cũ của GeomCache: 83 → ~40 ms.
#
# VÌ SAO CÓ CỬA TẮT (`RETOUCH_NO_ROI_TAIL=1`): đo lan toả bit 06/08 — «0.0 tuyệt đối» KHÔNG chứng minh
# được bằng lập luận cho bất kỳ phép nào chạy trên MẢNH (họ caveat cv2.pow lệch 1 ULP theo bố cục
# mảng; nghi nhất: `np.power(…, FILM_TOE)` của wgt film, và mọi phép cv2 trên cửa sổ). Trùng bit
# của đường này là SỰ THẬT THỰC NGHIỆM trên bộ ảnh đã đo (prototype `do6_tail.py` lúc dựng:
# 1086/1086 khung), không phải bất biến theo cấu tạo — nên giữ một cửa tắt cho A/B đối chứng.
#
# BA ĐIỀU KIỆN KÍCH HOẠT (thiết kế §5) + MỘT ĐIỀU KIỆN THU HẸP của người dựng:
#   1. PortraitCache có sẵn prefix cho params mới (sau R2, nét đuôi cho HIT);
#   2. khoá GeomCache đang giữ so với khoá mới: khác nhau ĐÚNG Ở danh sách nét `local.strokes`
#      nhóm đuôi (thêm/bớt/sửa), mọi thành phần khác BẰNG (so trên khoá `_freeze`, không so
#      object);
#   3. mảnh = BĂNG TRỌN BỀ NGANG quanh hộp gộp các nét lệch, lề dọc 64 px (vì sao trọn bề
#      ngang: xem `_ROI_DUOI_LE`) — diện tích băng ≤ 50 % khung (hoà vốn đo ρ≈0,84, lấy 0,50
#      cho chắc);
#   4. (THU HẸP — chỗ thiết kế mở, người dựng chọn hẹp và ghi lý do) node 26–28 phải IM:
#      `reshape` identity, `liquify` không chạm, `background` không chạm. Giả-mã §5 chạy mảnh
#      trên `vao[y0:y1, x0:x1]` với `vao` là mảng portrait HIT — điều đó chỉ trùng bit khi mảng
#      portrait CHÍNH LÀ đầu vào của node 29, tức warp/đổi nền không đứng giữa. Khi chúng bật,
#      đầu-vào-node-29 là ảnh ĐÃ warp mà không ô nào giữ ⇒ muốn đúng phải chạy lại 26–28 toàn
#      khung — phần lợi teo lại và mã phình ra; ca đo chuẩn của do3 (83 ms) cũng không có warp.
#      Trượt bất kỳ điều kiện nào ⇒ trả None, rơi thẳng về đường toàn khung hôm nay.
#
# HAI CA PHẢI BỎ CUỘC DÙ CHỈ LỆCH NÉT ĐUÔI — đổi NGỮ NGHĨA mask là đổi TOÀN KHUNG, không có hộp:
#   · nhóm từ KHÔNG có mask (None ⇒ hiệu ứng toàn khung) sang CÓ mask, hoặc ngược lại — nét đầu
#     tiên vẽ vào nhóm / nét cuối cùng bị xoá;
#   · nhóm lật giữa «chỉ nét bớt» (ngoài nét = hiệu ứng đầy) và «có nét thêm» (ngoài nét = 0).
# Cả hai đều là một khung chậm ĐÚNG (miss oan), không bao giờ là khung sai — người rê cọ liên
# tiếp (nét dài thêm điểm) rơi vào ROI từ khung thứ hai của nét.
#
# GHÉP MẢNH — copy-on-write, tôn trọng bất biến «mảng đệm chỉ-đọc» của cả ba ô:
#   moi = np.array(old, copy=True); moi[ruột hộp] = manh[bỏ lề]; đưa `apply()` put vào GeomCache
#   (put tự khoá chỉ-đọc). `old`/`vao` tuyệt đối không mở writeable. Trường hạt trong mảnh là
#   LÁT CẮT của trường memo khung đầy (noise.add(cua_so=…)) — cấm sinh trường theo shape mảnh
#   (bẫy 43,8/255, luật §7.3). Sigma sharpen theo khổ KHUNG (sharpen.apply(kich_khung=…)).

#: Lề DỌC của băng quanh hộp nét, px. 64 = mức lề chroma đã đo cho dư (thiết kế §5: sharpen
#: ≤17 px hiệu dụng đo trùng từ lề 32; trường hạt memo cắt lát 0,000000 — lấy 64 cho cùng một
#: hằng với họ đo do2). KHÔNG hạ xuống 32 nếu không đo lại trọn bộ do6.
#:
#: NGANG thì KHÔNG cắt — mảnh là BĂNG TRỌN BỀ NGANG [wy0:wy1, 0:W], và đó là bài học ĐO ĐƯỢC
#: của chính do6 chứ không phải phòng xa: bản đầu cắt hộp cả hai chiều, và ở nét có hộp CHẠM
#: MÉP PHẢI khung (vị trí «nen», cả 12 ảnh × 2 khổ) ruột ghép lệch 7,6e-05/255 trên 411 px —
#: đuôi SIMD cuối MỖI HÀNG của mảnh hẹp rơi đúng vào ruột ghép khi hộp bị kẹp ở mép phải.
#: Băng trọn bề ngang cho mỗi hàng của mảnh ĐÚNG bề rộng và pha của hàng khung ⇒ mọi phép cv2
#: xử lý theo hàng ra y hệt; đo lại 5 vị trí (kể cả góc phải-dưới) + edge_mask cv2.pow masking
#: 25/50/100: 0,000000 tròn. Giá: diện tích băng ~2× hộp vuông — vẫn dưới trần 50 % ở nét cọ
#: thường, và 49 ms đuôi × ~0,35 vẫn lời to so với 83 ms.
_ROI_DUOI_LE = 64

#: Trần diện tích cửa sổ theo tỉ lệ khung — điều kiện 3.
_ROI_DUOI_TRAN = 0.50

#: BẬT MẶC ĐỊNH từ 08/08 (đủ hai điều kiện thiết kế §5): ① trùng bit 1086/1086 khung ma trận do6
#: (12 ảnh × 2 khổ × 5 vị trí × 4 kiểu nét + ca bẻ); ② khung rê cọ mask 50,3 → 22,9 ms (khung đầu
#: nét 94 ms không đổi — đúng ca lật-ngữ-nghĩa rơi về đường đầy). Tắt riêng: `RETOUCH_NO_ROI_TAIL=1`
#: (nếp họ `RETOUCH_NO_*`); `RETOUCH_NO_BRUSH_ROI=1` cũng tắt cả đường này.
_ROI_TAIL_ON = os.environ.get("RETOUCH_NO_ROI_TAIL") != "1"


def _roi_mask_cua_so(shape: "tuple[int, int]", strokes: "list[localmask.MaskStroke]",
                     win: "tuple[int, int, int, int]") -> "np.ndarray | None":
    """
    Mask một nhóm CẮT THEO CỬA SỔ `win = (y0, y1, x0, x1)` — trùng bit với
    `localmask.build(shape, strokes)[y0:y1, x0:x1]` mà không cấp phát mảng cỡ khung.

    Vì sao trùng bit theo cấu tạo: `build` chỉ `np.maximum` mask TỪNG NÉT (box-cục-bộ, cùng
    `healing._stroke_mask`) vào nền 0, rồi nhân `(1 − ers)` từng pixel. Mọi đóng góp vào một
    pixel trong cửa sổ đến từ nét có box CHỨA pixel đó — phần giao box∩cửa sổ giữ đủ. Hai chỗ
    ngữ nghĩa TOÀN CỤC phải giữ đúng theo build():
      · «có nét thêm hay không» quyết định nền là add hay ones — xét trên MỌI nét sống của cả
        khung, không phải phần giao cửa sổ;
      · build nhân `(1 − ers)` khi tồn tại nét bớt BẤT KỲ; trong cửa sổ không giao nét bớt thì
        ers = 0 và `x·(1−0) = x·1.0 = x` từng bit (IEEE) — nên bỏ phép nhân ở đây vẫn trùng.
    """
    if not strokes:
        return None
    y0, y1, x0, x1 = win
    hw = (y1 - y0, x1 - x0)
    add: "np.ndarray | None" = None
    ers: "np.ndarray | None" = None
    co_them = co_bot = False
    for s in strokes:
        got = healing._stroke_mask(shape, s)
        if got is None:
            continue
        m, box, _ = got
        if s.erase:
            co_bot = True
        else:
            co_them = True
        iy0, iy1 = max(box[0].start, y0), min(box[0].stop, y1)
        ix0, ix1 = max(box[1].start, x0), min(box[1].stop, x1)
        if iy1 <= iy0 or ix1 <= ix0:
            continue
        dst = (slice(iy0 - y0, iy1 - y0), slice(ix0 - x0, ix1 - x0))
        src = m[iy0 - box[0].start:iy1 - box[0].start, ix0 - box[1].start:ix1 - box[1].start]
        if s.erase:
            if ers is None:
                ers = np.zeros(hw, np.float32)
            np.maximum(ers[dst], src, out=ers[dst])
        else:
            if add is None:
                add = np.zeros(hw, np.float32)
            np.maximum(add[dst], src, out=add[dst])
    if not co_them and not co_bot:
        return None
    if co_them:
        base = add if add is not None else np.zeros(hw, np.float32)
    else:
        base = np.ones(hw, np.float32)
    if ers is not None:
        base = base * (1.0 - ers)
    return base


def _roi_duoi_manh(vao: np.ndarray, bgr: np.ndarray, params: RetouchParams, step,
                   win: "tuple[int, int, int, int]") -> np.ndarray:
    """
    Chạy ĐÚNG phần đuôi node 29 → 31 + blend master của `_after_portrait` trên MỘT cửa sổ —
    nguyên văn từng phép, chỉ khác chỗ lấy dữ liệu: mảnh của `vao`, mask cắt cửa sổ, trường hạt
    cắt lát, sigma theo khổ khung. Ai sửa khối tương ứng trong `_after_portrait` phải sửa ĐÔI.
    """
    y0, y1, x0, x1 = win
    H, W = int(vao.shape[0]), int(vao.shape[1])
    sub = np.ascontiguousarray(vao[y0:y1, x0:x1])

    # Bước hoàn thiện muộn (HM-RT-31/05) — CÙNG hàm của `_after_portrait`; phép từng pixel nên chạy trên
    # mảnh là đúng từng bit (điều kiện 4 đã bắt node 26–28 im, nên `vao` chính là đầu vào của nó).
    sub = _hoan_thien_muon(sub, params, step)

    if sharpen.touched(params.sharpen):
        step("sharpen")
        res = sharpen.apply(sub, params.sharpen, kich_khung=(H, W))
        sub = localmask.blend(sub, res, _roi_mask_cua_so(
            (H, W), localmask.strokes_for(params.local, "sharpen"), win))

    # Clip một lần duy nhất — cùng chỗ, cùng phép với `_after_portrait` (pmap chỉ chia luồng,
    # np.clip là phép từng-phần-tử nên giá trị không đổi theo cách chia).
    sub = np.clip(sub, 0.0, 1.0)

    if noise.adds(params.noise):
        step("grain")
        res = np.clip(noise.add(sub, params.noise, cua_so=(y0, x0, H, W), don_sac=bw.touched(params.bw)), 0.0, 1.0)
        sub = localmask.blend(sub, res, _roi_mask_cua_so(
            (H, W), localmask.strokes_for(params.local, "noise.grain"), win))

    amt = float(np.clip(params.master_amount, 0, 100)) / 100.0
    if amt < 1.0:
        # `to_float` là phép từng-pixel: đổi-rồi-cắt và cắt-rồi-đổi cho cùng giá trị.
        sub = to_float(np.ascontiguousarray(bgr[y0:y1, x0:x1])) * (1 - amt) + sub * amt
    return sub


def _local_chi_lech_net(lo, ln) -> bool:
    """Hai thành phần `local` (đông lạnh) của khoá `GeomCache` chỉ có thể lệch ở danh sách NÉT — điều kiện để đường
    ROI đuôi được thử.

    `_freeze(LocalParams)` là `(tuple_nét, tuple_lớp)` (HM-RT-08 thêm `layers`). Lớp chỉnh cục bộ chạy TRƯỚC điểm cắt
    ⇒ lệch lớp là PortraitCache trượt, đường này không cứu được: đòi mọi thành phần sau nét bằng nhau. Lược đồ
    LocalParams đổi (độ dài khác) ⇒ False (bỏ cuộc — đi đường toàn khung, đúng ảnh). Bản trước đòi `len == 1`: thêm
    `layers` mà không sửa ở đây là đường ROI TẮT VĨNH VIỄN với mọi công thức — ảnh vẫn đúng nên không test pixel nào
    đỏ, chỉ mất tăng tốc (`test_localadj.py` cửa 4b canh)."""
    return (isinstance(lo, tuple) and isinstance(ln, tuple) and len(lo) == len(ln) >= 1
            and len(lo) == len(dataclasses.fields(localmask.LocalParams)) and lo[1:] == ln[1:]
            and isinstance(lo[0], tuple) and isinstance(ln[0], tuple))


def _thu_roi_duoi(bgr: np.ndarray, params: RetouchParams, step,
                  geom_cache: "GeomCache", portrait_cache: "PortraitCache",
                  token: "TokenNgoai | None" = None) -> "np.ndarray | None":
    """
    Thử đường ROI đuôi cho khung này. Trả mảng pre-geometry HOÀN CHỈNH (đã ghép) hoặc None =
    «đi đường toàn khung như hôm nay». None là kết cục AN TOÀN duy nhất của mọi nhánh nghi ngờ.
    """
    if not _ROI_TAIL_ON or _BRUSH_ROI_OFF or not _LOCAL_TAIL_SPLIT_OK:
        return None
    # Điều kiện 4 (thu hẹp): node 26–28 phải im — xem khối đầu mục. CỘNG Ánh sáng 3D (vá ở HM-RT-05, đo
    # khi nối bước muộn vào đường này): `_anh_sang_3d` đứng ĐẦU `_after_portrait`, tức cũng nằm giữa ô chân dung
    # và node 29, nhưng điều kiện cũ (08/08) có trước ngày nối dây ánh sáng (05/09) nên không hỏi nó ⇒ băng ROI
    # mất phần chỉnh sáng. Đo mat_demo @900, «Làm dịu đèn» 60 + nét cọ Làm nét thứ hai: 17 581 px lệch, max
    # 11,6/255 so với khung đầy (`tests/test_bw.py::test_roi_duoi_bo_cuoc_khi_anh_sang_3d`). Bước hoàn thiện
    # muộn thì KHÔNG cần bỏ cuộc: `_roi_duoi_manh` chạy chính nó trên mảnh (phép từng pixel).
    if not reshape.is_identity(params.reshape) or liquify.touched(params.liquify) \
            or background.touched(params.background) or anh_sang_3d_bat(params):
        return None
    # HM-RT-20: giải chập RL lan ảnh hưởng ~16σ mỗi phía (`sharpen.RL_LE_SIGMA`) — lề băng `_ROI_DUOI_LE`
    # đo cho USM không đủ, và băng không mang `canh_goc`. Đi đường toàn khung.
    if sharpen.touched(params.sharpen) and sharpen.method_of(params.sharpen) == "rld":
        return None

    kold, old = geom_cache.snapshot()
    if old is None or kold is None:
        return None
    vao = portrait_cache.peek(params, token)              # điều kiện 1
    if vao is None or vao.shape != old.shape or bgr.shape[:2] != old.shape[:2]:
        return None

    # ── Điều kiện 2: khoá cũ vs khoá mới chỉ được lệch ở `local` ─────────────────────────────
    knew = GeomCache._key_of(params, token)
    if len(kold) != len(knew):
        return None
    # Chỉ số HỎI BẢN KHAI (`ten_thanh_phan`), không đếm tay: từ UNIFY PHA 4 khoá còn mang một
    # ô token mảng-ngoài ở đầu, và một phép đếm tay lệch đúng một ô là phép so dưới đây đọc
    # nhầm trường — tức HIT oan, đúng lớp bug mà pha này đóng nắp.
    ten = ten_thanh_phan(DOAN_GEOM)
    i_local = ten.index("local")
    for i in range(len(knew)):
        if i != i_local and kold[i] != knew[i]:
            return None
    lo, ln = kold[i_local], knew[i_local]
    if not _local_chi_lech_net(lo, ln):
        return None
    so, sn = lo[0], ln[0]

    # Chỉ số trường trong tuple nét đông lạnh — thứ tự `fields(MaskStroke)`, được
    # `_MASKSTROKE_SCHEMA_SEEN` ghim (`_LOCAL_TAIL_SPLIT_OK` đã kiểm ở cổng vào).
    msf = tuple(f.name for f in dataclasses.fields(localmask.MaskStroke))
    i_g, i_p, i_e, i_x = (msf.index(n) for n in ("group", "points", "enabled", "erase"))

    # Nét NGOÀI nhóm đuôi phải bằng nhau NGUYÊN TRẬT TỰ — lệch (kể cả chỉ đảo chỗ) là bỏ cuộc.
    if tuple(s for s in so if s[i_g] not in _TAIL_LOCAL_GROUPS) \
            != tuple(s for s in sn if s[i_g] not in _TAIL_LOCAL_GROUPS):
        return None

    H, W = old.shape[:2]
    hop: "list[tuple[slice, slice]]" = []
    from collections import Counter
    for g in _TAIL_LOCAL_GROUPS:
        og = [s for s in so if s[i_g] == g]
        ng = [s for s in sn if s[i_g] == g]
        co, cn = Counter(og), Counter(ng)
        if co == cn:
            continue
        # Stage tắt thì nét nhóm này vô hình — khoá lệch nhưng ảnh không đổi, không cần hộp.
        # Trạng thái touched/adds hai bên GIỐNG NHAU vì các nhóm ngoài `local` đã so bằng.
        if g == "sharpen":
            if not sharpen.touched(params.sharpen):
                continue
        elif not noise.adds(params.noise):
            continue

        # Nét SỐNG — đúng bộ lọc `strokes_for` (enabled + đủ một cặp toạ độ).
        def _song(frs):
            return [s for s in frs if s[i_e] and len(s[i_p]) >= 2]

        # Dựng mask từng nét sống để biết (a) nhóm có mask thật không, (b) có nét thêm không,
        # (c) hộp của nét. Tái tạo MaskStroke từ tuple đông lạnh — hợp lệ vì vân tay lược đồ.
        def _dung(frs):
            ra = []
            for fr in frs:
                st = localmask.MaskStroke(**dict(zip(msf, fr)))
                st.points = list(st.points)
                r = healing._stroke_mask((H, W), st)
                if r is not None:
                    ra.append((fr, r[1]))
            return ra
        do, dn = _dung(_song(og)), _dung(_song(ng))
        # Hai ca lật ngữ nghĩa toàn khung — xem khối đầu mục.
        if (len(do) == 0) != (len(dn) == 0):
            return None
        if any(not fr[i_x] for fr, _ in do) != any(not fr[i_x] for fr, _ in dn):
            return None

        bhop = {}
        for fr, b in do + dn:
            bhop.setdefault(fr, b)
        for fr in list((co - cn).elements()) + list((cn - co).elements()):
            b = bhop.get(fr)
            if b is not None:
                hop.append(b)

    if not hop:
        # Mọi nét lệch đều vô hình (stage tắt / nét tắt / mask suy biến): khung mới ĐÚNG BẰNG
        # khung cũ — sao chép để `put` khoá bản riêng dưới khoá mới, không đụng mảng cũ.
        return np.array(old, copy=True)

    ry0 = min(b[0].start for b in hop)
    ry1 = max(b[0].stop for b in hop)
    rx0 = min(b[1].start for b in hop)
    rx1 = max(b[1].stop for b in hop)
    # BĂNG TRỌN BỀ NGANG — lề chỉ nở theo chiều dọc, xem chú thích `_ROI_DUOI_LE`.
    wy0, wy1 = max(0, ry0 - _ROI_DUOI_LE), min(H, ry1 + _ROI_DUOI_LE)
    if (wy1 - wy0) * W > _ROI_DUOI_TRAN * H * W:                # điều kiện 3
        return None

    manh = _roi_duoi_manh(vao, bgr, params, step, (wy0, wy1, 0, W))
    moi = np.array(old, copy=True)                       # copy-on-write, ~4 ms @1600
    moi[ry0:ry1, rx0:rx1] = manh[ry0 - wy0:ry1 - wy0, rx0:rx1]
    return moi


def _crop_for(shape, face: landmarks.Face, t: EngineTuning, p: RetouchParams | None = None):
    """
    Hộp cắt quanh một khuôn mặt, đã kẹp vào biên ảnh.

    `p` là TUỲ CHỌN và chỉ được đọc MỘT bit: Neck Wrinkles có bật hay không. Khi bật, ĐÁY hộp
    nới xuống `t.fs_neck_pad` IPD dưới cằm (ba mép kia giữ nguyên `fs_crop_pad`) — ellipse cổ
    giải phẫu tắt ở 1.225 IPD dưới cằm nên pad 0.55 CẮT CỤT nửa dưới cổ (đo 31/07: delta dừng
    đúng đáy hộp, reach 0.54 IPD). Vì sao ĐỘNG chứ không nâng `fs_crop_pad` cố định: đo pad
    1.15 cố định làm render tổ hợp thường (neck TẮT) chậm thêm 18–31% — trả tiền cổ ở mọi ảnh
    kể cả ảnh không đụng tới cổ.

    HỢP ĐỒNG CACHE: hộp chỉ đổi ở RANH GIỚI neck 0↔>0, không đổi theo giá trị slider (chỉ đọc
    `> 0`), nên MaskCache khoá theo hộp vẫn sống trọn phiên kéo slider; qua ranh giới thì chấp
    nhận MỘT lần dựng lại cache — xem `Session._caches_for` và guard lệch-hộp trong `apply`.
    """
    h, w = shape
    x0, y0, x1, y1 = face.bbox(t.fs_crop_pad)
    if p is not None and float(p.wrinkle.neck) > 0.0:
        y1 = max(y1, int(np.ceil(float(face.oval[:, 1].max()) + t.fs_neck_pad * face.ipd)))
    return (slice(max(0, y0), min(h, y1)), slice(max(0, x0), min(w, x1)))


def _crop(img: np.ndarray, face: landmarks.Face, box):
    """
    Cắt ảnh VÀ dời toạ độ khuôn mặt theo.

    Quên dời toạ độ là lỗi im lặng tệ nhất ở đây: mask vẫn dựng được, vẫn có hình dạng khuôn
    mặt, nhưng nằm lệch — và trên ảnh cắt thì nó lệch đúng bằng gốc hộp cắt, tức hàng trăm
    pixel. Kết quả là làm mịn vào phông nền còn mặt thì không được đụng tới.
    """
    import dataclasses
    y, x = box
    off = np.array([x.start, y.start], np.float32)
    sub = np.ascontiguousarray(img[y, x])
    moved = dataclasses.replace(
        face,
        pts=face.pts - off,
        oval=face.oval - off,
        eye_l=face.eye_l - off,
        eye_r=face.eye_r - off,
        regions={k: v - off for k, v in face.regions.items()},
    )
    return sub, moved


# =================================================================================================
# Đường vào cho service
# =================================================================================================


def _load(path: str | Path, max_size: int | None = None,
          true_aspect: bool = False, giai_ma: str = "") -> tuple[np.ndarray, dict[str, Any]]:
    """
    Đọc ảnh, tôn trọng EXIF orientation, tuỳ chọn thu nhỏ.

    EXIF KHÔNG ĐƯỢC BỎ QUA: máy ảnh ghi ảnh dọc thành ảnh ngang kèm một cờ xoay. OpenCV không
    đọc cờ đó, nên mọi ảnh chân dung sẽ nằm ngang và face mesh sẽ không tìm thấy mặt nào.

    `true_aspect=True` chọn khổ thu nhỏ bằng `core.proxy_size` — hụt tối đa 1% cạnh dài để tỉ lệ
    khung KHỚP ảnh gốc (8192×5464 ra 898×599 thay vì 900×600 méo 0,049%). CHỈ bật cho ảnh nháp
    người dùng nhìn (`Session`). KHÔNG bật cho `faces_at`/`subject_at`: đổi khổ ảnh dò là đổi
    landmark, tức đổi ảnh xuất ra — đúng loại lệch câm mà bất biến đợt 5 cấm.
    """
    p = Path(path)
    # `cv2.IMREAD_COLOR` ĐÃ TỰ ÁP EXIF orientation — OpenCV làm việc đó từ 3.4.1, và cờ
    # `IMREAD_IGNORE_ORIENTATION` tồn tại chính là để TẮT hành vi mặc định đó.
    #
    # Nên KHÔNG được xoay thêm lần nữa. Bản đầu của hàm này đọc cờ EXIF rồi tự xoay, thành ra
    # ảnh bị xoay HAI LẦN: ảnh trên đĩa 8192x5464 (ngang, cờ 8) ra đúng 5464x8192 sau imdecode,
    # rồi bị xoay tiếp thành ngang. Triệu chứng không phải "ảnh nằm ngang" — face mesh vẫn tìm
    # thấy mặt — mà là `roll` đo được -90 độ ở CẢ BỐN ảnh, và từ đó mọi vùng giải phẫu lệch đi
    # một góc vuông. Một lỗi chỉ lộ ra khi nhìn số đo, không lộ ra khi nhìn ảnh.
    # `giai_ma` (HM-RT-33/KT-28): rỗng = đường cũ từng bit; khác rỗng CHỈ khi công thức ≥ 7 và nguồn
    # là RAW/TIFF/PNG (`giai_ma_sau.che_do_giai_ma`) — trả float32 không lượng tử 8-bit.
    raw = giai_ma_sau.doc(p, giai_ma) if giai_ma else imread(p, cv2.IMREAD_COLOR)
    if raw is None:
        raise FileNotFoundError(f"Không đọc được ảnh: {p}")

    try:
        from PIL import Image
        Image.MAX_IMAGE_PIXELS = None
        with Image.open(p) as im:
            orient = im.getexif().get(274, 1)      # chỉ để ghi vào meta, KHÔNG dùng để xoay
    except Exception:
        orient = 1

    full_h, full_w = raw.shape[:2]
    scale = 1.0
    if max_size and max(full_w, full_h) > max_size:
        if true_aspect:
            new_w, new_h = proxy_size(full_w, full_h, max_size)
            scale = max(new_w, new_h) / max(full_w, full_h)
        else:
            # Đường CŨ, giữ nguyên từng phép tính: `faces_at`/`subject_at`/export đi qua đây và
            # khổ của chúng không được đổi một pixel nào.
            scale = max_size / max(full_w, full_h)
            new_w, new_h = round(full_w * scale), round(full_h * scale)
        raw = cv2.resize(raw, (new_w, new_h), interpolation=cv2.INTER_AREA)

    # Đường sâu đã trả float32 mới tinh (không ai khác cầm) — `to_float` sẽ chép thêm một bản khổ đủ
    # (290 MB ở 24 MP) chỉ để ra đúng mảng ấy. Đường cũ (uint8) không đổi một phép.
    return (raw if raw.dtype == np.float32 else to_float(raw)), {
        "path": str(p), "name": p.name,
        "width": full_w, "height": full_h,
        "mp": round(full_w * full_h / 1e6, 1),
        "bytes": p.stat().st_size,
        "scale": scale, "orientation": orient,
    }


def _phai_sinh(nguon: "Session", max_size: int | None) -> "tuple[np.ndarray, dict[str, Any], np.ndarray | None]":
    """
    `(bgr, meta, src_alpha)` khổ `max_size` THU từ phiên `nguon` đang mở thay vì `_load` giải mã lại file (làn Z,
    25/09): ảnh Boss 44,8 MP → 991×661 giải mã 224 + resize 22 ms, thu từ bgr 1598×1066 ~1 ms. Khổ đích y hệt
    `_load(true_aspect)` (`proxy_size` trên khổ GỐC), `scale` tính lại cho khổ ấy (`analyze` dùng `ipd/scale`). Thu hai
    lần (gốc → nét → tạm) chứ không một ⇒ lệch bgr trung bình 0,71/255, max 25/255 — CHỈ cho phiên tương tác (khung
    tạm), không bao giờ khung chốt hay file xuất. Chỉ ĐỌC `nguon.bgr`/`src_alpha` (render không ghi hai mảng này;
    người gọi giữ ghim).
    """
    W, H = int(nguon.meta["width"]), int(nguon.meta["height"])
    nw, nh = proxy_size(W, H, int(max_size))      # ảnh ≤ khổ ⇒ nguyên khổ, scale 1 — y như `_load`
    thu = lambda a: cv2.resize(a, (nw, nh), interpolation=cv2.INTER_AREA)  # noqa: E731 — INTER_AREA như `_load`
    a = nguon.src_alpha
    return thu(nguon.bgr), {**nguon.meta, "scale": max(nw, nh) / max(W, H)}, None if a is None else thu(a)


# =================================================================================================
# Alpha NGUỒN — kênh trong suốt người dùng MANG ĐẾN, không phải kênh engine tách ra
# =================================================================================================
#
# `_load` cố ý đọc `IMREAD_COLOR` (xem docstring của nó) nên kênh alpha của PNG/WebP bị vứt ngay
# ở cửa — và pixel RGB "rác" nằm dưới vùng trong suốt hiện nguyên hình, trông như app tự chế một
# cái nền. KHÔNG sửa `_load`: mọi cache, mọi phép dò mặt, mọi bất biến trùng-bit đều đứng trên
# ảnh 3 kênh nó trả về. Thay vào đó alpha nguồn là một DỮ KIỆN PHỤ-THUỘC-ẢNH chảy song song
# (cùng lớp với `Session.bgr`), chỉ chạm vào ảnh ở đúng HAI mép:
#
#     preview   composite tấm caro SAU khi `apply()` render xong — xem `Session._render_locked`
#     export    GIAO vào `alpha_u8` của file PNG — xem khối alpha trong `render_file`
#
# Ảnh không mang alpha (JPG, PNG 3 kênh, RGBA đục 100%) trả `None` ở đây và TOÀN BỘ mã mới là
# không-làm-gì — đó là cách giữ bất biến A-1 «file xuất trùng bit bản cũ» mà không phải trả
# thêm một lần giải mã pixel nào: đuôi file lọc trước, header PIL (~0.1ms, cùng bậc `_icc_bytes`)
# lọc tiếp, chỉ ảnh THẬT SỰ có kênh A mới bị decode lần hai.

#: Chỉ hai định dạng này vừa mang được alpha vừa đi qua cửa cv2 của `core.imread` — HEIC đi
#: đường Pillow riêng và ảnh HEIC có alpha gần như không tồn tại ngoài đời, bỏ qua đợt này.
_ALPHA_EXTS = {".png", ".webp"}


def _header_co_alpha(p: Path) -> bool:
    """File CÓ KHAI kênh alpha không — đọc header, không giải mã pixel nên rẻ (~0.1ms)."""
    try:
        from PIL import Image
        Image.MAX_IMAGE_PIXELS = None
        with Image.open(str(p)) as im:
            # `transparency` bắt PNG palette + tRNS: header không khai band "A" nhưng
            # `cv2.IMREAD_UNCHANGED` vẫn nở nó ra 4 kênh (đã kiểm chứng thực nghiệm).
            return ("A" in im.getbands()) or ("transparency" in im.info)
    except Exception:
        return False


def _ap_orient(a: np.ndarray, o: int) -> np.ndarray:
    """
    Áp EXIF orientation `o` (tag 274, 8 ca) lên MỘT mảng — bản numpy của phép mà cv2 tự làm.

    Phải có vì hai cờ đọc của cv2 LỆCH NHAU: `IMREAD_COLOR` tự áp orientation (từ 3.4.1),
    còn `IMREAD_UNCHANGED` thì KHÔNG — đã kiểm chứng trên chính venv này với cả PNG lẫn WebP
    (o=6: COLOR trả (8,6), UNCHANGED trả (6,8)). Ảnh chính đi COLOR, alpha nguồn đi UNCHANGED,
    nên alpha phải được xoay TAY cho khớp — sai một ca là mặt nạ lệch 90° hoặc lật gương so
    với người, và không có gì ném ngoại lệ cả. Bảng 8 ca đối chiếu TRÙNG BIT với
    `PIL.ImageOps.exif_transpose` trong tests/test_png_alpha_nguon.py.
    """
    if o == 2:
        return np.fliplr(a)          # lật gương ngang
    if o == 3:
        return np.rot90(a, 2)        # xoay 180°
    if o == 4:
        return np.flipud(a)          # lật gương dọc
    if o == 5:
        return np.swapaxes(a, 0, 1)  # transpose — lật qua đường chéo chính
    if o == 6:
        return np.rot90(a, 3)        # xoay 90° theo chiều kim đồng hồ
    if o == 7:
        return np.rot90(np.swapaxes(a, 0, 1), 2)   # transverse — lật qua đường chéo phụ
    if o == 8:
        return np.rot90(a, 1)        # xoay 90° ngược chiều kim đồng hồ
    return a


def doc_alpha_nguon(path: str | Path, shape: tuple | None = None) -> "np.ndarray | None":
    """
    Kênh alpha NGUỒN của ảnh, float32 0..1 ở khổ `shape` (H, W); `None` nếu không có.

    «Không có» gồm cả ca RGBA-đục-100%: file khai kênh A nhưng mọi pixel đều đặc thì về ngữ
    nghĩa nó là một ảnh thường — xuất thêm kênh alpha toàn 255 chỉ làm file phình và phá bất
    biến A-1. `a.min()` trên ảnh 45MP là một lần quét rẻ, và chỉ trả cho ảnh đã lọt hai cổng
    đầu (đuôi file + header).
    """
    p = Path(path)
    if p.suffix.lower() not in _ALPHA_EXTS or not _header_co_alpha(p):
        return None
    # `core.imread` chứ không phải `cv2.imread`: đường Unicode + ICC→sRGB dùng chung; `_ve_srgb`
    # đã biết giữ nguyên kênh alpha của ảnh 4 kênh khi chuyển hồ sơ màu (core.py, khối ICC).
    rawu = imread(p, cv2.IMREAD_UNCHANGED)
    if rawu is None or rawu.ndim != 3 or rawu.shape[2] != 4:
        return None                  # header khai A nhưng decode không ra 4 kênh: coi như không có
    a = rawu[..., 3].astype(np.float32) / (65535.0 if rawu.dtype == np.uint16 else 255.0)
    if float(a.min()) >= 1.0 - 1e-6:
        return None                  # có kênh A nhưng đục hoàn toàn — xem docstring
    try:
        from PIL import Image
        with Image.open(str(p)) as im:
            o = int(im.getexif().get(274, 1))
    except Exception:
        o = 1
    a = np.ascontiguousarray(_ap_orient(a, o))     # rot90/fliplr trả VIEW — cv2.resize cần mảng đặc
    if shape is not None and a.shape[:2] != tuple(shape[:2]):
        # INTER_AREA khớp phép thu của `_load` — alpha và ảnh phải co cùng một kiểu lấy mẫu.
        a = cv2.resize(a, (int(shape[1]), int(shape[0])), interpolation=cv2.INTER_AREA)
    return np.ascontiguousarray(a)


#: Bộ tuning đã nạp, kèm mtime của file để biết khi nào phải đọc lại.
_TUNING_CACHE: "tuple[float, EngineTuning] | None" = None


def _crop_for_render(crop, skip_crop: bool):
    """
    `skip_crop` chỉ bỏ HỘP CẮT, không bỏ cả bước hình học.

    Xoay 90°, lật ngang, lật dọc và xoay tự do đều phải áp NGAY cả khi công cụ Crop đang mở —
    người dùng bấm "Rotate L" thì phải thấy ảnh xoay, rồi mới đặt khung cắt lên khung đã xoay đó.
    Đúng như Lightroom. `CropParams.rect` vốn được định nghĩa trong hệ toạ độ SAU khi xoay và
    lật, nên bỏ cả bước là bỏ luôn cái hệ quy chiếu mà `rect` dựa vào (vào tab Crop là mọi phép
    xoay/lật biến mất khỏi khung xem rồi hiện lại khi thoát ra).
    """
    if not skip_crop:
        return crop
    import copy
    c = copy.replace(crop, rect=[0.0, 0.0, 1.0, 1.0]) if hasattr(copy, "replace") else None
    if c is None:
        import dataclasses
        c = dataclasses.replace(crop, rect=[0.0, 0.0, 1.0, 1.0])
    return c


def _tuning() -> EngineTuning:
    """
    Bộ núm thuật toán đang dùng. CÙNG MỘT ĐỐI TƯỢNG cho tới khi file đổi.

    Bản trước gọi `EngineTuning.load()` mỗi lần, nên mỗi lần render trả về một đối tượng MỚI.
    Vô hại nếu chỉ xét giá trị — nhưng `blemish._detect_cached` khoá memo theo `id(t)`, và một
    id mới nghĩa là cache KHÔNG BAO GIỜ TRÚNG. Hệ quả: `detect()` chạy lại 45ms mỗi lần kéo
    slider, đúng thứ mà cache đó sinh ra để tránh. Và lỗi chỉ xuất hiện khi `config/tuning.json`
    TỒN TẠI — tức là chỉ trên máy đã từng mở Control Center, không thấy trên máy sạch.

    Theo dõi mtime để sửa núm trong Control Center vẫn có tác dụng ngay mà không phải khởi động lại.
    """
    global _TUNING_CACHE
    cfg = Path(__file__).resolve().parent.parent / "config" / "tuning.json"
    if not cfg.exists():
        return DEFAULT
    try:
        stamp = cfg.stat().st_mtime
    except OSError:
        return DEFAULT
    if _TUNING_CACHE is None or _TUNING_CACHE[0] != stamp:
        _TUNING_CACHE = (stamp, EngineTuning.load(cfg))
    return _TUNING_CACHE[1]


def analyze_file(path: str | Path) -> dict[str, Any]:
    """
    Nút "AI edit": đọc ảnh, đo, đề xuất bộ tham số.

    Toàn bộ phần đo đạc và chọn số nằm ở `auto.py`; hàm này chỉ lo đọc file và đóng gói JSON.

    Ngoài `suggested` như trước, nay trả thêm `subject`, `confidence` và `evidence` — chính
    các số đo đã dẫn tới nhóm chủ thể được chọn. UI cần chúng để trả lời được câu hỏi "vì sao
    nó đoán tôi là người lớn tuổi?", câu mà một classifier im lặng không trả lời được.
    """
    t0 = time.time()
    bgr, meta = _load(path, PREVIEW_MAX)
    t = _tuning()
    faces = landmarks.detect(bgr, oval_points=t.oval_points)

    if not faces:
        return {**meta, "faces": 0, "suggested": None,
                "note": "Không tìm thấy khuôn mặt — các bước chân dung sẽ bị bỏ qua."}

    f = faces[0]
    mc = masks.MaskCache(bgr, f, t)
    r = auto.analyze(bgr, f, mc, t)
    m = r["measurements"]

    return {
        **meta,
        "faces": len(faces),
        "ipd": round(f.ipd / max(meta["scale"], 1e-9), 1),
        "roll_deg": round(float(np.degrees(f.roll)), 1),
        "blemishes": {"total": m["spots"], "by_kind": m["spot_kinds"],
                      # Giữ lại khoá cũ cho UI, nhưng con số DÙNG ĐỂ QUYẾT ĐỊNH là
                      # `per_ipd2_skin`: `per_mp_skin` đổi theo độ phân giải ảnh phân tích
                      # (đo được 252 ở 1600px và 104 ở 2600px trên cùng một ảnh), nên nó chỉ
                      # dùng để hiển thị. Xem đầu `auto.py`.
                      "per_mp_skin": round(m["spot_per_mp_skin"], 1),
                      "per_ipd2_skin": round(m["spot_density"], 2)},
        "subject": r["subject"],
        "confidence": r["confidence"],
        "evidence": r["evidence"],
        "suggested": {"subject": r["subject"], "params": _as_dict(r["params"])},
        "ms": round((time.time() - t0) * 1000),
    }


def alpha_ghep_preview(path: str | Path, params: dict[str, Any], max_size: int = PREVIEW_MAX,
                       skip_crop: bool = False) -> tuple[bytes, dict[str, Any]]:
    """
    `POST /preview-alpha` (25/09) — hệ số ghép chủ thể của khung `/preview` CÙNG phiên (`path`, `max_size`), 8-bit
    một kênh, hàng từ trên xuống: `(bytes, meta{duoc, w, h, ms, lyDo?})`. Thân rỗng + `duoc: False` khi công thức
    ngoài hợp đồng tuyến tính hay mặt nạ còn lạnh — app khi ấy đi khung nét như trước. Xem `Session.alpha_ghep`.
    """
    t0 = time.perf_counter()
    p = RetouchParams.from_dict(params) if params else RetouchParams()
    if not background.ghep_tuyen_tinh(p.background):
        return b"", {"duoc": False, "lyDo": "ngoai-hop-dong", "ms": 0}
    s = session_for(path, max_size, **giai_ma_sau.kw(giai_ma_sau.che_do_giai_ma(path, p)))
    try:
        a = s.alpha_ghep(p, skip_crop)
    finally:
        # `session_for` GHIM phiên; chỉ `render()` tự nhả. Không nhả là phiên của mọi ảnh nền trắng bị ghim mãi — LRU
        # đuổi nhầm phiên khác, `release()`/trần RAM bỏ qua nó (soát 25/09). Cùng lệ các lối chỉ-đọc khác.
        s.unpin()
    ms = round((time.perf_counter() - t0) * 1000, 1)
    if a is None:
        return b"", {"duoc": False, "lyDo": "matte-lanh", "ms": ms}
    u8 = np.clip(a * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return np.ascontiguousarray(u8).tobytes(), {"duoc": True, "w": int(u8.shape[1]), "h": int(u8.shape[0]), "ms": ms}


#: VẾT TỪNG KHUNG (làn R, 26/09 sau 3.4 — feedback «~90 ms engine chưa giải thích»): `RETOUCH_VET_KHUNG=<file.jsonl>` ⇒ mỗi
#: lượt `/preview` ghi một dòng (ảnh · tầng · ms · bước · tách pha khung tạm · số lượt đang bay cùng lúc). Chỉ bàn đo native
#: bật (engine đóng gói lẫn engine kho đọc cùng biến); tắt (mặc định) ⇒ không một lời gọi thêm. `_DANG_BAY` đếm lượt
#: `render_preview` đang chạy (kể cả làm ấm) — tranh CPU/GIL của một khung chỉ đọc được khi biết lúc ấy còn ai chạy.
_VET_KHUNG = os.environ.get("RETOUCH_VET_KHUNG", "")
_VET_LOCK = threading.Lock()
_DANG_BAY = [0]
#: CHỜ HÀNG `core.POOL` (làn R2, 26/09 — chẩn đoán msCpu ≪ msRender của khung nét lúc luồng làm ấm chạy): chỉ khi bật vết,
#: `POOL.map` được bọc để cộng thời gian THẬT luồng request ngồi trong `map` (`msPool`) và số việc đang xếp hàng lúc vào
#: (`hangPool`, lớn nhất trong lượt). Hàng đợi FIFO chung ⇒ dải của khung đứng sau dải của luồng làm ấm. Tắt ⇒ không bọc.
_POOL_TLS = threading.local()
if _VET_KHUNG:
    from . import core as _core
    _map_goc = _core.POOL.map

    def _map_do(fn, *it, **kw):
        so = getattr(_POOL_TLS, "so", None)
        q = _core.POOL._work_queue.qsize()
        t = time.perf_counter()
        try:
            return list(_map_goc(fn, *it, **kw))    # mọi chỗ gọi đều `list(POOL.map(…))` — tiêu ngay ở đây, cùng ngoại lệ
        finally:
            if so is not None:
                so[0] += time.perf_counter() - t
                so[1] = max(so[1], q)
    _core.POOL.map = _map_do


def _cho_dung(f) -> str:
    """«tệp:hàm:dòng» của khung trong cùng + khung `retouch/` gần nhất + ba hàm engine NGOÀI CÙNG (ai gọi việc này — route
    `server/` hay luồng nền) cho vết mẫu ngăn xếp."""
    def ten(x) -> str:
        return f"{Path(x.f_code.co_filename).name}:{x.f_code.co_name}:{x.f_lineno}"

    def la_engine(x) -> bool:
        fn = x.f_code.co_filename
        return ("/retouch/" in fn or "/server/" in fn) and not fn.endswith("mmapalloc.py")
    trong = ten(f)
    g = f
    while g is not None and not la_engine(g):
        g = g.f_back
    ngoai, x = [], f
    while x is not None:
        if la_engine(x):
            ngoai.append(x.f_code.co_name)
        x = x.f_back
    s = trong if g is None or g is f else f"{trong} < {ten(g)}"
    return f"{s} « {'>'.join(reversed(ngoai[-3:]))}" if len(ngoai) > 1 else s


def _lay_mau(tid: int, dung: threading.Event, dem: dict) -> None:
    """MẪU NGĂN XẾP mỗi 4 ms suốt một lượt `/preview` khi bật vết (làn R2 — msCpu ≪ msRender mà không chờ hàng POOL): luồng
    request đứng Ở ĐÂU, và luồng làm ấm (nếu chạy) đang làm gì cùng lúc. Chỉ vết; mỗi mẫu cầm GIL một chút."""
    import sys
    while not dung.wait(0.004):
        fr = sys._current_frames()
        dem["_soMau"] = dem.get("_soMau", 0) + 1
        f = fr.get(tid)
        if f is not None:
            k = _cho_dung(f)
            dem[k] = dem.get(k, 0) + 1
        for t in threading.enumerate():
            g = fr.get(t.ident)
            if t.ident in (tid, threading.get_ident()) or g is None or t.name.startswith("px"):
                continue
            if Path(g.f_code.co_filename).name in ("threading.py", "queue.py", "selectors.py", "socket.py", "thread.py"):
                continue                               # luồng ngồi không (chờ việc/chờ mạng)
            k = f"[{t.name[:28]}] " + _cho_dung(g)
            dem[k] = dem.get(k, 0) + 1


def render_preview(path: str | Path, params: dict[str, Any], max_size: int = PREVIEW_MAX, **kw: Any
                   ) -> tuple[bytes, dict[str, Any]]:
    """Vỏ đếm lượt đang bay + vết từng khung quanh `_render_preview_mot` (thân + hợp đồng: docstring ở đó)."""
    with _VET_LOCK:
        _DANG_BAY[0] += 1
        khac = _DANG_BAY[0] - 1
    tu_am = len(_TU_AM)
    _cham_hoat_dong()                          # TAY-A11: mốc «rảnh» của lượt dọn ổn định
    mau: dict = {}
    if _VET_KHUNG:
        _POOL_TLS.so = [0.0, 0]
        dung_mau = threading.Event()
        cpu_tt = time.process_time()
        threading.Thread(target=_lay_mau, args=(threading.get_ident(), dung_mau, mau), daemon=True).start()
    try:
        jpg, meta = _render_preview_mot(path, params, max_size, **kw)
    finally:
        with _VET_LOCK:
            _DANG_BAY[0] -= 1
        if _VET_KHUNG:
            dung_mau.set()
    if _DO_BUOC:
        meta["dongThoi"] = khac
        meta["tuAm"] = tu_am
    if _VET_KHUNG:
        so_pool, _POOL_TLS.so = getattr(_POOL_TLS, "so", None) or [0.0, 0], None
        meta["msPool"], meta["hangPool"] = round(so_pool[0] * 1000.0, 1), int(so_pool[1])
        dong = {"t": round(time.time() * 1000), "anh": Path(str(path)).name, "maxSize": int(max_size),
                **{k: kw[k] for k in ("tuong_tac", "lam_am", "chot", "khong_dem", "hoi_lama") if kw.get(k)},
                **{k: meta[k] for k in ("ms", "tuongTac", "tuongTacLyDo", "buoc", "tachTam", "msRender", "msCpu", "msJpeg",
                                        "dongThoi", "tuAm", "lamAm", "coNeo", "cacheHit", "msPool", "hangPool") if k in meta}}
        # CPU CẢ TIẾN TRÌNH suốt lượt (mọi luồng, kể cả luồng C của onnxruntime/OpenCV mà mẫu Python không thấy).
        dong["msCpuTT"] = round((time.process_time() - cpu_tt) * 1000.0, 1)
        if float(meta.get("ms") or 0) >= 40:              # chỉ vào vết, không vào meta trả app
            dong["soMau"] = mau.pop("_soMau", 0)
            dong["mauNganXep"] = dict(sorted(mau.items(), key=lambda x: -x[1])[:10])
        try:
            with _VET_LOCK, open(_VET_KHUNG, "a", encoding="utf-8") as f:
                f.write(json.dumps(dong, ensure_ascii=False) + "\n")
        except OSError:
            pass                               # vết là thước đo — không bao giờ làm hỏng một khung
    return jpg, meta


def _render_preview_mot(path: str | Path, params: dict[str, Any],
                        max_size: int = PREVIEW_MAX,
                        skip_crop: bool = False,
                        chot: bool = False,
                        khong_dem: bool = False,
                        hoi_lama: bool = False,
                        tuong_tac: int = 0,
                        lam_am: bool = False,
                        the_he: int = 0) -> tuple[bytes, dict[str, Any]]:
    """
    Render ảnh proxy, trả JPEG bytes. Đường đi nóng nhất của app.

    `the_he=N > 0` (HM-KT-06) = số THẾ HỆ app gắn cho lượt này. Khung NÉT được ghi vào sổ
    `huy_preview` suốt lúc dựng; `POST /preview-huy {theHe ≥ N}` làm nó ném `Cancelled` ở ranh bước kế
    (xem `_moc_preview`). Khung tương tác / làm ấm không ghi sổ (khung tạm ~50 ms — không có gì để cắt).
    0 (app cũ) ⇒ không ghi sổ, đường dựng y như trước từng bit.

    `tuong_tac=K` (B1, 19/09) = khung KÉO của Da / Bóp mặt xin KHUNG TƯƠNG TÁC ở khổ K (khổ nét vẫn là `max_size`):
    có neo + phiên ấm thì trả khung tạm ở khổ K (meta `tuongTac` = cạnh dài thật), không thì khung nét như cũ
    (`tuongTac` = 0). Xem `render_tuong_tac`. `lam_am=True` = lượt LÀM ẤM lúc rảnh của app (route riêng
    `POST /lam-am-tuong-tac`) cho phiên tương tác khổ `max_size` (phiên nháp): dựng phiên, rồi làm ấm
    cả neo trước Da và neo chân dung của phiên nét khổ `tuong_tac` (vứt ảnh) để mask lười ở hai nhánh sẵn
    trước cú kéo đầu tiên — trả thân rỗng.

    `khong_dem=True` (CORE-01, 18/09) = khung PHỤ của app (ảnh «trước màu» B′ cho LUT kéo, ảnh Before):
    dựng KHÔNG đọc/ghi ba ô đệm khung K=1 của phiên — xem `Session.render`. Pixel không đổi một bit.

    `hoi_lama=True` (CORE-01, 18/09) = lượt app HỎI LẠI «LaMa xong chưa» với ĐÚNG công thức của khung đang
    hiện. Khung vẫn TRÚNG ô «đang treo» thì trả thân RỖNG + meta `khongDoi` — xem `_render_preview_than`.
    """
    t0 = time.time()
    if lam_am:
        max_size = _kho_ap_luc(int(max_size))            # ghế làm ấm cùng khổ với khung kéo (TAY-A12)
        if 0 < int(max_size) < int(tuong_tac):
            _KHO_TT[int(tuong_tac)] = int(max_size)
        return _lam_am_tuong_tac(path, params, max_size, tuong_tac, t0)
    tuong_tac = _kho_ap_luc(int(tuong_tac))
    _TT_TLS.ly_do = ""
    moi_mo = False                          # khung nét ĐẦU của ảnh vừa mở / vừa quay lại ⇒ mồi ghế (`_moi_ghe`)
    if not khong_dem and not hoi_lama:
        moi_mo = _ANH_NET[0] != str(path)
        _ANH_NET[0] = str(path)             # ảnh đang hiện — cửa «còn hiệu lực» của lượt tự làm ấm
    if 0 < int(tuong_tac) < int(max_size):
        _KHO_TT[int(max_size)] = int(tuong_tac)
    if moi_mo:
        # Ảnh QUAY LẠI (phiên nét còn trong sổ): mồi ghế NGAY, song song khung nét — đo native 26/09, kéo son ngay sau đổi
        # ảnh: mồi sau khung nét thì ghế chưa kịp có ở bước kéo đầu (~50 ms sau khi khung hiện). Ảnh mở lần đầu: sau khung.
        _moi_ghe(path, params, int(max_size), chi_phien_san=True)
    if tuong_tac > 0 and not khong_dem and not hoi_lama and not chot and tuong_tac < int(max_size):
        ra = _tuong_tac_jpeg(path, params, max_size, int(tuong_tac), skip_crop, t0)
        if ra is not None:
            return ra
    # `chot` = khung CHỐT (commit · mở ảnh · tự-chốt), không phải khung KÉO: hai trạm LaMa nền mở cổng
    # lặng 1,5 s ngay ở khung này — xem `retouch/nhip_keo.py`. Hạ cờ ở CUỐI hàm (try/finally bên dưới).
    nhip_keo.dat_chot(chot)
    try:
        # HM-KT-06: ghi sổ lượt đang tính CHỈ quanh khung nét — `_moc_preview` đọc cờ qua `_HUY_TLS`.
        with huy_preview.luot(int(the_he or 0)) as co_huy:
            _HUY_TLS.co = co_huy
            try:
                jpg, meta = _render_preview_than(path, params, max_size, skip_crop, t0,
                                                 khong_dem=khong_dem, hoi_lama=hoi_lama)
            finally:
                _HUY_TLS.co = None
        if moi_mo and int(meta.get("faces") or 0) > 0:
            _moi_ghe(path, params, int(max_size))
        if not khong_dem and not hoi_lama and float(meta.get("kepMoi") or 0.0) >= _KEP_TRAN_APP:
            _am_mau(path, params, int(max_size))
        if tuong_tac > 0:
            meta["tuongTac"] = 0            # đã xin khung tương tác nhưng đi khung NÉT — app tự biết khung này là thật
            meta["tuongTacLyDo"] = (getattr(_TT_TLS, "ly_do", "") or
                                    ("chot" if chot else "phu" if (khong_dem or hoi_lama) else
                                     "kho" if tuong_tac >= int(max_size) else "?"))
        if chot and meta.get("lamaPending"):
            # Khung CHỐT TRÚNG ô đệm «đang treo» (buông tay mà không nhích thêm sau một khung «đanh lại» `chot=False`
            # cùng công thức): wrinkle/blemish đi đường TRÚNG, không ai gọi `moc_lang` ⇒ cổng lặng vẫn đóng theo dấu
            # của khung kéo trước, LaMa về muộn thêm ≤ 1,5 s — mất đúng cái R5 giành được. Mở cổng ở ĐÂY, sau lượt
            # render (chỉ cầm khoá TRẠM, không cầm khoá ô nào — đúng chiều khoá ô → trạm).
            moc = time.monotonic() - wrinkle._LAMA_NEN_YEN_S
            for tram in (wrinkle._TRAM, blemish._TRAM):
                with tram.lock:
                    tram.doi_ts = min(tram.doi_ts, moc)
        return jpg, meta
    finally:
        nhip_keo.dat_chot(False)


#: TAY-A12 (26/09, «xem trước thích nghi cho máy ít RAM»): máy ĐANG áp lực bộ nhớ (đo — `server/ap_luc_ram.py`) ⇒ khổ khung
#: TẠM nhỏ lại (bậc 1 ×0,75 · bậc 2 ×0,6, chẵn, sàn `_KHO_TT_SAN`): ghế tương tác ít byte hơn (0,56×/0,36× điểm ảnh) và
#: mỗi khung kéo rẻ hơn. Khung NÉT (buông/dừng tay/mở ảnh) và bản xuất KHÔNG đổi một pixel. Áp ở CẢ hai cửa (khung kéo và
#: lượt làm ấm) ⇒ ghế làm ấm luôn trùng khổ khung kéo; bậc đổi giữa phiên ⇒ ghế cũ bị đuổi theo trần một ghế như đổi ảnh.
_KHO_TT_SAN = 480


def _kho_ap_luc(kho: int) -> int:
    m = ap_luc_ram.muc() if kho > 0 else 0
    if m <= 0:
        return kho
    return max(min(kho, _KHO_TT_SAN), int(round(kho * (0.75 if m == 1 else 0.6) / 2)) * 2)


def _tuong_tac_jpeg(path: str | Path, params: dict[str, Any], max_size: int, kho: int, skip_crop: bool,
                    t0: float) -> "tuple[bytes, dict[str, Any]] | None":
    """Vỏ `/preview` của khung tương tác: dựng (`render_tuong_tac`) + JPEG + meta. None ⇒ người gọi đi khung nét."""
    t0_pc = time.perf_counter()
    p = RetouchParams.from_dict(params) if params else RetouchParams()
    if _DO_BUOC:
        _BUOC_TLS.so = []
    t_r0 = time.perf_counter()
    c_r0 = time.thread_time()
    try:
        ra = render_tuong_tac(path, p, max_size, kho, skip_crop)
    finally:
        so_buoc = getattr(_BUOC_TLS, "so", None)
        _BUOC_TLS.so = None
    if ra is None:
        return None
    khung, s_tt, treo = ra
    t_r1 = time.perf_counter()
    c_r1 = time.thread_time()
    jpg = s_tt.ma_jpeg(khung)
    t_r2 = time.perf_counter()
    do_buoc: dict[str, Any] = {}
    if _DO_BUOC:
        tach = getattr(_TT_TLS, "tach", None) or {}
        do_buoc = {"buoc": _gom_buoc(so_buoc or [], t_r0, t_r1),
                   "msRender": round((t_r1 - t_r0) * 1000.0, 1),
                   # CPU của CHÍNH luồng request suốt lượt dựng (làn R 26/09 sau 3.4): ≈ msRender ⇒ khung tự làm việc ấy;
                   # ≪ msRender ⇒ khung đứng CHỜ (khoá, GIL, nhân bị chiếm) — tách «việc» khỏi «tranh» trong vết native.
                   "msCpu": round((c_r1 - c_r0) * 1000.0, 1),
                   "msJpeg": round((t_r2 - t_r1) * 1000.0, 1),
                   # Tách pha khung tạm (ms): trước lượt dựng (params) · phiên · neo (trong đó chờ khoá phiên nét) ·
                   # dựng (trong đó chờ khoá phiên tạm) — «engine» của biên nhận native bóc ra đúng chỗ.
                   "tachTam": {"truoc": round((t_r0 - t0_pc) * 1000.0, 1),
                               **{k: round(v * 1000.0, 1) for k, v in tach.items()}}}
    # Meta của một khung TẠM: KHÔNG khai `lamaPending` (khung tạm không mở/nuôi vòng đuổi LaMa — neo pending chỉ ghi ở
    # `tuongTacTreo` cho người đọc biên lai), KHÔNG khai `kep`/`kepMoi` (lớp LUT không bao giờ lấy khung tạm làm nền),
    # `cacheHit` false (không ô nào được hỏi). `tuongTac` = cạnh dài THẬT — app dựa vào nó để biết khung này là tạm.
    return jpg, {**s_tt.meta, "ms": round((time.time() - t0) * 1000),
                 "faces": len(s_tt.faces), "cached": True, "cropSkipped": bool(skip_crop),
                 "matte": "off", "draft": True, "lamaPending": False, "lamaMoc": int(wrinkle.lama_moc()),
                 "khongDoi": False, "tuongTac": int(max(khung.shape[:2])), "tuongTacTreo": bool(treo),
                 "cacheHit": False, "portraitHit": False, "geomHit": False, "evictions": 0,
                 "bytesHeld": int(frame_cache_bytes()), **do_buoc}


def _lam_am_tuong_tac(path: str | Path, params: dict[str, Any], kho: int, kho_net: int,
                      t0: float, con_hieu_luc: "Callable[[], bool] | None" = None) -> tuple[bytes, dict[str, Any]]:
    """Lượt làm ấm lúc rảnh của tầng tương tác — xem `render_preview(lam_am=True)`. Thân rỗng, meta ngắn."""
    p = RetouchParams.from_dict(params) if params else RetouchParams()
    kw = giai_ma_sau.kw(giai_ma_sau.che_do_giai_ma(path, p))
    # PHÁI SINH từ phiên nét đang mở (làn Z, 25/09): không giải mã lại file, không chạy lại faceparse/segment/model mi —
    # ảnh Boss, lượt làm ấm đầu của ảnh 3,3 → 0,9 s (`Session._gieo_tu`). Ghim phiên nét suốt lúc dựng (luồng này đọc
    # bgr/memo của nó). Chưa có phiên nét ⇒ giải mã như cũ.
    s_net = _phien_neu_co(path, kho_net, False, **kw) if kho_net and kho_net > kho else None
    try:
        # `dang_am=True`: phiên được đánh dấu «đang ấm» dưới CÙNG khoá với lúc công bố (rà soát cuối 3.2 — trước đó có một
        # khe giữa hai lần lấy khoá mà khung kéo thấy phiên chưa đánh dấu và đứng chờ khoá lượt làm ấm).
        s = session_for(path, kho, draft=True, tuong_tac=True, nguon=s_net, dang_am=True,
                        con_hieu_luc=con_hieu_luc, **kw)  # trần RIÊNG
    finally:
        if s_net is not None:
            s_net.unpin()
    try:
        s.unpin()
        thu = None
        if kho_net and kho_net > kho:
            # A matching PortraitCache skips Skin entirely. Warm its lazy masks as well as the tail;
            # otherwise the first visible Skin frame still pays that work (21/09: +16–22 ms).
            render_tuong_tac(path, p, int(kho_net), int(kho), truoc_da=True, lam_am=True)
            thu = render_tuong_tac(path, p, int(kho_net), int(kho), lam_am=True)
        if thu is None:
            s.lam_am_tuong_tac(p)
    finally:
        with _SESSION_LOCK:
            s.dang_am -= 1
    return b"", {"lamAm": True, "coNeo": thu is not None, "faces": len(s.faces),
                 "ms": round((time.time() - t0) * 1000)}


#: THƯỚC ĐO TỪNG BƯỚC của MỘT khung xem trước (CORE-01, 18/09) — `RETOUCH_DO_BUOC=1`, chỉ người lái
#: `chay-do-hieusuat.mjs` bật. Biên lai 1.9 chỉ có MỘT con số cho khung chốt (350 ms) và khung ghép LaMa
#: (289 ms); muốn rút khung ghép thì phải biết 289 ms ấy nằm ở bước nào. `step()` của `apply` vốn đã đánh
#: dấu ranh giới từng bước cho đường xuất — ở đây chỉ cắm một đồng hồ vào đúng cái móc ấy. TẮT (mặc định):
#: `progress=None`, `apply` đi y như cũ; đồng hồ không đổi pixel nào ở cả hai chế độ.
_DO_BUOC = os.environ.get("RETOUCH_DO_BUOC", "") == "1"
_BUOC_TLS = threading.local()


def _ghi_buoc(ten: str) -> None:
    so = getattr(_BUOC_TLS, "so", None)
    if so is not None:
        so.append((str(ten), time.perf_counter()))


#: Cờ huỷ (`huy_preview.Co`) của lượt `/preview` đang dựng trong LUỒNG này (HM-KT-06). `render_preview` đặt
#: quanh khung nét, `_render_locked` đọc qua `_moc_preview`. Thread-local cùng lý do `_KEP_TLS`:
#: ThreadingHTTPServer một luồng mỗi request, hai khung (B′ + chốt) có thể cùng đang dựng.
_HUY_TLS = threading.local()

#: LÝ DO khung tương tác rơi về khung nét (feedback sau 3.0 §1): `render_tuong_tac` trả None ở năm cửa khác nhau mà
#: biên lai cũ chỉ thấy `tuongTac: 0` — không phân biệt thiếu phiên / thiếu neo / neo LaMa hết hạn. Ghi vào đây,
#: `render_preview` chép sang meta `tuongTacLyDo`. Thread-local vì mỗi request một luồng.
_TT_TLS = threading.local()


def _roi_tt(ly_do: str) -> None:
    _TT_TLS.ly_do = ly_do


def _moc_preview():
    """
    `progress` cho `apply()` trên đường XEM TRƯỚC — hợp nhất thước từng bước (`_ghi_buoc`) và ĐIỂM HUỶ HM-KT-06.

    Không có cờ huỷ (app cũ không gửi `theHe`; lượt ngoài `render_preview`) ⇒ trả ĐÚNG giá trị cũ
    `_ghi_buoc if _DO_BUOC else None` — `apply` đi y như trước, không thêm một lời gọi nào.

    Có cờ ⇒ ranh bước là điểm dừng: cờ bật thì ném `Cancelled` (cùng ngoại lệ của đường xuất, EN-06). CHỈ LẦN ĐẦU
    mỗi tên bước trong lượt là điểm dừng: các tick LẶP cùng tên nằm GIỮA một vòng (mỗi Ô LaMa của «heal», mỗi mặt của
    «restore» — `_moc_apply` dùng chúng cho nút Huỷ của lô xuất) không phải ranh bước theo nghĩa HM-KT-06, và cắt giữa
    vòng là thứ phép thử trùng bit (`tests/test_preview_huy.py`) KHÔNG phủ (cần model AI). Ranh đầu tiên của mỗi bước
    thì phủ đủ: ô đệm khung (Geom/Portrait) chỉ `put` SAU khi đoạn của nó tính xong, memo phiên (`OMemoPhien`) cũng
    vậy, `MaskCache` dựng lười trọn trong một thuộc tính — nên dừng ở ranh bước không để lại ô ghi dở.
    """
    co = getattr(_HUY_TLS, "co", None)
    if co is None:
        return _ghi_buoc if _DO_BUOC else None
    da_qua: set[str] = set()

    def _buoc(ten: str) -> None:
        if _DO_BUOC:
            _ghi_buoc(ten)
        if ten in da_qua:
            return
        da_qua.add(ten)
        if co.huy:
            raise Cancelled(f"xem trước huỷ ở ranh «{ten}» (thế hệ {co.the_he})")
    return _buoc


def _gom_buoc(so: "list[tuple[str, float]]", t_dau: float, t_cuoi: float) -> dict[str, float]:
    """Dấu mốc → ms từng bước: quãng từ mốc k tới mốc k+1 thuộc bước k (mốc cuối → hết render); quãng trước
    mốc đầu là `dau` (nhận phiên + tra ô đệm). Tên lặp (tick LaMa của heal/restore, ba nhánh grain) CỘNG DỒN."""
    ra: dict[str, float] = {}
    moc = [("dau", t_dau)] + list(so) + [("", t_cuoi)]
    for (ten, a), (_, b) in zip(moc[:-1], moc[1:]):
        ra[ten] = ra.get(ten, 0.0) + (b - a) * 1000.0
    return {k: round(v, 1) for k, v in ra.items() if v >= 0.05}


#: Sổ «kẹp do công thức màu gây ra» của lượt dựng đang chạy — `apply()` ghi, `_render_preview_than`
#: đọc. THREAD-LOCAL chứ không phải biến module: ThreadingHTTPServer dựng một luồng mỗi request và
#: khung B′ có thể bay song song khung chốt, nên một ô dùng chung là hai lượt ghi đè nhau.
_KEP_TLS = threading.local()


def _mat_kep(khung: np.ndarray) -> np.ndarray:
    """Mặt nạ pixel ĐÃ CHẠM TRẦN (≥ 0,98 ở kênh bất kỳ), lưới thưa 1/4 mỗi chiều.

    Lấy mẫu chứ không quét đủ vì thứ cần là một TỈ LỆ: ở 1600 px quét đủ tốn ~3 ms mỗi khung
    (≈1,2 % khung chốt 244 ms) còn lưới thưa tốn ~0,2 ms, và sai số lấy mẫu trên một tỉ lệ cỡ
    phần trăm là dưới một phần nghìn."""
    return khung[::4, ::4].max(axis=2) >= 0.98


def _ti_le_kep(khung: np.ndarray) -> float:
    """Tỉ lệ kẹp TUYỆT ĐỐI của một khung. Khai ra `meta.kep` để chẩn đoán — KHÔNG phải cái luật
    đủ-điều-kiện của lớp LUT đọc (xem `_ti_le_kep_moi` để biết vì sao)."""
    return round(float(_mat_kep(khung).mean()), 5)


def _ti_le_kep_moi(truoc_mau: np.ndarray, sau_mau: np.ndarray) -> float:
    """
    Tỉ lệ pixel mà BƯỚC MÀU vừa đẩy chạm trần — kẹp ở khung sau NHƯNG CHƯA kẹp ở khung trước.

    ĐÂY mới là con số lớp LUT kéo cần (`lutKeo.KEP_TRAN`), và lý do là cơ chế chứ không phải sở
    thích. Lớp LUT dựng khung tạm bằng `After_cũ + hệ_số·(f_mới(B′) − f_cũ(B′))`:

      · pixel CHÁY SẴN TỪ MÁY ẢNH (nền trời trắng, áo trắng) — B′ đã là 1,0 ở đấy, nên đường LUT
        lẫn đường khung nét đều tính từ CÙNG một giá trị 1,0 và ra gần như nhau. Không mất gì.
      · pixel do CHÍNH CÔNG THỨC đẩy lên trần — B′ còn 0,6 mà `After_cũ` đã bị xén về 1,0. Đường
        LUT cộng Δf vào cái đã xén, đường khung nét tính lại từ 0,6: hai đường rẽ hẳn nhau.

    Đếm TUYỆT ĐỐI thì gộp cả hai loại, và loại thứ nhất áp đảo — đo 18/09 trên công thức Boss đã
    lưu, 1600 px, tám ảnh thật:

        ảnh                        kẹp NGUỒN   kẹp tuyệt đối   kẹp DO CÔNG THỨC
        BCPP_03062026_L3_8          12,91 %        0,52 %           0,23 %
        BCPP_09072026_L1_12         34,88 %        0,62 %           0,14 %
        demo_train_1                35,63 %        3,62 %           0,13 %   ← trần 1 % chặn OAN
        Test Image00008             34,74 %        2,03 %           0,90 %   ← chặn OAN
        Test Image00010             20,30 %        1,10 %           0,40 %   ← chặn OAN

    Ba trên tám ảnh bị cửa tuyệt đối tắt đường LUT trong khi phần kẹp do công thức gây ra chỉ
    0,13–0,90 % — tức mất tốc độ mà chẳng bảo vệ gì. Cùng bảng ấy, cú kéo DUY NHẤT mắt thấy sai
    (`exposure +2,0 → 0,0`, TB 12,97 · p99 32,2 trong vùng kẹp) ra 2,16 % do công thức, còn hai
    cú không phân biệt được bằng mắt ra 0,35 % và 0,10 %. Trần 1 % tách đúng ba ca ấy.

    KHÔNG dùng hiệu số vô hướng `kẹp(sau) − kẹp(trước)`: cùng bảng trên, công thức Boss kéo nền
    ra khỏi trần nên hiệu số nằm ở −12 % … −34 %, tức phải có tới 12–34 % khung cháy MỚI thì hiệu
    số mới chạm 1 % — gấp sáu lần ngưỡng mắt thấy. Phép so TỪNG PIXEL không có lỗ ấy.

    Hai vế phải cùng khổ: cả hai đo TRƯỚC bước hình học, nên khớp theo dựng.
    """
    a, b = _mat_kep(sau_mau), _mat_kep(truoc_mau)
    if a.shape != b.shape:                     # không bao giờ xảy ra trên đường thật — phòng thủ
        return round(float(a.mean()), 5)
    return round(float((a & ~b).mean()), 5)


def _render_preview_than(path: str | Path, params: dict[str, Any], max_size: int, skip_crop: bool,
                         t0: float, khong_dem: bool = False,
                         hoi_lama: bool = False) -> tuple[bytes, dict[str, Any]]:
    # Params DỰNG TRƯỚC khi nhận phiên: `from_dict` ném (request hỏng) SAU khi `session_for`
    # đã cấp ghim là một ghim không bao giờ được `render()` trả — vô hại về RAM (xem `_pins`)
    # nhưng làm phiên đó mất lượt `release` chủ động oan. Đảo thứ tự thì không có ghim nào
    # sống qua một request chết non.
    p = RetouchParams.from_dict(params) if params else RetouchParams()
    s = session_for(path, max_size, **giai_ma_sau.kw(giai_ma_sau.che_do_giai_ma(path, p)))
    reshape.LAST_GUARD.clear()
    # Cờ LaMa-nền là THREAD-LOCAL (render chạy trọn trong luồng request này) — hạ trước,
    # đọc sau render, cùng nhịp với LAST_GUARD ngay trên.
    wrinkle.clear_lama_pending()
    # ── KHUNG NÀY CÓ MẶT NẠ TÓC HAY KHÔNG — ĐỌC TRƯỚC KHI RENDER ────────────────────────────
    # Đọc TRƯỚC vì con số này tả CHÍNH tấm ảnh sắp trả về. Đọc sau thì một lượt `/matte` chạy
    # song song vừa xong sẽ làm ta khai "hot" cho một khung đã render xong mà không có mặt nạ —
    # app tin lời khai đó, không xin render lại, và người dùng ngồi nhìn tấm ảnh chưa đổi nền.
    #
    #   off   bộ tham số này không cần mặt nạ tóc (không đổi nền, không làm mờ phông)
    #   hot   cần, và engine đã có sẵn — khung trả về là khung ĐÚNG
    #   cold  cần, nhưng engine chưa có. `Session.render` KHÔNG tự dựng (xem `subject_alpha`),
    #         nên khung này giữ nguyên phông cũ. App phải gọi `/matte` rồi xin render lại.
    matte = ("off" if not background.needs_matte(p.background)
             else ("hot" if matte_ready(path) else "cold"))
    hits0, geom0, evict0 = s._portrait.hits, s._geom.hits, _EVICTIONS
    # SỐ-ĐỜI LaMa đọc TRƯỚC khi dựng (CORE-01): app đưa đúng số này cho `GET /lama-wait`. Đọc SAU thì một
    # worker về GIỮA lúc dựng đã tăng số rồi — app ngủ chờ một lần tăng không bao giờ tới trong khi memo đã có.
    # Đọc trước thì ca ấy `cho_lama_moc` thấy số đã vượt và trả NGAY. (≤ con dấu ô: `apply` đọc sau dòng này.)
    moc0 = wrinkle.lama_moc()
    if _DO_BUOC:
        _BUOC_TLS.so = []
    t_r0 = time.perf_counter()
    c_r0 = time.thread_time()
    try:
        khung = s.render(p, skip_crop=skip_crop, khong_dem=khong_dem)
    finally:
        so_buoc = getattr(_BUOC_TLS, "so", None)
        _BUOC_TLS.so = None
    t_r1 = time.perf_counter()
    c_r1 = time.thread_time()
    # ── KẸP DO CÔNG THỨC MÀU: GIỮ LẠI THEO CÔNG THỨC, ĐỂ LƯỢT TRÚNG Ô ĐỆM KHÔNG KHAI BỪA ───
    # Trúng `GeomCache`/`PortraitCache` thì bước màu KHÔNG chạy, nên `apply` không đo được gì và
    # để lại `None`. Khai 0 ở đấy là nói dối theo hướng NGUY HIỂM: khung cháy do công thức vẫn
    # được đường LUT nhận. Mà trúng ô chân dung nghĩa là khoá `DOAN_PORTRAIT` trùng, tức công
    # thức màu Y NGUYÊN — nên con số đo lần trước của CHÍNH khoá ấy còn đúng từng phần trăm.
    # (Trúng ô Geom cũng vậy: khoá `DOAN_GEOM` chứa cả nhóm màu nên trùng nó là trùng cả cái này.)
    # Sổ K≤4 theo phiên: một ảnh đang mở hiếm khi đảo qua lại quá vài công thức màu.
    kep_moi = getattr(_KEP_TLS, "moi", None)
    kep_khoa = khoa_doan(DOAN_PORTRAIT, p)
    if kep_moi is None:
        kep_moi = s._kep_mau.get(kep_khoa)
    else:
        if len(s._kep_mau) >= 4:
            s._kep_mau.pop(next(iter(s._kep_mau)))
        s._kep_mau[kep_khoa] = kep_moi
    # LƯỢT HỎI-LẠI TRÚNG Ô «ĐANG TREO» ⇒ KHÔNG GỬI ẢNH (CORE-01). `geomHit` + `lamaPending` = khung này lấy
    # NGUYÊN mảng của ô Geom mà khung trước đã `put` dưới cùng khoá + cùng số-đời; app chỉ bật `hoi_lama` khi
    # chữ ký (công thức · khổ · skipCrop) trùng khung ĐANG HIỆN ⇒ pixel trùng từng byte. Bản 1.9 vẫn mã hoá
    # JPEG rồi app đổi `afterUrl` + decode lại cho đúng ảnh cũ — hai lượt như thế trong mỗi cú buông tay.
    khong_doi = bool(hoi_lama and not khong_dem and wrinkle.lama_pending() and s._geom.hits > geom0)
    jpg = b"" if khong_doi else s.ma_jpeg(khung)
    t_r2 = time.perf_counter()
    do_buoc: dict[str, Any] = {}
    if _DO_BUOC:
        do_buoc = {"buoc": _gom_buoc(so_buoc or [], t_r0, t_r1),
                   "msRender": round((t_r1 - t_r0) * 1000.0, 1),
                   # CPU của CHÍNH luồng request suốt lượt dựng (làn R 26/09 sau 3.4): ≈ msRender ⇒ khung tự làm việc ấy;
                   # ≪ msRender ⇒ khung đứng CHỜ (khoá, GIL, nhân bị chiếm) — tách «việc» khỏi «tranh» trong vết native.
                   "msCpu": round((c_r1 - c_r0) * 1000.0, 1),
                   "msJpeg": round((t_r2 - t_r1) * 1000.0, 1)}
    # HÀNG RÀO TÔ-PÔ ĐÃ CO BAO NHIÊU — phải nói ra. Giảm hiệu ứng của người dùng rồi im lặng là
    # kiểu lỗi tệ nhất: họ kéo hết cỡ, thấy yếu, và không có cách nào biết vì sao.
    #
    # BA CON SỐ ĐỆM ĐI CÙNG, và chúng ở đây vì cùng một lý do: **vực tốc độ sống được là vì
    # không ai nhìn thấy nó.** Một cú kéo mà `evictions` tăng ở mọi khung là LRU đang đá phiên
    # ra rồi dựng lại (3,4–4,7 giây một lượt ở khổ nét), và trước hôm nay không có cách nào biết
    # điều đó ngoài "app tự nhiên chậm". `cacheHit` false suốt một cú kéo Reshape nghĩa là khoá
    # đang bẩn oan — cũng không có cách nào biết. Nay cả ba nằm trong `X-Retouch-Meta`.
    return jpg, {**s.meta, "ms": round((time.time() - t0) * 1000),
                 "faces": len(s.faces), "cached": True, "cropSkipped": bool(skip_crop),
                 "matte": matte, "draft": False,
                 # C (09/08): khung này là bản TẦN-SỐ, ô LaMa đang tính ở luồng nền — hợp
                 # đồng với app: thấy true thì xin lại CÙNG params sau ~400 ms (trần ~30 s).
                 # UNIFY PHA 2: khung pending NAY VÀO đệm (nhãn pending + số-đời, xem khối
                 # Ô PENDING trong `GeomCache`); lượt poll trúng ô pending thì chính `get`
                 # dựng lại cờ này, còn khung có LaMa tự tới vì worker ghi memo xong làm
                 # số-đời tăng → ô pending trượt → lượt poll kế dựng bản đầy.
                 "lamaPending": wrinkle.lama_pending(),
                 # CORE-01 (18/09): số-đời LaMa TRƯỚC khi dựng khung này — app đưa cho `GET /lama-wait` để
                 # được ĐÁNH THỨC khi trạm nền xong, thay vì hỏi lại mỗi 400 ms. `khongDoi` = thân rỗng,
                 # khung đang hiện vẫn đúng từng byte (chỉ có ở lượt `hoi_lama` trúng ô đang treo).
                 "lamaMoc": int(moc0), "khongDoi": khong_doi, **do_buoc,
                 # KẸP (CORE-01 · R2, 18/09; sửa thước đo 18/09 tối). Hai con số, một để QUYẾT và một
                 # để ĐỌC — đừng hoán vai:
                 #   `kepMoi` — tỉ lệ pixel BƯỚC MÀU vừa đẩy chạm trần. ĐÂY là cái luật đủ-điều-kiện
                 #              của lớp LUT đọc (`lutKeo.KEP_TRAN`); vì sao không phải cái kia, và bảng
                 #              số tám ảnh thật, nằm ở `_ti_le_kep_moi`. `None` (vắng mặt) = lượt trúng
                 #              ô đệm mà phiên cũng chưa có số cũ ⇒ app giữ nguyên hành vi trước đó.
                 #   `kep`    — tỉ lệ kẹp tuyệt đối, CHỈ để chẩn đoán/đối chiếu.
                 # Khung tương tác (khung tạm, `_tuong_tac_jpeg`) không khai: nó không bao giờ là nền của lớp LUT.
                 **({} if khong_doi else {
                     "kep": _ti_le_kep(khung),
                     **({} if kep_moi is None else {"kepMoi": float(kep_moi)}),
                 }),
                 # `cacheHit` = khung này KHÔNG phải tính lại chuỗi chân dung, dù nhờ ô nào.
                 # Hai ô lồng nhau nên phải khai riêng: một cú kéo Crop trúng `geomHit` và
                 # KHÔNG bao giờ chạm ô chân dung (nó dừng sớm hơn), còn một cú kéo Reshape
                 # trật `geomHit` rồi trúng `portraitHit`. Gộp một cờ là đọc nhầm cả hai.
                 "cacheHit": bool(s._portrait.hits > hits0 or s._geom.hits > geom0),
                 "portraitHit": bool(s._portrait.hits > hits0),
                 "geomHit": bool(s._geom.hits > geom0),
                 "evictions": int(_EVICTIONS - evict0),
                 "bytesHeld": int(frame_cache_bytes()),
                 **dict(reshape.LAST_GUARD)}


# =================================================================================================
# LỚP ĐIỂM ĐIỀU KHIỂN CỦA OVERLAY — PHẢI LÀ CHÍNH TẬP ENGINE ĐANG CẦM
# =================================================================================================
#
# BỆNH ĐÃ ĐO ĐƯỢC (trước bản sửa): lớp này tự dựng `f.oval[::3] + f.pts[::12]` = 87 điểm
# và một vòng neo 32 góc, trong khi engine THẬT đã chạy
# `anatomy.build()` với 28 điểm mặt + 20 neo. Overlay vẽ một BẢN SAO ĐÃ CHẾT của đường cũ:
#
#   · số điểm sai gấp 3 (87 vs 28), số neo sai 32 vs 20;
#   · điểm viền lấy thẳng từ vòng oval THÔ — thứ `keyframe.py` đã ra luật CẤM hiển thị. Đo trên
#     9 ảnh: 19.1–57.4% số điểm viền nằm THỤT VÀO TRONG mép da thật, sâu nhất 0.501·IPD;
#   · điểm trong mặt lấy thưa theo CHỈ SỐ MẢNG (`pts[::12]`). Thứ tự id của MediaPipe không sắp
#     theo không gian, nên vẽ ra là một đám chấm nhảy cóc — Đại ca nhìn ảnh chụp màn hình và mô
#     tả đúng như vậy: "các point bên trong nhìn nó rãi rác, ko theo quy tắc nào cả".
#
# Mục đích khai của lớp này là "cho thấy engine ĐANG dùng gì, không phải engine LẼ RA nên dùng
# gì". Nó đang làm ĐÚNG ĐIỀU NGƯỢC LẠI, và một lớp chẩn đoán vẽ sai còn tệ hơn không có lớp nào.
#
# NGOẠI LỆ DUY NHẤT — TOẠ ĐỘ ĐIỂM VIỀN. Điểm viền được vẽ tại vị trí ĐÃ CHIẾU lên
# `contour.face_boundary` (cùng nguồn với `key_frame.ring`), không phải toạ độ mesh thô. Đây là
# luật của `keyframe.py` và nó thắng quy tắc "vẽ đúng cái engine cầm", vì hai lý do:
#   · vẽ vòng oval thô lên màn hình là lỗi đã bị báo hai lần, cấm từ 30/07;
#   · nếu overlay vẽ thô còn `key_frame.ring` vẽ đã chiếu thì hai lớp lệch nhau ngay trên màn
#     hình, và người dùng không có cách nào biết lớp nào nói thật.
# Payload NÓI RA việc này: `ctrl.outline_projected` = số điểm đã dời, `ctrl.outline_raw_gap_ipd`
# = khoảng dời lớn nhất — tức chính khoảng mà tập điểm MLS của engine đang hụt so với mép da.
# Con số đó là bằng chứng cho việc sửa engine (anatomy), không phải thứ để giấu đi.
#
# 31/07: vòng sửa đó ĐÃ chạy — `anatomy.build` nhận `boundary_xy` và tự chiếu neo viền
# (`_outline_projection`), đo được gap 0.36–0.48 IPD → 0.000 trên 5 ảnh demo. Từ đây
# `outline_raw_gap_ipd` ≈ 0 là TRẠNG THÁI ĐÚNG; nó nhích lên lại nghĩa là contour của overlay
# và contour engine nhận đã tách nguồn — đúng thứ phải truy ngay.

#: Trần điểm điều khiển. LẤY THẲNG TỪ `reshape`, không chép số: chép là cách hai con số bắt đầu
#: trôi khỏi nhau mà không ai thấy.
_OVERLAY_BUDGET: int = getattr(reshape, "_ANATOMY_BUDGET", 149)

#: Ngưỡng "điểm này CÓ dịch chuyển", đơn vị IPD. 1e-4·IPD ở IPD 300 px là 0.03 px — dưới mọi
#: mức nhìn thấy được, nên nó chỉ lọc số 0 của dấu phẩy động chứ không cắt hiệu ứng thật nào.
_MOVED_EPS_IPD: float = 1e-4

_REGION_OF: dict[int, str] = {}


def _landmark_regions() -> dict[int, str]:
    """
    landmark id → TÊN VÙNG GIẢI PHẪU. Dựng một lần, dùng lại.

    VÌ SAO CẦN: Đại ca nhìn overlay và phải ĐỌC RA QUY TẮC — điểm nào đang nằm ở đường hàm,
    điểm nào ở gò má, điểm nào ở sống mũi. Trước đây payload chỉ có toạ độ trần, nên dù có vẽ
    đúng tập điểm thì trên màn hình vẫn là một đám chấm không tên.

    BA LỚP, ưu tiên từ CHI TIẾT tới THÔ, và không lớp nào là bảng chép tay:
      1. `anatomy.OVAL_SEG_L` — 36 đỉnh viền mặt chia thành 7 đoạn cung CÓ TÊN GIẢI PHẪU
         (thái dương, cung gò má, má giữa, góc hàm, hàm trước, cạnh cằm, trán bên). Đây chính
         là bảng mà nhóm slider viền mặt cắt cung theo, nên nhãn khớp đúng thứ engine bóp.
      2. `anatomy.CONTOURS` — 9 đường giải phẫu trong mặt (hai đường hàm, cằm, trán, hai gò má,
         hai thái dương, sống mũi).
      3. `faceregions.REGIONS` (nhóm `bo_phan`) — mắt, mày, mống, môi, mũi.
      4. `anatomy.SPEC` — điểm nào không có trong ba bảng trên thì lấy nhóm của SLIDER SỞ HỮU
         nó, chọn slider có tập `moving_landmarks` NHỎ NHẤT (cụ thể nhất), hoà thì theo tên đã
         sắp. Đo trên preset xấu nhất (126 landmark): ba lớp đầu phủ 118, lớp này phủ nốt 8 —
         205/425 (má giữa), 129/358 (chân cánh mũi), 247/467 (hốc mắt ngoài), 3/248 (gốc mũi).
    Còn lại ghi "khac" chứ KHÔNG đoán.

    Mọi lớp đều SINH TỪ BẢNG ENGINE, không có bảng chép tay nào — thêm slider mới hay đổi cung
    thì nhãn tự đi theo, không có đường nào để nó trôi thành sai mà vẫn im lặng.
    """
    if _REGION_OF:
        return _REGION_OF
    n = len(anatomy.OVAL_ORDER)
    for seg, (a, b) in anatomy.OVAL_SEG_L.items():
        for k in range(a, b + 1):
            i = int(anatomy.OVAL_ORDER[k % n])
            _REGION_OF.setdefault(i, f"oval_{seg}_l")
            _REGION_OF.setdefault(int(anatomy.MIRROR[i]), f"oval_{seg}_r")
    for name, ids in anatomy.CONTOURS.items():
        for i in ids:
            _REGION_OF.setdefault(int(i), name)
    for name, reg in faceregions.REGIONS.items():
        for i in getattr(reg, "ids", ()):
            _REGION_OF.setdefault(int(i), name)
    _SIDE = {"subject_left": "_l", "subject_right": "_r"}
    for key in sorted(anatomy.SPEC, key=lambda k: (len(anatomy.SPEC[k].moving_landmarks), k)):
        sp = anatomy.SPEC[key]
        for i in sp.moving_landmarks:
            _REGION_OF.setdefault(int(i), sp.group + _SIDE.get(sp.side, ""))
    return _REGION_OF


def _control_layer(f, rp, proj: dict[int, np.ndarray] | None,
                   boundary_xy: np.ndarray | None = None) -> dict[str, Any]:
    """
    Tập điểm điều khiển THẬT của engine cho một khuôn mặt, đã phân loại và dán nhãn.

    Trả toạ độ PIXEL của ảnh nguồn (người gọi lo `nrm`). Ba tập:
        moving   điểm engine ĐANG dời (|đích − nguồn| > `_MOVED_EPS_IPD`·IPD)
        support  điểm trong tập điều khiển nhưng đứng yên — chúng GIAM biến dạng lại
        anchors  vòng neo `anatomy.ring_uv()`, đúng `anatomy.RING_N` neo

    VÌ SAO `moving` ĐO BẰNG DỊCH CHUYỂN THẬT chứ không bằng bán kính slider: bản trước duyệt
    `reshape.SLIDERS` (40 khoá) và bật sáng theo `d < spec["radius"]`. Hai lỗi trong một dòng —
    (a) `SLIDERS` thiếu 8 khoá mà `anatomy.SPEC` có (brow_tilt_l/r, eye_tilt_l/r, face_size,
    feature_spacing, mouth_corner_lift, symmetrize), nên kéo 8 thanh đó thì overlay KHÔNG sáng
    điểm nào; (b) "trong bán kính" không phải "bị dời" — slider `mode="contour"` chỉ bóp một
    DẢI dọc `spine`, hẹp hơn hẳn hình tròn. Ở đây hỏi thẳng `anatomy.build()`: điểm nào có
    đích khác nguồn thì điểm đó đang bị dời, không suy diễn.

    `proj` = bản đồ {landmark id viền → toạ độ đã chiếu lên `face_boundary`}; None nghĩa là
    contour hỏng và điểm viền đành vẽ ở toạ độ mesh thô (đường lùi, xem docstring khối trên).
    """
    act = {k: float(getattr(rp, k, 0.0) or 0.0) for k in anatomy.SPEC}
    # CHÍNH lời gọi của `reshape.control_points` → `anatomy.build` (focus/exclude/sticky đều
    # mặc định ở đường production hiện tại). `control_set` chạy lại để lấy VAI TRÒ và danh sách
    # id — `build` trả toạ độ nhưng nuốt mất chúng.
    # `boundary_xy` đi cùng: từ 31/07 engine tự chiếu neo viền lên `face_boundary`
    # (`anatomy._outline_projection`), overlay phải gọi giống hệt — không thì lớp chẩn đoán vẽ
    # một tập điểm khác tập engine đang dùng, đúng lỗi mà khối chú thích trên cấm.
    cs = anatomy.control_set(act, budget=_OVERLAY_BUDGET)
    src, dst = anatomy.build(f, rp, budget=_OVERLAY_BUDGET, boundary_xy=boundary_xy)
    src = np.asarray(src, np.float64).reshape(-1, 2)
    dst = np.asarray(dst, np.float64).reshape(-1, 2)

    # THỨ TỰ CỦA `build`: [landmark] + [điểm sinh thêm] + [điểm dày theo cung] + [vòng neo].
    n_ring = int(cs["ring"])
    n_idx, n_syn = len(cs["idx"]), len(cs["synth"])
    face_src, face_dst = src[:len(src) - n_ring], dst[:len(dst) - n_ring]
    ring_xy = src[len(src) - n_ring:]
    n_dense = max(len(face_src) - n_idx - n_syn, 0)

    reg = _landmark_regions()
    ids = [int(i) for i in cs["idx"]] + [-1] * (n_syn + n_dense)
    roles = ([anatomy.ROLE_NAME[r] for r in cs["role"]]
             + ["synth"] * n_syn + ["dense"] * n_dense)
    regions = ([reg.get(int(i), "khac") for i in cs["idx"]]
               # điểm sinh thêm không phải landmark, nhưng nó TREO vào một landmark gốc —
               # lấy vùng của gốc đó thì nhãn vẫn đọc được (vùng dưới cằm).
               + [reg.get(int(a), "khac") for a, _du, _dv in cs["synth"]]
               + ["contour_dense"] * n_dense)

    # ── DỜI ĐIỂM VIỀN VỀ MÉP DA THẬT ───────────────────────────────────────────────────────
    xy = face_src.copy()
    n_proj, gap = 0, 0.0
    if proj:
        for k, i in enumerate(ids):
            q = proj.get(i)
            if q is None:
                continue
            gap = max(gap, float(np.linalg.norm(np.asarray(q, np.float64) - xy[k])))
            xy[k] = q
            n_proj += 1

    ipd = max(float(f.ipd), 1.0)
    moved = (np.linalg.norm(face_dst - face_src, axis=1) / ipd) > _MOVED_EPS_IPD
    mv = np.nonzero(moved)[0]
    sp = np.nonzero(~moved)[0]

    return {
        "moving": xy[mv], "support": xy[sp], "anchors": ring_xy,
        "moving_ids": [ids[k] for k in mv], "support_ids": [ids[k] for k in sp],
        "moving_roles": [roles[k] for k in mv], "support_roles": [roles[k] for k in sp],
        "moving_regions": [regions[k] for k in mv], "support_regions": [regions[k] for k in sp],
        "ctrl": {
            "source": "anatomy",
            "budget": int(_OVERLAY_BUDGET),
            "n_landmark": int(n_idx), "n_synth": int(n_syn), "n_dense": int(n_dense),
            "n_face": int(len(face_src)), "n_anchor": int(n_ring),
            "ring_r_ipd": round(float(anatomy.RING_R), 3),
            "thinned": bool(cs["thinned"]),
            "sliders": list(cs["sliders"]),
            "outline_projected": int(n_proj),
            "outline_raw_gap_ipd": round(gap / ipd, 4),
        },
    }


def render_output_size(path: str | Path, params: dict[str, Any],
                       long_edge: int | None = None) -> dict[str, Any]:
    """
    Khổ file XUẤT (w, h) cho bộ (ảnh, crop, maxLongEdge) — nguồn thật cho `POST /render-size`,
    để app thôi tự đoán khổ khung sau crop.

    Ba tầng, nói thật về độ chính xác qua khoá `exact`:
      · không crop → đọc header (PIL, không giải mã pixel) + tráo w/h theo EXIF — đúng từng px;
      · crop/góc/phối cảnh THUẦN SỐ HỌC → `geometry.output_size` ở khổ gốc — đúng từng px
        (docstring hàm đó ghi rõ điều kiện làm-tròn-đúng-thứ-tự đã giữ);
      · crop BÁM MẶT (eye_alignment/subject_locate) → cần anchor, mà anchor cần pixel: dùng
        anchor của phiên preview đang nóng, tính ở khổ gốc — góc không phụ thuộc thang đo,
        chỉ còn jitter dò mặt giữa hai độ phân giải: đo được lệch 4–5 px trên khung 8192
        (~0,06%), khai `exact=false`. Không giải mã 45 MP chỉ để trả một cặp số.
    """
    p = RetouchParams.from_dict(params) if params else RetouchParams()
    from PIL import Image
    with Image.open(path) as im:
        w, h = im.size
        orient = im.getexif().get(274, 1)
    if orient in (5, 6, 7, 8):
        w, h = h, w

    exact = True
    if not geometry.is_identity(p.crop):
        if p.crop.eye_alignment or p.crop.subject_locate:
            # Tính THẲNG ở khổ gốc với anchor của phiên preview: góc nghiêng (thứ
            # eye_alignment cần) không phụ thuộc thang đo, còn subject_locate chỉ DỜI hộp
            # chứ gần như không đổi bề rộng (±1 px — docstring `output_size`). Bản đầu tính
            # ở khổ preview rồi phóng lên: sai số làm tròn bị nhân ×5, đo được lệch 7 px.
            s = session_for(path, PREVIEW_MAX, **giai_ma_sau.kw(giai_ma_sau.che_do_giai_ma(path, p)))
            try:
                w, h = geometry.output_size((h, w), p.crop, s.anchor)
            finally:
                s.unpin()        # đường này KHÔNG render — tự trả ghim, xem `_pins`
            exact = False
        else:
            w, h = geometry.output_size((h, w), p.crop, None)

    if long_edge and max(w, h) > long_edge:
        # ĐÚNG phép làm tròn của `_fit_export` — hai con số phải ra từ một công thức.
        k = long_edge / max(w, h)
        w, h = max(1, round(w * k)), max(1, round(h * k))
    return {"width": int(w), "height": int(h), "exact": bool(exact)}


def landmark_overlay(path: str | Path, params: dict[str, Any],
                     max_size: int = PREVIEW_MAX) -> dict[str, Any]:
    """
    Hình học khuôn mặt để UI VẼ ĐÈ lên ảnh xem trước.

    VÌ SAO CÓ HÀM NÀY: trước đây engine chỉ trả về ẢNH. Người dùng không có cách nào biết máy đã
    bắt đúng khuôn mặt hay chưa — họ chỉ đoán qua kết quả bóp, và khi bóp ra kết quả lạ thì không
    phân biệt được "dò sai mặt" với "dò đúng nhưng bóp sai". Hai nguyên nhân đó cần hai cách chữa
    hoàn toàn khác nhau, nên không phân biệt được là mò trong bóng tối.

    TOẠ ĐỘ TRẢ VỀ ĐÃ CHUẨN HOÁ 0..1 THEO ẢNH ĐÃ RENDER, không phải theo ảnh gốc. Hai lý do:
      · UI hiển thị ảnh ở khổ bất kỳ tuỳ khung cửa sổ và mức zoom — số 0..1 dùng được ở mọi khổ.
      · Ảnh xem trước có thể đã bị CẮT và XOAY (`geometry` chạy cuối `apply`), trong khi landmark
        đo trên ảnh CHƯA cắt. Không đưa qua `geometry.point_matrix()` thì hễ người dùng xoay vài
        độ là toàn bộ khung mặt trượt khỏi mặt — và cái đó trông y hệt "AI dò sai".

    `regions` là các vùng giải phẫu ĐANG CÓ. `slider_points` là tập điểm điều khiển mà TỪNG slider
    thật sự chạm tới — thứ này để người dùng chạm vào thanh nào thì thấy sáng đúng vùng thanh đó
    sẽ bóp. Nó cũng phơi bày trực tiếp một lỗi đã đo được: nhiều slider có RẤT ÍT hoặc KHÔNG có
    điểm nào trong vùng của mình.
    """
    s = session_for(path, max_size, **giai_ma_sau.kw(giai_ma_sau.che_do_giai_ma(path, params)))
    try:
        p = RetouchParams.from_dict(params) if params else RetouchParams()

        h, w = s.bgr.shape[:2]
        m = geometry.point_matrix((h, w), p.crop, s.anchor)
        # `output_size_exact`, KHÔNG phải `output_size`: đây là MẪU SỐ chuẩn hoá, không phải một
        # dòng chữ trên màn hình. Bản rẻ không nhận `anchor` và đo được lệch 5.8% khi bật
        # `eye_alignment` — trên preview 1400px là khung mặt trượt 77 pixel.
        ow, oh = geometry.output_size_exact((h, w), p.crop, s.anchor)

        def nrm(xy: np.ndarray) -> list[list[float]]:
            a = np.asarray(xy, np.float64).reshape(-1, 2)
            v = np.concatenate([a, np.ones((len(a), 1))], axis=1) @ m.T
            return [[round(float(x) / max(ow, 1), 5), round(float(y) / max(oh, 1), 5)]
                    for x, y in v[:, :2]]

        faces = []
        contour_sets = []
        for face_i, f in enumerate(s.faces):
            # VÙNG ẢNH HƯỞNG THẬT, lấy từ `anatomy.SPEC` — KHÔNG phải vòng tròn của bảng `SLIDERS` cũ.
            #
            # Bản trước vẽ một đường tròn bán kính `spec["radius"]` quanh `slider_center`. Sau khi
            # engine chuyển sang `anatomy`, hình đó thành ra NÓI DỐI: `radius` trong `SliderSpec` chỉ
            # là "bán kính danh nghĩa (tài liệu + dự phòng)", còn slider viền mặt chạy `mode="contour"`
            # với một DẢI dọc `spine` sâu `depth`, hẹp hơn hẳn. Người dùng nhìn vòng tròn phủ cả tai,
            # tóc và bàn tay rồi kết luận engine đang bóp vào đó — trong khi engine không hề.
            #
            # Một lớp chẩn đoán vẽ sai còn tệ hơn không có lớp nào: nó gửi người sửa đi tìm ở sai chỗ.
            per_slider: dict[str, Any] = {}
            for key, spec in anatomy.SPEC.items():
                try:
                    wt, mv = anatomy.field(f, key, 100.0)
                except Exception:
                    continue
                mv = np.asarray(mv, np.float32).reshape(-1, 2)
                wt = np.asarray(wt, np.float32).reshape(-1)
                if len(mv) == 0:
                    per_slider[key] = {"center": [0.5, 0.5], "radius": 0.0,
                                       "points": [], "count": 0, "mode": spec.mode}
                    continue
                # Tâm = trọng tâm CÓ TRỌNG SỐ của các điểm thật sự bị dời. Với dải contour thì nó
                # nằm trên đường hàm, không phải giữa một hình tròn tưởng tượng.
                ws = float(wt.sum())
                c = (mv * wt[:, None]).sum(0) / ws if ws > 1e-9 else mv.mean(0)
                per_slider[key] = {
                    "center": nrm(c.reshape(1, 2))[0],
                    # Bán kính chỉ còn để vẽ một gợi ý mờ; hình chính là CÁC ĐIỂM.
                    "radius": round(float(spec.depth) * f.ipd / max(ow, 1), 5),
                    "points": nrm(mv[wt > 0.05]),
                    "count": int((wt > 0.05).sum()),
                    "mode": spec.mode,
                    "side": spec.side,
                    "region": spec.semantic_region,
                }

            # ── CONTOUR THEO BỘ PHẬN, lấy từ bảng giải phẫu ────────────────────────────────
            # `face.regions` chỉ có 6 nhóm (2 mắt, 2 mày, môi, mũi) — thiếu đúng những nhóm mà
            # nhóm slider viền mặt cần: hàm, cằm, trán, gò má, thái dương. Không vẽ được chúng
            # thì người dùng không có cách nào thấy engine hiểu đường hàm nằm ở đâu.
            contours = {k: nrm(f.pts[v]) for k, v in anatomy.CONTOURS.items()}

            # Khung mặt skin-aware dùng đúng nguồn production của Reshape. Contour được đo trên
            # mảnh cắt (để dùng lại MaskCache), rồi cộng offset về ảnh đầy đủ trước cùng phép biến
            # đổi crop/rotate mà landmark đi qua.
            # ══════════════════════════════════════════════════════════════════════════════════
            # BA KHỐI `try` RIÊNG, VÀ ĐÓ LÀ QUYẾT ĐỊNH ĐÃ TRẢ GIÁ
            # ══════════════════════════════════════════════════════════════════════════════════
            # Bản trước bọc TẤT CẢ trong MỘT `try` với `except → contour_sets.append(None)`. Hệ quả:
            # một lỗi trong phần PHÁI SINH (keyframe.outline_ring, faceregions.payload/region_polygon)
            # xoá sạch luôn phần LÕI trong cùng một response — `face_boundary`, `visible_skin`,
            # `estimated_full`, `hairline` biến mất cùng lúc, và tín hiệu duy nhất là `contours[i] =
            # null`: không log, không tên lỗi, không phân biệt được "máy thiếu model" với "một hàm
            # mới có bug".
            #
            # VÌ SAO ĐIỀU ĐÓ NGUY HIỂM HƠN VẺ NGOÀI: UI có đường lùi IM LẶNG — lớp viền mặt rơi về
            # `anatomical_oval`, vành mở rộng rơi về oval thô. Nên một bug ở đây không hiện ra như
            # một lỗi, nó hiện ra ĐÚNG NHƯ "lỗi cũ quay lại": mesh co vào trong mặt. Đó chính là
            # hình dạng của sự cố phải truy cả buổi mới ra (xem tests/test_landmark_coverage.py).
            #
            # Giờ: LÕI hỏng thì payload NÓI RA (`{"error": ...}`, không phải `null`); PHÁI SINH hỏng
            # thì chỉ mất đúng phần đó và mang theo tên lỗi của chính nó. Mọi nhánh đều ghi log
            # server kèm traceback — thứ mà `except Exception: pass` đã lấy mất.
            cset = None
            core_err: str | None = None
            #: Bản đồ {id viền → toạ độ ĐÃ CHIẾU lên `face_boundary`}, dựng trong khối keyframe bên
            #: dưới và dùng lại ở lớp điểm điều khiển. `None` = contour/keyframe hỏng ⇒ điểm viền
            #: đành vẽ thô (đường lùi), và `ctrl.outline_projected = 0` nói ra điều đó.
            proj: dict[int, np.ndarray] | None = None
            try:
                mc = s.caches[face_i]
                cf = s.crop_faces[face_i]
                cset = contour.extract(mc.bgr, cf, cache=mc)
                y_box, x_box = s.boxes[face_i]
                off = np.array([x_box.start, y_box.start], np.float32)
            except Exception as exc:
                core_err = f"contour.extract: {type(exc).__name__}: {exc}"
                _LOG.warning("landmark_overlay: mặt %d — LÕI contour hỏng: %s",
                             face_i, core_err, exc_info=True)

            if cset is None:
                # KHÔNG trả `None` nữa. `null` là thứ UI đọc thành "chưa có contour data" — đúng cho
                # máy thiếu model, nhưng SAI cho một hàm vừa có bug, và hai ca đó phải phân biệt được
                # ngay trên payload chứ không phải sau một buổi truy.
                contour_sets.append({"error": core_err or "contour: không dựng được (không rõ lý do)"})
            else:
                def mapped(c):
                    payload = c.as_dict()
                    payload["points"] = nrm(np.asarray(c.points_xy, np.float32) + off)
                    payload["coordinate_space"] = "normalized_0_1_of_rendered_image"
                    return payload

                entry: dict[str, Any] = {
                    "anatomical_oval": mapped(cset.anatomical_oval),
                    "visible_skin": mapped(cset.visible_skin),
                    "hairline": [mapped(c) for c in cset.hairline],
                    "estimated_full": mapped(cset.estimated_full),
                    # Đường bao ôm trọn mặt — lớp hiển thị chính của UI (hổ phách). Xem KIND_DOC.
                    "face_boundary": mapped(cset.face_boundary),
                    "ipd_px": round(float(cset.ipd_px), 3),
                    "face_width_px": round(float(cset.face_width_px), 3),
                    "near_side": cset.near_side,
                    "sources": list(cset.sources),
                    "quality": cset.quality,
                }

                # ── PHÁI SINH 1 — LỚP KHUNG (keyframe) ────────────────────────────────────────
                # Viền mặt = OUTLINE_IDS chiếu lên face_boundary — LUẬT của chuẩn hai lớp (vòng oval
                # thô cấm hiển thị, xem keyframe.py). Bảng skeleton/lưới là TĨNH nên sống ở UI;
                # payload chỉ mang thứ phụ thuộc ảnh: các điểm viền đã chiếu.
                try:
                    from . import keyframe as _kf
                    bnd_px = cset.face_boundary.points_xy.astype(np.float64) + off
                    # `ring` = VÀNH MỞ RỘNG (đi trên chính đường bao), `outline` = 36 neo trên vành
                    # đó. Hai thứ một nguồn nên lớp 1 và lớp 2 không thể lệch nhau trên màn hình.
                    key_ring, key_anchor = _kf.outline_ring(f.pts.astype(np.float64), bnd_px)
                    key_outline = key_ring[key_anchor]
                    entry["key_frame"] = {
                        "outline_ids": [int(i) for i in _kf.OUTLINE_IDS],
                        "outline": nrm(key_outline.astype(np.float32)),
                        # VÀNH MỞ RỘNG: vòng bao DÀY để lớp 1 (Mesh 478) và lớp 2 (part mesh) vẽ
                        # ra tới mép mặt thật. Nối thẳng 36 neo là đa giác 36 cạnh, dây cung của nó
                        # cắt vào trong đường bao — xem `keyframe.outline_ring`.
                        "ring": nrm(key_ring.astype(np.float32)),
                        "ring_anchors": [int(i) for i in key_anchor],
                    }
                    # CÙNG MỘT MẢNG, không phải một phép chiếu thứ hai. Lớp điểm điều khiển dời
                    # điểm viền của nó về ĐÚNG các toạ độ vừa gửi trong `key_frame.outline`, nên
                    # hai lớp không thể lệch nhau dù chỉ một pixel.
                    proj = {int(i): key_outline[k] for k, i in enumerate(_kf.OUTLINE_IDS)}
                except Exception as exc:
                    entry["key_frame_error"] = f"{type(exc).__name__}: {exc}"
                    _LOG.warning("landmark_overlay: mặt %d — key_frame hỏng: %s",
                                 face_i, entry["key_frame_error"], exc_info=True)

                # ── PHÁI SINH 2 — BẢN ĐỒ 30 VÙNG ─────────────────────────────────────────────
                # Cùng nguồn boundary/keyframe với `key_frame` ở trên, để hai lớp không bao giờ lệch
                # nhau trên màn hình. `payload()` chia thẳng cho shape nên chỉ đúng khi preview CHƯA
                # crop/xoay (docstring của nó nói rõ); ở đây preview có thể đã qua `geometry`, nên đa
                # giác phải đi lại đúng đường `nrm`/point_matrix — không thì người dùng xoay vài độ
                # là cả 30 vùng trượt khỏi mặt, y hệt bug khung mặt đã tả ở đầu hàm.
                try:
                    bnd_px = cset.face_boundary.points_xy.astype(np.float64) + off
                    face_regions = faceregions.payload(f, (oh, ow), boundary_xy=bnd_px)
                    for _rname, _reg in face_regions["regions"].items():
                        _reg["polygon"] = nrm(
                            faceregions.region_polygon(f, _rname, boundary_xy=bnd_px))
                    face_regions["coordinate_space"] = "normalized_0_1_of_rendered_image"
                    entry["face_regions"] = face_regions
                except Exception as exc:
                    entry["face_regions_error"] = f"{type(exc).__name__}: {exc}"
                    _LOG.warning("landmark_overlay: mặt %d — face_regions hỏng: %s",
                                 face_i, entry["face_regions_error"], exc_info=True)

                contour_sets.append(entry)

            # ── PHÂN LOẠI ĐIỂM ĐIỀU KHIỂN ──────────────────────────────────────────────────
            # Ba loại, và chúng có ba vai trò khác hẳn nhau:
            #   moving   engine ĐANG dời điểm này (đích ≠ nguồn)
            #   support  ở trong tập điều khiển nhưng đứng yên → GIỮ hình dạng
            #   anchor   vòng neo quanh mặt, không bao giờ dời → chặn nền
            # Không phân biệt được ba loại thì nhìn overlay sẽ tưởng mọi chấm đều bị kéo.
            #
            # KHỐI `try` THỨ TƯ, cùng kỷ luật với ba khối trên: hỏng thì mất ĐÚNG lớp này và mang
            # theo tên lỗi của chính nó — không kéo đổ `contours`/`key_frame`/`face_regions`.
            try:
                # Boundary ở KHÔNG GIAN ẢNH ĐẦY ĐỦ (crop + off) — cùng hệ với `f.pts` mà
                # `anatomy.build` dùng; quên `off` là chiếu neo sang toạ độ mảnh cắt.
                bnd_full = (
                    cset.face_boundary.points_xy.astype(np.float32) + off
                    if cset is not None else None
                )
                cl = _control_layer(f, p.reshape, proj, boundary_xy=bnd_full)
            except Exception as exc:
                # ĐƯỜNG LÙI TỐI THIỂU, và nó phải TỰ KHAI. Không rơi về `oval[::3] + pts[::12]` nữa:
                # đường đó chính là bản sao đã chết mà khối này sinh ra để xoá, quay lại nó là dựng
                # lại lời nói dối ở đúng chỗ vừa dọn. Thà mất lớp điểm còn hơn vẽ sai tập điểm.
                cl = {"moving": np.zeros((0, 2)), "support": np.zeros((0, 2)),
                      "anchors": np.zeros((0, 2)),
                      "ctrl": {"source": "error", "error": f"{type(exc).__name__}: {exc}"}}
                _LOG.warning("landmark_overlay: mặt %d — lớp điểm điều khiển hỏng: %s",
                             face_i, cl["ctrl"]["error"], exc_info=True)

            faces.append({
                "bbox": nrm(np.array(f.bbox(0.0), np.float32).reshape(2, 2)),
                "contours": contours,
                "moving": nrm(cl["moving"]) if len(cl["moving"]) else [],
                "support": nrm(cl["support"]) if len(cl["support"]) else [],
                "anchors": nrm(cl["anchors"]) if len(cl["anchors"]) else [],
                # NHÃN SONG SONG với ba mảng toạ độ trên — id landmark (−1 = điểm sinh thêm/điểm
                # dày), vai trò (`anatomy.ROLE_NAME`), và tên vùng giải phẫu. Đại ca đòi "nhìn phát
                # biết máy đang cầm những điểm nào ở đâu": toạ độ trần không nói được điều đó.
                "moving_ids": cl.get("moving_ids", []),
                "support_ids": cl.get("support_ids", []),
                "moving_roles": cl.get("moving_roles", []),
                "support_roles": cl.get("support_roles", []),
                "moving_regions": cl.get("moving_regions", []),
                "support_regions": cl.get("support_regions", []),
                "ctrl": cl["ctrl"],
                "oval": nrm(f.oval),
                "mesh": nrm(f.pts),
                "regions": {k: nrm(v) for k, v in f.regions.items()},
                "iris": [{"c": nrm(c.reshape(1, 2))[0],
                          "r": round(float(f.iris_r_px) / max(ow, 1), 5)}
                         for c in (f.eye_l, f.eye_r)],
                "ipd": round(float(f.ipd) / max(ow, 1), 5),
                "yaw": round(float(np.degrees(f.yaw)), 1),
                "pitch": round(float(np.degrees(f.pitch)), 1),
                "roll": round(float(np.degrees(f.roll)), 1),
                "sliders": per_slider,
            })

        return {"faces": faces, "contours": contour_sets,
                "w": int(ow), "h": int(oh), "seg": _seg_contours(s, m, ow, oh)}
    finally:
        s.unpin()          # đường chỉ-đọc, không render — tự trả ghim, xem `_pins`


def _seg_contours(sess: "Session", m: np.ndarray, ow: int, oh: int) -> dict[str, list]:
    """
    Ranh giới TÓC / NGƯỜI / NỀN, gửi dạng ĐƯỜNG VIỀN chứ không phải ảnh mask.

    Một mask 1067×1600 dạng PNG là ~40 KB; cùng thông tin đó dưới dạng đa giác đã giản lược còn
    ~1 KB, và quan trọng hơn: đường viền vẽ được thành NÉT trên canvas, còn bitmap thì phải phủ
    một lớp mờ lên ảnh — che mất chính khuôn mặt đang cần nhìn.

    CHẠY `segment` TRỰC TIẾP chứ không qua `MaskCache.field`: `field` cố ý trả None khi
    EasyPortrait dùng được (xem ghi chú ở đó), mà EasyPortrait KHÔNG có lớp tóc. Lớp hiển thị
    này cần đúng lớp tóc, nên nó tự gọi. Chi phí 138 ms, chỉ trả khi người dùng bật overlay.
    """
    try:
        from . import segment
        fl = segment.segment(sess.bgr)
    except Exception:
        return {}
    if fl is None:
        return {}

    h, w = sess.bgr.shape[:2]
    out: dict[str, list] = {}
    for name, plane in (("hair", fl.hair), ("body", fl.body), ("face", fl.face)):
        try:
            a = cv2.resize(np.asarray(plane, np.float32), (w, h), interpolation=cv2.INTER_LINEAR)
        except Exception:
            continue
        binary = (a > 0.5).astype(np.uint8)
        cnts, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        polys = []
        for c in sorted(cnts, key=cv2.contourArea, reverse=True)[:3]:
            if cv2.contourArea(c) < (w * h) * 0.002:      # bỏ mảnh vụn
                continue
            # Giản lược tới 0.3% chu vi: đủ để giữ hình dạng, bỏ được 90% số đỉnh.
            ap = cv2.approxPolyDP(c, 0.003 * cv2.arcLength(c, True), True).reshape(-1, 2)
            v = np.concatenate([ap.astype(np.float64), np.ones((len(ap), 1))], 1) @ m.T
            polys.append([[round(float(x) / max(ow, 1), 4), round(float(y) / max(oh, 1), 4)]
                          for x, y in v[:, :2]])
        if polys:
            out[name] = polys
    return out


def region_overlay(path: str | Path, params: dict[str, Any], slider: str,
                   value: float = -60.0, max_size: int = PREVIEW_MAX,
                   face: int = 0) -> dict[str, Any]:
    """
    «Soi vùng» MỘT slider bóp mặt: heatmap trọng số vùng slider nắm + mũi tên hướng kéo.

    VÌ SAO GỌI `protect.weights` chứ không vẽ từ bảng `SPEC`: bảng đặc tả chỉ nói slider MUỐN
    nắm gì; vùng THẬT còn đi qua mặt nạ bảo vệ (mống mắt, tóc, nền, vật cầm) — đúng trọng số
    mà `reshape._protect_weights` nhân vào trường dịch chuyển. Vẽ từ bảng là lặp lại lỗi vòng
    tròn `radius` của `landmark_overlay` bản cũ: một lớp chẩn đoán nói dối gửi người sửa đi
    tìm ở sai chỗ.

    Heatmap TÔ MÀU SẴN phía engine (màu cố định, alpha theo trọng số): UI chỉ dán PNG lên
    canvas. Để UI tự quy đổi trọng số → màu là mở cửa cho hai bên quy đổi khác nhau, tức hai
    bản đồ vùng khác nhau cho cùng một con số.

    Trọng số tính trên khung CHƯA cắt/xoay (cùng khung với landmark), nên ẢNH phải đi qua
    ĐÚNG ma trận mà ĐIỂM đi qua — cặp `point_matrix`/`output_size_exact`, y như
    `landmark_overlay`. Từ khi có sửa phối cảnh ma trận là homography: ảnh đi
    `warpPerspective`, điểm phải CHIA cho thành phần thứ ba (xem cảnh báo trong docstring
    `geometry.point_matrix` — `nrm` ở đây làm đúng phép chia mà bản trong `landmark_overlay`
    còn thiếu).
    """
    import base64

    from . import protect

    if slider not in anatomy.SPEC:
        raise ValueError(f"slider không tồn tại: {slider!r}")

    s = session_for(path, max_size, **giai_ma_sau.kw(giai_ma_sau.che_do_giai_ma(path, params)))
    try:
        p = RetouchParams.from_dict(params) if params else RetouchParams()

        h, w = s.bgr.shape[:2]
        m = geometry.point_matrix((h, w), p.crop, s.anchor)
        ow, oh = geometry.output_size_exact((h, w), p.crop, s.anchor)

        def nrm(xy: np.ndarray) -> np.ndarray:
            a = np.asarray(xy, np.float64).reshape(-1, 2)
            v = np.concatenate([a, np.ones((len(a), 1))], axis=1) @ m.T
            z = v[:, 2:3]
            v = v[:, :2] / np.where(np.abs(z) > 1e-12, z, 1.0)
            return v / [max(ow, 1), max(oh, 1)]

        def encode(rgba: np.ndarray) -> str:
            ok, buf = cv2.imencode(".png", rgba, [cv2.IMWRITE_PNG_COMPRESSION, 4])
            if not ok:
                raise RuntimeError("không mã hoá được PNG heatmap")
            return base64.b64encode(buf.tobytes()).decode("ascii")

        out: dict[str, Any] = {
            "slider": slider,
            "value": float(np.clip(float(value), -100.0, 100.0)),
            "face": int(face), "faces": len(s.faces),
            "w": int(ow), "h": int(oh),
            "coordinate_space": "normalized_0_1_of_rendered_image",
        }

        if not (0 <= int(face) < len(s.faces)):
            # PNG trong suốt VẪN TRẢ, kèm `faces` tổng: «ảnh không có mặt» và «thanh chết trên mặt
            # này» (count=0 ở dưới) cần hai thông báo khác nhau — gộp làm một là người dùng đi tìm
            # slider hỏng trên một tấm ảnh phong cảnh.
            out.update(png=encode(np.zeros((oh, ow, 4), np.uint8)), arrows=[], count=0)
            return out

        f = s.faces[int(face)]
        wmap = protect.weights((h, w), f, s.reshape_caches[int(face)], slider, s.t)
        if not geometry.is_identity(p.crop):
            # Nội suy LINEAR + border 0: ngoài khung nguồn thì trọng số là 0 thật, không phải
            # REPLICATE — kéo dài mép heatmap ra vùng cắt là vẽ vùng ảnh hưởng ở nơi không có nó.
            wmap = cv2.warpPerspective(wmap, m, (ow, oh), flags=cv2.INTER_LINEAR,
                                       borderMode=cv2.BORDER_CONSTANT, borderValue=0.0)

        rgba = np.zeros((oh, ow, 4), np.uint8)
        rgba[..., 0], rgba[..., 1], rgba[..., 2] = 248, 189, 56       # #38bdf8, thứ tự BGR
        # Mũ 0.9 nâng nhẹ đuôi thấp của dải chuyển tiếp — vùng vuốt về 0 mà hiển thị 0 tròn thì
        # người dùng tưởng mép vùng sắc như dao, trong khi engine đang vuốt mềm.
        rgba[..., 3] = (np.clip(wmap, 0.0, 1.0) ** 0.9 * 150.0).astype(np.uint8)
        out["png"] = encode(rgba)

        arrows: list[dict[str, float]] = []
        count = 0
        try:
            idx, duv = anatomy.field(f, slider, out["value"])
            duv = np.asarray(duv, np.float32).reshape(-1, 2)
            if len(duv):
                # Bỏ mép ramp đã vuốt về 0: mũi tên dài 0 pixel vẫn vẽ ra một chấm, và một đám
                # chấm chết làm loãng đúng các mũi tên đang nói điều gì đó.
                keep = np.linalg.norm(duv, axis=1) >= 1e-4
                count = int(keep.sum())
                if count:
                    src_uv = anatomy.canonical(f)[np.asarray(idx, np.int32)][keep]
                    a0 = nrm(f.from_canonical(src_uv))
                    d = nrm(f.from_canonical(src_uv + duv[keep])) - a0
                    arrows = [{"x": round(float(x), 5), "y": round(float(y), 5),
                               "dx": round(float(dx), 5), "dy": round(float(dy), 5)}
                              for (x, y), (dx, dy) in zip(a0, d)]
        except Exception as exc:
            # Cùng kỷ luật với các khối `try` của `landmark_overlay`: mũi tên hỏng thì mất ĐÚNG
            # lớp mũi tên và TỰ KHAI tên lỗi — heatmap đã trả ở trên không bị kéo đổ theo, và
            # `arrows_error` giữ cho ca này phân biệt được với «thanh chết» count=0.
            out["arrows_error"] = f"{type(exc).__name__}: {exc}"
            _LOG.warning("region_overlay: %s mặt %d — anatomy.field hỏng: %s",
                         slider, int(face), out["arrows_error"], exc_info=True)

        out.update(arrows=arrows, count=count)
        return out
    finally:
        s.unpin()          # đường chỉ-đọc, không render — tự trả ghim, xem `_pins`


def _export_long_edge(settings: dict[str, Any]) -> int | None:
    """
    Khổ đích của file xuất, tính theo CẠNH DÀI — hoặc `None` = giữ khổ gốc (Full quality).

    ĐỪNG CHẾ THAM SỐ THỨ HAI: engine đã có sẵn một quy ước khổ duy nhất — `max_size` của
    `_load`/`Session`/`render_preview`, luôn là CẠNH DÀI. `settings["maxLongEdge"]` chỉ là
    cùng con số ấy, đi vào từ hộp thoại Xuất. Mặc định của hộp thoại là 2560 (nhẹ hơn bản
    gốc ~11 lần, vẫn cao hơn trần 2048 của Instagram/Facebook), `null` = Full
    quality.

    Bẫy đã sập một lần khi đo đường xuất (31/07): "cạnh dài" KHÔNG phải "chiều rộng". Ảnh demo
    trên đĩa 8192×5464 ngang nhưng có cờ EXIF nên `_load` trả 5464×8192 DỌC. Nơi nào viết
    `cv2.resize(img, (L, h))` là đã đặt L làm chiều RỘNG và bảng dung lượng lệch gấp đôi.
    """
    v = settings.get("maxLongEdge")
    if v is None or v is False:
        return None
    try:
        n = int(v)
    except (TypeError, ValueError):
        return None
    return n if n > 0 else None


def _fit_export(out: np.ndarray, alpha_u8: np.ndarray | None,
                long_edge: int | None) -> tuple[np.ndarray, np.ndarray | None]:
    """
    Thu ảnh đã xử lý về khổ xuất — CÁCH (a) dưới đây, và đây là một lựa chọn có giá.

    Hai cách ra "khổ vừa", đã đo trên ảnh thật với preset `blemish 55 + freq_sep 45 +
    vignette −15`:

        (a) chạy pipeline ở KHỔ GỐC rồi thu nhỏ lúc ghi   45.1 s + 0.006–0.065 s
        (b) chạy pipeline THẲNG ở khổ vừa                 2.1–3.4 s  (nhanh gấp 10.6–21.3 lần)

    (b) nhanh hơn một bậc và chỉ lệch `mean 0.25–0.34/255` so với (a) — nhỏ hơn 15 lần chính
    hiệu ứng của preset. Vẫn chọn (a) cho đợt này: (b) đổi ĐẦU VÀO của toàn bộ chuỗi retouch,
    tức đụng thẳng vào bất biến độ-phân-giải (`docs/BAY-RETOUCH.md` §A-8; bàn
    đo `bench/compare_quality.py`), để đổi lấy 0.06 s. Nên (a) là đường mặc định; (b) chỉ là nút
    «Nhanh» (`fastResize`, xem `render_file`), bày ra sau khi ma trận `bench/ma_tran_nhanh.py` đạt.

    `INTER_AREA` chứ không phải bilinear: đây là phép THU, và area là phép lấy trung bình
    đúng — bilinear khi thu hơn 2 lần bỏ qua phần lớn pixel nguồn, tức tự sinh răng cưa.

    Alpha đi CÙNG một phép với ảnh và cùng khổ đích, vì lý do đã ghi ở nhánh PNG trong suốt:
    hai mảng lệch nhau là mặt nạ lệch người mà khổ vẫn khớp — lỗi im lặng.
    """
    if long_edge is None:
        return out, alpha_u8
    h, w = out.shape[:2]
    if max(h, w) <= long_edge:
        return out, alpha_u8                      # ảnh đã nhỏ hơn khổ đích: không phóng to
    k = long_edge / max(h, w)
    nw, nh = max(1, round(w * k)), max(1, round(h * k))
    out = cv2.resize(out, (nw, nh), interpolation=cv2.INTER_AREA)
    if alpha_u8 is not None:
        alpha_u8 = cv2.resize(alpha_u8, (nw, nh), interpolation=cv2.INTER_AREA)
    return out, alpha_u8


def _net_dau_ra(out: np.ndarray, muc: str, canh_truoc_thu: int, meta: dict[str, Any],
                settings: dict[str, Any]) -> np.ndarray:
    """
    LÀM NÉT ĐẦU RA (HM-RT-03) — MỘT hàm cho cả hai điểm gọi (một file · vòng kênh),
    đứng NGAY SAU `_fit_export`, TRƯỚC `_phong_to_ai` và `_design_stage`.

    Ba cửa, thiếu một là KHÔNG-LÀM-GÌ và trả ĐÚNG mảng vào (IDENTITY, gate `test_net_xuat.py`):
      · `muc` khác `tat` — mặc định Tắt (quyết định 27 của Boss): bật mặc định là đổi file lô cũ;
      · ĐÃ THẬT SỰ THU NHỎ — hoặc `_fit_export` vừa thu (cạnh dài nhỏ đi so với
        `canh_truoc_thu`), hoặc đường «Nhanh» đã thu ngay lúc nạp (`meta["scale"] < 1`). Khổ gốc
        không có phép thu nào để bù, làm nét ở đó là đổi ảnh người dùng đã duyệt;
      · KHÔNG phóng to AI — làm nét rồi đưa qua Real-ESRGAN là khuếch đại quầng thành kết cấu.

    Vị trí trước `_design_stage` là để chữ/logo/watermark do app dựng native ở khổ file KHÔNG
    bị làm nét lần nữa. Trả MẢNG MỚI khi chạy (không sửa tại chỗ): ở vòng kênh `o2` có thể là
    view của khung master `out` — sửa tại chỗ là kênh sau nhận ảnh đã làm nét của kênh trước.
    """
    if muc == "tat" or _ty_le_phong_to(settings) != 1:
        return out
    try:
        nap_thu = float(meta.get("scale", 1.0)) < 1.0
    except (TypeError, ValueError):
        nap_thu = False
    if not (max(out.shape[:2]) < int(canh_truoc_thu) or nap_thu):
        return out
    return sharpen.output_sharpen(out, muc)


def _ty_le_phong_to(settings: dict[str, Any]) -> int:
    """
    `settings["upscale"]` → 1 (không phóng to) hoặc một tỉ lệ hợp lệ. THUẦN, không chạm đĩa.

    Giá trị lạ (chữ, 3, 8, None) ⇒ **1**, không ném: một preset cũ hay một bản app cũ gửi rác
    vào đây không được phép làm hỏng cả lô xuất — nó chỉ mất tính năng mới, đúng phía an toàn.
    """
    try:
        s = int(settings.get("upscale") or 1)
    except (TypeError, ValueError):
        return 1
    return s if s in upscale.TY_LE_HOP_LE else 1


def _phong_to_ai(out: np.ndarray, alpha_u8: np.ndarray | None,
                 settings: dict[str, Any], cb: Any | None
                 ) -> tuple[np.ndarray, np.ndarray | None]:
    """
    Phóng to bằng Real-ESRGAN — KHÔNG-LÀM-GÌ khi `settings["upscale"]` vắng hoặc bằng 1.

    ĐỨNG GIỮA `_fit_export` VÀ `_design_stage`, và cả hai vế của vị trí ấy đều có lý do:

      · SAU `_fit_export` — thu về «Khổ ảnh» rồi mới nhân lên là cách giữ trần RAM có nghĩa
        (xem khối «TRẦN RAM» ở `retouch/upscale.py`): «Vừa 2560 + ×4» = 70 MP, trong khi phóng
        to trước rồi thu lại là trả tiền cho 716 MP để vứt đi 90% của nó.
      · TRƯỚC `_design_stage` — logo và chữ do app dựng KHÔNG được đi qua mạng dựng-chi-tiết:
        Real-ESRGAN học trên ảnh chụp, và thứ nó làm với biên glyph là bịa kết cấu. Giá phải
        trả của thứ tự này: lớp design bị `design.load_layer` nội suy lên khổ mới thay vì được
        app dựng native ở đúng khổ ấy — một lần lấy mẫu lại trên glyph. Đổi lấy việc chữ không
        bị mạng vặn, và đó là phía đúng. (Đường sạch nhất là app dựng design ở khổ ĐÃ nhân —
        ghi lại đây làm việc của đợt sau, nó cần một trường mới trong hợp đồng design.)

    Tiến độ + huỷ: mỗi Ô xong là một tick qua `_bao`, nên cú Huỷ giữa một ảnh 690 ô về trong
    dưới một ô chứ không phải cuối ảnh. Chưa có file nào trên đĩa ở thời điểm này
    (`_dat_cho_xuat` đứng sau), nên huỷ ở đây KHÔNG để lại mảnh nào — đúng gate EN-06.
    """
    s = _ty_le_phong_to(settings)
    if s == 1:
        return out, alpha_u8
    _bao(cb, 0.90, "phóng to")

    def _moc(i: int, n: int) -> None:
        # 0.90 → 0.92, cùng dải mà `_design_stage` nối tiếp — thanh không giật lùi.
        _bao(cb, 0.90 + 0.02 * i / max(n, 1), "phóng to")

    out = upscale.nang_bgr(out, s, _moc)
    if alpha_u8 is not None:
        alpha_u8 = upscale.nang_alpha(alpha_u8, s)
    return out, alpha_u8


# =================================================================================================
# KHUÔN XUẤT THEO KÊNH (P2-A, 23/08) — MỘT LẦN CHẠY, N LẦN GHI
# =================================================================================================
#
# BÀI TOÁN. Giao một buổi cưới hôm nay là năm lượt bấm Xuất: web 2048 · Facebook · Instagram
# 4:5 · story 9:16 · in 30×45. Mỗi lượt chạy LẠI toàn bộ pipeline trên ảnh gốc. Lô 300 ảnh:
#
#     ngây thơ (5 job)   1 500 lượt pipeline   →  3,3–14 giờ (8–34 s/ảnh đường đầy đủ)
#     ở đây   (1 job)      300 lượt pipeline   →  ~20–35 phút
#
# ĐƯỜNG NÀY VỪA RẺ NHẤT VỪA LÀ ĐƯỜNG CHẤT LƯỢNG CAO NHẤT — không phải một sự đánh đổi. Bảng đo
# ở docstring `_fit_export` ngay trên đã chọn sẵn: chạy pipeline ở khổ LỚN rồi thu lúc ghi
# (45,1 s + 0,006–0,065 s) là đường chuẩn, chạy thẳng ở khổ vừa lệch mean 0,25–0,34/255. Phần
# đắt (`_render_full`: đọc ảnh, dò mặt, matte, lá chắn da, `apply(exact)`) chạy MỘT LẦN cho một
# ảnh, không phụ thuộc số kênh; vòng ghi N kênh nằm gọn SAU nó.
#
# HAI ĐIỀU PHẢI NÓI RA, không được để ngầm:
#
#   1. KÊNH IN KÉO GIÁ CẢ BỘ LÊN. Chạy một lần thì phải chạy ở cạnh dài LỚN NHẤT của bộ: có
#      30×45 là 5 315 px (~28 MP) thay vì 2 560 px (~6,5 MP) — gấp ~4,3 lần diện tích. Vẫn rẻ
#      hơn năm lần chạy riêng, nhưng «thêm một kênh» KHÔNG BAO GIỜ là +0 và UI phải hiện điều đó.
#   2. VÒNG GHI KHÔNG ĐƯỢC TÍCH MẢNG. `out` ở 28 MP float32 là ~340 MB, và hàng đợi vốn đã đo
#      đỉnh RSS ~7,5 GB/ảnh. Mỗi kênh: cắt → thu → dán design → encode → THẢ NGAY. Gom năm
#      mảng vào một list để «ghi sau» là +1,7 GB trên một máy đang ở sát trần.
#
# HUỶ CHỈ CÓ HIỆU LỰC Ở RANH GIỚI ẢNH. Vòng này nằm SAU mốc `cb(1.0)`, và nó cố ý KHÔNG gọi
# `_bao` (thứ ném `Cancelled`): một ảnh đã chạy xong phần đắt thì ghi ĐỦ BỘ kênh rồi mới dừng.
# Người dùng nhận «đã dừng — 86 ảnh đủ bộ, 214 ảnh chưa làm», thay vì một cây thư mục lởm khởm
# mà không ai biết kênh nào thiếu ảnh nào.


#: Trần số kênh — cùng con số `TRAN_KENH_MOI_KHUON` bên `app/src/lib/khuonXuat.ts`. Engine kiểm
#: lại ở `_jobs_post`; ở đây là lưới thứ hai cho ai gọi thẳng `render_file` (bench, test).
_KENH_TOI_DA = 8

#: Màu viền hợp lệ — `#rrggbb`, không nhận tên màu và không nhận alpha. Một chuỗi lạ quy về
#: trắng chứ không ném: viền sai màu là chuyện nhìn thấy được, còn một job chết vì gõ nhầm
#: sáu ký tự thì không.
_MAU_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def _mot_kenh(raw: Any, i: int) -> dict[str, Any] | None:
    """
    Lọc MỘT mục `settings["kenh"][i]` về hình đã chuẩn hoá, hoặc `None` nếu nó không phải object.

    Trường nào sai kiểu thì lấy mặc định của RIÊNG nó — cùng kỷ luật với `sanitizeExportPrefs`
    bên app: một trường gõ nhầm không được kéo cả kênh (và cả lô) xuống.

    `thuMucCon` đi qua `Path(...).name`: đó là CÙNG một phép mà `outName` đã dùng («vứt mọi
    thành phần đường dẫn») và nó khoá đúng cửa cần khoá — `..`, `/etc/…`, `../../` đều quy về
    một tên thư mục con hoặc rỗng. Không tin app lọc hộ: app lọc để người dùng THẤY trước,
    engine lọc để không tin app.
    """
    if not isinstance(raw, dict):
        return None
    ten_thu_muc = Path(str(raw.get("thuMucCon") or "").strip()).name
    if ten_thu_muc in ("..", "."):
        ten_thu_muc = ""
    try:
        canh = int(raw.get("maxLongEdge") or 0)
    except (TypeError, ValueError):
        canh = 0
    try:
        ti_le = float(raw.get("tiLe") or 0.0)
    except (TypeError, ValueError):
        ti_le = 0.0
    try:
        q = int(raw.get("quality", 95))
    except (TypeError, ValueError):
        q = 95
    fmt = str(raw.get("format") or "jpg").lower()
    if fmt == "tiff":
        fmt = "tif"
    if fmt not in ("jpg", "jpeg", "png", "tif"):
        fmt = "jpg"
    chroma = raw.get("jpegChroma")
    mau = str(raw.get("mauVien") or "").strip()
    # `exifOut` của kênh: VẮNG ⇒ `None` ⇒ kênh THỪA KẾ mức của cả lô (`_ghi_theo_kenh` chỉ chồng
    # lên settings khi có giá trị). Đặt "copy" ở đây thay cho None là ép mọi kênh của mọi
    # engine-caller cũ về `copy` kể cả khi lô đã khai `exifOut: "sach"` — tức một lô «sạch» vẫn
    # rò đúng chỗ nó định bịt.
    muc_exif = raw.get("exifOut")
    # `lamNetXuat` của kênh (HM-RT-03): cùng khuôn thừa kế với `exifOut` ngay trên — VẮNG ⇒ None
    # ⇒ kênh theo mức của lô; có mặt (kể cả `tat`) ⇒ kênh ĐÈ lô.
    muc_net = raw.get("lamNetXuat")
    return {
        "id": str(raw.get("id") or f"kenh{i}"),
        "thuMucCon": ten_thu_muc,
        "maxLongEdge": canh if canh > 0 else None,
        "tiLe": ti_le if ti_le > 0 else None,
        "kieuVua": "vien" if str(raw.get("kieuVua") or "cat") == "vien" else "cat",
        "mauVien": mau if _MAU_HEX.match(mau) else None,
        "format": fmt,
        "quality": min(100, max(1, q)),
        "jpegChroma": chroma if chroma in ("444", "420") else None,
        "exifOut": exif_mod.chuan_muc(muc_exif) if muc_exif is not None else None,
        "lamNetXuat": sharpen.chuan_muc_net(muc_net) if muc_net is not None else None,
    }


def _kenh_list(settings: dict[str, Any]) -> list[dict[str, Any]] | None:
    """
    Danh sách kênh đã chuẩn hoá, hoặc `None` = **đường cũ, một file mỗi ảnh, TRÙNG BIT**.

    `None` là câu trả lời cho 100% lô của hôm nay và cho mọi engine-caller cũ (bench, tests),
    nên nó phải là đường rẻ nhất và ngắn nhất: một `settings.get`, một `isinstance`.
    """
    raw = settings.get("kenh")
    if not isinstance(raw, list) or not raw:
        return None
    ra = [k for k in (_mot_kenh(x, i) for i, x in enumerate(raw)) if k is not None]
    return ra[:_KENH_TOI_DA] or None


def _dat_khung(cai: int, tong: int, lo: float, hi: float) -> int:
    """
    Đặt một khung dài `cai` px trong đoạn `[0, tong]` sao cho nó CHỨA HẾT `[lo, hi]` nếu đủ chỗ.

    `[lo, hi]` là bóng của các khuôn mặt trên trục đang xét. Khung đủ dài ⇒ kéo vào cho không
    cắt vào mặt (đúng nghĩa «không cắt cụt đầu»); khung ngắn hơn cả bóng mặt (ảnh nhóm rộng ép
    xuống 9:16) ⇒ canh GIỮA bóng đó, tức mất đều hai bên chứ không mất hẳn một bên.

    Không có mặt thì người gọi truyền chính tâm khung, và hàm trả về đúng phép canh giữa cũ.
    """
    if cai >= tong:
        return 0
    tam = (lo + hi) / 2.0
    x = int(round(tam - cai / 2.0))
    if hi - lo <= cai:
        if x > lo:
            x = int(math.floor(lo))
        if x + cai < hi:
            x = int(math.ceil(hi - cai))
    return max(0, min(tong - cai, x))


def _bong_mat(faces: Any, bgr_shape: tuple[int, ...], crop: Any, anchor: Any,
              out_shape: tuple[int, ...]) -> tuple[float, float, float, float] | None:
    """
    Hộp bao mọi khuôn mặt, ĐỔI SANG HỆ TOẠ ĐỘ CỦA `out` (tức sau cắt/xoay/lật). `None` = không mặt.

    VÌ SAO PHẢI WARP MỘT MẶT NẠ chứ không nhân toạ độ: `faces` đo trên `bgr` — lưới TRƯỚC
    `geometry.apply`. Sau đó ảnh có thể đã xoay 7°, lật ngang, cắt và đổi cả hệ quy chiếu.
    Chép lại phép biến đổi ở đây là dựng bản thứ hai của `geometry.apply`, và hai bản sẽ lệch
    nhau đúng vào ngày ai đó sửa một bên — chính cái bẫy mà kênh alpha của bản PNG trong suốt
    đã tránh bằng cùng một mẹo (xem khối alpha trong `render_file`).

    GIÁ, đo cùng máy ở 44,8 MP: warp MỘT kênh là 21 ms và 213 MB (bản repeat 3 kênh: 122 ms,
    1 175 MB) — trả một lần cho cả bộ kênh, và chỉ trả khi có kênh thật sự CẮT theo tỉ lệ.
    """
    if not faces:
        return None
    h, w = int(bgr_shape[0]), int(bgr_shape[1])
    m = np.zeros((h, w), np.float32)
    co = False
    for f in faces:
        # pad 0,35 IPD: tóc và cằm nằm ngoài viền oval của MediaPipe, và khung cắt phải chừa
        # chúng — «không cắt cụt đầu» nói về tóc chứ không về da mặt.
        x0, y0, x1, y1 = f.bbox(0.35)
        x0, x1 = max(0, min(w - 1, int(x0))), max(1, min(w, int(x1)))
        y0, y1 = max(0, min(h - 1, int(y0))), max(1, min(h, int(y1)))
        if x1 > x0 and y1 > y0:
            m[y0:y1, x0:x1] = 1.0
            co = True
    if not co:
        return None
    m = geometry.apply(m, crop, anchor)
    if m.shape[:2] != tuple(out_shape[:2]):
        m = cv2.resize(m, (int(out_shape[1]), int(out_shape[0])), interpolation=cv2.INTER_NEAREST)
    ys, xs = np.nonzero(m > 0.5)
    if ys.size == 0:
        # Mặt nằm trọn ngoài khung cắt — hợp lệ (người dùng cắt lấy bó hoa). Canh giữa như cũ.
        return None
    return (float(xs.min()), float(ys.min()), float(xs.max()) + 1.0, float(ys.max()) + 1.0)


def _ep_ti_le(out: np.ndarray, alpha_u8: np.ndarray | None, ti_le: float, kieu: str,
              mau_vien: str | None, bong: tuple[float, float, float, float] | None
              ) -> tuple[np.ndarray, np.ndarray | None]:
    """
    Ép khung về tỉ lệ `ti_le` (w/h) — CẮT giữa (bám mặt) hoặc LỒNG VỪA + viền nền.

    Chạy TRƯỚC `_fit_export`, và thứ tự đó không đảo được: thu về 2048 rồi mới cắt còn 1638 là
    ra một file nhỏ hơn khổ người dùng đã chọn. Bản sao của phép này nằm ở `khoKenh()` bên
    `app/src/lib/khuonXuat.ts` để hộp thoại nói trước khổ file — hai bên phải trùng TỪNG PHÉP
    LÀM TRÒN, vì `design.load_layer` ném lỗi khi tỉ lệ khung lệch quá 0,5%.
    """
    h, w = out.shape[:2]
    hien_tai = w / max(1, h)
    if abs(hien_tai - ti_le) < 1e-6:
        return out, alpha_u8
    if kieu == "cat":
        if hien_tai > ti_le:
            nw, nh = max(1, round(h * ti_le)), h
        else:
            nw, nh = w, max(1, round(w / ti_le))
        lo_x, hi_x = (bong[0], bong[2]) if bong else (w / 2.0, w / 2.0)
        lo_y, hi_y = (bong[1], bong[3]) if bong else (h / 2.0, h / 2.0)
        x0 = _dat_khung(nw, w, lo_x, hi_x)
        y0 = _dat_khung(nh, h, lo_y, hi_y)
        out = out[y0:y0 + nh, x0:x0 + nw]
        if alpha_u8 is not None:
            alpha_u8 = alpha_u8[y0:y0 + nh, x0:x0 + nw]
        return np.ascontiguousarray(out), (None if alpha_u8 is None
                                           else np.ascontiguousarray(alpha_u8))
    # ── LỒNG VỪA + VIỀN ─────────────────────────────────────────────────────────────────────
    # Không mất một pixel ảnh nào — cả khung nằm gọn, phần thêm là nền. Đây là lựa chọn cho
    # ảnh nhóm mà cắt 9:16 sẽ chém mất nửa số người.
    # `max(1, …)` là lưới cho ảnh 1 px, KHÔNG phải `max(w, …)`/`max(h, …)`: hai cái sau so một
    # chiều với chiều KIA và làm hỏng đúng ca `ti_le` chỉ hơi khác tỉ lệ ảnh (3000×2000 ép 1,4
    # ra 3000×3000 thay vì 3000×2143). Không cần lưới nào khác: nhánh trên có `w/h > ti_le` nên
    # `w/ti_le > h`, nhánh dưới có `w/h ≤ ti_le` nên `h·ti_le ≥ w` — khung LUÔN nở ra, đúng
    # nghĩa «lồng vừa, không mất pixel nào».
    if hien_tai > ti_le:
        nw, nh = w, max(1, round(w / ti_le))
    else:
        nw, nh = max(1, round(h * ti_le)), h
    bgr_mau = _hex_bgr(mau_vien)
    khung = np.empty((nh, nw, out.shape[2]), out.dtype)
    khung[:, :] = np.asarray(bgr_mau[:out.shape[2]], out.dtype)
    x0, y0 = (nw - w) // 2, (nh - h) // 2
    khung[y0:y0 + h, x0:x0 + w] = out
    if alpha_u8 is not None:
        # Viền ĐỤC (255), không trong suốt: người dùng chọn một MÀU viền là chọn nhìn thấy nó.
        # Viền alpha 0 trên nền PNG trong suốt là một dải vô hình — công tắc không làm gì.
        a2 = np.full((nh, nw), 255, alpha_u8.dtype)
        a2[y0:y0 + h, x0:x0 + w] = alpha_u8
        alpha_u8 = a2
    return khung, alpha_u8


def _hex_bgr(mau: str | None) -> tuple[float, float, float]:
    """`#rrggbb` → bộ BGR trong THANG CỦA PIPELINE (float 0..1). `None` = trắng.

    Thang 0..1 chứ không 0..255: `out` ở đây là float32 đã chuẩn hoá suốt cả pipeline, và một
    hằng số 255 đổ vào đó là một viền trắng loá vượt trần — hỏng im lặng, chỉ lộ ở file cuối.
    """
    if not mau or not _MAU_HEX.match(mau):
        return (1.0, 1.0, 1.0)
    r = int(mau[1:3], 16) / 255.0
    g = int(mau[3:5], 16) / 255.0
    b = int(mau[5:7], 16) / 255.0
    return (b, g, r)


def _design_stage(photo: dict[str, Any], settings: dict[str, Any],
                  out: np.ndarray, alpha_u8: np.ndarray | None
                  ) -> tuple[np.ndarray, np.ndarray | None, dict[str, Any]]:
    """
    Dán lớp design — BƯỚC CUỐI CÙNG của đường xuất (A.4), sau MỌI filter, TRÊN khung đã cắt.

    "Sau mọi filter" không phải chi tiết cài đặt, nó là lời hứa với người dùng: logo và chữ
    của họ miễn nhiễm với LUT, grain, vignette, chỉnh nền, chỉnh màu. Đặt design trước
    vignette thì logo góc phải bị tối đi theo, đặt trước grain thì chữ có hạt — cả hai đều là
    "app tự ý sửa tác phẩm của tôi".

    "Trên khung đã cắt" cũng vậy: `apply()` đã chạy `geometry.apply` (xoay/lật/cắt) ở bước
    13, nên `out` ở đây ĐÃ là khung cuối. Toạ độ design trong `design.ts` chuẩn hoá theo cạnh
    ngắn của CHÍNH khung này, nên không có phép đổi hệ toạ độ nào cần làm ở đây — và cũng vì
    thế mà `load_layer` phải kiểm tỉ lệ khung: khớp tỉ lệ là bằng chứng app và engine đang nói
    về cùng một khung.

    Và phải chạy SAU `_fit_export`: lớp design được app dựng NATIVE ở đúng khổ file (spec
    §7.1). Dán ở khổ gốc rồi thu cùng ảnh là tự chuốc một lần lấy mẫu lại thừa lên đúng thứ
    nhạy nhất với việc đó — biên glyph.

    Trả thêm `dict` để `render_file` báo về UI: có dán hay không, và vì sao không.
    """
    if not design.wanted(photo, settings):
        return out, alpha_u8, {}
    d = photo["design"] or {}
    amount = design.amount_of(photo)
    t_d = time.time()
    paths = d.get("bands")
    if paths:
        # ĐƯỜNG LUI §4 mức 1: webview không dựng nổi một canvas khổ gốc (WKWebView của bản
        # Tauri có trần thấp hơn Chromium), app gửi N dải ngang. Mất mát: 0.
        layer = design.stack_bands(list(paths), out.shape[:2])
    else:
        layer = design.load_layer(d["path"], out.shape[:2])
    out = design.over(out, layer, amount)
    if alpha_u8 is not None:
        # R4 — xem `design.alpha_union`. Không có dòng này thì logo đặt ngoài chủ thể trên
        # bản PNG tách nền BIẾN MẤT, im lặng.
        alpha_u8 = design.alpha_union(alpha_u8, layer, amount)
    return out, alpha_u8, {"design": True,
                           "design_ms": round((time.time() - t_d) * 1000),
                           "design_amount": round(amount * 100, 1)}


# ── LƯỚI AN TOÀN TÊN FILE DÀI (V10 đợt 7 — chuẩn bị Windows) ─────────────────────────────
# Windows không bật LongPaths chặn ĐƯỜNG DẪN ở 260 ký tự; macOS chặn TÊN FILE ở 255 byte
# UTF-8. Khuôn {customer} dài cộng tên gốc dài là đủ vượt cả hai — và cái người dùng nhận
# được khi đó là một OSError trơ trọi, không nói vì sao, không nói phải làm gì. Trần tên
# 180 ký tự là để chừa ~80 ký tự cho phần thư mục trên Windows; trần byte 240 chừa biên
# dưới 255 của macOS (tên tiếng Việt NFC ăn 2-3 byte mỗi chữ, đếm ký tự thôi là chưa đủ).
_TEN_TOI_DA_KYTU = 180
_TEN_TOI_DA_BYTE = 240


def _ten_an_toan(stem: str, ext: str) -> tuple[str, str, bool]:
    """
    Trả (tên dùng thật, tên đã xin, có cắt hay không) cho một tên file xuất.

    Tên trong ngưỡng đi qua NGUYÊN VẸN từng ký tự — đường xuất hôm nay không được đổi một
    bit nào chỉ vì có thêm lưới. Tên vượt ngưỡng bị cắt đuôi stem CÓ BÁO: giữ phần mở rộng,
    chèn hậu tố ``~`` + 6 hex băm từ TÊN ĐẦY ĐỦ — hai ảnh khác tên chỉ ở đoạn bị cắt sẽ
    khác nhau ở 6 hex này, thay vì im lặng ghi đè lên nhau trong cùng một lô xuất.
    """
    requested = f"{stem}.{ext}"
    if len(requested) <= _TEN_TOI_DA_KYTU and len(requested.encode("utf-8")) <= _TEN_TOI_DA_BYTE:
        return requested, requested, False
    ma = hashlib.sha1(requested.encode("utf-8")).hexdigest()[:6]
    duoi = f"~{ma}.{ext}"
    cat = stem[:max(1, _TEN_TOI_DA_KYTU - len(duoi))]
    # Cắt theo ký tự trước, rồi lùi tiếp cho đủ trần byte — lùi từng ký tự nguyên vẹn nên
    # không bao giờ chém đôi một chữ có dấu thành byte rác.
    while len(cat) > 1 and len(cat.encode("utf-8")) + len(duoi.encode("utf-8")) > _TEN_TOI_DA_BYTE:
        cat = cat[:-1]
    return f"{cat}{duoi}", requested, True


def _neu_duong_dan_dai(path: Path, exc: OSError) -> None:
    """
    Đổi OSError thành lời có nghĩa KHI thủ phạm là độ dài đường dẫn — còn lại thì im lặng
    để nơi gọi ném lại đúng lỗi gốc (đầy đĩa, thiếu quyền... không được phép đội lốt lỗi dài).

    Tên FILE đã có `_ten_an_toan` đỡ, nên rơi vào đây nghĩa là phần THƯ MỤC quá sâu — thứ
    engine không tự chữa được (tự dời file sang thư mục khác là làm trái ý người dùng), chỉ
    nói được cho rõ. Nhận diện bằng errno ENAMETOOLONG (macOS/Linux) HOẶC độ dài ≥ 240 ký
    tự (Windows báo lỗi dài bằng winerror 3/206 với errno vô thưởng vô phạt, đếm là chắc nhất).
    """
    n = len(str(path))
    if exc.errno == errno.ENAMETOOLONG or n >= 240:
        raise RuntimeError(f"Đường dẫn xuất dài {n} ký tự — Windows giới hạn 260. "
                           f"Chọn thư mục xuất nông hơn.") from exc


#: Trần hậu tố đếm « (n)» khi tên bị chiếm. Vượt nổi con số này trong MỘT thư mục xuất nghĩa
#: là có gì đó đã sai ở chỗ khác (vòng gọi export vô tận) — dừng có lời còn hơn quay mãi.
_DAT_CHO_TOI_DA = 10_000

#: NGƯỜI NGHE CHỖ GIỮ của luồng hiện tại (HM-KT-05) — sổ lô xuất (`server/so_lo_xuat.py`)
#: cần TÊN CUỐI mà `_dat_cho_xuat` vừa giữ, TRƯỚC khi file có ruột: đó là thứ duy nhất cho phép
#: lượt chạy tiếp xoá đúng chỗ giữ 0 byte của ảnh đang dở lúc engine chết rồi DÙNG LẠI tên ấy.
#: Thread-local chứ không phải biến module, cùng lẽ với `_CAU_CB`: ≤ 3 luồng xuất song song, mỗi
#: luồng một ảnh. Vắng người nghe (mọi đường khác: bench, tests, gallery…) ⇒ không làm gì.
_NGHE_GIU_CHO = threading.local()


class nghe_giu_cho:                                              # noqa: N801 — dùng như `with`
    """`with nghe_giu_cho(fn): render_file(...)` — `fn(dst)` được gọi mỗi lần một tên được giữ."""

    def __init__(self, fn: Callable[[Path], None]) -> None:
        self._fn = fn
        self._cu: Any = None

    def __enter__(self) -> "nghe_giu_cho":
        self._cu = getattr(_NGHE_GIU_CHO, "fn", None)
        _NGHE_GIU_CHO.fn = self._fn
        return self

    def __exit__(self, *_exc: Any) -> None:
        _NGHE_GIU_CHO.fn = self._cu


def _bao_giu_cho(dst: Path) -> None:
    fn = getattr(_NGHE_GIU_CHO, "fn", None)
    if fn is None:
        return
    try:
        fn(dst)
    except Exception as exc:                                     # noqa: BLE001
        # Sổ là lưới đỡ, không phải điều kiện xuất — một lỗi ghi sổ không được làm hỏng ảnh.
        _LOG.warning("người nghe chỗ giữ lỗi (bỏ qua): %s: %s", type(exc).__name__, exc)


def _dat_cho_xuat(thu_muc: Path, stem: str, fmt: str) -> tuple[Path, str, str, bool, int]:
    """
    GIỮ CHỖ NGUYÊN TỬ cho một tên file xuất — chống ghi-đè CHÉO LÔ (REL 27/08).

    `_ten_an_toan` + `da_dat` cũ chỉ canh TRONG một lô (gate4 của test_kenh_xuat.py): hai lô
    xuất khác nhau — chạy kế tiếp hay song song — cùng trỏ một thư mục ra vẫn đè file khách
    đã xuất, file của lô trước biến mất không một lời. Chính sách mới, TẤT ĐỊNH và an toàn
    đồng thời, KHÔNG phá tên dễ hiểu:

      · tên CHƯA tồn tại → giữ NGUYÊN VẸN từng ký tự — đường xuất hôm nay không đổi một bit;
      · tên ĐÃ tồn tại  → hậu tố đếm ` (2)`, ` (3)`… đúng lệ Finder/Explorer, người dùng nhìn
        là hiểu ngay «đây là bản sau của cùng tên», không phải một chuỗi random vô nghĩa;
      · mỗi ứng viên được ĐẶT CHỖ bằng `O_CREAT|O_EXCL` — nguyên tử ở tầng hệ file: hai tiến
        trình giành cùng tên thì đúng MỘT bên thắng, bên thua sang số kế. Không tồn tại cửa
        sổ «exists() rồi mới ghi» nào giữa hai bước — chính cửa sổ đó là chỗ mọi phép kiểm
        bằng exists() thua cuộc đua.

    Chỗ đã đặt là file 0 byte mang TÊN CUỐI; `_ghi_file_xuat` sẽ `os.replace` phần `.part`
    đè lên nó — đè chính chỗ mình đang giữ, không phải file của ai. Ghi hỏng thì
    `_tra_cho_xuat` trả chỗ, không đụng một file nào của lô khác. Mỗi tên đi lại qua
    `_ten_an_toan` để lưới tên-dài phủ luôn cả bản ` (n)`.

    Trả `(dst, tên dùng thật, tên đã xin, có cắt, lần)` — `lần ≥ 2` là tên đã phải đổi để
    tránh đè; kết quả xuất mang nó ra UI qua khoá `nameDeDup`.
    """
    for lan in range(1, _DAT_CHO_TOI_DA + 1):
        stem_lan = stem if lan == 1 else f"{stem} ({lan})"
        fname, requested_name, cat = _ten_an_toan(stem_lan, fmt)
        dst = thu_muc / fname
        try:
            os.close(os.open(dst, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644))
        except FileExistsError:
            continue                 # tên bị chiếm (file thật HOẶC chỗ lô khác giữ) → số kế
        except OSError as exc:
            # Đặt chỗ là lượt CHẠM ĐĨA đầu tiên của đường xuất — hai lớp dịch lỗi vốn đứng ở
            # `_ghi_file_xuat`/nơi gọi nay phải đứng cả ở đây: đường dẫn quá dài thành câu
            # chỉ đường (`_neu_duong_dan_dai` ném RuntimeError khi đúng bệnh, im khi không),
            # lỗi quyền TCC/chmod thành câu của `giai_thich_loi_quyen`.
            _neu_duong_dan_dai(dst, exc)
            cau = giai_thich_loi_quyen(exc, dst, dang_ghi=True)
            if cau is None:
                raise
            raise OSError(exc.errno, cau, str(dst)) from exc
        _bao_giu_cho(dst)
        return dst, fname, requested_name, cat, lan
    raise RuntimeError(f"Hơn {_DAT_CHO_TOI_DA} tên trùng «{stem}» trong {thu_muc} — "
                       f"dừng thay vì đếm vô tận")


def _tra_cho_xuat(dst: Path) -> None:
    """
    Trả một chỗ đã đặt mà KHÔNG ghi được — chỉ xoá khi file vẫn 0 byte, đúng dấu vân của chỗ
    `_dat_cho_xuat` vừa đặt. File đã có nội dung thì tuyệt đối không đụng: không phải chỗ của
    mình nữa. Lỗi dọn nuốt im lặng — đang trên đường ném lỗi ghi thật, một lỗi dọn phụ không
    được phép che nó.
    """
    try:
        if dst.stat().st_size == 0:
            dst.unlink()
    except OSError:
        pass


def _ghi_giu_cho(dst: Path, payload: np.ndarray, params_enc: list[int], fmt: str,
                 settings: dict[str, Any], exif_src: Path | None) -> bool:
    """
    `_ghi_file_xuat` cho một chỗ ĐÃ ĐẶT bằng `_dat_cho_xuat` — hỏng kiểu gì (ném hay trả
    False) cũng TRẢ CHỖ rồi mới lan lỗi. Thiếu bước này thì mỗi lượt ghi hỏng để lại một file
    0 byte mang tên hoàn chỉnh, và lượt xuất lại sau đó bị đẩy oan sang ` (2)`.
    """
    try:
        wrote = _ghi_file_xuat(dst, payload, params_enc, fmt, settings, exif_src)
    except BaseException:
        _tra_cho_xuat(dst)
        raise
    if not wrote:
        _tra_cho_xuat(dst)
    return wrote


def _thu_muc_mac_dinh() -> Path:
    """
    Thư mục xuất khi người dùng KHÔNG chọn `outputDir` — MỘT chỗ cho CẢ BA đường ghi
    (ảnh thường / collage / canvas), vì ba mặc định rẽ ba nẻo chính là nguồn của lỗi.

    LỆNH TRỰC TIẾP của Đại ca 07/08: «phải chọn OUTPUT FOLDER khi export, nếu không chọn thì
    mặc định xuất ra màn hình desktop». Bối cảnh của lệnh: lỗi «Blank canvas» — export báo
    xong mà không thấy ảnh đâu, vì canvas/collage thiếu `outputDir` rơi vào `HOME/retouched`
    (ảnh thường thì `<cạnh ảnh>/retouched`) — những thư mục không ai mở bao giờ. ĐỪNG «sửa
    lại cho đúng» về cạnh-ảnh-nguồn hay một subfolder gọn gàng hơn: gọn với dev, vô hình với
    người chụp studio. Desktop là chỗ duy nhất chắc chắn ĐẬP VÀO MẮT ngay sau khi export.

    Máy không có `~/Desktop` (headless, CI, Linux cấu hình lạ) thì rơi về HOME — vẫn một chỗ
    đoán được, và `mkdir` ở nơi gọi vẫn tự lo phần còn lại.
    """
    ban = Path.home() / "Desktop"
    return ban if ban.is_dir() else Path.home()


# ── TIẾN TRÌNH TRONG TỪNG ẢNH (07/08 — «thanh tiến trình nhìn fake») ─────────────────────────
# Engine trước chỉ báo per-ảnh (start/done): một ảnh 10-30 s là thanh đứng im chừng ấy rồi
# nhảy vèo — người dùng không phân biệt được «đang chạy» với «đã treo». Chữa bằng MỐC THÔ ở
# ranh giới các lời gọi lớn, KHÔNG cắm sâu vào `apply()`: đo % thật của từng bước là một dự
# án riêng, còn dăm mốc thô đã đổi «đứng im 25 giây» thành «nhích đều» — đủ cho mắt người
# tin là máy đang sống. Con số mốc (0.25/0.45/0.85…) vì thế là ƯỚC LƯỢNG cố ý, đừng tinh
# chỉnh theo một ảnh đo được — ảnh khác preset khác là tỉ trọng khác ngay.
#
# `cb(frac, giai_doan)` là hợp đồng MỘT CHIỀU và KHÔNG BAO GIỜ được giết export: tiến trình
# là trang trí, một cb hỏng làm hỏng một lượt xuất 30 giây là đổi lỗi hiển thị lấy lỗi mất
# file. Nên mọi lời bắn đi qua `_bao` — nuốt sạch lỗi từ cb, kể cả khi cb là đồ của tests.
#
# MỘT CHIỀU RƯỠI (EN-06, 22/08): cb được phép TRẢ LỜI `False` = «dừng đi». Trước đây nút Huỷ
# chỉ được worker kiểm GIỮA hai ảnh — ảnh cận mặt 40–180 s đang chạy thì nút Huỷ trông như
# chết. Nay `_bao` ném `Cancelled` khi cb trả đúng `False` (không phải None/0 — mọi cb cũ
# không trả gì vẫn là «tiếp tục»), và `_render_full` cắm `_bao` vào `progress` của `apply()`
# nên mỗi ranh giới bước (color/blemish/wrinkle/…) là một điểm dừng: huỷ đáp ứng trong ≤ một
# bước thay vì cả ảnh. Đường thành công KHÔNG đổi một bit: `progress` chỉ được gọi, không
# được đọc. `Cancelled` là ngoại lệ RIÊNG (không phải Exception con của lỗi xử lý) để worker
# phân biệt «người dùng dừng» với «ảnh hỏng» — ảnh bị huỷ không vào `skipped`, không ghi file.


class Cancelled(RuntimeError):
    """Người dùng huỷ lô giữa chừng một ảnh — không phải lỗi, không ghi file."""


#: Thứ tự các mốc `step()` trong `apply()` (xem `_stages`) → dải tiến trình 0,45→0,85 cho
#: thanh «chỉnh sửa». Bước lạ (thêm sau) giữ nguyên frac gần nhất — không vỡ, và vì KHÔNG VỠ nên nó
#: im: `vanep` (bản 4) đã từng sống thiếu ở đây mà không ai hay. Từ HM-RT-32 máy canh cả hai chiều
#: (tên `step()` ⟺ tên trong tuple) — `tests/test_khai_buoc.py`, gate `check:retouch:khai-buoc`.
# Thứ tự ở đây là thứ tự của công thức bản 1, CỘNG các bước chỉ bản mới có, chèn đúng chỗ chúng chạy
# (`vanep`: sau `vamun`, trước `color`). Bản 2+ thì `face` và `vamun` bắn sớm hơn chỗ chúng
# đứng trong tuple — thanh tiến trình chỉ đứng yên một quãng chứ không lùi, vì công thức dưới lấy
# `max` với giá trị cũ. Cosmetic.
_BUOC_APPLY = ("anchor", "geometry", "heal", "vamun", "vanep", "color", "localadj", "noise", "face", "defringe", "restore", "tone",
               "blemish", "wrinkle", "smooth", "shine", "dodgeburn", "contrast", "makeup", "grain",
               "body", "hair", "lighting", "reshape", "liquify", "background", "hoanthien",
               "sharpen")


def _bao(cb: Any | None, frac: float, giai_doan: str) -> None:
    if cb is None:
        return
    try:
        tiep = cb(float(frac), giai_doan)
    except Exception:                        # noqa: BLE001 — xem khối trên: cb không được giết export
        return
    if tiep is False:
        raise Cancelled(f"huỷ ở bước «{giai_doan}»")


def _moc_apply(cb: Any | None):
    """`progress` cho `apply()` trên đường xuất: mỗi bước một tick «chỉnh sửa» + điểm huỷ."""
    if cb is None:
        return None
    cuoi = [0.45]

    def _buoc(ten: str) -> None:
        # `max`: đuôi `apply` chạy lại «geometry» SAU sharpen — thanh không được tụt lùi.
        if ten in _BUOC_APPLY:
            cuoi[0] = max(cuoi[0], 0.45 + 0.40 * _BUOC_APPLY.index(ten)
                          / max(len(_BUOC_APPLY) - 1, 1))
        _bao(cb, cuoi[0], "chỉnh sửa")
    return _buoc


#: Cầu cb cho đường COLLAGE: pixel từng ô đi qua `_render_full`, nhưng lời gọi nằm trong
#: `collage.render_collage` — module đó không nhận cb (và không nên nhận: nó là tầng pixel,
#: không phải tầng job). Gửi qua thread-local: `_render_collage_file` treo cb trước khi gọi
#: ghép, `_render_full` nhặt khi không được trao tận tay. Thread-local chứ KHÔNG phải biến
#: module: `render_tile` (luồng HTTP) chạy `_render_full` song song với worker export — một
#: biến chung là ô soi 1:1 của người này bắn tick vào thanh tiến trình của người kia.
_CAU_CB = threading.local()
# File xuất trước đây KHÔNG mang một byte metadata nào — cv2.imencode chỉ nén pixel. Hệ quả
# người dùng thấy: phần mềm in/CMS coi file «không hồ sơ màu» và tự đoán, còn khách hàng mất
# sạch thông số chụp. Hai việc, hai luật:
#   · ICC  — pixel đã được `core.imread` chuẩn hoá về sRGB ngay lúc đọc, nên hồ sơ ĐÚNG duy
#            nhất để khai là sRGB. Khai ra thay vì bắt phần mềm đọc đoán.
#   · EXIF — chép từ ảnh GỐC, đặt lại Orientation=1 (pixel đã xoay lúc đọc — giữ cờ cũ là
#            phần mềm đọc xoay THÊM lần nữa), bỏ tag kích thước cũ khi lệch khổ file mới.
# JPEG giữ NGUYÊN encoder pixel (cv2) rồi CHÈN segment APP1/APP2 vào byte stream — đổi sang
# Pillow encode là đổi pixel của mọi file xuất, đúng thứ các phép so sha256 trong tests cấm.
# PNG thì Pillow ghi lại từ CHÍNH mảng pixel (lossless nên trùng bit), chấp nhận chậm hơn cv2.
# MỌI lỗi metadata → ghi file trơn như cũ + một dòng log; metadata là phần phụ, nó không bao
# giờ được phép làm hỏng một lần export. Cửa thoát hiểm: `settings["metadata"] is False`.
#
# X7 CÓ THÊM MỘT VAN — `settings["exifOut"]` (mũi X, 23/08). Chữ «chép từ ảnh GỐC» ở trên là
# VÔ ĐIỀU KIỆN cho tới hôm nay, và nó chép cả MakerNote: 29 698 byte trên ảnh demo, trong đó
# có SỐ SERI THÂN MÁY đọc thẳng ra được. Ba mức `copy`/`sach`/`strip` sống ở `exif.chuan_muc`
# + `exif.loc_sach` — đọc khối chú thích ở ĐẦU đoạn ấy trong `retouch/exif.py` trước khi đụng
# vào, nó chứa các con số đo được và lý do danh sách trắng. Ở đây chỉ cần nhớ hai điều:
#   · vắng `exifOut` ⇒ `copy` ⇒ KHÔNG một byte nào của file xuất đổi so với trước mũi X;
#   · van là của TỪNG KÊNH khi lô đi theo `settings.kenh[]` (`_ghi_theo_kenh` chồng giá trị
#     của kênh lên settings) — gallery/social đi `sach` trong khi kênh IN cùng lô vẫn `copy`.

#: Hồ sơ sRGB dựng MỘT lần cho cả phiên (LittleCMS ~3 KB — vừa gọn một segment APP2).
_SRGB_ICC: "bytes | None" = None
_SRGB_ICC_DA_THU = False


def _srgb_icc() -> bytes | None:
    global _SRGB_ICC, _SRGB_ICC_DA_THU
    if not _SRGB_ICC_DA_THU:
        try:
            from PIL import ImageCms
            raw = bytearray(ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes())
            # LittleCMS đóng dấu NGÀY-GIỜ tạo hồ sơ vào header (dateTimeNumber, byte 24–35):
            # hai phiên engine cho hai profile khác byte → cùng ảnh cùng params mà file xuất
            # đổi sha256 giữa hai lần chạy, vỡ mọi phép so «sha làm chứng» của repo. Xoá dấu
            # ngày về 0 — trường này thuần thông tin, phần mềm đọc màu không dùng.
            if len(raw) >= 36:
                raw[24:36] = b"\x00" * 12
            _SRGB_ICC = bytes(raw)
        except Exception:                                      # noqa: BLE001
            _SRGB_ICC = None                                   # thiếu LittleCMS: file trơn như cũ
        _SRGB_ICC_DA_THU = True
    return _SRGB_ICC


def _muc_exif(settings: dict[str, Any]) -> str:
    """Mức EXIF của file xuất — `copy` khi settings không nói gì. Xem `retouch/exif.py`."""
    return exif_mod.chuan_muc(settings.get("exifOut"))


def _exif_nguon(src: Path, out_w: int, out_h: int, muc: str = "copy"):
    """
    EXIF của ảnh gốc, đã dọn cho KHỚP file xuất — trả `PIL.Image.Exif` hoặc None.

    · Orientation (274) đặt lại 1: mọi đường đọc của engine đã áp cờ xoay vào pixel, giữ cờ
      gốc là ảnh xuất bị xoay HAI lần ở phần mềm đọc EXIF nghiêm túc.
    · Tag kích thước (IFD0 256/257, ExifIFD 40962/40963) bỏ đi khi LỆCH khổ file mới — khổ
      xuất hầu như luôn khác khổ chụp (resize/crop), một con số sai tệ hơn không có con số.
    · `muc` (mũi X): `copy` nguyên văn · `sach` bỏ MakerNote/seri/GPS · `strip` chỉ Orientation.
      `strip` KHÔNG mở file nguồn — nó không cần đọc gì của ảnh gốc, và một `Image.open` bỏ đi
      trên mỗi kênh của mỗi ảnh trong lô 300 tấm là một lượt I/O bỏ đi thật.
    Nuốt mọi lỗi và trả None: ảnh không có EXIF (PNG, ảnh đã strip) là chuyện bình thường,
    không phải sự cố — cùng lệ với `exif.read` của `/analyze`.
    """
    if muc == "strip":
        try:
            return exif_mod.exif_toi_thieu()
        except Exception:                                      # noqa: BLE001
            return None
    try:
        from PIL import Image
        Image.MAX_IMAGE_PIXELS = None
        with Image.open(str(src)) as im:
            ex = im.getexif()
        if not ex:
            return None
        if muc == "sach":
            # LỌC TRƯỚC phần dọn khổ/orientation bên dưới: hai phép ấy chạy trên đúng những thẻ
            # còn sống, và nếu danh sách trắng có ngày nào đó thả 256/257 thì chúng vẫn được dọn.
            exif_mod.loc_sach(ex)
        ex[274] = 1
        for tag, muon in ((256, out_w), (257, out_h)):
            if tag in ex:
                try:
                    if int(ex[tag]) != muon:
                        del ex[tag]
                except (TypeError, ValueError):
                    del ex[tag]
        ifd = ex.get_ifd(0x8769)
        for tag, muon in ((40962, out_w), (40963, out_h)):
            if tag in ifd:
                try:
                    if int(ifd[tag]) != muon:
                        del ifd[tag]
                except (TypeError, ValueError):
                    del ifd[tag]
        return ex
    except Exception:                                          # noqa: BLE001
        return None


def _chen_app_jpeg(jpg: bytes, exif, icc: bytes | None) -> bytes:
    """
    Chèn APP1(EXIF)/APP2(ICC) vào byte stream JPEG NGAY SAU SOI — encoder pixel không đổi.

    Trần 65535 là của ĐỊNH DẠNG (độ dài segment là uint16, tính cả 2 byte của chính nó):
    EXIF quá trần thì thử bỏ MakerNote (37500 — blob riêng của hãng máy, chỉ phần mềm hãng
    đọc được, và chính nó là thứ phình), vẫn quá thì bỏ hẳn EXIF. Một segment vỡ trần là
    file JPEG rách — tệ hơn nhiều so với thiếu metadata.
    """
    import struct
    if jpg[:2] != b"\xff\xd8":
        return jpg                                # không phải JPEG thì không đụng vào
    seg = b""
    if exif is not None:
        eb = exif.tobytes()                       # Pillow đã kèm sẵn header "Exif\0\0"
        if len(eb) + 2 > 0xFFFF:
            try:
                exif.get_ifd(0x8769).pop(37500, None)
                eb = exif.tobytes()
            except Exception:                      # noqa: BLE001, S110
                pass
        if len(eb) + 2 <= 0xFFFF:
            seg += b"\xff\xe1" + struct.pack(">H", len(eb) + 2) + eb
    if icc:
        pl = b"ICC_PROFILE\x00\x01\x01" + icc      # chunk 1/1 — sRGB nhỏ, một segment là đủ
        if len(pl) + 2 <= 0xFFFF:
            seg += b"\xff\xe2" + struct.pack(">H", len(pl) + 2) + pl
    if not seg:
        return jpg
    # Chèn SAU APP0(JFIF) nếu cv2 đã đặt nó ngay sau SOI: JFIF đòi APP0 đứng sát SOI, còn các
    # parser dễ tính đọc kiểu nào cũng được — tôn trọng kẻ nghiêm nhất thì không ai phàn nàn.
    vi = 2
    if len(jpg) >= 4 and jpg[2:4] == b"\xff\xe0":
        vi = 4 + int.from_bytes(jpg[4:6], "big")
    return jpg[:vi] + seg + jpg[vi:]


#: Chroma subsampling của JPEG xuất — `settings["jpegChroma"]`: "444" | "420" | vắng/"auto".
#: auto = 4:4:4 khi quality ≥ ngưỡng này, 4:2:0 dưới đó (đổi ngưỡng là đổi sha file xuất).
_JPEG_444_TU_QUALITY = 90


def _params_ghi(fmt: str, settings: dict[str, Any]) -> list[int]:
    """
    Tham số `cv2.imencode` cho file XUẤT — một chỗ cho cả ba đường (ảnh đơn, collage, canvas).

    JPEG 4:4:4 (EN-07, 22/08): cv2 mặc định chroma 4:2:0 kể cả quality 95 — kênh màu bị thu
    1/2 mỗi chiều rồi nội suy lại, mép môi đỏ/áo xanh trên da lệch tới 22/255 ở Cr/Cb (đo
    encode lại 44,8 MP: 4:2:0 5,0 MB/54 ms · 4:4:4 6,5 MB/86 ms, lệch còn 11/255). Đồ giao
    khách của studio ở quality ≥ 90 nên là 4:4:4 như Photoshop/Lightroom ở mức cao; dưới 90
    người dùng đã chọn «nhẹ file», giữ 4:2:0. `jpegChroma` cho app ép hẳn một bên.

    ĐÂY LÀ ĐỔI SHA FILE XUẤT CÓ CHỦ ĐÍCH: mọi phép so «trùng bit file JPEG cũ↔mới» từ trước
    22/08 hết hiệu lực; thước mới (tests/test_jpeg_444.py): PNG xuất trùng bit, JPEG decode
    ra lệch ≤ ngưỡng so với PNG và nhỏ hơn hẳn bản 4:2:0. PNG không đụng — vẫn nén mức 4.
    """
    if fmt in ("jpg", "jpeg"):
        q = int(settings.get("quality", 95))
        chon = str(settings.get("jpegChroma") or "auto").lower()
        bon44 = (chon == "444") if chon in ("444", "420") else (q >= _JPEG_444_TU_QUALITY)
        return [cv2.IMWRITE_JPEG_QUALITY, q,
                cv2.IMWRITE_JPEG_SAMPLING_FACTOR,
                (cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444 if bon44 else cv2.IMWRITE_JPEG_SAMPLING_FACTOR_420)]
    if fmt == "png":
        return [cv2.IMWRITE_PNG_COMPRESSION, 4]
    if fmt == "tif":
        # LZW (5): không mất, 45 MP 16-bit ≈ 150–200 MB thay vì 270 MB thô; Photoshop/
        # Lightroom/Capture One đọc được hết. Không dùng ZIP (8) — cv2 bản này nén chậm hơn.
        return [cv2.IMWRITE_TIFF_COMPRESSION, 5]
    return []


def to_u16(img: np.ndarray) -> np.ndarray:
    """float32 0..1 → uint16 0..65535, có clip — cho TIFF 16-bit (EN-08)."""
    return np.clip(np.asarray(img, np.float32) * 65535.0 + 0.5, 0, 65535).astype(np.uint16)


#: Các tag cấu trúc / con trỏ của TIFF IFD0 mà `cv2.imencode('.tif')` sở hữu hoặc tự gắn riêng —
#: KHÔNG được chép từ EXIF ảnh nguồn sang IFD0 của TIFF xuất (tránh hỏng giải mã pixel hoặc con trỏ treo).
_TIFF_TAG_CAU_TRUC: frozenset[int] = frozenset({
    254, 255, 256, 257, 258, 259, 262, 266,
    273, 277, 278, 279, 280, 281, 284, 317,
    320, 322, 323, 324, 325, 330, 338, 339,
    340, 341, 513, 514, 529, 530, 531, 532,
    34665, 34675, 34853, 40965,
})


def _dong_ifd_tiff(muc: dict[int, Any], offset: int, group: int | None = None,
                   bo_qua: frozenset[int] = frozenset()) -> bytes:
    """Đóng một từ điển tag EXIF thành byte IFD little-endian tại `offset` (chịu lỗi từng tag lạ)."""
    from PIL import TiffImagePlugin

    def _tao() -> TiffImagePlugin.ImageFileDirectory_v2:
        ifd = TiffImagePlugin.ImageFileDirectory_v2(group=group)
        ifd._endian = "<"
        return ifd

    ifd = _tao()
    cap: list[tuple[int, Any]] = []
    for k, v in muc.items():
        if k in bo_qua:
            continue
        cap.append((k, v))
        try:
            ifd[k] = v
        except Exception:                                   # noqa: BLE001
            pass
    if len(ifd) == 0:
        return b""
    try:
        return ifd.tobytes(offset)
    except Exception:                                       # noqa: BLE001
        # Một tag lạ của hãng làm vỡ `tobytes` ⇒ lọc từng tag để không mất cả khối EXIF sạch.
        sach = _tao()
        for k, v in cap:
            thu = _tao()
            try:
                thu[k] = v
                thu.tobytes(offset)
                sach[k] = v
            except Exception:                               # noqa: BLE001
                continue
        return sach.tobytes(offset) if len(sach) > 0 else b""


def _chen_meta_tiff(buf: bytes, icc: bytes | None, exif: Any | None = None) -> bytes:
    """
    Chèn ICC (34675) + EXIF (IFD0 metadata + ExifIFD 34665 + GPSInfo 34853) vào TIFF classic
    little-endian mà cv2 vừa encode — không chạm byte pixel 16-bit.

    cv2 không ghi ICC/EXIF, Pillow không ghi RGB 16-bit, tifffile không có trong venv — nên tự
    vá IFD: giữ nguyên mọi entry cấu trúc của cv2, chép thêm ICC + các sub-IFD EXIF/GPS + tag
    metadata IFD0 không xung đột, sắp lại theo tag tăng dần ở cuối file và trỏ header về IFD mới.
    Gặp TIFF không phải classic little-endian (big-endian, BigTIFF) thì trả nguyên buf.
    """
    import struct
    if (not icc and exif is None) or len(buf) < 8 or buf[:4] != b"II*\x00":
        return buf
    if len(buf) > 0xFFFF0000:
        return buf
    try:
        (ifd0,) = struct.unpack_from("<I", buf, 4)
        (n,) = struct.unpack_from("<H", buf, ifd0)
        raw_ents = [buf[ifd0 + 2 + 12 * i: ifd0 + 14 + 12 * i] for i in range(n)]
        (nxt,) = struct.unpack_from("<I", buf, ifd0 + 2 + 12 * n)
        da_co = {struct.unpack_from("<H", e, 0)[0] for e in raw_ents}

        out = bytearray(buf)
        ents = list(raw_ents)
        doi = False

        if icc and 34675 not in da_co:
            if len(out) % 2:
                out += b"\x00"                              # offset TIFF phải chẵn
            off_icc = len(out)
            out += icc
            if len(out) % 2:
                out += b"\x00"
            # UNDEFINED (7), count = len(icc), trỏ tới off_icc
            ents.append(struct.pack("<HHII", 34675, 7, len(icc), off_icc))
            da_co.add(34675)
            doi = True

        if exif is not None:
            try:
                # 1. Sub-IFD chuẩn: ExifIFD (0x8769) và GPSInfo (0x8825) — nếu có và chưa tồn tại.
                for sub_tag in (0x8769, 0x8825):
                    if sub_tag in da_co:
                        continue
                    sub_dict = exif.get_ifd(sub_tag)
                    if not sub_dict:
                        continue
                    if len(out) % 2:
                        out += b"\x00"
                    sub_off = len(out)
                    sub_bytes = _dong_ifd_tiff(
                        dict(sub_dict),
                        sub_off,
                        group=sub_tag,
                        bo_qua=frozenset({0x8769, 0x8825, 0xA005}),
                    )
                    if not sub_bytes:
                        continue
                    out += sub_bytes
                    if len(out) % 2:
                        out += b"\x00"
                    ents.append(struct.pack("<HHII", sub_tag, 4, 1, sub_off))
                    da_co.add(sub_tag)
                    doi = True

                # 2. Metadata IFD0 (Make, Model, Orientation=1, DateTime, Artist, Copyright, DPI…).
                bo_ifd0 = _TIFF_TAG_CAU_TRUC | da_co
                if len(out) % 2:
                    out += b"\x00"
                meta_off = len(out)
                meta_bytes = _dong_ifd_tiff(dict(exif), meta_off, group=None, bo_qua=bo_ifd0)
                if meta_bytes:
                    (mn,) = struct.unpack_from("<H", meta_bytes, 0)
                    out += meta_bytes
                    if len(out) % 2:
                        out += b"\x00"
                    for i in range(mn):
                        ents.append(meta_bytes[2 + 12 * i: 14 + 12 * i])
                    doi = True
            except Exception:                               # noqa: BLE001
                # Lỗi riêng nhánh EXIF không được làm mất ICC đã ghép.
                pass

        if not doi:
            return buf
        if len(out) % 2:
            out += b"\x00"
        if len(out) > 0xFFFF0000:
            return buf
        off_ifd = len(out)
        ents.sort(key=lambda e: struct.unpack_from("<H", e, 0)[0])
        out += struct.pack("<H", len(ents)) + b"".join(ents) + struct.pack("<I", nxt)
        struct.pack_into("<I", out, 4, off_ifd)
        return bytes(out)
    except Exception:                                       # noqa: BLE001
        return buf


def _chen_icc_tiff(buf: bytes, icc: bytes | None) -> bytes:
    """Chèn tag ICC (34675) vào TIFF classic little-endian (tương thích ngược cho caller cũ)."""
    return _chen_meta_tiff(buf, icc, None)


def _ghi_file_xuat(dst: Path, payload: np.ndarray, params_enc: list[int], fmt: str,
                   settings: dict[str, Any], exif_src: Path | None) -> bool:
    """
    Ghi file xuất KÈM metadata — xem khối ghi chú X7 ngay trên. `exif_src=None` = chỉ ICC
    (collage/canvas không có MỘT ảnh gốc nào là «nguồn EXIF» của file).

    Lỗi ĐĨA (OSError) ném thẳng cho nơi gọi — hết chỗ, đường dẫn dài là lỗi export thật và
    đã có `_neu_duong_dan_dai` ở đó chờ sẵn; mọi lỗi khác của nhánh metadata rơi về `imwrite`
    trơn. Ghi bằng `write_bytes`/Pillow (API Python) nên vẫn an toàn unicode đúng như lời hứa
    `tofile` của `core.imwrite`.
    """
    if settings.get("metadata") is False:
        return imwrite(dst, payload, params_enc)
    # `part` khai ngoài try để hai khối except dọn được mảnh ghi dở — cùng khuôn với
    # core.imwrite: đầy đĩa giữa chừng không được để lại «ANH.jpg.part» mồ côi cạnh chỗ
    # 0-byte đã trả (mũi soát SE2 27/08 bắt được lỗ này trên cả ba nhánh metadata).
    part = None
    try:
        if payload.ndim != 3 or payload.shape[2] not in (3, 4):
            return imwrite(dst, payload, params_enc)
        out_h, out_w = payload.shape[:2]
        icc = _srgb_icc()
        # `exif_src is None` (collage/canvas) vẫn là KHÔNG CÓ EXIF ở cả ba mức: một tấm ghép từ
        # nhiều ảnh không có «ngày chụp» nào là thật, và `strip` trên nó chẳng chặn được gì —
        # nó vốn đã câm. Một nhánh riêng ở đây chỉ để dán 32 byte orientation vào là một nhánh
        # nữa phải nhớ khi đọc lại.
        exif = (_exif_nguon(exif_src, out_w, out_h, _muc_exif(settings))
                if exif_src is not None else None)
        if fmt == "tif":
            # TIFF 16-bit (EN-08): cv2 encode LZW từ uint16 rồi vá ICC sRGB + EXIF (IFD0 +
            # ExifIFD + GPS theo `exifOut`) vào IFD. Atomic như hai đường kia.
            ok, buf = cv2.imencode(".tif", payload, params_enc)
            if not ok:
                return False
            dst.parent.mkdir(parents=True, exist_ok=True)
            part = dst.with_name(dst.name + ".part")
            ghi_ben(dst, _chen_meta_tiff(buf.tobytes(), icc, exif), part)
            return True
        if fmt in ("jpg", "jpeg"):
            ok, buf = cv2.imencode(".jpg", payload, params_enc)
            if not ok:
                return False
            dst.parent.mkdir(parents=True, exist_ok=True)
            # Atomic như core.imwrite (17/08): .part cùng thư mục + os.replace — shutdown giữa
            # lô không để lại JPEG cụt mang tên hoàn chỉnh.
            part = dst.with_name(dst.name + ".part")
            ghi_ben(dst, _chen_app_jpeg(buf.tobytes(), exif, icc), part)
            return True
        if fmt == "png":
            from PIL import Image
            rgb = cv2.cvtColor(payload, cv2.COLOR_BGRA2RGBA if payload.shape[2] == 4
                               else cv2.COLOR_BGR2RGB)
            dst.parent.mkdir(parents=True, exist_ok=True)
            # `compress_level=4` khớp đúng nấc IMWRITE_PNG_COMPRESSION 4 của đường cv2 —
            # cùng nấc thì dung lượng không đổi bậc, chỉ đổi người nén; pixel thì lossless
            # nên trùng bit theo định nghĩa.
            # `.part` + os.replace: PIL ghi trực tiếp cũng hở đúng cửa sổ cụt-file như hai
            # đường kia — atomic cả ba, không nhánh nào là ngoại lệ.
            part = dst.with_name(dst.name + ".part")
            Image.fromarray(rgb).save(str(part), format="PNG", compress_level=4,
                                      icc_profile=icc,
                                      **({"exif": exif} if exif is not None else {}))
            chot_file_ben(part, dst)
            return True
    except OSError as exc:
        # SH-08: quyền ghi bị chặn (TCC/chmod) → câu chỉ đường thay errno tiếng Anh; OSError
        # khác (đầy đĩa, đường dẫn dài) ném nguyên cho `_neu_duong_dan_dai` ở nơi gọi.
        # Giữ errno/filename trên lỗi mới để service.py vẫn nhận ra đây là lỗi quyền GHI.
        if part is not None:
            try:
                part.unlink(missing_ok=True)
            except OSError:
                pass  # đĩa đã hỏng tới mức không xoá nổi — lỗi gốc bên dưới quan trọng hơn
        cau = giai_thich_loi_quyen(exc, dst, dang_ghi=True)
        if cau is None:
            raise
        raise OSError(exc.errno, cau, str(dst)) from exc
    except Exception as exc:                                   # noqa: BLE001
        if part is not None:
            try:
                part.unlink(missing_ok=True)
            except OSError:
                pass
        _LOG.warning("metadata xuất hỏng (%s: %s) — ghi file trơn không metadata",
                     type(exc).__name__, exc)
    return imwrite(dst, payload, params_enc)


class FullRender(NamedTuple):
    """
    Kết quả của `_render_full` — PIXEL của bản xuất, cùng mấy thứ nặng đã đo trên đường đi.

    Trả kèm `faces` / `subject_alpha` / `skin_field` / `anchor` không phải để tiện tay: nhánh
    PNG-nền-trong-suốt của `render_file` cần ĐÚNG bốn thứ ấy để dựng kênh alpha. Đo lại lần hai
    ở đó là hai lần trả chín giây BiRefNet, và tệ hơn: mặt nạ trong file có thể lệch mặt nạ
    vừa dùng để ghép nền.
    """
    out: np.ndarray
    meta: dict[str, Any]
    faces: list
    subject_alpha: Any
    skin_field: Any
    anchor: Any
    #: Ảnh NGUỒN đã đọc (chưa qua một bước nào). Nhánh PNG trong suốt dựng alpha trên khổ của
    #: nó và lấy mẫu màu từ nó. KHÔNG được đệm lại ở đâu: ở 44.8 MP đây là 537 MB float32.
    bgr: np.ndarray


def _load_size_for(photo: dict[str, Any], settings: dict[str, Any]) -> int | None:
    """
    Khổ nạp ảnh cho MỘT ảnh của MỘT job — `None` = khổ gốc (đường thường / Full quality).

    Tách ra khỏi `render_file` vì từ 03/08 có HAI người gọi cùng một phép tính: `render_file`
    (để nạp thật) và `warm_load` (để luồng ủ của hàng đợi nạp TRƯỚC ảnh kế). Hai bản chép tay
    của cùng logic fast/crop là hai bản sẽ lệch — và lệch ở đây là luồng ủ decode một khổ không
    ai dùng: vô hại về pixel nhưng phí đúng 1,8 s nó sinh ra để tiết kiệm.

    BẪY CROP giữ nguyên từ bản gốc trong `render_file`: xem chú thích ở đó (nạp DƯ theo khung
    cắt, +20% khi có xoay).
    """
    long_edge = _export_long_edge(settings)
    if not (bool(settings.get("fastResize")) and long_edge is not None):
        return None
    load_size = int(long_edge)
    crop_raw = (photo.get("params") or {}).get("crop") or {}
    rect = crop_raw.get("rect")
    if isinstance(rect, (list, tuple)) and len(rect) == 4:
        frac = float(min(max(rect[2], 1e-3), 1.0, max(rect[3], 1e-3)))
        if frac < 1.0:
            load_size = int(np.ceil(long_edge / frac))
    if float(crop_raw.get("angle") or 0.0) != 0.0:
        load_size = int(np.ceil(load_size * 1.2))
    return load_size


#: KHO Ủ DECODE — đúng MỘT suất, cho hàng đợi export chồng lấn decode ảnh i+1 lên xử lý ảnh i.
#:
#: Decode 45 MP mất ~1,8 s và chỉ ăn MỘT nhân (libjpeg), trong khi `apply()` đang bận các nhân
#: còn lại — hai việc gần như không giẫm nhau, nên chồng lấn là 1,8 s/ảnh nhặt được gần miễn
#: phí (đường «Nhanh» 3,2 s/ảnh thì đó là hơn một nửa). MỘT suất chứ không phải một cache:
#: float32 khổ gốc là 537 MB, giữ hai suất là +1 GB đỉnh RAM trên một đường vốn đã đo 7,3 GB.
#: `pop` chứ không `get` — người tiêu thụ lấy là kho trống, dữ liệu không bao giờ dùng hai lần
#: nên không có chuyện ảnh ủ bị bước sau sửa tại chỗ rồi ảnh hưởng lần dùng kế.
_WARM_LOCK = threading.Lock()
#: Giá trị là `(dữ_liệu_decode, số_hiệu_bản)` chứ KHÔNG phải dữ liệu trần — xem `warm_load`.
_WARM: dict[tuple[str, int | None],
            tuple[tuple[np.ndarray, dict[str, Any]], tuple]] = {}


def warm_load(photo: dict[str, Any], settings: dict[str, Any]) -> None:
    """
    Pre-decodes one photo of a job — called from the queue's WORKER thread (`Jobs._run`) and
    swallows every error: a broken photo is reported in the right place when its own
    `render_file` loads it and raises.

    A WARM SLOT CARRIES THE FILE VERSION SEEN AT DECODE TIME (`source_revision`; the other half
    of the source-change check in `check_source`). This path does NOT go through `check_source` (and
    must not: it runs on a worker thread, and that call would drop the cache of a photo being
    rendered), so without the version a file overwritten AFTER warming was exported with OLD
    pixels — exactly the main flow "import folder → select all → export", where a photo never
    shown on screen only gets its first mark from `check_source` in `_render_full` and nothing is
    invalidated (measured: exported mean 183.1293 vs a clean render of 168.2941).
    `_load_or_warm` compares the version when TAKING the slot with the version recorded at warm
    time — a mismatch drops the slot and reloads. Cost: one `os.stat` (p50 4.79 µs) on an export
    path measured at 26 211 ms/photo at 45 MP.

    `stat` is read BEFORE decoding, not after, and that order is the point: if the file is
    overwritten DURING decode, a stat taken afterwards matches the NEW file while the pixels read
    are the OLD ones — a wrong slot with correct paperwork. Stat-before makes that case mismatch
    ⇒ dropped, i.e. it fails SAFE (one extra decode, never a wrong photo).
    """
    try:
        gm = giai_ma_sau.che_do_giai_ma(photo["path"], photo.get("params"))
        key = (str(Path(photo["path"])), _load_size_for(photo, settings)) + ((gm,) if gm else ())
        with _WARM_LOCK:
            if key in _WARM:
                return
        rev = source_revision(key[0])
        if not rev:
            return          # không stat được thì không ủ — không có gì để đối chiếu lúc dùng
        data = _load(key[0], key[1], **giai_ma_sau.kw(gm))
        with _WARM_LOCK:
            _WARM.clear()          # một suất — suất cũ chưa ai lấy nghĩa là không ai cần nữa
            _WARM[key] = (data, rev)
    except Exception:                                              # noqa: BLE001
        pass


def warm_clear() -> None:
    """Job kết thúc thì kho phải trống — 537 MB nằm chờ một ảnh không bao giờ tới là rò RAM."""
    with _WARM_LOCK:
        _WARM.clear()


def _load_or_warm(src: Path, load_size: int | None,
                  giai_ma: str = "") -> tuple[np.ndarray, dict[str, Any]]:
    """`_load`, nhưng nhặt suất ủ nếu khớp CHÍNH XÁC (path, khổ) VÀ file trên đĩa vẫn là đúng
    bản đã decode (so `source_revision` với số hiệu ghi lúc ủ — xem `warm_load`). Khoá và số
    hiệu cùng khớp thì dữ liệu trùng bit với tự nạp — `_load` là hàm thuần theo (path, size) —
    nên đường xuất không đổi pixel; lệch số hiệu thì suất ủ là ảnh CŨ, vứt và tự nạp lại."""
    # Chế độ giải mã vào khoá CHỈ khi khác rỗng — công thức 1–6 giữ đúng khoá hai phần như cũ.
    with _WARM_LOCK:
        hit = _WARM.pop((str(src), load_size) + ((giai_ma,) if giai_ma else ()), None)
    if hit is not None:
        data, rev = hit
        if rev == source_revision(src):
            return data
    return _load(src, load_size, **giai_ma_sau.kw(giai_ma))


def _canh_goc(meta: "dict[str, Any] | None") -> "int | None":
    """Cạnh dài ẢNH GỐC từ `meta` của `_load` (HM-RT-20, cho `sharpen.sigma_rl`). Thiếu khổ (meta giả của test,
    người gọi trần) ⇒ `None` = «khung này là ảnh gốc» — chiều lệch AN TOÀN duy nhất ở đường xuất."""
    try:
        return max(int(meta["width"]), int(meta["height"])) if meta else None
    except (KeyError, TypeError, ValueError):
        return None


def _render_full(src: Path, p: RetouchParams, t: EngineTuning,
                 load_size: int | None = None,
                 cb: Any | None = None) -> FullRender:
    """
    PIXEL CỦA BẢN XUẤT — MỘT CỬA DUY NHẤT, dùng chung cho `render_file` và `render_tile`.

    ==========================================================================================
    VÌ SAO NÓ ĐƯỢC TÁCH RA THÀNH HÀM RIÊNG
    ==========================================================================================
    Nút «100%» hứa với thợ ảnh một điều rất hẹp: *"cái bạn đang soi CHÍNH LÀ cái sẽ ra file"*.
    Lời hứa đó chỉ giữ được nếu ô soi và file xuất đi qua **cùng một đoạn mã**. Chép lại chuỗi
    gọi `apply(...)` sang một hàm thứ hai là hẹn giờ cho đúng loại lỗi tệ nhất repo này có:
    ai đó sửa một đối số ở `render_file` (đã xảy ra hai lần — `needs_matte` và `reshape_caches`
    dựng trên `bgr`), quên hàm kia, và ô soi bắt đầu nói dối một cách im lặng.

    Nên đây không phải "dọn dẹp cho gọn". Đây là ràng buộc: **mọi thay đổi về pixel của bản
    xuất phải nằm trong hàm này**, và nhờ vậy `render_tile` không thể lệch dù chỉ một bit.

    `load_size` = None ⇒ khổ GỐC (đường thường và đường ô soi). Chỉ nút «Nhanh» của tab Xuất
    truyền số — xem `render_file`.

    `cb(frac, giai_doan)` — mốc tiến trình THÔ (xem khối `_bao`), chỉ bắn ở ranh giới các
    lời gọi lớn, không đổi một pixel nào. Không trao tận tay thì nhặt từ cầu `_CAU_CB`
    (đường collage); cả hai đều vắng thì toàn bộ là không-làm-gì — đường ô soi 1:1 và mọi
    caller cũ giữ nguyên từng bit hành vi.
    """
    if cb is None:
        cb = getattr(_CAU_CB, "cb", None)
    # ── CỬA SỐ HIỆU BẢN PHẢI Ở TRƯỚC `_load_or_warm`, KHÔNG PHẢI Ở `faces_at` ───────────────
    # `check_source` vốn được gắn vào ba cửa (`session_for`/`faces_at`/`subject_at`), và trên
    # đường này cửa duy nhất là `faces_at` — nhưng nó đứng SAU dòng nạp ảnh. Kho ủ decode
    # `_WARM` thì bị `_load_or_warm` **pop** ra trước đó, nên lượt `invalidate_faces` mà
    # `faces_at` kích hoạt dọn một cái kho ĐÃ RỖNG: pixel cũ đã nằm trong tay rồi.
    #
    # ĐO 04/08 (script `G_tile_va_warm.py`, ảnh 1000px): ủ decode ảnh A → ghi đè file bằng
    # ảnh B → `render_file` xuất ra tệp có mean 180,28 (= pixel của A) trong khi bản tính lại
    # sạch là 174,80 (= B). Tức FILE XUẤT RA mang pixel của tấm CŨ và landmark của tấm MỚI —
    # `faces_at` bên dưới đã dò lại trên file B. Không ngoại lệ, không log; đúng cái bệnh
    # (c) mà `source_revision` sinh ra để chữa, chỉ khác chỗ đứng đúng bốn dòng.
    #
    # GIÁ, đo lại 04/08 trên chính máy này (2000 lượt, APFS, ảnh 13 MB): `check_source` **p50
    # 4,79 µs · p95 5,75 µs** (`os.stat` trần 3,92 µs — phần còn lại là sổ `_SOURCE_REV`).
    # Đường này đo được 26 211 ms cho một lần xuất 45 MP, tức 0,00002%.
    check_source(src)
    gm = giai_ma_sau.che_do_giai_ma(src, p)
    bgr, meta = _load_or_warm(src, load_size,          # None = KHÔNG thu nhỏ (đường thường)
                              **giai_ma_sau.kw(gm))
    _bao(cb, 0.25, "nạp ảnh")
    # CÙNG khuôn mặt với preview, chỉ thu phóng lên khổ đầy — xem `faces_at()`. Để `apply()` tự
    # dò ở 44.8 MP thì ảnh xuất ra dùng một bộ landmark KHÁC bộ người dùng vừa duyệt trên màn
    # hình, và chênh lệch đo được là 6.5-11.1 px, gấp hơn 10 lần ngưỡng chất lượng đang nhắm.
    faces = faces_at(src, max(bgr.shape[:2]), t, sap_truoc_cat=bool(gm))      # cùng luật mặt với phiên xem
    # CÙNG alpha chủ thể với preview: `subject_at` khoá theo đường dẫn và trả lưới 1024² của
    # model, nên phiên preview đã trả 9 giây rồi thì ở đây là miễn phí — và quan trọng hơn, biên
    # tóc trong ảnh xuất ra là ĐÚNG biên tóc người dùng vừa duyệt trên màn hình.
    # Neo khuôn mặt: đo MỘT LẦN ở đây thay vì để `apply()` tự đo, vì kênh alpha của bản xuất
    # trong suốt phải đi qua ĐÚNG một phép biến đổi với ảnh. Hai lần đo trên cùng ảnh cho cùng
    # kết quả, nhưng "cùng kết quả" là thứ phải bảo đảm chứ không phải trông chờ.
    anchor_for = (geometry.face_anchor(bgr, sap_truoc_cat=bool(gm))
                  if (p.crop.eye_alignment or p.crop.subject_locate) else None)

    sub = None
    coarse = None
    coarse_tag = None
    needs_matte = background.needs_matte(p.background)
    stray_cleanup = float(p.blemish.stray_hair) > 0.0
    # `needs_matte` chứ KHÔNG phải `replaces` — phải khớp từng chữ với `Session.render`.
    #
    # Hai hàm này lệch nhau đúng một ca: LÀM MỜ NỀN. `replaces` chỉ True khi người dùng THAY hẳn
    # nền; làm mờ thì nó False, nên `render_file` bỏ qua BiRefNet và xoá phông bằng mặt nạ thô,
    # trong khi màn hình đã dựng bằng matte tinh. Đo trên demo_train_1 @1600px, blur = 60:
    # **102 822 pixel lệch (2,01% kênh, |Δ|max 0,2530)**; blur = 0 thì 0 pixel — ca đối chứng.
    #
    # Người dùng thấy: kéo Làm mờ nền, chờ ~9 giây cho matte chạy, màn hình cho biên tóc mịn —
    # rồi file xuất ra KHÔNG có. Đúng cái bất biến "ảnh xuất phải giống thứ vừa duyệt" mà cả
    # repo này canh, và nó im lặng: không lỗi, không cảnh báo, chỉ khác ở chỗ khách soi kỹ nhất.
    if needs_matte:
        coarse = subject_at(src)
        coarse_tag = _subject_cache_tag(src, coarse)
        if coarse is not None:
            sub = subject.at(coarse, bgr.shape[:2], guide=bgr,
                             ipd=(float(faces[0].ipd) if faces else None))
    elif stray_cleanup:
        # Cleanup-only phải dùng ĐÚNG prior preview đã có. Tự cold-compute ở đây sẽ
        # làm export xoá thêm sợi mà preview classic chưa từng hiển thị — lệch parity.
        coarse = _cached_strayhair_subject(src, p.blemish.stray_hair)
        coarse_tag = _subject_cache_tag(src, coarse)
    # Lá chắn da cho cọ rà: bản xuất phải đục CÙNG những lỗ với preview, nên nếu preview có
    # skinfield thì export cũng phải có — đo lại trên ảnh khổ đầy (138 ms, một lần mỗi ảnh xuất).
    # Thanh "Đều tông da thân" cần CÙNG một SkinField (lớp body-skin) — cùng lần suy luận, và
    # cùng lý do "export phải làm y hệt preview": `Session.render` cũng bật `skinfield` cho nó.
    skin_field = None
    if (sub is not None and getattr(p.background, "spots", None)) \
            or float(p.tone.unify_body) > 0.0:
        try:
            from . import segment as _segment
            skin_field = _segment.segment(bgr)
        except Exception:
            skin_field = None
    # Cache bóp mặt dựng trên ẢNH NGUỒN (trước bước màu) — PHẢI cùng nguồn với đường preview
    # (`Session.reshape_caches` cũng dựng trên `Session.bgr`). Để `apply()` tự dựng từ `out`
    # sau màu thì mask bóp mặt của bản xuất lệch mask bản duyệt đúng bằng ảnh hưởng thanh màu
    # — tự đo được 80.95/255 ở temperature=30 + jaw −50 trên demo_train_7. Cùng chi phí một
    # lần dựng như cũ, chỉ đổi nguồn.
    rs_caches = ([masks.MaskCache(bgr, f, t) for f in faces]
                 if faces and not reshape.is_identity(p.reshape) else None)
    # Mốc «phân tích» đứng SAU cả matte/skinfield/cache chứ không ngay sau `faces_at`: ba
    # thứ đó mới là phần nặng của khối phân tích (matte nguội ~9 s), báo sớm là thanh lại
    # đứng im đúng đoạn dài nhất trước `apply`.
    _bao(cb, 0.45, "phân tích")
    # `progress=_moc_apply(cb)`: tick «chỉnh sửa» + ĐIỂM HUỶ ở mỗi ranh giới bước — xem khối
    # `Cancelled`. cb None (ô soi 1:1, tests, bench) → progress None → `apply` y như cũ.
    out = apply(bgr, p, t, quality="exact", faces=faces, anchor=anchor_for,
                backdrop=(background.measure(bgr) if background.touched(p.background) else None),
                subject_alpha=sub, skin_field=skin_field, reshape_caches=rs_caches,
                frame_cache=({_STRAYHAIR_SUBJECT_KEY: coarse,
                              **({_STRAYHAIR_SUBJECT_TAG_KEY: coarse_tag}
                                 if coarse_tag is not None else {})}
                             if stray_cleanup and coarse is not None else None),
                # CÙNG tấm chuẩn cổng tóc con mà phiên xem đọc, ở MỌI khổ xem — xem `gate_canvas_at`.
                # Khung xuất khổ gốc/«Nhanh» không phải khổ chuẩn nên `frame` chỉ là mồi bị bỏ qua;
                # cùng tiến trình với phiên xem thì trúng sổ, không đọc file.
                gate_canvas=lambda: gate_canvas_at(
                    src, frame=bgr, full_wh=(int(meta["width"]), int(meta["height"])),
                    **giai_ma_sau.kw(gm)),
                progress=_moc_apply(cb),
                # HM-RT-20: đường «Nhanh» nạp đã thu ⇒ khung < gốc ⇒ `rld` quy bán kính xuống theo đúng tỉ lệ.
                canh_goc=_canh_goc(meta))
    _bao(cb, 0.85, "chỉnh sửa")
    return FullRender(out, meta, faces, sub, skin_field, anchor_for, bgr)


def _render_collage_file(photo: dict[str, Any], settings: dict[str, Any],
                         cb: Any | None = None) -> dict[str, Any]:
    """
    Export MỘT COLLAGE — N ảnh vào, MỘT file ra (03/08). Phần tử `photos[i]` mang khoá
    `collage` thay vì `path`; `render_file` rẽ vào đây ngay dòng đầu.

    PIXEL do `retouch/collage.render_collage` dựng (và bên trong nó, pixel TỪNG Ô vẫn đi qua
    `_render_full` — một cửa với ảnh đơn). Hàm này chỉ lo phần XUẤT FILE, và cố ý đi CHUNG
    từng viên gạch với đuôi của `render_file`: `_ten_an_toan`, `_neu_duong_dan_dai`,
    `_design_stage`, cùng bộ tham số nén — để mọi lưới an toàn tên dài / đường dẫn sâu /
    design đã xây cho ảnh đơn tự khắc phủ luôn collage, không ai phải nhớ vá hai chỗ.

    KHÔNG có `_fit_export` — khác ảnh đơn và là cố ý: khổ canvas `w×h` do người dùng CHỌN
    trong hộp thoại collage, chính nó là khổ đích. Để `maxLongEdge` (cài đặt chung cả lô,
    nhắm ảnh 45 MP) thu nhỏ nó là file ra sai đúng con số người dùng vừa gõ.
    """
    t0 = time.time()
    from . import collage as _collage                    # nạp trễ — collage nạp ngược pipeline
    spec = dict(photo.get("collage") or {})
    # Số ô CÓ ẢNH — vừa là mẫu số chia dải tiến trình 0.3→0.85, vừa là trường `cells` báo về.
    so_o = sum(1 for c in (spec.get("cells") or [])
               if isinstance(c, dict) and str(c.get("path") or "").strip())
    # «nền 0.3» bắn TRƯỚC `render_collage` dù nền dựng bên trong nó: nền là vài chục ms, còn
    # cầu `_CAU_CB` chỉ bắc được cho phần TỪNG Ô — mốc nền chính xác hơn không mua được gì.
    _bao(cb, 0.3, "nền")
    if cb is not None and so_o:
        da_xong = [0]                                    # ô đã render xong (đọc/ghi một luồng)

        def _cb_o(f: float, _giai_doan: str) -> None:
            # Mốc trong ô (0.25/0.45/0.85 của `_render_full`) quy về [0..1] theo trần 0.85,
            # rồi ép vào lát của ô hiện tại trên dải 0.3→0.85 — N ô chia đều, ô nào cũng
            # nhích được thanh dù ô đó chỉ là một ảnh nhỏ.
            phan = min(f / 0.85, 1.0)
            _bao(cb, 0.3 + (da_xong[0] + phan) / so_o * 0.55,
                 f"ô {min(da_xong[0] + 1, so_o)}/{so_o}")
            if phan >= 1.0:
                da_xong[0] += 1

        _CAU_CB.cb = _cb_o
    try:
        canvas, alpha_u8 = _collage.render_collage(spec, settings)
    finally:
        # Cầu phải sập TRONG finally: worker export dùng lại luồng cho ảnh KẾ, một cb collage
        # còn treo là ảnh đơn sau đó bắn frac theo thang của tấm ghép trước.
        _CAU_CB.cb = None
    _bao(cb, 0.85, "ghép ô")

    # Thiếu `outputDir` → Desktop (LỆNH 07/08 — xem `_thu_muc_mac_dinh`). Quy ước cũ «cạnh
    # ảnh ô đầu tiên/retouched» bỏ hẳn: chính nó góp vào lỗi «Blank canvas» — file nằm trong
    # một thư mục không ai mở bao giờ.
    out_dir = (Path(settings["outputDir"]) if settings.get("outputDir")
               else _thu_muc_mac_dinh())
    try:
        out_dir.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        _neu_duong_dan_dai(out_dir, exc)
        raise
    suffix = settings.get("suffix", "_retouched")
    fmt = (settings.get("format") or "jpg").lower()
    # Nền trong suốt ép PNG — cùng phép giải mâu thuẫn với ảnh đơn: transparent chọn TỪNG
    # collage, format là cài đặt CHUNG, và ý định rõ hơn thắng. Ghi cờ để UI nói ra được.
    bg_type = str((spec.get("background") or {}).get("type") or "").lower()
    forced_png = (bg_type == "transparent" and fmt != "png")
    if forced_png:
        fmt = "png"
    out_name = Path(str(photo.get("outName") or "").strip()).name
    stem = out_name if out_name else f"collage{suffix}"
    params_enc = _params_ghi(fmt, settings)

    # Lớp design đè được CẢ lên collage (logo studio góc tấm ghép) — cùng bước cuối, cùng luật
    # «sau mọi thứ, trên khung cuối» của ảnh đơn. Không design thì đây là không-làm-gì.
    canvas, alpha_u8, design_info = _design_stage(photo, settings, canvas, alpha_u8)
    _bao(cb, 0.92, "dán design")

    payload = to_u8(canvas)
    if alpha_u8 is not None:
        payload = np.dstack([payload, alpha_u8])
    # GIỮ CHỖ tên file NGAY TRƯỚC lượt ghi — cửa sổ «đặt rồi mà chưa ghi» ngắn nhất có thể,
    # và mọi lỗi từ đây trở đi đều được `_ghi_giu_cho` trả chỗ. Xem `_dat_cho_xuat`.
    dst, fname, requested_name, name_truncated, lan_dat = _dat_cho_xuat(out_dir, stem, fmt)
    try:
        # Collage có N nguồn — không có MỘT bộ EXIF nào là «của file này», nên chỉ khai ICC.
        wrote = _ghi_giu_cho(dst, payload, params_enc, fmt, settings, None)
    except OSError as exc:
        _neu_duong_dan_dai(dst, exc)
        raise
    if not wrote:
        raise RuntimeError(f"Không ghi được: {dst}")
    _bao(cb, 1.0, "ghi file")

    out_h, out_w = canvas.shape[:2]
    return {"source": "collage", "output": str(dst),
            "width": out_w, "height": out_h,
            # Collage không có «ảnh gốc» — khổ nguồn chính là khổ canvas, điền để UI đọc kết
            # quả bằng một khuôn chung với ảnh thường không phải rẽ nhánh.
            "source_width": out_w, "source_height": out_h,
            # Số ô CÓ ẢNH — bằng chứng cho UI xác nhận «6 ô bạn rót đủ 6 ô trong file», thay vì
            # người dùng tự đếm bằng mắt trên bản thu nhỏ. Đếm MỘT lần ở đầu hàm (`so_o`).
            "cells": so_o,
            **({"forced_png": True} if forced_png else {}),
            **({"nameTruncated": True, "requestedName": requested_name}
               if name_truncated else {}),
            # Tên đã phải đếm ` (n)` để né một file có sẵn — UI nói ra được thay vì để người
            # dùng tìm mãi cái tên cũ. `output` ở trên đã LÀ tên cuối.
            **({"nameDeDup": lan_dat} if lan_dat > 1 else {}),
            **design_info,
            "bytes": dst.stat().st_size, "ms": round((time.time() - t0) * 1000)}


def _render_canvas_file(photo: dict[str, Any], settings: dict[str, Any],
                        cb: Any | None = None) -> dict[str, Any]:
    """
    Export MỘT tài liệu «Tạo mới từ đầu» (07/08) — KHÔNG có ảnh gốc, chỉ nền + lớp design.

    Phần tử `photos[i]` mang khoá `canvas` `{w, h, background}`; `render_file` rẽ vào đây
    ngay sau nhánh collage, TRƯỚC khi đụng `photo["path"]`. Soi gương `_render_collage_file`
    từng viên gạch (`_ten_an_toan`, `_neu_duong_dan_dai`, `_design_stage`, `_ghi_file_xuat`,
    cùng bộ tham số nén) — mọi lưới an toàn đã xây cho ảnh đơn/collage tự phủ luôn đường này,
    không ai phải nhớ vá chỗ thứ ba.

    NỀN dựng bằng CHÍNH `collage._canvas_for` — cùng bảng đọc màu hex, cùng phép quy đổi góc
    CSS→engine, cùng dither chống banding của `background._gradient_plate`. Một bản vẽ nền
    thứ hai là hai chỗ để gradient trên preview và gradient trong file lệch nhau.

    KHÔNG có `_fit_export`, cùng lý do collage: khổ `w×h` do người dùng GÕ, chính nó là khổ
    đích. Metadata: CHỈ ICC — không có ảnh nguồn thì không có EXIF nào để chép.
    """
    t0 = time.time()
    from . import collage as _collage                    # nạp trễ — collage nạp ngược pipeline
    spec = dict(photo.get("canvas") or {})
    # Kẹp cùng trần với cổng `_jobs_post` — đường gọi thẳng (tests, script) không đi qua
    # cổng HTTP nhưng cũng không được phép dựng một canvas cỡ GB từ một số gõ nhầm.
    W = max(16, min(int(spec.get("w") or 0), 16384))
    H = max(16, min(int(spec.get("h") or 0), 16384))
    canvas, alpha_f = _collage._canvas_for(dict(spec.get("background") or {}), H, W)
    alpha_u8 = to_u8(alpha_f) if alpha_f is not None else None
    _bao(cb, 0.3, "nền")

    # Thiếu `outputDir` → Desktop (LỆNH 07/08 — xem `_thu_muc_mac_dinh`). HOME/retouched cũ
    # chính là thủ phạm «Blank canvas»: export báo xong, ảnh nằm nơi không ai biết mà mở.
    out_dir = (Path(settings["outputDir"]) if settings.get("outputDir")
               else _thu_muc_mac_dinh())
    try:
        out_dir.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        _neu_duong_dan_dai(out_dir, exc)
        raise
    suffix = settings.get("suffix", "_retouched")
    fmt = (settings.get("format") or "jpg").lower()
    # Nền trong suốt ép PNG — cùng phép giải mâu thuẫn với ảnh đơn và collage: transparent
    # là lựa chọn TỪNG tài liệu, format là cài đặt CHUNG, ý định rõ hơn thắng.
    bg_type = str((spec.get("background") or {}).get("type") or "").lower()
    forced_png = (bg_type == "transparent" and fmt != "png")
    if forced_png:
        fmt = "png"
    out_name = Path(str(photo.get("outName") or "").strip()).name
    stem = out_name if out_name else f"canvas{suffix}"
    params_enc = _params_ghi(fmt, settings)

    # Lớp design đi qua ĐÚNG stage của ảnh thường (`design.wanted` đọc `photo["design"]`) —
    # với tài liệu «Tạo mới từ đầu» thì đây chính là toàn bộ nội dung, nền chỉ là giấy.
    canvas, alpha_u8, design_info = _design_stage(photo, settings, canvas, alpha_u8)
    _bao(cb, 0.92, "dán design")

    payload = to_u8(canvas)
    if alpha_u8 is not None:
        payload = np.dstack([payload, alpha_u8])
    # GIỮ CHỖ tên file NGAY TRƯỚC lượt ghi — cùng lệ collage, xem `_dat_cho_xuat`.
    dst, fname, requested_name, name_truncated, lan_dat = _dat_cho_xuat(out_dir, stem, fmt)
    try:
        wrote = _ghi_giu_cho(dst, payload, params_enc, fmt, settings, None)
    except OSError as exc:
        _neu_duong_dan_dai(dst, exc)
        raise
    if not wrote:
        raise RuntimeError(f"Không ghi được: {dst}")
    _bao(cb, 1.0, "ghi file")

    out_h, out_w = canvas.shape[:2]
    return {"source": f"canvas:{W}x{H}", "output": str(dst),
            "width": out_w, "height": out_h,
            # Canvas không có «ảnh gốc» — khổ nguồn chính là khổ canvas, cùng khuôn đọc kết
            # quả với collage để UI không phải rẽ nhánh.
            "source_width": out_w, "source_height": out_h,
            **({"forced_png": True} if forced_png else {}),
            **({"nameTruncated": True, "requestedName": requested_name}
               if name_truncated else {}),
            **({"nameDeDup": lan_dat} if lan_dat > 1 else {}),
            **design_info,
            "bytes": dst.stat().st_size, "ms": round((time.time() - t0) * 1000)}


def _bao_khong_huy(cb: Any | None, frac: float, giai_doan: str) -> None:
    """
    Emits a progress mark that does **NOT** listen to cancellation — `_bao`'s deliberate twin.

    `_bao` raises `Cancelled` when cb returns `False`, which is right for every step BEFORE any
    file is on disk. The per-channel write loop is the opposite: it comes after all the expensive
    work, and stopping halfway leaves a photo with 3/5 files — a ragged folder tree where nobody
    knows which channel is missing which photo. The rule: **cancellation takes effect only at
    PHOTO BOUNDARIES**.
    """
    if cb is None:
        return
    try:
        cb(float(frac), giai_doan)
    except Exception:                        # noqa: BLE001 — cb không bao giờ được giết export
        return


def _ghi_theo_kenh(kenh_list: list[dict[str, Any]], out: np.ndarray,
                   alpha_u8: np.ndarray | None, photo: dict[str, Any],
                   settings: dict[str, Any], src: Path, out_dir: Path, stem: str,
                   can_alpha: bool, faces: Any, bgr_shape: tuple[int, ...],
                   p: Any, anchor_for: Any, meta: dict[str, Any], t0: float,
                   cb: Any | None) -> dict[str, Any]:
    """
    Ghi MỘT ảnh đã xử lý ra N kênh. Trả về mục kết quả của kênh ĐẦU + danh sách đủ N ở
    `"kenhOutputs"` — `service._render_batch` trải nó ra `job.outputs`.

    Vì sao hình trả về là «kênh đầu + danh sách» chứ không phải một list trần: `render_file`
    có bốn nơi gọi (worker export, bench, tests, đường collage/canvas) và tất cả đều đọc một
    DICT có `bytes`/`ms`/`output`. Đổi kiểu trả về là sửa cả bốn để đổi lấy đúng một chỗ gọn
    hơn. Người gọi cũ thấy đúng hình cũ; người gọi mới đọc thêm một khoá.

    BỐN LUẬT CỦA VÒNG NÀY, cả bốn đều đã trả giá ở nơi khác:
      1. KHÔNG TÍCH MẢNG — 28 MP float32 là ~340 MB/kênh; `del` ngay sau khi ghi.
      2. KHÔNG NGHE HUỶ — xem `_bao_khong_huy`.
      3. DEDUPE THEO (THƯ MỤC, TÊN), không theo tên trần: hai kênh cùng `thuMucCon` và cùng
         định dạng (web 2048 + web 1080 đều đổ vào «Web») ghi TRÙNG ĐƯỜNG DẪN — tấm sau nuốt
         tấm trước, còn `outputs[]` vẫn kê hai entry nên UI tưởng đủ. Đúng cái bệnh mà
         `service._render_batch` đã chữa cho tên ảnh trùng giữa hai thẻ nhớ, chỉ dời vào trong
         một ảnh. Từ REL 27/08 luật này do `_dat_cho_xuat` thi hành (đặt chỗ O_EXCL trên đĩa
         thay cho dict `da_dat` trong RAM) — cùng lượt phủ luôn ghi-đè CHÉO LÔ.
      4. BÓNG MẶT TÍNH LƯỜI — một lượt warp 21 ms, và chỉ khi có kênh thật sự CẮT theo tỉ lệ.
    """
    entries: list[dict[str, Any]] = []
    theo_kenh = photo.get("designTheoKenh")
    if not isinstance(theo_kenh, dict):
        theo_kenh = {}
    can_bong = any(k["tiLe"] is not None and k["kieuVua"] == "cat" for k in kenh_list)
    bong = (_bong_mat(faces, bgr_shape, _crop_for_render(p.crop, False), anchor_for, out.shape)
            if can_bong else None)
    n = len(kenh_list)
    muc_net_lo = sharpen.chuan_muc_net(settings.get("lamNetXuat"))
    for idx, k in enumerate(kenh_list):
        k_fmt = k["format"]
        k_forced = can_alpha and k_fmt not in ("png",)
        if k_forced:
            k_fmt = "png"
        thu_muc = (out_dir / k["thuMucCon"]) if k["thuMucCon"] else out_dir
        try:
            thu_muc.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            _neu_duong_dan_dai(thu_muc, exc)
            raise
        # CẮT/VIỀN rồi mới THU — thứ tự không đảo được, xem `_ep_ti_le`.
        o2, a2 = (out, alpha_u8)
        if k["tiLe"] is not None:
            o2, a2 = _ep_ti_le(o2, a2, k["tiLe"], k["kieuVua"], k["mauVien"], bong)
        canh_truoc_thu = max(o2.shape[:2])
        o2, a2 = _fit_export(o2, a2, k["maxLongEdge"])
        # Làm nét đầu ra (HM-RT-03): mức riêng của kênh, vắng thì mức của lô — xem `_net_dau_ra`.
        o2 = _net_dau_ra(o2, k["lamNetXuat"] or muc_net_lo, canh_truoc_thu, meta, settings)
        # Phóng to AI áp cho MỌI kênh của lô — cùng lẽ với `quality`/`format`: «Phóng to» là
        # thiết lập của LƯỢT XUẤT, và một kênh lặng lẽ không nhân trong khi kênh cạnh nó có
        # nhân là đúng loại nói dối mà khuôn xuất theo kênh tồn tại để tránh. `_phong_to_ai`
        # tự no-op khi tắt, nên lô không bật vẫn TRÙNG BIT bản cũ (gate `test_kenh_xuat.py`).
        # `cb` is passed, not None: no channel file is on disk yet here (the slot is reserved in
        # `_dat_cho_xuat` below), so the "cancel only at photo boundaries" rule does not apply yet.
        o2, a2 = _phong_to_ai(o2, a2, settings, cb)
        # `_design_stage` composite TẠI CHỖ qua `design.over`, nên trước khi dán phải chắc `o2`
        # KHÔNG còn dính bộ nhớ với khung master `out` — không thì kênh sau nhận một `out` đã
        # có watermark của kênh trước nung vào. Có HAI đường dính, và phải kiểm cả hai:
        #   · `o2 is out` — kênh không cắt và không thu (kênh «khổ gốc, giữ tỉ lệ»);
        #   · `np.shares_memory(o2, out)` — kênh CẮT-HÀNG: lát `out[y0:y0+nh, 0:w]` nguyên bề
        #     ngang là khối liền C-contiguous nên `np.ascontiguousarray` trong `_ep_ti_le` trả
        #     CHÍNH VIEW (không copy), và `_fit_export` no-op khi cạnh dài ≤ maxLongEdge (hoặc
        #     kênh khổ gốc) — kiểm mỗi DANH TÍNH là để view lọt, đã trả giá bằng logo ma giữa
        #     khung của kênh đứng sau (24/08, gate ở `test_kenh_watermark_view.py`).
        # Copy CHỈ khi kênh có design — giữ luật «không tích mảng» của vòng kênh.
        # LỚP DESIGN CỦA KÊNH: `photo["design"]` (của riêng tấm ảnh) bị BỎ trên đường này —
        # app đã gộp nó vào doc của từng kênh (`gopWatermark`), dán cả hai là logo đúp.
        ref = theo_kenh.get(k["id"])
        anh_kenh = {kk: vv for kk, vv in photo.items() if kk != "design"}
        if isinstance(ref, dict):
            anh_kenh["design"] = ref
            if o2 is out or np.shares_memory(o2, out):
                o2 = o2.copy()
                a2 = None if a2 is None else a2.copy()
        o2, a2, dinfo = _design_stage(anh_kenh, settings, o2, a2)
        # Settings RIÊNG của kênh: `quality`/`jpegChroma` cho encoder, `exifOut` cho metadata.
        # Một dict thay vì hai vì `_params_ghi` và `_ghi_file_xuat` phải nhìn cùng một bộ —
        # hai bản chồng khác nhau là chỗ để một trường được chồng ở đường này mà quên ở đường kia.
        st_kenh = {**settings, "quality": k["quality"], "jpegChroma": k["jpegChroma"],
                   **({"exifOut": k["exifOut"]} if k["exifOut"] else {})}
        params_enc = _params_ghi(k_fmt, st_kenh)
        payload = to_u16(o2) if k_fmt == "tif" else to_u8(o2)
        if a2 is not None:
            payload = np.dstack([payload, a2])
        # TÊN: cùng `stem` cho mọi kênh — kênh phân biệt nhau bằng THƯ MỤC, không bằng đuôi
        # tên file. Người dùng chép cả thư mục «Facebook» đi gửi, tên file phải khớp tên gốc.
        # GIỮ CHỖ nguyên tử (REL 27/08), đặt SAU khối payload để đứng sát lượt ghi: hai kênh
        # cùng thư mục ra ` (2)` như cũ (gate4), và cùng cơ chế chặn luôn lô KHÁC đang/đã xuất
        # vào đúng thư mục này — xem `_dat_cho_xuat`.
        dst, fname, requested_name, name_truncated, lan_dat = _dat_cho_xuat(thu_muc, stem, k_fmt)
        try:
            wrote = _ghi_giu_cho(dst, payload, params_enc, k_fmt, st_kenh, src)
        except OSError as exc:
            _neu_duong_dan_dai(dst, exc)
            raise
        if not wrote:
            raise RuntimeError(f"Không ghi được: {dst}")
        oh, ow = o2.shape[:2]
        entries.append({"source": str(src), "output": str(dst),
                        "kenh": k["id"],
                        "width": ow, "height": oh,
                        "source_width": meta["width"], "source_height": meta["height"],
                        **({"forced_png": True} if k_forced else {}),
                        **({"nameTruncated": True, "requestedName": requested_name}
                           if name_truncated else {}),
                        **({"nameDeDup": lan_dat} if lan_dat > 1 else {}),
                        **dinfo,
                        "bytes": dst.stat().st_size,
                        "ms": round((time.time() - t0) * 1000)})
        # THẢ NGAY (luật 1) — `o2`/`payload` là bản sao đầy đủ ở khổ kênh.
        del o2, a2, payload
        _bao_khong_huy(cb, min(1.0, 0.92 + 0.08 * (idx + 1) / n), f"ghi kênh {idx + 1}/{n}")
    if not entries:
        raise RuntimeError("Khuôn xuất không có kênh nào ghi được")
    return {**entries[0], "kenhOutputs": entries}


def render_file(photo: dict[str, Any], settings: dict[str, Any],
                cb: Any | None = None) -> dict[str, Any]:
    """
    Export MỘT ảnh ở ĐỘ PHÂN GIẢI GỐC.

    Đây là chỗ chiến lược proxy được đền: preset chỉ là JSON vài KB, nên chạy lại đúng bộ tham
    số đó trên ảnh 44.8 MP không mất gì về chất lượng — với điều kiện mọi tham số theo IPD chứ
    không theo pixel. Bàn đo của bất biến ấy là `bench/compare_quality.py`; phần bóp mặt có cổng
    riêng (`tests/test_reshape_all.py`, bất biến 1600↔3200).

    PIXEL do `_render_full` làm ra, không phải ở đây — xem docstring hàm đó. Hàm này lo phần
    còn lại của việc XUẤT FILE: khổ đích, lớp design, tên file, định dạng, ghi đĩa.

    `cb(frac, giai_doan)` — mốc tiến trình thô tuỳ chọn, hợp đồng ở khối `_bao`: không đổi
    pixel, không được phép ném, vắng mặt là không-làm-gì. Mọi caller hai-đối-số cũ (tests,
    bench) giữ nguyên từng chữ.
    """
    # ── COLLAGE (03/08): phần tử mang `collage` là MỘT TẤM GHÉP, không phải một ảnh ─────────
    # Rẽ ngay dòng đầu, TRƯỚC khi đụng `photo["path"]` — collage không có path. Đường ảnh
    # thường bên dưới không đổi một bit: test_design_export so sha256 từng file làm chứng.
    mmapalloc.dam_bao_luong()          # luồng worker sinh trước lúc cắm — xem mmapalloc
    if photo.get("collage"):
        return _render_collage_file(photo, settings, cb)
    # ── CANVAS (07/08): «Tạo mới từ đầu» — nền + design, cũng KHÔNG có path ─────────────────
    if photo.get("canvas"):
        return _render_canvas_file(photo, settings, cb)
    t0 = time.time()
    src = Path(photo["path"])
    # ── NÚT «NHANH» (Đại ca duyệt 02/08): chạy pipeline THẲNG ở khổ vừa ────────────────────
    # Chỉ khi người dùng bật fastResize VÀ có maxLongEdge. Ma trận nghiệm thu 4 nhóm × 4 ảnh
    # (`bench/ma_tran_nhanh.py`) phải đạt mean ≤ 1,0/255 · p99 ≤ 4/255 rồi UI mới
    # được bày nút — engine chỉ là người thi hành.
    #
    # BẪY CROP đã tính: geometry cắt ảnh NHỎ ĐI sau apply, nạp đúng maxLongEdge thì file ra
    # hụt khổ so với đường thường. Nên khi có crop thì nạp DƯ theo tỉ lệ khung cắt (chia cho
    # cạnh NHỎ của rect — dư còn hơn hụt, thêm 20% nếu có xoay vì hình chữ nhật nội tiếp co
    # lại), rồi `_fit_export` ở cuối đưa về ĐÚNG khổ đích như đường thường vẫn làm.
    # Phép tính dời sang `_load_size_for` (03/08) — luồng ủ decode của hàng đợi cần ĐÚNG con
    # số này để ủ đúng khổ; hai bản chép tay là hai bản sẽ lệch. Bẫy crop ghi ở docstring đó.
    load_size = _load_size_for(photo, settings)
    p = RetouchParams.from_dict(photo.get("params") or {})
    t = _tuning()
    # ── PIXEL: MỘT CỬA DUY NHẤT, dùng chung với ô soi 1:1 (`render_tile`) ───────────────────
    # Toàn bộ khối đọc-ảnh / dò-mặt / matte / lá-chắn-da / cache-bóp-mặt / `apply(exact)` đã dời
    # sang `_render_full`. Không phải để gọn: đó là điều kiện để nút «100%» không nói dối — xem
    # docstring hàm đó.
    r = _render_full(src, p, t, load_size, cb)
    out, meta, faces, bgr = r.out, r.meta, r.faces, r.bgr
    sub, skin_field, anchor_for = r.subject_alpha, r.skin_field, r.anchor

    # Thiếu `outputDir` → Desktop (LỆNH 07/08 — xem `_thu_muc_mac_dinh`). Quy ước cũ
    # `<cạnh ảnh>/retouched` bỏ hẳn — cùng đợt dọn với collage/canvas: MỘT mặc định cho cả
    # ba đường ghi, và là mặc định người dùng NHÌN THẤY.
    out_dir = (Path(settings["outputDir"]) if settings.get("outputDir")
               else _thu_muc_mac_dinh())
    try:
        out_dir.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        # Thư mục xuất tự nó đã quá sâu thì chết ngay từ mkdir, trước cả khi có tên file —
        # cũng phải là một câu nói được, không phải một OSError trơ trọi.
        _neu_duong_dan_dai(out_dir, exc)
        raise
    suffix = settings.get("suffix", "_retouched")
    fmt = (settings.get("format") or "jpg").lower()
    # TIFF 16-bit (EN-08 đợt 1, 22/08): «tiff»/«tif» đều là một định dạng, đuôi file là .tif.
    # Đường alpha/trong suốt bên dưới vẫn ÉP PNG như cũ — đợt 1 TIFF chỉ là ảnh đục 16-bit.
    if fmt == "tiff":
        fmt = "tif"
    # ── CHẾ ĐỘ TRONG SUỐT (hoặc ẢNH NGUỒN CÓ ALPHA) ÉP PNG ──────────────────────────────────
    # Người dùng chọn "None" là chọn MỘT KẾT QUẢ: file có kênh alpha. JPEG không mang alpha,
    # nên "transparent + jpg" không phải một tổ hợp hợp lệ để tôn trọng — nó là một mâu thuẫn
    # phải giải, và giải về phía ý định rõ hơn (transparent được chọn TỪNG ẢNH, format là cài
    # đặt CHUNG cả lô). Ghi chú lại trong kết quả để UI nói cho người dùng biết.
    #
    # CÙNG LẼ ẤY cho ảnh nguồn mang alpha (PNG/WebP trong suốt) khi nền KHÔNG bị thay: người
    # dùng đưa một file có độ trong là đưa MỘT KẾT QUẢ có độ trong — xuất JPG là lặng lẽ đổ một
    # nền không ai chọn lên đúng chỗ họ đã cất công đục đi. Đổi nền THẬT (color/gradient/image)
    # thì tấm nền mới phủ kín khung, alpha nguồn không còn nghĩa, format lô được tôn trọng.
    # `doc_alpha_nguon` dò MỘT lần ở đây rồi dùng lại cho khối alpha bên dưới; ảnh không alpha
    # trả None và cả hai chỗ là không-làm-gì (bất biến A-1).
    src_alpha_goc = doc_alpha_nguon(src, bgr.shape[:2])
    mode_bg = str(getattr(p.background, "mode", "")).lower()
    # `can_alpha` tách ra thành TÊN RIÊNG (P2-A) vì đường nhiều kênh không có MỘT `fmt` duy
    # nhất để hỏi: mỗi kênh tự ép PNG của nó. Biểu thức không đổi một chữ so với bản cũ —
    # `forced_png` ngay dưới ghép lại đúng câu điều kiện trước đây, nên đường một kênh trùng bit.
    can_alpha = (mode_bg == "transparent"
                 or (src_alpha_goc is not None and not background.replaces(p.background)))
    forced_png = can_alpha and fmt not in ("png",)
    if forced_png:
        fmt = "png"
    # ĐỊNH DẠNG DÙNG ĐỂ HỎI «có cần dựng kênh alpha không» ở khối dưới.
    #   · một kênh  → chính `fmt` sau `forced_png` ⇒ hai điều kiện dưới giữ nguyên từng chữ;
    #   · nhiều kênh → "png" khi `can_alpha`, vì khi ấy MỌI kênh đều bị ép PNG (cùng biểu thức
    #     `can_alpha and fmt not in ("png",)` chạy lại cho từng kênh trong vòng ghi).
    kenh_list = _kenh_list(settings)
    fmt_alpha = ("png" if can_alpha else "jpg") if kenh_list else fmt
    # ── H4: TÊN FILE THEO KHUÔN TỪNG ẢNH ──────────────────────────────────────────────────
    # App gửi sẵn `outName` (khuôn đã render, KHÔNG có đuôi) cho từng ảnh từ lâu — nay engine
    # đọc thật, mở đường cho khuôn có {seq} hoặc bỏ {name}. Chỉ lấy đúng TÊN, vứt mọi thành
    # phần đường dẫn: `outName` không được phép trèo thư mục. Vắng mặt thì đường cũ
    # `{tên gốc}{hậu tố}` giữ nguyên từng ký tự — hai nút xuất hôm nay vẫn ra đúng tên cũ.
    out_name = Path(str(photo.get("outName") or "").strip()).name
    stem = out_name if out_name else f"{src.stem}{suffix}"
    # TÊN FILE chốt Ở NGAY TRƯỚC LƯỢT GHI (khối `_dat_cho_xuat` phía dưới), không phải ở đây:
    # đặt chỗ sớm là giữ một file 0 byte suốt cả đoạn alpha/design — cửa sổ crash để lại rác
    # dài nhất, và nhánh nhiều-kênh return giữa chừng sẽ bỏ quên chỗ đã đặt. Lưới tên dài vẫn
    # SAU forced_png như cũ — `_dat_cho_xuat` gọi `_ten_an_toan` trên đuôi cuối cùng.

    params_enc = _params_ghi(fmt, settings)

    # ── PNG NỀN TRONG SUỐT ──────────────────────────────────────────────────────────────────
    # Đây là THÀNH PHẨM của việc tách nền. Không có nó thì engine tách được chủ thể ở mức sợi
    # tóc rồi... ghép ngay lên một màu khác — người dùng không bao giờ cầm được cái mặt nạ ấy để
    # mang sang Photoshop hay để đặt lên một layout khác.
    #
    # KÊNH ALPHA PHẢI ĐI QUA ĐÚNG PHÉP HÌNH HỌC CỦA ẢNH. Đó là chỗ duy nhất có thể sai ở đây, và
    # nó sai một cách im lặng: xoay ảnh 7° mà quên xoay alpha thì khổ hai mảng vẫn có thể khớp
    # (cùng hộp nội tiếp) nhưng mặt nạ lệch đúng 7° so với người. Nên alpha đi qua CHÍNH
    # `geometry.apply` với CHÍNH `crop` và CHÍNH `anchor` — không dựng lại phép biến đổi ở đây.
    #
    # Vignette KHÔNG áp lên alpha: nó là một phép chỉnh ánh sáng, không phải một phép chọn vùng.
    # Làm tối góc ảnh rồi cũng làm "mờ" alpha ở góc là biến vignette thành một mặt nạ độ trong,
    # và người dùng sẽ thấy chủ thể tự nhiên mất đặc ở rìa khung khi họ kéo Vignette.
    alpha_u8 = None
    a_f = None                       # alpha PHẲNG (trước geometry) — matte, nguồn, hoặc giao cả hai
    if mode_bg == "transparent" and fmt_alpha == "png":
        if sub is None:
            coarse = subject_at(src)
            if coarse is not None:
                sub = subject.at(coarse, bgr.shape[:2], guide=bgr,
                                 ipd=(float(faces[0].ipd) if faces else None))
        if sub is not None:
            a = background.shape_alpha(np.asarray(sub, dtype=np.float32), p.background,
                                       ipd=(float(faces[0].ipd) if faces else None))
            # Cùng phép đục với preview — kênh alpha trong file PNG phải là ĐÚNG mặt nạ người
            # dùng vừa duyệt, kể cả những lỗ họ tự chấm, với CÙNG lá chắn da.
            a_f = background.punch_spots(a, getattr(p.background, "spots", None), img=bgr,
                                         ipd=(float(faces[0].ipd) if faces else None),
                                         skin=background._skin_shield_from(skin_field))
    # ── GIAO VỚI ALPHA NGUỒN ────────────────────────────────────────────────────────────────
    # Ảnh nguồn đã trong suốt ở đâu thì file xuất phải trong suốt Ở ĐÓ TRỞ LÊN — độ trong hiệu
    # dụng là PHÉP NHÂN hai lớp (matte × nguồn), không phải phép chọn một trong hai. Ba ca:
    #   · transparent + có matte: giao — matte của BiRefNet không thể "đặc hơn" chỗ nguồn thủng;
    #   · transparent + matte LẠNH (thiếu model / detect trả None): alpha nguồn đi thẳng — đây
    #     là toàn bộ độ trong người dùng mang đến, và preview caro đã hiện đúng nó (audit 20/08:
    #     thiếu vế này thì PNG ra ĐỤC hoàn toàn trong khi preview vẫn caro — file nói dối preview);
    #   · nền GIỮ NGUYÊN (keep/blur/clean): alpha nguồn đi thẳng vào file, chính là toàn bộ
    #     nghĩa của «PNG vào thì PNG giữ alpha ra».
    # Đổi nền THẬT (replaces, trừ transparent) thì KHÔNG: tấm nền mới phủ kín khung — khớp cổng
    # caro ở `Session._render_locked`. Cả hai mảng cùng lưới `bgr` nên nhân thẳng, rồi mới đi
    # geometry MỘT lần — giao sau geometry là giao hai mảng đã nội suy, biên sẽ nhoè kép.
    if src_alpha_goc is not None and fmt_alpha == "png" and (a_f is not None
                                                       or mode_bg == "transparent"
                                                       or not background.replaces(p.background)):
        a_f = src_alpha_goc if a_f is None else np.asarray(a_f, np.float32) * src_alpha_goc
    if a_f is not None:
        # Mặt nạ đi qua geometry ở dạng MỘT kênh, không repeat ra 3: cv2 warp từng kênh độc lập
        # nên kết quả TRÙNG BIT kênh 0 của bản 3 kênh (đo đối chứng 20/08: quarter+flip+persp
        # +xoay 7° trên mảng ngẫu nhiên → array_equal), còn giá thì khác hẳn — ở 44.8MP bản
        # repeat cấp phát 1175MB và warp 122ms, bản 1 kênh 213MB và 21ms (đo cùng máy). Mọi
        # phép trong `geometry.apply` (rotate/flip/warpAffine/warpPerspective/slice) đều nhận
        # mảng 2D và trả 2D, nên không cần atleast_3d.
        a2 = geometry.apply(np.asarray(a_f, np.float32),
                            _crop_for_render(p.crop, False), anchor_for)
        alpha_u8 = to_u8(np.clip(a2, 0.0, 1.0))
        if alpha_u8.shape[:2] != out.shape[:2]:
            alpha_u8 = cv2.resize(alpha_u8, (out.shape[1], out.shape[0]),
                                  interpolation=cv2.INTER_LINEAR)

    # ── VÒNG GHI THEO KÊNH (P2-A) ───────────────────────────────────────────────────────────
    # Đứng ở ĐÂY, sau toàn bộ phần đắt và sau khối alpha, trước đường một-kênh bên dưới. Vắng
    # `settings.kenh` thì `kenh_list` là None và không một dòng nào dưới đây chạy — bất biến
    # «trùng bit bản cũ» có test sha256 làm chứng (`engine/tests/test_kenh_xuat.py`).
    if kenh_list:
        return _ghi_theo_kenh(kenh_list, out, alpha_u8, photo, settings, src, out_dir,
                              stem, can_alpha, faces, bgr.shape, p, anchor_for, meta, t0, cb)

    # ── KHỔ XUẤT rồi LỚP DESIGN ─────────────────────────────────────────────────────────────
    # Thứ tự hai dòng này KHÔNG đảo được. Lớp design do app dựng NATIVE ở đúng khổ file, nên
    # ảnh phải về khổ cuối TRƯỚC khi dán; đảo lại là dán ở 44.8 MP rồi thu cả logo lẫn ảnh
    # xuống 2560 — thêm một lần lấy mẫu lại lên đúng thứ nhạy nhất với nó, biên glyph.
    #
    # Cả hai bước đều là KHÔNG-LÀM-GÌ khi không dùng: `_export_long_edge` trả None cho
    # `maxLongEdge` vắng mặt và `_fit_export` trả thẳng mảng cũ; `design.wanted()` trả False
    # trước cả lượt đọc đĩa. Đó là cách giữ bất biến "không design ⇒ file TRÙNG BIT bản cũ"
    # mà không phải trả một mili giây nào — đo được ở tests/test_design_export.py.
    canh_truoc_thu = max(out.shape[:2])
    out, alpha_u8 = _fit_export(out, alpha_u8, _export_long_edge(settings))
    out = _net_dau_ra(out, sharpen.chuan_muc_net(settings.get("lamNetXuat")), canh_truoc_thu,
                      meta, settings)
    out, alpha_u8 = _phong_to_ai(out, alpha_u8, settings, cb)
    out, alpha_u8, design_info = _design_stage(photo, settings, out, alpha_u8)
    _bao(cb, 0.92, "dán design")

    if fmt == "tif":
        # 16-bit TỪ float32 của chính pipeline — không qua nấc 8-bit nào (xem `_ghi_file_xuat`
        # nhánh tif). Mất mát duy nhất là đầu vào 8-bit (đợt 2: đọc 16-bit thật — chưa làm).
        payload = to_u16(out)
    else:
        payload = to_u8(out)
    if alpha_u8 is not None:
        payload = np.dstack([payload, alpha_u8])
    # GIỮ CHỖ tên file NGAY TRƯỚC lượt ghi — chống ghi-đè chéo lô, xem `_dat_cho_xuat`.
    dst, fname, requested_name, name_truncated, lan_dat = _dat_cho_xuat(out_dir, stem, fmt)
    try:
        # X7: ICC sRGB + EXIF từ chính ảnh nguồn `src`, theo mức `settings["exifOut"]` (vắng =
        # `copy` = chép nguyên văn như trước mũi X) — xem `_ghi_file_xuat`.
        wrote = _ghi_giu_cho(dst, payload, params_enc, fmt, settings, src)
    except OSError as exc:
        # Tên file đã nằm trong ngưỡng nhờ `_ten_an_toan`; đến đây mà còn vỡ vì độ dài thì
        # là ĐƯỜNG DẪN TUYỆT ĐỐI (thư mục sâu) — không tự chữa được, nhưng phải nói rõ.
        _neu_duong_dan_dai(dst, exc)
        raise
    if not wrote:
        raise RuntimeError(f"Không ghi được: {dst}")
    _bao(cb, 1.0, "ghi file")

    # Khổ báo về phải là khổ FILE VỪA GHI, không phải khổ ảnh gốc. Từ khi có bước hình học hai
    # con số đó khác nhau: cắt, xoay nấc 90° (đổi chỗ w/h) và xoay tự do (cắt vào hộp nội tiếp)
    # đều đổi khổ. Lấy `meta` là báo cho người dùng một kích thước không tồn tại trong file nào.
    out_h, out_w = out.shape[:2]
    return {"source": str(src), "output": str(dst),
            "width": out_w, "height": out_h,
            "source_width": meta["width"], "source_height": meta["height"],
            # UI cần biết định dạng bị ép đổi để nói ra, thay vì để người dùng thấy đuôi file
            # khác cái mình chọn và tự hỏi vì sao.
            **({"forced_png": True} if forced_png else {}),
            # Tên bị cắt vì quá dài — UI phải NÓI được cho người dùng «file của bạn tên
            # khác tên bạn xin, và đây là tên bạn xin», thay vì để họ tự đi tìm.
            **({"nameTruncated": True, "requestedName": requested_name}
               if name_truncated else {}),
            # Tên phải đếm ` (n)` để né file có sẵn trong thư mục ra (lô trước / lô đang chạy
            # song song) — `output` đã là TÊN CUỐI, khoá này chỉ để UI nói ra sự đổi tên.
            **({"nameDeDup": lan_dat} if lan_dat > 1 else {}),
            # Có dán design hay không — UI phải XÁC NHẬN được, vì đây chính là cái nói dối mà
            # đợt này đang chữa: banner cũ gánh việc cảnh báo "ảnh xuất chưa có design" đã bị
            # gỡ, nên từ nay bằng chứng phải là một trường trong kết quả, không phải một banner.
            **design_info,
            "bytes": dst.stat().st_size, "ms": round((time.time() - t0) * 1000)}


# =================================================================================================
# Ô SOI 1:1 — nút «100%» thôi nói dối
# =================================================================================================
#
# BỆNH. Nút «100%» trên khung xem phóng to tấm PREVIEW 1600px. Thợ ảnh bấm nó để kiểm da và
# kiểm nét ở MỨC PIXEL, và cái họ nhận là pixel của bản thu nhỏ được kéo giãn lên 3–5 lần: mọi
# chi tiết dưới 1600px KHÔNG TỒN TẠI trong dữ liệu, dù màn hình có nét đến đâu. Một công cụ
# retouch nói dối đúng ở chỗ người ta soi kỹ nhất.
#
# ĐÃ ĐO — VÌ SAO KHÔNG CẮT-RỒI-XỬ-LÝ (demo_train_1.JPG 5464×8192 = 44,8 MP, ô 1200×800 quanh
# mắt, preset màu+da+đốm+nhăn+bóp mặt+làm nét+vignette). So với ĐÚNG vùng đó cắt từ bản xuất:
#
#     halo  256 px   300 ms    mean 3,55/255 · p99 15,08 · max 30,85 · 83,5% pixel lệch
#     halo 1024 px  8003 ms    mean 1,70/255 · p99  9,17 · max 22,61 · 65,2% pixel lệch
#     XỬ LÝ TOÀN KHUNG RỒI CẮT      —    0 pixel lệch (định nghĩa)
#
# Với halo 256 px, MediaPipe không tìm thấy khuôn mặt nào trong mảnh cắt → mọi bước chân dung
# bị bỏ qua sạch. Với halo 1024 px nó tìm thấy một khuôn mặt, nhưng là một khuôn mặt KHÁC (dò ở
# khổ khác cho landmark khác — chính lý do `faces_at` tồn tại), cộng thêm ba bước vốn TOÀN CỤC
# theo bản chất: vignette ôm bốn góc KHUNG, bóp mặt (MLS) đặt neo ở MÉP KHUNG, và bước hình học
# cắt/xoay đổi cả hệ toạ độ. Không có halo nào chữa được ba thứ đó — chúng không phải sai số,
# chúng là định nghĩa khác.
#
# GIÁ CỦA ĐƯỜNG ĐÚNG, NÓI BẰNG TỈ SỐ chứ không bằng giây — giây phụ thuộc máy đang bận đến đâu,
# tỉ số thì không (đo cùng tiến trình, cùng ảnh, cùng preset, nối tiếp nhau):
#
#     ô ĐẦU TIÊN của một bộ tham số   =  1,01 × MỘT LẦN XUẤT FILE ảnh đó
#     ô SAU ĐÓ (khung đã đệm)         =  0,22 % của ô đầu   → rẻ hơn 447 lần
#
# Vế trên là điều đáng nhớ nhất ở đây: soi 1:1 KHÔNG đắt hơn thứ người dùng vẫn trả mỗi lần bấm
# Export — nó đắt ĐÚNG BẰNG, vì nó chạy đúng đoạn mã ấy (`_render_full`). Và khác Export, nó chỉ
# trả một lần cho cả buổi soi: cú kéo thứ hai trở đi là cắt từ mảng đã có.
#
# Con số tuyệt đối, để biết bậc: trên máy đo (load average 28, ba tiến trình engine khác đang
# chạy) một lần xuất là 66,6 s và ô đầu là 67,2 s; ô sau là 74–229 ms. Máy rảnh thì cả hai vế
# nhanh hơn nhiều lần — nhưng tỉ số 1,01× và 447× thì giữ nguyên.
#
# Người dùng vì thế trả một lần chờ khi bấm «100%» (app hiện chip «đang tải ô» — §3.3 cấm phủ
# spinner lên ảnh, không cấm một chip ở góc), rồi rê chuột khắp ảnh mượt tay. Đó đúng là cách
# Capture One dựng preview 1:1.
#
# GIỮ ĐÚNG MỘT KHUNG TRONG CẢ TIẾN TRÌNH. Một khung 44,8 MP u8 là 134 MB; hai khung là 268 MB
# chồng lên nền phiên của `_SESSION_LIMIT` (đo lại 08/09/2026: 353 MB một phiên nét). Và cái
# 268 MB ấy KHÔNG nằm trong `bytesHeld` — `_TILE_FRAME` sống ngoài `_SESSIONS`, chỉ có trần
# theo SỐ Ô, nên trần byte 480 MB không hề thấy nó. Và người ta chỉ soi MỘT tấm ảnh với MỘT bộ tham
# số tại một thời điểm — ô thứ hai không mua được gì. Cùng lập luận đã dựng nên
# `_CACHE_OWNER_LIMIT` của `GeomCache`.

#: (đường dẫn, băm params) → khung đã render xong ở khổ gốc, u8 BGR. ĐÚNG MỘT ô.
_TILE_FRAME: "tuple[tuple[str, str], np.ndarray] | None" = None
#: Hai tab cùng bấm «100%» là hai lượt dựng khung 44,8 MP song song trên cùng một tấm ảnh — 1 GB và
#: gấp đôi thời gian cho một kết quả y hệt. Khoá xếp hàng: người thứ hai chờ, rồi TRÚNG ĐỆM.
_TILE_LOCK = threading.Lock()
#: Số đời của bảng núm. `drop_tile_frame` tăng nó; một lượt dựng khung đang chạy dở sẽ thấy số
#: đã đổi và KHÔNG cất kết quả vào đệm. Không có nó thì có một cuộc đua nhỏ mà hậu quả im lặng:
#: sửa núm trong Control Center đúng lúc một khung đang dựng ⇒ khung cũ (dựng bằng bảng núm CŨ)
#: cất vào đệm SAU lệnh vứt, rồi mọi ô soi sau đó lấy từ nó — người dùng vặn núm và soi 1:1 thấy
#: ảnh không đổi. Đúng loại bệnh `drop_sessions` sinh ra để chữa, chỉ khác chỗ đứng.
_TILE_GEN = 0

#: Trần cạnh ô. Ô là thứ để SOI, không phải để tải cả ảnh về — 4096 px đã rộng hơn mọi màn hình
#: 5K, và nó chặn một client hỏi nguyên khung 44,8 MP dưới dạng một tấm PNG 134 MB.
TILE_MAX_SIDE = 4096


def _params_key(p: RetouchParams) -> str:
    """Băm bộ tham số. `to_json` là dạng chuẩn tắc duy nhất của `RetouchParams` — dùng lại nó."""
    return hashlib.sha256(p.to_json().encode("utf-8")).hexdigest()[:16]


def drop_tile_frame() -> bool:
    """
    Vứt khung soi 1:1 đang đệm. Gọi cùng chỗ với `drop_sessions` — xem hàm đó.

    KHÔNG GIÀNH `_TILE_LOCK`, có chủ ý: khoá đó có thể đang bị một lượt dựng khung 44,8 MP giữ
    trong hai chục giây, và người vừa bấm Lưu trong Control Center sẽ ngồi nhìn một cái nút treo.
    Đổi lại phải xử cuộc đua bằng `_TILE_GEN` — xem `tile_frame`.
    """
    global _TILE_FRAME, _TILE_GEN
    had = _TILE_FRAME is not None
    _TILE_FRAME = None
    _TILE_GEN += 1
    return had


def tile_da_co(path: str | Path, params: dict[str, Any]) -> bool:
    """Ô soi 1:1 của (ảnh, params) đã nằm trong đệm — tức `tile_frame` sẽ trả `cached=True` không tốn gì (TAY-A12: chỉ ô
    PHẢI dựng mới bị hoãn khi đang xuất). Chỉ đọc, không khoá, không `check_source` (ô cũ thì lượt thật tự vứt)."""
    p = RetouchParams.from_dict(params) if params else RetouchParams()
    hit = _TILE_FRAME
    return hit is not None and hit[0] == (str(Path(path)), _params_key(p))


def tile_frame(path: str | Path, params: dict[str, Any]) -> tuple[np.ndarray, bool, int]:
    """
    Khung ĐÃ RENDER XONG ở khổ gốc cho bộ (ảnh, params) này — u8 BGR, khổ SAU hình học.

    Trả `(frame, cached, ms)`. `cached=True` nghĩa là không tốn gì, thứ UI cần để KHÔNG hiện
    thanh chờ cho một thao tác tức thì — cùng khế ước với `/matte`.

    ĐI QUA `_render_full`, tức ĐÚNG đoạn mã làm ra pixel của file xuất. `to_u8` áp ở đây MỘT
    LẦN trên cả khung, y như `render_file` làm ngay trước khi ghi đĩa: nhờ vậy ô cắt ra không
    thể lệch bản xuất một bit nào, và bộ kiểm `test_tile.py` đo đúng điều đó.
    """
    global _TILE_FRAME
    src = Path(path)
    # ── NHÁNH TRÚNG Ô CŨNG PHẢI QUA CỬA SỐ HIỆU BẢN ─────────────────────────────────────────
    # Khoá của ô này là `(đường dẫn, băm params)` — KHÔNG có mtime, y hệt `_SESSIONS` trước bản
    # vá 04/08. Và nhánh `return hit[1], True, 0` ở dưới trả về TRƯỚC khi chạm `_render_full`,
    # tức trước cửa `check_source` duy nhất trên đường này. Nên ba cửa đã gắn (`session_for`,
    # `faces_at`, `subject_at`) không cửa nào canh được ô soi 1:1.
    #
    # ĐO 04/08 (script `G_tile_va_warm.py`): soi ô của ảnh A → ghi đè file bằng ảnh B (mtime,
    # size, nội dung đều đổi) → hỏi lại ĐÚNG bộ params đó ⇒ `cached=True`, mean 180,2841 —
    # TRÙNG BIT với ô của A. Chỉ sau khi có một lượt `/preview` xen vào (đường CÓ check_source)
    # ô mới cập nhật (mean 174,8260).
    #
    # Đây là chỗ tệ nhất để phục vụ khung cũ: cả tính năng «100%» tồn tại để hứa *"cái bạn đang
    # soi CHÍNH LÀ cái sẽ ra file"* — xem docstring `_render_full`.
    #
    # GỌI NGOÀI `_TILE_LOCK`, có chủ ý: `check_source` → `invalidate_faces` → `drop_tile_frame`,
    # mà hàm đó cố ý KHÔNG giành khoá này (nó có thể đang bị một lượt dựng 44,8 MP giữ hai chục
    # giây). Gọi trước khi vào khoá thì thứ tự là "vứt ô, rồi mới hỏi ô" — đúng chiều. Thứ tự
    # khoá cũng an toàn: đường này là TILE → SESSION, và không đường nào giành `_TILE_LOCK`
    # trong lúc đang giữ `_SESSION_LOCK` (`invalidate_faces`/`drop_sessions` đều nhả khoá sổ
    # sách TRƯỚC khi gọi `drop_tile_frame`).
    #
    # KHÔNG hồi quy tốc độ ô nóng: khi số hiệu bản không đổi, `check_source` là p50 4,79 µs và
    # nhánh trúng ô vẫn trả `cached=True` — đo lại sau bản vá, ô 3 của script G vẫn `cached=True`.
    check_source(src)
    p = RetouchParams.from_dict(params) if params else RetouchParams()
    key = (str(src), _params_key(p))
    with _TILE_LOCK:
        hit = _TILE_FRAME
        if hit is not None and hit[0] == key:
            return hit[1], True, 0
        t0 = time.time()
        # Vứt khung cũ TRƯỚC khi dựng khung mới: giữ cả hai trong lúc render là 268 MB đỉnh
        # điểm cho một cái sắp bị vứt ngay sau đó.
        _TILE_FRAME = None
        doi = _TILE_GEN
        r = _render_full(src, p, _tuning())
        frame = to_u8(r.out)
        # THẢ NGAY, đừng đợi hết hàm. `FullRender` còn giữ hai mảng float32 khổ đầy — ảnh nguồn
        # và khung đã xử lý — tức **1,07 GB** ở 44,8 MP, trong khi thứ duy nhất còn cần là
        # `frame` (u8, 134 MB). Không có dòng này thì cả tỉ byte đó sống thêm tới lúc `return`,
        # đúng lúc đệm vừa nhận thêm 134 MB nữa.
        del r
        # Bảng núm đổi GIỮA CHỪNG lượt dựng này ⇒ khung vừa xong đã lỗi thời. Vẫn TRẢ nó (người
        # dùng đang chờ một ô, và ô này chỉ cũ đúng một nhịp), nhưng KHÔNG cất vào đệm — cất là
        # đóng đinh bảng núm cũ cho mọi ô sau đó. Xem `_TILE_GEN`.
        if _TILE_GEN == doi:
            _TILE_FRAME = (key, frame)
        return frame, False, round((time.time() - t0) * 1000)


def render_tile(path: str | Path, params: dict[str, Any],
                rect: "list[float] | tuple[float, float, float, float]",
                fmt: str = "png", quality: int = 95) -> tuple[bytes, dict[str, Any]]:
    """
    MỘT Ô ở ĐỘ PHÂN GIẢI THẬT (1:1), cắt từ khung xuất đầy đủ.

    `rect` = `[x, y, w, h]` **chuẩn hoá 0..1 theo KHUNG ĐÃ XỬ LÝ** — tức khung SAU cắt/xoay,
    đúng cái đang hiện trên màn hình. Cố ý không nhận pixel: app không biết trước khổ khung sau
    crop (`/render-size` mới biết), và một hệ toạ độ mà hai bên phải thoả thuận bằng một lời
    gọi thứ hai là một hệ toạ độ sẽ lệch. Chuẩn hoá thì cùng một `rect` đúng ở mọi khổ.

    MẶC ĐỊNH PNG, KHÔNG PHẢI JPEG. Cả tính năng này tồn tại để người ta soi pixel thật; nhét
    một codec mất mát vào giữa là dựng lại đúng lời nói dối vừa gỡ, chỉ tinh vi hơn. Ô
    1200×800 ra ~2 MB PNG qua localhost — rẻ không đáng kể so với lượt dựng khung vừa trả để có nó.
    """
    mmapalloc.dam_bao_luong()
    frame, cached, render_ms = tile_frame(path, params)
    t0 = time.time()
    fh, fw = frame.shape[:2]

    x0f, y0f, wf, hf = (float(v) for v in rect)
    # KẸP VÀO TRONG KHUNG, không báo lỗi. App kéo tới mép ảnh là chuyện thường xuyên nhất, và
    # một ô bị từ chối ở mép nghĩa là mép ảnh — chỗ hay có tóc bay và biên tách nền — là chỗ
    # duy nhất không soi được.
    x0 = int(np.clip(round(x0f * fw), 0, max(0, fw - 1)))
    y0 = int(np.clip(round(y0f * fh), 0, max(0, fh - 1)))
    w = int(np.clip(round(wf * fw), 1, min(fw - x0, TILE_MAX_SIDE)))
    h = int(np.clip(round(hf * fh), 1, min(fh - y0, TILE_MAX_SIDE)))

    tile = frame[y0:y0 + h, x0:x0 + w]
    ext = ".png" if fmt.lower() == "png" else ".jpg"
    enc = ([cv2.IMWRITE_PNG_COMPRESSION, 1] if ext == ".png"
           else [cv2.IMWRITE_JPEG_QUALITY, int(quality)])
    # Nén PNG mức 1, không phải mức mặc định 3: ô đi qua localhost nên vài trăm KB thừa không
    # ai thấy, còn 80 ms nén thừa thì thấy ngay trong lúc rê chuột.
    ok, buf = cv2.imencode(ext, tile, enc)
    if not ok:
        raise RuntimeError("Không mã hoá được ô 1:1")
    return buf.tobytes(), {
        # Khổ KHUNG — app cần nó để biết mức phóng nào mới thật sự là 1:1, và để quy `rect`
        # chuẩn hoá về pixel khi muốn nói cho người dùng biết họ đang đứng ở đâu trong ảnh.
        "frameWidth": int(fw), "frameHeight": int(fh),
        # Ô THẬT SỰ trả về, sau khi kẹp. Khác `rect` xin thì app phải đặt ảnh theo con số NÀY,
        # nếu không ô sẽ lệch đúng bằng phần bị kẹp — một lỗi lệch vài pixel ở mép ảnh.
        "x": x0, "y": y0, "w": w, "h": h,
        "format": ext[1:],
        "cached": bool(cached),
        # Hai con số tách nhau vì chúng nói hai chuyện khác nhau: `renderMs` là lần dựng khung
        # (0 khi trúng đệm), `ms` là phần cắt + nén mà MỌI ô đều trả.
        "renderMs": int(render_ms),
        "ms": round((time.time() - t0) * 1000),
        "bytes": int(len(buf)),
    }


def _as_dict(p: RetouchParams) -> dict[str, Any]:
    import json
    return json.loads(p.to_json())




# =================================================================================================
# Phiên chỉnh sửa — thứ khiến kéo slider không giật
# =================================================================================================


class Session:
    """
    Một ảnh đang mở, cùng toàn bộ thứ KHÔNG phụ thuộc giá trị slider.

    ĐÂY LÀ KHÁC BIỆT GIỮA 1560ms VÀ ~200ms MỖI LẦN KÉO SLIDER.

    Chi phí xử lý một ảnh chia làm hai loại rất khác nhau:

        phụ thuộc ẢNH        face mesh · 21 mask vùng · bản đồ ridge Frangi · dò đốm
                             → đắt (nửa giây ở 1600px), nhưng CHỈ CHẠY MỘT LẦN
        phụ thuộc SLIDER     các phép lọc
                             → rẻ, và là thứ duy nhất phải chạy lại khi kéo

    Bản đầu của `apply()` dựng `MaskCache` ngay bên trong, nên loại thứ nhất bị trả giá lại từ
    đầu ở MỖI lần kéo — cache tồn tại nhưng không bao giờ sống quá một lời gọi. Session giữ nó
    lại giữa các lần gọi, và đó chính xác là cơ chế khiến Evoto có 25 thanh trượt mà vẫn phản
    hồi tức thì.

    Nặng bao nhiêu cũng được, MIỄN LÀ nằm ở phía "phụ thuộc ảnh".
    """

    #: Phiên TƯƠNG TÁC (B1, 19/09) — phiên nháp khổ tạm do lượt làm ấm lúc rảnh dựng (`_lam_am_tuong_tac`). Tính
    #: trần RIÊNG trong `_SESSIONS` (`_TRAN_PHIEN_TUONG_TAC`), không ăn ghế của phiên nét — xem `session_for`.
    tuong_tac: bool = False
    #: Số lượt LÀM ẤM đang chạy trên phiên tương tác này (sau 3.0 §1). `session_for` công bố phiên TRƯỚC hai khung làm ấm
    #: (~1,7 s lạnh, cầm `_lock`); khung kéo thấy phiên mà vào `render` là ĐỨNG CHỜ khoá ấy 1,66–1,69 s (làn B đo 25/09).
    #: > 0 ⇒ `render_tuong_tac` coi như chưa có phiên (đi khung nét), không chờ. Đọc/ghi dưới `_SESSION_LOCK`.
    dang_am: int = 0
    #: Phiên phái sinh từ phiên nét (làn Z) — đặt trong `__init__`; mặc định lớp cho các đường dựng khác.
    phai_sinh: bool = False

    def __init__(self, path: str | Path, max_size: int | None = PREVIEW_MAX,
                 tuning: EngineTuning | None = None, draft: bool = False, giai_ma: str = "",
                 nguon: "Session | None" = None):
        """`nguon` (làn Z, 25/09) = phiên NÉT đang mở, ĐÃ GHIM, cùng ảnh + cùng `giai_ma`, khổ lớn hơn: phiên này PHÁI
        SINH từ nó — xem `_phai_sinh`. Không giữ tham chiếu tới `nguon` sau khi dựng xong."""
        self.t = tuning or _tuning()
        #: Phiên NHÁP — phiên khổ tạm của tầng tương tác (lưới MLS `DRAFT_MLS_GRID`, tấm vá
        #: `VIEN_LUOI_VA_NHAP`); tầng chất lượng, không phải danh tính ảnh. Khung tương tác dựng
        #: với `draft_hieu_ung=False` nên vẫn đủ hiệu ứng của khung nét — xem `render_tuong_tac`.
        self.draft = bool(draft)
        #: Giữ đường dẫn: hai thứ đắt nhất phụ thuộc ẢNH — trường nền và alpha chủ thể — được
        #: cache Ở CẤP MODULE theo đường dẫn, để phiên preview 1600px và phiên xuất 8192px của
        #: cùng một tấm ảnh dùng CHUNG một lần tính. Không có nó thì mỗi phiên trả lại 9 giây.
        self.path = str(path)
        # `true_aspect`: ảnh nháp phải CÙNG TỈ LỆ KHUNG với ảnh xuất — thứ Đại ca duyệt trên
        # màn hình mới đúng là thứ ra file. Xem `_load` và `core.proxy_size`.
        #: Chế độ giải mã nguồn (HM-RT-33/KT-28) — thuộc DANH TÍNH phiên (vào khoá `session_for`):
        #: công thức ≥ 7 của một RAW là một tấm nền KHÁC công thức 6 của cùng file.
        self.giai_ma = str(giai_ma or "")
        #: Alpha NGUỒN của ảnh (PNG/WebP có kênh trong suốt) — dữ kiện phụ-thuộc-ẢNH, đúng ranh
        #: giới Session: dò MỘT lần lúc mở, `None` với ảnh đục và mọi mã liên quan thành
        #: không-làm-gì. Chỉ dùng ở mép preview (`_render_locked` composite caro); KHÔNG bao giờ
        #: vào `apply()` nên các ô đệm (GeomCache/PortraitCache/OMemo) giữ khung SẠCH như cũ.
        #: `nbytes()` tự đếm nó qua `__dict__` — ngân sách RAM vẫn nói thật.
        #: Phiên PHÁI SINH (bgr thu từ phiên nét, không phải khung `_load`) — `gate_canvas` KHÔNG được mồi tấm chuẩn dùng
        #: chung bằng nó: tấm ấy khoá theo đường dẫn và khung nét/xuất cũng đọc (rà soát làn Z, 25/09).
        self.phai_sinh = nguon is not None
        if nguon is not None:
            self.bgr, self.meta, self.src_alpha = _phai_sinh(nguon, max_size)
        else:
            self.bgr, self.meta = _load(path, max_size, true_aspect=True, **giai_ma_sau.kw(self.giai_ma))
            self.src_alpha = doc_alpha_nguon(path, self.bgr.shape[:2])
        #: Memo K=1 của khối caro preview: (khoá, alpha-sau-geometry, tấm caro) — phần không
        #: đổi giữa các khung của một cú kéo slider. Xem khối caro trong `_render_locked`;
        #: `nbytes()` cũng tự đếm nó qua `__dict__`, và `release()` phải vứt nó cùng các ô khác.
        self._caro: "tuple | None" = None
        #: Sổ «kẹp do công thức màu gây ra» theo khoá `DOAN_PORTRAIT`, K ≤ 4 (CORE-01 · R2).
        #: Lượt trúng ô đệm không chạy bước màu nên không đo được — nó tra lại số của CHÍNH công
        #: thức ấy ở đây. Toàn số float, không giữ pixel nào, nên không vào ngân sách byte.
        self._kep_mau: "dict[tuple, float]" = {}
        # DÒ MỘT LẦN cho mỗi ảnh rồi thu phóng — xem `faces_at()`. Không dò trên `self.bgr`:
        # phiên 900px và phiên 1600px của CÙNG một ảnh sẽ cho hai khuôn mặt khác nhau, và ảnh
        # người dùng duyệt ở khổ này sẽ không khớp ảnh xuất ra ở khổ kia.
        # `giai_ma` khác rỗng ⟺ công thức ≥ 7 (`giai_ma_sau.BAN7`) ⇒ luật mặt «sắp trước, cắt sau».
        self.faces = faces_at(path, max(self.bgr.shape[:2]), self.t, sap_truoc_cat=bool(self.giai_ma))
        # Cache dựng trên MẢNH CẮT, khớp với thứ `apply()` sẽ xử lý.
        #
        # `faces` giữ toạ độ ẢNH ĐẦY ĐỦ, `crop_faces` giữ toạ độ MẢNH CẮT. Phải phơi cả hai:
        # dùng nhầm bộ này với cache của bộ kia thì mask vẫn dựng được, vẫn có hình khuôn mặt,
        # nhưng nằm lệch đúng bằng gốc hộp cắt — hàng trăm pixel. Đây là lỗi im lặng, vì không
        # có gì ném ngoại lệ cả.
        #: Neo khuôn mặt cho bước hình học — LƯỜI. Xem `anchor`.
        self._anchor: geometry.Anchor | None = None
        #: Trường nền cho bốn thanh làm sạch phông — LƯỜI, ~138 ms. Xem `backdrop`.
        self._backdrop = None
        self._backdrop_done = False
        #: SkinField cho lá chắn da của cọ rà — LƯỜI, ~138 ms. Xem `skinfield`.
        self._skinfield = None
        self._skinfield_done = False
        #: MEMO K=1 CỦA ALPHA CHỦ THỂ (RT-01, 06/09) — `(khổ, token mặt nạ) → alpha`.
        #: Xem `subject_alpha()` cho số đo và lý do. `None` = chưa có gì.
        self._subalpha: "tuple | None" = None

        self.boxes, self.crop_faces, self.caches = [], [], []
        for f in self.faces:
            box = _crop_for(self.bgr.shape[:2], f, self.t)
            sub, sub_face = _crop(self.bgr, f, box)
            self.boxes.append(box)
            self.crop_faces.append(sub_face)
            self.caches.append(masks.MaskCache(sub, sub_face, self.t))
        #: Bộ cache thứ hai cho hộp NECK (đáy nới `fs_neck_pad` — xem `_crop_for`). LƯỜI: đại
        #: đa số ảnh không kéo Neck Wrinkles, và không có cớ bắt mọi lần mở ảnh trả tiền cổ.
        self._neck_caches: list | None = None
        #: Cache TOÀN KHUNG cho bước bóp mặt — LƯỜI, xem `reshape_caches`.
        self._reshape_caches: list | None = None
        #: Memo cho phần việc chạy trên KHUNG ĐẦY ĐỦ, khoá do chính module đặt (hôm nay:
        #: `makeup:hair_alpha`). Dict rỗng chứ không None: nó phải TỰ đổ đầy ở lần đầu ai đó
        #: cần, và chỉ ai kéo thanh tương ứng mới trả — cùng khế ước lười với `backdrop`.
        self._frame_cache: dict = {}
        self._danh_dau_khung_tam()
        #: Ảnh đã retouch xong nhưng chưa cắt/xoay — xem `GeomCache`. Ô này chỉ được đổ đầy khi
        #: phiên này là phiên vừa render (`_claim_frame_caches`); mọi phiên khác giữ ô rỗng.
        self._geom = GeomCache()
        #: Ảnh đã xong chuỗi chân dung nhưng chưa bóp mặt — xem `PortraitCache`. Cùng chủ sở
        #: hữu, cùng hạn mức 2 phiên với `_geom`.
        self._portrait = PortraitCache()
        #: BỘ Ô MEMO K=1 CỦA PHIÊN (UNIFY PHA 3) — xem `OMemoPhien`. Cùng chủ sở hữu, cùng
        #: hạn mức 2 phiên với `_geom`/`_portrait` (ngân sách RAM §3.5 tính trên đúng hai chủ).
        #:
        #: `tier` lấy CẠNH DÀI THẬT của `self.bgr`, không phải `max_size` xin: `_load` giữ
        #: đúng tỉ lệ khung nên ảnh dọc xin 1600 có thể ra 1067×1600 — hai phiên xin hai
        #: `max_size` khác nhau vẫn có thể ra cùng khổ, và cái đi vào khoá phải là khổ THẬT.
        #: Nhãn `"preview"` để chỗ nào đó sau này thêm tầng `"export"`/`"tile"` thì không đụng
        #: khoá cũ (đường xuất hôm nay không có phiên nên không truyền bộ ô nào).
        self._omemo = OMemoPhien(("preview", int(max(self.bgr.shape[:2])), bool(self.draft)))
        #: KHOÁ RENDER CỦA PHIÊN. `service.py` chạy `ThreadingHTTPServer` và bốn endpoint dùng
        #: CHUNG phiên này: `/preview`, `/tile`, `/landmarks`, `/reshape/region`. Thêm nữa,
        #: `usePreviewScheduler` ghi rõ `AbortController` KHÔNG dừng được engine — một khung bị
        #: huỷ phía app vẫn chạy tới cùng phía server, nên hai lượt render CÓ THỂ chồng nhau
        #: trên đúng phiên này.
        #:
        #: Không có khoá thì hai luồng cùng ghi `_geom`/`_portrait`/`_frame_cache` và cùng dựng
        #: các thuộc tính LƯỜI (`_backdrop`, `_skinfield`, `_reshape_caches`) — tức trả 138 ms
        #: hoặc 460 ms hai lần cho cùng một việc, và tệ hơn: `GeomCache.put` đặt `_key` TRƯỚC
        #: `_arr`, nên một luồng đọc xen giữa hai dòng đó nhận khoá MỚI kèm mảng CŨ.
        #:
        #: Nối tiếp KHÔNG làm chậm tổng: đã đo 4 request song song mất 480 ms mỗi
        #: cái so với 281 ms khi chạy lần lượt — numpy/OpenCV đã tự đa luồng và chúng giành nhau
        #: đúng số nhân. Khoá này chỉ biến việc giành nhau thành xếp hàng.
        #:
        #: `RLock` chứ không `Lock`: `jpeg()` gọi `render()`, và đường soi 1:1 có thể gọi lồng.
        #: ĐƯỜNG XUẤT FILE KHÔNG ĐI QUA ĐÂY — `render_file`/`_render_full` tự nạp ảnh và tự
        #: dựng cache, không chạm `Session`. Nên "preview và export dùng chung một phiên" là
        #: chuyện KHÔNG xảy ra hôm nay; khoá này là cho các endpoint preview chồng nhau.
        self._lock = threading.RLock()
        #: SỐ GHIM — số người đã được `session_for` TRAO phiên này mà chưa render xong.
        #: Bất biến nó canh: «đã trao ra thì không ai được đổ ruột». `Session._lock` chỉ canh
        #: được lúc ĐANG render; cửa sổ giữa «lấy được phiên» và «bắt đầu render» thì không ai
        #: canh, và trên `ThreadingHTTPServer` + prefetch của app, 6 ảnh mở xen vào cửa sổ đó
        #: là `release()` đặt `bgr = zeros((1,1,3))` ⇒ lượt render của người đang cầm ném
        #: `cv2.error (-215) !_src.empty()` — một cái 500 ngẫu nhiên (đo 06/08, `px16_evict.py`).
        #: `session_for` tăng lúc trao (cả ba nhánh trúng/thua-đua/dựng-mới), `render()` giảm
        #: khi xong; hai đường chỉ-đọc (`render_output_size`/`landmark_overlay`/vùng-soi) tự
        #: `unpin()` vì không render. Đọc-ghi đều dưới `_SESSION_LOCK` — cùng khoá với sổ LRU,
        #: để «đuổi ai» và «ai đang được cầm» là một thế giới nhất quán.
        self._pins = 0
        # Gieo chỉ khi phiên nét dựng bằng CÙNG bảng núm (trừ lưới MLS nháp): lưu Control Center giữa lúc làm ấm thì phiên
        # nét cũ mang model/vùng của bảng cũ — tự tính như phiên thường (rà soát cuối 3.2).
        if (nguon is not None and len(nguon.faces) == len(self.faces)
                and dataclasses.replace(nguon.t, mls_grid=self.t.mls_grid) == self.t):
            try:
                self._gieo_tu(nguon)
            except Exception:                  # gieo chỉ là tăng tốc: hỏng thì phiên tự tính như phiên thường
                _LOG.exception("gieo memo từ phiên nét hỏng: %s", path)

    def _gieo_tu(self, nguon: "Session") -> None:
        """
        GIEO memo từ phiên nét `nguon` (làn Z, 25/09) — chỉ những model mà khổ tạm KHÔNG làm rẻ đi, và chỉ thứ đã đo
        lệch (ảnh Boss @992: 469 px > 2/255, max 11,3/255, toàn ở hộp mắt; làm ấm 3,3 → 0,9 s). Cùng `faces_at` ⇒ cùng thứ tự mặt; hộp cắt tỉ lệ lệch
        < 0,3 px ở khổ tạm.
          · TRƯỜNG TOẠ ĐỘ CHUẨN HOÁ (hàm trên [0,1]² của đúng vùng `mc.bgr`, xem `faceparse.FaceField` /
            `segment.SkinField`) của mảnh cắt mặt và của khung đầy cho bóp mặt: dùng CHUNG đối tượng, chỉ đọc —
            faceparse ~229 ms, segment ~20–100 ms mỗi lượt;
          · matte mi (model 768 cố định, ~615 ms/mắt ở MỌI khổ) — `mascara.gieo_matte` thu về hộp mắt khổ tạm.
        Chỉ đọc memo nguồn bằng `get` (nguyên tử — luồng khác có thể đang render phiên nét).
        """
        cap = list(zip(list(nguon.caches), self.caches))
        for mc_n, mc in cap:
            mascara.gieo_matte(mc_n._cache, mc_n.bgr, mc_n.face, mc._cache, mc.bgr, mc.face, self.t)
        if nguon._reshape_caches is not None:
            cap += zip(list(nguon._reshape_caches), self.reshape_caches)
        for mc_n, mc in cap:
            for k in ("parse", "contour:field", strayhair._CACHE_KEY, "vien_lop6:field"):
                v = mc_n._cache.get(k)
                if v is not None:
                    mc._cache[k] = v

    def warm(self) -> "Session":
        """Tính trước mọi mask. Gọi ngay sau khi mở ảnh, trong lúc người dùng còn đang nhìn."""
        for mc in self.caches:
            _ = mc.skin, mc.protect, mc.grid, mc.clip_mask
            # Hybrid Retouch Analyzer (spots + MediaPipe hair prior) cũng chỉ phụ thuộc ảnh.
            # Tính ở image-open để frame slider đầu tiên không bất ngờ cõng thêm ~157 ms.
            # TRỪ phiên PHÁI SINH (phiên nháp của tầng tương tác, làn R 26/09): phân tích (tóc con + mụn, 175 ms trên ảnh
            # B 1080×1920 của ma trận) là 88 % giá dựng phiên ấy mà khung tạm chỉ đọc khi vòng mặt chạy bước dùng nó
            # (`_PhanTichLuoi` — lười hay hăng TRÙNG BIT); công thức cần thì lượt làm ấm tự tính, công thức không cần thì
            # ghế sẵn sau ~30 ms thay vì ~200 ms.
            if not self.phai_sinh:
                # `ca_hai`: chưa biết công thức của ảnh ⇒ head tóc con của cả bản ≤ 7 lẫn ≥ 8 (+~10 ms, xem analyzer).
                _ = analyzer.analyze(mc.bgr, mc.face, self.t, mc, ca_hai=True)
            # Nhánh tóc bay trên nền (segmenter KHUNG thứ hai, 367 ms) KHÔNG còn tính ở đây —
            # đổi 02/08. Nó từng bắt MỌI ảnh mở ra trả 367 ms cho thanh Cleanup mặc định 0,
            # tức một buổi 400 ảnh là ~2,5 phút cho tính năng không ai bật. Nay nó theo đúng
            # khế ước lười của `backdrop`/`skinfield`: lượt render ĐẦU TIÊN có `stray_hair > 0`
            # tự tính qua `apply` rồi memo trong `mc._memo` (khoá theo khổ khung), các lượt sau
            # 0,0 ms. Ảnh ra không đổi — chỉ dời THỜI ĐIỂM tính, không đổi phép tính.
        return self

    @property
    def anchor(self) -> geometry.Anchor:
        """
        Neo khuôn mặt cho bước hình học, đo MỘT LẦN rồi giữ lại.

        Đo được 22ms (7ms thu về 1024px + 15ms dò MediaPipe). Nhỏ, nhưng một khung preview chỉ
        mất 19-22ms — để `geometry` tự đo mỗi lần render là NHÂN ĐÔI thời gian phản hồi của
        thanh Angle. Đây đúng là ranh giới "phụ thuộc ẢNH / phụ thuộc SLIDER" mà Session tồn
        tại vì nó.

        LƯỜI chứ không tính trong `__init__`: đại đa số preset không bật eye_alignment, và
        không có lý do bắt mọi lần mở ảnh trả tiền cho một tính năng ít khi dùng.

        Đo trên `self.bgr` — ảnh vừa đọc, CHƯA chỉnh màu — vì đó chính xác là thứ `apply()` sẽ
        tự đo nếu không ai truyền. Hai bên phải cho ra cùng một số, nếu không thì preview và
        export xoay lệch nhau.
        """
        if self._anchor is None:
            self._anchor = geometry.face_anchor(self.bgr, sap_truoc_cat=bool(self.giai_ma))   # luật mặt bản 7
        return self._anchor

    @property
    def backdrop(self):
        """
        Trường nền cho bốn thanh làm sạch phông, đo MỘT LẦN rồi giữ. ~138 ms.

        LƯỜI vì cùng lý do như `anchor`: đại đa số ảnh không đụng tới tab Phông nền, và không có
        cớ gì bắt mọi lần mở ảnh trả 138 ms cho một tab chưa ai bấm vào.
        """
        if not self._backdrop_done:
            self._backdrop_done = True
            # Tái dùng skinfield KHI ĐÃ CÓ SẴN (0,4 ms thay vì ~246 ms, ảnh ra trùng khít
            # từng pixel — đo 02/08). Chưa có thì KHÔNG ép tính: ép là trả 138 ms skinfield
            # để tiết kiệm 138 ms measure — hoà vốn cộng thêm rủi ro.
            field = self._skinfield if self._skinfield_done else None
            self._backdrop = background.measure(self.bgr, field=field)
        return self._backdrop

    @property
    def skinfield(self):
        """
        `segment.SkinField` toàn khung cho lá chắn da của cọ rà (`background.punch_spots`) —
        đo MỘT LẦN rồi giữ, ~138 ms, cùng khế ước lười với `backdrop`: chỉ ai rà cọ mới trả.

        KHÔNG dùng `MaskCache.field`: cache đó sống theo MẢNH CẮT quanh mặt và cố ý trả None
        khi faceparse dùng được — còn lá chắn cần mặt phẳng body-skin (ngón tay, cổ) trên TOÀN
        khung ảnh.
        """
        if not self._skinfield_done:
            self._skinfield_done = True
            try:
                from . import segment
                self._skinfield = segment.segment(self.bgr)
            except Exception:
                self._skinfield = None
        return self._skinfield

    def gate_canvas(self) -> np.ndarray:
        """
        Tấm chuẩn của cổng tóc con cho ảnh của phiên này — `gate_canvas_at(self.path)`. Phiên ở
        khổ chuẩn (1600, khổ mặc định) đưa chính `self.bgr` làm mồi nên không đọc file lần hai;
        phiên ở khổ khác (1601, 1680…2600 trên màn Retina) đọc file MỘT lần cho mỗi ảnh.

        Là PHƯƠNG THỨC, không phải thuộc tính dựng sẵn: `apply` và `hairrestore.mask_overlay`
        nhận nó dưới dạng hàm và chỉ gọi khi có nét TÔ THÊM — ảnh không ai cầm cọ không trả gì.
        """
        return gate_canvas_at(self.path, frame=None if self.phai_sinh else self.bgr,
                              full_wh=(int(self.meta["width"]), int(self.meta["height"])),
                              **giai_ma_sau.kw(self.giai_ma))

    def subject_alpha(self, shape: tuple) -> "np.ndarray | None":
        """
        Alpha chủ thể ở khổ `shape`, cho việc ĐỔI NỀN. **KHÔNG BAO GIỜ TỰ DỰNG** — xem dưới.

        Hai tầng, hai vòng đời: `subject_at()` cache theo ĐƯỜNG DẪN (9 giây, dùng chung mọi khổ),
        còn `subject.at()` kéo giãn + tinh biên theo KHỔ (rẻ). Không gộp — gộp lại thì đổi khổ
        render là trả lại 9 giây.

        `compute=False` LÀ CẢ NỘI DUNG BẢN SỬA 01/08. Session chỉ phục vụ `/preview`, mà app
        treo hạn 8 giây cho `/preview`. Một khung xem trước tự ý gọi BiRefNet mất 9–30 giây, tức
        LUÔN LUÔN bị app tự huỷ, và người dùng nhận đúng hai thứ sai: chip "preview đã cũ" và
        ô đỏ trong dải phim — cho một engine đang chạy hoàn toàn đúng. Đo được 3/3 lần, chết ở
        giây thứ 8,5–8,9 sau cú bấm chip Màu.
        Chưa có mặt nạ thì khung này giữ nguyên phông cũ và `render_preview` KHAI RA ("matte":
        "cold") để app gọi `/matte` — chỗ duy nhất được phép trả chín giây, và là chỗ có thanh
        tiến độ. Export (`render_file`) đi thẳng `subject_at()` với `compute=True` như cũ: ở đó
        không có ai bấm huỷ, và một ảnh xuất ra thiếu mặt nạ là một ảnh sai.

        ==========================================================================================
        MEMO K=1 — RT-01 (06/09). VÌ SAO, VÀ VÌ SAO NÓ KHÔNG ĐỔI MỘT PIXEL NÀO
        ==========================================================================================
        Đại ca báo: «Remove background → thay ảnh nền → chỉnh zoom/vị trí để căn nền ⇒ giật/lag».
        ĐO TRƯỚC KHI ĐOÁN — `cProfile` trên 6 khung `/preview` liên tiếp của đúng cú kéo đó
        (Test Image00008.jpg 8192×5464, nền Test Image00009.jpeg, proxy 1600, mặt nạ ĐÃ nóng):

            render một khung                     148 ms
            └─ Session.subject_alpha             130 ms   ← 88% của cả khung
               └─ subject.at → _strand_boost     107 ms   (dilate ×558, distanceTransform ×18)
            └─ background.apply                   19 ms
            khổ nháp 600 px                      122 ms   ← nháp KHÔNG cứu được, vì phần đắt
                                                            không nằm ở khổ proxy

        Tức 6,4 khung/giây cho một thao tác CĂN CHỈNH BẰNG MẮT. Và 130 ms ấy tính lại y hệt nhau
        ở mọi khung: hàm này chỉ đọc `subject_at(self.path)` (cache theo ĐƯỜNG DẪN), `shape`,
        `self.bgr` và `self.faces[0].ipd` — BỐN thứ bất biến trong đời một phiên. Không có tham
        số nào của `params` chạm vào nó. `image_zoom`/`image_offset` là tham số của TẤM NỀN, áp
        SAU alpha; kéo chúng mà dựng lại alpha là đúng nghĩa «tính lại thừa».

        Khoá gồm `token` chứ không chỉ `shape`: `subject_at(..., compute=False)` trả `None`
        trước `/matte` và trả mặt nạ THẬT sau đó — hai đầu vào khác nhau dưới cùng một `shape`.
        `_matte_token()` là con số đã có sẵn cho đúng câu hỏi ấy (`TokenNgoai.matte` trong
        `_render_locked` dùng chính nó), nên ở đây không có khoá thứ hai để quên đồng bộ.

        K=1 chứ không phải LRU: một phiên render ở đúng một khổ (`Session` đã khoá theo
        `(path, max_size)`), nên ô thứ hai là ô không bao giờ trúng. Ô này ~un-nén 6 MB float32
        ở 1600px; `nbytes()` tự đếm nó qua `__dict__` và `release()` vứt nó cùng các ô khác.

        ĐO LẠI TRONG BẢN CÀI. Số ở trên là cProfile trên engine DEV; sổ đòi con số
        của mã CHẠY TRÊN MÁY NGƯỜI DÙNG. `bench/do_keo_nen.py --engine <.app>/Contents/
        Resources/engine`, chạy bằng chính script mồi `.venv/bin/python3` của gói, 12 khung kéo
        Zoom+Vị trí nền, trung vị mỗi khung:

            engine trong .app     memo TẮT 175,2 ms → BẬT 22,5 ms   (7,78×; 5,7 → 44 khung/s)
            engine dev            memo TẮT 147,3 ms → BẬT 18,8 ms   (7,82×; 6,8 → 53 khung/s)

        Gói chậm hơn dev ~17% ở CẢ HAI cột — giá của framework Python 3.12 + `PYTHONDONT-
        WRITEBYTECODE` trong bundle đã ký, không phải memo hụt trong gói. Ba đối chứng chạy
        cùng lượt: 12/12 khung ra hash KHÁC nhau (khung thật sự dựng lại, không phải đệm trả ảnh
        cũ), lượt tắt memo chậm 7,8× (máy đo nhìn thấy được thứ nó đo — bằng nhau là máy đo
        hỏng, vứt lượt), và 12/12 khung TRÙNG BIT giữa hai lượt (memo không đổi một pixel nào).
        """
        coarse = subject_at(self.path, compute=False)
        if coarse is None:
            return None
        token = _matte_token(self.path)
        key = (tuple(int(v) for v in shape[:2]), token)
        hit = self._subalpha
        if hit is not None and hit[0] == key:
            return hit[1]
        ipd = float(self.faces[0].ipd) if self.faces else None
        alpha = subject.at(coarse, shape, guide=self.bgr, ipd=ipd)
        self._subalpha = (key, alpha)
        return alpha

    def alpha_ghep(self, params: RetouchParams, skip_crop: bool = False) -> "np.ndarray | None":
        """
        HỆ SỐ GHÉP CHỦ THỂ của khung `/preview` (25/09) — đúng mảng `sub` mà `background.apply` nhân vào phép ghép
        `out·sub + plate·(1−sub)`, ĐÃ QUA hình học cuối (cùng crop/anchor/skip_crop với khung). `None` = không đổi nền,
        công thức ngoài hợp đồng tuyến tính (`ghep_tuyen_tinh`), hay mặt nạ còn LẠNH (không bao giờ tự dựng — cùng
        luật `subject_alpha`).

        VÌ SAO: lớp LUT kéo màu dựng `After + Δf(B′)`, và trên công thức THAY NỀN thì Δf phải nhân đúng hệ số ghép —
        nền mới (trắng của Boss) không đổi theo thanh màu, mép tóc đổi đúng tỉ lệ alpha. Đo 25/09 trên công thức thật
        (8192×5464, bản 6, nền trắng): thiếu hệ số này, cú kéo màu đi khung nét — 1 khung mỗi ~1,4 s.
        Dựng từ CÙNG ba mảnh đường render dùng (`subject_alpha` memo K=1, `background.shape_alpha`, `geometry.apply`
        — cùng mẹo alpha-qua-hình-học của khối caro bên dưới), không chép lại phép nào.
        """
        if not background.ghep_tuyen_tinh(params.background):
            return None
        # Tấm nền không dựng được (ảnh nền mất/hỏng, gradient lỗi) ⇒ `background.apply` KHÔNG ghép, khung giữ phông cũ
        # và chấm màu cả phông — hệ số ghép lúc ấy là dối (soát 25/09). Caro của `transparent` không cần tấm.
        if (str(getattr(params.background, "mode", "")).lower() != "transparent"
                and background._plate(params.background, self.bgr.shape[:2]) is None):
            return None
        need = bool(params.crop.eye_alignment or params.crop.subject_locate)
        with self._lock:
            sub = self.subject_alpha(self.bgr.shape[:2])
            if sub is None:
                return None
            sub = np.asarray(sub, dtype=np.float32)
            if not np.isfinite(sub).all():
                sub = np.nan_to_num(sub, nan=0.0, posinf=1.0, neginf=0.0)
            ipd = float(self.faces[0].ipd) if self.faces else None
            sub = background.shape_alpha(np.clip(sub, 0.0, 1.0), params.background, ipd=ipd)
            return np.clip(geometry.apply(sub, _crop_for_render(params.crop, skip_crop),
                                          self.anchor if need else None), 0.0, 1.0)

    @property
    def reshape_caches(self) -> list:
        """
        MaskCache TOÀN KHUNG cho bước bóp mặt — dựng MỘT LẦN mỗi phiên, trên `self.bgr`.

        HAI quyết định, cả hai đều là luật chứ không phải tối ưu:

        1. SỐNG THEO PHIÊN. `apply()` từng dựng cache này mới toanh mỗi lần render, nên memo
           contour/faceparse/segment treo trong nó chết theo từng nấc slider — TỰ ĐO trên
           Session.render thật @1600px, demo_train_7: kéo jaw 549–678 ms/khung với
           `contour.extract` chạy lại 6/6 khung; kéo nose (cần boundary từ việc 2) 588–712
           ms/khung, 4/4 khung. Toàn bộ phần đó chỉ phụ thuộc ẢNH.

        2. DỰNG TRÊN `self.bgr` (TRƯỚC bước màu), không phải trên `out` sau màu. Mask mà đổi
           theo thanh màu là vi phạm đúng luật "mask không phụ thuộc slider" của `masks.py`
           (bản cũ vi phạm: mỗi nấc nhiệt độ màu cho một MaskCache khác). Preset không đụng
           màu thì `out == bgr` từng bit nên kết quả không đổi một pixel nào.

        LƯỜI vì đại đa số preset không bóp mặt — cùng khế ước với `anchor`/`backdrop`.
        """
        if self._reshape_caches is None:
            rc = [masks.MaskCache(self.bgr, f, self.t) for f in self.faces]
            if self.draft:
                # PHIÊN NHÁP (tầng tương tác B1): tấm nền vá viền dựng ở lưới THƯA hơn — Telea của nó là
                # phí CỐ ĐỊNH theo lưới (không co theo khổ khung), đo 19/09 @1200: bước bóp mặt khung kéo Da 48 → 24 ms.
                # Chỉ phiên nháp; phiên nét và đường xuất giữ lưới `_VIEN_LUOI_VA` (bất biến preview↔xuất không đổi).
                for mc in rc:
                    mc.luoi_va = reshape.VIEN_LUOI_VA_NHAP
            self._reshape_caches = rc
        return self._reshape_caches

    def _caches_for(self, params: RetouchParams) -> list:
        """
        Bộ MaskCache khớp với hộp mà `apply` sẽ cắt cho `params` này.

        Hộp chỉ đổi ở RANH GIỚI neck 0↔>0 (xem `_crop_for`), nên chỉ cần đúng HAI bộ: bộ gốc
        dựng ở `__init__` và bộ hộp-neck dựng LƯỜI ở lần đầu kéo Neck Wrinkles lên khỏi 0.
        Lần đầu đó trả một lần dựng cache + analyze cho mảnh sâu hơn (~nửa giây ở 1600px) —
        chấp nhận theo thiết kế, các frame sau trúng memo như thường. Kéo về 0 rồi lên lại
        KHÔNG trả thêm lần nào nữa vì bộ neck được giữ nguyên bên cạnh bộ gốc.

        Mặt nào mà nới đáy không đổi hộp (cằm đã sát mép dưới ảnh) thì DÙNG CHUNG cache gốc —
        `MaskCache` bất biến theo slider nên chia sẻ là an toàn, và đỡ một lần dựng vô ích.
        """
        if float(params.wrinkle.neck) <= 0.0:
            return self.caches
        if self._neck_caches is None:
            built = []
            for i, f in enumerate(self.faces):
                box = _crop_for(self.bgr.shape[:2], f, self.t, params)
                if box == self.boxes[i]:
                    built.append(self.caches[i])
                    continue
                sub, sub_face = _crop(self.bgr, f, box)
                built.append(masks.MaskCache(sub, sub_face, self.t))
            self._neck_caches = built
        return self._neck_caches

    def render(self, params: RetouchParams, skip_crop: bool = False,
               khong_dem: bool = False, *,
               diem_neo: "tuple[str, np.ndarray] | None" = None,
               draft_hieu_ung: "bool | None" = None) -> np.ndarray:
        """
        `skip_crop=True` trả về khung CHƯA CẮT.

        `khong_dem=True` (CORE-01, 18/09) — KHUNG PHỤ KHÔNG ĐƯỢC ĐÈ Ô ĐỆM CỦA KHUNG AFTER. App xin hai loại
        khung phụ trên CÙNG phiên `(path, khổ, nét)` với After: ảnh «trước màu» B′ của LUT kéo (chỉ
        crop/heal/reshape/liquify) và ảnh Before (`{}`/chỉ crop). Ba ô đệm khung đều K=1 ⇒ mỗi khung phụ ĐÁ
        công thức After ra khỏi `GeomCache`/`PortraitCache`/memo da: khung After kế tiếp (chốt màu, hỏi lại
        LaMa, đổi crop) dựng lại TRỌN chuỗi thay vì trúng ô — đo bằng `tests/test_khung_phu_khong_dem.py`.
        Cờ này dựng khung KHÔNG ô đệm khung nào (không đọc, không ghi, không giành quyền chủ ô); `MaskCache`
        của phiên — nơi memo LaMa/mask sống — vẫn dùng chung. Pixel trùng từng bit với đường có đệm.

        Chỉ dùng khi công cụ Crop đang mở: khung cắt và tám tay nắm phải nằm trên ảnh đầy đủ, nếu
        không thì người dùng đang kéo một khung cắt trên một ảnh đã bị cắt rồi — không có cách nào
        nới rộng lại vùng chọn. Lightroom làm đúng như vậy: vào chế độ Crop là hiện lại toàn khung.

        NỐI TIẾP THEO PHIÊN — xem `self._lock` trong `__init__`. Toàn thân hàm nằm trong khoá vì
        hai lượt render chồng nhau trên một phiên là chuyện CÓ THẬT (app huỷ request nhưng engine
        vẫn chạy tiếp), và hai lượt đó cùng ghi vào ba ô đệm và bốn thuộc tính lười.

        `finally: unpin()` là ĐIỂM HẾT HẠN của ghim mà `session_for` cấp lúc trao phiên — xem
        `_pins`. Nằm ở đây chứ không ở người gọi vì «render xong» là đúng mốc định nghĩa
        cho bất biến, và vì mọi đường nóng (`render_preview` → `jpeg` → đây) đi qua đúng một
        lần. Phiên dựng tay (bench/test, không qua `session_for`) có `_pins = 0` và `unpin`
        kẹp sàn 0 — giảm thừa là không-làm-gì, không âm sổ.
        """
        try:
            with self._lock:
                return self._render_locked(params, skip_crop, khong_dem,
                                           diem_neo=diem_neo, draft_hieu_ung=draft_hieu_ung)
        finally:
            self.unpin()

    def _token_cho(self, params: RetouchParams) -> "TokenNgoai":
        """
        TOKEN MẢNG NGOÀI cho công thức này (prior tóc con · matte) — và ghi prior vào `_frame_cache` như mọi lượt
        dựng. Tách khỏi `_render_locked` (B1, 19/09) để `diem_neo_cho` dựng ĐÚNG khoá mà lượt dựng nét đã dùng;
        thân nguyên văn, xem các chú thích tại chỗ gọi cũ.
        """
        stray_prior = _cached_strayhair_subject(
            self.path,
            params.blemish.stray_hair,
        )
        stray_tag = _subject_cache_tag(self.path, stray_prior)
        if stray_prior is None:
            self._frame_cache.pop(_STRAYHAIR_SUBJECT_KEY, None)
            self._frame_cache.pop(_STRAYHAIR_SUBJECT_TAG_KEY, None)
        else:
            self._frame_cache[_STRAYHAIR_SUBJECT_KEY] = stray_prior
            if stray_tag is None:
                self._frame_cache.pop(_STRAYHAIR_SUBJECT_TAG_KEY, None)
            else:
                self._frame_cache[_STRAYHAIR_SUBJECT_TAG_KEY] = stray_tag
        return TokenNgoai(
            stray=None if stray_prior is None else (stray_tag or id(stray_prior)),
            matte=_matte_token(self.path),
        )

    def diem_neo_cho(self, params: RetouchParams, *, truoc_da: bool = False,
                    kich_thuoc: "tuple[int, int] | None" = None,
                    chi_mau: bool = False) -> "tuple[str, np.ndarray | tuple, bool] | None":
        """
        ĐIỂM NEO của phiên NÉT này cho một khung tương tác của `params` (B1, 19/09) — hoặc None (không neo nào còn
        đúng ⇒ người gọi đi khung nét như cũ).

        Ba bậc, bậc sau hơn bậc trước ở chỗ bỏ được nhiều việc hơn (bậc ba «trước màu» bỏ được ít nhất):
          · "chan_dung" — ô `PortraitCache` còn sống dưới ĐÚNG khoá của `params` (chỉ nhóm SAU điểm cắt đổi: kéo
            Bóp mặt). Pending được nhận chừng nào số-đời chưa đổi — cùng luật `_cell_song` của chính ô.
          · "truoc_da" — neo `OMemoPhien.truoc_da` dưới khoá `khoa_truoc_da` (chỉ skin/makeup/đuôi đổi: kéo Da).
            Neo pending hết hạn khi số-đời LaMa tăng (worker vừa về: neo thiếu lớp mới — dựng khung nét lại).
          · "truoc_mau" (làn Y, 25/09) — bậc ba, chỉ khi neo «trước da» vắng/lệch khoá và không xin riêng `truoc_da`:
            neo `OMemoPhien.truoc_mau` dưới khoá `khoa_truoc_mau` (chỉ chuỗi màu/da/makeup/đuôi đổi: kéo màu). Trả
            `(khung, frozenset mặt đã vá cụm)`. Bản < 4 bị từ chối (`neo-mau-ban-cu`): LaMa nếp / phục hồi còn chạy SAU
            màu, mà khung tương tác (`draft=False`) sẽ chạy chúng ở khổ tạm. Cùng luật pending/số-đời với «trước da».
        Không ghi sổ trúng/trượt, không giương cờ pending. Nếu có `kich_thuoc`, giữ đúng một neo thu nhỏ
        chỉ-đọc dưới khoá loại/đối tượng nguồn/kích thước, sau khi xác nhận neo còn hợp lệ. Không có kích thước
        thì neo «trước da» được dán thành bản mới; ô chân dung vẫn trả mảng chỉ-đọc.
        """
        t_k = time.perf_counter()
        with self._lock:
            _TT_TLS.cho_khoa_neo = time.perf_counter() - t_k      # chờ khoá phiên NÉT (lượt nét/B′/làm ấm đang cầm)

            def thu(loai, source, build):
                if kich_thuoc is None:
                    return build()
                cached = self._omemo.neo_thu
                if cached is not None and cached[0] == loai and cached[1] is source and cached[2] == kich_thuoc:
                    return cached[3]
                small = cv2.resize(np.ascontiguousarray(build()), kich_thuoc, interpolation=cv2.INTER_AREA)
                small.flags.writeable = False
                self._omemo.neo_thu = (loai, source, kich_thuoc, small)
                return small

            if not self.faces:
                _roi_tt("khong-mat")
                return None
            token = self._token_cho(params)
            arr, treo = self._portrait.nhin(params, token)
            if arr is not None and not truoc_da and not chi_mau:
                return "chan_dung", thu("chan_dung", arr, lambda: arr), treo
            neo = self._omemo.truoc_da
            # `chi_mau` (làn R 26/09 sau 3.4 — chỉ lượt mồi `_am_mau`): đi thẳng bậc ba như khung kéo màu đầu tiên sẽ đi.
            if chi_mau or neo is None or neo[0] != khoa_truoc_da(params, token):
                ly_da = "khong-neo" if neo is None else "neo-lech-khoa"
                if truoc_da:
                    _roi_tt(ly_da)
                    return None
                # Bậc ba — neo «trước màu». Bậc ấy không áp dụng (bản cũ / chưa có neo màu) ⇒ lý do vẫn là của bậc «trước
                # da» (cú kéo Da/Bóp mặt không bị đổ oan cho neo màu — rà soát làn Y); lệch cả hai ⇒ ghi cả hai.
                if pipeline_version_of(params) < PIPELINE_VERSION_NEP_TRUOC_MAU:
                    _roi_tt(ly_da)
                    return None
                neo = self._omemo.truoc_mau
                if neo is None:
                    _roi_tt(ly_da)
                    return None
                if neo[0] != khoa_truoc_mau(params, token):
                    _roi_tt(f"{ly_da}|neo-mau-lech-khoa")
                    return None
                if neo[3] and neo[4] != wrinkle.lama_moc():
                    _roi_tt("neo-lama-het-han")
                    return None
                # Không kích thước ⇒ trả BẢN SAO (như «trước da»): không để người gọi cầm mảng ghi được của chính neo.
                khung_m = neo[1]
                return "truoc_mau", (thu("truoc_mau", neo, lambda: khung_m if kich_thuoc else khung_m.copy()),
                                     neo[2]), bool(neo[3])
            if neo[3] and neo[4] != wrinkle.lama_moc():
                _roi_tt("neo-lama-het-han")
                return None
            # HỘP MẶT CHỒNG NHAU ⇒ KHÔNG NEO. Mảnh của mặt i ≥ 1 cắt từ khung ĐANG GHI DẦN của vòng mặt nét, nên phần
            # chồng lên hộp mặt trước đã mang pixel CUỐI của mặt ấy (mịn · makeup · hạt của công thức cũ); dán vào khung
            # neo rồi vòng tương tác chạy lại đuôi của mặt 0 lên chúng = mịn/makeup chồng hai lớp ở vùng chồng. Không
            # dựng lại được «trước da» đúng của vùng ấy mà không chạy lại tông/mụn/nếp ⇒ đi khung nét (kết cục an toàn).
            # Nhánh "chan_dung" ở trên không dính: nó là khung ĐÃ XONG cả chuỗi chân dung.
            hop = [b for b, _m in neo[2]]
            for a in range(len(hop)):
                for b in range(a + 1, len(hop)):
                    (ya, xa), (yb, xb) = hop[a], hop[b]
                    if ya.start < yb.stop and yb.start < ya.stop and xa.start < xb.stop and xb.start < xa.stop:
                        _roi_tt("mat-chong")
                        return None
            def dung():
                khung = np.array(neo[1], dtype=np.float32, copy=True)
                for (ys, xs), manh in neo[2]:
                    khung[ys, xs] = manh
                return khung
            return "truoc_da", thu("truoc_da", neo, dung), bool(neo[3])

    def lam_am_tuong_tac(self, params: RetouchParams) -> None:
        """
        Dựng sẵn phần phụ-thuộc-ẢNH của bóp mặt ở khổ này khi CHƯA có điểm neo nào để làm ấm bằng một khung thật
        (B1, 19/09 — xem `render_preview(lam_am=True)`): cache toàn khung + memo lười của nó (đường viền, trường phân
        vùng, dải vá). Chỉ khi công thức có bóp mặt — cùng khế ước lười với `reshape_caches`. Ảnh ra vứt đi.
        """
        with self._lock:
            if not self.faces or reshape.is_identity(params.reshape):
                return
            rc = self.reshape_caches
            anh = to_float(self.bgr)
            for i, f in enumerate(self.faces):
                reshape.warp(anh, f, params.reshape, self.t, rc[i], None, gpu=False,
                             face_size_local=pipeline_version_of(params) >= PIPELINE_VERSION_FACE_SIZE_LOCAL,
                             headpose_canonical=pipeline_version_of(params) >= PIPELINE_VERSION_HEADPOSE_CANONICAL,
                             tail_subject=pipeline_version_of(params) >= PIPELINE_VERSION_BAN_8,
                             eye_exact=pipeline_version_of(params) >= PIPELINE_VERSION_BAN_8)

    def _render_locked(self, params: RetouchParams, skip_crop: bool = False,
                       khong_dem: bool = False, *,
                       diem_neo: "tuple[str, np.ndarray] | None" = None,
                       draft_hieu_ung: "bool | None" = None) -> np.ndarray:
        # Chỉ chạm vào `self.anchor` khi thật sự cần — đọc thuộc tính này lần đầu là 22ms.
        need = bool(params.crop.eye_alignment or params.crop.subject_locate)
        # Cùng nguyên tắc, với hai bậc giá KHÁC HẲN nhau: `backdrop` là 138 ms, `subject_alpha`
        # là 9 GIÂY. Cả hai chỉ được chạm khi tab Phông nền thực sự bật, và cái thứ hai chỉ khi
        # người dùng thực sự đổi nền.
        bg_on = background.touched(params.background)
        # `skinfield` (138 ms, một lần) CHỈ khi có nét cọ rà — đúng khế ước "chỉ ai dùng mới trả".
        # Từ đợt 2 có thêm MỘT người dùng nữa: "Đều tông da thân" cần lớp body-skin của cùng
        # SkinField đó để biết đâu là cổ/vai/tay. Cùng một lần suy luận, cùng một khế ước lười.
        spots_on = (bool(getattr(params.background, "spots", None))
                    and background.replaces(params.background)) \
            or float(params.tone.unify_body) > 0.0
        # Cache bóp mặt CHỈ khi bóp mặt thật sự bật — cùng khế ước "chỉ ai dùng mới trả".
        rs_on = bool(self.faces) and not reshape.is_identity(params.reshape)
        # ── KHUNG THIẾU MẶT NẠ KHÔNG ĐƯỢC TRÚNG ĐỆM CỦA KHUNG CÓ MẶT NẠ ────────────────────
        # `GeomCache` giữ ĐÚNG MỘT mảng, khoá bằng params (trừ crop/vignette). Một khung render
        # lúc chưa có mặt nạ có ĐÚNG bộ params ấy nhưng KHÔNG có phông mới. Để nó nằm lại trong
        # đệm thì sau khi `/matte` xong, lượt render kế tiếp trúng đệm và trả về đúng tấm ảnh
        # chưa đổi nền — người dùng chờ đủ chín giây, thanh tiến độ chạy xong, và ảnh KHÔNG ĐỔI
        # GÌ CẢ. TỰ ĐO 01/08: |Δ| so với ảnh gốc = 0.0000 ở lượt render sau `/matte`, trong khi
        # con số đúng là 0.8000 trên 20.1% khung. Đây là cách hỏng tệ nhất trong cả bản sửa này,
        # vì mọi thứ khác đều báo "xong".
        #
        # ĐỔI CÁCH TRỊ (UNIFY PHA 4): mặt nạ nay vào KHOÁ bằng token (`TokenNgoai.matte`) thay
        # vì `self._geom.clear()` + cấm ô. Dọn-bằng-tay là anh em ruột của quên-trường-khoá —
        # nó đúng chừng nào không ai quên, mà đã đếm được năm lần quên trong
        # bảy ngày. Token thì không có chỗ để quên: `/matte` xong là tag đổi ⇒ khoá đổi ⇒ MISS.
        # Đổi lại, khung chụp lúc mặt nạ còn LẠNH nay ĐƯỢC vào ô dưới token «lạnh» — kéo thanh
        # Làm mờ phông trong lúc chờ `/matte` hết phải dựng lại cả chuỗi mỗi khung.
        #
        # `_portrait` KHÔNG khai `matte` trong `mang_ngoai`, và đó là hệ quả trực tiếp của chỗ
        # cắt: điểm đệm chân dung nằm TRƯỚC `background.apply`, nên mảng nó giữ chưa hề chạm
        # tới phông nền. Ai dời điểm cắt xuống dưới node 28 thì phải thêm "matte" vào
        # `DOAN_PORTRAIT.mang_ngoai`, nếu không lỗi 01/08 quay lại nguyên vẹn.
        # Stray Hair chỉ đọc BiRefNet đã được một workflow khác làm nóng. Prior xuất hiện giữa
        # hai khung là ĐỔI ĐẦU VÀO của node 11 dưới CÙNG params — trước pha 4 trị bằng hai lời
        # gọi `clear()`, nay bằng `TokenNgoai.stray` trong khoá của CẢ HAI đoạn (node 11 đứng
        # trước cả hai điểm cắt).
        # Token prior: BĂM NỘI DUNG khi tra được (`_SUBJECT_TAG` có sẵn), rơi về
        # `id()` khi không — `id()` tái lập ĐÚNG phép `old is not new` của mã trước pha 4, tức
        # tệ nhất là hoà, không bao giờ tệ hơn. Object prior còn sống chừng nào `_frame_cache`
        # ở trên còn giữ nó, nên `id()` không bị tái dụng dưới chân mình. (Thân: `_token_cho`.)
        token = self._token_cho(params)

        # `khong_dem`: khung phụ (B′/Before) — không giành quyền chủ ô (giành là có thể thu hồi ô của phiên
        # KHÁC cho một khung không ai đệm), không đọc/ghi ô nào. Xem docstring `render`.
        geom, portrait = (None, None) if khong_dem else _claim_frame_caches(self)
        out = apply(self.bgr, params, self.t, quality="fast",
                    # `draft_hieu_ung` (B1): khung tương tác chạy trên phiên NHÁP (lưới MLS/dải vá của tầng nháp)
                    # nhưng ĐỦ hiệu ứng của khung nét ở phần đuôi (tóc bay khung, phục hồi tóc) — không được im.
                    draft=(self.draft if draft_hieu_ung is None else bool(draft_hieu_ung)),
                    diem_neo=diem_neo,
                    # HM-KT-06: `_moc_preview()` = `_ghi_buoc if _DO_BUOC else None` khi lượt không mang cờ huỷ.
                    progress=_moc_preview(),
                    faces=self.faces, caches=self._caches_for(params),
                    backdrop=self.backdrop if bg_on else None,
                    # `needs_matte` chứ KHÔNG phải `replaces` — đúng như `background.apply()`
                    # dặn trong chính docstring của tham số này. Hai hàm lệch nhau đúng một ca:
                    # thanh Background Blur. Với `replaces`, kéo thanh mờ thì UI trả chín giây
                    # cho `/matte` rồi render lại bằng mask MediaPipe 256² — tức tiền đã trả mà
                    # hàng không nhận: biên tóc bệt, hoặc mất sợi tóc bay, hoặc còn một quầng
                    # phông nét quanh đầu. Giờ không tốn thêm gì để sửa: `subject_alpha` đã
                    # không tự dựng nữa, chưa có mặt nạ thì nó trả None y như trước.
                    subject_alpha=(self.subject_alpha(self.bgr.shape[:2])
                                    if background.needs_matte(params.background) else None),
                    skin_field=self.skinfield if spots_on else None,
                    reshape_caches=self.reshape_caches if rs_on else None,
                    # Memo KHUNG ĐẦY ĐỦ (mask tóc cho thanh Nhuộm tóc, ~138 ms). Sống theo
                    # PHIÊN, không theo lượt render: đó là toàn bộ lý do `Session` tồn tại —
                    # đưa một dict mới mỗi khung là trả lại 138 ms cho mỗi nấc kéo thanh.
                    frame_cache=self._frame_cache,
                    # TẤM CHUẨN của cổng tóc con: của FILE, không của `self.bgr` — khổ xem 2400
                    # và bản xuất phải đọc CÙNG một tấm (xem `gate_canvas_at`).
                    gate_canvas=self.gate_canvas,
                    anchor=self.anchor if need else None, skip_crop=skip_crop,
                    # KHÔNG TỰ DÒ CHỦ THỂ Ở GIỮA MỘT KHUNG XEM TRƯỚC. Dòng trên đã quyết định
                    # xong: có mặt nạ thì dùng, chưa có thì khung này giữ nguyên phông cũ và
                    # `render_preview` khai `"matte": "cold"` để app đi gọi `/matte`. Bỏ dòng
                    # này là `apply()` lặng lẽ chạy BiRefNet ngay trong lượt render — đo được
                    # 11718 ms, quá hạn 8 giây của app, và KHÔNG cache nên khung nào cũng trả.
                    detect_subject=False,
                    # ĐỆM CHO TAB CẮT ẢNH — xem khối `GeomCache`. Chỉ đường preview đi qua đây;
                    # `render_file` (xuất file) không truyền, nên ảnh xuất ra luôn tính lại đủ
                    # từ đầu và không thể thừa hưởng một mảng đệm nào.
                    # Thiếu mặt nạ KHÔNG cấm ô — token `matte` trong khoá lo việc đó mà không
                    # đánh đổi cả cú kéo thanh phông lúc chờ mặt nạ.
                    geom_cache=(None if (_GEOM_CACHE_OFF or khong_dem) else geom),
                    # ĐỆM CHÂN DUNG — xem khối `PortraitCache`. Cùng lệ với `geom_cache`:
                    # chỉ đường preview, `render_file` không truyền.
                    portrait_cache=(None if (_PORTRAIT_CACHE_OFF or khong_dem) else portrait),
                    # BỘ Ô MEMO K=1 CỦA PHIÊN — xem `OMemoPhien`. Cùng lệ: chỉ đường
                    # preview. `RETOUCH_NO_SESSION_MEMO=1` trả cả ba memo về chỗ ở
                    # toàn-tiến-trình cũ để đo đối chứng trước/sau UNIFY PHA 3.
                    omemo=(None if (_SESSION_MEMO_OFF or khong_dem) else self._omemo),
                    # TOKEN MẢNG NGOÀI (UNIFY PHA 4) — vào khoá hai ô đệm khung, xem `TokenNgoai`.
                    token=token,
                    # HM-RT-20: cạnh dài FILE GỐC — giải chập `rld` quy bán kính theo nó (`sharpen.sigma_rl`).
                    # Hằng theo phiên (một ảnh) ⇒ không cần vào khoá ô đệm nào.
                    canh_goc=_canh_goc(self.meta))
        # ── CARO CHO ALPHA NGUỒN — SAU `apply()`, NGOÀI mọi ô đệm ─────────────────────────────
        # Vùng người dùng mang đến đã trong suốt phải NHÌN THẤY ĐƯỢC là trong suốt, thay vì hiện
        # RGB rác nằm dưới nó (triệu chứng «app tự chế nền»). Đứng SAU apply là cố ý kép:
        # (1) GeomCache/PortraitCache/OMemo giữ khung SẠCH không caro — caro lọt vào đệm là lọt
        # sang khung của params khác; (2) `apply()` không cần biết alpha nguồn tồn tại, đúng
        # nguyên tắc «chảy song song, chỉ chạm ở hai mép».
        #
        # Cổng: đổi nền THẬT (color/gradient/image có file) thì KHÔNG caro — tấm nền mới phủ kín
        # khung, khớp với đường export không ghi alpha nguồn ca đó. Mode transparent thì
        # background.apply đã ghép caro theo MATTE; nhân thêm alpha nguồn cho độ trong hiệu dụng
        # = matte × nguồn — khớp đúng phép GIAO ở khối alpha của `render_file`.
        mode_nen = str(getattr(params.background, "mode", "")).lower()
        if self.src_alpha is not None and (mode_nen == "transparent"
                                           or not background.replaces(params.background)):
            # Alpha đi qua CHÍNH phép hình học của ảnh (cùng crop, cùng anchor, cùng skip_crop)
            # — dựng lại phép biến đổi ở đây là mở cửa cho lệch 7° im lặng, xem khối alpha
            # export trong `render_file` nói kỹ vì sao.
            #
            # MEMO K=1 cho phần KHÔNG ĐỔI giữa các khung (audit 20/08): kéo một slider màu/da là
            # ~17 khung mà alpha-sau-geometry và tấm caro y hệt nhau từng khung — đo 1600×1200
            # phần tính lại được là ~7,3 ms/khung (repeat 2,1 + plate 5,2), tức ~150 ms/cú kéo
            # trả cho phép toán thừa ngay trên đường nóng /preview. Khoá TỰ SINH từ dataclass:
            # `repr(params.crop)` mang MỌI trường của CropParams (thêm trường mới là repr tự
            # đổi — không có danh sách chép tay để quên, đúng bài học bảng-đọc `DoanSpec`), cộng
            # `skip_crop` (đổi hộp cắt) và khổ khung (đổi cả plate lẫn nước resize). `src_alpha`
            # và `anchor` bất biến theo phiên nên không cần vào khoá. Chỉ CACHE hai mảng
            # chỉ-đọc, phép blend mỗi khung vẫn trả đủ — blend ra mảng MỚI nên các ô đệm khung
            # (GeomCache/PortraitCache/OMemo) vẫn giữ khung SẠCH không caro như cũ.
            key = (repr(params.crop), bool(skip_crop), out.shape[:2])
            hit = self._caro
            if hit is not None and hit[0] == key:
                a1, plate = hit[1], hit[2]
            else:
                # MỘT kênh qua geometry, không repeat ra 3 — trùng bit kênh 0 của bản 3 kênh
                # (cv2 warp từng kênh độc lập, đối chứng đo ở khối alpha export `render_file`)
                # mà đỡ hẳn 2/3 cấp phát lẫn 2/3 công warp khi crop/xoay bật.
                a1 = np.clip(geometry.apply(self.src_alpha,
                                            _crop_for_render(params.crop, skip_crop),
                                            self.anchor if need else None), 0.0, 1.0)
                if a1.shape[:2] != out.shape[:2]:
                    a1 = cv2.resize(a1, (out.shape[1], out.shape[0]),
                                    interpolation=cv2.INTER_LINEAR)
                plate = background.checker_plate(out.shape[:2])
                self._caro = (key, a1, plate)
            out = (out * a1[..., None]
                   + plate * (1.0 - a1[..., None]))
        return out

    def jpeg(self, params: RetouchParams, quality: int = 88, skip_crop: bool = False) -> bytes:
        return self.ma_jpeg(self.render(params, skip_crop), quality)

    @staticmethod
    def ma_jpeg(khung: np.ndarray, quality: int = 88) -> bytes:
        """Mã hoá JPEG một khung ĐÃ dựng — tách khỏi `jpeg` để `render_preview` quyết định «có gửi ảnh
        không» SAU khi biết khung trúng ô nào (CORE-01: lượt hỏi-lại LaMa trúng ô đang treo thì không mã hoá)."""
        ok, buf = cv2.imencode(".jpg", to_u8(khung), [cv2.IMWRITE_JPEG_QUALITY, quality])
        if not ok:
            raise RuntimeError("Không mã hoá được JPEG")
        return buf.tobytes()

    # ------------------------------------------------------------------ ngân sách RAM

    def nbytes(self) -> int:
        """
        Byte THẬT phiên này đang giữ, KHỬ TRÙNG theo buffer gốc.

        Khử trùng chứ không cộng `nbytes` thẳng, và đây là một số đo chứ không phải sự cẩn thận
        thừa: `_reshape_caches` dùng chung buffer với `bgr`, `caches[i].bgr` là VIEW của mảnh
        cắt. Cộng thẳng là tự phạt 20+ MB không tồn tại, và một ngân sách nói dối theo chiều
        "nhiều hơn thật" thì đuổi phiên sớm hơn cần — tức tự tạo ra đúng cái vực tốc độ mà nó
        sinh ra để chặn.

        Đi sâu 6 tầng qua `__dict__`/`__slots__`/list/dict — đủ chạm tới `_memo` bên trong
        `MaskCache` (tầng 4) và các mảng lồng trong đó. Ba ô lớn phải hiện ra: `caches`,
        `_reshape_caches`, `_geom`/`_portrait`.

        `_seen_ids` chặn đi vòng: `MaskCache` trỏ ngược lên mảnh cắt của chính nó, và không có
        sổ này thì cùng một mảng bị đi qua nhiều nhánh (đúng, chỉ chậm) — nhưng một chu trình
        object thì làm hàm chạy tới hết trần độ sâu ở MỌI nhánh.
        """
        seen: dict[int, int] = {}
        walked: set[int] = set()

        def walk(o, depth: int = 0) -> None:
            if depth > 6 or o is None or isinstance(o, (str, bytes, int, float, bool)):
                return
            if isinstance(o, np.ndarray):
                base = o
                while base.base is not None:
                    base = base.base
                seen[id(base)] = int(getattr(base, "nbytes", 0))
                return
            if id(o) in walked:
                return
            walked.add(id(o))
            if isinstance(o, (list, tuple, set)):
                for x in o:
                    walk(x, depth + 1)
                return
            if isinstance(o, dict):
                for x in o.values():
                    walk(x, depth + 1)
                return
            d = getattr(o, "__dict__", None)
            if d is not None:
                for x in d.values():
                    walk(x, depth + 1)
            for name in getattr(o, "__slots__", ()) or ():
                walk(getattr(o, name, None), depth + 1)

        walk(self)
        return sum(seen.values())

    def _danh_dau_khung_tam(self) -> None:
        """Phiên NHÁP chỉ sinh khung TẠM (nháp / khung tương tác) — không bao giờ khung chốt hay file xuất. Cờ này cho
        `hairrestore` dùng lại gần đúng phép lấp (`hairrestore.LAP_TAM_DUNG_SAI`); phiên thường không mang nó."""
        if self.draft:
            self._frame_cache[hairrestore.KHOA_KHUNG_TAM] = True

    def unpin(self) -> None:
        """Trả một ghim đã nhận từ `session_for` — xem `_pins`. Kẹp sàn 0: phiên dựng tay
        (bench/test) không qua `session_for` nên không có ghim để trả, giảm nữa là âm sổ và
        một lần lẫn sổ âm sẽ vô hiệu ghim của một request THẬT đang bay."""
        with _SESSION_LOCK:
            self._pins = max(0, self._pins - 1)

    def release(self) -> bool:
        """
        Nhả TOÀN BỘ buffer của phiên. Gọi khi LRU đuổi — xem `session_for`.

        TRẢ `True` khi buffer được đổ ruột NGAY TẠI ĐÂY, `False` khi phiên đang ghim / đang
        render và việc dọn được nhường cho GC. Người gọi duy nhất cần phân biệt là
        `drop_sessions`: con số «đã giải phóng X MB» mà `/cache/drop` báo về UI chỉ được đếm
        những phiên nhả THẬT — đếm cả phiên nhường-GC là nói với người dùng một con số không
        khớp RSS họ đang nhìn trong Activity Monitor (audit 20/08).

        VÌ SAO PHẢI GỌI TAY thay vì để GC làm: `Session` nằm trong `_CACHE_OWNERS` (weakref, không
        níu) nhưng `MaskCache` có memo hai chiều và `_frame_cache` bị `apply()` cầm trong stack
        của một luồng đang render. Một phiên bị đuổi mà vẫn còn một luồng đang chạy trên nó sẽ
        sống thêm trọn lượt render đó — 221,58 MB nằm ngoài mọi sổ sách. Xoá tay là biến "sẽ
        được thu hồi lúc nào đó" thành "đã thu hồi xong".

        KHÔNG BAO GIỜ CHẶN. Nếu một luồng khác đang render trên phiên này thì bỏ qua và để GC
        dọn: giữ `session_for` đứng chờ vài trăm mili-giây để đòi lại 20 MB là đổi một vực tốc
        độ lấy một khoản RAM — đúng phép đổi ngược mà cả bản thiết kế này đi chữa.

        PHIÊN ĐANG GHIM CŨNG BỎ QUA, cùng lẽ với phiên đang render — chỉ khác pha: ghim canh
        cửa sổ «đã trao ra, CHƯA vào khoá render», thứ mà `_lock.acquire(blocking=False)` ở
        dưới không nhìn thấy (khoá còn rảnh). Đổ ruột trong cửa sổ đó là cái 500 ngẫu nhiên
        đã đo ở `_pins`. Người cầm render xong thì ghim hết, phiên nằm ngoài sổ và GC dọn —
        chậm hơn `release` chủ động một nhịp GC, đổi lấy việc không bao giờ rút thảm dưới chân
        một request đang đứng.

        Ghim mới KHÔNG THỂ mọc thêm sau khi kiểm: ghim chỉ được `session_for` cấp cho phiên
        còn TRONG `_SESSIONS` (dưới cùng `_SESSION_LOCK`), mà `release` chỉ được gọi trên
        phiên đã bị pop khỏi sổ hoặc chưa từng vào sổ (bản thua đua) — nên «kiểm rồi mới đổ
        ruột» không có khe giữa hai bước.
        """
        with _SESSION_LOCK:
            if self._pins > 0:
                _LOG.debug("Session.release: %s đang được cầm (ghim=%d), để GC dọn",
                           self.path, self._pins)
                return False
        if not self._lock.acquire(blocking=False):
            _LOG.debug("Session.release: %s đang render, để GC dọn", self.path)
            return False
        try:
            self._geom.clear()
            self._portrait.clear()
            # UNIFY PHA 3: ba memo K=1 nay sống theo phiên — phiên chết thì chúng chết theo,
            # nếu không thì «đổ ruột phiên» chỉ đổ được một nửa và 61 MB ở lại ngoài sổ.
            self._omemo.clear()
            self.caches = []
            self._neck_caches = None
            self._reshape_caches = None
            self._frame_cache = {}
            self._danh_dau_khung_tam()
            self._backdrop = None
            self._skinfield = None
            self._backdrop_done = self._skinfield_done = True
            # Memo caro (20/08) chết cùng phiên, cùng lẽ với ba memo trên — alpha 1600px
            # + tấm caro là ~15 MB float32 nằm ngoài sổ nếu bỏ quên.
            self._caro = None
            # Memo alpha chủ thể (RT-01, 06/09) — ~6 MB float32 ở 1600px, cùng lẽ với `_caro`.
            self._subalpha = None
            self.src_alpha = None
            self.bgr = np.zeros((1, 1, 3), np.float32)
        finally:
            self._lock.release()
        return True


#: Phiên đang mở, khoá theo (đường dẫn, kích thước). Giữ vô hạn thì mở một thư mục 500 ảnh là
#: hết RAM; giữ quá ít thì mỗi lần LRU đẩy ra là trả lại nguyên giá phiên lạnh (1.7–3.4 s).
#:
#: TRẦN SỐ PHIÊN (`_SESSION_LIMIT`, 6 hoặc 4 theo RAM) đếm PHIÊN NÉT; phiên tương tác (phiên nháp
#: khổ tạm, khoá `(path, max_size, True)`) có trần riêng `_TRAN_PHIEN_TUONG_TAC` nên không ăn ghế.
#: Hạn mức phải đủ cho ảnh đang mở + ảnh kế được prefetch + thao tác thường gặp nhất của người dùng
#: — nhảy qua nhảy lại giữa hai tấm để so — mà không đẩy nhau ra khỏi cache liên tục.
#:
#: ĐO LẠI 08/09/2026 (S5-bytes) — ba dòng cũ ở đây khai «1600px 67,6 MB · 900px 42,2 MB · 6
#: phiên nét = 406 MB». Con số ấy là lứa ĐỜI ĐẦU và nay sai gấp năm: từ hồi đó phiên đã mọc
#: thêm ô đoạn D1/D3D4/D5 và bộ memo K=1 theo phiên (`_omemo`), mà cả ba đều nằm trong
#: `bytesHeld`. Đo bằng chính sổ của app — `cache_stats()` + `masks.so_ram()`, hai sổ khớp
#: TỪNG BYTE ở mọi mốc — trên `demo_train_36.JPG` (8192×5464 = 44,8 MP), preset đầy đủ 8 nhóm
#: + crop 2,5°, trạng thái dừng sau 7 khung KHÁC giá trị (giá trị giống nhau là `GeomCache`
#: trúng và cả bảng ra số giả — §E-11):
#:
#:      1600px  353,3 MB/phiên      900px  160,7 MB/phiên      600px  nhỏ hơn 900
#:      chẻ ra @1600: mask 188,2 · `_omemo` 94,6 · ô đoạn D1 61,3 + D3D4 53,7 + D5 20,4 ·
#:                    portrait 20,4 · geom 20,4 · ảnh nguồn 20,4 (mảng dùng chung chỉ
#:                    tính MỘT lần — `_reshape_caches` là view của `bgr`)
#:
#: ĐỐI CHỨNG DƯƠNG cùng lượt cùng máy đo — mở thêm MỘT phiên nữa: `sessions` 1→2, `bytesHeld`
#: +335,0 MB @1600 / +155,7 MB @900; sổ đọc lúc chưa mở phiên nào ra đúng 0. Không có phép này
#: thì mọi con số trên chỉ là lời khai của một cuốn sổ chưa ai chứng minh là còn sống.
#:
#: HỆ QUẢ PHẢI NÓI THẲNG: **HAI** phiên nét đã là 688,3 MB, tức đã vượt trần 480 MB
#: (`masks._TRAN_TONG_BYTES`) — không phải sáu. Trần 6 ô KHÔNG phải ngân sách RAM; thứ giữ được
#: RAM là `masks.don_tran` cộng byte thật rồi nhả bớt. Ai đọc «6 phiên» thành «6×một phiên là
#: vừa đủ» là đang lặp lại đúng cái bẫy mà lứa số 67,6 MB đã gài suốt từ tháng 8.
#:
#: `OrderedDict` chứ không `dict`, và đây KHÔNG phải chuyện phong cách. Bản trước đuổi
#: `next(iter(_SESSIONS))` — mục nạp SỚM NHẤT — và lần TRÚNG ô không dời mục nào. Tức nó là
#: FIFO đội lốt LRU. Measured with the old eviction:
#:
#:      nạp 3 phiên  →  thứ tự ['_8','12','11']
#:      chạm lại phiên #1 (0,002 ms, TRÚNG ô)
#:      thứ tự SAU  →  ['_8','12','11']        ← không nhúc nhích
#:
#: Hậu quả người dùng gặp: "kéo ảnh A → liếc ảnh B → quay lại A" vẫn đá A ra, và A quay lại
#: bằng một phiên LẠNH — đo được **3403–4664 ms** ở khổ nét 1600, **2982–3355 ms** ở nháp 900.
#: `move_to_end` ở MỖI lần trúng là dòng sửa rẻ nhất trong cả bản thiết kế này.
_SESSIONS: "OrderedDict[tuple, Session]" = OrderedDict()
#: 6 trên máy > 16 GiB; 4 trên máy ≤ 16 GiB (hiệu năng 04/09 — `ramtran`, serve.py đọc RAM lúc
#: boot và đặt `RETOUCH_SESSION_LIMIT`). Bộ luật đuổi/ghim/khoá bên dưới KHÔNG đổi một dòng.
_SESSION_LIMIT = ramtran.gioi_han_phien_hieu_luc()
#: Trần RIÊNG của phiên TƯƠNG TÁC (B1, 19/09 — `Session.tuong_tac`), NGOÀI `_SESSION_LIMIT`. Bản đầu cho lượt làm ấm
#: dựng phiên tương tác trong CHUNG sổ đếm ⇒ mỗi ảnh có mặt ăn HAI ghế: A → B (+ prefetch ảnh kế) → A là phiên NÉT
#: của A đã bị đuổi, dựng lạnh lại (đo: 4,15 s so với 0,30 s ấm) và kéo theo phiên tương tác của A. Chỉ ảnh ĐANG kéo
#: cần tầng này (~170 MB một phiên @1116), nên một ghế: làm ấm ảnh mới là đuổi phiên tương tác của ảnh cũ, phiên nét
#: giữ đủ `_SESSION_LIMIT` ghế như trước B1. App tự làm ấm lại khi engine khai `tuongTac = 0` (xem `usePreviewScheduler`).
_TRAN_PHIEN_TUONG_TAC = 1

#: `_SESSIONS` bị đọc-ghi từ nhiều luồng request (`ThreadingHTTPServer`). Không có khoá thì hai
#: luồng cùng thấy "chưa có phiên" và cùng dựng — 1,7–3,4 giây trả hai lần, và một trong hai
#: bản bị vứt ngay sau đó. Khoá này chỉ ôm phần SỔ SÁCH, không ôm lượt dựng phiên.
_SESSION_LOCK = threading.RLock()
#: Khoá phiên đang được DỰNG → Event báo xong — sổ single-flight của `session_for` (EN-09).
_DANG_DUNG: dict[tuple, threading.Event] = {}

#: Số phiên đã bị đuổi từ lúc engine chạy. Đi ra `X-Retouch-Meta` mỗi request — xem
#: `render_preview`. Một cú kéo mà `evictions` tăng ở MỌI khung là vực tốc độ đang diễn ra, và
#: lần này nó hiện số thay vì để người dùng tự đoán vì sao app chậm dần.
_EVICTIONS = 0


# =================================================================================================
# DÒ MẶT MỘT LẦN CHO MỖI ẢNH — rồi thu phóng, thay vì dò lại ở mỗi khổ
# =================================================================================================
#
# ĐÂY LÀ NÚT THẮT CỦA VIỆC PREVIEW KHỚP EXPORT, và nó không nằm ở chỗ ai cũng đoán.
#
# Bản trước dò mặt trên CHÍNH ẢNH đang cầm: `Session(path, 900)` dò ở 900px, `Session(path, 1600)`
# dò ở 1600px, còn `render_file` dò ở 44.8 MP. Ba lần dò, ba kết quả KHÁC NHAU — vì model
# MediaPipe không bất biến theo độ phân giải. Đo được RMS 6.5 – 11.1 px ở khổ đầy giữa hai khổ,
# tức lớn gấp 13-22 lần ngưỡng 0.5 px mà chất lượng đang nhắm, và gấp 20-80 lần sai số do chính
# kiến trúc warp gây ra.
#
# Và lệch đó KHÔNG đơn điệu theo độ phân giải: ở ảnh 03062026, khổ 1600px lệch NHIỀU HƠN khổ
# 900px (11.13 so với 8.75 px). Nên không có khổ nào "chính xác hơn" để chọn — chỉ có nhất quán
# hay không. Đo được: dùng chung một khuôn mặt rồi thu phóng đưa p95 từ 1.09–2.17 px xuống
# 0.22–0.30 px, tốt hơn 5-7 lần, và KHÔNG TỐN MỘT MS NÀO.
#
# CHỌN 1600 LÀM KHỔ CHUẨN, có đánh đổi và nói thẳng: đây là khổ người dùng NHÌN THẤY và bấm
# duyệt. Export sẽ dùng landmark thu phóng lên từ 1600 thay vì dò lại ở 44.8 MP — về tuyệt đối
# có thể kém chính xác hơn một chút, nhưng đổi lại ảnh xuất ra ĐÚNG BẰNG ảnh đã duyệt. Với một
# công cụ retouch thì "cái tôi duyệt là cái tôi nhận" quan trọng hơn.
#
# Đây đúng là nguyên tắc `geometry.Anchor` đã dùng từ trước với `_ANCHOR_PX` = 1024; chỗ này chỉ
# áp cùng nguyên tắc đó cho `Face`.
FACE_DETECT_PX = 1600

#: Khoá theo (đường dẫn, oval_points): dò một lần cho mỗi ảnh. `oval_points` nằm trong khoá vì
#: nó là núm Control Center và đổi nó là đổi hình dạng viền mặt.
_FACES: "dict[tuple, tuple[list, int]]" = {}
_FACES_LIMIT = 8


def faces_at(path: str | Path, long_edge: int, t: EngineTuning,
             sap_truoc_cat: bool = False) -> list[landmarks.Face]:
    """Khuôn mặt của ảnh này, đọc ở khổ có cạnh dài `long_edge`. Dò một lần, thu phóng về sau.

    `sap_truoc_cat` = luật mặt của công thức ≥ 7 (`landmarks.detect`) — hai người gọi (phiên, xuất) truyền
    `bool(giai_ma)` của phiên, nên xem = xuất cùng luật. Khoá luật cũ giữ nguyên hai phần như trước."""
    check_source(path)
    key = (str(path), int(t.oval_points)) + ((True,) if sap_truoc_cat else ())
    hit = _FACES.get(key)
    if hit is None:
        base, meta = _load(path, FACE_DETECT_PX)
        faces = landmarks.detect(base, oval_points=t.oval_points, sap_truoc_cat=sap_truoc_cat)
        canon = max(base.shape[:2])
        if len(_FACES) >= _FACES_LIMIT:
            _FACES.pop(next(iter(_FACES)))
        _FACES[key] = hit = (faces, canon)
    faces, canon = hit
    k = float(long_edge) / max(canon, 1)
    return [f.scaled(k) for f in faces]


def faces_if_cached(path: str | Path, long_edge: int) -> "list[landmarks.Face] | None":
    """
    Khuôn mặt của ảnh này NẾU sổ đã có sẵn — CHỈ ĐỌC ĐỆM, không bao giờ tự dò.

    Ba giá trị trả về mang ba nghĩa KHÁC NHAU, và người gọi phải phân biệt:
        `None`  chưa dò bao giờ (ảnh vừa mở, `/preview` chưa chạy xong) — hỏi lại lượt sau
        `[]`    dò rồi, ảnh KHÔNG có mặt — đừng hỏi lại nữa
        `[…]`   có mặt, toạ độ đã thu phóng về khổ `long_edge`

    VÌ SAO KHÔNG DÙNG THẲNG `faces_at`: nó dò khi trượt ô, và một lượt dò là ~300–1000 ms cộng
    một lượt đọc ảnh ở `FACE_DETECT_PX`. Đường gọi hàm này (bảng chọn LUT dựng ô mẫu 96px) là
    một đường TRANG TRÍ chạy trong lúc người dùng cuộn — nó không được phép giành CPU với chính
    khung `/preview` mà người dùng đang chờ, và cũng không được phép tự ý làm ấm một ô đệm mà
    đường chính chưa xin. Hết đệm thì nó có đường lùi (cắt giữa khung); `faces_at` không có.

    KHÔNG gọi `check_source`: hàm này không dựng gì và không cache gì mới, nên nó không có gì để
    làm bẩn. Ngược lại, `check_source` VỨT đệm khi thấy file đổi — cho một đường chỉ-đọc quyền
    xoá đệm của đường chính là mở đúng cửa mà `_load` cố ý đóng (xem docstring `check_source`).
    """
    t = _tuning()
    # Luật mặt nào cũng được (đường trang trí; ảnh ≤ 4 mặt hai luật trùng nhau) — công thức ≥ 7 chỉ có khoá luật mới.
    hit = _FACES.get((str(path), int(t.oval_points))) or _FACES.get((str(path), int(t.oval_points), True))
    if hit is None:
        return None
    faces, canon = hit
    k = float(long_edge) / max(canon, 1)
    return [f.scaled(k) for f in faces]


#: TẤM CHUẨN CỦA CỔNG TÓC CON (`strayhair.strand_gate`), theo đường dẫn — xem `gate_canvas_at`.
#: Mỗi mục là một tấm XÁM float32 ở `strayhair.FRAME_DETECT_PX` (1598×1066 = 6,8 MB cho ảnh
#: 8192×5464), CHỈ-ĐỌC. Trần 4 ảnh (≤ 27 MB): cùng bậc `_SUBJECT_LIMIT`, ≫ số ảnh một người
#: đang cầm cọ cùng lúc; mục bị đẩy ra chỉ tốn một lượt đọc file lần sau.
_GATE_CANVAS: "OrderedDict[str, np.ndarray]" = OrderedDict()
_GATE_CANVAS_LIMIT = 4
_GATE_CANVAS_LOCK = threading.Lock()
#: Số đời — `invalidate_faces` tăng nó; một lượt dựng bắt đầu ở đời cũ thì KHÔNG được ghi sổ
#: (đọc file cũ xong sau khi file đã bị ghi đè ⇒ tấm cũ đội lốt tấm mới).
_GATE_CANVAS_GEN = 0


def gate_canvas_at(path: str | Path, frame: "np.ndarray | None" = None,
                   full_wh: "tuple[int, int] | None" = None, giai_ma: str = "") -> np.ndarray:
    """
    TẤM CHUẨN mà cổng «ở đây có sợi không» đọc cho ảnh này: ĐÚNG
    `strayhair.gate_gray(_load(path, FRAME_DETECT_PX, true_aspect=True)[0])` — tấm xám của khung
    1600 người dùng thấy ở khổ xem mặc định. Dựng MỘT lần cho mỗi ảnh, dùng chung cho MỌI khổ.

    VÌ SAO LÀ HÀM CỦA FILE, KHÔNG CỦA KHUNG NGƯỜI GỌI (sửa chiều 19/09, lane HAIR) — cùng lập luận
    với `faces_at` và `subject_at`: cổng làm việc sát sàn (ngưỡng median + 4×MAD, MAD ≈ 0,005), nên
    hai tấm lệch nhau một lần thu là hai quyết định khác nhau. Bản sáng 19/09 dựng tấm chuẩn bằng
    cách thu khung NGƯỜI GỌI về 1600 — đúng khi người gọi cầm khung 1600 hoặc khung gốc, sai ở mọi
    khổ xem khác mà app xin trên màn Retina (1601, 1680…2600; xem `strayhair._gate_canvas`). Đọc từ
    file thì khổ xem 2400, khổ xem 1601, bản xuất khổ gốc và bản xuất «Nhanh» cùng đọc MỘT mảng.

    `frame` + `full_wh` — khung người gọi ĐÃ nạp từ chính file này bằng `_load` (bất kỳ khổ nào) và
    khổ gốc (w, h) của file. Nếu khung ấy CÓ ĐÚNG khổ chuẩn thì dùng luôn, khỏi đọc file: mọi khung
    `_load` trả ra đều là INTER_AREA của CÙNG một ảnh uint8 giải mã về khổ của nó (hoặc chính ảnh
    ấy khi không thu), nên CÙNG KHỔ ⇒ CÙNG TỪNG BIT — `Session` 1600 (khổ mặc định) không trả thêm
    lần đọc file nào. Khác khổ thì bỏ qua `frame` và đọc file.

    GIÁ (đo 19/09 trong khoá `nang.sh`, 3 ảnh 8192×5464, một nét tô thêm, n = 9, trung vị
    `strayhair.user_edits` mỗi lượt dựng):

        khổ xem          bản sáng (tấm từ khung người gọi)   bản này, sổ nóng   lượt ĐẦU, sổ trống
        1600             13,0–18,3 ms                         11,5–14,9 ms       21–24 ms (mồi, không đọc file)
        1601/2400/2600   32,9–45,1 ms                         11,6–20,4 ms       247–341 ms (đọc file một lần)

    Tức mỗi lượt dựng RẺ HƠN bản sáng ở mọi khổ (bản sáng thu cả khung người gọi về 1600 ở MỖI
    lượt), đổi lại MỘT lượt đọc file ~0,25–0,34 s cho lượt đầu có nét tô thêm ở khổ ≠ 1600, một
    lần mỗi ảnh mỗi tiến trình. Bản xuất cùng tiến trình với phiên xem thường trúng sổ luôn.

    KHÔNG gọi `check_source`: mọi đường sản xuất tới đây đã qua một trong ba cửa (`session_for`,
    `faces_at`, `subject_at`), và cửa ấy gọi `invalidate_faces` — hàm dọn luôn sổ này.

    `giai_ma` (rà soát vòng 1 sau 3.4) — chế độ giải mã của công thức (`giai_ma_sau.che_do_giai_ma`). Công thức 7 trên
    RAW/TIFF/PNG 16-bit giải mã SÂU: khung của phiên ≠ khung 8-bit đọc lại từ file, nên hai chế độ là hai tấm, hai ô sổ
    — không thì preview và bản xuất đọc tấm nào tuỳ lịch sử tiến trình (ô bị đẩy ra / engine khởi động lại).
    """
    key = str(path) if not giai_ma else (str(path), giai_ma)
    with _GATE_CANVAS_LOCK:
        hit = _GATE_CANVAS.get(key)
        if hit is not None:
            _GATE_CANVAS.move_to_end(key)
            return hit
        gen = _GATE_CANVAS_GEN
    src = None
    if frame is not None and full_wh is not None:
        wc, hc = proxy_size(int(full_wh[0]), int(full_wh[1]), strayhair.FRAME_DETECT_PX)
        if tuple(frame.shape[:2]) == (hc, wc):
            src = frame
    if src is None:
        src, _ = _load(path, strayhair.FRAME_DETECT_PX, true_aspect=True, **giai_ma_sau.kw(giai_ma))
    gray = strayhair.gate_gray(src)
    with _GATE_CANVAS_LOCK:
        if gen == _GATE_CANVAS_GEN:
            _GATE_CANVAS[key] = gray
            _GATE_CANVAS.move_to_end(key)
            while len(_GATE_CANVAS) > _GATE_CANVAS_LIMIT:
                _GATE_CANVAS.popitem(last=False)
    return gray


#: Khổ đọc ảnh để dò chủ thể. CỐ ĐỊNH, cùng lý do như `FACE_DETECT_PX`: BiRefNet tự thu về
#: 1024² nên khổ vào chỉ ảnh hưởng qua phép thu nhỏ, nhưng "chỉ ảnh hưởng một chút" vẫn là hai
#: mặt nạ khác nhau cho preview và export — tức người dùng duyệt một biên tóc rồi nhận một biên
#: tóc khác. Đọc ở một khổ duy nhất là cách rẻ nhất để chuyện đó không xảy ra được.
SUBJECT_DETECT_PX = 1600

#: Alpha chủ thể THÔ ở lưới 1024² của model. Độc lập khổ người gọi, đúng như `Backdrop.bg`, nên
#: một lần dò dùng chung cho mọi phiên của cùng một ảnh. Nhỏ: 1024² float32 = 4 MB.
_SUBJECT: "dict[str, np.ndarray]" = {}
#: Digest nội dung tương ứng từng alpha trong `_SUBJECT`. Tách bảng để `subject_at()` giữ nguyên
#: API ndarray, nhưng đường Cleanup không phải băm lại 4 MiB ở mỗi frame/mỗi mặt.
_SUBJECT_TAG: "dict[str, str]" = {}
_SUBJECT_LIMIT = 4

#: MỘT LƯỢT BiRefNet TẠI MỘT THỜI ĐIỂM, cho cả tiến trình.
#:
#: `server/service.py` chạy `ThreadingHTTPServer`: `/matte` và `/preview` (và cả `/jobs` lúc
#: xuất) là ba luồng khác nhau, và trước khoá này ba luồng cùng thấy `key not in _SUBJECT` rồi
#: cùng chạy model trên CÙNG một tấm ảnh. Đo được ngày 01/08 trên BCPP 44.8 MP: chạy riêng
#: `/matte` mất 9304 ms; cho `/matte` và `/preview` cùng bay thì matte 12832 ms và preview
#: 26144 ms — hai lượt BiRefNet giành nhau đúng số nhân CPU, và cả hai đều chậm đi.
#:
#: Khoá dùng chung cho MỌI ảnh chứ không phải một khoá mỗi ảnh, vì model đã ăn hết nhân rồi:
#: hai ảnh chạy song song cũng không nhanh hơn chạy lần lượt, chỉ tốn gấp đôi RAM.
#: Khóa MODEL chỉ serialize phần inference đắt. Tuyệt đối không dùng khóa này cho cache-only
#: lookup: preview ảnh B phải trả ngay cả khi `/matte` ảnh A đang chạy chín giây.
_SUBJECT_INFER_LOCK = threading.Lock()
#: Khóa TRẠNG THÁI giữ snapshot alpha + tag + generation nguyên tử, chỉ giữ trong vài thao tác
#: dict. Inference không được nằm trong khóa này.
_SUBJECT_LOCK = threading.Lock()
_SUBJECT_GENERATION: "dict[str, int]" = {}
_SUBJECT_ALL_GENERATION = 0
_SUBJECT_ACTIVE_KEY: "str | None" = None


def _subject_cache_tag(path: str | Path,
                       alpha: np.ndarray | None) -> str | None:
    """Trả token O(1) chỉ khi `alpha` là đúng object đang được cache cho `path`."""
    if alpha is None:
        return None
    key = str(path)
    with _SUBJECT_LOCK:
        if _SUBJECT.get(key) is not alpha:
            return None
        return _SUBJECT_TAG.get(key)


def subject_at(path: str | Path, *, compute: bool = True) -> np.ndarray | None:
    """
    Alpha chủ thể thô của ảnh này. Dò MỘT LẦN, dùng chung preview lẫn export.

    ĐẮT: ~9 giây trên CPU 10 nhân. Đây là hàm đắt nhất trong cả engine. Preview và
    Cleanup-only export chỉ đọc cache cho Stray Hair; tab Phông nền vẫn được phép dựng
    matte qua đường `background.needs_matte()` hiện có.

    `compute=False` = "trả nếu đã có, TUYỆT ĐỐI không tự dựng". Đường `/preview` đi lối này, và
    đó là điều duy nhất giữ cho một khung xem trước không bao giờ mất chín giây: app treo hạn
    8 giây cho `/preview`, nên một lượt render tự ý gọi BiRefNet là một lượt render CHẮC CHẮN
    bị app tự huỷ giữa chừng — người dùng nhận cảnh báo "preview đã cũ" cho một việc engine
    đang làm đúng. Ai cần mặt nạ thì trả tiền ở `/matte`, chỗ có thanh tiến độ.
    """
    global _SUBJECT_ACTIVE_KEY
    revision = check_source(path)
    key = str(path)
    with _SUBJECT_LOCK:
        hit = _SUBJECT.get(key)
    if hit is not None:
        return hit
    if not compute or not subject.available():
        return None
    with _SUBJECT_INFER_LOCK:
        # Hỏi LẠI sau khi giành được khoá: luồng vừa nhả khoá có thể chính là luồng đã dựng
        # xong tấm ta đang cần. Thiếu dòng này thì khoá chỉ xếp hàng hai lượt BiRefNet thay vì
        # bỏ hẳn lượt thứ hai.
        with _SUBJECT_LOCK:
            hit = _SUBJECT.get(key)
            generation = (_SUBJECT_ALL_GENERATION, _SUBJECT_GENERATION.get(key, 0))
            if hit is None:
                _SUBJECT_ACTIVE_KEY = key
        if hit is not None:
            return hit
        try:
            base, _ = _load(path, SUBJECT_DETECT_PX)
            a = subject.detect(base)
            if a is None:
                return None
            # File có thể bị Lightroom/Capture One ghi đè trong chín giây model chạy. Không
            # publish alpha đo trên revision cũ; request kế tiếp sẽ dựng lại đúng ảnh.
            if revision is not None and source_revision(path) != revision:
                return None
            # Digest chỉ được tính một lần nên alpha cache phải bất biến. `subject.at()` và mọi
            # consumer hiện tại chỉ đọc; khóa write tại nguồn biến stale-token thành lỗi rõ ràng.
            a.setflags(write=False)
            tag = strayhair._subject_prior_cache_tag(a)
            with _SUBJECT_LOCK:
                current = (_SUBJECT_ALL_GENERATION, _SUBJECT_GENERATION.get(key, 0))
                if current != generation:
                    return None
                if len(_SUBJECT) >= _SUBJECT_LIMIT:
                    evicted = next(iter(_SUBJECT))
                    _SUBJECT.pop(evicted)
                    _SUBJECT_TAG.pop(evicted, None)
                    _SUBJECT_GENERATION.pop(evicted, None)
                _SUBJECT[key] = a
                _SUBJECT_TAG[key] = tag
            return a
        finally:
            with _SUBJECT_LOCK:
                if _SUBJECT_ACTIVE_KEY == key:
                    _SUBJECT_ACTIVE_KEY = None
                    _SUBJECT_GENERATION.pop(key, None)


def matte_ready(path: str | Path) -> bool:
    """Alpha chủ thể của ảnh này đã nằm trong cache chưa. Không tính, chỉ hỏi."""
    with _SUBJECT_LOCK:
        return str(path) in _SUBJECT


def _matte_token(path: str | Path) -> "str | None":
    """
    Token mảng-ngoài của MẶT NẠ CHỦ THỂ cho khoá đoạn đuôi (`TokenNgoai.matte`, UNIFY PHA 4).

    `None` ⟺ chưa có mặt nạ. Có mặt nạ thì LUÔN trả một chuỗi, kể cả khi bảng tag rỗng — hai
    trạng thái này PHẢI phân biệt được, nếu không thì khung «phông cũ» và khung «phông mới»
    dùng chung khoá và lỗi 01/08 (chờ chín giây, ảnh không đổi) quay lại y nguyên. Đó cũng là
    lý do hàm đọc thẳng `_SUBJECT_TAG` chứ không đi qua `_subject_cache_tag`: hàm kia so DANH
    TÍNH object và trả `None` cho mọi alpha đã kéo giãn theo khổ — tức trả `None` cho đúng thứ
    mà `Session.subject_alpha` đưa vào chuỗi.

    Tag là băm nội dung có sẵn (`_SUBJECT_TAG`), nên `/matte` chạy lại ra mặt nạ KHÁC là token đổi
    theo — không chỉ «có/không» mà «có, nội dung nào», đúng bài học ridge (khoá thiếu thành phần
    nội dung).
    """
    key = str(path)
    with _SUBJECT_LOCK:
        if key not in _SUBJECT:
            return None
        return _SUBJECT_TAG.get(key) or "co-matte"


def prepare_matte(path: str | Path) -> dict:
    """
    Chạy trước phần đắt của việc đổi nền, và TRẢ VỀ THỜI GIAN ĐÃ TỐN.

    Tồn tại vì một lý do thuần UX, không phải kỹ thuật: `subject_at()` mất ~9 giây, và nếu nó
    chạy bên trong `/preview` thì giao diện chỉ thấy một lần render chậm bất thường — không có
    gì để hiện, không có gì để nói. Người dùng bấm một nút rồi nhìn màn hình đứng im chín giây
    và kết luận app treo. Đó chính xác là phản hồi nhận được.

    Tách ra thành một lời gọi riêng cho UI biết KHI NÀO chi phí đó bắt đầu và khi nào nó xong,
    nên nó hiện được thanh tiến độ. Sau lời gọi này thì `/preview` chạy ở tốc độ bình thường vì
    cache đã đầy.

    KHÔNG NÉM: thiếu model, ảnh hỏng — trả `ready=False` kèm lý do, và tab Phông nền hiện đúng
    lý do đó thay vì một thanh tiến độ chạy mãi không xong.
    """
    key = str(path)
    with _SUBJECT_LOCK:
        if key in _SUBJECT:
            return {"ready": True, "cached": True, "ms": 0}
    if not subject.available():
        return {"ready": False, "cached": False, "ms": 0,
                "reason": "chưa có model tách chủ thể — chạy: python engine/bootstrap.py"}
    t0 = time.time()
    try:
        a = subject_at(key)
    except Exception as exc:                                   # noqa: BLE001
        return {"ready": False, "cached": False, "ms": int((time.time() - t0) * 1000),
                "reason": f"{type(exc).__name__}: {exc}"}
    ms = int((time.time() - t0) * 1000)
    if a is None:
        return {"ready": False, "cached": False, "ms": ms,
                "reason": "không tách được chủ thể trong ảnh này"}
    return {"ready": True, "cached": False, "ms": ms}


def invalidate_faces(path: str | Path | None = None) -> None:
    """
    Quên MỌI THỨ đã tính cho một ảnh. Gọi khi ẢNH NGUỒN đổi — không gọi khi kéo slider.

    HÀM NÀY TỪNG LÀ MÃ CHẾT. `grep` toàn `engine/` + `app/` ngày 04/08 chỉ ra đúng dòng định
    nghĩa của nó và ba bản sao trong bundle — KHÔNG AI GỌI. Nó nay được `check_source()` gọi
    tự động, xem hàm đó.

    Bản trước chỉ dọn `_FACES` và `_SUBJECT`, tức bỏ sót đúng những ô to nhất: `_SESSIONS`
    (221,58 MB một phiên 1600) và kho ủ decode `_WARM` (tới 537 MB ở khổ gốc). Một ảnh bị ghi
    đè mà phiên cũ còn nằm đó thì engine phục vụ PIXEL CŨ — không phải landmark cũ, mà cả tấm
    ảnh cũ. Dọn nửa vời còn khó truy hơn không dọn.
    """
    global _SUBJECT_ALL_GENERATION, _GATE_CANVAS_GEN
    key = None if path is None else str(path)
    if key is None:
        _FACES.clear()
    else:
        for k in [k for k in _FACES if k[0] == key]:
            _FACES.pop(k, None)
    with _GATE_CANVAS_LOCK:
        _GATE_CANVAS_GEN += 1
        if key is None:
            _GATE_CANVAS.clear()
        else:
            for k in [k for k in _GATE_CANVAS if k == key or k[:1] == (key,)]:   # cả ô giải mã sâu `(path, chế độ)`
                _GATE_CANVAS.pop(k, None)
    with _SUBJECT_LOCK:
        if key is None:
            _SUBJECT.clear()
            _SUBJECT_TAG.clear()
            _SUBJECT_GENERATION.clear()
            _SUBJECT_ALL_GENERATION += 1
        else:
            _SUBJECT.pop(key, None)
            _SUBJECT_TAG.pop(key, None)
            if _SUBJECT_ACTIVE_KEY == key:
                _SUBJECT_GENERATION[key] = _SUBJECT_GENERATION.get(key, 0) + 1
            else:
                _SUBJECT_GENERATION.pop(key, None)
    with _SESSION_LOCK:
        dead = [k for k in _SESSIONS if key is None or k[0] == key]
        for k in dead:
            _SESSIONS.pop(k).release()
    with _WARM_LOCK:
        for k in [k for k in _WARM if key is None or k[0] == key]:
            _WARM.pop(k, None)
    drop_tile_frame()


# =================================================================================================
# SỐ HIỆU BẢN CỦA FILE NGUỒN — cửa duy nhất bắt được "ghi đè cùng đường dẫn"
# =================================================================================================
#
# LỖI ĐANG CHỮA. Khoá của `_SESSIONS` là `(path, max_size, draft)`, của `_FACES` là
# `(path, oval_points)`, của `_SUBJECT` là `path`. **Không có `mtime` ở đâu cả.** Nên:
#
#       Lightroom/Photoshop xuất đè lên đúng đường dẫn đang mở  →  engine phục vụ ảnh CŨ, im lặng
#       thư mục đồng bộ (Drive/iCloud) kéo bản mới về            →  y hệt
#       người dùng sửa ảnh bằng app khác rồi quay lại            →  y hệt
#
# Người dùng thấy: sửa file ở nơi khác, quay về app, và app khăng khăng ảnh chưa đổi. Không có
# nút nào bấm được, vì bản thân app cũng không biết nó đang nói dối.
#
# SỐ HIỆU GỒM BỐN PHẦN, và cả bốn đều cần:
#   · `st_dev` + `st_ino`  — ĐỊNH DANH FILE. Bắt được ca "xoá rồi tạo lại file khác cùng tên",
#                            thứ mà `mtime` một mình bỏ lọt khi bản mới tình cờ cùng mốc thời gian.
#   · `st_size`            — rẻ, và bắt được mọi lần ghi đổi độ dài.
#   · `st_mtime_ns`        — nano-giây, không phải giây: hai lần ghi trong cùng một giây là
#                            chuyện thường của một script batch, và `st_mtime` (float giây) làm
#                            tròn đủ để bỏ lọt.
#
# KHÔNG băm nội dung. Hồ sơ đã đo: `blake2b` trên f32 1600 là 22,0 ms/node và 610,4 ms/node ở
# 45 MP — tức mỗi khung kéo slider trả thêm nguyên một khung nữa để trả lời một câu hỏi mà bốn
# con số của `os.stat` (≈2 µs) đã trả lời đúng.
#
# GIÁ: một `os.stat` mỗi lần vào `session_for`/`faces_at`/`subject_at`. Đo 1,4 µs trên APFS.

#: Số hiệu bản đã thấy lần gần nhất, theo đường dẫn. `OrderedDict` + trần: một buổi xuất 5000
#: ảnh đi qua `faces_at` là 5000 mục; mỗi mục vài chục byte nên nó không phải vấn đề RAM, nhưng
#: một dict không có trần trong một tiến trình chạy cả ngày là một cái rò chờ ngày lớn lên.
#: Trần 4096 ≫ mọi buổi chụp, và mục bị rơi chỉ khiến ảnh đó bị coi là "lần đầu thấy" — tức
#: KHÔNG vô hiệu oan, vì phiên của nó cũng đã bị LRU đuổi từ lâu.
_SOURCE_REV: "OrderedDict[str, tuple]" = OrderedDict()
_SOURCE_REV_LIMIT = 4096


def source_revision(path: str | Path) -> tuple:
    """
    `(dev, inode, size, mtime_ns)` của file nguồn. `()` khi không stat được.

    Không stat được thì trả `()` chứ không ném: ổ mạng rút dây giữa buổi là chuyện có thật, và
    một `FileNotFoundError` bay ra từ giữa `session_for` biến sự cố ổ đĩa thành "app sập". `()`
    so bằng chính nó nên phiên đang mở vẫn dùng được — đúng hành vi mong muốn.

    KHÔNG CÓ `st_ctime_ns` TRONG KHOÁ — QUYẾT ĐỊNH CỦA CHỦ DỰ ÁN (06/08/2026), đừng «thêm cho
    chắc». Đây là một đánh đổi đã cân bằng số đo, không phải thiếu sót:
      · thiếu ctime ⇒ ghi đè file mà giữ nguyên CẢ inode + size + mtime (chỉ xảy ra khi phần
        mềm khác cố tình `os.utime` đặt lại mốc cũ — đo được bằng BMP không nén)
        thì engine phục vụ ảnh CŨ. Luồng studio thật (Lightroom/Capture One xuất đè)
        luôn đổi mtime nên gần như không dính.
      · thêm ctime ⇒ bắt được ca trên, NHƯNG macOS bump ctime cả khi ghi XATTR — quarantine,
        Finder tag, Spotlight đều ghi xattr — nên mỗi lần hệ thống đụng nhãn file là một lần
        vô hiệu OAN, trả giá một lượt dựng phiên lạnh 3,0–3,9 s giữa buổi chỉnh.
    Chủ dự án chọn nhanh-mà-hiếm-khi-sai. Ai gặp đúng ca hiếm ấy: đổi tên file hoặc chạm mtime
    là đủ vô hiệu, không phải sửa khoá này.
    """
    try:
        st = os.stat(path)
    except OSError:
        return ()
    return (st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns)


def check_source(path: str | Path) -> tuple:
    """
    So số hiệu bản với lần trước; ĐỔI thì vứt sạch mọi thứ đã tính cho ảnh này.

    Gọi ở đúng ba cửa vào: `session_for`, `faces_at`, `subject_at`. Ba cửa đó là toàn bộ đường
    một tấm ảnh đi từ đĩa vào engine — `_render_full` (đường xuất) đi qua `faces_at`, đường
    preview đi qua `session_for`, đường đổi nền đi qua `subject_at`.

    KHÔNG gọi trong `_load`: nó là hàm THUẦN theo `(path, size)` và bị gọi lồng bên trong các
    hàm trên; gọi ở đó là vứt cache ngay giữa lượt đang dùng nó.

    THỨ TỰ KHI THẤY ĐỔI: **vô hiệu XONG rồi mới công bố mốc mới** — đảo lại là mở đúng cuộc
    đua đã đo (06/08, bàn đo nháp `px13_race.py`, không còn trong kho): bản trước ghi
    `_SOURCE_REV[key] = now` rồi mới NHẢ KHOÁ đi gọi `invalidate_faces`, nên một luồng thứ hai chen
    vào giữa thấy `was == now`, trả ngay, và `_SESSIONS.get` nhặt được phiên CŨ — nới cửa sổ 1,5 s
    là tái hiện tất định. Nay luồng
    chen ngang thấy mốc CŨ ⇒ tự thấy «đổi» ⇒ tự vô hiệu lần nữa — vô hiệu một ảnh đã sạch là
    vài lượt pop rỗng (µs), còn công bố sớm là một phiên cũ đội lốt phiên mới.
    KHÔNG gộp cả hai vào một lần giữ khoá, có cân: `invalidate_faces` gọi `release()` từng
    phiên và `drop_tile_frame()`, giữ `_SESSION_LOCK` suốt lúc đó là bắt MỌI request của cả
    tiến trình xếp hàng sau một việc dọn dẹp — đúng phép đổi ngược mà file này đi chữa.
    """
    key = str(path)
    now = source_revision(key)
    with _SESSION_LOCK:
        was = _SOURCE_REV.get(key)
        if was is None or was == now:
            _SOURCE_REV[key] = now
            _SOURCE_REV.move_to_end(key)
            while len(_SOURCE_REV) > _SOURCE_REV_LIMIT:
                _SOURCE_REV.popitem(last=False)
            return now
    # Ra NGOÀI khoá mới dọn: `invalidate_faces` tự lấy khoá (RLock nên lồng cũng được), nhưng
    # nó còn gọi `release()` và `drop_tile_frame()` — không có cớ giữ khoá sổ sách suốt lúc đó.
    _LOG.info("Ảnh nguồn đã đổi trên đĩa, vứt mọi thứ đã tính: %s", key)
    invalidate_faces(key)
    with _SESSION_LOCK:
        _SOURCE_REV[key] = now
        _SOURCE_REV.move_to_end(key)
        while len(_SOURCE_REV) > _SOURCE_REV_LIMIT:
            _SOURCE_REV.popitem(last=False)
    return now


#: Lưới MLS của phiên NHÁP — bản tính trong lúc ngón tay còn đang kéo (E2, Đại ca chốt 02/08).
#: 128 là điểm gãy đã đo khi kéo tương tác: lệch +0,027–0,029 px so với
#: lưới 192, đổi lấy MLS nhanh 2,2×. Thả tay ra là khung nét (lưới 192) render lại — ảnh chốt
#: và ảnh xuất KHÔNG đổi. g ≤ 96 thì ĐỪNG: p95 vượt 1 px (đã đo).
DRAFT_MLS_GRID = 128


def session_for(path: str | Path, max_size: int | None = PREVIEW_MAX,
                draft: bool = False, tuong_tac: bool = False, giai_ma: str = "",
                nguon: "Session | None" = None, dang_am: bool = False,
                con_hieu_luc: "Callable[[], bool] | None" = None) -> Session:
    """
    Phiên đang mở cho ảnh này. LRU THẬT — xem `_SESSIONS`.

    `tuong_tac=True` (chỉ lượt làm ấm tầng tương tác) = phiên MỚI dựng mang `Session.tuong_tac` và đuổi/được đuổi
    trong trần RIÊNG `_TRAN_PHIEN_TUONG_TAC`; phiên thường đếm trần `_SESSION_LIMIT` chỉ trên phiên thường. Trúng ô
    thì trả phiên sẵn có, không đổi loại. `nguon` = phiên nét để phiên MỚI dựng phái sinh từ đó (`Session(nguon=)`);
    trúng ô thì bỏ qua. `con_hieu_luc` (làn R, 26/09 — chỉ lượt tự làm ấm) được hỏi DƯỚI khoá sổ ngay trước khi phiên MỚI
    vào sổ (đuổi ghế): False ⇒ phiên bị vứt, ném `HetHieuLuc`, ghế cũ giữ nguyên — ảnh đã rời màn không cướp ghế.

    BA VIỆC, ĐÚNG THỨ TỰ NÀY:
      1. `check_source` — file bị ghi đè cùng đường dẫn thì vứt sạch TRƯỚC khi hỏi ô nhớ, nếu
         không thì dòng dưới trả về đúng cái phiên vừa hết hạn.
      2. trúng ô → `move_to_end` — đây là dòng biến FIFO thành LRU. Xem `_SESSIONS`.
      3. trật ô → dựng phiên NGOÀI khoá sổ sách (1,7–3,4 giây; giữ khoá suốt lúc đó là chặn mọi
         request khác của cả tiến trình), rồi mới ghi sổ.

    PHIÊN TRẢ VỀ ĐÃ ĐƯỢC GHIM (`_pins` +1, dưới cùng khoá sổ sách với lượt tra) — «đã trao ra
    thì không ai được đổ ruột». Ghim hết hạn khi `render()` xong; người gọi KHÔNG render
    (đường chỉ-đọc anchor/landmark) phải tự `unpin()`, nếu quên thì phiên đó chỉ mất lượt
    `release` chủ động (GC vẫn dọn khi bị đuổi) chứ không rò RAM vô hạn.
    """
    global _EVICTIONS
    mmapalloc.dam_bao_luong()
    check_source(path)
    # `draft` nằm TRONG khoá: phiên nháp mang bộ tuning khác (lưới MLS thô hơn), lẫn phiên là
    # lẫn cache. Mọi khoá cache hạ nguồn (`_disp_key` băm `astuple(t)`, `_FADE_MEMO` chứa
    # `mls_grid`) tự tách theo — không phải thêm gì ở đó.
    key = (str(path), max_size, bool(draft)) + ((giai_ma,) if giai_ma else ())
    # SINGLE-FLIGHT THEO KHOÁ (EN-09, 22/08): N request LẠNH cùng ảnh (mở ảnh → /preview,
    # /landmarks, /render-size, /reshape/region bay cùng lúc) trước đây dựng N phiên song song
    # rồi vứt N−1 «bản thua đua» — đo 4 request lạnh demo_train_12: 1 240–1 862 ms MỖI cái
    # (tranh CPU) + N×~150 MB mask tạm. Nay luồng đầu cắm một `Event` vào `_DANG_DUNG[key]`,
    # luồng sau CHỜ event rồi đọc sổ — KHÔNG giữ `_SESSION_LOCK` suốt lúc dựng nên request
    # của ảnh KHÁC không bị chặn (đó là lý do bản cũ cố ý dựng ngoài khoá, và vẫn giữ).
    # Luồng dựng hỏng (ném) thì vẫn set event trong `finally` và xoá cờ — luồng chờ thấy sổ
    # trống sẽ tự dựng lại (ném cùng lỗi nếu ảnh thật sự hỏng), không ai treo vĩnh viễn.
    while True:
        with _SESSION_LOCK:
            s = _SESSIONS.get(key)
            if s is not None:
                # TRÚNG Ô LÀ DỜI VỀ CUỐI. Without this line the table is FIFO, not LRU (see the `_SESSIONS` block).
                _SESSIONS.move_to_end(key)
                s._pins += 1
                s.dang_am += int(dang_am)     # cùng khoá với lúc trao — không khe nào khung kéo thấy phiên chưa đánh dấu
                return s
            cho = _DANG_DUNG.get(key)
            if cho is None:
                cho = _DANG_DUNG[key] = threading.Event()
                break
        cho.wait()                           # luồng khác đang dựng đúng phiên này — chờ rồi tra lại

    try:
        t = _tuning()
        if draft:
            import dataclasses
            t = dataclasses.replace(t, mls_grid=DRAFT_MLS_GRID)
        s = Session(path, max_size, tuning=t, draft=draft, nguon=nguon, **giai_ma_sau.kw(giai_ma)).warm()
    except BaseException:
        with _SESSION_LOCK:
            if _DANG_DUNG.get(key) is cho:
                del _DANG_DUNG[key]
        cho.set()
        raise

    with _SESSION_LOCK:
        if _DANG_DUNG.get(key) is cho:
            del _DANG_DUNG[key]
        cho.set()
        # Luồng khác có thể đã dựng xong đúng phiên này trong lúc ta dựng. Dùng bản của họ và
        # vứt bản của mình: hai phiên cùng khoá là hai bộ MaskCache 139,79 MB sống song song,
        # và ô đệm khung thì bám vào bản nào chạm sau — tức trúng ô ngẫu nhiên.
        got = _SESSIONS.get(key)
        if got is not None:
            _SESSIONS.move_to_end(key)
            got._pins += 1
            got.dang_am += int(dang_am)
            s.release()                      # bản thua đua: chưa từng vào sổ, chưa từng trao ra
            return got
        if con_hieu_luc is not None and not con_hieu_luc():
            s.release()                      # chưa từng vào sổ, chưa từng trao ra
            raise HetHieuLuc(str(path))
        # HAI TRẦN, MỘT SỔ (B1, 19/09): phiên tương tác chỉ đuổi phiên tương tác, phiên thường chỉ đuổi phiên
        # thường — xem `_TRAN_PHIEN_TUONG_TAC`. Thứ tự LRU vẫn là thứ tự của `_SESSIONS`.
        tt = bool(tuong_tac)
        tran = _TRAN_PHIEN_TUONG_TAC if tt else _SESSION_LIMIT
        while True:
            cung = [k for k, v in _SESSIONS.items() if bool(getattr(v, "tuong_tac", False)) == tt]
            if len(cung) < tran:
                break
            # ĐUỔI MỤC ÍT-DÙNG-NHẤT **CHƯA GHIM**. Đuổi thẳng đầu danh sách là đổ ruột đúng
            # phiên một request khác vừa được trao mà chưa kịp render — cái 500 ngẫu nhiên đã
            # đo ở `_pins`. Cả sổ đều đang ghim (6 request cùng bay, hiếm nhưng hợp lệ) thì
            # vẫn pop mục đầu cho sổ khỏi phình — `release()` thấy ghim sẽ KHÔNG đổ ruột, chỉ
            # nhường GC, nên người cầm vẫn an toàn; cái mất là một lượt thu hồi RAM chủ động.
            victim = next((k for k in cung if _SESSIONS[k]._pins <= 0), cung[0])
            old = _SESSIONS.pop(victim)
            old.release()
            _EVICTIONS += 1
        if tt:
            s.tuong_tac = True
        _SESSIONS[key] = s
        s._pins += 1
        s.dang_am += int(dang_am)
    return s


def _phien_neu_co(path: str | Path, max_size: int | None, draft: bool,
                  giai_ma: str = "") -> "Session | None":
    """
    Phiên ĐÃ DỰNG cho khoá này, hoặc None — KHÔNG BAO GIỜ dựng (B1, 19/09). Khung tương tác chỉ được đi đường nhanh
    khi cả phiên nét lẫn phiên tương tác đã ấm; dựng phiên (1,3–1,7 s) giữa một cú kéo là đúng cái đứng hình mà tầng
    này sinh ra để tránh — thiếu thì người gọi đi khung nét như trước, và app làm ấm lúc rảnh (`lam_am`).
    Phiên trả về ĐÃ GHIM như `session_for` (render xong tự nhả; người gọi không render phải `unpin`).
    """
    check_source(path)
    key = (str(path), max_size, bool(draft)) + ((giai_ma,) if giai_ma else ())
    with _SESSION_LOCK:
        s = _SESSIONS.get(key)
        if s is None:
            return None
        _SESSIONS.move_to_end(key)
        s._pins += 1
        return s


def render_tuong_tac(path: str | Path, p: RetouchParams, max_size: int, kho: int,
                     skip_crop: bool = False, *, truoc_da: bool = False,
                     lam_am: bool = False, chi_mau: bool = False) -> "tuple[np.ndarray, Session, bool] | None":
    """
    KHUNG TƯƠNG TÁC (B1, 19/09) — khung TẠM của một cú kéo Da / Bóp mặt (và từ làn Y 25/09: cú kéo màu trên khung cháy
    vì công thức, neo «trước màu»), ở khổ `kho` (< khổ nét `max_size`).

    VÌ SAO (đo 19/09, ảnh 8192×5464, khổ nét 1800, engine ấm): một khung kéo Da nét tốn 190–201 ms, kéo Bóp mặt
    143–152 ms — bản cài 2.1 hiện 13/17 khung trong cú kéo 2,9 s, khung đầu 295/203 ms. Phần lớn giá ấy KHÔNG co
    theo khổ khi chỉ hạ khổ phiên: phiên thường @1000 vẫn 85/93 ms vì (a) các bước TRƯỚC điểm kéo (vá cụm, màu) chạy
    lại mỗi khung, (b) lưới MLS và (c) tấm vá viền (Telea ở lưới 1024) là phí cố định. Đường này bỏ cả ba:
      · xuất phát từ ĐIỂM NEO của phiên NÉT (`Session.diem_neo_cho`) — mọi bước trước điểm kéo, kể cả LaMa/phục hồi,
        đã tính ĐÚNG công thức này ở khổ nét; chỉ THU khổ, không tính lại, không suy luận nặng nào ở khổ tương tác;
      · chạy phần còn lại trên PHIÊN NHÁP khổ `kho` (lưới MLS `DRAFT_MLS_GRID`, tấm vá `VIEN_LUOI_VA_NHAP`) nhưng ĐỦ
        hiệu ứng của khung nét (`draft_hieu_ung=False`: tóc bay khung, phục hồi tóc không im);
      · không ô đệm khung nào (`khong_dem`) — khung tạm không bao giờ vào ô, không đá công thức nét ra khỏi ô.
    Trả `(khung float32, phiên tương tác, pending của neo)` hoặc None = «đi khung nét như cũ» (thiếu phiên ấm, không
    neo nào còn đúng, ảnh không mặt). None là kết cục AN TOÀN duy nhất của mọi nhánh nghi ngờ.
    """
    # Thứ tự ĐÃ CHUẨN HOÁ gấp vào công thức y như đầu `apply` — khoá neo của phiên nét dựng trên công thức ĐÃ gấp.
    _tt = pipeline_version_of(p)
    if p.pipeline_version != _tt:
        p = dataclasses.replace(p, pipeline_version=_tt)
    # TÁCH PHA (làn R 26/09 sau 3.4): phiên · neo (gồm chờ khoá phiên nét) · khoá phiên tạm · dựng — `_tuong_tac_jpeg` khai.
    t_a = time.perf_counter()
    _TT_TLS.tach = tach = {}
    _gm = giai_ma_sau.che_do_giai_ma(path, p)
    s_net = _phien_neu_co(path, max_size, False, **giai_ma_sau.kw(_gm))
    if s_net is None:
        _roi_tt("khong-phien-net")
        return None
    s_tt = _phien_neu_co(path, kho, True, **giai_ma_sau.kw(_gm))
    if s_tt is None or len(s_tt.faces) != len(s_net.faces) or not s_tt.faces:
        _roi_tt("khong-phien-tam" if s_tt is None else "mat-lech")
        # Chỉ đường KÉO tự làm ấm (lượt làm ấm của ảnh đã rời màn không được bắn lại mình và cướp ghế duy nhất của ảnh
        # đang kéo) và chỉ ảnh CÓ MẶT (không mặt ⇒ phiên nháp không bao giờ dùng được) — rà soát cuối 3.2.
        if s_tt is None and not truoc_da and not lam_am and s_net.faces:
            _ANH_NET[0] = str(path)          # cú kéo ⇒ ảnh này đang hiện (lời gọi thẳng không qua `render_preview`)
            _tu_lam_am(path, p, int(max_size), int(kho))
        s_net.unpin()
        if s_tt is not None:
            s_tt.unpin()
        return None
    if s_tt.dang_am and not lam_am:
        # Phiên đang được làm ấm (cầm `_lock` tới ~1,7 s lạnh) ⇒ coi như chưa có: khung nét ngay, không đứng chờ.
        _roi_tt("phien-tam-dang-am")
        s_net.unpin()
        s_tt.unpin()
        return None
    hh, ww = s_tt.bgr.shape[:2]
    t_b = time.perf_counter()
    tach["phien"] = t_b - t_a
    _TT_TLS.cho_khoa_neo = 0.0
    try:
        try:
            neo = s_net.diem_neo_cho(p, truoc_da=truoc_da, kich_thuoc=(ww, hh), chi_mau=chi_mau)
        finally:
            s_net.unpin()
    except BaseException:
        s_tt.unpin()
        raise
    if neo is None:
        s_tt.unpin()
        return None                          # lý do do `diem_neo_cho` ghi
    loai, nho, treo = neo
    # Δ tóc của khung nét (làn R) — tham chiếu một tuple bất biến; `_portrait` chỉ dùng khi đúng khoá công thức (neo
    # «chân dung» không chạy `_portrait`).
    t_c = time.perf_counter()
    tach["neo"], tach["neoKhoa"] = t_c - t_b, getattr(_TT_TLS, "cho_khoa_neo", 0.0)
    # The reference lives ONLY for this build, under the temporary-session lock (RLock — `render` can re-acquire it): left
    # in `_frame_cache`, the temporary session's `nbytes()` would re-count the SHARP session's Δ array, and the session
    # ledger (TAY-A11) would count it twice.
    with s_tt._lock:
        cho_khoa = time.perf_counter() - t_c                      # chờ khoá phiên tạm (lượt khác đang dựng trên ghế)
        s_tt._frame_cache[_KHOA_TOC_NET] = s_net._omemo.toc
        try:
            khung = s_tt.render(p, skip_crop=skip_crop, khong_dem=True, diem_neo=(loai, nho),
                                draft_hieu_ung=False)
        finally:
            s_tt._frame_cache.pop(_KHOA_TOC_NET, None)
    tach["dung"], tach["khoa"] = time.perf_counter() - t_c, cho_khoa
    return khung, s_tt, treo


#: TỰ LÀM ẤM tầng tương tác (sau 3.0 §1). Cú kéo tới mà phiên nháp chưa có (mới mở/đổi ảnh chưa kịp lần rảnh, ghế
#: duy nhất vừa bị ảnh khác lấy, lượt làm ấm của app hỏng) thì trước đây CẢ PHẦN CÒN LẠI của cú kéo đi khung nét cho tới
#: lần rảnh kế của app. Nay khung đầu vẫn đi khung nét (đường kéo không bao giờ đứng chờ dựng phiên), nhưng engine dựng
#: phiên nháp ở MỘT luồng nền ngay lúc ấy ⇒ các khung sau có khung tạm — quãng rơi bị chặn bằng thời gian dựng phiên.
#: Một khoá (ảnh, khổ) một luồng; `_TU_AM` chỉ giữ khoá đang chạy, xong là nhả.
_TU_AM: "dict[tuple, threading.Thread]" = {}
_TU_AM_LOCK = threading.Lock()


class HetHieuLuc(Exception):
    """Lượt tự làm ấm của một ảnh đã rời màn — phiên dựng xong bị vứt, không vào ghế (xem `session_for(con_hieu_luc=)`)."""


#: Ảnh của khung NÉT «after» gần nhất (không khung phụ/hỏi LaMa) = ảnh đang hiện. Ô một phần tử, ghi không khoá (gán
#: tham chiếu là nguyên tử). Lượt tự làm ấm chỉ được vào ghế khi ảnh của nó còn là ảnh này.
_ANH_NET: "list[str | None]" = [None]
#: Khổ TẠM app xin gần nhất cho mỗi khổ nét (`/preview tuongTac` · `/lam-am-tuong-tac`) — engine không tự bịa khổ:
#: tỉ lệ tầng tương tác là tuỳ chọn của app (`draftTier.khoTuongTac`), chưa xin lần nào ⇒ không mồi ghế.
_KHO_TT: "dict[int, int]" = {}


def _moi_ghe(path: str | Path, params: dict[str, Any], max_size: int, chi_phien_san: bool = False) -> None:
    """
    MỒI GHẾ TƯƠNG TÁC ngay sau khung nét ĐẦU của ảnh có mặt vừa mở / vừa quay lại (làn R, 26/09 — feedback sau 3.3 §A2;
    khung nét sau của cùng ảnh không mồi — ghế mất giữa chừng đã có cửa tự làm ấm của cú kéo). Trước đây ghế duy nhất
    chỉ được dựng khi app rảnh 500 ms hoặc khi cú kéo đầu gặp `khong-phien-tam` ⇒ đổi ảnh rồi kéo ngay thì 165/174 khung
    đầu đi khung nét, khung tạm đầu 307 ms (ma trận 3.3). Nay khung nét đầu của ảnh vừa mở/quay lại bắt đầu lượt tự làm
    ấm (một luồng nền, một khoá mỗi ảnh×khổ, phái sinh từ phiên nét) — không request nào chờ nó (`dang_am` ⇒ khung nét
    ngay), và phiên chỉ vào ghế nếu ảnh còn đang hiện (`_ANH_NET`). Ghế đã của ảnh này ⇒ không làm gì.
    """
    kho = _KHO_TT.get(int(max_size))
    if not kho or kho >= int(max_size):
        return
    p = RetouchParams.from_dict(params) if params else RetouchParams()
    gm = giai_ma_sau.che_do_giai_ma(path, p)
    key = (str(path), int(kho), True) + ((gm,) if gm else ())
    with _SESSION_LOCK:
        if key in _SESSIONS:
            return
        if chi_phien_san:                   # trước khung nét: chỉ khi phiên nét đã có sẵn và có mặt (không dựng gì ở đây)
            s_net = _SESSIONS.get((str(path), int(max_size), False) + ((gm,) if gm else ()))
            if s_net is None or not s_net.faces:
                return
    _tu_lam_am(path, p, int(max_size), int(kho))


#: MỒI TẦNG «TRƯỚC MÀU» (làn R 26/09 sau 3.4 — feedback «phơi sáng khung cháy, khung đầu 170–187 ms»). Vết native của khung
#: tạm ĐẦU mỗi cú kéo màu trên khung cháy: +12 ms (M1: thu neo 2,8 · đầu 2,5 · makeup 5,4) tới +38 ms (M2: bóp mặt 45 vs 10 —
#: tấm vá viền của nền «giữ» dựng lần đầu) so với các khung sau (~68 ms). Khung NÉT vừa về cháy VÌ công thức (`kepMoi` ≥ trần
#: lớp LUT ⇒ cú kéo màu kế tiếp CHẮC đi khung tạm bậc ba) ⇒ dựng thử MỘT khung tạm bậc ba ở luồng nền (vứt ảnh) để khung
#: đầu của cú kéo tới không trả phí lần đầu. Một lần mỗi neo «trước màu» (neo chỉ đổi khi nhóm NGOÀI chuỗi màu đổi), chỉ khi
#: ghế tương tác của ảnh đã có và rảnh. Cầm khoá phiên tạm ~70 ms — khung kéo tới trong lúc ấy chờ khoá, không rơi khung nét. `_KEP_TRAN_APP` CHÉP từ `lutKeo.KEP_TRAN` của app (chủ con số) — lệch chỉ làm mồi thừa/thiếu, không đổi pixel.
_KEP_TRAN_APP = 0.01
_AM_MAU_DA: dict = {}


def _am_mau(path: str | Path, params: dict[str, Any], max_size: int) -> None:
    kho = _KHO_TT.get(int(max_size))
    if not kho or kho >= int(max_size):
        return
    p = RetouchParams.from_dict(params) if params else RetouchParams()
    if pipeline_version_of(p) < PIPELINE_VERSION_NEP_TRUOC_MAU:
        return
    gm = giai_ma_sau.che_do_giai_ma(path, p)
    with _SESSION_LOCK:
        s_net = _SESSIONS.get((str(path), int(max_size), False) + ((gm,) if gm else ()))
        s_tt = _SESSIONS.get((str(path), int(kho), True) + ((gm,) if gm else ()))
        neo = s_net._omemo.truoc_mau if s_net is not None else None
        # Sổ «đã mồi neo nào» giữ DẤU của neo — weakref tới khung + khoá/pending/số-đời — KHÔNG giữ chính tuple: tuple
        # níu khung float32 khổ nét (6,5 MB @900 · ~20 MB @1600) sống qua `release`/`drop_sessions`/lượt dọn A11, ngoài
        # mọi sổ byte (rà soát vòng 1 sau 3.4). Phiên chết ⇒ khung chết ⇒ dấu tự hết hạn.
        cu = _AM_MAU_DA.get(str(path))
        if neo is None or s_tt is None or s_tt.dang_am or (
                cu is not None and cu[0]() is neo[1] and cu[1:] == (neo[0], neo[3], neo[4])):
            return
        _AM_MAU_DA.clear()
        _AM_MAU_DA[str(path)] = (weakref.ref(neo[1]), neo[0], neo[3], neo[4])
    key = (str(path), int(kho), "mau")
    with _TU_AM_LOCK:
        if key in _TU_AM:
            return

        def chay() -> None:
            try:
                render_tuong_tac(path, p, int(max_size), int(kho), chi_mau=True, lam_am=True)
            except Exception:                  # mồi hỏng thì khung đầu trả phí như cũ
                _LOG.exception("mồi tầng trước màu hỏng: %s", path)
            finally:
                with _TU_AM_LOCK:
                    _TU_AM.pop(key, None)
        t = threading.Thread(target=chay, name="moi-tang-mau", daemon=True)
        _TU_AM[key] = t
    t.start()


def _tu_lam_am(path: str | Path, p: RetouchParams, max_size: int, kho: int) -> None:
    key = (str(path), int(kho))
    with _TU_AM_LOCK:
        if key in _TU_AM:
            return
        def chay() -> None:
            try:
                _lam_am_tuong_tac(path, _as_dict(p), int(kho), int(max_size), time.time(),
                                  con_hieu_luc=lambda: _ANH_NET[0] in (None, str(path)))
            except HetHieuLuc:
                pass                           # ảnh đã rời màn trước khi phiên xong — ghế giữ cho ảnh đang hiện
            except Exception:                  # hỏng thì như cũ: app làm ấm lại lúc rảnh
                _LOG.exception("tự làm ấm tầng tương tác hỏng: %s", path)
            finally:
                with _TU_AM_LOCK:
                    _TU_AM.pop(key, None)
        t = threading.Thread(target=chay, name="tu-lam-am-tuong-tac", daemon=True)
        _TU_AM[key] = t
    t.start()


def _cho_tu_lam_am(han_s: float = 60.0) -> None:
    """Chờ mọi lượt tự làm ấm đang chạy (cho phép thử)."""
    with _TU_AM_LOCK:
        ds = list(_TU_AM.values())
    for t in ds:
        t.join(han_s)


# =================================================================================================
# TAY-A11: 480 MB IS THE SESSION-CACHE BUDGET IN THE STEADY STATE — THE MEASURED PEAK IS REPORTED SEPARATELY
# =================================================================================================
#
# `masks._TRAN_TONG_BYTES` used to be read as an ALWAYS-ON RAM ceiling. During a drag, a photo switch or warm-up the
# session ledger NORMALLY exceeds it (one sharp session of an 8192×5464 photo @1800 is already ~530 MB), and nobody may
# cap that peak. The contract separates two numbers: (a) PEAK — the largest `bytesHeld` seen at each ledger scan (≤ once
# per second while working, `masks.meta_ram` via `server._them_so_ram`) and at each steady-state pass — REPORTED, never
# enforced; (b) STEADY STATE — after `_RANH_ON_DINH_S` seconds without any `/preview`, the engine trims to budget:
# releasable cells (LaMa · segment/memo cells of ownerless sessions — `masks.don_tran`), then LRU sessions of photos NOT
# on screen (not pinned, not warming). The session of the photo on screen is NEVER evicted here (eviction would make the
# next drag lose its anchor/seat); if the on-screen photo ALONE exceeds the budget it is declared as `vuotDoAnhDangMo`,
# not hidden. Cost: returning to another photo after ≥ `_RANH_ON_DINH_S` idle seconds rebuilds its session. Under
# memory pressure (TAY-A12) the idle limit shrinks to `_RANH_ON_DINH_AP_LUC_S`. `RETOUCH_RANH_ON_DINH_S=0` disables the
# trim (the ledger still measures). The watcher is a daemon thread inside the engine process — it dies with the engine.
_RANH_ON_DINH_S = float(os.environ.get("RETOUCH_RANH_ON_DINH_S", "120") or 0)
_RANH_ON_DINH_AP_LUC_S = 10.0
_DINH_PHIEN: dict = {"bytes": 0, "luc": None}
_ON_DINH: dict = {}
_HOAT_DONG = [time.monotonic()]
_CANH_ON_DINH: "list[threading.Thread | None]" = [None]


def ghi_dinh_phien(b: int) -> None:
    """Ghi một số đo `bytesHeld` vào ĐỈNH (chỉ tăng). Gán dict dưới GIL — đủ cho một con số sổ sách."""
    if int(b) > _DINH_PHIEN["bytes"]:
        _DINH_PHIEN.update(bytes=int(b), luc=round(time.time() * 1000))


def on_dinh_sau_ranh(moc: "float | None" = None) -> dict:
    """Dọn sổ phiên về ngân sách ổn định (xem khối trên) và ghi `_ON_DINH`. Trả chính bản ghi ấy.

    `moc` = mốc hoạt động ĐÃ KÍCH lượt này (`_canh_on_dinh` đọc trước khi gọi). Ghi mốc ấy, không đọc lại lúc xong: một
    `/preview` tới GIỮA lượt dọn mà bị ghi là «đã dọn» thì quãng rảnh sau nó không bao giờ có lượt dọn."""
    global _EVICTIONS
    tran = int(masks._TRAN_TONG_BYTES)
    with _SESSION_LOCK:
        truoc = sum(s.nbytes() for s in _SESSIONS.values())
    ghi_dinh_phien(truoc)
    duoi: list[str] = []
    if truoc > tran:
        masks.don_tran(bat_buoc=True)
        with _SESSION_LOCK:
            con = sum(s.nbytes() for s in _SESSIONS.values())
            for k in list(_SESSIONS):
                if con <= tran:
                    break
                v = _SESSIONS[k]
                if k[0] == _ANH_NET[0] or v._pins > 0 or v.dang_am:
                    continue
                con -= v.nbytes()
                _SESSIONS.pop(k)
                v.release()
                _EVICTIONS += 1
                duoi.append(f"{Path(k[0]).name}@{k[1]}{'d' if k[2] else ''}")
    with _SESSION_LOCK:
        sau = sum(s.nbytes() for s in _SESSIONS.values())
    _ON_DINH.clear()
    _ON_DINH.update(bytes=int(sau), tran=tran, trongNganSach=sau <= tran, truocBytes=int(truoc), phienDuoi=duoi,
                    vuotDoAnhDangMo=sau > tran, luc=round(time.time() * 1000),
                    moc=_HOAT_DONG[0] if moc is None else moc)
    return dict(_ON_DINH)


def _canh_on_dinh() -> None:
    while True:
        time.sleep(2.0)
        han = _RANH_ON_DINH_AP_LUC_S if ap_luc_ram.muc() > 0 else _RANH_ON_DINH_S
        moc = _HOAT_DONG[0]
        if han > 0 and time.monotonic() - moc >= han and _ON_DINH.get("moc") != moc:
            try:
                on_dinh_sau_ranh(moc)
            except Exception:                       # sổ sách không được giết luồng canh
                _LOG.exception("lượt dọn ổn định (TAY-A11) hỏng")


def _cham_hoat_dong() -> None:
    _HOAT_DONG[0] = time.monotonic()
    if _CANH_ON_DINH[0] is None and _RANH_ON_DINH_S > 0:
        with _VET_LOCK:
            if _CANH_ON_DINH[0] is None:
                t = threading.Thread(target=_canh_on_dinh, name="on-dinh-phien", daemon=True)
                _CANH_ON_DINH[0] = t
                t.start()


def so_on_dinh() -> dict:
    """Khoá `/cache`: ỔN ĐỊNH (lượt dọn sau rảnh gần nhất, None = chưa rảnh lần nào) và ĐỈNH đo được — hai con số riêng."""
    return {"onDinh": dict(_ON_DINH) or None, "dinh": dict(_DINH_PHIEN),
            "nganSachOnDinhBytes": int(masks._TRAN_TONG_BYTES),
            "ranhOnDinhS": _RANH_ON_DINH_AP_LUC_S if ap_luc_ram.muc() > 0 else _RANH_ON_DINH_S}


def drop_sessions() -> tuple[int, int]:
    """
    Vứt sạch phiên đang mở. Trả về `(số phiên đã vứt, số byte nhả THẬT)`.

    Vế thứ hai chỉ cộng những phiên mà `release()` thực sự đổ ruột (trả `True`) — phiên đang
    ghim hoặc đang render được nhường cho GC thì KHÔNG tính, vì đúng lúc `/cache/drop` trả lời
    thì số byte đó vẫn nằm nguyên trong RSS. `nbytes()` phải đo TRƯỚC khi gọi `release()`:
    sau khi đổ ruột thì không còn gì để đo (audit 20/08 — con số cũ đo từ `cache_stats` TRƯỚC
    khi vứt nên gộp cả phiên bị bỏ qua, lại còn cộng đúp `omemoBytes` vốn đã nằm trong
    `bytesHeld` vì `nbytes()` đi qua `__dict__` chạm tới `_omemo`).

    GỌI KHI CẤU HÌNH ENGINE ĐỔI, và chỉ khi đó. Một `Session` giữ mọi thứ nặng đã tính cho một
    tấm ảnh — mask, hình học khuôn mặt, kết quả trung gian — và những thứ đó được tính BẰNG
    cấu hình lúc ấy. Lưu cấu hình mới mà không vứt phiên thì ảnh trên màn hình vẫn là ảnh dựng
    bằng cấu hình cũ: người dùng vặn núm, thấy ảnh không đổi, kết luận núm hỏng.

    Trước đây phía app lách chuyện này bằng cách nhích một tham số vô hại (khổ preview
    1600↔1601) để ép khoá phiên đổi. Cách đó chạy được, nhưng nó là một thủ thuật nằm ở SAI
    TẦNG — app phải biết engine đang đệm cái gì. Hàm này đưa việc dọn về đúng chỗ của nó.

    Không đụng `_SUBJECT` và các cache theo ĐƯỜNG DẪN: ảnh tách nền không phụ thuộc bảng núm.

    KHUNG SOI 1:1 ĐI CÙNG. Nó cũng được dựng bằng bảng núm lúc ấy (`_render_full` đọc
    `_tuning()`), nên bỏ quên nó là để lại đúng cái bệnh vừa tả — chỉ khác chỗ nó lộ ra ở mức
    phóng cao nhất, nơi người dùng tin tưởng nhất.
    """
    freed = 0
    with _SESSION_LOCK:
        n = len(_SESSIONS)
        while _SESSIONS:
            # `release()` chứ không `clear()` trần: bảng núm đổi là lúc RAM đang căng nhất (mọi
            # phiên sắp được dựng lại), và trông chờ GC ở đúng chỗ đó là giữ 1290,9 MB thêm một
            # lượt render nữa. Xem `Session.release`.
            s = _SESSIONS.popitem(last=False)[1]
            nb = s.nbytes()
            if s.release():
                freed += nb
    drop_tile_frame()
    # Ô MẪU LUT ĐI CÙNG (RT-10, 22/08) — cùng lập luận với khung soi 1:1 ngay trên: mảnh mặt
    # cắt ra dựa vào `oval_points` của bảng núm, nên bảng núm đổi mà giữ mảnh cũ là để lại
    # đúng cái bệnh này chỉ khác chỗ nó lộ ra. Byte KHÔNG cộng vào `freed`: `freed` là hợp
    # đồng «byte của PHIÊN nhả thật» mà app đang hiện lên thẻ dọn RAM, và trộn một nguồn khác
    # vào một con số đang có người đọc là kiểu bẫy §K6 đã ghi.
    try:
        from . import lutthumbs
        lutthumbs.drop()
    except Exception:                                             # pragma: no cover
        pass                                                      # dọn phụ không được làm hỏng dọn chính
    return n, freed


# =================================================================================================
# SỔ SÁCH ĐỆM — thứ phải hiện số, không phải thứ để đoán
# =================================================================================================


def frame_cache_bytes() -> int:
    """
    Byte HAI Ô ĐỆM KHUNG (`GeomCache` + `PortraitCache`) đang giữ, cộng qua mọi phiên.

    ĐÂY LÀ CON SỐ ĐI RA `X-Retouch-Meta`, và nó là con số đúng để đi ra đó vì hai lý do:
      · nó là phần RAM mà bản vá này THÊM VÀO, tức là thứ duy nhất người nghiệm thu cần theo
        dõi theo từng request (+19,49 MiB mỗi ô 1600 · +6,15 MiB mỗi ô 900);
      · nó O(1) theo phiên. `Session.nbytes()` đi cả đồ thị object và đo được **1,82 ms cho 6
        phiên 1600** — trên một khung sharpen 34,5 ms đó là 5,3%, tức một máy đo tự nó làm hỏng
        cái nó đo. Số sâu đó ở `cache_stats()`, chỗ bộ đo gọi chứ không phải đường nóng.
    """
    with _SESSION_LOCK:
        sessions = list(_SESSIONS.values())
    return sum(s._portrait.nbytes() + (int(s._geom._arr.nbytes)
                                       if s._geom._arr is not None else 0)
               for s in sessions)


def ngoai_session_bytes() -> dict[str, int]:
    """
    VÙNG MÙ của sổ RAM (§3.6 Đ5, 20/08/2026): các ô đệm sống NGOÀI `_SESSIONS`, tức
    `masks.so_ram()` đi qua `_phien_song()` không bao giờ thấy chúng — trước bản này chúng
    chỉ có TRẦN SỐ Ô, không ai đếm byte:

        · `_TILE_FRAME`   — khung soi 1:1 đã render, u8 khổ gốc (134 MB @44,8 MP);
        · `_SUBJECT`      — alpha chủ thể theo đường dẫn ảnh (trần `_SUBJECT_LIMIT` ô);
        · `grading._CUBE_CACHE` — LUT 3D đã nạp (trần 8 ô);
        · `background._DEPTH_CACHE` — bản đồ chiều sâu (trần `_DEPTH_CACHE_MAX` = 4 ô).

    Đếm `.nbytes` từng mảng — O(số ô), không đi đồ thị object nên gọi trong request rẻ.
    Hàm ĐẶT BÊN pipeline vì ba trong bốn ô là của module này/ngang hàng; masks chỉ gọi
    qua import trễ (khuôn `_phien_song`) để không thành vòng import cứng. KHÔNG cộng các
    số này vào `bytesHeld`/`bytesDem`: hai tên đó có người đọc nghĩa cũ («ô theo phiên» /
    «phần trần đụng được») — docstring `meta_ram` đã dặn đừng đổi nghĩa tên đang sống.
    """
    from . import grading as _grading  # import trễ: pipeline không cần grading ở đường nóng

    tile = _TILE_FRAME
    tile_b = int(tile[1].nbytes) if tile is not None else 0
    with _SUBJECT_LOCK:
        subject_b = sum(int(a.nbytes) for a in _SUBJECT.values())
    # `list()` chụp trước khi cộng — bảng nhỏ (trần 8/4 ô) nhưng luồng render có thể đang
    # ghi; chụp xong thì cộng trên bản chụp, không sợ «dictionary changed size».
    cube_b = sum(int(c.grid.nbytes) + int(c.lo.nbytes) + int(c.hi.nbytes)
                 for c in list(_grading._CUBE_CACHE.values()) if c is not None)
    with background._depth_lock:
        depth_b = sum(int(d.nbytes) for d in background._DEPTH_CACHE.values())
    return {"tileFrameBytes": tile_b, "subjectBytes": subject_b,
            "cubeBytes": cube_b, "depthBytes": depth_b}


def cache_stats() -> dict[str, Any]:
    """
    Trạng thái mọi ô đệm cấp phiên. Dùng cho bộ đo RAM và cho `X-Retouch-Meta`.

    KHÔNG dùng `psutil`: engine không có nó trong danh sách phụ thuộc, và một hàm sổ sách kéo
    theo một gói mới là cái giá sai. RSS thì bộ đo bên ngoài tự đọc `resource.getrusage`.
    """
    with _SESSION_LOCK:
        items = list(_SESSIONS.items())
    # Sổ RAM từng ô của masks — gọi MỘT lần vào biến cục bộ (§3.6 Đ1, 20/08/2026): hai khoá
    # `doanBytes`/`lamaBytes` dưới đây là lời khai «bytesHeld nằm ở đâu» mà X-Retouch-Meta
    # còn thiếu. `so_ram()` cố ý KHÔNG cầm `_SESSION_LOCK` (xem docstring của nó) nên gọi
    # ở đây — trong lúc đang cầm khoá — không tạo vòng khoá; giá của nó cùng bậc với
    # `s.nbytes()` đã có sẵn trong hàm này.
    so = masks.so_ram()
    # Ô MẪU LUT (RT-10, 22/08) — docstring `lutthumbs.ram()` khai «/cache đọc hàm này» (§K6
    # «đếm được thì mới nói được») nhưng tới 24/08 chưa ai gọi thật: hai ô `_PATCH` + `_WEBP`
    # (trần ~9,7 MB) vô hình trong sổ RAM mà app đọc. Nối ở đây, nạp trễ + bọc try CÙNG KHUÔN
    # với lời gọi `lutthumbs.drop()` trong `drop_sessions()`: sổ phụ hỏng không được làm hỏng
    # sổ chính. Bốn khoá lutThumb* là TRƯỜNG CỘNG THÊM — không cộng vào `bytesHeld` (hợp đồng
    # «byte của PHIÊN»), cùng lý do `freed` của /cache/drop không cộng chúng.
    try:
        from . import lutthumbs
        lut = lutthumbs.ram()
    except Exception:                                             # pragma: no cover
        lut = {}
    giu = sum(s.nbytes() for _, s in items)
    ghi_dinh_phien(giu)                                           # TAY-A11: mỗi lượt đọc sổ cũng là một số đo đỉnh
    return {
        "sessions": len(items),
        "limit": _SESSION_LIMIT,
        # Sổ RAM theo máy (hiệu năng 04/09): StorageCard hiện «trần 480 MB · 4 phiên (chế độ 16 GB)».
        "cheDoGb": ramtran.che_do_gb(ramtran.ram_bytes_hieu_luc()),
        "ramGb": ramtran.thong_tin()["ramGb"],
        "tranTongBytes": int(masks._TRAN_TONG_BYTES),
        "evictions": _EVICTIONS,
        "bytesHeld": giu,
        # Mảng ≥ 32 MB đang sống qua bộ cấp phát mmap (EN-03) — sổ «ngoài phiên»: mask/khuôn
        # mặt/chủ thể theo đường dẫn, ô đệm xuất… Không cắm được thì 0. App chưa đọc trường
        # này; có mặt để `/cache` nói được «RAM ngoài sổ» thay vì để người ta đi tìm rò.
        "mmapLiveBytes": mmapalloc.live_bytes(),
        "mmapAlloc": mmapalloc.da_cam(),
        # Ô đoạn theo tên (D1/D2/D3D4/D5/OMEMO…) + tổng ô LaMa, cộng qua mọi phiên. Tổng
        # `doanBytes` LUÔN ≤ `bytesHeld` (sổ con của cùng một phép đếm — probe 20/08 khớp).
        "doanBytes": so.get("doanBytes", {}),
        "lamaBytes": int(so.get("lamaBytes", 0)),
        "portraitBytes": sum(s._portrait.nbytes() for _, s in items),
        "geomBytes": sum(int(s._geom._arr.nbytes) if s._geom._arr is not None else 0
                         for _, s in items),
        # ── BỘ Ô MEMO K=1 THEO PHIÊN (UNIFY PHA 3) ───────────────────────────────────────
        # `omemoBytes` = tổng ba ô của MỌI phiên còn trong sổ; `omemoOwners` = số phiên thực
        # sự đang giữ (phải ≤ `_CACHE_OWNER_LIMIT`, xem `_claim_frame_caches`) — hai con số
        # này là thứ chứng minh hạn mức 2-chủ có chạy, y như `order` chứng minh LRU có chạy.
        "omemoBytes": sum(s._omemo.nbytes() for _, s in items),
        "omemoOwners": sum(1 for _, s in items if s._omemo.nbytes() > 0),
        "sessionMemoOff": _SESSION_MEMO_OFF,
        "portraitHits": sum(s._portrait.hits for _, s in items),
        "portraitMisses": sum(s._portrait.misses for _, s in items),
        "geomHits": sum(s._geom.hits for _, s in items),
        "geomMisses": sum(s._geom.misses for _, s in items),
        # Thứ tự LRU, ÍT DÙNG NHẤT ĐỨNG ĐẦU. Đây là thứ chứng minh `move_to_end` có chạy:
        # chạm lại một phiên rồi đọc lại danh sách này, phiên đó phải nhảy về CUỐI.
        "order": [f"{Path(k[0]).name}@{k[1]}{'d' if k[2] else ''}{'+' + k[3] if len(k) > 3 else ''}" for k, _ in items],
        # ── SỔ ĐOẠN (UNIFY PHA 4) ────────────────────────────────────────────────────────
        # Không phải ô đệm mới — là lời khai «hai ô khung đang lấy khoá từ những bản khai nào».
        # `doanDrift` là con số DUY NHẤT ở đây có thể khác 0 trên máy người dùng, và khác 0
        # nghĩa là có nhóm params đổi lược đồ mà chưa ai phân loại lại: engine vẫn ĐÚNG (nhóm
        # đó bị đẩy vào khoá trọn vẹn) nhưng đang trả tiền MISS oan, và đó là thứ phải thấy
        # trong `X-Retouch-Meta` chứ không phải chỉ trong log.
        #
        # Đếm TRỰC TIẾP trên hai bảng (khai vs đã-duyệt) chứ KHÔNG gọi `doan_key_audit()`: hàm
        # kia dựng ~295 khoá × mỗi đoạn (~150 ms) — một hàm sổ sách gọi nó là tự biến mình
        # thành thứ đắt nhất trong request.
        "doan": sorted(_DOAN),
        "doanDrift": sum(1 for ten, spec in _DOAN.items() for g in spec.doc
                         if g not in _DOAN_KEEP[ten]),
        "portraitCacheOff": _PORTRAIT_CACHE_OFF,
        "geomCacheOff": _GEOM_CACHE_OFF,
        # Cờ R2 — False mà kéo cọ đuôi vẫn MISS là chỗ đầu tiên phải nhìn khi nghi ngờ.
        "brushRoiOff": _BRUSH_ROI_OFF,
        # Bốn khoá lutThumb* (xem khối chú thích cạnh `lut` phía trên) — đứng CUỐI để một lần
        # `lutthumbs` hỏng (lut = {}) không xê dịch một trường nào đang có người đọc.
        **lut,
    }


def _nhich_kiem(v):
    """Một giá trị KHÁC `v`, cùng kiểu, cho phép kiểm khoá. `None` = không biết nhích kiểu này
    (danh sách nét/điểm — nhích một phần tử là đổi ngữ nghĩa, để lưới test bên `tests/` lo)."""
    if isinstance(v, bool):
        return not v
    if isinstance(v, (int, float)):
        return type(v)(v + 1)
    if isinstance(v, str):
        return v + "x"
    return None


def doan_key_audit() -> dict[str, Any]:
    """
    NHÍCH TỪNG TRƯỜNG MỘT của `RetouchParams`, cho TỪNG ĐOẠN đã khai, và khai trường nào ĐỔI
    khoá đoạn nào. Tổng quát hoá `portrait_key_audit` (UNIFY PHA 4) — mỗi đoạn mới được khai
    vào `_DOAN` là tự có mặt ở đây, không phải chép thêm một phép kiểm.

    ĐÂY LÀ PHÉP THỬ MÀ CI PHẢI CHẠY, và nó nằm trong `pipeline.py` chứ không trong `tests/` vì
    một lý do: bản khai (`DoanSpec`) và phép kiểm nó phải ở cạnh nhau, nếu không thì ai sửa
    bản khai sẽ không thấy phép kiểm. File test chỉ cần một dòng gọi hàm này.

    Ba mệnh đề CI phải khẳng định cho MỖI đoạn:
      1. `schema_drift` RỖNG — không nhóm nào đổi lược đồ mà chưa phân loại lại;
      2. `keyless` ĐÚNG BẰNG tập mong đợi — thêm một thanh trượt vào nhóm sau-đoạn mà quên
         phân loại sẽ làm danh sách này dài ra, và test đỏ NGAY;
      3. mọi trường trong `keyless` phải kèm một phép render đối chứng (đệm bật vs tắt) cho
         `max|Δ| == 0.0` — phần đó cần ảnh nên nó ở `tests/test_cache_key_fields.py`.

    Và một mệnh đề nữa, RIÊNG của pha 4: `token_doi_khoa` phải bằng đúng `mang_ngoai` của đoạn
    — mảng ngoài đã khai mà nhích token không đổi khoá nghĩa là bản khai nói dối (đúng bệnh
    ridge: khoá không có thành phần nội dung, memo trúng bao nhiêu sai bấy nhiêu).

    Hàm THUẦN, không render, không đọc file: ~319 trường × số đoạn, vài mili-giây.
    """
    base = RetouchParams()
    ket: "dict[str, Any]" = {}
    for ten, spec in _DOAN.items():
        keep = _DOAN_KEEP[ten]
        base_key = khoa_doan(spec, base)
        keyless: list[str] = []
        in_key: list[str] = []

        def walk(obj, prefix: str) -> None:
            for f in dataclasses.fields(obj):
                v = getattr(obj, f.name)
                name = f"{prefix}{f.name}"
                if dataclasses.is_dataclass(v):
                    walk(v, name + ".")
                    continue
                nv = _nhich_kiem(v)
                if nv is None:
                    continue
                setattr(obj, f.name, nv)
                changed = khoa_doan(spec, base) != base_key
                setattr(obj, f.name, v)
                (in_key if changed else keyless).append(name)

        walk(base, "")
        drift = [g for g in spec.doc
                 if g not in keep and not isinstance(getattr(base, g, None), (int, float))]
        # Phép chiếu R2 tắt vì lược đồ MaskStroke trôi ⇒ báo qua CÙNG kênh với các nhóm kia:
        # test CI khẳng định `schema_drift == []` sẽ đỏ NGAY, kèm tên chỉ thẳng chỗ phải phân
        # loại. Chỉ đoạn nào THẬT SỰ chiếu `local` mới bị tính — đoạn giữ `local` trọn vẹn
        # (`DOAN_GEOM`) không phụ thuộc lược đồ `MaskStroke`.
        if spec.net_duoi and not _LOCAL_TAIL_SPLIT_OK:
            drift.append("local.MaskStroke")
        # Nhích TỪNG token mảng-ngoài: đoạn khai đọc nó thì khoá PHẢI đổi. Đây là vế thứ hai
        # của «khoá tự có» — vế params ở trên, vế mảng ngoài ở đây.
        token_doi: list[str] = []
        for ten_token in [f.name for f in dataclasses.fields(TokenNgoai)]:
            khac = TokenNgoai(**{ten_token: "TOKEN-KHAC"})
            if khoa_doan(spec, base, khac) != base_key:
                token_doi.append(ten_token)
        ket[ten] = {
            "in_key": sorted(in_key),
            "keyless": sorted(keyless),
            "n_in_key": len(in_key),
            "n_keyless": len(keyless),
            "schema_drift": sorted(drift),
            "groups_keyless": sorted(keep),
            "mang_ngoai": list(spec.mang_ngoai),
            "token_doi_khoa": sorted(token_doi),
            # Trạng thái phép chiếu nhóm đuôi (R2) — False = đang đi khoá trọn (cờ tắt / trôi
            # lược đồ). Đoạn không chiếu `local` khai None để khỏi ai đọc nhầm thành «đang hỏng».
            "local_tail_split": (bool(_LOCAL_TAIL_SPLIT_OK and not _BRUSH_ROI_OFF)
                                 if spec.net_duoi else None),
        }
    return ket


def portrait_key_audit() -> dict[str, Any]:
    """Lát cắt đoạn chân dung của `doan_key_audit()`. Giữ tên cũ vì bộ kiểm đang gọi
    nó; nội dung nay do bản khai sinh ra chứ không phải một phép duyệt chép tay thứ hai."""
    return doan_key_audit()[DOAN_PORTRAIT.ten]
