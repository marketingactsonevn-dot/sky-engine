#!/usr/bin/env python3
"""
PER-FIELD SAFETY NET for the two frame-cache keys (cache-key rules: §K1 and §K2 of
`docs/BAY-RETOUCH.md`).

MỐI NGUY duy nhất mà file này canh: một trường bị CẮT KHỎI KHOÁ (bản khai `DOAN_PORTRAIT.doc` /
nhóm keyless của `DOAN_GEOM`) mà thật ra phần trước điểm cắt CÓ đọc nó ⇒ kéo thanh đó, cache trúng ô cũ, ảnh
đứng im — không ngoại lệ, không log, chỉ người dùng thấy "thanh chết". `portrait_key_audit()`
chỉ nói bảng phân loại TỰ NHẤT QUÁN; nó không nói render ra ảnh giống nhau. Hai tầng dưới đây
đóng nốt khoảng trống đó, cả hai đều TẤT ĐỊNH (chạy hai lượt liên tiếp phải cùng kết quả).

TẦNG 1 — KHOÁ, không render, ~10 ms cho cả 319 trường: sinh từ `dataclasses.fields` đệ quy
  (KHÔNG chép tay danh sách trường — chép tay là test mục ruỗng: thêm thanh mới là danh sách
  câm lặng thiếu nó). Nhích từng trường rồi khẳng định `_portrait_key` đổi ⟺ phân loại THẬT
  trong `_DOAN_KEEP[DOAN_PORTRAIT.ten]` nói nhóm/trường đó vào khoá, và `GeomCache._key_of` đổi ⟺
  nhóm gốc không phải nhóm keyless của `DOAN_GEOM`. Đo 06/08 trên cây hiện tại: 319 trường nhích được, 0 trường phải bỏ qua
  (199 vào khoá portrait · 120 không).

TẦNG 2 — RENDER, cho ĐÚNG các trường không-vào-khoá (120 = 112 vô hướng + 8 list): chứng minh
  "cắt khỏi khoá là VÔ HẠI" bằng ảnh thật CÓ MẶT (demo_train_1 thu về 560px — không mặt thì
  chuỗi chân dung về sớm và phép thử không đệm gì). Ủ đệm ở params mặc định → nhích trường →
  render ĐỆM BẬT phải TRÙNG BIT với render KHÔNG ĐỆM cùng params. Engine không tất định theo
  LỊCH SỬ PHIÊN (memo cấp phiên, đo lệch 0,014/255 theo đường đi) nên mỗi nhánh có phiên
  RIÊNG đi đúng cùng một chuỗi thao tác; khác nhau ĐÚNG một thứ: cờ đệm. Nhánh đối chứng tắt
  CẢ `PortraitCache` LẪN `GeomCache` (tương đương RETOUCH_NO_PORTRAIT_CACHE=1 +
  RETOUCH_NO_GEOM_CACHE=1) — tắt mỗi portrait thì hai nhánh cùng trúng GeomCache ở các trường
  crop/vignette và phép so tự che mắt chính nó ở đúng tám trường ấy.
  Đo 06/08 trên M1 Pro, hai lượt liên tiếp: 120 cặp hết 8,7 s / 8,8 s — cả file 12,5–12,9 s
  (< ngưỡng 90 s nên KHÔNG gắn mark slow); cặp đắt nhất là lượt reshape đầu tiên (~2,7 s —
  dựng MaskCache toàn khung đúng một lần, các cặp reshape sau trượt về ~5 ms nhờ memo).

CỘNG MỘT TEST TRẢ NỢ SỔ: `source_revision` khi Ổ RÚT DÂY — `os.stat` ném `OSError` phải trả
  `()` chứ không ném ra ngoài, và phiên đang mở vẫn render được.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_cache_key_fields.py -q
"""
from __future__ import annotations

import contextlib
import dataclasses
import os
import sys
import time
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import pipeline  # noqa: E402
from retouch import liquify  # noqa: E402
from retouch.localmask import MaskStroke  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

#: Ảnh thật có mặt để đo tầng 2 — CHỈ ĐỌC, luôn copy-thu-nhỏ về tmp trước khi dùng.
ANH_CO_MAT = ROOT.parent / "Demo" / "Ảnh Raw demo" / "demo_train_1.JPG"

# =================================================================================================
# NHÍCH GIÁ TRỊ — một giá trị KHÁC nhưng vẫn HỢP LỆ, vì tầng 2 phải render được nó
# =================================================================================================

