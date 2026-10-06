"""
BẢN ĐỒ VÙNG MẶT — API CHUẨN DUY NHẤT cho câu hỏi "vùng X nằm ở đâu trên khuôn mặt này".

=================================================================================================
VÌ SAO FILE NÀY TỒN TẠI
=================================================================================================
Trước nó, câu trả lời nằm rải ở BA nơi với BA kiểu định nghĩa khác nhau:

    `keyframe.py`    lớp KHUNG 160 điểm + skeleton + viền mặt chiếu (`project_outline`)
    `landmarks.py`   `Face.regions` — đa giác 6 bộ phận từ connection-set chính thức
    `masks.py`       21 vùng da thống kê (ellipse trong không gian mặt chuẩn, đo từ landmark)

Mỗi module sau này cần vùng lại tự chọn nguồn, và hai module chọn hai nguồn khác nhau cho cùng
một cái tên là mầm của lỗi lệch vùng. File này HỢP NHẤT — không phát minh: mọi vùng khai báo ở
đây đều chỉ về đúng một nguồn có sẵn, ghi rõ nguồn đó là LANDMARK CHÍNH THỨC hay MASK THỐNG KÊ.
Chỉ thị 30/07/2026: landmark là xương sống — reshape/retouch/makeup/chi tiết đều đọc vùng từ
một chỗ, và chỗ đó là đây.

=================================================================================================
HAI LOẠI ĐỊNH NGHĨA — KHÔNG ĐƯỢC LẪN
=================================================================================================
1. VÙNG ĐỊNH NGHĨA TỪ LANDMARK (poly_kind = landmark_*): mắt, mày, mống mắt, môi, mũi, viền mặt.
   Đa giác lấy THẲNG từ id trong `keyframe.SKELETON` / `OUTLINE_IDS` — nguồn gốc là
   `FaceLandmarksConnections` của MediaPipe, KHÔNG tự vẽ topology (luật đã duyệt). Đây là những
   bộ phận CÓ ranh giới giải phẫu thật.

2. VÙNG TỪ MASK THỐNG KÊ (poly_kind = canonical_ellipse): trán, má, quầng mắt, rãnh cười, cằm...
   Chúng KHÔNG có ranh giới giải phẫu — "vùng dưới mắt" là một vệt mờ dần, không có đường biên
   nào để nối landmark. Nguồn là `masks.spec_for` (ellipse đo từ mốc giải phẫu thật của từng
   khuôn mặt). Đa giác trả về cho UI chỉ là HÌNH VẼ của ellipse đó — dùng để hiển thị, không
   phải để cắt pixel; cắt pixel thì dùng `region_mask` (đã giao mask da + protect).

=================================================================================================
QUY ƯỚC — ĐỌC TRƯỚC KHI DÙNG
=================================================================================================
· Hậu tố `_l` = subject_left = MediaPipe LEFT = bên trái CỦA NGƯỜI ĐƯỢC CHỤP = u DƯƠNG trong
  `Face.to_canonical`. Trên ảnh không lật nó hiện ở nửa PHẢI khung hình. Đây là chỗ repo đã
  từng ghi ngược một lần — xem `masks.FaceFrame.side`.
· Toạ độ nội bộ là PIXEL của ảnh mà `Face` được dò trên đó. Muốn toạ độ 0..1 chuẩn payload
  /landmarks thì gọi `payload(face, shape, ...)`.
· Viền mặt hiển thị/đo LUÔN ưu tiên bản chiếu lên `contour.face_boundary` qua
  `keyframe.project_outline` (truyền `boundary_xy`); không có boundary mới lùi về `face.oval`.
  Vòng oval thô ở mặt nghiêng nằm sau silhouette — luật của chuẩn hai lớp.
· `neck` đọc mask qua `MaskCache.region` (KHÔNG giao mask da): mask da là DA MẶT, đã cắt theo
  oval nới 0.25 IPD, nên giao với nó thì vùng cổ chỉ còn mép cằm (đo demo_train_26 @900px:
  skin_region 0.012 IPD² so với region 1.29 IPD²). Các vùng còn lại giao da như production.

Bảng ánh xạ gương giữa các vùng nghiệm thu CỨNG lúc import theo `keyframe.MIRROR` — vòng gương
phải là xoay-vòng (thuận hoặc đảo chiều) của vòng đối diện, đúng tính chất "đảo chiều + dịch
pha" mà keyframe sinh ra.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

from . import keyframe, masks
from .core import feather, px
from .landmarks import Face

# --------------------------------------------------------------------------------------
# Nhóm vùng và loại nguồn
# --------------------------------------------------------------------------------------

GROUP_FRAME = "khung"        # viền mặt — ranh giới của mọi vùng khác
GROUP_FEATURE = "bo_phan"    # bộ phận có ranh giới giải phẫu thật (landmark)
GROUP_SKIN = "vung_da"       # vùng da thống kê (ellipse mặt-chuẩn của masks.py)

POLY_RING = "landmark_ring"            # một chu trình id chính thức
POLY_PAIR = "landmark_pair"            # hai đường mở id chính thức, ghép thành đa giác kín
POLY_HULL = "landmark_hull"            # bao lồi của các id — CHỈ cho nhóm có nhánh (mũi)
POLY_OVAL = "outline_projected"        # OUTLINE_IDS, chiếu lên face_boundary khi có
POLY_ELLIPSE = "canonical_ellipse"     # hình vẽ của ellipse masks.spec_for — KHÔNG phải landmark

MASK_POLY = "fill_polygon"             # tô đa giác landmark + feather theo IPD
MASK_IRIS = "iris_circle"              # đĩa tròn tâm mống mắt, bán kính iris_r_px
MASK_OVAL = "face_oval_fill"           # MaskCache.oval
MASK_SKIN = "skin_region"              # MaskCache.skin_region — ellipse × mask da × protect
MASK_REGION = "region_raw"             # MaskCache.region — ellipse × protect, KHÔNG giao da


@dataclass(frozen=True)
class Region:
    """Một vùng trong bản đồ. `ids` rỗng nghĩa là vùng thống kê, không có id landmark."""

    name: str
    group: str
    poly_kind: str
    mask_kind: str
    ids: tuple[int, ...]           # id landmark chính thức tham gia đa giác
    mirror: str                    # tên vùng gương qua keyframe.MIRROR; chính nó nếu tự gương
    desc: str


# --------------------------------------------------------------------------------------
# Bảng vùng — id lấy THẲNG từ keyframe, không chép tay
# --------------------------------------------------------------------------------------

def _ring(part: str) -> tuple[int, ...]:
    """Chu trình duy nhất của một bộ phận trong `keyframe.SKELETON`."""
    (ids, closed), = keyframe.SKELETON[part]
    assert closed, part
    return ids


def _pair(part: str) -> tuple[int, ...]:
    """Hai đường mở (mép trên + mép dưới mày) nối tiếp — thứ tự ghép quyết định lúc vẽ."""
    (a, _), (b, _) = keyframe.SKELETON[part]
    return tuple(a) + tuple(b)


_NOSE_IDS = tuple(sorted(i for i, g in keyframe.KEY_POINTS.items() if g == "nose"))
_LIPS_OUTER = keyframe.SKELETON["lips"][0][0]
_LIPS_INNER = keyframe.SKELETON["lips"][1][0]

#: Mô tả ngắn cho vùng da — tên giữ NGUYÊN `masks.REGION_NAMES` để `wrinkle.SLIDER_REGIONS`,
#: `dodgeburn`, `auto` và mọi caller hiện có tra cùng một tên.
_SKIN_DESC = {
    "forehead": "trán, từ trên chân mày tới đỉnh viền mặt",
    "glabella": "ấn đường — giữa hai đầu lông mày (nếp cau 11)",
    "undereye_l": "dưới mắt trái (quầng thâm, rãnh lệ)",
    "undereye_r": "dưới mắt phải (quầng thâm, rãnh lệ)",
    "crowsfeet_l": "đuôi mắt trái (vết chân chim)",
    "crowsfeet_r": "đuôi mắt phải (vết chân chim)",
    "cheek_l": "má trái, từ bờ mi dưới tới mép môi trên",
    "cheek_r": "má phải, từ bờ mi dưới tới mép môi trên",
    "nasolabial_l": "rãnh cười trái — cánh mũi xuống khoé miệng",
    "nasolabial_r": "rãnh cười phải — cánh mũi xuống khoé miệng",
    "nose": "toàn khối mũi (vùng da; đa giác landmark xem vùng 'nose')",
    "nostril_l": "cánh mũi trái",
    "nostril_r": "cánh mũi phải",
    "perioral": "quanh miệng, bao quanh môi thật",
    "marionette_l": "nếp khoé miệng trái xuống cằm",
    "marionette_r": "nếp khoé miệng phải xuống cằm",
    "chin": "cằm, từ dưới môi tới đáy viền mặt",
    "jaw_l": "góc hàm trái",
    "jaw_r": "góc hàm phải",
    "tzone": "chữ T — trán + sống mũi (bóng dầu)",
    "neck": "cổ, dưới viền mặt — vùng duy nhất ngoài khuôn mặt",
}

_SKIN_MIRROR = {"undereye": True, "crowsfeet": True, "cheek": True, "nasolabial": True,
                "nostril": True, "marionette": True, "jaw": True}


def _skin_mirror(name: str) -> str:
    if name.endswith("_l") or name.endswith("_r"):
        base, side = name[:-2], name[-1]
        if _SKIN_MIRROR.get(base):
            return f"{base}_{'r' if side == 'l' else 'l'}"
    return name


def _build_regions() -> dict[str, Region]:
    out: dict[str, Region] = {}

    def add(name, group, poly_kind, mask_kind, ids, mirror, desc):
        out[name] = Region(name, group, poly_kind, mask_kind, tuple(ids), mirror, desc)

    # ── KHUNG ─────────────────────────────────────────────────────────────────────────
    add("face_oval", GROUP_FRAME, POLY_OVAL, MASK_OVAL, keyframe.OUTLINE_IDS, "face_oval",
        "viền mặt lớp KHUNG — hiển thị/đo qua project_outline lên face_boundary")

    # ── BỘ PHẬN (landmark chính thức) ─────────────────────────────────────────────────
    add("eye_l", GROUP_FEATURE, POLY_RING, MASK_POLY, _ring("eye_left"), "eye_r",
        "mắt trái — chu trình 16 đỉnh FACE_LANDMARKS_LEFT_EYE")
    add("eye_r", GROUP_FEATURE, POLY_RING, MASK_POLY, _ring("eye_right"), "eye_l",
        "mắt phải — chu trình 16 đỉnh FACE_LANDMARKS_RIGHT_EYE")
    add("brow_l", GROUP_FEATURE, POLY_PAIR, MASK_POLY, _pair("brow_left"), "brow_r",
        "chân mày trái — hai đường mở 5 đỉnh ghép kín (mép trên + mép dưới)")
    add("brow_r", GROUP_FEATURE, POLY_PAIR, MASK_POLY, _pair("brow_right"), "brow_l",
        "chân mày phải — hai đường mở 5 đỉnh ghép kín (mép trên + mép dưới)")
    add("iris_l", GROUP_FEATURE, POLY_RING, MASK_IRIS, _ring("iris_left"), "iris_r",
        "mống mắt trái — vòng 474..477, tâm 473; mask là đĩa tròn bán kính iris_r_px")
    add("iris_r", GROUP_FEATURE, POLY_RING, MASK_IRIS, _ring("iris_right"), "iris_l",
        "mống mắt phải — vòng 469..472, tâm 468; mask là đĩa tròn bán kính iris_r_px")
    add("lips", GROUP_FEATURE, POLY_RING, MASK_POLY, _LIPS_OUTER, "lips",
        "môi — vòng NGOÀI 20 đỉnh của FACE_LANDMARKS_LIPS")
    add("mouth_inner", GROUP_FEATURE, POLY_RING, MASK_POLY, _LIPS_INNER, "mouth_inner",
        "khe miệng — vòng TRONG 20 đỉnh của FACE_LANDMARKS_LIPS (răng khi miệng mở)")
    add("nose", GROUP_FEATURE, POLY_HULL, MASK_SKIN, _NOSE_IDS, "nose",
        "mũi — bao lồi 24 id nhóm nose (đồ thị có nhánh, không có đường bao đơn — "
        "xem landmarks._outline); mask dùng vùng da 'nose' của masks.py")

    # ── VÙNG DA (mask thống kê của masks.py) ──────────────────────────────────────────
    for name in masks.REGION_NAMES:
        if name == "nose":
            continue        # "nose" đã là MỘT vùng ở trên: đa giác landmark + mask vùng da
        mask_kind = MASK_REGION if name in masks.OUTSIDE_FACE else MASK_SKIN
        add(name, GROUP_SKIN, POLY_ELLIPSE, mask_kind, (), _skin_mirror(name),
            _SKIN_DESC.get(name, name))

    return out


REGIONS: dict[str, Region] = _build_regions()


# --------------------------------------------------------------------------------------
# Nghiệm thu cứng lúc import — như keyframe: bảng sai thì không được phép chạy tiếp
# --------------------------------------------------------------------------------------

def _is_cyclic_image(a: tuple[int, ...], b: tuple[int, ...]) -> bool:
    """
    `a` có phải ảnh gương hợp lệ của `b` không: cùng độ dài và là XOAY-VÒNG của `b` theo một
    trong hai chiều. MIRROR ghép "đảo chiều + dịch pha" nên không được đòi bằng nhau từng vị
    trí — iris_left qua gương ra đúng tập iris_right nhưng lệch pha một bước (đo thật).
    """
    if len(a) != len(b):
        return False
    n = len(b)
    for cand in (b, b[::-1]):
        for k in range(n):
            if a == cand[k:] + cand[:k]:
                return True
    return False


def _verify_tables() -> None:
    m = keyframe.MIRROR
    for r in REGIONS.values():
        assert r.mirror in REGIONS, (r.name, r.mirror)
        assert REGIONS[r.mirror].mirror == r.name, ("gương phải là involution", r.name)
        if not r.ids:
            continue
        mapped = tuple(m[i] for i in r.ids)
        other = REGIONS[r.mirror].ids
        if r.poly_kind in (POLY_HULL, POLY_OVAL) or r.mirror == r.name:
            # Nhóm không-thứ-tự (hull) và vùng tự gương: chỉ cần đúng TẬP id.
            assert set(mapped) == set(other), (r.name, "tập id gương lệch")
        elif r.poly_kind == POLY_PAIR:
            # Hai đường mở: bảng keyframe liệt kê hai bên cùng chiều — ảnh gương phải khớp
            # từng vị trí (đo thật trên cả hai strand của brow).
            assert mapped == other, (r.name, "cặp đường mở gương lệch")
        else:
            assert _is_cyclic_image(mapped, other), (r.name, "vòng gương không phải xoay-vòng")


_verify_tables()


# --------------------------------------------------------------------------------------
# API
# --------------------------------------------------------------------------------------

def list_regions() -> tuple[Region, ...]:
    """Mọi vùng, thứ tự ổn định: khung → bộ phận → vùng da (thứ tự khai báo)."""
    return tuple(REGIONS.values())


def get(name: str) -> Region:
    if name not in REGIONS:
        raise KeyError(f"Vùng không tồn tại: {name!r}. Có: {sorted(REGIONS)}")
    return REGIONS[name]


def mirror_name(name: str) -> str:
    """Tên vùng đối xứng qua gương (chính nó nếu vùng nằm trên trục giữa)."""
    return get(name).mirror


def _join_open_pair(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """
    Ghép hai đường MỞ thành một đa giác kín — đúng phép của `landmarks._outline`: thử cả hai
    chiều và giữ chiều cho diện tích LỚN hơn, vì ghép sai chiều tạo hình nơ tự cắt và hình đó
    luôn có diện tích nhỏ hơn.
    """
    def area(p: np.ndarray) -> float:
        x, y = p[:, 0], p[:, 1]
        return float(abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))) / 2.0)

    cand = [np.vstack([a, b[::-1]]), np.vstack([a, b])]
    return max(cand, key=area)


def region_polygon(face: Face, name: str,
                   boundary_xy: np.ndarray | None = None, n_ellipse: int = 48) -> np.ndarray:
    """
    Đa giác của vùng `name`, PIXEL của ảnh mà `face` được dò trên đó — cho UI vẽ overlay.

    `boundary_xy` (N,2) pixel — `contour.face_boundary` của đúng ảnh này. Có nó thì `face_oval`
    trả bản CHIẾU (`keyframe.project_outline`) — luật hiển thị của chuẩn hai lớp; không có thì
    lùi về `face.oval` (nội suy 140 điểm của vòng 36) và người gọi phải hiểu ở mặt nghiêng nó
    thụt sau silhouette.

    Vùng `poly_kind == canonical_ellipse` trả hình vẽ `n_ellipse` điểm của ellipse thống kê —
    chỉ để HIỂN THỊ; xử lý pixel phải dùng `region_mask` (đã giao mask da).
    """
    r = get(name)
    pts = face.pts

    if r.poly_kind == POLY_OVAL:
        if boundary_xy is not None and len(boundary_xy) >= 8:
            return keyframe.project_outline(
                pts.astype(np.float64), np.asarray(boundary_xy, np.float64)).astype(np.float32)
        return np.asarray(face.oval, np.float32)

    if r.poly_kind == POLY_RING:
        return pts[list(r.ids)].astype(np.float32)

    if r.poly_kind == POLY_PAIR:
        half = len(r.ids) // 2
        a = pts[list(r.ids[:half])].astype(np.float32)
        b = pts[list(r.ids[half:])].astype(np.float32)
        return _join_open_pair(a, b)

    if r.poly_kind == POLY_HULL:
        hull = cv2.convexHull(pts[list(r.ids)].astype(np.float32).reshape(-1, 1, 2))
        return hull.reshape(-1, 2).astype(np.float32)

    # canonical_ellipse — hình vẽ của masks.spec_for, tham số hoá khớp masks._ellipse.
    cu, cv_, ru, rv, ang = masks.spec_for(face, name)
    th = np.linspace(0.0, 2.0 * np.pi, n_ellipse, endpoint=False)
    x, y = ru * np.cos(th), rv * np.sin(th)
    a = np.radians(ang)
    ca, sa = np.cos(a), np.sin(a)
    uv = np.stack([cu + x * ca - y * sa, cv_ + x * sa + y * ca], axis=1)
    return face.from_canonical(uv.astype(np.float64)).astype(np.float32)


def region_mask(mc: "masks.MaskCache", name: str, softness: float = 0.35) -> np.ndarray:
    """
    Mask 0..1 của vùng `name` trên ảnh của `mc` — nguồn ĐÚNG cho mọi phép xử lý pixel.

    Nguồn theo `mask_kind` (ghi trong bảng, không đoán):
      · vùng da        → `MaskCache.skin_region` — y hệt wrinkle/dodgeburn production;
      · `neck`         → `MaskCache.region` (không giao da mặt — xem docstring đầu file);
      · bộ phận        → tô đa giác landmark, feather 0.012 IPD. KHÔNG nhân mask da (mắt/môi
                         không phải da — mask da cố tình TRỪ chúng đi) và KHÔNG nhân protect
                         (mống mắt nằm TRONG mắt; caller nào cần cấm iris thì tự nhân
                         `mc.protect` như mọi phép trong engine vẫn làm);
      · mống mắt       → đĩa tròn tâm mống, bán kính `iris_r_px` — tròn thật thay vì tứ giác
                         4 đỉnh của vòng iris;
      · viền mặt       → `MaskCache.oval`.

    Mask memo trong chính `mc` (`faceregions:` + tên) — cùng cơ chế MaskCache: phụ thuộc
    ảnh + mặt, không phụ thuộc slider, tính một lần mỗi phiên.
    """
    r = get(name)
    if r.mask_kind == MASK_SKIN:
        # Vùng FEATURE duy nhất đi nhánh này là "nose" — trùng tên vùng da của masks.py.
        return mc.skin_region(name, softness)
    if r.mask_kind == MASK_REGION:
        return mc.region(name, softness)
    if r.mask_kind == MASK_OVAL:
        return mc.oval

    key = f"faceregions:{name}"

    def make() -> np.ndarray:
        h, w = mc.shape
        m = np.zeros((h, w), np.float32)
        if r.mask_kind == MASK_IRIS:
            c = mc.face.eye_l if name == "iris_l" else mc.face.eye_r
            cv2.circle(m, (int(round(float(c[0]))), int(round(float(c[1])))),
                       int(round(mc.face.iris_r_px)), 1.0, -1, cv2.LINE_AA)
        else:
            poly = region_polygon(mc.face, name)
            cv2.fillPoly(m, [np.round(poly).astype(np.int32)], 1.0)
        return feather(m, px(mc.face.ipd, 0.012))

    return mc._memo(key, make)


def payload(face: Face, shape: tuple[int, int],
            boundary_xy: np.ndarray | None = None) -> dict:
    """
    Bản đồ vùng JSON-an toàn cho UI, toạ độ 0..1 theo `shape` (H, W) — CHUẨN payload /landmarks.

    Chỉ mang thứ phụ thuộc ẢNH (đa giác của khuôn mặt này); phần tĩnh (bảng vùng, nhóm, gương)
    đi kèm từng vùng để UI không phải chép bảng. KHÔNG BAO GIỜ trả NaN/Inf — một NaN lọt vào
    JSON là mất toàn bộ response (xem server/service.py).

    LƯU Ý HỆ QUY CHIẾU: toạ độ chia thẳng cho `shape`. Nếu preview đã CROP/XOAY thì người gọi
    phải đưa đa giác qua `geometry.point_matrix()` trước — y như `pipeline.landmark_overlay`
    làm với mesh; hàm này không tự đoán được phép biến đổi đó.
    """
    h, w = int(shape[0]), int(shape[1])
    out: dict = {
        "coordinate_space": "normalized_0_1_of_given_shape",
        "side_convention":
            "_l = subject_left = MediaPipe LEFT = image_right trên ảnh không lật",
        "groups": {GROUP_FRAME: "viền mặt", GROUP_FEATURE: "bộ phận (landmark chính thức)",
                   GROUP_SKIN: "vùng da (ellipse thống kê masks.py)"},
        "regions": {},
    }
    for r in list_regions():
        p = np.asarray(region_polygon(face, r.name, boundary_xy=boundary_xy), np.float64)
        p = np.nan_to_num(p, nan=0.0, posinf=0.0, neginf=0.0)
        out["regions"][r.name] = {
            "group": r.group,
            "poly_kind": (POLY_OVAL if (r.poly_kind == POLY_OVAL and boundary_xy is not None
                                        and len(boundary_xy) >= 8)
                          else ("anatomical_oval_fallback" if r.poly_kind == POLY_OVAL
                                else r.poly_kind)),
            "mask_kind": r.mask_kind,
            "mirror": r.mirror,
            "landmark_ids": [int(i) for i in r.ids],
            "desc": r.desc,
            "closed": True,
            "polygon": [[round(float(x) / max(w, 1), 5), round(float(y) / max(h, 1), 5)]
                        for x, y in p],
        }
    return out


__all__ = [
    "Region", "REGIONS", "list_regions", "get", "mirror_name",
    "region_polygon", "region_mask", "payload",
    "GROUP_FRAME", "GROUP_FEATURE", "GROUP_SKIN",
]
