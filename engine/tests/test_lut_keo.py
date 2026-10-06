"""Khối màu cho kéo màu (17/09) — `retouch/lut_keo.py`, engine của `/preview-lut`.

Phép dựng khung kéo của app: ra = After + (f_mới(Before) − f_cũ(Before)), f tra qua khối 33³ tam
tuyến tính. Các test dưới đây dựng lại ĐÚNG phép ấy bằng numpy và so với khung CHÍNH XÁC, với giới
hạn sai số tường minh — kể cả ca review 17/09 bắt được ở bản tương đối: GỠ một phép đã KẸP."""
import io
from pathlib import Path

import numpy as np
import pytest
from scipy.ndimage import map_coordinates

import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # `python tests/<file>` chỉ nạp tests/ — thiếu dòng này là ModuleNotFoundError: retouch

from retouch import lut_keo
from retouch.params import RetouchParams
from retouch.pipeline import _tuning

KHO = Path(__file__).resolve().parents[2]
CUBE = KHO / "vendor" / "luts" / "film-luts" / "negative_color" / "kodak_ektar_100.cube"
ANH = Path(__file__).parent / "fixtures" / "mat_pd.jpg"
N = lut_keo.N_LUT


def _khoi(params) -> np.ndarray:
    raw, meta = lut_keo.khoi_mau(params, _tuning())
    assert len(raw) == N ** 3 * 3 and meta["n"] == N
    return np.frombuffer(raw, np.uint8).reshape(N, N, N, 3).astype(np.float32) / 255.0   # [b][g][r] → rgb


def _tra(cube: np.ndarray, rgb: np.ndarray) -> np.ndarray:
    c = rgb.reshape(-1, 3) * (N - 1)
    toa = np.stack([c[:, 2], c[:, 1], c[:, 0]])
    out = np.stack([map_coordinates(cube[..., k], toa, order=1, mode="nearest") for k in range(3)], -1)
    return out.reshape(rgb.shape)


def _f(params, rgb: np.ndarray) -> np.ndarray:
    """Chuỗi màu CHÍNH XÁC (không qua khối) trên ảnh RGB."""
    bgr = np.ascontiguousarray(rgb[..., ::-1])
    return lut_keo._ap(bgr, RetouchParams.from_dict(params), _tuning()).reshape(rgb.shape)[..., ::-1]


def _khung_keo(after, before, cu, moi) -> np.ndarray:
    return np.clip(after + _tra(_khoi(moi), before) - _tra(_khoi(cu), before), 0.0, 1.0)


def _dong_nhat() -> np.ndarray:
    g = np.linspace(0.0, 1.0, N, dtype=np.float32)
    b, gg, r = np.meshgrid(g, g, g, indexing="ij")
    return np.stack([r, gg, b], axis=-1)


def test_cong_thuc_mac_dinh_la_khoi_dong_nhat():
    assert np.array_equal(_khoi({}), np.round(_dong_nhat() * 255) / 255)


def test_go_mot_phep_da_kep_xam_va_vung_sang_giu_trung_tinh():
    """Ca review 17/09: +2 EV → 0 EV. Bản tương đối cho xám 0,8 → (0,710 · 0,937 · 0,894), lệch 35/255;
    xám 0,95 lệch 61/255. Phép nguồn-tương-đối phải ĐÚNG và TRUNG TÍNH ở mọi mức xám và vùng sáng."""
    cu, moi = {"color": {"exposure": 2.0}}, {"color": {"exposure": 0.0}}
    xam = np.array([0.05, 0.3, 0.5, 0.8, 0.95, 1.0], dtype=np.float32)
    before = np.repeat(xam[None, :, None], 3, axis=2)
    after = _f(cu, before)
    assert (after[0, 3:] >= 0.999).all()                       # đối chứng: 0,8 / 0,95 / 1,0 THẬT SỰ kẹp ở khung cũ
    ra, chuan = _khung_keo(after, before, cu, moi), _f(moi, before)
    assert np.abs(ra - chuan).max() * 255 <= 2.0
    assert (ra.max(-1) - ra.min(-1)).max() * 255 <= 1.0         # không ám màu trên pixel xám


@pytest.mark.parametrize("cu,moi", [
    ({"color": {"exposure": 1.0}}, {"color": {"exposure": 0.5}}),
    ({"color": {"exposure": -0.2, "contrast": 20, "temperature": 10}}, {"color": {"exposure": 0.6, "contrast": 20, "temperature": 10}}),
    ({"color": {"temperature": 23}}, {"color": {"temperature": -10}}),
    ({"color": {"contrast": 46, "highlights": -40}}, {"color": {"contrast": 20, "highlights": 30}}),
])
def test_khung_keo_khop_chuoi_mau_that_tren_anh_ngau_nhien(cu, moi):
    rng = np.random.default_rng(7)
    before = rng.random((96, 96, 3), dtype=np.float32)
    ra, chuan = _khung_keo(_f(cu, before), before, cu, moi), _f(moi, before)
    sai = np.abs(ra - chuan).max(-1) * 255
    assert sai.mean() <= 1.5 and np.percentile(sai, 99) <= 5.0, (sai.mean(), np.percentile(sai, 99))


def test_thanh_khong_gian_khong_lot_vao_khoi():
    kg = {"clarity": 80, "texture": 60, "dehaze": 40, "brilliance": 50}
    p = {"color": {"exposure": 0.5, "contrast": 20}}
    raw, _ = lut_keo.khoi_mau(p, _tuning())
    raw_kg, _ = lut_keo.khoi_mau({"color": {**p["color"], **kg}}, _tuning())
    assert raw == raw_kg
    assert not np.array_equal(_khoi(p), np.round(_dong_nhat() * 255) / 255)     # đối chứng: khối KHÁC đồng nhất


