#!/usr/bin/env python3
"""
ĐƯỜNG GPU (MLX) CHO ĐOẠN CAMERA RAW (`color._doan_qua_memo` → `color_gpu`) — Đích 2.

Cùng triết lý với `test_gpu_mls.py` (đọc file đó trước): GPU KHÔNG BAO GIỜ trùng bit CPU, nên
đường bật cờ đi lối accept-baseline theo MỐC ĐÃ ĐO (số giữ ngay dưới)
(max|Δ| 0,58–0,85 /255 · 14–22 % pixel đổi đúng 1 mức u8 · KHÔNG pixel nào đổi quá 1 mức);
bản nối đo lại trên fixture riêng cũ @900: max 0,764/255 · 20,1 % · du_max 1. Lề test canh BẬC ĐỘ
LỚN — «dưới ~1 mức u8, lác đác quanh biên lượng tử» — chứ không tái lập con số của một khổ ảnh cụ thể.
HIỆU CHUẨN LẠI 26/09 (TAY-C9, fixture công khai `mat_pd.jpg` @900 — áo lam + phù hiệu đỏ bão hoà sát
biên gam): `_p_am` lệch max 2,57/255 · 24,8 % · du_max 3, nhưng CHỈ 0,002 % pixel vượt 1,5/255 (ảnh
riêng cũ: 0). Trần max đơn lẻ vì vậy đổi thành HAI vế: vượt 1,5/255 phải LÁC ĐÁC (≤ 0,05 % pixel) và
không pixel nào quá 3/255; du_max 2 → 3. Đối chứng âm THẬT (`test_doi_chung_loi_tham_so_nho_phai_do`):
GPU nhận contrast +2 ⇒ 0,31 % (`_p_nang`) / 12,1 % (`_p_am`) pixel vượt 1,5/255 ⇒ đỏ. Dưới sức bắt
(đo, ghi thật): vibrance +3 · temperature +2 — nằm trong nhiễu GPU của ảnh này, trần cũ cũng chỉ bắt
sát mép (1,53 · 1,69/255).

BỐN CỔNG dùng CHUNG với Đích 1 (`reshape.gpu_dang_dung`) — không kiểm lại từng cổng nền tảng
ở đây (test_gpu_mls.py đã canh); file này canh phần MỌC THÊM của Đích 2:
    · cờ tắt (mặc định)      → trùng bit tuyệt đối, kể cả khi người gọi khai `gpu=True`
    · điều kiện riêng        → dehaze ≠ 0 / calibration rơi CPU trùng bit (chỗ KHÔNG
                               port thì KHÔNG nối — cửa này phải đóng vĩnh viễn cho tới khi
                               có spike mới)
    · NHÃN GPU TRONG KHOÁ MEMO → quan trọng nhất: memo màu là MỘT Ô theo nội dung nguồn, và
      ảnh nguồn nhỏ thì khổ xem trước BẰNG khổ xuất — thiếu nhãn là lượt xuất nhặt lại nguyên
      `out` GPU của lượt xem trước, im lặng, chỉ nổ trên ảnh nhỏ
    · dây `pipeline._portrait` → `quality == "fast"` mới được mở cổng ④
    · HAI LUỒNG HAI ĐÍCH cùng vào Metal → không SẬP TIẾN TRÌNH (`_GPU_LOCK` dùng CHUNG)

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_gpu_camera_raw.py -q
"""
from __future__ import annotations

import builtins
import dataclasses
import os
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import color, color_gpu, core, pipeline, reshape, tuning  # noqa: E402
from retouch.params import CalibrationParams, ColorParams, RetouchParams  # noqa: E402

#: Lề nhận trên fixture (docstring đầu file): vượt `LE_MAX_255` chỉ được LÁC ĐÁC (≤ `LE_PCT_VUOT` % pixel),
#: không pixel nào quá `LE_MAX_CUNG`; % pixel lệch ≥ 1 mức u8 ≤ `LE_PCT_U8`; lệch u8 ≤ `LE_DU_MAX`.
LE_MAX_255 = 1.5
LE_PCT_VUOT = 0.05
LE_MAX_CUNG = 3.0
LE_PCT_U8 = 35.0
LE_DU_MAX = 3

CO_GPU = reshape._gpu_nen_ok() and reshape._mlx_core() is not None
can_gpu = pytest.mark.skipif(not CO_GPU, reason="máy này không có mlx/Metal — đường GPU vắng mặt")


