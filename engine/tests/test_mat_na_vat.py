"""
BÁM VẬT QUA CÁC KHUNG (HM-AI-15 ≡ HM-FC-29) — phần engine của gate `check:cut:matnavat`.

  1. GỢI Ý + ĐOẠN: gợi ý hỏng (không điểm dương, ngoài khung, quá trần, lệch nhãn) và đoạn hỏng (quá `TRAN_GIAY`,
     khung chấm ngoài đoạn, file thiếu) ⇒ ném NGAY, không đọc khung nào · khoá đổi theo gợi ý/đoạn, đứng yên khi
     không đổi · điểm lõi nằm TRONG vật.
  2. SAM GIẢ (không model): lan TIẾN và LÙI từ khung chấm, số mẫu khớp lưới, tâm mặt nạ đi theo vật · vật biến
     mất ⇒ báo `matTu`, mẫu sau RỖNG · bị che một phần, CO nhanh ⇒ bám tiếp ĐÚNG vật, không nhảy sang vật cha ·
     huỷ ở bất kỳ pha nào ⇒ `InterruptedError` và KHÔNG thư mục nào trên đĩa · lần hai `reused` + chạm mốc LRU ·
     thiếu trọng số ⇒ `ThieuTrongSo`, không ghi gì.
  3. KHO CÓ TRẦN (`don_kho`): vượt trần byte/số ⇒ xoá chuỗi dùng LÂU NHẤT trước, không bao giờ xoá chuỗi vừa trả ·
     thư mục dở già ⇒ xoá, thư mục dở non (đang ghi) ⇒ giữ.
  4. ROUTE THẬT `POST /mat-na-vat` (400 · 404 · 409 thiếu trọng số) · theo dõi `GET /mat-na-vat/{id}` · `DELETE`
     huỷ · cờ `/health` `matNaVat` · CÙNG hàng `MATNA_JOBS`.
  5. SAM 2.1 THẬT + ĐỐI CHỨNG DƯƠNG (bỏ qua khi máy chưa có trọng số — không tải gì): fixture có đáp án — vật
     chạy ngang (bám giữ IoU cao, đối chứng «không bám» tụt) · thanh che xẻ đôi vật · thanh che hết vật. Bất biến
     chung: KHÔNG BAO GIỜ lặng lẽ bám vật khác — mẫu nào có mặt nạ thì phải trùng vật (hoặc đã báo mất).
"""
from __future__ import annotations

import json
import os
import sys
import threading
import time
from pathlib import Path

import cv2
import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(ENGINE / "server"))

from retouch import mat_na_nguoi as mnn, mat_na_vat as mnv, segment_anything as sam  # noqa: E402

W, H = 160, 96
OW, OH = 32, 24


@pytest.fixture(autouse=True)
def _nhung_sach():
    """Nhúng dùng chung là biến MODULE — mỗi phép bắt đầu sạch (SAM giả không được rò sang SAM thật)."""
    mnv.xoa_nho()
    yield
    mnv.xoa_nho()


def _video_vat(tmp: Path, *, fps: int = 25, giay: float = 2.0, bien_mat_tu: float | None = None,
               ten: str = "vat.mp4") -> Path:
    """Nền xám có sọc, một khối ĐỎ chạy ngang từ x=8 tới x=W−OW−8; `bien_mat_tu` ⇒ từ giây ấy vật biến mất."""
    out = tmp / ten
    vw = cv2.VideoWriter(str(out), cv2.VideoWriter_fourcc(*"mp4v"), fps, (W, H))
    for i in range(int(round(fps * giay))):
        t = i / fps
        f = np.full((H, W, 3), 110, np.uint8)
        f[:, ::16] = 60
        if bien_mat_tu is None or t < bien_mat_tu:
            x = int(round(8 + (W - OW - 16) * t / giay))
            f[36:36 + OH, x:x + OW] = (30, 30, 230)
        vw.write(f)
    vw.release()
    return out


