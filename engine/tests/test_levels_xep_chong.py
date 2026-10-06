#!/usr/bin/env python3
"""
GATE «LEVELS XẾP CHỒNG + LEVELS ĐO TỪ ẢNH» — HM-RT-11 + HM-RT-10. Gom trong `npm run check:retouch:levels`.

SÁU VIỆC, MỖI VIỆC MỘT CÁCH HỎNG CÓ THẬT:

  A · CÔNG THỨC CŨ TRÙNG BIT. `LevelsParams` thêm ba bộ kênh `r`/`g`/`b`; công thức cũ (một bộ + `channel`) phải
      cho ĐÚNG bảng tra của thân `build_lut` trước HM-RT-11 (đóng băng ngay dưới) — đọc thẳng dạng cũ, VÀ đọc dạng
      app đã chuẩn hoá (năm số dời sang bộ kênh). Thứ tự «bộ kênh TRƯỚC, bộ chung SAU» đo bằng phép dựng tay, kèm
      đối chứng: đảo thứ tự cho bảng khác rõ (phép so nhìn thấy thứ tự). Bộ kênh một mình phải làm `color.touched`
      bật — không thì `color.apply` bỏ qua cả bước.
  B · TỰ CÂN: đầu mút cắt 0,1 %; «tuong_phan» một cặp chung, «mau» từng kênh — ảnh tổng hợp biết trước đầu mút;
      «mau_trung_tong» khử ám NHẸ còn lại trên vùng gần xám (đối chứng: «mau» để nguyên), ảnh không có vùng xám
      ⇒ cờ `_khongTrungTinh`; trọng số mặt nạ loại được nền.
  C · ỐNG HÚT: xám ⇒ mẫu đi qua bảng tra THẬT ra R = G = B đúng độ sáng Rec.709 của nó (đối chứng của đặc tả: vùng
      50 % ⇒ γ = 1,00; γ khớp công thức ±0,01); đen/trắng ⇒ mẫu ra 0/1; bộ chung + `channel` giữ nguyên; mẫu chạm
      điểm đen/trắng ⇒ ok:false; gamma vượt dải ⇒ kẹp + cảnh báo.
  D · ĐO Ở ĐẦU VÀO LEVELS: `dau_vao_levels` ba nguồn; `/tat/pick` trả `truocLevels` = trung bình ô của chính ảnh ấy;
      mặt nạ chủ thể: matte đã có ⇒ «matte», không có gì ⇒ «khong» (không kích model lạnh).
  E · Route `POST /levels/auto` · `POST /levels/pick` qua HTTP thật + cờ `/health`; 400/404.
  F · APP ↔ ENGINE: ba chế độ, ba ống hút cùng thứ tự; dải Gamma máy ghi == dải thanh (bảng sinh từ panel);
      TEMPLATE của app có ba bộ kênh.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_levels_xep_chong.py -q
"""
from __future__ import annotations

import dataclasses
import json
import re
import sys
import threading
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT.parent / "app"
for p in (str(ROOT), str(ROOT / "server")):
    if p not in sys.path:
        sys.path.insert(0, p)

from retouch import color, core, lay_mau, tonecurve, tu_can_levels as T  # noqa: E402
from retouch.params import LevelsKenh, LevelsParams, RetouchParams  # noqa: E402


# =================================================================================================
# A · công thức cũ trùng bit + thứ tự xếp chồng
# =================================================================================================

