"""
TAB AI · «THAY VÙNG TÔ» Ở KHỔ GỐC — sinh trên vùng cắt quanh mặt nạ, ghép về khổ gốc (HM-AI-09, nợ N30).

===================================================================================================
VÌ SAO CÓ FILE NÀY
===================================================================================================
Đường cũ (`app/src/lib/sdcpp/imageInput.ts`) thu CẢ ẢNH 45 MP về ≤ 1024 cạnh dài, cho `sd-cli`
sinh ở khổ ấy, rồi ghép alpha bằng vòng lặp JS **ở chính khổ ấy**. File ra vì thế ≤ 1024 px: xoá được một
người lạ nhưng không giao khách được. Đường này đổi ba chỗ:

  1. **Cắt hộp quanh mặt nạ** ở khổ GỐC (`hop_quanh_mat_na`: bbox nét × 1,5, tối thiểu 512 px, chứa
     trọn vành 16 px), thu hộp về ≤ 1024 cho `sd-cli`. Hộp nhỏ hơn cả ảnh nhiều lần ⇒ mật độ điểm ảnh
     vùng sinh cao hơn đúng bằng ngần ấy lần.
  2. **Ghép ngược ở ENGINE, về khổ gốc** (`ghep_hop`): làm mềm mặt nạ theo khoảng cách, tinh chỉnh bám mép
     bằng guided filter lấy ẢNH GỐC làm dẫn đường, trừ lệch màu VAE đo ở vành ngoài mặt nạ (trung vị).
  3. **Ngoài mặt nạ = byte gốc.** Không phải «gần bằng»: chỉ ghi vào chỗ alpha > 0 (`dich[ghi] = …`), còn
     lại là mảng gốc không đụng tới. Gate `check:ai:ghep` đo max|Δ| = 0.

Mọi việc hàng chục triệu điểm ảnh làm Ở ĐÂY, không ở webview (§C-26 of `docs/BAY-RETOUCH.md`).

===================================================================================================
HAI KHỔ, MỘT QUY TẮC: PHÂN TÍCH Ở KHỔ LÀM VIỆC, CHỈ ÁP Ở KHỔ GỐC
===================================================================================================
Mặt nạ mà `sd-cli` nhìn thấy là mặt nạ ở KHỔ LÀM VIỆC (≤ 1024), do app vẽ bằng ĐÚNG hàm của đường cũ
(`imageInputMask`) — một bộ vẽ nét, không đẻ bộ thứ hai. Nên mọi phân tích (khoảng cách, hệ số guided,
vành màu) chạy ở khổ ấy, rẻ (≤ 1 MP). Khổ gốc chỉ nhận ba thứ đã phóng lên bằng `cv2.remap` theo DẢI
HÀNG: ảnh sinh (Lanczos), hệ số guided `A`, `B` (tuyến tính), mặt nạ (tuyến tính). Alpha khổ gốc
`= A·I + B` với `I` là ảnh gốc khổ gốc — đúng dạng «fast guided filter» (He & Sun 2015): chi tiết mép đến
từ ảnh dẫn đường khổ gốc dù hệ số tính ở khổ nhỏ.

Nguồn NGUYÊN TẮC (không chép mã): Compositor (MIT) — kết quả AI là MẶT NẠ không phá pixel; lọc bản nhỏ
rồi phóng; nâng mặt nạ thô bám mép ảnh gốc (`Compositor/Compositor/Document/GuidedMatte.swift:97-117`).
Compositor phóng MẶT NẠ đã lọc; ở đây phóng HỆ SỐ rồi áp lên ảnh dẫn đường khổ gốc, nên mép bám chi tiết
khổ gốc chứ không bám bản thu nhỏ. «Chỉ sinh trong hộp quanh mặt nạ» là hiểu biết chung.

RAM: dải `DAI_HANG` hàng một lượt, nên đỉnh phụ thuộc bề NGANG hộp chứ không phụ thuộc diện tích hộp. Đo
24/09 trên route `/ai/ghep` thật, khung 44,8 MP nạp từ PNG ở tiến trình con: RSS bước ghép +33…+204 MB trên
đỉnh lúc nạp (trung vị +60); phần chắc chắn là một bản sao khung 134 MB + một dải 256 hàng.
"""
from __future__ import annotations

