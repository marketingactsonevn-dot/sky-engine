#!/usr/bin/env python3
"""
BÓNG MA CỦA LỚP 6 «vá viền» — ghim bản vá 26/08/2026 để không ai gỡ mất mà không biết.

CHUYỆN ĐÃ XẢY RA. Lớp 6 ghép ảnh theo công thức  ra = warp·α_w + nền_TĨNH·(1−α_w), mà «nền tĩnh»
là khung GỐC CHƯA WARP (ngoài dải vá) hoặc tấm Telea vá ở dải viền. Cả hai đều CÒN CHỦ THỂ nằm ở
chỗ cũ. Nên ở mọi pixel alpha chủ thể không phủ kín, khối này kéo ảnh gốc về đè lên ảnh đã bóp:
nửa tai đi theo mặt, nửa tai bị dán về chỗ cũ ⇒ HAI CÁI TAI CHỒNG NHAU. Chẩn đoán ấy đã nằm sẵn
trong chú thích `reshape.py` từ 04/08 và cờ `VIEN_LOP6_BAT` từng bị TẮT THỬ đúng vì nó — nhưng
cuộc thử đó không ai ghi phán quyết, cờ bị quên ở False 20 ngày, rồi 25/08 bật lại theo lệnh Đại
ca 24/08 («CHẤP NHẬN, BẬT NGAY» — lệnh trả lời cho một CÁI GIÁ KHÁC: mức lệch preview↔export, xem
`test_vien_lop6_nguong.py`). Bản 2.3 vì thế ship kèm bóng ma. Đo 26/08: 10/10 ảnh corpus đều dính,
từ mức Face Size −30 (mức dùng thật), mọi thanh THU NHỎ chứ không riêng Face Size, bất biến khổ.

BẢN VÁ: `_vien_tin_cay` — chỉ tiêm «nền tĩnh» ở nơi tin được rằng nó LÀ nền (alpha gốc thấp),
cấm tiêm ở nơi khung gốc là CHỦ THỂ. Đo 12 ảnh × 3 bộ tham số: bóng ma p99 17,14 → 0,00 ở CẢ 36
ca, còn công dụng ở vùng nền lệch 0,0000 tuyệt đối so với bản cũ — không phải đánh đổi.

FILE NÀY GHIM BA ĐIỀU, và mỗi điều đều có cách trượt thật:
  (1) Ở vùng CHỦ THỂ, bản vá phải sạch bóng ma — |vá − TẮT| p99 ≤ NGUONG_MA.
  (2) Ở vùng NỀN, bản vá phải GIỮ NGUYÊN công dụng — |vá − cũ| p99 ≤ NGUONG_LOI (đo được 0,0000;
      ngưỡng để hở một chút cho khác biệt nền tảng, KHÔNG phải để hở cho thoái hoá).
  (3) Đường lùi: cờ `VIEN_LOP6_BAT = False` phải TRÙNG BIT dù chống-ma bật hay tắt.
The NEGATIVE CONTROL runs itself: turn `VIEN_LOP6_CHONG_MA` off and assert check (1) goes RED — a
test that cannot fail is worse than no test (§P-10 of `docs/BAY-CHUNG.md`).

Chạy:  engine/.venv/bin/python engine/tests/test_vien_lop6_bong_ma.py   (~1 phút, 1 ảnh 2 khổ)
"""
from __future__ import annotations

import dataclasses
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import core, landmarks, masks, protect, reshape, tuning  # noqa: E402
from retouch.reshape import ReshapeParams  # noqa: E402

#: Ảnh tái hiện được bệnh.
ANH = ROOT.parent / "Demo" / "Ảnh Raw demo" / "demo_train_36.JPG"
CANH_DAI = 1600          # khổ preview thật của app
FACE_SIZE = -100.0       # mức tái hiện; bệnh còn hiện từ −30

#: Trên ngưỡng này coi là CHỦ THỂ (nơi cấm tiêm) / dưới ngưỡng kia là NỀN (nơi lớp 6 phải làm việc).
A_CHU_THE, A_NEN = 0.60, 0.15
#: Bóng ma còn lại cho phép. Đo được 0,00 — để 2,0/255 làm khe thở cho khác biệt nền tảng.
#: Bản CHƯA vá cho 121,41 nên khe này không thể nuốt mất một cuộc thoái hoá thật.
NGUONG_MA = 2.0
#: Công dụng ở vùng nền được phép lệch bao nhiêu so với bản cũ. Đo được 0,0000.
NGUONG_LOI = 0.5

FAILS: list[str] = []


def _check(ten: str, dat: bool, ghi: str = "") -> None:
    print(f"  {'✓' if dat else '✗'} {ten}" + (f" — {ghi}" if ghi else ""))
    if not dat:
        FAILS.append(ten)


