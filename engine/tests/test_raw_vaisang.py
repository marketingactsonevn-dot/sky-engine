"""
Bộ kiểm GIẢI MÃ SÂU — RAW không tự cháy vùng sáng + đường đọc 16-bit (HM-RT-33 · lõi HM-RT-28 ·
HM-KT-28, 24/09). Gate `check:retouch:raw:vaisang`.

=================================================================================================
LỖ ĐANG BỊT — ĐO TRƯỚC KHI SỬA (engine/bench/do_raw_vaisang.py, bốn file máy thật)
=================================================================================================
`core._imread_raw` để LibRaw tự kéo sáng (`no_auto_bright=False`: trắng = mức của 1 % pixel sáng
nhất). Trên .CR3 mẫu: 60,9 % vùng sáng kẹp 255 trong khi cảm biến chạm trần 0 % ⇒ vệt cháy do
KHÂU GIẢI MÃ. Ảnh TIFF/PNG 16-bit bị `IMREAD_COLOR` ép 8-bit lúc đọc; `to_float` không chia 65 535.

=================================================================================================
CÁC PHÉP
=================================================================================================
    V1  ĐỐI CHỨNG DƯƠNG — bản cũ trên .CR3 CÓ cháy do giải mã (≥ 30 % vùng sáng = 255, cảm biến
        chạm trần < 1 %). Phép đo mù thì mọi phép sau vô nghĩa.
    V2  mô hình LibRaw ĐÚNG: dựng lại bản 8-bit hôm nay từ MỘT lần giải 16-bit tuyến tính ⇒ TRÙNG
        BIT `postprocess(output_bps=8)` trên cả bốn file (khổ nửa) + .CR3 khổ đủ.
    V3  đường mới trên .CR3: 0 % vùng sáng chạm trần; tông giữa lệch TB ≤ 0,6 mức và lệch CÓ DẤU
        ≤ 0,15 mức (không sáng/tối đi); |ΔL*| vùng sáng so với JPEG nhúng của máy NHỎ HƠN bản cũ.
    V4  ảnh cháy CẢM BIẾN (.ARW, k = 1): đường mới không bịa — lệch bản cũ ≤ 1 mức mọi pixel.
    V5  IDENTITY: công thức 1–6 ⇒ chế độ rỗng mọi đuôi; JPEG/HEIC ở công thức 7 ⇒ `BAN7` (giải mã TRÙNG
        BIT đường cũ — chỉ là danh tính phiên của luật mặt bản 7); khi bản 7 CHƯA có trong
        `PIPELINE_VERSIONS` thì số 7 cũng ⇒ rỗng (module ngủ — bản 7 mở 26/09).
    V6  16-bit (KT-28): TIFF dốc 16-bit ⇒ đường mới giữ ≥ 4 000 mức trên một hàng (cũ ≤ 256);
        kéo tông tối ×8 ⇒ ≥ 1 000 mức phân biệt (cũ ≤ 33); TIFF 8-bit qua chế độ sâu TRÙNG BIT
        đường cũ; `to_float(uint16)` ÷ 65 535 (đối chứng: công thức cũ ra 65 535.0).
    V7  nối pipeline: `_load(…, giai_ma)` trả float32 0..1 cùng khổ đường cũ; khoá phiên/ô ủ
        tách theo chế độ và giữ khoá cũ khi rỗng; `_render_full` công thức 7 (giả lập) khác
        công thức 6 CHỈ ở vùng sáng.
    V8  `/thumb` (route thật): RAW + `params` công thức 7 ⇒ cùng chế độ giải mã với phiên (ô không cháy, gần
        khung bản 7); không công thức / 1–6 / JPEG công thức 7 ⇒ ĐÚNG byte ô cũ.
    V9  Before hình app gửi (`{pipeline_version: 7}`) + After ⇒ MỘT phiên nét (đối chứng `{}` ⇒ hai); JPEG Before trùng
        byte Before `{}`, RAW Before là tấm nền giải mã sâu.

Chạy:  engine/.venv/bin/python tests/test_raw_vaisang.py
"""
from __future__ import annotations

