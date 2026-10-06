#!/usr/bin/env python3
"""
PRECOMPUTED EFFECT LAYERS (track A tier 3) — the net for the TWO layers built so far:

    · lớp ΔLab của bóng dầu   — `skintone._SHINE_MEMO` (phần không-đọc-amount của reduce_shine)
    · lớp Q của giảm nếp      — `wrinkle._LOP_MEMO`   (soft0/mid0/lift0 + hộp cần-tính)

Both layers are K=1 memos in the `color._DoanMemo` style: the tail re-runs every op VERBATIM on
the memoised arrays, so the error contract is BIT-IDENTICAL — every comparison here checks
`max|Δ| == 0.0` exactly (3 real photos × many slider levels give exactly 0.0, not "≤0.001/255";
the 0.0001/255 estimate belonged to the pure ΔLab reconstruction, which was NOT chosen).

Bốn mối nguy được canh, mỗi mối một nhóm test:
  (a) TRÙNG BIT bật-vs-tắt, CÙNG-LỊCH-SỬ: engine không tất định theo lịch sử phiên, nên hai
      nhánh đi đúng một chuỗi thao tác, khác đúng công tắc `RETOUCH_NO_LAYER_CACHE`.
  (b) KHOÁ nhạy đúng trường: amount KHÔNG vào khoá (kéo thanh của lớp phải TRÚNG ô — đó là
      toàn bộ lý do lớp tồn tại); tập vùng bật, tuning (từng trường, sinh tự động từ
      dataclasses.fields), hình học mặt PHẢI làm khoá đổi.
  (c) THANH ĐỨNG TRƯỚC: ảnh vào tầng đổi từng byte là lớp hết hạn — chuỗi kéo chéo
      (exposure-trước rồi thanh-của-lớp) so cùng-lịch-sử với đường tắt phải 0.0.
  (d) MẢNG MEMO CHỈ-ĐỌC: cú ghi lậu phải ném ValueError ngay, không hỏng im lặng khung sau.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_layer_cache.py -q
"""
from __future__ import annotations

import dataclasses
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import landmarks, masks, skintone, tuning, wrinkle  # noqa: E402
from retouch.core import imread, to_float  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

#: Ba ảnh thật, CHỈ ĐỌC — cùng bộ với phép đo nền 06/08 (mặt lớn/nhỏ/vừa, ipd 329·211·261
#: @1600). Test thu về 800px cho nhẹ; trùng-bit không phụ thuộc khổ.
DEMO = ROOT.parent / "Demo" / "Ảnh Raw demo"
ANH = ["BCPP_03062026_L3_8.JPG", "demo_train_1.JPG", "demo_train_27.JPG"]


@pytest.fixture(scope="module")
def bo_anh():
    """(bgr, face, t) cho từng ảnh — dựng MỘT lần cho cả file, mọi test chỉ ĐỌC."""
    bo = []
    for name in ANH:
        src = imread(str(DEMO / name))
        h, w = src.shape[:2]
        k = 800 / max(h, w)
        bgr = to_float(cv2.resize(src, (round(w * k), round(h * k)),
                                  interpolation=cv2.INTER_AREA))
        t = tuning.EngineTuning()
        faces = landmarks.detect(bgr, oval_points=t.oval_points)
        assert faces, f"fixture không dò được mặt: {name}"
        bgr = np.ascontiguousarray(bgr)
        bgr.setflags(write=False)          # mọi test dùng chung — ai ghi lậu là nổ ngay
        bo.append((name, bgr, faces[0], t))
    return bo


@pytest.fixture()
def memo_sach(monkeypatch):
    """Mỗi test một ô memo TRINH cho cả hai lớp — không rò trạng thái giữa các test."""
    monkeypatch.setattr(skintone, "_SHINE_MEMO", skintone._ShineMemo())
    monkeypatch.setattr(wrinkle, "_LOP_MEMO", wrinkle._LopMemo())
    yield


def _tat(monkeypatch):
    """Nhánh đối chứng: tương đương RETOUCH_NO_LAYER_CACHE=1 cho CẢ hai lớp."""
    monkeypatch.setattr(skintone, "_LAYER_OFF", True)
    monkeypatch.setattr(wrinkle, "_LAYER_OFF", True)


