#!/usr/bin/env python3
"""
NGHIỆM THU TRACK C (R1 + R2) — thiết kế Track C (nháp 06/08/2026, đã bỏ).

Phạm vi track C sau đo lan toả bit (do4/do5) KHÔNG phải «ROI cho nét heal» (đã chứng minh
không tồn tại trùng-bit — §1 thiết kế) mà là hai việc số đo nói có thật:

  R1  memo TRƯỜNG hạt (`noise._truong_hat`) + TRƯỜNG vignette (`vignette._field_memo`) theo
      (shape, params) — trùng bit THEO CẤU TẠO vì cả hai trường không đọc một pixel ảnh nào.
      Công tắc: `RETOUCH_NO_FIELD_MEMO=1` (một công tắc cho cả hai).
  R2  tách `local.strokes` theo NHÓM bằng CHIẾU GIÁ TRỊ trong khoá PortraitCache — nét cọ mask
      nhóm đuôi ("sharpen"/"noise.grain", chạy SAU điểm cắt) không đánh trượt đệm chân dung.
      Công tắc: `RETOUCH_NO_BRUSH_ROI=1`. Vân tay lược đồ MaskStroke canh trôi schema.

BA TẦNG KIỂM Ở ĐÂY:
  1. R1 đơn vị: memo bật vs tắt TRÙNG BIT trên lưới khoá (3 kind × 3 size × 2 rough × 2 shape
     grain · 4 bộ VignetteParams) + khoá nhạy ĐÚNG trường + ghi-thử ném ValueError + trần khổ.
  2. RENDER đối chứng: ≥3 kịch bản nét (nét nhỏ giữa khung · nét chạm mép · hai nét xa nhau),
     nhánh BẬT đủ (memo + chiếu + đệm) vs nhánh TẮT SẠCH (không đệm, không memo, không chiếu)
     cùng lịch sử phiên — `np.array_equal` đúng nghĩa từng bit.
  3. Chiều HIT/MISS: nét đuôi ⇒ portrait HIT + geom MISS; nét prefix/nhóm lạ ⇒ portrait MISS.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_roi_brush.py -q
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import noise, pipeline, vignette  # noqa: E402
from retouch.localmask import MaskStroke  # noqa: E402
from retouch.params import NoiseParams, RetouchParams, VignetteParams  # noqa: E402

#: Ảnh thật có mặt cho tầng render — CHỈ ĐỌC, luôn copy-thu-nhỏ về tmp trước khi dùng.
ANH_CO_MAT = ROOT.parent / "Demo" / "Ảnh Raw demo" / "demo_train_1.JPG"


# =================================================================================================
# ĐỒ NGHỀ — bật/tắt bằng CỜ MODULE (đọc ở mỗi lượt gọi), không đụng biến môi trường:
# cùng lệ với `_render_khong_dem` của test_cache_key_fields.
# =================================================================================================


def _xoa_memo_r1() -> None:
    """Dọn hai ô memo R1 về trạng thái lạnh — cho phép đo lạnh-vs-ấm tất định."""
    with noise._TRUONG_MEMO.lock:
        noise._TRUONG_MEMO.key = noise._TRUONG_MEMO.arr = None
    with vignette._FIELD_MEMO.lock:
        vignette._FIELD_MEMO.key = vignette._FIELD_MEMO.arr = None


class _TatSach:
    """Context tắt TOÀN BỘ phần mới + cả hai đệm khung — nhánh đối chứng «đường cũ thuần»."""

    def __enter__(self):
        self._cu = (noise._FIELD_MEMO_OFF, vignette._FIELD_MEMO_OFF,
                    pipeline._BRUSH_ROI_OFF, pipeline._PORTRAIT_CACHE_OFF,
                    pipeline._GEOM_CACHE_OFF)
        noise._FIELD_MEMO_OFF = vignette._FIELD_MEMO_OFF = True
        pipeline._BRUSH_ROI_OFF = True
        pipeline._PORTRAIT_CACHE_OFF = pipeline._GEOM_CACHE_OFF = True
        return self

    def __exit__(self, *a):
        (noise._FIELD_MEMO_OFF, vignette._FIELD_MEMO_OFF, pipeline._BRUSH_ROI_OFF,
         pipeline._PORTRAIT_CACHE_OFF, pipeline._GEOM_CACHE_OFF) = self._cu
        return False


def _anh_thu(h: int = 240, w: int = 320) -> np.ndarray:
    rng = np.random.default_rng(7)
    return rng.random((h, w, 3), dtype=np.float32)


# =================================================================================================
# TẦNG 1a — R1 GRAIN: trùng bit lạnh-vs-ấm-vs-tắt trên lưới khoá (nghiệm thu §3.1 thiết kế)
# =================================================================================================

_LUOI_GRAIN = [(kind, size, rough, hw)
               for kind in ("film", "mono", "digital")
               for size in (0.0, 40.0, 90.0)
               for rough in (30.0, 70.0)
               for hw in ((240, 320), (200, 260))]


@pytest.mark.parametrize("kind,size,rough,hw", _LUOI_GRAIN,
                         ids=[f"{k}-s{int(s)}-r{int(r)}-{h}x{w}"
                              for k, s, r, (h, w) in _LUOI_GRAIN])
def test_r1_grain_trung_bit(kind, size, rough, hw):
    img = _anh_thu(*hw)
    p = NoiseParams(grain_amount=60.0, grain_kind=kind, grain_size=size, grain_roughness=rough)
    cu = noise._FIELD_MEMO_OFF
    try:
        noise._FIELD_MEMO_OFF = True
        tat = noise.add(img, p)
        noise._FIELD_MEMO_OFF = False
        _xoa_memo_r1()
        lanh = noise.add(img, p)
        am = noise.add(img, p)
    finally:
        noise._FIELD_MEMO_OFF = cu
    assert np.array_equal(tat, lanh), "memo LẠNH lệch đường tắt-memo — hỏng trùng bit cấu tạo"
    assert np.array_equal(lanh, am), "memo ẤM lệch lượt lạnh — ô memo trả sai mảng"


def test_r1_grain_khoa_nhay_dung_truong():
    """Đổi TỪNG trường một: kind/size(film)/rough/shape ⇒ MISS đúng trường; amount đổi và
    size đổi ở digital (cell ép 1.0) ⇒ HIT — đúng bảng khoá §3 thiết kế."""
    img = _anh_thu()
    cu = noise._FIELD_MEMO_OFF
    try:
        noise._FIELD_MEMO_OFF = False
        _xoa_memo_r1()

        def goi(hw=None, **doi):
            p = NoiseParams(grain_amount=60.0, grain_kind="film", grain_size=40.0,
                            grain_roughness=30.0)
            for k, v in doi.items():
                setattr(p, k, v)
            noise.add(_anh_thu(*hw) if hw else img, p)
            return noise._TRUONG_MEMO.key

        k0 = goi()
        assert goi(grain_amount=90.0) == k0, "amount PHẢI ở ngoài khoá (nhân sau memo)"
        assert goi(grain_kind="mono") != k0, "đổi kind phải MISS"
        assert goi(grain_size=80.0) != k0, "đổi size (film) phải MISS"
        assert goi(grain_roughness=70.0) != k0, "đổi roughness phải MISS"
        assert goi(hw=(200, 260)) != k0, "đổi shape phải MISS"
        # digital bỏ qua size theo hành vi có sẵn ⇒ hai size cho CÙNG khoá
        ka = goi(grain_kind="digital", grain_size=10.0)
        kb = goi(grain_kind="digital", grain_size=90.0)
        assert ka == kb, "digital đổi size phải HIT (cell ép 1.0 — hành vi bỏ-qua-size có sẵn)"
    finally:
        noise._FIELD_MEMO_OFF = cu


# =================================================================================================
# TẦNG 1b — R1 VIGNETTE: 4 bộ params + khoá nhạy trọn VignetteParams
# =================================================================================================

_BO_VIG = [VignetteParams(amount=-40.0),
           VignetteParams(amount=60.0, highlights=50.0),
           VignetteParams(amount=-100.0, roundness=-80.0, feather=10.0),
           VignetteParams(amount=-40.0, midpoint=80.0)]


@pytest.mark.parametrize("vp", _BO_VIG, ids=["toi40", "sang60hl", "vuong", "mid80"])
def test_r1_vignette_trung_bit(vp):
    img = _anh_thu()
    cu = vignette._FIELD_MEMO_OFF
    try:
        vignette._FIELD_MEMO_OFF = True
        tat = vignette.apply(img, vp)
        vignette._FIELD_MEMO_OFF = False
        _xoa_memo_r1()
        lanh = vignette.apply(img, vp)
        am = vignette.apply(img, vp)
    finally:
        vignette._FIELD_MEMO_OFF = cu
    assert np.array_equal(tat, lanh) and np.array_equal(lanh, am)


def test_r1_vignette_khoa_tron_params():
    """Khoá là TRỌN VignetteParams — kể cả `highlights` dù field() không đọc nó (chiều an
    toàn, §3 thiết kế): đổi BẤT KỲ trường nào cũng phải MISS."""
    import dataclasses
    img = _anh_thu()
    cu = vignette._FIELD_MEMO_OFF
    try:
        vignette._FIELD_MEMO_OFF = False
        _xoa_memo_r1()
        vignette.apply(img, VignetteParams(amount=-40.0))
        k0 = vignette._FIELD_MEMO.key
        for f in dataclasses.fields(VignetteParams):
            vp = VignetteParams(amount=-40.0)
            setattr(vp, f.name, float(getattr(vp, f.name)) + 7.0)
            vignette.apply(img, vp)
            assert vignette._FIELD_MEMO.key != k0, f"đổi {f.name} phải MISS"
    finally:
        vignette._FIELD_MEMO_OFF = cu


# =================================================================================================
# TẦNG 1c — BẤT BIẾN CHỈ-ĐỌC + TRẦN KHỔ (rơi về đường cũ khi khung quá lớn)
# =================================================================================================


def test_r1_ghi_vao_mang_memo_nem_valueerror():
    img = _anh_thu()
    cu_n, cu_v = noise._FIELD_MEMO_OFF, vignette._FIELD_MEMO_OFF
    try:
        noise._FIELD_MEMO_OFF = vignette._FIELD_MEMO_OFF = False
        _xoa_memo_r1()
        noise.add(img, NoiseParams(grain_amount=60.0))
        vignette.apply(img, VignetteParams(amount=-40.0))
        with pytest.raises(ValueError):
            noise._TRUONG_MEMO.arr[0, 0] = 0.0
        with pytest.raises(ValueError):
            vignette._FIELD_MEMO.arr[0, 0] = 0.0
    finally:
        noise._FIELD_MEMO_OFF, vignette._FIELD_MEMO_OFF = cu_n, cu_v


def test_r1_kho_lon_khong_memo():
    """Khung > 2,3 MP (đại diện đường XUẤT): không get, không put — ô memo đứng nguyên, đường
    cũ nguyên vẹn. 2400×1000 = 2,4 MP vừa lọt qua trần, mono cho rẻ."""
    h, w = 1000, 2400
    assert h * w > noise._FIELD_MEMO_MAX_PX
    img = np.full((h, w, 3), 0.5, np.float32)
    cu_n, cu_v = noise._FIELD_MEMO_OFF, vignette._FIELD_MEMO_OFF
    try:
        noise._FIELD_MEMO_OFF = vignette._FIELD_MEMO_OFF = False
        _xoa_memo_r1()
        ra_g = noise.add(img, NoiseParams(grain_amount=60.0, grain_kind="mono"))
        ra_v = vignette.apply(img, VignetteParams(amount=-40.0))
        assert noise._TRUONG_MEMO.arr is None, "khổ lớn mà vẫn put vào memo grain"
        assert vignette._FIELD_MEMO.arr is None, "khổ lớn mà vẫn put vào memo vignette"
        # Đường cũ nguyên vẹn: so với chính đường tắt memo
        noise._FIELD_MEMO_OFF = vignette._FIELD_MEMO_OFF = True
        assert np.array_equal(ra_g, noise.add(img, NoiseParams(grain_amount=60.0,
                                                               grain_kind="mono")))
        assert np.array_equal(ra_v, vignette.apply(img, VignetteParams(amount=-40.0)))
    finally:
        noise._FIELD_MEMO_OFF, vignette._FIELD_MEMO_OFF = cu_n, cu_v


# =================================================================================================
# TẦNG 2 — RENDER ĐỐI CHỨNG TRÊN ẢNH CÓ MẶT: 3 kịch bản nét + chiều HIT/MISS
# =================================================================================================

#: Nền có ĐỦ bốn stage liên quan (grain + vignette cho R1, sharpen + grain cho nhóm đuôi R2).
_NEN = {"color": {"contrast": 10.0, "temperature": 8.0},
        "noise": {"grain_amount": 30.0},
        "sharpen": {"amount": 60.0},
        "vignette": {"amount": -40.0}}


def _net(group: str, pts, r: float = 0.03) -> MaskStroke:
    return MaskStroke(group=group, radius=r, points=list(pts))


#: Ba kịch bản BẮT BUỘC của lệnh đợt này: nét nhỏ giữa khung · nét chạm mép · hai nét xa nhau.
_KICH_BAN = {
    "net_nho_giua_khung": [_net("sharpen", (0.45, 0.45, 0.55, 0.50))],
    "net_cham_mep": [_net("noise.grain", (0.02, 0.03, 0.12, 0.01), r=0.05)],
    "hai_net_xa_nhau": [_net("sharpen", (0.08, 0.10, 0.18, 0.12)),
                        _net("noise.grain", (0.82, 0.85, 0.92, 0.90))],
}


def _params_kich_ban(strokes) -> RetouchParams:
    p = RetouchParams.from_dict(dict(_NEN))
    p.local.strokes = list(strokes)
    return p


@pytest.fixture(scope="module")
def hai_phien(tmp_path_factory):
    """Hai phiên trên CÙNG ảnh mặt 560px, đi CÙNG chuỗi thao tác, khác đúng cụm cờ — khuôn
    y hệt fixture cùng tên của test_cache_key_fields (engine không tất định theo lịch sử phiên
    nên mỗi nhánh một phiên riêng, cùng chuỗi params)."""
    if not ANH_CO_MAT.exists():
        pytest.skip(f"thiếu ảnh đo {ANH_CO_MAT}")
    goc = cv2.imread(str(ANH_CO_MAT))
    assert goc is not None
    h, w = goc.shape[:2]
    ty_le = 560.0 / max(h, w)
    nho = cv2.resize(goc, (round(w * ty_le), round(h * ty_le)), interpolation=cv2.INTER_AREA)
    duong = tmp_path_factory.mktemp("roi_brush") / "mat560.jpg"
    assert cv2.imwrite(str(duong), nho, [cv2.IMWRITE_JPEG_QUALITY, 96])

    bat = pipeline.Session(duong, 640).warm()      # nhánh BẬT ĐỦ (memo + chiếu + đệm)
    tat = pipeline.Session(duong, 640).warm()      # nhánh ĐỐI CHỨNG tắt sạch
    assert len(bat.faces) >= 1, "ảnh thử không dò ra mặt — tầng render mất hết sức nặng"

    # Ủ nền: nhánh bật ấm đệm ở params NỀN, nhánh đối chứng render cùng bước.
    nen = RetouchParams.from_dict(dict(_NEN))
    a0 = bat.render(nen)
    with _TatSach():
        b0 = tat.render(nen)
    assert np.array_equal(a0, b0), "hai nhánh lệch ngay ở params nền — hỏng dàn cảnh"
    assert bat._portrait.nbytes() > 0, "ủ xong mà ô chân dung rỗng"
    yield {"bat": bat, "tat": tat}


@pytest.mark.parametrize("ten", list(_KICH_BAN), ids=list(_KICH_BAN))
def test_tang2_kich_ban_net_trung_bit(hai_phien, ten):
    """Render BẬT vs TẮT SẠCH trùng bit cho từng kịch bản nét — «preview phải khớp bản xuất»
    thu về một phép so sánh chạy được."""
    p = _params_kich_ban(_KICH_BAN[ten])
    a = hai_phien["bat"].render(p)
    with _TatSach():
        b = hai_phien["tat"].render(p)
    if not np.array_equal(a, b):
        lech = float(np.abs(a.astype(np.float64) - b.astype(np.float64)).max())
        pytest.fail(f"{ten}: nhánh bật lệch đối chứng max|Δ|={lech:.6f} — mất trùng bit")


def test_tang2_net_duoi_hit_net_prefix_miss(hai_phien):
    """Chiều HIT/MISS của R2 trên đường render THẬT (nghiệm thu §4.2 thiết kế):
    nét đuôi ⇒ portrait HIT + geom MISS; nét prefix ("noise.reduce") và nhóm lạ ⇒ MISS."""
    s = hai_phien["bat"]

    # Nét đuôi mới trên nền đã ủ ⇒ portrait HIT, geom MISS (nội dung sau sharpen đổi).
    ph, gm = s._portrait.hits, s._geom.misses
    s.render(_params_kich_ban([_net("sharpen", (0.3, 0.3, 0.4, 0.35))]))
    assert s._portrait.hits == ph + 1, "nét cọ nhóm đuôi phải HIT đệm chân dung"
    assert s._geom.misses == gm + 1, "nét đuôi đổi nội dung trước geometry ⇒ GeomCache phải MISS"

    # Nét nhóm PREFIX ⇒ portrait MISS (nó ở trong khoá).
    pm = s._portrait.misses
    s.render(_params_kich_ban([_net("noise.reduce", (0.3, 0.3, 0.4, 0.35))]))
    assert s._portrait.misses == pm + 1, "nét nhóm prefix phải MISS đệm chân dung"

    # Nét nhóm TÊN LẠ ⇒ Ở LẠI khoá ⇒ MISS oan, không bao giờ HIT oan.
    pm = s._portrait.misses
    s.render(_params_kich_ban([_net("xyz", (0.3, 0.3, 0.4, 0.35))]))
    assert s._portrait.misses == pm + 1, "nét nhóm lạ phải MISS (chiều an toàn)"

    # Trả nhánh đối chứng về cùng lịch sử cho test sau (nếu có) — render cùng chuỗi.
    with _TatSach():
        for kb in ([_net("sharpen", (0.3, 0.3, 0.4, 0.35))],
                   [_net("noise.reduce", (0.3, 0.3, 0.4, 0.35))],
                   [_net("xyz", (0.3, 0.3, 0.4, 0.35))]):
            hai_phien["tat"].render(_params_kich_ban(kb))


def test_tang2_co_tat_roi_ve_khoa_tron(hai_phien):
    """`RETOUCH_NO_BRUSH_ROI=1` (cờ module): nét đuôi lại MISS như trước 06/08 — công tắc
    thoát hiểm phải thật sự trả về đường cũ, và ảnh không đổi một bit."""
    s = hai_phien["bat"]
    p = _params_kich_ban([_net("sharpen", (0.6, 0.6, 0.7, 0.62))])
    cu = pipeline._BRUSH_ROI_OFF
    try:
        pipeline._BRUSH_ROI_OFF = True
        pm = s._portrait.misses
        a = s.render(p)
        assert s._portrait.misses == pm + 1, "cờ tắt mà nét đuôi vẫn HIT — công tắc chết"
    finally:
        pipeline._BRUSH_ROI_OFF = cu
    with _TatSach():
        b = hai_phien["tat"].render(p)
    assert np.array_equal(a, b)


# ── CHẠY THẲNG BẰNG `python tests/test_roi_brush.py` ──────────────────────────────────────────────
# VÌ SAO PHẢI CÓ KHỐI NÀY: `tests/run_all.py` gom cả bộ bằng cách chạy `python <file>` và chỉ tin
# vào exit code. File này viết theo lối pytest (fixture + parametrize, không có hàm `main()`), nên
# chạy thẳng thì Python chỉ ĐỊNH NGHĨA 9 hàm test rồi thoát 0: không một assert nào chạy, và
# run_all báo XANH kể cả khi ROI cọ trả khác đường đầy đủ, tức nét cọ ra ảnh sai mà không ai biết.
# Một phép thử không thể trượt còn tệ hơn không có phép thử — nó nói dối. Lưới canh
# `retouch/pipeline.py` ROI cọ + memo `noise`/`vignette`.
# Uỷ nhiệm cho `pytest.main` thay vì chép tay một runner: chép tay là phải tự diễn giải fixture và
# parametrize, tức nuôi một bộ chạy thứ hai lệch dần khỏi bộ thật.
if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
