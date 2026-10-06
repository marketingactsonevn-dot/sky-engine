"""
Ô MẪU LUT DỰNG TRÊN MẶT KHÁCH (RT-10, 22/08) — `retouch/lutthumbs.py` + `POST /lut/thumbs`.

Tám phép thử, mỗi phép canh một chỗ ĐÃ hỏng hoặc CÓ THỂ hỏng im lặng:

  1. `apply_cube_patch` TRÙNG BIT với `apply_cube`. Đây là phép thử quan trọng nhất của file:
     hàm mới tồn tại chỉ để tránh ô memo, nên nếu nó cho ra một màu KHÁC thì cả tính năng trở
     thành lời nói dối — người dựng chọn theo ô mẫu rồi nhận một ảnh khác.
  2. `apply_cube_patch` KHÔNG chạm ô memo. Chính là lý do hàm ấy ra đời; đo bằng danh tính của
     mảng memo trước/sau.
  3. Cờ «có mặt» nằm trong khoá đệm. Bản đầu thiếu nó và đã đo được HIT giả: lô sau trúng mảnh
     cắt-giữa của lô trước và đóng đinh nó cho cả phiên.
  4. `faceKnown` phân biệt «chưa dò» với «không có mặt» — hai ca mà một cờ boolean sẽ nuốt.
  5. File `.cube` thiếu đi vào `missing`, lô vẫn trả những ô dựng được.
  6. Trần lô `BATCH_MAX` cắt êm, không ném.
  7. `drop()` nhả sạch và sổ RAM về 0 (§K6: đếm được thì mới nói được).
  8. `pipeline.cache_stats()` (ruột của GET /cache) khai đủ bốn khoá lutThumb* và khớp `ram()`
     — lời hứa trong docstring của `ram()` phải là mã chạy thật, không phải một câu đứng suông.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import grading, lutthumbs        # noqa: E402

LUTS = ROOT.parent / "vendor" / "luts"
DEMO = ROOT.parent / "Demo" / "Ảnh Raw demo"


def _mot_cube() -> grading.Cube:
    for p in sorted(LUTS.rglob("*.cube")):
        cube = grading.load_cube(p)
        if cube is not None:
            return cube
    pytest.skip(f"không có file .cube nào đọc được trong {LUTS}")


def _mot_anh() -> Path:
    for p in sorted(DEMO.glob("*.JPG")):
        return p
    pytest.skip(f"không có ảnh demo trong {DEMO}")


def _ids(n: int) -> list[str]:
    out = [str(p.relative_to(LUTS))[:-len(".cube")] for p in sorted(LUTS.rglob("*.cube"))]
    if len(out) < n:
        pytest.skip(f"kho LUT chỉ có {len(out)} file, cần {n}")
    return out[:n]


@pytest.mark.parametrize("amount", [0.0, 37.5, 70.0, 100.0])
def test_patch_trung_bit_voi_apply_cube(amount: float) -> None:
    """Hàm mảnh và hàm chính phải cho ra CÙNG TỪNG BIT — nếu không, ô mẫu nói dối."""
    cube = _mot_cube()
    rng = np.random.default_rng(20260822)
    patch = rng.random((192, 192, 3), dtype=np.float32)

    a = grading.apply_cube(patch.copy(), cube, amount)
    b = grading.apply_cube_patch(patch.copy(), cube, amount)
    assert a.dtype == b.dtype == np.float32
    assert np.array_equal(a, b), f"lệch tại amount={amount}: tối đa {np.abs(a - b).max()}"


def test_patch_khong_dung_vao_o_memo() -> None:
    """
    Ô memo `_CUBE_MEMO` phải NGUYÊN VẸN sau khi chạy một lô mảnh.

    Đây là toàn bộ lý do `apply_cube_patch` tồn tại (§K2 «memo K=1 toàn-tiến-trình»). Đo bằng
    DANH TÍNH của mảng memo chứ không bằng thời gian: thời gian trên máy CI là một con số dao
    động, còn `is` thì không.
    """
    cube = _mot_cube()
    rng = np.random.default_rng(7)
    big = rng.random((320, 480, 3), dtype=np.float32)

    grading.apply_cube(big, cube, 50.0)                 # nạp memo
    da_nho = grading._CUBE_MEMO.full
    assert da_nho is not None, "phép thử hỏng: memo không nhận ảnh 320×480"

    small = rng.random((192, 192, 3), dtype=np.float32)
    for _ in range(24):
        grading.apply_cube_patch(small, cube, 70.0)

    assert grading._CUBE_MEMO.full is da_nho, "24 mảnh đã đẩy ô memo của khung nét ra ngoài"


def test_co_mat_nam_trong_khoa_dem() -> None:
    """
    Lô dựng lúc sổ mặt còn RỖNG không được trúng lại khi sổ đã có mặt.

    Bản đầu thiếu cờ này trong khoá và đã đo sống: lô 2 trả về trong 7 ms với `face=false` dù
    `/preview` đã chạy xong giữa hai lô — một bảng chọn 311 ô cắt-giữa đóng đinh cho cả phiên.
    """
    from retouch import pipeline

    img = _mot_anh()
    ids = _ids(3)
    lutthumbs.drop()
    pipeline.invalidate_faces(img)

    lanh = lutthumbs.thumbs(img, ids, size=48, amount=70, lut_root=LUTS)
    assert lanh["face"] is False and lanh["faceKnown"] is False

    # Làm ấm sổ dò mặt đúng như `/preview` vẫn làm.
    faces = pipeline.faces_at(img, 1600, pipeline._tuning())
    if not faces:
        pytest.skip(f"{img.name} không có mặt — phép thử này cần một ảnh có mặt")

    am = lutthumbs.thumbs(img, ids, size=48, amount=70, lut_root=LUTS)
    assert am["faceKnown"] is True
    assert am["face"] is True, "sổ đã có mặt mà lô sau vẫn trả ô cắt giữa — khoá đệm thiếu cờ"
    assert am["cached"] == 0, "lô sau TRÚNG ô của lô cắt-giữa: đúng cái HIT giả §K1"
    # Và ô ra phải khác thật, không chỉ khác cái cờ.
    assert lanh["thumbs"][ids[0]] != am["thumbs"][ids[0]]


def test_khong_co_mat_thi_faceknown_van_true() -> None:
    """
    Ảnh KHÔNG có mặt: `face=False` nhưng `faceKnown=True` — app phải thôi hỏi lại.

    Gộp hai ca vào một cờ thì app hoặc hỏi lại vô hạn cho ảnh sản phẩm, hoặc không hỏi lại lần
    nào cho ảnh chân dung. Cả hai đều là lỗi im lặng.
    """
    import cv2
    from retouch import pipeline

    tmp = ROOT / "tests" / "fixtures" / "_lutthumb_khong_mat.png"
    tmp.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(tmp), np.full((600, 400, 3), 200, dtype=np.uint8))
    try:
        lutthumbs.drop()
        pipeline.invalidate_faces(tmp)
        pipeline.faces_at(tmp, 1600, pipeline._tuning())      # dò rồi, và không có mặt
        out = lutthumbs.thumbs(tmp, _ids(2), size=48, amount=70, lut_root=LUTS)
        assert out["faceKnown"] is True
        assert out["face"] is False
    finally:
        tmp.unlink(missing_ok=True)


def test_look_hong_khong_giet_ca_lo() -> None:
    """Một `.cube` thiếu là MỘT ô rơi về ảnh demo, không phải một bảng chọn trống."""
    lutthumbs.drop()
    ids = _ids(2)
    out = lutthumbs.thumbs(_mot_anh(), ["khong/co/that", *ids], size=48, amount=70, lut_root=LUTS)
    assert out["missing"] == ["khong/co/that"]
    assert set(out["thumbs"]) == set(ids)
    for blob in out["thumbs"].values():
        assert blob[:4] == b"RIFF" and blob[8:12] == b"WEBP"


def test_tran_lo_cat_em() -> None:
    """Xin quá `BATCH_MAX` thì phần dư bị cắt, KHÔNG ném — người gọi chỉ việc xin tiếp lô sau."""
    lutthumbs.drop()
    ids = _ids(lutthumbs.BATCH_MAX + 5)
    out = lutthumbs.thumbs(_mot_anh(), ids, size=48, amount=70, lut_root=LUTS)
    assert len(out["thumbs"]) == lutthumbs.BATCH_MAX


def test_cache_stats_khai_du_hai_o_lut() -> None:
    """
    `GET /cache` must SEE both LUT caches — the `ram()` docstring claims "/cache reads this
    function" (§K6), but nothing actually called it: `pipeline.cache_stats()` (the route's body)
    had no lutThumb* field, so the declaration and the code disagreed (the drift class in §P-16 of
    `docs/BAY-CHUNG.md`). This test ties the claim to the code: all four keys must be PRESENT
    and LIVE — matching `ram()` after a real batch, non-zero, not a hard-coded number.
    """
    from retouch import pipeline

    lutthumbs.drop()
    out = lutthumbs.thumbs(_mot_anh(), _ids(2), size=48, amount=70, lut_root=LUTS)
    assert len(out["thumbs"]) > 0, "phép thử hỏng: lô không dựng được ô nào, không đo được sổ"
    so = pipeline.cache_stats()
    for k in ("lutThumbPatches", "lutThumbPatchBytes", "lutThumbCount", "lutThumbBytes"):
        assert k in so, f"cache_stats() thiếu {k} — GET /cache vẫn mù hai ô đệm LUT"
    assert so["lutThumbBytes"] == lutthumbs.ram()["lutThumbBytes"] > 0, (
        "lutThumbBytes trong cache_stats không khớp sổ ram() — trường chết")


def test_drop_nha_sach_va_so_ram_ve_khong() -> None:
    """§K6: sổ phải đếm được, và `drop()` phải làm nó về 0 — nếu không thì không ai nói được gì."""
    lutthumbs.drop()
    assert lutthumbs.ram() == {"lutThumbPatches": 0, "lutThumbPatchBytes": 0,
                               "lutThumbCount": 0, "lutThumbBytes": 0}
    out = lutthumbs.thumbs(_mot_anh(), _ids(4), size=48, amount=70, lut_root=LUTS)
    so = lutthumbs.ram()
    assert so["lutThumbCount"] == len(out["thumbs"]) > 0
    assert so["lutThumbBytes"] == sum(len(v) for v in out["thumbs"].values())
    assert so["lutThumbPatches"] == 1
    lutthumbs.drop()
    assert lutthumbs.ram()["lutThumbBytes"] == 0


# ── CHẠY THẲNG BẰNG `python tests/test_lut_thumbs.py` ─────────────────────────────────────────────
# VÌ SAO PHẢI CÓ KHỐI NÀY: `tests/run_all.py` gom cả bộ bằng cách chạy `python <file>` và chỉ tin
# vào exit code. File này viết theo lối pytest (fixture + parametrize, không có hàm `main()`), nên
# chạy thẳng thì Python chỉ ĐỊNH NGHĨA 7 hàm test rồi thoát 0: không một assert nào chạy, và
# run_all báo XANH kể cả khi thumbnail LUT lệch bit khỏi `apply_cube` hoặc sổ RAM không về 0 sau
# `drop()`.
# Một phép thử không thể trượt còn tệ hơn không có phép thử — nó nói dối. Lưới canh
# `retouch/lutthumbs.py`.
# Uỷ nhiệm cho `pytest.main` thay vì chép tay một runner: chép tay là phải tự diễn giải fixture và
# parametrize, tức nuôi một bộ chạy thứ hai lệch dần khỏi bộ thật.
if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
