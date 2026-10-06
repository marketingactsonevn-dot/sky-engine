#!/usr/bin/env python3
"""
Ô SOI 1:1 (`POST /tile`) — ô lấy ra phải TRÙNG với đúng vùng đó cắt từ BẢN XUẤT ĐẦY ĐỦ.

=================================================================================================
CA SỐ 1 LÀ TOÀN BỘ LÝ DO TÍNH NĂNG NÀY TỒN TẠI
=================================================================================================
Nút «100%» hứa với thợ ảnh: *"cái bạn đang soi CHÍNH LÀ cái sẽ ra file"*. Nếu ô 1:1 lệch bản
xuất dù chỉ một chút thì nút đó vẫn nói dối — chỉ tinh vi hơn bản cũ (phóng to preview 1600px),
và khó bắt hơn nhiều. Nên ngưỡng ở đây là **0 pixel lệch**, không phải "đủ nhỏ": ô và file cùng
đi qua `_render_full`, cùng `to_u8`, nên bất kỳ số khác 0 nào cũng là một đường thứ hai đã mọc ra.

So bằng PNG cả hai phía. JPEG ở giữa là tự đưa vào phép so một sai số của codec rồi phải nới
ngưỡng để nuốt nó — đúng cách mà một phép kiểm mất khả năng bắt lỗi.

=================================================================================================
CÁC CA
=================================================================================================
    1  ô ở 5 vị trí (4 góc + giữa) TRÙNG BIT với vùng tương ứng của bản xuất
    2  ĐỐI CHỨNG: cắt-rồi-xử-lý KHÔNG trùng — nếu ca 1 xanh mà ca này cũng "trùng" thì phép so
       của ca 1 hỏng, không phải engine đúng
    3  khung có CROP + XOAY: toạ độ ô theo khung SAU hình học, vẫn trùng bit
    4  đổi params → đệm phải nhả ra ô MỚI (và ô mới khác ô cũ)
    5  rect tràn ra ngoài biên → kẹp vào trong khung, không nổ, không lệch chỗ
    6  đệm: ô thứ hai của cùng bộ tham số phải `cached=True` và rẻ hơn hẳn
    7  ẢNH 44,8 MP THẬT — số đo ms/ô (lần đầu / lần sau) + ô 1:1 phải NÉT HƠN preview phóng to

Ca 1–6 chạy trên ảnh nguồn thu về ~1400 px: bất biến "ô == vùng cắt từ bản xuất" không phụ
thuộc khổ ảnh, còn một lượt `render_file` ở 44,8 MP là 22 giây và bài này cần mười mấy lượt.
Ca 7 mới là ảnh thật, và nó chạy đúng MỘT khung.

Chạy:  engine/.venv/bin/python tests/test_tile.py
       engine/.venv/bin/python tests/test_tile.py --nhanh     # bỏ ca 7 (ảnh 44,8 MP)
"""
from __future__ import annotations

import shutil
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, pipeline  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"
SRC_NAME = "demo_train_1.JPG"
#: Cạnh dài của ảnh nguồn cho ca 1–6. Đủ lớn để face mesh tìm thấy mặt thật (mọi bước chân dung
#: chạy thật, không phải nhánh "không có mặt"), đủ nhỏ để mười mấy lượt render xong trong phút.
TEST_LONG_EDGE = 1400