#: Trường chuỗi kiểu liệt kê: nối "x" vào là ra giá trị VÔ NGHĨA — khoá vẫn đổi nhưng render
#: tầng 2 sẽ thử một nhánh không tồn tại. Cho chúng một giá trị THẬT khác mặc định.
_NUDGE_STR: dict[str, str] = {
    "background.mode": "color",         # keep → color: đi đúng nhánh thay nền
    "background.fit": "contain",
    "background.gradient_kind": "radial",
    "noise.grain_kind": "digital",
    "noise.chroma_method": "wavelet",   # HM-RT-22: guided → wavelet (nhánh khử màu thứ hai, node 03)
    "sharpen.method": "rld",            # HM-RT-20: usm → rld (giải chập, node 29 — sau điểm cắt)
    "crop.aspect": "1:1",
}

#: Trường list mà phần tử mang NGỮ NGHĨA toạ độ/hình học: nhích mù phần tử đầu là ra dữ liệu
#: rác (crop.rect [1,0,1,1] = hộp cắt rỗng). Cho mỗi trường một giá trị thật, dùng được.
_NUDGE_LIST: dict[str, "list"] = {
    "crop.rect": [0.05, 0.05, 0.9, 0.9],
    "background.spots": [0.5, 0.15, 0.03],                 # một chấm xoá thật trên phông
    "liquify.strokes": [liquify.LiquifyStroke(points=[0.4, 0.4, 0.5, 0.5])],
}


def _nudge(path: str, v):
    """Một giá trị khác `v`, cùng kiểu, HỢP LỆ với engine. `None` = không biết nhích kiểu này —
    người gọi phải LIỆT KÊ trường đó ra, không được nuốt."""
    if path in _NUDGE_LIST:
        return _NUDGE_LIST[path]
    if isinstance(v, bool):
        return not v
    if isinstance(v, (int, float)):
        # +1 khi còn xa trần, −1 khi đã ở nóc dải (blur_depth=100, master_amount=100…):
        # nhích 100 → 101 là ra ngoài dải 0..100, tầng 2 sẽ render một giá trị chưa ai định nghĩa.
        return type(v)(v + 1) if v <= 50 else type(v)(v - 1)
    if isinstance(v, str):
        return _NUDGE_STR.get(path, v + "x")
    if isinstance(v, list):
        if not v:
            return [1.0]                    # list rỗng: thêm một phần tử là khoá phải đổi
        e = _nudge(path + "[0]", v[0])
        return None if e is None else [e] + v[1:]
    return None


def _liet_ke_truong() -> "tuple[list[tuple[str, str]], list[str]]":
    """Mọi trường LÁ của cây params, đệ quy qua dataclass lồng nhau (kể cả 7 nhóm chứa list).
    Trả (danh_sách[(đường_dẫn, nhóm_gốc)], danh_sách_trường_không_nhích_được)."""
    base = RetouchParams()
    la: "list[tuple[str, str]]" = []
    bo_qua: "list[str]" = []

    def walk(obj, prefix: str, top: str | None) -> None:
        for f in dataclasses.fields(obj):
            v = getattr(obj, f.name)
            path = f"{prefix}{f.name}"
            group = top if top is not None else f.name
            if dataclasses.is_dataclass(v):
                walk(v, path + ".", group)
                continue
            if _nudge(path, v) is None:
                bo_qua.append(path)
            else:
                la.append((path, group))

    walk(base, "", None)
    return la, bo_qua


def _dat(params: RetouchParams, path: str, value) -> None:
    """Gán `value` vào trường ở `path` ("nhóm.trường" hoặc sâu hơn)."""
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


def _ky_vong_portrait(path: str, group: str) -> bool:
    """Trường này CÓ vào khoá portrait không — đọc từ phân loại THẬT (`_DOAN_KEEP` của đoạn chân
    dung, chính bảng mà `_portrait_key` dùng), không chép tay."""
    keep = _GIU_CHAN_DUNG.get(group)
    if keep is None:
        return True                          # nhóm không khai ⇒ vào khoá trọn vẹn
    if keep == ():
        return False                         # prefix không đọc gì của nhóm này
    parts = path.split(".")
    return len(parts) > 1 and parts[1] in keep


#: Phân loại THẬT của hai đoạn đệm — đọc thẳng từ sổ đoạn của `pipeline`, không chép tay.
_GIU_CHAN_DUNG = pipeline._DOAN_KEEP[pipeline.DOAN_PORTRAIT.ten]
_KEYLESS_GEOM = frozenset(g for g, reads in pipeline.DOAN_GEOM.doc.items() if not reads)

_TRUONG, _BO_QUA = _liet_ke_truong()
#: Trường KHÔNG vào khoá portrait — tập mà tầng 2 phải render đối chứng từng cái.
_KHONG_VAO_KHOA = [(p, g) for p, g in _TRUONG if not _ky_vong_portrait(p, g)]


# =================================================================================================
# TẦNG 1 — KHOÁ: nhích từng trường, khoá phải đổi đúng theo phân loại
# =================================================================================================


