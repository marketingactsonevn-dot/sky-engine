#!/usr/bin/env python3
"""
BÀN CHẤM MÙ A/B — HM-AI-17 + HM-KT-22 (cụm C7), 24/09/2026.

    engine/.venv/bin/python engine/bench/cham_mu.py dung <ke-hoach.json> [--seed N] [--ra THƯ-MỤC]
    engine/.venv/bin/python engine/bench/cham_mu.py mo <thư mục phiên>          (mở trang chấm)
    engine/.venv/bin/python engine/bench/cham_mu.py tong-hop <thư mục phiên> [--phieu f.jsonl]

Kế hoạch mẫu: `engine/bench/cham_mu_mau/*.json`. Gate: `npm run check:bench:chammu` (từ app/).

VÌ SAO CÓ BÀN NÀY. Mỗi lần thay một thuật toán (ghép AI về khổ gốc, làm sạch giọng, màu mới của
Retouch…), câu «bản mới đẹp hơn» chỉ có hai nguồn: một con số (PSNR/SSIM đo KHÁC, không đo ĐẸP) hoặc
mắt Boss. Mắt Boss hôm nay nhìn qua thanh so trước/sau (`app/src/components/CompareSlider.tsx`), tức là
BIẾT bên nào mới — và người biết bên nào mới thì thấy bên mới đẹp hơn. Bàn này che tên, trộn trái/phải
theo seed, cho chọn «hoà», ghi phiếu, và chỉ mở khoá lúc tổng hợp.

BỐN TẦNG:
  1. MA TRẬN kịch bản × ứng viên, KIỂM TRƯỚC fail-closed: thiếu file/model, sai SHA, khoá tham số gõ
     nhầm, recipe lạ ⇒ dừng TRƯỚC việc nặng — không chạy nửa ma trận rồi mới nổ.
  2. HARD CHECK trên từng đầu ra: đọc được · đúng khổ · hữu hạn · ngoài mặt nạ max|Δ| = 0 · không
     đảo/lệch kênh · (Retouch) tham số rỗng = ảnh gốc 0/255 · mống mắt đứng yên · (tiếng) cùng tần số
     mẫu/số kênh/độ dài, không cắt đỉnh. Hỏng hard check là LOẠI khỏi vòng chấm: một đầu ra sai khổ
     không được phép «thắng vì đẹp» (Paperclip: «If a hard check fails, the scenario fails regardless»).
  3. MÀN CHẤM MÙ — trang HTML tự chứa (`cham_mu_trang.html`) ngoài `.app`: vị trí trái/phải CÂN ĐÚNG
     MỘT NỬA theo seed, tên file mù, có «hoà», phát được ảnh lẫn tiếng, ≤ 30 cặp mỗi phiên. Tự chèn HAI
     CẶP ĐỐI CHỨNG trông y như cặp thật: một cặp giống hệt (phải hoà — đối chứng âm) và một cặp có lỗi
     cố ý (bên lỗi phải thua — đối chứng dương). Phiên trượt đối chứng thì báo cáo nói thẳng.
  4. BÁO CÁO thắng/thua/hoà theo từng tiêu chí + khoảng tin cậy Wilson 95 % + phép dấu, luôn kèm số
     mẫu. Thời gian và RAM ở một bảng RIÊNG — không gộp chất lượng với tốc độ thành một con số.

CHỮ LÊN TRANG: `ten`, `loi_dan`, nhãn kịch bản (`nhan` hoặc `id`) và câu hỏi (`tieu_chi[].nhan`, `goi_y`).
Không chữ nào trong số đó được nêu tên/đặc điểm ứng viên. `mo_ta` và `ung_vien[].nhan` chỉ vào báo cáo.

MỘT NGUỒN SỰ THẬT CHO «BÊN NÀO LÀ AI»: `khoa.json` của phiên. Trang không có nó (máy phục vụ trang từ
chối trả nó), phiếu không chép lại nó — phiếu chỉ ghi cặp + BÊN được chọn; tổng hợp mới ghép khoá.

KHÔNG BAO GIỜ tự chấp nhận baseline hay đổi ngưỡng: module này không ghi vào
`bench/corpus/baseline/`, và từ chối mọi thư mục ra nằm trong đó hoặc trong `docs/`.

GHI NGUỒN. Khuôn bốn tầng học từ Paperclip (MIT, Copyright (c) 2025 Paperclip AI):
`packages/paperclip-eval-kernel/src/index.ts:40-79` (ma trận kịch bản × ứng viên, preflight fail-closed
trước vòng chạy, id không rỗng không trùng) và `doc/plans/2026-03-13-agent-evals-framework.md:277-352`
(hard check trước, so cặp baseline/candidate/hoà, hiệu năng chấm riêng). Viết lại bằng Python theo cách
SKY, không chép mã. Paperclip chấm cặp bằng LLM judge; phần trộn mù cân nửa theo seed, cặp đối chứng
cài trong phiên, và trang chấm là SKY thêm.
"""
from __future__ import annotations

import argparse
import hashlib
import http.server
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import webbrowser
from datetime import datetime
from pathlib import Path
from typing import Any

import cv2
import numpy as np

BENCH = Path(__file__).resolve().parent
ENGINE = BENCH.parent
REPO = ENGINE.parent
TRANG_MAU = BENCH / "cham_mu_trang.html"

LOAI = ("anh", "tieng")
CHAY = ("tep", "retouch")
CHON = ("trai", "phai", "hoa")
#: Trần số cặp một phiên, GỒM cả cặp đối chứng — HM-KT-22: «mỗi phiên ≤ 30 cặp» (mỏi mắt là rủi ro
#: được nêu tên). Kế hoạch được hạ, không được nâng.
TOI_DA_CAP = 30
#: Một cặp giống hệt (đối chứng âm) + một cặp có lỗi cố ý (đối chứng dương).
SO_DOI_CHUNG = 2
#: Cạnh dài của ảnh ĐƯA LÊN TRANG. Hard check chạy trên đầu ra NGUYÊN KHỔ; bản trên trang chỉ để nhìn,
#: và hai bên đi qua ĐÚNG MỘT phép thu nhỏ + mã hoá nên không bên nào được lợi.
KHO_TRANG = 2048
#: Hai file tiếng lệch dài hơn chừng này là hỏng «đúng khổ»: dưới một khung 60 fps (16,7 ms) thì thay
#: file trên lane Audio không trôi tiếng so với hình.
LECH_DAI_TOI_DA_S = 0.010
#: Mẫu |x| ≥ ngưỡng này tính là cắt đỉnh.
NGUONG_CAT = 0.999
#: «Đảo kênh»: tổng tương quan của hoán vị tốt nhất phải hơn hoán vị đúng chừng này mới tính là đảo —
#: ảnh gần xám có ba kênh tương quan ~0,98 với nhau, dưới ngưỡng này là nhiễu chứ không phải lỗi.
NGUONG_DAO_KENH = 0.03
#: «Lệch kênh»: độ vênh lớn nhất giữa dịch chuyển của ba kênh (px) — hình học đổi thì ba kênh đi cùng nhau.
NGUONG_LECH_KENH_PX = 0.5

MAU_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.\-/~]{0,79}$")
MAU_MEDIA = re.compile(r"^[0-9a-f]{12}\.(jpg|png|wav)$")


class LoiKeHoach(ValueError):
    """Kế hoạch sai hoặc thiếu nguyên liệu — dừng TRƯỚC việc nặng (fail-closed). Gom đủ mọi lỗi."""


# ═══════════════════════════════════════════════════════════════════════════════════════════════
# 1 · KẾ HOẠCH + KIỂM TRƯỚC
# ═══════════════════════════════════════════════════════════════════════════════════════════════

def _duong(goc: Path, s: str | None) -> Path | None:
    if not s:
        return None
    p = Path(os.path.expanduser(str(s)))
    return p if p.is_absolute() else (goc / p)


def _ids_hop_le(loai: str, ds: list, loi: list[str]) -> list[str]:
    """Id không rỗng, không trùng, không ký tự lạ — Paperclip `assertUniqueNonEmptyIds`."""
    ids: list[str] = []
    for x in ds:
        i = str((x or {}).get("id", "")).strip() if isinstance(x, dict) else ""
        if not i:
            loi.append(f"{loai}: có mục thiếu id")
        elif not MAU_ID.match(i):
            loi.append(f"{loai} «{i}»: id chỉ gồm chữ/số/._-/~, ≤ 80 ký tự")
        elif i in ids:
            loi.append(f"{loai} «{i}»: id trùng")
        ids.append(i)
    return ids


def doc_ke_hoach(duong: str | Path) -> dict[str, Any]:
    """Đọc + chuẩn hoá + soát cấu trúc. Sai ⇒ `LoiKeHoach` liệt kê ĐỦ mọi chỗ sai trong một lần."""
    p = Path(duong).resolve()
    try:
        kh = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        raise LoiKeHoach(f"không đọc được kế hoạch {p}: {e}") from e
    if not isinstance(kh, dict):
        raise LoiKeHoach("kế hoạch phải là một object JSON")
    loi: list[str] = []
    kh = dict(kh)
    kh["_goc"] = str(p.parent)
    kh["_tep"] = str(p)
    kh["_bam"] = hashlib.sha256(p.read_bytes()).hexdigest()[:16]
    ten = str(kh.get("ten", "")).strip()
    if not ten:
        loi.append("thiếu «ten»")
    kh["loai"] = kh.get("loai", "anh")
    if kh["loai"] not in LOAI:
        loi.append(f"«loai» phải là một trong {LOAI}")
    kh["chay"] = kh.get("chay", "tep")
    if kh["chay"] not in CHAY:
        loi.append(f"«chay» phải là một trong {CHAY}")
    if kh["chay"] == "retouch" and kh["loai"] != "anh":
        loi.append("«chay: retouch» chỉ đi với «loai: anh»")

    tc = kh.get("tieu_chi")
    if not isinstance(tc, list) or not tc:
        loi.append("«tieu_chi» phải là danh sách ≥ 1 tiêu chí HẸP (vd «da còn vân»), không phải «đẹp hơn»")
        tc = []
    _ids_hop_le("tiêu chí", tc, loi)
    for x in tc:
        if isinstance(x, dict) and not str(x.get("nhan", "")).strip():
            loi.append(f"tiêu chí «{x.get('id')}»: thiếu «nhan» (câu hỏi hiện cho Boss)")

    uv = kh.get("ung_vien")
    if not isinstance(uv, list) or len(uv) < 2:
        loi.append("«ung_vien» phải có ≥ 2 ứng viên (bản cũ + bản mới)")
        uv = []
    ids_uv = _ids_hop_le("ứng viên", uv, loi)
    kh["goc_so_sanh"] = kh.get("goc_so_sanh") or (ids_uv[0] if ids_uv else "")
    if ids_uv and kh["goc_so_sanh"] not in ids_uv:
        loi.append(f"«goc_so_sanh» «{kh['goc_so_sanh']}» không phải một ứng viên")
    if any("~" in i for i in ids_uv):
        loi.append("id ứng viên không được chứa «~» (dành cho bản hỏng của cặp đối chứng)")

    try:
        kh["toi_da_cap"] = int(kh.get("toi_da_cap", TOI_DA_CAP))
    except (TypeError, ValueError):
        loi.append("«toi_da_cap» phải là số nguyên")
        kh["toi_da_cap"] = TOI_DA_CAP
    if not 1 <= kh["toi_da_cap"] <= TOI_DA_CAP:
        loi.append(f"«toi_da_cap» phải trong 1..{TOI_DA_CAP} (HM-KT-22: mỗi phiên ≤ {TOI_DA_CAP} cặp)")

    kb = kh.get("kich_ban")
    if kh["chay"] == "retouch" and isinstance(kb, dict):
        n = kb.get("corpus")
        if not isinstance(n, int) or n < 1:
            loi.append("«kich_ban: {corpus: n}» cần n nguyên ≥ 1")
    elif not isinstance(kb, list) or not kb:
        loi.append("«kich_ban» phải là danh sách ≥ 1 kịch bản")
    else:
        _ids_hop_le("kịch bản", kb, loi)
        for k in kb:
            if not isinstance(k, dict):
                continue
            if kh["chay"] == "tep":
                tep = k.get("tep")
                thieu = [i for i in ids_uv if not isinstance(tep, dict) or not tep.get(i)]
                if thieu:
                    loi.append(f"kịch bản «{k.get('id')}»: thiếu file của ứng viên {thieu}")
            elif not k.get("nguon"):
                loi.append(f"kịch bản «{k.get('id')}»: «chay: retouch» cần «nguon»")
            if k.get("mat_na") and kh["loai"] != "anh":
                loi.append(f"kịch bản «{k.get('id')}»: «mat_na» chỉ có nghĩa với ảnh")
    if loi:
        raise LoiKeHoach("kế hoạch sai:\n  - " + "\n  - ".join(loi))
    return kh


