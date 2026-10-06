#!/usr/bin/env python3
"""
GATE «KHỚP TÔNG THEO ẢNH MẪU» — HM-RT-18 (24/09/2026). Gom trong `npm run check:retouch:matchtone`.

SÁU VIỆC, MỖI VIỆC MỘT CÁCH HỎNG CÓ THẬT:

  A · ĐỐI CHỨNG TỰ KHỚP (đặc tả): ảnh khớp với chính nó ⇒ đường THẲNG [0, 0, 1, 1] và chế độ người dùng giữ nguyên
      (không một bước undo đổi chữ mà không đổi pixel). Ảnh đã mang đường S khớp với chính nó ⇒ ánh xạ đồng nhất.
  B · TÌM LẠI ĐƯỜNG ĐÃ BIẾT: ảnh mẫu = ảnh đích qua một đường S (Kiểu phim) ⇒ đường sinh ra, chạy THẬT qua
      `tonecurve.build_tone`, đưa khoảng cách phân vị từ > 5 xuống < 1 (thang 0..255); điểm THƯA (≤ `SO_DIEM_TOI_DA`),
      x tăng ngặt, y không giảm, trong 0..1. Số `saiSo.sau` mà hàm báo = số đo lại độc lập.
  C · VÒNG HIỆU CHỈNH có tác dụng: đường tham số của ảnh đích (đứng SAU đường RGB) được bù — đối chứng dương: chỉ
      ánh xạ thô (không vòng) để lại sai số lớn hơn rõ.
  D · MẶT NẠ CHỦ THỂ: hai ảnh cùng chủ thể, phông ngược nhau (trắng/đen) ⇒ có mặt nạ thì chủ thể của ảnh đích ra
      đúng độ sáng chủ thể mẫu; ĐỐI CHỨNG DƯƠNG: không mặt nạ (đếm đều) thì lệch xa.
  E · Route `POST /tone/match` qua HTTP thật + cờ `/health` `toneMatch`; 400 thiếu `refPath` / `refParams` sai
      kiểu; 404 file không có. `khop_file` đo ảnh mẫu ở ĐẦU RA chuỗi tông của công thức mẫu.
  F · CHỈ GHI VÀO ĐIỂM + KHÔNG ĐƯỜNG NÓNG: chế độ ghi ∈ `tonecurve.CURVE_MODES` («Chuẩn» ⇒ Kiểu phim, chế độ giữ màu
      được giữ); `khop_tong` không được import ở pipeline/color (xem thử + xuất không đổi một bit — không có trường
      mới nào); app ↔ engine: cờ + route + nhãn undo + khoá dịch.
  G · CHẶN DỐC + ĐỘ TIN (lượt C, 25/09 — bàn đo 24/09: khác ảnh p90 10,2 → 14,0, dốc 15,6×):
      G1 họ ca «đỉnh hẹp ↔ dải rộng»: mọi đường trả về dốc trong [1/3, 3] (± `DUNG_SAI_DOC`) và dải chuyển 8 bit trơn
         qua chuỗi tông THẬT không bậc quá 4 mã. ĐỐI CHỨNG ĐỎ: tắt `deu_hoa` (ánh xạ thô) ⇒ dốc > 6, bậc > 6 mã.
      G2 hai ảnh khác NỘI DUNG (áo trắng ↔ áo đen, da + tóc như nhau) ⇒ `KhacNoiDung`, route `ok:false,
         lyDo:'khac-noi-dung'`. ĐỐI CHỨNG ĐỎ: bỏ ngưỡng từ chối ⇒ đường ghi ra ép da 0,61 xuống dưới 0,35.
      G3 độ tin trung gian ⇒ đường = trộn tuyến tính (đường khớp, đường HIỆN TẠI) theo `do_tin`, `giam`; độ tin đủ ⇒
         không trộn. Cùng nội dung lệch phơi sáng ⇒ độ tin 1.
      G3b độ tin thấp + ảnh đích chưa có đường ⇒ trộn xoá hết thay đổi ⇒ `KhacNoiDung`, KHÔNG `thang` (app sẽ báo sai
         «đã khớp sẵn»). ĐỐI CHỨNG ĐỎ: bản làn trước duyệt trả `thang` với độ tin 0,09, sai số trước 11,0.
      G4 ẢNH THẬT (tự bỏ qua khi máy không có `Demo/Ảnh Raw demo` hay segmenter): `khop_file` đủ đường file → mặt nạ →
         khớp. Cùng buổi (demo 9 → 10, đích lệch −0,6 EV, look S): độ tin 1, ΔL* trung vị chủ thể so bản đúng giảm ≥ 40 %
         so với dán y chang, dốc trong chặn. Cố ý lệch (demo 8 áo đen → 35 áo trắng): TỪ CHỐI.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_khop_tong.py -q
"""
from __future__ import annotations

