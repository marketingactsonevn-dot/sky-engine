#!/usr/bin/env python3
"""
CỌ BẢO VỆ (MASK-01) + MASK CÓ THỨ TỰ (SHARED-C) — 18/09.

Cọ hiệu ứng cũ (`test_local_brush*.py`) trả lời «hiệu ứng NÀY áp ở đâu». Cọ Bảo vệ trả lời câu
ngược lại và CẮT NGANG nhiều nhóm: «chỗ này ĐỪNG ĐỤNG VÀO, dù nhóm dọn da nào đang bật». Nó là
nhóm giả 'protect' trong cùng danh sách phẳng `local.strokes` (`erase=True` = bỏ bảo vệ), dựng
CÓ THỨ TỰ (nét sau thắng nét trước) và nhân (1 − P) vào mask hiệu ứng của các nhóm trong
`localmask.PROTECT_SCOPE` ngay trong `pipeline.lmask()`.

Các lời hứa được canh ở đây (audit MASK-01 «Proof»):
  A. thuần numpy — thứ tự có nghĩa (bảo vệ → bỏ → bảo vệ lại); `apply_edits` đúng bằng dãy phép
     tuần tự và KHÔNG ghi vào mask gốc; `combine_protect` khớp bản dựng cỡ khung ở cả ba nhánh;
     không nét 'protect' ⇒ trả ĐÚNG object cũ; `from_dict` giữ nhóm 'protect' (nạp lại ảnh);
     nét 'protect' nằm TRONG khoá PortraitCache (không có khung cũ nào sống sót qua một nét mới).
  B. ảnh thật demo_train_19 (nốt ruồi sát đuôi chân mày, toạ độ canonical đã ghim ở
     `test_blemish_surface_accuracy.py`) — nốt ruồi được bảo vệ TRÙNG BIT ảnh chưa sửa trong khi
     da kề bên vẫn được sửa; tô/bỏ/tô lại chồng nhau; 'tone' đứng NGOÀI phạm vi; cắt + xoay + lật
     giữ đúng chỗ; khổ xem 1600 và khổ lớn hơn cho CÙNG một vùng (một công thức, hai khổ).

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_protect_brush.py -q
"""
from __future__ import annotations

import dataclasses
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import geometry, landmarks, localmask, pipeline, tuning  # noqa: E402
from retouch.core import imread, to_float  # noqa: E402
from retouch.localmask import MaskStroke  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
T19 = ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_19.JPG"
#: Nốt ruồi nổi sát đuôi chân mày — toạ độ CANONICAL của khuôn mặt (bất biến scale/crop). Cùng
#: con số với `_T19_MOLE` bên test_blemish_surface_accuracy.py; chép chứ không import vì file
#: đó kéo theo cả blemish/LaMa lúc import.
MOLE = (+0.362, -0.168)

#: CHỈ các nhóm TRONG phạm vi Bảo vệ, bật mạnh — mọi nhóm ngoài phạm vi im lặng, để «lõi vùng
#: bảo vệ trùng bit ảnh chưa sửa» là một phép đo có nghĩa (nhóm ngoài phạm vi CỐ Ý vẫn chạy
#: trong vùng bảo vệ — có ca riêng cho 'tone' ở dưới).
IN_SCOPE = {
    "blemish": {"blemish_amount": 100.0, "stray_hair": 60.0},
    "wrinkle": {"forehead": 80.0, "eye_wrinkles": 80.0},
    "skin": {"freq_sep": 80.0, "textured_smoothing": 60.0, "skin_softening": 40.0,
             "even": 50.0, "texture": 30.0, "clarity": 40.0, "grain_amount": 20.0},
}


# ═════════════════════════════════════════════════════════════════════════════════════════════
# A · THUẦN NUMPY
# ═════════════════════════════════════════════════════════════════════════════════════════════

SHAPE = (240, 360)


def _s(group: str, x0: float, x1: float, r: float, erase: bool = False, y: float = 0.5,
       enabled: bool = True) -> MaskStroke:
    return MaskStroke(group=group, radius=r, points=[x0, y, x1, y], enabled=enabled, erase=erase)


