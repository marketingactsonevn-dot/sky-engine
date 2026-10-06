"""
Bộ kiểm CHỐNG GHI-ĐÈ CHÉO LÔ — `_dat_cho_xuat` / `_ghi_giu_cho` (REL 27/08).

=================================================================================================
LỖ ĐANG BỊT, VÀ VÌ SAO GATE4 CŨ KHÔNG ĐỦ
=================================================================================================
`gate4_khong_ghi_de` (test_kenh_xuat.py) chỉ canh TRONG một lô: dict `da_dat` sống trong RAM
của một lượt `_ghi_theo_kenh`. Hai lô xuất khác nhau — Đại ca bấm Export hai lần liền tay,
hoặc hai cửa sổ app cùng đổ về một thư mục — không nhìn thấy dict của nhau: lô sau lặng lẽ
`os.replace` đè file khách đã xuất của lô trước. Mất ảnh KHÔNG lời báo là loại lỗi tệ nhất
của một app xuất ảnh cho studio.

Chính sách mới (xem docstring `_dat_cho_xuat` trong pipeline.py):
  · tên chưa tồn tại → giữ nguyên vẹn;  đã tồn tại → ` (2)`, ` (3)`… kiểu Finder;
  · chốt tên bằng ĐẶT CHỖ `O_CREAT|O_EXCL` — nguyên tử ở tầng hệ file, không có cửa sổ
    «exists() rồi mới ghi»;
  · ghi hỏng thì trả chỗ (`_tra_cho_xuat`), không đụng file của lô khác.

=================================================================================================
NĂM GATE
=================================================================================================
    gate A1  chéo lô TUẦN TỰ, đi trọn đường export thật (`_render_canvas_file`): lần hai ra
             ` (2)`, file lần một không đổi một byte, kết quả mang `nameDeDup`
    gate A2  chéo lô ĐỒNG THỜI THẬT: 2 TIẾN TRÌNH × 30 lượt giành cùng một tên trong cùng
             thư mục — đủ 60 file, không mất, không đè, nội dung từng file đúng của người ghi
    gate A3  ghi hỏng (ném / trả False) → chỗ đã đặt được TRẢ, file cũ nguyên vẹn, và lượt
             xuất lại sau đó KHÔNG bị đẩy oan sang ` (2)`
    gate A4  2 LUỒNG × 100 lượt đặt chỗ cùng tên — 200 đường dẫn không trùng cái nào
    gate A5  tên dài quá ngưỡng: bản ` (n)` vẫn qua lưới `_ten_an_toan`, hai bản không đè nhau

Gate A2/A4 là phép thử ĐỒNG THỜI thật (process/thread thật, không mock đồng hồ) — chính vì
thế mà `_dat_cho_xuat` phải là O_EXCL: bản mutation «exists() rồi mới tạo» trượt A2/A4, còn
bản «không đặt chỗ» trượt A1 tất định (đã phá thử lúc dựng gate, xem sổ REL 27/08).

Chạy:  engine/.venv/bin/python tests/test_xuat_cheo_lo.py
"""
from __future__ import annotations

import multiprocessing as mp
import shutil
import sys
import tempfile
import threading
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, pipeline                  # noqa: E402

_TMP: Path | None = None


def _tmp() -> Path:
    global _TMP
    if _TMP is None:
        _TMP = Path(tempfile.mkdtemp(prefix="xuat-cheo-lo-"))
    return _TMP


def _xuat_canvas(out_dir: Path, mau: str = "#ff8800") -> dict:
    """MỘT lượt export thật qua `_render_canvas_file` — đường nhẹ nhất đi trọn khối đặt tên
    + `_ghi_giu_cho` (không model, không ảnh nguồn), nhưng vẫn là ĐÚNG mã sản xuất."""
    photo = {"canvas": {"w": 64, "h": 48, "background": {"type": "color", "color": mau}},
             "outName": "LO-XUAT"}
    settings = {"outputDir": str(out_dir), "format": "png", "metadata": False}
    return pipeline._render_canvas_file(photo, settings)


# ─── gate A1 — chéo lô TUẦN TỰ qua đường export thật ────────────────────────────────────────

def test_a1_hai_lo_tuan_tu_khong_de() -> None:
    out_dir = _tmp() / "a1"
    r1 = _xuat_canvas(out_dir, "#ff0000")
    d1 = Path(r1["output"])
    assert d1.name == "LO-XUAT.png", f"lô đầu phải giữ NGUYÊN tên: {d1.name}"
    assert "nameDeDup" not in r1, "lô đầu không được mang cờ đổi tên"
    byte_1 = d1.read_bytes()

    r2 = _xuat_canvas(out_dir, "#0000ff")            # lô SAU — màu khác để bắt quả tang đè
    d2 = Path(r2["output"])
    assert d2.name == "LO-XUAT (2).png", f"lô sau phải ra ` (2)`: {d2.name}"
    assert r2.get("nameDeDup") == 2, f"kết quả phải mang nameDeDup=2 cho UI: {r2.get('nameDeDup')}"
    assert d1.read_bytes() == byte_1, "file của lô TRƯỚC bị đổi nội dung — đã có ghi đè"
    img2 = core.imread(d2)
    assert img2 is not None and int(img2[10, 10, 2]) < 60, "file (2) phải là ảnh của LÔ SAU (xanh)"

    r3 = _xuat_canvas(out_dir, "#00ff00")
    assert Path(r3["output"]).name == "LO-XUAT (3).png", "đếm phải tất định: lần ba là (3)"


