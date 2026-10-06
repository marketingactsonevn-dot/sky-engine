# -*- coding: utf-8 -*-
"""
Làn R (26/09, feedback sau 3.3 §A2) — MEMO Δ BƯỚC TÓC QUA CÚ KÉO MÀU trên đường neo «trước màu» (`pipeline._portrait`,
ô `_KHOA_DELTA_TOC`, khoá bỏ bảy nhóm chuỗi màu, chặn bằng TRƯỢT đầu vào `TOC_MAU_TRUOT`).

Hợp đồng canh ở đây:
  · kéo màu ⇒ khung tạm đi neo «trước màu»; khung ĐẦU dùng Δ tóc của khung nét vừa chốt (không tính bước tóc ở khổ tạm,
    không xa khung nét hơn đường tính đủ) và gieo ô; khung sau DÙNG LẠI và lệch khung tính đủ trong trần đo được; ĐỐI CHỨNG
    DƯƠNG: không có Δ nét ⇒ khung đầu tính đủ; Δ gieo ở EV xa (trần trượt vô cùng) lệch rõ hơn hẳn;
  · trượt quá trần ⇒ TÍNH LẠI: khung trùng bit khung không memo;
  · đổi nhóm NGOÀI chuỗi màu mà neo vẫn nhận (nhuộm tóc) ⇒ tính lại, trùng bit;
  · khung NÉT không bao giờ đọc/ghi ô ấy (trùng bit khi ô đang nóng).
"""
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from retouch import hairrestore, pipeline, wrinkle  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

_ANH = Path(__file__).resolve().parents[2] / 'Demo/Ảnh Raw demo/BCPP_03062026_L3_8.JPG'
_NET, _TT = 900, 560


def _p(ev: float, **sua) -> RetouchParams:
    d = {'color': {'temperature': 12, 'exposure': ev}, 'skin': {'textured_smoothing': 35},
         'hair_restore': {'smooth': 34, 'fullness': 77},
         'makeup': {'lips': {'amount': 40}, 'hair': {'amount': 45, 'color': [0.19, 0.27, 0.42]}},
         'reshape': {'jaw_l': 40, 'jaw_r': 40}, 'pipeline_version': 6}
    for duong, v in sua.items():
        ks = duong.split('__')
        o = d
        for k in ks[:-1]:
            o = o.setdefault(k, {})
        o[ks[-1]] = v
    return RetouchParams.from_dict(d)


def _lech(a: np.ndarray, b: np.ndarray) -> tuple[float, float]:
    d = np.abs(np.asarray(a, np.float32) - np.asarray(b, np.float32)).max(axis=2) * 255.0
    return float(d.mean()), float(d.max())


@pytest.fixture(scope='module')
def phien():
    pipeline.drop_sessions()
    goc = _p(0.6)
    for _ in range(60):
        wrinkle.clear_lama_pending()
        pipeline.session_for(_ANH, _NET).render(goc)
        if not wrinkle.lama_pending():
            break
    _, meta = pipeline.render_preview(_ANH, pipeline._as_dict(goc), _TT, lam_am=True, tuong_tac=_NET)
    assert meta.get('coNeo'), meta
    s_net = pipeline.session_for(_ANH, _NET)
    s_net.unpin()
    s_tt = next(v for v in pipeline._SESSIONS.values() if getattr(v, 'tuong_tac', False))
    yield s_net, s_tt
    pipeline._TOC_MAU_OFF = False
    pipeline.TOC_MAU_TRUOT = 6.0
    pipeline.drop_sessions()


@pytest.fixture
def dem(monkeypatch):
    import threading
    goi = []
    goc = hairrestore.restore
    # Chỉ luồng chính (khung): lượt neo lại nền (`_neo_toc_nen`, làn R2) chạy bước tóc ở luồng riêng — không khung nào chờ.
    monkeypatch.setattr(hairrestore, 'restore', lambda *a, **k: (threading.current_thread() is threading.main_thread()
                                                                  and goi.append(1)) or goc(*a, **k))
    return goi


def _tam(p: RetouchParams, memo: bool = True) -> np.ndarray:
    pipeline._TOC_MAU_OFF = not memo
    try:
        ra = pipeline.render_tuong_tac(_ANH, p, _NET, _TT)
    finally:
        pipeline._TOC_MAU_OFF = False
    assert ra is not None, pipeline._TT_TLS.ly_do
    ra[1].unpin()
    return np.clip(np.asarray(ra[0], np.float32), 0, 1)


def _xoa(s_tt) -> None:
    s_tt._frame_cache.pop(pipeline._KHOA_DELTA_TOC, None)


def _that(p: RetouchParams, shape) -> np.ndarray:
    """Khung NÉT cùng công thức thu về khổ tạm — thứ hiện khi buông tay (sự thật của khung tạm)."""
    import cv2
    s = pipeline.session_for(_ANH, _NET)
    s.unpin()
    return cv2.resize(np.clip(s.render(p, khong_dem=True), 0, 1), (shape[1], shape[0]), interpolation=cv2.INTER_AREA)


