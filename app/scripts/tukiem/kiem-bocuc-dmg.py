#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""BỐ CỤC FINDER CỦA DMG — ĐỌC `.DS_Store`, KHÔNG HỎI QUYỀN (mã tay cũ `TAY-B3`, lô (vi) · 26/09 sau 3.5).

Câu hỏi: bốn mục của bản cài (app · Applications · pkg Python · hướng dẫn) có nằm đúng toạ độ `make-dmg.sh` đã khai,
cửa sổ đúng cỡ nền, icon 80 pt, nền là `.background/nen.png` không? Chụp cửa sổ Finder đòi quyền Automation/ghi màn
hình — lượt này KHÔNG xin quyền mới (lệnh brief) — nên đọc thẳng file `.DS_Store` mà Finder sẽ dùng để dựng cửa sổ:
  · bản mẫu trong repo `src-tauri/dmg-layout/DS_Store` (thứ `make-dmg.sh` chép vào khi không có quyền Finder);
  · (tuỳ chọn) `.DS_Store` bên trong một DMG thật — gắn CHỈ ĐỌC, `-nobrowse` (không hiện trong Finder), tháo ngay.
Giá trị mong đợi đọc từ CHÍNH `make-dmg.sh` (một chủ cho toạ độ) và `ve-nen-dmg.py` (cỡ nền), không chép tay.

Không chứng minh: Finder VẼ ra đúng như file nói (máy khác bật Path Bar, cỡ chữ hệ thống) — đó là phép nhìn, còn mở.

Mỗi lượt tự chạy ĐỐI CHỨNG ÂM trên bản sao trong RAM: dời icon app 40 pt · đổi cỡ icon · bỏ nền ⇒ phải ĐỎ cả ba, không
thì thước hỏng và lượt ấy không được tính.

  python3 app/scripts/tukiem/kiem-bocuc-dmg.py [--dmg "releases/SKY Engine 1.1.dmg"]
