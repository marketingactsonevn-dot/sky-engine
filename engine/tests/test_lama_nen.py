#!/usr/bin/env python3
"""
BỘ KIỂM LaMa VẬT THỂ NỀN — đường vá Ô cho mask người-vẽ khổ lớn (ĐỢT 6 · V4, chọn 24/08/2026).

=================================================================================================
BỆNH VÀ THUỐC — vì sao bộ kiểm này tồn tại
=================================================================================================
Trước V4, mọi nét `ai` đi `inpaint_lama.inpaint_region`: MỘT hộp vuông quanh cả mask, nén về
512 px. Đo 26/08 trên khung tổng hợp 8192×5464 (44,8 MP): nét dây điện ~60% bề ngang cho hộp bị
kẹp 1401 px → nén 2,7×; và vì hộp VUÔNG kẹp theo cạnh ngắn, ~70% sợi dây KHÔNG ĐƯỢC VÁ mà không
một lỗi nào ném ra. V4 thay bằng đường Ô (`inpaint_lama.inpaint_lon_vao`): lõi 512 px phủ kín
mask, cửa sổ có lề ngữ cảnh 128 px (nén 1,5×), hoà biên cosine trên phần chồng, Ô sau thấy Ô
trước đã vá. Kèm nối `khop_hat` của V3: sau LaMa rắc lại phần hạt còn thiếu (`heal_khop_hat`).

SÁU CÂU HỎI (theo lệnh V4):
  a · NGOÀI mask trùng bit tuyệt đối (bất biến A1 cho phần ảnh không ai chạm);
  b · TRONG mask đổi thật (vật thể biến mất, không phải no-op im lặng);
  c · Mối nối Ô không lộ — bậc thang qua biên Ô đo bằng số, không quá K lần nhiễu nền,
      và PHÉP ĐO PHẢI BIẾT ĐỎ (mối nối nhân tạo phải bị bắt);
  d · RAM đỉnh của đường Ô (tracemalloc) dưới trần khai `TRAN_RAM_MB`;
  e · `khop_hat` bật thì phổ hạt vùng vá TIẾN GẦN vành lân cận (đo như `test_grain_match`),
      và không rắc chồng;
  f · Đối chứng âm: nét NHỎ vẫn đi nguyên đường một-lượt cũ TỪNG BIT; `khop_hat` tắt thì
      lớp hạt không xuất hiện; mask giả-lập-trơ phải TRƯỢT ngưỡng khớp trước khi chữa.

Kèm SỐ ĐO cho báo cáo cuối đợt (§6 KE-HOACH-DOT-6: «LaMa nền thời gian + RAM đỉnh»): một mask
~10% khung 44,8 MP — thời gian thật in ra ở cuối.

CHẠY:  engine/.venv/bin/python engine/tests/test_lama_nen.py
Không phụ thuộc pytest — venv engine không cài (lệ nhà, xem `test_liquify_healing`). Máy không
có model LaMa: các mục cần model được BÁO BỎ QUA rõ ràng (không phải xanh câm), phần hình học
thuần vẫn chạy đủ.
"""
from __future__ import annotations

import sys
import time
import tracemalloc
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from retouch import core, healing, inpaint_lama  # noqa: E402

