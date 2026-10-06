#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
XOÁ WATERMARK VIDEO — nấc «Đẹp (AI inpaint)» của Fast Cut (mũi CHẤT-LƯỢNG 29/08 · WM-01 10/09).

HAI CÁCH GỌI, MỘT ĐƯỜNG MÃ:

    # đơn lượt (test, đo tay, đối chứng)
    .venv/bin/python tools/wm_lama.py --input in.mp4 --output out.mp4 \
        --regions "x,y,w,h;x,y,w,h" --ffmpeg /đường/ffmpeg \
        --vcodec h264_videotoolbox --vq 80 --audio copy

    # worker BỀN (đường app — Rust `watermark/lama.rs` giữ nó sống giữa các clip)
    .venv/bin/python tools/wm_lama.py --server
        stdin  ← một dòng JSON mỗi việc  {"cmd":"clean","id":…,"input":…,"output":…,"regions":[[x,y,w,h]…],
                                            "ffmpeg":…,"vcodec":…,"vq":80,"audio":"copy"}
        stdout → một dòng JSON mỗi sự kiện {"ev":"ready"|"progress"|"done"|"error"|"unavailable", …}
        stderr → nhật ký người đọc (Rust chỉ giữ 2 KB cuối để in lỗi)

=================================================================================================
VÌ SAO TỒN TẠI — removelogo là suy diễn viền, chuẩn Đại ca là erasio
=================================================================================================
Đường «Nhanh» của app dùng `removelogo` (ffmpeg): nội suy vùng mặt nạ từ pixel quanh viền. Trên
nền chi tiết (vân gỗ, chữ, da) nó để lại MỘT MẢNG NHOÈ hình chữ nhật — người xem thấy ngay chỗ
từng có watermark. Chuẩn được chỉ đích danh (erasio.io) là «xoá xong nền liền lạc như chưa từng
có». Nhà đã có LaMa inpainting (`retouch/inpaint_lama.py` — model heal của Retouch): vùng
watermark được THAY bằng nội dung sinh từ nền lân cận. File này chỉ là dây nối VIDEO → LaMa:
cắt ô quanh vùng ở từng khung, vá, dán lại, phát khung ra encoder.

⚠ KHÁC `bench/convert_easyportrait.py`: file này là ĐỒ CHẠY TRONG APP (Rust spawn nó qua
`watermark/lama.rs`), không phải đồ một-lần của lập trình viên — `dong-goi-engine.sh` gói cả
`tools/`, nên nó CÓ trong bản cài.

=================================================================================================
WM-01 (10/09) — HAI ĐÒN BẨY ĐO ĐƯỢC, VÀ HAI THỨ ĐO THẤY KHÔNG ĂN
=================================================================================================
Đo 05–06/09 trên clip nền động 720×1280 · 192 khung: **186,8 s**, `lama_calls=146/192` — cache
«hào» (dưới) gần như không cứu được, vì nền DƯỚI watermark thật sự đổi mỗi khung. Nút thắt là
MỘT lượt inference ~1,0–1,7 s (khổ vào cố định 512², CPU) × số lượt. Đo lại 10/09 trên M5 Max:

    · số luồng ORT KHÔNG phải đòn bẩy: intra=0 (mặc định) 1 664 ms · 8 luồng 1 752 · 12 luồng
      1 625 · 18 luồng 2 483 (TỆ hơn — tranh cache). Đừng chỉnh.
    · CoreML đã có án từ trước (chậm 3,4×, `inpaint_lama.py`). Đừng thử lại.

Hai thứ ăn:
    ① HAI SESSION CHẠY SONG SONG, mỗi cái 9 luồng: 1 062 → 670 ms/khung hiệu dụng (**1,59×**).
      Cùng model, cùng phép toán — chỉ là hai bản sao cùng làm. Thực hiện bằng `BoVa` (pool)
      + một CỬA SỔ khung giới hạn (`CUA_SO`): quyết định «gọi hay dán lại» vẫn TUẦN TỰ theo
      khung (nó chỉ cần ĐẦU VÀO), inference thì đi vào pool, còn dán + chống lập loè xảy ra
      TUẦN TỰ theo đúng thứ tự khung khi kết quả về. Nên chuỗi `prev_fill` y hệt đường tuần tự
      — đó là lý do output không đổi (test `test_wm_pool.py` đối chứng từng pixel).
    ② KHÔNG NẠP LẠI MODEL MỖI CLIP: chế độ `--server` giữ pool sống giữa các việc. Một clip
      từng trả 2,4–2,7 s nạp model + ~1 s import; lô 4 clip là ~10–14 s trả oan. Rust giết
      worker sau 90 s không việc (WM-03) — nhả RAM bằng cách tiến trình thoát, sạch hơn mọi
      `del`.

Cái giá KHÔNG đổi (nói thẳng — luật của mũi này cấm làm nhanh bằng cách hạ chất lượng): số lượt gọi
model trên nền động vẫn ≈ số khung. Đòn ① chia đôi thời gian ấy chứ không xoá nó.