def test_tang1_bang_phan_loai_lanh_manh():
    """Ba mệnh đề CI của `portrait_key_audit` + walker của file này không được BỎ SÓT trường:
    sót một trường là lưới thủng đúng một mắt mà không ai biết."""
    audit = pipeline.portrait_key_audit()
    assert audit["schema_drift"] == [], \
        f"nhóm đổi lược đồ chưa phân loại lại: {audit['schema_drift']}"
    # Tập nhóm sau-điểm-cắt là QUYẾT ĐỊNH kiến trúc — ai thêm nhóm vào `DOAN_PORTRAIT.doc` phải
    # tự tay sửa dòng này, và lúc sửa là lúc buộc phải nghĩ xem prefix có đọc nó thật không.
    # `bw` (HM-RT-05): đọc ĐÚNG ở `_hoan_thien_muon` (trong `_after_portrait` + ROI đuôi) — sau điểm cắt.
    assert set(_GIU_CHAN_DUNG) == {"background", "bw", "crop", "liquify", "master_amount",
                                   "noise", "reshape", "sharpen", "vignette"}
    assert _KEYLESS_GEOM == {"crop", "vignette"}
    assert _BO_QUA == [], f"trường không nhích được — thêm cách nhích cho chúng: {_BO_QUA}"
    # Walker này và `portrait_key_audit` là hai bản cài ĐỘC LẬP của cùng phép đếm: phần vô
    # hướng phải trùng TÊN TỪNG TRƯỜNG. Lệch = một trong hai bên đếm sai.
    vo_huong = {p for p, _ in _TRUONG} - {p for p, _ in _TRUONG
                                          if isinstance(_doc(RetouchParams(), p), list)}
    assert vo_huong == set(audit["in_key"]) | set(audit["keyless"])
    # Cây hiện tại: 319 trường (295 vô hướng + 24 list). Con số chỉ được PHÉP TĂNG — teo lại
    # nghĩa là walker vừa mù một nhánh.
    assert len(_TRUONG) >= 319, f"walker chỉ thấy {len(_TRUONG)} trường"


def test_tang1_khoa_doi_dung_theo_tung_truong():
    """~319 trường × 2 khoá, không render. Gom hết lệch rồi mới fail — một lần đỏ phải đọc
    được TOÀN BỘ danh sách trường phân loại sai, không phải chạy 319 lần để nhặt từng cái."""
    base = RetouchParams()
    pk0 = pipeline._portrait_key(base)
    gk0 = pipeline.GeomCache._key_of(base)
    lech: "list[str]" = []
    for path, group in _TRUONG:
        cu = _doc(base, path)
        _dat(base, path, _nudge(path, cu))
        pk_doi = pipeline._portrait_key(base) != pk0
        gk_doi = pipeline.GeomCache._key_of(base) != gk0
        _dat(base, path, cu)
        ep = _ky_vong_portrait(path, group)
        eg = group not in _KEYLESS_GEOM
        if pk_doi != ep:
            lech.append(f"{path}: khoá portrait {'ĐỔI' if pk_doi else 'ĐỨNG IM'} "
                        f"nhưng phân loại nói {'vào khoá' if ep else 'ngoài khoá'}")
        if gk_doi != eg:
            lech.append(f"{path}: khoá geom {'ĐỔI' if gk_doi else 'ĐỨNG IM'} "
                        f"nhưng DOAN_GEOM nói {'vào khoá' if eg else 'ngoài khoá'}")
    # Nhích xong phải trả về ĐÚNG trạng thái gốc — walker bẩn là mọi trường sau nó đo sai.
    assert pipeline._portrait_key(base) == pk0 and pipeline.GeomCache._key_of(base) == gk0
    assert lech == [], "trường phân loại lệch khoá:\n  " + "\n  ".join(lech)


# =================================================================================================
# TẦNG 2 — RENDER: cắt khỏi khoá phải VÔ HẠI, chứng minh bằng trùng bit trên ảnh có mặt
# =================================================================================================

#: Sổ thời gian của tầng 2 — test báo cáo cuối file in ra tổng.
_GIO = {"cap": 0, "giay": 0.0}


def _render_khong_dem(session, params):
    """Render với CẢ HAI đệm khung tắt — nhánh đối chứng. Đặt cờ module thay vì biến môi
    trường: `_render_locked` đọc cờ ở MỖI lượt nên hai đường tương đương bit
    (test_duong_thoat_hiem của test_portrait_cache_holes đã ghim điều đó)."""
    p0, g0 = pipeline._PORTRAIT_CACHE_OFF, pipeline._GEOM_CACHE_OFF
    pipeline._PORTRAIT_CACHE_OFF = True
    pipeline._GEOM_CACHE_OFF = True
    try:
        return session.render(params)
    finally:
        pipeline._PORTRAIT_CACHE_OFF, pipeline._GEOM_CACHE_OFF = p0, g0