import dataclasses
import json
import sys

import pytest
import threading
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT.parent / "app"
for p in (str(ROOT), str(ROOT / "server")):
    if p not in sys.path:
        sys.path.insert(0, p)

from retouch import khop_tong as K, tonecurve, tu_can_levels  # noqa: E402
from retouch.params import CurveParams, LevelsParams, RetouchParams  # noqa: E402

DUONG_S = [0.0, 0.0, 0.25, 0.19, 0.75, 0.83, 1.0, 1.0]


def _anh_tong_hop(seed: int = 7, h: int = 240, w: int = 320) -> np.ndarray:
    """Ảnh BGR 0..1 có đủ dải tông (gradient + khối màu da + nhiễu) — không cần file demo."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nen = 0.08 + 0.84 * (xx / (w - 1)) * (0.6 + 0.4 * yy / (h - 1))
    anh = np.stack([nen * 0.92, nen * 0.97, nen], axis=2)
    anh[60:180, 110:220] = (0.55, 0.62, 0.78)          # mảng «da» (BGR)
    anh += rng.normal(0.0, 0.015, anh.shape).astype(np.float32)
    return np.clip(anh, 0.0, 1.0).astype(np.float32)


def _ra(anh, lv, cv_):
    return tonecurve.apply_built_tone(anh, tonecurve.build_tone(lv, cv_))


def _h(anh, w=None):
    return K.bieu_do(K.do_sang(anh), w)


# =================================================================================================
# A · tự khớp
# =================================================================================================

def test_tu_khop_ra_duong_thang_giu_che_do():
    anh = _anh_tong_hop()
    for mode in tonecurve.CURVE_MODES:
        cv_ = dataclasses.replace(CurveParams(), mode=mode)
        kq = K.khop(anh, None, None, cv_, _h(_ra(anh, None, cv_)))
        assert kq["thang"] and kq["rgb"] == [0.0, 0.0, 1.0, 1.0], kq
        assert kq["mode"] == mode, "đã khớp sẵn thì không đổi chế độ người dùng"
        assert kq["saiSo"]["truoc"] < 0.05 and kq["saiSo"]["sau"] < 0.05


def test_anh_xa_dong_nhat_khi_hai_phan_bo_trung():
    h = _h(_anh_tong_hop())
    m = K.anh_xa(h, h)
    r = K._lien_quan(h)
    assert float(np.max(np.abs(m - K._TAM) * r)) < 1.0 / 255


# =================================================================================================
# B · tìm lại đường đã biết
# =================================================================================================

def test_tim_lai_duong_s():
    anh = _anh_tong_hop()
    cv_mau = dataclasses.replace(CurveParams(), rgb=list(DUONG_S), mode="filmlike")
    h_mau = _h(_ra(anh, None, cv_mau))
    kq = K.khop(anh, None, None, CurveParams(), h_mau)
    pts = np.asarray(kq["rgb"]).reshape(-1, 2)
    assert not kq["thang"] and kq["mode"] == "filmlike"
    assert 3 <= len(pts) <= K.SO_DIEM_TOI_DA, kq["rgb"]
    assert np.all(np.diff(pts[:, 0]) > 0) and np.all(np.diff(pts[:, 1]) >= 0)
    assert pts.min() >= 0.0 and pts.max() <= 1.0
    assert kq["saiSo"]["truoc"] > 5.0 and kq["saiSo"]["sau"] < 1.0, kq["saiSo"]
    assert kq["doTin"] == 1.0 and not kq["giam"], "cùng nội dung ⇒ tin đủ, không trộn"
    # Đo lại độc lập: chạy chuỗi tông THẬT với đường vừa sinh.
    cv_moi = dataclasses.replace(CurveParams(), rgb=kq["rgb"], mode=kq["mode"])
    assert abs(K.sai_so_khop(_h(_ra(anh, None, cv_moi)), h_mau) - kq["saiSo"]["sau"]) < 0.02


def test_levels_dich_giu_nguyen_va_duoc_tinh():
    """Ảnh đích có Levels ⇒ đo ở SAU Levels; đường sinh ra (Levels giữ nguyên) vẫn khớp."""
    anh = _anh_tong_hop(3)
    lv = LevelsParams(in_black=20.0, in_white=235.0, gamma=1.2)
    h_mau = _h(_ra(anh, None, dataclasses.replace(CurveParams(), rgb=list(DUONG_S), mode="filmlike")))
    kq = K.khop(anh, None, lv, CurveParams(), h_mau)
    cv_moi = dataclasses.replace(CurveParams(), rgb=kq["rgb"], mode=kq["mode"])
    assert K.sai_so_khop(_h(_ra(anh, lv, cv_moi)), h_mau) < 1.0


# =================================================================================================
# C · vòng hiệu chỉnh
# =================================================================================================

def test_vong_hieu_chinh_bu_duong_tham_so(monkeypatch):
    anh = _anh_tong_hop(5)
    cv_dich = dataclasses.replace(CurveParams(), para_lights=40.0, para_darks=-30.0)
    h_mau = _h(_ra(anh, None, dataclasses.replace(CurveParams(), rgb=list(DUONG_S), mode="filmlike")))
    kq = K.khop(anh, None, None, cv_dich, h_mau)
    assert kq["saiSo"]["sau"] < 1.5, kq
    monkeypatch.setattr(K, "VONG_HIEU_CHINH", 0)
    tho = K.khop(anh, None, None, cv_dich, h_mau)
    assert tho["saiSo"]["sau"] > kq["saiSo"]["sau"] + 1.0, (tho["saiSo"], kq["saiSo"])


# =================================================================================================
# D · mặt nạ chủ thể
# =================================================================================================

def _chu_the_tren_phong(sang_chu: float, phong: float) -> tuple[np.ndarray, np.ndarray]:
    h, w = 200, 300
    anh = np.full((h, w, 3), phong, np.float32)
    alpha = np.zeros((h, w), np.float32)
    yy, xx = np.mgrid[0:h, 0:w]
    trong = ((yy - 110) / 80.0) ** 2 + ((xx - 150) / 70.0) ** 2 < 1.0
    rng = np.random.default_rng(1)
    anh[trong] = np.clip(sang_chu + rng.normal(0, 0.05, (int(trong.sum()), 1)), 0, 1)
    alpha[trong] = 1.0
    return anh, alpha


def test_mat_na_chu_the_quyet_dinh():
    mau, a_mau = _chu_the_tren_phong(0.62, 0.05)        # chủ thể sáng, phông đen
    dich, a_dich = _chu_the_tren_phong(0.42, 0.97)      # chủ thể tối hơn, phông trắng
    w_mau, w_dich = tu_can_levels.trong_so(a_mau, K.SAN_NEN), tu_can_levels.trong_so(a_dich, K.SAN_NEN)

    def trung_vi_chu_the(kq):
        cv_ = dataclasses.replace(CurveParams(), rgb=kq["rgb"], mode=kq["mode"])
        return float(np.median(K.do_sang(_ra(dich, None, cv_))[a_dich > 0.5]))

    goc = float(np.median(K.do_sang(mau)[a_mau > 0.5]))
    kq = K.khop(dich, w_dich, None, CurveParams(), _h(mau, w_mau))
    co = trung_vi_chu_the(kq)
    assert abs(co - goc) < 0.03, (co, goc)
    assert kq["doTin"] == 1.0 and not kq["giam"], kq
    # ĐỐI CHỨNG: đếm đều (không mặt nạ) — phông trắng ↔ phông đen là chuyển NỘI DUNG. Trước lượt C (25/09) ra đường
    # lệch xa (> 0,08); nay bị TỪ CHỐI (`KhacNoiDung`) — cả hai đều là «không mặt nạ thì không khớp đúng chủ thể».
    try:
        khong = trung_vi_chu_the(K.khop(dich, None, None, CurveParams(), _h(mau)))
        assert abs(khong - goc) > 0.08, ("đối chứng: đếm đều phải lệch", khong, goc)
    except K.KhacNoiDung as e:
        assert e.du >= K.DU_BO, e.du
    # Phông trắng của ảnh đích nằm NGOÀI dải chủ thể ⇒ đi theo đầu neo (1, 1), không bị kéo về áo của ảnh mẫu.
    cv_ = dataclasses.replace(CurveParams(), rgb=kq["rgb"], mode=kq["mode"])
    phong = float(np.median(K.do_sang(_ra(dich, None, cv_))[a_dich < 0.5]))
    assert phong > 0.93, phong


def test_dau_neo_theo_chuoi_tong_mau():
    """Ảnh mẫu «matte» (nhấc chân đen, hạ đỉnh trắng) ⇒ hai đầu đường sinh ra mang đúng mức ấy."""
    cv_matte = dataclasses.replace(CurveParams(), rgb=[0.0, 0.08, 0.3, 0.3, 0.8, 0.82, 1.0, 0.94], mode="filmlike")
    y0, y1 = K.dau_mut_mau(None, cv_matte)
    assert abs(y0 - 0.08) < 0.002 and abs(y1 - 0.94) < 0.002, (y0, y1)
    assert K.dau_mut_mau(None, CurveParams()) == (0.0, 1.0)
    anh = _anh_tong_hop(9)
    kq = K.khop(anh, None, None, CurveParams(), _h(_ra(anh, None, cv_matte)), (y0, y1))
    pts = kq["rgb"]
    assert pts[0] == 0.0 and abs(pts[1] - 0.08) < 0.01 and pts[-2] == 1.0 and abs(pts[-1] - 0.94) < 0.01, pts
    assert kq["saiSo"]["sau"] < 1.0


# =================================================================================================
# E · route
# =================================================================================================

def _post(port: int, path: str, body: dict):
    c = HTTPConnection("127.0.0.1", port, timeout=60)
    c.request("POST", path, body=json.dumps(body), headers={"Content-Type": "application/json"})
    r = c.getresponse()
    data = r.read()
    c.close()
    return r.status, json.loads(data or b"{}")


def test_route_tone_match_va_co_health(tmp_path, monkeypatch):
    from retouch import segment
    from server import service
    monkeypatch.setattr(segment, "segment", lambda bgr: None)      # không kích model trong gate
    anh = _anh_tong_hop(11)
    f = tmp_path / "a.png"
    cv2.imwrite(str(f), np.clip(np.rint(anh * 255), 0, 255).astype(np.uint8))
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        c = HTTPConnection("127.0.0.1", port, timeout=10)
        c.request("GET", "/health")
        h = json.loads(c.getresponse().read())
        c.close()
        assert "toneMatch" in h["features"]
        ref = {"curve": {"rgb": DUONG_S, "mode": "filmlike"}}
        st, r = _post(port, "/tone/match", {"path": str(f), "params": {}, "refPath": str(f), "refParams": ref})
        assert st == 200 and r["ok"] and not r["thang"] and r["curve"]["mode"] == "filmlike", r
        assert r["diem"] == len(r["curve"]["rgb"]) // 2 and r["saiSo"]["sau"] < r["saiSo"]["truoc"]
        assert r["matNa"] == {"dich": "khong", "mau": "khong"} and "ms" in r
        # Cùng ảnh, cùng công thức (không đường cong) ⇒ đường thẳng.
        st, r = _post(port, "/tone/match", {"path": str(f), "params": {}, "refPath": str(f), "refParams": {}})
        assert st == 200 and r["thang"] and r["curve"]["mode"] == "standard"
        assert _post(port, "/tone/match", {"path": str(f), "params": {}})[0] == 400
        assert _post(port, "/tone/match", {"path": str(f), "refPath": str(f), "refParams": [1]})[0] == 400
        assert _post(port, "/tone/match", {"refPath": str(f)})[0] == 400
        assert _post(port, "/tone/match", {"path": str(f), "refPath": str(tmp_path / "khong.jpg")})[0] == 404
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_phan_bo_suy_bien_tu_choi(tmp_path, monkeypatch):
    """W04 (24/09): ảnh mẫu/đích gần như một màu ⇒ TỪ CHỐI (route `ok: false`), không trả đường ép mọi trung tông về
    một mức. ĐỐI CHỨNG ĐỎ trước sửa: mẫu một màu cho đường 0,16→0,398 … 0,93→0,402 (ảnh đích thành mảng xám)."""
    import pytest
    from retouch import segment
    from server import service
    anh = _anh_tong_hop(5)
    mot_mau = np.full((120, 160, 3), 0.4, np.float32)
    with pytest.raises(K.PhanBoSuyBien) as e:
        K.khop(anh, None, LevelsParams(), CurveParams(), _h(mot_mau))
    assert e.value.ben == "mau"
    with pytest.raises(K.PhanBoSuyBien) as e:
        K.khop(mot_mau, None, LevelsParams(), CurveParams(), _h(anh))
    assert e.value.ben == "dich"
    with pytest.raises(K.PhanBoSuyBien):
        K.khop(anh, None, LevelsParams(), CurveParams(), np.zeros(K.N_BIN))
    # Ảnh thật rộng hơn ngưỡng nhiều — không bị từ chối oan.
    assert K.do_rong(_h(anh)) > 4 * K.DAI_TOI_THIEU

    monkeypatch.setattr(segment, "segment", lambda bgr: None)
    f = tmp_path / "a.png"
    g = tmp_path / "phang.png"
    cv2.imwrite(str(f), np.clip(np.rint(anh * 255), 0, 255).astype(np.uint8))
    cv2.imwrite(str(g), np.full((120, 160, 3), 102, np.uint8))
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        st, r = _post(port, "/tone/match", {"path": str(f), "params": {}, "refPath": str(g), "refParams": {}})
        assert st == 200 and r == {"ok": False, "lyDo": "mau-suy-bien"}, r
        st, r = _post(port, "/tone/match", {"path": str(g), "params": {}, "refPath": str(f), "refParams": {}})
        assert st == 200 and r == {"ok": False, "lyDo": "dich-suy-bien"}, r
    finally:
        httpd.shutdown()
        httpd.server_close()


# =================================================================================================
# F · chỉ ghi vào điểm, không đường nóng, app ↔ engine
# =================================================================================================

def test_che_do_ghi():
    assert K.che_do_ghi(None) == "filmlike"
    for m in tonecurve.CURVE_MODES:
        ghi = K.che_do_ghi(dataclasses.replace(CurveParams(), mode=m))
        assert ghi in tonecurve.CURVE_MODES and ghi == ("filmlike" if m == "standard" else m)


def test_khong_o_duong_nong_khong_truong_moi():
    for ten in ("pipeline.py", "color.py", "tonecurve.py", "params.py"):
        assert "khop_tong" not in (ROOT / "retouch" / ten).read_text(encoding="utf-8"), ten
    # Không trường mới: `RetouchParams` không có gì mang tên khớp tông.
    ten_truong = {f.name for f in dataclasses.fields(RetouchParams)} | {f.name for f in dataclasses.fields(CurveParams)}
    assert not {t for t in ten_truong if "match" in t or "khop" in t}


def test_app_engine_khop():
    api = (APP / "src" / "lib" / "api.ts").read_text(encoding="utf-8")
    assert "'/tone/match'" in api and "refPath" in api and "refParams" in api
    hang = (APP / "src" / "components" / "panels" / "KhopTongHang.tsx").read_text(encoding="utf-8")
    assert "TONE_MATCH_FEATURE = 'toneMatch'" in hang
    su = (APP / "src" / "components" / "HistoryPanel.tsx").read_text(encoding="utf-8")
    assert "raw === 'tone match'" in su
    store = (APP / "src" / "store" / "useStore.ts").read_text(encoding="utf-8")
    assert "commitParams(params, 'tone match'" in store
    vi = (APP / "src" / "lib" / "i18n.retouch.ts").read_text(encoding="utf-8")
    for k in ("'Match tone to a reference'", "'Match tone'", "'Reference photo'", "'Match'"):
        assert k in vi, k


# =================================================================================================
# G · chặn dốc + độ tin (lượt C, 25/09)
# =================================================================================================

def _xam(v: np.ndarray, w: int = 400) -> np.ndarray:
    v = np.asarray(v, np.float32)
    n = v.size // w * w
    return np.repeat(v[:n].reshape(-1, w)[..., None], 3, axis=2)


def _tron(rng, *phan, n: int = 120000) -> np.ndarray:
    v = np.concatenate([f(int(n * ti)) for ti, f in phan])
    rng.shuffle(v)
    return np.clip(v, 0.0, 1.0)


def _cap_dinh_hep(sig: float, khoi: float, rong: float):
    """Ảnh đích: nền đều 0,1–0,9 + một khối `khoi` dồn ở 0,55 ± `sig`; ảnh mẫu: cùng nền + khối ấy trải đều `rong`."""
    rng = np.random.default_rng(0)
    dich = _xam(_tron(rng, (1 - khoi, lambda k: rng.uniform(0.1, 0.9, k)), (khoi, lambda k: rng.normal(0.55, sig, k))))
    mau = _xam(_tron(rng, (1 - khoi, lambda k: rng.uniform(0.1, 0.9, k)),
                     (khoi, lambda k: rng.uniform(0.55 - rong / 2, 0.55 + rong / 2, k))))
    return dich, mau


def _bac_dai_chuyen(rgb, mode) -> float:
    """Dải chuyển 8 bit trơn 13…242 (phông/trời JPEG) qua chuỗi tông THẬT: bước mã đầu ra lớn nhất (1 = không khuếch)."""
    x = np.arange(13, 243, dtype=np.float32) / 255.0
    anh = np.repeat(x[None, :, None], 3, axis=2)
    cv_ = dataclasses.replace(CurveParams(), rgb=list(rgb), mode=mode)
    ma = np.rint(np.clip(_ra(anh, None, cv_)[0, :, 1], 0.0, 1.0) * 255.0)
    return float(np.max(np.abs(np.diff(ma))))


_HO_DINH_HEP = [(s, k, r) for s in (0.01, 0.02) for k in (0.3, 0.5) for r in (0.2, 0.4)]


def _do_ho():
    ra = []
    for sig, khoi, rong in _HO_DINH_HEP:
        dich, mau = _cap_dinh_hep(sig, khoi, rong)
        try:
            kq = K.khop(dich, None, None, CurveParams(), _h(mau))
        except K.KhacNoiDung:
            ra.append(None)
            continue
        ra.append((K.do_doc(kq["rgb"]), _bac_dai_chuyen(kq["rgb"], kq["mode"])))
    return ra


def test_doc_bi_chan_khong_banding():
    ra = _do_ho()
    nhan = [x for x in ra if x is not None]
    assert len(nhan) >= len(ra) // 2, ("chặn dốc không được biến thành từ chối hàng loạt", ra)
    for (dmax, dmin), bac in nhan:
        assert dmax <= K.DOC_TOI_DA * (1 + K.DUNG_SAI_DOC) + 1e-6, (dmax, ra)
        assert dmin >= K.DOC_TOI_THIEU / (1 + K.DUNG_SAI_DOC) - 1e-6, (dmin, ra)
        assert bac <= 4.0, (bac, ra)


def test_doc_bi_chan_doi_chung_do(monkeypatch):
    """ĐỐI CHỨNG ĐỎ của G1: bỏ phép khớp có chặn (ánh xạ thô vào thẳng `rut_diem`) ⇒ họ ca trên ra đường dốc > 6× và
    dải chuyển trơn thành bậc > 6 mã — đúng hỏng của bản 24/09 (bàn đo: dốc 15,6×)."""
    monkeypatch.setattr(K, "deu_hoa", lambda m, r, dau=(0.0, 1.0), doc=None: (np.clip(m, 0.0, 1.0), 0.0))
    ra = [x for x in _do_ho() if x is not None]
    assert max(d[0] for d, _ in ra) > 6.0 and max(b for _, b in ra) > 6.0, ra


def test_tron_xoa_het_khong_bao_da_khop():
    """Duyệt làn c-tone (25/09): độ tin thấp + ảnh đích CHƯA có đường RGB ⇒ trộn về đường thẳng có thể xoá hết thay
    đổi. Bản làn trả `thang` (độ tin 0,09, sai số trước 11,0) ⇒ app báo «ảnh đã khớp ảnh mẫu» — sai. Nay: `KhacNoiDung`
    (du < `DU_BO`), app báo «khác nội dung — không đổi gì». Và trên cả họ G1 không ca nào vừa `thang` vừa độ tin < 1
    khi đường khớp đủ lực KHÔNG thẳng."""
    dich, mau = _cap_dinh_hep(0.02, 0.5, 0.4)
    with pytest.raises(K.KhacNoiDung) as e:
        K.khop(dich, None, None, CurveParams(), _h(mau))
    assert K.DU_TIN < e.value.du < K.DU_BO, e.value.du
    for sig, khoi, rong in _HO_DINH_HEP:
        d, m_ = _cap_dinh_hep(sig, khoi, rong)
        try:
            kq = K.khop(d, None, None, CurveParams(), _h(m_))
        except K.KhacNoiDung:
            continue
        assert not (kq["thang"] and kq["doTin"] < 1.0 and kq["saiSo"]["truoc"] > 2.0), (sig, khoi, rong, kq)
    # Đường đang có KHÔNG thẳng (người dùng đã dán đường S) ⇒ trộn vẫn ghi (đường gần đường S), không từ chối oan.
    cv_s = dataclasses.replace(CurveParams(), rgb=list(DUONG_S), mode="filmlike")
    kq = K.khop(dich, None, None, cv_s, _h(mau))
    assert not kq["thang"] and kq["giam"] and kq["doTin"] < 0.2, kq


def _cap_khac_noi_dung():
    """Cùng da (0,61) + tóc (0,12), khác ÁO: mẫu áo đen (0,08), đích áo trắng (0,88) — 60 % khung hình."""
    rng = np.random.default_rng(5)

    def nd(ao):
        return _xam(_tron(rng, (0.6, lambda k: rng.normal(ao, 0.02, k)), (0.25, lambda k: rng.normal(0.61, 0.03, k)),
                          (0.15, lambda k: rng.normal(0.12, 0.02, k))))
    return nd(0.88), nd(0.08)


def test_khac_noi_dung_tu_choi(tmp_path, monkeypatch):
    dich, mau = _cap_khac_noi_dung()
    with pytest.raises(K.KhacNoiDung) as e:
        K.khop(dich, None, None, CurveParams(), _h(mau))
    assert e.value.du >= K.DU_BO
    # ĐỐI CHỨNG ĐỎ: bỏ ngưỡng từ chối ⇒ đường vẫn được ghi và ép DA (0,61) xuống tối — chuyển áo đen sang ảnh đích.
    monkeypatch.setattr(K, "DU_BO", 1e9)
    monkeypatch.setattr(K, "DU_TIN", 1e9 - 1)
    kq = K.khop(dich, None, None, CurveParams(), _h(mau))
    da = float(tonecurve.evaluate(tonecurve.prepare(kq["rgb"]), np.array([0.61]))[0])
    assert da < 0.35, (da, kq["rgb"])
    monkeypatch.undo()

    from retouch import segment
    from server import service
    monkeypatch.setattr(segment, "segment", lambda bgr: None)
    f, g = tmp_path / "dich.png", tmp_path / "mau.png"
    cv2.imwrite(str(f), np.clip(np.rint(dich * 255), 0, 255).astype(np.uint8))
    cv2.imwrite(str(g), np.clip(np.rint(mau * 255), 0, 255).astype(np.uint8))
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        st, r = _post(port, "/tone/match", {"path": str(f), "params": {}, "refPath": str(g), "refParams": {}})
        assert st == 200 and r["ok"] is False and r["lyDo"] == "khac-noi-dung" and r["duThua"] >= K.DU_BO, r
        # Cùng cặp đổi vai trò mẫu/đích cũng bị từ chối (không phụ thuộc chiều).
        st, r = _post(port, "/tone/match", {"path": str(g), "params": {}, "refPath": str(f), "refParams": {}})
        assert st == 200 and r["ok"] is False and r["lyDo"] == "khac-noi-dung", r
        # Cặp cùng nội dung qua route: ok, kèm độ tin (khuôn mới, app đọc `giam`).
        h2 = tmp_path / "s.png"
        cv2.imwrite(str(h2), np.clip(np.rint(_anh_tong_hop(11) * 255), 0, 255).astype(np.uint8))
        st, r = _post(port, "/tone/match", {"path": str(h2), "params": {}, "refPath": str(h2),
                                            "refParams": {"curve": {"rgb": DUONG_S, "mode": "filmlike"}}})
        assert st == 200 and r["ok"] and r["doTin"] == 1.0 and r["giam"] is False and "duThua" in r, r
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_do_tin_tron_ve_duong_hien_tai(monkeypatch):
    """Độ tin 0,5 ⇒ đường ghi ra = nửa đường khớp đủ + nửa đường RGB HIỆN TẠI của ảnh đích (ở đây: một đường S người
    dùng đã dán) — trong dải có pixel, sai ≤ 1,5 mức 8 bit."""
    anh = _anh_tong_hop(4)
    cv_dich = dataclasses.replace(CurveParams(), rgb=list(DUONG_S), mode="filmlike")
    cv_mau = dataclasses.replace(CurveParams(), rgb=[0.0, 0.0, 0.5, 0.62, 1.0, 1.0], mode="filmlike")
    h_mau = _h(_ra(anh, None, cv_mau))
    du_ = K.khop(anh, None, None, cv_dich, h_mau)
    assert du_["doTin"] == 1.0 and not du_["giam"], du_
    du = du_["duThua"]
    monkeypatch.setattr(K, "DU_TIN", du - 1.0)
    monkeypatch.setattr(K, "DU_BO", du + 1.0)
    nua = K.khop(anh, None, None, cv_dich, h_mau)
    assert nua["giam"] and abs(nua["doTin"] - K.do_tin(du)) < 0.01 and 0.4 < nua["doTin"] < 0.6, nua
    x = np.linspace(0.15, 0.85, 71)
    ev = lambda rgb: tonecurve.evaluate(tonecurve.prepare(rgb), x)  # noqa: E731
    mong = nua["doTin"] * ev(du_["rgb"]) + (1 - nua["doTin"]) * ev(DUONG_S)
    assert float(np.max(np.abs(ev(nua["rgb"]) - mong))) * 255 <= 1.5, (nua["rgb"], du_["rgb"])
    # Đường trộn nằm GIỮA hai đường (không vọt ra ngoài cả hai).
    lo, hi = np.minimum(ev(du_["rgb"]), ev(DUONG_S)), np.maximum(ev(du_["rgb"]), ev(DUONG_S))
    assert np.all(ev(nua["rgb"]) >= lo - 2 / 255) and np.all(ev(nua["rgb"]) <= hi + 2 / 255)
    assert K.do_tin(K.DU_TIN) == 1.0 and K.do_tin(K.DU_BO) == 0.0
    # Trộn NHẸ (độ tin 0,85 ≥ `TIN_BAO_GIAM`): đường vẫn trộn, nhưng không bật cờ báo (app không nhắc — tiếng ồn).
    monkeypatch.setattr(K, "DU_TIN", du - 0.3)
    monkeypatch.setattr(K, "DU_BO", du + 1.7)
    nhe = K.khop(anh, None, None, cv_dich, h_mau)
    assert abs(nhe["doTin"] - 0.85) < 0.01 and not nhe["giam"] and nhe["rgb"] != du_["rgb"], nhe


_DEMO = ROOT.parent / "Demo" / "Ảnh Raw demo"


def _demo(n: int) -> Path | None:
    if not _DEMO.is_dir():
        return None
    for f in _DEMO.iterdir():
        if f.name.startswith(f"demo_train_{n}.") and f.suffix.lower() in (".jpg", ".jpeg"):
            return f
    return None


def test_anh_that_cung_buoi_va_co_y_lech():
    import copy
    from retouch import lay_mau, pipeline, segment
    tep = {n: _demo(n) for n in (8, 9, 10, 35)}
    if any(v is None for v in tep.values()):
        pytest.skip("máy không có bộ ảnh Demo (không nằm trong git)")
    if segment.segment(np.full((64, 64, 3), 0.5, np.float32)) is None:
        pytest.skip("segmenter không chạy được trên máy này")
    look = RetouchParams()
    look.curve = dataclasses.replace(look.curve, rgb=list(DUONG_S), mode="filmlike")
    lech = copy.deepcopy(look)
    lech.color = dataclasses.replace(look.color, exposure=-0.6)
    kq = K.khop_file(tep[10], dataclasses.asdict(lech), tep[9], dataclasses.asdict(look), 800)
    assert kq["ok"] and kq["doTin"] == 1.0 and not kq["giam"] and kq["matNa"]["dich"] != "khong", kq
    dmax, dmin = K.do_doc(kq["curve"]["rgb"])
    assert dmax <= K.DOC_TOI_DA * (1 + K.DUNG_SAI_DOC) + 1e-6 and dmin >= K.DOC_TOI_THIEU / (1 + K.DUNG_SAI_DOC) - 1e-6

    def L(bgr):
        return cv2.cvtColor(np.clip(bgr, 0, 1).astype(np.float32), cv2.COLOR_BGR2Lab)[..., 0]
    t = pipeline._tuning()
    dung = K._dau_ra_tong(np.asarray(lay_mau.dau_vao_levels(tep[10], look, t, 800)[0], np.float32), look)
    vao = np.asarray(lay_mau.dau_vao_levels(tep[10], lech, t, 800)[0], np.float32)
    khop_ = copy.deepcopy(lech)
    khop_.curve = dataclasses.replace(lech.curve, rgb=kq["curve"]["rgb"], mode=kq["curve"]["mode"])
    alpha, _ = tu_can_levels.mat_na_chu_the(tep[10], vao, 800)
    chu = alpha > 0.5
    dan = float(np.median(np.abs(L(K._dau_ra_tong(vao, lech)) - L(dung))[chu]))
    sau = float(np.median(np.abs(L(K._dau_ra_tong(vao, khop_)) - L(dung))[chu]))
    assert sau <= 0.6 * dan, (sau, dan)
    with pytest.raises(K.KhacNoiDung):
        K.khop_file(tep[35], dataclasses.asdict(lech), tep[8], dataclasses.asdict(look), 800)


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-q"]))
