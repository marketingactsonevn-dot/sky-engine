#!/usr/bin/env python3
"""
MỊN DA ĐA TẦNG — `skin.smooth_method = "cbdl"` + `skin.cbdl_fine/mid/coarse` (HM-RT-21, 24/09).

Thuật toán ở `retouch/cbdl.py`; móc vào pipeline ở bước «smooth» của vòng mặt, ngay sau `freqsep.smooth_skin`
(KHÔNG sửa `freqsep.py`). Số đo chất lượng trên ảnh thật ở `engine/bench/do_cbdl.py`. File này là CỔNG — ảnh nhỏ.

CỬA
    1  IDENTITY — phương pháp mặc định `freqsep`: `pipeline.apply` TRÙNG BIT bản `pipeline.py` TRƯỚC mục này (nạp
       từ fixture `GOC_TRUOC`) trên 4 bộ thanh; «cbdl» mà `freq_sep` = 0 cũng trùng bit (thanh chính là cổng).
    2  Đối chứng dương trên ảnh thật + đốm vẽ: đốm bán kính 0,03 IPD giảm ≥ 35 % mà dải vân mịn (DoG độc lập) còn
       ≥ 99 %; ở mức tối đa, đa tầng giảm đốm nhiều hơn VÀ giữ vân hơn tách tần số.
    3  Cổng giữ cạnh: mảng tối mạnh (0,25, cỡ bóng hốc mắt) giữ ≥ 70 % biên độ; PHÁ CỐ Ý (`_TAU` = 10 ⇒ cổng mở
       hết) thì còn < 40 % — cửa chứng minh phép đo bắt được.
    4  Chỉ trong da: ngoài mask da × bảo vệ (m = 0) trùng bit đầu vào; trong da có đổi.
    5  Ba thanh là ba cặp tầng thật: chỉ Fine Texture ⇒ đổi dải mịn nhiều nhất; chỉ Broad Unevenness ⇒ dải mịn
       gần như không đổi.
    6  Bất biến độ phân giải: cùng ảnh ở 900 px và 1 800 px, tỉ lệ giảm dải trung (theo IPD) lệch ≤ 25 %.
    7  Pipeline: chọn «cbdl» đổi ảnh; khoá đoạn chân dung đổi theo `smooth_method` và theo từng thanh `cbdl_*`
       (không có ô đệm trả ảnh cũ); cọ cục bộ 'skin' bọc cả bước mới.
    8  Hợp đồng hai bản chép tay: `types.ts` (kiểu + TEMPLATE) ↔ `SkinParams`; cờ `/health` `skinCbdl`; giá trị rác
       của `smooth_method` rơi về đường cũ.

Chạy:  engine/.venv/bin/python -u tests/test_cbdl.py       (~1 phút)
"""
from __future__ import annotations

import atexit
import dataclasses
import gzip
import hashlib
import importlib.util
import re
import shutil
import sys
import tempfile
import time
import types
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import cbdl, core, freqsep, landmarks, masks, pipeline, tuning  # noqa: E402
from retouch.params import RetouchParams, SkinParams  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo" / "BCPP_03062026_L3_8.JPG"
#: `pipeline.py` as it was just before HM-RT-21 — the baseline that gate 1 compares bit for bit.
GOC_TRUOC = "moc_truoc/pipeline_cbdl.py.gz"   # bản chép `gzip -9n` trong kho — KHÔNG đọc lịch sử Git (nguồn gốc: moc_truoc/NGUON.md)
SHA_TRUOC = "010c8ad8a3fbe73ea6128bcbaadf2f9a250aeef49ca7469c4ac93aba78ae5481"   # sha256 bản giải nén