import itertools
import math
import os
import re
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from . import core

#: Hộp = bbox nét × hệ số này (quanh tâm bbox). 1,5 là con số của đặc tả HM-AI-09: đủ ngữ cảnh để model
#: không sinh lạc đề, vẫn nhỏ hơn cả ảnh nhiều lần.
HE_SO_HOP = 1.5
#: Cạnh tối thiểu của hộp ở khổ GỐC. Dưới 512 là hộp chỉ còn đúng cái vật cần xoá, model mất ngữ cảnh.
HOP_TOI_THIEU = 512
#: Vành quanh mặt nạ (px khổ gốc) phải nằm TRỌN trong hộp — chỗ đặt vành khớp màu và phép đo ΔE vành.
VANH_BAO_VE = 16
#: Dải ngoài mặt nạ dùng để đo LỆCH MÀU VAE — tính bằng px KHỔ LÀM VIỆC (thang của `sd-cli`), không phải
#: khổ gốc. Đặc tả gợi ý 8–16 px khổ gốc; đo 24/09 trên 10 ca 44,8 MP (`bench/do_ai_ghep.py`) bác nó: `sd-cli`
#: vẽ LOANG ra ngoài mặt nạ hàng chục px khổ làm việc (ΔE00 trung vị giữa ảnh sinh và ảnh vào, ca B: 12,0 sát
#: mép → 6,5 ở 12–16 px → 2,9 ở 40–80 px; cả 10 ca: 1,8–16,6 sát mép → 0,9–4,8 ở 24–48 px), nên vành gần là
#: NỘI DUNG MỚI chứ không phải lệch màu. Từ 24 px trở ra (≥ 3 ô latent 8 px) mới còn chủ yếu là lệch màu VAE.
VANH_MAU_LAM_VIEC = (24.0, 48.0)
#: Tối thiểu số điểm vành để tin một trung vị. Ít hơn (hộp quá sát mép ảnh) ⇒ không khớp màu.
VANH_TOI_THIEU = 64
#: Bề rộng dốc làm mềm tính bằng px KHỔ LÀM VIỆC — cùng thang với chỗ `sd-cli` chuyển từ sinh sang giữ.
LAM_MEM_LAM_VIEC = 3.0
#: Guided filter ở khổ làm việc: bán kính (px khổ làm việc) và eps trên thang xám 0..1.
GUIDED_R = 2
GUIDED_EPS = 1e-3
#: Số hàng mỗi dải khi áp ở khổ gốc. 256 hàng × 8192 cột ⇒ mỗi mảng float32 phụ ~8 MB.
DAI_HANG = 256
#: Hậu tố tên file sinh. `sky-ai-` là tiền tố mà `sdcpp.rs::doc_png_tu_san` (Giữ) và `aive.rs::clear_in`
#: (dọn lúc thoát) đều nhận — file này sống đúng trong vòng đời của một tấm ảnh sinh sẵn có.
TIEN_TO = "sky-ai-"
_TEN_SAN = re.compile(r"^retouch-ai-\d+$")
_SEQ = itertools.count()


class LoiGhep(ValueError):
    """Lỗi do ĐẦU VÀO (nét rỗng, kế hoạch lệch, đường dẫn ngoài sân) — route trả 400, không phải 500."""


# ─────────────────────────────────────────────────────────────────────────────────────────────────
# HỘP QUANH MẶT NẠ
# ─────────────────────────────────────────────────────────────────────────────────────────────────