# ── Ngưỡng CÓ TÊN — mỗi con số một lý do, đổi thì đo lại ─────────────────────────────────────
#: Trần RAM đỉnh (tracemalloc) của MỘT lượt vá Ô + khớp hạt, KHÔNG kể bản sao khung mà
#: `healing.apply` vốn dựng cho mọi nét từ trước V4. Vì sao con số này: cửa sổ lớn nhất
#: 1536×1536 f32 3 kênh = 28 MB, một lượt giữ ~6 buffer cỡ đó (sub · msub · patched · trọng số
#: · trộn · trung gian resize) ≈ 170 MB; khớp hạt thêm dải ≤ 4 MP (32 MB) + phép đo Immerkær
#: trên hộp mask (2 buffer xám f32). Đo thật 26/08 ghi ở cuối lượt chạy; trần đặt có lề.
TRAN_RAM_MB = 384.0
#: Bậc thang TẠI biên Ô không được quá K lần nền LÂN CẬN của chính biên đó — vượt là một đường
#: nối nhìn thấy được. So với lân cận (±64 px quanh biên) chứ KHÔNG so max/trung-vị toàn vùng:
#: lượt đo 26/08 cho thấy nội dung LaMa sinh ra KHÔNG dừng đều — Ô cuối của một nét dây có kết
#: cấu chung cao hơn (các cột chênh nhất rải khắp 166 px cuối nét, cột đỉnh cách biên Ô những
#: 128 px, cách mép mask 14 px) — thước toàn-cục đọc chuyện đó thành «mối nối» là đo nhầm bệnh.
#: Số đo 26/08 (khung 2400, 5 Ô): biên thật 1,07–1,27× · mối nối nhân tạo +4/255 đặt đúng biên
#: 4,06× — ngưỡng 3,0 nằm giữa với lề rộng cả hai phía, và phép đo biết đỏ.
SEAM_HE_SO = 3.0
#: Cùng ngưỡng khớp hạt với `test_grain_match` (V3) — một cặp số, một nguồn sự thật.
NGUONG_KHOP_DUOI = 0.75
NGUONG_KHOP_TREN = 1.35

FAILED: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  [{'xanh' if ok else 'ĐỎ '}] {name}{('  — ' + detail) if detail else ''}")
    if not ok:
        FAILED.append(name)


def anh_tong_hop(h: int, w: int, seed: int = 7) -> np.ndarray:
    """Nền gradient + nhiễu hạt 0,012 (cùng mức `test_grain_match`) — phông trơn có kết cấu,
    đúng loại nền mà LaMa vá tốt và mọi mối nối/mất hạt sẽ LỘ RÕ NHẤT."""
    rng = np.random.default_rng(seed)
    base = (0.35 + 0.2 * np.linspace(0, 1, w, dtype=np.float32)[None, :]
            + 0.1 * np.linspace(0, 1, h, dtype=np.float32)[:, None])
    img = np.stack([base, base * 0.97, base * 0.93], axis=-1)
    img += rng.normal(0, 0.012, (h, w, 1)).astype(np.float32)
    return np.clip(img, 0, 1).astype(np.float32)


def mask_day_dien(shape, points, radius=0.006):
    """Mask nét `ai` dạng dây điện + mask cỡ KHUNG để đo ngoài/trong."""
    stroke = healing.HealStroke(mode="ai", radius=radius, points=points)
    soft, box, rp = healing._stroke_mask(shape, stroke)
    full = np.zeros(shape, np.float32)
    full[box[0], box[1]] = soft
    return stroke, soft, box, full


def _bac_thang_cot(anh: np.ndarray, hard: np.ndarray, toi_thieu: int = 64
                   ) -> tuple[float, float] | None:
    """(max, trung vị) của mức chênh pixel-kề THEO CỘT bên trong vùng vá — cột nào chênh vọt
    hơn hẳn trung vị là một đường dọc nhìn thấy được (đúng dạng mối nối Ô). Chỉ đếm cột có đủ
    `toi_thieu` hàng mask để trung bình không nhiễu.

    KHÔNG cột nào đủ hàng ⇒ trả `None` — NGƯỜI GỌI PHẢI ĐỎ, không được coi là «không có mối
    nối». Bản đầu trả sentinel (0.0, 1.0) và mục (c) xanh RỖNG trên mask dây mảnh — chính đối
    chứng âm (+4/255 không bị bắt) đã lộ nó ra ở lượt chạy 26/08. `toi_thieu` mặc định 64 hợp
    với mảng đặc (chữ nhật 45 MP: hàng nghìn hàng/cột); nét dây bề rộng ~2r thì người gọi tự
    truyền ngưỡng theo bề rộng nét."""
    g = cv2.cvtColor(anh, cv2.COLOR_BGR2GRAY)
    dx = np.abs(np.diff(g, axis=1))
    m2 = hard[:, 1:] & hard[:, :-1]
    cot: list[float] = []
    for x in range(dx.shape[1]):
        rows = m2[:, x]
        if int(rows.sum()) >= toi_thieu:
            cot.append(float(dx[rows, x].mean()))
    if not cot:
        return None
    v = np.asarray(cot)
    return float(v.max()), float(np.median(v))


