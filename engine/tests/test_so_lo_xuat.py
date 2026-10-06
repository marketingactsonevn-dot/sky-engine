"""
Bộ kiểm SỔ LÔ XUẤT BỀN — `server/so_lo_xuat.py` + cửa của nó trong `service.py` (HM-KT-05 +
HM-RT-16). Gate `check:xuat:chaytiep`.

=================================================================================================
LỖ ĐANG BỊT
=================================================================================================
Lô xuất sống trong RAM của engine: app sập / engine chết / ⌘Q / mất điện giữa lô 500 ảnh là mất
dấu ảnh nào đã xong. Xuất lại từ đầu ⇒ mọi file cũ bị đẩy sang « (2)»; ảnh đang dở để lại chỗ giữ
0 BYTE mang đúng TÊN CUỐI. Sổ lô bền + luật chạy tiếp (đầu `so_lo_xuat.py`) bịt cả hai.

=================================================================================================
CÁC PHÉP — đi qua ROUTE THẬT (server HTTP trong tiến trình) + `pipeline._dat_cho_xuat` THẬT
=================================================================================================
`render_file` GIẢ (cùng lẽ với `check:xuat:songsong`): vòng đời sổ là chuyện của lớp điều phối,
không phải của pixel. Nhưng tên file đi qua ĐÚNG `_dat_cho_xuat` (O_EXCL + hậu tố « (n)») và ruột
đi qua ĐÚNG `ghi_ben` — hai thứ mà luật chạy tiếp dựa vào.

    L1  POST /jobs + soLo: sổ có TRƯỚC ảnh đầu (đóng băng params + tên đã đánh số), nhật ký «giu»
        trước ruột, «xong» sau ruột; lô xong ⇒ sổ bị xoá (3 suất song song)
    L2  không xin sổ ⇒ không một file sổ nào, tên file y hệt (IDENTITY của đánh số trong lô)
    L3  Boss bấm Dừng · lô hỏng trọn · huỷ lúc còn xếp hàng ⇒ sổ đều bị xoá (không hỏi oan)
    L4  GIẾT -9 engine giữa lô (đúng khe chỗ giữ 0 byte) ⇒ /jobs/do-dang báo lô; chạy tiếp ⇒ đủ
        file, ĐÚNG tên lượt liền mạch (không « (2)»), không 0 byte, không `.part`, file đã xong
        giữ nguyên mtime, 0 ảnh làm lại ngoài ảnh đang dở
    L5  file «xong» bị cụt (JPEG mất EOI) ⇒ không tính xong, làm lại ĐÚNG tên
    L6  ĐỐI CHỨNG DƯƠNG: SKY_TAT_SO_LO=1 ⇒ giết giữa lô xong mở lại KHÔNG có lời mời
    L7  ảnh nguồn bị dời ⇒ báo tên trong danh sách lô dở, chạy tiếp báo lỗi TỪNG ảnh
    L8  «Bỏ lô»: dọn chỗ giữ 0 byte + `.part`, GIỮ file đã xuất, xoá sổ
    L9  nhật ký rách đuôi (mất điện giữa dòng) vẫn đọc được mọi dòng trước
    L10 lô của engine CÒN SỐNG không bị mời chạy tiếp; pid bị tiến trình lạ tái dùng thì vẫn mời
    L11 nhiều kênh: chết giữa kênh 1 (xong) và kênh 2 (chỗ giữ) ⇒ chạy tiếp đúng tên cả hai
    L12 móc nghe chỗ giữ: vắng người nghe = không làm gì; lồng nhau trả lại người nghe cũ
    L13 route: mã lô lạ/`..` ⇒ 404; /health khai `loXuatBen`

Chạy:  engine/.venv/bin/python tests/test_so_lo_xuat.py
       npm run check:xuat:chaytiep   (trong app/)
"""
from __future__ import annotations

