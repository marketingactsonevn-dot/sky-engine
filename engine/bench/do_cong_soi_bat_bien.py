#!/usr/bin/env python3
"""
BÀN ĐO HAIR-01 — vùng TÔ THÊM đã qua cổng `strayhair.strand_gate` có giống nhau giữa khổ XEM
(1600, hoặc các khổ `--xem` mà app xin trên màn Retina) và khổ XUẤT (khổ gốc) không.
Lane HAIR, audit 2.0, 19/09.

MỘT nét lưu theo toạ độ TỈ LỆ (đúng như app lưu, định nghĩa trên khuôn mặt ở khổ xem), mỗi khổ
dựng `strayhair.user_edits` của riêng nó, mask khổ gốc chiếu về khổ xem bằng INTER_AREA rồi so.
Đo CẢ HAI thứ ở CÙNG hai ngưỡng (0,08 = ngưỡng `hard` của `strayhair.remove`, 0,5):
  · `tho`  — vòng cọ CHƯA qua cổng (`localmask.build_cleanup`): đối chứng hình học;
  · `cong` — vùng ĐÃ qua cổng (`strayhair.user_edits`): thứ engine thật sự vá.

HAI CÁCH LẤY MẶT, vì lượt đo cũ trộn hai thứ:
  · `sanxuat` — ĐÚNG đường sản xuất: `pipeline.faces_at` dò MỘT lần ở `FACE_DETECT_PX` rồi thu
    phóng, khổ xem nạp bằng `_load(..., true_aspect=True)` như `Session`, khổ xuất `_load(path)`
    như `_render_full`, tấm cổng qua `pipeline.gate_canvas_at` với đúng mồi hai nơi ấy đưa;
  · `doclap` — cách lượt đo cũ đã đo: mỗi khổ TỰ dò mặt, khổ xem nạp
    theo kiểu `test_hair_mask_edit._load`. Giữ lại để số mới so được với số cũ.

Chạy (NẶNG — ảnh 45 MP, đi qua khoá `nang.sh`):
    cd engine && .venv/bin/python bench/do_cong_soi_bat_bien.py --out <file.json> [--anh ...]
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import core, landmarks, localmask, pipeline, strayhair, tuning  # noqa: E402
from retouch.localmask import MaskStroke  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "Demo" / "Ảnh Raw demo"

#: (ảnh, [(canonical tâm, bán kính IPD, dời ngang IPD), …]). Ba ảnh đầu = ba ca của lượt đo cũ,
#: ĐÚNG nét của `test_hair_mask_edit` (trán 0,18 IPD; khối tóc 0,30 IPD). Các ảnh sau thêm nét
#: chân tóc / thái dương — chỗ cọ này sinh ra để làm việc.
NET_TRAN = ((0.0, -0.70), 0.18, 0.55)
NET_KHOI = ((0.0, -1.05), 0.30, 0.80)
NET_THAI_DUONG_T = ((-0.95, -0.75), 0.20, 0.0)
NET_THAI_DUONG_P = ((0.95, -0.75), 0.20, 0.0)
NET_CHAN_TOC = ((-0.35, -0.95), 0.20, 0.70)

CA = {
    "BCPP_03062026_L3_8.JPG": [NET_TRAN],
    "demo_train_8.jpg.jpg": [NET_KHOI],
    "demo_train_49.JPG": [NET_KHOI],
}
CA_THEM = {
    "BCPP_09072026_L1_12.JPG": [NET_TRAN, NET_KHOI, NET_THAI_DUONG_T, NET_CHAN_TOC],
    "BCPP_16062026_L1_11.JPG": [NET_TRAN, NET_KHOI, NET_THAI_DUONG_P, NET_CHAN_TOC],
    "demo_train_19.JPG": [NET_TRAN, NET_KHOI, NET_THAI_DUONG_T, NET_CHAN_TOC],
    "demo_train_34.JPG": [NET_TRAN, NET_KHOI, NET_THAI_DUONG_P, NET_CHAN_TOC],
}
NGUONG = (0.08, 0.5)


def _load_test(path: Path, long_edge: float) -> np.ndarray:
    """Khổ xem theo kiểu `test_hair_mask_edit._load` — cách lượt đo cũ đã nạp."""
    src = core.imread(str(path))
    h, w = src.shape[:2]
    k = min(1.0, long_edge / max(h, w))
    return core.to_float(cv2.resize(src, (max(1, round(w * k)), max(1, round(h * k))),
                                    interpolation=cv2.INTER_AREA))


def _canh(path: Path, mode: str, t, kho_xem: int = pipeline.PREVIEW_MAX) -> "tuple[dict, dict]":
    """(khổ xem, bản xuất). `sanxuat` đưa kèm `nguon` — tấm cổng của FILE với ĐÚNG mồi mà
    `Session`/`_render_full` đưa (`pipeline.gate_canvas_at`); `doclap` là người gọi trần."""
    if mode == "sanxuat":
        xem, meta = pipeline._load(path, kho_xem, true_aspect=True)
        xuat, _ = pipeline._load(path)
        fx = pipeline.faces_at(path, max(xem.shape[:2]), t)
        fo = pipeline.faces_at(path, max(xuat.shape[:2]), t)
        wh = (int(meta["width"]), int(meta["height"]))
        nx = (lambda: pipeline.gate_canvas_at(path, frame=xem, full_wh=wh))
        no = (lambda: pipeline.gate_canvas_at(path, frame=xuat, full_wh=wh))
    else:
        xem = _load_test(path, float(kho_xem))
        xuat = core.to_float(core.imread(str(path)))
        fx = landmarks.detect(xem, oval_points=t.oval_points)
        fo = landmarks.detect(xuat, oval_points=t.oval_points)
        nx = no = None
    if not fx or not fo:
        raise RuntimeError(f"không dò được mặt: {path.name} ({mode})")
    return {"bgr": xem, "faces": fx, "nguon": nx}, {"bgr": xuat, "faces": fo, "nguon": no}


def _net(c: dict, net) -> dict:
    (u, v), r_ipd, dx = net
    f = c["faces"][0]
    h, w = c["bgr"].shape[:2]
    a = f.from_canonical(np.array([[u, v]], np.float32))[0]
    b = f.from_canonical(np.array([[u + dx, v]], np.float32))[0]
    pts = [float(a[0]) / w, float(a[1]) / h]
    if dx:
        pts += [float(b[0]) / w, float(b[1]) / h]
    return {"group": "cleanup", "radius": r_ipd * float(f.ipd) / max(h, w),
            "points": pts, "enabled": True, "erase": False}


def _vung(c: dict, s: dict, cong: bool) -> "tuple[np.ndarray, float]":
    h, w = c["bgr"].shape[:2]
    lp = localmask.LocalParams([MaskStroke(**s)])
    t0 = time.perf_counter()
    if cong:
        ed = strayhair.user_edits((h, w), lp, float(c["faces"][0].ipd), c["bgr"], c["faces"],
                                  source_canvas=c.get("nguon"))
    else:
        ed = localmask.build_cleanup((h, w), lp)
    ms = (time.perf_counter() - t0) * 1000.0
    out = np.zeros((h, w), np.float32)
    if ed is not None and ed.add is not None:
        out[ed.add.box] = ed.add.data
    return out, ms


def _so(a: np.ndarray, b: np.ndarray) -> dict:
    d = {}
    for ng in NGUONG:
        A, B = a > ng, b > ng
        u = int((A | B).sum())
        d[f"px_xem_{ng}"] = int(A.sum())
        d[f"px_xuat_{ng}"] = int(B.sum())
        d[f"IoU_{ng}"] = None if u == 0 else round(float((A & B).sum()) / u, 4)
    mx = float(np.maximum(a, b).sum())
    d["IoU_mem"] = None if mx == 0 else round(float(np.minimum(a, b).sum()) / mx, 4)
    return d


def do(anh: "list[str]", modes: "list[str]", kho_xem: "list[int] | None" = None) -> dict:
    t = tuning.EngineTuning()
    ket = {"ngay": time.strftime("%Y-%m-%d %H:%M"), "cay": str(ROOT),
           "WORK_IPD": strayhair.WORK_IPD, "nguong": list(NGUONG), "ca": []}
    for ten in anh:
        path = RAW / ten
        nets = CA.get(ten) or CA_THEM.get(ten) or [NET_TRAN, NET_KHOI]
        for mode, kx in [(m, k) for m in modes for k in (kho_xem or [pipeline.PREVIEW_MAX])]:
            xem, xuat = _canh(path, mode, t, kx)
            hx, wx = xem["bgr"].shape[:2]
            for net in nets:
                s = _net(xem, net)
                row = {"anh": ten, "mode": mode, "kho_xem_xin": kx,
                       "net": {"canon": list(net[0]), "r_ipd": net[1], "dx_ipd": net[2]},
                       "kho_xem": [hx, wx], "kho_xuat": list(xuat["bgr"].shape[:2]),
                       "ipd_xem": round(float(xem["faces"][0].ipd), 3),
                       "ipd_xuat": round(float(xuat["faces"][0].ipd), 3)}
                for cong, nhan in ((False, "tho"), (True, "cong")):
                    a, ta = _vung(xem, s, cong)
                    b, tb = _vung(xuat, s, cong)
                    bp = cv2.resize(b, (wx, hx), interpolation=cv2.INTER_AREA)
                    row[nhan] = _so(a, bp) | {"ms_xem": round(ta, 1), "ms_xuat": round(tb, 1)}
                ket["ca"].append(row)
                print(json.dumps(row, ensure_ascii=False), flush=True)
    return ket


def nap_ban_cu(path: str) -> None:
    """Thay `strand_gate`/`user_edits` bằng mã của BẢN CŨ (nguồn .py chép nguyên văn từ cây cũ)
    — để A/B trên CÙNG một cây, cùng bàn đo. Chỉ dùng cho đo đối chứng."""
    ns = dict(vars(strayhair))
    exec(compile(Path(path).read_text(encoding="utf-8"), path, "exec"), ns)
    cu = ns["user_edits"]
    # Bản cũ không biết `source_canvas` — nhận rồi bỏ, như chính nó đã hành xử.
    strayhair.user_edits = (lambda shape, local, ipd, bgr, faces=None, **kw:
                            cu(shape, local, ipd, bgr, faces))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--anh", nargs="*", default=list(CA) + list(CA_THEM))
    ap.add_argument("--mode", nargs="*", default=["sanxuat", "doclap"])
    ap.add_argument("--out", required=True)
    ap.add_argument("--cu", default=None, help="đo BẢN CŨ: đường dẫn nguồn strand_gate+user_edits cũ")
    ap.add_argument("--xem", nargs="*", type=int, default=None,
                    help="khổ xem xin (app: 1600, 1601, 1680…2600 bước 120, ^1); mặc định PREVIEW_MAX")
    a = ap.parse_args()
    if a.cu:
        nap_ban_cu(a.cu)
    ket = do(a.anh, a.mode, a.xem)
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(ket, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
