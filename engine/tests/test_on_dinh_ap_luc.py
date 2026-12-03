# -*- coding: utf-8 -*-
"""
TAY-A11 + TAY-A12 (chốt 26/09) — phía engine.

A11 · 480 MB là ngân sách cache phiên ở trạng thái ỔN ĐỊNH, đỉnh ĐO báo riêng:
  · sau lượt dọn «rảnh», sổ phiên ≤ ngân sách, phiên của ảnh ĐANG HIỆN còn nguyên, phiên ảnh khác bị đuổi (LRU);
  · ĐỈNH ≥ số đo trước lượt dọn và VƯỢT ngân sách — báo, không chặn;
  · ảnh đang hiện tự nó vượt ngân sách ⇒ khai `vuotDoAnhDangMo`, KHÔNG đuổi nó (đối chứng: luật «không đuổi ảnh đang hiện»).
A12 · xem trước thích nghi dưới áp lực bộ nhớ (giả lập qua `RETOUCH_AP_LUC_RAM`):
  · khổ khung TẠM nhỏ lại ở cả cửa khung kéo lẫn cửa làm ấm (ghế trùng khổ); bậc 0 ⇒ khổ cũ từng số (đối chứng âm);
  · ô 1:1 phải dựng bị hoãn tới khi lô xuất xong; ô đã có / máy không áp lực ⇒ đi ngay (đối chứng âm).
"""
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))
from retouch import masks, pipeline  # noqa: E402

_DEMO = Path(__file__).resolve().parents[2] / "Demo/Ảnh Raw demo"
_ANH = [_DEMO / "BCPP_03062026_L3_8.JPG", _DEMO / "BCPP_09072026_L1_12.JPG", _DEMO / "demo_train_1.JPG"]


def _mo(p, kho=640):
    s = pipeline.session_for(p, kho)
    s.render(pipeline.RetouchParams())
    return s


def test_on_dinh_ve_ngan_sach_giu_anh_dang_hien(monkeypatch):
    pipeline.drop_sessions()
    for p in _ANH:
        _mo(p)
    hien = str(_ANH[-1])
    monkeypatch.setattr(pipeline, "_ANH_NET", [hien])
    cua_hien = sum(s.nbytes() for k, s in pipeline._SESSIONS.items() if k[0] == hien)
    tong = sum(s.nbytes() for s in pipeline._SESSIONS.values())
    tran = cua_hien + 1_000_000
    assert tong > tran, "đối chứng dương: ba phiên phải vượt ngân sách giả lập"
    monkeypatch.setattr(masks, "_TRAN_TONG_BYTES", tran)
    monkeypatch.setattr(pipeline, "_DINH_PHIEN", {"bytes": 0, "luc": None})
    r = pipeline.on_dinh_sau_ranh()
    assert r["trongNganSach"] and r["bytes"] <= tran, r
    assert any(k[0] == hien for k in pipeline._SESSIONS), "phiên ảnh đang hiện bị đuổi"
    assert not any(k[0] != hien for k in pipeline._SESSIONS), list(pipeline._SESSIONS)
    assert len(r["phienDuoi"]) == 2, r
    so = pipeline.so_on_dinh()
    assert so["dinh"]["bytes"] >= r["truocBytes"] > tran, so      # đỉnh BÁO, không bị kẹp về ngân sách
    assert so["onDinh"]["bytes"] == r["bytes"] and so["nganSachOnDinhBytes"] == tran
    pipeline.drop_sessions()


def test_anh_dang_hien_tu_vuot_thi_khai_khong_duoi(monkeypatch):
    pipeline.drop_sessions()
    _mo(_ANH[0])
    monkeypatch.setattr(pipeline, "_ANH_NET", [str(_ANH[0])])
    monkeypatch.setattr(masks, "_TRAN_TONG_BYTES", 1_000)
    r = pipeline.on_dinh_sau_ranh()
    assert r["vuotDoAnhDangMo"] and not r["trongNganSach"] and r["phienDuoi"] == [], r
    assert any(k[0] == str(_ANH[0]) for k in pipeline._SESSIONS)
    pipeline.drop_sessions()


def test_ap_luc_thu_kho_tam_ca_hai_cua(monkeypatch):
    bat = {}
    monkeypatch.setattr(pipeline, "_lam_am_tuong_tac", lambda path, params, kho, kho_net, t0: bat.update(kho=kho) or (b"", {}))
    monkeypatch.setattr(pipeline, "_KHO_TT", {})
    # Cửa KHUNG KÉO (rà soát vòng 1 sau 3.4: bản trước chỉ đi cửa làm ấm — bỏ dòng thu khổ ở cửa kéo test vẫn xanh).
    monkeypatch.setattr(pipeline, "_tuong_tac_jpeg",
                        lambda path, params, max_size, kho, skip_crop, t0: bat.update(keo=kho) or (b"", {}))
    monkeypatch.setattr(pipeline, "_ANH_NET", [None])
    ket = {}
    for muc in ("0", "1", "2"):
        monkeypatch.setenv("RETOUCH_AP_LUC_RAM", muc)
        pipeline.render_preview("/khong-co.jpg", {}, max_size=1116, lam_am=True, tuong_tac=1800)
        pipeline.render_preview("/khong-co.jpg", {}, max_size=1800, tuong_tac=1116)
        ket[muc] = (bat["kho"], pipeline._KHO_TT[1800], pipeline._kho_ap_luc(1116), bat["keo"])
    assert ket["0"] == (1116, 1116, 1116, 1116), ket               # đối chứng âm: không áp lực ⇒ khổ cũ từng số
    assert ket["1"][0] == ket["1"][1] == ket["1"][2] == ket["1"][3] < 1116 and ket["1"][0] % 2 == 0, ket
    assert ket["2"][3] == ket["2"][0], ket                          # ghế làm ấm TRÙNG khổ khung kéo
    assert ket["2"][0] < ket["1"][0] and ket["2"][0] >= pipeline._KHO_TT_SAN, ket
    monkeypatch.setenv("RETOUCH_AP_LUC_RAM", "2")
    assert pipeline._kho_ap_luc(0) == 0 and pipeline._kho_ap_luc(400) == 400   # sàn: khổ nhỏ không co thêm


