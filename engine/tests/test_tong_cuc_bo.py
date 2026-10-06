#!/usr/bin/env python3
"""
TÔNG CỤC BỘ (HM-RT-07) — máy canh cho `retouch/tong_cuc_bo.py` + móc ở `color._doan_camera_raw`.

  1 IDENTITY   · bảy thanh = 0 ⇒ `color.apply` TRÙNG BIT bản `color.py` ở `GOC_TRUOC` (fixture nén trong kho) trên 24
                 bộ thanh kiểu cũ (mọi trường Camera Raw + calibration + LUT-less); bước bị bỏ qua (không gọi `apply`).
  2 ĐỐI CHỨNG DƯƠNG · ảnh xám PHẲNG từng mức EV (S_nền = S tuyệt đối): ΔEV đo == bảng `bang_do_loi` (≤ 1e-3 khẩu),
                 đỉnh đúng tâm dải của thanh; thanh S/H theo vùng trên ảnh phẳng == thanh toàn cục cùng giá trị.
  3 ĐƠN ĐIỆU   · hai thanh kề ±100 ⇒ `_chan_dao` co (k < 1) và bảng đơn điệu ≥ sàn; một thanh ±100 ⇒ không co.
  4 KHỐI + QUẦNG · ảnh tổng hợp «mặt tối có đổ bóng + vân» trên phông sáng: nâng tối +60 bằng thanh cục bộ GIỮ
                 chi tiết trong mặt (≥ 0,93; đo 0,954) trong khi thanh cũ nén (≤ 0,80; đo 0,664 — đối chứng);
                 phông sát mép mặt nhích ≤ 0,05 khẩu (quầng).
  5 XEM = XUẤT · cùng cảnh ở 800 và 3200 px: hiệu ứng (có − không) lệch ≤ 1,5/255 TB sau thu về 800.
  6 KHAI + GPU · bảy trường khai `khong_gian`/`ti_le_anh`/`color_tcb_radius`; khối LUT kéo tắt chúng; đường MLX
                 khai lý do rơi CPU; cổng `_raw_cham` mở với từng thanh.
  7 BẢN ĐỒ DẢI · chỉ số dải đúng trên ảnh phẳng; `ban_do_overlay` trên ảnh demo thật: PNG đúng khổ đã render (có
                 cắt và không cắt), tỉ lệ cộng 1; route `/tone/bands` qua HTTP thật (200 · thiếu path 400 · maxSize lạ 400) + cờ `/health`
                 `toneLocal`.

Chạy:  engine/.venv/bin/python engine/tests/test_tong_cuc_bo.py      (hoặc pytest / run_all)
Gate:  npm run check:retouch:tonglocal
"""
from __future__ import annotations

import atexit
import base64
import dataclasses
import gzip
import hashlib
import importlib.util
import random
import shutil
import sys
import tempfile
import time
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
for _p in (str(ROOT), str(ROOT / "server")):     # `server/service.py` nhập anh em cùng thư mục (`quyen_tcc`…)
    if _p not in sys.path:
        sys.path.insert(0, _p)

from retouch import color, color_gpu, core, geometry, khai_loai, tong_cuc_bo  # noqa: E402
from retouch.khai_loai import KHONG_GIAN, TI_LE_ANH  # noqa: E402
from retouch.params import CalibrationParams, ColorParams, RetouchParams  # noqa: E402
from retouch.tuning import EngineTuning  # noqa: E402

#: Cây TRƯỚC HM-RT-07: bản `color.py` chưa biết `tong_cuc_bo` (cửa 1 tự kiểm).
GOC_TRUOC = "moc_truoc/color_tong_cuc_bo.py.gz"   # bản chép `gzip -9n` trong kho — KHÔNG đọc lịch sử Git (nguồn gốc: moc_truoc/NGUON.md)
SHA_TRUOC = "e5910e414b39a712f8760a2b22bf25103736c286b4847bff1ed6412370afc9b9"   # sha256 bản giải nén


def _doc_moc_truoc() -> str:
    """Mã nguồn bản trước từ fixture. Thiếu file / hỏng gzip / lệch sha256 ⇒ NÉM (cửa 1 đỏ), không bỏ qua."""
    raw = gzip.decompress((Path(__file__).resolve().parent / GOC_TRUOC).read_bytes())
    assert hashlib.sha256(raw).hexdigest() == SHA_TRUOC, f"{GOC_TRUOC} lệch sha256 ghi ở moc_truoc/NGUON.md"
    return raw.decode("utf-8")


