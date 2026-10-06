# -*- coding: utf-8 -*-
"""
LỊCH SỬ CẤU HÌNH CHỈ-GHI-THÊM — preset từng tab và `tuning.json` (HM-KT-19).

=================================================================================================
VÌ SAO CÓ FILE NÀY
=================================================================================================
Trước file này, `POST /presets` cùng tên là GHI ĐÈ (đúng hợp đồng, xem `_presets_post`) và
`PUT /tuning` thay nguyên `tuning.json`. Cả hai đều là một cú ghi KHÔNG ĐƯỜNG LUI: Boss chỉnh
preset da lỡ tay rồi bấm Lưu đè, bản hôm qua mất hẳn — nó không nằm trong ngăn Hoàn tác của ảnh
(preset là file trên đĩa), và thư mục `presets/` không có bản sao nào khác.

Nay mỗi lần ghi mà CÓ KHOÁ ĐỔI thì nối MỘT dòng JSONL vào sổ của vật ấy:

    {"ban": 7, "luc": "2026-09-24T10:12:03", "nguon": "luu", "tuBan": null,
     "khoaDoi": ["color.temperature", …], "truoc": {<chỉ các khoá đổi>}, "sau": {<trọn bảng>}}

«Quay lại bản k» = GHI MỘT BẢN MỚI mang nội dung `sau` của bản k (`nguon: "quay-lai"`,
`tuBan: k`). Bản đang dùng lúc bấm quay lại vẫn nằm nguyên trong sổ — quay lại là một bước tiến,
không phải một lần xoá. Dòng đã ghi KHÔNG BAO GIỜ bị sửa.

Tham khảo Paperclip (MIT, © 2025 Paperclip AI) `server/src/services/agents.ts:763-779` (chỉ ghi
bản sửa khi `changedKeys` khác rỗng) và `:1126-1149` (rollback = cập nhật mới mang
`rolledBackFromRevisionId`). Nguồn dùng bảng DB; SKY không có DB nên một file JSONL mỗi vật.

=================================================================================================
BA LUẬT, MỖI LUẬT MỘT LÝ DO
=================================================================================================
  · KHÔNG ĐỔI KHOÁ NÀO ⇒ KHÔNG GHI DÒNG. Bấm Lưu lại đúng preset đang có (hay debounce của
    Trung tâm cấu hình bắn một lượt PUT không đổi gì) mà cũng đẻ dòng thì sổ đầy những bản
    giống hệt nhau, và danh sách «Quay lại» thành một cột ồn.
  · DÒNG ĐẦU TIÊN CỦA MỘT SỔ LÀ BẢN «GỐC». Lần ghi đầu sau khi có tính năng này, trạng thái
    TRƯỚC đó (preset đã lưu từ tuần trước, `tuning.json` đang chạy) được chụp thành bản 1 rồi
    mới tới bản sửa. Thiếu nó thì đúng cú lỡ tay ĐẦU TIÊN — cú Boss cần gỡ nhất — lại là cú
    duy nhất không quay về được.
  · SỐ BẢN CHỈ TĂNG. `ban` = bản cuối + 1, kể cả sau khi cắt đầu sổ vì chạm trần: «bản 12» nói
    trên màn hôm qua vẫn là bản 12 hôm nay, không bị đánh số lại.

TRẦN: `TRAN_DONG` dòng VÀ `TRAN_BYTE` byte mỗi sổ. Vượt trần thì bỏ các dòng CŨ NHẤT, cắt về
3/4 trần (ghi qua `ghi_ben` — tạm, ép đĩa, đổi tên; không bao giờ để sổ nửa vời); dòng còn lại giữ nguyên từng
byte. Mỗi dòng mang trọn `sau` nên dòng nào còn trong sổ cũng quay lại được. Giao diện nói «giữ tối
đa {n} bản gần nhất» với n = trần: sổ luôn có ÍT NHẤT 3/4 trần bản (khi đã từng đầy) và không bao
giờ quá trần.

KHOÁ GHI: `KHOA` là RLock cấp tiến trình — engine là MỘT tiến trình `ThreadingHTTPServer`, hai
request lưu cùng lúc chạy trên hai luồng. Người gọi giữ khoá bao cả «đọc bản trước → ghi file
thật → nối sổ» để hai lượt lưu chen nhau không ghi `truoc` sai.

Nơi sổ nằm (quyết ở `service.py`, không ở đây): `presets/.lich-su/<tab>/<tên file>.jsonl` (đi
theo thư mục preset — chép `presets/` sang máy khác là mang cả lịch sử) và
`tuning.lich-su.jsonl` cạnh `tuning.json`. Cả hai đều trong vùng CẤM XOÁ của `dondep.rs`.
"""
from __future__ import annotations

import json
import threading
import time
from pathlib import Path
from typing import Any

from retouch.ghi_ben import ghi_ben   # thuần stdlib — cùng cửa ghi bền với `so_lo_xuat`

