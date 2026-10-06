#!/usr/bin/env python3
"""
PHÉP THỬ HÀNH VI của sổ lô xuất bền (HM-KT-05 + HM-RT-16, 24/09) — ENGINE THẬT, PIPELINE THẬT.

    engine/.venv/bin/python engine/bench/do_lo_chay_tiep.py [--n 10] [--k 5] [--canh 2048|0] [--port 18409]

Gate `check:xuat:chaytiep` kiểm vòng đời sổ bằng `render_file` giả (nhanh, tất định). Bàn này đo
thứ gate không đo được: một engine THẬT (tiến trình `server.serve`, HTTP thật, pipeline thật trên
ảnh Demo) bị `kill -9` ĐÚNG lúc ảnh đang dở đã giữ chỗ tên cuối, rồi một engine MỚI mở lại, liệt
kê lô dở, chạy tiếp — và so với lượt chạy LIỀN MẠCH:

    ① encoder tất định + IDENTITY: lượt liền mạch CÓ sổ và KHÔNG sổ trùng sha256 từng file
    ② sau cú giết: trên đĩa có chỗ giữ 0 byte mang tên cuối (đúng cái bẫy cần chữa)
    ③ chạy tiếp: số ảnh làm lại = số ảnh chưa xong (0 ảnh xong bị làm lại), tên file + sha256
       TRÙNG lượt liền mạch, không 0 byte, không `.part`, không « (2)», file đã xong giữ mtime
    ④ ĐỐI CHỨNG DƯƠNG: `SKY_TAT_SO_LO=1` ⇒ cùng cú giết, engine mới KHÔNG liệt kê lô nào

Config root của engine là một thư mục tạm (không đụng `engine/config` của máy). Mọi tiến trình
engine con bị giết/tắt trong `finally` — không để tiến trình rò.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import signal
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

GOC = Path(__file__).resolve().parents[2]
ENGINE = GOC / "engine"
DEMO = GOC / "Demo" / "Ảnh Raw demo"
PY = ENGINE / ".venv" / "bin" / "python"

PRESET = {
    "color": {"temperature": 8.0, "exposure": 0.15, "contrast": 12.0,
              "highlights": -22.0, "shadows": 18.0, "vibrance": 14.0, "clarity": 8.0},
    "skin": {"freq_sep": 45.0, "texture": 15.0},
    "blemish": {"blemish_amount": 55.0},
}

_KHOI = """
import sys
from pathlib import Path
sys.path[:0] = [{e!r}, {s!r}]
import service
service._CONFIG_ROOT = Path({cfg!r})
service.serve("127.0.0.1", {port})
"""


class Engine:
    def __init__(self, cfg: Path, port: int, env: dict | None = None) -> None:
        self.url = f"http://127.0.0.1:{port}"
        ma = _KHOI.format(e=str(ENGINE), s=str(ENGINE / "server"), cfg=str(cfg), port=port)
        self.p = subprocess.Popen([str(PY), "-u", "-c", ma], cwd=ENGINE,
                                  env={**os.environ, **(env or {})},
                                  stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        dong = ""
        for _ in range(200):                      # vài dòng log boot có thể đứng trước READY
            dong = self.p.stdout.readline()
            if not dong or "RETOUCH_SERVICE_READY" in dong:
                break
        if "RETOUCH_SERVICE_READY" not in dong:
            self.tat()
            raise RuntimeError(f"engine không lên: {dong!r}")
        # Xả stdout ở luồng riêng: engine log ra stdout, ống đầy 64 KB là engine ĐỨNG ở `print`.
        threading.Thread(target=lambda: [None for _ in self.p.stdout], daemon=True).start()

    def goi(self, method: str, path: str, body: dict | None = None) -> tuple[int, dict]:
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.url + path, data=data, method=method,
                                     headers={"Content-Type": "application/json"} if data else {})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.status, json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b"{}")

    def cho_xong(self, jid: str, tran: float = 1800) -> dict:
        het = time.monotonic() + tran
        while time.monotonic() < het:
            _, j = self.goi("GET", f"/jobs/{jid}?full=1")
            if j.get("state") in ("done", "failed", "cancelled"):
                return j
            time.sleep(0.2)
        raise TimeoutError(jid)

    def giet(self) -> None:
        if self.p.poll() is None:
            os.kill(self.p.pid, signal.SIGKILL)
        self.p.wait(timeout=20)

    def tat(self) -> None:
        if self.p.poll() is None:
            self.p.terminate()
            try:
                self.p.wait(timeout=15)
            except subprocess.TimeoutExpired:
                self.giet()
        if self.p.stdout:
            self.p.stdout.close()


def sha(d: Path) -> dict[str, str]:
    return {str(p.relative_to(d)): hashlib.sha256(p.read_bytes()).hexdigest()[:16]
            for p in sorted(d.rglob("*")) if p.is_file()}


def body(photos: list[str], out: Path, canh: int, so_lo: bool = True) -> dict:
    return {"apiVersion": "1", "photos": [{"path": p, "params": PRESET} for p in photos],
            "settings": {"outputDir": str(out), "format": "jpg", "quality": 92, "suffix": "_ct",
                         # `--canh 0` = khổ gốc (đường đầy đủ, không «Nhanh») — cỡ đo của đặc tả.
                         **({"maxLongEdge": canh, "fastResize": True} if canh else {}),
                         **({"soLo": True} if so_lo else {})}}


def giet_giua_lo(eng: Engine, cfg: Path, b: dict, k: int) -> dict:
    """Gửi lô, giết -9 đúng lúc ảnh thứ `k` (0-based) đã GIỮ CHỖ tên cuối mà chưa có ruột."""
    _, j = eng.goi("POST", "/jobs", b)
    nk = cfg / "xuat" / f"lo-{j['id']}.nhatky"
    het = time.monotonic() + 1800
    while time.monotonic() < het:
        try:
            dong = [json.loads(x) for x in nk.read_text().splitlines() if x.strip()]
        except (OSError, ValueError):
            dong = []
        giu = {d["i"] for d in dong if "giu" in d}
        xong = {d["i"] for d in dong if "xong" in d}
        if k in giu and k not in xong:
            eng.giet()
            return {"id": j["id"], "xongLucGiet": len(xong)}
        if not nk.exists() and b["settings"].get("soLo") is False:
            break
        time.sleep(0.002)
    raise RuntimeError("không bắt được khe chỗ giữ của ảnh cần giết")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=10)
    ap.add_argument("--k", type=int, default=5, help="giết khi ảnh thứ k (0-based) đang giữ chỗ")
    ap.add_argument("--canh", type=int, default=2048)
    ap.add_argument("--port", type=int, default=18409)
    a = ap.parse_args()
    anh = sorted(str(p) for p in DEMO.glob("demo_train_*") if p.suffix.lower() in (".jpg", ".jpeg"))[:a.n]
    assert len(anh) == a.n, f"Demo chỉ có {len(anh)} ảnh"
    tam = Path(tempfile.mkdtemp(prefix="do-lo-chay-tiep-"))
    cfg = tam / "cfg"
    cfg.mkdir()
    ra: dict = {"n": a.n, "k": a.k, "canh": a.canh, "may": os.uname().machine,
                "tai": os.getloadavg()}
    eng: Engine | None = None
    try:
        eng = Engine(cfg, a.port)
        # ① hai lượt liền mạch
        t = []
        # Lượt 2 KHÔNG xin sổ ⇒ `tatDinh` vừa là «encoder tất định» vừa là IDENTITY: có sổ hay
        # không, từng byte file ra phải như nhau (sổ không được chạm pixel lẫn tên).
        for ten, so_lo in (("lien-mach-1", True), ("lien-mach-2", False)):
            t0 = time.monotonic()
            _, j = eng.goi("POST", "/jobs", body(anh, tam / ten, a.canh, so_lo=so_lo))
            jj = eng.cho_xong(j["id"])
            t.append(round(time.monotonic() - t0, 1))
            assert jj["state"] == "done" and jj["done"] == a.n, jj
        moc = sha(tam / "lien-mach-1")
        ra["tatDinh"] = moc == sha(tam / "lien-mach-2")
        ra["giayLienMach"] = t
        ra["soFileMoc"] = len(moc)
        # ② giết giữa lô
        cat = tam / "cat"
        g = giet_giua_lo(eng, cfg, body(anh, cat, a.canh), a.k)
        eng = None
        ra["xongLucGiet"] = g["xongLucGiet"]
        ra["sauGiet"] = {"file0Byte": sorted(p.name for p in cat.iterdir() if p.stat().st_size == 0),
                         "filePart": sorted(p.name for p in cat.glob("*.part")),
                         "fileTron": sum(1 for p in cat.iterdir() if p.stat().st_size > 0
                                         and not p.name.endswith(".part"))}
        mtime = {p.name: p.stat().st_mtime_ns for p in cat.iterdir()
                 if p.stat().st_size > 0 and not p.name.endswith(".part")}
        # ③ engine mới — liệt kê, chạy tiếp
        eng = Engine(cfg, a.port)
        _, ds = eng.goi("GET", "/jobs/do-dang")
        ra["loDo"] = [{k: v for k, v in x.items() if k in ("tong", "xong", "conLai", "soThieuNguon")}
                      for x in ds["lo"]]
        t0 = time.monotonic()
        _, j2 = eng.goi("POST", f"/jobs/do-dang/{ds['lo'][0]['id']}/chay-tiep")
        jj = eng.cho_xong(j2["id"])
        ra["chayTiep"] = {"giay": round(time.monotonic() - t0, 1), "anhLamLai": jj["done"],
                          "daXongTruoc": j2["daXongTruoc"], "donDep": j2["donDep"],
                          "state": jj["state"]}
        sau = sha(cat)
        ra["ketQua"] = {
            "tenTrungLienMach": sorted(sau) == sorted(moc),
            "sha256TrungLienMach": sau == moc,
            "file0Byte": [k for k in sau if (cat / k).stat().st_size == 0],
            "filePart": [k for k in sau if k.endswith(".part")],
            "banTrung": [k for k in sau if " (2)" in k],
            "fileXongGiuMtime": all((cat / k).stat().st_mtime_ns == v for k, v in mtime.items()),
            "loDoSauChayTiep": len(eng.goi("GET", "/jobs/do-dang")[1]["lo"]),
        }
        eng.tat()
        eng = None
        # ④ đối chứng dương: tắt sổ
        tat = tam / "tat-so"
        eng = Engine(cfg, a.port, env={"SKY_TAT_SO_LO": "1"})
        _, j = eng.goi("POST", "/jobs", body(anh, tat, a.canh))
        het = time.monotonic() + 1800
        while time.monotonic() < het and sum(1 for _ in tat.glob("*.jpg")) < a.k:
            time.sleep(0.01)
        eng.giet()
        eng = Engine(cfg, a.port)
        ra["doiChungTatSo"] = {"loDo": len(eng.goi("GET", "/jobs/do-dang")[1]["lo"]),
                               "fileSo": sorted(p.name for p in (cfg / "xuat").iterdir())}
        # «HÔM NAY» (không sổ): cách duy nhất là xuất lại CẢ lô vào cùng thư mục — đo cái giá.
        truoc = {p.name for p in tat.iterdir()}
        t0 = time.monotonic()
        _, j = eng.goi("POST", "/jobs", body(anh, tat, a.canh, so_lo=False))
        jj = eng.cho_xong(j["id"])
        ra["homNayXuatLai"] = {
            "giay": round(time.monotonic() - t0, 1), "anhLamLai": jj["done"],
            "fileTruocKhiXuatLai": len(truoc),
            "banTrung": sorted(p.name for p in tat.iterdir() if " (2)" in p.name),
            "file0ByteConLai": sorted(p.name for p in tat.iterdir() if p.stat().st_size == 0),
        }
    finally:
        if eng is not None:
            eng.tat()
        shutil.rmtree(tam, ignore_errors=True)
    print(json.dumps(ra, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
