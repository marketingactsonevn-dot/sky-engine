#!/usr/bin/env python3
"""
HỢP ĐỒNG ĐƯỜNG ỐNG CỦA TƯ THẾ ĐẦU — phép thử RS-04 đã lên kế hoạch mà chưa từng có trên đĩa.

VÌ SAO FILE NÀY TỒN TẠI. Ba thanh `head_pitch/yaw/roll` là hàng ĐÃ NGHIỆM THU và đang bán, chạy
qua một đường riêng (`headpose.render_inverse`, raster tam giác ĐÍCH) KHÔNG đi qua `protect` và
KHÔNG có đuôi trường. Cho tới 18/09 không một phép thử nào trong kho chạm vào đường đó ở mức
đường ống: §1.1/§1.5 của `test_reshape_regression.py` chỉ phân loại nó, còn §1.8 — luật «xem
trước phải khớp xuất» — đo bằng preset `metrics.STRESS`, mà preset đó KHÔNG CÓ trường `head_*`
nào. Tức cả ba thanh chưa bao giờ nằm dưới hợp đồng xem-trước↔xuất.

═══════════════════════════════════════════════════════════════════════════════════════════════
CÁI ĐO ĐƯỢC, VÀ CÁI CÒN NỢ — NÓI TRƯỚC, VÌ FILE NÀY XANH MÀ VẤN ĐỀ CHƯA HẾT
═══════════════════════════════════════════════════════════════════════════════════════════════
Measured with the repo's own ruler (`metrics.measure_preview_export`, field compared at 478
landmarks, in LARGE-image pixels), 4 photos × 8 drags × (1600 → 3000) = 32 cases. The cases split
into TWO VERY CLEAR CLUSTERS, and what separates them is NOT the photo or the angle but whether
preview and export pick the SAME `topology_guard` repair branch.

    nhánh KHỚP   29/32 ca    p95 ≤ 0,286 px   ·  ≤ 5/478 landmark quá 1 px  ·  max ≤ 3,44 px
    nhánh LỆCH    3/32 ca    p95 1,13–1,33 px ·  32–34/478 landmark quá 1 px · max 3,53–6,04 px

p95 chênh nhau HAI MƯƠI LẦN giữa hai cụm — tức phần THÂN của trường khớp nhau rất chặt, và mọi
sai lệch lớn đều là hệ quả của việc guard chọn hai thuật toán vá khác nhau ở hai khổ.

GỐC CỦA NÓ, đọc thẳng trong mã: `reshape.topology_guard` tuyên bố ngay trong chú thích của mình
rằng nó quyết định trên LƯỚI CHUẨN cố định «nên preview và export đi cùng một nhánh; không dùng
số pixel xấu ở khổ đang render để chọn thuật toán». Nhưng «CỬA VÀO FLOW THỨ HAI» (thêm 27/08)
gọi `protect.dem_topo` trên trường Ở KHỔ ĐANG RENDER và rẽ nhánh theo kết quả đó — đúng cái việc
câu trên nói là không được làm. Lưới head-pose có vùng che khuất TỰ CẮT theo định nghĩa, và số ô
tự cắt phụ thuộc độ phân giải (chính chú thích ấy ghi: 12 ô @1600 nhưng 143 ô @4224). Nên với
head-pose, cửa thứ hai bắn trúng hai kết quả khác nhau ở hai khổ.

NỢ ĐỂ LẠI CHO NGƯỜI TÍCH HỢP, KHÔNG SỬA Ở ĐÂY: `topology_guard` (reshape.py ~3953–4250) nằm
NGOÀI phạm vi RS-04 (1316–1548) và dùng chung với RS-02; sửa nhánh chọn của nó đổi pixel của mọi
thanh trong kho, không riêng ba thanh này. File này ĐO và GHIM hiện trạng để nó không tệ thêm:
    · cụm KHỚP bị chấm bằng cổng thật (p95 ≤ 0,40 px);
    · số ca LỆCH bị đếm và ghim ở đúng con số hôm nay — tăng một ca là ĐỎ.
Phép sửa váy 18/09 (`reshape.SKIRT_REACH_MARGIN`) hạ số ca LỆCH từ 5/32 xuống 3/32; nó KHÔNG
chữa gốc, và ca `demo_train_11 · roll+100` là ca ĐỔI CHIỀU (0,852 → 3,526 px) — ghi ra ở đây chứ
không giấu sau con số tổng.

═══════════════════════════════════════════════════════════════════════════════════════════════
ĐỐI CHỨNG DƯƠNG CỦA PHÉP SỬA VÁY: LỖ PHỦ TRONG DẢI HÀNG RÀO
═══════════════════════════════════════════════════════════════════════════════════════════════
Pixel có `fade > 0` (hàng rào còn mở) mà raster tam giác đích KHÔNG phủ ⇒ trường rơi từ `fade·|d|`
về 0 trong MỘT pixel: đúng cái VÁCH mà vành váy sinh ra để dẹp. Đo 80 ca (4 ảnh × 10 cú × 2 khổ):
    váy cố định 0,207 (trước 18/09)                 80/80 ca hở · tới 31 379 px · fade ≤ 0,590
    váy = 1,15×rào + quãng dời viền, đo vuông góc     0/80 ca hở
File này dựng lại hành vi CŨ ngay trong tiến trình (váy cố định + `SKIRT_OBLIQUE_MAX = 1,0` làm
`_skirt_offsets` thoái về phép đẩy đều) để mục ấy ĐỎ được — một phép thử không trượt được thì tệ
hơn không có.

Chạy:  engine/.venv/bin/python engine/tests/test_headpose_hop_dong.py     (~4 phút, 1 ảnh)
       hoặc `pytest engine/tests/test_headpose_hop_dong.py`
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "bench" / "corpus"))

from retouch import core, headpose, landmarks, masks, protect, reshape, tuning   # noqa: E402
from retouch.params import ReshapeParams                                         # noqa: E402

DEMO = ROOT.parent / "Demo" / "Ảnh Raw demo"
#: Ảnh mang MỌI con số head-pose đã ghi trong kho từ 04/08 — giữ nguyên để so được với bản ghi cũ.
ANH = "demo_train_36.JPG"
KHO_XEM_TRUOC, KHO_XUAT = 1600, 3000
KHO_NHE = 1400                     # khổ của bảng hàng rào/cổng; rẻ hơn, đủ cho các bất biến hình học

#: Cụm KHỚP đo được p95 ≤ 0,286 px trên 29 ca. 0,40 để chừa biên cho `segment`/`faceparse` không
#: hoàn toàn tất định giữa hai máy — KHÔNG phải để chừa chỗ cho trường xấu đi.
CONG_P95_PX = 0.40
#: Hai cụm phải TÁCH NHAU rõ thì phép phân loại theo nhánh vá mới có nghĩa. So cụm với CỤM (đo
#: được 0,160 so với 1,157 trên `demo_train_36` = 7,2×), KHÔNG so với bội số của cổng: cổng 0,40
#: là một hằng chọn tay, còn khoảng cách giữa hai cụm là thứ số liệu tự nói ra.
BOI_TACH_CUM = 3.0
#: Trần `bad_area` của chính cổng an toàn head-pose (`headpose.GATE_AREA_FRAC` = 0,025). Đo được
#: ≤ 0,00055 trên 80 ca — cách trần gần 50 lần.
CONG_BAD_AREA = 0.0006

CU_KEO = {
    "pitch+100": dict(head_pitch=100.0),
    "pitch-100": dict(head_pitch=-100.0),
    "yaw+100": dict(head_yaw=100.0),
    "yaw-100": dict(head_yaw=-100.0),
    "roll+100": dict(head_roll=100.0),
    "roll-100": dict(head_roll=-100.0),
}
#: Ba cú cho phần xem-trước↔xuất (đắt gấp bội vì phải dựng trường ở CẢ HAI khổ). Chọn có chủ ý:
#: hai ca nhánh KHỚP + ĐÚNG ca nhánh LỆCH của ảnh này (`yaw+100`), để cả cổng lẫn đối chứng
#: dương cùng nằm trong một lượt chạy.
CU_KEO_PE = ("pitch+100", "roll-100", "yaw+100")


def _nap(kho: int):
    t = tuning.EngineTuning()
    f = DEMO / ANH
    if not f.exists():
        return None
    goc = core.imread(str(f))
    if goc is None:
        return None
    h0, w0 = goc.shape[:2]
    k = kho / max(h0, w0)
    img = core.to_float(cv2.resize(goc, (round(w0 * k), round(h0 * k)),
                                   interpolation=cv2.INTER_AREA))
    faces = landmarks.detect(img, int(t.oval_points))
    if not faces:
        return None
    return t, img, faces[0], masks.MaskCache(img, faces[0], t)


def _truong(shape, face, p, t, mc):
    mx, my, gmeta = reshape._grouped_protected_displacement(shape, face, p, t, mc)
    mx, my, meta = reshape.finalize_displacement(mx, my, face, p)
    h, w = shape
    return (mx - np.arange(w, dtype=np.float32)[None, :],
            my - np.arange(h, dtype=np.float32)[:, None], meta, gmeta)


def _hang_headpose(gmeta) -> dict:
    """
    Hàng hồ sơ của nhóm `headpose` trong `reshape_groups`.

    `_grouped_protected_displacement` trả thẳng một DANH SÁCH hàng `{"name": …}` ở vị trí thứ ba
    (`warp` mới gói nó lại thành `meta["reshape_groups"]`). KHÔNG phải từ điển khoá theo tên —
    đọc nhầm thành từ điển thì `.get("headpose")` trả `None` và MỌI mục chấm hồ sơ cổng sẽ nhận
    `None` rồi lặng lẽ so `None` với số, tức xanh/đỏ bừa. Lấy từ giá trị trả về của CHÍNH lượt
    này chứ không từ `reshape.LAST_GUARD`: sổ ấy (theo luồng từ 26/09) bị lượt sau cùng luồng ghi đè.
    """
    rows = gmeta
    if isinstance(rows, dict):
        rows = rows.get("reshape_groups") or []
        if isinstance(rows, dict):                   # phòng khi kiểu đổi về sau
            return rows.get("headpose") or {}
    return next((r for r in (rows or []) if r.get("name") == "headpose"), {}) or {}


def _lo_phu(face, gp, shape, vay: float) -> tuple[int, float]:
    """(số pixel «hàng rào còn mở mà raster không phủ», bậc vách lớn nhất trong lỗ)."""
    dg = reshape._guard_distance(shape, face)
    kk = np.clip((reshape.HEAD_FADE_OUT_IPD - dg) / reshape.HEAD_FADE_OUT_IPD, 0.0, 1.0)
    fade = kk * kk * (3.0 - 2.0 * kk)
    mask = headpose._render_full(face, gp.head_pitch, gp.head_yaw, gp.head_roll,
                                 shape, None, None, vay)[2]
    lo = (fade > 0) & ~mask
    return int(lo.sum()), (float(fade[lo].max()) if lo.any() else 0.0)


def _hinh_hoc(ra: list) -> None:
    """Bất biến hình học ở khổ nhẹ: cổng không hạ góc, không gấp nếp, trường tắt hẳn ngoài váy."""
    got = _nap(KHO_NHE)
    if got is None:
        ra.append((f"[{ANH}] nạp được ảnh — KHÔNG coi là đạt", False, "thiếu ảnh mẫu"))
        return
    t, img, face, mc = got
    shape = img.shape[:2]

    # ── 0. GIÁ TRỊ 0 PHẢI LÀ ĐỒNG NHẤT THỨC ──────────────────────────────────────────────
    ra.append(("ba thanh = 0: `warp` trả ĐÚNG mảng vào (không đụng pixel)",
               reshape.warp(img, face, ReshapeParams(), t, mc) is img, ""))

    dg = reshape._guard_distance(shape, face)
    for nhan, kw in CU_KEO.items():
        gp = ReshapeParams(**kw)
        vay = reshape._head_skirt_ipd(face, gp)
        dx, dy, meta, gmeta = _truong(shape, face, gp, t, mc)
        # Hồ sơ cổng đọc từ hàng `reshape_groups` của CHÍNH lượt này, không từ
        # `headpose.LAST_GATE`: cái sau là biến toàn cục ghi lúc RASTER chạy, mà raster có ô nhớ
        # (`_HEAD_RASTER_MEMO`) — một cú kéo trúng ô nhớ sẽ để lại LAST_GATE của cú TRƯỚC, và
        # phép thử sẽ chấm nhầm cú này bằng hồ sơ của cú kia.
        row = _hang_headpose(gmeta)

        # ── 1. CỔNG AN TOÀN KHÔNG PHẢI HẠ GÓC ────────────────────────────────────────────
        # Đòi khoá PHẢI CÓ MẶT, không dùng mặc định: một hàng rỗng (đọc nhầm kiểu, đổi tên khoá)
        # phải ĐỎ chứ không được lặng lẽ xanh nhờ giá trị mặc định.
        du_khoa = {"solver", "gate_scale", "gate_flip", "gate_bad_area", "covered_px"} <= set(row)
        ra.append((f"[{nhan}] hồ sơ cổng có mặt trong `reshape_groups`", du_khoa,
                   f"khoá đọc được: {sorted(row)}"))
        ra.append((f"[{nhan}] cổng head-pose không hạ góc (×1,00) và không lật tam giác",
                   du_khoa and float(row["gate_scale"]) == 1.0 and not int(row["gate_flip"]),
                   f"×{row.get('gate_scale')} lật {row.get('gate_flip')} "
                   f"bad_area {row.get('gate_bad_area')}"))
        ra.append((f"[{nhan}] diện tích tam giác xấu ≤ {CONG_BAD_AREA} (trần cổng "
                   f"{headpose.GATE_AREA_FRAC})",
                   du_khoa and float(row["gate_bad_area"]) <= CONG_BAD_AREA,
                   f"{row.get('gate_bad_area')}"))
        ra.append((f"[{nhan}] vẫn đi đường raster tam giác đích và có phủ pixel",
                   du_khoa and row["solver"] == "tam_giac_dich" and int(row["covered_px"]) > 0,
                   f"{row.get('solver')} · phủ {row.get('covered_px')} px · "
                   f"{row.get('tris_visible')} tam giác hiện"))

        # ── 2. KHÔNG GẤP NẾP RA TỚI ẢNH ──────────────────────────────────────────────────
        ra.append((f"[{nhan}] không còn nếp gấp sau `topology_guard`",
                   int(meta.get("fold_after", 0)) == 0 and int(meta.get("quad_after", 0)) == 0,
                   f"fold {meta.get('fold_after')} quad {meta.get('quad_after')}"))

        # ── 3. TRƯỜNG TẮT HẲN NGOÀI VÁY ──────────────────────────────────────────────────
        # Váy là ranh giới ngoài cùng mà đường này được phép chạm tới; ngoài đó phải ĐÚNG 0,
        # không phải «nhỏ». Đo bằng Euclid chính xác, độc lập với thước của chính hàng rào.
        d = np.hypot(dx, dy)
        xa = dg > vay
        te = float(d[xa].max()) if xa.any() else 0.0
        ra.append((f"[{nhan}] trường = 0 ngoài mép váy ({vay:.3f} IPD)",
                   xa.any() and te <= 0.01,
                   f"tệ nhất {te:.4f} px trên {int(xa.sum())} px được đo"))

        # ── 4. LỖ PHỦ TRONG DẢI HÀNG RÀO = 0, và hành vi CŨ phải ĐỎ ─────────────────────
        lo_moi, _ = _lo_phu(face, gp, shape, vay)
        cu_ob = headpose.SKIRT_OBLIQUE_MAX
        try:
            headpose.SKIRT_OBLIQUE_MAX = 1.0          # thoái về phép đẩy ĐỀU (hành vi trước 18/09)
            lo_cu, bac_cu = _lo_phu(face, gp, shape,
                                    reshape.SKIRT_OVER_FADE * reshape.HEAD_FADE_OUT_IPD)
        finally:
            headpose.SKIRT_OBLIQUE_MAX = cu_ob
        ra.append((f"[{nhan}] không còn lỗ phủ trong dải hàng rào", lo_moi == 0, f"{lo_moi} px"))
        ra.append((f"[{nhan}] đối chứng dương: váy CỐ ĐỊNH 0,207 để hở đúng dải ấy",
                   lo_cu > 0, f"hành vi cũ hở {lo_cu} px, bậc vách ≤ {bac_cu:.3f}·|d|"))

    _khoa_o_nho(ra, face, t, mc, shape)


def _khoa_o_nho(ra: list, face, t, mc, shape) -> None:
    """
    KHOÁ Ô NHỚ RASTER PHẢI MANG MỌI HẰNG QUYẾT ĐỊNH BỀ RỘNG VÁY.

    `_HEAD_RASTER_MEMO` mang sẵn `HEAD_FADE_OUT_IPD` và `SKIRT_OVER_FADE` trong khoá — đúng vì
    đổi một hằng tuning mà ô nhớ không biết thì lần gọi sau trả lại trường CŨ. Luật váy 18/09
    thêm hai hằng cùng loại (`SKIRT_REACH_MARGIN` và `headpose.SKIRT_OBLIQUE_MAX`) và lúc thêm
    vào KHÔNG ai đưa chúng vào khoá. Hậu quả không phải sai trong sản phẩm (hằng không đổi lúc
    chạy) mà là sai trong PHÉP ĐO: người đi sau lật hằng để so A/B sẽ nhận lại đúng mảng cũ và
    kết luận «đổi hằng không ảnh hưởng gì» — im lặng và sai. Mục này ĐỎ trên khoá cũ.
    """
    gp = ReshapeParams(head_yaw=100.0)
    box = (0, shape[0], 0, shape[1])
    cu = reshape.SKIRT_REACH_MARGIN
    try:
        a = reshape._headpose_raster_field(shape, face, gp, box)
        reshape.SKIRT_REACH_MARGIN = cu * 3.0          # váy rộng hẳn ra ⇒ trường PHẢI khác
        b = reshape._headpose_raster_field(shape, face, gp, box)
    finally:
        reshape.SKIRT_REACH_MARGIN = cu
    khac = a is not None and b is not None and not np.array_equal(a[0], b[0])
    ra.append(("ô nhớ raster đổi theo `SKIRT_REACH_MARGIN` (khoá mang đủ hằng)", khac,
               "trường đổi khi hằng đổi" if khac
               else "TRẢ LẠI Ô NHỚ CŨ — khoá thiếu hằng, mọi phép A/B sau này sẽ nói dối"))


def _xem_truoc_va_xuat(ra: list) -> None:
    """Luật 3 của kho, áp lần đầu cho ba thanh head-pose. Xem khối dẫn ở đầu file."""
    try:
        import metrics as X
    except Exception as e:                                       # pragma: no cover
        ra.append(("xem trước↔xuất: nạp được thước corpus", False, f"{e!r}"))
        return
    got = _nap(KHO_XUAT)
    if got is None:
        ra.append((f"[{ANH}] nạp được ảnh ở khổ xuất — KHÔNG coi là đạt", False, "thiếu ảnh mẫu"))
        return
    t, img, face, mc = got
    h, w = img.shape[:2]
    protect.reset()
    # Cùng phép co mà `metrics.measure_preview_export` dùng (`scale_face`, `INTER_AREA`, so tại
    # 478 landmark, quy về pixel ảnh LỚN) — dựng tay ở đây vì còn phải đọc NHÁNH VÁ của cả hai
    # khổ, thứ mà thước kia không trả về.
    k = min(KHO_XEM_TRUOC, max(h, w)) / max(h, w)
    fs = X.scale_face(face, k)
    ph, pw = max(round(h * k), 2), max(round(w * k), 2)
    nho = cv2.resize(img, (pw, ph), interpolation=cv2.INTER_AREA)
    mcs = masks.MaskCache(nho, fs, t)

    khop, lech = [], []
    for nhan in CU_KEO_PE:
        gp = ReshapeParams(**CU_KEO[nhan])
        bx, by, m_lon, _ = _truong((h, w), face, gp, t, mc)
        sx, sy, m_nho, _ = _truong((ph, pw), fs, gp, t, mcs)
        q = face.pts
        xi = np.clip(np.round(q[:, 0]).astype(int), 0, w - 1)
        yi = np.clip(np.round(q[:, 1]).astype(int), 0, h - 1)
        xj = np.clip(np.round(q[:, 0] * k).astype(int), 0, pw - 1)
        yj = np.clip(np.round(q[:, 1] * k).astype(int), 0, ph - 1)
        e = np.hypot(bx[yi, xi] - sx[yj, xj] / k, by[yi, xi] - sy[yj, xj] / k)
        p95 = float(np.percentile(e, 95))
        cung = m_lon.get("topology_method") == m_nho.get("topology_method")
        (khop if cung else lech).append((nhan, p95, float(e.max()),
                                         m_nho.get("topology_method"),
                                         m_lon.get("topology_method")))

    for nhan, p95, mx, a, b in khop:
        ra.append((f"[{nhan}] xem trước↔xuất: p95 ≤ {CONG_P95_PX} px (cùng nhánh vá «{a}»)",
                   p95 <= CONG_P95_PX, f"p95 {p95:.3f} px · max {mx:.3f} px"))
    for nhan, p95, mx, a, b in lech:
        # ĐỐI CHỨNG DƯƠNG, không phải mục chất lượng: cổng p95 ở trên PHẢI trượt được, và nó
        # trượt đúng ở những ca hai khổ đi hai nhánh vá. Nếu một ngày `topology_guard` được sửa
        # cho nhất quán theo khổ thì danh sách `lech` rỗng, mục này biến mất và mục đếm bên dưới
        # tự xanh — đúng chiều ta muốn.
        ra.append((f"[{nhan}] đối chứng dương: hai khổ LỆCH nhánh ⇒ VƯỢT cổng {CONG_P95_PX} px",
                   p95 > CONG_P95_PX,
                   f"p95 {p95:.3f} px · max {mx:.3f} px · «{a}» ở xem trước vs «{b}» ở xuất"))
    ra.append((f"số cú kéo LỆCH nhánh không tăng (nợ `topology_guard`, đo 18/09: 1/"
               f"{len(CU_KEO_PE)} trên ảnh này)", len(lech) <= 1,
               f"{len(lech)}/{len(CU_KEO_PE)} lệch: {[r[0] for r in lech]}"))
    ra.append(("hai cụm tách nhau rõ (phép phân loại theo nhánh vá có nghĩa)",
               (not lech) or (not khop)
               or min(r[1] for r in lech) >= BOI_TACH_CUM * max(r[1] for r in khop),
               f"khớp p95 ≤ {max((r[1] for r in khop), default=0.0):.3f} · "
               f"lệch p95 ≥ {min((r[1] for r in lech), default=0.0):.3f}"))


def _chay() -> list[tuple[str, bool, str]]:
    ra: list[tuple[str, bool, str]] = []
    ra.append(("đang chạy ĐƯỜNG B (raster tam giác) — cả file phát biểu trên nó",
               reshape.HEADPOSE_TAM_GIAC is True,
               f"HEADPOSE_TAM_GIAC = {reshape.HEADPOSE_TAM_GIAC!r}"))
    if not reshape.HEADPOSE_TAM_GIAC:
        return ra                        # cờ đọc lúc import; không lật giữa tiến trình được
    _hinh_hoc(ra)
    _xem_truoc_va_xuat(ra)
    return ra


def test_headpose_hop_dong():
    xau = [r for r in _chay() if not r[1]]
    assert not xau, "; ".join(f"{n}: {d}" for n, _, d in xau)


def main() -> int:
    rows = _chay()
    print("=" * 118)
    for ten, ok, chi_tiet in rows:
        print(f"  [{'  ok  ' if ok else ' HỎNG '}] {ten:76s} {chi_tiet}")
    xau = [r for r in rows if not r[1]]
    print("=" * 118)
    print("ĐẠT" if not xau else f"HỎNG — {len(xau)}/{len(rows)} mục")
    return 0 if not xau else 1


if __name__ == "__main__":
    raise SystemExit(main())
