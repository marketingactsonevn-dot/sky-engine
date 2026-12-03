#!/usr/bin/env python3
"""
LƯỚI AN TOÀN CỦA `accept` — kiểm CẢ HAI CHIỀU.

    engine/.venv/bin/python engine/tests/test_baseline_sets.py

Ngày 01/08 `accept` đã cứu một bàn thua thật: nó TỪ CHỐI một lượt đo 128 ảnh định lên làm chuẩn
của bộ 396, với đúng lý «đo trên ít ảnh hơn rồi nhận làm chuẩn mới là cách dễ nhất để giấu một
hồi quy».

Ngày 02/08 có TẬP THỨ HAI — bộ 104 ảnh thường ngày (lệnh Đại ca, vì một lượt 396 ảnh mất 42
phút). Bộ đó CỐ Ý nhỏ hơn. Nếu chỉ nới lưới ra cho nó lọt thì mất luôn cái đã cứu bàn thua kia.

Nên phải kiểm HAI CHIỀU, và chiều thứ hai mới là chiều quan trọng:
    (a) tập KHÁC, ít ảnh hơn  →  CHO QUA   (bo104 104 ảnh vs baseline 396 ảnh)
    (b) CÙNG tập, ít ảnh hơn  →  VẪN CHẶN  (bo104 90 ảnh vs bo104 104 ảnh đã chốt)

Một bài kiểm chỉ có chiều (a) là bài kiểm chứng minh cái lưới đã bị gỡ.
"""
from __future__ import annotations

import json
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "bench" / "corpus"))

import baseline as B  # noqa: E402
import metrics as X  # noqa: E402

# DẤU ĐIỀU KIỆN ĐO lấy từ CHÍNH bộ chạy thật: `metrics.run([])` trả đúng bộ dấu mà `run.py measure` ghi vào
# mọi ứng viên (`metric_version`, `recipe_version`, khổ làm việc, giá trị slider, vân tay tập ảnh…) mà không
# đo ảnh nào, không nạp mô hình nào (~0,2 s: nạp module; `run([])` gần 0 s). Ứng viên giả chỉ thay phần SỐ ĐO. File này ĐỎ HAI LẦN vì từng
# tự kê dấu bằng tay: 18/09 QA-01 thêm khoá `metric_version` vào `accept` (bắt được ở run_all 19/09), rồi
# 22/09 bản 2.4 thêm khoá `recipe_version` (bắt được ở run_all 24/09). Hai nơi mang cùng một sự thật «ứng
# viên có những dấu nào» thì dấu mới thứ ba cũng sẽ lọt — nên chỉ còn một nơi: bộ chạy. Luật từ chối ứng
# viên thiếu `recipe_version` được canh ở `test_corpus_recipe_route.test_recipe_stamp_required_for_accept`.
DAU_BO_CHAY = X.run([], progress=False)

OK, FAIL = [], []


def check(name: str, cond: bool, detail: str = "") -> None:
    (OK if cond else FAIL).append(name)
    print(f"  [{'ĐẠT ' if cond else 'HỎNG'}] {name}{('  — ' + detail) if detail else ''}")


def fake(n: int, key: str, val: float, stamp: str, which: str | None = None) -> dict:
    """Một bản ứng viên tối thiểu: dấu điều kiện của bộ chạy thật + một slider, một chỉ số."""
    agg = {"jaw_l": {"med_px": val, "fold_px": 0.0}}
    out = {**DAU_BO_CHAY, "n_images": n, "_stamp": stamp, "aggregate": agg,
           "n_validation": n, "aggregate_validation": agg}
    if which:
        out["_set"] = which
        out[f"aggregate_{which}"] = agg
    return out


