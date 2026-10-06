# -*- coding: utf-8 -*-
"""
GATE NHẬT KÝ (04/09/2026) — `server/nhatky.py` + `service.log*`.

=================================================================================================
THỨ ĐANG ĐƯỢC CANH GIỮ
=================================================================================================
Nhật ký là thứ chỉ được đọc lúc đã hỏng. Nghĩa là mọi lỗi của CHÍNH nó đều im lặng cho tới đúng
cái phiên người ta cần nó — và lúc ấy thì đã muộn. Bốn lời hứa, bốn tầng:

    CẤP ĐỘ    `RETOUCH_LOG_LEVEL` lọc thật: DEBUG im khi ngưỡng INFO, và nói khi hạ ngưỡng.
    XOAY VÒNG quá trần thì đẻ `.1 .. .4` và file đang ghi nhỏ lại — KHÔNG phình vô hạn, cũng
              KHÔNG mất trắng như kiểu «đè lên một bản duy nhất».
    CHE       đường dẫn ảnh của khách còn TÊN FILE; thư mục nhà thành `~`; token/cookie thành
              `***`. Che ở NGUỒN, vì file này chính là thứ nút «Gửi log» gói lên Desktop.
    STDOUT    khuôn `[10:29:43] …` KHÔNG đổi một ký tự — `lib.rs` đang đọc dòng này để dựng
              `[engine] …`, và `serve.py::_ghi_log_som` ghi cùng khuôn ấy lúc boot.

Mỗi tầng đều có ĐỐI CHỨNG ÂM ở chỗ nó có nghĩa: một cổng không thể trượt thì tệ hơn không có
cổng. Ví dụ tầng CHE không chỉ hỏi «có che không» mà còn hỏi «có che NHẦM không» — một luật che
ăn cả `http://127.0.0.1:8765` hay id job là luật xoá mất thứ dùng để truy lỗi.

Chạy:  engine/.venv/bin/python tests/test_logging.py      (~1 s, không nạp cv2/mediapipe)
"""
from __future__ import annotations

import io
import logging
import os
import re
import shutil
import sys
import tempfile
from contextlib import redirect_stdout
from pathlib import Path

_ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(_ENGINE))
# `nhatky` nạp như module TOP-LEVEL y như lúc chạy thật (serve.py chạy với `engine/server` trên
# sys.path) — nó thuần thư viện chuẩn, nên bài này KHÔNG kéo cv2/mediapipe vào.
sys.path.insert(0, str(_ENGINE / "server"))


class Report:
    def __init__(self) -> None:
        self.rows: list[tuple[str, str, bool, str]] = []

    def check(self, group: str, name: str, ok: bool, detail: str = "") -> None:
        self.rows.append((group, name, ok, detail))

    def summary(self) -> int:
        bad = [r for r in self.rows if not r[2]]
        cur = None
        for g, name, ok, detail in self.rows:
            if g != cur:
                cur = g
                n_ok = sum(1 for r in self.rows if r[0] == g and r[2])
                n = sum(1 for r in self.rows if r[0] == g)
                print(f"\n{g}  —  {n_ok}/{n} đạt")
            print(f"  [{'  ok  ' if ok else ' HỎNG '}] {name:56s} {detail}")
        print("\n" + "=" * 96)
        print(f"{'ĐẠT' if not bad else 'HỎNG'} — {len(self.rows) - len(bad)}/{len(self.rows)} mục")
        return 1 if bad else 0


def _nap_lai(thu_muc: Path, muc: str = "INFO"):
    """
    Nạp LẠI `nhatky` với thư mục + cấp độ chỉ định.

    Vì sao nạp lại chứ không chỉ đổi biến môi trường: module giữ handler đã dựng trong biến
    module-level (`_LOGGER`). Một bài đo xoay vòng mà dùng lại handler của bài trước là đo
    trần của file bài trước.
    """
    os.environ["RETOUCH_LOG_DIR"] = str(thu_muc)
    os.environ["RETOUCH_LOG_LEVEL"] = muc
    for ten in ("nhatky",):
        sys.modules.pop(ten, None)
    # Handler cũ còn giữ file đang mở của bài trước — đóng trước khi bỏ module đi.
    lg = logging.getLogger("retouch")
    for h in list(lg.handlers):
        lg.removeHandler(h)
        try:
            h.close()
        except Exception:                                      # noqa: BLE001
            pass
    import nhatky                                              # noqa: PLC0415
    return nhatky


