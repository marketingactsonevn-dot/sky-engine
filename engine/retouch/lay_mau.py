"""
CỬA LẤY MẪU TRÊN ẢNH NGUỒN — ống hút cân bằng trắng (HM-RT-01) + kéo trực tiếp trên ảnh
(TAT, HM-RT-09, cùng ngày — khối cuối file; cùng hình học ô `_o_tron`, cùng cách mượn phiên).

==========================================================================================
VIỆC CỦA FILE NÀY
==========================================================================================
Người dùng bấm vào một vùng trung tính trên khung xem (thẻ xám, váy/sơ mi trắng, phông xám) ⇒
engine lấy trung bình một Ô TRÒN trên ảnh NGUỒN, ở không gian TUYẾN TÍNH, TRƯỚC chuỗi màu, bỏ
pixel gần cháy, rồi giải ngược ra Nhiệt/Sắc bằng ĐÚNG mô hình gain của thanh WB
(`color.wb_gain` qua `auto._giai_wb`). App ghi hai số ấy vào hai thanh có sẵn — một bước undo.
Không trường params mới, không recipe mới: ảnh xuất là ảnh của hai thanh trượt, không hơn.

Tham khảo cơ chế (không chép mã) RawTherapee (GPL-3): `rtengine/improccoordinator.cc` (dựng ô
quanh điểm bấm, chiếu ngược về ảnh gốc), `rtengine/stdimagesource.cc` (trung bình ô → nhiệt độ),
`rtgui/tools/whitebalance.cc` (5 cỡ ô 2–32 px), `rtengine/rawimagesource.cc` (bỏ pixel cháy —
RT chỉ làm ở ống hút RAW; SKY làm cho mọi ảnh vì JPEG của studio cháy váy trắng là chuyện thường).

==========================================================================================
BA QUYẾT ĐỊNH, MỖI CÁI MỘT CÁCH HỎNG CÓ THẬT NẾU LÀM KHÁC
==========================================================================================
1. ẢNH NGUỒN, KHÔNG PHẢI ẢNH ĐANG HIỆN. Thanh WB là bước ĐẦU của đoạn tuyến tính (`color.apply`),
   nên nghiệm phải tính trên đúng thứ đi VÀO bước ấy. Lấy mẫu trên ảnh đã render là giải ngược
   qua cả Exposure/Curves/HSL/LUT người dùng đã đặt — chấm hai lần cùng một chỗ ra hai số khác
   nhau. Các bước chân dung chạy trước `color` (vá, mụn, nếp) đều CỤC BỘ, không đổi màu một vùng
   xám; ảnh nguồn là đủ đúng và rẻ hơn hẳn việc dựng lại nửa pipeline.
2. TOẠ ĐỘ Ở HỆ ẢNH CHƯA BIẾN ĐỔI (0..1, cùng quy ước nét cọ: x·w, y·h, bán kính × cạnh dài).
   App chiếu điểm bấm bằng `app/src/lib/khungNet.ts` — nguồn sự thật DUY NHẤT của phép chiếu,
   đã neo vào `geometry.point_matrix` bằng gate `check:retouch:crop:toan`. Engine KHÔNG dựng
   phép chiếu thứ hai ở đây.
3. KHÔNG NÉM, KHÔNG ĐOÁN. Ô toàn pixel cháy / quá tối / ngoài ảnh ⇒ `ok: false` + lý do, app
   không ghi gì. Ô có màu rõ (da, vật có màu) ⇒ VẪN trả nghiệm nhưng kèm cảnh báo «không trung
   tính» — người dùng chấm thẻ xám dưới ám rất mạnh cũng rơi vào đây, và với họ nghiệm là đúng.

Đo ngưỡng (24/09): xám 18 % bị ám bằng chính mô hình gain trên lưới Nhiệt ±60 × Sắc ±40 có C* tối
đa 11,1; da thật trên bốn ảnh demo (trung vị vùng da) C* 19,2 · 20,3 · 19,9 · 19,6. `NGUONG_CHROMA = 14`
nằm giữa hai cụm.
"""
from __future__ import annotations

