"""
LEVELS ĐO TỪ ẢNH — tự cân ba chế độ (HM-RT-10) + ống hút đen / xám / trắng (HM-RT-11).

==========================================================================================
LUẬT CỦA MỌI NÚT TỰ ĐỘNG: CHỈ GHI VÀO THANH
==========================================================================================
Cùng luật với `auto.py` (đầu file): máy ĐO rồi trả về CON SỐ cho bốn bộ Levels sẵn có (RGB + R/G/B,
`params.LevelsParams`); app ghi chúng vào thanh trong MỘT bước undo, người dùng thấy thanh ở đâu và kéo lại
được. Không trường mới, không bước pipeline mới, không recipe mới — ảnh xuất là ảnh của thanh trượt.

==========================================================================================
ĐO Ở ĐÂU: ĐẦU VÀO CỦA LEVELS
==========================================================================================
Levels đứng sau đoạn Camera Raw trong `color.apply` (Levels → Curves → HSL…). Điểm đen/trắng phải đo trên
đúng thứ đi VÀO bảng Levels — cùng ba nguồn rẻ → đắt của «kéo trên ảnh» (`lay_mau.dau_vao_levels`: ảnh
nguồn khi đoạn không chạy · memo đoạn của phiên xem thử · tự tính). Đo trên ảnh ĐANG HIỆN là đo cả Levels
cũ lẫn Curves/HSL — bấm hai lần ra hai bộ số.

==========================================================================================
BA CHẾ ĐỘ TỰ CÂN (học Compositor, MIT — `Document/LevelsAutomatic.swift`; RawTherapee getAutoExp chỉ tham khảo)
==========================================================================================
  «tuong_phan»      đầu mút CHUNG: điểm đen = min của ba kênh, điểm trắng = max của ba kênh, cắt 0,1 % mỗi
                    đầu ⇒ bộ RGB. Giữ tỉ lệ giữa các kênh — không đổi màu.
  «mau»             đầu mút TỪNG KÊNH (cắt 0,1 %) ⇒ ba bộ R/G/B. Kéo điểm đen/trắng của từng kênh về 0/255 ⇒
                    khử ám ở hai đầu tông.
  «mau_trung_tong»  như «mau», rồi thêm gamma từng kênh làm vùng GẦN XÁM ở trung tông thành xám hẳn.

KHÁC Compositor ở chế độ thứ ba, CÓ SỐ ĐO (HM-RT-10): Compositor đặt gamma sao cho
trung bình từng kênh về 0,5. Trên ảnh chân dung studio đó là hai lỗi chồng nhau: (1) «trung bình = xám» là
giả định gray-world — da người chiếm phần lớn chủ thể và da KHÔNG xám, nên nó kéo da về lạnh; (2) đích 0,5
đổi ĐỘ SÁNG cả ảnh. Đo trên 14 ảnh demo đúng màu: ΔE da trung vị 11,8 (tới 31,6), ΔL* da −3,7 … −10,9; trên
ảnh bị ám tổng hợp nó KHÔNG khử được ám (ΔE da 10,9 → 10,3–13,4). SKY làm như «Snap Neutral Midtones» của
Photoshop: tìm các pixel GẦN XÁM ở trung tông (C* < `TRUNG_TINH_C` sau khi cân đầu mút), lấy trung bình của
chúng, rồi đặt gamma từng kênh cho màu ấy thành xám ĐÚNG ĐỘ SÁNG của nó — cùng một phép với ống hút xám
(`gamma_trung_tinh`). Không có vùng như thế ⇒ chỉ cân đầu mút, kèm cờ `trungTinh: false` (app nói ra).

MẶT NẠ CHỦ THỂ, MỀM: histogram có trọng số `san + (1 − san)·alpha` (Compositor: trọng số = độ phủ vùng chọn).
Alpha = matte BiRefNet NẾU ĐÃ CÓ (không bao giờ kích model lạnh 9 giây — `pipeline.subject_at(compute=False)`,
bảy chốt 08/08), không thì mặt phẳng «không phải nền» của segmenter 256² (`segment.segment`, ~138 ms, mượn của
phiên nếu phiên đã tính). Sàn nền `SAN_NEN` có số đo ngay ở hằng: phông studio sáng/màu KHÔNG được định
điểm trắng của chủ thể, nhưng cũng không được biến mất hẳn — chủ thể không có pixel trắng thật (vest tối, cận
mặt) mà bỏ hẳn nền là kéo highlight da thành trắng.

==========================================================================================
ỐNG HÚT (HM-RT-11) — Compositor `LevelsAutomatic.swift:39-60`, lấy mẫu TRUNG BÌNH Ô qua cửa của TAT
==========================================================================================
  «den»    điểm đen từng kênh = giá trị mẫu (≤ điểm trắng − 1); đầu ra kênh về 0/255.
  «trang»  điểm trắng từng kênh = giá trị mẫu (≥ điểm đen + 1); đầu ra kênh về 0/255.
  «xam»    gamma từng kênh = ln f / ln τ, f = vị trí mẫu giữa điểm đen/trắng của kênh, τ = độ sáng Rec.709 của
           (f_R, f_G, f_B) ⇒ mẫu ra XÁM ĐÚNG ĐỘ SÁNG CỦA NÓ (Compositor: τ = 0,5 — nhảy độ sáng; xem trên).
Bộ RGB chung GIỮ NGUYÊN: nó áp đều ba kênh sau bộ kênh nên không phá tính trung tính vừa đặt.
"""
from __future__ import annotations