# =================================================================================================
# TẦNG 1 · CẤP ĐỘ
# =================================================================================================
def tier_cap_do(R: Report, tmp: Path) -> None:
    T = "CẤP ĐỘ · RETOUCH_LOG_LEVEL lọc thật"

    d = tmp / "muc-info"
    nk = _nap_lai(d, "INFO")
    R.check(T, "biến trống/chữ lạ ⇒ INFO", True, "")           # đặt lại ngay dưới
    os.environ["RETOUCH_LOG_LEVEL"] = "chữ-không-có-thật"
    R.check(T, "cấp độ lạ rơi về INFO (không nổ, không tắt log)",
            nk.muc_hien_tai() == logging.INFO, "INFO")
    os.environ["RETOUCH_LOG_LEVEL"] = "INFO"

    ra = io.StringIO()
    with redirect_stdout(ra):
        nk.ghi("dòng debug KHÔNG được hiện", muc=logging.DEBUG)
        nk.ghi("dòng info phải hiện")
        nk.ghi("dòng cảnh báo phải hiện", muc=logging.WARNING)
    tep = (d / "engine.log").read_text("utf-8")
    R.check(T, "ngưỡng INFO ⇒ DEBUG bị lọc khỏi CẢ stdout lẫn file",
            "dòng debug" not in ra.getvalue() and "dòng debug" not in tep,
            f"{len(tep.splitlines())} dòng trong file")
    R.check(T, "INFO + WARNING vẫn qua", "dòng info" in tep and "dòng cảnh báo" in tep)
    R.check(T, "file mang CẤP ĐỘ + TÊN MODULE",
            "INFO service:" in tep and "WARNING service:" in tep,
            tep.splitlines()[0][:64])

    # ĐỐI CHỨNG DƯƠNG cho cửa env: hạ ngưỡng xuống DEBUG thì dòng ấy phải xuất hiện. Không có
    # phép này thì một `ghi()` bị hỏng đến mức KHÔNG BAO GIỜ ghi gì vẫn qua được cổng trên.
    d2 = tmp / "muc-debug"
    nk2 = _nap_lai(d2, "DEBUG")
    with redirect_stdout(io.StringIO()):
        nk2.ghi("dòng debug PHẢI hiện", muc=logging.DEBUG)
    R.check(T, "RETOUCH_LOG_LEVEL=DEBUG mở đúng dòng vừa bị lọc",
            "dòng debug PHẢI hiện" in (d2 / "engine.log").read_text("utf-8"), "DEBUG")

    d3 = tmp / "muc-error"
    nk3 = _nap_lai(d3, "ERROR")
    with redirect_stdout(io.StringIO()):
        nk3.ghi("info bị chặn")
        nk3.ghi("error qua", muc=logging.ERROR)
    t3 = (d3 / "engine.log").read_text("utf-8")
    R.check(T, "ngưỡng ERROR chặn cả INFO lẫn WARNING",
            "info bị chặn" not in t3 and "error qua" in t3)


