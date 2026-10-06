#!/usr/bin/env python3
"""
BA LỖ PortraitCache ĐỢT 14 — test TẤT ĐỊNH, đỏ trên mã cũ / xanh trên mã vá 06/08.

Deterministic means NO lucky `sleep`: hole ③ is reproduced single-threaded (the "handed out →
not yet rendered" window lasts as long as the caller wants), hole ④ orders two threads with a
`threading.Event` injected into `invalidate_faces` (the same hook the original race repro widened
with a sleep), hole 🟡 is purely sequential.

Ảnh thử là NHIỄU KHÔNG CÓ MẶT (320×240, hai nền xám 60 và 180): phiên dựng trong ~chục ms
thay vì 3 s, và mọi phép so sánh dựa vào chênh mean ≈ 120/255 giữa hai tấm — to gấp nghìn
lần mọi nhiễu codec. Chạy:

    cd engine && .venv/bin/python -m pytest tests/test_portrait_cache_holes.py -q
"""
from __future__ import annotations

import os
import sys
import threading
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import pipeline  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402


def _write_img(path: Path, base: int, seed: int) -> None:
    """Ảnh nhiễu quanh mức xám `base` — nội dung KHÁC nhau theo (base, seed) để mtime/size/
    pixel cùng đổi khi ghi đè; không có mặt nên MediaPipe trả rỗng và phiên dựng rất rẻ."""
    rng = np.random.default_rng(seed)
    img = np.clip(rng.normal(base, 12.0, (240, 320, 3)), 0, 255).astype(np.uint8)
    ok = cv2.imwrite(str(path), img, [cv2.IMWRITE_JPEG_QUALITY, 95])
    assert ok, f"không ghi được ảnh thử {path}"


def _maxdiff(a: np.ndarray, b: np.ndarray) -> float:
    if a.shape != b.shape:
        return float("inf")
    return float(np.abs(a.astype(np.float64) - b.astype(np.float64)).max())


@pytest.fixture()
def sach_se():
    """Mỗi test một engine sạch — và DỌN LẠI khi xong, kể cả khi test ném: phiên/suất ủ của
    test này lọt sang test khác là đúng loại «trúng ô giả» mà file này đi săn."""
    pipeline.drop_sessions()
    pipeline.invalidate_faces(None)
    pipeline.warm_clear()
    yield
    pipeline.drop_sessions()
    pipeline.invalidate_faces(None)
    pipeline.warm_clear()


# =================================================================================================
# LỖ ③ — phiên bị LRU đuổi trong khi người gọi còn cầm
# =================================================================================================


def test_lo3_phien_trao_ra_khong_bi_do_ruot(tmp_path, monkeypatch, sach_se):
    """
    Kịch bản đúng luồng prefetch của app, đơn luồng cho tất định: NHẬN phiên ảnh A từ
    `session_for` (chưa render — cửa sổ không ai canh), mở ảnh khác cho đầy sổ LRU, rồi mới
    render lần đầu trên phiên đang cầm.

    MÃ CŨ ĐỎ VÌ: `session_for` đuổi thẳng đầu danh sách, `release()` chỉ né phiên ĐANG render
    (khoá còn rảnh trong cửa sổ này) ⇒ `bgr` thành zeros((1,1,3)) ⇒ render ném
    `cv2.error (-215) !_src.empty()` hoặc trả khung 1×1 — assert khổ dưới đây bắt cả hai kiểu.
    MÃ MỚI XANH VÌ: phiên trao ra mang ghim (`_pins`), vòng đuổi chọn nạn nhân CHƯA ghim (ảnh
    B — đã render xong nên đã trả ghim), còn `release()` thấy ghim thì không đổ ruột.
    """
    a, b, c = tmp_path / "a.jpg", tmp_path / "b.jpg", tmp_path / "c.jpg"
    _write_img(a, 60, 1)
    _write_img(b, 180, 2)
    _write_img(c, 120, 3)
    # Trần 2 phiên thay vì 6: cùng cơ chế đuổi, đỡ dựng 5 phiên thừa cho mỗi lần chạy CI.
    monkeypatch.setattr(pipeline, "_SESSION_LIMIT", 2)

    held = pipeline.session_for(a, 256)          # ← trao ra, CHƯA render
    shape0 = held.bgr.shape
    assert shape0[0] > 1 and shape0[1] > 1

    sb = pipeline.session_for(b, 256)
    sb.render(RetouchParams())                   # request của B XONG — ghim của B đã trả

    pipeline.session_for(c, 256)                 # sổ đầy (2) ⇒ phải đuổi một phiên

    # Nạn nhân phải là B (hết ghim), không phải A (đang được cầm) — mã cũ đuổi A vì A đứng đầu.
    assert any(v is held for v in pipeline._SESSIONS.values()), \
        "phiên đang cầm bị đuổi thay vì phiên đã xong việc"
    assert held.bgr.shape == shape0, "phiên đang cầm đã bị release() đổ ruột"

    out = held.render(RetouchParams())           # mã cũ: cv2.error hoặc khung 1×1
    assert out.shape == shape0, f"render trên phiên đang cầm trả khổ sai: {out.shape}"
    # Sổ ghim phải cân sau khi render: ghim cấp lúc trao đã được render() trả.
    assert held._pins == 0 and sb._pins == 0


