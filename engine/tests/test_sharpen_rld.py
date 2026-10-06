# -*- coding: utf-8 -*-
"""
LÀM NÉT GIẢI CHẬP RL + NGƯỠNG + KHỐNG CHẾ QUẦNG — `sharpen.method` / `threshold` / `halo` (HM-RT-20).

Thuật toán ở `retouch/sharpen.py` (khối HM-RT-20 cuối file); móc vào pipeline qua `canh_goc` (cạnh dài ảnh
gốc) ở `Session.render` và `_render_full`. Bàn đo đầy đủ (6 ảnh 45 MP, quét hằng, thời gian, xem↔xuất):
`engine/bench/do_sharpen_rld.py`. File này là CỔNG — ảnh nhỏ, chạy nhanh.

=================================================================================================
CHÍN CỬA ĐƯỢC CANH
=================================================================================================
    1  IDENTITY — preset cũ (không có ba khoá) ⇒ usm/0/0; `sharpen.apply` + `output_sharpen` TRÙNG BIT bản
       `sharpen.py` TRƯỚC mục này (nạp từ fixture `GOC_TRUOC`) trên 9 bộ thanh × 2 ảnh; ba khoá mới khi
       amount 0 ⇒ trả CHÍNH mảng vào
    2  ĐỐI CHỨNG DƯƠNG — sao Siemens nhoè Gauss σ 1 BIẾT TRƯỚC: RL cùng σ kéo MTF50 lên ≥ 1,4× bản nhoè và
       cao hơn USM mạnh nhất cùng σ; nhiều vòng (detail 100) ≥ ít vòng (detail 0)
    3  THƯ VIỆN — vòng lặp RL của SKY dưới đúng điều kiện của skimage (bắt đầu 0,5, đệm biên 0) trùng
       `skimage.restoration.richardson_lucy` tới sai số float32; hai đối chứng (biên lặp / bắt đầu từ ảnh)
       phải LỆCH — phép so không mù
    4  CHIA Ô — `rl_L` (ô 512 + lề ⌈16σ⌉, song song) trùng RL cả khung tới < 0,01 đơn vị L ở σ 0,75 / 1,5 / 3;
       ô bị mặt nạ che kín bỏ qua ⇒ trùng bit ảnh vào
    5  NGƯỠNG — ảnh nửa phẳng-nhiễu nửa sọc: thanh 50 bỏ phần lớn nét ở nửa phẳng mà giữ phần lớn ở nửa sọc
    6  KHỐNG CHẾ QUẦNG — cạnh bậc USM amount 150: vọt đỉnh giảm đơn điệu theo thanh, 100 ⇒ ~0, mà độ dốc
       cạnh KHÔNG giảm; RL bỏ qua `halo` (trùng bit)
    7  XEM = XUẤT — khung xem (cạnh gốc 4× khung) ⇒ RL trả đúng mảng vào; bản xuất thu về khổ xem lệch
       khung xem < ½ lệch của khung xem QUÊN quy bán kính, và lệch theo hướng an toàn (xuất không mềm hơn)
    8  PIPELINE — `Session.render` khung 800 của file 3200 ⇒ TRÙNG BIT params không làm nét (phiên có truyền
       `canh_goc`); `_render_full` khổ gốc ⇒ ĐỔI; đường «Nhanh» nạp 800 ⇒ trùng bit params rỗng
    9  Hai bản chép tay (`types.ts` kiểu + TEMPLATE ↔ `params.py`/`METHODS`), cờ `/health` `sharpenRld`,
       sổ đoạn chân dung (node 29, sau điểm cắt) + vân tay, giá trị lạ ⇒ usm / 0, không ném

Chạy:  engine/.venv/bin/python -u tests/test_sharpen_rld.py       (~30 s)
"""
from __future__ import annotations

import atexit
import dataclasses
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

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))
sys.path.insert(0, str(ROOT / "engine" / "tests"))