# =================================================================================================
# Đầu vào: fixture `tests/fixtures/mat_pd.jpg` — ảnh công khai ĐÃ COMMIT (nguồn/giấy phép: `NGUON.md`
# cùng thư mục, TAY-C9). Thiếu ảnh thì FAIL chứ không skip im lặng — cùng lập luận với
# test_gpu_mls.py: test canh điều nặng mà bỏ qua im lặng thì bằng không.
# =================================================================================================

@pytest.fixture(scope="module")
def anh():
    p = Path(__file__).parent / "fixtures" / "mat_pd.jpg"
    if not p.exists():
        pytest.fail(f"thiếu fixture đã commit {p} — dựng lại: tests/fixtures/lay_mat_pd.py --ghi — "
                    "đừng skip: bộ test canh đường xuất")
    src = core.imread(str(p))
    h, w = src.shape[:2]
    k = 900 / max(h, w)
    bgr = core.to_float(cv2.resize(src, (round(w * k), round(h * k)),
                                   interpolation=cv2.INTER_AREA))
    return np.ascontiguousarray(bgr)


def _p_nang() -> ColorParams:
    """Kéo mạnh MỌI thanh đã port — đi qua đủ nhánh: brilliance dương + chroma, Lab, vibrance."""
    return ColorParams(temperature=-20, tint=10, exposure=-0.5, contrast=40, highlights=-60,
                       shadows=55, whites=20, blacks=-25, clarity=30, texture=25,
                       vibrance=40, saturation=-10, brilliance=70)


def _p_am() -> ColorParams:
    """Chiều ÂM: brilliance −45 đi nhánh `_BRIL_NEG`, texture=0 đi nhánh chỉ-clarity — đúng bộ
    S3, hai nhánh dễ quên nhất."""
    return ColorParams(temperature=25, tint=-12, exposure=0.35, contrast=-25, highlights=15,
                       shadows=-20, whites=-10, blacks=12, clarity=-15, texture=0.0,
                       vibrance=-20, saturation=8, brilliance=-45)


def _don_memo():
    """Ô memo màu về TRINH — các test này nói về khoá ô nhớ nên không được thừa hưởng gì."""
    color._MEMO = color._DoanMemo()


@pytest.fixture()
def co_tat(monkeypatch):
    monkeypatch.delenv("RETOUCH_GPU", raising=False)
    _don_memo()
    yield
    _don_memo()


@pytest.fixture()
def co_bat(monkeypatch):
    monkeypatch.setenv("RETOUCH_GPU", "1")
    _don_memo()
    yield
    _don_memo()


T = tuning.EngineTuning()


def _lech(a: np.ndarray, b: np.ndarray) -> tuple[float, float, int]:
    d = float((np.abs(a.astype(np.float64) - b.astype(np.float64)) * 255.0).max())
    ua = np.clip(a * 255.0 + 0.5, 0, 255).astype(np.int16)
    ub = np.clip(b * 255.0 + 0.5, 0, 255).astype(np.int16)
    du = np.abs(ua - ub)
    return d, float((du >= 1).mean() * 100.0), int(du.max())


def vuot_le(cpu: np.ndarray, gpu: np.ndarray) -> str:
    """Phán lệch GPU↔CPU theo lề ở đầu file — MỘT nguồn cho file này và `test_gpu_khai.py`. "" = trong lề."""
    mx, pct, du = _lech(cpu, gpu)
    vuot = float((np.abs(cpu - gpu).max(axis=-1) * 255.0 > LE_MAX_255).mean() * 100.0)
    if vuot > LE_PCT_VUOT or mx > LE_MAX_CUNG or pct > LE_PCT_U8 or du > LE_DU_MAX:
        return (f"lệch max {mx:.3f}/255 · {vuot:.3f} % pixel > {LE_MAX_255}/255 · {pct:.2f} % pixel ≥ 1 mức "
                f"u8 · u8 max {du} (trần {LE_PCT_VUOT} % > {LE_MAX_255} · {LE_MAX_CUNG} · {LE_PCT_U8} % · "
                f"{LE_DU_MAX})")
    return ""


# =================================================================================================
# CỜ TẮT — TRÙNG BIT TUYỆT ĐỐI (mặc định của bản giao)
# =================================================================================================

@pytest.mark.parametrize("lam_p", [_p_nang, _p_am])
def test_co_tat_thi_trung_bit(co_tat, anh, lam_p):
    """`== 0.0` chứ không `< 1e-9`: cùng một mã NumPy chạy hai lần — khác 0 nghĩa là đường GPU
    đã lọt qua cổng, đúng thứ test này canh. Dọn memo giữa hai lượt để không so bản sao memo
    với chính nó."""
    p = lam_p()
    a = color.apply(anh, p, T, gpu=False)
    _don_memo()
    b = color.apply(anh, p, T, gpu=True)
    assert float(np.abs(a - b).max()) == 0.0
    assert color.GPU_LAST["used"] is False