import functools
import io
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
if str(ENGINE) not in sys.path:
    sys.path.insert(0, str(ENGINE))

from retouch import core, giai_ma_sau, params as params_mod  # noqa: E402

RAW = ENGINE / "bench" / "raw"
LENH_LAY = "engine/.venv/bin/python engine/bench/lay_raw_mau.py"
CR3 = RAW / "canon_m50.CR3"
ARW = RAW / "sony_a7m3.ARW"
BON = ["canon_m50.CR3", "sony_a7m3.ARW", "nikon.NEF", "canon40d.CR2"]


def _can(p: Path) -> Path:
    if not p.exists():
        pytest.fail(f"thiếu file RAW mẫu {p.name} — lấy bằng: {LENH_LAY}")
    return p


@functools.lru_cache(maxsize=4)
def _cu(name: str) -> np.ndarray:
    """Bản cũ (uint8 BGR) — đúng `core._imread_raw` đường đọc đủ."""
    p = _can(RAW / name)
    return core._imread_raw(p, cv2.IMREAD_COLOR, p.read_bytes())


@functools.lru_cache(maxsize=4)
def _moi(name: str) -> np.ndarray:
    return giai_ma_sau.raw_vai(_can(RAW / name).read_bytes())


def _lstar_bgr(u8: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(u8, cv2.COLOR_BGR2LAB)[..., 0].astype(np.float32) * (100.0 / 255.0)


# ---------------------------------------------------------------------------------------- V1
def test_v1_doi_chung_ban_cu_chay_do_giai_ma():
    import rawpy

    A = _cu("canon_m50.CR3")
    R = A.max(axis=2) >= 250
    cay = float((A.max(axis=2)[R] >= 255).mean())
    with rawpy.imread(str(CR3)) as raw:
        v = raw.raw_image_visible
        tran = int(min(raw.camera_white_level_per_channel or [raw.white_level]))
        sat = float((v >= int(tran * 0.98)).mean())
    print(f"\n  V1 .CR3: vùng sáng {100 * R.mean():.2f} % khung · cháy 255 trong đó {100 * cay:.1f} %"
          f" · cảm biến chạm trần {100 * sat:.3f} % toàn khung")
    assert R.mean() > 0.005
    assert cay >= 0.30, "bản cũ không còn cháy — đối chứng dương mất, xem lại phép đo"
    assert sat < 0.01


# ---------------------------------------------------------------------------------------- V2
@pytest.mark.parametrize("name", BON)
def test_v2_mo_hinh_libraw_trung_bit(name):
    import rawpy

    du = _can(RAW / name).read_bytes()
    with rawpy.imread(io.BytesIO(du)) as raw:
        a8 = raw.postprocess(use_camera_wb=True, output_bps=8, half_size=True)
    with rawpy.imread(io.BytesIO(du)) as raw:
        lin = raw.postprocess(use_camera_wb=True, no_auto_bright=True, output_bps=16,
                              gamma=(1, 1), half_size=True)
    b = giai_ma_sau.ban_cu_tu_tuyen_tinh(lin)
    assert a8.shape == b.shape
    assert int((a8 != b).sum()) == 0


def test_v2_cr3_kho_du_trung_bit():
    import rawpy

    du = _can(CR3).read_bytes()
    with rawpy.imread(io.BytesIO(du)) as raw:
        lin = raw.postprocess(use_camera_wb=True, no_auto_bright=True, output_bps=16, gamma=(1, 1))
    b = giai_ma_sau.ban_cu_tu_tuyen_tinh(lin)
    assert np.array_equal(cv2.cvtColor(b, cv2.COLOR_RGB2BGR), _cu("canon_m50.CR3"))


# ---------------------------------------------------------------------------------------- V3
def test_v3_cr3_het_chay_tong_giua_giu_nguyen():
    A = _cu("canon_m50.CR3")
    H = _moi("canon_m50.CR3")
    assert H.dtype == np.float32 and H.shape == A.shape
    assert float(H.min()) >= 0.0 and float(H.max()) <= 1.0
    Af = A.astype(np.float32) / 255.0
    R = A.max(axis=2) >= 250
    tran = H.max(axis=2) >= 254.5 / 255
    giua = A.max(axis=2) < 200
    lech = (H - Af)[giua] * 255
    print(f"\n  V3 .CR3: chạm trần trong vùng sáng {100 * tran[R].mean():.3f} % (cũ 100 % của phần 255)"
          f" · tông giữa lệch TB {np.abs(lech).mean():.3f} mức, có dấu {lech.mean():+.3f}")
    assert float(tran[R].mean()) < 0.001
    assert float(np.abs(lech).mean()) <= 0.6
    assert abs(float(lech.mean())) <= 0.15


def test_v3_cr3_gan_jpeg_nhung_hon_ban_cu():
    import rawpy

    with rawpy.imread(str(_can(CR3))) as raw:
        th = raw.extract_thumb()
    assert th.format == rawpy.ThumbFormat.JPEG
    jp = cv2.imdecode(np.frombuffer(th.data, np.uint8), cv2.IMREAD_COLOR)
    A = _cu("canon_m50.CR3")
    H8 = np.clip(_moi("canon_m50.CR3") * 255 + 0.5, 0, 255).astype(np.uint8)
    h, w = A.shape[:2]
    kho = (w // 4, h // 4)
    Lj = _lstar_bgr(cv2.resize(jp, kho, interpolation=cv2.INTER_AREA))
    R4 = cv2.resize((A.max(axis=2) >= 250).astype(np.uint8), kho, interpolation=cv2.INTER_NEAREST) > 0
    dA = float(np.median(np.abs(_lstar_bgr(cv2.resize(A, kho, interpolation=cv2.INTER_AREA)) - Lj)[R4]))
    dH = float(np.median(np.abs(_lstar_bgr(cv2.resize(H8, kho, interpolation=cv2.INTER_AREA)) - Lj)[R4]))
    print(f"\n  V3 .CR3: |ΔL*| vùng sáng so với JPEG nhúng — cũ {dA:.2f} · mới {dH:.2f}")
    assert dH < dA


# ---------------------------------------------------------------------------------------- V4
def test_v4_chay_cam_bien_khong_bia():
    A = _cu("sony_a7m3.ARW").astype(np.float32)
    H = _moi("sony_a7m3.ARW") * 255
    d = np.abs(H - A)
    print(f"\n  V4 .ARW (cháy cảm biến, k = 1): lệch lớn nhất {d.max():.3f} mức")
    assert float(d.max()) <= 1.0


# ---------------------------------------------------------------------------------------- V5
class _P:
    def __init__(self, v):
        self.pipeline_version = v


def test_v5_identity_cong_thuc_cu():
    for v in range(1, 7):
        for duoi in (".CR3", ".cr2", ".NEF", ".arw", ".tif", ".TIFF", ".png", ".jpg", ".heic"):
            assert giai_ma_sau.che_do_giai_ma(f"/x/a{duoi}", _P(v)) == giai_ma_sau.CU
            assert giai_ma_sau.che_do_giai_ma(f"/x/a{duoi}", {"pipeline_version": v}) == giai_ma_sau.CU
    assert giai_ma_sau.che_do_giai_ma("/x/a.CR3", None) == giai_ma_sau.CU
    assert giai_ma_sau.che_do_giai_ma("/x/a.CR3", {}) == giai_ma_sau.CU


def test_v5_ngu_khi_chua_co_ban_7():
    if 7 in params_mod.PIPELINE_VERSIONS:
        pytest.skip("bản 7 đã có — phép «ngủ» hết nghĩa, V5b bên dưới phủ")
    assert giai_ma_sau.che_do_giai_ma("/x/a.CR3", _P(7)) == giai_ma_sau.CU
    assert giai_ma_sau.che_do_giai_ma("/x/a.CR3", {"pipeline_version": 99}) == giai_ma_sau.CU


@pytest.fixture
def co_ban_7(monkeypatch):
    if 7 not in params_mod.PIPELINE_VERSIONS:
        monkeypatch.setattr(params_mod, "PIPELINE_VERSIONS", tuple(params_mod.PIPELINE_VERSIONS) + (7,))
    yield


def test_v5b_ban_7_chon_dung_che_do(co_ban_7):
    for duoi in (".CR3", ".cr2", ".NEF", ".arw"):
        assert giai_ma_sau.che_do_giai_ma(f"/x/a{duoi}", _P(7)) == giai_ma_sau.RAW_VAI
        assert giai_ma_sau.che_do_giai_ma(f"/x/a{duoi}", {"pipeline_version": 7}) == giai_ma_sau.RAW_VAI
    for duoi in (".tif", ".TIFF", ".png"):
        assert giai_ma_sau.che_do_giai_ma(f"/x/a{duoi}", _P(7)) == giai_ma_sau.SAU16
    for duoi in (".jpg", ".JPEG", ".heic", ".webp"):
        assert giai_ma_sau.che_do_giai_ma(f"/x/a{duoi}", _P(7)) == giai_ma_sau.BAN7
    assert giai_ma_sau.che_do_giai_ma("/x/a.CR3", _P(6)) == giai_ma_sau.CU


def test_v5c_ban7_giai_ma_trung_bit_duong_cu():
    """`BAN7` chỉ là danh tính phiên: `_load` của nó TRÙNG BIT đường cũ (JPEG thật, khổ xem và khổ đầy)."""
    from retouch import pipeline

    jpg = ENGINE.parent / "Demo/Ảnh Raw demo/demo_train_19.JPG"
    if not jpg.exists():
        pytest.skip("thiếu Demo/ — ảnh JPEG mẫu")
    for kho in (1600, None):
        cu, meta_cu = pipeline._load(jpg, kho, true_aspect=True)
        b7, meta_b7 = pipeline._load(jpg, kho, true_aspect=True, giai_ma=giai_ma_sau.BAN7)
        assert b7.dtype == cu.dtype and np.array_equal(b7, cu) and meta_b7 == meta_cu


# ---------------------------------------------------------------------------------------- V6
def _tiff16(tmp: Path, ten: str, arr: np.ndarray) -> Path:
    p = tmp / ten
    assert cv2.imwrite(str(p), arr)
    return p


def test_v6_tiff16_giu_du_muc(tmp_path):
    w = 8192
    doc = np.linspace(0, 65535, w).round().astype(np.uint16)
    arr = np.repeat(np.repeat(doc[None, :, None], 8, axis=0), 3, axis=2)
    p = _tiff16(tmp_path, "doc16.tif", arr)
    cu = core.to_float(core.imread(p, cv2.IMREAD_COLOR))
    moi = giai_ma_sau.doc(p, giai_ma_sau.SAU16)
    assert moi.dtype == np.float32 and moi.shape == cu.shape
    n_cu = len(np.unique(cu[0, :, 1]))
    n_moi = len(np.unique(moi[0, :, 1]))
    # Kéo tông tối ×8 rồi ghi 16-bit — đúng ca «trời/phông trơn dải màu».
    toi = lambda x: np.unique(np.round(np.clip(x[0, :, 1] * 8, 0, 1) * 65535)[x[0, :, 1] < 1 / 8]).size  # noqa: E731
    print(f"\n  V6 TIFF 16-bit dốc {w} px: mức trên một hàng cũ {n_cu} · mới {n_moi};"
          f" sau ×8 vùng tối cũ {toi(cu)} · mới {toi(moi)}")
    assert n_cu <= 256 and n_moi >= 4000
    assert toi(cu) <= 33 and toi(moi) >= 1000
    assert abs(float(moi.max()) - 1.0) < 1e-6 and float(moi.min()) == 0.0


def test_v6_tiff8_trung_bit_duong_cu(tmp_path):
    rng = np.random.default_rng(7)
    arr = rng.integers(0, 256, (64, 96, 3), dtype=np.uint8)
    p = _tiff16(tmp_path, "tam8.tif", arr)
    assert np.array_equal(giai_ma_sau.doc(p, giai_ma_sau.SAU16), core.imread(p, cv2.IMREAD_COLOR))
    q = _tiff16(tmp_path, "tam8.png", arr)
    assert np.array_equal(giai_ma_sau.doc(q, giai_ma_sau.SAU16), core.imread(q, cv2.IMREAD_COLOR))


def test_v6_to_float_uint16():
    a = np.array([[[0, 32768, 65535]]], np.uint16)
    f = core.to_float(a)
    assert f.dtype == np.float32
    assert f[0, 0, 2] == pytest.approx(1.0) and f[0, 0, 1] == pytest.approx(32768 / 65535)
    # Đối chứng: công thức cũ (astype trần) ra 65 535.0 — ảnh trắng xoá.
    assert float(a.astype(np.float32).max()) == 65535.0
    u8 = np.array([[[0, 128, 255]]], np.uint8)
    assert np.array_equal(core.to_float(u8), u8.astype(np.float32) / 255.0)


def _png_xoay(arr: np.ndarray, orient: int, path: Path) -> Path:
    """PNG (8 hoặc 16-bit) mang khối eXIf với cờ xoay `orient` — cv2 không tự ghi được cờ này."""
    import struct
    import zlib

    from PIL import Image

    ok, buf = cv2.imencode(".png", arr)
    assert ok
    b = buf.tobytes()
    ex = Image.Exif()
    ex[274] = orient
    data = ex.tobytes()
    if data.startswith(b"Exif\x00\x00"):
        data = data[6:]
    khoi = struct.pack(">I", len(data)) + b"eXIf" + data + struct.pack(">I", zlib.crc32(b"eXIf" + data) & 0xFFFFFFFF)
    i = b.index(b"IDAT") - 4
    path.write_bytes(b[:i] + khoi + b[i:])
    return path


@pytest.mark.parametrize("orient", [1, 3, 6, 8])
def test_v6_xoay_exif_nhu_duong_cu(tmp_path, orient):
    """Đường 16-bit phải XOAY y hệt đường cũ — lệch là landmark (dò trên bản cũ) nằm lệch tấm nền."""
    a16 = np.random.default_rng(orient).integers(0, 65536, (20, 40, 3)).astype(np.uint16)
    p = _png_xoay(a16, orient, tmp_path / f"x{orient}.png")
    cu = core.imread(p, cv2.IMREAD_COLOR)
    moi = giai_ma_sau.doc(p, giai_ma_sau.SAU16)
    assert moi.dtype == np.float32 and moi.shape == cu.shape
    assert float(np.abs(moi * 255 - cu.astype(np.float32)).max()) <= 1.01


def test_v6_xuat_tiff16_tu_nguon_16bit(tmp_path, co_ban_7):
    """Nguồn TIFF 16-bit + công thức 7 ⇒ file TIFF 16-bit xuất ra giữ > 256 mức ở vùng dốc tối (cũ ≤ 256)."""
    from retouch import pipeline

    w = 1200
    doc = np.linspace(0, 65535 // 8, w).round().astype(np.uint16)   # dốc TỐI (1/8 dải) — ca dải màu
    arr = np.repeat(np.repeat(doc[None, :, None], 64, axis=0), 3, axis=2)
    src = _tiff16(tmp_path, "nguon16.tif", arr)
    ra = {}
    for v in (6, 7):
        r = pipeline.render_file({"path": str(src), "params": {"pipeline_version": v,
                                                              "color": {"exposure": 2.0}}},
                                 {"outputDir": str(tmp_path / f"v{v}"), "format": "tiff"})
        a = cv2.imread(r["output"], cv2.IMREAD_UNCHANGED)
        assert a is not None and a.dtype == np.uint16
        ra[v] = len(np.unique(a[32, :, 1]))
    print(f"\n  V6 xuất TIFF16 từ nguồn 16-bit dốc tối, phơi sáng +2: mức riêng một hàng — công thức 6 {ra[6]}"
          f" · công thức 7 {ra[7]}")
    assert ra[6] <= 40 and ra[7] >= 600


# ---------------------------------------------------------------------------------------- V7
def test_v7_load_va_khoa(monkeypatch):
    from retouch import pipeline

    cu, meta_cu = pipeline._load(_can(CR3), 1600, true_aspect=True)
    moi, meta_moi = pipeline._load(CR3, 1600, true_aspect=True, giai_ma=giai_ma_sau.RAW_VAI)
    assert cu.shape == moi.shape and moi.dtype == np.float32
    assert meta_cu == meta_moi
    assert 0.0 <= float(moi.min()) and float(moi.max()) <= 1.0
    assert not np.array_equal(cu, moi)
    # Ô ủ: suất ủ theo chế độ — khoá rỗng giữ HAI phần như cũ.
    pipeline.warm_clear()
    photo = {"path": str(CR3), "params": {"pipeline_version": 6}}
    monkeypatch.setattr(pipeline, "_load_size_for", lambda ph, st: 1600)
    pipeline.warm_load(photo, {})
    assert list(pipeline._WARM) == [(str(CR3), 1600)]
    pipeline.warm_clear()


def test_v7_render_ban7_chi_khac_vung_sang(co_ban_7):
    from retouch import pipeline
    from retouch.params import RetouchParams

    t = pipeline._tuning()
    p6 = RetouchParams.from_dict({"pipeline_version": 6})
    p7 = RetouchParams.from_dict({"pipeline_version": 7})
    assert p7.pipeline_version == 7
    r6 = pipeline._render_full(_can(CR3), p6, t, load_size=1600)
    r7 = pipeline._render_full(CR3, p7, t, load_size=1600)
    a6 = core.to_u8(r6.out)
    a7 = core.to_u8(r7.out)
    cu = core.to_u8(pipeline._load(CR3, 1600)[0])
    assert np.array_equal(a6, cu), "công thức 6 phải trùng bit ảnh giải mã cũ (công thức trống)"
    # «Tông giữa» = pixel 1600 mà VÙNG NGUỒN (khổ đủ) của nó không chạm vai (bản cũ < 214 ≈ ngưỡng
    # vai 0,7 sau gamma). Ảnh thu là trung bình vùng: một đốm vai nhỏ (đèn màu — nén GIỮ SẮC nên
    # kênh phụ không còn bị kẹp lên 255) trộn vào pixel tông giữa (đo: 478/1,2 triệu px, lệch ≤ 17).
    A = _cu("canon_m50.CR3")
    hh, ww = cu.shape[:2]
    vai = cv2.resize((A.max(axis=2) >= 214).astype(np.float32), (ww, hh), interpolation=cv2.INTER_AREA) > 0
    giua = ~cv2.dilate(vai.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
    sang = cu.max(axis=2) >= 250
    d = np.abs(a7.astype(np.int16) - a6.astype(np.int16)).max(axis=2)
    print(f"\n  V7 render 1600: tông giữa lệch tối đa {d[giua].max()} mức ({int(giua.sum())} px)"
          f" · vùng sáng lệch TB {d[sang].mean():.1f}")
    assert np.array_equal(r7.out, pipeline._load(CR3, 1600, giai_ma=giai_ma_sau.RAW_VAI)[0]), \
        "công thức 7 trống phải là đúng tấm nền giải mã sâu (xem thử = xuất = một `_load`)"
    assert int(d[giua].max()) <= 1
    assert float(d[sang].mean()) >= 3.0


def test_v7_phien_tach_theo_che_do():
    """Hai công thức của CÙNG một RAW là hai tấm nền ⇒ hai phiên; khoá rỗng giữ ba phần như cũ;
    ống hút (route không mang công thức) mượn phiên MỚI DÙNG NHẤT — tấm người dùng đang nhìn."""
    from retouch import lay_mau, pipeline

    pipeline.drop_sessions()
    try:
        s0 = pipeline.session_for(_can(CR3), 640)
        s0.unpin()
        s1 = pipeline.session_for(CR3, 640, giai_ma=giai_ma_sau.RAW_VAI)
        s1.unpin()
        assert s0 is not s1 and s0.giai_ma == "" and s1.giai_ma == giai_ma_sau.RAW_VAI
        khoa = [k for k in pipeline._SESSIONS if k[0] == str(CR3)]
        assert (str(CR3), 640, False) in khoa and (str(CR3), 640, False, giai_ma_sau.RAW_VAI) in khoa
        assert not np.array_equal(s0.bgr, s1.bgr)
        assert lay_mau.anh_nguon(CR3, 640) is s1.bgr                     # s1 mới dùng nhất
        assert lay_mau.anh_nguon(CR3, 640, "") is s0.bgr
        s0b = pipeline.session_for(CR3, 640)
        s0b.unpin()
        assert s0b is s0
        assert lay_mau.anh_nguon(CR3, 640) is s0.bgr                     # nay s0 mới dùng nhất
        assert lay_mau.anh_nguon(CR3, 640, giai_ma_sau.RAW_VAI) is s1.bgr
    finally:
        pipeline.drop_sessions()


# ---------------------------------------------------------------------------------------- V8
def _post_thumb(port: int, body: dict) -> bytes:
    import json
    import urllib.request

    req = urllib.request.Request(f"http://127.0.0.1:{port}/thumb", data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def test_v8_thumb_cung_che_do_giai_ma_phien():
    """`/thumb` (ô dải phim) của RAW công thức ≥ 7 đi CÙNG chế độ giải mã với phiên (vai nén — không cháy
    trong khi khung xem thì không); không gửi công thức / công thức 1–6 / JPEG công thức 7 ⇒ ĐÚNG byte cũ.
    Đối chứng dương: ô cũ trên .CR3 cháy ở vùng mà khung bản 7 không cháy."""
    import threading
    from http.server import ThreadingHTTPServer

    from retouch import pipeline

    if str(ENGINE / "server") not in sys.path:
        sys.path.insert(0, str(ENGINE / "server"))       # service.py nạp module anh em (quyen_tcc…) theo tên trần
    from server import service

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    port = httpd.server_address[1]
    try:
        cr3 = str(_can(CR3))
        cu = _post_thumb(port, {"path": cr3, "size": 512})
        # Byte của ô cũ = ĐÚNG đường trước sửa (giải 1/8 → thu về 512 → JPEG 82), dựng lại tại đây.
        a = core.imread(cr3, cv2.IMREAD_REDUCED_COLOR_8)
        k = 512 / max(a.shape[:2])
        if k < 1:
            a = cv2.resize(a, (max(1, round(a.shape[1] * k)), max(1, round(a.shape[0] * k))),
                           interpolation=cv2.INTER_AREA)
        assert cu == cv2.imencode(".jpg", a, [cv2.IMWRITE_JPEG_QUALITY, 82])[1].tobytes()
        for ct in ({}, {"pipeline_version": 1}, {"pipeline_version": 6}):
            assert _post_thumb(port, {"path": cr3, "size": 512, "params": ct}) == cu, ct
        jpg = ENGINE.parent / "Demo/Ảnh Raw demo/demo_train_19.JPG"
        if jpg.exists():
            assert (_post_thumb(port, {"path": str(jpg), "params": {"pipeline_version": 7}})
                    == _post_thumb(port, {"path": str(jpg)})), "JPEG công thức 7 (BAN7) giữ ô cũ"
        moi = _post_thumb(port, {"path": cr3, "size": 512, "params": {"pipeline_version": 7}})
    finally:
        httpd.shutdown()
        httpd.server_close()
    A = cv2.imdecode(np.frombuffer(cu, np.uint8), cv2.IMREAD_COLOR)
    B = cv2.imdecode(np.frombuffer(moi, np.uint8), cv2.IMREAD_COLOR)
    hw = (B.shape[1], B.shape[0])
    assert B.shape[1] == 512 and abs(B.shape[0] - A.shape[0]) <= 1    # ô cũ thu hai nấc (1/8 rồi 512) ⇒ lệch ≤ 1 hàng
    A = cv2.resize(A, hw, interpolation=cv2.INTER_AREA)
    # Đích: khung phiên bản 7 (và bản cũ) thu về cùng khổ ô.
    S7 = cv2.resize(core.to_u8(pipeline._load(CR3, 512, giai_ma=giai_ma_sau.RAW_VAI)[0]), hw,
                    interpolation=cv2.INTER_AREA)
    S6 = cv2.resize(core.to_u8(pipeline._load(CR3, 512)[0]), hw, interpolation=cv2.INTER_AREA)
    chay = S6.max(axis=2) >= 250                       # vùng khung CŨ cháy
    lech = lambda X, S, m: float(np.abs(X.astype(np.int16) - S.astype(np.int16))[m].mean())  # noqa: E731
    tran_A, tran_B = float((A.max(axis=2) >= 254)[chay].mean()), float((B.max(axis=2) >= 254)[chay].mean())
    ca = np.ones(chay.shape, bool)
    print(f"\n  V8 /thumb .CR3 512: vùng cháy cũ {int(chay.sum())} px · chạm trần ô cũ {100 * tran_A:.1f} %"
          f" · ô mới {100 * tran_B:.1f} % · lệch khung bản 7: ô cũ {lech(A, S7, chay):.1f} / ô mới "
          f"{lech(B, S7, chay):.1f} mức (vùng cháy) · toàn khung: ô mới↔khung 7 {lech(B, S7, ca):.2f}"
          f" / ô cũ↔khung cũ {lech(A, S6, ca):.2f}")
    assert chay.sum() > 500 and tran_A >= 0.3, "đối chứng dương: ô cũ phải cháy ở vùng khung cũ cháy"
    assert tran_B <= 0.05
    assert lech(B, S7, chay) * 3 <= lech(A, S7, chay)
    # Toàn khung: ô mới khớp khung bản 7 KHÔNG kém ô cũ khớp khung cũ (sàn = half_size + JPEG 82 của chính ô).
    assert lech(B, S7, ca) <= lech(A, S6, ca) + 0.5


# ---------------------------------------------------------------------------------------- V9
def _so_phien_before_after(path: Path, before: dict) -> tuple[bytes, int]:
    """Đúng nhịp app mở một ảnh bản 7: Before (`khongDem`) rồi After — trả (byte Before, số phiên NÉT của ảnh)."""
    from retouch import pipeline

    pipeline.drop_sessions()
    b, _ = pipeline.render_preview(str(path), before, max_size=640, khong_dem=True)
    pipeline.render_preview(str(path), {"pipeline_version": 7, "color": {"exposure": 0.3}}, max_size=640)
    return b, len([k for k in pipeline._SESSIONS if k[0] == str(path) and k[1] == 640 and not k[2]])


@pytest.mark.parametrize("ten", ["jpg", "cr3"])
def test_v9_before_chung_phien_after(ten):
    """Rà soát vòng 1 (26/09): chế độ giải mã bản 7 là DANH TÍNH phiên ⇒ Before/prefetch/B′ của app phải mang
    `pipeline_version` của ảnh (`usePreviewScheduler.dispatch`, `check:dua` PV-01..03). Hình app gửi — `{pipeline_version: 7}`
    — dựng MỘT phiên nét chung với After; đối chứng dương: hình cũ `{}` dựng HAI (đo 26/09: +0,75–1,0 s After lúc mở,
    +87 MB). JPEG: Before bản 7 TRÙNG BYTE Before `{}` (BAN7 giải mã trùng bit, `is_identity` bỏ qua phiên bản)."""
    from retouch import pipeline

    path = _can(CR3) if ten == "cr3" else ENGINE.parent / "Demo/Ảnh Raw demo/demo_train_19.JPG"
    if not path.exists():
        pytest.fail(f"thiếu ảnh demo {path}")
    try:
        b_cu, n_cu = _so_phien_before_after(path, {})
        b_moi, n_moi = _so_phien_before_after(path, {"pipeline_version": 7})
    finally:
        pipeline.drop_sessions()
    print(f"\n  V9 {path.name} 640: Before `{{}}` ⇒ {n_cu} phiên nét · Before bản 7 ⇒ {n_moi} phiên nét")
    assert n_cu == 2, "đối chứng dương: hình cũ phải dựng hai phiên (nếu không, phép đo mù)"
    assert n_moi == 1
    if ten == "jpg":
        assert b_moi == b_cu, "Before JPEG bản 7 phải trùng byte Before `{}`"
    else:
        assert b_moi != b_cu, "Before RAW bản 7 là tấm nền giải mã sâu của After, không phải bản cháy cũ"


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q", "-s", "-p", "no:cacheprovider"]))
