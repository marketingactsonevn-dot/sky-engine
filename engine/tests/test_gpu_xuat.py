#!/usr/bin/env python3
"""
ĐƯỜNG GPU CHO **ĐƯỜNG XUẤT** (`masks._ellipse`) + XẤP XỈ KIM-TỰ-THÁP CỦA `wrinkle._gblur`.

=================================================================================================
VÌ SAO FILE NÀY TÁCH KHỎI `test_gpu_mls.py` / `test_gpu_camera_raw.py`
=================================================================================================
Hai file kia canh Đích 1 và Đích 2 — hai đường **KHÔNG trùng bit** với CPU, nên chúng đi lối
accept-baseline: đo sai lệch, so với mốc, và cổng ④ («chỉ đường xem trước») giữ cho đường xuất
không bao giờ chạm vào. Cổng đó là lý do hai đích ấy an toàn.

`masks._ellipse` là loài khác hẳn: bản GPU và bản CPU của nó ra **CÙNG TỪNG BIT** (chuỗi chỉ có
`-`, `*`, `+`, `sqrt`, `clip`; không `pow`, không `exp`, không gộp-tổng đổi thứ tự). Vì thế nó
được mở cho CẢ đường xuất, sau cổng riêng `reshape.gpu_xuat_dang_dung()` (mặc định BẬT). Và vì
thế mệnh đề phải canh ở đây KHÔNG phải «sai lệch có nhỏ không» mà là **«sai lệch có bằng ĐÚNG
KHÔNG không»** — một test nới lề ở đây là một test đã hỏng.

Sáu mệnh đề, mỗi cái canh một cách hỏng có thật:
  1. GPU ≡ CPU **từng bit** trên mọi vùng → không có «preview khác export» để mà canh.
  2. CPU float32 mới vs bản float64 cũ ≤ **1/255** → luật thi công của phiên (ngưỡng KHÔNG
     được nới để nhận một node).
  3. `RETOUCH_GPU_XUAT=0` tắt được, và tắt xong ảnh KHÔNG đổi → cờ là công tắc tốc độ, không
     phải công tắc hình ảnh.
  4. GPU nổ giữa chừng → rơi CPU **LẶNG LẼ**, không ném (bất biến 3).
  5. Nền không phải darwin/arm64 → không ai gọi `import mlx` (máy Windows/Intel phải nạp được).
  6. HAI LUỒNG cùng vào Metal → không SẬP TIẾN TRÌNH (§K8 `_GPU_LOCK`). Chạy trong TIẾN TRÌNH
     CON: lỗi này không ném ngoại lệ, nó GIẾT interpreter.

Phần `_gblur` canh chuyện khác: một xấp xỉ CPU (thu nhỏ → blur → phóng lại) thay cho lời gọi
đắt nhất của cả lượt xuất. Bẫy đã trả giá trong lúc dựng: bản không đệm biên lệch **172/255**
ở lề trong khi lõi chỉ lệch 0,03/255. Nên test ở đây cố ý dùng ảnh có **cạnh CHẠM biên**.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_gpu_xuat.py -q
"""
from __future__ import annotations

import logging
import os
import subprocess
import sys
import textwrap
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import landmarks, masks, reshape, wrinkle  # noqa: E402

CO_GPU = reshape._gpu_nen_ok() and reshape._mlx_core() is not None
can_gpu = pytest.mark.skipif(
    not CO_GPU, reason="máy này không có mlx/Metal — đường GPU vắng mặt, phần CPU vẫn chạy")


# =================================================================================================
# Đầu vào — mặt THẬT từ fixture công khai `mat_pd.jpg` (đã commit, TAY-C9), PHÓNG LÊN
# quá ngưỡng GPU
# =================================================================================================
#
# Why upscale: the GPU path starts at `masks._ELLIPSE_GPU_PX` (4 MP). The fixture is only
# 713×1069 = 0.76 MP, so at native size EVERY test below would run the CPU path and the whole file
# would pass without ever touching the GPU path — a test that cannot fail (§C-24 of
# `docs/BAY-CHUNG.md` covers the related "always green" trap).
#
# `Face.scaled` là đường CHÍNH THỨC của repo để đọc một khuôn mặt ở khổ khác (xem docstring của
# nó): dò MỘT LẦN rồi thu phóng, chứ không dò lại ở khổ mới.

