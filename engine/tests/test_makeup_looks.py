"""
BA «LOOK» TRANG ĐIỂM MỘT CHẠM (mục S6-look, 08/09) — máy canh phía ENGINE.

Chạy độc lập, không cần pytest:

    engine/.venv/bin/python engine/tests/test_makeup_looks.py

Xuất thêm 9 khung so sánh cho Boss nhìn mắt (3 ảnh × 3 look), ghi vào `tmp/look-s6/`:

    SKY_LOOK_ANH=1 engine/.venv/bin/python engine/tests/test_makeup_looks.py

=================================================================================================
VÌ SAO CÓ FILE NÀY — VÀ NÓ KHÔNG CHỨNG MINH ĐƯỢC CÁI GÌ
=================================================================================================
A look is a TABLE OF NUMBERS, and the numbers are aesthetic. This file CANNOT prove that «Tự nhiên»
(Natural) looks natural — that is Boss's eye, and the 9 comparison frames above exist for exactly
that. The current numbers were rebuilt from scratch; the originally approved set was lost with the
deleted makeup spec.

Cái file này chứng minh được là bốn chuyện CƠ HỌC, mỗi chuyện đều đã có tiền lệ hỏng trong repo:

  1. BỘ SỐ CỦA APP ĐI TỚI ĐƯỢC ẢNH. Bài học `lip_flakes`: hàm con xanh mà thanh trượt câm vì
     không ai gọi nó trong pipeline. Nên mọi phép ở đây đi qua `pipeline.apply` THẬT trên ẢNH
     THẬT, với đúng bộ số mà app đang bấm.
  2. HAI PHÍA KHÔNG TRÔI KHỎI NHAU. File này KHÔNG chép một con số nào — nó đọc thẳng
     `app/src/lib/looks.makeup.json`, đúng file mà app import. Chép số sang đây là hình dạng của
     lỗi đã trả giá 31/07 và được ghi lại trong `MakeupGroups` bên `params.py`.
  3. CÔNG TẮC VẪN LÀ CÔNG TẮC. `makeup.enabled = False` + một look đậm nhất phải ra ảnh TRÙNG
     BIT với ảnh gốc. Đây là PHÉP ĐỎ của bộ này: bỏ kiểm tra công tắc trong pipeline thì look vẫn
     vẽ, và phép này bắt được ngay.
  4. BA BẬC ĐÚNG LÀ BA BẬC — đo trên pixel, không đo trên bảng số. Cộng số trong bảng thì hai bộ
     số chép nhầm nhau vẫn có thể cho tổng tăng dần; đo Δ trung bình của ảnh thì không.

MỖI PHÉP CÓ ĐỐI CHỨNG. «Khác 0» đứng một mình không chứng minh được gì — `from_dict` bỏ khoá lạ
IM LẶNG, nên một bảng số gõ sai hoàn toàn vẫn cho ra ảnh «có đổi» nhờ vài khoá đúng còn lại.

=================================================================================================
BẢY PHÉP
=================================================================================================
  1 · CẤU TRÚC: đủ ba look · cùng một bộ khoá · không khoá nào chạm `enabled`/`hair`/`lens`/
      `faces` (bản engine của luật đã ghi ở `looks.makeup.ts`; hai phía cùng canh vì file .json
      nằm giữa).
  2 · MỖI LOOK ĐỔI ẢNH THẬT trên cả ba ảnh demo — và ĐỐI CHỨNG: cùng đường ấy với bảng số RỖNG
      cho ra ảnh trùng bit.
  3 · PHÉP ĐỎ · `enabled = False` + look «Dạ tiệc» ⇒ ĐÚNG 0 pixel đổi.
  4 · BA BẬC TĂNG DẦN trên pixel: Δ trung bình natural < office < evening.
  5 · LOOK KHÔNG PHẢI «KÉO HẾT CỠ»: look đậm nhất vẫn nhẹ hơn hẳn bộ mọi-thanh-100. Một look mà
      bằng đúng mức trần thì nó không còn là một lựa chọn, nó là cái nút Max.
  6 · LOOK KHÔNG NUỐT NHUỘM TÓC: (look + tóc 100) khác (look) — bảng look cố ý không có khoá tóc,
      và pipeline phải tôn trọng điều đó. ĐỐI CHỨNG: (look + tóc 0) trùng bit với (look).
  7 · ĐƯỜNG PER-FACE: bộ số look đặt vào `faces[0]` đi tới ảnh. ĐỐI CHỨNG: cùng bộ ấy đặt cho một
      `index` không có mặt nào ⇒ 0 pixel đổi.
"""
from __future__ import annotations

