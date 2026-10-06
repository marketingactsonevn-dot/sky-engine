# -*- coding: utf-8 -*-
"""
PHIÊN BẢN NGỮ NGHĨA XỬ LÝ LÀ DỮ LIỆU CỦA CÔNG THỨC (CORE-01b, 19/09).

Tới 18/09 thứ tự «vá cụm mụn lớn trước màu» nằm sau biến môi trường `RETOUCH_VA_MUN_TRUOC_MAU` — một
hằng của TIẾN TRÌNH. Lật nó là mọi công thức ĐÃ LƯU xuất lại ra pixel khác lần trước; không lật thì
không công thức MỚI nào được lãi ~1 s mỗi cú chốt màu. Nay câu trả lời nằm trong công thức:
`RetouchParams.pipeline_version` (1 = thứ tự 1.9, 2 = CORE-01b). File này canh năm lời hứa:

  ① THIẾU TRƯỜNG ⇒ BẢN CŨ, ở mọi cửa nạp (`RetouchParams()`, `from_dict`), và rác ⇒ bản cũ.
  ② HAI ĐẦU CÙNG CON SỐ — hằng của `params.py` bằng hằng của `app/src/lib/types.ts`.
  ③ PHIÊN BẢN VÀO KHOÁ của MỌI đoạn đệm đã khai (`_DOAN`) — hai công thức chỉ khác phiên bản không
     bao giờ trúng ô của nhau. Đây là chỗ §C-57 cũ («công tắc không vào khoá») đảo chiều.
  ④ HAI BẢN LÀ HAI ĐƯỜNG THẬT: bản 1 không chạy trạm vá trước màu và giữ khoảng cách preview↔xuất của
     1.9; bản 2 chạy trạm và preview = xuất TỪNG BIT. Kèm đối chứng dương: hai bản cho hai tấm khác
     nhau (nếu trùng thì các phép kia xanh vô nghĩa). Bản 1 trùng bit cây 1.9 thật do
     `test_cong_tac_va_mun.py` ⑤ canh.
  ⑤ MỘT PHIÊN KHÔNG TRỘN HAI THỨ TỰ — dựng bản 1 rồi bản 2 trên CÙNG `Session` (ô đệm đã đầy của bản
     1) phải ra đúng tấm của bản 2 dựng trên phiên sạch.

Ảnh kiểm: `demo_train_19` @1024 — có cụm mụn «large» thật (dò ảnh tổng hợp không chạm nhánh LaMa,
và một test không chạm nhánh mình canh là một test luôn xanh). Công thức mang bước màu MẠNH: không có
nó hai thứ tự trùng nhau và cả file canh gió.
"""
from __future__ import annotations

import dataclasses
import inspect
import re
import sys
import unittest.mock as _m
from pathlib import Path

import numpy as np
import pytest

_ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(_ENGINE))

from retouch import blemish, masks, pipeline, wrinkle  # noqa: E402
from retouch.params import (  # noqa: E402
    PIPELINE_VERSION_CURRENT, PIPELINE_VERSION_HEADPOSE_CANONICAL, PIPELINE_VERSION_FACE_SIZE_LOCAL, PIPELINE_VERSION_LEGACY, PIPELINE_VERSION_NEP_TRUOC_MAU,
    PIPELINE_VERSION_PHUC_HOI_TRUOC_MAU, PIPELINE_VERSION_VA_MUN_TRUOC_MAU, PIPELINE_VERSION_MAT_LON_RAW_SAU,
    PIPELINE_VERSION_BAN_8,
    PIPELINE_VERSIONS, RetouchParams,
    pipeline_version_of,
)

_KHO = _ENGINE.parent
_TYPES_TS = _KHO / "app" / "src" / "lib" / "types.ts"
_ANH = _KHO / "Demo/Ảnh Raw demo/demo_train_19.JPG"      # tàn nhang + mụn: cụm lớn thật
_KHO_XEM = 1024

