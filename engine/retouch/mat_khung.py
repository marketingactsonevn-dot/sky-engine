"""
HỘP MẶT TRÊN MỘT KHUNG — tâm zoom cho Ken Burns của Fast Cut (HM-AI-07).

Fast Cut chỉ cần biết «mặt ở đâu trong khung clip» để zoom/trượt KHÔNG cắt đầu cô dâu. Không cần
landmark 478 điểm, contour hay vùng da của `/landmarks` (route ấy dựng cả phiên retouch — nặng, và
toạ độ của nó theo ảnh ĐÃ RETOUCH/CẮT). Module này trả đúng một thứ: hộp bao viền mặt + IPD, chuẩn
hoá 0..1 theo CHÍNH khung đã đọc.

ĐỌC KHUNG Ở ĐÂU: clip ảnh của Fast Cut là MP4 do app dựng (ảnh đã xoay EXIF, nền mờ/viền đen, đúng
khung dự án) — nên dò trên MỘT KHUNG CỦA MP4 thay vì trên ảnh gốc: toạ độ ra là toạ độ của khung clip,
không phải giữ một phép ánh xạ ngược «ảnh gốc → vị trí trong khung» (một vật thứ hai phải khớp với
`buildAnhClipArgs`). Cùng một cửa dùng được cho clip video thường.
  · Ảnh (đuôi trong `IMAGE_EXT` của server) → `core.imread` (xoay EXIF · ICC · HEIC · RAW) như cả engine.
  · Video → `cv2.VideoCapture` (OpenCV kèm FFmpeg trong venv), nhảy tới `giay`, đọc một khung.

Khung được hạ về cạnh dài ≤ `CANH_DO` (1600 — cùng khổ mặc định của `/landmarks`) trước khi dò: bộ dò
MediaPipe tự thu ảnh về khổ nhỏ bên trong, nên dò ở 4K chỉ tốn thêm thời gian chuyển màu.

TRẦN SỐ MẶT = `autocrop.SO_MAT_TOI_DA` (6), không phải mặc định 4 của `landmarks.detect`: MediaPipe chọn
mặt nào lọt trần TRƯỚC khi sắp theo IPD, nên ảnh nhóm đông hơn trần có thể mất đúng người chính (đo
24/09 trên lưới 6 mặt FFHQ: trần 4 bỏ mặt IPD lớn nhất) — Ken Burns neo sai rồi zoom cắt đầu người ấy.
Dùng CHUNG khoá bộ dò (6, không blendshapes) với auto crop — sau HM-AI-24 mỗi trần một bộ dò riêng, nên
lời gọi này không đổi trần của pipeline Retouch (4), và không dựng bộ thứ ba. Ảnh ≤ 4 mặt: landmark bộ 4
và bộ 6 trùng bit (`test_landmarks_khoa_so_mat.py` ca 4) ⇒ hộp không đổi.
"""
from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np

from . import core

#: Cạnh dài tối đa của khung đem dò.
CANH_DO = 1600


def doc_khung(path: str | Path, giay: float = 0.0, la_anh: bool | None = None) -> np.ndarray:
    """
    Một khung BGR uint8 của `path` tại giây `giay` (ảnh thì bỏ qua `giay`).

    `FileNotFoundError` khi không có file; `RuntimeError` khi không giải mã được.
    """
    p = Path(str(path))
    if not p.is_file():
        raise FileNotFoundError(f"Không tìm thấy file: {p}")
    if la_anh is None:
        la_anh = p.suffix.lower() in {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".webp", ".bmp",
                                      ".heic", ".heif", ".cr2", ".cr3", ".nef", ".arw"}
    if la_anh:
        img = core.imread(p)
        if img is None:
            raise RuntimeError(f"Không đọc được ảnh: {p.name}")
        if img.dtype != np.uint8:
            img = np.clip(img * 255.0 if img.dtype.kind == "f" else img / 257.0, 0, 255).astype(np.uint8)
        return img
    cap = cv2.VideoCapture(str(p))
    try:
        if not cap.isOpened():
            raise RuntimeError(f"Không mở được video: {p.name}")
        if giay > 0:
            cap.set(cv2.CAP_PROP_POS_MSEC, float(giay) * 1000.0)
        ok, khung = cap.read()
        if not ok or khung is None:
            # Nhảy quá đuôi (clip ngắn hơn số giây xin) ⇒ lùi về khung đầu thay vì báo lỗi.
            cap.set(cv2.CAP_PROP_POS_MSEC, 0.0)
            ok, khung = cap.read()
        if not ok or khung is None:
            raise RuntimeError(f"Không đọc được khung nào của {p.name}")
        return khung
    finally:
        cap.release()


