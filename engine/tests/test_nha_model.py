#!/usr/bin/env python3
"""
NHẢ MODEL AI KHI RẢNH — MÁY CANH (HM-AI-13). Hợp đồng ở đầu `retouch/nha_model.py`.

Canh bằng ĐỒNG HỒ GIẢ (thay `time.monotonic` trong module) — không ngủ thật, cả tệp dưới một giây
trừ phép cuối (LaMa thật, ~7 s, tự bỏ khi máy không có trọng số):

  TẮT       · hạn 0 (mặc định) ⇒ luồng quét không nhả gì, kể cả module rảnh cả giờ (IDENTITY).
  RẢNH      · rảnh ≥ N ⇒ nhả đúng một lần, gọi ĐÚNG `reset()` của module; < N ⇒ không.
  ĐANG DÙNG · đang có người mượn ⇒ không nhả dù hạn 0 (nút «Dọn RAM»).
  MƯỢN DÀI  · lượt mượn dài 3N ⇒ không bị nhả giữa chừng, và đồng hồ rảnh tính từ lúc TRẢ.
  GIỮ       · hạn giữ (tab Phông nền) chặn cả nút «Dọn RAM»; hết hạn thì nhả được.
  PRELOAD   · module nạp sẵn mà chưa ai mượn không bị nhả ở lượt quét ĐẦU (mốc = lần đầu thấy).
  KHE       · người mượn tới đúng lúc `reset()` đang chạy phải ĐỢI xong — không chen vào khe.
  ĐỐI CHỨNG · phá bộ đếm (mượn mà không đếm) ⇒ phép «đang dùng» phải thấy module BỊ nhả —
              chứng minh phép thử cắn được, không phải xanh vì không thể đỏ.
  ĐỦ CỬA    · mọi module `retouch/*.py` dựng phiên model đều vào sổ hoặc có tên trong `NGOAI_SO`;
              mọi hàm gọi bộ lấy phiên đều mang `@nha_model.dung(<chính module ấy>)`; sổ dùng
              lại `reset` SẴN CÓ của module (cùng một object hàm), không bản sao.
  THẬT      · LaMa: dùng → nhả → footprint giảm → dùng lại TRÙNG TỪNG BIT (§K5: xoá rồi làm lại
              phải max|Δ| = 0).

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_nha_model.py -q
Gate:  npm run check:engine:nhamodel
"""
from __future__ import annotations

import ast
import importlib
import sys
import threading
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import nha_model  # noqa: E402

N = 600.0   # hạn thử: 10 phút


class DongHo:
    def __init__(self) -> None:
        self.t = 1000.0

    def __call__(self) -> float:
        return self.t


class ModGia:
    """Module giả: một «phiên», một `reset()` đếm lần gọi — đủ để quan sát sổ quyết định gì."""

    def __init__(self) -> None:
        self.phien: object | None = object()
        self.so_reset = 0

    def reset(self) -> None:
        self.so_reset += 1
        self.phien = None

    def loaded(self) -> bool:
        return self.phien is not None


@pytest.fixture()
def so(monkeypatch):
    """Sổ sạch + đồng hồ giả + một module giả tên `gia`. Trả (đồng hồ, module)."""
    dh = DongHo()
    monkeypatch.setattr(nha_model.time, "monotonic", dh)
    monkeypatch.setattr(nha_model, "_SO", {})
    monkeypatch.setattr(nha_model, "_GIU", {})
    monkeypatch.setattr(nha_model, "_HAN_GIAY", 0.0)
    # footprint thật không liên quan tới quyết định — ghim để phép thử không phụ thuộc máy
    monkeypatch.setattr(nha_model, "footprint_bytes", lambda: None)
    m = ModGia()
    nha_model.khai("gia", m.reset, m.loaded)
    return dh, m


def _dung_mot_luot(dh: DongHo) -> None:
    with nha_model.muon("gia"):
        dh.t += 1.0


# ── TẮT ──────────────────────────────────────────────────────────────────────────────────────

def test_tat_mac_dinh_khong_nha_gi(so):
    dh, m = so
    _dung_mot_luot(dh)
    dh.t += 10 * 3600                                     # rảnh mười giờ
    assert nha_model.han_hien_tai() == 0.0
    assert nha_model.quet() == []
    assert m.so_reset == 0 and m.loaded()


