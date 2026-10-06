"""
G1–G7 «MÀN HÌNH KHỚP FILE» — NỬA ENGINE của harness.
Bảy ngưỡng và căn cứ của từng ngưỡng: `docs/BAY-RETOUCH.md` §D.
Bare «§N» labels in this file (§4 level 1/2, §6.x, §7.1) are section numbers of the original Design
export spec, which no longer exists; they survive only as labels. The live rules are §C-18, §C-19
and §D of `docs/BAY-RETOUCH.md`.

=================================================================================================
CANH CÁI GÌ
=================================================================================================
`test_design_export.py` canh đường GHÉP: lớp PNG vào đúng chỗ, đúng thứ tự, không rò một pixel.
Nó KHÔNG canh lời hứa lớn hơn của §6: THỨ NGƯỜI DÙNG THẤY trên màn hình (bản dựng khổ P) và
THỨ NẰM TRONG FILE (bản dựng khổ E, engine dán nguyên tấm) là CÙNG MỘT HÌNH. Hai bản do cùng
một bộ vẽ sinh ra, nhưng "cùng bộ vẽ" là điều kiện cần chứ chưa phải phép đo — mọi hiệu ứng
khai bằng px màn hình (bóng, viền, pill) đều CÓ THỂ không co giãn theo khổ mà không ai thấy,
vì mắt người không so được hai tấm cách nhau một cú bấm Xuất. Bảy gate này so hộ.

Thước đo và NGƯỠNG chép NGUYÊN VĂN §6.1/§6.3 — không bịa, không nới:

    G1  IoU(α≥128), P ≥ 1200      ≥ 0.980
    G2  mean|Δα|                  ≤ 3.0
    G3  p99|Δα|                   ≤ 70
    G4  mean|Δ| ảnh ghép          ≤ 5.0
    G5  độ dời phase-corr mỗi khối ≤ 0.60 px
    G6  |dốc lỗi| 10 cột khối chữ  < 0.10 /cột
    G7  diện tích phủ A vs B↓     trong ±3%

Chạy trên đúng 3 tài liệu §6.3 đòi: (i) chỉ chữ + hiệu ứng đủ bộ, (ii) ảnh/logo + watermark
lưới, (iii) hỗn hợp clipping mask + blend mode. G5 đo 5 khối solo (chữ tiêu đề · chữ nhỏ ·
chữ cong · logo · shape — đúng danh sách khối §6.2), G6 đo khối chữ tiêu đề.

=================================================================================================
VÌ SAO HAI NỬA, VÀ NỬA NÀO LÀM GÌ
=================================================================================================
A và B đều là sản phẩm của `renderDesignLayer` — hàm sống TRONG webview, Python không gọi
được và cũng KHÔNG ĐƯỢC dựng lại (dựng lại là bộ vẽ thứ hai, §5 đã đo nó lệch IoU 0.949).
Nên trình duyệt dựng và đẩy PNG qua chính `POST /design/layer` (đường xuất thật); nửa này
đọc các tấm đó từ `engine/config/design/`, tự chạy `pipeline.render_file` cho đường file
(G4 đo trên FILE THẬT engine ghi ra, không phải trên lớp rời), rồi đo và phán ĐẠT/HỎNG.

Thiếu tấm nào ⇒ exit 2 kèm hướng dẫn — KHÔNG "ĐẠT rỗng": một bộ gate tự ĐẠT khi thiếu dữ
liệu là một bộ gate dạy người ta bỏ qua gate.

Chạy:
    engine/.venv/bin/python engine/tests/test_g1g7_man_hinh_khop_file.py          # đo + phán
    engine/.venv/bin/python engine/tests/test_g1g7_man_hinh_khop_file.py --don    # đo xong xoá g7h-*.png

=================================================================================================
KẾT QUẢ LẦN ĐO ĐẦU (02/08/2026) — CÁC Ô ĐỎ LÀ LỖI THẬT, KHÔNG PHẢI HARNESS HỎNG
=================================================================================================
Tài liệu (ii) và (iii) xanh cả 7 gate. Tài liệu (i) chữ + hiệu ứng đỏ G1/G2/G3/G4/G7, khối
«chữ nhỏ + pill» đỏ G5. Thủ phạm chính ĐÃ ĐỐI CHỨNG: mọi giá trị KHAI BẰNG PX (shadow
dx/dy/blur, strokeW, glow blur, pill padX/padY, border width, reflection gap) được
`DesignOverlay` dựng THÔ không nhân theo khổ đích (`shadowCss`/`drawnStrokeW`/pill inset dùng
thẳng px; `measureK` chỉ nhân số đo DOM) — bản E khổ gấp 1.6 lần nhận cùng 19px bóng nên bóng
TƯƠNG ĐỐI nhỏ đi. Dựng lại bản E với px×1.5993: phủ 120.04%→100.44%, mean|Δα| 13.41→6.15.
Phần dư sau khi bù (IoU 0.915 vẫn <0.980) nằm ở chữ cong (textPath) và chữ nhỏ — cùng một bộ
vẽ nhưng layout DOM/SVG quantize theo cỡ, cần điều tra riêng. KHÔNG nới ngưỡng để ép xanh:
ngưỡng G1–G7 ở bảng đầu file là hợp đồng, ô đỏ là việc phải chữa ở DesignOverlay (scale px một
lần theo tỉ lệ khung→ảnh, đúng lời hứa đã ghi trong chú thích `design.ts` khối fx).

=================================================================================================
CẬP NHẬT 28/08/2026 — MÓN «LAYOUT CHỮ QUANTIZE THEO CỠ» ĐÃ TRUY XONG VÀ CHỮA XONG: 21/21 ĐẠT
=================================================================================================
The "px not scaled with size" diagnosis above was fixed at once by fxScale. The remaining red
(6/21 checks: G1/G2/G3/G4 text doc + G5 s1/s2) came from TWO quirks of the system font itself,
measured in the app's Chromium; a rebuilt fixture reproduces the numbers exactly:

  1. TRACKING THEO CỠ: SF Pro (`system-ui`) mang bảng `trak` — giãn cách glyph đổi theo CỠ
     ĐIỂM, nên width(60.12px)/width(37.59px) = 1.5814 ≠ 1.5993 (tỉ lệ cỡ). Chữ thẳng lệch
     biên (~1% bề ngang, G5 s2 dời 3.1px), chữ CONG nặng nhất (IoU 0.775) vì advance CỘNG DỒN
     dọc cung. Không công tắc CSS nào tắt được (`text-rendering`/`font-optical-sizing`/
     `font-kerning` đều đổi đúng 0.000px; Helvetica Neue tuyến tính hoàn hảo).
  2. LÀM TRÒN METRIC DỌC: trình duyệt tròn ascent/descent ra SỐ NGUYÊN px theo từng cỡ
     (98.68px → A=95 D=21; 157.82px → A=153 D=33), baseline HTML lẫn 'central' SVG đặt theo
     (A−D)/2 ⇒ glyph bản E thấp hơn ~0.8–1.5px (G5 s1 dời 0.92px, IoU s1 0.950).

Chữa ở `DesignOverlay.tsx` (khối «BÙ TRACKING THEO CỠ» + `centralFixPx`), CHỈ bản dựng tĩnh
(fxK ≠ 1): đo hiệu số bằng canvas measureText (cùng shaper với DOM, đối chứng lệch 0.006px)
rồi bù vào letter-spacing (Δem độc lập nội dung) và vào y baseline. Màn hình fxK = 1 giữ
nguyên từng bit. Kết quả 28/08: 21/21 ĐẠT (G1 doc chữ 0.9806 · G5 s1 0.183 · s2 0.332 ·
s3 0.083), KHÔNG nới một ngưỡng nào. LƯU Ý fixture: g7h-*.png trên đĩa là ảnh của bộ vẽ tại
một thời điểm — đổi mã vẽ thì DỰNG LẠI (nửa trình duyệt) trước khi tin số đo, đừng lặp lại
cú lạc đường 26 ngày đo bộ vẽ cũ bằng fixture 02/08.
"""
from __future__ import annotations

