#!/usr/bin/env python3
"""
SEGMENT DECLARATION NET — the KEY layer, machine-generated, no rendering (unify phase 4).

The hazard guarded here is a bug class that struck six times in seven days (the cache-key rules
are §K1 of `docs/BAY-RETOUCH.md`): a key holding a reference to the caller's tree · the
stray-hair prior missing from the key · the hair mask missing from the Q-layer memo · the LaMa
flag missing from `_lop_key` · the GPU label missing from the colour-segment key · ridge with no
content component. Common cause: a NEW input nobody remembered to put in the key, and the
failure is silent.

Since phase 4 every frame cache takes its key from ONE declaration (`pipeline.DoanSpec`), so this
net walks the SEGMENT REGISTRY (`pipeline._DOAN`) instead of hand-copied segment names: declaring
a new segment gives it all the checks below without writing a new test.

FOUR PROPOSITIONS:
  1. the names production code still reads (`_TAIL_LOCAL_GROUPS`) ARE the declaration, not a
     copy — two parallel tables are a place to drift;
  2. a WRONG declaration FAILS AT DECLARATION TIME on the developer's machine, never as a false
     HIT on the user's machine;
  3. for EVERY field of `RetouchParams` × EVERY segment: the key changes ⟺ the declaration says
     the segment reads it — and the corollary "an UNDECLARED group enters the key whole" is
     asserted separately, because that is what "a new slider gets a key automatically" means;
  4. EXTERNAL ARRAYS (stray-hair prior, subject matte) enter the key as TOKENS exactly per
     `mang_ngoai` — a declared array whose token does not change the key means the declaration
     lies (the ridge bug).

The RENDER layer (proving "leaving a field out of the key is harmless" + deliberate bug
injection) is `tests/test_cache_key_fields.py`. This file does not render, so it runs in ~0.1 s.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_doan_khai.py -q
"""
from __future__ import annotations

import dataclasses
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import pipeline  # noqa: E402
from retouch.localmask import MaskStroke  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402


# =================================================================================================
# Walker ĐỘC LẬP — cố ý không dùng lại `doan_key_audit`: hai bản cài của cùng phép đếm là thứ
# duy nhất bắt được lỗi nằm TRONG chính phép đếm.
# =================================================================================================


def _la_vo_huong() -> "list[tuple[str, str]]":
    """Mọi trường LÁ vô hướng của cây params: [(đường_dẫn, nhóm_gốc)]."""
    base = RetouchParams()
    ra: "list[tuple[str, str]]" = []

    def walk(obj, prefix: str, top: "str | None") -> None:
        for f in dataclasses.fields(obj):
            v = getattr(obj, f.name)
            path = f"{prefix}{f.name}"
            group = top if top is not None else f.name
            if dataclasses.is_dataclass(v):
                walk(v, path + ".", group)
            elif isinstance(v, (bool, int, float, str)):
                ra.append((path, group))

    walk(base, "", None)
    return ra


def _nhich(v):
    if isinstance(v, bool):
        return not v
    if isinstance(v, (int, float)):
        return type(v)(v + 1)
    return v + "x"


def _dat(params: RetouchParams, path: str, value) -> None:
    obj = params
    *duong, cuoi = path.split(".")
    for p in duong:
        obj = getattr(obj, p)
    setattr(obj, cuoi, value)


def _doc(params: RetouchParams, path: str):
    obj = params
    for p in path.split("."):
        obj = getattr(obj, p)
    return obj


def _ky_vong(spec: "pipeline.DoanSpec", path: str, group: str) -> bool:
    """Trường này CÓ vào khoá của đoạn không — đọc từ phân loại THẬT (`_DOAN_KEEP`, chính bảng
    mà `khoa_doan` dùng), không chép tay."""
    keep = pipeline._DOAN_KEEP[spec.ten].get(group)
    if keep is None:
        return True                          # nhóm không khai ⇒ vào khoá trọn vẹn
    if keep == ():
        return False                         # đoạn không đọc gì của nhóm này
    parts = path.split(".")
    return len(parts) > 1 and parts[1] in keep


_VO_HUONG = _la_vo_huong()


# =================================================================================================
# MỆNH ĐỀ 1 — bí danh còn lại LÀ bản khai
# =================================================================================================


