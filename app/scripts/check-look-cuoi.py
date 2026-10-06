#!/usr/bin/env python3
"""
GATE LOOK CƯỚI — `npm run check:lut:cuoi` (HM-FC-03 + HM-RT-27).

    engine/.venv/bin/python -u app/scripts/check-look-cuoi.py
    engine/.venv/bin/python -u app/scripts/check-look-cuoi.py --phakhong   # phép phá: thước PHẢI đỏ

Canh sáu lời hứa của `gen_look_cuoi.py` (đọc khối đầu file ấy trước):

  A · CÔNG THỨC — tám look đều qua các cửa chặn của `dung_params`; và các cửa ấy BIẾT SỦA (đối chứng
      âm: khoá gõ nhầm · thanh Clarity · HSL Luminance · nhóm «skin» đều phải bị từ chối).
  B · THEO TỪNG ĐIỂM ẢNH — nướng trên lưới xáo trộn thứ tự rồi trả thứ tự lại ⇒ trùng lưới thẳng
      (|Δ| ≤ `LECH_XAO_TOI_DA`). Đối chứng dương: công thức Clarity (vượt cửa A bằng tay) PHẢI lệch —
      phép thử này không mù với phép không gian.
  C · BẢNG HỢP LỆ — hữu hạn, trong [0, 1], và trục xám ĐƠN ĐIỆU (sáng hơn vào ⇒ không tối hơn ra):
      một look cưới đảo tông ở đâu đó là solarisation trên da.
  D · ĐĨA ↔ CÔNG THỨC — mỗi `vendor/luts/sky-cuoi/<tên>.cube` trùng TỪNG BYTE một lượt nướng mới;
      không file lạ. Kho `.cube` nằm ngoài git ⇒ pack rỗng (clone sạch) là ⊘ MỘT PHẦN, không phải ✓.
  E · ĐỘ TRUNG THỰC — ảnh thật + bảng màu tổng hợp, so «gọi thẳng `color.apply`» với HAI đường tra
      thật của app: `grading.apply_cube` (Retouch, ba tuyến tính) và `lut3d` của ffmpeg SIDECAR (Fast
      Cut, tứ diện). PSNR kênh tệ nhất ≥ 50 dB (ngưỡng đặc tả C9). Đối chứng dương: `.cube` đồng nhất
      nướng bằng cùng script ⇒ |Δ| = 0 qua `apply_cube`, và qua `lut3d` |Δ| ≤ 1 trên ≤ 1% điểm ảnh
      (xem «BỘ LƯỢNG TỬ CỦA LUT3D» dưới). Đối chứng âm: cùng look ghi SAI TRỤC (lam chạy nhanh nhất) ⇒
      PSNR phải rơi xa dưới ngưỡng — thước biết đỏ.

      BỘ LƯỢNG TỬ CỦA LUT3D — ĐO 24/09, KHÔNG PHẢI GIẢ ĐỊNH. `lut3d` 8-bit của ffmpeg CẮT CỤT phần lẻ
      (ép float → số nguyên) chứ không làm tròn: `.cube` đồng nhất cho Δ ∈ {0, 1} trên 0,0–0,6% điểm
      ảnh (74–80 dB), còn một LUT CÓ SẴN của kho (`seoul/After Hours 01`) qua `lut3d` so với cùng file qua
      `apply_cube` làm tròn thì dính trần 50,9–51,0 dB trên cả bốn ảnh — nửa số điểm ảnh lệch đúng một
      nấc, ở MỌI LUT. Nên vế Fast Cut so với `sàn(x·255)` (bộ lượng tử của chính đường ấy) để đo cái cần
      đo là LƯỚI; con số so-với-làm-tròn vẫn in ra bên cạnh cho người đọc thấy khoảng cách thật.
  F · DA — trên mặt nạ da (`faceparse`, EasyPortrait) của ảnh chân dung thật: look màu giữ sắc da
      trong ±`LECH_SAC_TOI_DA`° so với ảnh gốc; look đen trắng giữ độ rực da ≤ `DO_RUC_MONO_TOI_DA`.
      Model vắng ⇒ ⊘ MỘT PHẦN.

`--phakhong` (phép thử tay, đối chứng dương của CẢ gate): đọc `.cube` với trục đảo ở khối E ⇒ gate
PHẢI thoát khác 0.
"""
from __future__ import annotations

