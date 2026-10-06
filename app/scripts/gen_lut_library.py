#!/usr/bin/env python3
"""
Ghi KHỐI SINH của `app/src/lib/lutLibrary.ts` từ CHÍNH thư mục `vendor/luts/`.

    python3 app/scripts/gen_lut_library.py

Chạy lại sau mỗi lần thêm/bớt file `.cube`. Mọi con số trong khối sinh ra (số nhóm, số file,
tổng, kích thước) đều ĐẾM TỪ ĐĨA, không gõ tay — và script tự dừng nếu một mục trong bản tuyển
trỏ vào file không có thật, hoặc nếu nhãn suy ra không còn khớp `film_luts.json`.

CHỈ GHI GIỮA HAI DẤU (24/09, HM-FC-03). Script thay đúng vùng giữa `DAU_KHOI` và `CUOI_KHOI` trong
`lutLibrary.ts` (+ hai con số đo ở khối đầu file) và KHÔNG chạm phần viết tay. Trước đó nó mang
nguyên văn đầu/đuôi của file `.ts` để ghi đè cả file — một bản sao thứ hai của mã, đã cũ từ 19/08:
chạy lại là xoá im lặng gốc kho sống (`setLutRoot`), `napVanBanCube` và `laLutCoThat` mà Fast Cut
đang dùng. Đo trước khi đổi: khối sinh bằng đường mới trên dữ liệu cũ trùng TỪNG BYTE khối cũ.

Bảng tuyển chọn `CURATED` nằm ngay dưới đây: đó là chỗ DUY NHẤT để đổi danh sách 42 look hiện
sẵn — sửa thẳng vào file `.ts` là mất trắng ở lần chạy sau.
"""
from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

#: Gốc repo, suy từ vị trí của chính script (app/scripts/x.py → lên hai bậc).
ROOT = Path(__file__).resolve().parents[2]
VENDOR = ROOT / "vendor" / "luts"
OUT = ROOT / "app" / "src" / "lib" / "lutLibrary.ts"

# id nhóm · thư mục con của vendor/luts · nhãn tiếng Anh · ghi chú (tuỳ chọn)
GROUPS = [
    # Tám look SKY tự nướng (HM-FC-03 + HM-RT-27) — `app/scripts/gen_look_cuoi.py`. Đứng ĐẦU: app
    # là app cưới/chân dung, và đây là nhóm duy nhất trong kho được dựng cho đúng nghề ấy.
    ("sky-cuoi", "sky-cuoi", "Wedding & Portrait",
     "Eight looks SKY baked with its own colour engine for weddings and portraits. They keep skin "
     "within a few degrees of its hue and never clip a white dress."),
    ("seoul", "seoul", "Seoul", None),
    ("melanin", "melanin", "Melanin",
     "Built for deep skin tones. Designed on Blackmagic log footage, so on a JPEG they land "
     "stronger than their author intended — the strength slider is the fix."),
    ("negative_new", "film-luts/negative_new", "Negative — New", None),
    ("negative_old", "film-luts/negative_old", "Negative — Old", None),
    ("negative_color", "film-luts/negative_color", "Negative — Color", None),
    ("colorslide", "film-luts/colorslide", "Color Slide", None),
    ("bw", "film-luts/bw", "Black & White", None),
    ("fujixtransiii", "film-luts/fujixtransiii", "Fujifilm X-Trans III", None),
    ("print", "film-luts/print", "Print Film", None),
    ("instant_pro", "film-luts/instant_pro", "Instant — Pro", None),
    ("instant_consumer", "film-luts/instant_consumer", "Instant — Consumer", None),
]

