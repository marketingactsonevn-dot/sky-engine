#!/usr/bin/env python3
"""
ĐƯỜNG GPU (MLX) CHO PHẦN GIẢI CỦA `reshape.mls_rigid` — kiểu ACCEPT-BASELINE theo LỀ PIXEL.

VÌ SAO KHÔNG CANH TRÙNG BIT: GPU gộp tổng theo thứ tự khác NumPy và dùng FMA khác. Nó KHÔNG
BAO GIỜ trùng bit, và một test đòi trùng bit ở đây là một test đòi điều không tồn tại. Lề nhận
là **5e-3 px** trên lưới toạ độ ra: đo được 9,8e-4 px trên 27
cú solve THẬT (bắt trong lượt render thật, 3 ảnh × 78/88/157 điểm điều khiển), và bản nối vào
engine đo lại đúng con số đó — 9,77e-4. Lề 5e-3 là **chừa biên 5 lần** trên số đã đo, và vẫn
thấp hơn lề dưới-thấy-được của engine (0,05 px) mười lần.

BỐN CỔNG PHẢI ĐÓNG ĐƯỢC ĐỘC LẬP — mỗi cổng một test:
    ① cờ `RETOUCH_GPU` tắt          → `test_co_tat_thi_trung_bit`
    ② `mlx` vắng mặt                → `test_mlx_vang_mat_thi_ve_cpu`
    ③ nền không phải arm64/darwin   → `test_nen_khong_apple_silicon_thi_ve_cpu`
    ④ đang ở ĐƯỜNG XUẤT             → `test_duong_xuat_luon_o_cpu`  ← QUAN TRỌNG NHẤT

Test ④ là lý do cả file này tồn tại. Ảnh duyệt khác ảnh xuất là lỗi nặng nhất app này có thể
có; ở đây nó ĐƯỢC PHÉP ở mức đã đo (≤0,092/255, ≤0,04 % pixel đổi 1 mức u8) và CHỈ khi cờ được
bật bằng tay — nhưng đường XUẤT thì không được rời CPU trong bất kỳ trường hợp nào. Test ④
chạy CÙNG MỘT tấm ảnh qua cả `quality="fast"` lẫn `quality="exact"`, tức tái hiện đúng cái bẫy
nguy hiểm nhất: **ảnh nguồn nhỏ hơn khổ xem trước thì khổ xem trước BẰNG khổ xuất**, và ba ô
nhớ trường warp đều khoá theo khổ ảnh. Thiếu nhãn GPU trong khoá là lượt xuất nhặt lại nguyên
trường GPU của lượt xem trước — im lặng, và chỉ nổ trên ảnh nhỏ.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_gpu_mls.py -q
"""
from __future__ import annotations

import builtins
import sys
from pathlib import Path

import cv2
import numpy as np
import os

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import landmarks, masks, pipeline, reshape, tuning  # noqa: E402
from retouch.params import ReshapeParams, RetouchParams  # noqa: E402

#: Lề nhận cho lưới toạ độ ra. Đo được 9,77e-4 px trên 27 cú thật ⇒ biên gấp 5.
LE_PX = 5e-3

#: Máy này có chạy nổi đường GPU không. Không có thì phần lớn file bỏ qua — engine vẫn phải
#: nạp và chạy được y nguyên trên máy đó, và ĐÓ chính là điều `test_mlx_vang_mat…` canh.
CO_GPU = reshape._gpu_nen_ok() and reshape._mlx_core() is not None
can_gpu = pytest.mark.skipif(not CO_GPU, reason="máy này không có mlx/Metal — đường GPU vắng mặt")

DEMO = ROOT.parent / "Demo" / "Ảnh Raw demo"


# =================================================================================================
# ĐẦU VÀO TỔNG HỢP CHO PHẦN SOLVE — nhiều n, có và không có `mass`
# =================================================================================================

