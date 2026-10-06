"""
GỢI Ý LỌC ẢNH (HM-AI-04 · C16) — chấm từng tấm của buổi chụp để Boss LƯỚT NHANH các tấm nên xem lại.

=================================================================================================
LUẬT CỨNG — «CHỈ GỢI Ý» (quyết định 🅥2 của Boss)
=================================================================================================
  · Máy KHÔNG BAO GIỜ tự loại/xoá/gắn cờ Giữ-Loại. Kết quả là một NHÃN riêng (`Photo.goiY` bên
    app), không chạm `cull`, không chạm một bit ảnh (hàm chỉ ĐỌC).
  · Ưu tiên BÁO NHẦM ÍT: mọi ngưỡng dưới đây chọn ở phía «thà bỏ sót còn hơn báo oan», và mỗi cờ
    mang đúng tên khả năng của nó — «mắt CÓ THỂ nhắm», «CÓ THỂ mờ» — không phải «AI chấm».

=================================================================================================
BA TÍN HIỆU
=================================================================================================
  mắt nhắm  hệ số `eyeBlinkLeft/Right` của blendshapes MediaPipe. Bộ dò RIÊNG khoá
            `(SO_MAT, blendshapes=True)` qua sổ bộ dò có khoá của HM-AI-24 — KHÔNG đụng bộ dò của
            đường render (khoá `(4, False)`), nên pixel xem/xuất không thể đổi vì mục này.
  nét       hai tín hiệu, cả hai đo trên ô mặt CHUẨN THEO IPD (`IPD_CHUAN`) cắt từ ảnh GỐC:
              · var(Laplacian) trên dải mắt–mũi (`sharpness.phuong_sai_laplace`);
              · tỉ lệ vùng nét hai thang trong hộp từng mắt (`sharpness.ti_le_vung_net`, HM-AI-28/RT-17).
  sáng      phân vị L* (Lab, 0..100) của da trong viền mặt, trừ mắt/mày/môi — và tỉ lệ da cháy
            (kênh lớn nhất ≥ 250).

«Chủ thể» = mặt có IPD ≥ `TI_LE_CHU_THE` × IPD mặt lớn nhất. Khách đứng xa sau lưng cô dâu không
quyết tấm ảnh có mắt nhắm hay mờ.

VÌ SAO CHUẨN THEO IPD: cỡ cửa 3/9 px của công thức hai thang và phương sai Laplacian đều đo «chi
tiết cỡ vài pixel». Một mặt IPD 600 px (cận mặt 45 MP) và một mặt IPD 90 px (toàn thân) có chi tiết
ở hai thang pixel khác hẳn; hạ ô mặt về cùng `IPD_CHUAN` là để một ngưỡng dùng được cho cả hai.
Không bao giờ PHÓNG TO (phóng to không tạo chi tiết — chỉ làm mọi mặt nhỏ trông mờ).

Ngưỡng: xem khối «NGƯỠNG» — mỗi con số đi kèm phép đo đã chọn ra nó.
"""

from __future__ import annotations

import os
import threading
from collections import OrderedDict
from pathlib import Path

import cv2
import numpy as np

from . import sharpness

#: Tăng khi đổi thuật toán/ngưỡng — nằm trong khoá cache VÀ trong kết quả (app biết điểm cũ).
PHIEN_BAN = 1