# ── TUYỂN CHỌN — xem lý do từng dòng trong báo cáo/comment của file sinh ra ──────────────
CURATED = [
    # Cưới & Chân dung — tám look SKY tự nướng, đứng đầu bản tuyển (lệnh Boss 24/09: «dùng ngay cho cả
    # Fast Cut lẫn tab LUT»). Thứ tự: sáng/trong → ấm → phim → mát → đen trắng.
    "sky-cuoi/Clean Korean",
    "sky-cuoi/Ivory Milk",
    "sky-cuoi/Peach Blush",
    "sky-cuoi/Golden Hour",
    "sky-cuoi/Warm Vintage",
    "sky-cuoi/Portrait Film",
    "sky-cuoi/Cool Mint",
    "sky-cuoi/Soft Mono",
    # Chân dung: bốn dòng phim màu âm bản mà cả ngành cưới/chân dung đang dùng
    "film-luts/negative_new/kodak_portra_400",
    "film-luts/negative_new/kodak_portra_160",
    "film-luts/negative_new/kodak_portra_800",
    "film-luts/negative_new/fuji_400h",
    "film-luts/negative_new/fuji_160c",
    "film-luts/negative_new/fuji_800z",
    "film-luts/negative_old/kodak_portra_400_nc",
    "film-luts/negative_old/kodak_portra_400_vc",
    "film-luts/negative_old/fuji_superia_400",
    "film-luts/negative_old/fuji_superia_800",
    # Âm bản màu khác: ngoại cảnh, đời thường
    "film-luts/negative_color/kodak_ektar_100",
    "film-luts/negative_color/fuji_superia_reala_100",
    "film-luts/negative_color/fuji_superia_x-tra_800",
    "film-luts/negative_color/agfa_vista_200",
    "film-luts/negative_color/agfa_ultra_color_100",
    # Slide: bão hoà cao, tương phản cao
    "film-luts/colorslide/fuji_velvia_50",
    "film-luts/colorslide/fuji_provia_100f",
    "film-luts/colorslide/fuji_astia_100f",
    "film-luts/colorslide/kodak_kodachrome_64",
    "film-luts/colorslide/kodak_ektachrome_100_vs",
    # Đen trắng
    "film-luts/bw/ilford_hp_5_plus_400",
    "film-luts/bw/kodak_tri-x_400",
    "film-luts/bw/ilford_delta_100",
    "film-luts/bw/kodak_t-max_400",
    "film-luts/bw/fuji_neopan_acros_100",
    "film-luts/bw/ilford_pan_f_plus_50",
    # Profile máy Fujifilm — nhẹ tay nhất trong kho
    "film-luts/fujixtransiii/fuji_xtrans_iii_classic_chrome",
    "film-luts/fujixtransiii/fuji_xtrans_iii_astia",
    "film-luts/fujixtransiii/fuji_xtrans_iii_provia",
    "film-luts/fujixtransiii/fuji_xtrans_iii_velvia",
    "film-luts/fujixtransiii/fuji_xtrans_iii_pro_neg_std",
    "film-luts/fujixtransiii/fuji_xtrans_iii_acros",
    # Print film — look rạp chiếu
    "film-luts/print/kodak_2383_constlmap",
    "film-luts/print/fuji_3513_constlmap",
    # Instant — mỗi họ một đại diện, không rải 122 biến thể ±
    "film-luts/instant_pro/fuji_fp-100c",
    "film-luts/instant_consumer/polaroid_px-680_warm",
    # Seoul
    "seoul/Seoulful 01",
    "seoul/Peach 01",
    "seoul/Daylight 01",
    "seoul/After Hours 01",
    # Melanin
    "melanin/GB LUT_Caramel",
    "melanin/GB LUT_Hazelnut",
]


def cap_first_letter(token: str) -> str:
    for i, c in enumerate(token):
        if c.isalpha():
            return token[:i] + c.upper() + token[i + 1:]
    return token


def lut_label(stem: str) -> str:
    words = [w for w in stem.split("_") if w]
    return " ".join(re.sub(r"[^-+]+", lambda m: cap_first_letter(m.group(0)), w) for w in words)


def ts(s: str) -> str:
    return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"