import time
from pathlib import Path

import cv2
import numpy as np

#: Ba chế độ tự cân — thứ tự nút trên UI (`app/src/lib/levelsXepChong.ts` · `LEVELS_AUTO_MODES`, gate so).
CHE_DO = ("tuong_phan", "mau", "mau_trung_tong")
#: Ba loại ống hút.
DIEM_ONG_HUT = ("den", "xam", "trang")
#: Tỉ lệ cắt mỗi đầu histogram — 0,1 % (Compositor, Photoshop mặc định).
CAT_DAU = 0.001
#: Dải gamma GHI ĐƯỢC — bằng dải thanh Gamma của app (hàng Gamma của `ColorPanel.LEVELS_THANH`; gate so với bảng
#: sinh `app/src/lib/thanhCong.sinh.ts`). Engine kẹp rộng hơn (0,10 … 10,0 trong `tonecurve._levels_map`), nhưng số
#: máy ghi phải nằm được trên thanh.
GAMMA_MIN = 0.10
GAMMA_MAX = 4.00
#: Sàn trọng số của NỀN trong histogram có mặt nạ (0 = chỉ chủ thể, 1 = cả ảnh). Đo 14 ảnh demo chân dung (chủ
#: thể ~70 % khung): sàn 0 / 0,25 / 0,5 / cả ảnh cho ΔE da như nhau trong 0,05 ở cả ba chế độ — 0,25 giữ cho phông
#: vẫn góp một phần khi chủ thể không có điểm trắng thật (vest tối, cận mặt), mà không định thay chủ thể.
SAN_NEN = 0.25
#: Trọng số chủ thể dưới mức này (tỉ lệ khung) ⇒ coi như không có mặt nạ (đo cả ảnh): segmenter trả gần rỗng
#: trên ảnh không người (sản phẩm, phong cảnh) — một «mặt nạ» 0,3 % khung là đo trên nhiễu.
CHU_THE_TOI_THIEU = 0.02
#: Vùng TRUNG TÍNH của chế độ «mau_trung_tong»: C* (Lab, sau khi cân đầu mút) dưới ngưỡng, độ sáng trong dải
#: trung tông, và đủ nhiều (tỉ lệ trọng số) — không thì bỏ phần gamma. NGƯỠNG CHẶT CÓ SỐ ĐO (14 ảnh demo):
#: C* < 8 ⇒ ảnh ĐÚNG màu bị đổi ΔE da trung vị 7,3 (phông hồng-trắng của studio lọt vào «trung tính»);
#: C* < 5 ⇒ 6,2; C* < 3 + trung tông 0,30–0,80 ⇒ 2,9 (chế độ «mau» 2,45). Nên chế độ này chỉ KHỬ NỐT ám nhẹ còn
#: lại trên vùng đã gần xám; ám nặng ở trung tông (thẻ xám bị ám) là việc của ống hút xám.
TRUNG_TINH_C = 3.0
TRUNG_TINH_Y = (0.30, 0.80)
TRUNG_TINH_TOI_THIEU = 0.005
#: Cạnh dài ảnh tìm vùng trung tính (Lab trên 512 px ~ vài ms; vùng trung tính là vùng rộng, không cần nét).
_CANH_TRUNG_TINH = 512
#: Hệ số độ sáng Rec.709 theo thứ tự R, G, B (cùng số với `color._LUMA_BGR`, đảo thứ tự).
_LUMA_RGB = (0.2126, 0.7152, 0.0722)
#: Số lẻ của gamma máy ghi. Ba, không phải hai như ô số của thanh (`toFixed(2)`): làm tròn 0,01 để lại C* ~0,36 trên
#: vùng xám vừa khử ám nhẹ (đo trong gate: 1,31 → 0,36); 0,001 ⇒ < 0,1. Thanh vẫn hiện hai số lẻ.
_SO_LE_GAMMA = 3
_KENH = ("r", "g", "b")


