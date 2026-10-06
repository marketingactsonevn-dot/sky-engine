#!/usr/bin/env python3
"""
CỔNG THIẾT KẾ THEO NHÓM NGUỒN + THƯỚC ĐỐI XỨNG MỚI — kiểm bằng số liệu dựng sẵn.

    engine/.venv/bin/python engine/tests/test_gate_by_source.py

LỊCH SỬ HAI ĐỢT, và bài kiểm này phải giữ cả hai:
  · 02/08 sáng: cổng tách ngưỡng lệch L/R cho studio (25.0) khỏi ngưỡng chung (10.0) — vì chấm
    hai quần thể bằng một thước sinh vi phạm giả.
  · 02/08 đợt 4 («Cải hai cây thước»): điều tra `bench/corpus/DIEU-TRA-JAW-VSHAPE.md` chứng minh con số 38%
    kia đo mask cắt lệch bên do vật che + bù tư thế chủ ý, KHÔNG đo solver. Cổng chuyển sang
    chấm DƯ LƯỢNG SOLVER (khoá `.resid`, trường thô ÷ pose_gain từng bên, gate 5.0 chung cho
    mọi nhóm — hai quần thể trùng nhau trên thước này: med 0.47–2.39%). `.max_px` hạ xuống làm
    chẩn đoán per-image; mục phủ studio 25.0 nghỉ hưu CÙNG thước cũ, không phải bị nới.

Những điều phải đúng, mỗi điều hỏng theo một kiểu khác nhau:
    (a) `.resid` dưới 5.0 → xanh, trên 5.0 → đỏ — và CÙNG ngưỡng ở mọi nhóm nguồn: nếu ai đó
        thêm lại mục phủ symmetry theo nguồn mà không mang phân bố đo được, bài này phải gãy;
    (b) `.max_px` KHÔNG còn làm cổng — kể cả ở 38% (số jaw studio thật của thước cũ): nó đo
        vật che của tấm ảnh, đỏ nó là kết tội mask đang làm đúng việc;
    (c) OTHER thresholds (hair_leak 30.0 — raised 15→30 by Boss order, with the measurement
        behind it) are not silently LOOSENED further while the ruler changes;
    (d) file kết quả CŨ không làm cổng gãy: có per-image thì tự dựng lại theo nhóm; bảng cũ
        chỉ có `.max_px` thì KHÔNG có dòng đối xứng (chưa đo bằng thước mới ≠ đạt); slim/rỗng
        thì trả gộp/rỗng, không ném lỗi.
Chỉ kiểm (a) mà quên (b) là để hai thước cùng reo; chỉ kiểm (b) mà quên (a) là tắt hẳn chuông.
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "bench" / "corpus"))

import metrics as X  # noqa: E402

OK, FAIL = [], []


def check(name: str, cond: bool, detail: str = "") -> None:
    (OK if cond else FAIL).append(name)
    print(f"  [{'ĐẠT ' if cond else 'HỎNG'}] {name}{('  — ' + detail) if detail else ''}")


def img(source: str, resid_pct: float, max_pct: float | None = None) -> dict:
    """Một bản ghi per-image tối thiểu: một slider sống, một cặp đối xứng đủ hai thước."""
    return {"source": source, "frontal": True,
            "sliders": {"jaw": {"max_px": 5.0, "amp_ipd_pct": 3.0}},
            "symmetry_diff_pct": {"jaw.resid": resid_pct,
                                  "jaw.max_px": max_pct if max_pct is not None else resid_pct,
                                  "jaw.sum_px": resid_pct * 3}}


def sym(key: str, med: float) -> dict:
    return {"_symmetry": {key: {"med": med, "p95": med + 9.0}}, "_n_frontal": 11}


def main() -> int:
    print("CỔNG ĐỐI XỨNG = DƯ LƯỢNG SOLVER 5.0 chung mọi nhóm · `.max_px` chỉ chẩn đoán\n")

    check("GATES chấm `symmetry_resid_pct` = 5.0",
          X.GATES.get("symmetry_resid_pct") == 5.0, str(X.GATES.get("symmetry_resid_pct")))
    check("khoá cũ `symmetry_diff_pct` đã rời GATES (lịch sử, không còn cưỡng chế)",
          "symmetry_diff_pct" not in X.GATES)
    check("mục phủ studio 25.0 đã nghỉ hưu cùng thước cũ (GATE_BY_SOURCE rỗng)",
          X.GATE_BY_SOURCE == {}, str(X.GATE_BY_SOURCE))

    # ── (a) `.resid`: một ngưỡng chung, nhóm nào cũng thế ───────────────────────────────────
    r = {"aggregate_by_source": {"studio": sym("jaw.resid", 3.0),
                                 "ffhq": sym("jaw.resid", 3.0)}}
    v = X.verdict_by_source(r)
    check("(a) resid 3.0 (trên nền đo 0.47–2.39) dưới 5.0 → KHÔNG đỏ ở cả hai nhóm",
          v == [], f"{v}")

    r2 = {"aggregate_by_source": {"studio": sym("jaw.resid", 7.0),
                                  "ffhq": sym("jaw.resid", 7.0)}}
    v2 = X.verdict_by_source(r2)
    g2 = sorted(row.get("group") for row in v2)
    check("(a) resid 7.0 → đỏ Ở CẢ HAI nhóm, cùng check `symmetry_resid`",
          g2 == ["ffhq", "studio"] and all(row["check"] == "symmetry_resid" for row in v2),
          f"nhóm đỏ={g2}")
    check("(a) cả hai dòng đỏ ghi CÙNG ngưỡng 5.0 — không nhóm nào có ngưỡng riêng",
          len(v2) == 2 and all(row["gate"] == 5.0 for row in v2),
          f"gates={[row['gate'] for row in v2]}")

    # ── (b) `.max_px` chỉ còn là chẩn đoán ──────────────────────────────────────────────────
    r3 = {"aggregate_by_source": {"studio": sym("jaw.max_px", 38.0)}}
    v3 = X.verdict_by_source(r3)
    check("(b) max_px 38% (số jaw studio thật của thước cũ) → KHÔNG còn dòng nào",
          v3 == [], f"{v3}")

    # ── (c) ngưỡng khác không bị NỚI TIẾP âm thầm trong lúc đổi thước ───────────────────────
    #
    # hair_leak_pct = 30.0 is a Boss order (raised from 15.0 with the measurement behind it) and
    # Boss later confirmed «GIỮ» (keep) it. The corpus supports it: 711 real samples give hair_leak
    # p50 6.6 · p95 30.8 · max 42.8, so 30.0 sits right at p95. Changing it needs a NEW order with
    # a new corpus — the old corpus is not a reason to loosen further.
    # The spirit of (c) is unchanged: no silent loosening — so 30.0 is pinned by name (loosening
    # without an order + measurement breaks the line below), and both sides of the threshold are
    # checked: 31.0 must be red, 16.0 (red under the old 15.0) must now be GREEN.
    check("(c) GATES['hair_leak_pct'] ghim đúng 30.0 của lệnh 04/08 (cbc42a4)",
          X.GATES.get("hair_leak_pct") == 30.0, str(X.GATES.get("hair_leak_pct")))
    r4 = {"aggregate_by_source": {"studio": {
        "jaw": {"n": 4, "hair_leak_pct_med": 31.0, "max_px_med": 5.0,
                "dead_on_all": False, "dead_frac": 0.0}}}}
    v4 = X.verdict_by_source(r4)
    check("(c) hair_leak 31.0 ở studio đỏ với ngưỡng 30.0",
          len(v4) == 1 and v4[0]["check"] == "hair_leak_pct" and v4[0]["gate"] == 30.0,
          f"{v4}")
    r4b = {"aggregate_by_source": {"studio": {
        "jaw": {"n": 4, "hair_leak_pct_med": 16.0, "max_px_med": 5.0,
                "dead_on_all": False, "dead_frac": 0.0}}}}
    v4b = X.verdict_by_source(r4b)
    check("(c) hair_leak 16.0 (đỏ thời gate 15.0) nay KHÔNG đỏ — lệnh nới có hiệu lực",
          v4b == [], f"{v4b}")

    # ── (d) đường lui 1: file cũ CÓ per-image → tự dựng nhóm từ `images` ────────────────────
    #
    # 5 ảnh mỗi nhóm, KHÔNG phải 3 — sửa 02/08 đợt 6 cùng luật `SYM_MIN_N`. Bản cũ dùng 3 và
    # từ nay 3 là "n quá nhỏ, không chấm", nên ca này sẽ xanh vì lý do SAI (không đo được) chứ
    # không phải vì cổng làm đúng. Luật cỡ mẫu được kiểm riêng ở (e) ngay dưới.
    r5 = {"aggregate": {},
          "images": [img("studio", 2.0, max_pct=38.0)] * 5 + [img("ffhq", 7.0)] * 5}
    try:
        v5 = X.verdict_by_source(r5)
        g5 = sorted({row.get("group") for row in v5})
        check("(d) per-image dựng lại nhóm: studio resid 2.0 xanh (dù max_px 38) · ffhq 7.0 đỏ",
              g5 == ["ffhq"] and len(v5) == 1 and v5[0]["gate"] == 5.0
              and v5[0]["where"] == "jaw.resid", f"nhóm đỏ={g5} v={v5}")
    except Exception as ex:
        check("(d) per-image dựng lại nhóm: studio resid 2.0 xanh (dù max_px 38) · ffhq 7.0 đỏ",
              False, repr(ex))

    # ── (d) đường lui 2: bảng đo TRƯỚC đợt 4 chỉ có `.max_px` → không dòng đối xứng ─────────
    r6 = {"aggregate": {"_symmetry": {"jaw.max_px": {"med": 12.0, "p95": 30.0}},
                        "_n_frontal": 30}}
    try:
        v6 = X.verdict_by_source(r6)
        check("(d) file cũ chưa có `.resid`: không dòng đối xứng — «chưa đo» khác «đạt», "
              "không ném lỗi", v6 == [], f"{v6}")
    except Exception as ex:
        check("(d) file cũ chưa có `.resid`: không dòng đối xứng — «chưa đo» khác «đạt», "
              "không ném lỗi", False, repr(ex))

    # ── (d) đường lui 3: file slim mới (không per-image) vẫn chấm được `.resid` gộp ─────────
    r7 = {"aggregate": sym("jaw.resid", 7.0)}
    try:
        v7 = X.verdict_by_source(r7)
        check("(d) file slim: chấm `.resid` trên bảng gộp, ngưỡng 5.0, không có cột nhóm",
              len(v7) == 1 and v7[0]["gate"] == 5.0 and "group" not in v7[0], f"{v7}")
    except Exception as ex:
        check("(d) file slim: chấm `.resid` trên bảng gộp, ngưỡng 5.0, không có cột nhóm",
              False, repr(ex))

    try:
        v8 = X.verdict_by_source({})
        check("(d) result rỗng hoàn toàn: trả rỗng, không ném lỗi", v8 == [], f"{v8}")
    except Exception as ex:
        check("(d) result rỗng hoàn toàn: trả rỗng, không ném lỗi", False, repr(ex))

    # ── (e) CỠ MẪU: "trung vị của một ảnh" không được làm cổng ─────────────────────────────
    #
    # Thêm 02/08 đợt 6. Mục đỏ #7 của bảng hôm ấy là `synthetic eye_tilt.resid = 5.007` trên
    # n = 1 — không phải trung vị mà là MỘT tấm ảnh, vượt ngưỡng đúng 0.007, và tấm ấy còn là
    # bản dán kính của một ảnh ffhq đã đếm ở nhóm khác. Cổng đỏ vì cỡ mẫu, không vì engine.
    check("(e) `SYM_MIN_N` tồn tại và bằng 5", getattr(X, "SYM_MIN_N", None) == 5,
          str(getattr(X, "SYM_MIN_N", None)))

    r9 = {"aggregate_by_source": {"synthetic": {"_symmetry": {
        "eye_tilt.resid": {"med": 5.007, "p95": 5.007, "n": 1}}, "_n_frontal": 1}}}
    v9 = X.verdict_by_source(r9)
    check("(e) n = 1 vượt ngưỡng 0.007 → KHÔNG chấm (và có in ra dòng «n quá nhỏ»)",
          v9 == [], f"{v9}")

    r10 = {"aggregate_by_source": {"studio": {"_symmetry": {
        "eye_tilt.resid": {"med": 5.007, "p95": 9.0, "n": 5}}, "_n_frontal": 11}}}
    v10 = X.verdict_by_source(r10)
    check("(e) CÙNG con số ấy với n = 5 → VẪN đỏ — luật này lọc cỡ mẫu, không nới ngưỡng",
          len(v10) == 1 and v10[0]["where"] == "eye_tilt.resid", f"{v10}")

    r11 = {"aggregate": {"_symmetry": {"jaw.resid": {"med": 7.0, "p95": 9.0}}, "_n_frontal": 30}}
    v11 = X.verdict_by_source(r11)
    check("(e) bảng CŨ (chưa ghi `n` theo khoá) lùi về `_n_frontal` = 30 → vẫn chấm",
          len(v11) == 1 and v11[0]["gate"] == 5.0, f"{v11}")

    r12 = {"aggregate": {"_symmetry": {"jaw.resid": {"med": 7.0, "p95": 9.0}}}}
    v12 = X.verdict_by_source(r12)
    check("(e) không có `n` LẪN `_n_frontal`: vẫn chấm — «không biết cỡ mẫu» ≠ «bỏ qua»",
          len(v12) == 1, f"{v12}")

    print("\n" + "=" * 78)
    print(f"{'ĐẠT' if not FAIL else 'HỎNG'} — {len(OK)} đạt, {len(FAIL)} hỏng")
    for f in FAIL:
        print("   hỏng:", f)
    return 1 if FAIL else 0


if __name__ == "__main__":
    raise SystemExit(main())