def _build_lut_than_cu(lv, cv_, n: int = tonecurve.LUT_SIZE):
    """Body of `tonecurve.build_lut` BEFORE HM-RT-11, control flow copied verbatim — the ruler."""
    ramp = np.linspace(0.0, 1.0, n, dtype=np.float64)
    shared = ramp
    rows = None

    def split():
        nonlocal shared, rows
        if rows is None:
            rows = [shared.copy(), shared.copy(), shared.copy()]
            shared = None
        return rows

    def all_channels(fn):
        nonlocal shared, rows
        if rows is None:
            shared = fn(shared)
        else:
            rows = [fn(x) for x in rows]

    cham = lv is not None and (lv.in_black != 0.0 or lv.in_white != 255.0 or lv.gamma != 1.0
                               or lv.out_black != 0.0 or lv.out_white != 255.0)
    if cham:
        ch = str(getattr(lv, "channel", "rgb") or "rgb").lower()
        if ch in tonecurve._CHANNEL:
            c, rs = tonecurve._CHANNEL[ch], split()
            rs[c] = tonecurve._levels_map(rs[c], lv)
        else:
            all_channels(lambda v: tonecurve._levels_map(v, lv))
    if cv_ is not None:
        comp = tonecurve._prepare_unless_diagonal(cv_.rgb)
        if comp is not None:
            all_channels(lambda v: tonecurve.evaluate(comp, v))
        if tonecurve.parametric_touched(cv_):
            all_channels(lambda v: tonecurve.parametric(v, cv_))
        for name, c in tonecurve._CHANNEL.items():
            per = tonecurve._prepare_unless_diagonal(getattr(cv_, name))
            if per is not None:
                rs = split()
                rs[c] = tonecurve.evaluate(per, rs[c])
    lut = np.clip(np.repeat(shared[None, :], 3, axis=0) if rows is None else np.stack(rows), 0.0, 1.0)
    if float(np.abs(lut - ramp[None, :]).max()) <= tonecurve._IDENTITY_EPS:
        return None
    return np.ascontiguousarray(lut.astype(np.float32))


def _bo_cu(i: int) -> dict:
    rng = np.random.default_rng(1100 + i)
    ch = ("rgb", "r", "g", "b")[i % 4]
    if i % 9 == 0:
        lv = {"channel": ch}
    else:
        lb = float(rng.integers(0, 50))
        lv = {"in_black": lb, "in_white": float(rng.integers(int(lb) + 30, 256)),
              "gamma": round(float(rng.uniform(0.5, 2.2)), 2), "out_black": float(rng.integers(0, 30)),
              "out_white": float(rng.integers(210, 256)), "channel": ch}
    cv = {}
    if i % 3 == 0:
        cv["rgb"] = [0.0, 0.0, 0.3, round(float(rng.uniform(0.2, 0.4)), 3), 1.0, 1.0]
    if i % 5 == 0:
        cv["g"] = [0.0, 0.05, 1.0, 0.95]
    return {"levels": lv, "curve": cv}


def _chuan_hoa_nhu_app(lv: dict) -> dict:
    """Quy tắc `app/src/lib/levelsXepChong.ts::chuanHoaLevels` (gate app canh chính hàm ấy)."""
    ch = lv.get("channel", "rgb")
    if ch not in ("r", "g", "b"):
        return dict(lv)
    nam = {k: lv[k] for k in ("in_black", "in_white", "gamma", "out_black", "out_white") if k in lv}
    return {"channel": "rgb", ch: nam}


def _bytes(a) -> bytes:
    return b"None" if a is None else a.tobytes()


def test_cong_thuc_cu_trung_bit_than_cu():
    lech = []
    for i in range(80):
        b = _bo_cu(i)
        p = RetouchParams.from_dict(b)
        cu = _build_lut_than_cu(p.levels, p.curve)
        moi = tonecurve.build_lut(p.levels, p.curve)
        pa = RetouchParams.from_dict({**b, "levels": _chuan_hoa_nhu_app(b["levels"])})
        app = tonecurve.build_lut(pa.levels, pa.curve)
        if _bytes(cu) != _bytes(moi) or _bytes(cu) != _bytes(app):
            lech.append((i, b["levels"]))
    assert not lech, f"công thức cũ lệch bit: {lech[:5]}"
    assert tonecurve.build_lut(RetouchParams().levels, RetouchParams().curve) is None


def test_thu_tu_bo_kenh_truoc_bo_chung():
    lv = LevelsParams(gamma=1.6, r=LevelsKenh(in_black=30.0, in_white=220.0))
    lut = tonecurve.build_lut(lv, None)
    ramp = np.linspace(0.0, 1.0, tonecurve.LUT_SIZE, dtype=np.float64)
    dung = tonecurve._levels_map(tonecurve._levels_map(ramp, lv.r), lv)
    nguoc = tonecurve._levels_map(tonecurve._levels_map(ramp, lv), lv.r)
    chung = tonecurve._levels_map(ramp, lv)
    assert np.abs(lut[2] - dung).max() < 1e-6                       # kênh R (BGR hàng 2): bộ r rồi bộ chung
    assert np.abs(lut[1] - chung).max() < 1e-6 and np.abs(lut[0] - chung).max() < 1e-6
    assert np.abs(dung - nguoc).max() > 0.02, "đối chứng: đảo thứ tự phải cho bảng khác rõ"