# =================================================================================================
# Bộ số
# =================================================================================================

def bo_dong_nhat() -> dict:
    """Năm số của một bộ Levels đồng nhất (cùng mặc định `params.LevelsKenh`)."""
    return {"in_black": 0.0, "in_white": 255.0, "gamma": 1.0, "out_black": 0.0, "out_white": 255.0}


def levels_rong() -> dict:
    """Cả nhóm Levels ở mặc định, dạng dict — khuôn mà route trả về (app ghi nguyên nhóm)."""
    return {**bo_dong_nhat(), "channel": "rgb", "r": bo_dong_nhat(), "g": bo_dong_nhat(), "b": bo_dong_nhat()}


def gamma_trung_tinh(f: tuple[float, float, float]) -> tuple[list[float], float, bool] | None:
    """
    Gamma từng kênh làm màu ở vị trí `f` = (f_R, f_G, f_B) — mỗi số ∈ (0, 1), vị trí GIỮA điểm đen và trắng của
    kênh — thành xám ĐÚNG ĐỘ SÁNG của nó: τ = Rec.709(f), γ_c = ln f_c / ln τ ⇒ f_c^(1/γ_c) = τ.

    Trả `(gamma ba kênh, τ, cham_tran)` — `cham_tran` = có kênh bị kẹp vào `[GAMMA_MIN, GAMMA_MAX]` (mẫu chưa
    xám hẳn). `None` khi một kênh nằm ngoài (0, 1) mở (mẫu đã chạm điểm đen/trắng — không gamma nào kéo được).
    MỘT phép cho cả ống hút xám lẫn tự cân «mau_trung_tong».
    """
    if not all(np.isfinite(v) and 0.004 < v < 0.996 for v in f):
        return None
    tau = float(sum(k * v for k, v in zip(_LUMA_RGB, f)))
    gam, cham = [], False
    for v in f:
        g = float(np.log(v) / np.log(tau))
        if g < GAMMA_MIN or g > GAMMA_MAX:
            cham = True
        gam.append(float(np.clip(g, GAMMA_MIN, GAMMA_MAX)))
    return gam, tau, cham


# =================================================================================================
# Histogram có trọng số + tự cân
# =================================================================================================

def bieu_do(bgr: np.ndarray, w: np.ndarray | None = None) -> np.ndarray:
    """
    Histogram 256 bin của ba kênh, thứ tự R, G, B, (3, 256) float64. `w` = trọng số từng pixel (cùng khổ,
    0..1) hoặc None (đếm đều). Bin k = giá trị làm tròn về thang 8 bit (0..255) — cùng thang của thanh Levels.
    """
    a = np.asarray(bgr, dtype=np.float32)
    idx = cv2.convertScaleAbs(np.clip(a, 0.0, 1.0), alpha=255.0)   # làm tròn + kẹp, u8
    ww = None if w is None else np.asarray(w, dtype=np.float64).ravel()
    return np.stack([np.bincount(idx[..., c].ravel(), weights=ww, minlength=256)[:256].astype(np.float64)
                     for c in (2, 1, 0)])


def _dau_mut(h: np.ndarray) -> tuple[float, float] | None:
    """Điểm đen/trắng của MỘT kênh: bin đầu tiên (từ mỗi phía) mà tổng tích luỹ vượt `CAT_DAU` tổng. None nếu rỗng
    hoặc lo ≥ hi (ảnh một màu)."""
    tong = float(h.sum())
    if not tong > 0:
        return None
    nguong = tong * CAT_DAU
    lo = int(np.argmax(np.cumsum(h) > nguong))
    hi = 255 - int(np.argmax(np.cumsum(h[::-1]) > nguong))
    return (float(lo), float(hi)) if lo < hi else None


