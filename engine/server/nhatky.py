# -*- coding: utf-8 -*-
"""
NHẬT KÝ ENGINE — cấp độ, xoay vòng, che dữ liệu của khách.

=================================================================================================
VÌ SAO CÓ FILE NÀY (04/09/2026 — mục «Nhật ký» của Trung tâm cấu hình, trạng thái `pending`)
=================================================================================================
Trước file này, `service.log()` làm đúng hai việc: `print(f"[{giờ}] {msg}")` và nối một dòng vào
`engine.log`, xoay vòng thô sang `.1` khi quá 5 MB. Ba thứ THIẾU, và cả ba đều chỉ lộ ra đúng
lúc cần nhất — lúc truy một lỗi đã xảy ra:

  · KHÔNG CÓ CẤP ĐỘ. Một dòng «job 7 lỗi: …» và một dòng «job 7: 12 ảnh» trông y hệt nhau. Không
    lọc được, không đếm được, và không có cách nào bật thêm chi tiết cho MỘT phiên gỡ lỗi mà
    không sửa mã.
  · XOAY VÒNG HAI FILE 5 MB. Một buổi xuất lô lớn ghi vài MB; hai file là vài giờ. Lỗi «đêm qua»
    thì đã bị đè.
  · KHÔNG CHE GÌ CẢ. Đường dẫn ảnh khách đi thẳng vào file, mà file ấy chính là thứ nút «Gửi log»
    gói lên Desktop rồi người dùng gửi đi. `/Users/<tên thật>/Khách/Cưới Minh-Lan/IMG_0042.CR3`
    nói ra tên người dùng, tên khách hàng và cả sự kiện.

Ba thứ đó là nội dung của file này. Thuần thư viện chuẩn (`logging` + `logging.handlers`) —
engine đã nặng vì cv2/mediapipe/onnxruntime, không thêm một phụ thuộc nào cho việc ghi chữ.

=================================================================================================
HAI ĐƯỜNG RA, HAI KHUÔN KHÁC NHAU — VÀ ĐÓ LÀ CHỦ ĐÍCH
=================================================================================================
    stdout   `[10:29:43] job 7: 12 ảnh`            ← Rust (`lib.rs`) hứng, gắn tiền tố `[engine]`
    file     `[2026-09-04 10:29:43] INFO service: job 7: 12 ảnh`

Khuôn stdout GIỮ NGUYÊN từng ký tự của bản cũ. Vỏ Tauri đang đọc dòng này để dựng `[engine] …`
trong `tauri dev`, và `serve.py::_ghi_log_som` cũng ghi cùng khuôn ấy lúc boot — đổi ở đây là
đổi ở ba chỗ mà chỉ nhớ một. Cấp độ chỉ hiện trên stdout khi nó KHÔNG phải INFO (`CẢNH BÁO: `,
`LỖI: `): dòng thường vẫn y như cũ, dòng đáng chú ý thì tự xưng tên.

File thì có đủ cấp độ + tên module, vì file là thứ đọc lại sau nhiều giờ và người đọc cần lọc.
Traceback ĐẦY ĐỦ chỉ vào FILE — ra stdout đúng một dòng gọn, để một ngoại lệ giữa lô không đẩy
40 dòng vào `tauri dev` và cuốn trôi những dòng quanh nó.

=================================================================================================
CHE Ở NGUỒN, KHÔNG CHE LÚC GỬI
=================================================================================================
Cùng luật với `sdcpp/soChay.ts::cheChoSo` (§11.3): thứ nhạy cảm không được GHI RA, chứ không
phải ghi ra rồi lọc lúc đóng gói. Lọc lúc gói là một bảng lọc phải nhớ mọi khuôn đã từng ghi;
che ở nguồn thì chỉ có một chỗ để đúng.

Hai phép che, và chỉ hai — mỗi phép đều phải giải thích được vì sao nó KHÔNG ăn nhầm câu văn:
  · ĐƯỜNG DẪN ẢNH → còn TÊN FILE. Bắt theo ĐUÔI ảnh/RAW/video đã liệt kê, nên `và/hoặc` hay
    `http://127.0.0.1:8765` không lọt vào lưới.
  · THƯ MỤC NHÀ → `~`. Mọi đường dẫn khác (preset, config, thư mục tạm) giữ nguyên hình dạng,
    chỉ mất đúng cái tên đăng nhập.
  · KHOÁ/TOKEN/COOKIE → `***`. Theo TÊN KHOÁ (`token=`, `Authorization: `, `api_key: `…) và
    theo tiền tố khoá đã biết (`sk-`, `hf_`), không theo «chuỗi dài trông ngẫu nhiên» — luật sau
    sẽ nuốt cả hash ảnh và id job, tức xoá mất thứ dùng để truy lỗi.
"""
from __future__ import annotations