#: Hai dấu ranh KHỐI SINH trong `lutLibrary.ts` — so NGUYÊN DÒNG, không so chuỗi con (khối đầu file
#: viết tay có nhắc tên dấu). Script chỉ ghi GIỮA hai dấu; phần viết tay ngoài chúng không bao giờ bị chạm.
DAU_KHOI = "// ═══ KHỐI SINH TỰ ĐỘNG — `app/scripts/gen_lut_library.py` ghi lại mọi thứ giữa hai dấu này ═══"
CUOI_KHOI = "// ═══ HẾT KHỐI SINH TỰ ĐỘNG ═══"


def dung_khoi(groups: list, total: int) -> str:
    """Văn bản KHỐI SINH: `LUT_GROUPS` · `LUT_TOTAL` · `CURATED_LUTS`, kết thúc bằng một dấu xuống dòng."""
    n_instant = sum(len(fs) for gid, _, _, _, fs in groups if gid.startswith("instant_"))
    body = ["/**"]
    body.append(f" * {len(groups)} nhóm, {total} file `.cube`. Thứ tự ở đây LÀ thứ tự hiện trong «Show all»:")
    body.extend(THU_TU_NHOM)
    body.append(f" * Hai họ Instant xuống cuối vì {n_instant}/{total} file của kho là các biến thể ± của chúng — để")
    body.append(" * trên đầu thì cuộn ba màn hình mới hết một họ Polaroid.")
    body.append(" */")
    body.append("export const LUT_GROUPS: readonly LutGroup[] = [")
    for gid, rel, title, note, files in groups:
        body.append("  {")
        body.append(f"    id: {ts(gid)},")
        body.append(f"    title: {ts(title)},")
        body.append(f"    dir: {ts(rel)},")
        if note:
            body.append(f"    note: {ts(note)},")
        body.append(f"    // {len(files)} file")
        body.append("    files: [")
        line = "      "
        for f in files:
            piece = ts(f) + ", "
            if len(line) + len(piece) > 98:
                body.append(line.rstrip())
                line = "      "
            line += piece
        if line.strip():
            body.append(line.rstrip())
        body.append("    ],")
        body.append("  },")
    body.append("];\n")

    body.append("/** Tổng số file `.cube` trong kho — đếm từ đĩa lúc sinh file, không gõ tay. */")
    body.append(f"export const LUT_TOTAL = {total};\n")

    body.append("/**")
    body.append(f" * {len(CURATED)} LUT hiện SẴN, phần còn lại nằm sau nút «Show all» (lệnh Đại ca 31/07).")
    body.append(" *")
    body.append(" * Tiêu chí chọn, theo đúng thứ tự ưu tiên của một app CHÂN DUNG:")
    body.extend(TIEU_CHI_DAU)
    body.append(" *   1. Dòng phim mà nghề chân dung/cưới thật sự đang dùng — Portra, 400H, Superia, Ektar.")
    body.append(f" *   2. Mỗi họ MỘT đại diện, không rải biến thể ±: {n_instant}/{total} file của kho là các nấc")
    body.append(" *      đẩy/kéo sáng của cùng một dòng Polaroid/Fuji instant, và một bảng chọn có 12 dòng")
    body.append(" *      «Polaroid PX-70» chỉ khác nhau dấu cộng là một bảng không chọn được.")
    body.append(" *   3. Có đủ NGÃ RẼ: âm bản dịu · slide gắt · đen trắng · profile máy · print film ·")
    body.append(" *      instant · look Hàn (Seoul) · da nâu (Melanin).")
    body.append(" */")
    body.append("export const CURATED_LUTS: readonly string[] = [")
    for c in CURATED:
        body.append(f"  {ts(c)},")
    body.append("];")
    return "\n".join(body) + "\n"


#: Câu mở đầu chú thích `LUT_GROUPS` (sau dòng đếm) — nói vì sao nhóm nào đứng đầu.
THU_TU_NHOM = [
    " * Cưới & Chân dung đứng đầu: tám look SKY tự nướng bằng chuỗi màu engine Retouch cho đúng nghề của",
    " * app (`gen_look_cuoi.py`). Seoul và Melanin theo sau vì chúng ít mà đắt giá (7 + 8 file, look hiện",
    " * đại, hợp da châu Á và da nâu).",
]
#: Dòng tiêu chí đứng TRƯỚC tiêu chí 1 của bản tuyển.
TIEU_CHI_DAU: list[str] = [
    " *   0. Tám look «Cưới & Chân dung» SKY tự nướng — gu cưới/beauty, giữ sắc da (đo ở `check:lut:cuoi`).",
]