@pytest.fixture(scope="module")
def hai_phien(tmp_path_factory):
    """Hai phiên trên CÙNG một ảnh mặt 560px, đi CÙNG chuỗi thao tác, khác đúng cờ đệm.

    Phiên dựng THẲNG (không qua `session_for`) để không dây vào sổ LRU của các test khác;
    560px vì phiên dựng ~2,5 s và mỗi cặp render trung bình ~25 ms — cả tầng ~30 s. Ảnh phải
    CÓ MẶT: không mặt thì `_portrait` chẳng đệm gì và 120 phép so đều trùng bit RỖNG NGHĨA.
    """
    if not ANH_CO_MAT.exists():
        pytest.skip(f"thiếu ảnh đo {ANH_CO_MAT}")
    goc = cv2.imread(str(ANH_CO_MAT))
    assert goc is not None, f"không đọc được {ANH_CO_MAT}"
    h, w = goc.shape[:2]
    ty_le = 560.0 / max(h, w)
    nho = cv2.resize(goc, (round(w * ty_le), round(h * ty_le)), interpolation=cv2.INTER_AREA)
    duong = tmp_path_factory.mktemp("cache_key_fields") / "mat560.jpg"
    ok = cv2.imwrite(str(duong), nho, [cv2.IMWRITE_JPEG_QUALITY, 96])
    assert ok, "không ghi được ảnh thử về tmp"

    bat = pipeline.Session(duong, 640).warm()      # nhánh ĐỆM BẬT
    tat = pipeline.Session(duong, 640).warm()      # nhánh ĐỐI CHỨNG không đệm
    assert len(bat.faces) >= 1, \
        "ảnh thử không dò ra mặt — chuỗi chân dung về sớm, tầng 2 mất hết sức nặng"

    # Ủ đệm ở params MẶC ĐỊNH — đúng kịch bản hỏng: người dùng mở ảnh, cache ấm, rồi kéo
    # một thanh sau-điểm-cắt. Nhánh đối chứng render CÙNG bước để hai lịch sử phiên trùng nhau.
    a0 = bat.render(RetouchParams())
    b0 = _render_khong_dem(tat, RetouchParams())
    assert np.array_equal(a0, b0), "hai nhánh đã lệch ngay ở params mặc định — hỏng dàn cảnh"
    assert bat._portrait.nbytes() > 0, "ủ xong mà ô chân dung rỗng — phép thử không đệm gì"
    yield {"bat": bat, "tat": tat}


@pytest.mark.parametrize("path,group", _KHONG_VAO_KHOA, ids=[p for p, _ in _KHONG_VAO_KHOA])
def test_tang2_cat_khoi_khoa_la_vo_hai(hai_phien, path, group):
    """Nhích MỘT trường không-vào-khoá rồi so hai nhánh trùng bit.

    Nếu trường này thật ra ẢNH HƯỞNG phần prefix thì nhánh đệm-bật trúng ô cũ (khoá cố ý không
    nhìn trường này) và giữ nguyên prefix cũ, còn nhánh không-đệm tính lại từ đầu — hai ảnh
    lệch nhau và test đỏ NGAY tại trường đó. Đây chính là loại hỏng câm mà khoá thiếu gây ra,
    chỉ khác là ở đây nó có tên, có dòng, có số đo."""
    t0 = time.perf_counter()
    p = RetouchParams()
    _dat(p, path, _nudge(path, _doc(p, path)))
    a = hai_phien["bat"].render(p)
    b = _render_khong_dem(hai_phien["tat"], p)
    _GIO["cap"] += 1
    _GIO["giay"] += time.perf_counter() - t0
    if not np.array_equal(a, b):
        lech = (float(np.abs(a.astype(np.float64) - b.astype(np.float64)).max())
                if a.shape == b.shape else float("inf"))
        pytest.fail(f"{path}: đệm bật lệch đối chứng max|Δ|={lech:.6f} "
                    f"(khổ {a.shape} vs {b.shape}) — trường này CÓ ảnh hưởng prefix, "
                    f"phải đưa nó vào khoá trong DOAN_PORTRAIT.doc[{group!r}]")


def test_tang2_bao_cao_thoi_gian():
    """In sổ đo để người nghiệm thu khỏi bấm giờ tay. Ngưỡng 90 s là điểm phải gắn mark slow
    theo lệnh của đợt này — vượt là test này ĐỎ để nhắc, không phải để im."""
    print(f"\nTẦNG 2: {_GIO['cap']} cặp render đối chứng, tổng {_GIO['giay']:.1f} s "
          f"(tầng 1: {len(_TRUONG)} trường khoá, {len(_KHONG_VAO_KHOA)} trường vào tầng 2)")
    assert _GIO["giay"] < 90.0, \
        f"tầng 2 hết {_GIO['giay']:.1f} s > 90 s — đến lúc gắn @pytest.mark.slow cho nó"