import json
import logging
import logging.handlers
import os
import re
import threading
import time
from pathlib import Path

# =================================================================================================
# HẰNG
# =================================================================================================

#: Tên logger gốc của engine. Mọi handler treo ở đây, không treo lên root logger — treo lên root
#: là mỗi thư viện bên thứ ba (PIL, urllib3, matplotlib) cũng đổ vào `engine.log`.
TEN_LOGGER = "retouch"

#: Xoay vòng: 5 file × 2 MB. Con số 5 không tuỳ tiện — nó là «một buổi làm việc»: một lô 300 ảnh
#: ghi ~1,5 MB, nên 10 MB giữ được khoảng sáu-bảy lô, đủ để sáng hôm sau còn đọc lại đêm qua.
#: `backupCount=4` + file đang ghi = 5 file (engine.log, engine.log.1 … engine.log.4).
TRAN_FILE_BYTES = 2 * 1024 * 1024
SO_BAN_LUU = 4
TEN_FILE = "engine.log"

#: Biến môi trường đổi cấp độ — cửa của NGƯỜI GỠ LỖI, và nó vẫn THẮNG mọi thứ dưới đây: ai
#: xuất `RETOUCH_LOG_LEVEL=DEBUG` rồi chạy engine bằng tay thì không một file cấu hình nào được
#: phép cãi lại.
#:
#: Cấp độ CÓ UI (Trung tâm cấu hình, nhóm «Nhật ký»). Nỗi lo «người dùng vặn nhầm rồi tự làm chậm
#: máy» được trả bằng ba thứ chứ không bằng việc giấu cái núm đi: mặc định vẫn INFO, hàng trên màn
#: nói thẳng DEBUG làm file đầy nhanh, và cấp độ nằm trong CÙNG thư mục cấu hình nên gỡ ra là xoá
#: một file. Ca dùng thật: bật DEBUG một lúc rồi bấm «Gom log để gửi», không cần mở Terminal.
ENV_MUC = "RETOUCH_LOG_LEVEL"
#: Ép thư mục log (bộ kiểm, và `serve.py` lúc boot dùng cùng biến này).
ENV_THU_MUC = "RETOUCH_LOG_DIR"
#: File nhớ cấp độ, nằm trong thư mục cấu hình (cạnh `tuning.json`), KHÔNG trong thư mục log:
#: thư mục log là thứ nút «Gom log» đóng gói gửi đi, và một file thiết lập không có việc gì trong
#: gói ấy.
TEN_FILE_MUC = "nhatky.json"

_MUC_HOP_LE = {
    "DEBUG": logging.DEBUG,
    "INFO": logging.INFO,
    "WARNING": logging.WARNING,
    "WARN": logging.WARNING,
    "ERROR": logging.ERROR,
}

#: Tiền tố stdout cho dòng KHÔNG phải INFO. INFO không có tiền tố — đó là điều kiện để khuôn
#: dòng cũ (`[10:29:43] msg`) không đổi một ký tự nào cho 99% số dòng.
_TIEN_TO_STDOUT = {
    logging.DEBUG: "",
    logging.INFO: "",
    logging.WARNING: "CẢNH BÁO: ",
    logging.ERROR: "LỖI: ",
    logging.CRITICAL: "LỖI: ",
}


