#!/usr/bin/env python3
"""
GATE «KÉO TRỰC TIẾP TRÊN ẢNH» (TAT) — HM-RT-09. Gom trong `npm run check:retouch:tat`.

NĂM VIỆC, MỖI VIỆC MỘT CÁCH HỎNG CÓ THẬT:

  A · TRỌNG SỐ DẢI = HỆ SỐ THẬT CỦA `hsl()`. TAT khoá «dải lớn nhất dưới con trỏ»; nếu phép chọn dải của
      TAT là một bản chép (hay một ước lượng «gần cam») thì có ngày nó khoá dải X trong khi thanh trượt
      thật đổi dải Y. Canh bằng HÀNH VI chứ không bằng đọc mã: với thanh Saturation của dải b đặt s, `hsl()`
      nhân S của pixel với đúng `1 + s·w_b` ⇒ đo lại trên 4 000 màu ngẫu nhiên. Đối chứng dương mỗi lượt:
      lệch trọng số một dải (bản «chép sai» giả) ⇒ phép so bắt. `hsl()` sau khi tách `_dai_cua` TRÙNG BIT
      bản đóng băng của thân cũ (ngay dưới).
  B · ĐỐI CHỨNG DƯƠNG CỦA ĐẶC TẢ: ảnh 8 ô tâm dải ⇒ chọn đúng 8/8; ô xám ⇒ không dải (không khoá gì).
  C · LẤY Ở ĐẦU VÀO CỦA BƯỚC, KHÔNG PHẢI ẢNH GỐC HAY ẢNH ĐANG HIỆN: đường cong kênh G đẩy một ô cam sang
      dải vàng ⇒ TAT phải chọn VÀNG (đúng dải mà `hsl()` sẽ đổi); ba điểm cắt của đường cong (trước đường
      RGB · trước ba đường kênh · đầu vào HSL) khớp dựng tay bằng `spline`.
  D · MƯỢN MEMO PHIÊN = SỐ CỦA PIPELINE. Sau một `render_preview` thật (chụp đầu vào `apply_tone` ngay trong
      `color.apply`), 10 điểm ngẫu nhiên: giá trị «trước đường cong» khớp ±1/255 (đặc tả) — thật ra trùng
      tới làm tròn. Đối chứng ÂM quan trọng nhất: đổi Exposure mà khung nét chưa về ⇒ KHÔNG được đọc memo
      cũ (`nguon` = "tinh", số theo Exposure mới). Mượn chỉ ĐỌC: khoá/ô memo không đổi sau lượt hỏi.
  E · Route `POST /tat/pick` qua HTTP thật + cờ `/health` `tatPick`; 400/404; ngoài ảnh ⇒ ok:false.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_tat.py -q
"""
from __future__ import annotations

import json
import sys
import threading
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
for p in (str(ROOT), str(ROOT / "server")):
    if p not in sys.path:
        sys.path.insert(0, p)

from retouch import color, core, lay_mau, tonecurve  # noqa: E402
from retouch.params import HSLParams, RetouchParams  # noqa: E402