def _bien_o_cot(soft: np.ndarray, box) -> list[int]:
    """Toạ độ CỘT (khung đầy) của các biên Ô dọc mà `inpaint_lon_vao` sẽ đặt cho mask này —
    chép đúng phép dựng lưới của nó (hộp bao nở 4 px, lõi `TILE_LOI` xếp khít từ mép trái)."""
    hard = soft > 0.5
    _, xs_ = np.where(hard)
    bx0 = max(0, int(xs_.min()) - 4)
    bx1 = min(soft.shape[1], int(xs_.max()) + 5)
    return [box[1].start + b for b in range(bx0 + inpaint_lama.TILE_LOI, bx1,
                                            inpaint_lama.TILE_LOI)]


def _ti_so_bien(anh: np.ndarray, hard: np.ndarray, cot_bien: int,
                toi_thieu: int = 16) -> float | None:
    """Tỉ số mối nối TẠI một biên Ô: max chênh-cột trong dải ±2 px quanh biên, chia cho trung
    vị nền LÂN CẬN (±64 px quanh biên, bỏ ±8 px sát biên). Một đường nối thật là MỘT cột vọt
    hẳn lên khỏi hàng xóm của nó — thước này nhìn đúng hình dạng đó và miễn nhiễm với chuyện
    nội dung sinh của hai Ô có mức kết cấu chung khác nhau. `None` = không đủ cột mask để đo."""
    g = cv2.cvtColor(anh, cv2.COLOR_BGR2GRAY)
    dx = np.abs(np.diff(g, axis=1))
    m2 = hard[:, 1:] & hard[:, :-1]

    def cot_mean(x: int) -> float | None:
        if not (0 <= x < dx.shape[1]):
            return None
        rows = m2[:, x]
        if int(rows.sum()) < toi_thieu:
            return None
        return float(dx[rows, x].mean())

    tai = [v for x in range(cot_bien - 2, cot_bien + 3) if (v := cot_mean(x)) is not None]
    nen = [v for x in range(cot_bien - 64, cot_bien + 65)
           if abs(x - cot_bien) > 8 and (v := cot_mean(x)) is not None]
    if not tai or len(nen) < 16:
        return None
    return max(tai) / max(float(np.median(nen)), 1e-9)


def test_hinh_hoc_dispatch() -> None:
    print("\nDISPATCH · vết nhỏ đi đường cũ, mask lớn/dài đi đường Ô — thuần hình học, không cần model")
    H, W = 1600, 2400
    _, s_nho, _, _ = mask_day_dien((H, W), [0.40, 0.40, 0.43, 0.42])
    check("vết nhỏ: một-lượt (đường cũ nguyên văn)", healing._hop_mot_luot(s_nho))
    _, s_day, _, _ = mask_day_dien((H, W), [0.05, 0.30, 0.50, 0.42, 0.95, 0.50])
    check("dây dài ~90% ngang: đi đường Ô", not healing._hop_mot_luot(s_day))
    # `nen` là công cụ mới của V4 — khai đủ, đa giác 2 đỉnh vô nghĩa phải bị từ chối.
    check("mode 'nen' nằm trong MODES", "nen" in healing.MODES)
    check("nen 3 đỉnh usable", healing.usable(
        healing.HealStroke(mode="nen", radius=0.01, points=[0.1, 0.1, 0.5, 0.1, 0.5, 0.5])))
    check("nen 2 đỉnh KHÔNG usable (đa giác rỗng — bấm mà không thấy gì là lỗi đã trả giá)",
          not healing.usable(healing.HealStroke(mode="nen", radius=0.01,
                                                points=[0.1, 0.1, 0.5, 0.5])))