T = EngineTuning()
DEMO = ROOT / "tests" / "fixtures" / "mat_pd.jpg"

_TMP: Path | None = None


def _tmp() -> Path:
    global _TMP
    if _TMP is None:
        _TMP = Path(tempfile.mkdtemp(prefix="tong-cuc-bo-"))
        atexit.register(shutil.rmtree, _TMP, True)
    return _TMP


def _don_memo() -> None:
    color._MEMO = color._DoanMemo()


def _S(bgr_gamma: np.ndarray) -> np.ndarray:
    return np.log2(np.maximum(color.luminance(core.linear(bgr_gamma)), 1e-5) / color.MID_GRAY)


def _ap(bgr: np.ndarray, p: ColorParams, t: EngineTuning = T, **kw) -> np.ndarray:
    _don_memo()
    return color.apply(bgr.copy(), p, t, **kw)


def _color_truoc():
    src = _doc_moc_truoc()
    assert "tong_cuc_bo" not in src, "bản gốc không được biết tới tong_cuc_bo"
    p = _tmp() / "color_truoc.py"
    p.write_text(src, encoding="utf-8")
    spec = importlib.util.spec_from_file_location("retouch._color_truoc_hm_rt_07", p)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    mod.__package__ = "retouch"
    spec.loader.exec_module(mod)
    return mod


def _anh_that(canh: int = 640) -> np.ndarray:
    img = core.imread(str(DEMO), cv2.IMREAD_COLOR)
    assert img is not None, f"không đọc được {DEMO}"
    h, w = img.shape[:2]
    k = canh / max(h, w)
    return core.to_float(cv2.resize(img, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA))


def _phang(ev_trang: float, n: int = 48) -> np.ndarray:
    return core.gamma(np.full((n, n, 3), 2.0 ** ev_trang, np.float32))


# =================================================================================================
# 1 · IDENTITY
# =================================================================================================


def test_1_mac_dinh_trung_bit_ban_truoc() -> None:
    cu = _color_truoc()
    img = _anh_that()
    r = random.Random(707)
    ten = ("temperature", "tint", "brilliance", "contrast", "highlights", "shadows", "whites", "blacks",
           "texture", "clarity", "dehaze", "vibrance", "saturation")
    bo = [ColorParams()]
    for _ in range(23):
        kw = {k: round(r.uniform(-100, 100), 1) for k in ten if r.random() < 0.5}
        if r.random() < 0.5:
            kw["exposure"] = round(r.uniform(-1.5, 1.5), 2)
        bo.append(ColorParams(**kw))
    cal = CalibrationParams(red_hue=20.0, blue_sat=-15.0)
    goi = 0
    orig = tong_cuc_bo.apply

    def dem(*a, **k):
        nonlocal goi
        goi += 1
        return orig(*a, **k)

    tong_cuc_bo.apply = dem
    try:
        for i, p in enumerate(bo):
            kw = {"calibration": cal} if i % 5 == 4 else {}
            assert not tong_cuc_bo.touched(p)
            _don_memo()
            moi = color.apply(img.copy(), p, T, **kw)
            cu._MEMO = cu._DoanMemo()
            truoc = cu.apply(img.copy(), p, T, **kw)
            assert moi.dtype == truoc.dtype and np.array_equal(moi, truoc), f"lệch bản trước ở bộ {i}: {p}"
    finally:
        tong_cuc_bo.apply = orig
    assert goi == 0, f"bảy thanh = 0 mà bước tông cục bộ vẫn được gọi {goi} lần"


# =================================================================================================
# 2 · Đối chứng dương — ảnh phẳng
# =================================================================================================


def test_2_bac_thang_xam_dung_dai() -> None:
    ev = np.arange(-11.0, 0.01, 0.5)
    for k, tam in zip(tong_cuc_bo.TRUONG_EQ, tong_cuc_bo.TAM_DAI):
        for v in (50.0, -50.0):
            p = ColorParams(**{k: v})
            x, g = tong_cuc_bo.bang_do_loi(p, T)
            do = np.array([float((_S(_ap(_phang(e), p)) - _S(_phang(e))).mean()) for e in ev])
            lt = np.interp(np.clip(ev - np.log2(color.MID_GRAY), x[0], x[-1]), x, g)
            m = (ev + np.maximum(lt, 0.0)) <= -0.05                  # bỏ bậc ảnh ra vượt trắng (kẹp)
            lech = float(np.abs(do[m] - lt[m]).max())
            assert lech <= 1e-3, f"{k} {v:+}: lệch bảng lý thuyết {lech:.4f} khẩu"
            dinh = float(ev[m][np.argmax(np.abs(do[m]))])
            if tam > TAM_MIN_DO:                                     # thanh −8 là bình nguyên ≤ −8 (tâm phụ)
                assert abs(dinh - tam) <= 0.5 or (tam == 0.0 and dinh >= -1.0), f"{k}: đỉnh ở {dinh}, tâm {tam}"
            dinh_do = float(do[m][np.argmax(np.abs(do[m]))])
            assert np.sign(dinh_do) == np.sign(v) and abs(dinh_do) >= 0.45, (k, v, dinh_do)