def _mat_that():
    p = Path(__file__).parent / "fixtures" / "mat_pd.jpg"
    if not p.exists():
        pytest.fail(f"thiếu fixture đã commit {p} (dựng lại: lay_mat_pd.py --ghi) — "
                    "đừng skip: bộ test canh đường xuất")
    src = cv2.imread(str(p))
    faces = landmarks.detect(src)
    if not faces:
        pytest.fail("không dò được mặt trên fixture — đầu vào của cả file này hỏng")
    return src.shape[:2], faces[0]


@pytest.fixture(scope="module")
def khung():
    """(shape, face, grid) — lưới đủ lớn để vượt `_ELLIPSE_GPU_PX` là cửa mở đường GPU."""
    (h0, w0), face0 = _mat_that()
    k = float(np.sqrt(4_400_000 / (h0 * w0)))          # 4,4 MP > ngưỡng 4 MP
    h, w = int(round(h0 * k)), int(round(w0 * k))
    face = face0.scaled(k)
    assert h * w >= masks._ELLIPSE_GPU_PX, "khung test phải vượt ngưỡng, nếu không GPU không chạy"
    return (h, w), face, masks.canonical_grid((h, w), face)


def _f64_cu(spec, softness, grid):
    """Bản `_ellipse` NGUYÊN VĂN trước 23/08/2026 — mốc so cho mệnh đề 2.

    Chép nguyên chứ không import: mốc phải ĐỨNG YÊN kể cả khi mã sống đổi tiếp. Chuỗi này
    chạy float64 vì `np.radians` trả `np.float64` và NEP 50 nâng cả biểu thức lên theo — đó
    chính là điều bản mới thôi làm.
    """
    cu, cv_, ru, rv, ang = spec
    gu, gv = grid
    u, v = gu - cu, gv - cv_
    a = np.radians(ang)
    ca, sa = np.cos(a), np.sin(a)
    ur = (u * ca + v * sa) / max(ru, 1e-6)
    vr = (-u * sa + v * ca) / max(rv, 1e-6)
    d = np.sqrt(ur * ur + vr * vr)
    inner = 1.0 - softness
    t = np.clip((1.0 - d) / max(softness, 1e-6) + inner, 0.0, 1.0)
    return (t * t * (3 - 2 * t)).astype(np.float32)


# =================================================================================================
# 1 · GPU ≡ CPU TỪNG BIT — mệnh đề nền của cả cổng `gpu_xuat_dang_dung`
# =================================================================================================

@can_gpu
@pytest.mark.parametrize("ten", list(masks.REGION_NAMES))
def test_gpu_trung_bit_voi_cpu(khung, ten):
    shape, face, grid = khung
    vh = masks._ellipse_vo_huong(masks.spec_for(face, ten), 0.35)
    a = masks._ellipse_cpu(*grid, vh)
    b = masks._ellipse_gpu(reshape._mlx_core(), *grid, vh)
    assert a.dtype == b.dtype == np.float32
    assert a.shape == b.shape
    # KHÔNG dùng allclose: mệnh đề là TRÙNG BIT. Nới ở đây là gỡ mất chính lý do node này
    # được phép chạy trên đường xuất.
    assert np.array_equal(a, b), (
        f"vùng {ten}: GPU lệch CPU max|Δ| = {float(np.abs(a - b).max()):.3e} — cổng "
        f"`gpu_xuat_dang_dung` chỉ được mở cho node TRÙNG BIT, node này không còn là nó nữa")


# =================================================================================================
# 2 · float32 mới vs float64 cũ — luật thi công: ≤ 1/255, và ngưỡng KHÔNG được nới
# =================================================================================================

#: Đo 23/08 trên hộp mặt thật 12,15 MP và 33,27 MP, cả 21 vùng: max 3,8e-04 /255. Lề test đặt
#: ở 0,01/255 — rộng gấp 26 lần số đo (để không giòn theo khổ ảnh/máy) nhưng vẫn thấp hơn
#: NGƯỠNG LUẬT 1/255 đúng 100 lần. Ai phải nới dòng này quá 1.0 là đang đổi một quyết định,
#: không phải sửa một test.
LE_F32_255 = 0.01


