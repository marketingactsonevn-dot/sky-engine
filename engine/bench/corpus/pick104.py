#!/usr/bin/env python3
"""
CHỌN 50 ẢNH PHỦ ĐỀU, ghép với 54 ảnh studio thành BỘ ĐO THƯỜNG NGÀY ~104 ảnh.

    python3 pick104.py            # in ra bảng độ phủ + ghi bo104.json
    python3 pick104.py --dry      # chỉ in, không ghi

=================================================================================================
VÌ SAO CÓ FILE NÀY
=================================================================================================
Đại ca ra lệnh 01/08: *"từ nay, ko cần chạy test tren 396 ảnh nữa, chỉ chạy trên 50 ảnh của tôi
và + thêm 50 ảnh khác"*. Một lượt đo 396 ảnh mất **42 phút**; 104 ảnh mất khoảng một phần tư.

Hỏi lại và Đại ca chốt ba điều:
  · BỎ ưu tiên nữ — manifest không có nhãn giới tính, máy không có model đoán. Thay bằng chọn
    50 tấm PHỦ ĐỀU dáng mặt / tư thế / tông da bằng nhãn ĐÃ CÓ.
  · Cổng nghiệm thu holdout GIỮ NGUYÊN 126 ảnh.
  · Nạp HẾT 54 tấm trong «Ảnh Raw demo».

=================================================================================================
THUẬT TOÁN: THAM LAM THEO ĐỘ PHỦ, KHÔNG PHẢI BỐC NGẪU NHIÊN
=================================================================================================
Mỗi bước chọn tấm làm TĂNG ĐỘ PHỦ NHIỀU NHẤT. "Độ phủ" = số ô nhãn (nhóm, giá trị) mà bộ đang
chọn đã chạm tới ít nhất một lần — ví dụ (face_shape, diamond) hay (occlusion, glasses).

Điểm của một ứng viên = số ô MỚI nó mang lại, cộng một phần nhỏ theo ô HIẾM. Phần cộng ấy có vì
không có nó thì đến lúc mọi ô đều đã chạm, thuật toán mất phương hướng và chọn bừa phần đuôi.

Ứng viên bị loại thẳng nếu:
  · split == 'holdout'  — chúng phải ở lại cổng nghiệm thu, lấy ra là làm hỏng bộ chấm điểm cuối
  · source == 'studio'  — đã nằm trong 54 tấm rồi
  · detect không ok     — một mục chết làm lệch mọi trung vị mà không báo gì

Ảnh THẬT được cộng điểm hơn ảnh tổng hợp, nhưng không cấm ảnh tổng hợp: có những ô (mũ, tay che,
khuyên tai) mà kho ảnh thật không có tấm nào.
"""
from __future__ import annotations

import json
import pathlib
import random
import sys

HERE = pathlib.Path(__file__).resolve().parent

#: Những nhóm nhãn dùng để chấm độ phủ. Bỏ `makeup` vì cả 522 ảnh đều `unknown` — một nhóm mà
#: mọi ảnh cùng một giá trị thì không phân biệt được gì, chỉ làm loãng điểm.
GROUPS = ("face_shape", "jaw", "cheekbone", "chin", "asymmetry", "pose", "pose_dir",
          "pitch", "roll", "expression", "occlusion", "skin_tone", "condition")

WANT = 50
REAL_BONUS = 0.35        # ảnh thật hơn ảnh tổng hợp, nhưng không phải luật cứng


def cells(entry: dict) -> set[tuple[str, str]]:
    """Mọi ô nhãn mà một ảnh chạm tới. Nhãn có thể là chuỗi hoặc danh sách."""
    out = set()
    for g in GROUPS:
        v = (entry.get("tags") or {}).get(g)
        if v is None:
            continue
        for one in (v if isinstance(v, list) else [v]):
            out.add((g, str(one)))
    return out


