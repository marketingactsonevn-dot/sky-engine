#!/usr/bin/env python3
"""
GATE «ỐNG HÚT CÂN BẰNG TRẮNG» — HM-RT-01. Gom trong `npm run check:retouch:wbpick`.

BỐN VIỆC, MỖI VIỆC MỘT CÁCH HỎNG CÓ THẬT:

  A · MỘT CÔNG THỨC GAIN. Tới 23/09 công thức của thanh Nhiệt/Sắc có BA bản chép tay (`color.py`,
      `auto.py` — chú thích «CHÉP ĐÚNG mô hình…», `color_gpu.py`). Bộ giải nào không đi qua đúng
      công thức của thanh trượt thì nghiệm của nó không còn là phép đảo. Canh bằng AST trên toàn
      `retouch/`: hằng số của công thức chỉ được sống trong `color.wb_gain`. Đối chứng dương chạy
      mỗi lượt: đưa bộ dò đọc một bản chép cũ ⇒ phải bắt.
  B · TRÙNG BIT khi gộp. Lưới t, g ∈ {−150 … 150} (vượt trần để phủ kẹp ±100): `white_balance`,
      `color_gpu._scalars`, và thước Lab mặc định của bộ giải (Tự cân màu) cho ĐÚNG từng bit như
      bản đóng băng của công thức cũ ngay dưới đây. Tự cân màu trên ảnh thật do `test_auto_color`
      canh. Đo 24/09 khi gộp: 186 mục (`white_balance` trên ảnh thật, `color_gpu._scalars`,
      `auto.suggest_color` trên bốn ảnh demo bị ám) chụp trên cây cũ rồi so trên cây mới ⇒ lệch 0 bit.
  C · VÒNG KÍN. Mô hình gain KHÔNG phải một nhóm: WB(−t, −g) KHÔNG đảo được WB(t, g) (tích hai
      vector gain ≠ hằng — đo 24/09: ám +40/−20 cần −40/+23,4 mới trung tính). Nên đối chứng dương
      dựng ô xám mà nghiệm ĐÚNG đã biết: nguồn = xám / `wb_gain(t0, g0)` ⇒ ống hút phải trả (t0, g0)
      sai < 0,5, và ảnh ra qua `color.apply` THẬT phải xám (|a*b*| < 0,1). Ca của đặc tả (ô xám bị
      ám bằng chính `white_balance(+40, −20)`) được canh bằng đúng cái nó hứa: vùng chấm hết ám.
  D · KHÔNG ĐOÁN. Chấm vào DA (ảnh thật, `fixtures/mat_pd.jpg`) ⇒ cảnh báo «mau-dam»; ô cháy /
      quá tối / ngoài ảnh ⇒ `ok: false`, app không ghi gì; pixel cháy bị loại khỏi trung bình (đối
      chứng: nới ngưỡng cháy thì nghiệm lệch). Route `POST /wb/pick` qua HTTP thật + cờ `/health`.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_wb_pick.py -q
"""
from __future__ import annotations

import ast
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

from retouch import auto, color, color_gpu, core, lay_mau, tuning  # noqa: E402
from retouch.params import ColorParams  # noqa: E402

RETOUCH = ROOT / "retouch"
LUOI = (-150.0, -100.0, -50.0, -25.0, 0.0, 25.0, 50.0, 100.0, 150.0)


# =================================================================================================
# A · một công thức
# =================================================================================================

#: CHỮ KÝ của hai trục trong công thức: trục hổ phách↔lam nhân Nhiệt với {0.32, 0.02}, trục lục↔hồng
#: nhân Sắc với {0.10, 0.22}. Một mảng literal mang ĐỦ một cặp phép nhân ấy là một bản chép. Một
#: hằng lẻ thì không đủ — `nostril.py` có `half * 0.32` trong một bộ bán kính (đã gặp khi viết gate).
_CHU_KY = (frozenset({0.32, 0.02}), frozenset({0.10, 0.22}))