TAM_MIN_DO = -8.0


def test_2b_thanh_vung_tren_anh_phang_bang_thanh_toan_cuc() -> None:
    """Ảnh phẳng ⇒ S_nền = S ⇒ S/H theo vùng phải TRÙNG thanh toàn cục cùng giá trị (cùng mặt nạ, cùng biên độ)."""
    for e in (-9.0, -6.0, -4.0, -2.5, -1.0, -0.3):
        for cap in (("local_shadows", "shadows", 60.0), ("local_shadows", "shadows", -40.0),
                    ("local_highlights", "highlights", -70.0), ("local_highlights", "highlights", 50.0)):
            a = _S(_ap(_phang(e), ColorParams(**{cap[0]: cap[2]})))
            b = _S(_ap(_phang(e), ColorParams(**{cap[1]: cap[2]})))
            assert float(np.abs(a - b).max()) <= 2e-3, (e, cap, float(np.abs(a - b).max()))


# =================================================================================================
# 3 · Đơn điệu
# =================================================================================================


def test_3_chan_dao_tong() -> None:
    x = np.linspace(-8, 4, 4097)
    # «−2 EV +100 · 0 EV −100»: đo 24/09, KHÔNG chặn thì min(1 + G') = −0,089 (đảo); chặn co EQ còn k ≈ 0,78.
    p = ColorParams(toneeq_m2=100.0, toneeq_0=-100.0)
    xs, g = tong_cuc_bo.bang_do_loi(p, T)
    doc = 1.0 + np.gradient(g.astype(np.float64), xs.astype(np.float64))
    assert doc.min() >= tong_cuc_bo._SAN_DOC - 1e-3, f"bảng vẫn đảo: min(1+G') = {doc.min():.3f}"
    ev = np.array([0, 0, 0, 1, -1], np.float64) * T.color_toneeq_range
    raw = tong_cuc_bo._g_eq(x + tong_cuc_bo._XAM_EV, ev)
    assert (1.0 + np.gradient(raw, x)).min() < 0.0, "đối chứng: không chặn thì cặp này phải đảo"
    assert tong_cuc_bo._chan_dao(x, np.zeros_like(x), raw) < 0.9
    # một thanh ±100 ⇒ không co
    for v in (100.0, -100.0):
        g_eq = tong_cuc_bo._g_eq(x + tong_cuc_bo._XAM_EV, np.array([0, 0, v / 100, 0, 0]) * T.color_toneeq_range)
        assert tong_cuc_bo._chan_dao(x, np.zeros_like(x), g_eq) == 1.0


# =================================================================================================
# 4 · Khối + quầng trên cảnh tổng hợp
# =================================================================================================