import dataclasses
import threading
import time
from pathlib import Path

import numpy as np

from . import auto, core

#: Kênh vượt ngưỡng này (sRGB gamma 0..1, trên ảnh NGUỒN) coi như gần cháy — bỏ khỏi trung bình.
#: Váy trắng cháy một kênh cho ra «trắng» ám màu giả: kênh đã kẹp ở 1,0 không còn mang tỉ lệ thật.
KENH_CHAY = 0.98
#: Bán kính ô, tỉ lệ CẠNH DÀI (cùng đơn vị cọ). App có ba cỡ nằm trong dải này.
R_MIN = 0.001
R_MAX = 0.05
#: Tỉ lệ pixel tối thiểu còn lại sau khi bỏ pixel cháy. Dưới mức này ô không mang thông tin màu.
GIU_TOI_THIEU = 0.25
#: C* (Lab) của mẫu TRƯỚC hiệu chỉnh vượt ngưỡng ⇒ cảnh báo «không trung tính». Xem khối đo ở đầu.
NGUONG_CHROMA = 14.0
#: L* trung bình dưới ngưỡng ⇒ quá tối để đo: a*/b* ở vùng gần đen là nhiễu lượng tử.
L_TOI = 4.0
#: Bộ giải cho ống hút: đích xám tuyệt đối, trần của thanh trượt, thước Lab chính xác (không bảng
#: tra cv2 — xem `auto._ab_sau_wb`), dừng khi |Δa*b*| < 0,01.
_DICH_XAM = (0.0, 0.0)
_VONG = 12
_DUNG = 0.01


def anh_nguon(path: str | Path, max_size: int | None = None,
              giai_ma: str | None = None) -> np.ndarray:
    """
    Ảnh NGUỒN ở khổ xem thử (float32 BGR 0..1, sRGB gamma) — đúng mảng `Session.bgr` của ảnh đang mở.

    MƯỢN phiên đang mở khi có (người dùng đang nhìn ảnh này nên gần như luôn có) — không đọc đĩa,
    không dựng phiên, không chạm thứ tự LRU. Không có thì đọc bằng CHÍNH `pipeline._load` với cùng
    đối số `Session` dùng, nên hai đường cho cùng pixel. `release()` của phiên thay `bgr` bằng mảng
    1×1 chứ không ghi đè tại chỗ, nên tham chiếu cầm ở đây luôn còn nguyên.

    `max_size` (HM-RT-09) = khổ NÉT mà app đang xin (`previewNonce` — 1600 mặc định, nhưng Control Center đổi được
    và bit chẵn-lẻ tuning cộng 1 vào nó). Vắng ⇒ `PREVIEW_MAX`, đúng hành vi của ống hút WB (HM-RT-01).

    `giai_ma` (HM-RT-33/KT-28) = chế độ giải mã của công thức (`giai_ma_sau.che_do_giai_ma`) — phiên của công thức ≥ 7
    trên RAW mang khoá bốn phần. `None` = route KHÔNG mang công thức (ống hút WB): lấy phiên MỚI DÙNG NHẤT của (ảnh,
    khổ) — đúng tấm người dùng đang nhìn; công thức 1–6 chỉ có một phiên nên y như cũ.
    """
    from . import pipeline

    pipeline.check_source(path)
    kho = int(max_size) if max_size else pipeline.PREVIEW_MAX
    key = (str(path), kho, False)
    with pipeline._SESSION_LOCK:
        if giai_ma is None:
            s = next((pipeline._SESSIONS[k] for k in reversed(pipeline._SESSIONS)
                      if isinstance(k, tuple) and k[:3] == key), None)
            # Khi app đổi khổ preview (hoặc nonce chẵn-lẻ +1), mượn đúng phiên xem trước
            # mới nhất của ảnh thay vì đọc lại đĩa ở PREVIEW_MAX cố định.
            if s is None and max_size is None:
                s = next((pipeline._SESSIONS[k] for k in reversed(pipeline._SESSIONS)
                          if isinstance(k, tuple) and len(k) >= 3 and k[0] == str(path) and k[2] is False), None)
        else:
            s = pipeline._SESSIONS.get(key + ((giai_ma,) if giai_ma else ()))
        bgr = None if s is None else s.bgr
        gm = giai_ma if giai_ma is not None else getattr(s, "giai_ma", "")
    if bgr is not None and bgr.ndim == 3 and bgr.shape[0] > 1:
        return bgr
    from . import giai_ma_sau
    bgr, _meta = pipeline._load(path, kho, true_aspect=True, **giai_ma_sau.kw(gm or ""))
    return bgr


