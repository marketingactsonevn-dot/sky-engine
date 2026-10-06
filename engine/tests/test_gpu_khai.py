#!/usr/bin/env python3
"""
BẢN KHAI ĐƯỜNG GPU CỦA ĐOẠN MÀU — MÁY SINH, TỪNG TRƯỜNG (HM-RT-32).

MỐI NGUY. Đoạn Camera Raw có HAI thân: `color._doan_camera_raw` (CPU, file xuất) và
`color_gpu._chuoi` (MLX, xem trước khi bật núm `gpu_mau_xem_truoc`). Thêm một thanh màu vào
`ColorParams` + `color.py` mà quên `color_gpu.py` thì đường GPU BỎ QUA thanh đó: bật GPU, kéo thanh,
khung xem không đổi (hoặc đổi khác file xuất) — không ngoại lệ, không log. GPU tắt mặc định nên lỗi
chỉ lộ ở máy đã bật, tức lộ muộn. `test_gpu_camera_raw.py` chỉ đo HAI bộ params viết tay: một trường
mới không nằm trong hai bộ ấy là nó mù.

LUẬT (sinh từ `dataclasses.fields`, không chép tay danh sách trường): mỗi trường của `ColorParams`
thuộc ĐÚNG MỘT trong ba loại, và loại nào cũng phải ĐO được:
  · NGOÀI ĐOẠN (`color._LUT_FIELDS` — LUT đứng sau đoạn, chạy CPU ở cả hai đường): bật riêng trường
    ⇒ đoạn tuyến tính KHÔNG chạy, hai đường TRÙNG BIT;
  · CÓ LÝ DO RƠI CPU (`color_gpu.du_dieu_kien` trả chuỗi khác rỗng): hai đường TRÙNG BIT và
    `GPU_LAST` khai đúng lý do đó;
  · CÒN LẠI — GPU PHẢI TÍNH: `GPU_LAST.used` là True và lệch CPU không quá TRẦN ĐÃ ĐO của
    `test_gpu_camera_raw.py` (nhập từ đó — một nguồn, không đặt trần thứ hai).
Mỗi trường thử ở bốn giá trị (hai chiều, vừa và kịch) trên ảnh mặt thật 256², và giá trị thử phải
CÓ TÁC DỤNG trên CPU ≥ 2 × trần — thấp hơn thế thì «GPU bỏ qua trường» và «GPU tính đúng» không
phân biệt được, phép so vô nghĩa.

CÙNG LUẬT CHO NÚM TUNING: mọi núm `t.<tên>` mà `color.py` đọc (sinh bằng AST) — nhích gấp đôi trên
bộ «mọi thanh GPU cùng bật»; núm nào đổi ảnh CPU thì GPU phải theo trong trần. Núm không đo được ở
khổ thử phải KHAI TÊN KÈM LÝ DO trong `DUOI_NGUONG_DO` (và khai thừa cũng đỏ — sổ không được trôi).

CALIBRATION: mỗi trường của `CalibrationParams` phải mở `calibration_touched` và rơi CPU trùng bit
(`calibration-chua-port`).

ĐỐI CHỨNG DƯƠNG CHẠY MỖI LƯỢT: cùng hàm phân xử, chạy với đường GPU bị phá có chủ đích — (a) GPU bỏ
qua từng trường một, (b) GPU bỏ qua mọi núm tuning, (c) `du_dieu_kien` quên lý do của dehaze. Mỗi ca
phải bị bắt. Hàm phân xử mù thì ba ca này đỏ.

MÁY KHÔNG CÓ `mlx`: các ca GPU bỏ qua với lý do «CHƯA KIỂM» (và gate `check:retouch:khai-buoc` in
dòng đó ra ngoài); ca CPU (giá trị thử + tác dụng + calibration) vẫn chạy.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_gpu_khai.py -q
"""
from __future__ import annotations

import ast
import dataclasses
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import color, color_gpu, core, grading, tuning  # noqa: E402
from retouch.params import CalibrationParams, ColorParams  # noqa: E402
# TRẦN ĐÃ ĐO + phép đo lệch: chủ là test_gpu_camera_raw.py. Nhập, không chép.
from test_gpu_camera_raw import CO_GPU, LE_MAX_255, _p_nang, vuot_le  # noqa: E402

can_gpu = pytest.mark.skipif(
    not CO_GPU, reason="CHƯA KIỂM — máy không có mlx/Metal: đường GPU đoạn màu không được đo lượt này")

