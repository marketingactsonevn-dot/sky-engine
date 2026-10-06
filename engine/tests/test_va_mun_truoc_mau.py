# -*- coding: utf-8 -*-
"""
CORE-01 phần 2 (18/09) — VÁ CỤM MỤN LỚN (LaMa) DỜI LÊN TRƯỚC BƯỚC MÀU, và MỘT NGUỒN DÒ ĐỐM cho
cả đường preview lẫn đường xuất.

Hai bệnh của bản 1.9, hai phép thử, mỗi phép có ĐỐI CHỨNG DƯƠNG đi kèm:

  ① A COLOUR COMMIT RE-RUNS LaMa. The LaMa memo hashes the CONTENT of the crop (`blemish._lama_khoa`);
    the large-cluster branch sits AFTER the colour step, so every colour commit changes bytes ⇒ new
    key ⇒ another 512² inference (demo_train_19 @1600: 1 349 ms/frame). The test COUNTS model calls.
    Positive control: changing a PORTRAIT slider (after the patch branch) must still give 0 calls in
    BOTH orders — if the bench sees no difference there, it proves nothing here either.

  ② PREVIEW AND EXPORT DETECT SPOTS ON TWO DIFFERENT IMAGES. Preview passes `caches` built on the
    SOURCE image (`Session`); export passes nothing, so `_portrait` builds its own `MaskCache` from
    the crop of the image AFTER heal+colour+denoise+restore. Same photo, same recipe, two spot sets —
    preview and export silently patch different areas (large-cluster area off by −70 % to +1 394 %
    on 6 real photos). The test compares both paths AT THE SAME SIZE: they must match BIT FOR BIT.
    Positive control: forcing export to build its own cache as in version 1.9 must give a NON-zero
    distance.

Ảnh kiểm phải có cụm «large» thật — dò ảnh tổng hợp không kích hoạt nhánh LaMa, và một test không
chạm vào nhánh mình canh là một test luôn xanh.

THỨ TỰ LÀ DỮ LIỆU CÔNG THỨC (19/09): chỉ công thức `pipeline_version ≥ 2` chạy thứ tự mới. Mọi công
thức ở đây dựng qua `_params()` — mang bản 2 — nên file này canh «thứ tự mới ĐÚNG», còn
`tests/test_cong_tac_va_mun.py` canh «công thức bản 1 vẫn là thứ tự 1.9».
"""
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from retouch import blemish, inpaint_lama, masks, pipeline  # noqa: E402

_KHO = Path(__file__).resolve().parents[2]
_ANH = _KHO / 'Demo/Ảnh Raw demo/demo_train_19.JPG'      # tàn nhang + mụn: 9 cụm lớn @1600
_KHO_XEM = 1024


def _params(temp: float = 12.0, da: float = 45.0):
    """Công thức kiểm MANG BẢN 2 — một cửa duy nhất, nên không lượt dựng nào ở đây quên được thứ tự
    mới rồi lặng lẽ đo nhánh 1.9 (vẫn xanh theo luật của nhánh ấy)."""
    p = pipeline.preset_for('female')
    p.pipeline_version = 2
    p.color.exposure, p.color.temperature, p.color.contrast = 0.35, temp, 14.0
    p.blemish.blemish_amount = 62.0
    p.skin.textured_smoothing = da
    return p


def _nen(anh, faces, t, p):
    """Bộ MaskCache trên ảnh NGUỒN — đúng khuôn `Session.__init__`."""
    ra = []
    for f in faces:
        box = pipeline._crop_for(anh.shape[:2], f, t, p)
        sub, sub_face = pipeline._crop(anh, f, box)
        ra.append(masks.MaskCache(sub, sub_face, t))
    return ra


def _nap():
    if not _ANH.exists():
        pytest.skip(f'thiếu ảnh kiểm {_ANH}')
    t = pipeline._tuning()
    src, _ = pipeline._load(_ANH, _KHO_XEM)
    faces = pipeline.faces_at(_ANH, max(src.shape[:2]), t)
    if not faces:
        pytest.skip('ảnh kiểm không dò ra mặt')
    return t, src, faces


@pytest.fixture()
def dem_lama(monkeypatch):
    """Đếm số lượt model LaMa THẬT SỰ chạy (ô memo trúng thì không gọi tới đây)."""
    so = {'n': 0}
    goc = inpaint_lama.inpaint

    def dem(bgr, mask):
        so['n'] += 1
        return goc(bgr, mask)

    monkeypatch.setattr(inpaint_lama, 'inpaint', dem)
    return so


