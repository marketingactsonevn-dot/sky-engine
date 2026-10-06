"""
Bộ kiểm hồi quy cho `reshape` — bất biến cứng + sổ nợ + so với baseline corpus.

=================================================================================================
BA TẦNG, VÀ VÌ SAO PHẢI TÁCH
=================================================================================================
TẦNG 1 · BẤT BIẾN CỨNG.  Những điều PHẢI đúng ở mọi bản engine, mọi ảnh, mọi lúc. Chúng đang
    xanh hôm nay. Một cái đỏ lên = có người vừa làm hỏng thứ đang hoạt động.

TẦNG 2 · SỔ NỢ (`LEDGER`).  Theo dõi định lượng các lỗi đã biết nếu xuất hiện. Ở phase chốt
    2026-07-29, slider chết và fold ledger đều rỗng; răng và biên độ đã là gate thật.
    Vì sao cần tầng này thay vì cứ để test đỏ: một bộ kiểm đỏ sẵn từ ngày đầu thì sau ba tuần
    không ai đọc nữa, và lúc đó một lỗi THẬT lẫn vào giữa mười lỗi cũ sẽ không ai thấy. Sổ nợ
    biến "engine đang hỏng" từ một cái đèn đỏ vô dụng thành một con số có thể theo dõi.
    Sửa được một mục thì XOÁ nó khỏi sổ nợ — lúc đó nó tự động thành bất biến cứng.

TẦNG 3 · CORPUS.  So với baseline đã duyệt trên vài trăm ảnh. Bỏ qua sạch sẽ nếu chưa dựng
    corpus, vì tầng 1 và 2 phải chạy được trên máy chỉ có bốn ảnh demo.

=================================================================================================
CHẠY
=================================================================================================
    engine/.venv/bin/python tests/test_reshape_regression.py           # đủ ba tầng
    engine/.venv/bin/python tests/test_reshape_regression.py --fast    # bỏ tầng 3
Chạy được bằng pytest nếu có, nhưng KHÔNG phụ thuộc pytest — venv của engine không cài nó, và
một bộ kiểm không chạy được là một bộ kiểm không tồn tại.
"""
from __future__ import annotations

import dataclasses
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "bench" / "corpus"))

from retouch import anatomy, core, faceparse, landmarks, masks, protect, reshape, tuning  # noqa: E402
from retouch.params import ReshapeParams                                 # noqa: E402

# Đường tuyệt đối «App chỉnh ảnh» đời repo cũ chết khi repo dời nhà (soát 21/08, cùng họ với
# 54 symlink corpus + g1g7_browser.js) — ảnh studio nay sống trong repo, trỏ tương đối theo ROOT
# để test sống qua mọi lần dời tiếp.
STUDIO = ROOT.parent / "Demo" / "Ảnh Raw demo"
WORK = 1024

# =================================================================================================
# SỔ NỢ — đo ngày 2026-07-29, engine ở commit hiện tại, ảnh studio ở cạnh dài 1024
# =================================================================================================
# Mỗi mục: giá trị ĐÃ ĐO tệ nhất trên bốn ảnh studio. Kiểm đỏ khi số mới VƯỢT mục này.
# Đây là số THẬT, không phải số ước lượng, và mỗi dòng đều tái lập được bằng
#     .venv/bin/python bench/corpus/metrics.py

#: Slider chết trên CẢ BỐN ảnh. Rỗng ở phase chốt; giữ cấu trúc để hồi quy mới đỏ ngay.
DEAD_SLIDERS: set[str] = set()

#: CHẾT MỘT PHẦN — chết trên vài ảnh, sống trên vài ảnh. Loại này nguy hiểm hơn chết hẳn:
#: chết hẳn thì ai kéo cũng thấy ngay, còn chết một phần thì người dùng kết luận "app này lúc
#: được lúc không" và không báo lỗi nữa.
#: Giá trị = số ảnh (trên 4) mà slider hoàn toàn bất động.
DEAD_ON_SOME: dict[str, int] = {}

#: Slider gấp mép ảnh sau grouped protection + topology guard. Rỗng ở phase chốt.
LEDGER_FOLD: dict[str, int] = {}

#: Giữ để tương thích report cũ. Răng hiện là HARD protection cho mọi slider và gate ≤1e-4 px.
LEDGER_TEETH_PX: dict[str, float] = {}

#: Biên độ hết cỡ, %IPD, lấy giá trị NHỎ NHẤT qua bốn ảnh. Sàn để bắt slider gần chết và để không
#: ai làm slider yếu thêm khi đi sửa chuyện khác. Biên độ thẩm mỹ cụ thể nằm ở `anatomy.SPEC`; ở đây
#: chỉ đòi field production sau mọi mask vẫn còn ít nhất 1% IPD trên cả bốn ảnh studio.
MIN_LIVE_AMP_IPD_PCT = 1.0

#: Hai thanh đối xứng có LUẬT BIÊN ĐỘ theo tư thế (`anatomy.symmetry_pose_factor`: đủ tới 8°, sàn
#: 15% từ 20° — soi gương mặt quay ngang thì phần lệch là phối cảnh, không phải khuôn mặt). Sàn
#: 1% hỏi «field có sống sót qua mask không», nên với hai thanh này nó chấm biên độ ĐÃ CHIA hệ số
#: tư thế; chính hệ số ghim riêng ở `test_reshape_region_solvers`. Đo 23/09, `eye_symmetry` = 100
#: trên bốn ảnh studio (yaw 9.8/15.1/21.1/16.1°): production 3.03/1.36/0.43/1.22 %IPD = 82–96% của
#: biên độ thiết kế (trần 3.5% × hệ số tư thế) — ảnh 21° chạm sàn tư thế, 3.5% × 0.15 = 0.53%.
POSE_LAW = ("symmetrize", "eye_symmetry")

# ═══ `eyeball_size_l/r` — THE LAST TWO RED ROWS OF THIS SECTION, NOW FIXED ═══
#
# THE FLOOR STAYS 1.0 — not loosened, not exempted. The fix is in the engine. Stage-by-stage numbers
# BEFORE the fix (4 studio photos @1024, the size this section runs at) corrected an earlier diagnosis:
#
#   stage (real production path)                             eyeball_size_l   eyeball_size_r
#   1. MLS control points (midpoints of the rim chords)      1.078…1.084      1.084…1.087   %IPD
#   2. … after the 192² MLS grid + INTER_CUBIC to image size 0.868…1.064      0.902…1.047
#   3. … after `_protect_weights` (HARD iris layer)          0.133…0.186      0.147…0.167  ← the red number
#
# The earlier table had an "after iris rigid pin" stage (0.306…0.434) — that stage does NOT run on
# this slider's production path: `_rigidify_iris_field` only turns on when the key is in
# `protect.IRIS_MASK_RELEASED`, and `eyeball_size_*` was then in no cage. What ate 82–86 % of the
# amplitude was the HARD layer `_ramp(d_iris, 0, fh)` of `protect.keep_for` — EXACTLY 0 inside the
# iris, i.e. it pinned the very thing this slider exists to enlarge. The coarse grid eats only
# 2–20 %, but this slider has only 20 % headroom, so the grid ALONE was enough to sink it
# (0.868 < 1.0) — two faults, both fixed:
#   · `protect.IRIS_SCALES` — the third iris cage (changes SIZE, stays ROUND), inside
#     `IRIS_MASK_RELEASED`; §1.5 has its own cage checks (similarity + real enlargement + other eye still);
#   · `reshape._eyeball_field` — a formula field at FULL SIZE inside the lid opening, no grid, no
#     protection layer (SPEC declares `protection_masks=()`), the lid edge still by construction.
# After the fix: 1.220…1.221 %IPD on all 8 cases, 0 folds. `max_disp` stays 0.012 IPD (HVID 11.71 mm
# SD 0.42, Rüfer 2005) — untouched.

