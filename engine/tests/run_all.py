#!/usr/bin/env python3
"""
CHẠY CẢ BỘ KIỂM MỘT LƯỢT — mỗi case pytest được phán bằng KẾT QUẢ NODE THẬT của pytest.

    engine/.venv/bin/python tests/run_all.py                 # tất cả test_*.py
    engine/.venv/bin/python tests/run_all.py --skip corpus   # bỏ file tên chứa 'corpus'
    engine/.venv/bin/python tests/run_all.py --only pmap,draft

Repo có HAI kiểu harness sống chung:
  · kiểu cũ — file tự chạy bằng `python <file>`: `main()` tự đăng ký/gọi phép thử (`kiem_*`, sổ `TESTS`,
    decorator `@test`); pytest thu được 0 case của chúng;
  · kiểu pytest — hàm/lớp `test_*`, thường kèm khối `__main__` gọi `pytest.main` hoặc một `main()` riêng.

HỢP ĐỒNG (19/09 chiều, sau review Codex — thay hợp đồng «dấu vết hàm + cửa pytest» buổi sáng cùng ngày).
Mỗi file có ĐÚNG MỘT chủ, và chủ được quyết bằng lượt thu gom của pytest — không đoán theo hình AST:
  1. pytest gom được ≥ 1 case ⇒ PYTEST là chủ. Chạy `python -m pytest tests/<file>` kèm plugin ở cuối
     file này; từng node gom được phải có kết quả. HỎNG khi: một node đỏ (call, setup hay teardown), một
     node gom được mà không có kết quả, lỗi thu gom, mã thoát ≠ 0, hoặc không case nào ĐẠT (bỏ qua hết —
     một file «xanh» mà không kiểm gì không được tồn tại). Khối `__main__` của file KHÔNG chạy thêm: bộ nặng
     kiểu `def test_main(): assert main() == 0` chạy đúng MỘT lần, qua pytest.
  2. pytest gom được 0 case ⇒ KIỂU CŨ là chủ. Chạy như `python tests/<file>` (qua `_chay_mot.py`); ĐẠT khi
     mã thoát 0 VÀ ít nhất một hàm của chính file đã chạy — file chỉ định nghĩa hàm rồi thoát là HỎNG.
  3. Lượt thu gom lỗi mà không quy được cho file nào (conftest hỏng, cờ sai, pytest không chạy) ⇒ DỪNG với
     mã thoát 2. Không phán được file nào thì không được in «ĐẠT».

VÌ SAO BỎ CÁCH BUỔI SÁNG. «Hàm đã được GỌI» ≠ «case pytest ĐẠT»: tên hàm bỏ mất tham số (`test_v[1]` chạy
không chứng minh `test_v[2]`), hai lớp có phương thức trùng tên bị nhập làm một, và «cửa pytest» suy từ
hình AST chỉ chứng minh hàm CON đã chạy, không chứng minh assert của chính cửa đúng; thêm nữa mã thoát của
lượt thu gom bị bỏ qua. Mỗi lỗ ấy có một đối chứng kín ở tầng D của `npm run check:pytest-gom`.

VÌ SAO «PYTEST LÀ CHỦ» KHÔNG BỎ SÓT PHÉP KIỂM CHỈ-MAIN. Đo 19/09 trên 62 file vừa có case pytest vừa có
`main()` riêng: mọi sổ đăng ký kiểu `globals()` đều lọc `test_*` (pytest gom đủ), và những gì chỉ `main()`
chạm tới là hai hàm in bảng/ghi ảnh (`print_table`, `_xuat_anh_cho_boss`) — không một assert. File MỚI muốn
giữ một phép kiểm chỉ chạy trong `main()` thì phải biến nó thành case pytest. Lối gọi thẳng
`python tests/<file>` của file pytest vẫn được canh TĨNH ở check:pytest-gom tầng C1/C2.

Chạy TUẦN TỰ (nhiều bài đo thời gian, chạy chồng là số đo nói dối), in bảng tổng, exit ≠ 0 nếu có file đỏ.
"""
from __future__ import annotations