def main() -> int:
    tmp = Path(tempfile.mkdtemp(prefix="baseline-sets-"))
    old_dir, old_base = B.DIR, B.BASE
    B.DIR, B.BASE = tmp, tmp / "baseline.json"
    try:
        print("LƯỚI AN TOÀN CỦA `accept` — hai chiều\n")

        # ── nền: chốt bộ đầy đủ 396 ảnh ──────────────────────────────────────────────────
        p = tmp / "c1.json"
        p.write_text(json.dumps(fake(396, "aggregate", 1.0, "S-full")))
        # ── đối chứng của luật QA-01: ứng viên KHÔNG đóng dấu thước phải bị TỪ CHỐI ─────────────
        p0 = tmp / "c0.json"
        khong_dau = fake(396, "aggregate", 1.0, "S-khong-dau")
        del khong_dau["metric_version"]
        p0.write_text(json.dumps(khong_dau))
        ok0, msg0 = B.accept(p0, True, "ứng viên không đóng dấu thước")
        check("ứng viên KHÔNG đóng dấu metric_version bị TỪ CHỐI", (not ok0) and "metric_version" in msg0, msg0[:60])

        ok, msg = B.accept(p, True, "nền: bộ đầy đủ")
        check("chốt được bộ đầy đủ 396 ảnh", ok, msg[:60])

        # ── (a) TẬP KHÁC, ít ảnh hơn → PHẢI CHO QUA ─────────────────────────────────────
        p2 = tmp / "c2.json"
        p2.write_text(json.dumps(fake(104, "aggregate", 1.1, "S-bo104", which="bo104")))
        ok2, msg2 = B.accept(p2, True, "bộ 104 lần đầu")
        check("tập KHÁC ít ảnh hơn thì CHO QUA (104 vs 396)", ok2, msg2[:70])

        base = json.loads(B.BASE.read_text())
        check("bảng bộ đầy đủ KHÔNG bị đè",
              base.get("n_images") == 396,
              f"n_images = {base.get('n_images')}")
        check("bảng bộ 104 được gộp vào `_sets`",
              base.get("_sets", {}).get("bo104", {}).get("n_images") == 104)

        # ── (b) CÙNG tập, ít ảnh hơn → PHẢI VẪN CHẶN ────────────────────────────────────
        p3 = tmp / "c3.json"
        p3.write_text(json.dumps(fake(90, "aggregate", 1.2, "S-bo104-nho", which="bo104")))
        ok3, msg3 = B.accept(p3, True, "bộ 104 nhưng chỉ 90 ảnh")
        check("CÙNG tập ít ảnh hơn thì VẪN CHẶN (90 vs 104)", not ok3, msg3[:80])

        # ── chứng đối chiếu: cùng tập, ĐỦ ảnh → cho qua ─────────────────────────────────
        p4 = tmp / "c4.json"
        p4.write_text(json.dumps(fake(104, "aggregate", 1.3, "S-bo104-2", which="bo104")))
        ok4, _ = B.accept(p4, True, "bộ 104 lần hai")
        check("CHỨNG ĐỐI CHIẾU: cùng tập đủ ảnh thì cho qua", ok4)

        # ── lưới cũ còn nguyên: bộ đầy đủ ít ảnh hơn → chặn ─────────────────────────────
        p5 = tmp / "c5.json"
        p5.write_text(json.dumps(fake(128, "aggregate", 1.4, "S-full-nho")))
        ok5, msg5 = B.accept(p5, True, "bộ đầy đủ nhưng chỉ 128 ảnh")
        check("lưới CŨ còn nguyên: bộ đầy đủ 128 vs 396 vẫn CHẶN", not ok5, msg5[:80])

        # ── hai cửa gốc không bị nới ────────────────────────────────────────────────────
        ok6, _ = B.accept(p4, False, "có lý do nhưng thiếu cờ duyệt")
        check("thiếu cờ duyệt tường minh thì CHẶN", not ok6)
        ok7, _ = B.accept(p4, True, "   ")
        check("thiếu LÝ DO thì CHẶN", not ok7)

        print("\n" + "=" * 78)
        print(f"{'ĐẠT' if not FAIL else 'HỎNG'} — {len(OK)} đạt, {len(FAIL)} hỏng")
        if FAIL:
            for f in FAIL:
                print("   hỏng:", f)
        return 1 if FAIL else 0
    finally:
        B.DIR, B.BASE = old_dir, old_base
        shutil.rmtree(tmp, ignore_errors=True)


def test_baseline_sets() -> None:
    """Cửa pytest để `pytest tests/test_baseline_sets.py` thu thập đủ lưới an toàn hai chiều."""
    OK.clear()
    FAIL.clear()
    assert main() == 0


if __name__ == "__main__":
    raise SystemExit(main())