def _o_tron(bgr: np.ndarray, x: float, y: float, r: float) -> np.ndarray | None:
    """
    Các pixel (N×3 float32, BGR như `bgr`) của ô tròn tâm (x, y), bán kính r (tỉ lệ cạnh dài).

    `None` khi tâm nằm ngoài ảnh / toạ độ không hữu hạn / ô rỗng. HÌNH HỌC Ô CHUNG cho mọi công cụ
    lấy mẫu của file này (ống hút WB, kéo trên ảnh) — hai công cụ chấm cùng một chỗ phải đọc cùng
    một tập pixel.
    """
    if not (np.isfinite(x) and np.isfinite(y) and np.isfinite(r)):
        return None
    if not (0.0 <= x <= 1.0 and 0.0 <= y <= 1.0):
        return None
    h, w = bgr.shape[:2]
    cx, cy = x * w, y * h
    # Sàn 1,5 px: ô nhỏ nhất vẫn phải có vài pixel để trung bình, không phải đúng một điểm nhiễu.
    rp = max(1.5, float(np.clip(r, R_MIN, R_MAX)) * max(h, w))
    x0, x1 = max(0, int(np.floor(cx - rp))), min(w, int(np.ceil(cx + rp)) + 1)
    y0, y1 = max(0, int(np.floor(cy - rp))), min(h, int(np.ceil(cy + rp)) + 1)
    if x1 <= x0 or y1 <= y0:
        return None
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    trong = np.hypot((xx + np.float32(0.5)) - cx, (yy + np.float32(0.5)) - cy) <= rp
    px = np.asarray(bgr[y0:y1, x0:x1], dtype=np.float32)[trong]
    if px.shape[0] == 0:
        return None
    return px


def o_mau(bgr: np.ndarray, x: float, y: float, r: float) -> dict | None:
    """
    Trung bình TUYẾN TÍNH của ô tròn tâm (x, y), bán kính r (tỉ lệ cạnh dài), bỏ pixel gần cháy.

    Trả `None` khi tâm nằm ngoài ảnh. Ngược lại: `lin` (BGR tuyến tính, 3 số — `None` khi không còn
    pixel nào), `tong` (số pixel trong ô), `giu` (số pixel được dùng). Trung bình ở TUYẾN TÍNH vì
    đó là trung bình của ÁNH SÁNG — cộng số đã mã hoá gamma rồi chia là thiên về vùng tối.
    """
    px = _o_tron(bgr, x, y, r)
    if px is None:
        return None
    tong = int(px.shape[0])
    tot = px.max(axis=1) <= KENH_CHAY
    giu = int(tot.sum())
    lin = None
    if giu:
        lin = core.linear(np.clip(px[tot], 0.0, 1.0).reshape(-1, 1, 3)).reshape(-1, 3)
        lin = lin.mean(axis=0, dtype=np.float64).astype(np.float32)
    return {"lin": lin, "tong": tong, "giu": giu}