import json
import os
import signal
import subprocess
import sys
import textwrap
import threading
import time
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import cv2
import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
for _p in (str(ENGINE), str(ENGINE / "server")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import service  # noqa: E402
import so_lo_xuat  # noqa: E402
from retouch import pipeline, ramtran  # noqa: E402
from retouch.ghi_ben import ghi_ben  # noqa: E402

#: JPEG thật (cv2) — `kiem_file_xuat` đọc SOI/EOI của nó.
JPEG = bytes(cv2.imencode(".jpg", np.full((8, 8, 3), 128, np.uint8))[1].tobytes())


# ─────────────────────────────────────────────────────────────────────────────────── dàn dựng

def gia_render_factory(ngu: float = 0.03, ngu_giu: dict | None = None, soi: dict | None = None,
                       hong_neu_thieu_nguon: bool = True):
    """
    `render_file` GIẢ: tên qua `_dat_cho_xuat` THẬT (O_EXCL, « (n)»), ruột qua `ghi_ben` THẬT.
    `ngu_giu["<thư mục>/<stem>"]` hoặc `ngu_giu[stem]` = giây ngủ SAU khi giữ chỗ, TRƯỚC khi có
    ruột — khe «0 byte mang tên cuối».
    `soi` nhận ảnh chụp nhật ký lúc render ảnh có stem `soi["stem"]`.
    """
    def f(ph, settings, cb=None):
        if hong_neu_thieu_nguon and ph.get("path") and not Path(ph["path"]).is_file():
            raise RuntimeError(f"Không đọc được ảnh: {ph['path']}")
        stem = (str(ph.get("outName") or "").strip()
                or f"{Path(ph['path']).stem}{settings.get('suffix', '_retouched')}")
        goc = Path(settings["outputDir"])
        kenh = settings.get("kenh")
        dirs = [goc / (k.get("thuMucCon") or "") for k in kenh] if kenh else [goc]
        outs = []
        for d in dirs:
            d.mkdir(parents=True, exist_ok=True)
            dst = pipeline._dat_cho_xuat(d, stem, "jpg")[0]
            if soi is not None and soi.get("stem") == stem:
                soi["nhatky"] = sorted(Path(soi["cfg"], "xuat").glob("lo-*.nhatky"))[0].read_text()
            ng = ngu_giu or {}
            time.sleep(ng.get(f"{d.name}/{stem}", ng.get(stem, 0.0)))
            ghi_ben(dst, JPEG)
            outs.append({"output": str(dst), "bytes": len(JPEG)})
            time.sleep(ngu)
        return {**outs[0], "kenhOutputs": outs} if kenh else outs[0]
    return f


@pytest.fixture(scope="module")
def may():
    """Server HTTP THẬT của engine trong tiến trình (route + JOBS + `_render_batch` thật)."""
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    th = threading.Thread(target=httpd.serve_forever, daemon=True)
    th.start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}"
    httpd.shutdown()
    httpd.server_close()


@pytest.fixture
def san(tmp_path, monkeypatch):
    """Config root + thư mục nguồn/xuất riêng mỗi phép; render giả; 1 suất (tất định)."""
    cfg = tmp_path / "cfg"
    cfg.mkdir()
    monkeypatch.setattr(service, "_CONFIG_ROOT", cfg)
    monkeypatch.setattr(ramtran, "so_luong_xuat_song_song_hieu_luc", lambda: 1)
    monkeypatch.setattr(pipeline, "render_file", gia_render_factory())
    monkeypatch.setattr(pipeline, "warm_load", lambda *a, **k: None)
    nguon = tmp_path / "nguon"
    nguon.mkdir()
    out = tmp_path / "out"
    return {"cfg": cfg, "nguon": nguon, "out": out, "tmp": tmp_path}


def _nguon(san, n: int, trung: tuple[int, ...] = ()) -> list[str]:
    """n ảnh nguồn; chỉ số trong `trung` dùng lại TÊN của ảnh 0 ở thư mục khác (hai thẻ nhớ)."""
    ra = []
    for i in range(n):
        d = san["nguon"] / (f"the{i}" if i in trung else "the")
        d.mkdir(exist_ok=True)
        p = d / ("IMG_0000.jpg" if i in trung else f"IMG_{i:04d}.jpg")
        p.write_bytes(JPEG)
        ra.append(str(p))
    return ra


def _goi(may, method: str, path: str, body: dict | None = None) -> tuple[int, dict]:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(may + path, data=data, method=method,
                                 headers={"Content-Type": "application/json"} if data else {})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def _settings(san, **them) -> dict:
    return {"outputDir": str(san["out"]), "format": "jpg", "quality": 92, "suffix": "_x", **them}