# =================================================================================================
# CHE DỮ LIỆU NHẠY CẢM
# =================================================================================================

#: Đuôi file ẢNH/RAW/VIDEO — thứ mà một đường dẫn tới nó là đường dẫn tới việc của khách.
_DUOI_ANH = (
    "jpg|jpeg|jpe|png|tif|tiff|heic|heif|webp|bmp|gif|psd|psb|"
    "dng|cr2|cr3|nef|nrw|arw|srf|sr2|raf|orf|rw2|pef|srw|raw|"
    "mp4|mov|m4v|avi|mkv"
)

#: Một đường dẫn = mở đầu bằng `/`, `~/` hoặc `C:\`, rồi 1..12 đoạn (đoạn CÓ THỂ chứa dấu cách —
#: «Application Support», «Cưới Minh-Lan» — nhưng KHÔNG chứa dấu tách đường), kết thúc bằng một
#: đuôi ảnh. Vì phải kết thúc bằng đuôi ảnh nên nó không ăn nhầm câu văn có dấu `/`.
_RE_DUONG_ANH = re.compile(
    r"(?<![A-Za-z0-9_])"
    r"(?:~|[A-Za-z]:)?"
    r"(?:[\\/][^\\/\n\r\"'<>|*?]{1,120}){1,12}"
    r"\.(?:" + _DUOI_ANH + r")"
    r"(?![A-Za-z0-9])",
    re.IGNORECASE,
)

#: `token=abc`, `Authorization: Bearer abc`, `api-key = abc`, `"password": "abc"`. Giữ lại TÊN
#: khoá (biết là có, biết là gì) và bỏ GIÁ TRỊ.
#:
#: Hai chi tiết đã bắt được bằng đối chứng của bộ kiểm, và cả hai đều là ca THẬT:
#:   · dấu tách phải nuốt được `"` đứng trước dấu hai chấm — khoá trong JSON là `"password":`,
#:     không phải `password:`, và bản đầu tiên của lưới này để lọt đúng ca đó.
#:   · giá trị phải nuốt được `Bearer ` đứng trước token — không thì lưới ăn đúng chữ «Bearer»
#:     rồi bỏ nguyên cái JWT phía sau, tức che mà chẳng che gì.
_RE_KHOA = re.compile(
    r"\b(authorization|cookie|set-cookie|token|access[_-]?token|refresh[_-]?token|"
    r"api[_-]?key|apikey|secret|password|passwd|pwd|bearer)\b"
    r"((?:[\"']?\s*[:=]\s*)|\s+)"
    r"(?:bearer\s+|token\s+)?"
    r"[\"']?[^\s\"',;)}\]]{4,}[\"']?",
    re.IGNORECASE,
)

#: Khoá có TIỀN TỐ tự nhận diện — chúng xuất hiện trần trụi giữa câu, không kèm tên khoá.
_RE_KHOA_TIEN_TO = re.compile(r"\b(sk-|hf_|ghp_|xoxb-)[A-Za-z0-9_\-]{8,}")


def _thu_muc_nha() -> str:
    try:
        return str(Path.home())
    except Exception:                                          # noqa: BLE001
        return ""


