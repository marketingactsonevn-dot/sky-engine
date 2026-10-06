# -*- coding: utf-8 -*-
"""
VÁ «GIỮ VÂN DA» — `healing` mode `van` (HM-RT-12). Gate: `npm run check:retouch:heal:content`.

=================================================================================================
MƯỜI CỬA ĐƯỢC CANH (chín phép — cửa 1 và 2 chạy chung)
=================================================================================================
    1  VÂN SỌC (khuôn test Compositor `SpotHealingTests.swift:35-60`): vết đỏ 10×10 trên sọc xám 2 px
       ⇒ vân thật/lân cận chép ĐÚNG PHA sọc (lõi lệch sọc sạch ≤ 2/255); tạo vân ra xám. Ở CẢ khổ nhỏ
       (lưới chuẩn phóng lên) lẫn khổ khung xem. Mã cũ: `van` rơi về Telea ⇒ lõi xám trơn ⇒ ĐỎ.
    2  NGOÀI VẾT KHÔNG ĐỔI MỘT BIT — mọi pixel mặt nạ nét = 0, cả ba kiểu.
    3  TẤT ĐỊNH — hai lượt `apply` cùng nét ⇒ trùng bit (kể cả «tạo vân»: seed băm từ nét).
    4  ĐỐI CHỨNG DƯƠNG · VÂN — da tổng hợp có lỗ chân lông, 16 vết: dải lỗ chân lông lõi/vành (chuẩn
       hoá theo da gốc) của `van` có trung vị quanh 1 và ≥ 75% vết trong [0,5; 2]; của `quick` (Telea
       + hạt trắng) và «tạo vân» trung vị < 0,15 — phép đo thấy được vân giả.
    5  XEM THỬ = XUẤT — ảnh 8-bit 3196×2132 (tỉ lệ nguyên) và 4800×3200 (tỉ lệ lẻ), khung xem dựng
       ĐÚNG như `pipeline._load`: mảnh chọn ở khổ đầy TRÙNG mảnh chọn trên khung xem 16/16 vết.
       Đối chứng dương: thay phép thu vùng bằng `cv2.resize` mảnh cắt ⇒ phải lệch ≥ 1 vết.
    6  LƯỚI CHUẨN — `CANON_PX == pipeline.PREVIEW_MAX`; khung xem là chính nó; ảnh lớn thu đúng
       `proxy_size`; `_thu_nhu_khung_xem` trùng `cv2.resize` 8-bit của CẢ ảnh (≤ 1/255, ≤ 0,01% pixel).
    7  THƯ VIỆN VẮNG ⇒ `kha_dung()` False và nét `van` ra ĐÚNG ảnh của `quick` (không nuốt công).
    8  HỢP ĐỒNG — `van` ∈ MODES; `kieu` mặc định "", đi qua `RetouchParams.from_dict`; giá trị lạ ⇒ "";
       `uses_ai` không tính `van`; `signature` phân biệt kiểu; `/health.features` khai `healVan` ĐÚNG
       KHI thư viện nạp được.
    9  THƯ VIỆN KHÔNG CŨ HƠN MÃ — biên dịch lại `native/heal_pixels.c` vào thư mục tạm, chạy cùng nét:
       trùng bit với `libheal.dylib` đi kèm (sửa C mà quên build lại ⇒ ĐỎ). Máy không có `cc` ⇒ bỏ qua
       CÓ BÁO.
   10  IDENTITY — trường `kieu` không đụng mode cũ: nét `quick`/`clone` mang `kieu` lạ ra trùng bit
       nét không mang; dict không có khoá `kieu` dựng lại y nguyên.

Chạy:  engine/.venv/bin/python tests/test_heal_van.py        (~15 s)
"""
from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, heal_van, healing, inpaint_lama, pipeline    # noqa: E402
from retouch.params import RetouchParams                             # noqa: E402

# Đường LaMa KHÔNG liên quan tới mode này; tắt để bộ kiểm không nạp model (nét `ai` nào lọt vào sẽ
# rơi về Telea, đúng hợp đồng cũ). Tắt trong PHẠM VI FILE và trả lại khi xong: gán thẳng lúc import
# (bản cũ) rò sang mọi file chạy sau trong cùng phiên pytest — 26/09 dựng lại: file này + ca LaMa
# thật của `test_nha_model.py` ⇒ `inpaint()` trả None, đỏ; mỗi file chạy riêng thì xanh.
_SESSION_THAT = inpaint_lama._session      # noqa: SLF001