def _cho_xong(may, jid: str, tran: float = 20.0) -> dict:
    het = time.monotonic() + tran
    while time.monotonic() < het:
        _, j = _goi(may, "GET", f"/jobs/{jid}?full=1")
        if j.get("state") in ("done", "failed", "cancelled"):
            time.sleep(0.05)            # `finally` của worker (đóng sổ) chạy sau khi state đổi
            return j
        time.sleep(0.02)
    raise AssertionError(f"job {jid} không kết thúc trong {tran}s")


def _file_so(san) -> list[str]:
    d = san["cfg"] / "xuat"
    return sorted(p.name for p in d.iterdir()) if d.is_dir() else []


def _anh_out(san) -> dict[str, int]:
    return {str(p.relative_to(san["out"])): p.stat().st_size
            for p in sorted(san["out"].rglob("*")) if p.is_file()}


# ═════════════════════════════════════════════════════════════════════════════════════ phép

def test_l1_so_ghi_truoc_va_xoa_khi_xong(may, san, monkeypatch):
    monkeypatch.setattr(ramtran, "so_luong_xuat_song_song_hieu_luc", lambda: 3)
    soi = {"stem": "IMG_0005_x", "cfg": san["cfg"]}
    monkeypatch.setattr(pipeline, "render_file", gia_render_factory(ngu=0.05, soi=soi))
    paths = _nguon(san, 6, trung=(3,))
    photos = [{"path": p, "params": {"color": {"exposure": 0.1 * i}}} for i, p in enumerate(paths)]
    code, j = _goi(may, "POST", "/jobs", {"apiVersion": "1", "photos": photos,
                                            "settings": _settings(san, soLo=True)})
    assert code == 202, j
    lo_file = san["cfg"] / "xuat" / f"lo-{j['id']}.json"
    # GHI TRƯỚC: sổ đóng băng có ngay khi 202 về — trước cả khi worker kịp chạy xong ảnh nào.
    assert lo_file.is_file(), "sổ lô phải có trên đĩa ngay khi POST /jobs trả 202"
    lo = json.loads(lo_file.read_bytes())
    assert lo["pid"] == os.getpid() and lo["settings"]["soLo"] is True
    assert [p["params"]["color"]["exposure"] for p in lo["photos"]] == [0.1 * i for i in range(6)]
    # Tên trong-lô ĐÃ đánh số trong sổ (ảnh 3 trùng tên ảnh 0 ⇒ « (2)»).
    assert lo["photos"][3].get("outName") == "IMG_0000_x (2)", lo["photos"][3]
    jj = _cho_xong(may, j["id"])
    assert jj["state"] == "done" and jj["done"] == 6
    assert _file_so(san) == [], f"lô xong trọn mà sổ còn: {_file_so(san)}"
    # Nhật ký chụp lúc ảnh 5 vừa giữ chỗ: có «giu» của nó, «giu» đứng trước «xong» của mỗi ảnh.
    dong = [json.loads(x) for x in soi["nhatky"].splitlines()]
    giu = {d["i"]: d["giu"] for d in dong if "giu" in d}
    assert 5 in giu and giu[5].endswith("IMG_0005_x.jpg"), dong
    for d in dong:
        if "xong" in d:
            assert d["i"] in giu and dong.index({"i": d["i"], "giu": giu[d["i"]]}) < dong.index(d)
            assert d["xong"] == [giu[d["i"]]]


def test_l2_khong_xin_so_thi_khong_co_so(may, san):
    paths = _nguon(san, 4, trung=(2,))
    ra = []
    for so_lo, out in ((False, "a"), (True, "b")):
        st = _settings(san, **({"soLo": True} if so_lo else {}))
        st["outputDir"] = str(san["out"] / out)
        code, j = _goi(may, "POST", "/jobs", {"apiVersion": "1", "settings": st,
                                                "photos": [{"path": p, "params": {}} for p in paths]})
        assert code == 202
        if not so_lo:
            assert _file_so(san) == [], "không xin sổ mà vẫn có file sổ"
        _cho_xong(may, j["id"])
        ra.append(sorted(p.name for p in (san["out"] / out).iterdir()))
    assert ra[0] == ra[1] == ["IMG_0000_x (2).jpg", "IMG_0000_x.jpg", "IMG_0001_x.jpg",
                              "IMG_0003_x.jpg"], ra
    assert _file_so(san) == []


