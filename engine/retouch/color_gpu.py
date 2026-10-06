"""
GPU (MLX) PATH FOR THE CAMERA RAW STAGE — target 2, OPTIONAL, OFF BY DEFAULT.

The formula is copied VERBATIM from the original MLX spike and was checked on REAL inputs (3 photos
× 3 parameter sets captured from real renders, M1 Pro). The numbers worth keeping:
    · error: NO pixel differs by more than 1 u8 level (max|Δ| 0.58–0.85/255 in every configuration);
      14–22 % of pixels move exactly 1 level around quantisation edges — below what the eye sees;
    · speed: stage 144 ms on CPU → ~52 ms for the whole np→GPU→np round trip (2.8×), CPU hop included.
Do NOT rewrite the formula here: any deviation from the spike is a NEW, unmeasured risk.

The FOUR gates are SHARED with target 1 — `color._doan_qua_memo` asks `reshape.gpu_dang_dung`
(`RETOUCH_GPU` flag off by default · `mlx` importable · darwin+arm64 · PREVIEW path only), so no
second gate set grows in this file. Target 2 adds three conditions of its own; whatever the spike
did not port is not wired (`du_dieu_kien`):
    · `dehaze` ≠ 0   → CPU: the full-size guided filter + erode path is not ported;
    · calibration on → CPU: `grading.calibrate` is not in the spike and was never measured;
    · Lab skin selector (HM-RT-06, `color.can_da_lab`) → CPU: the `da_lab` lookup is not ported.

THE ONLY HYBRID POINT: `_bril_nen` (guided filter at 512 px) STAYS on the CPU with cv2 —
INTER_AREA/boxFilter is interleaved cv2 code, porting it is a project of its own, and the CPU part
costs only ~7 ms. The price is one single-channel GPU→CPU→GPU hop mid-chain, ALREADY inside ~52 ms.

KNOWN TRAP: the float `cv2.cvtColor BGR↔Lab` path of cv2 5.0 linearises sRGB internally with a
spline table — NOT the documented formula. This port uses ANALYTIC sRGB: every stage BEFORE Lab
matches the CPU to ≤1e-6, and the remaining error is exactly the spline-vs-analytic gap. Do not
"fix it to match the OpenCV docs" — the documented formula is off by 107/255.

LIFE-OR-DEATH RULE — `reshape._GPU_LOCK`: two threads inside Metal at once CRASH THE PROCESS
(SIGSEGV/SIGABRT in the command encoder; causality is shown in the `_GPU_LOCK` comment block in
reshape.py). Target 2 uses EXACTLY that lock — imported, never a second lock, because two locks
still let two threads into Metal. The whole chain (upload, EVERY eval including the forced eval at
the hybrid point, read-back) runs inside the lock. Subprocess regression test:
`tests/test_gpu_camera_raw.py::test_hai_luong_dich1_dich2_khong_sap_tien_trinh`.

NO `mx.compile`: the chain branches on WHICH sliders are active (each combination is a different
graph, so a shape+graph compile cache would grow with the combinations), and ~52 ms was measured
WITHOUT compile. Turning it on is an unmeasured variable.

This file does NOT import mlx: the `mx_` module is passed in by the caller (`reshape._mlx_core()`,
already past the gates), so Windows/Intel machines never pay for the import — the same discipline
as the GPU block of reshape.py.
"""
from __future__ import annotations

import math

import cv2
import numpy as np

from . import color, core, reshape

_LN2 = math.log(2.0)

#: D65 của đường Lab float cv2 (hằng legacy 903.3 / 7.787) — chép nguyên văn spike.
_XN, _ZN = 0.950456, 1.088754


# =================================================================================================
# TARGET 2 CONDITIONS — whatever the spike did not port is not wired
# =================================================================================================


