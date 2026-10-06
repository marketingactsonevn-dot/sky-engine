# -*- coding: utf-8 -*-
"""
LÀM NÉT ĐẦU RA KHI XUẤT KHỔ NHỎ — `settings.lamNetXuat` / `kenh[i].lamNetXuat` (HM-RT-03).

=================================================================================================
VÌ SAO CÓ BƯỚC NÀY
=================================================================================================
Xuất 2048 px từ ảnh 45 MP là thu 4 lần bằng `INTER_AREA` (`pipeline._fit_export`) — phép trung
bình hộp, KHÔNG có bước làm nét nào sau nó. Hộp một pixel đầu ra có MTF sinc(f): còn 0,64 ở
Nyquist, tức chi tiết mi/tóc tới tay khách mềm hơn chính tấm ảnh studio đã duyệt. Lightroom gọi
bước bù là «Output Sharpening»; SKY chưa có. Bàn đo đầy đủ: `engine/bench/do_net_xuat.py`.

=================================================================================================
CHÍN CỬA ĐƯỢC CANH
=================================================================================================
    1  IDENTITY — vắng trường · `tat` · `web` mà KHÔNG thu nhỏ ⇒ file TRÙNG BIT đường cũ (sha256)
    2  `web`/`in` + thu nhỏ ⇒ file ĐỔI, đổi ở kênh sáng chứ không ở sắc; `in` mạnh hơn `web`
    3  ĐỐI CHỨNG DƯƠNG — sao Siemens hình sin thu 1/4: MTF50 tăng ở cả Web lẫn In
    4  Vùng PHẲNG có nhiễu (da) gần như không bị đụng — mặt nạ cạnh làm việc
    5  Kênh THỪA KẾ mức của lô; kênh khai riêng ĐÈ lô; kênh khổ gốc không bị làm nét
    6  Đường «Nhanh» (nạp thẳng khổ nhỏ) cũng tính là đã thu nhỏ
    7  Có phóng to AI ⇒ BỎ QUA (làm nét rồi phóng là khuếch đại quầng) — hàm thuần
    8  Giá trị lạ ⇒ `tat`; bộ mức của `service._NET_XUAT_HOP_LE` khớp `sharpen.MUC_NET_XUAT`;
       `/health.features` công bố cờ `lamNetXuat`
    9  Cửa HTTP `POST /jobs`: mức lạ ở lô hoặc ở kênh ⇒ 400 ngay, kèm tên trường

Đo bằng sha256 của chính FILE (PNG) như `test_kenh_xuat.py` / `test_exif_out.py`: `max|Δ| = 0`
giữa hai mảng vẫn để lọt đổi tham số nén hay số kênh màu.

Chạy:  engine/.venv/bin/python tests/test_net_xuat.py       (~20 s)
"""
from __future__ import annotations

import ast
import atexit
import hashlib
import re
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

from retouch import core, pipeline, sharpen        # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"
SRC_NAME = "demo_train_1.JPG"
#: Cạnh dài ảnh nguồn của bộ kiểm — cùng con số `test_kenh_xuat.py`: đủ lớn để có mi/tóc thật,
#: đủ nhỏ để cả bộ xong trong vài chục giây. Khổ xuất 550 = thu 2 lần.
TEST_LONG_EDGE = 1100
KHO_XUAT = 550

_TMP: Path | None = None


def _tmp() -> Path:
    global _TMP
    if _TMP is None:
        _TMP = Path(tempfile.mkdtemp(prefix="net-xuat-"))
        # Lối pytest (run_all) không đi qua `main()` ⇒ dọn thư mục tạm lúc tiến trình thoát, cả hai lối.
        atexit.register(shutil.rmtree, _TMP, True)
    return _TMP