# =================================================================================================
# CỜ BẬT — GPU CHẠY THẬT, LỆCH TRONG MỐC HỒ SƠ
# =================================================================================================

@can_gpu
@pytest.mark.parametrize("lam_p", [_p_nang, _p_am])
def test_co_bat_lech_trong_moc_spike(co_bat, anh, lam_p):
    p = lam_p()
    cpu = color.apply(anh, p, T, gpu=False)
    _don_memo()
    gpu = color.apply(anh, p, T, gpu=True)
    assert color.GPU_LAST["used"] is True, color.GPU_LAST
    assert not (v := vuot_le(cpu, gpu)), v
    # KHÔNG được trùng bit — trùng nghĩa là GPU không thật sự chạy và mọi con số trên là suông.
    assert _lech(cpu, gpu)[0] > 0.0, "GPU trùng từng bit NumPy — đáng ngờ, kiểm lại cổng"
    assert gpu.dtype == np.float32 and gpu.flags.owndata


@can_gpu
@pytest.mark.parametrize("lam_p", [_p_nang, _p_am])
def test_doi_chung_loi_tham_so_nho_phai_do(co_bat, anh, lam_p):
    """Đối chứng âm của lề: đường GPU nhận contrast +2 (lỗi tham số nhỏ nhất lề bắt được trên CẢ HAI bộ —
    đo 26/09, docstring đầu file) ⇒ `vuot_le` PHẢI đỏ. Lề nới tới mức nuốt lỗi này là lề vô nghĩa."""
    p = lam_p()
    cpu = color.apply(anh, p, T, gpu=False)
    _don_memo()
    gpu = color.apply(anh, dataclasses.replace(p, contrast=p.contrast + 2), T, gpu=True)
    assert color.GPU_LAST["used"] is True, color.GPU_LAST
    assert vuot_le(cpu, gpu), "lề MÙ với lỗi contrast +2 trên đường GPU"


@can_gpu
def test_memo_trung_theo_nhan_khi_chi_keo_preview(co_bat, anh):
    """Chuỗi kéo thuần preview: khung sau cùng params phải TRÚNG memo (không tính lại GPU) —
    memo màu vẫn cứu đúng ca nó hứa khi có nhãn trong khoá."""
    p = _p_nang()
    a = color.apply(anh, p, T, gpu=True)
    assert color.GPU_LAST["used"] is True
    b = color.apply(anh, p, T, gpu=True)
    assert color.GPU_LAST == {"used": False, "reason": "memo-trung"}, color.GPU_LAST
    assert float(np.abs(a - b).max()) == 0.0


# =================================================================================================
# ĐIỀU KIỆN RIÊNG ĐÍCH 2 — chỗ KHÔNG port thì cửa phải ĐÓNG, và đóng TRÙNG BIT
# =================================================================================================

@can_gpu
def test_dehaze_khac_khong_roi_ve_cpu(co_bat, anh):
    p = ColorParams(temperature=10, dehaze=30)
    cpu = color.apply(anh, p, T, gpu=False)
    _don_memo()
    ra = color.apply(anh, p, T, gpu=True)
    assert float(np.abs(cpu - ra).max()) == 0.0
    assert color.GPU_LAST == {"used": False, "reason": "dk:dehaze-chua-port"}, color.GPU_LAST


@can_gpu
def test_calibration_roi_ve_cpu(co_bat, anh):
    cal = CalibrationParams(shadow_tint=10.0)
    p = ColorParams(temperature=10)
    cpu = color.apply(anh, p, T, calibration=cal, gpu=False)
    _don_memo()
    ra = color.apply(anh, p, T, calibration=cal, gpu=True)
    assert float(np.abs(cpu - ra).max()) == 0.0
    assert color.GPU_LAST == {"used": False, "reason": "dk:calibration-chua-port"}, color.GPU_LAST


def test_mlx_vang_mat_thi_ve_cpu(co_bat, anh, monkeypatch):
    """Máy Windows/Intel + macOS < 15: chặn chính `import mlx` — phải LẶNG LẼ về CPU trùng bit,
    không ném (cùng ca với test_gpu_mls.py, nhưng đi qua cổng của color)."""
    that = builtins.__import__

    def _chan(name, *a, **k):
        if name == "mlx" or name.startswith("mlx."):
            raise ImportError("giả lập máy không có mlx")
        return that(name, *a, **k)

    monkeypatch.setattr(builtins, "__import__", _chan)
    monkeypatch.setattr(reshape, "_MLX", None)
    p = _p_nang()
    cpu = color.apply(anh, p, T, gpu=False)
    _don_memo()
    ra = color.apply(anh, p, T, gpu=True)          # KHÔNG được ném
    assert float(np.abs(cpu - ra).max()) == 0.0
    assert color.GPU_LAST["used"] is False