def du_dieu_kien(p, t, cal_on: bool, shape) -> str:
    """
    Trả "" nếu đủ điều kiện đi GPU; ngược lại là LÝ DO rơi về CPU (ghi vào `color.GPU_LAST`).

    Bốn điều kiện, mỗi cái một cách hỏng có thật nếu bỏ qua:
      · calibration: `grading.calibrate` nằm GIỮA chuỗi (sau white_balance) — spike không port,
        chạy GPU quanh nó là tự chế một đường chưa ai đo sai số.
      · dehaze ≠ 0: spike assert giữ cửa (cả 3 bộ đo có dehaze=0); đường guided khổ đầy chưa port.
      · bộ nhận da Lab (HM-RT-06 — núm `color_skin_lab_mix` > 0 khi kéo Vibrance, hoặc «Bảo vệ da» khi
        Saturation dương): hai lượt `cv2.remap` trên bảng tra chưa port; GPU mà bỏ qua là khung xem
        khác file xuất. Cùng câu hỏi với nhánh CPU — `color.can_da_lab`, không chép điều kiện.
      · ảnh quá nhỏ so với nhân blur: `_blur` dựng chỉ số reflect101 bằng tay — pad ≥ cạnh là
        chỉ số âm quấn ngược, ra ảnh SAI mà không ném. cv2 thật xử lý được, nên ca này về cv2.
    """
    if cal_on:
        return "calibration-chua-port"
    if core.bipolar(p.dehaze) != 0.0:
        return "dehaze-chua-port"
    if color.can_da_lab(p.vibrance, p.saturation, p.saturation_skin_protect, t):
        return "da-lab-chua-port"
    # Tông cục bộ (HM-RT-07): guided nền + bảng tra 1-D chưa port sang MLX ⇒ CPU, trùng bit.
    from . import tong_cuc_bo
    if tong_cuc_bo.touched(p):
        return "tong-cuc-bo-chua-port"
    if p.clarity or p.texture:
        h, w = int(shape[0]), int(shape[1])
        for on, frac in ((p.clarity, t.color_clarity_radius),
                        (p.texture, t.color_texture_radius)):
            if on and color._radius(shape, frac) // 2 >= min(h, w) - 1:
                return "anh-qua-nho-cho-blur"
    return ""


# =================================================================================================
# Vô hướng CPU — đọc đúng các hằng/hàm của color.py, KHÔNG chép giá trị ra đây
# =================================================================================================


def _scalars(p, t, shape) -> dict:
    """
    Dựng bộ vô hướng cho MỘT lượt chạy (đúng logic engine, tính trên CPU — rẻ, ngoài khoá).

    Mọi phép vô hướng gọi THẲNG hàm/hằng của `color` (`_response`, `_bril_guard`, `_radius`,
    `_BRIL_*`) — ai chỉnh hằng số bên color.py là bên này tự theo, không có bản chép thứ hai
    để lệch nhau im lặng.
    """
    sc: dict = {}
    # MỘT công thức cho CPU/GPU/bộ giải (HM-RT-01) — `None` khi cả hai thanh ở 0.
    sc["wb_gain"] = color.wb_gain(p.temperature, p.tint)

    ev = float(p.exposure)
    sc["exp_mul"] = None if ev == 0.0 else float(2.0 ** np.clip(ev, -5.0, 5.0))

    h, s_ = core.bipolar(p.highlights), core.bipolar(p.shadows)
    sc["h"], sc["s"] = h, s_
    # Kẹp sẵn theo span/1.5 — đúng `_log_gain` (điều kiện đơn điệu của smoothstep).
    span_h = t.color_hi_to - t.color_hi_from
    span_l = t.color_lo_to - t.color_lo_from
    sc["gh"] = float(np.clip(-h * t.color_hi_strength, -span_h / 1.5, span_h / 1.5))
    sc["gs"] = float(np.clip(s_ * t.color_lo_strength, -span_l / 1.5, span_l / 1.5))

    w, b = core.bipolar(p.whites), core.bipolar(color._response(p.blacks))
    sc["wb_on"] = not (w == 0.0 and b == 0.0)
    sc["white_point"] = max(1.0 - w * t.color_white_range, 1e-3)
    sc["black_point"] = -b * t.color_black_range

    c = core.bipolar(color._response(p.contrast))
    sc["slope"] = None if c == 0.0 else 1.0 + c * t.color_contrast_slope

    bb = core.bipolar(p.brilliance)
    sc["bril"] = bb
    if bb != 0.0:
        # Chiều âm KHÔNG phải lật dấu — hai vế biên độ riêng, xem khối ② trong color.py.
        lift = bb * t.color_brilliance_lift * (color._BRIL_NEG_LIFT if bb < 0 else 1.0)
        pull = bb * t.color_brilliance_pull * (color._BRIL_NEG_PULL if bb < 0 else 1.0)
        sc["lift"], sc["pull"] = color._bril_guard(lift, pull)
        sc["bril_r"] = color._radius(shape, t.color_brilliance_radius)
        sc["bril_k"] = float(np.clip(t.color_brilliance_local, 0.0, 1.0))
        sc["bril_chroma"] = float(t.color_brilliance_chroma)

    # Cổng Lab theo ĐÚNG engine (`if p.clarity or p.texture` — truthiness của tham số thô,
    # không phải bipolar): lệch cổng là lệch cả một vòng đổi hệ màu.
    sc["lab_on"] = bool(p.clarity or p.texture)
    sc["cl_on"], sc["tx_on"] = bool(p.clarity), bool(p.texture)
    sc["cl"], sc["tx"] = core.bipolar(p.clarity), core.bipolar(p.texture)

    sc["v"], sc["sat"] = core.bipolar(p.vibrance), core.bipolar(p.saturation)
    return sc