def test_chot_mau_khong_chay_lai_lama(dem_lama):
    t, src, faces = _nap()
    cs = _nen(src, faces, t, _params())

    pipeline.apply(src, _params(), t, quality='fast', faces=faces, caches=cs, lama_nen=False)
    assert dem_lama['n'] >= 1, ('ảnh kiểm KHÔNG kích hoạt nhánh LaMa cụm lớn — test này không canh '
                                'gì cả; đổi ảnh hoặc hạ ngưỡng `large` của bộ dò')

    # ĐỐI CHỨNG DƯƠNG: cùng công thức ⇒ trúng ô ⇒ 0 lượt. Bàn đo phải im khi không có gì đổi.
    dem_lama['n'] = 0
    pipeline.apply(src, _params(), t, quality='fast', faces=faces, caches=cs, lama_nen=False)
    assert dem_lama['n'] == 0, 'dựng lại y hệt mà vẫn gọi model — ô memo LaMa không trúng'

    # ĐỐI CHỨNG DƯƠNG: đổi một thanh CHÂN DUNG (sau nhánh vá) — vốn đã 0 lượt ở bản 1.9.
    dem_lama['n'] = 0
    pipeline.apply(src, _params(da=70.0), t, quality='fast', faces=faces, caches=cs, lama_nen=False)
    assert dem_lama['n'] == 0, 'đổi thanh da mà chạy lại LaMa — nhánh vá đang đọc nhầm thứ'

    # BẢN SỬA: ĐỔI MÀU. Bản 1.9 = 1 lượt suy luận nữa (khoá nội-dung SAU màu), nay = 0.
    dem_lama['n'] = 0
    pipeline.apply(src, _params(temp=-6.0), t, quality='fast', faces=faces, caches=cs,
                   lama_nen=False)
    assert dem_lama['n'] == 0, ('chốt màu vẫn chạy lại LaMa — nhánh cụm lớn lại đang khoá theo ảnh '
                                'SAU màu')
    dem_lama['n'] = 0
    pipeline.apply(src, _params(temp=25.0), t, quality='fast', faces=faces, caches=cs,
                   lama_nen=False)
    assert dem_lama['n'] == 0, 'chốt màu lần hai vẫn chạy lại LaMa'


def test_preview_va_xuat_do_dom_tren_cung_mot_anh():
    t, src, faces = _nap()
    p = _params()
    cs = _nen(src, faces, t, p)

    xem = pipeline.apply(src, p, t, quality='fast', faces=faces, caches=cs, lama_nen=False)
    xuat = pipeline.apply(src, p, t, quality='exact', faces=faces)
    np.testing.assert_array_equal(
        xem, xuat,
        err_msg='cùng ảnh, cùng công thức, cùng khổ mà preview và xuất khác nhau — nguồn dò đốm '
                'của hai đường đã tách ra lần nữa')

    # ĐỐI CHỨNG DƯƠNG: dựng cache trên ảnh SAU MÀU như bản 1.9 thì khoảng cách phải KHÁC 0 —
    # không khác nghĩa là ảnh kiểm không phân biệt được hai nguồn và phép trên vô nghĩa.
    sau_mau = pipeline.color.apply(src, p.color, t, levels=p.levels, curve=p.curve, hsl=p.hsl,
                                   selective=p.selective, grade=p.grading,
                                   calibration=p.calibration, gpu=False, moi_duong=False)
    cs_sau = _nen(sau_mau, faces, t, p)
    xuat_19 = pipeline.apply(src, p, t, quality='exact', faces=faces, caches=cs_sau)
    assert float(np.abs(xem - xuat_19).max()) > 0.0, \
        'đối chứng hỏng: dò trên ảnh sau màu ra ĐÚNG cùng kết quả — ảnh kiểm không canh được gì'


