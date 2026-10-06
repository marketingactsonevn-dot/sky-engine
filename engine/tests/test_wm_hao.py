#!/usr/bin/env python3
"""
BỘ KIỂM HÀO — cửa sổ so của cache tái dùng trong `tools/wm_lama.py` (mũi TỐC-ĐỘ 29/08).

=================================================================================================
BỆNH VÀ THUỐC
=================================================================================================
Removing a watermark from Boss's 6 s clip took 30–48 s, while erasio takes 2–4 s. A time
breakdown showed 98.8 % of the time in ONE place:

    nap_model 1.32 s · doc_khung 0.20 s · so_o 0.04 s · MODEL 45.64 s (43 calls × 1 061 ms)
    · hau_xu_ly 0.02 s · ghi_khung 0.23 s   →  total 46.17 s for 144 frames

The cost of ONE model call is FIXED (~1 s; the ONNX input is pinned at 512×512, and batch 4 is even
WORSE — 1 171 ms/image vs 1 021). So seconds = number of calls × a constant, and the only thing
worth doing is to AVOID NEEDLESS CALLS.

The old code decided "call or re-paste" by comparing the WHOLE 256×256 context tile. A hand moving
in the far corner of the tile pushed the tile difference over the threshold even though no pixel
moved around the watermark — and each time 1 s was burnt on a patch identical to the previous one.
Fix: compare only the MOAT — the rectangle of the region dilated by 12 px. On 4 real mascara clips:
43→5, 56→36, 6→1, 45→9 calls, with control images indistinguishable by eye.

=================================================================================================
GATE THEO SỐ LƯỢT GỌI MODEL, KHÔNG THEO SỐ GIÂY
=================================================================================================
Số giây là số đo máy: máy Đại ca đang chạy ComfyUI + hai app AI thì cùng một lượt chạy dài gấp
đôi (đo được 1 061 ms/lượt lúc rảnh, 1 932 ms/lượt lúc tải 15). Gate theo giây là gate đỏ ngẫu
nhiên. SỐ LƯỢT GỌI thì tất định: cùng khung vào, cùng ngưỡng, cùng con số — nên đó là thứ
được ghim ở đây.

Phép thử KHÔNG cần ffmpeg và KHÔNG cần model: nó gọi thẳng `xu_ly_khung` — ĐÚNG vòng lặp mà
`main` chạy — với một hàm vá giả biết đếm.

CHẠY:  engine/.venv/bin/python engine/tests/test_wm_hao.py
Không phụ thuộc pytest (lệ nhà — venv engine không cài).
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

_GOC = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_GOC))
sys.path.insert(0, str(_GOC / "tools"))

import wm_lama  # noqa: E402

FAILED: list[str] = []
DEM = 0


def check(name: str, ok: bool, detail: str = "") -> None:
    global DEM
    DEM += 1
    print(f"  [{'xanh' if ok else 'ĐỎ '}] {name}{('  — ' + detail) if detail else ''}")
    if not ok:
        FAILED.append(name)


# =================================================================================================
# Sân dựng: khung 720×1280, vùng watermark ở góc dưới phải — ĐÚNG hình dạng clip của Đại ca.
# =================================================================================================
W, H = 720, 1280
VUNG = (575, 1130, 54, 62)


def va_gia(dem: list):
    """Hàm vá GIẢ: trả ô đã 'vá' (tô vùng mask bằng màu trung tính) và đếm số lượt được gọi.

    Trả đúng khuôn `inpaint_lama.inpaint` — mảng float 0..1 cùng khổ ô — nên vòng lặp thật
    chạy trọn vẹn, không có nhánh nào bị bỏ qua vì phép thử.
    """
    def f(anh01, mask):
        dem.append(1)
        ra = anh01.copy()
        ra[mask > 0.5] = 0.5
        return ra
    return f


def khung_nen(gia_tri: int = 120) -> np.ndarray:
    """Khung nền phẳng + một 'watermark' sáng đứng yên ở đúng VUNG."""
    f = np.full((H, W, 3), gia_tri, np.uint8)
    x, y, w, h = VUNG
    f[y:y + h, x:x + w] = 230
    return f


def chay(dung_khung, ep_ca_o: bool = False) -> tuple[int, list]:
    """Chạy `xu_ly_khung` (vòng lặp THẬT của wm_lama) trên dãy khung do `dung_khung()` dựng.

    Nhận HÀM DỰNG chứ không nhận dãy khung: `xu_ly_khung` sửa khung TẠI CHỖ, nên hai lượt chạy
    dùng chung một dãy là lượt sau đọc khung đã bị lượt trước vá — đúng loại lẫn lộn làm phép
    đối chứng nói dối. Mỗi lượt một dãy mới.

    `ep_ca_o=True` ép cửa sổ so về CẢ Ô — tức đường CŨ, dùng làm đối chứng.
    """
    dem: list = []
    hs = wm_lama.ho_so_vung(*VUNG, W, H, np, cv2)
    if ep_ca_o:
        _, _, ow, oh = hs["o"]
        hs["hao"] = (0, oh, 0, ow)
    ra = []
    for f in dung_khung():
        wm_lama.xu_ly_khung(f, [hs], va_gia(dem), np)
        ra.append(f)
    return len(dem), ra


# =================================================================================================
def test_hinh_hoc_hao() -> None:
    """a · Hào phải BAO TRỌN lát dán, và phải là vòng khép kín quanh vùng."""
    print("\na · hình học của hào")
    hs = wm_lama.ho_so_vung(*VUNG, W, H, np, cv2)
    ly0, ly1, lx0, lx1 = hs["lat"]
    hy0, hy1, hx0, hx1 = hs["hao"]
    x, y, w, h = VUNG
    ox, oy, ow, oh = hs["o"]

    check("hào bao TRỌN lát dán (không pixel nào bị dán mà ngoài tầm canh)",
          hy0 <= ly0 and hy1 >= ly1 and hx0 <= lx0 and hx1 >= lx1,
          f"hào=({hy0},{hy1},{hx0},{hx1}) lát=({ly0},{ly1},{lx0},{lx1})")
    check("hào chứa TRỌN vùng watermark (bắt được nền đổi ngay dưới lớp phủ)",
          hy0 <= y - oy and hy1 >= y - oy + h and hx0 <= x - ox and hx1 >= x - ox + w)
    check("hào NHỎ HƠN HẲN cả ô — nếu bằng ô thì cả mũi tốc-độ vô nghĩa",
          (hy1 - hy0) * (hx1 - hx0) * 4 < oh * ow,
          f"hào {(hy1-hy0)}×{(hx1-hx0)} px trên ô {oh}×{ow} px")

    # Hào kẹp đúng khi vùng chạm mép ô: không âm, không tràn.
    hy0b, hy1b, hx0b, hx1b = wm_lama.hao_cua_vung(100, 100, 0, 95, 10, 5)
    check("hào kẹp vào ô khi vùng chạm mép", (hy0b, hy1b, hx0b, hx1b) == (0, 22, 83, 100),
          f"được ({hy0b},{hy1b},{hx0b},{hx1b})")


def test_chuyen_dong_o_xa_khong_goi_model() -> None:
    """b · CHUYỆN CHÍNH: động ở xa trong ô KHÔNG được đẻ ra lượt gọi model.

    Dựng 40 khung: một khối sáng 60×60 chạy ngang phần TRÊN của ô ngữ cảnh, cách hào ≥ 20 px.
    Đường cũ (so cả ô) đếm gần 40 lượt; đường hào phải đếm ĐÚNG 1.
    """
    print("\nb · chuyển động ở xa trong ô — phải KHÔNG gọi model thêm lượt nào")
    hs = wm_lama.ho_so_vung(*VUNG, W, H, np, cv2)
    ox, oy, ow, oh = hs["o"]
    # Hình học của sân KHÔNG được suy từ `hs["hao"]`: phép đối chứng ép hào về cả ô, mà sân
    # neo theo hào thì sân tự dịch theo và đối chứng đo nhầm thứ khác. Neo theo VÙNG — thứ
    # không đổi giữa hai đường — rồi tự trừ bề rộng hào.
    ky1 = VUNG[1] - wm_lama.HAO_NO - 20       # khối kết thúc cách mép hào 20 px về phía trên

    def dung():
        for i in range(40):
            f = khung_nen()
            kx = ox + 4 + i * 3
            f[ky1 - 60:ky1, kx:kx + 60] = 20      # khối tối, tương phản mạnh
            yield f

    goi, _ = chay(dung)
    check("40 khung, động ở xa → đúng 1 lượt gọi model", goi == 1, f"đếm được {goi}")

    # ĐỐI CHỨNG ĐỎ: dãy khung Y HỆT (dựng mới), nhưng cửa sổ so là CẢ Ô — tức đường CŨ. Số lượt
    # phải bùng lên. Đây là phép chứng minh «gate biết đỏ»: nó đo chính cái đường vừa bỏ.
    goi_cu, _ = chay(dung, ep_ca_o=True)
    check("đối chứng đỏ: cùng dãy khung ấy, so CẢ Ô thì gọi ≥ 10 lượt",
          goi_cu >= 10, f"cả ô đếm {goi_cu} lượt · hào đếm {goi} lượt")


def test_dong_bang_qua_hao_van_goi_lai() -> None:
    """c · ĐỐI CHỨNG NGƯỢC: động BĂNG QUA hào thì phải gọi lại — hào không được điếc.

    Không có mục này thì «đường nhanh nhất» là không bao giờ gọi model, và gate vẫn xanh.
    """
    print("\nc · chuyển động băng qua hào — PHẢI gọi lại model")
    hs = wm_lama.ho_so_vung(*VUNG, W, H, np, cv2)

    def dung():
        for i in range(20):
            f = khung_nen()
            # Khối tối đi xuyên qua hào theo chiều ngang, ở đúng dải cao của vùng (neo theo
            # VÙNG, không theo hào — xem lý lẽ ở mục b).
            kx = VUNG[0] - 40 + i * 6
            f[VUNG[1]:VUNG[1] + 40, kx:kx + 40] = 20
            yield f

    goi, _ = chay(dung)
    check("20 khung, động băng qua hào → gọi lại nhiều lượt", goi >= 8, f"đếm được {goi}")


def test_khung_dung_yen_chi_goi_mot_lan() -> None:
    """d · Clip đứng yên tuyệt đối → ĐÚNG 1 lượt, và mọi khung đều được vá thật."""
    print("\nd · clip đứng yên")
    goi, ra = chay(lambda: (khung_nen() for _ in range(30)))
    check("30 khung y hệt nhau → đúng 1 lượt gọi model", goi == 1, f"đếm được {goi}")

    # Mọi khung phải MANG miếng vá (dán lại không được lặng lẽ bỏ sót khung nào).
    x, y, w, h = VUNG
    con_watermark = [i for i, f in enumerate(ra) if int(f[y:y + h, x:x + w].max()) > 200]
    check("cả 30 khung đều mất watermark (dán lại không bỏ sót khung nào)",
          not con_watermark, f"còn ở khung {con_watermark[:5]}")


def test_nhieu_vung_doc_lap() -> None:
    """e · Hai vùng thì hai hào riêng: động cạnh vùng A không được đẻ lượt gọi cho vùng B."""
    print("\ne · hai vùng, hai hào riêng")
    v_a = (60, 60, 50, 50)
    v_b = (575, 1130, 54, 62)
    dem: list = []
    ho_so = [wm_lama.ho_so_vung(*v_a, W, H, np, cv2), wm_lama.ho_so_vung(*v_b, W, H, np, cv2)]
    for i in range(20):
        f = np.full((H, W, 3), 120, np.uint8)
        for (x, y, w, h) in (v_a, v_b):
            f[y:y + h, x:x + w] = 230
        # Chỉ khuấy động sát vùng A.
        f[v_a[1] + v_a[3] + 4:v_a[1] + v_a[3] + 30, 40 + i * 4:70 + i * 4] = 10
        wm_lama.xu_ly_khung(f, ho_so, va_gia(dem), np)
    # Vùng B đứng yên hoàn toàn → đúng 1 lượt của riêng nó; vùng A động → nhiều lượt.
    check("vùng B đứng yên vẫn chỉ tốn 1 lượt dù vùng A động liên tục",
          len(dem) < 20 + 1 and len(dem) > 2,
          f"tổng hai vùng {len(dem)} lượt (B góp 1, A góp phần còn lại)")


def test_model_gay_giua_chung() -> None:
    """f · Model trả None giữa clip → ném LamaGay để `main` bỏ TRỌN lượt (hợp đồng rơi-về)."""
    print("\nf · model gãy giữa chừng")
    ho_so = [wm_lama.ho_so_vung(*VUNG, W, H, np, cv2)]
    try:
        wm_lama.xu_ly_khung(khung_nen(), ho_so, lambda a, m: None, np)
        check("vá trả None → ném LamaGay", False, "không ném gì")
    except wm_lama.LamaGay:
        check("vá trả None → ném LamaGay", True)


def test_ngoai_mask_khong_bao_gio_bi_khung_cu_de_len() -> None:
    """g · BẤT BIẾN CHỐNG BÓNG MA: ở khung DÁN LẠI, mọi pixel ngoài mask phải TRÙNG BIT với đầu vào.

    Bệnh thật, nhìn thấy được (zoom_artifact.png): lát dán rộng hơn mask 8 px, và bản trước cất
    NGUYÊN cái lát rồi dán đè — nên 8 px vành ấy mang theo pixel gốc của KHUNG GỌI. Mép ngón tay
    đi ngang sát watermark bị đóng băng thành một vệt dọc đứng yên. Đường hào giữ miếng vá lâu
    hơn nên vệt sống lâu hơn — mũi tốc-độ LÀM LỘ bệnh, và phải chữa tận gốc chứ không lùi lại.

    Sân: khung 2 chỉ khác khung 1 một chấm 3×3 nằm NGOÀI mask nhưng TRONG lát (cách mép vùng
    6 px). Chấm bé tới mức lệch trung bình trong hào < ngưỡng, nên khung 2 chắc chắn đi đường
    dán lại — đúng cái ca mà bóng ma xuất hiện. Chấm ấy phải còn nguyên.
    """
    print("\ng · ngoài mask không bao giờ bị khung cũ đè lên")
    x, y, w, h = VUNG
    cx, cy = x - 6, y + h // 2          # ngoài mask 6 px, vẫn trong lát (lề 8 px)

    def dung():
        yield khung_nen()
        f = khung_nen()
        f[cy - 1:cy + 2, cx - 1:cx + 2] = 10     # chấm tối 3×3
        yield f

    goi, ra = chay(dung)
    check("chấm nhỏ ngoài mask KHÔNG đủ để gọi lại model (đúng ca dán lại)", goi == 1,
          f"đếm được {goi}")
    check("chấm ngoài mask còn nguyên sau khi dán lại (không bị bóng ma đè)",
          int(ra[1][cy, cx].max()) <= 12, f"còn {ra[1][cy, cx].tolist()}")

    # Bất biến mạnh hơn: TOÀN BỘ phần ngoài mask của khung dán lại phải trùng bit với đầu vào.
    vao = khung_nen()
    vao[cy - 1:cy + 2, cx - 1:cx + 2] = 10
    ngoai = np.ones((H, W), bool)
    ngoai[y:y + h, x:x + w] = False
    check("mọi pixel ngoài mask trùng BIT với đầu vào",
          bool(np.array_equal(ra[1][ngoai], vao[ngoai])),
          f"{int((ra[1][ngoai] != vao[ngoai]).sum())} pixel bị đổi")


def test_khung_goi_van_ra_dung_lat_cua_inpaint() -> None:
    """h · Phép dán mới không được đổi kết quả ở khung CÓ gọi model.

    `dán = sống·(1−w) + fill` với `fill = lát − gốc·(1−w)`; ở khung gọi thì `sống == gốc` nên
    phải ra lại ĐÚNG `lát` mà `inpaint` composite. Không có mục này thì một dấu trừ đặt sai vẫn
    xanh (mọi khung sau đều nhất quán với nhau, chỉ sai so với model).
    """
    print("\nh · khung có gọi model vẫn ra đúng lát của inpaint")
    hs = wm_lama.ho_so_vung(*VUNG, W, H, np, cv2)
    ly0, ly1, lx0, lx1 = hs["lat"]
    ox, oy, ow, oh = hs["o"]
    f = khung_nen()
    goc_lat = f[oy + ly0:oy + ly1, ox + lx0:ox + lx1].copy()
    mong_doi = va_gia([])(f[oy:oy + oh, ox:ox + ow].astype(np.float32) / 255.0, hs["mask"])
    mong_doi = np.clip(mong_doi[ly0:ly1, lx0:lx1] * 255.0 + 0.5, 0, 255).astype(np.uint8)
    wm_lama.xu_ly_khung(f, [hs], va_gia([]), np)
    duoc = f[oy + ly0:oy + ly1, ox + lx0:ox + lx1]
    lech = int(np.abs(duoc.astype(np.int16) - mong_doi.astype(np.int16)).max())
    check("lát ra khớp lát của inpaint (lệch ≤ 1/255 do làm tròn)", lech <= 1,
          f"lệch tối đa {lech}/255")
    check("đối chứng: lát ra KHÁC lát gốc (không phải no-op im lặng)",
          not np.array_equal(duoc, goc_lat))


def main() -> int:
    print("=" * 95)
    print("BỘ KIỂM HÀO — cửa sổ so của cache tái dùng (wm_lama.xu_ly_khung)")
    print("=" * 95)
    for fn in (test_hinh_hoc_hao, test_chuyen_dong_o_xa_khong_goi_model,
               test_dong_bang_qua_hao_van_goi_lai, test_khung_dung_yen_chi_goi_mot_lan,
               test_nhieu_vung_doc_lap, test_model_gay_giua_chung,
               test_ngoai_mask_khong_bao_gio_bi_khung_cu_de_len,
               test_khung_goi_van_ra_dung_lat_cua_inpaint):
        fn()
    print("\n" + "=" * 95)
    if FAILED:
        print(f"ĐỎ {len(FAILED)}/{DEM} phép: " + " · ".join(FAILED))
        return 1
    # Tự khai số phép để `check-tatca.mjs` không đếm hụt gate này thành «1 phép».
    print(f"XANH toàn bộ — {DEM} phép thử")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