def _gia_sam(monkeypatch: pytest.MonkeyPatch, dem: list | None = None) -> None:
    """
    SAM giả: «nhúng» là chính khung; decoder trả BA phương án trên lưới 256² — 0: pixel ĐỎ (vật) · 1: cả khung ·
    2: rỗng — điểm SAM 0,9/0,5/0,1. Đúng giao diện `giai_ma` (điểm · logit), nên mọi luật chọn/mất/chặn diện tích
    của `mat_na_vat` chạy thật.
    """
    def nhung(bgr: np.ndarray) -> tuple:
        if dem is not None:
            dem.append(1)
        return (bgr,)

    def giai_ma(nh: tuple, diem=None, nhan=None, hop=None):
        bgr = nh[0]
        do = (bgr[..., 2] > 150) & (bgr[..., 1] < 100) & (bgr[..., 0] < 100)
        m = cv2.resize(do.astype(np.uint8), (256, 256), interpolation=cv2.INTER_NEAREST) > 0
        lg = np.full((3, 256, 256), -10.0, np.float32)
        lg[0][m] = 10.0
        lg[1][:] = 10.0
        return np.array([0.9, 0.5, 0.1], np.float32), lg

    monkeypatch.setattr(sam, "nhung_anh", nhung)
    monkeypatch.setattr(sam, "giai_ma", giai_ma)
    monkeypatch.setattr(sam, "co_model", lambda: True)


def _tam_x(man: dict, k: int) -> float | None:
    a = cv2.imread(str(Path(man["dir"]) / mnn.TEN_KHUNG.format(k)), cv2.IMREAD_GRAYSCALE)
    ys, xs = np.nonzero(a >= 128)
    return None if xs.size == 0 else float(xs.mean()) / a.shape[1]


def _diem_vat(t: float, giay: float = 2.0) -> list[list[float]]:
    x = 8 + (W - OW - 16) * t / giay
    return [[(x + OW / 2) / W, (36 + OH / 2) / H]]


# ── 1 · gợi ý + đoạn ──────────────────────────────────────────────────────────────────────────

def test_goi_y_va_doan_hong(tmp_path: Path) -> None:
    ok = mnv.chuan_goi_y(1.23456, [[0.5, 0.5], (0.1, 0.2)], [1, 0])
    assert ok == (1.235, [[0.5, 0.5], [0.1, 0.2]], [1, 0])
    assert mnv.chuan_goi_y(0, [[0.3, 0.3]], None)[2] == [1]
    for giay, diem, nhan in [
        (0, [], None),                                   # không điểm
        (0, [[0.5, 0.5]], [0]),                          # không điểm dương
        (0, [[1.2, 0.5]], [1]),                          # ngoài khung
        (0, [[0.5]], [1]),                               # điểm hỏng
        (0, [[0.5, 0.5]], [1, 1]),                       # lệch nhãn
        (0, [[0.5, 0.5]] * (mnv.TRAN_DIEM + 1), None),   # quá trần
        ("x", [[0.5, 0.5]], [1]),                        # giây không phải số
        (float("nan"), [[0.5, 0.5]], [1]),
    ]:
        with pytest.raises(mnv.LoiGoiY):
            mnv.chuan_goi_y(giay, diem, nhan)
    v = tmp_path / "v.mp4"
    v.write_bytes(b"x")
    with pytest.raises(mnv.LoiGoiY):
        mnv.kiem_doan(v, 0.0, mnv.TRAN_GIAY + 1.0, 1.0)
    with pytest.raises(mnv.LoiGoiY):
        mnv.kiem_doan(v, 1.0, 2.0, 2.5)                  # khung chấm ngoài đoạn
    with pytest.raises(mnv.LoiGoiY):
        mnv.kiem_doan(v, 2.0, 2.0, 2.0)
    with pytest.raises(FileNotFoundError):
        mnv.kiem_doan(tmp_path / "vang.mp4", 0.0, 1.0, 0.5)
    assert mnv.kiem_doan(v, 1.0, 2.0, 2.04)[1:] == (1.0, 2.0)   # dung sai nửa mẫu
    # Mốc lưới làm tròn NỬA LÊN như app (Python `round(2.5)` = 2 thì khung chấm lệch một mẫu so với khung xem).
    assert [mnv.moc_luoi(0.0, g) for g in (0.25, 0.35, 0.34, 1.05)] == [3, 4, 3, 11]
    assert abs(mnv.giay_luoi(0.3, 0.55) - 0.6) < 1e-9 and abs(mnv.giay_luoi(0.3, 0.54) - 0.5) < 1e-9