# numpy 2.0 + Accelerate trên macOS bắn RuntimeWarning «… encountered in matmul» GIẢ ở `grading.calibrate`
# (đo 24/09: nhân ma trận ĐƠN VỊ với ảnh ngẫu nhiên 0..1 cũng bắn; kết quả hữu hạn — phép tác dụng bên
# dưới sẽ đỏ nếu có NaN). Lọc đúng câu đó cho file này, không lọc gì khác.
pytestmark = pytest.mark.filterwarnings("ignore:.*encountered in matmul:RuntimeWarning")

T = tuning.EngineTuning()
#: Tác dụng tối thiểu (đơn vị /255) để phép so hai đường có nghĩa — xem docstring đầu file.
TAC_DUNG_MIN = 2.0 * LE_MAX_255

TRUONG = [f.name for f in dataclasses.fields(ColorParams)]
TRUONG_CAL = [f.name for f in dataclasses.fields(CalibrationParams)]

#: Giá trị thử RIÊNG theo thang của trường. Trường float không có ở đây dùng `THU_MAC_DINH` (thang
#: bipolar ±100 của gần hết thanh màu). Trường kiểu khác mà không khai ⇒ đỏ, bắt khai.
THU_MAC_DINH = (40.0, -40.0, 100.0, -100.0)
THU_RIENG: dict[str, tuple] = {
    "exposure": (0.6, -0.6, 2.0, -2.0),       # EV, −5..5
    "saturation_skin_protect": (40.0, 100.0),  # unipolar 0..100 (HM-RT-06) — số âm kẹp về 0, không thử được
}
#: Trường PHỤ (`color.TRUONG_PHU`, HM-RT-06) chỉ có tác dụng khi trường chủ ≠ 0 ⇒ NỀN của phép thử bật trường
#: chủ ở mức này (dương — «Bảo vệ da & đỏ» chỉ bảo vệ khi Saturation tăng).
NEN_TRUONG_PHU = 60.0

#: Núm tuning `color.py` đọc mà nhích gấp đôi vẫn KHÔNG đổi ảnh ở khổ thử — tên kèm lý do.
DUOI_NGUONG_DO: dict[str, str] = {
    "color_dehaze_radius": "dehaze ≠ 0 luôn rơi CPU (`du_dieu_kien`) nên bộ nặng để dehaze = 0 — "
                           "đường GPU không bao giờ đọc núm này",
    "color_dehaze_strength": "như color_dehaze_radius",
    "color_texture_radius": "0,25 % → 0,5 % của cạnh 256 px vẫn dưới 3 px — `color._radius` kẹp về "
                            "nhân 3 px, nhích không đổi ảnh ở khổ thử",
}

_CHUA_CHAY = {"used": None, "reason": "hm-rt-32:chua-chay"}


# =================================================================================================
# Đầu vào
# =================================================================================================

