# -*- coding: utf-8 -*-
"""
B1 (19/09, feedback PRO-NEXT §4 B1) — KHUNG TƯƠNG TÁC khi kéo Da / Bóp mặt: `pipeline.render_tuong_tac`.

Hợp đồng canh ở đây (phía engine; phía app ở `check:dua` TUONG-01..06):
  · khung tạm dựng từ ĐIỂM NEO của phiên nét — gần khung nét cùng công thức thu cùng khổ (PSNR cao), và ĐỐI CHỨNG
    DƯƠNG ngay trong test: so với khung nét của giá trị KHÁC thì lệch rõ hơn hẳn (thước đo thấy được thứ nó đo);
  · cùng tỉ lệ khung với khung nét (lớp phủ/crop của app không lệch);
  · neo HẾT HẠN khi đầu vào trước điểm kéo đổi ⇒ None (app đi khung nét) — không bao giờ dựng khung tạm từ pixel của
    công thức cũ; khung nét của công thức mới nạp lại neo;
  · neo pending hết hạn khi số-đời LaMa tăng;
  · (làn Y, 25/09 — feedback sau 3.0 §2) kéo MÀU trên khung cháy vì công thức đi neo «TRƯỚC MÀU» (bậc ba), bản ≥ 4:
    E1 khung gần khung nét, đối chứng dương cả khung giá trị cũ lẫn công thức LUT · E2 đổi vá/mụn/nếp/phục hồi ⇒ lệch khoá
    · E3 pending + số-đời · E4 bản 3 ⇒ từ chối, không job LaMa · E5 khung nét trùng bit có/không ghi neo · E6 RAM;
  · KHÔNG dựng phiên trên đường kéo: thiếu phiên ấm ⇒ None, sổ phiên không mọc thêm ô;
  · neo được đếm vào `nbytes` và bị `clear()` dọn.
"""
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from retouch import pipeline, wrinkle  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

_ANH = Path(__file__).resolve().parents[2] / 'Demo/Ảnh Raw demo/BCPP_03062026_L3_8.JPG'
_NET, _TT = 900, 560
_CONG_THUC = {'color': {'temperature': 12, 'exposure': 0.15},
              'skin': {'textured_smoothing': 35},
              'blemish': {'blemish_amount': 40, 'dark_circles': 50},
              'makeup': {'lips': {'amount': 40}},
              'reshape': {'jaw_l': 60, 'jaw_r': 60},
              'pipeline_version': 3}


def _p(ban: int = 3, **sua) -> RetouchParams:
    d = {k: (dict(v) if isinstance(v, dict) else v) for k, v in _CONG_THUC.items()}
    d['pipeline_version'] = ban
    for duong, v in sua.items():
        g, k = duong.split('__')
        d.setdefault(g, {})[k] = v
    return RetouchParams.from_dict(d)


def _psnr(a: np.ndarray, b: np.ndarray) -> float:
    mse = float(((a.astype(np.float64) - b.astype(np.float64)) ** 2).mean())
    return 10.0 * np.log10(1.0 / max(mse, 1e-12))


def _net_thu(p: RetouchParams, shape) -> np.ndarray:
    s = pipeline.session_for(_ANH, _NET)
    khung = s.render(p)
    return cv2.resize(np.clip(khung, 0, 1), (shape[1], shape[0]), interpolation=cv2.INTER_AREA)


def _cho_lama(p: RetouchParams) -> None:
    for _ in range(60):
        s = pipeline.session_for(_ANH, _NET)
        wrinkle.clear_lama_pending()
        s.render(p)
        if not wrinkle.lama_pending():
            return
        import time
        time.sleep(0.25)


def test_lam_am_cham_ca_da_va_duoi(monkeypatch):
    """Idle warm must visit Skin, even when the current sharp portrait is cached. Otherwise the first
    Skin input still pays for lazy masks; warming only the downstream reshape does not warm Skin."""
    import types
    calls = []
    s = types.SimpleNamespace(unpin=lambda: None, faces=[object()], dang_am=0)
    monkeypatch.setattr(pipeline, "session_for", lambda *a, **k: s)
    def render(*a, **k):
        calls.append(k.get("truoc_da", False))
        return object()
    monkeypatch.setattr(pipeline, "render_tuong_tac", render)
    pipeline._lam_am_tuong_tac('/a.jpg', {}, 560, 900, 0)
    assert calls == [True, False], 'idle warm skipped the pre-Skin anchor'


