#!/usr/bin/env python3
"""
BÀN ĐO HM-RT-33 — «giải RAW có tự làm cháy vùng sáng NGAY khâu mở file không?» (pha 0, ĐO TRƯỚC).

    engine/.venv/bin/python engine/bench/do_raw_vaisang.py            # bảy cấu hình rawpy (pha 0)
    engine/.venv/bin/python engine/bench/do_raw_vaisang.py --vai      # đường mới `giai_ma_sau.raw_vai`, ba ngưỡng vai
    engine/.venv/bin/python engine/bench/do_raw_vaisang.py --json <đường dẫn>

RESULT: on the sample .CR3, 60.9 % of the highlight region clips to 255 while the sensor hits its ceiling on 0 %
⇒ the clipping comes from DECODING; the new path (shoulder 0.7) clips 0 %, highlight |ΔL*| vs the embedded JPEG
6.67 → 0.78, midtones unchanged.

CÂU HỎI. `core._imread_raw` gọi `raw.postprocess(use_camera_wb=True, output_bps=8, …)` và để
mặc định của rawpy/LibRaw: `no_auto_bright=False` (LibRaw kéo sáng cả ảnh sao cho 1 % pixel sáng
nhất CHẠM TRẦN — `auto_bright_thr` 0,01) và `highlight_mode=Clip`. Váy trắng/voan là đúng loại
vùng chiếm cỡ 1 % khung ⇒ nghi bị kẹp 255 trước khi người dùng chạm thanh nào.

BẢY CẤU HÌNH (cùng `use_camera_wb=True`, cùng sRGB, cùng AHD):
    A   hôm nay                                 (no_auto_bright=False · Clip)
    B   no_auto_bright=True                     (giữ phơi sáng đo của máy — ảnh tối hơn A)
    C   B + highlight_mode=Blend
    D   B + highlight_mode=Reconstruct (5)
    E   B + exp_shift=k + exp_preserve_highlights=1  — k = hệ số kéo sáng mà A tự áp (đo ở đây),
        tức TRÙNG độ sáng tông giữa với A nhưng vai sáng NÉN thay vì CẮT
    F   E + Blend
    G   A đọc 16-bit rồi lượng tử lại 8 — đối chứng: số 255 của A không do lượng tử 8-bit

SỐ ĐO (mỗi file × mỗi cấu hình):
    cay255   % pixel có ≥ 1 kênh = 255 trên CẢ ảnh
    cayR     % pixel có ≥ 1 kênh = 255 trong VÙNG SÁNG R (R = pixel mà A có kênh lớn nhất ≥ 250 —
             đúng chỗ ảnh hôm nay đã gần trần)
    gradR    năng lượng gradient TB trong R sau khi hạ −1 EV (ảnh về tuyến tính, × 0,5, về gamma)
             — vùng cháy phẳng ⇒ ≈ 0; chi tiết còn ⇒ > 0
    L50      trung vị L* (độ sáng tông giữa) — so với A để thấy «tối hơn bao nhiêu»
    dL_jpeg  |ΔL*| trung vị so với JPEG nhúng của CHÍNH file (Picture Style máy) — chỉ để tham khảo
    ms       thời gian giải mã đủ (một lượt, máy không tải nặng)

ĐỐI CHỨNG CẢM BIẾN. `sat%` = % điểm ảnh Bayer của R đã chạm trần CẢM BIẾN (`raw_image_visible ≥
white_level`) — phần ấy không cấu hình giải mã nào cứu được bằng dữ liệu thật (Reconstruct chỉ
«bịa» theo kênh còn sống). Vùng R mà `sat%` thấp mà A vẫn 255 ⇒ cháy là do khâu GIẢI MÃ.

ĐỐI CHỨNG DƯƠNG TỔNG HỢP (`--doichung`): ảnh phẳng ở mức cảm biến 50 % + một vệt 85 % — kéo sáng
tự động của A phải đẩy vệt lên trần (255), B/E phải để nó dưới trần. Không làm được điều này thì
phép đếm đang sai. (Không dựng được file RAW tổng hợp — LibRaw không ghi RAW — nên đối chứng này
chạy trên chính bộ lọc đường cong LibRaw mô phỏng; đối chứng thật là các file có `sat%` thấp.)

LƯU Ý CỠ MẪU: bốn file máy thật ở `engine/bench/raw/` (xem GHI-NGUON.md) — chỉ MỘT .CR3 và đó là
M50 chứ không phải R5m2. Đủ để chạy khô và ra chiều hướng; số kết luận cho váy cưới phải lấy
trên file .CR3 của Boss.
"""
from __future__ import annotations

import argparse
import io
import json
import sys
import time
from pathlib import Path

import cv2
import numpy as np

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))

import rawpy  # noqa: E402