def test_l3_dung_hong_huy_deu_xoa_so(may, san, monkeypatch):
    monkeypatch.setattr(pipeline, "render_file", gia_render_factory(ngu=0.3))
    paths = _nguon(san, 5)
    body = {"apiVersion": "1", "settings": _settings(san, soLo=True),
            "photos": [{"path": p, "params": {}} for p in paths]}
    # (a) Boss bấm Dừng giữa lô
    _, j = _goi(may, "POST", "/jobs", body)
    time.sleep(0.4)
    assert _goi(may, "DELETE", f"/jobs/{j['id']}")[1]["cancelled"] is True
    assert _cho_xong(may, j["id"])["state"] == "cancelled"
    assert _file_so(san) == [], "Boss bấm Dừng thì sổ phải bị xoá — mở app không được hỏi oan"
    # (b) lô hỏng trọn (mọi nguồn mất) ⇒ failed ⇒ xoá sổ
    body2 = {**body, "photos": [{"path": str(san["nguon"] / "khong-co.jpg"), "params": {}}]}
    _, j2 = _goi(may, "POST", "/jobs", body2)
    assert _cho_xong(may, j2["id"])["state"] == "failed"
    assert _file_so(san) == []
    # (c) huỷ lúc còn XẾP HÀNG sau một lô khác
    _, j3 = _goi(may, "POST", "/jobs", body)
    _, j4 = _goi(may, "POST", "/jobs", body)
    assert len(_file_so(san)) == 4                 # hai lô, mỗi lô hai file
    _goi(may, "DELETE", f"/jobs/{j4['id']}")
    _goi(may, "DELETE", f"/jobs/{j3['id']}")
    _cho_xong(may, j3["id"])
    assert _cho_xong(may, j4["id"])["state"] == "cancelled"
    assert _file_so(san) == []


# ── L4/L6/L11: engine CHẾT THẬT (SIGKILL) trong một tiến trình con ──────────────────────────────

_CON = textwrap.dedent('''
    import json, os, sys, time
    sys.path[:0] = [{engine!r}, {server!r}]
    os.environ.update({env!r})
    import service, test_so_lo_xuat as t
    from retouch import pipeline, ramtran
    from pathlib import Path
    service._CONFIG_ROOT = Path({cfg!r})
    ramtran.so_luong_xuat_song_song_hieu_luc = lambda: 1
    pipeline.warm_load = lambda *a, **k: None
    pipeline.render_file = t.gia_render_factory(ngu=0.02, ngu_giu={ngu_giu!r})
    photos = json.loads({photos!r}); st = json.loads({st!r})
    job = service.Job(id="c0ffee00c0de", photos=photos, settings=st)
    if st.get("soLo") and service.so_lo_xuat.bat():
        service._danh_so_trong_lo(photos, st); job.da_danh_so = True
        job.so_lo = service.so_lo_xuat.SoLo.mo(service._config_root(), job.id, photos, st)
    print("SAN_SANG", flush=True)
    service._render_batch(job)
    print("XONG_TRON", flush=True)
''')


def _chay_roi_giet(san, photos: list[dict], st: dict, ngu_giu: dict, cho_file: Path,
                   env: dict | None = None) -> None:
    """Chạy lô trong tiến trình con, đợi `cho_file` xuất hiện (0 byte = đang ở khe chỗ giữ) VÀ
    dòng «giu» của nó đã vào nhật ký (khi sổ bật) rồi SIGKILL — một cú app sập/engine chết.
    Chờ dòng «giu» là chủ ý: khe µs–ms giữa O_EXCL và dòng sổ là GIỚI HẠN ĐÃ GHI (đầu
    `so_lo_xuat.py`), không phải thứ phép này đo."""
    ma = _CON.format(engine=str(ENGINE), server=str(ENGINE / "server"), env=env or {},
                     cfg=str(san["cfg"]), ngu_giu=ngu_giu, photos=json.dumps(photos),
                     st=json.dumps(st))
    moi_truong = {**os.environ, "PYTHONPATH": os.pathsep.join(
        x for x in (str(Path(__file__).parent), os.environ.get("PYTHONPATH")) if x)}
    con = subprocess.Popen([sys.executable, "-u", "-c", ma], stdout=subprocess.PIPE,
                           stderr=subprocess.PIPE, env=moi_truong)
    try:
        het = time.monotonic() + 30
        sb = (env or {}).get(so_lo_xuat.BIEN_TAT) != "1"
        nk = san["cfg"] / "xuat" / "lo-c0ffee00c0de.nhatky"
        while not (cho_file.exists()
                   and (not sb or (nk.is_file() and json.dumps(str(cho_file))[1:-1] in nk.read_text()))):
            assert con.poll() is None, con.stderr.read().decode()[-2000:]
            assert time.monotonic() < het, "tiến trình con không tới được khe cần giết"
            time.sleep(0.005)
        assert cho_file.stat().st_size == 0
        os.kill(con.pid, signal.SIGKILL)
    finally:
        con.wait(timeout=10)
        con.stdout.close()
        con.stderr.close()
    assert con.returncode == -signal.SIGKILL


