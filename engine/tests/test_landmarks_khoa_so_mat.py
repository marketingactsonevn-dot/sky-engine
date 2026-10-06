#!/usr/bin/env python3
"""
HM-AI-24 — BỘ DÒ MẶT PHẢI TÔN TRỌNG `max_faces` BẤT KỂ AI GỌI TRƯỚC (`retouch/landmarks.py`).

    engine/.venv/bin/python -m pytest engine/tests/test_landmarks_khoa_so_mat.py -q
    npm run check:bodomat                                   (từ app/)

LỖI ĐÃ DỰNG LẠI BẰNG PHÉP ĐO (24/09, mã trước HM-AI-24). `_get_detector(max_faces)` từng là MỘT
singleton: dựng với `num_faces` của lời gọi ĐẦU TIÊN trong tiến trình, mọi lời gọi sau bỏ qua tham số.
Auto crop dò với `autocrop.SO_MAT_TOI_DA` = 6, pipeline (`faces_at`, `apply`, `analyze_file`) với mặc
định 4. Trên ảnh ghép 6 mặt FFHQ (3×2, ô 512), hai tiến trình MỚI:

    auto crop trước → auto crop thấy 6 · pipeline nhận 6
    pipeline trước  → pipeline nhận 4  · auto crop thấy 4

và ảnh render (preset female, `fast`, cùng params) mang HAI băm khác nhau (d15046db… ↔ b01d215e…) — tức
bản xem/xuất của một ảnh nhóm phụ thuộc engine đã làm gì từ lúc khởi động. Ảnh một mặt: bốn băm trùng.

NĂM CA:
  1. hai thứ tự gọi, hai tiến trình MỚI ⇒ cùng số mặt: pipeline 4, auto crop 6. Ca ĐỎ trên mã cũ
     (chạy 24/09: `ac,pl` ra pipeline 6 · `pl,ac` ra auto crop 4).
  2. trong một tiến trình: cùng khoá ⇒ cùng đối tượng; khác khoá ⇒ khác đối tượng; `detect` trả đúng
     trần của CHÍNH lời gọi dù bộ dò 6 mặt đã dựng trước.
  3. khoá luồng: 8 luồng cùng xin một khoá mới ⇒ dựng đúng MỘT lần. ĐỐI CHỨNG DƯƠNG ngay trong ca:
     gỡ khoá (thay bằng `nullcontext`) ⇒ dựng > 1 lần — phép đếm bắt được thiếu khoá thật.
  4. IDENTITY ảnh ≤ 4 mặt: landmark của bộ dò 4 mặt và 6 mặt trùng BIT (max|Δ| = 0) trên ảnh một mặt,
     và 4 mặt của bộ dò 4 là bản trùng bit của 4 trong 6 mặt của bộ dò 6. Nên sửa này KHÔNG đổi một bit
     ảnh ≤ 4 mặt dù trước đó engine chạy theo thứ tự nào — chỉ ảnh > 4 mặt hết phụ thuộc lịch sử.
  5. khoá `blendshapes` là khoá THẬT: bộ dò bật nó trả hệ số blendshape, bộ dò mặc định không trả —
     một trường trong khoá mà không đi vào tuỳ chọn dựng là khoá nói dối.

Ảnh ghép từ `bench/corpus/images/ffhq` (có sẵn, KHÔNG tải gì) — cùng lệ `test_autocrop._anh_hai_mat`:
bộ ảnh thật mỗi ảnh đúng một mặt. Máy không có corpus FFHQ ⇒ BỎ QUA các ca cần ảnh (lệ `check:chemi`).
"""
from __future__ import annotations

import contextlib
import json
import subprocess
import sys
import threading
import time
from pathlib import Path

import cv2
import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

from retouch import autocrop, core, landmarks  # noqa: E402

FFHQ = ENGINE / "bench" / "corpus" / "images" / "ffhq"
#: Sáu chân dung 1024² — đo 24/09: ghép 3×2 ô 512 thì bộ dò 6 mặt bắt đủ 6 ở cả khổ 1024 của auto crop
#: lẫn khổ 1600 của `faces_at`. Dải ngang 5×1 ô 400 thì chỉ bắt được 2 (mặt quá nhỏ so với khung) —
#: nên ca này dùng lưới, không dùng dải.
ANH_GHEP = ("00000.png", "00293.png", "00586.png", "00879.png", "01172.png", "01464.png")
O_GHEP = 512

