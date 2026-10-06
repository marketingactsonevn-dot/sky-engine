# -*- coding: utf-8 -*-
"""
PER-SPOT SELECTION (SPOT-01) — `BlemishParams.spots_off` + `retouch/spotpick.py`.

    cd engine && .venv/bin/python -m pytest tests/test_spot_exclusions.py -q

THE CHECK FOLLOWS THE AUDIT'S "PROOF" SENTENCE: turn off ONE spot next to another; the other spots
are still removed; change the strength or reload the recipe and the selection still holds; when the
detector returns a different list (another image size) the selection follows GEOMETRY or is marked
orphaned, never jumping to another spot.

TWO TIERS:
  · PURE (no image, ~ms): one-to-one matching, radius-based tolerance, frame ratio, broken recipe,
    an empty list returns EXACTLY the object received (old path bit-identical).
  · REAL PHOTO demo_train_19.JPG (freckles, 46 candidates in a 1600 session): rendered through
    `pipeline.apply(draft=True)` with the session's faces/caches — the LaMa branch is off, so it is
    DETERMINISTIC. The export LaMa branch is not covered here (~2 s per tile).

RED CONTROL: disabling `spotpick.filter_spots` in `pipeline._portrait` (return the list unchanged)
turns `test_tat_mot_dom_*` RED at exactly the "disc of the disabled spot = amount-0 image"
comparison; restoring it turns them GREEN.
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import pipeline, spotpick  # noqa: E402
from retouch.params import BlemishParams, RetouchParams  # noqa: E402

ANH = ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_19.JPG"
can_anh = pytest.mark.skipif(not ANH.exists(), reason=f"thiếu fixture {ANH}")


# ── TẦNG 1 — THUẦN ─────────────────────────────────────────────────────────────────────────────

def test_recipe_mac_dinh_va_nap_lai():
    assert BlemishParams().spots_off == []
    # Hai recipe không dùng chung một list (default_factory, không phải `= []`).
    assert RetouchParams().blemish.spots_off is not RetouchParams().blemish.spots_off
    p = RetouchParams.from_dict({"blemish": {"blemish_amount": 60, "spots_off": [0.5, 0.4, 0.002]}})
    assert p.blemish.spots_off == [0.5, 0.4, 0.002]
    # Vòng JSON — đường «reload» của phiên và đường job xuất đều đi qua đây.
    q = RetouchParams.from_dict(__import__("json").loads(p.to_json()))
    assert q.blemish.spots_off == [0.5, 0.4, 0.002]
    # Preset cũ không có khoá này vẫn mở được và ra mặc định.
    assert RetouchParams.from_dict({"blemish": {"blemish_amount": 10}}).blemish.spots_off == []


def test_recipe_hong_khong_nem():
    assert spotpick.parse_off(None) == []
    assert spotpick.parse_off("rác") == []
    assert spotpick.parse_off([0.1, 0.2]) == []                       # thiếu số
    assert spotpick.parse_off([0.1, 0.2, 0.0]) == []                  # r = 0
    assert spotpick.parse_off([0.1, float("nan"), 0.01]) == []
    assert spotpick.parse_off([0.1, 0.2, 0.01, "x", 0.3, 0.01, 0.4, 0.5, 0.02, 9]) == [
        (0.1, 0.2, 0.01), (0.4, 0.5, 0.02)]
    assert len(spotpick.parse_off([0.5, 0.5, 0.01] * (spotpick.MAX_OFF + 50))) == spotpick.MAX_OFF


def test_rong_tra_dung_doi_tuong():
    spots = [{"x": 10.0, "y": 10.0, "r": 3.0, "kind": "acne"}]
    box = (slice(0, 100), slice(0, 100))
    assert spotpick.filter_spots(spots, [], box, (100, 100)) is spots
    assert spotpick.filter_spots(spots, None, box, (100, 100)) is spots
    # Loại trừ mồ côi (xa mọi ứng viên) cũng không đổi gì — và vẫn là đúng đối tượng ấy.
    assert spotpick.filter_spots(spots, [0.9, 0.9, 0.01], box, (100, 100)) is spots


def test_ghep_mot_mot_giu_hang_xom():
    # Hai ứng viên sát nhau, CẢ HAI nằm trong vòng dung sai của một loại trừ: chỉ đốm GẦN hơn bị ăn.
    cands = [(0.500, 0.500, 0.010), (0.508, 0.500, 0.010)]
    assert spotpick.match(cands, [(0.501, 0.500, 0.010)], (1000, 1000)) == [0, -1]
    # Hai loại trừ, hai ứng viên — mỗi bên một, không phụ thuộc thứ tự khai.
    assert spotpick.match(cands, [(0.508, 0.5, 0.01), (0.5, 0.5, 0.01)], (1000, 1000)) == [1, 0]
    # Ngoài max(r) là ngoài: không bao giờ rơi sang đốm không liên quan.
    assert spotpick.match(cands, [(0.530, 0.500, 0.010)], (1000, 1000)) == [-1, -1]
    # Dung sai lấy bán kính LỚN hơn của cặp (đốm `large` có r gấp nhiều lần tàn nhang).
    assert spotpick.match([(0.5, 0.5, 0.030)], [(0.52, 0.5, 0.002)], (1000, 1000)) == [0]


def test_san_dung_sai_om_do_troi_giua_kho_xem_va_kho_xuat():
    """
    SÀN `SAN_KHOP` (18/09) — vá lỗ «giữ trên màn, mất trong file xuất».

    ĐO trên demo_train_19, phiên xem 1600 px ↔ phiên xuất 8192 px, 46 ứng viên mỗi bên, 41 cặp
    ghép được (ĐƠN VỊ CẠNH DÀI): trôi tâm 0,000351–0,000593 (0,561–0,947 px ở khổ 1600), bán
    kính ứng viên 0,000591–0,00721 (0,944–11,5 px). Trôi KHÔNG co theo bán kính (tương quan
    0,50) nên `max(r)` một mình để lại lề 3 % ở cặp chật nhất — và ÂM ở đốm nhỏ hơn chút nữa.

    Khung VUÔNG để lệch theo x đúng bằng khoảng cách cạnh dài.
    """
    HW = (1000, 1000)
    R_NHO = 0.000524       # bán kính đốm NHỎ NHẤT đo được ở khổ 1600 (0,837 px)
    TROI = 0.000593        # trôi tâm LỚN NHẤT trong 41 cặp ghép được (0,947 px ở khổ 1600)

    # 1) ĐỐM NHỎ, TRÔI ĐÚNG CỠ ĐO ĐƯỢC. Không sàn: max(r) = 0,000524 < 0,000593 ⇒ mồ côi, và
    #    bản xuất xoá mất đốm Boss đã bấm giữ. Có sàn: bám.
    assert spotpick.match([(0.5, 0.5, R_NHO)], [(0.5 + TROI, 0.5, R_NHO)], HW) == [0]
    # 2) Đúng BẰNG sàn thì còn bám (`<=`), quá sàn thì thành mồ côi — «ngoài dung sai là ngoài»
    #    vẫn là luật, sàn chỉ dời cái mốc.
    assert spotpick.match([(0.5, 0.5, 1e-4)], [(0.5 + spotpick.SAN_KHOP, 0.5, 1e-4)], HW) == [0]
    assert spotpick.match([(0.5, 0.5, 1e-4)],
                          [(0.5 + spotpick.SAN_KHOP * 1.02, 0.5, 1e-4)], HW) == [-1]
    # 3) SÀN KHÔNG NUỐT HÀNG XÓM. Cặp ứng viên gần nhau nhất của chính ảnh ấy cách 0,004681
    #    (7,48 px ở khổ 1600; 37,9 px ở khổ 8192) — 3,1× sàn. Loại trừ ở tâm A ăn A và CHỈ A.
    CAP_GAN_NHAT = 0.004681
    assert spotpick.match([(0.5, 0.5, R_NHO), (0.5 + CAP_GAN_NHAT, 0.5, R_NHO)],
                          [(0.5, 0.5, R_NHO)], HW) == [0, -1]
    # 4) Sàn chỉ NÂNG cái nhỏ: đốm `large` (r tới 0,00721) vẫn dùng bán kính của nó, không bị
    #    sàn thu về 0,0015.
    assert spotpick.match([(0.5, 0.5, 0.00721)], [(0.5 + 0.006, 0.5, 0.0001)], HW) == [0]
    assert spotpick.SAN_KHOP < CAP_GAN_NHAT / 3.0, "sàn phải nhỏ hơn cặp ứng viên gần nhất ≥ 3×"
    assert spotpick.SAN_KHOP > TROI * 2.0, "sàn phải bỏ xa độ trôi đo được ≥ 2×"


def test_khoang_cach_theo_canh_dai_khong_meo_theo_ti_le_khung():
    # Khung dọc 2:3: lệch 0,009 theo x là 0,006 cạnh dài (trong r = 0,008), theo y là 0,009 (ngoài).
    hw = (1500, 1000)
    assert spotpick.match([(0.509, 0.5, 0.008)], [(0.5, 0.5, 0.008)], hw) == [0]
    assert spotpick.match([(0.5, 0.509, 0.008)], [(0.5, 0.5, 0.008)], hw) == [-1]


def test_doi_he_manh_cat_sang_khung():
    box = (slice(200, 900), slice(100, 700))
    x, y, r = spotpick.to_frame_norm({"x": 50.0, "y": 100.0, "r": 8.0}, box, (1600, 1000))
    assert (x, y, r) == pytest.approx((150 / 1000, 300 / 1600, 8 / 1600))


def test_trang_thai_theo_loai():
    p = BlemishParams(blemish_amount=50)
    assert spotpick.classify("acne", -1, p) == "remove"
    assert spotpick.classify("mole", -1, p) == "kept"          # remove_moles mặc định TẮT
    assert spotpick.classify("mole", 0, p) == "off"            # tắt tay thắng mọi thứ
    p2 = BlemishParams(blemish_amount=50, freckle_weight=0, remove_moles=True)
    assert spotpick.classify("freckle", -1, p2) == "kept"
    assert spotpick.classify("mole", -1, p2) == "remove"
    assert spotpick.classify("spot", -1, p2) == "remove"       # theo max(acne, freckle)


def test_vao_khoa_dem_khung():
    # Bấm tắt một đốm mà khoá đệm không đổi là khung xem đứng im — «thanh chết» kiểu mới.
    a = RetouchParams.from_dict({"blemish": {"blemish_amount": 60}})
    b = RetouchParams.from_dict({"blemish": {"blemish_amount": 60, "spots_off": [0.5, 0.4, 0.002]}})
    assert pipeline._portrait_key(a) != pipeline._portrait_key(b)


# ── TẦNG 2 — ẢNH THẬT ──────────────────────────────────────────────────────────────────────────

_PHIEN: dict = {}


def _phien():
    """Phiên 1600 của fixture + danh sách ứng viên — dựng MỘT lần cho cả file (~1,8 s lạnh)."""
    if not _PHIEN:
        s = pipeline.session_for(str(ANH), 1600)
        s.unpin()
        ds = spotpick.list_for_overlay(str(ANH), {"blemish": {"blemish_amount": 60}}, 1600)
        _PHIEN.update(s=s, ds=ds)
    return _PHIEN["s"], _PHIEN["ds"]


def _render(s, blemish: dict) -> np.ndarray:
    p = RetouchParams.from_dict({"blemish": blemish})
    out = pipeline.apply(s.bgr, p, s.t, draft=True, faces=s.faces, caches=s._caches_for(p),
                         detect_subject=False)
    return np.asarray(out, np.float32)


def _dia(hw, c, he_so: float, them_px: float = 0.0) -> np.ndarray:
    h, w = hw
    yy, xx = np.mgrid[0:h, 0:w]
    r = c["r"] * max(h, w) * he_so + them_px
    return (xx - c["x"] * w) ** 2 + (yy - c["y"] * h) ** 2 <= r * r


def _cap_gan_nhat(ds):
    """Cặp ứng viên 'remove' không-large gần nhau nhất (theo bội số bán kính lớn) — A bị tắt, B là hàng xóm."""
    w, h = ds["w"], ds["h"]
    L = max(w, h)
    c = [d for d in ds["spots"] if d["state"] == "remove" and not d["large"]]
    best = None
    for i in range(len(c)):
        for j in range(i + 1, len(c)):
            d = math.hypot((c[i]["x"] - c[j]["x"]) * w / L, (c[i]["y"] - c[j]["y"]) * h / L)
            k = d / max(c[i]["r"], c[j]["r"])
            if best is None or k < best[0]:
                best = (k, c[i], c[j])
    a, b = best[1], best[2]
    return (a, b) if a["r"] >= b["r"] else (b, a)


@can_anh
def test_tat_mot_dom_hang_xom_van_bi_xoa_va_doi_cuong_do():
    s, ds = _phien()
    hw = s.bgr.shape[:2]
    assert len(ds["spots"]) >= 20, "fixture tàn nhang phải cho đủ ứng viên để phép thử có nghĩa"
    a, b = _cap_gan_nhat(ds)
    off = [a["x"], a["y"], a["r"]]
    pad = float(s.t.inpaint_pad)

    goc = _render(s, {"blemish_amount": 0})
    het = _render(s, {"blemish_amount": 60})
    tat = _render(s, {"blemish_amount": 60, "spots_off": off})

    # Vùng RIÊNG của A: đĩa vá của A trừ đĩa vá (+2 px) của mọi ứng viên khác.
    rieng_a = _dia(hw, a, pad)
    for c in ds["spots"]:
        if c is not a:
            rieng_a &= ~_dia(hw, c, pad, 2.0)
    assert rieng_a.sum() >= 12

    d_het = np.abs(het - goc).max(axis=2)
    d_tat = np.abs(tat - goc).max(axis=2)
    # ĐỐI CHỨNG DƯƠNG: không tắt thì A BỊ sửa thật (nếu không, phép so dưới trống rỗng).
    assert d_het[rieng_a].max() > 2.0 / 255.0
    # A đã tắt ⇒ vùng riêng của nó TRÙNG BIT với ảnh không xoá đốm nào.
    assert d_tat[rieng_a].max() == 0.0
    # Hàng xóm B vẫn bị xoá. Đĩa vá của B có thể nằm LỌT trong vành mềm của A (đo 18/09: tâm hai
    # đốm cách 8,6 px, vành A 7,3 px) — A đã tắt nên mọi thay đổi trong đĩa B là của B.
    dia_b = _dia(hw, b, pad)
    assert d_tat[dia_b].max() > 1.0 / 255.0
    # Xa A (ngoài 3× đĩa vá của nó) thì bản «tắt A» TRÙNG BIT bản «xoá hết»: không đốm nào khác đổi số phận.
    xa = ~_dia(hw, a, pad * 3.0)
    assert np.array_equal(tat[xa], het[xa])

    # ĐỔI CƯỜNG ĐỘ + trọng số loại: lựa chọn vẫn có hiệu lực.
    manh = _render(s, {"blemish_amount": 95, "freckle_weight": 55, "acne_weight": 80,
                       "spots_off": off})
    assert np.abs(manh - goc).max(axis=2)[rieng_a].max() == 0.0
    assert np.abs(manh - goc).max(axis=2)[xa].max() > 2.0 / 255.0


@can_anh
def test_bo_do_cho_danh_sach_khac_thi_bam_theo_hinh_hoc():
    _s, ds = _phien()
    a, b = _cap_gan_nhat(ds)
    off = [a["x"], a["y"], a["r"]]
    # Khổ 3000: bộ dò cho danh sách KHÁC (đo 18/09: 46 ↔ 49 ứng viên) — chỉ số lệch, hình học thì không.
    lon = spotpick.list_for_overlay(
        str(ANH), {"blemish": {"blemish_amount": 60, "spots_off": off}}, 3000)
    assert lon["rev"] != ds["rev"]
    tat = [c for c in lon["spots"] if c["state"] == "off"]
    assert len(tat) == 1 and lon["orphans"] == []
    L = max(lon["w"], lon["h"])
    d = math.hypot((tat[0]["x"] - a["x"]) * lon["w"] / L, (tat[0]["y"] - a["y"]) * lon["h"] / L)
    assert d <= max(tat[0]["r"], a["r"])
    # Hàng xóm B (nếu khổ này còn dò ra nó) vẫn ở trạng thái «sẽ xoá».
    for c in lon["spots"]:
        db = math.hypot((c["x"] - b["x"]) * lon["w"] / L, (c["y"] - b["y"]) * lon["h"] / L)
        if db <= max(c["r"], b["r"]) and c is not tat[0]:
            assert c["state"] == "remove"


@can_anh
def test_le_dung_sai_khong_duoc_sat_khong_o_moi_ung_vien():
    """
    LỀ, chứ không chỉ «có khớp hay không» (18/09, sau lượt soi đối kháng).

    Phép thử cũ ngay trên chỉ hỏi MỘT đốm — đốm to nhất của cặp gần nhau nhất — nên nó xanh cả
    khi lề đã sát không ở những đốm KHÁC. Đo 18/09 (1600 ↔ 8192, 41 cặp ghép được): `d/max(r)`
    trung vị 0,483 nhưng 6 cặp trên 0,80 và cặp chật nhất 0,938 — tức `max(r)` một mình để lại
    6 % lề, trên một đại lượng (độ trôi tâm của bộ dò) mà không có gì giữ. Phép thử này quét
    MỌI ứng viên và đòi lề ≥ 2× — điều chỉ đứng được nhờ `SAN_KHOP`.

    3000 px (not 8192) because that session is already built for the test just above: no extra
    seconds. The full-size export is not covered here.
    """
    _s, ds = _phien()
    lon = spotpick.list_for_overlay(str(ANH), {"blemish": {"blemish_amount": 60}}, 3000)
    W, H = lon["w"], lon["h"]
    L = max(W, H)

    def d_chuan(a, b):
        return math.hypot((a["x"] - b["x"]) * W / L, (a["y"] - b["y"]) * H / L)

    chat = []
    do = 0
    for a in ds["spots"]:
        if a["state"] != "remove" or a["large"]:
            continue
        ban = min(lon["spots"], key=lambda c: d_chuan(a, c))
        d = d_chuan(a, ban)
        # Cùng một đốm vật lý hay không: xa hơn 3× bán kính là hai đốm khác nhau (khổ này dò ra
        # 49 ứng viên còn khổ kia 46 — vài đốm chỉ có ở một bên, đó là MỒ CÔI hợp lệ, không phải
        # lỗi lề). Chỉ những cặp thật mới có nghĩa ở đây.
        if d > 3.0 * max(a["r"], ban["r"]):
            continue
        do += 1
        le = max(a["r"], ban["r"], spotpick.SAN_KHOP)
        # 1) Còn bám: `match` thật (không phải công thức chép tay) phải ăn đúng ứng viên ấy.
        owner = spotpick.match([(c["x"], c["y"], c["r"]) for c in lon["spots"]],
                               [(a["x"], a["y"], a["r"])], (H, W))
        assert any(o == 0 for o in owner), f"loại trừ rơi mồ côi ở khổ 3000: {a}"
        # 2) VÀ còn lề: sát biên là quả bom hẹn giờ cho tấm ảnh sau.
        if d > le * 0.5:
            chat.append((round(d / le, 3), a["r"], ban["r"]))
    assert do >= 20, f"chỉ ghép được {do} cặp — phép thử này rỗng, xem lại fixture"
    assert not chat, f"{len(chat)}/{do} ứng viên có lề dưới 2×: {chat[:5]}"


@can_anh
def test_loai_tru_mo_coi_khong_doi_gi_va_duoc_bao():
    s, ds = _phien()
    # Một điểm trên nền (góc ảnh) — không ứng viên nào ở đó.
    mo_coi = [0.03, 0.03, 0.004]
    kq = spotpick.list_for_overlay(
        str(ANH), {"blemish": {"blemish_amount": 60, "spots_off": mo_coi}}, 1600)
    assert kq["orphans"] == mo_coi
    assert all(c["state"] != "off" for c in kq["spots"])
    het = _render(s, {"blemish_amount": 60})
    voi = _render(s, {"blemish_amount": 60, "spots_off": mo_coi})
    assert np.array_equal(het, voi)


@can_anh
def test_amount_0_khong_doc_spots_off():
    s, _ds = _phien()
    a = _render(s, {"blemish_amount": 0})
    b = _render(s, {"blemish_amount": 0, "spots_off": [0.5, 0.4, 0.01]})
    assert np.array_equal(a, b)


@can_anh
@pytest.mark.skipif(not (ROOT / "engine" / "models" / "lama_fp32.onnx").is_file(),
                    reason="chưa có trọng số LaMa")
def test_tram_va_cum_truoc_mau_ton_trong_dom_tat():
    """
    R07 (24/09) — đốm `large` Boss đã tắt KHÔNG được trạm LaMa trước màu vá lại.

    Mọi phép thử trên render NHÁP (`draft=True`), mà nháp không vào trạm vá cụm lớn trước màu
    (công thức ≥ 2). Đường XUẤT (`_render_full`, `quality="exact"`, không nháp) thì vào — và trạm ấy
    nhận danh sách ứng viên CHƯA lọc `spots_off`. Đo 24/09 trên chính fixture này, xuất khổ gốc
    8192: đốm large r 11,5 px (ở khổ 1600) khớp loại trừ ở mọi khổ (0 mồ côi), khung xem vẫn giữ
    nó, còn file xuất vá nó (lõi đổi tới 58,7/255, trùng bit bản «xoá hết»). Phép thử chạy cùng
    đường `apply` không-nháp ở khổ 1600 — cùng cửa trạm, không phải render 8192 ~55 s.
    """
    from retouch.params import PIPELINE_VERSION_CURRENT

    s, ds = _phien()
    hw = s.bgr.shape[:2]
    lon = [c for c in ds["spots"] if c["large"] and c["state"] == "remove"]
    assert lon, "fixture phải có ứng viên large — không thì phép thử rỗng"
    a = max(lon, key=lambda c: c["r"])

    def xuat(bl: dict) -> np.ndarray:
        p = RetouchParams.from_dict({"pipeline_version": PIPELINE_VERSION_CURRENT, "blemish": bl})
        assert pipeline.la_thu_tu_moi(p)
        out = pipeline.apply(s.bgr, p, s.t, quality="exact", draft=False, faces=s.faces,
                             caches=s._caches_for(p), detect_subject=False)
        return np.asarray(out, np.float32)

    goc = xuat({"blemish_amount": 0})
    het = xuat({"blemish_amount": 60})
    tat = xuat({"blemish_amount": 60, "spots_off": [a["x"], a["y"], a["r"]]})
    loi = _dia(hw, a, 1.0)
    # ĐỐI CHỨNG DƯƠNG: không tắt thì lõi đốm bị vá thật.
    assert np.abs(het - goc).max(axis=2)[loi].max() > 8.0 / 255.0
    # Đã tắt ⇒ lõi đốm như ảnh không xoá đốm nào — dưới MỘT mã 16-bit (đo 24/09: trước sửa 0,125 =
    # 32/255; sau sửa 7,5e-9, sai số float của `core.blend` trọng số 0 ở vành đốm hàng xóm).
    assert np.abs(tat - goc).max(axis=2)[loi].max() < 1.0 / 65535.0


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