# =================================================================================================
# R2 TRACK C — CHIẾU GIÁ TRỊ `local.strokes`: nét nhóm ĐUÔI ở NGOÀI khoá portrait
# (thiết kế Track C 06/08 §4 — nháp đã bỏ; đây là lưới nghiệm thu §4.3 của nó)
# =================================================================================================
# `local` vẫn «vào khoá trọn vẹn» ở cấp TRƯỜNG (không có tên trong `DOAN_PORTRAIT.doc` — tầng 1 ở
# trên vẫn đúng nguyên), nhưng thành phần của nó trong khoá được CHIẾU THEO GIÁ TRỊ: nét thuộc
# `_TAIL_LOCAL_GROUPS` ("sharpen"/"noise.grain" — hai nhóm chạy SAU điểm cắt) bị loại. Lưới này
# canh đúng hai chiều hỏng: HIT oan (nét prefix lọt ra ngoài khoá — sai ảnh) và công tắc chết.


def _net_r2(group: str) -> MaskStroke:
    return MaskStroke(group=group, radius=0.03, points=[0.3, 0.3, 0.4, 0.35])


def _params_net(group: str) -> RetouchParams:
    p = RetouchParams()
    p.local.strokes = [_net_r2(group)]
    return p


def test_r2_tang1_khoa_tach_dung_nhom():
    """Tầng khoá, không render: nét đuôi ⇒ khoá portrait ĐỨNG IM nhưng khoá geom ĐỔI; nét
    prefix (5 nhóm) và nhóm tên LẠ ⇒ cả hai khoá ĐỔI. Đọc thẳng `_TAIL_LOCAL_GROUPS` — ai đổi
    literal bên pipeline phải tự tay sửa dòng này, và lúc sửa là lúc buộc phải phân loại lại."""
    assert pipeline._TAIL_LOCAL_GROUPS == ("sharpen", "noise.grain")
    assert pipeline._LOCAL_TAIL_SPLIT_OK, \
        "vân tay MaskStroke lệch — phép chiếu R2 đang TẮT, xem _LOG.error lúc import"
    assert pipeline._MASKSTROKE_SCHEMA_SEEN == pipeline._schema_digest(MaskStroke)
    assert pipeline.portrait_key_audit()["local_tail_split"] is True

    base = RetouchParams()
    pk0, gk0 = pipeline._portrait_key(base), pipeline.GeomCache._key_of(base)
    for g in pipeline._TAIL_LOCAL_GROUPS:
        p = _params_net(g)
        assert pipeline._portrait_key(p) == pk0, \
            f"nét đuôi {g!r} làm ĐỔI khoá portrait — R2 không có tác dụng"
        assert pipeline.GeomCache._key_of(p) != gk0, \
            f"nét đuôi {g!r} KHÔNG đổi khoá geom — nét đổi nội dung trước geometry, HIT oan"
    for g in ("noise.reduce", "tone", "blemish", "wrinkle", "skin", "nhom_la_xyz"):
        assert pipeline._portrait_key(_params_net(g)) != pk0, \
            f"nét nhóm {g!r} KHÔNG vào khoá portrait — prefix đọc nó, đây là HIT oan (sai ảnh)"
    # Nét đuôi bị TẮT `enabled` cũng ngoài khoá (không node nào đọc nét tắt) — vẫn không HIT oan.
    p = _params_net("sharpen")
    p.local.strokes[0].enabled = False
    assert pipeline._portrait_key(p) == pk0


def test_r2_tang1_co_tat_ve_khoa_tron():
    """`RETOUCH_NO_BRUSH_ROI=1` (cờ module, đọc mỗi lượt dựng khoá): nét đuôi phải VÀO khoá
    trở lại — công tắc thoát hiểm trả đúng đường trước 06/08."""
    base = RetouchParams()
    pk0 = pipeline._portrait_key(base)
    cu = pipeline._BRUSH_ROI_OFF
    pipeline._BRUSH_ROI_OFF = True
    try:
        assert pipeline._portrait_key(_params_net("sharpen")) != pk0
    finally:
        pipeline._BRUSH_ROI_OFF = cu


def test_r2_tang2_net_duoi_hit_trung_bit(hai_phien):
    """Tầng render, ca GIÁ TRỊ thứ nhất: thêm nét đuôi trên nền đã ủ ⇒ portrait HIT mà ảnh
    vẫn TRÙNG BIT với nhánh không đệm — HIT đúng, không phải HIT oan."""
    p = _params_net("sharpen")
    bat = hai_phien["bat"]
    h0 = bat._portrait.hits
    a = bat.render(p)
    b = _render_khong_dem(hai_phien["tat"], p)
    assert bat._portrait.hits == h0 + 1, "nét đuôi phải HIT đệm chân dung"
    assert np.array_equal(a, b), "HIT với nét đuôi mà ảnh lệch nhánh không đệm — HIT OAN"


