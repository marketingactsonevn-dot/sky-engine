"""
MẶT NẠ BÁM VẬT QUA CÁC KHUNG — SAM 2.1 nhắc từ khung trước (HM-AI-15 ≡ HM-FC-29).

Dành cho vật KHÔNG phải người (bó hoa, xe cưới, hộp phấn…): người dựng chấm vài điểm (dương/âm) lên MỘT
khung của clip; engine lan mặt nạ ra cả đoạn ở `FPS` mẫu/giây, đi TIẾN tới cuối đoạn và LÙI về đầu đoạn từ
khung được chấm. Ra CÙNG hình chuỗi PNG của mặt nạ người (`mat_na_nguoi` — lưới giờ `luoi_khung`, manifest,
làm mượt tv3 dùng chung), nên Fast Cut xem thử/xuất y hệt hình «Người» (`app/src/cut/core/matNaNguoi.ts`).

Thuật toán học từ repo Concat (AGPL — học THUẬT TOÁN, viết lại, không chép mã; nguồn: hàm bám vật của
module cọ trong crate vision của nó): mỗi khung nhắc decoder bằng ĐIỂM LÕI của mặt nạ khung trước (pixel XA MÉP
NHẤT — «chắc chắn nhất»; Concat dùng lưới 3×3 điểm, SKY dùng MỘT điểm theo phép đo dưới), chọn phương án có IoU
với mặt nạ trước CAO NHẤT, IoU < `NGUONG_MAT` (0,25) thì coi là MẤT VẬT và dừng chiều ấy — mẫu còn lại ghi RỖNG và
manifest nói ra (`matTu`/`matDen`), app in câu «mất vật từ …». Không đoán tiếp sau khi mất: SAM 2.1 bản ONNX
của SKY là bản ẢNH (không có bộ nhớ khung của SAM 2 video), nên «tìm lại sau khi bị che» là một model khác —
nợ ghi ở docs, không giả vờ ở đây.

TÀI NGUYÊN CÓ TRẦN (số tính được, không đoán):
  · GIÁ: encoder SAM ~640–750 ms/khung trên CPU (đo `check:sam`), decoder ~15 ms ⇒ ≥ 6,4 s tính cho mỗi giây
    video ở 10 mẫu/s. Một đoạn tối đa `TRAN_GIAY` (60 s ⇒ ≲ 7 phút). Chạy trên hàng job RIÊNG (`MATNA_JOBS`,
    một luồng), nhường hàng xuất Retouch.
  · RAM: khung giữ dạng JPEG q90 cạnh dài ≤ `CANH_GIU` (≤ 601 khung), xác suất giữ uint8 ở khổ PNG, MỘT nhúng
    SAM (16 MiB) một lúc. Phiên ONNX là của `segment_anything` — sổ nhả-khi-rảnh (`nha_model`) quản.
  · ĐĨA: `<config>/mat-na-vat/<khoá>/` — thư mục chỉ được TẠO sau khi bám xong (huỷ giữa chừng không để rác);
    `don_kho` giữ kho dưới `TRAN_BYTE_KHO`/`TRAN_SO_CHUOI` theo LRU (dùng lại = chạm manifest), dọn thư mục dở
    quá `GIA_DO_S`. Chuỗi bị dọn mà dự án còn trỏ ⇒ app hỏi lại MỘT lần mỗi phiên (cùng khoá ⇒ tính lại đúng
    chuỗi ấy) — xem `store/tachNguoi.ts`.

ĐO 24/09 (fixture có đáp án: thẻ 96×72 chạy ngang 640×360 · 30 khung/s · 3 s, thanh xám chạy ngược chiều; hai
nền: ảnh thật và nền thủ tục của gate có khối màu SÁT vật; SAM 2.1 CPU; `engine/tests/test_mat_na_vat.py` giữ
các cảnh làm gate):
  · CHẶN DIỆN TÍCH (`TY_LE_DT`): không chặn thì thanh 40 px xẻ đôi vật làm mặt nạ nở dần ra nền 14 mẫu liền (IoU 0,
    không báo mất), thanh 130 px kéo 56 % mặt nạ lên CHÍNH thanh trước khi mất; chặn ⇒ báo mất, 0 % trên thanh.
  · GỢI Ý MỖI KHUNG (năm biến thể × hai nền × ba cảnh): 3×3 điểm lõi (Concat) — IoU di chuyển 0,39 nền thủ tục
    (tràn sang khối màu sát vật, mất ở mẫu 18) / 0,85 ảnh thật, 34–43 % mặt nạ trên thanh che; MỘT điểm lõi —
    0,95 / 0,94, không mất khi chỉ di chuyển, ≤ 0,2 % trên thanh, 0 mẫu bám nhầm; một điểm + 4 điểm âm 0,90 / 0,93;
    hộp bao 0,39 / 0,59 (75 % trên thanh); hộp + một điểm 0,38 / 0,89 ⇒ chọn MỘT điểm lõi (`LUOI_LOI = 1`).
  · ĐỐI CHỨNG không bám (hộp khung đầu cố định): IoU 0,20 khi vật chạy — phép đo nhìn thấy được chuyển động.

ĐO 25/09 (T6 — CHE MỘT PHẦN rồi CHE HẾT; gọi qua route thật, SAM 2.1 CPU): dải diện tích ĐỐI XỨNG [1/1,6 ; 1,6]
loại phương án ĐÚNG khi vật bị che CO nhanh và để phương án TO HƠN lọt dải. Clip thật 6 s «ngón tay xoa lòng phấn»:
ngón lấn vào nhanh hơn tham chiếu trượt kịp theo ⇒ ở 1,1 s phương án đúng còn 0,61 lần tham chiếu, bị loại; «cả hộp
phấn» (vật CHA, 1,29 lần) được nhận ⇒ mặt nạ LẶNG LẼ nhảy sang cả hộp 4,9 s, không báo mất. Clip tổng hợp có đáp án
(thẻ 112×84 chạy qua cột che 176 px, che hết 0,5 s): báo mất khi thẻ còn thấy 57 %, chiều lùi tràn 22 % mặt nạ ra
vành đĩa (IoU 0,74). Dải LỆCH [1/`TY_LE_CO` = 0,5 ; 1,6]: clip thật bám đúng lòng phấn (0 % trên ngón), mất ở 5,3 s
vì SAM trả toàn phương án vụn ở một mẫu — BÁO mất, không nhảy vật; tổng hợp bám tới khi thẻ còn thấy 43 % (IoU 0,96),
tràn ≤ 2,8 %, 0 mẫu có mặt nạ lúc che hết; bốn phép SAM thật của gate vẫn đạt. Không bỏ hẳn cận dưới: phép
`test_sam_that_bi_che_khong_bam_nham` coi mặt nạ khi vật còn thấy < 30 % là bám nhầm — cận 0,5 giữ phép ấy đạt.

KHUNG ĐẦU (`chon_khung_dau`): phương án KHÔNG VỤN phủ mọi điểm dương, không phủ điểm âm, điểm SAM cao nhất — KHÁC
luật «diện tích lớn nhất» của tab AI xoá vật: ở đó sai về phía rộng thì cọ tô bớt chữa được; ở đây chấm vào bó
hoa mà lấy «cả cô dâu» là bám sai vật cả đoạn. Một chấm vẫn mơ hồ (hoa văn trên vật hay cả vật), nên app hiện
mặt nạ khung chấm NGAY (`xem_khung_dau`, cùng nhúng/cùng luật với mẫu k0) để người dựng chấm thêm/chấm âm TRƯỚC
khi bấm bám.
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import shutil
import threading
import time
from contextlib import closing
from pathlib import Path
from typing import Callable

import cv2
import numpy as np

from . import mat_na_nguoi as mnn
from . import segment_anything as sam
from .ghi_ben import ghi_ben

#: Đổi thuật toán bám ⇒ tăng ⇒ khoá mới. 2 (25/09): dải diện tích LỆCH — co tới 1/`TY_LE_CO`, nở tới `TY_LE_DT`.
PHIEN_BAN_VAT = 2
#: IoU với mặt nạ khung trước dưới mức này ⇒ MẤT VẬT (Concat: 0,25).
NGUONG_MAT = 0.25
#: Lưới điểm lõi n×n trên hộp bao của mặt nạ trước — 1 = MỘT điểm xa mép nhất (đo ở khối «ĐO»; Concat: 3).
LUOI_LOI = 1
#: Diện tích một phương án phải nằm trong [1/TY_LE_CO, TY_LE_DT] lần diện tích THAM CHIẾU — trung bình trượt
#: hệ số `HE_SO_DT` (vật tiến/lùi dần thì tham chiếu đi theo). NỞ vọt trong 0,1 s là tràn (ra nền/vật che/vật CHA);
#: CO vọt là vật bị che — dải LỆCH: co được tới một nửa, nở không quá 1,6 (đo: khối «ĐO» đầu file, ca T6 25/09).
TY_LE_DT = 1.6
TY_LE_CO = 2.0
HE_SO_DT = 0.2
#: Cạnh dài của khung giữ trong bộ nhớ (JPEG q90) — encoder bóp về 1024² nên giữ to hơn không thêm gì.
CANH_GIU = 1024
#: Trần số điểm gợi ý của người dựng.
TRAN_DIEM = 16
#: Một đoạn tối đa (giây nguồn) — trần của GIÁ tính và RAM (xem docstring đầu file).
TRAN_GIAY = 60.0
#: Trần kho đĩa `<config>/mat-na-vat` — vượt thì dọn chuỗi dùng lâu nhất trước (LRU).
TRAN_BYTE_KHO = 1 << 30
TRAN_SO_CHUOI = 200
#: Thư mục dở (không manifest) già hơn chừng này ⇒ rác của lượt chết giữa lúc ghi.
GIA_DO_S = 3600.0


class LoiGoiY(ValueError):
    """Gợi ý/đoạn không hợp lệ — route trả 400 với chính câu này."""


def chuan_goi_y(giay, diem, nhan) -> tuple[float, list[list[float]], list[int]]:
    """Gợi ý của người dựng → dạng chuẩn (điểm 0..1 làm tròn 4 chữ số, nhãn 1/0). `LoiGoiY` khi hỏng."""
    try:
        giay = float(giay)
    except (TypeError, ValueError):
        raise LoiGoiY("'giay' phải là số") from None
    if not np.isfinite(giay):
        raise LoiGoiY("'giay' phải là số")
    if not isinstance(diem, list) or not diem or len(diem) > TRAN_DIEM:
        raise LoiGoiY(f"'diem' phải là danh sách 1–{TRAN_DIEM} điểm [x, y]")
    ra: list[list[float]] = []
    for d in diem:
        if not isinstance(d, (list, tuple)) or len(d) != 2:
            raise LoiGoiY("mỗi điểm là [x, y] chuẩn hoá 0..1")
        try:
            x, y = float(d[0]), float(d[1])
        except (TypeError, ValueError):
            raise LoiGoiY("mỗi điểm là [x, y] chuẩn hoá 0..1") from None
        if not (0.0 <= x <= 1.0 and 0.0 <= y <= 1.0):
            raise LoiGoiY("điểm phải nằm trong khung (0..1)")
        ra.append([round(x, 4), round(y, 4)])
    if nhan is None:
        nh = [1] * len(ra)
    else:
        if not isinstance(nhan, list):
            raise LoiGoiY("'nhan' phải là danh sách 1/0")
        nh = [1 if v else 0 for v in nhan]
    if len(nh) != len(ra):
        raise LoiGoiY("số nhãn khác số điểm")
    if not any(nh):
        raise LoiGoiY("cần ít nhất một điểm DƯƠNG (chấm lên vật)")
    return round(giay, 3), ra, nh


def kiem_doan(path: str | Path, bat_dau: float, ket_thuc: float, giay: float) -> tuple[Path, float, float]:
    """Kiểm SỚM đoạn + khung được chấm (route gọi TRƯỚC khi xếp hàng). Ném như `tao_chuoi_vat`."""
    p = Path(str(path))
    if not p.is_file():
        raise FileNotFoundError(f"Không tìm thấy file: {p}")
    bat_dau = max(0.0, float(bat_dau))
    ket_thuc = float(ket_thuc)
    if not ket_thuc > bat_dau:
        raise LoiGoiY("'ketThuc' phải lớn hơn 'batDau'")
    if ket_thuc - bat_dau > TRAN_GIAY:
        raise LoiGoiY(f"bám vật tối đa {TRAN_GIAY:.0f} giây một đoạn, nhận {ket_thuc - bat_dau:.1f}")
    nua = 0.5 / mnn.FPS
    if not (bat_dau - nua <= giay <= ket_thuc + nua):
        raise LoiGoiY("khung được chấm nằm ngoài đoạn của clip — chấm lại trên clip")
    return p, bat_dau, ket_thuc


def khoa_vat(p: Path, bat_dau: float, ket_thuc: float, giay: float, diem: list, nhan: list) -> str:
    """Khoá = khoá đoạn của `mat_na_nguoi` (nguồn · đoạn · lưới · khổ) + gợi ý + phiên bản bám + model."""
    tho = json.dumps([mnn.khoa(p, bat_dau, ket_thuc, "vat"), round(giay, 3), diem, nhan, PHIEN_BAN_VAT,
                      NGUONG_MAT, LUOI_LOI, TY_LE_DT, TY_LE_CO, HE_SO_DT, DT_TOI_THIEU, sam.TEN_ENCODER],
                     ensure_ascii=False)
    return hashlib.sha1(tho.encode("utf-8")).hexdigest()[:20]


def diem_loi(mat: np.ndarray, n: int = LUOI_LOI) -> list[list[float]]:
    """
    Điểm LÕI của một mặt nạ nhị phân (lưới bất kỳ): hộp bao chia n×n ô, mỗi ô có vật lấy pixel XA MÉP NHẤT
    (biến đổi khoảng cách) — chỗ «chắc chắn nhất» của vật trong ô ấy. Toạ độ chuẩn hoá 0..1 (tâm pixel).
    """
    ys, xs = np.nonzero(mat)
    if ys.size == 0:
        return []
    h, w = mat.shape[:2]
    dist = cv2.distanceTransform(mat.astype(np.uint8), cv2.DIST_L2, 3)
    y0, y1, x0, x1 = int(ys.min()), int(ys.max()) + 1, int(xs.min()), int(xs.max()) + 1
    ra: list[list[float]] = []
    for i in range(n):
        for j in range(n):
            a0 = y0 + (y1 - y0) * i // n
            a1 = max(a0 + 1, y0 + (y1 - y0) * (i + 1) // n)
            b0 = x0 + (x1 - x0) * j // n
            b1 = max(b0 + 1, x0 + (x1 - x0) * (j + 1) // n)
            o = dist[a0:a1, b0:b1]
            if o.size == 0 or float(o.max()) <= 0.0:
                continue
            yy, xx = np.unravel_index(int(np.argmax(o)), o.shape)
            ra.append([(b0 + xx + 0.5) / w, (a0 + yy + 0.5) / h])
    return ra


def iou(a: np.ndarray, b: np.ndarray) -> float:
    hop = np.logical_or(a, b).sum()
    return float(np.logical_and(a, b).sum() / hop) if hop else 0.0


def _jpeg(bgr: np.ndarray) -> bytes:
    h, w = bgr.shape[:2]
    s = min(1.0, CANH_GIU / max(h, w))
    if s < 1.0:
        bgr = cv2.resize(bgr, (max(1, round(w * s)), max(1, round(h * s))), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, 90])
    if not ok:
        raise RuntimeError("Không mã hoá được khung vào bộ nhớ")
    return buf.tobytes()


def _kho_png(src: tuple[int, int]) -> tuple[int, int]:
    """Khổ PNG `(w, h)`: cạnh dài `mnn.CANH_RA`, cạnh ngắn lượng tử 8 — cùng phép `segment._fit_long_edge`."""
    s = mnn.CANH_RA / max(src)
    q = 8
    ngan = max(q, int(round(min(src) * s / q)) * q)
    return (mnn.CANH_RA, ngan) if src[0] >= src[1] else (ngan, mnn.CANH_RA)


def doc_manifest(thu_muc: Path) -> dict | None:
    """Manifest của một chuỗi vật ĐÃ XONG (hay `None`) — cửa đọc của `mat_na_nguoi` cộng dấu `loai`."""
    m = mnn.doc_manifest(thu_muc)
    return m if m is not None and m.get("loai") == "vat" else None


def _cham(thu_muc: Path) -> None:
    """Dùng lại = chạm manifest — mốc LRU của `don_kho`."""
    try:
        os.utime(thu_muc / mnn.TEN_MANIFEST)
    except OSError:
        pass


def _co_thu_muc(d: Path) -> int:
    try:
        return sum(f.stat().st_size for f in d.iterdir() if f.is_file())
    except OSError:
        return 0


def don_kho(goc: Path, giu: str | None = None, *, tran_byte: int = TRAN_BYTE_KHO,
            tran_so: int = TRAN_SO_CHUOI, gia_do_s: float = GIA_DO_S) -> list[str]:
    """
    Giữ kho `goc` dưới trần: xoá thư mục DỞ (không manifest) già hơn `gia_do_s`, rồi xoá chuỗi xong dùng LÂU
    NHẤT tới khi ≤ `tran_byte` và ≤ `tran_so`. Không bao giờ xoá `giu` (chuỗi vừa trả). Trả khoá đã xoá.
    """
    goc = Path(goc)
    if not goc.is_dir():
        return []
    bay_gio = time.time()
    xong: list[tuple[float, int, Path]] = []
    da_xoa: list[str] = []
    for d in goc.iterdir():
        if not d.is_dir() or d.name == giu:
            continue
        man = d / mnn.TEN_MANIFEST
        try:
            moc = man.stat().st_mtime
        except OSError:
            try:
                gia = bay_gio - d.stat().st_mtime
            except OSError:
                continue
            if gia > gia_do_s:
                shutil.rmtree(d, ignore_errors=True)
                da_xoa.append(d.name)
            continue
        xong.append((moc, _co_thu_muc(d), d))
    tong = sum(c for _, c, _ in xong) + (_co_thu_muc(goc / giu) if giu else 0)
    so = len(xong) + (1 if giu and (goc / giu).is_dir() else 0)
    for _moc, co, d in sorted(xong, key=lambda x: x[0]):
        if tong <= tran_byte and so <= tran_so:
            break
        shutil.rmtree(d, ignore_errors=True)
        da_xoa.append(d.name)
        tong -= co
        so -= 1
    return da_xoa


#: Phương án nhỏ hơn chừng này (tỉ lệ lưới 256²) là vụn — decoder hay trả một phương án «điểm cao, diện tích 0».
DT_TOI_THIEU = 0.0005


def chon_khung_dau(diem_sam: np.ndarray, logit: np.ndarray, diem: list, nhan: list) -> int | None:
    """
    Phương án của KHUNG ĐƯỢC CHẤM: trong những phương án KHÔNG VỤN phủ MỌI điểm dương và không phủ điểm âm nào,
    lấy điểm SAM cao nhất; không phương án nào thoả thì lấy phương án phủ đúng nhiều điểm nhất (hoà ⇒ điểm SAM).
    Tất cả vụn ⇒ `None` (không thấy vật ở chỗ chấm — bám không bắt đầu được).

    Đo 24/09 (fixture của gate): argmax điểm SAM trần chọn phương án 0,818 điểm mà DIỆN TÍCH 0 — cả chuỗi rỗng.
    Một chấm rơi đúng hoa văn nhỏ TRÊN vật thì SAM hay chọn hoa văn (0,133) thay vì cả vật (0,003) — mơ hồ vốn
    có của một chấm; vì vậy app hiện mặt nạ khung chấm NGAY (`xem_khung_dau`) để người dựng chấm thêm.
    """
    m = logit > 0.0
    h, w = m.shape[1:]
    dt = m.reshape(m.shape[0], -1).mean(axis=1)

    def phu(i: int, d: list) -> bool:
        return bool(m[i, min(h - 1, int(d[1] * h)), min(w - 1, int(d[0] * w))])

    ung = [i for i in range(m.shape[0]) if dt[i] >= DT_TOI_THIEU]
    if not ung:
        return None
    dung = [i for i in ung if all(phu(i, d) == bool(l) for d, l in zip(diem, nhan))]
    if dung:
        return max(dung, key=lambda i: float(diem_sam[i]))
    return max(ung, key=lambda i: (sum(1 if phu(i, d) == bool(l) else 0 for d, l in zip(diem, nhan)),
                                   float(diem_sam[i])))


# MỘT nhúng dùng chung giữa «xem khung chấm» và lượt bám (16 MiB) — khoá = sha1 của CHÍNH byte JPEG vào encoder,
# nên xem trước và khung đầu của job là CÙNG nhúng, cùng mặt nạ (không lệch vì hai lần giải mã/nén khác nhau).
_NHO_NHUNG: dict[str, tuple] = {}
_KHOA_NHUNG = threading.Lock()


def _nhung_jpeg(jpeg: bytes) -> tuple[tuple, bool]:
    """Nhúng SAM của một khung JPEG `(nhúng, có_sẵn)` — giữ đúng MỘT mục."""
    k = hashlib.sha1(jpeg).hexdigest()
    with _KHOA_NHUNG:
        co = _NHO_NHUNG.get(k)
    if co is not None:
        return co, True
    nh = sam.nhung_anh(cv2.imdecode(np.frombuffer(jpeg, np.uint8), cv2.IMREAD_COLOR))
    with _KHOA_NHUNG:
        _NHO_NHUNG.clear()
        _NHO_NHUNG[k] = nh
    return nh, False


def xoa_nho() -> int:
    """Nút «Dọn RAM» (`POST /cache/drop`): thả nhúng đang giữ, trả số byte đã thả."""
    with _KHOA_NHUNG:
        n = len(_NHO_NHUNG)
        _NHO_NHUNG.clear()
    return n * sam.BYTE_MOT_NHO


def moc_luoi(bat_dau: float, giay: float) -> int:
    """
    Chỉ số mốc lưới gần `giay` — làm tròn NỬA LÊN (+1e-6) như `Math.round` của app (`giayLuoiVat`, `chiSoMau`), KHÔNG
    phải `round()` kiểu ngân hàng của Python: 2,5 mẫu phải là mẫu 3 ở cả hai đầu.
    """
    return int(math.floor((giay - bat_dau) * mnn.FPS + 0.5 + 1e-6))


def giay_luoi(bat_dau: float, giay: float) -> float:
    """Giây của MỐC lưới gần `giay` — khung mà lượt bám sẽ nhắc (mẫu k0). Xem trước phải nhìn đúng khung ấy."""
    return bat_dau + moc_luoi(bat_dau, giay) / mnn.FPS


def xem_khung_dau(path: str | Path, bat_dau: float, giay: float, diem, nhan=None) -> dict:
    """
    Mặt nạ của KHUNG ĐƯỢC CHẤM — chạy NGAY (encoder ~0,7 s lần đầu mỗi khung, ~15 ms những lần chấm sau trên cùng
    khung), để người dựng thấy mình đã chọn đúng vật trước khi bấm bám (vài phút). Cùng khung, cùng JPEG, cùng
    nhúng, cùng luật chọn với mẫu k0 của `tao_chuoi_vat` ⇒ thấy gì bám nấy.

    Trả `{png, w, h, dienTich, diemSam, chon, tuNho, ms}` — `png` là byte PNG RGBA (trắng, alpha = vật) ở khổ
    chuỗi. `ThieuTrongSo` khi chưa có trọng số; `LoiGoiY`/`FileNotFoundError` như `tao_chuoi_vat`.
    """
    giay, diem, nhan = chuan_goi_y(giay, diem, nhan)
    p = Path(str(path))
    if not p.is_file():
        raise FileNotFoundError(f"Không tìm thấy file: {p}")
    if not sam.co_model():
        raise sam._thieu()
    t = max(0.0, giay_luoi(max(0.0, float(bat_dau)), giay))
    t0 = time.perf_counter()
    bgr = None
    with closing(mnn.luoi_khung(p, t, t)) as luoi:
        for _k, khung, _moi in luoi:
            bgr = khung
            break
    if bgr is None:
        raise RuntimeError(f"Không đọc được khung ở {t:.2f} s của {p.name}")
    nh, tu_nho = _nhung_jpeg(_jpeg(bgr))
    diem_sam, logit = sam.giai_ma(nh, diem, nhan)
    chon = chon_khung_dau(diem_sam, logit, diem, nhan)
    kho = _kho_png((int(bgr.shape[1]), int(bgr.shape[0])))
    a = np.zeros((kho[1], kho[0]), np.uint8)
    if chon is not None:
        xs = 1.0 / (1.0 + np.exp(-np.clip(logit[chon].astype(np.float32), -30, 30)))
        a = np.clip(cv2.resize(xs, kho, interpolation=cv2.INTER_LINEAR) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    rgba = np.dstack([np.full_like(a, 255)] * 3 + [a])
    ok, buf = cv2.imencode(".png", rgba, [cv2.IMWRITE_PNG_COMPRESSION, 3])
    if not ok:
        raise RuntimeError("Không mã hoá được PNG mặt nạ")
    return {"png": buf.tobytes(), "w": kho[0], "h": kho[1], "giay": round(t, 4),
            "dienTich": round(float((a >= 128).mean()), 5),
            "diemSam": None if chon is None else round(float(diem_sam[chon]), 4), "chon": chon,
            "tuNho": tu_nho, "ms": round((time.perf_counter() - t0) * 1000.0, 1)}


def tao_chuoi_vat(path: str | Path, bat_dau: float, ket_thuc: float, goc: Path, giay: float, diem, nhan=None, *,
                  tien_do: Callable[[int, int], None] | None = None,
                  huy: Callable[[], bool] | None = None,
                  nguong_mat: float = NGUONG_MAT, bam: bool = True) -> dict:
    """
    Tính (hoặc lấy lại) chuỗi mặt nạ VẬT cho đoạn [bat_dau, ket_thuc] của `path`, gợi ý là các điểm `diem`
    (0..1, nhãn `nhan` 1 = vật · 0 = không phải vật) trên khung ở giây nguồn `giay`.

    Manifest như `mat_na_nguoi.tao_chuoi` cộng: `loai: "vat"`, `k0` (mẫu được chấm), `matTu` (mẫu đầu tiên
    MẤT VẬT khi đi tiến, `null` nếu bám tới cuối), `matDen` (mẫu cuối cùng mất vật khi đi lùi, `null` nếu bám
    tới đầu) — mẫu mất vật ghi mặt nạ RỖNG. `bam=False` là ĐỐI CHỨNG của gate: mọi khung dùng lại hộp bao của
    khung đầu làm gợi ý cố định (không bám) — IoU phải tụt khi vật di chuyển; khoá riêng, không lẫn chuỗi thật.

    `sam.ThieuTrongSo` (một `RuntimeError`) khi chưa có trọng số SAM 2.1; `huy()` ⇒ `InterruptedError` và
    KHÔNG để gì trên đĩa; còn lại ném như `mat_na_nguoi.tao_chuoi` (`LoiGoiY` là một `ValueError`).
    """
    giay, diem, nhan = chuan_goi_y(giay, diem, nhan)
    p, bat_dau, ket_thuc = kiem_doan(path, bat_dau, ket_thuc, giay)
    key = khoa_vat(p, bat_dau, ket_thuc, giay, diem, nhan)
    if not bam:
        key = hashlib.sha1(f"{key}|khong-bam".encode()).hexdigest()[:20]
    goc = Path(goc)
    thu_muc = goc / key
    co_san = doc_manifest(thu_muc)
    if co_san is not None:
        _cham(thu_muc)
        co_san["reused"] = True
        if tien_do:
            tien_do(co_san["n"], co_san["n"])
        return co_san
    if not sam.co_model():
        raise sam._thieu()

    t0 = time.perf_counter()
    # 1 · ĐỌC hết lưới vào bộ nhớ (JPEG) — khung trùng (nguồn thưa) giữ MỘT bản, mốc trỏ vào chỉ số khung.
    khung: list[bytes] = []
    moc: list[int] = []
    src: tuple[int, int] | None = None
    du_kien = 2 * mnn.so_mau_doan(bat_dau, ket_thuc)
    with closing(mnn.luoi_khung(p, bat_dau, ket_thuc, huy)) as luoi:
        for _k, bgr, moi in luoi:
            if moi:
                if src is None:
                    src = (int(bgr.shape[1]), int(bgr.shape[0]))
                khung.append(_jpeg(bgr))
            moc.append(len(khung) - 1)
            if tien_do:
                tien_do(len(moc), du_kien)
    n = len(moc)
    if n == 0 or src is None:
        raise RuntimeError(f"Không đọc được khung nào của {p.name} trong đoạn {bat_dau:.2f}–{ket_thuc:.2f} s")
    kho = _kho_png(src)
    k0 = min(n - 1, max(0, moc_luoi(bat_dau, giay)))
    tong = 2 * n                                  # nửa đầu: đọc (đã xong) · nửa sau: bám
    if tien_do:
        tien_do(n, tong)

    # Xác suất giữ uint8 ở khổ PNG (≤ 147 KiB/mẫu thay vì 576 KiB float) — trung vị 3 giao hoán với lượng tử
    # đơn điệu, nên PNG ra như tính trên float.
    xac_suat: list[np.ndarray | None] = [None] * n
    xong = 0

    def nhung_cua(k: int) -> tuple:
        # MỘT nhúng một lúc (đi tuần tự, không quay lại); khung đầu trùng xem trước ⇒ lấy lại, không chạy encoder.
        return _nhung_jpeg(khung[moc[k]])[0]

    def ghi(k: int, logit: np.ndarray | None) -> None:
        nonlocal xong
        if logit is None:
            xac_suat[k] = np.zeros((kho[1], kho[0]), np.uint8)
        else:
            xs = 1.0 / (1.0 + np.exp(-np.clip(logit.astype(np.float32), -30, 30)))
            xs = cv2.resize(xs, kho, interpolation=cv2.INTER_LINEAR)
            xac_suat[k] = np.clip(xs * 255.0 + 0.5, 0, 255).astype(np.uint8)
        xong += 1
        if tien_do:
            tien_do(n + xong, tong)

    # 2 · KHUNG ĐƯỢC CHẤM: `chon_khung_dau` (xem docstring module) — nhúng lấy lại từ lượt xem trước nếu trùng.
    if huy and huy():
        raise InterruptedError("đã huỷ")
    diem_sam, logit = sam.giai_ma(nhung_cua(k0), diem, nhan)
    chon0 = chon_khung_dau(diem_sam, logit, diem, nhan)
    if chon0 is None:
        raise RuntimeError("Không thấy vật nào ở chỗ đã chấm — chấm lại lên vật hoặc chấm thêm điểm")
    mat0 = logit[chon0] > 0.0
    ghi(k0, logit[chon0])
    ys, xs = np.nonzero(mat0)
    hop0 = (None if ys.size == 0 else
            [float(xs.min()) / mat0.shape[1], float(ys.min()) / mat0.shape[0],
             float(xs.max() + 1 - xs.min()) / mat0.shape[1], float(ys.max() + 1 - ys.min()) / mat0.shape[0]])

    def di(buoc: int) -> int | None:
        """Lan từ k0 theo `buoc` (+1 tiến · −1 lùi). Trả mẫu đầu tiên MẤT VẬT (hay `None`)."""
        truoc = mat0
        dt_moc = float(mat0.sum())
        k = k0 + buoc
        while 0 <= k < n:
            if huy and huy():
                raise InterruptedError("đã huỷ")
            if bam:
                goi = diem_loi(truoc)
                if not goi:
                    break
                _ds, lg = sam.giai_ma(nhung_cua(k), goi, [1] * len(goi))
            else:
                if hop0 is None:
                    break
                _ds, lg = sam.giai_ma(nhung_cua(k), None, None, hop0)
            ung = [iou(lg[i] > 0.0, truoc) for i in range(lg.shape[0])]
            # CHẶN DIỆN TÍCH: phương án NỞ quá `TY_LE_DT` lần so với diện tích THAM CHIẾU (trung bình trượt) là tràn
            # sang nền/vật che/vật cha, không phải vật — đo: không chặn thì vật bị thanh che xẻ đôi làm mặt nạ nở dần
            # ra nền 14 mẫu liền mà IoU từng bước vẫn ≥ ngưỡng. CO thì cho tới 1/`TY_LE_CO`: vật bị che co thật; chặn
            # co chặt (1/1,6) từng loại phương án ĐÚNG và để vật cha lọt dải (xem khối «ĐO» đầu file, ca T6).
            hop_le = list(range(lg.shape[0]))
            if bam and dt_moc > 0:
                hop_le = [j for j in hop_le if 1.0 / TY_LE_CO <= float((lg[j] > 0.0).sum()) / dt_moc <= TY_LE_DT]
            if not hop_le:
                break
            i = max(hop_le, key=lambda j: ung[j])
            if bam and ung[i] < nguong_mat:
                break
            ghi(k, lg[i])
            if bam:
                truoc = lg[i] > 0.0
                dt_moc = (1.0 - HE_SO_DT) * dt_moc + HE_SO_DT * float(truoc.sum())
            k += buoc
        mat = k if 0 <= k < n else None
        while 0 <= k < n:
            ghi(k, None)
            k += buoc
        return mat

    mat_tu = di(+1)
    mat_den = di(-1)
    khung.clear()

    # 3 · LÀM MƯỢT theo thứ tự thời gian (cùng tv3 của mặt nạ người) rồi ghi PNG. Thư mục chỉ sinh ở ĐÂY: huỷ ở
    # bước 1–2 không để gì trên đĩa; huỷ/hỏng giữa lúc ghi ⇒ xoá thư mục dở ngay.
    if thu_muc.exists():
        shutil.rmtree(thu_muc, ignore_errors=True)
    thu_muc.mkdir(parents=True, exist_ok=True)
    try:
        muot = mnn._LamMuot(mnn.LAM_MUOT)
        ra_k = 0
        for a in xac_suat:
            if huy and huy():
                raise InterruptedError("đã huỷ")
            for m in muot.day(a.astype(np.float32) / 255.0):
                mnn._ghi_khung(thu_muc, ra_k, m)
                ra_k += 1
        for m in muot.het():
            mnn._ghi_khung(thu_muc, ra_k, m)
            ra_k += 1
        man = {"v": mnn.PHIEN_BAN, "loai": "vat", "key": key, "fps": mnn.FPS, "batDau": round(bat_dau, 4),
               "ketThuc": round(ket_thuc, 4), "n": ra_k, "width": kho[0], "height": kho[1], "srcWidth": src[0],
               "srcHeight": src[1], "lamMuot": mnn.LAM_MUOT, "k0": k0, "matTu": mat_tu, "matDen": mat_den,
               "bam": bam, "giay": round(time.perf_counter() - t0, 3)}
        ghi_ben(thu_muc / mnn.TEN_MANIFEST, json.dumps(man, ensure_ascii=False).encode("utf-8"))
    except BaseException:
        shutil.rmtree(thu_muc, ignore_errors=True)
        raise
    don_kho(goc, giu=key)
    man["dir"] = str(thu_muc)
    man["mau"] = str(thu_muc / mnn.MAU_KHUNG)
    man["reused"] = False
    return man