#: Khổ làm việc cho dò mặt + đo sáng (spec: «chạy trên thumbnail 1600 px»).
CANH_LAM_VIEC = 1600
#: Trần số mặt của bộ dò RIÊNG — cùng con số `autocrop.SO_MAT_TOI_DA` (ảnh nhóm) để dùng CHUNG
#: bộ dò `(6, …)` nếu sau này có ai xin cùng khoá; khác khoá blendshapes nên vẫn là một bộ riêng.
SO_MAT = 6
#: IPD của ô mặt khi đo nét (px). Ảnh gốc IPD lớn hơn ⇒ hạ về đây; nhỏ hơn ⇒ đo ở khổ gốc.
#: 320 ≈ khổ «xem cận mặt» (mặt ~800 px). Đo 24/09: ở 160, mờ Gauss σ = 3 px trên ảnh studio IPD
#: ~1 100 px co còn ~0,4 px — không tín hiệu nào tách được (lap p50 849 so với gốc p2 1 123); ở 320
#: thì tách (lap p50 177, vùng nét p50 0,0011 so với gốc p2 0,0091).
IPD_CHUAN = 320.0
#: Mặt IPD (ở khổ GỐC) dưới ngưỡng này thì KHÔNG chấm nét/mắt — quá ít pixel để nói gì chắc.
IPD_TOI_THIEU = 40.0
#: Mặt «chủ thể»: IPD ≥ tỉ lệ này × IPD mặt lớn nhất.
TI_LE_CHU_THE = 0.5
#: Mặt quay ngang quá góc này (độ) thì mắt xa bị che — không chấm nhắm/nét mắt cho mặt đó.
YAW_TOI_DA = 40.0

# ── NGƯỠNG (đo 24/09 trên FFHQ 240 + studio 54 — số đo đứng cạnh từng hằng) ─────────────────────
#: Mắt nhắm: max(trái, phải) ≥ ngưỡng.
NGUONG_NHAM = 0.55
#: Mờ nét: CẢ HAI tín hiệu dưới ngưỡng, trên MỌI mặt chủ thể (một mặt nét là ảnh có chủ đích).
#: Đo 24/09 (FFHQ 240 + studio 54, ô IPD 320): gốc bị cờ 1 % · 2 %; mờ σ 1,5: 92 % · 2 %; σ 3: 100 % · 30 %.
#: Studio σ 1,5 gần như không bị bắt — ở khổ xem cận mặt nó CHƯA thấy được; muốn bắt phải soi 1:1 (nợ).
NGUONG_LAP = 150.0
NGUONG_VUNG_NET = 0.002
#: Mắt có thể mờ: mắt NÉT HƠN trong hai mắt của mặt nét nhất gần như không có pixel nét nào,
#: trong khi dải mắt–mũi vẫn đủ chi tiết (không rơi vào «mờ nét»).
NGUONG_VUNG_NET_MAT = 0.0005
#: Mắt nhắm đo 24/09: gốc bị cờ 2/294 — ĐÚNG hai tấm nhắm mắt thật của corpus (FFHQ 26359 · 12594,
#: 0,81 · 0,69); tấm nháy một mắt (studio demo_train_14, 0,53) và 69 tấm «nheo» của corpus ở dưới.
#: Sai sáng: trung vị L* của da. Gốc bị cờ 5/294 (L* 16,8–27,4 — tối thật); biến thể «dark» 2/18
#: (p50 L* 39,5 — tối nhẹ, cố ý không bắt).
NGUONG_TOI = 28.0
#: Da cháy: tỉ lệ pixel da có kênh ≥ 250. Gốc: 0,28–0,45 ở 7/294 tấm; ảnh cưới high-key hay có da
#: sáng ⇒ đặt 0,30 (bỏ tấm 0,277) — báo nhầm ít hơn bắt đủ.
NGUONG_CHAY = 0.30

#: Bốn cờ — CHUỖI này là hợp đồng với app (`GoiYCo` trong `app/src/lib/types.ts`).
CO = ("mat-nham", "mo-net", "mat-mo", "toi", "chay")

# Chỉ số mốc MediaPipe (478 điểm). Mắt theo quy ước MediaPipe: "phải" = mắt phải của NGƯỜI được chụp.
_MAT_PHAI = (7, 33, 133, 144, 145, 153, 154, 155, 157, 158, 159, 160, 161, 163, 173, 246)
_MAT_TRAI = (249, 263, 362, 373, 374, 380, 381, 382, 384, 385, 386, 387, 388, 390, 398, 466)
_MONG_PHAI, _MONG_TRAI = 468, 473
_MAY = (46, 52, 53, 55, 63, 65, 66, 70, 105, 107, 276, 282, 283, 285, 293, 295, 296, 300, 334, 336)
_MUI_DUOI = 2          # chân mũi — đáy dải đo Laplacian


