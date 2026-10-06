# -*- coding: utf-8 -*-
"""
THỨ TỰ CHUỖI LÀ DỮ LIỆU CÔNG THỨC (CORE-01b) — **CÔNG THỨC BẢN 1 PHẢI LÀ THỨ TỰ 1.9 TỪNG BIT**.

CORE-01b dời trạm vá cụm mụn lớn (LaMa) lên TRƯỚC bước màu và thống nhất nguồn dò đốm cho cả hai
đường. Nó ĐỔI PIXEL BẢN XUẤT — đo được, không phải suy đoán — nên chỉ công thức mang
`pipeline_version ≥ 2` mới chạy thứ tự ấy; công thức thiếu trường (mọi preset/phiên lưu trước 19/09)
là bản 1 và phải xuất ra y như hôm qua. File này canh lời hứa của bản 1 và rằng bản 2 đổi thật.

Năm phép, mỗi phép ĐỎ trên hành vi sai mà nó canh:

  ⓪ KHÔNG CÒN CÔNG TẮC TIẾN TRÌNH — không biến module, không đối số `apply(va_mun_truoc_mau=)`: thứ
    tự chỉ đến từ `pipeline_version` của công thức (gỡ 23/09).
  ① + ② BẢN 1: TRẠM TRƯỚC MÀU KHÔNG CHẠY LƯỢT NÀO, và vòng lặp vẫn gọi nhánh LaMa cũ —
    `blemish.remove(lama=True, bo_cum_lon=False)`, tức nhánh cụm lớn vẫn đứng SAU bước màu như 1.9.
  ③ BẢN 1 GIỮ KHOẢNG CÁCH preview↔xuất CỦA 1.9. Đây là phép khó chịu nhất file: nó khẳng định một
    KHUYẾT ĐIỂM vẫn còn (hai đường dò đốm trên hai ảnh khác nhau, lệch 32,19/255 trên ảnh kiểm). Nó ở
    đây KHÔNG phải vì khuyết điểm ấy tốt, mà vì «công thức cũ xuất y như hôm qua» là lời hứa.
  ④ BẢN 2 THÌ THỨ TỰ THẬT SỰ ĐỔI — pixel khác, và khoảng cách preview↔xuất về 0. Không có phép này
    thì ba phép trên xanh được bằng cách... gỡ hẳn tính năng đi.

Phép ⑤ (`test_mac_dinh_trung_bit_voi_cay_goc`) so TỪNG BIT với CÂY GỐC thật, không phải với một
con số chép tay. Nó cần cây gốc trên đĩa nên tự bỏ qua ở nơi không có — số đo của đêm 18/09 ghi
trong chính docstring của nó để không mất.
"""
import dataclasses
import inspect
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from retouch import blemish, masks, pipeline  # noqa: E402

_KHO = Path(__file__).resolve().parents[2]
_ANH = _KHO / 'Demo/Ảnh Raw demo/demo_train_19.JPG'      # tàn nhang + mụn: 9 cụm lớn @1600
_KHO_XEM = 1024


def _params():
    """CÔNG THỨC CÓ NHÓM MÀU MẠNH — bắt buộc. Cả hai bệnh mà CORE-01b chữa chỉ lộ ra khi bước màu
    thật sự đổi byte của mảnh cắt; một công thức chỉ có thanh da thì hai thứ tự trùng nhau và cả
    file này canh gió."""
    p = pipeline.preset_for('female')
    p.color.exposure, p.color.temperature, p.color.contrast = 0.35, 12.0, 14.0
    p.blemish.blemish_amount = 62.0
    p.skin.textured_smoothing = 45.0
    return p


def _nap():
    if not _ANH.exists():
        pytest.skip(f'thiếu ảnh kiểm {_ANH}')
    t = pipeline._tuning()
    src, _ = pipeline._load(_ANH, _KHO_XEM)
    faces = pipeline.faces_at(_ANH, max(src.shape[:2]), t)
    if not faces:
        pytest.skip('ảnh kiểm không dò ra mặt')
    return t, src, faces


def _nen(anh, faces, t, p):
    """Bộ MaskCache trên ảnh NGUỒN — đúng khuôn `Session.__init__` (đường preview)."""
    ra = []
    for f in faces:
        box = pipeline._crop_for(anh.shape[:2], f, t, p)
        sub, sub_face = pipeline._crop(anh, f, box)
        ra.append(masks.MaskCache(sub, sub_face, t))
    return ra