def _ban_chep(src: str) -> list[int]:
    """Số dòng của mọi mảng literal mang chữ ký một trục của công thức gain."""
    dong: list[int] = []
    for node in ast.walk(ast.parse(src)):
        if not isinstance(node, (ast.List, ast.Tuple)):
            continue
        hang = {v.value for el in node.elts for sub in ast.walk(el)
                if isinstance(sub, ast.BinOp) and isinstance(sub.op, ast.Mult)
                for v in (sub.left, sub.right) if isinstance(v, ast.Constant)}
        if any(ck <= hang for ck in _CHU_KY):
            dong.append(node.lineno)
    return dong


def test_cong_thuc_gain_chi_song_trong_wb_gain():
    """Hằng số của công thức gain chỉ còn ở `color.wb_gain` — mọi file khác trong `retouch/` sạch."""
    thay: dict[str, list[int]] = {}
    for f in sorted(RETOUCH.rglob("*.py")):
        d = _ban_chep(f.read_text(encoding="utf-8"))
        if d:
            thay[f.relative_to(ROOT).as_posix()] = d
    assert set(thay) == {"retouch/color.py"}, f"công thức gain còn chép ở: {thay}"
    # …và trong color.py thì đúng hai dòng (hai trục) nằm TRONG thân `wb_gain`.
    src = (RETOUCH / "color.py").read_text(encoding="utf-8")
    fn = next(n for n in ast.walk(ast.parse(src))
              if isinstance(n, ast.FunctionDef) and n.name == "wb_gain")
    assert all(fn.lineno <= d <= fn.end_lineno for d in thay["retouch/color.py"]), thay
    assert len(thay["retouch/color.py"]) == 2, thay


def test_doi_chung_bo_do_bat_ban_chep_cu():
    """ĐỐI CHỨNG DƯƠNG: đúng khối `ab_of` của `auto.py` trước 24/09 ⇒ bộ dò phải bắt (2 dòng)."""
    cu = (
        "def ab_of(t_, g_):\n"
        "    tt, gg = t_ / 100.0, g_ / 100.0\n"
        "    gain = np.array([1.0 - 0.32 * tt, 1.0 + 0.02 * tt, 1.0 + 0.32 * tt], dtype=np.float32)\n"
        "    gain *= np.array([1.0 + 0.10 * gg, 1.0 - 0.22 * gg, 1.0 + 0.10 * gg], dtype=np.float32)\n"
    )
    assert _ban_chep(cu) == [3, 4]
    # Âm: hằng rời (không nhân), hay một hằng lẻ trong bộ số khác, thì không phải bản chép.
    assert _ban_chep("x = [0.32, 0.22]\n") == []
    assert _ban_chep("ru, rv = half * 0.42, half * 0.32\n") == []


def test_mot_ten_hang_do_sang():
    """Hằng độ sáng thứ hai của `auto` (`_LUMA_BGR_LIN`, cùng giá trị `color._LUMA_BGR`) đã gỡ."""
    assert not hasattr(auto, "_LUMA_BGR_LIN")


# =================================================================================================
# B · trùng bit
# =================================================================================================


def _gain_dong_bang(t: float, g: float) -> np.ndarray | None:
    """BẢN ĐÓNG BĂNG của công thức trước 24/09 (bản `white_balance`, có kẹp ±100) — CHỈ để đối
    chứng trùng bit. Nằm trong tests/, ngoài phạm vi quét của mệnh đề A."""
    t, g = core.bipolar(t), core.bipolar(g)
    if t == 0.0 and g == 0.0:
        return None
    gain = np.array([1.0 - 0.32 * t, 1.0 + 0.02 * t, 1.0 + 0.32 * t], dtype=np.float32)
    gain *= np.array([1.0 + 0.10 * g, 1.0 - 0.22 * g, 1.0 + 0.10 * g], dtype=np.float32)
    gain /= float(np.dot(gain, np.array([0.0722, 0.7152, 0.2126], dtype=np.float32)))
    return gain


@pytest.fixture(scope="module")
def anh_lin() -> np.ndarray:
    img = core.to_float(core.imread(str(ROOT / "tests" / "fixtures" / "mat_pd.jpg")))
    return core.linear(cv2.resize(img, (160, 160), interpolation=cv2.INTER_AREA))