import json
import os
import sys
import traceback
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, landmarks, pipeline, tuning  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"
IMGS = ("demo_train_1.JPG", "demo_train_19.JPG", "demo_train_33.JPG")
LONG_EDGE = 900

#: NGUỒN SỐ DUY NHẤT — đúng file mà `app/src/lib/looks.makeup.ts` import. Không chép số vào đây.
LOOKS_JSON = ROOT / "app" / "src" / "lib" / "looks.makeup.json"

#: Bốn nhánh mà không look nào được phép ghi vào. Bản engine của `MAKEUP_LOOK_CAM` bên app —
#: hai bản vì hai ngôn ngữ không dùng chung hằng được, và file .json nằm GIỮA hai bản nên bất kỳ
#: ai phá luật cũng bị một trong hai bên bắt.
CAM = ("makeup.enabled", "makeup.hair.", "makeup.lens.", "makeup.faces")

_T = tuning.EngineTuning()
_FX: dict = {}
_CACHE: dict = {}


def _looks() -> list[dict]:
    return json.loads(LOOKS_JSON.read_text(encoding="utf-8"))["looks"]


def _nested(values: dict) -> dict:
    """Bảng PHẲNG `"makeup.lips.amount" → 18` của app → dict lồng mà `from_dict` đọc được.

    Bỏ tiền tố `makeup.` chứ không giữ: `RetouchParams.from_dict` nhận `{"makeup": {...}}`, tức
    phần bên trong đã ở trong nhóm makeup rồi. Giữ tiền tố là ghi vào khoá `makeup.makeup.lips` —
    và `from_dict` BỎ KHOÁ LẠ IM LẶNG, nên lỗi ấy sẽ ra một bộ số rỗng mà không một dòng lỗi nào.
    """
    out: dict = {}
    for path, value in values.items():
        assert path.startswith("makeup."), f"khoá không mang tiền tố makeup.: {path}"
        node = out
        parts = path.split(".")[1:]
        for seg in parts[:-1]:
            node = node.setdefault(seg, {})
        node[parts[-1]] = value
    return out


def _fx(name: str):
    if name not in _FX:
        src = core.imread(str(DEMO / name))
        h, w = src.shape[:2]
        sc = LONG_EDGE / max(h, w)
        if sc < 1.0:
            src = cv2.resize(src, (int(round(w * sc)), int(round(h * sc))),
                             interpolation=cv2.INTER_AREA)
        faces = landmarks.detect(src)
        assert faces, f"{name}: không dò được mặt"
        _FX[name] = (src, faces)
    return _FX[name]


def _render(name: str, makeup_dict: dict) -> np.ndarray:
    key = (name, json.dumps(makeup_dict, sort_keys=True))
    if key not in _CACHE:
        bgr, faces = _fx(name)
        p = RetouchParams.from_dict({"makeup": makeup_dict} if makeup_dict else {})
        _CACHE[key] = pipeline.apply(bgr, p, _T, faces=list(faces))
    return _CACHE[key]