def _warp(img, face, t, p, *, lop6: bool, chong_ma: bool):
    """Một lượt warp sạch — xoá mọi memo để hai nhánh không mượn nhau kết quả."""
    reshape.VIEN_LOP6_BAT = lop6
    reshape.VIEN_LOP6_CHONG_MA = chong_ma
    mc = masks.MaskCache(img, face, t)
    reshape._DISP_MEMO.clear()
    reshape._GROUP_GRID_MEMO.clear()
    for ten in ("_TAIL_MEMO", "_FADE_MEMO", "_GROUP_ONE_MEMO"):
        kho = getattr(reshape, ten, None)
        if kho is not None:
            kho.clear()
    protect.reset()
    return reshape.warp(img, face, p, t, mc)


def _p99(d: np.ndarray, m: np.ndarray) -> float:
    """p99 của |lệch| trong mặt nạ, thang 255. Mặt nạ rỗng ⇒ NaN (người gọi phán ĐỎ)."""
    if not m.any():
        return float("nan")
    return float(np.percentile(d[m], 99) * 255.0)


def main() -> int:
    bat_dau = reshape.VIEN_LOP6_BAT, reshape.VIEN_LOP6_CHONG_MA
    try:
        if not ANH.exists():
            _check("có ảnh tái hiện của hồ sơ §3.3", False, str(ANH))
            print(f"HỎNG {len(FAILS)} phép: " + " · ".join(FAILS))
            return 1

        src = cv2.imread(str(ANH))
        h, w = src.shape[:2]
        s = CANH_DAI / max(h, w)
        img = core.to_float(cv2.resize(src, (round(w * s), round(h * s)),
                                       interpolation=cv2.INTER_AREA))
        t = tuning.EngineTuning()
        face = landmarks.detect(img, oval_points=int(t.oval_points))[0]
        p = dataclasses.replace(ReshapeParams(), face_size=FACE_SIZE)

        a = reshape._vien_alpha(masks.MaskCache(img, face, t), img.shape[:2])
        if a is None:
            _check("dò được alpha chủ thể", False, "segment trả None")
            print(f"HỎNG {len(FAILS)} phép: " + " · ".join(FAILS))
            return 1
        m_ct, m_nen = a > A_CHU_THE, a < A_NEN
        # Mẫu số 0 là bẫy: thước teo lặng lẽ tệ hơn thước đỏ.
        _check("có đủ vùng chủ thể và vùng nền để đo", m_ct.any() and m_nen.any(),
               f"chủ thể {int(m_ct.sum())} px · nền {int(m_nen.sum())} px")

        tat = _warp(img, face, t, p, lop6=False, chong_ma=True)
        cu = _warp(img, face, t, p, lop6=True, chong_ma=False)
        va = _warp(img, face, t, p, lop6=True, chong_ma=True)

        d_va, d_cu = np.abs(va - tat).mean(2), np.abs(cu - tat).mean(2)
        ma_va, ma_cu = _p99(d_va, m_ct), _p99(d_cu, m_ct)

        # (1) sạch bóng ma ở vùng chủ thể
        _check(f"(1) vùng chủ thể sạch bóng ma — p99 {ma_va:.2f} ≤ {NGUONG_MA}/255",
               ma_va <= NGUONG_MA, f"bản chưa vá cho {ma_cu:.2f}/255")

        # (2) công dụng ở vùng nền không suy suyển
        loi = _p99(np.abs(va - cu).mean(2), m_nen)
        _check(f"(2) vùng nền giữ nguyên công dụng — |vá−cũ| p99 {loi:.4f} ≤ {NGUONG_LOI}/255",
               loi <= NGUONG_LOI,
               f"lớp 6 vẫn đang làm việc ở đó: |vá−TẮT| p99 {_p99(d_va, m_nen):.2f}/255")

        # (3) đường lùi trùng bit
        lui_a = _warp(img, face, t, p, lop6=False, chong_ma=True)
        lui_b = _warp(img, face, t, p, lop6=False, chong_ma=False)
        _check("(3) cờ lớp 6 TẮT ⇒ chống-ma không đổi một bit",
               np.array_equal(lui_a, lui_b), f"lệch max {np.abs(lui_a - lui_b).max():.10f}")

        # ĐỐI CHỨNG ÂM — phép (1) phải ĐỎ khi gỡ bản vá.
        _check("đối chứng âm: gỡ chống-ma thì phép (1) ĐỎ",
               not (ma_cu <= NGUONG_MA),
               f"bản chưa vá p99 {ma_cu:.2f}/255 vượt ngưỡng {NGUONG_MA}")
    finally:
        reshape.VIEN_LOP6_BAT, reshape.VIEN_LOP6_CHONG_MA = bat_dau

    print("ĐẠT HẾT" if not FAILS else f"HỎNG {len(FAILS)} phép: " + " · ".join(FAILS))
    return 0 if not FAILS else 1


if __name__ == "__main__":
    raise SystemExit(main())
