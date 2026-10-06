"""
Sinh BIẾN THỂ TỔNG HỢP để lấp những ô mà corpus ảnh thật còn trống.

=================================================================================================
ĐỌC ĐOẠN NÀY TRƯỚC KHI TIN BẤT KỲ SỐ NÀO ĐO TRÊN ẢNH TỔNG HỢP
=================================================================================================
Bằng chứng tổng hợp KHÔNG thay được ảnh thật của người mẫu khác. Cụ thể nó KHÔNG chứng minh được:

  * Xoay pose ở đây là xoay LƯỚI 478 điểm rồi kéo ảnh theo. Nó cho hình học đúng nhưng ánh sáng
    SAI: mặt quay 30° thật thì má bên xa tối đi và sống mũi đổ bóng sang một bên; ở đây bóng đổ
    vẫn nằm nguyên chỗ cũ. Nó cũng KHÔNG sinh ra được phần bị che khuất — quay đầu thật thì lộ
    ra vùng má sau tai mà tấm ảnh gốc không hề có điểm ảnh nào.
  * Che khuất ở đây là hình khối vẽ đè (kính, mũ, tay, sản phẩm, khuyên tai). Chúng có ĐÚNG tính
    chất cần thiết cho engine — chắn một vùng, làm mask segment thủng — nhưng chúng không có
    kết cấu, phản xạ, bóng tiếp xúc của vật thật.
  * Đổi tông da là dịch a*/b* trong vùng da. Nó KHÔNG tái tạo được khác biệt về ĐỘ TƯƠNG PHẢN
    của da sẫm màu, về cách ánh sáng specular hành xử, hay về mật độ lỗ chân lông.
  * Và điều lớn nhất: mọi biến thể vẫn dùng ĐÚNG bộ xương, ĐÚNG chân tóc, ĐÚNG kết cấu da của
    người mẫu gốc. Bốn ảnh thật là MỘT người, nên 100 biến thể vẫn là MỘT người.

Vậy ảnh tổng hợp dùng để làm gì? Đúng một việc, và việc đó có giá trị: chứng minh engine KHÔNG
HỎNG khi hình học đổi. Slider chết vẫn chết ở mọi góc; fold-over xuất hiện ở góc nào; mask bảo
vệ có giữ được khi mặt nghiêng 45° không. Đó là kiểm ĐỘ BỀN, không phải kiểm ĐỘ ĐÚNG.

Mọi ảnh sinh ra ở đây đều mang `evidence = "synthetic"` và một `parent` trong manifest, và
`manifest.coverage()` báo riêng những ô CHỈ có ảnh tổng hợp.
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from retouch import landmarks, masks, reshape, tuning     # noqa: E402
from retouch.landmarks import Face                        # noqa: E402

HERE = Path(__file__).resolve().parent
OUT = HERE / "images" / "synthetic"
JPEG_Q = 95          # chất lượng lưu mặc định — đủ cao để không tự thêm nhiễu nén vào phép đo


# =================================================================================================
# WARP LƯỚI ĐIỂM — dùng lại `reshape.mls_rigid` để biến dạng đi cùng họ với engine
# =================================================================================================

def _mls(bgr: np.ndarray, src: np.ndarray, dst: np.ndarray, g: int = 128) -> np.ndarray:
    """
    Kéo ảnh sao cho `src` đi tới `dst`. Cùng quy ước half-pixel như `reshape.displacement()`.

    Dùng lại đúng `mls_rigid` của engine chứ không viết phép warp riêng: nếu ảnh tổng hợp được
    dựng bằng một phép biến dạng KHÁC họ thì mọi số đo trên nó sẽ pha thêm đặc tính của phép
    biến dạng đó, và không ai tách ra được nữa.
    """
    h, w = bgr.shape[:2]
    gy, gx = np.mgrid[0:g, 0:g].astype(np.float32)
    gx = (gx + 0.5) * w / g - 0.5
    gy = (gy + 0.5) * h / g - 0.5
    grid = np.stack([gx.ravel(), gy.ravel()], axis=1)
    warped = reshape.mls_rigid(dst, src, grid, alpha=1.0)      # ĐẢO: remap hỏi đích→nguồn
    dx = cv2.resize((warped[:, 0] - grid[:, 0]).reshape(g, g), (w, h), interpolation=cv2.INTER_CUBIC)
    dy = cv2.resize((warped[:, 1] - grid[:, 1]).reshape(g, g), (w, h), interpolation=cv2.INTER_CUBIC)
    mx = np.arange(w, dtype=np.float32)[None, :] + dx
    my = np.arange(h, dtype=np.float32)[:, None] + dy
    return cv2.remap(bgr, mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def _anchor_ring(face: Face, r: float = 2.6, n: int = 40) -> np.ndarray:
    """Vòng neo quanh mặt để nền đứng yên. Bán kính lớn hơn vòng neo của engine (2.2) — biến
    thể pose dịch xa hơn slider nhiều, neo sát quá thì chính vòng neo bị kéo."""
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    uv = np.stack([np.cos(a) * r, np.sin(a) * r * 1.15 + 0.4], axis=1).astype(np.float32)
    return face.from_canonical(uv).astype(np.float32)


def repose(bgr: np.ndarray, face: Face, d_yaw: float = 0.0, d_pitch: float = 0.0) -> np.ndarray:
    """
    Xoay lưới mặt 3D thêm `d_yaw` / `d_pitch` (ĐỘ) rồi chiếu lại xuống 2D và kéo ảnh theo.

    `pts3` của MediaPipe có z cùng thang với x (xem `landmarks.Face`), nên xoay được trực tiếp
    mà không cần hiệu chỉnh tiêu cự. Đây là phép chiếu TRỰC GIAO — không có phối cảnh — nên mặt
    quay 45° ở đây "phẳng" hơn ảnh thật một chút. Ghi lại để không ai đọc số ra rồi kết luận về
    ống kính.
    """
    p = np.asarray(face.pts3, np.float64).copy()
    c = p[[468, 473]].mean(0) if len(p) >= 478 else p.mean(0)
    q = p - c
    ry, rx = np.radians(d_yaw), np.radians(d_pitch)
    Ry = np.array([[np.cos(ry), 0, np.sin(ry)], [0, 1, 0], [-np.sin(ry), 0, np.cos(ry)]])
    Rx = np.array([[1, 0, 0], [0, np.cos(rx), -np.sin(rx)], [0, np.sin(rx), np.cos(rx)]])
    q = q @ (Rx @ Ry).T
    dst2 = (q + c)[:, :2].astype(np.float32)

    anc = _anchor_ring(face)
    src = np.vstack([face.pts[::4], anc]).astype(np.float32)
    dst = np.vstack([dst2[::4], anc]).astype(np.float32)
    return _mls(bgr, src, dst)


def reroll(bgr: np.ndarray, face: Face, deg: float) -> np.ndarray:
    """Nghiêng đầu. Đây là phép xoay ẢNH THẬT quanh tâm mặt — không có gì tổng hợp trong hình
    học của nó, nên biến thể roll là loại đáng tin nhất trong cả file này."""
    h, w = bgr.shape[:2]
    m = cv2.getRotationMatrix2D(tuple(np.asarray(face.center, np.float32)), deg, 1.0)
    return cv2.warpAffine(bgr, m, (w, h), flags=cv2.INTER_CUBIC,
                          borderMode=cv2.BORDER_REPLICATE)


# =================================================================================================
# CHE KHUẤT — hình khối vẽ đè, xem cảnh báo đầu file
# =================================================================================================

def _uv_poly(face: Face, uv: list[tuple[float, float]]) -> np.ndarray:
    return np.round(face.from_canonical(np.array(uv, np.float32))).astype(np.int32)


def _soft_paste(bgr: np.ndarray, poly: np.ndarray, fill: np.ndarray,
                feather: int, alpha: float = 1.0) -> np.ndarray:
    m = np.zeros(bgr.shape[:2], np.float32)
    cv2.fillPoly(m, [poly], 1.0)
    if feather > 0:
        k = feather * 2 + 1
        m = cv2.GaussianBlur(m, (k, k), 0)
    m = (m * alpha)[:, :, None]
    return (bgr.astype(np.float32) * (1 - m) + fill.astype(np.float32) * m).astype(np.uint8)


def _hair_swatch(bgr: np.ndarray, hair: np.ndarray | None) -> np.ndarray:
    """Màu tóc CỦA CHÍNH NGƯỜI ĐÓ. Dán tóc mái màu tuỳ tiện thì segmenter sẽ không nhận là tóc,
    và biến thể mất hết ý nghĩa — cả điểm của nó là làm mask tóc phủ lên trán."""
    if hair is not None and (hair > 0.6).sum() > 200:
        return np.median(bgr[hair > 0.6].reshape(-1, 3), axis=0)
    return np.array([30, 30, 35], np.float32)


def add_bangs(bgr: np.ndarray, face: Face, hair: np.ndarray | None) -> np.ndarray:
    ff = masks.FaceFrame(face)
    v0, v1 = ff.oval_top - 0.15, ff.brow_top + 0.12
    uv = [(-1.05, v0), (1.05, v0), (1.00, v1 - 0.10), (0.45, v1),
          (0.0, v1 - 0.18), (-0.5, v1), (-1.00, v1 - 0.06)]
    col = _hair_swatch(bgr, hair)
    fill = np.empty_like(bgr)
    fill[:] = col.astype(np.uint8)
    # Nhiễu sợi: mảng phẳng tuyệt đối làm segmenter phân vân giữa tóc và bóng; thêm hạt dọc thì
    # nó quyết dứt khoát là tóc.
    n = (np.random.default_rng(0).normal(0, 9, bgr.shape[:2])).astype(np.float32)
    n = cv2.GaussianBlur(n, (1, 21), 0)
    fill = np.clip(fill.astype(np.float32) + n[:, :, None], 0, 255).astype(np.uint8)
    return _soft_paste(bgr, _uv_poly(face, uv), fill, feather=max(int(0.02 * face.ipd), 2))


def add_hair_one_side(bgr: np.ndarray, face: Face, hair, side: str = "l") -> np.ndarray:
    """Lọn tóc rủ xuống che một bên má tới quá đường hàm — ca khó nhất cho mọi slider gọt viền."""
    s = 1.0 if side == "l" else -1.0
    ff = masks.FaceFrame(face)
    uv = [(s * 1.25, ff.oval_top), (s * 0.55, -0.25), (s * 0.62, 0.55),
          (s * 0.80, 1.30), (s * 1.15, 1.55), (s * 1.45, 0.60)]
    fill = np.empty_like(bgr)
    fill[:] = _hair_swatch(bgr, hair).astype(np.uint8)
    return _soft_paste(bgr, _uv_poly(face, uv), fill, feather=max(int(0.015 * face.ipd), 2))


def add_glasses(bgr: np.ndarray, face: Face) -> np.ndarray:
    out = bgr.copy()
    ff = masks.FaceFrame(face)
    th = max(int(0.035 * face.ipd), 2)
    for s in (1.0, -1.0):
        c = face.from_canonical(np.array([[s * 0.52, float(ff.eye_c("l" if s > 0 else "r")[1])]],
                                         np.float32))[0]
        ax = (int(0.42 * face.ipd), int(0.30 * face.ipd))
        cv2.ellipse(out, (int(c[0]), int(c[1])), ax, 0, 0, 360, (28, 26, 24), th, cv2.LINE_AA)
    a = face.from_canonical(np.array([[0.14, 0.0], [-0.14, 0.0]], np.float32))
    cv2.line(out, tuple(a[0].astype(int)), tuple(a[1].astype(int)), (28, 26, 24), th, cv2.LINE_AA)
    return out


def add_hat(bgr: np.ndarray, face: Face) -> np.ndarray:
    ff = masks.FaceFrame(face)
    v = ff.oval_top + 0.28
    uv = [(-1.9, v - 2.0), (1.9, v - 2.0), (1.9, v), (1.35, v + 0.10),
          (0.0, v + 0.16), (-1.35, v + 0.10), (-1.9, v)]
    fill = np.empty_like(bgr)
    fill[:] = (58, 52, 96)
    return _soft_paste(bgr, _uv_poly(face, uv), fill, feather=2)


def add_hand(bgr: np.ndarray, face: Face, mc: masks.MaskCache) -> np.ndarray:
    """Bàn tay chống cằm. Tô bằng chính tông da của người mẫu, lấy trung vị trên mask da."""
    m = mc.skin > 0.7
    col = np.median(bgr[m].reshape(-1, 3), 0) if m.sum() > 500 else np.array([150, 160, 190.])
    uv = [(0.15, 2.30), (0.95, 1.90), (1.05, 1.35), (0.80, 1.15), (0.55, 1.35),
          (0.35, 1.28), (0.20, 1.50), (0.05, 1.95)]
    fill = np.empty_like(bgr)
    fill[:] = np.clip(col * 1.02, 0, 255).astype(np.uint8)
    out = _soft_paste(bgr, _uv_poly(face, uv), fill, feather=max(int(0.012 * face.ipd), 2))
    # Nếp ngón: không có nó thì đó là một vệt màu, và mọi segmenter đều coi là nền.
    for k in (0.35, 0.60, 0.85):
        p = _uv_poly(face, [(0.20 + k * 0.55, 1.95 - k * 0.55), (0.35 + k * 0.55, 1.55 - k * 0.45)])
        cv2.line(out, tuple(p[0]), tuple(p[1]), tuple(int(c * 0.86) for c in col),
                 max(int(0.02 * face.ipd), 1), cv2.LINE_AA)
    return out


def add_product(bgr: np.ndarray, face: Face) -> np.ndarray:
    """Thỏi son che một phần đường hàm — đúng tình huống đã gây lỗi 'bóp mặt làm méo bàn tay'."""
    uv = [(0.55, 1.15), (0.80, 1.05), (1.05, 1.95), (0.80, 2.05)]
    fill = np.empty_like(bgr)
    fill[:] = (52, 40, 170)
    return _soft_paste(bgr, _uv_poly(face, uv), fill, feather=2)


def add_earring(bgr: np.ndarray, face: Face) -> np.ndarray:
    out = bgr.copy()
    for s, v in ((1.0, 0.60), (-1.0, 0.60)):
        c = face.from_canonical(np.array([[s * 1.30, v]], np.float32))[0]
        r = max(int(0.16 * face.ipd), 3)
        cv2.circle(out, (int(c[0]), int(c[1])), r, (90, 190, 230), -1, cv2.LINE_AA)
        cv2.circle(out, (int(c[0]), int(c[1])), r, (40, 120, 170), 2, cv2.LINE_AA)
    return out


# =================================================================================================
# ĐIỀU KIỆN ẢNH
# =================================================================================================

def relight(bgr: np.ndarray, ev: float, contrast: float = 1.0) -> np.ndarray:
    """Đổi sáng trong không gian TUYẾN TÍNH. Nhân thẳng trên sRGB 8-bit là sai vật lý và làm
    tông da lệch màu — mà tông da chính là thứ `tags.py` đo để phân nhóm."""
    lin = np.power(bgr.astype(np.float32) / 255.0, 2.2) * (2.0 ** ev)
    lin = np.clip((lin - 0.18) * contrast + 0.18, 0, None)
    return np.clip(np.power(lin, 1 / 2.2) * 255.0, 0, 255).astype(np.uint8)


def soften(bgr: np.ndarray, face: Face, k: float = 0.045) -> np.ndarray:
    r = max(int(k * face.ipd) | 1, 3)
    return cv2.GaussianBlur(bgr, (r, r), 0)


def jpegify(bgr: np.ndarray, q: int = 22) -> np.ndarray:
    ok, buf = cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, int(q)])
    return cv2.imdecode(buf, cv2.IMREAD_COLOR) if ok else bgr


def retone(bgr: np.ndarray, mc: masks.MaskCache, d_ita: float) -> np.ndarray:
    """
    Đẩy tông da sẫm/sáng đi `d_ita` độ ITA, CHỈ trong vùng da.

    ITA = atan((L*−50)/b*), nên hạ ITA = hạ L* và/hoặc tăng b*. Ở đây làm cả hai theo tỉ lệ giữ
    nguyên hướng màu, rồi trộn theo alpha của mask da để không có mép cứng ở chân tóc.
    """
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    a = np.clip(mc.skin, 0, 1)[:, :, None]
    L, b = lab[:, :, 0] * (100 / 255), lab[:, :, 2] - 128
    Lm, bm = float(np.median(L[mc.skin > 0.7])) if (mc.skin > 0.7).any() else 60.0, \
        float(np.median(b[mc.skin > 0.7])) if (mc.skin > 0.7).any() else 18.0
    cur = np.degrees(np.arctan2(Lm - 50, max(bm, 1e-3)))
    tgt = cur + d_ita
    # Giữ nguyên bán kính trong mặt phẳng (L−50, b), chỉ quay góc — nhờ vậy độ "đậm" của da
    # không đổi, chỉ đổi tông. Đổi thẳng L* thì da sẫm ra xám xịt chứ không ra nâu.
    rad = np.hypot(Lm - 50, bm)
    dL = (50 + rad * np.sin(np.radians(tgt))) - Lm
    db = (rad * np.cos(np.radians(tgt))) - bm
    new = lab.copy()
    new[:, :, 0] = np.clip(lab[:, :, 0] + dL * (255 / 100), 0, 255)
    new[:, :, 2] = np.clip(lab[:, :, 2] + db, 0, 255)
    out = lab * (1 - a) + new * a
    return cv2.cvtColor(out.astype(np.uint8), cv2.COLOR_LAB2BGR)


def reframe(bgr: np.ndarray, face: Face, zoom: float) -> np.ndarray:
    """`zoom` > 1 = tiến gần (close-up). `zoom` < 1 = lùi ra; phần thiếu lấp bằng phản chiếu
    biên và ĐÓ LÀ BỊA — biến thể 'half_body' sinh kiểu này chỉ dùng để kiểm mặt-nhỏ-trong-khung,
    không dùng để kết luận gì về bố cục nửa người thật."""
    h, w = bgr.shape[:2]
    m = cv2.getRotationMatrix2D(tuple(np.asarray(face.center, np.float32)), 0.0, zoom)
    return cv2.warpAffine(bgr, m, (w, h), flags=cv2.INTER_CUBIC,
                          borderMode=cv2.BORDER_REFLECT_101)


# =================================================================================================
# CÔNG THỨC
# =================================================================================================
#: (tên, hàm). Hàm nhận `(bgr, face, mc, hair)` và trả ảnh mới. Tên đi thẳng vào `id` của ảnh
#: sinh ra và vào `recipe` trong manifest, nên nó là thứ truy ngược được.
#:
#: TIỀN TỐ `fore` CHỨ KHÔNG PHẢI `yaw` — VÀ ĐÂY LÀ MỘT SỰ THẬT ĐO ĐƯỢC, KHÔNG PHẢI QUY ƯỚC ĐẶT TÊN.
#: Xoay lưới 478 điểm quanh trục dọc rồi kéo ảnh theo KHÔNG cho ra khuôn mặt mà bộ dò của chính
#: engine đọc là "quay ngang". Đo trên ảnh studio yaw gốc 9.8°, dò lại sau khi sinh:
#:     d_yaw   -60  -45  -30  -15    0   +15  +30  +45  +60
#:     đo được  10   13   16   16   10    5    3    3    7   (độ)
#: Không đơn điệu, và bão hoà ở 16°. Thêm phép chia phối cảnh (f = 2.5 và 4.0 × IPD) ra gần y
#: hệt. Cái sinh ra được là hình học BỊ CO THEO CHIỀU NGANG (IPD tụt 212 → 165 px ở d_yaw=60),
#: mà MediaPipe khớp thành "mặt hẹp nhìn thẳng".
#: Nên các biến thể này là ca thử TỈ LỆ MẶT CỰC ĐOAN — hữu ích, và bộ đo dùng chúng. Chúng
#: KHÔNG phải ca thử pose, và không được đếm vào ô yaw45/yaw60 của bảng phủ.
RECIPES: dict[str, object] = {
    "fore+15":   lambda b, f, m, h: repose(b, f, d_yaw=+15),
    "fore-15":   lambda b, f, m, h: repose(b, f, d_yaw=-15),
    "fore+30":   lambda b, f, m, h: repose(b, f, d_yaw=+30),
    "fore-30":   lambda b, f, m, h: repose(b, f, d_yaw=-30),
    "fore+45":   lambda b, f, m, h: repose(b, f, d_yaw=+45),
    "fore-45":   lambda b, f, m, h: repose(b, f, d_yaw=-45),
    "fore+60":   lambda b, f, m, h: repose(b, f, d_yaw=+60),
    "pitchup":  lambda b, f, m, h: repose(b, f, d_pitch=+18),
    "pitchdn":  lambda b, f, m, h: repose(b, f, d_pitch=-18),
    "roll+18":  lambda b, f, m, h: reroll(b, f, +18),
    "roll-18":  lambda b, f, m, h: reroll(b, f, -18),
    "bangs":    lambda b, f, m, h: add_bangs(b, f, h),
    "hairside": lambda b, f, m, h: add_hair_one_side(b, f, h, "l"),
    "glasses":  lambda b, f, m, h: add_glasses(b, f),
    "hat":      lambda b, f, m, h: add_hat(b, f),
    "hand":     lambda b, f, m, h: add_hand(b, f, m),
    "product":  lambda b, f, m, h: add_product(b, f),
    "earring":  lambda b, f, m, h: add_earring(b, f),
    "dark":     lambda b, f, m, h: relight(b, -1.6, 0.9),
    "contrast": lambda b, f, m, h: relight(b, 0.0, 1.75),
    "soft":     lambda b, f, m, h: soften(b, f),
    "jpeg22":   lambda b, f, m, h: jpegify(b, 22),
    "tone-35":  lambda b, f, m, h: retone(b, m, -35),
    "tone-60":  lambda b, f, m, h: retone(b, m, -60),
    "tone+18":  lambda b, f, m, h: retone(b, m, +18),
    "closeup":  lambda b, f, m, h: reframe(b, f, 1.6),
    "wide":     lambda b, f, m, h: reframe(b, f, 0.55),
    # GHÉP: pose khó + che khuất cùng lúc. Đây mới là ca mà engine hay hỏng, và không có ảnh
    # thật nào trong tay có cả hai.
    "fore+30_bangs":   lambda b, f, m, h: add_bangs(repose(b, f, d_yaw=+30), f, h),
    "fore-30_hairside": lambda b, f, m, h: add_hair_one_side(repose(b, f, d_yaw=-30), f, h, "r"),
    "fore+45_glasses": lambda b, f, m, h: add_glasses(repose(b, f, d_yaw=+45), f),
    "roll+18_hand":   lambda b, f, m, h: add_hand(reroll(b, f, +18), f, m),
}

#: Ảnh studio thật (4 tấm) chạy TOÀN BỘ công thức — chúng là ảnh gốc duy nhất có độ phân giải
#: thật và có nền/thân người thật.
FULL = list(RECIPES)

#: Ảnh FFHQ chỉ chạy nhóm này. Mục đích khác hẳn: KHÔNG phải để phủ thêm biến thể, mà để mỗi
#: nhóm khó (che khuất, pose gắt) có mặt trên NHIỀU KHUÔN MẶT KHÁC NHAU thay vì một người.
DIVERSE = ["fore+30", "fore-45", "roll+18", "bangs", "hairside", "glasses", "hand", "dark",
           "soft", "jpeg22", "fore+30_bangs"]


def generate(sources: list[tuple[str, Path]], recipes: list[str],
             work_long: int = 1024, verbose: bool = True) -> list[dict]:
    """
    Sinh biến thể. `sources` = [(id_ảnh_gốc, đường_dẫn)]. Trả danh sách bản ghi để nhét vào manifest.
    """
    from retouch import core
    sys.path.insert(0, str(HERE))
    import tags as T

    OUT.mkdir(parents=True, exist_ok=True)
    t = tuning.EngineTuning()
    made = []
    for pid, path in sources:
        bgr = core.imread(str(path))
        if bgr is None:
            continue
        h, w = bgr.shape[:2]
        k = work_long / max(h, w)
        if k < 1:
            bgr = cv2.resize(bgr, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
        fa = landmarks.detect(bgr, int(t.oval_points))
        if not fa:
            if verbose:
                print(f"  bỏ {pid}: không dò được mặt")
            continue
        face = fa[0]
        mc = masks.MaskCache(bgr, face, t)
        hair = T.hair_alpha(bgr)
        for rname in recipes:
            fn = RECIPES[rname]
            try:
                img = fn(bgr, face, mc, hair)
            except Exception as e:
                if verbose:
                    print(f"  hỏng {pid}/{rname}: {e!r}")
                continue
            sid = f"syn_{pid}__{rname}"
            fp = OUT / f"{sid}.jpg"
            cv2.imwrite(str(fp), img, [cv2.IMWRITE_JPEG_QUALITY, JPEG_Q])
            made.append({"id": sid, "path": str(fp.relative_to(HERE)),
                         "parent": pid, "recipe": {"name": rname, "work_long": work_long,
                                                   "stored_jpeg_q": JPEG_Q}})
        if verbose:
            print(f"  {pid}: {len(recipes)} biến thể", flush=True)
    return made


def main() -> int:
    """Tự kiểm: sinh đủ bộ công thức từ MỘT ảnh studio, rồi dò lại mặt trên từng biến thể."""
    from retouch import core
    # Đường TƯƠNG ĐỐI theo file này (§3.15 sổ việc, sửa 23/08/2026) — kho đã đổi tên,
    # đường tuyệt đối «App chỉnh ảnh» cũ trỏ vào chỗ không tồn tại. parents[3] = gốc kho.
    src = sorted((Path(__file__).resolve().parents[3] / "Demo" / "Ảnh Raw demo").glob("*.JPG"))
    if not src:
        print("không thấy ảnh demo")
        return 1
    made = generate([("selftest", src[0])], FULL)
    t = tuning.EngineTuning()
    ok = 0
    print(f"\n{'biến thể':18s} {'dò được':>8s} {'yaw°':>7s} {'pitch°':>7s} {'roll°':>7s} {'IPD':>6s}")
    for m in made:
        bgr = core.imread(str(HERE / m["path"]))
        fa = landmarks.detect(bgr, int(t.oval_points))
        if fa:
            ok += 1
            f = fa[0]
            print(f"{m['recipe']['name']:18s} {'có':>8s} {np.degrees(f.yaw):7.1f} "
                  f"{np.degrees(f.pitch):7.1f} {np.degrees(f.roll):7.1f} {f.ipd:6.1f}")
        else:
            print(f"{m['recipe']['name']:18s} {'KHÔNG':>8s}")
    print(f"\n{ok}/{len(made)} biến thể vẫn dò được mặt")
    # Biến thể mà bộ dò mất mặt hoàn toàn thì vô dụng cho bộ đo — nhưng nó vẫn là dữ liệu:
    # nghĩa là ở góc/che khuất đó engine không có gì để chạy cả.
    return 0 if ok >= len(made) * 0.7 else 1


if __name__ == "__main__":
    raise SystemExit(main())
