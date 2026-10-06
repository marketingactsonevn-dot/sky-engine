"""
Bộ kiểm cho ĐÓNG BĂNG / RÃ BĂNG của Liquify (RS-02, `liquify.GUARD_MODES`).

=================================================================================================
BỐN CÂU HỎI
=================================================================================================
1 · VÙNG BĂNG CÓ ĐỨNG YÊN THẬT KHÔNG.  Không phải «gần như»: ánh xạ trong lõi băng phải bằng ĐÚNG
    ánh xạ đồng nhất và pixel ảnh ở đó trùng TỪNG BIT ảnh vào. Kèm chứng đối chiếu dương — cùng
    nét đẩy, không băng, thì chính chỗ đó phải trôi xa (phép đo không được mù).

2 · CÓ ĐƯỜNG NỐI KHÔNG.  Đẩy vào tường băng là ép vật chất vào một khe; làm sai thì lưới tự cắt.
    Ma trận 5 kiểu × ±100 × 2 cỡ cọ × 3 hướng × 3 loại tường phải ra 0 pixel Jacobian < 0. Kèm
    bài NHIỀU KỶ (n nét canh xen n nét nắn vào CÙNG một tường, n = 3/5/8, cả ở khổ bản xuất) —
    chỗ bản đầu để lọt tới 23 692 pixel gấp vì nón khi ấy chỉ ghìm từng kỷ một.

3 · THỨ TỰ CÓ ĐÚNG NGHĨA KHÔNG.  Nét đứng TRƯỚC `freeze` giữ nguyên từng bit; `thaw` một nửa thì
    nửa ấy nắn lại được còn nửa kia vẫn đúng 0; `erase` không tẩy được vào vùng băng.

4 · KHÔNG CÓ NÉT CANH = KHÔNG ĐỔI MỘT BIT.  Preset chỉ có `freeze`/`thaw` không được bắt ảnh đi
    qua `cv2.remap`; và băng ở một góc không được làm nét ở góc kia đổi dù chỉ 0.01 px.

=================================================================================================
CHẠY
=================================================================================================
    engine/.venv/bin/python tests/test_liquify_freeze.py          (kiểu script, in bảng xanh/đỏ)
    engine/.venv/bin/python -m pytest tests/test_liquify_freeze.py -q
`SKY_ENGINE_ROOT=/đường/dẫn/engine` để chạy CHÍNH bộ kiểm này trên một bản engine khác — đó là
cách chứng minh nó ĐỎ trên bản gốc chưa có RS-02 (đã chạy 18/09: 5/7 bài đỏ, 10 mục).
"""
from __future__ import annotations

import glob
import os
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(os.environ.get("SKY_ENGINE_ROOT") or Path(__file__).resolve().parent.parent)
sys.path.insert(0, str(ROOT))

from retouch import core, liquify, reshape   # noqa: E402

DEMO = Path(__file__).resolve().parent.parent.parent / "Demo" / "Ảnh Raw demo"
W, H = 1067, 1600
L = float(max(W, H))

FAILED: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  [{'xanh' if ok else 'ĐỎ '}] {name}{('  — ' + detail) if detail else ''}")
    if not ok:
        FAILED.append(name)


def _settle(mark: int) -> None:
    """Dưới pytest mỗi bài phải tự ĐỎ; chạy kiểu script thì `main` gom lại một lần."""
    assert len(FAILED) == mark, "ĐỎ: " + " · ".join(FAILED[mark:])


def demo_image() -> np.ndarray:
    files = sorted(glob.glob(str(DEMO / "*.JPG")) + glob.glob(str(DEMO / "*.jpg")))
    if not files:
        return np.abs(np.random.default_rng(7).normal(0.5, 0.15, (H, W, 3))).astype(np.float32)
    return core.to_float(cv2.resize(core.imread(files[0]), (W, H), interpolation=cv2.INTER_AREA))


def line(mode, radius, x0, y0, x1, y1, spacing=0.45, w=W, h=H, **kw):
    """Nét kéo thẳng với mật độ chấm ĐÚNG như lớp bắt nét phát ra (`Spacing` × bán kính)."""
    step = spacing * radius * max(w, h)
    n = max(1, int(np.hypot((x1 - x0) * w, (y1 - y0) * h) / step))
    pts = [c for k in range(n + 1) for c in (x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n)]
    return liquify.LiquifyStroke(mode=mode, radius=radius, points=pts, **kw)