from retouch import core, pipeline, sharpen              # noqa: E402
from retouch.params import RetouchParams, SharpenParams  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"
SRC_NAME = "demo_train_1.JPG"
#: Cây TRƯỚC HM-RT-20: bản `sharpen.py` chưa biết `rl_L` (cửa 1 tự kiểm) mà cửa 1 so trùng bit.
GOC_TRUOC = "moc_truoc/sharpen_rld.py.gz"   # bản chép `gzip -9n` trong kho — KHÔNG đọc lịch sử Git (nguồn gốc: moc_truoc/NGUON.md)
SHA_TRUOC = "4e360bf6736e454a2f470398af1fcabb6c1c4b8319ec621ad0758acbce7ddbc9"   # sha256 bản giải nén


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
        _TMP = Path(tempfile.mkdtemp(prefix="sharpen-rld-"))
        atexit.register(shutil.rmtree, _TMP, True)
    return _TMP


def _that(canh: int) -> np.ndarray:
    """Ảnh demo 45 MP thu về cạnh dài `canh` (INTER_AREA, u8 → float32 0..1) — ảnh THẬT có mi, tóc, da."""
    if canh not in _ANH:
        img = core.imread(DEMO / SRC_NAME)
        if img is None:
            raise FileNotFoundError(f"Không đọc được ảnh demo: {DEMO / SRC_NAME}")
        h, w = img.shape[:2]
        k = canh / max(h, w)
        _ANH[canh] = cv2.resize(img, (round(w * k), round(h * k)),
                                interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
    return _ANH[canh].copy()


def _tong_hop() -> np.ndarray:
    rng = np.random.default_rng(20)
    base = cv2.GaussianBlur(rng.random((900, 1300, 3), dtype=np.float32), (0, 0), 2.5) * 0.8 + 0.1
    base[300:320, :, :] = 0.05                      # một vạch tối tương phản cao
    base += rng.standard_normal(base.shape).astype(np.float32) * np.float32(2.0 / 255)
    return base.astype(np.float32)


def _sharpen_truoc() -> types.ModuleType:
    """`retouch/sharpen.py` bản `GOC_TRUOC`, nạp như một module anh em trong gói `retouch`."""
    src = _doc_moc_truoc()
    assert "rl_L" not in src and "method_of" not in src, "bản gốc không được biết tới HM-RT-20"
    p = _tmp() / "sharpen_truoc.py"
    p.write_text(src, encoding="utf-8")
    spec = importlib.util.spec_from_file_location("retouch._sharpen_truoc_hm_rt_20", p)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    mod.__package__ = "retouch"
    spec.loader.exec_module(mod)
    return mod


# ── cửa 1 ────────────────────────────────────────────────────────────────────────────────────


_BO_THANH = [
    dict(amount=60, radius=1.0, detail=25, masking=0),
    dict(amount=100, radius=0.5, detail=0, masking=0),
    dict(amount=150, radius=3.0, detail=100, masking=0),
    dict(amount=80, radius=1.4, detail=50, masking=30),
    dict(amount=40, radius=2.0, detail=10, masking=100),
    dict(amount=120, radius=0.7, detail=75, masking=60),
    dict(amount=25, radius=1.0, detail=25, masking=15),
    dict(amount=150, radius=1.0, detail=100, masking=0, kich=(3000, 4500)),
    dict(amount=70, radius=2.5, detail=40, masking=50, kich=(8192, 5464)),
]


def test_cua1_mac_dinh_trung_bit_ban_truoc() -> None:
    cu = _sharpen_truoc()
    p = RetouchParams.from_dict({"sharpen": {"amount": 60, "radius": 1.2}}).sharpen
    assert (p.method, p.threshold, p.halo) == ("usm", 0.0, 0.0), "preset cũ phải về usm/0/0"
    n = 0
    for img in (_tong_hop(), _that(1600)):
        for bo in _BO_THANH:
            kich = bo.get("kich")
            sp = SharpenParams(**{k: v for k, v in bo.items() if k != "kich"})
            a = cu.apply(img, sp, kich_khung=kich)
            b = sharpen.apply(img, sp, kich_khung=kich)
            assert a.dtype == b.dtype and np.array_equal(a, b), f"lệch bản trước ở {bo}"
            n += 1
        for muc in ("web", "in"):
            assert np.array_equal(cu.output_sharpen(img, muc), sharpen.output_sharpen(img, muc))
    img = _tong_hop()
    for moi in ({"method": "rld"}, {"threshold": 70}, {"halo": 85},
                {"method": "rld", "threshold": 40, "halo": 100}):
        assert sharpen.apply(img, SharpenParams(amount=0, **moi)) is img, f"amount 0 phải trả chính mảng: {moi}"
    print(f"      {n} ca apply + 4 ca output_sharpen trùng bit bản {GOC_TRUOC}")


# ── cửa 2 ────────────────────────────────────────────────────────────────────────────────────


def _sao(kho: int, n: int, bien_do: float) -> np.ndarray:
    c = (kho - 1) / 2.0
    y, x = np.mgrid[0:kho, 0:kho].astype(np.float32)
    v = (0.5 + bien_do * np.cos(n * np.arctan2(y - c, x - c))).astype(np.float32)
    return np.repeat(v[..., None], 3, axis=2)


def test_cua2_doi_chung_duong_mtf50() -> None:
    from test_net_xuat import mtf50_sao
    n = 48
    # Biên độ 0,1: dưới trần kẹp mềm `HALO_LIMIT` — đo GIẢI CHẬP, không đo bộ kẹp.
    sao = _sao(1024, n, 0.10)
    nhoe = cv2.GaussianBlur(sao, (0, 0), 1.0, borderType=cv2.BORDER_REPLICATE)
    m_goc, m_nhoe = mtf50_sao(sao, n), mtf50_sao(nhoe, n)
    m_rl = mtf50_sao(sharpen.apply(nhoe, SharpenParams(method="rld", amount=100, radius=1.0, detail=25)), n)
    m_rl0 = mtf50_sao(sharpen.apply(nhoe, SharpenParams(method="rld", amount=100, radius=1.0, detail=0)), n)
    m_rl100 = mtf50_sao(sharpen.apply(nhoe, SharpenParams(method="rld", amount=100, radius=1.0,
                                                          detail=100)), n)
    # USM mạnh nhất cùng σ 1 px (qua lõi — radius ở khổ 1024 bị kẹp sàn 0,5 ⇒ σ 0,32).
    m_usm = mtf50_sao(sharpen._net_tren_L(nhoe, 1.0, 150, 100, 0), n)
    print(f"      MTF50 gốc {m_goc:.4f} · nhoè σ1 {m_nhoe:.4f} · RL d0 {m_rl0:.4f} · d25 {m_rl:.4f} · "
          f"d100 {m_rl100:.4f} · USM a150 {m_usm:.4f}")
    assert m_rl >= 1.4 * m_nhoe, "RL không phục hồi được MTF50"
    assert m_rl > m_usm, "RL cùng σ phải nét hơn USM mạnh nhất"
    assert m_rl100 >= m_rl >= m_rl0, "nhiều vòng phải phục hồi ≥ ít vòng"


# ── cửa 3 ────────────────────────────────────────────────────────────────────────────────────


def test_cua3_trung_thu_vien_skimage() -> None:
    from skimage.restoration import richardson_lucy
    rng = np.random.default_rng(7)
    d = (cv2.GaussianBlur(rng.random((300, 340), dtype=np.float32), (0, 0), 1.5) * 0.7 + 0.15).astype(np.float32)
    for s, v in ((1.0, 10), (1.5, 20)):
        k = int(round(s * 4 * 2 + 1)) | 1          # cỡ nhân OpenCV tự chọn cho float (σ·4·2+1, lẻ)
        g = cv2.getGaussianKernel(k, s, cv2.CV_32F).ravel()
        ref = richardson_lucy(d, np.outer(g, g).astype(np.float32), num_iter=v, clip=False)
        ta = sharpen._rl_manh(d, s, v, bat_dau=0.5, bien=cv2.BORDER_CONSTANT)
        lech = float(np.abs(ref - ta).max())
        dc_bien = float(np.abs(ref - sharpen._rl_manh(d, s, v, bat_dau=0.5)).max())
        dc_dau = float(np.abs(ref - sharpen._rl_manh(d, s, v, bien=cv2.BORDER_CONSTANT)).max())
        print(f"      σ{s} · {v} vòng: lệch skimage {lech:.2e} · đối chứng biên lặp {dc_bien:.3f} · "
              f"bắt đầu từ ảnh {dc_dau:.4f}")
        assert lech < 1e-5, "vòng RL của SKY trôi khỏi skimage"
        assert dc_bien > 1e-3 and dc_dau > 1e-3, "phép so mù — đối chứng không lệch"


# ── cửa 4 ────────────────────────────────────────────────────────────────────────────────────


def test_cua4_chia_o_khong_vet_noi() -> None:
    l = core.to_lab(_that(1400))[..., 0] * np.float32(0.01)
    assert l.shape[0] > sharpen.RL_O and l.shape[1] > sharpen.RL_O, "ảnh phải nhiều ô"
    d = np.maximum(l, np.float32(sharpen.RL_EPS))
    for s in (0.75, 1.5, 3.0):
        o = sharpen.rl_L(l, s, 50)
        c = sharpen._rl_manh(np.ascontiguousarray(d), s, 50)
        lech = float(np.abs(o - c).max()) * 100.0
        print(f"      σ{s} · 50 vòng: vết nối max {lech:.4f} L")
        assert lech < 0.01, f"vết nối ô ở σ {s}"
    m = np.ones_like(l)
    m[:, :sharpen.RL_O] = 0.0                       # cột ô đầu bị che kín
    o = sharpen.rl_L(l, 1.0, 20, m)
    assert np.array_equal(o[:, :sharpen.RL_O], d[:, :sharpen.RL_O]), "ô bị che phải bỏ qua, trùng bit"
    assert not np.array_equal(o[:, sharpen.RL_O:], d[:, sharpen.RL_O:])


# ── cửa 5 ────────────────────────────────────────────────────────────────────────────────────


def _phang_soc() -> np.ndarray:
    rng = np.random.default_rng(5)
    H, W = 600, 1200
    img = np.full((H, W), 0.5, np.float32) + rng.standard_normal((H, W)).astype(np.float32) * np.float32(1.5 / 255)
    x = np.arange(W // 2)
    img[:, W // 2:] = cv2.GaussianBlur(np.repeat(np.where((x // 30) % 2 == 0, 0.3, 0.7)[None, :], H, 0)
                                       .astype(np.float32), (0, 0), 1.0)
    return np.repeat(img[..., None], 3, axis=2)


def test_cua5_nguong_bo_phang_giu_canh() -> None:
    img = _phang_soc()
    W = img.shape[1]
    for phuong in ("usm", "rld"):
        goc = SharpenParams(method=phuong, amount=100, radius=1.0, detail=25)
        o0 = sharpen.apply(img, goc)
        assert np.array_equal(sharpen.apply(img, dataclasses.replace(goc, threshold=0)), o0)
        o = sharpen.apply(img, dataclasses.replace(goc, threshold=50))
        f = float(np.abs(o - img)[:, :W // 2 - 40].mean() / np.abs(o0 - img)[:, :W // 2 - 40].mean())
        e = float(np.abs(o - img)[:, W // 2 + 40:].mean() / np.abs(o0 - img)[:, W // 2 + 40:].mean())
        print(f"      {phuong} ngưỡng 50: nửa phẳng còn {f:.3f} · nửa sọc còn {e:.3f}")
        assert f < 0.25 and e > 0.5, f"ngưỡng {phuong} không phân biệt nhiễu với cạnh"


# ── cửa 6 ────────────────────────────────────────────────────────────────────────────────────


def _canh_bac() -> np.ndarray:
    y, x = np.mgrid[0:512, 0:512].astype(np.float32)
    d = (x - 256) * np.cos(np.radians(5)) + (y - 256) * np.sin(np.radians(5))
    v = cv2.GaussianBlur(np.where(d > 0, 0.8, 0.2).astype(np.float32), (0, 0), 1.0)
    return np.repeat(v[..., None], 3, axis=2)


def test_cua6_khong_che_quang() -> None:
    e = _canh_bac()
    vot, doc = [], []
    for h in (0, 50, 85, 100):
        o = sharpen.apply(e, SharpenParams(amount=150, radius=1600 / 512, detail=100, halo=h))
        lo = o[48:-48, 48:-48, 1]
        vot.append(max((float(lo.max()) - 0.8) / 0.6, (0.2 - float(lo.min())) / 0.6) * 100.0)
        doc.append(float(np.abs(np.diff(lo, axis=1)).max()))
    print("      vọt đỉnh % theo thanh 0/50/85/100: " + " · ".join(f"{v:.2f}" for v in vot)
          + f" · độ dốc max {doc[0]:.4f} → {doc[-1]:.4f}")
    assert vot[0] > 5.0, "đối chứng: USM amount 150 phải có quầng"
    assert vot[0] > vot[1] > vot[2] > vot[3] and vot[3] < 0.1, "quầng phải giảm đơn điệu về ~0"
    assert doc[3] >= 0.99 * doc[0], "khống chế quầng không được làm mềm cạnh"
    p = SharpenParams(method="rld", amount=100, radius=1.0, detail=25)
    assert np.array_equal(sharpen.apply(e, p), sharpen.apply(e, dataclasses.replace(p, halo=100))), \
        "RL phải bỏ qua `halo`"


# ── cửa 7 ────────────────────────────────────────────────────────────────────────────────────


def test_cua7_xem_thu_bang_xuat() -> None:
    goc = _that(3200)
    h, w = goc.shape[:2]
    xem = cv2.resize(goc, (w // 4, h // 4), interpolation=cv2.INTER_AREA)
    p = SharpenParams(method="rld", amount=100, radius=1.0, detail=25)
    assert sharpen.apply(xem, p, canh_goc=max(h, w)) is xem, "khung xem 1/4 phải trả CHÍNH mảng vào"
    assert sharpen.sigma_rl(xem.shape, 1.0, max(h, w)) < sharpen.SIGMA_MIN
    ra = sharpen.apply(goc, p)
    thu = cv2.resize(ra, (w // 4, h // 4), interpolation=cv2.INTER_AREA)
    tac_dung = float(np.mean(np.abs(ra - goc))) * 255
    lech = float(np.mean(np.abs(thu - xem))) * 255
    # LỖI MÀ CỬA NÀY CANH: khung xem quên quy bán kính (không `canh_goc`) ⇒ RL σ 1 px chạy trên khung 1/4
    # — tức làm nét GẤP 4 LẦN bán kính thật. Khung xem đó lệch bản xuất thu về bao nhiêu?
    sai = float(np.mean(np.abs(cv2.resize(ra, (w // 4, h // 4), interpolation=cv2.INTER_AREA)
                               - sharpen.apply(xem, p)))) * 255

    def g(a: np.ndarray) -> float:
        L = core.to_lab(np.clip(a, 0, 1))[..., 0]
        return float(np.mean(cv2.Sobel(L, cv2.CV_32F, 1, 0) ** 2 + cv2.Sobel(L, cv2.CV_32F, 0, 1) ** 2))

    print(f"      tác dụng ở khổ gốc {tac_dung:.3f}/255 · bản xuất thu về khổ xem lệch khung xem {lech:.3f}/255 "
          f"(khung xem quên quy bán kính: {sai:.3f}/255) · G thu/G xem {g(thu) / g(xem):.3f}")
    assert tac_dung > 0.5, "RL phải có tác dụng ở khổ gốc"
    assert lech < 0.5 * sai, "khung xem quy bán kính phải gần bản xuất hơn hẳn khung xem quên quy"
    assert g(thu) >= g(xem), "lệch phải theo hướng AN TOÀN: bản xuất thu về không được mềm hơn khung xem"
    # canh_goc bằng chính khung (hoặc vắng) ⇒ bán kính KHÔNG bị quy xuống.
    assert sharpen.sigma_rl(goc.shape, 1.0, None) == sharpen.sigma_rl(goc.shape, 1.0, max(h, w)) == 1.0


# ── cửa 8 ────────────────────────────────────────────────────────────────────────────────────


def test_cua8_pipeline_session_va_xuat() -> None:
    src = _tmp() / "goc3200.png"
    if not src.exists():
        core.imwrite(src, (np.clip(_that(3200), 0, 1) * 255 + 0.5).astype(np.uint8),
                     [cv2.IMWRITE_PNG_COMPRESSION, 1])
    rong = RetouchParams()
    rl = RetouchParams.from_dict({"sharpen": {"method": "rld", "amount": 100, "radius": 1.0, "detail": 25}})
    s = pipeline.Session(str(src), 800)
    assert max(s.bgr.shape[:2]) <= 800
    assert np.array_equal(s.render(rl), s.render(rong)), \
        "khung xem 800 của file 3200 phải TRÙNG BIT không làm nét — phiên chưa truyền `canh_goc`?"
    t = pipeline._tuning()
    a = pipeline._render_full(src, rong, t).out
    b = pipeline._render_full(src, rl, t).out
    assert a.shape == b.shape and not np.array_equal(a, b), "bản xuất khổ gốc phải có RL"
    a8 = pipeline._render_full(src, rong, t, load_size=800).out
    b8 = pipeline._render_full(src, rl, t, load_size=800).out
    assert np.array_equal(a8, b8), "đường «Nhanh» nạp 800 phải trùng bit params rỗng"


# ── cửa 9 ────────────────────────────────────────────────────────────────────────────────────


def test_cua9_hop_dong() -> None:
    ts = (ROOT / "app" / "src" / "lib" / "types.ts").read_text(encoding="utf-8")
    m = re.search(r"export type SharpenMethod\s*=\s*([^;]+);", ts)
    assert m, "không thấy `SharpenMethod` trong types.ts"
    assert tuple(re.findall(r"'([^']+)'", m.group(1))) == sharpen.METHODS
    tpl = re.search(r"sharpen:\s*\{([^}]*)\}", ts[ts.index("const TEMPLATE"):])
    assert tpl, "không thấy TEMPLATE.sharpen"
    mac = SharpenParams()
    assert f"method: '{mac.method}'" in tpl.group(1)
    assert f"threshold: {mac.threshold:g}" in tpl.group(1) and f"halo: {mac.halo:g}" in tpl.group(1)
    assert sharpen.METHODS[0] == mac.method == "usm", "mặc định phải là cách cũ"
    svc = (ROOT / "engine" / "server" / "service.py").read_text(encoding="utf-8")
    assert '"sharpenRld"' in svc, "`/health.features` chưa công bố cờ 'sharpenRld'"
    assert pipeline.DOAN_PORTRAIT.doc["sharpen"] == (), "sharpen là node 29 — sau điểm cắt chân dung"
    for v, mong in ((None, "usm"), (5, "usm"), ("RLD ", "rld"), ("x", "usm"), ("rld", "rld")):
        assert sharpen.method_of(SharpenParams(method=v)) == mong, v   # type: ignore[arg-type]
    for v, mong in (("a", 0.0), (float("nan"), 0.0), (-3, 0.0), (250, 100.0), (None, 0.0), (40, 40.0)):
        assert sharpen._nguong_of(SharpenParams(threshold=v)) == mong, v   # type: ignore[arg-type]
        assert sharpen._quang_of(SharpenParams(halo=v)) == mong, v         # type: ignore[arg-type]
    img = _tong_hop()
    rac = SharpenParams(amount=60, method=7, threshold="x", halo=None)   # type: ignore[arg-type]
    assert np.array_equal(sharpen.apply(img, rac), sharpen.apply(img, SharpenParams(amount=60))), \
        "giá trị rác phải rơi về đường cũ"


TESTS = [
    ("bất biến", "cua1_mac_dinh_trung_bit_ban_truoc", test_cua1_mac_dinh_trung_bit_ban_truoc),
    ("đối chứng", "cua2_mtf50_phuc_hoi", test_cua2_doi_chung_duong_mtf50),
    ("thư viện", "cua3_trung_skimage", test_cua3_trung_thu_vien_skimage),
    ("chia ô", "cua4_khong_vet_noi", test_cua4_chia_o_khong_vet_noi),
    ("ngưỡng", "cua5_bo_phang_giu_canh", test_cua5_nguong_bo_phang_giu_canh),
    ("quầng", "cua6_khong_che_quang", test_cua6_khong_che_quang),
    ("xem = xuất", "cua7_xem_thu_bang_xuat", test_cua7_xem_thu_bang_xuat),
    ("pipeline", "cua8_session_va_xuat", test_cua8_pipeline_session_va_xuat),
    ("hợp đồng", "cua9_hop_dong", test_cua9_hop_dong),
]


def main() -> int:
    ok = True
    dat = 0
    print(f"ảnh nguồn: {SRC_NAME} thu nhỏ + ảnh tổng hợp · so bản trước ở {GOC_TRUOC}")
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