def _bo_diem(n: int, mass: bool, seed: int = 11):
    """
    Cặp điểm điều khiển + lưới 192² ở khổ xem trước thật (1066×1598, quy ước half-pixel).

    Dựng bằng RNG cố định chứ không nạp ảnh: phần đang thử là PHÉP GIẢI, và nó không biết gì
    về khuôn mặt. Biên độ dịch lấy cỡ thật (vài pixel trên khung 1600) để `f/|f|` không rơi vào
    nhánh suy biến `n <= eps` — nhánh đó cho ra kết quả trùng bit ở cả hai đường và sẽ giấu mất
    đúng phần sai số mà test này đi tìm.
    """
    rng = np.random.default_rng(seed)
    w, h = 1066, 1598
    src = np.stack([rng.uniform(0.18 * w, 0.82 * w, n),
                    rng.uniform(0.12 * h, 0.72 * h, n)], axis=1).astype(np.float32)
    dst = (src + rng.normal(0.0, 3.5, (n, 2))).astype(np.float32)
    g = 192
    gy, gx = np.mgrid[0:g, 0:g].astype(np.float32)
    gx = (gx + 0.5) * w / g - 0.5
    gy = (gy + 0.5) * h / g - 0.5
    grid = np.stack([gx.ravel(), gy.ravel()], axis=1)
    m = np.abs(rng.normal(1.0, 0.35, n)).astype(np.float32) if mass else None
    return src, dst, grid, m


#: 78 / 88 / 157 là ĐÚNG ba số điểm điều khiển mà engine sinh ra trên ảnh thật (27 cú
#: solve bắt trong render thật). Thêm n=12 để có một ca thưa hẳn.
CAU_HINH = [(n, m) for n in (12, 78, 88, 157) for m in (False, True)]


def _giai(src, dst, grid, mass, gpu):
    return reshape.mls_rigid(dst, src, grid, alpha=1.0, mass=mass, gpu=gpu)


@pytest.fixture()
def co_tat(monkeypatch):
    """Cờ TẮT — trạng thái mặc định của bản giao. Xoá hẳn biến, không đặt '0'."""
    monkeypatch.delenv("RETOUCH_GPU", raising=False)
    yield


@pytest.fixture()
def co_bat(monkeypatch):
    monkeypatch.setenv("RETOUCH_GPU", "1")
    yield


# =================================================================================================
# CỔNG ① — CỜ TẮT LÀ TRÙNG BIT TUYỆT ĐỐI
# =================================================================================================

@pytest.mark.parametrize("n,mass", CAU_HINH)
def test_co_tat_thi_trung_bit(co_tat, n, mass):
    """
    Không cờ ⇒ không một pixel nào đổi, kể cả khi người gọi khai `gpu=True`.

    `== 0.0` chứ không `< 1e-9`: đây là CÙNG một hàm NumPy chạy hai lần, nên bất kỳ số nào
    khác 0 tuyệt đối đều nghĩa là đường GPU đã lọt qua cổng — đúng thứ test này canh.
    """
    src, dst, grid, m = _bo_diem(n, mass)
    a = _giai(src, dst, grid, m, gpu=False)
    b = _giai(src, dst, grid, m, gpu=True)
    assert float(np.abs(a - b).max()) == 0.0
    assert reshape.GPU_LAST["used"] is False


# =================================================================================================
# CỔNG ④ mở + ① ② ③ mở — ĐƯỜNG GPU CHẠY, VÀ CHẠY TRONG LỀ
# =================================================================================================