def test_khung_tam_gan_khung_net_va_dung_ti_le():
    pipeline.drop_sessions()
    try:
        goc = _p()
        _cho_lama(goc)
        # Chưa làm ấm ⇒ đường kéo KHÔNG đứng chờ dựng phiên: None ngay (khung nét), lý do ghi rõ. Sau 3.0 §1: engine tự
        # dựng phiên nháp ở LUỒNG NỀN ⇒ khi luồng ấy xong, khung kéo kế tiếp có khung tạm (quãng rơi bị chặn).
        import time
        t0 = time.perf_counter()
        assert pipeline.render_tuong_tac(_ANH, _p(skin__textured_smoothing=55), _NET, _TT) is None
        assert time.perf_counter() - t0 < 0.5, 'đường kéo đứng chờ dựng phiên'
        assert pipeline._TT_TLS.ly_do == 'khong-phien-tam', 'biên lai phải nói VÌ SAO rơi (sau 3.0 §1)'
        pipeline._cho_tu_lam_am()
        assert any(getattr(v, 'tuong_tac', False) for v in pipeline._SESSIONS.values()), 'không tự làm ấm'
        assert pipeline.render_tuong_tac(_ANH, _p(skin__textured_smoothing=56), _NET, _TT) is not None, \
            'tự làm ấm xong mà khung kéo kế vẫn rơi'
        # Phiên ĐANG làm ấm (cầm khoá ~1,7 s lạnh) ⇒ khung kéo KHÔNG đứng chờ: None ngay, lý do `phien-tam-dang-am`.
        s_tt = next(v for v in pipeline._SESSIONS.values() if getattr(v, 'tuong_tac', False))
        s_tt.dang_am += 1
        with s_tt._lock:                       # giả lượt làm ấm đang cầm khoá
            import threading
            ra = {}
            th = threading.Thread(target=lambda: ra.update(
                v=pipeline.render_tuong_tac(_ANH, _p(skin__textured_smoothing=57), _NET, _TT), ly=pipeline._TT_TLS.ly_do))
            t1 = time.perf_counter(); th.start(); th.join(5.0)
            assert not th.is_alive() and time.perf_counter() - t1 < 0.5, 'khung kéo đứng chờ phiên đang làm ấm'
        s_tt.dang_am -= 1
        assert ra['v'] is None and ra['ly'] == 'phien-tam-dang-am', ra.get('ly')
        # Làm ấm lúc rảnh (route `/lam-am-tuong-tac`).
        _, meta = pipeline.render_preview(_ANH, pipeline._as_dict(goc), _TT, lam_am=True, tuong_tac=_NET)
        assert meta.get('lamAm') and meta.get('coNeo'), meta

        # Thanh Da dùng `skin_softening` (hiệu ứng thấy rõ trên ảnh kiểm; `textured_smoothing` quá tinh để đối chứng
        # dương phân biệt được ở 560 px — đo 19/09: 49,39 dB đúng vs 49,51 dB sai). PSNR đo trong HỘP MẶT: vùng duy
        # nhất hai thanh này đổi — đo cả khung là pha loãng tín hiệu bằng phông nền đứng yên.
        for duong, v, v_khac in (('skin__skin_softening', 80, 0), ('reshape__jaw_l', 20, 95)):
            p = _p(**{duong: v})
            ra = pipeline.render_tuong_tac(_ANH, p, _NET, _TT)
            assert ra is not None, f'{duong}: có neo + phiên ấm mà vẫn rơi'
            tam, s_tt, _treo = ra
            assert max(tam.shape[:2]) <= _TT + 1 < _NET
            net = pipeline.session_for(_ANH, _NET).render(p)
            assert abs(tam.shape[1] / tam.shape[0] - net.shape[1] / net.shape[0]) < 0.01, 'khung tạm lệch tỉ lệ khung nét'
            ys, xs = s_tt.boxes[0]
            mat = lambda a: a[ys, xs]  # noqa: E731
            dung = _psnr(mat(np.clip(tam, 0, 1)), mat(_net_thu(p, tam.shape)))
            # ĐỐI CHỨNG DƯƠNG: khung nét của giá trị khác (thanh đang kéo ở chỗ khác) phải xa hơn hẳn.
            sai = _psnr(mat(np.clip(tam, 0, 1)), mat(_net_thu(_p(**{duong: v_khac}), tam.shape)))
            assert dung >= 33.0, f'{duong}: khung tạm xa khung nét cùng công thức (PSNR {dung:.2f})'
            assert dung > sai + 1.0, f'{duong}: thước đo không phân biệt được (đúng {dung:.2f} · sai {sai:.2f})'
            # Nạp lại neo công thức gốc cho vế kế (khung nét của `p` vừa ghi đè neo).
            pipeline.session_for(_ANH, _NET).render(goc)
    finally:
        pipeline.drop_sessions()


def test_neo_het_han_khi_dau_vao_truoc_diem_keo_doi():
    pipeline.drop_sessions()
    try:
        goc = _p()
        _cho_lama(goc)
        pipeline.render_preview(_ANH, pipeline._as_dict(goc), _TT, lam_am=True, tuong_tac=_NET)
        keo = _p(skin__textured_smoothing=50)
        assert pipeline.render_tuong_tac(_ANH, keo, _NET, _TT) is not None
        # Đổi MÀU (trước điểm kéo Da): cả neo «trước da» lẫn ô chân dung sai. ĐỔI NGHĨA từ làn Y (25/09): bậc ba — neo
        # «trước màu» — dựng được khung tạm cho cú đổi màu ở bản ≥ 4 (các test `test_neo_truoc_mau_*` dưới); công thức kiểm
        # này là bản 3 (LaMa/phục hồi còn sau màu) nên bậc ba TỪ CHỐI ⇒ vẫn None, không dựng từ pixel của màu CŨ.
        mau = _p(color__exposure=0.45, skin__textured_smoothing=50)
        assert pipeline.render_tuong_tac(_ANH, mau, _NET, _TT) is None, 'dựng khung tạm từ pixel của màu CŨ'
        # Bậc «trước màu» không áp dụng cho bản < 4 ⇒ lý do là của bậc «trước da» (không đổ oan cho neo màu).
        assert pipeline._TT_TLS.ly_do in ('neo-lech-khoa', 'khong-neo'), pipeline._TT_TLS.ly_do
        s = pipeline.session_for(_ANH, _NET)
        s.unpin()
        assert s.diem_neo_cho(mau, truoc_da=True) is None
        assert pipeline._TT_TLS.ly_do == 'neo-lech-khoa', pipeline._TT_TLS.ly_do
        # Khung nét của công thức mới ⇒ neo mới ⇒ khung tạm quay lại.
        pipeline.session_for(_ANH, _NET).render(mau)
        assert pipeline.render_tuong_tac(_ANH, _p(color__exposure=0.45, skin__textured_smoothing=65),
                                         _NET, _TT) is not None
        # Neo PENDING + số-đời đã tăng ⇒ hết hạn (thiếu lớp LaMa vừa về). Kéo Da (ô chân dung trượt ⇒ chỉ còn neo).
        s = pipeline.session_for(_ANH, _NET)
        s.unpin()
        neo = s._omemo.truoc_da
        assert neo is not None
        s._omemo.truoc_da = (neo[0], neo[1], neo[2], True, wrinkle.lama_moc() - 1)
        assert s.diem_neo_cho(_p(color__exposure=0.45, skin__textured_smoothing=70)) is None
        assert pipeline._TT_TLS.ly_do == 'neo-lama-het-han', pipeline._TT_TLS.ly_do
        s._omemo.truoc_da = (neo[0], neo[1], neo[2], True, wrinkle.lama_moc())
        assert s.diem_neo_cho(_p(color__exposure=0.45, skin__textured_smoothing=70)) is not None
        # Neo được đếm vào nbytes, `clear()` dọn nó.
        co = s._omemo.nbytes()
        s._omemo.clear()
        assert s._omemo.truoc_da is None and s._omemo.nbytes() < co
    finally:
        pipeline.drop_sessions()


def _thu(a: np.ndarray, shape) -> np.ndarray:
    return cv2.resize(np.ascontiguousarray(np.clip(a, 0, 1), dtype=np.float32), (shape[1], shape[0]),
                      interpolation=cv2.INTER_AREA)