def test_khoa_va_diem_loi(tmp_path: Path) -> None:
    v = tmp_path / "v.mp4"
    v.write_bytes(b"x")
    k = mnv.khoa_vat(v, 0.0, 2.0, 1.0, [[0.5, 0.5]], [1])
    assert k == mnv.khoa_vat(v, 0.0, 2.0, 1.0, [[0.5, 0.5]], [1])
    assert len({k, mnv.khoa_vat(v, 0.0, 2.0, 1.0, [[0.51, 0.5]], [1]), mnv.khoa_vat(v, 0.0, 2.1, 1.0, [[0.5, 0.5]], [1]),
                mnv.khoa_vat(v, 0.0, 2.0, 1.1, [[0.5, 0.5]], [1]),
                mnv.khoa_vat(v, 0.0, 2.0, 1.0, [[0.5, 0.5], [0.1, 0.1]], [1, 0])}) == 5
    m = np.zeros((64, 64), bool)
    m[10:40, 20:50] = True
    loi = mnv.diem_loi(m)
    assert 1 <= len(loi) <= mnv.LUOI_LOI ** 2 and len(mnv.diem_loi(m, 3)) == 9
    assert all(m[int(y * 64), int(x * 64)] for x, y in loi)
    assert mnv.diem_loi(np.zeros((8, 8), bool)) == []


def test_chon_khung_dau() -> None:
    lg = np.full((3, 64, 64), -5.0, np.float32)
    lg[0, 10:30, 10:30] = 5.0            # vật
    lg[1, 20, 20] = 5.0                  # vụn đúng chỗ chấm — điểm SAM cao nhất (ca đo: 0,818 · diện tích 0)
    lg[2, :, :] = 5.0                    # cả khung
    diem = np.array([0.2, 0.9, 0.5], np.float32)
    assert mnv.chon_khung_dau(diem, lg, [[20 / 64, 20 / 64]], [1]) == 2      # phủ điểm, điểm cao nhất, không vụn
    assert mnv.chon_khung_dau(diem, lg, [[20 / 64, 20 / 64], [50 / 64, 50 / 64]], [1, 0]) == 0   # điểm âm loại cả khung
    assert mnv.chon_khung_dau(diem, lg, [[60 / 64, 2 / 64], [20 / 64, 20 / 64]], [1, 1]) == 2    # chỉ cả khung phủ đủ
    trong = np.full((3, 64, 64), -5.0, np.float32)
    assert mnv.chon_khung_dau(diem, trong, [[0.5, 0.5]], [1]) is None


