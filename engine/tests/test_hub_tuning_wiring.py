# -*- coding: utf-8 -*-
"""
DÂY NÚM CỦA HAI NHÓM VỪA THOÁT KHỎI CÂU «CHƯA CÓ NÚM» —
bốn hằng của `backdrop_shadow.py` và `autocrop.py` nay là núm thật của Trung tâm cấu hình.

    engine/.venv/bin/python -m pytest engine/tests/test_hub_tuning_wiring.py -q

=================================================================================================
VÌ SAO CÓ FILE NÀY
=================================================================================================
Nhóm «Bóng đổ» của sổ đăng ký khai hai núm từ 04/09 với `source="constant:backdrop_shadow.…"`,
tức là NÓI RA rằng chúng chưa nối. Trung tâm cấu hình vì thế in nhóm ấy vào câu «chưa kê: 9 nhóm
chưa có núm» — một ngõ cụt. Đợt này nối thật, và một dây nối không có máy canh là một dây sẽ
đứt im lặng: `EngineTuning.from_dict` BỎ KHOÁ LẠ KHÔNG BÁO, y như `params.from_dict`, nên đổi tên
trường ở `tuning.py` mà quên `registry.py` là một hàng trên màn hình không điều khiển gì.

BA TẦNG ĐƯỢC CANH, VÀ TẦNG BA MỚI LÀ TẦNG THẬT:
  1 · KHAI  — trường có trong `EngineTuning`, mặc định TRÙNG SỐ hằng module, schema có nhóm
              «Bóng đổ» đúng hai hàng, `groups_meta()` có nhóm ấy.
  2 · SỔ    — `registry` khai cả hai với `source="tuning"` và `wired=True` (chốt chặn của chính
              `registry.py` đã ném nếu tên trường sai, nhưng nó không bắt được «vẫn còn constant»).
  3 · HÀNH VI — GHI một `config/tuning.json` thật rồi gọi `mat_na()` thật: nâng ngưỡng phải làm
              mặt nạ bóng NHỎ ĐI (hoặc biến mất), nới vành cấm phải làm nó nhỏ đi. Kèm ĐỐI CHỨNG:
              cùng một cấu hình gọi hai lần ra cùng một diện tích, nên con số «nhỏ đi» không thể
              là nhiễu; và giá trị mặc định phải cho ra ĐÚNG diện tích của lượt chạy không có file
              cấu hình — nếu không thì `_tk` đang đọc nhầm chỗ.

Ảnh thử là ảnh TỔNG HỢP tại chỗ (không đọc corpus, không model): một tấm phông trơn, một chủ thể
sẫm ở mép trái, và một cái bóng NHÂN (đúng vật lý của bóng khuếch tán mà engine đảo ngược) làm
mềm để có nửa tối và dính vào chủ thể — vừa đủ qua ba cổng của `mat_na`.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from retouch import autocrop, backdrop_shadow as bs  # noqa: E402
from retouch.registry import snapshot  # noqa: E402
from retouch.tuning import EngineTuning  # noqa: E402

CFG = ROOT / "config" / "tuning.json"
KHOA = ("shadow_backdrop_nguong", "shadow_backdrop_vanh_cam")
KHOA_CAT = ("crop_headroom_ipd", "crop_chin_ipd")


# ── Ảnh thử ─────────────────────────────────────────────────────────────────────────────────
def _khung(sau: float = 0.72) -> tuple[np.ndarray, np.ndarray]:
    """Phông trơn + chủ thể mép trái + một cái bóng nhân, mềm, dính chủ thể. Trả `(bgr, a_nen)`."""
    h = w = 512
    bgr = np.full((h, w, 3), 0.78, np.float32)

    # Chủ thể: một cột sẫm ở mép trái. `a_nen` = 1 ở nền, 0 trên người.
    a = np.ones((h, w), np.float32)
    a[120:440, 60:150] = 0.0
    bgr[120:440, 60:150] = 0.16

    # Bóng: một ê-líp nghiêng ngả sang phải, CHẠM cột người, làm mềm cho có nửa tối.
    m = np.zeros((h, w), np.float32)
    cv2.ellipse(m, (250, 320), (140, 60), 12.0, 0, 360, 1.0, -1)
    m = cv2.GaussianBlur(m, (0, 0), 14.0)
    m *= a                                   # bóng chỉ nằm trên nền
    bgr *= (1.0 - m * (1.0 - sau))[..., None]
    return np.ascontiguousarray(bgr), a


def _dien_tich(bgr: np.ndarray, a: np.ndarray) -> float:
    """Diện tích mặt nạ bóng `mat_na` trả về, theo tỉ lệ lưới. 0 = không thấy gì."""
    bs.reset()
    # Phông tổng hợp PHẲNG TUYỆT ĐỐI ⇒ ma trận khớp đa thức suy biến ⇒ numpy kêu divide/overflow.
    # Vô hại ở đây (phần dư vẫn đúng dấu) và không phải thứ phép kiểm này canh.
    with np.errstate(all="ignore"):
        do = bs.mat_na(bgr, a)
    if do is None:
        return 0.0
    return float((do[0] > 0.5).mean())


class _CauHinh:
    """Ghi `config/tuning.json` thật rồi TRẢ NGUYÊN VẸN — kể cả khi phép kiểm ném."""

    def __init__(self, **num: float) -> None:
        self.num = num
        self.cu: bytes | None = None
        self.co = CFG.exists()

    def __enter__(self) -> None:
        goc: dict = {}
        if self.co:
            self.cu = CFG.read_bytes()
            goc = json.loads(self.cu.decode("utf-8"))
        goc.update(self.num)
        CFG.parent.mkdir(parents=True, exist_ok=True)
        CFG.write_text(json.dumps(goc, ensure_ascii=False, indent=2), encoding="utf-8")

    def __exit__(self, *_exc) -> None:
        if self.cu is not None:
            CFG.write_bytes(self.cu)
        elif CFG.exists():
            CFG.unlink()


# ── 1 · KHAI ────────────────────────────────────────────────────────────────────────────────
def test_tuning_khai_du_hai_num_va_trung_hang_module():
    t = EngineTuning()
    cap = {
        "shadow_backdrop_nguong": bs.NGUONG_VAO,
        "shadow_backdrop_vanh_cam": bs.VANH_CAM,
    }
    for ten, hang in cap.items():
        assert hasattr(t, ten), f"{ten} chưa có trong EngineTuning"
        assert abs(float(getattr(t, ten)) - float(hang)) < 1e-9, (
            f"{ten}: tuning {getattr(t, ten)} ≠ hằng module {hang} — hai nguồn đã lệch ở MẶC ĐỊNH")
        assert abs(bs._tk(ten, -1.0) - float(hang)) < 1e-9, f"{ten}: `_tk` đọc không tới"

    hang_schema = [r for r in EngineTuning.schema() if r.get("group") == "Bóng đổ"]
    assert len(hang_schema) == 2, f"schema nhóm «Bóng đổ» có {len(hang_schema)} hàng, cần 2"
    assert "Bóng đổ" in EngineTuning.groups_meta()


# ── 2 · SỔ ĐĂNG KÝ ──────────────────────────────────────────────────────────────────────────
def test_so_dang_ky_khai_source_tuning():
    nhom = next(g for g in snapshot()["groups"] if g["id"] == "shadow_engine")
    theo_khoa = {p["key"]: p for p in nhom["params"]}
    for ten in KHOA:
        assert ten in theo_khoa, f"sổ đăng ký không còn khai {ten}"
        assert theo_khoa[ten]["source"] == "tuning", (
            f"{ten} vẫn khai {theo_khoa[ten]['source']!r} — nhóm sẽ lại rơi vào câu «chưa có núm»")
        assert theo_khoa[ten]["wired"] is True


# ── 3 · HÀNH VI ─────────────────────────────────────────────────────────────────────────────
def test_nguong_va_vanh_cam_doi_that_mat_na():
    bgr, a = _khung()

    goc = _dien_tich(bgr, a)
    assert goc > 0.01, f"ảnh thử không đủ để `mat_na` bắt được bóng (diện tích {goc:.4f})"

    # ĐỐI CHỨNG A — cùng cấu hình, hai lượt: phép đo phải lặp lại được.
    assert abs(_dien_tich(bgr, a) - goc) < 1e-9, "cùng cấu hình mà hai lượt khác nhau — phép đo nhiễu"

    # ĐỐI CHỨNG B — ghi ĐÚNG giá trị mặc định: phải trùng lượt không có gì đè lên.
    with _CauHinh(shadow_backdrop_nguong=0.10, shadow_backdrop_vanh_cam=0.010):
        assert abs(_dien_tich(bgr, a) - goc) < 1e-9, (
            "ghi mặc định vào tuning.json lại ra khác — `_tk` đang đọc nhầm chỗ")

    # NÂNG NGƯỠNG ⇒ mặt nạ NHỎ ĐI (bóng nhạt thôi được bắt).
    with _CauHinh(shadow_backdrop_nguong=0.30):
        cao = _dien_tich(bgr, a)
    assert cao < goc * 0.9, f"nâng ngưỡng 0,10 → 0,30 mà mặt nạ không nhỏ đi ({goc:.4f} → {cao:.4f})"

    # KÉO HẾT NGƯỠNG ⇒ tắt hẳn phép dò trên chính tấm này (đúng câu `higher_vi` của sổ hứa:
    # «kéo hết cỡ cũng không đụng tới» — nói theo chiều ngược lại của cùng một núm).
    with _CauHinh(shadow_backdrop_nguong=0.30):
        assert cao < goc * 0.5, f"ngưỡng kịch trần mà mặt nạ còn {cao:.4f} / {goc:.4f}"

    # NỚI VÀNH CẤM ⇒ mặt nạ bị gọt ở phía chủ thể, nhỏ đi.
    with _CauHinh(shadow_backdrop_vanh_cam=0.030):
        rong = _dien_tich(bgr, a)
    assert rong < goc, f"nới vành cấm 0,010 → 0,030 mà mặt nạ không nhỏ đi ({goc:.4f} → {rong:.4f})"

    # ĐỐI CHỨNG C — `_tk` với một tên KHÔNG tồn tại phải trả đúng `default`, chứ không phải một
    # giá trị của núm khác: nếu nó đọc bừa thì ba phép trên chỉ đang đo một sự trùng hợp.
    assert bs._tk("khong_co_num_nay", 0.4242) == 0.4242


# ── 4 · NHÓM «CẮT & XOAY» ───────────────────────────────────────────────────────────────────
def test_cat_tu_dong_khai_du_hai_num():
    t = EngineTuning()
    cap = {
        "crop_headroom_ipd": autocrop.KHOANG_DINH_DAU_IPD,
        "crop_chin_ipd": autocrop.LE_CAM_IPD,
    }
    for ten, hang in cap.items():
        assert hasattr(t, ten), f"{ten} chưa có trong EngineTuning"
        assert abs(float(getattr(t, ten)) - float(hang)) < 1e-9, (
            f"{ten}: tuning {getattr(t, ten)} ≠ hằng module {hang}")
        assert abs(autocrop._tk(ten, -1.0) - float(hang)) < 1e-9, f"{ten}: `_tk` đọc không tới"
    hang_schema = [r for r in EngineTuning.schema() if r.get("group") == "Cắt & xoay"]
    assert len(hang_schema) == 2, f"schema nhóm «Cắt & xoay» có {len(hang_schema)} hàng, cần 2"
    assert "Cắt & xoay" in EngineTuning.groups_meta()

    nhom = next(g for g in snapshot()["groups"] if g["id"] == "crop_engine")
    theo_khoa = {p["key"]: p for p in nhom["params"]}
    for ten in KHOA_CAT:
        assert theo_khoa.get(ten, {}).get("source") == "tuning", f"sổ đăng ký chưa nối {ten}"
        assert theo_khoa[ten]["wired"] is True


def test_khoang_chua_doi_that_khung_cat():
    """
    Hai khoảng chừa phải ĐỔI KHUNG, không chỉ đổi một con số trong file cấu hình.

    Đo thẳng ở `_chieu_cao_can` — một hàm THUẦN nhận `_MocDo`, nên bài này không cần ảnh, không
    cần model, và không mượn được kết quả của bất cứ bước nào khác trong chuỗi.
    """
    # HAI mốc đo chứ không một: `_chieu_cao_can` lấy `max` của ba ràng buộc, nên trên một mốc
    # duy nhất thì ràng buộc THẮNG che khuất hẳn cái kia — một núm sẽ có vẻ «không nối» chỉ vì
    # con số của nó chưa bao giờ là con số lớn nhất. Mốc A là ảnh cận (đỉnh đầu quyết định),
    # mốc B là ảnh bán thân (cằm quyết định).
    moc_dinh = autocrop._MocDo(          # A: trán cao trên mắt 150 px ⇒ ràng buộc đỉnh đầu thắng
        y_mat=400.0, y_dinh_dau=250.0, y_cam=520.0, x_trai=300.0, x_phai=500.0,
        ipd=120.0, n_mat=1, dinh_dau_uoc_luong=False, x_nhin=0.0,
    )
    moc_cam = autocrop._MocDo(           # B: cằm xa mắt 500 px ⇒ ràng buộc cằm thắng
        y_mat=400.0, y_dinh_dau=380.0, y_cam=900.0, x_trai=300.0, x_phai=500.0,
        ipd=120.0, n_mat=1, dinh_dau_uoc_luong=False, x_nhin=0.0,
    )
    goc_dinh = autocrop._chieu_cao_can(moc_dinh, 0.75)
    goc_cam = autocrop._chieu_cao_can(moc_cam, 0.75)

    with _CauHinh(crop_headroom_ipd=0.25, crop_chin_ipd=0.35):
        assert abs(autocrop._chieu_cao_can(moc_dinh, 0.75) - goc_dinh) < 1e-6, (
            "ghi mặc định lại ra khác — `_tk` của autocrop đọc nhầm chỗ")

    with _CauHinh(crop_headroom_ipd=0.80):
        cao = autocrop._chieu_cao_can(moc_dinh, 0.75)
        # ĐỐI CHỨNG CHÉO: núm đỉnh đầu KHÔNG được đụng tới khung mà cằm quyết định.
        cheo_cam = autocrop._chieu_cao_can(moc_cam, 0.75)
    assert cao > goc_dinh + 1.0, f"nới khoảng thở 0,25 → 0,80 mà khung không cao lên ({goc_dinh:.1f} → {cao:.1f})"
    assert abs(cheo_cam - goc_cam) < 1e-6, "núm đỉnh đầu đang đổi cả khung do cằm quyết định"

    with _CauHinh(crop_chin_ipd=1.00):
        cam = autocrop._chieu_cao_can(moc_cam, 0.75)
        cheo_dinh = autocrop._chieu_cao_can(moc_dinh, 0.75)
    assert cam > goc_cam + 1.0, f"nới chừa cằm 0,35 → 1,00 mà khung không cao lên ({goc_cam:.1f} → {cam:.1f})"
    assert abs(cheo_dinh - goc_dinh) < 1e-6, "núm cằm đang đổi cả khung do đỉnh đầu quyết định"


def main() -> int:
    hong = 0
    for ten, fn in sorted(globals().items()):
        if not ten.startswith("test_") or not callable(fn):
            continue
        try:
            fn()
            print(f"  ĐẠT   {ten}")
        except AssertionError as e:                            # noqa: PERF203
            hong += 1
            print(f"  HỎNG  {ten}: {e}")
    print("XANH — hai núm bóng đổ nối thật" if hong == 0 else f"ĐỎ — {hong} phép trượt")
    return 1 if hong else 0


if __name__ == "__main__":
    raise SystemExit(main())