def test_nut_mac_dinh_la_tat():
    from retouch.tuning import EngineTuning
    assert EngineTuning().nha_model_ranh_phut == 0.0      # mặc định = hành vi trước HM-AI-13
    k = [x for x in EngineTuning.schema() if x["key"] == "nha_model_ranh_phut"][0]
    assert k["min"] == 0.0 and k["default"] == 0.0


# ── RẢNH ─────────────────────────────────────────────────────────────────────────────────────

def test_ranh_qua_han_thi_nha_dung_mot_lan(so):
    dh, m = so
    nha_model.dat_han(N)
    _dung_mot_luot(dh)
    dh.t += N - 1
    assert nha_model.quet() == [] and m.so_reset == 0     # chưa đủ hạn
    dh.t += 2
    ra = nha_model.quet()
    assert [d["ten"] for d in ra] == ["gia"] and m.so_reset == 1 and not m.loaded()
    assert ra[0]["ranhGiay"] >= N
    dh.t += 10 * N
    assert nha_model.quet() == [] and m.so_reset == 1     # đã nhả thì không nhả lần hai


def test_nap_lai_sau_khi_nha_thi_dem_lai_tu_dau(so):
    dh, m = so
    nha_model.dat_han(N)
    _dung_mot_luot(dh)
    dh.t += N + 1
    nha_model.quet()
    m.phien = object()                                    # lượt sau nạp lại
    _dung_mot_luot(dh)
    dh.t += N / 2
    assert nha_model.quet() == [] and m.so_reset == 1


# ── ĐANG DÙNG · MƯỢN DÀI ─────────────────────────────────────────────────────────────────────

def test_khong_nha_khi_dang_dung_ke_ca_nut_don_ram(so):
    dh, m = so
    with nha_model.muon("gia"):
        dh.t += 10 * N
        assert nha_model.quet(0) == []                    # nút «Dọn RAM»
        nha_model.dat_han(N)
        assert nha_model.quet() == []                     # luồng nền
        assert m.so_reset == 0
    assert [d["ten"] for d in nha_model.quet(0)] == ["gia"]


def test_luot_muon_dai_hon_han_khong_bi_nha_va_dem_tu_luc_tra(so):
    dh, m = so
    nha_model.dat_han(N)
    with nha_model.muon("gia"):
        for _ in range(6):                                # lượt mượn kéo dài 3N, quét mỗi N/2
            dh.t += N / 2
            assert nha_model.quet() == []
    dh.t += N / 2                                         # trả xong N/2 — chưa rảnh đủ
    assert nha_model.quet() == [] and m.so_reset == 0
    dh.t += N / 2 + 1
    assert [d["ten"] for d in nha_model.quet()] == ["gia"]


def test_muon_long_nhau_dem_dung(so):
    dh, m = so
    with nha_model.muon("gia"):
        with nha_model.muon("gia"):
            pass
        dh.t += 10 * N
        assert nha_model.quet(0) == []                    # còn một lượt ngoài đang mượn
    assert nha_model.trang_thai()[0]["dangDung"] == 0


def test_dung_trang_tri_tra_ket_qua_va_dem(so):
    dh, m = so
    thay: list[int] = []

    @nha_model.dung("gia")
    def suy_luan(x: int) -> int:
        thay.append(nha_model.trang_thai()[0]["dangDung"])
        return x * 2

    assert suy_luan(21) == 42 and thay == [1]
    assert suy_luan.__name__ == "suy_luan"
    assert nha_model.trang_thai()[0]["dangDung"] == 0


def test_muon_khi_loi_van_tra(so):
    dh, m = so
    with pytest.raises(RuntimeError):
        with nha_model.muon("gia"):
            raise RuntimeError("hỏng giữa lượt")
    assert nha_model.trang_thai()[0]["dangDung"] == 0


# ── GIỮ · PRELOAD ────────────────────────────────────────────────────────────────────────────

def test_giu_chan_ca_nut_don_ram_roi_het_han(so):
    dh, m = so
    _dung_mot_luot(dh)
    assert nha_model.giu("gia", 180) == pytest.approx(180)
    dh.t += 179
    assert nha_model.quet(0) == [] and m.so_reset == 0
    dh.t += 2
    assert [d["ten"] for d in nha_model.quet(0)] == ["gia"]


