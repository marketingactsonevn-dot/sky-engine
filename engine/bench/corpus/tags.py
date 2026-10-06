"""
Gán nhãn TỰ ĐỘNG cho ảnh corpus — dáng mặt, pose, biểu cảm, che khuất, điều kiện ảnh, tông da.

=================================================================================================
NGUYÊN TẮC: ĐO TRƯỚC, GÁN NHÃN SAU — VÀ NÓI RÕ NHÃN NÀO KHÔNG ĐO ĐƯỢC
=================================================================================================
`measure()` chỉ ĐO, trả về số thô. `label_all()` mới gán nhãn, và nó nhìn TOÀN BỘ corpus cùng
lúc. Tách hai bước vì hai loại đại lượng cần hai loại ngưỡng khác nhau:

  NGƯỠNG TUYỆT ĐỐI — dùng cho thứ có nghĩa vật lý độc lập với bộ ảnh:
      yaw/pitch/roll (độ), tỉ lệ dáng mặt (không thứ nguyên), độ hé miệng (theo IPD),
      góc ITA của tông da (độ, có định nghĩa trong y văn da liễu).

  NGƯỠNG THEO PHÂN VỊ CORPUS — dùng cho thứ chỉ có nghĩa khi SO SÁNH:
      độ nét, độ tương phản, độ nhướng mày, độ nheo mắt.
      Không có "độ nét tuyệt đối" nào đúng cho mọi máy ảnh. Đặt hằng số cứng ở đây là vi phạm
      trực tiếp luật 6 của repo: nó sẽ là hằng số của MỘT bộ ảnh.

  KHÔNG ĐO ĐƯỢC — và file này nói thẳng thay vì đoán:
      kính, mũ, tay che, sản phẩm che hàm, khuyên tai, makeup đậm.
      Không có model nào trong engine phát hiện được chúng. Nhãn để "unknown", `tag_source`
      ghi "unknown", và `manifest.coverage()` sẽ báo các ô đó còn trống. Ô trống thì lấp bằng
      ảnh tổng hợp (`synth.py`) hoặc bằng người gán tay (`labels-manual.json`) — cả hai cách
      đều được ghi lại là gì, không trộn lẫn với nhãn đo được.

CHE KHUẤT DO TÓC THÌ ĐO ĐƯỢC, và đó là loại quan trọng nhất cho engine này: chính rò-vào-tóc
là hỏng hóc đã đo được (temple_l 40%). Ba nhãn `bangs` / `hair_one_side` / `hair_on_jaw` đến
từ mask tóc của `segment.segment()`, không phải từ suy đoán.

=================================================================================================
QUY ƯỚC BÊN
=================================================================================================
`u` DƯƠNG = phía TRÁI CỦA NGƯỜI ĐƯỢC CHỤP (subject-left), khớp hậu tố `_l` của engine.
Mọi nhãn có hướng ở đây đều ghi rõ `subject_left` / `subject_right`, không bao giờ ghi "trái".
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from retouch import masks, segment                       # noqa: E402
from retouch.landmarks import Face                       # noqa: E402

DEG = 180.0 / np.pi


# =================================================================================================
# ĐO — không có ngưỡng nào ở đây
# =================================================================================================

def _oval_w(ff: masks.FaceFrame, v: float) -> float:
    """Bề rộng viền mặt ở độ cao `v` (IPD). Cộng hai nửa RIÊNG — mặt quay thì hai nửa khác nhau."""
    return ff.oval_u_at(v, "l") - ff.oval_u_at(v, "r")


def _shape_ratios(face: Face) -> dict:
    """
    Tỉ lệ dáng mặt, đo trong KHÔNG GIAN MẶT CHUẨN nên bất biến với tỉ lệ, xoay nghiêng, vị trí.

    Neo theo GIẢI PHẪU chứ không theo phần trăm chiều cao: gốc toạ độ chuẩn ĐÃ là trung điểm
    hai mắt, nên v=0 là đường mắt và mọi mốc khác đo được từ landmark thật. Neo theo phần trăm
    ("rộng ở 25% chiều cao") sẽ trượt ngay khi trán người này cao hơn người kia — đúng thứ mà
    phép phân loại dáng mặt cần phân biệt.
    """
    ff = masks.FaceFrame(face)
    v_top, v_chin = ff.oval_top, ff.oval_bottom
    v_brow = ff.brow_top
    v_lips = float(ff.lips_c[1])

    length = v_chin - v_top
    # trán: NGAY TRÊN chân mày; gò má: đường mắt; hàm (góc gonion): đường môi.
    fw = _oval_w(ff, v_brow - 0.10)
    cw = _oval_w(ff, 0.10)
    jw = _oval_w(ff, v_lips)
    mw = max(_oval_w(ff, v) for v in np.linspace(v_top, v_chin, 25))

    # Cằm: từ mép dưới môi tới đáy viền mặt.
    chin_len = v_chin - ff.lips_bottom
    chin_w = _oval_w(ff, v_chin - max(chin_len * 0.5, 0.05))

    # Lệch trái/phải: so |u| của viền mặt ở từng độ cao. Đây là bất đối xứng HÌNH HỌC của khuôn
    # mặt, KHÔNG phải của tư thế — nhưng mặt quay ngang cũng làm nó tăng, nên `label_all()` chỉ
    # tin con số này khi |yaw| nhỏ.
    vs = np.linspace(v_brow, v_chin - 0.15, 15)
    asym = float(np.mean([abs(ff.oval_u_at(v, "l") + ff.oval_u_at(v, "r")) for v in vs]) /
                 max(mw, 1e-6))

    return {
        "len_over_width": length / max(mw, 1e-6),
        "jaw_over_cheek": jw / max(cw, 1e-6),
        "forehead_over_jaw": fw / max(jw, 1e-6),
        "cheek_over_forehead": cw / max(fw, 1e-6),
        "chin_len_ipd": chin_len,
        "chin_w_over_jaw": chin_w / max(jw, 1e-6),
        "asym_ratio": asym,
        "face_width_ipd": mw,
        "face_len_ipd": length,
    }


def _expression(face: Face) -> dict:
    ff = masks.FaceFrame(face)
    p = face.pts
    ipd = max(float(face.ipd), 1e-6)

    def d(a: int, b: int) -> float:
        return float(np.linalg.norm(p[a] - p[b]) / ipd)

    # 13/14 = mép trong môi trên / dưới; 61/291 = hai khoé miệng (61 = phía subject-right).
    gap = d(13, 14)
    mouth_w = d(61, 291)
    uv = face.to_canonical(p[[61, 291, 0, 17]])
    corner_v = float(uv[:2, 1].mean())
    mid_v = float(uv[2:, 1].mean())
    # Cười: khoé miệng CAO hơn trung tuyến môi ⇒ v khoé nhỏ hơn v giữa. Chia cho bề rộng miệng
    # để khỏi lẫn với "miệng to" — đây là GÓC nhếch, không phải khoảng cách.
    smile = (mid_v - corner_v) / max(mouth_w, 1e-6)

    # Khe mắt: dùng landmark mí trên/dưới, chia cho bề ngang mắt cùng bên ⇒ tỉ số dạng EAR,
    # bất biến với tỉ lệ VÀ với việc mắt người này to hơn người kia.
    ear_l = d(386, 374) / max(d(362, 263), 1e-6)
    ear_r = d(159, 145) / max(d(33, 133), 1e-6)

    # Nhướng mày: khoảng cách chân mày ↔ mí trên, theo IPD.
    brow_gap = float(((ff.eye["l"][:, 1].min() - ff.brow["l"][:, 1].min()) +
                      (ff.eye["r"][:, 1].min() - ff.brow["r"][:, 1].min())) / 2)

    return {"mouth_gap_ipd": gap, "mouth_w_ipd": mouth_w, "smile_ratio": smile,
            "ear_mean": (ear_l + ear_r) / 2, "ear_l": ear_l, "ear_r": ear_r,
            "brow_gap_ipd": brow_gap}


def hair_alpha(bgr: np.ndarray) -> np.ndarray | None:
    """
    Mask tóc ở khổ ảnh gọi.

    PHẢI dùng `segment.segment()` chứ không phải `MaskCache.parse`: EasyPortrait chỉ có 8 lớp
    (nền / da / 2 mày / 2 mắt / môi / răng) và KHÔNG có lớp tóc. Đây là lý do `MaskCache.field`
    cố ý trả None khi `parse` dùng được — nhưng bộ đo này cần đúng cái lớp mà `parse` không có.
    """
    f = segment.segment(bgr)
    if f is None:
        return None
    h, w = bgr.shape[:2]
    return cv2.resize(f.hair, (w, h), interpolation=cv2.INTER_LINEAR)


def _occlusion(bgr: np.ndarray, face: Face, hair: np.ndarray | None) -> dict:
    """Che khuất DO TÓC — thứ duy nhất trong nhóm này đo được. Kính/mũ/tay: xem docstring đầu file."""
    if hair is None:
        return {}
    h, w = bgr.shape[:2]
    gu, gv = masks.canonical_grid((h, w), face)
    ff = masks.FaceFrame(face)
    hb = (hair > 0.5)

    def frac(sel: np.ndarray) -> float:
        n = int(sel.sum())
        return float((hb & sel).sum()) / n if n else 0.0

    inside = np.zeros((h, w), bool)
    cv2.fillPoly(inside.view(np.uint8), [np.round(face.oval).astype(np.int32)], 1)

    forehead = inside & (gv < ff.brow_top - 0.05) & (np.abs(gu) < 0.85)
    v_lo, v_hi = 0.05, float(ff.lips_c[1])
    cheek_l = inside & (gv > v_lo) & (gv < v_hi) & (gu > 0.25)
    cheek_r = inside & (gv > v_lo) & (gv < v_hi) & (gu < -0.25)

    # Đường hàm: dải HẸP ngay bên trong viền mặt, từ ngang môi xuống cằm. Tóc phủ ở đây là ca
    # khó nhất cho mọi slider gọt viền, nên nó xứng đáng có nhãn riêng.
    ring = np.zeros((h, w), np.uint8)
    cv2.polylines(ring, [np.round(face.oval).astype(np.int32)], True,
                  1, thickness=max(3, int(0.08 * face.ipd)))
    jaw_band = ring.astype(bool) & (gv > 0.6)

    return {"hair_forehead": frac(forehead), "hair_cheek_l": frac(cheek_l),
            "hair_cheek_r": frac(cheek_r), "hair_jawband": frac(jaw_band),
            "hair_area": float(hb.mean())}


def _blockiness(gray: np.ndarray) -> float:
    """
    Ước lượng nén JPEG: năng lượng gián đoạn TRÊN biên khối 8×8 so với trong lòng khối.

    1.0 = không thấy dấu khối. Càng lớn càng nén nặng. Đây là đại lượng tương đối — `label_all`
    dùng phân vị, không dùng ngưỡng cứng.
    """
    g = gray.astype(np.float32)
    dh = np.abs(np.diff(g, axis=1))
    on = dh[:, 7::8].mean() if dh.shape[1] > 8 else 0.0
    off_cols = [c for c in range(dh.shape[1]) if c % 8 != 7]
    off = dh[:, off_cols].mean() if off_cols else 1.0
    return float(on / max(off, 1e-6))


def _condition(bgr: np.ndarray, face: Face) -> dict:
    h, w = bgr.shape[:2]
    x0, y0, x1, y1 = face.bbox(0.15)
    x0, y0 = max(x0, 0), max(y0, 0)
    x1, y1 = min(x1, w), min(y1, h)
    crop = bgr[y0:y1, x0:x1]
    if crop.size == 0:
        crop = bgr

    lab = cv2.cvtColor(crop, cv2.COLOR_BGR2LAB)
    L = lab[:, :, 0].astype(np.float32) * (100.0 / 255.0)
    p5, p50, p95 = (float(np.percentile(L, q)) for q in (5, 50, 95))

    # ĐỘ NÉT PHẢI CHUẨN HOÁ THEO TỈ LỆ, không thì "ảnh to" luôn thắng "ảnh nét".
    # Đưa mọi khuôn mặt về cùng IPD = 150 px rồi mới đo variance của Laplacian; sau đó con số
    # so được giữa ảnh 1024² và ảnh 45 MP.
    k = 150.0 / max(float(face.ipd), 1e-6)
    small = cv2.resize(crop, (max(int(crop.shape[1] * k), 8), max(int(crop.shape[0] * k), 8)),
                       interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC)
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    sharp = float(cv2.Laplacian(gray, cv2.CV_32F).var())

    return {"L_p5": p5, "L_p50": p50, "L_p95": p95, "L_range": p95 - p5,
            "sharpness": sharp, "blockiness": _blockiness(gray),
            "ipd_over_short_edge": float(face.ipd) / max(min(h, w), 1),
            "face_area_frac": float((x1 - x0) * (y1 - y0)) / max(h * w, 1)}


def _ita(bgr: np.ndarray, face: Face, mc: masks.MaskCache) -> dict:
    """
    Góc ITA (Individual Typology Angle) — thang tông da chuẩn trong da liễu:
        ITA = atan((L* − 50) / b*) × 180/π
    Lấy TRUNG VỊ trên vùng chắc chắn là da, không lấy trung bình: một mảng cháy sáng hay một
    sợi tóc lọt vào sẽ kéo trung bình đi, trung vị thì không.
    """
    m = mc.skin > 0.7
    if m.sum() < 500:
        m = mc.oval > 0.7
    if m.sum() < 200:
        return {}
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
    L = lab[:, :, 0][m].astype(np.float32) * (100.0 / 255.0)
    b = lab[:, :, 2][m].astype(np.float32) - 128.0
    Lm, bm = float(np.median(L)), float(np.median(b))
    ita = float(np.arctan2(Lm - 50.0, max(bm, 1e-3)) * DEG)
    return {"L_skin": Lm, "b_skin": bm, "ita": ita}


def measure(bgr: np.ndarray, face: Face, mc: masks.MaskCache,
            hair: np.ndarray | None = None) -> dict:
    """Toàn bộ số đo thô của một ảnh. KHÔNG gán nhãn — xem `label_all`."""
    out: dict = {"yaw_deg": float(face.yaw * DEG), "pitch_deg": float(face.pitch * DEG),
                 "roll_deg": float(face.roll * DEG), "ipd_px": float(face.ipd)}
    for fn in (_shape_ratios, _expression):
        try:
            out.update(fn(face))
        except Exception as e:                       # một ảnh lạ không được làm hỏng cả lô
            out[f"err_{fn.__name__}"] = repr(e)
    try:
        out.update(_condition(bgr, face))
    except Exception as e:
        out["err_condition"] = repr(e)
    try:
        out.update(_ita(bgr, face, mc))
    except Exception as e:
        out["err_ita"] = repr(e)
    try:
        out.update(_occlusion(bgr, face, hair if hair is not None else hair_alpha(bgr)))
    except Exception as e:
        out["err_occlusion"] = repr(e)
    return out


# =================================================================================================
# GÁN NHÃN
# =================================================================================================

def _face_shape(m: dict, cut: dict) -> str:
    """
    Sáu dáng mặt — PHÂN TẦNG TƯƠNG ĐỐI TRONG CORPUS, không phải chẩn đoán tuyệt đối.

    VÌ SAO KHÔNG DÙNG NGƯỠNG SÁCH GIÁO KHOA. Định nghĩa kinh điển ("mặt dài = cao/rộng > 1.5")
    giả định cao và rộng đo theo mốc nhân trắc học: trichion→menton và bizygomatic. Ở đây cả
    hai đo từ VIỀN MẶT của MediaPipe, mà viền đó không trùng hai mốc kia. Đo trên 244 ảnh thật:

        len_over_width     p5 1.011 · p50 1.166 · p95 1.298
        jaw_over_cheek     p5 0.846 · p50 0.942 · p95 0.993
        chin_w_over_jaw    p5 0.774 · p50 0.858 · p95 0.921

    Toàn bộ phân bố nằm dưới ngưỡng "dài ≥ 1.5" và trên ngưỡng "hàm vuông ≥ 0.93". Đem ngưỡng
    sách vào toán tử này thì 149/244 ảnh thành 'square', 0 ảnh thành 'heart' hay 'diamond' —
    đúng như đã đo ở bản trước. Đó không phải là 244 khuôn mặt vuông, đó là toán tử lệch chuẩn.

    Hai lối ra, và cả hai đều hỏng theo kiểu khác nhau:
      (a) chỉnh ngưỡng cho khớp phân bố này → vi phạm thẳng luật 6 của repo, và hằng số sẽ là
          hằng số của FFHQ chứ không của giải phẫu;
      (b) đo lại theo đúng mốc nhân trắc học → cần mốc trichion và bizygomatic mà landmark
          không cho trực tiếp; sai số của phép ước lượng đó lại không kiểm được.

    Lối thứ ba, chọn ở đây: giữ nguyên CẤU TRÚC QUYẾT ĐỊNH của định nghĩa kinh điển (dài thì
    xem tỉ lệ cao/rộng, vuông thì xem hàm/gò má, tim thì xem trán/hàm và cằm nhọn…) nhưng thay
    mọi ngưỡng bằng PHÂN VỊ CỦA CHÍNH CORPUS. Việc của nhãn này là CHIA corpus thành sáu tầng
    có khác biệt hình học thật, để tập holdout không toàn một dáng mặt — chứ không phải để nói
    với ai rằng khuôn mặt đó thuộc dáng gì.

    Hệ quả phải chấp nhận và nói ra: nhãn 'heart' ở đây nghĩa là "trán rộng hơn hàm nhiều nhất
    trong corpus này", KHÔNG phải "mặt trái tim". Đổi corpus thì ranh giới đổi theo.
    """
    lw = m.get("len_over_width")
    jc = m.get("jaw_over_cheek")
    fj = m.get("forehead_over_jaw")
    cf = m.get("cheek_over_forehead")
    cw = m.get("chin_w_over_jaw")
    if None in (lw, jc, fj, cf, cw):
        return "unknown"
    # Thứ tự CÓ CHỦ Ý: dáng có tiêu chí hẹp nhất hỏi trước, không thì mọi mặt đều rơi vào 'oval'.
    if lw >= cut["lw85"]:
        return "long"
    if fj >= cut["fj85"] and cw <= cut["cw30"]:
        return "heart"
    if cf >= cut["cf85"] and fj <= cut["fj50"]:
        return "diamond"
    if jc >= cut["jc75"] and lw <= cut["lw50"]:
        return "square"
    if lw <= cut["lw20"]:
        return "round"
    return "oval"


def _pose(yaw: float) -> str:
    a = abs(yaw)
    if a < 8:
        return "frontal"
    if a < 23:
        return "yaw15"
    if a < 38:
        return "yaw30"
    if a < 53:
        return "yaw45"
    return "yaw60"


def _tone(ita: float) -> str:
    for lim, name in ((55, "very_light"), (41, "light"), (28, "intermediate"),
                      (10, "tan"), (-30, "brown")):
        if ita > lim:
            return name
    return "dark"


def _pct(vals: list[float], q: float) -> float:
    v = [x for x in vals if x is not None and np.isfinite(x)]
    return float(np.percentile(v, q)) if v else 0.0


def label_all(raws: list[dict]) -> list[tuple[dict, dict]]:
    """
    Nhãn cho TOÀN BỘ corpus cùng lúc. Trả `[(tags, tag_source), ...]` cùng thứ tự đầu vào.

    Nhìn cả lô là bắt buộc với các đại lượng chỉ có nghĩa khi so sánh (độ nét, tương phản,
    nhướng mày, nheo mắt). Gán từng ảnh một thì phải viết hằng số cứng, và hằng số cứng ở đây
    sẽ là hằng số của bộ ảnh này chứ không phải của nhiếp ảnh nói chung.
    """
    def col(k: str) -> list[float]:
        return [r.get(k, float("nan")) for r in raws]

    sharp_lo = _pct(col("sharpness"), 20)
    blocky_hi = _pct(col("blockiness"), 85)
    ctr_hi = _pct(col("L_range"), 85)
    brow_hi = _pct(col("brow_gap_ipd"), 88)
    ear_lo = _pct(col("ear_mean"), 12)
    smile_hi = _pct(col("smile_ratio"), 80)
    ipd_hi = _pct(col("ipd_over_short_edge"), 60)
    mouth_lo = _pct(col("mouth_w_ipd"), 10)

    # Ranh giới dáng mặt, lấy phân vị của CHÍNH corpus — xem docstring `_face_shape`.
    cut = {"lw85": _pct(col("len_over_width"), 85), "lw50": _pct(col("len_over_width"), 50),
           "lw20": _pct(col("len_over_width"), 20), "jc75": _pct(col("jaw_over_cheek"), 75),
           "fj85": _pct(col("forehead_over_jaw"), 85), "fj50": _pct(col("forehead_over_jaw"), 50),
           "cf85": _pct(col("cheek_over_forehead"), 85),
           "cw30": _pct(col("chin_w_over_jaw"), 30)}

    out = []
    for m in raws:
        t: dict = {}
        s: dict = {}

        t["face_shape"] = _face_shape(m, cut)
        s["face_shape"] = "auto_relative"

        jc = m.get("jaw_over_cheek", 0.85)
        t["jaw"] = "wide" if jc >= 0.90 else ("narrow" if jc <= 0.78 else "medium")
        t["cheekbone"] = "high" if m.get("cheek_over_forehead", 1.0) >= 1.06 else "normal"
        cl = m.get("chin_len_ipd", 0.6)
        t["chin"] = "long" if cl >= 0.78 else ("short" if cl <= 0.52 else "medium")
        for k in ("jaw", "cheekbone", "chin"):
            s[k] = "auto"

        # Bất đối xứng chỉ tin được khi mặt gần chính diện: mặt quay ngang tự sinh ra bất đối
        # xứng phối cảnh, và trộn hai thứ đó lại thì nhãn mất nghĩa.
        yaw = m.get("yaw_deg", 0.0)
        if abs(yaw) < 12:
            a = m.get("asym_ratio", 0.0)
            t["asymmetry"] = "high" if a >= 0.10 else ("medium" if a >= 0.05 else "low")
            s["asymmetry"] = "auto"
        else:
            t["asymmetry"] = "unknown"
            s["asymmetry"] = "unknown"

        t["pose"] = _pose(yaw)
        t["pose_dir"] = ("frontal" if t["pose"] == "frontal" else
                         # Face.yaw dương = mặt quay sang TRÁI ẢNH ⇒ ta thấy nửa subject-right.
                         ("toward_image_left" if yaw > 0 else "toward_image_right"))
        p = m.get("pitch_deg", 0.0)
        t["pitch"] = "up" if p >= 9 else ("down" if p <= -9 else "level")
        t["roll"] = "tilted" if abs(m.get("roll_deg", 0.0)) >= 8 else "upright"
        for k in ("pose", "pose_dir", "pitch", "roll"):
            s[k] = "auto"

        expr = []
        if m.get("mouth_gap_ipd", 0) >= 0.11:
            expr.append("mouth_open")
        if m.get("smile_ratio", 0) >= smile_hi:
            expr.append("smile")
        # Chu môi = miệng HẸP NHẤT corpus mà vẫn ngậm. Ngưỡng tuyệt đối 0.55 IPD không bắt được
        # ai: đo trên 244 ảnh thật, mouth_w_ipd p5 đã là 0.679.
        if m.get("mouth_w_ipd", 1.0) <= mouth_lo and m.get("mouth_gap_ipd", 1) < 0.08:
            expr.append("pucker")
        if m.get("brow_gap_ipd", 0) >= brow_hi:
            expr.append("brow_raise")
        if m.get("ear_mean", 1) <= ear_lo:
            expr.append("squint")
        t["expression"] = expr or ["neutral"]
        s["expression"] = "auto"

        occ = []
        if m.get("hair_forehead", 0) >= 0.25:
            occ.append("bangs")
        hl, hr = m.get("hair_cheek_l", 0), m.get("hair_cheek_r", 0)
        if max(hl, hr) >= 0.12 and abs(hl - hr) >= 0.08:
            occ.append("hair_one_side")
            t["hair_side"] = "subject_left" if hl > hr else "subject_right"
        if m.get("hair_jawband", 0) >= 0.20:
            occ.append("hair_on_jaw")
        t["occlusion"] = occ or ["none"]
        # `auto` chỉ đúng cho ba nhãn tóc. Kính/mũ/tay/sản phẩm/khuyên tai KHÔNG được kiểm —
        # ghi "auto_hair_only" để không ai đọc nhầm là "ảnh này chắc chắn không đeo kính".
        s["occlusion"] = "auto_hair_only"

        cond = []
        cond.append("closeup" if m.get("ipd_over_short_edge", 0) >= ipd_hi else "half_body")
        if m.get("L_p50", 50) <= 32:
            cond.append("lowlight")
        if m.get("L_range", 50) >= ctr_hi:
            cond.append("high_contrast")
        if m.get("sharpness", 1e9) <= sharp_lo:
            cond.append("soft_focus")
        if m.get("blockiness", 0) >= blocky_hi:
            cond.append("jpeg_low")
        t["condition"] = cond
        s["condition"] = "auto"

        if "ita" in m:
            t["skin_tone"] = _tone(m["ita"])
            s["skin_tone"] = "auto"
        else:
            t["skin_tone"] = "unknown"
            s["skin_tone"] = "unknown"

        # Nói thẳng: makeup không có cách nào đo trong engine này.
        t["makeup"] = "unknown"
        s["makeup"] = "unknown"

        out.append((t, s))
    return out


def main() -> int:
    """Tự kiểm trên bốn ảnh studio thật — in số đo và nhãn, không cần corpus."""
    from retouch import core, landmarks, tuning
    # Đường TƯƠNG ĐỐI theo file này (§3.15 sổ việc, sửa 23/08/2026) — kho đã đổi tên,
    # đường tuyệt đối «App chỉnh ảnh» cũ trỏ vào chỗ không tồn tại. parents[3] = gốc kho.
    raw_dir = Path(__file__).resolve().parents[3] / "Demo" / "Ảnh Raw demo"
    files = sorted(raw_dir.glob("*.JPG"))
    if not files:
        print("không thấy ảnh demo")
        return 1
    t = tuning.EngineTuning()
    raws, names = [], []
    for f in files:
        bgr = core.imread(str(f))
        h, w = bgr.shape[:2]
        k = 1400 / max(h, w)
        bgr = cv2.resize(bgr, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
        fa = landmarks.detect(bgr, int(t.oval_points))
        if not fa:
            print("KHÔNG dò được mặt:", f.name)
            continue
        raws.append(measure(bgr, fa[0], masks.MaskCache(bgr, fa[0], t)))
        names.append(f.name)
    for n, (tg, src) in zip(names, label_all(raws)):
        print(f"\n{n}")
        for k in sorted(tg):
            print(f"   {k:12s} {str(tg[k]):32s} [{src.get(k, '-')}]")
    print(f"\n{len(raws)} ảnh đo xong")
    return 0 if raws else 1


if __name__ == "__main__":
    raise SystemExit(main())