#: Công thức kiểm — CÙNG bộ số với `test_cong_tac_va_mun.py`/`test_va_mun_truoc_mau.py` (preset nữ +
#: màu mạnh + mụn 62 + da 45), viết dưới dạng JSON như app gửi lên dây.
_CT = {
    "subject": "female",
    "color": {"exposure": 0.35, "temperature": 12.0, "contrast": 14.0},
    "blemish": {"blemish_amount": 62.0, "reduce_shine": 30, "dark_circles": 35, "eye_bags": 25},
    "wrinkle": {"forehead": 20, "eye_wrinkles": 25, "smile_line_l": 25, "smile_line_r": 25},
    "skin": {"freq_sep": 45, "even": 40, "sculpt": 25, "skin_softening": 20,
             "textured_smoothing": 45.0},
    "tone": {"unify_face": 40, "radiance": 15},
}


def _ct(**them) -> RetouchParams:
    return RetouchParams.from_dict({**_CT, **them})


# ── ① THIẾU TRƯỜNG ⇒ BẢN CŨ ──────────────────────────────────────────────────────────────────────

def test_thieu_truong_la_ban_cu_o_moi_cua_nap():
    assert RetouchParams().pipeline_version == PIPELINE_VERSION_LEGACY
    assert RetouchParams.from_dict({}).pipeline_version == PIPELINE_VERSION_LEGACY
    # Preset/phiên của bản 1.9 — đủ mọi nhóm, KHÔNG có trường.
    cu = dataclasses.asdict(pipeline.preset_for("female"))
    cu.pop("pipeline_version")
    assert RetouchParams.from_dict(cu).pipeline_version == PIPELINE_VERSION_LEGACY
    # Đối chứng dương: có trường thì giữ — không phải `from_dict` luôn trả 1.
    assert _ct(pipeline_version=2).pipeline_version == PIPELINE_VERSION_VA_MUN_TRUOC_MAU


@pytest.mark.parametrize("tho, mong", [
    (2, 2), (2.0, 2), ("2", 2), (1, 1), (3, 3), (4, 4), (5, 5), (6, 6), (7, 7), (8, 8),
    (None, 1), ("rác", 1), (True, 1), (False, 1), (0, 1), (-3, 1), (float("nan"), 1),
    (99, PIPELINE_VERSIONS[-1]),
])
def test_chuan_hoa_mot_cua(tho, mong):
    assert RetouchParams.from_dict({"pipeline_version": tho}).pipeline_version == mong
    assert pipeline_version_of(type("P", (), {"pipeline_version": tho})()) == mong


def test_cong_thuc_rong_khong_hoi_phien_ban():
    """«Không đổi gì» không phụ thuộc thứ tự: một công thức không bước nào cho cùng ảnh gốc ở mọi bản."""
    assert RetouchParams(pipeline_version=2).is_identity()
    assert not dataclasses.replace(RetouchParams(pipeline_version=2), master_amount=50.0).is_identity()


# ── ② HAI ĐẦU CÙNG CON SỐ ─────────────────────────────────────────────────────────────────────

def _hang_ts(src: str, ten: str) -> int:
    m = re.search(rf"export const {ten} = ([A-Z_0-9]+);", src)
    assert m, f"types.ts: không thấy hằng {ten}"
    v = m.group(1)
    return int(v) if v.isdigit() else _hang_ts(src, v)


def test_app_va_engine_cung_con_so():
    src = _TYPES_TS.read_text(encoding="utf-8")
    assert _hang_ts(src, "PIPELINE_VERSION_LEGACY") == PIPELINE_VERSION_LEGACY
    assert _hang_ts(src, "PIPELINE_VERSION_VA_MUN_TRUOC_MAU") == PIPELINE_VERSION_VA_MUN_TRUOC_MAU
    assert _hang_ts(src, "PIPELINE_VERSION_PHUC_HOI_TRUOC_MAU") == PIPELINE_VERSION_PHUC_HOI_TRUOC_MAU
    assert _hang_ts(src, "PIPELINE_VERSION_NEP_TRUOC_MAU") == PIPELINE_VERSION_NEP_TRUOC_MAU
    assert _hang_ts(src, "PIPELINE_VERSION_CURRENT") == PIPELINE_VERSION_CURRENT
    assert _hang_ts(src, "PIPELINE_VERSION_FACE_SIZE_LOCAL") == PIPELINE_VERSION_FACE_SIZE_LOCAL
    assert _hang_ts(src, "PIPELINE_VERSION_HEADPOSE_CANONICAL") == PIPELINE_VERSION_HEADPOSE_CANONICAL
    assert _hang_ts(src, "PIPELINE_VERSION_MAT_LON_RAW_SAU") == PIPELINE_VERSION_MAT_LON_RAW_SAU
    assert _hang_ts(src, "PIPELINE_VERSION_BAN_8") == PIPELINE_VERSION_BAN_8
    assert PIPELINE_VERSION_CURRENT == PIPELINE_VERSIONS[-1] == PIPELINE_VERSION_BAN_8
    # App đóng dấu bản HIỆN HÀNH lên công thức mới tinh — nếu TEMPLATE quên dòng này, ảnh mới nhập
    # đi thứ tự cũ và không ai được lãi.
    assert re.search(r"\n  pipeline_version: PIPELINE_VERSION_CURRENT,\n\};", src), \
        "TEMPLATE của types.ts không đóng dấu bản hiện hành lên công thức mới"
    assert "out.pipeline_version = pipelineVersionOf(params.pipeline_version);" in src, \
        "toPlainParams không chép pipeline_version lên dây — engine sẽ đọc mọi công thức là bản cũ"


