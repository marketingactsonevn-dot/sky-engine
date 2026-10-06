"""
Bộ kiểm CHIA DẢI — mỗi chỗ dùng `core.pmap` phải chứng minh nó không đổi kết quả.

=================================================================================================
VÌ SAO FILE NÀY TỒN TẠI
=================================================================================================
`core.pmap` chia ảnh thành các dải ngang rồi giao mỗi dải cho một luồng. Nó chỉ ĐÚNG với phép
biến đổi TỪNG PIXEL — pixel ra chỉ đọc đúng pixel vào cùng toạ độ. Áp cho một phép có bán kính
không gian (blur, morphology, guided filter, resize) thì mỗi dải mất hàng xóm nằm ở dải bên
cạnh, và kết quả là một VẾT NỐI ở mỗi ranh giới.

Lỗi đó KHÔNG ném ngoại lệ. Nó không làm test nào đỏ. Nó chỉ để lại một đường kẻ mờ trên da, và
người phát hiện ra sẽ là người dùng chứ không phải máy. Đo trên đối chứng âm ở dưới: 2.59/255 —
thừa sức nhìn thấy trên vùng da trơn.

Nên quy ước là: THÊM MỘT CHỖ DÙNG `pmap` THÌ THÊM MỘT HÀNG VÀO ĐÂY. Không có hàng thì coi như
chỗ dùng đó chưa được chứng minh.

Chạy:  engine/.venv/bin/python tests/test_pmap.py
"""
from __future__ import annotations

import dataclasses

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import color, core, tonecurve  # noqa: E402
from retouch.params import HSLParams, SelectiveColorParams  # noqa: E402
from retouch.tuning import DEFAULT  # noqa: E402


def _seq(fn, img):
    """Chạy `fn` MỘT luồng, bằng cách tạm nâng ngưỡng chia dải lên vô cực."""
    keep = core._MIN_ROWS
    core._MIN_ROWS = 10 ** 9
    try:
        return fn(img)
    finally:
        core._MIN_ROWS = keep


#: Ngưỡng "chỉ là sai số dấu phẩy động". Một nấc 8-bit là 1/255 = 3.9e-3; ngưỡng này thấp hơn
#: 390 lần. `cv2.pow` chọn đường SIMD khác nhau tuỳ kích thước mảng nên `linear`/`gamma` lệch
#: khoảng 1e-7 giữa bản chia dải và bản một luồng — không tránh được, và đã kiểm chứng đầu-cuối
#: rằng ảnh uint8 xuất ra KHÔNG đổi một pixel nào. Vết nối thật thì lớn hơn ngưỡng này hàng
#: nghìn lần (đối chứng âm ở dưới đo được 7.1e-2), nên hai loại không thể lẫn vào nhau.
EPS_OK = 1e-5


