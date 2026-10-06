"""
MẶT NẠ NGƯỜI THEO VIDEO — chuỗi PNG xám cho mặt nạ clip «Người» của Fast Cut (HM-AI-27).

Fast Cut có năm hình mặt nạ clip, cả năm là HÌNH HỌC đứng yên. Hình thứ sáu «Người» đi theo người
trong khung: module này đọc một đoạn nguồn ở `FPS` khung/giây, chạy model selfie SẴN CÓ của engine
(`segment.segment` — MediaPipe selfie multiclass, Apache-2.0, 16 371 837 B, không tải gì thêm), lấy
«người» = mọi lớp trừ NỀN, làm mượt theo thời gian rồi ghi mỗi mẫu một PNG xám. Khung xem và file
ra đọc CÙNG chuỗi PNG ấy (`app/src/cut/core/matNaNguoi.ts` — một phép đổi giờ nguồn ↔ số khung).

Kiến trúc «job theo đoạn liền, mỗi lúc một việc, 10 khung/s» học từ repo Concat (AGPL — học kiến
trúc, KHÔNG chép mã): crate vision của nó cho ba model chung một giao diện, host chạy job cắt nền theo
đoạn, nhịp mặt nạ 10/s. Ở SKY chỉ có MỘT model (selfie) và nó đã sống trong engine Python, nên
«giao diện chung» là chính `segment.segment` — không đẻ lớp bọc thứ hai.

═════════════════════════════════════════════════════════════════════════════════════════════════
HỢP ĐỒNG GIỜ — mẫu k ỨNG VỚI giây nguồn `batDau + k/FPS`, CAI QUẢN nửa khoảng hai bên
═════════════════════════════════════════════════════════════════════════════════════════════════
Mẫu k lấy khung video GẦN NHẤT với `t_k = batDau + k/FPS` (khung đầu tiên có dấu giờ ≥ t_k − nửa
khung — cùng phép chọn của `mat_khung.quy_dao_mat`), và cai quản giây nguồn [t_k − ½/FPS, t_k + ½/FPS).
Giữ-gần-nhất thay vì giữ-trước: sai lệch giờ tối đa 50 ms thay vì 100 ms ở 10/s. App đổi giây nguồn
ra số mẫu bằng `round((giây − batDau)·FPS)` — cả khung xem lẫn `setpts` của đường xuất.

═════════════════════════════════════════════════════════════════════════════════════════════════
BỘ NHỚ ĐỆM TRÊN ĐĨA — thư mục theo KHOÁ, `chuoi.json` ghi CUỐI là dấu «xong»
═════════════════════════════════════════════════════════════════════════════════════════════════
Khoá = sha1(đường tuyệt đối · cỡ · mtime_ns · đoạn · FPS · khổ · PHIEN_BAN · cách làm mượt · cỡ model).
Đổi file nguồn (ghi đè), đổi đoạn, đổi thuật toán ⇒ khoá khác ⇒ thư mục khác — không bao giờ trả chuỗi
của tấm CŨ. Thư mục nằm ở `<config>/mat-na-nguoi` (service cấp — GHI ĐƯỢC ở bản cài) và KHÔNG tự xoá
khi thoát: dự án trỏ vào nó, cùng lẽ MP4 clip ảnh ở `<config>/anh-clip`. Tính lỡ dở (app tắt, huỷ) để
lại thư mục KHÔNG có `chuoi.json` ⇒ lượt sau coi là chưa có, xoá PNG cũ rồi tính lại. Manifest ghi qua
`ghi_ben` (cửa ghi bền duy nhất của engine) — không có lời đổi tên nào khác.

═════════════════════════════════════════════════════════════════════════════════════════════════
LÀM MƯỢT THEO THỜI GIAN — chọn bằng đo
═════════════════════════════════════════════════════════════════════════════════════════════════
Model ảnh tĩnh chạy từng khung ⇒ viền nhấp nháy. Ba ứng viên đo trên clip thật: EMA α 0,5 (có TRỄ khi
người di chuyển), trung vị 3 khung CĂN GIỮA, trung bình (1,2,1)/4 căn giữa. Xem `LAM_MUOT` để biết số đo
và lý do chọn. Căn giữa ⇒ trễ một mẫu lúc TÍNH (đọc trước một khung), không trễ trên hình.
"""
from __future__ import annotations

import hashlib
import json
import shutil
import time
from contextlib import closing
from pathlib import Path
from typing import Callable, Iterator

import cv2
import numpy as np

from . import segment
from .ghi_ben import ghi_ben

