#!/usr/bin/env python3
"""
HM-AI-17 + HM-KT-22 — BÀN CHẤM MÙ A/B (`engine/bench/cham_mu.py` + `cham_mu_trang.html`).

    engine/.venv/bin/python -m pytest engine/tests/test_cham_mu.py -q
    npm run check:bench:chammu                                 (từ app/)

Bàn chấm là một DỤNG CỤ ĐO: nó sai thì mọi quyết định «bản mới đẹp hơn» dựa trên nó sai theo. Gate
này canh đúng những chỗ một bàn chấm mù hỏng một cách IM LẶNG:

  1. TRỘN TÁI LẬP THEO SEED, CÂN ĐÚNG MỘT NỬA — cùng seed ⇒ cùng khoá từng byte; mọi n ≤ 30 và 200 seed
     ⇒ |trái − phải| ≤ 1. Đối chứng dương trong ca: tung đồng xu độc lập (cách «tự nhiên» mà không cân)
     lệch > 1 ở phần lớn seed — phép đếm bắt được thiếu cân.
  2. HARD CHECK ĐỎ KHI NGOÀI MẶT NẠ BỊ ĐỔI — đổi 1 điểm ảnh 1 mức ngoài mặt nạ ⇒ đỏ, giá trị 1; đổi trong
     mặt nạ ⇒ xanh. Đảo kênh BGR↔RGB và lệch một kênh 2 px ⇒ đỏ; ảnh đen trắng (HM-RT-05) ⇒ KHÔNG bắt oan.
  3. ĐỐI CHỨNG ÂM — cặp giống hệt + người chấm thiên vị vị trí (luôn chọn «trái») ⇒ sau mở khoá hai
     ứng viên thắng ≈ ngang (|thắng − thua| ≤ 1): trộn vị trí chuyển thiên vị thành chia đều. Người
     chấm luôn «hoà» ⇒ 100 % hoà.
  4. ĐỐI CHỨNG DƯƠNG — ứng viên mờ cố ý + người chấm máy chỉ NHÌN NHỮNG GÌ TRANG CÓ (dữ liệu mù trong
     `index.html` + file `m/`) và chọn bên nét hơn ⇒ ứng viên lỗi thua ≥ 90 %. PHÁ CỐ Ý: đảo trái/phải
     trong `khoa.json` ⇒ ứng viên lỗi «thắng» — tức ngưỡng ≥ 90 % bắt được một bước mở khoá hỏng.
  5. KHÔNG LỘ MÙ — `index.html` không chứa id ứng viên hay tên file gốc; máy phục vụ trả 404 cho
     `khoa.json`/`phien.json`/`phieu.jsonl` và mọi đường lạ.
  6. MÁY PHỤC VỤ — Range (tua tiếng), từ chối phiếu sai, ghi JSONL, `/xong` tổng hợp rồi TỰ TẮT
     (luồng chết trong ≤ 5 s — không để tiến trình rò).
  7. KIỂM TRƯỚC FAIL-CLOSED — thiếu file / sai SHA / id trùng / trần > 30 / khoá tham số gõ nhầm / recipe
     lạ ⇒ `LoiKeHoach` TRƯỚC khi ma trận chạy (ma trận bị thay bằng hàm nổ nếu bị gọi).
  8. TRẦN 30 CẶP/PHIÊN gồm cả đối chứng; số liệu Wilson / phép dấu; phiếu cuối thắng; phiếu hỏng bị đếm.
  9. TIẾNG — hard check độ dài/tần số mẫu/cắt đỉnh; khớp âm lượng hạ đúng bên to (−6 dB).
 10. THƯ MỤC CẤM — `docs/` và `bench/corpus/baseline/` (không bao giờ tự accept baseline).
 11. TRANG THẬT CHẠY — jsdom nạp `index.html` do phiên sinh, bấm phím ←/→/↓ như Boss, phiếu đi qua
     máy phục vụ thật vào `phieu.jsonl`, `/xong` trả kết quả mở khoá. Không có node/jsdom là ĐỎ rõ lời.
 12. RETOUCH THẬT (khi có corpus FFHQ): hai ứng viên, hai tiến trình engine riêng — identity 0/255,
     mống mắt đứng yên, không lệch kênh; bảng hiệu năng tách riêng giây và RAM.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import threading
import urllib.error
import urllib.request
from pathlib import Path

import cv2
import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE / "bench"))
sys.path.insert(0, str(ENGINE))

import cham_mu as CM  # noqa: E402

APP = ENGINE.parent / "app"
FFHQ = ENGINE / "bench" / "corpus" / "images" / "ffhq"


# ── dụng cụ ─────────────────────────────────────────────────────────────────────────────────────

def _anh(seed: int, w: int = 320, h: int = 240) -> np.ndarray:
    """Ảnh tổng hợp có màu + vân + cạnh (đủ để đo độ nét và tương quan kênh)."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    b = 60 + 120 * (x / w)
    g = 40 + 160 * (y / h)
    r = 128 + 90 * np.sin(x / 17.0 + seed) * np.cos(y / 23.0)
    img = np.dstack([b, g, r]) + rng.normal(0, 18, (h, w, 3))
    cv2.rectangle(img, (w // 5, h // 5), (w // 2, h // 2), (20, 230, 90), 3)
    cv2.circle(img, (2 * w // 3, h // 2), h // 5, (240, 30, 200), -1)
    return np.clip(img, 0, 255).astype(np.uint8)


def _ghi(p: Path, img: np.ndarray) -> str:
    p.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(p), img)
    return str(p)


def _ke_hoach(thu: Path, ten: str, cap: dict, **them) -> Path:
    kh = {"ten": ten, "loai": "anh", "chay": "tep",
          "tieu_chi": [{"id": "net", "nhan": "Nét hơn"}], **them}
    kh.update(cap)
    p = thu / f"{ten}.json"
    p.write_text(json.dumps(kh, ensure_ascii=False), encoding="utf-8")
    return p


def _hai_ban(thu: Path, n: int, bien=None, ids=("cu", "moi")) -> dict:
    """n kịch bản; ứng viên thứ hai = `bien(ảnh)` (mặc định: giống hệt)."""
    kb = []
    for i in range(n):
        a = _anh(i)
        kb.append({"id": f"ca{i:02d}", "tep": {
            ids[0]: _ghi(thu / "ra" / f"{i}_a.png", a),
            ids[1]: _ghi(thu / "ra" / f"{i}_b.png", bien(a) if bien else a)}})
    return {"ung_vien": [{"id": ids[0]}, {"id": ids[1]}], "goc_so_sanh": ids[0], "kich_ban": kb}


def _du_lieu_trang(thu_muc: Path) -> dict:
    s = (thu_muc / "index.html").read_text(encoding="utf-8")
    dau = s.index("const DU_LIEU = ") + len("const DU_LIEU = ")
    return json.loads(s[dau:s.index(";\n", dau)])


def _cham(thu_muc: Path, chon_fn) -> None:
    """Người chấm máy: chỉ đọc thứ TRANG có (dữ liệu mù + file m/), ghi phieu.jsonl như máy phục vụ."""
    d = _du_lieu_trang(thu_muc)
    with open(thu_muc / "phieu.jsonl", "w", encoding="utf-8") as f:
        for c in d["cap"]:
            for t in d["phien"]["tieu_chi"]:
                f.write(json.dumps({"phien": d["phien"]["id"], "cap": c["id"], "ca": c["ca"], "tieu_chi": t["id"],
                                    "chon": chon_fn(thu_muc, c), "lan": 1, "seed": d["phien"]["seed"]}) + "\n")


def _do_net(p: Path) -> float:
    g = cv2.imread(str(p), cv2.IMREAD_GRAYSCALE).astype(np.float32)
    return float(cv2.Laplacian(g, cv2.CV_32F).var())


def _chon_net_hon(thu_muc: Path, c: dict) -> str:
    a, b = _do_net(thu_muc / c["trai"]), _do_net(thu_muc / c["phai"])
    if abs(a - b) <= 1e-6 * max(a, b, 1.0):
        return "hoa"
    return "trai" if a > b else "phai"


def _mo_bai(d: dict, tc: str = "net") -> dict:
    return next(iter(d["doi"][tc].values()))


# ── 1 · trộn tái lập, cân nửa ───────────────────────────────────────────────────────────────────

def test_1_tron_tai_lap_va_can_nua():
    ca = [f"ca{i:02d}" for i in range(20)]
    dat = {c: {"cu": True, "moi": True} for c in ca}
    a = CM.xep_cap(ca, ["cu", "moi"], "cu", dat, 7)
    b = CM.xep_cap(ca, ["cu", "moi"], "cu", dat, 7)
    c = CM.xep_cap(ca, ["cu", "moi"], "cu", dat, 8)
    assert json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True), "cùng seed mà khác khoá"
    ben = lambda x: [(y["ca"], y["trai"]) for y in sorted(x["cap"], key=lambda y: (y["ca"], y["loai"]))]
    assert ben(a) != ben(c), "đổi seed mà vị trí y hệt — seed không vào phép trộn"
    lech_xu = 0
    for n in range(1, 31):
        for s in range(200):
            ids = [f"k{i}" for i in range(n)]
            x = CM.xep_cap(ids, ["cu", "moi"], "cu", {k: {"cu": True, "moi": True} for k in ids}, s,
                           doi_chung=False)
            trai = sum(1 for y in x["cap"] if y["trai"] == "cu")
            assert abs(trai - (n - trai)) <= 1, f"n={n} seed={s}: gốc bên trái {trai}/{n}"
            # ĐỐI CHỨNG DƯƠNG: đồng xu độc lập theo băm — cách làm «tự nhiên» nếu không cân.
            xu = sum(1 for y in x["cap"] if int(CM._bam(s, "xu", y["ca"], dai=4), 16) % 2 == 0)
            lech_xu += abs(xu - (n - xu)) > 1
    assert lech_xu > 3000, f"đối chứng: đồng xu độc lập chỉ lệch {lech_xu}/6000 lần — phép đếm không nhạy"
    # Ba ứng viên: MỖI đối đầu với gốc tự cân nửa (không chỉ tổng).
    ids = [f"k{i}" for i in range(9)]
    x = CM.xep_cap(ids, ["cu", "m1", "m2"], "cu", {k: {"cu": True, "m1": True, "m2": True} for k in ids}, 3)
    for b in ("m1", "m2"):
        trai = sum(1 for y in x["cap"] if y["b"] == b and y["trai"] == "cu")
        assert trai in (4, 5), f"«{b}»: gốc bên trái {trai}/9"


# ── 2 · hard check ──────────────────────────────────────────────────────────────────────────────

def test_2_hard_check_ngoai_mat_na_va_kenh():
    nguon = _anh(3)
    mat_na = np.zeros(nguon.shape[:2], np.uint8)
    mat_na[60:160, 80:240] = 255
    trong = nguon.copy()
    trong[80:140, 100:200] = 7                                   # đổi TRONG mặt nạ: hợp lệ
    kq = CM.kiem_cung_anh(trong, nguon=nguon, mat_na=mat_na, kho_mong=nguon.shape[:2])
    assert CM.dat_het(kq), kq
    ngoai = trong.copy()
    ngoai[5, 5, 1] = np.uint8(int(ngoai[5, 5, 1]) ^ 1)           # 1 điểm, 1 mức, NGOÀI mặt nạ
    kq = CM.kiem_cung_anh(ngoai, nguon=nguon, mat_na=mat_na)
    assert kq["ngoai_mat_na"]["dat"] is False and kq["ngoai_mat_na"]["gia_tri"] == 1, kq["ngoai_mat_na"]
    kq = CM.kiem_cung_anh(trong[:, :-2], nguon=nguon, mat_na=mat_na, kho_mong=nguon.shape[:2])
    assert kq["dung_kho"]["dat"] is False and kq["ngoai_mat_na"]["dat"] is False
    nan = nguon.astype(np.float32) / 255
    nan[3, 3, 0] = np.nan
    assert CM.kiem_cung_anh(nan)["huu_han"]["dat"] is False

    assert CM.kiem_kenh(nguon, nguon)["dat"] is True
    dao = CM.kiem_kenh(nguon[..., ::-1].copy(), nguon)
    assert dao["dat"] is False and dao["gia_tri"]["dao"] == [2, 1, 0], dao
    lech = nguon.copy()
    lech[..., 2] = np.roll(nguon[..., 2], 2, axis=1)
    kq = CM.kiem_kenh(lech, nguon)
    assert kq["dat"] is False and kq["gia_tri"]["venh_px"] > 1.5, kq
    xam = cv2.cvtColor(cv2.cvtColor(nguon, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR)
    assert CM.kiem_kenh(xam, nguon)["dat"] is True, "ảnh đen trắng bị bắt oan là đảo kênh"
    am = cv2.convertScaleAbs(nguon, alpha=1.15, beta=12)     # chỉnh màu toàn ảnh: hợp lệ
    assert CM.kiem_kenh(am, nguon)["dat"] is True


# ── 3 · đối chứng âm ───────────────────────────────────────────────────────────────────────────

def test_3_doi_chung_am_giong_het_chia_deu(tmp_path):
    kh = _ke_hoach(tmp_path, "giong", _hai_ban(tmp_path, 21))
    p = CM.dung_phien(kh, seed=11, ra=tmp_path / "phien", kho=0)
    _cham(p, lambda *_: "trai")                                  # thiên vị vị trí tuyệt đối
    d = _mo_bai(CM.tong_hop(p))
    assert d["hoa"] == 0 and abs(d["thang"] - d["thua"]) <= 1, d
    assert d["p_dau"] is not None and d["p_dau"] > 0.5, d
    kq = CM.tong_hop(p)
    assert kq["thien_vi_vi_tri"]["trai"] == 21 and kq["thien_vi_vi_tri"]["p_dau"] < 0.001
    gh = [x for x in kq["doi_chung"] if x["loai"] == "giong_het"]
    assert gh and gh[0]["dat"] is False, "chọn một bên ở cặp giống hệt phải bị báo"
    _cham(p, lambda *_: "hoa")
    d = _mo_bai(CM.tong_hop(p))
    assert (d["thang"], d["thua"], d["hoa"]) == (0, 0, 21), d


# ── 4 · đối chứng dương + phá cố ý ─────────────────────────────────────────────────────────────

def test_4_doi_chung_duong_ben_loi_thua_va_pha_khoa(tmp_path):
    mo = lambda a: cv2.GaussianBlur(a, (0, 0), 2.0)
    kh = _ke_hoach(tmp_path, "mo", _hai_ban(tmp_path, 24, mo, ids=("sac", "mo")))
    p = CM.dung_phien(kh, seed=5, ra=tmp_path / "phien", kho=0)
    _cham(p, _chon_net_hon)
    kq = CM.tong_hop(p)
    d = _mo_bai(kq)
    assert d["ung_vien"] == "mo" and d["thua"] / max(1, d["thang"] + d["thua"] + d["hoa"]) >= 0.9, d
    assert "«sac» hơn" in d["ket_luan"], d["ket_luan"]
    dc = {x["loai"]: x for x in kq["doi_chung"]}
    assert dc["giong_het"]["dat"] is True and dc["hong"]["dat"] is True, dc

    # PHÁ CỐ Ý bước mở khoá: đảo trái/phải trong khoá ⇒ ứng viên lỗi «thắng» ⇒ ngưỡng ≥ 90 % sẽ đỏ.
    khoa = json.loads((p / "khoa.json").read_text(encoding="utf-8"))
    for c in khoa["cap"].values():
        c["trai"], c["phai"] = c["phai"], c["trai"]
    (p / "khoa.json").write_text(json.dumps(khoa), encoding="utf-8")
    d = _mo_bai(CM.tong_hop(p, ghi=False))
    assert d["thang"] / max(1, d["thang"] + d["thua"]) >= 0.9, f"phá khoá mà bảng không lật: {d}"


# ── 5 · không lộ mù + 6 · máy phục vụ ──────────────────────────────────────────────────────────

def _get(url: str, headers=None):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers or {}), timeout=5) as r:
            return r.status, r.read(), dict(r.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read(), dict(e.headers)


def _post(url: str, d) -> tuple[int, dict]:
    rq = urllib.request.Request(url, data=json.dumps(d).encode(), method="POST",
                                headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(rq, timeout=10) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def test_5_6_khong_lo_mu_va_may_phuc_vu(tmp_path):
    ids = ("ung-vien-CU-bi-mat", "ung-vien-MOI-bi-mat")
    cap = _hai_ban(tmp_path, 4, lambda a: cv2.GaussianBlur(a, (0, 0), 1.2), ids=ids)
    cap["ung_vien"][1]["nhan"] = "NHÃN-ỨNG-VIÊN-bí-mật"
    kh = _ke_hoach(tmp_path, "lo", cap, mo_ta="MÔ-TẢ-người-lập-bí-mật", loi_dan="Lời dặn cho người chấm")
    p = CM.dung_phien(kh, seed=3, ra=tmp_path / "phien")
    html = (p / "index.html").read_text(encoding="utf-8")
    assert "Lời dặn cho người chấm" in html
    for bi_mat in (*ids, "_a.png", "_b.png", str(tmp_path), "MÔ-TẢ-người-lập-bí-mật", "NHÃN-ỨNG-VIÊN-bí-mật"):
        assert bi_mat not in html, f"trang lộ «{bi_mat}»"
    assert all(CM.MAU_MEDIA.match(f.name) for f in (p / "m").iterdir())

    may, luong = CM.tao_may(p, cong=0)
    goc = f"http://127.0.0.1:{may.server_address[1]}/"
    try:
        assert _get(goc)[0] == 200
        for lo in ("khoa.json", "phien.json", "phieu.jsonl", "m/../khoa.json", "m/%2e%2e/khoa.json",
                   "_tam", ".gitignore"):
            assert _get(goc + lo)[0] == 404, f"máy trả «{lo}»"
        d = _du_lieu_trang(p)
        media = d["cap"][0]["trai"]
        ma, than, dau = _get(goc + media, {"Range": "bytes=10-19"})
        assert ma == 206 and len(than) == 10 and dau["Content-Range"].startswith("bytes 10-19/")
        ma, _ = _post(goc + "phieu", {"phien": d["phien"]["id"], "cap": "c99", "tieu_chi": "net", "chon": "trai"})
        assert ma == 400
        ma, _ = _post(goc + "phieu", {"phien": "khac", "cap": "c01", "tieu_chi": "net", "chon": "trai"})
        assert ma == 400
        for c in d["cap"]:
            assert _post(goc + "phieu", {"phien": d["phien"]["id"], "cap": c["id"], "tieu_chi": "net",
                                          "chon": "phai", "lan": 1, "khac": "bo"})[0] == 200
        ds = json.loads(_get(goc + "phieu")[1])
        assert len(ds) == len(d["cap"]) and all("khac" not in x for x in ds)
        ma, kq = _post(goc + "xong", {})
        assert ma == 200 and Path(kq["bao_cao"]).is_file() and kq["tom_tat"]["doi"]
    finally:
        luong.join(5)
        if luong.is_alive():
            may.shutdown()
    assert not luong.is_alive(), "/xong mà máy phục vụ chưa tắt"
    assert not [t for t in threading.enumerate() if t.name == "cham-mu-may"]
    md = (p / "bao-cao.md").read_text(encoding="utf-8")
    assert "Hiệu năng — bảng riêng" in md and "N14" in md


# ── 7 · kiểm trước fail-closed ─────────────────────────────────────────────────────────────────

def test_7_kiem_truoc_fail_closed(tmp_path, monkeypatch):
    def cam(*a, **k):
        raise AssertionError("ma trận chạy dù kiểm trước phải dừng")
    monkeypatch.setattr(CM, "chay_ma_tran", cam)
    cap = _hai_ban(tmp_path, 2)
    cap["kich_ban"][1]["tep"]["moi"] = str(tmp_path / "khong-co.png")
    with pytest.raises(CM.LoiKeHoach, match="thiếu file"):
        CM.dung_phien(_ke_hoach(tmp_path, "thieu", cap), ra=tmp_path / "p1")
    cap = _hai_ban(tmp_path, 2)
    with pytest.raises(CM.LoiKeHoach, match="SAI SHA"):
        CM.dung_phien(_ke_hoach(tmp_path, "sha", cap, sha256={cap["kich_ban"][0]["tep"]["cu"]: "0" * 64}),
                      ra=tmp_path / "p2")
    for sai, mau in ((dict(ung_vien=[{"id": "a"}, {"id": "a"}]), "trùng"),
                     (dict(ung_vien=[{"id": ""}, {"id": "b"}]), "thiếu id"),
                     (dict(toi_da_cap=31), "toi_da_cap"),
                     (dict(tieu_chi=[]), "tieu_chi")):
        with pytest.raises(CM.LoiKeHoach, match=mau):
            CM.doc_ke_hoach(_ke_hoach(tmp_path, "sai", {**_hai_ban(tmp_path, 1), **sai}))
    # Retouch: khoá tham số gõ nhầm + recipe lạ — đi qua TIẾN TRÌNH CON thật (chỉ nạp params, nhẹ).
    anh = _ghi(tmp_path / "n.png", _anh(1))
    kh = _ke_hoach(tmp_path, "rt", {"chay": "retouch", "kich_ban": [{"id": "x", "nguon": anh}],
                                    "ung_vien": [{"id": "a", "recipe": 99},
                                                 {"id": "b", "tham_so": {"skin": {"freq_sepp": 1}}}]})
    with pytest.raises(CM.LoiKeHoach) as e:
        CM.dung_phien(kh, ra=tmp_path / "p3")
    assert "recipe 99" in str(e.value) and "skin.freq_sepp" in str(e.value), str(e.value)
    assert not (tmp_path / "p3").exists(), "kiểm trước hỏng mà vẫn tạo thư mục phiên"


# ── 8 · trần 30 + số liệu ──────────────────────────────────────────────────────────────────────

def test_8_tran_va_so_lieu(tmp_path):
    ca = [f"k{i}" for i in range(40)]
    x = CM.xep_cap(ca, ["cu", "moi"], "cu", {c: {"cu": True, "moi": True} for c in ca}, 1)
    assert len(x["cap"]) == CM.TOI_DA_CAP and len(x["bo_bot"]) == 40 - (CM.TOI_DA_CAP - CM.SO_DOI_CHUNG)
    assert sorted(c["loai"] for c in x["cap"]).count("thuong") == CM.TOI_DA_CAP - CM.SO_DOI_CHUNG
    dat = {c: {"cu": True, "moi": c != "k3"} for c in ca[:5]}
    x = CM.xep_cap(ca[:5], ["cu", "moi"], "cu", dat, 1)
    assert x["loai_bo"] == [{"ca": "k3", "a": "cu", "b": "moi"}]
    assert CM.wilson95(8, 10) == (0.4902, 0.9433)
    assert CM.p_dau(9, 1) == pytest.approx(0.021484, abs=1e-6)
    assert CM.p_dau(5, 5) == 1.0 and CM.p_dau(0, 0) is None

    kh = _ke_hoach(tmp_path, "sua", _hai_ban(tmp_path, 3, lambda a: cv2.GaussianBlur(a, (0, 0), 2)))
    p = CM.dung_phien(kh, seed=2, ra=tmp_path / "phien", kho=0, doi_chung=False)
    d = _du_lieu_trang(p)
    khoa = json.loads((p / "khoa.json").read_text())
    c0 = d["cap"][0]["id"]
    ben_moi = "trai" if khoa["cap"][c0]["trai"] == "moi" else "phai"
    ben_cu = "phai" if ben_moi == "trai" else "trai"
    dong = [{"phien": d["phien"]["id"], "cap": c0, "tieu_chi": "net", "chon": ben_moi, "lan": 1},
            {"phien": d["phien"]["id"], "cap": c0, "tieu_chi": "net", "chon": ben_cu, "lan": 2},   # sửa lại
            {"phien": d["phien"]["id"], "cap": c0, "tieu_chi": "net", "chon": "giua"},              # hỏng
            {"phien": "khac", "cap": c0, "tieu_chi": "net", "chon": "hoa"}]                         # hỏng
    (p / "phieu.jsonl").write_text("\n".join(json.dumps(x) for x in dong) + "\nkhông phải json\n")
    kq = CM.tong_hop(p)
    dd = _mo_bai(kq)
    assert (dd["thang"], dd["thua"], dd["chua_cham"]) == (0, 1, 2), dd
    assert kq["phieu_hong"] == 2 and kq["so_phieu"] == 4


# ── 9 · tiếng ──────────────────────────────────────────────────────────────────────────────────

def test_9_tieng_hard_check_va_khop_am_luong(tmp_path):
    from scipy.io import wavfile

    sr = 16000
    t = np.arange(sr * 2) / sr
    rng = np.random.default_rng(0)
    goc = (0.2 * np.sin(2 * np.pi * 220 * t) + 0.02 * rng.standard_normal(t.size)).astype(np.float32)

    def w(ten, x):
        q = tmp_path / "wav" / ten
        q.parent.mkdir(exist_ok=True)
        wavfile.write(str(q), sr, x.astype(np.float32))
        return str(q)
    kb = [{"id": "to", "nguon": w("g.wav", goc), "tep": {"cu": w("a.wav", goc), "moi": w("b.wav", goc * 2.0)}},
          {"id": "cut", "nguon": w("g2.wav", goc), "tep": {"cu": w("a2.wav", goc), "moi": w("b2.wav", goc[:-800])}},
          {"id": "cat", "nguon": w("g3.wav", goc), "tep": {"cu": w("a3.wav", goc),
                                                           "moi": w("b3.wav", np.clip(goc * 8, -1, 1))}}]
    kh = _ke_hoach(tmp_path, "tieng", {"loai": "tieng", "ung_vien": [{"id": "cu"}, {"id": "moi"}], "kich_ban": kb})
    p = CM.dung_phien(kh, seed=4, ra=tmp_path / "phien")
    ph = json.loads((p / "phien.json").read_text())
    hc = ph["hard_check"]
    assert CM.dat_het(hc["to"]["moi"]) and hc["to"]["moi"]["chenh_db"]["gia_tri"] == pytest.approx(6.02, abs=0.05)
    assert hc["cut"]["moi"]["dung_kho"]["dat"] is False
    assert hc["cat"]["moi"]["khong_cat"]["dat"] is False
    assert {x["ca"] for x in ph["loai_bo_vi_hard_check"]} == {"cut", "cat"}
    khoa = json.loads((p / "khoa.json").read_text())
    that = [cid for cid, c in khoa["cap"].items() if c["loai"] == "thuong"]
    assert len(that) == 1
    c = khoa["cap"][that[0]]
    ben_to = "trai" if c["trai"] == "moi" else "phai"
    assert khoa["am_luong_db"][that[0]][ben_to] == pytest.approx(-6.02, abs=0.05)
    d = _du_lieu_trang(p)
    tep = next(x for x in d["cap"] if x["id"] == that[0])
    ra_sr, x1 = wavfile.read(str(p / tep["trai"]))
    _, x2 = wavfile.read(str(p / tep["phai"]))
    assert ra_sr == sr and x1.dtype == np.int16
    rms = lambda x: float(np.sqrt(np.mean(x.astype(np.float64) ** 2)))
    assert abs(20 * np.log10(rms(x1) / rms(x2))) < 0.1, "khớp âm lượng không cân hai bên"


# ── 10 · thư mục cấm ───────────────────────────────────────────────────────────────────────────

def test_10_thu_muc_cam():
    for cam in (CM.REPO / "docs" / "x", CM.BENCH / "corpus" / "baseline" / "y"):
        with pytest.raises(CM.LoiKeHoach, match="N14"):
            CM.kiem_thu_muc_ra(cam)
    CM.kiem_thu_muc_ra(CM.REPO / "scratchpad-wf" / "x")


# ── 10b · mặt nạ: hard check trong phiên + viền trên trang ─────────────────────────────────────

def test_10b_mat_na_trong_phien_va_vien(tmp_path):
    kb = []
    for i in range(3):
        nguon = _anh(20 + i)
        mn = np.zeros(nguon.shape[:2], np.uint8)
        mn[50:170, 60:220] = 255
        dung = nguon.copy()
        dung[mn > 0] = cv2.GaussianBlur(nguon, (0, 0), 3)[mn > 0]        # chỉ đổi TRONG mặt nạ
        tran = dung.copy()
        tran[10:14, 10:14] = 0                                            # tràn ra ngoài mặt nạ
        kb.append({"id": f"ca{i}", "nguon": _ghi(tmp_path / f"n{i}.png", nguon),
                   "mat_na": _ghi(tmp_path / f"m{i}.png", mn),
                   "tep": {"cu": _ghi(tmp_path / f"a{i}.png", dung), "moi": _ghi(tmp_path / f"b{i}.png",
                                                                               tran if i == 0 else dung)}})
    kh = _ke_hoach(tmp_path, "matna", {"ung_vien": [{"id": "cu"}, {"id": "moi"}], "kich_ban": kb})
    p = CM.dung_phien(kh, seed=6, ra=tmp_path / "phien", kho=0)
    ph = json.loads((p / "phien.json").read_text())
    assert ph["hard_check"]["ca0"]["moi"]["ngoai_mat_na"]["dat"] is False
    assert ph["hard_check"]["ca1"]["moi"]["ngoai_mat_na"]["dat"] is True
    assert [x["ca"] for x in ph["loai_bo_vi_hard_check"]] == ["ca0"]
    d = _du_lieu_trang(p)
    assert all(c.get("mat_na") for c in d["cap"])
    for c in d["cap"]:
        vien = cv2.imread(str(p / c["mat_na"]), cv2.IMREAD_UNCHANGED)
        anh = cv2.imread(str(p / c["trai"]))
        assert vien.shape[:2] == anh.shape[:2] and vien.shape[2] == 4
        phu = float((vien[..., 3] > 0).mean())
        assert 0.005 < phu < 0.10, f"viền phủ {phu:.3f} diện tích — phải là VIỀN, không phải vùng tô"
        assert vien[120, 140, 3] == 0, "giữa vùng sửa bị tô — che đúng chỗ cần soi"


# ── 11 · trang thật chạy trong jsdom ───────────────────────────────────────────────────────────

def test_11_trang_that_jsdom(tmp_path):
    node = shutil.which("node")
    assert node, "không có node — gate này cần node để chạy trang thật (không tự miễn)"
    assert (APP / "node_modules" / "jsdom").is_dir(), "không có app/node_modules/jsdom"
    kh = _ke_hoach(tmp_path, "jsdom", _hai_ban(tmp_path, 5, lambda a: cv2.GaussianBlur(a, (0, 0), 2)),
                   tieu_chi=[{"id": "net", "nhan": "Nét hơn"}, {"id": "mau", "nhan": "Màu đúng hơn"}])
    p = CM.dung_phien(kh, seed=9, ra=tmp_path / "phien", kho=0)
    may, luong = CM.tao_may(p, cong=0)
    try:
        r = subprocess.run([node, str(Path(__file__).with_name("cham_mu_trang_jsdom.mjs")),
                            f"http://127.0.0.1:{may.server_address[1]}/", str(APP)],
                           capture_output=True, text=True, timeout=60)
        assert r.returncode == 0, r.stdout + r.stderr
        bao = json.loads(r.stdout.strip().splitlines()[-1])
    finally:
        luong.join(5)
        if luong.is_alive():
            may.shutdown()
    assert not luong.is_alive()
    d = _du_lieu_trang(p)
    assert bao["so_phieu"] == 2 * len(d["cap"]), bao
    ds = CM.doc_phieu(p / "phieu.jsonl")
    # Kịch bản trong .mjs: cặp 1 «←» rồi «→» (hai tiêu chí), cặp 2 «↓ ↓», các cặp sau «← ←»; rồi quay lại
    # cặp 1 sửa tiêu chí đầu thành «→». Phiếu cuối thắng.
    cuoi = {}
    for x in ds:
        cuoi[(x["cap"], x["tieu_chi"])] = x
    c1, c2 = d["cap"][0]["id"], d["cap"][1]["id"]
    assert cuoi[(c1, "net")]["chon"] == "phai" and cuoi[(c1, "net")]["lan"] == 2
    assert cuoi[(c1, "mau")]["chon"] == "phai"
    assert cuoi[(c2, "net")]["chon"] == "hoa" and cuoi[(c2, "mau")]["chon"] == "hoa"
    assert all(isinstance(x.get("giay"), (int, float)) for x in ds)
    # Mỗi (cặp, tiêu chí, lần sửa) tới máy ĐÚNG MỘT lần: hai vòng xả chạy song song gửi trùng phiếu
    # đầu rồi `shift()` mất phiếu sau — đối chứng dương đo khi dựng: gỡ khoá `dangXa` ⇒ ca này đỏ.
    khoa_dong = [(x["cap"], x["tieu_chi"], x["lan"]) for x in ds]
    assert len(khoa_dong) == len(set(khoa_dong)), f"phiếu trùng: {len(khoa_dong)} dòng / {len(set(khoa_dong))}"
    assert len(ds) == 2 * len(d["cap"]) + 1, len(ds)
    assert (p / "bao-cao.md").is_file() and bao["mo_khoa"], bao


# ── 12 · Retouch thật ──────────────────────────────────────────────────────────────────────────

@pytest.mark.skipif(not (FFHQ / "00000.png").is_file(), reason="không có corpus FFHQ (bench/corpus/images)")
def test_12_retouch_that_hai_tien_trinh(tmp_path):
    kh = _ke_hoach(tmp_path, "rt", {
        "chay": "retouch", "kho": 512,
        "kich_ban": [{"id": "f0", "nguon": str(FFHQ / "00000.png")}, {"id": "f1", "nguon": str(FFHQ / "00293.png")}],
        "ung_vien": [{"id": "mem", "preset": "female", "recipe": 6},
                     {"id": "van", "preset": "female", "recipe": 6,
                      "tham_so": {"skin": {"skin_softening": 0, "high_frequency": 20}}}]})
    p = CM.dung_phien(kh, seed=1, ra=tmp_path / "phien", kho=512)
    ph = json.loads((p / "phien.json").read_text())
    for ca, uv in ph["hard_check"].items():
        for u, hc in uv.items():
            assert CM.dat_het(hc), (ca, u, hc)
            assert hc["identity"]["gia_tri"] == 0 and hc["mong_mat"]["dat"] is True, hc
    for u in ("mem", "van"):
        h = ph["hieu_nang"][u]
        assert h["giay_trung_vi"] and h["giay_trung_vi"] > 0 and h["ram_mb_dinh"] > 100, h
    assert ph["so_cap"] == 2 + CM.SO_DOI_CHUNG


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