@pytest.mark.parametrize("ten", list(masks.REGION_NAMES))
def test_f32_khong_lech_qua_nguong(khung, ten):
    shape, face, grid = khung
    spec = masks.spec_for(face, ten)
    cu_ = _f64_cu(spec, 0.35, grid)
    moi = masks._ellipse_cpu(*grid, masks._ellipse_vo_huong(spec, 0.35))
    lech = float(np.abs(cu_.astype(np.float64) - moi.astype(np.float64)).max()) * 255.0
    assert lech <= LE_F32_255, (
        f"vùng {ten}: bản float32 lệch bản float64 cũ {lech:.5f}/255 — vượt lề {LE_F32_255}")
    assert not (np.abs(cu_ - moi) * 255.0 > 1.0).any(), "có pixel lệch quá 1 mức u8"


# =================================================================================================
# 3 · CÔNG TẮC — tắt được, và tắt xong ảnh KHÔNG đổi
# =================================================================================================

def test_co_tat_duoc_va_khong_doi_anh(khung, monkeypatch):
    shape, face, grid = khung
    spec = masks.spec_for(face, "cheek_l")

    monkeypatch.setenv("RETOUCH_GPU_XUAT", "0")
    assert reshape.gpu_xuat_yeu_cau() is False
    assert reshape.gpu_xuat_dang_dung() is False
    tat = masks._ellipse(shape, face, spec, 0.35, grid)

    monkeypatch.delenv("RETOUCH_GPU_XUAT", raising=False)
    assert reshape.gpu_xuat_yeu_cau() is True, "mặc định phải BẬT — xem lý do ở reshape.py"
    bat = masks._ellipse(shape, face, spec, 0.35, grid)

    # Trên máy có GPU đây là «GPU vs CPU»; trên máy không có, cả hai đều là CPU. Cả hai ca
    # đều phải TRÙNG BIT — đó chính là điều làm cờ này an toàn để bật mặc định.
    assert np.array_equal(tat, bat), "bật/tắt cờ mà ảnh đổi — cờ tốc độ đã thành cờ hình ảnh"


@pytest.mark.parametrize("gia_tri,mong_doi",
                         [("0", False), ("false", False), ("no", False), ("OFF", False),
                          ("", True), ("1", True), ("yes", True), ("bat-ky", True)])
def test_doc_co_moi_lan_goi(monkeypatch, gia_tri, mong_doi):
    """Đọc môi trường MỖI LẦN (không nhớ) — bật/tắt được giữa hai khung, và test giả lập được."""
    monkeypatch.setenv("RETOUCH_GPU_XUAT", gia_tri)
    assert reshape.gpu_xuat_yeu_cau() is mong_doi


# =================================================================================================
# 4 · GPU NỔ → RƠI CPU LẶNG LẼ (bất biến 3)
# =================================================================================================

def test_gpu_no_thi_roi_cpu_khong_nem(khung, monkeypatch):
    shape, face, grid = khung
    spec = masks.spec_for(face, "forehead")
    mong = masks._ellipse_cpu(*grid, masks._ellipse_vo_huong(spec, 0.35))

    def no(*a, **k):
        raise RuntimeError("Metal giả vờ chết")

    monkeypatch.setattr(masks, "_ellipse_gpu", no)
    monkeypatch.setattr(reshape, "gpu_xuat_dang_dung", lambda: True)
    monkeypatch.setattr(reshape, "_mlx_core", lambda: object())
    ra = masks._ellipse(shape, face, spec, 0.35, grid)   # KHÔNG được ném
    assert np.array_equal(ra, mong), "rơi CPU phải ra ĐÚNG mảng CPU, không phải mảng nửa vời"


# =================================================================================================
# 4-bis · RƠI CPU PHẢI ĐỂ LẠI DẤU — «lặng lẽ với NGƯỜI DÙNG» ≠ «vô hình với người sửa máy»
# =================================================================================================
#
# Vá 23/08/2026 (mũi soát phiên 4). Bản đầu là `except Exception: pass` trần: đo giả lập bốn kiểu
# hỏng thì cả bốn ra ảnh TRÙNG BIT và không ném — đúng — nhưng KHÔNG để lại một dòng nào. Một máy
# khách mà Metal hỏng sau lời gọi đầu sẽ trả giá 8,7× cho mỗi vùng, mỗi ảnh, mãi mãi, và không ai
# có cách nào biết. `color.GPU_LAST` đã giải đúng bài này từ Đích 2; đây là chép lại khế ước ấy.

