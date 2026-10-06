"""
Bộ kiểm CẮT KHUNG TỰ ĐỘNG — `retouch/autocrop.py`.

Chạy độc lập, không cần pytest:

    engine/.venv/bin/python tests/test_autocrop.py
    engine/.venv/bin/python tests/test_autocrop.py --only bien,tile

=================================================================================================
THỨ ĐANG ĐƯỢC CANH GIỮ
=================================================================================================
Một nút "Cắt tự động" hỏng theo ba kiểu, và chỉ MỘT trong ba là kiểu ồn ào:

    ồn ào    ném ngoại lệ → app hiện lỗi đỏ, ai cũng thấy, sửa trong một phút
    im lặng  trả hộp LÒI KHỎI BIÊN → engine kẹp lại ở cuối đường, ảnh xuất ra lệch khung mà
             không có gì báo
    im lặng  trả hộp SAI TỈ LỆ vài pixel → người dùng chọn 4:5, nhận về 4,003:5, và chỉ phát
             hiện khi in ra giấy

Nên bốn nhóm đầu canh HÌNH DẠNG của câu trả lời (biên, tỉ lệ, luôn có kết quả), và nhóm `bocuc`
canh CHẤT LƯỢNG của nó trên ảnh thật — đường mắt có thật sự rơi gần đường một phần ba không.

=================================================================================================
ẢNH THẬT, VÀ VÌ SAO PHẢI LÀ ẢNH THẬT
=================================================================================================
Cảnh dựng sẵn không kiểm được gì ở đây: quy tắc một phần ba là một phát biểu về khuôn mặt NGƯỜI,
và một hình chữ nhật vẽ tay không có mắt để mà đo. Ảnh lấy từ `bench/corpus/images/real` — bộ
đã có sẵn trong repo, KHÔNG tải gì mới.

Ảnh NHIỀU MẶT thì bộ demo không có (soát cả 45 ảnh, mỗi ảnh đúng một mặt), nên nhóm `nhom` GHÉP
hai ảnh chân dung có sẵn nằm cạnh nhau. Ghép chứ không tải: hai khuôn mặt thật, ở hai chỗ đã
biết, là đúng thứ cần để hỏi "khung có ôm trọn cả nhóm không".

MỖI ẢNH CHỈ CHẠY MODEL MỘT LẦN (`_fixture`): BiRefNet tốn ~4,5 giây một lượt, và một bộ kiểm
chạy lại nó cho từng tỉ lệ sẽ mất hơn hai phút cho một câu trả lời không đổi.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import autocrop, core, landmarks, subject      # noqa: E402

CORPUS = Path(__file__).resolve().parents[1] / "bench" / "corpus" / "images" / "real"

#: Ba ảnh chân dung thật, khác nhau ở chỗ quan trọng nhất với module này — mặt cao/thấp trong
#: khung và cỡ đầu so với khung. Ba là đủ để một hằng số bố cục lệch bị bắt, và đủ ít để bộ kiểm
#: còn chạy dưới nửa phút.
ANH = ("demo_train_1.JPG", "demo_train_12.JPG", "demo_train_26.JPG")

#: Sáu tỉ lệ Đại ca thật sự bấm trên panel, cộng tỉ lệ tự do.
TI_LE = ("", "1:1", "4:5", "3:4", "9:16", "16:9")

#: Dung sai tỉ lệ. 1 px là hợp đồng đã khai với người gọi: `_lam_tron_hop` chốt chiều cao trước
#: rồi suy bề ngang, nên sai số chỉ đến từ một lần làm tròn duy nhất (≤ 0,5 px).
SAI_SO_TI_LE_PX = 1.0

#: Dung sai của đường mắt. Module được phép trượt trong `DAI_MAT_MIN..DAI_MAT_MAX` khi biên ảnh
#: ép; cộng thêm 0,01 cho phần làm tròn về pixel nguyên ở bước cuối.
BIEN_DUONG_MAT = 0.01

_FIX: dict[str, tuple] = {}


def _fixture(name: str):
    """(ảnh làm việc float BGR, danh sách Face, alpha chủ thể) — dựng MỘT lần cho mỗi ảnh."""
    if name not in _FIX:
        src = core.imread(str(CORPUS / name))
        assert src is not None, f"không đọc được ảnh: {name}"
        _FIX[name] = _do_anh(src)
    return _FIX[name]


def _do_anh(src: np.ndarray):
    """Đưa một ảnh BGR bất kỳ về đúng bộ ba mà `de_xuat` nhận, ở khổ làm việc của module."""
    h, w = src.shape[:2]
    k = min(1.0, float(autocrop.CANH_LAM_VIEC) / max(h, w))
    lv = core.to_float(cv2.resize(src, (max(1, round(w * k)), max(1, round(h * k))),
                                  interpolation=cv2.INTER_AREA))
    faces = landmarks.detect(lv, max_faces=autocrop.SO_MAT_TOI_DA)
    tho = subject.detect(lv)
    a = None if tho is None else cv2.resize(tho, (lv.shape[1], lv.shape[0]),
                                            interpolation=cv2.INTER_LINEAR)
    return lv, faces, a


def _anh_hai_mat():
    """
    Ảnh HAI MẶT ghép từ hai chân dung có sẵn, đặt cạnh nhau trên một khung chung.

    Ghép ở khổ đã thu nhỏ (cao 900) để hai mặt đủ lớn cho detector sau khi `de_xuat` lại thu
    ảnh ghép về khổ làm việc: ghép ở khổ gốc 8192 px thì ảnh ghép rộng 10 928 px, thu về 1024
    làm mỗi khuôn mặt còn ~60 px và detector bắt đầu trượt — bài kiểm khi đó đo detector chứ
    không đo module này.
    """
    canh = 900
    cot = []
    for name in ANH[:2]:
        src = core.imread(str(CORPUS / name))
        assert src is not None, name
        h, w = src.shape[:2]
        k = canh / float(h)
        cot.append(cv2.resize(src, (max(1, round(w * k)), canh), interpolation=cv2.INTER_AREA))
    return _do_anh(np.hstack(cot))


def _y_mat(faces) -> float:
    """Đường mắt tính bằng pixel — cùng công thức mà `_moc_tu_mat` dùng, cố ý viết lại ở đây."""
    return float(np.mean([float((f.eye_l[1] + f.eye_r[1]) / 2.0) for f in faces]))


# =================================================================================================
# KHUNG CHẠY
# =================================================================================================

TESTS: list[tuple[str, str, object]] = []


def test(group: str):
    def deco(fn):
        TESTS.append((group, fn.__name__.replace("test_", ""), fn))
        return fn
    return deco


# Tên `test` làm pytest tưởng decorator ĐĂNG KÝ này là một phép thử: nó đòi fixture theo tên
# tham số và nổ «fixture 'group' not found» ở bước setup (5 files had this bug at once).
# Cờ này bảo pytest bỏ qua nó. `TESTS` và khuôn `main()` phía dưới không hề đọc `__test__`, nên
# đường chạy standalone của `npm run check:autocrop` không đổi một ly. Canh bởi check:pytest-gom.
test.__test__ = False


def _kiem_hop_le(k: autocrop.KhungCat, wf: int, hf: int, r_wh: float | None, ghi: str) -> None:
    """Ba lời hứa mà MỌI khung phải giữ, bất kể ảnh vào là gì."""
    x, y, w, h = k.box
    assert w >= 1 and h >= 1, (ghi, "khung rỗng", k.box)
    assert x >= 0 and y >= 0, (ghi, "mép âm", k.box)
    assert x + w <= wf and y + h <= hf, (ghi, "lòi khỏi biên", k.box, (wf, hf))
    rx, ry, rw, rh = k.rect
    assert 0.0 <= rx and 0.0 <= ry, (ghi, "rect âm", k.rect)
    assert rx + rw <= 1.0 + 1e-9 and ry + rh <= 1.0 + 1e-9, (ghi, "rect quá 1", k.rect)
    assert all(np.isfinite(v) for v in k.rect), (ghi, "rect có NaN/Inf", k.rect)
    if r_wh is not None:
        assert abs(w - r_wh * h) <= SAI_SO_TI_LE_PX, (ghi, "lệch tỉ lệ", w, h, r_wh)


@test("bien")
def test_khung_luon_nam_trong_anh_va_dung_ti_le():
    """
    18 tổ hợp (3 ảnh × 6 tỉ lệ): không hộp nào lòi khỏi biên, không hộp nào lệch tỉ lệ quá 1 px.

    Đây là cổng KHÔNG ĐƯỢC PHÉP đỏ vì một lý do nào khác ngoài lỗi thật: mọi nhánh của module —
    kẹp biên, nới chiều cao lên trần, trượt tránh khớp, làm tròn pixel — đều đổ ra đúng chỗ này.
    """
    for name in ANH:
        lv, faces, a = _fixture(name)
        hf, wf = lv.shape[:2]
        for asp in TI_LE:
            k = autocrop.de_xuat(lv, asp, faces=faces, alpha=a)
            _kiem_hop_le(k, wf, hf, autocrop.phan_tich_ti_le(asp), f"{name} {asp!r}")


@test("bocuc")
def test_mat_roi_gan_duong_mot_phan_ba_tren_anh_that():
    """
    Đường mắt ĐO LẠI TỪ LANDMARK (không đọc `eye_line` engine tự khai) phải nằm trong dải
    0,28–0,40 của khung, và với tỉ lệ dọc/vuông thì phải sát 1/3.

    Đo lại thay vì tin trường engine trả về là cố ý: `eye_line` là lời KHAI của module, và một
    bộ kiểm đọc lời khai của thứ nó đang kiểm thì không kiểm gì cả.
    """
    so_do = []
    for name in ANH:
        lv, faces, a = _fixture(name)
        assert faces, name
        ym = _y_mat(faces)
        for asp in TI_LE:
            k = autocrop.de_xuat(lv, asp, faces=faces, alpha=a)
            _, y, _, h = k.box
            f = (ym - y) / float(h)
            so_do.append((name, asp, round(f, 4)))
            assert autocrop.DAI_MAT_MIN - BIEN_DUONG_MAT <= f <= autocrop.DAI_MAT_MAX + BIEN_DUONG_MAT, \
                (name, asp, "đường mắt ngoài dải", f)
            # `eye_line` engine khai phải khớp phép đo độc lập ở đây (sai số làm tròn pixel).
            assert k.eye_line is not None and abs(k.eye_line - f) < 0.02, (name, asp, k.eye_line, f)
    print("        đường mắt đo được:", so_do)


@test("bocuc")
def test_giu_tron_dinh_dau_va_cam_khi_ti_le_con_cho():
    """
    Với tỉ lệ DỌC (9:16) — tỉ lệ rộng rãi nhất về chiều cao trên một ảnh chân dung dọc — khung
    phải giữ trọn đỉnh đầu VÀ cằm, và `reason_vi` phải nói đúng chuyện đó.

    Cặp "kết quả đo" ↔ "câu lý do" phải khớp nhau. Một câu lý do nói "giữ trọn đỉnh đầu" trên
    một khung đã xén mất đỉnh đầu còn tệ hơn không có câu nào: nó dạy người dùng bỏ qua dòng chữ.
    """
    for name in ANH:
        lv, faces, a = _fixture(name)
        m = autocrop._moc_tu_mat(faces, a)
        k = autocrop.de_xuat(lv, "9:16", faces=faces, alpha=a)
        _, y, _, h = k.box
        assert y <= m.y_dinh_dau + 1.0, (name, "cắt mất đỉnh đầu", y, m.y_dinh_dau)
        assert y + h >= m.y_cam - 1.0, (name, "cắt vào cằm", y + h, m.y_cam)
        assert "giữ trọn đỉnh đầu" in k.reason_vi, (name, k.reason_vi)
        assert "crown kept" in k.reason_en, (name, k.reason_en)


@test("bocuc")
def test_ly_do_va_diem_tin_cay_luon_noi_duoc_thanh_cau():
    """Mọi khung phải mang lý do song ngữ không rỗng và điểm tin cậy trong 0,05..0,95."""
    for name in ANH:
        lv, faces, a = _fixture(name)
        for asp in TI_LE:
            k = autocrop.de_xuat(lv, asp, faces=faces, alpha=a)
            assert k.reason_vi.strip() and k.reason_en.strip(), (name, asp)
            assert 0.05 <= k.confidence <= 0.95, (name, asp, k.confidence)
            assert k.basis == "faces" and k.n_faces == 1, (name, asp, k.basis, k.n_faces)


@test("nhom")
def test_nhieu_mat_thi_khung_om_tron_nhom():
    """
    Ảnh hai mặt: engine phải thấy đủ hai, và khung phải ôm TRỌN cả hai viền mặt.

    Chỉ kiểm ở các tỉ lệ mà bề ngang còn đủ chỗ (tự do · 16:9 · 1:1 — cả ba đều rộng hơn hoặc
    bằng nhóm). Với 9:16 thì khung hẹp hơn cả nhóm là chuyện HÌNH HỌC, không phải lỗi: ở đó hợp
    đồng đổi thành "canh giữa nhóm và nói ra", và dòng cuối kiểm đúng điều ấy.
    """
    lv, faces, a = _anh_hai_mat()
    hf, wf = lv.shape[:2]
    assert len(faces) == 2, f"ảnh ghép phải có 2 mặt, dò được {len(faces)}"
    oval = np.concatenate([np.asarray(f.oval, np.float64) for f in faces], axis=0)
    gx0, gx1 = float(oval[:, 0].min()), float(oval[:, 0].max())
    gy0, gy1 = float(oval[:, 1].min()), float(oval[:, 1].max())

    for asp in ("", "16:9", "1:1"):
        k = autocrop.de_xuat(lv, asp, faces=faces, alpha=a)
        _kiem_hop_le(k, wf, hf, autocrop.phan_tich_ti_le(asp), f"hai mặt {asp!r}")
        x, y, w, h = k.box
        assert x <= gx0 + 1 and x + w >= gx1 - 1, (asp, "nhóm lòi ngang", (x, w), (gx0, gx1))
        assert y <= gy0 + 1 and y + h >= gy1 - 1, (asp, "nhóm lòi dọc", (y, h), (gy0, gy1))
        assert k.n_faces == 2 and "khung ôm trọn nhóm" in k.reason_vi, (asp, k.reason_vi)

    # Khung hẹp hơn nhóm: vẫn hợp lệ, và câu lý do phải THÚ NHẬN chuyện đó.
    hep = autocrop.de_xuat(lv, "9:16", faces=faces, alpha=a)
    _kiem_hop_le(hep, wf, hf, autocrop.phan_tich_ti_le("9:16"), "hai mặt 9:16")
    if not (hep.box[0] <= gx0 + 1 and hep.box[0] + hep.box[2] >= gx1 - 1):
        assert "hẹp hơn nhóm mặt" in hep.reason_vi, hep.reason_vi


@test("khongmat")
def test_khong_co_mat_van_tra_khung_hop_le():
    """
    Ba ca không có mặt, ba hợp đồng khác nhau — và không ca nào được phép ném.

      · CÓ chủ thể, không mặt   → `basis == "subject"`, khung bám hộp bao chủ thể
      · KHÔNG chủ thể, không mặt → `basis == "center"`, khung giữa, và lý do NÓI RA điều đó
      · ảnh bé xíu (3×3)         → vẫn ra một hộp ≥ 1 px, không chia cho 0

    Ca thứ hai là ca dễ bị làm ẩu nhất: trả một khung giữa mà im lặng thì người dùng tưởng engine
    đã "nhìn thấy" gì đó và tin vào một hộp hoàn toàn ngẫu nhiên.
    """
    lv, _, a = _fixture(ANH[0])
    hf, wf = lv.shape[:2]

    for asp in TI_LE:
        k = autocrop.de_xuat(lv, asp, faces=[], alpha=a)
        _kiem_hop_le(k, wf, hf, autocrop.phan_tich_ti_le(asp), f"chỉ chủ thể {asp!r}")
        assert k.basis == "subject" and k.n_faces == 0, (asp, k.basis)
        assert "không thấy khuôn mặt" in k.reason_vi, (asp, k.reason_vi)
        assert k.confidence <= autocrop.DIEM_CHI_CHU_THE, (asp, k.confidence)

    trong = np.zeros((600, 800, 3), np.float32)
    for asp in TI_LE:
        k = autocrop.de_xuat(trong, asp, faces=[], alpha=None, dung_chu_the=False)
        _kiem_hop_le(k, 800, 600, autocrop.phan_tich_ti_le(asp), f"trống {asp!r}")
        assert k.basis == "center" and k.eye_line is None, (asp, k.basis)
        assert "Không thấy chủ thể" in k.reason_vi, (asp, k.reason_vi)

    ti_hon = np.zeros((3, 3, 3), np.float32)
    k = autocrop.de_xuat(ti_hon, "16:9", faces=[], alpha=None, dung_chu_the=False)
    _kiem_hop_le(k, 3, 3, None, "3×3")


@test("tile")
def test_phan_tich_ti_le_nhan_that_va_chan_rac():
    """Chuỗi tỉ lệ là dữ liệu người dùng (preset viết tay) — đọc được thì đọc, rác thì về tự do."""
    assert abs(autocrop.phan_tich_ti_le("16:9") - 16 / 9) < 1e-12
    assert abs(autocrop.phan_tich_ti_le("4:5") - 0.8) < 1e-12
    assert abs(autocrop.phan_tich_ti_le("7:3") - 7 / 3) < 1e-12      # ngoài bảng tên, vẫn đọc
    assert abs(autocrop.phan_tich_ti_le(1.5) - 1.5) < 1e-12
    for rac in ("", None, "16/9", "1:0", "0:1", "abc", "-4:5", "1e9:1", "1:1e9"):
        assert autocrop.phan_tich_ti_le(rac) is None, rac


@test("tile")
def test_payload_json_an_toan_va_khop_voi_hop():
    """
    Payload phải `json.dumps(allow_nan=False)` được, và `rect` phải là chính `box` chia khổ khung.

    `allow_nan=False` không phải cẩn thận thừa: một NaN lọt vào response là app mất TOÀN BỘ JSON
    chứ không chỉ một trường (xem `_json` trong `server/service.py`). Và `rect`/`box` là cùng một
    hộp nói bằng hai đơn vị — lệch nhau là app và log kể hai câu chuyện khác nhau về một cú bấm.
    """
    lv, faces, a = _fixture(ANH[0])
    for asp in TI_LE:
        pay = autocrop.de_xuat(lv, asp, faces=faces, alpha=a).to_json()
        json.dumps(pay, ensure_ascii=False, allow_nan=False)
        b, fr = pay["box"], pay["frame"]
        for i, (khoa, mau) in enumerate((("x", "w"), ("y", "h"), ("w", "w"), ("h", "h"))):
            assert abs(pay["rect"][i] - b[khoa] / fr[mau]) < 1e-5, (asp, khoa, pay["rect"][i])
        assert pay["reason_vi"] and pay["reason_en"] and 0.0 < pay["confidence"] < 1.0, asp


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
    ap.add_argument("--only", default="", help="nhóm, ngăn cách bằng dấu phẩy")
    ns = ap.parse_args()
    selected = {x.strip() for x in ns.only.split(",") if x.strip()} or None
    return 0 if run(selected) else 1


if __name__ == "__main__":
    raise SystemExit(main())
