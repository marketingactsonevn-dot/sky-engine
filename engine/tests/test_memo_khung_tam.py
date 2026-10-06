# -*- coding: utf-8 -*-
"""
Làn X (25/09, feedback sau 3.0 §1 đoạn cuối — kéo son ≤ 150 ms p95) — HAI MEMO K=1 CỦA KHUNG TẠM:
  · «Δ bước tóc» (`pipeline._portrait`, ô `_KHOA_DELTA_TOC`): phục hồi tóc + nhuộm = vào + Δ của lượt tính gần nhất;
  · «trước son» (`makeup.apply(memo=…)`, một `MemoAnh` mỗi mặt): trạng thái chuỗi makeup ngay trước `_lips`.

Hợp đồng canh ở đây:
  · khung NÉT (chốt/kéo) và đường XUẤT (`apply` không neo) TRÙNG BIT khi hai memo đang nóng — chúng không bao giờ đọc/ghi
    hai ô ấy (gián điệp trên `makeup.apply` + sổ `frame_cache` của phiên nét);
  · khung tạm kéo son: khung đầu gieo Δ tóc từ khung NÉT (làn R, 26/09) — không xa khung nét hơn khung tính đủ; hai memo
    TRÚNG thật (restore không chạy ở khổ tạm, _sculpt_color chỉ ở khung đầu);
  · ĐỐI CHỨNG DƯƠNG: đổi `makeup.hair.amount` / nhóm trong khoá (má) ⇒ TRƯỢT, khung = khung không memo; ép Δ CŨ thì lệch
    thấy rõ (thước phân biệt được thứ nó canh); «trước son» trùng bit, đổi `lips.reduce_colour` (khử màu gốc đọc) ⇒ trượt;
  · hai memo sống trên PHIÊN TƯƠNG TÁC: `nbytes` đếm, `release` vứt.
"""
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from retouch import freqsep, hairrestore, makeup, pipeline, wrinkle  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402
from retouch.preview_memo import MemoAnh  # noqa: E402

_ANH = Path(__file__).resolve().parents[2] / 'Demo/Ảnh Raw demo/BCPP_03062026_L3_8.JPG'
_NET, _TT = 900, 560
_MAU = [0.19, 0.27, 0.42]
_CONG_THUC = {'skin': {'textured_smoothing': 35},
              'hair_restore': {'smooth': 34, 'fullness': 77},
              'makeup': {'lips': {'amount': 40}, 'blush': {'amount_l': 30, 'amount_r': 30},
                         'highlight': {'amount': 26}, 'contour': {'amount': 24}, 'brow': {'amount': 24},
                         'eyeshadow': {'amount_l': 30, 'amount_r': 30}, 'eyeliner': {'amount_l': 35, 'amount_r': 35},
                         'hair': {'amount': 45, 'color': _MAU}},
              'reshape': {'jaw_l': 40, 'jaw_r': 40},
              'pipeline_version': 3}


def _p(**sua) -> RetouchParams:
    """sua: nhom__nhomcon__truong=v (hai hoặc ba tầng)."""
    import copy
    d = copy.deepcopy(_CONG_THUC)
    for duong, v in sua.items():
        ks = duong.split('__')
        o = d
        for k in ks[:-1]:
            o = o.setdefault(k, {})
        o[ks[-1]] = v
    return RetouchParams.from_dict(d)


def _lech(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.abs(np.asarray(a, np.float32) - np.asarray(b, np.float32)).max()) * 255.0


def _o_tam(fc: dict) -> list:
    return [k for k in fc if k == pipeline._KHOA_DELTA_TOC
            or (isinstance(k, tuple) and k[:1] in ((pipeline._KHOA_TRUOC_SON,), (pipeline._KHOA_DA_MUON_TAM,)))]


