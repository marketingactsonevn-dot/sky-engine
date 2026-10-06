# -*- coding: utf-8 -*-
"""
DÂY NÚM APP ↔ ENGINE — mọi nhóm của `RetouchParams` phải
có mặt trên dây phía app, và ngược lại.

    engine/.venv/bin/python engine/tests/test_param_wiring.py

=================================================================================================
VÌ SAO CÓ FILE NÀY
=================================================================================================
Ngày 04/09 hai nhóm mới `light` (5 thanh Ánh sáng 3D) và `restore` (2 thanh Phục hồi chi tiết) vào
`params.py` và vào `PortraitPanel.tsx` — mà KHÔNG vào `RetouchParams`/`PARAM_GROUPS`/`TEMPLATE` của
`app/src/lib/types.ts`. `toPlainParams` chỉ chép những nhóm có tên trong `PARAM_GROUPS`, nên bảy
thanh kéo được, lưu được, và engine chưa từng nhận một giá trị. Hai gate engine (`check:relight` 25
phép, `check:facerestore` 33 phép) xanh suốt vì chúng gọi thẳng module.

Đây là bản sao thứ N của lỗi «thanh trượt câm» đã ghi ở `BlemishParams.stray_hair` (09/08) và
`MakeupParams` (31/07) — lần này rụng CẢ NHÓM. Cái thiếu là một máy canh đứng GIỮA hai bên: file
này đọc `types.ts` bằng regex (không cần Node) và so với `fields(RetouchParams)`. Vế phía app (một
cú `writeParam` sống sót qua `toPlainParams`) nằm ở `check:retouch` §RT-LIGHT.

NGOẠI LỆ PHẢI KHAI TÊN KÈM LÝ DO (`NGOAI_LE`), không phải một danh sách trắng ngầm.
"""
from __future__ import annotations

import re
import sys
from dataclasses import fields, is_dataclass
from pathlib import Path
from typing import get_type_hints

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch.params import MakeupGroups, RetouchParams  # noqa: E402

TYPES_TS = ROOT / "app" / "src" / "lib" / "types.ts"

#: Nhóm engine CỐ Ý không đi qua `toPlainParams` — mỗi tên một lý do kiểm được.
NGOAI_LE = {
    # Nội dung thiết kế sống ở `useDesignStore` (layer, ảnh, chữ) và được ghép lúc XUẤT theo đường
    # riêng; `types.ts` nói thẳng điều đó ở khối `SECTION_SCOPE` («design — KHÔNG nằm trong cây
    # RetouchParams»).
    "design": "useDesignStore + ghép lúc xuất, không phải thanh trượt",
}
#: Trường lá CỐ Ý không nằm trong TEMPLATE — mỗi cái một lý do kiểm được.
NGOAI_LE_TRUONG = {
    # `healing.py` nói thẳng: «cỡ cọ ĐANG chọn (thuộc về UI nhưng lưu cùng preset)». Phía app cỡ cọ
    # sống ở `useHealStore` và đi theo TỪNG NÉT (`strokes[i].radius`); engine không đọc trường này
    # để vá. Không phải thanh trượt câm — không có thanh nào ghi vào nó.
    ("heal", "brush_radius"): "cỡ cọ đang chọn sống ở useHealStore, engine vá theo radius từng nét",
}
#: Ba trường gốc không phải nhóm. `pipeline_version` (CORE-01b, 19/09): phiên bản ngữ nghĩa xử lý —
#: đổi PIXEL (thứ tự chuỗi), nên nó phải lên dây như hai trường kia; phép [5] canh điều đó.
_GOC = {"subject", "master_amount", "pipeline_version"}

OK = 0
HONG = 0


def ket(ten: str, dat: bool, chi_tiet: str = "") -> None:
    global OK, HONG
    if dat:
        OK += 1
        print(f"  ✓ {ten}" + (f" — {chi_tiet}" if chi_tiet else ""))
    else:
        HONG += 1
        print(f"  ✗ {ten}" + (f" — {chi_tiet}" if chi_tiet else ""))


def _param_groups_ts(src: str) -> list[str]:
    m = re.search(r"export const PARAM_GROUPS = \[(.*?)\] as const;", src, re.S)
    assert m, "types.ts: không tìm thấy PARAM_GROUPS"
    body = re.sub(r"//[^\n]*", "", m.group(1))
    return re.findall(r"'([a-z_]+)'", body)