@pytest.fixture(scope="module")
def anh() -> np.ndarray:
    """Fixture ĐÃ COMMIT `mat_pd.jpg` (TAY-C9), cắt vuông giữa, thu 256² — thiếu thì FAIL, không skip."""
    p = Path(__file__).parent / "fixtures" / "mat_pd.jpg"
    if not p.exists():
        pytest.fail(f"mất fixture đã track {p}")
    src = core.imread(str(p))
    h, w = src.shape[:2]
    c = min(h, w)
    vuong = src[(h - c) // 2:(h - c) // 2 + c, (w - c) // 2:(w - c) // 2 + c]
    return np.ascontiguousarray(core.to_float(cv2.resize(vuong, (256, 256), interpolation=cv2.INTER_AREA)))


@pytest.fixture(scope="module")
def lut(tmp_path_factory) -> str:
    """LUT tổng hợp 9³ (ấm + nén lam) — không phụ thuộc thư mục `vendor/luts` là symlink ngoài git."""
    n = 9
    dong = [f"LUT_3D_SIZE {n}"]
    for b in range(n):                 # .cube: R chạy nhanh nhất
        for g in range(n):
            for r in range(n):
                R, G, B = r / (n - 1), g / (n - 1), b / (n - 1)
                dong.append(f"{R ** 0.8:.6f} {G:.6f} {B * 0.85:.6f}")
    f = tmp_path_factory.mktemp("lut") / "hm_rt_32_am.cube"
    f.write_text("\n".join(dong) + "\n", encoding="utf-8")
    return str(f)


@pytest.fixture()
def co_bat(monkeypatch):
    """Cờ GPU bật + ô memo trinh (các phép so không được thừa hưởng bản memo của ca trước)."""
    monkeypatch.setenv("RETOUCH_GPU", "1")
    _don_memo()
    yield
    _don_memo()


def _don_memo() -> None:
    color._MEMO = color._DoanMemo()


def _bo_thu(ten: str, lut_path: str) -> list[tuple[dict, dict]]:
    """[(params nền, params thử)] cho một trường. Nền là cái mà «tác dụng» được đo so với."""
    if ten == "lut_path":
        return [({}, {"lut_path": lut_path})]
    if ten == "lut_amount":
        # Cường độ chỉ có nghĩa khi có LUT: nền là LUT ở 100 (mặc định), thử pha loãng.
        return [({"lut_path": lut_path}, {"lut_path": lut_path, "lut_amount": v}) for v in (50.0, 0.0)]
    if ten == "lut_stage":
        # HM-RT-31: «cuoi» dời LUT RA KHỎI `color.apply` (sang bước hoàn thiện muộn của pipeline) — tác dụng đo
        # so với nền là cùng LUT ở giai đoạn màu.
        return [({"lut_path": lut_path}, {"lut_path": lut_path, "lut_stage": "cuoi"})]
    kieu = next(f.type for f in dataclasses.fields(ColorParams) if f.name == ten)
    if ten not in THU_RIENG and kieu not in ("float", float):
        pytest.fail(f"trường `{ten}` kiểu {kieu} chưa có giá trị thử — khai vào THU_RIENG")
    nen = {color.TRUONG_PHU[ten]: NEN_TRUONG_PHU} if ten in color.TRUONG_PHU else {}
    return [(nen, {**nen, ten: v}) for v in THU_RIENG.get(ten, THU_MAC_DINH)]


def _hai_duong(anh: np.ndarray, p: ColorParams, t=T, cal: CalibrationParams | None = None):
    """(cpu, gpu, GPU_LAST của lượt gpu). Memo trinh trước MỖI lượt; GPU_LAST gắn mốc trước lượt gpu
    để phân biệt «đoạn không chạy» với «đoạn chạy CPU»."""
    _don_memo()
    cpu = color.apply(anh, p, t, calibration=cal, gpu=False)
    _don_memo()
    color.GPU_LAST.clear()
    color.GPU_LAST.update(_CHUA_CHAY)
    gpu = color.apply(anh, p, t, calibration=cal, gpu=True)
    return cpu, gpu, dict(color.GPU_LAST)


_vuot_tran = vuot_le


def phan_xu_truong(anh: np.ndarray, ten: str, p: ColorParams) -> list[str]:
    """Phán một trường ở một giá trị thử theo luật ba loại (docstring đầu file). [] = đạt."""
    ly_do = color_gpu.du_dieu_kien(p, T, False, anh.shape)
    cpu, gpu, last = _hai_duong(anh, p)
    nhan = f"{ten}={getattr(p, ten)!r}"
    loi: list[str] = []
    if ten in color._LUT_FIELDS:
        if last != _CHUA_CHAY:
            loi.append(f"{nhan}: trường NGOÀI ĐOẠN mà đoạn tuyến tính vẫn chạy ({last})")
        if not np.array_equal(cpu, gpu):
            loi.append(f"{nhan}: trường NGOÀI ĐOẠN mà hai đường lệch nhau")
    elif ly_do:
        if last != {"used": False, "reason": f"dk:{ly_do}"}:
            loi.append(f"{nhan}: khai rơi CPU «{ly_do}» mà GPU_LAST = {last}")
        if not np.array_equal(cpu, gpu):
            loi.append(f"{nhan}: khai rơi CPU mà hai đường không trùng bit")
    else:
        if last.get("used") is not True:
            loi.append(f"{nhan}: không có lý do rơi CPU mà đường GPU không chạy ({last})")
        vuot = _vuot_tran(cpu, gpu)
        if vuot:
            loi.append(f"{nhan}: GPU {vuot} — `color_gpu` chưa tính trường này: port vào "
                       "`color_gpu._chuoi`/`_scalars`, hoặc khai lý do rơi CPU trong `du_dieu_kien`")
    return loi


def _truong_gpu(anh: np.ndarray, lut_path: str) -> list[str]:
    """Trường mà GPU PHẢI tính: trong đoạn, và mọi giá trị thử đều không có lý do rơi CPU."""
    ra = []
    for ten in TRUONG:
        if ten in color._LUT_FIELDS:
            continue
        if all(not color_gpu.du_dieu_kien(ColorParams(**kw), T, False, anh.shape)
               for _, kw in _bo_thu(ten, lut_path)):
            ra.append(ten)
    return ra


def _bo_nang(anh: np.ndarray, lut_path: str) -> ColorParams:
    """
    Bộ «mọi thanh GPU cùng bật» cho phép nhích núm: NỀN là `_p_nang()` của test_gpu_camera_raw —
    đúng bộ mà trần được đo trên đó — cộng mọi trường GPU phải tính mà bộ ấy còn để mặc định (trường
    mới tự vào, ở giá trị thử đầu tiên). Không tự dựng «mọi thanh +40»: đo 24/09 bộ đó tự nó đã lệch
    1,8–2,3/255 (sáu thanh tông cùng đẩy một chiều, sai số float cộng dồn qua gamma) — vượt trần
    trước cả khi nhích núm nào, tức phép so không còn phân biệt được núm bị bỏ qua.
    """
    nen = _p_nang()
    mac_dinh = ColorParams()
    them = {t: _bo_thu(t, lut_path)[0][1][t] for t in _truong_gpu(anh, lut_path)
            if getattr(nen, t) == getattr(mac_dinh, t)}
    return dataclasses.replace(nen, **them)


def _num_mau() -> list[str]:
    """Núm tuning mà `color.py` đọc (`t.<tên>`), sinh bằng AST — không chép tay."""
    cay = ast.parse((ROOT / "retouch" / "color.py").read_text(encoding="utf-8"))
    ten = {n.attr for n in ast.walk(cay)
           if isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name) and n.value.id == "t"}
    ho = {f.name for f in dataclasses.fields(tuning.EngineTuning)}
    return sorted(ten & ho)


