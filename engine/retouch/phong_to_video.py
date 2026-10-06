# -*- coding: utf-8 -*-
"""
PHÓNG TO VIDEO BẰNG AI CHO MINIMAX — Real-ESRGAN compact `realesr-general-x4v3` (HM-AI-30, 24/09).

=================================================================================================
VỊ TRÍ TRONG APP — MỘT TIẾN TRÌNH CON CỦA RUST, KHÔNG PHẢI MỘT ROUTE CỦA ENGINE HTTP
=================================================================================================
Lệnh `minimax_upscale_start` (Rust, `minimax/phongto.rs`) giữ TOÀN BỘ hợp đồng của một lượt phóng
to: đường ra không va chạm, sổ job + bia mộ, huỷ, sự kiện `minimax://upscale`. Đường cũ giao phần
chạy cho ffmpeg (Lanczos + unsharp, «không phải AI»); đường AI giao cho CHÍNH file này, chạy
`python -m retouch.phong_to_video --spec '<json>'` với cwd = `engine/`, đứng đầu một nhóm tiến trình
riêng (`lenh_nhom`) để cú Huỷ giết được cả hai ffmpeg cháu.

File này KHÔNG tự quyết đối số ffmpeg: Rust dựng cả hai bộ (giải mã ra rgb24, mã hoá từ rgb24 +
chép/mã lại tiếng) bằng hàm thuần có `#[test]` (`minimax/phongto_ai.rs`), để bộ mã theo khổ, tag
`hvc1`, `-n`, `+faststart` sống đúng MỘT chỗ với đường Lanczos. Ở đây chỉ có: nạp model, bơm từng
khung qua mạng theo Ô (dùng lại `upscale.nang_voi_session` — một vòng ô cho cả ảnh lẫn video), hạ
×4 → ×2 khi cần, báo tiến độ.

=================================================================================================
HỢP ĐỒNG VỚI RUST
=================================================================================================
  stdout  mỗi khung một dòng JSON `{"khung": n, "ms": m}`; dòng cuối `{"xong": true, …số đo…}`.
  stderr  câu lỗi tiếng người (Rust đưa nguyên văn lên tooltip).
  stdin   DÂY SINH TỬ — cùng khuôn `--parent-watch` của engine: Rust giữ đầu ghi, app chết kiểu
          gì thì kernel cũng đóng ống ⇒ luồng canh ở đây giết cả nhóm (mình + hai ffmpeg). Không có
          nó thì một lượt 8K mồ côi nghiền GPU tới hết clip sau khi cửa sổ đã đóng.
  mã thoát 0 xong · 2 spec hỏng · 3 thiếu/không nạp được model · 4 giải mã hỏng · 5 mã hoá hỏng.

File ra: Rust đưa một đường TẠM (`.dangghi`) và chỉ đổi tên sang tên thật khi mã 0 — một file cụt
mang tên thật trong thư mục giao hàng là đúng bẫy `BAY-FAST-CUT.md` §I-bis mục 10.

=================================================================================================
MODEL — VÀ VÌ SAO KHÔNG DÙNG LẠI RRDB ×4 CỦA RETOUCH
=================================================================================================
`realesr-general-x4v3.onnx` (SRVGGNetCompact, 4 866 417 B, BSD-3-Clause, bản xuất ONNX
`CoderViking/realesr-general-x4v3-onnx`: NCHW, RGB float32 0..1, khổ vào động, ra ×4, KHÔNG kẹp
0..1 trong đồ thị ⇒ kẹp ở đây). RRDB ×4 của Retouch đo 12 500 ms/MPx trên CoreML — một clip h3
1344×768 · 121 khung là ~26 phút; compact là ứng viên rẻ nhất đã đo.

ĐO 26/09 (TAY-B7, trọng số tải qua catalog, sha256 khớp; MỘT clip h3 có sẵn 960×960 · 124 khung, ×2,
máy đang tải 6–8 nên giây chỉ để biết CỠ): CoreML 4,3 s/khung (124 khung ≈ 9 phút), RSS đỉnh 2,4 GB;
khung/thời lượng/tiếng ra = vào. So Lanczos cùng mức: nét hơn (Laplacian 6,2 vs 1,8), bám nguồn kém
hơn khi hạ về khổ gốc (PSNR 47,4 vs 57,3 dB), nhấp nháy thừa nhỏ (+0,008 mức xám/khung) — một clip,
không phải kết luận chất lượng. File ra mang nhãn «AI-enhanced» (Rust `phongto_ai::nhan_tang_cuong`).

Rủi ro đã biết: SR từng khung KHÔNG có ràng buộc thời gian ⇒ kết cấu mịn có thể nhấp nháy giữa
khung. UI nói điều đó trước khi bấm.
"""
from __future__ import annotations