def _ap_dau_mut(v: np.ndarray, lo: float, hi: float) -> np.ndarray:
    """Phần tuyến tính của `tonecurve._levels_map` (gamma 1, đầu ra 0/255) — chỉ để ĐO vùng trung tính."""
    return np.clip((v - lo / 255.0) / max((hi - lo) / 255.0, 1.0 / 255.0), 0.0, 1.0)


def vung_trung_tinh(bgr: np.ndarray, w: np.ndarray | None, dau: dict) -> tuple[float, float, float] | None:
    """
    Màu trung bình (f_R, f_G, f_B, SAU khi cân đầu mút `dau`) của vùng GẦN TRUNG TÍNH ở trung tông, có trọng số.
    None khi vùng ấy nhỏ hơn `TRUNG_TINH_TOI_THIEU` tổng trọng số.
    """
    from . import core
    h, wd = bgr.shape[:2]
    sc = min(1.0, _CANH_TRUNG_TINH / max(h, wd))
    nho = cv2.resize(bgr, (max(1, int(wd * sc)), max(1, int(h * sc))), interpolation=cv2.INTER_AREA) if sc < 1 else bgr
    tn = None if w is None else (cv2.resize(w, (nho.shape[1], nho.shape[0]), interpolation=cv2.INTER_AREA)
                                 if sc < 1 else w)
    f = np.empty_like(nho, dtype=np.float32)
    for c_bgr, ten in ((2, "r"), (1, "g"), (0, "b")):
        lo, hi = dau[ten]
        f[..., c_bgr] = _ap_dau_mut(nho[..., c_bgr].astype(np.float32), lo, hi)
    lab = core.to_lab(f)
    c_star = np.hypot(lab[..., 1], lab[..., 2])
    y = f[..., 2] * _LUMA_RGB[0] + f[..., 1] * _LUMA_RGB[1] + f[..., 0] * _LUMA_RGB[2]
    chon = (c_star < TRUNG_TINH_C) & (y > TRUNG_TINH_Y[0]) & (y < TRUNG_TINH_Y[1])
    tw = np.ones(chon.shape, np.float64) if tn is None else tn.astype(np.float64)
    tong = float(tw.sum())
    wc = tw * chon
    s = float(wc.sum())
    if not tong > 0 or s < TRUNG_TINH_TOI_THIEU * tong:
        return None
    return tuple(float((f[..., c] * wc).sum() / s) for c in (2, 1, 0))   # type: ignore[return-value]


def goi_y(hist: np.ndarray, che_do: str, *, anh: np.ndarray | None = None,
          w: np.ndarray | None = None) -> dict:
    """
    Cả nhóm Levels (dict, `levels_rong()` + số đo) cho chế độ `che_do` từ histogram `hist` (3, 256) R/G/B.
    «mau_trung_tong» cần thêm ẢNH (`anh`, BGR 0..1) + trọng số `w` để tìm vùng trung tính; thiếu ⇒ như «mau».
    Khoá phụ `_khongTrungTinh` (chỉ «mau_trung_tong») = không tìm được vùng trung tính.
    """
    if che_do not in CHE_DO:
        raise ValueError(f"chế độ lạ: {che_do!r}")
    out = levels_rong()
    dau = {ten: _dau_mut(hist[i]) for i, ten in enumerate(_KENH)}
    if che_do == "tuong_phan":
        co = [d for d in dau.values() if d is not None]
        if co:
            lo, hi = min(d[0] for d in co), max(d[1] for d in co)
            if lo < hi:
                out["in_black"], out["in_white"] = lo, hi
        return out
    for ten, d in dau.items():
        if d is not None:
            out[ten]["in_black"], out[ten]["in_white"] = d
    if che_do == "mau_trung_tong":
        mau = None
        if anh is not None and all(d is not None for d in dau.values()):
            mau = vung_trung_tinh(anh, w, dau)          # type: ignore[arg-type]
        kq = gamma_trung_tinh(mau) if mau is not None else None
        if kq is None:
            out["_khongTrungTinh"] = True
        else:
            for ten, g in zip(_KENH, kq[0]):
                out[ten]["gamma"] = round(g, _SO_LE_GAMMA)
    return out


