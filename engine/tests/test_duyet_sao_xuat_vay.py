# -*- coding: utf-8 -*-
"""
CORE-01b (18/09) — «CÁI BẠN ĐANG SOI CHÍNH LÀ CÁI SẼ RA FILE», ĐO BẰNG SỐ.

Đó là lời hứa `_render_full` tự viết trong docstring của mình, và tới 17/09 nó KHÔNG đúng: hai cửa
pixel dò mask trên hai tấm ảnh khác nhau. Đường preview (`Session`) dựng `MaskCache` trên ảnh NGUỒN;
đường xuất không đưa `caches` nên `apply` dựng tại chỗ từ mảnh cắt của khung ĐÃ QUA màu + khử nhiễu
+ phục hồi. Mọi stage ăn mask (skintone · strayhair · blemish · wrinkle · freqsep · nostril · makeup)
vì thế làm việc trên hai bộ mask khác nhau ở hai cửa.

MEASURED (1024 px, LaMa settled, both REAL pixel doors — `Session.render` and `_render_full`):

    photo · recipe                  code           mean |Δ|   max |Δ|   % pixels > 3/255
    BCPP_03062026_L3_8 · _CT below  before fix     0.0508     63.23           0.364
    BCPP_03062026_L3_8 · _CT below  fixed          0.0000      0.00           0.000
    BCPP_03062026_L3_8 · Boss       before fix     0.0284     63.67           0.174
    BCPP_03062026_L3_8 · Boss       fixed          0.0000      0.00           0.000
    demo_train_19      · Boss       before fix     0.0178     42.52           0.125
    demo_train_19      · Boss       fixed          0.0000      0.00           0.000

Tức trước hôm nay bản duyệt và bản xuất lệch nhau trên MỌI ảnh có công thức chân dung, im lặng; nay
hai cửa trùng bit ở cùng khổ. KHÔNG có gate nào từng nhìn con số này — `compare_quality` tính nó
nhưng không cổng nào gọi, nên một lượt sắp xếp lại chuỗi có thể dời pixel bản xuất mà cả bộ gate vẫn
xanh. Đó chính là lỗ hổng hai ca dưới đây bịt.

Ngưỡng đặt ở 0,002 TB / 2,0 max chứ không phải 0: chừa chỗ cho khác biệt hợp lệ giữa `quality="fast"`
và `"exact"` (đường GPU), mà vẫn ĐỎ với biên gấp mười trên mọi số của cây trước.

THỨ TỰ LÀ DỮ LIỆU CÔNG THỨC (19/09): «một nguồn dò» đi CHUNG với trạm vá trước màu, tức chỉ công thức
`pipeline_version ≥ 2` có nó. Công thức kiểm `_CT` dưới MANG BẢN 2 — qua đúng trường mà app gửi, nên
cả hai cửa (`Session.render` và `_render_full`) đọc nó ở cùng một chỗ, không cửa nào có núm riêng.
Công thức bản 1 (thiếu trường) VẪN lệch nhau đúng những con số ở bảng trên — đó là lời hứa «công
thức cũ xuất y như hôm qua» (xem `tests/test_cong_tac_va_mun.py`), không phải một phép thử bị bỏ quên.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pytest

_ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(_ENGINE))

from retouch import masks, pipeline, wrinkle  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402
from retouch.pipeline import Session, _render_full, _tuning, apply  # noqa: E402


_KHO = _ENGINE.parent
_ANH = _KHO / "Demo/Ảnh Raw demo/BCPP_03062026_L3_8.JPG"   # nền trắng + cụm mụn lớn
_KHO_DO = 1024

#: Công thức chân dung đủ chạm mọi stage ăn mask, KÈM một bước màu mạnh — bước màu chính là thứ làm
#: hai nguồn dò lệch nhau, nên không có nó thì phép thử rỗng.
_CT = {
    "pipeline_version": 2,
    "color": {"exposure": 0.35, "temperature": 12, "contrast": 14},
    "blemish": {"blemish_amount": 62, "dark_circles": 81, "nostril_cleanup": 83, "stray_hair": 40},
    "skin": {"skin_amount": 45},
}
#: KHÔNG bật thanh `wrinkle`: trạm LaMa NẾP NHĂN chạy nền và không lắng trong một vòng chờ có hạn
#: (đo 21:13: 12 lượt × 20 s vẫn còn nợ), nên một gate đợi nó là một gate treo. Trạm MỤN thì lắng —
#: và `blemish_amount` 62 đã đủ đưa cả chuỗi mask vào cuộc.


def _bo_qua_neu_thieu_anh() -> None:
    if not _ANH.exists():
        pytest.skip(f"thiếu ảnh kiểm {_ANH}")


def test_duong_xuat_do_mask_tren_anh_NGUON_chu_khong_phai_khung_da_qua_mau():
    """
    Ca RẺ và tất định: bắt chính lời gọi `masks.MaskCache(...)` mà đường xuất dựng tại chỗ, rồi hỏi
    nó nhận mảnh cắt của ảnh NÀO. Không cần ảnh thật, không cần suy luận — nếu ai đó dời bước màu
    lên trước chỗ dựng mask, hoặc dời chỗ dựng mask xuống sau bước màu, ca này đỏ ngay.
    """
    _bo_qua_neu_thieu_anh()
    t = _tuning()
    s = Session(str(_ANH), _KHO_DO)
    if not s.faces:
        pytest.skip("ảnh kiểm không dò ra mặt")
    nguon = pipeline.to_float(s.bgr)        # đúng mảng `_portrait` gọi là `nguon`

    nhan: list = []
    that = masks.MaskCache

    class _Spy(that):                      # type: ignore[misc, valid-type]
        def __init__(self, bgr_in, face, tuning, *a, **k):
            nhan.append(np.asarray(bgr_in, np.float32).copy())
            super().__init__(bgr_in, face, tuning, *a, **k)

    p = RetouchParams.from_dict(_CT)
    masks.MaskCache = _Spy                 # type: ignore[assignment]
    try:
        apply(s.bgr, p, t, quality="exact", faces=s.faces)   # ĐƯỜNG XUẤT: KHÔNG đưa `caches`
    finally:
        masks.MaskCache = that             # type: ignore[assignment]

    assert nhan, "đường xuất không dựng MaskCache nào — phép thử rỗng, xem lại công thức"

    # SO TỪNG BIT VỚI MẢNH CẮT NGUỒN, KHÔNG SO TRUNG BÌNH VỚI MỘT NGƯỠNG.
    #
    # Bản đầu của ca này so `|TB − TB_nguồn| < 0,12` và nó XANH Ở CẢ HAI THỨ TỰ — tức nó không canh
    # được gì. Đo 18/09 trên đúng ảnh + công thức này (`BCPP_03062026_L3_8` @1024): TB nguồn 0,6523
    # · TB sau màu 0,7195, và mảnh cắt mà đường xuất thật sự đưa vào `MaskCache` có TB 0,7183 ở
    # thứ tự cũ — lệch nguồn 0,0659, tức vẫn LỌT ngưỡng 0,12 gấp đôi. Một ca không thể đỏ là một ca
    # không tồn tại.
    #
    # Phép đúng không cần ngưỡng nào: đường xuất dựng mask từ MẢNH CẮT của `nguon`, nên nó phải
    # TRÙNG TỪNG BIT với mảnh cắt ấy. Cùng lượt đo trên: thứ tự mới trùng bit (True), thứ tự cũ
    # không (False, mà trùng bit với mảnh cắt SAU MÀU) — phép so tách được hai giả thuyết bằng một
    # dấu bằng, không bằng một con số chọn tay.
    sau_mau = pipeline.color.apply(nguon, p.color, t, levels=p.levels, curve=p.curve, hsl=p.hsl,
                                   selective=p.selective, grade=p.grading,
                                   calibration=p.calibration, gpu=False, moi_duong=False)
    for i, m in enumerate(nhan):
        cat_nguon = cat_sau = None
        for f in s.faces:
            box = pipeline._crop_for(nguon.shape[:2], f, t, p)
            sn, _ = pipeline._crop(nguon, f, box)
            if sn.shape == m.shape:
                ss, _ = pipeline._crop(sau_mau, f, box)
                cat_nguon, cat_sau = sn, ss
                break
        assert cat_nguon is not None, (
            f"MaskCache #{i} có khổ {m.shape} không khớp mảnh cắt của khuôn mặt nào — hộp cắt đã "
            "đổi, xem `_crop_for`")
        # ĐỐI CHỨNG DƯƠNG: hai giả thuyết phải PHÂN BIỆT ĐƯỢC trên ảnh này, nếu không cả ca vô nghĩa.
        assert not np.array_equal(cat_nguon, cat_sau), (
            "mảnh cắt trước và sau bước màu TRÙNG NHAU — công thức kiểm không đổi pixel vùng mặt, "
            "ca này không phân biệt được hai nguồn dò")
        assert np.array_equal(m, cat_nguon), (
            f"MaskCache #{i} KHÔNG trùng bit với mảnh cắt ảnh NGUỒN"
            f"{' — nó trùng bit với mảnh cắt SAU MÀU' if np.array_equal(m, cat_sau) else ''}. "
            "Nguồn dò của đường xuất đã rơi lại sau bước màu: bản duyệt và bản xuất vá hai vùng khác nhau."
        )


def test_preview_va_xuat_cung_kho_phai_trung_nhau():
    """
    Ca THẬT: hai cửa pixel, cùng ảnh, cùng công thức, cùng khổ nạp ⇒ phải ra cùng một tấm.

    `Session.render` (preview, `quality="fast"`) trả bản TẠM khi trạm LaMa nền còn nợ, nên phải đợi
    trạm lắng trước khi so — bằng không ta so một bản Telea với một bản LaMa và con số vô nghĩa.
    Đường xuất (`quality="exact"`) chạy LaMa ngay trong luồng nên không phải đợi.
    """
    _bo_qua_neu_thieu_anh()
    t = _tuning()
    p = RetouchParams.from_dict(_CT)

    s = Session(str(_ANH), _KHO_DO)
    if not s.faces:
        pytest.skip("ảnh kiểm không dò ra mặt")
    # ĐỢI TỚI KHI KHUNG ĐỨNG YÊN, không đợi cờ `lama_pending`: cờ ấy là THREAD-LOCAL của chính
    # lượt dựng vừa xong nên nó lên lại ở mỗi lượt, kể cả khi ô LaMa đã đầy (đo 21:13 và 21:20: cờ
    # vẫn true trong khi hai cửa đã trùng bit). Tiêu chí ĐÚNG là hội tụ: hai lượt liên tiếp ra cùng
    # một tấm thì trạm nền không còn gì để thêm. Đợi bằng số-đời chứ không `sleep` + dựng lại —
    # trạm có CỔNG LẶNG 1,5 s nên vòng dựng-lại-mỗi-giây giữ cổng đóng vĩnh viễn.
    a = s.render(p)
    dung_yen = False
    for _ in range(12):
        wrinkle.cho_lama_moc(wrinkle.lama_moc(), 20.0)
        moi = s.render(p)
        dung_yen = bool(np.array_equal(moi, a))
        a = moi
        if dung_yen:
            break
    assert dung_yen, "khung preview chưa đứng yên sau 12 lượt — trạm LaMa nền còn đang đổi pixel"

    b = _render_full(_ANH, p, t, load_size=_KHO_DO).out
    assert a.shape == b.shape, f"hai cửa ra hai khổ: preview {a.shape} · xuất {b.shape}"

    e = np.abs(a - b).max(-1) * 255.0
    tb, mx = float(e.mean()), float(e.max())
    assert tb <= 0.002 and mx <= 2.0, (
        f"bản duyệt và bản xuất lệch nhau: |Δ| TB {tb:.4f} · max {mx:.2f} (trần 0,002 · 2,0). "
        f"Cây 17/09 ở đây là TB 0,0508 · max 63,23 — con số này lớn lên nghĩa là một bước nào đó "
        f"lại đọc hai nguồn khác nhau ở hai cửa."
    )


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