def _template_ts(src: str) -> str:
    # `const TEMPLATE: RetouchParams = {` — KHÔNG export (đi ra qua `defaultParams()`), nên regex
    # không được đòi chữ `export`; kết ở `};` đầu dòng đầu tiên sau đó.
    m = re.search(r"\nconst TEMPLATE: RetouchParams = \{\n(.*?)\n\};", src, re.S)
    assert m, "types.ts: không tìm thấy TEMPLATE"
    # Thêm `\n` đầu để khối đầu tiên (`levels`) cũng khớp regex «đầu dòng» như mọi khối khác.
    return "\n" + m.group(1)


def main() -> int:
    src = TYPES_TS.read_text(encoding="utf-8")
    ts_groups = _param_groups_ts(src)
    tpl = _template_ts(src)
    hints = get_type_hints(RetouchParams)
    engine_groups = [f.name for f in fields(RetouchParams) if f.name not in _GOC]

    print("[1] Nhóm engine ↔ PARAM_GROUPS")
    thieu = [g for g in engine_groups if g not in ts_groups and g not in NGOAI_LE]
    ket("mọi nhóm của RetouchParams có tên trong PARAM_GROUPS", not thieu,
        ", ".join(thieu) if thieu else f"{len(engine_groups)} nhóm, {len(NGOAI_LE)} ngoại lệ có lý do")
    thua = [g for g in ts_groups if g not in engine_groups]
    ket("PARAM_GROUPS không có nhóm nào engine không biết", not thua, ", ".join(thua) or "sạch")
    ket("ngoại lệ vẫn là nhóm THẬT của engine (không phải tên đã xoá)",
        all(g in engine_groups for g in NGOAI_LE), ", ".join(NGOAI_LE))

    print("[2] TEMPLATE có khối cho từng nhóm, và từng trường lá")
    for g in engine_groups:
        if g in NGOAI_LE:
            continue
        co_khoi = re.search(rf"\n  {g}: \{{", tpl) is not None
        ket(f"TEMPLATE.{g} có mặt", co_khoi)
        typ = hints[g]
        if not co_khoi or not is_dataclass(typ):
            continue
        # Tên trường phải xuất hiện dạng `<tên>:` (khoá object) đâu đó trong TEMPLATE — nhiều
        # nhóm viết cả khối trên MỘT dòng (`tone: { unify_face: 0, … }`), nên không đòi xuống dòng.
        # Đây là phép canh «rụng cả trường», không phải phép canh vị trí — vị trí do tsc lo.
        thieu_truong = [f.name for f in fields(typ)
                        if (g, f.name) not in NGOAI_LE_TRUONG
                        and re.search(rf"(?<![\w.]){re.escape(f.name)}:", tpl) is None]
        ket(f"TEMPLATE.{g} có đủ {len(fields(typ))} trường", not thieu_truong,
            ", ".join(thieu_truong) if thieu_truong else "")

    print("[3] Mười nhóm makeup (kể cả nhóm thứ mười `eyeliner`) có khối trong TEMPLATE.makeup")
    for f in fields(MakeupGroups):
        if f.name == "enabled":
            continue
        ket(f"TEMPLATE.makeup.{f.name}", re.search(rf"\n    {f.name}: \{{", tpl) is not None)

    print("[4] Đối chứng âm — máy canh không tự xanh")
    ket("một nhóm bịa không có trong TEMPLATE", re.search(r"\n  bia_dat: \{", tpl) is None)

    print("[5] Trường GỐC (không phải nhóm) có trong TEMPLATE và lên dây qua toPlainParams")
    goc_engine = [f.name for f in fields(RetouchParams) if f.name in _GOC]
    ket("mọi tên trong _GOC là trường THẬT của RetouchParams", sorted(goc_engine) == sorted(_GOC),
        ", ".join(sorted(set(_GOC) - set(goc_engine))) or "đủ")
    m_plain = re.search(r"export function toPlainParams\(.*?\n\}\n", src, re.S)
    ket("tìm thấy thân toPlainParams", m_plain is not None)
    than = m_plain.group(0) if m_plain else ""
    for ten in sorted(_GOC):
        ket(f"TEMPLATE.{ten} có mặt", re.search(rf"\n  {ten}: ", tpl) is not None)
        ket(f"toPlainParams chép {ten} lên dây", re.search(rf"out\.{ten} = ", than) is not None)

    print(f"\n{OK} ✓ · {HONG} ✗ — {OK + HONG} phép")
    return 1 if HONG else 0


if __name__ == "__main__":
    sys.exit(main())