=================================================================================================
KHÔNG TIẾN TRÌNH MỒ CÔI (luật §O) — mọi ffmpeg con đều nối với tiến trình này bằng PIPE
=================================================================================================
Rust có thể SIGKILL tiến trình này bất cứ lúc nào (người dùng bấm Huỷ, hoặc hết 90 s idle).
SIGKILL không cho ta cơ hội dọn, nên cấu trúc phải tự dọn:
  · ffmpeg GIẢI MÃ đổ khung ra stdout → ta chết là nó ăn SIGPIPE ở lần ghi kế và chết theo;
  · ffmpeg MÃ HOÁ đọc khung từ stdin của nó (pipe ta giữ) → ta chết là nó nhận EOF, đóng file
    `.part` rồi tự thoát trong tích tắc. KHÔNG ffmpeg nào đọc/ghi file mà không qua pipe của ta.
Encoder ghi vào `<output>.part` và ta CHỈ đổi tên sang tên thật khi mọi thứ xong — một cú giết
giữa chừng không bao giờ để lại một mp4 cụt mang tên thành phẩm (phần `.part` do Rust dọn).
Giữa hai việc worker KHÔNG có ffmpeg con nào sống — giết lúc idle là giết đúng một tiến trình.

=================================================================================================
TỐC ĐỘ: LaMa ~1 s một lượt là CỐ ĐỊNH (input model 512×512) — nên chỉ gọi khi ĐÁNG gọi
=================================================================================================
Gọi LaMa cho từng khung của một clip 6 s / 24 fps là 144 lượt ≈ 2–5 phút. Nhưng watermark ĐỨNG
YÊN và nền dưới nó thường cũng ít đổi (video sản phẩm: phông studio tĩnh): nếu HÀO quanh vùng
của khung này giống hệt khung ĐÃ GỌI MODEL gần nhất (lệch trung bình < NGUONG_TAI_DUNG) thì kết
quả vá cũ vẫn đúng — DÁN LẠI, không gọi model. Con số thật in ở dòng tổng kết (`lama_calls=`).

SO Ở ĐÂU LÀ CẢ CÂU CHUYỆN TỐC ĐỘ — HÀO, KHÔNG PHẢI CẢ Ô (mũi TỐC-ĐỘ 29/08)
--------------------------------------------------------------------------------------------
Bản đầu so CẢ Ô ngữ cảnh 256×256. Đo trên 4 clip mascara của Đại ca (720×1280 · 24 fps · 144
khung, watermark Veo góc dưới phải): bàn tay lướt ở góc kia của ô làm lệch cả ô vọt lên, còn
quanh watermark không một pixel nào nhúc nhích — mỗi lần vọt là một lượt model gọi oan.
Số lượt trên bốn clip, cả ô → hào: 56→36 · 43→5 · 6→1 · 45→9. Hào là một VÒNG KHÉP KÍN quanh
vùng vá: mọi thứ đi vào/ra chỗ được vá đều phải BĂNG QUA nó; thứ duy nhất bị bỏ qua là chuyển
động ở xa — thứ không đổi được miếng vá. Hợp đồng hào canh ở `engine/tests/test_wm_hao.py` (`check:wm:hao`).

ĐÃ THỬ VÀ ĐO THẤY KHÔNG ĂN, đừng thử lại: chạy LÔ (batch) qua ONNX — 1 171 ms/ảnh ở batch 4 so
với 1 021 ms ở batch 1, TỆ HƠN; «gỡ trộn» lớp phủ bán trong suốt bằng số học — chỉ nhận diện được
hệ số khi nền dưới watermark biến thiên đủ, ba trong bốn clip vá ra một mảng nhiễu màu.

Chống LẬP LOÈ (temporal flicker): khi PHẢI gọi model, những pixel vá mà hai khung liên tiếp
gần như trùng nhau (|mới − cũ| < 8/255) được pha 50/50 với khung trước — nội dung tĩnh thì ổn
định dần thay vì run rẩy theo nhiễu nén, nội dung động (cánh tay lướt qua) giữ nguyên bản mới.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from collections import deque
from concurrent.futures import Future, ThreadPoolExecutor

# Engine root (cha của tools/) vào sys.path để import retouch.* — script bị gọi bằng đường
# tuyệt đối từ Rust, cwd không hứa hẹn gì.
_GOC = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _GOC not in sys.path:
    sys.path.insert(0, _GOC)

#: Hợp đồng với `watermark/lama.rs`: thấy chuỗi này trên stderr (đơn lượt) hoặc `ev:"unavailable"`
#: / `error.unavailable:true` (server) là Rust rơi về removelogo.
LAMA_UNAVAILABLE = "LAMA_UNAVAILABLE"

#: Ô ngữ cảnh quanh vùng: cạnh = max(cạnh vùng) × 3, sàn 256 px — LaMa cần thấy đủ nền để chép
#: (cùng lý lẽ REGION_PAD/REGION_MIN_FRAC của inpaint_lama, số ép về ca video: vùng ~60 px thì
#: ô 256 lên model 512 chỉ phóng 2×, còn nét).
O_TOI_THIEU = 256
O_THEO_VUNG = 3.0