def test_tram_chua_va_duoc_thi_telea_van_dap_tam():
    """Ô LaMa còn treo (khung tạm) ⇒ `va_cum_lon` trả ảnh KHÔNG ĐỔI + `đã_vá=False`, và vòng lặp
    PHẢI vá cụm lớn bằng Telea như bản 1.9. Bản tạm không được tệ hơn bản tạm hôm qua."""
    t, src, faces = _nap()
    p = _params()
    cs = _nen(src, faces, t, p)
    f0, box = faces[0], pipeline._crop_for(src.shape[:2], faces[0], t, p)
    sub, sub_face = pipeline._crop(src, f0, box)
    mc = cs[0]

    # `lama_nen=True` trên một MaskCache nguội: thăm-dò TRẬT ⇒ không vá, xếp job trạm nền.
    ra, xong = blemish.va_cum_lon(sub, sub_face, p.blemish, t, mc, lama_nen=True)
    assert xong is False, 'ô nguội mà trạm khai đã vá'
    np.testing.assert_array_equal(ra, sub, err_msg='không vá được mà vẫn đổi pixel')

    # …và `remove(bo_cum_lon=False)` vẫn đụng tới vùng cụm lớn (Telea + hạ lớp high).
    telea = blemish.remove(sub, sub_face, p.blemish, t, mc, lama=False, bo_cum_lon=False)
    bo = blemish.remove(sub, sub_face, p.blemish, t, mc, lama=False, bo_cum_lon=True)
    assert float(np.abs(telea - sub).max()) > 0.0, 'Telea không đụng gì — ảnh kiểm không có đốm?'
    assert float(np.abs(telea - bo).max()) > 0.0, \
        '`bo_cum_lon` không đổi kết quả — cờ này đang không loại đốm large khỏi wmap/hard'


def test_nhap_khong_cham_vao_tram(dem_lama):
    """TẦNG NHÁP (lúc ngón tay còn kéo) KHÔNG được chạm vào trạm: nó sinh ra để KHÔNG có việc AI.
    Đối chứng chéo (không phải test — ghi để khỏi mất): cùng ảnh, cùng công thức, khung nháp 640 px
    của làn này và của bản trước 18/09 trùng TỪNG BIT (max 0,0/255), trong khi khung NÉT lệch
    13,93/255 — tức phép so có thấy khác biệt, và nháp thì không đổi."""
    t, src, faces = _nap()
    cs = _nen(src, faces, t, _params())
    pipeline.apply(src, _params(), t, quality='fast', draft=True, faces=faces, caches=cs)
    assert dem_lama['n'] == 0, 'khung NHÁP đã gọi model LaMa — trạm đang chạy ở tầng nháp'


def test_hai_mat_tram_chay_cho_tung_mat(dem_lama):
    """HAI KHUÔN MẶT: trạm và cờ `da_va_cum` là THEO TỪNG MẶT. Bốn ảnh đo tay đều một mặt, nên
    nhánh nhiều mặt không có số đo nào — phép này canh nó bằng hành vi: chốt màu trên ảnh hai mặt
    vẫn 0 lượt model, và preview vẫn trùng bit với xuất."""
    anh = _KHO / 'engine/bench/corpus/images/ffhq/41004.png'   # entry 2 mặt duy nhất của split hiệu chỉnh
    if not anh.exists():
        pytest.skip(f'thiếu ảnh hai mặt {anh}')
    t = pipeline._tuning()
    src, _ = pipeline._load(anh, _KHO_XEM)
    faces = pipeline.faces_at(anh, max(src.shape[:2]), t)
    if len(faces) < 2:
        pytest.skip(f'ảnh này dò ra {len(faces)} mặt, không canh được nhánh nhiều mặt')
    p = _params()
    cs = _nen(src, faces, t, p)

    pipeline.apply(src, p, t, quality='fast', faces=faces, caches=cs, lama_nen=False)
    if dem_lama['n'] == 0:
        pytest.skip('ảnh hai mặt này không có cụm lớn nào — nhánh LaMa không chạy, phép thử rỗng')
    dem_lama['n'] = 0
    pipeline.apply(src, _params(temp=-6.0), t, quality='fast', faces=faces, caches=cs,
                   lama_nen=False)
    assert dem_lama['n'] == 0, 'ảnh hai mặt: chốt màu vẫn chạy lại LaMa'

    xem = pipeline.apply(src, p, t, quality='fast', faces=faces, caches=cs, lama_nen=False)
    xuat = pipeline.apply(src, p, t, quality='exact', faces=faces)
    np.testing.assert_array_equal(xem, xuat, err_msg='ảnh hai mặt: preview ≠ xuất ở cùng khổ')


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