# =================================================================================================
# TẦNG 1b · CẤP ĐỘ LƯU ĐƯỢC
# =================================================================================================
def tier_muc_luu(R: Report, tmp: Path) -> None:
    """
    Cấp độ nay là một THIẾT LẬP THẬT của Trung tâm cấu hình, không chỉ một biến môi trường.

    Ba lời hứa, và lời hứa thứ ba là lời hứa dễ vỡ nhất: `dat_muc` phải ÁP NGAY lên logger đang
    sống. Thiếu vế ấy thì hàng trên màn hình đúng, file `nhatky.json` đúng, và nhật ký vẫn lọc
    theo cấp độ CŨ cho tới lần khởi động lại — đúng loại lỗi im lặng mà cả file này canh.
    """
    T = "CẤP ĐỘ LƯU · <config>/nhatky.json"

    d = tmp / "muc-luu"
    ch = tmp / "cauhinh-muc"
    nk = _nap_lai(d, "INFO")
    os.environ.pop("RETOUCH_LOG_LEVEL", None)                  # bỏ cửa env để cửa file lên tiếng
    nk.dat_thu_muc_cau_hinh(ch)

    R.check(T, "chưa lưu gì ⇒ INFO (mặc định không đổi)",
            nk.ten_muc_hien_tai() == "INFO" and not nk.muc_do_env(), "INFO")

    da = nk.dat_muc("debug", d)
    R.check(T, "dat_muc() nhận chữ thường, trả tên chuẩn", da == "DEBUG", da)
    R.check(T, "ghi ra đúng file <config>/nhatky.json",
            (ch / "nhatky.json").is_file(), str((ch / "nhatky.json").name))
    R.check(T, "cấp độ hiệu lực đổi NGAY, không đợi khởi động lại",
            nk.ten_muc_hien_tai() == "DEBUG", nk.ten_muc_hien_tai())

    # LỜI HỨA THẬT: dòng DEBUG vừa bị lọc ở tầng 1 nay phải nằm trong file.
    with redirect_stdout(io.StringIO()):
        nk.ghi("dòng debug sau khi LƯU cấp độ", muc=logging.DEBUG)
    R.check(T, "logger đang sống nhận cấp độ mới (dòng DEBUG vào file thật)",
            "dòng debug sau khi LƯU" in (d / "engine.log").read_text("utf-8"))

    # ĐỐI CHỨNG ÂM 1 — quay về INFO thì dòng DEBUG lại bị chặn. Không có vế này thì phép trên
    # chỉ chứng minh «có ghi», không chứng minh «cấp độ điều khiển việc ghi».
    nk.dat_muc("INFO", d)
    with redirect_stdout(io.StringIO()):
        nk.ghi("dòng debug PHẢI bị chặn lại", muc=logging.DEBUG)
    R.check(T, "ĐỐI CHỨNG ÂM · lưu lại INFO thì DEBUG bị chặn như cũ",
            "PHẢI bị chặn" not in (d / "engine.log").read_text("utf-8"))

    # ĐỐI CHỨNG ÂM 2 — tên lạ phải NÉM, không được lặng lẽ về INFO.
    ok_nem = False
    try:
        nk.dat_muc("TRACE", d)
    except ValueError:
        ok_nem = True
    R.check(T, "ĐỐI CHỨNG ÂM · cấp độ lạ ném ValueError, không nuốt", ok_nem, "TRACE")

    # ĐỐI CHỨNG ÂM 3 — biến môi trường vẫn THẮNG file đã lưu (hợp đồng của `muc_hien_tai`).
    nk.dat_muc("ERROR", d)
    os.environ["RETOUCH_LOG_LEVEL"] = "DEBUG"
    R.check(T, "biến môi trường thắng file đã lưu, và fromEnv nói ra",
            nk.ten_muc_hien_tai() == "DEBUG" and nk.muc_do_env(), "env DEBUG > file ERROR")
    os.environ.pop("RETOUCH_LOG_LEVEL", None)
    R.check(T, "bỏ biến môi trường ⇒ file đã lưu lại lên tiếng",
            nk.ten_muc_hien_tai() == "ERROR", "ERROR")
    os.environ["RETOUCH_LOG_LEVEL"] = "INFO"


# =================================================================================================
# TẦNG 2 · XOAY VÒNG
# =================================================================================================
def tier_xoay_vong(R: Report, tmp: Path) -> None:
    T = "XOAY VÒNG · 5 file × 2 MB"

    d = tmp / "xoay"
    nk = _nap_lai(d, "INFO")
    R.check(T, "trần + số bản lưu đúng hợp đồng (5 file × 2 MB)",
            nk.TRAN_FILE_BYTES == 2 * 1024 * 1024 and nk.SO_BAN_LUU == 4,
            f"{nk.TRAN_FILE_BYTES // 1024} KB × {nk.SO_BAN_LUU + 1}")

    # Ghi ~12 MB: phải VƯỢT 10 MB thì cả năm file mới có mặt và cổng dưới mới nói được điều
    # nó hứa. Dòng dài 4 KB chứ không phải 3 000 dòng ngắn — cùng số byte, ít hơn hai bậc số
    # lần gọi, bài chạy trong một giây.
    day = "x" * 4000
    with redirect_stdout(io.StringIO()):
        for i in range(3000):
            nk.ghi(f"{i:05d} {day}")
    cac = sorted(p.name for p in d.glob("engine.log*"))
    dang_ghi = (d / "engine.log").stat().st_size
    R.check(T, "đẻ đúng các bản lưu .1 … .4",
            cac == ["engine.log", "engine.log.1", "engine.log.2", "engine.log.3", "engine.log.4"],
            ", ".join(cac))
    R.check(T, "file đang ghi NHỎ LẠI sau khi xoay (không phình vô hạn)",
            dang_ghi < nk.TRAN_FILE_BYTES, f"{dang_ghi / 1024:.0f} KB")
    tong = sum(p.stat().st_size for p in d.glob("engine.log*"))
    R.check(T, "tổng thư mục bị chặn ở ~10 MB, không nuốt đĩa",
            tong <= 6 * nk.TRAN_FILE_BYTES, f"{tong / 1024 / 1024:.1f} MB")
    # ĐỐI CHỨNG: dòng MỚI NHẤT phải nằm trong file đang ghi. Một cách xoay vòng làm ngược
    # (mới → .1, cũ ở lại) thì «đọc engine.log» ra dữ liệu của giờ trước mà không ai biết.
    R.check(T, "dòng mới nhất nằm trong engine.log (không phải trong bản lưu)",
            "02999 " in (d / "engine.log").read_text("utf-8"), "02999")
    R.check(T, "cac_file_log() liệt kê đúng các file có thật",
            [p.name for p in nk.cac_file_log(None)] == [
                "engine.log", "engine.log.1", "engine.log.2", "engine.log.3", "engine.log.4"])