def _bat(monkeypatch):
    monkeypatch.setattr(skintone, "_LAYER_OFF", False)
    monkeypatch.setattr(wrinkle, "_LAYER_OFF", False)


def _p_shine(v: float):
    p = RetouchParams()
    p.blemish.reduce_shine = v
    return p.blemish


def _p_wrinkle(**vals):
    p = RetouchParams()
    for k, v in vals.items():
        setattr(p.wrinkle, k, v)
    return p.wrinkle


def _keo_len(bgr: np.ndarray) -> np.ndarray:
    """Giả lập thanh ĐỨNG TRƯỚC (exposure/foundation): ảnh vào tầng đổi ở mọi pixel."""
    return np.ascontiguousarray(np.clip(bgr * np.float32(1.06), 0.0, 1.0))


# =================================================================================================
# (a) + (c) TRÙNG BIT CÙNG-LỊCH-SỬ — chuỗi kéo thật: nhiều mức thanh, xen thanh đứng trước
# =================================================================================================


def _chay_chuoi_shine(chuoi, bgr, face, t, mc):
    return [skintone.reduce_shine(anh, face, _p_shine(mua), t, mc) for anh, mua in chuoi]


def test_shine_bat_vs_tat_cung_lich_su(bo_anh, memo_sach, monkeypatch):
    """Lớp bóng dầu: 4 mức thanh + đổi ảnh vào giữa chừng (thanh đứng trước) + quay lại —
    từng khung của nhánh BẬT trùng BIT nhánh TẮT trên cả 3 ảnh thật. Đây đồng thời là phép
    ĐO SAI SỐ THẬT của lớp theo luật chủ dự án: kết quả == 0.0, nên lớp được bật mặc định."""
    for name, bgr, face, t in bo_anh:
        keo = _keo_len(bgr)
        chuoi = [(bgr, 15.0), (bgr, 50.0), (bgr, 100.0),   # kéo thanh của lớp — HIT từ khung 2
                 (keo, 50.0),                              # thanh đứng trước đổi ảnh — hết hạn
                 (keo, 80.0),                              # lại kéo thanh của lớp trên ảnh mới
                 (bgr, 50.0)]                              # quay về ảnh cũ — dựng lại, không ôi
        _bat(monkeypatch)
        mc_on = masks.MaskCache(bgr, face, t)
        ra_on = _chay_chuoi_shine(chuoi, bgr, face, t, mc_on)
        assert skintone._SHINE_MEMO.lop is not None, f"{name}: memo không hề được nạp"

        _tat(monkeypatch)
        monkeypatch.setattr(skintone, "_SHINE_MEMO", skintone._ShineMemo())
        mc_off = masks.MaskCache(bgr, face, t)
        ra_off = _chay_chuoi_shine(chuoi, bgr, face, t, mc_off)

        for i, (a, b) in enumerate(zip(ra_on, ra_off)):
            d = float(np.abs(a - b).max())
            assert d == 0.0, f"{name} khung {i}: lệch {d} ({d * 255:.4f}/255)"


def _chay_chuoi_wrinkle(chuoi, face, t, mc):
    return [wrinkle.reduce(anh, face, pw, t, mc) for anh, pw in chuoi]