def _mau_ngau_nhien(n: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    return rng.random((n, 1, 3), dtype=np.float32)


# =================================================================================================
# A · trọng số dải = hệ số thật của hsl()
# =================================================================================================


def _he_so_sat(v: np.ndarray, dai: str, s: float) -> np.ndarray:
    """(S_ra / S_vào − 1) / s của từng pixel khi CHỈ thanh Saturation của `dai` = s·100."""
    p = HSLParams()
    getattr(p, dai).saturation = s * 100.0
    ra = tonecurve.hsl(v, p)
    s_vao = cv2.cvtColor(np.clip(v, 0, 1), cv2.COLOR_BGR2HSV)[..., 1]
    s_ra = cv2.cvtColor(ra, cv2.COLOR_BGR2HSV)[..., 1]
    return (s_ra / np.maximum(s_vao, 1e-6) - 1.0) / s, s_vao, s_ra


def _lech_he_so(w: np.ndarray, v: np.ndarray) -> float:
    lech = 0.0
    for k, dai in enumerate(tonecurve.HSL_BANDS):
        he, s_vao, s_ra = _he_so_sat(v, dai, -0.5)          # âm: không bao giờ chạm trần 1,0
        dung = s_vao > 0.05                                  # S nhỏ: phép chia khuếch đại làm tròn HSV
        lech = max(lech, float(np.abs(he[dung] - w[..., k][dung]).max()))
    return lech


def test_trong_so_la_he_so_that_cua_hsl():
    v = _mau_ngau_nhien(4000, 1)
    w = tonecurve.hsl_trong_so(v)
    assert w.shape == (4000, 1, 8) and (w >= 0).all()
    hsv = cv2.cvtColor(v, cv2.COLOR_BGR2HSV)
    _idx, guard = tonecurve._dai_cua(hsv[..., 0], hsv[..., 1])
    assert np.allclose(w.sum(-1), guard, atol=1e-6)          # tổng = cửa chặn trung tính (≤ 1)
    assert _lech_he_so(w, v) < 2e-3


def test_doi_chung_trong_so_chep_sai_bi_bat():
    """Bản «chép sai» giả: trọng số lệch một dải (idx + 1) ⇒ phép so hệ số phải bắt (lệch lớn)."""
    v = _mau_ngau_nhien(4000, 2)
    sai = np.roll(tonecurve.hsl_trong_so(v), 1, axis=-1)
    assert _lech_he_so(sai, v) > 0.3


def _hsl_than_cu(bgr: np.ndarray, p: HSLParams) -> np.ndarray:
    """Thân `hsl()` NGUYÊN VĂN trước HM-RT-09 (chỉ số dải + cửa chặn viết tại chỗ) — mốc trùng bit."""
    T = tonecurve
    bands = [getattr(p, b) for b in T.HSL_BANDS]
    hue_v = [float(np.clip(b.hue, -100.0, 100.0)) / 100.0 for b in bands]
    sat_v = [float(np.clip(b.saturation, -100.0, 100.0)) / 100.0 for b in bands]
    lum_v = [float(np.clip(b.luminance, -100.0, 100.0)) / 100.0 for b in bands]
    tab_hue = T._band_table(hue_v) if any(hue_v) else None
    tab_sat = T._band_table(sat_v) if any(sat_v) else None
    tab_lum = T._band_table(lum_v) if any(lum_v) else None

    def band(a):
        hsv = cv2.cvtColor(np.clip(a, 0.0, 1.0), cv2.COLOR_BGR2HSV)
        H, S, V = hsv[..., 0], hsv[..., 1], hsv[..., 2]
        idx = np.minimum((H * (T._HUE_N / 360.0)).astype(np.int32), T._HUE_N - 1)
        t = np.clip(S * (1.0 / T._HSL_NEUTRAL_S), 0.0, 1.0)
        guard = t * t * (3.0 - 2.0 * t)
        if tab_hue is not None:
            hsv[..., 0] = np.mod(H + tab_hue.take(idx) * (T._HUE_MAX_DEG * guard), 360.0)
        if tab_sat is not None:
            hsv[..., 1] = np.clip(S * (1.0 + tab_sat.take(idx) * guard), 0.0, 1.0)
        if tab_lum is not None:
            hsv[..., 2] = np.clip(V * np.exp2(tab_lum.take(idx) * (T._LUM_STOPS * guard)), 0.0, 1.0)
        return np.clip(cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR), 0.0, 1.0)

    return core.pmap(band, bgr)


def test_hsl_trung_bit_than_cu():
    rng = np.random.default_rng(9)
    img = rng.random((300, 400, 3), dtype=np.float32)
    for _ in range(6):
        p = HSLParams()
        for b in tonecurve.HSL_BANDS:
            if rng.random() < 0.6:
                d = getattr(p, b)
                d.hue, d.saturation, d.luminance = (float(rng.integers(-100, 101)) for _ in range(3))
        moi, cu = tonecurve.hsl(img, p), _hsl_than_cu(img, p)
        assert moi.dtype == cu.dtype and moi.tobytes() == cu.tobytes()


# =================================================================================================
# B · 8 ô tâm dải
# =================================================================================================


def _tam_o(s: float = 0.8) -> np.ndarray:
    o = [cv2.cvtColor(np.full((40, 40, 3), (h, s, 0.7), np.float32), cv2.COLOR_HSV2BGR)
         for h in tonecurve.HSL_CENTERS]
    o.append(np.full((40, 40, 3), 0.5, np.float32))
    return np.concatenate(o, axis=1)


def test_tam_o_tam_dai_chon_dung_8_tren_8():
    img = _tam_o()
    rp = RetouchParams()
    chon = [lay_mau.mau_tat(img, rp, (k * 40 + 20) / img.shape[1], 0.5, 0.01)["dai"] for k in range(9)]
    assert chon == list(tonecurve.HSL_BANDS) + [None], chon


