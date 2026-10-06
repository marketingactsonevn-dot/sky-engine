# -*- coding: utf-8 -*-
"""
GATE ĐƯỜNG PHÓNG TO VIDEO BẰNG AI CỦA MINIMAX (HM-AI-30) — `retouch/phong_to_video.py`.

Trọng số thật (`realesr-general-x4v3.onnx`) CHƯA có trên máy làm lượt nối này, và bộ kiểm không được
đỏ vì thiếu một tài nguyên tuỳ chọn — nên MỌI phép ở đây chạy trên MODEL ĐỨNG THAY viết tay
(`_onnx_dung_thay.py`: đúng hợp đồng vào/ra của Real-ESRGAN, `Resize nearest ×4`, tuỳ chọn đảo màu).
Chúng canh ĐƯỜNG ỐNG, không canh chất lượng — không một con số tốc độ/độ nét nào ở đây nói về model thật.

  1 · vòng ô của video = vòng ô của ảnh (`upscale.nang_voi_session`), ghép KHÔNG đường nối: khung lớn
      hơn cửa sổ, có ô rìa — với model nearest thì kết quả phải TRÙNG BIT bản lặp pixel;
  2 · mạng THẬT SỰ chạy trên từng khung — model đảo màu cho ra khung đảo (Lanczos không thể);
  3 · ×2 = ×4 rồi hạ (INTER_AREA), khổ ĐÚNG;
  4 · chạy thật với ffmpeg + ĐÚNG argv Rust dựng (bản ghi vàng `phong_to_ai_argv.json`, Rust canh cùng
      file): số khung vào = ra, khổ ×2, tiếng aac chép nguyên, màu KHÔNG trôi (ma trận hai chiều khớp);
  5 · thiếu model ⇒ mã 3 + câu tiếng người, KHÔNG đẻ ffmpeg; spec hỏng ⇒ mã 2;
  6 · DÂY SINH TỬ: đóng stdin giữa lượt ⇒ cả nhóm (Python + hai ffmpeg) chết, không cháu mồ côi;
  7 · nguồn XOAY (ma trận 90°) + thẻ nguồn: file ra đúng chiều hiển thị, không ma trận, thẻ còn (M2 26/09).
"""
from __future__ import annotations

import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import _onnx_dung_thay  # noqa: E402
from retouch import phong_to_video as ptv  # noqa: E402

# The stand-in runs on CPU — deterministic, no CoreML compile. Forced for THIS FILE only and restored afterwards:
# set at import time, the variable would live for the whole pytest session and leak into every later file.
_EP_CU = os.environ.get("RETOUCH_ESRGAN_EP")


def setup_module(_m=None) -> None:
    os.environ.setdefault("RETOUCH_ESRGAN_EP", "cpu")


def teardown_module(_m=None) -> None:
    if _EP_CU is None:
        os.environ.pop("RETOUCH_ESRGAN_EP", None)
    else:
        os.environ["RETOUCH_ESRGAN_EP"] = _EP_CU

