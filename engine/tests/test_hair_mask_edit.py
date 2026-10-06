#!/usr/bin/env python3
"""
CỌ SỬA MASK TÓC CON (HAIR-01) — 18/09.

Bảy cọ cũ trả lời «hiệu ứng này áp ở ĐÂU»; cọ Bảo vệ (MASK-01) trả lời «chỗ này đừng đụng
vào». Cọ này trả lời câu thứ ba, và là câu KHÓ nhất vì nó không sửa ảnh mà sửa một MASK MÁY
DỰNG: «chỗ này cũng là tóc con» (tô thêm) / «sợi này tôi muốn giữ» (tô bớt). Nét nhóm 'cleanup'
đi vào ĐÚNG mask của detector, ở CẢ HAI nhánh engine cầm mask ấy (mảnh cắt + khung đầy đủ) và ở
lớp phủ `/hair/masks`, qua MỘT hàm duy nhất `localmask.apply_edits`.

Các lời hứa được canh ở đây:
  A. thuần numpy — `build_cleanup` + `apply_edits` đúng bằng dãy phép tuần tự trên mask có sẵn;
     nét tô bớt trên nền 0 KHÔNG bị nuốt (khác cọ Bảo vệ, ở đây nền là mask detector chứ không
     phải 0); cọ Bảo vệ THẮNG nét tô thêm dù nét tô thêm vẽ sau; `from_dict` giữ nhóm 'cleanup'
     và nó nằm TRONG khoá PortraitCache. Kèm sáu ca tổng hợp của `strayhair.strand_gate`.
  B. ảnh thật, nhánh MẢNH CẮT (BCPP_03062026_L3_8 — tóc con trên trán) — tô bớt lên một sợi
     detector đã bắt ⇒ vùng ấy trùng bit bản stray_hair = 0 (sợi được GIỮ); không nét nào ⇒
     trùng bit đường cũ.
  C. ảnh thật, nhánh KHUNG (demo_train_8 — tóc bay ngoài mảnh cắt) — bất biến «không pixel nào
     bị vá HAI lần», kèm dựng lại CÔNG THỨC CŨ để chứng minh phép thử này ĐỎ trên thứ tự cũ;
     và detector im hoàn toàn thì nét người dùng vẫn vá được, bằng Telea chứ không bằng mức nền.
  D. bất biến độ phân giải: cùng nét ở khổ xem và khổ lớn hơn cho cùng một vùng.
  E. The "is there a strand" GATE (`strayhair.strand_gate`) — two real-photo cases where the
     first version of this brush FAILED: a DEFAULT-size stroke over smooth skin and over a HAIR
     MASS. Both cases rebuild the UNGATED version inside the case, so the test is RED on the old
     code and GREEN on the new one, not merely green on the new one.
  F. MÔ HÌNH LẤY MẪU của cổng (lane HAIR, 19/09) — cổng đọc MỘT tấm của FILE
     (`pipeline.gate_canvas_at`, = tấm xem 1600 của `Session` từng bit) ở MỌI khổ, hai phép lấy
     mẫu diện tích chính xác (`_area_axis`, `_area_linear_axis`), CHỖ NỐI: cả ba nơi sản xuất
     (`Session.render`, `_render_full`, `mask_overlay`) đưa đúng tấm ấy, và lời hứa chính: vùng
     qua cổng ở khổ xem khớp bản xuất THẬT ở cả mức 0,08 lẫn 0,5, ở sáu khổ xem app thật sự xin
     (1600, 1601, 1920, 2281, 2400, 2601) — ĐỎ trên mô hình lấy mẫu cũ (1600: 0,752 / 0,592) và
     ĐỎ trên bản sáng 19/09 ở mọi khổ ≠ 1600 (1601: 0,754 / 0,630), sàn 0,90 / 0,85.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_hair_mask_edit.py -q
"""
from __future__ import annotations

import dataclasses
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import analyzer, core, landmarks, localmask, masks, pipeline, strayhair, tuning  # noqa: E402
from retouch.localmask import MaskStroke  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
#: Tóc con THẬT trên trán/thái dương, nằm TRONG mảnh cắt — nhánh `detect`. Cùng fixture mà
#: `test_strayhair_reach.py` gọi là `DEMO`.
ANH_TRAN = ROOT / "Demo" / "Ảnh Raw demo" / "BCPP_03062026_L3_8.JPG"
#: Tóc bay NGOÀI mảnh cắt 0.55 IPD — nhánh `background_frame`. Cùng fixture `DEMO_FLYING`.
ANH_BAY = ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_8.jpg.jpg"


# ═════════════════════════════════════════════════════════════════════════════════════════════
# A · THUẦN NUMPY
# ═════════════════════════════════════════════════════════════════════════════════════════════

SHAPE = (240, 360)


def _s(group: str, x0: float, x1: float, r: float, erase: bool = False, y: float = 0.5,
       enabled: bool = True) -> MaskStroke:
    return MaskStroke(group=group, radius=r, points=[x0, y, x1, y], enabled=enabled, erase=erase)


def _seq(shape, strokes, start: np.ndarray) -> np.ndarray:
    """Bản THAM CHIẾU ngây thơ: áp từng nét theo thứ tự lên mảng cỡ khung."""
    m = start.astype(np.float32).copy()
    for s in strokes:
        one = localmask.build(shape, [dataclasses.replace(s, erase=False)])
        m = m * (1.0 - one) if s.erase else np.maximum(m, one)
    return m


def _lp(*strokes) -> localmask.LocalParams:
    return localmask.LocalParams(list(strokes))


def test_sua_mask_detector_bang_day_net_dung_thu_tu():
    """Nền ở đây là MASK DETECTOR chứ không phải 0 — nên nét tô bớt đứng một mình VẪN có việc."""
    rng = np.random.default_rng(11)
    det = rng.random(SHAPE, dtype=np.float32)
    giu = det.copy()
    day = [_s("cleanup", 0.20, 0.50, 0.06), _s("cleanup", 0.30, 0.40, 0.04, erase=True),
           _s("cleanup", 0.34, 0.36, 0.015)]
    ed = localmask.build_cleanup(SHAPE, _lp(*day))
    np.testing.assert_allclose(localmask.apply_edits(det, None, ed), _seq(SHAPE, day, det), atol=1e-6)
    assert np.array_equal(det, giu), "apply_edits GHI vào mask detector (nó sống trong memo mc)"
    # CHỈ nét tô bớt: cọ Bảo vệ trả None ở ca này (tô bớt trên nền 0 vẫn là 0), cọ sửa mask thì
    # KHÔNG — nó phải khoét được vào mask detector. Đây là lý do `build_cleanup` trả `OrderedEdits`
    # chứ không trả thẳng một `BoxedMask` như `build_protect`.
    chi_bot = [_s("cleanup", 0.30, 0.60, 0.05, erase=True)]
    assert localmask.build_ordered_boxed(SHAPE, chi_bot) is None
    ed_bot = localmask.build_cleanup(SHAPE, _lp(*chi_bot))
    assert ed_bot is not None and ed_bot.add is None and ed_bot.keep is not None
    np.testing.assert_allclose(localmask.apply_edits(det, None, ed_bot),
                               _seq(SHAPE, chi_bot, det), atol=1e-6)
    assert float(localmask.apply_edits(det, None, ed_bot).sum()) < float(det.sum())


def test_khong_net_cleanup_la_dung_object_cu():
    det = np.full(SHAPE, 0.4, np.float32)
    assert localmask.build_cleanup(SHAPE, None) is None
    assert localmask.build_cleanup(SHAPE, _lp(_s("cleanup", 0.3, 0.6, 0.05, enabled=False))) is None
    assert localmask.build_cleanup(SHAPE, _lp(_s("skin", 0.3, 0.6, 0.05))) is None
    assert localmask.apply_edits(det, None, None, None) is det
    assert not localmask.has_add(None)
    assert not localmask.has_add(localmask.build_cleanup(SHAPE, _lp(_s("cleanup", 0.3, 0.6, 0.05, erase=True))))
    assert localmask.has_add(localmask.build_cleanup(SHAPE, _lp(_s("cleanup", 0.3, 0.6, 0.05))))


def test_co_bao_ve_thang_net_to_them_ke_ca_khi_net_to_them_ve_sau():
    """
    Hai công cụ, một lời hứa phải rõ: «Bảo vệ» nghĩa là ĐỪNG ĐỤNG, không có ngoại lệ.

    Người dùng bảo vệ một lọn tóc muốn giữ, rồi lát sau quét cọ tóc con qua đó. Nếu nét tô thêm
    thắng thì lọn tóc bị vá mất và lời hứa của cọ Bảo vệ thành ra có điều kiện. Thứ tự trong
    `apply_edits` — sửa mask TRƯỚC, nhân (1 − P) SAU — chính là lời hứa ấy viết thành mã.
    """
    det = np.zeros(SHAPE, np.float32)
    them = _s("cleanup", 0.30, 0.70, 0.08)
    bv = _s("protect", 0.45, 0.55, 0.06)
    P = localmask.build_protect(SHAPE, _lp(bv))
    got = localmask.apply_edits(det, None, localmask.build_cleanup(SHAPE, _lp(them)), P)
    p_full = np.zeros(SHAPE, np.float32)
    p_full[P.box] = P.data
    loi_bv = p_full >= 0.999
    assert loi_bv.sum() > 200 and float(got[loi_bv].max()) == 0.0
    # …và NGOÀI vùng bảo vệ (kể cả dải mép mềm `PROTECT_FEATHER`) thì nét tô thêm vẫn nguyên vẹn
    # — bảo vệ khoét đúng chỗ nó phủ, không nuốt cả nét.
    ngoai = (_seq(SHAPE, [them], np.zeros(SHAPE, np.float32)) >= 0.999) & (p_full <= 0.0)
    assert ngoai.sum() > 200 and float(got[ngoai].min()) == 1.0


