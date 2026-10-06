"""
Bộ kiểm GHI BỀN file xuất — `retouch/ghi_ben.py` (HM-KT-23).

=================================================================================================
LỖ ĐANG BỊT
=================================================================================================
Từ 17/08 mọi file xuất đã ghi `.part` rồi `os.replace` (BAY §C-20) — đủ cho ca APP chết. Nhưng
`rename` chỉ atomic về THỨ TỰ TÊN, không về DỮ LIỆU đã ra khỏi cache trang: MÁY mất điện đúng kẽ
ấy vẫn để lại một JPEG/TIFF/PDF/mp4 MANG ĐÚNG TÊN mà rỗng hoặc cụt — thứ app không biết để xuất
lại và có thể lọt vào bộ giao khách. Grep 24/09: 6 lời `os.replace` trong engine, 0 lời `fsync`.
Phía Rust đã bịt đúng lỗ này cho file phiên từ 12/09 (`ghi_atomic_vao_thu_muc`, cut.rs).

Không mô phỏng được mất điện ⇒ kiểm bằng HÀNH VI: gián điệp đếm từng lần ép đĩa (`os.fsync` và
`fcntl(F_FULLFSYNC)`) cùng từng lần đổi tên, nhận diện đích bằng (st_dev, st_ino) — rồi đòi mỗi
file xuất đi đúng ba nhịp: ÉP RUỘT file `.part` → ĐỔI TÊN → ÉP THƯ MỤC.

=================================================================================================
CÁC PHÉP
=================================================================================================
    B1  hợp đồng `ghi_ben`: đúng byte, không sót `.part`, ba nhịp đúng thứ tự
    B2  macOS dùng F_FULLFSYNC (ngang `sync_all` của Rust), không chỉ `fsync` thường
    B3  ổ không nhận F_FULLFSYNC ⇒ rơi về `os.fsync` (không làm hỏng lượt xuất)
    B4  ép ruột file hỏng thật (EIO) ⇒ NÉM, đích cũ nguyên vẹn, không sót `.part`
    B5  ép thư mục hỏng ⇒ NUỐT (lượt ghi đã xong không được biến thành «lỗi»)
    B6  ổ không có ngữ nghĩa ép (EINVAL/ENOTSUP ở cả hai tầng) ⇒ bỏ qua, file vẫn ra
    E1  đường xuất THẬT `_ghi_file_xuat` qua cả bốn nhánh: JPEG · PNG · TIFF · metadata tắt (imwrite)
    E2  lô 3 file cùng thư mục: mỗi đổi tên có đúng một lần ép ruột trước và một lần ép thư mục sau
    E3  PDF album (`albumpdf.build_pdf`)
    E4  mp4 xoá watermark (`tools/wm_lama.xu_ly_clip`, ffmpeg thật + pool giả)
    S1  TĨNH: không còn lời đổi tên nào trong engine ngoài `ghi_ben.py` (trừ miễn trừ có lý do)

Đối chứng dương (đo 24/09): trên mã trước HM-KT-23 cả 14 phép đỏ — E1–E4 vì «0 lần ép ruột», S1
vì 6 lời đổi tên ngoài cửa; bốn phép phá cố ý trên mã mới (bỏ ép thư mục ⇒ 10 đỏ · ép ruột SAU
đổi tên ⇒ 5 đỏ · F_FULLFSYNC → fsync thường ⇒ B2 đỏ · nuốt mọi lỗi ép ruột ⇒ B4 đỏ).

Chạy:  engine/.venv/bin/python tests/test_ghi_ben.py
       npm run check:xuat:ben   (trong app/)
"""
from __future__ import annotations

import ast
import errno
import os
import shutil
import stat
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
if str(ENGINE) not in sys.path:
    sys.path.insert(0, str(ENGINE))

from retouch import pipeline  # noqa: E402

#: Cùng cổng với `ghi_ben.ep_xuong_dia`: F_FULLFSYNC chỉ ở macOS — B2/B3 tự bỏ qua ở hệ khác.
CO_FULLFSYNC = sys.platform == "darwin"
if CO_FULLFSYNC:
    import fcntl


# ── gián điệp ──────────────────────────────────────────────────────────────────────────────────

def _dinh_danh(fd: int) -> tuple[bool, int, int]:
    st = os.fstat(fd)
    return stat.S_ISDIR(st.st_mode), st.st_dev, st.st_ino


