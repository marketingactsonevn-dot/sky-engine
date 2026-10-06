#!/usr/bin/env python3
"""
FACE SIZE PHÓNG PHẢI GIAO ĐỦ BIÊN ĐỘ Ở VIỀN NGOÀI — ghim phép sửa RS-01a (18/09/2026).

WHY THIS FILE EXISTS. The "+100 shortfall at the outer rim" was recorded only as one aggregate
number (contour p95 0.018 / max 0.020 IPD) — a number that names no cause and
does not turn red when the cause returns. The measured cause: `protect.keep_for` builds all its
layers on SOURCE geometry (source oval, source `seg_bg`) but is multiplied into an INVERSE map
indexed by TARGET pixels — so when ENLARGING, the new rim sits ~a·R ≈ 0.09 IPD OUTSIDE the source
oval, exactly where the mask has started to fall off, and the enlargement is clipped. When SHRINKING
the new rim sits INSIDE the source oval, where the mask is 1 — so the fault exists for ONE sign
only. Full account in `reshape._pullback_keep`.

THƯỚC: tại 36 điểm viền, đặt câu hỏi ở ĐÚNG chỗ phải hỏi — vị trí ĐÍCH lý tưởng
`y = c + (1+a)(S − c)` — rồi so quãng dời trường giao được với quãng dời lý tưởng `|a|·|S − c|`.
Không đo ở toạ độ nguồn: ở đó cả hai đường đều đẹp, và đó chính là lý do lỗi sống sót lâu vậy.

═══════════════════════════════════════════════════════════════════════════════════════════════
FILE NÀY PHẢI ĐO CẢ CÁI GIÁ, KHÔNG CHỈ CÁI LỢI — SỬA 18/09 SAU LƯỢT RÀ SOÁT ĐỐI KHÁNG
═══════════════════════════════════════════════════════════════════════════════════════════════
Bản đầu của file này chỉ chấm biên độ giao ở viền, và ba phép thử «bóng ma / hàng rào» được dẫn
ra làm chứng cho phần còn lại. Ba phép thử ấy KHÔNG chạm tới phép sửa, theo CẤU TRÚC:
`_pullback_keep` trả `keep` nguyên vẹn khi `a <= 1e-9`, mà `test_vien_lop6_bong_ma` chạy
face_size = −100, `test_vien_lop6_nguong` chạy `preset_for("female")` (đo 18/09: mọi
`SUBJECT_PRESETS[*]["reshape"]` đều RỖNG ⇒ face_size = 0) và `test_reshape_lambda_bat_bien_kho`
chỉ kéo head_pitch. Cả ba trùng bit với cây gốc dù có phép sửa hay không — chúng chứng minh
KHÔNG GÌ về dấu phóng. Nên cái giá phải được đo Ở ĐÂY, bằng chính thước của corpus
(`bench/corpus/metrics.measure_slider`), và bị ghim lại để nó không âm thầm lớn lên.

═══════════════════════════════════════════════════════════════════════════════════════════════
HAI ẢNH, VÀ VÌ SAO KHÔNG PHẢI MỘT
═══════════════════════════════════════════════════════════════════════════════════════════════
A single pinned photo, scored on both median and lower quartile, would be the photo where p25
improves MOST (0.826 → 0.936) — the p25 row would certify the BEST case. On `BCPP_09072026_L1_12`
p25 GOES DOWN: 0.696 → 0.634 at 1600 px and 0.626 → 0.615 at 3000 px. Plainly: the fix raises the
MEDIAN on all 7 measured faces but LOWERS the lower quartile on one photo. So here:
    · the median is scored on BOTH photos (photo A is the worst median case, photo B the worst p25);
    · p25 is scored on photo B — at the BAD value it really reaches — so that dip cannot deepen;
    · p25 of photo A is no longer a gate: a row that can only fail on the best case guards nothing.

"7 faces", not 8: the four `BCPP_*` photos of `load_studio` are BYTE-IDENTICAL COPIES of four
demo_train photos (md5 over the 54 files in Demo/Ảnh Raw demo: 50 distinct hashes, exactly four
pairs — BCPP_03062026_L3_8 = demo_train_7 · BCPP_09072026_L1_12 = demo_train_12 ·
BCPP_16062026_L1_11 = demo_train_22 · BCPP_24062026_L1 - 22 = demo_train_41). An old A/B table
listed `demo_train_7` as a separate "hand/held object" case and copied all 16 digits of
BCPP_03062026_L3_8 — the hand/held-object case had never been measured. Re-measured with
`demo_train_49` (hand raised near the face): bg_peak 6.793 → 7.637 · hair_peak 5.992 → 6.681, same
direction and size as the other six photos, no separate failure mode.

ĐỎ TRÊN HÀNH VI CŨ (đo 18/09, khổ 1600, `FACE_SCALE_KEEP_PULLBACK` tắt → bật):
    BCPP_03062026_L3_8    med 0,917 → 0,966     BCPP_09072026_L1_12   med 0,927 → 0,956
    BCPP_16062026_L1_11   med 0,963 → 0,987     BCPP_24062026_L1 - 22 med 0,954 → 0,982
    demo_train_36         med 0,947 → 0,973     demo_train_11         med 0,958 → 0,983
    ffhq_41004 (2 mặt)    med 0,942/0,948 → 0,979/0,976
Cổng 0,95 nằm GIỮA hai cụm trên cả hai ảnh ghim ⇒ file này ĐỎ trên mã trước 18/09 và XANH sau.

BA BẤT BIẾN NỮA, vì một phép sửa đổi pixel phải nói rõ nó KHÔNG đổi chỗ nào:
    · `face_size` ÂM phải TRÙNG BIT — phép sửa cố ý chỉ chạy ở dấu phóng (xem `_pullback_keep`);
    · `face_size` = 0 phải TRÙNG BIT kể cả khi thanh khác đang kéo;
    · không sinh thêm nếp gấp (`det ≤ 0` trong vùng có dịch chuyển).

Chạy:  engine/.venv/bin/python engine/tests/test_face_size_keep_pullback.py    (~2 phút, 2 ảnh)
       hoặc `pytest engine/tests/test_face_size_keep_pullback.py`
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "bench" / "corpus"))

from retouch import anatomy, core, landmarks, masks, protect, reshape, tuning   # noqa: E402
from retouch.params import PIPELINE_VERSION_NEP_TRUOC_MAU, ReshapeParams        # noqa: E402

STUDIO = ROOT.parent / "Demo" / "Ảnh Raw demo"
#: ẢNH A — ca TRUNG VỊ tệ nhất trong bảy khuôn mặt đã đo (med 0,917). Cũng là ảnh đối chứng
#: chuẩn của cả kho (≈10 phép thử khác dùng nó), nên nó cũng mang hai hàng «trùng bit».
ANH_A = "BCPP_03062026_L3_8.JPG"
#: ẢNH B — ca TỨ PHÂN VỊ DƯỚI tệ nhất, và là ảnh DUY NHẤT trong bảy ảnh mà phép sửa làm p25
#: XẤU ĐI. Ghim ở đây để chỗ lún đó không lún thêm (xem khối «HAI ẢNH» ở đầu file).
ANH_B = "BCPP_09072026_L1_12.JPG"
WORK = 1600

#: Cổng của phép giao biên độ ở viền khi PHÓNG. 0,95 chứ không 0,99: `keep` vẫn còn (và PHẢI còn)
#: các lớp ngữ nghĩa thật — tóc xoã, vật cầm — nên vài điểm viền bị ghì là ĐÚNG. Con số này chặn
#: đúng cái thiếu hụt CÓ HỆ THỐNG 5–8 % đã đo, không đòi một trường hoàn hảo.
CONG_VIEN_MED = 0.95

#: Sàn của tứ phân vị dưới TRÊN ẢNH B. 0,62 là GIÁ TRỊ XẤU đo được sau phép sửa (0,6337 @1600,
#: 0,6154 @3000) trừ đi một biên nhỏ. Cổng này KHÔNG chứng nhận chất lượng — nó ghim một chỗ
#: THỤT LÙI đã biết để nó không thụt thêm. Nợ này ghi thẳng trong báo cáo, không giấu sau trung
#: vị. Ai chữa được p25 ở đây thì nâng cổng lên kèm số đo mới.
CONG_VIEN_P25_ANH_B = 0.62

#: ═══ THE COST OF THE FIX, MEASURED WITH THE CORPUS RULER (`metrics.measure_slider`, 1024 px) ═══
#: The mask now measures distance to the NEW rim, which sits ~0.09 IPD outside the old one, so the
#: protection band moves out by that much and the peak displacement on BACKGROUND/HAIR grows with
#: it. 8 faces at +100:
#:      bg_peak_ipd    6.793…8.177 → 7.637…8.945   (+9.4…+13.2 %)
#:      hair_peak_ipd  5.992…8.749 → 6.681…9.611   (+9.9…+16.4 %)
#:      amp_ipd_pct    9.671…12.598 → 10.052…12.993 (+1.4…+5.6 %)   ← what the fix buys
#: At −100 all three columns change by EXACTLY 0.000 % on all 8 faces — direct evidence that the fix
#: runs for one sign only, and also why the three ghost/fence tests cannot see it.
#:
#: THE TWO GATES BELOW ARE TIER-2 GATES (anti-regression), NOT design targets. The repo's design
#: target is `metrics.GATES["bg_peak_ipd"] = 2.0`, and the engine has missed it on BOTH paths for a
#: long time (6.8…9.6 before the fix) — that is separate debt, many times larger than this fix, and
#: must be read as debt, not as room to loosen. Here we only pin: the measured cost must not grow.
#: The +0.05 %IPD margin equals `baseline.NOISE["ipd"]` — the repo's own noise threshold for this unit.
#:
#: EVERY NUMBER IN THIS BLOCK IS ON THE OLD FACE SIZE PATH — recipes 1–4. That is also the path
#: `_field` in this file measures (default `face_size_local=False`), and it is still LIVE: a saved
#: recipe keeps its version until the user upgrades it. From recipe 5
#: (`PIPELINE_VERSION_FACE_SIZE_LOCAL`) the Face Size group has its OWN support that ends at 0.45 IPD
#: — exactly `protect.BG_FADE_IN`, where `bg_peak` STARTS measuring — so there the far-background cost
#: is 0 BY CONSTRUCTION under both flags (far hair MEASURES 0 on photo A); that path has its own gate
#: in `test_face_size_local.py` (background ≤ 2.0 %IPD). On photo A, recipes 1–4 give exactly
#: 7.716 → 8.697 (background) and 8.749 → 9.611 (hair); recipes 5 and 6 give 0.000 in all four cells.
#: `metrics.measure_slider` measures the CURRENT recipe by default, so the recipe must be NAMED here —
#: left at the default, the positive-control row fails with "extra +0.000".
CONG_THUC_GIA = PIPELINE_VERSION_NEP_TRUOC_MAU
CONG_BG_PEAK = 8.75       # đo 8,697 trên ảnh A
CONG_HAIR_PEAK = 9.66     # đo 9,611 trên ảnh A
#: Trần của phần TĂNG THÊM. Đo trên ảnh A: bg +0,981 · hair +0,862 %IPD. Hàng này là ĐỐI CHỨNG
#: DƯƠNG của hai cổng trên: nếu ai đó vô hiệu hoá phép sửa thì hiệu số về 0 và hàng này đỏ —
#: tức phép thử biết nó đang đo đúng thứ nó nói là đang đo.
GIA_TOI_DA = 1.20
GIA_TOI_THIEU = 0.30

#: ═══ CÁI GIÁ THỨ BA: TRƯỜNG NGOÀI 1,0 IPD KHỎI VIỀN MẶT (thêm 18/09, lượt rà soát đối kháng) ═══
#:
#: Đây là đại lượng mà §1.9 của `test_reshape_regression.py` ĐÃ đo cho tới 18/09 («0 px ngoài
#: 1,0 IPD»). Hàng ấy bị thay trong CÙNG lượt sửa này — có lý do đúng (hợp đồng 29/07 nói về một
#: engine có MỘT hàng rào 0,75 IPD, còn thiết kế 04/08 cố ý dời ranh giới ra 1,90/2,20 IPD) —
#: nhưng thay một cái thước rồi để đại lượng nó từng đo lớn lên mà không ai ghi là cách một khoản
#: nợ rơi khỏi sổ. Nên nó được ghim LẠI ở đây, tại đúng chỗ phép sửa chạy.
#:
#: Đo 18/09 ở khổ 1600, chỉ kéo `face_size` (không trộn preset), tệ nhất |u| trên mọi pixel cách
#: viền oval > 1,0 IPD (Euclid CHÍNH XÁC), quy về %IPD để không phụ thuộc khổ ảnh:
#:      ảnh A  +100   5,144 → 5,777 %IPD  (+12,3 %)      −100   6,038 → 6,038  (đổi ĐÚNG 0)
#:      ảnh B  +100   3,219 → 3,672 %IPD  (+14,1 %)      −100   3,742 → 3,742  (đổi ĐÚNG 0)
#: Cùng chiều và cùng độ lớn với `bg_peak`/`hair_peak` ở trên, và cùng MỘT nguyên nhân: mặt nạ
#: giờ đo khoảng cách tới viền MỚI, nằm ngoài viền cũ ~0,09 IPD. KHÔNG phải trường rò qua hàng
#: rào — trị số tuyệt đối vẫn bằng 0 ngoài `GLOBAL_FADE_OUT_IPD`, §1.9 chấm điều đó.
#: Cổng = giá trị đo được + 0,05 %IPD (`baseline.NOISE["ipd"]`). Nó CHỐNG HỒI QUY, không chứng
#: nhận chất lượng: ai hạ được con số này thì hạ cổng theo kèm số đo mới.
CONG_NGOAI_1IPD = {ANH_A: 5.83, ANH_B: 3.72}
#: Phần TĂNG THÊM đo được: +0,633 (A) · +0,453 (B) %IPD. Đây là ĐỐI CHỨNG DƯƠNG của cổng trên —
#: tắt cờ thì hiệu số về 0 và hàng này đỏ, tức phép thử biết nó đang đo đúng nhánh nó nói.
NGOAI_1IPD_TANG = (0.20, 1.00)


def _field(shape, face, p, t, mc):
    mx, my, _ = reshape._grouped_protected_displacement(shape, face, p, t, mc)
    mx, my, _ = reshape.finalize_displacement(mx, my, face, p)
    h, w = shape
    return (mx - np.arange(w, dtype=np.float32)[None, :],
            my - np.arange(h, dtype=np.float32)[:, None])


def _sample(a: np.ndarray, pts: np.ndarray) -> np.ndarray:
    return cv2.remap(np.ascontiguousarray(a, np.float32),
                     pts[:, 0].astype(np.float32).reshape(-1, 1),
                     pts[:, 1].astype(np.float32).reshape(-1, 1),
                     cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).ravel()


def _nap(ten: str):
    t = tuning.EngineTuning()
    f = STUDIO / ten
    if not f.exists():
        return None
    bgr = core.imread(str(f))
    if bgr is None:
        return None
    h, w = bgr.shape[:2]
    k = WORK / max(h, w)
    bgr = cv2.resize(bgr, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
    faces = landmarks.detect(bgr, int(t.oval_points))
    if not faces:
        return None
    return t, bgr, faces[0], masks.MaskCache(bgr, faces[0], t)


def _ti_so_vien(bgr, face, t, mc, val: float) -> np.ndarray:
    """|u| / |u lý tưởng| tại 36 điểm viền, hỏi Ở VỊ TRÍ ĐÍCH."""
    a = val / 100.0 * anatomy.SPEC["face_size"].max_disp
    c = face.pts[reshape.FACE_SCALE_PIVOT].astype(np.float64).mean(0)
    S = np.asarray(face.oval, np.float64)
    Y = c + (1.0 + a) * (S - c)
    dx, dy = _field(bgr.shape[:2], face, ReshapeParams(face_size=val), t, mc)
    return np.hypot(_sample(dx, Y), _sample(dy, Y)) / np.maximum(
        np.linalg.norm(-a * (S - c), axis=1), 1e-9)


def _ngoai_1ipd(bgr, face, t, mc, val: float) -> float:
    """Tệ nhất |u| trên mọi pixel cách viền oval > 1,0 IPD, tính bằng %IPD.

    ĐÚNG đại lượng mà §1.9 của bộ kiểm hồi quy đã đo tới 18/09 — xem `CONG_NGOAI_1IPD`. Thước
    khoảng cách là Euclid CHÍNH XÁC (`DIST_MASK_PRECISE`), độc lập với `distanceTransform(…, 3)`
    mà chính hàng rào dùng: một phép đo dựa vào cùng cái xấp xỉ nó đang kiểm thì không kiểm gì.
    """
    shape = bgr.shape[:2]
    inside = np.zeros(shape, np.uint8)
    cv2.fillPoly(inside, [np.round(face.oval).astype(np.int32)], 1)
    dout = (cv2.distanceTransform(1 - inside, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
            / max(float(face.ipd), 1e-6))
    xa = dout > 1.0
    if not xa.any():
        return float("nan")                       # ảnh cận mặt — người gọi phải ĐỎ, không bỏ qua
    dx, dy = _field(shape, face, ReshapeParams(face_size=val), t, mc)
    return float(np.hypot(dx, dy)[xa].max()) / max(float(face.ipd), 1e-6) * 100.0


def _gia_nen_toc(ra: list) -> None:
    """CÁI GIÁ trên NỀN và TÓC, đo bằng đúng thước corpus ở đúng khổ corpus (1024), trên đường
    Face Size cũ (`CONG_THUC_GIA` — xem khối cổng ở đầu file vì sao phải gọi tên bản)."""
    try:
        import metrics as X
    except Exception as e:                                   # pragma: no cover
        ra.append(("cái giá nền/tóc: nạp được thước corpus", False, f"{e!r}"))
        return
    f = STUDIO / ANH_A
    if not f.exists():
        ra.append(("cái giá nền/tóc: có ảnh mẫu", False, f"không thấy {f}"))
        return
    full = core.imread(str(f))
    protect.reset()
    ctx = X.build_ctx(ANH_A, full, tuning.EngineTuning())
    if ctx is None or not ctx.ok:
        ra.append(("cái giá nền/tóc: dựng được ctx", False, "build_ctx trả None"))
        return
    cu = reshape.FACE_SCALE_KEEP_PULLBACK
    try:
        do = {}
        for co in (False, True):
            reshape.FACE_SCALE_KEEP_PULLBACK = co
            do[co] = X.measure_slider(ctx, "face_size", 100.0, recipe_version=CONG_THUC_GIA)
    finally:
        reshape.FACE_SCALE_KEEP_PULLBACK = cu
    bg, hair = do[True]["bg_peak_ipd"], do[True]["hair_peak_ipd"]
    dbg = bg - do[False]["bg_peak_ipd"]
    dhair = hair - do[False]["hair_peak_ipd"]
    ra.append((f"+100: đỉnh dịch chuyển trên NỀN ≤ {CONG_BG_PEAK} %IPD",
               bg <= CONG_BG_PEAK, f"bg_peak {bg:.3f} (trước phép sửa "
                                   f"{do[False]['bg_peak_ipd']:.3f})"))
    ra.append((f"+100: đỉnh dịch chuyển trên TÓC ≤ {CONG_HAIR_PEAK} %IPD",
               hair <= CONG_HAIR_PEAK, f"hair_peak {hair:.3f} (trước phép sửa "
                                       f"{do[False]['hair_peak_ipd']:.3f})"))
    ra.append(("đối chứng dương: phép sửa THẬT SỰ chạy ở nhánh này (giá > 0 và trong biên đã đo)",
               GIA_TOI_THIEU <= dbg <= GIA_TOI_DA and GIA_TOI_THIEU <= dhair <= GIA_TOI_DA,
               f"tăng thêm bg {dbg:+.3f} · tóc {dhair:+.3f} %IPD"))


def _chay() -> list[tuple[str, bool, str]]:
    ra: list[tuple[str, bool, str]] = []
    cu = reshape.FACE_SCALE_KEEP_PULLBACK
    try:
        # ── 1. PHÓNG: giao đủ biên độ ở viền, TRÊN CẢ HAI ẢNH ───────────────────────────────
        for ten, co_p25 in ((ANH_A, False), (ANH_B, True)):
            got = _nap(ten)
            if got is None:
                ra.append((f"[{ten}] thiếu ảnh mẫu — KHÔNG coi là đạt", False,
                           f"không nạp được {STUDIO / ten}"))
                continue
            t, bgr, face, mc = got

            reshape.FACE_SCALE_KEEP_PULLBACK = True
            r = _ti_so_vien(bgr, face, t, mc, 100.0)
            med, p25 = float(np.median(r)), float(np.percentile(r, 25))
            ra.append((f"[{ten[:19]}] +100: viền giao ≥ {CONG_VIEN_MED} (trung vị)",
                       med >= CONG_VIEN_MED, f"med {med:.4f}"))
            if co_p25:
                ra.append((f"[{ten[:19]}] +100: p25 ≥ {CONG_VIEN_P25_ANH_B} "
                           f"(chỗ THỤT LÙI đã biết, không được lún thêm)",
                           p25 >= CONG_VIEN_P25_ANH_B, f"p25 {p25:.4f}"))

            # ── 2. ĐỐI CHỨNG DƯƠNG: phép thử này TRƯỢT được trên hành vi cũ ────────────────
            # Một phép thử không thể trượt thì tệ hơn không có phép thử. Tắt cờ = đúng đường
            # trước 18/09, và trung vị phải ĐỎ ở đó — nếu không, cổng đang đo một thứ khác.
            reshape.FACE_SCALE_KEEP_PULLBACK = False
            med_cu = float(np.median(_ti_so_vien(bgr, face, t, mc, 100.0)))
            ra.append((f"[{ten[:19]}] đối chứng dương: hành vi CŨ phải ĐỎ ở chính cổng này",
                       med_cu < CONG_VIEN_MED, f"med hành vi cũ {med_cu:.4f}"))

            # ── 2b. CÁI GIÁ NGOÀI 1,0 IPD — đại lượng §1.9 từng đo, ghim lại ở đây ─────────
            # Xem `CONG_NGOAI_1IPD`. Đo ở CẢ HAI dấu: dấu phóng là chỗ phép sửa trả giá, dấu thu
            # là chỗ nó phải trùng bit — và một phép thử chỉ đo dấu đắt thì không chứng minh
            # được rằng cái giá chỉ nằm ở một dấu.
            gia = {}
            for co in (False, True):
                reshape.FACE_SCALE_KEEP_PULLBACK = co
                gia[co] = (_ngoai_1ipd(bgr, face, t, mc, 100.0),
                           _ngoai_1ipd(bgr, face, t, mc, -100.0))
            cong = CONG_NGOAI_1IPD[ten]
            duong, am_ = gia[True]
            ra.append((f"[{ten[:19]}] +100: |u| ngoài 1,0 IPD ≤ {cong} %IPD (nợ đã ghi, "
                       f"không được lớn thêm)",
                       np.isfinite(duong) and duong <= cong,
                       f"{duong:.3f} %IPD (trước phép sửa {gia[False][0]:.3f})"))
            tang = duong - gia[False][0]
            ra.append((f"[{ten[:19]}] đối chứng dương: phần TĂNG THÊM nằm trong biên đã đo "
                       f"{NGOAI_1IPD_TANG}",
                       NGOAI_1IPD_TANG[0] <= tang <= NGOAI_1IPD_TANG[1], f"{tang:+.3f} %IPD"))
            ra.append((f"[{ten[:19]}] −100: |u| ngoài 1,0 IPD đổi ĐÚNG 0 (phép sửa chỉ ở một dấu)",
                       np.isfinite(am_) and abs(am_ - gia[False][1]) < 1e-9,
                       f"{gia[False][1]:.3f} → {am_:.3f} %IPD"))

            if ten != ANH_A:
                continue

            # ── 3. THU: TRÙNG BIT giữa hai đường ───────────────────────────────────────────
            am = {}
            for co in (False, True):
                reshape.FACE_SCALE_KEEP_PULLBACK = co
                am[co] = _field(bgr.shape[:2], face, ReshapeParams(face_size=-100.0), t, mc)
            trung = (np.array_equal(am[False][0], am[True][0])
                     and np.array_equal(am[False][1], am[True][1]))
            lech = float(np.hypot(am[True][0] - am[False][0],
                                  am[True][1] - am[False][1]).max())
            ra.append(("−100 (dấu THU): trùng bit với đường cũ", trung,
                       f"lệch tối đa {lech:.6f} px"))

            # ── 4. GIÁ TRỊ 0: TRÙNG BIT, kể cả khi thanh khác đang kéo ─────────────────────
            kh = {}
            for co in (False, True):
                reshape.FACE_SCALE_KEEP_PULLBACK = co
                kh[co] = _field(bgr.shape[:2], face,
                                ReshapeParams(face_size=0.0, jaw_l=40.0), t, mc)
            ra.append(("face_size = 0 (+jaw_l 40): trùng bit",
                       np.array_equal(kh[False][0], kh[True][0])
                       and np.array_equal(kh[False][1], kh[True][1]), ""))

            # ── 5. KHÔNG SINH THÊM NẾP GẤP ────────────────────────────────────────────────
            reshape.FACE_SCALE_KEEP_PULLBACK = True
            dx, dy = _field(bgr.shape[:2], face, ReshapeParams(face_size=100.0), t, mc)
            d = np.hypot(dx, dy)
            gyx, gxx = np.gradient(dx)
            gyy, gxy = np.gradient(dy)
            det = (1.0 + gxx) * (1.0 + gyy) - gxy * gyx
            gap = int(((d > 0.05) & (det <= 0.0)).sum())
            ra.append(("+100: không có pixel gấp mép", gap == 0, f"{gap} px"))
    finally:
        reshape.FACE_SCALE_KEEP_PULLBACK = cu

    # ── 6. CÁI GIÁ trên NỀN/TÓC — chỗ DUY NHẤT trong kho đo nó ở dấu phóng ─────────────────
    _gia_nen_toc(ra)
    return ra


def test_face_size_keep_pullback():
    xau = [r for r in _chay() if not r[1]]
    assert not xau, "; ".join(f"{n}: {d}" for n, _, d in xau)


def main() -> int:
    rows = _chay()
    print("=" * 108)
    for ten, ok, chi_tiet in rows:
        print(f"  [{'  ok  ' if ok else ' HỎNG '}] {ten:72s} {chi_tiet}")
    xau = [r for r in rows if not r[1]]
    print("=" * 108)
    print("ĐẠT" if not xau else f"HỎNG — {len(xau)}/{len(rows)} mục")
    return 0 if not xau else 1


if __name__ == "__main__":
    raise SystemExit(main())