def test_cong_soi_mo_cho_soi_dong_cho_khoi_va_cho_mat_phang():
    """
    `strayhair.strand_gate` — sáu ca tổng hợp, mỗi ca là MỘT điều cổng phải làm đúng.

    Ngưỡng là `median + K × MAD` của chính cửa sổ chứ không phải một con số tuyệt đối, nên bài
    này cũng là bài canh ĐÚNG điều đó: sợi NHẠT trên da có hạt phải qua (nó nổi lên so với hạt),
    còn chính da có hạt ấy thì không.
    """
    def anh(nen=0.8, hat=0.0, seed=1):
        img = np.full((300, 300, 3), nen, np.float32)
        if hat:
            img += np.random.default_rng(seed).normal(0, hat, img.shape).astype(np.float32)
        return img

    soi_toi = anh()
    soi_toi[150, 60:240] = 0.15
    bui = anh()
    for yy in range(200, 280, 3):
        bui[yy, 60:240] = 0.12
    soi_sang = anh(nen=0.12)
    soi_sang[150, 60:240] = 0.85
    da_hat = anh(hat=0.004)
    soi_nhat = da_hat.copy()
    soi_nhat[150, 60:240] = 0.62

    g = strayhair.strand_gate
    assert float(g(soi_toi, 160.0)[150, 150]) > 0.9, "sợi TỐI trên nền sáng bị chặn"
    assert float(g(soi_sang, 160.0)[150, 150]) > 0.9, "sợi SÁNG trên nền tối bị chặn (điểm mù pane A)"
    assert float(g(soi_nhat, 160.0)[150, 150]) > 0.9, "sợi NHẠT trên da có hạt bị chặn"
    assert float(g(bui, 160.0)[240, 150]) < 0.05, "BÚI tóc lọt qua cổng"
    assert float(g(anh(), 160.0)[150, 150]) < 0.05, "mặt phẳng trơn lọt qua cổng"
    assert float(g(da_hat, 160.0)[150, 150]) < 0.05, "da có hạt lọt qua cổng"
    # CỬA SỔ: cổng tính trong `box` phải khớp phần tương ứng của bản tính cả khung trong lòng
    # hộp (mép hộp lệch là chuyện của thống kê cục bộ, đo ở lõi).
    box = (slice(100, 200), slice(40, 260))
    a = g(soi_toi, 160.0)[box][20:-20, 40:-40]
    b = g(soi_toi, 160.0, box)[20:-20, 40:-40]
    assert float(np.abs(a - b).max()) < 0.2, float(np.abs(a - b).max())


def test_from_dict_giu_nhom_cleanup_va_khoa_portrait_doc_no():
    d = {"local": {"strokes": [
        {"group": "cleanup", "radius": 0.02, "points": [0.4, 0.3, 0.42, 0.3], "enabled": True,
         "erase": False},
        {"group": "cleanup", "radius": 0.01, "points": [0.4, 0.3], "enabled": True, "erase": True}]}}
    p = RetouchParams.from_dict(d)
    assert [(s.group, s.erase) for s in p.local.strokes] == [("cleanup", False), ("cleanup", True)]
    assert RetouchParams.from_dict(dataclasses.asdict(p)).local == p.local
    # Nét 'cleanup' PHẢI nằm trong khoá PortraitCache: nó đổi pixel xuất ra, nên một khung cũ
    # không được sống sót qua một nét mới.
    assert localmask.CLEANUP_GROUP not in pipeline._TAIL_LOCAL_GROUPS
    assert pipeline._portrait_key(p) != pipeline._portrait_key(RetouchParams())


# ═════════════════════════════════════════════════════════════════════════════════════════════
# B+C · ẢNH THẬT
# ═════════════════════════════════════════════════════════════════════════════════════════════

def _load(path: Path, long_edge: float):
    src = core.imread(str(path))
    assert src is not None, f"thiếu ảnh: {path}"
    h, w = src.shape[:2]
    k = min(1.0, long_edge / max(h, w))
    bgr = core.to_float(cv2.resize(src, (max(1, round(w * k)), max(1, round(h * k))),
                                   interpolation=cv2.INTER_AREA))
    t = tuning.EngineTuning()
    faces = landmarks.detect(bgr, oval_points=t.oval_points)
    assert faces, f"fixture không dò được mặt: {path}"
    return bgr, faces[0], t


class _Canh:
    """Một khổ của một fixture: ảnh + mặt + hộp cắt + MaskCache — dựng MỘT lần cho mọi ca."""

    def __init__(self, path: Path, long_edge: float):
        self.bgr, self.face, self.t = _load(path, long_edge)
        self.h, self.w = self.bgr.shape[:2]
        self.box = pipeline._crop_for(self.bgr.shape[:2], self.face, self.t)
        sub, sub_face = pipeline._crop(self.bgr, self.face, self.box)
        self.mc = masks.MaskCache(sub, sub_face, self.t)
        self.sub_face = sub_face

    @property
    def stray(self) -> np.ndarray:
        """Mask detector của MẢNH CẮT — đúng mảng `pipeline` đưa cho `strayhair.remove`."""
        return analyzer.analyze(self.mc.bgr, self.sub_face, self.t, self.mc).stray_hair

    def net(self, xy: "tuple[float, float]", r_ipd: float, erase: bool = False,
            group: str = "cleanup", den: "tuple[float, float] | None" = None) -> dict:
        """Một nét ở toạ độ TỈ LỆ của khung — đúng chuẩn `brushStrokes.ts` mà app ghi."""
        pts = [xy[0] / self.w, xy[1] / self.h]
        if den is not None:
            pts += [den[0] / self.w, den[1] / self.h]
        return {"group": group, "radius": r_ipd * self.face.ipd / max(self.h, self.w),
                "points": pts, "enabled": True, "erase": erase}

    def vung(self, strokes) -> np.ndarray:
        """Vùng TÔ THÊM của một dãy nét, cỡ khung — để đo «pixel đổi ở đâu»."""
        ed = localmask.build_cleanup(
            (self.h, self.w), localmask.LocalParams([MaskStroke(**s) for s in strokes]))
        out = np.zeros((self.h, self.w), np.float32)
        if ed is not None and ed.add is not None:
            out[ed.add.box] = ed.add.data
        return out

    def vung_cong(self, strokes) -> np.ndarray:
        """Vế TÔ THÊM ĐÃ QUA CỔNG «ở đây có sợi không» — đúng thứ engine thật sự vá.

        `faces` phải truyền như `pipeline` truyền, nếu không bài kiểm đo một cây cọ KHÁC cây cọ
        chạy thật (vùng cấm mắt/mày chỉ bật khi có mặt — xem `strayhair.ADD_FEATURE_GROW`).
        """
        ed = strayhair.user_edits(
            (self.h, self.w), localmask.LocalParams([MaskStroke(**s) for s in strokes]),
            float(self.face.ipd), self.bgr, [self.face])
        out = np.zeros((self.h, self.w), np.float32)
        if ed is not None and ed.add is not None:
            out[ed.add.box] = ed.add.data
        return out

    def ve(self, strokes) -> np.ndarray:
        """Vùng ĐÃ RÊ CỌ QUA, bất kể thêm hay bớt — hộp «người dùng động vào chỗ nào»."""
        ds = [dataclasses.replace(MaskStroke(**s), erase=False) for s in strokes]
        m = localmask.build((self.h, self.w), ds)
        return np.zeros((self.h, self.w), np.float32) if m is None else m

    def chay(self, strokes=None, muc: float = 100.0, **kw) -> np.ndarray:
        p = RetouchParams()
        p.blemish.stray_hair = muc
        if strokes:
            p.local = localmask.LocalParams([MaskStroke(**s) for s in strokes])
        return pipeline.apply(self.bgr, p, self.t, faces=[self.face], caches=[self.mc], **kw)


@pytest.fixture(scope="module")
def tran() -> _Canh:
    return _Canh(ANH_TRAN, 900.0)


@pytest.fixture(scope="module")
def bay() -> _Canh:
    return _Canh(ANH_BAY, float(pipeline.PREVIEW_MAX))


def _khac(a, b, sel) -> "tuple[int, float]":
    d = np.abs(a - b).max(axis=2)[sel]
    return int((d > 0).sum()), float(d.max(initial=0.0)) * 255.0