def test_cong_tac_tien_trinh_da_go():
    """Không cửa nào ngoài công thức chọn được thứ tự: không biến môi trường, không biến module, không
    đối số ép của `apply` (gỡ 23/09). (Nếu ai khôi phục `os.environ.get("RETOUCH_VA_MUN_TRUOC_MAU")` thì
    công thức cũ lại đổi pixel theo môi trường của tiến trình.)"""
    src = (_ENGINE / "retouch" / "pipeline.py").read_text(encoding="utf-8")
    assert "RETOUCH_VA_MUN_TRUOC_MAU\"" not in src and "RETOUCH_VA_MUN_TRUOC_MAU'" not in src
    assert not hasattr(pipeline, "VA_MUN_TRUOC_MAU")
    assert "va_mun_truoc_mau" not in inspect.signature(pipeline.apply).parameters


# ── ③ PHIÊN BẢN VÀO KHOÁ CỦA MỌI ĐOẠN ĐỆM ────────────────────────────────────────────────────────

def test_moi_doan_dem_mang_phien_ban_trong_khoa():
    v1, v2 = _ct(), _ct(pipeline_version=2)
    assert pipeline._DOAN, "không có đoạn đệm nào được khai — phép dưới rỗng"
    for ten, spec in pipeline._DOAN.items():
        assert pipeline.khoa_doan(spec, v1) != pipeline.khoa_doan(spec, v2), \
            f"đoạn {ten!r}: hai thứ tự cùng một khoá — ô đệm sẽ trả pixel của thứ tự kia"
        assert "pipeline_version" in pipeline.ten_thanh_phan(spec)
    au = pipeline.doan_key_audit()
    for ten in pipeline._DOAN:
        assert "pipeline_version" in au[ten]["in_key"], f"đoạn {ten!r} xếp pipeline_version vào keyless"
    # Đối chứng: một trường ĐÃ khai keyless của đoạn đuôi (crop) KHÔNG đổi khoá đoạn chân dung —
    # tức phép so ở trên không «luôn khác» vì một lý do nào khác.
    doi_crop = dataclasses.replace(v1, crop=dataclasses.replace(v1.crop, angle=3.0))
    assert pipeline.khoa_doan(pipeline.DOAN_PORTRAIT, v1) == pipeline.khoa_doan(pipeline.DOAN_PORTRAIT, doi_crop)


def test_thu_tu_chuan_hoa_duoc_viet_vao_cong_thuc_truoc_khi_dung_khoa():
    """Bản ĐÃ CHUẨN HOÁ (`pipeline_version_of`) phải gấp vào công thức TRƯỚC mọi khoá: ô đệm khung
    sau lượt dựng mang khoá của thứ tự ĐÃ CHẠY, không phải của con số thô ghi trong công thức gốc —
    công thức từ một app MỚI hơn (bản 99) chạy bản mới nhất engine biết, và khoá nói đúng điều đó."""
    anh = np.full((96, 128, 3), 0.5, np.float32)
    v1 = _ct()
    v99 = dataclasses.replace(v1, pipeline_version=99)
    gc = pipeline.GeomCache()
    pipeline.apply(anh, v99, faces=[], geom_cache=gc, detect_subject=False)
    assert gc._key == pipeline.GeomCache._key_of(dataclasses.replace(v1, pipeline_version=PIPELINE_VERSIONS[-1]))
    assert gc._key != pipeline.GeomCache._key_of(v99)
    # Công thức của người gọi KHÔNG bị sửa tại chỗ.
    assert v99.pipeline_version == 99
    # Không ép ⇒ khoá theo đúng công thức.
    gc2 = pipeline.GeomCache()
    pipeline.apply(anh, v1, faces=[], geom_cache=gc2, detect_subject=False)
    assert gc2._key == pipeline.GeomCache._key_of(v1)