#: Đổi thuật toán (làm mượt, kéo giãn, khổ) ⇒ tăng số ⇒ khoá mới ⇒ chuỗi cũ không bị dùng nhầm.
PHIEN_BAN = 1
#: Nhịp mẫu — 10/s như Concat. Đủ cho người đi/quay trong phim cưới; nhanh hơn thì giá tính tăng tỉ lệ.
FPS = 10.0
#: Cạnh dài của PNG = khổ làm việc CỐ ĐỊNH của segmenter (`segment.WORK_LONG_EDGE`, 512): model bóp
#: về 256² bên trong, ghi to hơn không thêm thông tin; đường xuất phóng lên bằng `scale`.
CANH_RA = segment.WORK_LONG_EDGE
#: Trần độ dài một đoạn (giây) — 10 phút ⇒ 6 001 PNG. Hơn thế là gõ nhầm, không phải một clip cưới.
TRAN_GIAY = 600.0
#: Cách làm mượt đang dùng — xem khối cuối docstring module + `_LamMuot`.
#:   · "tv3"  — trung vị 3 khung căn giữa.
#:   · "ema"  — trung bình trượt mũ α 0,5 (chỉ để đo; có trễ).
#:   · "khong" — không làm mượt (đối chứng dương của gate).
LAM_MUOT = "tv3"
#: Tên file trong thư mục chuỗi — app dựng lại đường theo CÙNG khuôn (`TEN_KHUNG` bên `core/matNaNguoi.ts`).
TEN_KHUNG = "m_{:06d}.png"
#: Cùng khuôn ở dạng ffmpeg/app (`%06d`) — manifest trả ĐƯỜNG KHUÔN tuyệt đối dựng bằng `pathlib` (dấu tách
#: đúng hệ), app chỉ thay `%06d` chứ không tự nối đường.
MAU_KHUNG = "m_%06d.png"
TEN_MANIFEST = "chuoi.json"


def khoa(path: str | Path, bat_dau: float, ket_thuc: float, lam_muot: str = LAM_MUOT) -> str:
    """Khoá bộ nhớ đệm của một đoạn — xem khối «BỘ NHỚ ĐỆM» đầu file. `FileNotFoundError` khi thiếu file."""
    p = Path(str(path)).resolve()
    st = p.stat()
    model = segment.MODEL.stat().st_size if segment.MODEL.exists() else 0
    tho = json.dumps([str(p), st.st_size, st.st_mtime_ns, round(float(bat_dau), 3), round(float(ket_thuc), 3),
                      FPS, CANH_RA, PHIEN_BAN, lam_muot, model], ensure_ascii=False)
    return hashlib.sha1(tho.encode("utf-8")).hexdigest()[:20]