def _src() -> Path:
    dst = _tmp() / "src.png"
    if dst.exists():
        return dst
    img = core.imread(DEMO / SRC_NAME)
    if img is None:
        raise FileNotFoundError(f"Không đọc được ảnh demo: {DEMO / SRC_NAME}")
    h, w = img.shape[:2]
    k = TEST_LONG_EDGE / max(h, w)
    img = cv2.resize(img, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
    core.imwrite(dst, img, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    return dst


def _sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


_DEM = 0


def _render(settings_extra: dict[str, Any]) -> dict[str, Any]:
    """Một lượt `render_file` vào thư mục RIÊNG (tên file không dính ` (2)` của lượt trước)."""
    global _DEM
    _DEM += 1
    out_dir = _tmp() / f"lan{_DEM:02d}"
    out_dir.mkdir(parents=True, exist_ok=True)
    photo: dict[str, Any] = {"path": str(_src()), "params": {}, "outName": "ANH_TEST"}
    settings: dict[str, Any] = {"outputDir": str(out_dir), "format": "png"}
    settings.update(settings_extra)
    return pipeline.render_file(photo, settings)


def _doc(p: str | Path) -> np.ndarray:
    img = cv2.imread(str(p), cv2.IMREAD_UNCHANGED)
    assert img is not None, f"không đọc được {p}"
    return img


# ── cửa 1 ────────────────────────────────────────────────────────────────────────────────────


def test_cua1_tat_va_khong_thu_thi_trung_bit() -> None:
    goc = _render({"maxLongEdge": KHO_XUAT})
    tat = _render({"maxLongEdge": KHO_XUAT, "lamNetXuat": "tat"})
    assert _sha(Path(goc["output"])) == _sha(Path(tat["output"])), \
        "`lamNetXuat: tat` phải TRÙNG BIT đường vắng trường"
    # Không thu nhỏ (khổ gốc) — bước này KHÔNG được chạy dù người dùng chọn Web.
    goc_full = _render({})
    web_full = _render({"lamNetXuat": "web"})
    assert _sha(Path(goc_full["output"])) == _sha(Path(web_full["output"])), \
        "khổ gốc + Web phải TRÙNG BIT khổ gốc (chưa thu nhỏ thì không có gì để bù)"
    # Khổ đích LỚN hơn ảnh: `_fit_export` no-op ⇒ cũng không làm nét.
    goc_to = _render({"maxLongEdge": 4000})
    web_to = _render({"maxLongEdge": 4000, "lamNetXuat": "in"})
    assert _sha(Path(goc_to["output"])) == _sha(Path(web_to["output"])), \
        "khổ đích ≥ ảnh + In phải TRÙNG BIT (không thu thì không làm nét)"


# ── cửa 2 ────────────────────────────────────────────────────────────────────────────────────


def test_cua2_web_in_doi_kenh_sang() -> None:
    tat = _doc(_render({"maxLongEdge": KHO_XUAT})["output"])
    web = _doc(_render({"maxLongEdge": KHO_XUAT, "lamNetXuat": "web"})["output"])
    in_ = _doc(_render({"maxLongEdge": KHO_XUAT, "lamNetXuat": "in"})["output"])
    assert tat.shape == web.shape == in_.shape, "làm nét không được đổi khổ"
    d_web = np.abs(web.astype(np.int16) - tat.astype(np.int16))
    d_in = np.abs(in_.astype(np.int16) - tat.astype(np.int16))
    assert d_web.max() > 0, "Web + thu nhỏ mà file không đổi một pixel — bước làm nét không chạy"
    assert float(d_in.mean()) > float(d_web.mean()), (
        f"In phải mạnh hơn Web: mean|Δ| in {d_in.mean():.4f} ≤ web {d_web.mean():.4f}")
    # Làm trên kênh L: sắc (a*, b*) gần như đứng yên so với độ sáng.
    lab_t = cv2.cvtColor(tat, cv2.COLOR_BGR2LAB).astype(np.float32)
    lab_w = cv2.cvtColor(web, cv2.COLOR_BGR2LAB).astype(np.float32)
    dl = np.abs(lab_w[..., 0] - lab_t[..., 0]).mean()
    dab = np.abs(lab_w[..., 1:] - lab_t[..., 1:]).mean()
    assert dab < 0.35 * dl, f"làm nét phải đổi SÁNG chứ không đổi SẮC: mean|Δab| {dab:.4f} vs |ΔL| {dl:.4f}"


# ── cửa 3 ────────────────────────────────────────────────────────────────────────────────────


def _sao_sin(kho: int, n: int, mo: float) -> np.ndarray:
    """Sao Siemens HÌNH SIN `n` chu kỳ, BGR float32, làm mềm Gaussian `mo` px (ống kính)."""
    c = (kho - 1) / 2.0
    y, x = np.mgrid[0:kho, 0:kho].astype(np.float32)
    th = np.arctan2(y - c, x - c)
    v = (0.5 + 0.35 * np.cos(n * th)).astype(np.float32)
    if mo > 0:
        v = cv2.GaussianBlur(v, (0, 0), mo, borderType=cv2.BORDER_REPLICATE)
    return np.repeat(v[..., None], 3, axis=2)


def mtf50_sao(img: np.ndarray, n: int) -> float:
    """
    MTF50 (chu kỳ/pixel) đo trên sao hình sin: biên độ hài bậc `n` dọc từng vòng tròn bán kính r,
    chuẩn hoá theo vòng ngoài cùng (tần thấp nhất); tần f = n / (2πr). Trả tần đầu tiên — đi từ
    tần thấp lên — mà biên độ rơi dưới 0,5. Lấy mẫu vòng bằng song tuyến: phép lấy mẫu ấy tự làm
    mềm một chút, nhưng làm Y NHƯ NHAU cho mọi biến thể nên phép SO vẫn đúng.
    """
    g = img[..., 1] if img.ndim == 3 else img
    g = g.astype(np.float32)
    h, w = g.shape
    c = ((w - 1) / 2.0, (h - 1) / 2.0)
    m = max(8 * n, 720)
    th = np.linspace(0, 2 * np.pi, m, endpoint=False, dtype=np.float32)
    r_max = 0.46 * min(h, w)
    r_min = n / (2 * np.pi * 0.5)             # đúng Nyquist
    rs = np.linspace(r_max, r_min, 160)
    tan, bien = [], []
    for r in rs:
        mx = (c[0] + r * np.cos(th)).astype(np.float32)[None, :]
        my = (c[1] + r * np.sin(th)).astype(np.float32)[None, :]
        v = cv2.remap(g, mx, my, cv2.INTER_LINEAR)[0]
        a = 2.0 * abs(np.fft.rfft(v)[n]) / m
        tan.append(n / (2 * np.pi * r))
        bien.append(a)
    bien_n = np.asarray(bien) / max(bien[0], 1e-9)
    for i in range(1, len(rs)):
        if bien_n[i] < 0.5 <= bien_n[i - 1]:
            t = (bien_n[i - 1] - 0.5) / max(bien_n[i - 1] - bien_n[i], 1e-9)
            return float(tan[i - 1] + t * (tan[i] - tan[i - 1]))
    return float(tan[-1])


def test_cua3_doi_chung_duong_mtf50_tang() -> None:
    n = 48
    src = _sao_sin(2048, n, mo=1.2)
    nho, _ = pipeline._fit_export(src, None, 512)
    assert max(nho.shape[:2]) == 512
    m_tat = mtf50_sao(nho, n)
    m_web = mtf50_sao(sharpen.output_sharpen(nho, "web"), n)
    m_in = mtf50_sao(sharpen.output_sharpen(nho, "in"), n)
    print(f"      MTF50 (chu kỳ/px) tat {m_tat:.4f} · web {m_web:.4f} · in {m_in:.4f}")
    # Sao tương phản CAO (0,15↔0,85): kẹp mềm `HALO_LIMIT` ăn phần lớn biên độ nét — đúng chủ ý,
    # đó là cái giữ quầng. Nên MTF50 chỉ nhích vài phần trăm; ngưỡng đặt dưới số đo (web +4,5%,
    # in +1,9% ngày 24/09) đủ xa để không chập chờn, đủ gần để bước bị tắt thì đỏ ngay. «In mạnh
    # hơn Web» KHÔNG đo bằng MTF50 (σ lớn đẩy tần GIỮA, không đẩy sườn MTF50) — xem cửa 2.
    assert m_web > m_tat * 1.02, f"Web phải nâng MTF50: {m_tat:.4f} → {m_web:.4f}"
    assert m_in > m_tat * 1.01, f"In phải nâng MTF50: {m_tat:.4f} → {m_in:.4f}"


# ── cửa 4 ────────────────────────────────────────────────────────────────────────────────────


def test_cua4_vung_phang_gan_nhu_khong_dung() -> None:
    """Nửa trái xám 0,5 + nhiễu σ = 1,5/255 (da phẳng); nửa phải sọc 0,25/0,75 chu kỳ 24 px."""
    rng = np.random.default_rng(7)
    kho = 1024
    img = np.full((kho, kho), 0.5, np.float32)
    img[:, : kho // 2] += rng.normal(0.0, 1.5 / 255.0, (kho, kho // 2)).astype(np.float32)
    x = np.arange(kho // 2)
    img[:, kho // 2:] = np.where((x // 12) % 2 == 0, 0.25, 0.75)[None, :]
    bgr = np.repeat(img[..., None], 3, axis=2)
    for muc in ("web", "in"):
        d = np.abs(sharpen.output_sharpen(bgr, muc) - bgr)[..., 1]
        phang = float(d[:, 8: kho // 2 - 8].mean())
        canh = float(d[:, kho // 2 + 8: -8].mean())
        print(f"      {muc}: mean|Δ| phẳng {phang * 255:.4f}/255 · cạnh {canh * 255:.4f}/255")
        assert canh > 0, f"{muc}: cạnh không được làm nét"
        assert phang < 0.05 * canh, (
            f"{muc}: vùng phẳng bị đẩy {phang * 255:.4f}/255 — ≥ 5% vùng cạnh {canh * 255:.4f}/255")


# ── cửa 5 ────────────────────────────────────────────────────────────────────────────────────


def _kenh(kid: str, canh: int | None, net: str | None = None) -> dict[str, Any]:
    k: dict[str, Any] = {"id": kid, "thuMucCon": kid, "maxLongEdge": canh, "tiLe": None,
                         "kieuVua": "cat", "mauVien": None, "format": "png", "quality": 95,
                         "jpegChroma": None}
    if net is not None:
        k["lamNetXuat"] = net
    return k


def test_cua5_kenh_thua_ke_va_de() -> None:
    def _theo_kenh(r: dict[str, Any]) -> dict[str, str]:
        return {o["kenh"]: _sha(Path(o["output"])) for o in r["kenhOutputs"]}

    kenh = [_kenh("thuake", KHO_XUAT), _kenh("tatrieng", KHO_XUAT, "tat"),
            _kenh("inrieng", KHO_XUAT, "in"), _kenh("khogoc", None)]
    lo_tat = _theo_kenh(_render({"maxLongEdge": TEST_LONG_EDGE,
                                 "kenh": [_kenh(k["id"], k["maxLongEdge"]) for k in kenh]}))
    lo_web = _theo_kenh(_render({"maxLongEdge": TEST_LONG_EDGE, "lamNetXuat": "web",
                                 "kenh": kenh}))
    assert lo_web["thuake"] != lo_tat["thuake"], "kênh không khai mức phải THỪA KẾ Web của lô"
    assert lo_web["tatrieng"] == lo_tat["tatrieng"], "kênh khai `tat` phải ĐÈ Web của lô"
    assert lo_web["inrieng"] not in (lo_tat["inrieng"], lo_web["thuake"]), \
        "kênh khai `in` phải ra file khác cả Tắt lẫn Web"
    assert lo_web["khogoc"] == lo_tat["khogoc"], "kênh khổ gốc (không thu) không được làm nét"


# ── cửa 6 ────────────────────────────────────────────────────────────────────────────────────


def test_cua6_duong_nhanh_cung_tinh_la_thu() -> None:
    goc = _render({"maxLongEdge": KHO_XUAT, "fastResize": True})
    tat = _render({"maxLongEdge": KHO_XUAT, "fastResize": True, "lamNetXuat": "tat"})
    web = _render({"maxLongEdge": KHO_XUAT, "fastResize": True, "lamNetXuat": "web"})
    assert _sha(Path(goc["output"])) == _sha(Path(tat["output"])), "Nhanh + Tắt phải trùng bit"
    assert _sha(Path(goc["output"])) != _sha(Path(web["output"])), (
        "Nhanh + Web: ảnh đã THU lúc nạp (meta.scale < 1) — phải được làm nét như đường thường")


# ── cửa 7 ────────────────────────────────────────────────────────────────────────────────────


def test_cua7_phong_to_ai_thi_bo_qua() -> None:
    rng = np.random.default_rng(3)
    out = rng.random((64, 96, 3), dtype=np.float32)
    meta = {"scale": 1.0}
    kq = pipeline._net_dau_ra(out, "web", 200, meta, {"upscale": 2})
    assert kq is out, "có phóng to AI ⇒ làm nét phải KHÔNG-LÀM-GÌ (trả đúng mảng vào)"
    kq2 = pipeline._net_dau_ra(out, "web", 200, meta, {})
    assert kq2 is not out and not np.shares_memory(kq2, out), \
        "không phóng to ⇒ làm nét chạy và trả MẢNG MỚI (không sửa tại chỗ khung master)"
    assert pipeline._net_dau_ra(out, "tat", 200, meta, {}) is out
    assert pipeline._net_dau_ra(out, "web", 96, meta, {}) is out, "không thu ⇒ không làm nét"


# ── cửa 8 ────────────────────────────────────────────────────────────────────────────────────


def test_cua8_gia_tri_la_va_hai_ban_chep_tay() -> None:
    for la in (None, "", "WEB ", "sharp", 3, "true", {"muc": "web"}):
        assert sharpen.chuan_muc_net(la) == "tat", f"giá trị lạ {la!r} phải về `tat`"
    for muc in ("tat", "web", "in"):
        assert sharpen.chuan_muc_net(muc) == muc
    assert sharpen.MUC_NET_XUAT[0] == "tat", "`tat` phải là mức đầu = mặc định"
    src = (ROOT / "engine" / "server" / "service.py").read_text(encoding="utf-8")
    m = re.search(r"^_NET_XUAT_HOP_LE\s*=\s*(\([^)]*\))", src, re.M)
    assert m, "không thấy `_NET_XUAT_HOP_LE` trong service.py"
    assert tuple(ast.literal_eval(m.group(1))) == tuple(sharpen.MUC_NET_XUAT), (
        f"{m.group(1)} ≠ {sharpen.MUC_NET_XUAT}")
    assert '"lamNetXuat"' in src, "`/health.features` chưa công bố cờ 'lamNetXuat'"


# ── cửa 9 ────────────────────────────────────────────────────────────────────────────────────


def test_cua9_cua_http_tra_400_cho_gia_tri_la() -> None:
    """
    `POST /jobs` với mức lạ ⇒ 400 NGAY, kèm tên trường — không để lô chạy «mềm như cũ» trong im
    lặng. Gọi thẳng `Handler._jobs_post` trên một vỏ giả (không mở cổng mạng), cùng lối nạp
    `server.service` của `test_job_vong_doi.py`.
    """
    sys.path.insert(0, str(ROOT / "engine" / "server"))
    from server import service               # noqa: E402

    class _Vo(service.Handler):
        def __init__(self, body: dict[str, Any]) -> None:   # noqa: D401 — không gọi super: không socket
            self.b, self.loi = body, None

        def _body(self) -> dict[str, Any]:
            return self.b

        def _err(self, code: int, msg: str) -> None:
            self.loi = (code, msg)

    anh = str(_src())
    for settings, truong in (({"lamNetXuat": "sharp"}, "settings.lamNetXuat"),
                             ({"kenh": [_kenh("a", 512, "WEB")]}, "settings.kenh[0].lamNetXuat")):
        v = _Vo({"apiVersion": "1", "photos": [{"path": anh}], "settings": settings})
        try:
            v._jobs_post()
        except Exception:                     # noqa: BLE001 — qua cửa kiểm rồi mới hỏng là SAI
            pass
        assert v.loi is not None and v.loi[0] == 400 and truong in v.loi[1], (
            f"{truong} lạ phải bị 400 ở cửa kiểm-sớm, nhận {v.loi!r}")


TESTS = [
    ("bất biến", "cua1_tat_khong_thu_trung_bit", test_cua1_tat_va_khong_thu_thi_trung_bit),
    ("tác dụng", "cua2_web_in_doi_kenh_sang", test_cua2_web_in_doi_kenh_sang),
    ("đối chứng", "cua3_mtf50_tang", test_cua3_doi_chung_duong_mtf50_tang),
    ("mặt nạ", "cua4_vung_phang", test_cua4_vung_phang_gan_nhu_khong_dung),
    ("kênh", "cua5_thua_ke_va_de", test_cua5_kenh_thua_ke_va_de),
    ("nhanh", "cua6_duong_nhanh", test_cua6_duong_nhanh_cung_tinh_la_thu),
    ("phóng to", "cua7_bo_qua_khi_phong", test_cua7_phong_to_ai_thi_bo_qua),
    ("hằng số", "cua8_gia_tri_la_chep_tay", test_cua8_gia_tri_la_va_hai_ban_chep_tay),
    ("http", "cua9_http_400", test_cua9_cua_http_tra_400_cho_gia_tri_la),
]


def main() -> int:
    ok = True
    dat = 0
    print(f"ảnh nguồn: {SRC_NAME} thu về cạnh dài {TEST_LONG_EDGE} · khổ xuất {KHO_XUAT}")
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
    # Đối chứng âm của chính bộ kiểm: 0 case chạy là bộ kiểm hỏng, không phải xanh.
    if not TESTS:
        ok = False
    print(("ĐẠT" if ok else "HỎNG") + f" {dat}/{len(TESTS)} phép · "
          f"{len({g for g, _, _ in TESTS})} nhóm")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