def test_wrinkle_bat_vs_tat_cung_lich_su(bo_anh, memo_sach, monkeypatch):
    """Lớp Q của wrinkle: kéo trong cùng tập vùng (HIT), ĐỔI TẬP vùng bật (phải dựng lại —
    đo được 4,49/255 nếu nội suy), thanh đứng trước đổi ảnh, rồi quay lại."""
    for name, bgr, face, t in bo_anh:
        keo = _keo_len(bgr)
        chuoi = [
            (bgr, _p_wrinkle(forehead=20.0, smile_line_l=25.0, smile_line_r=25.0)),
            (bgr, _p_wrinkle(forehead=60.0, smile_line_l=25.0, smile_line_r=25.0)),  # HIT
            (bgr, _p_wrinkle(forehead=100.0, smile_line_l=80.0, smile_line_r=80.0)), # HIT
            (bgr, _p_wrinkle(forehead=60.0)),                    # tập vùng ĐỔI — dựng lại
            (keo, _p_wrinkle(forehead=60.0)),                    # thanh đứng trước — hết hạn
            (bgr, _p_wrinkle(forehead=20.0, smile_line_l=25.0, smile_line_r=25.0)),
        ]
        _bat(monkeypatch)
        mc_on = masks.MaskCache(bgr, face, t)
        ra_on = _chay_chuoi_wrinkle(chuoi, face, t, mc_on)
        assert wrinkle._LOP_MEMO.lop is not None, f"{name}: memo không hề được nạp"

        _tat(monkeypatch)
        monkeypatch.setattr(wrinkle, "_LOP_MEMO", wrinkle._LopMemo())
        mc_off = masks.MaskCache(bgr, face, t)
        ra_off = _chay_chuoi_wrinkle(chuoi, face, t, mc_off)

        for i, (a, b) in enumerate(zip(ra_on, ra_off)):
            d = float(np.abs(a - b).max())
            assert d == 0.0, f"{name} khung {i}: lệch {d} ({d * 255:.4f}/255)"