#: Preset KHÔNG rỗng và cố ý chạm đủ bốn LOẠI bước, vì mỗi loại hỏng một kiểu khác nhau khi ai
#: đó thử "cắt trước cho nhanh":
#:   · màu           — từng pixel, vô hại khi cắt
#:   · da/đốm/nhăn   — chạy trên MẢNH CẮT quanh mặt (`_crop_for`)
#:   · bóp mặt       — MLS TOÀN KHUNG, neo đặt ở mép khung
#:   · làm nét       — bộ lọc có bán kính, cần lân cận
#:   · vignette      — ôm bốn góc KHUNG, không có nghĩa trên một mảnh cắt
#: `exposure` tính bằng EV (thang UI −5…+5), KHÔNG phải 0–100 như đa số thanh khác. Bản đầu của
#: file này ghi `6` và ăn nguyên một bài học: nó bị kẹp về +5 EV, ảnh cháy trắng gần hết khung —
#: và một khung đã clip thì phép so «0 pixel lệch» mất phần lớn khả năng bắt lỗi, vì hai bên
#: cùng bị `np.clip` kéo về 1.0 ở mọi chỗ sáng.
PRESET: dict[str, Any] = {
    "color": {"temperature": 8, "exposure": 0.4, "contrast": 10},
    "skin": {"freq_sep": 55, "skin_softening": 40, "texture": 20},
    "blemish": {"amount": 60, "dark_circles": 30},
    "wrinkle": {"forehead": 35, "nasolabial": 30},
    "tone": {"unify": 40},
    "reshape": {"jaw": -25, "eye_size": 12},
    "sharpen": {"amount": 40},
    "vignette": {"amount": -25},
}

OK, BAD = "ĐẠT ", "HỎNG"
_TMP: Path | None = None


def _tmp() -> Path:
    global _TMP
    if _TMP is None:
        _TMP = Path(tempfile.mkdtemp(prefix="tile-"))
    return _TMP


def _src_small() -> Path:
    """Ảnh nguồn thu nhỏ, ghi PNG (không nén mất mát) — dựng MỘT lần cho cả bài."""
    dst = _tmp() / "src.png"
    if dst.exists():
        return dst
    img = core.imread(DEMO / SRC_NAME)
    if img is None:
        raise FileNotFoundError(f"Không đọc được ảnh demo: {DEMO / SRC_NAME}")
    h, w = img.shape[:2]
    k = TEST_LONG_EDGE / max(h, w)
    core.imwrite(dst, cv2.resize(img, (round(w * k), round(h * k)),
                                 interpolation=cv2.INTER_AREA),
                 [cv2.IMWRITE_PNG_COMPRESSION, 1])
    return dst


def _export_png(src: Path, params: dict[str, Any], tag: str) -> np.ndarray:
    """BẢN XUẤT ĐẦY ĐỦ, đi đúng đường nút Export — đọc lại từ đĩa để so trên thứ THẬT SỰ ra file."""
    out_dir = _tmp() / f"xuat-{tag}"
    r = pipeline.render_file({"path": str(src), "params": params},
                             {"outputDir": str(out_dir), "format": "png", "suffix": f"_{tag}"})
    img = core.imread(Path(r["output"]))
    if img is None:
        raise RuntimeError(f"Không đọc lại được bản xuất: {r['output']}")
    return img


def _tile_png(src: Path, params: dict[str, Any], rect: list[float]) -> tuple[np.ndarray, dict]:
    data, meta = pipeline.render_tile(src, params, rect, fmt="png")
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise RuntimeError("Không giải mã được ô 1:1")
    return img, meta


def _khac(a: np.ndarray, b: np.ndarray) -> tuple[float, float, float]:
    """(mean, max, % pixel lệch) trên thang 0..255."""
    d = np.abs(a.astype(np.float64) - b.astype(np.float64))
    return float(d.mean()), float(d.max()), float((d > 0.5).mean() * 100.0)


# =================================================================================================
# 1 · Ô 1:1 == ĐÚNG VÙNG ĐÓ CẮT TỪ BẢN XUẤT — 0 PIXEL LỆCH
# =================================================================================================

#: Năm vị trí. Bốn góc vì mép khung là chỗ vignette mạnh nhất và là chỗ MLS đặt neo — hai bước
#: mà mọi lối tắt "cắt trước" hỏng ở đó trước tiên. Ô giữa để bắt đúng khuôn mặt.
VI_TRI = [
    ("góc trên-trái", [0.00, 0.00, 0.22, 0.16]),
    ("góc trên-phải", [0.78, 0.00, 0.22, 0.16]),
    ("góc dưới-trái", [0.00, 0.84, 0.22, 0.16]),
    ("góc dưới-phải", [0.78, 0.84, 0.22, 0.16]),
    ("giữa (mặt)", [0.32, 0.26, 0.36, 0.26]),
]