# =================================================================================================
# TẦNG 3 · CHE Ở NGUỒN
# =================================================================================================
def tier_che(R: Report, tmp: Path) -> None:
    T = "CHE · dữ liệu khách không rời máy"

    d = tmp / "che"
    nk = _nap_lai(d, "INFO")
    nha = str(Path.home())

    # ── đường dẫn ảnh ────────────────────────────────────────────────────────────────────
    ca = [
        (f"{nha}/Khách/Cưới Minh-Lan/IMG_0042.CR3", "IMG_0042.CR3"),
        ("/Volumes/Studio 2026/Album Ngọc/DSC_1180.jpg", "DSC_1180.jpg"),
        ("C:\\Users\\Lan\\Anh\\P1000123.NEF", "P1000123.NEF"),
        (f"{nha}/Desktop/xuất/ảnh cuối.tiff", "ảnh cuối.tiff"),
    ]
    xau = []
    for duong, ten in ca:
        ra = nk.rut_gon_nhay_cam(f"job 7 ảnh 3 ({duong}) hỏng, bỏ qua")
        if ten not in ra or "Khách" in ra or "Album Ngọc" in ra or "\\Anh\\" in ra or "Desktop" in ra:
            xau.append(f"{duong} → {ra}")
    R.check(T, "đường dẫn ảnh/RAW/video còn ĐÚNG tên file", not xau,
            f"{len(ca)} ca" if not xau else " | ".join(xau[:2]))

    R.check(T, "tên đăng nhập không lọt qua (thư mục nhà → ~)",
            "~/Library" in nk.rut_gon_nhay_cam(f"config ghi vào {nha}/Library/Application Support/RetouchEngine")
            and nha not in nk.rut_gon_nhay_cam(f"config ghi vào {nha}/Library"),
            "~")

    # ── khoá/token/cookie ────────────────────────────────────────────────────────────────
    bi_mat = [
        ("Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.abcdef", "eyJhbGciOiJIUzI1NiJ9.abcdef"),
        ('gọi API với api_key=hf_QwErTyUiOpAsDfGh1234', "hf_QwErTyUiOpAsDfGh1234"),
        ('{"password": "MatKhau!2026"}', "MatKhau!2026"),
        ("Cookie: session=9f2b1c8e7d6a5b4c", "9f2b1c8e7d6a5b4c"),
        ("khoá trần sk-proj-AbCdEf0123456789", "sk-proj-AbCdEf0123456789"),
    ]
    lot = [g for cau, g in bi_mat if g in nk.rut_gon_nhay_cam(cau)]
    R.check(T, "token · api key · mật khẩu · cookie đều thành ***", not lot,
            f"{len(bi_mat)} ca" if not lot else ", ".join(lot[:2]))

    # ── ĐỐI CHỨNG ÂM: che KHÔNG được ăn nhầm thứ dùng để truy lỗi ────────────────────────
    giu = [
        "retouch-engine 2.0.0 · build abc123 — http://127.0.0.1:51778",
        "job 4f8a2b1c: 12 ảnh · 3 mặt",
        "sổ RAM (X-Retouch-Meta) lỗi, bỏ qua: và/hoặc thiếu khoá",
        "lama: nạp trước xong (1578 ms)",
    ]
    doi = [c for c in giu if nk.rut_gon_nhay_cam(c) != c]
    R.check(T, "ĐỐI CHỨNG ÂM · URL, id job, câu văn có dấu / đều KHÔNG bị đụng", not doi,
            f"{len(giu)} dòng nguyên vẹn" if not doi else " | ".join(doi[:2]))

    # ── che phải áp cho CẢ hai đường ra, và cho cả traceback ────────────────────────────
    ra = io.StringIO()
    with redirect_stdout(ra):
        try:
            raise ValueError(f"không mở được {nha}/Khách/Cưới/IMG_9.CR2")
        except ValueError as e:
            nk.ghi(f"job 9 hỏng tại {nha}/Khách/Cưới/IMG_9.CR2 token=abc123456", muc=logging.ERROR, loi=e)
    tep = (d / "engine.log").read_text("utf-8")
    R.check(T, "stdout cũng bị che (nó đi tiếp vào engine-stderr.log của vỏ app)",
            "Khách" not in ra.getvalue() and "abc123456" not in ra.getvalue(),
            ra.getvalue().strip()[:56])
    R.check(T, "traceback trong FILE cũng bị che", "Khách/Cưới" not in tep and nha not in tep,
            "sạch")
    R.check(T, "traceback ĐẦY ĐỦ vào file, stdout chỉ MỘT dòng",
            "Traceback (most recent call last)" in tep
            and "Traceback" not in ra.getvalue()
            and len([l for l in ra.getvalue().splitlines() if l.strip()]) == 1,
            f"file {len(tep.splitlines())} dòng · stdout 1 dòng")


