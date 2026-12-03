# -*- coding: utf-8 -*-
"""
Rà soát vòng 1 sau 3.4 — vệ sinh engine Retouch (mỗi phép đỏ ở bản trước sửa, xanh sau):
  · `_AM_MAU_DA` không níu khung neo «trước màu» của phiên nét qua `drop_sessions`;
  · tấm chuẩn cổng tóc con khoá theo CHẾ ĐỘ GIẢI MÃ — công thức 7 trên PNG 16-bit: tấm của phiên xem = tấm bản xuất
    đọc lại sau khi sổ bị đẩy/engine khởi động lại;
  · hợp đồng vân A15: dải lỗ chân lông TRONG mặt nạ nếp được ĐO và BÁO (không thêm cổng).
"""
import gc
import sys
import weakref
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from retouch import giai_ma_sau, pipeline, strayhair  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402


def test_am_mau_khong_niu_khung_neo_sau_drop():
    import test_khung_tuong_tac as T

    pipeline.drop_sessions()
    try:
        chay = T._p(6, color__exposure=2.0)
        pipeline.render_preview(T._ANH, pipeline._as_dict(chay), T._NET)
        T._cho_lama(chay)
        pipeline.render_preview(T._ANH, pipeline._as_dict(chay), T._TT, lam_am=True, tuong_tac=T._NET)
        pipeline._AM_MAU_DA.clear()
        pipeline.render_preview(T._ANH, pipeline._as_dict(chay), T._NET, chot=True)
        pipeline._cho_tu_lam_am()
        assert str(T._ANH) in pipeline._AM_MAU_DA, "đối chứng dương: khung cháy phải kích lượt mồi «trước màu»"
        s = pipeline.session_for(T._ANH, T._NET)
        s.unpin()
        khung = weakref.ref(s._omemo.truoc_mau[1])
        del s
        pipeline.drop_sessions()
        gc.collect()
        assert khung() is None, "khung neo «trước màu» còn sống sau drop_sessions (sổ mồi níu nó)"
    finally:
        pipeline.drop_sessions()


def test_tam_cong_toc_khoa_theo_giai_ma(tmp_path, monkeypatch):
    rng = np.random.default_rng(7)
    h, w = 1400, 2000
    nen = np.linspace(0.3, 0.98, w, dtype=np.float32)[None, :, None] * np.ones((h, 1, 3), np.float32)
    anh = np.clip(nen + rng.normal(0, 0.01, (h, w, 3)).astype(np.float32), 0, 1)
    path = tmp_path / "sau16.png"
    cv2.imwrite(str(path), (anh * 65535).astype(np.uint16))
    p = RetouchParams.from_dict({"pipeline_version": 7})
    assert giai_ma_sau.che_do_giai_ma(path, p) == giai_ma_sau.SAU16
    pipeline.invalidate_faces(path)
    try:
        s = pipeline.session_for(path, 1600, giai_ma=giai_ma_sau.SAU16)
        s.unpin()
        xem = s.gate_canvas()                                        # phiên xem mồi tấm bằng khung giải mã sâu
        tam8 = strayhair.gate_gray(pipeline._load(path, strayhair.FRAME_DETECT_PX, true_aspect=True)[0])
        assert not np.array_equal(tam8, xem), "đối chứng dương: tấm 8-bit phải khác tấm giải mã sâu (không thì phép thử rỗng)"
        pipeline._GATE_CANVAS.clear()                                # sổ bị đẩy / engine khởi động lại trước khi xuất
        bat = []
        monkeypatch.setattr(pipeline, "apply", lambda bgr, pp, t, **kw: (bat.append(kw["gate_canvas"]()), bgr)[1])
        pipeline._render_full(path, p, pipeline.DEFAULT)
        assert bat and np.array_equal(bat[0], xem), "bản xuất đọc tấm cổng khác tấm phiên xem đã dùng"
    finally:
        pipeline.invalidate_faces(path)


def test_van_trong_mat_na_nep_duoc_bao_khong_thanh_cong():
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bench"))
    import retouch_contact_sheet as C

    rng = np.random.default_rng(3)
    ipd = 200.0
    anh = np.clip(0.5 + rng.normal(0, 0.05, (400, 400, 3)), 0, 1).astype(np.float32)   # «lỗ chân lông» cao tần
    mat_na = np.zeros((400, 400), np.float32)
    cv2.circle(mat_na, (200, 200), 80, 1.0, -1)
    da = np.ones((400, 400), bool)
    khong = np.zeros((400, 400), bool)
    mo = np.where((mat_na > 0.02)[..., None], cv2.GaussianBlur(anh, (0, 0), 0.02 * ipd), anh)
    goc = C.texture_stage_metrics(anh, anh, anh, mat_na, da, khong, khong, ipd)
    loi = C.texture_stage_metrics(anh, anh, mo, mat_na, da, khong, khong, ipd)
    assert goc["texture_keep_trong_mat_na"] > 0.99, goc                  # đối chứng âm: không đổi ⇒ giữ nguyên
    assert loi["texture_keep_trong_mat_na"] < C.SAN_TEXTURE, loi          # mờ quá tay TRONG mặt nạ ⇒ thấy được
    assert loi["texture_trong_mat_na_px"] == goc["texture_trong_mat_na_px"] > 0
    row = {"id": "x", "default_identity": 0.0, "finite_range": True, "outside_mask": 0.0,
           "protected_leak_p99": 0.0, "resolution_iou_raw": 1.0, "resolution_iou_1px": 1.0,
           **{k: 1.0 for k in ("texture_keep_truoc_nep", "neck_texture_keep_truoc_nep", "texture_keep_ngoai_mat_na",
                               "neck_texture_keep_ngoai_mat_na", "texture_keep_bao_ve")},
           "texture_keep_trong_mat_na": loi["texture_keep_trong_mat_na"]}
    assert C.corpus_gate_failures([row]) == [], "chỉ BÁO — không thêm cổng"
    bien_nhan = C.corpus_gate_failures([{**row, "outside_mask": 1.0}])
    assert bien_nhan and bien_nhan[0]["texture_keep_trong_mat_na"] == loi["texture_keep_trong_mat_na"], \
        "số đo phải hiện trong biên nhận của row đỏ"


if __name__ == "__main__":
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
