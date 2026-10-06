#!/usr/bin/env python3
"""
BÀN ĐO ĐƯỜNG XUẤT THẬT — `server/service._render_batch` với N suất song song (C09, 12/09).

    engine/.venv/bin/python bench/do_job_song_song.py            # 4 ảnh × suất 1,2,3
    engine/.venv/bin/python bench/do_job_song_song.py --anh 3 --suat 1,3

KHÁC `bench/do_xuat_song_song.py` Ở ĐÚNG MỘT CHỖ, VÀ CHỖ ẤY LÀ CẢ VẤN ĐỀ. Bàn đo kia gọi
`pipeline.render_file` trực tiếp để trả lời «luồng có ăn được không» (trả lời: có, 2,09×). Bàn
đo NÀY chạy chính `_render_batch` — tức đi qua đủ hàng SSE, sổ `job.done/outputs/skipped`, cờ
huỷ và phép đặt tên. Một con số nhanh hơn mà lô ra thiếu file hoặc sai tên thì không phải một
con số, nên mỗi lượt ở đây đều kèm ba phép ĐỐI CHỨNG:

  ① ĐỦ FILE: số ảnh xuất ra phải bằng số ảnh vào, ở MỌI số suất.
  ② TRÙNG BIT: sha256 của từng ảnh ra ở suất N phải bằng chính nó ở suất 1. Đây là phép
    chứng «song song không đổi pixel» — thứ mà một bàn đo chỉ bấm giờ sẽ không bao giờ thấy.
  ③ SỔ KHỚP: `job.done` = số ảnh, `job.state` = "done", `job.skipped` rỗng.

RAM đo bằng `footprint(1)` chứ KHÔNG bằng RSS (luật kho — RSS nói dối gần 50 lần), một luồng
canh daemon có cờ dừng, join ở cuối mỗi lượt: không để tiến trình/luồng nền nào rò ra ngoài.

CẢNH BÁO ĐỌC SỐ: in `load avg` đầu và cuối. Số tuyệt đối là cận trên khi máy bận; thứ bền là
TỈ LỆ giữa các số suất đo sát nhau trong cùng một lượt.
"""
from __future__ import annotations

import argparse
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(ENGINE / "server"))

DIR = ENGINE.parent / "Demo" / "Ảnh Raw demo"
ANH = [
    "BCPP_09072026_L1_12.JPG",
    "BCPP_16062026_L1_11.JPG",
    "BCPP_24062026_L1 - 22.JPG",
    "BCPP_03062026_L3_8.JPG",
]
#: CÙNG preset với `bench/do_xuat_song_song.py` và `bench/xuat_lo.py` — ba bàn đo phải nói về
#: cùng một đường pixel, không thì so chúng với nhau là so hai việc khác nhau.
PARAMS = {
    "color": {"temperature": 8.0, "exposure": 0.15, "contrast": 12.0,
              "highlights": -22.0, "shadows": 18.0, "vibrance": 14.0, "clarity": 8.0},
    "skin": {"freq_sep": 45.0, "texture": 15.0},
    "blemish": {"blemish_amount": 55.0},
    "reshape": {"v_shape_l": 15.0, "v_shape_r": 15.0, "jaw_l": -20.0, "jaw_r": -20.0},
}


def footprint_mb(pid: int) -> float:
    """Đỉnh footprint của CÂY tiến trình `pid`, MB. 0.0 khi không đọc được (đừng bịa số)."""
    try:
        out = subprocess.run(["/usr/bin/footprint", str(pid)], capture_output=True,
                             text=True, timeout=20).stdout
    except (OSError, subprocess.SubprocessError):
        return 0.0
    for dong in out.splitlines():
        if "TOTAL" in dong.upper() or "phys_footprint" in dong:
            for tu in dong.replace("(", " ").replace(")", " ").split():
                t = tu.replace(",", "")
                if t.replace(".", "", 1).isdigit():
                    v = float(t)
                    if "MB" in dong:
                        return v
                    if "KB" in dong:
                        return v / 1024
                    return v / (1024 * 1024)
    return 0.0


class Canh:
    """Luồng canh footprint — daemon, có cờ dừng, join ở `dung()`. Không rò luồng nào."""

    def __init__(self, pid: int) -> None:
        self.pid = pid
        self.dinh = 0.0
        self._stop = threading.Event()
        self._th = threading.Thread(target=self._chay, daemon=True, name="canh-footprint")

    def _chay(self) -> None:
        while not self._stop.wait(1.0):
            v = footprint_mb(self.pid)
            if v > self.dinh:
                self.dinh = v

    def bat(self) -> "Canh":
        self._th.start()
        return self

    def dung(self) -> float:
        self._stop.set()
        self._th.join(timeout=25)
        return self.dinh