# ── ④ ĐƯỜNG DỮ LIỆU = ĐƯỜNG ĐÃ ĐO ─────────────────────────────────────────────────────────────────

def _nap():
    if not _ANH.exists():
        pytest.skip(f"thiếu ảnh kiểm {_ANH}")
    t = pipeline._tuning()
    src, _ = pipeline._load(_ANH, _KHO_XEM)
    faces = pipeline.faces_at(_ANH, max(src.shape[:2]), t)
    if not faces:
        pytest.skip("ảnh kiểm không dò ra mặt")
    return t, src, faces


def _nen(anh, faces, t, p):
    """Bộ MaskCache trên ảnh NGUỒN — đúng khuôn `Session.__init__` (đường preview)."""
    ra = []
    for f in faces:
        box = pipeline._crop_for(anh.shape[:2], f, t, p)
        sub, sub_face = pipeline._crop(anh, f, box)
        ra.append(masks.MaskCache(sub, sub_face, t))
    return ra


def test_ban_trong_cong_thuc_trung_bit_duong_da_do():
    t, src, faces = _nap()
    v1, v2 = _ct(), _ct(pipeline_version=2)
    cs = _nen(src, faces, t, v1)

    dem = {"n": 0}
    goc = blemish.va_cum_lon

    def dem_va(*a, **kw):
        dem["n"] += 1
        return goc(*a, **kw)

    with _m.patch.object(blemish, "va_cum_lon", dem_va):
        xem_1 = pipeline.apply(src, v1, t, quality="fast", faces=faces, caches=cs, lama_nen=False)
        xuat_1 = pipeline.apply(src, v1, t, quality="exact", faces=faces)
        n_1 = dem["n"]
        xem_2 = pipeline.apply(src, v2, t, quality="fast", faces=faces, caches=cs, lama_nen=False)
        xuat_2 = pipeline.apply(src, v2, t, quality="exact", faces=faces)
        n_2 = dem["n"] - n_1

    assert n_1 == 0, f"công thức bản 1 chạy trạm vá TRƯỚC màu {n_1} lượt — bản cũ đã bị đổi"
    assert n_2 >= 1, "công thức bản 2 không chạy trạm vá trước màu — trường là trường chết"

    # Đối chứng dương: hai bản ra hai tấm khác nhau ở CẢ HAI cửa.
    assert float(np.abs(xuat_1 - xuat_2).max()) > 0.0
    assert float(np.abs(xem_1 - xem_2).max()) > 0.0

    # Một nguồn dò: bản 2 xem = xuất TỪNG BIT; bản 1 vẫn lệch (khuyết điểm đã biết của 1.9, giữ nguyên).
    np.testing.assert_array_equal(xem_2, xuat_2, err_msg="bản 2: preview ≠ xuất — nguồn dò chưa thống nhất")
    assert float(np.abs(xem_1 - xuat_1).max()) > 0.0, \
        "bản 1: preview đã trùng xuất — thứ tự cũ bị đổi lặng lẽ (xem test_cong_tac_va_mun ③)"


# ── ④b BẢN 3: CHỈ DỜI CHỖ PHỤC HỒI CHI TIẾT (19/09 chiều) ──────────────────────────────────────────

def test_ban3_tat_phuc_hoi_trung_bit_ban2():
    """Bản 3 chỉ dời khối Restore lên trước màu. Restore TẮT ⇒ bản 3 phải trùng bản 2 TỪNG BIT ở cả hai cửa —
    đối chứng rằng không bước nào khác bị dời theo."""
    t, src, faces = _nap()
    v2, v3 = _ct(pipeline_version=2), _ct(pipeline_version=3)
    cs = _nen(src, faces, t, v2)
    np.testing.assert_array_equal(
        pipeline.apply(src, v2, t, quality="exact", faces=faces),
        pipeline.apply(src, v3, t, quality="exact", faces=faces))
    np.testing.assert_array_equal(
        pipeline.apply(src, v2, t, quality="fast", faces=faces, caches=cs, lama_nen=False),
        pipeline.apply(src, v3, t, quality="fast", faces=faces, caches=cs, lama_nen=False))


