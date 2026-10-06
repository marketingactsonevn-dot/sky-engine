# -*- coding: utf-8 -*-
"""
GATE DÒ VẬT THỂ (YOLOX, 04/09) — `retouch/detect.py`.

KHUÔN KHÁC `test_upscale.py` CÓ CHỦ Ý: ở đây mỗi phép là một DÒNG BẢNG tự nói ĐẠT/HỎNG kèm số đo
của chính nó, vì gần hết bài của file này là «một con số so với một ngưỡng» chứ không phải «chạy
xong không nổ». Đọc cột số là biết ta còn cách ngưỡng bao xa — thứ một dấu ✓ không nói được, và
là thứ cần khi ai đó đổi trọng số sang bản khác.

BẢY ĐIỀU ĐƯỢC CANH, và điều nào cũng là một cách hỏng IM LẶNG của một bộ dò (mạng vẫn chạy, vẫn
ra hộp, chỉ là hộp sai — không có gì đỏ lên để mà thấy):

  1 · dò được «person» trên ảnh CHÂN DUNG THẬT với điểm hợp lý — bài duy nhất chứng minh cả dây
      chuyền tiền xử lý ↔ trọng số ↔ giải mã khớp nhau. Sai một mắt xích là điểm tụt, không nổ;
  2 · HỘP NẰM TRONG BIÊN ảnh gốc — bắt đúng lỗi «quên giải mã lưới» (mọi hộp dúm ở góc trên-trái)
      và lỗi «quên chia tỉ lệ thu» (mọi hộp bé bằng 1/8 và nằm lệch);
  3 · NMS không trả hai hộp CÙNG LỚP chồng nhau quá ngưỡng, kèm một ca ĐỐI CHỨNG ÂM (tắt NMS
      bằng `iou=1.0`) chứng minh phép đo còn khả năng bắt lỗi — lệ `test_tile.py` ca 2;
  4 · ẢNH TRƠN không sinh hộp ma — bắt lỗi lấy `điểm_lớp` mà quên nhân `điểm_vật`;
  5 · THIẾU TRỌNG SỐ ⇒ một CÂU TIẾNG NGƯỜI có chỉ đường, không phải traceback;
  6 · `nms` và `_thu_anh` kiểm THẲNG bằng dữ liệu dựng tay — hai hàm thuần, không cần mạng, nên
      chúng phải xanh cả trên máy chưa tải trọng số;
  7 · thứ tự trả về theo DIỆN TÍCH giảm dần, và `hopTyLe` khớp `hop` — hai thứ UI dựa vào để vẽ
      danh sách bấm và để dựng mặt nạ; lệch một trong hai là bấm một hộp vá một chỗ khác.

Thiếu trọng số ⇒ in BỎ QUA cho phần cần mạng và vẫn chạy hết phần thuần (lệ `test_upscale.py`):
trọng số nằm ngoài bản cài nên một máy sạch không có chúng, và một gate đỏ vì thiếu tài nguyên
tuỳ chọn là một gate người ta sẽ học cách bỏ qua.

Chạy:  engine/.venv/bin/python tests/test_detect.py    (~3 s có trọng số, < 1 s khi thiếu)
"""
from __future__ import annotations

import sys
import tempfile
import time
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import detect  # noqa: E402

GOC = Path(__file__).resolve().parents[1]
#: Ảnh THẬT có sẵn trong repo — KHÔNG tải ảnh mới. `real/` là ảnh cưới 45 MP của Đại ca,
#: `ffhq/` là chân dung 1024². Hai khổ khác nhau hai bậc là đúng thứ cần để bài 2 có nghĩa.
ANH_LON = GOC / "bench" / "corpus" / "images" / "real" / "demo_train_10.JPG.jpg"
ANH_NHO = GOC / "bench" / "corpus" / "images" / "ffhq" / "00293.png"
#: Ảnh có một vật thứ hai rõ ràng (đo 04/09: `cell phone` 0,86) — bài «không chỉ có người».
ANH_VAT = GOC / "bench" / "corpus" / "images" / "real" / "demo_train_6.jpg.jpg"

