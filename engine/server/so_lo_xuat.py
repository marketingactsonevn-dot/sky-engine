"""
SỔ LÔ XUẤT BỀN TRÊN ĐĨA — lô xuất Retouch sống qua app sập, engine chết, lỡ tay tắt, mất điện
(HM-KT-05 + HM-RT-16, cụm C6).

=================================================================================================
BỆNH
=================================================================================================
`Jobs` của `service.py` giữ lô trong RAM. Lô 500 ảnh cưới chạy qua đêm mà app sập / engine chết
/ Boss ⌘Q nhầm / mất điện là sáng ra KHÔNG ai biết ảnh nào đã xong: xuất lại từ đầu thì mọi file
cũ bị đẩy sang « (2)» (`_dat_cho_xuat` không đè), còn ảnh đang dở lúc chết để lại một file 0 BYTE
mang đúng TÊN CUỐI (chỗ giữ `O_EXCL`) — lượt sau né nó bằng « (2)», và file rỗng mang tên đẹp nằm
lại trong bộ giao khách.

=================================================================================================
AI GIỮ SỔ — ENGINE (quyết định cụm C6, file 00 §4.5)
=================================================================================================
Engine là nơi DUY NHẤT biết tên file THẬT (hậu tố chống trùng quyết lúc ghi, trên đĩa). App chỉ
HỎI (`GET /jobs/do-dang`) và HIỆN; mở app còn lô dở ⇒ hỏi Boss (quyết định 32a) — không tự chạy.

Hai file cho một lô, trong `<config_root>/xuat/`:

    lo-<jid>.json    ĐÓNG BĂNG, ghi MỘT lần lúc xếp hàng qua `ghi_ben` (atomic + ép đĩa):
                     `photos` (params đã đóng băng, tên trong-lô đã đánh số) + `settings`
                     (đích, định dạng, EXIF, kênh…) + `batDau` + `pid` của engine chủ.
    lo-<jid>.nhatky  NHẬT KÝ nối đuôi, mỗi dòng một JSON, ÉP ĐĨA từng dòng:
                     {"i":3,"giu":"/…/A.jpg"}   engine vừa giữ chỗ tên CUỐI (trước khi có ruột)
                     {"i":3,"xong":["/…/A.jpg"]} ảnh xong, kèm đường dẫn THẬT từng file
                     {"i":4,"bo":"<lỗi>"}         ảnh hỏng, lô chạy tiếp (X3)

VÌ SAO HAI FILE CHỨ KHÔNG VIẾT LẠI MỘT FILE MỖI ẢNH: `photos` mang params đầy đủ (nét cọ, vá…) —
500 ảnh là vài MB. Viết lại cả sổ sau mỗi ảnh là 500 × vài MB. Phần đóng băng ghi một lần; phần
đổi là một dòng ~100 byte. RawTherapee (`rtgui/batchqueue.cc`, GPL-3 — chỉ học CƠ CHẾ «tham số
từng ảnh ghi lúc thêm + sổ trạng thái lưu sau mỗi ảnh») có hai điểm yếu KHÔNG chép: ghi sổ bằng
`ios::trunc` (không atomic — mất điện giữa lượt là mất cả sổ) và nạp lại im lặng.

=================================================================================================
LUẬT CHẠY TIẾP — gộp hai luật của C6
=================================================================================================
  1. Ảnh có «xong» mà MỌI file ghi sổ còn nguyên (tồn tại · mtime ≥ lúc lô bắt đầu · GIẢI MÃ
     ĐƯỢC — đọc đầu + dấu kết thúc, không chỉ `size > 0`) ⇒ bỏ qua, không đụng (mtime giữ nguyên).
  2. Mọi ảnh khác ⇒ làm lại. TRƯỚC khi làm lại, mọi file SỔ GHI là của ảnh ấy (chỗ giữ «giu» +
     file «xong») cùng `.part` của chúng bị XOÁ — nhờ vậy lượt làm lại dùng lại ĐÚNG TÊN, không đẻ
     « (2)». Quyền xoá đến từ sổ: file được ghi «giu» là file chính engine này giữ bằng `O_EXCL`
     trong lô này; không có đường nào xoá một file sổ không ghi. Thêm chốt mtime ≥ `batDau`.
  3. «Bỏ lô»: chỉ dọn chỗ giữ 0 byte / file không giải mã được / `.part` — file đã xuất trọn vẹn
     là của Boss, giữ nguyên.

GIỚI HẠN ĐÃ BIẾT (ghi thẳng, không giấu): mất điện rơi ĐÚNG khe giữa `O_EXCL` và lúc dòng «giu»
xuống đĩa (~5–10 ms mỗi file) có thể để lại một chỗ giữ 0 byte sổ không biết ⇒ lượt làm lại né
nó bằng « (2)». App sập / engine chết / ⌘Q thì không có khe ấy (dòng đã nằm trong cache trang).

=================================================================================================
AN TOÀN
=================================================================================================
Sổ là LƯỚI ĐỠ, không phải điều kiện xuất: mọi lỗi ghi sổ ⇒ một dòng log, lô xuất CHẠY TIẾP như
chưa có sổ. `SKY_TAT_SO_LO=1` tắt hẳn (đối chứng dương của gate `check:xuat:chaytiep`).
Thuần stdlib + `ghi_ben` — `/health` và route liệt kê sống được trên máy cài hỏng (thiếu cv2).
"""
from __future__ import annotations

