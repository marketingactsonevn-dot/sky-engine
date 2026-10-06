"""
ĐO BIÊN MẶT NẠ — định nghĩa vận hành của «không thấy bậc thang» cho `retouch/matting.py`.

Bộ đo và bảng số nghiệm thu của `matting.refine` (01/08). Sống ở bench chứ không ở module sản xuất:
không đường render nào gọi nó, còn người hiệu chỉnh lại hằng số của `matting.py` thì cần đúng bộ đo
đã sinh ra các con số trong docstring ấy.

Chạy thử trên biên Gaussian dựng sẵn (không cần ảnh, không cần model):

    engine/.venv/bin/python engine/bench/do_bien_matte.py

Dùng trên mặt nạ thật: `from do_bien_matte import edge_report` (thêm `engine/bench` vào sys.path).
"""
from __future__ import annotations

import math

import cv2
import numpy as np

#: Số đo nghiệm thu của `matting.refine` — mốc hồi quy. Mọi con số ở đây đo bằng chính `edge_report`
#: bên dưới, trên 20 vùng cắt (4 ảnh mẫu × chân tóc / hai bên hàm / hai bên má), mask từ
#: selfie_multiclass chạy ở khổ làm việc 1024px rồi nội suy. Đổi hằng số của `matting.py` mà bảng này không đổi theo là sai.
CALIB = {
    # bề rộng biên 0.1→0.9, trung vị / nhỏ nhất
    "w10_90_px_1600": (8.0, 4.0),       # px ở khổ preview — ngưỡng "thấy bậc thang" là 3 px
    "w10_90_px_5464": (43.3, 19.4),
    "w10_90_ipd": (0.0402, 0.0415),     # theo IPD: preview, export — hai số này phải khớp nhau
    "preview_vs_export_pct": (4.2, 17.3),   # lệch trung vị, lệch xấu nhất
    "spread_9_sizes_pct": (6.9, 16.4),      # tản qua 9 độ phân giải 800→5464, trung vị / xấu nhất
    # bước nhảy alpha giữa hai pixel kề — định nghĩa trực tiếp của "bậc thang"
    "jump_1600": (0.163, 0.384),        # trung vị, lớn nhất (lớn nhất rơi đúng vào biên ảnh
    "jump_5464": (0.053, 0.115),        #  tương phản 0.61 — bám ảnh, không phải lỗi)
    "texture_injection": 0.0023,        # dao động alpha do vân da, trên biên nhân tạo qua da phẳng
    "interior_deficit": 0.0000,         # thiếu hụt so với 1.0 ở sâu trong mask
    # M1 Pro. Lấy LẦN GỌI ĐẦU vì đó mới là thứ chạy thật: mỗi ảnh chỉ qua đây một lần, bộ nhớ
    # luôn lạnh. Tốt nhất trong 3 lần liên tiếp là 22–43 / 248–338 ms, đừng lấy con số đó.
    "ms_1600": (32, 70),                # ảnh 1067×1600, IPD 182–330
    "ms_5464": (302, 515),              # ảnh 5464×8192, IPD 936–1707 — so với masks.skin hiện
                                        # tại 89–207 ms / 3278–7273 ms ở cùng hai khổ
    # để đối chiếu: đường hiện tại (nhị phân hoá rồi core.feather) trên cùng 20 vùng cắt
    "baseline_feather_ipd": (0.0201, 0.0147),      # preview, export — lệch 34.1%
    "baseline_feather_jump_1600": (0.259, 0.270),  # cứng như nhau bất kể ảnh có biên hay không
    # tổng quát hoá: 520 phép đo (4 ảnh × 5 vùng × [9 độ phân giải + 10 biến thể ảnh
    # + 7 kiểu mask đầu vào]). Không có lần nào ném lỗi.
    "general_w_ipd_p50_p95": (0.0416, 0.0486),
    "general_jump_x_w_p50_p95": (1.33, 2.13),   # biên Gaussian lý tưởng cho 1.02
    "general_interior_deficit_max": 0.0008,
}