def test_lo3_phien_dung_tay_khong_am_so_ghim(tmp_path, sach_se):
    """Phiên dựng thẳng (bench/test, không qua `session_for`) không có ghim; `render()` giảm
    ghim trong `finally` phải KẸP SÀN 0 — âm sổ là một lần đuổi sau này đọc nhầm «chưa ghim»
    thành «đã ghim» hoặc ngược lại, tuỳ dấu."""
    a = tmp_path / "a.jpg"
    _write_img(a, 60, 1)
    s = pipeline.Session(a, 256).warm()
    s.render(RetouchParams())
    s.render(RetouchParams())
    assert s._pins == 0


# =================================================================================================
# LỖ ④ — cuộc đua trong check_source: công bố mốc TRƯỚC khi vô hiệu xong
# =================================================================================================


def test_lo4_check_source_khong_cong_bo_moc_truoc_khi_vo_hieu(tmp_path, monkeypatch, sach_se):
    """
    Dàn cảnh ĐÚNG cuộc đua của `px13_race.py` nhưng bằng Event thay vì sleep: luồng T1 gọi
    `check_source` trên file vừa bị ghi đè và bị GIỮ LẠI ngay khi nó bước vào
    `invalidate_faces`; luồng chính (vai T2) lúc đó mới gọi `session_for`.

    MÃ CŨ ĐỎ VÌ: T1 đã ghi `_SOURCE_REV[key] = now` TRƯỚC khi nhả khoá đi vô hiệu ⇒ T2 thấy
    `was == now`, trả ngay, và `_SESSIONS.get` nhặt ĐÚNG phiên cũ của ảnh A — pixel cũ đội
    lốt mới, không lỗi, không log.
    MÃ MỚI XANH VÌ: mốc mới chỉ được công bố SAU khi vô hiệu xong, nên T2 tự thấy «đổi»,
    tự vô hiệu (lần hai, vô hại) và dựng phiên MỚI mang pixel của ảnh B.
    """
    p = tmp_path / "race.jpg"
    _write_img(p, 60, 1)
    s0 = pipeline.session_for(p, 256)
    s0.render(RetouchParams())                   # trả ghim để dàn cảnh sạch sổ

    _write_img(p, 180, 2)                        # ghi đè: nội dung + size + mtime cùng đổi

    real_inv = pipeline.invalidate_faces
    vao_cua = threading.Event()                  # T1 đã đứng ở ngưỡng cửa invalidate
    cho_di = threading.Event()                   # cho T1 đi tiếp
    holder = {}

    def hooked(path=None):
        # Chỉ chặn T1 — luồng chính (T2) phải được vô hiệu NGAY, nếu không thì chính cái
        # test này tự tạo deadlock: T2 đợi chính nó.
        if threading.current_thread() is holder.get("t1"):
            vao_cua.set()
            assert cho_di.wait(timeout=20), "kẹt dàn cảnh — không phải lỗi engine"
        return real_inv(path)

    monkeypatch.setattr(pipeline, "invalidate_faces", hooked)
    t1 = threading.Thread(target=pipeline.check_source, args=(p,))
    holder["t1"] = t1
    t1.start()
    assert vao_cua.wait(timeout=20), "T1 không thấy file đổi — dàn cảnh hỏng"

    s2 = pipeline.session_for(p, 256)            # vai T2 — chen đúng giữa cửa sổ
    la_phien_cu = s2 is s0
    mean_b = float(s2.bgr.mean())                # ảnh chuẩn hoá 0..1; A ≈ 0,235 · B ≈ 0,706

    cho_di.set()
    t1.join(timeout=30)
    monkeypatch.undo()

    assert not la_phien_cu, "luồng chen ngang nhặt được phiên CŨ — mốc công bố sớm"
    assert abs(mean_b - 180.0 / 255.0) < 0.1, \
        f"phiên trả cho luồng chen ngang mang pixel ảnh CŨ (mean {mean_b:.3f})"
    # Phiên T2 đang cầm vừa bị lượt vô hiệu (muộn) của T1 pop khỏi sổ — nhờ ghim lỗ ③ nó
    # không bị đổ ruột: render vẫn phải ra đúng khổ.
    out = s2.render(RetouchParams())
    assert out.shape == s2.bgr.shape