def setup_module(_m: Any = None) -> None:
    inpaint_lama._session = lambda: None   # noqa: SLF001


def teardown_module(_m: Any = None) -> None:
    inpaint_lama._session = _SESSION_THAT  # noqa: SLF001


def _net(u: float, v: float, r_px: float, dai: int, kieu: str = "", mode: str = "van",
         pts: list[float] | None = None) -> healing.HealStroke:
    return healing.HealStroke(mode=mode, radius=r_px / dai, points=pts or [u, v], kieu=kieu)


def _ap(img: np.ndarray, *nets: healing.HealStroke) -> np.ndarray:
    return healing.apply(img, healing.HealParams(strokes=list(nets)))


# ── da tổng hợp + vết ───────────────────────────────────────────────────────────────────────────


def da(h: int, w: int, seed: int = 5, k: float = 1.0) -> np.ndarray:
    """Da: nền ấm có dốc sáng + LỖ CHÂN LÔNG (chấm tối Gauss σ 1,3·k) + nhiễu mịn."""
    rng = np.random.default_rng(seed)
    base = (0.55 + 0.12 * np.linspace(0, 1, w, dtype=np.float32)[None, :]
            + 0.06 * np.linspace(0, 1, h, dtype=np.float32)[:, None])
    img = np.stack([base * 0.78, base * 0.86, base], -1).astype(np.float32)
    lo = np.zeros((h, w), np.float32)
    n = int(h * w / (40 * k * k))
    lo[rng.integers(0, h, n), rng.integers(0, w, n)] = rng.uniform(0.5, 1.0, n)
    lo = cv2.GaussianBlur(lo, (0, 0), 1.3 * k)
    img = img * (1 - 0.35 * (lo / lo.max())[..., None])
    img += rng.normal(0, 0.006, (h, w, 1)).astype(np.float32)
    return np.clip(img, 0, 1).astype(np.float32)


def vet(img: np.ndarray, cx: float, cy: float, r: float) -> np.ndarray:
    """Vết đỏ-sẫm mép mềm (smoothstep) bán kính r px."""
    y0, y1 = int(cy - r - 2), int(cy + r + 3)
    x0, x1 = int(cx - r - 2), int(cx + r + 3)
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    t = np.clip(1 - np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / r, 0, 1)
    a = (t * t * (3 - 2 * t))[..., None] * 0.9
    out = img.copy()
    v = out[y0:y1, x0:x1]
    out[y0:y1, x0:x1] = v + (v * np.array([0.6, 0.6, 0.9], np.float32) - v) * a
    return np.clip(out, 0, 1).astype(np.float32)


def ti_le_lo(sach: np.ndarray, ra: np.ndarray, cx: float, cy: float, r: float) -> float:
    """Năng lượng dải lỗ chân lông (DoG σ 0,8/2,5 trên L) lõi / vành, chia cho cùng tỉ số trên da gốc."""
    def e(img: np.ndarray, m: np.ndarray) -> float:
        L = cv2.cvtColor(img, cv2.COLOR_BGR2Lab)[..., 0]
        f = cv2.GaussianBlur(L, (0, 0), 0.8) - cv2.GaussianBlur(L, (0, 0), 2.5)
        return float(np.mean(f[m] ** 2))
    h, w = sach.shape[:2]
    yy, xx = np.ogrid[:h, :w]
    d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    loi, vanh = d < 0.8 * r, (d > 1.4 * r) & (d < 2.4 * r)
    return (e(ra, loi) / e(ra, vanh)) / (e(sach, loi) / e(sach, vanh))