def test_luoi_trung_bit_ba_nguoi_dung(anh_lin):
    t = tuning.EngineTuning()
    for tt in LUOI:
        for gg in LUOI:
            ref = _gain_dong_bang(tt, gg)
            got = color.wb_gain(tt, gg)
            if ref is None:
                assert got is None, (tt, gg)
                assert color.white_balance(anh_lin, tt, gg) is anh_lin
            else:
                assert got is not None and got.dtype == np.float32
                assert got.tobytes() == ref.tobytes(), (tt, gg, got, ref)
                out = color.white_balance(anh_lin, tt, gg)
                assert out.tobytes() == (anh_lin * ref).tobytes(), (tt, gg)
            sc = color_gpu._scalars(ColorParams(temperature=tt, tint=gg), t, anh_lin.shape)["wb_gain"]
            assert (sc is None) == (ref is None) and (ref is None or sc.tobytes() == ref.tobytes())
    # Kẹp ±100 và giá trị không hữu hạn — đúng hợp đồng `core.bipolar`.
    assert color.wb_gain(150, -150).tobytes() == color.wb_gain(100, -100).tobytes()
    assert color.wb_gain(float("nan"), 0.0) is None


def test_thuoc_lab_mac_dinh_trung_bit_ban_cu():
    """Thước Lab mặc định của bộ giải (Tự cân màu) == `ab_of` cũ từng bit, mọi |t|,|g| ≤ 100."""
    rng = np.random.default_rng(7)
    for _ in range(40):
        mau = rng.uniform(0.01, 0.9, 3).astype(np.float32)
        tt, gg = (float(v) for v in rng.uniform(-100, 100, 2))
        gain = _gain_dong_bang(tt, gg)
        c = np.clip(mau * gain, 0.0, 1.0)[None, None, :]
        cu = core.to_lab(auto._gamma1(c))[0, 0, 1:3].astype(np.float64)
        assert auto._ab_sau_wb(mau, tt, gg).tobytes() == cu.tobytes(), (mau, tt, gg)


# =================================================================================================
# C · vòng kín
# =================================================================================================


def _canh(xam: float, nguon_o: np.ndarray | float, h: int = 240, w: int = 360) -> np.ndarray:
    """Ảnh gamma: nền đỏ nhạt + một ô giữa có màu tuyến tính `nguon_o`."""
    lin = np.full((h, w, 3), 0.05, np.float32)
    lin[..., 2] = 0.12
    lin[80:160, 120:240] = nguon_o
    return core.gamma(np.clip(lin, 0.0, 1.0)).astype(np.float32)


def _ab_o(img: np.ndarray) -> float:
    """|a*b*| CHÍNH XÁC của màu trung bình (tuyến tính) vùng lõi ô giữa."""
    m = core.linear(np.clip(img[90:150, 130:230], 0.0, 1.0)).reshape(-1, 3).mean(axis=0)
    return float(np.hypot(*auto._ab64(m)))


DUNG = ((-40, 20), (35, 0), (-30, 0), (0, 30), (0, -25), (-60, -40), (60, 40), (80, -10),
        (-90, 30), (25, -15))


@pytest.mark.parametrize("xam", (0.03, 0.18, 0.4, 0.6))
def test_vong_kin_nghiem_da_biet(xam):
    lam = []
    for t0, g0 in DUNG:
        o = xam / color.wb_gain(t0, g0)
        if float(o.max()) > 1.0:
            continue                     # nguồn tự cháy — không phải ca của phép đo này
        img = _canh(xam, o)
        r = lay_mau.ong_hut_wb(img, 0.5, 0.5, 0.02)
        assert r["ok"], (xam, t0, g0, r)
        assert abs(r["temperature"] - t0) < 0.5 and abs(r["tint"] - g0) < 0.5, (xam, t0, g0, r)
        ra = color.apply(img, ColorParams(temperature=r["temperature"], tint=r["tint"]))
        assert _ab_o(ra) < 0.1, (xam, t0, g0, _ab_o(ra))
        assert r["conLai"] < 0.1
        lam.append((t0, g0))
    assert len(lam) >= 7, f"lưới quá thưa ở xám {xam}: {lam}"