#: Núm mặc định 0 mà nhích lên 0,5 vẫn dưới trần tác dụng ở khổ thử — nhích thẳng tới giá trị này.
#: `color_skin_lab_mix` (HM-RT-06): 0,5 đổi bộ nặng 2,20/255 < 3; 1,0 đổi 4,43/255 (đo 24/09).
NHICH_RIENG: dict[str, float] = {"color_skin_lab_mix": 1.0}


def _nhich(ten: str) -> tuning.EngineTuning:
    if ten in NHICH_RIENG:
        return dataclasses.replace(T, **{ten: NHICH_RIENG[ten]})
    v = getattr(T, ten)
    if not isinstance(v, float):
        pytest.fail(f"núm `{ten}` kiểu {type(v).__name__} — khai cách nhích trong `_nhich`")
    return dataclasses.replace(T, **{ten: v * 2.0 if v else 0.5})


def phan_xu_num(anh: np.ndarray, ten: str, p: ColorParams) -> tuple[str, list[str]]:
    """(«do»|«duoi-nguong»|«roi-cpu», lỗi) cho một núm tuning trên bộ nặng `p`."""
    t2 = _nhich(ten)
    _don_memo()
    goc = color.apply(anh, p, T, gpu=False)
    cpu, gpu, last = _hai_duong(anh, p, t2)
    tac = float(np.abs(cpu - goc).max()) * 255.0
    if tac < TAC_DUNG_MIN:
        return "duoi-nguong", []
    # Núm mà giá trị nhích MỞ một lý do rơi CPU (HM-RT-06: `color_skin_lab_mix` > 0 ⇒ `da-lab-chua-port`) —
    # cùng luật loại «CÓ LÝ DO RƠI CPU» của trường: khai đúng lý do, hai đường trùng bit.
    ly_do = color_gpu.du_dieu_kien(p, t2, False, anh.shape)
    if ly_do:
        loi = []
        if last != {"used": False, "reason": f"dk:{ly_do}"}:
            loi.append(f"{ten}×2: khai rơi CPU «{ly_do}» mà GPU_LAST = {last}")
        if not np.array_equal(cpu, gpu):
            loi.append(f"{ten}×2: khai rơi CPU mà hai đường không trùng bit")
        return "roi-cpu", loi
    loi = []
    if last.get("used") is not True:
        loi.append(f"{ten}: bộ nặng mà đường GPU không chạy ({last})")
    vuot = _vuot_tran(cpu, gpu)
    if vuot:
        loi.append(f"{ten}×2 (tác dụng CPU {tac:.2f}/255): GPU {vuot} — `color_gpu` không đọc núm này")
    return "do", loi


# =================================================================================================
# CPU — chạy ở MỌI máy
# =================================================================================================