def rut_gon_nhay_cam(msg: str) -> str:
    """
    Che Ở NGUỒN. Chạy cho CẢ stdout lẫn file — hai đường ra thì hai chỗ rò, và đường stdout đi
    tiếp vào `engine-stderr.log` của vỏ Tauri, tức cũng nằm trong gói `bundle_logs`.

    Thứ tự BẮT BUỘC: khoá/token trước, đường dẫn ảnh sau, thư mục nhà cuối. Đổi chỗ hai bước
    đầu thì một `token=/Users/x/a.jpg` (có thật: đường dẫn nằm trong một tham số tên `path_key`)
    bị bước đường-dẫn xử lý trước và tên khoá không còn nguyên vẹn để bước sau nhận ra.
    """
    if not msg:
        return msg
    s = _RE_KHOA.sub(lambda m: f"{m.group(1)}{m.group(2)}***", msg)
    s = _RE_KHOA_TIEN_TO.sub(lambda m: f"{m.group(1)}***", s)
    # Đường dẫn ảnh → CHỈ tên file. `rsplit` trên cả hai dấu tách: log của bản Windows vẫn có
    # `\`, và một đường dẫn dán từ máy khác lọt vào log máy này là chuyện thường.
    s = _RE_DUONG_ANH.sub(lambda m: m.group(0).replace("\\", "/").rsplit("/", 1)[-1], s)
    nha = _thu_muc_nha()
    if nha and nha != "/":
        s = s.replace(nha, "~")
    return s


# =================================================================================================
# DỰNG BỘ GHI
# =================================================================================================

_KHOA = threading.RLock()
_LOGGER: "logging.Logger | None" = None
_THU_MUC_DA_DUNG: "Path | None" = None

#: Thư mục CẤU HÌNH (nơi `nhatky.json` nằm) — người gọi đặt vào, module này không tự đi tìm.
#: VÌ SAO KHÔNG TỰ TÌM: `service._config_root()` có thể LUI về thư mục tạm giữa phiên, và nó tự
#: `log()` ở lần gọi đầu — một lời gọi ngược từ đây vào đó là một vòng đệ quy.
_THU_MUC_CH: "Path | None" = None
#: (mtime, cấp độ) của `nhatky.json` đã đọc. Theo mtime vì `muc_hien_tai()` chạy trên MỌI dòng
#: log: đọc đĩa mỗi dòng là một lượt xuất 300 ảnh đọc file cấu hình hàng nghìn lần.
_MUC_DA_LUU: "tuple[float, int] | None" = None


class _KhuonFile(logging.Formatter):
    """
    Khuôn dòng FILE — `[ngày giờ] CẤP ĐỘ module: thông điệp`, cộng hai việc mà `Formatter` sẵn
    không làm:

      · `%(mod)s` = tên module TRẦN. `record.name` là `retouch.service` / `retouch.pipeline` vì
        cả hai treo dưới logger gốc `retouch`; in nguyên là mỗi dòng lặp lại tám ký tự thừa.
      · TRACEBACK CŨNG ĐƯỢC CHE. `formatException` của lớp cha in đường dẫn source đầy đủ —
        `/Users/<tên đăng nhập>/…` — và đó vẫn là một cái tên rời khỏi máy trong gói «Gửi log».
        Che ở đây chứ không ở `ghi()`: lúc `ghi()` chạy, traceback còn là một đối tượng
        `exc_info`, chưa thành chữ.
    """

    def format(self, record: logging.LogRecord) -> str:
        ten = record.name
        record.mod = ten[len(TEN_LOGGER) + 1:] if ten.startswith(TEN_LOGGER + ".") else ten
        return super().format(record)

    def formatException(self, ei) -> str:                      # noqa: N802 — tên của stdlib
        try:
            return rut_gon_nhay_cam(super().formatException(ei))
        except Exception:                                      # noqa: BLE001
            return super().formatException(ei)


#: Bốn tên đưa ra UI, theo thứ tự nhiều-chi-tiết → ít. `WARN` là bí danh đọc vào, không bày ra:
#: hai chữ cho cùng một mức là hai chữ người dùng phải đoán xem khác gì nhau.
TEN_MUC = ("DEBUG", "INFO", "WARNING", "ERROR")
MUC_MAC_DINH = "INFO"


def dat_thu_muc_cau_hinh(d: "Path | None") -> None:
    """Người gọi (service) chỉ chỗ `nhatky.json` nằm. Rẻ và không ghi log — gọi được mỗi lượt."""
    global _THU_MUC_CH
    if d is not None and d != _THU_MUC_CH:
        _THU_MUC_CH = d