@pytest.fixture(scope='module')
def phien():
    """Phiên nét ấm (LaMa xong) + phiên tương tác đã làm ấm như app lúc rảnh."""
    pipeline.drop_sessions()
    goc = _p()
    for _ in range(60):
        wrinkle.clear_lama_pending()
        pipeline.session_for(_ANH, _NET).render(goc)
        if not wrinkle.lama_pending():
            break
    _, meta = pipeline.render_preview(_ANH, pipeline._as_dict(goc), _TT, lam_am=True, tuong_tac=_NET)
    assert meta.get('coNeo'), meta
    s_tt = next(v for v in pipeline._SESSIONS.values() if getattr(v, 'tuong_tac', False))
    yield s_tt
    pipeline._MEMO_TAM_OFF = False
    pipeline.drop_sessions()


@pytest.fixture
def dem(monkeypatch):
    """Số lượt `hairrestore.restore` / `makeup.apply_hair` / `makeup._sculpt_color` chạy THẬT TRONG KHUNG — trúng ô là không
    chạy. Chỉ đếm luồng chính: lượt neo lại Δ tóc ở luồng nền (`_neo_toc_nen`, làn R2) không làm khung nào đứng chờ."""
    import threading
    so = {'restore': 0, 'apply_hair': 0, 'sculpt': 0}

    def boc(ten, f):
        def w(*a, **k):
            if threading.current_thread() is threading.main_thread():
                so[ten] += 1
            return f(*a, **k)
        return w
    monkeypatch.setattr(hairrestore, 'restore', boc('restore', hairrestore.restore))
    monkeypatch.setattr(makeup, 'apply_hair', boc('apply_hair', makeup.apply_hair))
    monkeypatch.setattr(makeup, '_sculpt_color', boc('sculpt', makeup._sculpt_color))
    return so


def _tam(p: RetouchParams, memo: bool) -> np.ndarray:
    pipeline._MEMO_TAM_OFF = not memo
    try:
        ra = pipeline.render_tuong_tac(_ANH, p, _NET, _TT)
    finally:
        pipeline._MEMO_TAM_OFF = False
    assert ra is not None, pipeline._TT_TLS.ly_do
    return np.array(ra[0], np.float32)


def _that(p: RetouchParams, shape) -> np.ndarray:
    """Khung NÉT cùng công thức thu về khổ tạm — thứ hiện khi buông tay (sự thật của khung tạm)."""
    import cv2
    s = pipeline.session_for(_ANH, _NET)
    s.unpin()
    return cv2.resize(np.clip(s.render(p, khong_dem=True), 0, 1), (shape[1], shape[0]), interpolation=cv2.INTER_AREA)


def _tb(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.abs(np.clip(a, 0, 1) - np.clip(b, 0, 1)).max(axis=2).mean()) * 255.0