def test_bo_kenh_mot_minh_van_la_da_cham():
    lv = LevelsParams(b=LevelsKenh(gamma=1.3))
    assert tonecurve.levels_touched(lv) and color.touched(color.ColorParams(), levels=lv)
    assert not tonecurve.levels_touched(LevelsParams(channel="g"))
    anh = np.random.default_rng(3).random((16, 16, 3), dtype=np.float32)
    ra = color.apply(anh.copy(), color.ColorParams(), levels=lv)
    assert np.abs(ra[..., 0] - anh[..., 0]).max() > 0.01                  # kênh B đổi
    assert np.abs(ra[..., 1:] - anh[..., 1:]).max() < 2e-5                # G, R đứng yên (chỉ lượng tử bảng)


def test_from_dict_bo_kenh():
    p = RetouchParams.from_dict({"levels": {"in_black": 5, "r": {"gamma": 1.4}, "g": {"in_white": 240}}})
    assert isinstance(p.levels.r, LevelsKenh) and p.levels.r.gamma == 1.4 and p.levels.r.in_black == 0.0
    assert p.levels.g.in_white == 240 and p.levels.b == LevelsKenh()
    assert RetouchParams.from_dict(json.loads(p.to_json())) == p
    assert RetouchParams.from_dict({"levels": {"in_black": 5, "channel": "r"}}).levels.r == LevelsKenh()


# =================================================================================================
# B · tự cân
# =================================================================================================

def _anh_dai(lo_hi_rgb, n=240, seed=5) -> np.ndarray:
    """Ảnh ngẫu nhiên đều mà mỗi kênh R/G/B trải đúng [lo, hi] (thang 0..255)."""
    rng = np.random.default_rng(seed)
    out = np.empty((n, n, 3), np.float32)
    for c_bgr, (lo, hi) in zip((2, 1, 0), lo_hi_rgb):
        v = rng.uniform(lo, hi, (n, n))
        v[0, 0], v[0, 1] = lo, hi
        out[..., c_bgr] = v / 255.0
    return out


def test_dau_mut_cat_mot_phan_nghin():
    h = np.zeros(256)
    h[3] = 1          # 1 / 10 002 < 0,1 % ⇒ bị cắt
    h[10:250] = 10000 / 240
    h[252] = 1
    lo, hi = T._dau_mut(h)
    assert (lo, hi) == (10.0, 249.0)
    assert T._dau_mut(np.zeros(256)) is None


def test_tu_can_tuong_phan_va_mau():
    anh = _anh_dai([(20, 230), (10, 240), (30, 200)])
    h = T.bieu_do(anh)
    tp = T.goi_y(h, "tuong_phan")
    assert abs(tp["in_black"] - 10) <= 1 and abs(tp["in_white"] - 240) <= 1
    assert all(tp[c] == T.bo_dong_nhat() for c in "rgb")
    m = T.goi_y(h, "mau")
    for c, (lo, hi) in zip("rgb", [(20, 230), (10, 240), (30, 200)]):
        assert abs(m[c]["in_black"] - lo) <= 1 and abs(m[c]["in_white"] - hi) <= 1, (c, m[c])
    assert (m["in_black"], m["in_white"]) == (0.0, 255.0)
    # ĐỐI CHỨNG DƯƠNG: bảng tra thật kéo từng kênh ra trọn 0..1 (trừ phần cắt 0,1 %).
    p = RetouchParams.from_dict({"levels": m})
    ra = tonecurve.apply_tone(anh.copy(), p.levels, None)
    for c in range(3):
        assert np.percentile(ra[..., c], 0.5) < 0.02 and np.percentile(ra[..., c], 99.5) > 0.98


def _anh_xam_am(gam=(1.0, 1.0, 1.0)) -> np.ndarray:
    """Vùng xám 0,5 rộng + hai mảng đen/trắng làm đầu mút + một mảng cam (da) — rồi gamma từng kênh (ám)."""
    a = np.full((200, 200, 3), 0.5, np.float32)
    a[:20, :20] = 0.0
    a[:20, 20:40] = 1.0
    a[150:, 150:] = (0.35, 0.55, 0.80)                    # BGR cam
    for c in range(3):
        a[..., c] = a[..., c] ** gam[c]
    return a


def _c_star_vung(anh, lv) -> float:
    p = RetouchParams.from_dict({"levels": lv})
    ra = tonecurve.apply_tone(anh.copy(), p.levels, None)
    m = ra[60:120, 60:120].reshape(-1, 3).mean(axis=0)
    lab = core.to_lab(np.clip(m, 0, 1)[None, None, :].astype(np.float32))[0, 0]
    return float(np.hypot(lab[1], lab[2]))