def test_neo_truoc_mau_keo_mau_tren_khung_chay(monkeypatch):
    """E1–E3 (làn Y, 25/09 — feedback sau 3.0 §2): khung nét CHÁY VÌ công thức (+2 EV, `kepMoi` quá trần 1 % của app ⇒ lớp
    LUT bị chặn) rồi kéo phơi sáng về 0,15 ⇒ khung tương tác đi neo «trước màu» (bản 6).
    Ngưỡng hiệu chỉnh trên chính ảnh kiểm (làn A `do10_fixture.json` + đo lại 25/09 trên mã này): hộp mặt PSNR 49,1 dB so
    khung nét thu cùng khổ; đối chứng dương khung nét giá trị CŨ 12,3 dB; công thức LUT (After + f_mới(B′) − f_cũ(B′),
    `lut_keo._ap` KHÔNG lượng tử khối — cận trên của lớp LUT) 45,4 dB, p99 11 so 4 của neo."""
    from retouch import lut_keo
    pipeline.drop_sessions()
    try:
        chay = _p(6, color__exposure=2.0)
        _, meta = pipeline.render_preview(_ANH, pipeline._as_dict(chay), _NET)
        assert meta.get('kepMoi', 0.0) >= 0.01, f"tiền đề: khung phải cháy VÌ công thức ({meta.get('kepMoi')})"
        _cho_lama(chay)
        pipeline.render_preview(_ANH, pipeline._as_dict(chay), _TT, lam_am=True, tuong_tac=_NET)
        s = pipeline.session_for(_ANH, _NET)
        s.unpin()

        # E1 · kéo về 0,15: khung tạm loại «trước màu», gần khung nét; ĐỐI CHỨNG DƯƠNG kép. Trạm vá cụm LaMa trước màu
        # (công thức có mụn 40 ⇒ trạm đủ điều kiện ở khung `draft=False`) KHÔNG được chạy ở khổ tạm — neo đã mang nó.
        from retouch import blemish
        keo = _p(6, color__exposure=0.15)

        def cam(*_a, **_k):
            raise AssertionError('vá cụm LaMa chạy ở khung tạm')

        from retouch import color as _color
        o_du_bi = (_color._MEMO.src, _color._MEMO.out)
        with monkeypatch.context() as m:
            m.setattr(blemish, 'va_cum_lon', cam)
            ra = pipeline.render_tuong_tac(_ANH, keo, _NET, _TT)
        assert ra is not None, f'kéo màu trên khung cháy mà rơi khung nét: {pipeline._TT_TLS.ly_do}'
        # Rà soát làn Y: khung «trước màu» không ghi đè ô màu DỰ BỊ toàn tiến trình (của đường xuất/tile, không đếm byte).
        assert (_color._MEMO.src, _color._MEMO.out)[0] is o_du_bi[0] and _color._MEMO.out is o_du_bi[1], \
            'khung tương tác «trước màu» ghi vào ô màu dự bị toàn tiến trình'
        assert s.diem_neo_cho(keo)[0] == 'truoc_mau'
        tam, s_tt, _treo = ra
        ys, xs = s_tt.boxes[0]
        mat = lambda a: a[ys, xs]  # noqa: E731
        net_cu = s.render(chay)
        b_phay = s.render(RetouchParams.from_dict({'reshape': _CONG_THUC['reshape'], 'pipeline_version': 6}),
                          khong_dem=True)
        f = lambda q: lut_keo._ap(b_phay, q, pipeline._tuning()).reshape(b_phay.shape)  # noqa: E731
        lut = net_cu + f(keo) - f(chay)
        that = _net_thu(keo, tam.shape)
        dung = _psnr(mat(np.clip(tam, 0, 1)), mat(that))
        sai = _psnr(mat(np.clip(tam, 0, 1)), mat(_thu(net_cu, tam.shape)))
        loi_lut = _psnr(mat(_thu(lut, tam.shape)), mat(that))
        assert dung >= 40.0, f'khung neo «trước màu» xa khung nét (PSNR {dung:.2f})'
        assert dung > sai + 10.0, f'thước đo không phân biệt được (đúng {dung:.2f} · khung giá trị cũ {sai:.2f})'
        assert dung > loi_lut + 2.0, f'công thức LUT không lộ lỗi trên khung cháy (neo {dung:.2f} · LUT {loi_lut:.2f})'

        # E2 · đổi đầu vào TRƯỚC màu ⇒ lệch khoá (và «trước da» cũng None); đổi màu + da/makeup vẫn có neo.
        for ten, sua in (('vá tay', {'heal__strokes': [{'points': [[0.5, 0.5], [0.52, 0.5]], 'radius': 0.01}]}),
                         ('mụn', {'blemish__blemish_amount': 60}), ('nếp', {'wrinkle__forehead': 30}),
                         ('phục hồi', {'restore__face_detail': 20})):
            q = _p(6, color__exposure=0.6, **sua)
            assert s.diem_neo_cho(q) is None, f'{ten}: neo «trước màu» của công thức cũ'
            assert pipeline._TT_TLS.ly_do.endswith('neo-mau-lech-khoa'), (ten, pipeline._TT_TLS.ly_do)
            assert s.diem_neo_cho(q, truoc_da=True) is None, ten
        assert s.diem_neo_cho(_p(6, color__exposure=0.6, skin__textured_smoothing=60))[0] == 'truoc_mau'

        # E3 · neo PENDING + số-đời LaMa đã tăng ⇒ hết hạn; số-đời chưa đổi ⇒ nhận, khai treo.
        neo = s._omemo.truoc_mau
        s._omemo.truoc_mau = (*neo[:3], True, wrinkle.lama_moc() - 1)
        assert s.diem_neo_cho(_p(6, color__exposure=0.6)) is None
        assert pipeline._TT_TLS.ly_do == 'neo-lama-het-han', pipeline._TT_TLS.ly_do
        s._omemo.truoc_mau = (*neo[:3], True, wrinkle.lama_moc())
        ra = s.diem_neo_cho(_p(6, color__exposure=0.6))
        assert ra is not None and ra[0] == 'truoc_mau' and ra[2] is True
    finally:
        pipeline.drop_sessions()


def test_neo_truoc_mau_tu_choi_ban_cu():
    """E4 (làn Y): bản 3 còn LaMa nếp (thanh > 50) + phục hồi SAU màu — khung tương tác chạy `draft=False` nên dựng từ neo
    «trước màu» là chạy LaMa ở khổ tạm. Từ chối trước khi dựng gì (lý do của bậc «trước da»), không job LaMa nào, và phiên nét
    bản cũ không giữ neo không ai dùng được."""
    pipeline.drop_sessions()
    try:
        cu = _p(3, wrinkle__forehead=70)
        _cho_lama(cu)
        pipeline.render_preview(_ANH, pipeline._as_dict(cu), _TT, lam_am=True, tuong_tac=_NET)
        s = pipeline.session_for(_ANH, _NET)
        s.unpin()
        assert s._omemo.truoc_mau is None, 'phiên nét bản 3 giữ neo «trước màu»'
        wrinkle.clear_lama_pending()
        truoc = set(wrinkle._TRAM.want)
        assert pipeline.render_tuong_tac(_ANH, _p(3, wrinkle__forehead=70, color__exposure=0.6), _NET, _TT) is None
        # Bậc «trước màu» không áp dụng cho bản < 4 ⇒ lý do là của bậc «trước da» (không đổ oan cho neo màu).
        assert pipeline._TT_TLS.ly_do in ('neo-lech-khoa', 'khong-neo'), pipeline._TT_TLS.ly_do
        assert not wrinkle.lama_pending() and set(wrinkle._TRAM.want) == truoc, 'khung bị từ chối vẫn xếp job LaMa'
    finally:
        pipeline.drop_sessions()


