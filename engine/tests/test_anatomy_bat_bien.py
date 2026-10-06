#!/usr/bin/env python3
"""
BẤT BIẾN CỦA ĐẶC TẢ GIẢI PHẪU (`retouch.anatomy`) — sáu điều kiện của bảng điều khiển Bóp mặt.

    engine/.venv/bin/python -m pytest engine/tests/test_anatomy_bat_bien.py -q

Ba mệnh đề thuần đặc tả (không cần ảnh, ~0,1 s) và ba mệnh đề trên ảnh thật (mọi ảnh demo @1400):
  (c) cân trái/phải ở mức ĐẶC TẢ — mọi cặp `_l`/`_r` cùng số điểm từng vai và cùng `max_disp`;
  (g) TẤT ĐỊNH — bật cùng một tập slider theo mọi thứ tự/lộ trình ra CÙNG mảng chỉ số, vai trò,
      điểm tổng hợp (hoán vị hai điểm điều khiển là MLS lệch chữ số cuối và preview rung);
  (f) TRẦN 149 ĐIỂM — preset xấu nhất và «mọi slider cùng bật 50»;
  (e) BIÊN ĐỘ KHAI = ĐO — kéo hết cỡ dịch trong [max_disp·POSE_AMP_CLAMP[0]·0,92, max_disp·1,08];
  (c′) CÂN ĐIỂM SỐNG — số điểm THỰC SỰ dịch của `_l` và `_r` lệch < 45 % trên mọi ảnh;
  (h) KẸP Ở CỬA TRÙNG KẸP HÌNH HỌC — biên `reshape._KEP` đúng là chỗ `build`/`headpose` ngừng dịch
      (mặt demo đầu tiên — hình học của kẹp không phụ thuộc mặt).

Ngưỡng giữ NGUYÊN như bản tự kiểm cũ trong `anatomy.py` (chưa từng chạy trong gate nào trước
23/09); bảng soi bằng mắt và overlay ở `bench/do_anatomy.py`.
"""
from __future__ import annotations

import random
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

from retouch import core, landmarks, tuning  # noqa: E402
from retouch.anatomy import POSE_AMP_CLAMP, SPEC, WORST_PRESET, control_set, field  # noqa: E402

DEMO = ENGINE.parent / "Demo" / "Ảnh Raw demo"
_MAT: list = []


def _mat_that() -> list:
    """Mặt đầu tiên của MỌI ảnh demo @1400 — cùng khuôn bản tự kiểm cũ."""
    if not _MAT:
        anh = sorted(DEMO.glob("*.JPG"))
        if not anh:
            pytest.skip(f"thiếu ảnh demo ở {DEMO}")
        oval = int(tuning.EngineTuning().oval_points)
        for q in anh:
            bgr = core.imread(str(q))
            hh, ww = bgr.shape[:2]
            k = 1400 / max(hh, ww)
            bgr = cv2.resize(bgr, (int(round(ww * k)), int(round(hh * k))),
                             interpolation=cv2.INTER_AREA)
            if bgr.dtype != np.uint8:
                bgr = np.clip(bgr * 255.0, 0, 255).astype(np.uint8)
            fs = landmarks.detect(bgr, oval)
            if fs:
                _MAT.append(fs[0])
        assert _MAT, "không dò được mặt nào trên ảnh demo"
    return _MAT


def test_can_trai_phai_dac_ta():
    """(c) — mọi cặp `_l`/`_r` có số điểm bằng nhau TUYỆT ĐỐI ở từng vai, và cùng biên độ."""
    lech = []
    for k in SPEC:
        if not k.endswith("_l"):
            continue
        l, r = SPEC[k], SPEC[k[:-2] + "_r"]
        for ten in ("spine", "moving_landmarks", "support_landmarks", "fixed_anchors"):
            if len(getattr(l, ten)) != len(getattr(r, ten)):
                lech.append(f"{k}.{ten}")
        if abs(l.max_disp - r.max_disp) > 1e-12:
            lech.append(f"{k}.max_disp")
    assert not lech, "lệch: " + ", ".join(lech)


def test_tat_dinh():
    """(g) — thứ tự bật slider và lộ trình bật không được đổi mảng điều khiển một phần tử nào."""
    ref = control_set(dict(WORST_PRESET))
    rng = random.Random(20260729)
    for _ in range(3):
        items = list(WORST_PRESET.items())
        rng.shuffle(items)
        got = control_set(dict(items))
        assert (got["idx"], got["role"], got["synth"]) == (ref["idx"], ref["role"], ref["synth"]), \
            "tập điểm PHỤ THUỘC thứ tự bật slider"
    keys = sorted(WORST_PRESET)
    a = {k: WORST_PRESET[k] for k in keys}
    b = {k: WORST_PRESET[k] for k in reversed(keys)}
    assert control_set(a)["idx"] == control_set(b)["idx"], "lộ trình bật khác nhau ra tập điểm khác nhau"