def _doc_moc_truoc() -> str:
    """Mã nguồn bản trước từ fixture. Thiếu file / hỏng gzip / lệch sha256 ⇒ NÉM (cửa 1 đỏ), không bỏ qua."""
    raw = gzip.decompress((Path(__file__).resolve().parent / GOC_TRUOC).read_bytes())
    assert hashlib.sha256(raw).hexdigest() == SHA_TRUOC, f"{GOC_TRUOC} lệch sha256 ghi ở moc_truoc/NGUON.md"
    return raw.decode("utf-8")

_TMP: Path | None = None
_CACHE: dict = {}


def _tmp() -> Path:
    global _TMP
    if _TMP is None:
        _TMP = Path(tempfile.mkdtemp(prefix="cbdl-"))
        atexit.register(shutil.rmtree, _TMP, True)
    return _TMP


def _anh(canh: int = 900):
    """Ảnh mẫu thu về `canh` px + khuôn mặt + MaskCache."""
    if canh not in _CACHE:
        src = core.imread(str(DEMO))
        h, w = src.shape[:2]
        s = min(1.0, canh / max(h, w))
        bgr = core.to_float(cv2.resize(src, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA))
        t = tuning.EngineTuning()
        faces = landmarks.detect(bgr, oval_points=t.oval_points)
        assert faces, f"không dò được mặt: {DEMO}"
        _CACHE[canh] = (bgr, faces, t)
    bgr, faces, t = _CACHE[canh]
    return bgr, faces, t, masks.MaskCache(bgr, faces[0], t)


def _g(x: np.ndarray, sigma: float) -> np.ndarray:
    return cv2.GaussianBlur(x, (0, 0), max(0.5, sigma), borderType=cv2.BORDER_REFLECT)


def _y(bgr: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(np.clip(bgr, 0, 1).astype(np.float32), cv2.COLOR_BGR2GRAY)


def _dai_min(y: np.ndarray, ipd: float) -> np.ndarray:
    """Dải vân mịn ĐỘC LẬP với cả hai thuật toán: src − G(0,007 IPD)."""
    return y - _g(y, 0.007 * ipd)


def _dai_trung(y: np.ndarray, ipd: float) -> np.ndarray:
    return _g(y, 0.014 * ipd) - _g(y, 0.056 * ipd)


def _rms(x: np.ndarray, w: np.ndarray) -> float:
    return float(np.sqrt((x * x * w).sum() / max(1.0, w.sum())))


def _dia(bgr: np.ndarray, cx: float, cy: float, r: float, d: float) -> np.ndarray:
    """Cộng `d` (0..1, cả ba kênh) lên một đĩa mềm."""
    h, w = bgr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    k = np.clip((r - np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)) / max(r * 0.5, 1.0), 0.0, 1.0)
    k = k * k * (3.0 - 2.0 * k)
    return (bgr + (d * k)[..., None]).astype(np.float32)


def _pipeline_truoc() -> types.ModuleType:
    """`retouch/pipeline.py` bản `GOC_TRUOC`, nạp như một module anh em trong gói `retouch`."""
    if "truoc" not in _CACHE:
        src = _doc_moc_truoc()
        assert "cbdl" not in src, f"{GOC_TRUOC} đã biết cbdl — sai mốc so"
        p = _tmp() / "pipeline_truoc.py"
        p.write_text(src, encoding="utf-8")
        spec = importlib.util.spec_from_file_location("retouch._pipeline_truoc_hm_rt_21", p)
        mod = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = mod
        spec.loader.exec_module(mod)
        _CACHE["truoc"] = mod
    return _CACHE["truoc"]


def _p(**skin) -> RetouchParams:
    return RetouchParams.from_dict({"skin": skin})