def test_ban3_phuc_hoi_doc_anh_truoc_mau():
    """Restore BẬT: bản 3 khác bản 2 (đối chứng dương — trường không chết), bản 3 xem = xuất từng bit, và đổi
    MÀU không gọi lại mạng (đầu vào của mạng là ảnh trước màu ⇒ ô suy luận trúng). Bản 2 thì gọi lại — đó chính
    là 1,2 s mỗi khung chốt màu đã đo."""
    from retouch import face_restore
    if not face_restore.co_model():
        pytest.skip("máy này không có model Phục hồi chi tiết")
    t, src, faces = _nap()
    ph = {"restore": {"face_detail": 60, "skin_detail": 40}}
    v2, v3 = _ct(pipeline_version=2, **ph), _ct(pipeline_version=3, **ph)
    cs = _nen(src, faces, t, v3)
    dem = {"n": 0}
    goc = face_restore._suy_dien_that

    def dem_mang(*a, **kw):
        dem["n"] += 1
        return goc(*a, **kw)

    with _m.patch.object(face_restore, "_suy_dien_that", dem_mang):
        face_restore._INFER_CACHE.clear()
        xem_3 = pipeline.apply(src, v3, t, quality="fast", faces=faces, caches=cs, lama_nen=False)
        xuat_3 = pipeline.apply(src, v3, t, quality="exact", faces=faces)
        truoc = dem["n"]
        mau_khac = dataclasses.replace(v3, color=dataclasses.replace(v3.color, exposure=-0.25, temperature=-20.0))
        pipeline.apply(src, mau_khac, t, quality="fast", faces=faces, caches=cs, lama_nen=False)
        n_doi_mau_3 = dem["n"] - truoc
        xem_2 = pipeline.apply(src, v2, t, quality="fast", faces=faces, caches=cs, lama_nen=False)
        truoc = dem["n"]
        pipeline.apply(src, dataclasses.replace(v2, color=mau_khac.color), t, quality="fast", faces=faces,
                       caches=cs, lama_nen=False)
        n_doi_mau_2 = dem["n"] - truoc

    assert truoc > 0, "Restore bật mà mạng không chạy lần nào — ca kiểm không đo gì"
    assert n_doi_mau_3 == 0, f"bản 3: đổi màu gọi lại mạng {n_doi_mau_3} lần — Restore vẫn đọc ảnh SAU màu"
    assert n_doi_mau_2 >= 1, "bản 2: đổi màu không gọi lại mạng — đối chứng hỏng, phép đo trên không chứng minh gì"
    assert float(np.abs(xem_3 - xem_2).max()) > 0.0, "bản 3 trùng bản 2 khi Restore bật — trường là trường chết"
    np.testing.assert_array_equal(xem_3, xuat_3, err_msg="bản 3: preview ≠ xuất khi Restore bật")


# ── ④c BẢN 4: LỚP LaMa CỦA GIẢM NẾP DỰNG + ĐẮP TRƯỚC MÀU (19/09 tối, feedback PRO-NEXT §4 B2) ─────────────────
#
# Bản cài 2.1, công thức nếp nặng (rãnh cười 75 · trán 20 · mắt 25): chốt màu 1 622–1 657 ms ở CẢ v2 lẫn v3 — ô cụm Q
# của `wrinkle.reduce` so byte mảnh SAU màu nên mỗi nấc màu dựng lại lớp LaMa. Bản 4 dựng lớp ấy trên ảnh TRƯỚC màu
# (`wrinkle.va_nep_truoc_mau`). Canh: ≤ 50 trùng bit bản 3; nặng ⇒ đổi màu KHÔNG suy luận nếp, KHÔNG treo — còn bản 3
# thì có (đối chứng dương trên cùng ảnh, cùng phiên); lớp thật sự đổi pixel (tắt cổng ⇒ khác); xem = xuất từng bit.

_NEP_NANG = {"forehead": 20, "eye_wrinkles": 25, "smile_line_l": 75, "smile_line_r": 75}


