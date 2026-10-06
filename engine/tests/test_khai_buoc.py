#!/usr/bin/env python3
"""
GATE «KHAI BƯỚC» — chỗ ② của khối «THÊM MỘT BƯỚC MỚI THÌ ĐỤNG ĐÂU — TÁM CHỖ» trong
`retouch/pipeline.py` (HM-RT-32).

MỐI NGUY. Mỗi bước của `apply()` bắn một lời `step("<tên>")`; `_moc_apply` dịch tên đó sang phần
trăm thanh tiến trình bằng cách tra `_BUOC_APPLY`. Tên KHÔNG có trong bảng thì `_moc_apply` giữ
nguyên frac cũ — không ngoại lệ, không log. Người dùng thấy thanh ĐỨNG IM suốt bước mới và kết
luận app treo. Khối chú thích ở đầu `pipeline.py` gọi đây là một trong hai chỗ «quên là im lặng»,
và cho tới 23/09 chỉ có chính khối chú thích đó canh nó.

CA ĐANG SỐNG KHI VIẾT GATE (đếm bằng AST, 24/09): `pipeline.py` gọi 25 tên `step()` khác nhau, bảng
có 24 — thiếu `vanep` (vá nếp sâu trước màu, công thức ≥ 4). Chú thích ② còn ghi «tuple 21 mốc»:
sổ viết tay đã trôi ba lần thêm bước mà không ai thấy. Đó là lý do file này đọc MÃ chứ không đọc sổ.

BỐN MỆNH ĐỀ, tất cả trên AST của `pipeline.py` (không import nặng, không render, ~0,1 s):
  1. mọi đối số của `step(...)` là CHUỖI CHỮ — tên động thì không máy nào đối chiếu được;
  2. tập tên `step()` == tập tên trong `_BUOC_APPLY`, CẢ HAI CHIỀU: thiếu = thanh đứng im ở bước
     mới; thừa = tên chết (bước đã đổi tên — cái tên mới chắc chắn đang thiếu ở chiều kia);
     không tên nào lặp trong bảng (`index()` chỉ thấy lần đầu);
  3. `step` không được trao cho hàm NGOÀI `pipeline.py` — tên bắn ở module khác thì mệnh đề 2 mù;
  4. bảng đọc bằng AST CHÍNH LÀ `pipeline._BUOC_APPLY` lúc chạy — phép đọc không đọc nhầm vật.

ĐỐI CHỨNG DƯƠNG CHẠY MỖI LƯỢT (không phải một lần rồi ghi vào chú thích): cùng hàm đối chiếu, chạy
trên BẢN SAO nguồn đã tiêm lỗi — chèn một tên giả · xoá một tên khỏi bảng · một lời `step(bien)` ·
trao `step` cho module khác — mỗi ca phải bị bắt đúng tên/dòng. Hàm đối chiếu mù thì bốn ca này đỏ.

Chỗ ⑤ (phía của điểm cắt PortraitCache) do `test_cache_key_fields.py` canh; ③④ do
`test_doan_khai.py`; ⑦ do `test_registry.py`; ⑧ do `test_param_wiring.py`; đường GPU của đoạn màu
do `test_gpu_khai.py`. Cả sáu đi chung một cổng: `npm run check:retouch:khai-buoc`.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_khai_buoc.py -q
"""
from __future__ import annotations

import ast
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

PIPELINE = ROOT / "retouch" / "pipeline.py"
TEN_BANG = "_BUOC_APPLY"
TEN_MOC = "step"


def _nguon() -> str:
    return PIPELINE.read_text(encoding="utf-8")


def _gan_bang(cay: ast.Module) -> ast.Assign:
    """Câu gán `_BUOC_APPLY = (...)` ở CẤP MODULE — đúng một câu."""
    gan = [n for n in cay.body if isinstance(n, ast.Assign)
           and any(isinstance(d, ast.Name) and d.id == TEN_BANG for d in n.targets)]
    assert len(gan) == 1, f"phải có đúng một câu gán `{TEN_BANG}` cấp module, thấy {len(gan)}"
    return gan[0]


