#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
LÔ RETOUCH KHÔNG MỞ APP — một lệnh áp preset cho cả thư mục rồi xuất, hoặc canh một thư mục nóng
(HM-KT-21).

    # xuất một lần (chạy lô qua đêm)
    engine/.venv/bin/python engine/tools/sky_lo.py xuat --vao "/Thẻ nhớ/Buổi A" --ra ~/Desktop/Giao \
        --preset "color/soat-mau-kiem-tra" --preset "Da nhẹ nữ 55"

    # canh thư mục nóng (máy tether đổ ảnh vào ⇒ tự áp preset nền của buổi) — tới khi bấm ⌃C
    engine/.venv/bin/python engine/tools/sky_lo.py canh --vao "/Tether/Buổi A" --ra ~/Desktop/Giao \
        --preset "Màu nền buổi A"

    engine/.venv/bin/python engine/tools/sky_lo.py do-dang              # lô bị ngắt giữa chừng
    engine/.venv/bin/python engine/tools/sky_lo.py chay-tiep <mã lô>    # hoặc --tat-ca
    engine/.venv/bin/python engine/tools/sky_lo.py bo <mã lô>
    engine/.venv/bin/python engine/tools/sky_lo.py cong-thuc --preset … # in params sẽ gửi (đối chiếu)

Bản cài: thay `engine/.venv/bin/python engine/tools/sky_lo.py` bằng
`"/Applications/Retouch Engine.app/Contents/Resources/engine/.venv/bin/python" "…/engine/tools/sky_lo.py"`.

=================================================================================================
MỘT CỬA — lệnh này KHÔNG có đường xuất của riêng nó
=================================================================================================
Hai đường xuất lệch nhau là rủi ro số một của đặc tả. Nên lệnh này không gọi `render_file` bằng
tay: nó KHỞI ĐỘNG ENGINE Y NHƯ `server/serve.py` (trần luồng · `ramtran` đọc RAM máy · nạp
`service`), dựng máy chủ HTTP của chính engine trên 127.0.0.1 cổng rảnh TRONG tiến trình này, rồi
đi đúng cửa app đi: `POST /jobs` (kiểm-sớm mọi trường) → `JOBS` → `_render_batch` (số suất song
song theo `ramtran`, ủ decode, đánh số trong lô) → `render_file` → ghi atomic + bền (`ghi_ben`) →
SỔ LÔ BỀN (`settings.soLo`, HM-KT-05). Tiến độ đọc qua SSE `/jobs/{id}/events` như app. Học ý
«một bộ điều phối cho mọi cửa vào» của repo Concat (AGPL — chỉ học ý, không chép mã).

`params` từng ảnh = đúng thứ APP gửi cho một ảnh VỪA NẠP được bấm các preset ấy: cây
`defaultParams()` rồi `applySectionValues` từng preset. Ba bảng của vòng lặp ấy (cây ảnh mới,
phạm vi từng tab, khoá cũ) đọc từ FILE SINH `sky_lo_cong_thuc.sinh.json` — sinh từ chính
`app/src/lib/types.ts` (`npm run sinh:retouch:lo`), không chép tay. Gate `check:lo:khongapp`
đỏ khi file sinh lệch mã app, khi công thức Python lệch đường app thật (tsx), và khi file xuất
của lệnh lệch file xuất của đường app dù MỘT byte.

=================================================================================================
LUẬT
=================================================================================================
· KHÔNG TỰ CHẠY NỀN: không launchd, không daemon. `canh` chạy ở tiền cảnh tới khi Boss bấm ⌃C
  (hoặc `--mot-vong`). Tắt terminal là tắt lệnh.
· ⌃C = BẤM DỪNG: huỷ lô đang chạy ở ranh giới bước kế (đúng cửa `DELETE /jobs/{id}` của nút Dừng),
  sổ lô bị xoá như Dừng trong app. Tiến trình CHẾT (kill -9, mất điện, tắt máy) thì sổ ở lại ⇒
  `sky_lo.py do-dang` / `chay-tiep`, hoặc mở app: hộp «Lô xuất bị ngắt giữa chừng» hỏi như mọi lô.
· Lô của lệnh ĐANG CHẠY không bao giờ bị app mời chạy tiếp (`so_lo_xuat._chu_con_song` nhận ra
  tiến trình `sky_lo`).