def test_neo_truoc_mau_khong_doi_khung_net_va_dem_ram(monkeypatch):
    """E5–E6 (làn Y): ghi neo không đổi một bit khung nét; neo là CHÍNH `mau.src` khi ô màu vừa xác nhận trùng byte (0 byte
    thêm), không thì được `nbytes` đếm; neo thu nhỏ loại «trước màu» được đếm; `clear()` và mất ghế chủ dọn neo."""
    import types
    pipeline.drop_sessions()
    try:
        p = _p(6, color__exposure=2.0)
        _cho_lama(p)
        s = pipeline.session_for(_ANH, _NET)
        s.unpin()

        def net_moi() -> np.ndarray:                  # dựng lại TRỌN chuỗi (không ô đệm khung nào trúng)
            s._portrait.clear()
            s._geom.clear()
            s._omemo.clear()
            return pipeline.session_for(_ANH, _NET).render(p)

        # E6 · 0 byte: neo trỏ vào bản chép nguồn của ô màu.
        neo = s._omemo.truoc_mau
        assert neo is not None and neo[1] is s._omemo.mau.src, 'neo giữ thêm một khung dù ô màu đã có bản trùng byte'
        co = s._omemo.nbytes()
        s._omemo.truoc_mau = (neo[0], np.array(neo[1]), *neo[2:])        # neo tự giữ khung (ô màu chưa xác nhận)
        assert s._omemo.nbytes() == co + neo[1].nbytes
        r = s.diem_neo_cho(_p(6, color__exposure=0.6), kich_thuoc=(300, 200))
        assert r[0] == 'truoc_mau' and r[1][0].shape == (200, 300, 3) and not r[1][0].flags.writeable
        assert s._omemo.nbytes() == co + neo[1].nbytes + r[1][0].nbytes, 'neo thu nhỏ «trước màu» không được đếm'
        s._omemo.clear()
        assert s._omemo.truoc_mau is None and s._omemo.neo_thu is None

        # E5 · khung nét trùng bit có / không ghi neo.
        a = net_moi()
        assert s._omemo.truoc_mau is not None
        with monkeypatch.context() as m:
            m.setattr(pipeline, 'khoa_truoc_mau', lambda *a, **k: None)
            b = net_moi()
        assert s._omemo.truoc_mau is None and np.array_equal(a, b), 'ghi neo «trước màu» đổi khung nét'

        # E6 · mất ghế chủ ô đệm (trần 2 chủ) ⇒ neo bị dọn cùng bộ ô.
        net_moi()
        assert s._omemo.truoc_mau is not None

        class _Chu:
            def __init__(self):
                self._geom = self._portrait = types.SimpleNamespace(clear=lambda: None)
                self._omemo = pipeline.OMemoPhien(('preview', 1, False))

        chu = [_Chu(), _Chu()]
        for c in chu:
            pipeline._claim_frame_caches(c)
        assert s._omemo.truoc_mau is None, 'phiên mất ghế chủ vẫn giữ neo «trước màu»'
    finally:
        pipeline.drop_sessions()


def test_phien_nhap_cung_anh_voi_phien_chu_khong_bi_tran_ram_vet():
    """Trần RAM tổng (masks.don_tran, bậc 2) vét ô lười của phiên KHÔNG-chủ. Phiên tương tác dựng khung bằng
    `khong_dem` nên không bao giờ giành ghế chủ ⇒ trước bản sửa bị vét mỗi giây (đo: gai 277–297 ms mỗi ~12 khung kéo
    Bóp mặt, `ramDonBac` 2). Nay: phiên NHÁP cùng ảnh với một phiên chủ tính như chủ; phiên nháp ảnh KHÁC thì không."""
    import weakref
    from collections import OrderedDict
    from retouch import masks

    class _P:
        def __init__(self, path, draft):
            self.path, self.draft, self._pins = path, draft, 0

    chu, tt, khac = _P('/a.jpg', False), _P('/a.jpg', True), _P('/b.jpg', True)
    # Phiên nháp CŨ cùng ảnh (khổ tạm trước khi đổi cỡ khung xem / lật bit chẵn-lẻ tuning), ít dùng hơn phiên tương
    # tác đang phục vụ cú kéo — review tích hợp 19/09 (R6): bản đầu che MỌI phiên nháp cùng đường dẫn.
    cu = _P('/a.jpg', True)
    cu_s, cu_o = pipeline._SESSIONS, list(pipeline._CACHE_OWNERS)
    try:
        pipeline._SESSIONS = OrderedDict([(('/a.jpg', 700, True), cu), (('/b.jpg', 560, True), khac),
                                          (('/a.jpg', 560, True), tt), (('/a.jpg', 900, False), chu)])
        pipeline._CACHE_OWNERS[:] = [weakref.ref(chu)]
        ids = masks._phien_chu()
        assert id(chu) in ids and id(tt) in ids, 'phiên tương tác của ảnh đang kéo bị coi là không-chủ'
        assert id(khac) not in ids, 'phiên nháp của ảnh KHÁC cũng được che — trần không còn dọn được gì'
        assert id(cu) not in ids, 'phiên nháp khổ CŨ cùng ảnh cũng được che — bậc 2 không bao giờ dọn được nó'
    finally:
        pipeline._SESSIONS = cu_s
        pipeline._CACHE_OWNERS[:] = cu_o


class _PhienGia:
    """Phiên GIẢ cho phép đo sổ LRU: đủ bề mặt `session_for` / `_lam_am_tuong_tac` chạm, không nạp ảnh, không model."""
    dung = []
    dang_am = 0

    def __init__(self, path, max_size=None, tuning=None, draft=False, nguon=None):
        self.path, self.max_size, self.draft = str(path), max_size, bool(draft)
        self._pins, self.faces, self.da_nha = 0, [object()], False
        _PhienGia.dung.append((self.path, max_size, self.draft))

    def warm(self):
        return self

    def release(self):
        self.da_nha = True
        return True

    def unpin(self):
        self._pins = max(0, self._pins - 1)

    def lam_am_tuong_tac(self, params):
        pass


