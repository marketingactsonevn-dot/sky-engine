"""
SH-08 + SH-10 (22/08): lỗi quyền khi XUẤT phải thành câu chỉ đường; /health phải mang `build`.

VÌ SAO có file này dù `server/quyen_tcc.py` đã tự thử: hàm thuần đúng chưa đủ — hai chỗ cắm
(`service.py` gom lỗi per-photo, `pipeline._ghi_file_xuat`) mới là nơi người dùng nhìn thấy.
Test dựng engine thật qua `server/serve.py`, chmod 000 một thư mục đích + một thư mục nguồn,
POST /jobs, đòi `skipped[].error` KHÔNG còn «Operation not permitted»/«Permission denied».
Thư mục tạm đặt dưới ~/Documents để nhánh macOS-TCC (System Settings → Files and Folders) được
đi qua; trả quyền 0o700 trong `finally` dù trượt ở đâu.

Chạy:  engine/.venv/bin/python tests/test_quyen_tcc_export.py
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

ENGINE = Path(__file__).resolve().parents[1]


def _post(url: str, body: dict) -> dict:
    req = urllib.request.Request(url, data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=30))


def main() -> int:
    if os.geteuid() == 0:
        print("BỎ QUA: chạy root thì chmod 000 không chặn được gì")
        return 0
    import cv2
    import numpy as np

    that_bai: list[str] = []

    def kiem(ten: str, ok: bool, chi_tiet: str = "") -> None:
        print(f"  {'✓' if ok else '✗'} {ten}{'' if ok else ' — ' + chi_tiet}")
        if not ok:
            that_bai.append(ten)

    # Dưới ~/Documents để `_thu_muc_tcc` nhận ra — nếu home không ghi được thì lùi về tmp
    # (câu chỉ đường đổi sang nhánh chmod/ACL, test vẫn đòi «không còn errno tiếng Anh»).
    try:
        root = Path(tempfile.mkdtemp(prefix="tcc-xuat-", dir=str(Path.home() / "Documents")))
    except OSError:
        root = Path(tempfile.mkdtemp(prefix="tcc-xuat-"))
    anh = np.full((64, 64, 3), 128, np.uint8)
    src = root / "a.jpg"
    cv2.imwrite(str(src), anh)
    out_khoa = root / "khoa"
    out_khoa.mkdir()
    nguon_khoa = root / "nguon"
    nguon_khoa.mkdir()
    src2 = nguon_khoa / "b.jpg"
    cv2.imwrite(str(src2), anh)
    out_ok = root / "ra"
    out_ok.mkdir()
    os.chmod(out_khoa, 0)
    os.chmod(nguon_khoa, 0)

    env = dict(os.environ, SKY_BUILD="kiem-build-sh10")
    p = subprocess.Popen([sys.executable, str(ENGINE / "server" / "serve.py"),
                          "--bind", "127.0.0.1", "--port", "0"],
                         stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, env=env)
    try:
        url = ""
        for _ in range(600):
            line = p.stdout.readline()
            if not line:
                break
            if line.startswith("RETOUCH_SERVICE_READY"):
                url = line.split()[1]
                break
        kiem("engine lên READY", bool(url))
        if not url:
            return 1

        h = json.load(urllib.request.urlopen(url + "/health", timeout=10))
        kiem("SH-10: /health.build = env SKY_BUILD", h.get("build") == "kiem-build-sh10", str(h.get("build")))

        j = _post(url + "/jobs", {
            "apiVersion": "1",
            "photos": [{"path": str(src)}, {"path": str(src2), "outputDir": str(out_ok)}],
            "settings": {"outputDir": str(out_khoa), "format": "jpg", "design": False},
        })
        jid = j.get("id") or (j.get("job") or {}).get("id")
        s: dict = {}
        for _ in range(200):
            time.sleep(0.25)
            s = json.load(urllib.request.urlopen(f"{url}/jobs/{jid}", timeout=10))
            if s.get("state") in ("done", "failed", "cancelled"):
                break
        skipped = {m.get("name"): m.get("error") or "" for m in s.get("skipped") or []}
        loi_ghi = skipped.get("a.jpg", "")
        loi_doc = skipped.get("b.jpg", "")
        kiem("ghi vào thư mục 000 → ảnh vào skipped", bool(loi_ghi), json.dumps(s, ensure_ascii=False)[:300])
        kiem("lỗi ghi: không còn errno tiếng Anh",
             loi_ghi and "Operation not permitted" not in loi_ghi and "Permission denied" not in loi_ghi, loi_ghi)
        kiem("lỗi ghi: câu nói «quyền ghi»", "quyền ghi" in loi_ghi, loi_ghi)
        kiem("đọc từ thư mục 000 → ảnh vào skipped", bool(loi_doc))
        kiem("lỗi đọc: câu nói «quyền đọc»", "quyền đọc" in loi_doc, loi_doc)
        if sys.platform == "darwin" and root.is_relative_to(Path.home() / "Documents"):
            kiem("macOS dưới ~/Documents → chỉ đường System Settings → Files and Folders",
                 "Files and Folders" in loi_ghi and "Files and Folders" in loi_doc, loi_ghi)
    finally:
        p.terminate()
        try:
            p.wait(10)
        except subprocess.TimeoutExpired:
            p.kill()
        os.chmod(out_khoa, 0o700)
        os.chmod(nguon_khoa, 0o700)
        shutil.rmtree(root, ignore_errors=True)

    if that_bai:
        print(f"\n✗ {len(that_bai)} phép thử trượt")
        return 1
    print("\n✓ test_quyen_tcc_export xanh.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