def soc_vet(h: int, w: int, k: int = 1) -> tuple[np.ndarray, np.ndarray]:
    """(ảnh sạch, ảnh có vết) — sọc xám dọc 2k px (100/112), vết đỏ 10k×10k giữa khung."""
    xx = np.arange(w)
    xam = np.where((xx // k) % 4 < 2, 100, 112).astype(np.float32) / 255.0
    sach = np.repeat(np.repeat(xam[None, :, None], h, 0), 3, 2).astype(np.float32)
    co = sach.copy()
    cy, cx = h // 2, w // 2
    co[cy - 5 * k:cy + 5 * k, cx - 5 * k:cx + 5 * k] = np.array([20, 20, 230], np.float32) / 255.0
    return sach, co


# ── cửa 1 + 2 ───────────────────────────────────────────────────────────────────────────────────


def test_cua1_2_van_soc_va_ngoai_vet_khong_doi() -> None:
    for (h, w, k) in ((80, 120, 1), (1066, 1598, 1)):
        sach, co = soc_vet(h, w, k)
        cy, cx = h // 2, w // 2
        for kieu in ("", "gan", "tao"):
            s = _net(cx / w, cy / h, 12 * k, max(h, w), kieu, pts=[cx / w, cy / h, (cx + 0.5) / w, cy / h])
            ra = _ap(co, s)
            loi = ra[cy - 5 * k:cy + 5 * k, cx - 5 * k:cx + 5 * k]
            # Không còn đỏ: R − G nhỏ, G trong dải xám.
            assert float((loi[..., 2] - loi[..., 1]).max()) < 30 / 255, f"{w}px kiểu {kieu!r}: còn đỏ"
            assert 80 / 255 <= float(loi[..., 1].min()) and float(loi[..., 1].max()) <= 130 / 255, (
                f"{w}px kiểu {kieu!r}: lõi không về dải xám")
            if kieu != "tao":
                lech = float(np.abs(loi - sach[cy - 5 * k:cy + 5 * k, cx - 5 * k:cx + 5 * k]).max()) * 255
                assert lech <= 2.0, f"{w}px kiểu {kieu!r}: lõi lệch sọc sạch {lech:.2f}/255 — vân không chép đúng pha"
            m = healing._stroke_mask((h, w), s)                  # noqa: SLF001
            assert m is not None
            soft, box, _ = m
            ngoai = np.ones((h, w), bool)
            ngoai[box] = soft <= 0.0
            assert np.array_equal(ra[ngoai], co[ngoai]), f"{w}px kiểu {kieu!r}: pixel NGOÀI vết bị đổi"


# ── cửa 3 ───────────────────────────────────────────────────────────────────────────────────────


def test_cua3_tat_dinh() -> None:
    img = vet(da(600, 900), 450, 300, 14)
    for kieu in ("", "gan", "tao"):
        s = _net(0.5, 0.5, 18, 900, kieu)
        a, b = _ap(img, s), _ap(img, s)
        assert np.array_equal(a, b), f"kiểu {kieu!r}: hai lượt không trùng bit"
        assert not np.array_equal(a, img), f"kiểu {kieu!r}: không vá gì"


# ── cửa 4 ───────────────────────────────────────────────────────────────────────────────────────


def test_cua4_doi_chung_duong_van_da() -> None:
    """16 vết 8–16 px rải ngẫu nhiên (seed cố định) — một vết lẻ có thể rơi vào mảnh nhiều/ít lỗ chân
    lông hơn hẳn (số lỗ trong một đĩa 20 px là biến Poisson), nên canh THỐNG KÊ chứ không từng vết."""
    h, w = 1066, 1598
    sach = da(h, w)
    rng = np.random.default_rng(3)
    cho = [(float(rng.uniform(150, w - 150)), float(rng.uniform(150, h - 150)), float(rng.uniform(8, 16)))
           for _ in range(16)]
    tl: dict[str, list[float]] = {"quick": [], "van": [], "van:tao": []}
    for (cx, cy, r) in cho:
        co = vet(sach, cx, cy, r)
        for kk in tl:
            mode, _, kieu = kk.partition(":")
            ra = _ap(co, _net(cx / w, cy / h, 1.3 * r, w, kieu, mode=mode))
            tl[kk].append(ti_le_lo(sach, ra, cx, cy, r))
    van, quick, tao = (np.array(tl[k]) for k in ("van", "quick", "van:tao"))
    trong = float(np.mean((van > 0.5) & (van < 2.0)))
    print(f"      dải lỗ chân lông lõi/vành (da gốc = 1), trung vị: van {np.median(van):.2f} "
          f"({trong:.0%} trong [0,5; 2]) · quick {np.median(quick):.3f} · tạo vân {np.median(tao):.3f}")
    assert 0.7 < float(np.median(van)) < 1.4, f"trung vị van {np.median(van):.2f} không quanh 1"
    assert trong >= 0.75, f"chỉ {trong:.0%} vết van có vân trong [0,5; 2]"
    # Đối chứng dương: phép đo PHẢI thấy Telea + hạt trắng mất lỗ chân lông — không thấy thì cửa này câm.
    assert float(np.median(quick)) < 0.15 and float(np.median(tao)) < 0.15, (
        "phép đo không phân biệt được vân thật / vân giả")


# ── cửa 5 ───────────────────────────────────────────────────────────────────────────────────────


def _khop_xem_xuat(W: int, H: int, k: float, seed: int = 1) -> tuple[int, int]:
    full = da(H, W, k=k)
    rng = np.random.default_rng(seed)
    cho = [(float(rng.uniform(0.15, 0.85)), float(rng.uniform(0.15, 0.85)), float(rng.uniform(6, 20) * k))
           for _ in range(8)]
    for (u, v, r) in cho:
        full = vet(full, u * W, v * H, r)
    u8 = np.clip(np.rint(full * 255), 0, 255).astype(np.uint8)
    F = u8.astype(np.float32) / 255.0                      # = `to_float` của ảnh 8-bit
    pw, ph = core.proxy_size(W, H, pipeline.PREVIEW_MAX)
    P = cv2.resize(u8, (pw, ph), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0   # = `_load`
    trung = 0
    for (u, v, r) in cho:
        s = _net(u, v, 1.3 * r, max(W, H))
        _ap(F, s)
        a = dict(heal_van.LAN_CUOI)
        _ap(P, s)
        b = dict(heal_van.LAN_CUOI)
        trung += (a["co"], a["ox_c"], a["oy_c"]) == (b["co"], b["ox_c"], b["oy_c"])
    return trung, len(cho)


def test_cua5_xem_thu_bang_xuat() -> None:
    tong = [0, 0]
    for (W, H, k) in ((3196, 2132, 2.0), (4800, 3200, 3.0)):
        t, n = _khop_xem_xuat(W, H, k)
        print(f"      {W}×{H}: mảnh trùng {t}/{n}")
        tong[0] += t
        tong[1] += n
    assert tong[0] == tong[1], f"khung xem ↔ xuất chọn khác mảnh ở {tong[1] - tong[0]}/{tong[1]} vết"

    # Đối chứng dương: phép thu vùng NGÂY THƠ (cv2.resize mảnh cắt) phải làm lệch ít nhất một vết —
    # nếu không thì cửa này không chứng minh được `_thu_nhu_khung_xem` là cần.
    goc = heal_van._thu_nhu_khung_xem                        # noqa: SLF001

    def ngay_tho(out, cy0, cy1, cx0, cx1, ch, cw):          # noqa: ANN001
        H_, W_ = out.shape[:2]
        fy0, fy1 = int(round(cy0 * H_ / ch)), min(H_, int(round(cy1 * H_ / ch)))
        fx0, fx1 = int(round(cx0 * W_ / cw)), min(W_, int(round(cx1 * W_ / cw)))
        return np.ascontiguousarray(cv2.resize(np.ascontiguousarray(out[fy0:fy1, fx0:fx1]),
                                               (cx1 - cx0, cy1 - cy0), interpolation=cv2.INTER_AREA))
    heal_van._thu_nhu_khung_xem = ngay_tho                   # noqa: SLF001
    try:
        t, n = _khop_xem_xuat(3196, 2132, 2.0)
    finally:
        heal_van._thu_nhu_khung_xem = goc                    # noqa: SLF001
    print(f"      đối chứng (thu ngây thơ) 3196×2132: trùng {t}/{n}")
    assert t < n, "thu vùng ngây thơ vẫn trùng hết — cửa 5 không phân biệt được"


# ── cửa 6 ───────────────────────────────────────────────────────────────────────────────────────


def test_cua6_luoi_chuan() -> None:
    assert heal_van.CANON_PX == pipeline.PREVIEW_MAX, "CANON_PX phải bằng PREVIEW_MAX (khổ khung xem)"
    for (W, H) in ((8192, 5464), (5464, 8192), (6000, 4000), (3196, 2132)):
        pw, ph = core.proxy_size(W, H, pipeline.PREVIEW_MAX)
        assert heal_van.luoi_chuan(H, W) == (ph, pw), f"{W}×{H}: lưới chuẩn ≠ khổ khung xem"
        assert heal_van.luoi_chuan(ph, pw) == (ph, pw), f"khung xem {pw}×{ph} phải là chính nó"
    rng = np.random.default_rng(0)
    for (H, W) in ((2132, 3196), (5464, 8192)):
        u8 = cv2.GaussianBlur((rng.random((H, W, 3)) * 255).astype(np.uint8), (0, 0), 1.0)
        pw, ph = core.proxy_size(W, H, pipeline.PREVIEW_MAX)
        P = cv2.resize(u8, (pw, ph), interpolation=cv2.INTER_AREA)
        a = heal_van._thu_nhu_khung_xem(u8.astype(np.float32) / 255.0, 100, 400, 200, 700, ph, pw)   # noqa: SLF001
        d = np.abs(np.rint(a * 255).astype(int) - P[100:400, 200:700].astype(int))
        assert d.max() <= 1 and (d > 0).mean() <= 1e-4, f"{W}×{H}: thu vùng lệch khung xem (max {d.max()}, {(d > 0).mean():.5f})"


# ── cửa 7 ───────────────────────────────────────────────────────────────────────────────────────


def test_cua7_thu_vien_vang_thi_ra_quick() -> None:
    img = vet(da(500, 700), 350, 250, 12)
    pts = [0.5, 0.5, 0.52, 0.5]
    cu = (heal_van._LIB, heal_van._DA_THU)                   # noqa: SLF001
    heal_van._LIB, heal_van._DA_THU = None, True             # noqa: SLF001
    try:
        assert not heal_van.kha_dung()
        a = _ap(img, _net(0, 0, 16, 700, "", pts=pts))
        b = _ap(img, _net(0, 0, 16, 700, "", mode="quick", pts=pts))
        assert np.array_equal(a, b), "thư viện vắng: nét `van` phải ra ĐÚNG ảnh `quick`"
        assert not np.array_equal(a, img)
    finally:
        heal_van._LIB, heal_van._DA_THU = cu                 # noqa: SLF001
    assert heal_van.kha_dung(), "thư viện đi kèm phải nạp được trên máy này"


# ── cửa 8 ───────────────────────────────────────────────────────────────────────────────────────


def test_cua8_hop_dong() -> None:
    assert "van" in healing.MODES
    assert healing.HealStroke().kieu == ""
    p = RetouchParams.from_dict({"heal": {"strokes": [
        {"mode": "van", "radius": 0.01, "points": [0.5, 0.5], "enabled": True, "kieu": "gan"},
        {"mode": "quick", "radius": 0.01, "points": [0.5, 0.5], "enabled": True}]}})
    assert isinstance(p.heal.strokes[0], healing.HealStroke) and p.heal.strokes[0].kieu == "gan"
    assert p.heal.strokes[1].kieu == ""
    for la in (None, "", "GAN", "tạo", 3, "xyz"):
        assert heal_van.chuan_kieu(la) == "", f"kiểu lạ {la!r} phải về vân thật"
    for k in heal_van.KIEU:
        assert heal_van.chuan_kieu(k) == k
    pv = healing.HealParams(strokes=[_net(0.5, 0.5, 10, 100)])
    assert not healing.uses_ai(pv) and healing.cost_estimate(pv)["ai_strokes"] == 0
    assert healing.signature(pv) != healing.signature(healing.HealParams(strokes=[_net(0.5, 0.5, 10, 100, "gan")]))

    sys.path.insert(0, str(ROOT / "engine" / "server"))
    from server import service               # noqa: E402

    class _Vo(service.Handler):
        def __init__(self) -> None:          # noqa: D401 — không gọi super: không socket
            self.ra: Any = None

        def _json(self, code: int, obj: Any) -> None:   # noqa: ANN401
            self.ra = (code, obj)

    v = _Vo()
    v._health()
    feats = v.ra[1]["features"]
    assert ("healVan" in feats) == heal_van.kha_dung(), f"`healVan` phải khai ĐÚNG KHI có thư viện: {feats}"
    cu = (heal_van._LIB, heal_van._DA_THU)                   # noqa: SLF001
    heal_van._LIB, heal_van._DA_THU = None, True             # noqa: SLF001
    try:
        v._health()
        assert "healVan" not in v.ra[1]["features"], "thư viện vắng mà /health vẫn khai `healVan`"
    finally:
        heal_van._LIB, heal_van._DA_THU = cu                 # noqa: SLF001


# ── cửa 9 ───────────────────────────────────────────────────────────────────────────────────────


def test_cua9_thu_vien_khong_cu_hon_ma() -> None:
    cc = shutil.which("cc")
    if not cc:
        print("      BỎ QUA: máy không có `cc` — không kiểm được libheal.dylib khớp heal_pixels.c")
        return
    src = ROOT / "engine" / "retouch" / "native" / "heal_pixels.c"
    tmp = Path(tempfile.mkdtemp(prefix="sky-heal-"))
    try:
        lib = tmp / "libheal.dylib"
        r = subprocess.run([cc, "-O2", "-shared", "-fPIC", "-o", str(lib), str(src)],
                           capture_output=True, text=True, timeout=120)
        assert r.returncode == 0, f"biên dịch heal_pixels.c hỏng: {r.stderr[-400:]}"
        img = vet(da(1066, 1598), 700, 500, 12)
        nets = [_net(700 / 1598, 500 / 1066, 16, 1598, k) for k in heal_van.KIEU]
        di_kem = [_ap(img, s) for s in nets]
        cu = (heal_van._LIB, heal_van._DA_THU, heal_van._duong_dylib)   # noqa: SLF001
        heal_van._LIB, heal_van._DA_THU = None, False                     # noqa: SLF001
        heal_van._duong_dylib = lambda: lib                               # noqa: SLF001
        try:
            moi = [_ap(img, s) for s in nets]
        finally:
            heal_van._LIB, heal_van._DA_THU, heal_van._duong_dylib = cu   # noqa: SLF001
        for k, a, b in zip(heal_van.KIEU, di_kem, moi):
            assert np.array_equal(a, b), (f"kiểu {k!r}: libheal.dylib đi kèm KHÁC bản vừa biên dịch từ "
                                          "heal_pixels.c — sửa C mà quên build lại (xem README-build.txt)")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


# ── cửa 10 ──────────────────────────────────────────────────────────────────────────────────────


def test_cua10_identity_mode_cu() -> None:
    img = vet(da(500, 700, seed=9), 300, 200, 12)
    pts = [0.43, 0.4, 0.46, 0.41]
    for mode, extra in (("quick", {}), ("clone", {"source": [0.2, 0.7]}),
                        ("patch", {"offset": [0.2, 0.1]})):
        p_pts = [0.4, 0.4, 0.5, 0.4, 0.5, 0.5, 0.4, 0.5] if mode == "patch" else pts
        a = _ap(img, healing.HealStroke(mode=mode, radius=0.015, points=p_pts, **extra))
        b = _ap(img, healing.HealStroke(mode=mode, radius=0.015, points=p_pts, kieu="gan", **extra))
        c = healing.apply(img, RetouchParams.from_dict({"heal": {"strokes": [
            {"mode": mode, "radius": 0.015, "points": p_pts, "enabled": True, **extra}]}}).heal)
        assert np.array_equal(a, b) and np.array_equal(a, c), f"`kieu` làm đổi mode cũ `{mode}`"


TESTS = [
    ("vân", "cua1_2_soc_va_ngoai_vet", test_cua1_2_van_soc_va_ngoai_vet_khong_doi),
    ("tất định", "cua3_hai_luot_trung_bit", test_cua3_tat_dinh),
    ("đối chứng", "cua4_van_da_quanh_1", test_cua4_doi_chung_duong_van_da),
    ("xem=xuất", "cua5_trung_manh", test_cua5_xem_thu_bang_xuat),
    ("lưới", "cua6_luoi_chuan", test_cua6_luoi_chuan),
    ("lui", "cua7_vang_thu_vien", test_cua7_thu_vien_vang_thi_ra_quick),
    ("hợp đồng", "cua8_mode_kieu_health", test_cua8_hop_dong),
    ("thư viện", "cua9_dylib_khop_ma", test_cua9_thu_vien_khong_cu_hon_ma),
    ("identity", "cua10_mode_cu", test_cua10_identity_mode_cu),
]


def main() -> int:
    setup_module()
    ok = True
    dat = 0
    for group, name, fn in TESTS:
        t0 = time.time()
        try:
            fn()
            dat += 1
            print(f"  ĐẠT  [{group}] {name}  ({time.time() - t0:.1f}s)")
        except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
            ok = False
            print(f"  HỎNG [{group}] {name}: {type(exc).__name__}: {exc}")
    print("=" * 72)
    if not TESTS:
        ok = False
    print(("ĐẠT" if ok else "HỎNG") + f" {dat}/{len(TESTS)} phép · {len({g for g, _, _ in TESTS})} nhóm")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