# =================================================================================================
# LỖ 🟡 — đường xuất ảnh CHƯA-TỪNG-MỞ: suất ủ decode sống lâu hơn file trên đĩa
# =================================================================================================


def test_lo_vang_export_chua_tung_mo_khong_mang_pixel_cu(tmp_path, sach_se):
    """
    LUỒNG CHỦ LỰC «nhập thư mục → chọn hết → xuất», ảnh chưa từng mở màn hình:
    `warm_load` ủ decode ảnh A → file bị ghi đè bằng ảnh B (nội dung + size + mtime đều
    khác) → `render_file` xuất mà không có lượt mở màn hình nào chen vào.

    MÃ CŨ ĐỎ VÌ hai nguyên nhân chồng nhau: lượt `check_source` ĐẦU TIÊN trên một đường dẫn
    chỉ đặt mốc (không vô hiệu gì), và `warm_load` nạp `_WARM` bằng `_load` thẳng không qua
    cửa nào ⇒ `_load_or_warm` pop ra pixel của A và file xuất mang tấm CŨ (đo 06/08 ở HEAD:
    mean 183,13 thay vì 168,29 — `px11_warm.py`).
    MÃ MỚI XANH VÌ suất ủ mang SỐ HIỆU BẢN đo lúc decode; `_load_or_warm` so lại lúc lấy,
    lệch là vứt suất và tự nạp — file xuất trùng BIT với bản tính sạch không có suất ủ.
    """
    p = tmp_path / "xuat.jpg"
    _write_img(p, 60, 1)

    pipeline.warm_load({"path": str(p)}, {})     # luồng `Jobs._run` ủ decode ảnh A, khoá (path, None)
    assert any(k[0] == str(p) for k in pipeline._WARM), "suất ủ không được nạp — dàn cảnh hỏng"

    _write_img(p, 180, 2)                        # Lightroom/đồng bộ ghi đè trước khi job chạy tới
    os.utime(p, (1_700_000_000, 1_700_000_000))  # ép mtime đổi hẳn sang mốc khác — khoá PHẢI lệch

    d1 = tmp_path / "ra1"
    pipeline.render_file({"path": str(p), "params": {}},
                         {"outputDir": str(d1), "format": "png"})
    xuat = cv2.imread(str(next(d1.glob("*"))))
    assert xuat is not None

    # Bản tính SẠCH: cùng ảnh, cùng params, không còn suất ủ và không còn cache nào của path.
    pipeline.invalidate_faces(None)
    pipeline.warm_clear()
    d2 = tmp_path / "ra2"
    pipeline.render_file({"path": str(p), "params": {}},
                         {"outputDir": str(d2), "format": "png"})
    sach = cv2.imread(str(next(d2.glob("*"))))

    assert _maxdiff(xuat, sach) == 0.0, \
        f"file xuất lệch bản tính sạch (mean {xuat.mean():.2f} vs {sach.mean():.2f}) — pixel CŨ"
    # Đối chứng chiều ngược: nó phải KHÁC hẳn ảnh A (chênh nền 120/255) — nếu hai mean này mà
    # gần nhau thì chính phép so trên đang so hai tấm cũ với nhau.
    assert abs(float(xuat.mean()) - 60.0) > 60.0