import argparse
import json
import os
import signal
import subprocess
import sys
import threading
import time
from typing import Any

import cv2
import numpy as np

from . import upscale

#: Tên file trọng số — PHẢI trùng dòng thứ ba của `TRONG_SO` ở `app/src-tauri/src/esrgan.rs`.
TEN_FILE_VIDEO = "realesr-general-x4v3.onnx"
#: Tỉ lệ gốc của mạng. ×2 = chạy ×4 rồi hạ (INTER_AREA) — không có bản compact ×2.
TY_LE_MANG = 4
MUC_HOP_LE = (2, 4)

MA_SPEC_HONG = 2
MA_THIEU_MODEL = 3
MA_GIAI_HONG = 4
MA_MA_HONG = 5


class LoiPhongTo(RuntimeError):
    def __init__(self, ma: int, cau: str) -> None:
        super().__init__(cau)
        self.ma = ma


# ═════════════════════════════════════════════════════════════════════════════════════════════
# MỘT KHUNG
# ═════════════════════════════════════════════════════════════════════════════════════════════

def phong_khung(s: Any, rgb_u8: np.ndarray, muc: int) -> np.ndarray:
    """Một khung RGB uint8 H×W×3 → khung ×`muc` uint8. Hàm THUẦN theo `s` (session ORT bất kỳ
    đúng hợp đồng Real-ESRGAN) — bộ kiểm đưa vào một model đứng thay, app đưa model thật."""
    if muc not in MUC_HOP_LE:
        raise ValueError(f"phong_to_video: mức {muc} không có trong {MUC_HOP_LE}")
    h, w = rgb_u8.shape[:2]
    vao = rgb_u8.astype(np.float32) * (1.0 / 255.0)
    ra = upscale.nang_voi_session(s, vao, TY_LE_MANG)          # đã kẹp 0..1 trong vòng ô
    if muc != TY_LE_MANG:
        ra = cv2.resize(ra, (w * muc, h * muc), interpolation=cv2.INTER_AREA)
    return np.clip(ra * 255.0 + 0.5, 0, 255).astype(np.uint8)


def nap_session(duong: str) -> tuple[Any, str, float]:
    """Session ORT cho model video. Cùng THỨ TỰ EP với ảnh (`upscale._thu_tu_ep`, env
    `RETOUCH_ESRGAN_EP` ép được). Thứ tự ấy vốn là số đo của RRDB; đo lại cho compact 26/09 (6 khung
    đầu clip h3 960² ×2, gồm khởi động, nối tiếp trong khoá, máy tải ~6): CoreML 22,4 s (hai lượt
    trùng) · CPU 35,3 s ⇒ CoreML trước vẫn đúng. Dòng cuối stdout ghi EP thật đã dùng."""
    if not os.path.isfile(duong):
        raise LoiPhongTo(MA_THIEU_MODEL,
                         f"Chưa có trọng số phóng to video ({TEN_FILE_VIDEO}) ở {duong}. "
                         f"Tải trong Trung tâm cấu hình › Retouch › Real-ESRGAN.")
    import onnxruntime as ort
    co = ort.get_available_providers()
    loi_cuoi = ""
    for ep in upscale._thu_tu_ep():                        # noqa: SLF001 — một nguồn thứ tự EP
        if ep not in co:
            continue
        try:
            t0 = time.perf_counter()
            s = ort.InferenceSession(duong, providers=[ep])
            return s, ep, (time.perf_counter() - t0) * 1000.0
        except Exception as e:                            # noqa: BLE001 — EP kế tiếp
            loi_cuoi = str(e)
    raise LoiPhongTo(MA_THIEU_MODEL,
                     f"ONNX Runtime không nạp được {duong}: {loi_cuoi[:300]}. "
                     f"Xoá rồi tải lại trong Trung tâm cấu hình.")


