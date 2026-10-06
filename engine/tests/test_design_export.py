"""
Bộ kiểm ĐƯỜNG GHÉP DESIGN LÚC XUẤT — `retouch/design.py` + móc trong `pipeline.render_file`.

=================================================================================================
CÁI ĐANG ĐƯỢC CANH GIỮ Ở ĐÂY LÀ MỘT LỜI HỨA, KHÔNG PHẢI MỘT HÀM
=================================================================================================
Tab Design đã được Đại ca duyệt sau 4 vòng phản hồi và banner "DEMO" đã gỡ — trong khi ảnh xuất
ra vẫn sạch trơn, không có một chữ nào. App im lặng nói dối. Bộ kiểm này tồn tại để cái đó
không quay lại, và để việc chữa nó không phá thứ khác.

Nên nó có HAI nửa, và nửa thứ hai quan trọng hơn:

    nửa 1 — design PHẢI xuất hiện, đúng chỗ, đúng thứ tự (gate 2, 4, 6, 7)
    nửa 2 — khi KHÔNG dùng design thì mọi thứ phải y HỆT trước đây, tới từng BIT (gate 1, 3, 5)

Nửa 2 đo bằng sha256 của chính FILE trên đĩa chứ không phải bằng `max|Δ|` giữa hai mảng. Lý do
là: `max|Δ|` là phép đo yếu. `max|Δ| = 0` trên một mảng vẫn để lọt việc
đường ghi file đổi tham số nén, đổi số kênh, hay đổi thứ tự byte. sha256 của file thì không.

Và "bản cũ" ở đây không phải trí nhớ của ai: gate 1 CHẶN THẲNG hai hàm mới
(`_fit_export`, `_design_stage`) thành hàm đồng nhất rồi ghi file — đó ĐÚNG LÀ đường code
trước đợt này — rồi so sha với đường code hiện tại chạy không design.

=================================================================================================
VÌ SAO ẢNH THẬT, VÀ VÌ SAO NHỎ
=================================================================================================
Ảnh thật (một ảnh demo thu về cạnh dài 1100) chứ không phải nhiễu ngẫu nhiên: `render_file`
chạy face mesh, mask vùng, alpha chủ thể — trên nhiễu thì nửa chuỗi không chạy và bộ kiểm sẽ
"ĐẠT" một đường đi không ai dùng. Nhỏ vì `render_file` ở 44.76 MP mất 32–34 s mỗi lượt và bộ
này chạy hơn mười lượt; số đo chi phí ở gate 8 được quy về ms/MP nên vẫn đọc được ở khổ gốc.

Chạy:  engine/.venv/bin/python tests/test_design_export.py

Bare «§N» labels in this file (§4 level 1/2, §6.x, §7.1) are section numbers of the original Design
export spec, which no longer exists; they survive only as labels. The live rules are §C-18, §C-19
and §D of `docs/BAY-RETOUCH.md`.
"""
from __future__ import annotations

import hashlib
import shutil
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, design, pipeline          # noqa: E402
from retouch.params import RetouchParams            # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"
SRC_NAME = "demo_train_1.JPG"
#: Cạnh dài của ảnh nguồn dùng cho bộ kiểm. Xem docstring: đủ lớn để face mesh chạy thật, đủ
#: nhỏ để mười mấy lượt `render_file` xong trong vài phút.
TEST_LONG_EDGE = 1100

_TMP: Path | None = None


def _tmp() -> Path:
    global _TMP
    if _TMP is None:
        _TMP = Path(tempfile.mkdtemp(prefix="design-export-"))
    return _TMP