# ------------------------------------------------------------------------------------------------
# Dò mặt + blendshapes — bộ dò riêng, sổ bộ dò có khoá của landmarks (HM-AI-24)
# ------------------------------------------------------------------------------------------------

def _do_mat(work_bgr: np.ndarray) -> list[dict]:
    """Mặt trên ảnh làm việc: mốc (478×2 px), blink trái/phải, yaw (độ). Mặt lớn nhất trước."""
    import mediapipe as mp

    from . import landmarks

    h, w = work_bgr.shape[:2]
    det = landmarks._get_detector(SO_MAT, blendshapes=True)
    res = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,
                              data=cv2.cvtColor(work_bgr, cv2.COLOR_BGR2RGB)))
    bss = list(getattr(res, "face_blendshapes", None) or [])
    mats = list(getattr(res, "facial_transformation_matrixes", None) or [])
    out = []
    for i, lm in enumerate(res.face_landmarks or []):
        pts = np.array([[p.x * w, p.y * h] for p in lm], dtype=np.float32)
        ipd = float(np.linalg.norm(pts[_MONG_TRAI] - pts[_MONG_PHAI]))
        if ipd < 4:
            continue
        he_so = {c.category_name: float(c.score) for c in (bss[i] if i < len(bss) else [])}
        yaw = 0.0
        if i < len(mats):
            y, _, _ = landmarks._euler_from_pose(np.asarray(mats[i], dtype=np.float32))
            yaw = float(np.degrees(y)) if np.isfinite(y) else 0.0
        out.append({"pts": pts, "ipd": ipd, "yaw": yaw,
                    "nham_trai": he_so.get("eyeBlinkLeft"), "nham_phai": he_so.get("eyeBlinkRight")})
    out.sort(key=lambda f: -f["ipd"])
    return out


# ------------------------------------------------------------------------------------------------
# Đo trên một mặt
# ------------------------------------------------------------------------------------------------

def _hop(pts: np.ndarray, pad_x: float, pad_y: float, W: int, H: int) -> tuple[int, int, int, int]:
    x0, y0 = pts.min(axis=0)
    x1, y1 = pts.max(axis=0)
    return (max(0, int(np.floor(x0 - pad_x))), max(0, int(np.floor(y0 - pad_y))),
            min(W, int(np.ceil(x1 + pad_x))), min(H, int(np.ceil(y1 + pad_y))))


def _net_mat(goc: np.ndarray, pts_goc: np.ndarray, ipd_goc: float) -> dict:
    """
    Hai tín hiệu nét của MỘT mặt, đo trên ô cắt từ ảnh GỐC rồi hạ về `IPD_CHUAN`.
    Trả `lap` (dải mắt–mũi) và `vn_phai`/`vn_trai` (tỉ lệ vùng nét trong hộp từng mắt).
    """
    H, W = goc.shape[:2]
    k = min(1.0, IPD_CHUAN / ipd_goc)
    # Ô cắt: hộp hai mắt + mày + chân mũi, đệm 0,35 IPD — cắt trước khi hạ khổ để khỏi resize cả ảnh.
    vung = pts_goc[list(_MAT_PHAI + _MAT_TRAI + _MAY) + [_MUI_DUOI]]
    x0, y0, x1, y1 = _hop(vung, 0.35 * ipd_goc, 0.35 * ipd_goc, W, H)
    o = goc[y0:y1, x0:x1]
    if o.size == 0:
        return {"lap": 0.0, "vn_phai": 0.0, "vn_trai": 0.0}
    if k < 1.0:
        o = cv2.resize(o, (max(1, round(o.shape[1] * k)), max(1, round(o.shape[0] * k))),
                       interpolation=cv2.INTER_AREA)
    p = (pts_goc - np.array([x0, y0], dtype=np.float32)) * k
    ipd = ipd_goc * k
    h, w = o.shape[:2]
    # Dải mắt–mũi: từ mày tới chân mũi, bề ngang hai khoé mắt ngoài.
    dai = _hop(p[list(_MAT_PHAI + _MAT_TRAI) + [_MUI_DUOI]], 0.05 * ipd, 0.15 * ipd, w, h)
    lap = sharpness.phuong_sai_laplace(o[dai[1]:dai[3], dai[0]:dai[2]])
    vn = {}
    for ten, idx in (("vn_phai", _MAT_PHAI), ("vn_trai", _MAT_TRAI)):
        # Hộp mắt đệm 0,12 IPD ngang / 0,18 IPD dọc — đủ ôm hàng mi, chưa chạm mày.
        a = _hop(p[list(idx)], 0.12 * ipd, 0.18 * ipd, w, h)
        vn[ten] = sharpness.ti_le_vung_net(o[a[1]:a[3], a[0]:a[2]])
    return {"lap": lap, **vn}


