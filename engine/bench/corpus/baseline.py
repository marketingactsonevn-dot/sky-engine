"""
Baseline: so lần chạy này với lần đã DUYỆT, và KHÔNG BAO GIỜ tự ghi đè lần đã duyệt.

=================================================================================================
CƠ CHẾ, VÀ VÌ SAO NÓ PHẢI KHÓ CHỊU
=================================================================================================
    baseline/baseline.json        bản ĐÃ DUYỆT. Chỉ đổi khi có người gõ cờ duyệt tường minh.
    baseline/candidate-<ts>.json  MỌI lần chạy đều rơi vào đây. Không bao giờ bị ghi đè.
    baseline/latest.json          bản sao của candidate mới nhất, để gõ lệnh cho gọn.

Một bộ đo tự ghi đè baseline sau mỗi lần chạy là một bộ đo LUÔN XANH. Nó ghi lại hiện trạng
rồi so hiện trạng với chính nó. Đó không phải là kiểm — đó là một cái máy ghi nhật ký đội lốt.

Nên `accept()` đòi ba thứ cùng lúc:
  1. cờ `approved=True` (từ `--accept` trên dòng lệnh),
  2. `reason` không rỗng — ghi vào file baseline mới, để nửa năm sau còn biết VÌ SAO
     một con số xấu đi mà vẫn được nhận,
  3. bản cũ được lưu lại thành `baseline-<ts>.bak.json` trước khi thay.

Và có một khoá cứng KHÔNG cờ nào mở được: nếu lần chạy mới có ÍT ẢNH HƠN baseline thì `accept()`
từ chối. Cách dễ nhất để "sửa" một hồi quy là lặng lẽ đo trên ít ảnh hơn, và nó xảy ra do vô ý
nhiều hơn do cố tình (chạy thử với `--limit 5` rồi quen tay gõ `--accept`).

=================================================================================================
SO CÁI GÌ
=================================================================================================
CHỈ so khi hai bảng đo CÙNG ĐIỀU KIỆN (QA-01, 18/09/2026) — cùng phiên bản thước
(`metric_version`), cùng công thức (`recipe_version`), khổ làm việc, giá trị slider và tập ảnh.
Lệch một trong các điều kiện này thì
`compare` trả trạng thái riêng (`metric_version_mismatch` / `condition_mismatch` /
`fixture_mismatch`) với 0 dòng «hồi quy»: thiếu mốc so được là THIẾU MỐC, không phải ảnh hỏng đi.
Cách ra duy nhất là đo lại rồi `accept --accept --reason …` — không có cờ nào ép so cho qua.

So theo TỪNG SLIDER × TỪNG CHỈ SỐ, dùng trung vị của cả corpus. Ngưỡng ồn (`NOISE`) tồn tại vì
`segment`/`faceparse` không hoàn toàn tất định trên mọi máy, và một dao động 0.3% không phải là
hồi quy. Ngưỡng đó là NGƯỠNG TUYỆT ĐỐI theo đơn vị của từng chỉ số, không phải phần trăm tương
đối: 0.02 px trên 0.00 px là vô hạn phần trăm nhưng vẫn là không có gì.
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
DIR = HERE / "baseline"
BASE = DIR / "baseline.json"
LATEST = DIR / "latest.json"

#: Chỉ số nào "lớn hơn là tệ hơn". Mọi chỉ số còn lại được so theo hướng ngược lại.
WORSE_HIGH = {
    "hair_leak_pct_med", "bg_leak_pct_med", "bg_peak_ipd_med", "hair_peak_ipd_med",
    "skin_edge_err_mean_med", "skin_edge_err_p95_med", "skin_edge_err_p95_p95",
    "iris_px_med", "iris_px_p95", "teeth_px_med", "fold_pixels_med", "fold_pixels_p95",
    "no_edge_frac_med",
}
#: Lớn hơn là TỐT hơn — biên độ. Slider yếu đi là hồi quy y như slider rò nhiều hơn.
#:
#: HAI KHOÁ «ĐI THEO» THÊM 18/09/2026 (QA-01, lượt rà soát đối kháng). Thước phiên bản 2 sinh ra
#: `iris_follow_px`/`teeth_follow_px` cho ba trường Tư thế đầu và nói rằng chúng canh «cái kiểu
#: hỏng NGƯỢC LẠI» — ai đó ghim mống mắt trong khi mi dịch. Nhưng vòng so ở `compare` BỎ QUA mọi
#: khoá không nằm trong hai tập này (`if k not in WORSE_HIGH and k not in WORSE_LOW: continue`),
#: nên lúc thêm vào chúng KHÔNG được so lần nào: `verdict()` chỉ bắt được cú rơi xuống hẳn dưới
#: `FOLLOW_MIN_PX` = 1e-4, còn một cú trôi 10,9 px → 0,001 px thì `verdict()` vẫn xanh (0,001 >
#: 1e-4) VÀ `compare` không thấy — đúng loại đèn xanh câm mà cả file này sinh ra để chống.
#: THẤP HƠN LÀ TỆ HƠN vì đây là «có đi theo không», cùng hướng với biên độ; trần thì đã có hàng
#: rào lo. Chỉ `_med`: với một chỉ số «phải dịch», đuôi đáng lo là đuôi THẤP, mà `aggregate` chỉ
#: tính p95 (đuôi cao) — ghim p95 ở đây là ghim một con số không nói gì.
#: Ngưỡng ồn: `_noise_for` đọc đuôi `_px_med` ⇒ NOISE["px"] = 0,02 px, đúng đơn vị.
WORSE_LOW = {"amp_ipd_pct_med", "max_px_med", "iris_follow_px_med", "teeth_follow_px_med"}

#: Dao động dưới mức này không tính. Đơn vị = đơn vị của chính chỉ số đó.
NOISE = {"pct": 0.5, "ipd": 0.05, "px": 0.02, "frac": 0.01, "count": 0.0}


#: Mốc/ứng viên KHÔNG đóng dấu `metric_version` = mọi file ghi trước 18/09/2026 = thước phiên bản 1
#: (bảng phiên bản ở `metrics.METRIC_VERSION`). Đọc là 1 chứ không đọc là «bằng phiên bản hiện
#: tại»: coi một file cũ là «chắc cũng cùng thước» chính là cách thước mới bị đem đo mốc cũ.
UNSTAMPED_METRIC_VERSION = 1
# Corpus before this stamp always called the legacy Face Size route (recipes 1–4).
UNSTAMPED_RECIPE_VERSION = 4

#: Trạng thái của `compare` mang nghĩa «KHÔNG SO ĐƯỢC» — khác hẳn «so rồi, không hồi quy».
#: Người gọi (dòng lệnh, `test_reshape_regression.tier3`) đọc tập này để BỎ QUA RA TIẾNG thay vì
#: tô xanh hay tô đỏ: cả hai màu đều là nói dối về một phép so chưa hề diễn ra.
NOT_COMPARABLE = frozenset({"no_baseline", "missing_table", "metric_version_mismatch",
                            "condition_mismatch", "fixture_mismatch"})


def _set_of(key: str) -> str | None:
    """`aggregate_bo104` → «bo104»; `aggregate`/`aggregate_validation` → None (nằm ở tầng trên)."""
    if key.startswith("aggregate_") and key != "aggregate_validation":
        return key[len("aggregate_"):]
    return None


def conditions(doc: dict, key: str = "aggregate") -> dict:
    """
    Điều kiện đo của ĐÚNG bảng `key` trong một file kết quả/mốc: phiên bản thước, khổ làm việc,
    giá trị slider, dấu vân tay tập ảnh (None = file cũ không ghi).

    Bảng của TẬP CÓ TÊN (`bo104`) trong một MỐC nằm ở `_sets[tập]` và mang điều kiện RIÊNG của lần
    chốt tập ấy — `accept` gộp chứ không đè, nên mốc đầy đủ đo bằng thước 1 và mốc bo104 đo bằng
    thước 2 sống chung một file được, và mỗi bảng phải được hỏi đúng dấu của chính nó.
    """
    name = _set_of(key)
    src = doc
    if name is not None and key not in doc:
        src = doc.get("_sets", {}).get(name, {}) or {}
    ids_key = "image_ids_sha1_validation" if key == "aggregate_validation" else "image_ids_sha1"
    return {"metric_version": int(src.get("metric_version", UNSTAMPED_METRIC_VERSION)),
            "recipe_version": int(src.get("recipe_version", UNSTAMPED_RECIPE_VERSION)),
            "work_long_edge": src.get("work_long_edge", doc.get("work_long_edge")),
            "slider_value": src.get("slider_value", doc.get("slider_value")),
            "image_ids_sha1": src.get(ids_key)}


def _noise_for(key: str) -> float:
    if "_pct" in key:
        return NOISE["pct"]
    if "peak_ipd" in key or "amp_ipd" in key:
        return NOISE["ipd"]
    if key.endswith("_px_med") or key.endswith("_px_p95"):
        return NOISE["px"]
    if "frac" in key:
        return NOISE["frac"]
    if "fold_pixels" in key:
        return NOISE["count"]
    return NOISE["px"]


def save_candidate(result: dict, note: str = "") -> Path:
    DIR.mkdir(parents=True, exist_ok=True)
    ts = time.strftime("%Y%m%d-%H%M%S")
    result = dict(result)
    result["_stamp"] = ts
    result["_note"] = note
    # Bỏ chi tiết từng ảnh khỏi file so sánh: nó nặng vài chục MB và không ai diff bằng mắt.
    # Bản đầy đủ vẫn được ghi cạnh đó.
    full = DIR / f"candidate-{ts}-full.json"
    full.write_text(json.dumps(result, indent=1, ensure_ascii=False))
    slim = {k: v for k, v in result.items() if k != "images"}
    slim["n_images"] = len(result.get("images", []))
    p = DIR / f"candidate-{ts}.json"
    p.write_text(json.dumps(slim, indent=1, ensure_ascii=False))
    shutil.copyfile(p, LATEST)
    return p


def compare(cand: dict, base: dict | None = None, key: str = "aggregate") -> dict:
    """
    Bảng thay đổi giữa `cand` và baseline. `regressions` rỗng = an toàn.

    `key` chọn BẢNG GỘP nào đem ra so — và phải so ĐÚNG TẬP với ĐÚNG TẬP:
        "aggregate"             toàn bộ ảnh đã đo (calibration + validation) — dùng cho `measure`
        "aggregate_validation"  chỉ tập validation — dùng cho bộ kiểm hồi quy, vì nó chỉ đo
                                validation cho nhanh.
    Trộn hai bảng là so trung vị của 128 ảnh với trung vị của 396 ảnh: ra hàng chục dòng
    "hồi quy" lẫn "cải thiện" trong khi engine không đổi gì. Xem ghi chú ở `metrics.run`.
    """
    if base is None:
        if not BASE.exists():
            return {"status": "no_baseline",
                    "message": "chưa có baseline — chạy `run.py accept` để đặt bản đầu tiên",
                    "regressions": [], "improvements": []}
        base = json.loads(BASE.read_text())

    # BẢNG CỦA TẬP CÓ TÊN nằm trong `_sets`, không nằm ở tầng trên cùng — xem `accept()`, chỗ
    # gộp. Ứng viên thì vẫn để ở tầng trên (nó chỉ vừa đo xong một tập, chưa gộp vào đâu cả).
    ca = cand.get(key, {})
    ba = base.get(key, {})
    if not ba and key.startswith("aggregate_"):
        ba = base.get("_sets", {}).get(key[len("aggregate_"):], {}).get("aggregate", {}) or {}
    # Bảng vắng mặt phải KÊU LÊN, không được im lặng trả 0 hồi quy: hai dict rỗng so với nhau
    # cho "an toàn" — đúng cái đèn xanh giả mà cả file này sinh ra để chống.
    if not ba or not ca:
        who = "mốc chuẩn" if not ba else "lần chạy này"
        return {"status": "missing_table",
                "message": (f"KHÔNG SO ĐƯỢC: {who} không có bảng `{key}`. Mốc chuẩn đo trước "
                            f"01/08/2026 chưa có bảng validation — chạy lại `measure` rồi "
                            f"`accept` để mốc mang đủ hai bảng."),
                "regressions": [{"slider": "-", "metric": key, "why": "thiếu bảng gộp",
                                 "delta": None}],
                "improvements": [], "new_sliders": []}
    # ── CÙNG ĐIỀU KIỆN ĐO THÌ MỚI SO — xem khối đầu file ───────────────────────────────────────
    cc, bc = conditions(cand, key), conditions(base, key)
    khong_so = {"regressions": [], "improvements": [], "new_sliders": [],
                "cand_conditions": cc, "base_conditions": bc,
                "base_stamp": base.get("_stamp"), "cand_stamp": cand.get("_stamp")}
    if cc["metric_version"] != bc["metric_version"]:
        return {"status": "metric_version_mismatch", **khong_so,
                "message": (f"KHÔNG SO ĐƯỢC — THIẾU MỐC, không phải hồi quy: bảng `{key}` của mốc "
                            f"đo bằng thước phiên bản {bc['metric_version']}, lần chạy này bằng "
                            f"phiên bản {cc['metric_version']} (bảng thay đổi ở "
                            f"`metrics.METRIC_CHANGES`). Đo lại bằng thước hiện tại rồi "
                            f"`accept --accept --reason …` để có mốc so được.")}
    for what, label in (("recipe_version", "phiên bản công thức"), ("work_long_edge", "khổ làm việc"), ("slider_value", "giá trị slider")):
        if cc[what] is not None and bc[what] is not None and cc[what] != bc[what]:
            return {"status": "condition_mismatch", **khong_so,
                    "message": (f"KHÔNG SO ĐƯỢC: {label} khác nhau (mốc {bc[what]}, lần chạy này "
                                f"{cc[what]}). Số pixel và cả tỉ lệ rò đổi theo khổ/biên độ — "
                                f"chênh lệch lúc này là của điều kiện đo, không phải của engine.")}
    if (cc["image_ids_sha1"] and bc["image_ids_sha1"]
            and cc["image_ids_sha1"] != bc["image_ids_sha1"]):
        return {"status": "fixture_mismatch", **khong_so,
                "message": (f"KHÔNG SO ĐƯỢC: bảng `{key}` của mốc và của lần chạy này đo trên HAI "
                            f"TẬP ẢNH KHÁC NHAU (dấu vân tay id lệch). Trung vị của hai quần thể "
                            f"khác nhau chênh nhau dù engine y hệt — đo lại đúng tập của mốc.")}

    # SLIDER ĐÃ NGHỈ HƯU ≠ slider biến mất. Ứng viên từ 18/09 mang `sliders_known` = mọi trường
    # `ReshapeParams` lúc đo; khoá của mốc không còn trong đó là khoá đã bị gỡ khỏi sản phẩm
    # (`eye_distance` tách thành `_l/_r` ngày 04/08 — mốc 02/08 còn giữ nó và bị báo oan «BIẾN
    # MẤT» ở mọi lần so). Ứng viên cũ không có danh sách ⇒ giữ nguyên cách báo cũ.
    known = set(cand.get("sliders_known") or ())
    reg, imp, newly, retired = [], [], [], []
    for s in sorted(set(ca) | set(ba)):
        if s.startswith("_"):
            continue
        if s not in ba:
            newly.append({"slider": s, "why": "slider mới trong lần chạy này"})
            continue
        if s not in ca:
            if known and s not in known:
                retired.append({"slider": s, "why": "slider đã gỡ khỏi ReshapeParams"})
                continue
            reg.append({"slider": s, "metric": "-", "why": "slider BIẾN MẤT khỏi lần chạy này",
                        "delta": None})
            continue
        for k in sorted(set(ca[s]) | set(ba[s])):
            if k not in WORSE_HIGH and k not in WORSE_LOW:
                continue
            a, b = ca[s].get(k), ba[s].get(k)
            if a is None or b is None:
                continue
            d = a - b
            if abs(d) <= _noise_for(k):
                continue
            worse = (d > 0) if k in WORSE_HIGH else (d < 0)
            row = {"slider": s, "metric": k, "base": round(b, 4), "now": round(a, 4),
                   "delta": round(d, 4)}
            (reg if worse else imp).append(row)

    # Slider chết là hạng mục riêng: nó không phải "một chỉ số xấu đi" mà là engine mất hẳn
    # một chức năng, nên nó phải nổi lên đầu chứ không lẫn vào bảng số.
    for s in sorted(set(ca) & set(ba)):
        if s.startswith("_"):
            continue
        was, now = ba[s].get("dead_on_all"), ca[s].get("dead_on_all")
        if now and not was:
            reg.insert(0, {"slider": s, "metric": "dead_on_all", "base": False, "now": True,
                           "delta": "CHẾT"})
        elif was and not now:
            imp.insert(0, {"slider": s, "metric": "dead_on_all", "base": True, "now": False,
                           "delta": "SỐNG LẠI"})

    # `gk`, KHÔNG phải `key`: tham số `key` của hàm (chọn bảng gộp nào đem ra so) có tên trùng,
    # và vòng lặp này GHI ĐÈ mất nó. Hậu quả trước khi sửa: sau vòng lặp `key` luôn bằng
    # "_preview_export", nên `n` luôn lấy `n_images` và trường `"key"` trả về luôn sai — nhãn
    # "[tập validation]" / "[toàn bộ ảnh đã đo]" ở `print_compare` in ngược. SỐ thì đúng (chúng
    # tính xong trước vòng lặp), chỉ NHÃN nói dối — đúng loại lỗi khó bắt nhất trong một file
    # sinh ra để chống hiểu nhầm.
    for gk, name in (("_symmetry", "đối xứng"), ("_preview_export", "preview↔export")):
        a, b = ca.get(gk), ba.get(gk)
        if not a or not b:
            continue
        if gk == "_preview_export":
            d = a["p95"] - b["p95"]
            if abs(d) > NOISE["px"]:
                (reg if d > 0 else imp).append({"slider": name, "metric": "p95_px",
                                                "base": round(b["p95"], 4),
                                                "now": round(a["p95"], 4), "delta": round(d, 4)})
        else:
            for pair in sorted(set(a) & set(b)):
                d = a[pair]["med"] - b[pair]["med"]
                if abs(d) > NOISE["pct"]:
                    (reg if d > 0 else imp).append({"slider": f"{name}:{pair}", "metric": "med_pct",
                                                    "base": round(b[pair]["med"], 3),
                                                    "now": round(a[pair]["med"], 3),
                                                    "delta": round(d, 3)})

    n = "n_validation" if key == "aggregate_validation" else "n_images"
    return {"status": "ok", "key": key,
            "base_stamp": base.get("_stamp"), "cand_stamp": cand.get("_stamp"),
            "base_n": base.get(n, base.get("n_images")),
            "cand_n": cand.get(n, cand.get("n_images")),
            "regressions": reg, "improvements": imp, "new_sliders": newly,
            "retired_sliders": retired, "cand_conditions": cc, "base_conditions": bc}


def accept(cand_path: Path, approved: bool, reason: str) -> tuple[bool, str]:
    """Thăng `cand_path` lên baseline. Trả (thành công, lý do)."""
    if not approved:
        return False, ("TỪ CHỐI: thiếu cờ duyệt tường minh. baseline chỉ đổi khi có người "
                       "quyết định, không đổi vì một lần chạy đi qua.")
    if not reason.strip():
        return False, "TỪ CHỐI: phải ghi LÝ DO (--reason). Baseline không có lý do là baseline mù."
    if not cand_path.exists():
        return False, f"TỪ CHỐI: không thấy {cand_path}"
    cand = json.loads(cand_path.read_text())

    # Ứng viên KHÔNG đóng dấu thước là ứng viên ghi bởi mã trước 18/09: nhận nó làm mốc hôm nay
    # là trồng thêm một mốc «phiên bản 1» mà lần so nào sau đó cũng bị từ chối. Đo lại rẻ hơn.
    if "metric_version" not in cand:
        return False, ("TỪ CHỐI: ứng viên không đóng dấu `metric_version` (ghi bởi mã trước "
                       "18/09/2026). Chạy lại `run.py measure` bằng mã hiện tại rồi mới accept.")

    if type(cand.get("recipe_version")) is not int or cand["recipe_version"] < 1:
        return False, "TỪ CHỐI: ứng viên chưa đóng dấu recipe_version; đo lại với công thức tường minh."

    # TẬP NÀO ĐÃ ĐO — "full" (toàn corpus) hay "bo104" (bộ thường ngày). `measure` ghi trường
    # này vào bản ứng viên; bản cũ không có thì coi như "full", đúng như trước.
    cand_set = cand.get("_set", "full")

    if BASE.exists():
        old = json.loads(BASE.read_text())

        # ── LƯỚI AN TOÀN: ÍT ẢNH HƠN THÌ CHẶN — nhưng phải so CÙNG MỘT TẬP ─────────────────
        #
        # Luật gốc so `n_images` của ứng viên với `n_images` của baseline, và nó đã cứu một bàn
        # thua thật ngày 01/08 (chặn một lượt 128 ảnh định lên làm chuẩn của bộ 396). GIỮ NGUYÊN.
        #
        # Nhưng từ 02/08 có TẬP THỨ HAI: bộ 104 ảnh thường ngày (lệnh Đại ca — một lượt 396 ảnh
        # mất 42 phút). Bộ đó CỐ Ý nhỏ hơn và là một quần thể KHÁC, nên đem 104 so với 396 rồi
        # kêu "ít ảnh hơn" là bắt nhầm người.
        #
        # Cách phân biệt: so số ảnh với LẦN CHỐT TRƯỚC CỦA CHÍNH TẬP ẤY. Cùng tập mà ít ảnh đi
        # → vẫn chặn cứng, không cờ nào mở được. Tập khác → cho qua, và nói rõ ra để không ai
        # tưởng mình vừa chốt lại bộ lớn.
        prev_n = (old.get("_sets", {}).get(cand_set, {}).get("n_images")
                  if cand_set != "full" else old.get("n_images", 0))
        if prev_n and cand.get("n_images", 0) < prev_n:
            return False, (f"TỪ CHỐI: lần chạy này chỉ có {cand.get('n_images')} ảnh, còn lần "
                           f"chốt trước của CÙNG tập «{cand_set}» có {prev_n}. Đo trên ít ảnh "
                           f"hơn rồi nhận làm chuẩn mới là cách dễ nhất để giấu một hồi quy.")

        bak = DIR / f"baseline-{old.get('_stamp', 'unknown')}.bak.json"
        shutil.copyfile(BASE, bak)
    else:
        old = None

    stamp = time.strftime("%Y-%m-%d %H:%M:%S")

    # ── GỘP, KHÔNG ĐÈ ──────────────────────────────────────────────────────────────────────
    # Chốt một lượt bộ 104 KHÔNG được xoá số của bộ đầy đủ. Hai tập đo hai thứ khác nhau và cả
    # hai đều còn dùng: bộ 104 cho việc hằng ngày, bộ đầy đủ cho những đợt sửa lớn. Đè lên nhau
    # là mỗi lần đổi tập lại mất trắng mốc của tập kia — và không ai nhận ra cho tới lần so
    # tiếp theo, lúc bảng in ra toàn "chỉ số mới".
    if cand_set == "full":
        out = dict(cand)
        out["_sets"] = (old or {}).get("_sets", {})
    else:
        out = dict(old) if old else {}
        out["_sets"] = dict(out.get("_sets", {}))
        out["_sets"][cand_set] = {
            "n_images": cand.get("n_images"),
            "_stamp": cand.get("_stamp"),
            "_accepted_at": stamp,
            "_accept_reason": reason,
            "aggregate": cand.get(f"aggregate_{cand_set}") or cand.get("aggregate"),
            # Điều kiện đo của RIÊNG tập này — `conditions()` đọc lại ở đúng chỗ này.
            "metric_version": cand.get("metric_version"),
            "recipe_version": cand.get("recipe_version"),
            "work_long_edge": cand.get("work_long_edge"),
            "slider_value": cand.get("slider_value"),
            "image_ids_sha1": cand.get("image_ids_sha1"),
        }
    out["_accepted_at"] = stamp
    out["_accept_reason"] = reason
    BASE.write_text(json.dumps(out, indent=1, ensure_ascii=False))
    where = "baseline" if cand_set == "full" else f"baseline · tập «{cand_set}»"
    return True, f"{where} mới: {cand.get('_stamp')} ({cand.get('n_images')} ảnh) — {reason}"


def print_compare(cmp: dict) -> None:
    if cmp["status"] != "ok":
        print(cmp["message"])
        return
    tap = "tập validation" if cmp.get("key") == "aggregate_validation" else "toàn bộ ảnh đã đo"
    print(f"baseline {cmp['base_stamp']} ({cmp['base_n']} ảnh)  →  "
          f"hiện tại {cmp['cand_stamp']} ({cmp['cand_n']} ảnh)   [{tap}]")
    for name, rows in (("HỒI QUY", cmp["regressions"]), ("TỐT LÊN", cmp["improvements"])):
        print(f"\n{name}: {len(rows)}")
        for r in rows[:40]:
            print(f"   {r['slider']:24s} {r['metric']:22s} "
                  f"{r.get('base')} → {r.get('now')}  (Δ {r.get('delta')})")
        if len(rows) > 40:
            print(f"   … còn {len(rows) - 40} dòng")
    if cmp["new_sliders"]:
        print(f"\nSLIDER MỚI: {[r['slider'] for r in cmp['new_sliders']]}")
    if cmp.get("retired_sliders"):
        print(f"SLIDER ĐÃ NGHỈ HƯU (không tính hồi quy): "
              f"{[r['slider'] for r in cmp['retired_sliders']]}")


def exit_code(cmp: dict) -> int:
    """0 = so được và sạch · 1 = có hồi quy · 2 = KHÔNG SO ĐƯỢC (thiếu mốc cùng điều kiện).
    `no_baseline` giữ mã 0 như trước nay — lượt đo đầu tiên của một kho mới không phải lỗi."""
    if cmp.get("regressions"):
        return 1
    if cmp.get("status") in NOT_COMPARABLE and cmp.get("status") != "no_baseline":
        return 2
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["compare", "accept", "show"])
    ap.add_argument("--file", default=str(LATEST))
    ap.add_argument("--accept", action="store_true", dest="approved")
    ap.add_argument("--reason", default="")
    a = ap.parse_args()

    if a.cmd == "show":
        if not BASE.exists():
            print("chưa có baseline")
            return 1
        b = json.loads(BASE.read_text())
        print(json.dumps({k: b.get(k) for k in ("_stamp", "_accepted_at", "_accept_reason",
                                                "n_images", "work_long_edge")},
                         indent=1, ensure_ascii=False))
        return 0

    p = Path(a.file)
    if not p.exists():
        print(f"không thấy {p} — chạy `run.py measure` trước")
        return 1
    cand = json.loads(p.read_text())

    if a.cmd == "compare":
        c = compare(cand)
        print_compare(c)
        return exit_code(c)

    ok, msg = accept(p, a.approved, a.reason)
    print(msg)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