def ong_hut_wb(bgr: np.ndarray, x: float, y: float, r: float) -> dict:
    """
    Nhiệt/Sắc làm vùng chấm thành XÁM TRUNG TÍNH — câu trả lời của `POST /wb/pick`.

        ok true   {"temperature", "tint", "trungTinh", "canhBao": [...], "lab": [L,a,b],
                   "chroma", "conLai", "tiLeGiu", "soPixel"}
        ok false  {"lyDo": "ngoai-anh" | "chay-sang" | "qua-toi"}   — app KHÔNG ghi gì

    `canhBao` (mảng mã, có thể rỗng): `mau-dam` — vùng chấm có màu rõ (da, vải màu), nghiệm làm nó
    xám nên cả ảnh sẽ lệch; `cham-tran` — nghiệm vượt ±100 và đã bị kẹp, vùng chấm chưa xám hẳn.
    `trungTinh` = không có cảnh báo nào. `conLai` = |a*b*| mô hình còn lại SAU hiệu chỉnh — gần 0
    là thanh trượt đảo đúng được ám, lớn là chạm trần.
    """
    m = o_mau(bgr, x, y, r)
    if m is None:
        return {"ok": False, "lyDo": "ngoai-anh"}
    if m["lin"] is None or m["giu"] < GIU_TOI_THIEU * m["tong"]:
        return {"ok": False, "lyDo": "chay-sang", "tiLeGiu": round(m["giu"] / m["tong"], 3)}
    lin = m["lin"]
    lab = core.to_lab(auto._gamma1(np.clip(lin, 0.0, 1.0)[None, None, :]))[0, 0].astype(np.float64)
    if float(lab[0]) < L_TOI:
        return {"ok": False, "lyDo": "qua-toi", "lab": [round(float(v), 2) for v in lab]}

    t_, g_ = auto._giai_wb(lin, _DICH_XAM, vong=_VONG, tran=auto._WB_TRAN, dung=_DUNG,
                           chinh_xac=True)
    if not (np.isfinite(t_) and np.isfinite(g_)):
        return {"ok": False, "lyDo": "qua-toi", "lab": [round(float(v), 2) for v in lab]}
    chroma = float(np.hypot(lab[1], lab[2]))
    canh_bao: list[str] = []
    if chroma > NGUONG_CHROMA:
        canh_bao.append("mau-dam")
    # Xét trần trên nghiệm CHƯA làm tròn — 99,97 làm tròn thành 100,0 không phải «chạm trần».
    if abs(t_) >= auto._WB_TRAN or abs(g_) >= auto._WB_TRAN:
        canh_bao.append("cham-tran")
    # Một chữ số thập phân: thanh trượt hiện số nguyên, preset không cần mang nhiễu 1e-12 của Newton.
    t_, g_ = round(t_, 1), round(g_, 1)
    con_lai = float(np.hypot(*auto._ab_sau_wb(lin, t_, g_, chinh_xac=True)))
    return {
        "ok": True,
        "temperature": t_,
        "tint": g_,
        "trungTinh": not canh_bao,
        "canhBao": canh_bao,
        "lab": [round(float(v), 2) for v in lab],
        "chroma": round(chroma, 2),
        "conLai": round(con_lai, 3),
        "tiLeGiu": round(m["giu"] / m["tong"], 3),
        "soPixel": m["giu"],
    }


def wb_pick_file(path: str | Path, x: float, y: float, r: float) -> dict:
    """Cửa của route: đọc ảnh nguồn (mượn phiên nếu có) rồi `ong_hut_wb`, kèm `ms` đo trọn lượt."""
    t0 = time.perf_counter()
    out = ong_hut_wb(anh_nguon(path), float(x), float(y), float(r))
    out["ms"] = round((time.perf_counter() - t0) * 1000.0, 1)
    return out


