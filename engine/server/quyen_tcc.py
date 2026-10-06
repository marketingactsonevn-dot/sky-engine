"""
macOS TCC TỪ CHỐI DESKTOP/DOCUMENTS/DOWNLOADS → CÂU CHỈ ĐƯỜNG (SH-08, 22/08).

Người dùng bấm *Don't Allow* ở hộp «SKY Engine muốn truy cập Desktop» (hoặc app ad-hoc cài đè →
cdhash đổi → quyền cũ không còn): đọc ảnh ném `PermissionError: [Errno 13]`, ghi ảnh ném
`[Errno 1] Operation not permitted`. Hai chuỗi errno tiếng Anh đó đi nguyên văn vào ô danh sách
(`service.py` `loi = " ".join(str(exc).split())`) — không ai trong studio biết phải vào System
Settings. Download (download.rs) đã tách «denied» khỏi «missing» từ 17/08; Retouch chưa.

Module này CHỈ có hàm thuần: nhận một exception + đường dẫn, trả câu tiếng người nếu đó là lỗi
quyền, `None` nếu không (để lỗi khác đi đường cũ). Gọi nó ở hai chỗ: `pipeline._load` (đọc) và
`pipeline._ghi_file_xuat` / nơi `service.py` dựng `loi` (ghi). Không import gì của retouch/ —
để test được bằng Python trần, và để `service.py` nạp nó lúc boot không kéo cv2 theo.

Chạy thử:  engine/.venv/bin/python server/quyen_tcc.py
"""
from __future__ import annotations

import errno
import os
import sys
from pathlib import Path

#: errno mà macOS dùng khi TCC chặn: EPERM (1) cho ghi/đổi tên, EACCES (13) cho đọc. Cả hai đều
#: KHÔNG phải «file hỏng» — README từng dạy «không đọc được → file hỏng → Bỏ qua», sai cho ca này.
_ERRNO_QUYEN = frozenset({errno.EPERM, errno.EACCES})

#: Ba thư mục macOS bảo vệ bằng TCC theo app; ngoài ba chỗ này (ổ ngoài, thư mục con của home)
#: lỗi quyền là chmod/ACL thật, câu chỉ đường khác.
_THU_MUC_TCC = ("Desktop", "Documents", "Downloads")


def _thu_muc_tcc(duong: str | os.PathLike | None) -> str | None:
    """Trả «Desktop»/«Documents»/«Downloads» nếu `duong` nằm dưới một trong ba thư mục ấy của home."""
    if duong is None:
        return None
    try:
        p = Path(duong).expanduser().resolve(strict=False)
        home = Path.home().resolve(strict=False)
        rel = p.relative_to(home)
    except (ValueError, OSError, RuntimeError):
        return None
    return rel.parts[0] if rel.parts and rel.parts[0] in _THU_MUC_TCC else None


def giai_thich_loi_quyen(exc: BaseException, duong: str | os.PathLike | None = None,
                         *, dang_ghi: bool = False) -> str | None:
    """
    Lỗi quyền → câu chỉ đường cho người dùng; lỗi khác → `None`.

    `dang_ghi=True` đổi động từ («ghi» thay vì «đọc») — cùng một bệnh, hai triệu chứng.
    """
    code = getattr(exc, "errno", None)
    if code not in _ERRNO_QUYEN:
        return None
    dong_tu = "ghi" if dang_ghi else "đọc"
    thu_muc = _thu_muc_tcc(duong)
    ten = Path(duong).name if duong is not None else "file"
    if sys.platform == "darwin" and thu_muc:
        return (
            f"macOS đang chặn quyền {dong_tu} thư mục {thu_muc} ({ten}) — "
            f"System Settings → Privacy & Security → Files and Folders → SKY Engine → bật {thu_muc}, "
            "rồi khởi động lại engine (nút cạnh chip phiên bản)."
        )
    return (
        f"Không có quyền {dong_tu} {ten} — thư mục này bị khoá (chmod/ACL) hoặc thuộc người dùng khác; "
        "chọn thư mục khác hoặc mở quyền trong Finder → Get Info → Sharing & Permissions."
    )


if __name__ == "__main__":
    # PHÉP THỬ TỰ CHẠY — chmod 000 một thư mục, ép lỗi thật, đòi câu chỉ đường; rồi đối chứng âm.
    import shutil
    import tempfile

    that_bai: list[str] = []

    def kiem(ten: str, ok: bool, chi_tiet: str = "") -> None:
        print(f"  {'✓' if ok else '✗'} {ten}{'' if ok else ' — ' + chi_tiet}")
        if not ok:
            that_bai.append(ten)

    goc = Path(tempfile.mkdtemp(prefix="quyen-tcc-"))
    khoa = goc / "khoa"
    khoa.mkdir()
    (khoa / "anh.jpg").write_bytes(b"x")
    os.chmod(khoa, 0)
    try:
        try:
            open(khoa / "anh.jpg", "rb").close()
            kiem("chmod 000 phải ném PermissionError (chạy root thì bỏ qua)", os.geteuid() == 0, "không ném")
        except PermissionError as exc:
            cau = giai_thich_loi_quyen(exc, khoa / "anh.jpg")
            kiem("đọc bị chặn → có câu chỉ đường, không còn errno tiếng Anh",
                 cau is not None and "Permission denied" not in cau and "quyền đọc" in cau, str(cau))
        try:
            open(khoa / "ra.jpg", "wb").close()
            kiem("ghi vào thư mục 000 phải ném (chạy root thì bỏ qua)", os.geteuid() == 0, "không ném")
        except PermissionError as exc:
            cau = giai_thich_loi_quyen(exc, khoa / "ra.jpg", dang_ghi=True)
            kiem("ghi bị chặn → câu nói «ghi»", cau is not None and "quyền ghi" in cau, str(cau))
        # Đường dưới ~/Desktop → câu trỏ đúng System Settings → Files and Folders (macOS).
        e = PermissionError(errno.EPERM, "Operation not permitted")
        cau = giai_thich_loi_quyen(e, Path.home() / "Desktop" / "a.jpg", dang_ghi=True)
        if sys.platform == "darwin":
            kiem("EPERM dưới ~/Desktop → chỉ vào Privacy & Security → Files and Folders → Desktop",
                 cau is not None and "Files and Folders" in cau and "Desktop" in cau, str(cau))
        # Đối chứng âm: lỗi không phải quyền → None (đi đường cũ).
        kiem("FileNotFoundError → None", giai_thich_loi_quyen(FileNotFoundError(errno.ENOENT, "x"), "/a") is None)
        kiem("ValueError → None", giai_thich_loi_quyen(ValueError("x"), "/a") is None)
        kiem("OSError không errno → None", giai_thich_loi_quyen(OSError("x"), "/a") is None)
    finally:
        os.chmod(khoa, 0o700)
        shutil.rmtree(goc, ignore_errors=True)

    if that_bai:
        print(f"\n✗ {len(that_bai)} phép thử trượt")
        sys.exit(1)
    print("\n✓ quyen_tcc xanh.")