@can_gpu
@pytest.mark.parametrize("n,mass", CAU_HINH)
def test_co_bat_lech_trong_le_pixel(co_bat, n, mass):
    src, dst, grid, m = _bo_diem(n, mass)
    cpu = _giai(src, dst, grid, m, gpu=False)
    gpu = _giai(src, dst, grid, m, gpu=True)
    assert reshape.GPU_LAST["used"] is True, reshape.GPU_LAST
    lech = float(np.abs(cpu - gpu).max())
    assert lech <= LE_PX, f"n={n} mass={mass}: lệch {lech:.3e} px > lề {LE_PX:g}"
    # KHÔNG được trùng bit ở đây — nếu trùng thì đường GPU đã không thật sự chạy và mọi con số
    # trên là lời khai suông. (n nhỏ có thể trùng thật; chỉ đòi ở n cỡ thật.)
    if n >= 78:
        assert lech > 0.0, "GPU cho ra ĐÚNG từng bit như NumPy — đáng ngờ, kiểm lại cổng"
    assert gpu.dtype == np.float32 and gpu.shape == cpu.shape
    assert gpu.flags.owndata, "mảng trả về phải SỞ HỮU bộ nhớ, không chia bộ đệm với mlx"


@can_gpu
def test_compile_va_khong_compile_cung_ket_qua(co_bat, monkeypatch):
    """`mx.compile` không được đổi phép tính — chỉ đổi cách nó chạy."""
    src, dst, grid, m = _bo_diem(157, True)
    monkeypatch.setattr(reshape, "_MLS_MLX_FN", None)
    monkeypatch.setattr(reshape, "GPU_COMPILE", False)
    tran = _giai(src, dst, grid, m, gpu=True)
    monkeypatch.setattr(reshape, "_MLS_MLX_FN", None)
    monkeypatch.setattr(reshape, "GPU_COMPILE", True)
    biend = _giai(src, dst, grid, m, gpu=True)
    assert float(np.abs(tran - biend).max()) <= LE_PX


@can_gpu
def test_chunk_do_tay_thi_o_cpu(co_bat):
    """
    `chunk` khác mặc định = người gọi đang ĐO từng cấu hình mảnh (`bench/profile_drag.py`).

    Một phép đo so hai cấu hình `chunk` mà nửa số lượt lén chạy trên GPU là một phép đo hỏng.
    """
    src, dst, grid, m = _bo_diem(88, False)
    a = reshape.mls_rigid(dst, src, grid, alpha=1.0, mass=m, gpu=False)
    b = reshape.mls_rigid(dst, src, grid, alpha=1.0, chunk=4096, mass=m, gpu=True)
    assert float(np.abs(a - b).max()) == 0.0
    assert reshape.GPU_LAST["used"] is False


# =================================================================================================
# CỔNG ② — `mlx` VẮNG MẶT PHẢI LẶNG LẼ, KHÔNG ĐƯỢC NÉM
# =================================================================================================

def test_mlx_vang_mat_thi_ve_cpu(co_bat, monkeypatch):
    """
    Chặn CHÍNH `import mlx.core` rồi bật cờ: phải ra kết quả CPU trùng bit và không ném.

    Đây là ca của MỌI máy Windows/Intel (`docs/BO-CAI-WINDOWS.md`) và của mọi máy macOS
    dưới 15 — wheel duy nhất của mlx là `macosx_15_0_arm64`. Ở đó `mlx` không tồn tại, và một
    ImportError thoát ra từ đây là app chết đứng lúc nạp `reshape`, tức đổi một lỗi tốc độ lấy
    một lỗi chết máy.
    """
    that = builtins.__import__

    def _chan(name, *a, **k):
        if name == "mlx" or name.startswith("mlx."):
            raise ImportError("giả lập máy không có mlx")
        return that(name, *a, **k)

    monkeypatch.setattr(builtins, "__import__", _chan)
    monkeypatch.setattr(reshape, "_MLX", None)          # xoá kết quả đã nhớ, ép thử lại

    src, dst, grid, m = _bo_diem(157, True)
    cpu = _giai(src, dst, grid, m, gpu=False)
    ra = _giai(src, dst, grid, m, gpu=True)             # KHÔNG được ném
    assert float(np.abs(cpu - ra).max()) == 0.0
    assert reshape.GPU_LAST["used"] is False
    assert reshape._mlx_core() is None
    assert reshape.gpu_dang_dung(True) is False