import hashlib
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gen_look_cuoi as G  # noqa: E402  (tự thêm engine/ vào sys.path)
from retouch import grading  # noqa: E402

ROOT = G.ROOT
SIDECAR = ROOT / "app" / "src-tauri" / "binaries" / "ffmpeg-aarch64-apple-darwin"
ANH = ROOT / "Asset Use For Testing"
#: Ảnh chân dung thật cho E và F — ba khung sáng khác nhau (phông ấm · phông xám · phông hồng).
ANH_DO = (
    ANH / "Test Image00001.png",
    ANH / "Test Image00004.png",
    ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_35.JPG",
)
#: Cạnh dài khi đo — khổ xem trước của Retouch cỡ này; đủ nhiều điểm ảnh da mà mỗi lượt vẫn < 1 s.
CANH_DO = 1024

#: Lưới xáo vs lưới thẳng. KHÔNG phải 0: đo 24/09 thấy 1,5e-5 ở look có đường cong tham số — một phép
#: SIMD trước đó lệch 1 ULP tuỳ vị trí phần tử, rồi bảng tra 65 536 nấc của `tonecurve` khuếch nó thành
#: đúng một nấc bảng (1/65 535 = 1,5e-5). Vẫn là phép theo-điểm-ảnh; 1e-4 = 1/40 mức u8. Phép KHÔNG GIAN
#: (đối chứng Clarity) lệch cỡ 1e-1 — cách ngưỡng ba bậc.
LECH_XAO_TOI_DA = 1e-4

NGUONG_DB = 50.0
#: Đối chứng âm (trục sai) phải rơi dưới mức này — xa hẳn ngưỡng, không phải «suýt đạt».
TRAN_DOI_CHUNG_AM_DB = 35.0
#: Sắc da (độ, trung bình vòng trên mặt nạ da) được lệch khỏi ảnh gốc bao nhiêu. Look ấm (Golden Hour,
#: Ivory Milk) CỐ Ý kéo da ấm lên vài độ; 10° là ranh «da đổi màu» chứ không phải «da ấm hơn».
LECH_SAC_TOI_DA = 10.0
#: Đen trắng: độ rực HSV trung bình trên da — 0 tuyệt đối là xám lạnh; look để 2/100 ấm bạc.
DO_RUC_MONO_TOI_DA = 0.08

loi: list[str] = []
dat: list[str] = []
bo: list[str] = []
dem = 0


def ok(dung: bool, msg: str, chi_tiet: str = "") -> None:
    global dem
    dem += 1
    if dung:
        print(f"  ✓ {msg}")
    else:
        print(f"  ✗ {msg}{(' — ' + chi_tiet) if chi_tiet else ''}")
        loi.append(msg)


def nhom(ten: str) -> None:
    print(f"\n─── {ten}")


def psnr_toi(a: np.ndarray, b: np.ndarray) -> float:
    """PSNR của kênh TỆ NHẤT, hai ảnh u8 cùng khổ. Trùng tuyệt đối ⇒ +∞."""
    kq = []
    for c in range(3):
        mse = float(np.mean((a[..., c].astype(np.float64) - b[..., c].astype(np.float64)) ** 2))
        kq.append(float("inf") if mse == 0 else 10.0 * np.log10(255.0 ** 2 / mse))
    return min(kq)


def u8(x: np.ndarray) -> np.ndarray:
    return np.clip(x * 255.0 + 0.5, 0, 255).astype(np.uint8)


def nap(p: Path) -> np.ndarray | None:
    im = cv2.imread(str(p), cv2.IMREAD_COLOR)
    if im is None:
        return None
    h, w = im.shape[:2]
    s = CANH_DO / max(h, w)
    if s < 1:
        im = cv2.resize(im, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA)
    return im