def hold(mode, radius, x, y, stamps, **kw):
    return liquify.LiquifyStroke(mode=mode, radius=radius, points=[x, y] * stamps, **kw)


def lmap(strokes, shape=(H, W)):
    liquify._FIELD_MEMO.clear()
    return reshape.liquify_map(shape, liquify.LiquifyParams(strokes=list(strokes)))


def disp(strokes, shape=(H, W)) -> np.ndarray:
    """|ánh xạ − đồng nhất| từng pixel. Toàn 0 nếu không có ánh xạ."""
    m = lmap(strokes, shape)
    h, w = shape
    if m is None:
        return np.zeros((h, w), np.float32)
    return np.hypot(m[0] - np.arange(w, dtype=np.float32)[None, :],
                    m[1] - np.arange(h, dtype=np.float32)[:, None])


def negdet(m) -> tuple[int, float]:
    """Số pixel Jacobian < 0 và det nhỏ nhất. (< 0 chứ không ≤ 0: ép sát tường cho det → 0⁺ là
    hành vi ĐÚNG của dòng chảy bị chặn; lật dấu mới là lưới tự cắt.)"""
    mx, my = m
    det = (np.diff(mx, axis=1)[:-1] * np.diff(my, axis=0)[:, :-1]
           - np.diff(mx, axis=0)[:, :-1] * np.diff(my, axis=1)[:-1])
    return int((det < 0).sum()), float(det.min())


def negdet_luoi(strokes, shape=(H, W)) -> tuple[int, float]:
    """
    Như `negdet` nhưng đo ánh xạ Ở CHÍNH LƯỚI TÍCH PHÂN — nơi cái nón làm việc — thay vì ở cỡ ảnh.

    Vì sao cần cả hai: khi nét bị ép sát tường tới mức det → 0⁺ (đúng hành vi mong muốn), phép
    phóng song tuyến lên cỡ ảnh của `reshape.liquify_map` làm vài ô ở mối nối lật dấu một lượng
    cỡ 1e-3. Đấy là giới hạn ĐÃ BIẾT, ĐÃ GHI ở `liquify.GUARD_SLOPE`, không phải lưới tự cắt —
    và phân biệt được hai thứ ấy là điều kiện để bài «nhiều kỷ» nói đúng cái nó định nói.

    Dựng lại ĐÚNG mấy dòng của `reshape.liquify_map`, kể cả luật tự tăng số bước tích phân.
    """
    liquify._FIELD_MEMO.clear()
    v = liquify.coarse_velocity(shape, liquify.LiquifyParams(strokes=list(strokes)))
    if v is None:
        return 0, 1.0
    h, w = shape
    ih, iw = liquify.integrate_dims(shape)
    vx = cv2.resize(v[0], (iw, ih), interpolation=cv2.INTER_CUBIC) * np.float32(iw / float(w))
    vy = cv2.resize(v[1], (iw, ih), interpolation=cv2.INTER_CUBIC) * np.float32(ih / float(h))
    steps = int(liquify.INTEGRATE_STEPS)
    vmax = float(np.hypot(vx, vy).max())
    while (steps < liquify.INTEGRATE_STEPS_MAX
           and vmax / float(1 << steps) > liquify.INTEGRATE_MAX_STEP):
        steps += 1
    ux, uy = reshape._integrate_velocity(-vx, -vy, steps=steps)
    return negdet((ux + np.arange(iw, dtype=np.float32)[None, :],
                   uy + np.arange(ih, dtype=np.float32)[:, None]))


# Mắt PHẢI của người mẫu trong ảnh demo đầu tiên (1067×1600): tâm ≈ (0.361, 0.406).
EYE = (0.361, 0.406)
FREEZE_EYE = line("freeze", 0.035, 0.31, 0.405, 0.42, 0.410)
PUSH_UP = line("push", 0.10, 0.36, 0.55, 0.36, 0.38, strength=100)