@pytest.mark.parametrize("ten", TRUONG)
def test_truong_co_gia_tri_thu_va_co_tac_dung(anh, lut, ten):
    for nen, kw in _bo_thu(ten, lut):
        p0, p = ColorParams(**nen), ColorParams(**kw)
        _don_memo()
        a = color.apply(anh, p0, T)
        _don_memo()
        b = color.apply(anh, p, T)
        tac = float(np.abs(a - b).max()) * 255.0
        assert tac >= TAC_DUNG_MIN, (
            f"{ten}={kw.get(ten)!r} chỉ đổi ảnh {tac:.3f}/255 < {TAC_DUNG_MIN} — giá trị thử quá nhỏ "
            "(sửa THU_RIENG) hoặc trường không ai đọc (lỗi «khai báo mà không ai đọc»)")
        # «Ngoài đoạn» ⟺ `_LUT_FIELDS` — cổng `_raw_cham` phải đồng ý với phân loại đó.
        assert color._raw_cham(p) is (ten not in color._LUT_FIELDS), (ten, kw)


@pytest.mark.parametrize("ten", TRUONG_CAL)
def test_calibration_tung_truong_mo_cong_va_co_ly_do(anh, ten):
    cal = CalibrationParams(**{ten: 40.0})
    assert grading.calibration_touched(cal), f"calibration.{ten} không mở `calibration_touched`"
    assert color_gpu.du_dieu_kien(ColorParams(), T, True, anh.shape) == "calibration-chua-port"
    _don_memo()
    a = color.apply(anh, ColorParams(), T)
    _don_memo()
    b = color.apply(anh, ColorParams(), T, calibration=cal)
    assert float(np.abs(a - b).max()) * 255.0 >= TAC_DUNG_MIN, f"calibration.{ten}=40 không có tác dụng"


# =================================================================================================
# GPU — máy có mlx
# =================================================================================================

@can_gpu
@pytest.mark.parametrize("ten", TRUONG)
def test_truong_gpu_tinh_hoac_khai_ly_do(co_bat, anh, lut, ten):
    loi: list[str] = []
    for _, kw in _bo_thu(ten, lut):
        loi += phan_xu_truong(anh, ten, ColorParams(**kw))
    assert not loi, "\n".join(loi)


@can_gpu
@pytest.mark.parametrize("ten", TRUONG_CAL)
def test_calibration_tung_truong_roi_cpu_trung_bit(co_bat, anh, ten):
    cal = CalibrationParams(**{ten: 40.0})
    cpu, gpu, last = _hai_duong(anh, ColorParams(), cal=cal)
    assert last == {"used": False, "reason": "dk:calibration-chua-port"}, last
    assert np.array_equal(cpu, gpu)


@can_gpu
def test_num_tuning_mau_gpu_theo_cpu(co_bat, anh, lut):
    p = _bo_nang(anh, lut)
    assert color_gpu.du_dieu_kien(p, T, False, anh.shape) == "", "bộ nặng phải đi GPU trọn"
    cpu, gpu, last = _hai_duong(anh, p)
    assert last.get("used") is True, last
    vuot = _vuot_tran(cpu, gpu)
    assert not vuot, f"bộ nặng CHƯA nhích đã {vuot} — nền ồn, phép nhích núm vô nghĩa"
    loi: list[str] = []
    duoi: list[str] = []
    num = _num_mau()
    assert len(num) >= 10, f"AST chỉ thấy {len(num)} núm `t.` trong color.py — phép đọc hỏng?"
    for ten in num:
        loai, l = phan_xu_num(anh, ten, p)
        loi += l
        if loai == "duoi-nguong":
            duoi.append(ten)
    chua_khai = sorted(set(duoi) - set(DUOI_NGUONG_DO))
    khai_thua = sorted(set(DUOI_NGUONG_DO) - set(duoi))
    assert not chua_khai, (f"núm không đo được ở 256² mà chưa khai lý do: {chua_khai} — thêm vào "
                           "DUOI_NGUONG_DO kèm lý do, hoặc sửa cách nhích")
    assert not khai_thua, f"DUOI_NGUONG_DO khai thừa (nay đã đo được — gỡ khỏi sổ): {khai_thua}"
    assert not loi, "\n".join(loi)


# =================================================================================================
# ĐỐI CHỨNG DƯƠNG — đường GPU bị phá có chủ đích, hàm phân xử PHẢI bắt
# =================================================================================================

