# -*- coding: utf-8 -*-
"""
KHỬ NHIỄU MÀU WAVELET + KHỬ ĐIỂM XUNG — `noise.chroma_method` / `noise.impulse` (HM-RT-22).

Thuật toán ở `retouch/noise_wavelet.py`; móc vào `noise.reduce`. Bàn đo đầy đủ (4–6 ảnh 1600 px, ba mức
nhiễu, quét hằng, 45 MP): `engine/bench/do_nr_wavelet.py`. File này là CỔNG — ảnh nhỏ, chạy nhanh.

=================================================================================================
CHÍN CỬA ĐƯỢC CANH
=================================================================================================
    1  IDENTITY — preset cũ (không có hai khoá) ⇒ `guided` + 0; `reduce` TRÙNG BIT bản `noise.py` TRƯỚC
       mục này (nạp từ fixture `GOC_TRUOC`) trên 9 bộ thanh; đường mặc định KHÔNG gọi `noise_wavelet`
    2  ĐỐI CHỨNG DƯƠNG — ảnh sạch + nhiễu nặng tổng hợp: wavelet ở mức tốt nhất sạch hơn guided ở mức
       tốt nhất của nó, và xoá phần lớn nhiễu màu
    3  Xem thử = xuất: khử ở khổ 2× rồi thu ≈ khử ở khổ nhỏ (sai lệch ≪ lượng đã khử)
    4  Vế luma giữ viền: `color_detail` 100 loang qua viền sáng ít hơn hẳn `color_detail` 0
    5  Điểm xung: bắt ≥ 95% xung một kênh ở vùng tối, sai số tại xung giảm ≥ 5 lần; pixel KHÔNG xung
       trùng bit — cả ở Lab lẫn ở BGR ra khỏi `reduce`
    6  Giá trên ảnh sạch: impulse 30 chạm ≤ 0,05% pixel; không có xung ⇒ trả CHÍNH mảng vào, `reduce`
       trả ảnh trùng bit
    7  Giá trị lạ ⇒ `guided` / 0, không ném
    8  Hai bản chép tay: `types.ts` (kiểu + TEMPLATE) khớp `params.py`; `/health.features` có `nrWavelet`;
       sổ đoạn chân dung khai hai trường mới là trường node 03 ĐỌC
    9  Pipeline: `render_file` — chỉ đổi cách mà thanh Color ở 0 ⇒ file TRÙNG BIT params rỗng; wavelet
       với Color > 0 ⇒ file ĐỔI và khác guided

Chạy:  engine/.venv/bin/python -u tests/test_nr_wavelet.py       (~15 s)
"""
from __future__ import annotations

import atexit
import gzip
import hashlib
import importlib.util
import re
import shutil
import sys
import tempfile
import time
import types
from pathlib import Path
from typing import Any

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, noise, noise_wavelet, pipeline  # noqa: E402
from retouch.params import NoiseParams, RetouchParams      # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"
SRC_NAME = "demo_train_1.JPG"
#: Cây NGAY TRƯỚC HM-RT-22 — bản `noise.py` mà cửa 1 so trùng bit.
GOC_TRUOC = "moc_truoc/noise_nr_wavelet.py.gz"   # bản chép `gzip -9n` trong kho — KHÔNG đọc lịch sử Git (nguồn gốc: moc_truoc/NGUON.md)
SHA_TRUOC = "48edf5505c7a695afaa598dcaf4b9c912597e2a52585c562f777d5bc7ccb1308"   # sha256 bản giải nén


def _doc_moc_truoc() -> str:
    """Mã nguồn bản trước từ fixture. Thiếu file / hỏng gzip / lệch sha256 ⇒ NÉM (cửa 1 đỏ), không bỏ qua."""
    raw = gzip.decompress((Path(__file__).resolve().parent / GOC_TRUOC).read_bytes())
    assert hashlib.sha256(raw).hexdigest() == SHA_TRUOC, f"{GOC_TRUOC} lệch sha256 ghi ở moc_truoc/NGUON.md"
    return raw.decode("utf-8")

_TMP: Path | None = None
_ANH: dict[int, np.ndarray] = {}


def _tmp() -> Path:
    global _TMP
    if _TMP is None:
        _TMP = Path(tempfile.mkdtemp(prefix="nr-wavelet-"))
        # Lối pytest (run_all) không đi qua `main()` ⇒ dọn thư mục tạm lúc tiến trình thoát, cả hai lối.
        atexit.register(shutil.rmtree, _TMP, True)
    return _TMP