#: Pipeline không truyền `max_faces` ⇒ mặc định của `landmarks.detect`. Đọc từ chữ ký hàm chứ không chép
#: số 4 vào đây: đổi mặc định là đổi hợp đồng, và ca 1 phải đỏ theo.
SO_MAT_PIPELINE = landmarks.detect.__defaults__[-1]

_can_ffhq = pytest.mark.skipif(not all((FFHQ / t).exists() for t in ANH_GHEP),
                               reason="thiếu corpus FFHQ (bench/corpus/images/ffhq) — không tải ảnh mới")


def _ghep_sau_mat() -> np.ndarray:
    """Ảnh 6 mặt uint8 BGR: 3 cột × 2 hàng, mỗi ô một chân dung FFHQ thu về `O_GHEP`."""
    o = []
    for r in range(2):
        hang = []
        for c in range(3):
            im = cv2.imread(str(FFHQ / ANH_GHEP[r * 3 + c]))
            assert im is not None, ANH_GHEP[r * 3 + c]
            hang.append(cv2.resize(im, (O_GHEP, O_GHEP), interpolation=cv2.INTER_AREA))
        o.append(np.hstack(hang))
    return np.vstack(o)


# ── CA 1 · hai tiến trình mới, hai thứ tự ───────────────────────────────────────────────────────────

#: Thân tiến trình con: chạy ĐÚNG hai đường thật theo thứ tự `argv[3]` rồi in số mặt mỗi đường thấy.
#: Auto crop tắt mặt nạ chủ thể (BiRefNet ~4,5 s, không liên quan số mặt); `faces_at` là cửa dò của
#: preview lẫn xuất (`Session.render`, `_render_full`).
_CON = r'''
import json, sys
sys.path.insert(0, sys.argv[1])
from retouch import autocrop, pipeline
from retouch.tuning import EngineTuning
anh, thu_tu = sys.argv[2], sys.argv[3]
t = EngineTuning()
kq = {}
for buoc in thu_tu.split(","):
    if buoc == "pl":
        kq["pipeline"] = len(pipeline.faces_at(anh, 1600, t))
    else:
        kq["autocrop"] = int(autocrop.de_xuat_file(anh, "", dung_chu_the=False)["faces"])
print("KQ " + json.dumps(kq))
'''


def _chay_con(anh: Path, thu_tu: str) -> dict:
    r = subprocess.run([sys.executable, "-c", _CON, str(ENGINE), str(anh), thu_tu],
                       capture_output=True, text=True, timeout=180)
    dong = [s for s in r.stdout.splitlines() if s.startswith("KQ ")]
    assert r.returncode == 0 and dong, f"tiến trình con hỏng (mã {r.returncode}):\n{r.stderr[-1500:]}"
    return json.loads(dong[-1][3:])


@_can_ffhq
def test_thu_tu_goi_khong_doi_so_mat(tmp_path: Path) -> None:
    anh = tmp_path / "sau_mat.png"
    assert cv2.imwrite(str(anh), _ghep_sau_mat())
    ac_truoc = _chay_con(anh, "ac,pl")
    pl_truoc = _chay_con(anh, "pl,ac")
    bang = f"auto crop trước: {ac_truoc} · pipeline trước: {pl_truoc}"
    assert ac_truoc["pipeline"] == pl_truoc["pipeline"] == SO_MAT_PIPELINE, (
        f"số mặt PIPELINE nhận phụ thuộc thứ tự gọi — {bang}")
    assert ac_truoc["autocrop"] == pl_truoc["autocrop"] == autocrop.SO_MAT_TOI_DA, (
        f"số mặt AUTO CROP thấy phụ thuộc thứ tự gọi — {bang}")


# ── CA 2 · một tiến trình: khoá và trần ─────────────────────────────────────────────────────────────

@_can_ffhq
def test_khoa_theo_so_mat_va_tran_cua_loi_goi() -> None:
    d4 = landmarks._get_detector(4)
    d6 = landmarks._get_detector(6)
    assert landmarks._get_detector(4) is d4, "cùng khoá (4) mà dựng lại bộ dò mới"
    assert landmarks._get_detector(6) is d6, "cùng khoá (6) mà dựng lại bộ dò mới"
    assert d4 is not d6, "khoá 4 và 6 trả CÙNG một bộ dò — singleton cũ, `max_faces` bị bỏ qua"
    lv = core.to_float(_ghep_sau_mat())
    # Dựng 6 TRƯỚC rồi mới hỏi mặc định — đúng thứ tự làm mã cũ trả 6 cho pipeline.
    n6 = len(landmarks.detect(lv, max_faces=6))
    n_mac_dinh = len(landmarks.detect(lv))
    assert (n6, n_mac_dinh) == (6, SO_MAT_PIPELINE), f"bộ 6 thấy {n6} · mặc định thấy {n_mac_dinh}"


