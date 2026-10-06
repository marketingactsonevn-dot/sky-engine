"""
Bộ kiểm ALPHA NGUỒN — kênh trong suốt người dùng MANG ĐẾN trong file PNG/WebP.

=================================================================================================
BẤT BIẾN ĐANG CANH GIỮ
=================================================================================================
Alpha nguồn là dữ kiện PHỤ-THUỘC-ẢNH chảy song song (xem khối «Alpha NGUỒN» trong
`retouch/pipeline.py`), chỉ chạm ảnh ở HAI mép: caro preview và kênh alpha lúc export. Ba thứ
phải đúng cùng lúc, và mỗi thứ hỏng theo một kiểu im lặng riêng:

    A-1        ảnh KHÔNG alpha (JPG, PNG 3 kênh, RGBA đục 100%) → `doc_alpha_nguon` trả None
               và MỌI đường trùng bit bản cũ. Hỏng kiểu: mọi file xuất trên đời lệch đi một
               bit không ai gọi tên được.
    EXIF       `IMREAD_COLOR` (ảnh chính) TỰ áp orientation, `IMREAD_UNCHANGED` (alpha) thì
               KHÔNG — bảng 8 ca của `_ap_orient` sai một ca là mặt nạ lệch 90°/lật gương so
               với người, không exception nào ném cả.
    HAI MÉP    preview: vùng nguồn trong suốt hiện CARO hai mức xám (không phải RGB rác dưới
               vùng trong); export: PNG giữ alpha nguồn, JPG bị ép PNG kèm cờ `forced_png`
               (như tiền lệ transparent-mode) — còn đổi nền THẬT thì nền mới phủ kín, không
               caro, không alpha nguồn.

Ảnh dựng tay từng pixel (alpha = đúng pattern kênh R) chứ không phải ảnh demo: phép so ở đây
là TRÙNG BIT và THẲNG HÀNG, một ảnh thật không cho mình biết alpha "đáng lẽ" nằm ở đâu.

Chạy:  engine/.venv/bin/python tests/test_png_alpha_nguon.py
"""
from __future__ import annotations

import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import pipeline                      # noqa: E402
from retouch.params import RetouchParams          # noqa: E402
from retouch.background import CHECKER_DARK, CHECKER_LIGHT   # noqa: E402

_TMP: Path | None = None


def _tmp() -> Path:
    global _TMP
    if _TMP is None:
        _TMP = Path(tempfile.mkdtemp(prefix="alpha-nguon-"))
    return _TMP