# ─── gate A2 — chéo lô ĐỒNG THỜI thật: 2 tiến trình giành cùng tên ─────────────────────────

_SO_LUOT = 30


def _lo_con(out_dir: str, id_lo: int, q: "mp.Queue") -> None:
    """Thân một LÔ trong tiến trình con: 30 lượt đặt chỗ + ghi PNG mang dấu vân của lô."""
    try:
        # spawn re-import chính file này làm __main__ — khối `sys.path.insert` đầu file đã
        # chạy lại trong tiến trình con, nên import ở đây là import bình thường.
        from retouch import pipeline as pl          # noqa: PLC0415
        ket: list[tuple[str, int]] = []
        for i in range(_SO_LUOT):
            dst, _f, _r, _c, _lan = pl._dat_cho_xuat(Path(out_dir), "GIANH-TEN", "png")
            # Dấu vân: pixel R = id lô, G = số lượt — đọc lại là biết file của ai.
            anh = np.zeros((4, 4, 3), np.uint8)
            anh[:, :, 2] = id_lo
            anh[:, :, 1] = i
            if not pl._ghi_giu_cho(dst, anh, [], "png", {"metadata": False}, None):
                raise RuntimeError(f"ghi hỏng ở lượt {i}")
            ket.append((str(dst), i))
        q.put((id_lo, ket, None))
    except BaseException as exc:                     # noqa: BLE001 — lỗi con phải về cha
        q.put((id_lo, [], f"{type(exc).__name__}: {exc}"))


def test_a2_hai_tien_trinh_gianh_ten_khong_mat_khong_de() -> None:
    out_dir = _tmp() / "a2"
    out_dir.mkdir(parents=True)
    ctx = mp.get_context("spawn")                    # spawn = đúng kiểu tiến trình app thật dùng
    q: mp.Queue = ctx.Queue()
    ps = [ctx.Process(target=_lo_con, args=(str(out_dir), lo, q)) for lo in (1, 2)]
    for p in ps:
        p.start()
    goi = [q.get(timeout=120) for _ in ps]
    for p in ps:
        p.join(timeout=30)
    for id_lo, _k, loi in goi:
        assert loi is None, f"lô {id_lo} chết giữa chừng: {loi}"

    duong = [d for _id, ket, _l in goi for d, _v in ket]
    assert len(duong) == 2 * _SO_LUOT, f"thiếu lượt ghi: {len(duong)}"
    assert len(set(duong)) == len(duong), "HAI lô nhận TRÙNG một đường dẫn — cửa đua còn mở"
    tren_dia = sorted(p.name for p in out_dir.iterdir())
    assert len(tren_dia) == 2 * _SO_LUOT, (
        f"số file trên đĩa {len(tren_dia)} ≠ {2 * _SO_LUOT} lượt ghi — có file bị nuốt")
    # Nội dung TỪNG file phải đúng của người đã được trả tên đó — đè nhau là sai dấu vân.
    for id_lo, ket, _l in goi:
        for i, (d, _v) in enumerate(ket):
            anh = core.imread(Path(d))
            assert anh is not None, f"file {d} của lô {id_lo} không đọc được"
            assert int(anh[0, 0, 2]) == id_lo and int(anh[0, 0, 1]) == i, (
                f"file {Path(d).name} mang dấu vân lô {int(anh[0, 0, 2])}/lượt "
                f"{int(anh[0, 0, 1])}, chờ lô {id_lo}/lượt {i} — ĐÃ CÓ GHI ĐÈ CHÉO LÔ")


# ─── gate A3 — ghi hỏng thì trả chỗ, không phá file cũ, không đẩy oan sang (2) ──────────────