def test_phien_tuong_tac_khong_an_ghe_phien_net(monkeypatch):
    """R2 (review tích hợp 19/09): lượt làm ấm tầng tương tác (route `/lam-am-tuong-tac`, gọi cho MỌI ảnh có mặt vừa
    mở) dựng phiên nháp khổ tạm. Bản đầu tính nó CHUNG trần đếm `_SESSION_LIMIT` ⇒ mỗi ảnh ăn hai ghế: ở trần 4
    (máy ≤ 16 GB), A → B (+ prefetch ảnh kế C) → A là phiên NÉT của A đã bị đuổi, dựng lạnh lại (đo 4,15 s so với
    0,30 s ấm). Nay phiên tương tác có trần RIÊNG (một ghế) — phiên nét giữ đủ bốn ghế."""
    from collections import OrderedDict
    NET, TT = 1800, 1116
    monkeypatch.setattr(pipeline, "Session", _PhienGia)
    monkeypatch.setattr(pipeline, "_SESSIONS", OrderedDict())
    monkeypatch.setattr(pipeline, "_SESSION_LIMIT", 4)
    monkeypatch.setattr(pipeline, "check_source", lambda path: ())
    monkeypatch.setattr(pipeline, "render_tuong_tac", lambda *a, **k: None)   # chưa có neo ⇒ nhánh `lam_am_tuong_tac`
    _PhienGia.dung = []

    def net(path):                          # một lượt /preview (hoặc prefetch) khổ nét: nhận phiên rồi nhả ghim
        pipeline.session_for(path, NET).unpin()

    def lam_am(path):                       # đúng đường app gọi lúc rảnh: POST /lam-am-tuong-tac
        _, meta = pipeline.render_preview(path, {}, TT, lam_am=True, tuong_tac=NET)
        assert meta.get("lamAm"), meta

    net("/a.jpg"); lam_am("/a.jpg"); net("/b.jpg")            # mở A, làm ấm A, prefetch B
    net("/b.jpg"); lam_am("/b.jpg"); net("/c.jpg")            # sang B, làm ấm B, prefetch C
    net("/a.jpg")                                             # quay lại A
    so_dung_a = sum(1 for k in _PhienGia.dung if k == ("/a.jpg", NET, False))
    assert so_dung_a == 1, f"phiên NÉT của A bị đuổi rồi dựng lạnh lại ({so_dung_a} lần dựng) — sổ: {list(pipeline._SESSIONS)}"
    tuong_tac = [k for k, v in pipeline._SESSIONS.items() if getattr(v, "tuong_tac", False)]
    assert tuong_tac == [("/b.jpg", TT, True)], f"trần phiên tương tác sai: {tuong_tac}"

    # Phiên nét vẫn đủ BỐN ghế khi có một phiên tương tác sống; ghế thứ năm của phiên nét đuổi phiên NÉT cũ nhất.
    net("/d.jpg")
    net_con = [k for k, v in pipeline._SESSIONS.items() if not getattr(v, "tuong_tac", False)]
    assert len(net_con) == 4 and ("/b.jpg", TT, True) in pipeline._SESSIONS, list(pipeline._SESSIONS)
    net("/e.jpg")
    net_con = [k for k, v in pipeline._SESSIONS.items() if not getattr(v, "tuong_tac", False)]
    assert len(net_con) == 4 and ("/b.jpg", NET, False) not in net_con, list(pipeline._SESSIONS)
    assert ("/b.jpg", TT, True) in pipeline._SESSIONS, "phiên nét mới đuổi nhầm phiên tương tác"


def test_neo_truoc_da_bo_khi_hop_mat_chong_nhau():
    """R5 (review tích hợp 19/09): mảnh neo của mặt i ≥ 1 cắt từ khung ĐANG GHI DẦN của vòng mặt nét ⇒ phần chồng
    lên hộp mặt trước mang pixel CUỐI của mặt ấy; dựng khung neo rồi vòng tương tác chạy lại đuôi của mặt 0 lên chúng
    = mịn/makeup hai lớp. Hộp chồng nhau ⇒ `diem_neo_cho` trả None (khung nét). Đối chứng dương: hộp rời ⇒ có neo,
    đúng từng mảnh."""
    import threading
    import types

    p = RetouchParams()

    class _Om:
        truoc_da = None

    class _Pc:
        def nhin(self, params, token):
            return None, False

    gia = types.SimpleNamespace(_lock=threading.RLock(), faces=[object(), object()], _token_cho=lambda params: None,
                                _portrait=_Pc(), _omemo=_Om())
    f0 = np.zeros((40, 60, 3), np.float32)

    def neo(hop0, hop1):
        m0 = np.full((hop0[0].stop - hop0[0].start, hop0[1].stop - hop0[1].start, 3), 0.25, np.float32)
        m1 = np.full((hop1[0].stop - hop1[0].start, hop1[1].stop - hop1[1].start, 3), 0.75, np.float32)
        gia._omemo.truoc_da = (pipeline.khoa_truoc_da(p, None), f0, ((hop0, m0), (hop1, m1)), False,
                               int(wrinkle.lama_moc()))
        return pipeline.Session.diem_neo_cho(gia, p)

    # Đối chứng dương — hai hộp RỜI: neo dựng đủ, từng mảnh đúng chỗ.
    ra = neo((slice(0, 20), slice(0, 20)), (slice(10, 30), slice(30, 50)))
    assert ra is not None and ra[0] == "truoc_da", ra
    assert float(ra[1][5, 5, 0]) == 0.25 and float(ra[1][15, 40, 0]) == 0.75 and float(ra[1][35, 55, 0]) == 0.0
    # Hộp CHỒNG nhau (mặt 1 lấn 5 px vào hộp mặt 0): không neo.
    assert neo((slice(0, 20), slice(0, 25)), (slice(10, 30), slice(20, 45))) is None, \
        "neo dựng từ mảnh mặt 1 mang pixel cuối của mặt 0 ở vùng chồng"