def test_trung_tong_khu_am_nhe_con_lai():
    anh = _anh_xam_am((1.0, 0.985, 1.02))                  # ám nhẹ ở trung tông, đầu mút vẫn 0/1
    goc = _c_star_vung(anh, T.levels_rong())
    mau = T.goi_y(T.bieu_do(anh), "mau")
    tt = T.goi_y(T.bieu_do(anh), "mau_trung_tong", anh=anh)
    assert 0.8 < goc < T.TRUNG_TINH_C, goc
    assert abs(_c_star_vung(anh, mau) - goc) < 0.2, "đối chứng: «mau» không đụng trung tông"
    assert _c_star_vung(anh, tt) < 0.15 and "_khongTrungTinh" not in tt
    # Độ sáng vùng giữ nguyên (đích = độ sáng Rec.709 của chính nó, không phải 0,5 kiểu Compositor).
    p = RetouchParams.from_dict({"levels": tt})
    ra = tonecurve.apply_tone(anh.copy(), p.levels, None)
    assert abs(float(color.luminance(ra[60:120, 60:120]).mean()) - float(color.luminance(anh[60:120, 60:120]).mean())) < 0.01


def test_khong_vung_xam_thi_co_bao():
    anh = _anh_xam_am((1.0, 0.8, 1.3))                     # ám nặng: vùng xám thành C* > ngưỡng
    tt = T.goi_y(T.bieu_do(anh), "mau_trung_tong", anh=anh)
    assert tt.get("_khongTrungTinh") is True
    assert all(tt[c]["gamma"] == 1.0 for c in "rgb")


def test_trong_so_mat_na():
    a = np.zeros((100, 100), np.float32)
    a[20:80, 20:80] = 1.0
    w = T.trong_so(a, 0.0)
    assert w is not None and float(w[0, 0]) == 0.0 and float(w[50, 50]) == 1.0
    assert float(T.trong_so(a, 0.25)[0, 0]) == pytest.approx(0.25)
    assert T.trong_so(np.zeros((100, 100), np.float32)) is None          # chủ thể < 2 % ⇒ đo cả ảnh
    # Nền hồng sáng ngoài mặt nạ: trọng số 0 ⇒ điểm trắng kênh G đo trên chủ thể, không trên nền.
    anh = _anh_dai([(20, 200), (20, 200), (20, 200)], n=100)
    anh[a < 0.5] = (0.89, 0.89, 1.0)                                     # BGR hồng-trắng: G 227
    ca = T.goi_y(T.bieu_do(anh), "mau")
    chu = T.goi_y(T.bieu_do(anh, w), "mau")
    assert ca["g"]["in_white"] >= 226 and chu["g"]["in_white"] <= 201


# =================================================================================================
# C · ống hút
# =================================================================================================

def _qua_bang(lv: dict, rgb) -> np.ndarray:
    p = RetouchParams.from_dict({"levels": lv})
    px = np.array([[[rgb[2], rgb[1], rgb[0]]]], np.float32)
    return tonecurve.apply_tone(px, p.levels, None)[0, 0][::-1]          # → R, G, B


def test_ong_hut_xam_ra_xam_dung_do_sang():
    for mau in ((0.55, 0.45, 0.35), (0.3, 0.36, 0.42), (0.7, 0.66, 0.6)):
        kq = T.ong_hut(LevelsParams(), mau, "xam")
        assert kq["ok"] and kq["canhBao"] == []
        ra = _qua_bang(kq["levels"], mau)
        tau = sum(k * v for k, v in zip(T._LUMA_RGB, mau))
        assert np.ptp(ra) < 1.2 / 255 and abs(float(ra.mean()) - tau) < 0.004, (mau, ra, tau)
    # Đối chứng của đặc tả: vùng 50 % ⇒ γ = 1,00; γ khớp ln f / ln τ viết riêng ±0,01.
    assert all(T.ong_hut(LevelsParams(), (0.5, 0.5, 0.5), "xam")["levels"][c]["gamma"] == 1.0 for c in "rgb")
    f = (0.6, 0.5, 0.45)
    tau = 0.2126 * 0.6 + 0.7152 * 0.5 + 0.0722 * 0.45
    g = T.ong_hut(LevelsParams(), f, "xam")["levels"]
    for c, v in zip("rgb", f):
        assert abs(g[c]["gamma"] - np.log(v) / np.log(tau)) <= 0.01