def doi_chieu(nguon: str) -> dict:
    """
    Đối chiếu tên `step()` với bảng mốc trên MỘT chuỗi nguồn — hàm thuần, để đối chứng dương chạy
    được trên bản sao đã tiêm lỗi. Trả dict các danh sách lỗi (rỗng hết = khớp) + hai tập đã đọc.
    """
    cay = ast.parse(nguon)
    bang = tuple(ast.literal_eval(_gan_bang(cay).value))
    ham_noi = {n.name for n in ast.walk(cay) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))}

    ten: dict[str, list[int]] = {}
    dong_dong: list[int] = []          # step(<không phải chuỗi chữ>)
    ro_ra: list[str] = []              # step bị trao cho hàm ngoài file
    for n in ast.walk(cay):
        if not isinstance(n, ast.Call):
            continue
        if isinstance(n.func, ast.Name) and n.func.id == TEN_MOC:
            a = n.args[0] if len(n.args) == 1 and not n.keywords else None
            if isinstance(a, ast.Constant) and isinstance(a.value, str):
                ten.setdefault(a.value, []).append(n.lineno)
            else:
                dong_dong.append(n.lineno)
            continue
        doi = list(n.args) + [k.value for k in n.keywords]
        if any(isinstance(d, ast.Name) and d.id == TEN_MOC for d in doi):
            # Trao `step` đi: chỉ hợp lệ khi người nhận là hàm của CHÍNH file này (tên gọi trần).
            if not (isinstance(n.func, ast.Name) and n.func.id in ham_noi):
                ro_ra.append(f"{ast.unparse(n.func)} @ dòng {n.lineno}")

    tap = set(ten)
    lap = sorted({x for x in bang if bang.count(x) > 1})
    return {
        "thieu": sorted(tap - set(bang)),       # bắn mà bảng không có ⇒ thanh đứng im
        "thua": sorted(set(bang) - tap),        # bảng có mà không ai bắn ⇒ tên chết
        "lap": lap,
        "dong_dong": dong_dong,
        "ro_ra": ro_ra,
        "ten": ten,
        "bang": bang,
    }


def _loi(kq: dict) -> dict:
    return {k: kq[k] for k in ("thieu", "thua", "lap", "dong_dong", "ro_ra") if kq[k]}


# =================================================================================================
# CÂY THẬT
# =================================================================================================

def test_moi_ten_step_co_moc_tien_trinh():
    """Mệnh đề 1–3 trên `pipeline.py` thật. Đỏ ở cây 23/09: thieu=['vanep']."""
    kq = doi_chieu(_nguon())
    loi = _loi(kq)
    goi_y = []
    for t in kq["thieu"]:
        goi_y.append(f"«{t}» (dòng {kq['ten'][t]}) chưa có trong `{TEN_BANG}` — thêm vào đúng thứ tự "
                     "bước chạy, không thì thanh tiến trình đứng im suốt bước này")
    for t in kq["thua"]:
        goi_y.append(f"«{t}» có trong `{TEN_BANG}` mà không lời `step()` nào bắn — tên chết")
    assert not loi, "\n".join(goi_y) or repr(loi)
    # Chống mù: nếu biến `step` đổi tên thì tập tên rỗng và chiều «thừa» đã đỏ ở trên; dòng này
    # nói thẳng điều đó thay vì để người đọc suy ra.
    assert len(kq["ten"]) >= 10, f"chỉ thấy {len(kq['ten'])} tên `step()` — biến mốc đã đổi tên?"


def test_bang_doc_bang_ast_la_bang_luc_chay():
    """Mệnh đề 4: phép đọc AST trỏ đúng vật mà `_moc_apply` tra lúc chạy."""
    from retouch import pipeline
    assert doi_chieu(_nguon())["bang"] == pipeline._BUOC_APPLY