def test_khung_tam_keo_son_gan_khong_memo_va_trung_o(phien, dem):
    """Làn R (26/09): khung ĐẦU sau lượt chốt gieo ô Δ tóc bằng Δ tóc của khung NÉT (`OMemoPhien.toc`) thay vì tính bước tóc
    ở khổ tạm ⇒ so với khung tạm TÍNH ĐỦ nó lệch đúng bằng khác biệt «Δ nét thu nhỏ ↔ Δ khổ tạm» (không phải 0,5/255 như
    làn X); sự thật của khung tạm là khung NÉT thu nhỏ — khung có memo không được xa nó hơn khung tính đủ."""
    for k in _o_tam(phien._frame_cache):
        del phien._frame_cache[k]
    co_truoc = phien.nbytes()
    chay_on = {'restore': 0, 'sculpt': 0}
    lech, gan, xa = [], [], []
    for v in (45, 50, 55, 60, 65):
        off = _tam(_p(makeup__lips__amount=v), memo=False)
        d0 = dict(dem)
        on = _tam(_p(makeup__lips__amount=v), memo=True)
        for k in chay_on:
            chay_on[k] += dem[k] - d0[k]
        lech.append(_lech(on, off))
        that = _that(_p(makeup__lips__amount=v), on.shape)
        gan.append(_tb(on, that))
        xa.append(_tb(off, that))
    # Đo 26/09 (ảnh kiểm 900/560): so tính đủ max 8,70/255 cả năm nấc; so khung NÉT TB 0,376–0,384 vs tính đủ 0,476–0,484.
    assert max(lech) <= 12.0, f'khung tạm có memo lệch khung không memo {lech} /255'
    assert all(g <= x + 0.05 for g, x in zip(gan, xa)), f'memo xa khung nét hơn tính đủ: {gan} vs {xa}'
    # TRÚNG thật: bước tóc KHÔNG tính ở khổ tạm (gieo từ khung nét), chuỗi trước son tính ở khung đầu.
    assert chay_on == {'restore': 0, 'sculpt': 1}, chay_on
    # Đối chứng dương cho phần gieo: phiên nét không giữ Δ tóc ⇒ khung đầu tính bước tóc ở khổ tạm.
    s_net = pipeline.session_for(_ANH, _NET)
    s_net.unpin()
    for k in _o_tam(phien._frame_cache):
        del phien._frame_cache[k]
    toc, s_net._omemo.toc = s_net._omemo.toc, None
    try:
        d0 = dem['restore']
        _tam(_p(makeup__lips__amount=45), memo=True)
        assert dem['restore'] - d0 == 1, 'không có Δ nét mà khung đầu không tính bước tóc'
    finally:
        s_net._omemo.toc = toc
    # Thanh đang kéo thấy được (đối chứng: thước không mù ở vùng môi).
    assert _lech(_tam(_p(makeup__lips__amount=45), False), _tam(_p(makeup__lips__amount=65), False)) > 2.0
    # Sống trên phiên tương tác, `nbytes` đếm: tối thiểu một khung Δ.
    delta = phien._frame_cache[pipeline._KHOA_DELTA_TOC][2]
    assert delta.shape == phien.bgr.shape and phien.nbytes() >= co_truoc + delta.nbytes


def test_doi_chung_duong_ngoai_khoa_thi_truot(phien, dem):
    base = _p(makeup__lips__amount=50)
    _tam(base, memo=True)                                    # đổ hai ô ở công thức nền
    fc = phien._frame_cache
    cu = fc[pipeline._KHOA_DELTA_TOC]
    # `skin.*` RA khỏi khoá từ làn R2 (dùng lại có chặn trượt — `test_keo_da_dung_lai_delta_toc_co_chan`).
    for duong, v in (('makeup__hair__amount', 80), ('makeup__blush__amount_l', 60)):
        p = _p(makeup__lips__amount=50, **{duong: v})
        off = _tam(p, memo=False)
        d0 = dict(dem)
        on = _tam(p, memo=True)
        assert dem['restore'] - d0['restore'] == 1 and dem['apply_hair'] - d0['apply_hair'] == 1, \
            f'{duong}: đổi nhóm trong khoá mà ô Δ tóc vẫn trúng'
        assert np.array_equal(on, off) or _lech(on, off) < 1e-3, f'{duong}: trượt ô mà khung ≠ khung không memo'
        _tam(base, memo=True)                                # về nền
    # Thước thấy lỗi mà một khoá THIẾU `makeup.hair` sẽ gây ra: ép Δ cũ (nhuộm 45) vào khung nhuộm 80.
    p = _p(makeup__lips__amount=50, makeup__hair__amount=80)
    that = _tam(p, memo=False)
    _tam(p, memo=True)
    moi = fc[pipeline._KHOA_DELTA_TOC]
    fc[pipeline._KHOA_DELTA_TOC] = (moi[0], moi[1], cu[2])
    ep = _tam(p, memo=True)
    d = np.abs(ep - that).max(axis=2) * 255
    assert float(d.max()) > 2.0 and int((d > 1).sum()) > 100, \
        f'Δ cũ không lệch thấy được (max {float(d.max()):.3f}/255, {int((d > 1).sum())} px) — thước mù'
    del fc[pipeline._KHOA_DELTA_TOC]