#: Trần số dòng mỗi sổ. Trung tâm cấu hình debounce một lượt PUT cho mỗi cú thả chuột, nên 200
#: là vài tuần chỉnh núm thường ngày; một preset thì cả năm cũng hiếm khi lưu đè 200 lần.
TRAN_DONG = 200
#: Trần byte mỗi sổ. `tuning.json` đo 24/09 là 6 460 byte ⇒ 200 dòng ≈ 1,3 MB; preset lớn nhất
#: được phép là 1 MB (`PRESET_MAX_BYTES`) — trần byte chặn đúng ca ấy khỏi phình 200 MB.
TRAN_BYTE = 4 * 1024 * 1024
#: Chạm trần thì cắt về 3/4 trần chứ không về đúng trần: cắt-đúng-trần là MỖI lần lưu sau đó đều
#: ghi lại cả sổ (1,3 MB với tuning) — đo 24/09: PUT /tuning 4 → 13 ms. Cắt về 3/4 thì một lần
#: ghi lại mỗi ¼ trần lượt lưu; các lượt giữa chỉ nối một dòng.
TY_LE_GIU_KHI_CAT = 0.75

#: Năm nguồn của một dòng. Giao diện dịch từng cái ra câu người đọc.
NGUON = ("goc", "luu", "quay-lai", "xoa", "dat-lai")

KHOA = threading.RLock()


def _chuan(v: Any) -> str:
    """So giá trị bằng JSON chuẩn hoá: `True == 1` trong Python nhưng là hai giá trị khác nhau
    trong preset (công tắc bật ≠ thanh trượt bằng 1), và `json.dumps` phân biệt được."""
    return json.dumps(v, ensure_ascii=False, sort_keys=True, allow_nan=False)


def _khac(x: Any, y: Any) -> bool:
    # Lối tắt cho ca thường (cùng kiểu vô hướng): `!=` trần. Khác kiểu hoặc list/dict thì so JSON
    # chuẩn hoá — đó là chỗ `True`/`1` và `[1, True]`/`[1, 1]` lẫn nhau.
    if type(x) is type(y) and not isinstance(x, (list, dict, tuple)):
        return x != y
    return _chuan(x) != _chuan(y)


def khoa_doi(truoc: dict | None, sau: dict | None) -> list[str]:
    """Các khoá có giá trị khác nhau (kể cả khoá chỉ có ở một bên), xếp theo tên."""
    a = truoc or {}
    b = sau or {}
    return [k for k in sorted(set(a) | set(b))
            if k not in a or k not in b or _khac(a[k], b[k])]


def cung_noi_dung(a: dict | None, b: dict | None) -> bool:
    return a is not None and b is not None and _chuan(a) == _chuan(b)


def doc(duong: Path) -> list[dict]:
    """Mọi dòng đọc được, cũ → mới. Dòng hỏng (sửa tay sai cú pháp, ghi dở lúc mất điện) bị BỎ
    QUA chứ không làm cả sổ trả lỗi — mất một bản còn hơn mất cả lịch sử."""
    try:
        raw = duong.read_bytes()
    except OSError:
        return []
    out: list[dict] = []
    for dong in raw.splitlines():
        if not dong.strip():
            continue
        try:
            rec = json.loads(dong)
        except ValueError:
            continue
        if isinstance(rec, dict) and isinstance(rec.get("ban"), int):
            out.append(rec)
    return out


def lay_ban(duong: Path, ban: int) -> dict | None:
    for rec in doc(duong):
        if rec["ban"] == ban:
            return rec
    return None