def test_ban4_nep_nhe_trung_bit_ban3():
    """Công thức kiểm (chip Nữ: mọi thanh nếp trừ mắt ≤ 50) — không lớp LaMa ở CẢ hai bản ⇒ bản 4 = bản 3 từng bit."""
    t, src, faces = _nap()
    v3, v4 = _ct(pipeline_version=3), _ct(pipeline_version=4)
    cs = _nen(src, faces, t, v3)
    np.testing.assert_array_equal(
        pipeline.apply(src, v3, t, quality="exact", faces=faces),
        pipeline.apply(src, v4, t, quality="exact", faces=faces))
    np.testing.assert_array_equal(
        pipeline.apply(src, v3, t, quality="fast", faces=faces, caches=cs, lama_nen=False),
        pipeline.apply(src, v4, t, quality="fast", faces=faces, caches=cs, lama_nen=False))


def test_ban4_xem_bang_xuat_va_lop_that_su_doi_pixel(monkeypatch):
    """Nếp nặng 75/100 (+ mắt 100): bản 4 xem = xuất TỪNG BIT; tắt cổng lớp LaMa ⇒ ảnh KHÁC (trạm không phải phép rỗng)."""
    from retouch import inpaint_lama
    from test_lama_nep_theo_thanh import _ANH_PHIEN
    if not inpaint_lama.available():
        pytest.skip("máy không có model LaMa")
    # Ảnh CÓ ô LaMa nếp thật (FFHQ 00000 — xem `test_lama_nep_theo_thanh`); `demo_train_19` không có rãnh nào đạt hạt
    # giống ở nếp 75 (đo 19/09: tắt lớp ⇒ Δ = 0,0) nên không dùng làm đối chứng dương được.
    if not _ANH_PHIEN.exists():
        pytest.skip(f"thiếu ảnh kiểm {_ANH_PHIEN}")
    t = pipeline._tuning()
    src, _ = pipeline._load(_ANH_PHIEN, _KHO_XEM)
    faces = pipeline.faces_at(_ANH_PHIEN, max(src.shape[:2]), t)
    if not faces:
        pytest.skip("ảnh kiểm không dò ra mặt")
    for muc, mat in ((75, 25), (100, 100)):
        v4 = _ct(pipeline_version=4, wrinkle={**_NEP_NANG, "smile_line_l": muc, "smile_line_r": muc,
                                              "eye_wrinkles": mat})
        cs = _nen(src, faces, t, v4)
        xem = pipeline.apply(src, v4, t, quality="fast", faces=faces, caches=cs, lama_nen=False)
        xuat = pipeline.apply(src, v4, t, quality="exact", faces=faces)
        np.testing.assert_array_equal(xem, xuat, err_msg=f"bản 4 nếp {muc}/mắt {mat}: preview ≠ xuất")
        with monkeypatch.context() as mp:
            mp.setattr(wrinkle, "lama_co_tac_dung", lambda p: False)
            tan_so = pipeline.apply(src, v4, t, quality="exact", faces=faces)
        assert float(np.abs(xuat - tan_so).max()) > 0.0, \
            f"bản 4 nếp {muc}: tắt lớp LaMa mà ảnh không đổi — ảnh kiểm không chạm trạm, phép trên rỗng"