def _sach(canh: int) -> np.ndarray:
    """Ảnh demo 45 MP thu về cạnh dài `canh` (INTER_AREA ⇒ nhiễu gốc đã trung bình mất) — float32 0..1."""
    if canh not in _ANH:
        img = core.imread(DEMO / SRC_NAME)
        if img is None:
            raise FileNotFoundError(f"Không đọc được ảnh demo: {DEMO / SRC_NAME}")
        h, w = img.shape[:2]
        k = canh / max(h, w)
        img = cv2.resize(img, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
        _ANH[canh] = img.astype(np.float32) / 255.0
    return _ANH[canh].copy()


def _nhieu(sach: np.ndarray, k_shot: float, k_read: float, seed: int) -> np.ndarray:
    """Cùng mô hình nhiễu với `bench/do_nr_wavelet.py` (miền tuyến tính, riêng từng kênh, nửa loang)."""
    rng = np.random.default_rng(seed)
    lin = core.linear(np.clip(sach, 0.0, 1.0))
    trang = rng.standard_normal(sach.shape).astype(np.float32)
    mo = cv2.GaussianBlur(trang, (0, 0), 1.5)
    mo /= float(mo.std()) + 1e-9
    f = 0.5 * trang + 0.5 * mo
    f /= float(f.std()) + 1e-9
    return core.gamma(np.clip(lin + np.sqrt(k_shot * lin + k_read * k_read) * f, 0.0, 1.0)).astype(np.float32)


NANG = (0.0064, 0.008)
VUA = (0.0016, 0.004)


def _de_mau(ra: np.ndarray, lab_sach: np.ndarray, mask: np.ndarray | None = None) -> float:
    lab = core.to_lab(np.clip(ra, 0.0, 1.0))
    d = np.sqrt((lab[:, :, 1] - lab_sach[:, :, 1]) ** 2 + (lab[:, :, 2] - lab_sach[:, :, 2]) ** 2)
    return float(d[mask].mean() if mask is not None else d.mean())


# ── cửa 1 ────────────────────────────────────────────────────────────────────────────────────


def _noise_truoc() -> types.ModuleType:
    """`retouch/noise.py` bản `GOC_TRUOC`, nạp như một module anh em trong gói `retouch`."""
    src = _doc_moc_truoc()
    assert "noise_wavelet" not in src, "bản gốc không được biết tới noise_wavelet"
    p = _tmp() / "noise_truoc.py"
    p.write_text(src, encoding="utf-8")
    spec = importlib.util.spec_from_file_location("retouch._noise_truoc_hm_rt_22", p)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    mod.__package__ = "retouch"
    spec.loader.exec_module(mod)
    return mod


def test_cua1_mac_dinh_trung_bit_ban_truoc() -> None:
    p = RetouchParams.from_dict({"noise": {"color": 60, "luminance": 40}}).noise
    assert p.chroma_method == "guided" and p.impulse == 0.0, "preset cũ phải nhận mặc định guided + 0"
    cu = _noise_truoc()
    img = _nhieu(_sach(600), *VUA, seed=1)
    bo = [dict(color=c, luminance=l, color_detail=cd, luminance_detail=ld)
          for c, l, cd, ld in ((0, 0, 50, 50), (60, 0, 50, 50), (0, 60, 50, 50), (60, 60, 50, 50),
                               (100, 100, 0, 0), (100, 100, 100, 100), (30, 70, 20, 80),
                               (1, 0, 50, 50), (0, 1, 50, 50))]
    for kw in bo:
        moi = noise.reduce(img, NoiseParams(**kw))
        truoc = cu.reduce(img, NoiseParams(**kw))
        assert moi.dtype == truoc.dtype and np.array_equal(moi, truoc), f"lệch bản trước ở {kw}"
    # Đường mặc định KHÔNG được chạm module mới: gỡ hai hàm của nó đi mà kết quả vẫn y nguyên.
    goc = (noise_wavelet.impulse, noise_wavelet.chroma_wavelet)

    def _cam(*_a: Any, **_k: Any) -> Any:
        raise AssertionError("đường mặc định gọi vào noise_wavelet")

    noise_wavelet.impulse = noise_wavelet.chroma_wavelet = _cam  # type: ignore[assignment]
    try:
        for kw in bo:
            # `reduce` nuốt mọi ngoại lệ và trả ảnh vào — so với bản trước để lời gọi lén lộ ra.
            assert np.array_equal(noise.reduce(img, NoiseParams(**kw)), cu.reduce(img, NoiseParams(**kw)))
    finally:
        noise_wavelet.impulse, noise_wavelet.chroma_wavelet = goc


# ── cửa 2 ────────────────────────────────────────────────────────────────────────────────────


def test_cua2_doi_chung_duong_nhieu_nang() -> None:
    sach = _sach(800)
    lab_s = core.to_lab(sach)
    n = _nhieu(sach, *NANG, seed=5)
    goc = _de_mau(n, lab_s)
    tot = {m: min(_de_mau(noise.reduce(n, NoiseParams(color=c, chroma_method=m)), lab_s)
                  for c in (40, 60, 80, 100))
           for m in ("guided", "wavelet")}
    print(f"      ΔE màu: nhiễu {goc:.2f} · guided tốt nhất {tot['guided']:.2f} · "
          f"wavelet tốt nhất {tot['wavelet']:.2f}")
    assert tot["wavelet"] < 0.4 * goc, "wavelet phải xoá phần lớn nhiễu màu nặng"
    assert tot["wavelet"] < 0.8 * tot["guided"], "ở nhiễu nặng wavelet phải sạch hơn hẳn guided"


# ── cửa 3 ────────────────────────────────────────────────────────────────────────────────────


def test_cua3_xem_thu_bang_xuat() -> None:
    lon = _nhieu(_sach(2000), *NANG, seed=9)
    h, w = lon.shape[:2]
    nho = cv2.resize(lon, (w // 2, h // 2), interpolation=cv2.INTER_AREA)
    p = NoiseParams(color=80, chroma_method="wavelet")
    xuat = cv2.resize(noise.reduce(lon, p), (w // 2, h // 2), interpolation=cv2.INTER_AREA)
    xem = noise.reduce(nho, p)
    lech = _de_mau(xem, core.to_lab(np.clip(xuat, 0.0, 1.0)))
    da_khu = _de_mau(xem, core.to_lab(nho))
    print(f"      xem↔xuất {lech:.3f} ΔE · lượng đã khử {da_khu:.2f} ΔE · tỉ số {lech / da_khu:.3f}")
    assert noise_wavelet.so_tang(lon.shape) == noise_wavelet.so_tang(nho.shape) + 1, "số tầng phải theo khổ"
    assert lech < 0.1 * da_khu, "khử ở khổ xuất rồi thu phải gần khử ở khổ xem"


# ── cửa 4 ────────────────────────────────────────────────────────────────────────────────────


def test_cua4_ve_luma_giu_vien() -> None:
    h, w = 400, 400
    lab = np.zeros((h, w, 3), np.float32)
    lab[:, : w // 2] = (25.0, 35.0, 20.0)       # áo đỏ sẫm
    lab[:, w // 2:] = (60.0, -5.0, -25.0)        # phông xanh sáng hơn
    sach = core.from_lab(lab)
    lab_s = core.to_lab(sach)
    rng = np.random.default_rng(3)
    f = rng.standard_normal(sach.shape).astype(np.float32)
    n = np.clip(sach + 0.06 * f, 0.0, 1.0).astype(np.float32)
    dai = np.zeros((h, w), bool)
    dai[:, w // 2 - 4: w // 2 + 4] = True
    v = {d: _de_mau(noise.reduce(n, NoiseParams(color=100, color_detail=d, chroma_method="wavelet")), lab_s, dai)
         for d in (0, 100)}
    goc = _de_mau(n, lab_s, dai)
    print(f"      ΔE trên dải viền 8 px: nhiễu {goc:.2f} · detail 0 {v[0]:.2f} · detail 100 {v[100]:.2f}")
    assert v[100] < v[0] - 2.0, "`color_detail` cao phải giữ viền màu tốt hơn hẳn"
    assert v[100] < goc, "ở detail 100 dải viền phải sạch hơn ảnh chưa khử"


# ── cửa 5 ────────────────────────────────────────────────────────────────────────────────────


def _cam_xung(seed: int) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """(ảnh có xung, ảnh trước khi cấy, y, x) — 200 xung một kênh +0,35…0,8 ở vùng TỐI (L < 35)."""
    n = _nhieu(_sach(800), *VUA, seed=seed)
    truoc = n.copy()
    lab0 = core.to_lab(n)
    rng = np.random.default_rng(seed + 1)
    ys, xs = np.nonzero(lab0[4:-4, 4:-4, 0] < 35.0)
    chon = rng.choice(len(ys), size=200, replace=False)
    y, x = ys[chon] + 4, xs[chon] + 4
    k = rng.integers(0, 3, size=200)
    n[y, x, k] = np.clip(n[y, x, k] + rng.uniform(0.35, 0.8, size=200), 0.0, 1.0)
    return n, truoc, y, x


def test_cua5_xung_bat_thay_va_giu_bit() -> None:
    n, truoc, y, x = _cam_xung(11)
    lab = core.to_lab(n)
    lab0 = core.to_lab(truoc)
    m = noise_wavelet.impulse_mask(lab, 0.6)
    ra = noise_wavelet.impulse(lab, 0.6)
    bat = float(m[y, x].mean())
    e0 = float(np.sqrt(((lab[y, x] - lab0[y, x]) ** 2).sum(-1)).mean())
    e1 = float(np.sqrt(((ra[y, x] - lab0[y, x]) ** 2).sum(-1)).mean())
    print(f"      bắt {bat * 100:.1f}% · sai số tại xung {e0:.1f} → {e1:.1f} ΔE · mặt nạ {int(m.sum())} px")
    assert bat >= 0.95, "impulse 60 phải bắt ≥ 95% xung rõ ở vùng tối"
    assert e1 < 0.2 * e0, "pixel xung phải được thay bằng màu láng giềng"
    assert np.array_equal(ra[~m], lab[~m]), "pixel KHÔNG xung phải giữ nguyên từng bit (Lab)"
    out = noise.reduce(n, NoiseParams(impulse=60))
    assert np.array_equal(out[~m], n[~m]), "pixel KHÔNG xung phải giữ nguyên từng bit (BGR ra khỏi reduce)"
    assert not np.array_equal(out[m], n[m])


# ── cửa 6 ────────────────────────────────────────────────────────────────────────────────────


def test_cua6_gia_tren_anh_sach() -> None:
    sach = _sach(800)
    ti_le = float(noise_wavelet.impulse_mask(core.to_lab(sach), 0.3).mean())
    print(f"      impulse 30 trên ảnh sạch chạm {ti_le * 100:.4f}% pixel")
    assert ti_le <= 0.0005, "impulse 30 không được chạm quá 0,05% pixel ảnh sạch"
    phang = np.full((120, 160, 3), 0.42, np.float32)
    lab = core.to_lab(phang)
    assert noise_wavelet.impulse(lab, 1.0) is lab, "không có xung ⇒ trả CHÍNH mảng vào"
    assert np.array_equal(noise.reduce(phang, NoiseParams(impulse=100)), phang)


# ── cửa 7 ────────────────────────────────────────────────────────────────────────────────────


def test_cua7_gia_tri_la() -> None:
    for la in (None, "", "xyz", 5, "guided ", {"m": 1}, ["wavelet"]):
        assert noise.chroma_method(NoiseParams(chroma_method=la)) == "guided", la  # type: ignore[arg-type]
    for dung in ("wavelet", "WAVELET", " Wavelet "):
        assert noise.chroma_method(NoiseParams(chroma_method=dung)) == "wavelet", dung
    for la, mong in ((None, 0.0), ("abc", 0.0), (float("nan"), 0.0), (-5, 0.0), ("30", 0.3), (1e9, 1.0)):
        assert noise._impulse_of(NoiseParams(impulse=la)) == mong, la  # type: ignore[arg-type]
    img = _nhieu(_sach(300), *VUA, seed=2)
    for bad in ({"chroma_method": None, "color": 50}, {"impulse": "x"}, {"impulse": None, "color": 10}):
        p = RetouchParams.from_dict({"noise": bad}).noise
        out = noise.reduce(img, p)
        assert out.shape == img.shape and np.isfinite(out).all(), bad
    # Rác ở `impulse` không kéo đổ phần khử màu hợp lệ đi cùng nó.
    a = noise.reduce(img, RetouchParams.from_dict({"noise": {"impulse": "x", "color": 50}}).noise)
    b = noise.reduce(img, NoiseParams(color=50))
    assert np.array_equal(a, b)


# ── cửa 8 ────────────────────────────────────────────────────────────────────────────────────


def test_cua8_hai_ban_chep_tay() -> None:
    ts = (ROOT / "app" / "src" / "lib" / "types.ts").read_text(encoding="utf-8")
    m = re.search(r"export type NoiseChromaMethod\s*=\s*([^;]+);", ts)
    assert m, "không thấy `NoiseChromaMethod` trong types.ts"
    assert tuple(re.findall(r"'([^']+)'", m.group(1))) == noise.CHROMA_METHODS
    tpl = re.search(r"noise:\s*\{([^}]*)\}", ts[ts.index("const TEMPLATE"):])
    assert tpl, "không thấy TEMPLATE.noise"
    mac = NoiseParams()
    assert f"chroma_method: '{mac.chroma_method}'" in tpl.group(1)
    assert f"impulse: {mac.impulse:g}" in tpl.group(1)
    assert noise.CHROMA_METHODS[0] == mac.chroma_method == "guided", "mặc định phải là cách cũ"
    src = (ROOT / "engine" / "server" / "service.py").read_text(encoding="utf-8")
    assert '"nrWavelet"' in src, "`/health.features` chưa công bố cờ 'nrWavelet'"
    doc = pipeline.DOAN_PORTRAIT.doc["noise"]
    assert "chroma_method" in doc and "impulse" in doc, "sổ đoạn chân dung phải khai hai trường node 03 đọc"


# ── cửa 9 ────────────────────────────────────────────────────────────────────────────────────


_DEM = 0


def _render(params: dict[str, Any]) -> str:
    global _DEM
    _DEM += 1
    out_dir = _tmp() / f"lan{_DEM:02d}"
    out_dir.mkdir(parents=True, exist_ok=True)
    src = _tmp() / "src.png"
    if not src.exists():
        core.imwrite(src, (np.clip(_nhieu(_sach(700), *VUA, seed=4), 0, 1) * 255 + 0.5).astype(np.uint8),
                     [cv2.IMWRITE_PNG_COMPRESSION, 1])
    r = pipeline.render_file({"path": str(src), "params": params, "outName": "ANH"},
                             {"outputDir": str(out_dir), "format": "png"})
    return hashlib.sha256(Path(r["output"]).read_bytes()).hexdigest()


def test_cua9_pipeline_render_file() -> None:
    rong = _render({})
    assert _render({"noise": {"chroma_method": "wavelet"}}) == rong, "chỉ đổi cách (Color 0) phải trùng bit"
    assert _render({"noise": {"impulse": 0, "chroma_method": "guided"}}) == rong
    g = _render({"noise": {"color": 70}})
    wv = _render({"noise": {"color": 70, "chroma_method": "wavelet"}})
    assert g != rong and wv != rong and wv != g, "wavelet với Color > 0 phải đổi file và khác guided"


TESTS = [
    ("bất biến", "cua1_mac_dinh_trung_bit_ban_truoc", test_cua1_mac_dinh_trung_bit_ban_truoc),
    ("đối chứng", "cua2_nhieu_nang", test_cua2_doi_chung_duong_nhieu_nang),
    ("xem = xuất", "cua3_xem_thu_bang_xuat", test_cua3_xem_thu_bang_xuat),
    ("viền", "cua4_ve_luma_giu_vien", test_cua4_ve_luma_giu_vien),
    ("xung", "cua5_bat_thay_giu_bit", test_cua5_xung_bat_thay_va_giu_bit),
    ("xung", "cua6_gia_tren_anh_sach", test_cua6_gia_tren_anh_sach),
    ("hằng số", "cua7_gia_tri_la", test_cua7_gia_tri_la),
    ("hằng số", "cua8_hai_ban_chep_tay", test_cua8_hai_ban_chep_tay),
    ("pipeline", "cua9_render_file", test_cua9_pipeline_render_file),
]


def main() -> int:
    ok = True
    dat = 0
    print(f"ảnh nguồn: {SRC_NAME} thu nhỏ + nhiễu tổng hợp · so bản trước ở {GOC_TRUOC}")
    try:
        for group, name, fn in TESTS:
            t0 = time.time()
            try:
                fn()
                dat += 1
                print(f"  ĐẠT  [{group}] {name}  ({time.time() - t0:.1f}s)")
            except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
                ok = False
                print(f"  HỎNG [{group}] {name}: {type(exc).__name__}: {exc}")
    finally:
        if _TMP is not None:
            shutil.rmtree(_TMP, ignore_errors=True)
    print("=" * 72)
    if not TESTS:
        ok = False
    print(("ĐẠT" if ok else "HỎNG") + f" {dat}/{len(TESTS)} phép · "
          f"{len({g for g, _, _ in TESTS})} nhóm")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
