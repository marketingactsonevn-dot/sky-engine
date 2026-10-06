#!/usr/bin/env python3
"""
NGÂN SÁCH HIỆU NĂNG — PHẦN TẤT ĐỊNH (HM-KT-11). Bảng + kịch bản ở `bench/ngan_sach.py`.

Không phép nào ở đây bấm giờ: đồng hồ phụ thuộc tải máy (BAY §O.1), còn SỐ LẦN làm lại việc nặng thì
không. Phần bấm giờ chạy tay: `npm run do:ngansach` (= `profile_drag.py --check`).

  BẢNG      · mọi dòng có kiểu/cơ sở/đơn vị hợp lệ; mỗi dòng `preview.*` có đúng một kịch bản và ngược
              lại (một nguồn sự thật — không dòng mồ côi, không kịch bản chạy mà không ai chấm).
  CHẤM      · tối đa / tối thiểu đúng biên; thiếu số là ĐỎ (bảng đổi tên mà số không theo thì đỏ).
  MÁY BẬN   · ngưỡng load/lõi đúng biên.
  ĐẾM       · kéo Da 20 bước và Bóp mặt 20 bước qua ĐÚNG đường `/preview` (`render_preview`) từ phiên
              lạnh: khung đầu đọc ảnh · dò mặt · dựng MaskCache · dựng phiên (> 0 — bộ đếm đang sống),
              19 khung sau = 0 cả bốn.
  ĐỐI CHỨNG · tắt memo phân tích (vứt phiên + sổ dò mặt mỗi khung) ⇒ cả bốn cửa > 0 ⇒ bảng chấm ĐỎ.
  ĐỦ CỬA    · mọi module `retouch.*` giữ tham chiếu `imread` riêng đều bị bọc; ra khỏi khối thì trả lại.
  TRỄ CHÈN  · bước mặc định của đối chứng thời gian (`freqsep.smooth_skin`) thật sự nằm trên khung kéo
              Da — không thì «chèn 200 ms» chèn vào một hàm không ai gọi và phép đối chứng xanh oan.
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

import pytest

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(ENGINE / "bench"))

import ngan_sach as ns                                              # noqa: E402

CO_ANH = pytest.mark.skipif(not ns.ANH.is_file(), reason=f"không có ảnh kịch bản {ns.ANH}")


# ── BẢNG ──────────────────────────────────────────────────────────────────────────────────────────

def test_bang_hop_le() -> None:
    assert ns.DIEU_KIEN_DO.strip()
    for khoa, d in ns.BANG.items():
        assert d.kieu in ("toi_da", "toi_thieu"), khoa
        assert d.don_vi in ("ms", "lần", "khung/s"), khoa
        assert d.viec.strip(), khoa
        if ns.la_dem(khoa):
            assert (d.kieu, d.co_so, d.don_vi) == ("toi_da", 0, "lần"), f"{khoa}: phép đếm phải là «tối đa 0 lần»"
            assert khoa.rsplit(".", 1)[1] in ns.CUA_DEM, khoa
        else:
            assert d.co_so > 0, f"{khoa}: cơ sở thời gian phải > 0 (0 = chưa đo)"


def test_mot_nguon_su_that_bang_va_kich_ban() -> None:
    kb = set(ns.kich_ban_preview())
    dong = {k for k in ns.BANG if k.startswith("preview.")}
    assert kb == dong, f"kịch bản không có dòng: {sorted(kb - dong)} · dòng không có kịch bản: {sorted(dong - kb)}"
    for nhom in ("dem.da20", "dem.bopmat20"):
        assert {k.rsplit(".", 1)[1] for k in ns.BANG if k.startswith(nhom + ".")} == set(ns.CUA_DEM), nhom


# ── CHẤM ──────────────────────────────────────────────────────────────────────────────────────────

def test_cham_bien_toi_da_toi_thieu_thieu_so_bo_qua() -> None:
    bang = {"a": ns.NganSach("toi_da", 10.0, "ms", "x"), "b": ns.NganSach("toi_thieu", 10.0, "khung/s", "y"),
            "c": ns.NganSach("toi_da", 0, "lần", "z"), "d": ns.NganSach("toi_da", 1.0, "ms", "w")}
    assert bang["a"].muc == pytest.approx(25.0) and bang["b"].muc == pytest.approx(4.0)

    def tt(so, bo=frozenset()):
        return {d.khoa: d.trang_thai for d in ns.danh_gia(so, bo, bang)}

    assert tt({"a": 25.0, "b": 4.0, "c": 0, "d": 1}) == {"a": "dat", "b": "dat", "c": "dat", "d": "dat"}
    assert tt({"a": 25.01, "b": 3.99, "c": 1, "d": 1}) == {"a": "vuot", "b": "vuot", "c": "vuot", "d": "dat"}
    assert tt({"a": 1.0, "b": 9.0, "c": 0}) == {"a": "dat", "b": "dat", "c": "dat", "d": "thieu"}
    assert tt({"a": 1.0, "b": 9.0, "c": 0}, frozenset({"d"}))["d"] == "bo_qua"


def test_may_ban_dung_bien() -> None:
    assert ns.may_ban(9.0, 18)[0] is False
    assert ns.may_ban(9.01, 18)[0] is True
    assert "18 lõi" in ns.may_ban(1.0, 18)[1]


# ── ĐẾM (engine thật) ─────────────────────────────────────────────────────────────────────────────

@CO_ANH
@pytest.mark.parametrize("kich_ban", ["preview.da", "preview.bopmat"])
def test_keo_20_buoc_khong_lam_lai_viec_nang(kich_ban: str) -> None:
    r = ns.dem_keo(kich_ban, ns.BUOC_DEM)
    assert all(r["dau"][k] > 0 for k in ns.CUA_DEM), f"khung đầu từ phiên lạnh phải đếm được cả bốn cửa: {r['dau']}"
    assert r["sau"] == dict.fromkeys(ns.CUA_DEM, 0), f"{kich_ban}: 19 khung sau khung đầu làm lại việc nặng: {r['sau']}"


@CO_ANH
def test_doi_chung_tat_memo_phan_tich_thi_bang_do() -> None:
    with ns.tat_memo_phan_tich():
        r = ns.dem_keo("preview.da", 4)
    assert all(r["sau"][k] > 0 for k in ns.CUA_DEM), f"tắt memo mà bộ đếm vẫn 0 — bộ đếm câm: {r['sau']}"
    so = {f"dem.da20.{k}": v for k, v in r["sau"].items()}
    dong = [d for d in ns.danh_gia(so) if d.khoa.startswith("dem.da20.")]
    assert [d.trang_thai for d in dong] == ["vuot"] * len(ns.CUA_DEM)


def test_du_cua_imread_va_tra_lai() -> None:
    from retouch import core, landmarks, masks, pipeline   # nạp đủ các module giữ `imread` riêng
    from retouch import design                               # noqa: F401 — `from .core import imread`
    goc = core.imread
    giu = [n for n, m in sys.modules.items() if (n == "retouch" or n.startswith("retouch."))
           and getattr(m, "imread", None) is goc]
    assert "retouch.pipeline" in giu and "retouch.core" in giu
    goc_detect, goc_mc, goc_s = landmarks.detect, masks.MaskCache.__init__, pipeline.Session.__init__
    with ns.dem_cua() as dem:
        for n in giu:
            assert sys.modules[n].imread is not goc, f"{n}.imread chưa bị bọc — bộ đếm câm ở cửa ấy"
        if ns.ANH.is_file():
            pipeline.imread(ns.ANH)
    assert all(sys.modules[n].imread is goc for n in giu)
    assert (landmarks.detect, masks.MaskCache.__init__, pipeline.Session.__init__) == (goc_detect, goc_mc, goc_s)
    if ns.ANH.is_file():
        assert dem.so["doc_anh"] == 1


@CO_ANH
def test_buoc_tre_mac_dinh_nam_tren_khung_keo_da() -> None:
    """`chen_tre` bọc ĐÚNG bước mặc định, và bước ấy chạy ở MỖI khung kéo Da (không chỉ khung đầu)."""
    import copy
    from retouch import freqsep, pipeline
    assert ns.chen_tre.__doc__
    nen, duong, gia, _kho, _kd = ns.kich_ban_preview()["preview.da"]
    goc = freqsep.smooth_skin
    goi: list[float] = []

    def dem(*a, **kw):
        goi.append(time.perf_counter())
        return goc(*a, **kw)

    q = copy.deepcopy(nen)
    ns._dat(duong, gia(0))(q)
    pipeline.render_preview(str(ns.ANH), q, max_size=ns.KHO_NET, chot=True)
    freqsep.smooth_skin = dem
    try:
        for i in (1, 2, 3):
            q = copy.deepcopy(nen)
            ns._dat(duong, gia(i))(q)
            pipeline.render_preview(str(ns.ANH), q, max_size=ns.KHO_NET)
    finally:
        freqsep.smooth_skin = goc
    assert len(goi) >= 3, f"`freqsep.smooth_skin` chỉ chạy {len(goi)}/3 khung kéo Da — trễ chèn sẽ không trúng"
    with ns.chen_tre(30, "freqsep.smooth_skin"):
        assert freqsep.smooth_skin is not goc
    assert freqsep.smooth_skin is goc


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