def main() -> int:
    if not VENDOR.is_dir():
        print(f"KHÔNG THẤY {VENDOR}", file=sys.stderr)
        return 1

    groups = []
    total = 0
    for gid, rel, title, note in GROUPS:
        d = VENDOR / rel
        files = sorted(p.stem for p in d.iterdir() if p.suffix.lower() == ".cube")
        if not files:
            print(f"NHÓM RỖNG: {rel}", file=sys.stderr)
            return 1
        groups.append((gid, rel, title, note, files))
        total += len(files)

    # Đối chiếu nhãn suy ra với index chính chủ của bộ film-luts: 296/296 phải khớp.
    index = json.loads((VENDOR / "film-luts" / "film_luts.json").read_text())["filmLUTs"]
    wrong = [x for x in index
             if lut_label(os.path.splitext(os.path.basename(x["lut_file"]))[0]) != x["name"]]
    print(f"nhãn suy ra khớp index: {len(index) - len(wrong)}/{len(index)}")
    if wrong:
        print("LỆCH:", wrong[:5], file=sys.stderr)
        return 1

    known = {f"{rel}/{f}" for _, rel, _, _, fs in groups for f in fs}
    missing = [c for c in CURATED if c not in known]
    if missing:
        print("TUYỂN CHỌN TRỎ VÀO FILE KHÔNG CÓ:", missing, file=sys.stderr)
        return 1
    if len(set(CURATED)) != len(CURATED):
        print("TUYỂN CHỌN CÓ MỤC TRÙNG", file=sys.stderr)
        return 1
    for c in CURATED:
        assert (VENDOR / (c + ".cube")).is_file(), c
    print(f"tuyển chọn: {len(CURATED)} mục, cả {len(CURATED)} file đều có thật trên đĩa")
    print(f"tổng kho: {total} file .cube / {len(groups)} nhóm")

    khoi = dung_khoi(groups, total)
    try:
        text = OUT.read_text(encoding="utf-8")
    except OSError as e:
        print(f"KHÔNG ĐỌC ĐƯỢC {OUT}: {e}", file=sys.stderr)
        return 1
    dau, cuoi = f"\n{DAU_KHOI}\n", f"\n{CUOI_KHOI}\n"
    if text.count(dau) != 1 or text.count(cuoi) != 1 or text.index(dau) > text.index(cuoi):
        print(f"{OUT.name}: phải có ĐÚNG MỘT cặp dấu «{DAU_KHOI}» … «{CUOI_KHOI}», theo đúng thứ tự "
              "— không đoán chỗ ghi, không ghi đè cả file.", file=sys.stderr)
        return 1
    a = text.index(dau) + len(dau)
    b = text.index(cuoi) + 1
    moi = text[:a] + khoi + text[b:]
    # Hai con số ĐO trong khối đầu file (viết tay): cỡ KHỐI SINH (giá của cả danh mục) và phép đối
    # chiếu nhãn. Thay đúng hai cụm ấy — không đụng chữ nào khác của phần viết tay.
    moi = re.sub(r"(\d+)/(\d+) khớp tuyệt đối", f"{len(index)}/{len(index)} khớp tuyệt đối", moi, count=1)
    kb = f"{len(khoi.encode('utf-8')) / 1024:.1f} KB"
    moi = re.sub(r"ĐO THẬT: [\d.]+ KB", f"ĐO THẬT: {kb}", moi, count=1)
    if moi == text:
        print(f"{OUT.name}: không đổi — {len(text.encode('utf-8')) / 1024:.1f} KB")
        return 0
    OUT.write_text(moi, encoding="utf-8")
    print(f"đã ghi KHỐI SINH của {OUT} — {len(moi.encode('utf-8')) / 1024:.1f} KB, {moi.count(chr(10)) + 1} dòng")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