def test_editable_doi_la_wrinkle_het_han(bo_anh, memo_sach, monkeypatch):
    """`editable` kẹp support của wsub — tức định HỘP cần-tính. Đổi editable giữa hai khung
    phải trượt memo và trùng bit đường tắt (bản đầu quên so editable là hộp ôi im lặng)."""
    name, bgr, face, t = bo_anh[0]
    pw = _p_wrinkle(forehead=40.0, smile_line_l=30.0)
    ed1 = np.ones(bgr.shape[:2], np.float32)
    ed2 = ed1.copy()
    h, w = ed2.shape
    ed2[:, w // 2:] = 0.0                       # nửa mặt phải bị khoá — hộp cần-tính co lại

    _bat(monkeypatch)
    mc_on = masks.MaskCache(bgr, face, t)
    a1 = wrinkle.reduce(bgr, face, pw, t, mc_on, editable=ed1)
    a2 = wrinkle.reduce(bgr, face, pw, t, mc_on, editable=ed2)

    _tat(monkeypatch)
    monkeypatch.setattr(wrinkle, "_LOP_MEMO", wrinkle._LopMemo())
    mc_off = masks.MaskCache(bgr, face, t)
    b1 = wrinkle.reduce(bgr, face, pw, t, mc_off, editable=ed1)
    b2 = wrinkle.reduce(bgr, face, pw, t, mc_off, editable=ed2)

    assert float(np.abs(a1 - b1).max()) == 0.0
    assert float(np.abs(a2 - b2).max()) == 0.0, "editable đổi mà lớp không hết hạn"
    assert float(np.abs(a1 - a2).max()) > 0.0, "đối chứng âm mù: editable phải đổi được ảnh"


# =================================================================================================
# (b) KHOÁ — amount KHÔNG vào; tập vùng, tuning TỪNG TRƯỜNG, hình học mặt PHẢI vào
# =================================================================================================


def test_shine_keo_thanh_cua_lop_la_trung_o(bo_anh, memo_sach, monkeypatch):
    """Toàn bộ lý do lớp tồn tại: đổi amount phải TRÚNG ô — `_shine_lop` chỉ chạy MỘT lần."""
    name, bgr, face, t = bo_anh[0]
    _bat(monkeypatch)
    mc = masks.MaskCache(bgr, face, t)
    dem = {"n": 0}
    goc = skintone._shine_lop

    def dem_lop(*a, **kw):
        dem["n"] += 1
        return goc(*a, **kw)

    monkeypatch.setattr(skintone, "_shine_lop", dem_lop)
    for mua in (15.0, 50.0, 100.0, 50.0):
        skintone.reduce_shine(bgr, face, _p_shine(mua), t, mc)
    assert dem["n"] == 1, f"kéo thanh của lớp mà lớp dựng lại {dem['n']} lần — memo vô dụng"


def test_wrinkle_keo_trong_cung_tap_la_trung_o(bo_anh, memo_sach, monkeypatch):
    name, bgr, face, t = bo_anh[0]
    _bat(monkeypatch)
    mc = masks.MaskCache(bgr, face, t)
    dem = {"n": 0}
    goc = wrinkle._lop_tan_so

    def dem_lop(*a, **kw):
        dem["n"] += 1
        return goc(*a, **kw)

    monkeypatch.setattr(wrinkle, "_lop_tan_so", dem_lop)
    for v in (20.0, 60.0, 100.0, 35.0):
        wrinkle.reduce(bgr, face, _p_wrinkle(forehead=v, smile_line_l=30.0), t, mc)
    assert dem["n"] == 1, f"kéo trong cùng tập vùng mà Q dựng lại {dem['n']} lần"
    # Bật thêm MỘT vùng: tập đổi → phải dựng lại đúng MỘT lần nữa, không hơn.
    wrinkle.reduce(bgr, face, _p_wrinkle(forehead=35.0, smile_line_l=30.0, neck=20.0), t, mc)
    assert dem["n"] == 2, "đổi tập vùng bật mà không dựng lại — chính ca 4,49/255 của hồ sơ"


def _nhich(v):
    if isinstance(v, bool):
        return not v
    if isinstance(v, (int, float)):
        return type(v)(v + 1)
    if isinstance(v, str):
        return v + "x"
    if isinstance(v, (list, tuple)):
        return type(v)([*v, 1.0])
    raise TypeError(f"chưa biết nhích kiểu {type(v)}")


def test_khoa_nhay_tung_truong_tuning(bo_anh):
    """Khoá hai lớp chụp CẢ EngineTuning (`astuple`) — nhích TỪNG trường một, khoá phải đổi.
    Sinh từ dataclasses.fields, không chép tay: thêm núm mới là tự vào lưới."""
    name, bgr, face, t = bo_anh[0]
    goc_shine = skintone._shine_key(face, t)
    goc_lop = wrinkle._lop_key(face, t, ("forehead",))
    for f in dataclasses.fields(tuning.EngineTuning):
        t2 = tuning.EngineTuning()
        try:
            setattr(t2, f.name, _nhich(getattr(t2, f.name)))
        except TypeError:
            pytest.fail(f"trường tuning {f.name} kiểu lạ — bổ sung _nhich cho nó")
        assert skintone._shine_key(face, t2) != goc_shine, f"khoá shine MÙ với {f.name}"
        assert wrinkle._lop_key(face, t2, ("forehead",)) != goc_lop, \
            f"khoá wrinkle MÙ với {f.name}"


def test_khoa_nhay_tap_vung_va_mat(bo_anh):
    """Từng slider wrinkle lật 0→bật phải đổi khoá (qua `active`); mặt dời 1px phải đổi khoá."""
    name, bgr, face, t = bo_anh[0]
    goc = wrinkle._lop_key(face, t, ())
    thay = set()
    for fld in wrinkle.SLIDER_REGIONS:
        k = wrinkle._lop_key(face, t, (fld,))
        assert k != goc, f"bật {fld} mà khoá đứng im"
        thay.add(k)
    assert len(thay) == len(wrinkle.SLIDER_REGIONS), "hai slider khác nhau ra cùng một khoá"

    doi = dataclasses.replace(face, pts=face.pts + np.float32(1.0))
    assert wrinkle._lop_key(doi, t, ()) != goc, "mặt dời mà khoá wrinkle đứng im"
    assert skintone._shine_key(doi, t) != skintone._shine_key(face, t), \
        "mặt dời mà khoá shine đứng im"


# =================================================================================================
# (d) MẢNG MEMO CHỈ-ĐỌC + trần khổ + công tắc
# =================================================================================================


def test_mang_memo_chi_doc(bo_anh, memo_sach, monkeypatch):
    """Ghi lậu vào bất kỳ mảng nào memo giữ (kể cả bản sao nguồn) phải ném ValueError."""
    name, bgr, face, t = bo_anh[0]
    _bat(monkeypatch)
    mc = masks.MaskCache(bgr, face, t)
    skintone.reduce_shine(bgr, face, _p_shine(40.0), t, mc)
    wrinkle.reduce(bgr, face, _p_wrinkle(forehead=40.0), t, mc)

    cac_mang = [skintone._SHINE_MEMO.src, wrinkle._LOP_MEMO.src]
    cac_mang += [a for a in skintone._SHINE_MEMO.lop if isinstance(a, np.ndarray)]
    cac_mang += [a for a in wrinkle._LOP_MEMO.lop if isinstance(a, np.ndarray)]
    assert len(cac_mang) >= 7, "memo thiếu mảng — cấu trúc lớp đã đổi, cập nhật test"
    for a in cac_mang:
        with pytest.raises(ValueError):
            a[(0,) * a.ndim] = 0.5


def test_tran_kho_va_cong_tac(bo_anh, memo_sach, monkeypatch):
    """Quá trần pixel hoặc công tắc bật: đi đường cũ, memo TRỐNG, kết quả vẫn đúng."""
    name, bgr, face, t = bo_anh[0]
    _bat(monkeypatch)
    monkeypatch.setattr(skintone, "_LAYER_MAX_PX", 10)
    monkeypatch.setattr(wrinkle, "_LAYER_MAX_PX", 10)
    mc = masks.MaskCache(bgr, face, t)
    a1 = skintone.reduce_shine(bgr, face, _p_shine(40.0), t, mc)
    a2 = wrinkle.reduce(bgr, face, _p_wrinkle(forehead=40.0), t, mc)
    assert skintone._SHINE_MEMO.lop is None and wrinkle._LOP_MEMO.lop is None, \
        "quá trần mà memo vẫn giữ mảng — khổ xuất 45 MP sẽ nổ RAM"

    monkeypatch.setattr(skintone, "_LAYER_MAX_PX", 2_300_000)
    monkeypatch.setattr(wrinkle, "_LAYER_MAX_PX", 2_300_000)
    b1 = skintone.reduce_shine(bgr, face, _p_shine(40.0), t, mc)
    b2 = wrinkle.reduce(bgr, face, _p_wrinkle(forehead=40.0), t, mc)
    assert float(np.abs(a1 - b1).max()) == 0.0
    assert float(np.abs(a2 - b2).max()) == 0.0


def test_amount_0_tra_nguyen_anh(bo_anh, memo_sach, monkeypatch):
    """Hợp đồng cũ giữ nguyên: amount 0 trả về CHÍNH mảng vào (shine) / bản sao (wrinkle),
    kể cả khi memo đang ấm từ một amount khác."""
    name, bgr, face, t = bo_anh[0]
    _bat(monkeypatch)
    mc = masks.MaskCache(bgr, face, t)
    skintone.reduce_shine(bgr, face, _p_shine(40.0), t, mc)      # ủ memo
    ra = skintone.reduce_shine(bgr, face, _p_shine(0.0), t, mc)
    assert ra is bgr
    r0 = wrinkle.reduce(bgr, face, _p_wrinkle(), t, mc)
    assert r0 is not bgr and float(np.abs(r0 - bgr).max()) == 0.0


# =================================================================================================
# (e) MEMO RIDGE PHẢI THEO NỘI DUNG — lớp bug §1.2 «quên trường khoá», vá 10/08/2026
# =================================================================================================


def _ridge_hop(bgr, face, t):
    """Hộp làm việc + một lần gọi `_ridge_cached` trên chính hộp đó."""
    box = wrinkle._work_box(face, bgr.shape[:2])
    return box, wrinkle._ridge_cached(bgr, face, t, masks.MaskCache(bgr, face, t), box)


def test_ridge_memo_theo_noi_dung(bo_anh):
    """
    CÙNG `MaskCache`, CÙNG hộp/mặt/tuning, nhưng ẢNH ĐƯA VÀO khác byte ⇒ ridge phải khác.

    This was a real, measured bug: `_ridge_cached` runs on the image AFTER color/blemish (it
    changes every frame while a colour slider is dragged, and between the Telea frame and the
    LaMa-patched frame), while `MaskCache` is built from the SOURCE image and lives for the whole
    session. The old key had no content component, so the memo returned another frame's ridge
    map: a peak error of 22.5/255 on the final image, while the wrinkle effect itself is only
    26–35/255.

    Test đi thẳng vào memo chứ không qua `reduce`: tầng trên (`_LOP_MEMO`) so byte `src` nên
    nó che mất bệnh ở đường một mặt — chính vì thế bệnh sống được lâu.
    """
    name, bgr, face, t = bo_anh[1]
    mc = masks.MaskCache(bgr, face, t)
    box = wrinkle._work_box(face, bgr.shape[:2])

    r_goc = wrinkle._ridge_cached(bgr, face, t, mc, box)
    khac = np.ascontiguousarray(bgr.copy())
    y0, y1, x0, x1 = box
    # một vệt tối thuôn dài GIỮA hộp — đúng thứ Frangi sinh ra để bắt, nên ridge buộc phải đổi
    cv2.line(khac, (x0 + (x1 - x0) // 4, y0 + (y1 - y0) // 2),
             (x0 + 3 * (x1 - x0) // 4, y0 + (y1 - y0) // 2), (0.0, 0.0, 0.0), 3)
    khac.setflags(write=False)
    r_khac = wrinkle._ridge_cached(khac, face, t, mc, box)

    assert float(np.abs(r_khac - r_goc).max()) > 0.0, \
        "ảnh vào đổi mà memo trả lại ridge cũ — khoá thiếu thành phần nội dung (§1.2)"
    # và phải ĐÚNG bằng bản dựng từ một cache trinh, không phải một bản đồ nào khác
    r_that = wrinkle._ridge_cached(khac, face, t, masks.MaskCache(khac, face, t), box)
    assert float(np.abs(r_khac - r_that).max()) == 0.0

    # nội dung QUAY LẠI như cũ thì phải TRÚNG ô cũ (memo còn giá trị, không phải bị vô hiệu)
    assert wrinkle._ridge_cached(bgr, face, t, mc, box) is r_goc


def test_ridge_memo_co_tran(bo_anh):
    """
    Khoá mang nội dung ⇒ kéo thanh màu đẻ khoá MỚI mỗi khung. Không có trần thì đó là đường
    rò y hệt ô LaMa (613 MB/3 phiên, đo 09/08). `masks._RIDGE_LRU_CAP` phải chặn được.
    """
    name, bgr, face, t = bo_anh[1]
    mc = masks.MaskCache(bgr, face, t)
    box = wrinkle._work_box(face, bgr.shape[:2])
    for i in range(masks._RIDGE_LRU_CAP + 6):
        anh = np.ascontiguousarray(np.clip(bgr * (1.0 + 0.01 * (i + 1)), 0.0, 1.0))
        wrinkle._ridge_cached(anh, face, t, mc, box)
    o = [k for k in mc._cache if k.startswith(masks._RIDGE_KEY_PREFIX)]
    assert len(o) <= masks._RIDGE_LRU_CAP, f"ô ridge vượt trần: {len(o)}"
    # trần của ridge KHÔNG được đụng vào ô của họ khác (ô LaMa đắt gấp trăm lần)
    assert mc._lama_lru == {}, "trần ridge đã chạm sổ LaMa — hai họ phải tách sổ"


# ── CHẠY THẲNG BẰNG `python tests/test_layer_cache.py` ────────────────────────────────────────────
# VÌ SAO PHẢI CÓ KHỐI NÀY: `tests/run_all.py` gom cả bộ bằng cách chạy `python <file>` và chỉ tin
# vào exit code. File này viết theo lối pytest (fixture + parametrize, không có hàm `main()`), nên
# chạy thẳng thì Python chỉ ĐỊNH NGHĨA 12 hàm test rồi thoát 0: không một assert nào chạy, và
# run_all báo XANH kể cả khi memo lớp trả ô hết hạn hoặc trần LRU ridge ăn sang sổ LaMa.
# Một phép thử không thể trượt còn tệ hơn không có phép thử — nó nói dối. Lưới canh
# `retouch/masks.py` + `retouch/wrinkle.py` (memo lớp shine/wrinkle/ridge).
# Uỷ nhiệm cho `pytest.main` thay vì chép tay một runner: chép tay là phải tự diễn giải fixture và
# parametrize, tức nuôi một bộ chạy thứ hai lệch dần khỏi bộ thật.
if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