def test_l4_giet_giua_lo_roi_chay_tiep(may, san):
    paths = _nguon(san, 8, trung=(6,))
    photos = [{"path": p, "params": {"color": {"exposure": 0.05}}} for p in paths]
    st = _settings(san, soLo=True)
    # Lượt LIỀN MẠCH làm mốc tên (cùng nguồn, thư mục khác).
    ref_dir = san["tmp"] / "lien-mach"
    code, j = _goi(may, "POST", "/jobs", {"apiVersion": "1", "photos": photos,
                                            "settings": {**st, "outputDir": str(ref_dir)}})
    _cho_xong(may, j["id"])
    ten_moc = sorted(p.name for p in ref_dir.iterdir())
    assert _file_so(san) == []
    # Lượt BỊ GIẾT ở ảnh 4, đúng lúc chỗ giữ 0 byte mang tên cuối vừa ra đời.
    _chay_roi_giet(san, photos, st, {"IMG_0004_x": 30.0}, san["out"] / "IMG_0004_x.jpg")
    assert (san["out"] / "IMG_0004_x.jpg").stat().st_size == 0
    mtime_truoc = {p.name: p.stat().st_mtime_ns for p in san["out"].iterdir() if p.stat().st_size}
    assert len(mtime_truoc) == 4
    code, ds = _goi(may, "GET", "/jobs/do-dang")
    assert code == 200 and len(ds["lo"]) == 1, ds
    lo = ds["lo"][0]
    assert (lo["tong"], lo["xong"], lo["conLai"], lo["soThieuNguon"]) == (8, 4, 4, 0), lo
    # CHẠY TIẾP
    code, j2 = _goi(may, "POST", f"/jobs/do-dang/{lo['id']}/chay-tiep")
    assert code == 202, j2
    assert j2["daXongTruoc"] == 4 and j2["donDep"] == 1
    jj = _cho_xong(may, j2["id"])
    assert jj["state"] == "done" and jj["done"] == 4, "chạy tiếp phải làm ĐÚNG 4 ảnh còn lại"
    ten = sorted(p.name for p in san["out"].iterdir())
    assert ten == ten_moc, f"tên sau chạy tiếp lệch lượt liền mạch:\n{ten}\n{ten_moc}"
    assert all(v > 0 for v in _anh_out(san).values()), "còn file 0 byte"
    assert not list(san["out"].glob("*.part"))
    assert {p.name: p.stat().st_mtime_ns for p in san["out"].iterdir()
            if p.name in mtime_truoc} == mtime_truoc, "file đã xong bị ghi lại"
    assert _file_so(san) == [] and _goi(may, "GET", "/jobs/do-dang")[1]["lo"] == []


def test_l5_file_xong_bi_cut_thi_lam_lai_dung_ten(may, san):
    paths = _nguon(san, 3)
    photos = [{"path": p, "params": {}} for p in paths]
    st = _settings(san, soLo=True)
    so = so_lo_xuat.SoLo.mo(san["cfg"], "abc123abc123", photos, st, bat_dau=time.time() - 5)
    san["out"].mkdir()
    for i in range(3):
        dst = san["out"] / f"IMG_{i:04d}_x.jpg"
        so.giu(i, dst)
        dst.write_bytes(JPEG if i != 1 else JPEG[:-40])       # ảnh 1: mất đuôi EOI
        so.xong(i, [str(dst)])
    so._fd and os.close(so._fd)           # «chết»: không đóng sổ
    os.utime(san["out"] / "IMG_0000_x.jpg", ns=(1, int((time.time() - 1) * 1e9)))
    lo = so_lo_xuat.liet_ke(san["cfg"])
    assert lo == [], "pid sổ là tiến trình này (còn sống) ⇒ không phải lô dở"
    # đổi chủ sang một pid đã chết
    p_lo = san["cfg"] / "xuat" / "lo-abc123abc123.json"
    d = json.loads(p_lo.read_bytes())
    d["pid"] = 999_999
    p_lo.write_bytes(json.dumps(d).encode())
    lo = so_lo_xuat.liet_ke(san["cfg"])
    assert [(x["xong"], x["conLai"]) for x in lo] == [(2, 1)], lo
    mt0 = (san["out"] / "IMG_0000_x.jpg").stat().st_mtime_ns
    code, j = _goi(may, "POST", "/jobs/do-dang/abc123abc123/chay-tiep")
    assert code == 202 and j["total"] == 1
    _cho_xong(may, j["id"])
    assert sorted(p.name for p in san["out"].iterdir()) == [f"IMG_{i:04d}_x.jpg" for i in range(3)]
    assert (san["out"] / "IMG_0001_x.jpg").read_bytes() == JPEG
    assert (san["out"] / "IMG_0000_x.jpg").stat().st_mtime_ns == mt0


