"""
GHI BỀN — cửa DUY NHẤT mà mọi file xuất của engine đi qua để mang tên thật (HM-KT-23).

=================================================================================================
VÌ SAO `.part` + `os.replace` MỘT MÌNH CHƯA ĐỦ
=================================================================================================
Mọi file xuất đã ghi `.part` CÙNG thư mục rồi `os.replace` (BAY §C-20): APP chết giữa
lượt ghi thì đích hoặc nguyên bản cũ hoặc trọn bản mới. Nhưng `rename` chỉ atomic về THỨ TỰ TÊN,
không về DỮ LIỆU: byte còn nằm trong cache trang khi cái tên đã đổi. MÁY mất điện / kernel panic
đúng kẽ ấy để lại một JPEG/TIFF/PDF/mp4 MANG ĐÚNG TÊN mà rỗng hoặc cụt — thứ app không biết để
xuất lại (tên đã có ⇒ «xong») và có thể lọt vào bộ giao khách. Nên thêm hai nhịp ép đĩa, đúng
khuôn phía Rust đã dùng cho file phiên (`ghi_atomic_vao_thu_muc`, app/src-tauri/src/cut.rs):

    ghi `.part` ─► ÉP RUỘT `.part` ─► os.replace ─► ÉP THƯ MỤC
                   (gánh chính: chặn            (chốt cái tên mới; hỏng thì NUỐT — xấu nhất
                    ca «có tên, rỗng ruột»)      là thấy BẢN CŨ/chỗ trống, không phải file cụt)

MỨC ÉP. Trên macOS `os.fsync` chỉ đẩy byte tới BỘ ĐỆM CỦA Ổ — ổ vẫn có thể mất nó khi mất điện
(man fsync(2)). `fcntl(F_FULLFSYNC)` mới bắt ổ xả đệm xuống vật liệu, và đó là thứ `sync_all` của
Rust gọi trên macOS — hai phía cùng một mức. Ổ không nhận F_FULLFSYNC (SMB, exFAT, FUSE…) ⇒ rơi
về `os.fsync`; ổ không có ngữ nghĩa ép nào (EINVAL/ENOTSUP) ⇒ bỏ qua, ghi một dòng log: `.part`
+ đổi tên vẫn đỡ ca APP chết, và làm hỏng một lượt xuất vì cái ổ không biết ép là tệ hơn.
Lỗi ép RUỘT thật (EIO, ENOSPC trên ổ mạng ghi trễ) thì NÉM: đó chính là lúc byte KHÔNG xuống
được đĩa — trước HM-KT-23 lỗi ấy bị nuốt trong cache và file cụt được báo «xong».

GIÁ (đo 24/09, `bench/do_ghi_ben.py`, SSD trong Apple M5 Max, APFS, máy đang tải nặng; trung vị):
payload thật của ảnh 44,8 MP — JPEG q95 12,5 MB **+9,9 ms** · PNG 46,7 MB **+17 ms** · TIFF 16-bit
69 MB **+19 ms**; riêng nhịp ép thư mục ~4,5 ms. Một ảnh xuất mất ~5 s (5 kênh, máy rảnh) ⇒ trần
trên 1–2% ở 5 kênh khổ gốc, 0,2–0,4% ở một kênh — nên ép thư mục MỖI file, không gộp theo N ảnh.
`fcntl`/`os.fsync` nhả GIL: luồng preview/HTTP của engine không bị chặn trong lúc ép.

Không import cv2/numpy: `tools/wm_lama.py` và `albumpdf.py` dùng được mà không kéo cả engine.
"""
from __future__ import annotations

import errno
import logging
import os
import sys
from pathlib import Path

if sys.platform == "darwin":
    import fcntl             # F_FULLFSYNC chỉ macOS có; Linux/Windows đi thẳng os.fsync

_LOG = logging.getLogger(__name__)

#: errno nghĩa là «hệ file này không có ngữ nghĩa ép» — không phải dữ liệu hỏng.
_KHONG_HO_TRO = frozenset(e for e in (errno.EINVAL, getattr(errno, "ENOTSUP", None),
                                      getattr(errno, "EOPNOTSUPP", None), errno.ENOSYS)
                          if e is not None)