def test_khong_con_cong_tac_tien_trinh():
    """⓪ Một cửa tiến trình lật được thứ tự là đổi pixel của MỌI công thức đã lưu cùng lúc — và một
    cửa thứ hai bên cạnh `pipeline_version` là hai vật cùng mang một sự thật."""
    assert not hasattr(pipeline, 'VA_MUN_TRUOC_MAU'), 'biến module ép thứ tự đã quay lại'
    assert 'va_mun_truoc_mau' not in inspect.signature(pipeline.apply).parameters, \
        '`apply(va_mun_truoc_mau=)` đã quay lại — thứ tự phải chỉ đến từ công thức'
    assert _params().pipeline_version == 1, 'công thức kiểm phải là bản 1 (thiếu trường)'


def test_mac_dinh_khong_chay_tram_truoc_mau(monkeypatch):
    """① + ②: công thức bản 1 ⇒ 0 lượt trạm, và vòng lặp vẫn gọi nhánh LaMa cũ SAU màu."""
    t, src, faces = _nap()
    p = _params()
    cs = _nen(src, faces, t, p)

    dem = {'tram': 0}
    goc_va = blemish.va_cum_lon

    def dem_va(*a, **kw):
        dem['tram'] += 1
        return goc_va(*a, **kw)

    ghi = []
    goc_remove = blemish.remove

    def ghi_remove(*a, **kw):
        ghi.append({'lama': kw.get('lama', True), 'bo_cum_lon': kw.get('bo_cum_lon', False)})
        return goc_remove(*a, **kw)

    monkeypatch.setattr(blemish, 'va_cum_lon', dem_va)
    monkeypatch.setattr(blemish, 'remove', ghi_remove)

    pipeline.apply(src, p, t, quality='fast', faces=faces, caches=cs, lama_nen=False)

    assert dem['tram'] == 0, (
        f"trạm TRƯỚC MÀU chạy {dem['tram']} lượt trên công thức bản 1 — thứ tự mới đang rò")
    assert ghi, 'không lượt `blemish.remove` nào — công thức kiểm không mở thanh mụn?'
    assert all(g['lama'] is True for g in ghi), (
        f'vòng lặp gọi `remove` với lama={[g["lama"] for g in ghi]} — nhánh LaMa cụm lớn đã bị '
        'lấy khỏi chỗ cũ (sau màu) trên công thức bản 1')
    assert all(g['bo_cum_lon'] is False for g in ghi), (
        '`bo_cum_lon` bật trên công thức bản 1 — cụm lớn bị loại khỏi Telea mà không ai vá chúng')


def test_mac_dinh_giu_nguyen_khoang_cach_xem_xuat_cua_1_9():
    """③ — xem docstring đầu file trước khi «sửa» phép này.

    Bản 1.9: preview đưa `caches` dựng trên ảnh NGUỒN, đường xuất không đưa gì nên `_portrait` tự
    dựng `MaskCache` từ mảnh cắt ảnh ĐÃ QUA màu ⇒ hai đường dò đốm trên hai ảnh khác nhau. Đo
    18/09 trên ảnh kiểm này @1024: lệch tối đa 32,19/255. Phép này KHÔNG chốt con số ấy (nó phụ
    thuộc ảnh + công thức), chỉ chốt rằng khoảng cách vẫn KHÁC 0 — tức bản 1 chưa âm thầm nhận bản
    sửa."""
    t, src, faces = _nap()
    p = _params()
    cs = _nen(src, faces, t, p)

    xem = pipeline.apply(src, p, t, quality='fast', faces=faces, caches=cs, lama_nen=False)
    xuat = pipeline.apply(src, p, t, quality='exact', faces=faces)
    assert float(np.abs(xem - xuat).max()) > 0.0, (
        'preview và xuất đã TRÙNG trên công thức bản 1 — bản sửa CORE-01b đang chạy trên công thức '
        'cũ, tức pixel xuất của mọi công thức đã lưu vừa đổi.')