import json
import logging
import os
import re
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any

from retouch.ghi_ben import ep_thu_muc, ep_xuong_dia, ghi_ben

_LOG = logging.getLogger(__name__)

PHIEN_BAN = 1
#: Biến môi trường TẮT sổ — đối chứng dương: tắt ⇒ mở lại app không có lời mời.
BIEN_TAT = "SKY_TAT_SO_LO"
THU_MUC = "xuat"
#: Độ chùng mtime: HFS+/exFAT làm tròn giây (FAT 2 s) — đừng loại oan file vừa ghi.
TRE_MTIME_S = 2.0
#: Mã lô hợp lệ trên đường dẫn — chặn `../` qua route.
_MA_LO = re.compile(r"[0-9a-f]{6,32}")


def bat() -> bool:
    """Sổ có bật không. Mặc định BẬT; `SKY_TAT_SO_LO=1` tắt."""
    return os.environ.get(BIEN_TAT, "").strip().lower() not in ("1", "true", "yes", "on")


def ma_hop_le(jid: str) -> bool:
    return bool(_MA_LO.fullmatch(jid or ""))


def _duong(goc: Path, jid: str) -> tuple[Path, Path]:
    d = Path(goc) / THU_MUC
    return d / f"lo-{jid}.json", d / f"lo-{jid}.nhatky"


def _json_gon(obj: Any) -> bytes:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


# =================================================================================================
# GHI — một sổ của một lô ĐANG CHẠY trong tiến trình này
# =================================================================================================