#: Lệch trung bình (thang 0..255) TRONG HÀO giữa khung này và khung ĐÃ GỌI MODEL gần nhất mà
#: dưới mức này thì dán lại kết quả cũ thay vì gọi model. 2.0 ≈ nhiễu nén của một phông tĩnh;
#: một chuyển động thật (tay, bóng đổ) băng qua hào vượt xa nó ngay.
NGUONG_TAI_DUNG = 2.0

#: Bề rộng HÀO (px) — vành khép kín quanh vùng vá, là CỬA SỔ DUY NHẤT được đem so để quyết định
#: gọi model hay dán lại. 12 px rộng hơn lề dán (`le = 8`) nên hào phủ trọn mép mềm của miếng vá.
HAO_NO = 12

#: Pixel vá lệch dưới mức này (thang 0..255) giữa hai khung liên tiếp thì pha 50/50 — chống run.
NGUONG_ON_DINH = 8

#: Số session ORT chạy song song (WM-01 ①). Đo 10/09: 2 session × 9 luồng = 1,59× thông lượng;
#: hai session ×6 luồng = 1,46×. Ba session chưa đo — đừng tăng mà không đo.
POOL_MAC_DINH = 2

#: Số khung được phép «đang bay» (đã quyết định, chưa dán) — trần bộ nhớ và trần độ trễ tiến độ.
#: 4 đủ giữ hai session luôn bận khi mọi khung đều cần model; lớn hơn chỉ tốn RAM (mỗi khung 4K
#: là 25 MB) mà không thêm thông lượng.
CUA_SO = 4


def loi(msg: str) -> None:
    print(msg, file=sys.stderr, flush=True)


def o_ngu_canh(x: int, y: int, w: int, h: int, W: int, H: int) -> tuple[int, int, int, int]:
    """Ô VUÔNG ngữ cảnh quanh vùng (x,y,w,h), kẹp vào khung WxH — trả (x0, y0, cạnh, cạnh)."""
    canh = int(round(max(w, h) * O_THEO_VUNG))
    canh = max(canh, O_TOI_THIEU)
    canh = min(canh, W, H)
    cx, cy = x + w / 2.0, y + h / 2.0
    x0 = int(round(cx - canh / 2.0))
    y0 = int(round(cy - canh / 2.0))
    x0 = max(0, min(x0, W - canh))
    y0 = max(0, min(y0, H - canh))
    return x0, y0, canh, canh


def hao_cua_vung(oh: int, ow: int, ry: int, rx: int, rh: int, rw: int, no: int = HAO_NO):
    """HÀO của một vùng trong ô ngữ cảnh: hình chữ nhật vùng NỞ `no` px mỗi phía, kẹp vào ô.

    Trả lát cắt `(y0, y1, x0, x1)` — hào là một hình chữ nhật ĐẶC (gồm cả ruột vùng), không
    phải một cái vành rỗng, và đó là có chủ ý:

      · phần RUỘT bắt thay đổi của nền NGAY DƯỚI watermark (watermark bán trong suốt nên nền
        dưới nó vẫn lọt ra ~85% — một bàn tay đi qua dưới dấu sao lộ ngay ở đây);
      · phần VÀNH là vòng khép kín: mọi thứ đi vào/ra khỏi chỗ vá đều phải băng qua nó.

    Trả lát cắt chữ nhật chứ không trả mặt nạ boolean vì cắt lát là view, không cấp phát —
    phép so chạy MỖI KHUNG.
    """
    y0 = max(0, ry - no)
    y1 = min(oh, ry + rh + no)
    x0 = max(0, rx - no)
    x1 = min(ow, rx + rw + no)
    return y0, y1, x0, x1


class LamaGay(Exception):
    """Model gãy GIỮA clip. Ném ra để bỏ CẢ lượt — nửa clip vá + nửa clip còn watermark là một
    file rác; Rust chạy lại trọn clip bằng removelogo."""


def trong_so_mem(mask, np, cv2):
    """Trọng số composite MỀM của `inpaint_lama.inpaint` — dựng lại y hệt (Gauss σ = 1,5).

    Phải TRÙNG bản trong `inpaint`, vì `dan_vung` dùng nó để tách phần model sinh ra khỏi phần
    ảnh gốc trong miếng vá. Lệch một chút là mép vá đậm/nhạt lên trông thấy.
    """
    return np.clip(cv2.GaussianBlur(np.clip(mask, 0.0, 1.0), (0, 0), 1.5), 0.0, 1.0)