def edge_profile(alpha: np.ndarray, ref: np.ndarray | None = None, *,
                 half: float = 12.0, step: float = 0.25, stride: int = 3,
                 max_pts: int = 4000) -> tuple[np.ndarray, np.ndarray, int] | None:
    """
    Profile biên trung bình, lấy mẫu DỌC PHÁP TUYẾN với nội suy dưới pixel.

    Vì sao không gộp theo khoảng cách (cách hiển nhiên hơn): `distanceTransform` không có mẫu
    nào trong khoảng |d| < 1, nên profile gộp theo nó luôn có một khoảng trống ngay giữa và một
    bậc nhảy giả ở đó. Đo bản mask CỨNG bằng cách ấy ra K·W² = 13 trong khi giá trị đúng là 1.8
    — tức phép đo tự sinh ra chính hiện tượng nó đi tìm.

    Cách làm: lấy đường mức 0.5 của `ref`, dựng pháp tuyến từ gradient đã làm mượt, lấy mẫu
    alpha dọc theo đó bằng `remap` song tuyến tính, rồi CĂN từng profile theo điểm cắt 0.5 của
    chính nó trước khi lấy trung bình. Không căn thì cái đo được là độ tản VỊ TRÍ của biên chứ
    không phải độ mềm của nó.

    Trả `(t, giá_trị_trung_bình, số_profile)`; `t` tính bằng pixel, dương là ra NGOÀI mask.
    """
    a = np.asarray(alpha, np.float32)
    r = a if ref is None else np.asarray(ref, np.float32)
    core = (r >= 0.5).astype(np.uint8)
    if not core.any() or core.all():
        return None
    cs, _ = cv2.findContours(core, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    pts = [c.reshape(-1, 2) for c in cs if len(c) >= 8]
    if not pts:
        return None
    pts = np.vstack(pts)[::max(1, stride)]
    if len(pts) > max_pts:
        pts = pts[np.linspace(0, len(pts) - 1, max_pts).astype(int)]
    if len(pts) < 8:
        return None

    sm = cv2.GaussianBlur(core.astype(np.float32), (0, 0), 2.0)
    gx = cv2.Sobel(sm, cv2.CV_32F, 1, 0, 3)
    gy = cv2.Sobel(sm, cv2.CV_32F, 0, 1, 3)
    n = np.sqrt(gx * gx + gy * gy) + 1e-9
    nx = (-gx / n)[pts[:, 1], pts[:, 0]]          # pháp tuyến hướng RA NGOÀI
    ny = (-gy / n)[pts[:, 1], pts[:, 0]]
    ok = np.isfinite(nx) & np.isfinite(ny) & ((nx * nx + ny * ny) > 0.25)
    pts, nx, ny = pts[ok], nx[ok], ny[ok]
    if len(pts) < 8:
        return None

    t = np.arange(-half, half + step * 0.5, step, dtype=np.float32)
    xs = pts[:, 0][:, None] + nx[:, None] * t[None, :]
    ys = pts[:, 1][:, None] + ny[:, None] * t[None, :]
    h, w = a.shape
    keep = ((xs >= 0) & (xs <= w - 1) & (ys >= 0) & (ys <= h - 1)).all(axis=1)
    if keep.sum() < 8:
        return None
    prof = cv2.remap(a, xs[keep].astype(np.float32), ys[keep].astype(np.float32),
                     cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

    aligned = []
    for v in prof:
        if v[0] - v[-1] < 0.6:                    # không phải một biên đi từ 1 xuống 0
            continue
        x0 = _cross(t, v, 0.5)
        if np.isfinite(x0):
            aligned.append(np.interp(t, t - x0, v))
    if len(aligned) < 8:
        return None
    return t, np.mean(np.asarray(aligned), axis=0), len(aligned)


def _cross(t: np.ndarray, v: np.ndarray, level: float) -> float:
    """Chỗ profile cắt `level`, nội suy tuyến tính. NaN nếu không cắt."""
    for i in range(len(v) - 1):
        if (v[i] - level) * (v[i + 1] - level) <= 0 and v[i] != v[i + 1]:
            return float(t[i] + (v[i] - level) / (v[i] - v[i + 1]) * (t[i + 1] - t[i]))
    return float("nan")


def edge_report(alpha: np.ndarray, ref: np.ndarray | None = None, *,
                ipd: float | None = None, half: float = 12.0,
                step: float = 0.25) -> dict:
    """
    Bốn con số định nghĩa "biên này có bị thấy là bậc thang không". Tiêu chí nghiệm thu, viết
    thành code để chạy lại được — kể cả trên ảnh của khách hàng, không riêng bốn ảnh mẫu.

        w10_90  bề rộng (px) để alpha đi từ 0.9 xuống 0.1. Chia cho IPD ra số bất biến độ phân
                giải; đó là con số phải KHỚP giữa preview và export. Dưới ~3 px ở độ phân giải
                đang xem thì mắt đọc ra bậc thang — đây là ngưỡng người dùng cảm nhận được.
        jump    bước nhảy lớn nhất của alpha giữa HAI PIXEL KỀ NHAU, dọc pháp tuyến. Đây là
                định nghĩa trực tiếp nhất của "bậc thang": mask cứng cho 1.0, và một chuyển
                tiếp rộng W px không thể có bước nhảy quá ~1/W. Đọc nó cùng `w10_90` là đủ để
                khẳng định, không cần tin vào đạo hàm bậc hai.
        k       max |đạo hàm bậc hai| của profile, đơn vị 1/px². Đây mới là thứ đo "gãy góc":
                một dốc thẳng rộng vẫn có hai góc nhọn ở hai đầu và mắt bắt được chúng, dù
                w10_90 của nó trông rất đẹp.
                Sai phân bậc hai lấy trên bước ĐÚNG MỘT PIXEL chứ không phải một bước lấy mẫu.
                Lấy mẫu dưới pixel đi qua nội suy song tuyến tính, mà nội suy đó là tuyến tính
                từng đoạn giữa các tâm pixel — nên nó tự cắm những nếp gấp không có thật vào
                profile, và sai phân bậc hai khuếch đại chúng lên đúng (1/step)² lần. Đo trên
                một biên Gaussian sigma=4 dựng sẵn: lấy theo bước 0.25 px ra k = 0.064, lấy theo
                bước 1 px ra 0.0151 — giá trị đúng theo giải tích là 0.242/sigma² = 0.0151.
        kw2     k·w², không thứ nguyên nên so được giữa hai độ phân giải và giữa hai khuôn mặt.
                Mốc: biên Gaussian lý tưởng cho 1.59 (= 0.242 × 2.563², tính được, và đo lại
                đúng bằng chừng đó); dốc tuyến tính cho ≈ w (luôn có góc ở hai đầu); bậc thang
                cứng cho 0.64 chỉ vì w của nó bằng 0 — nên phải đọc kw2 CÙNG w, không đọc rời.

    Mốc đo được trên 20 vùng cắt của bốn ảnh mẫu (bề rộng theo IPD, preview / export):

        mask hình học hiện tại    0.0201 / 0.0147   lệch 34.1% — xem `core.feather` ở
                                                    `needsFromOwner`
        mask segmentation thô     0.0519 / 0.0523   khớp, nhưng đặt sai chỗ và không bám ảnh
        bản tinh chỉnh ở đây      0.0402 / 0.0415   lệch 4.2% (xấu nhất 17.3%, luôn ở chân tóc)

    `ref` để `None` là tự lấy `alpha` làm mốc — đo ĐỘ MỀM của chính nó. Truyền mask đầu vào
    làm `ref` thì cái đo được là độ mềm CỘNG với sai số vị trí giữa hai mask, và hai thứ đó
    không tách ra được nữa; đừng làm vậy trừ khi đang cố ý đo độ dịch biên.
    """
    nan = float("nan")
    pr = edge_profile(alpha, ref, half=half, step=step)
    if pr is None:
        return {"w10_90": nan, "k": nan, "kw2": nan, "jump": nan, "n": 0}
    t, v, n = pr
    w = abs(_cross(t, v, 0.1) - _cross(t, v, 0.9))
    lag = max(1, int(round(1.0 / max(step, 1e-6))))          # sai phân trên đúng 1 px
    d2 = (v[2 * lag:] - 2.0 * v[lag:-lag] + v[:-2 * lag]) / ((lag * step) ** 2)
    k = float(np.max(np.abs(d2))) if len(d2) else nan
    jump = float(np.max(np.abs(v[lag:] - v[:-lag]))) if len(v) > lag else nan
    out = {"w10_90": float(w), "k": k, "kw2": float(k * w * w), "jump": jump, "n": int(n)}
    if ipd:
        out["w10_90_ipd"] = float(w / ipd)
    return out


if __name__ == "__main__":
    # Biên Gaussian sigma = 4 px: giải tích cho k = 0.242/sigma² = 0.0151 và K·W² = 1.59 — hai mốc
    # mà docstring `edge_report` và bảng SIGMA của `matting.py` dựa vào. Lấy mẫu rời rạc ra ≈ 0.0157 / 1.67.
    n = 200
    x = np.arange(n, dtype=np.float32) - n / 2
    ramp = (0.5 * (1.0 - np.vectorize(math.erf)(x / (4.0 * np.sqrt(2.0))))).astype(np.float32)
    alpha = np.tile(ramp, (n, 1))
    r = edge_report(alpha, (alpha >= 0.5).astype(np.float32))
    print({k: round(v, 4) if isinstance(v, float) else v for k, v in r.items()})