def test_xem_khung_dau_gia(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    dem: list[int] = []
    _gia_sam(monkeypatch, dem)
    v = _video_vat(tmp_path)
    a = mnv.xem_khung_dau(v, 0.0, 1.03, _diem_vat(1.0), [1])
    assert a["giay"] == 1.0 and a["tuNho"] is False and a["chon"] == 0 and len(dem) == 1  # bắt về mốc lưới 1,0 s
    anh = cv2.imdecode(np.frombuffer(a["png"], np.uint8), cv2.IMREAD_UNCHANGED)
    assert anh.shape == (a["h"], a["w"], 4) and (a["w"], a["h"]) == (512, 304)
    assert abs(a["dienTich"] - OW * OH / (W * H)) < 0.02, a["dienTich"]
    b = mnv.xem_khung_dau(v, 0.0, 1.0, _diem_vat(1.0) + [[0.02, 0.02]], [1, 0])
    assert b["tuNho"] is True and len(dem) == 1, "chấm thêm trên CÙNG khung không được chạy lại encoder"
    # Lượt bám nhắc khung đầu bằng CHÍNH nhúng ấy (cùng byte JPEG) ⇒ không chạy encoder cho k0.
    man = mnv.tao_chuoi_vat(v, 0.0, 1.9, tmp_path / "kho", 1.0, _diem_vat(1.0), [1])
    assert man["k0"] == 10 and len(dem) == 1 + (man["n"] - 1), (len(dem), man["n"])
    monkeypatch.setattr(sam, "co_model", lambda: False)
    with pytest.raises(sam.ThieuTrongSo):
        mnv.xem_khung_dau(v, 0.0, 1.0, _diem_vat(1.0), [1])


# ── 2 · SAM giả ───────────────────────────────────────────────────────────────────────────────

def test_bam_tien_lui_theo_vat(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _gia_sam(monkeypatch)
    v = _video_vat(tmp_path)
    tien: list[tuple[int, int]] = []
    man = mnv.tao_chuoi_vat(v, 0.0, 1.9, tmp_path / "kho", 1.0, _diem_vat(1.0), [1],
                            tien_do=lambda a, b: tien.append((a, b)))
    assert man["loai"] == "vat" and man["n"] == 20 and man["k0"] == 10
    assert man["matTu"] is None and man["matDen"] is None and man["reused"] is False
    assert Path(man["dir"]).parent == tmp_path / "kho" and man["mau"].endswith(mnn.MAU_KHUNG)
    tam = [_tam_x(man, k) for k in range(man["n"])]
    assert all(t is not None for t in tam), tam
    assert all(b > a for a, b in zip(tam, tam[1:])), tam          # mặt nạ đi theo vật, cả hai chiều từ k0
    assert tien[-1][0] == tien[-1][1] and all(b >= a for (a, _), (b, _) in zip(tien, tien[1:]))
    doc = json.loads((Path(man["dir"]) / mnn.TEN_MANIFEST).read_text("utf-8"))
    assert doc["v"] == mnn.PHIEN_BAN and doc["loai"] == "vat" and mnv.doc_manifest(Path(man["dir"])) is not None
    assert mnn.doc_manifest(Path(man["dir"])) is not None       # app đọc CÙNG hình chuỗi với «Người»


def test_vat_bien_mat_bao_mat(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _gia_sam(monkeypatch)
    # Khung 36 (1,44 s) còn vật, khung 37 (1,48 s — khung mẫu 15 lấy) đã mất.
    v = _video_vat(tmp_path, bien_mat_tu=1.45)
    man = mnv.tao_chuoi_vat(v, 0.0, 1.9, tmp_path / "kho", 0.5, _diem_vat(0.5), [1])
    assert man["matTu"] == 15 and man["matDen"] is None, man
    tam = [_tam_x(man, k) for k in range(man["n"])]
    assert all(t is None for t in tam[15:]) and all(t is not None for t in tam[:15]), tam


def test_bi_che_mot_phan_khong_nhay_sang_vat_cha(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """
    Đo 25/09 (T6, clip thật «ngón tay xoa lòng phấn»): ngón tay lấn vào nhanh hơn tham chiếu trượt kịp theo ⇒ phương
    án ĐÚNG co còn 0,61 lần tham chiếu, bị nửa DƯỚI của dải diện tích (khi ấy 1/1,6) loại; phương án «cả hộp phấn»
    (vật CHA, 1,29 lần) lọt dải ⇒ mặt nạ lặng lẽ nhảy sang cả hộp 4,9 s còn lại, không báo mất. Bị che làm vật CO là
    chuyện thường; NỞ đột ngột mới là tràn. Ở đây: khay xanh ôm vật đỏ (cha 1,56 lần), thanh xám che 44 % vật 0,6 s.
    """
    tx0, ty0, tw, th = 56, 33, 40, 30                     # khay (vật cha) — vật đỏ nằm giữa, viền khay 4/3 px
    bx0 = 78                                              # thanh che: x ≥ 78 ⇒ còn 18/32 cột vật đỏ (0,56)

    def video(tmp: Path) -> Path:
        out = tmp / "cha.mp4"
        vw = cv2.VideoWriter(str(out), cv2.VideoWriter_fourcc(*"mp4v"), 25, (W, H))
        for i in range(50):
            f = np.full((H, W, 3), 110, np.uint8)
            f[ty0:ty0 + th, tx0:tx0 + tw] = (230, 60, 30)
            f[36:36 + OH, 60:60 + OW] = (30, 30, 230)
            if 0.8 <= i / 25 < 1.4:
                f[:, bx0:] = (128, 128, 128)
            vw.write(f)
        vw.release()
        return out

    def nhung(bgr: np.ndarray) -> tuple:
        return (bgr,)

    def giai_ma(nh: tuple, diem=None, nhan=None, hop=None):
        """0: pixel ĐỎ (vật) · 1: đỏ ∪ xanh (vật CHA) · 2: rỗng."""
        b, g, r = (nh[0][..., c].astype(np.int16) for c in range(3))
        do = (r > 150) & (g < 100) & (b < 100)
        xanh = (b > 150) & (g < 110) & (r < 100)
        lg = np.full((3, 256, 256), -10.0, np.float32)
        for j, m in enumerate((do, do | xanh)):
            lg[j][cv2.resize(m.astype(np.uint8), (256, 256), interpolation=cv2.INTER_NEAREST) > 0] = 10.0
        return np.array([0.9, 0.5, 0.1], np.float32), lg

    monkeypatch.setattr(sam, "nhung_anh", nhung)
    monkeypatch.setattr(sam, "giai_ma", giai_ma)
    monkeypatch.setattr(sam, "co_model", lambda: True)
    man = mnv.tao_chuoi_vat(video(tmp_path), 0.0, 1.9, tmp_path / "kho", 0.3, [[76 / W, 48 / H]], [1])
    vien = np.zeros((H, W), bool)
    vien[ty0:ty0 + th, tx0:tx0 + tw] = True
    vien[36:36 + OH, 60:60 + OW] = False
    trong = []
    for k in range(man["n"]):
        a = cv2.imread(str(Path(man["dir"]) / mnn.TEN_KHUNG.format(k)), cv2.IMREAD_GRAYSCALE) >= 128
        m = cv2.resize(a.astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST) > 0
        if not m.any():
            trong.append(k)
            continue
        tren_vien = float((m & vien).sum() / m.sum())
        assert tren_vien <= 0.05, f"mẫu {k}: {tren_vien:.0%} mặt nạ nằm trên khay (vật cha) — nhảy vật, không báo mất"
    assert man["matTu"] is None and not trong, (man["matTu"], trong)   # vật còn thấy 56 % ⇒ bám tiếp, không mất


def test_huy_khong_de_rac_va_dung_lai(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    dem: list[int] = []
    _gia_sam(monkeypatch, dem)
    v = _video_vat(tmp_path)
    kho = tmp_path / "kho"
    for nguong in (3, 25, 38, 41):        # huỷ lúc đọc khung · bám tiến · bám lùi · ghi PNG
        tien: list[int] = []
        with pytest.raises(InterruptedError):
            mnv.tao_chuoi_vat(v, 0.0, 1.9, kho, 1.0, _diem_vat(1.0), [1], tien_do=lambda a, b: tien.append(a),
                              huy=lambda: len(tien) >= nguong)
        assert not kho.exists() or not any(kho.iterdir()), f"huỷ ở {nguong} để rác"
    man = mnv.tao_chuoi_vat(v, 0.0, 1.9, kho, 1.0, _diem_vat(1.0), [1])
    moc = Path(man["dir"]) / mnn.TEN_MANIFEST
    os.utime(moc, (time.time() - 5000, time.time() - 5000))
    truoc = len(dem)
    lai = mnv.tao_chuoi_vat(v, 0.0, 1.9, kho, 1.0, _diem_vat(1.0), [1])
    assert lai["reused"] is True and lai["key"] == man["key"] and len(dem) == truoc, "lần hai phải lấy từ đĩa"
    assert time.time() - moc.stat().st_mtime < 60, "dùng lại phải chạm mốc LRU"


def test_thieu_trong_so(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _gia_sam(monkeypatch)
    monkeypatch.setattr(sam, "co_model", lambda: False)
    monkeypatch.setattr(sam, "thieu_file", lambda: list(sam.TEN_FILE))
    v = _video_vat(tmp_path)
    with pytest.raises(sam.ThieuTrongSo):
        mnv.tao_chuoi_vat(v, 0.0, 1.9, tmp_path / "kho", 1.0, _diem_vat(1.0), [1])
    assert not (tmp_path / "kho").exists()


# ── 3 · kho có trần ───────────────────────────────────────────────────────────────────────────

def _chuoi_gia(goc: Path, ten: str, byte: int, tuoi_s: float, xong: bool = True) -> Path:
    d = goc / ten
    d.mkdir(parents=True)
    (d / mnn.TEN_KHUNG.format(0)).write_bytes(b"\0" * byte)
    t = time.time() - tuoi_s
    if xong:
        (d / mnn.TEN_MANIFEST).write_text("{}", "utf-8")
        os.utime(d / mnn.TEN_MANIFEST, (t, t))
    os.utime(d, (t, t))
    return d


def test_don_kho_lru_co_tran(tmp_path: Path) -> None:
    goc = tmp_path / "kho"
    for i, tuoi in enumerate([500, 400, 300, 200, 100]):
        _chuoi_gia(goc, f"c{i}", 1000, tuoi)
    _chuoi_gia(goc, "moi", 1000, 0)
    _chuoi_gia(goc, "do-gia", 10, 10_000, xong=False)
    _chuoi_gia(goc, "do-non", 10, 5, xong=False)
    xoa = mnv.don_kho(goc, giu="moi", tran_byte=3500, tran_so=100, gia_do_s=3600)
    con = sorted(d.name for d in goc.iterdir())
    assert set(xoa) == {"do-gia", "c0", "c1", "c2"}, xoa
    assert con == ["c3", "c4", "do-non", "moi"], con
    xoa = mnv.don_kho(goc, giu="moi", tran_byte=10**9, tran_so=1)
    assert sorted(xoa) == ["c3", "c4"] and (goc / "moi").is_dir()
    assert mnv.don_kho(tmp_path / "khong-co") == []


# ── 4 · route thật ────────────────────────────────────────────────────────────────────────────

def test_route_http(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import urllib.error
    import urllib.request
    from http.server import ThreadingHTTPServer

    from server import service

    _gia_sam(monkeypatch)
    monkeypatch.setattr(service, "_config_root", lambda: tmp_path / "cfg")
    v = _video_vat(tmp_path)
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{httpd.server_address[1]}"

    def goi(method: str, duong: str, body: dict | None = None) -> tuple[int, dict]:
        req = urllib.request.Request(f"{base}{duong}", method=method,
                                     data=None if body is None else json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def cho(jid: str) -> dict:
        for _ in range(500):
            ma, kq = goi("GET", f"/mat-na-vat/{jid}")
            assert ma == 200, kq
            if kq["state"] in ("done", "failed", "cancelled"):
                return kq
            time.sleep(0.02)
        raise AssertionError("job không xong")

    than = {"path": str(v), "batDau": 0.0, "ketThuc": 1.9, "giay": 1.0, "diem": _diem_vat(1.0), "nhan": [1]}
    try:
        ma, kq = goi("GET", "/health")
        assert ma == 200 and "matNaVat" in kq["features"] and "matNaNguoi" in kq["features"]
        assert goi("POST", "/mat-na-vat", {**than, "nhan": [0]})[0] == 400
        assert goi("POST", "/mat-na-vat", {**than, "giay": 5.0})[0] == 400
        assert goi("POST", "/mat-na-vat", {**than, "ketThuc": mnv.TRAN_GIAY + 1})[0] == 400
        assert goi("POST", "/mat-na-vat", {**than, "path": str(tmp_path / "vang.mp4")})[0] == 404
        monkeypatch.setattr(sam, "co_model", lambda: False)
        ma, kq = goi("POST", "/mat-na-vat", than)
        assert ma == 409 and "SAM" in kq["error"], kq
        assert goi("POST", "/mat-na-vat/khung", than)[0] == 409
        monkeypatch.setattr(sam, "co_model", lambda: True)

        ma, kq = goi("POST", "/mat-na-vat/khung", {k: than[k] for k in ("path", "batDau", "giay", "diem", "nhan")})
        assert ma == 200 and kq["anh"].startswith("data:image/png;base64,") and kq["chon"] == 0, kq
        assert goi("POST", "/mat-na-vat/khung", {**than, "diem": []})[0] == 400

        ma, kq = goi("POST", "/mat-na-vat", than)
        assert ma == 202, kq
        assert service.MATNA_JOBS.get(kq["id"]) is not None, "phải vào CÙNG hàng MATNA_JOBS"
        xong = cho(kq["id"])
        assert xong["state"] == "done", xong
        man = xong["outputs"][0]
        assert man["loai"] == "vat" and man["n"] == 20 and Path(man["dir"]).parent == tmp_path / "cfg" / "mat-na-vat"

        # Huỷ: đoạn khác (khoá khác, phải tính) ⇒ DELETE ⇒ `cancelled`, không để thư mục.
        cham: list[int] = []
        goc_nhung = sam.nhung_anh

        def nhung_cham(bgr: np.ndarray) -> tuple:
            cham.append(1)
            time.sleep(0.05)
            return goc_nhung(bgr)
        monkeypatch.setattr(sam, "nhung_anh", nhung_cham)
        ma, kq = goi("POST", "/mat-na-vat", {**than, "batDau": 0.1})
        assert ma == 202
        for _ in range(400):
            if cham:
                break
            time.sleep(0.01)
        assert goi("DELETE", f"/mat-na-vat/{kq['id']}")[1]["cancelled"] is True
        assert cho(kq["id"])["state"] == "cancelled"
        assert sorted(d.name for d in (tmp_path / "cfg" / "mat-na-vat").iterdir()) == [man["key"]]
    finally:
        httpd.shutdown()


# ── 5 · SAM 2.1 thật + đối chứng dương ───────────────────────────────────────────────────────

_can_sam = pytest.mark.skipif(not sam.co_model(), reason="máy chưa có trọng số SAM 2.1 (không tải trong gate)")
FW, FH, FFPS, FGIAY = 640, 360, 30, 3.0
VW, VH = 96, 72


def _vi_tri(t: float) -> tuple[int, int]:
    return (int(round(60 + (FW - 120 - VW) * t / FGIAY)), int(round(150 + 30 * np.sin(2 * np.pi * t / FGIAY))))


def _canh(tmp: Path, che: int | None) -> tuple[Path, list[np.ndarray], list[np.ndarray]]:
    """Nền có vân TẤT ĐỊNH (nhiễu mịn + khối màu), thẻ đỏ có chấm chạy ngang, thanh xám `che` px chạy ngược."""
    rng = np.random.default_rng(11)
    nen = cv2.GaussianBlur(rng.integers(0, 255, (FH, FW, 3), dtype=np.uint8), (0, 0), 6)
    nen = cv2.normalize(nen, None, 40, 220, cv2.NORM_MINMAX)
    for _ in range(25):
        x, y = int(rng.integers(0, FW)), int(rng.integers(0, FH))
        cv2.rectangle(nen, (x, y), (x + int(rng.integers(20, 90)), y + int(rng.integers(20, 90))),
                      tuple(int(c) for c in rng.integers(30, 230, 3)), -1)
    the = np.zeros((VH, VW, 3), np.uint8)
    the[:] = (40, 60, 220)
    for _ in range(40):
        cv2.circle(the, (int(rng.integers(0, VW)), int(rng.integers(0, VH))), int(rng.integers(3, 9)),
                   tuple(int(c) for c in rng.integers(0, 255, 3)), -1)
    cv2.rectangle(the, (0, 0), (VW - 1, VH - 1), (255, 255, 255), 3)
    ra = tmp / f"canh-{che}.mp4"
    vw = cv2.VideoWriter(str(ra), cv2.VideoWriter_fourcc(*"mp4v"), FFPS, (FW, FH))
    gt, gche = [], []
    x_gap = _vi_tri(1.5)[0] + VW // 2
    for i in range(int(FGIAY * FFPS)):
        t = i / FFPS
        f = nen.copy()
        x, y = _vi_tri(t)
        f[y:y + VH, x:x + VW] = the
        m = np.zeros((FH, FW), bool)
        m[y:y + VH, x:x + VW] = True
        c = np.zeros((FH, FW), bool)
        if che:
            xc = int(round(x_gap - che // 2 - (t - 1.5) * 260))
            a, b = max(0, xc), min(FW, xc + che)
            if b > a:
                f[:, a:b] = (128, 128, 128)
                c[:, a:b] = True
        vw.write(f)
        gt.append(m & ~c)
        gche.append(c)
    vw.release()
    return ra, gt, gche


def _diem_the(t: float) -> list[list[float]]:
    """HAI điểm dương trên thẻ (giữa + lệch về góc) — một chấm giữa rơi đúng hoa văn thì SAM chọn hoa văn (đo)."""
    x, y = _vi_tri(t)
    return [[(x + VW / 2) / FW, (y + VH / 2) / FH], [(x + 20) / FW, (y + 18) / FH]]


def _cham_diem(tmp: Path, che: int | None, bam: bool = True) -> tuple[dict, list[tuple[float, float, int, bool]]]:
    """Bám từ giây 0,4. Trả manifest + mỗi mẫu `(IoU, tỉ lệ trên thanh che, số px, vật còn thấy)`."""
    v, gt, gche = _canh(tmp, che)
    man = mnv.tao_chuoi_vat(v, 0.0, FGIAY - 0.05, tmp / "kho", 0.4, _diem_the(0.4), [1, 1], bam=bam)
    ra = []
    for k in range(man["n"]):
        i = min(len(gt) - 1, int(round(k / mnn.FPS * FFPS)))
        p = cv2.imread(str(Path(man["dir"]) / mnn.TEN_KHUNG.format(k)), cv2.IMREAD_GRAYSCALE) >= 128
        g = cv2.resize(gt[i].astype(np.uint8), (p.shape[1], p.shape[0]), interpolation=cv2.INTER_NEAREST) > 0
        c = cv2.resize(gche[i].astype(np.uint8), (p.shape[1], p.shape[0]), interpolation=cv2.INTER_NEAREST) > 0
        thay = g.sum() > 0.3 * VW * VH * p.size / (FW * FH)
        ra.append((mnv.iou(p, g), float((p & c).sum() / max(1, p.sum())), int(p.sum()), bool(thay)))
    return man, ra


@_can_sam
def test_sam_that_xem_truoc_khop_khung_dau(tmp_path: Path) -> None:
    v, gt, _ = _canh(tmp_path, None)
    a = mnv.xem_khung_dau(v, 0.0, 0.43, _diem_the(0.4), [1, 1])
    b = mnv.xem_khung_dau(v, 0.0, 0.4, _diem_the(0.4)[:1], [1])
    assert a["giay"] == 0.4 and not a["tuNho"] and b["tuNho"] and b["ms"] < a["ms"], (a["ms"], b["ms"])
    m = cv2.imdecode(np.frombuffer(a["png"], np.uint8), cv2.IMREAD_UNCHANGED)[..., 3] >= 128
    g = cv2.resize(gt[12].astype(np.uint8), (m.shape[1], m.shape[0]), interpolation=cv2.INTER_NEAREST) > 0
    assert mnv.iou(m, g) >= 0.85, mnv.iou(m, g)
    man = mnv.tao_chuoi_vat(v, 0.0, FGIAY - 0.05, tmp_path / "kho", 0.4, _diem_the(0.4), [1, 1])
    k0 = cv2.imread(str(Path(man["dir"]) / mnn.TEN_KHUNG.format(man["k0"])), cv2.IMREAD_GRAYSCALE) >= 128
    assert mnv.iou(m, k0) >= 0.9, "xem trước phải là mặt nạ mà lượt bám bắt đầu từ đó"


@_can_sam
def test_sam_that_di_chuyen_va_doi_chung(tmp_path: Path) -> None:
    man, ra = _cham_diem(tmp_path, None)
    _, doi = _cham_diem(tmp_path, None, bam=False)
    iou_tb = float(np.mean([r[0] for r in ra]))
    doi_tb = float(np.mean([r[0] for r in doi]))
    assert man["matTu"] is None and man["matDen"] is None, man
    assert iou_tb >= 0.85 and min(r[0] for r in ra) >= 0.6, [round(r[0], 2) for r in ra]
    assert doi_tb <= 0.4, f"đối chứng không bám phải tụt khi vật chạy: {doi_tb:.3f}"


@_can_sam
@pytest.mark.parametrize("che", [40, 130])
def test_sam_that_bi_che_khong_bam_nham(tmp_path: Path, che: int) -> None:
    """Thanh 40 px xẻ đôi vật · thanh 130 px che hết: bám tiếp đúng vật HOẶC báo mất — không bao giờ vật khác."""
    man, ra = _cham_diem(tmp_path, che)
    chi_tiet = [(k, round(i, 2), round(c, 2), n) for k, (i, c, n, _) in enumerate(ra)]
    for k, (i, c, n, thay) in enumerate(ra):
        if n == 0:
            continue
        assert c <= 0.05, f"mẫu {k}: {c:.0%} mặt nạ nằm trên vật che — {chi_tiet}"
        assert thay and i >= 0.2, f"mẫu {k}: có mặt nạ mà không trùng vật (IoU {i:.2f}) — {chi_tiet}"
    assert np.mean([r[0] for r in ra[:12]]) >= 0.85, chi_tiet       # trước khi gặp thanh che: bám tốt
    if che == 130:
        assert man["matTu"] is not None, "che hết mà không báo mất"


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-q"]))