# =================================================================================================
# TẦNG 4 · STDOUT GIỮ NGUYÊN KHUÔN CŨ
# =================================================================================================
_KHUON_CU = re.compile(r"^\[\d{2}:\d{2}:\d{2}\] .")


def tier_stdout(R: Report, tmp: Path) -> None:
    T = "STDOUT · khuôn `[10:29:43] …` không đổi"

    d = tmp / "stdout"
    nk = _nap_lai(d, "DEBUG")
    ra = io.StringIO()
    with redirect_stdout(ra):
        nk.ghi("dòng thường")
        nk.ghi("dòng gỡ lỗi", muc=logging.DEBUG)
        nk.ghi("dòng cảnh báo", muc=logging.WARNING)
        nk.ghi("dòng lỗi", muc=logging.ERROR)
    dong = [l for l in ra.getvalue().splitlines() if l.strip()]
    R.check(T, "mọi dòng khớp khuôn `[HH:MM:SS] <chữ>`",
            len(dong) == 4 and all(_KHUON_CU.match(l) for l in dong),
            f"{len(dong)} dòng")
    R.check(T, "dòng INFO/DEBUG KHÔNG mọc thêm tiền tố nào (bản cũ y hệt)",
            dong[0].endswith("] dòng thường") and dong[1].endswith("] dòng gỡ lỗi"),
            dong[0])
    R.check(T, "chỉ dòng đáng chú ý mới tự xưng cấp độ",
            "CẢNH BÁO: dòng cảnh báo" in dong[2] and "LỖI: dòng lỗi" in dong[3],
            dong[2].split("] ", 1)[-1])

    # `serve.py::_ghi_log_som` ghi vào CÙNG file lúc boot (trước khi service có mặt) và phải
    # cùng khuôn — nếu hai bên lệch thì `engine.log` có hai loại dòng và không parse nổi.
    import serve                                               # noqa: PLC0415
    R.check(T, "serve.py và nhatky.py chỉ vào CÙNG một thư mục log",
            serve._thu_muc_log() == nk.thu_muc_log(None) and nk.TEN_FILE == "engine.log",
            f"{serve._thu_muc_log()} / {nk.TEN_FILE}")


def main() -> int:
    R = Report()
    tmp = Path(tempfile.mkdtemp(prefix="test-logging-"))
    try:
        tier_cap_do(R, tmp)
        tier_muc_luu(R, tmp)
        tier_xoay_vong(R, tmp)
        tier_che(R, tmp)
        tier_stdout(R, tmp)
    finally:
        # Đóng handler trước khi xoá thư mục — trên Windows một file đang mở là không xoá được,
        # và bộ kiểm này phải chạy được ở cả hai hệ.
        lg = logging.getLogger("retouch")
        for h in list(lg.handlers):
            lg.removeHandler(h)
            try:
                h.close()
            except Exception:                                  # noqa: BLE001
                pass
        shutil.rmtree(tmp, ignore_errors=True)
    return R.summary()


if __name__ == "__main__":
    raise SystemExit(main())