def test_gpu_last_khai_dung_bon_trang_thai(khung, monkeypatch):
    shape, face, grid = khung
    spec = masks.spec_for(face, "forehead")
    mong = masks._ellipse_cpu(*grid, masks._ellipse_vo_huong(spec, 0.35))

    # (a) lưới nhỏ — tấm chắn R2, CỐ Ý ở CPU
    nho = (grid[0][:900, :900].copy(), grid[1][:900, :900].copy())
    assert nho[0].size < masks._ELLIPSE_GPU_PX
    masks._ellipse((900, 900), face, spec, 0.35, nho)
    assert masks.GPU_LAST == {"used": False, "reason": "luoi-nho"}, masks.GPU_LAST

    # (b) cổng đóng (cờ tắt / không mlx / nền sai)
    monkeypatch.setattr(reshape, "gpu_xuat_dang_dung", lambda: False)
    assert np.array_equal(masks._ellipse(shape, face, spec, 0.35, grid), mong)
    assert masks.GPU_LAST == {"used": False, "reason": "cong-dong"}, masks.GPU_LAST

    # (c) GPU nổ giữa chừng — ảnh vẫn đúng, nhưng LÝ DO phải đọc được
    monkeypatch.setattr(reshape, "gpu_xuat_dang_dung", lambda: True)
    monkeypatch.setattr(reshape, "_mlx_core", lambda: object())
    monkeypatch.setattr(masks, "_ellipse_gpu",
                        lambda *a, **k: (_ for _ in ()).throw(RuntimeError("Metal giả vờ chết")))
    assert np.array_equal(masks._ellipse(shape, face, spec, 0.35, grid), mong)
    assert masks.GPU_LAST == {"used": False, "reason": "loi:RuntimeError"}, masks.GPU_LAST


@can_gpu
def test_gpu_last_khai_used_khi_that_su_chay(khung):
    shape, face, grid = khung
    masks._ellipse(shape, face, masks.spec_for(face, "chin"), 0.35, grid)
    assert masks.GPU_LAST == {"used": True, "reason": ""}, masks.GPU_LAST


def test_gpu_no_keu_dung_mot_tieng(khung, monkeypatch, caplog):
    """Một lượt xuất gọi `_ellipse` 22 lần, một lô 500 ảnh gọi 11 000 lần — cảnh báo mỗi lần là
    biến log thành rác. Đúng MỘT dòng cho lần đầu, rồi im; phần còn lại nằm ở `GPU_LAST`."""
    shape, face, grid = khung
    spec = masks.spec_for(face, "nose")
    monkeypatch.setattr(reshape, "gpu_xuat_dang_dung", lambda: True)
    monkeypatch.setattr(reshape, "_mlx_core", lambda: object())
    monkeypatch.setattr(masks, "_ellipse_gpu",
                        lambda *a, **k: (_ for _ in ()).throw(RuntimeError("Metal giả vờ chết")))
    monkeypatch.setattr(masks, "_ELLIPSE_DA_KEU", False)
    with caplog.at_level(logging.WARNING, logger="retouch.masks"):
        for _ in range(5):
            masks._ellipse(shape, face, spec, 0.35, grid)
    dong = [r for r in caplog.records if "_ellipse" in r.getMessage()]
    assert len(dong) == 1, f"5 lời gọi hỏng phải cho ĐÚNG 1 dòng log, đếm được {len(dong)}"
    assert "KHÔNG đổi một bit" in dong[0].getMessage(), (
        "dòng log phải nói rõ ảnh KHÔNG sai — nếu không, người đọc log sẽ đi tìm một lỗi ảnh "
        "không tồn tại")


# =================================================================================================
# 5 · MÁY KHÔNG PHẢI darwin/arm64 → KHÔNG ai gọi `import mlx`
# =================================================================================================

def test_nen_sai_thi_khong_cham_mlx(khung, monkeypatch):
    """Windows/Intel/macOS cũ: `mlx` không tồn tại. Đường này phải im lặng đi CPU."""
    monkeypatch.setattr(reshape, "_gpu_nen_ok", lambda: False)
    goi = []
    that = masks._ellipse_gpu
    monkeypatch.setattr(masks, "_ellipse_gpu", lambda *a, **k: goi.append(1) or that(*a, **k))
    shape, face, grid = khung
    spec = masks.spec_for(face, "chin")
    ra = masks._ellipse(shape, face, spec, 0.35, grid)
    assert goi == [], "nền sai mà vẫn đi đường GPU"
    assert np.array_equal(ra, masks._ellipse_cpu(*grid, masks._ellipse_vo_huong(spec, 0.35)))