def _sang_da(work: np.ndarray, pts: np.ndarray) -> tuple[float, float] | None:
    """(trung vị L* 0..100, tỉ lệ da cháy) trong viền mặt trừ mắt/mày/môi. None nếu vùng da quá ít."""
    from mediapipe.tasks.python import vision

    from . import landmarks

    h, w = work.shape[:2]
    C = vision.FaceLandmarksConnections
    m = np.zeros((h, w), np.uint8)
    vien = pts[landmarks._ring_from_connections(C.FACE_LANDMARKS_FACE_OVAL)]
    cv2.fillPoly(m, [np.round(vien).astype(np.int32)], 255)
    for conns in (C.FACE_LANDMARKS_LEFT_EYE, C.FACE_LANDMARKS_RIGHT_EYE,
                  C.FACE_LANDMARKS_LEFT_EYEBROW, C.FACE_LANDMARKS_RIGHT_EYEBROW,
                  C.FACE_LANDMARKS_LIPS):
        cv2.fillPoly(m, [np.round(landmarks._outline(conns, pts)).astype(np.int32)], 0)
    sel = m > 0
    if int(sel.sum()) < 64:
        return None
    da = work[sel]
    lab = cv2.cvtColor(da.reshape(-1, 1, 3).astype(np.float32) / 255.0, cv2.COLOR_BGR2Lab)
    return float(np.median(lab[:, 0, 0])), float((da.max(axis=1) >= 250).mean())


# ------------------------------------------------------------------------------------------------
# Chấm một ảnh
# ------------------------------------------------------------------------------------------------

