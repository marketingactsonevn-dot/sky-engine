# -*- coding: utf-8 -*-
"""
Kiểm chứng các cải tiến Engine Python:
  1. Wavelet 45 MP theo dải ngang (`noise_wavelet.chroma_wavelet`): trùng bit với một lượt và giảm đỉnh RAM.
  2. Huỷ hợp tác giữa chừng trong vòng vá LaMa của `wrinkle._lama_chay` (`Cancelled` không bị nuốt).
"""
from __future__ import annotations

import sys
import tracemalloc
from pathlib import Path

import cv2
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import ai_ghep, core, defringe, noise_wavelet, pipeline, wrinkle  # noqa: E402
from retouch.params import NoiseParams  # noqa: E402


def test_chroma_wavelet_theo_dai_trung_bit_va_giam_ram(monkeypatch: pytest.MonkeyPatch) -> None:
    rng = np.random.default_rng(42)
    h, w = 1400, 1800
    lab = rng.normal(0.0, 12.0, (h, w, 3)).astype(np.float32)
    lab[..., 0] = np.clip(55.0 + lab[..., 0], 0.0, 100.0)

    monkeypatch.setattr(noise_wavelet, "_TILE_NGUONG_PX", 10_000_000)
    tracemalloc.start()
    ref = noise_wavelet.chroma_wavelet(lab, 0.75, 0.5)
    _, peak_full = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    monkeypatch.setattr(noise_wavelet, "_TILE_NGUONG_PX", 100_000)
    tracemalloc.start()
    tiled = noise_wavelet.chroma_wavelet(lab, 0.75, 0.5)
    _, peak_tiled = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    assert tiled.shape == ref.shape and tiled.dtype == np.float32
    assert float(np.max(np.abs(tiled - ref))) == 0.0
    assert peak_tiled < peak_full, f"expected tiled peak {peak_tiled} < full peak {peak_full}"


def test_wrinkle_lama_chay_dung_ngay_khi_bi_huy() -> None:
    calls = 0

    def _huy_sau_lan_dau() -> None:
        nonlocal calls
        calls += 1
        raise pipeline.Cancelled("user cancelled mid-wrinkle")

    base = np.full((64, 64, 3), 0.5, dtype=np.float32)
    lbl = np.zeros((64, 64), dtype=np.int32)
    lbl[10:25, 10:25] = 1
    stats = np.zeros((2, 5), dtype=np.int32)
    stats[1] = [10, 10, 15, 15, 225]
    job = {
        "base": base,
        "sim": base,
        "depth": np.zeros((64, 64), dtype=np.float32),
        "sigma_hi": 1.5,
        "comps": [(1.0, 1), (0.8, 1)],
        "lbl": lbl,
        "stats": stats,
        "score_map": np.ones((64, 64), dtype=np.float32),
        "cell_max": 32,
        "rg_c": 2,
        "clamp": np.ones((64, 64), dtype=np.float32),
        "area_cap": 10000.0,
        "hgt": 64,
        "wdt": 64,
        "ipd": 100.0,
        "t": None,
        "memo": None,
        "oy": 0,
        "ox": 0,
        "wl_floor": np.ones((64, 64), dtype=np.float32),
    }

    with pytest.raises(pipeline.Cancelled, match="mid-wrinkle"):
        wrinkle._lama_chay(job, chi_memo=False, kiem_huy=_huy_sau_lan_dau)
    assert calls == 1