# ── 1 ───────────────────────────────────────────────────────────────────────────────────────────
def test_cua1_mac_dinh_trung_bit_ban_truoc() -> None:
    assert SkinParams().smooth_method == "freqsep" and not cbdl.bat(SkinParams())
    cu = _pipeline_truoc()
    bgr, faces, t, _ = _anh(640)
    bo = [
        ({}, {}),
        ({"freq_sep": 45, "even": 40, "sculpt": 25, "skin_softening": 20}, {}),
        ({"freq_sep": 60, "textured_smoothing": 30, "high_frequency": 30}, {}),
        # «cbdl» mà thanh chính 0 ⇒ tháp không chạy, tách tần số nhận đúng các thanh cũ ⇒ trùng bit.
        ({"textured_smoothing": 30, "skin_softening": 20}, {"smooth_method": "cbdl"}),
    ]
    n = 0
    for chung, moi in bo:
        a = cu.apply(bgr.copy(), _p(**chung), t, faces=faces)
        b = pipeline.apply(bgr.copy(), _p(**chung, **moi), t, faces=faces)
        a = a[0] if isinstance(a, tuple) else a
        b = b[0] if isinstance(b, tuple) else b
        assert a.shape == b.shape and np.array_equal(a, b), \
            f"lệch bản {GOC_TRUOC} ở {chung | moi}: max|Δ| {float(np.abs(a - b).max()) * 255:.4f}/255"
        n += 1
    print(f"      {n} bộ thanh trùng bit bản {GOC_TRUOC}")


# ── 2 ───────────────────────────────────────────────────────────────────────────────────────────
#: Đốm «thâm/loang nhỏ»: đĩa bán kính 0,03 IPD (≈ 4 mm), tối 0,05 (13/255). MaskCache dựng từ ảnh GỐC — đốm vẽ
#: tối quá thì bộ nhận da có thể loại nó khỏi da, và phép đo sẽ đo bộ nhận da chứ không đo thuật toán.
_R_DOM = 0.03


def _canh_dom():
    bgr, faces, t, mc = _anh(900)
    face = faces[0]
    r = _R_DOM * float(face.ipd)
    tam = [face.from_canonical(np.array([[x, y]], np.float32))[0] for x, y in ((-0.5, 0.62), (0.5, 0.62))]
    img = bgr
    for cx, cy in tam:
        img = _dia(img, float(cx), float(cy), r, -0.05)
    return img, face, t, mc, tam, r


def _do_dom(out: np.ndarray, tam, r) -> float:
    """Độ sâu trung bình của đốm: nền quanh (vành 1,4–1,7 r) − lõi đốm (< 0,5 r), trên kênh sáng."""
    y = _y(out)
    h, w = y.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    sau = []
    for cx, cy in tam:
        d = np.sqrt((xx - float(cx)) ** 2 + (yy - float(cy)) ** 2)
        sau.append(float(y[(d > 1.4 * r) & (d < 1.7 * r)].mean() - y[d < 0.5 * r].mean()))
    return float(np.mean(sau))


def test_cua2_doi_chung_duong_dom_va_van() -> None:
    img, face, t, mc, tam, r = _canh_dom()
    ipd = float(face.ipd)
    loi = (freqsep._face_mask(mc) > 0.9).astype(np.float32)
    min0 = _rms(_dai_min(_y(img), ipd), loi)
    sau0 = _do_dom(img, tam, r)
    kq = {}
    for ten, out in (
        ("cbdl", cbdl.smooth(img, face, SkinParams(freq_sep=100, smooth_method="cbdl", cbdl_mid=100), t, mc)),
        ("freqsep", freqsep.smooth_skin(img, face, SkinParams(freq_sep=100), t, mc)),
    ):
        kq[ten] = (1.0 - _do_dom(out, tam, r) / sau0, _rms(_dai_min(_y(out), ipd), loi) / min0)
    (g_cb, v_cb), (g_fs, v_fs) = kq["cbdl"], kq["freqsep"]
    print(f"      đốm 4 mm sâu {sau0 * 255:.1f}/255 — đa tầng 100: −{g_cb:.1%}, vân mịn còn {v_cb:.4f} · "
          f"tách tần số 100: −{g_fs:.1%}, vân {v_fs:.4f}")
    assert g_cb >= 0.35, f"đốm chỉ giảm {g_cb:.1%}"
    assert v_cb >= 0.99, f"dải vân mịn còn {v_cb:.4f} < 0,99"
    assert g_cb > g_fs and v_cb > v_fs, "ở mức tối đa, đa tầng phải giảm đốm nhiều hơn VÀ giữ vân hơn tách tần số"