def test_ong_hut_den_trang_giu_bo_chung():
    lv = LevelsParams(gamma=1.3, out_black=8.0, r=LevelsKenh(in_white=240.0))
    den = T.ong_hut(lv, (0.06, 0.05, 0.08), "den")["levels"]
    assert np.abs(_qua_bang({**den, "gamma": 1.0, "out_black": 0.0}, (0.06, 0.05, 0.08))).max() < 1.5 / 255
    assert (den["gamma"], den["out_black"], den["channel"], den["r"]["in_white"]) == (1.3, 8.0, "rgb", 240.0)
    trang = T.ong_hut(LevelsParams(), (0.92, 0.95, 0.9), "trang")["levels"]
    assert np.abs(_qua_bang(trang, (0.92, 0.95, 0.9)) - 1.0).max() < 1.5 / 255


def test_ong_hut_ngoai_dai_va_cham_tran():
    assert T.ong_hut(LevelsParams(), (0.0, 0.5, 0.5), "xam") == {"ok": False, "lyDo": "ngoai-dai"}
    lv = LevelsParams(g=LevelsKenh(in_black=200.0))
    assert T.ong_hut(lv, (0.5, 0.5, 0.5), "xam")["ok"] is False                 # G dưới điểm đen
    kq = T.ong_hut(LevelsParams(), (0.9, 0.02, 0.9), "xam")
    assert kq["ok"] and "cham-tran" in kq["canhBao"]
    assert all(T.GAMMA_MIN <= kq["levels"][c]["gamma"] <= T.GAMMA_MAX for c in "rgb")


# =================================================================================================
# D · đo ở đầu vào Levels + mặt nạ
# =================================================================================================

def test_dau_vao_levels_ba_nguon_va_truoc_levels(tmp_path):
    rng = np.random.default_rng(9)
    anh = rng.random((120, 160, 3), dtype=np.float32)
    f = tmp_path / "a.png"
    cv2.imwrite(str(f), np.clip(np.rint(anh * 255), 0, 255).astype(np.uint8))
    t = color.DEFAULT
    p0 = RetouchParams()
    a0, n0 = lay_mau.dau_vao_levels(f, p0, t)
    assert n0 == "nguon" and a0.shape == (120, 160, 3)
    p1 = RetouchParams.from_dict({"color": {"exposure": 0.4}})
    a1, n1 = lay_mau.dau_vao_levels(f, p1, t)
    assert n1 == "tinh" and float(a1.mean()) > float(a0.mean()) + 0.02
    # `truocLevels` của TAT = trung bình ô trên đúng ảnh ấy.
    kq = lay_mau.mau_tat(lay_mau.anh_nguon(f), p1, 0.5, 0.5, 0.02, t=t)
    px = lay_mau._o_tron(a1, 0.5, 0.5, 0.02).astype(np.float64).mean(axis=0)
    assert np.allclose(kq["truocLevels"], [px[2], px[1], px[0]], atol=2e-5)


def test_mat_na_chu_the_khong_kich_model_lanh(monkeypatch, tmp_path):
    from retouch import pipeline, segment
    anh = np.full((64, 80, 3), 0.5, np.float32)
    goi = []
    monkeypatch.setattr(pipeline, "subject_at", lambda path, compute=True: goi.append(compute) or np.ones((32, 40), np.float32))
    a, nguon = T.mat_na_chu_the(tmp_path / "x.png", anh)
    assert nguon == "matte" and a.shape == (64, 80) and goi == [False]
    monkeypatch.setattr(pipeline, "subject_at", lambda path, compute=True: None)
    monkeypatch.setattr(segment, "segment", lambda bgr: None)
    assert T.mat_na_chu_the(tmp_path / "x.png", anh) == (None, "khong")
    # Phiên đang mở cùng khổ ⇒ mượn segmenter của phiên («phien»), không tính lại.
    mat = np.zeros((16, 20), np.float32)
    mat[4:12, 5:15] = 1.0
    phien = type("P", (), {"bgr": anh, "skinfield": segment.SkinField(face=mat, body=mat * 0, hair=mat * 0,
                                                                         src_shape=(64, 80))})()
    khoa = (str(tmp_path / "x.png"), pipeline.PREVIEW_MAX, False)
    monkeypatch.setitem(pipeline._SESSIONS, khoa, phien)
    a, nguon = T.mat_na_chu_the(tmp_path / "x.png", anh)
    assert nguon == "phien" and a.shape == (64, 80) and a[32, 40] > 0.9 and a[2, 2] < 0.1


