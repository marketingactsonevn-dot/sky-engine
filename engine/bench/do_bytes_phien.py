# -*- coding: utf-8 -*-
"""
ĐO BYTE MỘT PHIÊN LÀM VIỆC — bộ đo đứng sau con số 353,3 MB của §K10.

VÌ SAO CÓ FILE NÀY. Con số «một phiên 1600px tốn 67,6 MB» đo một lần hồi 04/08/2026 rồi sống
thêm ba tuần sau khi nó chết, và trong ba tuần ấy nó tự nhân lên thành cả một ngân sách RAM
(«6 phiên = 406 MB», «8 phiên = 540 MB») mà `registry.py` khai thẳng ra Config Hub. Nó sống lâu
được vì không ai chạy lại được nó: phép đo cũ nằm trong một scratchpad đã theo thư mục cũ đi mất.
Một con số không chạy lại được thì không phải phép đo, nó là lời đồn. File này để bất kỳ ai cũng
gõ một dòng là có số mới.

CÁCH ĐO. Không ước lượng, không `psutil`: đọc thẳng HAI cuốn sổ của chính app —
`pipeline.cache_stats()['bytesHeld']` và `masks.so_ram()` — rồi đối chiếu chúng với nhau. Hai sổ
đếm cùng một tập ô bằng hai đường khác nhau, nên hiệu của chúng phải là 0 TỪNG BYTE; lệch một
byte là một trong hai đang đếm sai và cả lượt phải vứt.

POSITIVE CONTROL — REQUIRED; WITHOUT IT, REPORT NO NUMBER (§C-39 of `docs/BAY-NATIVE.md`: a
measurement can end up describing the environment instead of the thing being measured). Here the
control opens ONE more session in the same run with the same meter. The system MUST react —
`sessions` 1→2 and `bytesHeld` grows by about one full session. Zero means the meter reads a dead
ledger and every number above is meaningless. The meter scores itself under the key `doiChungDuong`.

KẾT QUẢ 08/09/2026 (M5 Max 128 GiB, `demo_train_36.JPG` 8192×5464 = 44,8 MP, preset đầy đủ 8
nhóm + crop 2,5°, trạng thái dừng sau 7 khung KHÁC giá trị):

        1600px  353,3 MB/phiên      900px  160,7 MB/phiên      trần app 480 MB
        đối chứng dương: sessions 1→2, bytesHeld +335,0 MB @1600 / +155,7 MB @900
        hai cuốn sổ lệch 0 byte ở cả bốn mốc

    ⇒ HAI phiên nét (688,3 MB) đã vượt trần, không phải sáu.

CHỈ ĐỌC: không sửa file mã, không đụng luật audio, không ghi gì ra đĩa ngoài stdout.
Chạy:  engine/.venv/bin/python engine/bench/do_bytes_phien.py [1600|900]
"""
import json
import os
import sys

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ENGINE = os.path.join(REPO, "engine")
IMG_A = os.path.join(REPO, "Demo", "Ảnh Raw demo", "demo_train_36.JPG")
IMG_B = os.path.join(REPO, "Demo", "Ảnh Raw demo", "demo_train_1.JPG")
LUT = os.path.join(REPO, "vendor", "luts", "seoul", "Daylight 01.cube")
sys.path.insert(0, ENGINE)

from retouch import masks, pipeline  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

#: Preset đầy đủ 8 nhóm — dựng theo ĐÚNG điều kiện đo §K10 (crop 2,5° + vignette + sharpen 30 +
#: hạt phim 20 + khử nhiễu 20). Đổi preset là đổi con số; ai sửa dict này phải sửa cả §K10, cả
#: `registry.py`, và thêm số cũ vào `SO_HET_HAN` của `check-so-ram-hub.mjs`.
DAY_DU = {
    "color": {"temperature": 15, "contrast": 10, "dehaze": 20, "clarity": 20,
              "texture": 20, "vibrance": 15, "brilliance": 20,
              "lut_path": LUT, "lut_amount": 60},
    "noise": {"luminance": 20, "color": 20, "grain_amount": 20},
    "sharpen": {"amount": 30},
    "vignette": {"amount": -40},
    "skin": {"freq_sep": 40},
    "blemish": {"blemish_amount": 30, "reduce_shine": 30},
    "wrinkle": {"forehead": 40, "eye_wrinkles": 40, "smile_line_l": 40, "smile_line_r": 40},
    "tone": {"radiance": 15},
    "reshape": {"jaw_l": 30, "jaw_r": 30},
    "crop": {"angle": 2.5},
}