def test_ban_2_doi_thu_tu():
    """④ — bản 2 phải THẬT SỰ đổi thứ tự, không phải một trường chết.

    Hai hệ quả đo được, cả hai phải xảy ra cùng lúc (đo 18/09, ảnh kiểm @1024):
      · pixel khác bản 1 — xuất: max 32,19/255 · TB 0,024 · 1 285 px quá 3/255;
        preview: max 17,92/255 · TB 0,0033 · 211 px quá 3/255;
      · khoảng cách preview↔xuất về ĐÚNG 0 (một nguồn dò).
    """
    t, src, faces = _nap()
    p = _params()
    cs = _nen(src, faces, t, p)

    dem = {'tram': 0}
    goc_va = blemish.va_cum_lon

    def dem_va(*a, **kw):
        dem['tram'] += 1
        return goc_va(*a, **kw)

    p2 = dataclasses.replace(p, pipeline_version=2)
    xem_1 = pipeline.apply(src, p, t, quality='fast', faces=faces, caches=cs, lama_nen=False)
    xuat_1 = pipeline.apply(src, p, t, quality='exact', faces=faces)

    import unittest.mock as _m
    with _m.patch.object(blemish, 'va_cum_lon', dem_va):
        xem_2 = pipeline.apply(src, p2, t, quality='fast', faces=faces, caches=cs, lama_nen=False)
        xuat_2 = pipeline.apply(src, p2, t, quality='exact', faces=faces)

    assert dem['tram'] >= 1, 'bản 2 mà trạm TRƯỚC MÀU không chạy lượt nào — trường là trường chết'
    assert float(np.abs(xuat_1 - xuat_2).max()) > 0.0, \
        'bản 2 mà bản XUẤT không đổi một bit — thứ tự không đổi thật'
    assert float(np.abs(xem_1 - xem_2).max()) > 0.0, \
        'bản 2 mà bản PREVIEW không đổi một bit — thứ tự không đổi thật'
    np.testing.assert_array_equal(
        xem_2, xuat_2,
        err_msg='bản 2 mà preview vẫn ≠ xuất — nguồn dò đốm chưa thống nhất')


def test_mac_dinh_trung_bit_voi_cay_goc():
    """⑤ — BIÊN LAI PIXEL THẬT: so từng bit với CÂY GỐC (bản 1.9 chưa có CORE-01b).

    Đo 18/09 22:00, `demo_train_19.JPG` @1024, công thức `_params()`, cây gốc `/tmp/sky-lan-goc`:
    đường XUẤT và đường PREVIEW đều TRÙNG TỪNG BIT (max 0,0/255 cả hai). Cùng lượt ấy, cây gốc tự
    nó có khoảng cách preview↔xuất 32,19/255 — tức phép so CÓ thấy khác biệt khi có khác biệt.

    Cây gốc là hiện vật của phiên làm việc, không phải của kho, nên phép này BỎ QUA khi không có
    nó. Đó là lý do ba phép hành vi ở trên tồn tại: chúng chạy ở mọi nơi."""
    goc = Path(os.environ.get('SKY_CAY_GOC', '/tmp/sky-lan-goc')) / 'engine'
    if not (goc / 'retouch' / 'pipeline.py').exists():
        pytest.skip(f'không có cây gốc để so ({goc}) — xem docstring, ba phép hành vi ở trên đã '
                    'canh cùng một lời hứa mà không cần nó')
    t, src, faces = _nap()
    p = _params()
    cs = _nen(src, faces, t, p)
    nay_xem = pipeline.apply(src, p, t, quality='fast', faces=faces, caches=cs, lama_nen=False)
    nay_xuat = pipeline.apply(src, p, t, quality='exact', faces=faces)

    # Cây gốc chạy trong TIẾN TRÌNH RIÊNG: hai cây cùng tên gói `retouch`, nạp chung một tiến
    # trình là cái nào import trước thì cái ấy thắng — và test sẽ so một cây với chính nó.
    ma = (Path(__file__).parent / '_dung_khung_goc.py')
    tam = ma.parent / '_goc_tam.npz'
    tam.unlink(missing_ok=True)      # bản sót của lượt hỏng trước là bản so SAI, im lặng
    ra = subprocess.run([sys.executable, str(ma), str(goc)], capture_output=True, timeout=1800)
    assert ra.returncode == 0, f'cây gốc dựng hỏng:\n{ra.stderr.decode()[-2000:]}'
    kq = np.load(str(tam))
    try:
        np.testing.assert_array_equal(
            kq['xuat'], nay_xuat,
            err_msg='đường XUẤT của công thức bản 1 KHÁC cây gốc — bản giao đã đổi pixel')
        np.testing.assert_array_equal(
            kq['xem'], nay_xem,
            err_msg='đường PREVIEW của công thức bản 1 KHÁC cây gốc — bản giao đã đổi pixel')
    finally:
        tam.unlink(missing_ok=True)


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
