#!/usr/bin/env python3
"""
GATE CHỐNG «ẢNH CHỤP LỖI THỜI» cho `engine/config/tuning.json` — trả nợ đúng bài học L16 (23/08).

THE REAL INCIDENT behind this file: `tuning.json` started as a snapshot of ALL 232 knobs at their
defaults of the day ("apart from oval_points, every knob equals its default"). Later the default of
`wrinkle_max_reduce` was raised 0.80 → 0.95 and nobody re-snapshotted the file ⇒ for two weeks the
app and EVERY installer ran 0.80 while the bench ran 0.95, and the auto table converted strength
against a ceiling that was NOT the running one. Nobody noticed, because "a file with values" looks
exactly like "a file with CHOICES". A full snapshot goes STALE every time a default changes, and no
gate caught it — this file is that gate.

LUẬT phép thử canh:
  1. Mọi khoá trong tuning.json phải còn TỒN TẠI trong EngineTuning (khoá mồ côi = núm đã bị
     đổi tên/xoá mà file chưa dọn — PUT /tuning kế tiếp sẽ âm thầm vứt nó).
  2. Every key that DIFFERS from its default must be in the DELIBERATE LIST below (today exactly ONE
     knob: `oval_points` — Boss saved 240 from Control Center, ceiling 260).
     A differing knob NOT in the list ⇒ RED, and whoever changes it must ANSWER from the recent
     history (`git log -p -- engine/config/tuning.json` and the history of `tuning.py`):
       · a default just changed and the file still holds the old number → update the value in the FILE;
       · Boss just SAVED a new choice from Control Center → add the key to CHU_Y with its reason.
     Never "fix it green" by widening the list without evidence.
  3. So sánh chuẩn hoá tuple↔list (JSON không có tuple) và số thực theo epsilon — khác KIỂU
     không phải khác GIÁ TRỊ.

Ba bẫy của luật lưới kiểm (đầu `tests/test_bat_bien_du_an.py`) đều né sẵn: mẫu số 0 (file
rỗng/không đọc được là ĐỎ, không phải «0 lệch»); tập rỗng (phải thấy ≥ 200 núm — file cụt là
ĐỎ); và ĐỐI CHỨNG ÂM tự chạy (nhích một giá trị trong bản sao rồi khẳng định gate bắt được — một
phép thử không thể trượt thì tệ hơn không có phép thử).

Chạy:  engine/.venv/bin/python engine/tests/test_tuning_snapshot.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch.tuning import EngineTuning  # noqa: E402

SNAPSHOT = ROOT / "config" / "tuning.json"

# Núm lệch mặc định CÓ CHỦ Ý — mỗi dòng phải kèm bằng chứng lịch sử, không được thêm «cho xanh».
CHU_Y: dict[str, str] = {
    # Boss saved 140→240 from Control Center while trying reshape; the ceiling declared in
    # tuning.py is 260, so 240 is valid. Reviewed and kept.
    "oval_points": "8d228cb 03/08 — Đại ca tự lưu; trần 260",
}

EPS = 1e-9


def _chuan_hoa(v):
    """Tuple↔list và float lồng nhau về một dạng so sánh được."""
    if isinstance(v, (list, tuple)):
        return tuple(_chuan_hoa(x) for x in v)
    return v


def _bang_nhau(a, b) -> bool:
    a, b = _chuan_hoa(a), _chuan_hoa(b)
    if isinstance(a, tuple) and isinstance(b, tuple):
        return len(a) == len(b) and all(_bang_nhau(x, y) for x, y in zip(a, b))
    if isinstance(a, float) or isinstance(b, float):
        try:
            return abs(float(a) - float(b)) <= EPS
        except (TypeError, ValueError):
            return False
    return a == b


def _do_lech(snap: dict, mac_dinh: EngineTuning):
    """Trả (mo_coi, lech) — khoá không còn tồn tại, và khoá lệch mặc định."""
    mo_coi = [k for k in snap if not hasattr(mac_dinh, k)]
    lech = {
        k: (snap[k], getattr(mac_dinh, k))
        for k in snap
        if hasattr(mac_dinh, k) and not _bang_nhau(snap[k], getattr(mac_dinh, k))
    }
    return mo_coi, lech


def main() -> int:
    loi: list[str] = []

    # Mẫu số 0 là ĐỎ, không phải «không có gì để so».
    try:
        snap = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        print(f"✗ không đọc được {SNAPSHOT}: {e}")
        return 1
    if not isinstance(snap, dict) or len(snap) < 200:
        print(f"✗ tuning.json chỉ có {len(snap) if isinstance(snap, dict) else '?'} khoá — file cụt?")
        return 1

    mac_dinh = EngineTuning()
    mo_coi, lech = _do_lech(snap, mac_dinh)

    for k in mo_coi:
        loi.append(f"khoá MỒ CÔI «{k}» — núm không còn trong EngineTuning; PUT /tuning kế tiếp sẽ vứt nó")

    for k, (gia_tri_file, gia_tri_mac_dinh) in sorted(lech.items()):
        if k in CHU_Y:
            continue
        loi.append(
            f"núm «{k}» lệch mặc định NGOÀI danh sách chủ ý: file={gia_tri_file!r} "
            f"mặc_định={gia_tri_mac_dinh!r} — đọc docstring đầu file này rồi tự trả lời bằng lịch sử git"
        )
    for k in CHU_Y:
        if k in snap and k not in lech and not mo_coi:
            # Núm «chủ ý» mà nay bằng mặc định: danh sách đang thừa — dọn để nó không thành nơi trú ẩn.
            loi.append(f"«{k}» nằm trong CHU_Y nhưng file ĐANG bằng mặc định — xoá dòng chủ ý thừa")

    # ĐỐI CHỨNG ÂM — gate phải biết đỏ. Nhích MỘT núm số CÓ THẬT (lấy từ chính snapshot, không
    # chép tay tên — tên chép tay là đối chứng chết ngay khi núm đổi tên, đúng lỗi vừa mắc ở
    # bản nháp đầu của file này: «denoise_strength» không tồn tại nên hasattr=False và phép so
    # xếp nó vào MỒ CÔI chứ không vào LỆCH).
    num_so = next(
        (k for k in snap if hasattr(mac_dinh, k) and isinstance(snap[k], (int, float))
         and not isinstance(snap[k], bool)),
        None,
    )
    if num_so is None:
        loi.append("ĐỐI CHỨNG ÂM HỎNG: không tìm được một núm số nào để nhích — snapshot bất thường")
    else:
        thu = dict(snap)
        thu[num_so] = thu[num_so] + 123.0
        _, lech_thu = _do_lech(thu, mac_dinh)
        if num_so not in lech_thu:
            loi.append(f"ĐỐI CHỨNG ÂM HỎNG: nhích «{num_so}» +123 mà phép so không thấy lệch — gate mù")

    if loi:
        for dong in loi:
            print(f"✗ {dong}")
        return 1

    print(
        f"✓ tuning.json khớp mặc định: {len(snap)} núm · lệch chủ ý {len(lech)}/{len(CHU_Y)} "
        f"({', '.join(sorted(lech))}) · 0 mồ côi · đối chứng âm bắt được"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