def test_l6_doi_chung_duong_tat_so(may, san, monkeypatch):
    paths = _nguon(san, 5)
    photos = [{"path": p, "params": {}} for p in paths]
    st = _settings(san, soLo=True)
    _chay_roi_giet(san, photos, st, {"IMG_0002_x": 30.0}, san["out"] / "IMG_0002_x.jpg",
                   env={so_lo_xuat.BIEN_TAT: "1"})
    assert _file_so(san) == []
    assert _goi(may, "GET", "/jobs/do-dang")[1]["lo"] == [], "tắt sổ mà vẫn có lời mời"
    # Cùng kịch bản, sổ BẬT ⇒ có lời mời: phép L4 không xanh nhờ may mắn.
    for p in san["out"].iterdir():
        p.unlink()
    _chay_roi_giet(san, photos, st, {"IMG_0002_x": 30.0}, san["out"] / "IMG_0002_x.jpg")
    assert len(_goi(may, "GET", "/jobs/do-dang")[1]["lo"]) == 1


def test_l7_nguon_mat_bao_tung_anh(may, san):
    paths = _nguon(san, 4)
    photos = [{"path": p, "params": {}} for p in paths]
    _chay_roi_giet(san, photos, _settings(san, soLo=True), {"IMG_0001_x": 30.0},
                   san["out"] / "IMG_0001_x.jpg")
    Path(paths[2]).unlink()                              # Boss dời ảnh 2 đi sau khi app sập
    lo = _goi(may, "GET", "/jobs/do-dang")[1]["lo"][0]
    assert lo["soThieuNguon"] == 1 and lo["thieuNguon"] == ["IMG_0002.jpg"], lo
    _, j = _goi(may, "POST", f"/jobs/do-dang/{lo['id']}/chay-tiep")
    jj = _cho_xong(may, j["id"])
    assert jj["state"] == "done" and jj["done"] == 2
    assert [s["name"] for s in jj["skipped"]] == ["IMG_0002.jpg"], jj["skipped"]


def test_l8_bo_lo_giu_file_da_xuat(may, san):
    paths = _nguon(san, 4)
    photos = [{"path": p, "params": {}} for p in paths]
    _chay_roi_giet(san, photos, _settings(san, soLo=True), {"IMG_0002_x": 30.0},
                   san["out"] / "IMG_0002_x.jpg")
    (san["out"] / "IMG_0002_x.jpg.part").write_bytes(b"do dang")   # mảnh dở của encoder
    lo = _goi(may, "GET", "/jobs/do-dang")[1]["lo"][0]
    code, r = _goi(may, "DELETE", f"/jobs/do-dang/{lo['id']}")
    assert code == 200 and r == {"bo": True, "donDep": 2}, r
    assert sorted(_anh_out(san)) == ["IMG_0000_x.jpg", "IMG_0001_x.jpg"]
    assert _file_so(san) == [] and _goi(may, "GET", "/jobs/do-dang")[1]["lo"] == []
    assert _goi(may, "DELETE", f"/jobs/do-dang/{lo['id']}")[0] == 404