def _delta(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    return np.abs(a.astype(np.float32) - b.astype(np.float32)).max(axis=2) * 255.0


def _look(look_id: str) -> dict:
    for l in _looks():
        if l["id"] == look_id:
            return _nested(l["values"])
    raise AssertionError(f"không có look «{look_id}» trong {LOOKS_JSON.name}")


# --------------------------------------------------------------------------------------


def test_1_cau_truc():
    looks = _looks()
    assert len(looks) == 3, f"phải đủ ba look, đang có {len(looks)}"
    assert [l["id"] for l in looks] == ["natural", "office", "evening"], \
        f"ba mã sai hoặc sai thứ tự: {[l['id'] for l in looks]}"
    chuan = sorted(looks[0]["values"])
    for l in looks:
        assert sorted(l["values"]) == chuan, f"{l['id']}: bộ khoá lệch khỏi {looks[0]['id']}"
        assert len(l["values"]) >= 6, f"{l['id']}: chỉ {len(l['values'])} khoá"
        for path in l["values"]:
            for c in CAM:
                vi_pham = path.startswith(c) if c.endswith(".") else (path == c or path.startswith(c + "."))
                assert not vi_pham, f"{l['id']}: khoá «{path}» chạm nhánh cấm «{c}»"


def test_2_moi_look_doi_anh_that():
    for name in IMGS:
        base = _render(name, {})
        # ĐỐI CHỨNG: bảng số rỗng đi qua ĐÚNG đường ấy phải cho ảnh trùng bit.
        assert np.array_equal(base, _render(name, {"lips": {"amount": 0}})), \
            f"{name}: bảng số rỗng đã đổi pixel — máy đo hỏng, mọi số dưới đây vô nghĩa"
        for l in _looks():
            d = _delta(base, _render(name, _look(l["id"])))
            n = int((d > 0).sum())
            assert n > 0, f"{name}/{l['id']}: look không đổi một pixel nào"
            assert float(d.max()) >= 3.0, \
                f"{name}/{l['id']}: đổi mà không nhìn thấy — đỉnh Δ chỉ {float(d.max()):.2f}/255"


def test_3_cong_tac_tat_thi_look_cam_hoan_toan():
    """PHÉP ĐỎ của bộ này — xem khối ghi chú đầu file, mục 3."""
    for name in IMGS:
        base = _render(name, {})
        tat = dict(_look("evening"))
        tat["enabled"] = False
        ra = _render(name, tat)
        d = _delta(base, ra)
        assert np.array_equal(base, ra), \
            f"{name}: công tắc TẮT mà look «Dạ tiệc» vẫn vẽ — {int((d > 0).sum())} px, đỉnh {float(d.max()):.2f}/255"


def test_4_ba_bac_tang_dan_tren_pixel():
    for name in IMGS:
        base = _render(name, {})
        d = {l["id"]: float(_delta(base, _render(name, _look(l["id"]))).mean()) for l in _looks()}
        assert 0.0 < d["natural"] < d["office"] < d["evening"], \
            f"{name}: ba bậc không tăng dần — natural {d['natural']:.4f} · office {d['office']:.4f} · evening {d['evening']:.4f}"


def test_5_look_dam_nhat_van_nhe_hon_keo_het_co():
    het_co = {
        "lips": {"amount": 100}, "blush": {"amount_l": 100, "amount_r": 100},
        "eyeshadow": {"amount_l": 100, "amount_r": 100}, "brow": {"amount": 100},
        "highlight": {"amount": 100}, "contour": {"amount": 100},
        "mascara": {"amount_l": 100, "amount_r": 100},
        "eyeliner": {"amount_l": 100, "amount_r": 100},
    }
    for name in IMGS[:2]:
        base = _render(name, {})
        toi_da = float(_delta(base, _render(name, het_co)).mean())
        toi = float(_delta(base, _render(name, _look("evening"))).mean())
        assert 0.0 < toi < toi_da * 0.85, \
            f"{name}: «Dạ tiệc» ({toi:.4f}) không nhẹ hơn hẳn mức trần ({toi_da:.4f}) — look đang là cái nút Max"


def test_6_look_khong_nuot_nhuom_toc():
    for name in IMGS[:2]:
        chi_look = _render(name, _look("office"))
        # ĐỐI CHỨNG: thêm khoá tóc với biên độ 0 phải trùng bit — nếu không thì phép dưới vô nghĩa.
        them_0 = dict(_look("office")); them_0["hair"] = {"amount": 0}
        assert np.array_equal(chi_look, _render(name, them_0)), \
            f"{name}: thêm khoá tóc = 0 đã đổi pixel — máy đo hỏng"
        them_100 = dict(_look("office")); them_100["hair"] = {"amount": 100}
        d = _delta(chi_look, _render(name, them_100))
        assert int((d > 0).sum()) > 0, f"{name}: look nuốt mất nhuộm tóc"


def test_7_duong_per_face():
    for name in IMGS[:1]:
        base = _render(name, {})
        bo = _look("evening")
        ra = _render(name, {"faces": [dict(bo, index=0)]})
        d = _delta(base, ra)
        assert int((d > 0).sum()) > 0, f"{name}: bộ look đặt vào faces[0] không tới được ảnh"
        # ĐỐI CHỨNG: cùng bộ ấy cho một mặt KHÔNG TỒN TẠI ⇒ ảnh trùng bit.
        ma = _render(name, {"faces": [dict(bo, index=99)]})
        assert np.array_equal(base, ma), f"{name}: bộ riêng của mặt index=99 vẫn vẽ lên ảnh"


# --------------------------------------------------------------------------------------


def _xuat_anh_cho_boss() -> None:
    """9 khung TRƯỚC|SAU (3 ảnh × 3 look) — thứ duy nhất trả lời được «trông có đẹp không».

    Không chạy trong lượt gate bình thường: nó ghi ra đĩa và tốn thêm ~3 s, mà một cổng thì phải
    rẻ để người ta còn chạy. Bật bằng `SKY_LOOK_ANH=1`.
    """
    out = ROOT / "tmp" / "look-s6"
    out.mkdir(parents=True, exist_ok=True)
    for name in IMGS:
        base = _render(name, {})
        for l in _looks():
            sau = _render(name, _look(l["id"]))
            # `pipeline.apply` trả float32 0..1 (chính vì thế `_delta` mới nhân 255). Ghi thẳng
            # mảng ấy ra .jpg cho ra một tấm ĐEN THUI mà không một dòng lỗi nào — đã dính đúng
            # cái bẫy ấy lúc dựng file này, nên `to_u8` là bắt buộc, không phải cho gọn.
            vach = np.full((base.shape[0], 6, 3), 255, np.uint8)
            ghep = np.hstack([core.to_u8(base), vach, core.to_u8(sau)])
            f = out / f"{Path(name).stem}__{l['id']}.jpg"
            cv2.imwrite(str(f), ghep, [int(cv2.IMWRITE_JPEG_QUALITY), 92])
            print(f"  [ảnh] {f.relative_to(ROOT)} — trái TRƯỚC · phải SAU")


def main() -> int:
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    ok = hong = 0
    for t in tests:
        try:
            t()
            ok += 1
            print(f"  ✓ {t.__name__}")
        except Exception:  # noqa: BLE001
            hong += 1
            print(f"  ✗ {t.__name__}\n{traceback.format_exc()}")

    # Số đo để BÁO CÁO, không phải phép xét — đây là bảng Boss đọc khi gật/lắc bộ số.
    for name in IMGS:
        base = _render(name, {})
        cot = []
        for l in _looks():
            d = _delta(base, _render(name, _look(l["id"])))
            cot.append(f"{l['id']}: {int((d > 0).sum())} px · đỉnh {float(d.max()):.1f} · TB {float(d.mean()):.3f}")
        print(f"  [i] {name} — " + " | ".join(cot))

    if os.environ.get("SKY_LOOK_ANH"):
        _xuat_anh_cho_boss()

    print(f"\n{ok} ✓ · {hong} ✗ — {ok + hong} phép")
    return 1 if hong else 0


if __name__ == "__main__":
    sys.exit(main())