def eye_core(frac: float = 0.4) -> np.ndarray:
    """Mặt nạ lõi vệt băng trên mắt: cách trục nét ≤ `frac`·r. Lõi băng thật rộng 0.71·r ở hai
    đầu nét (một dấu đơn) và ~0.8·r dọc thân; «đúng 0» còn phải trừ một ô lưới tích phân (8 px)
    cho phép phóng song tuyến. 0.4·r = 22 px đứng trong phần được bảo đảm với biên 9 px."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    x0, y0, x1, y1 = 0.31 * W, 0.405 * H, 0.42 * W, 0.410 * H
    t = np.clip(((xx - x0) * (x1 - x0) + (yy - y0) * (y1 - y0))
                / ((x1 - x0) ** 2 + (y1 - y0) ** 2), 0.0, 1.0)
    return np.hypot(xx - (x0 + t * (x1 - x0)), yy - (y0 + t * (y1 - y0))) <= frac * 0.035 * L


# =================================================================================================
def test_freeze_holds_exactly() -> None:
    print("\nBĂNG · vùng băng đứng yên ĐÚNG 0, ảnh trong lõi trùng từng bit")
    mark = len(FAILED)
    img = demo_image()
    core_m = eye_core()

    d0 = disp([PUSH_UP])
    check("chứng đối chiếu · không băng thì chính con mắt trôi xa", float(d0[core_m].max()) > 20.0,
          f"trôi tối đa {d0[core_m].max():.1f} px trong lõi")

    d1 = disp([FREEZE_EYE, PUSH_UP])
    check("có băng · ánh xạ trong lõi bằng ĐÚNG đồng nhất", float(d1[core_m].max()) == 0.0,
          f"trôi tối đa {d1[core_m].max():.6f} px trên {int(core_m.sum())} pixel")
    check("có băng · ngoài vùng băng nét đẩy VẪN ăn", float(d1.max()) > 20.0,
          f"trôi tối đa toàn khung {d1.max():.1f} px")

    liquify._FIELD_MEMO.clear()
    out = reshape.liquify_warp(img, liquify.LiquifyParams(strokes=[FREEZE_EYE, PUSH_UP]))
    check("có băng · pixel ảnh trong lõi trùng TỪNG BIT ảnh vào",
          bool(np.array_equal(out[core_m], img[core_m])))
    check("phép đo có nhạy · ảnh ngoài lõi đổi thật", float(np.abs(out - img).max()) * 255 > 5.0)

    # `strength` của nét canh KHÔNG được đọc — kể cả 0 (khác `erase`, nơi 0 là «không làm gì»).
    fz0 = liquify.LiquifyStroke(mode="freeze", radius=0.035, strength=0.0,
                                points=list(FREEZE_EYE.points))
    check("nét băng strength = 0 vẫn đóng băng trọn",
          float(disp([fz0, PUSH_UP])[core_m].max()) == 0.0)
    _settle(mark)


def test_freeze_no_folds() -> None:
    print("\nBĂNG · đẩy vào / men theo / chéo qua tường băng — 0 pixel Jacobian < 0")
    mark = len(FAILED)
    walls = {
        "tường mảnh 0.015": ([line("freeze", 0.015, 0.5, 0.30, 0.5, 0.70)], 0.015),
        "tường 0.04": ([line("freeze", 0.04, 0.5, 0.30, 0.5, 0.70)], 0.04),
        "chấm băng 0.02": ([hold("freeze", 0.02, 0.5, 0.5, 1)], 0.02),
    }
    total, bad, worst = 0, [], 1.0
    for wname, (wall, rf) in walls.items():
        geos = {"xuyên": (0.30, 0.5, 0.70, 0.5),
                "men": (0.5 - rf - 0.03, 0.35, 0.5 - rf - 0.03, 0.65),
                "chéo": (0.35, 0.40, 0.65, 0.60)}
        for mode in liquify.ADDITIVE_MODES:
            for r in (0.03, 0.08):
                for strength in (100, -100):
                    for gname, g in geos.items():
                        n, dmin = negdet(lmap(wall + [line(mode, r, *g, strength=strength)]))
                        total += 1
                        worst = min(worst, dmin)
                        if n:
                            bad.append(f"{wname}/{mode}{strength:+d}/r{r}/{gname}: {n}px")
    check(f"{total} ca nét MỘT LƯỢT ở ±100 — 0 ca có pixel gấp", not bad,
          (" · ".join(bad[:6]) if bad else f"det nhỏ nhất {worst:.4f}"))

    # Giữ yên tới trần biên độ, sát tường. `twirl` giữ yên KHÔNG nằm trong bài này — giới hạn đã
    # biết, có số, ghi ở `liquify.GUARD_SLOPE`.
    wall = [line("freeze", 0.04, 0.5, 0.30, 0.5, 0.70)]
    for mode in ("bloat", "pucker"):
        n, dmin = negdet(lmap(wall + [hold(mode, 0.08, 0.43, 0.5, 60, strength=100)]))
        check(f"{mode} giữ yên 60 dấu sát tường", n == 0, f"{n} pixel gấp · det min {dmin:.4f}")

    # NHIỀU KỶ, CÙNG MỘT TƯỜNG — lỗ của bản đầu (18/09). Nón khi ấy ghìm riêng từng «kỷ» (đoạn
    # giữa hai nét canh), nên n kỷ cộng lại tới n·κ·d ngay sát tường. Tô lại ĐÚNG vệt băng ấy rồi
    # lại kéo một nét `bloat` r 0.10 Amount 100 — toàn giá trị UI thường — đo được
    #     n = 3 →      2 pixel det < 0        n = 5 →  2 765 px (det −5.92)
    #     n = 8 → 23 692 pixel (det −33.95)
    # trong khi CÙNG 5 hay 8 nét `bloat` ấy với một nét băng duy nhất ra 0. Cả 180 ca ở trên lẫn
    # ma trận 872 ca đều đặt tường ở ĐẦU danh sách nên không ca nào chạm tới lỗ này.
    def wall_l():
        return line("freeze", 0.04, 0.5, 0.30, 0.5, 0.70)

    def warp_l():
        return line("bloat", 0.10, 0.40, 0.45, 0.44, 0.55, strength=100)

    for n in (3, 5, 8):
        cnt, dmin = negdet(lmap([s for _ in range(n) for s in (wall_l(), warp_l())]))
        check(f"{n} nét băng XEN {n} nét nắn vào cùng một tường", cnt == 0,
              f"{cnt} pixel gấp · det min {dmin:.4f}")
    for n in (5, 8):
        # ĐỐI CHỨNG DƯƠNG của chính ba bài trên: mốc «đúng ra phải bằng thế này».
        cnt, dmin = negdet(lmap([wall_l()] + [warp_l() for _ in range(n)]))
        check(f"đối chiếu · MỘT nét băng + {n} nét nắn", cnt == 0,
              f"{cnt} pixel gấp · det min {dmin:.4f}")
    # Biến thể GIỮ YÊN, đo ở CẢ khổ bản xuất: bản đầu sạch ở preview mà gấp ở bản xuất (nón làm
    # việc trên lưới tích phân, mà lưới ấy mịn theo khổ ảnh) — một lỗi chỉ hiện ra sau khi xuất.
    held = [s for _ in range(4)
            for s in (wall_l(), hold("bloat", 0.10, 0.44, 0.50, 15, strength=100))]
    for (hh, ww) in ((1600, 1067), (8192, 5464)):
        cnt, dmin = negdet(lmap(held, (hh, ww)))
        check(f"4 kỷ giữ yên sát tường, khổ {ww}×{hh}", cnt == 0,
              f"{cnt} pixel gấp · det min {dmin:.4f}")

    # VÒNG BĂNG → NẮN → RÃ MỘT LỖ → NẮN, bốn lượt — người dùng rã một chỗ, sửa, rồi đóng lại.
    # Đây là bài chặn đúng cái cám dỗ «cho nét vẽ giữa hai nét canh cũng được miễn nón»: miễn như
    # thế thì mỗi vòng lại dồn thêm một nét không ai ghìm vào ngăn «nhả» — xem khối «ĐƯỜNG GIỮA ĐÃ
    # THỬ VÀ ĐÃ BỎ» ở `liquify._Guarded`.
    #
    # ĐO Ở HAI CHỖ, VÌ CÔNG THỨC NÀY ÉP VẬT CHẤT TỚI ĐÁY. Tám nét `bloat` dồn vào một cái lỗ vây
    # quanh bởi băng: nón làm đúng việc của nó và nén dòng chảy tới det = +5e-5 trên lưới tích
    # phân — tức gần như bằng 0, mà bằng 0 là hành vi ĐÚNG («không thể dời 75 px vật chất vào một
    # khe 20 px», `liquify.GUARD_SLOPE`). Ở ngay đó thì phép phóng song tuyến lên cỡ ảnh lật dấu
    # vài ô: 32 px ở 1.7 MP · 318 ở 6.8 MP · 11 028 ở 44.8 MP, det min −0.002…−0.005. Đó là GIỚI
    # HẠN ĐÃ GHI ở `GUARD_SLOPE`, không phải lưới tự cắt — nên bài này chốt hai điều khác nhau:
    #
    #   lưới tích phân (nơi nón làm việc)   phải SẠCH tuyệt đối
    #   ánh xạ cỡ ảnh                       det min > −0.01, tức không có nếp gấp THẬT
    #
    # Cả hai đều bắt được cái lỗi nó sinh ra để canh: bản đầu (nón ghìm riêng từng kỷ) ra 29 783
    # pixel · det min −34.08, đường-giữa-đã-bỏ ra 2 764 pixel · det min −0.43 — hơn ngưỡng −0.01
    # lần lượt 3 400 lần và 43 lần.
    cycle = []
    for _ in range(4):
        cycle += [wall_l(), warp_l(), hold("thaw", 0.06, 0.5, 0.5, 1), warp_l()]
    cnt_g, dmin_g = negdet_luoi(cycle)
    check("4 vòng băng → nắn → rã → nắn · LƯỚI TÍCH PHÂN sạch", cnt_g == 0,
          f"{cnt_g} ô gấp · det min {dmin_g:+.5f}")
    cnt, dmin = negdet(lmap(cycle))
    check("4 vòng băng → nắn → rã → nắn · ánh xạ cỡ ảnh không gấp THẬT", dmin > -0.01,
          f"det min {dmin:+.5f} · {cnt} pixel dưới 0 (phóng song tuyến, xem ghi chú)")

    # CHỨNG ĐỐI CHIẾU cho chính phép đếm: một ánh xạ cố ý gấp phải bị bắt.
    mx = np.tile(np.arange(64, dtype=np.float32)[None, :], (64, 1))
    my = np.tile(np.arange(64, dtype=np.float32)[:, None], (1, 64))
    mx[:, 30:34] = mx[:, 30:34][:, ::-1]
    check("chứng đối chiếu · ánh xạ cố ý gấp thì bị đếm", negdet((mx, my))[0] > 0)
    _settle(mark)


def test_freeze_order() -> None:
    print("\nBĂNG · thứ tự danh sách có nghĩa")
    mark = len(FAILED)
    core_m = eye_core()

    a = lmap([PUSH_UP])
    b = lmap([PUSH_UP, FREEZE_EYE])
    check("nét đứng TRƯỚC băng giữ nguyên tác dụng, từng bit",
          bool(np.array_equal(a[0], b[0]) and np.array_equal(a[1], b[1])))

    # Băng → đẩy → băng chỗ KHÁC: nét đẩy ở giữa vẫn bị vùng băng ĐẦU chặn, không bị vùng sau chặn.
    later = line("freeze", 0.05, 0.30, 0.50, 0.42, 0.50)
    d = disp([FREEZE_EYE, PUSH_UP, later])
    d_ref = disp([FREEZE_EYE, PUSH_UP])
    check("băng thêm SAU nét đẩy không đổi nét đẩy ấy", float(np.abs(d - d_ref).max()) == 0.0)

    # Tẩy không với được vào vùng băng: đẩy → băng lên mắt → tẩy cả vùng. Đo trên VẬN TỐC chứ
    # không trên ánh xạ: phần lệch của một điểm là tích phân vận tốc dọc ĐƯỜNG ĐI của nó, mà
    # đường đi ấy chạy ra ngoài lõi — nơi nét tẩy được phép xoá.
    def speed(strokes):
        liquify._FIELD_MEMO.clear()
        v = liquify.velocity((H, W), liquify.LiquifyParams(strokes=list(strokes)))
        return np.zeros((H, W), np.float32) if v is None else np.hypot(v[0], v[1])

    wipe = hold("erase", 0.20, EYE[0], EYE[1], 30, strength=100)
    base, gone, kept = speed([PUSH_UP]), speed([PUSH_UP, wipe]), speed([PUSH_UP, FREEZE_EYE, wipe])
    check("chứng đối chiếu · không băng thì tẩy xoá sạch vận tốc trong lõi",
          float(gone[core_m].max()) < 0.02 * float(base[core_m].max()),
          f"{base[core_m].max():.1f} → {gone[core_m].max():.2f} px")
    check("có băng · tẩy KHÔNG đụng được phần nắn nằm trong lõi băng",
          float(np.abs(kept[core_m] - base[core_m]).max()) < 0.02 * float(base[core_m].max()),
          f"lệch tối đa {np.abs(kept[core_m] - base[core_m]).max():.3f} px so với chưa tẩy")
    check("có băng · NGOÀI vùng băng thì tẩy vẫn ăn",
          float(kept[int(0.52 * H), int(0.36 * W)]) < 0.02 * float(base[int(0.52 * H), int(0.36 * W)]),
          f"{base[int(0.52 * H), int(0.36 * W)]:.1f} → {kept[int(0.52 * H), int(0.36 * W)]:.2f} px")
    _settle(mark)


def test_thaw_half() -> None:
    print("\nRÃ BĂNG · rã một nửa thì nửa ấy nắn lại được, nửa kia vẫn đúng 0")
    mark = len(FAILED)
    yy, xx = np.mgrid[0:H, 0:W]
    core_m = eye_core()
    left = core_m & (xx < 0.335 * W)            # nửa TRÁI: vẫn băng
    right = core_m & (xx > 0.395 * W)           # nửa PHẢI: bị rã
    thaw = hold("thaw", 0.04, 0.42, 0.41, 1)
    d = disp([FREEZE_EYE, PUSH_UP, thaw, PUSH_UP])
    check("nửa còn băng vẫn lệch ĐÚNG 0 sau hai lượt đẩy", float(d[left].max()) == 0.0,
          f"{int(left.sum())} pixel · tối đa {d[left].max():.6f} px")
    check("nửa đã rã trôi theo lượt đẩy THỨ HAI", float(d[right].max()) > 5.0,
          f"trôi tối đa {d[right].max():.1f} px")
    n, dmin = negdet(lmap([FREEZE_EYE, PUSH_UP, thaw, PUSH_UP]))
    check("băng → đẩy → rã → đẩy: 0 pixel gấp", n == 0, f"{n} pixel · det min {dmin:.4f}")

    # Rã khi chưa có gì để rã = không có gì xảy ra.
    a, b = lmap([PUSH_UP]), lmap([thaw, PUSH_UP])
    check("rã băng khi chưa hề có băng — nét sau nó ra đúng từng bit",
          bool(np.array_equal(a[0], b[0]) and np.array_equal(a[1], b[1])))
    _settle(mark)


def test_guard_only_is_identity() -> None:
    print("\nBĂNG · chỉ có nét canh = không đổi một bit, không đi qua remap")
    mark = len(FAILED)
    img = demo_image()
    p = liquify.LiquifyParams(strokes=[FREEZE_EYE, hold("thaw", 0.04, 0.42, 0.41, 1)])
    check("touched() = False", liquify.touched(p) is False)
    check("liquify_map trả None", lmap(p.strokes) is None)
    check("liquify_warp trả về CHÍNH đối tượng ảnh vào", reshape.liquify_warp(img, p) is img)
    # Băng kín cả nét đẩy → trường toàn 0 → cũng phải trả lại chính ảnh vào, không remap.
    allf = line("freeze", 0.25, 0.1, 0.5, 0.9, 0.5)
    small = line("push", 0.03, 0.45, 0.5, 0.55, 0.5, strength=100)
    liquify._FIELD_MEMO.clear()
    check("băng kín nét đẩy → trả về CHÍNH đối tượng ảnh vào",
          reshape.liquify_warp(img, liquify.LiquifyParams(strokes=[allf, small])) is img)
    # Khế ước lược đồ: nét canh là GIÁ TRỊ mới của `mode`, không phải trường mới — vân tay lược
    # đồ `pipeline` ('f740d85916a8') vì thế đứng nguyên; ở đây chốt danh sách trường.
    import dataclasses
    from retouch import params as P
    rp = P.RetouchParams.from_dict({"liquify": {"strokes": [
        {"mode": "freeze", "radius": 0.035, "strength": 100, "enabled": True,
         "points": [0.31, 0.405, 0.42, 0.41], "reverse": False, "spacing": 0.45, "flow": 0},
        {"mode": "thaw", "radius": 0.04, "strength": 100, "enabled": True,
         "points": [0.42, 0.41, 0.42, 0.41], "reverse": False, "spacing": 0.45, "flow": 0}]}})
    check("mở lại từ JSON: nét canh về đúng LiquifyStroke, đúng kiểu, đúng thứ tự",
          [type(x).__name__ + ":" + x.mode for x in rp.liquify.strokes]
          == ["LiquifyStroke:freeze", "LiquifyStroke:thaw"])
    check("LiquifyStroke không thêm trường nào",
          [f.name for f in dataclasses.fields(liquify.LiquifyStroke)]
          == ["mode", "radius", "strength", "enabled", "points", "reverse", "spacing", "flow"])
    _settle(mark)


def test_freeze_is_local() -> None:
    print("\nBĂNG · băng ở góc này không làm đổi nét ở góc kia")
    mark = len(FAILED)
    far = line("push", 0.06, 0.55, 0.85, 0.80, 0.85, strength=100)
    a, b = lmap([far]), lmap([FREEZE_EYE, far])
    dmax = max(float(np.abs(a[0] - b[0]).max()), float(np.abs(a[1] - b[1]).max()))
    check("nét xa vùng băng lệch < 0.01 px so với khi không có băng", dmax < 0.01,
          f"lệch tối đa {dmax:.6f} px")
    near = lmap([FREEZE_EYE, PUSH_UP])
    dnear = float(np.abs(near[1] - lmap([PUSH_UP])[1]).max())
    check("chứng đối chiếu · nét SÁT vùng băng thì đổi thật", dnear > 5.0, f"{dnear:.1f} px")
    _settle(mark)


def test_freeze_resolution_invariance() -> None:
    print("\nBĂNG · preview và bản xuất cùng một vùng băng, cùng một biến dạng")
    mark = len(FAILED)
    got = {}
    for (h, w) in ((1600, 1067), (3200, 2134), (4800, 3201)):
        fz = line("freeze", 0.035, 0.31, 0.405, 0.42, 0.410, w=w, h=h)
        pu = line("push", 0.10, 0.36, 0.55, 0.36, 0.38, w=w, h=h, strength=100)
        d = disp([fz, pu], (h, w)) / (0.10 * max(w, h))          # theo BÁN KÍNH cọ đẩy
        got[(h, w)] = cv2.resize(d, (W, H), interpolation=cv2.INTER_AREA)
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        x0, y0, x1, y1 = 0.31 * w, 0.405 * h, 0.42 * w, 0.410 * h
        t = np.clip(((xx - x0) * (x1 - x0) + (yy - y0) * (y1 - y0))
                    / ((x1 - x0) ** 2 + (y1 - y0) ** 2), 0.0, 1.0)
        core_m = np.hypot(xx - (x0 + t * (x1 - x0)), yy - (y0 + t * (y1 - y0))) \
            <= 0.4 * 0.035 * max(w, h)
        check(f"{w}×{h} · lõi băng lệch đúng 0", float(d[core_m].max()) == 0.0,
              f"{int(core_m.sum())} pixel")
    ref = got[(1600, 1067)]
    for k, v in got.items():
        if k == (1600, 1067):
            continue
        # Mốc: KHÔNG băng thì hai khổ vốn đã lệch nhau 0.007·r (1.1 px ở khổ 1600). Có băng đo
        # được 0.011–0.012·r nhờ lưới băng 800 ô (`liquify.GUARD_CELLS`); canh thẳng trên lưới
        # tích phân thì là 0.056·r = 9 px — ngưỡng 0.02·r bắt đúng lần thoái lui đó.
        e = float(np.abs(v - ref).max())
        check(f"{k[1]}×{k[0]} so với 1067×1600 · lệch biến dạng < 0.02·r", e < 0.02,
              f"lệch tối đa {e:.4f}·r = {e * 160:.2f} px ở khổ 1600")
    _settle(mark)


def main() -> int:
    print("=" * 95)
    print(f"BỘ KIỂM LIQUIFY · ĐÓNG BĂNG / RÃ BĂNG   (engine: {ROOT})")
    print("=" * 95)
    for fn in (test_freeze_holds_exactly, test_freeze_no_folds, test_freeze_order,
               test_thaw_half, test_guard_only_is_identity, test_freeze_is_local,
               test_freeze_resolution_invariance):
        try:
            fn()
        except AssertionError:
            pass                                  # đã nằm trong FAILED
    print("\n" + "=" * 95)
    if FAILED:
        print(f"ĐỎ {len(FAILED)} mục: " + " · ".join(FAILED))
        return 1
    print("XANH toàn bộ")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