#: Chỉ log MỘT lần mỗi tiến trình cho ổ không biết ép — lô 500 ảnh không được rải 500 dòng.
_da_bao_khong_ho_tro = False


def ep_xuong_dia(fd: int) -> None:
    """
    Ép mọi byte của file/thư mục `fd` xuống VẬT LIỆU của ổ. macOS: F_FULLFSYNC, rơi về
    `os.fsync` khi ổ từ chối. Ổ không có ngữ nghĩa ép ⇒ bỏ qua (log một lần); lỗi khác ⇒ NÉM.
    """
    global _da_bao_khong_ho_tro
    if sys.platform == "darwin":
        try:
            fcntl.fcntl(fd, fcntl.F_FULLFSYNC)
            return
        except OSError:
            pass             # ổ không nhận F_FULLFSYNC — thử mức thường, lỗi thật lộ ở đó
    try:
        os.fsync(fd)
    except OSError as exc:
        if exc.errno not in _KHONG_HO_TRO:
            raise
        if not _da_bao_khong_ho_tro:
            _da_bao_khong_ho_tro = True
            _LOG.warning("ổ không hỗ trợ ép đĩa (%s) — file xuất vẫn atomic, nhưng không bền "
                         "khi mất điện", exc)


def ep_thu_muc(thu_muc: Path) -> None:
    """Ép mục lục của `thu_muc` — chốt cái tên vừa đổi. NUỐT mọi lỗi (Windows không mở được
    thư mục; ổ mạng từ chối): thiếu nhịp này thì xấu nhất là mất điện thấy bản CŨ, một trạng
    thái hợp lệ; không được biến một lượt ghi đã xong thành «lỗi»."""
    try:
        fd = os.open(thu_muc, os.O_RDONLY)
    except OSError:
        return
    try:
        ep_xuong_dia(fd)
    except OSError:
        pass
    finally:
        os.close(fd)


def chot_file_ben(part: Path | str, dst: Path | str) -> None:
    """
    `part` ĐÃ GHI XONG (bởi cv2/Pillow/ffmpeg…) ⇒ ép ruột → `os.replace(part, dst)` → ép thư
    mục. `part` phải CÙNG thư mục với `dst` (os.replace chỉ atomic trong một filesystem).
    Lỗi ép ruột hay đổi tên ⇒ NÉM, KHÔNG đổi tên; dọn `part` là việc của người gọi (mỗi đường
    xuất đã có nhánh dọn riêng, giữ nguyên như trước).
    """
    # O_RDWR chứ không O_RDONLY: Windows `_commit` đòi handle có quyền GHI.
    fd = os.open(part, os.O_RDWR | getattr(os, "O_BINARY", 0))
    try:
        ep_xuong_dia(fd)
    finally:
        os.close(fd)
    os.replace(part, dst)
    ep_thu_muc(Path(dst).parent)


def ghi_ben(dst: Path | str, du_lieu: bytes, part: Path | str | None = None) -> None:
    """
    Ghi `du_lieu` thành `dst` theo đủ ba nhịp — bản nhận BYTE của `chot_file_ben`, ép ngay trên
    fd vừa ghi (khỏi mở lại). `part` mặc định `<dst>.part` cùng thư mục. Hỏng ở bất kỳ nhịp nào
    trước đổi tên ⇒ dọn `part` rồi NÉM; đích cũ (nếu có) nguyên vẹn.
    """
    dst = Path(dst)
    part = Path(part) if part is not None else dst.with_name(dst.name + ".part")
    try:
        with open(part, "wb") as f:
            f.write(du_lieu)
            f.flush()
            ep_xuong_dia(f.fileno())
        os.replace(part, dst)
    except BaseException:
        try:
            part.unlink(missing_ok=True)
        except OSError:
            pass     # đĩa hỏng tới mức không xoá nổi — lỗi gốc quan trọng hơn
        raise
    ep_thu_muc(dst.parent)
