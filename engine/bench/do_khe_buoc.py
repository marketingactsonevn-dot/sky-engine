#!/usr/bin/env python3
"""
CỔNG DỪNG của HM-KT-06 (huỷ hợp tác `/preview` theo số thế hệ, cắt ở ranh bước) — đo KHE giữa hai
lời `step()` liên tiếp trên đường xem trước 1600 px, cho từng nhóm thanh kéo.

    engine/.venv/bin/python -u bench/do_khe_buoc.py ["<ảnh>" ...] [--khung N] [--json <file>]
    engine/.venv/bin/python -u bench/do_khe_buoc.py "<ảnh>" --tre N     # độ trễ buông→chốt, cũ ↔ huỷ

VÌ SAO ĐO CÁI NÀY TRƯỚC KHI VIẾT MỘT DÒNG HUỶ NÀO: huỷ hợp tác chỉ cắt được ở RANH BƯỚC (lời `step()`
trong `apply` — cùng móc mà đường xuất dùng làm điểm huỷ, xem `_moc_apply`). Một khung mà một khối liền
chiếm gần hết thời gian thì lượt cũ gần như luôn phải chạy HẾT khối ấy trước khi thấy cờ huỷ — lợi ích
co về 0, còn rủi ro (ô đệm ghi dở, khoá phiên) vẫn nguyên. Đặc tả: khe dài nhất ≥ 70 % cả khung ⇒ DỪNG.

ĐO GÌ, MỖI KHUNG:
  · mốc `step()` thật của `apply` (móc `_ghi_buoc` — cùng móc `RETOUCH_DO_BUOC=1` của `chay-do-hieusuat`;
    bật thước KHÔNG đổi pixel, `progress` chỉ được gọi, không được đọc),
  · khe «dau» = nhận khoá phiên + tra ô đệm tới mốc đầu; khe cuối = mốc cuối → hết `render`,
  · khe «jpeg» = mã hoá JPEG — không huỷ được (ngoài `apply`), nên tính vào khung như app nhìn thấy.
  KHUNG = tổng các khe = đúng quãng một lượt `/preview` chiếm phiên.

HAI CON SỐ QUYẾT ĐỊNH:
  · `tyLeKheMax` = khe dài nhất / khung — số của cổng dừng.
  · `tietKiemMs` = KỲ VỌNG ms được lời nếu một cú kéo mới rơi NGẪU NHIÊN (đều) vào khung đang chạy và lượt
    cũ dừng ở ranh bước kế: Σ_khe g·(F − cuối_khe)/F. Đó là trần lợi ích (chưa trừ phí gửi `/preview-huy`,
    chưa trừ phí dựng lại ô đệm lượt bị huỷ bỏ dở). Không huỷ thì khung mới chờ trọn F − u; có huỷ thì chờ
    tới ranh bước kế.

Tham số MỚI mỗi khung (xem bẫy ở `time_drag.py`: mutate tại chỗ thì trúng `GeomCache` oan).
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(ENGINE / "bench"))

from retouch import pipeline          # noqa: E402
from profile_drag import realistic    # noqa: E402

#: Ảnh studio mặc định — đọc CHỈ-ĐỌC từ kho Demo (worktree làn không có thư mục này).
_DEMO = Path("/Users/nguyenle/Documents/Code App/App SKY Engine/Demo/Ảnh Raw demo")
ANH_MAC_DINH = [_DEMO / "BCPP_03062026_L3_8.JPG", _DEMO / "demo_train_1.JPG"]


def _keo_mau(p, i):       p.color.temperature = 8.0 + 0.7 * i
def _keo_tong(p, i):      p.hsl.orange.saturation = -6.0 + 0.8 * i
def _keo_mun(p, i):       p.blemish.blemish_amount = 55.0 + 1.5 * i
def _keo_nep(p, i):       p.wrinkle.eye_wrinkles = 5.0 + 1.0 * i
def _keo_da(p, i):        p.skin.freq_sep = 45.0 + 1.5 * i
def _keo_trang_diem(p, i): p.makeup.lips.amount = 20.0 + 2.0 * i
def _keo_bop_mat(p, i):   p.reshape.face_l = p.reshape.face_r = -10.0 - 1.0 * i
def _keo_cat(p, i):       p.crop.angle = 2.5 + 0.2 * i


#: (tên nhóm, hàm kéo, crop_on) — tám cú kéo: bảy nhóm tab Màu/Chân dung + Bóp mặt, và Cắt ảnh (đuôi).
NHOM = [
    ("mau", _keo_mau, False),
    ("tong_hsl", _keo_tong, False),
    ("mun", _keo_mun, False),
    ("nep_nhan", _keo_nep, False),
    ("da", _keo_da, False),
    ("trang_diem", _keo_trang_diem, False),
    ("bop_mat", _keo_bop_mat, False),
    ("cat_anh", _keo_cat, True),
]


def _khe_mot_khung(s: "pipeline.Session", p) -> "tuple[list[tuple[str, float]], float]":
    """Một khung: trả [(tên khe, ms)] theo thứ tự thời gian + tổng ms."""
    pipeline._BUOC_TLS.so = []
    t0 = time.perf_counter()
    try:
        khung = s.render(p)
    finally:
        so = pipeline._BUOC_TLS.so or []
        pipeline._BUOC_TLS.so = None
    t1 = time.perf_counter()
    s.ma_jpeg(khung)
    t2 = time.perf_counter()
    moc = [("dau", t0)] + list(so) + [("", t1)]
    khe = [(ten, (b - a) * 1000.0) for (ten, a), (_, b) in zip(moc[:-1], moc[1:])]
    khe.append(("jpeg", (t2 - t1) * 1000.0))
    return khe, (t2 - t0) * 1000.0


def _tiet_kiem(khe: "list[tuple[str, float]]", tong: float) -> float:
    """Kỳ vọng ms lời được — xem docstring module."""
    if tong <= 0:
        return 0.0
    cuoi, ra = 0.0, 0.0
    for _ten, g in khe:
        cuoi += g
        ra += g * (tong - cuoi) / tong
    return ra


def do_anh(anh: Path, so_khung: int) -> dict:
    s = pipeline.Session(str(anh), pipeline.PREVIEW_MAX).warm()
    ra = {"anh": anh.name, "mat": len(s.faces), "kho": list(s.bgr.shape[1::-1]), "nhom": {}}
    for ten, keo, crop_on in NHOM:
        # Mồi: khung đầu của cú kéo (nạp mask lười, ô đệm của các nhóm KHÔNG kéo) — không tính.
        p = realistic(reshape_on=True, crop_on=crop_on)
        keo(p, 0)
        s.render(p)
        dong = []
        for i in range(1, so_khung + 1):
            p = realistic(reshape_on=True, crop_on=crop_on)
            keo(p, i)
            khe, tong = _khe_mot_khung(s, p)
            ten_max, g_max = max(khe, key=lambda kv: kv[1])
            dong.append({"tong": tong, "kheMax": g_max, "buocMax": ten_max,
                         "tyLe": g_max / tong if tong else 0.0,
                         "tietKiem": _tiet_kiem(khe, tong), "soKhe": len(khe),
                         "khe": [(k, round(v, 1)) for k, v in khe]})
        tongs = [d["tong"] for d in dong]
        tyle = [d["tyLe"] for d in dong]
        tk = [d["tietKiem"] for d in dong]
        buoc_max = statistics.mode([d["buocMax"] for d in dong])
        ra["nhom"][ten] = {
            "khungP50Ms": round(statistics.median(tongs), 1),
            "kheMaxP50Ms": round(statistics.median(d["kheMax"] for d in dong), 1),
            "tyLeKheMaxP50": round(statistics.median(tyle), 3),
            "tyLeKheMaxMin": round(min(tyle), 3),
            "buocChiemMax": buoc_max,
            "tietKiemP50Ms": round(statistics.median(tk), 1),
            "soKheP50": int(statistics.median(d["soKhe"] for d in dong)),
            "vuotCong70": sum(1 for x in tyle if x >= 0.70),
            "khungMau": dong[len(dong) // 2]["khe"],
        }
        n = ra["nhom"][ten]
        print(f"  {ten:<11} khung p50 {n['khungP50Ms']:7.1f} ms · khe max p50 {n['kheMaxP50Ms']:7.1f} ms "
              f"({n['tyLeKheMaxP50'] * 100:5.1f} %, bước «{buoc_max}») · lời kỳ vọng {n['tietKiemP50Ms']:6.1f} ms"
              f" · {n['vuotCong70']}/{so_khung} khung ≥ 70 %", flush=True)
    return ra


def _body(p) -> dict:
    import dataclasses
    return dataclasses.asdict(p)


def do_tre(anh: Path, so_lan: int, seed: int = 24) -> dict:
    """
    ĐỘ TRỄ «buông tay → khung chốt xong» khi buông rơi NGẪU NHIÊN giữa một khung kéo đang tính — đo thật trên
    `render_preview` (cả JPEG), hai chế độ xen kẽ cùng một ô đệm:
      · cu  — đường cũ: khung chốt chờ khoá phiên tới khi khung kéo lỗi thời tính XONG,
      · huy — HM-KT-06: `huy_preview.huy(theHe)` rồi xin khung chốt; khung kéo dừng ở ranh bước kế.
    Mỗi lượt: dựng khung trước (ấm ô đệm như cú kéo thật) → bắn khung kéo ở luồng riêng → chờ u ~ U[0, F) →
    buông. Cùng hạt ngẫu nhiên cho hai chế độ. Trùng bit: JPEG khung chốt của hai chế độ phải trùng byte.
    """
    import random
    import threading as _th
    from retouch import huy_preview
    rnd = random.Random(seed)
    ra = {"anh": anh.name, "nhom": {}}
    pipeline.render_preview(str(anh), _body(realistic()), pipeline.PREVIEW_MAX)     # dựng phiên
    the_he = [1000]
    for ten, keo, crop_on in NHOM:
        def p_(i):
            p = realistic(reshape_on=True, crop_on=crop_on)
            keo(p, i)
            return _body(p)
        # F = khung kéo điển hình của nhóm này (để rải u)
        pipeline.render_preview(str(anh), p_(0), pipeline.PREVIEW_MAX)
        t0 = time.perf_counter()
        pipeline.render_preview(str(anh), p_(1), pipeline.PREVIEW_MAX)
        F = (time.perf_counter() - t0)
        tre = {"cu": [], "huy": []}
        cat = 0
        lech = 0
        for lan in range(so_lan):
            u = rnd.random() * F
            jpg = {}
            for che_do in (("cu", "huy") if lan % 2 == 0 else ("huy", "cu")):
                base = 10 + 3 * (lan * 2 + (che_do == "huy"))
                pipeline.render_preview(str(anh), p_(base), pipeline.PREVIEW_MAX)        # khung trước — ấm
                the_he[0] += 1
                g = the_he[0]
                kq = {}

                def _keo(g=g, pk=p_(base + 1)):
                    try:
                        pipeline.render_preview(str(anh), pk, pipeline.PREVIEW_MAX, the_he=g)
                        kq["xong"] = True
                    except pipeline.Cancelled:
                        kq["cat"] = True
                t = _th.Thread(target=_keo)
                t.start()
                time.sleep(u)
                tb = time.perf_counter()
                if che_do == "huy":
                    huy_preview.huy(g)
                j, _m = pipeline.render_preview(str(anh), p_(99), pipeline.PREVIEW_MAX, chot=True, the_he=g + 1)
                tre[che_do].append((time.perf_counter() - tb) * 1000.0)
                t.join()
                jpg[che_do] = j
                if kq.get("cat"):
                    cat += 1
            if jpg["cu"] != jpg["huy"]:
                lech += 1

        def pct(xs, q):
            xs = sorted(xs)
            return round(xs[min(len(xs) - 1, int(q * (len(xs) - 1) + 0.5))], 1)
        n = {"khungMs": round(F * 1000, 1),
             "cuP50": pct(tre["cu"], .5), "cuP95": pct(tre["cu"], .95),
             "huyP50": pct(tre["huy"], .5), "huyP95": pct(tre["huy"], .95),
             "soLuotCat": cat, "soLan": so_lan, "jpegLech": lech}
        ra["nhom"][ten] = n
        print(f"  {ten:<11} khung {n['khungMs']:7.1f} ms · buông→chốt p50/p95: cũ {n['cuP50']:7.1f}/{n['cuP95']:7.1f}"
              f" · huỷ {n['huyP50']:7.1f}/{n['huyP95']:7.1f} ms · cắt {cat}/{so_lan} · JPEG lệch {lech}", flush=True)
    return ra


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("anh", nargs="*")
    ap.add_argument("--khung", type=int, default=7)
    ap.add_argument("--json", default="")
    ap.add_argument("--tre", type=int, default=0, help="số lượt đo độ trễ buông→chốt (0 = chỉ đo khe)")
    ap.add_argument("--nhom", default="", help="chỉ đo các nhóm này (phẩy), vd mau,mun")
    ap.add_argument("--lama-dong-bo", action="store_true",
                    help="LaMa đồng bộ trong lượt (lama_nen=False) — bỏ biến thời gian của trạm nền khi so trùng byte")
    a = ap.parse_args()
    if a.nhom:
        chon = set(a.nhom.split(","))
        NHOM[:] = [n for n in NHOM if n[0] in chon]
    if a.lama_dong_bo:
        goc = pipeline.apply

        def _dong_bo(*x, **kw):
            if kw.get("lama_nen") is None:
                kw["lama_nen"] = False
            return goc(*x, **kw)
        pipeline.apply = _dong_bo
    # Bật thước từng bước TRONG tiến trình — `_render_locked` đọc cờ lúc gọi. Không đổi pixel.
    pipeline._DO_BUOC = True
    anh = [Path(x) for x in a.anh] or ANH_MAC_DINH
    tat_ca = []
    for f in anh:
        print(f"{f.name}", flush=True)
        tat_ca.append(do_tre(f, a.tre) if a.tre else do_anh(f, a.khung))
    if a.json:
        Path(a.json).write_text(json.dumps(tat_ca, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