def chup(nhan: str) -> dict:
    """Một lần đọc CẢ HAI cuốn sổ, cùng thời điểm — hiệu của chúng là phép tự kiểm của bộ đo."""
    cs = pipeline.cache_stats()
    sr = masks.so_ram()
    return {
        "nhan": nhan,
        "sessions": cs["sessions"],
        "bytesHeld": cs["bytesHeld"],
        "bytesHeld_soram": sr["bytesHeld"],
        "bytesDem": sr["bytesDem"],
        "bytesNhaDuoc": sr["bytesNhaDuoc"],
        "maskBytes": sr["maskBytes"], "anhBytes": sr["anhBytes"],
        "khacBytes": sr["khacBytes"], "lamaBytes": sr["lamaBytes"],
        "ridgeBytes": sr["ridgeBytes"], "doanBytes": sr["doanBytes"],
        # Vùng mù ngoài `_SESSIONS` (§3.6 Đ5) — in ra để không ai tưởng `bytesHeld` là tất cả.
        "ngoaiSession": sr.get("ngoaiSession", {}),
        "tran": sr["tran"],
        "portraitBytes": cs.get("portraitBytes", 0),
        "geomBytes": cs.get("geomBytes", 0),
        "omemoBytes": cs.get("omemoBytes", 0),
    }


def main() -> int:
    kho = int(sys.argv[1]) if len(sys.argv) > 1 else 1600
    ket = {"kho": kho, "anh": IMG_A, "moc": []}

    # M0 · sổ rỗng. Ra khác 0 ở đây nghĩa là bộ đo đang đếm rác của lượt trước.
    ket["moc"].append(chup("M0 · chưa mở phiên nào"))

    p = RetouchParams.from_dict(DAY_DU)
    s = pipeline.session_for(IMG_A, kho)
    s.render(p)
    ket["moc"].append(chup("M1 · MỘT phiên %d, preset đầy đủ, 1 khung" % kho))

    # M1b · 7 khung KHÁC giá trị. Ô đoạn và memo chỉ đầy sau vài khung, nên đo một khung là CẬN
    # DƯỚI; và để giá trị GIỐNG nhau thì `GeomCache` trúng và cả bảng ra số giả (§E-11).
    for v in (35, 45, 55, 25, 65, 15):
        d = json.loads(json.dumps(DAY_DU))
        d["wrinkle"]["forehead"] = v
        d["color"]["temperature"] = v - 20
        pipeline.session_for(IMG_A, kho).render(RetouchParams.from_dict(d))
    ket["moc"].append(chup("M1b · MỘT phiên %d, sau 7 khung khác giá trị" % kho))

    # ĐỐI CHỨNG DƯƠNG — tác động mà hệ KHÔNG THỂ không phản ứng.
    pipeline.session_for(IMG_B, kho).render(RetouchParams.from_dict(DAY_DU))
    ket["moc"].append(chup("ĐC+ · HAI phiên %d" % kho))

    m1, dc = ket["moc"][2], ket["moc"][3]
    ket["doiChungDuong"] = {
        "sessionsTang": dc["sessions"] - m1["sessions"],
        "bytesTang": dc["bytesHeld"] - m1["bytesHeld"],
        # Ngưỡng 20 MB, không phải «> 0»: một phiên thật luôn hàng trăm MB, còn vài MB lẻ thì
        # có thể chỉ là một ô dùng chung — ngưỡng lỏng quá thì đối chứng gật cho cả máy đo hỏng.
        "dat": bool(dc["sessions"] - m1["sessions"] == 1
                    and dc["bytesHeld"] - m1["bytesHeld"] > 20_000_000),
    }
    # Hai cuốn sổ phải khớp TỪNG BYTE (§K6) — mọi giá trị ở đây phải là 0.
    ket["hopSo"] = {m["nhan"]: m["bytesHeld"] - m["bytesHeld_soram"] for m in ket["moc"]}

    print(json.dumps(ket, ensure_ascii=False, indent=1))
    mb = lambda v: round(v / 1e6, 2)                                          # noqa: E731
    for m in ket["moc"]:
        print("%-46s sessions=%d  bytesHeld=%8.2f MB  mask=%7.2f MB"
              % (m["nhan"], m["sessions"], mb(m["bytesHeld"]), mb(m["maskBytes"])),
              file=sys.stderr)
    print("ĐỐI CHỨNG DƯƠNG: %s (+%.2f MB, sessions +%d) · hợp sổ: %s"
          % ("ĐẠT" if ket["doiChungDuong"]["dat"] else "HỎNG — VỨT CẢ LƯỢT",
             mb(ket["doiChungDuong"]["bytesTang"]), ket["doiChungDuong"]["sessionsTang"],
             "khớp 0 byte" if not any(ket["hopSo"].values()) else "LỆCH — VỨT CẢ LƯỢT"),
          file=sys.stderr)
    return 0 if ket["doiChungDuong"]["dat"] and not any(ket["hopSo"].values()) else 1


if __name__ == "__main__":
    raise SystemExit(main())