def ca1(src: Path) -> bool:
    print("\n1 · Ô 1:1 phải TRÙNG BIT với đúng vùng đó cắt từ BẢN XUẤT ĐẦY ĐỦ")
    full = _export_png(src, PRESET, "ca1")
    print(f"     bản xuất {full.shape[1]}x{full.shape[0]} px")
    ok = True
    for ten, rect in VI_TRI:
        tile, meta = _tile_png(src, PRESET, rect)
        ref = full[meta["y"]:meta["y"] + meta["h"], meta["x"]:meta["x"] + meta["w"]]
        khop_kho = tile.shape == ref.shape
        khop_khung = (meta["frameWidth"], meta["frameHeight"]) == (full.shape[1], full.shape[0])
        trung = khop_kho and khop_khung and bool(np.array_equal(tile, ref))
        ok &= trung
        m, mx, pc = _khac(tile, ref) if khop_kho else (-1, -1, -1)
        print(f"  {OK if trung else BAD} {ten:16s} ô {meta['w']}x{meta['h']} @({meta['x']},{meta['y']})"
              f" · lệch mean {m:.4f} max {mx:.0f} · {pc:.2f}% px")
    return ok


# =================================================================================================
# 2 · ĐỐI CHỨNG — CẮT-RỒI-XỬ-LÝ PHẢI *KHÔNG* TRÙNG
# =================================================================================================
#
# Không có ca này thì ca 1 cũng có thể xanh vì phép so hỏng (so một mảng với chính nó, chẳng
# hạn). Đây cũng chính là số đo đã quyết định thiết kế: cắt trước rồi xử lý cho ra một ảnh KHÁC,
# không phải một xấp xỉ.


def ca2(src: Path) -> bool:
    print("\n2 · ĐỐI CHỨNG — cắt-rồi-xử-lý KHÔNG được trùng (nếu trùng thì phép so ở ca 1 hỏng)")
    from retouch import landmarks
    from retouch.params import RetouchParams

    full = _export_png(src, PRESET, "ca1")            # đã có sẵn trên đĩa, đọc lại
    t = pipeline._tuning()
    p = RetouchParams.from_dict(PRESET)
    bgr, _ = pipeline._load(src, None)
    ok = True
    for ten, rect in (("giữa (mặt)", VI_TRI[4][1]), ("góc dưới-phải", VI_TRI[3][1])):
        _, meta = _tile_png(src, PRESET, rect)
        x, y, w, h = meta["x"], meta["y"], meta["w"], meta["h"]
        ref = full[y:y + h, x:x + w]
        for halo in (32, 128):
            H, W = bgr.shape[:2]
            hx0, hy0 = max(0, x - halo), max(0, y - halo)
            hx1, hy1 = min(W, x + w + halo), min(H, y + h + halo)
            sub = bgr[hy0:hy1, hx0:hx1].copy()
            fs = landmarks.detect(sub, oval_points=t.oval_points)
            got = pipeline.apply(sub, p, t, quality="exact", faces=fs if fs else None)
            if got.shape[:2] != sub.shape[:2]:
                print(f"  {OK} {ten:16s} halo {halo:3d}: hình học đổi cả KHỔ mảnh"
                      f" {sub.shape[:2]} → {got.shape[:2]} — khác ngay từ khung")
                continue
            cut = core.to_u8(got[y - hy0:y - hy0 + h, x - hx0:x - hx0 + w])
            m, mx, pc = _khac(cut, ref)
            khac = mx > 0.5
            ok &= khac
            print(f"  {OK if khac else BAD} {ten:16s} halo {halo:3d}: {len(fs)} mặt dò được"
                  f" · lệch mean {m:.2f}/255 max {mx:.0f} · {pc:.1f}% px")
    return ok


# =================================================================================================
# 3 · KHUNG CÓ CROP + XOAY — toạ độ ô theo khung SAU hình học
# =================================================================================================