def test_so_doan_va_bi_danh_mot_nguon_su_that():
    """Tập đoạn là QUYẾT ĐỊNH kiến trúc — ai thêm đoạn phải tự tay sửa dòng này, và lúc sửa là
    lúc buộc phải nghĩ xem đoạn mới đọc những gì."""
    assert set(pipeline._DOAN) == {"duoi", "chan-dung"}
    assert set(pipeline._DOAN_KEEP) == set(pipeline._DOAN)
    # Bí danh phải là CHÍNH object của bản khai, không phải bản sao — bản sao là bảng thứ hai,
    # và bảng thứ hai là chỗ để lệch (vân tay và bảng-đọc của đoạn chân dung từng lệch nhau khi
    # còn là hai hằng riêng, trước khi gộp vào `DoanSpec`).
    assert pipeline._TAIL_LOCAL_GROUPS is pipeline.DOAN_PORTRAIT.net_duoi
    # `local` chỉ được CHIẾU ở đoạn chân dung. Đoạn đuôi phải giữ TRỌN: nét cọ nhóm đuôi đổi
    # nội dung ảnh trước bước hình học (sharpen node 29 < geometry 33) ⇒ chiếu là HIT oan.
    assert pipeline.DOAN_GEOM.net_duoi == ()
    assert pipeline.DOAN_PORTRAIT.net_duoi == ("sharpen", "noise.grain")


def test_audit_ba_menh_de_ci_cho_moi_doan():
    """`doan_key_audit()` là thứ CI đọc. Ba mệnh đề, cho TỪNG đoạn trong sổ."""
    audit = pipeline.doan_key_audit()
    assert set(audit) == set(pipeline._DOAN)
    for ten, v in audit.items():
        assert v["schema_drift"] == [], f"đoạn {ten!r}: nhóm đổi lược đồ chưa phân loại lại: " \
                                        f"{v['schema_drift']}"
        assert v["n_in_key"] + v["n_keyless"] == len(_VO_HUONG), \
            f"đoạn {ten!r} đếm hụt trường: {v['n_in_key']}+{v['n_keyless']} ≠ {len(_VO_HUONG)}"
    # Tập nhóm nằm-ngoài-khoá của mỗi đoạn là QUYẾT ĐỊNH kiến trúc, ghim tay ở đây.
    # `bw` (HM-RT-05): bước hoàn thiện muộn `_hoan_thien_muon` — sau phông, trước làm nét.
    assert set(audit["chan-dung"]["groups_keyless"]) == {
        "background", "bw", "crop", "liquify", "master_amount", "noise", "reshape", "sharpen",
        "vignette"}
    assert set(audit["duoi"]["groups_keyless"]) == {"crop", "vignette"}
    assert audit["chan-dung"]["local_tail_split"] is True
    assert audit["duoi"]["local_tail_split"] is None      # đoạn này không chiếu `local`


# =================================================================================================
# MỆNH ĐỀ 2 — bản khai SAI thì nổ NGAY lúc khai
# =================================================================================================


@pytest.mark.parametrize("doc,cho", [
    ({"khong_co_nhom_nay": ()}, "khai nhóm không có"),
    ({"reshape": ("khong_co_truong_nay",)}, "khai trường không tồn tại"),
    ({"master_amount": ("gi_do",)}, "là vô hướng"),
])
def test_khai_sai_thi_no_ngay_luc_khai(doc, cho):
    """Sai chính tả trong bản khai phải NỔ trên máy người sửa. Nuốt nó đi là biến một lỗi gõ
    phím thành một HIT giả im lặng ở máy người dùng — đúng cách hỏng mà pha này đóng nắp."""
    spec = pipeline.DoanSpec(ten="thu-nghiem", doc=doc, van_tay={})
    with pytest.raises(RuntimeError, match=cho):
        pipeline._duyet_khai(spec)


def test_van_tay_troi_thi_nhom_ve_khoa_tron():
    """Chiều NGUY HIỂM: thêm một trường vào nhóm ĐÃ KHAI là thêm vào phần KHÔNG vào khoá. Vân
    tay lược đồ bắt đúng ca đó — nhóm bị GẠT khỏi bảng ⇒ về khoá TRỌN VẸN + `_LOG.error`.
    Chậm-và-ồn, không nhanh-và-sai. Đây là cơ chế làm câu «thêm trường mới là khoá tự có»
    đúng ở CẢ HAI chiều."""
    that = pipeline.DOAN_PORTRAIT
    troi = dataclasses.replace(that, ten="chan-dung-van-tay-troi",
                               van_tay={**that.van_tay, "reshape": "0000deadbeef"})
    keep = pipeline._duyet_khai(troi)
    assert "reshape" not in keep, "vân tay lệch mà nhóm vẫn nằm trong bảng phân loại"
    # ...và khoá dựng bằng bảng đó phải ĐỔI khi nhích một trường reshape BẤT KỲ (kể cả trường
    # mà bản khai thật nói prefix không đọc), vì cả nhóm đã vào khoá trọn vẹn.
    pipeline._DOAN[troi.ten] = troi
    pipeline._DOAN_KEEP[troi.ten] = keep
    try:
        base = RetouchParams()
        k0 = pipeline.khoa_doan(troi, base)
        base.reshape.jaw_l = 30.0            # trường prefix KHÔNG đọc trong bản khai thật
        assert pipeline.khoa_doan(troi, base) != k0
        # Bản khai THẬT thì ngược lại: cùng trường ấy nằm ngoài khoá chân dung.
        assert pipeline.khoa_doan(that, base) == pipeline.khoa_doan(that, RetouchParams())
        # Và audit phải KHAI RA chỗ trôi cho CI đọc, không im lặng.
        assert "reshape" in pipeline.doan_key_audit()[troi.ten]["schema_drift"]
    finally:
        pipeline._DOAN.pop(troi.ten, None)
        pipeline._DOAN_KEEP.pop(troi.ten, None)