def _sha256(p: Path) -> str:
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for khoi in iter(lambda: f.read(1 << 20), b""):
            h.update(khoi)
    return h.hexdigest()


def tim_ffmpeg() -> str | None:
    """Env `SKY_FFMPEG` → sidecar của app → PATH. Chỉ cần cho tiếng không phải WAV."""
    for c in (os.environ.get("SKY_FFMPEG"),
              str(REPO / "app" / "src-tauri" / "binaries" / "ffmpeg-aarch64-apple-darwin")):
        if c and Path(c).is_file() and os.access(c, os.X_OK):
            return c
    return shutil.which("ffmpeg")


def _cac_tep(kh: dict[str, Any]) -> list[Path]:
    goc = Path(kh["_goc"])
    ra: list[Path] = []
    if isinstance(kh["kich_ban"], list):
        for k in kh["kich_ban"]:
            for khoa in ("nguon", "mat_na"):
                if k.get(khoa):
                    ra.append(_duong(goc, k[khoa]))
            for v in (k.get("tep") or {}).values():
                ra.append(_duong(goc, v))
    return ra


def kiem_truoc(kh: dict[str, Any], *, chay_con=None) -> dict[str, Any]:
    """
    KIỂM TRƯỚC fail-closed — chạy XONG cho mọi ứng viên rồi mới được đụng việc nặng (Paperclip gọi
    `preflight()` của cả danh sách trước vòng `execute`). Trả biên bản (băm file, bản model) để ghi
    vào phiên; sai ⇒ `LoiKeHoach` liệt kê đủ.

    `chay_con` (chỉ cho test): thay lời gọi tiến trình con kiểm tham số Retouch.
    """
    loi: list[str] = []
    goc = Path(kh["_goc"])
    bam: dict[str, str] = {}
    for p in _cac_tep(kh):
        if not p.is_file():
            loi.append(f"thiếu file: {p}")
        else:
            bam[str(p)] = _sha256(p)
    for ten, mong in (kh.get("sha256") or {}).items():
        p = _duong(goc, ten)
        that = bam.get(str(p)) or (_sha256(p) if p.is_file() else None)
        if that is None:
            loi.append(f"file ghim SHA không có: {p}")
        elif that != str(mong).lower():
            loi.append(f"SAI SHA {p.name}: ghim {str(mong)[:12]}… · trên đĩa {that[:12]}…")
    if kh["loai"] == "tieng" and any(p.suffix.lower() != ".wav" for p in _cac_tep(kh)) and not tim_ffmpeg():
        loi.append("có file tiếng không phải WAV mà không tìm thấy ffmpeg (SKY_FFMPEG / sidecar / PATH)")

    ban_model: dict[str, str] = {}
    if kh["chay"] == "retouch":
        sys.path.insert(0, str(ENGINE))
        import bootstrap  # noqa: E402 — nhẹ, không nạp model

        for spec in bootstrap.MODEL_SPECS:
            van_de = bootstrap.verify_model(spec)
            if van_de:
                loi.append(f"model {spec.file.name}: {van_de}")
            else:
                ban_model[spec.file.name] = str(spec.file.stat().st_size)
        for u in kh["ung_vien"]:
            eng = _duong(goc, u.get("ma_engine")) or ENGINE
            if not (eng / "retouch" / "pipeline.py").is_file():
                loi.append(f"ứng viên «{u['id']}»: «ma_engine» {eng} không phải thư mục engine")
                continue
            r = (chay_con or _goi_tho)(["_kiem-retouch", json.dumps({"ung_vien": u, "engine": str(eng)})])
            if r.get("loi"):
                loi.append(f"ứng viên «{u['id']}»: {r['loi']}")
    if loi:
        raise LoiKeHoach("kiểm trước KHÔNG QUA — chưa chạy gì nặng:\n  - " + "\n  - ".join(loi))
    return {"bam_tep": bam, "model": ban_model}


def _goi_tho(argv: list[str], timeout: float | None = 120) -> dict[str, Any]:
    """Gọi CHÍNH file này ở một tiến trình Python MỚI (mỗi ứng viên một engine, một đỉnh RAM riêng)."""
    r = subprocess.run([sys.executable, "-u", str(Path(__file__).resolve()), *argv],
                       capture_output=True, text=True, timeout=timeout)
    dong = [x for x in r.stdout.splitlines() if x.startswith("{")]
    if r.returncode != 0 or not dong:
        return {"loi": (r.stderr.strip().splitlines() or [f"mã thoát {r.returncode}"])[-1][:400]}
    return json.loads(dong[-1])


# ═══════════════════════════════════════════════════════════════════════════════════════════════
# 2 · HARD CHECK
# ═══════════════════════════════════════════════════════════════════════════════════════════════

def _ket(dat: bool | None, gia_tri: Any = None, nguong: Any = None, ghi: str = "") -> dict[str, Any]:
    """Một dòng hard check. `dat=None` = không áp dụng (không tính đỏ, không tính xanh)."""
    return {"dat": dat, "gia_tri": gia_tri, "nguong": nguong, **({"ghi": ghi} if ghi else {})}