Mã thoát: 0 xanh · 1 đỏ · 2 thước hỏng (đối chứng âm không đỏ / không đọc được file).
"""
from __future__ import annotations

import plistlib
import re
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

APP = Path(__file__).resolve().parents[2]
MAKE_DMG = APP / "scripts" / "make-dmg.sh"
VE_NEN = APP / "scripts" / "ve-nen-dmg.py"
MAU = APP / "src-tauri" / "dmg-layout" / "DS_Store"


# ── ĐỌC .DS_Store (định dạng «Bud1»: bộ cấp phát buddy + cây B, big-endian) ────────────────────────────
def _khoi(buf: bytes, dia_chi: int) -> tuple[int, int]:
    """Địa chỉ khối ⇒ (vị trí trong file, cỡ). 5 bit thấp là log2 cỡ; file có 4 byte đầu không tính."""
    return (dia_chi & ~0x1F) + 4, 1 << (dia_chi & 0x1F)


def doc_ds_store(buf: bytes) -> dict[str, dict[str, object]]:
    """{tên file: {mã cấu trúc: giá trị}} cho mọi bản ghi."""
    if buf[:8] != b"\x00\x00\x00\x01Bud1":
        raise ValueError("không phải .DS_Store (thiếu chữ ký Bud1)")
    goc, _, _ = struct.unpack_from(">III", buf, 8)
    p = goc + 4
    so_khoi = struct.unpack_from(">I", buf, p)[0]
    p += 8
    khoi = list(struct.unpack_from(f">{so_khoi}I", buf, p))
    p += 4 * ((so_khoi + 255) // 256 * 256)
    so_muc = struct.unpack_from(">I", buf, p)[0]
    p += 4
    muc: dict[str, int] = {}
    for _ in range(so_muc):
        n = buf[p]
        ten = buf[p + 1:p + 1 + n].decode("ascii")
        muc[ten] = struct.unpack_from(">I", buf, p + 1 + n)[0]
        p += 1 + n + 4
    if "DSDB" not in muc:
        raise ValueError("thiếu mục lục DSDB")
    vt, _ = _khoi(buf, khoi[muc["DSDB"]])
    nut_goc = struct.unpack_from(">I", buf, vt)[0]
    ra: dict[str, dict[str, object]] = {}

    def gia_tri(q: int) -> tuple[object, int]:
        kieu = buf[q:q + 4].decode("ascii")
        q += 4
        if kieu in ("long", "shor"):
            return struct.unpack_from(">I", buf, q)[0], q + 4
        if kieu == "bool":
            return bool(buf[q]), q + 1
        if kieu in ("type",):
            return buf[q:q + 4].decode("latin-1"), q + 4
        if kieu in ("comp", "dutc"):
            return struct.unpack_from(">Q", buf, q)[0], q + 8
        if kieu == "blob":
            n = struct.unpack_from(">I", buf, q)[0]
            return bytes(buf[q + 4:q + 4 + n]), q + 4 + n
        if kieu == "ustr":
            n = struct.unpack_from(">I", buf, q)[0]
            return buf[q + 4:q + 4 + 2 * n].decode("utf-16-be"), q + 4 + 2 * n
        raise ValueError(f"kiểu bản ghi lạ {kieu!r}")

    def duyet(so: int) -> None:
        q, _ = _khoi(buf, khoi[so])
        con_phai, dem = struct.unpack_from(">II", buf, q)
        q += 8
        for _ in range(dem):
            if con_phai:
                duyet(struct.unpack_from(">I", buf, q)[0])
                q += 4
            n = struct.unpack_from(">I", buf, q)[0]
            ten = buf[q + 4:q + 4 + 2 * n].decode("utf-16-be")
            q += 4 + 2 * n
            ma = buf[q:q + 4].decode("ascii")
            gt, q = gia_tri(q + 4)
            ra.setdefault(ten, {})[ma] = gt
        if con_phai:
            duyet(con_phai)

    duyet(nut_goc)
    return ra


def bo_cuc(ds: dict[str, dict[str, object]]) -> dict[str, object]:
    """Rút ra thứ Finder dùng: toạ độ từng mục (Iloc) + tuỳ chọn cửa sổ (bwsp) + tuỳ chọn icon (icvp)."""
    vi_tri = {}
    for ten, rec in ds.items():
        if isinstance(rec.get("Iloc"), bytes):
            x, y = struct.unpack_from(">II", rec["Iloc"], 0)
            vi_tri[ten] = (x, y)
    thu_muc = ds.get(".", {})
    bwsp = plistlib.loads(thu_muc["bwsp"]) if isinstance(thu_muc.get("bwsp"), bytes) else {}
    icvp = plistlib.loads(thu_muc["icvp"]) if isinstance(thu_muc.get("icvp"), bytes) else {}
    m = re.match(r"\{\{(-?\d+), (-?\d+)\}, \{(\d+), (\d+)\}\}", str(bwsp.get("WindowBounds", "")))
    alias = icvp.get("backgroundImageAlias", b"") or b""
    return {
        "viTri": vi_tri,
        "cuaSo": tuple(int(v) for v in m.groups()) if m else None,
        "toolbar": bwsp.get("ShowToolbar"),
        "statusBar": bwsp.get("ShowStatusBar"),
        "coIcon": icvp.get("iconSize"),
        "coChu": icvp.get("textSize"),
        "sapXep": icvp.get("arrangeBy"),
        "kieuNen": icvp.get("backgroundType"),
        "nenLaNenPng": b"nen.png" in alias,
    }


# ── GIÁ TRỊ MONG ĐỢI — đọc từ make-dmg.sh + ve-nen-dmg.py ────────────────────────────────────────────────
def mong_doi() -> dict[str, object]:
    sh = MAKE_DMG.read_text("utf-8")
    vi_tri = {t: (int(x), int(y)) for t, x, y in
              re.findall(r'set position of item "([^"]+)" of container window to \{(\d+), (\d+)\}', sh)}
    b = [tuple(int(v) for v in g) for g in re.findall(r"set the bounds of container window to \{(\d+), (\d+), (\d+), (\d+)\}", sh)]
    co_icon = int(re.search(r"set icon size of vo to (\d+)", sh).group(1))
    co_chu = int(re.search(r"set text size of vo to (\d+)", sh).group(1))
    py = VE_NEN.read_text("utf-8")
    nen_w = int(re.search(r"^NOI_DUNG_W = (\d+)", py, re.M).group(1))
    nen_h = int(re.search(r"^NOI_DUNG_H = (\d+)", py, re.M).group(1))
    if len(vi_tri) != 4 or not b:
        raise ValueError(f"make-dmg.sh không còn khuôn toạ độ quen — {len(vi_tri)} mục, {len(b)} bounds")
    x0, y0, x1, y1 = b[-1]
    return {"viTri": vi_tri, "cuaSo": (x1 - x0, y1 - y0), "coIcon": co_icon, "coChu": co_chu, "nen": (nen_w, nen_h)}


def phan(bc: dict[str, object], md: dict[str, object]) -> list[str]:
    """Danh sách lỗi (rỗng = khớp)."""
    loi = []
    for ten, xy in md["viTri"].items():
        co = bc["viTri"].get(ten)
        if co != xy:
            loi.append(f"«{ten}» ở {co}, khai {xy}")
    la = sorted(set(bc["viTri"]) - set(md["viTri"]) - {".background", ".DS_Store", ".fseventsd", ".VolumeIcon.icns"})
    if la:
        loi.append(f"mục lạ có toạ độ: {la}")
    cs = bc["cuaSo"]
    if not cs or (cs[2], cs[3]) != md["cuaSo"]:
        loi.append(f"cửa sổ {cs}, khai cỡ {md['cuaSo']}")
    if bc["coIcon"] != md["coIcon"]:
        loi.append(f"cỡ icon {bc['coIcon']}, khai {md['coIcon']}")
    if bc["coChu"] != md["coChu"]:
        loi.append(f"cỡ chữ {bc['coChu']}, khai {md['coChu']}")
    if bc["kieuNen"] != 2 or not bc["nenLaNenPng"]:
        loi.append(f"nền không phải ảnh .background/nen.png (kiểu {bc['kieuNen']}, alias nen.png {bc['nenLaNenPng']})")
    if bc["toolbar"] is not False or bc["statusBar"] is not False:
        loi.append(f"toolbar {bc['toolbar']} / status bar {bc['statusBar']} phải tắt")
    # Icon nằm TRONG nền (toạ độ là TÂM icon; chừa nửa icon + nhãn ~60 pt dưới).
    w, h = md["nen"]
    for ten, (x, y) in bc["viTri"].items():
        if ten in md["viTri"] and not (md["coIcon"] / 2 <= x <= w - md["coIcon"] / 2 and y + 60 <= h):
            loi.append(f"«{ten}» ({x}, {y}) lọt ra ngoài nền {w}×{h}")
    # Cửa sổ = nền + thanh tiêu đề 28 pt (ve-nen-dmg.py TITLE_H) — lệch là dải trắng/ảnh bị xén.
    if cs and (cs[2], cs[3] - 28) != (w, h):
        loi.append(f"cửa sổ {cs[2]}×{cs[3]} không bằng nền {w}×{h} + 28 pt tiêu đề")
    return loi


def doi_chung_am(buf: bytes, md: dict[str, object]) -> list[str]:
    """Ba bản hỏng dựng trong RAM ⇒ mỗi bản phải ra ≥ 1 lỗi. Trả tên bản KHÔNG đỏ (rỗng = thước tốt)."""
    ds = doc_ds_store(buf)
    tot = bo_cuc(ds)
    hong = []
    app = next(iter(md["viTri"]))
    b1 = {**tot, "viTri": {**tot["viTri"], app: (tot["viTri"][app][0] + 40, tot["viTri"][app][1])}}
    b2 = {**tot, "coIcon": (tot["coIcon"] or 0) + 16}
    b3 = {**tot, "kieuNen": 1, "nenLaNenPng": False}
    for ten, b in (("dời icon app 40 pt", b1), ("cỡ icon +16", b2), ("bỏ nền", b3)):
        if not phan(b, md):
            hong.append(ten)
    return hong


def gan_dmg(dmg: Path) -> tuple[Path, list[str]]:
    diem = Path(tempfile.mkdtemp(prefix="sky-dmg-kiem-"))
    r = subprocess.run(["hdiutil", "attach", "-readonly", "-nobrowse", "-noautoopen", "-noverify",
                        "-mountpoint", str(diem), str(dmg)], capture_output=True, text=True, timeout=180)
    if r.returncode != 0:
        raise RuntimeError(f"hdiutil attach hỏng: {r.stderr.strip()}")
    return diem, sorted(p.name for p in diem.iterdir())


def main() -> int:
    md = mong_doi()
    print(f"▸ khai (make-dmg.sh): {md['viTri']} · cửa sổ {md['cuaSo']} · icon {md['coIcon']} · chữ {md['coChu']} · nền {md['nen']}")
    buf_mau = MAU.read_bytes()
    am = doi_chung_am(buf_mau, md)
    if am:
        print(f"✗ THƯỚC HỎNG — đối chứng âm KHÔNG đỏ: {am}")
        return 2
    print("  ✓ đối chứng âm: dời icon · đổi cỡ icon · bỏ nền ⇒ cả ba ĐỎ")
    so_loi = 0
    nguon = [("bản mẫu repo", buf_mau, None)]
    diem = None
    if "--dmg" in sys.argv:
        dmg = Path(sys.argv[sys.argv.index("--dmg") + 1]).resolve()
        diem, muc = gan_dmg(dmg)
        print(f"▸ DMG {dmg.name} gắn chỉ đọc tại {diem} — mục: {muc}")
        thieu = [t for t in md["viTri"] if t not in muc]
        nen = diem / ".background" / "nen.png"
        if thieu or not nen.is_file():
            print(f"  ✗ DMG thiếu mục {thieu} / nền {nen.is_file()}")
            so_loi += 1
        else:
            print("  ✓ DMG đủ bốn mục + .background/nen.png")
        ds = diem / ".DS_Store"
        nguon.append((f"DMG {dmg.name}", ds.read_bytes() if ds.is_file() else b"", ds))
    try:
        for ten, buf, _ in nguon:
            if not buf:
                print(f"  ✗ {ten}: không có .DS_Store")
                so_loi += 1
                continue
            bc = bo_cuc(doc_ds_store(buf))
            loi = phan(bc, md)
            print(f"  {'✗' if loi else '✓'} {ten}: {bc['viTri']} · cửa sổ {bc['cuaSo']} · icon {bc['coIcon']} · nền nen.png {bc['nenLaNenPng']}")
            for d in loi:
                print(f"      {d}")
            so_loi += bool(loi)
        if len(nguon) == 2 and nguon[1][1]:
            same = nguon[0][1] == nguon[1][1]
            print(f"  {'✓' if same else '·'} DS_Store trong DMG {'TRÙNG byte' if same else 'khác byte'} bản mẫu repo")
    finally:
        if diem:
            subprocess.run(["hdiutil", "detach", str(diem)], capture_output=True, timeout=60)
            try:
                diem.rmdir()
            except OSError:
                pass
    print(f"{'✗' if so_loi else '✓'} bố cục DMG (đọc .DS_Store): {so_loi} nguồn đỏ / {len(nguon)} — Finder vẽ ra sao vẫn là phép nhìn, chưa kiểm")
    return 1 if so_loi else 0


if __name__ == "__main__":
    sys.exit(main())