def test_o_nhat_duoi_nguong_la_trung_tinh():
    """S 0,015 (dưới «sat ≤ 0,02» của Compositor) ⇒ không dải; S 0,05 ⇒ có dải."""
    rp = RetouchParams()
    nhat = cv2.cvtColor(np.full((20, 20, 3), (30.0, 0.015, 0.6), np.float32), cv2.COLOR_HSV2BGR)
    vua = cv2.cvtColor(np.full((20, 20, 3), (30.0, 0.05, 0.6), np.float32), cv2.COLOR_HSV2BGR)
    assert lay_mau.mau_tat(nhat, rp, 0.5, 0.5, 0.05)["dai"] is None
    assert lay_mau.mau_tat(vua, rp, 0.5, 0.5, 0.05)["dai"] == "orange"


# =================================================================================================
# C · lấy ở đầu vào của bước
# =================================================================================================


def test_dai_lay_sau_duong_cong():
    """Ô hue 42° (cam) + đường cong kênh G nhấc mạnh ⇒ đầu vào HSL ngả vàng ⇒ TAT chọn VÀNG — đúng dải
    `hsl()` sẽ đổi. Đối chứng: không đường cong ⇒ cam."""
    o = cv2.cvtColor(np.full((30, 30, 3), (42.0, 0.85, 0.75), np.float32), cv2.COLOR_HSV2BGR)
    goc = RetouchParams()
    cong = RetouchParams.from_dict({"curve": {"g": [0.0, 0.0, 0.4, 0.75, 1.0, 1.0]}})
    assert lay_mau.mau_tat(o, goc, 0.5, 0.5, 0.05)["dai"] == "orange"
    kq = lay_mau.mau_tat(o, cong, 0.5, 0.5, 0.05)
    vao = tonecurve.apply_tone(o, cong.levels, cong.curve)
    w = tonecurve.hsl_trong_so(vao).reshape(-1, 8).mean(0)
    assert kq["dai"] == "yellow" == tonecurve.HSL_BANDS[int(np.argmax(w))], kq


def test_ba_diem_cat_cua_duong_cong():
    """Ô phẳng: trước đường RGB = Levels(v); trước ba đường kênh = đường RGB(Levels(v)); đầu vào HSL =
    đường kênh(…). Dựng tay bằng `tonecurve.spline`, sai ≤ 1e-4 (bảng 65 536 nấc)."""
    bgr = np.array([0.30, 0.45, 0.62], np.float32)            # B, G, R
    o = np.broadcast_to(bgr, (20, 20, 3)).copy()
    p = RetouchParams.from_dict({"levels": {"in_black": 20, "in_white": 240, "gamma": 1.2},
                                 "curve": {"rgb": [0, 0, 0.5, 0.62, 1, 1], "r": [0, 0, 0.6, 0.4, 1, 1]}})
    assert tonecurve.levels_touched(p.levels)                 # khoá JSON đúng tên — không «đồng nhất giả»
    kq = lay_mau.mau_tat(o, p, 0.5, 0.5, 0.05)
    lv = tonecurve._levels_map(bgr.astype(np.float64), p.levels)
    assert np.abs(lv - bgr).max() > 0.02
    rgb = tonecurve.spline(p.curve.rgb, lv)
    r_ra = tonecurve.spline(p.curve.r, rgb[2:3])[0]
    assert np.allclose(kq["truocCurve"]["rgb"], lv[::-1], atol=1e-4), (kq, lv)
    assert np.allclose(kq["truocCurve"]["kenh"], rgb[::-1], atol=1e-4), (kq, rgb)
    assert np.allclose(kq["truocHsl"], [r_ra, rgb[1], rgb[0]], atol=1e-4), kq
    # Đối chứng: không Levels, không đường cong ⇒ ba điểm cắt = chính ô.
    k0 = lay_mau.mau_tat(o, RetouchParams(), 0.5, 0.5, 0.05)
    assert k0["truocCurve"]["rgb"] == k0["truocCurve"]["kenh"] == k0["truocHsl"] == [0.62, 0.45, 0.3]