# =================================================================================================
# KÉO TRỰC TIẾP TRÊN ẢNH (TAT) — HM-RT-09
# =================================================================================================
#
# Người dùng rê/nhấn trên khung xem ⇒ app hỏi hai câu về ĐÚNG pixel dưới con trỏ:
#   · HSL: «pixel này thuộc dải nào?» — trả lời bằng trọng số tám dải lấy ở ĐẦU VÀO của `hsl()`
#     (sau Levels/Curves), đúng hệ số mà thanh trượt sẽ nhân vào pixel ấy (`tonecurve.hsl_trong_so`).
#   · Curves: «pixel này đang nằm ở đâu trên trục hoành của đường cong?» — giá trị NGAY TRƯỚC đường
#     cong: sau Levels với đường RGB; sau Levels + đường RGB + đường tham số với ba đường kênh (thứ tự
#     bên trong `tonecurve.build_lut`).
#
# LẤY Ở CHÍNH PIPELINE, KHÔNG PHẢI ẢNH ĐANG HIỆN. Compositor (MIT, `Document/HueSaturation.swift`)
# lấy mẫu trên ảnh ĐÃ chỉnh — kéo xong một nấc là dải dưới con trỏ trượt sang dải bên. RawTherapee
# (GPL-3, học cơ chế: `rtengine/improcfun.cc` đổ «bộ đệm pipette» ngay trước tone curve;
# `rtgui/widgets/curves/mydiagonalcurve.cc` vẽ ba vạch R/G/B + giá trị trộn trung bình) lấy ngay
# trước bước. SKY làm như RT: đầu vào của đường cong = đầu ra đoạn Camera Raw (`color._doan_camera_raw`)
# qua Levels. Ba nguồn cho đoạn ấy, theo thứ tự rẻ → đắt:
#   1. «nguon»  — mọi thanh Camera Raw ở 0 và không Calibration: đoạn không chạy, đầu vào đường cong
#                 CHÍNH LÀ ảnh vào bước màu. Dùng ảnh nguồn (lý lẽ «các bước trước màu là cục bộ» của
#                 ống hút WB ở đầu file).
#   2. «phien»  — memo ĐOẠN của phiên xem thử (`OMemoPhien.mau`) đang giữ đầu ra cho ĐÚNG công thức
#                 này ⇒ đọc thẳng, 0 phép tính. Đây là số của pipeline từng bit — kể cả vá tay/mụn
#                 trước màu, kể cả đường GPU nếu cờ bật. Chỉ ĐỌC ô memo (dưới khoá của nó), không ghi,
#                 không đổi thứ tự LRU — lượt xem thử kế tiếp không mất gì.
#   3. «tinh»   — không có (ảnh vừa kéo một thanh Camera Raw mà khung nét chưa về): tự tính đoạn trên
#                 ảnh nguồn khổ xem thử (18–170 ms), không giữ lại (không thêm 20 MB RAM cho một ca hiếm).
#
# KHÔNG GHI GÌ: route trả số, app tự ghi vào thanh trượt / điểm đường cong qua `setParam` (kéo = 'drag',
# nhả = 'commit' ⇒ một cử chỉ một bước undo). Không trường params mới, không recipe mới.

#: Tổng trọng số tám dải của ô (= cửa chặn trung tính trung bình) dưới ngưỡng này ⇒ ô TRUNG TÍNH, không
#: dải nào để kéo. 0,10 ⇔ S ≈ 0,02 ở một ô đều — đúng ngưỡng «bỏ sat ≤ 0,02» của Compositor viết theo
#: thang cửa chặn smoothstep của SKY (S 0,02 ⇒ t 0,2 ⇒ guard 0,104).
NGUONG_TRUNG_TINH_HSL = 0.10
#: Bán kính ô mặc định (tỉ lệ cạnh dài): ~3 px ở 1600 — «ô 3×3» của đặc tả, tròn cho khớp hình học ô chung.
R_TAT = 0.002
_DUONG_CHEO = (0.0, 0.0, 1.0, 1.0)
#: Ba chuỗi nấc tra của lần hỏi gần nhất — khoá = `repr` của Levels + Curve. Dựng một bảng 65 536 nấc
#: tốn ~2,2 ms (đo 24/09), ba bảng mỗi cú rê chuột là 6–7 ms cho vài chục pixel; trong lúc rê công thức
#: không đổi nên ô một-mục trúng gần như mọi lượt (~0,1 ms). 2,4 MB, một mục, đổi công thức là thay.
#: Chế độ đường cong ≠ standard (HM-RT-04): mỗi điểm cắt tối đa ba bảng — vẫn một mục, vẫn thay cả khối.
_BANG_TAT: dict = {"khoa": None, "bang": None}
_BANG_TAT_KHOA = threading.Lock()