BIN = ENGINE.parent / "app" / "src-tauri" / "binaries"
FFMPEG = next((str(p) for p in (BIN / "ffmpeg-aarch64-apple-darwin",) if p.is_file()), shutil.which("ffmpeg"))
FFPROBE = next((str(p) for p in (BIN / "ffprobe-aarch64-apple-darwin",) if p.is_file()), shutil.which("ffprobe"))
CAN_FFMPEG = pytest.mark.skipif(FFMPEG is None or FFPROBE is None, reason="không có ffmpeg/ffprobe")
ARGV = json.loads((Path(__file__).resolve().parent / "phong_to_ai_argv.json").read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def tmp() -> Path:
    d = Path(tempfile.mkdtemp(prefix="sky-ptv-"))
    yield d
    shutil.rmtree(d, ignore_errors=True)


def _session(tmp: Path, dao: bool = False):
    import onnxruntime as ort
    p = _onnx_dung_thay.ghi(str(tmp / f"dung-thay-{int(dao)}.onnx"), dao)
    return ort.InferenceSession(p, providers=["CPUExecutionProvider"]), p


# ── 1–3 · phép thuần trên từng khung ─────────────────────────────────────────────────────────────

def test_vong_o_video_trung_bit_ban_lap_pixel(tmp):
    s, _ = _session(tmp)
    rng = np.random.default_rng(7)
    # 700×400 > cửa sổ 320 ⇒ nhiều ô + ô rìa trượt vào trong; lẻ ở cả hai cạnh.
    k = rng.integers(0, 256, size=(401, 701, 3), dtype=np.uint8)
    ra = ptv.phong_khung(s, k, 4)
    assert ra.shape == (401 * 4, 701 * 4, 3) and ra.dtype == np.uint8
    assert np.array_equal(ra, np.repeat(np.repeat(k, 4, 0), 4, 1)), "ghép ô để lại đường nối/lệch"


def test_mang_that_su_chay_tren_khung(tmp):
    s, _ = _session(tmp, dao=True)
    k = np.full((50, 60, 3), 40, dtype=np.uint8)
    ra = ptv.phong_khung(s, k, 4)
    assert int(ra.mean()) == 215, f"model đảo màu mà khung ra trung bình {ra.mean():.1f} (≠ 255−40)"


def test_x2_la_x4_roi_ha_dung_kho(tmp):
    s, _ = _session(tmp)
    k = np.random.default_rng(1).integers(0, 256, size=(33, 47, 3), dtype=np.uint8)
    ra = ptv.phong_khung(s, k, 2)
    assert ra.shape == (66, 94, 3)
    # nearest ×4 rồi INTER_AREA ×½ = lặp pixel ×2 (mỗi ô 2×2 cùng một màu).
    assert np.array_equal(ra, np.repeat(np.repeat(k, 2, 0), 2, 1))
    with pytest.raises(ValueError):
        ptv.phong_khung(s, k, 3)


# ── 4–6 · chạy thật như Rust chạy ────────────────────────────────────────────────────────────────

def _clip(dich: Path, w: int, h: int, n: int) -> Path:
    subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y",
                    "-f", "lavfi", "-i", f"testsrc2=size={w}x{h}:rate=24:duration={n / 24}",
                    "-f", "lavfi", "-i", f"sine=frequency=440:duration={n / 24}",
                    "-c:v", "h264_videotoolbox", "-q:v", "80", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-shortest", str(dich)], check=True)
    return dich


def _spec(nguon: Path, tam: Path, model: str, w: int, h: int, muc: int) -> str:
    thay = {"@NGUON@": str(nguon), "@TAM@": str(tam), "192x128": f"{w * muc}x{h * muc}"}
    return json.dumps({
        "ffmpeg": FFMPEG,
        "giai": [thay.get(x, x) for x in ARGV["giai"]],
        "ma": [thay.get(x, x) for x in ARGV["ma"]],
        "rong": w, "cao": h, "muc": muc, "model": model,
    })


def _probe(p: Path) -> dict:
    r = subprocess.run([FFPROBE, "-v", "error", "-count_frames", "-show_entries",
                        "stream=codec_type,codec_name,width,height,nb_read_frames", "-of", "json", str(p)],
                       capture_output=True, text=True, check=True)
    return {s["codec_type"]: s for s in json.loads(r.stdout)["streams"]}


def _chay(spec: str, **kw) -> subprocess.Popen:
    return subprocess.Popen([sys.executable, "-m", "retouch.phong_to_video", "--spec", spec], cwd=str(ENGINE),
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            env={**os.environ, "PYTHONUNBUFFERED": "1"}, **kw)


def _cho(p: subprocess.Popen, han: float) -> tuple[bytes, bytes]:
    """Đợi xong mà KHÔNG đóng stdin trước — stdin là dây sinh tử: `communicate()` đóng nó ngay và
    tiến trình (đúng thiết kế) tự giết mình với mã 130. Rust giữ ống mở suốt lượt; ở đây cũng vậy."""
    import threading
    kq: dict[str, bytes] = {}
    t = [threading.Thread(target=lambda k=k, o=o: kq.__setitem__(k, o.read()))
         for k, o in (("out", p.stdout), ("err", p.stderr))]
    for x in t:
        x.start()
    p.wait(timeout=han)
    for x in t:
        x.join(timeout=5)
    p.stdin.close()
    return kq.get("out", b""), kq.get("err", b"")


def _khung_dau(p: Path, w: int, h: int) -> np.ndarray:
    r = subprocess.run([FFMPEG, "-v", "error", "-i", str(p), "-frames:v", "1", "-vf",
                        f"scale={w}:{h}:flags=area:in_color_matrix=bt601,format=rgb24",
                        "-f", "rawvideo", "pipe:1"], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.uint8).reshape(h, w, 3).astype(np.float32)


@CAN_FFMPEG
def test_chay_that_dung_argv_rust(tmp):
    _, model = _session(tmp)
    nguon = _clip(tmp / "nguon.mp4", 96, 64, 12)
    tam = tmp / ".ra.mp4.dangghi"
    p = _chay(_spec(nguon, tam, model, 96, 64, 2))
    out, err = _cho(p, 120)
    assert p.returncode == 0, err.decode()
    dong = [json.loads(x) for x in out.decode().splitlines()]
    assert [d["khung"] for d in dong[:-1]] == list(range(1, 13)), "tiến độ phải đếm đủ từng khung"
    cuoi = dong[-1]
    assert cuoi["xong"] and cuoi["khung"] == 12 and cuoi["ep"] == "CPUExecutionProvider"
    assert cuoi["rss_dinh_mb"] > 0 and cuoi["ms_mang_moi_khung"] >= 0
    pr = _probe(tam)
    assert (pr["video"]["width"], pr["video"]["height"]) == (192, 128)
    assert int(pr["video"]["nb_read_frames"]) == 12, "số khung ra ≠ vào"
    assert pr["audio"]["codec_name"] == "aac", "tiếng phải được chép nguyên"
    # T10 (26/09): file ra của nhánh AI mang nhãn «AI-enhanced» (IPTC composite…), khác nhãn video sinh.
    the = json.loads(subprocess.run([FFPROBE, "-v", "error", "-show_entries", "format_tags=comment,description",
                                     "-of", "json", str(tam)], capture_output=True, text=True, check=True).stdout)
    the = the.get("format", {}).get("tags", {})
    assert the.get("comment", "").startswith("AI-enhanced"), the
    assert the.get("description", "").endswith("compositeWithTrainedAlgorithmicMedia"), the
    # Màu không trôi: sai khác TỪNG ĐIỂM (không phải trung bình khung — trung bình triệt tiêu lệch
    # ma trận: đối chứng 24/09 lệch bt709↔bt601 chỉ trôi 0,5 mức trung bình). Đo 24/09: khớp ma trận
    # 2,07 mức/điểm (nén h264 ở 96×64), cố ý lệch ma trận 6,34 ⇒ ngưỡng 3,5 tách được hai ca.
    lech = float(np.abs(_khung_dau(nguon, 96, 64) - _khung_dau(tam, 96, 64)).mean())
    assert lech <= 3.5, f"màu trôi {lech:.2f} mức/điểm sau vòng rgb24"


@CAN_FFMPEG
def test_nguon_xoay_dung_chieu_va_giu_the(tmp):
    """M2 (26/09): nguồn LƯU 96×64 + ma trận xoay 90° (hiển thị 64×96) + title. Rust đưa Python khổ
    HIỂN THỊ (`phongto::doc_anh_chup`), giải mã tự xoay (argv vàng không còn `-noautorotate`) ⇒ file ra
    128×192, KHÔNG ma trận (trình phát không xoay thêm), hình trùng khung nguồn đã xoay, thẻ nguồn còn
    (`-map_metadata 1`). Đối chứng âm: cùng khung ra so với nguồn xoay NGƯỢC chiều phải lệch xa."""
    _, model = _session(tmp)
    goc = _clip(tmp / "goc_xoay.mp4", 96, 64, 12)
    xoay = tmp / "xoay.mp4"
    subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-display_rotation", "90", "-i", str(goc),
                    "-c", "copy", "-metadata", "title=Nguồn thử", str(xoay)], check=True)
    tam = tmp / ".xoay.mp4.dangghi"
    p = _chay(_spec(xoay, tam, model, 64, 96, 2))
    out, err = _cho(p, 120)
    assert p.returncode == 0, err.decode()
    pr = _probe(tam)
    assert (pr["video"]["width"], pr["video"]["height"]) == (128, 192)
    assert int(pr["video"]["nb_read_frames"]) == 12 and pr["audio"]["codec_name"] == "aac"
    j = json.loads(subprocess.run([FFPROBE, "-v", "error", "-show_streams", "-show_format", "-of", "json", str(tam)],
                                  capture_output=True, text=True, check=True).stdout)
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    assert not any("rotation" in d for d in v.get("side_data_list", [])), v.get("side_data_list")
    nguon = _khung_dau(xoay, 64, 96)                      # ffmpeg tự xoay ⇒ khung HIỂN THỊ của nguồn
    ra = _khung_dau(tam, 64, 96)
    lech = float(np.abs(nguon - ra).mean())
    lech_nguoc = float(np.abs(np.rot90(nguon, 2) - ra).mean())
    assert lech <= 3.5, f"hình ra không trùng khung nguồn đã xoay ({lech:.2f} mức/điểm)"
    assert lech_nguoc > 4 * max(lech, 1.0), f"đối chứng âm không tách được ({lech_nguoc:.2f} so {lech:.2f})"
    assert j["format"]["tags"].get("title") == "Nguồn thử", j["format"]["tags"]