# =================================================================================================
# Khối MLX — mỗi hàm nhận `mx_` làm tham số, chép nguyên văn spike
# =================================================================================================


def _exp2(mx_, x):
    return mx_.exp2(x) if hasattr(mx_, "exp2") else mx_.exp(x * _LN2)


def _lum(px):
    """Rec.709 thứ tự BGR — đúng `color._LUMA_BGR`, viết phẳng để khỏi tensordot trên mlx."""
    return px[..., 0] * 0.0722 + px[..., 1] * 0.7152 + px[..., 2] * 0.2126


def _smoothstep(mx_, e0, e1, x):
    t = mx_.clip((x - e0) / max(e1 - e0, 1e-6), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _bump(mx_, x, mu, sig_lo, sig_hi):
    s = mx_.where(x < mu, np.float32(sig_lo), np.float32(sig_hi))
    return mx_.exp(-0.5 * ((x - mu) / s) ** 2)


def _gamma(mx_, img):
    """linear → sRGB gamma, giải tích — đúng `core._gamma_band`."""
    c = mx_.maximum(img, 0.0)
    return mx_.where(c <= 0.0031308, c * 12.92, 1.055 * mx_.power(c, 1.0 / 2.4) - 0.055)


def _linear(mx_, img):
    """sRGB gamma → linear, giải tích — đúng `core._linear_band`."""
    x = mx_.maximum(img, 0.0)
    return mx_.where(img <= 0.04045, img / 12.92, mx_.power((x + 0.055) / 1.055, 2.4))


def _bgr2lab(mx_, px):
    """px ĐÃ clip 0..1, KHÔNG gian gamma sRGB → (L, a, b). sRGB giải tích — xem đầu file."""
    B, Gc, R = _linear(mx_, px[..., 0]), _linear(mx_, px[..., 1]), _linear(mx_, px[..., 2])
    X = (0.412453 * R + 0.357580 * Gc + 0.180423 * B) / _XN
    Y = 0.212671 * R + 0.715160 * Gc + 0.072169 * B
    Z = (0.019334 * R + 0.119193 * Gc + 0.950227 * B) / _ZN

    def f(t):
        return mx_.where(t > 0.008856, mx_.power(mx_.maximum(t, 1e-12), 1.0 / 3.0),
                         7.787 * t + 16.0 / 116.0)

    fx, fy, fz = f(X), f(Y), f(Z)
    L = mx_.where(Y > 0.008856, 116.0 * fy - 16.0, 903.3 * Y)
    return L, 500.0 * (fx - fy), 200.0 * (fy - fz)


def _lab2bgr(mx_, L, a, b):
    fy = (L + 16.0) / 116.0
    fx = fy + a / 500.0
    fz = fy - b / 200.0

    def finv(t):
        return mx_.where(t > 0.2068966, t * t * t, (t - 16.0 / 116.0) / 7.787)

    Y = mx_.where(L > 8.0, fy * fy * fy, L / 903.3)
    X = finv(fx) * _XN
    Z = finv(fz) * _ZN
    R = 3.240479 * X - 1.537150 * Y - 0.498535 * Z
    Gc = -0.969256 * X + 1.875992 * Y + 0.041556 * Z
    B = 0.055648 * X - 0.204043 * Y + 1.057311 * Z
    # cv2 Lab2BGR float mã hoá lại sRGB ở cuối; engine (`core.from_lab`) clip 0..1 trong gamma
    # rồi `core.linear` mới chạy — nên ở đây gamma → clip, để `_linear` nhận đúng miền.
    return mx_.clip(mx_.stack([_gamma(mx_, B), _gamma(mx_, Gc), _gamma(mx_, R)], axis=-1),
                    0.0, 1.0)


def _pad_idx(mx_, n: int, p: int):
    """Chỉ số BORDER_REFLECT_101 (mặc định của GaussianBlur) dựng bằng tay cho `mx_.take`."""
    return mx_.array(np.concatenate([np.arange(p, 0, -1),
                                     np.arange(n),
                                     np.arange(n - 2, n - 2 - p, -1)]).astype(np.int32))


def _blur(mx_, L, kern: np.ndarray, pad_cols, pad_rows):
    """Separable GaussianBlur with reflect101 borders. The KERNEL comes from cv2
    (`getGaussianKernel`, CV_32F), so the bell matches the CPU path coefficient for coefficient; the
    measured error is in the module docstring."""
    K = len(kern)
    w = mx_.array(kern.reshape(1, K, 1))
    Lp = mx_.take(L, pad_cols, axis=1)
    Lh = mx_.conv1d(Lp[:, :, None], w)[:, :, 0]
    Lv = mx_.take(Lh, pad_rows, axis=0)
    return mx_.conv1d(mx_.transpose(Lv)[:, :, None], w)[:, :, 0].T


def _chuoi(mx_, lin_np: np.ndarray, sc: dict, t):
    """TRỌN chuỗi trên MLX (trừ cú hop nền CPU) — thứ tự stage NGUYÊN VĂN `_doan_camera_raw`.
    Người gọi ĐANG CẦM `reshape._GPU_LOCK`. Trả mảng mlx chưa eval trọn (eval ở `np.array`)."""
    h, w = lin_np.shape[:2]
    out = mx_.array(lin_np)

    # white_balance — nhân 3 hệ số đã chuẩn hoá độ sáng
    if sc["wb_gain"] is not None:
        out = out * mx_.array(sc["wb_gain"])
    # exposure — một phép nhân trên linear
    if sc["exp_mul"] is not None:
        out = out * sc["exp_mul"]

    # highlights / shadows — mặt nạ smoothstep trên log độ sáng, nâng NGAY TRONG log (_log_gain)
    if sc["h"] != 0.0 or sc["s"] != 0.0:
        lum = _lum(out)
        stops = mx_.log2(mx_.maximum(lum, 1e-5) / color.MID_GRAY)
        if sc["h"] != 0.0:
            mask = _smoothstep(mx_, t.color_hi_from, t.color_hi_to, stops)
            out = out * _exp2(mx_, sc["gh"] * mask)[..., None]
        if sc["s"] != 0.0:
            mask = 1.0 - _smoothstep(mx_, t.color_lo_from, t.color_lo_to, stops)
            out = out * _exp2(mx_, sc["gs"] * mask)[..., None]
        out = mx_.maximum(out, 0.0)

    # whites / blacks — hai đầu mút dải
    if sc["wb_on"]:
        out = (out - sc["black_point"]) / (sc["white_point"] - sc["black_point"])
    # contrast — MID·(x/MID)^slope
    if sc["slope"] is not None:
        out = color.MID_GRAY * mx_.power(mx_.maximum(out, 1e-5) / color.MID_GRAY, sc["slope"])

    # brilliance — chữ S ngược đọc nền; CHỨA ĐIỂM HYBRID DUY NHẤT
    if sc["bril"] != 0.0:
        y = _lum(out)
        S = mx_.clip(mx_.log2(mx_.maximum(y, 1e-5) / color.MID_GRAY),
                     color._BRIL_S_FLOOR, color._BRIL_S_CEIL)
        # np.array(S) ép eval NGAY — vẫn trong `_GPU_LOCK`, đúng luật «mọi cú chạm Metal đều
        # trong khoá». `_bril_nen` (cv2, ~7 ms) là phần CPU duy nhất của chuỗi; nó tự xử lý cả
        # ảnh nhỏ hơn khổ 512 (nhánh guided thẳng) nên không cần cổng khổ ảnh ở đây.
        S_np = np.array(S, copy=False)
        sb = mx_.array(color._bril_nen(S_np, sc["bril_r"], color._BRIL_EPS))
        k = sc["bril_k"]
        # Trộn NẰM TRONG đối số của chuông — xem khối ③ của brilliance bên color.py.
        s_pull = S + k * (sb - S)
        s_lift = S + k * color._BRIL_LOCAL_LIFT * (sb - S)
        m_lift = _bump(mx_, s_lift, color._BRIL_LIFT_MU,
                       color._BRIL_LIFT_SIG_LO, color._BRIL_LIFT_SIG_HI)
        m_pull = _bump(mx_, s_pull, color._BRIL_PULL_MU,
                       color._BRIL_PULL_SIG_LO, color._BRIL_PULL_SIG_HI)
        gain = sc["lift"] * m_lift - sc["pull"] * m_pull
        g = _exp2(mx_, gain)
        if sc["bril_chroma"] == 0.0:
            out = mx_.maximum(out * g[..., None], 0.0)
        else:
            # Bù sắc độ MỘT CHIỀU — cổng là TÍCH (gain < 0) × (chuông vùng sáng m_pull).
            boost = sc["bril_chroma"] * mx_.maximum(-gain, 0.0) * m_pull
            lo = mx_.min(out, axis=-1)
            room = mx_.where(y > lo + 1e-7, y / mx_.maximum(y - lo, 1e-9),
                             mx_.array(np.float32(1e9)))
            kk = mx_.clip(mx_.minimum(1.0 + boost, room * 0.999), 0.0, None)
            yv = y[..., None]
            out = mx_.maximum((yv + (out - yv) * kk[..., None]) * g[..., None], 0.0)

    # Kẹp biên trước nhóm Lab — Lab không định nghĩa cho giá trị âm hay vượt 1.
    out = mx_.clip(out, 0.0, 1.0)
    # dehaze: `du_dieu_kien` đã bảo đảm bipolar == 0 — đường engine cũng bỏ qua (early return).

    # clarity + texture — MỘT vòng Lab cho cả hai, đúng khối `if p.clarity or p.texture`
    if sc["lab_on"]:
        srgb = mx_.clip(_gamma(mx_, out), 0.0, 1.0)
        L, A, B = _bgr2lab(mx_, srgb)
        if sc["cl_on"]:
            kern = cv2.getGaussianKernel(color._radius(lin_np.shape, t.color_clarity_radius),
                                         0, ktype=cv2.CV_32F).ravel()
            pk = len(kern) // 2
            boosted = L + (sc["cl"] * t.color_clarity_strength) * (
                L - _blur(mx_, L, kern, _pad_idx(mx_, w, pk), _pad_idx(mx_, h, pk)))
            mid = mx_.exp(-(((L - 50.0) / t.color_clarity_falloff) ** 2))
            L = L + (boosted - L) * mid
        if sc["tx_on"]:
            kern = cv2.getGaussianKernel(color._radius(lin_np.shape, t.color_texture_radius),
                                         0, ktype=cv2.CV_32F).ravel()
            pk = len(kern) // 2
            L = L + (sc["tx"] * t.color_texture_strength) * (
                L - _blur(mx_, L, kern, _pad_idx(mx_, w, pk), _pad_idx(mx_, h, pk)))
        out = _linear(mx_, _lab2bgr(mx_, L, A, B))

    # vibrance / saturation — nhân chroma, chừa tông da
    v, s_ = sc["v"], sc["sat"]
    if v != 0.0 or s_ != 0.0:
        lum = _lum(out)[..., None]
        chroma = out - lum
        factor = 1.0 + s_
        if v != 0.0:
            level = mx_.clip(mx_.max(mx_.abs(chroma), axis=-1)
                             / mx_.maximum(lum[..., 0], 1e-4), 0.0, 1.0)
            weight = 1.0 - level
            bch, rch = out[..., 0], out[..., 2]
            skin = mx_.clip((rch - bch) / mx_.maximum(rch + 1e-4, 1e-4), 0.0, 1.0)
            weight = weight * (1.0 - t.color_skin_protect * skin)
            factor = factor + v * t.color_vibrance_strength * weight[..., None]
        out = lum + chroma * factor

    # gamma cuối + clip — đúng dòng chốt của `_doan_camera_raw`
    return mx_.clip(_gamma(mx_, mx_.clip(out, 0.0, 1.0)), 0.0, 1.0)


def doan_camera_raw(mx_, lin: np.ndarray, p, t) -> np.ndarray:
    """
    TRỌN VÒNG np → GPU → chuỗi (+ hop nền CPU) → np, cho ảnh ĐÃ qua `core.linear`.

    Cùng hợp đồng đầu vào/ra với `color._doan_camera_raw` (trừ calibration — `du_dieu_kien`
    đã chặn từ ngoài). Toàn thân nằm trong `reshape._GPU_LOCK` — xem đầu file: chốt chống
    SẬP TIẾN TRÌNH, dùng CHUNG với Đích 1, bao cả nạp mảng lẫn eval cuối.

    `copy=True` ở dòng chốt: mảng trả về phải SỞ HỮU bộ nhớ — nó đi tiếp vào phần gamma của
    chuỗi màu VÀ được memo giữ bản sao; một mảng chia bộ đệm với mlx có vòng đời do thư viện
    khác quyết định thì không được rời khỏi hàm này. Cùng lý do với `_mls_gpu` bên reshape.
    """
    sc = _scalars(p, t, lin.shape)          # vô hướng CPU — rẻ, cố ý nằm NGOÀI khoá
    lin = np.ascontiguousarray(lin, np.float32)
    with reshape._GPU_LOCK:
        try:
            out = _chuoi(mx_, lin, sc, t)
            return np.array(out, dtype=np.float32, copy=True)
        finally:
            # NHẢ BỘ ĐỆM mlx NGAY — vá 23/08/2026 (mũi soát phiên 4), §K10 «không đuổi sau».
            #
            # ĐO ĐƯỢC, không suy diễn: sau MỘT lượt chuỗi màu ở 45 MP (bản 537 MB/kênh-đủ),
            # `mx.get_active_memory()` = 0,00 GB nhưng `mx.get_cache_memory()` = **6,21 GB** —
            # tức không còn mảng nào đang DÙNG, chỉ là bộ cấp phát của mlx giữ lại chỗ đã xin.
            # `mx.get_peak_memory()` chạm **3,36 GB**. Trên máy 16 GB bộ nhớ hợp nhất, 6,2 GB
            # nằm im như vậy suốt một lượt xuất là đủ để đẩy máy vào swap.
            # `masks._ellipse_gpu` đã nhả đúng kiểu này từ đầu; đường màu bị bỏ sót, và bỏ sót
            # được lâu vì **RSS KHÔNG nhìn thấy nó** — đo RSS thì bản GPU còn *thấp hơn* bản
            # CPU 0,2 GB, nên «RAM tốt lên» là một kết luận đúng số mà sai chỗ.
            # Một dòng này đưa cache về 0,00 GB. Giá: mảng kết quả đã `copy=True` ở trên nên
            # không có gì còn trỏ vào bộ đệm mlx — nhả ở đây là an toàn tuyệt đối.
            mx_.clear_cache()