#: TRẦN NHIỄU HỘP, đo 18/09 trên BCPP_03062026_L3_8 @900 (IPD 186): thêm một nét cọ vào mask làm
#: HỘP VÁ của `strayhair.remove` rộng ra, mà `remove` ước lượng mức nền / dải tần TRÊN hộp ấy
#: (`GaussianBlur` BORDER_REPLICATE, `bias` theo vành, `close_r` theo `distanceTransform`). Nên
#: các sợi KHÁC trong cùng lượt vá đổi một chút: đo được 2 251 px lệch, TỐI ĐA 1,50/255 (0,59 %),
#: trung vị dưới 1/255. Đây KHÔNG phải hiệu ứng riêng của cọ — detector tìm thêm một sợi cũng
#: làm đúng như vậy; nó là cách `remove` đã hoạt động từ đầu. Ngưỡng 2/255 là con số ĐO ĐƯỢC cộng
#: một biên, không phải một con số cho dễ qua: nét cọ mà làm lệch tới 2/255 ở chỗ khác là có
#: chuyện khác đang xảy ra.
NHIEU_HOP = 2.0


# ── B · NHÁNH MẢNH CẮT ───────────────────────────────────────────────────────────────────────

@pytest.fixture(scope="module")
def tran_soi(tran) -> "tuple[np.ndarray, tuple[float, float], float]":
    """
    Một sợi detector ĐÃ bắt trong mảnh cắt: (mask cỡ khung, một điểm TRÊN sợi, bán kính px đủ trùm).

    Tâm hình học KHÔNG dùng được: sợi tóc cong hình C nên trọng tâm của nó nằm ngoài sợi, và
    một đĩa vẽ ở đó chỉ trùm được một phần — ca «tô bớt là giữ sợi» sẽ đỏ vì lý do sai. Lấy
    thành phần GỌN nhất (bán kính bao quanh nhỏ nhất trên diện tích đủ đo) rồi vẽ đĩa từ một
    pixel THẬT của nó với bán kính bằng khoảng cách xa nhất tới chính nó.
    """
    m = np.zeros((tran.h, tran.w), np.float32)
    m[tran.box] = tran.stray
    n, lab, stats, _ = cv2.connectedComponentsWithStats((m > 0.35).astype(np.uint8), 8)
    assert n > 1, "fixture không có sợi nào trong mảnh cắt — chọn ảnh khác"
    tot = None
    for k in range(1, n):
        if stats[k, cv2.CC_STAT_AREA] < 40:
            continue
        ys, xs = np.nonzero(lab == k)
        c = (float(xs.mean()), float(ys.mean()))
        j = int(np.argmin((xs - c[0]) ** 2 + (ys - c[1]) ** 2))
        tam = (float(xs[j]), float(ys[j]))
        r = float(np.hypot(xs - tam[0], ys - tam[1]).max()) + 4.0
        if tot is None or r < tot[2]:
            tot = ((lab == k).astype(np.float32), tam, r)
    assert tot is not None, "không thành phần nào đủ 40 px để đo"
    return tot


def test_khong_net_cleanup_la_trung_bit_duong_cu(tran):
    """Cổng số 0 của mọi hiệu ứng mới: mặc định không đổi một bit nào."""
    goc = tran.chay(muc=0.0)
    assert np.array_equal(goc, tran.bgr), "stray_hair = 0 đã đổi ảnh"
    sua = tran.chay()
    assert not np.array_equal(sua, tran.bgr), "ĐỐI CHỨNG DƯƠNG hỏng: slider 100 không vá gì"
    # Nét TẮT, nét của nhóm KHÁC: cả hai đều không được chạm vào mask tóc con.
    chet = [tran.net((tran.w * 0.5, tran.h * 0.3), 0.30) | {"enabled": False},
            tran.net((tran.w * 0.5, tran.h * 0.3), 0.30, group="skin")]
    assert np.array_equal(tran.chay(chet), sua)
    # …VÀ HỢP ĐỒNG MÀ GIAO DIỆN DỰA VÀO (18/09): ở mức 0, nét 'cleanup' KHÔNG làm gì hết —
    # nhánh mảnh cắt truyền `None` cho `remove`, nhánh khung nằm trọn trong `if stray_hair > 0`.
    # Vì vậy `Group.tsx` (`MASK_BRUSH_REQUIRES`) làm mờ nút Cọ của nhóm này khi thanh = 0: một
    # cây cọ tô được mà bản xuất trùng bit ảnh vào là cái nút không nên tồn tại. Nếu ngày nào
    # engine đọc mask ở mức 0 thì ca này ĐỎ, và luật giao diện kia phải bỏ theo.
    # Nét đặt ở TRÁN (cùng nét của `test_to_len_da_tron_thi_cong_phan_biet_duoc`) — chỗ cổng
    # THẬT SỰ mở, nếu không thì đối chứng dương ở dưới xanh vì cổng đóng chứ không vì mức 0.
    xy = tran.face.from_canonical(np.array([[0.0, -0.70]], np.float32))[0]
    them = [tran.net((float(xy[0]), float(xy[1])), 0.18,
                     den=(float(xy[0]) + 0.55 * tran.face.ipd, float(xy[1])))]
    assert np.array_equal(tran.chay(them, muc=0.0), tran.bgr), \
        "mức 0 mà nét 'cleanup' vẫn đổi ảnh — luật làm mờ nút Cọ bên app đã sai"
    assert not np.array_equal(tran.chay(them), sua), "ĐỐI CHỨNG DƯƠNG: cùng nét ấy ở mức 100 phải đổi ảnh"


def test_to_bot_len_mot_soi_da_bat_thi_soi_duoc_giu(tran, tran_soi):
    """«Giữ sợi» = vùng ấy phải trùng bit bản KHÔNG BẬT xoá tóc con, không phải «vá nhẹ hơn»."""
    soi, tam, r_px = tran_soi
    bot = [tran.net(tam, r_px / tran.face.ipd, erase=True)]
    tat = tran.chay(muc=0.0)
    sua = tran.chay()
    giu = tran.chay(bot)
    loi = soi > 0.5
    n_loi = int(loi.sum())
    assert n_loi >= 40, f"sợi quá nhỏ để đo: {n_loi} px"
    # ĐỐI CHỨNG DƯƠNG: không có nét thì chính những pixel ấy BỊ vá.
    n_sua, mx_sua = _khac(sua, tat, loi)
    assert n_sua > 0.5 * n_loi and mx_sua > 1.0, (n_sua, mx_sua)
    # LỜI HỨA: tô bớt ⇒ vùng sợi trùng bit bản không vá.
    assert _khac(giu, tat, loi) == (0, 0.0)
    # …và MỌI sợi khác vẫn được vá y như cũ: xa nét cọ thì hai bản trùng bit.
    xa = cv2.dilate((tran.ve(bot) > 0).astype(np.uint8), np.ones((81, 81), np.uint8)) == 0
    n_xa, mx_xa = _khac(giu, sua, xa)
    assert mx_xa <= NHIEU_HOP, (n_xa, mx_xa)
    assert n_xa < 0.01 * int(xa.sum()), (n_xa, int(xa.sum()))


def test_to_len_da_tron_thi_cong_phan_biet_duoc(tran):
    """
    «Tô tới đâu vá tới đó» là một lời hứa SAI, và bản đầu của cọ này đã hứa nó.

    Cỡ cọ MẶC ĐỊNH của app là 5 % cạnh dài. Quét một nét cỡ ấy dọc chân tóc để bắt sợi bay thì
    nét luôn liếm sang da trơn và sang khối tóc — và `strayhair.remove` vá một MẢNG đặc bằng
    Telea cho ra một vũng nhoè. Cổng `strand_gate` trả lời câu «ở đây có SỢI không» trước khi vá.

    THƯỚC Ở ĐÂY KHÔNG PHẢI «không đổi một bit». Da trán THẬT có tóc tơ, và người dùng vừa tô
    đúng vào đó để bảo «dọn đi» — một cây cọ câm ở đấy mới là hỏng. Thước là cổng có PHÂN BIỆT
    được không: phần bị đụng phải nhỏ hơn nhiều lần bản KHÔNG cổng (dựng lại ngay trong ca), và
    ngoài vòng cọ thì không được vượt trần nhiễu hộp.
    """
    m = np.zeros((tran.h, tran.w), np.float32)
    m[tran.box] = tran.stray
    xy = tran.face.from_canonical(np.array([[0.0, -0.70]], np.float32))[0]
    them = [tran.net((float(xy[0]), float(xy[1])), 0.18,
                     den=(float(xy[0]) + 0.55 * tran.face.ipd, float(xy[1])))]
    vung = tran.vung(them) > 0.0
    assert float(m[vung].max(initial=0.0)) <= 0.08, "nét tô trùng chỗ detector đã bắt — đổi chỗ"
    sua = tran.chay()
    co = tran.chay(them)
    # ĐỎ TRÊN BẢN KHÔNG CỔNG: cùng nét, bỏ cổng đi thì engine bôi gần như CẢ vòng cọ.
    goc = strayhair.user_edits
    try:
        strayhair.user_edits = (lambda shape, local, ipd, bgr, faces=None, **kw:
                                localmask.build_cleanup(shape, local))
        khong_cong = tran.chay(them)
    finally:
        strayhair.user_edits = goc
    n_cu, mx_cu = _khac(khong_cong, sua, vung)
    assert n_cu > 0.5 * int(vung.sum()) and mx_cu > 0.8, ("bản không cổng", n_cu, mx_cu)
    # GREEN: có cổng thì chỉ những sợi tơ THẬT trên trán bị đụng — một phần nhỏ của vòng cọ.
    # KHÔNG đòi «không đổi một bit»: da trán thật CÓ tóc tơ, và người dùng vừa tô đúng vào đó
    # để bảo «dọn đi». Thước là «cổng có phân biệt được không», không phải «cổng có câm không».
    n_in, mx_in = _khac(co, sua, vung)
    assert n_in < 0.25 * n_cu, ("cổng không phân biệt được gì", n_in, n_cu)
    # …và không một pixel nào NGOÀI vòng cọ đổi quá mức nhiễu hộp.
    xa = cv2.dilate(vung.astype(np.uint8), np.ones((25, 25), np.uint8)) == 0
    assert _khac(co, sua, xa)[1] <= NHIEU_HOP