# ═════════════════════════════════════════════════════════════════════════════════════════════
# DÂY SINH TỬ + GIẾT CẢ NHÓM
# ═════════════════════════════════════════════════════════════════════════════════════════════

_CON: list[subprocess.Popen] = []


def _giet_het_va_thoat(ma: int) -> None:
    """Giết hai ffmpeg cháu rồi thoát NGAY. Đứng đầu nhóm riêng (Rust `lenh_nhom`) thì giết cả nhóm
    một nhát; chạy tay/bộ kiểm (không đầu nhóm) thì giết từng con — KHÔNG `killpg` nhóm của người
    khác (đó là nhóm của terminal/bộ chạy test)."""
    # Windows không có nhóm tiến trình POSIX: rơi xuống vòng giết từng con bên dưới.
    try:
        if not sys.platform.startswith("win") and os.getpgrp() == os.getpid():
            os.killpg(os.getpid(), signal.SIGKILL)       # kể cả chính mình — không trở lại
    except OSError:
        pass
    for c in _CON:
        try:
            c.kill()
        except OSError:
            pass
    os._exit(ma)


def _canh_stdin() -> None:
    """Đọc stdin tới EOF. EOF = cha (Rust) đã chết hoặc đã buông ⇒ không còn ai muốn file này."""
    # `os.read` trên fd 0, KHÔNG `sys.stdin.buffer.read`: luồng daemon đang giữ khoá của
    # BufferedReader lúc interpreter tắt ⇒ Python ABORT (SIGABRT, «could not acquire lock for
    # <stdin> at interpreter shutdown») — đo 24/09 ở phép «thiếu model»: mã −6 thay vì 3.
    try:
        while os.read(0, 4096):
            pass
    except OSError:
        pass
    _giet_het_va_thoat(130)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# CHẠY MỘT LƯỢT
# ═════════════════════════════════════════════════════════════════════════════════════════════

def _doc_du(ong, n: int) -> bytes:
    """Đọc ĐÚNG `n` byte hoặc ít hơn khi EOF — `read(n)` trên ống có thể trả thiếu giữa chừng."""
    buf = bytearray()
    while len(buf) < n:
        b = ong.read(n - len(buf))
        if not b:
            break
        buf += b
    return bytes(buf)


def _duoi(b: bytes, n: int = 600) -> str:
    return b.decode("utf-8", "replace").strip()[-n:]