def _full(bm: "localmask.BoxedMask | None", shape=SHAPE) -> np.ndarray:
    """Trải một BoxedMask ra cỡ khung — CHỈ để đối chiếu trong test."""
    if bm is None:
        return np.ones(shape, np.float32)
    out = np.full(shape, bm.outside, np.float32)
    out[bm.box] = bm.data
    return out


def _full0(bm: "localmask.BoxedMask | None", shape=SHAPE) -> np.ndarray:
    """Như `_full` nhưng cho mask CÓ THỨ TỰ dựng từ 0: None nghĩa là «chưa tô gì» = toàn 0."""
    return np.zeros(shape, np.float32) if bm is None else _full(bm, shape)


def _seq(shape, strokes, start: np.ndarray) -> np.ndarray:
    """Bản THAM CHIẾU ngây thơ: áp từng nét theo thứ tự lên mảng cỡ khung."""
    m = start.astype(np.float32).copy()
    for s in strokes:
        one = localmask.build(shape, [dataclasses.replace(s, erase=False)])
        m = m * (1.0 - one) if s.erase else np.maximum(m, one)
    return m


def test_thu_tu_co_nghia_bao_ve_bo_bao_ve_bao_ve_lai():
    rong = _s("protect", 0.30, 0.70, 0.08)
    bo = _s("protect", 0.48, 0.52, 0.05, erase=True)
    lai = _s("protect", 0.49, 0.51, 0.02)
    tam = (SHAPE[0] // 2, SHAPE[1] // 2)
    assert _full(localmask.build_ordered_boxed(SHAPE, [rong]))[tam] == 1.0
    assert _full(localmask.build_ordered_boxed(SHAPE, [rong, bo]))[tam] == 0.0
    assert _full(localmask.build_ordered_boxed(SHAPE, [rong, bo, lai]))[tam] == 1.0
    # ĐẢO thứ tự hai nét đầu ⇒ kết quả KHÁC: nét bỏ vẽ TRƯỚC không khoét được nét tô SAU nó.
    assert _full(localmask.build_ordered_boxed(SHAPE, [bo, rong]))[tam] == 1.0
    # …còn `build_boxed` KHÔNG thứ tự (bảy nhóm cũ) vẫn cho nét bớt thắng ở CẢ hai thứ tự.
    assert _full(localmask.build_boxed(SHAPE, [bo, rong]))[tam] == 0.0
    assert _full(localmask.build_boxed(SHAPE, [rong, bo]))[tam] == 0.0
    # Khớp bản tham chiếu tuần tự trên TOÀN khung, không chỉ ở tâm.
    for day in ([rong], [rong, bo], [rong, bo, lai], [bo, rong], [bo, lai, rong, bo]):
        np.testing.assert_allclose(_full0(localmask.build_ordered_boxed(SHAPE, day)),
                                   _seq(SHAPE, day, np.zeros(SHAPE, np.float32)), atol=1e-6)


def test_mep_mem_giu_loi_dung_1_va_bat_bien_do_phan_giai():
    net = _s("protect", 0.35, 0.65, 0.06)
    cung = _full0(localmask.build_ordered_boxed(SHAPE, [net]))
    mem = _full0(localmask.build_protect(SHAPE, localmask.LocalParams([net])))
    # Mềm RA NGOÀI: mọi pixel nét cứng đã phủ kín vẫn là 1.0 ĐÚNG BIT, và không pixel nào tụt.
    assert np.all(mem[cung >= 1.0] == 1.0) and np.all(mem >= cung - 1e-6)
    assert (mem > 0).sum() > (cung > 0).sum(), "mép không hề mềm ra"
    # Không bậc: chênh lớn nhất giữa hai pixel kề nhau < 0,25 (mép AA-cứng: ~1,0).
    assert float(np.abs(np.diff(mem, axis=0)).max()) < 0.25 < float(np.abs(np.diff(cung, axis=0)).max())
    assert float(np.abs(np.diff(mem, axis=1)).max()) < 0.25
    # Bất biến độ phân giải: cùng nét ở khung gấp đôi, thu về, khớp bản khung đơn.
    to = (SHAPE[0] * 2, SHAPE[1] * 2)
    mem2 = _full0(localmask.build_protect(to, localmask.LocalParams([net])), to)
    nho = cv2.resize(mem2, (SHAPE[1], SHAPE[0]), interpolation=cv2.INTER_AREA)
    # (max là MỘT pixel mép AA lệch nửa pixel giữa hai lưới — trung bình mới là thước.)
    assert float(np.abs(nho - mem).mean()) < 0.004 and float(np.abs(nho - mem).max()) < 0.2


def test_chi_co_net_bo_hoac_net_tat_la_None():
    assert localmask.build_ordered_boxed(SHAPE, []) is None
    assert localmask.build_ordered_boxed(SHAPE, [_s("protect", 0.4, 0.6, 0.05, erase=True)]) is None
    # `strokes_for` lọc nét TẮT trước khi tới bộ dựng — tắt con mắt của nét là hết bảo vệ.
    p = localmask.LocalParams([_s("protect", 0.4, 0.6, 0.05, enabled=False)])
    assert localmask.strokes_for(p, localmask.PROTECT_GROUP) == []


def test_apply_edits_bang_day_phep_tuan_tu_va_khong_ghi_vao_mask_goc():
    rng = np.random.default_rng(7)
    goc = rng.random(SHAPE, dtype=np.float32)
    giu = goc.copy()
    day = [_s("cleanup", 0.20, 0.50, 0.06), _s("cleanup", 0.30, 0.40, 0.04, erase=True),
           _s("cleanup", 0.34, 0.36, 0.015), _s("cleanup", 0.60, 0.80, 0.05, erase=True)]
    ps = [_s("protect", 0.10, 0.30, 0.07, y=0.55)]
    prot = localmask.build_ordered_boxed(SHAPE, ps)
    ed = localmask.build_edits(SHAPE, day)
    ref = _seq(SHAPE, day, goc) * (1.0 - _seq(SHAPE, ps, np.zeros(SHAPE, np.float32)))
    got = localmask.apply_edits(goc, None, ed, prot)
    np.testing.assert_allclose(got, ref, atol=1e-6)
    assert np.array_equal(goc, giu), "apply_edits đã GHI vào mask gốc (mask detector sống trong memo)"
    # CỬA SỔ: cùng phép trên một mảnh cắt lệch gốc phải ra đúng mảnh tương ứng của bản cỡ khung.
    box = (slice(70, 190), slice(40, 300))
    np.testing.assert_allclose(localmask.apply_edits(goc[box], box, ed, prot), ref[box], atol=1e-6)
    # Không có gì chạm ⇒ ĐÚNG object vào, không bản sao, không phép nhân.
    assert localmask.apply_edits(goc, None, None, None) is goc
    xa = (slice(0, 20), slice(0, 20))
    win = goc[xa]
    assert localmask.apply_edits(win, xa, ed, prot) is win


@pytest.mark.parametrize("nhom", [
    [],                                                        # nhóm không nét (toàn khung)
    [("add", 0.25, 0.60)],                                     # có nét tô thêm (ngoài = 0)
    [("erase", 0.55, 0.85)],                                   # chỉ nét tô bớt (ngoài = 1)
    [("add", 0.70, 0.95)],                                     # nét thêm KHÔNG chạm vùng bảo vệ
])
def test_combine_protect_khop_ban_dung_co_khung(nhom):
    gs = [_s("skin", a, b, 0.06, erase=(k == "erase")) for k, a, b in nhom]
    ps = [_s("protect", 0.35, 0.50, 0.05, y=0.52), _s("protect", 0.44, 0.47, 0.03, erase=True, y=0.52)]
    bm = localmask.build_boxed(SHAPE, gs)
    P = localmask.build_ordered_boxed(SHAPE, ps)
    got = localmask.combine_protect(bm, P)
    ref = _full(bm) * (1.0 - _seq(SHAPE, ps, np.zeros(SHAPE, np.float32)))
    np.testing.assert_allclose(_full(got), ref, atol=1e-6)
    # …và qua đúng cửa mà pipeline dùng: `blend_win` trên một mảnh cắt lệch gốc.
    rng = np.random.default_rng(3)
    a = rng.random((*SHAPE, 3), dtype=np.float32)
    b = rng.random((*SHAPE, 3), dtype=np.float32)
    box = (slice(60, 200), slice(50, 330))
    out = localmask.blend_win(a[box], b[box], got, box)
    np.testing.assert_allclose(out, a[box] + (b[box] - a[box]) * ref[box][..., None], atol=1e-6)
    # Lõi vùng bảo vệ: trả ĐÚNG `base`, từng bit — đây là bất biến mà ca ảnh thật dựa vào.
    loi = (_seq(SHAPE, ps, np.zeros(SHAPE, np.float32)) >= 0.999)[box]
    assert loi.sum() > 0 and np.array_equal(out[loi], a[box][loi])


def test_khong_net_protect_tra_dung_object_cu():
    bm = localmask.build_boxed(SHAPE, [_s("skin", 0.2, 0.6, 0.05)])
    assert localmask.combine_protect(bm, None) is bm
    assert localmask.combine_protect(None, None) is None


def test_from_dict_giu_nhom_protect_va_khoa_portrait_doc_no():
    d = {"local": {"strokes": [
        {"group": "protect", "radius": 0.02, "points": [0.4, 0.3], "enabled": True, "erase": False},
        {"group": "protect", "radius": 0.01, "points": [0.4, 0.3, 0.42, 0.3], "enabled": True,
         "erase": True}]}}
    p = RetouchParams.from_dict(d)
    assert [(s.group, s.erase, len(s.points)) for s in p.local.strokes] == \
        [("protect", False, 2), ("protect", True, 4)]
    # NẠP LẠI: một vòng asdict → from_dict không mất và không đổi thứ tự nét.
    again = RetouchParams.from_dict(dataclasses.asdict(p))
    assert again.local == p.local
    # Nét 'protect' đổi ⇒ khoá PortraitCache đổi (nó KHÔNG thuộc nhóm đuôi bị chiếu khỏi khoá).
    assert localmask.PROTECT_GROUP not in pipeline._TAIL_LOCAL_GROUPS
    assert pipeline._portrait_key(p) != pipeline._portrait_key(RetouchParams())
    assert "tone" not in localmask.PROTECT_SCOPE and "sharpen" not in localmask.PROTECT_SCOPE


# ═════════════════════════════════════════════════════════════════════════════════════════════
# B · ẢNH THẬT — demo_train_19, nốt ruồi sát đuôi chân mày
# ═════════════════════════════════════════════════════════════════════════════════════════════

def _load(long_edge: int) -> np.ndarray:
    src = imread(str(T19))
    assert src is not None, f"thiếu ảnh: {T19}"
    h, w = src.shape[:2]
    k = min(1.0, long_edge / max(h, w))
    return to_float(cv2.resize(src, (max(1, round(w * k)), max(1, round(h * k))),
                               interpolation=cv2.INTER_AREA))


class _Canh:
    """Một khổ của fixture: ảnh + mặt + vị trí nốt ruồi — dựng một lần, mọi ca dùng chung."""

    def __init__(self, long_edge: int):
        self.t = tuning.EngineTuning()
        self.bgr = _load(long_edge)
        self.faces = landmarks.detect(self.bgr, oval_points=self.t.oval_points)
        assert self.faces, "không dò được mặt demo_train_19"
        self.face = self.faces[0]
        self.h, self.w = self.bgr.shape[:2]
        xy = self.face.from_canonical(np.array([list(MOLE)], np.float32))[0]
        self.mole = (float(xy[0]), float(xy[1]))

    def run(self, strokes=None, extra: "dict | None" = None, **kw) -> np.ndarray:
        d = {k: dict(v) for k, v in (IN_SCOPE if extra is None else extra).items()}
        if strokes:
            d["local"] = {"strokes": strokes}
        return pipeline.apply(self.bgr, RetouchParams.from_dict(d), self.t,
                              faces=list(self.faces), **kw)

    def mask(self, strokes) -> np.ndarray:
        """Mask Bảo vệ cỡ khung theo ĐÚNG luật có thứ tự của engine."""
        bm = localmask.build_protect(
            (self.h, self.w), localmask.LocalParams([MaskStroke(**s) for s in strokes]))
        out = np.zeros((self.h, self.w), np.float32)
        if bm is not None:
            out[bm.box] = bm.data
        return out


@pytest.fixture(scope="module")
def c16() -> _Canh:
    return _Canh(1600)


@pytest.fixture(scope="module")
def net(c16) -> dict:
    """Đĩa Bảo vệ trùm nốt ruồi: bán kính 0,11 IPD (~22 px ở 1600) — toạ độ TỈ LỆ, đúng chuẩn app."""
    return {"group": "protect", "radius": 0.11 * c16.face.ipd / max(c16.h, c16.w),
            "points": [c16.mole[0] / c16.w, c16.mole[1] / c16.h], "enabled": True, "erase": False}


@pytest.fixture(scope="module")
def edit(c16) -> np.ndarray:
    return c16.run()


@pytest.fixture(scope="module")
def prot(c16, net) -> np.ndarray:
    return c16.run([net])


def _lech(a, b, sel) -> "tuple[int, float]":
    d = np.abs(a - b).max(axis=2)[sel]
    return int((d > 0).sum()), float(d.max(initial=0.0)) * 255.0


def test_not_ruoi_duoc_bao_ve_trung_bit_trong_khi_da_ke_ben_van_duoc_sua(c16, net, edit, prot):
    m = c16.mask([net])
    loi = m >= 1.0
    assert loi.sum() > 800, "đĩa bảo vệ quá nhỏ để đo"
    # ĐỐI CHỨNG DƯƠNG: không bảo vệ thì chính vùng này BỊ sửa — nếu không, ca dưới vô nghĩa.
    n_e, mx_e = _lech(edit, c16.bgr, loi)
    assert n_e > 0.5 * loi.sum() and mx_e > 8.0, (n_e, mx_e)
    # LỜI HỨA: lõi vùng bảo vệ TRÙNG BIT ảnh chưa sửa.
    assert _lech(prot, c16.bgr, loi) == (0, 0.0)
    # Da KỀ BÊN (vành 20 px ngoài đĩa) vẫn được sửa, và sửa GẦN NHƯ y hệt bản không bảo vệ —
    # chỗ khác biệt duy nhất là các bộ lọc có bán kính giờ đọc nốt ruồi THẬT ở lân cận.
    vanh = (m <= 0.0) & (cv2.dilate((m > 0).astype(np.uint8), np.ones((41, 41), np.uint8)) > 0)
    n_v, _ = _lech(prot, c16.bgr, vanh)
    assert n_v > 0.5 * vanh.sum(), "da kề bên KHÔNG được sửa — bảo vệ đã lan ra ngoài nét"
    assert _lech(prot, edit, vanh)[1] < 2.0
    # KHÔNG VÀNH: độ sáng trung bình không được NHẢY BẬC qua mép vòng cọ. Đo 18/09 với mép
    # AA-cứng: vành [r−1, r+1) = +0,41/255 rồi [r+1, r+5) = +1,72/255 ngay sau đó — một bậc
    # 1,3/255 trên đúng một pixel, mắt đọc ra hình tròn. Với `PROTECT_FEATHER`: +0,07 → +0,62.
    L = lambda x: x @ np.array([0.114, 0.587, 0.299], np.float32)  # noqa: E731
    yy, xx = np.mgrid[:c16.h, :c16.w]
    r = np.hypot(xx - c16.mole[0], yy - c16.mole[1])
    rp = net["radius"] * max(c16.h, c16.w)
    dL = (L(prot) - L(c16.bgr)) * 255.0
    mep = float(dL[(r >= rp - 1) & (r < rp + 1)].mean())
    sat_ngoai = float(dL[(r >= rp + 1) & (r < rp + 5)].mean())
    assert abs(sat_ngoai - mep) < 0.9, (mep, sat_ngoai)


def test_khong_net_song_la_trung_bit_cong_thuc_cu(c16, net, edit):
    # Nét TẮT + nét chỉ-bỏ-bảo-vệ: cả hai đều KHÔNG tạo ra vùng bảo vệ nào ⇒ trùng bit bản
    # không có `local`. (Bản không-`local` so với mã TRƯỚC đợt này: xem số đo goc-vs-T1 trong
    # báo cáo — hai cây mã chạy cùng công thức cho cùng mảng.)
    chet = [dict(net, enabled=False), dict(net, erase=True)]
    assert np.array_equal(c16.run(chet), edit)


def test_to_bo_to_lai_chong_nhau(c16, net, prot):
    # Bỏ bảo vệ đúng trên nốt ruồi (đĩa nhỏ trong đĩa lớn) ⇒ nốt ruồi lại bị sửa, vành còn lại
    # của đĩa lớn vẫn trùng bit; tô bảo vệ LẠI lên đúng chỗ đó ⇒ trùng bit trở lại.
    nho = dict(net, radius=net["radius"] * 0.45, erase=True)
    lai = dict(nho, erase=False)
    m_bo = c16.mask([net, nho])
    bo = c16.run([net, nho])
    con = m_bo >= 1.0
    ho = (c16.mask([net]) >= 1.0) & (m_bo <= 0.0)
    assert con.sum() > 300 and ho.sum() > 100
    assert _lech(bo, c16.bgr, con) == (0, 0.0)
    n_ho, mx_ho = _lech(bo, c16.bgr, ho)
    assert n_ho > 0.5 * ho.sum() and mx_ho > 8.0, "bỏ bảo vệ mà nốt ruồi vẫn không được sửa"
    # Tô LẠI: lõi của nét mới + phần còn lại của đĩa lớn trùng bit trở lại, và chỗ vừa hở đã
    # kín. (KHÔNG đòi trùng bit với bản một-nét `prot`: mép MỀM của nét bỏ rồi nét tô lại để
    # một vành bảo-vệ-một-phần mảnh quanh đĩa nhỏ — đúng hành vi của mọi cọ mềm có thứ tự.)
    m_lai = c16.mask([net, nho, lai])
    kin = m_lai >= 1.0
    assert (ho & ~kin).sum() == 0 and kin.sum() > con.sum()
    assert _lech(c16.run([net, nho, lai]), c16.bgr, kin) == (0, 0.0)
    assert _lech(prot, c16.bgr, kin) == (0, 0.0)


def test_tone_dung_ngoai_pham_vi_bao_ve(c16, net):
    # Audit: chỉnh tông KHÔNG được âm thầm thừa hưởng mặt nạ dọn da.
    tone = {"tone": {"temperature": 60.0, "radiance": 80.0}}
    assert np.array_equal(c16.run([net], extra=tone), c16.run(None, extra=tone))


def test_cat_xoay_lat_giu_dung_cho(c16, net, edit, prot):
    # Hình học chạy SAU chuỗi chân dung, nét sống ở hệ ảnh GỐC ⇒ phần khác nhau giữa bản bảo vệ
    # và bản không bảo vệ, sau cắt + xoay + lật, phải nằm ĐÚNG ở ảnh của nốt ruồi qua
    # `geometry.point_matrix` — cùng ma trận mà `khungNet.ts` bên app bị gate ép khớp 1e-6 px.
    crop = {"crop": {"rect": [0.18, 0.12, 0.70, 0.62], "angle": 7.0, "flip_h": True}}
    rec = dict(IN_SCOPE, **crop)
    a = c16.run(None, extra=rec)
    b = c16.run([net], extra=rec)
    assert a.shape == b.shape and a.shape != edit.shape
    cp = RetouchParams.from_dict(crop).crop
    M = geometry.point_matrix((c16.h, c16.w), cp)

    def qua(x, y):
        v = M @ np.array([x, y, 1.0])
        return v[0] / v[2], v[1] / v[2]

    mx, my = qua(*c16.mole)
    ex, ey = qua(c16.mole[0] + 100.0, c16.mole[1])
    k = float(np.hypot(ex - mx, ey - my)) / 100.0          # px ra / px gốc
    d = np.abs(a - b).max(axis=2) * 255.0
    manh = d > 4.0
    assert manh.sum() > 30, "sau cắt/xoay không còn thấy khác biệt nào của vùng bảo vệ"
    ys, xs = np.nonzero(manh)
    rp = net["radius"] * max(c16.h, c16.w) * k
    # Mọi điểm khác biệt MẠNH nằm trong đĩa đã chiếu + dải mép mềm (+3 px nội suy), và trọng
    # tâm của chúng nằm trong phạm vi nốt ruồi.
    assert float(np.hypot(xs - mx, ys - my).max()) <= rp * (1.0 + localmask.PROTECT_FEATHER) + 3.0
    assert float(np.hypot(xs.mean() - mx, ys.mean() - my)) <= 0.5 * rp
    # Cùng phép đo ở khung KHÔNG cắt cho cùng trọng tâm tương đối — tức không có sai lệch hệ.
    d0 = np.abs(edit - prot).max(axis=2) * 255.0
    y0, x0 = np.nonzero(d0 > 4.0)
    gx, gy = qua(float(x0.mean()), float(y0.mean()))
    assert float(np.hypot(xs.mean() - gx, ys.mean() - gy)) <= 2.5


def test_kho_xem_va_kho_lon_hon_cung_mot_vung(c16, net, prot):
    # ONE recipe (same stroke, relative coordinates) at TWO sizes: 1600 (view frame) and 2400. The
    # real 45 MP size was measured once by hand; this test stays light.
    c24 = _Canh(2400)
    p24 = c24.run([net])
    m24 = c24.mask([net])
    loi24 = m24 >= 1.0
    assert _lech(p24, c24.bgr, loi24) == (0, 0.0)
    # Nốt ruồi — dò ĐỘC LẬP ở khổ 2400 — nằm trong lõi vùng bảo vệ dựng từ nét của khổ 1600.
    mx, my = c24.mole
    assert m24[int(round(my)), int(round(mx))] >= 1.0
    tam = (net["points"][0] * c24.w, net["points"][1] * c24.h)
    assert np.hypot(tam[0] - mx, tam[1] - my) <= 0.03 * c24.face.ipd
    # Hai mask trùng nhau theo nghĩa tỉ lệ.
    m16 = c16.mask([net])
    up = cv2.resize(m16, (c24.w, c24.h), interpolation=cv2.INTER_LINEAR) >= 0.5
    iou = float((up & (m24 >= 0.5)).sum()) / float((up | (m24 >= 0.5)).sum())
    assert iou >= 0.97, iou
    # Và ẢNH trong đĩa khớp nhau sau khi đưa về cùng khổ (chênh còn lại là do nội suy).
    nho = cv2.resize(p24, (c16.w, c16.h), interpolation=cv2.INTER_AREA)
    trong = m16 >= 1.0
    assert float(np.abs(nho - prot).max(axis=2)[trong].mean()) * 255.0 < 2.0


def test_lop_guard_cua_hair_masks_chi_ra_chot_chan_tu_dong():
    # «Show where an automatic guard limits an effect» (audit MASK-01): lớp `guard` của
    # `/hair/masks` tô ĐÚNG `analysis.protected` trong viền mặt — mắt có màu, má (da sửa được)
    # thì không, phông thì không. Lớp mặc định của route KHÔNG gồm nó (người gọi cũ nhận PNG cũ).
    import base64

    from retouch import analyzer, hairrestore

    assert "guard" in hairrestore.LAYER_COLOR
    ov = hairrestore.mask_overlay(T19, {}, 1600, layers=("guard",))
    assert ov["layers"]["guard"]["ok"] and 0.0 < ov["layers"]["guard"]["area"] < 0.5
    png = cv2.imdecode(np.frombuffer(base64.b64decode(ov["png"]), np.uint8), cv2.IMREAD_UNCHANGED)
    assert png.shape[:2] == (ov["h"], ov["w"])
    s = pipeline.session_for(T19, 1600)
    try:
        f = s.faces[0]
        mat = np.asarray(f.eye_l, np.float32).round().astype(int)
        ys, xs = s.boxes[0]
        ed = analyzer.analyze(s.caches[0].bgr, s.caches[0].face, s.t, s.caches[0]).editable
        my, mx = np.unravel_index(int(np.argmax(cv2.GaussianBlur(ed, (0, 0), 6.0))), ed.shape)
        ma = (int(my) + ys.start, int(mx) + xs.start)
    finally:
        s.unpin()
    assert int(png[mat[1], mat[0], 3]) > 60, "mắt phải nằm trong chốt chặn tự động"
    assert int(png[ma[0], ma[1], 3]) < 12, "giữa vùng da sửa được không được tô"
    assert int(png[2, 2, 3]) == 0, "phông ngoài viền mặt không được tô"
    assert "guard" not in hairrestore.mask_overlay(T19, {}, 1600)["layers"]


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