@CAN_FFMPEG
def test_thieu_model_va_spec_hong(tmp):
    nguon = tmp / "khong-can.mp4"
    p = _chay(_spec(nguon, tmp / ".x.dangghi", str(tmp / "khong-co.onnx"), 96, 64, 2))
    _, err = _cho(p, 30)
    assert p.returncode == ptv.MA_THIEU_MODEL
    assert "realesr-general-x4v3.onnx" in err.decode() and "Trung tâm cấu hình" in err.decode()
    assert not (tmp / ".x.dangghi").exists(), "thiếu model mà vẫn đẻ encoder"
    p = _chay('{"ffmpeg": 1}')
    _cho(p, 30)
    assert p.returncode == ptv.MA_SPEC_HONG


def _nhom_con_song(pgid: int) -> bool:
    try:
        os.killpg(pgid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:          # chỉ còn xác chưa ai gặt — không phải «còn sống» (đo lenh.rs)
        return False


@CAN_FFMPEG
def test_dong_stdin_giet_ca_nhom(tmp):
    _, model = _session(tmp)
    nguon = _clip(tmp / "dai.mp4", 160, 96, 240)
    tam = tmp / ".dai.mp4.dangghi"
    # Đứng đầu nhóm riêng — đúng như `lenh_nhom` của Rust.
    p = _chay(_spec(nguon, tam, model, 160, 96, 4), process_group=0)
    assert p.stdout.readline(), "chưa có khung nào trước khi huỷ"
    p.stdin.close()                                       # cha «chết»: kernel đóng ống
    han = time.monotonic() + 5
    while _nhom_con_song(p.pid) and time.monotonic() < han:
        time.sleep(0.02)
    con_song = _nhom_con_song(p.pid)
    if con_song:
        os.killpg(p.pid, signal.SIGKILL)
    p.wait(timeout=5)
    assert not con_song, "đóng stdin mà nhóm (Python/ffmpeg) còn sống sau 5 s"


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