def ho_so_vung(x: int, y: int, w: int, h: int, W: int, H: int, np, cv2) -> dict:
    """Hồ sơ của MỘT vùng: ô ngữ cảnh + mask + lát dán + hào + trọng số mềm + ô nhớ tái dùng.

    Tách khỏi vòng lặp để phép thử dựng được hồ sơ y hệt lượt chạy thật mà không cần ffmpeg.
    `np`/`cv2` đưa vào chứ không import ở tầng module: hai gói ấy chỉ có trong venv engine, và
    hợp đồng «thiếu đồ thì báo LAMA_UNAVAILABLE» sẽ biến một máy thiếu numpy từ «rơi về
    removelogo» thành «ImportError không ai đọc».
    """
    ox, oy, ow, oh = o_ngu_canh(x, y, w, h, W, H)
    mask = np.zeros((oh, ow), np.float32)
    mask[y - oy : y - oy + h, x - ox : x - ox + w] = 1.0
    # LÁT DÁN: chỉ hình chữ nhật vùng + 8 px lề (phần mà composite mềm của inpaint có thể
    # chạm tới). Dán CẢ Ô ngữ cảnh là chép pixel-khung-cũ đè lên nền đang động quanh vùng.
    le = 8
    lat = (max(0, y - oy - le), min(oh, y - oy + h + le),
           max(0, x - ox - le), min(ow, x - ox + w + le))
    ly0, ly1, lx0, lx1 = lat
    return {
        "o": (ox, oy, ow, oh),
        "mask": mask,
        "lat": lat,
        "hao": hao_cua_vung(oh, ow, y - oy, x - ox, h, w),
        # Trọng số mềm của LÁT, thang 0..1, khuôn (h, w, 1) để nhân thẳng với ảnh 3 kênh.
        "w": trong_so_mem(mask, np, cv2)[ly0:ly1, lx0:lx1][..., None].astype(np.float32),
        "prev_in": None,    # HÀO (uint8) của lần GỌI MODEL gần nhất
        "prev_fill": None,  # PHẦN MODEL SINH của lát, đã nhân trọng số (float32, thang 0..255)
    }


# =================================================================================================
# HAI PHÉP NGUYÊN TỬ CỦA MỘT VÙNG TRÊN MỘT KHUNG — dùng chung cho đường tuần tự lẫn đường pool
# =================================================================================================
# `xu_ly_khung` (tuần tự, đường ĐỐI CHỨNG + phép thử `test_wm_hao.py`) và `xu_ly_clip` (pool,
# đường app) KHÔNG được mang hai bản chép của cùng một phép toán: cùng gọi `can_goi` rồi
# `dan_vung`. Một bản là một bản; hai bản là hai chỗ để lệch nhau đúng một pixel.


def can_goi(hs: dict, sub_u8, np) -> bool:
    """QUYẾT ĐỊNH — so HÀO của khung này với hào của lần gọi model gần nhất. `True` = phải gọi.

    Ghi `prev_in` NGAY tại đây (copy, vì `hao` là view vào khung sẽ bị dán đè): quyết định chỉ
    cần ĐẦU VÀO, nên nó chạy tuần tự theo khung mà không phải chờ kết quả model — đó chính là
    thứ cho phép inference chạy song song phía sau.
    """
    hy0, hy1, hx0, hx1 = hs["hao"]
    hao_nay = sub_u8[hy0:hy1, hx0:hx1]
    tai_dung = (
        hs["prev_in"] is not None
        and float(np.mean(np.abs(hao_nay.astype(np.int16) - hs["prev_in"].astype(np.int16))))
        < NGUONG_TAI_DUNG
    )
    if not tai_dung:
        hs["prev_in"] = hao_nay.copy()
    return not tai_dung


def dan_vung(hs: dict, sub_u8, patched, np) -> None:
    """DÁN — sửa `sub_u8` TẠI CHỖ. `patched` = ô đã vá (float 0..1) khi vừa gọi model, `None`
    khi dán lại kết quả cũ.

    ════════════════════════════════════════════════════════════════════════════════════════
    THỨ ĐƯỢC MANG SANG KHUNG SAU LÀ **PHẦN MODEL SINH RA**, KHÔNG PHẢI CẢ MIẾNG ẢNH
    ════════════════════════════════════════════════════════════════════════════════════════
    `inpaint` trả về lát đã composite sẵn:  lát = gốc·(1−w) + sinh·w  (w = trọng số mềm quanh
    mask). Cất NGUYÊN cái lát ấy rồi DÁN ĐÈ lên khung sau là đóng băng một mẩu ảnh đang chuyển
    động ở vành 8 px ngoài mask (đo được: vệt dọc đứng yên cạnh ngón tay, clip `hand` giây 0,5).

    Thuốc là số học: từ lát trả về TRỪ NGƯỢC phần ảnh gốc ra để lấy đúng phần model sinh,
    `fill = lát − gốc·(1−w)` (chính là `sinh·w`), rồi mỗi khung sau dán bằng

        khung_mới = sống·(1−w) + fill

    Ngoài mask w = 0 nên `khung_mới = sống` TỪNG BIT: không một pixel đang chuyển động nào bị
    một khung cũ đè lên nữa, dù cache có giữ miếng vá bao lâu đi nữa.
    """
    ly0, ly1, lx0, lx1 = hs["lat"]
    w = hs["w"]
    song = sub_u8[ly0:ly1, lx0:lx1].astype(np.float32)
    if patched is not None:
        fill = patched[ly0:ly1, lx0:lx1] * 255.0 - song * (1.0 - w)
        if hs["prev_fill"] is not None and hs["prev_fill"].shape == fill.shape:
            # Chống lập loè: phần sinh gần như đứng yên giữa hai lượt thì pha 50/50.
            lech = np.abs(fill - hs["prev_fill"]).max(axis=2)
            on_dinh = lech < NGUONG_ON_DINH
            fill[on_dinh] = ((fill + hs["prev_fill"]) * 0.5)[on_dinh]
        hs["prev_fill"] = fill
    # Cùng một phép cho cả hai nhánh: nền LUÔN là khung đang sống, chỉ phần model sinh mới đi
    # từ lượt gọi gần nhất sang.
    sub_u8[ly0:ly1, lx0:lx1] = np.clip(
        song * (1.0 - w) + hs["prev_fill"] + 0.5, 0, 255).astype(np.uint8)