def test_doan_camera_raw_tinh_dung_nhu_color_apply():
    """Raw chạm + không phiên ⇒ tự tính đoạn đúng lời gọi của `color.apply` (so với chụp đầu vào
    `apply_tone` trong một lời gọi `color.apply` THẬT)."""
    rng = np.random.default_rng(4)
    img = cv2.GaussianBlur(rng.random((120, 160, 3), dtype=np.float32), (0, 0), 6)
    p = RetouchParams.from_dict({"color": {"exposure": 0.6, "highlights": -40, "clarity": 30, "tint": 12}})
    cho = {}
    goc = tonecurve.apply_tone

    def bat(bgr, lv, cv_):
        cho["vao"] = np.array(bgr, copy=True)
        return goc(bgr, lv, cv_)

    tonecurve.apply_tone = bat
    try:
        color.apply(img, p.color, levels=p.levels, curve=p.curve, hsl=p.hsl, selective=p.selective,
                    grade=p.grading, calibration=p.calibration)
    finally:
        tonecurve.apply_tone = goc
    for x, y in ((0.2, 0.3), (0.7, 0.6), (0.5, 0.5)):
        kq = lay_mau.mau_tat(img, p, x, y, 0.02)
        assert kq["nguon"] == "tinh"
        muc = lay_mau._o_tron(cho["vao"], x, y, 0.02).mean(0)[::-1]
        assert np.abs(np.asarray(kq["truocCurve"]["rgb"]) - muc).max() < 1e-5


# =================================================================================================
# D · mượn memo của phiên = số của pipeline
# =================================================================================================


#: Khổ nét của phiên trong phép thử mượn memo — cố ý KHÁC `PREVIEW_MAX` (xem `_doan_cua_phien`).
KHO_NET = 1200


def test_muon_memo_phien_khop_pipeline_that(tmp_path):
    from retouch import pipeline

    rng = np.random.default_rng(12)
    img = cv2.GaussianBlur(rng.random((600, 900, 3), dtype=np.float32), (0, 0), 9)
    img = (np.clip(img * 1.4 - 0.2, 0, 1) * 255).astype(np.uint8)
    f = tmp_path / "t.png"
    cv2.imwrite(str(f), img)
    params = {"color": {"exposure": 0.3, "contrast": 25, "shadows": 30, "clarity": 20, "temperature": 15},
              "levels": {"in_black": 8, "gamma": 1.1}, "curve": {"rgb": [0, 0, 0.4, 0.5, 1, 1]}}
    cho = {}
    goc = tonecurve.apply_tone

    def bat(bgr, lv, cv_):
        cho["vao"] = np.array(bgr, copy=True)
        return goc(bgr, lv, cv_)

    tonecurve.apply_tone = bat
    # Khổ nét KHÁC mặc định — app thật xin `previewNonce` (Control Center đổi được; đo 24/09 trên app dev: 1800).
    try:
        pipeline.render_preview(str(f), params, max_size=KHO_NET)
    finally:
        tonecurve.apply_tone = goc
    that = cho["vao"]
    key = (str(f), KHO_NET, False)
    s = pipeline._SESSIONS[key]
    m = s._omemo.mau
    khoa0, out0 = m.key, m.out
    try:
        lv = RetouchParams.from_dict(params).levels
        assert tonecurve.levels_touched(lv)
        pts = np.random.default_rng(3).uniform(0.05, 0.95, (10, 2))
        lech = 0.0
        for x, y in pts:
            kq = lay_mau.tat_pick_file(f, params, float(x), float(y), 0.002, KHO_NET)
            assert kq["ok"] and kq["nguon"] == "phien", kq
            px = lay_mau._o_tron(that, float(x), float(y), 0.002).reshape(-1, 1, 3)
            muc = tonecurve.apply_tone(np.ascontiguousarray(px), lv, None).reshape(-1, 3).mean(0)[::-1]
            lech = max(lech, float(np.abs(np.asarray(kq["truocCurve"]["rgb"]) - muc).max()))
        assert lech * 255 <= 1.0 and lech < 1e-4, lech * 255
        # Chỉ ĐỌC: ô memo giữ nguyên khoá và mảng.
        assert m.key is khoa0 and m.out is out0
        # App không khai khổ (engine/app cũ) ⇒ vẫn tìm ra phiên nét của ảnh này (không chỉ khoá `PREVIEW_MAX`).
        assert lay_mau.tat_pick_file(f, params, 0.5, 0.5, 0.01)["nguon"] == "phien"
        # Đối chứng ÂM: Exposure đổi mà khung nét chưa về ⇒ không đọc memo cũ.
        moi = json.loads(json.dumps(params))
        moi["color"]["exposure"] = 1.2
        k_moi = lay_mau.tat_pick_file(f, moi, 0.5, 0.5, 0.01, KHO_NET)
        k_cu = lay_mau.tat_pick_file(f, params, 0.5, 0.5, 0.01, KHO_NET)
        assert k_moi["nguon"] == "tinh" and k_cu["nguon"] == "phien"
        assert np.mean(k_moi["truocCurve"]["rgb"]) > np.mean(k_cu["truocCurve"]["rgb"]) + 0.05
        # Cùng công thức, không phiên (tự tính trên ảnh nguồn) ⇒ cùng số (ảnh không có bước nào trước màu).
        with pipeline._SESSION_LOCK:
            pipeline._SESSIONS.pop(key)
        k_tinh = lay_mau.tat_pick_file(f, params, 0.5, 0.5, 0.01, KHO_NET)
        assert k_tinh["nguon"] == "tinh"
        assert np.abs(np.asarray(k_tinh["truocCurve"]["rgb"]) - k_cu["truocCurve"]["rgb"]).max() < 1e-4
    finally:
        with pipeline._SESSION_LOCK:
            pipeline._SESSIONS.pop(key, None)
        s.release()