def test_van_tay_maskstroke_con_khop():
    """Vân tay `MaskStroke` ghim phép chiếu R2. Lệch ⇒ phép chiếu tự tắt (`local` về khoá trọn)
    và `schema_drift` của đoạn CHIẾU phải kêu — đoạn không chiếu thì không liên can."""
    assert pipeline._MASKSTROKE_SCHEMA_SEEN == pipeline._schema_digest(MaskStroke)
    assert pipeline._LOCAL_TAIL_SPLIT_OK


# =================================================================================================
# MỆNH ĐỀ 3 — lưới TỪNG-TRƯỜNG × TỪNG-ĐOẠN
# =================================================================================================


def test_luoi_tung_truong_tung_doan():
    """~295 trường vô hướng × mỗi đoạn, không render. Gom hết lệch rồi mới fail — một lần đỏ
    phải đọc được TOÀN BỘ danh sách trường phân loại sai, không phải chạy lại 295 lần."""
    base = RetouchParams()
    goc = {ten: pipeline.khoa_doan(spec, base) for ten, spec in pipeline._DOAN.items()}
    lech: "list[str]" = []
    for path, group in _VO_HUONG:
        cu = _doc(base, path)
        _dat(base, path, _nhich(cu))
        for ten, spec in pipeline._DOAN.items():
            doi = pipeline.khoa_doan(spec, base) != goc[ten]
            ky_vong = _ky_vong(spec, path, group)
            if doi != ky_vong:
                lech.append(f"[{ten}] {path}: khoá {'ĐỔI' if doi else 'ĐỨNG IM'} nhưng bản khai "
                            f"nói {'vào khoá' if ky_vong else 'ngoài khoá'}")
        _dat(base, path, cu)
    # Nhích xong phải trả về ĐÚNG trạng thái gốc — walker bẩn là mọi trường sau nó đo sai.
    for ten, spec in pipeline._DOAN.items():
        assert pipeline.khoa_doan(spec, base) == goc[ten]
    assert lech == [], "trường phân loại lệch khoá:\n  " + "\n  ".join(lech)


def test_nhom_khong_khai_thi_vao_khoa_tron_ven():
    """CÂU «THÊM THANH MỚI LÀ KHOÁ TỰ CÓ», nói bằng phép kiểm: mọi trường thuộc nhóm KHÔNG có
    tên trong `doc` phải làm khoá ĐỔI. Ai thêm một thanh vào `blemish`/`skin`/`wrinkle`/... mà
    không đụng file khoá thì vẫn đúng ảnh — cùng lắm mất phần tăng tốc."""
    base = RetouchParams()
    for ten, spec in pipeline._DOAN.items():
        k0 = pipeline.khoa_doan(spec, base)
        ngoai_ban_khai = [(p, g) for p, g in _VO_HUONG if g not in spec.doc]
        assert ngoai_ban_khai, f"đoạn {ten!r} khai HẾT mọi nhóm — lưới này thành rỗng nghĩa"
        cam = []
        for path, _ in ngoai_ban_khai:
            cu = _doc(base, path)
            _dat(base, path, _nhich(cu))
            if pipeline.khoa_doan(spec, base) == k0:
                cam.append(path)
            _dat(base, path, cu)
        assert cam == [], f"đoạn {ten!r}: trường KHÔNG khai mà khoá đứng im (HIT oan): {cam}"


# =================================================================================================
# MỆNH ĐỀ 4 — MẢNG NGOÀI vào khoá bằng TOKEN đúng theo bản khai
# =================================================================================================