# =================================================================================================
# Mặt nạ chủ thể (mềm)
# =================================================================================================

def mat_na_tu_truong(sf, shape: tuple) -> np.ndarray | None:
    """«Không phải nền» của segmenter (mặt + da người + tóc + vải + vật cầm), float32 0..1 ở khổ `shape`."""
    if sf is None:
        return None
    tong = sf.face + sf.body + sf.hair
    for extra in (getattr(sf, "clothes", None), getattr(sf, "others", None)):
        if extra is not None:
            tong = tong + extra
    tong = np.clip(tong, 0.0, 1.0).astype(np.float32)
    return cv2.resize(tong, (int(shape[1]), int(shape[0])), interpolation=cv2.INTER_LINEAR)


def trong_so(alpha: np.ndarray | None, san: float = SAN_NEN) -> np.ndarray | None:
    """Trọng số histogram `san + (1 − san)·alpha`; None (đếm đều) khi không có mặt nạ hoặc chủ thể quá nhỏ."""
    if alpha is None or float(alpha.mean()) < CHU_THE_TOI_THIEU:
        return None
    return (san + (1.0 - san) * np.clip(alpha, 0.0, 1.0)).astype(np.float32)


def mat_na_chu_the(path: str | Path, anh: np.ndarray, max_size: int | None = None) -> tuple[np.ndarray | None, str]:
    """
    Alpha chủ thể ở khổ `anh` + nguồn: «matte» (BiRefNet đã có — không bao giờ tự dựng) · «phien» (segmenter của
    phiên xem thử — tính một lần rồi giữ trong phiên) · «phan-vung» (không có phiên: tính tại chỗ, không giữ) ·
    «khong» (không dựng được).
    """
    from . import pipeline, segment
    h, w = anh.shape[:2]
    try:
        coarse = pipeline.subject_at(path, compute=False)
    except Exception:
        coarse = None
    if coarse is not None:
        a = np.asarray(coarse, dtype=np.float32)
        if a.ndim == 3:
            a = a[..., 0]
        if a.max() > 1.5:
            a = a / 255.0
        return cv2.resize(a, (w, h), interpolation=cv2.INTER_LINEAR), "matte"
    kho = int(max_size) if max_size else pipeline.PREVIEW_MAX
    with pipeline._SESSION_LOCK:
        s = pipeline._SESSIONS.get((str(path), kho, False))
    # Phiên đang mở ⇒ `Session.skinfield` (lười, tính MỘT lần rồi giữ — cùng khế ước «ai cần mới trả» của cọ rà
    # phông; `backdrop` tái dùng nó trùng từng pixel, đo 02/08). Đo 24/09 @1600, máy tải ~30: lần bấm đầu ~0,5 s
    # (segmenter), các lần sau 34–56 ms. Khổ phiên = khổ `anh` (cùng `max_size`).
    sf = s.skinfield if s is not None and getattr(s, "bgr", None) is not None and s.bgr.shape[:2] == (h, w) else None
    if sf is not None:
        return mat_na_tu_truong(sf, (h, w)), "phien"
    sf = segment.segment(np.clip(anh, 0.0, 1.0))
    if sf is not None:
        return mat_na_tu_truong(sf, (h, w)), "phan-vung"
    return None, "khong"


# =================================================================================================
# Ống hút
# =================================================================================================

def _bo(lv, ten: str) -> dict:
    k = getattr(lv, ten, None)
    if k is None:
        return bo_dong_nhat()
    return {f: float(getattr(k, f)) for f in ("in_black", "in_white", "gamma", "out_black", "out_white")}