def _sha_file(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()[:16]


def mot_luot(suat: int, anh: list[str], out_dir: Path) -> dict:
    """Chạy ĐÚNG `_render_batch` với `suat` suất song song. Trả thời gian + sổ + sha từng file."""
    import service

    os.environ["RETOUCH_XUAT_SONG_SONG"] = str(suat)
    job = service.Job(id=f"bench{suat}", total=len(anh),
                      photos=[{"path": str(DIR / t), "params": PARAMS} for t in anh],
                      settings={"outputDir": str(out_dir), "format": "jpg", "quality": 95,
                                "suffix": "_bench"})
    canh = Canh(os.getpid()).bat()
    t0 = time.perf_counter()
    service._render_batch(job)
    dt = time.perf_counter() - t0
    ram = canh.dung()
    sha = {p.name: _sha_file(p) for p in sorted(out_dir.glob("*.jpg"))}
    return {"suat": suat, "giay": dt, "ram": ram, "state": job.state, "done": job.done,
            "skipped": [s.get("error") for s in job.skipped], "sha": sha,
            "load": os.getloadavg()[0]}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--anh", type=int, default=4)
    ap.add_argument("--suat", type=str, default="1,2,3")
    ns = ap.parse_args()
    anh = ANH[: ns.anh]
    suats = [int(x) for x in ns.suat.replace(" ", "").split(",") if x]

    print(f"máy: load avg {os.getloadavg()[0]:.2f} · {len(anh)} ảnh 44,76 MP · "
          f"đường THẬT `service._render_batch`\n")
    goc = Path(tempfile.mkdtemp(prefix="job_ss_"))
    ket: list[dict] = []
    try:
        # Lượt làm nóng (nạp mediapipe/ONNX) KHÔNG tính vào bảng: tiền nạp model rơi vào lượt
        # đầu tiên, tính nó cho một số suất mà không tính cho số kia là đo sai.
        print("… lượt làm nóng (nạp model), không tính vào bảng", flush=True)
        mot_luot(1, anh[:1], goc / "nong")
        for s in suats:
            d = goc / f"suat{s}"
            d.mkdir(parents=True, exist_ok=True)
            r = mot_luot(s, anh, d)
            ket.append(r)
            print(f"  {s} suất  {r['giay']:7.2f} s · footprint đỉnh {r['ram']:8.0f} MB · "
                  f"{r['state']} · done {r['done']}/{len(anh)} · "
                  f"bỏ {len(r['skipped'])} · load {r['load']:.1f}", flush=True)
    finally:
        shutil.rmtree(goc, ignore_errors=True)
        os.environ.pop("RETOUCH_XUAT_SONG_SONG", None)

    if not ket:
        return 2
    goc_giay = ket[0]["giay"]
    print()
    for r in ket:
        print(f"  {r['suat']} suất  {goc_giay / r['giay']:5.2f}× so với {ket[0]['suat']} suất")

    # ĐỐI CHỨNG ①②③ — một lượt nhanh hơn mà sai file thì không phải một kết quả.
    print()
    mau = ket[0]["sha"]
    xau = 0
    for r in ket:
        loi = []
        if len(r["sha"]) != len(anh):
            loi.append(f"ra {len(r['sha'])} file, chờ {len(anh)}")
        if r["sha"] != mau:
            khac = [k for k in set(mau) | set(r["sha"]) if mau.get(k) != r["sha"].get(k)]
            loi.append(f"sha lệch ở: {', '.join(sorted(khac)[:4])}")
        if r["state"] != "done" or r["done"] != len(anh) or r["skipped"]:
            loi.append(f"sổ lệch: {r['state']} · done {r['done']} · bỏ {r['skipped']}")
        print(f"  {'✓' if not loi else '✗'} {r['suat']} suất: "
              + ("đủ file · trùng bit với lượt đầu · sổ khớp" if not loi else " | ".join(loi)))
        xau += bool(loi)
    print(f"\nload avg lúc kết thúc {os.getloadavg()[0]:.2f}")
    return 1 if xau else 0


if __name__ == "__main__":
    raise SystemExit(main())