def test_defringe_xoa_vien_tim_luc_va_bao_ve_da_moi() -> None:
    # Ảnh tương phản trắng/đen với vệt quang sai tím (+R,+B, thấp G) dọc mép cột 100
    h, w = 200, 200
    img = np.full((h, w, 3), 0.12, dtype=np.float32)
    img[:, 100:, :] = 0.92
    # Vệt quang sai tím rộng 3 px ngay ranh tương phản
    img[:, 99:102, 0] = 0.78   # B
    img[:, 99:102, 1] = 0.18   # G
    img[:, 99:102, 2] = 0.80   # R

    # Identity khi defringe == 0
    same = defringe.apply(img, NoiseParams(defringe=0.0))
    assert same is img

    # Khử viền tím mạnh ở vùng không bảo vệ
    fixed = defringe.apply(img, NoiseParams(defringe=90.0, defringe_radius=2.0))
    lab_in = core.to_lab(img)
    lab_out = core.to_lab(fixed)
    sat_in = float(np.hypot(lab_in[:, 99:102, 1], lab_in[:, 99:102, 2]).mean())
    sat_out = float(np.hypot(lab_out[:, 99:102, 1], lab_out[:, 99:102, 2]).mean())
    assert sat_out < sat_in * 0.65, f"expected purple fringe suppression: {sat_in:.2f} -> {sat_out:.2f}"
    # Kênh L (độ sáng/nét) không bị làm mờ đáng kể
    assert float(np.abs(lab_out[:, :, 0] - lab_in[:, :, 0]).max()) < 1.5

    # Khi có mặt nạ bảo vệ da/môi ở nửa trên, nửa trên phải giữ nguyên
    prot = np.zeros((h, w), dtype=np.float32)
    prot[:100, :] = 1.0
    fixed_prot = defringe.apply(img, NoiseParams(defringe=90.0, defringe_radius=2.0), protect=prot)
    assert float(np.max(np.abs(fixed_prot[:95] - img[:95]))) < 1e-3
    assert float(np.max(np.abs(fixed_prot[110:, 99:102] - img[110:, 99:102]))) > 0.05