def test_neo_thu_dung_khoa_kich_thuoc_va_nha_ram():
    """Repeated drags reuse only a validated, same-source reduced anchor. Replacing that source,
    changing upstream parameters or size must not return the previous pixels."""
    import threading
    import types
    p = RetouchParams()
    om = pipeline.OMemoPhien(('preview', 120, False))
    gia = types.SimpleNamespace(_lock=threading.RLock(), faces=[object()], _token_cho=lambda p: None,
                               _portrait=types.SimpleNamespace(nhin=lambda *a: (None, False)), _omemo=om)
    base = np.zeros((80, 120, 3), np.float32)
    box = (slice(12, 66), slice(20, 90))
    patch = np.full((54, 70, 3), .4, np.float32)
    om.truoc_da = (pipeline.khoa_truoc_da(p, None), base, ((box, patch),), False, 0)
    get = lambda q=p, size=(60, 40): pipeline.Session.diem_neo_cho(gia, q, kich_thuoc=size)
    full = base.copy(); full[box] = patch
    a = get()[1]
    np.testing.assert_array_equal(a, cv2.resize(full, (60, 40), interpolation=cv2.INTER_AREA))
    assert not a.flags.writeable and get()[1] is a
    assert get(size=(30, 20))[1].shape == (20, 30, 3)
    assert get(RetouchParams.from_dict({'color': {'exposure': .3}})) is None
    om.truoc_da = (*om.truoc_da[:2], ((box, patch * 2),), False, 0)
    assert get()[1].max() > a.max(), 'new sharp source reused the old reduced anchor'
    assert om.nbytes() >= base.nbytes + patch.nbytes + a.nbytes
    om.clear()
    assert om.neo_thu is None and om.nbytes() == 0


def test_phien_tam_phai_sinh_tu_phien_net(monkeypatch):
    """Làn Z (25/09, feedback §1): lượt làm ấm dựng phiên tương tác PHÁI SINH từ phiên nét đang mở — bgr thu từ phiên
    nét (không giải mã lại), matte mi + trường toạ độ chuẩn hoá gieo từ memo nét (không chạy lại model). Canh:
      · khung tạm lệch khung của phiên GIẢI MÃ LẠI (đường cũ) trong trần ĐO ĐƯỢC, và thước thấy được một thay đổi thanh
        THẬT ở cùng vùng (đối chứng dương) — trần không phải một con số thả lỏng tới mức mù;
      · model mi KHÔNG chạy ở phiên phái sinh (đường cũ chạy 2 mắt), làm ấm nhanh hơn hẳn (tương đối, lỏng);
      · phiên nét KHÔNG bị đụng — khung nét trước/sau khi phái sinh + dựng khung tạm trùng từng bit."""
    import time
    from retouch import mascara
    pipeline.drop_sessions()
    try:
        goc = _p(makeup__mascara={'amount_l': 70, 'amount_r': 70})
        _cho_lama(goc)
        s_net = pipeline.session_for(_ANH, _NET)
        s_net.unpin()
        truoc = np.array(s_net.render(goc, khong_dem=True), copy=True)
        assert any(k.startswith('makeup:lash:') for mc in s_net.caches for k in mc._cache), \
            'phiên nét chưa có matte mi — phép thử không canh được phần gieo'
        chay_mi = []
        goc_run = mascara._run_matte
        monkeypatch.setattr(mascara, '_run_matte', lambda *a, **k: chay_mi.append(1) or goc_run(*a, **k))
        goc_sf = pipeline.session_for
        da80 = _p(makeup__mascara={'amount_l': 70, 'amount_r': 70}, skin__skin_softening=80)

        def dung(phai_sinh):
            with pipeline._SESSION_LOCK:
                cu = pipeline._SESSIONS.pop((str(_ANH), _TT, True), None)
            if cu is not None:
                cu.release()
            chay_mi.clear()
            with monkeypatch.context() as m:
                if not phai_sinh:           # đường cũ: gạt `nguon` ⇒ `_load` giải mã lại + tự chạy model
                    m.setattr(pipeline, 'session_for', lambda *a, nguon=None, **k: goc_sf(*a, **k))
                t0 = time.perf_counter()
                _, meta = pipeline.render_preview(_ANH, pipeline._as_dict(goc), _TT, lam_am=True, tuong_tac=_NET)
                ms = time.perf_counter() - t0
            assert meta.get('lamAm') and meta.get('coNeo'), meta
            s = pipeline._SESSIONS[(str(_ANH), _TT, True)]
            khung = [np.clip(pipeline.render_tuong_tac(_ANH, q, _NET, _TT, truoc_da=True)[0], 0, 1)
                     for q in (goc, da80)]
            mat, mi = np.zeros(s.bgr.shape[:2], bool), np.zeros(s.bgr.shape[:2], bool)
            mat[s.boxes[0]] = True
            ys, xs = s.boxes[0]
            for side in ('l', 'r'):
                x0, y0, x1, y1 = mascara.eye_box(s.caches[0].face, side)
                mi[max(0, ys.start + y0):ys.start + y1, max(0, xs.start + x0):xs.start + x1] = True
            return ms, len(chay_mi), (s.bgr.shape, s.meta['scale'], len(s.faces)), khung, mat, mi

        ms_g, mi_g, dang_g, (g, g_da), mat, mi = dung(False)
        ms_p, mi_p, dang_p, (p, _), _, _ = dung(True)
        # Phiên phái sinh KHÔNG mồi tấm chuẩn cổng tóc (dùng chung theo đường dẫn, khung nét/xuất cũng đọc) bằng bgr thu
        # hai lần của nó (rà soát làn Z). Đối chứng: phiên nét vẫn mồi bằng chính bgr của nó.
        moi = []
        with monkeypatch.context() as m:
            m.setattr(pipeline, 'gate_canvas_at', lambda path, frame=None, full_wh=None: moi.append(frame))
            pipeline._SESSIONS[(str(_ANH), _TT, True)].gate_canvas()
            s_net.gate_canvas()
        assert moi[0] is None and moi[1] is s_net.bgr, 'phiên phái sinh mồi tấm chuẩn dùng chung'
        assert dang_p == dang_g, f'phiên phái sinh khác khổ/scale/số mặt đường cũ: {dang_p} vs {dang_g}'
        assert mi_g == 2 and mi_p == 0, f'model mi chạy {mi_p} lần ở phiên phái sinh (đường cũ {mi_g})'
        h, w = g.shape[:2]

        def dem(a, b, vung=None, nguong=2.0):   # số px (trong `vung`) có kênh lệch > nguong/255
            d = np.abs(a - b).max(axis=2) * 255 > nguong
            return int((d if vung is None else d & vung).sum())

        def net(q):                             # khung NÉT cùng công thức thu về khổ tạm — thứ hiện khi buông tay
            return cv2.resize(np.clip(s_net.render(q, khong_dem=True), 0, 1), (w, h), interpolation=cv2.INTER_AREA)

        # (1) TRỰC TIẾP phái sinh vs đường cũ, cùng công thức. Đo 26/09 (559×373): 1 759 px > 2/255 (0,84 %), max
        #     48/255, 0 px ngoài hộp mặt — phần lớn ở hộp mắt (matte mi gieo). ĐỐI CHỨNG DƯƠNG cùng thước: mịn da
        #     0 → 80 trên chính đường cũ lệch 15 679 px — gấp bội trần (thước không mù).
        n, mx = dem(p, g), float(np.abs(p - g).max() * 255)
        assert n <= 2500 and mx <= 64.0, f'phái sinh lệch đường cũ {n} px > 2/255, max {mx:.1f}/255'
        assert dem(g, g_da) > 4 * 2500, f'thước không thấy mịn da 0 → 80: {dem(g, g_da)} px'
        # (2) Không XA khung nét hơn đường cũ — ở hộp mắt (matte mi) và hộp mặt (trường gieo). Đo: mắt 552 vs 1 121,
        #     mặt 3 993 vs 4 790 px > 2/255: model mi chạy trên hộp mắt ~34 px (phóng lên 768) của đường cũ còn xa nét
        #     hơn cả khung nét TẮT mascara. Đối chứng dương: khung nét tắt mascara xa hơn hẳn ở mắt (px > 8: 496 vs 84).
        n_goc, n_mi0 = net(goc), net(_p(makeup__mascara={'amount_l': 0, 'amount_r': 0}))
        assert dem(p, n_goc, mi) <= dem(g, n_goc, mi) and dem(p, n_goc, mat) <= dem(g, n_goc, mat), \
            'phiên phái sinh đưa khung tạm XA khung nét hơn đường cũ'
        assert dem(p, n_mi0, mi, 8) > 3 * max(dem(p, n_goc, mi, 8), 20), 'thước so-nét không thấy mascara tắt'
        # (3) Nhanh hơn hẳn (tương đối, lỏng — máy dùng chung): đo ảnh Boss, lượt đầu mỗi ảnh 3,29 → 0,92 s.
        assert ms_p < 0.6 * ms_g, \
            f'làm ấm phái sinh {ms_p * 1000:.0f} ms không nhanh hơn hẳn đường cũ {ms_g * 1000:.0f} ms'
        # (4) Phiên nét không bị đụng.
        assert np.array_equal(s_net.render(goc, khong_dem=True), truoc), 'phái sinh làm đổi khung NÉT'
    finally:
        pipeline.drop_sessions()