def test_keo_da_dung_lai_delta_toc_co_chan(phien, dem):
    """Interaction layer only: a SKIN drag reuses the hair Δ with slip guard exactly like a colour drag (`skin` is in
    `pipeline._NHOM_TOC_TRUOT`). Measured (test photo 900/560, 16 steps on 9 Skin sliders, full range): against the
    FULLY COMPUTED temporary frame mean 0.106 · p99.9 3.05 · max 8.87/255 (2 px > 8), CONSTANT across Skin steps — that
    is the sharp-frame Δ vs temporary-size Δ difference, not a Skin-dependent hair Δ; against the SHARP frame (the truth)
    mean 0.29–0.59 vs fully computed 0.39–0.69/255. The tolerance here equals the one accepted for lipstick/colour drags:
    mean ≤ 0.2 · max ≤ 12/255, and no farther from the sharp frame than full computation. Sharp/commit/export frames never
    enter the cache (`test_khung_net_va_xuat_trung_bit_khi_memo_nong`)."""
    for k in _o_tam(phien._frame_cache):
        del phien._frame_cache[k]
    _tam(_p(skin__textured_smoothing=36), memo=True)       # khung đầu cú kéo Da (neo «trước da»): gieo Δ tóc từ khung nét
    for duong, v in (('skin__textured_smoothing', 70), ('skin__even', 100), ('skin__texture', -100)):
        p = _p(**{duong: v})
        d0 = dict(dem)
        on = _tam(p, memo=True)
        assert (dem['restore'], dem['apply_hair']) == (d0['restore'], d0['apply_hair']), f'{duong}: khung kéo Da tính lại bước tóc'
        off = _tam(p, memo=False)
        that = _that(p, on.shape)
        assert _tb(on, off) <= 0.2 and _lech(on, off) <= 12.0, f'{duong}={v}: lệch tính đủ TB {_tb(on, off):.3f} · max {_lech(on, off):.2f}'
        assert _tb(on, that) <= _tb(off, that) + 0.05, f'{duong}={v}: xa khung nét hơn tính đủ {_tb(on, that):.3f} vs {_tb(off, that):.3f}'
    # Vượt trần ⇒ TÍNH LẠI, trùng khung không memo.
    p = _p(skin__even=60)
    off = _tam(p, memo=False)
    tran, pipeline.TOC_MAU_TRUOT = pipeline.TOC_MAU_TRUOT, -1.0
    try:
        d0 = dict(dem)
        on = _tam(p, memo=True)
    finally:
        pipeline.TOC_MAU_TRUOT = tran
    assert dem['restore'] - d0['restore'] == 1, 'trượt vượt trần mà khung Da vẫn dùng lại Δ tóc'
    assert np.array_equal(on, off) or _lech(on, off) < 1e-3
    # ĐỐI CHỨNG DƯƠNG: Δ tóc SAI (nhuộm 80) ép vào khung Da ⇒ thước thấy lệch rõ (thước không mù ở vùng tóc).
    _tam(_p(skin__textured_smoothing=36, makeup__hair__amount=80), memo=True)
    sai = phien._frame_cache[pipeline._KHOA_DELTA_TOC][2]
    _tam(_p(skin__textured_smoothing=36), memo=True)
    o = phien._frame_cache[pipeline._KHOA_DELTA_TOC]
    phien._frame_cache[pipeline._KHOA_DELTA_TOC] = (o[0], o[1], sai, o[3], o[4])
    p = _p(skin__textured_smoothing=70)
    ep = _tam(p, memo=True)
    d = np.abs(ep - _tam(p, memo=False)).max(axis=2) * 255
    assert float(d.max()) > 12.0 and int((d > 2).sum()) > 100, f'Δ sai không lệch thấy được ({float(d.max()):.2f}/255)'
    del phien._frame_cache[pipeline._KHOA_DELTA_TOC]