def test_r2_tang2_net_la_miss_trung_bit(hai_phien):
    """Ca GIÁ TRỊ thứ hai: nét nhóm tên LẠ ⇒ MISS (ở lại khoá — chiều an toàn), ảnh trùng bit."""
    p = _params_net("nhom_la_xyz")
    bat = hai_phien["bat"]
    m0 = bat._portrait.misses
    a = bat.render(p)
    b = _render_khong_dem(hai_phien["tat"], p)
    assert bat._portrait.misses == m0 + 1, "nét nhóm lạ phải MISS (không bao giờ HIT oan)"
    assert np.array_equal(a, b)


# =================================================================================================
# TIÊM BUG CỐ Ý — CHỨNG MINH LƯỚI CÓ RĂNG (UNIFY PHA 4, nghiệm thu của pha)
# =================================================================================================
# Tầng 1 ở trên đọc bản khai làm mốc-đúng, nên nếu ai XOÁ một trường khỏi bản khai thì cả hai vế
# của phép so cùng đổi và tầng 1 vẫn xanh — đó là bản chất của một phép kiểm tự-nhất-quán, và
# nói thẳng ra là chỗ mù của nó. Cái BẮT được sai khai chỉ có thể là ẢNH.
#
# Hai test dưới đây tiêm đúng loại sai khai đã đếm được năm lần trong bảy ngày —
# «trường này thật ra CÓ ảnh hưởng đoạn, nhưng bản khai nói không» — rồi khẳng định hai nhánh
# render LỆCH nhau. Chúng đỏ khi bug bị tiêm là bằng chứng rằng chúng xanh khi không có bug là
# một lời khai có giá trị, chứ không phải một phép so tự che mắt.
#
# Chỗ tiêm là `_DOAN_KEEP` (bảng ĐÃ DUYỆT mà `khoa_doan` thật sự đọc) chứ không phải `doc` —
# tiêm vào `doc` thì phải chạy lại `_duyet_khai` và test sẽ đo cả đường duyệt, tức đo hai thứ
# một lúc.


@contextlib.contextmanager
def _tiem_khai(ten_doan: str, nhom: str, reads: "tuple[str, ...]"):
    """Tạm khai SAI rằng `ten_doan` chỉ đọc `reads` của `nhom`. Trả nguyên trạng khi ra."""
    keep = pipeline._DOAN_KEEP[ten_doan]
    co, cu = nhom in keep, keep.get(nhom)
    keep[nhom] = reads
    try:
        yield
    finally:
        if co:
            keep[nhom] = cu
        else:
            keep.pop(nhom, None)


def _u_lai(hai_phien) -> None:
    """Ủ CẢ HAI nhánh về params mặc định, cùng một bước — engine không tất định theo LỊCH SỬ
    phiên, nên hai nhánh phải đi đúng cùng chuỗi thao tác thì phép so mới có nghĩa."""
    a = hai_phien["bat"].render(RetouchParams())
    b = _render_khong_dem(hai_phien["tat"], RetouchParams())
    assert np.array_equal(a, b), "hai nhánh lệch ngay ở params mặc định — hỏng dàn cảnh"


def _don_o(hai_phien) -> None:
    """Vứt ô của nhánh đệm-bật: lượt tiêm đã nhét một khung SAI vào đó dưới một khoá thiếu
    trường, và không test nào sau đây được thừa hưởng nó."""
    hai_phien["bat"]._portrait.clear()
    hai_phien["bat"]._geom.clear()