_SO_DAT = 0
_SO_HONG = 0
_MOC: list[str] = []


def phep(ten: str, dat: bool, do: str = "") -> bool:
    """Một dòng bảng. Trả lại `dat` để người gọi rẽ nhánh mà không phải giữ thêm biến."""
    global _SO_DAT, _SO_HONG
    if dat:
        _SO_DAT += 1
    else:
        _SO_HONG += 1
    print(f"  {'ĐẠT ' if dat else 'HỎNG'} │ {ten:<52} │ {do}")
    return dat


def muc(ten: str) -> None:
    print(f"\n── {ten} " + "─" * max(0, 74 - len(ten)))


def _iou(a: list[float], b: list[float]) -> float:
    """IoU của hai hộp `[x, y, w, h]`."""
    ax2, ay2 = a[0] + a[2], a[1] + a[3]
    bx2, by2 = b[0] + b[2], b[1] + b[3]
    cw = max(0.0, min(ax2, bx2) - max(a[0], b[0]))
    ch = max(0.0, min(ay2, by2) - max(a[1], b[1]))
    chung = cw * ch
    return chung / max(1e-9, a[2] * a[3] + b[2] * b[3] - chung)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# PHẦN THUẦN — xanh cả trên máy chưa tải trọng số
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_bang_lop() -> None:
    muc("BẢNG 80 LỚP — thứ tự là HỢP ĐỒNG với trọng số, không phải một danh sách để sắp lại")
    phep("LOP_EN đủ 80 tên", len(detect.LOP_EN) == detect.SO_LOP, f"{len(detect.LOP_EN)}")
    phep("LOP_VI đủ 80 tên", len(detect.LOP_VI) == detect.SO_LOP, f"{len(detect.LOP_VI)}")
    phep("không tên EN nào trùng", len(set(detect.LOP_EN)) == detect.SO_LOP,
         f"{len(set(detect.LOP_EN))} tên phân biệt")
    phep("không tên VI nào trùng", len(set(detect.LOP_VI)) == detect.SO_LOP,
         f"{len(set(detect.LOP_VI))} tên phân biệt")
    # Chỉ số 0 = «person» là thứ cả chỗ dùng dựa vào. Nếu bảng bị dịch một dòng thì đây là phép
    # duy nhất bắt được mà không cần chạy mạng.
    phep("lớp 0 là 'person' / 'người'",
         detect.LOP_EN[0] == "person" and detect.LOP_VI[0] == "người",
         f"{detect.LOP_EN[0]} · {detect.LOP_VI[0]}")
    phep("mọi lớp trong LOP_HAY_DUNG đều có thật trong bảng",
         all(x in detect.LOP_EN for x in detect.LOP_HAY_DUNG),
         f"{len(detect.LOP_HAY_DUNG)} lớp ưu tiên")


def bai_thu_anh() -> None:
    muc("THƯ ẢNH (letterbox) — dán GÓC TRÊN-TRÁI, nền 114, không chuẩn hoá")
    for w, h in ((1000, 500), (500, 1000), (640, 640), (13, 4000)):
        x, r = detect._thu_anh(np.full((h, w, 3), 200, np.uint8))
        khop_kho = x.shape == (1, 3, detect.KHO_VAO, detect.KHO_VAO)
        # Tỉ lệ phải là tỉ lệ NHỎ HƠN của hai chiều — lấy nhầm chiều là ảnh tràn ra ngoài khung.
        r_dung = abs(r - min(detect.KHO_VAO / h, detect.KHO_VAO / w)) < 1e-9
        nw, nh = max(1, int(w * r)), max(1, int(h * r))
        anh = x[0, :, :nh, :nw]
        # Góc dưới-phải PHẢI là nền đệm khi ảnh không vuông; khi vuông thì không còn chỗ đệm nào.
        con_cho = nh < detect.KHO_VAO or nw < detect.KHO_VAO
        dem_dung = (not con_cho) or float(x[0, 0, detect.KHO_VAO - 1, detect.KHO_VAO - 1]) == 114.0
        phep(f"khổ {w}×{h} → tensor 640², r đúng, ảnh ở góc trên-trái",
             khop_kho and r_dung and dem_dung and abs(float(anh.mean()) - 200.0) < 2.0,
             f"r={r:.4f} ảnh {nw}×{nh} trung bình vùng ảnh {float(anh.mean()):.1f} (gốc 200)")