def test_moc_apply_nhich_o_moi_ten_trong_bang():
    """
    Hành vi, không chỉ bảng: bắn lần lượt từng tên của bảng qua `_moc_apply` — frac phải TĂNG
    NGHIÊM ở mỗi tên (tên thứ nhất là mốc sàn 0,45). Một tên có trong bảng mà frac không nhích thì
    bảng không còn nối vào thanh tiến trình, và mệnh đề 2 xanh suông.
    """
    from retouch import pipeline
    so: list[float] = []
    buoc = pipeline._moc_apply(lambda frac, _gd: so.append(frac))
    for ten in pipeline._BUOC_APPLY:
        buoc(ten)
    assert so[0] == pytest.approx(0.45)
    assert all(b > a for a, b in zip(so, so[1:])), so
    assert so[-1] == pytest.approx(0.85)
    # Tên lạ: KHÔNG ném (hợp đồng «tiến trình không bao giờ giết export»), giữ nguyên frac.
    buoc("ten-la-khong-co-trong-bang")
    assert so[-1] == so[-2]


# =================================================================================================
# ĐỐI CHỨNG DƯƠNG — cùng hàm đối chiếu, bản sao nguồn đã tiêm lỗi
# =================================================================================================

def _chen_cuoi(nguon: str, doan: str) -> str:
    return nguon.rstrip("\n") + "\n\n\n" + doan.strip("\n") + "\n"


def _moi(ban_sao: str, khoa: str) -> list:
    """Lỗi MỚI do phép tiêm gây ra — trừ đi lỗi sẵn có của cây thật, để đối chứng không phụ
    thuộc cây đang xanh hay đỏ (chính nó phải chạy được cả trên cây 23/09 còn thiếu `vanep`)."""
    goc = doi_chieu(_nguon())[khoa]
    return [x for x in doi_chieu(ban_sao)[khoa] if x not in goc]


def test_doi_chung_chen_ten_gia_phai_do():
    ban_sao = _chen_cuoi(_nguon(), '''
def _buoc_gia_hm_rt_32(step):
    step("ten_gia_hm_rt_32")
''')
    assert _moi(ban_sao, "thieu") == ["ten_gia_hm_rt_32"], _loi(doi_chieu(ban_sao))


def test_doi_chung_xoa_mot_ten_khoi_bang_phai_do():
    """Xoá «lighting» CHỈ trong câu gán bảng (tên này còn xuất hiện ở chỗ khác trong file)."""
    nguon = _nguon()
    gan = _gan_bang(ast.parse(nguon))
    dong = nguon.splitlines(keepends=True)
    dau, cuoi = gan.lineno - 1, gan.end_lineno
    khoi = "".join(dong[dau:cuoi])
    khoi_moi = khoi.replace('"lighting", ', "", 1)
    assert khoi_moi != khoi, "đối chứng không chạm được bảng — sửa đối chứng, đừng bỏ"
    ban_sao = "".join(dong[:dau]) + khoi_moi + "".join(dong[cuoi:])
    assert _moi(ban_sao, "thieu") == ["lighting"], _loi(doi_chieu(ban_sao))


def test_doi_chung_ten_dong_phai_do():
    ban_sao = _chen_cuoi(_nguon(), '''
def _buoc_dong_hm_rt_32(step, ten):
    step(ten)
''')
    moi = _moi(ban_sao, "dong_dong")
    assert len(moi) == 1 and moi[0] > len(_nguon().splitlines()), _loi(doi_chieu(ban_sao))


def test_doi_chung_trao_step_ra_module_khac_phai_do():
    ban_sao = _chen_cuoi(_nguon(), '''
def _trao_hm_rt_32(step):
    wrinkle.reduce(None, progress=step)
''')
    moi = _moi(ban_sao, "ro_ra")
    assert len(moi) == 1 and moi[0].startswith("wrinkle.reduce"), _loi(doi_chieu(ban_sao))


def test_doi_chung_ten_lap_trong_bang_phai_do():
    nguon = _nguon()
    ban_sao = nguon.replace(f'{TEN_BANG} = ("anchor",', f'{TEN_BANG} = ("anchor", "anchor",', 1)
    assert ban_sao != nguon, "đối chứng không chạm được bảng — sửa đối chứng, đừng bỏ"
    assert _moi(ban_sao, "lap") == ["anchor"], _loi(doi_chieu(ban_sao))


# ── CHẠY THẲNG: `python tests/test_khai_buoc.py` — uỷ cho pytest, không chép một runner thứ hai ──
if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
