"""
KHỐI MÀU CHO KÉO MÀU — `POST /preview-lut` (17/09; viết lại cùng ngày sau review của leader Codex).

VÌ SAO CÓ. Kéo một thanh MÀU trên công thức thật của Boss (ảnh 44,8 MP, màu + LUT + mụn + da + bóp
mặt) đo trên bản cài: mỗi khung kéo là một lượt `render_preview` trọn chuỗi (màu ~330 ms ở khổ 1800
rồi cả chuỗi chân dung) ⇒ ≈1–2 khung/s. Chuỗi màu là TOÀN CỤC và (trừ bốn bước không gian) ĐIỂM-TỚI-
ĐIỂM, nên nó gói được thành một khối LUT 3D `N_LUT`³ (108 KB, vài ms) và áp bằng shader trong app.

BIỂU DIỄN — và vì sao KHÔNG còn nghịch đảo. Bản đầu (sáng 17/09) dựng ánh xạ TƯƠNG ĐỐI từ ảnh đã
hiện: `g = f_mới ∘ f_cũ⁻¹`. Sai ở gốc: `f_cũ` KẸP (0/1) là mất thông tin, không phép nghịch đảo nào
lấy lại được, và láng giềng gần nhất còn chọn nguồn KHÔNG trung tính cho một pixel trắng. Đo trên
công thức thật của Boss (17/09, bàn thí nghiệm nháp «r2», không còn trong kho): +2 EV → 0 EV lệch
TB 19,7 · p95 94 /255 và pixel xám bị ÁM MÀU tới 76/255; +1 → +0,5 EV gần như không hơn «không làm
gì». Ảnh nền sáng của Boss có 15 % pixel kẹp ngay ở công thức gốc — đây không phải ca hiếm.

Nay module chỉ trả khối TUYỆT ĐỐI `f(params)` trên lưới đơn vị. App giữ HAI khối — `f_cũ` (công
thức của khung đang hiện, xin một lần mỗi cú kéo) và `f_mới` (mỗi bước kéo) — và shader tính

    ra = After + ( f_mới(Before) − f_cũ(Before) )

với Before/After là hai ảnh xem thử CÙNG khung của Viewer. Thông tin lấy từ ảnh GỐC nên ca kẹp
đúng (Before không kẹp); phần đóng góp của chuỗi chân dung/không gian = `After − f_cũ(Before)` được
giữ nguyên. Cùng thí nghiệm: +2 → 0 EV còn TB 3,1 · p95 15 · ám màu 8,6 (= sàn nhiễu JPEG); mọi ca
khác bằng hoặc tốt hơn bản tương đối. Không còn KD-tree, không cache, không lượt làm ấm.

XẤP XỈ CÒN LẠI, cố ý (khung chốt và file xuất KHÔNG đi qua đây):
  · Mọi trường khai KHÔNG GIAN trong `params.py` (hôm nay: brilliance/texture/clarity/dehaze) bị đưa về
    mặc định khi dựng khối — danh sách ĐỌC TỪ BẢN KHAI (`khai_loai.chuoi_diem`, HM-RT-25), không gõ tay
    ở đây; đóng góp của chúng nằm nguyên trong `After − f_cũ(Before)`. Kéo CHÍNH chúng thì app đi đường
    khung nét (app đọc cùng bản khai qua `app/src/lib/khaiLoaiPhep.ts`, file sinh).
  · Hình học SAU màu (bóp mặt/liquify) làm Before lệch After vài pixel ở đường viền bị dời ⇒ viền
    mảnh sai màu trong lúc kéo. Nền thay thế/ghép SAU màu thì Δf tô nhầm lên pixel mới — TRỪ khi phép ghép
    tuyến tính (`background.ghep_tuyen_tinh`, 25/09): khi ấy app nhân Δf với hệ số ghép `/preview-alpha` của đúng
    khung (`Session.alpha_ghep`); ngoài hợp đồng ấy app đi đường khung nét (`lutGhepDuoc`/`laNhomMauLut` bên app).
"""
from __future__ import annotations

import time
from typing import Any

import numpy as np

from retouch import color, khai_loai
from retouch.params import RetouchParams

N_LUT = 33      # 33³ × 3 byte = 107 811 byte; thí nghiệm 17/09: nội suy 33³ không thêm sai số đo được


def _luoi(n: int) -> np.ndarray:
    """Lưới đơn vị BGR float32 dạng ẢNH (n·n, n, 3): b chậm nhất, r nhanh nhất — đúng thứ tự
    `texImage3D(width=r, height=g, depth=b)` bên app khi flatten."""
    g = np.linspace(0.0, 1.0, n, dtype=np.float32)
    b, gg, r = np.meshgrid(g, g, g, indexing="ij")
    return np.ascontiguousarray(np.stack([b, gg, r], axis=-1).reshape(n * n, n, 3))


def _ap(grid: np.ndarray, p: RetouchParams, t: Any) -> np.ndarray:
    """Chuỗi màu ĐIỂM-TỚI-ĐIỂM của công thức `p` trên ảnh BGR float32 — mọi trường khai không gian tắt.

    Nhóm nào vào chuỗi và trường nào tắt đều SINH từ bản khai (`khai_loai`): thêm một nhóm vào
    `color.apply` hay một thanh không gian vào `params.py` là hàm này tự theo. Trùng bit bản gõ tay cũ
    trên 50 công thức (`tests/test_khai_loai.py`)."""
    out = color.apply(grid.copy(), t=t, **khai_loai.chuoi_diem(p))
    return np.clip(np.asarray(out, dtype=np.float32), 0.0, 1.0).reshape(-1, 3)


def khoi_mau(params: dict[str, Any], t: Any) -> tuple[bytes, dict[str, Any]]:
    """Khối LUT RGB8 `N_LUT`³ của `f(params)`: ô [b][g][r] mang màu RA của màu VÀO (r, g, b)."""
    t0 = time.perf_counter()
    p = RetouchParams.from_dict(params) if params else RetouchParams()
    cube = _ap(_luoi(N_LUT), p, t)[:, ::-1]                       # BGR → RGB, thứ tự ô giữ nguyên
    rgb = (cube * 255.0 + 0.5).astype(np.uint8)
    return rgb.tobytes(), {"n": N_LUT, "ms": round((time.perf_counter() - t0) * 1000.0, 1)}