def bang_tong_hop() -> np.ndarray:
    """Bảng màu 512² u8: vòng sắc × độ sáng × độ rực + dải xám — phủ những chỗ ảnh da không tới."""
    n = 512
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / (n - 1)
    hsv = np.stack([x * 360.0, np.clip(1.4 - 1.4 * y, 0, 1), np.clip(0.15 + 1.7 * y, 0, 1)], -1)
    bgr = cv2.cvtColor(hsv.astype(np.float32), cv2.COLOR_HSV2BGR)
    bgr[:, :48] = x[:, :48, None] * 0 + y[:, :48, None]          # dải xám dọc bên trái
    return u8(np.clip(bgr, 0, 1))


def lut3d_ffmpeg(bgr_u8: np.ndarray, cube_text: str, tmp: Path) -> np.ndarray:
    """Đường Fast Cut: sidecar `lut3d=file=` trên PNG rgb24. Đường tạm KHÔNG dấu cách (luật sân LUT)."""
    vao, ra, cube = tmp / "vao.png", tmp / "ra.png", tmp / "lut.cube"
    cube.write_text(cube_text, encoding="utf-8")
    cv2.imwrite(str(vao), bgr_u8)
    subprocess.run([str(SIDECAR), "-v", "error", "-y", "-i", str(vao), "-vf", f"lut3d=file={cube}",
                    "-pix_fmt", "rgb24", str(ra)], check=True)
    out = cv2.imread(str(ra), cv2.IMREAD_COLOR)
    if out is None:
        raise RuntimeError("ffmpeg không ra ảnh")
    return out


def u8_cat(x: np.ndarray) -> np.ndarray:
    """Bộ lượng tử của `lut3d` 8-bit: CẮT CỤT (xem «BỘ LƯỢNG TỬ CỦA LUT3D» đầu file). `+1e-4` đỡ
    các giá trị nguyên đúng (k/255) khỏi rơi xuống k−1 vì sai số float32 của chính phép so."""
    return np.clip(np.floor(x * 255.0 + 1e-4), 0, 255).astype(np.uint8)


def cube_tu_van_ban(text: str, tmp: Path) -> grading.Cube:
    p = tmp / "retouch.cube"
    p.write_text(text, encoding="utf-8")
    c = grading.load_cube(p)
    if c is None:
        raise RuntimeError("load_cube từ chối file vừa nướng")
    return c


def van_ban_sai_truc(look: G.Look) -> str:
    """Đối chứng âm của E: cùng bảng, ghi LAM chạy nhanh nhất — cái sai kinh điển của bộ ghi `.cube`."""
    n = G.CO_LUOI
    rgb = G.nuong(G.dung_params(look.cong_thuc), n).reshape(n, n, n, 3)   # [b][g][r]
    return G.van_ban_cube(look, rgb.transpose(2, 1, 0, 3).reshape(-1, 3), n)