@pytest.fixture
def so(monkeypatch):
    """
    Sổ sự kiện theo thứ tự thời gian: `("ep", la_thu_muc, dev, ino)` sau mỗi lần ép đĩa THÀNH
    CÔNG (qua `os.fsync` hoặc `fcntl(F_FULLFSYNC)`), `("doi_ten", dev, ino, dst)` trước mỗi
    `os.replace`. Gọi xuyên xuống hàm thật — phép này đo trên APFS thật, không trên đĩa giả.
    """
    su_kien: list[tuple] = []
    that_fsync, that_replace = os.fsync, os.replace

    def fsync_gian(fd):
        r = that_fsync(fd)
        su_kien.append(("ep", *_dinh_danh(fd)))
        return r

    def replace_gian(src, dst, *a, **k):
        st = os.stat(src)
        su_kien.append(("doi_ten", st.st_dev, st.st_ino, Path(os.fspath(dst))))
        return that_replace(src, dst, *a, **k)

    monkeypatch.setattr(os, "fsync", fsync_gian)
    monkeypatch.setattr(os, "replace", replace_gian)
    if CO_FULLFSYNC:
        that_fcntl = fcntl.fcntl

        def fcntl_gian(fd, cmd, *a):
            r = that_fcntl(fd, cmd, *a)
            if cmd == fcntl.F_FULLFSYNC:
                su_kien.append(("ep", *_dinh_danh(fd)))
            return r

        monkeypatch.setattr(fcntl, "fcntl", fcntl_gian)
    return su_kien


def _kiem_ba_nhip(su_kien: list[tuple], dst: Path) -> None:
    """Đích `dst` phải có: đúng MỘT lần ép ruột inode của nó TRƯỚC đổi tên, đúng MỘT lần đổi
    tên, và đúng MỘT lần ép thư mục cha SAU đổi tên và TRƯỚC lần đổi tên kế tiếp (nếu có)."""
    dst = Path(dst)
    doi = [i for i, e in enumerate(su_kien) if e[0] == "doi_ten" and e[3] == dst]
    assert len(doi) == 1, f"{dst.name}: phải đổi tên đúng 1 lần, thấy {len(doi)}"
    i = doi[0]
    dev, ino = su_kien[i][1], su_kien[i][2]
    ruot = [j for j, e in enumerate(su_kien)
            if e[0] == "ep" and not e[1] and (e[2], e[3]) == (dev, ino)]
    assert ruot, (f"{dst.name}: ruột file KHÔNG được ép xuống đĩa trước khi đổi tên "
                  f"(0 lần) — mất điện là ra file đúng tên mà rỗng/cụt")
    assert all(j < i for j in ruot), f"{dst.name}: ép ruột phải nằm TRƯỚC đổi tên"
    assert len(ruot) == 1, f"{dst.name}: ép ruột {len(ruot)} lần — thừa là trả giá oan"
    tm = os.stat(dst.parent)
    ke = next((j for j in range(i + 1, len(su_kien)) if su_kien[j][0] == "doi_ten"),
              len(su_kien))
    ep_tm = [j for j, e in enumerate(su_kien)
             if e[0] == "ep" and e[1] and (e[2], e[3]) == (tm.st_dev, tm.st_ino)]
    sau = [j for j in ep_tm if i < j < ke]
    assert sau, (f"{dst.name}: thư mục KHÔNG được ép sau đổi tên — mất điện có thể "
                 f"làm rơi cái tên mới")
    assert len(sau) == 1, f"{dst.name}: ép thư mục {len(sau)} lần cho một lần đổi tên"


def _dem(su_kien: list[tuple]) -> tuple[int, int, int]:
    ruot = sum(1 for e in su_kien if e[0] == "ep" and not e[1])
    tm = sum(1 for e in su_kien if e[0] == "ep" and e[1])
    doi = sum(1 for e in su_kien if e[0] == "doi_ten")
    return ruot, tm, doi


# ── B · hợp đồng helper ───────────────────────────────────────────────────────────────────────