def test_mlx_hong_giua_chung_thi_ve_cpu(co_bat, monkeypatch):
    """Nạp được nhưng lúc GIẢI thì nổ — vẫn phải ra ảnh, chậm hơn 45 ms và không mất gì khác."""
    def _no(*a, **k):
        raise RuntimeError("giả lập Metal nổ giữa chừng")

    monkeypatch.setattr(reshape, "_mls_gpu", _no)
    src, dst, grid, m = _bo_diem(88, False)
    cpu = _giai(src, dst, grid, m, gpu=False)
    ra = _giai(src, dst, grid, m, gpu=True)
    assert float(np.abs(cpu - ra).max()) == 0.0
    if CO_GPU:
        assert reshape.GPU_LAST["reason"].startswith("loi:"), reshape.GPU_LAST


# =================================================================================================
# CỔNG ③ — NỀN KHÔNG PHẢI APPLE SILICON
# =================================================================================================

@pytest.mark.parametrize("he,may", [("win32", "AMD64"), ("linux", "x86_64"),
                                    ("darwin", "x86_64")])
def test_nen_khong_apple_silicon_thi_ve_cpu(co_bat, monkeypatch, he, may):
    monkeypatch.setattr(reshape.sys, "platform", he)
    monkeypatch.setattr(reshape.platform, "machine", lambda: may)
    assert reshape._gpu_nen_ok() is False
    assert reshape._mlx_core() is None
    assert reshape.gpu_dang_dung(True) is False

    src, dst, grid, m = _bo_diem(78, True)
    cpu = _giai(src, dst, grid, m, gpu=False)
    ra = _giai(src, dst, grid, m, gpu=True)
    assert float(np.abs(cpu - ra).max()) == 0.0
    assert reshape.GPU_LAST["used"] is False


def test_nen_sai_khong_lam_hong_ket_qua_da_nho(co_bat, monkeypatch):
    """Giả lập nền sai KHÔNG được ghi đè kết quả `_MLX` đã nhớ — hết giả lập là dùng lại được."""
    truoc = reshape._MLX
    monkeypatch.setattr(reshape.platform, "machine", lambda: "x86_64")
    reshape._mlx_core()
    monkeypatch.undo()
    assert reshape._MLX is truoc


# =================================================================================================
# CỔNG ④ — ĐƯỜNG XUẤT LUÔN Ở CPU. TEST QUAN TRỌNG NHẤT CỦA FILE.
# =================================================================================================

@pytest.fixture(scope="module")
def anh_that():
    """
    MỘT ảnh thật + khuôn mặt, thu về 900 px.

    CỐ Ý một khổ duy nhất cho cả hai bậc chất lượng: đó chính là ca ảnh-nguồn-nhỏ, nơi khổ xem
    trước BẰNG khổ xuất và ba ô nhớ trường warp (`_DISP_MEMO`, `_GROUP_GRID_MEMO`,
    `_GROUP_ONE_MEMO`) có cùng khoá khổ. Ảnh to hai khổ khác nhau sẽ đi qua test này mà không
    chạm vào cái bẫy.
    """
    # ẢNH RAW của Đại ca là lựa chọn MỘT (nét hơn), nhưng nó không nằm trong git — máy khác
    # không có. Lựa chọn HAI là fixture công khai ĐÃ COMMIT `tests/fixtures/mat_pd.jpg` (TAY-C9,
    # 26/09 — trước đó là ảnh riêng ngoài kho); nhánh «không ảnh» dưới đây vẫn là pytest.FAIL chứ
    # không skip. Phản biện 07/08 đã
    # chứng minh vì sao: bản đột biến làm ảnh xuất lệch mà cây thiếu thư mục ảnh vẫn cho
    # «24 passed, 4 skipped» xanh sạch — test canh điều nặng nhất mà bỏ qua im lặng thì trên
    # máy CI nó bằng không.
    p = DEMO / "demo_train_1.JPG"
    if not p.exists():
        p = Path(__file__).parent / "fixtures" / "mat_pd.jpg"
    if not p.exists():
        pytest.fail(f"thiếu cả ảnh demo lẫn fixture đã commit {p} (dựng lại: lay_mat_pd.py --ghi), "
                    "đừng skip: đây là bộ test canh đường xuất")
    from retouch.core import imread, to_float
    src = imread(str(p))
    h, w = src.shape[:2]
    k = 900 / max(h, w)
    bgr = to_float(cv2.resize(src, (round(w * k), round(h * k)),
                              interpolation=cv2.INTER_AREA))
    t = tuning.EngineTuning()
    faces = landmarks.detect(bgr, oval_points=t.oval_points)
    if not faces:
        pytest.fail(f"không dò được mặt trên {p.name} — đầu vào tất định, dò trượt là có "
                    "chuyện thật (đổi model MediaPipe? fixture hỏng?), không phải ca bỏ qua")
    bgr = np.ascontiguousarray(bgr)
    return bgr, faces, t