def test_ca_dac_ta_am_bang_white_balance():
    """Ô xám bị ám bằng CHÍNH `white_balance(+40, −20)` ⇒ sau ống hút vùng chấm hết ám.

    Đo trước khi sửa: ô có |a*b*| 6,5 (ám rõ); sau: < 0,1. Nghiệm KHÔNG phải (−40, +20) — xem C."""
    xam = 0.18
    lin = np.full((240, 360, 3), 0.05, np.float32)
    lin[..., 2] = 0.12
    lin[80:160, 120:240] = xam
    img = core.gamma(np.clip(color.white_balance(lin, 40.0, -20.0), 0.0, 1.0)).astype(np.float32)
    truoc = _ab_o(img)
    r = lay_mau.ong_hut_wb(img, 0.5, 0.5, 0.02)
    assert r["ok"] and r["trungTinh"], r
    ra = color.apply(img, ColorParams(temperature=r["temperature"], tint=r["tint"]))
    assert truoc > 5.0 and _ab_o(ra) < 0.1, (truoc, _ab_o(ra), r)


# =================================================================================================
# D · không đoán
# =================================================================================================


def test_cham_vao_da_that_co_canh_bao():
    """ĐỐI CHỨNG ÂM trên ảnh THẬT: chấm giữa vùng da (sâu nhất của mặt nạ da) ⇒ «mau-dam»."""
    from retouch import landmarks, masks
    img = core.to_float(core.imread(str(ROOT / "tests" / "fixtures" / "mat_pd.jpg")))
    h, w = img.shape[:2]
    sc = 900 / max(h, w)
    img = cv2.resize(img, (round(w * sc), round(h * sc)), interpolation=cv2.INTER_AREA)
    t = tuning.EngineTuning()
    faces = landmarks.detect(img, oval_points=t.oval_points)
    assert faces, "fixture mat_pd.jpg phải dò được mặt"
    skin = np.asarray(masks.MaskCache(img, faces[0], t).skin, np.float32)
    sau = cv2.distanceTransform((skin > 0.8).astype(np.uint8), cv2.DIST_L2, 5)
    y, x = np.unravel_index(int(np.argmax(sau)), sau.shape)
    r = lay_mau.ong_hut_wb(img, x / img.shape[1], y / img.shape[0], 0.005)
    assert r["ok"] and not r["trungTinh"] and "mau-dam" in r["canhBao"], r
    assert r["chroma"] > lay_mau.NGUONG_CHROMA


def test_xam_bi_am_manh_van_trung_tinh():
    """Xám bị ám tới ±60/±40 (C* đo tối đa 11,1) KHÔNG bị gắn cờ — ngưỡng không cắn thẻ xám."""
    for t0, g0 in ((-60, -40), (60, 40), (-60, 40), (60, -40)):
        r = lay_mau.ong_hut_wb(_canh(0.18, 0.18 / color.wb_gain(t0, g0)), 0.5, 0.5, 0.02)
        assert r["ok"] and r["trungTinh"], (t0, g0, r)


def test_o_hong_thi_khong_ghi():
    trang = np.ones((60, 60, 3), np.float32)
    assert lay_mau.ong_hut_wb(trang, 0.5, 0.5, 0.02) == {"ok": False, "lyDo": "chay-sang", "tiLeGiu": 0.0}
    assert lay_mau.ong_hut_wb(np.full((60, 60, 3), 0.01, np.float32), 0.5, 0.5, 0.02)["lyDo"] == "qua-toi"
    for x, y in ((1.2, 0.5), (0.5, -0.1), (float("nan"), 0.5)):
        assert lay_mau.ong_hut_wb(trang, x, y, 0.02) == {"ok": False, "lyDo": "ngoai-anh"}