# ── 3 ───────────────────────────────────────────────────────────────────────────────────────────
def _bien_do_canh(tau: float | None) -> float:
    """Tỉ lệ còn lại của một mảng tối MẠNH (đĩa 0,06 IPD, tối 0,25 — cỡ bóng hốc mắt / cánh mũi) ở mức tối đa."""
    bgr, faces, t, mc = _anh(900)
    face = faces[0]
    ipd = float(face.ipd)
    rr = 0.06 * ipd
    cx, cy = (float(v) for v in face.from_canonical(np.array([[-0.5, 0.62]], np.float32))[0])
    img = _dia(bgr, cx, cy, rr, -0.25)
    cu = cbdl._TAU
    try:
        if tau is not None:
            cbdl._TAU = tau
        out = cbdl.smooth(img, face, SkinParams(freq_sep=100, smooth_method="cbdl", cbdl_mid=100,
                                                cbdl_coarse=100), t, mc)
    finally:
        cbdl._TAU = cu
    h, w = img.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    lop, loi = (d > 1.4 * rr) & (d < 1.7 * rr), d < 0.5 * rr
    return float(_y(out)[lop].mean() - _y(out)[loi].mean()) / float(_y(img)[lop].mean() - _y(img)[loi].mean())


def test_cua3_cong_giu_canh_va_pha_co_y() -> None:
    giu = _bien_do_canh(None)
    pha = _bien_do_canh(10.0)
    print(f"      mảng tối 0,25 còn {giu:.1%} · phá cố ý (_TAU = 10, cổng mở) còn {pha:.1%}")
    assert giu >= 0.70, f"mảng tối mạnh chỉ còn {giu:.1%} biên độ — cổng giữ cạnh hỏng"
    assert pha < 0.40, f"PHÁ CỐ Ý (_TAU = 10) mà mảng vẫn còn {pha:.1%} — phép đo mù"


# ── 4 ───────────────────────────────────────────────────────────────────────────────────────────
def test_cua4_chi_trong_da() -> None:
    bgr, faces, t, mc = _anh(900)
    out = cbdl.smooth(bgr, faces[0], SkinParams(freq_sep=80, smooth_method="cbdl", cbdl_fine=50), t, mc)
    m = freqsep._face_mask(mc)
    ngoai = m <= 0.0
    assert np.array_equal(out[ngoai], bgr[ngoai]), "ngoài mask da có điểm ảnh bị đổi"
    trong = m > 0.9
    assert float(np.abs(out[trong] - bgr[trong]).mean()) * 255 > 0.05, "trong da không đổi gì"
    tat = cbdl.smooth(bgr, faces[0], SkinParams(freq_sep=80), t, mc)
    assert np.array_equal(tat, bgr) and tat is not bgr, "freqsep mặc định ⇒ cbdl.smooth trả bản sao trùng bit"