def test_b1_ghi_ben_ba_nhip(so, tmp_path):
    from retouch.ghi_ben import ghi_ben
    dst = tmp_path / "ANH.jpg"
    du_lieu = os.urandom(300_000)
    ghi_ben(dst, du_lieu)
    assert dst.read_bytes() == du_lieu
    assert not list(tmp_path.glob("*.part*")), "không được sót mảnh .part"
    _kiem_ba_nhip(so, dst)
    assert _dem(so) == (1, 1, 1)


@pytest.mark.skipif(not CO_FULLFSYNC, reason="chỉ macOS có F_FULLFSYNC")
def test_b2_macos_dung_fullfsync(monkeypatch, tmp_path):
    from retouch import ghi_ben as gb
    lenh: list[int] = []
    that_fcntl = fcntl.fcntl

    def fcntl_gian(fd, cmd, *a):
        lenh.append(cmd)
        return that_fcntl(fd, cmd, *a)

    fsync_goi: list[int] = []
    monkeypatch.setattr(fcntl, "fcntl", fcntl_gian)
    monkeypatch.setattr(os, "fsync", lambda fd: fsync_goi.append(fd))
    gb.ghi_ben(tmp_path / "a.png", b"x" * 1000)
    assert lenh.count(fcntl.F_FULLFSYNC) == 2, (
        f"macOS: `fsync` thường chỉ đẩy tới bộ đệm của ổ — phải F_FULLFSYNC cả ruột lẫn thư "
        f"mục như `sync_all` của Rust; thấy lệnh {lenh}")
    assert not fsync_goi, "F_FULLFSYNC đã thành công thì không gọi thêm fsync thường"


@pytest.mark.skipif(not CO_FULLFSYNC, reason="chỉ macOS có F_FULLFSYNC")
def test_b3_o_khong_nhan_fullfsync_roi_ve_fsync(monkeypatch, tmp_path):
    from retouch import ghi_ben as gb
    that_fcntl = fcntl.fcntl

    def fcntl_tu_choi(fd, cmd, *a):
        if cmd == fcntl.F_FULLFSYNC:
            raise OSError(errno.ENOTSUP, "F_FULLFSYNC không hỗ trợ (ổ mạng giả)")
        return that_fcntl(fd, cmd, *a)

    fsync_goi: list[bool] = []
    that_fsync = os.fsync

    def fsync_gian(fd):
        fsync_goi.append(_dinh_danh(fd)[0])
        return that_fsync(fd)

    monkeypatch.setattr(fcntl, "fcntl", fcntl_tu_choi)
    monkeypatch.setattr(os, "fsync", fsync_gian)
    dst = tmp_path / "b.tif"
    gb.ghi_ben(dst, b"y" * 5000)
    assert dst.read_bytes() == b"y" * 5000
    assert fsync_goi == [False, True], f"phải rơi về fsync cho ruột rồi thư mục: {fsync_goi}"


def _tu_choi_ep(monkeypatch, loi_ruot: int | None, loi_tm: int | None) -> None:
    """Cho mọi lần ép đĩa (cả hai cửa) ném errno cho sẵn, tách theo ruột/thư mục."""
    def gia(fd, *a):
        if a and CO_FULLFSYNC and a[0] != fcntl.F_FULLFSYNC:
            return that_fcntl(fd, *a)
        la_tm = _dinh_danh(fd)[0]
        e = loi_tm if la_tm else loi_ruot
        if e is not None:
            raise OSError(e, os.strerror(e))
        return 0

    monkeypatch.setattr(os, "fsync", lambda fd: gia(fd))
    if CO_FULLFSYNC:
        that_fcntl = fcntl.fcntl
        monkeypatch.setattr(fcntl, "fcntl", lambda fd, cmd, *a: gia(fd, cmd, *a))


def test_b4_ep_ruot_hong_that_thi_nem_va_giu_ban_cu(monkeypatch, tmp_path):
    from retouch.ghi_ben import ghi_ben
    dst = tmp_path / "c.jpg"
    dst.write_bytes(b"BAN-CU")
    _tu_choi_ep(monkeypatch, errno.EIO, None)
    with pytest.raises(OSError) as ei:
        ghi_ben(dst, b"BAN-MOI" * 100)
    assert ei.value.errno == errno.EIO
    assert dst.read_bytes() == b"BAN-CU", "ép ruột hỏng thì KHÔNG được đổi tên đè bản cũ"
    assert not list(tmp_path.glob("*.part*")), "mảnh .part của lượt hỏng phải được dọn"


