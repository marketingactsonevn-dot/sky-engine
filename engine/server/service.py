"""
Retouch service — engine chạy dưới dạng dịch vụ HTTP.

=================================================================================================
CÙNG KHUNG VỚI FastCut::Engine, VÀ ĐÓ LÀ CHỦ ĐÍCH
=================================================================================================
FastCut đã có `server/serve.py` + `server/service.py` với `GET /health`, `GET|POST /jobs`,
SSE `/jobs/{id}/events`, chạy bằng `python -m server.serve --bind 127.0.0.1 --port 0`.
File này giữ nguyên khung đó để sau này hai app gộp làm một thì frontend chỉ cần đổi đường
dẫn endpoint, không phải viết lại tầng giao tiếp.

Khác biệt DUY NHẤT so với FastCut, và nó bắt buộc: FastCut đặt mục tiêu "chỉ dùng thư viện
chuẩn" vì nó chỉ cần gọi ffmpeg. Retouch phải có numpy/opencv/mediapipe trong tiến trình, nên
ràng buộc đó không giữ được. Mọi thứ còn lại giữ nguyên.

=================================================================================================
NĂM ĐƯỜNG DẪN, NĂM MỤC ĐÍCH KHÁC HẲN NHAU
=================================================================================================
    POST /preview   ẢNH PROXY, đồng bộ, trả JPEG.       ← UI gọi mỗi khi kéo slider
    POST /tile      MỘT Ô ở ĐỘ PHÂN GIẢI THẬT (1:1).    ← nút «100%» của khung xem
    POST /analyze   Đọc ảnh, đoán tham số.               ← nút "AI edit"
    POST /jobs      ẢNH GỐC, chạy nền, nhiều ảnh.       ← nút Export
    GET  /tuning    Bảng núm thuật toán tự mô tả.        ← Control Center render từ đây

`/tile` tách khỏi `/preview` vì cùng lý do `/preview` tách khỏi `/jobs`, chỉ ở nấc khác: một
khung proxy là ~20 ms và người dùng kéo slider liên tục; ô 1:1 ĐẦU TIÊN của một bộ tham số phải
dựng cả ảnh 44,8 MP qua ĐÚNG chuỗi của bản xuất — đo được **1,01× một lần bấm Export** — rồi mọi
ô sau đó rẻ hơn **447 lần** nhờ đệm. Nhét ô 1:1 vào `/preview` là mỗi cú kéo slider có thể ngẫu
nhiên tốn nguyên một lần xuất file, mà UI không có cách nào biết vì sao.

Tách `/preview` khỏi `/jobs` là quyết định quan trọng nhất ở đây. Kéo slider phải phản hồi
dưới 100ms trên ảnh 1600px; export chạy trên ảnh 45 MP và mất vài giây mỗi tấm. Nhét cả hai
vào một hàng đợi là hoặc preview bị kẹt sau export, hoặc export bị ngắt quãng bởi preview.

=================================================================================================
KHÔNG NHẬN LỆNH, CHỈ NHẬN TÀI LIỆU CÔNG VIỆC
=================================================================================================
Cùng nguyên tắc với Fast Cut: client gửi MỘT tài liệu JSON mô tả việc cần làm,
server tự quyết định thực thi thế nào. Không có endpoint nào nhận đường dẫn tuỳ ý kèm thao tác
tuỳ ý — như vậy dịch vụ chạy trên LAN không trở thành một shell từ xa.
"""

from __future__ import annotations

import base64
import concurrent.futures
import hashlib
import json
import logging
import math
import queue
import os
import signal
import shutil
import sys
import tempfile
import threading
import time
import traceback
import uuid
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable
from urllib.parse import parse_qs, unquote, urlparse

ROOT = Path(__file__).resolve().parent.parent

#: Nhớ kết quả `_config_root()` — phép thử-ghi chỉ chạy MỘT lần mỗi phiên.
_CONFIG_ROOT: "Path | None" = None
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

# Hai module dưới nạp Ở ĐẦU FILE vì chỉ dùng thư viện chuẩn (SH-08) — không kéo
# cv2/mediapipe/onnxruntime vào `GET /health` trên một máy chưa bootstrap.
# (04/09: `import library` từng đứng đây — thư viện ảnh AI đã GỠ theo lệnh Đại ca, cả
#  module `library.py` lẫn cụm route của nó; không dựng lại.)
# `quyen_tcc`: dịch PermissionError của macOS TCC thành câu chỉ đường.
# `nhatky`: cấp độ + xoay vòng + che dữ liệu khách cho `log()` — cũng thuần thư viện chuẩn.
from quyen_tcc import giai_thich_loi_quyen  # noqa: E402
from cors_policy import allowed_cors_origin, duoc_doi_du_lieu  # noqa: E402
import nhatky  # noqa: E402
# `lich_su_cau_hinh`: sổ JSONL chỉ-ghi-thêm của preset + tuning (HM-KT-19) — thuần thư viện chuẩn.
import lich_su_cau_hinh as lich_su  # noqa: E402
import so_lo_xuat  # noqa: E402 — sổ lô xuất bền (HM-KT-05), thuần stdlib + ghi_ben
import ap_luc_ram  # noqa: E402 — TAY-A12: bậc áp lực bộ nhớ của máy (đo, thuần stdlib)

API_VERSION = "1"
APP = "retouch-engine"
VERSION = "1.3.0"


# =================================================================================================
# NHẬT KÝ — ba hàm mỏng bọc `server/nhatky.py`
# =================================================================================================
#
# VÌ SAO CÒN BA HÀM Ở ĐÂY chứ không gọi thẳng `nhatky.ghi()` khắp file: `log(msg)` đang được
# gọi hơn ba chục chỗ trong file này và trong `phude`/`sdcpp`/worker export. Đổi chữ ký của nó
# là một lượt sửa hơn ba chục chỗ để đổi lấy đúng con số không lợi ích. Ba hàm dưới giữ nguyên
# `log()` cũ và thêm hai cửa (`log_warn` · `log_err`), nên chỗ nào ĐÁNG nói cấp độ thì nói, chỗ nào
# chưa đụng tới vẫn chạy y như trước. Chi tiết cấp DEBUG của `retouch/*` đi qua cầu `logging`.
#
# THƯ MỤC LOG đưa vào theo lượt gọi chứ không nhớ trong `nhatky`: `_config_root()` có thể LUI về
# thư mục tạm giữa phiên (đĩa đầy, thư mục chỉ-đọc), và nhật ký phải đi theo. `_config_root()`
# gọi NGOÀI mọi khoá — lần gọi đầu của nó tự `log()` («config ghi vào…»), tự khoá chết chính
# mình nếu ai đó bọc khoá quanh đây.


def _thu_muc_log() -> "Path | None":
    try:
        goc = _config_root()
        # CHỖ DUY NHẤT `nhatky` biết thư mục cấu hình (05/09). Đặt Ở ĐÂY chứ không gọi ngược từ
        # `nhatky.muc_hien_tai()` vào `_config_root()`: lần gọi đầu của hàm ấy tự `log()`, và một
        # lời gọi ngược là vòng đệ quy. Ở đây thì `_config_root()` đã xong TRƯỚC khi `ghi()` chạy
        # — Python tính đối số trước khi vào hàm — nên cấp độ đã lưu có hiệu lực ngay dòng đầu.
        nhatky.dat_thu_muc_cau_hinh(goc)
        return goc / "logs"
    except Exception:                                          # noqa: BLE001
        return None


def log(msg: str) -> None:
    """
    Một dòng INFO. In stdout ĐÚNG khuôn cũ (`[10:29:43] …`) và ghi vào `<config>/logs/engine.log`
    kèm cấp độ + tên module; xoay vòng 5 file × 2 MB; đường dẫn ảnh và khoá/token bị che ở nguồn.
    Xem `server/nhatky.py` cho cả ba lý do.
    """
    nhatky.ghi(msg, muc=logging.INFO, thu_muc=_thu_muc_log())


def log_warn(msg: str) -> None:
    """«Chạy tiếp được, nhưng không như ý» — rơi về nhánh dự phòng, bỏ qua một ảnh hỏng."""
    nhatky.ghi(msg, muc=logging.WARNING, thu_muc=_thu_muc_log())


def log_err(msg: str, loi: "BaseException | None" = None) -> None:
    """
    «Việc này KHÔNG làm được». Truyền `loi` thì traceback ĐẦY ĐỦ vào file còn stdout chỉ nhận
    một dòng gọn — thứ chữa được cái tật cũ: `traceback.format_exc()` nối thẳng vào `msg` nên
    40 dòng traceback vào CẢ hai đường và cuốn trôi những dòng quanh nó trong `tauri dev`.
    """
    nhatky.ghi(msg, muc=logging.ERROR, thu_muc=_thu_muc_log(), loi=loi)


# Cầu nối `logging.warning(...)` của retouch/* về CÙNG engine.log — xem `nhatky.bac_cau_logging`.
nhatky.bac_cau_logging(_thu_muc_log)


# =================================================================================================
# Hàng đợi công việc
# =================================================================================================



def is_hidden_name(name: str) -> bool:
    """
    Tên bắt đầu bằng `.` — gồm `._IMG_0001.JPG` (AppleDouble Finder sinh trên ổ exFAT/FAT/NAS),
    `.DS_Store`, `.Trashes`. File `._*` là 4 KB metadata mang ĐÚNG đuôi của ảnh thật, nên lọc theo
    đuôi không đủ: nó lọt vào dải phim thành ô đỏ «không đọc được» và dải phim hiện gấp đôi số
    ảnh (RT-04, 22/08).
    """
    return name.startswith(".")


def list_photos(
    root: Path, image_ext: set[str], depth: int = 0, limit: int = 2000,
) -> tuple[list[dict[str, Any]], int, bool]:
    """
    Liệt kê ảnh trong `root`, tối đa `depth` tầng thư mục con (0 = chỉ tầng ngoài).

    Trả (files, subdirs_tầng_ngoài, truncated). Thứ tự: ảnh tầng ngoài trước, rồi từng thư mục
    con theo tên — đúng thứ tự Finder bày, nên dải phim không xáo trộn so với thứ người dùng thấy.
    Không theo symlink thư mục (một link trỏ lên cha là vòng lặp vô tận), bỏ mọi tên ẩn. Vượt
    `limit` thì dừng và báo `truncated` — app nói cho người dùng biết lô đã bị cắt.

    Hàm THUẦN (không HTTP) để test gọi thẳng — xem tests/test_browse.py.
    """
    files: list[dict[str, Any]] = []
    subdirs = 0
    truncated = False

    def walk(d: Path, level: int) -> None:
        nonlocal subdirs, truncated
        if truncated:
            return
        dirs: list[Path] = []
        for f in sorted(d.iterdir()):
            if is_hidden_name(f.name):
                continue
            if f.is_file():
                if f.suffix.lower() in image_ext:
                    if len(files) >= limit:
                        truncated = True
                        return
                    files.append({"path": str(f), "name": f.name, "bytes": f.stat().st_size})
            elif f.is_dir() and not f.is_symlink():
                dirs.append(f)
        if level == 0:
            subdirs = len(dirs)
        if level < depth:
            for sub in dirs:
                walk(sub, level + 1)

    walk(root, 0)
    return files, subdirs, truncated


#: Trần số entry `outputs` trong MỘT phản hồi `GET /jobs/{id}` — xem `Job.public`. 50 là đủ
#: cho mọi thứ UI thật sự vẽ (danh sách file gần nhất, thư mục đích của file cuối) và giữ phản
#: hồi dưới ~10 KB kể cả lô 1 500 file.
_TRAN_OUTPUT = 50

#: Trần số kênh trong MỘT lô — cùng con số `pipeline._KENH_TOI_DA` và `TRAN_KENH_MOI_KHUON`
#: bên app. Ba bản chép tay của một con số là ba bản sẽ lệch; giữ chúng bằng cách để mỗi bên
#: nhắc tên hai bên kia ngay tại chỗ khai.
_KENH_TOI_DA = 8
#: Trần TỔNG SỐ FILE của một lô. 4 000 = 500 ảnh × 8 kênh; hơn nữa thì đó là một cú gõ nhầm,
#: và cái giá của việc đoán sai theo hướng «cho qua» là vài chục GB rác trên đĩa người dùng.
_TRAN_FILE_MOT_LO = 4000

#: Ba mức `exifOut` hợp lệ — CHÉP TAY từ `retouch.exif.MUC_EXIF` chứ không import: `service.py`
#: trả `/health` được kể cả khi `retouch/` chưa nạp nổi (thiếu model, thiếu wheel), và một
#: import ở tầng module là biến cửa kiểm-sớm này thành một cửa chết theo. Lệch hai bên thì bộ
#: kiểm `engine/tests/test_exif_out.py` đỏ — nó so đúng hai hằng này với nhau.
_EXIF_OUT_HOP_LE = ("copy", "sach", "strip")

#: Ba mức `lamNetXuat` hợp lệ (HM-RT-03) — CHÉP TAY từ `retouch.sharpen.MUC_NET_XUAT`, cùng lý do
#: và cùng cách canh với `_EXIF_OUT_HOP_LE` ngay trên: `engine/tests/test_net_xuat.py` cửa 8.
_NET_XUAT_HOP_LE = ("tat", "web", "in")


@dataclass

class Job:
    id: str
    photos: list[dict[str, Any]]
    settings: dict[str, Any]
    state: str = "queued"          # queued | running | done | failed | cancelled
    done: int = 0
    total: int = 0
    error: str | None = None
    outputs: list[dict[str, Any]] = field(default_factory=list)
    #: Ảnh bị BỎ QUA giữa lô — `{"name","path","error"}`, toàn chuỗi do `_render_batch` tự
    #: dựng bằng `str()` nên luôn tuần tự hoá được. Một ảnh hỏng không giết lô nữa (X3),
    #: nhưng người dùng phải NHÌN THẤY nó mất: danh sách này đi cả `public()` lẫn khung done.
    skipped: list[dict[str, Any]] = field(default_factory=list)
    cancel: threading.Event = field(default_factory=threading.Event)
    events: "queue.Queue[dict]" = field(default_factory=queue.Queue)
    #: `time.time()` lúc job về trạng thái cuối — `None` = còn queued/running. ĐỒNG HỒ TUỔI của
    #: job, và là thứ duy nhất `Jobs._don_rac` được phép dựa vào để buông dữ liệu (AUD-009).
    ket_thuc_luc: float | None = None
    #: SỔ LÔ XUẤT BỀN (HM-KT-05) — `so_lo_xuat.SoLo` khi app xin (`settings.soLo`), `None` ở mọi
    #: đường khác (gallery, album, tests, bench): hành vi cũ nguyên vẹn. Đóng + xoá sổ ở
    #: `_don_sau_lo_xuat` khi job về trạng thái cuối TRONG tiến trình; tiến trình chết thì sổ ở lại.
    so_lo: Any = None
    #: Tên trong-lô đã đánh số ở cửa `POST /jobs` (để sổ đóng băng ĐÚNG tên sẽ ghi) — `_render_batch`
    #: không đánh lại. Lô dựng tay (tests/bench) giữ `False` ⇒ đánh số ở đầu lô như trước.
    da_danh_so: bool = False

    def emit(self, kind: str, **data: Any) -> None:
        self.events.put({"type": kind, "jobId": self.id, "t": time.time(), **data})

    def buong_dau_vao(self) -> None:
        """
        Buông ĐẦU VÀO của một job đã kết thúc: `photos` và `settings` (AUD-009).

        VÌ SAO HAI TRƯỜNG NÀY BUÔNG ĐƯỢC NGAY, KHÔNG CẦN MỘT CÁI TRẦN NÀO
        ─────────────────────────────────────────────────────────────────
        Không route nào trả chúng về cho app: `public()` chỉ gửi
        `id/state/done/total/error/outputs/outputCount/skipped`, và `GET /jobs` gọi đúng
        `public()`. Người đọc `photos` duy nhất sau khi lô chạy xong là `_sweep_design`, chạy
        trong `finally` của `_run` **trước** chỗ gọi hàm này. `job.total` đã là một `int` từ
        `_run_one`, nên độ dài không mất theo.
        Tức đây không phải một chính sách giữ-bao-lâu; đây là buông thứ không ai còn đọc được.
        Đo 06/09 (30 lô × 200 ảnh × 5 kênh): riêng hai trường này là **7,2 MB**.
        """
        self.photos = []
        self.settings = {}

    def bo_khung_cu(self) -> int:
        """
        Vét sạch hàng khung SSE chưa ai đọc của một job ĐÃ KẾT THÚC. Trả số khung đã bỏ.

        `job.events` là `queue.Queue`: mỗi khung tới ĐÚNG MỘT người đọc. Bấm Xuất rồi chuyển
        sang tab khác (SSE đóng, không ai đọc nữa) là mọi khung `progress` của cả lô nằm lại
        trong RAM đến khi tắt app — đo 06/09: **6 060 khung ≈ 14,9 MB** cho 30 lô.

        AN TOÀN vì lưới đỡ (2) của `_events` đã có sẵn: một người đọc mở luồng lên mà hàng đợi
        im 15 giây trong khi job đã ở trạng thái cuối thì handler TỰ DỰNG khung `done` từ
        `job.state`. Người gọi phải chờ đủ `GIU_KHUNG_S` (xem `Jobs`) mới được vét, để một
        luồng SSE đang đọc dở không bị cướp mất khung `done` thật của nó.
        """
        bo = 0
        while True:
            try:
                self.events.get_nowait()
            except queue.Empty:
                return bo
            bo += 1

    def public(self, full: bool = False) -> dict[str, Any]:
        """
        Ảnh chụp job cho `GET /jobs/{id}` và cho phản hồi 202.

        TRẦN ENTRY (P2-A, 23/08). `ExportDialog` đối chiếu MỖI GIÂY, song song cả khi SSE còn
        sống (`RECONCILE_MS`). Với khuôn 5 kênh, lô 300 ảnh là 1 500 entry × ~200 B ≈ 300 KB
        MỖI GIÂY suốt nửa tiếng — 500 MB đi qua localhost để nói một con số đã biết.

        Nên: `outputCount` LUÔN có (rẻ, và là con số app cần để in «file 432/1500»), còn danh
        sách bị cắt còn `_TRAN_OUTPUT` entry CUỐI **chỉ khi lô CÓ KÊNH** và dài hơn trần. Lô
        một kênh KHÔNG BAO GIỜ bị cắt dù 300 ảnh — `useStore` đếm `outputs.length` để in «đã
        xuất N ảnh», cắt nó là đổi hành vi của đường đang chạy hôm nay.
        `?full=1` trả đủ — app hỏi một lần lúc job về trạng thái cuối, khi không còn ai poll.
        """
        outs = self.outputs
        # CHỈ CẮT LÔ CÓ KÊNH. Một lô 300 ảnh MỘT kênh cũng có 300 entry, và cắt nó là đổi hành
        # vi của đường đang chạy hôm nay: `useStore` đọc `outputs.length` để in «đã xuất N ảnh»
        # — toast sẽ nói «đã xuất 50 ảnh» cho một lô 300. Danh sách chỉ phình tới mức đáng cắt
        # khi một ảnh sinh nhiều file, và điều đó chỉ xảy ra với `settings.kenh`.
        cat = (not full) and bool(self.settings.get("kenh")) and len(outs) > _TRAN_OUTPUT
        return {"id": self.id, "state": self.state, "done": self.done, "total": self.total,
                "error": self.error,
                "outputs": outs[-_TRAN_OUTPUT:] if cat else outs,
                "outputCount": len(outs),
                **({"outputsTruncated": True} if cat else {}),
                "skipped": self.skipped}


class Jobs:
    """
    Hàng đợi công việc. `runner(job)` là thân việc; số luồng do người dựng hàng đợi chọn.

    ================================================================================================
    VÌ SAO HÀNG ĐỢI RETOUCH LÀ MỘT LUỒNG
    ================================================================================================
    Xử lý một ảnh 45 MP preset nặng ĐO THẬT 22/08 (EN-02, không phải «~1 GB» như bản cũ ghi):
    tracemalloc đỉnh 4,8 GB lớp trung gian, RSS đỉnh ~7,5 GB (có mmapalloc; 10,4 GB trước đó),
    ảnh cận mặt 13–17 GB. Chạy hai ảnh song song là gấp đôi ngần ấy — máy 16 GB swap ngay, và
    lúc đó hai luồng CHẬM HƠN một luồng. Song song hoá đúng chỗ là BÊN TRONG một ảnh
    (numpy/OpenCV đã tự đa luồng), không phải giữa các ảnh. Yêu cầu thật cho 45 MP: 16 GB tối
    thiểu, 32 GB thoải mái (tài liệu người dùng «8 GB chạy được» cần sửa — releases/README).

    ================================================================================================
    VÌ SAO `Jobs` NHẬN `runner` VÀ `keep`
    ================================================================================================
    `runner` là thân job (`_render_batch`): lớp hàng đợi không biết gì về `retouch.pipeline`. `keep`
    = trần số job ĐÃ KẾT THÚC còn giữ (200 gần nhất) — `_jobs` không tự dọn thì `GET /jobs` phình
    dần theo phiên làm việc; chỉ vứt job đã kết thúc.

    ================================================================================================
    VÒNG ĐỜI CỦA MỘT JOB ĐÃ KẾT THÚC (AUD-009, 06/09) — BA MỐC, MỖI MỐC MỘT LÝ DO ĐO ĐƯỢC
    ================================================================================================
    Giả định cũ nằm ngay trong dòng `keep: int = 0` ở trên: «xong một lô là người dùng đóng
    app». Không có gì trong UI bảo đảm điều đó — một buổi cưới là hàng chục lượt xuất trong
    cùng một phiên. ĐO 06/09 (bàn đo nháp `do-job-ram.py`, không còn trong kho; vòng đời canh ở
    `engine/tests/test_job_vong_doi.py`), 30 lô × 200 ảnh × 5 kênh, không có subscriber SSE:
    registry giữ **21,5 MB**, RSS **+31,2 MB**, và đường tăng là ĐƯỜNG THẲNG — không có mốc nào
    nó dừng lại.

    Nên ba mốc dưới đây, và không mốc nào là một con số bốc ra:

    1. NGAY KHI KẾT THÚC — buông `photos`/`settings` (`Job.buong_dau_vao`). Không phải một cái
       trần: hai trường ấy không có đường nào ra tới app sau khi lô chạy xong.
    2. `GIU_KHUNG_S` — vét hàng khung SSE chưa ai đọc (`Job.bo_khung_cu`). Con số 60 s đến từ
       chính `_events`: nó chờ mỗi khung `timeout=15` rồi TỰ DỰNG khung `done` từ `job.state`.
       Bốn lần cửa sổ ấy là đủ rộng để một luồng đang đọc dở không bao giờ bị cướp khung, và
       sau đó thì khung tiến độ của một lô đã xong không còn ai đọc.
    3. `GIU_JOB_S` — bỏ hẳn job khỏi sổ. Cửa sổ đọc THẬT của app: nó hỏi `?full=1` đúng MỘT
       lần ngay lúc job về trạng thái cuối (`ExportDialog` → `syncJob(id, true)`,
       `galleryXuat` → `getJob(id, true)`) rồi `stopPolling`; vòng canh chừng bỏ cuộc sau
       `POLL_MISS_LIMIT` = 5 giây. Người đọc muộn duy nhất còn lại là cú bấm Huỷ trên một lô
       đã xong, và đường ấy ĐÃ xử lý 404 thành một trạng thái cuối hợp lệ
       (`useStore.cancelJob`: «engine đã khởi động lại»). 30 phút là hơn hai bậc độ lớn so với
       cửa sổ ấy — rộng tới mức không cần cãi, mà vẫn là một trần.

    KHÔNG job nào đang `queued`/`running` bị đụng tới ở bất kỳ mốc nào.
    """

    #: Xem khối VÌ SAO ở trên. Cả hai đo bằng giây kể từ lúc job về trạng thái cuối.
    GIU_KHUNG_S = 60.0
    GIU_JOB_S = 30 * 60.0

    def __init__(self, runner: Any, *, workers: int = 1, name: str = "worker",
                 sweep: Any = None, keep: int = 0, giu_giay: float = 0.0) -> None:
        self._jobs: dict[str, Job] = {}
        self._q: "queue.Queue[Job]" = queue.Queue()
        self._lock = threading.Lock()
        self._runner = runner
        self._sweep = sweep
        self._keep = int(keep)
        #: `0` = không có trần tuổi (giữ hành vi cũ cho hàng đợi nào không khai).
        self._giu_giay = float(giu_giay)
        self._workers = [
            threading.Thread(target=self._run, daemon=True, name=f"{name}-{i}")
            for i in range(max(1, int(workers)))
        ]
        for w in self._workers:
            w.start()

    def add(self, job: Job) -> None:
        with self._lock:
            self._jobs[job.id] = job
            self._don_rac()
            self._trim()
        self._q.put(job)

    def _don_rac(self) -> None:
        """
        Buông dần dữ liệu của các job ĐÃ KẾT THÚC theo tuổi. Người gọi đang giữ `_lock`.

        KHÔNG CÓ LUỒNG DỌN RIÊNG, và đó là chủ ý: một luồng nữa trong tiến trình engine là một
        thứ nữa phải bảo đảm không chết (xem lời hứa ở `_run`). Hàm này đi nhờ ba lối vào đã có
        — `add`, `get`, `all` — và cả ba đều rẻ: sổ job của một phiên dài là vài chục mục.
        Hệ quả phải nói thẳng: xuất đúng MỘT lô rồi để app đứng im cả ngày thì lô ấy vẫn nằm
        trong RAM (~0,7 MB cho một lô 200 ảnh × 5 kênh). Cái đáng chặn là đường TĂNG THEO SỐ
        LÔ, và mọi lô thứ hai trở đi đều đi qua `add`.
        """
        if self._giu_giay <= 0:
            return
        gio = time.time()
        for jid, j in list(self._jobs.items()):
            if j.ket_thuc_luc is None:
                continue                       # đang chạy / đang xếp hàng — không đụng
            tuoi = gio - j.ket_thuc_luc
            if tuoi >= self._giu_giay:
                self._jobs.pop(jid, None)
                continue
            if tuoi >= self.GIU_KHUNG_S:
                bo = j.bo_khung_cu()
                if bo:
                    log(f"job {jid}: bỏ {bo} khung tiến độ không ai đọc "
                        f"(job đã kết thúc {tuoi:.0f} s)")

    def _trim(self) -> None:
        """Vứt job ĐÃ KẾT THÚC cũ nhất khi vượt trần. Người gọi đang giữ `_lock`."""
        if self._keep <= 0 or len(self._jobs) <= self._keep:
            return
        for jid in [k for k, j in self._jobs.items()
                    if j.state in ("done", "failed", "cancelled")]:
            if len(self._jobs) <= self._keep:
                break
            self._jobs.pop(jid, None)

    def get(self, jid: str) -> Job | None:
        with self._lock:
            self._don_rac()
            return self._jobs.get(jid)

    def all(self) -> list[dict[str, Any]]:
        with self._lock:
            self._don_rac()
            return [j.public() for j in self._jobs.values()]

    def cancel(self, jid: str) -> bool:
        j = self.get(jid)
        if not j or j.state in ("done", "failed", "cancelled"):
            return False
        j.cancel.set()
        return True

    def _run(self) -> None:
        """
        Vòng đời của LUỒNG WORKER — và nó KHÔNG ĐƯỢC PHÉP CHẾT.

        ================================================================================================
        LỖI ĐẠI CA BẮT 03/08 TỐI: «xuất xong rồi mà vẫn báo EXPORTING, không bấm Huỷ được, không
        xuất ảnh khác được» — đo lại được nguyên văn
        ================================================================================================
        Bản cũ viết thẳng một mạch: thân job trong `try/except/finally`, rồi NGAY SAU đó, NGOÀI mọi
        lớp bảo vệ, hai dòng `self._sweep_design(job)` và `job.emit("done", …)`. Ai cũng đọc hai dòng
        ấy là «không thể hỏng». Chúng hỏng được:

            OSError: [Errno 30] Read-only file system: '/Volumes/…/engine/config/design'
                  ← `_sweep_design` → `_design_dir()` → `mkdir` trong bundle chỉ-đọc

        Đo trong tiến trình (giả lập `_design_dir()` ném OSError, một job collage một mục):

            job1  state='done'  done=1/1  khung phát ra=['start','progress','progress']  worker sống=False
            job1  DELETE /jobs → cancelled=False
            job2  state='queued' done=0/0  khung phát ra=[]                              worker sống=False

        Ba dòng đó LÀ ba câu của Đại ca, theo đúng thứ tự:
          · `state='done'`, file đã ra đĩa, nhưng khung `done` KHÔNG BAO GIỜ được phát ⇒ UI kẹt EXPORTING;
          · `cancel()` thấy job đã ở trạng thái cuối nên trả `False` ⇒ nút Huỷ là nút chết;
          · luồng worker đã chết ⇒ mọi job sau nằm mãi ở `queued` ⇒ không xuất được ảnh nào nữa,
            cho tới khi tắt hẳn app.

        Nguyên nhân trực tiếp (bundle chỉ-đọc) đã được chữa ở `_config_root()`. Nhưng CẤU TRÚC mới là
        thứ biến một lỗi ghi đĩa thành hỏng-vĩnh-viễn-toàn-hàng-đợi, nên nó được chữa ở đây:

          1. thân job nằm trong `_run_one`, và MỌI thứ thoát ra khỏi nó đều bị bắt tại đây —
             kể cả `BaseException` — luồng worker không có đường nào chết;
          2. `_sweep_design` và `emit("done")` nằm trong `finally`, mỗi cái một lớp bọc riêng:
             dọn rác hỏng không được phép nuốt tin báo xong;
          3. `done` là lời hứa VÔ ĐIỀU KIỆN. Job vào đây kiểu gì thì UI cũng nhận đúng một khung
             kết thúc — đó là điều kiện để phía app có thể coi «không có done» là không thể xảy ra.
        """
        while True:
            job = self._q.get()
            try:
                self._run_one(job)
            except BaseException as exc:                   # noqa: BLE001
                # KHÔNG ghi đè một trạng thái đã kết thúc ĐÚNG: 40 file đã nằm trên đĩa thì một lỗi
                # ở khâu sau không được phép biến lô ấy thành "failed" trên màn hình.
                if job.state not in ("done", "cancelled"):
                    job.state = "failed"
                    job.error = f"{type(exc).__name__}: {exc}"
                log(f"job {job.id}: thân job ném ra ngoài mọi lớp bắt — "
                    f"{type(exc).__name__}: {exc}\n{traceback.format_exc()}")
            finally:
                # Trước `emit` (đĩa sạch xong thì UI mới được báo xong), và tự nuốt lỗi của chính
                # nó: xem `_sweep_design`. Lớp bọc thứ hai ở đây là để một ngày nào đó ai sửa hàm
                # kia bỏ mất lớp bọc trong thì hàng đợi vẫn không chết theo.
                try:
                    if self._sweep is not None:
                        self._sweep(job)
                except Exception as exc:                   # noqa: BLE001
                    log(f"job {job.id}: dọn rác sau job hỏng (bỏ qua) — "
                        f"{type(exc).__name__}: {exc}")
                try:
                    # `skipped` đi kèm khung done: app chỉ chờ MỘT khung kết thúc, danh sách
                    # ảnh bị bỏ qua phải nằm trong chính khung đó chứ không bắt app hỏi thêm.
                    job.emit("done", state=job.state, error=job.error, skipped=job.skipped)
                except Exception as exc:                   # noqa: BLE001
                    # `queue.put` không giới hạn kích thước nên gần như không thể tới đây; nếu tới
                    # thì `_events` vẫn còn lưới đỡ riêng (dựng khung `done` từ `job.state`).
                    log(f"job {job.id}: không phát nổi khung done — {type(exc).__name__}: {exc}")
                # ĐÓNG SỔ TUỔI + BUÔNG ĐẦU VÀO (AUD-009). Đứng CUỐI CÙNG và trong lớp bọc riêng:
                # `_sweep_design` ở trên còn đọc `job.photos`, và khung `done` phải ra trước —
                # dọn RAM không bao giờ được phép đứng trước một lời hứa với UI.
                try:
                    job.ket_thuc_luc = time.time()
                    job.buong_dau_vao()
                except Exception as exc:                   # noqa: BLE001
                    log(f"job {job.id}: buông đầu vào sau job hỏng (bỏ qua) — "
                        f"{type(exc).__name__}: {exc}")

    def _run_one(self, job: Job) -> None:
        """
        Vỏ chung của MỘT job: đổi trạng thái, phát khung `start`, rồi giao cho `runner`.

        Không phát khung `done` — đó là việc của `finally` trong `_run`, và giữ nó ở đó là điều
        kiện để lời hứa "job vào đây kiểu gì UI cũng nhận đúng một khung kết thúc" còn đúng với
        cả hai hàng đợi.

        `runner` tự đặt `job.state` cuối. Vỏ này chỉ đỡ ca `runner` ném ra ngoài.
        """
        if job.cancel.is_set():
            job.state = "cancelled"
            return
        job.state = "running"
        job.total = len(job.photos)
        job.emit("start", total=job.total)
        self._runner(job)

    @staticmethod
    def _sweep_design(job: Job) -> None:
        """
        Xoá các lớp design của job vừa xong — kể cả khi job HỎNG hay bị HUỶ.

        Chạy trước `emit("done")` để lúc UI biết job xong thì đĩa đã sạch. Chỉ xoá file nằm
        đúng trong `_design_dir()` (đã kiểm lại lần hai ở đây, không tin đường dẫn trong job)
        và nuốt mọi lỗi: dọn rác thất bại không được phép biến một lô xuất THÀNH CÔNG thành
        một job "failed" — người dùng đã có đủ 40 file trên đĩa rồi.

        DÒNG `root = …` NẰM TRONG TRY, KHÔNG PHẢI NGOÀI. Đó là dòng đã giết luồng worker ngày
        03/08 (`_design_dir()` → `mkdir` trong bundle chỉ-đọc → OSError), và nó nằm ngoài mọi
        lớp bắt lỗi vì trông như một phép nối chuỗi. Không tính được thư mục design thì đơn giản
        là KHÔNG CÓ GÌ ĐỂ DỌN — im lặng rút lui, đừng kéo cả hàng đợi xuống theo.
        """
        try:
            root = _design_dir().resolve()
        except Exception as exc:                           # noqa: BLE001
            log(f"job {job.id}: không mở được thư mục design để dọn — "
                f"{type(exc).__name__}: {exc}")
            return
        # MỘT LỚP CÓ THỂ ĐƯỢC NHIỀU ẢNH DÙNG CHUNG (P2-A): watermark là của KÊNH, nên app gửi
        # đúng MỘT `DesignLayerRef` cho cả 300 ảnh của một kênh. Xoá theo đường dẫn qua `set`
        # để không unlink một file hai trăm lần — và `unlink` lần thứ hai ném FileNotFound,
        # thứ mà khối `except` dưới nuốt nhưng vẫn tốn một syscall mỗi ảnh.
        duong: set[str] = set()
        for ph in job.photos:
            hop = [ph.get("design")]
            theo_kenh = ph.get("designTheoKenh")
            if isinstance(theo_kenh, dict):
                hop.extend(theo_kenh.values())
            for d in hop:
                if not isinstance(d, dict):
                    continue
                duong.update(str(x) for x in
                             (d.get("bands") or ([d["path"]] if d.get("path") else [])))
        for pth in duong:
            try:
                f = Path(pth).resolve()
                if f.parent == root and f.is_file():
                    f.unlink()
            except Exception:                              # noqa: BLE001, S110
                pass


#: Trần chờ luồng ủ decode (X4). 20 s là hơn 10 lần một decode 45 MP bình thường (~1,8 s) —
#: quá mức này là ổ đang nghẽn thật (ổ mạng rớt, đĩa ngoài ngủ), và một `join()` không trần
#: ở đó là worker «bất tử» bị treo vĩnh viễn theo: job kẹt RUNNING, mọi job sau kẹt queued —
#: đúng triệu chứng «kẹt EXPORTING» mà `Jobs._run` đã thề không tái diễn.
WARM_JOIN_S = 20.0


def _ten_hien_thi(ph: dict[str, Any]) -> str:
    """Tên MỘT mục của lô đúng như người dùng đang thấy nó — cho danh sách `skipped`."""
    out = str(ph.get("outName") or "").strip()
    if ph.get("collage"):
        return out or "collage"
    if ph.get("canvas"):
        c = ph.get("canvas") or {}
        return out or f"canvas {c.get('w')}×{c.get('h')}"
    p = str(ph.get("path") or "").strip()
    return Path(p).name if p else (out or "ảnh không tên")


def _danh_so_trong_lo(photos: list[dict[str, Any]], settings: dict[str, Any]) -> None:
    """
    Đánh số bản trùng TRONG một lô, sửa `photos` tại chỗ — thân nguyên văn của đầu
    `_render_batch` (xem khối «HAI MỤC CÙNG TÊN» ở đó), tách ra ở HM-KT-05 để `POST /jobs`
    chạy nó TRƯỚC khi ghi sổ lô: sổ đóng băng phải mang đúng tên sẽ ghi, và lượt chạy tiếp một
    phần của lô không được đánh số lại (ảnh «IMG_0001 (2)» còn lại một mình sẽ thành «IMG_0001»).
    """
    _da_dat: dict[str, int] = {}
    _suffix = str(settings.get("suffix", "_retouched"))
    for ph in photos:
        if ph.get("collage") or ph.get("canvas"):
            goc = (str(ph.get("outName") or "").strip()
                   or ("collage" if ph.get("collage") else "canvas"))
        else:
            duong = str(ph.get("path") or "").strip()
            goc = (str(ph.get("outName") or "").strip()
                   or (f"{Path(duong).stem}{_suffix}" if duong else ""))
            if not goc:
                continue
        lan = _da_dat.get(goc, 0)
        _da_dat[goc] = lan + 1
        if lan:
            # « (2)» kiểu Finder — CÙNG chính sách với `_dat_cho_xuat` (đếm bản trùng
            # trên đĩa): trước 27/08 trong-lô đếm «ANH 2» còn trên-đĩa đếm «ANH (2)»,
            # một buổi hai thẻ nhớ trùng IMG_0001 ra hai kiểu tên trong cùng thư mục.
            ph["outName"] = f"{goc} ({lan + 1})"
        elif not str(ph.get("outName") or "").strip() and (
                ph.get("collage") or ph.get("canvas")):
            # Ảnh file KHÔNG trùng thì giữ nguyên đường đặt tên cũ (stem+suffix tự
            # tính lúc ghi) — chỉ mục không-path mới cần outName để có tên mà gọi.
            ph["outName"] = goc


def _render_batch(job: Job) -> None:
    """
    Thân job XUẤT ẢNH — nguyên văn `Jobs._run_one` của bản trước, chỉ đổi chỗ đứng.

    Tách ra thành một hàm cấp module để `Jobs` thôi biết gì về `retouch.pipeline`.

    MỘT ẢNH HỎNG KHÔNG GIẾT LÔ (X3, 07/08): `try/except` nằm TRONG vòng ảnh — lô 40 ảnh chết ở ảnh 27 là 26 file đã nằm trên đĩa mà màn hình báo «failed», còn 13
    ảnh sau mất trắng thời gian chờ. Ảnh hỏng đi vào `job.skipped` rồi lô chạy tiếp; `done`
    chỉ đếm ảnh THÀNH CÔNG. Cờ huỷ giữa hai ảnh và lời hứa done vô điều kiện của worker
    (`Jobs._run`) giữ nguyên từng chữ.
    """
    warm_th: threading.Thread | None = None
    #: Đã một lần quá trần chờ ủ ⇒ ổ đang nghẽn — thôi ủ cho phần còn lại của lô. Ủ tiếp là
    #: mỗi ảnh chất thêm một luồng kẹt I/O lên cùng cái ổ đang không trả lời.
    warm_hong = False
    try:
        from retouch import ramtran                                      # thuần stdlib
        from retouch.pipeline import Cancelled, render_file, warm_load   # nạp trễ
        from retouch.pipeline import nghe_giu_cho                        # HM-KT-05
        # HAI MỤC CÙNG TÊN TRONG MỘT LÔ GHI ĐÈ NHAU (phản biện 07/08, mở rộng cùng ngày):
        # từ khi mặc định xuất là MỘT thư mục chung (~/Desktop — lệnh 07/08), không chỉ
        # canvas/collage mà cả ẢNH FILE trùng tên khác thư mục nguồn (hai thẻ nhớ cùng buổi
        # chụp đều có IMG_0001) cũng đổ về cùng một cái tên — tấm sau nuốt tấm trước, còn
        # outputs[] kê hai entry cùng path nên UI vẫn tưởng đủ. Đánh số bản trùng NGAY TẠI
        # CỬA theo đúng cái STEM sẽ thành tên file (outName, hay stem+suffix với ảnh file).
        # KHOÁ LÀ TÊN, MỘT LẦN CHO MỖI ẢNH — kể cả lô nhiều kênh (P2-A). Mọi kênh của một job
        # dùng CHUNG bộ thư mục con, nên hai ảnh trùng tên đụng nhau ở MỌI kênh và phải được
        # đánh số GIỐNG NHAU ở mọi kênh: đánh số theo từng file (ảnh × kênh) sẽ cho «IMG_0001»
        # ở Web nhưng «IMG_0001 2» ở Facebook — cùng một tấm ảnh mang hai tên. Cú đụng còn lại
        # là hai KÊNH cùng đổ vào một thư mục với cùng định dạng; nó nằm trong một ảnh nên
        # `pipeline._ghi_theo_kenh` xử bằng khoá (thư mục, tên) ở đúng chỗ biết cả hai.
        if not job.da_danh_so:
            _danh_so_trong_lo(job.photos, job.settings)
        # ── TICK TRONG TỪNG ẢNH (07/08 — «thanh tiến trình nhìn fake») ──────────────────
        # Trước đây tín hiệu duy nhất là start/done per-ảnh: một ảnh 10-30 s là thanh đứng
        # im rồi nhảy vèo 0→100. Nay `render_file` nhận cb và bắn mốc thô (hợp đồng ở
        # `pipeline._bao`); ở đây chỉ chuyển tiếp thành khung SSE `phase="tick"`.
        #
        # THROTTLE ≤ 4 khung/giây, giữ nhịp CHUNG cho cả lô (một hộp mutable vì closure
        # dựng lại mỗi ảnh): mốc là do pipeline bắn dồn thế nào tuỳ preset, còn SSE không
        # được thành vòi xả — app render mỗi khung một lượt DOM. Mốc 1.0 LUÔN đi qua:
        # nó là khung «ảnh này xong phần việc» duy nhất, nuốt nó là thanh không bao giờ
        # chạm đích trước khung done. GET /jobs/{id} cố ý KHÔNG mang frac — poll 1 s đã
        # thấy `done` tăng; SSE là đường chính của tiến trình mịn.
        nhip = [0.0]
        # ═════════════════════════════════════════════════════════════════════════════════
        # BAO NHIÊU ẢNH CHẠY CÙNG LÚC — C09, đo lại 12/09
        # ═════════════════════════════════════════════════════════════════════════════════
        # PHÁT HIỆN C09 ĐỀ NGHỊ SAI CHỖ, và phải nói thẳng ra đây để không ai vá lại lần nữa:
        # nó đòi nâng `workers` của `JOBS`. `Jobs(workers=N)` cho N **JOB** chạy cùng lúc; nó
        # KHÔNG đụng tới một job. Mà kịch bản nó vẽ ra («Boss xuất một buổi cưới 500 ảnh») là
        # ĐÚNG MỘT job, chạy trong ĐÚNG vòng `for` này. Nút thắt nằm ở đây, không nằm ở đó.
        #
        # ĐO ① (`bench/do_xuat_song_song.py` — gọi thẳng `pipeline.render_file`, KHÔNG có ủ
        # decode; 3 ảnh 44,76 MP thật, cùng preset, máy 18 lõi):
        #     nối tiếp          32,55 s · footprint đỉnh 8 244 MB
        #     3 LUỒNG           15,54 s · footprint đỉnh 9 909 MB   = 2,09×
        #     3 TIẾN TRÌNH      18,39 s · footprint đỉnh 4 003 MB   = 1,77×  (mỗi tiến trình
        #                                                             trả lại tiền nạp model)
        # Tức GIL KHÔNG phải nút thắt: phần nặng (cv2/numpy/ONNX/mediapipe) nhả GIL, nên LUỒNG
        # ăn được — và ăn nhiều hơn tiến trình, vì model nạp một lần và RAM chỉ +0,8 GB mỗi
        # suất thay vì +4 GB. Đó là lý do chỗ này là một pool LUỒNG chứ không phải tiến trình.
        #
        # ĐO ② — CON SỐ ĐỂ HỨA VỚI BOSS, vì nó đo ĐƯỜNG NÀY chứ không đo một vòng trần
        # (`bench/do_job_song_song.py` gọi chính `_render_batch`, 4 ảnh 44,76 MP, hai lượt):
        #     1 suất   49,45 / 49,89 s · footprint đỉnh 9 220 / 9 669 MB   ← đường cũ, CÓ ủ decode
        #     2 suất   36,36 s          · 9 729 MB                          = 1,36×
        #     3 suất   33,24 / 33,63 s · 9 784 / 9 987 MB                   = 1,48–1,49×
        # Thấp hơn 2,09× của ĐO ① vì mốc ở đây đã có `warm_load` chồng lấn sẵn — so với một
        # vòng trần là tự khen mình. Và vì sao không cao hơn: `getrusage` quanh chính lô cho
        # thấy MỘT suất đã ăn 5,38 nhân trung bình (258,14 s CPU / 47,96 s lô) vì một lượt
        # render vốn đã đa luồng (`core.POOL` + OpenCV), ba suất mới lên 7,19 nhân (240,46 s
        # CPU / 33,43 s lô — tổng CPU còn GIẢM, không công nào bị đốt phí). Lời khai gốc của
        # C09 «máy 18 lõi nằm không 4/5 thời gian» là SAI: máy đã bận sẵn gần một phần ba.
        #
        # RAM LÀ CÁI GIÁ THẬT, nên số suất đi theo RAM MÁY (`ramtran.so_luong_xuat_song_song`):
        # máy ≤ 16 GiB giữ ĐÚNG 1 — không đổi một byte hành vi, vì nền 8,2 GB cho một ảnh
        # 45 MP đã sát trần của máy đó (WS-RETOUCH: «máy 16 GB vẫn sát trần với ảnh 45 MP»).
        #
        # HAI LỜI HỨA PHẢI GIỮ NGUYÊN khi mở nhiều suất, và cả hai đã có chỗ đứng:
        #   · TÊN FILE không đè nhau — `pipeline._dat_cho_xuat` đặt chỗ bằng `O_CREAT|O_EXCL`,
        #     nguyên tử ở tầng hệ tệp (chống cả hai TIẾN TRÌNH), nên nhiều luồng không thêm
        #     một cửa nào. Phép đánh số trong-lô ở trên chạy TRƯỚC vòng này, một luồng.
        #   · BẤM DỪNG LÀ DỪNG CẢ LÔ — `job.cancel` được đọc ở đầu mỗi ảnh VÀ trong `_tick`
        #     của từng luồng, nên ảnh đang chạy dừng ở ranh giới bước kế còn ảnh đang xếp
        #     hàng thoát ngay khi tới lượt. Đây đúng chỗ `huyQuetMat` đã trả giá: không được
        #     để «bấm Dừng mà vẫn ra file».
        # THỨ ĐỔI THẬT: tiến độ thôi là «tuần tự» mà thành «đếm xong bao nhiêu» — `job.done`
        # và `job.outputs` lớn dần theo thứ tự ẢNH XONG, không theo thứ tự ảnh trong lô. Chỉ
        # số `index` trong mỗi khung SSE vẫn là chỉ số THẬT của ảnh, nên app gắn đúng hàng.
        songsong = max(1, min(ramtran.so_luong_xuat_song_song_hieu_luc(), len(job.photos)))
        # TAY-A12 (26/09): máy đang áp lực bộ nhớ (đo, `server/ap_luc_ram.py`) ⇒ MỘT suất — mỗi suất thêm ~0,8 GB trên
        # nền 8,2 GB của một ảnh 45 MP (số đo ở `ramtran`). Chốt lúc mở lô: đổi giữa lô thì lô sau mới theo.
        if ap_luc_ram.muc() > 0:
            songsong = 1

        #: Khoá SỔ CỦA LÔ. Chỉ ôm ba trường đếm/gom (`done`, `outputs`, `skipped`) — KHÔNG ôm
        #: lượt render (ôm là hết song song) và KHÔNG ôm `emit` (hàng SSE có khoá riêng).
        #: `job.done += 1` không nguyên tử: hai luồng đọc cùng một số rồi cùng ghi số kế là
        #: một ảnh biến mất khỏi thanh tiến trình mà không ai biết.
        so_khoa = threading.Lock()

        def _chot_ket_qua() -> None:
            # Có ít nhất MỘT file ra đĩa là lô «done» (kèm skipped để UI kể nốt phần
            # thiếu); cả lô trắng tay mới là «failed» — người dùng cần một chữ, không
            # phải một phép đếm.
            if job.outputs:
                job.state = "done"
            else:
                job.state = "failed"
                dau = job.skipped[0]["error"] if job.skipped else "không có ảnh nào để xuất"
                job.error = (f"Cả {len(job.skipped)} ảnh đều lỗi — ảnh đầu: {dau}"
                             if len(job.skipped) > 1 else dau)

        def _lam_mot_anh(i: int, ph: dict) -> str:
            """
            MỘT ảnh, trọn vẹn: emit start → (ủ decode) → render → gom kết quả.

            Trả `"xong"` · `"bo"` (ảnh hỏng, lô chạy tiếp) · `"huy"` (người dùng bấm Dừng).
            MỘT thân duy nhất cho cả hai đường (một suất và nhiều suất) — hai bản sao của bốn
            lời hứa trên là hai bản sẽ lệch nhau vào ngày ai đó chỉ sửa một.
            """
            nonlocal warm_th, warm_hong
            if job.cancel.is_set():
                return "huy"
            job.emit("progress", index=i, path=ph.get("path"), phase="start")
            # Ủ DECODE ẢNH KẾ trong lúc ảnh này chạy (03/08 — «export nhanh hơn»).
            # Decode 45 MP ~1,8 s và chỉ ăn MỘT nhân libjpeg, còn `apply()` bận các
            # nhân khác — chồng lấn nhặt lại gần trọn 1,8 s/ảnh (đường «Nhanh»
            # 3,2 s/ảnh thì là quá nửa). CHỈ KHI CHẠY MỘT SUẤT: mở nhiều suất thì ảnh
            # kế đã có một luồng render thật đang decode nó, ủ thêm là một suất decode
            # 537 MB không ai dùng — RAM là thứ đắt nhất của đường nhiều suất.
            # Luồng ủ nuốt mọi lỗi (ảnh hỏng sẽ được báo đúng chỗ khi tới lượt nó render).
            #
            # `join` suất ủ của CHÍNH ảnh này trước khi render: ảnh trước xong sớm hơn
            # decode thì chờ nốt phần đuôi vẫn rẻ hơn để `render_file` decode LẠI từ
            # đầu song song với luồng ủ đang decode dở cùng một file.
            #
            # `join` CÓ TRẦN (X4) — quá trần thì BỎ suất ủ và decode tươi. An toàn vì
            # kho ủ đã có số hiệu bản px11 (`pipeline.warm_load`): suất về muộn nằm
            # dưới khoá (path, khổ) + `source_revision`, `_load_or_warm` chỉ nhặt khi
            # khớp cả hai — nghĩa là dữ liệu trùng bit với tự nạp, không bao giờ là
            # «ảnh chen sai chỗ», tệ nhất chỉ là một suất decode không ai dùng.
            if songsong == 1:
                if warm_th is not None:
                    warm_th.join(timeout=WARM_JOIN_S)
                    if warm_th.is_alive():
                        warm_hong = True
                        log(f"job {job.id}: luồng ủ decode quá {WARM_JOIN_S:.0f}s chưa xong "
                            f"(ổ chậm?) — bỏ suất ủ, decode tươi và thôi ủ cho phần còn lại của lô")
                    warm_th = None
                if not warm_hong and i + 1 < len(job.photos):
                    warm_th = threading.Thread(target=warm_load,
                                               args=(job.photos[i + 1], job.settings),
                                               daemon=True, name="retouch-warm")
                    warm_th.start()

            def _tick(frac: float, giai_doan: str, _i: int = i) -> bool:
                # `_i=i` đóng băng chỉ số lúc DỰNG closure — cb sống qua cả lượt render,
                # đọc `i` tự do là mọi tick của luồng ủ trễ gắn nhầm vào ảnh sau.
                # TRẢ `False` = «dừng» (EN-06): pipeline ném `Cancelled` ở ranh giới bước
                # kế — kiểm TRƯỚC nhịp 0,25 s để lời huỷ không bị nhịp nuốt.
                if job.cancel.is_set():
                    return False
                now = time.monotonic()
                if frac < 1.0 and now - nhip[0] < 0.25:
                    return True
                nhip[0] = now
                job.emit("progress", index=_i, phase="tick",
                         frac=round(float(frac), 3), stage=str(giai_doan))
                return True

            # SỔ LÔ (HM-KT-05): nghe TÊN CUỐI mỗi lần pipeline giữ chỗ cho ảnh này — dòng «giu»
            # xuống đĩa TRƯỚC khi file có ruột, để lượt chạy tiếp biết chỗ 0 byte nào là của ai.
            so = job.so_lo
            try:
                if so is not None:
                    with nghe_giu_cho(lambda dst, _i=i: so.giu(_i, dst)):
                        out = render_file(ph, job.settings, cb=_tick)
                else:
                    out = render_file(ph, job.settings, cb=_tick)
            except Cancelled:
                # Người dùng bấm Huỷ giữa ảnh này: không ghi file, không vào `skipped`
                # (nó không hỏng). Người gọi gắn trạng thái `cancelled` cho cả lô —
                # KHÔNG gắn ở đây, vì ở đường nhiều suất còn luồng khác đang chạy và
                # chúng phải được để yên cho tới khi thoát đủ.
                log(f"job {job.id} ảnh {i} huỷ giữa chừng theo lệnh người dùng")
                return "huy"
            except Exception as exc:              # noqa: BLE001
                # Câu MỘT DÒNG cho người dùng: lỗi engine vốn đã là tiếng Việt mộc
                # («Không đọc được ảnh: …», «Đường dẫn xuất dài …»); ép về một dòng vì
                # nó sẽ nằm trong một ô danh sách, không phải một khung traceback.
                # SH-08: lỗi quyền (TCC chặn Desktop/Documents/Downloads, hoặc chmod/ACL) ƯU
                # TIÊN câu chỉ đường — «[Errno 1] Operation not permitted» nguyên văn không
                # bảo ai vào System Settings. Lỗi khác đi đường cũ. Đường dẫn đưa vào là file
                # NGUỒN (đọc) hay thư mục XUẤT (ghi) tuỳ exc.filename — pipeline đã gắn sẵn.
                duong_loi = getattr(exc, "filename", None) or ph.get("path")
                dang_ghi = bool(getattr(exc, "filename", None)) and str(duong_loi) != str(ph.get("path"))
                loi = (giai_thich_loi_quyen(exc, duong_loi, dang_ghi=dang_ghi)
                       or " ".join(str(exc).split()) or type(exc).__name__)
                muc = {"name": _ten_hien_thi(ph),
                       "path": (str(ph.get("path")) if ph.get("path") else None),
                       "error": loi}
                with so_khoa:
                    job.skipped.append(muc)
                    da, tong = job.done, job.total
                log(f"job {job.id} ảnh {i} ({muc['name']}) hỏng, bỏ qua và chạy tiếp: "
                    f"{type(exc).__name__}: {exc}\n{traceback.format_exc()}")
                if so is not None:
                    so.bo(i, loi)
                job.emit("progress", index=i, path=ph.get("path"), phase="skipped",
                         skipped=muc, done=da, total=tong)
                return "bo"
            # MỘT ẢNH → NHIỀU FILE khi lô chạy theo khuôn nhiều kênh (P2-A). `done`/`total`
            # VẪN đếm ẢNH: pipeline chạy đúng một lần cho một ảnh, nên ảnh là đơn vị công việc
            # thật và là thứ duy nhất ước tính thời gian bám vào được. Số FILE = len(outputs),
            # và app in cả hai con số («ảnh 87/300 · file 432/1500») — một thanh chạy đúng mà
            # người dùng đếm file trong Finder lại thấy khác là một màn hình nói dối.
            nhieu = out.get("kenhOutputs")
            if so is not None:
                # SAU khi file đã ép đĩa + đổi tên (`ghi_ben`) — «xong» trên sổ không bao giờ đi
                # trước ruột file, kể cả khi mất điện.
                so.xong(i, [str(e.get("output")) for e in (nhieu if isinstance(nhieu, list) and nhieu
                                                           else [out]) if e.get("output")])
            with so_khoa:
                if isinstance(nhieu, list) and nhieu:
                    job.outputs.extend(nhieu)
                else:
                    job.outputs.append(out)
                job.done += 1
                da, tong = job.done, job.total
            job.emit("progress", index=i, path=ph.get("path"),
                     phase="done", output=out, done=da, total=tong,
                     # Khung SSE mang ĐỦ danh sách kênh; app cũ chỉ đọc `output` và nhận đúng
                     # một entry như trước — thiếu bốn dòng trong bảng, không hỏng một luồng.
                     **({"outputs": nhieu} if isinstance(nhieu, list) and nhieu else {}))
            return "xong"

        if songsong == 1:
            for i, ph in enumerate(job.photos):
                if _lam_mot_anh(i, ph) == "huy":
                    job.state = "cancelled"
                    break
            else:
                _chot_ket_qua()
        else:
            log(f"job {job.id}: xuất {len(job.photos)} ảnh với {songsong} suất song song "
                f"(RAM máy {ramtran.ram_bytes_hieu_luc() / (1024 ** 3):.0f} GiB)")
            # `with` đóng pool: không luồng nào sống quá lô, kể cả khi một ảnh ném ra ngoài
            # (giết cha phải giết con). Ảnh còn xếp hàng lúc bấm Dừng không bị huỷ khỏi hàng
            # mà TỰ thoát ở dòng `job.cancel.is_set()` đầu `_lam_mot_anh` — rẻ như nhau, và
            # đi đúng một cửa huỷ thay vì hai.
            with concurrent.futures.ThreadPoolExecutor(
                    max_workers=songsong, thread_name_prefix=f"xuat-{job.id[:6]}") as pool:
                ket = list(pool.map(lambda t: _lam_mot_anh(*t), list(enumerate(job.photos))))
            if "huy" in ket:
                job.state = "cancelled"
            else:
                _chot_ket_qua()
    except Exception as exc:                      # noqa: BLE001
        # Từ khi có lớp bắt TRONG vòng ảnh, tới được đây nghĩa là hỏng NGOÀI một ảnh cụ
        # thể: import pipeline không nổi, emit vỡ… — những thứ làm cả lô vô nghĩa thật.
        job.state = "failed"
        job.error = f"{type(exc).__name__}: {exc}"
        log_err(f"job {job.id} lỗi: {job.error}", exc)
    finally:
        # Job dừng kiểu gì thì kho ủ cũng phải trống: một suất 537 MB nằm chờ một ảnh
        # không bao giờ tới (huỷ giữa chừng, ảnh cuối, job hỏng) là rò RAM thường trú.
        # Chờ luồng ủ dở dang trước — clear trong lúc nó đang ghi là nó ghi lại sau.
        # `join` cũng CÓ TRẦN (X4): luồng kẹt I/O thì bỏ; suất nó ghi muộn nằm lại RAM
        # tới job xuất kế (warm_load ghi đè / finally job sau dọn) — chấp nhận, vì giữ
        # `join()` không trần ở đây là worker chết theo cái ổ đang treo.
        try:
            if warm_th is not None:
                warm_th.join(timeout=WARM_JOIN_S)
                if warm_th.is_alive():
                    log(f"job {job.id}: luồng ủ decode còn kẹt lúc dọn job — suất nó ghi "
                        f"muộn sẽ nằm lại RAM tới job xuất kế (khoá + số hiệu bản bảo đảm "
                        f"không job nào dùng nhầm)")
            from retouch.pipeline import warm_clear
            warm_clear()
        except Exception:                          # noqa: BLE001, S110
            pass


#: `keep`/`giu_giay` — xem khối «VÒNG ĐỜI CỦA MỘT JOB ĐÃ KẾT THÚC» trong `Jobs`. `keep` là LƯỚI
#: ĐỠ THỨ HAI, không phải chính sách chính: trần tuổi mới là thứ chặn đường tăng của một phiên
#: dài, còn 200 là con số đã dùng cho hàng đợi kia (một phiên có 200 lô CHƯA quá 30 phút là một
#: kịch bản không có thật, nhưng sổ job thì không được phép không có đáy).
#: Khoá hai cửa đổi sổ lô dở (`_lo_chay_tiep` · `_lo_bo`) — xem chỗ dùng.
_KHOA_LO_DO = threading.Lock()


def _don_sau_lo_xuat(job: Job) -> None:
    """
    Dọn sau MỌI job của hàng xuất (lời hứa `finally` của `Jobs._run`): lớp design như cũ, rồi
    ĐÓNG + XOÁ sổ lô (HM-KT-05). Job về trạng thái cuối TRONG tiến trình — xong, hỏng, Boss bấm
    Dừng, kể cả huỷ trước khi kịp chạy — là một kết cục đã báo lên màn hình, không còn gì để
    «chạy tiếp». Chỉ tiến trình CHẾT mới để sổ lại. Hai lớp bọc riêng: dọn design hỏng không được
    giữ sổ lại (lần mở app sau sẽ hỏi oan), sổ hỏng không được chặn dọn design.
    """
    try:
        Jobs._sweep_design(job)
    finally:
        so, job.so_lo = job.so_lo, None
        if so is not None:
            try:
                so.dong()
            except Exception as exc:                       # noqa: BLE001
                log(f"job {job.id}: đóng sổ lô hỏng (bỏ qua) — {type(exc).__name__}: {exc}")


JOBS = Jobs(_render_batch, workers=1, name="retouch-worker", sweep=_don_sau_lo_xuat,
            keep=200, giu_giay=Jobs.GIU_JOB_S)


#: Trần một lượt HOÃN ô 1:1 vì lô xuất (TAY-A12) — xem `_hoan_o_khi_xuat`. Nhịp hỏi dùng `_NHUONG_XUAT_S`.
_HOAN_O_TRAN_S = 120.0


def _co_job_dang_chay() -> bool:
    """Có job xuất nào đang chạy không. Chụp sổ DƯỚI `JOBS._lock`: `add`/`get`/`all` thêm-bớt `_jobs` từ luồng khác —
    duyệt thẳng dict đang đổi cỡ là RuntimeError (ô 1:1 thành 500, luồng cull/mặt nạ chết giữa chừng — rà soát sau 3.4)."""
    with JOBS._lock:
        ds = list(JOBS._jobs.values())
    return any(j.state == "running" for j in ds)


def _hoan_o_khi_xuat(path: str, params: dict) -> int:
    """
    TAY-A12 (26/09): máy ĐANG áp lực bộ nhớ + hàng xuất có job `running` + ô 1:1 này phải DỰNG khung khổ gốc (đắt ngang
    một lần xuất — ~1 GB đỉnh ở 45 MP, cộng lên đỉnh của chính lô xuất) ⇒ chờ lô xong rồi mới dựng, trần `_HOAN_O_TRAN_S`.
    Trả số ms đã hoãn (0 = không hoãn). Ô đã có trong đệm (rẻ) và máy không áp lực ⇒ đi ngay như cũ. Trong lúc hoãn
    request CHƯA về nên app giữ badge «ĐANG TẢI 1:1…» — trạng thái thật (đang chờ để cập nhật), không phải lỗi; meta
    `hoanDoXuatMs` nói vì sao ô này về muộn.
    """
    if ap_luc_ram.muc() <= 0:
        return 0
    from retouch import pipeline
    if pipeline.tile_da_co(path, params):
        return 0
    t0 = time.monotonic()
    while _co_job_dang_chay() and time.monotonic() - t0 < _HOAN_O_TRAN_S:
        time.sleep(_NHUONG_XUAT_S)
    return round((time.monotonic() - t0) * 1000)


#: Trần số ảnh một lô chấm gợi ý — buổi cưới lớn 3 000 ảnh, gấp ba cho nhiều buổi gộp.
_TRAN_ANH_CHAM = 10_000
#: Nhịp nhường của lô chấm khi hàng XUẤT đang chạy (giây) — xem `_cham_lo`.
_NHUONG_XUAT_S = 0.5


def _cham_lo(job: Job) -> None:
    """
    Thân job CHẤM GỢI Ý LỌC ẢNH (HM-AI-04) — chạy trên `CULL_JOBS`, KHÔNG trên `JOBS`.

    VÌ SAO HÀNG RIÊNG: `JOBS` là MỘT luồng xuất; lô chấm 3 000 ảnh xếp chung là Boss bấm Xuất rồi
    chờ nửa tiếng sau lô chấm. Hàng riêng chạy song song, nhưng NHƯỜNG: trước mỗi ảnh, còn job xuất
    nào đang `running` thì ngủ `_NHUONG_XUAT_S` rồi hỏi lại (quyết định 32d: xuất > việc nền AI).

    Một ảnh hỏng (thiếu file, không giải mã được) vào `skipped`, lô đi tiếp. Kết quả từng ảnh đi
    NGAY trong khung `progress` (`goiY`) để dải phim hiện huy hiệu dần, và dồn vào `outputs` cho
    `GET /cull/{id}` hỏi lại lúc cuối. Hàm chỉ ĐỌC ảnh — không một byte nào trên đĩa đổi.
    """
    from retouch import culling

    for ph in job.photos:
        while (not job.cancel.is_set()
               and _co_job_dang_chay()):
            time.sleep(_NHUONG_XUAT_S)
        if job.cancel.is_set():
            job.state = "cancelled"
            return
        path = str(ph.get("path") or "")
        try:
            kq = culling.cham_file(path)
        except Exception as exc:                           # noqa: BLE001
            job.skipped.append({"name": Path(path).name, "path": path,
                                "error": f"{type(exc).__name__}: {exc}"})
            kq = None
        if kq is not None:
            job.outputs.append({"path": path, "goiY": kq})
        job.done += 1
        job.emit("progress", phase="cham", done=job.done, total=job.total, path=path,
                 **({"goiY": kq} if kq is not None else {}))
    job.state = "done"


#: HÀNG CHẤM GỢI Ý (HM-AI-04) — một luồng riêng, xem `_cham_lo`. `keep` nhỏ: mỗi lô là một lượt
#: Boss bấm «Tìm ảnh nên xem lại», không phải hàng chục lượt xuất.
CULL_JOBS = Jobs(_cham_lo, workers=1, name="cull-worker", keep=20, giu_giay=Jobs.GIU_JOB_S)


def _tach_nguoi(job: Job) -> None:
    """
    Thân job MẶT NẠ NGƯỜI THEO VIDEO (HM-AI-27) — chạy trên `MATNA_JOBS`, KHÔNG trên `JOBS`.

    Cùng khuôn `_cham_lo`: hàng riêng một luồng, NHƯỜNG khi hàng xuất Retouch đang chạy (quyết định 32d:
    xem thử > xuất Retouch > render Fast Cut > sinh AI). Một job = MỘT đoạn nguồn; tiến độ theo mẫu
    (`done/total`) đi khung `progress`, manifest chuỗi vào `outputs[0]`. Lỗi đọc/model ⇒ `failed` với
    MỘT câu tiếng Việt (không kèm tên lớp ngoại lệ — app in thẳng câu ấy lên bảng clip).
    """
    from retouch import mat_na_nguoi, mat_na_vat

    ph = job.photos[0]
    vat = ph.get("loai") == "vat"
    while (not job.cancel.is_set()
           and _co_job_dang_chay()):
        time.sleep(_NHUONG_XUAT_S)
    if job.cancel.is_set():
        job.state = "cancelled"
        return

    def tien_do(xong: int, tong: int) -> None:
        job.done, job.total = xong, tong
        job.emit("progress", phase="vat" if vat else "nguoi", done=xong, total=tong)

    try:
        if vat:
            # BÁM VẬT (HM-AI-15 ≡ HM-FC-29): cùng hàng, cùng khuôn job — kho RIÊNG có trần (`mat_na_vat.don_kho`).
            man = mat_na_vat.tao_chuoi_vat(ph["path"], ph["batDau"], ph["ketThuc"], _config_root() / "mat-na-vat",
                                           ph["giay"], ph["diem"], ph["nhan"], tien_do=tien_do,
                                           huy=job.cancel.is_set)
        else:
            man = mat_na_nguoi.tao_chuoi(ph["path"], ph["batDau"], ph["ketThuc"], _config_root() / "mat-na-nguoi",
                                         tien_do=tien_do, huy=job.cancel.is_set)
    except InterruptedError:
        job.state = "cancelled"
        return
    except (FileNotFoundError, ValueError, RuntimeError) as exc:
        job.state = "failed"
        job.error = str(exc)
        return
    job.outputs.append(man)
    job.state = "done"


#: HÀNG MẶT NẠ NGƯỜI (HM-AI-27) — một luồng riêng, xem `_tach_nguoi`. Mỗi job là một cú bấm «Người»
#: (hay một lượt bám vật — HM-AI-15, `photos[0].loai == "vat"`) trên một clip; `keep` nhỏ như hàng chấm gợi ý.
MATNA_JOBS = Jobs(_tach_nguoi, workers=1, name="matna-worker", keep=20, giu_giay=Jobs.GIU_JOB_S)


def _lut_root() -> str | None:
    """
    Kho LUT `.cube` nằm đâu — engine TỰ khai qua /health để app thôi đoán đường (19/08).

    Trước đây `lutLibrary.ts` giữ một đường TUYỆT ĐỐI của máy dev; mang bản cài sang máy khác
    là cả tab LUT chết im lặng, và đọc ~/Documents còn làm macOS hỏi quyền truy cập thư mục.
    Engine là bên duy nhất biết mình đang chạy ở đâu:

      · bản cài  : ROOT = …/Contents/Resources/engine  →  kho ở ROOT.parent/luts
                   (tauri.conf `bundle.resources` chép vendor/luts → Resources/luts)
      · bản dev  : ROOT = <repo>/engine                →  kho ở ROOT.parent/vendor/luts

    Trả None khi không thấy — app rơi về đường cũ (VITE_LUT_DIR/DEFAULT_ROOT) và tự hiện
    ghi chú «thiếu kho LUT» sẵn có của panel.
    """
    for cand in (ROOT.parent / "luts", ROOT.parent / "vendor" / "luts"):
        try:
            if cand.is_dir():
                return str(cand)
        except OSError:
            continue
    return None


def _kho_landmarks(path: str, kho: int) -> int:
    """
    Khổ phiên cho `/landmarks` (làn R2, 26/09). App xin 1600/1601 (`previewNonce` kiêm khổ) trong khi khung xem trước dựng ở
    khổ khác (1800) ⇒ lượt hỏi hình học lúc rảnh ngay sau đổi ảnh DỰNG MỘT PHIÊN RIÊNG (giải mã + dò mặt + parse + tách nền)
    đúng lúc cú kéo đầu tiên chạy — vết native: khung makeup đầu 110–128 ms (CPU luồng khung 31 ms), mẫu ngăn xếp cùng lúc là
    `segment`/mediapipe/`contour._sample` dưới `_landmarks`. Toạ độ trả về chuẩn hoá 0..1 nên khổ nào cũng vẽ được: ảnh đã có
    phiên NÉT (không nháp) ⇒ dùng khổ LỚN NHẤT trong số ấy — đo trên chính phiên đang dựng khung xem trước, không dựng thêm.
    Chưa có phiên nào ⇒ khổ app xin, như cũ.
    """
    from retouch import pipeline as _pl
    with _pl._SESSION_LOCK:
        san = [int(k[1]) for k in _pl._SESSIONS if k[0] == str(path) and not k[2] and k[1]]
    return kho if not san or kho in san else max(san)


#: `/landmarks` MỘT LƯỢT BAY mỗi khoá (ảnh · công thức · khổ) — làn R2, 26/09. Vết native ngay sau đổi ảnh: BA luồng
#: `_landmarks` trùng nhau (store lật `previewNonce` 1600↔1601, hover thanh…) cùng tính tách nền + đường viền Python thuần
#: đúng lúc khung kéo đầu tiên chạy. Lượt tới khi lượt cùng khoá đang bay ⇒ CHỜ kết quả ấy (cùng đầu vào ⇒ cùng đầu ra),
#: không tính lại. Không giữ kết quả sau khi xong (không phải ô đệm).
_LM_LOCK = threading.Lock()
_LM_BAY: dict = {}


def _landmarks_mot_luot(path: str, params: dict, kho: int, tinh: Callable[[], Any]) -> Any:
    khoa = (str(path), json.dumps(params, sort_keys=True, default=str), int(kho))
    with _LM_LOCK:
        o = _LM_BAY.get(khoa)
        chu = o is None
        if chu:
            o = _LM_BAY[khoa] = (threading.Event(), [])
    if not chu:
        o[0].wait()
        if isinstance(o[1][0], BaseException):
            raise o[1][0]
        return o[1][0]
    try:
        o[1].append(tinh())
        return o[1][0]
    except BaseException as e:
        o[1].append(e)
        raise
    finally:
        with _LM_LOCK:
            _LM_BAY.pop(khoa, None)
        o[0].set()


def _so_nguyen(v: Any) -> int:
    """Số nguyên ≥ 0 từ JSON của app; rác/âm/thiếu ⇒ 0 (tức «không xin» — hành vi cũ)."""
    try:
        n = int(float(v))
    except (TypeError, ValueError, OverflowError):
        return 0
    return n if n > 0 else 0


def _meta_json(meta: dict[str, Any]) -> str:
    """
    `X-Retouch-Meta` PHẢI là JSON hợp lệ — `json.dumps` mặc định (`allow_nan=True`) in `NaN`
    trần, `JSON.parse` phía app ném, và một khung ĐÃ dựng xong bị vứt chỉ vì meta đi kèm hỏng
    (17/08). `allow_nan=False` biến ca đó thành ValueError, và nhánh except gột giá trị
    không-hữu-hạn rồi gửi phần meta còn lành — khung luôn đi tiếp.
    """
    try:
        return json.dumps(meta, allow_nan=False)
    except ValueError:
        def _sach(v: Any) -> Any:
            if isinstance(v, float) and not math.isfinite(v):
                return None
            if isinstance(v, dict):
                return {k: _sach(x) for k, x in v.items()}
            if isinstance(v, (list, tuple)):
                return [_sach(x) for x in v]
            return v
        return json.dumps(_sach(meta), allow_nan=False)


def _them_so_ram(meta: dict[str, Any]) -> dict[str, Any]:
    """
    Gắn SỔ RAM TỪNG Ô + trạng thái TRẦN TỔNG vào `X-Retouch-Meta` (UNIFY PHA 5).

    ĐÂY LÀ CHỖ ĐÚNG ĐỂ GỌI, và không phải vì tiện: `masks.meta_ram()` vừa khai sổ vừa là lượt
    QUÉT TRẦN (dọn nếu vượt 480 MB), mà một lượt quét phải rơi vào lúc engine đã trả xong
    khung — trong lòng `render_preview` thì nó nằm dưới `Session._lock` của chính phiên đang
    vẽ, đúng chỗ không nên đứng dọn. Ở đây khung đã đi ra, không còn khoá nào trong tay.

    GIÁ: sổ có van thời gian 1 giây bên trong (`masks._QUET_GIAN_CACH_S`), nên một cú kéo 17
    khung/2 s trả tối đa 2 lượt quét thật (~1,8 ms/lượt cho 6 phiên); các lượt còn lại trả
    bản chụp gần nhất kèm `ramTuoiMs` — số hơi cũ nhưng KHAI RÕ là cũ bao nhiêu, thay vì bắt
    mỗi khung trả tiền cho một con số sổ sách.

    KHÔNG ĐƯỢC LÀM HỎNG MỘT REQUEST ẢNH: mọi lỗi ở đây nuốt và trả `meta` nguyên trạng. Ảnh
    đã render xong rồi — để một cái sổ biến nó thành 500 là phép đổi tệ nhất có thể.
    """
    try:
        from retouch import masks, pipeline
        so = masks.meta_ram()
        pipeline.ghi_dinh_phien(so.get("bytesHeldAll", 0))    # TAY-A11: đỉnh ĐO của cache phiên (không chặn)
        # TAY-A12: bậc áp lực bộ nhớ của máy lúc trả khung (0 bình thường) — cùng số engine dùng để thu khổ khung tạm.
        return {**meta, **so, "apLucRam": ap_luc_ram.muc()}
    except Exception as exc:                              # pragma: no cover
        log_warn(f"sổ RAM (X-Retouch-Meta) lỗi, bỏ qua: {exc}")
        return meta


# =================================================================================================
# HTTP
# =================================================================================================


class Handler(BaseHTTPRequestHandler):
    server_version = f"{APP}/{VERSION}"
    protocol_version = "HTTP/1.1"

    # -------------------------------------------------------------------------- tiện ích

    #: Số byte body của request hiện tại ĐÃ ĐỌC khỏi socket — xem `_xa_body_con_lai`.
    _body_da_doc = 0

    def _doc_body(self, n: int) -> bytes:
        """Đọc `n` byte body và GHI SỔ — mọi chỗ đọc body thô phải đi qua đây."""
        data = self.rfile.read(n)
        self._body_da_doc += len(data)
        return data

    def _xa_body_con_lai(self) -> None:
        """
        Trước khi trả lời, XẢ phần body chưa đọc (hoặc đóng kết nối nếu quá lớn).

        VÌ SAO (EN-04, 22/08): server là HTTP/1.1 keep-alive. Handler trả 400/413 TRƯỚC khi
        đọc body (`/import` thiếu X-Filename, `/design/layer` thiếu id)
        thì byte body vẫn nằm trong socket và `http.server` parse chúng thành request KẾ TIẾP
        → request hợp lệ sau đó trên cùng kết nối (WKWebView tái dùng cho `/preview`) nhận
        «501 Unsupported method ('{...')» HTML thay vì JSON. Tái hiện bằng client một socket:
        POST /import không X-Filename + GET /health → phản hồi 2 là 501.

        Xả (đọc rồi vứt) khi phần còn lại ≤ 200 MB: kết nối sống tiếp, request sau đọc đúng.
        Lớn hơn (ca 413 khai vài GB) thì không đọc — gắn `Connection: close` và để
        `BaseHTTPRequestHandler` đóng socket sau khi ghi phản hồi; client tự mở kết nối mới.
        """
        try:
            tong = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            tong = 0
        con = tong - self._body_da_doc
        if con <= 0:
            return
        if con > self.IMPORT_MAX_BYTES:
            self.close_connection = True
            return
        while con > 0:
            mieng = self.rfile.read(min(con, 1 << 20))
            if not mieng:
                self.close_connection = True
                return
            con -= len(mieng)
        self._body_da_doc = tong

    def _send(self, code: int, body: bytes, ctype: str = "application/json",
              extra: dict[str, str] | None = None) -> None:
        self._xa_body_con_lai()
        self.send_response(code)
        if self.close_connection:
            self.send_header("Connection", "close")
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        # UI chạy trong webview Tauri với origin `tauri://localhost` — chỉ cho phép origin đó.
        # Trước 31/08 đặt `*` (wildcard): một trang web độc chạy trong trình duyệt người dùng có
        # thể port-scan 127.0.0.1, tìm ra engine, và gọi đọc/ghi ảnh không cần token. Cổng ngẫu
        # nhiên cho ít obscurity nhưng port scan 1000 cổng mất dưới 1 giây. Thu hẹp về origin thật
        # của webview là chặn trọn lớp tấn công ấy mà không thêm gánh nặng auth.
        # DEV: `npm run dev:ui` chạy tại http://localhost:5174 — khi chạy dev, Tauri inject origin
        # localhost vào webview, nên CORS cũng phải cho `http://localhost:*`. CSP trong
        # tauri.conf.json đã khai `connect-src … http://localhost:*` cho chính lý do này.
        origin = allowed_cors_origin(self.headers.get("Origin"))
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        # `X-Filename` là header TUỲ BIẾN, nên trình duyệt gửi preflight OPTIONS trước và sẽ
        # CHẶN request nếu tên header không nằm trong danh sách này. Triệu chứng phía UI chỉ là
        # "Failed to fetch" — không nói gì về CORS, và request thật không bao giờ tới engine.
        # `X-Design-Id` phải có mặt ở đây, nếu không `POST /design/layer` chết ở preflight và
        # cả lô ảnh xuất ra không có design — đúng cái lỗi đợt này sinh ra để chữa, chỉ đổi
        # nguyên nhân. Một từ thiếu ở dòng này đắt hơn cả module `retouch/design.py`.
        self.send_header("Access-Control-Allow-Headers",
                         "Content-Type, X-Filename, X-Design-Id")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        # BẮT BUỘC. Mặc định CORS chỉ cho JS đọc bảy header "an toàn"; mọi header tuỳ biến đều bị
        # giấu — `getHeader()` trả null chứ KHÔNG báo lỗi. `/preview` gửi toàn bộ metadata ảnh
        # (kích thước, số khuôn mặt, thời gian render) trong `X-Retouch-Meta`, nên thiếu dòng này
        # là UI nhận metadata RỖNG: mp hiện 0, và `faces` undefined bị hiểu thành 0 nên mọi ảnh
        # chân dung đều bị gắn cờ "không có khuôn mặt".
        self.send_header("Access-Control-Expose-Headers", "X-Retouch-Meta")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _json(self, code: int, obj: Any) -> None:
        """
        Trả JSON. `allow_nan=False` KHÔNG phải chi tiết vụn vặt.

        `json.dumps` mặc định phát ra `NaN` và `Infinity` trần khi gặp float không hữu hạn.
        Hai token đó KHÔNG hợp lệ theo RFC 8259, nên `JSON.parse` của trình duyệt ném
        SyntaxError — và UI mất TOÀN BỘ response chứ không chỉ trường bị hỏng. Một phép chia
        cho 0 ở đâu đó trong engine sẽ biểu hiện thành "app không đọc được gì từ server".

        Với `allow_nan=False`, lỗi nổ NGAY TẠI ĐÂY kèm tên trường, và route handler bắt được
        rồi trả 500 có nội dung. Hỏng ồn ào ở đúng chỗ, thay vì hỏng im lặng ở xa nguồn.
        """
        try:
            body = json.dumps(obj, ensure_ascii=False, allow_nan=False)
        except ValueError as exc:
            log_warn(f"giá trị không hữu hạn trong response: {exc}")
            return self._send(500, json.dumps(
                {"error": f"Engine sinh ra giá trị không hữu hạn (NaN/Infinity): {exc}"},
                ensure_ascii=False).encode("utf-8"))
        self._send(code, body.encode("utf-8"))

    def _err(self, code: int, msg: str) -> None:
        self._json(code, {"error": msg})

    def _body(self) -> dict[str, Any]:
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0:
            return {}
        return json.loads(self._doc_body(n).decode("utf-8"))

    def log_message(self, fmt: str, *args: Any) -> None:
        pass          # http.server log ra stderr rất ồn; đã có log() riêng

    # -------------------------------------------------------------------------- routing

    def do_OPTIONS(self) -> None:      # noqa: N802
        self._send(204, b"")

    def do_GET(self) -> None:          # noqa: N802
        self._route("GET")

    def do_POST(self) -> None:         # noqa: N802
        self._route("POST")

    def do_PUT(self) -> None:          # noqa: N802
        self._route("PUT")

    def do_DELETE(self) -> None:       # noqa: N802
        self._route("DELETE")

    def _route(self, method: str) -> None:
        self._body_da_doc = 0            # request mới trên kết nối keep-alive — sổ body về 0
        path = unquote(urlparse(self.path).path).rstrip("/") or "/"
        # ════════════════════════════════════════════════════════════════════════════════════
        # CỬA VÀO CỦA REQUEST ĐỔI DỮ LIỆU (ASTRA-AUD-005, 06/09) — TRƯỚC handler, không phải sau
        # ════════════════════════════════════════════════════════════════════════════════════
        # Header CORS ở `_send` chỉ quyết định trình duyệt có ĐỌC được phản hồi không; lúc nó
        # được đặt thì handler đã ghi xong file rồi. Đo thật 06/09 (Chrome 152, trang `file://`):
        # cả hai nhánh fetch đều "Failed to fetch"/"opaque" ở phía trang mà preset VẪN được ghi
        # lên đĩa. Luật + toàn bộ số đo nằm trong `cors_policy.duoc_doi_du_lieu`.
        #
        # CHỈ ba method có tác dụng phụ. GET để nguyên: nó không đổi gì, và không có ACAO thì
        # trang lạ cũng không đọc được — siết thêm chỉ được thêm rủi ro chặn nhầm.
        # OPTIONS không đi qua đây (`do_OPTIONS` trả 204 thẳng), nên preflight vẫn nguyên vẹn.
        if method in ("POST", "PUT", "DELETE") and not duoc_doi_du_lieu(self.headers.get("Origin")):
            log_warn(f"chặn {method} {path} từ origin lạ: {self.headers.get('Origin')!r}")
            # `_err` đi qua `_send` ⇒ `_xa_body_con_lai()` xả nốt body trong socket. Thiếu bước
            # ấy là byte body bị parse thành request kế trên cùng kết nối keep-alive — đúng bẫy
            # EN-04 mà `tests/test_keepalive_body.py` canh.
            return self._err(403, "Origin không được phép đổi dữ liệu của engine")
        try:
            if method == "GET" and path == "/health":
                return self._health()
            if method == "GET" and path == "/tuning":
                return self._tuning_get()
            if method == "GET" and path == "/registry":
                return self._registry_get()
            if method == "GET" and path == "/heal/cost":
                return self._heal_cost()
            if method == "PUT" and path == "/tuning":
                return self._tuning_put()
            if method == "DELETE" and path == "/tuning":
                return self._tuning_reset()
            if method == "GET" and path == "/tuning/history":
                return self._tuning_history()
            if method == "POST" and path == "/tuning/revert":
                return self._tuning_revert()
            if method == "GET" and path == "/presets":
                return self._presets_get()
            if method == "POST" and path == "/presets":
                return self._presets_post()
            if method == "DELETE" and path == "/presets":
                return self._presets_delete()
            if method == "GET" and path == "/presets/history":
                return self._presets_history()
            if method == "POST" and path == "/presets/revert":
                return self._presets_revert()
            if method == "POST" and path == "/browse":
                return self._browse()
            if method == "POST" and path == "/reveal":
                return self._reveal()
            if method == "POST" and path == "/pick-folder":
                return self._pick_folder()
            if method == "POST" and path == "/import":
                return self._import()
            if method == "POST" and path == "/design/layer":
                return self._design_layer()
            # ALBUM IN (mục 9, phiên 3) — ghép JPG từng trang thành PDF nhiều trang. Đứng cạnh
            # `/design/layer` vì cùng một loại việc: app đã có sẵn pixel, engine chỉ đóng gói.
            if method == "POST" and path == "/album/pdf":
                return self._album_pdf()
            # HM-RT-35 (W06) — hồ sơ ICC đích: kiểm file hồ sơ + xem thử in (mô phỏng, chỉ đọc).
            if method == "POST" and path == "/icc/profile":
                return self._icc_profile()
            if method == "POST" and path == "/icc/proof":
                return self._icc_proof()
            if method == "POST" and path == "/thumb":
                return self._thumb()
            if method == "POST" and path == "/analyze":
                return self._analyze()
            # EXIF CẢ LÔ (HM-RT-26) — chỉ đọc thẻ, không giải mã pixel: luật «EXIF → preset» khi nhập ảnh.
            if method == "POST" and path == "/exif":
                return self._exif_lo()
            if method == "POST" and path == "/landmarks":
                return self._landmarks()
            if method == "POST" and path == "/faces/match":
                return self._faces_match()
            if method == "POST" and path == "/reshape/region":
                return self._reshape_region()
            if method == "POST" and path == "/render-size":
                return self._render_size()
            if method == "POST" and path == "/preview":
                return self._preview()
            # HM-KT-06: huỷ hợp tác lượt `/preview` đang tính, cắt ở ranh bước — cạnh `/preview` vì chỉ nó dùng.
            if method == "POST" and path == "/preview-huy":
                return self._preview_huy()
            if method == "GET" and path == "/lama-wait":
                return self._lama_wait()
            if method == "POST" and path == "/lam-am-tuong-tac":
                return self._lam_am_tuong_tac()
            if method == "POST" and path == "/preview-lut":
                return self._preview_lut()
            if method == "POST" and path == "/preview-alpha":
                return self._preview_alpha()
            if method == "POST" and path == "/tile":
                return self._tile()
            # TAB AI · KHỔ GỐC (HM-AI-09): «thay vùng tô» sinh trên vùng cắt quanh mặt nạ rồi
            # ghép về khổ gốc. Đứng cạnh `/tile` vì cùng ăn khung khổ gốc của `tile_frame` (một ô đệm).
            if method == "POST" and path == "/ai/hop":
                return self._ai_hop()
            if method == "POST" and path == "/ai/ghep":
                return self._ai_ghep()
            if method == "POST" and path == "/matte":
                return self._matte()
            # CẮT KHUNG TỰ ĐỘNG (04/09) — đứng cạnh `/matte` vì cùng ăn mặt nạ chủ thể của
            # BiRefNet; khác ở chỗ nó trả HÌNH HỌC (một hộp + lý do), không trả pixel.
            if method == "POST" and path == "/autocrop":
                return self._autocrop()
            # PHÓNG TO AI (04/09) — chỉ HỎI TRẠNG THÁI. Việc phóng to thật đi trong `/jobs`
            # (`settings.upscale`), xem `_upscale_get`.
            if method == "GET" and path == "/upscale":
                return self._upscale_get()
            # DÒ TÓC & LÔNG MI + PHỤC HỒI TÓC (05/09, nhóm 04 `hair_detection`). `GET /hair` hỏi
            # trạng thái hai model NẰM TRONG bản cài (segmenter + EyelashNet — không có luồng tải);
            # `POST /hair/masks` trả BA mặt nạ tô màu sẵn (PNG RGBA) mà nhóm thật sự dùng — cùng
            # loại «soi, không ghi file» với `/reshape/region`. Phục hồi tóc THẬT không có route:
            # nó là hai núm `params.hair_restore` đi trong mọi đường đã có (preview · tile · jobs),
            # cùng lý do `_upscale_get` đã viết (một route trả pixel là đường ghi ảnh thứ hai).
            if method == "GET" and path == "/hair":
                return self._hair_get()
            if method == "POST" and path == "/hair/masks":
                return self._hair_masks()
            # CHỌN TỪNG ĐỐM (SPOT-01, 18/09) — cùng loại «soi, không ghi file» với `/hair/masks`:
            # trả ứng viên của bộ dò khuyết điểm ở hệ toạ độ của `blemish.spots_off`. Việc tắt
            # một đốm THẬT không có route: nó là trường `blemish.spots_off` đi trong `params`
            # của mọi đường đã có (preview · tile · jobs).
            if method == "POST" and path == "/blemish/spots":
                return self._blemish_spots()
            # DÒ VẬT THỂ (04/09) — đứng cạnh `/autocrop` vì cùng loại: trả HÌNH HỌC, không trả
            # pixel và không ghi file. `GET` hỏi trạng thái trọng số, `POST` dò một ảnh.
            if method == "GET" and path == "/detect":
                return self._detect_get()
            if method == "POST" and path == "/detect":
                return self._detect_post()
            # CHỌN VÙNG THEO GỢI Ý (SAM 2.1, 04/09 chiều) — bước kế của `/detect`: cùng loại
            # «trả hình học, không trả pixel», nhưng trả MẶT NẠ ôm sát thay vì hộp chữ nhật.
            # Không có cửa huỷ — xem quyết định 2 của `_segment_post`.
            if method == "GET" and path == "/segment":
                return self._segment_get()
            if method == "POST" and path == "/segment":
                return self._segment_post()
            # DÒ THEO MÔ TẢ (Grounding DINO, 05/09) — chỗ nối giữa `/detect` (80 lớp cố định) và
            # `/segment` (khoanh bất kỳ vật nào nhưng phải được chỉ): gõ chữ ⇒ HỘP, rồi hộp đi
            # tiếp đúng đường `/segment`. Ba lệnh: `GET` trạng thái, `POST` dò, `DELETE` huỷ THẬT
            # giữa lượt (`RunOptions.terminate`), xem `_ground_huy`.
            if method == "GET" and path == "/ground":
                return self._ground_get()
            if method == "POST" and path == "/ground":
                return self._ground_post()
            if method == "DELETE" and path == "/ground":
                return self._ground_huy()
            if method == "POST" and path == "/makeup/colors":
                return self._makeup_colors()
            if method == "POST" and path == "/lut/thumbs":
                return self._lut_thumbs()
            # HM-RT-01 — ống hút cân bằng trắng: lấy mẫu một ô trên ảnh NGUỒN.
            if method == "POST" and path == "/wb/pick":
                return self._wb_pick()
            # HM-RT-09 — kéo trực tiếp trên ảnh (TAT): giá trị trước đường cong + dải HSL dưới con trỏ.
            if method == "POST" and path == "/tat/pick":
                return self._tat_pick()
            # HM-RT-10/11 — Levels tự động (ba chế độ, đo trên mặt nạ chủ thể) + ống hút đen/xám/trắng.
            if method == "POST" and path == "/levels/auto":
                return self._levels_auto()
            if method == "POST" and path == "/levels/pick":
                return self._levels_pick()
            # HM-RT-18 — khớp tông theo ảnh mẫu: CDF có mặt nạ chủ thể → điểm đường RGB.
            if method == "POST" and path == "/tone/match":
                return self._tone_match()
            # HM-RT-07 — bản đồ dải tông: lớp phủ «mảng này rơi dải EV nào» cho nhóm Tông cục bộ.
            if method == "POST" and path == "/tone/bands":
                return self._tone_bands()
            # MŨI C (23/08) — dò nhịp nhạc cho «Highlight tự động» của Fast Cut. Body THÔ
            # (PCM mono f32le), không JSON: xem `_do_nhip`.
            if method == "POST" and path == "/nhip":
                return self._do_nhip()
            # CLIP ẢNH (HM-AI-05) — Fast Cut chuẩn hoá ảnh (EXIF · ICC → sRGB · HEIC/RAW · hạ
            # khổ) trước khi ffmpeg dựng MP4 nền mờ. Xem `_anh_clip`.
            if method == "POST" and path == "/anh-clip":
                return self._anh_clip()
            # HM-AI-07: hộp mặt trên MỘT khung (ảnh hoặc video) — tâm zoom Ken Burns.
            if method == "POST" and path == "/mat-khung":
                return self._mat_khung()
            # GỢI Ý LỌC ẢNH (HM-AI-04) — hàng job RIÊNG `CULL_JOBS`, cùng khuôn `/jobs`.
            if method == "POST" and path == "/cull":
                return self._cull_post()
            if path.startswith("/cull/"):
                parts = path.split("/")
                if len(parts) == 4 and parts[3] == "events" and method == "GET":
                    return self._events(parts[2], CULL_JOBS)
                if len(parts) == 3 and method == "GET":
                    j = CULL_JOBS.get(parts[2])
                    return self._json(200, j.public(full=True)) if j else self._err(404, "không có job này")
                if len(parts) == 3 and method == "DELETE":
                    return self._json(200, {"cancelled": CULL_JOBS.cancel(parts[2])})
                return self._err(404, f"không có route {method} {path}")
            if method == "POST" and path == "/mat-quy-dao":
                return self._mat_quy_dao()
            # MẶT NẠ NGƯỜI THEO VIDEO (HM-AI-27) — hàng job RIÊNG `MATNA_JOBS`, cùng khuôn `/cull`.
            if method == "POST" and path == "/mat-na-nguoi":
                return self._mat_na_nguoi_post()
            # BÁM VẬT QUA CÁC KHUNG (HM-AI-15 ≡ HM-FC-29) — CÙNG hàng `MATNA_JOBS`, cùng bộ route theo dõi/huỷ.
            if method == "POST" and path == "/mat-na-vat":
                return self._mat_na_vat_post()
            if method == "POST" and path == "/mat-na-vat/khung":
                return self._mat_na_vat_khung()
            if path.startswith("/mat-na-nguoi/") or path.startswith("/mat-na-vat/"):
                parts = path.split("/")
                if len(parts) == 4 and parts[3] == "events" and method == "GET":
                    return self._events(parts[2], MATNA_JOBS)
                if len(parts) == 3 and method == "GET":
                    j = MATNA_JOBS.get(parts[2])
                    return self._json(200, j.public(full=True)) if j else self._err(404, "không có job này")
                if len(parts) == 3 and method == "DELETE":
                    return self._json(200, {"cancelled": MATNA_JOBS.cancel(parts[2])})
                return self._err(404, f"không có route {method} {path}")
            if method == "GET" and path == "/jobs":
                return self._json(200, {"jobs": JOBS.all()})
            if method == "POST" and path == "/jobs":
                return self._jobs_post()
            # LÔ DỞ (HM-KT-05) — ĐỨNG TRƯỚC nhánh `/jobs/{id}`: «do-dang» không phải một mã job.
            if path == "/jobs/do-dang" and method == "GET":
                return self._lo_do_dang()
            # LỆNH LÔ KHÔNG MỞ APP (HM-KT-21) — đường python + lệnh để Config Hub dựng câu lệnh chép.
            if path == "/lo-khong-app" and method == "GET":
                lenh = ROOT / "tools" / "sky_lo.py"
                # Python của câu lệnh là MỒI `.venv` (nó đặt PYTHONPATH tới site-packages của engine),
                # KHÔNG phải `sys.executable`: mồi `exec` Python framework nên `sys.executable` là
                # python TRẦN — chạy lệnh bằng nó là thiếu cv2/numpy.
                if sys.platform.startswith("win"):
                    moi = ROOT / ".venv" / "Scripts" / "python.exe"
                else:
                    moi = ROOT / ".venv" / "bin" / "python"
                return self._json(200, {"python": str(moi) if moi.exists() else sys.executable,
                                        "lenh": str(lenh), "coLenh": lenh.is_file()})
            if path.startswith("/jobs/do-dang/"):
                parts = path.split("/")
                if len(parts) >= 4 and so_lo_xuat.ma_hop_le(parts[3]):
                    if method == "POST" and len(parts) == 5 and parts[4] == "chay-tiep":
                        return self._lo_chay_tiep(parts[3])
                    if method == "DELETE" and len(parts) == 4:
                        return self._lo_bo(parts[3])
                return self._err(404, f"không có route {method} {path}")
            if path.startswith("/jobs/"):
                parts = path.split("/")
                jid = parts[2]
                if method == "GET" and len(parts) == 4 and parts[3] == "events":
                    return self._events(jid)
                if method == "GET" and len(parts) == 3:
                    j = JOBS.get(jid)
                    # `?full=1` = «cho tôi ĐỦ danh sách file» — app hỏi đúng một lần, lúc job
                    # đã về trạng thái cuối. Xem trần entry ở `Job.public`.
                    day_du = (parse_qs(urlparse(self.path).query).get("full") or [""])[0] in ("1", "true")
                    return (self._json(200, j.public(full=day_du)) if j
                            else self._err(404, "không có job này"))
                if method == "DELETE" and len(parts) == 3:
                    return self._json(200, {"cancelled": JOBS.cancel(jid)})
            # ── BỘ NHỚ ĐỆM TRONG RAM ──────────────────────────────────────────────────────
            if method == "GET" and path == "/cache":
                return self._cache_get()
            if method == "POST" and path == "/models/giu":
                return self._models_giu()
            if method == "POST" and path == "/cache/drop":
                return self._cache_drop()
            if method == "GET" and path == "/logs/level":
                return self._log_level_get()
            if method == "PUT" and path == "/logs/level":
                return self._log_level_put()
            self._err(404, f"không có route {method} {path}")
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            # Client đã đóng kết nối (abort /preview, /landmarks khi kéo thanh trượt) —
            # không log lỗi server và không cố ghi 500 lên socket đã đứt.
            self.close_connection = True
            return
        except Exception as exc:                          # noqa: BLE001
            log_err(f"lỗi {method} {path}: {exc!r}", exc)
            self._err(500, f"{type(exc).__name__}: {exc}")

    # -------------------------------------------------------------------------- handlers

    def _health(self) -> None:
        """
        Báo sẵn sàng hay không, và VÌ SAO không. `ok:false` kèm `missing` để UI hiện đúng
        thông báo thay vì "không kết nối được".
        """
        missing: list[str] = []
        for mod in ("cv2", "numpy", "mediapipe"):
            try:
                __import__(mod)
            except Exception:
                missing.append(mod)
        model = ROOT / "models" / "face_landmarker.task"
        if not model.exists():
            missing.append("models/face_landmarker.task")
        # MẶT CẮT GPU (24/08) — ba `GPU_LAST` của phiên 4 (masks/reshape/color) hứa «quan sát
        # được từ ngoài» nhưng trước đây không route nào lộ chúng: máy khách Metal hỏng trả
        # 8,7× mỗi vùng mask chỉ để lại MỘT dòng WARNING trôi theo log rotation. Kỹ thuật viên
        # `curl /health` là thấy đường GPU nào vừa chạy và vì sao rơi về CPU. Bọc try vì
        # /health có hợp đồng «trả lời được cả trên máy cài hỏng» (thiếu numpy/cv2 thì
        # `gpu: null` chứ không 500). Chụp `dict(...)` vì color/reshape ghi GPU_LAST bằng
        # `clear()+update()` hai bước — người đọc chen giữa sẽ thấy dict rỗng nếu không chụp.
        # Trường CỘNG THÊM theo lệ cờ khả năng: app cũ/route cũ không đổi một byte hành vi.
        try:
            from retouch import color, masks, reshape
            gpu = {"xuat": reshape.gpu_xuat_dang_dung(), "mau": reshape.gpu_mau_dang_dung(),
                   # AI ĐANG CẦM CÁI CÔNG TẮC (C07, 12/09): `mau` nói đường nào đang chạy,
                   # `mauTuMoiTruong` nói vì SAO. Thiếu trường thứ hai thì một cái núm bật mà
                   # màn hình vẫn báo tắt (vì có biến môi trường đè) là một bí ẩn không truy
                   # được từ ngoài — đúng loại bí ẩn mà khối `gpu` này sinh ra để dẹp.
                   "mauTuMoiTruong": reshape.gpu_mau_do_moi_truong(),
                   "ellipseLast": dict(masks.GPU_LAST), "mlsLast": dict(reshape.GPU_LAST),
                   "colorLast": dict(color.GPU_LAST)}
        except Exception:
            gpu = None
        # SỔ RAM THEO MÁY (hiệu năng 04/09): serve.py đọc `hw.memsize` lúc boot, ≤ 16 GB ⇒ trần 4
        # phiên; app hiện «trần 480 MB · 4 phiên (chế độ 16 GB)». `ramtran` thuần stdlib nên
        # trả lời được cả trên máy cài hỏng; `tranTongBytes` cần masks (cv2) — thiếu thì null.
        try:
            from retouch import ramtran
            ram = ramtran.thong_tin()
            # SỐ SUẤT XUẤT CÙNG LÚC (C09, 12/09) — cộng ở ĐÂY chứ không trong `thong_tin()`:
            # hàm ấy có hợp đồng «đúng bốn trường» đang được `test_ram_tran.py` khoá. Đây là
            # trường CỘNG THÊM, app cũ không đổi một byte hành vi.
            ram["xuatSongSong"] = ramtran.so_luong_xuat_song_song_hieu_luc()
            try:
                from retouch import masks as _masks
                ram["tranTongBytes"] = int(_masks._TRAN_TONG_BYTES)
            except Exception:
                ram["tranTongBytes"] = None
        except Exception:
            ram = None
        # `healVan` (HM-RT-12): heal stroke nhận `mode:"van"` — vá GIỮ VÂN DA bằng lõi C
        # `retouch/native/libheal.dylib`. Khai THEO THƯ VIỆN, không cứng: bản cài thiếu dylib (hoặc
        # máy không phải macOS arm64) thì engine rơi nét `van` về `quick` — cùng cái bẫy «nút sống,
        # engine làm việc khác trong im lặng» của `healNen`/`healMove`, nên nút PHẢI mờ khi vắng cờ.
        try:
            from retouch import heal_van
            co_van = ["healVan"] if heal_van.kha_dung() else []
        except Exception:                                  # noqa: BLE001 — /health phải trả lời được
            co_van = []
        # ĐỊNH DANH BỘ DÒ QUỸ ĐẠO (R06/F4b): app ghép nó vào con dấu clip của lô bản dọc bám mặt —
        # engine đổi model/phiên bản/hằng lấy mẫu ⇒ clip đã cắt thành «cũ». Trường CỘNG THÊM; `null`
        # khi máy không dò được (thiếu model/mediapipe) — cùng hợp đồng «/health trả lời được trên máy
        # cài hỏng».
        try:
            from retouch import mat_khung
            dd = mat_khung.dinh_danh_quy_dao()
            dinh_danh_quy_dao = dd["id"] if dd else None
        except Exception:                                  # noqa: BLE001 — /health phải trả lời được
            dinh_danh_quy_dao = None
        self._json(200, {
            "ok": not missing, "app": APP, "version": VERSION, "apiVersion": API_VERSION,
            "matQuyDaoDinhDanh": dinh_danh_quy_dao,
            "ram": ram,
            "missing": missing, "platform": sys.platform,
            # SH-10: mã build do vỏ app truyền qua env SKY_BUILD (lib.rs) — app đối chiếu
            # với build của chính nó để phát hiện engine cũ còn chạy sau khi cài đè. Dev
            # chạy tay không có env → None, app coi là «không rõ», không phải lệch.
            "build": os.environ.get("SKY_BUILD"),
            # Lời khai GPU ở trên — `null` = máy cài hỏng tới mức không nạp nổi retouch/*.
            "gpu": gpu,
            # CỜ KHẢ NĂNG — app đọc mảng này để mở/đóng hàng rào theo ĐÚNG bản engine đang
            # chạy, thay vì đoán qua chuỗi version hay dò từng route. Engine cũ không có
            # trường này, và app phải coi VẮNG MẶT là «không làm được»:
            #   outName      `render_file` đọc `photo["outName"]` (tên riêng từng ảnh, H4).
            #                Thiếu cờ mà app vẫn thả khuôn tự do là engine cũ bỏ qua outName
            #                và dựng tên bằng suffix — lô ra mang tên khác hẳn bản xem trước,
            #                tệ nhất (suffix rỗng + outputDir là thư mục ảnh) là ĐÈ ảnh gốc.
            #   designLayer  route `POST /design/layer` có mặt. Phép dò `designLayerSupported()`
            #                phía app vẫn chạy với engine không cờ — đây chỉ là câu trả lời
            #                rẻ hơn, không thay thế phép dò.
            #   collage      `render_file` hiểu phần tử `photos[i].collage` (N ảnh → MỘT file,
            #                03/08). Thiếu cờ mà app vẫn gửi là engine cũ ném KeyError 'path'
            #                giữa lô — app phải giấu nút xuất collage khi vắng cờ này.
            #   canvas       `render_file` hiểu phần tử `photos[i].canvas` (tài liệu «Tạo mới
            #                từ đầu», 07/08: nền phẳng/trong suốt/chuyển sắc + lớp design,
            #                KHÔNG có ảnh gốc). Vắng cờ thì app phải giấu nút xuất canvas —
            #                engine cũ ném KeyError 'path' y hệt ca collage.
            #   regionXray   route `POST /reshape/region` có mặt (soi vùng slider bóp mặt).
            #                Vắng cờ thì app phải giấu nút soi vùng — engine cũ trả 404 và
            #                một overlay không bao giờ hiện trông y hệt "tính năng hỏng".
            #   reveal       POST /reveal — mở Finder tại file/thư mục vừa xuất. Vắng cờ thì
            #                nút «Mở thư mục» rơi về copy đường dẫn như trước.
            #   pickFolder   POST /pick-folder — hộp chọn thư mục hệ thống qua engine, cho
            #                bản trình duyệt (webview không lấy được đường dẫn tuyệt đối).
            #   cache        GET /cache + POST /cache/drop (20/08) — đọc và nhả bộ đệm RAM.
            #                Vắng cờ thì thẻ «Giải phóng dung lượng» giấu hàng RAM đi thay vì
            #                hiện một nút ăn 404: engine cũ vẫn chạy được với app mới.
            #   tiff16       `render_file` hiểu `format:"tiff"` — TIFF 16-bit LZW + ICC sRGB
            #                (EN-08 đợt 1, 22/08). Vắng cờ thì app giấu lựa chọn TIFF.
            #   jpegChroma   `settings.jpegChroma` "444"|"420" (EN-07, 22/08); vắng cài đặt
            #                thì engine tự 4:4:4 khi quality ≥ 90.
            #   cancelInPhoto huỷ lô có hiệu lực GIỮA một ảnh (EN-06, 22/08) — app có thể
            #                hiện «đang dừng…» thay vì chờ hết ảnh.
            #   lutThumbs    route `POST /lut/thumbs` có mặt (RT-10, 22/08) — ô mẫu LUT dựng
            #                trên MẶT của ảnh đang mở. Vắng cờ thì bảng chọn phải giữ nguyên
            #                311 ảnh demo nung sẵn trong `app/public/lut-thumbs/`; gọi liều
            #                rồi ăn 404 chỉ đổi một bảng đúng-nhưng-chung lấy một bảng trống.
            #   kenhXuat     `settings.kenh[]` — MỘT lần chạy pipeline, N lần ghi theo kênh
            #                (P2-A, 23/08). Vắng cờ thì app phải GIẤU hẳn khuôn nhiều kênh:
            #                engine cũ bỏ qua trường lạ và sẽ ghi đúng MỘT file mỗi ảnh theo
            #                settings cấp lô — tức giao thiếu bốn kênh trong im lặng.
            #   albumPdf     route `POST /album/pdf` có mặt (mục 9, phiên 3) — ghép JPG từng
            #                trang thành PDF nhiều trang 300 DPI. Vắng cờ thì app phải DỪNG
            #                TRƯỚC khi render 30 trang: gọi liều là ăn 404 sau mười phút chờ,
            #                đúng lúc người dùng tưởng mình sắp có file gửi nhà in.
            #   doNhip       route `POST /nhip` có mặt (mũi C, 23/08) — dò BPM + mốc nhịp cho
            #                «Dựng highlight» của Fast Cut. Vắng cờ thì nút phải MỜ kèm một câu
            #                lý do, KHÔNG gọi liều: engine cũ trả 404 và một nút bấm-không-ra-gì
            #                trông y hệt một tính năng hỏng (cùng lý lẽ với `lutThumbs`). Fast
            #                Cut vẫn chạy đủ như thường khi vắng cờ — highlight là công cụ của
            #                bước CUSTOM, không nằm trên đường render.
            #   exifOut      `settings.exifOut` và `settings.kenh[i].exifOut` nhận
            #                "copy"|"sach"|"strip" (mũi X, 23/08) — chặn MakerNote + số seri
            #                thân máy/ống kính + GPS rò ra ảnh giao khách. Vắng cờ thì engine
            #                CŨ bỏ qua trường lạ và chép EXIF nguyên văn: app phải nói ra điều
            #                đó chứ KHÔNG được hiện một công tắc «Sạch» rồi giao ảnh vẫn mang
            #                seri máy. Đây là loại hứa suông tệ nhất — người dùng tin là đã
            #                bịt, nên không bịt lại bằng cách khác.
            #   healNen      heal stroke nhận `mode:"nen"` — Xoá VẬT THỂ NỀN bằng LaMa theo Ô
            #                (ĐỢT 6 · V4, 26/08; `healing.MODES` + `inpaint_lama.inpaint_lon_vao`).
            #                Vắng cờ thì nút «Object» phải MỜ kèm lý do: engine CŨ gặp `mode`
            #                lạ là rơi về `quick` (Telea) TRONG IM LẶNG — người dùng khoanh
            #                «xoá người lạ» và nhận về một vệt khuếch tán, không lời nào báo
            #                (hợp đồng với `app/src/lib/healTools.ts` HEAL_OBJECT_FEATURE).
            #   healMove     heal stroke nhận `mode:"move"` — DỜI VẬT THỂ (RT-03, 18/09;
            #                `healing._move_patch`): một nét chụp vật ở nguồn, lấp lỗ bằng đúng
            #                đường LaMa của `nen`, rồi đắp vật vào đích. Cùng cái bẫy với
            #                `healNen` ngay trên và tệ hơn một bậc: engine CŨ gặp `mode` lạ là
            #                rơi về `quick`, nên người dùng khoanh một vật, kéo nó đi, và nhận
            #                về một vệt khuếch tán Telea NGAY TRONG vùng khoanh với vật vẫn nằm
            #                nguyên chỗ cũ — không lỗi, không nút mờ. Nút «Dời» PHẢI tắt khi
            #                vắng cờ (hợp đồng với `app/src/lib/healTools.ts`).
            #   upscale      `settings.upscale` nhận 2|4 — phóng to bằng Real-ESRGAN theo Ô
            #                (04/09; `retouch/upscale.py` + `pipeline._phong_to_ai`), kèm route
            #                `GET /upscale` cho biết tỉ lệ nào ĐÃ CÓ TRỌNG SỐ. Vắng cờ thì hộp
            #                thoại Xuất phải GIẤU hẳn hàng «Phóng to»: engine CŨ bỏ qua trường
            #                lạ và giao đúng bộ ảnh khổ cũ TRONG IM LẶNG — người dùng chọn ×4,
            #                chờ hết lô, rồi phải tự đi đo khổ file mới biết là không có gì xảy
            #                ra. Cùng loại hứa suông với `kenhXuat`, nên cùng cách rào.
            #                Cờ này nói ENGINE BIẾT LÀM, KHÔNG nói «đã có trọng số» — hai câu
            #                khác nhau, và câu thứ hai là việc của `GET /upscale`, vì trọng số
            #                nằm ngoài bản cài và Đại ca xoá được bất cứ lúc nào.
            #   detect       `POST /detect` trả HỘP vật thể (04/09; `retouch/detect.py`, YOLOX
            #                Apache-2.0). Vắng cờ thì tab AI phải GIẤU nút «Dò vật thể»: engine
            #                CŨ trả 404 cho một route nó chưa biết, và một nút luôn ra lỗi đỏ
            #                thì tệ hơn một nút không có. Cờ này nói ENGINE BIẾT LÀM, KHÔNG nói
            #                «đã có trọng số» — câu sau là việc của `GET /detect`, cùng lẽ với
            #                cặp `upscale` ngay trên.
            #   faceRestore  `params.restore.face_detail` / `.skin_detail` nhận 0..100 — phục hồi
            #                chi tiết khuôn mặt & da bằng RestoreFormer (04/09;
            #                `retouch/face_restore.py` + `pipeline._portrait`). Vắng cờ thì tab
            #                «Chỉnh chân dung» phải GIẤU hẳn nhóm «Phục hồi chi tiết»: engine CŨ
            #                nhận `params` lạ là `RetouchParams.from_dict` BỎ QUA khoá không biết
            #                (hợp đồng preset cũ↔mới của chính nó), nên hai thanh trượt kéo được,
            #                lưu vào preset, và không đổi một pixel nào — đúng loại «thanh câm»
            #                mà `PortraitPanel.tsx` đã đi chữa một đợt. Cờ này nói ENGINE BIẾT
            #                LÀM, KHÔNG nói «đã có trọng số» — câu sau app hỏi tầng Rust
            #                (`facerestore_kho_san_sang`), vì trọng số nằm ngoài bản cài.
            #   segment      `POST /segment` trả MẶT NẠ ôm sát vật cho một gợi ý — một điểm,
            #                nhiều điểm dương/âm, hoặc một hộp (04/09 chiều;
            #                `retouch/segment_anything.py`, SAM 2.1 tiny Apache-2.0). Vắng cờ
            #                thì tab AI phải GIẤU nút «Chỉ để chọn»: engine CŨ trả 404 cho route
            #                nó chưa biết. Cùng cặp cờ-và-route với `detect` ngay trên: cờ này
            #                nói ENGINE BIẾT LÀM, `GET /segment` nói ĐÃ CÓ TRỌNG SỐ.
            #   ground       `POST /ground` trả HỘP cho một CÂU CHỮ («glasses . microphone»)
            #                (05/09; `retouch/ground.py`, Grounding DINO tiny Apache-2.0) — cái
            #                80 lớp COCO của `detect` không có. Vắng cờ thì tab AI phải GIẤU ô
            #                «Tìm gì?»: engine CŨ trả 404. Cùng cặp cờ-và-route với `detect` và
            #                `segment`: cờ này nói ENGINE BIẾT LÀM, `GET /ground` nói ĐÃ CÓ
            #                TRỌNG SỐ (719 MB, nằm ngoài bản cài).
            "features": ["outName", "doNhip", "designLayer", "collage", "canvas", "regionXray",
                         "reveal", "pickFolder", "cache",
                         "tiff16", "jpegChroma", "cancelInPhoto", "lutThumbs", "kenhXuat",
                         "albumPdf", "exifOut", "healNen", "healMove", "upscale", "detect", "faceRestore",
                         "relight", "segment", "ground", "hairMasks",
                         # `maskGuard` (18/09, MASK-01): `/hair/masks` biết lớp «guard» — chốt
                         # chặn tự động của các phép dọn da. App cũ không hỏi, engine cũ không khai.
                         "maskGuard",
                         # `anhClip` (HM-AI-05): `POST /anh-clip` chuẩn hoá ảnh cho clip ảnh
                         # của Fast Cut. Vắng cờ ⇒ Fast Cut nói «cập nhật engine», không gọi mù.
                         "anhClip",
                         # `lamNetXuat` (HM-RT-03): `settings.lamNetXuat` + `kenh[i].lamNetXuat`
                         # ∈ tat|web|in — làm nét đầu ra khi xuất khổ nhỏ. Vắng cờ thì hộp thoại
                         # Xuất GIẤU hàng «Làm nét đầu ra»: engine cũ bỏ qua trường lạ và giao ảnh
                         # mềm như cũ TRONG IM LẶNG — cùng loại hứa suông với `upscale`.
                         "lamNetXuat",
                         # `nrWavelet` (HM-RT-22): `params.noise.chroma_method = "wavelet"` +
                         # `params.noise.impulse` 0..100. Vắng cờ thì nhóm Khử nhiễu GIẤU hai hàng mới:
                         # engine cũ `from_dict` bỏ qua khoá lạ ⇒ hai núm kéo được mà không đổi pixel —
                         # đúng loại «thanh câm» của `faceRestore`. Thuần numpy/cv2 ⇒ khai CỨNG.
                         "nrWavelet",
                         # `defringe` (HM-RT-23): `params.noise.defringe` + `defringe_radius` —
                         # khử viền màu tím/lục quanh mép tương phản cao, bảo vệ da và môi.
                         "defringe",
                         # `wbPick` (HM-RT-01): `POST /wb/pick` — ống hút cân bằng trắng.
                         # Vắng cờ thì nút ống hút ở tab Màu MỜ: engine cũ trả 404.
                         "wbPick",
                         # `loXuatBen` (HM-KT-05): `settings.soLo` ghi sổ lô bền + ba route
                         # `/jobs/do-dang`. Vắng cờ thì app KHÔNG hỏi lô dở (engine cũ trả 404).
                         "loXuatBen",
                         # `exifLo` (HM-RT-26): `POST /exif` đọc thẻ cả lô (RAW .CR3/.CR2/.NEF/
                         # .ARW + seri thân máy). Vắng cờ thì luật «EXIF → preset» KHÔNG chạy.
                         "exifLo",
                         # `matKhung` (HM-AI-07): `POST /mat-khung` hộp mặt trên một khung
                         # clip — Ken Burns bám mặt. Vắng cờ ⇒ preset hướng vào giữa khung.
                         "matKhung",
                         # `matQuyDao` (HM-AI-22): `POST /mat-quy-dao` mẫu mặt 5 khung/s trên
                         # một đoạn — bản dọc bám mặt. Vắng cờ ⇒ cửa sổ đứng giữa khung, app báo.
                         "matQuyDao",
                         # `tatPick` (HM-RT-09): `POST /tat/pick` — kéo trực tiếp trên ảnh ở
                         # HSL/Curves. Vắng cờ thì hai nút TAT MỜ: engine cũ trả 404.
                         "tatPick",
                         # `previewHuy` (HM-KT-06): `/preview` nhận `theHe` + route `POST /preview-huy`
                         # cắt lượt lỗi thời ở ranh bước. Vắng cờ ⇒ app KHÔNG gửi lệnh huỷ (engine cũ trả 404)
                         # và giữ đường cũ: chờ khung lỗi thời tính xong.
                         "previewHuy",
                         # `levelsAuto` · `levelsPick` (HM-RT-10/11): `POST /levels/auto` (tự cân
                         # ba chế độ) và `POST /levels/pick` (ống hút đen/xám/trắng) — cả hai trả NHÓM
                         # Levels (bốn bộ, `params.LevelsKenh`), app ghi vào thanh. Vắng cờ ⇒ hàng «Tự động»
                         # và ba ống hút của nhóm Levels MỜ (engine cũ trả 404, và không biết ba bộ kênh).
                         "levelsAuto",
                         "levelsPick",
                         # `goiYLoc` (HM-AI-04): `POST /cull` chấm gợi ý lọc ảnh (mắt nhắm ·
                         # mờ nét · sai sáng) trên hàng job RIÊNG. Vắng cờ thì dải phim GIẤU mục
                         # «Tìm ảnh nên xem lại»: engine cũ trả 404.
                         "goiYLoc",
                         # `matNaNguoi` (HM-AI-27): `POST /mat-na-nguoi` tách người theo video
                         # (model selfie sẵn có) thành chuỗi PNG cho mặt nạ clip «Người» của Fast
                         # Cut, hàng job RIÊNG. Vắng cờ thì nút «Người» trong bảng clip MỜ.
                         "matNaNguoi",
                         # `toneMatch` (HM-RT-18): `POST /tone/match` — khớp tông theo ảnh mẫu, trả
                         # ĐIỂM đường RGB + chế độ áp (`CurveParams.rgb`/`mode`), app ghi vào đường cong. Vắng
                         # cờ ⇒ hàng «Khớp tông theo ảnh mẫu» của nhóm Curves MỜ (engine cũ trả 404).
                         "toneMatch",
                         # `matNaVat` (HM-AI-15 ≡ HM-FC-29): `POST /mat-na-vat` bám một vật qua các
                         # khung bằng SAM 2.1 (điểm chấm trên MỘT khung) thành chuỗi PNG cùng hình
                         # «Người». Cờ nói ENGINE BIẾT LÀM; `GET /segment` nói ĐÃ CÓ TRỌNG SỐ — app
                         # hỏi cả hai trước khi mở nút «Vật» (thiếu ⇒ nút mờ + lý do).
                         "matNaVat",
                         # `hoanThienMuon` (HM-RT-05 + HM-RT-31): nhóm `bw` (đen trắng sáu
                         # kênh) + `color.lut_stage = "cuoi"` (look cuối chuỗi) ở bước hoàn thiện
                         # muộn. Vắng cờ thì app GIẤU nhóm «Đen trắng» và công tắc «Áp look cuối
                         # chuỗi»: engine cũ bỏ qua khoá lạ ⇒ thanh câm. Thuần numpy ⇒ khai CỨNG.
                         "hoanThienMuon",
                         # `nhaModel` (HM-AI-13): `POST /models/giu` + `/cache/drop` nhả model
                         # rảnh (`modelBytes`). Vắng cờ thì tab Phông nền KHÔNG xin giữ BiRefNet
                         # (engine cũ trả 404 mỗi phút — tiếng ồn vô ích trong log).
                         "nhaModel",
                         # `loKhongApp` (HM-KT-21): `GET /lo-khong-app` + `tools/sky_lo.py` (lô áp
                         # preset rồi xuất không mở app, thư mục nóng). Vắng cờ ⇒ Config Hub không vẽ
                         # khối «Lô không mở app» (engine cũ không có lệnh để chép).
                         "loKhongApp",
                         # `toneLocal` (HM-RT-07): bảy trường `color.local_*`/`color.toneeq_*` +
                         # `POST /tone/bands`. Vắng cờ thì tab Màu GIẤU nhóm «Tông cục bộ»: engine cũ
                         # `from_dict` bỏ qua khoá lạ ⇒ bảy thanh câm. Thuần numpy/cv2 ⇒ khai CỨNG.
                         "toneLocal",
                         # `localAdj` (HM-RT-08): `local.layers` — lớp chỉnh cục bộ gradient/tròn,
                         # mỗi lớp bốn thanh riêng. Vắng cờ thì tab Màu GIẤU nhóm «Chỉnh cục bộ»: engine cũ
                         # `from_dict` bỏ qua khoá lạ ⇒ lớp câm. Thuần numpy ⇒ khai CỨNG.
                         "localAdj",
                         # `sharpenRld` (HM-RT-20): `sharpen.method = "rld"` (giải chập RL) +
                         # `sharpen.threshold` + `sharpen.halo`. Vắng cờ thì nhóm Làm nét GIẤU ba hàng
                         # mới: engine cũ `from_dict` bỏ qua khoá lạ ⇒ núm câm. Thuần numpy/cv2 ⇒ CỨNG.
                         "sharpenRld",
                         # `skinCbdl` (HM-RT-21): `skin.smooth_method = "cbdl"` (mịn da đa tầng) +
                         # `skin.cbdl_fine/mid/coarse`. Vắng cờ thì nhóm Skin Retouching GIẤU hàng chọn
                         # phương pháp: engine cũ bỏ qua khoá lạ ⇒ chọn «Đa tầng» mà ảnh vẫn tách tần số.
                         # Thuần numpy/cv2 ⇒ khai CỨNG.
                         "skinCbdl",
                         # `iccDich` (HM-RT-35): `POST /icc/profile` + `POST /icc/proof` (xem thử in + mặt nạ
                         # ngoài gamut trên khung Sau) và khoá `icc` của `POST /album/pdf` (chuyển trang sang hồ sơ
                         # đích). Vắng cờ thì app GIẤU hàng «Xem thử in» và mục hồ sơ đích của hộp Xuất album.
                         # LittleCMS qua Pillow ImageCms (đã có) ⇒ khai CỨNG.
                         "iccDich",
                         # `iccNhung` (W06, 25/09): PDF album có hồ sơ đích thì hồ sơ NẰM TRONG file — ảnh
                         # `/ICCBased`, hồ sơ lớp máy in thêm `/OutputIntents` GTS_PDFX (`retouch/pdf_icc.py`).
                         # Vắng cờ (engine 24/09) thì hộp Xuất album giữ câu «hồ sơ không được nhúng». Trình ghi
                         # tự viết, không thư viện ⇒ khai CỨNG.
                         "iccNhung"] + co_van,
            # Kho LUT — xem _lut_root(). `null` = không tìm thấy, app dùng đường dự phòng.
            "lutRoot": _lut_root(),
            "hint": "python engine/bootstrap.py" if missing else None,
        })

    def _heal_cost(self) -> None:
        """
        Dự báo thời gian cho nút "xoá bằng AI" — UI hiện con số NÀY, không giữ hằng số riêng.

        VÌ SAO LÀ MỘT ENDPOINT chứ không hai hằng số trong `PortraitPanel.tsx`: một bảng số chép ở
        UI là nguồn sự thật thứ hai, và ở đây con số còn phụ thuộc TRẠNG THÁI LÚC CHẠY chứ không chỉ
        phụ thuộc máy —

          · `model_loaded`  lượt AI đầu tiên của một tiến trình engine phải trả thêm ~2.7 s phí
                            nạp ONNX; từ lượt thứ hai thì không. Giao diện KHÔNG có cách nào tự
                            biết engine đã nạp chưa (engine có thể vừa khởi động lại dưới chân
                            nó), nên đoán từ phía UI là đoán mù.
          · `last_ai_ms`    lượt gần nhất ĐO ĐƯỢC trên chính máy này. Con số điển hình 2 082 ms
                            đo trên máy làm việc 01/08; một máy khác cho số khác, và một cái nút
                            hứa sai còn tệ hơn một cái nút không hứa gì.
          · `model_available` không có file model thì nút AI không nên hứa gì cả.

        Panel gọi lại sau MỖI lượt render xong, đúng lúc `model_loaded` có thể vừa lật.
        """
        from retouch import healing
        self._json(200, healing.cost_estimate(None))

    def _tuning_get(self) -> None:
        """
        Bảng núm thuật toán — Control Center render TRỰC TIẾP từ đây.

        Trả cả `schema` (nhãn, khoảng, đơn vị, giải thích) lẫn `values` (giá trị hiện tại),
        nên thêm một núm mới ở `tuning.py` là Control Center tự có thêm một hàng, không phải
        sửa một dòng UI nào.
        """
        from retouch.tuning import EngineTuning
        cfg = _tuning_path()
        cur = EngineTuning.load(cfg) if cfg.exists() else EngineTuning()
        self._json(200, {"schema": EngineTuning.schema(), "values": json.loads(cur.to_json()),
                         "groups": EngineTuning.groups_meta()})

    def _registry_get(self) -> None:
        """
        Sổ đăng ký engine — Trung tâm cấu hình dựng bố cục 23 nhóm từ đây.

        Cố ý KHÔNG kèm giá trị núm lẫn dải min/max: hai thứ đó đi ra qua `/tuning`, và giao
        diện ghép hai bảng bằng `key`. Một con số nằm ở hai endpoint là hai con số sẽ lệch
        nhau vào ngày ai đó sửa một bên.

        Trạng thái model được ĐO ở đây (file có trên đĩa không, bao nhiêu byte) chứ không khai
        cứng trong sổ — xoá một file model giữa phiên thì lần gọi sau phải nói ra ngay.
        """
        from retouch import registry
        self._json(200, registry.snapshot())

    def _tuning_put(self) -> None:
        self._tuning_luu(self._body().get("values", {}), nguon="luu")

    def _tuning_luu(self, raw: dict, *, nguon: str, tu_ban: int | None = None) -> None:
        """
        MỘT đường ghi `tuning.json` cho cả «Lưu» (`PUT /tuning`) lẫn «Quay lại bản k»
        (`POST /tuning/revert`) — quay lại là một lần LƯU mang nội dung cũ, nên nó phải đi qua
        đúng các bước của lần lưu: kẹp biên, vứt phiên, áp công tắc GPU. Hai hàm song song là
        ngày nào đó một bên quên `drop_sessions` và ảnh trên màn là ảnh của cấu hình trước.
        """
        from retouch.tuning import EngineTuning
        t = EngineTuning.from_dict(raw if isinstance(raw, dict) else {})   # tự kẹp vào khoảng hợp lệ
        cfg = _tuning_path()
        # HM-KT-19: đọc bản TRƯỚC, ghi file, nối sổ — cả ba dưới một khoá (xem `lich_su_cau_hinh`).
        with lich_su.KHOA:
            truoc = _tuning_values_tren_dia(cfg)
            t.save(cfg)
            ban = _ghi_lich_su(_tuning_lich_su_path(), truoc=truoc, sau=json.loads(t.to_json()),
                              nguon=nguon, tu_ban=tu_ban)
        # Vứt các phiên đang giữ kết quả cũ. Không có dòng này thì lưu xong, ảnh trên màn hình
        # vẫn là ảnh dựng bằng cấu hình TRƯỚC — người dùng vặn núm, thấy không đổi gì, rồi kết
        # luận núm hỏng. Phía app từng phải lách bằng cách nhích một tham số vô hại (1600↔1601)
        # để ép dựng lại; đó là thủ thuật, và thủ thuật thì có ngày quên.
        from retouch import pipeline                      # nạp trễ, cùng lý do với render_file
        dropped, _ = pipeline.drop_sessions()             # byte nhả thật chỉ /cache/drop cần
        # CÔNG TẮC GPU ĐOẠN MÀU ăn ngay ở khung kế — xem `_ap_gpu_mau_tu_cau_hinh`. Đặt SAU
        # `drop_sessions` có chủ đích: ô nhớ của phiên có nhãn «đã tính trên GPU chưa» trong
        # khoá (`color._doan_qua_memo`), nên vứt ô trước rồi mới đổi đường là không còn một
        # mục nào của đường cũ chờ sẵn để trúng.
        gpu_mau = _ap_gpu_mau_tu_cau_hinh()
        _ap_nha_model_tu_cau_hinh()                       # HM-AI-13: hạn rảnh ăn ngay, khỏi khởi động lại
        self._json(200, {"saved": True, "values": json.loads(t.to_json()),
                         "sessions_dropped": dropped, "gpuMau": gpu_mau, "lichSu": ban})

    # ── LỊCH SỬ tuning (HM-KT-19) ────────────────────────────────────────────────────────────
    def _tuning_history(self) -> None:
        """Các bản đã lưu của `tuning.json`, mới → cũ. Không kèm nội dung — xem `tom_tat`."""
        hien = _tuning_values_tren_dia(_tuning_path())
        self._json(200, {"ban": lich_su.tom_tat(_tuning_lich_su_path(), hien),
                         "tran": lich_su.TRAN_DONG})

    def _tuning_revert(self) -> None:
        """Quay lại bản `ban` = LƯU MỘT BẢN MỚI mang nội dung của nó (bản đang dùng còn trong sổ)."""
        ban = self._body().get("ban")
        if not isinstance(ban, int) or isinstance(ban, bool):
            return self._err(400, "'ban' phải là số nguyên")
        rec = lich_su.lay_ban(_tuning_lich_su_path(), ban)
        if rec is None:
            return self._err(404, f"không có bản {ban} trong lịch sử cấu hình")
        if not isinstance(rec.get("sau"), dict):
            return self._err(400, f"bản {ban} không có nội dung để quay lại")
        return self._tuning_luu(rec["sau"], nguon="quay-lai", tu_ban=ban)

    #: Chặn trên cho MỘT lần dò nhịp. 10 phút PCM mono f32 @22050 Hz = 52,9 MB; 64 MB là biên
    #: rộng cho một bài dài bất thường mà vẫn chặn được một app hỏng đẩy cả file WAV gốc lên.
    #: Trần 10 phút còn được canh lần nữa ở phía app (`nhipService.ts`) — hai cửa, vì cửa app
    #: cho được câu tiếng người TRƯỚC khi giải mã 53 MB, còn cửa này là cửa không lách được.
    NHIP_MAX_BYTES = 64 * 1024 * 1024

    def _do_nhip(self) -> None:
        """
        PCM mono f32le THÔ → BPM + mốc nhịp. Nền của «Highlight tự động» bên Fast Cut (mũi C).

        THÂN MỎNG THEO ĐÚNG LỆ CỦA FILE NÀY: đọc body, kiểm SỚM, gọi `retouch/nhip.py`, trả
        JSON. Không một dòng DSP nào ở đây — thuật toán, hằng số và bảng đo nằm trọn trong
        module ấy, để `pytest engine/tests/test_nhip.py` kiểm được thứ thật mà không cần dựng
        một máy chủ HTTP.

        VÌ SAO BODY THÔ CHỨ KHÔNG PHẢI JSON: cùng lý lẽ đã ghi ở `_design_layer` — một bài 4
        phút là 21 MB float, base64 hoá thành 28 MB chuỗi mà cả hai đầu phải giữ nguyên trong
        RAM để phân tích. `?sr=` đi trong query string chứ không phải header tuỳ biến: header
        tuỳ biến kéo theo một lượt preflight CORS và một danh sách phải khớp ở đầu kia.

        VÌ SAO ENGINE KHÔNG TỰ ĐỌC FILE NHẠC: đường đọc + giải mã đã có sẵn trong webview
        (`asset://` + `OfflineAudioContext`, CSP đã cho phép) nên thêm một đường giải mã thứ
        hai ở đây là hai bộ giải mã cho một việc — và cái thứ hai sẽ cần ffmpeg, tức cần đụng
        `ffmpegArgs.ts`, tức làm lệch fixture argv byte-một của Cut. Không đáng.
        """
        try:
            sr = int((parse_qs(urlparse(self.path).query).get("sr") or ["22050"])[0])
        except ValueError:
            return self._err(400, "'sr' phải là số nguyên")
        # Dưới 8 kHz thì dải trống/bass đã bị cắt mất và onset envelope đo trên một tín hiệu
        # khác; trên 48 kHz thì người gọi đang gửi thừa gấp đôi dữ liệu cho cùng một kết quả.
        if not (8000 <= sr <= 48000):
            return self._err(400, f"'sr' phải trong 8000..48000 (nhận {sr})")

        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return self._err(400, "'Content-Length' không hợp lệ")
        if size <= 0:
            return self._err(400, "body rỗng")
        if size % 4 != 0:
            return self._err(400, f"body phải là f32le nên độ dài phải chia hết cho 4 (nhận {size})")
        if size > self.NHIP_MAX_BYTES:
            return self._err(413, f"đoạn nhạc quá dài ({size / 1e6:.0f} MB PCM) — trần 10 phút")

        data = self._doc_body(size)
        if len(data) != size:
            return self._err(400, "body ngắn hơn 'Content-Length'")

        import numpy as np                                # nạp trễ, cùng lệ với render_file
        from retouch import nhip

        pcm = np.frombuffer(data, dtype="<f4")
        self._json(200, nhip.phan_tich(pcm, sr))

    def _anh_clip(self) -> None:
        """
        `{path, canh}` → `{path, width, height, reused, dir}` — ảnh đã chuẩn hoá cho clip ảnh Fast Cut.

        THÂN MỎNG theo lệ file này: kiểm SỚM, gọi `retouch/anh_clip.py`, trả JSON. Thư mục ra là
        `<config>/anh-clip` — GHI ĐƯỢC ở bản cài (xem `_config_root`) và KHÔNG tự xoá lúc thoát: MP4
        clip ảnh (Fast Cut ghi cạnh bản PNG, cùng thư mục `dir`) là NGUỒN mà file dự án trỏ tới, mất
        nó là dự án mở lại thiếu nguồn. Bản PNG trung gian thì module tự dọn sau một tuần.

        Chỉ nhận đuôi ảnh engine đọc được (`IMAGE_EXT`) — route nhận đường tự do, và trả lời
        «không đọc được» cho một file tuỳ ý trên máy tốt hơn là thử giải mã nó.
        """
        from retouch import anh_clip

        b = self._body()
        duong = b.get("path")
        if not duong or not isinstance(duong, str):
            return self._err(400, "thiếu 'path'")
        if Path(duong).suffix.lower() not in self.IMAGE_EXT:
            return self._err(400, f"không phải ảnh engine đọc được: {Path(duong).name}")
        try:
            canh = int(b.get("canh") or 1920)
        except (TypeError, ValueError):
            return self._err(400, "'canh' phải là số nguyên")
        thu_muc = _config_root() / "anh-clip"
        try:
            kq = anh_clip.chuan_hoa(duong, canh, thu_muc)
        except FileNotFoundError as e:
            return self._err(404, str(e))
        except ValueError as e:
            return self._err(400, str(e))
        except RuntimeError as e:
            return self._err(500, str(e))
        kq["dir"] = str(thu_muc)
        self._json(200, kq)

    def _mat_khung(self) -> None:
        """
        `{path, giay?}` → `{width, height, faces: [{box, ipd}]}` — hộp mặt 0..1 trên MỘT khung.

        THÂN MỎNG: kiểm SỚM, gọi `retouch/mat_khung.py`. Nhận ảnh (`IMAGE_EXT`) lẫn video — Fast Cut
        dò trên khung của chính MP4 clip ảnh (xem đầu module). Chỉ ĐỌC file, không ghi gì.
        """
        from retouch import mat_khung

        b = self._body()
        duong = b.get("path")
        if not duong or not isinstance(duong, str):
            return self._err(400, "thiếu 'path'")
        try:
            giay = max(0.0, float(b.get("giay") or 0.0))
        except (TypeError, ValueError):
            return self._err(400, "'giay' phải là số")
        try:
            kq = mat_khung.do_mat(duong, giay)
        except FileNotFoundError as e:
            return self._err(404, str(e))
        except RuntimeError as e:
            return self._err(500, str(e))
        self._json(200, kq)

    def _mat_quy_dao(self) -> None:
        """
        `{path, batDau, ketThuc}` → `{width, height, fps, mau: [{t, faces}]}` — mẫu mặt đều 5 khung/s trên
        một đoạn nguồn (HM-AI-22). THÂN MỎNG như `_mat_khung`: kiểm SỚM, gọi `retouch/mat_khung.py`. Chỉ
        ĐỌC file. Làm mượt/dựng quỹ đạo là việc của app (`core/banDoc.ts`), không ở đây.
        """
        from retouch import mat_khung

        b = self._body()
        duong = b.get("path")
        if not duong or not isinstance(duong, str):
            return self._err(400, "thiếu 'path'")
        try:
            bat_dau = max(0.0, float(b.get("batDau") or 0.0))
            ket_thuc = float(b.get("ketThuc"))
        except (TypeError, ValueError):
            return self._err(400, "'batDau'/'ketThuc' phải là số")
        if not ket_thuc > bat_dau:
            return self._err(400, "'ketThuc' phải lớn hơn 'batDau'")
        try:
            kq = mat_khung.quy_dao_mat(duong, bat_dau, ket_thuc)
        except FileNotFoundError as e:
            return self._err(404, str(e))
        except RuntimeError as e:
            return self._err(500, str(e))
        # Định danh bộ dò ĐÃ SINH mẫu này (R06/F4b) — app đóng nó vào con dấu clip, không đoán từ /health.
        dd = mat_khung.dinh_danh_quy_dao()
        kq["dinhDanh"] = dd["id"] if dd else None
        self._json(200, kq)

    def _mat_na_nguoi_post(self) -> None:
        """
        `POST /mat-na-nguoi {path, batDau, ketThuc}` → 202 + `job.public()` — xếp MỘT đoạn nguồn vào
        `MATNA_JOBS` (HM-AI-27). Theo dõi: `GET /mat-na-nguoi/{id}` (manifest ở `outputs[0]` khi `done`),
        `GET /mat-na-nguoi/{id}/events` (SSE), huỷ: `DELETE /mat-na-nguoi/{id}`. Kiểm SỚM ở đây (400/404
        ngay, không chờ hàng) — thân tính ở `retouch/mat_na_nguoi.py`. Chuỗi PNG ghi dưới
        `<config>/mat-na-nguoi/<khoá>/`, không tự xoá (dự án trỏ vào nó); đoạn đã tính ⇒ job xong ngay.
        """
        b = self._body()
        duong = b.get("path")
        if not duong or not isinstance(duong, str):
            return self._err(400, "thiếu 'path'")
        if not Path(duong).is_file():
            return self._err(404, f"Không tìm thấy file: {duong}")
        try:
            bat_dau = max(0.0, float(b.get("batDau") or 0.0))
            ket_thuc = float(b.get("ketThuc"))
        except (TypeError, ValueError):
            return self._err(400, "'batDau'/'ketThuc' phải là số")
        if not ket_thuc > bat_dau:
            return self._err(400, "'ketThuc' phải lớn hơn 'batDau'")
        from retouch import mat_na_nguoi
        if ket_thuc - bat_dau > mat_na_nguoi.TRAN_GIAY:
            return self._err(400, f"một đoạn tối đa {mat_na_nguoi.TRAN_GIAY:.0f} giây")
        job = Job(id=uuid.uuid4().hex[:12], photos=[{"path": duong, "batDau": bat_dau, "ketThuc": ket_thuc}],
                  settings={})
        MATNA_JOBS.add(job)
        self._json(202, job.public())

    def _mat_na_vat_post(self) -> None:
        """
        `POST /mat-na-vat {path, batDau, ketThuc, giay, diem: [[x,y]…], nhan: [1|0…]}` → 202 + `job.public()` —
        xếp MỘT lượt bám vật vào `MATNA_JOBS` (HM-AI-15 ≡ HM-FC-29). Theo dõi/huỷ qua `/mat-na-vat/{id}` (GET ·
        DELETE · `/events`), manifest ở `outputs[0]` khi `done` (thêm `loai/k0/matTu/matDen`). Kiểm SỚM: gợi ý
        hỏng/đoạn sai ⇒ 400, file thiếu ⇒ 404, chưa có trọng số SAM 2.1 ⇒ 409 (câu chỉ đường tải) — không xếp
        một job chắc chắn hỏng. Thân tính ở `retouch/mat_na_vat.py`; chuỗi ở `<config>/mat-na-vat/<khoá>/`.
        """
        from retouch import mat_na_vat
        from retouch import segment_anything as sam

        b = self._body()
        duong = b.get("path")
        if not duong or not isinstance(duong, str):
            return self._err(400, "thiếu 'path'")
        try:
            bat_dau = max(0.0, float(b.get("batDau") or 0.0))
            ket_thuc = float(b.get("ketThuc"))
        except (TypeError, ValueError):
            return self._err(400, "'batDau'/'ketThuc' phải là số")
        try:
            giay, diem, nhan = mat_na_vat.chuan_goi_y(b.get("giay"), b.get("diem"), b.get("nhan"))
            mat_na_vat.kiem_doan(duong, bat_dau, ket_thuc, giay)
        except FileNotFoundError as exc:
            return self._err(404, str(exc))
        except ValueError as exc:
            return self._err(400, str(exc))
        if not sam.co_model():
            return self._err(409, str(sam._thieu()))
        job = Job(id=uuid.uuid4().hex[:12], photos=[{"path": duong, "batDau": bat_dau, "ketThuc": ket_thuc,
                                                     "loai": "vat", "giay": giay, "diem": diem, "nhan": nhan}],
                  settings={})
        MATNA_JOBS.add(job)
        self._json(202, job.public())

    def _mat_na_vat_khung(self) -> None:
        """
        `POST /mat-na-vat/khung {path, batDau, giay, diem, nhan}` → 200 `{anh: "data:image/png;base64,…", w, h, giay,
        dienTich, diemSam, chon, tuNho, ms}` — mặt nạ của KHUNG ĐƯỢC CHẤM, chạy NGAY (chặn, không job — cùng lẽ
        `POST /segment`: ~0,7 s lần đầu mỗi khung, ~15 ms những lần chấm sau). Cùng khung/nhúng/luật với mẫu đầu
        của lượt bám (`mat_na_vat.xem_khung_dau`). 400 gợi ý hỏng · 404 file · 409 chưa có trọng số SAM 2.1.
        """
        import base64

        from retouch import mat_na_vat
        from retouch import segment_anything as sam

        b = self._body()
        duong = b.get("path")
        if not duong or not isinstance(duong, str):
            return self._err(400, "thiếu 'path'")
        try:
            bat_dau = max(0.0, float(b.get("batDau") or 0.0))
            kq = mat_na_vat.xem_khung_dau(duong, bat_dau, b.get("giay"), b.get("diem"), b.get("nhan"))
        except FileNotFoundError as exc:
            return self._err(404, str(exc))
        except sam.ThieuTrongSo as exc:
            return self._err(409, str(exc))
        except (TypeError, ValueError) as exc:
            return self._err(400, str(exc))
        except RuntimeError as exc:
            return self._err(422, str(exc))
        png = kq.pop("png")
        kq["anh"] = "data:image/png;base64," + base64.b64encode(png).decode("ascii")
        self._json(200, kq)

    def _cache_get(self) -> None:
        """
        Sổ sách RAM của engine — app đọc để HIỆN CON SỐ trước khi mời người dùng bấm dọn.

        Trước 20/08, `pipeline.drop_sessions()` chỉ có MỘT chỗ gọi: `PUT /tuning`. Tức muốn
        engine nhả RAM thì phải giả vờ lưu lại bảng núm — không có đường nào khác. Hai route
        này mở đúng cái cửa đó ra, không thêm gì.
        """
        from retouch import nha_model, pipeline           # nạp trễ, cùng lệ với _tuning_put
        # `modelAi` (HM-AI-13): khoá RIÊNG, không cộng vào `bytesHeld` — byte của phiên ONNX không
        # đếm được (§K6: đếm được thì mới nói được), chỉ ĐO được lúc nhả; tên cũ giữ nguyên nghĩa.
        # `footprintBytes` + `ngoaiPhien` (làn R, 26/09 — feedback sau 3.3 §A3): `phys_footprint` của CHÍNH tiến trình (đo,
        # `None` khi không đo được) và byte các ô sống ngoài `_SESSIONS` — để bàn đo ghép «ai giữ bao nhiêu» với RSS.
        self._json(200, {**pipeline.cache_stats(), "modelAi": nha_model.trang_thai(),
                         "modelHanGiay": nha_model.han_hien_tai(),
                         "footprintBytes": nha_model.footprint_bytes(),
                         "ngoaiPhien": pipeline.ngoai_session_bytes(),
                         # TAY-A11: ngân sách 480 MB là của trạng thái ỔN ĐỊNH (sau rảnh) — đỉnh đo báo RIÊNG, không chặn.
                         "phienOnDinh": pipeline.so_on_dinh(),
                         # TAY-A12: bậc áp lực bộ nhớ của máy (đo; `RETOUCH_AP_LUC_RAM` giả lập).
                         "apLucRam": ap_luc_ram.doc()})

    def _cache_drop(self) -> None:
        """
        Nhả mọi ô đệm cấp phiên. `bytes` là SỐ BYTE NHẢ THẬT — đo từng phiên NGAY TRƯỚC khi đổ
        ruột, và chỉ cộng phiên mà `Session.release()` thực sự đổ (audit 20/08: bản cũ lấy
        `bytesHeld + omemoBytes` của cache_stats TRƯỚC khi vứt, tức gộp cả phiên đang ghim /
        đang render mà release() bỏ qua cho GC dọn — người dùng bấm «Dọn RAM» đúng lúc một
        khung đang render thì thấy «đã giải phóng X MB» trong khi X MB đó vẫn nằm nguyên trong
        Activity Monitor; chưa kể omemoBytes vốn đã nằm trong bytesHeld nên còn cộng đúp).

        `drop_sessions()` đã bao gồm khung soi 1:1 (xem docstring của nó), nên ở đây không có
        lời gọi thứ hai — thêm một lời gọi «cho chắc» là chỗ để hai đường dọn lệch pha.

        KHÔNG đụng file trên đĩa: preset, tuning, `imported/` nằm ngoài tầm route
        này hoàn toàn. Cái duy nhất mất là kết quả tính lại được — ảnh đang mở render lại ~1 s.
        """
        from retouch import pipeline
        dropped, freed = pipeline.drop_sessions()
        # Nhúng SAM 2.1 nằm NGOÀI `pipeline` (nó là bộ nhớ đệm của một route, không phải của
        # đường render), nên nó phải được cộng vào đây bằng tay — 16 MiB/ảnh × tối đa 6 ảnh là
        # gần 100 MB mà nút «Dọn RAM» sẽ im lặng bỏ sót nếu quên dòng này. Import trong hàm, đúng
        # lệ mọi handler ảnh: module kéo theo cv2 + numpy.
        from retouch import segment_anything as sam
        freed += sam.xoa_nho()
        # Bám vật (HM-AI-15) giữ MỘT nhúng dùng chung giữa xem khung chấm và lượt bám — cùng loại byte.
        from retouch import mat_na_vat
        freed += mat_na_vat.xoa_nho()
        # HM-AI-13: nhả luôn model RẢNH (không ai đang mượn, không bị tab Phông nền giữ). `bytes`
        # giữ NGUYÊN nghĩa cũ (byte ô đệm ĐẾM được); byte model đi khoá riêng `modelBytes` vì nó
        # là footprint ĐO quanh từng `reset()` — hai loại số không cộng lẫn trong một tên (§K6).
        # `None` = máy không đo được footprint (không phải macOS), KHÔNG phải «0 byte».
        from retouch import nha_model
        nha = nha_model.quet(0)
        do_duoc = [d["bytes"] for d in nha if d["bytes"] is not None]
        self._json(200, {"sessionsDropped": dropped, "bytes": freed,
                         "modelsReleased": [d["ten"] for d in nha],
                         "modelBytes": (sum(do_duoc) if len(do_duoc) == len(nha) else None),
                         "after": pipeline.cache_stats()})

    def _models_giu(self) -> None:
        """
        `POST /models/giu {ten, giay}` — xin engine ĐỪNG nhả model `ten` trong `giay` giây tới
        (HM-AI-13). Tab Phông nền gia hạn cho `subject` (BiRefNet) mỗi phút khi đang mở. Hạn tự
        hết khi app thôi gia hạn — không có trạng thái treo nào cần ai dọn.
        """
        from retouch import nha_model
        b = self._body()
        ten = b.get("ten")
        if (not isinstance(ten, str) or not 1 <= len(ten) <= 40
                or any(c not in "abcdefghijklmnopqrstuvwxyz_" for c in ten)):
            return self._err(400, "'ten' phải là tên module model (chữ thường, gạch dưới)")
        try:
            giay = float(b.get("giay", nha_model.GIU_MAC_DINH_GIAY))
        except (TypeError, ValueError):
            return self._err(400, "'giay' phải là số")
        self._json(200, {"ten": ten, "giuGiay": round(nha_model.giu(ten, giay), 1)})

    # ── CẤP ĐỘ NHẬT KÝ ───────────────────────────────────────────────────────────────────────
    # Nhóm «Nhật ký» của sổ đăng ký có 0 núm và vì thế nằm trong câu «chưa kê: 9 nhóm» của Trung
    # tâm cấu hình. Nó KHÔNG cần một thanh trượt — nó cần đúng thứ nó vốn là: một cấp độ, một
    # đường dẫn, và một nút gom log. Đường dẫn + nút đã có; hai route này mở nốt cấp độ ra, và
    # mở bằng cách nối vào chính `nhatky.muc_hien_tai()` mà mọi dòng log đi qua — không phải một
    # bản sao thứ hai của cùng một sự thật.

    def _log_level_get(self) -> None:
        """Cấp độ đang hiệu lực + danh sách hợp lệ + có đang bị biến môi trường ép hay không."""
        _thu_muc_log()                              # đặt thư mục cấu hình cho `nhatky` — xem ở đó
        self._json(200, {
            "level": nhatky.ten_muc_hien_tai(),
            "levels": list(nhatky.TEN_MUC),
            "default": nhatky.MUC_MAC_DINH,
            "fromEnv": nhatky.muc_do_env(),
            "envName": nhatky.ENV_MUC,
        })

    def _log_level_put(self) -> None:
        """
        Lưu cấp độ mới và ÁP NGAY. Trả về đúng thứ `GET` trả, để app vẽ theo câu trả lời của
        engine chứ không theo state lạc quan của mình — cùng lệ với `PUT /tuning`.

        Biến môi trường vẫn thắng (xem `nhatky.muc_hien_tai`), nên `level` trả về có thể KHÁC
        cái vừa gửi. Đó là sự thật, và app in nó ra chứ không giấu.
        """
        xin = str(self._body().get("level", "")).strip()
        thu_muc = _thu_muc_log()
        try:
            da_luu = nhatky.dat_muc(xin, thu_muc)
        except ValueError as e:
            return self._err(400, str(e))
        except OSError as e:
            return self._err(500, f"không ghi được cấp độ nhật ký: {e}")
        log(f"cấp độ nhật ký → {da_luu}")
        self._json(200, {
            "level": nhatky.ten_muc_hien_tai(),
            "saved": da_luu,
            "levels": list(nhatky.TEN_MUC),
            "default": nhatky.MUC_MAC_DINH,
            "fromEnv": nhatky.muc_do_env(),
            "envName": nhatky.ENV_MUC,
        })

    def _tuning_reset(self) -> None:
        """
        Trả cấu hình về mặc định.

        Thiếu đường này là một lỗi thật, và nó đã cắn: một lần gọi `PUT /tuning` để thử cơ chế
        kẹp biên đã ghi `mls_grid=512`, `fs_radius=0.15`, `wrinkle_max_reduce=0.3` vào file
        cấu hình sống. Engine chạy chậm gấp bảy lần suốt sau đó, và không có gì báo — vì mọi
        giá trị đều HỢP LỆ, chỉ là sai. Control Center phải luôn có nút quay về mặc định.
        """
        from retouch.tuning import EngineTuning
        mac_dinh = json.loads(EngineTuning().to_json())
        with lich_su.KHOA:
            truoc = _tuning_values_tren_dia(_tuning_path())
            _tuning_path().unlink(missing_ok=True)
            # «Khôi phục mặc định» cũng là một bản: lỡ tay bấm nó thì bảng núm hôm qua vẫn quay về được.
            _ghi_lich_su(_tuning_lich_su_path(), truoc=truoc, sau=mac_dinh, nguon="dat-lai")
        _ap_nha_model_tu_cau_hinh()                       # về mặc định = hạn rảnh 0 = tắt (HM-AI-13)
        self._json(200, {"reset": True, "values": mac_dinh})

    # ---------------------------------------------------------------- preset của từng tab
    #
    # VÌ SAO PRESET ĐI QUA ENGINE CHỨ KHÔNG NẰM TRONG TRÌNH DUYỆT
    # ------------------------------------------------------------------------------------
    # Bản cũ bấm "Save" là tải một file .json về thư mục Downloads. Chủ dự án nói thẳng là
    # sai: một preset không phải một file để gửi cho ai, nó là thứ phải CÓ SẴN trong app ở
    # lần mở sau. localStorage cũng không đạt — nó nằm trong hồ sơ trình duyệt, chép sang
    # máy khác không mang theo được, và bản desktop (Tauri) lại là một hồ sơ khác nữa.
    #
    # Nên preset là FILE, trong MỘT thư mục của app: `engine/config/presets/<tab>/<tên>.json`.
    # Chép cả thư mục `config/presets` sang máy khác là mang theo toàn bộ preset — đó chính
    # là phương án chủ dự án chọn. Cùng chỗ, cùng khuôn với `config/tuning.json` của
    # `PUT /tuning` ngay trên.
    #
    # MỘT PRESET = MỘT TAB, không phải cả cây tham số. `values` là bảng phẳng
    # `"nhóm.trường" → giá trị`, do phía app cắt ra theo phạm vi của tab (xem
    # `SECTION_SCOPE` trong `app/src/lib/types.ts`). Engine KHÔNG diễn giải bảng đó: nó
    # không biết tab nào có những trường nào, và không nên biết — thêm một thanh trượt mới
    # vào tab Màu thì file này không phải sửa một dòng.

    #: Chín tab của rail. Danh sách này chỉ để CHẶN thư mục lạ mọc ra trong `config/presets`
    #: — một `section` tuỳ ý từ client sẽ thành một tên thư mục tuỳ ý trên đĩa.
    PRESET_SECTIONS = {"color", "portrait", "makeup", "reshape", "lut", "bg", "crop",
                       "design", "ai"}

    #: Một preset là vài KB JSON. 1 MB đã là rộng rãi gấp trăm lần, và nó chặn được việc một
    #: lỗi phía app đẩy cả một ảnh base64 vào đây.
    PRESET_MAX_BYTES = 1024 * 1024

    def _presets_get(self) -> None:
        """
        Mọi preset đang có trên đĩa, mọi tab, trong MỘT lời gọi.

        App gọi đúng một lần lúc khởi động và giữ trong bộ nhớ; danh sách này vài chục mục,
        không phải vài nghìn. File hỏng (sửa tay sai cú pháp) bị BỎ QUA chứ không làm cả lời
        gọi trả 500 — mất một preset còn hơn mất toàn bộ danh sách.
        """
        out: list[dict[str, Any]] = []
        root = _presets_dir()
        for section_dir in sorted(root.iterdir()) if root.exists() else []:
            # `.lich-su/` (HM-KT-19) là sổ, không phải một tab.
            if not section_dir.is_dir() or section_dir.name.startswith("."):
                continue
            for f in sorted(section_dir.glob("*.json")):
                try:
                    rec = json.loads(f.read_text("utf-8"))
                except Exception:                              # noqa: BLE001
                    log_warn(f"preset hỏng, bỏ qua: {f}")
                    continue
                if not isinstance(rec, dict):
                    continue
                rec["id"] = f"{section_dir.name}/{f.stem}"
                rec["section"] = section_dir.name              # thư mục là sự thật, không phải trường trong file
                out.append(rec)
        out.sort(key=lambda r: (r.get("created") or "", str(r.get("name") or "")))
        self._json(200, {"presets": out, "dir": str(root)})

    def _presets_post(self) -> None:
        """
        Lưu một preset. CÙNG TÊN TRONG CÙNG TAB = GHI ĐÈ, không đẻ ra bản thứ hai.

        Đó là hành vi người dùng mong đợi khi họ gõ lại đúng cái tên vừa lưu, và nó là lý do
        `_preset_slug` phải ổn định: cùng một tên phải luôn ra cùng một tên file.
        """
        body = self._body()
        section = str(body.get("section") or "")
        name = str(body.get("name") or "").strip()
        values = body.get("values")
        if section not in self.PRESET_SECTIONS:
            return self._err(400, f"không có tab «{section}»")
        if not name:
            return self._err(400, "preset phải có tên")
        if len(name) > 80:
            return self._err(400, "tên preset dài quá 80 ký tự")
        if not isinstance(values, dict):
            return self._err(400, "thiếu bảng giá trị")

        rec = {
            "name": name,
            "section": section,
            "created": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "values": values,
        }
        try:
            blob = json.dumps(rec, ensure_ascii=False, allow_nan=False, indent=2)
        except ValueError as exc:
            return self._err(400, f"giá trị không ghi được ra JSON: {exc}")
        if len(blob.encode("utf-8")) > self.PRESET_MAX_BYTES:
            return self._err(413, "preset lớn quá mức cho phép")

        folder = _presets_dir() / section
        folder.mkdir(parents=True, exist_ok=True)
        stem = _preset_slug(name)
        # Cùng tên ⇒ ghi đè. Khác tên mà TRÙNG slug (dấu tiếng Việt bị bỏ đi nên «Màu ấm» và
        # «Mau am» ra cùng một chuỗi) ⇒ tách ra `-2`, `-3`… Không có nhánh này thì lưu preset
        # thứ hai âm thầm xoá preset thứ nhất, và người dùng chỉ phát hiện ra vào lần sau.
        with lich_su.KHOA:                                     # HM-KT-19: đọc trước → ghi → nối sổ
            target = folder / f"{stem}.json"
            n = 1
            old: Any = {}
            while target.exists():
                try:
                    old = json.loads(target.read_text("utf-8"))
                except Exception:                              # noqa: BLE001
                    old = {}
                if isinstance(old, dict) and str(old.get("name") or "") == name:
                    break
                old = {}
                n += 1
                target = folder / f"{stem}-{n}.json"

            target.write_text(blob, "utf-8")
            truoc = old.get("values") if isinstance(old, dict) and isinstance(old.get("values"), dict) else None
            _ghi_lich_su(_preset_lich_su_path(section, target.stem), truoc=truoc, sau=values,
                        nguon="luu", them={"ten": name})
        log(f"preset đã ghi: {target}")
        self._json(200, {"saved": True,
                         "preset": {**rec, "id": f"{section}/{target.stem}"},
                         "path": str(target)})

    def _presets_delete(self) -> None:
        """
        Xoá một preset. `id` là `<tab>/<tên file>` — đúng thứ `GET /presets` phát ra.

        Hai lớp chặn đường dẫn: tách đúng hai mảnh, và mảnh nào cũng phải là một tên file
        trần. Thiếu chúng thì `?id=../../retouch/params` là một lệnh xoá file bất kỳ trên máy.
        """
        pid = (parse_qs(urlparse(self.path).query).get("id") or [""])[0]
        parts = pid.split("/")
        if len(parts) != 2 or any(p in ("", ".", "..") or p != Path(p).name for p in parts):
            return self._err(400, f"id preset không hợp lệ: {pid!r}")
        section, stem = parts
        if section not in self.PRESET_SECTIONS:
            return self._err(400, f"không có tab «{section}»")
        f = _presets_dir() / section / f"{stem}.json"
        with lich_su.KHOA:
            cu = _preset_doc(f)
            existed = f.exists()
            f.unlink(missing_ok=True)
            # HM-KT-19: xoá cũng để lại dấu — nội dung cuối cùng vẫn nằm trong sổ, quay lại được.
            if cu is not None:
                _ghi_lich_su(_preset_lich_su_path(section, stem), truoc=cu.get("values"), sau=None,
                            nguon="xoa", them={"ten": cu.get("name")})
        self._json(200, {"deleted": existed, "id": pid})

    # ── LỊCH SỬ preset (HM-KT-19) ────────────────────────────────────────────────────────────
    def _preset_id(self, pid: str) -> "tuple[str, str] | None":
        """Cùng hai lớp chặn đường dẫn với `_presets_delete` — `id` đi thẳng vào tên file sổ."""
        parts = pid.split("/")
        if len(parts) != 2 or any(p in ("", ".", "..") or p != Path(p).name or p.startswith(".")
                                  for p in parts):
            return None
        if parts[0] not in self.PRESET_SECTIONS:
            return None
        return parts[0], parts[1]

    def _presets_history(self) -> None:
        pid = (parse_qs(urlparse(self.path).query).get("id") or [""])[0]
        tach = self._preset_id(pid)
        if tach is None:
            return self._err(400, f"id preset không hợp lệ: {pid!r}")
        section, stem = tach
        cu = _preset_doc(_presets_dir() / section / f"{stem}.json")
        hien = cu.get("values") if cu is not None else None
        self._json(200, {"id": pid, "ban": lich_su.tom_tat(_preset_lich_su_path(section, stem), hien),
                         "tran": lich_su.TRAN_DONG})

    def _presets_revert(self) -> None:
        """
        Quay preset `id` về bản `ban` = GHI MỘT BẢN MỚI mang `values` của bản ấy. Bản đang dùng
        còn nguyên trong sổ. KHÔNG áp lên ảnh nào: preset đổi nội dung, người dùng bấm tên nó
        như mọi lần — quay lại một preset mà ảnh đang mở cũng nhảy theo là hai việc trong một cú.
        """
        body = self._body()
        pid = str(body.get("id") or "")
        ban = body.get("ban")
        tach = self._preset_id(pid)
        if tach is None:
            return self._err(400, f"id preset không hợp lệ: {pid!r}")
        if not isinstance(ban, int) or isinstance(ban, bool):
            return self._err(400, "'ban' phải là số nguyên")
        section, stem = tach
        so = _preset_lich_su_path(section, stem)
        with lich_su.KHOA:
            dong = lich_su.lay_ban(so, ban)
            if dong is None:
                return self._err(404, f"preset «{pid}» không có bản {ban}")
            if not isinstance(dong.get("sau"), dict):
                return self._err(400, f"bản {ban} là lúc preset bị xoá — chọn một bản trước đó")
            target = _presets_dir() / section / f"{stem}.json"
            cu = _preset_doc(target)
            name = str((cu or {}).get("name") or dong.get("ten") or stem)
            rec = {
                "name": name,
                "section": section,
                "created": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "values": dong["sau"],
            }
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps(rec, ensure_ascii=False, allow_nan=False, indent=2), "utf-8")
            moi = _ghi_lich_su(so, truoc=(cu or {}).get("values"), sau=dong["sau"], nguon="quay-lai",
                              tu_ban=ban, them={"ten": name})
        log(f"preset quay về bản {ban}: {target}")
        self._json(200, {"saved": True, "preset": {**rec, "id": pid}, "lichSu": moi})

    #: Chặn trên cho một lần `POST /import`. Ảnh studio 45 MP cỡ 15 MB; 200 MB là rộng rãi cho
    #: cả đuôi nặng nhất trong `IMAGE_EXT` (TIFF 16-bit) mà vẫn chặn được yêu cầu vô lý làm
    #: cạn bộ nhớ.
    IMPORT_MAX_BYTES = 200 * 1024 * 1024

    # `/browse` với `depth` > 0 quét thư mục con — trần cứng, xem `list_photos`.
    BROWSE_MAX_DEPTH = 2
    BROWSE_MAX_FILES = 2000

    #: Đuôi file ảnh nhận vào. PHẢI khớp `EXTENSIONS` ở `app/src/lib/pick.ts` — gate
    #: `check:raw:doikhop` đọc cả hai bên và đỏ nếu lệch dù MỘT đuôi.
    #:
    #: BỐN ĐUÔI RAW CÓ Ở ĐÂY TỪ 12/09 (mũi R3a) — và con số BỐN mới là phần đáng đọc.
    #:
    #: Lịch sử: bản trước 30/08 khai bảy đuôi `.cr2 .cr3 .nef .arw .raf .dng .orf` với lời
    #: hứa «để về sau còn mở». Lời hứa ấy sai sự thật — build OpenCV này không có LibRaw và
    #: venv không có `rawpy` — nên `imread` trả `None` và một thư mục studio `.CR3` nạp đầy
    #: dải phim những ô không mở được. Mũi F0 gỡ cả bảy: ĐÚNG, vì thà từ chối còn hơn nhận
    #: rồi hỏng.
    #:
    #: Nay `rawpy` 0.27.1 (LibRaw 0.22.1) đã vào `engine/.venv` và `core._imread_raw` là
    #: đường giải mã thật. Nhưng chỉ BỐN đuôi quay lại — đúng bốn đuôi đã chạy qua một file
    #: máy ảnh THẬT trên máy này (.cr3 Canon M50 · .arw Sony A7III · .nef Nikon D3S · .cr2
    #: Canon 40D). `.raf .dng .orf` LibRaw khai là đọc được nhưng chưa ai thử bằng file thật,
    #: nên chúng ở ngoài: cùng một luật đã gỡ bảy đuôi kia.
    #:
    #: PHẢI SỬA BA NƠI CÙNG LƯỢT khi thêm/bớt một đuôi RAW: tập này · `core._RAW_ONLY` (cửa
    #: giải mã) · `EXTENSIONS` của `pick.ts` (hộp chọn file). Tập này CÒN LÀ BỘ LỌC của
    #: `/browse` → `list_photos`, nên một đuôi thừa ở đây là một ô hỏng trong dải phim, còn
    #: một đuôi thiếu ở `_RAW_ONLY` là một file lọt vào rồi `cv2.imdecode` trả None.
    #:
    #: HEIC/HEIF đi đường thứ ba: Pillow + pillow-heif trong `core.imread`, không qua OpenCV.
    IMAGE_EXT = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".webp", ".bmp",
                 ".heic", ".heif",
                 ".cr2", ".cr3", ".nef", ".arw"}

    def _import(self) -> None:
        """
        Nhận nội dung một file ảnh và trả về đường dẫn tuyệt đối của nó trên đĩa.

        VÌ SAO CẦN: app thật (Tauri) mở hộp thoại hệ thống và nhận thẳng đường dẫn tuyệt đối —
        không cần endpoint này. Nhưng bản dev chạy trong TRÌNH DUYỆT, mà trình duyệt cố tình
        không tiết lộ đường dẫn thật của file người dùng chọn; nó chỉ đưa nội dung.

        Engine thì cần đường dẫn, vì nó đọc lại ảnh GỐC lúc export để giữ đủ độ phân giải. Nên
        bản trình duyệt gửi nội dung qua đây, engine ghi vào thư mục tạm và trả đường dẫn. Từ
        đó trở đi mọi thứ chạy chung một luồng với bản desktop.

        Một request một file: tránh phải tự phân tích multipart, và cho phép hiện tiến độ theo
        từng ảnh thay vì đứng im chờ cả lô.
        """
        name = unquote(self.headers.get("X-Filename", "") or "")
        name = Path(name).name  # bỏ mọi thành phần thư mục — không cho ghi ra ngoài thư mục tạm
        suffix = Path(name).suffix.lower()
        # `.svg` đứng CẠNH IMAGE_EXT chứ không chui vào đó: IMAGE_EXT còn là bộ lọc của
        # `/browse` — thêm svg vào đó là mở cửa cho vector đi vào pipeline ảnh, nơi không có gì
        # decode được nó.
        if not name or (suffix not in self.IMAGE_EXT and suffix != ".svg"):
            return self._err(400, "thiếu hoặc sai 'X-Filename'")

        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return self._err(400, "'Content-Length' không hợp lệ")
        if size <= 0:
            return self._err(400, "body rỗng")
        if size > self.IMPORT_MAX_BYTES:
            return self._err(413, f"file quá lớn ({size / 1e6:.0f} MB)")

        data = self._doc_body(size)
        if len(data) != size:
            return self._err(400, "body ngắn hơn 'Content-Length'")

        # SVG chỉ LƯU-VÀ-PHỤC-VỤ (logo tab Thiết kế) — cố ý KHÔNG validate bằng một decoder
        # ảnh nào (cv2/Pillow đều không đọc vector, mà kéo một parser XML vào chỉ để gật đầu
        # là thêm một chỗ hỏng). Chỉ chặn file nhị phân đội lốt đuôi: một file SVG thật luôn
        # mở đầu bằng '<' sau BOM/khoảng trắng nếu có.
        if suffix == ".svg" \
                and not data[:256].lstrip(b"\xef\xbb\xbf \t\r\n").startswith(b"<"):
            return self._err(400, "file .svg không mở đầu bằng '<' — không phải SVG")

        # Trùng tên giữa hai buổi chụp là chuyện thường ("IMG_0001.JPG"). Phân biệt bằng NỘI
        # DUNG, không phải bằng dung lượng.
        #
        # Bản trước chỉ thêm hậu tố khi `size` khác nhau, nên hai ảnh KHÁC NHAU mà tình cờ cùng
        # tên và cùng số byte sẽ ghi đè lên nhau — đo được: nhập ảnh A rồi ảnh B, đường dẫn trả
        # về y hệt và sha trên đĩa đổi từ 365e25ab sang e2c643bd. Người dùng mất ảnh A mà không
        # có gì báo. Băm nội dung thì trùng-thật vẫn dùng lại đúng file (nhập lại không tốn thêm
        # chỗ), còn trùng-tên-khác-ảnh luôn tách ra.
        digest = hashlib.sha256(data).hexdigest()
        stem, suf = Path(name).stem, Path(name).suffix
        dest = _import_dir() / name
        n = 2
        while dest.exists() and _sha256_file(dest) != digest:
            dest = _import_dir() / f"{stem}-{n}{suf}"
            n += 1
        if not dest.exists():
            dest.write_bytes(data)
        self._json(200, {"path": str(dest), "name": dest.name, "bytes": size})

    #: Chặn trên cho MỘT lớp design. Đo được: PNG RGBA của tài liệu design nặng nhất (117 ô
    #: watermark + chữ gradient + ảnh có reflection, phủ 25.5% khung) là 6.06 MB ở khổ gốc
    #: 44.76 MP và 0.93 MB ở khổ mặc định 2560. 64 MB là rộng gấp mười lần mà vẫn chặn được
    #: một app hỏng gửi thẳng canvas thô 170 MB lên.
    DESIGN_MAX_BYTES = 64 * 1024 * 1024

    def _design_layer(self) -> None:
        """
        Nhận MỘT tấm PNG RGBA — lớp design app đã dựng sẵn ở đúng khổ file — và trả đường dẫn.

        VÌ SAO BODY THÔ CHỨ KHÔNG PHẢI JSON BASE64: 6 MB nhị phân hoá thành ~8 MB chuỗi
        base64, nhân bốn ảnh trong một lô là một tài liệu JSON 32 MB mà cả hai đầu đều phải
        giữ nguyên trong bộ nhớ để phân tích. Đường thô là cùng khuôn `POST /import` đang
        dùng cho ảnh gốc, và nó đã chạy tốt với file 200 MB.

        VÌ SAO ĐI QUA ĐĨA CHỨ KHÔNG NHÉT VÀO `POST /jobs`: hàng đợi job là MỘT luồng và một
        lô có thể 40 ảnh. Giữ 40 lớp design trong RAM suốt cả lô là 240 MB ở khổ gốc, trong
        khi mỗi lần render chỉ cần đúng MỘT tấm.

        Tên file lấy từ `X-Design-Id` do app đặt (thường là id ảnh, cộng hậu tố dải khi phải
        đi đường lui chia dải), hoặc từ `?id=` nếu header vắng. Nhận cả hai vì header tuỳ
        biến kéo theo một lượt preflight CORS và một danh sách phải khớp ở đầu kia — đường
        query string thì không phụ thuộc gì cả, nên nó là đường lui khi preflight hỏng.

        Dù đến từ đâu, id cũng bị lọc thành token an toàn: đây là dữ liệu từ client và nó
        thành TÊN FILE, tức là chỗ kinh điển để đi ra ngoài thư mục bằng `../`.
        """
        raw_id = unquote(self.headers.get("X-Design-Id", "") or "")
        if not raw_id:
            q = parse_qs(urlparse(self.path).query).get("id") or []
            raw_id = unquote(q[0]) if q else ""
        did = "".join(c for c in raw_id if c.isalnum() or c in "-_")[:64]
        if not did or did != raw_id:
            return self._err(400, "'X-Design-Id' phải là token [A-Za-z0-9_-] dài ≤ 64")

        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return self._err(400, "'Content-Length' không hợp lệ")
        if size <= 0:
            return self._err(400, "body rỗng")
        if size > self.DESIGN_MAX_BYTES:
            return self._err(413, f"lớp design quá lớn ({size / 1e6:.0f} MB)")

        data = self._doc_body(size)
        if len(data) != size:
            return self._err(400, "body ngắn hơn 'Content-Length'")
        # Chữ ký PNG. Kiểm ở đây chứ không để `cv2.imdecode` trả None tận trong hàng đợi job:
        # ở đó lỗi nổ ra giữa lô 40 ảnh, cách nguyên nhân thật vài phút và vài tầng.
        if data[:8] != b"\x89PNG\r\n\x1a\n":
            return self._err(400, "lớp design phải là PNG (thiếu chữ ký PNG ở 8 byte đầu)")

        dest = _design_dir() / f"{did}.png"
        dest.write_bytes(data)

        # Trả luôn khổ để app đối chiếu với khổ nó vừa dựng — lệch nghĩa là có tầng nào đó
        # đang mã hoá lại tấm ảnh, và đó là thứ phải biết TRƯỚC khi ghi 40 file.
        w = h = 0
        try:
            import struct
            w, h = struct.unpack(">II", data[16:24])       # IHDR luôn là chunk đầu
        except Exception:                                  # noqa: BLE001
            pass
        # Trả khổ dưới CẢ HAI tên: `width/height` theo lệ của `/import`, và `w/h` theo lệ của
        # `JobPhoto.design` mà app đọc. Một trường thừa thì vô hại; một trường thiếu thì app
        # đọc ra `0` và phép đối chiếu khổ im lặng mất tác dụng.
        self._json(200, {"id": did, "path": str(dest), "bytes": size,
                         "width": int(w), "height": int(h), "w": int(w), "h": int(h)})

    def _album_pdf(self) -> None:
        """
        Ghép JPG TỪNG TRANG thành MỘT PDF nhiều trang 300 DPI (mục 9, phiên 3).

        THÂN MỎNG, đúng lệ của mọi handler ở đây: đọc body → kiểm → gọi `retouch/albumpdf.py` →
        trả JSON. Mọi hình học, mọi phép làm tròn mm↔px và mọi luật RAM nằm trong module đó, nơi
        `engine/tests/test_album_pdf.py` chạy thẳng vào được mà không cần dựng một HTTP server.

        VÌ SAO KHÔNG PHẢI MỘT MỤC CỦA `POST /jobs`: hàng đợi job là nơi RENDER pixel — mỗi mục ở
        đó chạy `_render_full` cho từng ô ảnh gốc. Đóng gói PDF thì không render gì cả: nó đọc
        những file JPG mà chính lô job vừa ghi xong. Nhét nó vào job là một mục «không có ảnh
        nguồn, không có params, chỉ chờ mục khác xong» — một trạng thái mà hàng đợi không biểu
        diễn được, và là chỗ để một cú Huỷ giữa lô để lại một PDF trỏ vào file chưa ghi.

        Lỗi của người dùng (thiếu trang, khổ lệch, đường dẫn tương đối) trả **400 kèm nguyên văn**
        câu tiếng Việt của `AlbumPdfError` — app hiện thẳng, không dịch lại. Lỗi khác là 500.
        """
        from retouch import albumpdf                      # nạp trễ, cùng lệ với mọi handler khác

        b = self._body()
        trang = b.get("trang")
        if not isinstance(trang, list):
            return self._err(400, "'trang' phải là mảng đường dẫn ảnh")
        kho = b.get("khoMm")
        if not isinstance(kho, dict):
            return self._err(400, "'khoMm' phải là object {w, h} tính bằng mm")
        try:
            kw = float(kho.get("w"))
            kh = float(kho.get("h"))
            dpi = float(b.get("dpi") or 300.0)
        except (TypeError, ValueError):
            return self._err(400, "'khoMm.w' / 'khoMm.h' / 'dpi' phải là số")

        dau_cat = 0.0
        dc = b.get("dauCat")
        if isinstance(dc, dict):
            try:
                dau_cat = max(0.0, float(dc.get("leMm") or 0.0))
            except (TypeError, ValueError):
                return self._err(400, "'dauCat.leMm' phải là số")
            # Trần 30 mm: dải trắng rộng hơn thế thì tờ giấy phình ra vô ích và nhà in phải cắt
            # hai lần. Dấu cắt là một cái mốc, không phải một cái lề.
            if dau_cat > 30.0:
                return self._err(400, f"'dauCat.leMm' {dau_cat} vượt trần 30 mm")
        try:
            tran_le = max(0.0, float(b.get("tranLeMm") or 0.0))
        except (TypeError, ValueError):
            return self._err(400, "'tranLeMm' phải là số")

        # HỒ SƠ ĐÍCH (HM-RT-35, W06) — tuỳ chọn: `{"path", "yDo", "bpc"}`. Hỏng/không hỗ trợ ⇒ 400 nguyên văn, TRƯỚC
        # khi ghi byte nào. Vắng ⇒ đường sRGB cũ trùng byte.
        from retouch import icc_dich
        ho_so, y_do, bpc = None, "relative", True
        icc = b.get("icc")
        if icc is not None:
            if not isinstance(icc, dict):
                return self._err(400, "'icc' phải là object {path, yDo, bpc}")
            try:
                ho_so = icc_dich.doc_ho_so(str(icc.get("path") or ""))
                y_do = str(icc.get("yDo") or "relative")
                icc_dich._y_do(y_do)
            except icc_dich.IccDichError as exc:
                return self._err(400, str(exc))
            bpc = bool(icc.get("bpc", True))
        try:
            ket = albumpdf.build_pdf(
                [str(x) for x in trang],
                (kw, kh),
                str(b.get("out") or ""),
                dpi=dpi,
                dau_cat_mm=dau_cat,
                tran_le_mm=tran_le,
                ho_so=ho_so,
                y_do=y_do,
                bpc=bpc,
            )
        except (albumpdf.AlbumPdfError, icc_dich.IccDichError) as exc:
            return self._err(400, str(exc))
        except Exception as exc:                                # noqa: BLE001
            log_warn(f"album/pdf hỏng: {exc!r}")
            return self._err(500, f"Không ghi được PDF album: {exc}")
        return self._json(200, ket)

    def _icc_profile(self) -> None:
        """
        KIỂM MỘT HỒ SƠ ICC ĐÍCH (HM-RT-35, W06).

            POST /icc/profile  {"path": "/abs/Printer.icc"}
            200  {"ok": true, "hoSo": {"path", "ten", "kenh": "CMYK"|"RGB"|"GRAY", "lop", "bytes"}}
            400  {"error": "<câu tiếng Việt nói vì sao — hệ màu Lab/XYZ, device link, không phải ICC, thiếu file…>"}
        """
        from retouch import icc_dich
        b = self._body()
        try:
            ho_so = icc_dich.doc_ho_so(str(b.get("path") or ""))
        except icc_dich.IccDichError as exc:
            return self._err(400, str(exc))
        return self._json(200, {"ok": True, "hoSo": ho_so.json()})

    def _icc_proof(self) -> None:
        """
        XEM THỬ IN (soft-proof) + MẶT NẠ NGOÀI GAMUT (HM-RT-35, W06) — MÔ PHỎNG trên màn, chỉ đọc.

            POST /icc/proof  {"path": "...", "params": {...}, "maxSize": 1600,
                              "icc": {"path": "/abs/Printer.icc", "yDo": "relative"|"perceptual", "bpc": true}}
            200  {"w", "h", "jpg": base64, "gamutPng": base64 RGBA, "tiLeNgoai": 0.031, "hoSo": {...}, "yDo", "bpc"}
            400  hồ sơ hỏng / không hỗ trợ / ý đồ lạ — nguyên văn

        Không ghi gì: công thức đi vào `Session.render` như `/preview`; đường xuất không bao giờ gọi tới đây, nên
        bật/tắt xem thử không đổi công thức và không «nung» mô phỏng vào file.
        """
        from retouch import icc_dich
        b = self._body()
        if not b.get("path"):
            return self._err(400, "thiếu 'path'")
        params = b.get("params")
        if params is not None and not isinstance(params, dict):
            return self._err(400, "'params' phải là object")
        icc = b.get("icc")
        if not isinstance(icc, dict):
            return self._err(400, "'icc' phải là object {path, yDo, bpc}")
        try:
            max_size = int(b.get("maxSize") or 1600)
        except (TypeError, ValueError):
            return self._err(400, "'maxSize' phải là số")
        try:
            out = icc_dich.xem_thu_file(str(b["path"]), params or {}, max_size, str(icc.get("path") or ""),
                                        str(icc.get("yDo") or "relative"), bool(icc.get("bpc", True)))
        except icc_dich.IccDichError as exc:
            return self._err(400, str(exc))
        except FileNotFoundError as exc:
            return self._err(404, str(exc))
        return self._json(200, out)

    def _reveal(self) -> None:
        """
        Mở Finder tại một file/thư mục — cho nút «Mở thư mục» của hộp thoại Xuất.

        Webview (cả dev lẫn bản cài) không tự mở được Finder; engine là tiến trình bản địa
        nên nó làm hộ. Chỉ nhận đường dẫn TỒN TẠI trên đĩa: đây là nút «xem cái vừa xuất»,
        không phải một cái shell — path lạ trả 404 thay vì đưa nguyên văn cho `open`.
        `open -R` chọn đúng file trong cửa sổ Finder; thư mục thì mở thẳng.
        """
        import subprocess

        b = self._body()
        raw = (b.get("path") or "").strip()
        if not raw:
            return self._err(400, "thiếu 'path'")
        p = Path(raw).expanduser()
        if not p.is_absolute():
            return self._err(400, "'path' phải là đường dẫn tuyệt đối")
        if not p.exists():
            return self._err(404, f"Không tìm thấy: {p}")
        if sys.platform != "darwin":
            return self._err(501, "reveal mới có trên macOS")
        try:
            subprocess.Popen(["open", str(p)] if p.is_dir() else ["open", "-R", str(p)])
        except Exception as exc:                                # noqa: BLE001
            return self._err(500, f"Không mở được Finder: {exc}")
        return self._json(200, {"ok": True})

    def _pick_folder(self) -> None:
        """
        Hộp thoại chọn THƯ MỤC của hệ điều hành, chạy từ engine — trả đường dẫn tuyệt đối.

        Vì sao không để webview tự lo: trình duyệt cố tình GIẤU đường dẫn thật (File System
        Access API trả handle không có path), mà engine thì cần một đường dẫn tuyệt đối để
        ghi file xuất. Bản desktop Tauri có hộp thoại riêng và nên dùng nó; đường này là cho
        bản dev chạy trong tab trình duyệt — đúng bản người dùng đang thử.

        `osascript` block tới khi người dùng chọn/huỷ — chạy trên luồng HTTP của request này
        (ThreadingHTTPServer), worker export không bị chặn. Huỷ trả {path: null}, không phải
        lỗi — người đổi ý không phải một sự cố.
        """
        import subprocess

        if sys.platform != "darwin":
            return self._err(501, "pick-folder mới có trên macOS")
        script = ('try\n'
                  'POSIX path of (choose folder with prompt "Chọn thư mục xuất ảnh")\n'
                  'on error number -128\n""\nend try')
        try:
            r = subprocess.run(["osascript", "-e", script],
                               capture_output=True, text=True, timeout=300)
        except subprocess.TimeoutExpired:
            return self._json(200, {"path": None})
        duong = (r.stdout or "").strip()
        if not duong:
            return self._json(200, {"path": None})
        return self._json(200, {"path": duong.rstrip("/")})

    def _browse(self) -> None:
        """
        Liệt kê ảnh trong một thư mục.

        VÌ SAO ENDPOINT NÀY PHẢI TỒN TẠI: trình duyệt KHÔNG đọc được thư mục trên đĩa. Bản
        desktop Tauri có hộp thoại hệ thống, nhưng bản dev chạy trong trình duyệt thì không —
        và đó chính là bản người dùng đang dùng để thử. Không có đường này thì app mở lên
        không nạp được ảnh nào, tức không kiểm được gì cả.

        Engine vốn đã có quyền đọc đĩa (nó phải mở ảnh gốc để export), nên thêm một đường
        LIỆT KÊ không mở rộng quyền hạn. Vẫn giới hạn: chỉ trả tên file ảnh, không trả nội
        dung, không đi ngược lên thư mục cha, không theo symlink ra ngoài.
        """
        b = self._body()
        raw = (b.get("dir") or "").strip()
        if not raw:
            return self._err(400, "thiếu 'dir'")

        d = Path(raw).expanduser()
        if not d.is_absolute():
            return self._err(400, "'dir' phải là đường dẫn tuyệt đối")
        if not d.is_dir():
            return self._err(404, f"Không phải thư mục: {d}")

        # `depth` (22/08, RT-03): 0 = chỉ tầng ngoài như cũ; tối đa BROWSE_MAX_DEPTH tầng con.
        # Trần `BROWSE_MAX_FILES` để một thư mục gốc ổ cứng không thành một lần quét vô tận.
        try:
            depth = int(b.get("depth") or 0)
        except (TypeError, ValueError):
            return self._err(400, "'depth' phải là số")
        depth = max(0, min(self.BROWSE_MAX_DEPTH, depth))

        try:
            files, subdirs, truncated = list_photos(d, self.IMAGE_EXT, depth, self.BROWSE_MAX_FILES)
        except PermissionError as exc:
            return self._err(403, f"Không có quyền đọc thư mục: {exc}")

        self._json(200, {
            "dir": str(d),
            "count": len(files),
            "photos": files,
            # Số thư mục con (không ẩn) ở tầng ngoài — app dùng để biết «0 ảnh» là vì ảnh nằm trong
            # thư mục con (Ngày 1/, RAW/, JPG/) hay vì thư mục thật sự trống.
            "subdirs": subdirs,
            "depth": depth,
            "truncated": truncated,
        })

    def _analyze(self) -> None:
        """Nút "AI edit": đọc ảnh, đếm mặt, đo, đề xuất bộ tham số, kèm thông số chụp."""
        from retouch import exif
        from retouch.pipeline import analyze_file
        b = self._body()
        if not b.get("path"):
            return self._err(400, "thiếu 'path'")

        out = analyze_file(b["path"])
        # Thông số chụp ghép Ở ĐÂY chứ không trong `analyze_file`: nó đọc từ metadata của FILE,
        # không liên quan gì tới pixel hay khuôn mặt, nên nó không thuộc về pipeline xử lý ảnh.
        # Đọc EXIF cũng không bao giờ được phép làm hỏng việc mở ảnh — `exif.read` nuốt mọi lỗi
        # và trả dict rỗng, vì ảnh không có EXIF là chuyện bình thường chứ không phải sự cố.
        meta = exif.read(b["path"])
        out["exif"] = meta
        out["exif_summary"] = exif.summary(meta)
        self._json(200, out)

    #: Trần số đường một lượt `/exif`. App chia lô 200; trần này chặn một body khổng lồ giữ luồng.
    EXIF_LO_TOI_DA = 1000

    def _exif_lo(self) -> None:
        """
        Thông số chụp của NHIỀU file một lượt — cho luật «EXIF → preset» khi nhập ảnh (HM-RT-26).

            POST /exif   {"paths": ["/abs/a.CR3", …]}
            200          {"items": [{"path": "/abs/a.CR3", "exif": {camera, serial, lens, iso, …}}, …]}

        VÌ SAO KHÔNG DÙNG `/analyze`: nó dò mặt + đo + đề xuất tham số (hàng trăm ms mỗi tấm, mở
        ONNX); luật chỉ cần THẺ — `exif.read` đọc vài KB đầu file, ~0,2–0,7 ms một tấm (đo 24/09 trên
        6 file thật: CR3/ARW/NEF/CR2/JPEG). File không đọc được ⇒ `exif: {}` trong đúng thứ tự, KHÔNG
        làm hỏng cả lô — cùng lệ `exif.read` của `/analyze`.
        """
        from retouch import exif
        b = self._body()
        ds = b.get("paths")
        if not isinstance(ds, list) or not all(isinstance(x, str) and x for x in ds):
            return self._err(400, "'paths' phải là danh sách đường dẫn")
        if len(ds) > self.EXIF_LO_TOI_DA:
            return self._err(400, f"tối đa {self.EXIF_LO_TOI_DA} đường một lượt")
        if not all(Path(x).is_absolute() for x in ds):
            return self._err(400, "mọi đường phải tuyệt đối")
        self._json(200, {"items": [{"path": x, "exif": exif.read(x)} for x in ds]})

    def _matte(self) -> None:
        """
        Dựng sẵn alpha chủ thể cho việc đổi nền. Chặn cho tới khi xong — CÓ CHỦ Ý.

        Một endpoint chặn ~9 giây nghe như thiết kế tồi, nhưng nó ĐÚNG hơn một job nền ở đây:
        UI chỉ cần biết "xong chưa", và một lời gọi chặn cho nó đúng điều đó với một dòng code
        thay vì một vòng hỏi thăm. Cái sai trước đó không phải là chặn — mà là chặn Ở TRONG
        `/preview`, nơi UI không có cách nào biết vì sao lần render này lâu gấp trăm lần.

        Trả `{ready, cached, ms}` — `cached: true` nghĩa là đã có sẵn và không tốn gì, thứ UI
        cần để KHÔNG hiện thanh tiến độ cho một thao tác tức thì.
        """
        # Import TRONG hàm, đúng như `_preview` và mọi handler khác trong file này. `service.py`
        # phải nạp được cả khi engine chưa bootstrap — nạp `retouch.pipeline` ở đầu file là kéo
        # theo cv2, mediapipe và onnxruntime, và khi đó `/health` (thứ dùng để BÁO là còn thiếu
        # gì) cũng chết trước khi trả lời được.
        #
        # Bản đầu của handler này gọi thẳng `pipeline.prepare_matte` mà không import, và nó
        # không nổ lúc nạp file — chỉ nổ khi có người bấm, với `NameError` trả về dưới dạng JSON
        # 500. Bộ kiểm Python không bắt được vì chúng gọi thẳng `pipeline`, không qua HTTP.
        from retouch.pipeline import prepare_matte

        body = self._body()
        src = str(body.get("path") or "")
        if not src:
            return self._err(400, "thiếu 'path'")
        self._json(200, prepare_matte(src))

    def _upscale_get(self) -> None:
        """
        Trạng thái bộ phóng to AI — «có trọng số chưa · tỉ lệ nào bấm được · trần khổ ra».

            GET /upscale
            200  {"sanSang": true, "kho": "/Users/Shared/…/ESRGAN", "tyLe": [2, 4],
                  "tyLeHopLe": [2, 4], "thieu": [], "ep": "CoreMLExecutionProvider",
                  "epUuTien": "CoreMLExecutionProvider", "tranPixelRa": 143165576,
                  "msMoiMpx": 6900.0, "tile": 256, "le": 32}

        VÌ SAO CHỈ CÓ ĐƯỜNG HỎI, KHÔNG CÓ `POST /upscale`: phóng to là một BƯỚC CỦA LƯỢT XUẤT
        (`settings.upscale` → `pipeline._phong_to_ai`), không phải một việc riêng. Một route
        phóng-to-một-file sẽ là đường ghi ảnh THỨ HAI — không đi qua `_ghi_file_xuat` nên không
        có ICC/EXIF, không có giữ chỗ tên file, không có huỷ theo job. Đó đúng là loại «đường
        thứ hai» mà repo này đã trả giá nhiều lần để không dựng.

        Còn đường HỎI thì bắt buộc phải có: hộp thoại Xuất cần biết tỉ lệ nào có trọng số để
        **không vẽ nút giả** — nút ×4 bấm được trong khi trọng số chưa tải là một lượt xuất
        45 phút kết thúc bằng một câu lỗi.

        Import TRONG hàm, đúng lệ mọi handler ở file này: `retouch.upscale` kéo cv2 + numpy, và
        `GET /health` phải trả lời được cả trên máy chưa bootstrap.
        """
        from retouch import upscale

        self._json(200, upscale.trang_thai())

    def _hair_get(self) -> None:
        """
        Trạng thái nhóm «Dò tóc & lông mi» — hai model trong bản cài còn trên đĩa không.

            GET /hair
            200  {"sanSang": true, "phanVung": true, "phanVungFile": "selfie_multiclass_256x256.tflite",
                  "longMi": true, "longMiFile": "eyelash_matting_768.onnx", "thieu": [], "luoiIpd": 320.0}

        Không có kho chung và không có nút tải: hai file này đi theo bản cài. Nhưng một file bị xoá
        tay thì panel phải nói «thiếu mi» thay vì hiện một công tắc câm — cùng luật «không nút giả».
        Import TRONG hàm, đúng lệ mọi handler ở file này.
        """
        from retouch import hairrestore

        self._json(200, hairrestore.trang_thai())

    def _hair_masks(self) -> None:
        """
        BA mặt nạ của nhóm tóc/mi trên một ảnh — tô màu sẵn, trả PNG RGBA base64 (05/09).

            POST /hair/masks  {"path": "...", "params": {...}, "maxSize": 1600, "layers": ["hair","lash","stray"]}
            200  {"w", "h", "png", "faces", "ipd", "ms", "layers": {"hair": {"ok", "area"},
                  "lash": {"ok", "eyes", "area" | "reason", "file"}, "stray": {"ok", "count", "area"}}}

        Chặn ~1,3–2,8 s ở lần đầu trên một ảnh (matte mi ~1,5 s/mắt, nhánh tóc bay ~0,4 s) rồi trúng
        memo phiên — cùng lý lẽ `_matte`: UI chỉ cần «xong chưa», một lời gọi chặn cho nó đúng điều đó.
        `params` chỉ dùng cho HÌNH HỌC (crop/xoay), để lớp dán trùng khung đang xem.
        """
        from retouch import hairrestore

        b = self._body()
        if not b.get("path"):
            return self._err(400, "thiếu 'path'")
        layers = b.get("layers")
        if isinstance(layers, list) and layers:
            # Tên lớp hợp lệ = ĐÚNG bảng màu của engine (`LAYER_COLOR`) — thêm lớp («guard» của
            # MASK-01, 18/09) là thêm MỘT dòng ở đó, cửa này tự mở; lớp mặc định bên dưới giữ
            # nguyên ba lớp cũ nên người gọi cũ nhận đúng PNG cũ.
            layers = tuple(str(x) for x in layers if str(x) in hairrestore.LAYER_COLOR)
            if not layers:
                return self._err(400, "'layers' phải chứa hair/lash/stray/guard")
        else:
            layers = ("hair", "lash", "stray")
        try:
            max_size = int(b.get("maxSize") or 1600)
        except (TypeError, ValueError):
            return self._err(400, "'maxSize' phải là số")
        data = hairrestore.mask_overlay(b["path"], b.get("params") or {}, max_size=max_size,
                                        layers=layers)
        return self._json(200, data)

    def _blemish_spots(self) -> None:
        """
        Ứng viên của bộ dò khuyết điểm trên một ảnh — cho lớp dấu «chọn từng đốm» (SPOT-01, 18/09).

            POST /blemish/spots  {"path": "...", "params": {...}, "maxSize": 1600}
            200  {"w", "h", "faces", "rev", "ms", "coordinate_space",
                  "spots": [{"x", "y", "r", "kind", "score", "large", "face",
                             "state": "remove" | "kept" | "off"}, …],
                  "orphans": [x, y, r, …]}

        `x`/`y` theo tỉ lệ 0..1 của KHUNG CHƯA BIẾN ĐỔI, `r` theo cạnh dài — ĐÚNG hệ của
        `blemish.spots_off`, nên app ghi một đốm vào recipe mà không đổi hệ lần nào. `state` và
        `orphans` là lời ENGINE nói về recipe gửi kèm (đốm nào Boss đã tắt, loại trừ nào không
        còn khớp ứng viên) — cùng hàm `spotpick.match` mà đường render dùng, không phải bản
        tính lại. Dùng chung phiên và memo phân tích với `/preview`: phiên ấm đo 0,2 ms, phiên
        lạnh 1,0–1,8 s (dựng phiên + dò — demo_train_19, 18/09).
        """
        from retouch import spotpick

        b = self._body()
        if not b.get("path"):
            return self._err(400, "thiếu 'path'")
        try:
            max_size = int(b.get("maxSize") or 1600)
        except (TypeError, ValueError):
            return self._err(400, "'maxSize' phải là số")
        return self._json(200, spotpick.list_for_overlay(b["path"], b.get("params") or {},
                                                          max_size=max_size))

    def _detect_get(self) -> None:
        """
        Trạng thái bộ dò vật thể — «có trọng số chưa · kho ở đâu · chạy trên EP nào».

            GET /detect
            200  {"sanSang": true, "kho": "/Users/Shared/…/YOLOX", "file": "yolox_s.onnx",
                  "thieu": [], "ep": "CPUExecutionProvider", "daNap": false, "msDuBao": 59.0,
                  "nguong": 0.35, "toiDa": 30, "soLop": 80}

        Bắt buộc phải có, cùng lý do `GET /upscale`: trọng số nằm NGOÀI bản cài và Đại ca xoá
        được bất cứ lúc nào, nên cờ `features` không trả lời được câu «bấm được chưa». Không có
        đường hỏi này thì tab AI phải vẽ một nút rồi để nó ra lỗi đỏ — đúng luật «không nút giả»
        mà repo đang giữ.

        Import TRONG hàm, đúng lệ mọi handler ảnh của file này: `retouch.detect` kéo cv2 + numpy.
        """
        from retouch import detect

        self._json(200, detect.trang_thai())

    def _detect_post(self) -> None:
        """
        DÒ VẬT THỂ trên một ảnh — trả HỘP, không trả pixel (04/09, nhóm `object_detection`).

            POST /detect  {"path": "...", "nguong": 0.35, "toiDa": 30}
            200  {"hop": [{"lopId":0,"lop":"person","lopVi":"người","diem":0.94,
                           "hop":[x,y,w,h], "hopTyLe":[x,y,w,h], "dienTich":0.72,
                           "hayDung":true}, ...],
                  "khung": {"w":5464,"h":8192}, "nguong":0.35, "ms":56.0, "ep":"CPU…"}

        BA QUYẾT ĐỊNH VỀ HÌNH DẠNG CÂU TRẢ LỜI — cùng khuôn `/autocrop`, vì cùng loại việc:

        1. **CHẶN, KHÔNG PHẢI JOB.** Đo được 45–110 ms một ảnh (kể cả thu ảnh 45 MP). Dựng một
           job nền cho một việc 0,1 giây là bắt UI nuôi một vòng hỏi thăm cho thứ đã xong trước
           khi vòng ấy quay lần đầu — đúng cái sai ngược lại của `/matte` (9 giây thì chặn mới
           là chuyện phải giải thích, còn ở đây chặn là hiển nhiên).

        2. **`hopTyLe` 0..1 ĐI CÙNG `hop` PIXEL.** App dựng mặt nạ bằng `LocalMaskStroke.points`
           chuẩn hoá 0..1, nên trả pixel làm trường DUY NHẤT là bắt app chia lại cho khổ khung —
           mà khổ khung nó chỉ biết qua `photo.meta` (khổ ảnh GỐC, chưa xoay). Hai đơn vị cho
           cùng một hộp, kèm `khung` để đối chiếu; không phải hai nguồn sự thật.

        3. **KHÔNG có `lop` để lọc trong request.** Lọc theo lớp là việc của UI (danh sách 30
           hộp, bấm cái nào thì bấm) — thêm một tham số lọc ở đây là dựng một hợp đồng phải nuôi
           cho thứ `Array.filter` giải xong trong một dòng.

        Chặn `.svg` cùng hàng rào với `/preview`, `/autocrop` và `_jobs_post`.
        """
        from retouch import detect

        b = self._body()
        src = str(b.get("path") or "")
        if not src:
            return self._err(400, "thiếu 'path'")
        if src.lower().endswith(".svg"):
            return self._err(400, "file .svg không mở được trong pipeline ảnh")
        # Kẹp Ở ĐÂY chứ không tin số của webview: một `nguong` âm biến 8400 ô lưới thành 8400
        # hộp và một `toiDa` khổng lồ biến câu trả lời JSON thành vài megabyte.
        try:
            nguong = float(b.get("nguong", detect.NGUONG_DIEM))
            toi_da = int(b.get("toiDa", detect.TOI_DA))
        except (TypeError, ValueError):
            return self._err(400, "'nguong' phải là số thực, 'toiDa' phải là số nguyên")
        nguong = max(0.05, min(0.95, nguong))
        toi_da = max(1, min(100, toi_da))
        try:
            out = detect.do_file(src, nguong=nguong, toi_da=toi_da)
        except FileNotFoundError as exc:
            return self._err(404, str(exc))
        except detect.ThieuTrongSo as exc:
            # 409 chứ không 500: đây KHÔNG phải sự cố, mà là một trạng thái hợp lệ của máy chưa
            # tải trọng số — và app phân biệt được để chỉ đường sang Trung tâm cấu hình thay vì
            # hiện một màn hình đỏ.
            return self._err(409, str(exc))
        self._json(200, out)

    def _segment_get(self) -> None:
        """
        Trạng thái bộ chọn vùng SAM 2.1 — «có trọng số chưa · kho ở đâu · đang nhớ mấy ảnh».

            GET /segment
            200  {"sanSang": true, "kho": "/Users/Shared/…/SAM2",
                  "file": ["vision_encoder.onnx", …], "thieu": [], "ep": "CPUExecutionProvider",
                  "daNap": false, "msDuBao": 771.0, "msDuBaoCoNho": 131.0,
                  "soONho": 6, "byteNho": 0, "lanToiDa": 64, "no": 0.006}

        Bắt buộc phải có, cùng lý do `GET /detect`: trọng số nằm NGOÀI bản cài và Đại ca xoá được
        bất cứ lúc nào, nên cờ `features` không trả lời được câu «bấm được chưa».

        HAI con số dự báo chứ không một: cú bấm đầu trên một ảnh tốn cả encoder (~0,66 s), cú thứ
        hai chỉ tốn decoder (~15 ms). Trả một con số trung bình cho hai việc lệch nhau 40 lần là
        một đồng hồ sai ở cả hai đầu.
        """
        from retouch import segment_anything as sam

        self._json(200, sam.trang_thai())

    def _segment_post(self) -> None:
        """
        CHỌN VÙNG theo gợi ý — trả MẶT NẠ (dạng dải ngang), không trả pixel ảnh (04/09 chiều).

            POST /segment  {"path": "...", "diem": [[0.5,0.6,1], [0.2,0.3,0]],
                            "hop": [x,y,w,h], "phuongAn": 0, "no": 0.006, "lan": 64}
            200  {"dai": [[y,x0,x1], …], "cao": 0.0153, "hopTyLe": [x,y,w,h],
                  "dienTich": 0.72, "diem": 0.41, "chon": 0,
                  "phuongAn": [{"i":0,"diem":0.41,"dienTich":0.72}, …],
                  "khung": {"w":5464,"h":8192}, "tuNho": false,
                  "msEncoder": 656.7, "msDecoder": 19.5, "ep": "CPU…"}

        BỐN QUYẾT ĐỊNH VỀ HÌNH DẠNG HỢP ĐỒNG:

        1. **GỢI Ý LÀ `[x, y, nhãn]` CHUẨN HOÁ 0..1**, không phải pixel. App biết toạ độ cú bấm
           theo tỉ lệ khung (cùng đơn vị `LocalMaskStroke.points`), còn khổ ảnh GỐC thì nó chỉ
           biết qua `photo.meta` — bắt nó nhân ra pixel là mời một lỗi lệch mặt nạ trên đúng
           những ảnh đã xoay. Nhãn `1` = «cái này», `0` = «không phải cái này».

        2. **CHẶN, KHÔNG PHẢI JOB, KHÔNG CÓ CỬA HUỶ.** Cú bấm đầu trên một ảnh ~0,7 giây
           (encoder, không ngắt giữa `session.run` được), cú thứ hai trở đi 15 ms — nút Huỷ cho
           0,7 giây là nút không ai bấm kịp, nên app không có (xem khối «CHỈ ĐỂ CHỌN» của
           `AiPanel.tsx`), và dựng hẳn một job cho một việc 15 ms là thừa. Việc dài thật thì
           `/ground` có huỷ giữa lượt ORT.

        3. **MẶT NẠ TRẢ BẰNG DẢI NGANG, KHÔNG PHẢI PNG.** App phải đổi nó thành nét cọ để tô
           thêm / tô bớt lên trên được; trả một tấm PNG là bắt webview đi dò biên cho thứ engine
           vừa biết sẵn. Xem khối «MẶT NẠ → DẢI NGANG» của `retouch/segment_anything.py`.

        4. **CẢ BA PHƯƠNG ÁN ĐỀU TRẢ RA.** Một cú bấm cho ba câu trả lời lồng nhau (cả người ·
           cái đầu · cái mặt); `chon` là câu engine chọn, `phuongAn` cho app bấm «Hẹp hơn» rồi
           gọi lại với `phuongAn` cụ thể — 15 ms vì nhúng đã nằm trong bộ nhớ đệm.

        Chặn `.svg` cùng hàng rào với `/preview`, `/autocrop` và `/detect`.
        """
        from retouch import segment_anything as sam

        b = self._body()
        src = str(b.get("path") or "")
        if not src:
            return self._err(400, "thiếu 'path'")
        if src.lower().endswith(".svg"):
            return self._err(400, "file .svg không mở được trong pipeline ảnh")

        # Kẹp Ở ĐÂY chứ không tin số của webview — cùng lẽ `/detect`: một `lan` khổng lồ biến câu
        # trả lời JSON thành vài megabyte, và một `no` lớn nở mặt nạ ra ăn hết cả khung.
        diem: list[list[float]] = []
        nhan: list[int] = []
        try:
            for g in (b.get("diem") or []):
                x, y = float(g[0]), float(g[1])
                l = int(g[2]) if len(g) > 2 else 1
                diem.append([min(1.0, max(0.0, x)), min(1.0, max(0.0, y))])
                nhan.append(1 if l else 0)
            hop = b.get("hop")
            hop = [float(v) for v in hop] if hop else None
            pa = b.get("phuongAn")
            pa = int(pa) if pa is not None else None
            no = max(0.0, min(0.1, float(b.get("no", sam.NO_MAC_DINH))))
            lan = max(1, min(sam.LAN_TOI_DA, int(b.get("lan", sam.LAN_TOI_DA))))
        except (TypeError, ValueError, IndexError):
            return self._err(400, "'diem' phải là [[x, y, nhãn], …] với x,y là số 0..1")
        if not diem and hop is None:
            return self._err(400, "thiếu gợi ý: cần 'diem' hoặc 'hop'")

        try:
            out = sam.phan_vung_file(src, diem, nhan, hop, phuong_an=pa, no=no, lan=lan)
        except FileNotFoundError as exc:
            return self._err(404, str(exc))
        except sam.ThieuTrongSo as exc:
            # 409 chứ không 500 — cùng lẽ `/detect`: đây là một trạng thái hợp lệ của máy chưa
            # tải trọng số, và app phân biệt được để chỉ đường sang Trung tâm cấu hình.
            return self._err(409, str(exc))
        except ValueError as exc:
            return self._err(400, str(exc))
        self._json(200, out)

    def _ground_get(self) -> None:
        """
        Trạng thái bộ dò theo mô tả Grounding DINO — «có trọng số chưa · kho ở đâu · dự báo».

            GET /ground
            200  {"sanSang": true, "kho": "/Users/Shared/…/GDINO",
                  "file": ["grounding_dino_tiny.onnx", "vocab.txt"], "thieu": [],
                  "ep": "CPUExecutionProvider", "daNap": false, "msDuBao": 3300.0,
                  "nguong": 0.3, "toiDa": 30, "viDu": ["glasses", "microphone", "hand"]}

        Bắt buộc phải có, cùng lý do `GET /detect`: trọng số nằm NGOÀI bản cài và Đại ca xoá được
        bất cứ lúc nào. `msDuBao` là con số UI dùng để vẽ thanh tiến trình theo thời gian — một
        lượt ORT là một khối không báo tiến độ giữa chừng, nên dự báo là thứ duy nhất có để vẽ.
        """
        from retouch import ground

        self._json(200, ground.trang_thai())

    def _ground_post(self) -> None:
        """
        DÒ THEO MÔ TẢ trên một ảnh — trả HỘP cho một câu chữ, không trả pixel (05/09).

            POST /ground  {"path": "...", "moTa": "kính, micro . hand", "nguong": 0.3, "toiDa": 30}
            200  {"hop": [{"lopId":1000,"lop":"glasses","lopVi":"kính","moTa":"kính",
                           "diem":0.91,"hop":[x,y,w,h],"hopTyLe":[x,y,w,h],"dienTich":0.107,
                           "hayDung":false}, ...],
                  "khung": {"w":1024,"h":1024}, "moTa": "kính, micro . hand",
                  "cum": [{"goc":"kính","en":"glasses"}, …], "nguong": 0.3, "ms": 1240.0, "ep": "CPU…"}

        Hình dạng `hop[]` CHÉP NGUYÊN của `/detect` (thêm `moTa`): app đổ hai danh sách vào cùng
        một sổ vật thể và cùng một đường SAM-nhận-hộp — không có đường bấm thứ hai. `lopId` ≥ 1000
        để khoá `idVatThe` bên app không trùng một hộp YOLOX cùng toạ độ.

        CHẶN, CÓ HUỶ THẬT: một lượt ~1,2 s trên CPU (đo 05/09, kể cả ảnh 45 MP) + 0,45 s nạp
        lần đầu — đủ dài để cú Huỷ có nghĩa, và `DELETE /ground` cắt được GIỮA lượt ORT (không
        phải chờ hết như encoder của SAM). Job nền cho một việc 1,2 s vẫn là thừa.
        """
        from retouch import ground

        b = self._body()
        src = str(b.get("path") or "")
        if not src:
            return self._err(400, "thiếu 'path'")
        if src.lower().endswith(".svg"):
            return self._err(400, "file .svg không mở được trong pipeline ảnh")
        mo_ta = str(b.get("moTa") or "").strip()
        if not mo_ta:
            return self._err(400, "thiếu 'moTa' — gõ thứ cần tìm, ví dụ «glasses»")
        # Kẹp Ở ĐÂY chứ không tin số của webview — cùng lẽ `/detect`.
        try:
            nguong = float(b.get("nguong", ground.NGUONG_DIEM))
            toi_da = int(b.get("toiDa", ground.TOI_DA))
        except (TypeError, ValueError):
            return self._err(400, "'nguong' phải là số thực, 'toiDa' phải là số nguyên")
        nguong = max(0.05, min(0.95, nguong))
        toi_da = max(1, min(100, toi_da))
        # Trần 400 ký tự: model chỉ đọc 256 vị trí chữ, và một câu dài hơn thế là một câu dán nhầm.
        mo_ta = mo_ta[:400]
        try:
            out = ground.do_file(src, mo_ta, nguong=nguong, toi_da=toi_da)
        except FileNotFoundError as exc:
            return self._err(404, str(exc))
        except ground.ThieuTrongSo as exc:
            # 409 chứ không 500 — cùng lẽ `/detect`: trạng thái hợp lệ của máy chưa tải trọng số.
            return self._err(409, str(exc))
        except ground.DaHuy as exc:
            # 499 (client closed request) — KHÔNG phải 500: cú huỷ là do chính người dùng bấm,
            # và một màn hình đỏ cho một việc mình vừa xin dừng là một lời buộc tội sai.
            return self._err(499, str(exc))
        except ValueError as exc:
            return self._err(400, str(exc))
        self._json(200, out)

    def _ground_huy(self) -> None:
        """
        HUỶ lượt dò theo mô tả đang chạy — bật `RunOptions.terminate`, ORT ném ra giữa lượt.

            DELETE /ground
            200  {"cancelled": true}

        Trả `false` khi không có lượt nào để cắt, KHÔNG phải 404: «không có gì đang chạy» là một
        câu trả lời hợp lệ cho một cú bấm Huỷ đến muộn, và biến nó thành lỗi là bắt app phải
        phân biệt hai loại 404. Cùng hợp đồng `DELETE /jobs/{id}`.
        """
        from retouch import ground

        self._json(200, {"cancelled": bool(ground.huy())})

    def _autocrop(self) -> None:
        """
        ĐỀ XUẤT HỘP CẮT theo bố cục («Cắt khung tự động»).

            POST /autocrop  {"path": "...", "aspect": "4:5",
                             "crop": {"quarter_turns": 1, "flip_h": true, ...}}
            200  {"rect": [x, y, w, h], "box": {...}, "frame": {...}, "confidence": 0.9,
                  "basis": "faces", "faces": 1, "eyeLine": 0.333, "aspect": "4:5",
                  "reason_vi": "...", "reason_en": "..."}

        BA QUYẾT ĐỊNH VỀ HÌNH DẠNG CÂU TRẢ LỜI:

        1. `rect` 0..1 ĐI ĐẦU, và nó là thứ app ghi thẳng vào `crop.rect`. Trả pixel làm trường
           chính thì app phải chia lại cho khổ khung, mà khổ khung nó KHÔNG có (`photo.meta` là
           khổ ảnh gốc, chưa xoay). `box`/`frame` vẫn đi kèm để người đọc log đối chiếu được —
           chúng là cùng một hộp nói bằng hai đơn vị, không phải hai nguồn sự thật.

        2. `crop` VÀO THEO REQUEST. `CropParams.rect` sống trong khung SAU xoay/lật/phối cảnh, nên
           đề xuất tính trên ảnh gốc là đề xuất thuộc hệ toạ độ khác. Handler chuyển nguyên cụm
           `crop` đang có của app xuống `autocrop.de_xuat_file`, chỗ dựng lại khung bằng chính
           `geometry.apply` mà đường render dùng. `rect` cũ trong đó bị bỏ qua có chủ ý — ta đang
           đề xuất hộp MỚI, phải nhìn cả khung.

        3. `reason_vi`/`reason_en` là TRƯỜNG BẮT BUỘC, không phải trang trí. Một nút cắt tự động
           không nói được vì sao nó cắt chỗ đó thì lần sai đầu tiên là lần cuối có người bấm.

        Chặn `.svg` cùng hàng rào với `/preview` và `_jobs_post`: vector không có đường nào vào
        pipeline ảnh, và để nó đi tiếp là một `imread` trả None ở tận đáy.
        """
        # Import TRONG hàm như mọi handler ảnh khác của file này: `autocrop` kéo theo cv2 +
        # mediapipe + onnxruntime, và `/health` phải trả lời được cả khi ba thứ đó còn thiếu.
        from retouch.autocrop import de_xuat_file

        b = self._body()
        src = str(b.get("path") or "")
        if not src:
            return self._err(400, "thiếu 'path'")
        if src.lower().endswith(".svg"):
            return self._err(400, "file .svg không mở được trong pipeline ảnh")
        crop = b.get("crop")
        if crop is not None and not isinstance(crop, dict):
            return self._err(400, "'crop' phải là object tham số hình học")
        try:
            out = de_xuat_file(src, b.get("aspect") or "", crop=crop)
        except FileNotFoundError as exc:
            return self._err(404, str(exc))
        except (TypeError, ValueError) as exc:
            return self._err(400, f"tham số hình học không hợp lệ: {exc}")
        self._json(200, out)

    def _makeup_colors(self) -> None:
        """
        Trích bảng màu từ một ảnh SẢN PHẨM makeup (feedback vòng 2, mục B.4).

            POST /makeup/colors   {"path": "...", "count": 6}
            200   {"colors": [{"hex","bgr","ratio","ratio_image","lab","chroma"}, ...],
                   "kept": 0.07, "note": ""}

        `bgr` là list BGR 0..1 — ĐÚNG convention của `LipsParams.color` và `BlushParams.color`,
        nên UI gán thẳng vào params, không đổi hệ. Đảo R↔B một lần là cả bảng màu sai mà không
        có gì báo, nên hệ màu ở đây phải khớp NGUYÊN với chỗ nó sẽ được ghi vào.

        Nhận `path` (giống mọi endpoint ảnh khác của engine) chứ không nhận base64: ảnh sản phẩm
        của công ty nằm sẵn trên máy, và base64 phình 33% cho một thứ mà cả hai đầu đều đọc được
        bằng đường dẫn.

        `count` bị kẹp 1..12: quá 12 tông thì không còn là bảng màu để chọn nữa, và thuật toán
        chỉ chia 6 hộp trước khi gộp — xin nhiều hơn cũng không có gì để trả.

        ĐẶT TÊN cho màu là việc của UI: engine trả màu và độ phủ, tên do người dùng gõ và lưu
        cùng preset. Engine không giữ danh sách màu đã lưu — nó không có trạng thái nào của
        người dùng, và thêm cái đầu tiên là mở một cửa mới phải đồng bộ.
        """
        from retouch.makeup import extract_colors_file, reference_colour_file

        b = self._body()
        path = str(b.get("path") or "")
        if not path:
            return self._err(400, "thiếu 'path'")
        count = max(1, min(int(b.get("count") or 6), 12))
        try:
            region = b.get("region")
            out = reference_colour_file(path, str(region)) if region is not None else extract_colors_file(path, count=count)
        except FileNotFoundError as exc:
            return self._err(404, str(exc))
        except ValueError as exc:
            return self._err(400, str(exc))
        self._json(200, out)

    def _wb_pick(self) -> None:
        """
        ỐNG HÚT CÂN BẰNG TRẮNG (HM-RT-01).

            POST /wb/pick  {"path": "...", "x": 0.42, "y": 0.31, "r": 0.005}
            200  {"ok": true, "temperature": -38.7, "tint": 19.6, "trungTinh": true,
                  "canhBao": [], "lab": [..], "chroma": 6.5, "conLai": 0.004,
                  "tiLeGiu": 1.0, "soPixel": 201, "ms": 1.2}
            200  {"ok": false, "lyDo": "chay-sang" | "qua-toi" | "ngoai-anh", ...}

        `x`/`y` là toạ độ 0..1 trên ảnh CHƯA BIẾN ĐỔI (app chiếu qua `khungNet.ts`), `r` bán kính
        theo tỉ lệ cạnh dài — cùng quy ước nét cọ. Không nhận `params`: bước WB đứng đầu đoạn
        tuyến tính, đọc ảnh nguồn là đủ (lý lẽ ở `retouch/lay_mau.py`). Không ghi gì — trả hai
        con số, app ghi vào hai thanh sẵn có (một bước undo). «Không đo được» là 200 + `ok:false`
        chứ không phải 4xx: đó là câu trả lời về NỘI DUNG vùng chấm, không phải lỗi của request.

        Import TRONG hàm, đúng lệ mọi handler ở file này (`/health` phải sống trên máy chưa
        bootstrap).
        """
        from retouch import lay_mau

        b = self._body()
        src = str(b.get("path") or "")
        if not src:
            return self._err(400, "thiếu 'path'")
        try:
            x, y = float(b.get("x")), float(b.get("y"))
            r = float(b.get("r") if b.get("r") is not None else 0.005)
        except (TypeError, ValueError):
            return self._err(400, "'x', 'y', 'r' phải là số")
        try:
            out = lay_mau.wb_pick_file(src, x, y, r)
        except FileNotFoundError as exc:
            return self._err(404, str(exc))
        self._json(200, out)

    def _tone_bands(self) -> None:
        """
        Bản đồ dải tông (HM-RT-07): PNG RGBA khổ đã render, engine tô sẵn — thân ở `tong_cuc_bo.ban_do_overlay`.

            POST /tone/bands  {"path": "...", "params": {...}, "maxSize": 1600}
            → {"w", "h", "png": base64, "tam": [-8,-6,-4,-2,0], "mau": ["#8b5cf6", …], "ti_le": [5 số]}

        Phiên (`session_for`) dùng chung với `/preview` ⇒ trúng cache phiên, không dựng lại gì.
        """
        from retouch import tong_cuc_bo
        b = self._body()
        if not b.get("path"):
            return self._err(400, "thiếu 'path'")
        try:
            max_size = int(b.get("maxSize") or 1600)
        except (TypeError, ValueError):
            return self._err(400, "'maxSize' phải là số")
        return self._json(200, tong_cuc_bo.ban_do_overlay(b["path"], b.get("params") or {}, max_size))

    def _tat_pick(self) -> None:
        """
        KÉO TRỰC TIẾP TRÊN ẢNH — TAT (HM-RT-09).

            POST /tat/pick  {"path": "...", "params": {color, calibration, levels, curve,
                             pipeline_version}, "x": 0.42, "y": 0.31, "r": 0.002, "maxSize": 1800}
            200  {"ok": true, "truocCurve": {"rgb": [R,G,B], "kenh": [R,G,B]}, "truocHsl": [R,G,B],
                  "trongSo": [8], "dai": "orange" | null, "lab": [..], "nguon": "phien", "soPixel": 29,
                  "ms": 0.4}
            200  {"ok": false, "lyDo": "ngoai-anh"}

        Cùng hệ toạ độ và cùng hình học ô với `/wb/pick` (ảnh CHƯA BIẾN ĐỔI, `r` theo cạnh dài). KHÁC ở
        chỗ nhận `params`: giá trị «trước đường cong» phụ thuộc đoạn Camera Raw + Levels của công thức
        đang mở. App chỉ gửi bốn nhóm màu cần (rê chuột bắn tới ~20 lần/giây — không gửi cả cây nét
        cọ). `maxSize` (tuỳ chọn) = khổ nét app đang xin (`previewNonce`) — để tìm ĐÚNG phiên người dùng đang
        nhìn mà mượn memo đoạn Camera Raw. Không ghi gì — app đổi thanh HSL / điểm đường cong qua `setParam`.
        Lý lẽ ở `retouch/lay_mau.py` (khối TAT).
        """
        from retouch import lay_mau

        b = self._body()
        src = str(b.get("path") or "")
        if not src:
            return self._err(400, "thiếu 'path'")
        params = b.get("params")
        if params is not None and not isinstance(params, dict):
            return self._err(400, "'params' phải là object")
        try:
            x, y = float(b.get("x")), float(b.get("y"))
            r = float(b.get("r") if b.get("r") is not None else lay_mau.R_TAT)
            kho = int(b.get("maxSize")) if b.get("maxSize") is not None else None
        except (TypeError, ValueError):
            return self._err(400, "'x', 'y', 'r', 'maxSize' phải là số")
        try:
            out = lay_mau.tat_pick_file(src, params or {}, x, y, r, kho)
        except FileNotFoundError as exc:
            return self._err(404, str(exc))
        self._json(200, out)

    def _levels_than(self) -> "tuple | None":
        """Phần chung của các route đo trên đầu vào Levels (`/levels/auto` · `/levels/pick` · `/tone/match`): path + params
        (object) + maxSize. Lỗi ⇒ đã trả 400, về None."""
        b = self._body()
        src = str(b.get("path") or "")
        if not src:
            self._err(400, "thiếu 'path'")
            return None
        params = b.get("params")
        if params is not None and not isinstance(params, dict):
            self._err(400, "'params' phải là object")
            return None
        try:
            kho = int(b.get("maxSize")) if b.get("maxSize") is not None else None
        except (TypeError, ValueError):
            self._err(400, "'maxSize' phải là số")
            return None
        return b, src, params or {}, kho

    def _levels_auto(self) -> None:
        """
        LEVELS TỰ ĐỘNG (HM-RT-10).

            POST /levels/auto  {"path": "...", "params": {color, calibration, levels, curve, pipeline_version},
                                "mode": "tuong_phan" | "mau" | "mau_trung_tong", "maxSize": 1800}
            200  {"ok": true, "cheDo": "mau", "levels": {in_black…, channel, r: {…}, g: {…}, b: {…}},
                  "matNa": "matte" | "phien" | "phan-vung" | "ca-anh" | "khong", "nguon": "phien", "ms": 41.0,
                  "trungTinh": true}        ← chỉ «mau_trung_tong»: false = không có vùng trung tính (chỉ cân đầu mút)

        Đo trên ĐẦU VÀO Levels của công thức gửi lên, histogram có trọng số mặt nạ chủ thể (không bao giờ kích
        BiRefNet lạnh). Trả CẢ NHÓM Levels; app ghi vào thanh trong một bước undo. Lý lẽ ở `retouch/tu_can_levels.py`.
        """
        from retouch import tu_can_levels

        than = self._levels_than()
        if than is None:
            return None
        b, src, params, kho = than
        mode = str(b.get("mode") or "")
        if mode not in tu_can_levels.CHE_DO:
            return self._err(400, f"'mode' phải là một trong {list(tu_can_levels.CHE_DO)}")
        try:
            out = tu_can_levels.levels_auto_file(src, params, mode, kho)
        except FileNotFoundError as exc:
            return self._err(404, str(exc))
        self._json(200, out)

    def _tone_match(self) -> None:
        """
        KHỚP TÔNG THEO ẢNH MẪU (HM-RT-18, 24/09).

            POST /tone/match  {"path": "...", "params": {color, calibration, levels, curve, pipeline_version},
                               "refPath": "...", "refParams": {…cùng khuôn…}, "maxSize": 1800}
            200  {"ok": true, "curve": {"rgb": [x0, y0, …], "mode": "filmlike"}, "thang": false, "diem": 6,
                  "saiSo": {"truoc": 9.4, "sau": 0.6}, "matNa": {"dich": "phien", "mau": "phan-vung"},
                  "nguon": "phien", "ms": 180.0}
            200  {"ok": false, "lyDo": "mau-suy-bien" | "dich-suy-bien"}   (phân bố quá hẹp — không ghi gì)
            200  {"ok": false, "lyDo": "khac-noi-dung", "duThua": 14.2}   (lượt C 25/09: hai ảnh khác NỘI DUNG — không
                  đường tông hợp lý nào khớp được; khớp nữa là chuyển áo/tóc/khung hình — không ghi gì. Cũng trả khi
                  độ tin thấp tới mức trộn về đường thẳng đang có xoá hết thay đổi — `duThua` khi ấy < 10)
            ok:true còn kèm "doTin" 0..1 (< 1 ⇒ đã trộn về đường hiện tại), "giam" (độ tin < 0,75 — trộn đáng kể, app
            báo «khớp nhẹ tay»),
            "duThua" (thang 0..255) — đường sinh ra có dốc 1/3…3 (`khop_tong.DOC_TOI_DA`; khi trộn, chặn nới tới dốc của
            đường người dùng đang có).

        Đo độ sáng ảnh mẫu ở ĐẦU RA chuỗi tông của nó, ảnh đích ở ĐẦU VÀO đường RGB; CDF có trọng số mặt nạ chủ thể
        (không bao giờ kích BiRefNet lạnh). App ghi `curve.rgb` + `curve.mode` trong một bước undo. Lý lẽ:
        `retouch/khop_tong.py`. `saiSo` = khoảng cách phân vị trung bình (thang 0..255) trước/sau.
        """
        from retouch import khop_tong

        than = self._levels_than()
        if than is None:
            return None
        b, src, params, kho = than
        ref = str(b.get("refPath") or "")
        if not ref:
            return self._err(400, "thiếu 'refPath'")
        ref_params = b.get("refParams")
        if ref_params is not None and not isinstance(ref_params, dict):
            return self._err(400, "'refParams' phải là object")
        try:
            out = khop_tong.khop_file(src, params, ref, ref_params or {}, kho)
        except FileNotFoundError as exc:
            return self._err(404, str(exc))
        except khop_tong.PhanBoSuyBien as exc:
            # Ảnh mẫu/đích gần như một màu: khớp sẽ ép cả ảnh về một mức — từ chối, app không ghi điểm.
            return self._json(200, {"ok": False, "lyDo": f"{exc.ben}-suy-bien"})
        except khop_tong.KhacNoiDung as exc:
            # Hai ảnh khác nội dung (áo đen ↔ áo trắng, cận mặt ↔ nửa người): khớp sẽ chuyển nội dung chứ không phải
            # tông — từ chối, app không ghi điểm.
            return self._json(200, {"ok": False, "lyDo": "khac-noi-dung", "duThua": round(float(exc.du), 2)})
        self._json(200, out)

    def _levels_pick(self) -> None:
        """
        ỐNG HÚT LEVELS (HM-RT-11).

            POST /levels/pick  {"path": "...", "params": {… levels ĐÃ CHUẨN HOÁ …}, "x": 0.4, "y": 0.3,
                                "r": 0.002, "diem": "den" | "xam" | "trang", "maxSize": 1800}
            200  {"ok": true, "levels": {…}, "canhBao": [] | ["cham-tran"], "mau": [R,G,B], "nguon": "phien", "ms": 0.6}
            200  {"ok": false, "lyDo": "ngoai-anh" | "ngoai-dai"}

        Cùng hệ toạ độ + hình học ô với `/tat/pick`; mẫu = trung bình ô ở ĐẦU VÀO Levels. Chỉ ba bộ kênh đổi.
        """
        from retouch import lay_mau, tu_can_levels

        than = self._levels_than()
        if than is None:
            return None
        b, src, params, kho = than
        diem = str(b.get("diem") or "")
        if diem not in tu_can_levels.DIEM_ONG_HUT:
            return self._err(400, f"'diem' phải là một trong {list(tu_can_levels.DIEM_ONG_HUT)}")
        try:
            x, y = float(b.get("x")), float(b.get("y"))
            r = float(b.get("r") if b.get("r") is not None else lay_mau.R_TAT)
        except (TypeError, ValueError):
            return self._err(400, "'x', 'y', 'r' phải là số")
        try:
            out = tu_can_levels.levels_pick_file(src, params, x, y, r, diem, kho)
        except FileNotFoundError as exc:
            return self._err(404, str(exc))
        self._json(200, out)

    def _lut_thumbs(self) -> None:
        """
        Ô MẪU LUT DỰNG TRÊN MẶT CỦA ẢNH ĐANG MỞ (RT-10, 22/08).

            POST /lut/thumbs  {"path": "...", "cubes": ["melanin/Tawny", "", ...],
                               "size": 96, "amount": 50}
            200  {"thumbs": {"melanin/Tawny": "<base64 webp>", ...},
                  "missing": [...], "face": true, "size": 96, "amount": 50,
                  "cached": 7, "ms": 151.0, "lutRoot": "..."}

        Lý lẽ và các con số nằm ở `retouch/lutthumbs.py`; ở đây chỉ ba quyết định về HÌNH DẠNG
        CỦA CÂU TRẢ LỜI:

        1. MỘT LÔ MỘT REQUEST, không một-ô-một-request. 311 look chia thành 13 lượt thay vì 311
           lượt: mảnh mặt chỉ giải nén một lần, và `ThreadingHTTPServer` này không bị 311 kết
           nối chen vào giữa đường `/preview` mà người dùng đang chờ. Trần lô do
           `lutthumbs.BATCH_MAX` giữ — xin nhiều hơn thì phần dư bị cắt, không phải lỗi.

        2. JSON + base64, KHÔNG bytes thô như `/preview` hay `/thumb`. Hai route kia trả ĐÚNG
           MỘT ảnh nên bytes thô là dạng đúng; ở đây một câu trả lời mang 24 ảnh + một bảng
           «look nào hỏng», và dựng multipart thủ công cho việc đó là tự viết một bộ phân tích
           thứ hai ở phía app. Giá của base64 là +33% trên ~1,3 KB/ô, tức ~10 KB mỗi lô trên
           localhost — rẻ hơn hẳn một lớp mã phải tự kiểm.

        3. `face` ĐI RA NGOÀI. `false` nghĩa là lô này cắt GIỮA khung vì sổ dò mặt còn rỗng
           (ảnh vừa mở, `/preview` chưa xong) — app dùng nó để biết mà hỏi lại sau, thay vì
           đóng đinh một bảng ô cắt giữa cho cả phiên. Không có trường này thì thứ duy nhất
           người dùng thấy là «hôm nay ô mẫu tự nhiên xấu», không có gì để lần ra.
        """
        from retouch import lutthumbs

        b = self._body()
        src = str(b.get("path") or "")
        if not src:
            return self._err(400, "thiếu 'path'")
        cubes = b.get("cubes")
        if not isinstance(cubes, list) or not cubes:
            return self._err(400, "'cubes' phải là danh sách id LUT, không rỗng")
        # Ép về chuỗi Ở ĐÂY chứ không trong `thumbs()`: id đi thẳng vào một phép ghép đường dẫn,
        # và một phần tử `null`/số từ JSON sẽ thành `Path/'None.cube'` — im lặng, ra `missing`.
        cubes = [str(c) for c in cubes if isinstance(c, str)]
        if not cubes:
            return self._err(400, "'cubes' không có phần tử chuỗi nào")

        root = _lut_root()
        try:
            out = lutthumbs.thumbs(src, cubes,
                                   size=int(b.get("size") or lutthumbs.SIZE_DEFAULT),
                                   amount=float(b.get("amount") if b.get("amount") is not None
                                                else 50.0),
                                   lut_root=root)
        except FileNotFoundError as exc:
            return self._err(404, str(exc))
        except (TypeError, ValueError):
            return self._err(400, "'size'/'amount' phải là số")

        self._json(200, {
            **out,
            "thumbs": {k: base64.b64encode(v).decode("ascii") for k, v in out["thumbs"].items()},
            # Kho engine ĐANG đọc — cùng giá trị `/health` khai. Trả kèm để app đối chiếu khi
            # `missing` dài bất thường: kho dời chỗ và tên look gõ sai cho ra cùng triệu chứng.
            "lutRoot": root,
        })

    def _preview(self) -> None:
        """
        Render ảnh PROXY và trả thẳng JPEG. Đồng bộ — UI gọi mỗi lần nhả slider.

        Trả bytes ảnh chứ không phải base64 trong JSON: base64 phình 33% và bắt cả hai đầu
        phải mã hoá/giải mã thêm một lượt, trên đúng đường đi cần nhanh nhất.
        """
        from retouch.pipeline import Cancelled, render_preview
        b = self._body()
        if not b.get("path"):
            return self._err(400, "thiếu 'path'")
        # Cùng hàng rào SVG với `_jobs_post`: vector không có đường nào vào pipeline ảnh.
        if str(b["path"]).lower().endswith(".svg"):
            return self._err(400, "file .svg không mở được trong pipeline ảnh — "
                                  "SVG chỉ dùng làm logo/lớp design")
        try:
            jpg, meta = self._preview_dung(b, render_preview)
        except Cancelled:
            # HM-KT-06: lượt bị `/preview-huy` cắt ở ranh bước — KHÔNG phải lỗi (không log_err, không 500). App đã
            # bỏ lượt này (thường đã đóng socket), nên ghi hỏng vì ống gãy là chuyện bình thường, nuốt im.
            try:
                self._json(409, {"huy": True})
            except (BrokenPipeError, ConnectionResetError):
                pass
            return
        self._send(200, jpg, "image/jpeg",
                   {"X-Retouch-Meta": _meta_json(_them_so_ram(meta))})

    def _preview_dung(self, b: dict[str, Any], render_preview: Any) -> "tuple[bytes, dict[str, Any]]":
        """Thân dựng của `_preview` — tách ra để `Cancelled` (HM-KT-06) bắt được ở MỘT chỗ."""
        # `skipCrop` chỉ bật khi công cụ Crop đang mở — xem `Session.render`.
        jpg, meta = render_preview(b["path"], b.get("params") or {},
                                   max_size=int(b.get("maxSize") or 1600),
                                   skip_crop=bool(b.get("skipCrop")),
                                   # Khung CHỐT (không phải khung kéo) — LaMa nền khỏi chờ 1,5 s lặng.
                                   chot=bool(b.get("chot")),
                                   # CORE-01 (18/09). `khongDem` = khung PHỤ (B′/Before): không đè ô đệm K=1 của
                                   # khung After. `lamaPoll` = lượt hỏi-lại LaMa: còn treo thì thân RỖNG + meta
                                   # `khongDoi` (app giữ nguyên ảnh đang hiện). App cũ không gửi ⇒ hành vi cũ.
                                   khong_dem=bool(b.get("khongDem")),
                                   hoi_lama=bool(b.get("lamaPoll")),
                                   # B1 (19/09): `tuongTac` = khổ KHUNG TƯƠNG TÁC cho khung kéo Da/Bóp mặt (engine
                                   # tự rơi về khung nét khi chưa có neo/phiên ấm).
                                   tuong_tac=_so_nguyen(b.get("tuongTac")),
                                   # HM-KT-06: số thế hệ app gắn cho lượt — ghi sổ để `/preview-huy` cắt
                                   # được ở ranh bước. App cũ không gửi ⇒ 0 ⇒ không ghi sổ, dựng y như trước.
                                   the_he=_so_nguyen(b.get("theHe")))
        return jpg, meta

    def _preview_huy(self) -> None:
        """
        `POST /preview-huy {theHe}` (HM-KT-06) — bật cờ huỷ cho mọi lượt `/preview` ĐANG TÍNH có số thế hệ
        ≤ `theHe`; lượt ấy dừng ở ranh bước kế và trả 409 `{huy:true}`. CHỈ nâng cờ: không chờ, không đụng ô đệm,
        không chạm lượt nào tới SAU lệnh này (xem `retouch/huy_preview.py` — vì sao không phải mức sàn toàn cục).
        Trả `{huy: n}` = số lượt vừa bị bật cờ (0 = lượt ấy đã xong trước khi lệnh tới — không có gì để cắt).
        """
        from retouch import huy_preview
        b = self._body()
        the_he = _so_nguyen(b.get("theHe"))
        if the_he <= 0:
            return self._err(400, "thiếu 'theHe' (số nguyên dương)")
        self._json(200, {"huy": huy_preview.huy(the_he)})

    def _lam_am_tuong_tac(self) -> None:
        """
        `POST /lam-am-tuong-tac {path, params, maxSize (khổ TẠM), khoNet}` — LÀM ẤM tầng khung tương tác lúc app RẢNH
        (B1, 19/09): dựng phiên nháp khổ tạm + dựng thử MỘT khung tạm từ neo của phiên nét khổ `khoNet` (vứt ảnh), để
        cú kéo Da/Bóp mặt đầu tiên không phải trả 1,3–1,7 s dựng phiên. Route RIÊNG chứ không phải một cờ của
        `/preview`: đây không phải một khung — không ảnh trả về, không ai đếm nó như một lượt render.
        """
        from retouch.pipeline import render_preview
        b = self._body()
        if not b.get("path"):
            return self._err(400, "thiếu 'path'")
        if str(b["path"]).lower().endswith(".svg"):
            return self._err(400, "file .svg không mở được trong pipeline ảnh")
        _jpg, meta = render_preview(b["path"], b.get("params") or {},
                                    max_size=_so_nguyen(b.get("maxSize")) or 1000,
                                    lam_am=True, tuong_tac=_so_nguyen(b.get("khoNet")))
        self._json(200, meta)

    #: Trần một lượt chờ `GET /lama-wait`. Luồng request KHÔNG biết app đã đóng socket chừng nào còn ngủ trên
    #: điều kiện, nên một lượt bị app bỏ (đổi ảnh, công thức mới) sống tối đa chừng này rồi tự về — app hỏi
    #: tiếp bằng lượt mới nếu còn đuổi. 5 s: dài hơn một ô LaMa 512² trên CPU (~1–2,2 s), ngắn hơn hạn 8 s.
    _LAMA_WAIT_TRAN_MS = 5000

    def _lama_wait(self) -> None:
        """
        `GET /lama-wait?moc=N&timeoutMs=T` — NGỦ tới khi số-đời LaMa nền vượt `N` (một trạm vừa ghi memo xong)
        hoặc hết hạn; trả `{moc, changed, waitedMs}`. App gọi nó sau một khung `lamaPending` với `N` =
        `lamaMoc` của chính khung ấy, và xin khung ghép NGAY khi `changed` — thay cho nhịp hỏi 400 ms.

        KHÔNG CẦM KHOÁ NÀO của đường render: không phiên, không trạm, không ô — chỉ khoá riêng của điều kiện
        (`wrinkle.cho_lama_moc`). Số-đời là của CẢ TIẾN TRÌNH: một ô LaMa của ảnh/mặt KHÁC xong cũng đánh
        thức — app hỏi lại, khung vẫn treo thì nhận thân rỗng (`khongDoi`) và chờ tiếp với số-đời mới; rẻ, và
        không bao giờ sót. Tham số hỏng → 400, không ngủ.
        """
        from retouch import wrinkle                        # nạp trễ, cùng lệ mọi handler ảnh
        q = parse_qs(urlparse(self.path).query)
        try:
            moc = int((q.get("moc") or [""])[0])
            han_ms = int((q.get("timeoutMs") or [str(self._LAMA_WAIT_TRAN_MS)])[0])
        except ValueError:
            return self._err(400, "`moc` và `timeoutMs` phải là số nguyên")
        han_ms = max(0, min(self._LAMA_WAIT_TRAN_MS, han_ms))
        t0 = time.monotonic()
        nay = wrinkle.cho_lama_moc(moc, han_ms / 1000.0)
        self._json(200, {"moc": int(nay), "changed": bool(nay > moc),
                         "waitedMs": round((time.monotonic() - t0) * 1000)})

    def _preview_lut(self) -> None:
        """
        KHỐI MÀU cho KÉO MÀU — `f(params)` trên lưới 33³, không chạm ảnh, vài ms; xem
        `retouch/lut_keo.py` (app giữ hai khối cũ/mới và tính `After + Δf(Before)` bằng shader).
        Trả 33³×3 byte RGB8 thô (không base64, cùng lý do với `/preview`), meta trong header.
        """
        from retouch.lut_keo import khoi_mau
        from retouch.pipeline import _tuning
        b = self._body()
        raw, meta = khoi_mau(b.get("params") or {}, _tuning())
        self._send(200, raw, "application/octet-stream", {"X-Retouch-Meta": _meta_json(meta)})

    def _preview_alpha(self) -> None:
        """
        HỆ SỐ GHÉP CHỦ THỂ cho lớp LUT kéo màu trên công thức THAY NỀN (25/09) — xem `pipeline.alpha_ghep_preview`.
        `{path, maxSize, params, skipCrop}` như `/preview`; trả `w·h` byte 8-bit thô (không PNG: một lượt nén cho
        ~2 MB qua localhost là tốn thêm chứ không lời), meta trong header. Mặt nạ lạnh / ngoài hợp đồng ⇒ thân rỗng.
        """
        from retouch.pipeline import alpha_ghep_preview
        b = self._body()
        if not b.get("path"):
            return self._err(400, "thiếu 'path'")
        raw, meta = alpha_ghep_preview(b["path"], b.get("params") or {}, max_size=int(b.get("maxSize") or 1600),
                                       skip_crop=bool(b.get("skipCrop")))
        self._send(200, raw, "application/octet-stream", {"X-Retouch-Meta": _meta_json(meta)})

    def _tile(self) -> None:
        """
        MỘT Ô ở ĐỘ PHÂN GIẢI THẬT (1:1) — nút «100%» của khung xem.

            POST /tile   {"path": "...", "params": {...}, "rect": [x, y, w, h], "format": "png"}
            200          PNG bytes  +  header `X-Retouch-Meta` = {frameWidth, x, y, w, h, ms…}

        DÙNG LẠI TÊN HEADER CỦA `/preview`, không đặt tên mới. `Access-Control-Expose-Headers`
        trong `_send` liệt kê từng tên một, và một header không có trong danh sách đó thì
        `getHeader()` phía app trả **null mà không báo lỗi** — cái bẫy đã ghi nguyên văn ở đó và
        đã sập một lần với `X-Design-Id`. Một cái tên mới là một dòng nữa phải nhớ sửa; cùng
        một cái tên thì không có gì để quên. Nghĩa của nó vẫn nhất quán: «engine nói gì về khối
        bytes vừa gửi kèm».

        `rect` chuẩn hoá 0..1 theo KHUNG ĐÃ XỬ LÝ (sau cắt/xoay) — xem `render_tile`.

        CHẶN, và có chủ ý — cùng lập luận với `/matte`. Ô đầu tiên của một bộ tham số phải dựng
        cả khung 44,8 MP, tốn đúng bằng một lần xuất file (đo 1,01×); mọi ô sau đó rẻ hơn 447
        lần vì khung đã nằm trong đệm. UI chỉ cần biết "xong chưa", và `renderMs` trong header
        nói thẳng lần này có phải trả tiền hay không, để app biết lúc nào cần hiện «đang tải ô».

        Trả bytes ảnh chứ không base64 trong JSON, đúng lý do của `/preview`: một ô 1200×800
        PNG là ~2 MB, base64 hoá là phình thêm 33% trên đúng đường đi vừa mới đắt.
        """
        from retouch.pipeline import render_tile
        b = self._body()
        if not b.get("path"):
            return self._err(400, "thiếu 'path'")
        rect = b.get("rect")
        if not isinstance(rect, (list, tuple)) or len(rect) != 4:
            return self._err(400, "thiếu 'rect' — cần [x, y, w, h] chuẩn hoá 0..1")
        try:
            rect4 = [float(v) for v in rect]
        except (TypeError, ValueError):
            return self._err(400, "'rect' phải là bốn số 0..1")
        # NaN/Infinity lọt vào là `int(np.clip(...))` nổ thành 500 trần trụi ở tận trong engine.
        # Một phép chia cho 0 ở phía app (khung xem rộng 0 px lúc đang mở panel) ra đúng thứ đó,
        # nên đây không phải ca lý thuyết. Chặn tại cửa, kèm câu nói được.
        if not all(map(math.isfinite, rect4)):
            return self._err(400, "'rect' có giá trị không hữu hạn (NaN/Infinity)")
        fmt = str(b.get("format") or "png").lower()
        if fmt not in ("png", "jpg", "jpeg"):
            return self._err(400, "'format' chỉ nhận png hoặc jpg")
        hoan = _hoan_o_khi_xuat(b["path"], b.get("params") or {})
        data, meta = render_tile(b["path"], b.get("params") or {}, rect4, fmt=fmt,
                                 quality=int(b.get("quality") or 95))
        if hoan:
            meta["hoanDoXuatMs"] = hoan
        ctype = "image/png" if meta["format"] == "png" else "image/jpeg"
        # Ô 1:1 dựng khung 44,8 MP — đường đắt NHẤT về RAM trong cả app, nên nó cũng phải khai
        # sổ và cũng phải là một lượt quét trần, y như `/preview`.
        self._send(200, data, ctype, {"X-Retouch-Meta": _meta_json(_them_so_ram(meta))})

    def _ai_hop(self) -> None:
        """
        HỘP QUANH MẶT NẠ ở khổ gốc, thu về khổ làm việc cho `sd-cli` (HM-AI-09).

            POST /ai/hop   {"path", "params", "strokes": [...], "edge": 512|1024}
            200            PNG hộp ở khổ làm việc + `X-Retouch-Meta` = {frameWidth, frameHeight,
                           x, y, w, h, imageWidth, imageHeight, renderMs, cached, ms}

        Khung lấy từ `tile_frame` — ĐÚNG pixel của bản xuất (đi qua `_render_full`), đúng ô đệm của nút
        100%; `/ai/ghep` ngay sau đó trúng ô ấy nên không dựng lại 45 MP lần hai. App gửi `params` đã bỏ
        cắt/xoay (khung đầy đủ, cùng hệ toạ độ với nét cọ) — xem `paramsKhungDay` bên app.
        Header dùng lại tên `X-Retouch-Meta` — cùng lý do ghi ở `_tile`.
        """
        import cv2
        from retouch import ai_ghep
        from retouch.pipeline import tile_frame
        b = self._body()
        if not b.get("path"):
            return self._err(400, "thiếu 'path'")
        try:
            edge = int(b.get("edge") or 0)
        except (TypeError, ValueError):
            edge = 0
        if edge not in (512, 1024):
            return self._err(400, "'edge' chỉ nhận 512 hoặc 1024")
        # Kiểm nét TRƯỚC khi dựng 45 MP: nét rỗng mà để tới sau lượt dựng là bắt người dùng chờ chục giây
        # cho một câu «tô vùng trước đã».
        if ai_ghep.bbox_net(b.get("strokes"), 1, 1) is None:
            return self._err(400, "Paint a region first.")
        frame, cached, render_ms = tile_frame(b["path"], b.get("params") or {})
        t0 = time.time()
        H, W = frame.shape[:2]
        try:
            x, y, w, h = ai_ghep.hop_quanh_mat_na(b.get("strokes"), W, H)
        except ai_ghep.LoiGhep as exc:
            return self._err(400, str(exc))
        iw, ih = ai_ghep.kho_lam_viec(w, h, edge)
        hop = frame[y:y + h, x:x + w]
        nho = hop if (iw, ih) == (w, h) else cv2.resize(hop, (iw, ih), interpolation=cv2.INTER_AREA)
        ok, buf = cv2.imencode(".png", nho, [cv2.IMWRITE_PNG_COMPRESSION, 1])
        if not ok:
            raise RuntimeError("Không mã hoá được hộp quanh mặt nạ")
        meta = {"frameWidth": int(W), "frameHeight": int(H), "x": x, "y": y, "w": w, "h": h,
                "imageWidth": iw, "imageHeight": ih, "cached": bool(cached), "renderMs": int(render_ms),
                "ms": round((time.time() - t0) * 1000)}
        self._send(200, buf.tobytes(), "image/png", {"X-Retouch-Meta": _meta_json(_them_so_ram(meta))})

    def _ai_ghep(self) -> None:
        """
        GHÉP ảnh `sd-cli` vừa sinh về KHỔ GỐC, ghi PNG vào sân tạm của tab AI (HM-AI-09).

            POST /ai/ghep  {"path", "params", "hop": {x,y,w,h}, "plan": ImageInputPlan,
                            "sinh": <png sd-cli>, "matNa": <png mặt nạ>}
            200            {"path": <sky-ai-ghep-….png>, "width", "height", "ms", "renderMs", …}

        Đọc/ghi CHỈ trong sân `retouch-ai-<pid>` (`ai_ghep.duong_san`), file ra đặt cạnh ảnh sinh với tiền
        tố `sky-ai-` — tức đi tiếp đúng vòng đời sẵn có: «Giữ» = `sdcpp_luu_anh`, «Bỏ» = `ai_discard_result`,
        thoát app = `aive::clear_in`. Engine KHÔNG có đường ghi file kết quả nào ra ngoài sân.
        """
        import cv2
        from retouch import ai_ghep
        from retouch.pipeline import tile_frame
        b = self._body()
        if not b.get("path"):
            return self._err(400, "thiếu 'path'")
        try:
            sinh = ai_ghep.duong_san(b.get("sinh"))
            mat_na = ai_ghep.duong_san(b.get("matNa"))
            if sinh.parent != mat_na.parent:
                raise ai_ghep.LoiGhep("ảnh sinh và mặt nạ không cùng sân tạm")
        except ai_ghep.LoiGhep as exc:
            return self._err(400, str(exc))
        from retouch import core   # đọc qua cửa chung (HEIC/RAW/ICC/Unicode) — test_tab_ai_doc_anh
        anh_sinh = core.imread(str(sinh), cv2.IMREAD_COLOR)
        anh_mn = core.imread(str(mat_na), cv2.IMREAD_GRAYSCALE)
        if anh_sinh is None or anh_mn is None:
            return self._err(400, "không đọc được ảnh sinh hoặc mặt nạ")
        frame, cached, render_ms = tile_frame(b["path"], b.get("params") or {})
        t0 = time.time()
        try:
            out, so = ai_ghep.ghep_ve_kho_goc(frame, b.get("hop"), anh_sinh, anh_mn, b.get("plan"))
        except ai_ghep.LoiGhep as exc:
            return self._err(400, str(exc))
        t_ghep = time.time()
        dich = ai_ghep.ghi_png(out, sinh.parent)
        H, W = out.shape[:2]
        del out
        return self._json(200, {"path": str(dich), "width": int(W), "height": int(H),
                                "cached": bool(cached), "renderMs": int(render_ms),
                                "ghepMs": round((t_ghep - t0) * 1000),
                                "ghiMs": round((time.time() - t_ghep) * 1000), **so})

    def _render_size(self) -> None:
        """
        Khổ file XUẤT RA cho một bộ (ảnh, crop, maxLongEdge) — để app thôi tự đoán.

        Trả `{width, height, exact}`. `exact=true` khi con số đúng TỪNG PIXEL (không crop,
        hoặc crop/góc thuần số học ở khổ gốc); crop bám mặt (eye_alignment/subject_locate)
        tính trên phiên preview đang nóng rồi quy về khổ gốc — lệch tối đa ±1–2 px, và nói
        thật bằng `exact=false` thay vì im lặng.
        """
        from retouch.pipeline import render_output_size
        b = self._body()
        if not b.get("path"):
            return self._err(400, "thiếu 'path'")
        v = b.get("maxLongEdge")
        try:
            long_edge = int(v) if v not in (None, False, "") else None
        except (TypeError, ValueError):
            long_edge = None
        return self._json(200, render_output_size(
            b["path"], b.get("params") or {}, long_edge))

    def _landmarks(self) -> None:
        """
        Hình học khuôn mặt cho lớp hiển thị đè. KHÔNG trả ảnh — chỉ vài KB JSON.

        Tách khỏi `/preview` có chủ ý: lớp hiển thị bật/tắt độc lập với việc kéo thanh trượt, và
        nhồi mấy nghìn toạ độ vào header của MỌI khung hình khi kéo là trả tiền cho thứ hầu như
        lúc nào cũng đang tắt.
        """
        from retouch.pipeline import landmark_overlay
        b = self._body()
        if not b.get("path"):
            return self._err(400, "thiếu 'path'")
        kho = _kho_landmarks(b["path"], int(b.get("maxSize") or 1600))
        data = _landmarks_mot_luot(b["path"], b.get("params") or {}, kho,
                                   lambda: landmark_overlay(b["path"], b.get("params") or {}, max_size=kho))
        return self._json(200, data)

    def _faces_match(self) -> None:
        """
        R1 (26/09): mặt `i` theo luật mặt của công thức `from` là mặt nào theo luật của `to` — app gọi TRƯỚC khi nâng một
        ảnh có makeup riêng từng mặt (`FaceMakeup.index`), để chỉ số đi theo đúng NGƯỜI. Luật ghép: `retouch/ghep_mat.py`.
        """
        from retouch.ghep_mat import ghep_theo_anh
        b = self._body()
        if not b.get("path"):
            return self._err(400, "thiếu 'path'")
        try:
            tu, sang = int(b.get("from")), int(b.get("to"))
        except (TypeError, ValueError):
            return self._err(400, "'from'/'to' phải là số")
        return self._json(200, ghep_theo_anh(b["path"], tu, sang))

    def _reshape_region(self) -> None:
        """
        «Soi vùng» MỘT slider bóp mặt: heatmap trọng số + mũi tên hướng kéo.

        Tách khỏi `/landmarks` cùng lý do `/landmarks` tách khỏi `/preview`: heatmap là một
        PNG khổ preview cho TỪNG slider — trả cả 71 slider (`anatomy.SPEC`, đếm 24/09) mỗi lượt bật overlay là hàng chục
        MB cho thứ người dùng chỉ nhìn một thanh một lúc. Phiên (`session_for`) dùng chung
        với `/preview` nên slider thứ hai trở đi trúng cache, không dựng lại gì.
        """
        from retouch.pipeline import region_overlay
        b = self._body()
        if not b.get("path"):
            return self._err(400, "thiếu 'path'")
        if not b.get("slider"):
            return self._err(400, "thiếu 'slider'")
        try:
            v = b.get("value")
            value = -60.0 if v in (None, "") else float(v)
            max_size = int(b.get("maxSize") or 1600)
            face = int(b.get("face") or 0)
        except (TypeError, ValueError):
            return self._err(400, "'value'/'maxSize'/'face' phải là số")
        try:
            data = region_overlay(b["path"], b.get("params") or {}, str(b["slider"]),
                                  value=value, max_size=max_size, face=face)
        except ValueError as exc:
            # `region_overlay` ném ValueError kèm TÊN slider — 400 chứ không 500: gõ sai tên
            # là lỗi phía gọi, và app cần đọc được tên sai trong thông báo.
            return self._err(400, str(exc))
        return self._json(200, data)

    def _thumb(self) -> None:
        """
        Ảnh nhỏ cho filmstrip: ảnh GỐC, không qua pipeline.

        Cố ý KHÔNG dùng lại `/preview` với `maxSize` nhỏ. `/preview` giải nén đủ 45 MP rồi mới
        thu nhỏ (~1.8 s/ảnh) và còn dựng cả phiên phân tích — với bốn mươi ảnh trong một buổi
        chụp thì đó là hơn một phút chỉ để vẽ mấy ô 56px. `IMREAD_REDUCED_COLOR_8` bảo libjpeg
        giải nén thẳng ở 1/8 kích thước, ngay trong lúc giải mã.

        Và ảnh nhỏ luôn là ảnh GỐC, không phải bản đã retouch: nó để NHẬN RA tấm nào, nên nó
        phải đứng yên trong khi người ta kéo slider.
        """
        import cv2
        from retouch import core, giai_ma_sau

        b = self._body()
        path = b.get("path")
        if not path:
            return self._err(400, "thiếu 'path'")

        # SVG: trả NGUYÊN VĂN với đúng Content-Type để webview tự vẽ vector — `core.imread`
        # không decode được nó (trả None → 404 «Không đọc được ảnh» dù file lành), và đây
        # chính là đường app đọc lại asset đã import ở bản trình duyệt (`assetLibrary.ts`
        # probe qua `/thumb`). CHỈ phục vụ file trong thư mục `/import` đã ghi: route này
        # nhận path tự do, và trả nguyên-byte một file tuỳ ý trên máy là một quyền mới
        # không ai xin — ảnh raster thì `/thumb` chỉ trả bản 512px nên mới được dễ dãi.
        p = Path(str(path))
        if p.suffix.lower() == ".svg":
            if not p.is_file():
                return self._err(404, f"Không tìm thấy file: {p}")
            if not _dir_is(p.resolve(), _import_dir().resolve()):
                return self._err(400, f"file .svg chỉ phục vụ từ {_import_dir()}")
            # CSP khoá script: app chỉ vẽ svg qua <img>/blob (script không chạy ở đó), nhưng
            # một SVG độc mà mai kia có đường mở dạng document là script chạy TRÊN ORIGIN
            # engine — origin có CORS `*` và các endpoint ghi file. Một dòng header đóng hẳn.
            return self._send(200, p.read_bytes(), "image/svg+xml",
                              extra={"Content-Security-Policy":
                                     "default-src 'none'; style-src 'unsafe-inline'"})

        # RAW công thức ≥ 7 (`params.pipeline_version` app gửi kèm): CÙNG chế độ giải mã với phiên
        # (`giai_ma_sau.che_do_giai_ma` — vai sáng nén) ⇒ ô dải phim không cháy ở chỗ khung xem không cháy.
        # Không gửi `params` / công thức 1–6 / nguồn không phải RAW ⇒ đường cũ từng bit.
        ct = b.get("params")
        if giai_ma_sau.che_do_giai_ma(p, ct if isinstance(ct, dict) else None) == giai_ma_sau.RAW_VAI:
            img = giai_ma_sau.raw_vai_nho(p)
        else:
            img = core.imread(path, cv2.IMREAD_REDUCED_COLOR_8)
        if img is None:
            return self._err(404, f"Không đọc được ảnh: {path}")

        size = max(32, min(int(b.get("size") or 160), 512))
        h, w = img.shape[:2]
        k = size / max(h, w)
        if k < 1:
            img = cv2.resize(img, (max(1, round(w * k)), max(1, round(h * k))),
                             interpolation=cv2.INTER_AREA)

        ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 82])
        if not ok:
            return self._err(500, "Không mã hoá được ảnh nhỏ")
        self._send(200, buf.tobytes(), "image/jpeg")

    def _cull_post(self) -> None:
        """
        `POST /cull {paths: [...]}` → 202 + `job.public()` — xếp một lô CHẤM GỢI Ý (HM-AI-04) vào
        `CULL_JOBS`. Theo dõi: `GET /cull/{id}/events` (SSE, khung `progress` mang `goiY`),
        `GET /cull/{id}` (đủ `outputs`), huỷ: `DELETE /cull/{id}`. Chỉ ĐỌC ảnh.
        """
        b = self._body()
        paths = b.get("paths")
        if (not isinstance(paths, list) or not paths
                or not all(isinstance(p, str) and p for p in paths)):
            return self._err(400, "'paths' phải là danh sách đường dẫn ảnh (không rỗng)")
        if len(paths) > _TRAN_ANH_CHAM:
            return self._err(400, f"một lô chấm tối đa {_TRAN_ANH_CHAM} ảnh, nhận {len(paths)}")
        job = Job(id=uuid.uuid4().hex[:12], photos=[{"path": p} for p in dict.fromkeys(paths)],
                  settings={})
        CULL_JOBS.add(job)
        self._json(202, job.public())

    def _jobs_post(self) -> None:
        b = self._body()
        if b.get("apiVersion") != API_VERSION:
            return self._err(400, f"apiVersion phải là {API_VERSION!r}, nhận được {b.get('apiVersion')!r}")
        photos = b.get("photos") or []
        if not photos:
            return self._err(400, "'photos' rỗng")
        settings = b.get("settings") or {}
        # ── `settings.params` BỊ TỪ CHỐI (TAY-A19, Codex chốt 26/09 theo quyền Boss giao) ───────────────────────────
        # `render_file` chỉ đọc `photos[i].params`; tham số nhét vào `settings` bị bỏ qua IM LẶNG ⇒
        # cả lô ra y ảnh gốc, 202 xanh. Thành-công-sai tệ hơn 400. Tầng `render_file` giữ nguyên
        # (`tests/test_params_theo_anh.py` canh cả hai tầng).
        if "params" in settings:
            return self._err(400, "settings.params không được nhận — tham số chỉnh ảnh đi theo TỪNG ẢNH: "
                                  "đặt vào photos[i].params")
        # ── LỚP DESIGN: kiểm TRƯỚC KHI XẾP HÀNG ────────────────────────────────────────────
        # `photos[i].design` và `settings.design`/`settings.maxLongEdge` vốn đã đi qua nguyên
        # vẹn vào `render_file` (Job giữ hai dict thô), nên đoạn này KHÔNG phải để "cho đi
        # qua" — nó là để hỏng SỚM. Không có nó thì một id design sai chính tả chỉ lộ ra ở
        # ảnh thứ 27 của lô, sau hai mươi phút chờ, dưới dạng job "failed" giữa chừng với 26
        # file đã ghi ra đĩa. Ở đây thì người dùng nhận 400 kèm tên ảnh trước khi mất gì.
        if settings.get("design") is not False:
            for i, ph in enumerate(photos):
                # `designTheoKenh` (P2-A) đi qua ĐÚNG hàng rào này, không có cửa riêng: nó là
                # cùng một thứ — đường dẫn tới file lớp trong `_design_dir()` — chỉ khác chỗ
                # đứng. Một cửa thứ hai cho cùng khái niệm là một cửa sẽ quên khoá.
                bo = [("design", ph.get("design"))]
                tk = ph.get("designTheoKenh")
                if isinstance(tk, dict):
                    bo.extend((f"designTheoKenh[{k!r}]", v) for k, v in tk.items())
                elif tk is not None:
                    return self._err(400, f"photos[{i}].designTheoKenh phải là object")
                for nhan, d in bo:
                    if not isinstance(d, dict):
                        continue
                    paths = list(d.get("bands") or ([d["path"]] if d.get("path") else []))
                    if not paths:
                        return self._err(400, f"photos[{i}].{nhan} không có 'path' lẫn 'bands'")
                    for pth in paths:
                        fl = Path(pth)
                        if not fl.is_file():
                            return self._err(
                                400, f"photos[{i}].{nhan} trỏ tới file không có: {pth}")
                        # Buộc nằm trong thư mục của `POST /design/layer`. Lớp design LUÔN do
                        # app dựng và nạp lên, không bao giờ là file người dùng chọn từ đĩa —
                        # nên bất kỳ đường dẫn nào khác đều là lỗi của app, và để nó qua là
                        # biến endpoint này thành đường đọc file tuỳ ý.
                        if fl.resolve().parent != _design_dir().resolve():
                            return self._err(
                                400, f"photos[{i}].{nhan} nằm ngoài {_design_dir()}: {pth}")
        # ── MỨC EXIF (mũi X, 23/08): kiểm-SỚM, cùng lẽ hỏng-SỚM với khối design ở trên ────
        # `exif.chuan_muc` bên pipeline quy giá trị lạ về "copy" — an toàn cho DỮ LIỆU (không
        # tự xoá gì của người dùng). Nhưng «an toàn» ở tầng ấy là NGUY HIỂM ở tầng này: app gõ
        # nhầm "clean" thay vì "sach" thì engine im lặng chép nguyên số seri máy vào 1 500
        # file, trong khi màn hình đang nói với người dùng rằng lô ấy đã sạch. Một 400 tức thì
        # là cách duy nhất để lời hứa của UI và việc engine làm không thể lệch nhau.
        # (Mức của TỪNG KÊNH kiểm trong vòng `kenh` ngay dưới — cùng một bảng ba chuỗi.)
        eo_lo = settings.get("exifOut")
        if eo_lo is not None and eo_lo not in _EXIF_OUT_HOP_LE:
            return self._err(400, f"settings.exifOut chỉ nhận {' | '.join(_EXIF_OUT_HOP_LE)}, "
                                  f"nhận được {eo_lo!r}")
        # ── LÀM NÉT ĐẦU RA (HM-RT-03): kiểm-SỚM, cùng lẽ với khối EXIF ngay trên ───────
        # `sharpen.chuan_muc_net` quy giá trị lạ về `tat` — an toàn cho pixel, nhưng ở tầng này
        # là nói dối: người dùng chọn «Web», lô ra mềm như cũ, không một dòng nào giải thích.
        # (Mức của TỪNG KÊNH kiểm trong vòng `kenh` bên dưới — cùng một bảng ba chuỗi.)
        nx_lo = settings.get("lamNetXuat")
        if nx_lo is not None and nx_lo not in _NET_XUAT_HOP_LE:
            return self._err(400, f"settings.lamNetXuat chỉ nhận {' | '.join(_NET_XUAT_HOP_LE)}, "
                                  f"nhận được {nx_lo!r}")
        # ── PHÓNG TO AI (04/09): kiểm-SỚM, cùng lẽ với hai khối trên ─────────────────────────
        # `_ty_le_phong_to` bên pipeline quy giá trị lạ về 1 — an toàn cho lô (mất tính năng
        # chứ không hỏng file). Nhưng ở tầng này thì «âm thầm về 1» là nói dối: người dùng chọn
        # ×4, chờ hết lô, rồi nhận về đúng bộ ảnh khổ cũ mà không có một dòng nào giải thích.
        # Và ca đắt nhất là CHƯA TẢI TRỌNG SỐ: không kiểm ở đây thì lô 300 ảnh chạy tới ảnh
        # đầu tiên mới ném `ThieuTrongSo`. Một 400 tức thì, kèm câu của chính engine ấy.
        us = settings.get("upscale")
        if us is not None and us != 1:
            from retouch import upscale as _us_mod
            try:
                us_i = int(us)
            except (TypeError, ValueError):
                us_i = -1
            if us_i not in _us_mod.TY_LE_HOP_LE:
                return self._err(400, f"settings.upscale chỉ nhận 1 hoặc "
                                      f"{' | '.join(map(str, _us_mod.TY_LE_HOP_LE))}, "
                                      f"nhận được {us!r}")
            if not _us_mod.co_model(us_i):
                return self._err(400, f"Chưa có trọng số phóng to ×{us_i} "
                                      f"({_us_mod.TEN_FILE[us_i]}) trong {_us_mod.kho()}. "
                                      f"Tải trong Trung tâm cấu hình › Retouch trước khi xuất.")
        # ── PHỤC HỒI CHI TIẾT (04/09): kiểm-SỚM, cùng lẽ với khối phóng to ngay trên ─────────
        # Khác một điểm và điểm ấy quyết định cách viết: hai núm này sống trong `params` của TỪNG
        # ẢNH, không trong `settings` của cả lô — nên phải quét danh sách ảnh, và một ảnh bật là
        # đủ để cả lô hỏng. Không kiểm ở đây thì lô 300 ảnh chạy tới ảnh ĐẦU TIÊN có núm bật mới
        # ném `ThieuTrongSo`, mà ảnh ấy có thể là ảnh thứ 187.
        # KHÔNG kiểm dải giá trị: `face_restore.phuc_hoi` tự kẹp 0..100 và một giá trị ngoài dải
        # không làm mất tính năng nào — khác hẳn `settings.upscale`, nơi giá trị lạ nghĩa là
        # «không phóng to gì cả» trong im lặng.
        def _bat(r: Any, khoa: str) -> bool:
            """Núm ấy có đang > 0 không. Giá trị lạ (chuỗi, None) coi là TẮT — cùng phía an toàn
            với `RetouchParams.from_dict`, thứ sẽ bỏ qua nó vài dòng sau."""
            try:
                return float(r.get(khoa) or 0) > 0
            except (TypeError, ValueError):
                return False

        _co_restore = False
        for ph in (b.get("photos") or []):
            if not isinstance(ph, dict):
                continue
            r = (ph.get("params") or {}).get("restore")
            if isinstance(r, dict) and (_bat(r, "face_detail") or _bat(r, "skin_detail")):
                _co_restore = True
                break
        if _co_restore:
            from retouch import face_restore as _fr_mod
            if not _fr_mod.co_model():
                return self._err(400, f"Chưa có trọng số phục hồi chi tiết "
                                      f"({_fr_mod.TEN_FILE}) trong {_fr_mod.kho()}. "
                                      f"Tải trong Trung tâm cấu hình › Retouch trước khi xuất.")
        # ── KHUÔN XUẤT THEO KÊNH (P2-A, 23/08): kiểm-SỚM, cùng khuôn với design/collage ───
        # Một lô 300 ảnh × 5 kênh là 1 500 file và ~20-35 phút. Mọi thứ sai ở đây mà lọt qua
        # cửa đều chỉ lộ ra sau ngần ấy thời gian, khi trên đĩa đã có vài trăm file sai chỗ.
        # Bốn thứ được kiểm, và cả bốn đều đã có một lý do cụ thể:
        #   · SỐ KÊNH ≤ 8   — mỗi kênh nhân số file lên một lần; 40 kênh là 12 000 file.
        #   · THƯ MỤC CON   — một tầng, không `..`, không `/`: engine `mkdir(parents=True)`
        #                     dưới `outputDir`, nên một `../../` là ghi ra ngoài thư mục người
        #                     dùng chọn. Kiểm ở đây kể cả khi app đã lọc — app lọc để người
        #                     dùng THẤY trước, engine kiểm để không tin app.
        #   · KHỔ / TỈ LỆ   — trần 16384 dùng CHUNG con số với collage/canvas (hai trần khác
        #                     nhau cho cùng khái niệm là hai con số sẽ lệch); tỉ lệ trong
        #                     [0,1 .. 10] vì ngoài khoảng đó là một dải pixel, không phải ảnh.
        #   · TỔNG FILE     — trần cứng, để một cú gõ nhầm không thành 100 000 file trên đĩa.
        kenh = settings.get("kenh")
        if kenh is not None:
            if not isinstance(kenh, list) or not kenh:
                return self._err(400, "settings.kenh phải là mảng có ít nhất một kênh")
            if len(kenh) > _KENH_TOI_DA:
                return self._err(
                    400, f"settings.kenh có {len(kenh)} kênh — trần là {_KENH_TOI_DA}")
            for i, k in enumerate(kenh):
                if not isinstance(k, dict):
                    return self._err(400, f"settings.kenh[{i}] phải là object")
                thu_muc = str(k.get("thuMucCon") or "")
                if thu_muc and (Path(thu_muc).name != thu_muc or thu_muc in ("..", ".")):
                    return self._err(
                        400, f"settings.kenh[{i}].thuMucCon phải là MỘT tên thư mục con, "
                             f"không phải đường dẫn: {thu_muc!r}")
                le = k.get("maxLongEdge")
                if le is not None:
                    try:
                        le = int(le)
                    except (TypeError, ValueError):
                        return self._err(400, f"settings.kenh[{i}].maxLongEdge phải là số")
                    if not (16 <= le <= 16384):
                        return self._err(
                            400, f"settings.kenh[{i}].maxLongEdge {le} ngoài khoảng 16..16384")
                tl = k.get("tiLe")
                if tl is not None:
                    try:
                        tl = float(tl)
                    except (TypeError, ValueError):
                        return self._err(400, f"settings.kenh[{i}].tiLe phải là số")
                    if not (0.1 <= tl <= 10.0):
                        return self._err(
                            400, f"settings.kenh[{i}].tiLe {tl} ngoài khoảng 0,1..10")
                if str(k.get("kieuVua") or "cat") not in ("cat", "vien"):
                    return self._err(
                        400, f"settings.kenh[{i}].kieuVua chỉ nhận 'cat' hoặc 'vien'")
                if str(k.get("format") or "jpg").lower() not in (
                        "jpg", "jpeg", "png", "tif", "tiff"):
                    return self._err(
                        400, f"settings.kenh[{i}].format lạ: {k.get('format')!r}")
                eo = k.get("exifOut")
                if eo is not None and eo not in _EXIF_OUT_HOP_LE:
                    return self._err(
                        400, f"settings.kenh[{i}].exifOut chỉ nhận "
                             f"{' | '.join(_EXIF_OUT_HOP_LE)}, nhận được {eo!r}")
                nx = k.get("lamNetXuat")
                if nx is not None and nx not in _NET_XUAT_HOP_LE:
                    return self._err(
                        400, f"settings.kenh[{i}].lamNetXuat chỉ nhận "
                             f"{' | '.join(_NET_XUAT_HOP_LE)}, nhận được {nx!r}")
            tong_file = len(photos) * len(kenh)
            if tong_file > _TRAN_FILE_MOT_LO:
                return self._err(
                    400, f"{len(photos)} ảnh × {len(kenh)} kênh = {tong_file} file, vượt trần "
                         f"{_TRAN_FILE_MOT_LO} của một lô. Chia nhỏ lô hoặc bớt kênh.")
        # ── COLLAGE: cũng kiểm TRƯỚC KHI XẾP HÀNG, cùng lý do hỏng-SỚM với design ở trên ──
        # Phần tử collage KHÔNG có `path` gốc — hợp lệ, đừng đòi. Nhưng khổ canvas vô nghĩa
        # hay một Ô trỏ tới file không có thì phải chết ở đây bằng 400 kèm địa chỉ ô, chứ
        # không phải ở phút thứ hai mươi của lô dưới dạng job "failed". Trần 16384: hơn khổ
        # in A0 300dpi; canvas float32 to hơn nữa là đơn vị GB — một số gõ nhầm không được
        # phép trở thành một cú swap chết máy.
        for i, ph in enumerate(photos):
            c = ph.get("collage")
            if c is None:
                continue
            if not isinstance(c, dict):
                return self._err(400, f"photos[{i}].collage phải là object")
            try:
                w, h = int(c.get("w") or 0), int(c.get("h") or 0)
            except (TypeError, ValueError):
                return self._err(400, f"photos[{i}].collage.w/h phải là số")
            if not (16 <= w <= 16384 and 16 <= h <= 16384):
                return self._err(
                    400, f"photos[{i}].collage khổ {w}×{h} ngoài khoảng 16..16384")
            cells = c.get("cells")
            if not isinstance(cells, list) or not cells:
                return self._err(400, f"photos[{i}].collage.cells rỗng")
            for j, cell in enumerate(cells):
                pth = (cell or {}).get("path") if isinstance(cell, dict) else None
                if pth and not Path(str(pth)).is_file():
                    return self._err(
                        400,
                        f"photos[{i}].collage.cells[{j}] trỏ tới file không có: {pth}")
        # ── CANVAS («Tạo mới từ đầu», 07/08): cùng khuôn kiểm-SỚM với collage ngay trên ───
        # Phần tử canvas cũng KHÔNG có `path` gốc — hợp lệ. Trần khổ 16..16384 dùng CHUNG
        # con số với collage: hai trần khác nhau cho cùng một khái niệm «khổ canvas» là hai
        # con số sẽ lệch nhau vào ngày ai đó sửa một bên.
        for i, ph in enumerate(photos):
            c = ph.get("canvas")
            if c is None:
                continue
            if not isinstance(c, dict):
                return self._err(400, f"photos[{i}].canvas phải là object")
            try:
                w, h = int(c.get("w") or 0), int(c.get("h") or 0)
            except (TypeError, ValueError):
                return self._err(400, f"photos[{i}].canvas.w/h phải là số")
            if not (16 <= w <= 16384 and 16 <= h <= 16384):
                return self._err(
                    400, f"photos[{i}].canvas khổ {w}×{h} ngoài khoảng 16..16384")
            bg = c.get("background")
            if bg is not None and not isinstance(bg, dict):
                return self._err(400, f"photos[{i}].canvas.background phải là object")
            kind = str((bg or {}).get("type") or "color").lower()
            if kind not in ("color", "transparent", "gradient"):
                return self._err(
                    400, f"photos[{i}].canvas.background.type chỉ nhận color / "
                         f"transparent / gradient, nhận được {kind!r}")
        # ── SVG KHÔNG BAO GIỜ VÀO PIPELINE ẢNH ────────────────────────────────────────────
        # `/import` nay nhận `.svg` nhưng CHỈ lưu-và-phục-vụ (logo cho tab Thiết kế) — cv2
        # không decode được vector. Để một path .svg lọt vào hàng đợi là chết ở phút thứ N
        # của lô với «Không đọc được ảnh», cách nguyên nhân thật vài tầng — chặn tại cửa,
        # kèm câu chỉ thẳng đường đúng.
        for i, ph in enumerate(photos):
            if str(ph.get("path") or "").lower().endswith(".svg"):
                return self._err(
                    400, f"photos[{i}] là file .svg — SVG chỉ dùng làm logo/lớp design, "
                         f"không xuất trực tiếp được")
            for j, cell in enumerate((ph.get("collage") or {}).get("cells") or []):
                if isinstance(cell, dict) \
                        and str(cell.get("path") or "").lower().endswith(".svg"):
                    return self._err(
                        400, f"photos[{i}].collage.cells[{j}] là file .svg — "
                             f"SVG không ghép được vào collage")
        job = Job(id=uuid.uuid4().hex[:12], photos=photos, settings=settings)
        # SỔ LÔ BỀN (HM-KT-05) — CHỈ khi app xin (`settings.soLo`: hộp Xuất và ⌘E). Gallery/album
        # không xin: chạy tiếp chúng cần dựng lại index.html/PDF — việc của đợt sau. Ghi TRƯỚC
        # `JOBS.add` (BAY §N6): lô có sổ bền trên đĩa trước khi ảnh đầu tiên được đụng tới.
        if settings.get("soLo") and so_lo_xuat.bat():
            _danh_so_trong_lo(photos, settings)
            job.da_danh_so = True
            job.so_lo = so_lo_xuat.SoLo.mo(_config_root(), job.id, photos, settings)
        JOBS.add(job)
        log(f"job {job.id}: {len(photos)} ảnh" + (" · có sổ lô" if job.so_lo else ""))
        self._json(202, job.public())

    # ── LÔ XUẤT DỞ (HM-KT-05 + HM-RT-16, cụm C6) ─────────────────────────────────────────────
    # Engine GIỮ sổ, app chỉ HỎI và HIỆN (quyết định 32a: mở app còn lô dở ⇒ hỏi Boss). Luật
    # chạy tiếp + quyền xoá file dở nằm trọn trong `so_lo_xuat` — ba route dưới chỉ là cửa.

    def _lo_do_dang(self) -> None:
        """`GET /jobs/do-dang` — lô có sổ mà engine chủ đã chết, mới nhất trước."""
        self._json(200, {"lo": so_lo_xuat.liet_ke(_config_root())})

    def _lo_chay_tiep(self, jid: str) -> None:
        """
        `POST /jobs/do-dang/{id}/chay-tiep` — dọn file dở của lô rồi xếp hàng PHẦN CÒN LẠI bằng
        đúng params + settings ĐÃ ĐÓNG BĂNG (không đọc lại store app: ảnh sửa sau khi bấm Xuất
        không lẻn vào lô cũ). Lô mới có sổ MỚI (chết lần nữa vẫn chạy tiếp được) ghi TRƯỚC khi
        xoá sổ cũ; `batDau` giữ của lô gốc. 202 + `job.public()` như `POST /jobs`.
        """
        goc = _config_root()
        # MỘT KHOÁ cho hai cửa đổi sổ: cú bấm đúp «Chạy tiếp» (hay Chạy tiếp + Bỏ chen nhau) không
        # được đọc cùng một sổ cũ hai lần rồi đẻ hai lô chạy chồng lên cùng tên file.
        with _KHOA_LO_DO:
            try:
                ket = so_lo_xuat.chuan_bi_chay_tiep(goc, jid)
            except LookupError:
                return self._err(404, "không có lô dở này (đã chạy tiếp, đã bỏ, hoặc đang chạy)")
            if not ket["photos"]:
                so_lo_xuat.xoa(goc, jid)
                return self._json(200, {"id": None, "daXongTruoc": ket["daXong"],
                                        "donDep": ket["donDep"]})
            job = Job(id=uuid.uuid4().hex[:12], photos=ket["photos"], settings=ket["settings"],
                      da_danh_so=True)
            job.so_lo = so_lo_xuat.SoLo.mo(goc, job.id, job.photos, job.settings,
                                           bat_dau=ket["batDau"], noi_tiep=jid,
                                           da_xong_truoc=ket["daXong"])
            so_lo_xuat.xoa(goc, jid)
            JOBS.add(job)
        log(f"job {job.id}: CHẠY TIẾP lô {jid} — {len(job.photos)} ảnh còn lại "
            f"({ket['daXong']} đã xong, dọn {ket['donDep']} file dở)")
        self._json(202, {**job.public(), "noiTiep": jid, "daXongTruoc": ket["daXong"],
                         "donDep": ket["donDep"]})

    def _lo_bo(self, jid: str) -> None:
        """`DELETE /jobs/do-dang/{id}` — Boss chọn BỎ: dọn chỗ giữ 0 byte/`.part`, giữ file đã xuất."""
        try:
            with _KHOA_LO_DO:
                ket = so_lo_xuat.bo_lo(_config_root(), jid)
        except LookupError:
            return self._err(404, "không có lô dở này")
        self._json(200, ket)


    def _events(self, jid: str, hang: "Jobs | None" = None) -> None:
        """
        Server-Sent Events — cùng cơ chế FastCut dùng cho tiến độ render.

        BA LƯỚI ĐỠ, cả ba đều do lỗi «kẹt EXPORTING» 03/08 mà có. Chúng không chữa nguyên nhân
        (nguyên nhân nằm ở `Jobs._run`), chúng làm cho MỌI cách hỏng còn lại đều KẾT THÚC ĐƯỢC:

        (1) `Connection: close`, không phải `keep-alive`.
            Đo được: sau khung `done`, socket VẪN MỞ — vòng keep-alive của `BaseHTTPRequestHandler`
            ngồi chờ request kế trên đúng socket ấy, trong khi phía app `fetch` không có
            Content-Length lẫn chunked để biết body đã hết. Hệ quả: `streamJobEvents` KHÔNG BAO GIỜ
            resolve, nên cả đường dự phòng «stream đứt → chuyển sang poll» của app là code chết —
            mất khung `done` một lần là kẹt vĩnh viễn. `close` biến «hết luồng» thành một tín hiệu
            thật, và app lại có đường lui.

        (2) DỰNG KHUNG `done` TỪ TRẠNG THÁI THẬT khi hàng đợi im mà job đã kết thúc.
            `job.events` là `queue.Queue` — mỗi khung tới ĐÚNG MỘT người đọc. Người đọc thứ hai
            (mở lại luồng, hai cửa sổ, một `AbortController` rò) sẽ không bao giờ thấy `done` của
            người thứ nhất. 15 giây im lặng LIỀN với một job đã ở trạng thái cuối nghĩa là khung ấy
            đã bị người khác lấy mất, hoặc sẽ không bao giờ tới: trả lời bằng chính `job.state`.

        (3) MỘT KHUNG KHÔNG SERIALIZE ĐƯỢC KHÔNG GIẾT CẢ LUỒNG.
            `output` của `render_file` là dict do pipeline dựng; một `float('nan')` hay một scalar
            numpy lọt vào đó là `json.dumps` ném ngay giữa luồng, và bản cũ chỉ bắt BrokenPipe —
            luồng chết im, khung `done` không bao giờ ra. Nay khung hỏng bị hạ cấp xuống phần chắc
            chắn tuần tự hoá được; tiến độ có thể mất một dòng, nhưng job vẫn kết thúc được.
        """
        job = (hang or JOBS).get(jid)      # `hang`: hàng job khác cùng khuôn (`CULL_JOBS`, HM-AI-04)
        if not job:
            return self._err(404, "không có job này")
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        # (1) — `send_header("Connection", …)` là chỗ `BaseHTTPRequestHandler` đặt `close_connection`;
        # gán tay thêm một lần để ai đọc code không phải nhớ tác dụng phụ ấy.
        self.send_header("Connection", "close")
        self.close_connection = True
        # CORS cho luồng SSE — cùng luật với `_send()` (31/08): không wildcard, chỉ origin thật.
        origin = allowed_cors_origin(self.headers.get("Origin"))
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.end_headers()
        try:
            while True:
                try:
                    ev = job.events.get(timeout=15)
                except queue.Empty:
                    if job.state in ("done", "failed", "cancelled"):
                        ev = {"type": "done", "jobId": job.id, "t": time.time(),
                              "state": job.state, "error": job.error,
                              "skipped": job.skipped}       # (2)
                        log(f"job {job.id}: luồng SSE tự dựng khung done từ state={job.state!r} "
                            f"(hàng đợi im 15 s)")
                    else:
                        self.wfile.write(b": keep-alive\n\n")     # giữ kết nối qua proxy
                        self.wfile.flush()
                        continue
                try:
                    frame = json.dumps(ev, ensure_ascii=False, allow_nan=False)
                except (ValueError, TypeError) as exc:                       # (3)
                    log(f"job {job.id}: khung {ev.get('type')!r} không tuần tự hoá được "
                        f"({type(exc).__name__}: {exc}) — hạ cấp, giữ luồng sống")
                    # Dựng lại từ ĐÚNG những trường app thật sự đọc, và dựng bằng `str()`/`int()`
                    # chứ không chép giá trị: một `float('nan')` chép sang vẫn làm `allow_nan=False`
                    # ném lần hai, và lần ném thứ hai này thì không còn ai đỡ.
                    kind = str(ev.get("type") or "progress")
                    frame = json.dumps({
                        "type": kind, "jobId": job.id, "t": time.time(),
                        **({"state": str(ev.get("state") or job.state),
                            "error": None if ev.get("error") is None else str(ev.get("error")),
                            # `skipped` dựng lại bằng `str()` từng trường, cùng lệ với
                            # `state`/`error` ngay trên — khung done hạ cấp vẫn phải kể đủ
                            # ảnh bị bỏ qua, vì app không còn khung nào khác để mà đọc.
                            "skipped": [{"name": str(s.get("name") or ""),
                                         "path": None if s.get("path") is None
                                         else str(s.get("path")),
                                         "error": str(s.get("error") or "")}
                                        for s in job.skipped]}
                           if kind == "done" else {}),
                        **({"phase": str(ev.get("phase") or "done"),
                            "done": int(job.done), "total": int(job.total)}
                           if kind == "progress" else {}),
                        **({"total": int(job.total)} if kind == "start" else {}),
                    }, ensure_ascii=False, allow_nan=False)
                self.wfile.write(f"data: {frame}\n\n".encode("utf-8"))
                self.wfile.flush()
                if ev.get("type") == "done":
                    break
        except (BrokenPipeError, ConnectionResetError):
            pass          # UI đóng tab — bình thường, không phải lỗi


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _config_root() -> Path:
    """
    Thư mục GHI ĐƯỢC cho mọi thứ engine sinh ra lúc chạy: ảnh nhập, lớp design tạm, tuning,
    preset.

    ================================================================================================
    VÌ SAO KHÔNG PHẢI `engine/config` NHƯ TRƯỚC — LỖI ĐẠI CA BẮT 03/08 TỐI
    ================================================================================================
    Trong bản dev, `engine/` nằm trong thư mục dự án và ghi thoải mái. Trong BẢN CÀI, `engine/`
    nằm bên trong `Retouch Engine.app/Contents/Resources/` — mà một bundle app macOS là vùng
    KHÔNG ĐƯỢC GHI (và nếu người dùng chạy thẳng từ ổ `.dmg` thì nó còn là read-only cứng của
    hệ tệp). Đại ca bấm Xuất một collage có design và nhận:

        OSError: [Errno 30] Read-only file system:
        '/Volumes/Retouch Engine/Retouch Engine.app/Contents/Resources/engine/config/design'

    Tức mọi đường có ghi đĩa — nhập ảnh ở bản trình duyệt, lớp design lúc xuất, lưu tuning,
    lưu preset — đều chết ở bản cài. Nó không lộ ra sớm hơn vì phiên kiểm nào cũng chạy bản dev.

    Cách chọn: thư mục nào GHI THỬ ĐƯỢC thì dùng, không thì lui về thư mục dữ liệu của người
    dùng theo chuẩn từng hệ. Thử-ghi-thật chứ không đoán theo đường dẫn: `os.access` nói dối
    trên vài hệ tệp mạng, và «có phải bundle không» thì không có cách hỏi nào chắc chắn.
    """
    global _CONFIG_ROOT
    if _CONFIG_ROOT is not None:
        return _CONFIG_ROOT
    # BUNDLE APP KHÔNG BAO GIỜ ĐƯỢC GHI, kể cả khi hệ tệp CHO PHÉP. Bản cài chép vào
    # /Applications thuộc quyền chính người dùng nên `write-test` ở đó THÀNH CÔNG — và thế là
    # ảnh nhập/preset/lớp design chui vào trong `.app`: phá chữ ký đã ký, mất sạch sau mỗi lần
    # cài đè, và vẫn chết ngay khi ai đó chạy thẳng từ ổ `.dmg`. Nhận diện bundle bằng ĐƯỜNG DẪN
    # (một `.app/Contents/` trên đường đi) chứ không bằng phép thử ghi.
    in_bundle = any(part.endswith(".app") for part in ROOT.resolve().parts)
    candidates = (_user_data_dir(),) if in_bundle else (ROOT / "config", _user_data_dir())
    for cand in candidates:
        try:
            cand.mkdir(parents=True, exist_ok=True)
            probe = cand / ".write-test"
            probe.write_bytes(b"1")
            probe.unlink()
            _CONFIG_ROOT = cand
            if cand != ROOT / "config":
                log(f"config ghi vào {cand} (không ghi vào bundle app)")
                _seed_config(cand)
            return cand
        except OSError:
            continue
    # Cả hai chỗ đều không ghi được: lui về thư mục tạm để app còn chạy được phiên này. Mất
    # preset/tuning khi tắt máy, nhưng đó vẫn hơn là mọi lần Xuất đều ném OSError.
    _CONFIG_ROOT = Path(tempfile.gettempdir()) / "retouch-engine-config"
    _CONFIG_ROOT.mkdir(parents=True, exist_ok=True)
    log_warn(f"config lui về thư mục tạm {_CONFIG_ROOT} — preset/tuning sẽ mất khi dọn máy")
    return _CONFIG_ROOT


def _seed_config(dest: Path) -> None:
    """
    Lần chạy ĐẦU sau khi dời chỗ: chép những thứ ĐÓNG KÈM trong bundle sang thư mục ghi được.

    `dong-goi-engine.sh` gói cả `engine/config/` vào bundle, nên bản cài mang theo `tuning.json`
    và `presets/` của lúc đóng gói. Sau khi engine thôi đọc trong bundle, chúng thành mồ côi —
    người dùng cài bản mới sẽ thấy preset của studio biến mất mà không có lý do nào hiện ra.

    Chỉ chép khi ĐÍCH CHƯA CÓ: thứ người dùng tự lưu luôn thắng bản đóng kèm, và một lần cài đè
    bản mới không được phép ghi đè công của họ.
    """
    src = ROOT / "config"
    if not src.is_dir():
        return
    try:
        for item in src.iterdir():
            target = dest / item.name
            if target.exists():
                continue
            if item.is_dir():
                shutil.copytree(item, target)
            else:
                shutil.copy2(item, target)
    except OSError as exc:                                     # noqa: BLE001
        log_warn(f"không chép được config đóng kèm: {exc}")


def _user_data_dir() -> Path:
    """Thư mục dữ liệu app theo chuẩn từng hệ điều hành."""
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "RetouchEngine"
    if sys.platform.startswith("win"):
        base = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
        return Path(base) / "RetouchEngine"
    base = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    return Path(base) / "retouch-engine"


def _import_dir() -> Path:
    """
    Nơi `POST /import` ghi ảnh mà bản trình duyệt gửi lên.

    Nằm dưới `config/` chứ không phải thư mục tạm của hệ điều hành, và CỐ Ý không tự xoá: ảnh ở
    đây là ảnh gốc mà preset trỏ tới. Xoá lúc thoát là lần mở app sau mọi ảnh đều "không tìm
    thấy file" — người dùng không hiểu vì sao, vì với họ ảnh vẫn nằm nguyên trên máy.
    """
    p = _config_root() / "imported"
    p.mkdir(parents=True, exist_ok=True)
    return p


def _design_dir() -> Path:
    """
    Nơi `POST /design/layer` ghi lớp design app đã dựng.

    NGƯỢC LỆ với `_import_dir()`, thư mục này CÓ tự dọn (xem `Jobs._sweep_design`): ảnh trong
    `imported/` là ảnh GỐC mà preset trỏ tới, mất là mất việc; còn lớp design ở đây chỉ là
    một bản dựng tạm cho đúng MỘT lần xuất, dựng lại mất 27 ms. Nguồn chân lý của design là
    `DesignDoc` bên app, không phải tấm PNG này. Giữ lại là để một lô 40 ảnh khổ gốc chiếm
    240 MB vĩnh viễn (đo được: 6.06 MB/ảnh ở 44.76 MP).
    """
    p = _config_root() / "design"
    p.mkdir(parents=True, exist_ok=True)
    return p


def _tuning_path() -> Path:
    p = _config_root()
    p.mkdir(parents=True, exist_ok=True)
    return p / "tuning.json"


def _ap_gpu_mau_tu_cau_hinh() -> dict:
    """
    Đọc núm `gpu_mau_xem_truoc` trong `tuning.json` và ÁP lên hai cờ GPU của đoạn màu.

    GỌI TỪ ĐÚNG HAI CHỖ, và phải là cả hai:
      · `serve()` — lượt khởi động: lựa chọn của phiên trước phải sống lại. Thiếu chỗ này thì
        núm bật rồi tắt app là mất, tức một cái núm không nhớ gì.
      · `PUT /tuning` — bấm xong là ăn NGAY ở khung kế, không phải khởi động lại engine. Hai
        cờ được `reshape` đọc lại mỗi lần gọi nên điều đó là làm được; thiếu chỗ này thì người
        dùng bấm núm, kéo thanh trượt, không thấy gì nhanh lên, rồi kết luận núm hỏng.

    KHÔNG ĐỌC `tuning.json` Ở ĐÂU KHÁC CHO VIỆC NÀY. `os.environ` vẫn là vật duy nhất quyết
    định lúc chạy (xem `reshape.ap_lua_chon_gpu_mau`); hàm này chỉ là cái cầu một chiều từ sổ
    nhớ sang vật ấy.

    Nuốt mọi lỗi và trả lời khai: engine phải phục vụ được cả trên máy cài hỏng (không nạp nổi
    `retouch`, `tuning.json` rách), và một lượt bật GPU không thành thì hậu quả đúng bằng «chạy
    CPU như hôm nay» — không đáng để chết boot.
    """
    try:
        from retouch import reshape                      # nạp trước khi ai kịp ghi env
        from retouch.tuning import EngineTuning
        cfg = _tuning_path()
        t = EngineTuning.load(cfg) if cfg.exists() else EngineTuning()
        kq = reshape.ap_lua_chon_gpu_mau(bool(getattr(t, "gpu_mau_xem_truoc", 0.0) >= 0.5))
        if kq.get("apDung"):
            log(f"GPU đoạn màu: {'BẬT' if kq['bat'] else 'tắt'} theo núm cấu hình"
                + ("" if not kq["bat"] else
                   f" (đường GPU thật sự chạy: {kq.get('dangDung')})"))
        else:
            log(f"GPU đoạn màu: giữ nguyên theo biến môi trường ({kq.get('lyDo')})")
        return kq
    except Exception as exc:                              # noqa: BLE001
        log_warn(f"GPU đoạn màu: không áp được núm cấu hình ({exc}) — giữ đường CPU")
        return {"apDung": False, "bat": False, "nguon": "loi", "lyDo": str(exc)}


def _ap_nha_model_tu_cau_hinh() -> float:
    """
    Đọc núm `nha_model_ranh_phut` (HM-AI-13) và đặt hạn cho luồng quét — cùng khuôn
    `_ap_gpu_mau_tu_cau_hinh`: gọi lúc boot, sau `PUT /tuning` và sau `DELETE /tuning`. Nuốt lỗi:
    hỏng thì hạn = 0 (tắt), tức đúng hành vi trước HM-AI-13.
    """
    try:
        from retouch import nha_model
        from retouch.tuning import EngineTuning
        cfg = _tuning_path()
        t = EngineTuning.load(cfg) if cfg.exists() else EngineTuning()
        phut = float(getattr(t, "nha_model_ranh_phut", 0.0) or 0.0)
        han = nha_model.dat_han(phut * 60.0)
        if han > 0:
            log(f"nhả model rảnh: BẬT — sau {phut:.0f} phút không dùng")
        return han
    except Exception as exc:                              # noqa: BLE001
        log_warn(f"nhả model rảnh: không đọc được núm ({exc}) — giữ TẮT")
        return 0.0


def _dir_is(child: Path, parent: Path) -> bool:
    """
    «`child` có nằm ĐÚNG trong thư mục `parent` không» — hỏi HỆ TỆP, không so chuỗi.

    ================================================================================================
    VÌ SAO KHÔNG PHẢI `a.resolve().parent == b.resolve()` — LỖI BẮT ĐƯỢC 05/08
    ================================================================================================
    macOS lưu tên file unicode ở dạng **NFD**, còn JSON từ trình duyệt gửi lên ở dạng **NFC**.
    Hai chuỗi trỏ tới CÙNG MỘT thư mục nhưng khác nhau từng byte, và `==` trả về False:

        ref_root  b'/Users/nguyenle/Documents/App chi\\xcc\\x89nh a\\xcc\\x89nh/engine/config/hf-refs'
        client    b'/Users/nguyenle/Documents/App ch\\xe1\\xbb\\x89nh \\xe1\\xba\\xa3nh/engine/config/hf-refs'
                                                    ↑ NFD: i + dấu hỏi rời   ↑ NFC: một ký tự

    (Hai dòng trên chép nguyên từ lỗi 05/08 — `hf-refs` là thư mục ảnh mẫu của đường AI đám mây
    đã gỡ.)

    In ra màn hình thì hai dòng ấy **giống hệt nhau**, nên lỗi này đọc log không thấy. Đo được
    05/08: một file vừa ghi thành công vào đúng thư mục vẫn bị chặn với câu «nằm ngoài …», mà thư
    mục nêu trong câu ấy chính là thư mục nó đang nằm trong. Người gọi nay: `/thumb` (SVG chỉ phục
    vụ từ thư mục `/import`).

    Nó chỉ nổ khi đường dẫn có dấu tiếng Việt — kho khi ấy tên «App chỉnh ảnh»; nay thư mục
    người dùng có dấu (tên máy, tên tài khoản, thư mục ảnh) vẫn gặp đúng ca này.

    `os.path.samestat` so **thiết bị + inode**: đúng theo định nghĩa, miễn nhiễm với cả unicode
    lẫn symlink lẫn hard link. Chỉ lùi về so chuỗi đã chuẩn hoá NFC khi `stat` hỏng (file vừa
    bị xoá, ổ mạng rớt) — lùi về vẫn còn tốt hơn `==` trần.
    """
    try:
        return os.path.samestat(child.parent.stat(), parent.stat())
    except OSError:
        import unicodedata
        n = lambda p: unicodedata.normalize("NFC", str(p))     # noqa: E731
        return n(child.resolve().parent) == n(parent.resolve())


def _presets_dir() -> Path:
    """
    Thư mục preset của app — MỘT thư mục, chép đi là mang được sang máy khác.

    KHÔNG tự dọn, không bao giờ. Cùng lẽ với `imported/` chứ không phải với `config/design/`:
    lớp design là bản dựng tạm, dựng lại mất 27 ms; còn một preset là công sức chỉnh tay của
    người dùng, mất là mất hẳn.
    """
    p = _config_root() / "presets"
    p.mkdir(parents=True, exist_ok=True)
    return p


def _ghi_lich_su(duong: Path, **kw: Any) -> "dict | None":
    """
    Sổ lịch sử (HM-KT-19) là LƯỚI AN TOÀN, không phải điều kiện của lần lưu: ghi sổ hỏng (đĩa đầy,
    quyền, sổ bị thay bằng thư mục) thì preset/tuning VẪN được lưu, chỉ mất dòng lịch sử ấy + một
    cảnh báo trong log. Ngược lại là để một tính năng phụ chặn đúng việc chính.
    """
    try:
        return lich_su.ghi(duong, **kw)
    except Exception as exc:                                   # noqa: BLE001
        log_warn(f"không ghi được lịch sử cấu hình {duong.name}: {exc}")
        return None


def _preset_lich_su_path(section: str, stem: str) -> Path:
    """Sổ lịch sử một preset (HM-KT-19) — TRONG `presets/` nên đi theo khi chép thư mục preset,
    và nằm sẵn trong vùng cấm xoá của `dondep.rs`. Thư mục chấm để `_presets_get` không coi là tab."""
    return _presets_dir() / ".lich-su" / section / f"{stem}.jsonl"


def _preset_doc(f: Path) -> "dict | None":
    """Đọc một file preset; thiếu/hỏng ⇒ `None` (cùng lệ bỏ qua của `_presets_get`)."""
    try:
        rec = json.loads(f.read_text("utf-8"))
    except Exception:                                          # noqa: BLE001
        return None
    return rec if isinstance(rec, dict) else None


def _tuning_lich_su_path() -> Path:
    """Sổ lịch sử `tuning.json` (HM-KT-19) — nằm CẠNH nó trong thư mục cấu hình."""
    return _tuning_path().with_name("tuning.lich-su.jsonl")


_TUNING_MAC_DINH: "dict | None" = None


def _tuning_values_tren_dia(cfg: Path) -> dict:
    """
    Bảng núm trên đĩa, phủ lên bảng mặc định (núm file chưa có ⇒ mặc định; khoá lạ ⇒ bỏ) — cùng
    tập khoá với `EngineTuning.to_json()` nên so khoá đổi với bản vừa lưu là so cùng thước.

    ĐỌC JSON THÔ, KHÔNG `EngineTuning.load`: `from_dict` dựng lại `EngineTuning()` cho MỖI núm số
    nguyên (đo 24/09: 2,15 ms/lần so với 0,04 ms đọc thô) — trên đường PUT /tuning thì đó là gần
    trọn phần chậm thêm của lịch sử. Không kẹp biên là đúng ý: file chỉ do engine ghi (đã kẹp),
    còn file sửa tay thì sổ ghi đúng thứ ĐANG NẰM trên đĩa; quay lại vẫn đi qua `from_dict`.
    """
    global _TUNING_MAC_DINH
    if _TUNING_MAC_DINH is None:
        from retouch.tuning import EngineTuning
        _TUNING_MAC_DINH = json.loads(EngineTuning().to_json())
    try:
        raw = json.loads(cfg.read_text("utf-8")) if cfg.exists() else {}
    except (OSError, ValueError):
        raw = {}
    if not isinstance(raw, dict):
        raw = {}
    return {k: raw.get(k, v) for k, v in _TUNING_MAC_DINH.items()}


#: Bảng bỏ dấu tiếng Việt. Tên file phải là ASCII để chép thư mục sang Windows/Linux còn đọc
#: được — macOS lưu tên unicode ở dạng NFD, và cùng một cái tên trên hai hệ ra hai chuỗi khác
#: nhau. TÊN HIỂN THỊ nằm trong trường `name` bên trong file, nên không mất dấu ở giao diện.
#: Dựng bằng VÒNG LẶP chứ không phải hai chuỗi song song gõ tay: hai chuỗi 67 ký tự phải đếm
#: khớp nhau từng ký tự, và bản gõ tay đầu tiên lệch đúng một ký tự — engine không khởi động
#: được với `ValueError`. Máy đếm không sai, người đếm thì có.
_VN_MARKS: dict[int, str] = {}
for _plain, _marked in (
    ("a", "àáảãạăằắẳẵặâầấẩẫậ"),
    ("e", "èéẻẽẹêềếểễệ"),
    ("i", "ìíỉĩị"),
    ("o", "òóỏõọôồốổỗộơờớởỡợ"),
    ("u", "ùúủũụưừứửữự"),
    ("y", "ỳýỷỹỵ"),
    ("d", "đ"),
):
    for _ch in _marked:
        _VN_MARKS[ord(_ch)] = _plain
        _VN_MARKS[ord(_ch.upper())] = _plain.upper()


def _preset_slug(name: str) -> str:
    """Tên hiển thị → tên file ASCII, ỔN ĐỊNH: cùng một tên luôn cho cùng một chuỗi."""
    s = name.translate(_VN_MARKS).lower()
    s = "".join(c if c.isascii() and (c.isalnum()) else "-" for c in s)
    while "--" in s:
        s = s.replace("--", "-")
    s = s.strip("-")[:60]
    return s or "preset"


# =================================================================================================
# Khởi chạy
# =================================================================================================


def _preload_lama() -> None:
    """
    Nạp trước session ORT của LaMa — thân của luồng nền do `serve()` đẻ ra SAU khi in READY.

    VÌ SAO Ở ĐÂY chứ không phải lúc import: nạp mất 2,2–2,7 s và bản đo 09/08 cho thấy khoản
    đó rơi NGAY GIỮA request `/preview` đầu tiên có wrinkle — cộng thêm ≤4 ô × ~2,1 s là vượt
    watchdog 8 s của app («engine stopped answering»). Trả trước ở boot thì lượt LaMa đầu chỉ
    còn tiền ô. CẢ import lẫn nạp đều nằm trong luồng nền: import `retouch.inpaint_lama` kéo
    theo cv2/onnxruntime (~nửa giây) — đứng ở luồng chính là chắn `serve_forever` oan, trong
    khi socket đã listen nên request đến sớm chỉ xếp hàng backlog, không rớt.

    Nuốt mọi lỗi: thiếu model/venv hỏng thì engine vẫn phải phục vụ — LaMa tự rơi về đường
    tần-số như hợp đồng «suy giảm, không sập» của inpaint_lama.
    """
    try:
        from retouch import inpaint_lama
        inpaint_lama.preload(wait=True)     # đã là luồng riêng — nạp thẳng, không đẻ thêm luồng
        if inpaint_lama.loaded():
            log(f"lama: nạp trước xong ({inpaint_lama.LOAD_MS:.0f} ms)")
    except Exception as exc:                 # noqa: BLE001 — boot không được chết vì preload
        log_warn(f"lama: preload bỏ qua ({exc})")


def _shutdown_soon(httpd: ThreadingHTTPServer) -> None:
    """
    Tắt máy AN TOÀN từ signal handler / luồng watchdog.

    KHÔNG được gọi thẳng `httpd.shutdown()` trong signal handler: handler chạy chen giữa
    bytecode của CHÍNH luồng đang đứng trong `serve_forever`, mà `shutdown()` thì block chờ
    vòng đó thoát — vòng chỉ thoát khi handler return. Deadlock kinh điển, nên ở đây chỉ đẻ
    một thread đi gọi hộ.

    Timer 6 giây `os._exit(0)` là LƯỚI CỨNG: một request dài đang giữ handler (export 44,8MP,
    /matte lạnh) có thể ghim `shutdown()` — quá hạn thì thoát thẳng, vì tiến trình cha đã chết
    hoặc đã ra lệnh tắt, giữ 8–9GB RAM thêm một giây nào là vô chủ thêm giây đó. Cả hai thread
    đều daemon: chính chúng không được là thứ giữ tiến trình sống.
    """
    threading.Thread(target=httpd.shutdown, name="shutdown", daemon=True).start()
    hard = threading.Timer(6.0, lambda: os._exit(0))
    hard.daemon = True
    hard.start()


def _parent_watch(httpd: ThreadingHTTPServer) -> None:
    """
    DÂY SINH TỬ với tiến trình cha — thân của luồng `parent-watch` (chỉ chạy khi có cờ
    `--parent-watch`, do `dev.mjs` và app Tauri truyền kèm một ống stdin họ giữ đầu ghi).

    `read()` block cho tới EOF: kernel chỉ đóng ống khi TIẾN TRÌNH CHA CHẾT — bất kể kiểu
    chết nào, kể cả SIGKILL là thứ không handler nào bên cha kịp chạy. Đây là lỗi 17/08 có
    thật: phiên dev bị bỏ lại, cây npm→node→Python thành mồ côi PPID=1, engine giữ 8,7GB RAM
    và cổng 8910 vô thời hạn — người dùng phải mở Terminal kill tay.

    KHÔNG bật mặc định vì `nohup python -m server.serve &` (stdin = /dev/null) đọc EOF NGAY
    — server tự sát ở giây đầu tiên. Cờ là lời hứa «đầu kia của ống là một tiến trình cha
    đang giữ nó», và chỉ hai launcher chính thức được hứa điều đó.
    """
    try:
        sys.stdin.buffer.read()
    except Exception:                                          # noqa: BLE001 — ống hỏng = cha chết
        pass
    # _shutdown_soon TRƯỚC, log SAU (18/08): lúc này stdout thường đã là ống vỡ theo cha —
    # log() nay tự chống BrokenPipe rồi, nhưng lệnh tắt máy không được phép đứng sau BẤT KỲ
    # câu nói nào. Nói hỏng thì mất một dòng log; tắt hỏng thì mất 8-9GB RAM.
    _shutdown_soon(httpd)
    log("tiến trình cha đã đóng (stdin EOF) — tự tắt, trả cổng và RAM")


class _RetouchHTTPServer(ThreadingHTTPServer):
    """Im lặng với socket do client tự đóng (abort /preview lúc kéo thanh trượt)."""

    def handle_error(self, request: Any, client_address: Any) -> None:
        exc = sys.exc_info()[1]
        if isinstance(exc, (BrokenPipeError, ConnectionResetError, ConnectionAbortedError)):
            return
        super().handle_error(request, client_address)


def serve(bind: str = "127.0.0.1", port: int = 0, parent_watch: bool = False) -> None:
    httpd = _RetouchHTTPServer((bind, port), Handler)
    host, real_port = httpd.socket.getsockname()[:2]
    # HAI LƯỚI TẮT MÁY đăng ký TRƯỚC dòng READY — READY là lời hứa «đã sẵn sàng», và tiến trình
    # cha được phép chết/ra lệnh tắt ngay ở micro-giây kế tiếp; đăng ký sau là một khe cửa cho
    # TERM rơi vào default (chết ngang không đóng socket — đo được thật lúc test: rc=-15).
    #
    # SIGTERM → tắt SẠCH (17/08): `dev.mjs` gửi TERM khi dọn, và trước đây default của Python
    # là chết ngang. Qua `_shutdown_soon` thì cổng đóng ngay, serve_forever thoát, RAM model
    # trả về hệ điều hành. Đăng ký ở đây an toàn: serve() chạy ở main thread.
    try:
        signal.signal(signal.SIGTERM, lambda *_: _shutdown_soon(httpd))
    except (ValueError, OSError):
        # Không phải main thread (ai đó nhúng serve() vào chỗ khác) — bỏ qua, các lưới còn lại
        # (KeyboardInterrupt, parent-watch) vẫn nguyên.
        pass
    if parent_watch:
        threading.Thread(target=_parent_watch, args=(httpd,), name="parent-watch", daemon=True).start()
    # CÔNG TẮC GPU ĐOẠN MÀU của phiên trước — áp TRƯỚC dòng READY, và đó là chủ đích: READY là
    # lời hứa «nhận việc được», mà request đầu tiên có thể tới ở micro-giây kế. Áp ở luồng nền
    # sau READY là một khe cửa cho khung xem trước đầu tiên chạy nhầm đường. Giá: đo 12/09
    # `import retouch.reshape` mất 0,114 s trên máy này — rẻ hơn một khung xem trước.
    _ap_gpu_mau_tu_cau_hinh()
    # NHẢ MODEL KHI RẢNH (HM-AI-13): hạn của phiên trước + MỘT luồng quét daemon 60 s. Hạn 0 (mặc
    # định) thì mỗi nhịp chỉ là một phép so — luồng vẫn sống để bật núm khỏi khởi động lại.
    _ap_nha_model_tu_cau_hinh()
    try:
        from retouch import nha_model
        nha_model.bat_luong_quet(ghi_log=log)
    except Exception as exc:                              # noqa: BLE001 — boot không chết vì tiện nghi
        log_warn(f"nhả model rảnh: không bật được luồng quét ({exc})")
    # In ra stdout theo định dạng cố định để tiến trình cha (Tauri) bắt được cổng khi port=0.
    print(f"RETOUCH_SERVICE_READY http://{host}:{real_port}", flush=True)
    # SH-10: dòng đầu ghi build để engine.log tự nói phiên này thuộc bản cài nào.
    log(f"{APP} {VERSION} · build {os.environ.get('SKY_BUILD') or '?'} — http://{host}:{real_port}")
    # A. PRELOAD LaMa ở luồng nền — SAU READY, KHÔNG chặn cổng mở. Xem `_preload_lama`.
    threading.Thread(target=_preload_lama, name="lama-preload-boot", daemon=True).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        log("dừng")
    finally:
        httpd.server_close()
        log("đã tắt — cổng đóng, RAM trả về hệ điều hành")
        # `os._exit` chứ KHÔNG PHẢI return/sys.exit (17/08): thoát «sạch» là chạy finalization
        # của CPython, mà lúc này các thread daemon (preload LaMa, request đang dở) có thể đang
        # đứng GIỮA C-extension (onnxruntime/cv2) — finalize đè lên chúng là «Fatal Python
        # error» + SIGABRT, đo được thật khi TERM đến ngay sau READY (rc=-6). Socket đã đóng,
        # log đã in; việc còn lại đúng nghĩa chỉ là chết-và-trả-RAM — kernel làm hộ, không cần
        # interpreter tiễn. Flush trước vì os._exit không đi qua tầng đệm của Python.
        # flush cũng phải bọc (18/08): stdout lúc này có thể là ống vỡ theo cha — flush ném
        # BrokenPipe là os._exit(0) không bao giờ chạy tới, interpreter rơi vào đường thoát
        # «lost stdout» rc=120 kèm nguyên rủi ro SIGABRT finalize mà os._exit sinh ra để né.
        try:
            sys.stdout.flush()
            sys.stderr.flush()
        except OSError:
            pass
        os._exit(0)


def main(argv: list[str] | None = None) -> int:
    import argparse
    ap = argparse.ArgumentParser(description="Retouch engine service")
    ap.add_argument("--bind", default="127.0.0.1",
                    help="mặc định chỉ nghe localhost — đổi khi chạy trên server nội bộ")
    ap.add_argument("--port", type=int, default=0, help="0 = hệ điều hành tự chọn cổng rảnh")
    ap.add_argument("--parent-watch", action="store_true",
                    help="tự tắt khi tiến trình cha đóng ống stdin — CHỈ dành cho launcher "
                         "giữ một ống stdin thật (dev.mjs, app Tauri); chạy tay đừng truyền")
    a = ap.parse_args(argv)
    serve(a.bind, a.port, parent_watch=a.parent_watch)
    return 0


if __name__ == "__main__":
    sys.exit(main())