@pytest.mark.parametrize("nhan,preset", [
    ("WORST_PRESET", dict(WORST_PRESET)),
    ("mọi slider 50", {k: 50.0 for k in SPEC}),
])
def test_tran_149_diem(nhan, preset):
    """(f) — trần 149 điểm điều khiển (47,5 ms/khung ở 149 điểm, sát trần 50 ms)."""
    cs = control_set(preset, budget=149)
    assert cs["total"] <= 149, f"{nhan}: {cs['total']} điểm — VƯỢT TRẦN"


def test_bien_do_khai_bang_do():
    """(e) — kéo hết cỡ dịch ĐÚNG bằng `max_disp` đã khai (bên xa nhân thêm `POSE_AMP_CLAMP[0]`)."""
    faces = _mat_that()
    lech = []
    for k in sorted(SPEC):
        sp = SPEC[k]
        if sp.unit != "ipd" or sp.mode == "global":
            continue
        got = max(float(np.linalg.norm(field(f, k, 100.0)[1], axis=1).max()) for f in faces)
        lo = sp.max_disp * POSE_AMP_CLAMP[0] * 0.92
        if not (lo <= got <= sp.max_disp * 1.08):
            lech.append(f"{k} khai {sp.max_disp:.3f} đo {got:.3f}")
    assert not lech, "; ".join(lech)


def test_can_diem_song():
    """(c′) — số điểm THỰC SỰ dịch hai bên lệch < 45 % trên mọi ảnh.

    45 % chứ không 20 %: `jaw` chỉ có 10 điểm `moving` nên một điểm chênh đã là 10 %, và nửa mặt gần
    trải rộng gấp ~3 lần nửa xa — (c) chứng minh 0 % ở mức đặc tả, phép này đo cái sống thật."""
    faces = _mat_that()
    rows = []
    for k in sorted(SPEC):
        if not k.endswith("_l") or SPEC[k].mode == "global":
            continue
        for f in faces:
            n = []
            for key in (k, k[:-2] + "_r"):
                md = field(f, key, 100.0)[1]
                ref = SPEC[key].max_disp if SPEC[key].unit == "ipd" else 0.05
                n.append(int((np.linalg.norm(md, axis=1) > 0.05 * ref).sum()))
            if max(n):
                rows.append((abs(n[0] - n[1]) / max(n) * 100, k[:-2]))
    rows.sort(reverse=True)
    assert rows and rows[0][0] < 45.0, \
        "lệch tệ nhất: " + ", ".join(f"{nm} {d:.0f}%" for d, nm in rows[:3])


def test_kep_cua_trung_kep_hinh_hoc():
    """(h) — dải kẹp ở cửa (`reshape._KEP`, qua `normalize_params`) TRÙNG từng số với kẹp hình học.

    Từ 24/09 `_KEP` phủ mọi trường (§A-8: kẹp phải được BÁO). Điều làm việc ấy không đổi pixel của
    công thức nào là: mọi kẹp hình học (`field`, điểm sinh, nhánh toàn cục của `build`; `headpose`)
    cắt ĐÚNG ở biên của `_KEP`. Hai vế, gọi thẳng hình học với giá trị CHƯA chuẩn hoá:
      · ×1,5 biên ra cùng mảng với biên — kẹp hình học không RỘNG hơn (rộng hơn thì kẹp ở cửa đổi
        ảnh);
      · biên khác ×0,9 biên — không HẸP hơn (hẹp hơn thì lời báo «hiệu lực 100» nói dối: hình học
        đã dừng trước đó).
    Biên 0 của hai thanh một chiều không thử: ở 0 thanh TẮT hẳn, và kẹp ấy nằm trong `_KEP` từ
    trước. Đối chứng dương đo khi dựng: `field` kẹp ±150 ⇒ đỏ «RỘNG hơn» (mọi thanh đi qua `field`);
    `headpose` kẹp yaw ±90 ⇒ đỏ «HẸP hơn» đúng `head_yaw`; `_KEP` 23 tên cũ ⇒ đỏ `KeyError`."""
    from retouch import headpose, reshape
    from retouch.anatomy import build
    from retouch.params import ReshapeParams

    f = _mat_that()[0]
    lech = []

    def ghi(ten, v, ngoai, o_bien, trong):
        if not all(np.array_equal(a, b) for a, b in zip(ngoai, o_bien)):
            lech.append(f"{ten} {1.5 * v:+.0f} ≠ {v:+.0f} (kẹp hình học RỘNG hơn _KEP)")
        if all(np.array_equal(a, b) for a, b in zip(o_bien, trong)):
            lech.append(f"{ten} {v:+.0f} = {0.9 * v:+.0f} (kẹp hình học HẸP hơn _KEP)")

    for k in sorted(SPEC):
        for v in reshape._KEP[k]:
            if v:
                ghi(k, v, *(build(f, ReshapeParams(**{k: v * m})) for m in (1.5, 1.0, 0.9)))
    xy = np.asarray(f.pts, np.float64)
    for i, k in enumerate(reshape.HEADPOSE_KEYS):
        for v in reshape._KEP[k]:
            goc = [[v * m if j == i else 0.0 for j in range(3)] for m in (1.5, 1.0, 0.9)]
            ghi(k, v, *((headpose.displace(f, *g, xy, nghich=True),) for g in goc))
    assert not lech, "; ".join(lech)


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