def test_moi_ghe_sau_khung_net_cua_anh_co_mat(monkeypatch):
    """Làn R (26/09, feedback sau 3.3 §A2): khung NÉT «after» ĐẦU của ảnh có mặt vừa mở/quay lại mồi ghế tương tác ngay
    (đổi ảnh rồi kéo ngay không còn chờ 500 ms rảnh của app / cú kéo đầu). Chỉ khi app đã từng xin khổ tạm cho khổ nét
    này; không với khung phụ (Before/B′/ảnh kế tiếp đều `khong_dem`), khung hỏi LaMa, khung nét sau của cùng ảnh, hay khi
    ghế đã là của ảnh này."""
    goi = []
    monkeypatch.setattr(pipeline, '_tu_lam_am', lambda path, p, net, kho: goi.append((str(path), net, kho)))
    monkeypatch.setattr(pipeline, '_KHO_TT', {})
    pipeline.drop_sessions()
    try:
        q = pipeline._as_dict(_p())
        khac = lambda: pipeline._ANH_NET.__setitem__(0, '/anh-khac.jpg')  # noqa: E731 — vừa đổi từ ảnh khác sang
        khac()
        pipeline.render_preview(_ANH, q, _NET)
        assert goi == [], 'mồi ghế khi app chưa từng xin khổ tạm (engine không được bịa khổ)'
        pipeline._KHO_TT[_NET] = _TT
        khac()
        pipeline.render_preview(_ANH, q, _NET, khong_dem=True)
        pipeline.render_preview(_ANH, q, _NET, hoi_lama=True)
        assert goi == [], f'khung phụ/hỏi LaMa mồi ghế: {goi}'
        pipeline.render_preview(_ANH, q, _NET)
        # đối chứng dương (một hay hai lời gọi — trước và sau khung nét; `_tu_lam_am` thật khử trùng theo `_TU_AM`)
        assert goi and set(goi) == {(str(_ANH), _NET, _TT)}, goi
        goi.clear()
        pipeline.render_preview(_ANH, q, _NET)
        assert goi == [], 'khung nét thứ hai của cùng ảnh vẫn mồi'
        # Ảnh QUAY LẠI (phiên nét còn trong sổ) ⇒ mồi TRƯỚC khung nét (song song): khung nét ném giữa chừng vẫn đã mồi.
        khac()
        with monkeypatch.context() as m:
            def hong(*_a, **_k):
                raise RuntimeError('khung nét hỏng')
            m.setattr(pipeline, '_render_preview_than', hong)
            try:
                pipeline.render_preview(_ANH, q, _NET)
            except RuntimeError:
                pass
        assert set(goi) == {(str(_ANH), _NET, _TT)}, f'ảnh quay lại không mồi trước khung nét: {goi}'
        goi.clear()
        pipeline.render_preview(_ANH, q, _TT, lam_am=True, tuong_tac=_NET)   # ghế nay của ảnh này
        khac()
        pipeline.render_preview(_ANH, q, _NET)
        assert goi == [], 'ghế đã là của ảnh này mà vẫn mồi'
    finally:
        pipeline._ANH_NET[0] = None
        pipeline.drop_sessions()


def test_tu_lam_am_anh_roi_man_khong_cuop_ghe():
    """Làn R: phiên tự làm ấm chỉ vào ghế nếu ảnh còn đang hiện — `session_for(con_hieu_luc=)` hỏi DƯỚI khoá sổ ngay trước
    lúc đuổi ghế. Hết hiệu lực ⇒ `HetHieuLuc`, ghế cũ nguyên, không kẹt cờ single-flight; đối chứng dương: còn hiệu lực ⇒
    phiên mới vào ghế, ghế cũ bị đuổi."""
    pipeline.drop_sessions()
    try:
        q = _p()
        _cho_lama(q)
        pipeline.render_preview(_ANH, pipeline._as_dict(q), _TT, lam_am=True, tuong_tac=_NET)
        cu = (str(_ANH), _TT, True)
        assert cu in pipeline._SESSIONS
        moi = _TT + 40
        s_net = pipeline.session_for(_ANH, _NET)
        try:
            import pytest
            with pytest.raises(pipeline.HetHieuLuc):
                pipeline.session_for(_ANH, moi, draft=True, tuong_tac=True, nguon=s_net, con_hieu_luc=lambda: False)
        finally:
            s_net.unpin()
        assert cu in pipeline._SESSIONS and (str(_ANH), moi, True) not in pipeline._SESSIONS, 'ảnh rời màn cướp ghế'
        assert (str(_ANH), moi, True) not in pipeline._DANG_DUNG, 'kẹt cờ single-flight'
        # Cả đường thật: `_tu_lam_am` khi ảnh đang hiện là ảnh KHÁC ⇒ ghế giữ nguyên.
        pipeline._ANH_NET[0] = '/anh-khac.jpg'
        pipeline._tu_lam_am(_ANH, q, _NET, moi)
        pipeline._cho_tu_lam_am()
        assert cu in pipeline._SESSIONS and (str(_ANH), moi, True) not in pipeline._SESSIONS
        pipeline._ANH_NET[0] = str(_ANH)                               # đối chứng dương
        pipeline._tu_lam_am(_ANH, q, _NET, moi)
        pipeline._cho_tu_lam_am()
        assert (str(_ANH), moi, True) in pipeline._SESSIONS and cu not in pipeline._SESSIONS
    finally:
        pipeline._ANH_NET[0] = None
        pipeline.drop_sessions()