def bai_giai_ma() -> None:
    muc("GIẢI MÃ LƯỚI — trọng số chính thức xuất ra lưới CHƯA giải, không phải hộp")
    n = sum((detect.KHO_VAO // b) ** 2 for b in detect.BUOC)
    phep("số ô lưới khớp đầu ra model", n == 8400, f"{n} ô cho 3 bước {detect.BUOC}")
    # Đầu vào toàn 0: tâm = (0 + lưới) × bước, cạnh = exp(0) × bước = bước. Đây là phép kiểm
    # KHÔNG cần model — nó canh đúng cái công thức mà quên đi thì mọi hộp dúm ở góc trên-trái.
    tho = np.zeros((1, n, 85), np.float32)
    hop, diem, lop = detect._giai_ma(tho)
    trong_bien = bool(hop[:, 0].min() >= -32 and hop[:, 2].max() <= detect.KHO_VAO + 32)
    phep("lưới 0 → hộp trải KÍN khung 640², không dúm ở góc", trong_bien,
         f"x ∈ [{hop[:, 0].min():.0f}, {hop[:, 2].max():.0f}]")
    phep("chỉ số lớp luôn trong [0, 79]",
         int(lop.min()) >= 0 and int(lop.max()) < detect.SO_LOP,
         f"[{int(lop.min())}, {int(lop.max())}]")
    # ĐIỂM = điểm_vật × điểm_lớp. Đồ thị ONNX của YOLOX ĐÃ có `sigmoid` ở đầu obj/cls (head trả
    # `cat([reg, obj.sigmoid(), cls.sigmoid()])` kể cả khi `decode_in_inference=False`), nên hai
    # cột ấy tới đây đã là XÁC SUẤT — `_giai_ma` KHÔNG được sigmoid lần nữa. Dựng tay obj=0,5 và
    # cls[3]=0,5 để canh đúng phép nhân ấy, và canh luôn `argmax` chọn đúng lớp.
    tay = np.zeros((1, n, 85), np.float32)
    tay[0, :, 4] = 0.5
    tay[0, :, 5 + 3] = 0.5
    _, d2, l2 = detect._giai_ma(tay)
    phep("điểm = điểm_vật × điểm_lớp (0,5 × 0,5 ⇒ 0,25), KHÔNG sigmoid lần hai",
         abs(float(d2.max()) - 0.25) < 1e-6, f"max {float(d2.max()):.4f}")
    phep("argmax chọn đúng lớp đang cao điểm", int(l2.max()) == 3 and int(l2.min()) == 3,
         f"lớp {int(l2.max())} = {detect.LOP_EN[int(l2.max())]}")


def bai_nms() -> None:
    muc("NMS — kiểm THẲNG bằng hộp dựng tay, kèm ĐỐI CHỨNG ÂM")
    # Ba hộp: A và B chồng nhau ~64% (B phải bị loại), C rời hẳn (phải giữ).
    hop = np.array([[0, 0, 100, 100], [20, 20, 120, 120], [500, 500, 600, 600]], np.float32)
    diem = np.array([0.9, 0.8, 0.7], np.float32)
    iou_ab = _iou([0, 0, 100, 100], [20, 20, 100, 100])
    giu = detect.nms(hop, diem, 0.45)
    phep("hai hộp chồng 64% ⇒ giữ 1, hộp rời vẫn giữ", giu == [0, 2],
         f"giữ {giu}, IoU(A,B) = {iou_ab:.2f} > 0,45")
    # ĐỐI CHỨNG ÂM: ngưỡng 1.0 = không loại gì. Nếu bài trên vẫn «xanh» ở đây thì nó xanh vì một
    # lý do khác chứ không phải vì NMS chạy — đúng bẫy mà `test_tile.py` ca 2 đã dựng lệ để tránh.
    phep("đối chứng âm: iou=1,0 ⇒ KHÔNG loại hộp nào",
         detect.nms(hop, diem, 1.0) == [0, 1, 2], f"giữ {detect.nms(hop, diem, 1.0)}")
    phep("trả theo thứ tự điểm giảm dần", detect.nms(hop, np.array([0.1, 0.9, 0.5], np.float32),
                                                    1.0) == [1, 2, 0])
    phep("hộp rỗng ⇒ danh sách rỗng, không ném",
         detect.nms(np.zeros((0, 4), np.float32), np.zeros(0, np.float32), 0.45) == [])


def bai_thieu_trong_so() -> None:
    muc("THIẾU TRỌNG SỐ — một câu tiếng người CÓ CHỈ ĐƯỜNG, không phải traceback")
    import os
    cu_kho = os.environ.get(detect.ENV_KHO)
    cu_session, cu_hong = detect._SESSION, detect._HONG
    with tempfile.TemporaryDirectory() as trong:
        os.environ[detect.ENV_KHO] = trong
        detect._SESSION, detect._HONG = None, False
        phep("co_model() nói KHÔNG khi kho trống", not detect.co_model(), f"kho {trong}")
        phep("trang_thai() khai đúng file còn thiếu",
             detect.trang_thai()["thieu"] == [detect.TEN_FILE]
             and detect.trang_thai()["sanSang"] is False,
             f"thiếu {detect.trang_thai()['thieu']}")
        try:
            detect.do(np.zeros((64, 64, 3), np.uint8))
            phep("do() ném ThieuTrongSo", False, "KHÔNG ném gì cả")
        except detect.ThieuTrongSo as exc:
            cau = str(exc)
            phep("do() ném ThieuTrongSo, không phải lỗi lạ", True, f"{type(exc).__name__}")
            phep("câu lỗi nêu TÊN FILE còn thiếu", detect.TEN_FILE in cau)
            phep("câu lỗi nêu ĐƯỜNG KHO đang tra", trong in cau)
            phep("câu lỗi chỉ đúng chỗ tải", "Trung tâm cấu hình" in cau, f"«{cau[:78]}…»")
            phep("là RuntimeError ⇒ tầng route/job cũ bắt được, không cần nhánh except mới",
                 isinstance(exc, RuntimeError))
        except Exception as exc:                                     # noqa: BLE001
            phep("do() ném ThieuTrongSo", False, f"ném {type(exc).__name__}: {exc}")
    # Trả môi trường về nguyên trạng — bài sau còn cần kho thật.
    if cu_kho is None:
        os.environ.pop(detect.ENV_KHO, None)
    else:
        os.environ[detect.ENV_KHO] = cu_kho
    detect._SESSION, detect._HONG = cu_session, cu_hong


# ═════════════════════════════════════════════════════════════════════════════════════════════
# PHẦN CẦN TRỌNG SỐ
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_chan_dung() -> None:
    muc("ẢNH CHÂN DUNG THẬT — cả dây chuyền tiền xử lý ↔ trọng số ↔ giải mã")
    for anh in (ANH_LON, ANH_NHO, ANH_VAT):
        if not anh.is_file():
            phep(f"{anh.name}", False, "không có file trong corpus")
            continue
        bgr = cv2.imread(str(anh))
        h, w = bgr.shape[:2]
        t0 = time.perf_counter()
        ds = detect.do(bgr)
        ms = (time.perf_counter() - t0) * 1000.0
        _MOC.append(f"{anh.name} {w}×{h} ({w * h / 1e6:.1f} MP) → {ms:.0f} ms "
                    f"(suy diễn {detect.LAST_MS:.0f} ms) · {len(ds)} hộp")
        nguoi = [d for d in ds if d["lop"] == "person"]
        diem_max = max((d["diem"] for d in nguoi), default=0.0)
        phep(f"{anh.name}: dò được 'person'", bool(nguoi),
             f"{len(nguoi)} hộp người, điểm cao nhất {diem_max:.3f}, {ms:.0f} ms")
        phep(f"{anh.name}: điểm 'person' ≥ 0,70 (không phải một cú đoán may)",
             diem_max >= 0.70, f"{diem_max:.3f}")

        # ── Bài 2: HỘP NẰM TRONG BIÊN. Đây là phép bắt lỗi «quên giải mã lưới» / «quên chia tỉ
        #    lệ thu» — hai lỗi ấy KHÔNG ném gì, chỉ trả hộp sai chỗ.
        ngoai = [d for d in ds
                 if d["hop"][0] < -0.5 or d["hop"][1] < -0.5
                 or d["hop"][0] + d["hop"][2] > w + 0.5
                 or d["hop"][1] + d["hop"][3] > h + 0.5]
        phep(f"{anh.name}: mọi hộp nằm trong biên ảnh", not ngoai,
             f"{len(ds)} hộp, {len(ngoai)} lọt ra ngoài")
        # Hộp người trên ảnh chân dung phải CHOÁN khung, không phải một ô 20 px ở góc — đó chính
        # là hình dạng của lỗi «quên chia tỉ lệ thu», thứ mà phép «trong biên» ở trên cho qua.
        if nguoi:
            lon = max(d["dienTich"] for d in nguoi)
            phep(f"{anh.name}: hộp người choán ≥ 20% khung (bắt lỗi quên chia tỉ lệ thu)",
                 lon >= 0.20, f"{lon * 100:.1f}% khung")

        # ── Bài 7: thứ tự + hai đơn vị của cùng một hộp.
        dt = [d["dienTich"] for d in ds]
        phep(f"{anh.name}: sắp theo DIỆN TÍCH giảm dần",
             all(dt[i] >= dt[i + 1] - 1e-9 for i in range(len(dt) - 1)),
             f"{[round(x, 3) for x in dt[:4]]}")
        lech = max((abs(d["hopTyLe"][0] * w - d["hop"][0]) for d in ds), default=0.0)
        phep(f"{anh.name}: hopTyLe × khung == hop (một hộp, hai đơn vị)", lech < 0.6,
             f"lệch tối đa {lech:.3f} px")


def bai_nms_tren_ket_qua() -> None:
    muc("NMS TRÊN KẾT QUẢ THẬT — không hai hộp CÙNG LỚP chồng nhau quá ngưỡng")
    if not ANH_NHO.is_file():
        return
    bgr = cv2.imread(str(ANH_NHO))
    ds = detect.do(bgr, iou=detect.NGUONG_IOU)
    xau = 0.0
    for i in range(len(ds)):
        for j in range(i + 1, len(ds)):
            if ds[i]["lopId"] == ds[j]["lopId"]:
                xau = max(xau, _iou(ds[i]["hop"], ds[j]["hop"]))
    phep("mọi cặp cùng lớp có IoU ≤ ngưỡng", xau <= detect.NGUONG_IOU + 1e-6,
         f"cặp chồng nhất {xau:.3f} ≤ {detect.NGUONG_IOU}")
    # ĐỐI CHỨNG ÂM: tắt NMS. Phải ra NHIỀU hộp hơn — nếu bằng nhau thì bài trên xanh vì ảnh này
    # vốn không có hộp trùng, tức nó chưa chứng minh được NMS có chạy hay không.
    tat = detect.do(bgr, iou=1.0, toi_da=100)
    phep("đối chứng âm: tắt NMS (iou=1,0) ra NHIỀU hộp hơn ⇒ phép đo có khả năng bắt lỗi",
         len(tat) > len(ds), f"{len(tat)} hộp khi tắt · {len(ds)} hộp khi bật")


def bai_anh_tron() -> None:
    muc("ẢNH TRƠN — không sinh hộp ma (bắt lỗi quên nhân điểm_vật)")
    for ten, anh in (("trắng 255", np.full((1200, 900, 3), 255, np.uint8)),
                     ("xám 128", np.full((1200, 900, 3), 128, np.uint8)),
                     ("đen 0", np.zeros((1200, 900, 3), np.uint8)),
                     ("nhiễu đều", np.random.RandomState(7).randint(
                         0, 256, (800, 800, 3), dtype=np.uint8))):
        ds = detect.do(anh)
        phep(f"ảnh {ten} ⇒ 0 hộp", len(ds) == 0,
             f"{len(ds)} hộp" + (f" — {[d['lop'] for d in ds][:3]}" if ds else ""))


def bai_do_file() -> None:
    muc("do_file() — bản khai của POST /detect")
    if not ANH_NHO.is_file():
        return
    out = detect.do_file(str(ANH_NHO))
    bgr = cv2.imread(str(ANH_NHO))
    phep("khung khai đúng khổ file", out["khung"] == {"w": bgr.shape[1], "h": bgr.shape[0]},
         f"{out['khung']}")
    phep("có trường ms và ep để log đối chiếu",
         isinstance(out["ms"], float) and isinstance(out["ep"], str),
         f"{out['ms']} ms trên {out['ep'] or '(chưa nạp)'}")
    phep("ngưỡng cao ⇒ ít hộp hơn ngưỡng thấp (ngưỡng có tác dụng thật)",
         len(detect.do_file(str(ANH_NHO), nguong=0.9)["hop"])
         <= len(detect.do_file(str(ANH_NHO), nguong=0.2)["hop"]),
         f"nguong 0,9 → {len(detect.do_file(str(ANH_NHO), nguong=0.9)['hop'])} hộp · "
         f"0,2 → {len(detect.do_file(str(ANH_NHO), nguong=0.2)['hop'])} hộp")
    phep("toiDa kẹp đúng số hộp trả về",
         len(detect.do_file(str(ANH_NHO), nguong=0.05, toi_da=2)["hop"]) <= 2)
    try:
        detect.do_file("/khong/co/file/nao.jpg")
        phep("file không có ⇒ FileNotFoundError có câu chỉ đường", False, "không ném")
    except FileNotFoundError as exc:
        phep("file không có ⇒ FileNotFoundError có câu chỉ đường", True, f"«{exc}»")


def main() -> int:
    print(f"kho trọng số : {detect.kho()}")
    print(f"EP ưu tiên   : {detect._thu_tu_ep()[0]}")

    bai_bang_lop()
    bai_thu_anh()
    bai_giai_ma()
    bai_nms()
    bai_thieu_trong_so()

    if not detect.co_model():
        print(f"\nBỎ QUA phần cần trọng số — chưa tải {detect.TEN_FILE} (chờ ở {detect.kho()}). "
              "Năm bài thuần ở trên vẫn đã chạy.")
    else:
        bai_chan_dung()
        bai_nms_tren_ket_qua()
        bai_anh_tron()
        bai_do_file()

    if _MOC:
        muc("SỐ ĐO (máy này, hôm nay)")
        for d in _MOC:
            print(f"      {d}")
        print(f"      nạp session: {detect.LOAD_MS:.0f} ms trên {detect.ep_dang_dung()}")

    print(f"\n{'═' * 80}\nTỔNG: {_SO_DAT} ĐẠT · {_SO_HONG} HỎNG — {_SO_DAT + _SO_HONG} phép")
    return 1 if _SO_HONG else 0


if __name__ == "__main__":
    sys.exit(main())