# ── 5 ───────────────────────────────────────────────────────────────────────────────────────────
def test_cua5_ba_cap_tang() -> None:
    bgr, faces, t, mc = _anh(900)
    ipd = float(faces[0].ipd)
    loi = (freqsep._face_mask(mc) > 0.9).astype(np.float32)
    y0 = _y(bgr)
    m0, t0 = _rms(_dai_min(y0, ipd), loi), _rms(_dai_trung(y0, ipd), loi)

    def do(**w):
        base = dict(cbdl_fine=0, cbdl_mid=0, cbdl_coarse=0)
        base.update(w)
        o = _y(cbdl.smooth(bgr, faces[0], SkinParams(freq_sep=100, smooth_method="cbdl", **base), t, mc))
        return _rms(_dai_min(o, ipd), loi) / m0, _rms(_dai_trung(o, ipd), loi) / t0

    f_min, _ = do(cbdl_fine=100)
    c_min, c_trung = do(cbdl_coarse=100)
    _, t_trung = do(cbdl_mid=100)
    assert f_min < 0.99, f"Fine Texture 100 mà dải mịn còn {f_min:.4f}"
    assert c_min > 0.998, f"Broad Unevenness 100 mà dải mịn còn {c_min:.4f} — lấn sang vân"
    assert t_trung < c_trung, "Blotches phải giảm dải trung nhiều hơn Broad Unevenness"
    print(f"      mịn: fine {f_min:.4f} / coarse {c_min:.4f} · trung: mid {t_trung:.4f} / coarse {c_trung:.4f}")


# ── 6 ───────────────────────────────────────────────────────────────────────────────────────────
def test_cua6_bat_bien_do_phan_giai() -> None:
    kq = []
    for canh in (900, 1800):
        bgr, faces, t, mc = _anh(canh)
        ipd = float(faces[0].ipd)
        loi = (freqsep._face_mask(mc) > 0.9).astype(np.float32)
        out = cbdl.smooth(bgr, faces[0], SkinParams(freq_sep=100, smooth_method="cbdl", cbdl_mid=100), t, mc)
        kq.append(1.0 - _rms(_dai_trung(_y(out), ipd), loi) / _rms(_dai_trung(_y(bgr), ipd), loi))
    lech = abs(kq[1] - kq[0]) / max(kq)
    assert lech <= 0.25, f"giảm dải trung 900 px {kq[0]:.4f} vs 1800 px {kq[1]:.4f} — lệch {lech:.0%}"
    print(f"      giảm dải trung: 900 px {kq[0]:.4f} · 1 800 px {kq[1]:.4f} (lệch {lech:.0%})")


# ── 7 ───────────────────────────────────────────────────────────────────────────────────────────
def test_cua7_pipeline_khoa_va_co() -> None:
    bgr, faces, t, _ = _anh(640)
    p_fs = _p(freq_sep=45)
    p_cb = _p(freq_sep=45, smooth_method="cbdl")
    a = pipeline.apply(bgr.copy(), p_fs, t, faces=faces)
    b = pipeline.apply(bgr.copy(), p_cb, t, faces=faces)
    a = a[0] if isinstance(a, tuple) else a
    b = b[0] if isinstance(b, tuple) else b
    assert not np.array_equal(a, b), "chọn «cbdl» mà ảnh không đổi"
    k = lambda p: pipeline.khoa_doan(pipeline.DOAN_PORTRAIT, p)  # noqa: E731
    assert k(p_fs) != k(p_cb), "khoá đoạn chân dung không đổi theo `smooth_method` ⇒ ô đệm trả ảnh cũ"
    for f in ("cbdl_fine", "cbdl_mid", "cbdl_coarse"):
        assert k(p_cb) != k(_p(freq_sep=45, smooth_method="cbdl", **{f: 55})), f"khoá mù `{f}`"
    src = (ROOT / "engine" / "retouch" / "pipeline.py").read_text(encoding="utf-8")
    i = src.index("cbdl.smooth(out, face, p.skin")
    j = src.index('localmask.blend_win(was, out, lmask("skin"), box)', i)
    assert src.rfind("was = out", 0, i) > src.rfind('step("smooth")', 0, i), "bước mới phải nằm trong mốc `was`"
    # Đo theo CẤU TRÚC, không theo số ký tự: lời gọi dài thêm vì cờ công thức (≥ 7 chân tóc · ≥ 8 hành lang) vẫn phải
    # được cọ 'skin' bọc NGAY sau — giữa dấu đóng ngoặc của lời gọi và `blend_win` chỉ còn khoảng trắng/chú thích.
    sau, sau_i = 0, i + len("cbdl.smooth")
    for sau_i in range(sau_i, j):
        sau += {"(": 1, ")": -1}.get(src[sau_i], 0)
        if sau == 0 and src[sau_i] == ")":
            break
    giua = [d.strip() for d in src[sau_i + 1:j].splitlines()]
    giua[-1:] = [d for d in giua[-1:] if d != "out ="]          # `out = localmask.blend_win(…)` — phép gán của chính dòng bọc
    assert all(not d or d.startswith("#") for d in giua), f"cọ 'skin' phải bọc ngay sau cbdl.smooth, giữa còn: {giua}"