def test_to_len_KHOI_TOC_khong_pha_mai_toc(bay):
    """
    The exact failure seen on a real hair edge in the native app.

    One default-size stroke across a hair mass: the UNGATED version patches the whole area into a
    skin-coloured puddle (46 015 px changed, peak 234/255 on demo_train_49). With the gate, the
    black-hat/top-hat inside a solid hair mass is ≈ 0 (the mass is larger than the kernel), so the
    gate stays closed and the hair is untouched.
    """
    # Tâm khối tóc: điểm canonical trên đỉnh sọ, lùi vào trong 0,25 IPD cho chắc nằm trong khối.
    xy = bay.face.from_canonical(np.array([[0.0, -1.05]], np.float32))[0]
    xy = (float(xy[0]), float(xy[1]))
    them = [bay.net(xy, 0.30, den=(xy[0] + 0.8 * bay.face.ipd, xy[1]))]
    vung = bay.vung(them) > 0.5
    assert int(vung.sum()) > 2000, int(vung.sum())
    khong = bay.chay()
    co = bay.chay(them)
    n_in, mx_in = _khac(co, khong, vung)
    # ĐỎ TRÊN BẢN KHÔNG CỔNG — cùng nét, cùng ảnh.
    goc = strayhair.user_edits
    try:
        strayhair.user_edits = (lambda shape, local, ipd, bgr, faces=None, **kw:
                                localmask.build_cleanup(shape, local))
        cu = bay.chay(them)
    finally:
        strayhair.user_edits = goc
    n_cu, mx_cu = _khac(cu, khong, vung)
    assert n_cu > 0.5 * int(vung.sum()) and mx_cu > 40.0, ("bản không cổng", n_cu, mx_cu)
    # GREEN: có cổng thì chỉ còn những sợi lẻ NỔI LÊN khỏi khối bị đụng — diện tích bị vá nhỏ
    # hơn NĂM lần và đỉnh chưa tới hai phần ba. Hai con số này là ĐÍCH ĐÃ QUÉT (bảng ở
    # `strayhair.ADD_DENSITY_ZERO`), không phải ngưỡng đặt cho vừa: bản không cổng đo 46 008 px
    # · đỉnh 232/255, bản chọn đo 8 763 px · đỉnh 113,8.
    assert n_in < 0.25 * n_cu, ("cổng không chặn được khối tóc", n_in, n_cu)
    assert mx_in < 0.7 * mx_cu, ("đỉnh còn quá cao", mx_in, mx_cu)


def test_to_len_CHAN_MAY_khong_an_mat_long_may(tran):
    """
    Audit HAIR-01 đòi «preserve eyebrows/lashes» — và lông mày ĐÚNG LÀ một vật mảnh.

    Nên vế «có đường không» của cổng không bao giờ phân biệt được chân mày với tóc con: cùng
    một phép đo trả lời CÓ cho cả hai. Thứ phân biệt được là giải phẫu, và `_feature_exclusion`
    đã có sẵn trong chính file ấy cho nhánh dò tự động; bản đầu của cọ chỉ quên gọi nó.

    ĐỎ TRÊN BẢN CŨ dựng lại ngay trong ca (bỏ `faces` đi đúng như bản đầu gọi): đo 18/09 trên
    BCPP @1600, bốn nét 0,10 IPD quét dọc chân mày ở canonical y = −0,30/−0,34/−0,38/−0,42 —
    KHÔNG guard: 3 861 px mở cổng, 3 071 px đổi trong hình bao mắt+mày, đỉnh 74,8/255.
    CÓ guard: 0 px đổi.
    """
    hull = strayhair._feature_exclusion(
        tran.face, (slice(0, tran.h), slice(0, tran.w)), (tran.h, tran.w), (tran.h, tran.w),
        (0.0, 0.0, 0.0))
    assert int(hull.sum()) > 5000, int(hull.sum())
    nets = []
    for y in (-0.30, -0.34, -0.38, -0.42):
        xy = tran.face.from_canonical(np.array([[0.0, y]], np.float32))[0]
        nets.append(tran.net((float(xy[0]), float(xy[1])), 0.10,
                             den=(float(xy[0]) + 0.55 * tran.face.ipd, float(xy[1]))))
    khong = tran.chay()

    # ĐỐI CHỨNG DƯƠNG + ĐỎ TRÊN BẢN CŨ: bỏ vùng cấm đi thì engine ăn vào chân mày.
    goc = strayhair.user_edits
    try:
        strayhair.user_edits = (lambda shape, local, ipd, bgr, faces=None, **kw:
                                goc(shape, local, ipd, bgr, None, **kw))
        cu = tran.chay(nets)
    finally:
        strayhair.user_edits = goc
    n_cu, mx_cu = _khac(cu, khong, hull)
    assert n_cu > 500 and mx_cu > 20.0, ("bản không vùng cấm KHÔNG hỏng — ca này vô nghĩa",
                                         n_cu, mx_cu)

    # GREEN: có vùng cấm thì trong hình bao mắt+mày không một pixel nào đổi.
    co = tran.chay(nets)
    assert _khac(co, khong, hull) == (0, 0.0), _khac(co, khong, hull)
    # …và vế TÔ BỚT vẫn đi thẳng, không qua vùng cấm: «giữ sợi này» phải luôn được nghe.
    bot = [dict(n, erase=True) for n in nets]
    ed = strayhair.user_edits((tran.h, tran.w),
                              localmask.LocalParams([MaskStroke(**s) for s in bot]),
                              float(tran.face.ipd), tran.bgr, [tran.face])
    assert ed is not None and ed.keep is not None
    k = np.ones((tran.h, tran.w), np.float32)
    k[ed.keep.box] = ed.keep.data
    assert float(k[hull].min()) < 0.01, float(k[hull].min())


def test_to_them_roi_bao_ve_dung_cho_do_thi_tro_lai_trung_bit(tran):
    """Cọ Bảo vệ thắng — đo trên ẢNH THẬT, không chỉ trên mảng numpy."""
    xy = tran.face.from_canonical(np.array([[0.0, -0.70]], np.float32))[0]
    xy = (float(xy[0]), float(xy[1]))
    them = tran.net(xy, 0.18, den=(xy[0] + 0.55 * tran.face.ipd, xy[1]))
    bv = tran.net(xy, 0.34, group="protect", den=(xy[0] + 0.55 * tran.face.ipd, xy[1]))
    # Mốc so là bản CHỈ CÓ nét bảo vệ, không phải bản trắng: chính nét bảo vệ cũng đã khoét mask
    # detector dưới đĩa của nó (đó là việc của MASK-01), nên so với bản trắng là đo hai thứ.
    chi_bv = tran.chay([bv])
    assert not np.array_equal(tran.chay([them]), tran.chay()), "ĐỐI CHỨNG DƯƠNG hỏng: nét tô thêm câm"
    assert np.array_equal(tran.chay([them, bv]), chi_bv)
    # Thứ tự KHÔNG cứu được nét tô thêm: vẽ bảo vệ trước, tô thêm sau — vẫn thua.
    assert np.array_equal(tran.chay([bv, them]), chi_bv)


def _iou(a, b, ng) -> float:
    A, B = a > ng, b > ng
    return float((A & B).sum()) / max(float((A | B).sum()), 1.0)