def _can_doan(p) -> bool:
    """Công thức này có chạy ĐOẠN CAMERA RAW không — đúng cổng của `color.apply`."""
    from . import color, grading
    return bool(color._raw_cham(p.color) or grading.calibration_touched(p.calibration))


def _doan_cua_phien(path: str | Path, p, t, max_size: int | None = None) -> np.ndarray | None:
    """
    Đầu ra đoạn Camera Raw mà PHIÊN XEM THỬ của ảnh này đang giữ — nếu nó được tính cho ĐÚNG công thức
    `p` (so khoá `color._doan_key`, bỏ hai phần tử cuối là tầng + nhãn GPU). Không khớp / không phiên /
    phiên chạy không memo ⇒ None. Mảng trả về là mảng CHỈ-ĐỌC của memo — chỉ được đọc.

    PHIÊN NÀO: khổ nét app khai (`max_size`) trước, rồi mọi phiên NÉT khác của cùng ảnh. Đo 24/09 trên app dev:
    `previewNonce` = 1800 (Control Center), nên bản đầu chỉ tra khoá `PREVIEW_MAX` (1600) trượt MỌI lượt và
    rơi về tự tính 42–48 ms/lượt thay vì 0 phép tính. Phiên khổ khác vẫn đúng: toạ độ 0..1, và đó chính là
    khung người dùng đang nhìn.
    """
    from . import color, giai_ma_sau, pipeline
    ten = str(path)
    uu_tien = int(max_size) if max_size else pipeline.PREVIEW_MAX
    gm = giai_ma_sau.che_do_giai_ma(path, p)          # memo đoạn chỉ đúng trên tấm nền cùng chế độ giải mã
    with pipeline._SESSION_LOCK:
        ung = [(k, s) for k, s in pipeline._SESSIONS.items()
               if isinstance(k, tuple) and len(k) in (3, 4) and k[0] == ten and not k[2]
               and getattr(s, "giai_ma", "") == gm]
    ung.sort(key=lambda ks: ks[0][1] != uu_tien)
    k = color._doan_key(p.color, p.calibration, t)
    for _key, s in ung:
        m = getattr(getattr(s, "_omemo", None), "mau", None)
        if m is None:
            continue
        with m.lock:
            if m.out is not None and m.key is not None and m.key[:-2] == k:
                return m.out
    return None


def _tb_rgb(a: np.ndarray) -> list[float]:
    """Trung bình ô, BGR → RGB (thứ tự của app), 5 chữ số (≪ 1/255)."""
    m = np.asarray(a, dtype=np.float64).reshape(-1, 3).mean(axis=0)
    return [round(float(m[2]), 5), round(float(m[1]), 5), round(float(m[0]), 5)]


def _ba_bang(lv, cv_) -> tuple:
    """
    Ba chuỗi nấc tra ở ba điểm cắt của chuỗi Levels → đường RGB → đường tham số → ba đường kênh: (trước
    đường RGB, trước ba đường kênh, trọn chuỗi = đầu vào HSL). Dựng bằng CHÍNH `tonecurve.build_tone` với
    phần sau điểm cắt đặt về đồng nhất — không chép thứ tự của `build_lut` ra đây: thêm một bước vào bảng
    là ba điểm cắt tự theo, và CHẾ ĐỘ đường cong (HM-RT-04 — filmlike/luminance đổi cách áp đường tông)
    tự theo vì `khong_kenh` giữ nguyên `mode`. `()` = đồng nhất (đúng quy ước của `build_tone`).
    """
    from . import tonecurve
    khoa = repr((lv, cv_))
    with _BANG_TAT_KHOA:
        if _BANG_TAT["khoa"] == khoa:
            return _BANG_TAT["bang"]
    cheo = list(_DUONG_CHEO)
    khong_kenh = dataclasses.replace(cv_, r=cheo, g=list(cheo), b=list(cheo))
    bang = (tonecurve.build_tone(lv, None), tonecurve.build_tone(lv, khong_kenh), tonecurve.build_tone(lv, cv_))
    with _BANG_TAT_KHOA:
        _BANG_TAT["khoa"], _BANG_TAT["bang"] = khoa, bang
    return bang


