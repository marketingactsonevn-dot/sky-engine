"""
CỔNG ĐỘ PHỦ CỦA LỚP LANDMARK — "vòng bao của lớp hiển thị có ôm trọn mặt không".

    engine/.venv/bin/python engine/tests/test_landmark_coverage.py
    engine/.venv/bin/python engine/tests/test_landmark_coverage.py --only bang   (bỏ phần ảnh)

VÌ SAO CÓ FILE NÀY
══════════════════════════════════════════════════════════════════════════════════════════════
Cùng một lỗi đã bị báo HAI LẦN: hai lớp "Mesh 478" và "Key frame — part mesh" kết thúc ở vòng
oval THÔ của MediaPipe, vòng này nằm THỤT SAU silhouette thật. Luật ở đầu `retouch/keyframe.py`
cấm hiển thị nó từ 30/07, nhưng luật viết bằng chữ thì không chặn được ai — lần thứ hai nó quay
lại vì KHÔNG CÓ THƯỚC MÁY nào đo "lớp này có bao trọn không".

Cổng cũ (50 ảnh) đo `pointPolygonTest(boundary, điểm mesh) >= -1.5`, tức "478 điểm NẰM
TRONG đường bao". Chỉ số đó MÙ với đúng lỗi này: vòng càng co vào trong thì điểm càng nằm trong,
điểm càng đẹp. Chạy lại trên 5 ảnh: đạt 1.00 tuyệt đối trong khi vòng thô bỏ sót 6.9–18.3% diện
tích mặt. Cổng ở đây đo NGƯỢC LẠI — đo phần HỤT so với mép da — nên co vào là trượt.

PHÉP ĐO
══════════════════════════════════════════════════════════════════════════════════════════════
Từ tâm `face_boundary` bắn `N_RAYS` tia đều. Với mỗi tia lấy bán kính của đường bao và bán kính
của vòng đang xét (giao tia–đa giác THẬT, lấy giao XA NHẤT). `hụt = (r_bao - r_vòng) / IPD`,
dương nghĩa là vòng nằm THỤT VÀO TRONG mép mặt. Chuẩn hoá theo IPD nên ngưỡng không phụ thuộc
khổ ảnh (bất biến (e) của hệ) — `demo_train_48` IPD 446 px và `BCPP_09072026_L1_12` IPD 182 px
cùng đọc trên một thang.

NGƯỠNG — ĐẶT BẰNG SỐ ĐO, KHÔNG ĐOÁN
══════════════════════════════════════════════════════════════════════════════════════════════
Đo trên 16 ảnh demo (bảng đầy đủ ở cuối docstring này), 360 tia/ảnh, dựng đúng bằng hàm
`_measure` bên dưới:

  vòng                                     %tia hụt>0.02   max(IPD)   ghi chú
  oval THÔ (thứ hai lớp ĐANG vẽ trước sửa)  16.9 – 61.7      0.500    tệ nhất demo_train_18
  36 neo nối thẳng (đa giác 36 cạnh)         2.5 – 12.5      0.223    dây cung cắt vào trong
  VÀNH MỞ RỘNG `key_frame.ring` (sau sửa)    0.0 –  0.0      0.0001   đi trên chính đường bao

  RING_MAX_DEFICIT_IPD = 0.02   đo được 0.0001 → dư 200 lần. Chọn 0.02 vì ở IPD 200 px nó bằng
                                4 px, đúng bề rộng nét vẽ của vành trên màn hình: hụt nhỏ hơn
                                nét vẽ thì không ai nhìn thấy được, đòi chặt hơn là đòi thứ
                                không quan sát được.
  RING_MIN_COVER_PCT   = 99.0   đo được 100.0 trên cả 16 ảnh. Chừa 1% cho một tia lẻ ở chỗ
                                đường bao tự cắt.
  RAW_MIN_DEFICIT_IPD  = 0.15   CHỐT CHỐNG PHÉP THỬ RỖNG, không phải ngưỡng chất lượng. Vòng
                                thô đo được thấp nhất là 0.242 (demo_train_26, trực diện). Nếu
                                một ngày vòng thô cũng qua được cổng thì phép đo đã hỏng chứ
                                không phải mesh đã tốt lên — và case này trượt để nói điều đó.

Luật lưới kiểm (đầu `tests/test_bat_bien_du_an.py`: "một phép thử không thể trượt thì tệ hơn không
có phép thử") đòi mỗi phép đo phải tự chứng minh nó BIẾT TRƯỢT. Ở đây chốt đó là
`test_thuoc_do_co_rang`: nó bắt CHÍNH phép đo này phải đánh trượt vòng oval thô. Cổng chỉ có
nghĩa khi cái chốt đó còn xanh.

BẢNG ĐO ĐẦY ĐỦ 16 ẢNH (yaw · IPD px · max hụt của: thô | 36 neo | vành)
  demo_train_22   +20.9  188  0.383 | 0.046 | 0.000      demo_train_30    +8.8  234  0.422 | 0.055 | 0.000
  demo_train_7     +9.8  329  0.445 | 0.033 | 0.000      demo_train_9    -13.6  216  0.392 | 0.050 | 0.000
  demo_train_42    -5.1  198  0.431 | 0.043 | 0.000      demo_train_18    +8.1  234  0.500 | 0.049 | 0.000
  demo_train_11   -23.1  219  0.423 | 0.035 | 0.000      BCPP_09072026   +15.3  182  0.375 | 0.047 | 0.000
  demo_train_3    -19.5  254  0.323 | 0.099 | 0.000      demo_train_48   -17.3  446  0.424 | 0.218 | 0.000
  demo_train_44    -6.1  208  0.407 | 0.030 | 0.000      demo_train_25   +29.0  212  0.457 | 0.045 | 0.000
  demo_train_47   -17.7  448  0.436 | 0.164 | 0.000      demo_train_16    +5.9  226  0.293 | 0.054 | 0.000
  demo_train_1     -6.4  211  0.376 | 0.062 | 0.000      demo_train_26    +1.7  274  0.242 | 0.030 | 0.000

PHẦN "UI CÓ THẬT SỰ VẼ VÀNH KHÔNG"
══════════════════════════════════════════════════════════════════════════════════════════════
Engine trả đúng dữ liệu mà UI không đọc thì người dùng vẫn thấy y hệt lỗi cũ — đó CHÍNH LÀ hình
dạng của lần hỏng này (payload có `key_frame` từ 30/07, chỉ một lớp đọc nó). Nên nhóm `ui` đọc
thẳng `app/src/components/FaceOverlay.tsx` và bắt cả ba lớp hiển thị phải chạm tới vành. Bỏ vành
mở rộng khỏi bất kỳ lớp nào là nhóm này ĐỎ.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import anatomy, core, keyframe, landmarks, masks, reshape, tuning  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DEMO_DIR = ROOT / "Demo" / "Ảnh Raw demo"
APP_DIR = ROOT / "app" / "src" / "components"
#: 27/08 (mũi U, dọn A5): hai bảng dữ liệu tĩnh dời components/ -> lib/ (chúng là DATA thuần,
#: không phải component React). Test này là NGƯỜI ĐỌC duy nhất phía engine — đổi đường ở đây,
#: KHÔNG đổi gì khác trong file.
LIB_DIR = ROOT / "app" / "src" / "lib"

#: 10 ảnh cho vòng chạy thường — ngưỡng đặt trên 16 ảnh (bảng ở docstring), 10 ảnh này là tập
#: KHÓ của bộ đó: 5 ảnh nghiêng >13°, 2 ảnh IPD >440 px, 2 ảnh tóc/tay che má.
GATE_IMAGES = (
    "demo_train_22.JPG",        # +20.9° — ảnh "hince", tóc rủ má phải-ảnh
    "demo_train_7.JPG",         #  +9.8° — "hince", tay che cằm
    "demo_train_42.jpg.jpg",    #  -5.1° — "hince", tóc phủ má
    "demo_train_25.JPG",        # +29.0° — NGHIÊNG NHẤT bộ demo
    "demo_train_11.jpg.jpg",    # -23.1° — nghiêng, tóc buộc
    "demo_train_47.JPG",        # -17.7° — cận mặt, IPD 448 px
    "demo_train_48.JPG",        # -17.3° — cận mặt, IPD 446 px
    "demo_train_3.jpg.jpg",     # -19.5° — vật che (lát chanh) cạnh má
    "demo_train_18.JPG",        #  +8.1° — vòng thô hụt SÂU NHẤT (0.500 IPD)
    "demo_train_26.JPG",        #  +1.7° — TRỰC DIỆN, vòng thô hụt NÔNG NHẤT (0.242 IPD)
)

N_RAYS = 360
RING_MAX_DEFICIT_IPD = 0.02
RING_MIN_COVER_PCT = 99.0
RAW_MIN_DEFICIT_IPD = 0.15

#: NGƯỠNG CỦA NHÓM `ctrl` — điểm viền trong lớp điểm điều khiển được phép thụt vào trong
#: `face_boundary` bao nhiêu. Dùng LẠI 0.02 của vành mở rộng, và có lý do để không đặt khác:
#: hai lớp vẽ trên cùng một màn hình, cho lớp này lỏng hơn nghĩa là cho phép chúng lệch nhau
#: đúng bằng phần chênh — mà "hai lớp lệch nhau" chính là kiểu hỏng đã tốn cả buổi truy.
#:
#: ĐO ĐƯỢC (9 ảnh, yaw −23.1…+29.0, IPD 106…252 px, bảng ở `test_diem_vien_bam_mep_da`):
#:   TRƯỚC sửa (`f.oval[::3]`)   19.1–57.4% số điểm viền hụt >0.02·IPD, sâu nhất 0.501·IPD
#:   SAU  sửa (đã chiếu)          0.0% ở cả 9 ảnh, hụt max 0.000·IPD
#: Sau khi sửa, điểm viền là CHÍNH các đỉnh của `key_frame.outline` nên hụt bằng 0 THEO CẤU
#: TRÚC — ngưỡng 0.02 không phải chỗ để lách, nó là cái bẫy: hụt > 0 nghĩa là phép chiếu đã bị
#: đi vòng qua, không phải "hơi lệch một chút".
CTRL_MAX_DEFICIT_IPD = 0.02

TESTS: list[tuple[str, str, object]] = []
_FIXTURES: dict[str, tuple] = {}


def test(group: str):
    def wrap(fn):
        TESTS.append((group, fn.__name__, fn))
        return fn
    return wrap


# Tên `test` làm pytest tưởng decorator ĐĂNG KÝ này là một phép thử: nó đòi fixture theo tên
# tham số và nổ «fixture 'group' not found» ở bước setup (5 files had this bug at once).
# Cờ này bảo pytest bỏ qua nó. `TESTS` và khuôn `main()` phía dưới không hề đọc `__test__`, nên
# đường chạy standalone của `npm run check:cheo-cay` không đổi một ly. Canh bởi check:pytest-gom.
test.__test__ = False


# ══════════════════════════════════════════════════════════════════════════════════════════════
# FIXTURE + PHÉP ĐO
# ══════════════════════════════════════════════════════════════════════════════════════════════

def _fixture(name: str):
    """bgr @900px, Face, ContourSet — cùng công thức fixture với test_faceregions.py."""
    if name not in _FIXTURES:
        src = core.imread(str(DEMO_DIR / name))
        assert src is not None, f"không đọc được ảnh: {name}"
        h, w = src.shape[:2]
        scale = min(1.0, 900.0 / max(h, w))
        bgr = core.to_float(cv2.resize(
            src, (max(1, round(w * scale)), max(1, round(h * scale))),
            interpolation=cv2.INTER_AREA))
        t = tuning.EngineTuning()
        faces = landmarks.detect(bgr, oval_points=t.oval_points)
        assert faces, f"không dò được mặt: {name}"
        face = faces[0]
        cs = masks.MaskCache(bgr, face, t).contours
        assert cs is not None, f"máy này phải có model contour: {name}"
        _FIXTURES[name] = (face, cs)
    return _FIXTURES[name]


def _radius(poly: np.ndarray, ctr: np.ndarray, th: float) -> float:
    """Bán kính đa giác KÍN theo tia (`ctr`, `th`) — giao THẬT với cạnh, lấy giao XA NHẤT."""
    A = np.asarray(poly, np.float64) - ctr
    B = np.roll(A, -1, axis=0)
    d = np.array([np.cos(th), np.sin(th)])
    n = np.array([-d[1], d[0]])
    sa, sb = A @ n, B @ n
    hit = ((sa <= 0) & (sb > 0)) | ((sa > 0) & (sb <= 0))
    if not hit.any():
        return float("nan")
    t = sa[hit] / (sa[hit] - sb[hit])
    r = (A[hit] + t[:, None] * (B[hit] - A[hit])) @ d
    r = r[r > 0.0]
    return float(r.max()) if len(r) else float("nan")


def _measure(name: str) -> dict[str, dict[str, float]]:
    """Với mỗi vòng: %tia đạt và hụt lớn nhất, đơn vị IPD. Đây LÀ phép đo của cả file."""
    face, cs = _fixture(name)
    bnd = np.asarray(cs.face_boundary.points_xy, np.float64)
    mesh = np.asarray(face.pts, np.float64)
    ipd = float(face.ipd)
    assert ipd > 1.0, f"IPD vô nghĩa: {name} {ipd}"

    ring, anchors = keyframe.outline_ring(mesh, bnd)
    rings = {
        "raw_oval": mesh[list(keyframe.OUTLINE_IDS)],   # thứ hai lớp vẽ TRƯỚC khi sửa
        "outline36": ring[anchors],                      # 36 neo nối thẳng
        "ring": ring,                                    # VÀNH MỞ RỘNG
    }
    ctr = bnd.mean(axis=0)
    ths = np.linspace(-np.pi, np.pi, N_RAYS, endpoint=False)
    r_ref = np.array([_radius(bnd, ctr, t) for t in ths])

    out = {}
    for key, poly in rings.items():
        r_p = np.array([_radius(poly, ctr, t) for t in ths])
        v = (r_ref - r_p) / ipd
        v = v[np.isfinite(v)]
        assert len(v) >= N_RAYS * 0.9, f"{name}/{key}: quá nhiều tia không đo được"
        out[key] = {
            "cover_pct": float((v <= RING_MAX_DEFICIT_IPD).mean() * 100.0),
            "max": float(v.max()),
        }
    return out


# ══════════════════════════════════════════════════════════════════════════════════════════════
# NHÓM "bang" — bảng tĩnh, không cần ảnh
# ══════════════════════════════════════════════════════════════════════════════════════════════

def _ts_pairs(path: Path, const: str) -> list[tuple[int, int]]:
    body = path.read_text(encoding="utf-8").split(f"export const {const}")[1].split("];")[0]
    return [(int(a), int(b)) for a, b in re.findall(r"\[\s*(\d+)\s*,\s*(\d+)\s*\]", body)]


def _ts_ints(path: Path, const: str) -> list[int]:
    body = path.read_text(encoding="utf-8").split(f"export const {const}")[1].split("];")[0]
    return [int(x) for x in re.findall(r"-?\d+", body.split("[", 1)[1])]


@test("bang")
def test_outline_ids_la_dung_vong_face_oval_chinh_thuc():
    """
    Bắt phép "thay toạ độ theo id" mất cơ sở.

    UI dời 36 đỉnh của FACEMESH_FACE_OVAL sang toạ độ đã chiếu bằng cách tra `outline_ids`.
    Phép đó chỉ hợp lệ khi OUTLINE_IDS ĐÚNG LÀ tập đỉnh của vòng oval chính thức — và khi thứ
    tự của nó là thứ tự VÒNG, vì `key_frame.ring` neo theo đúng thứ tự đó. Sai một trong hai
    thì viền vẫn vẽ ra nhưng nối chéo mặt.
    """
    edges = _ts_pairs(LIB_DIR / "facemeshConnections.ts", "FACEMESH_FACE_OVAL")
    assert len(edges) == 36, len(edges)
    adj: dict[int, list[int]] = {}
    for a, b in edges:
        adj.setdefault(a, []).append(b)
        adj.setdefault(b, []).append(a)
    assert all(len(v) == 2 for v in adj.values()), "vòng oval không phải chu trình đơn"

    start = edges[0][0]
    ring, prev, cur = [start], None, start
    while True:
        nxt = [x for x in adj[cur] if x != prev]
        prev, cur = cur, nxt[0]
        if cur == start:
            break
        ring.append(cur)
    assert len(ring) == 36, len(ring)
    assert set(ring) == set(keyframe.OUTLINE_IDS), "OUTLINE_IDS lệch tập đỉnh vòng oval"

    # Thứ tự vòng: cho phép lệch pha / đảo chiều, KHÔNG cho phép xáo trộn.
    ids = list(keyframe.OUTLINE_IDS)
    k = ring.index(ids[0])
    fwd = ring[k:] + ring[:k]
    bwd = list(reversed(fwd[1:])) + [fwd[0]]
    assert ids in (fwd, [fwd[0]] + bwd[:-1]) or ids == fwd, \
        f"OUTLINE_IDS không theo thứ tự vòng của FACEMESH_FACE_OVAL: {ids[:6]} vs {fwd[:6]}"

    app_ids = _ts_ints(LIB_DIR / "keyframeTable.ts", "KEY_OUTLINE_IDS")
    assert app_ids == ids, "KEY_OUTLINE_IDS của app lệch OUTLINE_IDS của engine"


@test("bang")
def test_bang_canh_app_khong_troi_khoi_bang_engine():
    """
    Bắt `keyframeTable.ts` trôi khỏi `keyframe.MESH_EDGES` — file đó KHAI là sinh từ engine.

    App cố ý chỉ lấy 234 cạnh NỘI-BỘ-PHẬN trong 438 cạnh của engine (header của chính file nói
    "lưới chỉ nối TRONG bộ phận"). Đó là thiết kế, không phải mất mát — nhưng phải là ĐÚNG tập
    con đó, sinh lại được bằng máy, chứ không phải một bảng chép tay đã lệch.

    Và trong 234 cạnh ấy có ĐỦ 36 cạnh vòng oval: lớp "part mesh" KHÔNG hề thiếu viền, nó vẽ
    viền ở TOẠ ĐỘ THÔ. Đó là lý do phải dời toạ độ chứ không phải thêm cạnh.
    """
    eng = {tuple(sorted(e)) for e in keyframe.MESH_EDGES}
    app = {tuple(sorted(e)) for e in _ts_pairs(LIB_DIR / "keyframeTable.ts", "KEY_MESH_EDGES")}
    assert len(eng) == 438, len(eng)
    assert app <= eng, f"app có {len(app - eng)} cạnh KHÔNG tồn tại trong engine"

    grp = dict(keyframe.KEY_POINTS)
    inpart = {e for e in eng if grp.get(e[0]) == grp.get(e[1])}
    assert app == inpart, (
        f"app {len(app)} cạnh ≠ tập nội-bộ-phận {len(inpart)} của engine; "
        f"thiếu {len(inpart - app)}, thừa {len(app - inpart)}")

    oval = {i for i, g in keyframe.KEY_POINTS.items() if g == "face_oval"}
    ring_edges = {e for e in app if e[0] in oval and e[1] in oval}
    assert len(ring_edges) == 36, f"vòng oval trong bảng app: {len(ring_edges)} cạnh"


# ══════════════════════════════════════════════════════════════════════════════════════════════
# NHÓM "ui" — lớp hiển thị có THẬT SỰ vẽ vành không
# ══════════════════════════════════════════════════════════════════════════════════════════════

def _strip_comments(s: str) -> str:
    """
    Bỏ chú thích trước khi kiểm.

    Đã trả giá: bản đầu của cổng này chỉ tìm chuỗi "rimD" trong khối JSX, và khi thử phá hoại
    (xoá đúng dòng vẽ vành khỏi `key_skeleton`) nó vẫn XANH — vì chú thích ngay trên dòng đó có
    nhắc chữ "rimD". Một cổng đọc mã nguồn mà đọc cả lời bình thì nó đang kiểm lời hứa, không
    kiểm mã.
    """
    return re.sub(r"//[^\n]*", "", re.sub(r"/\*.*?\*/", "", s, flags=re.S))


def _layer_block(src: str, layer: str) -> str:
    """Thân JSX của `{on.<layer> ? … }` — cắt theo cân bằng ngoặc (không đoán số dòng), đã bỏ
    chú thích."""
    m = re.search(rf"\{{on\.{layer} \?", src)
    assert m, f"không tìm thấy khối on.{layer} trong FaceOverlay.tsx"
    i, depth = m.start(), 0
    for j in range(m.start(), len(src)):
        if src[j] == "{":
            depth += 1
        elif src[j] == "}":
            depth -= 1
            if depth == 0:
                return _strip_comments(src[i:j + 1])
    raise AssertionError(f"khối on.{layer} không đóng ngoặc")


@test("ui")
def test_ba_lop_hien_thi_deu_ve_vanh_mo_rong():
    """
    ĐÂY LÀ CÁI CHỐT CHỐNG HỒI QUY.

    Lỗi này quay lại được lần hai vì engine trả đủ dữ liệu mà UI không đọc — không phép đo nào
    bên engine nhìn thấy được chuyện đó. Nên case này đọc thẳng mã nguồn UI: cả ba lớp vẽ vòng
    quanh mặt (`mesh`, `key_mesh`, `key_skeleton`) phải chạm tới vành đã chiếu.

    Bỏ vành khỏi bất kỳ lớp nào → ĐỎ ngay, kèm tên lớp.
    """
    src = _strip_comments((APP_DIR / "FaceOverlay.tsx").read_text(encoding="utf-8"))

    # Vành dựng từ `key_frame`, ưu tiên `ring` (vành dày) và có đường lùi về `outline`.
    assert re.search(r"const\s+kf\s*=\s*cs\?\.key_frame", src), \
        "FaceOverlay không còn dựng vành từ cs.key_frame"
    assert "kf.ring?.length ? kf.ring : kf.outline" in src, \
        "vành không còn ưu tiên key_frame.ring (vành dày) — 36 neo nối thẳng cắt vào mặt"

    for layer in ("mesh", "key_mesh", "key_skeleton"):
        blk = _layer_block(src, layer)
        assert "rimD" in blk, (
            f"lớp '{layer}' KHÔNG vẽ vành mở rộng (rimD) — nó sẽ dừng ở vòng oval thô, "
            f"đúng lỗi mà cổng này sinh ra để chặn")

    # `key_mesh` vẽ bảng cạnh 234 của nó TRÊN toạ độ mesh, nên 36 đỉnh oval phải được DỜI sang
    # bản đã chiếu (`rimAt`) — không dời là bảng cạnh đó tự kéo vòng bao về oval thô.
    blk = _layer_block(src, "key_mesh")
    assert "rimAt" in blk, "lớp 'key_mesh' không dời toạ độ 36 đỉnh oval sang bản đã chiếu"

    # `mesh` thì KHÔNG được vẽ vòng oval nữa — kể cả bản đã chiếu.
    #
    # 31/07 chiều Đại ca xem overlay và bác bản trước: "bạn vẫn giữ cái đường line cũ bị lỗi lúc
    # trước và nối ra ngoài, tôi ko muốn như vầy". Bản đó vẽ BA thứ chồng nhau — oval thô (mờ),
    # nan nối thô→chiếu, và vành — tức là vẽ ra cả cái sai lẫn cái đúng rồi bắt người xem tự
    # phân biệt. Nay lớp 1 chỉ còn MỘT vòng: vành mở rộng.
    #
    # Nên phép đo ở đây đổi chiều: với `mesh`, cổng không hỏi "có dời toạ độ chưa" mà hỏi
    # "có còn vẽ vòng oval nào không". Vẫn ĐỎ khi ai đó dựng lại oval thô — đúng thứ cổng này
    # sinh ra để chặn — và ĐỎ thêm cả khi ai vẽ lại nan.
    blk = _layer_block(src, "mesh")
    assert "FACEMESH_FACE_OVAL" not in blk, (
        "lớp 'mesh' vẽ lại vòng oval (thô hay đã chiếu đều không được) — lớp 1 chỉ có MỘT vòng "
        "là vành mở rộng; xem lệnh 31/07 trong FaceOverlay.tsx")
    assert "fm_spoke" not in blk, "lớp 'mesh' vẽ lại nan vành — đã gỡ theo lệnh 31/07"


@test("ui")
def test_hai_lop_khung_khong_dung_chung_mau():
    """
    Bắt `key_mesh` và `key_skeleton` trùng màu.

    Trùng màu là lý do lỗi bị đọc sai một vòng: bật riêng "part mesh" không thấy vòng bao, người
    dùng kết luận "lớp khung mất viền" trong khi lớp `key_skeleton` cạnh đó vẫn vẽ đúng. Hai
    công tắc khác nhau thì phải nói được hai câu khác nhau.
    """
    src = _strip_comments((APP_DIR / "FaceOverlay.tsx").read_text(encoding="utf-8"))
    color: dict[str, str] = {}
    for mid in ("key_mesh", "key_skeleton"):
        # Neo vào bản ghi của BẢNG NÉT (`id` + `layer` liền nhau, rồi `color` trong cùng object
        # — `[^{}]` chặn không cho vắt sang bản ghi khác). Bảng CÔNG TẮC cũng có `id: 'key_mesh'`
        # nhưng không có `color`, nên không neo thì regex nhảy sang mark kế tiếp.
        m = re.search(rf"id:\s*'{mid}',\s*layer:\s*'[a-z_]+',[^{{}}]*?color:\s*'(#[0-9a-fA-F]+)'",
                      src, re.S)
        assert m, f"không đọc được màu của mark {mid}"
        color[mid] = m.group(1).lower()
    assert color["key_mesh"] != color["key_skeleton"], f"hai lớp trùng màu {color}"


# ══════════════════════════════════════════════════════════════════════════════════════════════
# NHÓM "phu" — độ phủ trên ảnh thật
# ══════════════════════════════════════════════════════════════════════════════════════════════

@test("phu")
def test_vanh_mo_rong_bao_tron_mat_moi_anh():
    """
    CỔNG CHÍNH: vành mở rộng phải ôm ngoài (hoặc chạm) mép da thật.

    ≥99% số tia hụt ≤ 0.02·IPD, và hụt lớn nhất ≤ 0.02·IPD, trên cả 10 ảnh — kể cả nghiêng 29°,
    cận mặt IPD 448 px, và ảnh có vật che má.
    """
    bad = []
    for name in GATE_IMAGES:
        m = _measure(name)["ring"]
        if m["cover_pct"] < RING_MIN_COVER_PCT or m["max"] > RING_MAX_DEFICIT_IPD:
            bad.append(f"{name}: phủ {m['cover_pct']:.1f}% (cần ≥{RING_MIN_COVER_PCT}), "
                       f"hụt max {m['max']:.4f} IPD (cần ≤{RING_MAX_DEFICIT_IPD})")
    assert not bad, "vành KHÔNG bao trọn mặt:\n    " + "\n    ".join(bad)


@test("phu")
def test_thuoc_do_co_rang():
    """
    CHỐT CHỐNG PHÉP THỬ RỖNG — case này phải TRƯỢT vòng oval thô.

    Không có nó thì cổng trên có thể xanh vì phép đo hỏng chứ không vì lớp vẽ đúng. Đo lại:
    vòng thô phải hụt > 0.15·IPD ở MỌI ảnh (thấp nhất đo được 0.242 trên ảnh trực diện), và
    phải TRƯỢT chính ngưỡng mà vành vừa vượt qua.
    """
    weak = []
    for name in GATE_IMAGES:
        m = _measure(name)["raw_oval"]
        if m["max"] <= RAW_MIN_DEFICIT_IPD:
            weak.append(f"{name}: oval thô chỉ hụt {m['max']:.4f} IPD")
        if m["cover_pct"] >= RING_MIN_COVER_PCT:
            weak.append(f"{name}: oval thô LỌT cổng ({m['cover_pct']:.1f}%) — phép đo đã hỏng")
    assert not weak, "thước đo mất răng:\n    " + "\n    ".join(weak)


@test("phu")
def test_vanh_day_hon_han_36_neo_noi_thang():
    """
    Bắt ai đó thay vành dày bằng đa giác 36 neo cho "gọn".

    36 neo đều nằm trên đường bao, nên nghe như đủ — nhưng DÂY CUNG giữa hai neo cắt vào trong,
    và trên `demo_train_48` phần cắt đó là 0.218·IPD ≈ 97 px. Case này đòi vành dày phải TỐT
    HƠN HẲN 36 neo ở ít nhất một ảnh, để khác biệt đó không bị coi là làm màu.
    """
    gain = []
    for name in GATE_IMAGES:
        m = _measure(name)
        gain.append(m["outline36"]["max"] - m["ring"]["max"])
    assert max(gain) > 0.05, f"vành dày không hơn 36 neo ở đâu cả: max lợi {max(gain):.4f} IPD"


@test("phu")
def test_hinh_hoc_vanh_khong_phu_thuoc_kho_anh():
    """
    Bất biến (c): toạ độ chuẩn hoá bất biến theo khổ ảnh.

    Cùng ảnh dò ở 900 px và 1200 px, vành chuẩn hoá về [0,1] phải trùng nhau. Sai chỗ này thì
    ngưỡng IPD ở trên chỉ đúng cho đúng một khổ preview.
    """
    name = "demo_train_22.JPG"
    src = core.imread(str(DEMO_DIR / name))
    t = tuning.EngineTuning()
    got = []
    for side in (900, 1200):
        h, w = src.shape[:2]
        s = min(1.0, side / max(h, w))
        bgr = core.to_float(cv2.resize(src, (max(1, round(w * s)), max(1, round(h * s))),
                                       interpolation=cv2.INTER_AREA))
        face = landmarks.detect(bgr, oval_points=t.oval_points)[0]
        cs = masks.MaskCache(bgr, face, t).contours
        assert cs is not None
        ring, anch = keyframe.outline_ring(np.asarray(face.pts, np.float64),
                                           np.asarray(cs.face_boundary.points_xy, np.float64))
        got.append(ring[anch] / np.array([bgr.shape[1], bgr.shape[0]], np.float64))
    d = np.linalg.norm(got[0] - got[1], axis=1).max()
    assert d < 0.02, f"vành lệch {d:.4f} (chuẩn hoá) giữa hai khổ ảnh"


# ══════════════════════════════════════════════════════════════════════════════════════════════
# NHÓM `ctrl` — LỚP ĐIỂM ĐIỀU KHIỂN PHẢI LÀ CHÍNH TẬP ENGINE ĐANG CẦM
# ══════════════════════════════════════════════════════════════════════════════════════════════
#
# BỆNH NÀY LÀ ANH EM RUỘT VỚI BỆNH Ở ĐẦU FILE, chỉ khác chỗ đứng. Ở trên, hai lớp hiển thị dừng
# ở vòng oval THÔ. Ở đây, lớp "điểm điều khiển" của `landmark_overlay` dựng lại một tập điểm
# KHÔNG CÒN TỒN TẠI trong engine: `f.oval[::3] + f.pts[::12]` = 87 điểm và vòng neo 32 góc, trong
# khi engine THẬT đã chạy `anatomy.build()` từ lâu = 28 điểm mặt +
# 20 neo. Đo 31/07 trên 9 ảnh (yaw −23.1…+29.0):
#
#   · số điểm sai gấp 3, số neo sai 32/20 — lớp khai "cho thấy engine ĐANG dùng gì" nói dối cả
#     hai con số;
#   · 19.1–57.4% điểm viền thụt vào trong mép da, sâu nhất 0.501·IPD (demo_train_18);
#   · điểm trong mặt lấy thưa theo CHỈ SỐ MẢNG, mà id MediaPipe không sắp theo không gian —
#     Đại ca nhìn ảnh chụp màn hình: "các point bên trong nhìn nó rãi rác, ko theo quy tắc nào";
#   · `moving` duyệt `reshape.SLIDERS` (40 khoá) trong khi engine chạy `anatomy.SPEC` (48), nên
#     8 thanh không bao giờ làm sáng điểm nào.
#
# Không có thước máy nào nhìn thấy bất kỳ điều nào trong bốn điều trên — cùng đúng lý do đã để
# lỗi vòng oval thô quay lại lần hai. Nhóm này là thước đó.

def _ctrl_of(name: str):
    """`(face, boundary_px, lớp điểm điều khiển)` — cùng đường mà `landmark_overlay` đi."""
    from retouch import pipeline
    face, cs = _fixture(name)
    bnd = np.asarray(cs.face_boundary.points_xy, np.float64)
    ring, anch = keyframe.outline_ring(np.asarray(face.pts, np.float64), bnd)
    outline = ring[anch]
    proj = {int(i): outline[k] for k, i in enumerate(keyframe.OUTLINE_IDS)}
    return face, bnd, pipeline._control_layer(face, RetouchParams().reshape, proj)


def _deficit(pts: np.ndarray, bnd: np.ndarray, ipd: float) -> np.ndarray:
    """Hụt của TỪNG ĐIỂM vào trong `bnd`, đơn vị IPD — tia đi qua chính điểm đó, dùng `_radius`
    y như cả file. Dương = điểm nằm THỤT VÀO TRONG mép da."""
    ctr = bnd.mean(axis=0)
    out = []
    for p in np.asarray(pts, np.float64).reshape(-1, 2):
        th = float(np.arctan2(p[1] - ctr[1], p[0] - ctr[0]))
        out.append((_radius(bnd, ctr, th) - float(np.linalg.norm(p - ctr))) / ipd)
    return np.asarray(out) if out else np.zeros(0)


def _border_pts(cl: dict) -> np.ndarray:
    """Điểm của lớp điều khiển có id thuộc vòng viền mặt chính thức."""
    pts = np.vstack([cl["support"], cl["moving"]])
    ids = list(cl["support_ids"]) + list(cl["moving_ids"])
    sel = [k for k, i in enumerate(ids) if i in set(keyframe.OUTLINE_IDS)]
    return pts[sel] if sel else np.zeros((0, 2))


def _sorted_pts(a: np.ndarray) -> np.ndarray:
    """Sắp tất định để so hai TẬP điểm không phụ thuộc thứ tự (support/moving cắt lại thứ tự)."""
    a = np.round(np.asarray(a, np.float64).reshape(-1, 2), 3)
    return a[np.lexsort((a[:, 1], a[:, 0]))]


@test("ctrl")
def test_diem_vien_bam_mep_da():
    """
    CỔNG CHÍNH CỦA NHÓM: mọi điểm viền của lớp điều khiển phải nằm trên (hoặc ngoài) mép da.

    BẢNG ĐO 9 ẢNH — %điểm viền hụt >0.02·IPD | hụt max (·IPD):
      ảnh              yaw    IPD   TRƯỚC (oval[::3])   SAU (đã chiếu)
      demo_train_25   +29.0   119    57.4% | 0.453       0.0% | 0.000
      demo_train_11   −23.1   123    48.9% | 0.424       0.0% | 0.000
      demo_train_22   +20.9   106    51.1% | 0.381       0.0% | 0.000
      demo_train_3    −19.5   143    34.0% | 0.309       0.0% | 0.000
      demo_train_47   −17.7   252    53.2% | 0.366       0.0% | 0.000
      demo_train_48   −17.3   251    42.6% | 0.396       0.0% | 0.000
      demo_train_18    +8.1   132    42.6% | 0.501       0.0% | 0.000
      demo_train_26    +1.7   154    29.8% | 0.248       0.0% | 0.000
      demo_train_1     −6.4   118    19.1% | 0.372       0.0% | 0.000
    """
    bad = []
    for name in GATE_IMAGES:
        face, bnd, cl = _ctrl_of(name)
        b = _border_pts(cl)
        if len(b) == 0:
            bad.append(f"{name}: lớp điều khiển KHÔNG có điểm viền nào — id đã mất")
            continue
        d = _deficit(b, bnd, float(face.ipd))
        if d.max() > CTRL_MAX_DEFICIT_IPD:
            bad.append(f"{name}: {int((d > CTRL_MAX_DEFICIT_IPD).sum())}/{len(d)} điểm viền "
                       f"thụt vào trong, sâu nhất {d.max():.4f}·IPD "
                       f"(cần ≤{CTRL_MAX_DEFICIT_IPD})")
    assert not bad, "điểm viền KHÔNG bám mép da:\n    " + "\n    ".join(bad)


@test("ctrl")
def test_thuoc_do_diem_vien_co_rang():
    """
    CHỐT CHỐNG PHÉP THỬ RỖNG — chính phép đo trên phải ĐÁNH TRƯỢT lớp cũ.

    Không có case này thì `test_diem_vien_bam_mep_da` có thể xanh vì thước hỏng chứ không vì
    lớp vẽ đúng. Ở đây dựng lại NGUYÊN VĂN tập điểm cũ (`f.oval[::3]`) và đòi nó phải trượt
    ngưỡng mà bản mới vừa vượt qua — ở CẢ 9 ảnh, kể cả ảnh trực diện.
    """
    weak = []
    for name in GATE_IMAGES:
        face, cs = _fixture(name)
        bnd = np.asarray(cs.face_boundary.points_xy, np.float64)
        d = _deficit(np.asarray(face.oval[::3], np.float64), bnd, float(face.ipd))
        if d.max() <= CTRL_MAX_DEFICIT_IPD:
            weak.append(f"{name}: oval[::3] chỉ hụt {d.max():.4f}·IPD — phép đo đã hỏng")
    assert not weak, "thước đo mất răng:\n    " + "\n    ".join(weak)


@test("ctrl")
def test_tap_diem_overlay_khop_tung_toa_do_voi_engine():
    """
    BẮT LẠI ĐÚNG BỆNH "BẢN SAO ĐÃ CHẾT": overlay phải vẽ CHÍNH tập điểm `anatomy.build()` trả
    về, không phải một tập tự dựng trùng ý tưởng.

    Không kiểm bằng SỐ LƯỢNG thôi — số lượng trùng nhau vẫn có thể là hai tập khác hẳn. Kiểm
    TỪNG TOẠ ĐỘ, so như hai TẬP (support/moving cắt lại thứ tự nên không so theo chỉ số).

    Ngoại lệ DUY NHẤT được phép sai khác: điểm có id thuộc `OUTLINE_IDS` được vẽ ở vị trí ĐÃ
    CHIẾU lên `face_boundary` — luật của `keyframe.py`, và `key_frame.outline` là nguồn duy
    nhất của vị trí đó. Case này đòi phải khớp ĐÚNG bản đã chiếu ấy, không phải "gần đúng".

    Bất kỳ kiểu lấy mẫu máy móc nào quay lại (`f.oval[::3]`, `f.pts[::12]`, `f.pts[::N]`) đều
    trượt ngay ở dòng so tập điểm.
    """
    from retouch import pipeline
    bad = []
    for name in GATE_IMAGES:
        face, bnd, cl = _ctrl_of(name)
        src, _dst = anatomy.build(face, RetouchParams().reshape,
                                  budget=pipeline._OVERLAY_BUDGET)
        src = np.asarray(src, np.float64).reshape(-1, 2)
        n_ring = anatomy.RING_N
        face_src, ring_src = src[:len(src) - n_ring], src[len(src) - n_ring:]

        if len(cl["anchors"]) != n_ring:
            bad.append(f"{name}: {len(cl['anchors'])} neo, engine dùng {n_ring}")
        elif not np.allclose(_sorted_pts(cl["anchors"]), _sorted_pts(ring_src), atol=2e-3):
            bad.append(f"{name}: vòng neo overlay KHÁC vòng neo engine (`anatomy.ring_uv`)")

        got = np.vstack([cl["support"], cl["moving"]])
        if len(got) != len(face_src):
            bad.append(f"{name}: {len(got)} điểm mặt, engine dùng {len(face_src)}")
            continue

        cs_idx = anatomy.control_set(
            {k: 0.0 for k in anatomy.SPEC}, budget=pipeline._OVERLAY_BUDGET)["idx"]
        ring_kf, anch = keyframe.outline_ring(np.asarray(face.pts, np.float64), bnd)
        proj = {int(i): ring_kf[anch][k] for k, i in enumerate(keyframe.OUTLINE_IDS)}
        exp = face_src.copy()
        for k, i in enumerate(cs_idx):
            if int(i) in proj:
                exp[k] = proj[int(i)]
        if not np.allclose(_sorted_pts(got), _sorted_pts(exp), atol=2e-3):
            bad.append(f"{name}: tập toạ độ điểm mặt LỆCH tập engine (đã tính phép chiếu viền)")
    assert not bad, "overlay không vẽ tập điểm của engine:\n    " + "\n    ".join(bad)


@test("ctrl")
def test_moi_khoa_trong_SPEC_deu_lam_sang_moving():
    """
    Bắt lại lỗi `moving` duyệt `reshape.SLIDERS`.

    `SLIDERS` có 40 khoá, `anatomy.SPEC` có 48. Tám khoá chênh — brow_tilt_l/r, eye_tilt_l/r,
    face_size, feature_spacing, mouth_corner_lift, symmetrize — kéo hết cỡ mà overlay không
    sáng một điểm nào, tức người dùng nhận đúng tín hiệu "thanh này không làm gì".

    Ở đây đòi TỪNG khoá trong SPEC phải có ít nhất một giá trị làm `moving` khác rỗng. Chạy
    thẳng `_control_layer` chứ không qua `landmark_overlay`: 48 lượt hết 0.7 s, còn 48 lượt
    dựng contour thì hết vài phút — và cái cần kiểm nằm trọn trong `_control_layer`.
    """
    from retouch import pipeline
    face, _cs = _fixture(GATE_IMAGES[0])
    dead = []
    for key in anatomy.SPEC:
        for v in (60.0, -60.0):
            rp = RetouchParams().reshape
            setattr(rp, key, v)
            if len(pipeline._control_layer(face, rp, None)["moving"]):
                break
        else:
            dead.append(key)
    assert not dead, (
        f"{len(dead)} slider kéo hết cỡ mà KHÔNG làm sáng điểm nào: {dead}")

    # Và chốt lý do vì sao case này tồn tại: bảng cũ THẬT SỰ thiếu 8 khoá đó. Nếu một ngày
    # `SLIDERS` phủ đủ SPEC thì dòng này đỏ — đúng lúc nên đọc lại xem còn cần `SPEC` không.
    missing = sorted(set(anatomy.SPEC) - set(reshape.SLIDERS))
    assert missing, "reshape.SLIDERS đã phủ hết anatomy.SPEC — đọc lại lập luận của case này"


@test("ctrl")
def test_moi_diem_deu_co_nhan_vai_tro_va_vung():
    """
    Đại ca đòi "nhìn phát biết máy đang cầm những điểm nào ở đâu". Toạ độ trần không nói được
    điều đó, nên payload mang thêm nhãn — và nhãn phải ĐỦ, không được có lỗ.

    Kiểm trên preset XẤU NHẤT (`anatomy.WORST_PRESET`, 126 landmark) chứ không phải trên mặt
    nghỉ 28 điểm: lỗ nhãn chỉ lộ ra khi tập điểm nở hết cỡ.
    """
    from retouch import pipeline
    reg = pipeline._landmark_regions()
    cs = anatomy.control_set(anatomy.WORST_PRESET, budget=pipeline._OVERLAY_BUDGET)
    hole = [int(i) for i in cs["idx"] if reg.get(int(i), "khac") == "khac"]
    assert not hole, f"{len(hole)} landmark không có tên vùng: {hole}"

    face, _b, cl = _ctrl_of(GATE_IMAGES[0])
    for side in ("support", "moving"):
        n = len(cl[side])
        for suffix in ("_ids", "_roles", "_regions"):
            assert len(cl[side + suffix]) == n, \
                f"{side}{suffix} lệch độ dài với {side} ({len(cl[side + suffix])} vs {n})"
        assert set(cl[side + "_roles"]) <= set(anatomy.ROLE_NAME.values()) | {"synth", "dense"}, \
            f"{side}_roles có vai trò lạ: {sorted(set(cl[side + '_roles']))}"


@test("ctrl")
def test_payload_va_key_frame_khong_the_lech_nhau():
    """
    Chốt Ở TẦNG PAYLOAD — cái UI thật sự nhận.

    Các case trên gọi `_control_layer` trực tiếp, nên chúng KHÔNG thấy được nếu
    `landmark_overlay` quên truyền bản đồ phép chiếu vào. Case này đọc payload và đòi: mỗi điểm
    viền trong `faces[0].support/moving` phải TRÙNG TỪNG CHỮ SỐ với đỉnh cùng id trong
    `contours[0].key_frame.outline`. Cùng một mảng thì không có đường nào lệch.
    """
    from retouch import pipeline
    out = pipeline.landmark_overlay(str(DEMO_DIR / _LAND_IMG), {}, max_size=900)
    fa, cs = out["faces"][0], out["contours"][0]
    assert fa["ctrl"]["source"] == "anatomy", f"lớp điều khiển rơi về: {fa['ctrl']}"
    assert len(fa["anchors"]) == anatomy.RING_N, \
        f"payload gửi {len(fa['anchors'])} neo, engine dùng {anatomy.RING_N}"
    assert fa["ctrl"]["n_face"] == len(fa["support"]) + len(fa["moving"])

    kf = cs["key_frame"]
    by_id = dict(zip(kf["outline_ids"], kf["outline"]))
    n = 0
    for i, p in zip(list(fa["support_ids"]) + list(fa["moving_ids"]),
                    list(fa["support"]) + list(fa["moving"])):
        if i in by_id:
            assert p == by_id[i], f"điểm viền id {i} lệch key_frame.outline: {p} vs {by_id[i]}"
            n += 1
    assert n >= 12, f"chỉ {n} điểm viền được chiếu — mặt nghỉ phải có đủ 12 đỉnh OVAL_ORDER[::3]"
    assert fa["ctrl"]["outline_projected"] == n, "ctrl.outline_projected khai sai số điểm đã dời"


# ══════════════════════════════════════════════════════════════════════════════════════════════
# NHÓM `payload` — LỖI PHẢI NÓI RA THÀNH LỜI, KHÔNG ĐƯỢC IM LẶNG
# ══════════════════════════════════════════════════════════════════════════════════════════════
# Vì sao nhóm này tồn tại: `landmark_overlay` từng bọc CẢ khối contour trong một `try/except →
# contours[i] = None`. Một bug ở phần phái sinh (keyframe/faceregions) vì thế xoá luôn phần lõi,
# và `null` thì UI đọc thành "chưa có contour data" rồi lặng lẽ rơi về `anatomical_oval` + oval
# thô. Kết quả: bug hiện ra y hệt "lỗi cũ quay lại" — mesh co vào trong mặt — chứ không hiện ra
# như một lỗi. Cả buổi truy vết mới ra, nên từ nay có thước canh: payload phải TỰ TỐ CÁO.
_LAND_IMG = GATE_IMAGES[0]


def _overlay_with(patch_target, patch_attr: str):
    """Chạy `landmark_overlay` với đúng một hàm bị thay bằng hàm ném lỗi, rồi trả lại nguyên trạng."""
    from retouch import pipeline as _pipeline

    def boom(*_a, **_k):
        raise RuntimeError("giả lập bug — nhóm payload của test_landmark_coverage")

    orig = getattr(patch_target, patch_attr)
    setattr(patch_target, patch_attr, boom)
    try:
        return _pipeline.landmark_overlay(str(DEMO_DIR / _LAND_IMG), {}, max_size=900)
    finally:
        setattr(patch_target, patch_attr, orig)


@test("payload")
def test_loi_loi_contour_phai_hien_ra_trong_payload():
    """Lõi hỏng ⇒ `contours[i]` là dict CÓ `error` (kèm tên lỗi), tuyệt đối không phải `None`."""
    from retouch import contour as _contour
    out = _overlay_with(_contour, "extract")
    cs = out["contours"][0]
    assert cs is not None, (
        "contours[0] = None: payload đang IM LẶNG nuốt lỗi lõi — đây đúng là kiểu hỏng mà "
        "nhóm test này sinh ra để chặn")
    assert isinstance(cs, dict) and cs.get("error"), f"thiếu trường error, nhận: {type(cs)} {cs!r}"
    assert "contour.extract" in cs["error"], f"error phải nêu ĐÚNG bước hỏng, nhận: {cs['error']!r}"


@test("payload")
def test_loi_phai_sinh_khong_duoc_xoa_du_lieu_loi():
    """keyframe hỏng ⇒ MẤT ĐÚNG `key_frame`; `face_boundary`/`visible_skin`… vẫn phải tới UI."""
    from retouch import keyframe as _kf
    out = _overlay_with(_kf, "outline_ring")
    cs = out["contours"][0]
    assert isinstance(cs, dict) and not cs.get("error"), (
        f"một bug ở PHÁI SINH đã xoá luôn phần lõi — chính lỗi cũ: {cs!r}")
    for k in ("face_boundary", "visible_skin", "estimated_full", "anatomical_oval"):
        assert cs.get(k), f"lõi `{k}` biến mất khi phái sinh hỏng"
    assert cs.get("key_frame_error"), "mất key_frame mà payload không nói ra"
    assert "key_frame" not in cs, "key_frame hỏng thì đừng trả bản nửa vời"


@test("payload")
def test_loi_face_regions_khong_keo_do_key_frame():
    """Hai phái sinh độc lập nhau: bản đồ 30 vùng hỏng thì lớp khung vẫn còn nguyên."""
    from retouch import faceregions as _fr
    out = _overlay_with(_fr, "payload")
    cs = out["contours"][0]
    assert isinstance(cs, dict) and not cs.get("error"), f"lõi bị kéo đổ theo: {cs!r}"
    assert cs.get("face_regions_error"), "mất face_regions mà payload không nói ra"
    assert cs.get("key_frame"), "face_regions hỏng KHÔNG được làm mất key_frame"
    assert cs["key_frame"].get("ring"), "vành mở rộng phải còn — ba lớp hiển thị dựa vào nó"


@test("payload")
def test_duong_binh_thuong_khong_co_truong_loi_nao():
    """Chốt chiều ngược lại: máy chạy đúng thì KHÔNG được có trường lỗi nào (tránh báo động giả)."""
    from retouch import pipeline as _pipeline
    out = _pipeline.landmark_overlay(str(DEMO_DIR / _LAND_IMG), {}, max_size=900)
    cs = out["contours"][0]
    assert isinstance(cs, dict), f"máy này phải dựng được contour, nhận: {cs!r}"
    for k in ("error", "key_frame_error", "face_regions_error"):
        assert k not in cs, f"đường bình thường mà có `{k}`: {cs.get(k)!r}"
    assert cs.get("key_frame", {}).get("ring"), "đường bình thường phải có vành mở rộng"
    assert cs.get("face_regions"), "đường bình thường phải có bản đồ 30 vùng"


def run(selected: set[str] | None = None) -> bool:
    rows = [row for row in TESTS if not selected or row[0] in selected]
    if not rows:
        print(f"Không có test cho nhóm: {sorted(selected or ())}")
        return False
    ok = True
    for group, name, fn in rows:
        try:
            fn()
            print(f"  ĐẠT  [{group}] {name}")
        except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
            ok = False
            print(f"  HỎNG [{group}] {name}: {type(exc).__name__}: {exc}")
    print("\n" + "=" * 72)
    print(f"{'ĐẠT' if ok else 'HỎNG'} {len(rows)} case · {len({g for g, _, _ in rows})} nhóm")
    return ok


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="", help="nhóm: bang, ui, phu, ctrl, payload")
    ns = ap.parse_args()
    selected = {x.strip() for x in ns.only.split(",") if x.strip()} or None
    return 0 if run(selected) else 1


if __name__ == "__main__":
    raise SystemExit(main())