def test_bat_bien_do_phan_giai_cua_net_sua_mask(tran):
    """
    Nét là TỈ LỆ, nên khổ xem và khổ lớn hơn phải sửa CÙNG một vùng ảnh — HÌNH HỌC.

    Đây là ĐỐI CHỨNG, không phải lời hứa chính. Bản đầu của bài này chỉ có đoạn dưới và vì thế
    KHÔNG BAO GIỜ đỏ được: `vung()` là đường hình học thuần (`localmask.build_cleanup`), xoá
    sạch `strand_gate` đi nó vẫn xanh. Lời hứa thật — «vùng engine THẬT SỰ vá có bất biến
    không» — nằm ở `test_bat_bien_do_phan_giai_cua_VUNG_DUOC_VA`.
    """
    to = _Canh(ANH_TRAN, 1400.0)
    xy = tran.face.from_canonical(np.array([[0.0, -0.70]], np.float32))[0]
    # MỘT nét, MỘT bộ số — đúng như app lưu: toạ độ và bán kính đều là TỈ LỆ, không đo lại theo
    # từng khổ. Đo lại theo khổ là đang kiểm độ ổn định của bộ dò mặt chứ không phải bất biến
    # của cọ (hai khổ dò ra IPD lệch nhau vài phần nghìn).
    net = tran.net((float(xy[0]), float(xy[1])), 0.18,
                   den=(float(xy[0]) + 0.55 * tran.face.ipd, float(xy[1])))
    # So MASK (hình học), không so pixel: hai khổ chạy detector ở hai lưới nên pixel khác nhau
    # ngay cả khi không có nét nào — thứ phải trùng là VÙNG người dùng đã tô.
    a = tran.vung([net])
    b = cv2.resize(to.vung([net]), (tran.w, tran.h), interpolation=cv2.INTER_AREA)
    assert float(np.abs(a - b).mean()) < 0.004, float(np.abs(a - b).mean())
    assert _iou(a, b, 0.5) > 0.97, _iou(a, b, 0.5)


def test_bat_bien_do_phan_giai_cua_VUNG_DUOC_VA(bay):
    """
    Thứ phải bất biến là vùng ĐƯỢC VÁ (đã qua cổng), không phải vòng cọ.

    Ba lời hứa, và hai trong số đó ĐỎ trên mã hỏng:
      1. ĐỐI CHỨNG hình học: vòng cọ chưa qua cổng trùng nhau ở hai khổ (đo 0,995 / 0,983).
      2. CỔNG CÓ CHẠY: vùng qua cổng phải NHỎ HƠN NHIỀU vòng cọ — xoá `strand_gate` đi thì
         hai vế bằng nhau và ca này ĐỎ. Đây là vế mà bản đầu của bài kiểm không có.
      3. BẤT BIẾN của chính vùng ấy, ở ngưỡng 0,08 — đúng ngưỡng `hard` mà `strayhair.remove`
         dùng để quyết định vá hay không.

    SỐ ĐO (18/09, demo_train_8 @1600 vs @2400, nét 0,30 IPD ở canonical (0, −1,05)): vòng cọ
    29 502 px · IoU 0,995; vùng qua cổng 4 134 px · IoU 0,781 ở mức 0,08 (211 px · IoU 0,446 ở
    mức 0,5 — quá thưa để đặt ngưỡng). Sàn 0,70 là số đo trừ một biên, KHÔNG phải mức mong muốn:
    hình học đạt 0,99 còn cổng chỉ 0,78, và chênh lệch ấy là giới hạn đã ghi ở `strand_gate`
    (pha lấy mẫu dưới một pixel × ngưỡng sát sàn). Bài này canh cho nó ĐỪNG TỆ ĐI.

    19/09 (lane HAIR, mô hình lấy mẫu mới của `strand_gate`): 0,761 ở mức 0,08, 0,391 ở mức 0,5
    — THẤP hơn bản cũ 0,02 / 0,055, và phải nói thẳng vì sao bài này không hưởng lợi: nó KHÔNG
    đi đường sản xuất. Mỗi khổ ở đây TỰ dò mặt (IPD lệch nhau, landmark lệch 1–2 px) và nạp theo
    kiểu làm tròn từng trục, nên tấm chuẩn của khổ 2400 (1066×1598, `core.proxy_size` như
    `Session`) KHÔNG cùng lưới với khổ 1600 ở đây (1067×1600) — hai bên đọc hai tấm khác nhau,
    đúng thứ mô hình mới sinh ra để loại trừ. Sàn 0,70 GIỮ NGUYÊN. Lời hứa ở đường sản xuất nằm
    ở `test_vung_qua_cong_khop_giua_kho_xem_va_ban_xuat_that`.

    SỬA LỜI Ở TRÊN (19/09 chiều, phản biện): câu «không phải đường sản xuất» chỉ đúng một nửa. Tấm
    dựng-từ-khung-người-gọi lệch tấm xem ở MỌI khổ ≠ 1600 — và app trên màn Retina xin đúng những
    khổ ấy (1601, 1680…2600), tức bản sáng mang cùng cái lệch này VÀO đường sản xuất. Nay đường sản
    xuất đọc tấm của FILE (`pipeline.gate_canvas_at`) nên không còn lệch ấy (bài F đo sáu khổ).
    Bài NÀY vẫn là người gọi trần — không có đường dẫn file để đưa tấm nguồn — nên số của nó không
    đổi: nó canh cổng ĐỪNG TỆ ĐI ở đường dò-riêng, không canh lời hứa của lớp phủ.
    """
    to = _Canh(ANH_BAY, 2400.0)
    xy = bay.face.from_canonical(np.array([[0.0, -1.05]], np.float32))[0]
    net = bay.net((float(xy[0]), float(xy[1])), 0.30,
                  den=(float(xy[0]) + 0.80 * bay.face.ipd, float(xy[1])))

    tho_a = bay.vung([net])
    tho_b = cv2.resize(to.vung([net]), (bay.w, bay.h), interpolation=cv2.INTER_AREA)
    assert _iou(tho_a, tho_b, 0.5) > 0.97, ("đối chứng hình học hỏng", _iou(tho_a, tho_b, 0.5))

    cong_a = bay.vung_cong([net])
    cong_b = cv2.resize(to.vung_cong([net]), (bay.w, bay.h), interpolation=cv2.INTER_AREA)
    n_tho = int((tho_a > 0.08).sum())
    n_cong = int((cong_a > 0.08).sum())
    assert n_tho > 5000, n_tho
    assert n_cong > 200, ("cổng đóng sạch — ca này không còn đo được gì", n_cong)
    assert n_cong < 0.30 * n_tho, ("CỔNG KHÔNG CHẠY: vùng vá gần bằng cả vòng cọ", n_cong, n_tho)
    assert _iou(cong_a, cong_b, 0.08) > 0.70, _iou(cong_a, cong_b, 0.08)


# ── F · CỔNG ĐỌC ĐÚNG MỘT TẤM, TRÊN ĐÚNG MỘT LƯỚI (lane HAIR, 19/09) ──────────────────────────
# Bài `test_bat_bien_do_phan_giai_cua_VUNG_DUOC_VA` ở trên đo 1600 ↔ 2400 với mặt dò RIÊNG từng
# khổ — đường mà sản xuất KHÔNG đi (`pipeline.faces_at` dò một lần rồi thu phóng). Các bài dưới
# đo ĐÚNG cặp mà lời hứa «lớp phủ đỏ = vùng bản xuất vá» nói tới: khổ xem của `Session`
# (`_load(..., true_aspect=True)`) ở các khổ app THẬT SỰ xin và bản xuất khổ GỐC (`_load(path)`),
# mặt lấy qua `faces_at`, tấm cổng qua `gate_canvas_at` với đúng mồi mà sản xuất đưa.

def test_area_axis_la_trung_binh_dien_tich_dung():
    """`_area_axis` = trung bình diện tích ĐÚNG, gốc/bước số thực — đối chiếu lấy mẫu siêu dày."""
    rng = np.random.default_rng(7)
    a = rng.random((37, 4, 3))
    ss = 2048
    dense = np.repeat(a, ss, axis=0)                  # mỗi ô → ss mẫu con, tâm (i + ½)/ss
    tam = (np.arange(dense.shape[0]) + 0.5) / ss
    for start, pitch, n in ((0.0, 1.0, 37), (0.37, 2.61, 13), (3.25, 0.4, 20), (1.9, 5.1257, 6)):
        got = strayhair._area_axis(a, 0, start, pitch, n)
        for k in range(n):
            lo, hi = start + k * pitch, start + (k + 1) * pitch
            sel = (tam >= lo) & (tam < hi)
            np.testing.assert_allclose(got[k], dense[sel].mean(axis=0), atol=2e-3)
    # Trục khác cho cùng kết quả — hàm không ngầm giả định trục 0.
    np.testing.assert_allclose(strayhair._area_axis(np.swapaxes(a, 0, 1), 1, 0.37, 2.61, 13),
                               np.swapaxes(strayhair._area_axis(a, 0, 0.37, 2.61, 13), 0, 1),
                               atol=1e-12)