def test_luoi_nho_khong_di_gpu(monkeypatch):
    """Dưới `_ELLIPSE_GPU_PX` thì phí một vòng np→GPU→np ăn hết phần thắng — phải ở CPU."""
    (h, w), face = _mat_that()                        # 0,76 MP, dưới ngưỡng
    assert h * w < masks._ELLIPSE_GPU_PX
    grid = masks.canonical_grid((h, w), face)
    goi = []
    monkeypatch.setattr(masks, "_ellipse_gpu", lambda *a, **k: goi.append(1))
    masks._ellipse((h, w), face, masks.spec_for(face, "nose"), 0.35, grid)
    assert goi == [], "lưới nhỏ hơn ngưỡng mà vẫn trả tiền một vòng GPU"


# =================================================================================================
# 6 · HAI LUỒNG VÀO METAL — §K8. TIẾN TRÌNH CON, vì lỗi này GIẾT interpreter
# =================================================================================================

_KICH_BAN = textwrap.dedent(r"""
    import sys, threading
    sys.path.insert(0, {root!r})
    import numpy as np
    from retouch import masks, reshape
    if not (reshape._gpu_nen_ok() and reshape._mlx_core() is not None):
        raise SystemExit(77)
    h, w = 1600, 1400
    class F: pass
    import types
    face = types.SimpleNamespace(center=(w/2, h/2), ipd=w*0.22, roll=0.05)
    gu, gv = masks.canonical_grid((h, w), face)
    vh = masks._ellipse_vo_huong((0.0, 0.1, 1.2, 1.5, 12.0), 0.35)
    mx = reshape._mlx_core()
    loi = []
    def chay():
        try:
            for _ in range(25):
                masks._ellipse_gpu(mx, gu, gv, vh)
        except Exception as e:
            loi.append(e)
    ts = [threading.Thread(target=chay) for _ in range(4)]
    for t in ts: t.start()
    for t in ts: t.join()
    raise SystemExit(1 if loi else 0)
""")


@can_gpu
def test_bon_luong_khong_sap_tien_trinh(tmp_path):
    f = tmp_path / "kb.py"
    f.write_text(_KICH_BAN.format(root=str(ROOT)))
    r = subprocess.run([sys.executable, str(f)], capture_output=True, text=True, timeout=600)
    if r.returncode == 77:
        pytest.skip("tiến trình con không dựng được GPU")
    assert r.returncode == 0, (
        f"tiến trình chết mã {r.returncode} — `masks._ellipse_gpu` không còn cầm ĐÚNG "
        f"`reshape._GPU_LOCK`, hoặc khoá không bao trọn chuỗi nạp→eval→đọc về.\n"
        f"stderr: {r.stderr[-1200:]}")


# =================================================================================================
# 7 · CỜ `RETOUCH_GPU_MAU` (Đích 2 trên MỌI đường) — MẶC ĐỊNH TẮT, và phải TẮT THẬT
# =================================================================================================
#
# Cờ này là loài ngược lại với `RETOUCH_GPU_XUAT`: đường GPU của nó KHÔNG trùng bit CPU
# (0,716–0,737 /255), nên mặc định TẮT và mệnh đề quan trọng nhất là **tắt thì không đổi một
# bit nào** — kể cả trên đường xuất, kể cả khi máy có sẵn Metal.

def test_co_mau_mac_dinh_tat():
    os.environ.pop("RETOUCH_GPU_MAU", None)
    assert reshape.gpu_mau_yeu_cau() is False, (
        "cờ Đích 2 cho đường xuất phải MẶC ĐỊNH TẮT — nó không trùng bit CPU, nên bật nó là "
        "để hai máy khác nhau giao cho khách hai file khác nhau (xem reshape.gpu_mau_dang_dung)")


@pytest.mark.parametrize("gia_tri,mong_doi",
                         [("1", True), ("on", True), ("YES", True), ("true", True),
                          ("0", False), ("", False), ("bat-ky", False)])
def test_co_mau_doc_moi_lan(monkeypatch, gia_tri, mong_doi):
    monkeypatch.setenv("RETOUCH_GPU_MAU", gia_tri)
    assert reshape.gpu_mau_yeu_cau() is mong_doi