@can_gpu
def test_gpu_no_giua_chung_thi_ve_cpu(co_bat, anh, monkeypatch):
    """Metal nổ giữa lượt: vẫn ra ảnh CPU trùng bit, memo phải giữ mục mang nhãn CPU (khoá tả
    đúng mảng đang giữ, không phải dự định ban đầu)."""
    def _no(*a, **k):
        raise RuntimeError("giả lập Metal nổ giữa chừng")

    monkeypatch.setattr(color_gpu, "doan_camera_raw", _no)
    p = _p_nang()
    cpu = color.apply(anh, p, T, gpu=False)
    _don_memo()
    ra = color.apply(anh, p, T, gpu=True)
    assert float(np.abs(cpu - ra).max()) == 0.0
    assert color.GPU_LAST["reason"].startswith("loi:"), color.GPU_LAST
    assert color._MEMO.key is not None and color._MEMO.key[-1] is False, \
        "out CPU đội nhãn GPU nằm chờ trong memo"


# =================================================================================================
# BẪY MEMO — TEST QUAN TRỌNG NHẤT CỦA FILE: xuất sau xem-trước-GPU cùng nguồn cùng khổ
# =================================================================================================

@can_gpu
def test_duong_xuat_khong_nhat_lai_out_gpu_tu_memo(co_bat, anh):
    """
    Tái hiện đúng cái bẫy ảnh-nguồn-nhỏ: khổ xem trước BẰNG khổ xuất, memo màu khoá theo nội
    dung nguồn + params — KHÔNG theo khổ. Ba lời khẳng định:
      1. lượt xuất (gpu=False) chạy NGAY SAU lượt xem trước GPU, cùng nguồn cùng params, phải
         trùng TỪNG BIT với chuẩn CPU cờ-tắt;
      2. nhãn trong khoá memo lật đúng: True sau preview, False sau export;
      3. lượt xuất đó KHÔNG phải memo-trung (nó phải TÍNH lại trên CPU, vì mục đang giữ mang
         nhãn GPU).
    """
    p = _p_nang()
    chuan = color.apply(anh, p, T, gpu=False)          # chuẩn CPU (cờ đang bật nhưng gpu=False)
    _don_memo()

    duyet = color.apply(anh, p, T, gpu=True)
    assert color.GPU_LAST["used"] is True
    assert color._MEMO.key is not None and color._MEMO.key[-1] is True
    assert float(np.abs(duyet - chuan).max()) > 0.0     # GPU thật sự đã chạy

    xuat = color.apply(anh, p, T, gpu=False)
    assert color.GPU_LAST == {"used": False, "reason": "cong-dong"}, \
        f"lượt xuất phải TÍNH CPU, không memo-trung/không GPU: {color.GPU_LAST}"
    assert color._MEMO.key[-1] is False
    assert float(np.abs(xuat - chuan).max()) == 0.0, \
        "ảnh XUẤT nhặt lại out GPU từ memo của lượt xem trước"


# =================================================================================================
# DÂY PIPELINE — `quality` là cái mở cổng ④, và chỉ "fast" mới mở
# =================================================================================================

@pytest.mark.parametrize("quality,mong", [("fast", True), ("exact", False), ("draft", False)])
def test_pipeline_truyen_gpu_theo_quality(co_tat, anh, monkeypatch, quality, mong):
    """`== "fast"` là danh sách CHO PHÉP — một `quality` lạ phải rơi về CPU. Bọc `color.apply`
    để đọc đúng cờ được truyền; cờ môi trường TẮT nên không có gì thật sự chạy GPU ở đây —
    test này canh DÂY, không canh cổng."""
    ghi: list[bool] = []
    that = color.apply

    def _bao(*a, **k):
        ghi.append(bool(k.get("gpu", False)))
        return that(*a, **k)

    monkeypatch.setattr(color, "apply", _bao)
    p = RetouchParams()
    p.color.temperature = 12.0
    pipeline.apply(anh, p, T, quality=quality, faces=[], detect_subject=False)
    assert ghi == [mong], f"quality={quality!r}: color.apply nhận gpu={ghi}"