def test_truoc_son_trung_bit_va_khoa_doc_reduce_colour(phien, dem):
    mc = phien.caches[0]
    t = phien.t
    anh = np.array(mc.bgr, np.float32)
    m = MemoAnh()

    def mk(**sua):
        return _p(**{f'makeup__{k}': v for k, v in sua.items()}).makeup
    makeup.apply(anh, mc.face, mk(), t, mc, memo=m)
    for sua, trung in (({'lips__amount': 75}, True), ({'lips__color': [0.2, 0.2, 0.7]}, True),
                       ({'mascara__amount_l': 60}, True),
                       ({'lips__reduce_colour': 60}, False), ({'blush__amount_l': 70}, False)):
        d0 = dem['sculpt']
        co = makeup.apply(anh, mc.face, mk(**sua), t, mc, memo=m)
        assert dem['sculpt'] - d0 == (0 if trung else 1), f'{sua}: trúng/trượt sai'
        khong = makeup.apply(anh, mc.face, mk(**sua), t, mc)
        assert np.array_equal(co, khong), f'{sua}: «trước son» không trùng bit'
        makeup.apply(anh, mc.face, mk(), t, mc, memo=m)      # về nền
    # Đối chứng dương cho vế `reduce_colour`: nó đổi đầu ra thật (một khoá thiếu nó sẽ trả pixel cũ).
    assert not np.array_equal(makeup.apply(anh, mc.face, mk(lips__reduce_colour=60), t, mc),
                              makeup.apply(anh, mc.face, mk(), t, mc))


def test_khung_net_va_xuat_trung_bit_khi_memo_nong(phien, monkeypatch):
    s_net = pipeline.session_for(_ANH, _NET)
    s_net.unpin()
    p = _p(makeup__lips__amount=62, makeup__blush__amount_l=41)
    # Đường xuất (lõi `apply`, không phiên, không neo) và khung nét KHÔNG ô đệm — lúc hai memo còn lạnh.
    xuat_truoc = pipeline.apply(s_net.bgr, p, s_net.t, quality='exact', faces=s_net.faces, frame_cache={})
    net_truoc = s_net.render(p, khong_dem=True)
    _tam(_p(makeup__lips__amount=61), memo=True)             # hai memo nóng
    _tam(_p(makeup__lips__amount=62), memo=True)
    assert _o_tam(phien._frame_cache), 'memo khung tạm không được đổ — phép thử không canh gì'
    goi = []
    that = makeup.apply
    monkeypatch.setattr(makeup, 'apply', lambda *a, memo=None, **k: (goi.append(memo), that(*a, memo=memo, **k))[1])
    fc_xuat: dict = {}
    xuat_sau = pipeline.apply(s_net.bgr, p, s_net.t, quality='exact', faces=s_net.faces, frame_cache=fc_xuat)
    net_sau = s_net.render(p, khong_dem=True)
    jpg, meta = pipeline.render_preview(_ANH, pipeline._as_dict(p), _NET, chot=True)
    assert goi and all(m is None for m in goi), 'khung nét/xuất đi qua memo «trước son»'
    assert not _o_tam(s_net._frame_cache) and not _o_tam(fc_xuat), 'khung nét/xuất ghi ô memo khung tạm'
    assert np.array_equal(xuat_truoc, xuat_sau), 'đường xuất lệch bit khi memo khung tạm nóng'
    assert np.array_equal(net_truoc, net_sau), 'khung nét lệch bit khi memo khung tạm nóng'
    assert jpg and not meta.get('tuongTac')