def test_l9_nhat_ky_rach_duoi(san):
    so = so_lo_xuat.SoLo.mo(san["cfg"], "dead00dead00", [{"path": "/a.jpg"}, {"path": "/b.jpg"}],
                            {"outputDir": "/x"})
    so.xong(0, ["/x/a.jpg"])
    so.giu(1, "/x/b.jpg")
    os.write(so._fd, b'{"i":1,"xong":["/x/b')            # mất điện giữa dòng
    lo = so_lo_xuat.doc(san["cfg"], "dead00dead00")
    assert lo["_trang"][0]["xong"] == ["/x/a.jpg"]
    assert lo["_trang"][1] == {"giu": ["/x/b.jpg"], "xong": None, "bo": None}
    so.dong()
    assert _file_so(san) == []


def test_l10_chu_con_song(san):
    assert so_lo_xuat._chu_con_song(os.getpid()) is True
    la = subprocess.Popen(["sleep", "30"])               # pid sống nhưng KHÔNG phải engine
    try:
        assert so_lo_xuat._chu_con_song(la.pid) is False
    finally:
        la.kill()
        la.wait()
    assert so_lo_xuat._chu_con_song(la.pid) is False
    assert so_lo_xuat._chu_con_song(None) is False


def test_l11_nhieu_kenh(may, san):
    paths = _nguon(san, 3)
    photos = [{"path": p, "params": {}} for p in paths]
    kenh = [{"id": "web", "thuMucCon": "Web", "format": "jpg"},
            {"id": "in", "thuMucCon": "In", "format": "jpg"}]
    st = _settings(san, soLo=True, kenh=kenh)
    ref = san["tmp"] / "ref"
    _, j = _goi(may, "POST", "/jobs", {"apiVersion": "1", "photos": photos,
                                         "settings": {**st, "outputDir": str(ref)}})
    _cho_xong(may, j["id"])
    moc = sorted(str(p.relative_to(ref)) for p in ref.rglob("*.jpg"))
    # chết ở ảnh 1: kênh Web đã trọn, kênh In đang là chỗ giữ 0 byte
    _chay_roi_giet(san, photos, st, {"In/IMG_0001_x": 30.0}, san["out"] / "In" / "IMG_0001_x.jpg")
    lo = _goi(may, "GET", "/jobs/do-dang")[1]["lo"][0]
    assert (lo["xong"], lo["conLai"], lo["soKenh"]) == (1, 2, 2), lo
    _, j2 = _goi(may, "POST", f"/jobs/do-dang/{lo['id']}/chay-tiep")
    assert _cho_xong(may, j2["id"])["state"] == "done"
    ra = sorted(str(p.relative_to(san["out"])) for p in san["out"].rglob("*.jpg"))
    assert ra == moc, f"nhiều kênh: tên lệch lượt liền mạch\n{ra}\n{moc}"
    assert all(v > 0 for v in _anh_out(san).values())


def test_l12_moc_nghe_giu_cho(tmp_path):
    thay: list[str] = []
    d0 = pipeline._dat_cho_xuat(tmp_path, "a", "jpg")[0]          # vắng người nghe
    with pipeline.nghe_giu_cho(lambda p: thay.append(("ngoai", p.name))):
        pipeline._dat_cho_xuat(tmp_path, "a", "jpg")
        with pipeline.nghe_giu_cho(lambda p: thay.append(("trong", p.name))):
            pipeline._dat_cho_xuat(tmp_path, "a", "jpg")
        pipeline._dat_cho_xuat(tmp_path, "a", "jpg")
        with pipeline.nghe_giu_cho(lambda p: 1 / 0):              # người nghe hỏng ≠ ảnh hỏng
            assert pipeline._dat_cho_xuat(tmp_path, "b", "jpg")[0].name == "b.jpg"
    pipeline._dat_cho_xuat(tmp_path, "a", "jpg")
    assert d0.name == "a.jpg"
    assert thay == [("ngoai", "a (2).jpg"), ("trong", "a (3).jpg"), ("ngoai", "a (4).jpg")], thay


def test_l13_route_va_health(may, san):
    for xau in ("/jobs/do-dang/..%2F..%2Fetc/chay-tiep", "/jobs/do-dang/XYZ/chay-tiep",
                "/jobs/do-dang/abc/chay-tiep"):
        assert _goi(may, "POST", xau)[0] == 404, xau
    assert _goi(may, "POST", "/jobs/do-dang/0123456789ab/chay-tiep")[0] == 404
    assert "loXuatBen" in _goi(may, "GET", "/health")[1]["features"]


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q", "-p", "no:cacheprovider"]))