def test_ai_ghep_khop_mau_doc_khong_gian_va_vanh_sat_mep() -> None:
    # 1. Nền có độ dốc lệch màu VAE theo trục X (−4..+4 Lab): mặt phẳng không gian giảm ΔE00 rõ rệt
    w, h = 512, 512
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    goc = np.stack([
        np.clip(90 + 60 * xx / w, 0, 255),
        np.clip(110 + 40 * yy / h, 0, 255),
        np.clip(130 - 30 * xx / w, 0, 255),
    ], axis=-1).astype(np.uint8)
    m = np.zeros((h, w), dtype=np.uint8)
    m[140:370, 140:370] = 255
    lab = cv2.cvtColor(goc.astype(np.float32) / 255.0, cv2.COLOR_BGR2Lab)
    nx = (xx / (w - 1)) * 2.0 - 1.0
    lab[..., 0] += 3.0 + 4.0 * nx
    lab[..., 1] += -2.0 + 3.0 * nx
    sinh = np.clip(cv2.cvtColor(lab, cv2.COLOR_Lab2BGR) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    plan = {"width": w, "height": h, "x": 0, "y": 0, "imageWidth": w, "imageHeight": h}

    out_fix, _ = ai_ghep.ghep_hop(goc, sinh, m, plan, lam_mem=True, khop_mau=True)
    out_raw, _ = ai_ghep.ghep_hop(goc, sinh, m, plan, lam_mem=True, khop_mau=False)
    err_fix = float(np.abs(out_fix[m > 0].astype(np.float32) - goc[m > 0].astype(np.float32)).mean())
    err_raw = float(np.abs(out_raw[m > 0].astype(np.float32) - goc[m > 0].astype(np.float32)).mean())
    assert err_fix < err_raw * 0.35, f"spatial colour seam fix failed: {err_raw:.2f} -> {err_fix:.2f}"

    # 2. Vùng tô rất lớn sát mép hộp (không đủ 64 px ở vành 24..48 px) vẫn phải dự phòng về vành 8..48 px
    m_big = np.zeros((h, w), dtype=np.uint8)
    m_big[14:h - 14, 14:w - 14] = 255
    _, meta = ai_ghep.ghep_hop(goc, sinh, m_big, plan, lam_mem=True, khop_mau=True)
    assert meta["vanhMau"] >= ai_ghep.VANH_TOI_THIEU
    assert any(abs(v) > 0.5 for v in meta["deltaLab"])


def test_localadj_luma_range_mask():
    from retouch import localadj
    from retouch.params import LocalParams

    # Half dark (0.15), half bright (0.85) — radial layer covers whole image with +1.5 EV
    img = np.empty((64, 64, 3), dtype=np.float32)
    img[:, :32, :] = 0.15
    img[:, 32:, :] = 0.85

    layer_hi = localadj.LocalLayer(
        id="l1",
        kind="radial",
        cx=0.5,
        cy=0.5,
        rx=1.5,
        ry=1.5,
        feather=0.0,
        exposure=1.5,
        luma_min=60.0,
        luma_max=100.0,
        luma_smooth=5.0,
    )
    out = localadj.apply(img, LocalParams(layers=[layer_hi]))
    # Dark half (luma 15) must remain unchanged; bright half (luma 85) must brighten cleanly
    assert float(np.max(np.abs(out[:, :32, :] - img[:, :32, :]))) < 1e-4
    assert float(out[:, 32:, :].mean()) > float(img[:, 32:, :].mean()) + 0.1

    # Default luma range (0..100) applies to both dark and bright halves
    layer_full = localadj.LocalLayer(
        id="l2",
        kind="radial",
        cx=0.5,
        cy=0.5,
        rx=1.5,
        ry=1.5,
        feather=0.0,
        exposure=1.0,
    )
    out_full = localadj.apply(img, LocalParams(layers=[layer_full]))
    assert float(out_full[:, :32, :].mean()) > float(img[:, :32, :].mean()) + 0.05


def test_wb_pick_pixel_centre_symmetry():
    from retouch import lay_mau

    # Pixel-centre sampling at exact centre (0.5, 0.5) on an odd-sized 21×21 image must be
    # perfectly symmetric across left/right and top/bottom flips (previously skewed by 0.5 px).
    img = np.zeros((21, 21, 3), dtype=np.float32)
    img[:, :10] = [0.2, 0.2, 0.2]
    img[:, 10] = [0.5, 0.5, 0.5]
    img[:, 11:] = [0.8, 0.8, 0.8]
    a = lay_mau.o_mau(img, 0.5, 0.5, 0.001)
    b = lay_mau.o_mau(img[:, ::-1].copy(), 0.5, 0.5, 0.001)
    assert a is not None and b is not None
    assert a["tong"] == b["tong"] == 9
    assert np.allclose(a["lin"], b["lin"], atol=1e-6)


def test_defringe_giu_nguyen_pixel_vuot_sang_ngoai_vien() -> None:
    """Pixel sạch vượt sáng > 1.0 giữa chuỗi màu KHÔNG bị cắt cụt khi bật defringe."""
    sw = np.full((128, 128, 3), 0.12, dtype=np.float32)
    sw[:, 64:, :] = np.float32(1.35)
    sw[:, 63:66, 0] = 0.78
    sw[:, 63:66, 1] = 0.18
    sw[:, 63:66, 2] = 0.80
    out = defringe.apply(sw, NoiseParams(defringe=80.0, defringe_radius=2.0))
    assert out[10, 110, 0] == np.float32(1.35)


def test_vignette_chia_dai_trung_bit_toan_khung(monkeypatch: pytest.MonkeyPatch) -> None:
    """Đường chia dải tiết kiệm RAM của `vignette.apply` khớp tuyệt đối công thức gốc (≤ 1 ULP cv2.pow)."""
    from retouch import vignette
    from retouch.params import VignetteParams

    rng = np.random.default_rng(7)
    img = rng.uniform(0.0, 1.1, (600, 800, 3)).astype(np.float32)
    for vp in (VignetteParams(amount=-55.0, midpoint=45.0, roundness=-20.0, feather=60.0, highlights=0.0),
               VignetteParams(amount=-55.0, midpoint=45.0, roundness=30.0, feather=40.0, highlights=65.0)):
        # Trường chia dải trùng bit từng float với field() toàn khung
        f_full = vignette.field(img.shape[:2], vp)
        assert np.array_equal(f_full[256:512], vignette._field_rows(600, 800, 256, 512, vp))

        # Tham chiếu toàn khung (theo đúng công thức gốc)
        g = f_full[..., None]
        hp = core.norm(vp.highlights)
        if hp > 0.0:
            lum = np.tensordot(img, vignette._LUMA_BGR, axes=([2], [0])).astype(np.float32)
            k = np.clip((lum - 0.55) / 0.45, 0.0, 1.0)
            g = 1.0 + (g - 1.0) * (1.0 - (hp * k * k)[..., None])
        ref = core.gamma(core.linear(np.clip(img, 0.0, 1.0)) * g)

        # Đường chia dải khổ lớn (ép hạ ngưỡng _FIELD_MEMO_MAX_PX): ≤ 1 ULP float32 (0 lệch ở 16-bit) & tất định
        monkeypatch.setattr(vignette, "_FIELD_MEMO_MAX_PX", 100_000)
        got = vignette.apply(img, vp)
        assert float(np.max(np.abs(got - ref))) <= 2e-7
        assert np.array_equal(got, vignette.apply(img, vp))


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))