def test_token_mang_ngoai_dung_ban_khai():
    """Khai đọc mảng nào thì nhích token mảng đó PHẢI đổi khoá; không khai thì PHẢI đứng im.

    The first direction is the ridge lesson (a key without a content component is wrong on
    every hit). The second is why `mang_ngoai` is declared PER segment: the subject matte flows
    into node 29, i.e. AFTER the portrait cut point — putting it in the portrait key would
    rebuild the whole skin chain after every `/matte`, paying for something that segment never
    reads."""
    base = RetouchParams()
    moi_token = [f.name for f in dataclasses.fields(pipeline.TokenNgoai)]
    assert set(moi_token) == {"stray", "matte"}
    audit = pipeline.doan_key_audit()
    for ten, spec in pipeline._DOAN.items():
        k0 = pipeline.khoa_doan(spec, base)
        assert pipeline.khoa_doan(spec, base, pipeline.TokenNgoai()) == k0, \
            "token rỗng phải cho ĐÚNG khoá của đường không truyền token (xuất file, test cũ)"
        for name in moi_token:
            khac = pipeline.khoa_doan(spec, base, pipeline.TokenNgoai(**{name: "X"}))
            if name in spec.mang_ngoai:
                assert khac != k0, \
                    f"đoạn {ten!r} KHAI đọc {name!r} nhưng token đổi mà khoá đứng im — HIT oan"
            else:
                assert khac == k0, \
                    f"đoạn {ten!r} KHÔNG khai {name!r} nhưng token đổi làm trượt khoá — MISS oan"
        assert audit[ten]["token_doi_khoa"] == sorted(spec.mang_ngoai)
    # Phân bổ theo chỗ cắt: node 11 (stray) đứng trước CẢ HAI điểm cắt; node 29 (matte) chỉ
    # trước điểm cắt đuôi.
    assert pipeline.DOAN_PORTRAIT.mang_ngoai == ("stray",)
    assert pipeline.DOAN_GEOM.mang_ngoai == ("stray", "matte")


def test_matte_token_phan_biet_lanh_voi_am(monkeypatch):
    """`_matte_token` thay hai lời gọi `clear()` tay của trước pha 4, nên nó gánh nguyên hợp
    đồng của lỗi 01/08: «chưa có mặt nạ» và «đã có mặt nạ» KHÔNG được dùng chung khoá, kể cả
    khi bảng tag rỗng. Có tag thì token phải theo NỘI DUNG tag (bài học ridge), không chỉ
    theo có/không."""
    p = "/khong-co-that/anh.jpg"
    monkeypatch.setattr(pipeline, "_SUBJECT", {}, raising=False)
    monkeypatch.setattr(pipeline, "_SUBJECT_TAG", {}, raising=False)
    assert pipeline._matte_token(p) is None

    monkeypatch.setitem(pipeline._SUBJECT, p, object())
    lanh_am = pipeline._matte_token(p)
    assert lanh_am is not None, "có mặt nạ mà token None — khung phông-cũ và phông-mới chung khoá"

    monkeypatch.setitem(pipeline._SUBJECT_TAG, p, "subject:(64, 64):aa")
    a = pipeline._matte_token(p)
    monkeypatch.setitem(pipeline._SUBJECT_TAG, p, "subject:(64, 64):bb")
    b = pipeline._matte_token(p)
    assert a != b, "mặt nạ đổi NỘI DUNG mà token đứng im — đúng bệnh cec13cb"


def test_ten_thanh_phan_khop_voi_khoa():
    """`ten_thanh_phan` là thứ `_thu_roi_duoi` hỏi để lấy chỉ số `local` thay vì đếm tay. Lệch
    một ô là phép so khoá ở đó đọc nhầm trường ⇒ HIT oan, nên nó phải khớp TỪNG Ô với khoá."""
    base = RetouchParams()
    for spec in pipeline._DOAN.values():
        ten = pipeline.ten_thanh_phan(spec)
        assert ten[0] == "@token"
        assert len(ten) == len(pipeline.khoa_doan(spec, base))
        assert "local" in ten
        assert "crop" not in ten and "vignette" not in ten


# ── CHẠY THẲNG BẰNG `python tests/test_doan_khai.py` ──────────────────────────────────────────────
# VÌ SAO PHẢI CÓ KHỐI NÀY: `tests/run_all.py` gom cả bộ bằng cách chạy `python <file>` và chỉ tin
# vào exit code. File này viết theo lối pytest (fixture + parametrize, không có hàm `main()`), nên
# chạy thẳng thì Python chỉ ĐỊNH NGHĨA 10 hàm test rồi thoát 0: không một assert nào chạy, và
# run_all báo XANH kể cả khi một đoạn quên khai trường, tức đệm trả ảnh cũ cho tham số mới.
# Một phép thử không thể trượt còn tệ hơn không có phép thử — nó nói dối. Lưới canh
# `retouch/pipeline.py` (bản khai đoạn — một nguồn sự thật).
# Uỷ nhiệm cho `pytest.main` thay vì chép tay một runner: chép tay là phải tự diễn giải fixture và
# parametrize, tức nuôi một bộ chạy thứ hai lệch dần khỏi bộ thật.
if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