def test_giu_truoc_khi_module_khai_van_hieu_luc(so, monkeypatch):
    dh, _ = so
    nha_model.giu("sau_nay", 300)                         # app xin giữ trước lần import đầu
    m2 = ModGia()
    nha_model.khai("sau_nay", m2.reset, m2.loaded)
    dh.t += 100
    assert "sau_nay" not in [d["ten"] for d in nha_model.quet(0)]


def test_preload_khong_bi_nha_o_luot_quet_dau(so):
    dh, m = so
    nha_model.dat_han(N)
    dh.t += 10 * N                                        # nạp sẵn từ lâu, chưa ai mượn
    assert nha_model.quet() == [] and m.so_reset == 0     # lượt đầu chỉ ĐẶT mốc
    dh.t += N + 1
    assert [d["ten"] for d in nha_model.quet()] == ["gia"]


def test_module_chua_nap_khong_bi_goi_reset(so):
    dh, m = so
    m.phien = None
    dh.t += 10 * N
    assert nha_model.quet(0) == [] and m.so_reset == 0


# ── KHE ──────────────────────────────────────────────────────────────────────────────────────

def test_nguoi_muon_doi_khi_reset_dang_chay(monkeypatch):
    """Đồng hồ thật, hai luồng: người mượn tới giữa `reset()` phải đợi tới khi reset xong."""
    monkeypatch.setattr(nha_model, "_SO", {})
    monkeypatch.setattr(nha_model, "_GIU", {})
    monkeypatch.setattr(nha_model, "footprint_bytes", lambda: None)
    vao_reset, cho_reset = threading.Event(), threading.Event()
    thu_tu: list[str] = []
    trang = {"nap": True}

    def reset() -> None:
        vao_reset.set()
        cho_reset.wait(2)
        trang["nap"] = False
        thu_tu.append("reset-xong")

    nha_model.khai("khe", reset, lambda: trang["nap"])
    t_quet = threading.Thread(target=lambda: nha_model.quet(0))
    t_quet.start()
    assert vao_reset.wait(2)

    def muon() -> None:
        with nha_model.muon("khe"):
            thu_tu.append("muon")

    t_muon = threading.Thread(target=muon)
    t_muon.start()
    t_muon.join(0.2)
    assert t_muon.is_alive(), "người mượn phải ĐỢI reset xong, không được chen vào khe"
    cho_reset.set()
    t_quet.join(2)
    t_muon.join(2)
    assert thu_tu == ["reset-xong", "muon"]


# ── ĐỐI CHỨNG DƯƠNG: phá bộ đếm ⇒ phép «đang dùng» phải thấy module bị nhả ──────────────────

def test_doi_chung_pha_bo_dem_thi_phep_dang_dung_do(so, monkeypatch):
    dh, m = so
    from contextlib import contextmanager

    @contextmanager
    def muon_hong(ten):                                   # mượn mà KHÔNG đếm — lỗi Paperclip
        yield

    monkeypatch.setattr(nha_model, "muon", muon_hong)
    with nha_model.muon("gia"):
        dh.t += 10 * N
        bi_nha = [d["ten"] for d in nha_model.quet(0)]
    assert bi_nha == ["gia"] and m.so_reset == 1, "phép «đang dùng» phải bắt được bộ đếm hỏng"


# ── ĐỦ CỬA ───────────────────────────────────────────────────────────────────────────────────

RETOUCH = ROOT / "retouch"
LAY_PHIEN = {"_session", "_phien", "_get", "_get_session", "_get_segmenter", "_phien_hoac_nem"}
#: Hàm ĐƯỢC gọi bộ lấy phiên mà không mượn: chính các bộ lấy phiên, và preload lúc boot (sổ đặt
#: mốc «lần đầu thấy nạp» cho nó — xem `test_preload_khong_bi_nha_o_luot_quet_dau`).
KHONG_CAN_MUON = LAY_PHIEN | {"preload"}


def _module_dung_phien() -> set[str]:
    ra = set()
    for f in RETOUCH.glob("*.py"):
        if f.stem == "nha_model":                          # chính sổ — nó chỉ NHẮC tên hai lời gọi
            continue
        src = f.read_text(encoding="utf-8")
        if "InferenceSession(" in src or "create_from_options(" in src:
            ra.add(f.stem)
    return ra