def main() -> int:
    pha = "--phakhong" in sys.argv
    t0 = time.time()
    print(f"GATE LOOK CƯỚI — {len(G.LOOKS)} look · lưới {G.CO_LUOI}³ · pack vendor/luts/{G.PACK_DIR}"
          + ("   [--phakhong: E đọc .cube trục đảo — gate PHẢI đỏ]" if pha else ""))

    # ══ A ═════════════════════════════════════════════════════════════════════════════════════════
    nhom("A · công thức qua các cửa chặn — và các cửa biết sủa")
    params = {}
    for look in G.LOOKS:
        try:
            params[look.ten] = G.dung_params(look.cong_thuc)
            ok(True, f"{look.ten} ({look.vi}) dựng được params")
        except ValueError as e:
            ok(False, f"{look.ten} dựng params", str(e))
    ok(len({lk.ten for lk in G.LOOKS}) == len(G.LOOKS) == 8, "đúng 8 look, tên file không trùng")
    for ten, ct in (("khoá gõ nhầm", {"color": {"temprature": 10}}),
                    ("thanh Clarity (đọc hàng xóm)", {"color": {"clarity": 30}}),
                    ("HSL Luminance (sai quanh trục xám)", {"hsl": {"orange": {"luminance": 10}}}),
                    ("nhóm «skin» (cần mặt)", {"skin": {"smooth": 40}})):
        try:
            G.dung_params(ct)
            ok(False, f"ĐỐI CHỨNG ÂM: {ten} phải bị từ chối", "dung_params nhận")
        except ValueError:
            ok(True, f"ĐỐI CHỨNG ÂM: {ten} bị từ chối")

    # ══ B ═════════════════════════════════════════════════════════════════════════════════════════
    nhom("B · theo từng điểm ảnh — xáo lưới rồi trả lại phải trùng")
    luoi = G.luoi_dong_nhat(G.CO_LUOI)
    phang = luoi.reshape(-1, 3)
    rng = np.random.default_rng(20260924)
    hoan = rng.permutation(phang.shape[0])
    nguoc = np.argsort(hoan)
    xao = phang[hoan].reshape(luoi.shape)

    def lech_xao(p) -> float:
        thang = G.ap_mau(luoi, p).reshape(-1, 3)
        tron = G.ap_mau(xao, p).reshape(-1, 3)[nguoc]
        return float(np.abs(thang - tron).max())

    for ten, p in params.items():
        d = lech_xao(p)
        ok(d <= LECH_XAO_TOI_DA, f"{ten}: lưới xáo ≡ lưới thẳng (max|Δ| = {d:.1e})")
    from retouch.params import RetouchParams
    d_kg = lech_xao(RetouchParams.from_dict({"color": {"clarity": 60}}))
    ok(d_kg > 100 * LECH_XAO_TOI_DA, f"ĐỐI CHỨNG DƯƠNG: Clarity 60 (vượt cửa A bằng tay) bị phép xáo bắt — max|Δ| = {d_kg:.3f}")

    # ══ C ═════════════════════════════════════════════════════════════════════════════════════════
    nhom("C · bảng hợp lệ: hữu hạn, trong [0,1], trục xám đơn điệu")
    n = G.CO_LUOI
    bang = {}
    for ten, p in params.items():
        rgb = G.nuong(p, n)
        bang[ten] = rgb
        xam = rgb[np.arange(n) * (1 + n + n * n)]                     # (i,i,i) trên lưới
        luma = xam @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
        doc = float(np.diff(luma).min())
        ok(bool(np.isfinite(rgb).all()) and rgb.min() >= 0 and rgb.max() <= 1,
           f"{ten}: {rgb.shape[0]} điểm hữu hạn trong [0,1]")
        ok(doc >= -1e-6, f"{ten}: trục xám đơn điệu (bước độ sáng nhỏ nhất {doc:+.4f})")

    # ══ D ═════════════════════════════════════════════════════════════════════════════════════════
    nhom(f"D · đĩa ↔ công thức (vendor/luts/{G.PACK_DIR})")
    tren_dia = sorted(G.PACK.glob("*.cube")) if G.PACK.is_dir() else []
    if not tren_dia:
        msg = (f"vendor/luts/{G.PACK_DIR} chưa có .cube (kho LUT nằm ngoài git) — "
               "chạy `engine/.venv/bin/python -u app/scripts/gen_look_cuoi.py`")
        print(f"⊘ BỎ QUA MỘT PHẦN — {msg}")
        bo.append("D")
    else:
        ten_look = {lk.ten for lk in G.LOOKS}
        for look in G.LOOKS:
            f = G.PACK / f"{look.ten}.cube"
            if not f.is_file():
                ok(False, f"{f.name} có trên đĩa", "thiếu — chạy gen_look_cuoi.py")
                continue
            moi = G.cube_cua(look).encode("utf-8")
            cu = f.read_bytes()
            ok(cu == moi, f"{f.name} trùng từng byte lượt nướng mới (sha {hashlib.sha256(cu).hexdigest()[:12]})",
               "công thức đã đổi mà chưa nướng lại")
        la = [f.name for f in tren_dia if f.stem not in ten_look]
        ok(not la, "không có .cube lạ trong pack", ", ".join(la))

    # ══ E ═════════════════════════════════════════════════════════════════════════════════════════
    nhom(f"E · độ trung thực — color.apply thẳng vs hai đường tra của app (ngưỡng {NGUONG_DB:.0f} dB)")
    anh = [(p.name, nap(p)) for p in ANH_DO if p.is_file()]
    anh = [(t, a) for t, a in anh if a is not None]
    if len(anh) < len(ANH_DO):
        print(f"⊘ BỎ QUA MỘT PHẦN — thiếu {len(ANH_DO) - len(anh)} ảnh chân dung thật; đo trên phần còn lại")
        bo.append("E-anh")
    anh.append(("bảng màu tổng hợp", bang_tong_hop()))
    co_ff = SIDECAR.is_file()
    if not co_ff:
        print(f"⊘ BỎ QUA MỘT PHẦN — không có sidecar ffmpeg ({SIDECAR.name}); chỉ đo đường Retouch")
        bo.append("E-ffmpeg")
    tmp = Path(tempfile.mkdtemp(prefix="look-cuoi-"))
    try:
        # Đối chứng dương: công thức RỖNG → bảng đồng nhất → cả hai đường trả đúng ảnh vào.
        dn = G.Look(ten="Identity", vi="đồng nhất", gu="—", cong_thuc={})
        van_dn = G.cube_cua(dn)
        c_dn = cube_tu_van_ban(van_dn, tmp)
        for ten_anh, a in anh[:1] + anh[-1:]:
            f = a.astype(np.float32) / 255.0
            d_rt = int(np.abs(u8(grading.apply_cube(f, c_dn)).astype(int) - a.astype(int)).max())
            ok(d_rt == 0, f"ĐỐI CHỨNG DƯƠNG: .cube đồng nhất qua apply_cube ⇒ |Δ| = {d_rt} ({ten_anh})")
            if co_ff:
                d = np.abs(lut3d_ffmpeg(a, van_dn, tmp).astype(int) - a.astype(int))
                ti_le = float((d.max(-1) > 0).mean())
                ok(int(d.max()) <= 1 and ti_le <= 0.01,
                   f"ĐỐI CHỨNG DƯƠNG: .cube đồng nhất qua lut3d ⇒ |Δ| ≤ {int(d.max())} trên {ti_le * 100:.2f}% điểm ảnh ({ten_anh})")

        bang_so = []
        for look in G.LOOKS:
            p = params.get(look.ten)
            if p is None:
                continue
            van = van_ban_sai_truc(look) if pha else G.van_ban_cube(look, bang[look.ten])
            c = cube_tu_van_ban(van, tmp)
            thap_rt, thap_ff, thap_ff_tron = float("inf"), float("inf"), float("inf")
            for _ten_anh, a in anh:
                f = a.astype(np.float32) / 255.0
                that_f = np.clip(G.ap_mau(f, p), 0, 1)
                thap_rt = min(thap_rt, psnr_toi(u8(np.clip(grading.apply_cube(f, c), 0, 1)), u8(that_f)))
                if co_ff:
                    ra = lut3d_ffmpeg(a, van, tmp)
                    thap_ff = min(thap_ff, psnr_toi(ra, u8_cat(that_f)))
                    thap_ff_tron = min(thap_ff_tron, psnr_toi(ra, u8(that_f)))
            bang_so.append((look.ten, thap_rt, thap_ff))
            ok(thap_rt >= NGUONG_DB, f"{look.ten}: Retouch apply_cube ≥ {NGUONG_DB:.0f} dB (tệ nhất {thap_rt:.1f})")
            if co_ff:
                ok(thap_ff >= NGUONG_DB,
                   f"{look.ten}: Fast Cut lut3d ≥ {NGUONG_DB:.0f} dB (tệ nhất {thap_ff:.1f}; "
                   f"so với làm tròn {thap_ff_tron:.1f} — trần cắt cụt của lut3d)")

        # Đối chứng âm: trục đảo phải rơi xa dưới ngưỡng trên cả hai đường.
        look0 = G.LOOKS[5]                                   # Golden Hour — lệch R/B rõ nhất
        van_sai = van_ban_sai_truc(look0)
        c_sai = cube_tu_van_ban(van_sai, tmp)
        a = anh[0][1]
        f = a.astype(np.float32) / 255.0
        that = u8(G.ap_mau(f, params[look0.ten]))
        s_rt = psnr_toi(u8(np.clip(grading.apply_cube(f, c_sai), 0, 1)), that)
        ok(s_rt < TRAN_DOI_CHUNG_AM_DB, f"ĐỐI CHỨNG ÂM: {look0.ten} ghi sai trục ⇒ apply_cube tụt {s_rt:.1f} dB")
        if co_ff:
            s_ff = psnr_toi(lut3d_ffmpeg(a, van_sai, tmp), u8_cat(np.clip(G.ap_mau(f, params[look0.ten]), 0, 1)))
            ok(s_ff < TRAN_DOI_CHUNG_AM_DB, f"ĐỐI CHỨNG ÂM: {look0.ten} ghi sai trục ⇒ lut3d tụt {s_ff:.1f} dB")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    # ══ F ═════════════════════════════════════════════════════════════════════════════════════════
    nhom(f"F · da — sắc da lệch ≤ {LECH_SAC_TOI_DA:.0f}° (look màu), độ rực ≤ {DO_RUC_MONO_TOI_DA} (đen trắng)")
    try:
        from retouch import faceparse
        co_model = faceparse.is_available()
    except Exception:  # noqa: BLE001 — thiếu onnxruntime/model là ⊘, không phải ✗
        co_model = False
    chan_dung = [(t, a) for t, a in anh if t != "bảng màu tổng hợp"]
    if not co_model or not chan_dung:
        print("⊘ BỎ QUA MỘT PHẦN — không có model faceparse hoặc ảnh chân dung; khối F không đo")
        bo.append("F")
    else:
        def sac(bgr: np.ndarray, m: np.ndarray) -> tuple[float, float, float]:
            hsv = cv2.cvtColor(np.clip(bgr, 0, 1).astype(np.float32), cv2.COLOR_BGR2HSV)
            w = m * (hsv[..., 1] > 0.03)
            g = np.deg2rad(hsv[..., 0])
            h = float(np.rad2deg(np.arctan2((w * np.sin(g)).sum(), (w * np.cos(g)).sum())) % 360)
            return h, float((m * hsv[..., 1]).sum() / m.sum()), float((m * hsv[..., 2]).sum() / m.sum())

        print("    ảnh                  | " + " | ".join(f"{lk.ten[:11]:>11}" for lk in G.LOOKS))
        for ten_anh, a in chan_dung:
            f = a.astype(np.float32) / 255.0
            m = faceparse.skin_alpha(f)
            if m is None or float(m.sum()) < 500:
                print(f"⊘ BỎ QUA MỘT PHẦN — {ten_anh}: mặt nạ da rỗng")
                bo.append(f"F-{ten_anh}")
                continue
            h0, _s0, _v0 = sac(f, m)
            cot = []
            for look in G.LOOKS:
                h, s, _v = sac(G.ap_mau(f, params[look.ten]), m)
                mono = look.cong_thuc.get("color", {}).get("saturation") == -100
                if mono:
                    cot.append(f"rực {s:.3f}")
                    ok(s <= DO_RUC_MONO_TOI_DA, f"{ten_anh} · {look.ten}: độ rực da {s:.3f}", "đen trắng mà da còn màu")
                else:
                    dh = (h - h0 + 180.0) % 360.0 - 180.0
                    cot.append(f"{dh:+6.1f}°")
                    ok(abs(dh) <= LECH_SAC_TOI_DA, f"{ten_anh} · {look.ten}: sắc da {h0:.1f}° → {h:.1f}° ({dh:+.1f}°)")
            print(f"    {ten_anh[:20]:<20} | " + " | ".join(f"{c:>11}" for c in cot))

    # ══ KẾT ═══════════════════════════════════════════════════════════════════════════════════════
    print(f"\n{time.time() - t0:.1f} s")
    if loi:
        print(f"✗ {len(loi)}/{dem} phép đỏ:\n  " + "\n  ".join(loi))
        return 1
    phan = f" · ⊘ một phần: {', '.join(bo)}" if bo else ""
    print(f"✓ look cưới: {dem} phép — 8 look theo từng điểm ảnh, bảng đơn điệu, đĩa ≡ công thức, "
          f"≥ {NGUONG_DB:.0f} dB trên cả hai đường tra, da giữ sắc{phan}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