# ── 8 ───────────────────────────────────────────────────────────────────────────────────────────
def test_cua8_hop_dong() -> None:
    ts = (ROOT / "app" / "src" / "lib" / "types.ts").read_text(encoding="utf-8")
    m = re.search(r"export type SkinSmoothMethod\s*=\s*([^;]+);", ts)
    assert m and tuple(re.findall(r"'([^']+)'", m.group(1))) == ("freqsep", "cbdl")
    mac = SkinParams()
    khoi = ts[ts.index("skin: {", ts.index("const TEMPLATE")):]
    khoi = khoi[:khoi.index("}")]
    assert f"smooth_method: '{mac.smooth_method}'" in khoi
    for f in ("cbdl_fine", "cbdl_mid", "cbdl_coarse"):
        assert f"{f}: {getattr(mac, f):g}," in khoi, f"TEMPLATE.skin.{f} lệch params.py"
    svc = (ROOT / "engine" / "server" / "service.py").read_text(encoding="utf-8")
    assert '"skinCbdl"' in svc, "`/health.features` chưa công bố cờ 'skinCbdl'"
    for v in (None, 5, "CBDL", "cbdl ", "x"):
        assert not cbdl.chon(SkinParams(smooth_method=v)), v   # type: ignore[arg-type]
    for v in (float("nan"), -5, "a"):
        p = SkinParams(freq_sep=v, smooth_method="cbdl")   # type: ignore[arg-type]
        try:
            assert not cbdl.bat(p), v
        except (TypeError, ValueError):
            pass


TESTS = [
    ("bất biến", "cua1_mac_dinh_trung_bit_ban_truoc", test_cua1_mac_dinh_trung_bit_ban_truoc),
    ("đối chứng", "cua2_dom_giam_van_con", test_cua2_doi_chung_duong_dom_va_van),
    ("giữ cạnh", "cua3_cong_giu_canh_va_pha_co_y", test_cua3_cong_giu_canh_va_pha_co_y),
    ("chỉ da", "cua4_chi_trong_da", test_cua4_chi_trong_da),
    ("ba cặp", "cua5_ba_cap_tang", test_cua5_ba_cap_tang),
    ("độ phân giải", "cua6_bat_bien_do_phan_giai", test_cua6_bat_bien_do_phan_giai),
    ("pipeline", "cua7_pipeline_khoa_va_co", test_cua7_pipeline_khoa_va_co),
    ("hợp đồng", "cua8_hop_dong", test_cua8_hop_dong),
]


def main() -> int:
    ok = True
    dat = 0
    print(f"ảnh nguồn: {DEMO.name} thu nhỏ · so bản trước ở {GOC_TRUOC}")
    for group, name, fn in TESTS:
        t0 = time.time()
        try:
            fn()
            dat += 1
            print(f"  ĐẠT  [{group}] {name}  ({time.time() - t0:.1f}s)")
        except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
            ok = False
            print(f"  HỎNG [{group}] {name}: {type(exc).__name__}: {exc}")
    print("=" * 72)
    print(("ĐẠT" if ok else "HỎNG") + f" {dat}/{len(TESTS)} phép · {len({g for g, _, _ in TESTS})} nhóm")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