def ca3(src: Path) -> bool:
    print("\n3 · CROP + XOAY — `rect` phải chuẩn hoá theo khung SAU hình học, vẫn trùng bit")
    params = {**PRESET, "crop": {"rect": [0.08, 0.05, 0.80, 0.86], "angle": 3.5}}
    full = _export_png(src, params, "ca3")
    goc, _ = pipeline._load(src, None)
    print(f"     ảnh gốc {goc.shape[1]}x{goc.shape[0]} → khung sau crop+xoay"
          f" {full.shape[1]}x{full.shape[0]}")
    ok = True
    for ten, rect in (VI_TRI[0], VI_TRI[4], VI_TRI[3]):
        tile, meta = _tile_png(src, params, rect)
        khung_dung = (meta["frameWidth"], meta["frameHeight"]) == (full.shape[1], full.shape[0])
        ref = full[meta["y"]:meta["y"] + meta["h"], meta["x"]:meta["x"] + meta["w"]]
        trung = khung_dung and tile.shape == ref.shape and bool(np.array_equal(tile, ref))
        ok &= trung
        print(f"  {OK if trung else BAD} {ten:16s} khung ô khai {meta['frameWidth']}x"
              f"{meta['frameHeight']} · ô {meta['w']}x{meta['h']}")
    return ok


# =================================================================================================
# 4 · ĐỔI PARAMS — đệm phải nhả ra ô MỚI
# =================================================================================================
#
# Đệm giữ ĐÚNG MỘT khung. Khoá là (đường dẫn, băm params), nên đổi một thanh phải trượt khoá.
# Hỏng ở đây nghĩa là: người dùng kéo slider ở mức 100% và ô đứng im — thanh trượt câm, đúng
# loại bệnh mà cả repo này đang đi chữa.


def ca4(src: Path) -> bool:
    print("\n4 · ĐỔI PARAMS — ô phải đổi theo, và khớp bản xuất MỚI")
    rect = VI_TRI[4][1]
    tile_a, _ = _tile_png(src, PRESET, rect)
    khac_preset = {**PRESET, "skin": {"freq_sep": 100, "skin_softening": 100, "texture": 0}}
    tile_b, meta_b = _tile_png(src, khac_preset, rect)
    doi = not np.array_equal(tile_a, tile_b)
    full_b = _export_png(src, khac_preset, "ca4")
    ref_b = full_b[meta_b["y"]:meta_b["y"] + meta_b["h"], meta_b["x"]:meta_b["x"] + meta_b["w"]]
    trung_b = bool(np.array_equal(tile_b, ref_b))
    m, mx, pc = _khac(tile_a, tile_b)
    print(f"  {OK if doi else BAD} ô đổi theo params  · lệch mean {m:.2f}/255 max {mx:.0f}"
          f" · {pc:.1f}% px")
    print(f"  {OK if trung_b else BAD} ô mới == bản xuất mới (0 pixel lệch)")
    # Quay lại preset cũ: khung cũ đã bị đẩy khỏi đệm nên phải dựng lại, và phải ra Y HỆT lần đầu.
    tile_a2, _ = _tile_png(src, PRESET, rect)
    on_dinh = bool(np.array_equal(tile_a, tile_a2))
    print(f"  {OK if on_dinh else BAD} quay lại preset cũ ra ĐÚNG ô cũ (đệm không làm lệch)")
    return doi and trung_b and on_dinh


# =================================================================================================
# 5 · RECT TRÀN BIÊN — kẹp vào trong khung
# =================================================================================================