class SoLo:
    """
    Tay cầm sổ của MỘT lô. `service._render_batch` gọi `giu`/`xong`/`bo` từ các luồng xuất (≤ 3
    suất song song) — mọi lượt ghi đi dưới một khoá, mỗi dòng ép đĩa trước khi trả về.
    Mọi lỗi nuốt + log MỘT lần: sổ hỏng không bao giờ được làm hỏng lô xuất.
    """

    def __init__(self, goc: Path, jid: str, fd: int) -> None:
        self.goc = Path(goc)
        self.jid = jid
        self._fd: int | None = fd
        self._khoa = threading.Lock()
        self._da_bao_loi = False

    @classmethod
    def mo(cls, goc: Path, jid: str, photos: list[dict[str, Any]], settings: dict[str, Any], *,
           bat_dau: float | None = None, noi_tiep: str | None = None,
           da_xong_truoc: int = 0) -> "SoLo | None":
        """
        Mở sổ cho lô `jid` — GHI TRƯỚC việc chậm (BAY §N6): gọi trước `JOBS.add`, nên lô đã có
        sổ bền trên đĩa trước khi ảnh đầu tiên được đụng tới. `None` = sổ tắt hoặc ghi không nổi.
        """
        if not bat() or not ma_hop_le(jid):
            return None
        p_lo, p_nk = _duong(goc, jid)
        try:
            p_lo.parent.mkdir(parents=True, exist_ok=True)
            # Nhật ký RỖNG ra trước, sổ đóng băng sau: lô «tồn tại» từ lúc `lo-*.json` có mặt,
            # và lúc ấy nhật ký chắc chắn đã có để nối.
            fd = os.open(p_nk, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_APPEND
                         | getattr(os, "O_BINARY", 0), 0o644)
            try:
                ghi_ben(p_lo, _json_gon({
                    "v": PHIEN_BAN, "id": jid, "pid": os.getpid(),
                    "batDau": float(bat_dau if bat_dau is not None else time.time()),
                    "ghiLuc": time.time(),
                    **({"noiTiep": noi_tiep, "daXongTruoc": int(da_xong_truoc)} if noi_tiep else {}),
                    "photos": photos, "settings": settings,
                }))
            except BaseException:
                os.close(fd)
                _xoa_im(p_nk)
                raise
        except Exception as exc:                                   # noqa: BLE001
            _LOG.warning("sổ lô %s: không mở được (%s: %s) — lô vẫn chạy, chỉ không chạy tiếp "
                         "được nếu bị cắt ngang", jid, type(exc).__name__, exc)
            return None
        return cls(goc, jid, fd)

    def _ghi(self, muc: dict[str, Any]) -> None:
        dong = _json_gon(muc) + b"\n"
        with self._khoa:
            if self._fd is None:
                return
            try:
                da = 0
                while da < len(dong):
                    da += os.write(self._fd, dong[da:])
                ep_xuong_dia(self._fd)
            except Exception as exc:                               # noqa: BLE001
                if not self._da_bao_loi:
                    self._da_bao_loi = True
                    _LOG.warning("sổ lô %s: ghi nhật ký hỏng (%s: %s) — lô vẫn chạy", self.jid,
                                 type(exc).__name__, exc)

    def giu(self, i: int, dst: Path | str) -> None:
        """Engine vừa giữ chỗ tên CUỐI `dst` (0 byte, `O_EXCL`) cho ảnh `i` — trước khi có ruột."""
        self._ghi({"i": int(i), "giu": str(dst)})

    def xong(self, i: int, outputs: list[str]) -> None:
        self._ghi({"i": int(i), "xong": [str(o) for o in outputs]})

    def bo(self, i: int, loi: str) -> None:
        self._ghi({"i": int(i), "bo": str(loi)[:500]})

    def dong(self) -> None:
        """
        Lô kết thúc TRONG tiến trình (xong · hỏng · Boss bấm Dừng) ⇒ XOÁ sổ: đó là quyết định
        của người dùng hoặc một kết cục đã báo lên màn hình. Chỉ tiến trình CHẾT mới để sổ lại.
        Xoá sổ đóng băng TRƯỚC (lô thôi «tồn tại»), nhật ký sau.
        """
        with self._khoa:
            fd, self._fd = self._fd, None
        if fd is not None:
            try:
                os.close(fd)
            except OSError:
                pass
        xoa(self.goc, self.jid)


def xoa(goc: Path, jid: str) -> None:
    p_lo, p_nk = _duong(goc, jid)
    _xoa_im(p_lo)
    _xoa_im(p_nk)
    ep_thu_muc(p_lo.parent)


def _xoa_im(p: Path) -> bool:
    try:
        p.unlink()
        return True
    except FileNotFoundError:
        return False
    except OSError as exc:
        _LOG.warning("sổ lô: không xoá được %s (%s)", p, exc)
        return False


# =================================================================================================
# ĐỌC
# =================================================================================================