def _tra(v: np.ndarray, buoc: tuple) -> np.ndarray:
    """= `tonecurve.apply_tone` với chuỗi nấc đã dựng (`tonecurve.apply_built_tone`)."""
    from . import tonecurve
    return tonecurve.apply_built_tone(v, buoc)


def _x_duong_tong(rgb: list[float], cv_) -> float:
    """
    Giá trị trên trục hoành mà ĐƯỜNG TÔNG (đường RGB) đọc cho màu này — nơi app đặt chấm và chèn điểm.
    "luminance" (HM-RT-04) áp đường cong lên độ sáng Rec.709 ⇒ chấm ở đúng độ sáng ấy (cùng hệ số
    `color._LUMA_BGR` với `tonecurve._giu_do_sang`). "standard"/"filmlike": trung bình ba kênh — quy ước
    RawTherapee vẽ cho đường RGB (filmlike áp đường cho kênh lớn nhất/nhỏ nhất, không có «một» đầu vào).
    """
    from . import color, tonecurve
    if tonecurve.curve_mode(cv_) == "luminance":
        kb, kg, kr = (float(a) for a in color._LUMA_BGR)
        return round(kr * rgb[0] + kg * rgb[1] + kb * rgb[2], 5)
    return round((rgb[0] + rgb[1] + rgb[2]) / 3.0, 5)


def mau_tat(anh: np.ndarray, p, x: float, y: float, r: float = R_TAT, *, t=None,
            la_doan: bool = False) -> dict:
    """
    Câu trả lời của `POST /tat/pick` cho ô tròn (x, y, r) — xem khối chú thích ngay trên.

    `anh` = ảnh NGUỒN khổ xem thử (float32 BGR gamma) — hoặc, khi `la_doan`, đầu ra đoạn Camera Raw đã có
    sẵn (memo phiên). `p` = `RetouchParams` (chỉ đọc color/calibration/levels/curve).

        ok true   {"truocLevels": [R,G,B], "truocCurve": {"rgb": [R,G,B], "kenh": [R,G,B], "x": số}, "truocHsl": [R,G,B],
                   "trongSo": [8 số theo HSL_BANDS], "dai": "orange" | null, "lab": [L,a,b],
                   "nguon": "nguon" | "phien" | "tinh", "soPixel": n}
        ok false  {"lyDo": "ngoai-anh"}

    Mọi giá trị 0..1 ở thang GAMMA — đúng thang trục hoành của ô đường cong. `truocCurve.x` = điểm mà đường
    RGB đọc theo CHẾ ĐỘ đường cong (`_x_duong_tong`). `dai` null = ô trung tính
    (tổng trọng số < `NGUONG_TRUNG_TINH_HSL`): kéo HSL ở đó không đổi gì nên app không khoá dải nào.
    """
    from . import color, grading, tonecurve
    t = t or color.DEFAULT
    if la_doan:
        doan, nguon = anh, "phien"
    elif _can_doan(p):
        # Đúng lời gọi của `color.apply` (nhánh không memo): linear → đoạn → gamma, cùng tham số.
        cal_on = grading.calibration_touched(p.calibration)
        doan, nguon = color._doan_camera_raw(core.linear(anh), p.color, t, p.calibration, cal_on), "tinh"
    else:
        doan, nguon = anh, "nguon"
    px = _o_tron(doan, x, y, r)
    if px is None:
        return {"ok": False, "lyDo": "ngoai-anh"}
    v = np.ascontiguousarray(px.reshape(-1, 1, 3))
    b_rgb, b_kenh, b_du = _ba_bang(p.levels, p.curve)
    vao_rgb = _tra(v, b_rgb)
    vao_kenh = _tra(v, b_kenh)
    truoc_hsl = _tra(v, b_du)
    w = tonecurve.hsl_trong_so(truoc_hsl).reshape(-1, len(tonecurve.HSL_BANDS)).mean(axis=0, dtype=np.float64)
    dai = tonecurve.HSL_BANDS[int(np.argmax(w))] if float(w.sum()) >= NGUONG_TRUNG_TINH_HSL else None
    tb = np.asarray(truoc_hsl, dtype=np.float64).reshape(-1, 3).mean(axis=0).astype(np.float32)
    rgb_vao = _tb_rgb(vao_rgb)
    lab = core.to_lab(np.clip(tb, 0.0, 1.0)[None, None, :])[0, 0]
    return {
        "ok": True,
        # HM-RT-11: màu ô ở ĐẦU VÀO Levels (= đầu ra đoạn Camera Raw) — số mà ống hút Levels đọc; panel hiện nó
        # khi rê. Không tốn phép tính nào: `v` là chính các pixel ô đã lấy.
        "truocLevels": _tb_rgb(v),
        "truocCurve": {"rgb": rgb_vao, "kenh": _tb_rgb(vao_kenh), "x": _x_duong_tong(rgb_vao, p.curve)},
        "truocHsl": _tb_rgb(truoc_hsl),
        "trongSo": [round(float(a), 4) for a in w],
        "dai": dai,
        "lab": [round(float(a), 2) for a in lab],
        "nguon": nguon,
        "soPixel": int(px.shape[0]),
    }