def ca5(src: Path) -> bool:
    print("\n5 · RECT TRÀN BIÊN — kẹp vào khung, không nổ, không lệch chỗ")
    full = _export_png(src, PRESET, "ca1")
    fh, fw = full.shape[:2]
    cases = [
        ("tràn phải/dưới", [0.9, 0.9, 0.5, 0.5]),
        ("âm (trước mép)", [-0.2, -0.2, 0.3, 0.3]),
        ("to hơn cả khung", [0.0, 0.0, 2.0, 2.0]),
        ("bề rộng 0", [0.5, 0.5, 0.0, 0.0]),
    ]
    ok = True
    for ten, rect in cases:
        try:
            tile, meta = _tile_png(src, PRESET, rect)
        except Exception as exc:                       # noqa: BLE001
            print(f"  {BAD} {ten:16s} NỔ: {exc!r}")
            ok = False
            continue
        trong_khung = (0 <= meta["x"] and 0 <= meta["y"]
                       and meta["x"] + meta["w"] <= fw and meta["y"] + meta["h"] <= fh
                       and meta["w"] >= 1 and meta["h"] >= 1)
        ref = full[meta["y"]:meta["y"] + meta["h"], meta["x"]:meta["x"] + meta["w"]]
        trung = tile.shape == ref.shape and bool(np.array_equal(tile, ref))
        good = trong_khung and trung
        ok &= good
        print(f"  {OK if good else BAD} {ten:16s} → ({meta['x']},{meta['y']}) {meta['w']}x{meta['h']}"
              f" trong khung {fw}x{fh} · trùng bản xuất: {trung}")
    return ok


# =================================================================================================
# 6 · ĐỆM — ô thứ hai phải rẻ
# =================================================================================================


def ca6(src: Path) -> bool:
    print("\n6 · ĐỆM — ô thứ hai của cùng bộ tham số: cached=True và rẻ hơn hẳn")
    pipeline.drop_tile_frame()
    t0 = time.perf_counter()
    _, m1 = _tile_png(src, PRESET, VI_TRI[4][1])
    ms1 = (time.perf_counter() - t0) * 1000
    t0 = time.perf_counter()
    _, m2 = _tile_png(src, PRESET, VI_TRI[0][1])
    ms2 = (time.perf_counter() - t0) * 1000
    lanh = (not m1["cached"]) and m1["renderMs"] > 0
    nong = m2["cached"] and m2["renderMs"] == 0 and ms2 < ms1
    print(f"  {OK if lanh else BAD} ô đầu  cached={m1['cached']} renderMs={m1['renderMs']}"
          f" · tổng {ms1:.0f} ms")
    print(f"  {OK if nong else BAD} ô sau  cached={m2['cached']} renderMs={m2['renderMs']}"
          f" · tổng {ms2:.0f} ms  ({ms1 / max(ms2, 0.01):.0f}× rẻ hơn)")
    # `drop_tile_frame` phải thật sự vứt — nếu không thì đổi bảng núm trong Control Center xong
    # người dùng vẫn soi khung dựng bằng bảng cũ.
    pipeline.drop_tile_frame()
    _, m3 = _tile_png(src, PRESET, VI_TRI[4][1])
    vut = (not m3["cached"]) and m3["renderMs"] > 0
    print(f"  {OK if vut else BAD} drop_tile_frame() thật sự vứt khung (ô sau đó lại lạnh)")
    return lanh and nong and vut


# =================================================================================================
# 7 · ẢNH 44,8 MP THẬT — ms/ô, và ô 1:1 phải NÉT HƠN preview phóng to
# =================================================================================================
#
# "Nét hơn" đo bằng độ lệch chuẩn của Laplacian — thước nét kinh điển, và ở đây nó đo đúng thứ
# người dùng phàn nàn: bản phóng to từ proxy 1600px KHÔNG CÓ chi tiết dưới mức đó, nên đạo hàm
# bậc hai của nó phẳng hơn hẳn. Đây là con số đứng sau ảnh chụp màn hình trong báo cáo.


def _net(img: np.ndarray) -> float:
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    return float(cv2.Laplacian(g, cv2.CV_64F).std())