def doc(goc: Path, jid: str) -> dict[str, Any] | None:
    """
    Sổ đóng băng + trạng thái từng ảnh dựng lại từ nhật ký: `lo["_trang"][i] = {"giu": [...],
    "xong": [...] | None, "bo": str | None}`. `None` = không có sổ / sổ đóng băng hỏng.
    Dòng nhật ký hỏng (đuôi rách do mất điện giữa lượt ghi) bị BỎ QUA, không làm hỏng cả sổ.
    """
    if not ma_hop_le(jid):
        return None
    p_lo, p_nk = _duong(goc, jid)
    try:
        lo = json.loads(p_lo.read_bytes())
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as exc:
        _LOG.warning("sổ lô %s: sổ đóng băng không đọc được (%s)", jid, exc)
        return None
    if not isinstance(lo, dict) or not isinstance(lo.get("photos"), list):
        return None
    trang: dict[int, dict[str, Any]] = {}
    try:
        tho = p_nk.read_bytes()
    except OSError:
        tho = b""
    for dong in tho.split(b"\n"):
        if not dong.strip():
            continue
        try:
            m = json.loads(dong)
        except ValueError:
            continue                      # đuôi rách — mọi dòng trước nó đã ép đĩa trọn vẹn
        i = m.get("i") if isinstance(m, dict) else None
        if not isinstance(i, int) or not (0 <= i < len(lo["photos"])):
            continue
        t = trang.setdefault(i, {"giu": [], "xong": None, "bo": None})
        if "giu" in m:
            t["giu"].append(str(m["giu"]))
        if isinstance(m.get("xong"), list):
            t["xong"] = [str(x) for x in m["xong"]]
            t["bo"] = None
        if "bo" in m and t["xong"] is None:
            t["bo"] = str(m["bo"])
    lo["_trang"] = trang
    return lo


def kiem_file_xuat(p: Path, bat_dau: float) -> bool:
    """
    File xuất có «xong» THẬT không: tồn tại · khác 0 byte · mtime ≥ lúc lô bắt đầu · GIẢI MÃ ĐƯỢC
    ở mức cấu trúc — JPEG có SOI đầu + EOI cuối, PNG có chữ ký + chunk IEND cuối, TIFF có đầu
    II*/MM* và IFD đầu nằm trong file. Không decode cả ảnh (69 MB TIFF ≈ 0,3 s): hai lượt đọc nhỏ
    đủ bắt ca «có tên, cụt ruột». Đuôi lạ ⇒ chỉ đòi khác 0 byte.
    """
    try:
        st = p.stat()
        if st.st_size <= 0 or st.st_mtime < bat_dau - TRE_MTIME_S:
            return False
        with open(p, "rb") as f:
            dau = f.read(16)
            f.seek(max(0, st.st_size - 64))
            duoi = f.read(64)
    except OSError:
        return False
    duoi_file = p.suffix.lower()
    if duoi_file in (".jpg", ".jpeg"):
        return dau[:3] == b"\xff\xd8\xff" and duoi.rstrip(b"\x00").endswith(b"\xff\xd9")
    if duoi_file == ".png":
        return dau[:8] == b"\x89PNG\r\n\x1a\n" and duoi.endswith(b"IEND\xaeB`\x82")
    if duoi_file in (".tif", ".tiff"):
        if dau[:4] == b"II*\x00":
            ifd = int.from_bytes(dau[4:8], "little")
        elif dau[:4] == b"MM\x00*":
            ifd = int.from_bytes(dau[4:8], "big")
        else:
            return False
        return 8 <= ifd < st.st_size
    return True


def _chu_con_song(pid: Any) -> bool:
    """
    Engine CHỦ của sổ còn sống không — lô của một engine đang chạy thì không phải «lô dở».
    Cùng tiến trình ⇒ sống (lô ấy đang chạy hoặc đang xếp hàng ở đây). Khác tiến trình: pid còn
    VÀ đúng là một engine (`server.serve`) — pid bị tái dùng sau khi mất điện khởi động lại là
    chuyện thường, một tiến trình hệ thống cầm pid cũ không được giấu lô của Boss mãi mãi.
    Windows: `os.kill(pid, 0)` GIẾT tiến trình ⇒ không hỏi, coi như đã chết (engine có
    `--parent-watch`, không sống sót app).
    Lệnh lô không mở app (`tools/sky_lo.py`, HM-KT-21) cũng là một engine — nó nạp `service` và
    giữ sổ trong CHÍNH tiến trình của nó — nên lô của một lệnh còn chạy KHÔNG được mời chạy tiếp.
    """
    try:
        pid = int(pid)
    except (TypeError, ValueError):
        return False
    if pid == os.getpid():
        return True
    if pid <= 0 or sys.platform.startswith("win"):
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return False                        # tiến trình của người dùng khác — không phải engine này
    except OSError:
        return False
    try:
        lenh = subprocess.run(["ps", "-p", str(pid), "-o", "command="], capture_output=True,
                              text=True, timeout=3).stdout
    except (OSError, subprocess.SubprocessError):
        return False
    return any(m in lenh for m in ("server.serve", "serve.py", "sky_lo.py", "tools.sky_lo"))