def do_mat(path: str | Path, giay: float = 0.0) -> dict:
    """
    `{width, height, faces: [{box: [x0, y0, x1, y1], ipd}]}` — toạ độ 0..1 theo khung đã đọc (x theo
    bề ngang, y theo bề cao), `ipd` chuẩn hoá theo bề ngang; mặt sắp theo IPD giảm dần (mặt lớn trước —
    thứ tự của `landmarks.detect`). `width`/`height` là khổ THẬT của khung (trước khi hạ để dò).
    """
    khung = doc_khung(path, giay)
    h, w = khung.shape[:2]
    return {"width": int(w), "height": int(h), "faces": _hop_mat(khung, CANH_DO)}


# ═══════════════════════════════════════════════════════════════════════════════════════════════
# QUỸ ĐẠO MẶT — bản dọc 9:16 bám mặt từ footage ngang (HM-AI-22 bước B)
# ═══════════════════════════════════════════════════════════════════════════════════════════════
#
# Cùng bộ dò, cùng trần 6 mặt, cùng dạng hộp với `do_mat` — chỉ khác là lấy MẪU ĐỀU theo giờ trên một
# đoạn nguồn thay vì một khung. App (TS, `core/banDoc.ts`) chọn vùng mặt chính, làm mượt, rồi viết quỹ
# đạo thành biểu thức `t` cho mắt `crop` — engine KHÔNG làm mượt: dữ liệu thô đi một chiều, luật dựng
# khung sống ở một chỗ (gate đo được luật ấy không cần engine).
#
# GIẢI TUẦN TỰ, KHÔNG NHẢY TỪNG MẪU: nhảy (`CAP_PROP_POS_MSEC`) mỗi mẫu là lùi về khung khoá rồi giải
# lại cả GOP mỗi lần — 5 lần/giây trên GOP 2 s là giải mỗi khung ~5 lần. Ở đây nhảy MỘT lần tới đầu
# đoạn, rồi `grab()` (giải, không đổi màu) từng khung và chỉ `retrieve()` khung gần mốc mẫu.

#: Nhịp lấy mẫu (mẫu/giây) — đặc tả HM-AI-22: 5 khung/s.
FPS_QUY_DAO = 5.0
#: Cạnh dài của khung đem dò khi lấy mẫu quỹ đạo — nhỏ hơn `CANH_DO` vì một đoạn có hàng trăm mẫu;
#: mặt người trong khung ngang cỡ quay cưới (IPD ≥ ~2 % bề ngang) vẫn ≥ 19 px ở 960.
CANH_DO_QUY_DAO = 960
#: Trần số mẫu một lần gọi (6 phút ở 5 mẫu/s) — đoạn dài hơn thì thưa mẫu ra, không bỏ đuôi.
TRAN_MAU = 1800
#: Phiên bản THUẬT TOÁN lấy mẫu phía engine (cách nhảy/`grab`, phép đổi hộp của `_hop_mat`). Đổi cách
#: lấy mẫu mà hằng số không đổi ⇒ TĂNG số này — định danh dưới không tự thấy được đổi mã.
THUAT_TOAN_QUY_DAO = 1

_DINH_DANH_CACHE: dict = {}


def _sha_model(model: Path) -> str | None:
    """sha256 của file model, nhớ theo (cỡ, mtime) — `/health` hỏi mỗi 30 s, chỉ tốn một `stat`."""
    try:
        st = model.stat()
    except OSError:
        return None
    khoa = (str(model), st.st_size, st.st_mtime_ns)
    if _DINH_DANH_CACHE.get("khoa") != khoa:
        import hashlib
        _DINH_DANH_CACHE["khoa"] = khoa
        _DINH_DANH_CACHE["sha"] = hashlib.sha256(model.read_bytes()).hexdigest()
    return _DINH_DANH_CACHE["sha"]


def dinh_danh_quy_dao() -> dict | None:
    """
    ĐỊNH DANH TẤT ĐỊNH CỦA BỘ DÒ QUỸ ĐẠO (R06/F4b) — `{id, ...thành phần}` hoặc `None` khi máy không dò
    được (thiếu model/mediapipe: khi ấy `/mat-quy-dao` cũng không chạy).

    Hai lượt `quy_dao_mat` trên cùng đoạn nguồn cho cùng mẫu KHI VÀ CHỈ KHI mọi thứ ở đây đứng yên: phiên
    bản mediapipe/opencv (bộ giải + bộ dò), sha256 của model `face_landmarker.task`, hằng lấy mẫu
    (`CANH_DO_QUY_DAO`, `FPS_QUY_DAO`, `TRAN_MAU`), trần mặt (`autocrop.SO_MAT_TOI_DA`), hai ngưỡng tin cậy,
    và `THUAT_TOAN_QUY_DAO`. App ghép thêm phiên bản quỹ đạo PHÍA APP rồi đưa vào con dấu clip của lô bám
    mặt — đổi bất kỳ vế nào ⇒ clip đã cắt thành «cũ» trong phiên. `id` = 16 hex đầu của sha256(JSON sắp
    khoá): KHÔNG chứa `|` (dấu ngăn ô của con dấu).
    """
    import hashlib
    import json
    from importlib import metadata

    from . import autocrop, landmarks

    sha = _sha_model(landmarks.MODEL)
    if sha is None:
        return None
    try:
        mp_ver = metadata.version("mediapipe")
    except metadata.PackageNotFoundError:
        return None
    phan = {
        "thuatToan": THUAT_TOAN_QUY_DAO,
        "mediapipe": mp_ver,
        "opencv": cv2.__version__,
        "model": sha,
        "canhDo": CANH_DO_QUY_DAO,
        "fps": FPS_QUY_DAO,
        "tranMau": TRAN_MAU,
        "soMat": autocrop.SO_MAT_TOI_DA,
        "nguong": [landmarks.NGUONG_DO_MAT, landmarks.NGUONG_CO_MAT],
    }
    phan["id"] = hashlib.sha256(json.dumps(phan, sort_keys=True).encode()).hexdigest()[:16]
    return phan


