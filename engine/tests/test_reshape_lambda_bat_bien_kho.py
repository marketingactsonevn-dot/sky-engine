"""
λ CHỐT KHÔNG PHỤ THUỘC KHỔ — hàng rào tô-pô phải trả CÙNG một quyết định ở preview và export.

=================================================================================================
VÌ SAO CÓ FILE NÀY (bug 27/08/2026 — ảnh smoke test 60,2 MP của Đại ca)
=================================================================================================
`topology_guard` quyết λ trên lưới chuẩn `GUARD_PX` (đúng), nhưng bản trước còn KIỂM LẠI bằng
`protect.quad_flips` ở KHỔ THẬT rồi `continue` hạ λ khi count > 0. Số «ô tự cắt» đếm trên lưới
pixel PHỤ THUỘC ĐỘ PHÂN GIẢI: cùng MỘT trường head_pitch −100 (5,72 %IPD) đếm được 12 ô @1600
nhưng 143 ô @4224×6336, nên preview chốt λ=0.60 còn export chốt λ=0.15 — người dùng duyệt một
ảnh, nhận một ảnh khác (breaks §A-2 of `docs/BAY-RETOUCH.md`). Ngòi nổ là vùng che khuất
CÓ CHỦ ĐÍCH của mesh head-pose: tự cắt dưới thang lưới chuẩn ở MỌI λ, càng nhiều MP đếm càng
nhiều ô, guard co mãi không sạch.

Vì sao các gate cũ mù với lỗi này: phép «preview ↔ export» của `test_reshape_regression.py`
chạy 1024→1024 (cùng khổ ⇒ cùng λ), còn gate «bất biến độ phân giải» (hồi ấy ở `check.py` gốc,
nay `test_reshape_all.py::test_reshape_resolution_invariant`) chỉ đo các slider MLS đi nhánh
λ=1.0, không đo nhóm head-pose.

=================================================================================================
PHÉP KIỂM
=================================================================================================
Cùng một ảnh + head_pitch −100, dựng trường sản xuất thật ở cạnh dài 1600 và 6336 rồi qua
`finalize_displacement`:
  1. `topology_method` hai khổ phải TRÙNG NHAU;
  2. `reshape_clamp_factor` hai khổ lệch nhau tối đa MỘT bậc thang λ (0.05);
  3. biên độ %IPD SAU guard: tỉ lệ khổ lớn / khổ nhỏ trong [0.95, 1.05];
  4. CHỐNG-RÁCH KHÔNG ĐƯỢC MỞ: map giao ra ở TỪNG khổ phải 0 pixel gấp / 0 ô tự cắt và
     không blocked — sửa bất biến khổ bằng cách vô hiệu guard là đổi lỗi nhỏ lấy lỗi to.

Chạy:
    engine/.venv/bin/python engine/tests/test_reshape_lambda_bat_bien_kho.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from retouch import masks, pipeline, protect, reshape  # noqa: E402
from retouch.params import ReshapeParams               # noqa: E402

STUDIO = ROOT.parent / "Demo" / "Ảnh Raw demo"
#: Ảnh studio sống trong repo (cùng nguồn với test_reshape_regression) — lấy tấm đầu tiên có
#: mặt; danh sách để test không chết vì một file bị đổi tên.
CANDIDATES = ("BCPP_09072026_L1_12.JPG", "BCPP_03062026_L3_8.JPG",
              "BCPP_16062026_L1_11.JPG", "demo_train_1.JPG")
#: 1600 = khổ preview thật của app; 6336 = đúng cạnh dài ảnh smoke test 60,2 MP nơi bug nổ.
SIZES = (1600, 6336)
#: Một bậc của LAMBDA_LADDER — mức lệch λ tối đa được phép giữa hai khổ.
STEP = 0.05


def _do_mot_kho(src: Path, size: int, t) -> dict:
    full = cv2.imread(str(src))
    if full is None:
        raise FileNotFoundError(str(src))
    h0, w0 = full.shape[:2]
    s = size / max(h0, w0)
    # INTER_AREA khi thu, LINEAR khi phóng — 6336 có thể LỚN hơn ảnh gốc, và phép kiểm chỉ cần
    # trường dịch chuyển dựng từ landmark ở đúng khổ đó, không cần thêm chi tiết ảnh.
    interp = cv2.INTER_AREA if s < 1.0 else cv2.INTER_LINEAR
    img = cv2.resize(full, (round(w0 * s), round(h0 * s)), interpolation=interp)
    img_f = img.astype(np.float32) / 255.0
    f = pipeline.faces_at(src, max(img.shape[:2]), t)[0]
    mc = masks.MaskCache(img_f, f, t)
    p = reshape.normalize_params(ReshapeParams(head_pitch=-100.0))
    hh, ww = img_f.shape[:2]
    mx, my, _gd = reshape._grouped_protected_displacement((hh, ww), f, p, t, mc, gpu=False)
    gx, gy, meta = reshape.finalize_displacement(mx, my, f, p)
    dx = gx - np.arange(ww, dtype=np.float32)[None, :]
    dy = gy - np.arange(hh, dtype=np.float32)[:, None]
    amp_ipd = float(np.hypot(dx, dy).max()) / max(float(f.ipd), 1e-6)
    det = protect.jacobian_det(gx.astype(np.float32), gy.astype(np.float32))
    return {
        "size": size,
        "method": str(meta.get("topology_method")),
        "clamp": float(meta.get("reshape_clamp_factor", 1.0)),
        "amp_ipd": amp_ipd,
        "blocked": bool(meta.get("blocked", False)),
        "fold": int((det <= 0).sum()),
        "quad": int(protect.quad_flips(gx.astype(np.float32),
                                       gy.astype(np.float32))["count"]),
    }


def main() -> int:
    src = next((STUDIO / n for n in CANDIDATES if (STUDIO / n).exists()), None)
    if src is None:
        print(f"THIẾU ẢNH STUDIO trong {STUDIO} — chưa đo được gì (đây KHÔNG phải ĐẠT).")
        return 2

    t = pipeline._tuning()
    rows = []
    for size in SIZES:
        r = _do_mot_kho(src, size, t)
        rows.append(r)
        print(f"  khổ {r['size']:>4}: method={r['method']:<26} λ={r['clamp']:.3f} "
              f"biên độ {r['amp_ipd'] * 100:.2f}%IPD · fold {r['fold']} · quad {r['quad']}"
              f"{' · BLOCKED' if r['blocked'] else ''}")

    a, b = rows
    fails: list[str] = []
    if a["method"] != b["method"]:
        fails.append(f"method lệch khổ: {a['method']} @{a['size']} vs {b['method']} @{b['size']}")
    if abs(a["clamp"] - b["clamp"]) > STEP + 1e-6:
        fails.append(f"λ lệch quá một bậc thang: {a['clamp']:.3f} vs {b['clamp']:.3f} "
                     f"(cho phép ±{STEP})")
    lo, hi = sorted((a["amp_ipd"], b["amp_ipd"]))
    if lo <= 0 or not (0.95 <= hi / max(lo, 1e-9) <= 1.0 / 0.95):
        ratio = hi / max(lo, 1e-9)
        fails.append(f"biên độ sau guard lệch khổ: {a['amp_ipd'] * 100:.2f}%IPD vs "
                     f"{b['amp_ipd'] * 100:.2f}%IPD (tỉ lệ {ratio:.3f}, cho phép [0.95, 1.053])")
    for r in rows:
        if r["fold"] or r["quad"] or r["blocked"]:
            fails.append(f"chống-rách hở ở khổ {r['size']}: fold {r['fold']} · quad {r['quad']}"
                         f"{' · blocked' if r['blocked'] else ''} — map giao ra phải sạch")

    print("=" * 72)
    if fails:
        for m in fails:
            print(f"  HỎNG {m}")
        print("HỎNG — λ chốt (hoặc chống-rách) đang phụ thuộc độ phân giải render")
        return 1
    print("ĐẠT — cùng một trường, hai khổ 1600/6336 ra cùng quyết định tô-pô, map sạch cả hai")
    return 0


def test_lambda_bat_bien_kho():
    """Cổng cho pytest — `main` trả 0 mới là đạt; 2 (thiếu ảnh) cũng phải đỏ ở máy dev."""
    assert main() == 0


if __name__ == "__main__":
    raise SystemExit(main())


# The original gate covers a pitch already taking flow at both sizes. These three
# recorded RS-04 failures took identity in preview but flow in export.
import pytest

@pytest.mark.parametrize('name,kwargs',[
    ('demo_train_36.JPG', {'head_yaw':100}),
    ('demo_train_11.jpg.jpg', {'head_roll':100}),
    ('demo_train_18.JPG', {'head_yaw':100}),
])
def test_recorded_headpose_branch_is_stable_at_three_sizes(name,kwargs):
    from retouch import core,landmarks,tuning
    src=STUDIO/name
    assert src.exists()
    raw=core.imread(str(src));h0,w0=raw.shape[:2];scale=3000/max(h0,w0)
    image=cv2.resize(raw,(round(w0*scale),round(h0*scale)),interpolation=cv2.INTER_AREA)
    h,w=image.shape[:2];t=tuning.EngineTuning()
    face=landmarks.detect(image,int(t.oval_points))[0]
    p=ReshapeParams(**kwargs);rows=[];old_methods=[]
    for edge in (900,1600,3000):
        k=edge/3000;f=face.scaled(k)
        hh,ww=round(h*k),round(w*k)
        small=cv2.resize(image,(ww,hh),interpolation=cv2.INTER_AREA)
        mc=masks.MaskCache(small,f,t)
        mx,my,_=reshape._grouped_protected_displacement((hh,ww),f,p,t,mc)
        # Positive control: the old native-count decision reproduces the reported mismatch.
        _,_,old=reshape.topology_guard(mx,my,float(f.ipd))
        old_methods.append(old['topology_method'])
        gx,gy,meta=reshape.finalize_displacement(mx,my,f,p,headpose_canonical=True)
        assert meta['topology_policy']=='headpose_canonical_flow'
        assert protect.dem_topo(gx,gy)==(0,0)
        assert not meta['blocked']
        assert .99<=meta['reshape_clamp_factor']<=1.01
        dx=gx-np.arange(ww,dtype=np.float32)[None]
        dy=gy-np.arange(hh,dtype=np.float32)[:,None]
        rows.append((meta['topology_method'],float(np.hypot(dx,dy).max()/f.ipd)))
    assert len(set(old_methods))>1
    assert len({r[0] for r in rows})==1
    amps=[r[1] for r in rows]
    assert min(amps)>0 and max(amps)/min(amps)<1.01


def test_recipe_six_is_explicit_pixel_change_and_memo_isolated():
    """A saved v1–v5 recipe must not silently take the new head-pose route."""
    from dataclasses import replace
    from retouch import core, landmarks, tuning
    from retouch.params import RetouchParams, PIPELINE_VERSION_HEADPOSE_CANONICAL
    src = STUDIO / 'demo_train_36.JPG'
    raw = core.imread(str(src))
    k = 1600 / max(raw.shape[:2])
    image = core.to_float(cv2.resize(raw, (round(raw.shape[1]*k), round(raw.shape[0]*k)),
                                    interpolation=cv2.INTER_AREA))
    t = tuning.EngineTuning()
    face = landmarks.detect(image, int(t.oval_points))[0]
    mc = masks.MaskCache(image, face, t)
    p = ReshapeParams(head_yaw=100)
    # Low-level default remains the old native-count policy, independently of recipe dispatch.
    old = reshape.warp(image, face, p, t, mc)
    new_warp = reshape.warp(image, face, p, t, mc, headpose_canonical=True)
    assert np.max(np.abs(new_warp-old)) > .001
    assert np.array_equal(old, reshape.warp(image, face, p, t, mc))
    legacy_pipeline = None
    upgraded = None
    for version in (1, 2, 3, 4, 5, PIPELINE_VERSION_HEADPOSE_CANONICAL, 5, 1):
        params = RetouchParams(reshape=p, pipeline_version=version)
        actual = pipeline.apply(image, params, t, quality='exact', faces=[face], reshape_caches=[mc])
        if legacy_pipeline is None:
            legacy_pipeline = actual
        if version < PIPELINE_VERSION_HEADPOSE_CANONICAL:
            assert np.array_equal(actual, legacy_pipeline), f'Legacy recipe {version} changed pixels'
        else:
            upgraded = actual
            assert np.max(np.abs(actual-legacy_pipeline)) > .001, 'Positive control did not change'
            fast = pipeline.apply(image, params, t, quality='fast', faces=[face], reshape_caches=[mc])
            assert np.array_equal(actual, fast)
    assert upgraded is not None
    # Policy does not change non-head-pose edits, or fragment those cached fields.
    p = ReshapeParams(brow_length_l=65, eye_symmetry=30)
    a = RetouchParams(reshape=p, pipeline_version=5)
    old = pipeline.apply(image, a, t, quality='exact', faces=[face], reshape_caches=[mc])
    new = pipeline.apply(image, replace(a, pipeline_version=PIPELINE_VERSION_HEADPOSE_CANONICAL),
                         t, quality='exact', faces=[face], reshape_caches=[mc])
    assert np.array_equal(old, new)