# =================================================================================================
# ĐUA LUỒNG HAI ĐÍCH TRÊN METAL — canh SẬP TIẾN TRÌNH, chạy tách tiến trình con
# =================================================================================================

def test_hai_luong_dich1_dich2_khong_sap_tien_trinh():
    """
    Mở rộng `test_hai_luong_giai_gpu_khong_sap_tien_trinh` cho Đích 2: một luồng kéo ĐOẠN
    CAMERA RAW (có cú hop CPU giữa chuỗi — điểm chen ngang nguy hiểm nhất), một luồng giải
    MLS — đúng hình dạng server thật (hai phiên = hai luồng, giữa chúng không có khoá phiên).
    Sống được CHỈ vì hai đích dùng CHUNG `reshape._GPU_LOCK`; tách thành hai khoá là hai
    luồng vẫn cùng vào Metal và tiến trình chết không stack trace.

    Chạy trong TIẾN TRÌNH CON vì lỗi này không ném ngoại lệ — nó giết interpreter; mã thoát
    khác 0 chính là lời khai.
    """
    import subprocess
    import sys as _sys
    import textwrap

    ma = textwrap.dedent(f"""
        import sys, threading
        import numpy as np
        sys.path.insert(0, {str(ROOT)!r})
        from retouch import color, reshape
        from retouch.params import ColorParams
        from retouch.tuning import EngineTuning
        if not reshape.gpu_dang_dung(True):
            sys.exit(77)                      # máy không có GPU/mlx — người gọi sẽ bỏ qua
        t = EngineTuning()
        rng = np.random.default_rng(3)
        img = np.ascontiguousarray(rng.random((960, 640, 3), dtype=np.float32))

        def keo_mau():
            for i in range(10):
                # params ĐỔI mỗi khung để memo tầng 2 trượt — mỗi vòng là một lượt GPU thật,
                # đi qua cả điểm hybrid _bril_nen (brilliance bật).
                p = ColorParams(temperature=6.0 + i, brilliance=40, clarity=20,
                                texture=15, highlights=-30, shadows=25, vibrance=30)
                color.apply(img, p, t, gpu=True)

        n, m = 88, 36864
        src = rng.random((n, 2), np.float32) * 1000
        dst = src + rng.normal(0, 5, (n, 2)).astype(np.float32)
        grid = rng.random((m, 2), np.float32) * 1000
        mass = np.ones(n, np.float32)

        def keo_mat():
            for _ in range(12):
                reshape.mls_rigid(src, dst, grid, 1.0, mass=mass, gpu=True)

        luong = [threading.Thread(target=keo_mau), threading.Thread(target=keo_mat)]
        [x.start() for x in luong]
        [x.join() for x in luong]
        ok = reshape.GPU_LAST.get("used") and color.GPU_LAST.get("used")
        sys.exit(0 if ok else 78)
    """)
    r = subprocess.run([_sys.executable, "-c", ma], capture_output=True, text=True,
                       env={**os.environ, "RETOUCH_GPU": "1"}, timeout=300)
    if r.returncode == 77:
        pytest.skip("máy này không chạy được đường GPU (không mlx / không arm64)")
    assert r.returncode != 78, "một trong hai đích không hề chạy GPU — test tự lừa mình"
    assert r.returncode == 0, (
        f"tiến trình chết mã {r.returncode} — hai đích không còn dùng chung `_GPU_LOCK` "
        f"hoặc khoá không bao đủ chuỗi.\nstderr: {r.stderr[-800:]}")


# ── CHẠY THẲNG BẰNG `python tests/test_gpu_camera_raw.py` ─────────────────────────────────────────
# VÌ SAO PHẢI CÓ KHỐI NÀY: `tests/run_all.py` gom cả bộ bằng cách chạy `python <file>` và chỉ tin
# vào exit code. File này viết theo lối pytest (fixture + parametrize, không có hàm `main()`), nên
# chạy thẳng thì Python chỉ ĐỊNH NGHĨA 10 hàm test rồi thoát 0: không một assert nào chạy, và
# run_all báo XANH kể cả khi đường GPU thôi rơi về CPU lúc mlx vắng mặt — máy user không có mlx sẽ
# nổ.
# Một phép thử không thể trượt còn tệ hơn không có phép thử — nó nói dối. Lưới canh
# `retouch/color_gpu.py` (GPU Đích 2).
# Uỷ nhiệm cho `pytest.main` thay vì chép tay một runner: chép tay là phải tự diễn giải fixture và
# parametrize, tức nuôi một bộ chạy thứ hai lệch dần khỏi bộ thật.
if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