def _profile(d: np.ndarray) -> tuple[float, float]:
    """max|Δ| TRONG bán kính ảnh hưởng của ranh giới, và ở phần còn lại."""
    h = d.shape[0]
    n = min(core.POOL._max_workers, max(1, h // core._MIN_ROWS))
    per_row = d.reshape(h, -1).max(axis=1)
    # Cửa sổ ±16 dòng, không phải ±1. Một bộ lọc bán kính r làm hỏng r dòng mỗi bên; lấy cửa sổ
    # hẹp hơn r thì phần hỏng bị đếm nhầm sang cột "trong dải" và vết nối biến mất khỏi báo cáo —
    # đúng cái bẫy mà bản đầu của file này mắc phải.
    e = np.array([round(i * h / n) for i in range(1, n)]) if n > 1 else np.array([], int)
    idx = np.unique(np.clip(np.concatenate([e + k for k in range(-16, 17)]), 0, h - 1)) \
        if e.size else np.array([], int)
    if idx.size == 0:
        return float(per_row.max()), float(per_row.max())
    return float(per_row[idx].max()), float(np.delete(per_row, idx).max())


def check(name: str, fn, img: np.ndarray, *, expect_seam: bool = False) -> bool:
    """
    So bản chia dải với bản một luồng.

    TIÊU CHÍ LÀ ĐỘ LỚN, không phải hình dạng. Bản đầu của file này chấm điểm bằng tỉ lệ
    ranh-giới / trong-dải, và đối chứng âm đã chỉ ra ngay rằng cách đó mù: blur 31 tap làm hỏng
    ±15 dòng quanh mỗi ranh giới, nên với cửa sổ hẹp thì phần hỏng nằm gọn trong cột "trong dải"
    và tỉ lệ trông vô hại. Độ lớn thì không đánh lừa được: sai số bit cuối là 1e-7, vết nối là
    7e-2 — cách nhau năm bậc, không có vùng xám ở giữa.

    Hai cột `ranh giới` / `trong dải` vẫn in ra, nhưng để CHẨN ĐOÁN — chúng cho biết cái lệch
    nằm ở đâu khi có mục hỏng — chứ không dùng để chấm đạt/hỏng.
    """
    a = _seq(fn, img).astype(np.float64)
    b = core.pmap(fn, img).astype(np.float64)
    d = np.abs(a - b)
    bnd, inner = _profile(d)

    seam = d.max() > EPS_OK
    ok = (seam == expect_seam)
    tag = "ĐẠT" if ok else "HỎNG"
    kind = ("VẾT NỐI" if seam else ("giống hệt" if d.max() == 0 else "lệch bit cuối"))
    print(f"  {tag:5s} {name:34s} max|Δ|={d.max():.2e}  ranh giới={bnd:.2e} "
          f"trong dải={inner:.2e}  -> {kind}")
    return ok


def _mot_luong(fn):
    """
    Chạy `fn` MỘT luồng TUYỆT ĐỐI: bật cờ `_IN_BAND` ở luồng gọi nên cả `pmap` lẫn `pbands` (kể cả
    `min_rows=1` của trung vị theo cột, thứ `_seq` không chặn được) đều chạy thẳng.
    """
    was = getattr(core._IN_BAND, "on", False)
    core._IN_BAND.on = True
    try:
        return fn()
    finally:
        core._IN_BAND.on = was


def _along_cong_nguoc(img, theta, s_along, weight):
    """
    ĐỐI CHỨNG ÂM cho `hairrestore.along_strand`: CÙNG các tap, CÙNG `remap`, chỉ CỘNG theo thứ tự
    k ngược lại. Kết quả phải LỆCH (bit cuối) — chứng minh phép so «max|Δ| == 0» ở mục hairrestore
    thấy được đúng loại sai mà chia dải có thể gây ra: đổi thứ tự cộng dồn.
    """
    from retouch import hairrestore as hr
    h_, w_ = img.shape[:2]
    yy, xx = np.mgrid[0:h_, 0:w_].astype(np.float32)
    cs, sn = np.cos(theta).astype(np.float32), np.sin(theta).astype(np.float32)
    spacing = float(max(1.0, min(hr.LINE_SPACING, s_along / 4.0)))
    K = int(np.ceil(hr.LINE_REACH * s_along / spacing))
    w = np.clip(weight, 0.0, 1.0).astype(np.float32)
    src = np.ascontiguousarray(np.dstack([img * w, w]).astype(np.float32))
    acc = np.zeros_like(src)
    for k in range(K, -K - 1, -1):
        d = k * spacing
        wk = float(np.exp(-0.5 * (d / s_along) ** 2))
        acc += (src if k == 0 else cv2.remap(src, xx + d * cs, yy + d * sn, cv2.INTER_LINEAR,
                                             borderMode=cv2.BORDER_REFLECT)) * wk
    den = acc[..., 1]
    return np.where(den > 1e-3, acc[..., 0] / np.maximum(den, 1e-3), img).astype(np.float32)


def _hairrestore() -> bool:
    """
    `hairrestore` (25/09) chia dải BÊN TRONG hàm — cùng kiểu kiểm với brilliance: so chính hàm chạy
    một luồng với chính nó chạy nhiều luồng, phải trùng TỪNG BIT (max|Δ| == 0, không phải < EPS).

      · `along_strand` — `remap` chia theo HÀNG RA, ảnh nguồn nguyên vẹn; bảng toạ độ dựng tại chỗ.
      · `restore` đầu-cuối trên cảnh tóc tổng hợp (cảnh của `test_hairrestore`): cả hai nhánh
        mượt + lấp, float32/uint8, lưới 1:1 và lưới THU (IPD > `WORK_IPD`), có/không mặt nạ da.
      · `_median0`/`_gom` đổi THUẬT TOÁN (trung vị theo cột, gom theo dải) — so với chính
        `np.median(axis=0)` / `arr[mask]` của numpy.
    """
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from test_hairrestore import _P, _canh
    from retouch import hairrestore as hr

    ok = True

    def so(ten: str, one, many) -> None:
        nonlocal ok
        a, b = np.asarray(one), np.asarray(many)
        d = float(np.abs(a.astype(np.float64) - b.astype(np.float64)).max())
        good = a.dtype == b.dtype and a.shape == b.shape and np.array_equal(a.view(np.uint8), b.view(np.uint8))
        ok &= good
        print(f"  {'ĐẠT' if good else 'HỎNG':5s} {ten:52s} max|Δ|={d:.2e}")

    rng = np.random.default_rng(5)
    h, w = 1589, 1097                     # đúng khổ ROI tóc đo trên ảnh Boss (1800 px)
    x = cv2.GaussianBlur(rng.random((h, w), np.float32), (0, 0), 1.5)
    th = (cv2.GaussianBlur(rng.random((h, w), np.float32), (0, 0), 20.0) * 3 * np.pi).astype(np.float32)
    wt = np.clip(cv2.GaussianBlur(rng.random((h, w), np.float32), (0, 0), 30.0) * 3 - 1, 0, 1).astype(np.float32)
    s_al = hr.SIGMA_ALONG * hr.WORK_IPD
    many = hr.along_strand(x, th, s_al, weight=wt)
    so("along_strand (trọng số) một vs nhiều luồng",
       _mot_luong(lambda: hr.along_strand(x, th, s_al, weight=wt)), many)
    so("along_strand (không trọng số) một vs nhiều luồng",
       _mot_luong(lambda: hr.along_strand(x, th, s_al)), hr.along_strand(x, th, s_al))

    for n, ipd in ((900, 200.0), (1400, 700.0)):
        img, hair, gap, skin, faces, *_ = _canh(n=n, ipd=ipd)
        u8 = np.clip(img * 255.0 + 0.5, 0, 255).astype(np.uint8)
        for (sm, fu), im, sk, tag in (((100, 100), img, [skin], "f32 da"), ((34, 77), img, None, "f32"),
                                      ((100, 100), u8, [skin], "u8 da"), ((0, 60), img, None, "f32 chỉ lấp")):
            def chay(c=None):
                return hr.restore(im, faces, _P(sm, fu), None, alpha=hair, skin_masks=sk, cache=c)
            so(f"restore n={n} IPD {ipd:.0f} ({sm},{fu}) {tag}", _mot_luong(chay), chay({}))
        # Phủ thật: nhánh lấp phải CHẠY tới dải cuối — không thì hàng trên so hai số 0 với nhau.
        dF, info = hr._fill(img, hair, skin, 1.0)
        phu = float(np.abs(dF).max()) > 0.05 and info["fill_guard"] > 0.5
        ok &= phu
        print(f"  {'ĐẠT' if phu else 'HỎNG':5s} {'  ↳ nhánh lấp thật sự chạy (Δ > 0, van mở)':52s} "
              f"max|ΔF|={float(np.abs(dF).max()):.3f} guard={info['fill_guard']}")

    X = rng.random((200_001, 3)).astype(np.float32)
    keep = rng.random(200_001) < 0.6
    so("_median0 == np.median(x[keep], axis=0)", np.median(X[keep], axis=0), hr._median0(X, keep))
    so("_median0 (N chẵn) == np.median(axis=0)", np.median(X[:200_000], axis=0), hr._median0(X[:200_000]))
    lab = rng.random((h, w, 3)).astype(np.float32)
    so("_gom == arr[mask]", lab[wt > 0.5], hr._gom(lab, wt > 0.5))

    # pbands: mỗi hàng đúng MỘT lần, kể cả khổ lẻ và h < min_rows.
    for hh, mr in ((1, None), (127, None), (1601, None), (3, 1), (1000, 7)):
        cnt = np.zeros(hh, np.int32)
        core.pbands(lambda a, b: np.add.at(cnt, np.arange(a, b), 1), hh, mr)
        good = bool((cnt == 1).all())
        ok &= good
        print(f"  {'ĐẠT' if good else 'HỎNG':5s} pbands h={hh} min_rows={mr}: mỗi hàng đúng một lần")

    # `makeup.apply_hair` (25/09): phần đuôi từng pixel chia dải, ghép bằng `where` thay vì gom/rải
    # theo mặt nạ boolean. Mặt nạ tóc đặt sẵn vào ô memo nên không cần segmenter.
    import types
    from retouch import makeup
    img, hair, *_ = _canh(n=900, ipd=200.0)
    for amt, col in ((45, [0.20, 0.27, 0.42]), (100, [0.55, 0.30, 0.20])):
        mp = types.SimpleNamespace(enabled=True, hair=types.SimpleNamespace(amount=amt, color=col))
        fc = [types.SimpleNamespace(ipd=200.0)]

        def nhuom():
            return makeup.apply_hair(img, fc, mp, DEFAULT, cache={"makeup:hair_alpha": hair})
        so(f"makeup.apply_hair amount={amt} một vs nhiều luồng", _mot_luong(nhuom), nhuom())

    # ĐỐI CHỨNG ÂM — cùng phép nhưng đổi thứ tự cộng: PHẢI lệch, nếu không thì so bit ở trên mù.
    d = float(np.abs(_along_cong_nguoc(x, th, s_al, wt).astype(np.float64) - many).max())
    good = d > 0.0
    ok &= good
    print(f"  {'ĐẠT' if good else 'HỎNG':5s} {'đối chứng âm: cộng tap NGƯỢC thứ tự ⇒ PHẢI lệch':52s} max|Δ|={d:.2e}")
    return ok


def main() -> int:
    rng = np.random.default_rng(0)
    h, w = 1600, 1067
    img = rng.random((h, w, 3), np.float32)
    # Ảnh có giá trị TRÀN DẢI cho hàng clip — clip trên ảnh đã nằm gọn 0..1 là phép đồng nhất
    # và một hàng kiểm trên phép đồng nhất thì không kiểm gì cả.
    img_oob = (img * 1.6 - 0.3).astype(np.float32)

    # Params cho ba hàng mới: giá trị đủ lớn để mọi nhánh trong hàm đều chạy.
    hslp = HSLParams()
    hslp.orange.hue, hslp.orange.saturation, hslp.orange.luminance = 20.0, -35.0, 25.0
    hslp.blue.saturation = 40.0
    selp = SelectiveColorParams()
    selp.reds.cyan, selp.reds.magenta = 45.0, -30.0
    selp.whites.yellow, selp.blacks.black = 25.0, -40.0

    print(f"\nảnh thử {w}×{h}, {core.POOL._max_workers} luồng, ngưỡng chia {core._MIN_ROWS} dòng")

    print("\nCÁC CHỖ ĐANG DÙNG pmap — không được có vết nối")
    # `to_lab`/`from_lab` KHÔNG còn hàng ở đây: bản pmap của chúng đã gỡ 02/08 (cvtColor tự
    # chia luồng, chồng dải làm CHẬM ĐI 0,75× — xem ghi chú tại `core.to_lab`).
    rows = [
        ("core.linear",   core._linear_band, img),
        ("core.gamma",    core._gamma_band,  img),
        ("core.to_u8",    lambda a: np.clip(a * 255.0 + 0.5, 0, 255).astype(np.uint8), img),
        ("color.white_balance",
         lambda a: color.white_balance(a, 30.0, -12.0), img),
        ("color.highlights_shadows",
         lambda a: color.highlights_shadows(a, -35.0, 28.0, DEFAULT), img),
        ("color.saturation (vibrance)",
         lambda a: color.saturation(a, 40.0, 10.0, DEFAULT), img),
        # HM-RT-06 — nhánh bộ nhận da Lab: trọng số tính NGOÀI dải (to_lab + remap tự chia luồng), rồi
        # `pmap(band, bgr, w)` với `w` là mảng thẳng hàng — phép vẫn TỪNG PIXEL nên bọc ngoài phải trùng.
        ("color.saturation (da Lab + bảo vệ da)",
         lambda a: color.saturation(a, 40.0, 30.0, dataclasses.replace(DEFAULT, color_skin_lab_mix=0.6), 70.0),
         img),
        ("tonecurve.hsl",
         lambda a: tonecurve.hsl(a, hslp), img),
        ("tonecurve.selective_color",
         lambda a: tonecurve.selective_color(a, selp), img),
        ("pipeline: np.clip đuôi apply",
         lambda a: np.clip(a, 0.0, 1.0), img_oob),
    ]
    ok = all(check(n, f, x) for n, f, x in rows)

    # ── BRILLIANCE — chia dải BÊN TRONG, nên phải kiểm khác kiểu ─────────────────────────────
    #
    # Các hàng ở trên đều là phép TỪNG PIXEL, nên `check()` bọc CẢ hàm trong một `pmap` từ ngoài
    # rồi so. Không làm được vậy với `color.brilliance`: nó có một guided filter bán kính 8% cạnh
    # dài, và cả `_radius()` cũng đọc `shape` — bọc từ ngoài là mỗi dải tự tính một bán kính khác
    # nhau trên dữ liệu thiếu hàng xóm, tức đo ra một vết nối THẬT nhưng của một cách gọi mà
    # engine không bao giờ dùng.
    #
    # Cái phải chứng minh ở đây là chỗ dùng `pmap` NẰM TRONG hàm: guided chạy trên toàn ảnh, chỉ
    # đoạn từng-pixel sau nó mới chia dải. Nên so chính `brilliance` chạy một luồng với chính nó
    # chạy nhiều luồng.
    print("\nBRILLIANCE — pmap NẰM TRONG hàm, guided phải ở ngoài dải")
    for amt in (70.0, -70.0):
        one = _seq(lambda a: color.brilliance(a, amt, DEFAULT), img).astype(np.float64)
        many = color.brilliance(img, amt, DEFAULT).astype(np.float64)
        d = float(np.abs(one - many).max())
        good = d == 0.0
        ok &= good
        print(f"  {'ĐẠT' if good else 'HỎNG':5s} color.brilliance({amt:+.0f}) một luồng vs "
              f"{core.POOL._max_workers} luồng: max|Δ|={d:.2e}")

    print("\nHAIRRESTORE — dải nằm TRONG hàm (remap theo hàng ra, trung vị theo cột, gom mặt nạ)")
    ok &= _hairrestore()

    # ĐỐI CHỨNG ÂM. Không phải để trang trí: nó chứng minh phép kiểm ở trên THẬT SỰ phát hiện
    # được vết nối. Không có hàng này thì một `check()` luôn trả ĐẠT — kể cả khi nó hỏng — cũng
    # sẽ trông y hệt một bộ kiểm khoẻ mạnh.
    print("\nĐỐI CHỨNG ÂM — phép có bán kính, PHẢI lộ vết nối (nếu không thì bộ kiểm này mù)")
    ok &= check("cv2.GaussianBlur(31) [cố ý sai]",
                lambda a: cv2.GaussianBlur(a, (31, 31), 0), img, expect_seam=True)

    # KHOÁ CHẾT. `pmap` lồng `pmap` trên cùng một pool sẽ treo vĩnh viễn nếu thiếu cờ `_IN_BAND`.
    # Treo thì không có traceback và không có dòng log — nên phải có một ca chạy thật ở đây.
    print("\nLỒNG NHAU — pmap trong pmap phải chạy thẳng, không treo")
    nested = core.pmap(lambda a: core.to_lab(core.gamma(a)), img)
    direct = core.to_lab(core.gamma(img))
    good = np.abs(nested - direct).max() == 0
    print(f"  {'ĐẠT' if good else 'HỎNG':5s} pmap(to_lab∘gamma) chạy xong, "
          f"max|Δ| vs gọi thẳng = {np.abs(nested - direct).max():.2e}")
    ok &= good

    print("\n" + "=" * 70)
    print("ĐẠT HẾT" if ok else "CÓ MỤC HỎNG")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