def test_phien_phai_sinh_phan_tich_luoi_trung_bit():
    """Làn R: phiên PHÁI SINH không phân tích sẵn lúc `warm()` (tóc con + mụn = 88 % giá dựng ghế trên ảnh B của ma trận);
    công thức cần thì vòng mặt tự tính (`_PhanTichLuoi`) — khung TRÙNG BIT khung của phiên đã phân tích sẵn. Đối chứng:
    phiên thường vẫn phân tích lúc `warm()`."""
    from retouch import analyzer
    pipeline.drop_sessions()
    try:
        s_net = pipeline.session_for(_ANH, _NET)
        co = lambda s: any(k.startswith(analyzer._CACHE_KEY) for mc in s.caches for k in mc._cache)  # noqa: E731
        luoi = pipeline.Session(_ANH, _TT, draft=True, nguon=s_net).warm()
        hang = pipeline.Session(_ANH, _TT, draft=True, nguon=s_net).warm()
        for mc in hang.caches:
            analyzer.analyze(mc.bgr, mc.face, hang.t, mc)
        s_net.unpin()
        assert not co(luoi), 'phiên phái sinh vẫn phân tích lúc warm()'
        assert co(pipeline.Session(_ANH, _TT, draft=True).warm()), 'phiên thường thôi phân tích lúc warm()'
        q = _p(blemish__blemish_amount=40)
        assert np.array_equal(luoi.render(q, khong_dem=True), hang.render(q, khong_dem=True)), 'phân tích lười ≠ hăng'
        assert co(luoi), 'công thức cần phân tích mà vòng mặt không tự tính'
    finally:
        pipeline.drop_sessions()


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))


def test_tu_lam_am_chi_duong_keo_va_anh_co_mat(monkeypatch):
    """Rà soát cuối 3.2: phiên nháp thiếu thì CHỈ đường kéo của ảnh CÓ MẶT được tự làm ấm. (1) Lượt làm ấm (`lam_am=True`)
    của ảnh đã rời màn mà bắn lại `_tu_lam_am` là cướp ghế duy nhất của ảnh đang kéo. (2) Ảnh không mặt: phiên nháp không
    bao giờ dùng được (`mat-lech`), dựng nó chỉ đuổi phiên của ảnh chân dung. Đối chứng dương: ảnh có mặt, đường kéo ⇒ gọi."""
    import types
    goi = []
    monkeypatch.setattr(pipeline, "_tu_lam_am", lambda *a, **k: goi.append(a[0]))
    monkeypatch.setattr(pipeline, "check_source", lambda path: ())
    mat = {"/co-mat.jpg": [object()], "/khong-mat.jpg": []}
    monkeypatch.setattr(pipeline, "_phien_neu_co", lambda path, kho, draft, **k: None if draft else
                        types.SimpleNamespace(faces=mat[str(path)], unpin=lambda: None))
    p = _p()
    assert pipeline.render_tuong_tac("/co-mat.jpg", p, _NET, _TT) is None and goi == ["/co-mat.jpg"], goi
    goi.clear()
    assert pipeline.render_tuong_tac("/co-mat.jpg", p, _NET, _TT, lam_am=True) is None and goi == [], \
        'lượt làm ấm bắn lại tự làm ấm'
    assert pipeline.render_tuong_tac("/khong-mat.jpg", p, _NET, _TT) is None and goi == [], \
        'ảnh không mặt dựng phiên nháp vô dụng'


def test_moi_tang_mau_sau_khung_net_chay(monkeypatch):
    """Làn R (26/09 sau 3.4): khung NÉT cháy VÌ công thức (`kepMoi` ≥ trần lớp LUT của app) + ghế tương tác sẵn ⇒ engine dựng
    thử MỘT khung tạm bậc ba («trước màu») ở luồng nền — khung đầu của cú kéo màu tới không trả phí lần đầu (thu neo, tấm
    vá viền, mask lười). Đối chứng âm: dưới trần ⇒ không mồi; một lần mỗi neo; `chi_mau` ép đúng bậc ba."""
    pipeline.drop_sessions()
    try:
        chay = _p(6, color__exposure=2.0)
        pipeline.render_preview(_ANH, pipeline._as_dict(chay), _NET)
        _cho_lama(chay)
        pipeline.render_preview(_ANH, pipeline._as_dict(chay), _TT, lam_am=True, tuong_tac=_NET)
        goi = []
        that = pipeline.render_tuong_tac
        monkeypatch.setattr(pipeline, 'render_tuong_tac',
                            lambda *a, **k: (goi.append(bool(k.get('chi_mau'))), that(*a, **k))[1])
        monkeypatch.setattr(pipeline, '_AM_MAU_DA', {})
        monkeypatch.setattr(pipeline, '_KEP_TRAN_APP', 2.0)
        pipeline.render_preview(_ANH, pipeline._as_dict(chay), _NET, chot=True)
        pipeline._cho_tu_lam_am()
        assert goi == [], f'dưới trần mà vẫn mồi: {goi}'
        monkeypatch.setattr(pipeline, '_KEP_TRAN_APP', 0.01)
        pipeline.render_preview(_ANH, pipeline._as_dict(chay), _NET, chot=True)
        pipeline._cho_tu_lam_am()
        assert goi == [True], goi
        s = pipeline.session_for(_ANH, _NET)
        s.unpin()
        assert s._omemo.neo_thu is not None and s._omemo.neo_thu[0] == 'truoc_mau', 'lượt mồi không đi bậc «trước màu»'
        pipeline.render_preview(_ANH, pipeline._as_dict(chay), _NET, chot=True)
        pipeline._cho_tu_lam_am()
        assert goi == [True], f'mồi lại cùng một neo: {goi}'
        assert s.diem_neo_cho(chay)[0] == 'chan_dung' and s.diem_neo_cho(chay, chi_mau=True)[0] == 'truoc_mau'
    finally:
        pipeline.drop_sessions()
