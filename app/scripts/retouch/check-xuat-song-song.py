#!/usr/bin/env python3
"""
CỔNG «XUẤT LÔ NHIỀU SUẤT KHÔNG ĐƯỢC ĐỔI MỘT LỜI HỨA NÀO» — `check:xuat:songsong` (R3b, 12/09).

    ../engine/.venv/bin/python scripts/retouch/check-xuat-song-song.py

═══════════════════════════════════════════════════════════════════════════════════════════════
VÌ SAO CÓ CỔNG NÀY
═══════════════════════════════════════════════════════════════════════════════════════════════
Phát hiện C09 đo được 2,46× «đang bỏ trên bàn» rồi đề nghị nâng `workers` của `JOBS`. Đề nghị
ấy SAI CHỖ: `Jobs(workers=N)` cho N **JOB** chạy cùng lúc, còn một lô 500 ảnh là ĐÚNG MỘT job
chạy trong một vòng `for` tuần tự. 12/09 chỗ thật được sửa — vòng ảnh trong `_render_batch`
thành một pool luồng, số suất đi theo RAM máy (`ramtran.so_luong_xuat_song_song`).

Mở nhiều suất trong một tiến trình là chạm vào bốn lời hứa cũ cùng một lúc, và cả bốn đều hỏng
IM LẶNG nếu hỏng:
    ① ẢNH RA PHẢI GIỐNG HỆT — song song không được đổi một pixel nào.
    ② SỔ PHẢI ĐẾM ĐÚNG — `job.done += 1` từ nhiều luồng là chỗ kinh điển để mất một ảnh khỏi
      thanh tiến trình mà không ai biết.
    ③ BẤM DỪNG LÀ DỪNG CẢ LÔ — không phải chỉ cái ảnh đang cầm. Đây đúng họ lỗi `huyQuetMat`
      («bấm Dừng mà vẫn ra file») mà kho này đã trả giá một lần.
    ④ MỘT ẢNH HỎNG KHÔNG GIẾT LÔ (X3, 07/08) — vẫn phải đúng khi nó hỏng ở suất thứ ba.
Bốn cổng XS-3…XS-6 dưới đây là bốn lời hứa ấy, mỗi cái một phép HÀNH VI.

═══════════════════════════════════════════════════════════════════════════════════════════════
VÌ SAO ĐO BẰNG `render_file` GIẢ Ở BA PHÉP CUỐI
═══════════════════════════════════════════════════════════════════════════════════════════════
Đếm sổ, huỷ giữa chừng và ảnh hỏng là chuyện của LỚP ĐIỀU PHỐI, không phải của pixel. Dựng
chúng bằng ảnh 45 MP thật là một cổng 5 phút mà không ai chạy; dựng bằng một `render_file` giả
(ngủ 0,2 s rồi trả một entry) là cùng một phép thử trong 3 giây. Phép ① thì ngược lại — nó
PHẢI đi qua pixel thật, nên XS-2 render ảnh thật (thu nhỏ còn 900 px để cổng vẫn dưới một phút)
và so sha256 từng file giữa lượt 1 suất và lượt 3 suất.

═══════════════════════════════════════════════════════════════════════════════════════════════
ĐỐI CHỨNG ĐỎ — CHẠY MỖI LƯỢT
═══════════════════════════════════════════════════════════════════════════════════════════════
Khoá `xuat:songsong:phachoi` (KHÔNG mang tiền tố `check:`) ép `so_luong_xuat_song_song_hieu_luc`
luôn trả 1 — tức dựng lại đúng cảnh «bản vá chưa nối vào đâu». Bộ phép phải ĐỎ ở XS-3.
"""
from __future__ import annotations

import hashlib
import os
import shutil
import sys
import tempfile
import threading
import time
from pathlib import Path

GOC = Path(__file__).resolve().parents[3]
ENGINE = GOC / "engine"
DEMO = GOC / "Demo" / "Ảnh Raw demo"
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(ENGINE / "server"))

xanh = do = 0


def ok(ten: str, dieu_kien: bool, ghi: str = "") -> bool:
    global xanh, do
    if dieu_kien:
        xanh += 1
        print(f"  ✓ {ten}" + (f" — {ghi}" if ghi else ""))
    else:
        do += 1
        print(f"  ✗ {ten}" + (f" — {ghi}" if ghi else ""))
    return bool(dieu_kien)