RAW_DIR = ENGINE / "bench" / "raw"
FILES = ["canon_m50.CR3", "sony_a7m3.ARW", "nikon.NEF", "canon40d.CR2"]


def _decode(du_lieu: bytes, **kw) -> tuple[np.ndarray, float]:
    t = time.perf_counter()
    with rawpy.imread(io.BytesIO(du_lieu)) as raw:
        rgb = raw.postprocess(use_camera_wb=True, **kw)
    return rgb, (time.perf_counter() - t) * 1000.0


def _bt709_to_lin(x: np.ndarray) -> np.ndarray:
    """Gamma BT.709 (2.222, 4.5) — đường cong mặc định của rawpy — về tuyến tính."""
    x = np.clip(x, 0.0, 1.0)
    return np.where(x < 0.081, x / 4.5, ((x + 0.099) / 1.099) ** (1 / 0.45))


def _lin_to_bt709(x: np.ndarray) -> np.ndarray:
    x = np.clip(x, 0.0, 1.0)
    return np.where(x < 0.018, x * 4.5, 1.099 * np.power(x, 0.45) - 0.099)


def _lstar(rgb_u8: np.ndarray) -> np.ndarray:
    lab = cv2.cvtColor(rgb_u8, cv2.COLOR_RGB2LAB)
    return lab[..., 0].astype(np.float32) * (100.0 / 255.0)


def _grad_sau_ha(rgb: np.ndarray, mask: np.ndarray, maxv: float) -> float:
    """Năng lượng gradient TB (thang 0..255) trong `mask` sau khi hạ −1 EV."""
    x = rgb.astype(np.float32) / maxv
    ha = _lin_to_bt709(_bt709_to_lin(x) * 0.5)
    g = cv2.cvtColor((ha * 255.0).astype(np.float32), cv2.COLOR_RGB2GRAY)
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3)
    m = np.hypot(gx, gy)
    return float(m[mask].mean()) if mask.any() else 0.0


def _he_so_sang(a8: np.ndarray, b8: np.ndarray) -> float:
    """
    Hệ số tuyến tính A/B — LibRaw kéo sáng cả ảnh bằng MỘT hệ số (đường cong gamma dựng với
    trắng = ngưỡng 1 %), nên tỉ số tuyến tính trên pixel tông giữa (không cháy, không bóng) là hằng.
    """
    la = _bt709_to_lin(a8.astype(np.float32) / 255.0).mean(axis=2)
    lb = _bt709_to_lin(b8.astype(np.float32) / 255.0).mean(axis=2)
    m = (a8.max(axis=2) < 240) & (lb > 0.02) & (la > 0.02)
    if m.sum() < 1000:
        return 1.0
    return float(np.median(la[m] / lb[m]))


def _sat_cam_bien(du_lieu: bytes, h: int, w: int) -> np.ndarray:
    """Bản đồ «cảm biến đã chạm trần» thu về khổ ảnh ra (một điểm Bayer bão hoà ⇒ ô bão hoà)."""
    with rawpy.imread(io.BytesIO(du_lieu)) as raw:
        v = raw.raw_image_visible.astype(np.int32)
        wl = raw.camera_white_level_per_channel
        trần = int(min(wl)) if wl else int(raw.white_level)
        sat = (v >= int(trần * 0.98)).astype(np.uint8) * 255
        flip = raw.sizes.flip
    if sat.ndim == 3:                           # sRAW (40D) đã nội suy — không có Bayer
        sat = sat.max(axis=2)
    # Xoay như LibRaw xoay ảnh ra (flip 3/5/6) để trùng khung R.
    if flip == 3:
        sat = cv2.rotate(sat, cv2.ROTATE_180)
    elif flip == 5:
        sat = cv2.rotate(sat, cv2.ROTATE_90_COUNTERCLOCKWISE)
    elif flip == 6:
        sat = cv2.rotate(sat, cv2.ROTATE_90_CLOCKWISE)
    return cv2.resize(sat, (w, h), interpolation=cv2.INTER_AREA) > 0


def _jpeg_nhung(du_lieu: bytes) -> np.ndarray | None:
    try:
        with rawpy.imread(io.BytesIO(du_lieu)) as raw:
            th = raw.extract_thumb()
        if th.format == rawpy.ThumbFormat.JPEG:
            arr = cv2.imdecode(np.frombuffer(th.data, np.uint8), cv2.IMREAD_COLOR)
            return None if arr is None else cv2.cvtColor(arr, cv2.COLOR_BGR2RGB)
        if th.format == rawpy.ThumbFormat.BITMAP:
            return np.asarray(th.data)
    except Exception:                                          # noqa: BLE001
        return None
    return None


