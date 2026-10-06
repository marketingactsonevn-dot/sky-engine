#!/usr/bin/env python3
"""
CỔNG «CÙNG ĐIỀU KIỆN THÌ MỚI SO» CỦA `bench/corpus/baseline.py` — ghim phép sửa QA-01 (18/09/2026).

VÌ SAO FILE NÀY TỒN TẠI. Đợt 18/09 thêm vào `baseline.py` gần trọn một tầng quyết định mới —
`conditions()`, ba trạng thái KHÔNG SO ĐƯỢC (`metric_version_mismatch` / `condition_mismatch` /
`fixture_mismatch`), rọ `NOT_COMPARABLE`, danh sách «slider đã nghỉ hưu», `exit_code()` và một
khoá cứng trong `accept()` — và tầng ấy quyết định tầng 3 của `test_reshape_regression.py` được
tô XANH, tô ĐỎ hay BỎ QUA. Sau lượt rà soát đối kháng thì KHÔNG một dòng nào trong đó có người
gọi: tầng 3 chỉ đi qua ĐÚNG MỘT nhánh (mốc phiên bản 1 ⇒ bỏ qua) rồi `return`, còn `run.py
compare` cần một file ứng viên trên đĩa mà kho không có. Một cái cổng chưa ai bấm thử là một cái
cổng chưa biết có mở hay không.

Phép thử ở đây KHÔNG đo ảnh: đầu vào là từ điển dựng tay, chạy dưới một giây. Đó là chủ ý —
tầng này là LOGIC SO SÁNH, và trộn nó với một lượt đo 128 ảnh chỉ làm cả hai chậm và mờ.

MỖI MỤC CÓ ĐỐI CHỨNG: chỗ nào đòi «phải ĐỎ» thì có một biến thể phải XANH ngay cạnh, để một
`compare` trả bừa «không hồi quy» hay trả bừa «không so được» đều bị bắt.

CÁI HỎNG THẬT MÀ FILE NÀY BẮT ĐƯỢC (đo 18/09, mã trước phép sửa cùng ngày): hai chỉ số
`iris_follow_px`/`teeth_follow_px` của thước phiên bản 2 KHÔNG nằm trong `WORSE_HIGH` cũng không
nằm trong `WORSE_LOW`, mà vòng so bỏ qua mọi khoá ngoài hai tập ấy. Nên một cú trôi
`iris_follow_px_med` 10,9 px → 0,001 px — tức mống mắt gần như NGỪNG đi theo khối đầu, đúng cái
«kiểu hỏng ngược lại» mà chú thích của `metrics.HEADPOSE` nói là đã canh — lọt qua CẢ HAI cửa:
`verdict()` xanh vì 0,001 > `FOLLOW_MIN_PX` (1e-4), và `compare()` xanh vì chỉ số ấy không được
phân loại. Mục «mống mắt ngừng đi theo là HỒI QUY» dưới đây đỏ trên phân loại cũ, xanh trên mới.

Chạy:  engine/.venv/bin/python engine/tests/test_corpus_baseline_dieu_kien.py    (< 1 giây)
       hoặc `pytest engine/tests/test_corpus_baseline_dieu_kien.py`
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "bench" / "corpus"))

import baseline as B                                                   # noqa: E402
import metrics as X                                                    # noqa: E402

#: Một dòng slider tối thiểu nhưng ĐỦ THẬT: mang đúng những khoá mà `compare` biết đọc.
#: `dead_on_all`/`dead_frac` phải có mặt — `compare` hỏi `dead_on_all` ở vòng thứ hai.
def _hang(**kw) -> dict:
    row = {"n": 8, "dead_on_all": False, "dead_frac": 0.0,
           "amp_ipd_pct_med": 10.0, "max_px_med": 20.0,
           "iris_px_med": 0.20, "bg_peak_ipd_med": 7.0}
    row.update(kw)
    return row


def _bang(sliders: dict, **top) -> dict:
    """Một file kết quả/mốc tối thiểu, đóng dấu ĐẦY ĐỦ theo mã hiện hành."""
    doc = {"metric_version": X.METRIC_VERSION, "recipe_version": X.PIPELINE_VERSION_CURRENT,
           "work_long_edge": X.WORK_LONG, "slider_value": X.SLIDER_MAX,
           "image_ids_sha1": "a" * 40, "image_ids_sha1_validation": "b" * 40,
           "sliders_known": list(X.ALL_SLIDERS),
           "n_images": 128, "n_validation": 128,
           "aggregate": dict(sliders), "aggregate_validation": dict(sliders)}
    doc.update(top)
    return doc


def _chay() -> list[tuple[str, bool, str]]:
    ra: list[tuple[str, bool, str]] = []

    def ok(ten: str, dieu: bool, chi_tiet: str = "") -> None:
        ra.append((ten, bool(dieu), chi_tiet))

    goc = {"head_yaw": _hang(iris_follow_px_med=10.89, teeth_follow_px_med=7.56),
           "face_size": _hang()}

    # ── 0. ĐỐI CHỨNG GỐC: hai bảng Y HỆT phải cho 0 hồi quy và trạng thái "ok" ────────────
    # Không có hàng này thì mọi hàng «phải ĐỎ» bên dưới có thể đỏ vì một lý do khác.
    c = B.compare(_bang(goc), _bang(goc))
    ok("hai bảng y hệt ⇒ status ok, 0 hồi quy, 0 cải thiện",
       c["status"] == "ok" and not c["regressions"] and not c["improvements"],
       f"{c['status']} · {len(c['regressions'])} hồi quy")
    ok("đối chứng gốc: mã thoát 0", B.exit_code(c) == 0, f"{B.exit_code(c)}")

    # ── 1. MỐNG MẮT / RĂNG NGỪNG ĐI THEO LÀ HỒI QUY ──────────────────────────────────────
    # Đây là cái hỏng thật — xem khối dẫn ở đầu file. 0,001 px vẫn TRÊN `FOLLOW_MIN_PX` nên
    # `verdict()` không bắt được; chỗ duy nhất bắt được là vòng so này.
    ngung = {"head_yaw": _hang(iris_follow_px_med=0.001, teeth_follow_px_med=0.002),
             "face_size": _hang()}
    c = B.compare(_bang(ngung), _bang(goc))
    ten_reg = {(r["slider"], r["metric"]) for r in c["regressions"]}
    ok("mống mắt ngừng đi theo khối đầu ⇒ HỒI QUY",
       ("head_yaw", "iris_follow_px_med") in ten_reg, f"{sorted(ten_reg)}")
    ok("răng ngừng đi theo khối đầu ⇒ HỒI QUY",
       ("head_yaw", "teeth_follow_px_med") in ten_reg, f"{sorted(ten_reg)}")
    ok("và nó KHÔNG bị đọc ngược thành «cải thiện»",
       not any(r["metric"].startswith(("iris_follow", "teeth_follow"))
               for r in c["improvements"]), f"{len(c['improvements'])} cải thiện")

    # ĐỐI CHỨNG DƯƠNG: dựng lại PHÂN LOẠI CŨ ngay trong tiến trình (bỏ hai khoá khỏi
    # `WORSE_LOW`) — vòng so phải TRỞ LẠI mù. Không có hàng này thì không ai chứng minh được
    # phép sửa đã sửa cái gì.
    cu = B.WORSE_LOW
    try:
        B.WORSE_LOW = frozenset(cu) - {"iris_follow_px_med", "teeth_follow_px_med"}
        c_cu = B.compare(_bang(ngung), _bang(goc))
    finally:
        B.WORSE_LOW = cu
    ok("đối chứng dương: phân loại CŨ (thiếu hai khoá) mù trước đúng cú trôi ấy",
       not c_cu["regressions"], f"phân loại cũ báo {len(c_cu['regressions'])} hồi quy")

    # ĐỐI CHỨNG NGƯỠNG ỒN: nhích 0,01 px (dưới NOISE["px"] = 0,02) KHÔNG được thành hồi quy.
    it = {"head_yaw": _hang(iris_follow_px_med=10.88, teeth_follow_px_med=7.55),
          "face_size": _hang()}
    ok("trôi 0,01 px (dưới ngưỡng ồn 0,02) KHÔNG phải hồi quy",
       not B.compare(_bang(it), _bang(goc))["regressions"], "")

    # ── 2. KHÁC THƯỚC ⇒ KHÔNG SO ĐƯỢC, 0 dòng hồi quy, mã thoát 2 ────────────────────────
    c = B.compare(_bang(goc), _bang(goc, metric_version=X.METRIC_VERSION - 1))
    ok("mốc khác phiên bản thước ⇒ metric_version_mismatch",
       c["status"] == "metric_version_mismatch", c["status"])
    ok("… và KHÔNG bịa ra dòng hồi quy nào", not c["regressions"],
       f"{len(c['regressions'])} dòng")
    ok("… và mã thoát là 2 (KHÔNG SO ĐƯỢC), không phải 1 (hồi quy)",
       B.exit_code(c) == 2, f"{B.exit_code(c)}")
    ok("… trạng thái ấy nằm trong rọ NOT_COMPARABLE",
       c["status"] in B.NOT_COMPARABLE, "")

    # MỐC KHÔNG ĐÓNG DẤU = phiên bản 1, KHÔNG phải «bằng phiên bản hiện tại». Đây đúng là
    # tình trạng của `baseline/baseline.json` chốt 02/08 đang nằm trong kho.
    moc_cu = _bang(goc)
    del moc_cu["metric_version"]
    ok("mốc KHÔNG đóng dấu được đọc là phiên bản 1",
       B.conditions(moc_cu)["metric_version"] == B.UNSTAMPED_METRIC_VERSION,
       f"{B.conditions(moc_cu)['metric_version']}")
    ok("… nên so với mã phiên bản 2 cũng là KHÔNG SO ĐƯỢC",
       B.compare(_bang(goc), moc_cu)["status"] == "metric_version_mismatch", "")

    # ── 3. KHÁC KHỔ / KHÁC GIÁ TRỊ SLIDER / KHÁC TẬP ẢNH ─────────────────────────────────
    for khoa, gia, cho in (("work_long_edge", X.WORK_LONG * 2, "condition_mismatch"),
                           ("slider_value", X.SLIDER_MAX / 2, "condition_mismatch"),
                           ("image_ids_sha1", "c" * 40, "fixture_mismatch")):
        c = B.compare(_bang(goc), _bang(goc, **{khoa: gia}))
        ok(f"mốc khác `{khoa}` ⇒ {cho}, 0 hồi quy",
           c["status"] == cho and not c["regressions"], f"{c['status']}")

    # ĐỐI CHỨNG: file CŨ không ghi dấu vân tay tập ảnh thì KHÔNG được chặn — chặn nó là biến
    # «thiếu thông tin» thành «khác tập», tức đóng luôn cửa cho mọi mốc hợp lệ đời trước.
    thieu = _bang(goc)
    del thieu["image_ids_sha1"]
    del thieu["image_ids_sha1_validation"]
    ok("mốc cũ KHÔNG ghi dấu vân tay tập ảnh ⇒ vẫn so được",
       B.compare(_bang(goc), thieu)["status"] == "ok", "")

    # ── 4. SLIDER ĐÃ NGHỈ HƯU ≠ SLIDER BIẾN MẤT ──────────────────────────────────────────
    # `eye_distance` tách thành `_l/_r` ngày 04/08; mốc 02/08 còn giữ nó và bị báo oan ở MỌI
    # lần so. Nhưng một slider CÒN SỐNG mà lượt này không đo thì vẫn phải đỏ.
    moc_rong = dict(goc)
    moc_rong["eye_distance"] = _hang()          # khoá đã gỡ khỏi `ReshapeParams`
    moc_rong["nose_width"] = _hang()            # khoá CÒN SỐNG
    c = B.compare(_bang(goc), _bang(moc_rong))
    ok("`eye_distance` (đã gỡ khỏi ReshapeParams) KHÔNG bị tính hồi quy",
       "eye_distance" not in {r["slider"] for r in c["regressions"]},
       f"nghỉ hưu: {[r['slider'] for r in c.get('retired_sliders', [])]}")
    ok("… nó phải hiện ra ở `retired_sliders`, không bị nuốt im",
       "eye_distance" in {r["slider"] for r in c.get("retired_sliders", [])}, "")
    ok("slider CÒN SỐNG mà lượt này không đo thì VẪN là hồi quy",
       "nose_width" in {r["slider"] for r in c["regressions"]},
       f"{[r['slider'] for r in c['regressions']]}")
    # Ứng viên đời cũ không mang `sliders_known` ⇒ giữ nguyên cách báo cũ (cả hai đều đỏ).
    cu_ko_biet = _bang(goc)
    del cu_ko_biet["sliders_known"]
    c2 = B.compare(cu_ko_biet, _bang(moc_rong))
    ok("ứng viên KHÔNG mang `sliders_known` ⇒ giữ nguyên cách báo cũ (cả hai đỏ)",
       {"eye_distance", "nose_width"} <= {r["slider"] for r in c2["regressions"]}, "")

    # ── 5. `accept` TỪ CHỐI ỨNG VIÊN KHÔNG ĐÓNG DẤU, và từ chối TRƯỚC khi đụng đĩa ───────
    # Nhận một ứng viên phiên bản 1 làm mốc hôm nay là trồng một cái mốc mà mọi lần so sau đó
    # đều bị từ chối. Dùng đường dẫn KHÔNG tồn tại để chắc chắn phép thử không ghi gì.
    import json
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        pkh = Path(d) / "candidate-khong-dau.json"
        c_doc = _bang(goc)
        del c_doc["metric_version"]
        pkh.write_text(json.dumps(c_doc, ensure_ascii=False))
        thanh, loi = B.accept(pkh, True, "thử")
        ok("`accept` TỪ CHỐI ứng viên không đóng dấu `metric_version`",
           not thanh and "metric_version" in loi, loi[:70])
        pco = Path(d) / "candidate-co-dau.json"
        pco.write_text(json.dumps(_bang(goc), ensure_ascii=False))
        # Không gọi `accept` thật ở đây: nó GHI vào `baseline/baseline.json` của kho. Chỉ chấm
        # rằng khoá cứng mới đứng ĐÚNG TRƯỚC mọi đường ghi — thiếu cờ duyệt vẫn phải chặn.
        thanh2, loi2 = B.accept(pco, False, "thử")
        ok("… và khoá cũ «thiếu cờ duyệt» vẫn chặn trước mọi đường ghi", not thanh2, loi2[:50])

    # ── 6. `exit_code` — lượt đo ĐẦU TIÊN của một kho mới không phải lỗi ─────────────────
    ok("no_baseline ⇒ mã 0 (không phải lỗi)",
       B.exit_code({"status": "no_baseline", "regressions": []}) == 0, "")
    ok("có hồi quy ⇒ mã 1",
       B.exit_code({"status": "ok", "regressions": [{"slider": "x"}]}) == 1, "")
    return ra


def test_corpus_baseline_dieu_kien():
    xau = [r for r in _chay() if not r[1]]
    assert not xau, "; ".join(f"{n}: {d}" for n, _, d in xau)


def main() -> int:
    rows = _chay()
    print("=" * 108)
    for ten, ok_, chi_tiet in rows:
        print(f"  [{'  ok  ' if ok_ else ' HỎNG '}] {ten:72s} {chi_tiet}")
    xau = [r for r in rows if not r[1]]
    print("=" * 108)
    print("ĐẠT" if not xau else f"HỎNG — {len(xau)}/{len(rows)} mục")
    return 0 if not xau else 1


if __name__ == "__main__":
    raise SystemExit(main())