def doc_manifest(thu_muc: Path) -> dict | None:
    """Manifest của một chuỗi ĐÃ XONG, hay `None` (chưa có / dở / hỏng / thiếu khung)."""
    try:
        m = json.loads((thu_muc / TEN_MANIFEST).read_text("utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(m, dict) or m.get("v") != PHIEN_BAN or not isinstance(m.get("n"), int) or m["n"] < 1:
        return None
    # Kiểm khung CUỐI còn trên đĩa — ai đó dọn tay nửa thư mục thì tính lại chứ không trả chuỗi thủng.
    if not (thu_muc / TEN_KHUNG.format(m["n"] - 1)).is_file():
        return None
    m["dir"] = str(thu_muc)
    m["mau"] = str(thu_muc / MAU_KHUNG)
    return m


def xac_suat_nguoi(bgr: np.ndarray) -> np.ndarray | None:
    """
    Alpha «người» 0..1 (float32) ở khổ làm việc của segmenter, hay `None` khi model không chạy được.

    Người = TỔNG năm lớp không phải nền (tóc · da thân · da mặt · vải · vật cầm) — hậu nghiệm softmax
    cộng lại đúng bằng 1 − nền, và đi qua CHÍNH `segment.segment` (một đường suy luận, một khoá, cùng sổ
    nhả model của HM-AI-13). Kéo giãn bằng `segment._stretch` — phép đối xứng quanh 0,5 mà Retouch đã
    đo cho mặt nạ da: điểm quyết định của model không xê dịch, nền mờ nhạt bị nuốt.
    """
    f = segment.segment(bgr)
    if f is None:
        return None
    p = f.face + f.body + f.hair
    if f.clothes is not None:
        p = p + f.clothes
    if f.others is not None:
        p = p + f.others
    return segment._stretch(np.clip(p, 0.0, 1.0))


class _LamMuot:
    """
    Làm mượt theo thời gian dạng DÒNG: `day(a)` nhận mẫu mới, trả các mẫu đã sẵn sàng (căn giữa ⇒ trễ
    một mẫu); `het()` xả mẫu cuối. Mẫu đầu/cuối của đoạn dùng biên LẶP (trung vị của [a0, a0, a1]).
    """

    def __init__(self, kieu: str) -> None:
        self.kieu = kieu
        self._truoc: np.ndarray | None = None
        self._giua: np.ndarray | None = None
        self._ema: np.ndarray | None = None

    def day(self, a: np.ndarray) -> list[np.ndarray]:
        if self.kieu == "khong":
            return [a]
        if self.kieu == "ema":
            self._ema = a if self._ema is None else (0.5 * a + 0.5 * self._ema).astype(np.float32)
            return [self._ema]
        # tv3 — căn giữa: ra mẫu GIỮA khi đã có mẫu sau.
        if self._giua is None:
            self._giua = a
            self._truoc = a
            return []
        ra = np.median(np.stack([self._truoc, self._giua, a]), axis=0).astype(np.float32)
        self._truoc, self._giua = self._giua, a
        return [ra]

    def het(self) -> list[np.ndarray]:
        if self.kieu != "tv3" or self._giua is None:
            return []
        ra = np.median(np.stack([self._truoc, self._giua, self._giua]), axis=0).astype(np.float32)
        self._giua = None
        return [ra]


def _ghi_khung(thu_muc: Path, k: int, a: np.ndarray) -> None:
    """Một mẫu → PNG xám 8-bit (255 = người). Ghi thẳng: PNG là dữ liệu TÍNH LẠI ĐƯỢC, dấu «xong» là manifest."""
    ok, buf = cv2.imencode(".png", np.clip(a * 255.0 + 0.5, 0, 255).astype(np.uint8),
                           [cv2.IMWRITE_PNG_COMPRESSION, 3])
    if not ok:
        raise RuntimeError("Không mã hoá được PNG mặt nạ")
    (thu_muc / TEN_KHUNG.format(k)).write_bytes(buf.tobytes())


def so_mau_doan(bat_dau: float, ket_thuc: float) -> int:
    """Số mốc của lưới `FPS` trên [bat_dau, ket_thuc] — hai đầu đều là mốc."""
    return int(np.floor((ket_thuc - bat_dau) * FPS + 1e-6)) + 1


def luoi_khung(p: Path, bat_dau: float, ket_thuc: float,
               huy: Callable[[], bool] | None = None) -> Iterator[tuple[int, np.ndarray, bool]]:
    """
    MỌI mốc k của lưới `FPS` trên đoạn, kèm khung video GẦN NHẤT (khung đầu tiên có dấu giờ ≥ mốc − nửa
    khung — phép chọn của `mat_khung.quy_dao_mat`). `moi` = khung này chưa được trả cho mốc trước: nguồn
    thưa hơn `FPS` (ảnh tĩnh làm clip, video 4–8 khung/s) cho MỘT khung phủ NHIỀU mốc — người gọi tính một
    lần, dùng lại. Hết khung trước khi hết lưới ⇒ dừng sớm (đuôi file cụt). `huy()` ⇒ `InterruptedError`.
    MỘT chỗ đọc khung cho mọi loại chuỗi (người · vật — `mat_na_vat`): lưới giờ không có bản chép thứ hai.
    Người gọi bọc `contextlib.closing` để ngoại lệ giữa chừng nhả `VideoCapture` ngay, không đợi GC.
    """
    so_mau = so_mau_doan(bat_dau, ket_thuc)
    cap = cv2.VideoCapture(str(p))
    try:
        if not cap.isOpened():
            raise RuntimeError(f"Không mở được video: {p.name}")
        nhip = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        nua_khung = 0.5 / nhip if nhip > 0 else 0.02
        if bat_dau > 0:
            cap.set(cv2.CAP_PROP_POS_MSEC, bat_dau * 1000.0)
        k = 0
        while k < so_mau:
            if huy and huy():
                raise InterruptedError("đã huỷ")
            if not cap.grab():
                break
            gio = float(cap.get(cv2.CAP_PROP_POS_MSEC)) / 1000.0 - bat_dau
            if gio + nua_khung < k / FPS:
                continue
            ok, khung = cap.retrieve()
            if not ok or khung is None:
                break
            moi = True
            while k < so_mau and gio + nua_khung >= k / FPS:
                yield k, khung, moi
                moi = False
                k += 1
    finally:
        cap.release()


def tao_chuoi(path: str | Path, bat_dau: float, ket_thuc: float, goc: Path, *,
              tien_do: Callable[[int, int], None] | None = None,
              huy: Callable[[], bool] | None = None,
              lam_muot: str = LAM_MUOT) -> dict:
    """
    Tính (hoặc lấy lại) chuỗi mặt nạ người của đoạn nguồn [bat_dau, ket_thuc] của `path` dưới `goc`.

    Trả manifest `{v, key, dir, mau, fps, batDau, ketThuc, n, width, height, srcWidth, srcHeight, lamMuot,
    reused, giay}` — `width/height` là khổ PNG, `srcWidth/srcHeight` là khổ khung video ĐÃ XOAY theo
    metadata (OpenCV tự xoay như ffmpeg — đo 24/09 trên clip gắn cờ xoay 90°). `tien_do(done, total)`
    gọi sau mỗi mẫu; `huy()` trả True ⇒ dừng, ném `InterruptedError` (thư mục dở ở lại, không manifest).

    `FileNotFoundError` khi thiếu file; `ValueError` khi đoạn sai; `RuntimeError` khi không mở/đọc được
    video hay model selfie không chạy (thiếu model ⇒ nói thẳng, không ghi mặt nạ rỗng giả).
    """
    p = Path(str(path))
    if not p.is_file():
        raise FileNotFoundError(f"Không tìm thấy file: {p}")
    bat_dau = max(0.0, float(bat_dau))
    ket_thuc = float(ket_thuc)
    if not ket_thuc > bat_dau:
        raise ValueError("'ketThuc' phải lớn hơn 'batDau'")
    if ket_thuc - bat_dau > TRAN_GIAY:
        raise ValueError(f"một đoạn tối đa {TRAN_GIAY:.0f} giây, nhận {ket_thuc - bat_dau:.1f}")
    key = khoa(p, bat_dau, ket_thuc, lam_muot)
    thu_muc = Path(goc) / key
    co_san = doc_manifest(thu_muc)
    if co_san is not None:
        co_san["reused"] = True
        if tien_do:
            tien_do(co_san["n"], co_san["n"])
        return co_san
    if not segment.is_available():
        raise RuntimeError("Thiếu model tách người (selfie_multiclass) trong engine/models")

    # Thư mục dở của lượt trước (không manifest) ⇒ xoá sạch rồi tính lại: khung cũ lẫn khung mới là
    # một chuỗi thủng mà không ai biết.
    if thu_muc.exists():
        shutil.rmtree(thu_muc, ignore_errors=True)
    thu_muc.mkdir(parents=True, exist_ok=True)

    t0 = time.perf_counter()
    so_mau = so_mau_doan(bat_dau, ket_thuc)
    muot = _LamMuot(lam_muot)
    ra_k = 0
    kho: tuple[int, int] | None = None
    src: tuple[int, int] | None = None

    def xa(ds: list[np.ndarray]) -> None:
        nonlocal ra_k
        for a in ds:
            _ghi_khung(thu_muc, ra_k, a)
            ra_k += 1
            if tien_do:
                tien_do(ra_k, so_mau)

    a: np.ndarray | None = None
    with closing(luoi_khung(p, bat_dau, ket_thuc, huy)) as luoi:
        for _k, khung, moi in luoi:
            if moi:
                if src is None:
                    src = (int(khung.shape[1]), int(khung.shape[0]))
                a = xac_suat_nguoi(khung)
                if a is None:
                    raise RuntimeError("Model tách người không chạy được trên khung này")
                kho = (int(a.shape[1]), int(a.shape[0]))
            # Một khung video có thể phủ NHIỀU mốc (nguồn < 10 khung/s, ảnh tĩnh làm clip): dùng lại nó
            # cho mọi mốc nó phủ — số mẫu luôn khớp lưới, không mẫu nào bị nhảy.
            xa(muot.day(a))
        xa(muot.het())
    if ra_k == 0 or kho is None or src is None:
        shutil.rmtree(thu_muc, ignore_errors=True)
        raise RuntimeError(f"Không đọc được khung nào của {p.name} trong đoạn {bat_dau:.2f}–{ket_thuc:.2f} s")
    man = {"v": PHIEN_BAN, "key": key, "fps": FPS, "batDau": round(bat_dau, 4), "ketThuc": round(ket_thuc, 4),
           "n": ra_k, "width": kho[0], "height": kho[1], "srcWidth": src[0], "srcHeight": src[1],
           "lamMuot": lam_muot, "giay": round(time.perf_counter() - t0, 3)}
    ghi_ben(thu_muc / TEN_MANIFEST, json.dumps(man, ensure_ascii=False).encode("utf-8"))
    man["dir"] = str(thu_muc)
    man["mau"] = str(thu_muc / MAU_KHUNG)
    man["reused"] = False
    return man