def test_co_mau_tat_thi_xuat_trung_bit(monkeypatch):
    """Đường XUẤT với cờ tắt phải cho ĐÚNG bit của đường CPU — đây là mệnh đề A-1 phía màu."""
    from retouch import color, core, grading                       # noqa: PLC0415
    from retouch.params import ColorParams                          # noqa: PLC0415
    from retouch import tuning                                      # noqa: PLC0415
    rng = np.random.default_rng(4)
    bgr = np.ascontiguousarray(rng.random((240, 200, 3), np.float32))
    t = tuning.EngineTuning()
    p = ColorParams(temperature=25.0, exposure=0.3, contrast=20.0, vibrance=15.0)
    cal_on = grading.calibration_touched(None)

    monkeypatch.delenv("RETOUCH_GPU_MAU", raising=False)
    a = color._doan_qua_memo(bgr, p, t, None, cal_on, moi_duong=True)
    assert color.GPU_LAST["used"] is False, "cờ tắt mà vẫn chạy GPU — cửa mới không có then"
    b = color._doan_camera_raw(core.linear(bgr), p, t, None, cal_on)
    assert np.array_equal(a, b), "cờ tắt mà đường xuất lệch bit khỏi đường CPU nguyên bản"


@can_gpu
def test_co_mau_bat_thi_that_su_chay_gpu(monkeypatch):
    """Bật thì phải THẬT SỰ chạy — một công tắc không nối là một công tắc nói dối."""
    from retouch import color, grading                              # noqa: PLC0415
    from retouch.params import ColorParams                          # noqa: PLC0415
    from retouch import tuning                                      # noqa: PLC0415
    rng = np.random.default_rng(4)
    bgr = np.ascontiguousarray(rng.random((240, 200, 3), np.float32))
    t = tuning.EngineTuning()
    p = ColorParams(temperature=25.0, exposure=0.3, contrast=20.0, vibrance=15.0)
    monkeypatch.setenv("RETOUCH_GPU_MAU", "1")
    color._doan_qua_memo(bgr, p, t, None, grading.calibration_touched(None), moi_duong=True)
    assert color.GPU_LAST["used"] is True, f"bật cờ mà không chạy GPU: {color.GPU_LAST}"


def test_co_mau_khong_cham_khung_nhap():
    """`moi_duong=False` (khung nháp) phải đóng cửa kể cả khi cờ bật — phí vòng > phần thắng."""
    from retouch import color, grading                              # noqa: PLC0415
    from retouch.params import ColorParams                          # noqa: PLC0415
    from retouch import tuning                                      # noqa: PLC0415
    rng = np.random.default_rng(4)
    bgr = np.ascontiguousarray(rng.random((200, 180, 3), np.float32))
    os.environ["RETOUCH_GPU_MAU"] = "1"
    try:
        color._doan_qua_memo(bgr, ColorParams(exposure=0.3), tuning.EngineTuning(), None,
                             grading.calibration_touched(None), gpu=False, moi_duong=False)
        assert color.GPU_LAST["used"] is False, "khung nháp không được đi GPU"
    finally:
        os.environ.pop("RETOUCH_GPU_MAU", None)


# =================================================================================================
# 8 · `wrinkle._gblur` — XẤP XỈ KIM-TỰ-THÁP
# =================================================================================================

#: Lề nhận cho xấp xỉ. Đo 23/08 trên năm đầu vào (mảnh mặt thật, bàn cờ 1px/128, nhiễu trắng,
#: bậc thang, góc phần tư có cạnh CHẠM biên): tệ nhất **0,0773/255**, và **0,0000 %** pixel
#: lệch quá 1 mức u8. Lề 0,3 rộng gấp bốn số đo tệ nhất, vẫn dưới NGƯỠNG LUẬT 1/255.
LE_BLUR_255 = 0.3