def test_lo_vang_suat_u_con_tuoi_van_duoc_dung(tmp_path, sach_se):
    """Chiều KHÔNG được vỡ của bản vá: file KHÔNG đổi thì suất ủ phải được tiêu thụ (pop),
    không bị vứt oan — vứt oan là luồng ủ của hàng đợi thành đồ trang trí, phí đúng 1,8 s/ảnh
    nó sinh ra để tiết kiệm."""
    p = tmp_path / "tuoi.jpg"
    _write_img(p, 60, 1)
    pipeline.warm_load({"path": str(p)}, {})
    (data, meta), rev = pipeline._WARM[(str(p), None)]
    assert rev == pipeline.source_revision(p)
    got, _ = pipeline._load_or_warm(Path(str(p)), None)
    assert got is data, "suất ủ còn tươi mà không được dùng — vứt oan"
    assert not pipeline._WARM, "suất ủ phải bị pop khi tiêu thụ"


# =================================================================================================
# ĐƯỜNG THOÁT HIỂM — RETOUCH_NO_PORTRAIT_CACHE=1 vẫn phải chạy
# =================================================================================================


def test_duong_thoat_hiem_tat_dem_van_chay(tmp_path, monkeypatch, sach_se):
    """`_PORTRAIT_CACHE_OFF` được `_render_locked` đọc ở MỖI lượt (tương đương bit với biến
    môi trường — xem `ng_common`); ba bản vá không được làm gãy nhánh tắt đệm, vì đó là đường
    đối chứng của mọi phép đo trùng bit về sau."""
    a = tmp_path / "a.jpg"
    _write_img(a, 60, 1)
    monkeypatch.setattr(pipeline, "_PORTRAIT_CACHE_OFF", True)
    s = pipeline.session_for(a, 256)
    out = s.render(RetouchParams())
    assert out.shape == s.bgr.shape
    assert s._portrait.hits == 0 and s._portrait.nbytes() == 0


# =================================================================================================
# LỖ ② — GeomCache phát mảng ghi được (chủ dự án duyệt khoá 06/08/2026)
# =================================================================================================


def test_lo2_geomcache_khoa_chi_doc(tmp_path, sach_se):
    """
    Before the fix: `render` returned a WRITABLE REFERENCE straight into `GeomCache` — writing
    `out[:] = 0` and rendering the SAME params again gave a dirty image off by 1.000000, with no
    error and no log. After the fix: the array is locked and the write raises `ValueError`
    IMMEDIATELY — failing loudly instead of silently. Both the miss branch and the hit branch are
    checked: they must behave identically, no "right the first time, wrong the second" bug.
    """
    a = tmp_path / "a.jpg"
    _write_img(a, 60, 1)
    s = pipeline.session_for(a, 256)
    p = RetouchParams()

    out1 = s.render(p)                      # lượt TRẬT ô — put() vừa khoá vừa trả chính mảng
    with pytest.raises(ValueError):
        out1[0, 0, 0] = 0.0

    out2 = s.render(p)                      # lượt TRÚNG ô — get() trả đúng mảng đã khoá
    with pytest.raises(ValueError):
        out2[:] = 0.0

    # Và cú ghi bị chặn nghĩa là đệm còn SẠCH: render lại phải trùng bit lượt đầu.
    assert _maxdiff(out1, out2) == 0.0


# ── CHẠY THẲNG BẰNG `python tests/test_portrait_cache_holes.py` ───────────────────────────────────
# VÌ SAO PHẢI CÓ KHỐI NÀY: `tests/run_all.py` gom cả bộ bằng cách chạy `python <file>` và chỉ tin
# vào exit code. File này viết theo lối pytest (fixture + parametrize, không có hàm `main()`), nên
# chạy thẳng thì Python chỉ ĐỊNH NGHĨA 7 hàm test rồi thoát 0: không một assert nào chạy, và
# run_all báo XANH kể cả khi bốn cái lỗ mà file này vá được mở lại — lỗ vàng trả PIXEL CŨ cho lượt
# xuất.
# Một phép thử không thể trượt còn tệ hơn không có phép thử — nó nói dối. Lưới canh
# `retouch/pipeline.py` (bốn lỗ đệm chân dung).
# Uỷ nhiệm cho `pytest.main` thay vì chép tay một runner: chép tay là phải tự diễn giải fixture và
# parametrize, tức nuôi một bộ chạy thứ hai lệch dần khỏi bộ thật.
if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