def test_a3_ghi_hong_tra_cho() -> None:
    out_dir = _tmp() / "a3"
    out_dir.mkdir(parents=True)
    cu = out_dir / "LO-XUAT.png"
    cu.write_bytes(b"anh cua lo truoc")              # file khách của lô trước

    goc = pipeline._ghi_file_xuat
    try:
        def _no(*_a, **_k):
            raise OSError(28, "gia lap day dia")
        pipeline._ghi_file_xuat = _no
        dst, *_rest = pipeline._dat_cho_xuat(out_dir, "LO-XUAT", "png")
        assert dst.name == "LO-XUAT (2).png"
        try:
            pipeline._ghi_giu_cho(dst, np.zeros((2, 2, 3), np.uint8), [], "png",
                                  {"metadata": False}, None)
            raise AssertionError("phải ném OSError giả lập")
        except OSError:
            pass
        assert not dst.exists(), "chỗ đã đặt phải được TRẢ khi ghi ném lỗi"

        pipeline._ghi_file_xuat = lambda *_a, **_k: False
        dst2, *_rest = pipeline._dat_cho_xuat(out_dir, "LO-XUAT", "png")
        assert dst2.name == "LO-XUAT (2).png", "chỗ đã trả phải dùng lại được — không đẩy sang (3)"
        assert pipeline._ghi_giu_cho(dst2, np.zeros((2, 2, 3), np.uint8), [], "png",
                                     {"metadata": False}, None) is False
        assert not dst2.exists(), "trả chỗ cả khi ghi trả False"
    finally:
        pipeline._ghi_file_xuat = goc
    assert cu.read_bytes() == b"anh cua lo truoc", "file lô trước phải nguyên vẹn qua mọi lỗi"
    # Sau bão lỗi: một lượt ghi thật vẫn về đúng ` (2)` — tên không bị «đốt» vĩnh viễn.
    r = _xuat_canvas(out_dir)
    assert Path(r["output"]).name == "LO-XUAT (2).png", r["output"]


# ─── gate A4 — 2 luồng × 100 lượt đặt chỗ: không trùng một đường nào ────────────────────────

def test_a4_hai_luong_dat_cho_khong_trung() -> None:
    out_dir = _tmp() / "a4"
    out_dir.mkdir(parents=True)
    nhan: list[list[str]] = [[], []]
    loi: list[BaseException | None] = [None, None]

    def _chay(idx: int) -> None:
        try:
            for _ in range(100):
                dst, *_r = pipeline._dat_cho_xuat(out_dir, "LUONG", "jpg")
                nhan[idx].append(str(dst))
        except BaseException as exc:                 # noqa: BLE001
            loi[idx] = exc

    luong = [threading.Thread(target=_chay, args=(i,)) for i in (0, 1)]
    for t in luong:
        t.start()
    for t in luong:
        t.join(timeout=60)
    assert loi == [None, None], f"luồng chết: {loi}"
    tat_ca = nhan[0] + nhan[1]
    assert len(tat_ca) == 200 and len(set(tat_ca)) == 200, (
        f"{200 - len(set(tat_ca))} cặp luồng nhận TRÙNG tên — O_EXCL không còn canh")


# ─── gate A5 — tên dài quá ngưỡng vẫn dedupe an toàn ────────────────────────────────────────

def test_a5_ten_dai_van_khong_de() -> None:
    out_dir = _tmp() / "a5"
    out_dir.mkdir(parents=True)
    stem = "ảnh-" + "рất-dài-" * 40                   # vượt xa trần 180 ký tự / 240 byte
    d1, f1, _r1, cat1, lan1 = pipeline._dat_cho_xuat(out_dir, stem, "jpg")
    d2, f2, _r2, cat2, lan2 = pipeline._dat_cho_xuat(out_dir, stem, "jpg")
    assert cat1 and cat2, "tên dài cỡ này phải bị cắt có báo"
    assert (lan1, lan2) == (1, 2)
    assert d1 != d2, "hai lần đặt cùng stem dài phải ra hai đường khác nhau"
    for f in (f1, f2):
        assert len(f) <= 180 and len(f.encode("utf-8")) <= 240, f"tên vượt trần: {f!r}"


TESTS = [
    ("tuần tự", "a1_hai_lo_tuan_tu", test_a1_hai_lo_tuan_tu_khong_de),
    ("đồng thời", "a2_hai_tien_trinh_gianh_ten", test_a2_hai_tien_trinh_gianh_ten_khong_mat_khong_de),
    ("hỏng ghi", "a3_ghi_hong_tra_cho", test_a3_ghi_hong_tra_cho),
    ("đồng thời", "a4_hai_luong_dat_cho", test_a4_hai_luong_dat_cho_khong_trung),
    ("tên dài", "a5_ten_dai_van_khong_de", test_a5_ten_dai_van_khong_de),
]


def main() -> int:
    ok = True
    try:
        for group, name, fn in TESTS:
            t0 = time.time()
            try:
                fn()
                print(f"  ĐẠT  [{group}] {name}  ({time.time() - t0:.1f}s)")
            except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
                ok = False
                print(f"  HỎNG [{group}] {name}: {type(exc).__name__}: {exc}")
    finally:
        if _TMP is not None:
            shutil.rmtree(_TMP, ignore_errors=True)
    print("=" * 72)
    print(("✓ " if ok else "✗ ") + f"chéo lô: {len(TESTS)} phép · "
          f"{len({g for g, _, _ in TESTS})} nhóm")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
