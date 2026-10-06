"""
Bộ kiểm KHUÔN XUẤT THEO KÊNH — `settings.kenh[]` (P2-A, 23/08).

=================================================================================================
BẤT BIẾN SỐ MỘT, VÀ NÓ ĐỨNG TRƯỚC MỌI TÍNH NĂNG MỚI Ở ĐÂY
=================================================================================================
**Vắng `settings.kenh` ⇒ file xuất ra TRÙNG BIT bản trước đợt này.** Đường một-kênh là đường
của 100% người dùng hôm nay và của mọi lô đã giao; một tính năng mới không được phép đổi dù
một byte của nó.

Đo bằng sha256 của chính FILE trên đĩa, không phải `max|Δ|` giữa hai mảng — lý do đã ghi ở đầu
`test_design_export.py`: `max|Δ| = 0` vẫn để lọt việc đổi tham số nén, đổi số kênh màu, đổi
thứ tự byte. Và «bản cũ» ở đây không phải trí nhớ của ai: gate 1 chặn `_kenh_list` thành hàm
luôn trả `None` — đó ĐÚNG LÀ đường code trước đợt này — rồi so sha với đường hiện tại.

=================================================================================================
SÁU THỨ CÒN LẠI ĐƯỢC CANH
=================================================================================================
    gate 2  N kênh ⇒ N file, đúng N thư mục con, tên file GIỐNG NHAU ở mọi kênh
    gate 3  cạnh dài + tỉ lệ khung của từng file đúng bằng `khoKenh()` mà app đã hứa
    gate 4  hai kênh cùng thư mục + cùng định dạng KHÔNG ghi đè nhau (dedupe theo thư mục+tên)
    gate 5  kênh «cắt 4:5» giữ trọn khuôn mặt — không cắt cụt đầu
    gate 6  kênh «viền» không mất một pixel ảnh nào, và viền đúng màu đã chọn
    gate 7  watermark đi theo KÊNH, và `photo.design` đơn bị bỏ (không dán đúp)

Chạy:  engine/.venv/bin/python tests/test_kenh_xuat.py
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

from retouch import core, pipeline                  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"
SRC_NAME = "demo_train_1.JPG"
#: Cùng lý do và cùng con số với `test_design_export.py`: đủ lớn để face mesh chạy THẬT (gate 5
#: đứng hay đổ là ở chỗ đó), đủ nhỏ để cả bộ xong trong vài phút.
TEST_LONG_EDGE = 1100

_TMP: Path | None = None


def _tmp() -> Path:
    global _TMP
    if _TMP is None:
        _TMP = Path(tempfile.mkdtemp(prefix="kenh-xuat-"))
    return _TMP


def _src() -> Path:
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


#: Preset KHÔNG rỗng — một đường xuất chạy trên ảnh chưa chỉnh gì là một đường xuất chưa đi qua
#: nửa số bước. Cùng bộ với `test_design_export.py` để hai bộ kiểm nói về cùng một tấm ảnh.
PARAMS: dict[str, Any] = {
    "blemish": {"blemish_amount": 55},
    "skin": {"freq_sep": 45},
    "vignette": {"amount": -85, "midpoint": 30, "feather": 60},
    "color": {"temperature": 25, "saturation": -30},
}


def _kenh(kid: str, thu_muc: str, canh: int | None = None, ti_le: float | None = None,
          kieu: str = "cat", mau: str | None = None, fmt: str = "png",
          q: int = 95) -> dict[str, Any]:
    return {"id": kid, "thuMucCon": thu_muc, "maxLongEdge": canh, "tiLe": ti_le,
            "kieuVua": kieu, "mauVien": mau, "format": fmt, "quality": q,
            "jpegChroma": None}


def _render(out_dir: Path, settings_extra: dict | None = None,
            fmt: str = "png") -> dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    photo: dict[str, Any] = {"path": str(_src()), "params": dict(PARAMS),
                             "outName": "ANH_TEST"}
    settings: dict[str, Any] = {"outputDir": str(out_dir), "format": fmt, "quality": 95}
    settings.update(settings_extra or {})
    return pipeline.render_file(photo, settings)


def _kho_ky_vong(w: int, h: int, ti_le: float | None, kieu: str,
                 canh: int | None) -> tuple[int, int]:
    """
    Bản Python của `khoKenh()` bên `app/src/lib/khuonXuat.ts` — CHÉP TAY, và đó là chủ đích.

    Nếu bộ kiểm gọi thẳng hàm của engine thì nó chỉ chứng minh engine bằng chính engine. Bản
    chép tay này là bên thứ ba: nó phải khớp CẢ engine LẪN app, nên một phép làm tròn lệch ở
    bất kỳ đâu trong ba bản đều đỏ ở đây.
    """
    cw, ch = w, h
    if ti_le is not None:
        cur = cw / ch
        if kieu == "cat":
            if cur > ti_le:
                cw = max(1, round(ch * ti_le))
            else:
                ch = max(1, round(cw / ti_le))
        else:
            if cur > ti_le:
                ch = max(1, round(cw / ti_le))
            else:
                cw = max(1, round(ch * ti_le))
    if canh is not None and max(cw, ch) > canh:
        k = canh / max(cw, ch)
        cw, ch = max(1, round(cw * k)), max(1, round(ch * k))
    return cw, ch


# =================================================================================================
# GATE 1 — VẮNG `kenh` ⇒ TRÙNG BIT BẢN CŨ
# =================================================================================================

def test_gate1_khong_kenh_thi_trung_bit_ban_cu() -> None:
    """
    Chặn `_kenh_list` thành «luôn None» (= đường code trước đợt này), ghi một file; rồi bỏ chặn
    và ghi lại. Hai sha phải bằng nhau.

    Chặn ở `_kenh_list` chứ không ở `settings`: đó là ĐÚNG cái công tắc mà toàn bộ nhánh mới
    treo vào. Một bộ kiểm chỉ «không gửi kenh» thì vẫn xanh kể cả khi ai đó lỡ đổi một dòng
    trên đường chung — chặn hàm là ép nhánh mới thật sự biến mất khỏi mã đang chạy.
    """
    that = pipeline._kenh_list
    try:
        pipeline._kenh_list = lambda settings: None       # type: ignore[assignment]
        cu = _render(_tmp() / "g1_cu")
    finally:
        pipeline._kenh_list = that                         # type: ignore[assignment]
    moi = _render(_tmp() / "g1_moi")
    sha_cu, sha_moi = _sha(Path(cu["output"])), _sha(Path(moi["output"]))
    assert sha_cu == sha_moi, (
        f"đường một-kênh ĐÃ ĐỔI BIT: {sha_cu[:16]} ≠ {sha_moi[:16]}")
    assert "kenhOutputs" not in moi, "lô không có kênh mà kết quả vẫn mang 'kenhOutputs'"
    assert "kenh" not in moi, "lô không có kênh mà entry vẫn mang khoá 'kenh'"

    # Và một `kenh` RỖNG cũng phải là đường cũ — app gửi `[]` khi người dùng bỏ chọn khuôn.
    rong = _render(_tmp() / "g1_rong", {"kenh": []})
    assert _sha(Path(rong["output"])) == sha_cu, "settings.kenh = [] không đi đường cũ"


# =================================================================================================
# GATE 2 — N KÊNH ⇒ N FILE, ĐÚNG THƯ MỤC, CÙNG TÊN
# =================================================================================================

def test_gate2_moi_kenh_mot_file_trong_thu_muc_rieng() -> None:
    goc = _tmp() / "g2"
    r = _render(goc, {"kenh": [
        _kenh("web", "Web", 800),
        _kenh("fb", "Facebook", 600),
        _kenh("goc", "", None),
    ]})
    muc = r.get("kenhOutputs")
    assert isinstance(muc, list) and len(muc) == 3, f"chờ 3 entry, nhận {muc!r}"
    assert [m["kenh"] for m in muc] == ["web", "fb", "goc"], "thứ tự kênh không giữ nguyên"
    duong = [Path(m["output"]) for m in muc]
    for d in duong:
        assert d.is_file(), f"thiếu file {d}"
    assert duong[0].parent == goc / "Web"
    assert duong[1].parent == goc / "Facebook"
    assert duong[2].parent == goc, "kênh thuMucCon rỗng phải ghi thẳng vào outputDir"
    # TÊN GIỐNG NHAU Ở MỌI KÊNH: kênh phân biệt nhau bằng THƯ MỤC. Chép cả thư mục «Facebook»
    # đi gửi khách thì tên file phải khớp tên gốc, không mang hậu tố của một kênh nào.
    assert len({d.name for d in duong}) == 1, f"tên file lệch giữa các kênh: {[d.name for d in duong]}"
    assert duong[0].name == "ANH_TEST.png"
    # Hình trả về: entry đầu được nâng lên mức trên cùng cho mọi caller cũ.
    assert r["output"] == str(duong[0]) and r["kenh"] == "web"


# =================================================================================================
# GATE 3 — KHỔ FILE ĐÚNG BẰNG LỜI HỨA CỦA APP
# =================================================================================================

def test_gate3_kho_file_khop_cong_thuc_cua_app() -> None:
    goc = _tmp() / "g3"
    # Khung nguồn = khổ file của một kênh «giữ nguyên, không thu» — lấy bằng chính engine để
    # không phải đoán khung sau crop/xoay.
    do = _render(_tmp() / "g3_do", {"kenh": [_kenh("do", "", None)]})
    w0, h0 = int(do["kenhOutputs"][0]["width"]), int(do["kenhOutputs"][0]["height"])

    ke = [
        _kenh("a", "A", 800),                       # chỉ thu
        _kenh("b", "B", 800, 0.8, "cat"),           # cắt 4:5 rồi thu
        _kenh("c", "C", 800, 9 / 16, "cat"),        # cắt 9:16 rồi thu
        _kenh("d", "D", 800, 1.5, "vien", "#101010"),   # lồng vừa 3:2 + viền
        # TỈ LỆ CHỈ HƠI KHÁC tỉ lệ ảnh — ca đã bắt được một bug thật: một `max(w, …)` so chiều
        # ngang với chiều dọc làm khung nở quá tay (3000×2000 ép 1,4 ra 3000×3000). Giữ ca này.
        _kenh("e", "E", None, 0.72, "vien", "#ffffff"),
        _kenh("f", "F", None, 0.60, "cat"),
    ]
    r = _render(goc, {"kenh": ke})
    for k, m in zip(ke, r["kenhOutputs"], strict=True):
        cho_w, cho_h = _kho_ky_vong(w0, h0, k["tiLe"], k["kieuVua"], k["maxLongEdge"])
        assert (m["width"], m["height"]) == (cho_w, cho_h), (
            f"kênh {k['id']}: file {m['width']}×{m['height']}, công thức app hứa {cho_w}×{cho_h}")
        # Và khổ báo về phải là khổ FILE THẬT, không phải một con số engine tự khai.
        img = core.imread(Path(m["output"]))
        assert img is not None and img.shape[1] == cho_w and img.shape[0] == cho_h, (
            f"kênh {k['id']}: pixel trên đĩa {None if img is None else img.shape[:2]} "
            f"≠ {cho_h}×{cho_w}")


# =================================================================================================
# GATE 4 — HAI KÊNH CÙNG THƯ MỤC KHÔNG ĐƯỢC NUỐT NHAU
# =================================================================================================

def test_gate4_hai_kenh_cung_thu_muc_khong_ghi_de() -> None:
    """
    Hai kênh «Web 800» và «Web 400» cùng đổ vào thư mục «Web» với cùng định dạng là CÙNG một
    đường dẫn. Bản chưa chữa: tấm sau nuốt tấm trước, còn `outputs[]` vẫn kê hai entry — người
    dùng đếm hai dòng trên màn hình và tìm thấy một file trên đĩa.
    """
    goc = _tmp() / "g4"
    r = _render(goc, {"kenh": [_kenh("to", "Web", 800), _kenh("nho", "Web", 400)]})
    muc = r["kenhOutputs"]
    d0, d1 = Path(muc[0]["output"]), Path(muc[1]["output"])
    assert d0 != d1, f"hai kênh cùng thư mục ghi TRÙNG đường dẫn: {d0}"
    assert d0.is_file() and d1.is_file(), "một trong hai file đã bị nuốt"
    # ` (2)` kiểu Finder — đổi từ ` 2` trần ngày 27/08 (REL): cùng một chính sách đếm cho MỌI
    # đụng tên (trong lô lẫn chéo lô, xem `_dat_cho_xuat` + test_xuat_cheo_lo.py).
    assert d0.name == "ANH_TEST.png" and d1.name == "ANH_TEST (2).png", (
        f"tên bản trùng sai: {d0.name} / {d1.name}")
    # CẠNH DÀI, không phải chiều rộng — ảnh demo là ảnh DỌC, và đây đúng là cái bẫy §12-3 mà
    # `_export_long_edge` đã ghi sẵn: viết `width == 800` là bộ kiểm tự sập vào chính nó.
    assert max(muc[0]["width"], muc[0]["height"]) == 800
    assert max(muc[1]["width"], muc[1]["height"]) == 400


# =================================================================================================
# GATE 5 — CẮT THEO TỈ LỆ PHẢI CANH MẶT
# =================================================================================================

def test_gate5_cat_ti_le_giu_tron_khuon_mat() -> None:
    """
    Cắt 9:16 một ảnh chân dung dọc thì mất chiều NGANG; cắt 4:5 từ một khung dọc hơn thì mất
    chiều DỌC — và cái mất đi tuyệt đối không được là cái đầu.

    Phép đo: đếm pixel mặt (bằng chính `_bong_mat` mà engine dùng) còn lại trong khung cắt so
    với khung gốc. Canh giữa hình học trên ảnh có mặt lệch tâm là mất một phần; bám mặt thì
    giữ đủ. Ngưỡng 0,98 chứ không 1,0: khuôn mặt to hơn cả khung cắt là một ca hợp lệ (ảnh cận
    mặt ép 9:16), và ở ca đó luật là «mất đều hai bên», không phải «không mất».
    """
    goc = _tmp() / "g5"
    r = _render(goc, {"kenh": [_kenh("goc", "G", None), _kenh("cat", "C", None, 9 / 16, "cat")]})
    nguyen = core.imread(Path(r["kenhOutputs"][0]["output"]))
    cat = core.imread(Path(r["kenhOutputs"][1]["output"]))
    assert nguyen is not None and cat is not None
    h0, w0 = nguyen.shape[:2]
    h1, w1 = cat.shape[:2]
    assert h1 == h0, "cắt 9:16 từ khung dọc phải giữ nguyên chiều cao"
    assert w1 < w0, "khung phải hẹp lại"

    # Bóng mặt trên khung ĐẦY (chính hàm engine dùng, chạy trên ảnh nguồn qua faces_at).
    from retouch import landmarks
    from retouch.tuning import DEFAULT
    faces = pipeline.faces_at(_src(), max(h0, w0), DEFAULT)
    if not faces:
        raise AssertionError("ảnh demo phải dò ra mặt — không có mặt thì gate này vô nghĩa")
    assert isinstance(faces[0], landmarks.Face)
    xs = [f.bbox(0.35)[0] for f in faces] + [f.bbox(0.35)[2] for f in faces]
    lo, hi = max(0.0, min(xs)), min(float(w0), max(xs))

    # Khung cắt engine đã chọn — suy ngược từ chiều rộng và luật `_dat_khung`.
    x0 = pipeline._dat_khung(w1, w0, lo, hi)
    trong = max(0.0, min(x0 + w1, hi) - max(x0, lo))
    ty = trong / max(1.0, hi - lo)
    assert ty >= 0.98, f"khung cắt 9:16 chỉ giữ {ty:.0%} bề ngang khuôn mặt — đã cắt vào mặt"


# =================================================================================================
# GATE 6 — KIỂU «VIỀN» KHÔNG MẤT PIXEL NÀO, VÀ VIỀN ĐÚNG MÀU
# =================================================================================================

def test_gate6_vien_giu_tron_anh_va_dung_mau() -> None:
    goc = _tmp() / "g6"
    r = _render(goc, {"kenh": [
        _kenh("goc", "G", None),
        _kenh("vien", "V", None, 1.5, "vien", "#0000ff"),
    ]})
    nguyen = core.imread(Path(r["kenhOutputs"][0]["output"]))
    vien = core.imread(Path(r["kenhOutputs"][1]["output"]))
    assert nguyen is not None and vien is not None
    h0, w0 = nguyen.shape[:2]
    h1, w1 = vien.shape[:2]
    assert w1 >= w0 and h1 >= h0, "lồng vừa không được làm nhỏ ảnh đi"
    x0, y0 = (w1 - w0) // 2, (h1 - h0) // 2
    trong = vien[y0:y0 + h0, x0:x0 + w0]
    assert np.array_equal(trong, nguyen), "phần ảnh bên trong khung viền đã bị đổi pixel"
    # Viền: #0000ff = BGR (255, 0, 0). Lấy một cột sát mép trái.
    if x0 > 0:
        cot = vien[:, 0]
        assert int(cot[:, 0].min()) >= 250 and int(cot[:, 1].max()) <= 5 \
            and int(cot[:, 2].max()) <= 5, f"viền sai màu: {cot[0]}"


# =================================================================================================
# GATE 7 — WATERMARK ĐI THEO KÊNH, KHÔNG ĐI THEO ẢNH
# =================================================================================================

def test_gate7_watermark_theo_kenh() -> None:
    """
    `photos[i].designTheoKenh["<kenhId>"]` phải dán lên ĐÚNG kênh đó và không kênh nào khác — và
    `photos[i].design` (của riêng tấm ảnh) phải bị BỎ trên đường nhiều kênh.

    Vế thứ hai là vế dễ quên và tốn nhất: app GỘP doc của ảnh vào doc của kênh
    (`gopWatermark`) rồi mới gửi, nên nếu engine dán cả hai thì logo ra ĐÚP — và người ta chỉ
    thấy điều đó sau khi đã giao ảnh.
    """
    goc = _tmp() / "g7"
    ke = [_kenh("co", "Co", 600), _kenh("khong", "Khong", 600)]
    # Lượt 0: học khổ file của từng kênh (lớp design phải đúng khổ — `load_layer` kiểm ±0,5%).
    do = _render(_tmp() / "g7_do", {"kenh": ke})
    khos = {m["kenh"]: (int(m["width"]), int(m["height"])) for m in do["kenhOutputs"]}

    lop_dir = _tmp() / "lop"
    lop_dir.mkdir(parents=True, exist_ok=True)
    w, h = khos["co"]
    lop = np.zeros((h, w, 4), np.uint8)
    lop[: h // 4, : w // 4, :3] = (32, 200, 240)      # vuông ĐẶC góc trên-trái
    lop[: h // 4, : w // 4, 3] = 255
    lop_path = lop_dir / "wm.png"
    core.imwrite(lop_path, lop, [cv2.IMWRITE_PNG_COMPRESSION, 1])

    goc.mkdir(parents=True, exist_ok=True)
    photo: dict[str, Any] = {
        "path": str(_src()), "params": dict(PARAMS), "outName": "ANH_TEST",
        # `design` đơn PHẢI bị bỏ qua trên đường nhiều kênh — dùng CHÍNH lớp trên để nếu engine
        # lỡ dán nó thì kênh «khong» cũng có vuông cam và bộ kiểm đỏ.
        "design": {"path": str(lop_path)},
        "designTheoKenh": {"co": {"path": str(lop_path)}},
    }
    r = pipeline.render_file(photo, {"outputDir": str(goc), "format": "png", "quality": 95,
                                     "kenh": ke})
    ra = {m["kenh"]: core.imread(Path(m["output"])) for m in r["kenhOutputs"]}
    co, khong = ra["co"], ra["khong"]
    assert co is not None and khong is not None
    # Vuông cam ở góc trên-trái của kênh «co», và KHÔNG có ở kênh «khong».
    o_co = co[5, 5][:3]
    o_khong = khong[5, 5][:3]
    assert abs(int(o_co[0]) - 32) <= 6 and abs(int(o_co[1]) - 200) <= 6 \
        and abs(int(o_co[2]) - 240) <= 6, f"kênh «co» không có watermark: {o_co}"
    assert not (abs(int(o_khong[0]) - 32) <= 6 and abs(int(o_khong[1]) - 200) <= 6), (
        f"kênh «khong» KHÔNG được có watermark (photo.design phải bị bỏ): {o_khong}")
    # Ngoài vùng dán thì hai kênh phải giống nhau tới từng pixel — watermark không được rò ra.
    y = int(h * 0.8)
    assert np.array_equal(co[y], khong[y]), "watermark rò ra ngoài vùng của nó"


TESTS = [
    ("bất biến", "gate1_khong_kenh_trung_bit", test_gate1_khong_kenh_thi_trung_bit_ban_cu),
    ("ghi", "gate2_n_kenh_n_file", test_gate2_moi_kenh_mot_file_trong_thu_muc_rieng),
    ("khổ", "gate3_kho_khop_app", test_gate3_kho_file_khop_cong_thuc_cua_app),
    ("ghi", "gate4_khong_ghi_de", test_gate4_hai_kenh_cung_thu_muc_khong_ghi_de),
    ("cắt", "gate5_canh_mat", test_gate5_cat_ti_le_giu_tron_khuon_mat),
    ("cắt", "gate6_vien", test_gate6_vien_giu_tron_anh_va_dung_mau),
    ("ghép", "gate7_watermark_theo_kenh", test_gate7_watermark_theo_kenh),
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
