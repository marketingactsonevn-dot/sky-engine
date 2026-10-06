"""
TAY-E4 — đối chứng âm cho mốc corpus MỚI (chạy SAU `run.py measure`, TRƯỚC hoặc SAU `accept`). Không đo ảnh nào.

Lấy ứng viên vừa đo làm cả «mốc» lẫn «lần chạy»: (a) không đổi gì ⇒ `baseline.compare` phải báo 0 hồi quy;
(b) cấy lệch vượt ngưỡng ồn vào một chỉ số hình học của bảng validation ⇒ phải báo ≥ 1 hồi quy ở ĐÚNG chỗ cấy.
Hai vế cùng đúng mới chứng minh mốc mới «có răng» trước khi tin một lần «0 hồi quy» của tầng 3.

Chạy trong engine/:  .venv/bin/python ../engine/bench/corpus/e4_doi_chung.py [bench/corpus/baseline/latest.json]
"""
import copy
import json
import sys
from pathlib import Path

sys.path[:0] = [str(Path.cwd() / "bench" / "corpus"), str(Path.cwd())]
import baseline as B  # noqa: E402

p = Path(sys.argv[1] if len(sys.argv) > 1 else "bench/corpus/baseline/latest.json")
cand = json.loads(p.read_text())
key = "aggregate_validation"
assert cand.get(key), f"{p} không có bảng {key}"
c0 = B.compare(cand, copy.deepcopy(cand), key=key)
print(f"(a) tự so: status={c0.get('status', 'ok')} · hồi quy {len(c0.get('regressions', []))}")
assert not c0.get("regressions") and c0.get("status", "ok") not in B.NOT_COMPARABLE, c0.get("message")

slider = "face_size" if "face_size" in cand[key] else sorted(cand[key])[0]
cay = copy.deepcopy(cand)
row = cay[key][slider]
for m in ("fold_pixels_p95", "iris_px_p95", "bg_peak_ipd_p95", "hair_leak_pct_p95"):
    if isinstance(row.get(m), (int, float)):
        row[m] = float(row[m]) + 50.0          # vượt mọi ngưỡng ồn px/%
        break
c1 = B.compare(cay, cand, key=key)
hit = [r for r in c1.get("regressions", []) if r.get("slider") == slider and r.get("metric") == m]
print(f"(b) cấy {slider}.{m} +50: hồi quy {len(c1.get('regressions', []))} · trúng chỗ cấy {len(hit)}")
assert hit, "mốc mới MÙ với hồi quy cấy — đừng accept"
print("ĐỐI CHỨNG ĐẠT")