def _file_muc() -> "Path | None":
    return None if _THU_MUC_CH is None else _THU_MUC_CH / TEN_FILE_MUC


def _muc_tu_file() -> "int | None":
    """Cấp độ đã lưu, hoặc `None` khi chưa lưu / file hỏng. Không bao giờ ném."""
    global _MUC_DA_LUU
    p = _file_muc()
    if p is None:
        return None
    try:
        if not p.exists():
            _MUC_DA_LUU = None
            return None
        stamp = p.stat().st_mtime
        if _MUC_DA_LUU is None or _MUC_DA_LUU[0] != stamp:
            raw = json.loads(p.read_text(encoding="utf-8")).get("level")
            muc = _MUC_HOP_LE.get(str(raw or "").strip().upper())
            if muc is None:
                return None
            _MUC_DA_LUU = (stamp, muc)
        return _MUC_DA_LUU[1]
    except Exception:                                          # noqa: BLE001
        return None


def muc_hien_tai() -> int:
    """
    Cấp độ đang hiệu lực. Thứ tự ưu tiên, và nó là một hợp đồng chứ không phải tuỳ tiện:

        `RETOUCH_LOG_LEVEL`  →  `<config>/nhatky.json`  →  INFO

    Biến môi trường THẮNG file: ai gõ nó vào là người đang gỡ lỗi ngay lúc này, và một thiết lập
    lưu từ tuần trước không được phép cãi lại. Chữ lạ ở cả hai chỗ ⇒ INFO, không ném.
    """
    raw = (os.environ.get(ENV_MUC) or "").strip().upper()
    if raw in _MUC_HOP_LE:
        return _MUC_HOP_LE[raw]
    tu_file = _muc_tu_file()
    return logging.INFO if tu_file is None else tu_file


def ten_muc_hien_tai() -> str:
    """Tên chuẩn của cấp độ đang hiệu lực — `WARN` quy về `WARNING`, mức lạ quy về mặc định."""
    muc = muc_hien_tai()
    for ten in TEN_MUC:
        if _MUC_HOP_LE[ten] == muc:
            return ten
    return MUC_MAC_DINH


def muc_do_env() -> bool:
    """Cấp độ đang bị BIẾN MÔI TRƯỜNG ép hay không — UI phải nói ra khi nút của nó bị vô hiệu."""
    return (os.environ.get(ENV_MUC) or "").strip().upper() in _MUC_HOP_LE


def dat_muc(ten: str, thu_muc_log: "Path | None" = None) -> str:
    """
    Ghi cấp độ mới xuống `<config>/nhatky.json` và ÁP NGAY lên logger đang sống.

    Trả tên chuẩn đã lưu. Ném `ValueError` với tên lạ — một cấp độ gõ sai mà lặng lẽ về INFO là
    người dùng bật DEBUG rồi ngồi chờ những dòng không bao giờ tới.

    ÁP NGAY chứ không đợi khởi động lại: `_LOGGER.setLevel` + xoá cache mtime. Thiếu vế ấy thì
    hàng trên màn hình là một lời hứa suông cho tới lần mở app sau.
    """
    global _MUC_DA_LUU
    chuan = str(ten or "").strip().upper()
    if chuan not in _MUC_HOP_LE:
        raise ValueError(f"cấp độ nhật ký lạ: {ten!r} — chỉ nhận {', '.join(TEN_MUC)}")
    chuan = "WARNING" if chuan == "WARN" else chuan
    p = _file_muc()
    if p is None:
        raise ValueError("chưa biết thư mục cấu hình — không lưu được cấp độ nhật ký")
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps({"level": chuan}, ensure_ascii=False), encoding="utf-8")
    _MUC_DA_LUU = None
    with _KHOA:
        if _LOGGER is not None:
            _LOGGER.setLevel(muc_hien_tai())
    if thu_muc_log is not None:
        dat_nhat_ky(thu_muc_log)
    return chuan


