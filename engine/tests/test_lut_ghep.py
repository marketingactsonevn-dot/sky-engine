"""Kéo màu trên công thức THAY NỀN (25/09 — giật slider 2.8): `background.ghep_tuyen_tinh` + `Session.alpha_ghep`.

App dựng khung kéo `After + α·(f_mới(B′) − f_cũ(B′))` với α = hệ số ghép `/preview-alpha`. Hai điều phải đúng thì
phép ấy mới đúng: (1) α là ĐÚNG mảng `sub` mà `background.apply` nhân vào phép ghép của khung (không phải một bản
dựng lại); (2) chỉ công thức có phép ghép TUYẾN TÍNH mới được đi đường này — danh sách thanh «đọc màu» trùng bên app."""
import re
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # `python tests/<file>` chỉ nạp tests/

from retouch import background, pipeline
from retouch.params import BackgroundParams, RetouchParams

KHO = Path(__file__).resolve().parents[2]
ANH = Path(__file__).parent / "fixtures" / "mat_pd.jpg"


def _bg(**kw) -> BackgroundParams:
    return RetouchParams.from_dict({"background": kw}).background


def test_bang_ghep_tuyen_tinh():
    assert not background.ghep_tuyen_tinh(None)
    assert not background.ghep_tuyen_tinh(_bg(mode="keep"))
    assert not background.ghep_tuyen_tinh(_bg(mode="keep", blur=40))              # làm mờ không đổi nền: độ sâu đọc ảnh
    assert not background.ghep_tuyen_tinh(_bg(mode="image", image_path=""))      # chưa có tấm nền = chưa thay
    for mode in ("color", "gradient", "transparent"):
        assert background.ghep_tuyen_tinh(_bg(mode=mode))
    assert background.ghep_tuyen_tinh(_bg(mode="image", image_path="/tmp/x.jpg"))
    assert background.ghep_tuyen_tinh(_bg(mode="color", edge_shift=38, edge_feather=20))   # tinh biên đổi α, không đọc màu
    for k in background.THANH_GHEP_DOC_MAU:
        assert not background.ghep_tuyen_tinh(_bg(mode="color", **{k: 25})), k
    assert not background.ghep_tuyen_tinh(_bg(mode="color", spots=[{"x": 0.5, "y": 0.5, "r": 0.02}]))


def test_danh_sach_thanh_doc_mau_trung_ben_app():
    ts = (KHO / "app" / "src" / "lib" / "lutKeo.ts").read_text(encoding="utf-8")
    than = ts[ts.index("export function lutGhepDuoc"):]
    m = re.search(r"for \(const k of \[([^\]]*)\]\)", than)
    assert m, "không tìm thấy danh sách thanh trong lutGhepDuoc"
    app = tuple(x.strip().strip("'\"") for x in m.group(1).split(",") if x.strip())
    assert app == background.THANH_GHEP_DOC_MAU


@pytest.fixture()
def matte_gia(monkeypatch):
    """Mặt nạ chủ thể GIẢ cho ảnh fixture (BiRefNet không chạy trong test): elip giữa khung ở khổ gốc."""
    import cv2
    h, w = cv2.imread(str(ANH)).shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    elip = (((xx - w / 2) / (0.3 * w)) ** 2 + ((yy - h / 2) / (0.42 * h)) ** 2 <= 1.0).astype(np.float32)
    goc = pipeline.subject_at
    monkeypatch.setattr(pipeline, "subject_at", lambda path, compute=True: elip if str(path) == str(ANH) else goc(path, compute=compute))
    pipeline.drop_sessions()
    yield
    pipeline.drop_sessions()


def test_he_so_ghep_la_dung_mang_cua_phep_ghep(matte_gia, monkeypatch):
    s = pipeline.session_for(str(ANH), 800)
    d1 = {"pipeline_version": 6, "color": {"temperature": -40},
          "background": {"mode": "color", "color": [1, 1, 1], "edge_shift": 38}}
    p1 = RetouchParams.from_dict(d1)
    bat = []
    goc = background.shape_alpha
    monkeypatch.setattr(background, "shape_alpha", lambda a, p, ipd=None: bat.append(goc(a, p, ipd=ipd)) or bat[-1])
    khung1 = np.asarray(s.render(p1), np.float32)
    assert bat, "phép ghép không gọi shape_alpha — khung chưa đổi nền"
    a = s.alpha_ghep(p1)
    assert a is not None and a.shape == khung1.shape[:2]
    assert np.array_equal(a, np.clip(bat[-1], 0.0, 1.0)), "hệ số ghép khác mảng `sub` của phép ghép"
    # Nền (α = 0) không đổi theo thanh màu — đúng lý do Δf phải nhân α.
    p2 = RetouchParams.from_dict({**d1, "color": {"temperature": 30}})
    khung2 = np.asarray(s.render(p2), np.float32)
    nen = a == 0.0
    assert nen.mean() > 0.2
    assert np.array_equal(khung1[nen], khung2[nen])
    assert np.abs(khung1[a == 1.0] - khung2[a == 1.0]).mean() > 0.01            # đối chứng dương: chủ thể CÓ đổi


def test_he_so_ghep_qua_hinh_hoc_cung_kho_khung(matte_gia):
    s = pipeline.session_for(str(ANH), 800)
    p = RetouchParams.from_dict({"pipeline_version": 6, "crop": {"angle": 7.0},
                                 "background": {"mode": "color", "color": [1, 1, 1]}})
    a = s.alpha_ghep(p)
    assert a is not None and a.shape == np.asarray(s.render(p)).shape[:2]


def test_alpha_ghep_nha_ghim_phien(matte_gia):
    """`session_for` ghim phiên; `/preview-alpha` phải nhả — không thì phiên nền trắng bị ghim mãi (soát 25/09)."""
    for _ in range(3):
        raw, meta = pipeline.alpha_ghep_preview(str(ANH), {"background": {"mode": "color"}}, max_size=800)
        assert meta["duoc"] is True and raw
    s = pipeline.session_for(str(ANH), 800)
    try:
        assert s._pins == 1, s._pins          # chỉ lượt ghim của chính câu hỏi này
    finally:
        s.unpin()


def test_tam_nen_hong_khong_tra_he_so(matte_gia):
    """Ảnh nền mất ⇒ `background.apply` không ghép ⇒ không có hệ số ghép nào đúng để trả."""
    raw, meta = pipeline.alpha_ghep_preview(str(ANH), {"background": {"mode": "image", "image_path": "/khong/co/nen.jpg"}},
                                            max_size=800)
    assert raw == b"" and meta["duoc"] is False


def test_matte_lanh_va_ngoai_hop_dong_khong_tra_he_so():
    raw, meta = pipeline.alpha_ghep_preview(str(ANH), {"background": {"mode": "color"}}, max_size=800)
    assert raw == b"" and meta["duoc"] is False and meta["lyDo"] == "matte-lanh"
    raw, meta = pipeline.alpha_ghep_preview(str(ANH), {"background": {"mode": "color", "spill": 30}}, max_size=800)
    assert raw == b"" and meta["duoc"] is False and meta["lyDo"] == "ngoai-hop-dong"


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-q"]))
