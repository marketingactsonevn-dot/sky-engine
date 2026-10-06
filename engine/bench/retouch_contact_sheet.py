#!/usr/bin/env python3
"""
Corpus QA và contact sheet cho Hybrid Retouch Analyzer.

Chỉ đọc ảnh nguồn. Mọi output vào `bench/reports/retouch_phase1/<timestamp>/`; crop 100% được
lưu riêng, không resize và không ghi đè nguồn.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Any

import cv2
import numpy as np


ENGINE = Path(__file__).resolve().parents[1]
ROOT = ENGINE.parent
CORPUS = Path(__file__).resolve().parent / "corpus"
MANIFEST = CORPUS / "manifest.json"
REPORTS = Path(__file__).resolve().parent / "reports" / "retouch_phase1"
sys.path.insert(0, str(ENGINE))

from retouch import (  # noqa: E402
    analyzer, blemish, core, landmarks, masks, params, pipeline, strayhair, tuning, wrinkle,
)

sys.path.insert(0, str(Path(__file__).resolve().parent))
from compare_quality import compare_quality  # noqa: E402


def _entries(include_holdout: bool = False) -> list[dict[str, Any]]:
    data = json.loads(MANIFEST.read_text(encoding="utf-8"))
    rows = [
        e for e in data.get("entries", [])
        if e.get("evidence") == "real"
        and e.get("detect", {}).get("ok")
        and (include_holdout or e.get("split") != "holdout")
        and (CORPUS / e["path"]).exists()
    ]
    return sorted(rows, key=lambda e: e["id"])


def select_entries(max_images: int = 24, include_holdout: bool = False) -> list[dict[str, Any]]:
    """
    Greedy tất định: ưu tiên thêm skin tone, pose, studio và tóc che mặt chưa có trong tập chọn.

    Không dùng random seed. Thêm file vào corpus không làm thứ tự giữa các ID cũ đổi.
    """
    pool = _entries(include_holdout)
    chosen: list[dict[str, Any]] = []
    seen_skin: set[str] = set()
    seen_pose: set[str] = set()
    seen_hair: set[str] = set()
    have_studio = False

    while pool and len(chosen) < max(1, int(max_images)):
        def score(e):
            tags = e.get("tags", {})
            skin = str(tags.get("skin_tone", "unknown"))
            pose = str(tags.get("pose", "unknown"))
            occ = set(tags.get("occlusion", []) or [])
            hair = sorted(occ & {"bangs", "hair_one_side", "hair_on_jaw"})
            value = 0
            if e.get("source") == "studio" and not have_studio:
                value += 100
            if skin != "unknown" and skin not in seen_skin:
                value += 40
            if pose != "unknown" and pose not in seen_pose:
                value += 28
            if any(x not in seen_hair for x in hair):
                value += 18
            if e.get("split") == "validation":
                value += 3
            return value

        best = max(pool, key=lambda e: (score(e), tuple(-ord(c) for c in e["id"])))
        pool.remove(best)
        chosen.append(best)
        tags = best.get("tags", {})
        seen_skin.add(str(tags.get("skin_tone", "unknown")))
        seen_pose.add(str(tags.get("pose", "unknown")))
        seen_hair.update(set(tags.get("occlusion", []) or [])
                         & {"bangs", "hair_one_side", "hair_on_jaw"})
        have_studio = have_studio or best.get("source") == "studio"
    return chosen


def _load(path: Path, long_edge: int = 900) -> np.ndarray:
    raw = core.imread(str(path))
    if raw is None:
        raise FileNotFoundError(path)
    h, w = raw.shape[:2]
    if max(h, w) > long_edge:
        s = long_edge / max(h, w)
        raw = cv2.resize(raw, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA)
    return core.to_float(raw)


def _crop_parts(image: np.ndarray, face, t, p=None):
    # `p` đi thẳng vào `_crop_for`: preset combined bật neck nên hộp phải là hộp ĐÁY-NỚI
    # (fs_neck_pad), nếu không mọi thước đo cổ ở dưới lại đo trên hộp cụt như trước 31/07.
    box = pipeline._crop_for(image.shape[:2], face, t, p)
    sub, sub_face = pipeline._crop(image, face, box)
    return box, sub, sub_face, masks.MaskCache(sub, sub_face, t)


def _full_map(shape: tuple[int, int], box, value: np.ndarray) -> np.ndarray:
    out = np.zeros(shape, np.float32)
    out[box] = value
    return out


def _combined_params(recipe_version: int = params.PIPELINE_VERSION_CURRENT) -> params.RetouchParams:
    if recipe_version not in params.PIPELINE_VERSIONS:
        raise ValueError(f"Unsupported corpus recipe version: {recipe_version}")
    p = params.RetouchParams(pipeline_version=recipe_version)
    p.blemish.stray_hair = 80.0
    p.blemish.blemish_amount = 60.0
    for name in (
        "forehead", "eleven_lines", "eye_wrinkles", "nasal", "smile_line_l",
        "smile_line_r", "cheek", "marionette", "perioral", "neck",
    ):
        setattr(p.wrinkle, name, 45.0)
    p.skin.freq_sep = 35.0
    # Không trộn Skin Softening vào bài kiểm bảo toàn dải cao: nó cố ý giảm vi tương phản.
    # Frequency Separation mới là solver cần chứng minh giữ texture trong phase Cleanup này.
    p.skin.skin_softening = 0.0
    p.skin.grain_match = False
    return p


def _texture_energy(image: np.ndarray, region: np.ndarray, ipd: float) -> float:
    gray = cv2.cvtColor(np.asarray(image, np.float32), cv2.COLOR_BGR2GRAY)
    sigma = max(0.8, float(ipd) * 0.008)
    low = cv2.GaussianBlur(gray, (0, 0), sigma, borderType=cv2.BORDER_REPLICATE)
    high = gray - low
    sample = high[region]
    return float(np.sqrt(np.mean(sample * sample))) if sample.size else 0.0


# ═══ HỢP ĐỒNG TEXTURE THEO TẦNG (TAY-A15, chốt 26/09 — `WS-RETOUCH.md` §4.3) ═══════════════════════════
# Sàn KHÔNG đổi (0,92 mặt · 0,85 cổ); đổi CHỖ ĐO — xoá nếp chủ đích làm giảm vân ĐÚNG chỗ nó được giao, nên chấm
# vân trên cả lõi da ẢNH CUỐI là phạt chính việc người dùng yêu cầu (8/24 rows went red that way). Ba tầng:
#   ① TRƯỚC xoá nếp: cùng công thức, riêng các thanh nếp = 0 — mọi bước KHÔNG chủ đích xoá nếp (mụn, tóc con, tách
#     tần số…) vẫn chịu sàn 0,92/0,85 trên toàn lõi. Không lấy ảnh chụp giữa chuỗi: `_portrait` chạy tách tần số SAU
#     bước nếp, chụp «trước bước nếp» là bỏ sót đúng phần mất vân không chủ đích.
#   ② ẢNH CUỐI, NGOÀI mặt nạ sửa chủ đích: cùng sàn; và vùng bảo vệ tóc/mí/biên (ngoài mặt nạ, ngoài vùng vá tóc
#     con chủ đích) cũng sàn 0,92.
#   ③ TRONG mặt nạ: độ giảm dải nếp — BÁO, không phải cổng.
# MẶT NẠ = bản đồ lực mà `wrinkle.reduce` nhân vào ảnh, k = soft0 · wsub (ridge × vùng thanh, cùng đầu vào pipeline
# đã đưa cho nó — `_mat_na_nep`). KHÔNG cả mặt, KHÔNG suy từ pixel đã đổi (chia theo pixel đổi là tự
# khẳng định). Nở 3σ của thước vân để dải cao-tần quanh mép mặt nạ không bị tính là «ngoài».
SAN_TEXTURE = 0.92
SAN_TEXTURE_CO = 0.85


def _mat_na_nep(bat: tuple) -> np.ndarray:
    """k = soft0 · wsub (0..1, khổ mảnh cắt) từ ĐÚNG bộ đầu vào pipeline đã gọi `wrinkle.reduce` — `bat` do
    `_evaluate` nghe lén lời gọi ấy. Chỉ phần tần-số: lớp LaMa chưa được dựng lại ở đây ⇒ nổ to khi nó có thể đổi
    pixel — thanh > 50 (`lama_co_tac_dung`), hoặc đuôi bản 1 (`lama_dung_cho=False`: lớp LaMa dựng cả ở ≤ 50)."""
    bgr, f, wp, t, mc, editable, hair, kw = bat
    k = np.zeros(bgr.shape[:2], np.float32)
    assert not wrinkle.lama_co_tac_dung(wp), "lớp LaMa của nếp đang bật — mặt nạ chưa gồm ô LaMa"
    assert not (kw.get("lama", True) and not kw.get("lama_dung_cho", False)), \
        "đuôi LaMa bản 1 (lama_dung_cho=False) — mặt nạ chưa gồm ô LaMa"
    w = wrinkle._weights(wp, mc, editable)
    y0, y1, x0, x1 = wrinkle._work_box(f, bgr.shape[:2])
    wsub = w[y0:y1, x0:x1]
    if not np.any(wsub > 1e-3):
        return k
    active = tuple(sorted(fld for fld in wrinkle.SLIDER_REGIONS if float(getattr(wp, fld, 0.0)) > 0.0))
    lop = wrinkle._lop_tan_so(np.ascontiguousarray(bgr, np.float32), f, t, mc, active,
                              (y0, y1, x0, x1), wsub, hair, False)
    if lop is not None:
        ny0, ny1, nx0, nx1, soft0 = lop[:5]
        k[y0 + ny0:y0 + ny1, x0 + nx0:x0 + nx1] = soft0 * wsub[ny0:ny1, nx0:nx1]
    return k


def _vung_bao_ve(sub_face, mc) -> np.ndarray:
    """Tóc/mí/biên trên mảnh cắt: vành mí (0,06 IPD quanh đa giác mắt) · dải chân tóc (±0,03 IPD quanh lớp hair của
    segmenter, sát da) · biên mềm của mask da (0,05–0,95)."""
    ipd = float(sub_face.ipd)
    h, w = mc.shape

    def _no(m: np.ndarray, frac: float) -> np.ndarray:
        r = max(1, round(frac * ipd))
        return cv2.dilate(m.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))) > 0

    mi = np.zeros((h, w), bool)
    for ten in ("eye_l", "eye_r"):
        mat = np.zeros((h, w), np.uint8)
        cv2.fillPoly(mat, [np.rint(sub_face.regions[ten]).astype(np.int32).reshape(-1, 1, 2)], 1)
        mi |= _no(mat > 0, 0.06) & (mat == 0)
    da = mc.skin
    bien = (da > 0.05) & (da < 0.95)
    toc = np.zeros((h, w), bool)
    field = mc.seg_field
    if field is not None:
        hair = cv2.resize(np.asarray(field.hair, np.float32), (w, h), interpolation=cv2.INTER_LINEAR) > 0.5
        toc = _no(hair, 0.03) & _no(~hair, 0.03) & _no(da > 0.05, 0.03)   # nở(tóc) ∧ ¬co(tóc), sát da
    return mi | bien | toc


def texture_stage_metrics(image: np.ndarray, pre: np.ndarray, after: np.ndarray, mat_na: np.ndarray,
                          skin_core: np.ndarray, neck_core: np.ndarray, bao_ve: np.ndarray, ipd: float) -> dict:
    """Ba tầng của hợp đồng (khối chú thích trên). Hàm THUẦN trên ảnh khung đầy — đối chứng dương/âm gọi thẳng.

    Vùng rỗng/quá mỏng (< 0,02 IPD²) ⇒ None + số pixel (CHƯA ĐO, không phải «giữ hoàn hảo»); riêng cổ giữ luật cũ
    (không thấy cổ ⇒ 1,0 kèm số pixel)."""
    san_px = 0.02 * float(ipd) ** 2
    sigma = max(0.8, float(ipd) * 0.008)
    r = int(np.ceil(3.0 * sigma))
    ngoai = ~(cv2.dilate((mat_na > 0.02).astype(np.uint8),
                         cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))) > 0)

    def giu(out: np.ndarray, vung: np.ndarray, rong=None):
        n = int(vung.sum())
        if n < san_px:
            return rong, n
        return float(_texture_energy(out, vung, ipd) / max(_texture_energy(image, vung, ipd), 1e-8)), n

    m: dict[str, Any] = {}
    m["texture_keep_truoc_nep"], m["texture_truoc_nep_px"] = giu(pre, skin_core)
    m["neck_texture_keep_truoc_nep"], m["neck_truoc_nep_px"] = giu(pre, neck_core, 1.0)
    m["texture_keep_ngoai_mat_na"], m["texture_ngoai_mat_na_px"] = giu(after, skin_core & ngoai)
    m["neck_texture_keep_ngoai_mat_na"], m["neck_ngoai_mat_na_px"] = giu(after, neck_core & ngoai, 1.0)
    m["texture_keep_bao_ve"], m["texture_bao_ve_px"] = giu(after, bao_ve & ngoai)
    # Độ phủ mặt nạ (đã nở) trên lõi da — để người đọc thấy mặt nạ KHÔNG phải cả mặt.
    m["mat_na_phu_loi_da"] = float((skin_core & ~ngoai).sum() / max(int(skin_core.sum()), 1))
    # ③ Dải nếp (DoG 0,008–0,03 IPD, kênh sáng) trong lõi mặt nạ — BÁO.
    loi = (mat_na > 0.25) & (skin_core | neck_core)
    m["mat_na_nep_px"] = int(loi.sum())
    if m["mat_na_nep_px"] >= san_px:
        def dai(x):
            g = cv2.cvtColor(np.asarray(x, np.float32), cv2.COLOR_BGR2GRAY)
            d = (cv2.GaussianBlur(g, (0, 0), sigma, borderType=cv2.BORDER_REPLICATE)
                 - cv2.GaussianBlur(g, (0, 0), 0.03 * float(ipd), borderType=cv2.BORDER_REPLICATE))[loi]
            return float(np.sqrt(np.mean(d * d)))
        m["nep_giam_trong_mat_na"] = 1.0 - dai(after) / max(dai(image), 1e-8)
    else:
        m["nep_giam_trong_mat_na"] = None
    # ③b Dải LỖ CHÂN LÔNG (cao tần, cùng `_texture_energy` σ 0,008 IPD) trong lõi mặt nạ — BÁO, không phải cổng (rà soát
    # vòng 1 sau 3.4): `wrinkle.reduce` chỉ trừ dải nếp, dải cao để nguyên, nên số này tụt là mờ quá tay ngay trong vùng
    # sửa chủ đích — vùng không cổng nào khác nhìn. Khoá có chữ «texture» ⇒ tự vào biên nhận `corpus_gate_failures`.
    m["texture_keep_trong_mat_na"], m["texture_trong_mat_na_px"] = giu(after, loi)
    return m


def corpus_gate_failures(rows: list[dict]) -> list[dict]:
    """Report every failing row/metric. Sàn texture giữ nguyên, đo THEO TẦNG (khối chú thích trên); None ⇒ đỏ
    (vùng đo rỗng là CHƯA ĐO, không phải đạt). `texture_keep`/`neck_texture_keep` cũ (lõi da ảnh cuối, gồm cả vùng
    xoá nếp chủ đích) còn trong row để so với số cũ — không còn là cổng."""
    checks = (
        ("default_identity", lambda x: x == 0.0, 0.0),
        ("finite_range", lambda x: x is True, True),
        ("outside_mask", lambda x: x <= 1.0 / 255.0, 1.0 / 255.0),
        ("protected_leak_p99", lambda x: x <= 1.0 / 255.0, 1.0 / 255.0),
        ("texture_keep_truoc_nep", lambda x: x is not None and x >= SAN_TEXTURE, SAN_TEXTURE),
        # Original neck floor: the sampled region overlaps the treated folds (face core is
        # much broader). Keep 0.85, never substitute the face floor or relax either one.
        ("neck_texture_keep_truoc_nep", lambda x: x is not None and x >= SAN_TEXTURE_CO, SAN_TEXTURE_CO),
        ("texture_keep_ngoai_mat_na", lambda x: x is not None and x >= SAN_TEXTURE, SAN_TEXTURE),
        ("neck_texture_keep_ngoai_mat_na", lambda x: x is not None and x >= SAN_TEXTURE_CO, SAN_TEXTURE_CO),
        ("texture_keep_bao_ve", lambda x: x is not None and x >= SAN_TEXTURE, SAN_TEXTURE),
        ("resolution_iou_raw", lambda x: x >= 0.85, 0.85),
        ("resolution_iou_1px", lambda x: x >= 0.90, 0.90),
    )
    return [{"id": row["id"], "metric": key, "value": row[key], "limit": limit,
             **{k: v for k, v in row.items() if "texture" in k or k.startswith(("mat_na", "nep_"))}}
            for row in rows for key, passes, limit in checks if not passes(row[key])]


def _iou(a: np.ndarray, b: np.ndarray) -> float:
    union = np.logical_or(a, b).sum()
    if union == 0:
        return 1.0
    return float(np.logical_and(a, b).sum() / union)


def _iou_1px(a: np.ndarray, b: np.ndarray) -> float:
    """IoU có đúng một pixel dung sai biên; raw IoU vẫn được báo riêng."""
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    da = cv2.dilate(a.astype(np.uint8), kernel) > 0
    db = cv2.dilate(b.astype(np.uint8), kernel) > 0
    return _iou(da, db)


def _evaluate(entry: dict[str, Any], render: bool = False,
              *, recipe_version: int = params.PIPELINE_VERSION_CURRENT) -> dict[str, Any]:
    started = time.perf_counter()
    path = CORPUS / entry["path"]
    image = _load(path)
    t = tuning.EngineTuning()
    faces = landmarks.detect(image, oval_points=t.oval_points)
    if not faces:
        raise AssertionError(f"NO_SOURCE:face:{entry['id']}")
    face = faces[0]
    p = _combined_params(recipe_version)
    # Hộp theo preset COMBINED (neck=45 > 0 ⇒ đáy nới fs_neck_pad) — mọi mask/analysis/thước
    # đo của row này sống trên hộp đó. Riêng lời gọi preset RỖNG bên dưới dùng hộp GỐC:
    # guard lệch-hộp trong `pipeline.apply` tự dựng cache đúng hộp cho nó (trả một lần
    # analyze thêm mỗi row — giá của việc đo default_identity ĐÚNG như production).
    box, sub, sub_face, mc = _crop_parts(image, face, t, p)
    # Head tóc con ĐÚNG bản công thức đang đo (bản ≥ 8: nhánh trán nối khe) — cả khổ 1× lẫn khổ 2× bên dưới.
    noi_khe = recipe_version >= params.PIPELINE_VERSION_BAN_8
    analysis = analyzer.analyze(mc.bgr, sub_face, t, mc, noi_khe=noi_khe)

    blank = params.RetouchParams(pipeline_version=recipe_version)
    default = pipeline.apply(image, blank, t, faces=[face], caches=[mc])
    # Nghe lén đúng lời gọi `wrinkle.reduce` của lượt render này — đầu vào của mặt nạ sửa chủ đích (`_mat_na_nep`).
    bat: list[tuple] = []
    reduce_that = wrinkle.reduce

    def _nghe(bgr, f, wp, tt, m, editable=None, hair=None, **kw):
        bat.append((np.array(bgr, np.float32, copy=True), f, wp, tt, m, editable, hair, kw))
        return reduce_that(bgr, f, wp, tt, m, editable=editable, hair=hair, **kw)

    wrinkle.reduce = _nghe
    try:
        after = pipeline.apply(image, p, t, faces=[face], caches=[mc])
    finally:
        wrinkle.reduce = reduce_that
    if len(bat) != 1:
        raise AssertionError(f"bắt được {len(bat)} lời gọi wrinkle.reduce (cần đúng 1) — mặt nạ chủ đích không dựng được")
    mat_na = _full_map(image.shape[:2], box, _mat_na_nep(bat[0]))
    # Tầng ①: cùng công thức, riêng các thanh nếp = 0.
    p_truoc = _combined_params(recipe_version)
    p_truoc.wrinkle = params.WrinkleParams()
    pre = pipeline.apply(image, p_truoc, t, faces=[face], caches=[mc])

    # Ba đường riêng cho contact sheet, dùng cùng analysis và cùng source crop.
    bp = params.BlemishParams(blemish_amount=60.0)
    blemish_sub = blemish.remove(
        sub, sub_face, bp, t, mc,
        spots=list(analysis.spots), editable=analysis.editable)
    wp = params.WrinkleParams(**{
        name: 45.0 for name in (
            "forehead", "eleven_lines", "eye_wrinkles", "nasal", "smile_line_l",
            "smile_line_r", "cheek", "marionette", "perioral", "neck",
        )
    })
    wp_full = params.RetouchParams(pipeline_version=recipe_version, wrinkle=wp)
    wp_full.skin.grain_match = False
    wrinkle_only = pipeline.apply(image, wp_full, t, faces=[face], caches=[mc])
    hair_sub = strayhair.remove(sub, sub_face, 80.0, analysis.stray_hair)

    def paste(value):
        out = image.copy()
        out[box] = value
        return out

    blemish_only = paste(blemish_sub)
    hair_only = paste(hair_sub)
    editable = _full_map(image.shape[:2], box, analysis.editable)
    protected = _full_map(image.shape[:2], box, analysis.protected)
    hair_mask = _full_map(image.shape[:2], box, analysis.stray_hair)
    # Tóc bay NGOÀI mảnh cắt do `pipeline` vá bằng nhánh nền ở khung đầy đủ; nó không nằm trong
    # `analysis` (hợp đồng analyzer khoá theo khổ mảnh cắt) nên phải cộng vào vùng hoạt động ở
    # đây, nếu không gate `outside_mask` sẽ tính chính vùng vá hợp lệ đó là rò rỉ ra ngoài mask.
    # `hair_pixels`/`hair_coverage` vẫn đo ĐÚNG head của analyzer để số cũ so được với số mới.
    frame_hair, frame_findings = strayhair.background_frame(image, face, mc)
    hair_all = (hair_mask if frame_hair is None
                else np.maximum(hair_mask, frame_hair))
    # Neck Wrinkles hoạt động NGOÀI mặt theo thiết kế (`masks.MaskCache.body_region` —
    # preset combined ở trên đặt neck=45): `analysis.editable` là hợp đồng DA MẶT của
    # analyzer nên không chứa cổ. Cộng miền cổ hợp lệ vào vùng hoạt động GIỐNG HỆT cách
    # tóc-bay-ngoài-mảnh-cắt được cộng ngay trên — không cộng thì gate `outside_mask`
    # đếm chính hiệu ứng thiết kế của slider neck là rò rỉ (đo 30/07: mở kẹp editable
    # cho cổ mà chưa sửa gate → 23/24 row đỏ). `editable_coverage` và các số đếm khác
    # vẫn đo ĐÚNG head analyzer như cũ để số cũ so được với số mới.
    neck_activity = _full_map(image.shape[:2], box, mc.body_region("neck"))
    activity = np.maximum(np.maximum(editable, hair_all), neck_activity)
    activity = cv2.dilate(
        (activity > 0.005).astype(np.uint8),
        cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))) > 0
    delta = np.max(np.abs(after - image), axis=2)
    outside = ~activity
    # Head `protected` của analyzer là `1 − editable` với editable là hợp đồng DA MẶT — nó
    # không mô hình miền cổ, nên miền hoạt động hợp lệ của Neck Wrinkles nằm trọn trong
    # `protected > 0.95` và p99 sẽ đo chính hiệu ứng thiết kế (đo 31/07: studio 0.0137,
    # ffhq_11715 0.0251 — toàn delta cổ). Loại đúng miền cổ hợp lệ, phần còn lại của gate
    # giữ nguyên: mống mắt, môi, tóc, phông vẫn bị canh như cũ.
    protected_core = (protected > 0.95) & (neck_activity <= 0.005)
    skin_core = editable > 0.50
    before_tex = _texture_energy(image, skin_core, face.ipd)
    after_tex = _texture_energy(after, skin_core, face.ipd)
    # ── GATE CHẤT LƯỢNG MIỀN BODY/CỔ ─────────────────────────────────────────────────────
    # Miền `body_region("neck")` được LOẠI khỏi protected_core và CỘNG vào activity ở trên —
    # tức hai gate cũ cố ý mù với nó. Không đo gì thêm thì miền này thành vùng vô luật: một
    # hồi quy kiểu blur-cả-cổ sẽ qua suite xanh. Thước cùng họ với texture_keep của mặt
    # (`_texture_energy`, cùng sigma 0.008·IPD) nhưng đo trên LÕI miền cổ (>0.50 — cùng
    # ngưỡng lõi với skin_core). Sàn diện tích 0.02 IPD²: dưới đó (ảnh không thấy cổ, mật độ
    # FFHQ crop sát cằm) mẫu RMS quá mỏng để nói lên điều gì — báo 1.0 và ghi rõ số pixel
    # để người đọc report biết là "không có miền" chứ không phải "giữ hoàn hảo".
    neck_core = neck_activity > 0.50
    # Vùng bảo vệ tóc/mí/biên, trừ vùng vá tóc con CHỦ ĐÍCH (head analyzer + nhánh nền — cùng `hair_all` ở trên).
    bao_ve = (_full_map(image.shape[:2], box, _vung_bao_ve(sub_face, mc).astype(np.float32)) > 0.5) & ~(
        cv2.dilate((hair_all > 0.05).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))) > 0)
    neck_px = int(neck_core.sum())
    neck_floor = 0.02 * float(face.ipd) ** 2
    if neck_px >= neck_floor:
        neck_keep = float(_texture_energy(after, neck_core, face.ipd)
                          / max(_texture_energy(image, neck_core, face.ipd), 1e-8))
    else:
        neck_keep = 1.0

    high = cv2.resize(
        sub, (sub.shape[1] * 2, sub.shape[0] * 2), interpolation=cv2.INTER_CUBIC)
    high_face = sub_face.scaled(2.0)
    high_mc = masks.MaskCache(high, high_face, t)
    high_analysis = analyzer.analyze(high_mc.bgr, high_face, t, high_mc, noi_khe=noi_khe)
    high_hair = cv2.resize(
        high_analysis.stray_hair, (sub.shape[1], sub.shape[0]),
        interpolation=cv2.INTER_AREA)
    hair_low_binary = analysis.stray_hair > 0.35
    hair_high_binary = high_hair > 0.35
    resolution_iou_raw = _iou(hair_low_binary, hair_high_binary)
    resolution_iou_1px = _iou_1px(hair_low_binary, hair_high_binary)

    caps = analysis.capabilities
    row = {
        "id": entry["id"], "recipe_version": recipe_version,
        "source": entry["source"],
        "path": str(path),
        "split": entry["split"],
        "tags": entry.get("tags", {}),
        "default_identity": float(np.max(np.abs(default - image))),
        "finite_range": bool(np.isfinite(after).all()
                             and float(after.min()) >= 0.0 and float(after.max()) <= 1.0),
        "outside_mask": float(delta[outside].max(initial=0.0)),
        "protected_leak_p99": (
            float(np.percentile(delta[protected_core], 99.0))
            if protected_core.any() else 0.0),
        "texture_keep": float(after_tex / max(before_tex, 1e-8)),
        **texture_stage_metrics(image, pre, after, mat_na, skin_core, neck_core, bao_ve, float(face.ipd)),
        "neck_texture_keep": neck_keep,
        "neck_region_px": neck_px,
        "resolution_iou_raw": resolution_iou_raw,
        "resolution_iou_1px": resolution_iou_1px,
        "hair_pixels": int((analysis.stray_hair > 0.35).sum()),
        "hair_coverage": float(analysis.stray_hair.mean()),
        "frame_hair_pixels": int((frame_hair > 0.35).sum()) if frame_hair is not None else 0,
        "frame_hair_strands": len(frame_findings),
        "editable_coverage": float(analysis.editable.mean()),
        "spots": len(analysis.spots),
        "capabilities": {
            "model": caps.model,
            "blemish": caps.blemish,
            "wrinkle": caps.wrinkle,
            "stray_hair": caps.stray_hair,
            "reason": caps.reason,
        },
        "ms": round((time.perf_counter() - started) * 1000.0, 1),
    }
    if render:
        row["_images"] = {
            "original": image,
            "blemish": blemish_only,
            "wrinkle": wrinkle_only,
            "hair": hair_only,
            "editable": editable,
            "protected": protected,
            # Lớp soi bằng mắt phải là mask THẬT SỰ được vá — gồm cả tóc bay ngoài mảnh cắt.
            "hair_mask": hair_all,
            "after": after,
            "difference": np.clip(np.abs(after - image) * 8.0, 0.0, 1.0),
            "face": face,
            # Đầu vào của `texture_stage_metrics` — đối chứng dương/âm trong test gọi lại hàm ấy trên chúng.
            "pre": pre, "mat_na_nep": mat_na, "skin_core": skin_core, "neck_core": neck_core, "bao_ve": bao_ve,
        }
    return row


def _coverage(entries: list[dict[str, Any]]) -> dict[str, int]:
    return {
        "skin_tone": len({
            e.get("tags", {}).get("skin_tone")
            for e in entries if e.get("tags", {}).get("skin_tone") not in (None, "unknown")
        }),
        "pose": len({
            e.get("tags", {}).get("pose")
            for e in entries if e.get("tags", {}).get("pose") not in (None, "unknown")
        }),
        "studio": sum(e.get("source") == "studio" for e in entries),
        "hair_occlusion": sum(bool(
            set(e.get("tags", {}).get("occlusion", []) or [])
            & {"bangs", "hair_one_side", "hair_on_jaw"}) for e in entries),
    }


def _u8(image: np.ndarray) -> np.ndarray:
    return core.to_u8(np.clip(image, 0.0, 1.0))


def _label(image: np.ndarray, text: str) -> np.ndarray:
    out = image.copy()
    cv2.rectangle(out, (0, 0), (out.shape[1], 34), (16, 17, 22), -1)
    cv2.putText(out, text, (10, 23), cv2.FONT_HERSHEY_SIMPLEX, 0.55,
                (235, 238, 244), 1, cv2.LINE_AA)
    return out


def _panel(image: np.ndarray, long_edge: int = 420) -> np.ndarray:
    h, w = image.shape[:2]
    s = long_edge / max(h, w)
    return cv2.resize(image, (max(1, round(w * s)), max(1, round(h * s))),
                      interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_LINEAR)


def _overlay(image: np.ndarray, mask: np.ndarray, color: tuple[int, int, int]) -> np.ndarray:
    out = image.copy()
    alpha = np.clip(mask, 0.0, 1.0)[..., None] * 0.62
    c = np.asarray(color, np.float32).reshape(1, 1, 3) / 255.0
    return out * (1.0 - alpha) + c * alpha


def _write_sheet(folder: Path, row: dict[str, Any]) -> None:
    images = row.pop("_images")
    original = images["original"]
    columns = [
        ("Original", original),
        ("Blemish", images["blemish"]),
        ("Wrinkle", images["wrinkle"]),
        ("Stray Hair", images["hair"]),
        ("Hair Mask", _overlay(original, images["hair_mask"], (255, 220, 0))),
        ("Protection", _overlay(original, images["protected"], (32, 32, 255))),
        ("After", images["after"]),
        ("Difference 8x", images["difference"]),
    ]
    panels = [_label(_u8(_panel(value)), name) for name, value in columns]
    height = max(x.shape[0] for x in panels)
    panels = [
        cv2.copyMakeBorder(x, 0, height - x.shape[0], 0, 0,
                           cv2.BORDER_CONSTANT, value=(16, 17, 22))
        for x in panels
    ]
    cv2.imwrite(str(folder / f"{row['id']}__sheet.jpg"),
                np.concatenate(panels, axis=1),
                [cv2.IMWRITE_JPEG_QUALITY, 94])

    # Crop 100%: không resize. Mỗi vùng có Original / After / Difference.
    face = images["face"]
    specs: list[tuple[str, np.ndarray, float]] = [
        ("cheek", face.from_canonical(np.array([[-0.60, 0.62]], np.float32))[0], 0.52),
        ("eye_brow", np.vstack((
            face.regions["eye_l"], face.regions["eye_r"],
            face.regions["brow_l"], face.regions["brow_r"])).mean(axis=0), 0.58),
        ("lips", face.regions["lips"].mean(axis=0), 0.42),
        ("hairline", face.from_canonical(np.array([[0.0, -0.72]], np.float32))[0], 0.62),
    ]
    n, labels, stats, cent = cv2.connectedComponentsWithStats(
        (images["hair_mask"] > 0.35).astype(np.uint8), 8)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] < 6:
            continue
        specs.append((f"hair_{i:02d}", cent[i], max(
            0.20, max(stats[i, cv2.CC_STAT_WIDTH], stats[i, cv2.CC_STAT_HEIGHT])
            / max(face.ipd, 1.0) * 0.72)))

    crop_dir = folder / "crops"
    crop_dir.mkdir(parents=True, exist_ok=True)
    contact_rows = []
    for name, center, size_ipd in specs:
        half = max(24, int(round(size_ipd * face.ipd)))
        x, y = int(round(float(center[0]))), int(round(float(center[1])))
        x0, x1 = max(0, x - half), min(original.shape[1], x + half)
        y0, y1 = max(0, y - half), min(original.shape[0], y + half)
        if x1 <= x0 or y1 <= y0:
            continue
        triplet = []
        for suffix, source in (
            ("original", original), ("after", images["after"]),
            ("diff8x", images["difference"]),
        ):
            crop = _u8(source[y0:y1, x0:x1])
            cv2.imwrite(str(crop_dir / f"{row['id']}__{name}__{suffix}.png"), crop)
            triplet.append(_label(crop, f"{name} · {suffix}"))
        rh = max(x.shape[0] for x in triplet)
        triplet = [
            cv2.copyMakeBorder(x, 0, rh - x.shape[0], 0, 0,
                               cv2.BORDER_CONSTANT, value=(16, 17, 22))
            for x in triplet
        ]
        contact_rows.append(np.concatenate(triplet, axis=1))
    if contact_rows:
        width = max(x.shape[1] for x in contact_rows)
        contact_rows = [
            cv2.copyMakeBorder(x, 0, 0, 0, width - x.shape[1],
                               cv2.BORDER_CONSTANT, value=(16, 17, 22))
            for x in contact_rows
        ]
        cv2.imwrite(str(folder / f"{row['id']}__crops.jpg"),
                    np.concatenate(contact_rows, axis=0),
                    [cv2.IMWRITE_JPEG_QUALITY, 94])


def _write_overviews(folder: Path, rows: list[dict[str, Any]],
                     page_size: int = 6) -> None:
    """Trang soi nhanh: Original / Hair Mask / After / Difference của mọi ảnh đã render."""
    selected_columns = (0, 4, 6, 7)
    page_rows: list[np.ndarray] = []
    page = 1

    def flush(items: list[np.ndarray], page_number: int) -> None:
        if not items:
            return
        width = max(x.shape[1] for x in items)
        padded = [
            cv2.copyMakeBorder(x, 0, 0, 0, width - x.shape[1],
                               cv2.BORDER_CONSTANT, value=(16, 17, 22))
            for x in items
        ]
        cv2.imwrite(str(folder / f"overview_{page_number:02d}.jpg"),
                    np.concatenate(padded, axis=0),
                    [cv2.IMWRITE_JPEG_QUALITY, 92])

    for row in rows:
        sheet = cv2.imread(str(folder / f"{row['id']}__sheet.jpg"))
        if sheet is None:
            continue
        panel_width = sheet.shape[1] // 8
        panels = [
            sheet[:, index * panel_width:(index + 1) * panel_width]
            for index in selected_columns
        ]
        panels = [_panel(x, 260) for x in panels]
        height = max(x.shape[0] for x in panels)
        panels = [
            cv2.copyMakeBorder(x, 0, height - x.shape[0], 0, 0,
                               cv2.BORDER_CONSTANT, value=(16, 17, 22))
            for x in panels
        ]
        contact = np.concatenate(panels, axis=1)
        cv2.rectangle(contact, (0, 0), (contact.shape[1], 28), (16, 17, 22), -1)
        cv2.putText(contact, row["id"], (8, 20), cv2.FONT_HERSHEY_SIMPLEX,
                    0.52, (255, 255, 255), 1, cv2.LINE_AA)
        page_rows.append(contact)
        if len(page_rows) == page_size:
            flush(page_rows, page)
            page_rows, page = [], page + 1
    flush(page_rows, page)


def evaluate_corpus(max_images: int = 24, *, write: bool = False,
                    include_holdout: bool = False,
                    recipe_version: int = params.PIPELINE_VERSION_CURRENT) -> dict[str, Any]:
    selected = select_entries(max_images, include_holdout)
    if not selected:
        raise AssertionError("NO_SOURCE:real_corpus")
    folder = None
    if write:
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        folder = REPORTS / stamp
        folder.mkdir(parents=True, exist_ok=False)

    rows = []
    for index, entry in enumerate(selected, 1):
        print(f"[{index:02d}/{len(selected):02d}] {entry['id']} · "
              f"{entry.get('tags', {}).get('skin_tone')} · "
              f"{entry.get('tags', {}).get('pose')}", flush=True)
        row = _evaluate(entry, render=write, recipe_version=recipe_version)
        if folder is not None:
            _write_sheet(folder, row)
        rows.append(row)
    if folder is not None:
        _write_overviews(folder, rows)

    report = {
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "recipe_version": recipe_version,
        "count": len(rows),
        "include_holdout": include_holdout,
        "coverage": _coverage(selected),
        "rows": rows,
    }
    if folder is not None:
        (folder / "report.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        report["report_dir"] = str(folder)
    return report


def quality_probe() -> dict[str, Any]:
    """Một ảnh FFHQ 1024 thật, ép preview 640 để quality gate có ý nghĩa."""
    rows = select_entries(8, include_holdout=False)
    source = next((e for e in rows if e.get("source") == "ffhq"), rows[0])
    p = params.preset_for("female")
    p.blemish.stray_hair = 80.0
    p.skin.grain_match = False
    return compare_quality(CORPUS / source["path"], p, preview_size=640)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--recipe-version", type=int, choices=params.PIPELINE_VERSIONS,
                    default=params.PIPELINE_VERSION_CURRENT)
    ap.add_argument("--max-images", type=int, default=24)
    ap.add_argument("--include-holdout", action="store_true")
    ns = ap.parse_args()
    report = evaluate_corpus(
        ns.max_images, write=True, include_holdout=ns.include_holdout, recipe_version=ns.recipe_version)
    print(json.dumps({
        "count": report["count"],
        "coverage": report["coverage"],
        "report_dir": report["report_dir"],
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