def ca7() -> bool:
    src = DEMO / SRC_NAME
    print(f"\n7 · ẢNH THẬT {src.name} — ms/ô và độ nét (đây là số đo báo cáo)")
    bgr, meta = pipeline._load(src, None)
    print(f"     {meta['width']}x{meta['height']} = {meta['mp']} MP")
    del bgr

    pipeline.drop_tile_frame()
    #: Ô ngay giữa khuôn mặt, khổ đúng bằng một khung xem 1200×800 trên màn hình.
    rect = [0.28, 0.28, 1200 / 5464, 800 / 8192]

    t0 = time.perf_counter()
    tile, m1 = _tile_png(src, PRESET, rect)
    ms_lanh = (time.perf_counter() - t0) * 1000
    print(f"     ô ĐẦU TIÊN (khung lạnh):  {ms_lanh:8.0f} ms"
          f"   [dựng khung {m1['renderMs']} ms + cắt/nén {m1['ms']} ms]")

    ms_nong = []
    for i in range(4):
        rx = 0.20 + 0.08 * i
        t0 = time.perf_counter()
        _, m = _tile_png(src, PRESET, [rx, 0.30, 1200 / 5464, 800 / 8192])
        ms_nong.append((time.perf_counter() - t0) * 1000)
    print(f"     ô SAU (khung nóng, 4 lượt): {min(ms_nong):6.0f} – {max(ms_nong):.0f} ms"
          f"   trung bình {sum(ms_nong)/len(ms_nong):.0f} ms")

    # ── Ô 1:1 vs BẢN CŨ (preview 1600px phóng to lên đúng khổ đó) ──────────────────────────
    jpg, pmeta = pipeline.render_preview(src, PRESET, max_size=pipeline.PREVIEW_MAX)
    prev = cv2.imdecode(np.frombuffer(jpg, np.uint8), cv2.IMREAD_COLOR)
    ph, pw = prev.shape[:2]
    fw, fh = m1["frameWidth"], m1["frameHeight"]
    # Đúng vùng đó trên preview, rồi phóng lên khổ ô — CHÍNH LÀ thứ nút «100%» cũ hiện ra.
    sx, sy = pw / fw, ph / fh
    px0, py0 = int(round(m1["x"] * sx)), int(round(m1["y"] * sy))
    pw2, ph2 = max(1, int(round(m1["w"] * sx))), max(1, int(round(m1["h"] * sy)))
    cu = cv2.resize(prev[py0:py0 + ph2, px0:px0 + pw2], (m1["w"], m1["h"]),
                    interpolation=cv2.INTER_LINEAR)
    net_moi, net_cu = _net(tile), _net(cu)
    core.imwrite(_tmp() / "o-1-1.png", tile, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    core.imwrite(_tmp() / "o-proxy-phong-to.png", cu, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    net_hon = net_moi > net_cu * 1.5
    print(f"     độ nét (std Laplacian) — ô 1:1 {net_moi:.2f} · proxy phóng to {net_cu:.2f}"
          f"  → NÉT HƠN {net_moi / max(net_cu, 1e-6):.1f}×")
    print(f"     hai tấm để so bằng mắt: {_tmp()}/o-1-1.png · {_tmp()}/o-proxy-phong-to.png")
    print(f"  {OK if net_hon else BAD} ô 1:1 nét hơn bản phóng to preview (ngưỡng 1,5×)")
    nhanh = max(ms_nong) < 1000
    print(f"  {OK if nhanh else BAD} ô sau khi khung đã nóng dưới 1 giây")
    return net_hon and nhanh


def main() -> int:
    nhanh = "--nhanh" in sys.argv
    if not (DEMO / SRC_NAME).exists():
        print(f"HỎNG  không có ảnh demo: {DEMO / SRC_NAME}")
        return 1
    print("=" * 78)
    print("Ô SOI 1:1 — ô lấy ra phải TRÙNG với đúng vùng đó cắt từ bản xuất đầy đủ")
    print("=" * 78)
    src = _src_small()
    goc, _ = pipeline._load(src, None)
    print(f"ảnh nguồn ca 1–6: {src.name} {goc.shape[1]}x{goc.shape[0]}")
    del goc

    ok = True
    try:
        ok &= ca1(src)
        ok &= ca2(src)
        ok &= ca3(src)
        ok &= ca4(src)
        ok &= ca5(src)
        ok &= ca6(src)
        if not nhanh:
            ok &= ca7()
        else:
            print("\n7 · BỎ QUA (--nhanh) — ca ảnh 44,8 MP")
    finally:
        pipeline.drop_tile_frame()
        if _TMP is not None and "--giu" not in sys.argv:
            shutil.rmtree(_TMP, ignore_errors=True)

    print("=" * 78)
    print("ĐẠT HẾT" if ok else "CÓ CA HỎNG")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