def bbox_net(strokes: Any, W: int, H: int) -> "tuple[float, float, float, float] | None":
    """
    Hộp bao các nét TÔ (không tính nét tẩy) ở px khổ gốc, đã kẹp trong ảnh. `None` = không có nét nào.

    Cùng hợp đồng nét với `imageInputMask` bên app (điểm chuẩn hoá 0..1 theo khung, bán kính theo
    CẠNH DÀI, `enabled === false` bỏ qua, một điểm không hữu hạn là bỏ cả nét) — nên hộp luôn chứa mọi
    điểm ảnh mà bộ vẽ bên ấy tô. Bộ vẽ tô tới `r + 0,5` px, ở đây cộng 1 px cho chắc.
    """
    if not isinstance(strokes, list):
        return None
    L = float(max(W, H))
    x0 = y0 = math.inf
    x1 = y1 = -math.inf
    for s in strokes:
        if not isinstance(s, dict) or s.get("enabled") is False or s.get("erase"):
            continue
        pts = s.get("points")
        if not isinstance(pts, list) or len(pts) < 2 or len(pts) % 2:
            continue
        try:
            vals = [float(v) for v in pts]
            r = float(s.get("radius"))
        except (TypeError, ValueError):
            continue
        if not all(map(math.isfinite, vals)) or not math.isfinite(r) or r <= 0:
            continue
        rp = max(0.5, r * L) + 1.0
        xs, ys = vals[0::2], vals[1::2]
        x0 = min(x0, min(xs) * W - rp)
        x1 = max(x1, max(xs) * W + rp)
        y0 = min(y0, min(ys) * H - rp)
        y1 = max(y1, max(ys) * H + rp)
    if not math.isfinite(x0):
        return None
    x0, x1 = max(0.0, x0), min(float(W), x1)
    y0, y1 = max(0.0, y0), min(float(H), y1)
    if x1 <= x0 or y1 <= y0:
        return None
    return x0, y0, x1, y1


def _mot_truc(a0: float, a1: float, N: int) -> tuple[int, int]:
    """Một trục của hộp: bề rộng rồi vị trí, kẹp trong `[0, N]`."""
    n = a1 - a0
    # +2: sau khi làm tròn tâm, mép hộp vẫn cách mép bbox ≥ VANH_BAO_VE (lệch làm tròn ≤ 0,5 mỗi bên).
    w = min(N, int(math.ceil(max(n * HE_SO_HOP, n + 2 * VANH_BAO_VE + 2, HOP_TOI_THIEU))))
    x = int(math.floor((a0 + a1) / 2 - w / 2 + 0.5))
    return max(0, min(N - w, x)), w


def hop_quanh_mat_na(strokes: Any, W: int, H: int) -> tuple[int, int, int, int]:
    """
    `(x, y, w, h)` px khổ gốc: bbox nét × `HE_SO_HOP`, tối thiểu `HOP_TOI_THIEU`, kẹp trong ảnh, và luôn
    chứa trọn vành `VANH_BAO_VE` quanh bbox (trừ phần vành rơi ra ngoài ảnh — phần ấy không tồn tại).
    """
    bb = bbox_net(strokes, W, H)
    if bb is None:
        # Cùng câu với app (`imageInputMask`) ⇒ cùng một khoá dịch, không đẻ khoá thứ hai.
        raise LoiGhep("Paint a region first.")
    x, w = _mot_truc(bb[0], bb[2], W)
    y, h = _mot_truc(bb[1], bb[3], H)
    return x, y, w, h


def kho_lam_viec(w: int, h: int, edge: int) -> tuple[int, int]:
    """Khổ ảnh (không đệm) gửi cho `sd-cli`: giữ tỉ lệ, cạnh dài ≤ `edge`, không phóng hộp nhỏ lên."""
    s = min(1.0, edge / float(max(w, h)))
    return max(1, int(math.floor(w * s + 0.5))), max(1, int(math.floor(h * s + 0.5)))


# ─────────────────────────────────────────────────────────────────────────────────────────────────
# GHÉP
# ─────────────────────────────────────────────────────────────────────────────────────────────────