def thu_muc_log(mac_dinh: "Path | None" = None) -> "Path | None":
    """
    `RETOUCH_LOG_DIR` thắng; không có thì dùng `mac_dinh` người gọi đưa (service đưa
    `_config_root()/logs`, tức CÙNG thư mục mà `serve.py::_thu_muc_log` chọn lúc boot).
    """
    ep = (os.environ.get(ENV_THU_MUC) or "").strip()
    if ep:
        return Path(ep)
    return mac_dinh


def dat_nhat_ky(thu_muc: "Path | None") -> "logging.Logger | None":
    """
    Dựng (một lần) logger `retouch` với MỘT `RotatingFileHandler`. Trả `None` khi không ghi được
    file — đường stdout vẫn chạy, vì log là đường phụ và nó KHÔNG BAO GIỜ được phép làm sập một
    lượt xuất ảnh (đĩa đầy, thư mục chỉ-đọc, ổ mạng rút giữa chừng).

    Dựng lại khi thư mục ĐỔI: `_config_root()` có thể lui về thư mục tạm sau vài dòng log đầu,
    và những dòng sau đó phải đi theo thư mục mới chứ không ở lại chỗ cũ.
    """
    global _LOGGER, _THU_MUC_DA_DUNG
    d = thu_muc_log(thu_muc)
    if d is None:
        return None
    with _KHOA:
        if _LOGGER is not None and _THU_MUC_DA_DUNG == d:
            _LOGGER.setLevel(muc_hien_tai())
            return _LOGGER
        try:
            d.mkdir(parents=True, exist_ok=True)
            lg = logging.getLogger(TEN_LOGGER)
            lg.setLevel(muc_hien_tai())
            # `propagate=False`: root logger có handler stderr mặc định ở vài môi trường, và
            # đổ thêm một bản ra stderr là mỗi dòng log hiện HAI lần trong `tauri dev`.
            lg.propagate = False
            for h in list(lg.handlers):
                lg.removeHandler(h)
                try:
                    h.close()
                except Exception:                              # noqa: BLE001
                    pass
            h = logging.handlers.RotatingFileHandler(
                d / TEN_FILE, maxBytes=TRAN_FILE_BYTES, backupCount=SO_BAN_LUU,
                encoding="utf-8", delay=True,
            )
            h.setFormatter(_KhuonFile(
                fmt="[%(asctime)s] %(levelname)s %(mod)s: %(message)s",
                datefmt="%Y-%m-%d %H:%M:%S",
            ))
            lg.addHandler(h)
            _LOGGER = lg
            _THU_MUC_DA_DUNG = d
            return lg
        except Exception:                                      # noqa: BLE001
            return None


