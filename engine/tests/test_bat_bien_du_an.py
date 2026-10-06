#!/usr/bin/env python3
"""
BẤT BIẾN TOÀN DỰ ÁN — phần còn sống của `check.py` gốc (nghỉ hưu 23/09), chạy trong lưới test thật.

    engine/.venv/bin/python -m pytest engine/tests/test_bat_bien_du_an.py -q

`check.py` gom «mọi bất biến đã phải trả giá để tìm ra» nhưng không gate nào chạy nó từ 11/08, và
nhóm ENGINE/SEGMENTER của nó chỉ BỎ QUA vì đòi ảnh `prototype/proxy/` không còn tồn tại. Ở đây ảnh
proxy được dựng tại chỗ từ ảnh demo (cạnh dài 1600, JPEG 86).
Mỗi mục tương ứng một lỗi đã thật sự xảy ra; ngưỡng giữ nguyên như bản gốc:

  MODEL      sổ giấy phép (models/ ⊆ MODEL_SPECS) · hai model nền đúng vỏ VÀ nạp được thật;
  SEGMENTER  6 lớp · mask đúng khổ ảnh vào · chịu ảnh dị dạng · lớp 3 phủ lõi da mặt ≥ 0,90 ·
             lớp 3 nằm trong oval+0,25 IPD ≥ 0,75 · mask đứng yên khi đổi đèn (IoU > 0,90);
  ENGINE     preset rỗng = ảnh gốc (preview · đường xuất · ảnh không mặt) · preset đầy trên ảnh không
             mặt không sập · không sửa ảnh vào · mọi giá trị trong [0,1] · chạy hai lần trùng bit ·
             preset đầy PHẢI đổi ảnh (mẫu số của các phép tỉ lệ) · không rò ra ngoài hộp mặt ·
             master_amount thu tuyến tính · bóp mặt bất biến độ phân giải (< 25 % hiệu ứng);
  MASK       mask da đến từ model, không phải đường dự phòng hình học;
  JSON       thân response dùng allow_nan=False · auto.analyze không sinh NaN trên ảnh đen trắng;
  TUNING     schema đủ nhãn/nhóm/help, khoảng đúng chiều, mặc định trong khoảng, giá trị rác kẹp
             về ĐÚNG biên;
  CẶP GIỮ TAY `READY_PREFIX` Rust ↔ Python.

LUẬT LƯỚI KIỂM CỦA KHO — trước nằm ở đầu `check.py`; gate trong `app/scripts` trích nó bằng đúng tên
này, test engine gọi gọn «luật lưới kiểm». MỘT PHÉP THỬ KHÔNG THỂ TRƯỢT THÌ TỆ HƠN KHÔNG CÓ PHÉP THỬ,
ba dạng đã bắt được:
  1. MẪU SỐ BẰNG 0 — mọi phép «lệch x % của hiệu ứng» ĐẠT khi hiệu ứng = 0: bắt mẫu số phải LỚN HƠN
     nền nhiễu của chính phép đo (cả hai đo từ ảnh đang chạy, không phải hằng số dò tay);
  2. TẬP RỖNG — `not extra`, `min(xs) > k` ĐẠT khi danh sách rỗng: kiểm số phần tử TRƯỚC nội dung,
     «không đo được gì» là TRƯỢT;
  3. MỤC BIẾN MẤT — thoát sớm làm cả nhóm phép phía sau không bao giờ chạy mà bảng vẫn «ĐẠT HẾT»:
     bỏ qua thì bỏ qua có TÊN và có ĐẾM (ở đây: mỗi mục một case pytest, `skip` có lý do).

KHÔNG chuyển (và vì sao): «khớp preview ↔ export» (dựng 44,8 MP, bàn đo `bench/compare_quality.py`;
cổng cùng khổ là check:motcua) · hai mục CHI PHÍ đếm lời gọi ONNX (nay LaMa/RestoreFormer cũng là
ONNX nên phép đếm hết nghĩa; lượt segmenter lười ở `test_retouch_foundation.py`) · năm mục hai-app và
tsc FastCut (kho FastCut riêng đã gộp vào app; tsc của app ở `npm run typecheck`).
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

import bootstrap as B  # noqa: E402
from retouch import auto as AU  # noqa: E402
from retouch import landmarks as LM  # noqa: E402
from retouch import masks as MK  # noqa: E402
from retouch import pipeline as PL  # noqa: E402
from retouch import reshape as R  # noqa: E402
from retouch.params import ReshapeParams, RetouchParams, preset_for  # noqa: E402
from retouch.tuning import EngineTuning  # noqa: E402

ROOT = ENGINE.parent
PHOTOS = ROOT / "Demo" / "Ảnh Raw demo"
#: Bốn ảnh làm «proxy» — cùng số tấm của bộ proxy gốc.
PROXY_SRC = ("demo_train_1.JPG", "demo_train_26.JPG", "demo_train_12.JPG", "BCPP_03062026_L3_8.JPG")
SEG_CLASSES, SEG_FACE_SKIN = 6, 3
SEG_CORE_COVER, SEG_OVAL_INSIDE = 0.90, 0.75


@pytest.fixture(scope="module")
def proxies(tmp_path_factory) -> list[Path]:
    """Ảnh proxy 1600 px, JPEG 86 — dựng một lần cho cả file."""
    out = tmp_path_factory.mktemp("proxy")
    ra = []
    for ten in PROXY_SRC:
        src = PHOTOS / ten
        if not src.exists():
            pytest.skip(f"thiếu ảnh demo {src}")
        im = cv2.imread(str(src))
        h, w = im.shape[:2]
        k = 1600 / max(h, w)
        im = cv2.resize(im, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
        p = out / f"{src.stem}_before.jpg"
        cv2.imwrite(str(p), im, [cv2.IMWRITE_JPEG_QUALITY, 86])
        ra.append(p)
    return ra


# ── MODEL ─────────────────────────────────────────────────────────────────────────────────────

def test_so_giay_phep_model():
    """models/ đi thẳng vào bản cài: file nào không có tên trong `MODEL_SPECS` là file chưa duyệt
    giấy phép (bootstrap không tải nó, không code nào gọi nó, nhưng nó vẫn được đóng gói)."""
    known = {s.file.name for s in B.MODEL_SPECS}
    assert B.NON_COMMERCIAL_OK <= known, "quyết định phi-thương-mại ghi cho file không ship"
    extra = sorted(p.name for p in B.MODELS.glob("*") if p.is_file() and p.name not in known
                   and not p.name.startswith("."))
    assert not extra, f"models/ có file LẠ (chưa duyệt giấy phép): {extra}"


def test_hai_model_nen_dung_vo_va_nap_duoc():
    """`verify_model` chỉ đọc 64 byte đầu và dung lượng — file đúng vỏ mà ruột hỏng vẫn qua; nên
    phải NẠP THẬT (landmarker qua đúng cửa app đi, segmenter bằng MediaPipe)."""
    for spec in (B.LANDMARKER, B.SEGMENTER):
        assert B.verify_model(spec) is None, f"{spec.file.name}: {B.verify_model(spec)}"
    LM.detect(np.full((64, 64, 3), 128, np.uint8))
    _segmenter()


# ── SEGMENTER ─────────────────────────────────────────────────────────────────────────────────

_SEG: dict = {}


def _segmenter():
    if "s" not in _SEG:
        from mediapipe.tasks import python as mpp
        from mediapipe.tasks.python import vision
        _SEG["s"] = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
            base_options=mpp.BaseOptions(model_asset_path=str(B.SEGMENTER.file)),
            running_mode=vision.RunningMode.IMAGE,
            output_category_mask=True, output_confidence_masks=True))
    return _SEG["s"]


def _seg(img_bgr):
    """BGR uint8 → (bản đồ lớp Y NGUYÊN như model trả, số confidence mask). KHÔNG reshape ở đây:
    reshape ném trước khi phép so khổ kịp chạy, và phép so thành hằng số True."""
    import mediapipe as mp
    rgb = np.ascontiguousarray(cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB))
    r = _segmenter().segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
    return r.category_mask.numpy_view(), len(r.confidence_masks)


def _dung_kho(view, h: int, w: int) -> bool:
    return view.ndim >= 2 and view.size == h * w and int(view.shape[0]) == h and int(view.shape[1]) == w


def test_segmenter_sau_lop_va_dung_kho():
    v1, n = _seg(np.full((1600, 1067, 3), 128, np.uint8))
    v2, _ = _seg(np.full((600, 900, 3), 128, np.uint8))
    assert n == SEG_CLASSES, f"{n} lớp (cần 6: nền/tóc/da người/da mặt/quần áo/khác)"
    assert _dung_kho(v1, 1600, 1067) and _dung_kho(v2, 600, 900), \
        f"model trả {tuple(v1.shape)} / {tuple(v2.shape)} — mask phải theo khổ ảnh vào"


def test_segmenter_chiu_anh_di_dang():
    """Ảnh dải mỏng có thật (crop hỏng, panorama cắt dở); `np.squeeze` từng làm mất chiều."""
    hong = []
    for shape in ((1, 1), (1, 500), (500, 1), (32, 32)):
        vw, _ = _seg(np.full(shape + (3,), 128, np.uint8))
        if not _dung_kho(vw, *shape):
            hong.append(f"{shape}→{tuple(vw.shape)}")
    assert not hong, ", ".join(hong)


def _ball(r: int):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def test_lop3_la_da_mat_va_dung_yen_khi_doi_den(proxies):
    """Lớp 3 phủ LÕI da mặt (oval co 0,15 IPD, trừ mắt/mày/môi, dưới đường mắt) ≥ 0,90; nằm trong
    oval+0,25 IPD ≥ 0,75; và IoU của lớp 3 dưới ba biến thể đèn (WB lạnh · đen trắng · −2,5 stop)
    > 0,90 — hộp YCrCb cố định cho 0,000–0,556 trên đúng phép đo này."""
    covers, insides, ious, loi = [], [], [], []
    for p in proxies:
        im = cv2.imread(str(p))
        hh, ww = im.shape[:2]
        view, _ = _seg(im)
        assert _dung_kho(view, hh, ww)
        base = view.reshape(hh, ww) == SEG_FACE_SKIN
        faces = LM.detect(im)
        if not faces:
            loi.append(f"{p.stem}: không dò ra mặt")
        else:
            f = faces[0]
            oval = np.zeros((hh, ww), np.uint8)
            cv2.fillPoly(oval, [np.round(f.oval).astype(np.int32)], 255)
            grown = cv2.dilate(oval, _ball(max(1, int(round(f.ipd * 0.25))))) > 0
            feat = np.zeros((hh, ww), np.uint8)
            for key in ("eye_l", "eye_r", "brow_l", "brow_r", "lips"):
                pts = f.regions.get(key)
                if pts is not None and len(pts) >= 3:
                    cv2.fillPoly(feat, [np.round(pts).astype(np.int32)], 255)
            feat = cv2.dilate(feat, _ball(max(1, int(round(f.ipd * 0.05))))) > 0
            inner = cv2.erode(oval, _ball(max(1, int(round(f.ipd * 0.15))))) > 0
            _, gv = MK.canonical_grid((hh, ww), f)
            core = inner & (~feat) & (gv > 0.0)
            if core.sum() >= 256 and base.sum() >= 1:
                covers.append(float((base & core).sum()) / float(core.sum()))
                insides.append(float((base & grown).sum()) / float(base.sum()))
            else:
                loi.append(f"{p.stem}: lõi {int(core.sum())}px / lớp3 {int(base.sum())}px")
        for v in (np.clip(im * np.array([1.55, 1.0, 0.72]), 0, 255).astype(np.uint8),
                  cv2.cvtColor(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR),
                  np.clip(im * 0.18, 0, 255).astype(np.uint8)):
            vv, _ = _seg(v)
            b = vv.reshape(hh, ww) == SEG_FACE_SKIN
            u = int((base | b).sum())
            ious.append(float((base & b).sum()) / u if u else 1.0)
    assert covers and not loi, "; ".join(loi) or "không đo được lõi nào"
    assert min(covers) >= SEG_CORE_COVER, f"lớp 3 phủ lõi da mặt {min(covers):.3f}–{max(covers):.3f}"
    assert min(insides) >= SEG_OVAL_INSIDE, f"lớp 3 trong oval {min(insides):.3f}–{max(insides):.3f}"
    assert min(ious) > 0.90, f"IoU đổi đèn {min(ious):.3f}–{max(ious):.3f}"


# ── ENGINE ────────────────────────────────────────────────────────────────────────────────────

@pytest.fixture(scope="module")
def phien(proxies):
    s = PL.session_for(proxies[0])
    full = s.render(preset_for("female"))
    return s, full


def test_preset_rong_tra_anh_goc(phien):
    s, _ = phien
    d = float(np.abs(s.render(RetouchParams()) - s.bgr).max()) * 255
    assert d < 0.01, f"preview: max|Δ| {d:.6f}/255"
    # ĐƯỜNG XUẤT gọi `apply()` trần (quality exact, faces/caches None — nhánh tự dựng mask): một bước
    # chạy vô điều kiện chỉ ở nhánh này thì preview sạch mà file giao cho khách bẩn.
    dc = float(np.abs(PL.apply(s.bgr, RetouchParams(), s.t) - s.bgr).max()) * 255
    assert dc < 0.01, f"đường xuất: max|Δ| {dc:.6f}/255"


def test_anh_khong_mat(phien):
    """Ảnh phong cảnh / chụp lưng: preset rỗng trả đúng từng pixel; preset đầy không sập, không NaN."""
    s, _ = phien
    flat = np.full((512, 700, 3), 0.42, np.float32)
    dn = float(np.abs(PL.apply(flat, RetouchParams(), s.t) - flat).max()) * 255
    assert dn < 0.01, f"preset rỗng trên ảnh không mặt: max|Δ| {dn:.6f}/255"
    nf = PL.apply(flat, preset_for("female"), s.t)
    assert np.isfinite(nf).all() and nf.min() >= 0 and nf.max() <= 1, f"[{nf.min():.3f}, {nf.max():.3f}]"


def test_khong_sua_anh_vao_mien_gia_tri_va_tat_dinh(phien):
    s, full = phien
    keep = s.bgr.copy()
    a = s.render(preset_for("female"))
    b = s.render(preset_for("female"))
    assert np.array_equal(keep, s.bgr), "pipeline sửa ảnh đầu vào (cần bản gốc để blend master_amount)"
    assert full.min() >= 0 and full.max() <= 1, f"[{full.min():.3f}, {full.max():.3f}]"
    assert np.array_equal(a, b), "chạy hai lần không ra bit giống hệt"


def test_preset_day_doi_anh_khong_ro_va_master_tuyen_tinh(phien):
    """Preset đầy PHẢI đổi ảnh ≥ 1/255 — không thì mọi phép «lệch x % của hiệu ứng» chia cho 0 và
    ĐẠT vô nghĩa. Rồi: 0 rò ra ngoài hộp cắt mặt; master_amount 50 = trộn tuyến tính 50/50."""
    s, full = phien
    bgr = s.bgr
    fx = float(np.abs(full - bgr).max()) * 255
    assert fx >= 1.0, f"preset đầy chỉ đổi {fx:.3f}/255 — engine không làm gì"
    assert s.faces, "landmarker không dò ra mặt trên ảnh chân dung"
    box = PL._crop_for(bgr.shape[:2], s.faces[0], s.t)
    m = np.ones(bgr.shape[:2], bool)
    m[box[0], box[1]] = False
    assert m.any(), "hộp cắt phủ trọn khung — không còn pixel nào để đo rò"
    leak = float(np.abs(full - bgr)[m].max()) * 255
    assert leak < 1e-6, f"rò {leak:.6f}/255 ra ngoài hộp mặt"
    p2 = preset_for("female")
    p2.master_amount = 50.0
    e = float(np.abs(s.render(p2) - (bgr * 0.5 + full * 0.5)).max()) * 255
    assert e < 0.01, f"master_amount 50 lệch trộn tuyến tính {e:.6f}/255"


def test_bop_mat_bat_bien_do_phan_giai():
    """Warp là bước DUY NHẤT lấy mẫu lại pixel: lệch theo độ phân giải thì ảnh xuất có HÌNH khuôn
    mặt khác ảnh vừa duyệt. Hai cỡ 1600/3200 (IPD trong dải app thật dùng), trừ nền resample;
    hiệu ứng phải vượt nền, và phần lệch còn lại < 25 % hiệu ứng."""
    src = sorted(PHOTOS.glob("*.JPG"))
    if not src:
        pytest.skip("không có ảnh demo")
    subject = src[min(1, len(src) - 1)]
    rp = ReshapeParams()
    rp.jaw_l = rp.jaw_r = -55
    rp.v_shape_l = rp.v_shape_r = -45
    t = PL._tuning()

    def _warp(img):
        fc = LM.detect(img, oval_points=t.oval_points)
        assert fc, f"không dò ra mặt trên {subject.name}"
        return R.warp(img, fc[0], rp, t, MK.MaskCache(img, fc[0], t))

    lo0 = PL._load(subject, 1600)[0]
    hi0 = PL._load(subject, 3200)[0]
    lo, hi = _warp(lo0), _warp(hi0)
    sz = (lo.shape[1], lo.shape[0])
    hi_s = cv2.resize(hi, sz, interpolation=cv2.INTER_AREA)
    hi0_s = cv2.resize(hi0, sz, interpolation=cv2.INTER_AREA)
    noise = float(np.abs(hi0_s - lo0).mean()) * 255
    raw = float(np.abs(hi_s - lo).mean()) * 255
    eff = float(np.abs(lo - lo0).mean()) * 255
    assert eff > noise, f"hiệu ứng {eff:.3f}/255 không vượt nền resample {noise:.3f}/255"
    pct = max(0.0, raw - noise) / eff * 100
    assert pct < 25, f"lệch {pct:.0f}% của hiệu ứng (hiệu ứng {eff:.3f} > nền {noise:.3f})"


# ── MASK ──────────────────────────────────────────────────────────────────────────────────────

def test_mask_da_den_tu_model(phien):
    """`masks.skin` bọc model trong try/except và lặng lẽ lùi về đường hình học: mask da thật phải
    KHÁC đường dự phòng (so từng bit, không ngưỡng) — trùng nghĩa là model không được dùng."""
    s, _ = phien
    mc = s.caches[0]
    geo = MK.MaskCache(mc.bgr, mc.face, mc.t)
    geo._cache["parse"] = None
    geo._cache["field"] = None
    assert not np.array_equal(mc.skin, geo.skin), "mask da TRÙNG đường dự phòng hình học"


# ── JSON ──────────────────────────────────────────────────────────────────────────────────────

def _floats(o, path: str = ""):
    if isinstance(o, dict):
        for k, v in o.items():
            yield from _floats(v, f"{path}.{k}")
    elif isinstance(o, (list, tuple)):
        for i, v in enumerate(o):
            yield from _floats(v, f"{path}[{i}]")
    elif isinstance(o, float) or type(o).__name__.startswith("float"):
        yield path, float(o)


def test_than_response_khong_nan():
    """Một NaN trong JSON là JSON.parse của UI ném và mất TOÀN BỘ response — thân response phải
    dựng bằng `json.dumps(..., allow_nan=False)` (neo vào LỜI GỌI, không vào chuỗi trong file)."""
    src = (ENGINE / "server" / "service.py").read_text(encoding="utf-8")
    assert re.search(r"json\.dumps\((?:[^()]|\([^()]*\))*allow_nan\s*=\s*False", src)


def test_auto_khong_sinh_nan_tren_anh_den_trang(proxies):
    im = cv2.imread(str(proxies[0]))
    gray = cv2.cvtColor(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR).astype(np.float32) / 255.0
    t = PL._tuning()
    fs = LM.detect(gray)
    assert fs, "không dò ra mặt trên bản đen trắng — ảnh đơn sắc sẽ mất cả nhóm chân dung"
    vals = list(_floats(AU.analyze(gray, fs[0], MK.MaskCache(gray, fs[0], t), t)))
    bad = [f"{p}={v}" for p, v in vals if not np.isfinite(v)]
    assert vals and not bad, f"{len(bad)}/{len(vals)} trường không hữu hạn: {bad[:3]}"


# ── TUNING ────────────────────────────────────────────────────────────────────────────────────

def test_schema_tuning():
    """Control Center vẽ TỪ schema và ghi thẳng file tuning từ ô nhập: thiếu nhãn/help là núm vô
    danh; giá trị rác không kẹp về ĐÚNG biên là engine chạy với bán kính vô lý."""
    schema = EngineTuning.schema()
    assert schema
    assert not [k["key"] for k in schema if not k["label"] or not k["group"]]
    assert not [k["key"] for k in schema if not k["help"]]
    assert not [k["key"] for k in schema if k["min"] >= k["max"]]
    oob = [k["key"] for k in schema
           for x in (k["default"] if isinstance(k["default"], list) else [k["default"]])
           if not (k["min"] <= x <= k["max"])]
    assert not oob, oob
    EngineTuning.from_dict({"rác": 1})
    off = []
    for k in schema:
        key, lo, hi = k["key"], k["min"], k["max"]
        is_list = k["kind"] == "list"
        n_el = len(k["default"]) if is_list else 1
        for want, raw in ((hi, hi + 1e6), (lo, lo - 1e6)):
            got = getattr(EngineTuning.from_dict({key: [raw] * n_el if is_list else raw}), key)
            vals = list(got) if isinstance(got, (tuple, list)) else [got]
            exp = int(round(want)) if isinstance(k["default"], int) else want
            if any(abs(float(v) - float(exp)) > 1e-6 for v in vals):
                off.append(f"{key}: {raw:g}→{got} (biên {want:g})")
    assert not off, "; ".join(off[:5])


# ── CẶP HẰNG SỐ GIỮ TAY ───────────────────────────────────────────────────────────────────────

def test_ready_prefix_rust_python():
    """Rust đọc stdout của Python để biết cổng: lệch một ký tự là app đứng ở màn hình chờ vĩnh
    viễn, không lỗi, không log."""
    py = (ENGINE / "server" / "service.py").read_text(encoding="utf-8")
    rs = (ROOT / "app" / "src-tauri" / "src" / "lib.rs").read_text(encoding="utf-8")
    a = re.search(r'print\(f?"([A-Z_]+) ', py)
    b = re.search(r'READY_PREFIX[^=]*=\s*"([A-Z_]+)\s*"', rs)
    assert a and b and a.group(1) == b.group(1), \
        f"python={a and a.group(1)!r} rust={b and b.group(1)!r}"


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