@pytest.mark.skipif(not CUBE.exists(), reason="kho LUT vendor/ không có trên máy này")
def test_cong_thuc_co_cube_that_go_kep():
    """`.cube` thật nằm TRONG chuỗi màu ⇒ nằm trong khối; gỡ kẹp qua nó vẫn phải đúng."""
    nen = {"lut_path": str(CUBE), "lut_amount": 100}
    cu, moi = {"color": {**nen, "exposure": 1.5}}, {"color": {**nen, "exposure": -0.3}}
    rng = np.random.default_rng(3)
    before = rng.random((96, 96, 3), dtype=np.float32)
    assert not np.allclose(_f(moi, before), _f({"color": {"exposure": -0.3}}, before), atol=2 / 255)   # đối chứng: LUT có ăn
    ra, chuan = _khung_keo(_f(cu, before), before, cu, moi), _f(moi, before)
    sai = np.abs(ra - chuan).max(-1) * 255
    assert sai.mean() <= 2.0 and np.percentile(sai, 99) <= 8.0, (sai.mean(), np.percentile(sai, 99))


@pytest.mark.skipif(not (ANH.exists() and CUBE.exists()), reason="thiếu ảnh mặt mẫu hoặc kho LUT")
def test_cong_thuc_hon_hop_qua_pipeline_that_khong_nhay_mau_khi_buong():
    """MỘT công thức hỗn hợp qua `render_preview` THẬT (màu + `.cube` + da + mụn): khung kéo so với
    khung CHÍNH XÁC sau khi buông — giới hạn tường minh cho «không nhảy màu lớn» và «xám giữ xám»."""
    from PIL import Image
    from retouch.pipeline import render_preview

    def ve(params):
        jpg, _ = render_preview(str(ANH), params, max_size=900)
        return np.asarray(Image.open(io.BytesIO(jpg)).convert("RGB"), dtype=np.float32) / 255.0

    # Khoá THẬT của `RetouchParams` (review 17/09: bản đầu viết `blemish.amount` + `lut_strength` — hai khoá không
    # tồn tại, `from_dict` lặng lẽ bỏ ⇒ bước mụn không hề chạy và LUT ở 100 % chứ không 80 %).
    nen = {"skin": {"textured_smoothing": 40}, "blemish": {"blemish_amount": 60}}
    mau = {"lut_path": str(CUBE), "lut_amount": 80, "contrast": 15, "temperature": 8}
    cu, moi = {**nen, "color": {**mau, "exposure": 1.6}}, {**nen, "color": {**mau, "exposure": 0.0}}
    before, a_cu, a_moi = ve({}), ve(cu), ve(moi)
    assert before.shape == a_cu.shape == a_moi.shape
    # đối chứng: từng nhóm khoá CÓ ĂN (một khoá bị bỏ lặng lẽ thì phép dưới đỏ, không xanh oan)
    assert np.abs(ve(nen) - before).max() * 255 > 8, "chuỗi da/mụn không đổi pixel nào — khoá params sai?"
    assert np.abs(ve({"color": {**mau, "lut_amount": 100}}) - ve({"color": mau})).mean() * 255 > 0.5, "lut_amount không ăn"
    # đối chứng: phép phơi sáng CŨ thật sự KẸP một mảng đáng kể của ảnh (đo TRƯỚC `.cube` — qua LUT phim
    # thì trắng kẹp hạ xuống vai ~0,92 nên nhìn khung cuối không thấy «≥ 0,98»)
    assert (_f({"color": {"exposure": 1.6}}, before).max(-1) >= 0.999).mean() > 0.05
    ra = _khung_keo(a_cu, before, cu, moi)
    sai = np.abs(ra - a_moi).max(-1) * 255
    khong_lam_gi = (np.abs(a_cu - a_moi).max(-1) * 255).mean()
    assert sai.mean() <= 5.0 and np.percentile(sai, 95) <= 20.0, (sai.mean(), np.percentile(sai, 95))
    assert sai.mean() <= 0.25 * khong_lam_gi                     # đối chứng dương: tốt hơn hẳn «giữ khung cũ»
    # «Xám giữ xám» — trần HIỆU CHUẨN LẠI 26/09 trên fixture công khai (TAY-C9): ảnh này chỉ 6 % pixel xám (áo
    # thun tối, bóng cổ) ⇒ p99 của khung kéo ĐÚNG = 15,4; ảnh riêng cũ 27 % xám, p99 9,6 (trần cũ 14). Đối chứng âm
    # THẬT ngay dưới: khối tra NGƯỢC thứ tự kênh (BGR↔RGB) cho p99 16,8 và sai trung bình 14,1 — phép sai trung
    # bình là cửa chính, phép xám chỉ là cửa phụ với lề mỏng (15,4 · 16,0 · 16,8). Khung «giữ khung cũ» p99 18,0.
    xam = (a_moi.max(-1) - a_moi.min(-1)) < 0.03
    assert xam.mean() > 0.01, "fixture không còn vùng xám — phép «xám giữ xám» thành rỗng"

    def am(x):
        return np.percentile((x.max(-1) - x.min(-1))[xam] * 255, 99)
    TRAN_XAM = 16.0                                            # MỘT hằng cho cửa và đối chứng: nới trần ⇒ đối chứng đỏ
    assert am(ra) <= TRAN_XAM, am(ra)
    nguoc = np.clip(a_cu + _tra(_khoi(moi), before[..., ::-1])[..., ::-1]
                    - _tra(_khoi(cu), before[..., ::-1])[..., ::-1], 0.0, 1.0)
    assert am(nguoc) > TRAN_XAM and (np.abs(nguoc - a_moi).max(-1) * 255).mean() > 5.0, "đối chứng kênh ngược lọt"


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