#: Sai số dư của MLS khi src == dst.
#:
#: Không đặt 0: `displacement()` không thoát sớm khi mọi slider bằng 0 — nó vẫn giải MLS đầy đủ
#: với cặp điểm trùng nhau, rồi nội suy lưới 192² lên cỡ ảnh. Đo được 4.6e-05 … 1.5e-04 px trên
#: bốn ảnh. Đó là nhiễu float32 của chính phép giải, không phải một phép dịch chuyển.
#: Người dùng KHÔNG BAO GIỜ gặp nó vì `warp()` gọi `is_identity()` và trả về nguyên mảng vào
#: (kiểm riêng ở 1.3). Ngưỡng 1e-3 px = một phần nghìn pixel, dưới mọi ngưỡng nhìn thấy được,
#: mà vẫn đủ chặt để bắt một slider thật sự bị kích hoạt nhầm ở giá trị 0.
TOL = 1e-3

#: §1.9 đo «ngoài hàng rào» từ 1,05 × bề rộng hàng rào thiết kế — biên tồn tại VÌ hàng rào và
#: thước ở đây dùng hai phép tính khoảng cách khác nhau. Bảng số đo của từng biên (1,00 / 1,02 /
#: 1,05 / 1,10) nằm ở chính §1.9; 1,05 là biên NHỎ NHẤT mà số đo chống được, và biên nhỏ nhất là
#: biên đúng — mỗi phần trăm thừa là một vành quanh mặt không được phép đo nào chạm tới.
FENCE_MARGIN = 1.05


# =================================================================================================
# HẠ TẦNG
# =================================================================================================

class Report:
    def __init__(self) -> None:
        self.rows: list[tuple[str, str, bool, str]] = []
        #: MÀU THỨ BA. Một tầng bỏ qua vì THIẾU MỐC SO ĐƯỢC không phải «đạt» và cũng không phải
        #: «hỏng» — tô màu nào cũng là nói dối về một phép so chưa diễn ra (xem khối ở tầng 3).
        #: Trước 18/09 nó chỉ là một dòng `print` giữa hàng trăm dòng khác, nên bản tóm tắt cuối
        #: KHÔNG có dòng nào của tầng ấy và người đọc kết luận «xanh hết». Ghi vào đây để nó
        #: hiện Ở CUỐI, cạnh các tầng khác, mà không được tính vào mẫu số «đạt».
        self.notes: list[tuple[str, str]] = []

    def check(self, tier: str, name: str, ok: bool, detail: str = "") -> bool:
        self.rows.append((tier, name, bool(ok), detail))
        return bool(ok)

    def note(self, tier: str, detail: str) -> None:
        self.notes.append((tier, detail))
        print(f"\n{tier}: BỎ QUA — {detail}")

    def summary(self) -> int:
        bad = [r for r in self.rows if not r[2]]
        by_tier: dict[str, list] = {}
        for r in self.rows:
            by_tier.setdefault(r[0], []).append(r)
        print("=" * 92)
        for tier, rows in by_tier.items():
            n_bad = sum(1 for r in rows if not r[2])
            print(f"\n{tier}  —  {len(rows) - n_bad}/{len(rows)} đạt")
            for _, name, ok, detail in rows:
                mark = "  ok  " if ok else " HỎNG "
                print(f"  [{mark}] {name:42s} {detail}")
        for tier, detail in self.notes:
            print(f"\n{tier}  —  KHÔNG CHẠY")
            print(f"  [BỎ QUA] {detail}")
        print("\n" + "=" * 92)
        bo_qua = f" · {len(self.notes)} tầng BỎ QUA (xem trên)" if self.notes else ""
        print(("ĐẠT" if not bad else f"HỎNG — {len(bad)}/{len(self.rows)} mục") + bo_qua)
        return 0 if not bad else 1