· `canh`: ảnh nào đã có file ra (giải mã được, đúng tên `<tên><hậu tố>.<đuôi>`) thì KHÔNG làm lại
  — nên dừng/chạy lại lệnh không đẻ « (2)»; file đang được máy tether ghi (cỡ/mtime còn đổi, hoặc
  mới hơn `--on-dinh` giây) chờ vòng sau; nhiều file cùng tên gốc (RAW + JPEG) thì chỉ làm MỘT
  (thứ tự `--uu-tien-duoi`). Thư mục ra nằm trong thư mục vào ⇒ từ chối (ảnh ra thành ảnh vào).
· Hai engine cùng chạy (app đang mở + lệnh này) là hai bộ model trong RAM — nên chạy lô lớn khi
  app đã đóng. Tên file không bao giờ đè nhau (`_dat_cho_xuat` giữ chỗ bằng `O_EXCL`).

Mã thoát: 0 xong trọn · 1 có ảnh bị bỏ qua (lỗi từng ảnh, lô vẫn xong) · 2 lô hỏng / sai tham số
/ engine từ chối · 130 Boss bấm ⌃C.
"""
from __future__ import annotations

import argparse
import copy
import http.client
import json
import os
import signal
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterator

_ENGINE = Path(__file__).resolve().parent.parent
for _p in (str(_ENGINE / "server"), str(_ENGINE)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

FILE_SINH = Path(__file__).with_name("sky_lo_cong_thuc.sinh.json")
#: Đuôi ưu tiên khi nhiều file cùng tên gốc (máy chụp RAW + JPEG): ảnh đã qua máy ảnh xử lý trước.
UU_TIEN_DUOI = ".jpg,.jpeg,.heic,.heif,.png,.tif,.tiff,.cr3,.cr2,.nef,.arw,.webp,.bmp"
#: Trần số ảnh MỘT lần gửi của `canh` — lô dài hơn chia vòng (vòng sau nhặt tiếp).
TRAN_MOT_LO_CANH = 200
#: Trần liệt kê một thư mục (`service.list_photos`) — app dừng ở 2 000 cho dải phim; lệnh lô rộng hơn.
TRAN_LIET_KE = 50_000


#: stdout THẬT của lệnh — kết quả (tiến độ, JSON). Nhật ký engine (`service.log` in ra `sys.stdout`
#: lúc gọi) bị `main` dời sang stderr, để `cong-thuc`/`do-dang --json` ra JSON sạch đọc được bằng máy.
_RA = sys.stdout


def _in(*a: Any) -> None:
    print(*a, file=_RA, flush=True)


def _in_loi(*a: Any) -> None:
    print(*a, file=sys.stderr, flush=True)


# =================================================================================================
# CÔNG THỨC — thuần, không nạp engine. Chạy lại ĐÚNG vòng lặp của `applySectionValues` (types.ts)
# =================================================================================================

def doc_du_lieu_app(duong: Path = FILE_SINH) -> dict[str, Any]:
    du = json.loads(duong.read_text("utf-8"))
    for k in ("anhMoi", "phamVi", "tachCu"):
        if k not in du:
            raise ValueError(f"{duong}: file sinh thiếu khoá {k!r} — chạy lại `npm run sinh:retouch:lo`")
    return du


def _tach_khoa_cu(values: dict[str, Any], tach_cu: dict[str, list[str]]) -> dict[str, Any]:
    """`splitLegacyValues` của types.ts — khoá cũ rải sang khoá mới CHƯA có; không sửa bảng gốc."""
    out = values
    for cu, moi in tach_cu.items():
        if cu not in values:
            continue
        for k in moi:
            if k in values:
                continue
            if out is values:
                out = dict(values)
            out[k] = values[cu]
    return out


def ap_preset(params: dict[str, Any], tab: str, values: dict[str, Any], du: dict[str, Any]) -> None:
    """
    `applySectionValues(params, tab, values)` — GHI TẠI CHỖ mọi trường trong phạm vi tab: khoá có
    trong preset thì lấy giá trị preset, vắng thì về mặc định của ẢNH MỚI; khoá ngoài phạm vi (nét
    cọ, đốm tắt, mặt riêng, LUT trong preset Màu…) bị BỎ — y như app.
    """
    given = _tach_khoa_cu(values, du["tachCu"])
    for duong in du["phamVi"][tab]:
        g, f = duong.split(".", 1)
        nguon = given[duong] if duong in given else du["anhMoi"][g][f]
        params[g][f] = copy.deepcopy(nguon)


def cong_thuc_anh_moi(presets: list["Preset"], du: dict[str, Any]) -> dict[str, Any]:
    """`params` app gửi cho một ảnh VỪA NẠP được bấm lần lượt các preset (thứ tự = thứ tự bấm)."""
    p = copy.deepcopy(du["anhMoi"])
    for pr in presets:
        ap_preset(p, pr.tab, pr.values, du)
    return p


# =================================================================================================
# PRESET — tìm theo đường dẫn file · mã `<tab>/<tên file>` (như `GET /presets`) · tên hiển thị
# =================================================================================================

@dataclass
class Preset:
    id: str
    ten: str
    tab: str
    values: dict[str, Any]


def _doc_preset(f: Path, tabs: set[str]) -> Preset:
    rec = json.loads(f.read_text("utf-8"))
    if not isinstance(rec, dict) or not isinstance(rec.get("values"), dict):
        raise ValueError(f"{f}: không phải file preset (thiếu bảng «values»)")
    # «Thư mục là sự thật, không phải trường trong file» — luật của `GET /presets`.
    tab = f.parent.name if f.parent.name in tabs else str(rec.get("section") or "")
    if tab not in tabs:
        raise ValueError(f"{f}: không rõ preset thuộc tab nào (thư mục «{f.parent.name}»)")
    return Preset(id=f"{tab}/{f.stem}", ten=str(rec.get("name") or f.stem), tab=tab,
                  values=rec["values"])


def tim_preset(chuoi: str, goc: Path, tabs: set[str]) -> Preset:
    f = Path(chuoi).expanduser()
    if f.suffix.lower() == ".json" and f.is_file():
        return _doc_preset(f, tabs)
    if "/" in chuoi:
        tab, _, ten_file = chuoi.partition("/")
        f = goc / tab / f"{ten_file}.json"
        if tab in tabs and f.is_file():
            return _doc_preset(f, tabs)
    co: list[Preset] = []
    for d in sorted(goc.iterdir()) if goc.is_dir() else []:
        if not d.is_dir() or d.name.startswith(".") or d.name not in tabs:
            continue
        for f in sorted(d.glob("*.json")):
            try:
                pr = _doc_preset(f, tabs)
            except (OSError, ValueError):
                continue
            co.append(pr)
    khop = [p for p in co if p.ten == chuoi] or [p for p in co if p.ten.casefold() == chuoi.casefold()]
    if len(khop) == 1:
        return khop[0]
    ds = "\n".join(f"    {p.id}   «{p.ten}»" for p in co) or "    (chưa có preset nào)"
    if len(khop) > 1:
        raise LookupError(f"Nhiều preset cùng tên «{chuoi}» — gọi bằng mã:\n"
                          + "\n".join(f"    {p.id}" for p in khop))
    raise LookupError(f"Không thấy preset «{chuoi}» trong {goc}. Có:\n{ds}")


# =================================================================================================
# ENGINE TRONG TIẾN TRÌNH — khởi động y `serve.py`, máy chủ HTTP của chính engine trên 127.0.0.1
# =================================================================================================

def nap_engine(thu_muc_cau_hinh: Path | None = None) -> Any:
    """
    Khởi động engine như `server/serve.py`: `import serve` đặt trần luồng + `ramtran` đọc RAM máy
    TRƯỚC khi nạp `service` (hai thứ ấy đọc env đúng một lần lúc nạp thư viện), rồi áp núm GPU màu
    đã lưu như `serve()`. `thu_muc_cau_hinh` chỉ cho phép thử — Boss dùng thư mục của app.
    """
    import serve                                   # noqa: F401 — side effect: boot của engine
    try:
        import cv2
    except ImportError as exc:
        # Python trần (không qua mồi `.venv/bin/python`) — hỏng NGAY thay vì báo lỗi từng ảnh.
        raise RuntimeError(f"{sys.executable} thiếu thư viện của engine ({exc}) — chạy lệnh bằng "
                           f"{_ENGINE / '.venv' / 'bin' / 'python'}") from exc
    cv2.setNumThreads(serve._CAP)
    import service
    if thu_muc_cau_hinh is not None:
        thu_muc_cau_hinh.mkdir(parents=True, exist_ok=True)
        service._CONFIG_ROOT = thu_muc_cau_hinh
    service._ap_gpu_mau_tu_cau_hinh()
    return service


class MayNoi:
    """Máy chủ HTTP của engine (`service.Handler`) trên 127.0.0.1 cổng rảnh — sống đúng bằng lệnh."""

    def __init__(self, service: Any) -> None:
        from http.server import ThreadingHTTPServer
        self._httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
        self._httpd.daemon_threads = True
        self.cong = int(self._httpd.server_address[1])
        self._th = threading.Thread(target=self._httpd.serve_forever, daemon=True,
                                    name="sky-lo-http")

    def __enter__(self) -> "MayNoi":
        self._th.start()
        return self

    def __exit__(self, *_: Any) -> None:
        self._httpd.shutdown()
        self._httpd.server_close()

    def goi(self, method: str, duong: str, body: Any = None, timeout: float = 60.0) -> tuple[int, Any]:
        c = http.client.HTTPConnection("127.0.0.1", self.cong, timeout=timeout)
        try:
            data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
            c.request(method, duong, body=data,
                      headers={"Content-Type": "application/json"} if data is not None else {})
            r = c.getresponse()
            tho = r.read()
            try:
                return r.status, json.loads(tho or b"null")
            except ValueError:
                return r.status, tho.decode("utf-8", "replace")
        finally:
            c.close()

    def su_kien(self, jid: str) -> Iterator[dict[str, Any]]:
        """Khung SSE của job tới khung `done` (phát SAU khi engine đã dọn + đóng sổ lô)."""
        c = http.client.HTTPConnection("127.0.0.1", self.cong, timeout=None)
        try:
            c.request("GET", f"/jobs/{jid}/events")
            r = c.getresponse()
            if r.status != 200:
                raise RuntimeError(f"/jobs/{jid}/events trả {r.status}")
            while True:
                dong = r.readline()
                if not dong:
                    return
                if not dong.startswith(b"data:"):
                    continue
                try:
                    ev = json.loads(dong[5:].strip())
                except ValueError:
                    continue
                yield ev
                if ev.get("type") == "done":
                    return
        finally:
            c.close()


def _loi_engine(ma: int, ket: Any) -> str:
    if isinstance(ket, dict):
        return str(ket.get("error") or ket.get("message") or ket)
    return f"HTTP {ma}: {ket}"


def theo_doi(may: MayNoi, jid: str, tong: int, dung: threading.Event) -> tuple[str, int, int]:
    """
    In tiến độ một job tới khung `done`. `dung` bật (⌃C) ⇒ gửi `DELETE /jobs/{id}` MỘT lần — cửa
    của nút Dừng — rồi tiếp tục đọc tới khung `done` (engine dừng ở ranh giới bước kế, dọn sổ).
    Trả (trạng thái cuối, số ảnh xong, số ảnh bỏ qua).
    """
    xong = bo = 0
    het = threading.Event()

    def canh_huy() -> None:
        while not het.is_set():
            if dung.wait(0.25):
                may.goi("DELETE", f"/jobs/{jid}")
                return

    threading.Thread(target=canh_huy, daemon=True, name="sky-lo-huy").start()
    trang = "failed"
    for ev in may.su_kien(jid):
        if ev.get("type") == "done":
            trang = str(ev.get("state") or "failed")
            if ev.get("error"):
                _in_loi(f"  ✗ {ev['error']}")
            break
        pha = ev.get("phase")
        if pha == "done":
            xong += 1
            outs = ev.get("outputs") or [ev.get("output") or {}]
            ten = " · ".join(str(o.get("output") or "?") for o in outs if isinstance(o, dict))
            _in(f"  [{xong + bo}/{tong}] {Path(str(ev.get('path') or '')).name} → {ten}")
        elif pha == "skipped":
            bo += 1
            sk = ev.get("skipped") or {}
            _in_loi(f"  [{xong + bo}/{tong}] BỎ QUA {sk.get('name')}: {sk.get('error')}")
    het.set()
    return trang, xong, bo


# =================================================================================================
# LỆNH
# =================================================================================================

def _thiet_lap(a: argparse.Namespace, lenh: str, vao: str | None) -> dict[str, Any]:
    """`settings` của `POST /jobs` — cùng khoá, cùng luật «vắng = mặc định» với hộp Xuất của app."""
    fmt = a.dinh_dang
    st: dict[str, Any] = {"outputDir": str(Path(a.ra).expanduser().resolve()), "suffix": a.hau_to,
                          "format": fmt}
    if fmt == "jpg":
        st["quality"] = int(a.chat_luong)
    if a.exif != "copy":
        st["exifOut"] = a.exif
    if a.lam_net != "tat":
        st["lamNetXuat"] = a.lam_net
    st["design"] = False
    if a.canh_dai:
        st["maxLongEdge"] = int(a.canh_dai)
    if a.nhanh:
        st["fastResize"] = True
    st["soLo"] = True
    # Nhãn nguồn — engine không đọc (render_file bỏ qua khoá lạ); sổ lô mang nó để `canh` nhận lại
    # lô của mình sau khi chết, và hộp «Lô xuất bị ngắt» của app nói được «lô chạy bằng lệnh».
    st["loKhongApp"] = {"lenh": lenh, **({"vao": vao} if vao else {})}
    return st


def _nap_preset(a: argparse.Namespace, service: Any, du: dict[str, Any]) -> list[Preset]:
    tabs = set(du["phamVi"])
    goc = service._presets_dir()
    return [tim_preset(s, goc, tabs) for s in (a.preset or [])]


def _anh_vao(duong_vao: list[str], service: Any, de_quy: bool) -> list[str]:
    ext = service.Handler.IMAGE_EXT
    ra: list[str] = []
    for s in duong_vao:
        p = Path(s).expanduser()
        if p.is_dir():
            files, _, cut = service.list_photos(p, ext, depth=64 if de_quy else 0, limit=TRAN_LIET_KE)
            if cut:
                _in_loi(f"  ! {p}: hơn {TRAN_LIET_KE} ảnh — phần sau bị cắt, chia thư mục ra")
            ra.extend(f["path"] for f in files)
        elif p.is_file():
            if p.suffix.lower() not in ext:
                raise ValueError(f"{p}: engine không đọc đuôi «{p.suffix}»")
            ra.append(str(p.resolve()))
        else:
            raise ValueError(f"{p}: không có file/thư mục này")
    return ra


def _gui_lo(may: MayNoi, photos: list[dict[str, Any]], settings: dict[str, Any]) -> str:
    ma, ket = may.goi("POST", "/jobs", {"apiVersion": "1", "photos": photos, "settings": settings})
    if ma != 202 or not isinstance(ket, dict) or not ket.get("id"):
        raise RuntimeError(f"engine từ chối lô: {_loi_engine(ma, ket)}")
    return str(ket["id"])


def _ma_thoat(trang: str, bo: int, dung: threading.Event) -> int:
    if dung.is_set():
        return 130
    if trang != "done":
        return 2
    return 1 if bo else 0


def lenh_xuat(a: argparse.Namespace, service: Any, du: dict[str, Any], dung: threading.Event) -> int:
    presets = _nap_preset(a, service, du)
    anh = _anh_vao(a.vao, service, a.de_quy)
    if not anh:
        _in_loi("Không có ảnh nào để xuất.")
        return 2
    params = cong_thuc_anh_moi(presets, du)
    photos = [{"path": p, "params": params} for p in anh]
    st = _thiet_lap(a, "xuat", ";".join(str(Path(v).expanduser()) for v in a.vao))
    _in(f"▸ {len(anh)} ảnh · preset: {', '.join(p.id for p in presets) or '(không — ảnh mặc định)'}"
        f" → {st['outputDir']}")
    with MayNoi(service) as may:
        jid = _gui_lo(may, photos, st)
        _in(f"▸ lô {jid} (sổ lô bền — chết giữa chừng thì `sky_lo.py chay-tiep {jid}`)")
        trang, xong, bo = theo_doi(may, jid, len(photos), dung)
    _in(f"■ {trang}: {xong} ảnh xong · {bo} bỏ qua")
    return _ma_thoat(trang, bo, dung)


def _da_co_file_ra(src: Path, st: dict[str, Any], pipeline: Any, so_lo_xuat: Any) -> bool:
    """Ảnh này đã có file ra hợp lệ ở thư mục ra chưa — theo đúng tên `render_file` sẽ đặt."""
    goc = Path(st["outputDir"])
    stem = f"{src.stem}{st.get('suffix', '_retouched')}"
    fmt = "tif" if st["format"] == "tiff" else st["format"]
    # PNG: `render_file` ép PNG khi ảnh cần kênh alpha (nền trong suốt / nguồn có alpha).
    for f in dict.fromkeys((fmt, "png")):
        ten = pipeline._ten_an_toan(stem, f)[0]
        if so_lo_xuat.kiem_file_xuat(goc / ten, 0.0):
            return True
    return False


def lenh_canh(a: argparse.Namespace, service: Any, du: dict[str, Any], dung: threading.Event) -> int:
    import so_lo_xuat
    from retouch import pipeline

    vao = Path(a.vao).expanduser().resolve()
    ra = Path(a.ra).expanduser().resolve()
    if not vao.is_dir():
        _in_loi(f"{vao}: không phải thư mục")
        return 2
    if ra == vao or vao in ra.parents:
        _in_loi(f"Thư mục ra {ra} nằm trong thư mục vào {vao} — ảnh ra sẽ bị coi là ảnh vào. "
                f"Chọn thư mục ra ở chỗ khác.")
        return 2
    _nap_preset(a, service, du)                    # hỏng tên preset thì chết NGAY, không phải ở vòng đầu
    st_mau = _thiet_lap(a, "canh", str(vao))
    uu_tien = [d.strip().lower() for d in a.uu_tien_duoi.split(",") if d.strip()]
    hang = {d: i for i, d in enumerate(uu_tien)}
    ext = service.Handler.IMAGE_EXT
    #: path → (cỡ, mtime_ns) lần nhìn trước; ổn định = trùng lần trước + cũ hơn `--on-dinh` giây.
    nhin: dict[str, tuple[int, int]] = {}
    #: path → (cỡ, mtime_ns) đã gửi (xong / bỏ qua / nhường tên) — file ĐỔI thì xét lại.
    da_gui: dict[str, tuple[int, int]] = {}
    bo_tong = 0
    _in(f"▸ canh {vao} → {ra} · nhịp {a.nhip:g} s · ⌃C để dừng")
    with MayNoi(service) as may:
        # Lô của CHÍNH thư mục này bị ngắt ở lần trước (lệnh chết) ⇒ chạy tiếp TRƯỚC: nó dọn chỗ giữ
        # 0 byte mang tên cuối, không thì vòng quét dưới thấy «chưa có file ra» và đẻ « (2)».
        ma, ds = may.goi("GET", "/jobs/do-dang")
        for lo in (ds or {}).get("lo", []) if ma == 200 else []:
            if (lo.get("loKhongApp") or {}).get("vao") != str(vao) or dung.is_set():
                continue
            ma2, ket = may.goi("POST", f"/jobs/do-dang/{lo['id']}/chay-tiep")
            if ma2 == 202 and isinstance(ket, dict) and ket.get("id"):
                _in(f"▸ chạy tiếp lô bị ngắt {lo['id']} — còn {lo.get('conLai')} ảnh")
                trang, _, bo = theo_doi(may, str(ket["id"]), int(lo.get("conLai") or 0), dung)
                bo_tong += bo
        lan = 0
        while not dung.is_set():
            lan += 1
            files, _, _ = service.list_photos(vao, ext, depth=0, limit=TRAN_LIET_KE)
            gio = time.time()
            san: dict[str, Path] = {}
            for fi in files:
                p = Path(fi["path"])
                try:
                    s = p.stat()
                except OSError:
                    continue
                dau = (s.st_size, s.st_mtime_ns)
                truoc, nhin[str(p)] = nhin.get(str(p)), dau
                if da_gui.get(str(p)) == dau:
                    continue
                if truoc != dau or gio - s.st_mtime < a.on_dinh or s.st_size <= 0:
                    continue                        # máy tether còn đang ghi — vòng sau
                if _da_co_file_ra(p, st_mau, pipeline, so_lo_xuat):
                    da_gui[str(p)] = dau
                    continue
                ton = san.get(p.stem)
                if ton is None or hang.get(p.suffix.lower(), 99) < hang.get(ton.suffix.lower(), 99):
                    if ton is not None:
                        da_gui[str(ton)] = nhin[str(ton)]
                        _in(f"  · {ton.name}: cùng tên gốc với {p.name} — chỉ xuất {p.name}")
                    san[p.stem] = p
                else:
                    da_gui[str(p)] = dau
                    _in(f"  · {p.name}: cùng tên gốc với {ton.name} — chỉ xuất {ton.name}")
            lo_anh = sorted(san.values())[:TRAN_MOT_LO_CANH]
            if lo_anh:
                # Đọc lại preset MỖI lô: Boss sửa preset nền trong app giữa buổi thì ảnh VỀ SAU nhận bản mới.
                params = cong_thuc_anh_moi(_nap_preset(a, service, du), du)
                photos = [{"path": str(p), "params": params} for p in lo_anh]
                jid = _gui_lo(may, photos, dict(st_mau))
                _in(f"▸ {len(photos)} ảnh mới — lô {jid}")
                trang, _, bo = theo_doi(may, jid, len(photos), dung)
                bo_tong += bo
                for p in lo_anh:
                    da_gui[str(p)] = nhin[str(p)]
                if trang != "done" and not dung.is_set():
                    _in_loi(f"  ✗ lô {jid} {trang} — thử lại ở vòng sau nếu file đổi")
                continue                            # quét lại ngay: ảnh mới đổ vào trong lúc xuất
            if a.mot_vong and lan >= 2:
                break
            dung.wait(a.nhip)
    return 130 if dung.is_set() else (1 if bo_tong else 0)


def lenh_do_dang(a: argparse.Namespace, service: Any, du: dict[str, Any], dung: threading.Event) -> int:
    with MayNoi(service) as may:
        ma, ket = may.goi("GET", "/jobs/do-dang")
    if ma != 200:
        _in_loi(_loi_engine(ma, ket))
        return 2
    ds = ket.get("lo") or []
    if a.json:
        _in(json.dumps(ds, ensure_ascii=False))
        return 0
    if not ds:
        _in("Không có lô nào bị ngắt giữa chừng.")
    for lo in ds:
        nguon = (lo.get("loKhongApp") or {}).get("lenh")
        _in(f"{lo['id']}  {time.strftime('%H:%M %d/%m', time.localtime(lo['batDau']))}  "
            f"xong {lo['xong']}/{lo['tong']} · còn {lo['conLai']} · {lo['dinhDang'].upper()} "
            f"→ {lo.get('thuMuc') or '?'}" + (f"  (lệnh {nguon})" if nguon else "  (app)")
            + (f"  ! thiếu nguồn {lo['soThieuNguon']}" if lo.get("soThieuNguon") else ""))
    return 0


def lenh_chay_tiep(a: argparse.Namespace, service: Any, du: dict[str, Any], dung: threading.Event) -> int:
    ma_thoat = 0
    with MayNoi(service) as may:
        ids = [a.ma] if a.ma else []
        if a.tat_ca:
            ma, ket = may.goi("GET", "/jobs/do-dang")
            ids = [lo["id"] for lo in (ket or {}).get("lo", [])] if ma == 200 else []
        if not ids:
            _in_loi("Không có lô nào để chạy tiếp (đưa mã lô, hoặc --tat-ca).")
            return 2
        for jid in ids:
            if dung.is_set():
                break
            ma, ket = may.goi("POST", f"/jobs/do-dang/{jid}/chay-tiep")
            if ma == 200:
                _in(f"■ lô {jid}: mọi ảnh đã xong ({ket.get('daXongTruoc')}) — không còn gì để chạy")
                continue
            if ma != 202:
                _in_loi(f"✗ lô {jid}: {_loi_engine(ma, ket)}")
                ma_thoat = 2
                continue
            _in(f"▸ chạy tiếp lô {jid} — {ket.get('daXongTruoc')} ảnh đã xong, "
                f"dọn {ket.get('donDep')} file dở, còn {ket.get('total')}")
            trang, xong, bo = theo_doi(may, str(ket["id"]), int(ket.get("total") or 0), dung)
            _in(f"■ {trang}: {xong} ảnh xong · {bo} bỏ qua")
            ma_thoat = max(ma_thoat, _ma_thoat(trang, bo, dung))
    return ma_thoat


def lenh_bo(a: argparse.Namespace, service: Any, du: dict[str, Any], dung: threading.Event) -> int:
    with MayNoi(service) as may:
        ma, ket = may.goi("DELETE", f"/jobs/do-dang/{a.ma}")
    if ma != 200:
        _in_loi(_loi_engine(ma, ket))
        return 2
    _in(f"■ đã bỏ lô {a.ma} — dọn {ket.get('donDep')} file dở, file đã xuất giữ nguyên")
    return 0


def lenh_cong_thuc(a: argparse.Namespace, service: Any, du: dict[str, Any], dung: threading.Event) -> int:
    _in(json.dumps(cong_thuc_anh_moi(_nap_preset(a, service, du), du), ensure_ascii=False))
    return 0


def _them_xuat(p: argparse.ArgumentParser) -> None:
    p.add_argument("--ra", required=True, help="thư mục ghi ảnh xuất")
    p.add_argument("--preset", action="append",
                   help="preset tab: mã «<tab>/<tên file>», tên hiển thị, hoặc đường file .json — "
                        "lặp lại để áp nhiều tab (thứ tự = thứ tự bấm trong app)")
    p.add_argument("--dinh-dang", choices=("jpg", "png", "tiff"), default="jpg")
    p.add_argument("--chat-luong", type=int, default=95, help="JPEG 1..100 (mặc định 95 như app)")
    p.add_argument("--canh-dai", type=int, default=None,
                   help="cạnh dài tối đa (px); vắng = khổ gốc")
    p.add_argument("--nhanh", action="store_true", help="thu nhỏ nhanh (như nút Nhanh của app)")
    p.add_argument("--exif", choices=("copy", "sach", "bo"), default="copy")
    p.add_argument("--lam-net", choices=("tat", "web", "in"), default="tat")
    p.add_argument("--hau-to", default="_retouched", help="hậu tố tên file (mặc định _retouched)")


def dung_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="sky_lo.py",
                                 description="Lô Retouch không mở app — áp preset rồi xuất (HM-KT-21)")
    ap.add_argument("--thu-muc-cau-hinh", type=Path, default=None, help=argparse.SUPPRESS)
    sub = ap.add_subparsers(dest="lenh", required=True)
    x = sub.add_parser("xuat", help="áp preset cho cả thư mục/ảnh rồi xuất một lần")
    x.add_argument("--vao", action="append", required=True, help="thư mục hoặc file ảnh (lặp được)")
    x.add_argument("--de-quy", action="store_true", help="lấy cả thư mục con")
    _them_xuat(x)
    c = sub.add_parser("canh", help="canh một thư mục nóng tới khi ⌃C")
    c.add_argument("--vao", required=True, help="thư mục nóng (máy tether đổ ảnh vào)")
    c.add_argument("--nhip", type=float, default=3.0, help="giây giữa hai lần quét (mặc định 3)")
    c.add_argument("--on-dinh", type=float, default=2.0,
                   help="file phải đứng yên bấy nhiêu giây mới lấy (mặc định 2)")
    c.add_argument("--uu-tien-duoi", default=UU_TIEN_DUOI,
                   help="thứ tự đuôi khi nhiều file cùng tên gốc (RAW + JPEG)")
    c.add_argument("--mot-vong", action="store_true", help="quét tới khi hết ảnh sẵn sàng rồi thoát")
    _them_xuat(c)
    d = sub.add_parser("do-dang", help="liệt kê lô bị ngắt giữa chừng")
    d.add_argument("--json", action="store_true")
    t = sub.add_parser("chay-tiep", help="chạy tiếp lô bị ngắt")
    t.add_argument("ma", nargs="?")
    t.add_argument("--tat-ca", action="store_true")
    b = sub.add_parser("bo", help="bỏ lô bị ngắt (giữ file đã xuất)")
    b.add_argument("ma")
    k = sub.add_parser("cong-thuc", help="in params sẽ gửi cho mỗi ảnh (đối chiếu)")
    k.add_argument("--preset", action="append")
    return ap


LENH = {"xuat": lenh_xuat, "canh": lenh_canh, "do-dang": lenh_do_dang, "chay-tiep": lenh_chay_tiep,
        "bo": lenh_bo, "cong-thuc": lenh_cong_thuc}


def main(argv: list[str] | None = None) -> int:
    a = dung_parser().parse_args(argv)
    cl = getattr(a, "chat_luong", None)
    if cl is not None and not (1 <= cl <= 100):
        _in_loi("--chat-luong phải trong 1..100")
        return 2
    global _RA
    _RA, sys.stdout = sys.stdout, sys.stderr
    try:
        return _chay(a)
    finally:
        sys.stdout = _RA


def _chay(a: argparse.Namespace) -> int:
    try:
        du = doc_du_lieu_app()
        service = nap_engine(a.thu_muc_cau_hinh)
    except Exception as exc:                        # noqa: BLE001
        _in_loi(f"Không khởi động được engine: {type(exc).__name__}: {exc}")
        return 2
    dung = threading.Event()
    # ⌃C lần 1 = bấm Dừng (huỷ ở ranh giới bước, dọn sổ); lần 2 = thoát ngay (sổ ở lại ⇒ chạy tiếp được).
    def _ctrl_c(*_: Any) -> None:
        if dung.is_set():
            _in_loi("\n■ thoát ngay — lô dở còn sổ, `sky_lo.py do-dang` để xem")
            os._exit(130)
        dung.set()
        _in_loi("\n■ đang dừng ở ranh giới bước kế… (⌃C lần nữa để thoát ngay)")
    cu = None
    try:
        cu = signal.signal(signal.SIGINT, _ctrl_c)
    except ValueError:
        pass                                        # không ở luồng chính (gọi từ phép thử)
    try:
        return LENH[a.lenh](a, service, du, dung)
    except (LookupError, ValueError, RuntimeError, OSError) as exc:
        _in_loi(f"✗ {exc}")
        return 2
    finally:
        if cu is not None:
            signal.signal(signal.SIGINT, cu)


if __name__ == "__main__":
    sys.exit(main())