def _he_so_guided(p: np.ndarray, I: np.ndarray, r: int, eps: float) -> tuple[np.ndarray, np.ndarray]:
    """
    Hệ số ĐÃ LẤY TRUNG BÌNH `(Ā, B̄)` của guided filter (He et al. 2010) — `q = Ā·I + B̄`.

    Cùng công thức với `core.guided` (cùng box filter `BORDER_REPLICATE`); khác ở chỗ trả HỆ SỐ thay vì
    `q`, để phóng hệ số lên khổ gốc rồi mới nhân với ảnh dẫn đường khổ gốc (He & Sun 2015). Không sửa
    `core.guided`: nó nằm trên đường xuất của mọi ảnh, và một tham số mới ở đó là một rủi ro trùng bit.
    """
    k = (2 * r + 1, 2 * r + 1)
    box = lambda a: cv2.boxFilter(a, -1, k, borderType=cv2.BORDER_REPLICATE)  # noqa: E731
    mean_I, mean_p = box(I), box(p)
    cov = box(I * p) - mean_I * mean_p
    var = box(I * I) - mean_I * mean_I
    a = cov / (var + eps)
    b = mean_p - a * mean_I
    return box(a), box(b)


def _ban_do(n_dich: int, n_nguon: int, lech: float) -> np.ndarray:
    """Toạ độ nguồn cho từng toạ độ đích — đúng quy ước tâm-điểm-ảnh của `cv2.resize`."""
    return ((np.arange(n_dich, dtype=np.float32) + 0.5) * (n_nguon / n_dich) - 0.5 + lech).astype(np.float32)


def _kiem_ke_hoach(plan: Any, canvas: tuple[int, int]) -> tuple[int, int, int, int]:
    """Kế hoạch khung làm việc của app (`ImageInputPlan`) phải khớp tấm ảnh `sd-cli` trả về."""
    try:
        W, H = int(plan["width"]), int(plan["height"])
        px, py = int(plan["x"]), int(plan["y"])
        iw, ih = int(plan["imageWidth"]), int(plan["imageHeight"])
    except (TypeError, KeyError, ValueError) as exc:
        raise LoiGhep(f"plan không hợp lệ: {exc}") from exc
    if (H, W) != canvas:
        raise LoiGhep(f"ảnh sinh {canvas[1]}×{canvas[0]} khác khung đã hứa {W}×{H}")
    if iw < 1 or ih < 1 or px < 0 or py < 0 or px + iw > W or py + ih > H:
        raise LoiGhep("vùng ảnh trong khung làm việc nằm ngoài khung")
    return px, py, iw, ih