def test_b5_ep_thu_muc_hong_thi_nuot(monkeypatch, tmp_path):
    from retouch.ghi_ben import ghi_ben
    dst = tmp_path / "d.png"
    _tu_choi_ep(monkeypatch, None, errno.EIO)
    ghi_ben(dst, b"z" * 10)
    assert dst.read_bytes() == b"z" * 10


def test_b6_o_khong_co_ngu_nghia_ep_thi_bo_qua(monkeypatch, tmp_path):
    from retouch.ghi_ben import ghi_ben
    dst = tmp_path / "e.jpg"
    _tu_choi_ep(monkeypatch, errno.EINVAL, errno.EINVAL)
    ghi_ben(dst, b"q" * 10)
    assert dst.read_bytes() == b"q" * 10


# ── E · đường xuất thật ───────────────────────────────────────────────────────────────────────

def _xuat_canvas(out_dir: Path, fmt: str, **them) -> Path:
    """Một lượt export THẬT qua `_render_canvas_file` — đi trọn `_dat_cho_xuat` →
    `_ghi_giu_cho` → `_ghi_file_xuat`, không model, không ảnh nguồn."""
    photo = {"canvas": {"w": 96, "h": 64, "background": {"type": "color", "color": "#aa6633"}},
             "outName": f"XUAT-{fmt}"}
    r = pipeline._render_canvas_file(photo, {"outputDir": str(out_dir), "format": fmt, **them})
    return Path(r["output"])


@pytest.mark.parametrize("fmt,them", [
    ("jpg", {}), ("png", {}), ("tif", {}), ("jpg", {"metadata": False}),
], ids=["jpeg", "png", "tiff", "imwrite-metadata-tat"])
def test_e1_duong_xuat_that_bon_nhanh(so, tmp_path, fmt, them):
    dst = _xuat_canvas(tmp_path / "ra", fmt, **them)
    assert dst.stat().st_size > 0
    assert not list(dst.parent.glob("*.part*"))
    _kiem_ba_nhip(so, dst)
    assert _dem(so) == (1, 1, 1)


def test_e2_lo_ba_file_cung_thu_muc(so, tmp_path):
    ra = tmp_path / "lo"
    dsts = [_xuat_canvas(ra, f) for f in ("jpg", "png", "jpg")]
    assert len({d.name for d in dsts}) == 3
    for d in dsts:
        _kiem_ba_nhip(so, d)
    assert _dem(so) == (3, 3, 3), f"lô 3 file: (ruột, thư mục, đổi tên) = {_dem(so)}"


def test_e3_pdf_album(so, tmp_path):
    from PIL import Image
    from retouch import albumpdf
    trang = []
    for i in range(2):
        p = tmp_path / f"t{i}.jpg"
        a = (np.indices((118, 118)).sum(0) * (i + 1) % 256).astype(np.uint8)
        Image.fromarray(np.dstack([a, a, a])).save(p, "JPEG", quality=90)
        trang.append(str(p))
    dst = tmp_path / "album" / "ALBUM.pdf"
    r = albumpdf.build_pdf(trang, (10.0, 10.0), str(dst), dpi=300.0)
    assert r["soTrang"] == 2 and dst.read_bytes()[:5] == b"%PDF-"
    _kiem_ba_nhip(so, dst)
    assert _dem(so) == (1, 1, 1)


def _ffmpeg() -> str | None:
    goc = ENGINE.parent / "app" / "src-tauri" / "binaries"
    for p in sorted(goc.glob("ffmpeg-*")):
        if p.is_file() and os.access(p, os.X_OK) and "." not in p.name.split("-", 1)[1]:
            return str(p)
    return shutil.which("ffmpeg")


class _PoolDongBo:
    """Pool giả: «model» làm mờ ô — tất định, không cần LaMa."""

    def __init__(self) -> None:
        self._p = ThreadPoolExecutor(1)

    def submit(self, anh01, mask):
        import cv2
        return self._p.submit(lambda: cv2.GaussianBlur(anh01, (0, 0), 3.0))

    def dong(self) -> None:
        self._p.shutdown(wait=True)