# =================================================================================================
# E · route
# =================================================================================================

def _post(port: int, path: str, body: dict):
    c = HTTPConnection("127.0.0.1", port, timeout=30)
    c.request("POST", path, body=json.dumps(body), headers={"Content-Type": "application/json"})
    r = c.getresponse()
    data = r.read()
    c.close()
    return r.status, json.loads(data or b"{}")


def test_route_levels_va_co_health(tmp_path):
    from server import service
    anh = _anh_xam_am((1.0, 0.985, 1.02))
    f = tmp_path / "xam.png"
    cv2.imwrite(str(f), np.clip(np.rint(anh * 255), 0, 255).astype(np.uint8))
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        c = HTTPConnection("127.0.0.1", port, timeout=10)
        c.request("GET", "/health")
        h = json.loads(c.getresponse().read())
        c.close()
        assert "levelsAuto" in h["features"] and "levelsPick" in h["features"]
        for m in T.CHE_DO:
            st, r = _post(port, "/levels/auto", {"path": str(f), "params": {}, "mode": m})
            assert st == 200 and r["ok"] and r["cheDo"] == m and set(r["levels"]) >= {"in_black", "channel", "r", "g", "b"}, r
        assert "trungTinh" in r
        st, r = _post(port, "/levels/pick", {"path": str(f), "params": {}, "x": 0.45, "y": 0.45, "r": 0.02, "diem": "xam"})
        assert st == 200 and r["ok"] and len(r["mau"]) == 3
        assert np.ptp(_qua_bang(r["levels"], r["mau"])) < 1.5 / 255
        st, r = _post(port, "/levels/pick", {"path": str(f), "x": 1.5, "y": 0.5, "diem": "den"})
        assert st == 200 and r["ok"] is False and r["lyDo"] == "ngoai-anh"
        assert _post(port, "/levels/auto", {"path": str(f), "mode": "la"})[0] == 400
        assert _post(port, "/levels/auto", {"mode": "mau"})[0] == 400
        assert _post(port, "/levels/pick", {"path": str(f), "x": 0.5, "y": 0.5, "diem": "tim"})[0] == 400
        assert _post(port, "/levels/pick", {"path": str(f), "params": [1], "x": 0.5, "y": 0.5, "diem": "den"})[0] == 400
        assert _post(port, "/levels/auto", {"path": str(tmp_path / "khong.jpg"), "mode": "mau"})[0] == 404
    finally:
        httpd.shutdown()
        httpd.server_close()


# =================================================================================================
# F · app ↔ engine
# =================================================================================================

def _mang_ts(ten: str) -> list[str]:
    s = (APP / "src" / "lib" / "levelsXepChong.ts").read_text(encoding="utf-8")
    m = re.search(rf"export const {ten} = \[([^\]]*)\]", s)
    assert m, ten
    return re.findall(r"'([^']+)'", m.group(1))


def test_app_engine_khop():
    assert tuple(_mang_ts("LEVELS_AUTO_MODES")) == T.CHE_DO
    assert tuple(_mang_ts("LEVELS_ONG_HUT")) == T.DIEM_ONG_HUT
    sinh = (APP / "src" / "lib" / "thanhCong.sinh.ts").read_text(encoding="utf-8")
    for duong in ("levels.gamma", "levels.r.gamma", "levels.g.gamma", "levels.b.gamma"):
        m = re.search(rf"'{re.escape(duong)}': \{{ min: ([\d.]+), max: ([\d.]+)", sinh)
        assert m and float(m.group(1)) == T.GAMMA_MIN and float(m.group(2)) == T.GAMMA_MAX, duong
    types = (APP / "src" / "lib" / "types.ts").read_text(encoding="utf-8")
    khoi = re.search(r"\n  levels: \{\n(.*?)\n  \},\n", types, re.S)
    assert khoi and all(f"    {c}: {{ in_black: 0, in_white: 255, gamma: 1, out_black: 0, out_white: 255 }}," in khoi.group(1)
                        for c in "rgb")
    assert [f.name for f in dataclasses.fields(LevelsParams)][-3:] == ["r", "g", "b"]


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