def _don_memo():
    """Ba ô nhớ trường warp về TRINH — test này nói về khoá ô nhớ nên không được thừa hưởng gì."""
    reshape._DISP_MEMO.clear()
    reshape._GROUP_GRID_MEMO.clear()
    reshape._GROUP_ONE_MEMO.clear()


def _thao_tac_bop_mat():
    p = RetouchParams()
    p.reshape = ReshapeParams(face_width_l=-35, face_width_r=-35, chin_length=25,
                              eye_size_l=20, eye_size_r=20)
    return p


def _chay(bgr, faces, t, quality, mc):
    return pipeline.apply(bgr, _thao_tac_bop_mat(), t, quality=quality,
                          faces=faces, reshape_caches=mc, detect_subject=False)


@pytest.fixture()
def gian_diep(monkeypatch):
    """Ghi lại cờ `gpu` của MỌI lời gọi `mls_rigid` đi qua chuỗi."""
    that = reshape.mls_rigid
    ghi: list[bool] = []

    def _bao(*a, **k):
        ghi.append(bool(k.get("gpu", False)))
        return that(*a, **k)

    monkeypatch.setattr(reshape, "mls_rigid", _bao)
    return ghi


@can_gpu
def test_duong_xuat_luon_o_cpu(co_bat, anh_that, gian_diep, monkeypatch):
    """
    Cờ BẬT, cùng một tấm ảnh, cùng một khổ: `quality="exact"` không được chạm GPU một lần nào.

    Ba lời khẳng định, và cả ba đều cần thiết:
      1. mọi lời gọi `mls_rigid` của đường xuất mang `gpu=False`;
      2. ảnh xuất với cờ BẬT trùng TỪNG BIT với ảnh xuất khi cờ TẮT;
      3. lượt xuất chạy SAU một lượt xem trước GPU — tức ô nhớ đã có sẵn trường GPU cùng khổ
         nằm chờ — vẫn cho ra đúng ảnh CPU đó.
    """
    bgr, faces, t = anh_that
    mc = [masks.MaskCache(bgr, faces[0], t)]

    # (a) Chuẩn CPU: cờ tắt, đường xuất.
    _don_memo()
    monkeypatch.delenv("RETOUCH_GPU")
    chuan = _chay(bgr, faces, t, "exact", mc)
    monkeypatch.setenv("RETOUCH_GPU", "1")

    # (b) Cờ bật, đường xuất, ô nhớ TRINH.
    _don_memo()
    gian_diep.clear()
    xuat = _chay(bgr, faces, t, "exact", mc)
    assert gian_diep, "chuỗi không gọi mls_rigid lần nào — test rỗng, sửa tham số bóp mặt"
    assert not any(gian_diep), f"đường XUẤT có {sum(gian_diep)} lời gọi đi GPU"
    assert float(np.abs(chuan - xuat).max()) == 0.0

    # (c) Cái bẫy thật: xem trước (GPU) chạy TRƯỚC, rồi mới xuất — cùng khổ, cùng ô nhớ.
    _don_memo()
    gian_diep.clear()
    _chay(bgr, faces, t, "fast", mc)
    assert any(gian_diep), "đường XEM TRƯỚC không đi GPU — cổng ④ hỏng theo chiều ngược lại"
    gian_diep.clear()
    sau = _chay(bgr, faces, t, "exact", mc)
    assert not any(gian_diep), "đường XUẤT đi GPU sau khi xem trước đã chạy"
    assert float(np.abs(chuan - sau).max()) == 0.0, \
        "ảnh XUẤT nhặt lại trường warp GPU từ ô nhớ của lượt xem trước"