def _canh(n: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Phông sáng +1,5 khẩu (từ xám) + «mặt» elip tối đổ bóng ngang −3,2 → −1,6 khẩu + vân ±0,15 khẩu (tần số
    cố định theo tỉ lệ ảnh ⇒ cùng một cảnh ở mọi khổ). Trả (ảnh gamma, mặt nạ lõi mặt, mặt nạ vành phông)."""
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32) / n
    mat = ((xx - 0.5) / 0.26) ** 2 + ((yy - 0.52) / 0.34) ** 2 <= 1.0
    s = np.full((n, n), 1.5, np.float32)
    bong = -3.2 + 1.6 * np.clip((xx - 0.24) / 0.52, 0, 1)
    van = 0.15 * np.sin(2 * np.pi * 60 * xx) * np.sin(2 * np.pi * 60 * yy)
    s = np.where(mat, bong + van, s)
    lin = (color.MID_GRAY * np.exp2(s))[..., None].repeat(3, axis=2)
    img = core.gamma(np.clip(lin, 0, 1).astype(np.float32))
    k = max(3, int(0.03 * n)) | 1
    # LÕI lùi 6 % cạnh vào trong mép: phép đo chi tiết dùng Gauss σ 2 % — sát mép thì cửa sổ ăn cả phông.
    loi = ((xx - 0.5) / 0.20) ** 2 + ((yy - 0.52) / 0.28) ** 2 <= 1.0
    vanh = cv2.dilate(mat.astype(np.uint8), np.ones((k, k), np.uint8)).astype(bool) & ~mat
    return img, loi, vanh


def test_4_giu_khoi_va_khong_quang() -> None:
    """Chi tiết/khối NHỎ HƠN bán kính vùng (vân ±0,15 khẩu, chu kỳ 1/60 cạnh) phải giữ biên độ khi nâng tối —
    thanh cũ nén nó theo độ dốc 1 + g'(S) < 1. Đổ bóng LỚN hơn bán kính (cả bề ngang mặt) thì cả hai cùng nén —
    đó là giới hạn có thật của phép «theo vùng», ghi ở docstring module, không phải thứ file này hứa."""
    img, loi, vanh = _canh(640)
    s0 = _S(img)
    s_moi = _S(_ap(img, ColorParams(local_shadows=60.0)))
    s_cu = _S(_ap(img, ColorParams(shadows=60.0)))

    def chi_tiet(s):
        hp = s - cv2.GaussianBlur(s, (0, 0), 0.02 * s.shape[0])
        return float(hp[loi].std())

    ti_moi, ti_cu = chi_tiet(s_moi) / chi_tiet(s0), chi_tiet(s_cu) / chi_tiet(s0)
    nang_moi, nang_cu = float((s_moi - s0)[loi].mean()), float((s_cu - s0)[loi].mean())
    assert nang_moi >= 0.5 and nang_cu >= 0.5, (nang_moi, nang_cu)          # cả hai thật sự nâng tối
    # đo 24/09: cục bộ 0,954 · cũ 0,664
    assert ti_cu <= 0.80, f"đối chứng: thanh cũ phải nén chi tiết trong mặt, đo {ti_cu:.3f}"
    assert ti_moi >= 0.93, f"thanh cục bộ nén chi tiết mặt: {ti_moi:.3f} (cũ {ti_cu:.3f})"
    quang = float((s_moi - s0)[vanh].mean())
    assert quang <= 0.05, f"phông sát mép mặt bị nâng {quang:.3f} khẩu (quầng)"
    print(f"    chi tiết giữ: cục bộ {ti_moi:.3f} · cũ {ti_cu:.3f} · nâng {nang_moi:+.2f}/{nang_cu:+.2f} · quầng {quang:+.3f}")


# =================================================================================================
# 5 · Xem = xuất
# =================================================================================================


def test_5_xem_bang_xuat() -> None:
    p = ColorParams(local_shadows=60.0, local_highlights=-40.0, toneeq_m6=40.0, toneeq_m2=-30.0)
    nho, _, _ = _canh(800)
    lon, _, _ = _canh(3200)
    e_nho = _ap(nho, p) - nho
    e_lon = cv2.resize(_ap(lon, p) - lon, (800, 800), interpolation=cv2.INTER_AREA)
    d = np.abs(e_lon - e_nho) * 255.0
    tb = float(np.abs(e_nho).mean() * 255.0)
    assert tb >= 5.0, f"hiệu ứng quá nhỏ để phép so có nghĩa: {tb:.2f}/255"
    assert float(d.mean()) <= 1.5, f"xem↔xuất lệch TB {d.mean():.2f}/255 (hiệu ứng TB {tb:.2f})"


# =================================================================================================
# 6 · Khai + GPU + cổng
# =================================================================================================


def test_6_khai_gpu_cong() -> None:
    kh = khai_loai.la_khai(ColorParams)
    for k in tong_cuc_bo.TRUONG:
        assert kh[k].loai == KHONG_GIAN and kh[k].scale == TI_LE_ANH and kh[k].ban_kinh == "color_tcb_radius", k
        p = ColorParams(**{k: 30.0})
        assert color._raw_cham(p), f"{k}: cổng đoạn tuyến tính không mở"
        assert color_gpu.du_dieu_kien(p, T, False, (512, 512, 3)) == "tong-cuc-bo-chua-port", k
        rp = RetouchParams.from_dict({"color": {k: 30.0}})
        assert getattr(khai_loai.chuoi_diem(rp)["p"], k) == 0.0, f"{k}: khối LUT kéo không tắt trường không gian"
    assert color_gpu.du_dieu_kien(ColorParams(exposure=0.5), T, False, (512, 512, 3)) == ""
    num = {f.name: f.metadata["knob"] for f in dataclasses.fields(EngineTuning)}
    assert num["color_tcb_radius"].unit == "×cạnh dài" and num["color_tcb_eps"].unit == "khẩu²"


# =================================================================================================
# 7 · Bản đồ dải
# =================================================================================================


def test_7_ban_do_dai() -> None:
    for i, tam in enumerate(tong_cuc_bo.TAM_DAI):
        lin = core.linear(_phang(tam))
        assert set(np.unique(tong_cuc_bo.chi_so_dai(lin, T)).tolist()) == {i}, tam
    rgba = tong_cuc_bo.ban_do_rgba(np.array([[0, 4]], np.uint8))
    assert rgba.shape == (1, 2, 4) and tuple(rgba[0, 1, :3]) == tong_cuc_bo.MAU_DAI[4][::-1]

    duong = str(_tmp() / "mat.jpg")
    cv2.imwrite(duong, core.to_u8(_anh_that(900)))
    for crop in ({}, {"rect": [0.1, 0.05, 0.8, 0.9], "angle": 4.0}):
        ra = tong_cuc_bo.ban_do_overlay(duong, {"crop": crop} if crop else {}, 900)
        png = cv2.imdecode(np.frombuffer(base64.b64decode(ra["png"]), np.uint8), cv2.IMREAD_UNCHANGED)
        assert png.shape == (ra["h"], ra["w"], 4), (png.shape, ra["w"], ra["h"])
        assert abs(sum(ra["ti_le"]) - 1.0) <= 1e-3 and len(ra["mau"]) == 5 and ra["tam"] == list(tong_cuc_bo.TAM_DAI)
        if crop:
            from retouch.params import CropParams
            cp = CropParams(**{**dataclasses.asdict(CropParams()), **crop})
            assert not geometry.is_identity(cp)
    # route THẬT qua HTTP (máy chủ trong tiến trình, cổng tạm) + cờ `/health`
    import json
    import threading
    from http.client import HTTPConnection
    from http.server import ThreadingHTTPServer

    from server import service
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

    def goi(method: str, path: str, body: dict | None = None) -> tuple[int, dict]:
        c = HTTPConnection("127.0.0.1", port, timeout=30)
        raw = json.dumps(body).encode("utf-8") if body is not None else None
        c.request(method, path, body=raw, headers={"Content-Type": "application/json",
                                                    "Content-Length": str(len(raw or b""))})
        r = c.getresponse()
        data = r.read()
        c.close()
        return r.status, json.loads(data or b"{}")

    try:
        st, h = goi("GET", "/health")
        assert st == 200 and "toneLocal" in h["features"], h.get("features")
        st, r = goi("POST", "/tone/bands", {"path": duong, "params": {}, "maxSize": 900})
        assert st == 200 and r["tam"] == list(tong_cuc_bo.TAM_DAI) and r["w"] > 0 and r["png"], st
        assert goi("POST", "/tone/bands", {"params": {}})[0] == 400
        assert goi("POST", "/tone/bands", {"path": duong, "maxSize": "a"})[0] == 400
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_8_thoi_gian_1600() -> None:
    """Ghi số, không đặt trần chặt (máy có thể đang chạy việc khác song song): bước ở 1600 px phải dưới 400 ms."""
    img = _anh_that(1600)
    lin = core.linear(img)
    p = ColorParams(local_shadows=60.0, toneeq_m4=30.0)
    ms = []
    for _ in range(3):
        t0 = time.perf_counter()
        tong_cuc_bo.apply(lin, p, T)
        ms.append((time.perf_counter() - t0) * 1000)
    print(f"    bước tông cục bộ @1600: {min(ms):.0f} ms (min 3 lượt)")
    assert min(ms) < 400.0, ms


TESTS = [(k, v) for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]


def main() -> int:
    hong = 0
    for ten, fn in TESTS:
        t0 = time.time()
        try:
            fn()
            print(f"  ✓ {ten} ({time.time() - t0:.1f}s)")
        except Exception as exc:  # noqa: BLE001
            hong += 1
            print(f"  ✗ {ten}: {type(exc).__name__}: {exc}")
    print(f"{len(TESTS) - hong}/{len(TESTS)} xanh")
    return 1 if hong else 0


if __name__ == "__main__":
    raise SystemExit(main())