@pytest.mark.parametrize("ten_doan,nhom,path,gia_tri", [
    # Đoạn CHÂN DUNG khai «prefix chỉ đọc reshape.double_chin» — tiêm: khai nó KHÔNG đọc gì của
    # reshape. Đúng cái bẫy mà bản khai cảnh báo bằng chữ: kéo Double Chin thì ngấn cằm gọn lại
    # (vế `reshape.warp`, sau điểm cắt) mà vệt tối KHÔNG mờ đi (vế `skintone.submental_lift`,
    # trước điểm cắt, bị ô cũ đè). Đo trên ảnh thử: hiệu ứng 22,8/255 — không phải sai số nhìn
    # không ra.
    ("chan-dung", "reshape", "reshape.double_chin", 60.0),
    # Đoạn ĐUÔI khai keyless = crop+vignette — tiêm: thêm `sharpen` vào đó, tức khai rằng
    # đoạn đuôi không đọc thanh Làm nét. Kéo Sharpen sẽ trúng ô cũ và ảnh đứng im (hiệu ứng
    # thật 3,5/255 ở amount 60).
    ("duoi", "sharpen", "sharpen.amount", 60.0),
])
def test_tiem_bug_xoa_truong_khoi_ban_khai_thi_luoi_do(hai_phien, ten_doan, nhom, path, gia_tri):
    """Khai SAI ⇒ hai nhánh PHẢI lệch. Đây là phép thử ngược của cả file: nó chứng minh lưới
    tầng 2 thật sự nhìn thấy loại hỏng câm mà bản khai sinh ra để chặn.

    Ô phải được Ủ *TRONG* lúc tiêm, và ô cũ phải bị vứt trước: khoá đã tiêm THIẾU hẳn một ô so
    với khoá thật, nên một ô ủ từ trước lúc tiêm sẽ trượt vì lệch chiều dài — tức phép thử tự
    che mắt và báo "an toàn" cho một bản khai sai."""
    try:
        with _tiem_khai(ten_doan, nhom, ()):
            _don_o(hai_phien)
            _u_lai(hai_phien)                    # ủ lại dưới ĐÚNG khoá đã tiêm
            p = RetouchParams()
            _dat(p, path, gia_tri)
            a = hai_phien["bat"].render(p)
            b = _render_khong_dem(hai_phien["tat"], p)
        assert not np.array_equal(a, b), (
            f"tiêm bug «đoạn {ten_doan!r} không đọc {nhom!r}» mà hai nhánh vẫn TRÙNG BIT — "
            f"lưới không có răng, mọi lời khai xanh của file này đều vô giá trị")
        lech = float(np.abs(a.astype(np.float64) - b.astype(np.float64)).max()) * 255
        print(f"\nTIÊM [{ten_doan}] bỏ {nhom!r} khỏi bản khai → kéo {path}={gia_tri}: "
              f"max|Δ| = {lech:.4f}/255 (lưới ĐỎ đúng chỗ)")
    finally:
        _don_o(hai_phien)
        _u_lai(hai_phien)


def test_tiem_bug_bo_token_stray_khoi_ban_khai(hai_phien):
    """Cùng phép thử ngược, nhưng cho MẢNG NGOÀI (vế thứ hai của pha 4).

    Trước pha 4, prior tóc con xuất hiện giữa hai khung được trị bằng `self._geom.clear()` +
    `self._portrait.clear()` viết tay trong `_render_locked` — dọn TAY, tức đúng thứ mà quên
    một lần là HIT giả (bảng §1.2 đếm được năm lần quên trong bảy ngày). Nay nó là
    `TokenNgoai.stray` trong khoá của cả hai đoạn.

    Đếm trên ô ĐUÔI (`_geom`) chứ không ô chân dung, và đó là điều kiện của phép đo chứ không
    tuỳ tiện: hai lượt render CÙNG params trúng ô đuôi ngay ở cửa `apply()` và không bao giờ
    xuống tới `_stages`, nên sổ của ô chân dung đứng im và mọi khẳng định đặt lên nó đều rỗng.

    Ba mệnh đề: token đổi ⇒ MISS (thay đúng việc của `clear()` cũ) · token đứng im ⇒ HIT (thứ
    `clear()` tay không mua được: nó không biết prior có thật sự đổi hay không) · TIÊM «bỏ
    `stray` khỏi bản khai» ⇒ lượt lẽ ra MISS thành HIT, tức HIT oan.
    """
    bat = hai_phien["bat"]
    that = pipeline._cached_strayhair_subject
    prior = np.zeros(bat.bgr.shape[:2], np.float32)
    try:
        _don_o(hai_phien)
        _u_lai(hai_phien)
        h0 = bat._geom.hits
        bat.render(RetouchParams())
        assert bat._geom.hits == h0 + 1, "cùng params, cùng token mà không HIT — dàn cảnh hỏng"

        # ── Prior XUẤT HIỆN giữa hai khung, params y hệt ──────────────────────────────────
        pipeline._cached_strayhair_subject = lambda *a, **k: prior
        m0 = bat._geom.misses
        bat.render(RetouchParams())
        assert bat._geom.misses == m0 + 1, \
            "prior xuất hiện mà ô đuôi vẫn HIT — token `stray` không vào khoá (HIT oan)"
        # ...và prior GIỮ NGUYÊN object thì thôi trượt: token là băm/nhận-dạng của CHÍNH mảng
        # đó, không phải một cờ «có ai đó đụng vào».
        h1 = bat._geom.hits
        bat.render(RetouchParams())
        assert bat._geom.hits == h1 + 1, "prior không đổi mà vẫn MISS — token không ổn định"

        # ── TIÊM: bản khai đoạn đuôi không còn khai `stray` ───────────────────────────────
        spec_cu = pipeline.DOAN_GEOM
        pipeline.DOAN_GEOM = dataclasses.replace(spec_cu, mang_ngoai=())
        pipeline._DOAN[spec_cu.ten] = pipeline.DOAN_GEOM
        try:
            bat.render(RetouchParams())          # ủ lại dưới khoá ĐÃ TIÊM (thiếu ô token)
            bat.render(RetouchParams())
            h2 = bat._geom.hits
            pipeline._cached_strayhair_subject = that      # prior BIẾN MẤT
            bat.render(RetouchParams())
            assert bat._geom.hits == h2 + 1, (
                "tiêm «bỏ stray khỏi mang_ngoai» mà ô vẫn MISS — phép thử ngược không có răng: "
                "nghĩa là lượt MISS ở trên không phải do token")
            print("\nTIÊM [duoi] bỏ 'stray' khỏi mang_ngoai → prior biến mất giữa hai khung "
                  "mà ô vẫn HIT (HIT OAN — đúng bệnh 52c6a93)")
        finally:
            pipeline.DOAN_GEOM = spec_cu
            pipeline._DOAN[spec_cu.ten] = spec_cu
    finally:
        pipeline._cached_strayhair_subject = that
        bat._frame_cache.pop(pipeline._STRAYHAIR_SUBJECT_KEY, None)
        bat._frame_cache.pop(pipeline._STRAYHAIR_SUBJECT_TAG_KEY, None)
        _don_o(hai_phien)
        _u_lai(hai_phien)