def xu_ly_khung(f, ho_so: list, va, np) -> int:
    """Vá mọi vùng của MỘT khung `f` (uint8 BGR, SỬA TẠI CHỖ) — đường TUẦN TỰ. Trả SỐ LƯỢT GỌI.

    `va(anh01, mask)` là hàm vá — `inpaint_lama.inpaint` lúc chạy thật, một hàm đếm lúc thử.
    Đây là đường ĐỐI CHỨNG của đường pool (`xu_ly_clip`): cùng `can_goi` + `dan_vung`, nên hai
    đường phải cho cùng một output — `test_wm_pool.py` so từng pixel. `test_wm_hao.py` gọi
    thẳng hàm này vì SỐ LƯỢT GỌI là thứ mũi tốc-độ đem gate: nó tất định (khác số giây).
    """
    goi = 0
    for hs in ho_so:
        ox, oy, ow, oh = hs["o"]
        sub_u8 = f[oy : oy + oh, ox : ox + ow]
        patched = None
        if can_goi(hs, sub_u8, np):
            patched = va(sub_u8.astype(np.float32) / 255.0, hs["mask"])
            if patched is None:
                raise LamaGay
            goi += 1
        dan_vung(hs, sub_u8, patched, np)
    return goi


# =================================================================================================
# POOL SESSION — WM-01 ①
# =================================================================================================


class BoVa:
    """N session ORT, mỗi session một luồng, cùng một model — inference chạy song song.

    Mỗi luồng thợ giữ ĐÚNG MỘT session (khoá theo luồng), nên hai lượt không bao giờ đè lên
    nhau trong cùng một session — ORT session KHÔNG hứa an toàn cho `run()` đồng thời trên cùng
    một đối tượng với mọi EP. `so_luong=1` là đường tuần tự có hàng đợi: dùng làm ĐỐI CHỨNG.
    """

    def __init__(self, so_luong: int, luong_moi_session: int, inpaint_lama) -> None:
        import onnxruntime as ort

        self._lama = inpaint_lama
        self._sessions: list = []
        t0 = time.perf_counter()
        for _ in range(max(1, so_luong)):
            so = ort.SessionOptions()
            if luong_moi_session > 0:
                so.intra_op_num_threads = luong_moi_session
            # CPU VÀ CHỈ CPU — án CoreML chậm 3,4× ở `inpaint_lama.py`.
            self._sessions.append(
                ort.InferenceSession(str(inpaint_lama.MODEL), so, providers=["CPUExecutionProvider"])
            )
        self.load_ms = (time.perf_counter() - t0) * 1000.0
        self.so_luong = len(self._sessions)
        self._ranh = deque(self._sessions)
        self._pool = ThreadPoolExecutor(max_workers=self.so_luong, thread_name_prefix="lama")
        self.hong = False

    def _mot_luot(self, anh01, mask):
        # Lấy một session rảnh. Số luồng thợ == số session nên không bao giờ thiếu; deque là
        # thread-safe cho append/popleft.
        sess = self._ranh.popleft()
        try:
            return self._lama.inpaint_voi(sess, anh01, mask)
        finally:
            self._ranh.append(sess)

    def submit(self, anh01, mask) -> Future:
        return self._pool.submit(self._mot_luot, anh01, mask)

    def dong(self) -> None:
        self._pool.shutdown(wait=False, cancel_futures=True)


# =================================================================================================
# LÕI ỐNG — đọc khung → quyết định (tuần tự) → pool → dán (tuần tự) → ghi. KHÔNG biết ffmpeg.
# =================================================================================================