def test_hoan_o_1_1_khi_dang_xuat(monkeypatch):
    import service

    class Job:
        state = "running"
    job = Job()
    monkeypatch.setattr(service.JOBS, "_jobs", {"x": job})
    monkeypatch.setattr(service, "_NHUONG_XUAT_S", 0.02)
    monkeypatch.setattr(pipeline, "tile_da_co", lambda path, params: False)
    monkeypatch.setenv("RETOUCH_AP_LUC_RAM", "0")
    assert service._hoan_o_khi_xuat("/a.jpg", {}) == 0                # đối chứng âm: không áp lực ⇒ đi ngay
    monkeypatch.setenv("RETOUCH_AP_LUC_RAM", "1")
    threading.Timer(0.3, lambda: setattr(job, "state", "done")).start()
    t = time.monotonic()
    hoan = service._hoan_o_khi_xuat("/a.jpg", {})
    assert hoan >= 250 and time.monotonic() - t >= 0.25, hoan         # chờ ĐÚNG tới khi lô xong
    job.state = "running"
    monkeypatch.setattr(pipeline, "tile_da_co", lambda path, params: True)
    assert service._hoan_o_khi_xuat("/a.jpg", {}) == 0                # ô đã có trong đệm ⇒ không hoãn


def test_hoan_o_1_1_chiu_duoc_them_job_dong_thoi(monkeypatch):
    """Rà soát vòng 1 sau 3.4: `_hoan_o_khi_xuat` duyệt sổ job từ luồng request trong khi luồng khác `add` (dưới
    `JOBS._lock`). Thêm job XEN GIỮA lúc duyệt — bản đọc thẳng `_jobs` ném «dictionary changed size during iteration»."""
    import service

    class Job:
        def __init__(self, xen=False):
            self.xen = xen

        @property
        def state(self):
            if self.xen:                                    # một luồng khác thêm job đúng lúc sổ đang được duyệt
                self.xen = False

                def them():
                    with service.JOBS._lock:                 # đúng phép `Jobs.add` làm với sổ
                        service.JOBS._jobs["moi"] = Job()
                th = threading.Thread(target=them)
                th.start()
                th.join(0.5)
            return "done"

    monkeypatch.setattr(service.JOBS, "_jobs", {"a": Job(xen=True), "b": Job()})
    monkeypatch.setattr(pipeline, "tile_da_co", lambda path, params: False)
    monkeypatch.setenv("RETOUCH_AP_LUC_RAM", "1")
    assert service._hoan_o_khi_xuat("/a.jpg", {}) == 0
    assert "moi" in service.JOBS._jobs, "đối chứng dương: job xen phải vào sổ"


def test_luot_on_dinh_ghi_moc_da_kich(monkeypatch):
    """Rà soát vòng 1 sau 3.4: lượt dọn A11 ghi mốc ĐÃ KÍCH nó. Một `/preview` tới giữa lượt dọn (đổi `_HOAT_DONG`) thì
    quãng rảnh sau nó phải còn lượt dọn — bản cũ ghi mốc đọc lúc XONG nên luồng canh coi quãng ấy là đã dọn."""
    class Dung(Exception):
        pass

    cu = time.monotonic() - 100.0
    monkeypatch.setattr(pipeline, "_HOAT_DONG", [cu])
    monkeypatch.setattr(pipeline, "_ON_DINH", {})
    monkeypatch.setattr(pipeline, "_DINH_PHIEN", {"bytes": 0, "luc": None})
    monkeypatch.setattr(pipeline, "_SESSIONS", pipeline.OrderedDict())
    monkeypatch.setattr(pipeline, "_RANH_ON_DINH_S", 1.0)
    monkeypatch.setenv("RETOUCH_AP_LUC_RAM", "0")
    monkeypatch.setattr(pipeline, "ghi_dinh_phien",                # /preview chạm mốc GIỮA lượt dọn
                        lambda b: pipeline._HOAT_DONG.__setitem__(0, cu + 5.0))
    ich, ngu_that, dem = threading.get_ident(), time.sleep, [0]

    def ngu(s):                                                    # vòng canh: một nhịp rồi dừng (luồng khác ngủ thật)
        if threading.get_ident() != ich:
            return ngu_that(s)
        dem[0] += 1
        if dem[0] > 1:
            raise Dung
    monkeypatch.setattr(time, "sleep", ngu)
    try:
        pipeline._canh_on_dinh()
    except Dung:
        pass
    assert dem[0] == 2 and "moc" in pipeline._ON_DINH, "đối chứng dương: lượt dọn phải chạy đúng một lần"
    assert pipeline._ON_DINH["moc"] == cu, pipeline._ON_DINH
    assert pipeline._ON_DINH["moc"] != pipeline._HOAT_DONG[0], "quãng rảnh sau /preview giữa lượt bị coi là đã dọn"


if __name__ == "__main__":
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