def _ten_nguon(ph: dict[str, Any]) -> str:
    out = str(ph.get("outName") or "").strip()
    if ph.get("collage"):
        return out or "collage"
    if ph.get("canvas"):
        return out or "canvas"
    p = str(ph.get("path") or "").strip()
    return Path(p).name if p else (out or "?")


def _duong_nguon(ph: dict[str, Any]) -> list[str]:
    """Mọi file NGUỒN một mục cần đọc: ảnh gốc, ô collage, lớp design (watermark) của nó."""
    ra: list[str] = []
    if ph.get("path"):
        ra.append(str(ph["path"]))
    for cell in ((ph.get("collage") or {}).get("cells") or []):
        if isinstance(cell, dict) and cell.get("path"):
            ra.append(str(cell["path"]))
    hop = [ph.get("design")]
    tk = ph.get("designTheoKenh")
    if isinstance(tk, dict):
        hop.extend(tk.values())
    for d in hop:
        if isinstance(d, dict):
            ra.extend(str(x) for x in (d.get("bands") or ([d["path"]] if d.get("path") else [])))
    return ra


def _anh_da_xong(t: dict[str, Any] | None, bat_dau: float) -> bool:
    return bool(t and t["xong"] is not None
                and all(kiem_file_xuat(Path(p), bat_dau) for p in t["xong"]))


def _tom_tat(lo: dict[str, Any]) -> dict[str, Any]:
    photos, trang, st = lo["photos"], lo["_trang"], lo.get("settings") or {}
    bat_dau = float(lo.get("batDau") or 0)
    # «Xong» ĐẾM THEO LUẬT CHẠY TIẾP (file còn nguyên, giải mã được), không theo nhật ký trần:
    # con số hộp thoại hứa «chạy tiếp M ảnh» phải đúng bằng số ảnh lượt chạy tiếp sẽ làm.
    da_xong = [_anh_da_xong(trang.get(i), bat_dau) for i in range(len(photos))]
    xong = sum(da_xong)
    bo = sum(1 for t in trang.values() if t["xong"] is None and t["bo"] is not None)
    thieu: list[str] = []
    for i, ph in enumerate(photos):
        if da_xong[i]:
            continue
        if any(not Path(p).is_file() for p in _duong_nguon(ph)):
            thieu.append(_ten_nguon(ph))
    kenh = st.get("kenh")
    return {
        "id": lo["id"], "batDau": bat_dau,
        "tong": len(photos), "xong": xong, "bo": bo, "conLai": len(photos) - xong,
        "thuMuc": st.get("outputDir") or None,
        "dinhDang": str(st.get("format") or "jpg"),
        "soKenh": len(kenh) if isinstance(kenh, list) and kenh else 1,
        "thieuNguon": thieu[:20], "soThieuNguon": len(thieu),
        **({"noiTiep": lo["noiTiep"], "daXongTruoc": int(lo.get("daXongTruoc") or 0)}
           if lo.get("noiTiep") else {}),
        # HM-KT-21: lô do lệnh `tools/sky_lo.py` gửi — `{"lenh": "xuat"|"canh", "vao": …}`. Vắng = lô của app.
        **({"loKhongApp": st["loKhongApp"]} if isinstance(st.get("loKhongApp"), dict) else {}),
    }