def test_raw_khong_cham_doc_anh_nguon(monkeypatch, tmp_path):
    """Mọi thanh Camera Raw ở 0 ⇒ đoạn không chạy ⇒ đầu vào đường cong = ảnh vào bước màu ⇒ đọc ảnh nguồn
    của phiên (`anh_nguon`), không tính gì."""
    from retouch import pipeline
    f = tmp_path / "a.png"
    cv2.imwrite(str(f), np.full((40, 60, 3), 128, np.uint8))
    gia = np.full((20, 30, 3), (0.2, 0.4, 0.6), np.float32)

    class _P:
        bgr = gia
    monkeypatch.setitem(pipeline._SESSIONS, (str(f), pipeline.PREVIEW_MAX, False), _P())
    kq = lay_mau.tat_pick_file(f, {"curve": {"rgb": [0, 0, 0.5, 0.7, 1, 1]}}, 0.5, 0.5, 0.01)
    assert kq["nguon"] == "nguon" and kq["truocCurve"]["rgb"] == [0.6, 0.4, 0.2]


# =================================================================================================
# E · route
# =================================================================================================


def _post(port: int, path: str, body: dict) -> tuple[int, dict]:
    c = HTTPConnection("127.0.0.1", port, timeout=20)
    raw = json.dumps(body).encode("utf-8")
    c.request("POST", path, body=raw, headers={"Content-Type": "application/json",
                                                 "Content-Length": str(len(raw))})
    r = c.getresponse()
    data = r.read()
    c.close()
    return r.status, json.loads(data or b"{}")


def test_route_tat_pick_va_co_health(tmp_path):
    from server import service
    f = tmp_path / "tam.png"
    cv2.imwrite(str(f), np.clip(np.rint(_tam_o() * 255), 0, 255).astype(np.uint8))
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        c = HTTPConnection("127.0.0.1", port, timeout=10)
        c.request("GET", "/health")
        h = json.loads(c.getresponse().read())
        c.close()
        assert "tatPick" in h["features"]
        w = 9 * 40
        for k, dai in enumerate(tonecurve.HSL_BANDS):
            st, r = _post(port, "/tat/pick", {"path": str(f), "params": {}, "x": (k * 40 + 20) / w, "y": 0.5,
                                              "r": 0.01})
            assert st == 200 and r["ok"] and r["dai"] == dai and r["ms"] >= 0, r
        st, r = _post(port, "/tat/pick", {"path": str(f), "x": 1.5, "y": 0.5})
        assert st == 200 and r == {"ok": False, "lyDo": "ngoai-anh", "ms": r["ms"]}
        assert _post(port, "/tat/pick", {"x": 0.5, "y": 0.5})[0] == 400
        assert _post(port, "/tat/pick", {"path": str(f), "x": "a", "y": 0.5})[0] == 400
        assert _post(port, "/tat/pick", {"path": str(f), "params": [1], "x": 0.5, "y": 0.5})[0] == 400
        assert _post(port, "/tat/pick", {"path": str(tmp_path / "khong.jpg"), "x": 0.5, "y": 0.5})[0] == 404
    finally:
        httpd.shutdown()
        httpd.server_close()


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