def test_area_linear_axis_la_trung_binh_dien_tich_cua_noi_suy_tuyen_tinh():
    """`_area_linear_axis` = trung bình diện tích ĐÚNG của nội suy tuyến tính qua tâm ô (giữ mép
    ngoài hai đầu) — đối chiếu `np.interp` lấy mẫu siêu dày, kể cả ô thò ra ngoài hai đầu."""
    rng = np.random.default_rng(3)
    a = rng.random((12, 2))
    tam = np.arange(12) + 0.5
    for start, pitch, n in ((0.0, 1.0, 12), (0.3, 0.37, 30), (-1.2, 0.9, 16), (2.1, 3.3, 3)):
        got = strayhair._area_linear_axis(a, 0, start, pitch, n)
        for j in range(n):
            lo, hi = start + j * pitch, start + (j + 1) * pitch
            t = lo + (np.arange(20000) + 0.5) * (hi - lo) / 20000
            ref = np.stack([np.interp(t, tam, a[:, c]).mean() for c in range(2)])
            np.testing.assert_allclose(got[j], ref, atol=1e-5)


#: MỌI khổ xem app có thể xin: `useStore.clampPreviewPx` làm tròn max(w,h)×DPR xuống bội 120 rồi
#: kẹp 1600…2600, và `invalidateSessions` lật bit chẵn-lẻ (`previewNonce ^ 1`) ⇒ 1600, 1601,
#: 1680, 1681, …, 2520, 2521, 2600, 2601. Chép số ở đây (không đọc file TS): app đổi bộ khổ thì
#: sửa cả dòng này. Trên màn Retina gần như KHÔNG BAO GIỜ là 1600 — đó là lỗi bản sáng 19/09.
KHO_XEM_APP = sorted({k ^ b for k in [1600, *range(1680, 2600, 120), 2600] for b in (0, 1)})


def test_tam_chuan_cua_cong_la_cua_FILE_khong_cua_kho_nguoi_goi():
    """
    Cổng đọc MỘT tấm cho mỗi ẢNH — `pipeline.gate_canvas_at(path)`, đọc từ FILE ở
    `FRAME_DETECT_PX` — chứ không dựng từ khung người gọi. Canh bốn điều:
      1. tấm ấy = xám của ĐÚNG tấm xem 1600 của `Session`, TỪNG BIT (và `FRAME_DETECT_PX` =
         `PREVIEW_MAX`: đổi một mà quên cái kia là tấm cổng không còn là tấm người dùng thấy);
      2. mồi `frame` chỉ được nhận khi CÙNG khổ chuẩn, và cho CÙNG từng bit với đọc file; mồi sai
         khổ (khung 2400) bị bỏ qua; `invalidate_faces` dọn sổ;
      3. ở MỌI khổ xem app xin, `_gate_canvas` trả CHÍNH mảng ấy (không chép, không thu);
      4. ĐỐI CHỨNG DƯƠNG: đường người gọi trần (tấm dựng từ khung người gọi) ở khổ 1601 và 2400
         KHÔNG ra tấm chuẩn — tức phép thử 1–3 đủ nhạy để bắt đúng lỗi bản sáng 19/09. Còn ở
         khung GỐC nó vẫn sát (61–72 / 5,1 triệu giá trị lệch đúng 1/255, đo sáng 19/09).
    """
    assert strayhair.FRAME_DETECT_PX == pipeline.PREVIEW_MAX
    xem, meta = pipeline._load(ANH_BAY, pipeline.PREVIEW_MAX, true_aspect=True)
    full_wh = (int(meta["width"]), int(meta["height"]))
    pipeline.invalidate_faces(ANH_BAY)
    assert str(ANH_BAY) not in pipeline._GATE_CANVAS
    doc = pipeline.gate_canvas_at(ANH_BAY)                                  # đọc file
    assert doc.ndim == 2 and doc.dtype == np.float32 and not doc.flags.writeable
    assert np.array_equal(doc, strayhair.gate_gray(xem)), "tấm chuẩn phải là tấm xem 1600, từng bit"
    assert pipeline.gate_canvas_at(ANH_BAY) is doc, "lần hai phải trúng sổ"

    pipeline.invalidate_faces(ANH_BAY)
    assert str(ANH_BAY) not in pipeline._GATE_CANVAS, "invalidate_faces phải dọn sổ tấm cổng"
    assert np.array_equal(pipeline.gate_canvas_at(ANH_BAY, frame=xem, full_wh=full_wh), doc)
    x24, _ = pipeline._load(ANH_BAY, 2400, true_aspect=True)
    x16b, _ = pipeline._load(ANH_BAY, 1601, true_aspect=True)
    pipeline.invalidate_faces(ANH_BAY)
    assert np.array_equal(pipeline.gate_canvas_at(ANH_BAY, frame=x24, full_wh=full_wh), doc), \
        "mồi SAI khổ phải bị bỏ qua"

    for kho in KHO_XEM_APP:
        wS, hS = core.proxy_size(full_wh[0], full_wh[1], kho)
        can, sx, sy = strayhair._gate_canvas(np.empty((hS, wS, 3), np.float32), doc)
        assert can is doc, kho
        assert (sx, sy) == (wS / doc.shape[1], hS / doc.shape[0]), (kho, sx, sy)

    for khung in (x16b, x24):
        tran, _, _ = strayhair._gate_canvas(khung)
        assert tran.shape != doc.shape or float(np.abs(tran - doc).max()) > 1.0 / 255.0, \
            ("đối chứng dương hỏng: tấm dựng từ khung người gọi lại trùng tấm chuẩn", khung.shape)
    xuat, _ = pipeline._load(ANH_BAY)
    tran, _, _ = strayhair._gate_canvas(xuat)
    assert tran.shape == doc.shape
    # Xám của hai tấm BGR lệch nhau ≤ 1/255 ở vài chục pixel ⇒ lệch xám ≤ 1/255.
    d = np.abs(tran - doc)
    assert float((d > 1e-6).mean()) < 1e-4, float((d > 1e-6).mean())
    assert float(d.max()) <= 1.0 / 255.0 + 1e-6, float(d.max()) * 255.0


#: Ảnh chứng thứ hai của HAIR-01 — khối tóc sẫm quanh chân tóc, nhiều pixel ở mức 0,5 hơn `ANH_BAY`.
ANH_KHOI = ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_49.JPG"


def _cap_kho(path: Path, kho_xem: int):
    """(khổ xem, bản xuất) theo ĐÚNG đường sản xuất: khung `_load` như `Session`/`_render_full`,
    mặt qua `faces_at`, và tấm cổng qua `gate_canvas_at` với ĐÚNG mồi mà hai nơi ấy đưa."""
    t = tuning.EngineTuning()
    xem, meta = pipeline._load(path, kho_xem, true_aspect=True)
    xuat, _ = pipeline._load(path)
    full_wh = (int(meta["width"]), int(meta["height"]))

    def nguon(khung):
        return lambda: pipeline.gate_canvas_at(path, frame=khung, full_wh=full_wh)

    return ((xem, pipeline.faces_at(path, max(xem.shape[:2]), t), nguon(xem)),
            (xuat, pipeline.faces_at(path, max(xuat.shape[:2]), t), nguon(xuat)))


def _vung_kho(bgr, faces, net: dict, cong: bool, nguon=None) -> np.ndarray:
    h, w = bgr.shape[:2]
    lp = localmask.LocalParams([MaskStroke(**net)])
    ed = (strayhair.user_edits((h, w), lp, float(faces[0].ipd), bgr, faces, source_canvas=nguon)
          if cong else localmask.build_cleanup((h, w), lp))
    out = np.zeros((h, w), np.float32)
    if ed is not None and ed.add is not None:
        out[ed.add.box] = ed.add.data
    return out


#: FLOOR of the POOLED IoU (Σ intersection / Σ union) of the through-gate region between the view
#: size and the REAL export, two HAIR-01 witness photos (`demo_train_8`, `demo_train_49`), stroke
#: 0.30 IPD at canonical (0, −1.05) → +0.80 IPD horizontally — the same stroke as the two MASS
#: tests above. View size 1600:
#:
#:      level    old sampling model                 this version
#:      0.08     0.752 (dt8 0.750 · dt49 0.754)     0.944 (dt8 0.969 · dt49 0.925)
#:      0.5      0.592 (dt8 0.339 · dt49 0.647)     0.917 (dt8 0.922 · dt49 0.916)
#:
#: Floor = this version's number minus a margin (0.044 / 0.067), far above the old numbers at both
#: levels — this test FAILS on the old sampling model (re-run with the old source: 0.752 < 0.90).
#: The SAME floor at EVERY view size (no size is loosened): changing only the view size made the
#: intermediate version FAIL, because its gate canvas was built from the caller's frame. Now the
#: canvas belongs to the FILE. Pooled IoU at levels 0.08 / 0.5:
#:
#:      view size  this (file canvas)   intermediate (caller-frame canvas)   old model
#:      1600      0.944 / 0.917            0.944 / 0.917                        0.752 / 0.592
#:      1601      0.949 / 0.936            0.754 / 0.630                        0.784 / 0.588
#:      1920      0.954 / 0.929            0.782 / 0.667                        0.751 / 0.571
#:      2281      0.955 / 0.930            0.760 / 0.628                        0.767 / 0.584
#:      2400      0.965 / 0.939            0.758 / 0.639                        0.780 / 0.596
#:      2601      0.960 / 0.935            0.845 / 0.761                        0.775 / 0.607
#:
#: At 1600 the two versions match digit for digit (the session frame IS the reference canvas) — a
#: control that the fix changes nothing at the size that was already right; at every other size the
#: intermediate version fails below the floor and this version passes.
KHOP_008 = 0.90
KHOP_05 = 0.85