# =================================================================================================
# TRẢ NỢ SỔ — source_revision khi Ổ RÚT DÂY
# =================================================================================================


def test_source_revision_o_rut_day_khong_nem(tmp_path, monkeypatch):
    """Ổ mạng rút dây giữa buổi: `os.stat` ném `OSError`. Hợp đồng của `source_revision` là trả
    `()` chứ không ném — một FileNotFoundError bay ra từ `session_for` là "app sập" thay vì
    "ảnh tạm không refresh được". Và phiên ĐANG MỞ phải render tiếp được như thường.

    "Đang mở" theo đúng nghĩa của lỗ ③: phiên vừa được `session_for` TRAO RA, còn ghim, chưa
    render — cửa sổ mà app prefetch hay đứng. Rút dây lúc đó, `check_source` thấy mốc đổi
    (số thật → `()`) thì được phép vô hiệu, nhưng phiên đang cầm KHÔNG được đổ ruột (ghim giữ
    lại) và mọi lượt sau `()` so bằng chính nó nên không vô hiệu thêm lần nào nữa."""
    anh = tmp_path / "o_mang.jpg"
    rng = np.random.default_rng(7)
    nhieu = np.clip(rng.normal(120, 12.0, (240, 320, 3)), 0, 255).astype(np.uint8)
    assert cv2.imwrite(str(anh), nhieu, [cv2.IMWRITE_JPEG_QUALITY, 95])

    s = pipeline.session_for(anh, 256)           # trao ra, CÒN GHIM, chưa render
    kho = s.bgr.shape
    assert kho[0] > 1 and kho[1] > 1

    that = os.stat

    def stat_dut_day(path, *a, **k):
        # Chỉ "rút dây" đúng file này — os.stat còn phục vụ cả phần còn lại của tiến trình.
        if str(path) == str(anh):
            raise OSError(6, "Device not configured", str(path))
        return that(path, *a, **k)

    monkeypatch.setattr(pipeline.os, "stat", stat_dut_day)

    assert pipeline.source_revision(anh) == (), "stat hỏng phải trả (), không được ném"
    # `check_source` thấy mốc đổi thì vô hiệu — được phép, miễn KHÔNG ném ra ngoài...
    pipeline.check_source(anh)
    # ...và từ đó `()` so bằng chính nó: lượt sau trả () êm, không vô hiệu thêm.
    assert pipeline.check_source(anh) == ()
    assert s.bgr.shape == kho, "phiên đang ghim bị lượt vô hiệu đổ ruột"
    ra = s.render(RetouchParams())               # phiên đang cầm vẫn phải sống
    assert ra.shape == kho, f"render sau khi ổ rút dây trả khổ sai: {ra.shape}"

    monkeypatch.undo()
    pipeline.invalidate_faces(str(anh))          # dọn dấu chân: không để phiên/mốc rơi sang test khác


# ── CHẠY THẲNG BẰNG `python tests/test_cache_key_fields.py` ───────────────────────────────────────
# VÌ SAO PHẢI CÓ KHỐI NÀY: `tests/run_all.py` gom cả bộ bằng cách chạy `python <file>` và chỉ tin
# vào exit code. File này viết theo lối pytest (fixture + parametrize, không có hàm `main()`), nên
# chạy thẳng thì Python chỉ ĐỊNH NGHĨA 11 hàm test rồi thoát 0: không một assert nào chạy, và
# run_all báo XANH kể cả khi khoá đệm bỏ sót một trường — đúng loại lỗi mà cả file này sinh ra để
# bắt.
# Một phép thử không thể trượt còn tệ hơn không có phép thử — nó nói dối. Lưới canh
# `retouch/pipeline.py` (khoá đệm sinh từ bản khai).
# Uỷ nhiệm cho `pytest.main` thay vì chép tay một runner: chép tay là phải tự diễn giải fixture và
# parametrize, tức nuôi một bộ chạy thứ hai lệch dần khỏi bộ thật.
if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