def score(cand: set, covered: set, rarity: dict) -> float:
    """Ô MỚI đáng một điểm; ô đã có đáng một phần nhỏ theo mức hiếm của nó."""
    s = 0.0
    for c in cand:
        s += 1.0 if c not in covered else 0.06 / max(1, rarity.get(c, 1))
    return s


def pick(pool: list[dict], want: int) -> list[dict]:
    rarity: dict[tuple[str, str], int] = {}
    for e in pool:
        for c in cells(e):
            rarity[c] = rarity.get(c, 0) + 1

    covered: set = set()
    chosen: list[dict] = []
    left = list(pool)
    while left and len(chosen) < want:
        best, best_s = None, -1.0
        for e in left:
            s = score(cells(e), covered, rarity)
            if e.get("evidence") == "real":
                s += REAL_BONUS
            if s > best_s:
                best, best_s = e, s
        chosen.append(best)
        covered |= cells(best)
        left.remove(best)
    return chosen


def coverage(entries: list[dict]) -> dict[str, set[str]]:
    out: dict[str, set[str]] = {g: set() for g in GROUPS}
    for e in entries:
        for g, v in cells(e):
            out[g].add(v)
    return out


def main() -> int:
    man = json.loads((HERE / "manifest.json").read_text(encoding="utf-8"))
    entries = man["entries"]

    studio = [e for e in entries if e.get("source") == "studio" and e["detect"].get("ok")]
    pool = [e for e in entries
            if e.get("split") != "holdout"
            and e.get("source") != "studio"
            and e["detect"].get("ok")]

    print(f"studio {len(studio)} · ứng viên {len(pool)} (đã loại holdout và studio)")

    chosen = pick(pool, WANT)
    full = studio + chosen

    # ── BẢNG ĐỘ PHỦ: bộ mới so với TOÀN BỘ ứng viên có thể có ─────────────────────────────
    ref = coverage(pool + studio)
    got = coverage(full)
    print(f"\n{'nhóm nhãn':<14} {'bộ 104':>7} {'có thể':>7}   ô MẤT HẲN")
    lost_total = 0
    for g in GROUPS:
        lost = sorted(ref[g] - got[g])
        lost_total += len(lost)
        print(f"{g:<14} {len(got[g]):>7} {len(ref[g]):>7}   {', '.join(lost) if lost else '—'}")
    print(f"\nTổng ô mất hẳn: {lost_total}")

    # ── CHỨNG ĐỐI CHIẾU: chọn khéo có hơn bốc ngẫu nhiên không? ───────────────────────────
    # Không có dòng này thì cả thuật toán trên chỉ là một cách phức tạp để bốc bừa.
    rng = random.Random(7)
    rand_scores = []
    for _ in range(20):
        r = rng.sample(pool, WANT)
        c = coverage(studio + r)
        rand_scores.append(sum(len(c[g]) for g in GROUPS))
    rand_scores.sort()
    mine = sum(len(got[g]) for g in GROUPS)
    med = rand_scores[len(rand_scores) // 2]
    print(f"\nCHỨNG ĐỐI CHIẾU — số ô phủ được:")
    print(f"  chọn khéo      {mine}")
    print(f"  bốc ngẫu nhiên {med}  (trung vị 20 lần, dải {rand_scores[0]}–{rand_scores[-1]})")
    print(f"  → chọn khéo {'HƠN' if mine > med else 'KHÔNG hơn'} ngẫu nhiên "
          f"{mine - med:+d} ô")
    if mine <= med:
        print("  ⚠ thuật toán chọn KHÔNG hơn bốc bừa — đừng dùng nó, dùng ngẫu nhiên cho gọn")

    if "--dry" not in sys.argv:
        out = HERE / "bo104.json"
        out.write_text(json.dumps({
            "name": "bo104",
            "note": "bộ đo THƯỜNG NGÀY — lệnh Đại ca 01/08, thay cho lượt 396 ảnh",
            "studio": sorted(e["id"] for e in studio),
            "diverse": sorted(e["id"] for e in chosen),
            "ids": sorted(e["id"] for e in full),
        }, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"\n{len(full)} ảnh → {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