def cham(goc: np.ndarray) -> dict:
    """
    Chấm MỘT ảnh BGR uint8 (khổ gốc). Trả `{v, mat, co, diem}` — tuần tự hoá JSON được.

      v     `PHIEN_BAN`;
      mat   số mặt dò được (mọi cỡ);
      co    danh sách cờ trong `CO` — RỖNG nghĩa là «không có gì gợi ý» (KHÔNG phải «ảnh đạt»);
      diem  số thô để soi/đặt lại ngưỡng: `nham` (max blink các mặt chủ thể), `lap`, `vungNet`,
            `vungNetMat` (của mặt nét nhất), `lSang`, `chay` (mặt lớn nhất). Vắng khoá = không đo.
    """
    if goc.dtype != np.uint8 or goc.ndim != 3:
        raise ValueError("cham() nhận BGR uint8")
    H, W = goc.shape[:2]
    k = min(1.0, CANH_LAM_VIEC / max(H, W))
    work = goc if k >= 1.0 else cv2.resize(goc, (max(1, round(W * k)), max(1, round(H * k))),
                                           interpolation=cv2.INTER_AREA)
    mats = _do_mat(work)
    kq: dict = {"v": PHIEN_BAN, "mat": len(mats), "co": [], "diem": {}}
    if not mats:
        return kq
    diem = kq["diem"]
    ipd_max = mats[0]["ipd"]
    chu_the = [f for f in mats if f["ipd"] >= TI_LE_CHU_THE * ipd_max and f["ipd"] / k >= IPD_TOI_THIEU]

    # ── Mắt nhắm ─────────────────────────────────────────────────────────────────────────────
    nham = [max(f["nham_trai"], f["nham_phai"]) for f in chu_the
            if f["nham_trai"] is not None and f["nham_phai"] is not None and abs(f["yaw"]) <= YAW_TOI_DA]
    if nham:
        diem["nham"] = round(max(nham), 4)
        if max(nham) >= NGUONG_NHAM:
            kq["co"].append("mat-nham")

    # ── Nét ─────────────────────────────────────────────────────────────────────────────────
    do_net = []
    for f in chu_the:
        if abs(f["yaw"]) > YAW_TOI_DA:
            continue
        n = _net_mat(goc, f["pts"] / k, f["ipd"] / k)
        n["vn"] = max(n["vn_phai"], n["vn_trai"])
        do_net.append(n)
    if do_net:
        # «Mặt nét nhất» theo tín hiệu hai thang — ảnh nhiều người chỉ cần MỘT chủ thể nét.
        tot = max(do_net, key=lambda n: (n["vn"], n["lap"]))
        diem["lap"] = round(max(n["lap"] for n in do_net), 2)
        diem["vungNet"] = round(max(n["vn"] for n in do_net), 4)
        diem["vungNetMat"] = round(tot["vn"], 4)
        if diem["lap"] < NGUONG_LAP and diem["vungNet"] < NGUONG_VUNG_NET:
            kq["co"].append("mo-net")
        elif diem["vungNetMat"] < NGUONG_VUNG_NET_MAT and "mat-nham" not in kq["co"]:
            # Mắt nhắm thì hộp mắt không còn lông mi/mống mắt — «mắt mờ» lúc ấy là hệ quả, không phải lỗi nét.
            kq["co"].append("mat-mo")

    # ── Sáng (mặt lớn nhất) ──────────────────────────────────────────────────────────────────
    sd = _sang_da(work, mats[0]["pts"])
    if sd is not None:
        diem["lSang"] = round(sd[0], 2)
        diem["chay"] = round(sd[1], 4)
        if sd[0] < NGUONG_TOI:
            kq["co"].append("toi")
        if sd[1] > NGUONG_CHAY:
            kq["co"].append("chay")
    return kq


# ------------------------------------------------------------------------------------------------
# Cache theo (đường, mtime, cỡ) — spec HM-AI-04 bước 3
# ------------------------------------------------------------------------------------------------

#: Trần số mục — một buổi cưới 1 500–3 000 ảnh, mỗi mục ~200 B ⇒ 8 000 mục < 2 MB.
TRAN_CACHE = 8000
_cache: "OrderedDict[tuple, dict]" = OrderedDict()
_cache_lock = threading.Lock()


def khoa_file(path: str) -> tuple[str, int, int]:
    st = os.stat(path)
    return (str(Path(path)), int(st.st_mtime_ns), int(st.st_size))


def cham_file(path: str) -> dict:
    """
    Chấm một FILE, có cache theo `(đường, mtime_ns, cỡ, PHIEN_BAN)`. Đọc qua `core.imread`
    (Unicode · HEIC · RAW · ICC → sRGB) — cùng cửa mọi route khác đọc ảnh. Ném `FileNotFoundError`
    / `ValueError` cho người gọi ghi thành «bỏ qua» — một ảnh hỏng không dừng cả lô.
    """
    from . import core

    khoa = (*khoa_file(path), PHIEN_BAN)
    with _cache_lock:
        kq = _cache.get(khoa)
        if kq is not None:
            _cache.move_to_end(khoa)
            return kq
    img = core.imread(path)
    if img is None:
        raise ValueError(f"không đọc được ảnh: {path}")
    kq = cham(img)
    with _cache_lock:
        _cache[khoa] = kq
        while len(_cache) > TRAN_CACHE:
            _cache.popitem(last=False)
    return kq
