#!/usr/bin/env python3
"""
BÀN ĐO «XUẤT LÔ SONG SONG CÓ THẬT SỰ NHANH HƠN KHÔNG» — ba chế độ, cùng ảnh, cùng preset.

VÌ SAO BÀN ĐO NÀY TỒN TẠI. Phát hiện C09 đo được **2,46×** rồi đề nghị nâng `workers` của
`JOBS` (`server/service.py`). Hai thứ KHÔNG khớp nhau trong đề nghị ấy, và bàn đo này là để
trả lời bằng số chứ không bằng lý lẽ:

  ① C09 đo bằng BA TIẾN TRÌNH, còn `Jobs(workers=N)` đẻ ra N **LUỒNG** trong CÙNG một tiến
    trình Python (`Jobs.__init__`: `threading.Thread`). GIL không cho hai luồng cùng chạy mã
    Python; numpy/OpenCV có nhả GIL, nhưng phần dò mặt / ONNX / dựng mặt nạ thì phần lớn là mã
    Python. Nên con số của tiến trình KHÔNG chuyển thẳng sang luồng được.
  ② `workers` cho phép N **JOB** chạy cùng lúc, chứ KHÔNG chia nhỏ MỘT job:
    `service._render_batch` duyệt `job.photos` bằng một vòng `for` tuần tự. Kịch bản C09 vẽ ra
    («Boss xuất một buổi cưới 500 ảnh») là MỘT job — đúng cái mà `workers` không đụng tới.

    engine/.venv/bin/python bench/do_xuat_song_song.py --anh 3
    engine/.venv/bin/python bench/do_xuat_song_song.py --anh 3 --che-do luong

BA CHẾ ĐỘ:
    noitiep    N ảnh nối tiếp trong một tiến trình — ĐƯỜNG HÔM NAY, mốc 1,00×.
    luong      N ảnh trong N LUỒNG cùng tiến trình — ĐÚNG cái `Jobs(workers=N)` sẽ làm.
    tientrinh  N ảnh trong N TIẾN TRÌNH con — cái C09 đã đo (và là cái `workers` KHÔNG làm).

RAM đo bằng `footprint(1)`, KHÔNG bằng RSS (luật kho, BAY-NATIVE §N-bis — lúc giữ model
một lượt đo thấy footprint 26 624 MB trong khi RSS cùng lúc chỉ 567 MB, tức RSS nói dối gần 50 lần): một luồng canh
lấy mẫu mỗi giây cho cả cây tiến trình, giữ đỉnh. Luồng canh là daemon và có cờ dừng — không
để tiến trình nền nào rò ra ngoài lượt đo.

CẢNH BÁO ĐỌC SỐ: máy lúc đo có thể đang chạy việc khác (in `load avg` đầu bảng). Số TUYỆT ĐỐI
là cận trên; thứ đáng tin là TỈ LỆ giữa ba chế độ đo sát nhau trong cùng một lượt.
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))

DIR = ENGINE.parent / "Demo" / "Ảnh Raw demo"
ANH = [
    "BCPP_09072026_L1_12.JPG",
    "BCPP_16062026_L1_11.JPG",
    "BCPP_24062026_L1 - 22.JPG",
    "BCPP_03062026_L3_8.JPG",
]
#: CÙNG preset với `bench/xuat_lo.py` — hai bàn đo phải nói về cùng một đường pixel.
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
    """Luồng canh footprint — daemon, có cờ dừng, join ở `dung()`. Không rò tiến trình nào."""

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


def mot_anh(ten: str, out_dir: Path) -> float:
    from retouch import pipeline
    t0 = time.perf_counter()
    pipeline.render_file({"path": str(DIR / ten), "params": PARAMS},
                         {"outputDir": str(out_dir), "format": "jpg", "quality": 95,
                          "suffix": f"_{ten[:6]}_{os.getpid()}_{threading.get_ident()}"})
    return time.perf_counter() - t0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--anh", type=int, default=3)
    ap.add_argument("--che-do", dest="che_do", default="tatca",
                    choices=["tatca", "noitiep", "luong", "tientrinh"])
    ap.add_argument("--mot", type=str, default="", help="nội bộ: chạy ĐÚNG một ảnh rồi thoát")
    ap.add_argument("--ra", type=str, default="")
    ns = ap.parse_args()

    import tempfile, shutil  # noqa: E401  (chỉ dùng ở đây)

    if ns.mot:                      # nhánh tiến trình con
        d = Path(ns.ra or tempfile.mkdtemp(prefix="ss_"))
        d.mkdir(parents=True, exist_ok=True)
        print(f"{mot_anh(ns.mot, d):.2f}")
        return 0

    anh = ANH[: ns.anh]
    print(f"máy: load avg {os.getloadavg()[0]:.2f} lúc bắt đầu · {len(anh)} ảnh 44,76 MP\n")
    out = Path(tempfile.mkdtemp(prefix="ss_"))
    ket: dict[str, tuple[float, float]] = {}
    try:
        # Nạp model MỘT lần trước mọi phép đo: ảnh đầu tiên của một tiến trình phải trả tiền
        # nạp mediapipe/ONNX, và tính nó vào một chế độ mà không tính vào chế độ kia là đo sai.
        print("… lượt làm nóng (nạp model), không tính vào bảng")
        mot_anh(anh[0], out)

        modes = (["noitiep", "luong", "tientrinh"] if ns.che_do == "tatca" else [ns.che_do])
        for mode in modes:
            canh = Canh(os.getpid()).bat()
            t0 = time.perf_counter()
            if mode == "noitiep":
                for ten in anh:
                    mot_anh(ten, out)
            elif mode == "luong":
                ths = [threading.Thread(target=mot_anh, args=(ten, out)) for ten in anh]
                for th in ths:
                    th.start()
                for th in ths:
                    th.join()       # giết cha phải giết con: không luồng nào sống quá lượt đo
            else:
                procs = [subprocess.Popen(
                    [sys.executable, str(Path(__file__)), "--mot", ten, "--ra", str(out)],
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) for ten in anh]
                try:
                    for p in procs:
                        p.wait(timeout=900)
                finally:
                    for p in procs:          # không để tiến trình con nào rò
                        if p.poll() is None:
                            p.kill()
                            p.wait(timeout=30)
            dt = time.perf_counter() - t0
            ram = canh.dung()
            ket[mode] = (dt, ram)
            print(f"  {mode:10s} {dt:7.2f} s · footprint đỉnh {ram:8.0f} MB")
    finally:
        shutil.rmtree(out, ignore_errors=True)

    if "noitiep" in ket:
        goc = ket["noitiep"][0]
        print()
        for mode, (dt, _) in ket.items():
            print(f"  {mode:10s} {goc / dt:5.2f}× so với nối tiếp")
    print(f"\nload avg lúc kết thúc {os.getloadavg()[0]:.2f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