def test_truoc_makeup_trung_bit_chuoi_da_mot_lan(phien, monkeypatch):
    """Làn R (26/09 sau 3.4): ô «trước makeup» (`da_muon` của khung tạm) — kéo BẤT KỲ thành phần makeup từ neo «trước da»:
    chuỗi da (làm mịn → tông) chạy ĐÚNG một lần, khung TRÙNG BIT khung không memo ở mọi nấc; đổi một thanh da (trong
    khoá) ⇒ trượt, chạy lại; khung nét không bao giờ ghi ô ấy (phép `test_khung_net_va_xuat_trung_bit_khi_memo_nong`)."""
    for k in _o_tam(phien._frame_cache):
        del phien._frame_cache[k]
    so = [0]
    that = freqsep.smooth_skin
    monkeypatch.setattr(freqsep, 'smooth_skin', lambda *a, **k: (so.__setitem__(0, so[0] + 1), that(*a, **k))[1])
    for ten, gia in (('lips__amount', (44, 52, 60)), ('blush__amount_l', (35, 45)), ('eyeliner__amount_l', (40, 50))):
        for v in gia:
            p = _p(**{f'makeup__{ten}': v})
            d0 = so[0]
            on = _tam(p, memo=True)
            chay = so[0] - d0
            # Đối chiếu: CÙNG khung với ô «trước makeup» vừa bị vứt (hai memo kia giữ nguyên) ⇒ chuỗi da tính lại.
            o = [k for k in phien._frame_cache if isinstance(k, tuple) and k[:1] == (pipeline._KHOA_DA_MUON_TAM,)]
            giu = {k: phien._frame_cache.pop(k) for k in o}
            d1 = so[0]
            off = _tam(p, memo=True)
            assert so[0] - d1 == 1, 'đối chiếu không tính lại chuỗi da — phép so không canh gì'
            phien._frame_cache.update(giu)
            # Cùng tiêu chí `test_doi_chung_duong_ngoai_khoa_thi_truot`: ô Δ tóc cộng lại Δ (vào + Δ) nên hai lượt dựng liền
            # nhau của CHÍNH một công thức đã lệch ~3e-5/255 ở vùng tóc dù không có ô này — trùng bit trước bước tóc.
            assert np.array_equal(on, off) or _lech(on, off) < 1e-3, f'{ten}={v}: «trước makeup» lệch {_lech(on, off):.6f}/255'
            assert chay == (1 if (ten, v) == ('lips__amount', 44) else 0), f'{ten}={v}: chuỗi da chạy {chay} lần'
    # Đối chứng dương: thanh da đổi (trong khoá) ⇒ trượt ô, chuỗi da chạy lại — và khung khác thật.
    d0 = so[0]
    khac = _tam(_p(makeup__lips__amount=60, skin__textured_smoothing=70), memo=True)
    assert so[0] - d0 == 1 and not np.array_equal(khac, _tam(_p(makeup__lips__amount=60), memo=True))
    assert any(isinstance(k, tuple) and k[:1] == (pipeline._KHOA_DA_MUON_TAM,) for k in phien._frame_cache)


def test_delta_toc_net_khong_dem_hai_lan(phien):
    """TAY-A11 (sổ cache phiên nói thật): tham chiếu Δ tóc của phiên NÉT chỉ sống suốt lượt dựng khung tạm — sau lượt
    dựng, `_frame_cache` của phiên tạm KHÔNG còn giữ nó ⇒ `nbytes()` của phiên tạm không đếm lại mảng của phiên nét.
    Đối chứng dương: gắn lại tham chiếu thì `nbytes()` phình đúng bằng mảng Δ ấy (thước thấy được thứ nó canh)."""
    s_net = pipeline.session_for(_ANH, _NET)
    s_net.unpin()
    _tam(_p(makeup__lips__amount=57), memo=True)
    assert pipeline._KHOA_TOC_NET not in phien._frame_cache, 'Δ tóc của phiên nét còn nằm trong phiên tạm sau lượt dựng'
    toc = s_net._omemo.toc
    assert toc is not None, 'tiền đề: phiên nét phải giữ Δ tóc'
    co = phien.nbytes()
    phien._frame_cache[pipeline._KHOA_TOC_NET] = toc
    try:
        assert phien.nbytes() > co, 'thước mù: gắn tham chiếu Δ nét mà nbytes không đổi'
    finally:
        phien._frame_cache.pop(pipeline._KHOA_TOC_NET, None)


def test_release_vut_memo_khung_tam(phien):
    _tam(_p(makeup__lips__amount=58), memo=True)
    _tam(_p(makeup__lips__amount=59), memo=True)
    assert _o_tam(phien._frame_cache)
    co = phien.nbytes()
    with pipeline._SESSION_LOCK:
        for k in [k for k, v in pipeline._SESSIONS.items() if v is phien]:
            pipeline._SESSIONS.pop(k)
    assert phien.release(), 'phiên tương tác không được đổ ruột'
    assert not _o_tam(phien._frame_cache) and phien.nbytes() < co


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    raise SystemExit(pytest.main([__file__, "-q"]))