@can_gpu
def test_xem_truoc_gpu_lech_anh_duoi_muc_thay(co_bat, anh_that):
    """
    Ảnh DUYỆT (GPU) so ảnh XUẤT (CPU) — số đã đo: ≤0,092/255 và ≤0,04 % pixel đổi 1 mức.

    Lề test nới lên 0,3/255 và 0,5 % pixel: số ấy đo ở khổ 1066×1598 với một bộ ảnh riêng,
    còn đây là một khổ khác và một bộ thanh khác. Cái test này canh là BẬC ĐỘ LỚN — «dưới một
    mức u8, và chỉ lác đác quanh biên lượng tử» — chứ không phải tái lập lại con số.
    """
    bgr, faces, t = anh_that
    mc = [masks.MaskCache(bgr, faces[0], t)]
    _don_memo()
    duyet = _chay(bgr, faces, t, "fast", mc)
    _don_memo()
    xuat = _chay(bgr, faces, t, "exact", mc)

    lech = np.abs(duyet.astype(np.float32) - xuat.astype(np.float32)) * 255.0
    assert float(lech.max()) <= 0.3, f"max|Δ| {float(lech.max()):.3f}/255"
    doi_muc = float((np.abs(np.rint(duyet * 255) - np.rint(xuat * 255)) >= 1).mean()) * 100
    assert doi_muc <= 0.5, f"{doi_muc:.3f} % pixel đổi ≥1 mức u8"


@can_gpu
def test_co_tat_thi_hai_bac_van_trung_bit(co_tat, anh_that, gian_diep):
    """Mặc định của bản giao: không cờ ⇒ xem trước và xuất vẫn trùng bit như hôm nay."""
    bgr, faces, t = anh_that
    mc = [masks.MaskCache(bgr, faces[0], t)]
    _don_memo()
    duyet = _chay(bgr, faces, t, "fast", mc)
    _don_memo()
    xuat = _chay(bgr, faces, t, "exact", mc)
    assert not any(gian_diep), "cờ TẮT mà vẫn có lời gọi mang gpu=True"
    assert float(np.abs(duyet - xuat).max()) == 0.0


@can_gpu
def test_khoa_o_nho_mang_nhan_gpu(co_bat, anh_that):
    """
    Nhãn GPU phải NẰM TRONG khoá, không chỉ trong lời gọi.

    Kiểm thẳng vào khoá: sau một lượt xem trước (GPU) và một lượt xuất (CPU) cùng khổ, hai ô
    `_GROUP_GRID_MEMO` phải là HAI mục khác nhau — nếu chúng gộp làm một thì mục nào thắng là
    chuyện của thứ tự gọi, và đó đúng là lỗi im lặng mà cả file này đi tìm.
    """
    bgr, faces, t = anh_that
    mc = [masks.MaskCache(bgr, faces[0], t)]
    _don_memo()
    _chay(bgr, faces, t, "fast", mc)
    nhan_fast = {k[-1] for k, _ in reshape._GROUP_GRID_MEMO._items}
    _chay(bgr, faces, t, "exact", mc)
    nhan_ca_hai = {k[-1] for k, _ in reshape._GROUP_GRID_MEMO._items}
    assert nhan_fast == {True}, nhan_fast
    assert nhan_ca_hai == {True, False}, nhan_ca_hai