def _dong(rec: dict) -> bytes:
    return (json.dumps(rec, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n").encode("utf-8")


def ghi(duong: Path, *, truoc: dict | None, sau: dict | None, nguon: str,
        tu_ban: int | None = None, them: dict | None = None) -> dict | None:
    """
    Nối một dòng nếu `truoc` → `sau` có khoá đổi. Trả dòng vừa ghi (không kèm `truoc`/`sau`),
    hoặc `None` khi không đổi gì. `them` là trường riêng của loại vật (preset: `ten`).

    `sau is None` = vật bị xoá (dòng `xoa`, không quay lại ĐƯỢC vào dòng đó — quay lại bản
    trước nó thì được).
    """
    if nguon not in NGUON:
        raise ValueError(f"nguồn lịch sử lạ: {nguon!r}")
    with KHOA:
        doi = khoa_doi(truoc, sau)
        # Xoá một preset rỗng vẫn phải để lại dấu; ngoài ca đó, không đổi = không ghi.
        if not doi and not (nguon == "xoa" and truoc is not None):
            return None
        # ĐƯỜNG GHI KHÔNG PARSE CẢ SỔ: chỉ cần số dòng + số bản cuối. Parse 200 dòng × 6 KB mỗi
        # lượt lưu là thứ làm PUT /tuning chậm gấp ba (đo 24/09) — việc ấy để cho `tom_tat` lúc
        # người dùng MỞ hộp lịch sử.
        tho = _dong_tho(duong)
        moi: list[dict] = []
        ban = _ban_cuoi(tho) + 1
        luc = time.strftime("%Y-%m-%dT%H:%M:%S")
        if not tho and truoc is not None:
            moi.append({"ban": ban, "luc": luc, "nguon": "goc", "tuBan": None,
                        "khoaDoi": [], "truoc": None, "sau": truoc, **(them or {})})
            ban += 1
        rec = {"ban": ban, "luc": luc, "nguon": nguon, "tuBan": tu_ban, "khoaDoi": doi,
               "truoc": {k: (truoc or {}).get(k) for k in doi if truoc and k in truoc},
               "sau": sau, **(them or {})}
        moi.append(rec)

        duong.parent.mkdir(parents=True, exist_ok=True)
        blob = b"".join(_dong(r) for r in moi)
        co = sum(len(d) for d in tho)
        if len(tho) + len(moi) <= TRAN_DONG and co + len(blob) <= TRAN_BYTE:
            # Đường thường: chỉ nối. `O_APPEND` + một lần `write` là nguyên tử với cỡ dòng này.
            with open(duong, "ab") as f:
                f.write(blob)
        else:
            _cat_dau(duong, tho, blob)
        return {k: v for k, v in rec.items() if k not in ("truoc", "sau")}


def _dong_tho(duong: Path) -> list[bytes]:
    """Các dòng khác rỗng của sổ, BYTE THÔ kèm `\n` — chưa parse."""
    try:
        return [d + b"\n" for d in duong.read_bytes().splitlines() if d.strip()]
    except OSError:
        return []


def _ban_cuoi(tho: list[bytes]) -> int:
    """Số bản của dòng HỢP LỆ cuối cùng (dòng hỏng ở đuôi — ghi dở lúc mất điện — bị bỏ qua)."""
    for d in reversed(tho):
        try:
            rec = json.loads(d)
        except ValueError:
            continue
        if isinstance(rec, dict) and isinstance(rec.get("ban"), int):
            return rec["ban"]
    return 0


def _cat_dau(duong: Path, tho: list[bytes], blob_moi: bytes) -> None:
    """Chạm trần: giữ các dòng MỚI NHẤT vừa `TY_LE_GIU_KHI_CAT` × trần, ghi tạm rồi đổi tên (không
    bao giờ nửa vời). Làm trên BYTE THÔ của từng dòng chứ không trên bản đã parse — dòng giữ lại
    trùng từng byte với lúc ghi. Dòng mới nhất luôn được giữ, kể cả khi một mình nó đã quá trần."""
    dong = tho + [d + b"\n" for d in blob_moi.splitlines() if d.strip()]
    tran_dong = max(1, int(TRAN_DONG * TY_LE_GIU_KHI_CAT))
    tran_byte = int(TRAN_BYTE * TY_LE_GIU_KHI_CAT)
    giu: list[bytes] = []
    tong = 0
    for d in reversed(dong):
        if giu and (len(giu) >= tran_dong or tong + len(d) > tran_byte):
            break
        giu.append(d)
        tong += len(d)
    giu.reverse()
    # Qua cửa ghi bền chung (HM-KT-23, `check:xuat:ben`): ghi tạm cùng thư mục → ép ruột → đổi tên → ép thư mục.
    # Hỏng giữa chừng ⇒ dọn file tạm, sổ cũ nguyên vẹn — sổ lịch sử cấu hình là thứ Boss lần lại khi lỡ tay,
    # một bản cụt sau mất điện là mất đúng cái cần lần.
    ghi_ben(duong, b"".join(giu), part=duong.with_name(duong.name + ".tmp"))


def tom_tat(duong: Path, hien_tai: dict | None) -> list[dict]:
    """
    Danh sách cho giao diện, MỚI → CŨ, không kèm `truoc`/`sau` (một sổ tuning 200 dòng là
    1,3 MB — giao diện chỉ cần biết bản nào, lúc nào, đổi mấy khoá).

    `hienTai` = nội dung bản ấy trùng trạng thái đang có trên đĩa ⇒ nút «Quay lại» của nó tắt.
    So bằng NỘI DUNG chứ không theo «dòng cuối»: file sửa tay ngoài app thì dòng cuối nói dối.
    `quayLaiDuoc` = bản có nội dung (dòng `xoa` thì không).
    """
    out: list[dict] = []
    for rec in reversed(doc(duong)):
        sau = rec.get("sau")
        out.append({
            "ban": rec["ban"],
            "luc": rec.get("luc"),
            "nguon": rec.get("nguon"),
            "tuBan": rec.get("tuBan"),
            "khoaDoi": list(rec.get("khoaDoi") or []),
            "ten": rec.get("ten"),
            "quayLaiDuoc": isinstance(sau, dict),
            "hienTai": isinstance(sau, dict) and cung_noi_dung(sau, hien_tai),
        })
    return out