def _in(d: dict) -> None:
    sys.stdout.write(json.dumps(d, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def chay(spec: dict) -> dict:
    """Một lượt: giải mã → mạng theo ô → mã hoá. Trả số đo của lượt (dòng cuối stdout)."""
    try:
        ffmpeg = str(spec["ffmpeg"])
        giai = [str(x) for x in spec["giai"]]
        ma = [str(x) for x in spec["ma"]]
        w, h, muc = int(spec["rong"]), int(spec["cao"]), int(spec["muc"])
        model = str(spec["model"])
    except (KeyError, TypeError, ValueError) as e:
        raise LoiPhongTo(MA_SPEC_HONG, f"spec phóng to hỏng: {e}") from e
    if w <= 0 or h <= 0 or muc not in MUC_HOP_LE:
        raise LoiPhongTo(MA_SPEC_HONG, f"spec phóng to hỏng: {w}×{h} ×{muc}")

    s, ep, nap_ms = nap_session(model)

    khung_vao = w * h * 3
    giai_p = subprocess.Popen([ffmpeg, *giai], stdin=subprocess.DEVNULL,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    _CON.append(giai_p)
    ma_p = subprocess.Popen([ffmpeg, *ma], stdin=subprocess.PIPE,
                            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    _CON.append(ma_p)
    # stderr của hai con phải có người hút — ống đầy là ffmpeg đứng hình (bài học serve.py stdout).
    loi_giai: list[bytes] = []
    loi_ma: list[bytes] = []
    for ong, dich in ((giai_p.stderr, loi_giai), (ma_p.stderr, loi_ma)):
        threading.Thread(target=lambda o=ong, d=dich: d.append(o.read()), daemon=True).start()

    n = 0
    t_mang = 0.0
    t0 = time.perf_counter()
    try:
        while True:
            buf = _doc_du(giai_p.stdout, khung_vao)
            if not buf:
                break
            if len(buf) != khung_vao:
                raise LoiPhongTo(MA_GIAI_HONG,
                                 f"khung {n + 1} cụt ({len(buf)}/{khung_vao} byte) — khổ giải mã "
                                 f"không phải {w}×{h}")
            khung = np.frombuffer(buf, dtype=np.uint8).reshape(h, w, 3)
            tk = time.perf_counter()
            ra = phong_khung(s, khung, muc)
            dt = (time.perf_counter() - tk) * 1000.0
            t_mang += dt
            try:
                ma_p.stdin.write(ra.tobytes())
            except BrokenPipeError as e:
                raise LoiPhongTo(MA_MA_HONG, "bộ mã hoá đã thoát giữa chừng") from e
            n += 1
            _in({"khung": n, "ms": round(dt, 1)})
    finally:
        try:
            ma_p.stdin.close()
        except OSError:
            pass
    rc_giai = giai_p.wait()
    rc_ma = ma_p.wait()
    if rc_giai != 0 or n == 0:
        raise LoiPhongTo(MA_GIAI_HONG, f"giải mã hỏng (mã {rc_giai}, {n} khung): "
                                       f"{_duoi(b''.join(loi_giai))}")
    if rc_ma != 0:
        raise LoiPhongTo(MA_MA_HONG, f"mã hoá hỏng (mã {rc_ma}): {_duoi(b''.join(loi_ma))}")
    # ru_maxrss: BYTE trên macOS, KB trên Linux — cùng phép đổi của `test_upscale.py`. Windows không
    # có `resource` ⇒ 0 = «không đo được» (dòng cuối vẫn đủ khoá, người đọc biết đó là thiếu số).
    if sys.platform.startswith("win"):
        dinh_mb = 0.0
    else:
        import resource
        dinh = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        dinh_mb = dinh / (1 << 20) if sys.platform == "darwin" else dinh / 1024
    return {
        "xong": True,
        "khung": n,
        "ep": ep,
        "nap_ms": round(nap_ms, 1),
        "ms_mang_moi_khung": round(t_mang / n, 1),
        "ms_tong_moi_khung": round((time.perf_counter() - t0) * 1000.0 / n, 1),
        "rss_dinh_mb": round(dinh_mb, 1),
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="retouch.phong_to_video")
    ap.add_argument("--spec", required=True, help="JSON do Rust dựng (minimax/phongto_ai.rs)")
    ap.add_argument("--khong-canh-stdin", action="store_true",
                    help="chạy tay/bộ kiểm: không coi EOF stdin là lệnh chết")
    a = ap.parse_args(argv)
    if not a.khong_canh_stdin:
        threading.Thread(target=_canh_stdin, name="canh-stdin", daemon=True).start()
    try:
        spec = json.loads(a.spec)
        if not isinstance(spec, dict):
            raise ValueError("không phải đối tượng")
    except ValueError as e:
        sys.stderr.write(f"spec phóng to hỏng: {e}\n")
        return MA_SPEC_HONG
    try:
        _in(chay(spec))
        return 0
    except LoiPhongTo as e:
        for c in _CON:
            if c.poll() is None:
                c.kill()
        sys.stderr.write(str(e) + "\n")
        return e.ma


if __name__ == "__main__":
    sys.exit(main())