def _canh_cung(h=520, w=460):
    """Bốn kiểu cạnh cứng, gồm cả cạnh CHẠM BIÊN — ca đã bắt được lỗi 172/255 lúc dựng."""
    co = np.zeros((h, w), np.float32); co[::37] = 1.0; co[:, ::41] = 1.0
    buoc = np.zeros((h, w), np.float32); buoc[:, w // 2:] = 1.0
    goc = np.zeros((h, w), np.float32); goc[:h // 2, :w // 2] = 1.0
    rng = np.random.default_rng(11)
    return {"bàn cờ": co, "bậc thang": buoc, "góc phần tư": goc,
            "nhiễu trắng": rng.random((h, w), np.float32),
            "3 kênh": rng.random((h, w, 3), np.float32)}


@pytest.mark.parametrize("sigma", [40.0, 75.09, 160.0, 225.28])
@pytest.mark.parametrize("ten", list(_canh_cung().keys()))
def test_gblur_thap_sat_cv2(monkeypatch, sigma, ten):
    img = _canh_cung()[ten]
    monkeypatch.setenv("RETOUCH_NO_BLUR_THAP", "1")
    that = wrinkle._gblur(img, sigma)
    monkeypatch.delenv("RETOUCH_NO_BLUR_THAP")
    thap = wrinkle._gblur(img, sigma)
    assert thap.shape == that.shape and thap.dtype == that.dtype
    d = np.abs(that - thap) * 255.0
    assert float(d.max()) <= LE_BLUR_255, (
        f"{ten} σ={sigma}: xấp xỉ lệch {float(d.max()):.4f}/255 — vượt lề {LE_BLUR_255}. "
        f"Nghi trước tiên khối ĐỆM BIÊN: bỏ đệm là lệch ~170/255 ở lề, lõi vẫn đẹp.")
    assert not (d > 1.0).any(), (
        f"{ten} σ={sigma}: {float((d > 1.0).mean()) * 100:.4f}% pixel lệch quá 1 mức u8")


@pytest.mark.parametrize("sigma", [0.5, 1.5, 5.0, 13.65, 31.9])
def test_gblur_sigma_nho_van_trung_bit(sigma):
    """Dưới `_THAP_NGUONG_SIGMA` không được đụng gì — đó là phần lớn lời gọi của mask/feather."""
    rng = np.random.default_rng(5)
    img = rng.random((300, 260, 3), np.float32)
    truc = cv2.GaussianBlur(img, (0, 0), max(sigma, 1e-3),
                            borderType=cv2.BORDER_REPLICATE)
    assert np.array_equal(wrinkle._gblur(img, sigma), truc), (
        f"σ={sigma} dưới ngưỡng mà vẫn đi đường xấp xỉ — bit đã đổi ở chỗ không cần đổi")


def test_gblur_cong_tac_tat_thi_tro_ve_cv2(monkeypatch):
    rng = np.random.default_rng(6)
    img = rng.random((400, 380), np.float32)
    monkeypatch.setenv("RETOUCH_NO_BLUR_THAP", "1")
    assert np.array_equal(
        wrinkle._gblur(img, 120.0),
        cv2.GaussianBlur(img, (0, 0), 120.0, borderType=cv2.BORDER_REPLICATE)), \
        "RETOUCH_NO_BLUR_THAP=1 phải là cv2 NGUYÊN VĂN — đường đối chứng mất thì hết đo được"


def test_gblur_giu_dung_khoi_va_kieu():
    """Người gọi (`_lat`) cắt lát theo chỉ số — sai một pixel khổ là lệch cả hộp cần-tính."""
    rng = np.random.default_rng(9)
    # (7, 5) là ca «ảnh nhỏ hơn cả lề đệm» — pad ≈ 4σ = 720 px quanh một mảnh 7×5. Phải ra
    # đúng khổ, không được chia cho 0 và không được ném; `_lat` của wrinkle cắt theo chỉ số
    # nên lệch MỘT pixel khổ là lệch cả hộp cần-tính.
    for shape in [(517, 433), (517, 433, 3), (64, 4096), (4096, 64), (7, 5), (7, 5, 3)]:
        img = rng.random(shape, np.float32)
        r = wrinkle._gblur(img, 90.0)
        assert r.shape == img.shape and r.dtype == np.float32
        assert r.flags.c_contiguous, "người gọi dán lát thẳng vào mảng khác — phải liền khối"


# ── CHẠY THẲNG BẰNG `python tests/test_gpu_xuat.py` ──────────────────────────────────────────────
# Bắt buộc theo luật lưới test của repo (§C-24, canh ở check:pytest-gom): `run_all.py` chạy
# `python <file>` và chỉ tin exit code, nên file lối pytest mà thiếu khối này là một file
# «LUÔN XANH» — định nghĩa hàm rồi thoát 0, không một assert nào chạy.
if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