def test_e4_mp4_xoa_watermark(so, tmp_path):
    ff = _ffmpeg()
    if ff is None:
        pytest.skip("máy không có ffmpeg — S1 vẫn canh wm_lama bằng mắt tĩnh")
    import cv2
    sys.path.insert(0, str(ENGINE / "tools"))
    import wm_lama
    vao = tmp_path / "vao.mp4"
    subprocess.run([ff, "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi",
                    "-i", "testsrc=size=64x48:rate=10", "-frames:v", "6",
                    "-c:v", "mpeg4", "-pix_fmt", "yuv420p", str(vao)], check=True)
    so.clear()                                       # chỉ đếm từ lúc vá
    dst = tmp_path / "ra" / "SACH.mp4"
    pool = _PoolDongBo()
    try:
        kq = wm_lama.xu_ly_clip(str(vao), str(dst), [(10, 10, 12, 10)], ff, "mpeg4", 5,
                                "none", pool, np, cv2, lambda _t: None, None)
    finally:
        pool.dong()
    assert kq["frames"] == 6 and dst.stat().st_size > 0
    _kiem_ba_nhip(so, dst)
    assert _dem(so) == (1, 1, 1)


# ── S · mắt tĩnh: mọi lời đổi tên của engine đi qua MỘT cửa ────────────────────────────────────

#: File được giữ lời đổi tên riêng — mỗi dòng một LÝ DO. Miễn trừ phải còn cần (S1 đòi file
#: được miễn vẫn còn lời đổi tên), để danh sách không mục dần thành chỗ trốn.
MIEN_TRU = {
    "retouch/ghi_ben.py": "chính cái cửa",
    "bootstrap.py": ("tải MODEL cho máy dev, không phải file xuất giao khách; `verify_model` đo lại "
                     "cỡ + magic mỗi lần chạy nên file cụt sau mất điện bị phát hiện và tải lại"),
    "retouch/ai_ghep.py": ("ảnh TẠM trong sân tab AI (HM-AI-09), đọc ngay rồi `aive::clear_in` dọn lúc thoát — "
                           "không phải file giao khách; mất khi mất điện là đúng ý, ép đĩa chỉ tốn giờ"),
}


def _loi_doi_ten(nguon: str) -> list[int]:
    """Dòng có lời đổi tên: `os.replace/os.rename/shutil.move(...)` hoặc `<Path>.replace/rename(x)`
    đúng MỘT đối số vị trí, không từ khoá (loại `str.replace(a, b)` và `dataclasses.replace(o, **k)`)."""
    ra = []
    for nut in ast.walk(ast.parse(nguon)):
        if not isinstance(nut, ast.Call) or not isinstance(nut.func, ast.Attribute):
            continue
        ten, chu = nut.func.attr, nut.func.value
        ten_chu = chu.id if isinstance(chu, ast.Name) else None
        if ten_chu in ("os", "shutil") and ten in ("replace", "rename", "renames", "move"):
            ra.append(nut.lineno)
        elif (ten in ("replace", "rename") and ten_chu not in ("os", "dataclasses", "shutil")
              and len(nut.args) == 1 and not nut.keywords
              and not isinstance(chu, ast.Constant)):
            ra.append(nut.lineno)
    return ra


def test_s1_moi_loi_doi_ten_qua_mot_cua():
    tim: dict[str, list[int]] = {}
    so_file = 0
    # os.walk KHÔNG theo symlink: `.venv`/`models` của worktree là symlink sang kho chính.
    for goc, thu_muc, tep in os.walk(ENGINE):
        thu_muc[:] = sorted(d for d in thu_muc
                            if d not in ("tests", "bench", ".venv", "models", "__pycache__"))
        for t in sorted(tep):
            if not t.endswith(".py"):
                continue
            p = Path(goc) / t
            so_file += 1
            dong = _loi_doi_ten(p.read_text("utf-8"))
            if dong:
                tim[p.relative_to(ENGINE).as_posix()] = dong
    assert so_file >= 50, f"mắt tĩnh chỉ thấy {so_file} file .py — đường quét đã gãy"
    ngoai = {k: v for k, v in tim.items() if k not in MIEN_TRU}
    assert not ngoai, (f"lời đổi tên NGOÀI cửa `ghi_ben` (dùng `ghi_ben`/`chot_file_ben` hoặc "
                       f"khai miễn trừ kèm lý do): {ngoai}")
    thua = [k for k in MIEN_TRU if k not in tim]
    assert not thua, f"miễn trừ không còn cần — gỡ khỏi MIEN_TRU: {thua}"


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