def ong_hut(lv, mau_rgb: tuple[float, float, float], diem: str) -> dict:
    """
    Nhóm Levels MỚI sau một cú ống hút `diem` ∈ den/xam/trang trên mẫu `mau_rgb` (R, G, B ở ĐẦU VÀO Levels, 0..1).
    `lv` = `LevelsParams` hiện tại (app gửi dạng ĐÃ CHUẨN HOÁ — bộ cũ đã dời sang bộ kênh). Bộ chung + `channel`
    chép nguyên; chỉ ba bộ kênh đổi.

        ok true   {"levels": {...}, "canhBao": [...]}      canhBao: «cham-tran» (xám: gamma bị kẹp)
        ok false  {"lyDo": "ngoai-dai"}                     xám: mẫu đã chạm điểm đen/trắng của một kênh
    """
    if diem not in DIEM_ONG_HUT:
        raise ValueError(f"ống hút lạ: {diem!r}")
    out = {f: float(getattr(lv, f)) for f in ("in_black", "in_white", "gamma", "out_black", "out_white")}
    out["channel"] = str(getattr(lv, "channel", "rgb") or "rgb")
    bo = {ten: _bo(lv, ten) for ten in _KENH}
    canh_bao: list[str] = []
    if diem == "xam":
        f = tuple((mau_rgb[i] * 255.0 - bo[ten]["in_black"]) / max(bo[ten]["in_white"] - bo[ten]["in_black"], 1.0)
                  for i, ten in enumerate(_KENH))
        kq = gamma_trung_tinh(f)                                   # type: ignore[arg-type]
        if kq is None:
            return {"ok": False, "lyDo": "ngoai-dai"}
        for ten, g in zip(_KENH, kq[0]):
            bo[ten]["gamma"] = round(g, _SO_LE_GAMMA)
        if kq[2]:
            canh_bao.append("cham-tran")
    else:
        for i, ten in enumerate(_KENH):
            v = float(np.clip(mau_rgb[i], 0.0, 1.0)) * 255.0
            if diem == "den":
                bo[ten]["in_black"] = round(float(np.clip(v, 0.0, bo[ten]["in_white"] - 1.0)), 1)
            else:
                bo[ten]["in_white"] = round(float(np.clip(v, bo[ten]["in_black"] + 1.0, 255.0)), 1)
    for ten in _KENH:
        bo[ten]["out_black"], bo[ten]["out_white"] = 0.0, 255.0
    out.update(bo)
    return {"ok": True, "levels": out, "canhBao": canh_bao}


# =================================================================================================
# Cửa của route
# =================================================================================================

def levels_auto_file(path: str | Path, params: dict | None, che_do: str, max_size: int | None = None) -> dict:
    """`POST /levels/auto` — đầu vào Levels của ảnh (mượn memo phiên nếu khớp), mặt nạ chủ thể, histogram, gợi ý."""
    from . import lay_mau, pipeline
    from .params import RetouchParams
    t0 = time.perf_counter()
    p = RetouchParams.from_dict(params) if params else RetouchParams()
    anh, nguon = lay_mau.dau_vao_levels(path, p, pipeline._tuning(), max_size)
    alpha, mat_na = mat_na_chu_the(path, anh, max_size)
    w = trong_so(alpha)
    if w is None:
        mat_na = "ca-anh" if mat_na != "khong" else "khong"
    lv = goi_y(bieu_do(anh, w), che_do, anh=anh, w=w)
    khong_tt = bool(lv.pop("_khongTrungTinh", False))
    out = {"ok": True, "cheDo": che_do, "levels": lv, "matNa": mat_na, "nguon": nguon,
           "ms": round((time.perf_counter() - t0) * 1000.0, 1)}
    if che_do == "mau_trung_tong":
        out["trungTinh"] = not khong_tt
    return out


def levels_pick_file(path: str | Path, params: dict | None, x: float, y: float, r: float, diem: str,
                     max_size: int | None = None) -> dict:
    """`POST /levels/pick` — trung bình ô tròn ở đầu vào Levels (hình học ô chung `lay_mau._o_tron`) rồi `ong_hut`."""
    from . import lay_mau, pipeline
    from .params import RetouchParams
    t0 = time.perf_counter()
    p = RetouchParams.from_dict(params) if params else RetouchParams()
    anh, nguon = lay_mau.dau_vao_levels(path, p, pipeline._tuning(), max_size)
    px = lay_mau._o_tron(anh, float(x), float(y), float(r))
    if px is None:
        out: dict = {"ok": False, "lyDo": "ngoai-anh"}
    else:
        m = px.astype(np.float64).mean(axis=0)
        mau = (float(m[2]), float(m[1]), float(m[0]))
        out = ong_hut(p.levels, mau, diem)
        out["mau"] = [round(v, 5) for v in mau]
        out["nguon"] = nguon
    out["ms"] = round((time.perf_counter() - t0) * 1000.0, 1)
    return out