def chay_ong(doc_vao, kich: int, kho, ho_so: list, pool, ghi, bao_khung, np, do: dict | None):
    """Chạy trọn dãy khung qua ống ba pha. Trả `(số khung đã ghi, số lượt gọi model)`.

    `doc_vao(bytearray) -> int` đổ MỘT khung vào bộ đệm (trả số byte; < `kich` = hết) ·
    `ghi(bytes-like)` nhận khung đã vá theo ĐÚNG thứ tự · `bao_khung(k)` gọi sau mỗi khung ghi.
    `pool` chỉ cần `.submit(anh01, mask) -> Future`. Tách khỏi ffmpeg để `test_wm_pool.py` lái
    được bằng khung giả và model giả — chính vòng lặp này, không phải một bản chép.

    VÒNG ĐỆM khung: CUA_SO + 2 bộ đệm ghi được, xoay vòng. Một bộ đệm chỉ được tái dùng sau khi
    khung của nó đã ra khỏi cửa sổ (đã ghi) — cửa sổ không bao giờ giữ quá CUA_SO + 1 khung nên
    vòng CUA_SO + 2 là đủ. Đọc bằng `readinto` thay vì `read` + `copy()`: bớt một lần cấp phát +
    một lần chép mỗi khung (25 MB mỗi khung ở 4K).
    """
    H, W = kho
    SO_DEM = CUA_SO + 2
    dem_vong = [bytearray(kich) for _ in range(SO_DEM)]
    khung_vong = [np.frombuffer(b, np.uint8).reshape(H, W, 3) for b in dem_vong]

    cua_so: deque = deque()  # (chỉ số đệm, [(hs, future|None), …])
    da_ghi = 0
    da_doc = 0
    goi_model = 0

    def dan_va_ghi(muc) -> None:
        nonlocal da_ghi
        i, viec = muc
        f = khung_vong[i]
        for hs, fut in viec:
            patched = None
            if fut is not None:
                patched = fut.result()
                if patched is None:
                    raise LamaGay
            ox, oy, ow, oh = hs["o"]
            a1 = time.perf_counter() if do else 0.0
            dan_vung(hs, f[oy : oy + oh, ox : ox + ow], patched, np)
            if do:
                do["dan"] += time.perf_counter() - a1
        a2 = time.perf_counter() if do else 0.0
        ghi(dem_vong[i])
        if do:
            do["ghi"] += time.perf_counter() - a2
        da_ghi += 1
        bao_khung(da_ghi)

    def san_sang(muc) -> bool:
        return all(fut is None or fut.done() for _, fut in muc[1])

    try:
        while True:
            i = da_doc % SO_DEM
            a0 = time.perf_counter() if do else 0.0
            n = doc_vao(dem_vong[i])
            if do:
                do["doc"] += time.perf_counter() - a0
            if not n or n < kich:
                break
            da_doc += 1
            f = khung_vong[i]

            viec = []
            a1 = time.perf_counter() if do else 0.0
            for hs in ho_so:
                ox, oy, ow, oh = hs["o"]
                sub = f[oy : oy + oh, ox : ox + ow]
                fut = None
                if can_goi(hs, sub, np):
                    # Ô đi vào pool phải là BẢN SAO: khung sống sẽ bị dán đè ở pha sau, còn
                    # inference thì đang chạy ở luồng khác.
                    fut = pool.submit(sub.astype(np.float32) / 255.0, hs["mask"])
                    goi_model += 1
                viec.append((hs, fut))
            if do:
                do["quyet_dinh"] += time.perf_counter() - a1
            cua_so.append((i, viec))

            # Tháo cửa sổ: khung đầu đã đủ kết quả thì dán ngay; cửa sổ đầy thì CHỜ khung đầu.
            while cua_so and (len(cua_so) > CUA_SO or san_sang(cua_so[0])):
                dan_va_ghi(cua_so.popleft())

        while cua_so:
            dan_va_ghi(cua_so.popleft())
        return da_ghi, goi_model
    finally:
        for _, viec in cua_so:
            for _, fut in viec:
                if fut is not None:
                    fut.cancel()


# =================================================================================================
# MỘT CLIP — đường POOL (đường app): ffmpeg giải mã → chay_ong → ffmpeg mã hoá
# =================================================================================================


