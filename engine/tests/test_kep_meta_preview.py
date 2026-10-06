"""TAY-A18 — the path warp → `reshape.LAST_GUARD` → `/preview` meta, with exactly the keys the app reads (`app/src/lib/kepBopMat.ts`).

`test_reshape_safe_limits.py` calls `normalize_params` directly; before this file no test pinned the path
warp → LAST_GUARD → meta /preview through `render_preview`. Here:
  · one slider out of range ⇒ `reshape_normalized_values[name]` has `requested`/`effective`;
  · control: every slider in range ⇒ that key is ABSENT, while the three geometry-clamp keys the app reads are present;
  · a CACHE HIT (same params again) still carries every key — otherwise the app's clamp line would wrongly switch off
    on a repeated frame;
  · the Head Pose safety gate lowering the angle ⇒ `reshape_groups[name=headpose].gate_scale` reaches the meta (the app
    reads it, because `clamp_reason`/`reshape_clamp_factor` do NOT carry this gate); control: the real gate on the demo
    photo is ×1.00.
Needs the face model + one demo photo (standard folder `Demo/Ảnh Raw demo`).
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from retouch import pipeline  # noqa: E402

ANH = ROOT.parent / "Demo" / "Ảnh Raw demo" / "BCPP_03062026_L3_8.JPG"


def _meta(reshape: dict) -> dict:
    _, m = pipeline.render_preview(str(ANH), {"reshape": reshape}, max_size=900)
    assert m.get("faces") == 1, m.get("faces")
    return m


def test_kep_dai_len_meta_va_giu_qua_lan_trung_dem() -> None:
    assert ANH.exists(), ANH
    m = _meta({"face_l": 150})
    v = m["reshape_normalized_values"]["face_l"]
    assert (v["requested"], v["effective"]) == (150.0, 100.0), v
    lai = _meta({"face_l": 150})
    assert lai.get("cacheHit") is True, lai.get("cacheHit")
    assert lai["reshape_normalized_values"]["face_l"]["effective"] == 100.0


def test_doi_chung_trong_dai_khong_co_khoa_kep_dai() -> None:
    m = _meta({"face_l": 60})
    assert "reshape_normalized_values" not in m
    for khoa in ("clamp_reason", "reshape_clamp_factor", "blocked"):
        assert khoa in m, khoa


def test_anh_nhieu_mat_bao_mat_bi_kep_nang_nhat(monkeypatch) -> None:
    """Rà soát vòng 1 sau 3.4: `warp` ghi bộ ba kẹp MỖI mặt, mặt chạy sau đè mặt trước. Ảnh hai mặt mà CHỈ mặt đầu
    (mặt chính — landmark xếp lớn trước) bị kẹp ⇒ khung vẫn phải báo kẹp; đảo thứ tự ⇒ cũng vậy."""
    from retouch import reshape
    from retouch.params import RetouchParams

    s = pipeline.session_for(str(ANH), 640)
    s.unpin()
    f = s.faces[0]
    kep = {"reshape_clamp_factor": 0.6, "blocked": False, "clamp_reason": "giữ 60%"}
    sach = {"reshape_clamp_factor": 1.0, "blocked": False, "clamp_reason": ""}
    for thu_tu in ((kep, sach), (sach, kep)):
        con = iter(thu_tu)

        def gia(bgr, face, *a, **k):
            reshape.LAST_GUARD.update(next(con))
            return bgr
        monkeypatch.setattr(reshape, "warp", gia)
        pipeline.apply(pipeline.to_float(s.bgr), RetouchParams.from_dict({"reshape": {"face_l": 60}}),
                       faces=[f, f], reshape_caches=[None, None])
        assert {k: reshape.LAST_GUARD.get(k) for k in kep} == kep, (thu_tu, dict(reshape.LAST_GUARD))


def test_anh_nhieu_mat_khoa_theo_mat_cua_mat_nang_nhat(monkeypatch) -> None:
    """Làn RP 26/09 (R4): mọi khoá THEO MẶT (không riêng bộ ba) là của mặt kẹp hình học nặng nhất; `reshape_groups`
    (chở cổng Head Pose) của mặt bị cổng hạ nhiều nhất; khoá chỉ mặt đầu ghi (nét Liquify) giữ nguyên. Hai thứ tự mặt.
    Đối chứng dương: bản cũ «mặt sau đè» đỏ ở cả hai thứ tự (thứ tự 1: `topology_method` của mặt Head Pose; thứ tự 2:
    `reshape_groups` của mặt kẹp hình học — dòng Head Pose biến mất)."""
    from retouch import reshape
    from retouch.params import RetouchParams

    s = pipeline.session_for(str(ANH), 640)
    s.unpin()
    f = s.faces[0]
    kep = {"reshape_clamp_factor": 0.6, "blocked": False, "clamp_reason": "giữ 60%", "topology_method": "A",
           "vien_lop6": "vA", "reshape_groups": [{"name": "jaw", "points": 9}]}
    dau = {"reshape_clamp_factor": 1.0, "blocked": False, "clamp_reason": "", "topology_method": "B",
           "reshape_groups": [{"name": "headpose", "gate_scale": 0.4}]}
    for thu_tu in ((kep, dau), (dau, kep)):
        con = iter(thu_tu)

        def gia(bgr, face, rp, t, mc, lq=None, **k):
            reshape.LAST_GUARD.update(next(con))
            if lq is not None:
                reshape.LAST_GUARD["liquify_strokes"] = 0
            return bgr
        monkeypatch.setattr(reshape, "warp", gia)
        pipeline.apply(pipeline.to_float(s.bgr), RetouchParams.from_dict({"reshape": {"face_l": 60}}),
                       faces=[f, f], reshape_caches=[None, None])
        g = dict(reshape.LAST_GUARD)
        assert {k: g.get(k) for k in ("reshape_clamp_factor", "blocked", "clamp_reason", "topology_method",
                                      "vien_lop6")} == {k: kep[k] for k in ("reshape_clamp_factor", "blocked",
                                                                            "clamp_reason", "topology_method",
                                                                            "vien_lop6")}, (thu_tu, g)
        assert _cong_dau(g) == [0.4], (thu_tu, g.get("reshape_groups"))
        assert g.get("liquify_strokes") == 0, g


def test_anh_hai_mat_that_cong_head_pose_cua_mat_bi_ha() -> None:
    """R4 trên ảnh HAI MẶT thật (ảnh demo + bản lật, warp thật): cổng Head Pose hạ góc ở ĐÚNG một mặt (lượt gọi thứ nhất
    rồi thứ hai) ⇒ meta khung báo 0,6 cả hai lần. Bản cũ báo mặt chạy cuối ⇒ lượt «mặt đầu bị hạ» ra [1.0] (đỏ)."""
    import cv2
    import numpy as np

    from retouch import headpose, landmarks, masks, reshape
    from retouch.params import RetouchParams

    s = pipeline.session_for(str(ANH), 640)
    s.unpin()
    hai = pipeline.to_float(np.hstack([s.bgr, cv2.flip(s.bgr, 1)]))
    mat = landmarks.detect(hai, oval_points=s.t.oval_points)
    assert len(mat) == 2, f"fixture hai mặt chỉ thấy {len(mat)} mặt — ca này KHÔNG được coi là đạt"
    goc = headpose.pose_gate
    for bi_ha in (0, 1):
        dem = [0]

        def cong(*a, **k):
            sc, rep = goc(*a, **k)
            dem[0] += 1
            return (0.6, dict(rep, scale=0.6)) if dem[0] - 1 == bi_ha else (sc, rep)
        headpose.pose_gate = cong
        try:
            reshape.LAST_GUARD.clear()
            # Góc KHÁC mỗi lượt: ô nhớ trường Head Pose (`reshape._HEAD_RASTER_MEMO`) khoá theo mặt + góc, trúng ô thì
            # cổng không được gọi lại.
            pipeline.apply(hai, RetouchParams.from_dict({"reshape": {"head_yaw": 40 + bi_ha}}), s.t, faces=list(mat),
                           reshape_caches=[masks.MaskCache(hai, m, s.t) for m in mat])
        finally:
            headpose.pose_gate = goc
        assert dem[0] == 2, dem
        assert _cong_dau(dict(reshape.LAST_GUARD)) == [0.6], (bi_ha, reshape.LAST_GUARD.get("reshape_groups"))


def test_meta_kep_khong_nhan_warp_cua_luong_khac(monkeypatch) -> None:
    """Rà soát vòng 1 sau 3.4: `LAST_GUARD` là sổ THEO LUỒNG. Một luồng khác warp (công thức ngoài dải ⇒ ghi
    `reshape_normalized_values`) CHEN giữa warp và `GeomCache.put` của khung này — meta khung này và lượt TRÚNG ĐỆM
    phát lại sau đó không được mang kẹp của công thức kia (dòng «Yêu cầu 150 · áp dụng 100» dưới công thức 60)."""
    import threading

    from retouch import masks, reshape
    from retouch.params import RetouchParams

    pipeline.drop_sessions()
    s = pipeline.session_for(str(ANH), 900)
    s.unpin()
    anh, f = pipeline.to_float(s.bgr), s.faces[0]
    ngoai = RetouchParams.from_dict({"reshape": {"face_l": 150}}).reshape
    xen, that = [], pipeline.GeomCache.put

    def put_xen(self, *a, **k):
        if not xen:
            th = threading.Thread(target=lambda: reshape.warp(anh, f, ngoai, s.t, masks.MaskCache(anh, f, s.t)))
            th.start()
            th.join()
            xen.append(True)
        return that(self, *a, **k)
    monkeypatch.setattr(pipeline.GeomCache, "put", put_xen)
    m = _meta({"face_l": 60})
    assert xen == [True], "đối chứng dương: luồng kia phải chen đúng lúc put"
    assert "reshape_normalized_values" not in m, m.get("reshape_normalized_values")
    lai = _meta({"face_l": 60})
    assert lai.get("geomHit") is True, lai.get("geomHit")
    assert "reshape_normalized_values" not in lai, lai.get("reshape_normalized_values")


def _cong_dau(m: dict) -> list:
    return [r.get("gate_scale") for r in m.get("reshape_groups", []) if r.get("name") == "headpose"]


def test_cong_head_pose_len_meta() -> None:
    from retouch import headpose

    that = _meta({"head_yaw": 60})
    assert _cong_dau(that) == [1.0], _cong_dau(that)          # đối chứng: ảnh demo, cổng không hạ
    goc = headpose.pose_gate

    def cong_gia(*a, **k):
        _, rep = goc(*a, **k)
        return 0.6, dict(rep, scale=0.6)

    headpose.pose_gate = cong_gia
    try:
        m = _meta({"head_yaw": 61})
        lai = _meta({"head_yaw": 61})
    finally:
        headpose.pose_gate = goc
    assert _cong_dau(m) == [0.6], _cong_dau(m)
    assert not m.get("clamp_reason") and m.get("reshape_clamp_factor") == 1.0, "cổng Head Pose không khai ở kẹp hình học"
    assert lai.get("cacheHit") is True and _cong_dau(lai) == [0.6], (lai.get("cacheHit"), _cong_dau(lai))


if __name__ == "__main__":
    test_kep_dai_len_meta_va_giu_qua_lan_trung_dem()
    test_doi_chung_trong_dai_khong_co_khoa_kep_dai()
    test_cong_head_pose_len_meta()
    print("test_kep_meta_preview: OK")