def ve_u8(img: np.ndarray) -> np.ndarray:
    """Mọi độ sâu về 8-bit — «0/255» của HM-KT-22 là thang so của mọi hard check điểm ảnh."""
    if img.dtype == np.uint8:
        return img
    if img.dtype == np.uint16:
        return ((img.astype(np.uint32) + 128) // 257).astype(np.uint8)
    return np.clip(np.nan_to_num(img.astype(np.float32)) * 255.0 + 0.5, 0, 255).astype(np.uint8)


def _thu_cho_do(a: np.ndarray, canh: int = 2048) -> np.ndarray:
    h, w = a.shape[:2]
    if max(h, w) <= canh:
        return a
    k = canh / max(h, w)
    return cv2.resize(a, (max(1, round(w * k)), max(1, round(h * k))), interpolation=cv2.INTER_AREA)


def kiem_kenh(ra: np.ndarray, nguon: np.ndarray) -> dict[str, Any]:
    """
    Đảo kênh (BGR↔RGB) + lệch kênh không gian, so với ảnh nguồn CÙNG KHỔ.

    Đảo kênh xét HOÁN VỊ chứ không xét từng kênh: ảnh đen trắng (HM-RT-05) có ba kênh ra bằng nhau nên
    mọi hoán vị cùng tổng — không bị bắt oan; còn BGR↔RGB thì hoán vị (2,1,0) hơn hẳn hoán vị đúng.
    Lệch kênh: `phaseCorrelate` từng kênh ra với chính kênh ấy của nguồn — hình học đổi (cắt, nắn) thì
    ba kênh dịch CÙNG nhau; vênh nhau > 0,5 px là lỗi ghép kênh.
    """
    a = _thu_cho_do(ve_u8(ra)).astype(np.float32)
    b = _thu_cho_do(ve_u8(nguon)).astype(np.float32)
    buoc = max(1, int(math.sqrt(a.shape[0] * a.shape[1] / 250_000)))
    av = a[::buoc, ::buoc].reshape(-1, 3)
    bv = b[::buoc, ::buoc].reshape(-1, 3)
    c = np.zeros((3, 3), np.float64)
    for i in range(3):
        for j in range(3):
            sa, sb = av[:, i].std(), bv[:, j].std()
            c[i, j] = 0.0 if sa < 1e-6 or sb < 1e-6 else float(np.corrcoef(av[:, i], bv[:, j])[0, 1])
    from itertools import permutations
    dung = c[0, 0] + c[1, 1] + c[2, 2]
    tot_nhat = max(permutations(range(3)), key=lambda pm: sum(c[i, pm[i]] for i in range(3)))
    hon = sum(c[i, tot_nhat[i]] for i in range(3)) - dung
    dao = tot_nhat != (0, 1, 2) and hon > NGUONG_DAO_KENH

    cua = cv2.createHanningWindow((a.shape[1], a.shape[0]), cv2.CV_32F)
    dich = [cv2.phaseCorrelate(np.ascontiguousarray(b[..., i]), np.ascontiguousarray(a[..., i]), cua)[0]
            for i in range(3)]
    venh = max(math.hypot(dich[i][0] - dich[j][0], dich[i][1] - dich[j][1])
               for i in range(3) for j in range(i + 1, 3))
    return _ket(not dao and venh <= NGUONG_LECH_KENH_PX,
                {"dao": list(tot_nhat) if dao else None, "venh_px": round(venh, 3)},
                {"dao_hon": NGUONG_DAO_KENH, "venh_px": NGUONG_LECH_KENH_PX})


def kiem_cung_anh(ra: np.ndarray | None, *, nguon: np.ndarray | None = None,
                  mat_na: np.ndarray | None = None, kho_mong: tuple[int, int] | None = None,
                  bat: dict[str, bool] | None = None) -> dict[str, dict[str, Any]]:
    """
    Hard check cho MỘT ảnh ra. `ra` có thể float (đầu ra engine, kiểm NaN trước khi lượng tử) hoặc
    nguyên. So điểm ảnh ở thang 8-bit (`ve_u8`). `bat` tắt từng phép theo kế hoạch.
    """
    bat = {"ngoai_mat_na": True, "kenh": True, **(bat or {})}
    kq: dict[str, dict[str, Any]] = {"doc_duoc": _ket(ra is not None)}
    if ra is None:
        return kq
    if kho_mong is not None:
        kq["dung_kho"] = _ket(tuple(ra.shape[:2]) == tuple(kho_mong),
                              f"{ra.shape[1]}×{ra.shape[0]}", f"{kho_mong[1]}×{kho_mong[0]}")
    kq["huu_han"] = _ket(bool(np.isfinite(ra).all()) if ra.dtype.kind == "f" else True)
    cung_kho = nguon is not None and ra.shape[:2] == nguon.shape[:2]
    if bat["ngoai_mat_na"] and mat_na is not None and nguon is not None:
        if not cung_kho or mat_na.shape[:2] != ra.shape[:2]:
            kq["ngoai_mat_na"] = _ket(False, None, 0, "khác khổ nguồn/mặt nạ — không so được từng điểm")
        else:
            ngoai = mat_na == 0
            d = np.abs(ve_u8(ra).astype(np.int16) - ve_u8(nguon).astype(np.int16)).max(axis=2)
            dmax = int(d[ngoai].max()) if ngoai.any() else 0
            kq["ngoai_mat_na"] = _ket(dmax == 0, dmax, 0, f"{int((d[ngoai] > 0).sum())} điểm đổi ngoài mặt nạ")
    if bat["kenh"] and cung_kho and ra.ndim == 3 and ra.shape[2] >= 3:
        kq["kenh"] = kiem_kenh(ra[..., :3], nguon[..., :3])
    return kq


def doc_tieng(p: Path) -> tuple[int, np.ndarray]:
    """→ (tần số mẫu, float32 (n, kênh) trong −1..1). WAV đọc thẳng; định dạng khác đi qua ffmpeg."""
    from scipy.io import wavfile

    def _wav(q: Path) -> tuple[int, np.ndarray]:
        sr, x = wavfile.read(str(q))
        if x.dtype == np.uint8:
            x = (x.astype(np.float32) - 128.0) / 128.0
        elif x.dtype.kind == "i":
            x = x.astype(np.float32) / float(np.iinfo(x.dtype).max + 1)
        else:
            x = x.astype(np.float32)
        return int(sr), (x[:, None] if x.ndim == 1 else x)

    if p.suffix.lower() == ".wav":
        try:
            return _wav(p)
        except ValueError:
            pass            # WAV biến thể scipy không đọc (vd 24-bit gói lạ) ⇒ để ffmpeg giải
    ff = tim_ffmpeg()
    if not ff:
        raise RuntimeError("cần ffmpeg để giải mã " + p.name)
    with tempfile.TemporaryDirectory(prefix="cham-mu-") as t:
        q = Path(t) / "x.wav"
        r = subprocess.run([ff, "-v", "error", "-nostdin", "-i", str(p), "-vn", "-c:a", "pcm_f32le",
                            str(q)], capture_output=True, text=True, timeout=300)
        if r.returncode != 0:
            raise RuntimeError(r.stderr.strip()[-300:] or "ffmpeg hỏng")
        return _wav(q)


def _rms_db(x: np.ndarray) -> float:
    r = float(np.sqrt(np.mean(np.square(x.astype(np.float64))))) if x.size else 0.0
    return 20 * math.log10(max(r, 1e-9))


def kiem_cung_tieng(ra: tuple[int, np.ndarray] | None, *,
                    mau: tuple[int, np.ndarray] | None = None) -> dict[str, dict[str, Any]]:
    """Hard check cho MỘT file tiếng, so với `mau` (nguồn, không có thì bản gốc so sánh)."""
    kq: dict[str, dict[str, Any]] = {"doc_duoc": _ket(ra is not None)}
    if ra is None:
        return kq
    sr, x = ra
    kq["huu_han"] = _ket(bool(np.isfinite(x).all()))
    cat = float((np.abs(np.nan_to_num(x)) >= NGUONG_CAT).mean()) if x.size else 0.0
    tran = 1e-4
    if mau is not None:
        msr, mx = mau
        dai, mdai = x.shape[0] / sr, mx.shape[0] / msr
        dung = sr == msr and x.shape[1] == mx.shape[1] and abs(dai - mdai) <= LECH_DAI_TOI_DA_S
        kq["dung_kho"] = _ket(dung, f"{sr} Hz · {x.shape[1]} kênh · {dai:.3f} s",
                              f"{msr} Hz · {mx.shape[1]} kênh · {mdai:.3f} s ± {LECH_DAI_TOI_DA_S * 1000:.0f} ms")
        tran = max(tran, float((np.abs(mx) >= NGUONG_CAT).mean()) if mx.size else 0.0)
        kq["chenh_db"] = _ket(None, round(_rms_db(x) - _rms_db(mx), 2), None,
                              "chỉ để biết — trang tự khớp âm lượng trước khi cho nghe")
    kq["khong_cat"] = _ket(cat <= tran, round(cat, 6), round(tran, 6))
    return kq


def dat_het(hard: dict[str, dict[str, Any]]) -> bool:
    return all(v["dat"] is not False for v in hard.values())


# ═══════════════════════════════════════════════════════════════════════════════════════════════
# 1b · CHẠY MA TRẬN
# ═══════════════════════════════════════════════════════════════════════════════════════════════

def _doc_anh(p: Path | None, co: int = cv2.IMREAD_COLOR) -> np.ndarray | None:
    """Một cửa đọc ảnh của engine (`core.imread`: Unicode, HEIC, RAW, ICC → sRGB)."""
    if p is None:
        return None
    sys.path.insert(0, str(ENGINE))
    from retouch import core  # noqa: E402

    return core.imread(p, co)


def _kich_ban_retouch(kh: dict[str, Any]) -> list[dict[str, Any]]:
    kb = kh["kich_ban"]
    if isinstance(kb, list):
        goc = Path(kh["_goc"])
        return [{"id": k["id"], "nguon": str(_duong(goc, k["nguon"]))} for k in kb]
    # Bộ chọn tất định của bàn soi corpus (`retouch_contact_sheet.select_entries`) — MỘT nguồn cho
    # «24 ảnh corpus», không dựng bộ chọn thứ hai. Nạp muộn vì nó kéo cả pipeline.
    sys.path.insert(0, str(BENCH))
    import retouch_contact_sheet as rcs  # noqa: E402

    return [{"id": e["id"], "nguon": str(rcs.CORPUS / e["path"])}
            for e in rcs.select_entries(max_images=int(kb["corpus"]))]


def chay_ma_tran(kh: dict[str, Any], tam: Path, *, chay_con=None) -> dict[str, Any]:
    """
    → {"ca": [{"id", "nguon", "mat_na"}], "ra": {ca: {uv: {"tep", "hard", "giay", "ram_mb"}}},
       "hieu_nang": {uv: {...}}}. Chạy tuần tự từng ứng viên (không song song: số giờ/RAM phải sạch).
    """
    goc = Path(kh["_goc"])
    ids_uv = [u["id"] for u in kh["ung_vien"]]
    ra: dict[str, dict[str, Any]] = {}
    hieu_nang: dict[str, Any] = {}
    bat = {k: bool(v) for k, v in (kh.get("hard_check") or {}).items()}
    if kh["chay"] == "tep":
        ca = [{"id": k["id"], "nguon": str(_duong(goc, k.get("nguon"))) if k.get("nguon") else None,
               "mat_na": str(_duong(goc, k.get("mat_na"))) if k.get("mat_na") else None,
               "nhan": k.get("nhan") or k["id"]} for k in kh["kich_ban"]]
        for k, c in zip(kh["kich_ban"], ca):
            ra[c["id"]] = {}
            if kh["loai"] == "anh":
                nguon = _doc_anh(Path(c["nguon"])) if c["nguon"] else None
                mat_na = _doc_anh(Path(c["mat_na"]), cv2.IMREAD_GRAYSCALE) if c["mat_na"] else None
                anh = {i: _doc_anh(_duong(goc, k["tep"][i])) for i in ids_uv}
                mau = anh[kh["goc_so_sanh"]]
                giu = kh.get("giu_kho", True)
                kho = (nguon.shape[:2] if (nguon is not None and giu) else
                       (mau.shape[:2] if mau is not None else None))
                for i in ids_uv:
                    ra[c["id"]][i] = {"tep": str(_duong(goc, k["tep"][i])),
                                      "hard": kiem_cung_anh(anh[i], nguon=nguon, mat_na=mat_na,
                                                            kho_mong=kho, bat=bat)}
            else:
                def _thu(p):
                    try:
                        return doc_tieng(p)
                    except Exception:  # noqa: BLE001 — đọc hỏng = hard check «doc_duoc» đỏ
                        return None
                nguon = _thu(Path(c["nguon"])) if c["nguon"] else None
                tieng = {i: _thu(_duong(goc, k["tep"][i])) for i in ids_uv}
                mau = nguon if nguon is not None else tieng[kh["goc_so_sanh"]]
                for i in ids_uv:
                    ra[c["id"]][i] = {"tep": str(_duong(goc, k["tep"][i])),
                                      "hard": kiem_cung_tieng(tieng[i], mau=mau)}
            for i in ids_uv:
                do = ((k.get("do") or {}).get(i) or {})
                ra[c["id"]][i].update({"giay": do.get("giay"), "ram_mb": do.get("ram_mb")})
        for i in ids_uv:
            giay = [ra[c["id"]][i]["giay"] for c in ca if ra[c["id"]][i]["giay"] is not None]
            ram = [ra[c["id"]][i]["ram_mb"] for c in ca if ra[c["id"]][i]["ram_mb"] is not None]
            hieu_nang[i] = {"nguon_so": "kế hoạch khai" if giay or ram else "không có",
                            "giay_trung_vi": _trung_vi(giay), "ram_mb_dinh": max(ram) if ram else None}
        return {"ca": ca, "ra": ra, "hieu_nang": hieu_nang}

    # chay: retouch — mỗi ứng viên MỘT tiến trình mới (engine riêng, đỉnh RSS riêng).
    ca = [dict(c, mat_na=None, nhan=c["id"]) for c in _kich_ban_retouch(kh)]
    kho = int(kh.get("kho", 1600))
    nguong_mm = _nguong_mong_mat()
    for u in kh["ung_vien"]:
        eng = _duong(goc, u.get("ma_engine")) or ENGINE
        viec = {"ung_vien": u, "engine": str(eng), "kich_ban": ca, "kho": kho,
                "ra": str(tam / "ra" / _bam(u["id"])), "bat": bat, "nguong_mong_mat": nguong_mm}
        (tam / "viec").mkdir(parents=True, exist_ok=True)
        tep_viec = tam / "viec" / f"{_bam(u['id'])}.json"
        tep_viec.write_text(json.dumps(viec, ensure_ascii=False), encoding="utf-8")
        r = (chay_con or _goi_tho)(["_chay-retouch", str(tep_viec)], None)
        if r.get("loi"):
            raise RuntimeError(f"ứng viên «{u['id']}» chết giữa ma trận: {r['loi']}")
        for cid, v in r["ra"].items():
            ra.setdefault(cid, {})[u["id"]] = v
        hieu_nang[u["id"]] = r["hieu_nang"]
    return {"ca": ca, "ra": ra, "hieu_nang": hieu_nang}


def _nguong_mong_mat() -> float:
    """Ngưỡng «mống mắt đứng yên» = `GATES['iris_px']` của thước corpus — MỘT nguồn, không chép số."""
    try:
        sys.path.insert(0, str(BENCH / "corpus"))
        sys.path.insert(0, str(ENGINE))
        import metrics  # noqa: E402

        return float(metrics.GATES["iris_px"])
    except Exception as e:  # noqa: BLE001
        raise LoiKeHoach(f"không đọc được ngưỡng iris_px của corpus/metrics.py: {e}") from e


def _trung_vi(xs: list[float]) -> float | None:
    if not xs:
        return None
    s = sorted(xs)
    n = len(s)
    return float(s[n // 2]) if n % 2 else float((s[n // 2 - 1] + s[n // 2]) / 2)


def _bam(*phan: Any, dai: int = 12) -> str:
    return hashlib.sha256("|".join(str(x) for x in phan).encode("utf-8")).hexdigest()[:dai]


# ═══════════════════════════════════════════════════════════════════════════════════════════════
# 3 · XẾP CẶP MÙ (thuần, tất định theo seed)
# ═══════════════════════════════════════════════════════════════════════════════════════════════

def xep_cap(ca_ids: list[str], ung_vien: list[str], goc_so_sanh: str, dat: dict[str, dict[str, bool]],
            seed: int, *, toi_da: int = TOI_DA_CAP, doi_chung: bool = True) -> dict[str, Any]:
    """
    Dựng danh sách cặp mù. THUẦN — cùng đầu vào + cùng seed ⇒ cùng kết quả từng byte.

    - Cặp thật: mỗi kịch bản × mỗi ứng viên ≠ gốc so sánh, khi CẢ HAI đầu ra qua hard check.
    - Quá chỗ (trần GỒM cặp đối chứng) ⇒ giữ theo thứ tự băm(seed, cặp) — tất định, không thiên vị ca.
    - Đối chứng (khi `doi_chung` và có ≥ 1 cặp thật): «giong_het» (gốc vs gốc) và «hong» (gốc vs bản
      làm hỏng cố ý), dựng từ đầu ra GỐC của một kịch bản chọn theo seed — nhãn kịch bản y như cặp thật.
    - Vị trí: CÂN ĐÚNG MỘT NỬA cặp thật — xếp theo băm thứ hai rồi nửa đầu để gốc bên trái. Tung đồng xu độc
      lập cho 10 cặp có 34 % khả năng lệch 7/3 trở lên; cân nửa thì Boss nghiêng hẳn về một phía (thiên vị
      vị trí) chỉ còn ra ~50/50 sau khi mở khoá — đó là đối chứng âm của chính việc trộn.
    - Thứ tự hiện: theo băm thứ ba. Id cặp `c01…` theo thứ tự hiện (không lộ gì).
    """
    that: list[dict[str, Any]] = []
    loai_bo: list[dict[str, Any]] = []
    for c in ca_ids:
        for u in ung_vien:
            if u == goc_so_sanh:
                continue
            if dat.get(c, {}).get(goc_so_sanh) and dat.get(c, {}).get(u):
                that.append({"ca": c, "a": goc_so_sanh, "b": u, "loai": "thuong"})
            else:
                loai_bo.append({"ca": c, "a": goc_so_sanh, "b": u})
    so_dc = SO_DOI_CHUNG if (doi_chung and that) else 0
    cho = max(0, toi_da - so_dc)
    that.sort(key=lambda x: _bam(seed, "chon", x["ca"], x["b"]))
    bo_bot = that[cho:]
    that = that[:cho]
    cap = list(that)
    if so_dc:
        ca_dc = sorted({x["ca"] for x in that}, key=lambda c: _bam(seed, "doi-chung", c))
        c1 = ca_dc[0]
        c2 = ca_dc[1 % len(ca_dc)]
        cap.append({"ca": c1, "a": goc_so_sanh, "b": goc_so_sanh, "loai": "giong_het"})
        cap.append({"ca": c2, "a": goc_so_sanh, "b": goc_so_sanh + "~hong", "loai": "hong"})
    # Cân RIÊNG cặp thật, và riêng TỪNG ứng viên (3 ứng viên thì mỗi đối đầu với gốc tự cân nửa) — đối
    # chứng không được làm lệch nửa của cặp thật. Cặp đối chứng tung theo băm.
    for b in sorted({x["b"] for x in that}):
        theo_vi_tri = sorted((x for x in that if x["b"] == b), key=lambda x: _bam(seed, "vi-tri", x["ca"], x["b"]))
        nua = len(theo_vi_tri) // 2
        le = len(theo_vi_tri) % 2 and int(_bam(seed, "le", b, dai=2), 16) % 2 == 0   # cặp dư của số lẻ
        for k, x in enumerate(theo_vi_tri):
            a_trai = k < nua or (le and k == nua)
            x["trai"], x["phai"] = (x["a"], x["b"]) if a_trai else (x["b"], x["a"])
    for x in cap[len(that):]:
        a_trai = int(_bam(seed, "vi-tri-dc", x["loai"], dai=2), 16) % 2 == 0
        x["trai"], x["phai"] = (x["a"], x["b"]) if a_trai else (x["b"], x["a"])
    cap.sort(key=lambda x: _bam(seed, "thu-tu", x["ca"], x["b"], x["loai"]))
    for k, x in enumerate(cap, 1):
        x["id"] = f"c{k:02d}"
        if x["loai"] == "hong":
            x["bi_hong"] = "trai" if x["trai"].endswith("~hong") else "phai"
    return {"cap": cap, "loai_bo": loai_bo,
            "bo_bot": [{"ca": x["ca"], "b": x["b"]} for x in bo_bot]}


# ═══════════════════════════════════════════════════════════════════════════════════════════════
# 3b · DỰNG PHIÊN (media mù + trang + khoá)
# ═══════════════════════════════════════════════════════════════════════════════════════════════

def lam_hong_anh(u8: np.ndarray) -> np.ndarray:
    """Lỗi cố ý RÕ RÀNG cho đối chứng dương: mờ Gauss σ = cạnh dài / 700 (≈ 2,9 px ở 2048)."""
    s = max(1.5, max(u8.shape[:2]) / 700.0)
    return cv2.GaussianBlur(u8, (0, 0), s)


def lam_hong_tieng(x: np.ndarray, sr: int, seed: int) -> np.ndarray:
    """Lỗi cố ý RÕ RÀNG: cắt cao tần > 3,5 kHz (nghẹt) + ồn trắng SNR 15 dB."""
    from scipy.signal import butter, sosfilt

    sos = butter(4, min(3500.0, sr * 0.45), btype="low", fs=sr, output="sos")
    y = sosfilt(sos, x, axis=0).astype(np.float32)
    rms = float(np.sqrt(np.mean(np.square(x)))) or 1e-3
    rng = np.random.default_rng(seed)
    y += rng.standard_normal(y.shape).astype(np.float32) * rms * 10 ** (-15 / 20)
    return y


def _ghi_anh_trang(u8: np.ndarray, dich: Path, kho: int, png: bool) -> None:
    h, w = u8.shape[:2]
    if kho and max(h, w) > kho:
        k = kho / max(h, w)
        u8 = cv2.resize(u8, (max(1, round(w * k)), max(1, round(h * k))), interpolation=cv2.INTER_AREA)
    co = [] if png else [cv2.IMWRITE_JPEG_QUALITY, 95,
                         cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444]
    ok, buf = cv2.imencode(dich.suffix, u8, co)
    if not ok:
        raise RuntimeError(f"không mã hoá được {dich.name}")
    dich.write_bytes(buf.tobytes())


def _ghi_vien_mat_na(mat_na: np.ndarray, dich: Path, kho: int) -> None:
    """
    VIỀN mặt nạ (không phải vùng tô) lên nền trong suốt, CÙNG khổ với ảnh trên trang — trang chồng nó lên
    cả hai bên khi Boss bấm M. Viền chứ không tô: tô thì che đúng chỗ cần soi (đường ghép của HM-AI-09).
    Cùng một mặt nạ cho hai bên ⇒ không lộ gì về ứng viên.
    """
    h, w = mat_na.shape[:2]
    if kho and max(h, w) > kho:
        k = kho / max(h, w)
        mat_na = cv2.resize(mat_na, (max(1, round(w * k)), max(1, round(h * k))), interpolation=cv2.INTER_NEAREST)
    vien, _ = cv2.findContours((mat_na > 0).astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    lop = np.zeros((*mat_na.shape[:2], 4), np.uint8)
    day = max(2, round(max(mat_na.shape[:2]) / 700))
    cv2.drawContours(lop, vien, -1, (0, 0, 0, 170), day + 2, cv2.LINE_AA)     # viền tối lót dưới
    cv2.drawContours(lop, vien, -1, (239, 112, 21, 255), day, cv2.LINE_AA)    # brand #1570ef (BGRA)
    ok, buf = cv2.imencode(".png", lop)
    if not ok:
        raise RuntimeError(f"không mã hoá được {dich.name}")
    dich.write_bytes(buf.tobytes())


def _ghi_tieng_trang(x: np.ndarray, sr: int, dich: Path, gain: float, seed_hat: int) -> None:
    """16-bit + dither TPDF (tất định theo hạt) — cả hai bên cùng một đường, Safari/Chrome đều phát."""
    from scipy.io import wavfile

    rng = np.random.default_rng(seed_hat)
    y = x.astype(np.float64) * gain * 32767.0
    y += rng.random(y.shape) - rng.random(y.shape)
    wavfile.write(str(dich), sr, np.clip(np.round(y), -32768, 32767).astype(np.int16))


def _thu_muc_ra_mac_dinh(ten: str) -> Path:
    bay_gio = datetime.now()
    sach = re.sub(r"[^A-Za-z0-9_\-]+", "-", ten).strip("-")[:40] or "phien"
    return REPO / "scratchpad-wf" / bay_gio.strftime("%Y-%m") / "cham-mu" / f"{bay_gio:%Y%m%d-%H%M}-{sach}"


def kiem_thu_muc_ra(ra: Path) -> Path:
    """Từ chối ghi vào `docs/` (luật docs) và vào baseline corpus (không bao giờ tự accept)."""
    ra = ra.resolve()
    cam = [(REPO / "docs").resolve(), (BENCH / "corpus" / "baseline").resolve()]
    for c in cam:
        if ra == c or c in ra.parents:
            raise LoiKeHoach(f"không ghi phiên chấm vào {c} (docs chính thức / baseline corpus — N14)")
    return ra


GITIGNORE_PHIEN = ("# Phiên chấm mù — giữ sổ (khoá, phiếu, báo cáo), bỏ media (dựng lại được bằng `dung`).\n"
                   "*\n!.gitignore\n!phien.json\n!khoa.json\n!phieu.jsonl\n!bao-cao.md\n!bao-cao.json\n")


def dung_phien(ke_hoach: str | Path, *, seed: int | None = None, ra: str | Path | None = None,
               kho: int = KHO_TRANG, png: bool = False, doi_chung: bool = True,
               chay_con=None) -> Path:
    """Tầng 1 → 3: kiểm trước, chạy ma trận, hard check, xếp cặp mù, ghi trang + khoá. → thư mục phiên."""
    kh = doc_ke_hoach(ke_hoach)
    thu_muc = kiem_thu_muc_ra(Path(ra) if ra else _thu_muc_ra_mac_dinh(kh["ten"]))
    if thu_muc.exists() and any(thu_muc.iterdir()):
        raise LoiKeHoach(f"thư mục phiên đã có nội dung: {thu_muc} — chọn --ra khác (không đè phiếu cũ)")
    if seed is None:
        seed = int(kh.get("seed", int(time.time()) % 100000))
    bien_ban = kiem_truoc(kh, chay_con=chay_con)

    thu_muc.mkdir(parents=True, exist_ok=True)
    (thu_muc / ".gitignore").write_text(GITIGNORE_PHIEN, encoding="utf-8")
    tam = thu_muc / "_tam"
    t0 = time.perf_counter()
    mt = chay_ma_tran(kh, tam, chay_con=chay_con)
    giay_ma_tran = time.perf_counter() - t0
    ids_uv = [u["id"] for u in kh["ung_vien"]]
    dat = {c["id"]: {u: dat_het(mt["ra"][c["id"]][u]["hard"]) for u in ids_uv} for c in mt["ca"]}
    xep = xep_cap([c["id"] for c in mt["ca"]], ids_uv, kh["goc_so_sanh"], dat, seed,
                  toi_da=kh["toi_da_cap"], doi_chung=doi_chung and kh.get("doi_chung", True))

    phien_id = _bam(kh["_bam"], seed, thu_muc.name, dai=10)
    media = thu_muc / "m"
    media.mkdir(exist_ok=True)
    nhan = {c["id"]: c.get("nhan", c["id"]) for c in mt["ca"]}
    nguon_ca = {c["id"]: c.get("nguon") for c in mt["ca"]}
    mat_na_ca = {c["id"]: c.get("mat_na") for c in mt["ca"]}
    cap_trang: list[dict[str, Any]] = []
    am_luong: dict[str, Any] = {}
    duoi = ".png" if png else ".jpg"
    for x in xep["cap"]:
        ra_ca = mt["ra"][x["ca"]]
        muc = {"id": x["id"], "ca": nhan[x["ca"]]}
        if kh["loai"] == "anh":
            def _anh(uv: str) -> np.ndarray:
                goc_uv = uv.split("~")[0]
                a = ve_u8(_doc_anh(Path(ra_ca[goc_uv]["tep"])))
                return lam_hong_anh(_thu_cho_do(a, max(kho, 1) if kho else 1 << 30)) if uv.endswith("~hong") else a
            for ben in ("trai", "phai"):
                ten_m = _bam(phien_id, x["id"], ben) + duoi
                _ghi_anh_trang(_anh(x[ben]), media / ten_m, kho, png)
                muc[ben] = f"m/{ten_m}"
            if nguon_ca.get(x["ca"]):
                ten_m = _bam(phien_id, x["id"], "goc") + duoi
                _ghi_anh_trang(ve_u8(_doc_anh(Path(nguon_ca[x["ca"]]))), media / ten_m, kho, png)
                muc["goc"] = f"m/{ten_m}"
            if mat_na_ca.get(x["ca"]):
                ten_m = _bam(phien_id, x["id"], "mat-na") + ".png"
                _ghi_vien_mat_na(_doc_anh(Path(mat_na_ca[x["ca"]]), cv2.IMREAD_GRAYSCALE), media / ten_m, kho)
                muc["mat_na"] = f"m/{ten_m}"
        else:
            tieng: dict[str, tuple[int, np.ndarray]] = {}
            for ben in ("trai", "phai"):
                uv = x[ben]
                sr, s = doc_tieng(Path(ra_ca[uv.split("~")[0]]["tep"]))
                if uv.endswith("~hong"):
                    s = lam_hong_tieng(s, sr, int(_bam(seed, x["id"], dai=8), 16))
                tieng[ben] = (sr, s)
            # KHỚP ÂM LƯỢNG: tai người nghe to hơn là «hay hơn». Chỉ HẠ bên to (không bao giờ nâng — nâng
            # là cắt đỉnh), ghi mức đã hạ vào khoá để báo cáo nói thật.
            db = {b: _rms_db(tieng[b][1]) for b in tieng}
            thap = min(db.values())
            khop = kh.get("khop_am_luong", True)
            am_luong[x["id"]] = {}
            for ben in ("trai", "phai"):
                g_db = (thap - db[ben]) if khop else 0.0
                am_luong[x["id"]][ben] = round(g_db, 2)
                ten_m = _bam(phien_id, x["id"], ben) + ".wav"
                _ghi_tieng_trang(tieng[ben][1], tieng[ben][0], media / ten_m, 10 ** (g_db / 20),
                                 int(_bam(seed, x["id"], ben, dai=8), 16))
                muc[ben] = f"m/{ten_m}"
            if nguon_ca.get(x["ca"]):
                sr, s = doc_tieng(Path(nguon_ca[x["ca"]]))
                ten_m = _bam(phien_id, x["id"], "goc") + ".wav"
                g_db = (thap - _rms_db(s)) if khop else 0.0
                _ghi_tieng_trang(s, sr, media / ten_m, 10 ** (min(0.0, g_db) / 20),
                                 int(_bam(seed, x["id"], "goc", dai=8), 16))
                muc["goc"] = f"m/{ten_m}"
        cap_trang.append(muc)
    shutil.rmtree(tam, ignore_errors=True)

    tieu_chi = [{"id": t["id"], "nhan": t["nhan"], **({"goi_y": t["goi_y"]} if t.get("goi_y") else {})}
                for t in kh["tieu_chi"]]
    # `mo_ta` là ghi chú của NGƯỜI LẬP kế hoạch (hay nêu tên ứng viên) — chỉ vào báo cáo, KHÔNG lên
    # trang. Trang chỉ nhận `loi_dan`, câu dặn viết cho người chấm.
    du_lieu = {"phien": {"id": phien_id, "ten": kh["ten"], "loi_dan": kh.get("loi_dan", ""), "loai": kh["loai"],
                         "tieu_chi": tieu_chi, "so_cap": len(cap_trang), "seed": seed},
               "cap": cap_trang}
    (thu_muc / "index.html").write_text(dung_trang(du_lieu), encoding="utf-8")
    khoa = {"phien": phien_id, "seed": seed, "goc_so_sanh": kh["goc_so_sanh"],
            "cap": {x["id"]: {k: x[k] for k in ("ca", "trai", "phai", "loai", "bi_hong") if k in x}
                    for x in xep["cap"]},
            "am_luong_db": am_luong}
    _ghi_json(thu_muc / "khoa.json", khoa)
    phien = {
        "phien": phien_id, "ten": kh["ten"], "mo_ta": kh.get("mo_ta", ""), "loai": kh["loai"], "chay": kh["chay"],
        "seed": seed, "tao_luc": datetime.now().astimezone().isoformat(timespec="seconds"),
        "ke_hoach": {"tep": kh["_tep"], "bam": kh["_bam"]},
        "ung_vien": [{k: u[k] for k in u if k in ("id", "nhan", "recipe", "preset", "ma_engine", "tham_so")}
                     for u in kh["ung_vien"]],
        "goc_so_sanh": kh["goc_so_sanh"], "tieu_chi": tieu_chi,
        "so_cap": len(cap_trang), "so_ca": len(mt["ca"]), "kho_trang": kho, "dinh_dang_trang": duoi[1:],
        "hard_check": {c["id"]: {u: mt["ra"][c["id"]][u]["hard"] for u in ids_uv} for c in mt["ca"]},
        "loai_bo_vi_hard_check": xep["loai_bo"], "bo_bot_vi_tran": xep["bo_bot"],
        "hieu_nang": mt["hieu_nang"], "giay_dung_ma_tran": round(giay_ma_tran, 2),
        "kiem_truoc": {"so_tep": len(bien_ban["bam_tep"]), "model": bien_ban["model"],
                       "bam_tep": {Path(k).name: v[:16] for k, v in bien_ban["bam_tep"].items()}},
    }
    _ghi_json(thu_muc / "phien.json", phien)
    return thu_muc


def dung_trang(du_lieu: dict[str, Any]) -> str:
    """Nhét dữ liệu MÙ vào mẫu trang. `</` được thoát để chuỗi nhãn không đóng được thẻ script."""
    mau = TRANG_MAU.read_text(encoding="utf-8")
    js = json.dumps(du_lieu, ensure_ascii=False).replace("</", "<\\/")
    if "/*__DU_LIEU__*/null" not in mau:
        raise RuntimeError("mẫu trang thiếu chỗ nhét dữ liệu /*__DU_LIEU__*/null")
    return mau.replace("/*__DU_LIEU__*/null", js).replace("__TEN_PHIEN__", _thoat_html(du_lieu["phien"]["ten"]))


def _thoat_html(s: str) -> str:
    return (str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;"))


def _ghi_json(p: Path, d: Any) -> None:
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


# ═══════════════════════════════════════════════════════════════════════════════════════════════
# 4 · PHIẾU + TỔNG HỢP
# ═══════════════════════════════════════════════════════════════════════════════════════════════

def kiem_phieu(p: dict[str, Any], khoa: dict[str, Any], tieu_chi: set[str]) -> str | None:
    """Một dòng phiếu hợp lệ không? → None hoặc câu lỗi. Phiếu KHÔNG mang tên ứng viên — chỉ bên."""
    if not isinstance(p, dict):
        return "phiếu không phải object"
    if p.get("phien") != khoa["phien"]:
        return "phiếu của phiên khác"
    if p.get("cap") not in khoa["cap"]:
        return f"cặp lạ «{p.get('cap')}»"
    if p.get("tieu_chi") not in tieu_chi:
        return f"tiêu chí lạ «{p.get('tieu_chi')}»"
    if p.get("chon") not in CHON:
        return f"lựa chọn lạ «{p.get('chon')}»"
    return None


def doc_phieu(duong: Path) -> list[dict[str, Any]]:
    if not duong.is_file():
        return []
    ra = []
    for dong in duong.read_text(encoding="utf-8").splitlines():
        dong = dong.strip()
        if dong:
            try:
                ra.append(json.loads(dong))
            except json.JSONDecodeError:
                continue
    return ra


def wilson95(thang: int, n: int) -> tuple[float, float] | None:
    """Khoảng tin cậy Wilson 95 % cho tỉ lệ thắng — không sập về [0,0]/[1,1] ở mẫu nhỏ như Wald."""
    if n <= 0:
        return None
    z = 1.959964
    p = thang / n
    mau = 1 + z * z / n
    tam = (p + z * z / (2 * n)) / mau
    ban_kinh = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / mau
    return (round(max(0.0, tam - ban_kinh), 4), round(min(1.0, tam + ban_kinh), 4))


def p_dau(thang: int, thua: int) -> float | None:
    """Phép dấu hai phía (nhị thức chính xác, p = ½, hoà bỏ ra)."""
    n = thang + thua
    if n == 0:
        return None
    k = min(thang, thua)
    duoi = sum(math.comb(n, i) for i in range(k + 1)) / 2 ** n
    return min(1.0, 2 * duoi)


def tong_hop(thu_muc: str | Path, *, phieu: str | Path | None = None, ghi: bool = True) -> dict[str, Any]:
    """Mở khoá + đếm. Phiếu cuối cùng của mỗi (cặp, tiêu chí) thắng (Boss được quay lại sửa)."""
    thu_muc = Path(thu_muc)
    khoa = json.loads((thu_muc / "khoa.json").read_text(encoding="utf-8"))
    phien = json.loads((thu_muc / "phien.json").read_text(encoding="utf-8"))
    tcs = [t["id"] for t in phien["tieu_chi"]]
    goc = khoa["goc_so_sanh"]
    tat_ca = doc_phieu(Path(phieu) if phieu else thu_muc / "phieu.jsonl")
    hong = 0
    cuoi: dict[tuple[str, str], dict[str, Any]] = {}
    for p in tat_ca:
        if kiem_phieu(p, khoa, set(tcs)):
            hong += 1
            continue
        cuoi[(p["cap"], p["tieu_chi"])] = p

    def mo_khoa(cap_id: str, chon: str) -> str | None:
        """Bên được chọn → id ứng viên thắng (None = hoà)."""
        return None if chon == "hoa" else khoa["cap"][cap_id][chon]

    doi: dict[str, dict[str, dict[str, Any]]] = {}
    doi_chung: list[dict[str, Any]] = []
    vi_tri = {"trai": 0, "phai": 0, "hoa": 0}
    giay: list[float] = []
    for tc in tcs:
        doi[tc] = {}
        for cap_id, c in sorted(khoa["cap"].items()):
            p = cuoi.get((cap_id, tc))
            if c["loai"] != "thuong":
                if p is None:
                    doi_chung.append({"cap": cap_id, "loai": c["loai"], "tieu_chi": tc, "chon": None,
                                      "dat": None, "ghi": "chưa chấm"})
                    continue
                if c["loai"] == "giong_het":
                    dat = p["chon"] == "hoa"
                    ghi = ("đúng — hai bên giống hệt từng byte" if dat else
                           "hai bên GIỐNG HỆT mà phiếu chọn một bên — dấu hiệu thấy khác biệt không có thật")
                else:
                    dat = p["chon"] == ("phai" if c["bi_hong"] == "trai" else "trai")
                    ghi = ("đúng — bên lỗi cố ý bị loại" if dat else
                           "bên LỖI CỐ Ý (mờ/nghẹt rõ ràng) không thua — phiên này đáng ngờ")
                doi_chung.append({"cap": cap_id, "loai": c["loai"], "tieu_chi": tc, "chon": p["chon"],
                                  "dat": dat, "ghi": ghi})
                continue
            b = c["phai"] if c["trai"] == goc else c["trai"]
            d = doi[tc].setdefault(b, {"ung_vien": b, "goc": goc, "thang": 0, "thua": 0, "hoa": 0, "chua_cham": 0})
            if p is None:
                d["chua_cham"] += 1
                continue
            vi_tri[p["chon"]] += 1
            if isinstance(p.get("giay"), (int, float)):
                giay.append(float(p["giay"]))
            ai = mo_khoa(cap_id, p["chon"])
            d["hoa" if ai is None else ("thang" if ai == b else "thua")] += 1
        for d in doi[tc].values():
            n_q = d["thang"] + d["thua"]
            d["so_mau"] = n_q + d["hoa"]
            d["ti_le_thang"] = round(d["thang"] / n_q, 4) if n_q else None
            d["wilson95"] = wilson95(d["thang"], n_q)
            d["ti_le_khong_thua"] = round((d["thang"] + d["hoa"]) / d["so_mau"], 4) if d["so_mau"] else None
            d["p_dau"] = p_dau(d["thang"], d["thua"])
            d["ket_luan"] = _ket_luan(d)
    n_vt = vi_tri["trai"] + vi_tri["phai"]
    kq = {
        "phien": khoa["phien"], "ten": phien["ten"], "loai": phien["loai"], "seed": khoa["seed"],
        "ung_vien": {u["id"]: u.get("nhan", "") for u in phien.get("ung_vien", [])}, "goc_so_sanh": goc,
        "so_cap": len(khoa["cap"]), "so_phieu": len(tat_ca), "phieu_hong": hong,
        "tieu_chi": {t["id"]: t["nhan"] for t in phien["tieu_chi"]},
        "doi": doi, "doi_chung": doi_chung,
        "thien_vi_vi_tri": {**vi_tri, "p_dau": p_dau(vi_tri["trai"], vi_tri["phai"]) if n_vt else None},
        "giay_can_nhac_trung_vi": _trung_vi(giay),
        "hieu_nang": phien.get("hieu_nang", {}),
        "loai_bo_vi_hard_check": phien.get("loai_bo_vi_hard_check", []),
        "bo_bot_vi_tran": phien.get("bo_bot_vi_tran", []),
        "am_luong_db": khoa.get("am_luong_db", {}),
    }
    if ghi:
        _ghi_json(thu_muc / "bao-cao.json", kq)
        (thu_muc / "bao-cao.md").write_text(bao_cao_md(kq, phien), encoding="utf-8")
    return kq


def _ket_luan(d: dict[str, Any]) -> str:
    n_q = d["thang"] + d["thua"]
    if d["so_mau"] == 0:
        return "chưa có phiếu"
    yeu = " · mẫu nhỏ (< 10), kết luận yếu" if d["so_mau"] < 10 else ""
    if n_q == 0:
        return "toàn hoà — không phân biệt được" + yeu
    if d["p_dau"] is not None and d["p_dau"] < 0.05:
        ai = d["ung_vien"] if d["thang"] > d["thua"] else d["goc"]
        return f"«{ai}» hơn (p = {d['p_dau']:.3g}){yeu}"
    return f"chưa đủ bằng chứng để nói bên nào hơn (p = {d['p_dau']:.3g}){yeu}"


def _pct(x: float | None) -> str:
    return "—" if x is None else f"{x * 100:.0f} %"


def bao_cao_md(kq: dict[str, Any], phien: dict[str, Any]) -> str:
    """Báo cáo cho Boss — gọi «Boss» trong file .md (luật docs). Chất lượng và hiệu năng HAI bảng riêng."""
    L = [f"# Chấm mù A/B — {kq['ten']}", "",
         f"Phiên `{kq['phien']}` · seed {kq['seed']} · {kq['so_cap']} cặp · {kq['so_phieu']} phiếu"
         + (f" · {kq['phieu_hong']} phiếu hỏng bỏ qua" if kq["phieu_hong"] else "")
         + f" · tạo {phien.get('tao_luc', '?')}", ""]
    if phien.get("mo_ta"):
        L += [phien["mo_ta"], ""]
    L += ["> Bàn này KHÔNG tự chấp nhận baseline hay đổi ngưỡng (N14). Kết quả là bằng chứng cho Boss "
          "quyết, không phải một cổng tự bấm.", ""]
    ten_uv = [f"«{u}» — {n}" if n else f"«{u}»" for u, n in kq["ung_vien"].items()]
    L += ["Ứng viên: " + " · ".join(ten_uv) + f" (gốc so sánh: «{kq['goc_so_sanh']}»)", ""]
    L += ["## Chất lượng — thắng/thua/hoà của ứng viên so với gốc so sánh", "",
          "| Tiêu chí | Ứng viên vs gốc | Thắng | Thua | Hoà | Chưa chấm | Tỉ lệ thắng (khoảng 95 %) "
          "| Không thua | Kết luận |", "|---|---|---|---|---|---|---|---|---|"]
    for tc, ds in kq["doi"].items():
        for d in ds.values():
            w = d["wilson95"]
            L.append(f"| {kq['tieu_chi'][tc]} | «{d['ung_vien']}» vs «{d['goc']}» | {d['thang']} | {d['thua']} "
                     f"| {d['hoa']} | {d['chua_cham']} | {_pct(d['ti_le_thang'])}"
                     + (f" ({_pct(w[0])}–{_pct(w[1])})" if w else "")
                     + f" | {_pct(d['ti_le_khong_thua'])} | {d['ket_luan']} |")
    L += ["", "Tỉ lệ thắng tính trên phiếu quyết (bỏ hoà); «không thua» = (thắng + hoà) / số mẫu. "
          "Kết luận dùng phép dấu hai phía, ngưỡng p < 0,05.", ""]
    L += ["## Đối chứng trong phiên", "", "| Cặp | Loại | Tiêu chí | Phiếu | Đạt | Ghi |", "|---|---|---|---|---|---|"]
    for d in kq["doi_chung"]:
        dat = "—" if d["dat"] is None else ("✓" if d["dat"] else "✗")
        L.append(f"| {d['cap']} | {'giống hệt (âm)' if d['loai'] == 'giong_het' else 'lỗi cố ý (dương)'} "
                 f"| {kq['tieu_chi'][d['tieu_chi']]} | {d['chon'] or '—'} | {dat} | {d['ghi']} |")
    if not kq["doi_chung"]:
        L.append("| — | phiên dựng không kèm đối chứng | | | | |")
    vt = kq["thien_vi_vi_tri"]
    L += ["", f"Thiên vị vị trí (cặp thật): trái {vt['trai']} · phải {vt['phai']} · hoà {vt['hoa']}"
          + (f" · p = {vt['p_dau']:.3g}" if vt["p_dau"] is not None else "")
          + (" — **lệch rõ**, cân nhắc khi đọc kết quả" if vt["p_dau"] is not None and vt["p_dau"] < 0.05 else ""),
          f"Thời gian cân nhắc trung vị: {kq['giay_can_nhac_trung_vi']:.1f} s / phiếu"
          if kq["giay_can_nhac_trung_vi"] is not None else "Thời gian cân nhắc: —", ""]
    L += ["## Hiệu năng — bảng riêng, không gộp vào chất lượng", "",
          "| Ứng viên | Giây/kịch bản (trung vị) | Đỉnh RSS tiến trình (MB) | Tăng từ lúc nạp xong mã (MB) | Nguồn số |",
          "|---|---|---|---|---|"]
    for u, h in kq["hieu_nang"].items():
        g = h.get("giay_trung_vi")
        L.append(f"| {u} | {'—' if g is None else f'{g:.2f}'} | {h.get('ram_mb_dinh') or '—'} "
                 f"| {h.get('ram_mb_tang') or '—'} | {h.get('nguon_so', '—')} |")
    L += ["", "## Hard check", "", "| Phép | Đạt / áp dụng | Giá trị lớn nhất | Ngưỡng |", "|---|---|---|---|"]
    gom: dict[str, dict[str, Any]] = {}
    for uv in phien.get("hard_check", {}).values():
        for hc in uv.values():
            for ten, v in hc.items():
                g = gom.setdefault(ten, {"dat": 0, "ap": 0, "lon": None, "nguong": v.get("nguong")})
                if v.get("dat") is None:
                    continue
                g["ap"] += 1
                g["dat"] += bool(v["dat"])
                so = v.get("gia_tri")
                so = so.get("venh_px") if isinstance(so, dict) else so
                if isinstance(so, (int, float)) and not isinstance(so, bool):
                    g["lon"] = so if g["lon"] is None else max(g["lon"], so)
    for ten, g in gom.items():
        ng = g["nguong"].get("venh_px") if isinstance(g["nguong"], dict) else g["nguong"]
        ng = "khổ nguồn của từng kịch bản" if isinstance(ng, str) else ng
        L.append(f"| {ten} | {g['dat']} / {g['ap']} | {'—' if g['lon'] is None else g['lon']} "
                 f"| {'—' if ng is None else ng} |")
    L.append("")
    if kq["loai_bo_vi_hard_check"]:
        L.append(f"{len(kq['loai_bo_vi_hard_check'])} cặp bị LOẠI khỏi vòng chấm vì một bên hỏng hard check:")
        for x in kq["loai_bo_vi_hard_check"]:
            hc = phien["hard_check"].get(x["ca"], {})
            sai = [f"{u}.{k}={v.get('gia_tri')}" for u in (x["a"], x["b"])
                   for k, v in hc.get(u, {}).items() if v.get("dat") is False]
            L.append(f"- `{x['ca']}` «{x['b']}» vs «{x['a']}»: " + ", ".join(sai))
    else:
        L.append("Mọi đầu ra qua hard check.")
    if kq["bo_bot_vi_tran"]:
        L.append(f"\n{len(kq['bo_bot_vi_tran'])} cặp hợp lệ bị bớt vì trần {TOI_DA_CAP} cặp/phiên (chọn theo seed).")
    if kq["am_luong_db"]:
        L += ["", "Khớp âm lượng (dB đã HẠ ở bên to hơn, trước khi cho nghe): "
              + ", ".join(f"{c} trái {v['trai']:+.1f}/phải {v['phai']:+.1f}"
                          for c, v in sorted(kq["am_luong_db"].items()))]
    return "\n".join(L) + "\n"


# ═══════════════════════════════════════════════════════════════════════════════════════════════
# 3c · MÁY PHỤC VỤ TRANG (127.0.0.1, chỉ trong lúc Boss chấm)
# ═══════════════════════════════════════════════════════════════════════════════════════════════

def tao_may(thu_muc: str | Path, *, cong: int = 0, ranh_toi_da_s: float = 90 * 60):
    """
    → (server, luồng). Phục vụ ĐÚNG hai thứ: `index.html` và `m/<12 hex>.<jpg|png|wav>` (có Range để
    tua tiếng). `khoa.json`/`phien.json`/`phieu.jsonl` KHÔNG BAO GIỜ ra khỏi máy — trang không thể lộ mù.

    POST /phieu — nối một dòng (kiểm hợp lệ trước). GET /phieu — phiếu đã có (để chấm tiếp sau khi tải
    lại trang). POST /xong — tổng hợp, trả báo cáo, TẮT máy. Rảnh quá `ranh_toi_da_s` ⇒ tự tổng hợp + tắt
    (không để tiến trình rò nếu Boss đóng trình duyệt rồi quên).
    """
    thu_muc = Path(thu_muc).resolve()
    khoa = json.loads((thu_muc / "khoa.json").read_text(encoding="utf-8"))
    phien = json.loads((thu_muc / "phien.json").read_text(encoding="utf-8"))
    tcs = {t["id"] for t in phien["tieu_chi"]}
    tep_phieu = thu_muc / "phieu.jsonl"
    khoa_ghi = threading.Lock()
    trang_thai = {"luc": time.monotonic(), "bao_cao": None}

    class Xu(http.server.BaseHTTPRequestHandler):
        server_version = "SKY-ChamMu/1"

        def log_message(self, *a):  # im lặng — Boss không cần log từng yêu cầu
            pass

        def _gui(self, ma: int, than: bytes, loai: str, them: dict[str, str] | None = None) -> None:
            self.send_response(ma)
            self.send_header("Content-Type", loai)
            self.send_header("Content-Length", str(len(than)))
            self.send_header("Cache-Control", "no-store")
            for k, v in (them or {}).items():
                self.send_header(k, v)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(than)

        def _json(self, ma: int, d: Any) -> None:
            self._gui(ma, json.dumps(d, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

        def do_HEAD(self):
            self.do_GET()

        def do_GET(self):
            trang_thai["luc"] = time.monotonic()
            duong = self.path.split("?")[0]
            if duong in ("/", "/index.html"):
                return self._gui(200, (thu_muc / "index.html").read_bytes(), "text/html; charset=utf-8")
            if duong == "/phieu":
                with khoa_ghi:
                    return self._json(200, doc_phieu(tep_phieu))
            if duong.startswith("/m/") and MAU_MEDIA.match(duong[3:]):
                p = thu_muc / "m" / duong[3:]
                if p.is_file():
                    return self._tep(p)
            self._gui(404, b"khong co", "text/plain; charset=utf-8")

        def _tep(self, p: Path) -> None:
            loai = {".jpg": "image/jpeg", ".png": "image/png", ".wav": "audio/wav"}[p.suffix]
            du = p.read_bytes()
            r = re.match(r"bytes=(\d*)-(\d*)$", self.headers.get("Range", "") or "")
            if not r:
                return self._gui(200, du, loai, {"Accept-Ranges": "bytes"})
            dau = int(r.group(1)) if r.group(1) else max(0, len(du) - int(r.group(2) or 0))
            cuoi = int(r.group(2)) if (r.group(1) and r.group(2)) else len(du) - 1
            cuoi = min(cuoi, len(du) - 1)
            if dau > cuoi:
                return self._gui(416, b"", loai, {"Content-Range": f"bytes */{len(du)}"})
            self._gui(206, du[dau:cuoi + 1], loai,
                      {"Accept-Ranges": "bytes", "Content-Range": f"bytes {dau}-{cuoi}/{len(du)}"})

        def do_POST(self):
            trang_thai["luc"] = time.monotonic()
            n = int(self.headers.get("Content-Length") or 0)
            if n > 64_000:
                return self._json(413, {"loi": "quá lớn"})
            than = self.rfile.read(n) if n else b""
            if self.path == "/phieu":
                try:
                    p = json.loads(than.decode("utf-8"))
                except (UnicodeDecodeError, json.JSONDecodeError):
                    return self._json(400, {"loi": "không phải JSON"})
                loi = kiem_phieu(p, khoa, tcs)
                if loi:
                    return self._json(400, {"loi": loi})
                sach = {k: p[k] for k in ("phien", "cap", "ca", "tieu_chi", "chon", "luc", "giay", "lan", "seed")
                        if k in p}
                with khoa_ghi, open(tep_phieu, "a", encoding="utf-8") as f:
                    f.write(json.dumps(sach, ensure_ascii=False) + "\n")
                return self._json(200, {"ok": True})
            if self.path == "/xong":
                with khoa_ghi:
                    kq = tong_hop(thu_muc)
                trang_thai["bao_cao"] = kq
                self._json(200, {"ok": True, "bao_cao": str(thu_muc / "bao-cao.md"),
                                 "tom_tat": _tom_tat(kq)})
                threading.Thread(target=self.server.shutdown, daemon=True).start()
                return None
            self._json(404, {"loi": "không có"})

    may = http.server.ThreadingHTTPServer(("127.0.0.1", cong), Xu)
    may.daemon_threads = True

    def _canh():
        while True:
            time.sleep(min(5.0, ranh_toi_da_s / 4))
            if getattr(may, "_da_tat", False):
                return
            if time.monotonic() - trang_thai["luc"] > ranh_toi_da_s:
                if tep_phieu.exists():
                    with khoa_ghi:
                        trang_thai["bao_cao"] = tong_hop(thu_muc)
                may.shutdown()
                return

    def _chay():
        try:
            may.serve_forever(poll_interval=0.2)
        finally:
            may._da_tat = True
            may.server_close()

    luong = threading.Thread(target=_chay, name="cham-mu-may", daemon=True)
    luong.start()
    threading.Thread(target=_canh, name="cham-mu-canh", daemon=True).start()
    may.trang_thai = trang_thai
    return may, luong


def _tom_tat(kq: dict[str, Any]) -> dict[str, Any]:
    """Kết quả MỞ KHOÁ gọn cho màn cuối của trang — chỉ gửi SAU khi Boss bấm kết thúc."""
    ra = []
    for tc, ds in kq["doi"].items():
        for d in ds.values():
            ra.append({"tieu_chi": kq["tieu_chi"][tc], "ung_vien": d["ung_vien"], "goc": d["goc"],
                       "nhan_ung_vien": kq["ung_vien"].get(d["ung_vien"], ""), "nhan_goc": kq["ung_vien"].get(d["goc"], ""),
                       "thang": d["thang"], "thua": d["thua"], "hoa": d["hoa"], "ket_luan": d["ket_luan"]})
    dc = [{"loai": d["loai"], "dat": d["dat"], "ghi": d["ghi"]} for d in kq["doi_chung"]]
    return {"doi": ra, "doi_chung": dc}


def mo(thu_muc: str | Path, *, cong: int = 0, mo_trinh_duyet: bool = True, ranh_phut: float = 90) -> dict:
    may, luong = tao_may(thu_muc, cong=cong, ranh_toi_da_s=ranh_phut * 60)
    url = f"http://127.0.0.1:{may.server_address[1]}/"
    print(f"▸ Bàn chấm mù đang mở: {url}\n  (Ctrl+C để dừng — phiếu đã lưu vẫn giữ; bấm «Kết thúc» trên "
          f"trang để ghi báo cáo. Tự tắt sau {ranh_phut:.0f} phút không dùng.)", flush=True)
    if mo_trinh_duyet:
        webbrowser.open(url)
    try:
        while luong.is_alive():
            luong.join(0.5)
    except KeyboardInterrupt:
        may.shutdown()
        luong.join(5)
        if (Path(thu_muc) / "phieu.jsonl").exists():
            may.trang_thai["bao_cao"] = tong_hop(thu_muc)
    if may.trang_thai["bao_cao"] is not None:
        print(f"✓ Báo cáo: {Path(thu_muc) / 'bao-cao.md'}")
    return may.trang_thai["bao_cao"] or {}


# ═══════════════════════════════════════════════════════════════════════════════════════════════
# TIẾN TRÌNH CON — Retouch (mỗi ứng viên một engine, một đỉnh RSS)
# ═══════════════════════════════════════════════════════════════════════════════════════════════

def _rss_dinh_mb() -> float:
    import resource

    r = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return round(r / (1 << 20) if sys.platform == "darwin" else r / 1024, 1)   # macOS: byte · Linux: KB


def _tham_so_retouch(u: dict[str, Any], engine: Path):
    """Ứng viên → `RetouchParams` của CHÍNH engine ứng viên. Khoá gõ nhầm ⇒ lỗi (from_dict thì im lặng bỏ)."""
    from dataclasses import asdict

    from retouch import params as P  # noqa: E402 — engine ứng viên đã nằm đầu sys.path

    recipe = int(u.get("recipe", P.PIPELINE_VERSION_CURRENT))
    if recipe not in P.PIPELINE_VERSIONS:
        raise ValueError(f"recipe {recipe} không có trong engine này {P.PIPELINE_VERSIONS}")
    preset = u.get("preset", "female")
    if preset == "trong":
        p = P.RetouchParams()
    elif preset == "tong_hop":
        # Bộ tham số «combined» của bàn soi corpus — lấy từ bench CỦA engine ứng viên (một nguồn).
        sys.path.insert(0, str(engine / "bench"))
        import retouch_contact_sheet as rcs  # noqa: E402

        p = rcs._combined_params(recipe)
    elif preset in P.SUBJECT_PRESETS:
        p = P.preset_for(preset)
    else:
        raise ValueError(f"preset lạ «{preset}» (trong · tong_hop · {', '.join(P.SUBJECT_PRESETS)})")
    d = asdict(p)
    sai: list[str] = []

    def tron(dich: dict, them: dict, tien_to: str) -> None:
        for k, v in them.items():
            if k not in dich:
                sai.append(tien_to + k)
            elif isinstance(v, dict) and isinstance(dich[k], dict):
                tron(dich[k], v, f"{tien_to}{k}.")
            else:
                dich[k] = v
    tron(d, u.get("tham_so") or {}, "")
    if sai:
        raise ValueError(f"khoá tham số không có trong RetouchParams: {sai}")
    d["pipeline_version"] = recipe
    return P.RetouchParams.from_dict(d), recipe


def _kiem_retouch_con(arg: str) -> dict[str, Any]:
    v = json.loads(arg)
    eng = Path(v["engine"])
    sys.path.insert(0, str(eng))
    try:
        _, recipe = _tham_so_retouch(v["ung_vien"], eng)
    except Exception as e:  # noqa: BLE001
        return {"loi": str(e)}
    return {"ok": True, "recipe": recipe}


def do_mong_mat(truoc_u8: np.ndarray, sau_u8: np.ndarray, faces) -> float | None:
    """Dịch chuyển lớn nhất (px) của vùng mống mắt giữa trước/sau — `phaseCorrelate` trên ô 4r quanh tâm."""
    if not faces or truoc_u8.shape != sau_u8.shape:
        return None
    a = cv2.cvtColor(truoc_u8, cv2.COLOR_BGR2GRAY).astype(np.float32)
    b = cv2.cvtColor(sau_u8, cv2.COLOR_BGR2GRAY).astype(np.float32)
    h, w = a.shape
    lon = 0.0
    for f in faces:
        r = max(4, int(round(float(f.iris_r_px) * 2)))
        for tam in (f.eye_l, f.eye_r):
            x, y = int(round(float(tam[0]))), int(round(float(tam[1])))
            x0, y0, x1, y1 = max(0, x - r), max(0, y - r), min(w, x + r), min(h, y + r)
            if x1 - x0 < 8 or y1 - y0 < 8:
                continue
            cua = cv2.createHanningWindow((x1 - x0, y1 - y0), cv2.CV_32F)
            (dx, dy), _ = cv2.phaseCorrelate(a[y0:y1, x0:x1], b[y0:y1, x0:x1], cua)
            lon = max(lon, math.hypot(dx, dy))
    return round(lon, 3)


def _chay_retouch_con(tep_viec: str) -> dict[str, Any]:
    v = json.loads(Path(tep_viec).read_text(encoding="utf-8"))
    eng = Path(v["engine"])
    sys.path.insert(0, str(eng))
    from retouch import core, geometry, landmarks, pipeline  # noqa: E402
    from retouch import params as P  # noqa: E402

    p, recipe = _tham_so_retouch(v["ung_vien"], eng)
    t = pipeline._tuning()
    bat = {"identity": True, "mong_mat": True, "kenh": True, **v.get("bat", {})}
    ra_dir = Path(v["ra"])
    ra_dir.mkdir(parents=True, exist_ok=True)
    rss_nen = _rss_dinh_mb()
    kq: dict[str, Any] = {}
    giay: list[float] = []
    for c in v["kich_ban"]:
        hard: dict[str, Any] = {}
        try:
            anh, _ = pipeline._load(c["nguon"], int(v["kho"]))
        except Exception as e:  # noqa: BLE001
            kq[c["id"]] = {"tep": None, "hard": {"doc_duoc": _ket(False, ghi=str(e)[:200])},
                           "giay": None, "ram_mb": None}
            continue
        t0 = time.perf_counter()
        try:
            sau = pipeline.apply(anh, p, t, quality="exact")
        except Exception as e:  # noqa: BLE001 — engine ứng viên nổ = hard check đỏ, không sập cả ma trận
            kq[c["id"]] = {"tep": None, "hard": {"chay_duoc": _ket(False, ghi=f"{type(e).__name__}: {e}"[:300])},
                           "giay": None, "ram_mb": None}
            continue
        g = time.perf_counter() - t0
        giay.append(g)
        kho_mong = anh.shape[:2] if geometry.is_identity(p.crop) else None
        hard = kiem_cung_anh(sau, nguon=anh, kho_mong=kho_mong, bat={"kenh": bat["kenh"], "ngoai_mat_na": False})
        u8_truoc, u8_sau = core.to_u8(anh), core.to_u8(np.nan_to_num(sau))
        if bat["identity"]:
            rong = pipeline.apply(anh, P.RetouchParams(pipeline_version=recipe), t, quality="exact")
            d = int(np.abs(core.to_u8(rong).astype(np.int16) - u8_truoc.astype(np.int16)).max()) \
                if rong.shape == anh.shape else 255
            hard["identity"] = _ket(d == 0, d, 0, "tham số rỗng phải trả đúng ảnh gốc (0/255)")
        if bat["mong_mat"]:
            faces = landmarks.detect(anh)
            m = do_mong_mat(u8_truoc, u8_sau, faces)
            hard["mong_mat"] = (_ket(None, None, v["nguong_mong_mat"], "không có mặt / khác khổ") if m is None
                                else _ket(m <= v["nguong_mong_mat"], m, v["nguong_mong_mat"]))
        dich = ra_dir / f"{_bam(c['id'])}.png"
        core.imwrite(dich, u8_sau)
        kq[c["id"]] = {"tep": str(dich), "hard": hard, "giay": round(g, 3), "ram_mb": None}
    dinh = _rss_dinh_mb()
    return {"ra": kq, "hieu_nang": {"nguon_so": "đo trong tiến trình con riêng", "recipe": recipe,
                                     "giay_trung_vi": _trung_vi(giay), "ram_mb_dinh": dinh,
                                     "ram_mb_tang": round(dinh - rss_nen, 1)}}


# ═══════════════════════════════════════════════════════════════════════════════════════════════
# CLI
# ═══════════════════════════════════════════════════════════════════════════════════════════════

def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv and argv[0] in ("_kiem-retouch", "_chay-retouch"):     # cửa tiến trình con, không cho người
        f = _kiem_retouch_con if argv[0] == "_kiem-retouch" else _chay_retouch_con
        print(json.dumps(f(argv[1]), ensure_ascii=False), flush=True)
        return 0
    ap = argparse.ArgumentParser(prog="cham_mu.py", description="Bàn chấm mù A/B (HM-AI-17 + HM-KT-22).")
    sub = ap.add_subparsers(dest="lenh", required=True)
    a = sub.add_parser("dung", help="kiểm trước → chạy ma trận → hard check → dựng phiên mù")
    a.add_argument("ke_hoach")
    a.add_argument("--seed", type=int)
    a.add_argument("--ra", help="thư mục phiên (mặc định scratchpad-wf/<tháng>/cham-mu/<giờ>-<tên>)")
    a.add_argument("--kho", type=int, default=KHO_TRANG, help="cạnh dài ảnh trên trang (0 = giữ nguyên)")
    a.add_argument("--png", action="store_true", help="ảnh trên trang dạng PNG (mặc định JPEG q95 4:4:4)")
    a.add_argument("--khong-doi-chung", action="store_true", help="không chèn hai cặp đối chứng")
    a.add_argument("--mo", action="store_true", help="dựng xong thì mở trang chấm luôn")
    b = sub.add_parser("mo", help="mở trang chấm (máy phục vụ 127.0.0.1, ghi phieu.jsonl)")
    b.add_argument("thu_muc")
    b.add_argument("--cong", type=int, default=0)
    b.add_argument("--khong-mo-trinh-duyet", action="store_true")
    b.add_argument("--ranh-phut", type=float, default=90)
    c = sub.add_parser("tong-hop", help="mở khoá + đếm → bao-cao.md / bao-cao.json")
    c.add_argument("thu_muc")
    c.add_argument("--phieu", help="file .jsonl tải từ trang (khi chấm không qua máy phục vụ)")
    ns = ap.parse_args(argv)
    try:
        if ns.lenh == "dung":
            p = dung_phien(ns.ke_hoach, seed=ns.seed, ra=ns.ra, kho=ns.kho, png=ns.png,
                           doi_chung=not ns.khong_doi_chung)
            ph = json.loads((p / "phien.json").read_text(encoding="utf-8"))
            print(f"✓ Phiên {ph['phien']}: {ph['so_cap']} cặp · {len(ph['loai_bo_vi_hard_check'])} cặp loại vì "
                  f"hard check · {ph['giay_dung_ma_tran']} s\n  {p}")
            if ns.mo:
                mo(p)
        elif ns.lenh == "mo":
            mo(ns.thu_muc, cong=ns.cong, mo_trinh_duyet=not ns.khong_mo_trinh_duyet, ranh_phut=ns.ranh_phut)
        else:
            kq = tong_hop(ns.thu_muc, phieu=ns.phieu)
            print((Path(ns.thu_muc) / "bao-cao.md").read_text(encoding="utf-8"))
            print(f"✓ {kq['so_phieu']} phiếu · {kq['so_cap']} cặp")
    except LoiKeHoach as e:
        print(f"✗ {e}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