@pytest.mark.parametrize("kho_xem", [1600, 1601, 1920, 2281, 2400, 2601])
def test_vung_qua_cong_khop_giua_kho_xem_va_ban_xuat_that(kho_xem):
    """
    Lời hứa của lớp phủ đỏ: vùng qua cổng ở khổ xem = vùng bản xuất THẬT SỰ vá, ở CẢ HAI mức
    (0,08 = ngưỡng `hard` của `strayhair.remove`; 0,5), ở khổ xem app THẬT SỰ xin — 1600 (khổ mặc
    định, đối chứng của bản sáng), 1601 (sau `invalidateSessions`), và bốn khổ Retina, trong đó
    2281/2400 nằm ở dải 2160–2520 mà tấm dựng-từ-khung-người-gọi còn lệch cả KHỔ (1057×1585 vs
    1066×1598). Ba vế:
      1. ĐỐI CHỨNG hình học — vòng cọ chưa qua cổng khớp ở cả hai mức;
      2. CỔNG CÓ CHẠY — vùng qua cổng nhỏ hơn nhiều vòng cọ (xoá cổng đi thì ĐỎ);
      3. BẤT BIẾN của vùng qua cổng, GỘP trên hai ảnh chứng, ở CẢ HAI mức.
    Số đo từng khổ (19/09 chiều): bảng ngay trên `KHOP_008`.
    """
    iou = _khop_gop(kho_xem)
    assert iou[0.08] > KHOP_008, (kho_xem, iou)
    assert iou[0.5] > KHOP_05, (kho_xem, iou)


def _khop_gop(kho_xem: int, dung_nguon: bool = True) -> dict:
    """IoU GỘP của bài trên ở một khổ xem, kèm ba vế đối chứng. `dung_nguon=False` = đường người
    gọi trần (tấm dựng từ khung người gọi, tức hành vi bản sáng 19/09) — chỉ để đo đối chứng."""
    gop = {0.08: [0, 0], 0.5: [0, 0]}
    for path in (ANH_BAY, ANH_KHOI):
        (xem, fx, nx), (xuat, fo, no) = _cap_kho(path, kho_xem)
        if not dung_nguon:
            nx = no = None
        h, w = xem.shape[:2]
        f = fx[0]
        a = f.from_canonical(np.array([[0.0, -1.05]], np.float32))[0]
        net = {"group": "cleanup", "radius": 0.30 * float(f.ipd) / max(h, w),
               "points": [float(a[0]) / w, float(a[1]) / h,
                          float(a[0] + 0.80 * f.ipd) / w, float(a[1]) / h],
               "enabled": True, "erase": False}

        def chieu(m):
            return cv2.resize(m, (w, h), interpolation=cv2.INTER_AREA)

        tho_a, tho_b = _vung_kho(xem, fx, net, False), chieu(_vung_kho(xuat, fo, net, False))
        for ng in (0.08, 0.5):
            assert _iou(tho_a, tho_b, ng) > 0.97, ("đối chứng hình học hỏng", path.name, ng,
                                                   _iou(tho_a, tho_b, ng))
        cong_a = _vung_kho(xem, fx, net, True, nx)
        cong_b = chieu(_vung_kho(xuat, fo, net, True, no))
        n_tho, n_cong = int((tho_a > 0.08).sum()), int((cong_a > 0.08).sum())
        assert n_cong > 200, ("cổng đóng sạch — ca này không còn đo được gì", path.name, n_cong)
        assert n_cong < 0.30 * n_tho, ("CỔNG KHÔNG CHẠY", path.name, n_cong, n_tho)
        assert int((cong_a > 0.5).sum()) > 100, ("mức 0,5 quá thưa để đo", path.name)
        for ng in gop:
            A, B = cong_a > ng, cong_b > ng
            gop[ng][0] += int((A & B).sum())
            gop[ng][1] += int((A | B).sum())
        del xuat
    return {ng: gi / max(hop, 1) for ng, (gi, hop) in gop.items()}


def test_moi_duong_san_xuat_dua_tam_nguon_cho_cong(tmp_path, monkeypatch):
    """
    Ba nơi cầm mask tóc con trên đường SẢN XUẤT — `Session.render` (khung xem), `_render_full`
    (bản xuất) và `hairrestore.mask_overlay` (lớp phủ đỏ `/hair/masks`) — đều đưa cho
    `strayhair.user_edits` ĐÚNG tấm chuẩn của file (`gate_canvas_at`), ở một khổ xem KHÁC khổ
    chuẩn. Thiếu dòng truyền ở một nơi thì nơi ấy rơi về tấm dựng-từ-khung-người-gọi và bài số
    ở trên không còn nói gì về app — bài này canh CHỖ NỐI, bài trên canh CON SỐ.

    Ảnh 3000 px ghi tạm (thu từ `demo_train_8`) để ba lượt dựng thật chạy trong vài giây; khổ xem
    2000 ⇒ khung phiên 1333×2000, KHÔNG phải khổ chuẩn 1066×1600 ⇒ tấm phải đến từ file.
    ĐỐI CHỨNG DƯƠNG: cùng ảnh, phiên KHÔNG có nét tô thêm ⇒ `source_canvas` không bị gọi (tấm
    chỉ dựng khi cần), còn có nét thì mỗi nơi gọi đúng một tấm, cùng một object.
    """
    from retouch import hairrestore

    src = core.imread(str(ANH_BAY))
    h0, w0 = src.shape[:2]
    k = 3000.0 / max(h0, w0)
    anh = tmp_path / "hair_nguon_3000.jpg"
    assert cv2.imwrite(str(anh), cv2.resize(src, (round(w0 * k), round(h0 * k)),
                                            interpolation=cv2.INTER_AREA),
                       [cv2.IMWRITE_JPEG_QUALITY, 95])
    del src
    t = pipeline._tuning()
    s = pipeline.session_for(anh, 2000)
    try:
        hs, ws = s.bgr.shape[:2]
        assert max(hs, ws) == 2000
        f = s.faces[0]
        a = f.from_canonical(np.array([[0.0, -1.05]], np.float32))[0]
        net = {"group": "cleanup", "radius": 0.30 * float(f.ipd) / max(hs, ws),
               "points": [float(a[0]) / ws, float(a[1]) / hs,
                          float(a[0] + 0.80 * f.ipd) / ws, float(a[1]) / hs],
               "enabled": True, "erase": False}
        p = RetouchParams.from_dict({"blemish": {"stray_hair": 100.0}, "local": {"strokes": [net]}})
        p0 = RetouchParams.from_dict({"blemish": {"stray_hair": 100.0}})

        goc = strayhair.user_edits
        ghi: list = []

        def gian(shape, local, ipd, bgr, faces=None, **kw):
            # Ghi LẠI chứ không tự gọi `source_canvas`: tự gọi là tự dựng tấm hộ người được đo.
            muc = {"shape": shape, "co_nguon": kw.get("source_canvas") is not None, "tam": []}
            if muc["co_nguon"]:
                nguon = kw["source_canvas"]

                def boc():
                    muc["tam"].append(nguon())
                    return muc["tam"][-1]

                kw["source_canvas"] = boc
            ghi.append(muc)
            return goc(shape, local, ipd, bgr, faces, **kw)

        monkeypatch.setattr(strayhair, "user_edits", gian)
        chuan = pipeline.gate_canvas_at(anh)
        assert chuan.shape != s.bgr.shape[:2], "khung phiên phải KHÁC khổ chuẩn, nếu không bài vô nghĩa"

        s.render(p0)
        assert not any(m["tam"] for m in ghi), "không nét tô thêm ⇒ không ai được dựng tấm cổng"
        for ten, chay in (("Session.render", lambda: s.render(p)),
                          ("_render_full", lambda: pipeline._render_full(anh, p, t)),
                          ("mask_overlay", lambda: hairrestore.mask_overlay(
                              anh, dataclasses.asdict(p), 2000, layers=("stray",)))):
            ghi.clear()
            chay()
            assert ghi, (ten, "không gọi user_edits — nét tô thêm không tới cổng")
            for m in ghi:
                assert m["co_nguon"], (ten, "KHÔNG đưa tấm nguồn cho cổng", m["shape"])
                assert m["tam"], (ten, "có nét tô thêm mà cổng không đọc tấm nguồn", m["shape"])
                assert all(x is chuan for x in m["tam"]), (ten, "tấm KHÁC tấm chuẩn của file")
    finally:
        s.unpin()
        pipeline.invalidate_faces(anh)


# ── C · NHÁNH KHUNG: KHÔNG PIXEL NÀO BỊ VÁ HAI LẦN ───────────────────────────────────────────

