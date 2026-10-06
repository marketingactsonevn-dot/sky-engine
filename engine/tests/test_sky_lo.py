"""
Bộ kiểm LỆNH LÔ KHÔNG MỞ APP — `tools/sky_lo.py` (HM-KT-21). Gate `check:lo:khongapp`.

=================================================================================================
LỖ ĐANG BỊT
=================================================================================================
Retouch chỉ xuất được khi mở app: chạy lô qua đêm, hay để máy tether đổ ảnh vào rồi tự áp preset
nền của buổi, đều phải ngồi bấm. Lệnh `sky_lo.py` mở đường đó — và rủi ro số một của nó là thành
ĐƯỜNG XUẤT THỨ HAI lệch app. Nên gate này đo đúng ba chỗ có thể lệch:

    K1  CÔNG THỨC: `params` lệnh dựng cho ảnh mới + preset == `params` APP THẬT dựng (tsx chạy
        `defaultParams` + `applySectionValues` + `toPlainParams` của types.ts), trên MỌI preset
        đang có trên đĩa, chuỗi nhiều tab, và preset «bẩn» (khoá ngoài phạm vi: nét cọ, LUT trong
        preset Màu, đốm tắt, mặt riêng; khoá cũ `eye_distance`; khoá lạ; tab theo trường `section`).
        Có ĐỐI CHỨNG DƯƠNG trong phép: phép trộn ngây thơ (không lọc phạm vi) phải bị bắt lệch.
    K2  FILE SINH còn khớp mã app (`sinh-lo-khong-app.ts --kiem`).
    K3  TRÙNG BYTE: 10 ảnh thật — đường app (`POST /jobs` với params tsx, qua server HTTP thật của
        engine) và lệnh (TIẾN TRÌNH RIÊNG, khởi động như Boss gõ) ra cùng tên, cùng từng byte.
    K4  ĐỐI CHỨNG DƯƠNG của K3: đổi preset ⇒ byte khác trên cả 10 ảnh (phép so không tự xanh).
    K5  GIẾT -9 lệnh giữa lô ⇒ sổ lô ở lại, `do-dang` báo lô «lệnh xuat», `chay-tiep` ra đủ file
        ĐÚNG tên lượt liền mạch (không « (2)», không 0 byte, không `.part`) và TRÙNG BYTE K3.
        Trong lúc lệnh còn sống: app/engine khác KHÔNG được mời chạy tiếp lô ấy (K6).
    K7  THƯ MỤC NÓNG `canh`: ảnh đã có file ra không làm lại · file mới hơn `--on-dinh` chờ ·
        RAW + JPEG cùng tên gốc ra MỘT file · chạy lại không đẻ « (2)» · thư mục ra nằm trong thư
        mục vào ⇒ từ chối.
    K8  ⌃C = bấm Dừng: lô huỷ ở ranh giới bước, sổ bị xoá (không hỏi oan), mã thoát 130.
    K9  Hỏng SỚM: preset không có / chất lượng sai ⇒ mã 2, kê preset đang có.

Chạy:  engine/.venv/bin/python tests/test_sky_lo.py
       npm run check:lo:khongapp   (trong app/ — chạy `--kiem` của file sinh trước)
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path

import cv2
import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
KHO = ENGINE.parent
for _p in (str(ENGINE), str(ENGINE / "server"), str(ENGINE / "tools")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import sky_lo  # noqa: E402

TSX = KHO / "app" / "node_modules" / ".bin" / "tsx"
SINH_TS = KHO / "app" / "scripts" / "retouch" / "sinh-lo-khong-app.ts"
PRESET_THAT = ENGINE / "config" / "presets"
ANH_THAT = KHO / "Demo" / "Ảnh Raw demo"
#: 10 ảnh thật (file thật, không phải link treo) — chân dung studio 24 MP.
TEN_10 = ["demo_train_1.JPG", "demo_train_2.JPG", "demo_train_4.JPG", "demo_train_5.JPG",
          "demo_train_7.JPG", "demo_train_12.JPG", "demo_train_13.JPG", "demo_train_14.JPG",
          "demo_train_15.JPG", "demo_train_16.JPG"]
#: Preset màu + khung (xoay 6,5° · lật · 4:5) — đổi pixel rõ, không cần model nặng.
BO_PRESET = ["color/soat-mau-kiem-tra", "crop/khung-doc-4-5-nghieng"]
#: Thiết lập chung của hai đường — khổ nhỏ cho gate nhanh; JPG 95 như app.
KHO_DO = 640

DU = sky_lo.doc_du_lieu_app()
TABS = set(DU["phamVi"])


def _can_tsx() -> None:
    if not TSX.exists():
        pytest.skip(f"thiếu {TSX} — gate cần node_modules của app")


def _tsx_ap(files: list[Path]) -> dict:
    """`params` APP THẬT dựng cho ảnh vừa nạp + các preset (đường tsx của types.ts)."""
    _can_tsx()
    r = subprocess.run([str(TSX), str(SINH_TS), "--ap", *map(str, files)], capture_output=True,
                       text=True, timeout=120, cwd=str(KHO / "app"))
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def _chuan(d: dict) -> str:
    return json.dumps(d, sort_keys=True, ensure_ascii=False)


def _env(san) -> dict:
    return {**os.environ, "RETOUCH_LOG_DIR": str(san["tmp"] / "logs"), "PYTHONUNBUFFERED": "1"}


def _lenh(san, *args: str, timeout: float = 600) -> subprocess.CompletedProcess:
    """Lệnh như Boss gõ: TIẾN TRÌNH RIÊNG, python của venv, khởi động engine từ đầu."""
    return subprocess.run([sys.executable, "-u", str(ENGINE / "tools" / "sky_lo.py"),
                           "--thu-muc-cau-hinh", str(san["cfg"]), *args],
                          capture_output=True, text=True, timeout=timeout, env=_env(san))


def _popen(san, *args: str) -> subprocess.Popen:
    return subprocess.Popen([sys.executable, "-u", str(ENGINE / "tools" / "sky_lo.py"),
                             "--thu-muc-cau-hinh", str(san["cfg"]), *args],
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=_env(san))


def _sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def _bang_file(d: Path) -> dict[str, str]:
    return {f.name: _sha(f) for f in sorted(d.iterdir()) if f.is_file()}


def _chep_preset(cfg: Path) -> None:
    """Preset thật vào config root của phép thử (kho preset thật là của Boss — chỉ đọc)."""
    for f in PRESET_THAT.glob("*/*.json"):
        d = cfg / "presets" / f.parent.name
        d.mkdir(parents=True, exist_ok=True)
        shutil.copy2(f, d / f.name)


@pytest.fixture
def san(tmp_path):
    cfg = tmp_path / "cfg"
    cfg.mkdir()
    _chep_preset(cfg)
    vao = tmp_path / "vao"
    vao.mkdir()
    return {"cfg": cfg, "vao": vao, "ra": tmp_path / "ra", "tmp": tmp_path}


def _anh_that(vao: Path, ten: list[str]) -> list[Path]:
    thieu = [t for t in ten if not (ANH_THAT / t).is_file()]
    if thieu:
        pytest.skip(f"thiếu ảnh kiểm {thieu}")
    ra = []
    for t in ten:
        p = vao / t
        p.symlink_to(ANH_THAT / t)
        ra.append(p)
    return ra


def _anh_gia(p: Path, mau: int) -> Path:
    rng = np.random.default_rng(mau)
    anh = rng.integers(0, 255, (96, 128, 3), dtype=np.uint8)
    assert cv2.imwrite(str(p), anh)
    return p


# ─────────────────────────────────────────────────────────────── K1 · K2 — công thức = đường app

def _preset_ban(tmp: Path) -> list[tuple[str, list[Path]]]:
    """Các ca preset «bẩn» — file thật trên đĩa để tsx và Python đọc CÙNG một byte."""
    def ghi(tab_thu_muc: str, ten: str, rec: dict) -> Path:
        d = tmp / "ban" / tab_thu_muc
        d.mkdir(parents=True, exist_ok=True)
        f = d / f"{ten}.json"
        f.write_text(json.dumps(rec, ensure_ascii=False), "utf-8")
        return f

    mau_ban = ghi("color", "mau-ban", {"name": "Màu bẩn", "values": {
        "color.exposure": 0.5, "color.lut_path": "/khong/co.cube", "color.lut_amount": 80,
        "heal.strokes": [{"x": 1}], "color.khong_co_truong_nay": 3, "hsl.red.hue": 12,
        "curve.rgb": [0, 0.1, 0.5, 0.6, 1, 1]}})
    chan_dung = ghi("portrait", "chan-dung-ban", {"name": "CD bẩn", "values": {
        "blemish.blemish_amount": 40, "blemish.spots_off": [[0.2, 0.3]],
        "heal.strokes": [{"x": 2}], "skin.freq_sep": 33}})
    bop_cu = ghi("reshape", "bop-cu", {"name": "Bóp cũ", "values": {
        "reshape.eye_distance": 40, "reshape.eye_distance_l": 10, "liquify.strokes": [{"y": 1}]}})
    bop_cu2 = ghi("reshape", "bop-cu-2", {"name": "Bóp cũ 2", "values": {"reshape.eye_distance": -25}})
    trang_diem = ghi("khong-phai-tab", "trang-diem", {"name": "TĐ", "section": "makeup", "values": {
        "makeup.enabled": True, "makeup.faces": [{"i": 1}]}})
    lut = ghi("lut", "lut", {"name": "LUT", "values": {"color.lut_path": "/x.cube",
                                                          "color.exposure": 2.0}})
    return [("màu bẩn", [mau_ban]), ("chân dung bẩn", [chan_dung]), ("bóp cũ", [bop_cu]),
            ("bóp cũ 2", [bop_cu2]), ("trang điểm theo trường section", [trang_diem]),
            ("lut", [lut]), ("màu rồi LUT", [mau_ban, lut]), ("LUT rồi màu", [lut, mau_ban])]


def test_k1_cong_thuc_trung_duong_app(tmp_path):
    that = sorted(PRESET_THAT.glob("*/*.json"))
    assert that, "không có preset thật nào để so"
    ca: list[tuple[str, list[Path]]] = [(f"{f.parent.name}/{f.stem}", [f]) for f in that]
    ca.append(("chuỗi mọi preset thật", that))
    ca += _preset_ban(tmp_path)
    for ten, files in ca:
        py = sky_lo.cong_thuc_anh_moi([sky_lo._doc_preset(f, TABS) for f in files], DU)
        ts = _tsx_ap(files)
        assert _chuan(py) == _chuan(ts), f"«{ten}»: công thức lệnh LỆCH đường app"
    # Khoá ngoài phạm vi thật sự bị bỏ (không phải hai bên cùng giữ):
    py = sky_lo.cong_thuc_anh_moi([sky_lo._doc_preset(_preset_ban(tmp_path)[0][1][0], TABS)], DU)
    assert py["color"]["lut_path"] == DU["anhMoi"]["color"]["lut_path"]
    assert py["heal"]["strokes"] == [] and py["color"]["exposure"] == 0.5
    # ĐỐI CHỨNG DƯƠNG: trộn ngây thơ (mọi khoá, không lọc phạm vi) phải bị phép so bắt.
    rec = json.loads(_preset_ban(tmp_path)[0][1][0].read_text("utf-8"))
    ngay_tho = json.loads(json.dumps(DU["anhMoi"]))
    for duong, v in rec["values"].items():
        g, f = duong.split(".", 1)
        if g in ngay_tho and isinstance(ngay_tho[g], dict):
            ngay_tho[g][f] = v
    assert _chuan(ngay_tho) != _chuan(_tsx_ap(_preset_ban(tmp_path)[0][1])), \
        "phép so không bắt được trộn ngây thơ — K1 vô dụng"


def test_k2_file_sinh_khop_ma_app():
    _can_tsx()
    r = subprocess.run([str(TSX), str(SINH_TS), "--kiem"], capture_output=True, text=True,
                       timeout=120, cwd=str(KHO / "app"))
    assert r.returncode == 0, r.stdout + r.stderr


# ─────────────────────────────────────────────────── K3 · K4 — trùng byte đường app, đổi preset

#: Engine như app khởi động nó: `serve.py` (trần luồng · `ramtran` · nạp service · `cv2.setNumThreads`)
#: rồi `service.serve()` — chỉ khác config root (của phép thử, không phải của Boss).
_MAY_APP = """
import sys
from pathlib import Path
sys.path[:0] = [{server!r}, {engine!r}]
import serve, service
import cv2
cv2.setNumThreads(serve._CAP)
service._CONFIG_ROOT = Path({cfg!r})
service.serve("127.0.0.1", 0)
"""


def _may_app(cfg: Path, env: dict) -> tuple[subprocess.Popen, int]:
    ma = _MAY_APP.format(server=str(ENGINE / "server"), engine=str(ENGINE), cfg=str(cfg))
    p = subprocess.Popen([sys.executable, "-u", "-c", ma], stdout=subprocess.PIPE,
                         stderr=subprocess.DEVNULL, text=True, env=env)
    han = time.time() + 120
    while time.time() < han:
        dong = p.stdout.readline()
        if not dong:
            break
        if dong.startswith("RETOUCH_SERVICE_READY "):
            threading.Thread(target=lambda: [None for _ in p.stdout], daemon=True).start()
            return p, int(dong.rsplit(":", 1)[1])
    p.kill()
    raise RuntimeError("engine của app không lên")


@pytest.fixture(scope="module")
def ba_duong(tmp_path_factory):
    """
    Ba bộ file ra trên CÙNG 10 ảnh thật: (app) engine khởi động như app + payload như hộp Xuất ·
    (lenh) lệnh ở tiến trình riêng · (khac) lệnh với preset khác (chỉ Màu, bỏ Khung).
    """
    tmp = tmp_path_factory.mktemp("k3")
    san = {"cfg": tmp / "cfg", "vao": tmp / "vao", "tmp": tmp}
    san["cfg"].mkdir()
    san["vao"].mkdir()
    _chep_preset(san["cfg"])
    anh = _anh_that(san["vao"], TEN_10)
    files = [san["cfg"] / "presets" / f"{p}.json" for p in BO_PRESET]
    params_app = _tsx_ap(files)

    # ĐƯỜNG APP — payload y như ExportDialog: params từng ảnh + outName theo khuôn mặc định
    # `{name}_retouched` + settings của hộp Xuất (JPG 95, không design, khổ, Nhanh, soLo).
    cfg_app = tmp / "cfg-app"
    cfg_app.mkdir()
    tien_trinh, cong = _may_app(cfg_app, _env(san))
    try:
        may = sky_lo.MayNoi.__new__(sky_lo.MayNoi)
        may.cong = cong
        ra_app = tmp / "ra-app"
        photos = [{"path": str(p), "params": params_app, "outName": f"{p.stem}_retouched"}
                  for p in anh]
        st = {"outputDir": str(ra_app), "suffix": "_retouched", "format": "jpg", "quality": 95,
              "design": False, "maxLongEdge": KHO_DO, "fastResize": True, "soLo": True}
        ma, ket = may.goi("POST", "/jobs", {"apiVersion": "1", "photos": photos, "settings": st})
        assert ma == 202, ket
        trang, xong, bo = sky_lo.theo_doi(may, ket["id"], len(photos), threading.Event())
        assert (trang, xong, bo) == ("done", 10, 0)
    finally:
        tien_trinh.terminate()
        try:
            tien_trinh.wait(timeout=30)
        except subprocess.TimeoutExpired:
            tien_trinh.kill()
            tien_trinh.wait()

    ra_lenh = tmp / "ra-lenh"
    r = _lenh(san, "xuat", "--vao", str(san["vao"]), "--ra", str(ra_lenh),
              *[x for p in BO_PRESET for x in ("--preset", p)], "--canh-dai", str(KHO_DO), "--nhanh")
    assert r.returncode == 0, r.stdout + r.stderr
    ra_khac = tmp / "ra-khac"
    r2 = _lenh(san, "xuat", "--vao", str(san["vao"]), "--ra", str(ra_khac), "--preset",
               BO_PRESET[0], "--canh-dai", str(KHO_DO), "--nhanh")
    assert r2.returncode == 0, r2.stdout + r2.stderr
    return {"app": _bang_file(ra_app), "lenh": _bang_file(ra_lenh), "khac": _bang_file(ra_khac),
            "san": san, "anh": anh}


def test_k3_lenh_trung_byte_duong_app(ba_duong):
    app, lenh = ba_duong["app"], ba_duong["lenh"]
    assert len(app) == 10 and sorted(app) == sorted(f"{Path(t).stem}_retouched.jpg" for t in TEN_10)
    assert sorted(lenh) == sorted(app), "tên file lệnh khác đường app"
    lech = [t for t in app if app[t] != lenh[t]]
    assert not lech, f"{len(lech)}/10 file lệch byte: {lech}"


def test_k4_doi_preset_thi_byte_khac(ba_duong):
    app, khac = ba_duong["app"], ba_duong["khac"]
    assert sorted(khac) == sorted(app)
    giong = [t for t in app if app[t] == khac[t]]
    assert not giong, f"đổi preset mà {len(giong)} file vẫn trùng byte — phép so K3 vô dụng"


# ─────────────────────────────────────────────── K5 · K6 — giết -9 giữa lô, chạy tiếp, còn sống

def _dong_xong(cfg: Path) -> int:
    n = 0
    for f in (cfg / "xuat").glob("lo-*.nhatky"):
        n += sum(1 for d in f.read_text("utf-8", "replace").splitlines() if '"xong"' in d)
    return n


def test_k5_giet_giua_lo_roi_chay_tiep(ba_duong, tmp_path):
    import so_lo_xuat
    san = {"cfg": tmp_path / "cfg", "vao": ba_duong["san"]["vao"], "tmp": tmp_path}
    san["cfg"].mkdir()
    _chep_preset(san["cfg"])
    ra = tmp_path / "ra"
    p = _popen(san, "xuat", "--vao", str(san["vao"]), "--ra", str(ra),
               *[x for pr in BO_PRESET for x in ("--preset", pr)], "--canh-dai", str(KHO_DO), "--nhanh")
    try:
        han = time.time() + 180
        while _dong_xong(san["cfg"]) < 3:
            assert p.poll() is None, "lệnh xong trước khi kịp giết — lô quá ngắn"
            assert time.time() < han, "quá hạn chờ 3 ảnh xong"
            time.sleep(0.05)
        # K6: lệnh CÒN SỐNG ⇒ không ai được mời chạy tiếp lô của nó.
        assert so_lo_xuat.liet_ke(san["cfg"]) == [], "lô của lệnh đang chạy bị mời chạy tiếp"
        os.kill(p.pid, signal.SIGKILL)
        p.wait(timeout=30)
    finally:
        if p.poll() is None:
            p.kill()
            p.wait()
    # Đối chứng dương của K6: cùng sổ, chủ đã chết ⇒ có lời mời.
    ds = so_lo_xuat.liet_ke(san["cfg"])
    assert len(ds) == 1 and ds[0]["loKhongApp"]["lenh"] == "xuat", ds
    assert 3 <= ds[0]["xong"] < 10
    r = _lenh(san, "do-dang", "--json")
    assert r.returncode == 0 and json.loads(r.stdout)[0]["id"] == ds[0]["id"], r.stdout + r.stderr
    r = _lenh(san, "chay-tiep", "--tat-ca")
    assert r.returncode == 0, r.stdout + r.stderr
    bang = _bang_file(ra)
    assert bang == ba_duong["lenh"], "chạy tiếp ra tên/byte khác lượt liền mạch"
    assert not list(ra.glob("*.part")) and all(f.stat().st_size > 0 for f in ra.iterdir())
    assert so_lo_xuat.liet_ke(san["cfg"]) == [] and not list((san["cfg"] / "xuat").glob("lo-*"))


# ───────────────────────────────────────────────────────────── K7 — thư mục nóng

def test_k7_canh_thu_muc_nong(san):
    vao, ra = san["vao"], san["ra"]
    for i in range(3):
        _anh_gia(vao / f"cap_{i}.jpg", i)
    _anh_gia(vao / "cap_raw.png", 10)          # «RAW + JPEG» cùng tên gốc: chỉ .jpg được xuất
    _anh_gia(vao / "cap_raw.jpg", 11)
    cu = time.time() - 60
    for f in vao.iterdir():
        os.utime(f, (cu, cu))
    chung = ["--ra", str(ra), "--preset", BO_PRESET[0], "--mot-vong", "--nhip", "0.2"]
    r = _lenh(san, "canh", "--vao", str(vao), *chung, "--on-dinh", "2")
    assert r.returncode == 0, r.stdout + r.stderr
    assert sorted(f.name for f in ra.iterdir()) == \
        ["cap_0_retouched.jpg", "cap_1_retouched.jpg", "cap_2_retouched.jpg", "cap_raw_retouched.jpg"]
    goc_raw = cv2.imread(str(ra / "cap_raw_retouched.jpg"))
    assert goc_raw is not None
    mtime = {f.name: f.stat().st_mtime_ns for f in ra.iterdir()}

    # Vòng hai: 2 ảnh «về từ trước» + 1 ảnh máy tether VỪA ghi (mới hơn --on-dinh) ⇒ chỉ 2 ảnh.
    for i in (3, 4):
        _anh_gia(vao / f"cap_{i}.jpg", i)
        os.utime(vao / f"cap_{i}.jpg", (cu, cu))
    _anh_gia(vao / "cap_moi_ghi.jpg", 99)
    r = _lenh(san, "canh", "--vao", str(vao), *chung, "--on-dinh", "30")
    assert r.returncode == 0, r.stdout + r.stderr
    ten = sorted(f.name for f in ra.iterdir())
    assert ten == ["cap_0_retouched.jpg", "cap_1_retouched.jpg", "cap_2_retouched.jpg",
                   "cap_3_retouched.jpg", "cap_4_retouched.jpg", "cap_raw_retouched.jpg"], ten
    assert all(mtime[t] == (ra / t).stat().st_mtime_ns for t in mtime), "ảnh đã xuất bị làm lại"

    # Thư mục ra nằm trong thư mục vào ⇒ từ chối, không ghi gì.
    r = _lenh(san, "canh", "--vao", str(vao), "--ra", str(vao / "ra"), "--preset", BO_PRESET[0],
              "--mot-vong", "--nhip", "0.2")
    assert r.returncode == 2 and not (vao / "ra").exists(), r.stdout + r.stderr


# ───────────────────────────────────────────────────────────── K8 — ⌃C là bấm Dừng

def test_k8_ctrl_c_la_bam_dung(san):
    anh = _anh_that(san["vao"], TEN_10[:6])
    assert anh
    p = _popen(san, "xuat", "--vao", str(san["vao"]), "--ra", str(san["ra"]), "--preset",
               BO_PRESET[0], "--canh-dai", str(KHO_DO), "--nhanh")
    try:
        han = time.time() + 180
        while _dong_xong(san["cfg"]) < 1:
            assert p.poll() is None, "lệnh xong trước khi kịp bấm ⌃C"
            assert time.time() < han
            time.sleep(0.05)
        os.kill(p.pid, signal.SIGINT)
        ma = p.wait(timeout=120)
    finally:
        if p.poll() is None:
            p.kill()
            p.wait()
    assert ma == 130, p.stderr.read() if p.stderr else ""
    assert not list((san["cfg"] / "xuat").glob("lo-*")), "Dừng mà sổ còn ⇒ app sẽ hỏi oan"
    so = [f for f in san["ra"].iterdir()]
    assert 1 <= len(so) < 6 and all(f.stat().st_size > 0 for f in so)


# ───────────────────────────────────────────────────────────── K9 — hỏng sớm

def test_k9_hong_som(san):
    _anh_gia(san["vao"] / "a.jpg", 1)
    r = _lenh(san, "xuat", "--vao", str(san["vao"]), "--ra", str(san["ra"]), "--preset", "khong-co")
    assert r.returncode == 2 and "color/soat-mau-kiem-tra" in r.stderr, r.stderr
    r = _lenh(san, "xuat", "--vao", str(san["vao"]), "--ra", str(san["ra"]), "--chat-luong", "0")
    assert r.returncode == 2
    assert not san["ra"].exists()
    # Tên hiển thị cũng tìm được (không dấu hoa thường khác nhau vẫn khớp casefold).
    r = _lenh(san, "cong-thuc", "--preset", "khung doc 4-5 nghieng")
    assert r.returncode == 0 and json.loads(r.stdout)["crop"]["aspect"] == "4:5", r.stderr


# ───────────────────────────────────────────── K10 — câu lệnh Config Hub dựng chạy được thật

def test_k10_lenh_hub_dung_chay_duoc(san, monkeypatch):
    """
    `GET /lo-khong-app` trả python + lệnh cho Hub dựng câu lệnh. Python ấy phải là MỒI `.venv` (đặt
    PYTHONPATH tới site-packages): `sys.executable` của engine là Python framework TRẦN — lệnh chạy
    bằng nó thiếu cv2. Phép chạy ĐÚNG câu lệnh Boss dán (python + lệnh + xuat) trên một ảnh.
    """
    import service
    from http.server import ThreadingHTTPServer
    # Engine trong tiến trình phép thử: config + nhật ký của PHÉP THỬ, không phải của Boss.
    monkeypatch.setattr(service, "_CONFIG_ROOT", san["cfg"])
    monkeypatch.setenv("RETOUCH_LOG_DIR", str(san["tmp"] / "logs"))
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    th = threading.Thread(target=httpd.serve_forever, daemon=True)
    th.start()
    try:
        may = sky_lo.MayNoi.__new__(sky_lo.MayNoi)
        may.cong = httpd.server_address[1]
        ma, tt = may.goi("GET", "/lo-khong-app")
        ma_h, h = may.goi("GET", "/health")
    finally:
        httpd.shutdown()
        httpd.server_close()
    assert ma == 200 and tt["coLenh"] and Path(tt["lenh"]).resolve() == (ENGINE / "tools" / "sky_lo.py").resolve()
    assert ma_h == 200 and "loKhongApp" in h["features"]
    _anh_gia(san["vao"] / "mot.jpg", 3)
    env = {k: v for k, v in _env(san).items() if k != "PYTHONPATH"}
    r = subprocess.run([tt["python"], tt["lenh"], "--thu-muc-cau-hinh", str(san["cfg"]), "xuat",
                        "--vao", str(san["vao"]), "--ra", str(san["ra"]), "--preset", BO_PRESET[0]],
                       capture_output=True, text=True, timeout=300, env=env)
    assert r.returncode == 0, f"python {tt['python']}: " + r.stdout + r.stderr
    assert (san["ra"] / "mot_retouched.jpg").stat().st_size > 0


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q", "-p", "no:cacheprovider"]))