def test_ban4_doi_mau_khong_suy_luan_nep_ban3_thi_co(monkeypatch):
    """Ca của feedback, trên đường PREVIEW thật (Session + trạm nền): chốt màu với nếp nặng. Bản 4 — khung chốt không
    treo, 0 lượt suy luận LaMa nếp; bản 3 cùng phiên, cùng ảnh — treo + có suy luận (đối chứng dương: ảnh có ô LaMa
    nếp thật, và thước đếm thấy chúng)."""
    from test_lama_nep_theo_thanh import _ANH_PHIEN, _DemLama, _can_model, _chot, _lang
    _can_model()
    if not _ANH_PHIEN.exists():
        pytest.skip(f"thiếu ảnh kiểm {_ANH_PHIEN}")
    dem = _DemLama(monkeypatch)

    def ct(ban, exp):
        return RetouchParams.from_dict({**_CT, "pipeline_version": ban, "wrinkle": dict(_NEP_NANG),
                                        "color": {**_CT["color"], "exposure": exp}})

    ket = {}
    for ban in (4, 3):
        s = pipeline.Session(str(_ANH_PHIEN))
        if not s.faces:
            pytest.skip("ảnh kiểm không dò ra mặt")
        dem.dat_lai()
        lang0 = _lang(s, ct(ban, 0.2))                     # mở ảnh + ấm: lớp LaMa nếp dựng ở đây
        n_am = dem.nep
        chot = []
        for exp in (0.35, 0.1):                             # hai cú chốt màu (n = 2)
            dem.dat_lai()
            moc = wrinkle.lama_moc()
            _a, treo = _chot(s, ct(ban, exp))
            if treo:
                wrinkle.cho_lama_moc(moc, 25.0)
            chot.append((treo, dem.nep, _lang(s, ct(ban, exp))))
        ket[ban] = (n_am, chot, lang0)
        s.release()
    n_am4, chot4, lang4 = ket[4]
    n_am3, chot3, lang3 = ket[3]
    assert n_am4 > 0, "bản 4: lúc ấm không có lượt LaMa nếp nào — ảnh/công thức không chạm lớp, ca này rỗng"
    for treo, nep, _l in chot4:
        assert not treo and nep == 0, f"bản 4: chốt màu vẫn treo={treo} · {nep} lượt LaMa nếp — lớp còn đọc ảnh SAU màu"
    assert all(treo and nep > 0 for treo, nep, _l in chot3), \
        f"bản 3 (đối chứng): chốt màu không treo/không suy luận — {[(a, b) for a, b, _ in chot3]}"
    assert float(np.abs(lang4 - lang3).max()) > 0.0, "bản 4 trùng bản 3 ở nếp nặng — trường là trường chết"


# ── ⑤ MỘT PHIÊN KHÔNG TRỘN HAI THỨ TỰ ───────────────────────────────────────────────────────────

def _dung_yen(s: "pipeline.Session", p: RetouchParams) -> np.ndarray:
    """Dựng tới khi khung KHÔNG CÒN TREO — tiêu chí là cờ `lamaPending` của chính lượt dựng (đúng tín hiệu
    `render_preview` khai cho app), KHÔNG phải «hai lượt liên tiếp trùng nhau».

    Tiêu chí «trùng lượt trước» bị đánh lừa đúng trong ca của file này: hai phiên liền nhau, job LaMa của
    phiên trước còn bay làm số-đời tăng ⇒ lượt chờ thoát sớm, lượt dựng lại VẪN treo và trùng lượt trước ⇒
    «đứng yên» giả (đo 19/09 trên FFHQ 00293: một bản Telea bị so với bản xuất, lệch 49,98/255 — chạy lại
    bằng tiêu chí cờ thì 0,000). Mỗi ảnh có thể có NHIỀU ô LaMa (cờ còn treo sau khi pixel đã đổi một lần)."""
    for _ in range(16):
        moc = wrinkle.lama_moc()
        wrinkle.clear_lama_pending()
        a = s.render(p)
        if not wrinkle.lama_pending():
            return a
        wrinkle.cho_lama_moc(moc, 25.0)
    pytest.fail("khung preview còn treo LaMa sau 16 lượt chờ — trạm nền không lắng")


def test_mot_phien_khong_tron_hai_thu_tu():
    if not _ANH.exists():
        pytest.skip(f"thiếu ảnh kiểm {_ANH}")
    v1, v2 = _ct(), _ct(pipeline_version=2)

    s = pipeline.Session(str(_ANH), _KHO_XEM)
    if not s.faces:
        pytest.skip("ảnh kiểm không dò ra mặt")
    a1 = _dung_yen(s, v1)
    a2_cung_phien = _dung_yen(s, v2)       # ô đệm khung + memo da đang đầy bởi bản 1

    s_sach = pipeline.Session(str(_ANH), _KHO_XEM)
    a2_sach = _dung_yen(s_sach, v2)

    assert float(np.abs(a1 - a2_sach).max()) > 0.0, "đối chứng: hai bản cho cùng một tấm — phép rỗng"
    np.testing.assert_array_equal(
        a2_cung_phien, a2_sach,
        err_msg="phiên đã dựng bản 1 trả tấm KHÁC cho bản 2 — một ô đệm trúng chéo hai thứ tự")
    # Và chiều ngược lại: quay về bản 1 trên cùng phiên ra đúng tấm bản 1 lúc đầu.
    np.testing.assert_array_equal(_dung_yen(s, v1), a1)


if __name__ == "__main__":
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