def test_pixel_chay_bi_loai(monkeypatch):
    """Nửa ô là váy CHÁY một kênh (R = 1,0) ⇒ nghiệm bằng nghiệm của nửa xám. Đối chứng dương:
    nới ngưỡng cháy (giữ cả pixel cháy) ⇒ nghiệm lệch hẳn."""
    o = 0.18 / color.wb_gain(-30, 10)
    img = _canh(0.18, o)
    img[80:160, 180:240, 2] = 1.0                     # nửa phải của ô: kênh đỏ cháy
    sach = lay_mau.ong_hut_wb(_canh(0.18, o), 0.4, 0.5, 0.03)
    co_chay = lay_mau.ong_hut_wb(img, 0.5, 0.5, 0.03)
    assert co_chay["ok"] and co_chay["tiLeGiu"] < 0.8
    assert abs(co_chay["temperature"] - sach["temperature"]) < 0.5
    assert abs(co_chay["tint"] - sach["tint"]) < 0.5
    monkeypatch.setattr(lay_mau, "KENH_CHAY", 1.01)
    lech = lay_mau.ong_hut_wb(img, 0.5, 0.5, 0.03)
    assert abs(lech["temperature"] - sach["temperature"]) > 5.0, (lech, sach)


def test_muon_anh_cua_phien_dang_mo(monkeypatch, tmp_path):
    """`anh_nguon` mượn đúng mảng `Session.bgr` đang mở — không đọc đĩa, không dựng phiên."""
    from retouch import pipeline
    f = tmp_path / "a.png"
    cv2.imwrite(str(f), np.full((40, 60, 3), 128, np.uint8))
    gia = np.full((20, 30, 3), 0.5, np.float32)

    class _P:
        bgr = gia
    key = (str(f), pipeline.PREVIEW_MAX, False)
    monkeypatch.setitem(pipeline._SESSIONS, key, _P())
    assert lay_mau.anh_nguon(f) is gia
    monkeypatch.delitem(pipeline._SESSIONS, key)
    doc = lay_mau.anh_nguon(f)
    assert doc.shape == (40, 60, 3) and abs(float(doc.mean()) - 128 / 255) < 1e-6


# =================================================================================================
# Route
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


def test_route_wb_pick_va_co_health(tmp_path):
    from server import service
    t0, g0 = -35.0, 15.0
    img = _canh(0.3, 0.3 / color.wb_gain(t0, g0))
    f = tmp_path / "xam.png"
    cv2.imwrite(str(f), np.clip(np.rint(img * 65535.0), 0, 65535).astype(np.uint16))
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        c = HTTPConnection("127.0.0.1", port, timeout=10)
        c.request("GET", "/health")
        h = json.loads(c.getresponse().read())
        c.close()
        assert "wbPick" in h["features"]
        st, r = _post(port, "/wb/pick", {"path": str(f), "x": 0.5, "y": 0.5, "r": 0.02})
        assert st == 200 and r["ok"], r
        # Route = đúng hàm lõi trên đúng ảnh `_load` đọc (PNG 16-bit ⇒ `IMREAD_COLOR` hạ 8-bit).
        from retouch import pipeline
        truc_tiep = lay_mau.ong_hut_wb(pipeline._load(f, pipeline.PREVIEW_MAX, true_aspect=True)[0],
                                       0.5, 0.5, 0.02)
        assert {k: v for k, v in r.items() if k != "ms"} == truc_tiep, (r, truc_tiep)
        # Ô PHẲNG 8-bit không có nhiễu để hoà lượng tử: ½/255 mỗi kênh ≈ 2 đơn vị Sắc. Ảnh thật có
        # nhiễu nên trung bình ô lấy lại độ phân giải — ở đây chỉ đòi đúng BẬC.
        assert abs(r["temperature"] - t0) < 2.5 and abs(r["tint"] - g0) < 2.5, r
        assert r["ms"] >= 0
        st, _ = _post(port, "/wb/pick", {"x": 0.5, "y": 0.5})
        assert st == 400
        st, _ = _post(port, "/wb/pick", {"path": str(f), "x": "a", "y": 0.5})
        assert st == 400
        st, _ = _post(port, "/wb/pick", {"path": str(tmp_path / "khong-co.jpg"), "x": 0.5, "y": 0.5})
        assert st == 404
    finally:
        httpd.shutdown()
        httpd.server_close()


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