def dau_vao_levels(path: str | Path, p, t, max_size: int | None = None) -> tuple[np.ndarray, str]:
    """
    Ảnh ĐẦU VÀO của Levels (= đầu ra đoạn Camera Raw, float32 BGR gamma, khổ xem thử) + nguồn, rẻ → đắt: «phien»
    (memo đoạn của phiên khớp công thức — mảng CHỈ ĐỌC) · «nguon» (đoạn không chạy: ảnh nguồn) · «tinh» (tự tính,
    không giữ). Cùng ba nguồn và cùng lời gọi đoạn của `mau_tat` — cửa cho Levels tự động + ống hút (HM-RT-10/11).
    """
    from . import color, grading
    if not _can_doan(p):
        return anh_nguon(path, max_size), "nguon"
    doan = _doan_cua_phien(path, p, t, max_size)
    if doan is not None:
        return doan, "phien"
    cal_on = grading.calibration_touched(p.calibration)
    return color._doan_camera_raw(core.linear(anh_nguon(path, max_size)), p.color, t, p.calibration, cal_on), "tinh"


def tat_pick_file(path: str | Path, params: dict | None, x: float, y: float, r: float = R_TAT,
                  max_size: int | None = None) -> dict:
    """Cửa của route: công thức từ JSON, mượn memo đoạn của phiên nếu khớp, không thì ảnh nguồn; kèm `ms`.
    `max_size` = khổ nét app đang xin (tìm đúng phiên người dùng đang nhìn) — vắng ⇒ `PREVIEW_MAX`."""
    from . import pipeline
    from .params import RetouchParams
    t0 = time.perf_counter()
    p = RetouchParams.from_dict(params) if params else RetouchParams()
    t = pipeline._tuning()
    doan = _doan_cua_phien(path, p, t, max_size) if _can_doan(p) else None
    if doan is not None:
        out = mau_tat(doan, p, float(x), float(y), float(r), t=t, la_doan=True)
    else:
        from . import giai_ma_sau
        out = mau_tat(anh_nguon(path, max_size, giai_ma_sau.che_do_giai_ma(path, p)), p,
                      float(x), float(y), float(r), t=t)
    out["ms"] = round((time.perf_counter() - t0) * 1000.0, 1)
    return out