def xu_ly_clip(
    inp: str, out: str, vungs: list, ffmpeg: str, vcodec: str, vq: int, audio: str,
    pool: BoVa, np, cv2, bao_tien_do, do: dict | None,
) -> dict:
    """Vá TRỌN một clip. Trả `{"frames","lama_calls","secs","bytes"}`; ném `LamaGay` khi model
    gãy giữa chừng (người gọi báo `unavailable`), ném `RuntimeError` cho lỗi khác.

    Vòng lặp ba pha, và chỉ pha giữa là song song:
        đọc khung k  → QUYẾT ĐỊNH tuần tự (can_goi)  → submit vào pool
                     → cửa sổ giữ tối đa CUA_SO khung «đang bay»
        khung đầu cửa sổ có đủ kết quả → DÁN tuần tự (dan_vung) → ghi encoder → progress
    Vì `prev_in` chỉ đổi ở pha quyết định và `prev_fill` chỉ đổi ở pha dán — cả hai đều tuần
    tự theo khung — chuỗi kết quả trùng đường tuần tự. Pool chỉ đổi THỜI GIAN, không đổi GIÁ TRỊ.
    """
    cap = cv2.VideoCapture(inp)
    if not cap.isOpened():
        raise RuntimeError(f"Cannot open {inp}")
    W = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    H = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
    cap.release()
    if W <= 0 or H <= 0:
        raise RuntimeError("The source reports a zero picture size.")
    if not (0.1 < fps <= 240.0):
        fps = 25.0  # nguồn không khai fps — 25 giữ thời lượng gần đúng thay vì nổ

    kep = []
    for (x, y, w, h) in vungs:
        x = max(0, min(int(x), W - 1)); y = max(0, min(int(y), H - 1))
        w = max(1, min(int(w), W - x)); h = max(1, min(int(h), H - y))
        kep.append((x, y, w, h))
    if not kep:
        raise RuntimeError("No region to remove.")
    ho_so = [ho_so_vung(x, y, w, h, W, H, np, cv2) for (x, y, w, h) in kep]

    part = out + ".part"
    os.makedirs(os.path.dirname(out) or ".", exist_ok=True)

    giai_ma = subprocess.Popen(
        [ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin",
         "-i", inp, "-an", "-sn", "-dn",
         "-f", "rawvideo", "-pix_fmt", "bgr24", "-"],
        stdout=subprocess.PIPE,
    )
    ma_hoa_args = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
                   "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}",
                   "-r", f"{fps:.6f}", "-i", "-",
                   "-i", inp]
    if audio == "copy":
        ma_hoa_args += ["-map", "0:v", "-map", "1:a?", "-c:a", "copy"]
    elif audio == "aac":
        ma_hoa_args += ["-map", "0:v", "-map", "1:a?", "-c:a", "aac", "-b:a", "192k"]
    else:
        ma_hoa_args += ["-map", "0:v", "-an"]
    if vcodec == "libx264":
        ma_hoa_args += ["-c:v", "libx264", "-crf", str(vq), "-preset", "medium"]
    else:  # h264_videotoolbox · mpeg4 — cùng cờ -q:v (thang từng bộ do Rust đổi sẵn)
        ma_hoa_args += ["-c:v", vcodec, "-q:v", str(vq)]
    ma_hoa_args += ["-pix_fmt", "yuv420p", "-movflags", "+faststart", "-f", "mp4", part]
    ma_hoa = subprocess.Popen(ma_hoa_args, stdin=subprocess.PIPE, stderr=subprocess.PIPE)

    kich = W * H * 3
    t0 = time.perf_counter()
    doc_ra = giai_ma.stdout
    try:
        khung, goi_model = chay_ong(
            lambda dem: doc_ra.readinto(memoryview(dem)), kich, (H, W), ho_so, pool,
            ma_hoa.stdin.write, lambda k: bao_tien_do(k / fps), np, do,
        )

        ma_hoa.stdin.close()
        ma = ma_hoa.wait()
        doc_ra.close()
        giai_ma.wait()
        if ma != 0:
            duoi = (ma_hoa.stderr.read() or b"").decode("utf-8", "replace").strip()
            raise RuntimeError(f"ffmpeg encode failed: {duoi.splitlines()[-1] if duoi else ma}")
        if khung == 0:
            raise RuntimeError("No frame could be decoded from the source.")
        from retouch.ghi_ben import chot_file_ben   # thuần stdlib — không kéo cv2 lúc nạp module
        chot_file_ben(part, out)
        mat = time.perf_counter() - t0
        return {
            "frames": khung, "lama_calls": goi_model, "secs": mat,
            "bytes": os.path.getsize(out),
        }
    finally:
        # Nhánh lỗi/ngoại lệ: đóng pipe cho hai con tự chết, dọn .part. (Nhánh thành công đã
        # os.replace nên part không còn. Việc còn bay trong pool đã bị `chay_ong` huỷ.)
        for p in (giai_ma, ma_hoa):
            try:
                if p.poll() is None:
                    p.kill()
                    p.wait()
            except Exception:
                pass
        try:
            if os.path.exists(part):
                os.remove(part)
        except Exception:
            pass


# =================================================================================================
# HAI CỬA VÀO — đơn lượt và server — cùng đi qua `xu_ly_clip`
# =================================================================================================


def _nap(pool_n: int, luong: int):
    """Import + dựng pool. Trả `(inpaint_lama, np, cv2, pool)` hoặc `(None, lý do)` khi máy
    thiếu đồ — người gọi dịch thành LAMA_UNAVAILABLE (đơn lượt: stderr + mã 3; server: sự kiện
    `unavailable` + mã 3). Import ở đây chứ không ở tầng module — lý do ở `ho_so_vung`.
    """
    try:
        import cv2
        import numpy as np
        from retouch import inpaint_lama
    except Exception as e:  # venv thiếu đồ — Rust rơi về removelogo, không phải lỗi người dùng
        return None, f"import failed: {e}"
    if not inpaint_lama.available():
        return None, f"model missing at {inpaint_lama.MODEL}"
    try:
        pool = BoVa(pool_n, luong, inpaint_lama)
    except Exception as e:
        return None, f"onnxruntime could not load the model: {e}"
    return (inpaint_lama, np, cv2, pool), None


def _do_moi() -> dict:
    return {"doc": 0.0, "quyet_dinh": 0.0, "dan": 0.0, "ghi": 0.0}


def _dong_do(do: dict, kq: dict, load_ms: float) -> str:
    return (
        f"do: nap_ms={load_ms:.0f} doc={do['doc']:.2f} quyet_dinh={do['quyet_dinh']:.2f} "
        f"dan={do['dan']:.2f} ghi={do['ghi']:.2f} tong={kq['secs']:.2f} "
        f"khung={kq['frames']} goi={kq['lama_calls']}"
    )