def load_studio(n: int = 4) -> list[tuple[str, np.ndarray, landmarks.Face, masks.MaskCache]]:
    t = tuning.EngineTuning()
    out = []
    for f in sorted(STUDIO.glob("*.JPG"))[:n]:
        bgr = core.imread(str(f))
        if bgr is None:
            continue
        h, w = bgr.shape[:2]
        k = WORK / max(h, w)
        bgr = cv2.resize(bgr, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
        faces = landmarks.detect(bgr, int(t.oval_points))
        if not faces:
            continue
        out.append((f.stem, bgr, faces[0], masks.MaskCache(bgr, faces[0], t)))
    return out


def _delta(shape, face, p, t, mc):
    mx, my, _ = reshape._grouped_protected_displacement(shape, face, p, t, mc)
    mx, my, _ = reshape.finalize_displacement(mx, my, face, p)
    h, w = shape
    ix = np.arange(w, dtype=np.float32)[None, :]
    iy = np.arange(h, dtype=np.float32)[:, None]
    return mx - ix, my - iy


def _procrustes(dx: np.ndarray, dy: np.ndarray, region: np.ndarray,
                allow_scale: bool) -> tuple[float, float]:
    """(RMS dư, hệ số phóng) của phép rigid — hoặc ĐỒNG DẠNG khi `allow_scale` — tốt nhất."""
    yy, xx = np.nonzero(region)
    if len(xx) < 3:
        return 0.0, 1.0
    src = np.stack([xx, yy], axis=1).astype(np.float64)
    dst = src + np.stack([dx[region], dy[region]], axis=1)
    src_c = src.mean(axis=0)
    dst_c = dst.mean(axis=0)
    u, sv, vt = np.linalg.svd((src - src_c).T @ (dst - dst_c))
    rot = u @ vt
    if np.linalg.det(rot) < 0.0:
        u[:, -1] *= -1.0
        sv = sv.copy()
        sv[-1] *= -1.0
        rot = u @ vt
    scale = 1.0
    if allow_scale:
        # Umeyama: s = tr(Σ) / Σ‖src − tâm‖², cùng công thức với `metrics._rigid_residual`.
        scale = float(sv.sum() / max(float(((src - src_c) ** 2).sum()), 1e-12))
    fitted = (src - src_c) @ rot * scale + dst_c
    err = np.linalg.norm(dst - fitted, axis=1)
    return float(np.sqrt(np.mean(err * err))), scale


def _rigid_residual(dx: np.ndarray, dy: np.ndarray, region: np.ndarray,
                    allow_scale: bool = False) -> float:
    """
    RMS còn lại sau khi khớp phép quay + tịnh tiến tốt nhất trong một vùng.

    Mống mắt không bắt buộc đứng ở cùng toạ độ khi slider dời cả mắt. Điều phải cấm là ellipse,
    kéo méo hoặc gợn bên trong nó. Trừ một vector trung bình là chưa đủ vì phép quay một hình
    tròn vẫn hoàn toàn hợp lệ; Procrustes rigid đo đúng bất biến hình học cần giữ.

    `allow_scale=True` thêm MỘT hệ số phóng đều (thước của rọ `protect.IRIS_SCALES`). Mặc định
    False ⇒ trùng bit với bản trước cho mọi gate cũ.
    """
    return _procrustes(dx, dy, region, allow_scale)[0]


ALL = [f.name for f in dataclasses.fields(ReshapeParams)]

#: BA TRƯỜNG TƯ THẾ ĐẦU — nhóm thứ BA, không phải "thanh cục bộ" cũng không phải "thanh toàn cục".
#:
#: VÌ SAO PHẢI TÁCH RIÊNG, và vì sao chỗ này từng ăn 9 trong 14 mục đỏ ngày 08/09/2026.
#: Bộ kiểm §1.5 chia mọi trường vào ba rọ theo hai tập của `protect`: `IRIS_MOVES` (mống mắt phải
#: ĐI THEO), `IRIS_CURVE_PINNED` (mống mắt phải giữ HÌNH), còn lại rơi vào rọ "mống mắt phải đứng
#: yên ≤ 1e-4 px". Head Pose không có tên trong hai tập đầu nên rơi vào rọ thứ ba — mà nó là phép
#: XOAY CẢ KHỐI ĐẦU quanh trục tai, tức mống mắt và răng BẮT BUỘC đi theo. Bộ kiểm đòi cái không
#: được phép đúng, và đo được đúng cái nó cấm: trên `BCPP_03062026_L3_8` head_yaw kéo mống mắt
#: 10,8905 px · head_pitch 10,0368 px · head_roll 9,0473 px (bốn ảnh: 5,33 … 10,89 px cho mống
#: mắt, 4,98 … 6,50 px cho răng). Mọi trường CÒN LẠI trong rọ ấy đo được đúng 0,000e+00 px — tức
#: rọ vẫn chặt như cũ sau khi tách ba cái này ra.
#:
#: VÌ SAO KHÔNG CHỮA BẰNG CÁCH KHAI CHÚNG VÀO `protect.IRIS_MOVES`/`TEETH_FOLLOWS`.
#: Hai tập ấy là bảng tra của `protect.keep_for(key)`/`hard(key)`, và `key` ở đó CHỈ chạy qua
#: `anatomy.SPEC` (`reshape._protect_weights` dựng `active` từ SPEC). Head Pose không bao giờ tới
#: được hai hàm đó: `reshape._grouped_protected_displacement` đặt thẳng `keep = np.float32(1.0)`
#: cho nhóm `headpose` — "TƯ THẾ ĐẦU KHÔNG ĐI QUA LỚP BẢO VỆ NÀO", vì ghim HARD mống mắt về 0
#: trong khi mi dịch 64 px là XÉ NHÃN CẦU (ảnh thử 04/08). Nên khai vào đó KHÔNG chữa được gì, mà
#: `IRIS_MASK_RELEASED = IRIS_MOVES | IRIS_CURVE_PINNED` lại là đầu vào THẬT của
#: `protect.keep_for`, `protect.hard`, `reshape._grouped_protected_displacement` (chốt rigid mống
#: mắt), `reshape.finalize_displacement` và phép đo 4 của `bench/corpus/metrics.py` — tức đổi
#: hành vi mặt nạ và đổi cách corpus phân loại, để lấy về đúng 0 px. Đường đúng là sửa chỗ PHÂN
#: LOẠI, ở đây. [18/09: bỏ số dòng — chúng đã trôi (729/860/3549/4070/581 → 729/860/3618/4139/…)
#: và bản trước ghi nhầm `reshape.warp`; tên hàm thì không trôi. Thước corpus đã có rọ `HEADPOSE`
#: cùng nguồn từ 18/09 — xem `metrics.HEADPOSE`.]
#:
#: Đọc từ `reshape.HEADPOSE_KEYS` chứ không chép tay: đó là nguồn mà `_group_buckets` lặp qua.
HEADPOSE = frozenset(reshape.HEADPOSE_KEYS)

#: Thanh PHÓNG chính mống mắt — đọc từ `protect`, cùng nguồn với `keep_for` và thước corpus.
#: Đọc thẳng, không `getattr` dự phòng: đổi tên hằng thì bộ kiểm phải NÉM, không được im lặng thành rọ rỗng.
IRIS_SCALES = frozenset(protect.IRIS_SCALES)

#: "Real enlargement" floor of the `IRIS_SCALES` cage: fitted scale on the VISIBLE iris ÷ declared
#: SPEC scale, at +100. BAND MEASURED ON BOTH SIDES (4 studio photos @1024, both eyes):
#:      before the fix (iris pinned by the HARD layer)   0.000 on all 8 cases
#:      fixed code (`reshape._eyeball_field`)            ≥ 0.715 (table by lid band in `reshape`)
#: 0.5 is chosen — inside the band, 0.5 margin below and ~30 % above. This is a LIFE/DEATH gate for
#: the iris itself, not an aesthetic one: the iris near the lid is DELIBERATELY enlarged less (lid
#: band `reshape.EYEBALL_LID_FEATHER_IPD`), so 1.0 is not the target. The magnitude gate is tier 2
#: (≥ 1.0 %IPD). Anyone widening the lid band down to this floor must reread the table in `reshape`
#: before lowering the floor.
IRIS_SCALE_LIVE_FRAC = 0.5

#: "Keeps its SHAPE" ceiling of the `IRIS_SCALES` cage: residual RMS after the best similarity fit
#: over the whole iris disc, in IPD. Do NOT borrow 0.01 from the rigid gate — the positive control
#: shows 0.01 is too loose for this cage. BAND MEASURED ON BOTH SIDES (4 studio photos @1024):
#:      real field (`reshape._eyeball_field`, ±100, both eyes)       ≤ 0.0040
#:      injected distortion: x component only ×3 (iris turns oval)   0.0099 … 0.0107
#: 0.01 would let the distortion on `BCPP_03062026_L3_8` (0.0099) through. 0.006 is chosen: 50 %
#: margin above the real field, 39 % below the mildest distortion.
IRIS_SCALE_SIM_MAX_IPD = 0.006


def _iris_scale_fraction(face, key: str, value: float, dx: np.ndarray, dy: np.ndarray,
                         region: np.ndarray) -> float:
    """
    Hệ số phóng THUẬN đạt được trên `region` ÷ hệ số SPEC khai cho `key` ở `value`.

    `dx`/`dy` là ánh xạ NGHỊCH (đích → nguồn): phóng thuận (1+s) hiện ra thành hệ số 1/(1+s),
    nên hệ số thuận đạt được = 1/σ − 1 với σ là hệ số đồng dạng khớp được. Hệ số khai lấy từ
    `anatomy.field` — bình phương tối thiểu trên chính vòng mống mắt SPEC dời.
    """
    uv = anatomy.canonical(face)
    idx, delta = anatomy.field(face, key, value, uv=uv)
    P = uv[idx].astype(np.float64)
    off = P - P.mean(0)
    declared = float((off * delta).sum() / max(float((off * off).sum()), 1e-18))
    if abs(declared) < 1e-12 or int(region.sum()) < 3:
        return 0.0
    _, sigma = _procrustes(dx, dy, region, allow_scale=True)
    return (1.0 / max(sigma, 1e-12) - 1.0) / declared


# =================================================================================================
# TẦNG 1 — BẤT BIẾN CỨNG
# =================================================================================================

def tier1(R: Report, data, t) -> None:
    TIER = "TẦNG 1 · BẤT BIẾN CỨNG"

    # --- 1.1 Mọi trường của ReshapeParams phải được engine ĐỌC ------------------------------
    # Một slider hiện trên giao diện nhưng không có trong anatomy.SPEC là lỗi wiring, không phải
    # nợ thuật toán. Gate này phải đỏ ngay.
    # THƯỚC LÀ HAI BẢNG, KHÔNG PHẢI MỘT. `anatomy.SPEC` trả lời được câu hỏi này cho mọi trường
    # kéo một cụm landmark, nhưng ba trường Head Pose CỐ Ý nằm ngoài nó (`reshape.HEADPOSE_KEYS`
    # và khối chú thích ở `reshape._group_buckets`: SPEC khai vùng ảnh hưởng + biên độ theo IPD,
    # Head Pose khai theo ĐỘ và đi nhánh `headpose.displace` riêng). Lấy mình SPEC làm thước thì
    # gate báo `['head_pitch','head_roll','head_yaw']` là mồ côi — sai, engine đọc chúng thật,
    # đo được 5,33 … 10,89 px dịch chuyển ở ±100 trên cả bốn ảnh studio.
    # CÁI BẪY VẪN BỊ CHẶN: thêm một trường mới mà quên nối dây thì nó không có tên ở CẢ HAI bảng
    # nên vẫn đỏ ngay; còn có tên trong `HEADPOSE_KEYS` nghĩa là `_group_buckets` đang lặp qua nó.
    known = set(anatomy.SPEC) | HEADPOSE
    orphan = sorted(set(ALL) - known)
    R.check(TIER, "mọi trường ReshapeParams đều được engine đọc",
            not orphan, f"mồ côi: {orphan}"
            if orphan else f"{len(ALL)} trường ({len(HEADPOSE)} qua nhánh Head Pose)")

    # Chiều ngược lại: một khoá trong SPEC mà không có trường tương ứng là code chết.
    ghost = sorted(set(anatomy.SPEC) - set(ALL))
    R.check(TIER, "SPEC không có khoá thừa", not ghost, f"thừa: {ghost}" if ghost else "")

    # --- 1.2 mỗi *_l phải có *_r ------------------------------------------------------------
    miss = sorted({k for k in ALL if k.endswith("_l") and k[:-2] + "_r" not in ALL} |
                  {k for k in ALL if k.endswith("_r") and k[:-2] + "_l" not in ALL})
    R.check(TIER, "mọi cặp trái/phải đều đủ đôi", not miss, f"lẻ: {miss}" if miss else "")

    n_far_total: dict[str, int] = {}     # §1.9: số ảnh THẬT SỰ có vùng xa để đo, theo preset
    for name, bgr, face, mc in data:
        shape = bgr.shape[:2]
        protect_mask = mc.protect.astype(np.float32)

        # --- 1.3 không kéo gì thì KHÔNG ĐỘNG VÀO ẢNH ----------------------------------------
        # `warp` phải trả về CHÍNH mảng vào, không phải một bản sao "giống hệt": một bản sao
        # nghĩa là đã chạy remap, và remap với ánh xạ đồng nhất vẫn làm mềm ảnh vì nội suy
        # bicubic. Kéo mười slider rồi kéo về 0 mà ảnh nhũn đi là lỗi này.
        out = reshape.warp(bgr, face, ReshapeParams(), t, mc)
        R.check(TIER, f"[{name}] tham số rỗng → trả về chính mảng vào", out is bgr)

        # --- 1.4 slider ở 0 → trường dịch chuyển bằng 0 TUYỆT ĐỐI ---------------------------
        worst, who = 0.0, ""
        for s in ALL:
            dx, dy = _delta(shape, face, ReshapeParams(**{s: 0.0}), t, mc)
            m = float(np.abs(dx).max() + np.abs(dy).max())
            if m > worst:
                worst, who = m, s
        R.check(TIER, f"[{name}] mọi slider ở 0 → dịch chuyển 0", worst <= TOL,
                f"tệ nhất {worst:.2e} px ({who})")

        # --- 1.5 mask bảo vệ chặn mống mắt và răng ------------------------------------------
        iris_parts = []
        for c in (face.pts[468:473].mean(0), face.pts[473:478].mean(0)):
            part = np.zeros(shape, np.uint8)
            cv2.circle(part, (int(round(c[0])), int(round(c[1]))),
                       max(int(round(face.iris_r_px)), 2), 1, -1)
            iris_parts.append(part.astype(bool))
        iris = np.logical_or.reduce(iris_parts)
        teeth = None
        if mc.parse is not None:
            tm = mc.parse.alpha(shape, classes=faceparse.EP_TEETH, guide=bgr,
                                ipd=float(face.ipd)) > 0.5
            teeth = tm if tm.sum() >= 20 else None

        iris_fixed, iris_rigid = 0.0, 0.0
        iris_follow = float("inf")
        iris_inactive, who_inactive = 0.0, ""
        iris_sim, iris_scale_frac, who_scale = 0.0, float("inf"), ""
        teeth_fixed, teeth_follow = 0.0, float("inf")
        head_iris, head_teeth = float("inf"), float("inf")
        for s in ALL:
            dx, dy = _delta(shape, face, ReshapeParams(**{s: 100.0}), t, mc)
            d = np.hypot(dx, dy)
            v = float(d[iris].max()) if iris.any() else 0.0
            # RỌ THỨ TƯ, XÉT TRƯỚC BA RỌ CŨ. Xem khối chú thích ở `HEADPOSE` đầu file: xoay cả
            # khối đầu thì mống mắt và răng PHẢI đi theo, nên hợp đồng của ba trường này là
            # "dịch ĐƯỢC", ngược hẳn với rọ `else` bên dưới ("đứng yên ≤ 1e-4 px").
            if s in HEADPOSE:
                head_iris = min(head_iris, v)
            elif s in protect.IRIS_MOVES:
                iris_follow = min(iris_follow, v)
            elif s in protect.IRIS_CURVE_PINNED:
                iris_rigid = max(
                    iris_rigid,
                    max(_rigid_residual(dx, dy, part) for part in iris_parts),
                )
                # Slider một bên không được làm mắt bên kia nhúc nhích. MediaPipe: 469..472
                # là subject-right, 474..477 là subject-left.
                inactive = iris_parts[0] if s.endswith("_l") else iris_parts[1]
                inactive_shift = float(d[inactive].max())
                if inactive_shift > iris_inactive:
                    iris_inactive, who_inactive = inactive_shift, s
            elif s in IRIS_SCALES:
                # RỌ THỨ NĂM (19/09/2026) — thanh PHÓNG chính mống mắt. Xem `protect.IRIS_SCALES`.
                # Ba đòi hỏi, không cái nào lỏng hơn rọ PINNED ngay trên:
                #   · giữ HÌNH: RMS dư sau phép ĐỒNG DẠNG tốt nhất trên CẢ ĐĨA mống mắt (cùng vùng
                #     với gate rigid, trần CHẶT hơn — `IRIS_SCALE_SIM_MAX_IPD`) — thước rigid đọc
                #     chính phần phóng thành «méo» cỡ (s−1)·r/√2, nên phải là thước đồng dạng (cùng
                #     lẽ `metrics.IRIS_SCALED`);
                #   · PHÓNG THẬT: hệ số phóng khớp được trên mống mắt NHÌN THẤY (đĩa ∩ vòng mi) phải
                #     đạt ≥ `IRIS_SCALE_LIVE_FRAC` hệ số SPEC khai. Không có gate này thì trường
                #     BẰNG 0 trên mống mắt vẫn «đồng dạng hoàn hảo» — đúng cái lỗi đã sống tới 19/09;
                #   · mắt KIA đứng yên: gộp vào chung gate «chỉnh một mắt không kéo mắt kia».
                active_part = iris_parts[1] if s.endswith("_l") else iris_parts[0]
                inactive = iris_parts[0] if s.endswith("_l") else iris_parts[1]
                iris_sim = max(iris_sim, _rigid_residual(dx, dy, active_part, allow_scale=True))
                ring = anatomy.EYE_RING_L if s.endswith("_l") else anatomy.EYE_RING_R
                lid = np.zeros(shape, np.uint8)
                cv2.fillPoly(lid, [np.round(face.pts[list(ring)]).astype(np.int32)], 1)
                seen = active_part & lid.astype(bool)
                frac = _iris_scale_fraction(face, s, 100.0, dx, dy, seen)
                if frac < iris_scale_frac:
                    iris_scale_frac, who_scale = frac, s
                inactive_shift = float(d[inactive].max())
                if inactive_shift > iris_inactive:
                    iris_inactive, who_inactive = inactive_shift, s
            else:
                iris_fixed = max(iris_fixed, v)
            if teeth is not None:
                v_teeth = float(d[teeth].max())
                if s in HEADPOSE:
                    head_teeth = min(head_teeth, v_teeth)
                elif s in protect.TEETH_FOLLOWS:
                    teeth_follow = min(teeth_follow, v_teeth)
                else:
                    teeth_fixed = max(teeth_fixed, v_teeth)
        R.check(TIER, f"[{name}] slider ngoài Eyes giữ mống mắt đứng yên",
                iris_fixed <= 1e-4, f"tệ nhất {iris_fixed:.3e} px")
        R.check(TIER, f"[{name}] Eyes giữ mống mắt rigid",
                iris_rigid <= float(face.ipd) * 0.01,
                f"RMS dư {iris_rigid:.3f} px ({iris_rigid / float(face.ipd):.4f} IPD)")
        R.check(TIER, f"[{name}] chỉnh một mắt không kéo mắt kia",
                iris_inactive <= 0.05,
                f"tệ nhất {iris_inactive:.3f} px ({who_inactive})")
        if IRIS_SCALES:
            R.check(TIER, f"[{name}] Eyeball Size giữ mống mắt đồng dạng",
                    iris_sim <= float(face.ipd) * IRIS_SCALE_SIM_MAX_IPD,
                    f"RMS dư {iris_sim:.3f} px ({iris_sim / float(face.ipd):.4f} IPD)")
            R.check(TIER, f"[{name}] Eyeball Size phóng chính mống mắt",
                    iris_scale_frac >= IRIS_SCALE_LIVE_FRAC,
                    f"đạt {iris_scale_frac:.3f} hệ số SPEC khai ({who_scale})")
        R.check(TIER, f"[{name}] placement/global kéo mống mắt đi cùng",
                iris_follow > 1e-4, f"dịch tối thiểu {iris_follow:.3f} px")
        R.check(TIER, f"[{name}] slider shape giữ răng đứng yên",
                teeth is None or teeth_fixed <= 1e-4,
                "không có răng lộ" if teeth is None else f"tệ nhất {teeth_fixed:.3e} px")
        R.check(TIER, f"[{name}] placement/global kéo răng đi cùng",
                teeth is None or teeth_follow > 1e-4,
                "không có răng lộ" if teeth is None else f"dịch tối thiểu {teeth_follow:.3f} px")
        # HAI GATE THAY CHỖ CHO CÁI RỌ SAI. Tách Head Pose ra khỏi rọ "đứng yên" mà không đòi gì
        # thêm là bỏ trống ba trường — đúng cái kiểu hỏng IM LẶNG mà `protect.py` cảnh báo. Hợp
        # đồng thật của chúng là NGƯỢC LẠI: cả hai bộ phận phải đi theo khối đầu. Ngưỡng dùng
        # đúng 1e-4 px như hai gate "đi cùng" ở trên, không nới; số đo thật cách ngưỡng bốn bậc
        # (mống mắt 5,33 … 10,89 px · răng 4,98 … 6,50 px trên bốn ảnh studio ở ±100).
        R.check(TIER, f"[{name}] Head Pose kéo mống mắt đi cùng",
                head_iris > 1e-4, f"dịch tối thiểu {head_iris:.3f} px")
        R.check(TIER, f"[{name}] Head Pose kéo răng đi cùng",
                teeth is None or head_teeth > 1e-4,
                "không có răng lộ" if teeth is None else f"dịch tối thiểu {head_teeth:.3f} px")

        # --- 1.6 không có NaN / inf --------------------------------------------------------
        p = ReshapeParams(jaw_l=100, jaw_r=-100, chin_length=100, forehead_height=-100,
                          eye_size_l=100, nose_width=-100, mouth_width=100, face_size=100,
                          feature_spacing=-100, symmetrize=100)
        dx, dy = _delta(shape, face, p, t, mc)
        R.check(TIER, f"[{name}] trường dịch chuyển hữu hạn ở mọi slider hết cỡ",
                bool(np.isfinite(dx).all() and np.isfinite(dy).all()))

        # --- 1.7 TẤT ĐỊNH ------------------------------------------------------------------
        # Chạy hai lần phải ra BIT GIỐNG HỆT. Không tất định thì baseline vô nghĩa: mọi so sánh
        # sẽ lẫn nhiễu của chính engine vào chỗ đáng lẽ là thay đổi của code.
        reshape._DISP_MEMO.clear()
        reshape._GROUP_GRID_MEMO.clear()
        a1 = np.array(_delta(shape, face, p, t, mc)[0], copy=True)
        reshape._DISP_MEMO.clear()
        reshape._GROUP_GRID_MEMO.clear()
        a2 = np.array(_delta(shape, face, p, t, mc)[0], copy=True)
        R.check(TIER, f"[{name}] displacement tất định", bool(np.array_equal(a1, a2)),
                f"lệch tối đa {float(np.abs(a1 - a2).max()):.2e}")

        # --- 1.8 PREVIEW KHỚP EXPORT (luật 3 của repo) --------------------------------------
        import metrics as X
        ctx = X.ImageCtx(id=name, bgr=bgr, face=face, t=t, mc=mc, protect=protect_mask,
                         zone=np.zeros(shape, np.uint8), edge_dist=np.zeros(shape, np.float32),
                         iris=iris, teeth=teeth, face_w_px=1.0, n_oval=len(face.oval[::3]))
        # Luật 3 canh công thức MỚI người dùng nhận: gọi tên bản hiện hành có chủ ý.
        pe = X.measure_preview_export(ctx, X.STRESS, recipe_version=X.PIPELINE_VERSION_CURRENT)
        R.check(TIER, f"[{name}] preview ↔ export ≤ 1.0 px",
                pe["preview_export_max_px"] <= 1.0,
                f"max {pe['preview_export_max_px']:.3f} px "
                f"({pe['preview_long_edge']}→{pe['export_long_edge']})")

        # --- 1.9 hàng rào nền: ngoài HÀNG RÀO THIẾT KẾ thì trường bằng 0 ---------------------
        #
        # SỬA HỢP ĐỒNG 18/09/2026 (QA-01) — KHÔNG phải nới ngưỡng: ngưỡng 0,01 px giữ nguyên từng
        # chữ, thứ đổi là CHỖ ĐẶT THƯỚC. Bản 29/07 đòi «0 px ngoài 1,0 IPD khỏi viền mặt», đúng
        # với engine 29/07 (một hàng rào duy nhất `warp_fade_out` 0,75 IPD). Ngày 04/08 hai quyết
        # định sản phẩm CÓ CHỦ Ý dời ranh giới ấy ra, theo đối chiếu trực tiếp với Evoto:
        #   · ĐUÔI TRƯỜNG (`reshape.TAIL_FADE_OUT_IPD` = 1,90): tóc sát mặt phải đi theo chút đỉnh,
        #     không thì sợi tóc vắt ngang chỗ trường tự chết bị xé 3–7 px giữa hai mép;
        #   · HÀNG RÀO TOÀN CỤC (`reshape.GLOBAL_FADE_OUT_IPD` = 2,20) khi `face_size` ≠ 0: vành
        #     tai 0,6–0,9 IPD và tóc mai 1,5–1,9 IPD phải nằm TRONG vùng co đều, không thì bóng ma.
        # Từ hôm đó dòng này đỏ trên cả bốn ảnh — đỏ vì HỢP ĐỒNG CŨ, không vì trường rò.
        #
        # [SỬA SỐ 18/09/2026, lượt rà soát đối kháng. Bản trước ghi «đo 18/09: 3,28 · 3,65 · 5,83 ·
        # 8,15 px ngoài 1,0 IPD». BỐN SỐ ĐÓ LÀ CỦA CÂY GỐC, không phải của cây này: chính lượt sửa
        # 18/09 thêm `reshape._pullback_keep` (RS-01a) và phép sửa ấy NÂNG đúng con số đó ở dấu
        # PHÓNG. Đo lại cùng preset `p`, cùng bốn ảnh, cùng khổ 1024, hai cây:
        #        ảnh                      /tmp/sky-lan-goc → cây này
        #        BCPP_03062026_L3_8            8,153  →  9,731 px     (+19,4 %)
        #        BCPP_09072026_L1_12           3,279  →  3,658        (+11,6 %)
        #        BCPP_16062026_L1_11           3,651  →  4,253        (+16,5 %)
        #        BCPP_24062026_L1 - 22         5,826  →  6,336        ( +8,8 %)
        # Nói thẳng ra vì hai việc xảy ra trong CÙNG một lượt: hàng đo đại lượng này bị thay, và
        # đại lượng này xấu đi. Cả hai đều có lý riêng (hàng cũ đo sai chỗ; phép sửa mua biên độ
        # ở viền) nhưng để hai việc đó cạnh nhau mà không nói là cách một khoản nợ biến mất khỏi
        # sổ. Nó KHÔNG biến mất: `tests/test_face_size_keep_pullback.py` ghim đúng đại lượng ấy ở
        # cả hai dấu, kèm đối chứng dương tắt/bật cờ.]
        #
        # Hợp đồng đúng của thiết kế hiện tại, và nó CHẶT hơn ở chỗ đáng chặt: ngoài hàng rào
        # ngoài cùng mà nhóm slider đó được phép dùng, trường phải về 0. Đo HAI preset vì chúng có
        # HAI hàng rào khác nhau — gộp làm một là để preset cục bộ trốn sau hàng rào 2,20:
        #   · `p` (có face_size)      → ngoài 2,20 IPD   (đo: đúng 0,000000 px trên cả bốn ảnh,
        #                                                 kể cả ở biên ×1,00 — xem dưới)
        #   · `p` bỏ face_size        → ngoài 1,90 IPD
        # BIÊN `FENCE_MARGIN`: hàng rào tắt theo `cv2.distanceTransform(DIST_L2, 3)` — xấp xỉ
        # Euclid, sai vài phần trăm — còn thước Ở ĐÂY đo bằng Euclid CHÍNH XÁC
        # (`DIST_MASK_PRECISE`), độc lập với thước của chính hàng rào. Hai thước lệch nhau vài
        # phần trăm nên một pixel thước này gọi là «đúng 1,90 IPD» thì thước kia còn thấy `fade`
        # hé. Đo lại 18/09 trên cả bốn ảnh, tệ nhất theo từng biên (preset cục bộ; preset có
        # face_size ra 0,000000 ở MỌI biên kể cả ×1,00):
        #        ×1,00  0,01229 px   ← TRÊN ngưỡng 0,01: biên 1,00 là biên không dùng được
        #        ×1,02  0,00539
        #        ×1,05  0,00095      ← dư 10 lần dưới ngưỡng; ĐỦ, nên đây là con số được chọn
        #        ×1,10  0,00003
        # [SỬA 18/09, lượt rà soát: bản trước đặt 1,10 trong khi chính chú thích của nó khai
        # «tại 1,05×: ≤ 0,001» — tức thừa gấp đôi cái nó tự chứng minh là đủ, và mỗi phần trăm
        # thừa là một vành 0,019 IPD KHÔNG được đo. Hạ về 1,05 và ghi số đo thật của từng biên,
        # kể cả biên bị loại, để lần sau ai muốn đổi thì đổi theo bảng chứ không theo cảm giác.]
        # «Nền thật dịch bao xa» KHÔNG chấm ở đây: đó là `bg_peak_ipd` của corpus
        # (cần mặt nạ chủ thể), và đỉnh nền của `face_size` là nợ riêng của RS-01.
        inside = np.zeros(shape, np.uint8)
        cv2.fillPoly(inside, [np.round(face.oval).astype(np.int32)], 1)
        dout = (cv2.distanceTransform(1 - inside, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
                / max(float(face.ipd), 1e-6))
        rao_cuc_bo = max(float(reshape.TAIL_FADE_OUT_IPD), float(t.warp_fade_out))
        for nhan, pp, rao in (
                ("có face_size", p, max(float(reshape.GLOBAL_FADE_OUT_IPD), rao_cuc_bo)),
                ("cục bộ", dataclasses.replace(p, face_size=0.0), rao_cuc_bo)):
            far = dout > rao * FENCE_MARGIN
            dx, dy = _delta(shape, face, pp, t, mc)
            worst_far = float(np.hypot(dx, dy)[far].max()) if far.any() else 0.0
            n_far_total[nhan] = n_far_total.get(nhan, 0) + int(far.any())
            R.check(TIER, f"[{name}] {nhan}: trường = 0 ngoài hàng rào thiết kế",
                    worst_far <= 0.01,
                    f"tệ nhất {worst_far:.4f} px ngoài {rao * FENCE_MARGIN:.2f} IPD "
                    f"({int(far.sum())} px được đo"
                    + ("" if far.any() else " — ảnh cận mặt, KHÔNG có vùng xa để đo") + ")")

    # Mẫu số 0 là bẫy: ảnh cận mặt không có pixel nào ngoài hàng rào nên mục 1.9 của nó xanh mà
    # không đo gì. Đòi ít nhất MỘT NỬA số ảnh có vùng xa thật cho mỗi preset.
    for nhan, co in n_far_total.items():
        R.check(TIER, f"1.9 {nhan}: đủ ảnh có vùng xa để phép đo có nghĩa",
                co * 2 >= len(data), f"{co}/{len(data)} ảnh có pixel ngoài hàng rào")


def tier1_lop6(R: Report, data, t) -> None:
    """
    LỚP 6 «VÁ VIỀN» (Đại ca duyệt 02/08) — ba bất biến của bản vá, đo trên MỘT ảnh studio:

      a. Không kéo gì → `warp` trả CHÍNH mảng vào, kể cả khi công tắc vá viền đang bật.
         Đây là lời hứa «khung không warp trùng bit với trước bản vá» — không remap, không vá.
      b. Máy KHÔNG có segmenter → nhánh dự phòng phải TRÙNG BIT với đường cũ (công tắc tắt):
         bản vá chỉ được đổi pixel khi nó thật sự biết viền chủ thể ở đâu.
      c. Có segmenter → lõi mặt giữ nguyên so đường cũ (hiệu ứng gọt mặt nguyên vẹn) và nền
         trong vùng warp phải YÊN HƠN — đúng lời hứa «nền không còn bị kéo trôi theo má».
    Số chuẩn đầy đủ trên corpus nằm ở bench/vien_lop6.py; ở đây chỉ giữ ba bất biến rẻ nhất.
    """
    TIER = "TẦNG 1 · BẤT BIẾN CỨNG"
    # Ảnh bán thân (mặt ~27% khung) có nhiều nền quanh viền nhất — đúng chỗ bản vá làm việc.
    name, bgr, face, mc = next((d for d in data if "09072026" in d[0]), data[0])
    # `load_studio` giữ ảnh uint8; đường thật của pipeline là float32 0..1 và bản vá CHỈ chạy
    # trên đường thật — đổi về đúng dạng đó, mask dựng lại trên cùng ảnh float.
    bgr = bgr.astype(np.float32) / 255.0
    mc = masks.MaskCache(bgr, face, t)
    shape = bgr.shape[:2]
    p_manh = ReshapeParams(jaw_l=-40.0, jaw_r=-40.0, v_shape_l=-40.0, v_shape_r=-40.0,
                           face_l=-25.0, face_r=-25.0)

    # --- (a) không warp → chính mảng vào ----------------------------------------------------
    out0 = reshape.warp(bgr, face, ReshapeParams(), t, mc)
    R.check(TIER, f"[{name}] lớp 6: không warp → trả về chính mảng vào", out0 is bgr)

    # --- (b) thiếu segment → trùng bit đường cũ ---------------------------------------------
    cu = reshape.VIEN_LOP6_BAT
    try:
        reshape.VIEN_LOP6_BAT = False
        truoc = reshape.warp(bgr, face, p_manh, t, mc)
        reshape.VIEN_LOP6_BAT = True
        mc_cut = masks.MaskCache(bgr, face, t)
        mc_cut._cache["vien_lop6:field"] = None      # giả lập máy không có segmenter
        du_phong = reshape.warp(bgr, face, p_manh, t, mc_cut)
        R.check(TIER, f"[{name}] lớp 6: thiếu segment → trùng bit đường cũ",
                np.array_equal(truoc, du_phong))

        # --- (c) có segment → mặt nguyên vẹn, nền yên hơn -----------------------------------
        sau = reshape.warp(bgr, face, p_manh, t, mc)
    finally:
        reshape.VIEN_LOP6_BAT = cu
    a = reshape._vien_alpha(mc, shape)
    if a is None:
        R.check(TIER, f"[{name}] lớp 6: mặt nguyên vẹn + nền yên hơn", True,
                "máy không có segmenter — (b) đã phủ đường này")
        return
    k = max(shape) / 1598.0          # thước dựng ở 1600, co theo khổ làm việc của bộ kiểm
    dx, dy = _delta(shape, face, p_manh, t, mc)
    zone = np.hypot(dx, dy) > 0.3 * k
    ker = np.ones((max(3, int(round(9 * k)) | 1),) * 2, np.uint8)
    bg = (a < 0.15) & zone & (cv2.dilate((a > 0.35).astype(np.uint8), ker) == 0)
    core = cv2.erode((a > 0.6).astype(np.uint8),
                     np.ones((max(3, int(round(31 * k)) | 1),) * 2, np.uint8)).astype(bool)
    d_core = float(np.abs(sau[core] - truoc[core]).mean()) * 255 if core.any() else 0.0
    R.check(TIER, f"[{name}] lớp 6: lõi mặt giữ nguyên so đường cũ", d_core < 0.7,
            f"|Δ| {d_core:.3f} /255")
    if bg.any():
        d_truoc = float(np.abs(truoc[bg] - bgr[bg]).mean()) * 255
        d_sau = float(np.abs(sau[bg] - bgr[bg]).mean()) * 255
        R.check(TIER, f"[{name}] lớp 6: nền trong vùng warp yên hơn", d_sau < d_truoc,
                f"{d_truoc:.2f} → {d_sau:.2f} /255")
    else:
        R.check(TIER, f"[{name}] lớp 6: nền trong vùng warp yên hơn", True,
                "vùng nền-trong-warp rỗng trên ảnh này — số corpus ở bench/vien_lop6.py")


# =================================================================================================
# TẦNG 2 — SỔ NỢ
# =================================================================================================

def tier2(R: Report, data, t) -> None:
    TIER = "TẦNG 2 · SỔ NỢ (đỏ khi TỆ HƠN số đã ghi)"
    import metrics as X

    dead_n: dict[str, int] = {s: 0 for s in ALL}
    fold_now: dict[str, int] = {s: 0 for s in ALL}
    amp_now: dict[str, float] = {s: 1e9 for s in ALL}
    teeth_now: dict[str, float] = {s: 0.0 for s in ALL}
    tho: dict[str, list[str]] = {s: [] for s in POSE_LAW}      # độ dời THÔ từng ảnh — báo riêng, không chấm
    n_teeth = 0

    for name, bgr, face, mc in data:
        shape = bgr.shape[:2]
        protect_mask = mc.protect.astype(np.float32)
        teeth = None
        if mc.parse is not None:
            tm = mc.parse.alpha(shape, classes=faceparse.EP_TEETH, guide=bgr,
                                ipd=float(face.ipd)) > 0.5
            teeth = tm if tm.sum() >= 20 else None
        n_teeth += teeth is not None
        for s in ALL:
            dx, dy = _delta(shape, face, ReshapeParams(**{s: 100.0}), t, mc)
            d = np.hypot(dx, dy)
            mx = float(d.max())
            if mx <= 1e-4:
                dead_n[s] += 1
            amp = mx / float(face.ipd) * 100.0
            if s in POSE_LAW:
                yaw = float(getattr(face, "yaw", 0.0) or 0.0)
                k = anatomy.symmetry_pose_factor(yaw)
                tho[s].append(f"{abs(np.rad2deg(yaw)):.1f}° ×{k:.2f} thô {amp:.2f} → chấm {amp / k:.2f}")
                amp /= k
            amp_now[s] = min(amp_now[s], amp)
            # `HEADPOSE` loại ra vì CÙNG MỘT LÝ DO đã ghi ở §1.5: xoay cả khối đầu thì răng đi
            # theo, và sổ nợ này chỉ theo dõi các thanh TẠO HÌNH có hợp đồng "răng đứng yên".
            # Không loại thì mục này đỏ ở 6,505e+00 px — một con số ĐÚNG bị đọc thành lỗi.
            # Hợp đồng "răng phải đi theo" của Head Pose có gate riêng ở §1.5, không mất.
            if (teeth is not None and s not in protect.TEETH_FOLLOWS
                    and s not in HEADPOSE):
                teeth_now[s] = max(teeth_now[s], float(d[teeth].max()))
            act = d > 0.05
            if act.any():
                gyx, gxx = np.gradient(dx)
                gyy, gxy = np.gradient(dy)
                det = (1.0 + gxx) * (1.0 + gyy) - gxy * gyx
                fold_now[s] = max(fold_now[s], int((act & (det <= 0.0)).sum()))

    n = len(data)

    # --- slider chết hẳn: đúng bằng danh sách đã ghi, không hơn -----------------------------
    now = {s for s in ALL if dead_n[s] == n}
    newly = sorted(now - DEAD_SLIDERS)
    fixed = sorted(DEAD_SLIDERS - now)
    R.check(TIER, "không có slider CHẾT MỚI", not newly, f"chết mới: {newly}" if newly else
            f"{len(now)}/{len(ALL)} chết trên cả {n} ảnh, đúng như sổ nợ")
    if fixed:
        # Không phải lỗi — nhưng phải hô lên, vì sổ nợ đã lỗi thời và cần xoá dòng đó đi.
        R.check(TIER, "sổ nợ còn khớp (slider sống lại thì phải xoá khỏi sổ)",
                False, f"ĐÃ SỬA ĐƯỢC {fixed} — xoá khỏi DEAD_SLIDERS")

    # --- chết một phần: không được lan sang ảnh khác ----------------------------------------
    part = {s: dead_n[s] for s in ALL if 0 < dead_n[s] < n}
    spread = {s: c for s, c in part.items() if c > DEAD_ON_SOME.get(s, 0)}
    R.check(TIER, "slider chết-một-phần không lan rộng", not spread,
            f"lan thêm: {spread}" if spread else f"{part or 'không có'}")

    # --- fold-over: không được nhiều hơn ----------------------------------------------------
    worse = [(s, fold_now[s], LEDGER_FOLD.get(s, 0))
             for s in ALL if fold_now[s] > LEDGER_FOLD.get(s, 0)]
    R.check(TIER, "fold-over không tăng", not worse,
            f"tệ hơn: {worse[:5]}" if worse else
            f"{len([s for s in ALL if fold_now[s]])} slider gấp mép, "
            f"tổng {sum(fold_now.values())} px — không tăng")

    # --- răng: HARD cho shape slider; placement/global dịch cả khoang miệng -----------------
    if n_teeth:
        worst_teeth = max(teeth_now.values())
        R.check(TIER, "slider shape giữ răng đứng yên", worst_teeth <= 1e-4,
                f"đo trên {n_teeth}/{n} ảnh có răng; tệ nhất {worst_teeth:.3e} px")
    else:
        R.check(TIER, "răng không dịch nhiều hơn", True, "không ảnh nào hé miệng")

    # --- biên độ: không được yếu đi ---------------------------------------------------------
    weak = [(s, round(amp_now[s], 3)) for s in ALL
            if amp_now.get(s, 0) < MIN_LIVE_AMP_IPD_PCT]
    R.check(TIER, "mọi slider sống giữ ít nhất 1% IPD (hai thanh đối xứng: sau khi chia hệ số tư thế)",
            not weak,
            f"yếu hơn: {weak}" if weak else f"{len(ALL)} slider đều giữ")

    # Độ dời THÔ của hai thanh đối xứng (chốt 26/09, `WS-RETOUCH.md` §4.3): BÁO, không chấm — thanh tự yếu theo
    # góc quay là thiết kế; không khuếch đại mặt nghiêng để đạt sàn 1 % thô.
    for s in POSE_LAW:
        print(f"   [ghi nhận] {s} hết cỡ, %IPD (yaw ×hệ số tư thế): " + " · ".join(tho[s]))

    # --- biên độ so với chuẩn chuyên nghiệp: BÁO CÁO, không phải cổng -----------------------
    lo = sorted((round(amp_now[s], 2), s) for s in ALL if dead_n[s] < n)[:5]
    print(f"\n   [ghi nhận] biên độ hết cỡ yếu nhất (%IPD, chuẩn chuyên nghiệp 8–15): {lo}")


# =================================================================================================
# TẦNG 3 — CORPUS
# =================================================================================================

def tier3(R: Report) -> None:
    TIER = "TẦNG 3 · CORPUS vs BASELINE"
    try:
        import baseline as B
        import manifest as M
        import metrics as X
    except Exception as e:
        R.check(TIER, "nạp được module corpus", False, repr(e))
        return

    es = [e for e in M.load() if e.detect.get("ok")]
    if not es:
        R.note(TIER, "chưa dựng corpus "
                     "(chạy bench/corpus/fetch.py rồi bench/corpus/run.py build)")
        return
    if not B.BASE.exists():
        R.note(TIER, "chưa có baseline đã duyệt "
                     "(chạy bench/corpus/run.py measure rồi accept --accept --reason …)")
        return

    # THIẾU MỐC SO ĐƯỢC ≠ HỒI QUY (QA-01, 18/09/2026). Hỏi phiên bản thước của mốc TRƯỚC khi đo:
    # lượt đo 128 ảnh mất hơn mười phút, và kết quả của nó vô dụng nếu mốc đo bằng thước khác —
    # `baseline.compare` sẽ (đúng) từ chối so. Mốc đang nằm trong kho chốt 02/08/2026, không
    # đóng dấu ⇒ thước phiên bản 1, còn `metrics.METRIC_VERSION` đã là 2 (rọ Head Pose của phép
    # đo 4). Bỏ qua RA TIẾNG, không tô xanh cũng không tô đỏ: cả hai màu đều nói dối về một phép
    # so chưa diễn ra. Cách ra: `run.py measure` rồi `accept --accept --reason …`.
    import json
    moc = B.conditions(json.loads(B.BASE.read_text()), "aggregate_validation")
    if moc["metric_version"] != X.METRIC_VERSION:
        R.note(TIER, f"THIẾU MỐC SO ĐƯỢC, không phải hồi quy: mốc đo bằng thước phiên bản "
                     f"{moc['metric_version']}, mã hiện tại là phiên bản {X.METRIC_VERSION} "
                     f"({X.METRIC_CHANGES.get(X.METRIC_VERSION, '')}). "
                     f"Đo lại rồi accept kèm lý do để có mốc cùng thước. "
                     f"NỢ MỞ: mốc corpus chưa đo lại bằng thước hiện hành.")
        return

    if moc["recipe_version"] != X.PIPELINE_VERSION_CURRENT:
        R.note(TIER, f"THIẾU MỐC CÙNG CÔNG THỨC: mốc dùng {moc['recipe_version']}, "
                     f"lần đo hiện hành dùng {X.PIPELINE_VERSION_CURRENT}. "
                     "Bỏ qua trước lượt đo dài; cần đo lại công thức đã chọn, không đổi nhãn mốc cũ.")
        return

    val = [e for e in es if e.split == "validation"]
    print(f"\n{TIER}: đo {len(val)} ảnh validation …")
    r = X.run(val, allow_holdout=False, progress=False)

    # SO ĐÚNG TẬP VỚI ĐÚNG TẬP — `aggregate_validation`, không phải `aggregate`.
    #
    # Tầng này chỉ đo 128 ảnh validation vì đo cả 396 ảnh mất 50 phút, không ai chạy nổi mỗi
    # lần sửa code. Nhưng mốc chuẩn được chốt trên cả 396 ảnh, mà trung vị của 128 ảnh thì
    # KHÁC trung vị của 396 ảnh dù engine y hệt. Đem hai con số đó so nhau là so táo với cam.
    #
    # ĐO ĐƯỢC 01/08/2026, và đây là lý do bộ kiểm đỏ suốt từ 29/07: lấy đúng 128 ảnh validation
    # TRÍCH TỪ CHÍNH lần chạy vừa chốt mốc rồi so với bảng 396 ảnh ra 54 "hồi quy" + 103
    # "cải thiện" — trong khi hai con số ấy sinh ra từ cùng một lần chạy, cùng một engine, cùng
    # những tấm ảnh đó. Không có hồi quy nào trong đó là thật.
    # Đây KHÔNG phải nới ngưỡng: ngưỡng ồn `NOISE` giữ nguyên từng chữ, chỉ đổi bảng đem ra so.
    c = B.compare(r, key="aggregate_validation")
    if c.get("status") == "missing_table":
        R.check(TIER, "mốc chuẩn có bảng validation để so", False, c["message"])
        return
    if c.get("status") in B.NOT_COMPARABLE:
        # khác khổ / khác giá trị slider / khác tập ảnh — cùng lẽ với khối phiên bản ở trên
        R.note(TIER, str(c.get("message", c.get("status"))))
        return
    R.check(TIER, "không có hồi quy so với baseline", not c.get("regressions"),
            f"{len(c.get('regressions', []))} hồi quy, "
            f"{len(c.get('improvements', []))} cải thiện")
    for row in c.get("regressions", [])[:10]:
        print(f"      {row['slider']:22s} {row['metric']:20s} "
              f"{row.get('base')} → {row.get('now')}")


# =================================================================================================

def main() -> int:
    fast = "--fast" in sys.argv
    cv2.setNumThreads(0)
    t = tuning.EngineTuning()
    data = load_studio()
    if not data:
        print("KHÔNG có ảnh studio nào dò được mặt — không kiểm được gì.")
        return 1
    print(f"ảnh studio dùng được: {len(data)} · cạnh dài {WORK} px · "
          f"{len(ALL)} trường ReshapeParams\n")

    R = Report()
    tier1(R, data, t)
    tier1_lop6(R, data, t)
    tier2(R, data, t)
    if not fast:
        tier3(R)
    return R.summary()


# --- móc cho pytest, nếu máy nào đó có cài -------------------------------------------------
def test_reshape_regression():
    assert main() == 0


if __name__ == "__main__":
    raise SystemExit(main())