def test_net_to_them_trong_manh_cat_khong_bi_va_hai_lan(bay, monkeypatch):
    """
    Hai nhánh cùng cầm mask tóc con, và chúng phải CHIA NHAU chứ không chồng nhau.

    Nhánh mảnh cắt vá bằng Telea; nhánh khung vá bằng mức nền (`backdrop_fill=True`). Vá chồng
    là vá tấm ảnh ĐÃ vá một lần — hai phép ước lượng màu khác nhau đè lên nhau, và ở mép nó
    hiện thành một vệt. Bản cũ trừ theo mask detector THÔ, nên một nét tô thêm nằm trong mảnh
    cắt lọt qua phép trừ rồi được `apply_edits` cộng lại vào mask khung: vá hai lần. Ca này
    dựng lại ĐÚNG công thức cũ từ chính các mảng đã bắt được, và khẳng định nó ĐỎ.
    """
    ghi: list = []
    frame_tho: list = []
    goc_remove = strayhair.remove
    goc_frame = strayhair.background_frame

    def spy_remove(bgr, face, amount, mask, *, backdrop_fill=False):
        ghi.append((None if mask is None else np.asarray(mask, np.float32).copy(), backdrop_fill))
        return goc_remove(bgr, face, amount, mask, backdrop_fill=backdrop_fill)

    def spy_frame(*a, **kw):
        fm, f = goc_frame(*a, **kw)
        frame_tho.append(None if fm is None else np.asarray(fm, np.float32).copy())
        return fm, f

    monkeypatch.setattr(strayhair, "remove", spy_remove)
    monkeypatch.setattr(strayhair, "background_frame", spy_frame)

    # Nét tô thêm nằm TRONG hộp cắt, ở chỗ detector mảnh cắt im lặng nhưng CỔNG có mở — tức
    # chỗ có vật mảnh thật mà detector đã từ chối. Tìm chỗ ấy bằng chính cổng thay vì ghim một
    # toạ độ tay: ghim tay thì đổi fixture (hay đổi hằng số cổng) là ca này đỏ vì lý do sai.
    y, x = bay.box
    # `faces` PHẢI truyền ở đây như `pipeline` truyền: hộp cắt ôm trọn khuôn mặt, nên bản không
    # có vùng cấm sẽ chỉ chỗ «cổng mở» vào giữa chân mày — rồi `vung_cong` (có vùng cấm) trả 0
    # và ca này đỏ vì lý do sai. Hai lời gọi phải hỏi CÙNG một câu.
    g = strayhair.strand_gate(bay.bgr, float(bay.face.ipd), bay.box, [bay.face])
    det = np.asarray(bay.stray, np.float32)
    mo = ((g > 0.5) & (det <= 0.08)).astype(np.uint8)
    # Lấy đám mở LỚN NHẤT để một đĩa cọ trùm được đủ pixel.
    tich = cv2.boxFilter(mo.astype(np.float32), -1, (41, 41), normalize=False)
    assert float(tich.max()) > 60, ("mảnh cắt không có chỗ nào cổng mở", float(tich.max()))
    # CHỌN CHỖ BẰNG CHÍNH CỬA SỔ SẢN XUẤT. Bản trên quét cổng trên CẢ hộp cắt, còn engine tính
    # cổng trong hộp của TỪNG NÉT — hai cửa sổ, hai thống kê `median + K·MAD`, nên chỗ mở nhất
    # theo cửa sổ lớn có thể đóng theo cửa sổ nhỏ. Thử lần lượt các ứng viên mạnh nhất và lấy
    # cái đầu tiên mà CỬA SỔ SẢN XUẤT cũng mở đủ rộng.
    them = None
    thu = []
    for j in np.argsort(tich, axis=None)[::-1][:400:20]:
        cy, cx = divmod(int(j), tich.shape[1])
        ut = [bay.net((float(x.start + cx), float(y.start + cy)), 0.20)]
        n = int((bay.vung_cong(ut) > 0.5)[y, x].sum())
        thu.append(n)
        if n > 60:
            them = ut
            break
    assert them is not None, ("không ứng viên nào mở đủ trong cửa sổ sản xuất", thu)
    bay.chay(them)

    assert frame_tho and frame_tho[0] is not None, "nhánh khung không chạy — fixture sai"
    manh = [m for m, bf in ghi if not bf and m is not None]
    khung = [m for m, bf in ghi if bf and m is not None]
    assert len(manh) == 1 and len(khung) == 1, [(None if m is None else m.shape, bf) for m, bf in ghi]

    # Mốc là mask ĐÃ QUA CỔNG «ở đây có sợi không» — đúng thứ engine vá, không phải cả vòng cọ.
    A = bay.vung_cong(them)
    net_trong_hop = (A > 0.5)[y, x]
    assert int(net_trong_hop.sum()) > 40, ("cổng không mở chỗ nào trong hộp cắt — đổi toạ độ",
                                           int(net_trong_hop.sum()))

    # 1. ĐỐI CHỨNG DƯƠNG: nhánh mảnh cắt THẬT SỰ nhận nét ấy (nếu không, ca dưới vô nghĩa).
    assert float(manh[0][net_trong_hop].min()) > 0.08

    # 2. BẤT BIẾN: mask khung bằng 0 ở MỌI pixel mà mảnh cắt đã vá.
    cheo = khung[0][y, x][manh[0] > 0.08]
    assert float(cheo.max(initial=0.0)) <= 0.005, float(cheo.max(initial=0.0))

    # 3. ĐỎ TRÊN CÔNG THỨC CŨ — dựng lại: trừ theo mask detector THÔ rồi mới cộng nét.
    tho = frame_tho[0].copy()
    tho[y, x] *= (bay.stray <= 0.08).astype(np.float32)
    cu = localmask.apply_edits(
        tho, None, strayhair.user_edits((bay.h, bay.w),
                                        localmask.LocalParams([MaskStroke(**s) for s in them]),
                                        float(bay.face.ipd), bay.bgr))
    assert float(cu[y, x][net_trong_hop].min()) > 0.5, \
        "dựng lại công thức cũ mà KHÔNG chồng — ca này không còn đo được gì"


def test_nhanh_khung_van_va_khi_detector_im_hoan_toan(bay):
    """
    Phông không phẳng ⇒ nhánh khung tự tắt, `frame_mask` là None.

    Không có mask nền để sửa thì cọ phải dựng một mask KHÔNG rồi cộng nét vào — thiếu bước ấy
    thì cọ chết đúng ở ca người ta cần nó nhất (máy không thấy nên người phải tự tô).
    """
    y, x = bay.box
    ngoai = np.ones((bay.h, bay.w), bool)
    ngoai[y, x] = False
    # Một chỗ NGOÀI hộp cắt, phía trên đầu.
    xy = (float(bay.w * 0.5), float(max(4.0, y.start * 0.4)))
    them = [bay.net(xy, 0.22, den=(xy[0] + 0.6 * bay.face.ipd, xy[1]))]
    vung = (bay.vung(them) > 0.5) & ngoai
    assert int(vung.sum()) > 200, int(vung.sum())

    class _Im:
        """Detector nền IM TUYỆT ĐỐI — mô phỏng ảnh mà `background_frame` trả None."""

        def __init__(self):
            self.goc = strayhair.background_frame

        def __enter__(self):
            strayhair.background_frame = lambda *a, **kw: (None, ())
            return self

        def __exit__(self, *e):
            strayhair.background_frame = self.goc

    ghi: list = []
    goc_remove = strayhair.remove

    def spy(bgr, face, amount, mask, *, backdrop_fill=False):
        ghi.append(backdrop_fill)
        return goc_remove(bgr, face, amount, mask, backdrop_fill=backdrop_fill)

    with _Im():
        khong = bay.chay()
        strayhair.remove = spy
        try:
            co = bay.chay(them)
        finally:
            strayhair.remove = goc_remove
    # Cổng mở ở đâu thì vá ở đó — nét cỡ mặc định trùm cả phông trơn, và phông trơn KHÔNG có gì
    # để vá, nên thước là «có vá thật trong phần cổng mở», không phải «vá kín cả vòng cọ».
    mo = (bay.vung_cong(them) > 0.5) & ngoai
    assert int(mo.sum()) > 100, ("cổng không mở chỗ nào — không còn sợi nào để đo", int(mo.sum()))
    n_in, mx_in = _khac(co, khong, mo)
    assert n_in > 0.3 * int(mo.sum()) and mx_in > 8.0, (n_in, mx_in)
    xa = cv2.dilate(vung.astype(np.uint8), np.ones((25, 25), np.uint8)) == 0
    n_xa, mx_xa = _khac(co, khong, xa)
    assert mx_xa <= NHIEU_HOP, (n_xa, mx_xa)
    # CÁCH VÁ: nhánh nền im nghĩa là phông CHƯA được chứng minh là phẳng (chính `BG_MAX_MAD` đã
    # từ chối ảnh), nên mask thuần-người-dùng phải đi đường Telea. `backdrop_fill` ở đó là đo
    # mức nền trên một tấm phông có vân — vá xong là một vũng bệt nằm giữa vân.
    assert ghi and all(bf is False for bf in ghi), ghi


if __name__ == "__main__":                                     # chạy thẳng cũng được
    raise SystemExit(pytest.main([__file__, "-q"]))