def liet_ke(goc: Path) -> list[dict[str, Any]]:
    """
    Các lô DỞ: sổ còn trên đĩa mà engine chủ đã chết. Lô mà mọi ảnh đều đã xong (chết ĐÚNG sau
    ảnh cuối, trước khi kịp xoá sổ) thì không hỏi ai — xoá sổ luôn. Nhật ký mồ côi (sổ đóng băng
    đã xoá, chết trước khi xoá nhật ký) cũng dọn ở đây. Mới nhất trước.
    """
    d = Path(goc) / THU_MUC
    if not d.is_dir():
        return []
    ra: list[dict[str, Any]] = []
    co_so: set[str] = set()
    for p in sorted(d.glob("lo-*.json")):
        jid = p.name[3:-5]
        co_so.add(jid)
        lo = doc(goc, jid)
        if lo is None or _chu_con_song(lo.get("pid")):
            continue
        tt = _tom_tat(lo)
        if tt["conLai"] <= 0:
            xoa(goc, jid)
            continue
        ra.append(tt)
    for p in d.glob("lo-*.nhatky"):
        if p.name[3:-7] not in co_so:
            _xoa_im(p)
    ra.sort(key=lambda t: t["batDau"], reverse=True)
    return ra


# =================================================================================================
# CHẠY TIẾP / BỎ
# =================================================================================================

def _don_file_cua_anh(t: dict[str, Any], bat_dau: float, *, ca_file_tron: bool) -> int:
    """
    Dọn file SỔ GHI là của một ảnh (chỗ giữ + file «xong») và `.part` của chúng. Chỉ file có
    mtime trong đời lô. `ca_file_tron=False` (bỏ lô) giữ file trọn vẹn giải mã được.
    """
    so = 0
    for s in dict.fromkeys(list(t.get("giu") or []) + list(t.get("xong") or [])):
        p = Path(s)
        for q in (p, p.with_name(p.name + ".part")):
            try:
                st = q.stat()
            except OSError:
                continue
            if st.st_mtime < bat_dau - TRE_MTIME_S:
                continue                  # không phải file của lô này — không bao giờ đụng
            if q is p and not ca_file_tron and kiem_file_xuat(p, bat_dau):
                continue
            if _xoa_im(q):
                so += 1
    return so


def chuan_bi_chay_tiep(goc: Path, jid: str) -> dict[str, Any]:
    """
    Dựng phần CÒN LẠI của lô `jid` theo luật chạy tiếp (đầu file) và dọn file dở của nó.
    Trả `{"photos", "settings", "batDau", "daXong", "donDep"}`. `LookupError` = không có sổ, hoặc
    lô ấy thuộc một engine còn sống.
    """
    lo = doc(goc, jid)
    if lo is None:
        raise LookupError(jid)
    if _chu_con_song(lo.get("pid")):
        raise LookupError(f"{jid} đang chạy trong một engine khác")
    bat_dau = float(lo.get("batDau") or 0)
    trang = lo["_trang"]
    con_lai: list[dict[str, Any]] = []
    da_xong = don = 0
    for i, ph in enumerate(lo["photos"]):
        t = trang.get(i)
        if _anh_da_xong(t, bat_dau):
            da_xong += 1
            continue
        if t:
            don += _don_file_cua_anh(t, bat_dau, ca_file_tron=True)
        con_lai.append(ph)
    if don:
        _LOG.info("sổ lô %s: dọn %d file dở trước khi chạy tiếp", jid, don)
    return {"photos": con_lai, "settings": lo.get("settings") or {}, "batDau": bat_dau,
            "daXong": da_xong + int(lo.get("daXongTruoc") or 0), "donDep": don}


def bo_lo(goc: Path, jid: str) -> dict[str, Any]:
    """Boss chọn BỎ: dọn chỗ giữ 0 byte / file hỏng / `.part` của lô, giữ file đã xuất, xoá sổ."""
    lo = doc(goc, jid)
    if lo is None:
        raise LookupError(jid)
    if _chu_con_song(lo.get("pid")):
        raise LookupError(f"{jid} đang chạy trong một engine khác")
    bat_dau = float(lo.get("batDau") or 0)
    don = sum(_don_file_cua_anh(t, bat_dau, ca_file_tron=False) for t in lo["_trang"].values())
    xoa(goc, jid)
    return {"bo": True, "donDep": don}