def test_keo_mau_dung_lai_trong_tran_va_doi_chung_duong(phien, dem):
    s_net, s_tt = phien
    assert s_net.diem_neo_cho(_p(0.5))[0] == 'truoc_mau', 'tiền đề: kéo màu phải đi neo «trước màu»'
    assert s_net._omemo.toc is not None, 'khung nét có neo «trước màu» không giữ Δ tóc'
    _xoa(s_tt)
    dau = _tam(_p(0.5))                                    # khung ĐẦU: Δ tóc của khung nét (0,6) thu về — gieo ô
    assert dem == [] and s_tt._frame_cache[pipeline._KHOA_DELTA_TOC][3] is not None, 'khung đầu vẫn tính bước tóc'
    du_dau = _tam(_p(0.5), memo=False)
    that = _that(_p(0.5), dau.shape)
    # SỰ THẬT của khung tạm là khung NÉT thu nhỏ: khung đầu không được xa nó hơn đường tính đủ ở khổ tạm. Đo 26/09 (ảnh
    # kiểm): TB 0,42 so 0,50/255 (max 30 cả hai — sàn khổ tạm ở mép α) — Δ nét thu nhỏ gần khung nét HƠN.
    assert _lech(dau, that)[0] <= _lech(du_dau, that)[0] + 0.05, (_lech(dau, du_dau), _lech(dau, that), _lech(du_dau, that))
    dem.clear()
    co = _tam(_p(0.35))
    assert dem == [], 'khung sau của cú kéo màu vẫn tính lại bước tóc'
    du = _tam(_p(0.35), memo=False)
    tb, mx = _lech(co, du)
    that2 = _that(_p(0.35), co.shape)
    # Đo 26/09 (ảnh kiểm, 0,25 EV từ khung nét gieo): so tính đủ TB 0,115 · max 14,2/255; so khung NÉT TB 0,43 (tính đủ 0,48).
    # Trần = tầng khung tạm (lệch khung nét vốn ~0,44 TB), không phải trùng bit.
    assert tb <= 0.2, f'dùng lại Δ tóc lệch tính đủ TB {tb:.3f} · max {mx:.2f}/255'
    assert _lech(co, that2)[0] <= _lech(du, that2)[0] + 0.05, (_lech(co, that2), _lech(du, that2))
    # ĐỐI CHỨNG DƯƠNG: gieo ở EV xa (−1,5) rồi ép dùng lại (trần trượt vô cùng) ⇒ thước thấy lệch rõ hơn hẳn.
    _xoa(s_tt)
    s_net._omemo.toc, toc = None, s_net._omemo.toc
    dem.clear()
    try:
        _tam(_p(-1.5))
        assert dem == [1], 'không có Δ nét mà khung đầu không tính bước tóc'
        pipeline.TOC_MAU_TRUOT = float('inf')
        xa = _tam(_p(0.35))
    finally:
        pipeline.TOC_MAU_TRUOT = 6.0
        s_net._omemo.toc = toc
    tb_xa, mx_xa = _lech(xa, du)
    assert tb_xa > 3 * max(tb, 0.01), f'thước không phân biệt: gần {tb:.3f}/{mx:.2f} · xa {tb_xa:.3f}/{mx_xa:.2f}'


def test_truot_qua_tran_thi_tinh_lai_trung_bit(phien, dem):
    _, s_tt = phien
    _xoa(s_tt)
    _tam(_p(0.5))
    assert dem == []
    dem.clear()
    xa = _tam(_p(-1.5))                                    # trượt ≫ trần ⇒ tính lại + gieo lại
    assert dem == [1], 'trượt quá trần mà vẫn dùng lại Δ cũ'
    assert np.array_equal(xa, _tam(_p(-1.5), memo=False)), 'khung tính lại khác khung không memo'
    # Khung ĐẦU xa màu khung nét (0,6 → −1,5) ⇒ không dùng Δ nét, tính đủ.
    _xoa(s_tt)
    dem.clear()
    assert np.array_equal(_tam(_p(-1.5)), xa) and dem == [1], 'khung đầu xa màu khung nét vẫn dùng Δ nét'


def test_doi_nhom_ngoai_mau_thi_tinh_lai(phien, dem):
    """Nhuộm tóc (`makeup.hair`) giữ neo «trước màu» (makeup nằm ngoài khoá neo) nhưng ở TRONG khoá Δ tóc."""
    _, s_tt = phien
    _xoa(s_tt)
    _tam(_p(0.5))
    dem.clear()
    q = _p(0.35, makeup__hair__amount=70)
    ra = _tam(q)
    assert dem == [1], 'đổi nhuộm tóc mà dùng lại Δ cũ'
    assert np.array_equal(ra, _tam(q, memo=False))


def test_khung_net_trung_bit_khi_o_nong(phien):
    s_net, s_tt = phien
    _xoa(s_tt)
    _tam(_p(0.5))
    _tam(_p(0.35))
    assert s_tt._frame_cache.get(pipeline._KHOA_DELTA_TOC) is not None
    q = _p(0.2)
    a = np.array(s_net.render(q, khong_dem=True), copy=True)
    pipeline._TOC_MAU_OFF = True
    try:
        b = s_net.render(q, khong_dem=True)
    finally:
        pipeline._TOC_MAU_OFF = False
    assert np.array_equal(a, b), 'khung nét đổi theo memo Δ tóc của khung tạm'
    assert pipeline._KHOA_DELTA_TOC not in s_net._frame_cache, 'khung nét ghi ô Δ tóc'


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    raise SystemExit(pytest.main([__file__, "-q"]))