import math
import shutil
import sys
import tempfile
from pathlib import Path
from typing import Any

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, pipeline                 # noqa: E402

#: Ảnh nguồn thu về cạnh dài 2560 = ĐÚNG khổ «Vừa» mặc định của §7.1 — đo lời hứa trên đường
#: người dùng đi nhiều nhất, không phải trên một khổ tiện cho test. PNG không mất mát để hai
#: lượt render (sạch / có design) không lệch nhau vì nén.
SRC = ROOT / "tmp" / "g1g7-src-2560.png"
DEMO = ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_1.JPG"
E_LONG = 2560

DESIGN_DIR = ROOT / "engine" / "config" / "design"
BROWSER_JS = ROOT / "engine" / "tests" / "g1g7_browser.js"

DOCS = {"d1": "chỉ chữ + hiệu ứng", "d2": "ảnh/logo + watermark", "d3": "clip mask + blend"}
SOLOS = {"s1": "chữ tiêu đề", "s2": "chữ nhỏ + pill", "s3": "chữ cong", "s4": "logo", "s5": "shape"}


def _ensure_src() -> None:
    """Dựng ảnh nguồn MỘT lần — nửa trình duyệt cần nó tồn tại trước để hỏi /render-size."""
    if SRC.exists():
        return
    img = core.imread(DEMO)
    if img is None:
        raise FileNotFoundError(f"Không đọc được ảnh demo: {DEMO}")
    h, w = img.shape[:2]
    k = E_LONG / max(h, w)
    img = cv2.resize(img, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
    SRC.parent.mkdir(parents=True, exist_ok=True)
    core.imwrite(SRC, img, [cv2.IMWRITE_PNG_COMPRESSION, 1])


def _layer(name: str, tag: str) -> np.ndarray:
    p = DESIGN_DIR / f"g7h-{name}-{tag}.png"
    img = cv2.imread(str(p), cv2.IMREAD_UNCHANGED)
    if img is None or img.ndim != 3 or img.shape[2] != 4:
        raise FileNotFoundError(str(p))
    return img


def _pair(name: str) -> tuple[np.ndarray, np.ndarray]:
    """A (khổ P) và B↓ (bản E thu về khổ P bằng INTER_AREA — §6.1 bước 3, đúng phép thu)."""
    a = _layer(name, "p")
    b = _layer(name, "e")
    b_dn = cv2.resize(b, (a.shape[1], a.shape[0]), interpolation=cv2.INTER_AREA)
    return a, b_dn


def _mask(a: np.ndarray, b_dn: np.ndarray) -> np.ndarray:
    """Chỉ đo trên vùng CÓ design (§6.1 bước 4) — đo toàn khung là chia mọi số cho ~4."""
    return (a[..., 3] > 2) | (b_dn[..., 3] > 2)


def _alpha_metrics(a: np.ndarray, b_dn: np.ndarray) -> dict[str, float]:
    m = _mask(a, b_dn)
    d = np.abs(a[..., 3].astype(np.int16) - b_dn[..., 3].astype(np.int16))[m]
    ta, tb = a[..., 3] >= 128, b_dn[..., 3] >= 128
    union = int((ta | tb).sum())
    return {
        "iou": float((ta & tb).sum() / union) if union else 1.0,
        "mean_da": float(d.mean()) if d.size else 0.0,
        "p99_da": float(np.percentile(d, 99)) if d.size else 0.0,
        "cov_a": float((a[..., 3] > 2).sum()),
        "cov_b": float((b_dn[..., 3] > 2).sum()),
    }


def _render(out_dir: Path, design_path: Path | None) -> Path:
    """Một lượt `render_file` THẬT — đường file của G4 là file engine ghi ra, không phải mô phỏng."""
    out_dir.mkdir(parents=True, exist_ok=True)
    photo: dict[str, Any] = {"path": str(SRC), "params": {}}
    if design_path is not None:
        photo["design"] = {"path": str(design_path)}
    r = pipeline.render_file(photo, {"outputDir": str(out_dir), "format": "png", "quality": 95})
    return Path(r["output"])


def _composite_over(base01: np.ndarray, rgba_u8: np.ndarray) -> np.ndarray:
    """Alpha-over thẳng, cùng công thức `design.over` (dst += a·(src−dst)) — cho vế màn hình."""
    out = base01.copy()
    a = rgba_u8[..., 3:4].astype(np.float32) / 255.0
    src = rgba_u8[..., :3].astype(np.float32) / 255.0
    out += a * (src - out)
    return out


def main() -> int:
    don = "--don" in sys.argv
    _ensure_src()

    need = [f"g7h-{n}-{t}.png" for n in [*DOCS, *SOLOS] for t in ("p", "e")]
    missing = [f for f in need if not (DESIGN_DIR / f).exists()]
    if missing:
        print("THIẾU DỮ LIỆU TRÌNH DUYỆT — chưa đo được gì (đây KHÔNG phải ĐẠT).")
        print(f"  thiếu {len(missing)}/{len(need)} tấm trong {DESIGN_DIR}: {missing[:4]}…")
        print("  Cách dựng: mở http://localhost:5174 (app đã load), dán nguyên file")
        print(f"  {BROWSER_JS}")
        print("  vào DevTools Console, chờ dòng «G1G7 BROWSER XONG», rồi chạy lại file này.")
        return 2

    rows: list[tuple[str, str, str, bool]] = []          # (gate, nơi đo, số, đạt?)

    def row(gate: str, where: str, text: str, ok: bool) -> None:
        rows.append((gate, where, text, ok))

    # ── G1/G2/G3/G7 — trên 3 tài liệu đầy đủ ────────────────────────────────────────────────
    a_probe = _layer("d1", "p")
    p_long = max(a_probe.shape[:2])
    assert p_long >= 1200, f"P={p_long} < 1200 — G1 mất nghĩa (§6.3), sửa P_LONG bên g1g7_browser.js"

    for name, label in DOCS.items():
        a, b_dn = _pair(name)
        met = _alpha_metrics(a, b_dn)
        row("G1", label, f"IoU {met['iou']:.4f} (≥0.980, P={p_long})", met["iou"] >= 0.980)
        row("G2", label, f"mean|Δα| {met['mean_da']:.2f} (≤3.0)", met["mean_da"] <= 3.0)
        row("G3", label, f"p99|Δα| {met['p99_da']:.0f} (≤70)", met["p99_da"] <= 70)
        ratio = met["cov_a"] / met["cov_b"] if met["cov_b"] else float("inf")
        row("G7", label, f"phủ A/B↓ {ratio * 100:.2f}% (±3%)", abs(ratio - 1.0) <= 0.03)

    # ── G4 — ảnh GHÉP, đường file là FILE THẬT engine ghi ra ────────────────────────────────
    tmp = Path(tempfile.mkdtemp(prefix="g1g7-"))
    try:
        clean = core.imread(_render(tmp / "clean", None))
        for name, label in DOCS.items():
            lay_e = DESIGN_DIR / f"g7h-{name}-e.png"
            f_out = core.imread(_render(tmp / name, lay_e))
            assert f_out.shape == clean.shape, f"khổ file đổi khi có design: {f_out.shape}"
            a, b_dn = _pair(name)
            hp, wp = a.shape[:2]
            # Vế màn hình: nền = chính file sạch thu về P (người dùng nhìn preview của cùng ảnh),
            # design = A. Vế file: file THẬT có design, thu về P bằng INTER_AREA (§6.1).
            base_p = cv2.resize(clean, (wp, hp), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
            comp_a = _composite_over(base_p, a)
            f_dn = cv2.resize(f_out, (wp, hp), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
            m = _mask(a, b_dn)
            d = (np.abs(comp_a - f_dn) * 255.0)[m]
            mean_d, p99_d = float(d.mean()), float(np.percentile(d, 99))
            row("G4", label, f"mean|Δ| ghép {mean_d:.2f} (≤5.0, p99 {p99_d:.0f})", mean_d <= 5.0)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    # ── G5 — độ dời phase-correlate TỪNG khối (5 khối §6.2) ─────────────────────────────────
    # Cửa sổ Hanning để phổ không bị mép khung áp đảo — không có nó thì khối sát mép cho số dời
    # bịa. `phaseCorrelate` trả (dx, dy) theo quy ước «shift đưa src2 về src1»; ta chỉ cần độ lớn.
    win_cache: dict[tuple[int, int], np.ndarray] = {}
    for name, label in SOLOS.items():
        a, b_dn = _pair(name)
        fa = a[..., 3].astype(np.float32)
        fb = b_dn[..., 3].astype(np.float32)
        key = (fa.shape[1], fa.shape[0])
        if key not in win_cache:
            win_cache[key] = cv2.createHanningWindow(key, cv2.CV_32F)
        (dx, dy), _resp = cv2.phaseCorrelate(fa, fb, win_cache[key])
        disp = math.hypot(dx, dy)
        row("G5", label, f"dời {disp:.3f} px (dx {dx:+.3f}, dy {dy:+.3f}; ≤0.60)", disp <= 0.60)

    # ── G6 — dốc lỗi theo 10 cột của khối chữ tiêu đề — bẫy cộng dồn bước chữ ───────────────
    a, b_dn = _pair("s1")
    m = _mask(a, b_dn)
    cols = np.where(m.any(axis=0))[0]
    assert cols.size > 20, "khối chữ tiêu đề gần như rỗng — bản dựng solo hỏng"
    edges = np.linspace(cols[0], cols[-1] + 1, 11).astype(int)
    d_full = np.abs(a[..., 3].astype(np.int16) - b_dn[..., 3].astype(np.int16))
    errs = []
    for i in range(10):
        mm = m[:, edges[i]:edges[i + 1]]
        errs.append(float(d_full[:, edges[i]:edges[i + 1]][mm].mean()) if mm.any() else 0.0)
    slope = float(np.polyfit(np.arange(10), errs, 1)[0])
    row("G6", "chữ tiêu đề", f"dốc {slope:+.4f}/cột (|·|<0.10) · cột: "
        + " ".join(f"{e:.1f}" for e in errs), abs(slope) < 0.10)

    # ── Bảng + phán ─────────────────────────────────────────────────────────────────────────
    print(f"ảnh nguồn: {SRC.name} · P cạnh dài {p_long} · E cạnh dài {E_LONG}")
    ok_all = True
    for gate in ("G1", "G2", "G3", "G4", "G5", "G6", "G7"):
        for g, where, text, ok in rows:
            if g != gate:
                continue
            ok_all &= ok
            print(f"  {'ĐẠT ' if ok else 'HỎNG'} {g} [{where}] {text}")

    if don:
        for f in DESIGN_DIR.glob("g7h-*.png"):
            f.unlink(missing_ok=True)
        print("  (đã xoá g7h-*.png theo --don)")

    print("=" * 72)
    print(("ĐẠT" if ok_all else "HỎNG") + f" · {len(rows)} phép đo · 7 gate · 3 tài liệu")
    return 0 if ok_all else 1


if __name__ == "__main__":
    raise SystemExit(main())