import argparse
import collections
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

TESTS_DIR = Path(__file__).resolve().parent
ENGINE_DIR = TESTS_DIR.parent
PY = sys.executable
CHAY_MOT = TESTS_DIR / "_chay_mot.py"
# File JSON mà plugin (cuối file) ghi kết quả vào. Chỉ có khi run_all tự gọi pytest; ai nhập module này theo
# lối khác thì biến không có và các hook im lặng.
BIEN_KET_QUA = "SKY_RUN_ALL_KET_QUA"


def goi_pytest(dich: list[str], *, chi_gom: bool) -> tuple[dict | None, subprocess.CompletedProcess]:
    """`python -m pytest <dich>` với chính file này làm plugin → (kết quả plugin ghi, tiến trình)."""
    with tempfile.TemporaryDirectory(prefix="sky-run-all-") as tam:
        ra = Path(tam) / "ket-qua.json"
        env = dict(os.environ)
        env[BIEN_KET_QUA] = str(ra)
        # `-p run_all` cần nhập được module này. Thêm `tests/` vào PYTHONPATH không đổi ngữ nghĩa nhập của
        # test: chế độ prepend của pytest vốn đã đặt `tests/` (thư mục không có __init__.py) lên sys.path.
        env["PYTHONPATH"] = os.pathsep.join(x for x in (str(TESTS_DIR), env.get("PYTHONPATH", "")) if x)
        lenh = [PY, "-m", "pytest", *dich, "-q", "-rfE", "-p", "no:cacheprovider", "-p", "run_all"]
        if chi_gom:
            lenh.append("--collect-only")
        r = subprocess.run(lenh, cwd=ENGINE_DIR, env=env, capture_output=True, text=True)
        try:
            kq = json.loads(ra.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            kq = None
    return kq, r


def ten_file(nodeid: str) -> str:
    return Path(nodeid.split("::", 1)[0]).name


def ket_node(pha: dict | None) -> str:
    """Kết quả cuối của một node từ các pha setup/call/teardown pytest đã báo."""
    if not pha:
        return "không kết quả"
    if "failed" in pha.values():
        return "đỏ"
    if "skipped" in pha.values() or "xfail" in pha.values():
        return "bỏ qua"          # bỏ qua / xfail: không đỏ, nhưng cũng KHÔNG chứng minh gì
    if pha.get("call") == "passed":
        return "đạt"
    return "không kết quả"


def duoi(chu: str, n: int) -> list[str]:
    return chu.strip().splitlines()[-n:] if chu.strip() else []


def phan_pytest(p: Path, ids: list[str]) -> tuple[bool, str, list[str], collections.Counter]:
    """Chủ = pytest. Trả (đạt, mô tả ngắn, khối lý do đỏ, đếm kết quả)."""
    kq, r = goi_pytest([str(p.relative_to(ENGINE_DIR))], chi_gom=False)
    if kq is None:
        return False, f"pytest không trả kết quả (mã {r.returncode})", duoi(r.stdout + "\n" + r.stderr, 12), collections.Counter()
    tat_ca = list(dict.fromkeys(ids + kq["thu"]))      # node gom lúc đầu ∪ node lượt chạy tự gom
    ket = {i: ket_node(kq["ket"].get(i)) for i in tat_ca}
    dem = collections.Counter(ket.values())
    dat = (r.returncode == 0 and not kq["loi_thu"] and dem["đỏ"] == 0
           and dem["không kết quả"] == 0 and dem["đạt"] > 0)
    mo_ta = f"pytest {dem['đạt']}/{len(tat_ca)} đạt"
    for nhan in ("bỏ qua", "đỏ", "không kết quả"):
        if dem[nhan]:
            mo_ta += f" · {dem[nhan]} {nhan.upper() if nhan != 'bỏ qua' else nhan}"
    khoi: list[str] = []
    if not dat:
        if dem["đạt"] == 0 and dem["đỏ"] == 0 and dem["không kết quả"] == 0:
            khoi.append("không case nào ĐẠT — bỏ qua hết là chưa kiểm gì")
        khoi += [f"không kết quả: {i}" for i in tat_ca if ket[i] == "không kết quả"][:8]
        khoi += [f"lỗi thu gom: {k}" for k in kq["loi_thu"]]
        khoi += [d for d in r.stdout.splitlines() if d.startswith(("FAILED", "ERROR"))][:12]
        if r.returncode != 0 and not khoi:
            khoi += duoi(r.stdout + "\n" + r.stderr, 12)
        khoi.append(f"mã thoát pytest: {r.returncode}")
    return dat, mo_ta, khoi, dem


def phan_kieu_cu(p: Path) -> tuple[bool, str, list[str]]:
    """Chủ = kiểu cũ. Chạy đúng như `python tests/<file>`; phải thoát 0 và phải chạy ít nhất một hàm của file."""
    with tempfile.NamedTemporaryFile("r", suffix=".json", delete=False) as tmp:
        dau_vet = Path(tmp.name)
    # cwd = engine/ — nhiều test đọc ảnh demo qua đường tương đối với gốc engine; giữ một cwd cho cả bộ.
    r = subprocess.run([PY, str(CHAY_MOT), str(p), str(dau_vet)], cwd=ENGINE_DIR, capture_output=True, text=True)
    try:
        vet = json.loads(dau_vet.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        vet = {"goi": [], "ma": r.returncode}
    dau_vet.unlink(missing_ok=True)
    ham = [g for g in vet["goi"] if not g.startswith("<")]      # bỏ `<module>`, `<genexpr>`, `<lambda>`
    dat = r.returncode == 0 and bool(ham)
    khoi: list[str] = []
    if r.returncode != 0:
        # Stdout và stderr in RIÊNG: gộp rồi cắt đuôi thì dòng tiến độ (stderr) che mất bảng/lý do đỏ
        # (stdout) — đúng cái đã xảy ra với test_mask_robustness: 12 dòng «[ảnh] 30 case» và không một chữ
        # nào nói vì sao đỏ.
        loi = duoi(r.stderr, 6)
        khoi += duoi(r.stdout, 10) + (["[stderr]"] + loi if loi else [])
    elif not ham:
        khoi.append("mã thoát 0 nhưng không một hàm nào của file đã chạy — file chỉ định nghĩa rồi thoát")
    return dat, f"kiểu cũ · {len(ham)} hàm đã chạy", khoi


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="", help="chỉ chạy file tên chứa các mẩu này (phẩy)")
    ap.add_argument("--skip", default="", help="bỏ file tên chứa các mẩu này (phẩy)")
    ns = ap.parse_args()
    only = [x.strip() for x in ns.only.split(",") if x.strip()]
    skip = [x.strip() for x in ns.skip.split(",") if x.strip()]

    files = sorted(p for p in TESTS_DIR.glob("test_*.py"))
    if only:
        files = [p for p in files if any(k in p.name for k in only)]
    if skip:
        files = [p for p in files if not any(k in p.name for k in skip)]
    if not files:
        print("Không có file test nào khớp bộ lọc.")
        return 1

    print("thu gom pytest một lượt …", flush=True)
    kq, r = goi_pytest([str(p.relative_to(ENGINE_DIR)) for p in files], chi_gom=True)
    ten_chon = {p.name for p in files}
    # Mã thoát của lượt gom: 0 = gom được, 5 = không có case nào (toàn kiểu cũ), 2 = có file lỗi gom.
    # Mọi mã khác, hoặc 2 mà không quy được cho file đã chọn, là lượt gom HỎNG CẢ LƯỢT.
    loi_ngoai = sorted(k for k in (kq or {}).get("loi_thu", {}) if ten_file(k) not in ten_chon)
    if kq is None or r.returncode not in (0, 2, 5) or (r.returncode == 2 and not kq["loi_thu"]) or loi_ngoai:
        print(f"✗ THU GOM PYTEST HỎNG CẢ LƯỢT (mã {r.returncode}) — không phán được file nào, không in ĐẠT.")
        for d in loi_ngoai:
            print(f"   lỗi gom ngoài các file đã chọn: {d}")
        print("   " + "\n   ".join(duoi(r.stdout + "\n" + r.stderr, 15)))
        return 2
    gom: dict[str, list[str]] = collections.defaultdict(list)
    for i in kq["thu"]:
        gom[ten_file(i)].append(i)
    loi_gom = {ten_file(k): v for k, v in kq["loi_thu"].items()}

    rows: list[tuple[str, bool, float]] = []
    tong: collections.Counter = collections.Counter()
    for p in files:
        t0 = time.perf_counter()
        ids = gom.get(p.name, [])
        if p.name in loi_gom:
            dat, mo_ta, khoi = False, "LỖI THU GOM", [f"lỗi THU GOM pytest: {duoi(loi_gom[p.name], 1)[0] if loi_gom[p.name].strip() else '?'}"]
            tong["loi_gom"] += 1
        elif ids:
            dat, mo_ta, khoi, dem = phan_pytest(p, ids)
            tong.update({f"case {k}": v for k, v in dem.items()})
            tong["file pytest"] += 1
        else:
            dat, mo_ta, khoi = phan_kieu_cu(p)
            tong["file kiểu cũ"] += 1
        dt = time.perf_counter() - t0
        rows.append((p.name, dat, dt))
        print(f"  {'ĐẠT ' if dat else 'HỎNG'} {p.name:42s} {dt:7.1f}s  {mo_ta}", flush=True)
        if not dat and khoi:
            # In lý do đỏ ngay tại chỗ — người chạy không phải chạy lại để xem.
            print("       └─ " + "\n          ".join(khoi))

    bad = [n for n, ok, _ in rows if not ok]
    thoi = sum(dt for _, _, dt in rows)
    print("=" * 72)
    print(f"chủ pytest: {tong['file pytest']} file · case đạt {tong['case đạt']} · bỏ qua {tong['case bỏ qua']} · "
          f"ĐỎ {tong['case đỏ']} · không kết quả {tong['case không kết quả']}")
    print(f"chủ kiểu cũ: {tong['file kiểu cũ']} file chạy thẳng · lỗi thu gom: {tong['loi_gom']} file")
    print(f"{'ĐẠT HẾT' if not bad else 'CÓ FILE HỎNG: ' + ', '.join(bad)}"
          f" — {len(rows) - len(bad)}/{len(rows)} file · {thoi:.0f}s")
    return 0 if not bad else 1


# ── PLUGIN PYTEST — nạp bằng `-p run_all` từ `goi_pytest()` ở trên ───────────────────────────────────────
# Ở CHÍNH file này chứ không tách file thứ ba: trình chạy phải là đúng hai file (`run_all.py`, `_chay_mot.py`)
# vì bản tái hiện của review và tầng D của check:pytest-gom chép đúng hai file ấy vào thư mục kín. Thiếu
# plugin thì lượt gom không ghi JSON ⇒ run_all DỪNG mã 2 — đỏ, nhưng đỏ vì lý do sai, che mất đối chứng.
_KQ: dict = {"thu": [], "loi_thu": {}, "ket": {}, "ma": None}


def pytest_collectreport(report):
    if os.environ.get(BIEN_KET_QUA) and report.failed:
        _KQ["loi_thu"][report.nodeid or str(report.fspath)] = str(report.longrepr)[-1500:]


def pytest_collection_finish(session):
    if os.environ.get(BIEN_KET_QUA):
        _KQ["thu"] = [it.nodeid for it in session.items]


def pytest_runtest_logreport(report):
    if os.environ.get(BIEN_KET_QUA):
        pha = _KQ["ket"].setdefault(report.nodeid, {})
        pha[report.when] = "xfail" if report.skipped and hasattr(report, "wasxfail") else report.outcome


def pytest_sessionfinish(session, exitstatus):
    ra = os.environ.get(BIEN_KET_QUA)
    if ra:
        _KQ["ma"] = int(exitstatus)
        Path(ra).write_text(json.dumps(_KQ, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    raise SystemExit(main())