@can_gpu
def test_doi_chung_gpu_bo_qua_tung_truong_phai_do(co_bat, anh, lut, monkeypatch):
    """(a) Với MỖI trường GPU phải tính: thân GPU nhận params đã xoá trường ấy về mặc định — đúng
    hình dạng của «thêm thanh vào color.py, quên color_gpu.py». Phân xử phải đỏ ở ít nhất một giá trị thử."""
    that = color_gpu.doan_camera_raw
    mac_dinh = ColorParams()
    mu: list[str] = []
    for ten in _truong_gpu(anh, lut):
        def _pha(mx_, lin, p, t, _ten=ten):
            return that(mx_, lin, dataclasses.replace(p, **{_ten: getattr(mac_dinh, _ten)}), t)

        monkeypatch.setattr(color_gpu, "doan_camera_raw", _pha)
        bat = [l for _, kw in _bo_thu(ten, lut) for l in phan_xu_truong(anh, ten, ColorParams(**kw))]
        monkeypatch.setattr(color_gpu, "doan_camera_raw", that)
        if not bat:
            mu.append(ten)
    assert _truong_gpu(anh, lut), "không trường nào đi GPU — đối chứng rỗng"
    assert not mu, f"hàm phân xử MÙ với GPU bỏ qua các trường: {mu}"


@can_gpu
def test_doi_chung_gpu_bo_qua_num_tuning_phai_do(co_bat, anh, lut, monkeypatch):
    """(b) Thân GPU luôn đọc tuning MẶC ĐỊNH — mọi núm đo được phải bị bắt."""
    that = color_gpu.doan_camera_raw
    monkeypatch.setattr(color_gpu, "doan_camera_raw", lambda mx_, lin, p, t: that(mx_, lin, p, T))
    p = _bo_nang(anh, lut)
    do, mu = 0, []
    for ten in _num_mau():
        loai, loi = phan_xu_num(anh, ten, p)
        if loai == "do":
            do += 1
            if not loi:
                mu.append(ten)
    assert do >= 10, f"chỉ {do} núm đo được — đối chứng quá mỏng"
    assert not mu, f"hàm phân xử MÙ với GPU bỏ qua các núm: {mu}"


@can_gpu
def test_doi_chung_quen_ly_do_dehaze_phai_do(co_bat, anh, lut, monkeypatch):
    """(c) `du_dieu_kien` quên lý do của dehaze (chưa port) ⇒ GPU chạy mà bỏ qua dehaze ⇒ phải đỏ."""
    goc = color_gpu.du_dieu_kien
    monkeypatch.setattr(color_gpu, "du_dieu_kien",
                        lambda p, t, cal_on, shape: "" if goc(p, t, cal_on, shape) == "dehaze-chua-port"
                        else goc(p, t, cal_on, shape))
    loi = [l for _, kw in _bo_thu("dehaze", lut) for l in phan_xu_truong(anh, "dehaze", ColorParams(**kw))]
    assert loi, "hàm phân xử MÙ với một lý do rơi CPU bị quên"


@can_gpu
def test_doi_chung_quen_ly_do_da_lab_phai_do(co_bat, anh, lut, monkeypatch):
    """(d) HM-RT-06: `du_dieu_kien` quên lý do của bộ nhận da Lab ⇒ GPU chạy mà bỏ qua «Bảo vệ da & đỏ» và núm
    `color_skin_lab_mix` ⇒ cả phép phân xử trường lẫn phép phân xử núm phải đỏ."""
    goc = color_gpu.du_dieu_kien
    monkeypatch.setattr(color_gpu, "du_dieu_kien",
                        lambda p, t, cal_on, shape: "" if goc(p, t, cal_on, shape) == "da-lab-chua-port"
                        else goc(p, t, cal_on, shape))
    ten = "saturation_skin_protect"
    loi = [l for _, kw in _bo_thu(ten, lut) for l in phan_xu_truong(anh, ten, ColorParams(**kw))]
    assert loi, "hàm phân xử trường MÙ với lý do da-lab bị quên"
    p = dataclasses.replace(_bo_nang(anh, lut), vibrance=40.0)
    loai, loi_num = phan_xu_num(anh, "color_skin_lab_mix", p)
    assert loai == "do" and loi_num, f"hàm phân xử núm MÙ với lý do da-lab bị quên ({loai})"


# ── CHẠY THẲNG: `python tests/test_gpu_khai.py` — uỷ cho pytest, không chép một runner thứ hai ──
if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