GIB = 1024 ** 3


#: Preset THẬT cho XS-2 — cùng bộ với `bench/do_job_song_song.py`. Phải là preset có dò mặt +
#: mặt nạ + bóp mặt: đó mới là phần dùng chung ô nhớ giữa các luồng, tức phần mà một lỗi song
#: song sẽ lộ ra. Một lượt render với `params` rỗng chỉ giải mã rồi ghi — nó không chạm vào
#: chỗ nguy hiểm nào, nên xanh ở đó là một lời hứa suông.
PRESET = {
    "color": {"temperature": 8.0, "exposure": 0.15, "contrast": 12.0,
              "highlights": -22.0, "shadows": 18.0, "vibrance": 14.0, "clarity": 8.0},
    "skin": {"freq_sep": 45.0, "texture": 15.0},
    "blemish": {"blemish_amount": 55.0},
    "reshape": {"v_shape_l": 15.0, "v_shape_r": 15.0, "jaw_l": -20.0, "jaw_r": -20.0},
}


def _job(service, n: int, out_dir: Path, paths: list[str] | None = None, params: dict | None = None):
    ph = [{"path": (paths[i] if paths else f"/khong-co/{i}.jpg"),
           "params": (params or {})} for i in range(n)]
    return service.Job(id=f"gate{n}", photos=ph, total=n,
                       settings={"outputDir": str(out_dir), "format": "jpg", "quality": 92,
                                 "suffix": "_gate"})


def _gia_render(giay: float = 0.2, hong_o: int = -1):
    """`render_file` GIẢ: ghi lại tên luồng, ngủ `giay`, trả một entry như thật."""
    dem = {"luong": set(), "goi": 0}
    khoa = threading.Lock()

    def f(ph, settings, cb=None):
        with khoa:
            dem["goi"] += 1
            stt = dem["goi"]
            dem["luong"].add(threading.current_thread().name)
        het = time.monotonic() + giay
        while time.monotonic() < het:                 # nhịp nhỏ để `cb` được hỏi như thật
            time.sleep(0.02)
            if cb is not None and not cb(0.5, "gia"):
                from retouch.pipeline import Cancelled
                raise Cancelled()
        if hong_o >= 0 and stt == hong_o:
            raise RuntimeError("ảnh giả hỏng có chủ đích")
        return {"path": f"{settings['outputDir']}/gia_{stt}.jpg", "bytes": 1}

    return f, dem