def do_file(p: Path) -> dict:
    du = p.read_bytes()
    kq: dict = {"file": p.name}
    A, msA = _decode(du, output_bps=8)
    B, msB = _decode(du, output_bps=8, no_auto_bright=True)
    k = _he_so_sang(A, B)
    kq["he_so_A"] = round(k, 3)
    k_e = float(np.clip(k, 0.25, 8.0))
    cfg = {
        "A": (A, msA, 255.0),
        "B": (B, msB, 255.0),
    }
    C, ms = _decode(du, output_bps=8, no_auto_bright=True, highlight_mode=rawpy.HighlightMode.Blend)
    cfg["C"] = (C, ms, 255.0)
    D, ms = _decode(du, output_bps=8, no_auto_bright=True, highlight_mode=rawpy.HighlightMode.Reconstruct(5))
    cfg["D"] = (D, ms, 255.0)
    E, ms = _decode(du, output_bps=8, no_auto_bright=True, exp_shift=k_e, exp_preserve_highlights=1.0)
    cfg["E"] = (E, ms, 255.0)
    F, ms = _decode(du, output_bps=8, no_auto_bright=True, exp_shift=k_e, exp_preserve_highlights=1.0,
                    highlight_mode=rawpy.HighlightMode.Blend)
    cfg["F"] = (F, ms, 255.0)
    G16, ms = _decode(du, output_bps=16)
    G = (G16.astype(np.float32) / 257.0 + 0.5).clip(0, 255).astype(np.uint8)
    cfg["G"] = (G, ms, 255.0)

    R = A.max(axis=2) >= 250
    kq["R%"] = round(100.0 * float(R.mean()), 3)
    h, w = A.shape[:2]
    try:
        sat = _sat_cam_bien(du, h, w)
        kq["sat%_trong_R"] = round(100.0 * float(sat[R].mean()), 2) if R.any() else 0.0
        kq["sat%_ca_anh"] = round(100.0 * float(sat.mean()), 3)
    except Exception as e:                                     # noqa: BLE001
        kq["sat%_trong_R"] = f"lỗi: {e}"
    jp = _jpeg_nhung(du)
    L_jp = None
    if jp is not None:
        kq["jpeg_nhung"] = f"{jp.shape[1]}×{jp.shape[0]}"
        if jp.shape[:2] != (h, w) and abs(jp.shape[1] / jp.shape[0] - w / h) < 0.02:
            L_jp = _lstar(cv2.resize(jp, (w // 4, h // 4), interpolation=cv2.INTER_AREA))
        elif jp.shape[:2] == (h, w):
            L_jp = _lstar(cv2.resize(jp, (w // 4, h // 4), interpolation=cv2.INTER_AREA))
    L50_A = float(np.median(_lstar(A)))
    for ten, (img, ms, maxv) in cfg.items():
        chay = img.max(axis=2) >= 255
        dong = {
            "cay255%": round(100.0 * float(chay.mean()), 3),
            "cayR%": round(100.0 * float(chay[R].mean()), 2) if R.any() else 0.0,
            "gradR": round(_grad_sau_ha(img, R, maxv), 3),
            "L50": round(float(np.median(_lstar(img))), 2),
            "ms": round(ms, 0),
        }
        dong["dL50_vs_A"] = round(dong["L50"] - L50_A, 2)
        if L_jp is not None:
            Li = _lstar(cv2.resize(img, (w // 4, h // 4), interpolation=cv2.INTER_AREA))
            dong["dL_jpeg"] = round(float(np.median(np.abs(Li - L_jp))), 2)
        kq[ten] = dong
    return kq


def doi_chung() -> dict:
    """
    Đối chứng dương tổng hợp: mô phỏng đúng phép kéo sáng tự động của LibRaw (trắng = ngưỡng 1 %)
    trên một ảnh tuyến tính 50 % + vệt 85 % chiếm 0,8 % khung. A phải đẩy vệt lên 255; B không.
    """
    lin = np.full((400, 500), 0.50, np.float32)
    lin[:4, :] = 0.85                                          # 2 000 / 200 000 = 1,0 % — chạm ngưỡng
    lin[4:8, :200] = 0.80
    thr = np.quantile(lin, 0.99)
    a = _lin_to_bt709(np.clip(lin / thr, 0, 1))
    b = _lin_to_bt709(np.clip(lin, 0, 1))
    return {"A_vet_255": bool((np.round(a[:4] * 255) >= 255).all()),
            "B_vet_duoi_tran": bool((np.round(b[:4] * 255) < 255).all())}


def do_vai(p: Path, nguong: list[float]) -> dict:
    """
    Đường MỚI `giai_ma_sau.raw_vai` (một lần giải 16-bit tuyến tính + vai sáng) so với A, ở vài
    ngưỡng vai. Số: % chạm trần (≥ 254,5/255) cả ảnh và trong R · lệch TB tông giữa so với A
    (pixel A < 220, thang 0..255 — phải ≈ 0: tông giữa không đổi) · ΔL50 · |ΔL*| với JPEG nhúng
    trên cả ảnh và trong R · ms (một lượt, gồm giải mã).
    """
    from retouch import core, giai_ma_sau

    du = p.read_bytes()
    t = time.perf_counter()
    A = core._imread_raw(p, cv2.IMREAD_COLOR, du)
    msA = (time.perf_counter() - t) * 1000
    Af = A.astype(np.float32) / 255.0
    R = A.max(axis=2) >= 250
    giua = A.max(axis=2) < 220
    h, w = A.shape[:2]
    jp = _jpeg_nhung(du)
    L_jp = None
    if jp is not None and abs(jp.shape[1] / jp.shape[0] - w / h) < 0.02:
        L_jp = _lstar(cv2.resize(jp, (w // 4, h // 4), interpolation=cv2.INTER_AREA))
    R4 = cv2.resize(R.astype(np.uint8), (w // 4, h // 4), interpolation=cv2.INTER_NEAREST) > 0
    kq: dict = {"file": p.name, "A_ms": round(msA), "R%": round(100 * float(R.mean()), 3)}

    def _dong(img_f: np.ndarray, ms: float) -> dict:
        u8 = np.clip(img_f * 255.0 + 0.5, 0, 255).astype(np.uint8)
        tran = img_f.max(axis=2) >= 254.5 / 255
        d = {"tran%": round(100 * float(tran.mean()), 3),
             "tranR%": round(100 * float(tran[R].mean()), 2) if R.any() else 0.0,
             "lech_giua": round(float(np.abs(img_f - Af).max(axis=2)[giua].mean() * 255), 3),
             "dL50": round(float(np.median(_lstar(u8[..., ::-1]))) - float(np.median(_lstar(A[..., ::-1]))), 2),
             "ms": round(ms)}
        if L_jp is not None:
            Li = _lstar(cv2.resize(u8[..., ::-1], (w // 4, h // 4), interpolation=cv2.INTER_AREA))
            d["dLjpg"] = round(float(np.median(np.abs(Li - L_jp))), 2)
            d["dLjpgR"] = round(float(np.median(np.abs(Li - L_jp)[R4])), 2) if R4.any() else 0.0
        return d

    kq["A"] = _dong(Af, msA)
    for ng in nguong:
        giai_ma_sau.VAI_NGUONG = ng
        _nen_goc = giai_ma_sau._nen_vai.__defaults__
        giai_ma_sau._nen_vai.__defaults__ = (ng,)
        t = time.perf_counter()
        H = giai_ma_sau.raw_vai(du)
        ms = (time.perf_counter() - t) * 1000
        giai_ma_sau._nen_vai.__defaults__ = _nen_goc
        kq[f"vai{ng}"] = _dong(H, ms)
    return kq


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", type=Path)
    ap.add_argument("--doichung", action="store_true")
    ap.add_argument("--vai", action="store_true", help="đo đường mới giai_ma_sau.raw_vai ở vài ngưỡng vai")
    a = ap.parse_args()
    if a.vai:
        ra = []
        for f in FILES:
            kq = do_vai(RAW_DIR / f, [0.7, 0.8, 0.9])
            ra.append(kq)
            print(f"\n== {f}  R={kq['R%']}%")
            for ten, d in kq.items():
                if isinstance(d, dict):
                    print(f"   {ten:7} {d}")
        if a.json:
            a.json.write_text(json.dumps(ra, ensure_ascii=False, indent=1))
        return
    out: dict = {"doi_chung": doi_chung()}
    print("đối chứng dương tổng hợp:", out["doi_chung"])
    if a.doichung:
        return
    out["files"] = []
    for f in FILES:
        p = RAW_DIR / f
        if not p.exists():
            print(f"THIẾU {p} — chạy engine/bench/lay_raw_mau.py")
            continue
        kq = do_file(p)
        out["files"].append(kq)
        print(f"\n== {f}  R={kq['R%']}%  sat%/R={kq.get('sat%_trong_R')}  hệ số A={kq['he_so_A']}"
              f"  jpeg nhúng {kq.get('jpeg_nhung', '—')}")
        print(f"   {'cfg':3} {'cay255%':>8} {'cayR%':>7} {'gradR':>7} {'L50':>6} {'ΔL50':>6} {'dLjpg':>6} {'ms':>6}")
        for ten in "ABCDEFG":
            d = kq[ten]
            print(f"   {ten:3} {d['cay255%']:8.3f} {d['cayR%']:7.2f} {d['gradR']:7.3f} {d['L50']:6.2f}"
                  f" {d['dL50_vs_A']:6.2f} {d.get('dL_jpeg', float('nan')):6.2f} {d['ms']:6.0f}")
    if a.json:
        a.json.write_text(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