def chay_don_luot(a) -> int:
    nap, ly_do = _nap(a.pool, a.threads)
    if nap is None:
        loi(f"{LAMA_UNAVAILABLE}: {ly_do}")
        return 3
    _lama, np, cv2, pool = nap
    vungs = []
    for phan in a.regions.split(";"):
        try:
            vungs.append(tuple(int(v) for v in phan.split(",")))
        except ValueError:
            loi(f"Bad region '{phan}'")
            return 1
    do = _do_moi() if os.environ.get("SKY_WM_DO") else None
    try:
        kq = xu_ly_clip(
            a.input, a.output, vungs, a.ffmpeg, a.vcodec, a.vq, a.audio, pool, np, cv2,
            lambda giay: loi(f"time={giay:.2f}"), do,
        )
    except LamaGay:
        loi(f"{LAMA_UNAVAILABLE}: the model failed mid-run")
        return 3
    except RuntimeError as e:
        loi(str(e))
        return 1
    finally:
        pool.dong()
    loi(f"done frames={kq['frames']} lama_calls={kq['lama_calls']} secs={kq['secs']:.1f}")
    if do:
        loi(_dong_do(do, kq, pool.load_ms))
    return 0


def _phat(obj: dict) -> None:
    """Một sự kiện = một dòng JSON trên stdout. `flush` từng dòng: Rust đọc theo dòng, một dòng
    kẹt trong bộ đệm là một thanh tiến độ đứng im."""
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def chay_server(a) -> int:
    """Worker BỀN. Vòng đời do Rust cầm: nó spawn ta khi có việc, giết ta sau 90 s không việc
    (WM-03) hoặc khi người dùng huỷ giữa clip. Giữa hai việc ta chỉ đứng ở `readline()`.

    Hợp đồng dòng: `{"cmd":"clean", …}` → dãy `progress` → đúng MỘT `done` hoặc `error`;
    `{"cmd":"quit"}` → thoát 0. Dòng lạ → `error` rồi tiếp tục đọc (không chết vì một dòng
    hỏng). `error.unavailable = true` nghĩa là model đã gãy: Rust rơi về removelogo cho clip
    ấy VÀ nên giết ta — ta cũng tự thoát 3 ngay sau khi báo, để không có worker nào sống với
    một model chết.
    """
    nap, ly_do = _nap(a.pool, a.threads)
    if nap is None:
        _phat({"ev": "unavailable", "reason": ly_do})
        return 3
    _lama, np, cv2, pool = nap
    _phat({"ev": "ready", "load_ms": round(pool.load_ms), "pool": pool.so_luong, "pid": os.getpid()})
    try:
        for dong in sys.stdin:
            dong = dong.strip()
            if not dong:
                continue
            try:
                y = json.loads(dong)
            except json.JSONDecodeError:
                _phat({"ev": "error", "id": None, "message": "bad json line", "unavailable": False})
                continue
            cmd = y.get("cmd")
            if cmd == "quit":
                return 0
            if cmd != "clean":
                _phat({"ev": "error", "id": y.get("id"), "message": f"unknown cmd {cmd!r}", "unavailable": False})
                continue
            vid = y.get("id")
            do = _do_moi() if os.environ.get("SKY_WM_DO") else None
            try:
                vungs = [tuple(int(v) for v in r) for r in y["regions"]]
                kq = xu_ly_clip(
                    y["input"], y["output"], vungs, y["ffmpeg"],
                    y.get("vcodec", "h264_videotoolbox"), int(y.get("vq", 80)), y.get("audio", "copy"),
                    pool, np, cv2,
                    lambda giay: _phat({"ev": "progress", "id": vid, "secs": round(giay, 3)}),
                    do,
                )
            except LamaGay:
                _phat({"ev": "error", "id": vid, "message": "the model failed mid-run", "unavailable": True})
                return 3
            except (RuntimeError, KeyError, ValueError, TypeError) as e:
                _phat({"ev": "error", "id": vid, "message": str(e) or e.__class__.__name__, "unavailable": False})
                continue
            ra = {"ev": "done", "id": vid, **{k: (round(v, 3) if isinstance(v, float) else v) for k, v in kq.items()}}
            if do:
                ra["do"] = {k: round(v, 3) for k, v in do.items()}
                ra["nap_ms"] = round(pool.load_ms)
            _phat(ra)
        return 0
    finally:
        pool.dong()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--server", action="store_true", help="worker bền: JSON lines trên stdin/stdout")
    ap.add_argument("--input")
    ap.add_argument("--output")
    ap.add_argument("--regions", help="x,y,w,h;x,y,w,h — toạ độ px khổ nguồn")
    ap.add_argument("--ffmpeg")
    ap.add_argument("--vcodec", default="h264_videotoolbox")
    ap.add_argument("--vq", type=int, default=80)
    ap.add_argument("--audio", choices=["copy", "aac", "none"], default="copy")
    ap.add_argument("--pool", type=int, default=POOL_MAC_DINH, help="số session ORT song song")
    ap.add_argument("--threads", type=int, default=9, help="luồng ORT mỗi session (0 = ORT tự chọn)")
    a = ap.parse_args()
    if a.server:
        return chay_server(a)
    for c in ("input", "output", "regions", "ffmpeg"):
        if getattr(a, c) is None:
            ap.error(f"--{c} is required without --server")
    return chay_don_luot(a)


if __name__ == "__main__":
    sys.exit(main())