def main() -> int:
    from retouch import pipeline, ramtran
    import service

    # ── XS-1 · SỐ SUẤT ĐI THEO RAM MÁY, VÀ MÁY NHỎ KHÔNG ĐỔI MỘT BYTE HÀNH VI ───────────────
    b = ramtran.so_luong_xuat_song_song
    ok("XS-1 máy 8 GiB ⇒ 1 suất (y hệt hôm nay)", b(8 * GIB) == 1, str(b(8 * GIB)))
    ok("XS-1b máy 16 GiB ⇒ 1 suất — WS-RETOUCH: «máy 16 GB vẫn sát trần với ảnh 45 MP», "
       "nền một ảnh đã 8,2 GB", b(16 * GIB) == 1, str(b(16 * GIB)))
    ok("XS-1c RAM KHÔNG đọc được (0) ⇒ chọn phía an toàn: 1 suất", b(0) == 1, str(b(0)))
    ok("XS-1d 32 GiB ⇒ 2 · 64 GiB ⇒ 3 · 128 GiB ⇒ 3 (trần 3 vì đo được: MỘT suất đã ăn 5,38 "
       "nhân — render vốn đã đa luồng — ba suất mới lên 7,19 nhân, nên suất thứ tư mua RAM mà "
       "gần như không mua thêm nhân)",
       (b(32 * GIB), b(64 * GIB), b(128 * GIB)) == (2, 3, 3),
       str((b(32 * GIB), b(64 * GIB), b(128 * GIB))))
    ok("XS-1e biến môi trường ép được (cửa truy lỗi), và vẫn bị TRẦN 3 chặn",
       ramtran.so_luong_xuat_song_song_hieu_luc({"RETOUCH_XUAT_SONG_SONG": "1"}) == 1
       and ramtran.so_luong_xuat_song_song_hieu_luc({"RETOUCH_XUAT_SONG_SONG": "99"}) == 3)

    tam = Path(tempfile.mkdtemp(prefix="xuat_ss_"))
    that_render = pipeline.render_file
    try:
        # ── XS-2 · ẢNH THẬT: 1 suất và 3 suất phải ra file TRÙNG BIT ────────────────────────
        nho = tam / "nho"
        nho.mkdir(parents=True, exist_ok=True)
        try:
            import cv2
            from retouch import core
            nguon = []
            for ten in ["BCPP_09072026_L1_12.JPG", "BCPP_16062026_L1_11.JPG",
                        "BCPP_24062026_L1 - 22.JPG"]:
                src = core.imread(str(DEMO / ten))
                if src is None:
                    continue
                h, w = src.shape[:2]
                s = 900 / max(h, w)
                p = nho / ten
                cv2.imwrite(str(p), cv2.resize(src, (round(w * s), round(h * s)),
                                               interpolation=cv2.INTER_AREA))
                nguon.append(str(p))
        except Exception as exc:                       # noqa: BLE001
            nguon = []
            print(f"    (không dựng được ảnh nhỏ: {exc})")
        if len(nguon) >= 2:
            sha = {}
            for suat in (1, 3):
                d = tam / f"that{suat}"
                d.mkdir(parents=True, exist_ok=True)
                os.environ["RETOUCH_XUAT_SONG_SONG"] = str(suat)
                j = _job(service, len(nguon), d, nguon, PRESET)
                t0 = time.perf_counter()
                service._render_batch(j)
                sha[suat] = ({p.name: hashlib.sha256(p.read_bytes()).hexdigest()[:16]
                              for p in sorted(d.glob("*.jpg"))}, j.state, j.done, j.skipped,
                             time.perf_counter() - t0)
            os.environ.pop("RETOUCH_XUAT_SONG_SONG", None)
            m1, m3 = sha[1], sha[3]
            ok(f"XS-2 ảnh THẬT: {len(nguon)} ảnh ra ĐÚNG {len(nguon)} file ở cả 1 suất và 3 suất",
               len(m1[0]) == len(nguon) and len(m3[0]) == len(nguon),
               f"1 suất {len(m1[0])} file · 3 suất {len(m3[0])} file")
            ok("XS-2b TRÙNG BIT: sha256 từng file ở 3 suất = ở 1 suất (song song không được "
               "đổi một pixel nào)", m1[0] == m3[0],
               f"{m1[4]:.1f} s → {m3[4]:.1f} s" if m1[0] == m3[0] else
               f"lệch: {sorted(set(m1[0].items()) ^ set(m3[0].items()))[:2]}")
            ok("XS-2c sổ khớp ở cả hai đường: state=done · done=N · không ảnh nào bị bỏ",
               m1[1] == m3[1] == "done" and m1[2] == m3[2] == len(nguon)
               and not m1[3] and not m3[3],
               f"1 suất {m1[1]}/{m1[2]} · 3 suất {m3[1]}/{m3[2]}")
        else:
            ok("XS-2 ảnh THẬT trùng bit giữa 1 suất và 3 suất", False,
               "không dựng được ảnh nhỏ từ Demo — cổng KHÔNG được xanh khi không đo được gì")

        # ── XS-3 · CÓ THẬT SỰ CHẠY SONG SONG KHÔNG (đối chứng dương của chính cơ chế) ───────
        os.environ["RETOUCH_XUAT_SONG_SONG"] = "3"
        gia, dem = _gia_render(0.2)
        pipeline.render_file = gia
        d = tam / "ss"; d.mkdir(exist_ok=True)
        j = _job(service, 6, d)
        t0 = time.perf_counter()
        service._render_batch(j)
        dt = time.perf_counter() - t0
        ok("XS-3 6 ảnh × 0,2 s ở 3 suất xong trong < 0,8 s (nối tiếp sẽ là ≥ 1,2 s) — đây là "
           "phép chứng cơ chế song song CÓ CHẠY, không phải một con số đẹp",
           dt < 0.8, f"{dt:.2f} s · {len(dem['luong'])} luồng khác nhau đã render")
        ok("XS-3b nhiều hơn một luồng đã thật sự render", len(dem["luong"]) >= 2,
           ", ".join(sorted(dem["luong"])[:4]))
        ok("XS-3c KHÔNG luồng nào sống quá lô (giết cha phải giết con)",
           not [t for t in threading.enumerate() if t.name.startswith("xuat-")],
           ", ".join(t.name for t in threading.enumerate() if t.name.startswith("xuat-")) or "sạch")

        # ── XS-4 · SỔ ĐẾM DƯỚI NHIỀU LUỒNG (`job.done += 1` không nguyên tử) ────────────────
        gia, dem = _gia_render(0.0)
        pipeline.render_file = gia
        d = tam / "dem"; d.mkdir(exist_ok=True)
        j = _job(service, 300, d)
        service._render_batch(j)
        ok("XS-4 300 ảnh ở 3 suất ⇒ `job.done` ĐÚNG 300 và `outputs` đúng 300 mục (mất một "
           "ảnh khỏi thanh tiến trình là một màn hình nói dối)",
           j.done == 300 and len(j.outputs) == 300 and j.state == "done",
           f"done={j.done} · outputs={len(j.outputs)} · {j.state}")

        # ── XS-5 · BẤM DỪNG LÀ DỪNG CẢ LÔ, KHÔNG CHỈ ẢNH ĐANG CẦM ──────────────────────────
        gia, dem = _gia_render(0.4)
        pipeline.render_file = gia
        d = tam / "huy"; d.mkdir(exist_ok=True)
        j = _job(service, 12, d)
        th = threading.Thread(target=service._render_batch, args=(j,), name="gate-huy")
        t0 = time.perf_counter()
        th.start()
        time.sleep(0.5)
        j.cancel.set()
        th.join(timeout=20)
        dt = time.perf_counter() - t0
        ok("XS-5 bấm Dừng ⇒ lô về `cancelled` và dừng trong vòng 2 s (12 ảnh × 0,4 s chạy hết "
           "sẽ là ≥ 1,6 s ở 3 suất)", j.state == "cancelled" and dt < 2.0 and not th.is_alive(),
           f"{j.state} · {dt:.2f} s · đã render {dem['goi']}/12")
        ok("XS-5b Dừng rồi thì KHÔNG ảnh nào nữa được render (đúng họ lỗi «bấm Dừng mà vẫn ra "
           "file» của `huyQuetMat`)", dem["goi"] < 12, f"{dem['goi']}/12 ảnh đã vào render")

        # ── XS-6 · MỘT ẢNH HỎNG KHÔNG GIẾT LÔ, KỂ CẢ Ở SUẤT THỨ BA (X3, 07/08) ─────────────
        gia, dem = _gia_render(0.05, hong_o=2)
        pipeline.render_file = gia
        d = tam / "hong"; d.mkdir(exist_ok=True)
        j = _job(service, 9, d)
        service._render_batch(j)
        ok("XS-6 một ảnh hỏng giữa lô song song ⇒ 8 ảnh vẫn ra, lô vẫn `done`, ảnh hỏng nằm "
           "trong `skipped` (không nuốt mất)",
           j.done == 8 and len(j.skipped) == 1 and j.state == "done",
           f"done={j.done} · skipped={len(j.skipped)} · {j.state}")
    finally:
        pipeline.render_file = that_render
        os.environ.pop("RETOUCH_XUAT_SONG_SONG", None)
        shutil.rmtree(tam, ignore_errors=True)

    print(f"\n{'✅' if do == 0 else '❌'} {xanh} xanh · {do} đỏ\n")
    return 1 if do else 0


if __name__ == "__main__":
    if os.environ.get("XUAT_SS_PHA_CHOI") == "1":
        # PHÁ CHƠI: ép số suất luôn = 1, tức dựng lại đúng cảnh «bản vá chưa nối vào đâu».
        from retouch import ramtran as _rt
        _rt.so_luong_xuat_song_song_hieu_luc = lambda env=None: 1                 # noqa: E731
        print("⚠ PHÁ CHƠI: số suất bị ép về 1 — bộ phép PHẢI đỏ ở XS-3\n")
        ma = main()
        print("✅ đối chứng đỏ ĐẠT: cổng đã đỏ đúng như phải thế\n" if ma != 0
              else "❌ đối chứng đỏ TRƯỢT: cổng vẫn xanh khi đường song song không chạy\n")
        sys.exit(0 if ma != 0 else 1)
    sys.exit(main())