# =================================================================================================
# ĐUA LUỒNG TRÊN METAL — test này canh một cú SẬP TIẾN TRÌNH, không phải một sai số
# =================================================================================================


def test_hai_luong_giai_gpu_khong_sap_tien_trinh():
    """
    Hai luồng cùng `_mls_gpu` từng giết CẢ TIẾN TRÌNH — SIGABRT(134)/SIGKILL(137) kèm assertion
    Metal «Completed handler provided after commit call». `_GPU_LOCK` là chốt; test này chứng
    minh chốt còn đó.

    CHẠY TRONG TIẾN TRÌNH CON, và đó là toàn bộ ý nghĩa của test: lỗi này KHÔNG ném ngoại lệ —
    nó giết interpreter. Chạy thẳng trong pytest thì cả phiên test chết theo và không ai đọc
    được kết quả; chạy tách ra thì mã thoát ≠ 0 chính là lời khai.

    Đo 07/08: bản GỠ KHOÁ chết 3/3 lượt (134·134·137), bản có khoá sống 5/5.
    """
    import subprocess
    import sys as _sys
    import textwrap

    ma = textwrap.dedent(f"""
        import sys, threading
        import numpy as np
        sys.path.insert(0, {str(ROOT)!r})
        from retouch import reshape
        if not reshape.gpu_dang_dung(True):
            sys.exit(77)                      # máy không có GPU/mlx — người gọi sẽ bỏ qua
        rng = np.random.default_rng(0)
        n, m = 88, 36864
        src = rng.random((n, 2), np.float32) * 1000
        dst = src + rng.normal(0, 5, (n, 2)).astype(np.float32)
        grid = rng.random((m, 2), np.float32) * 1000
        mass = np.ones(n, np.float32)
        def chay():
            for _ in range(12):
                reshape.mls_rigid(src, dst, grid, 1.0, mass=mass, gpu=True)
        t = [threading.Thread(target=chay) for _ in range(2)]
        [x.start() for x in t]
        [x.join() for x in t]
        sys.exit(0 if reshape.GPU_LAST.get("used") else 78)
    """)
    r = subprocess.run([_sys.executable, "-c", ma], capture_output=True, text=True,
                       env={**os.environ, "RETOUCH_GPU": "1"}, timeout=300)
    if r.returncode == 77:
        pytest.skip("máy này không chạy được đường GPU (không mlx / không arm64)")
    assert r.returncode != 78, "đường GPU không hề chạy — test tự lừa mình"
    assert r.returncode == 0, (
        f"tiến trình chết mã {r.returncode} — `_GPU_LOCK` mất hoặc không bao đủ.\n"
        f"stderr: {r.stderr[-800:]}")


# ── CHẠY THẲNG BẰNG `python tests/test_gpu_mls.py` ────────────────────────────────────────────────
# VÌ SAO PHẢI CÓ KHỐI NÀY: `tests/run_all.py` gom cả bộ bằng cách chạy `python <file>` và chỉ tin
# vào exit code. File này viết theo lối pytest (fixture + parametrize, không có hàm `main()`), nên
# chạy thẳng thì Python chỉ ĐỊNH NGHĨA 13 hàm test rồi thoát 0: không một assert nào chạy, và
# run_all báo XANH kể cả khi đường xuất lặng lẽ đi GPU (xuất BẮT BUỘC ở CPU) hay khoá `_GPU_LOCK`
# biến mất.
# Một phép thử không thể trượt còn tệ hơn không có phép thử — nó nói dối. Lưới canh
# `retouch/reshape.py` đường MLS trên GPU (Đích 1).
# Uỷ nhiệm cho `pytest.main` thay vì chép tay một runner: chép tay là phải tự diễn giải fixture và
# parametrize, tức nuôi một bộ chạy thứ hai lệch dần khỏi bộ thật.
if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