def _src() -> Path:
    """Ảnh nguồn đã thu nhỏ, ghi PNG (không nén mất mát) vào thư mục tạm — dựng MỘT lần."""
    dst = _tmp() / "src.png"
    if dst.exists():
        return dst
    img = core.imread(DEMO / SRC_NAME)
    if img is None:
        raise FileNotFoundError(f"Không đọc được ảnh demo: {DEMO / SRC_NAME}")
    h, w = img.shape[:2]
    k = TEST_LONG_EDGE / max(h, w)
    img = cv2.resize(img, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
    core.imwrite(dst, img, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    return dst


def _sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


#: Shared preset: NOT empty, and it deliberately turns on the three things the design layer must be
#: immune to — vignette (darkens corners), grain, and a global colour change.
#: Keys must match EXACTLY: `{"blemish": {"amount": 55}}` is a WRONG key and `from_dict` drops it
#: silently, so the slider does nothing (§B-20 of `docs/BAY-RETOUCH.md`).
PARAMS: dict[str, Any] = {
    "blemish": {"blemish_amount": 55},
    "skin": {"freq_sep": 45},
    "vignette": {"amount": -85, "midpoint": 30, "feather": 60},
    "noise": {"grain_kind": "film", "grain_amount": 60, "grain_size": 40},
    "color": {"temperature": 25, "saturation": -30},
}


def _render(out_dir: Path, params: dict | None = None, design_doc: dict | None = None,
            settings_extra: dict | None = None, fmt: str = "png") -> dict:
    """Một lượt `render_file` vào thư mục riêng — mỗi gate một thư mục để sha không lẫn."""
    out_dir.mkdir(parents=True, exist_ok=True)
    photo: dict[str, Any] = {"path": str(_src()), "params": params if params is not None
                             else dict(PARAMS)}
    if design_doc is not None:
        photo["design"] = design_doc
    settings: dict[str, Any] = {"outputDir": str(out_dir), "format": fmt, "quality": 95}
    settings.update(settings_extra or {})
    return pipeline.render_file(photo, settings)


def _frame_hw() -> tuple[int, int]:
    """Khổ khung SAU crop mà `render_file` sẽ ghi ra — lấy bằng chính một lượt render."""
    r = _render(_tmp() / "probe")
    return int(r["height"]), int(r["width"])


#: Toạ độ (theo tỉ lệ) của ba mảng trong lớp design mẫu.
#: · GÓC: vuông ĐẶC ở góc dưới-phải — đúng nơi vignette ăn mạnh nhất. Gate 4 sống ở đây.
#: · BAND: dải BÁN TRONG SUỐT alpha=128 màu trắng — gate 6 (alpha thẳng hay nhân sẵn).
#: · Phần còn lại alpha = 0 — gate 2 sống ở đây.
CORNER = (0.72, 0.72, 0.24, 0.24)      # x, y, w, h theo tỉ lệ
BAND = (0.10, 0.44, 0.35, 0.10)
CORNER_BGR = (32, 200, 240)            # cam-vàng, khác hẳn mọi màu da/nền
BAND_BGR = (255, 255, 255)


def _make_layer(h: int, w: int) -> np.ndarray:
    """Lớp design mẫu, BGRA u8 alpha THẲNG (không nhân sẵn) — đúng thứ canvas `toBlob` sinh."""
    layer = np.zeros((h, w, 4), np.uint8)

    def _rect(box):
        x0, y0, bw, bh = box
        return (slice(int(y0 * h), int((y0 + bh) * h)), slice(int(x0 * w), int((x0 + bw) * w)))

    ys, xs = _rect(CORNER)
    layer[ys, xs, :3] = CORNER_BGR
    layer[ys, xs, 3] = 255
    ys, xs = _rect(BAND)
    layer[ys, xs, :3] = BAND_BGR
    layer[ys, xs, 3] = 128
    return layer


def _layer_file(h: int, w: int, name: str = "layer.png") -> Path:
    p = _tmp() / name
    core.imwrite(p, _make_layer(h, w), [cv2.IMWRITE_PNG_COMPRESSION, 1])
    return p


def _corner_px(img: np.ndarray) -> np.ndarray:
    """Một khối 9×9 ở TÂM ô góc — tránh biên để phép đo không dính pixel chuyển tiếp."""
    h, w = img.shape[:2]
    cy = int((CORNER[1] + CORNER[3] / 2) * h)
    cx = int((CORNER[0] + CORNER[2] / 2) * w)
    return img[cy - 4:cy + 5, cx - 4:cx + 5, :3]


# =================================================================================================
# GATE 1 — KHÔNG DESIGN ⇒ FILE TRÙNG BIT ĐƯỜNG CODE CŨ
# =================================================================================================


def test_gate1_no_design_is_bit_identical_to_pre_design_code() -> None:
    """
    Chặn hai hàm mới thành hàm đồng nhất = dựng lại ĐÚNG đường code trước đợt này, rồi so sha.

    Đây là phép thử duy nhất trong bộ này chứng minh được câu "không làm hỏng gì": mọi phép đo
    khác đều so hai lượt chạy của cùng một đường code với nhau.
    """
    real_fit, real_stage = pipeline._fit_export, pipeline._design_stage
    try:
        pipeline._fit_export = lambda out, a, le: (out, a)
        pipeline._design_stage = lambda ph, st, out, a: (out, a, {})
        old = _render(_tmp() / "g1_old")
    finally:
        pipeline._fit_export, pipeline._design_stage = real_fit, real_stage
    new = _render(_tmp() / "g1_new")

    sha_old, sha_new = _sha(Path(old["output"])), _sha(Path(new["output"]))
    assert sha_old == sha_new, (
        f"đường code KHÔNG design đã đổi ảnh: cũ {sha_old[:16]} ≠ mới {sha_new[:16]}")
    assert "design" not in new, f"báo về 'design' trong khi không có design: {new}"


# =================================================================================================
# GATE 2 — CÓ DESIGN ⇒ NGOÀI MASK KHÔNG ĐỔI MỘT PIXEL
# =================================================================================================


def test_gate2_outside_design_mask_is_untouched_to_the_bit() -> None:
    """
    Vùng alpha = 0 phải giữ nguyên TỪNG BIT, không phải "gần bằng".

    Không hiển nhiên: công thức `dst·(1−a) + src·a` với a = 0 vẫn là hai phép nhân float trên
    mọi pixel của khung, và `1.0 − 0.0` rồi `dst·1.0` chỉ đúng-tới-bit vì IEEE-754 đảm bảo
    thế. `design.over` viết dạng `dst += a·(src − dst)` chính là để chỗ này không phụ thuộc
    vào một đảm bảo tinh tế — a = 0 thì cộng thêm đúng 0.0.
    """
    h, w = _frame_hw()
    lay = _layer_file(h, w)
    clean = _render(_tmp() / "g2_clean")
    withd = _render(_tmp() / "g2_design", design_doc={"path": str(lay)})

    a = core.imread(Path(clean["output"]))
    b = core.imread(Path(withd["output"]))
    assert a.shape == b.shape, f"khổ đổi: {a.shape} → {b.shape}"
    mask = _make_layer(h, w)[..., 3] > 0
    outside = ~mask
    diff = np.abs(a[outside].astype(np.int16) - b[outside].astype(np.int16))
    assert int(diff.max()) == 0, (
        f"ngoài mask design đổi {int(diff.max())}/255 ở {int((diff > 0).sum())} kênh-pixel")
    # ... và BÊN TRONG mask thì phải đổi, nếu không phép thử trên chỉ đang xác nhận một no-op.
    inside = np.abs(a[mask].astype(np.int16) - b[mask].astype(np.int16))
    assert float(inside.mean()) > 10.0, (
        f"trong mask design gần như không đổi (mean {inside.mean():.2f}/255) — lớp không được dán")


# =================================================================================================
# GATE 3 — BA CÔNG TẮC TẮT ⇒ Y HỆT KHÔNG CÓ DESIGN
# =================================================================================================


def test_gate3_every_off_switch_yields_the_clean_file() -> None:
    """
    Ba tầng tắt độc lập, mỗi tầng phải tự đủ: lô (`settings.design`), ảnh
    (`params.design.enabled`), và biên độ (`params.design.amount = 0`).

    Ba tầng vì ba câu hỏi khác nhau của người dùng: "lần xuất này tôi không muốn design",
    "riêng ảnh này thì không", "cho tôi so có/không". Tầng nào rò một pixel là tầng đó nói dối.
    """
    h, w = _frame_hw()
    lay = str(_layer_file(h, w))
    ref = _sha(Path(_render(_tmp() / "g3_ref")["output"]))

    cases = {
        "settings.design=False": dict(design_doc={"path": lay},
                                      settings_extra={"design": False}),
        "params.design.enabled=False": dict(
            design_doc={"path": lay}, params={**PARAMS, "design": {"enabled": False}}),
        "params.design.amount=0": dict(
            design_doc={"path": lay}, params={**PARAMS, "design": {"amount": 0}}),
        "không có photo.design": dict(),
    }
    for i, (name, kw) in enumerate(cases.items()):
        r = _render(_tmp() / f"g3_{i}", **kw)
        got = _sha(Path(r["output"]))
        assert got == ref, f"{name}: sha {got[:16]} ≠ bản sạch {ref[:16]}"
        assert "design" not in r, f"{name}: vẫn báo có design — {r}"


# =================================================================================================
# GATE 4 — THỨ TỰ: DESIGN NẰM TRÊN VIGNETTE / GRAIN / MÀU
# =================================================================================================


def test_gate4_design_sits_above_vignette_grain_and_color() -> None:
    """
    Ô ĐẶC ở góc dưới-phải phải ra ĐÚNG màu khai báo, dù preset đang kéo vignette −85.

    Đây là phép thử của A.4, và nó đo được vì ba lý do cộng lại: ô nằm ở góc (vignette ăn
    mạnh nhất ở đó), preset có grain 60 (nếu design bị rải hạt thì độ lệch chuẩn trong ô sẽ
    lớn), và preset đổi màu toàn cục (temperature +25, saturation −30 — nếu design đi TRƯỚC
    bước màu thì màu ô sẽ trôi).

    Ngưỡng 1/255 chứ không phải 0: `to_u8` làm tròn `a·255 + 0.5`, và ô đi qua một vòng
    u8 → f32 → u8. Một bậc là sai số làm tròn, hai bậc là có bước xử lý chen vào.
    """
    h, w = _frame_hw()
    lay = _layer_file(h, w)
    clean = core.imread(Path(_render(_tmp() / "g4_clean")["output"]))
    withd = core.imread(Path(_render(_tmp() / "g4_design",
                                     design_doc={"path": str(lay)})["output"]))

    got = _corner_px(withd).reshape(-1, 3)
    want = np.array(CORNER_BGR, np.int16)
    err = int(np.abs(got.astype(np.int16) - want).max())
    assert err <= 1, f"ô design ở góc lệch màu khai báo {err}/255 (được {got.mean(0)}, muốn {want})"
    assert float(got.std(0).max()) <= 0.5, (
        f"ô design ĐẶC có vân (std {got.std(0).max():.2f}) — grain đang được rải LÊN TRÊN design")

    # Chứng minh phép trên không tầm thường: cùng ô đó trên bản sạch đã bị vignette kéo tối.
    dark = _corner_px(clean).reshape(-1, 3).astype(np.int16)
    assert int(np.abs(dark - want).max()) > 60, (
        "vignette không đủ mạnh ở ô kiểm — phép thử thứ tự không chứng minh được gì")


# =================================================================================================
# GATE 5 — KHỔ XUẤT: `maxLongEdge` VÀ FULL QUALITY
# =================================================================================================


def test_gate5_max_long_edge_resizes_and_full_quality_is_bit_identical() -> None:
    """
    `maxLongEdge` đi qua đúng quy ước CẠNH DÀI sẵn có của engine, và vắng mặt = Full quality.

    Bẫy của đợt đo đường xuất (31/07): "cạnh dài" không phải "chiều rộng" — ảnh demo dọc thì cạnh
    dài là CHIỀU CAO. Phép thử này chỉ đúng nếu code cũng hiểu như vậy.
    """
    full = _render(_tmp() / "g5_full")
    ref = _sha(Path(full["output"]))
    fh, fw = int(full["height"]), int(full["width"])

    for key, val in (("maxLongEdge=None", None), ("thiếu maxLongEdge", "SKIP"),
                     ("maxLongEdge=0", 0)):
        extra = {} if val == "SKIP" else {"maxLongEdge": val}
        r = _render(_tmp() / f"g5_{key[:6]}", settings_extra=extra)
        assert _sha(Path(r["output"])) == ref, f"{key} phải là Full quality, sha đã đổi"

    for le in (600, 900):
        r = _render(_tmp() / f"g5_{le}", settings_extra={"maxLongEdge": le})
        assert max(r["width"], r["height"]) == le, (
            f"maxLongEdge={le} ra khổ {r['width']}×{r['height']} — cạnh dài không khớp")
        # Tỉ lệ khung phải giữ trong một pixel làm tròn.
        assert abs(r["width"] / r["height"] - fw / fh) < 0.005, "thu nhỏ làm méo tỉ lệ khung"

    # Khổ đích LỚN HƠN ảnh: không được phóng to — người dùng chọn "Vừa" không phải để nhận một
    # file to hơn bản gốc mà mờ hơn.
    r = _render(_tmp() / "g5_big", settings_extra={"maxLongEdge": max(fh, fw) * 3})
    assert (r["height"], r["width"]) == (fh, fw), "maxLongEdge lớn hơn ảnh đã phóng ảnh lên"


# =================================================================================================
# GATE 6 — ALPHA THẲNG, KHÔNG NHÂN SẴN
# =================================================================================================


def test_gate6_alpha_is_straight_not_premultiplied() -> None:
    """
    Dải alpha = 128 màu trắng trên nền xám 0.2 phải ra 0.6, không phải 1.0.

    Công thức nhân sẵn (`base·(1−a) + rgb`) cho pixel ĐẶC kết quả y hệt công thức thẳng — nên
    một bộ kiểm chỉ nhìn ô đặc sẽ ĐẠT với cả hai. Sai chỉ lộ ở vùng bán trong suốt, tức bóng
    đổ và biên khử răng cưa của chữ: chúng sáng gấp đôi. Đo ở đây bằng số chứ không bằng mắt.
    """
    base = np.full((64, 96, 3), 0.2, np.float32)
    lay = np.zeros((64, 96, 4), np.uint8)
    lay[16:48, 16:80, :3] = 255
    lay[16:48, 16:80, 3] = 128
    out = design.over(base.copy(), lay)
    a = 128 / 255.0
    want = 0.2 * (1 - a) + 1.0 * a
    got = float(out[32, 48, 0])
    assert abs(got - want) < 1e-4, (
        f"alpha bán trong suốt cho {got:.4f}, công thức THẲNG đòi {want:.4f} "
        f"(công thức nhân sẵn cho {0.2 * (1 - a) + 1.0:.4f})")
    # Ngoài dải: không đổi một bit.
    assert float(np.abs(out[:8] - base[:8]).max()) == 0.0

    # Và phép dò `looks_premultiplied` phải nhận ra lớp nhân sẵn.
    pre = lay.copy()
    pre[..., :3] = (pre[..., :3].astype(np.float32) * (pre[..., 3:4] / 255.0)).astype(np.uint8)
    assert design.looks_premultiplied(pre), "không nhận ra lớp đã nhân sẵn alpha"
    assert not design.looks_premultiplied(lay), "báo nhầm lớp alpha thẳng là nhân sẵn"


# =================================================================================================
# GATE 7 — PNG NỀN TRONG SUỐT: LOGO KHÔNG ĐƯỢC BIẾN MẤT (R4)
# =================================================================================================


def test_gate7_alpha_union_keeps_logo_over_punched_background() -> None:
    """
    `max(alpha_chủ_thể, alpha_design)` — không có nó thì logo trên vùng nền đã đục BIẾN MẤT.

    Cơ chế của lỗi: ảnh tách nền có alpha = 0 ở mọi chỗ không phải người. Logo đặt ở góc rơi
    đúng vào đó. Kênh MÀU đã có logo, nhưng kênh alpha vẫn nói "rỗng", nên mọi trình xem bỏ
    phần màu ấy đi. File mở ra: ảnh tách nền đẹp, không logo, không thông báo lỗi nào.

    Đo ở cấp hàm chứ không qua `render_file`: nhánh trong suốt cần model matting và một ảnh
    có chủ thể tách được — phụ thuộc đó không thuộc về phép thử này.
    """
    sub = np.zeros((64, 96), np.uint8)
    sub[8:40, 8:40] = 255                      # "chủ thể" ở góc trên-trái
    lay = np.zeros((64, 96, 4), np.uint8)
    lay[44:60, 60:90, :3] = 200
    lay[44:60, 60:90, 3] = 255                 # logo ở góc dưới-phải, ngoài chủ thể

    merged = design.alpha_union(sub, lay)
    assert int(merged[50, 70]) == 255, "logo ngoài chủ thể vẫn bị alpha 0 nuốt mất"
    assert int(merged[20, 20]) == 255, "alpha chủ thể bị lớp design xoá"
    assert int(merged[5, 5]) == 0, "hợp nhất alpha làm đục cả vùng không ai đụng tới"
    # `amount` phải kéo cả alpha hợp nhất, nếu không "design mờ 50%" vẫn đục đặc lỗ nền.
    half = design.alpha_union(sub, lay, 0.5)
    assert 126 <= int(half[50, 70]) <= 128, f"amount không kéo alpha hợp nhất: {half[50, 70]}"


# =================================================================================================
# GATE 8 — CHI PHÍ
# =================================================================================================

#: Ngưỡng ms trên mỗi megapixel cho phép alpha-over. Đo được 1317 ms ở 44.76 MP trên M1 Pro
#: đang bận = 29.4 ms/MP. Ngưỡng 60 để không đổ vì máy khác chậm hơn hai lần, nhưng vẫn bắt
#: được ca thật sự hỏng (bỏ chia dải, đổi sang vòng lặp Python, ép kiểu thừa) — những thứ đó
#: làm chậm 5–50 lần chứ không phải 2.
MS_PER_MP_MAX = 60.0
#: Ngưỡng cho đường KHÔNG design. Hai hàm mới phải là no-op thật sự, không phụ thuộc khổ ảnh.
NOOP_US_MAX = 20.0


def test_gate8_costs_nothing_when_unused_and_stays_linear_when_used() -> None:
    """Hai con số: giá phải trả khi KHÔNG dùng (≈0), và giá khi dùng (tuyến tính theo MP)."""
    # ── không dùng ────────────────────────────────────────────────────────────────────────
    big = np.zeros((2400, 1600, 3), np.float32)
    photo, settings = {"path": "x", "params": {}}, {}
    n = 2000
    t0 = time.perf_counter()
    for _ in range(n):
        o, a = pipeline._fit_export(big, None, pipeline._export_long_edge(settings))
        o, a, info = pipeline._design_stage(photo, settings, o, a)
    us = (time.perf_counter() - t0) / n * 1e6
    assert o is big and a is None and info == {}, "đường không-design đã đụng vào mảng ảnh"
    assert us < NOOP_US_MAX, f"đường không-design tốn {us:.1f} µs/lượt (trần {NOOP_US_MAX})"

    # ── có dùng ───────────────────────────────────────────────────────────────────────────
    lay = _make_layer(2400, 1600)
    base = np.full((2400, 1600, 3), 0.5, np.float32)
    design.over(base.copy(), lay)                      # lượt làm ấm, không tính
    ts = []
    for _ in range(3):
        b = base.copy()
        t0 = time.perf_counter()
        design.over(b, lay)
        ts.append((time.perf_counter() - t0) * 1000)
    mp = 2400 * 1600 / 1e6
    per_mp = float(np.median(ts)) / mp
    print(f"        · over(): {np.median(ts):.1f} ms @ {mp:.2f} MP = {per_mp:.1f} ms/MP")
    print(f"        · đường không-design: {us:.2f} µs/lượt")
    assert per_mp < MS_PER_MP_MAX, f"alpha-over tốn {per_mp:.1f} ms/MP (trần {MS_PER_MP_MAX})"


# =================================================================================================
# GATE 9 — NẠP LỚP: HỎNG ỒN ÀO, KHÔNG KÉO MÉO
# =================================================================================================


def test_gate9_load_layer_refuses_wrong_aspect_and_missing_alpha() -> None:
    """
    Lệch tỉ lệ khung ⇒ NÉM LỖI, không kéo cho vừa.

    Kéo cho vừa thì file vẫn ra, ảnh vẫn đẹp, chỉ có logo méo vài phần trăm — và không ai
    phát hiện. Ném lỗi thì hộp thoại Xuất nói ra và người dùng biết app đang hiểu sai khung.
    Dung sai ±0.5% là để chịu được phần app phải ĐOÁN: xoay tự do cắt vào hộp nội tiếp và
    làm tròn nửa pixel.
    """
    p_ok = _tmp() / "g9_ok.png"
    core.imwrite(p_ok, _make_layer(400, 600))
    lay = design.load_layer(p_ok, (200, 300))                 # cùng tỉ lệ, thu một nửa
    assert lay.shape == (200, 300, 4), f"khổ sau nạp sai: {lay.shape}"

    # Lệch 0.4% — trong dung sai, phải qua.
    core.imwrite(p_ok, _make_layer(400, 602))
    design.load_layer(p_ok, (400, 600))

    p_bad = _tmp() / "g9_bad.png"
    core.imwrite(p_bad, _make_layer(400, 700))                # lệch 16.7%
    try:
        design.load_layer(p_bad, (400, 600))
        raise AssertionError("tỉ lệ lệch 16.7% vẫn được nạp — lớp bị kéo méo im lặng")
    except ValueError as exc:
        assert "Tỉ lệ" in str(exc), f"ném đúng loại lỗi nhưng không nói vì sao: {exc}"

    p_rgb = _tmp() / "g9_rgb.png"
    core.imwrite(p_rgb, np.zeros((400, 600, 3), np.uint8))
    try:
        design.load_layer(p_rgb, (400, 600))
        raise AssertionError("PNG 3 kênh (mất alpha) vẫn được nạp — sẽ xoá trắng ảnh")
    except ValueError as exc:
        assert "RGBA" in str(exc)


def test_gate9b_resize_does_not_grow_a_dark_halo() -> None:
    """
    Co giãn lớp KHÔNG được bịa màu đen ở rìa — phép thử của `design._resize_rgba`.

    Bắt được bằng cách đo, không phải bằng mắt: một ô TRẮNG ĐẶC trên nền trong suốt, thu một
    nửa. Pixel rỗng trong PNG mang rgb = (0,0,0) vì mã hoá phải ghi một cái gì đó, không phải
    vì nó đen. Nội suy thẳng trên alpha-thẳng trộn cái (0,0,0) ấy vào ⇒ biên ô trắng ra xám.
    Nhân sẵn trước khi nội suy thì pixel rỗng đóng góp 0 vào cả tử lẫn mẫu và biên vẫn trắng.

    Sai số này dày đúng một pixel nên không ai chụp màn hình báo bug được — nhưng nó có mặt ở
    MỌI biên của MỌI layer, và ở nhánh đường lui §4 (phóng ≤2×) thì nó dày gấp đôi.
    """
    # Biên ở 101/299 chứ không phải 100/300: với khổ đích 300 thì 100·0.75 = 75 chẵn, mọi
    # biên rơi đúng ranh giới pixel nguyên và `INTER_AREA` không sinh MỘT pixel bán trong
    # suốt nào — phép thử tự vô hiệu hoá mình mà vẫn "ĐẠT". Đã sập đúng như vậy hai lần khi
    # viết bộ này. Với 101/299 thì có 596 pixel biên và cách sai kéo chúng xuống 16/255.
    n = 400
    lay = np.zeros((n, n, 4), np.uint8)
    lay[101:299, 101:299, :3] = 255
    lay[101:299, 101:299, 3] = 255
    p = _tmp() / "g9b.png"
    core.imwrite(p, lay, [cv2.IMWRITE_PNG_COMPRESSION, 1])

    m = n * 3 // 4
    got = design.load_layer(p, (m, m))
    edge = got[..., 3]
    band = (edge > 8) & (edge < 248)                # đúng vành khử răng cưa
    assert band.any(), "thu một nửa mà không sinh pixel biên nào — phép thử vô hiệu"
    rgb_on_band = got[..., :3][band]
    assert int(rgb_on_band.min()) >= 250, (
        f"biên ô TRẮNG bị kéo xuống {int(rgb_on_band.min())}/255 — quầng đen do nội suy "
        f"trên alpha thẳng")

    # Đối chứng: cách sai cho ra đúng cái quầng đó, nên ngưỡng trên không phải may mắn.
    naive = cv2.resize(lay, (m, m), interpolation=cv2.INTER_AREA)
    nb = (naive[..., 3] > 8) & (naive[..., 3] < 248)
    assert int(naive[..., :3][nb].min()) < 200, "cách sai không tái hiện được lỗi"


# =================================================================================================
# GATE 10 — ĐƯỜNG LUI CHIA DẢI (§4 mức 1)
# =================================================================================================


def test_gate10_band_fallback_reassembles_exactly() -> None:
    """
    N dải xếp dọc phải cho ĐÚNG tấm liền — mất mát 0, không phải "gần đúng".

    Đây là nhánh sẽ chạy thật trên bản Tauri (WKWebView có trần canvas thấp hơn Chromium và
    CHƯA ĐO), nên nó phải có phép thử riêng chứ không phải một ghi chú "phòng xa".
    """
    h, w, nb = 480, 320, 4
    whole = _make_layer(h, w)
    paths: list[str | Path] = []
    for i in range(nb):
        p = _tmp() / f"g10_b{i}.png"
        core.imwrite(p, whole[i * (h // nb):(i + 1) * (h // nb)], [cv2.IMWRITE_PNG_COMPRESSION, 1])
        paths.append(p)
    got = design.stack_bands(paths, (h, w))
    assert got.shape == whole.shape
    assert int(np.abs(got.astype(np.int16) - whole.astype(np.int16)).max()) == 0, \
        "ghép dải không trùng bit tấm liền"

    try:
        design.stack_bands(paths[:3], (h, w))
        raise AssertionError("thiếu một dải vẫn ghép — ảnh sẽ ngắn 25% mà không ai báo")
    except ValueError as exc:
        assert "cao" in str(exc)


# =================================================================================================
# GATE 11 — DESIGN NẰM TRÊN KHUNG ĐÃ CROP (A.4, nửa sau)
# =================================================================================================


def test_gate11_layer_is_sized_to_the_cropped_frame() -> None:
    """
    Sau khi cắt, lớp design phải khớp khung ĐÃ CẮT — lớp khổ ảnh gốc phải bị TỪ CHỐI.

    Nếu không có ràng buộc này thì mọi ảnh có crop sẽ nhận logo đặt theo toạ độ của một khung
    không còn tồn tại, và vì `cv2.resize` không bao giờ từ chối, nó sẽ trông "hơi lệch" chứ
    không hỏng — loại lỗi không ai báo bug được.
    """
    uncropped_h, uncropped_w = _frame_hw()
    crop = {**PARAMS, "crop": {"rect": [0.1, 0.05, 0.55, 0.9]}}
    r = _render(_tmp() / "g11_probe", params=crop)
    ch, cw = int(r["height"]), int(r["width"])
    assert (ch, cw) != (uncropped_h, uncropped_w), "hộp cắt không đổi khổ — chọn rect khác"

    ok = _layer_file(ch, cw, "g11_ok.png")
    r2 = _render(_tmp() / "g11_ok", params=crop, design_doc={"path": str(ok)})
    assert r2.get("design") is True, "lớp đúng khổ khung đã cắt lại không được dán"

    bad = _layer_file(uncropped_h, uncropped_w, "g11_bad.png")
    try:
        _render(_tmp() / "g11_bad", params=crop, design_doc={"path": str(bad)})
        raise AssertionError("lớp dựng theo khung CHƯA cắt vẫn được nạp — logo sẽ lệch chỗ")
    except ValueError as exc:
        assert "Tỉ lệ" in str(exc)


TESTS = [
    ("bất biến", "gate1_no_design_bit_identical",
     test_gate1_no_design_is_bit_identical_to_pre_design_code),
    ("bất biến", "gate3_every_off_switch_clean", test_gate3_every_off_switch_yields_the_clean_file),
    ("ghép", "gate2_outside_mask_untouched", test_gate2_outside_design_mask_is_untouched_to_the_bit),
    ("ghép", "gate4_above_vignette_grain_color",
     test_gate4_design_sits_above_vignette_grain_and_color),
    ("ghép", "gate6_alpha_straight", test_gate6_alpha_is_straight_not_premultiplied),
    ("ghép", "gate7_alpha_union_r4", test_gate7_alpha_union_keeps_logo_over_punched_background),
    ("khổ", "gate5_max_long_edge",
     test_gate5_max_long_edge_resizes_and_full_quality_is_bit_identical),
    ("khổ", "gate11_cropped_frame", test_gate11_layer_is_sized_to_the_cropped_frame),
    ("nạp", "gate9_load_layer_refuses", test_gate9_load_layer_refuses_wrong_aspect_and_missing_alpha),
    ("nạp", "gate9b_resize_no_dark_halo", test_gate9b_resize_does_not_grow_a_dark_halo),
    ("nạp", "gate10_band_fallback", test_gate10_band_fallback_reassembles_exactly),
    ("chi phí", "gate8_cost", test_gate8_costs_nothing_when_unused_and_stays_linear_when_used),
]


def main() -> int:
    ok = True
    print(f"ảnh nguồn: {SRC_NAME} thu về cạnh dài {TEST_LONG_EDGE}")
    try:
        for group, name, fn in TESTS:
            t0 = time.time()
            try:
                fn()
                print(f"  ĐẠT  [{group}] {name}  ({time.time() - t0:.1f}s)")
            except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
                ok = False
                print(f"  HỎNG [{group}] {name}: {type(exc).__name__}: {exc}")
    finally:
        if _TMP is not None:
            shutil.rmtree(_TMP, ignore_errors=True)
    print("=" * 72)
    print(("ĐẠT" if ok else "HỎNG") + f" {len(TESTS)} case · "
          f"{len({g for g, _, _ in TESTS})} nhóm")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