def test_ngoai_trong_va_seam() -> None:
    print("\nA+B+C · ngoài mask trùng bit · trong mask đổi thật · mối nối Ô không lộ (khung 2400 px)")
    if not inpaint_lama.available():
        check("BỎ QUA — không có model trên đĩa", True, str(inpaint_lama.MODEL))
        return
    H, W = 1600, 2400
    img = anh_tong_hop(H, W)
    day, soft, box, full = mask_day_dien((H, W), [0.05, 0.30, 0.50, 0.42, 0.95, 0.50])
    p = healing.HealParams(strokes=[day])
    healing._AI_MEMO.clear()
    so_o: list = []
    out = healing.apply(img, p, khop_hat=False, tien_do=lambda i, n: so_o.append((i, n)))
    check("đường Ô thật sự chạy (> 1 Ô)", bool(so_o) and so_o[-1][1] > 1,
          f"số ô = {so_o[-1][1] if so_o else 0}")
    d_ngoai = float(np.abs(out - img)[full == 0].max()) * 255
    check("a · NGOÀI mask trùng bit tuyệt đối", d_ngoai == 0.0, f"max|Δ| = {d_ngoai}/255")
    d_trong = float(np.abs(out - img)[full > 0.5].mean()) * 255
    check("b · TRONG mask đổi thật (> 0,5/255 trung bình)", d_trong > 0.5,
          f"mean|Δ| trong mask = {d_trong:.2f}/255")

    # Mối nối đo TẠI TỪNG BIÊN Ô so với nền lân cận của chính biên đó (xem `SEAM_HE_SO` vì sao
    # không dùng max/trung-vị toàn vùng — thước toàn cục từng đo nhầm «Ô cuối nhiều kết cấu
    # hơn» thành «mối nối»). Nét dây rộng ~2r ≈ 29 px ⇒ ngưỡng hàng 16, không phải 64.
    hard = full > 0.5
    cac_bien = _bien_o_cot(soft, box)
    ti_so = [(b, r) for b in cac_bien if (r := _ti_so_bien(out, hard, b)) is not None]
    check("c · phép đo mối nối KHÔNG mù (đo được ≥ 1 biên Ô)", len(ti_so) >= 1,
          f"{len(ti_so)}/{len(cac_bien)} biên đo được")
    for b, r in ti_so:
        check(f"c · biên Ô cột {b}: tỉ số ≤ {SEAM_HE_SO}", r <= SEAM_HE_SO, f"{r:.2f}×")

    # ĐỐI CHỨNG ÂM của phép đo mối nối: chèn một bậc +4/255 đặt ĐÚNG một biên Ô — phép đo
    # không thấy nó thì phép đo mù, mọi «xanh» phía trên vô nghĩa. (Phiên bản đầu của mục này
    # đã bắt được phép đo toàn-cục bị mù trên mask dây ở lượt chạy 26/08 — giữ nó lại đúng vì
    # nó là thứ duy nhất phân biệt được «đo thật» với «xanh rỗng».)
    if ti_so:
        b0 = ti_so[len(ti_so) // 2][0]
        gia = out.copy()
        gia[:, b0:] = np.clip(gia[:, b0:] + 4.0 / 255.0, 0, 1)
        r_gia = _ti_so_bien(gia, hard, b0)
        check("c · đối chứng âm: mối nối nhân tạo +4/255 tại biên BỊ BẮT",
              r_gia is not None and r_gia > SEAM_HE_SO,
              f"tỉ số {r_gia:.2f}" if r_gia is not None else "phép đo mù")


def test_net_nho_trung_bit_duong_cu() -> None:
    print("\nF · vết nhỏ `ai` sau V4 vẫn đi NGUYÊN đường một-lượt cũ — trùng bit với "
          "`inpaint_region` gọi thẳng")
    if not inpaint_lama.available():
        check("BỎ QUA — không có model trên đĩa", True)
        return
    H, W = 1600, 2400
    img = anh_tong_hop(H, W)
    nho = healing.HealStroke(mode="ai", radius=0.006, points=[0.40, 0.40, 0.43, 0.42])
    soft, box, rp = healing._stroke_mask((H, W), nho)
    # Kỳ vọng dựng TAY đúng đường trước-V4: cắt sub → inpaint_region → dán lại.
    mong = img.copy()
    sub = np.ascontiguousarray(mong[box[0], box[1]])
    mong[box[0], box[1]] = inpaint_lama.inpaint_region(sub, soft)
    healing._AI_MEMO.clear()
    out = healing.apply(img, healing.HealParams(strokes=[nho]), khop_hat=False)
    check("trùng bit với đường cũ (khop_hat tắt)", np.array_equal(out, mong))
    # khop_hat TẮT là mặc định của chữ ký hàm — mọi call-site cũ không truyền gì vẫn nguyên.
    out2 = healing.apply(img, healing.HealParams(strokes=[nho]))
    check("gọi không tham số mới = khop_hat tắt (chữ ký cũ sống)", np.array_equal(out2, mong))


def test_khop_hat() -> None:
    print("\nE+F · khớp hạt: vùng vá LaMa hết trơ, không rắc chồng, tắt thì không có hạt")
    if not inpaint_lama.available():
        check("BỎ QUA — không có model trên đĩa", True)
        return
    H, W = 1600, 2400
    img = anh_tong_hop(H, W)
    day, soft, box, full = mask_day_dien((H, W), [0.05, 0.30, 0.50, 0.42, 0.95, 0.50],
                                         radius=0.012)
    hard = full > 0.5
    p = healing.HealParams(strokes=[day])

    healing._AI_MEMO.clear()
    tat = healing.apply(img, p, khop_hat=False)
    healing._AI_MEMO.clear()
    bat = healing.apply(img, p, khop_hat=True)

    vanh = core.measure_noise(tat, (~hard).astype(np.float32))
    n_tat = core.measure_noise(tat, hard.astype(np.float32))
    n_bat = core.measure_noise(bat, hard.astype(np.float32))
    chi_tiet = f"vành {vanh:.5f} · tắt {n_tat / vanh:.2f}×vành · bật {n_bat / vanh:.2f}×vành"
    check("bật không bao giờ ÍT hạt hơn tắt", n_bat >= n_tat - 1e-9, chi_tiet)
    check(f"bật đạt ≥ {NGUONG_KHOP_DUOI}×vành", n_bat >= NGUONG_KHOP_DUOI * vanh, chi_tiet)
    if n_tat <= NGUONG_KHOP_TREN * vanh:
        check(f"bật không rắc chồng (≤ {NGUONG_KHOP_TREN}×vành)",
              n_bat <= NGUONG_KHOP_TREN * vanh, chi_tiet)
    else:
        # LaMa tự sinh ra vùng đã THỪA hạt: phần thiếu phải là 0 và bật = tắt từng bit.
        check("vùng LaMa đã thừa hạt: bật không đổi một bit", np.array_equal(bat, tat), chi_tiet)
    d_ngoai = float(np.abs(bat - img)[full == 0].max()) * 255
    check("hạt không tràn ra ngoài mask (trùng bit ngoài)", d_ngoai == 0.0,
          f"max|Δ| ngoài = {d_ngoai}/255")

    # ĐỐI CHỨNG ÂM tất định (không phụ thuộc model): vùng giả-lập-trơ kiểu inpaint khuếch tán
    # phải TRƯỢT ngưỡng khớp trước khi chữa — chép đúng phép dựng của `test_grain_match`.
    sub = np.ascontiguousarray(img[300:620, 500:820])
    yy, xx = np.mgrid[0:320, 0:320].astype(np.float32)
    tron_mask = np.clip((70.0 - np.hypot(yy - 160, xx - 160)) / 10.5, 0, 1).astype(np.float32)
    blur = cv2.GaussianBlur(sub, (0, 0), 4.0)
    va = sub * (1 - tron_mask[..., None]) + blur * tron_mask[..., None]
    cung = tron_mask > 0.5
    n_va = core.measure_noise(va, cung.astype(np.float32))
    n_vanh = core.measure_noise(va, (~cung).astype(np.float32))
    check("đối chứng âm: vùng giả lập trơ TRƯỢT ngưỡng khớp khi chưa chữa",
          n_va < NGUONG_KHOP_DUOI * n_vanh, f"trước = {n_va / n_vanh:.2f}×vành")
    healing._khop_hat_vung(va, tron_mask)
    n_sau = core.measure_noise(va, cung.astype(np.float32))
    check("… và `_khop_hat_vung` chữa được nó về ngưỡng",
          NGUONG_KHOP_DUOI * n_vanh <= n_sau <= NGUONG_KHOP_TREN * n_vanh,
          f"sau = {n_sau / n_vanh:.2f}×vành")


def test_45mp_thoi_gian_va_ram() -> None:
    print("\nD + SỐ BÁO CÁO · mask ~10% khung 44,8 MP: thời gian thật + RAM đỉnh đường Ô")
    if not inpaint_lama.available():
        check("BỎ QUA — không có model trên đĩa", True)
        return
    H, W = 5464, 8192
    img = anh_tong_hop(H, W)
    # «Người lạ» chữ nhật đứng ~10% khung + một sợi dây — đúng hai vật thể V4 nhắm tới.
    nen = healing.HealStroke(mode="nen", radius=0.008,
                             points=[0.30, 0.25, 0.55, 0.25, 0.55, 0.72, 0.30, 0.72])
    soft, box, rp = healing._patch_mask((H, W), nen)
    phan_tram = float((soft > 0.5).sum()) / (H * W) * 100
    check("mask cỡ ~10% khung (8–13%)", 8.0 <= phan_tram <= 13.0, f"{phan_tram:.1f}%")

    inpaint_lama.preload(wait=True)      # tách phí nạp model khỏi số đo đường Ô

    # Lượt 1 — THỜI GIAN thật, không tracemalloc (tracemalloc làm chậm mọi cấp phát numpy).
    vung_t = img[box[0], box[1]].copy()
    t0 = time.perf_counter()
    ok = inpaint_lama.inpaint_lon_vao(vung_t, soft)
    giay = time.perf_counter() - t0
    check("lượt vá Ô 45 MP chạy trọn", ok, f"{inpaint_lama.TIEN_DO['tong']} ô")
    so_o = inpaint_lama.TIEN_DO["tong"]
    print(f"    → SỐ BÁO CÁO: mask {phan_tram:.1f}% khung 44,8 MP = {so_o} ô · "
          f"{giay:.1f} s ({giay / max(so_o, 1):.2f} s/ô)")

    d_ngoai = float(np.abs(vung_t - img[box[0], box[1]])[soft == 0].max()) * 255
    check("a · 45 MP: ngoài mask trùng bit", d_ngoai == 0.0, f"max|Δ| = {d_ngoai}/255")
    d_trong = float(np.abs(vung_t - img[box[0], box[1]])[soft > 0.5].mean()) * 255
    check("b · 45 MP: trong mask đổi thật", d_trong > 0.5, f"mean|Δ| = {d_trong:.2f}/255")
    do45 = _bac_thang_cot(vung_t, soft > 0.5)      # mảng đặc — ngưỡng 64 hàng mặc định đúng chuẩn
    check("c · 45 MP: phép đo mối nối KHÔNG mù", do45 is not None)
    if do45 is not None:
        mx, med = do45
        check(f"c · 45 MP: mối nối Ô ≤ {SEAM_HE_SO}× trung vị", mx <= SEAM_HE_SO * med,
              f"tỉ số {mx / max(med, 1e-9):.2f}")

    # Lượt 2 — RAM đỉnh (tracemalloc chỉ thấy cấp phát Python/numpy; buffer nội bộ của
    # onnxruntime C++ nằm ngoài — khai thật, không vờ là đo được).
    vung_r = img[box[0], box[1]].copy()
    tracemalloc.start()
    tracemalloc.reset_peak()
    ok2 = inpaint_lama.inpaint_lon_vao(vung_r, soft)
    healing._khop_hat_vung(vung_r, soft)
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    mb = peak / 2**20
    check("lượt đo RAM chạy trọn", ok2)
    check(f"d · RAM đỉnh đường Ô + khớp hạt ≤ trần khai {TRAN_RAM_MB:.0f} MB",
          mb <= TRAN_RAM_MB, f"đo được {mb:.0f} MB (không kể bản sao khung của apply, "
          f"{img.nbytes / 2**20:.0f} MB, vốn có từ trước V4)")
    print(f"    → SỐ BÁO CÁO: RAM đỉnh đường Ô (tracemalloc) = {mb:.0f} MB")


def main() -> int:
    print("=" * 95)
    print("BỘ KIỂM LaMa VẬT THỂ NỀN — inpaint_lon_vao + mode 'nen' + khớp hạt (V4)")
    print("=" * 95)
    for fn in (test_hinh_hoc_dispatch, test_ngoai_trong_va_seam,
               test_net_nho_trung_bit_duong_cu, test_khop_hat,
               test_45mp_thoi_gian_va_ram):
        fn()
    print("\n" + "=" * 95)
    if FAILED:
        print(f"ĐỎ {len(FAILED)} mục: " + " · ".join(FAILED))
        return 1
    print("XANH toàn bộ")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