# ── CA 3 · khoá luồng ────────────────────────────────────────────────────────────────────────────────

def _dem_dung_song_song(monkeypatch: pytest.MonkeyPatch, khoa: int, so_luong: int = 8) -> tuple[int, int]:
    """(số lần dựng, số đối tượng khác nhau nhận về) khi `so_luong` luồng cùng xin một khoá chưa có.

    Bộ dựng thật được thay bằng một bộ GIẢ ngủ 50 ms rồi trả một vật mới — nới rộng cửa sổ tranh chấp
    để thiếu khoá là lộ ngay, và không tốn một bộ dò TFLite thật cho mỗi luồng."""
    from mediapipe.tasks.python import vision
    dem = []

    def gia(_opts):
        dem.append(1)
        time.sleep(0.05)
        return object()

    monkeypatch.setattr(vision.FaceLandmarker, "create_from_options", staticmethod(gia))
    rao = threading.Barrier(so_luong)
    nhan: list[object] = []

    def xin():
        rao.wait()
        nhan.append(landmarks._get_detector(khoa))

    try:
        luong = [threading.Thread(target=xin) for _ in range(so_luong)]
        for x in luong:
            x.start()
        for x in luong:
            x.join(timeout=10)
    finally:
        landmarks._detectors.pop((khoa, False), None)
    return len(dem), len({id(x) for x in nhan})


def test_dung_mot_lan_duoi_nhieu_luong(monkeypatch: pytest.MonkeyPatch) -> None:
    so_dung, so_vat = _dem_dung_song_song(monkeypatch, 97)
    assert (so_dung, so_vat) == (1, 1), f"8 luồng cùng khoá: dựng {so_dung} lần, {so_vat} bộ dò khác nhau"
    # ĐỐI CHỨNG DƯƠNG: cùng phép đếm, gỡ khoá luồng ⇒ phải thấy dựng trùng. Không thấy thì phép đếm
    # ở trên xanh vì một lý do khác (ví dụ luồng chạy tuần tự), không phải nhờ khoá.
    monkeypatch.setattr(landmarks, "_lock", contextlib.nullcontext())
    so_dung_ko_khoa, _ = _dem_dung_song_song(monkeypatch, 98)
    assert so_dung_ko_khoa > 1, "gỡ khoá mà vẫn dựng 1 lần — phép đếm không bắt được thiếu khoá"


# ── CA 4 · IDENTITY ảnh ≤ 4 mặt ──────────────────────────────────────────────────────────────────────

def _lech(a: landmarks.Face, b: landmarks.Face) -> float:
    d = float(np.abs(a.pts3 - b.pts3).max())
    if a.pose is not None and b.pose is not None:
        d = max(d, float(np.abs(a.pose - b.pose).max()))
    return d


@_can_ffhq
def test_bo_do_4_va_6_trung_bit_tren_mat_chung() -> None:
    mot = core.to_float(cv2.imread(str(FFHQ / ANH_GHEP[0])))
    a, b = landmarks.detect(mot, max_faces=4), landmarks.detect(mot, max_faces=6)
    assert len(a) == len(b) == 1
    assert _lech(a[0], b[0]) == 0.0, f"ảnh một mặt: bộ 4 ↔ bộ 6 lệch {_lech(a[0], b[0])}"

    sau = core.to_float(_ghep_sau_mat())
    f4, f6 = landmarks.detect(sau, max_faces=4), landmarks.detect(sau, max_faces=6)
    lech = [min(_lech(x, y) for y in f6) for x in f4]
    assert len(f4) == 4 and max(lech) == 0.0, f"4 mặt của bộ 4 không trùng bit trong bộ 6: {lech}"


# ── CA 5 · khoá blendshapes ──────────────────────────────────────────────────────────────────────────

@_can_ffhq
def test_khoa_blendshapes_la_khoa_that() -> None:
    mac_dinh = landmarks._get_detector(4)
    co_bs = landmarks._get_detector(4, blendshapes=True)
    assert co_bs is not mac_dinh
    import mediapipe as mp
    rgb = cv2.cvtColor(cv2.imread(str(FFHQ / ANH_GHEP[0])), cv2.COLOR_BGR2RGB)
    anh = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
    assert len(co_bs.detect(anh).face_blendshapes or []) == 1, "khoá blendshapes bật mà không có hệ số"
    assert not (mac_dinh.detect(anh).face_blendshapes or []), "bộ mặc định lại trả blendshapes"


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