def _hop_mat(khung: np.ndarray, canh: int) -> list[dict]:
    """Hộp mặt 0..1 trên một khung BGR — cùng phép của `do_mat` (một chỗ viết cách đổi toạ độ)."""
    from . import autocrop, landmarks

    h, w = khung.shape[:2]
    k = min(1.0, canh / max(h, w))
    nho = cv2.resize(khung, (max(1, round(w * k)), max(1, round(h * k))), interpolation=cv2.INTER_AREA) if k < 1 else khung
    nh, nw = nho.shape[:2]
    mat = []
    for f in landmarks.detect(nho, max_faces=autocrop.SO_MAT_TOI_DA):
        x0, y0 = float(f.oval[:, 0].min()), float(f.oval[:, 1].min())
        x1, y1 = float(f.oval[:, 0].max()), float(f.oval[:, 1].max())
        mat.append({
            "box": [round(max(0.0, x0 / nw), 5), round(max(0.0, y0 / nh), 5),
                    round(min(1.0, x1 / nw), 5), round(min(1.0, y1 / nh), 5)],
            "ipd": round(float(f.ipd) / nw, 5),
        })
    return mat


def quy_dao_mat(path: str | Path, bat_dau: float, ket_thuc: float, fps: float = FPS_QUY_DAO) -> dict:
    """
    `{width, height, fps, mau: [{t, faces: [{box, ipd}]}]}` — mẫu đều `fps`/giây trên đoạn nguồn
    [bat_dau, ket_thuc]; `t` tính TỪ `bat_dau` (giây nguồn của clip — cùng đồng hồ mắt `crop` đọc sau
    `setpts=PTS-STARTPTS`). Khung không giải được giữa chừng ⇒ dừng, trả phần đã có (đuôi file cụt).

    `FileNotFoundError` khi không có file; `RuntimeError` khi không mở được hay không đọc được khung nào.
    """
    p = Path(str(path))
    if not p.is_file():
        raise FileNotFoundError(f"Không tìm thấy file: {p}")
    bat_dau = max(0.0, float(bat_dau))
    ket_thuc = max(bat_dau, float(ket_thuc))
    fps = min(30.0, max(0.5, float(fps)))
    buoc = max(1.0 / fps, (ket_thuc - bat_dau) / TRAN_MAU)
    cap = cv2.VideoCapture(str(p))
    try:
        if not cap.isOpened():
            raise RuntimeError(f"Không mở được video: {p.name}")
        w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        nhip = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        nua_khung = 0.5 / nhip if nhip > 0 else 0.02
        if bat_dau > 0:
            cap.set(cv2.CAP_PROP_POS_MSEC, bat_dau * 1000.0)
        mau: list[dict] = []
        moc = 0.0
        while moc <= (ket_thuc - bat_dau) + 1e-6:
            if not cap.grab():
                break
            gio = float(cap.get(cv2.CAP_PROP_POS_MSEC)) / 1000.0 - bat_dau
            if gio + nua_khung < moc:
                continue
            ok, khung = cap.retrieve()
            if not ok or khung is None:
                break
            if not w or not h:
                h, w = khung.shape[:2]
            mau.append({"t": round(max(0.0, gio), 4), "faces": _hop_mat(khung, CANH_DO_QUY_DAO)})
            # Mốc kế tiếp tính từ MỐC (không từ giờ khung) ⇒ lưới đều, không trôi theo nhịp nguồn.
            while moc <= gio + nua_khung:
                moc += buoc
        if not mau:
            raise RuntimeError(f"Không đọc được khung nào của {p.name} trong đoạn {bat_dau:.2f}–{ket_thuc:.2f} s")
        return {"width": int(w), "height": int(h), "fps": round(1.0 / buoc, 4), "mau": mau}
    finally:
        cap.release()