def test_moi_module_dung_phien_deu_vao_so_hoac_co_ly_do():
    dung = _module_dung_phien()
    assert len(dung) >= 12, f"quét hụt: chỉ thấy {sorted(dung)}"   # đối chứng mẫu số 0
    for ten in dung:
        importlib.import_module(f"retouch.{ten}")
    khai = set(nha_model.da_khai())
    thieu = sorted(dung - khai - set(nha_model.NGOAI_SO))
    assert not thieu, f"dựng phiên model mà không vào sổ, không có lý do: {thieu}"
    thua = sorted(set(nha_model.NGOAI_SO) & khai)
    assert not thua, f"đã vào sổ mà vẫn nằm trong NGOAI_SO: {thua}"
    assert {"inpaint_lama", "subject"} <= khai            # hai model lớn nhất của HM-AI-13


def test_so_dung_lai_reset_san_co_cua_module():
    for ten in nha_model.da_khai():
        if ten in ("gia", "khe", "sau_nay"):
            continue
        mod = importlib.import_module(f"retouch.{ten}")
        muc = nha_model._SO[ten]
        assert muc.reset is mod.reset, f"{ten}: sổ phải gọi ĐÚNG `{ten}.reset`, không bản sao"


def test_moi_ham_goi_bo_lay_phien_deu_muon_dung_module():
    loi: list[str] = []
    so_ham = 0
    for f in sorted(RETOUCH.glob("*.py")):
        if f.stem in nha_model.NGOAI_SO or f.stem == "nha_model":
            continue
        cay = ast.parse(f.read_text(encoding="utf-8"))
        for fn in ast.walk(cay):
            if not isinstance(fn, ast.FunctionDef) or fn.name in KHONG_CAN_MUON:
                continue
            can: set[str] = set()
            for c in ast.walk(fn):
                if not isinstance(c, ast.Call):
                    continue
                if isinstance(c.func, ast.Name) and c.func.id in LAY_PHIEN:
                    can.add(f.stem)
                elif (isinstance(c.func, ast.Attribute) and c.func.attr in LAY_PHIEN
                      and isinstance(c.func.value, ast.Name)):
                    can.add(c.func.value.id)              # `segment._get_segmenter()` từ module khác
            if not can:
                continue
            so_ham += 1
            co = {d.args[0].value for d in fn.decorator_list
                  if isinstance(d, ast.Call) and ast.unparse(d.func) == "nha_model.dung"
                  and d.args and isinstance(d.args[0], ast.Constant)}
            if not can <= co:
                loi.append(f"{f.stem}.{fn.name}: cần mượn {sorted(can)}, đang mượn {sorted(co)}")
    assert so_ham >= 14, f"quét hụt: chỉ {so_ham} hàm gọi bộ lấy phiên"   # 24/09: đúng 14
    assert not loi, "hàm suy luận chưa đi qua bộ đếm «đang dùng»:\n  " + "\n  ".join(loi)


def test_hai_model_moi_co_reset_that():
    from retouch import inpaint_lama, subject
    for mod in (inpaint_lama, subject):
        assert callable(mod.reset) and callable(mod.loaded)


# ── THẬT: LaMa dùng → nhả → dùng lại trùng bit ───────────────────────────────────────────────

@pytest.mark.skipif(not (ROOT / "models" / "lama_fp32.onnx").is_file(), reason="chưa có trọng số LaMa")
def test_lama_that_nha_roi_nap_lai_trung_bit():
    from retouch import inpaint_lama
    rng = np.random.default_rng(13)
    anh = rng.random((300, 400, 3), dtype=np.float32)
    mask = np.zeros((300, 400), np.float32)
    mask[120:160, 150:230] = 1.0
    a = inpaint_lama.inpaint(anh, mask)
    assert a is not None and inpaint_lama.loaded()
    ra = [d for d in nha_model.quet(0) if d["ten"] == "inpaint_lama"]
    assert ra and not inpaint_lama.loaded(), "nút Dọn RAM phải nhả LaMa đang rảnh"
    if sys.platform == "darwin":
        assert ra[0]["bytes"] is not None and ra[0]["bytes"] > 100 * 2**20, \
            f"footprint phải giảm > 100 MB khi nhả LaMa, đo được {ra[0]['bytes']}"
    b = inpaint_lama.inpaint(anh, mask)
    assert b is not None and inpaint_lama.loaded()
    assert np.array_equal(a, b), f"nạp lại phải trùng bit, max|Δ|={float(np.abs(a - b).max())}"


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q", "-p", "no:cacheprovider"]))