def ghep_hop(goc: np.ndarray, sinh_canvas: np.ndarray, mat_na_canvas: np.ndarray, plan: Any, *,
             lam_mem: bool = True, khop_mau: bool = True) -> tuple[np.ndarray, dict[str, Any]]:
    """
    Ghép ảnh sinh (khổ làm việc, có đệm) vào HỘP gốc (khổ gốc). Trả `(hộp mới u8, số liệu)`.

    `goc` u8 BGR `(h, w, 3)` — hộp cắt từ khung đã dựng ở khổ gốc. `sinh_canvas` u8 BGR và
    `mat_na_canvas` u8 xám cùng khổ khung làm việc `(plan.height, plan.width)`. Điểm ảnh có mặt nạ
    phóng lên = 0 giữ NGUYÊN byte gốc.

    `lam_mem=False` là ĐỐI CHỨNG DƯƠNG của phép đo vành: alpha = mặt nạ cứng (≥ 0,5), không dốc, không
    guided. `khop_mau=False` tắt riêng bước trừ lệch màu VAE (vành `VANH_MAU_LAM_VIEC`, trung vị).
    """
    if goc.ndim != 3 or goc.shape[2] != 3 or goc.dtype != np.uint8:
        raise LoiGhep("hộp gốc phải là u8 BGR")
    if sinh_canvas.shape[:2] != mat_na_canvas.shape[:2]:
        raise LoiGhep("ảnh sinh và mặt nạ khác khổ")
    h, w = goc.shape[:2]
    px, py, iw, ih = _kiem_ke_hoach(plan, sinh_canvas.shape[:2])

    # ── Phân tích ở KHỔ LÀM VIỆC ─────────────────────────────────────────────────────────────────
    m = mat_na_canvas[py:py + ih, px:px + iw].astype(np.float32) / 255.0
    sinh_nho = sinh_canvas[py:py + ih, px:px + iw]
    goc_nho = goc if (iw, ih) == (w, h) else cv2.resize(goc, (iw, ih), interpolation=cv2.INTER_AREA)
    s = max(w / iw, h / ih)
    trong = (m >= 0.5).astype(np.uint8)
    if lam_mem:
        doc = np.clip(cv2.distanceTransform(trong, cv2.DIST_L2, 5) / LAM_MEM_LAM_VIEC, 0, 1).astype(np.float32)
        I_nho = cv2.cvtColor(goc_nho, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
        A, B = _he_so_guided(doc, I_nho, GUIDED_R, GUIDED_EPS)
    else:
        A, B = np.zeros_like(m), trong.astype(np.float32)

    delta = np.zeros(3, np.float32)
    # Mặt phẳng lệch màu không gian `(c0, cx, cy)` trên toạ độ chuẩn hoá [-1, 1] cho 3 kênh Lab (N30):
    # nền phông chuyển sáng trái→phải hoặc trên→dưới có thể bị VAE lệch màu khác nhau ở hai mép hộp.
    # Khi vành đủ rộng, hồi quy bình phương tối thiểu bị kẹp chặt theo độ lệch trung vị; vùng biên hẹp
    # rơi về hằng số `delta` trung vị an toàn.
    plane_xy = np.zeros((2, 3), np.float32)
    n_vanh = 0
    if khop_mau:
        # Khoảng cách (px khổ làm việc) từ mỗi điểm NGOÀI mặt nạ tới điểm có mặt nạ gần nhất.
        d_ngoai = cv2.distanceTransform((m <= 0).astype(np.uint8), cv2.DIST_L2, 5)
        vanh = (d_ngoai >= VANH_MAU_LAM_VIEC[0]) & (d_ngoai <= VANH_MAU_LAM_VIEC[1])
        n_vanh = int(vanh.sum())
        if n_vanh < VANH_TOI_THIEU:
            # N30: hộp sát mép ảnh hoặc vùng tô lớn (Extend/Replace lớn) có thể thiếu điểm ở dải 24..48 px;
            # nới dần vào trong (vẫn NGOÀI mặt nạ) để không rơi về delta = 0 gây đường nối màu rõ rệt.
            for r_min in (8.0, 2.0):
                vanh_du_phong = (d_ngoai >= r_min) & (d_ngoai <= VANH_MAU_LAM_VIEC[1])
                if int(vanh_du_phong.sum()) >= VANH_TOI_THIEU:
                    vanh = vanh_du_phong
                    n_vanh = int(vanh.sum())
                    break
        if n_vanh >= VANH_TOI_THIEU:
            # TRUNG VỊ của hiệu TỪNG ĐIỂM, không phải hiệu hai trung bình: sợi tóc mảnh ảnh gốc có mà VAE làm
            # nhoè kéo trung bình sai cả DẤU (ca A 24/09: trung bình −1,9 L — làm tối vùng sinh — trong khi
            # trung vị +1,8 L đúng chiều phông).
            hieu = (cv2.cvtColor(goc_nho.astype(np.float32) / 255.0, cv2.COLOR_BGR2Lab)[vanh]
                    - cv2.cvtColor(sinh_nho.astype(np.float32) / 255.0, cv2.COLOR_BGR2Lab)[vanh])
            delta = np.median(hieu, axis=0).astype(np.float32)
            # Khớp thêm độ dốc tuyến tính nhẹ (còn dư sau trừ trung vị) bằng điểm inlier (trong ±2.5 MAD)
            # để xoá lệch màu hai phía của phông chuyển sáng mà vẫn chống nhiễu tóc/loang.
            if n_vanh >= 256 and iw >= 64 and ih >= 64:
                vy, vx = np.nonzero(vanh)
                nx_v = (vx.astype(np.float32) / max(1.0, float(iw - 1))) * 2.0 - 1.0
                ny_v = (vy.astype(np.float32) / max(1.0, float(ih - 1))) * 2.0 - 1.0
                if float(nx_v.std()) > 0.25 and float(ny_v.std()) > 0.25:
                    res = hieu - delta[None, :]
                    mad = np.median(np.abs(res), axis=0) + 1e-4
                    inlier = np.all(np.abs(res) <= 2.5 * mad[None, :], axis=1)
                    if int(inlier.sum()) >= 128:
                        A_mat = np.stack([np.ones(int(inlier.sum()), np.float32), nx_v[inlier], ny_v[inlier]], axis=1)
                        try:
                            coef, *_ = np.linalg.lstsq(A_mat, res[inlier], rcond=None)
                            # Kẹp độ dốc tối đa ±6 đơn vị Lab toàn hộp để không ngoại suy quá tay vào trong mặt nạ.
                            slope = np.clip(coef[1:3].astype(np.float32), -6.0, 6.0)
                            if float(np.max(np.abs(slope))) >= 0.35:
                                plane_xy = slope
                        except np.linalg.LinAlgError:
                            pass

    # ── Áp ở KHỔ GỐC, theo dải hàng, chỉ trong hộp bao phần có mặt nạ ────────────────────────────
    out = goc.copy()
    ys, xs = np.nonzero(m > 0)
    so_diem = 0
    if len(xs):
        # Hộp bao phần có mặt nạ ở khổ làm việc, nới 2 px (nội suy tuyến tính loang đúng 1 px) rồi quy ra
        # khổ gốc. Ngoài hộp này mặt nạ phóng lên chắc chắn = 0 ⇒ không có gì để làm.
        c0 = max(0, int(math.floor((xs.min() - 2) * w / iw)))
        c1 = min(w, int(math.ceil((xs.max() + 3) * w / iw)))
        r0 = max(0, int(math.floor((ys.min() - 2) * h / ih)))
        r1 = min(h, int(math.ceil((ys.max() + 3) * h / ih)))
        mx_vung = _ban_do(w, iw, 0.0)[c0:c1]
        my_all = _ban_do(h, ih, 0.0)
        co_mau = bool(np.any(delta != 0) or np.any(plane_xy != 0))
        co_doc = bool(np.any(plane_xy != 0))
        for y0 in range(r0, r1, DAI_HANG):
            y1 = min(r1, y0 + DAI_HANG)
            my = my_all[y0:y1]
            MX = np.repeat(mx_vung[None, :], y1 - y0, axis=0)
            MY = np.repeat(my[:, None], c1 - c0, axis=1)
            m_s = cv2.remap(m, MX, MY, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            co = m_s > 0
            if not co.any():
                continue
            g_s = goc[y0:y1, c0:c1]
            if lam_mem:
                I_s = cv2.cvtColor(g_s, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
                a_s = cv2.remap(A, MX, MY, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
                b_s = cv2.remap(B, MX, MY, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
                alpha = np.clip(a_s * I_s + b_s, 0.0, 1.0)
            else:
                alpha = (m_s >= 0.5).astype(np.float32)
            alpha[~co] = 0.0
            ghi = alpha > 0
            if not ghi.any():
                continue
            sinh_s = cv2.remap(sinh_canvas, MX + np.float32(px), MY + np.float32(py), cv2.INTER_LANCZOS4,
                               borderMode=cv2.BORDER_REFLECT_101).astype(np.float32) / 255.0
            if co_mau:
                lab = cv2.cvtColor(sinh_s, cv2.COLOR_BGR2Lab)
                lab += delta
                if co_doc:
                    nx_s = (mx_vung / max(1.0, float(iw - 1))) * 2.0 - 1.0
                    ny_s = (my / max(1.0, float(ih - 1))) * 2.0 - 1.0
                    lab += nx_s[None, :, None] * plane_xy[0][None, None, :]
                    lab += ny_s[:, None, None] * plane_xy[1][None, None, :]
                sinh_s = cv2.cvtColor(lab, cv2.COLOR_Lab2BGR)
            g_f = g_s.astype(np.float32) / 255.0
            tron = g_f + (sinh_s - g_f) * alpha[..., None]
            tron_u8 = np.clip(np.floor(tron * 255.0 + 0.5), 0, 255).astype(np.uint8)
            dich = out[y0:y1, c0:c1]
            dich[ghi] = tron_u8[ghi]
            so_diem += int(ghi.sum())
    return out, {
        "deltaLab": [round(float(v), 3) for v in delta],
        "vanhMau": n_vanh,
        "diemGhi": so_diem,
        "tiLe": round(float(s), 4),
    }


def ghep_ve_kho_goc(frame: np.ndarray, hop: Any, sinh_canvas: np.ndarray, mat_na_canvas: np.ndarray,
                    plan: Any, **kw: Any) -> tuple[np.ndarray, dict[str, Any]]:
    """Ghép vào BẢN SAO của khung khổ gốc — `frame` (ô đệm của `tile_frame`) không bao giờ bị sửa."""
    x, y, w, h = _doc_hop(hop, frame.shape[1], frame.shape[0])
    out_hop, so = ghep_hop(frame[y:y + h, x:x + w], sinh_canvas, mat_na_canvas, plan, **kw)
    out = frame.copy()
    out[y:y + h, x:x + w] = out_hop
    return out, so


def _doc_hop(hop: Any, W: int, H: int) -> tuple[int, int, int, int]:
    try:
        x, y, w, h = (int(hop[k]) for k in ("x", "y", "w", "h"))
    except (TypeError, KeyError, ValueError) as exc:
        raise LoiGhep(f"hộp không hợp lệ: {exc}") from exc
    if w < 1 or h < 1 or x < 0 or y < 0 or x + w > W or y + h > H:
        raise LoiGhep(f"hộp {x},{y} {w}×{h} nằm ngoài khung {W}×{H}")
    return x, y, w, h


# ─────────────────────────────────────────────────────────────────────────────────────────────────
# ĐƯỜNG DẪN — engine chỉ đọc/ghi trong SÂN TẠM của tab AI
# ─────────────────────────────────────────────────────────────────────────────────────────────────

def duong_san(p: Any) -> Path:
    """
    Một file tạm của tab AI: nằm trong thư mục `retouch-ai-<pid>` (sân `aive.rs::san_tam`), tên bắt đầu
    `sky-ai-`, đuôi `.png`, có thật. Route nhận chuỗi từ webview — không có cửa này thì `/ai/ghep` là một
    đường đọc file tuỳ ý và, tệ hơn, một đường GHI vào thư mục tuỳ ý (file ra đặt cạnh file vào).
    """
    if not isinstance(p, str) or not p:
        raise LoiGhep("thiếu đường dẫn ảnh tạm")
    try:
        that = Path(p).resolve(strict=True)
    except (OSError, RuntimeError) as exc:
        raise LoiGhep("ảnh tạm không còn trên đĩa") from exc
    if (not that.is_file() or not that.name.startswith(TIEN_TO) or that.suffix.lower() != ".png"
            or not _TEN_SAN.match(that.parent.name)):
        raise LoiGhep("ảnh tạm nằm ngoài sân tạm của tab AI")
    return that


def ghi_png(img: np.ndarray, san: Path) -> Path:
    """
    Ghi PNG vào sân, NGUYÊN TỬ: ghi `….dang-ghi.png` rồi `os.replace`. Cả hai tên mang tiền tố `sky-ai-`
    và đuôi `.png`, nên một lượt chết giữa chừng vẫn bị `aive::clear_in` dọn lúc thoát app.
    PNG nén mức 1 (cùng lẽ `render_tile`): file ra phải giữ trùng bit ngoài mặt nạ — một codec mất mát
    là phá đúng lời hứa ấy.
    """
    ten = f"{TIEN_TO}ghep-{os.getpid()}-{next(_SEQ)}"
    dich = san / f"{ten}.png"
    tam = san / f"{ten}.dang-ghi.png"
    try:
        if not core.imwrite(str(tam), img, [cv2.IMWRITE_PNG_COMPRESSION, 1]):
            raise OSError("core.imwrite trả False")
        os.replace(tam, dich)
    except BaseException:
        try:
            tam.unlink()
        except OSError:
            pass
        raise
    return dich