def ghi(msg: str, *, muc: int = logging.INFO, nguon: str = "service",
        thu_muc: "Path | None" = None, loi: "BaseException | None" = None) -> None:
    """
    MỘT dòng log. In stdout theo khuôn cũ, ghi file theo khuôn có cấp độ.

    `loi` là ngoại lệ đang xử lý: traceback ĐẦY ĐỦ vào file, stdout chỉ nhận
    `LỖI: <msg> — <Kiểu>: <câu>`. Đây là chỗ chữa cái tệ nhất của bản cũ — `traceback.format_exc()`
    nối thẳng vào `msg`, nên 40 dòng traceback vào CẢ hai đường.

    Mọi lỗi của chính việc ghi bị nuốt: xem docstring `dat_nhat_ky`.
    """
    if muc < muc_hien_tai():
        return
    # CÂU CỦA NGOẠI LỆ CŨNG PHẢI QUA LƯỚI CHE — và nối TRƯỚC khi che, không phải sau. Bản đầu
    # che `msg` rồi mới nối `f" — {type}: {loi}"`, nên một `ValueError("không mở được
    # /Users/…/Khách/Cưới/IMG_9.CR2")` đi thẳng ra stdout nguyên đường dẫn. Bộ kiểm bắt được.
    day_du = msg if loi is None else f"{msg} — {type(loi).__name__}: {loi}"
    try:
        s = rut_gon_nhay_cam(msg)
        s_ra = rut_gon_nhay_cam(day_du)
    except Exception:                                          # noqa: BLE001
        s, s_ra = msg, day_du
    # ── stdout ─────────────────────────────────────────────────────────────────────────────
    # `print` bọc try (18/08): sau khi TIẾN TRÌNH CHA CHẾT, stdout là một ống VỠ — `print` ném
    # BrokenPipeError và giết luôn thread đang log. Nạn nhân đầu tiên là watchdog parent-watch:
    # nó đọc EOF, gọi log(), chết ngay tại đó, và engine 8-9 GB sống mồ côi ĐÚNG cái cách nó
    # được sinh ra để chống.
    dong_ra = f"{_TIEN_TO_STDOUT.get(muc, '')}{s_ra}"
    try:
        print(f"[{time.strftime('%H:%M:%S')}] {dong_ra}", flush=True)
    except OSError:
        pass
    # ── file ───────────────────────────────────────────────────────────────────────────────
    try:
        lg = dat_nhat_ky(thu_muc)
        if lg is None:
            return
        ten = nguon.split(".")[-1] if nguon else "engine"
        lg.getChild(ten).log(muc, s, exc_info=loi)
    except Exception:                                          # noqa: BLE001, S110
        pass


def bac_cau_logging(thu_muc_lay: "callable | None" = None) -> None:
    """
    Đổ `logging.warning(...)` của `retouch/*` về CÙNG `engine.log`.

    Pipeline KHÔNG được import server (tầng dưới không biết tầng trên), nên cầu bắc từ phía này:
    một Handler treo lên root logger gọi thẳng `ghi()`, hưởng nguyên khoá + xoay vòng + che ở
    đó. Thiếu cầu này thì dòng «metadata xuất hỏng — ghi file trơn» đi ra stderr và biến mất
    trên bản cài.

    Ngưỡng của cầu = WARNING khi chạy thường, = cấp độ đã đặt khi ai đó hạ xuống DEBUG. Để cầu
    ở DEBUG mặc định là mời cả PIL/urllib3 vào file: chúng nói hàng nghìn dòng mỗi lượt xuất.
    """
    nguong = min(logging.WARNING, muc_hien_tai())

    class _CauLog(logging.Handler):
        #: Dấu nhận diện qua THUỘC TÍNH chứ không qua `isinstance`: lớp định nghĩa trong thân
        #: hàm nên mỗi lần gọi là một lớp mới, `isinstance` không bắt được bản đã gắn từ trước.
        _retouch_cau = True

        def emit(self, record: logging.LogRecord) -> None:
            try:
                if record.name.startswith(TEN_LOGGER):
                    return                                     # tránh vòng: chính logger của ta
                ghi(record.getMessage(), muc=record.levelno, nguon=record.name,
                    thu_muc=thu_muc_lay() if thu_muc_lay else None)
            except Exception:                                  # noqa: BLE001, S110
                pass

    root = logging.getLogger()
    for h in list(root.handlers):
        if getattr(h, "_retouch_cau", False):
            root.removeHandler(h)
    root.addHandler(_CauLog(level=nguong))


def cac_file_log(thu_muc: "Path | None") -> "list[Path]":
    """`engine.log` + các bản xoay vòng, theo thứ tự mới→cũ. Cho bộ kiểm và cho gói «Gửi log»."""
    d = thu_muc_log(thu_muc)
    if d is None:
        return []
    ra = [d / TEN_FILE]
    ra += [d / f"{TEN_FILE}.{i}" for i in range(1, SO_BAN_LUU + 1)]
    return [p for p in ra if p.is_file()]