def _anh_rgba(h: int = 240, w: int = 320) -> np.ndarray:
    """
    Ảnh RGBA «cutout» dựng tay: nửa TRÁI đặc (chủ thể xám), nửa PHẢI trong suốt hoàn toàn
    nhưng RGB bên dưới là XANH LÁ CHÓI — đúng loại «rác dưới vùng trong» mà bug gốc phơi ra
    thành cái nền tự chế. Biên đứng phắt để đo vùng không cần chừa dải mềm.
    """
    rgba = np.zeros((h, w, 4), np.uint8)
    rgba[:, :w // 2] = (120, 120, 120, 255)       # chủ thể: xám đặc
    rgba[:, w // 2:] = (0, 255, 0, 0)             # vùng trong: RGB rác xanh lá
    return rgba


def _ghi_png(name: str, rgba: np.ndarray) -> Path:
    p = _tmp() / name
    cv2.imwrite(str(p), rgba)                     # cv2 hiểu 4 kênh là BGRA → PNG RGBA
    return p


# =================================================================================================
# Cổng `doc_alpha_nguon`: đây là toàn bộ bất biến A-1 — None nghĩa là mã mới không-làm-gì
# =================================================================================================


def test_gate_khong_alpha_tra_none():
    """JPG / PNG 3 kênh / RGBA đục 100%: cả ba phải trả None — không lối nào khác vào mã mới."""
    rng = np.random.default_rng(3)
    bgr = (rng.random((60, 80, 3)) * 255).astype(np.uint8)

    p_jpg = _tmp() / "duc.jpg"
    cv2.imwrite(str(p_jpg), bgr, [cv2.IMWRITE_JPEG_QUALITY, 95])
    p_png3 = _tmp() / "duc3.png"
    cv2.imwrite(str(p_png3), bgr)
    p_duc = _ghi_png("duc4.png", np.dstack([bgr, np.full((60, 80), 255, np.uint8)]))

    assert pipeline.doc_alpha_nguon(p_jpg) is None, "JPG phải bị chặn ngay ở đuôi file"
    assert pipeline.doc_alpha_nguon(p_png3) is None, "PNG 3 kênh phải bị chặn ở header"
    assert pipeline.doc_alpha_nguon(p_duc) is None, \
        "RGBA đục 100% là một ảnh thường — trả alpha toàn 1.0 là phá A-1 vô cớ"


def test_gate_co_alpha_tra_dung_mang():
    """PNG RGBA thật: giá trị đúng từng pixel, đúng khổ khi đưa `shape`, và palette+tRNS vẫn ăn."""
    p = _ghi_png("rgba.png", _anh_rgba())
    a = pipeline.doc_alpha_nguon(p)
    assert a is not None and a.dtype == np.float32 and a.shape == (240, 320)
    assert float(a[:, :160].min()) == 1.0 and float(a[:, 160:].max()) == 0.0

    a_nho = pipeline.doc_alpha_nguon(p, (120, 160))
    assert a_nho is not None and a_nho.shape == (120, 160), "resize theo `shape` phải ra đúng khổ"

    # PNG palette + tRNS: header không có band "A" nhưng `transparency` trong info phải mở cổng,
    # và cv2.IMREAD_UNCHANGED nở nó ra 4 kênh (đã kiểm chứng thực nghiệm khi điều tra).
    from PIL import Image
    im = Image.fromarray(cv2.cvtColor(_anh_rgba(60, 80), cv2.COLOR_BGRA2RGBA))
    pal = im.convert("P", palette=Image.Palette.ADAPTIVE)
    p_pal = _tmp() / "palette.png"
    pal.save(p_pal, transparency=0)               # ô 0 của palette khai là trong suốt
    a_pal = pipeline.doc_alpha_nguon(p_pal)
    # Palette hoá có thể xếp ô khác 0 cho vùng trong — chỉ đòi: hoặc None (không nở ra 4 kênh)
    # hoặc một mảng hợp lệ; điều KHÔNG được phép là ném ngoại lệ hay trả mảng sai khổ.
    assert a_pal is None or a_pal.shape == (60, 80)


def test_exif_8_ca_alpha_thang_hang_voi_anh_chinh():
    """
    Bất biến THẬT cần giữ — không phải «xoay đúng theo bảng» mà là «alpha thẳng hàng với ảnh
    mà engine thực sự dùng»: ảnh chính đi `_load` (IMREAD_COLOR, cv2 TỰ áp orientation), alpha
    đi IMREAD_UNCHANGED (KHÔNG áp) rồi `_ap_orient` xoay tay. Dựng ảnh có alpha = ĐÚNG kênh R,
    ghi đủ 8 cờ EXIF, và đòi hai đường ra khớp nhau từng pixel.
    """
    from PIL import Image
    h, w = 6, 8
    rgba = np.zeros((h, w, 4), np.uint8)
    patt = (np.arange(w, dtype=np.uint8)[None, :] * 10
            + np.arange(h, dtype=np.uint8)[:, None])   # bất đối xứng cả hai trục
    rgba[..., 0] = patt                                 # R
    rgba[..., 3] = patt                                 # A = R, để so thẳng hàng
    for o in range(1, 9):
        im = Image.fromarray(rgba)                      # RGBA
        ex = im.getexif()
        ex[274] = o
        p = _tmp() / f"exif_{o}.png"
        im.save(p, exif=ex)
        bgr, _ = pipeline._load(p)                      # float 0..1, ĐÃ áp orientation
        a = pipeline.doc_alpha_nguon(p, bgr.shape[:2])
        assert a is not None, f"o={o}: alpha không được dò ra"
        lech = float(np.abs(a - bgr[..., 2]).max())     # kênh R trong BGR là chỉ số 2
        assert lech < 1e-6, f"o={o}: alpha lệch ảnh chính {lech:.6f} — bảng _ap_orient sai ca này"


# =================================================================================================
# Mép PREVIEW: caro đúng vùng, và ảnh không alpha thì trùng bit
# =================================================================================================


def test_preview_caro_dung_vung_va_khong_dung_cho_khac():
    """
    Preset rỗng trên ảnh cutout: nửa trong suốt phải hiện CARO (hai mức xám của
    `checker_plate`, không phải màu rác xanh lá), nửa đặc phải giữ NGUYÊN BIT — composite
    `out*1 + plate*0` không được đổi một giá trị float nào ở vùng alpha=1.
    """
    p = _ghi_png("cutout.png", _anh_rgba())
    s = pipeline.Session(p)
    out = s.render(RetouchParams())

    trong = out[10:-10, 170:-10]                        # lòng vùng trong suốt
    assert float(np.abs(trong[..., 1] - trong[..., 0]).max()) < 1e-6, \
        "vùng trong suốt vẫn còn màu (RGB rác lộ ra?) — caro phải là xám trung tính"
    vals = np.unique(trong[..., 0])
    assert len(vals) == 2 and np.allclose(sorted(vals), [CHECKER_DARK, CHECKER_LIGHT],
                                          atol=1e-6), \
        f"caro phải đúng HAI mức xám của checker_plate, đo được {[float(v) for v in vals]}"

    dac = out[10:-10, 10:150]
    goc = s.bgr[10:-10, 10:150]
    assert float(np.abs(dac - goc).max()) == 0.0, "vùng đặc bị composite làm lệch giá trị"

    # Đổi nền THẬT thì KHÔNG caro: tấm nền mới sẽ phủ kín khung (ở đây matte còn lạnh nên khung
    # giữ nguyên phông cũ — đúng hợp đồng subject_alpha compute=False; điều đo được là caro
    # KHÔNG lọt vào nhánh replaces).
    out_mau = s.render(RetouchParams.from_dict(
        {"background": {"mode": "color", "color": [1.0, 0.0, 0.0]}}))
    assert float(np.abs(out_mau - s.bgr).max()) == 0.0, \
        "mode=color (matte lạnh) phải giữ nguyên khung — caro nguồn lọt vào nhánh đổi nền thật"

    # Mode transparent với matte LẠNH: trước vá thì preview y hệt Keep; nay alpha nguồn phải
    # cho caro hiện NGAY ở vùng nguồn trong suốt, không cần chờ 9 giây BiRefNet.
    out_ts = s.render(RetouchParams.from_dict({"background": {"mode": "transparent"}}))
    ts = out_ts[10:-10, 170:-10]
    assert float(np.abs(ts[..., 0] - trong[..., 0]).max()) < 1e-6, \
        "transparent + matte lạnh: vùng nguồn trong suốt phải hiện đúng tấm caro ấy"


def test_preview_khong_alpha_trung_bit():
    """RGBA đục 100%: `src_alpha` phải là None và preview trùng bit đường cũ (A-1 phía preview)."""
    rng = np.random.default_rng(9)
    bgr = (rng.random((120, 160, 3)) * 255).astype(np.uint8)
    p = _ghi_png("duc_preview.png", np.dstack([bgr, np.full((120, 160), 255, np.uint8)]))
    s = pipeline.Session(p)
    assert s.src_alpha is None, "ảnh đục mà src_alpha khác None thì mọi khung preview đều composite oan"
    out = s.render(RetouchParams())
    assert float(np.abs(out - s.bgr).max()) == 0.0, "preset rỗng phải trùng bit — A-1 preview vỡ"


# =================================================================================================
# Mép EXPORT: PNG giữ alpha, JPG ép PNG có khai báo, đổi nền thật thì thôi
# =================================================================================================


def _xuat(src: Path, fmt: str, params: dict | None = None, thu_muc: str = "x") -> dict:
    d = _tmp() / f"out_{thu_muc}"
    d.mkdir(exist_ok=True)
    return pipeline.render_file({"path": str(src), "params": params or {}},
                                {"outputDir": str(d), "format": fmt, "quality": 95})


def test_export_png_giu_alpha_nguon():
    """PNG vào (mode keep) → PNG ra 4 kênh, kênh alpha TRÙNG BIT alpha nguồn."""
    p = _ghi_png("giu.png", _anh_rgba())
    r = _xuat(p, "png", thu_muc="giu")
    ra = cv2.imread(r["output"], cv2.IMREAD_UNCHANGED)
    assert ra is not None and ra.ndim == 3 and ra.shape[2] == 4, "file xuất phải mang kênh alpha"
    assert np.array_equal(ra[..., 3], _anh_rgba()[..., 3]), \
        "alpha trong file phải trùng bit alpha nguồn (không crop, không resize)"
    assert not r.get("forced_png"), "đã xin PNG thì không có gì bị ép — cờ này phải vắng"


def test_export_jpg_ep_png_va_khai_ra():
    """
    JPG + nguồn có alpha là một mâu thuẫn — giải như tiền lệ transparent-mode: ép PNG và khai
    `forced_png` để UI nói ra. Composite trắng im lặng là ĐÁNH MẤT độ trong không ai cho phép.
    """
    p = _ghi_png("ep.png", _anh_rgba())
    r = _xuat(p, "jpg", thu_muc="ep")
    assert r.get("forced_png") is True, "phải khai forced_png cho UI"
    assert r["output"].endswith(".png"), f"file phải là PNG, ra {r['output']}"
    ra = cv2.imread(r["output"], cv2.IMREAD_UNCHANGED)
    assert ra is not None and ra.shape[2] == 4 and int(ra[..., 3].min()) == 0, \
        "PNG bị ép ra vẫn phải mang alpha nguồn thật"


def test_export_doi_nen_that_ton_trong_format():
    """
    Đổi nền THẬT (mode=color) thì alpha nguồn hết nghĩa: JPG được tôn trọng, không cờ ép.
    (BiRefNet không cần chạy để biết điều này — cổng nằm ở `replaces`, trước mọi model.)
    """
    p = _ghi_png("nen_that.png", _anh_rgba())
    r = _xuat(p, "jpg", params={"background": {"mode": "color", "color": [0.2, 0.2, 0.8]}},
              thu_muc="nen_that")
    assert not r.get("forced_png"), "đổi nền thật mà vẫn ép PNG là cổng replaces bị thủng"
    assert r["output"].endswith(".jpg")


def test_export_crop_xoay_alpha_di_cung_hinh_hoc():
    """
    Crop + xoay 7°: alpha phải qua CHÍNH `geometry.apply` của ảnh — khổ hai mảng khớp nhau và
    vùng đặc/trong vẫn nằm đúng phía sau phép biến đổi. Lệch hình học ở đây là lỗi im lặng
    kinh điển (hai khổ vẫn khớp, mặt nạ lệch 7° so với người).
    """
    p = _ghi_png("xoay.png", _anh_rgba())
    r = _xuat(p, "png", params={"crop": {"rect": [0.1, 0.1, 0.8, 0.8], "angle": 7.0}},
              thu_muc="xoay")
    ra = cv2.imread(r["output"], cv2.IMREAD_UNCHANGED)
    assert ra is not None and ra.shape[2] == 4
    assert ra.shape[0] == r["height"] and ra.shape[1] == r["width"], \
        "khổ alpha phải là khổ file đã ghi — alpha không đi cùng geometry thì lệch ngay đây"
    a = ra[..., 3]
    h, w = a.shape
    # Nửa trái nguồn đặc, nửa phải trong — sau crop giữa + xoay nhẹ, hai phần tư biên trái/phải
    # vẫn phải phân cực đúng phía; đo trung vị để miễn nhiễm dải nghiêng quanh biên.
    assert float(np.median(a[:, : w // 4])) == 255.0, "phía chủ thể mất đặc — alpha bị lệch/lật"
    assert float(np.median(a[:, -w // 4:])) == 0.0, "phía trong suốt bị đặc — alpha bị lệch/lật"


def test_export_khong_alpha_khong_doi_gi():
    """
    A-1 phía export: PNG 3 kênh và RGBA đục 100% xuất PNG phải ra file KHÔNG kênh alpha,
    xuất JPG không bị ép. (Trùng-bit tuyệt đối so với bản trước vá đã chốt một lần bằng
    sha256 ngoài bộ test khi giao — ở đây canh giữ vĩnh viễn phần đo được mà không cần
    binary cũ: không alpha, không cờ, không đổi đuôi.)
    """
    rng = np.random.default_rng(21)
    bgr = (rng.random((120, 160, 3)) * 255).astype(np.uint8)
    p3 = _tmp() / "a1_3kenh.png"
    cv2.imwrite(str(p3), bgr)
    pduc = _ghi_png("a1_duc.png", np.dstack([bgr, np.full((120, 160), 255, np.uint8)]))

    for src in (p3, pduc):
        r = _xuat(src, "png", thu_muc=f"a1_{src.stem}")
        ra = cv2.imread(r["output"], cv2.IMREAD_UNCHANGED)
        assert ra is not None and (ra.ndim == 2 or ra.shape[2] == 3), \
            f"{src.name}: file xuất mọc thêm kênh alpha — A-1 vỡ"
        assert not r.get("forced_png")
        rj = _xuat(src, "jpg", thu_muc=f"a1j_{src.stem}")
        assert rj["output"].endswith(".jpg") and not rj.get("forced_png"), \
            f"{src.name}: JPG bị ép đổi định dạng oan"


def test_export_transparent_matte_lanh_giu_alpha_nguon():
    """
    AUDIT 20/08 — transparent + KHÔNG matte (bản cài thiếu model BiRefNet, hoặc detect trả
    None): file PNG phải giữ ALPHA NGUỒN, vì preview đã hiện caro theo đúng alpha đó. Trước
    vá: mode transparent → `replaces()=True`, matte fail → `a_f=None` → cả hai vế của phép
    giao False → PNG ra KHÔNG kênh alpha, đục hoàn toàn — file nói dối preview.

    Mock `subject.available() = False` — đúng cách phản biện đã tái hiện: `subject_at` hỏi
    cổng này trước khi chạm model, nên False là «bản cài không có model» mà không cần xoá file.
    """
    from retouch import subject
    goc = subject.available
    subject.available = lambda: False
    try:
        p = _ghi_png("ts_lanh.png", _anh_rgba())
        r = _xuat(p, "png", params={"background": {"mode": "transparent"}}, thu_muc="ts_lanh")
        ra = cv2.imread(r["output"], cv2.IMREAD_UNCHANGED)
        assert ra is not None and ra.ndim == 3 and ra.shape[2] == 4, \
            "transparent + matte lạnh: file phải mang kênh alpha (tối thiểu là alpha nguồn)"
        assert np.array_equal(ra[..., 3], _anh_rgba()[..., 3]), \
            "alpha trong file phải TRÙNG BIT alpha nguồn — độ trong người dùng mang đến"

        # JPG + transparent vẫn ép PNG như tiền lệ, và bản ép cũng phải mang alpha nguồn.
        rj = _xuat(p, "jpg", params={"background": {"mode": "transparent"}}, thu_muc="ts_lanh_j")
        assert rj.get("forced_png") is True and rj["output"].endswith(".png")
        raj = cv2.imread(rj["output"], cv2.IMREAD_UNCHANGED)
        assert raj is not None and raj.shape[2] == 4 and int(raj[..., 3].min()) == 0, \
            "cờ forced_png mà file không có alpha là UI nói dối «đã ép PNG để giữ alpha»"
    finally:
        subject.available = goc


def test_collage_o_ton_trong_alpha_nguon():
    """
    AUDIT 20/08 — ô collage chứa PNG cutout phải COMPOSITE theo alpha nguồn lên nền ô, không
    dán RGB thô: vùng nguồn trong suốt phải cho nền canvas lộ ra, thay vì lộ màu rác nằm dưới
    alpha (preview canvas HTML của app vẽ PNG có alpha nên trông đúng — file phải khớp preview).
    """
    from retouch import collage

    # Màu dưới vùng trong suốt là 180 — nếu lộ ra trên nền trắng thì bắt được ngay.
    rgba = _anh_rgba()
    rgba[:, 160:] = (180, 180, 180, 0)
    p = _ghi_png("collage_cutout.png", rgba)
    spec = {"w": 320, "h": 240, "gutter": 0.0, "radius": 0.0,
            "background": {"type": "color", "color": "#ffffff"},   # hợp đồng payload: khoá "type"
            "cells": [{"path": str(p), "rect": {"x": 0, "y": 0, "w": 1.0, "h": 1.0}}]}
    canvas, alpha_u8 = collage.render_collage(spec, {})
    trong = canvas[10:-10, 170:-10]
    assert float(np.abs(trong - 1.0).max()) == 0.0, \
        "vùng nguồn trong suốt phải là nền trắng của canvas — RGB rác dưới alpha đang lộ ra"
    dac = canvas[10:-10, 10:150]
    assert float(np.abs(dac - 120.0 / 255.0).max()) < 1e-6, \
        "vùng đặc phải giữ nguyên màu chủ thể — composite lệch sang cả vùng alpha=1"
    assert alpha_u8 is None, "nền canvas là màu đặc thì file collage không có kênh alpha"

    # Nền canvas TRANSPARENT: kênh alpha của file phải là (phủ ô × alpha nguồn) — vùng nguồn
    # thủng phải thủng cả trong file collage, đúng phép GIAO của ảnh đơn.
    spec_ts = dict(spec)
    spec_ts["background"] = {"type": "transparent"}        # hợp đồng payload: khoá "type"
    _c2, a2 = collage.render_collage(spec_ts, {})
    assert a2 is not None and int(a2[10:-10, 170:-10].max()) == 0, \
        "nền transparent: vùng nguồn trong suốt phải trong suốt cả trong kênh alpha collage"
    assert int(a2[10:-10, 10:150].min()) == 255, "vùng đặc phải đặc trong kênh alpha collage"

    # ĐỐI CHỨNG ẢNH ĐỤC (A-1 mức collage): ảnh không alpha đi đúng đường cũ — ô dán ra
    # TRÙNG BIT bản render đơn của chính nó (mask=1 toàn ô ⇒ region = sub từng bit).
    from retouch import pipeline as _pipe
    rng = np.random.default_rng(11)
    bgr = (rng.random((240, 320, 3)) * 255).astype(np.uint8)
    pd = _tmp() / "collage_duc.png"
    cv2.imwrite(str(pd), bgr)
    spec_duc = dict(spec)
    spec_duc["cells"] = [{"path": str(pd), "rect": {"x": 0, "y": 0, "w": 1.0, "h": 1.0}}]
    c3, _ = collage.render_collage(spec_duc, {})
    don = _pipe._render_full(pd, RetouchParams(), _pipe._tuning(), None).out
    assert np.array_equal(c3, don), \
        "ảnh đục trong ô phải trùng bit bản render đơn — nhánh alpha nguồn lọt vào ảnh thường"


def test_preview_memo_caro_dung_va_biet_moi_khoa():
    """
    Memo caro của Session (audit 20/08, perf): khung SAU phải trùng bit khung ĐẦU cùng params
    (memo trả đúng thứ đã tính), và ĐỔI crop phải ra khung khác — khoá `repr(params.crop)`
    tự sinh từ dataclass, không có trường nào bị cắt tay khỏi khoá.
    """
    p = _ghi_png("memo_caro.png", _anh_rgba())
    s = pipeline.Session(p)
    r1 = s.render(RetouchParams())
    r2 = s.render(RetouchParams())                       # khung lặp — đường trúng memo
    assert np.array_equal(r1, r2), "memo caro trả khung lệch bit so với lần tính đầu"

    pc = RetouchParams.from_dict({"crop": {"rect": [0.1, 0.1, 0.8, 0.8], "angle": 7.0}})
    rc = s.render(pc)                                    # đổi crop — khoá phải đổi, MISS
    s2 = pipeline.Session(p)
    rc_tuoi = s2.render(pc)                              # phiên tươi: chưa từng có memo
    assert rc.shape == rc_tuoi.shape and np.array_equal(rc, rc_tuoi), \
        "đổi crop mà khung khác phiên tươi — memo caro trúng oan khoá cũ"


def main() -> int:
    fns = [(k, v) for k, v in sorted(globals().items())
           if k.startswith("test_") and callable(v)]
    bad = 0
    for name, fn in fns:
        try:
            fn()
            print(f"  ĐẠT   {name}")
        except AssertionError as e:                          # noqa: PERF203
            bad += 1
            print(f"  HỎNG  {name}\n        {e}")
    print("=" * 78)
    print(f"{len(fns) - bad}/{len(fns)} ĐẠT" if bad else f"ĐẠT HẾT {len(fns)} mục")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
