"""
Bộ kiểm cho HEALING (`healing.py`) và LIQUIFY (`liquify.py` + `reshape.liquify_*`).

=================================================================================================
BA CÂU HỎI, VÀ VÌ SAO ĐÚNG BA CÂU NÀY
=================================================================================================
1 · PHÉP ĐO CÓ NHẠY KHÔNG.  Kiểm tra đầu tiên của mọi mục dưới đây là "đổi đầu vào thì đầu ra có
    đổi không", TRƯỚC khi tin bất cứ con số 0 nào. Repo này đã trả giá hai lần trong một ngày cho
    đúng lỗi ngược lại: đo ra 0.0000 ở mọi giá trị rồi suýt kết luận là núm vô hiệu, trong khi
    chính phép đo hỏng.

2 · KHÔNG ĐỔI THÌ KHÔNG ĐƯỢC ĐỔI MỘT BIT.  Preset rỗng phải trả về CHÍNH đối tượng ảnh vào, và
    vùng ngoài mảnh cắt phải lệch đúng 0.0000/255. Đây là điều kiện để mọi baseline corpus đã
    duyệt còn giá trị sau khi thêm hai module này.

3 · THE MESH MUST NOT SELF-INTERSECT.  Liquify deliberately has no anatomical guard (Boss decision E3
    in §M1 of `docs/BAY-RETOUCH.md`) but must NOT produce garbage pixels. Its first version folded
    7 766 pixels on one strong bloat stroke — because bicubic upsampling overshoots, not because of
    the amplitude. The test below pins that.

=================================================================================================
CHẠY
=================================================================================================
    engine/.venv/bin/python tests/test_liquify_healing.py
Không phụ thuộc pytest — venv của engine không cài, và một bộ kiểm không chạy được là một bộ
kiểm không tồn tại.
"""
from __future__ import annotations

import glob
import sys
import time
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from retouch import core, healing, inpaint_lama, liquify, reshape   # noqa: E402

DEMO = Path(__file__).resolve().parent.parent.parent / "Demo" / "Ảnh Raw demo"
W, H = 1067, 1600

FAILED: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  [{'xanh' if ok else 'ĐỎ '}] {name}{('  — ' + detail) if detail else ''}")
    if not ok:
        FAILED.append(name)


def demo_image() -> np.ndarray:
    files = sorted(glob.glob(str(DEMO / "*.JPG")) + glob.glob(str(DEMO / "*.jpg")))
    if not files:
        return np.abs(np.random.default_rng(7).normal(0.5, 0.15, (H, W, 3))).astype(np.float32)
    return core.to_float(cv2.resize(core.imread(files[0]), (W, H), interpolation=cv2.INTER_AREA))


def line_stroke(cls, mode, radius, x0, y0, x1, y1, spacing=0.45, **kw):
    """Nét kéo thẳng với mật độ chấm ĐÚNG như lớp bắt nét phát ra (`Spacing` × bán kính)."""
    step = spacing * radius * max(W, H)
    n = max(1, int(np.hypot((x1 - x0) * W, (y1 - y0) * H) / step))
    pts = [c for k in range(n + 1)
           for c in (x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n)]
    if cls is liquify.LiquifyStroke:
        kw.setdefault("spacing", spacing)
    return cls(mode=mode, radius=radius, points=pts, **kw)


def hold_stroke(mode, radius, x, y, stamps, **kw):
    """
    Nét GIỮ YÊN MỘT CHỖ — đúng thứ thanh `Flow` phát ra: `stamps` chấm TRÙNG TOẠ ĐỘ.

    Đây là toàn bộ cơ chế của `Flow` nhìn từ phía engine. Không có tham số `flow` nào được đọc;
    giữ chuột lâu hơn nghĩa là danh sách chấm dài hơn, và trường cứ thế cộng lên.
    """
    return liquify.LiquifyStroke(mode=mode, radius=radius, points=[x, y] * stamps, **kw)


def amp(p) -> float:
    """Biên độ lớn nhất của trường Liquify, pixel. 0 nếu không có trường."""
    liquify._FIELD_MEMO.clear()
    v = liquify.velocity((H, W), p)
    return 0.0 if v is None else float(np.hypot(v[0], v[1]).max())


def folds(mx: np.ndarray, my: np.ndarray) -> tuple[int, float]:
    """Số pixel Jacobian ≤ 0 và det nhỏ nhất — lưới tự cắt ở đâu thì det đổi dấu ở đó."""
    jxx = np.diff(mx, axis=1)[:-1]
    jxy = np.diff(mx, axis=0)[:, :-1]
    jyx = np.diff(my, axis=1)[:-1]
    jyy = np.diff(my, axis=0)[:, :-1]
    det = jxx * jyy - jxy * jyx
    return int((det <= 0).sum()), float(det.min())


# =================================================================================================
def test_liquify_sensitivity() -> None:
    print("\nLIQUIFY · phép đo có nhạy không")
    rlong = 0.05 * max(W, H)
    seen = []
    for s in (0, 1, 10, 50, 100):
        p = liquify.LiquifyParams(strokes=[
            line_stroke(liquify.LiquifyStroke, "push", 0.05, 0.40, 0.50, 0.60, 0.50, strength=s)])
        liquify._FIELD_MEMO.clear()
        v = liquify.velocity((H, W), p)
        seen.append(0.0 if v is None else float(np.hypot(v[0], v[1]).max()))
    check("strength 0 không sinh trường", seen[0] == 0.0)
    check("mỗi nấc strength cho một biên độ KHÁC nhau",
          len(set(round(x, 4) for x in seen[1:])) == 4,
          " · ".join(f"{s}→{x:.2f}px" for s, x in zip((1, 10, 50, 100), seen[1:])))
    check("biên độ tuyến tính theo strength",
          abs(seen[4] / max(seen[2], 1e-9) - 10.0) < 0.05,
          f"100/10 = {seen[4] / max(seen[2], 1e-9):.3f} (mong đợi 10)")
    check("push hết cỡ dịch khoảng nửa bán kính cọ",
          0.4 < seen[4] / rlong < 0.8, f"{seen[4] / rlong:.3f}·r")


def test_liquify_modes() -> None:
    print("\nLIQUIFY · năm kiểu CỘNG đều sống, và mỗi kiểu khác nhau")
    fields = {}
    for mode in liquify.ADDITIVE_MODES:
        p = liquify.LiquifyParams(strokes=[
            line_stroke(liquify.LiquifyStroke, mode, 0.05, 0.40, 0.50, 0.60, 0.50, strength=80)])
        liquify._FIELD_MEMO.clear()
        v = liquify.velocity((H, W), p)
        fields[mode] = None if v is None else (v[0].copy(), v[1].copy())
        check(f"{mode} sinh trường", fields[mode] is not None)
    for a, b in (("push", "bloat"), ("push", "twirl"), ("bloat", "twirl"),
                 ("bloat", "pucker"), ("twirl", "twirl_ccw")):
        d = float(np.abs(fields[a][0] - fields[b][0]).max()
                  + np.abs(fields[a][1] - fields[b][1]).max())
        check(f"{a} khác {b}", d > 1.0, f"max|Δ| = {d:.2f} px")

    # HAI KIỂU MỚI PHẢI LÀ HƯỚNG NGƯỢC CHÍNH XÁC của hai kiểu cũ — nếu không thì cái nút "Co"
    # trên bảng điều khiển đang làm một việc thứ ba mà không ai biết là việc gì.
    for a, b in (("bloat", "pucker"), ("twirl", "twirl_ccw")):
        opposite = float(np.abs(fields[a][0] + fields[b][0]).max()
                         + np.abs(fields[a][1] + fields[b][1]).max())
        check(f"{b} là {a} lộn ngược, từng pixel", opposite < 1e-3,
              f"|v({a}) + v({b})| max = {opposite:.2e}")

    # CÔNG TẮC ĐẢO CHIỀU. Phải đảo được CẢ NĂM kiểu, kể cả `push` (đẩy ngược hướng tay kéo).
    for mode in liquify.ADDITIVE_MODES:
        fwd = liquify.LiquifyParams(strokes=[
            line_stroke(liquify.LiquifyStroke, mode, 0.05, 0.40, 0.50, 0.60, 0.50, strength=80)])
        rev = liquify.LiquifyParams(strokes=[
            line_stroke(liquify.LiquifyStroke, mode, 0.05, 0.40, 0.50, 0.60, 0.50,
                        strength=80, reverse=True)])
        liquify._FIELD_MEMO.clear()
        a = liquify.velocity((H, W), fwd)
        liquify._FIELD_MEMO.clear()
        b = liquify.velocity((H, W), rev)
        opposite = float(np.abs(a[0] + b[0]).max() + np.abs(a[1] + b[1]).max())
        check(f"{mode} · công tắc Reverse lộn đúng hướng", opposite < 1e-3,
              f"|v + v_rev| max = {opposite:.2e}")

    # BẢN CŨ VẪN ĐỌC ĐƯỢC. Preset lưu trước hôm nay ghi "bloat −80" nghĩa là co; nếu bản mới
    # đọc nó thành phồng thì mọi ảnh đã duyệt bị đổi hình mà không ai chạm vào.
    liquify._FIELD_MEMO.clear()
    old = liquify.velocity((H, W), liquify.LiquifyParams(strokes=[
        liquify.LiquifyStroke("bloat", 0.05, -80, True, [0.5, 0.5])]))
    liquify._FIELD_MEMO.clear()
    new = liquify.velocity((H, W), liquify.LiquifyParams(strokes=[
        liquify.LiquifyStroke("pucker", 0.05, 80, True, [0.5, 0.5])]))
    d = float(np.abs(old[0] - new[0]).max() + np.abs(old[1] - new[1]).max())
    check("preset cũ «bloat −80» = «pucker +80» của bản mới, từng pixel", d < 1e-6,
          f"max|Δ| = {d:.2e} px")


def test_liquify_stroke_control() -> None:
    print("\nLIQUIFY · tắt / xoá RIÊNG một nét (§C3)")
    a = line_stroke(liquify.LiquifyStroke, "push", 0.05, 0.30, 0.40, 0.50, 0.40, strength=60)
    b = line_stroke(liquify.LiquifyStroke, "bloat", 0.06, 0.60, 0.60, 0.60, 0.60, strength=60)
    both = liquify.LiquifyParams(strokes=[a, b])
    liquify._FIELD_MEMO.clear()
    v_both = liquify.velocity((H, W), both)

    b_off = liquify.LiquifyStroke(b.mode, b.radius, b.strength, False, list(b.points))
    liquify._FIELD_MEMO.clear()
    v_off = liquify.velocity((H, W), liquify.LiquifyParams(strokes=[a, b_off]))
    liquify._FIELD_MEMO.clear()
    v_only_a = liquify.velocity((H, W), liquify.LiquifyParams(strokes=[a]))

    check("tắt nét 2 cho ra ĐÚNG trường của một mình nét 1",
          float(np.abs(v_off[0] - v_only_a[0]).max()) == 0.0)
    check("và trường đó KHÁC trường có cả hai nét",
          float(np.abs(v_both[0] - v_only_a[0]).max()) > 1.0)
    check("tắt hết thì không còn trường",
          liquify.velocity((H, W), liquify.LiquifyParams(strokes=[
              liquify.LiquifyStroke(a.mode, a.radius, a.strength, False, list(a.points))])) is None)


def test_liquify_resolution_invariance() -> None:
    print("\nLIQUIFY · cùng nét cho cùng kết quả ở mọi khổ (preview phải khớp bản xuất)")
    got = []
    for (h, w) in ((400, 267), (1600, 1067), (4800, 3201)):
        step = 0.45 * 0.05 * max(w, h)
        n = max(1, int(0.20 * w / step))
        pts = [c for k in range(n + 1) for c in (0.40 + 0.20 * k / n, 0.50)]
        p = liquify.LiquifyParams(strokes=[liquify.LiquifyStroke("push", 0.05, 100, True, pts)])
        liquify._FIELD_MEMO.clear()
        v = liquify.velocity((h, w), p)
        got.append(float(np.hypot(v[0], v[1]).max()) / (0.05 * max(w, h)))
    spread = max(got) - min(got)
    check("biên độ theo BÁN KÍNH CỌ giữ nguyên qua ba độ phân giải", spread < 0.03,
          " · ".join(f"{x:.4f}·r" for x in got) + f" (chênh {spread:.4f})")


def test_liquify_no_folds() -> None:
    print("\nLIQUIFY · lưới không tự cắt (0 pixel Jacobian ≤ 0)")
    for mode in liquify.ADDITIVE_MODES:
        for strength in (100, -100):
            for r in (0.03, 0.08, 0.15):
                p = liquify.LiquifyParams(strokes=[
                    line_stroke(liquify.LiquifyStroke, mode, r, 0.40, 0.50, 0.60, 0.50,
                                strength=strength)])
                liquify._FIELD_MEMO.clear()
                mx, my = reshape.liquify_map((H, W), p)
                n, dmin = folds(mx, my)
                check(f"{mode} {strength:+4} r={r}", n == 0, f"{n} pixel gấp · det min {dmin:.4f}")

    # HAI CHỖ MỚI CÓ THỂ SINH RA BIÊN ĐỘ NGOÀI DỰ TÍNH — kiểm riêng:
    #   · `Spacing` DÀY (0.10) nhồi gấp 4.5 lần số dấu vào cùng một đường kéo;
    #   · `Flow` giữ yên 60 dấu chồng lên nhau ở cùng một chỗ.
    # Cả hai đều KHÔNG bị chặn biên độ ở đâu cả (§E3 — tự do hoàn toàn), nên chỗ duy nhất giữ
    # lưới khỏi tự cắt là phép tích phân vận tốc. Đây là bài kiểm chứng minh nó đủ sức.
    dense = liquify.LiquifyParams(strokes=[
        line_stroke(liquify.LiquifyStroke, "push", 0.08, 0.30, 0.50, 0.70, 0.50,
                    spacing=0.10, strength=100)])
    liquify._FIELD_MEMO.clear()
    n, dmin = folds(*reshape.liquify_map((H, W), dense))
    check("Spacing 0.10 (dày gấp 4.5×) vẫn 0 pixel gấp", n == 0,
          f"{len(dense.strokes[0].points) // 2} dấu · {n} pixel gấp · det min {dmin:.4f}")

    held = liquify.LiquifyParams(strokes=[hold_stroke("bloat", 0.08, 0.5, 0.5, 60, strength=100)])
    liquify._FIELD_MEMO.clear()
    n, dmin = folds(*reshape.liquify_map((H, W), held))
    check("Flow giữ yên 60 dấu vẫn 0 pixel gấp", n == 0,
          f"{n} pixel gấp · det min {dmin:.4f}")


def test_liquify_ceiling() -> None:
    """
    TRẦN BIÊN ĐỘ — cái giữ cho `Flow` không biến ảnh thành pixel rác.

    Giữ chuột 200 nhịp là ~10 giây ở `Flow` 100. Không có trần thì `twirl` gấp lưới sau chưa đầy
    một giây. Bài kiểm này quét CẢ dải cỡ cọ vì cọ NHỎ hỏng trước — nó chỉ rộng vài ô lưới.
    """
    print("\nLIQUIFY · trần biên độ (giữ chuột 200 nhịp ở mọi cỡ cọ)")
    for mode in liquify.ADDITIVE_MODES:
        worst = (0, 1.0)
        for r in (0.01, 0.02, 0.04, 0.08, 0.15, 0.25):
            if mode == "push":
                s = line_stroke(liquify.LiquifyStroke, mode, r, 0.15, 0.50, 0.85, 0.50,
                                strength=100)
            else:
                s = hold_stroke(mode, r, 0.5, 0.5, 200, strength=100)
            liquify._FIELD_MEMO.clear()
            n, dmin = folds(*reshape.liquify_map((H, W), s and liquify.LiquifyParams(strokes=[s])))
            if n > worst[0]:
                worst = (n, dmin)
        check(f"{mode} · 6 cỡ cọ × 200 nhịp đều 0 pixel gấp", worst[0] == 0,
              f"{worst[0]} pixel gấp · det min {worst[1]:.4f}")

    # TRẦN PHẢI LÀ TRẦN THẬT: giữ lâu gấp bốn không được mạnh thêm.
    a = amp(liquify.LiquifyParams(strokes=[hold_stroke("twirl", 0.08, 0.5, 0.5, 50,
                                                       strength=100)]))
    b = amp(liquify.LiquifyParams(strokes=[hold_stroke("twirl", 0.08, 0.5, 0.5, 200,
                                                       strength=100)]))
    check("giữ 200 nhịp không mạnh hơn 50 nhịp — đã chạm trần", abs(a - b) < 1e-3,
          f"{a:.2f}px và {b:.2f}px")

    # VÀ TRẦN KHÔNG ĐƯỢC ĐỤNG TỚI NÉT THƯỜNG. Nét kéo hết cỡ đạt 0.49–0.60·r, trần thấp nhất là
    # 0.60·r — nên mọi preset đã lưu phải đi qua chỗ này KHÔNG ĐỔI MỘT BIT. Kiểm bằng cách nâng
    # trần lên vô cực rồi so từng pixel.
    saved = dict(liquify.MODE_MAX_DISP)
    worst = 0.0
    try:
        for mode in liquify.ADDITIVE_MODES:
            for r in (0.02, 0.05, 0.08, 0.15):
                p = liquify.LiquifyParams(strokes=[
                    line_stroke(liquify.LiquifyStroke, mode, r, 0.40, 0.50, 0.60, 0.50,
                                strength=100)])
                liquify._FIELD_MEMO.clear()
                v1 = liquify.velocity((H, W), p)
                liquify.MODE_MAX_DISP.update({k: 1e9 for k in liquify.MODE_MAX_DISP})
                liquify._FIELD_MEMO.clear()
                v2 = liquify.velocity((H, W), p)
                liquify.MODE_MAX_DISP.update(saved)
                worst = max(worst, float(np.abs(v1[0] - v2[0]).max()),
                            float(np.abs(v1[1] - v2[1]).max()))
    finally:
        liquify.MODE_MAX_DISP.update(saved)
        liquify._FIELD_MEMO.clear()
    check("nét kéo hết cỡ (5 kiểu × 4 cỡ cọ) KHÔNG bị trần chạm tới, từng bit",
          worst == 0.0, f"max|Δ| có-trần so với không-trần = {worst:.2e} px")


def test_liquify_flow() -> None:
    """
    FLOW — giữ yên một chỗ thì hiệu ứng CỨ TĂNG DẦN.

    Engine không có tham số `flow`; thanh trượt đó ở phía giao diện và nó nhả ra những dấu TRÙNG
    TOẠ ĐỘ theo nhịp đồng hồ khi tay còn giữ chuột. Nên bài kiểm này chính là hợp đồng giữa hai
    bên: "nhiều dấu ở cùng một chỗ" phải cho ra "mạnh hơn", đơn điệu, không bão hoà sớm.
    """
    print("\nLIQUIFY · Flow — giữ chuột lâu thì mạnh dần")
    got = [amp(liquify.LiquifyParams(strokes=[hold_stroke("bloat", 0.06, 0.5, 0.5, n,
                                                          strength=60)]))
           for n in (1, 2, 4, 8, 16)]
    check("mỗi nấc giữ lâu hơn cho biên độ LỚN HƠN nấc trước",
          all(got[i + 1] > got[i] * 1.05 for i in range(len(got) - 1)),
          " · ".join(f"{n} dấu→{x:.1f}px" for n, x in zip((1, 2, 4, 8, 16), got)))
    check("cộng dồn TUYẾN TÍNH theo số dấu (2 dấu = đúng 2× một dấu)",
          abs(got[1] / max(got[0], 1e-9) - 2.0) < 0.02,
          f"{got[1] / max(got[0], 1e-9):.4f}× (mong đợi 2)")
    # CHỨNG ĐỐI CHIẾU: `push` KHÔNG được tăng khi giữ yên — không di chuyển thì không miết.
    still = [amp(liquify.LiquifyParams(strokes=[hold_stroke("push", 0.06, 0.5, 0.5, n,
                                                            strength=60)]))
             for n in (1, 16)]
    check("chứng đối chiếu · push giữ yên KHÔNG đẩy gì (đúng như Photoshop)",
          still[0] == 0.0 and still[1] == 0.0, f"1 dấu {still[0]:.3f}px · 16 dấu {still[1]:.3f}px")


def test_liquify_spacing() -> None:
    """
    SPACING — khoảng cách hai dấu cọ trên đường kéo.

    Engine cũng không đọc trường `spacing`; nó đọc MẬT ĐỘ CHẤM, và đó là cùng một thông tin. Cái
    phải chứng minh ở đây là thanh trượt có tác dụng THẤY ĐƯỢC và tác dụng đó đi đúng chiều:
    thưa dấu → vệt kéo thành chuỗi bướu rời (đo bằng độ lệch chuẩn của |v| dọc trục nét).
    """
    print("\nLIQUIFY · Spacing — thưa dấu thì vệt kéo bị gợn")
    seen = []
    for sp in (0.15, 0.45, 0.90, 1.50):
        p = liquify.LiquifyParams(strokes=[
            line_stroke(liquify.LiquifyStroke, "push", 0.05, 0.25, 0.50, 0.75, 0.50,
                        spacing=sp, strength=100)])
        liquify._FIELD_MEMO.clear()
        v = liquify.velocity((H, W), p)
        prof = np.hypot(v[0], v[1])[H // 2, int(0.32 * W):int(0.68 * W)]
        seen.append(float(prof.std()))
    check("mỗi nấc Spacing cho một độ gợn KHÁC nhau",
          len(set(round(x, 3) for x in seen)) == 4,
          " · ".join(f"{sp}→{x:.2f}" for sp, x in zip((0.15, 0.45, 0.90, 1.50), seen)))
    check("thưa dần thì gợn tăng dần", all(seen[i + 1] > seen[i] for i in range(len(seen) - 1)))
    check("mật độ mặc định 0.45 gần như KHÔNG gợn", seen[1] < 0.05 * seen[3],
          f"{seen[1]:.2f} so với {seen[3]:.2f} ở Spacing 1.5")


def test_liquify_smooth() -> None:
    """
    LÀM MƯỢT — giảm ĐỘ GỢN CỦA TRƯỜNG, không làm mờ ảnh.

    Hai điều phải đúng cùng lúc, và điều thứ hai mới là chỗ dễ làm sai: nếu "làm mượt" đem đi làm
    mờ ảnh thì độ nét trong vùng cọ phải TỤT — nên bài kiểm đo độ nét trước/sau và đòi nó KHÔNG
    tụt. Nó không tụt vì đúng theo kiến trúc: module này chỉ đụng vào TRƯỜNG, ảnh vẫn được lấy
    mẫu đúng MỘT lần, và làm dịu trường thì chỗ bị giãn mạnh đỡ giãn đi, tức còn nét hơn.
    """
    print("\nLIQUIFY · làm mượt — bớt gợn, KHÔNG mờ ảnh")
    img = demo_image()
    # Nét đẩy vẽ THƯA DẤU cho ra một vệt gợn rõ — đúng ca người dùng sẽ muốn mượt lại.
    rough = line_stroke(liquify.LiquifyStroke, "push", 0.05, 0.25, 0.50, 0.75, 0.50,
                        spacing=1.50, strength=100)
    smooth = line_stroke(liquify.LiquifyStroke, "smooth", 0.05, 0.25, 0.50, 0.75, 0.50,
                         strength=100)

    def profile(p):
        liquify._FIELD_MEMO.clear()
        v = liquify.velocity((H, W), p)
        return np.hypot(v[0], v[1])[H // 2, int(0.32 * W):int(0.68 * W)]

    before = profile(liquify.LiquifyParams(strokes=[rough]))
    after = profile(liquify.LiquifyParams(strokes=[rough, smooth]))
    check("độ gợn của TRƯỜNG giảm", after.std() < before.std() * 0.35,
          f"{before.std():.2f} → {after.std():.2f} (còn {100 * after.std() / before.std():.1f}%)")
    check("nhưng biến dạng vẫn còn — mượt KHÔNG phải hoàn tác",
          after.mean() > before.mean() * 0.4,
          f"|v| trung bình {before.mean():.1f} → {after.mean():.1f}px "
          f"({100 * after.mean() / before.mean():.0f}%)")

    # ĐỘ NÉT TRONG VÙNG CỌ, đo trên ảnh thật. Vùng đo là dải cọ quét qua, cắt lề để không dính
    # phần ảnh ngoài vệt (chỗ đó hai bên giống hệt nhau và sẽ pha loãng số đo).
    y0, y1 = int(0.47 * H), int(0.53 * H)
    x0, x1 = int(0.32 * W), int(0.68 * W)

    def sharp(p):
        liquify._FIELD_MEMO.clear()
        out = reshape.liquify_warp(img, p)
        band = cv2.cvtColor(out[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY)
        return float(cv2.Laplacian(band, cv2.CV_32F).var())

    s_before = sharp(liquify.LiquifyParams(strokes=[rough]))
    s_after = sharp(liquify.LiquifyParams(strokes=[rough, smooth]))
    check("ĐỘ NÉT trong vùng cọ KHÔNG tụt (nếu tụt là đang làm mờ ảnh — sai)",
          s_after >= s_before * 0.98,
          f"{s_before:.6f} → {s_after:.6f} ({100 * s_after / s_before - 100:+.1f}%)")

    # CHỨNG ĐỐI CHIẾU · nếu ai đó lỡ đem `cv2.GaussianBlur` áp lên ẢNH thay vì lên TRƯỜNG thì số
    # trên phải sụp. Đây là con số của cái sai đó, để biết phép đo có nhạy không.
    liquify._FIELD_MEMO.clear()
    warped = reshape.liquify_warp(img, liquify.LiquifyParams(strokes=[rough]))
    blurred = warped.copy()
    blurred[y0:y1, x0:x1] = cv2.GaussianBlur(warped[y0:y1, x0:x1], (0, 0), 2.0)
    s_wrong = float(cv2.Laplacian(cv2.cvtColor(blurred[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY),
                                  cv2.CV_32F).var())
    check("chứng đối chiếu · phép đo BẮT được nếu làm mờ ảnh thật", s_wrong < s_before * 0.5,
          f"làm mờ ảnh cho {s_wrong:.6f} = {100 * s_wrong / s_before:.1f}% độ nét ban đầu")

    # Amount phải là một TRẦN thật, không phải công tắc hai nấc.
    steps = []
    for a in (25, 50, 75, 100):
        sm = line_stroke(liquify.LiquifyStroke, "smooth", 0.05, 0.25, 0.50, 0.75, 0.50,
                         strength=a)
        steps.append(float(profile(liquify.LiquifyParams(strokes=[rough, sm])).std()))
    check("Amount của làm mượt có bốn nấc KHÁC nhau, giảm dần",
          all(steps[i + 1] < steps[i] for i in range(len(steps) - 1)),
          " · ".join(f"{a}→{x:.2f}" for a, x in zip((25, 50, 75, 100), steps)))


def test_liquify_erase() -> None:
    """
    TẨY — trả vùng cọ về trạng thái CHƯA NẮN, cục bộ, biên mềm.

    Đo bằng KHOẢNG CÁCH TỚI ẢNH GỐC trong vùng cọ: tẩy đúng thì số đó phải tụt về gần 0. Đo cả
    NGOÀI vùng cọ để chứng minh nó cục bộ — phần nắn ở chỗ khác không được suy suyển.
    """
    print("\nLIQUIFY · tẩy — về lại ảnh chưa nắn, chỉ trong vùng cọ")
    img = demo_image()
    # Hai chỗ nắn cách xa nhau. Chỉ tẩy chỗ THỨ NHẤT.
    a = hold_stroke("bloat", 0.07, 0.32, 0.35, 3, strength=100)
    b = hold_stroke("bloat", 0.07, 0.68, 0.72, 3, strength=100)
    liquify._FIELD_MEMO.clear()
    warped = reshape.liquify_warp(img, liquify.LiquifyParams(strokes=[a, b]))

    def box(cx, cy, r=0.09):
        return (slice(int((cy - r) * H), int((cy + r) * H)),
                slice(int((cx - r) * W), int((cx + r) * W)))

    box_a, box_b = box(0.32, 0.35), box(0.68, 0.72)

    def dist(x, bx):
        return float(np.abs(x[bx] - img[bx]).mean()) * 255.0

    d_a0, d_b0 = dist(warped, box_a), dist(warped, box_b)
    check("phép đo có nhạy · hai chỗ nắn đều lệch xa ảnh gốc",
          d_a0 > 2.0 and d_b0 > 2.0, f"chỗ A {d_a0:.2f}/255 · chỗ B {d_b0:.2f}/255")

    rows = []
    for n in (1, 3, 10, 40):
        er = hold_stroke("erase", 0.10, 0.32, 0.35, n, strength=100)
        liquify._FIELD_MEMO.clear()
        out = reshape.liquify_warp(img, liquify.LiquifyParams(strokes=[a, b, er]))
        rows.append((n, dist(out, box_a), dist(out, box_b)))
    check("giữ cọ tẩy lâu dần → khoảng cách tới ảnh gốc giảm dần (hoặc đã sạch)",
          all(rows[i + 1][1] <= rows[i][1] for i in range(len(rows) - 1))
          and rows[1][1] < rows[0][1],
          " · ".join(f"{n} dấu→{d:.2f}/255" for n, d, _ in rows))
    check("tẩy kỹ trả vùng đó về gần đúng ảnh CHƯA NẮN",
          rows[-1][1] < d_a0 * 0.12,
          f"{d_a0:.2f}/255 → {rows[-1][1]:.2f}/255 (còn {100 * rows[-1][1] / d_a0:.1f}%)")
    check("chỗ nắn KHÁC không suy suyển — tẩy là việc CỤC BỘ",
          abs(rows[-1][2] - d_b0) < 0.01, f"chỗ B {d_b0:.2f} → {rows[-1][2]:.2f}/255")

    # Amount là TRẦN: tẩy 50 thì còn đúng một nửa dù rà bao nhiêu lượt.
    half = hold_stroke("erase", 0.10, 0.32, 0.35, 40, strength=50)
    liquify._FIELD_MEMO.clear()
    v_full = liquify.velocity((H, W), liquify.LiquifyParams(strokes=[a]))
    liquify._FIELD_MEMO.clear()
    v_half = liquify.velocity((H, W), liquify.LiquifyParams(strokes=[a, half]))
    ratio = float(np.hypot(*v_half).max()) / float(np.hypot(*v_full).max())
    check("Amount 50 của tẩy = giữ lại đúng một nửa biến dạng", abs(ratio - 0.5) < 0.03,
          f"còn {100 * ratio:.1f}% biên độ")

    # TẨY SẠCH THÌ TRẢ LẠI CHÍNH TẤM ẢNH, không phải một tấm đã remap qua ánh xạ đồng nhất.
    wipe = hold_stroke("erase", 0.30, 0.32, 0.35, 60, strength=100)
    p_wipe = liquify.LiquifyParams(strokes=[a, wipe])
    liquify._FIELD_MEMO.clear()
    check("tẩy sạch hết → trả về CHÍNH đối tượng ảnh vào (không mềm đi một bit)",
          reshape.liquify_warp(img, p_wipe) is img)

    # BIÊN MỀM: mép vùng tẩy không được là một vòng tròn sắc cạnh.
    #
    # ĐO SO VỚI CHÍNH NÓ KHI CHƯA TẨY, không đo con số tuyệt đối. Bản đầu của bài kiểm này đòi
    # "bước nhảy giữa hai pixel liền kề < 0.6 px" và ĐỎ ở 1.455 px — nhưng 1.455 đó là độ dốc của
    # chính nét `bloat` (biên độ 50 px trải trên ~50 px), chưa tẩy nó đã có rồi. Một phép đo
    # không trừ đi cái nền của nó thì không đo được cái gì cả.
    #
    # Amount 60 để CHẮC CHẮN còn trường mà đo: tẩy hết cỡ thì trường về đúng 0, hết biên để xét.
    er = hold_stroke("erase", 0.10, 0.32, 0.35, 10, strength=60)
    row = slice(int(0.20 * W), int(0.45 * W))
    liquify._FIELD_MEMO.clear()
    base = np.hypot(*liquify.velocity((H, W), liquify.LiquifyParams(strokes=[a])))
    liquify._FIELD_MEMO.clear()
    cut = np.hypot(*liquify.velocity((H, W), liquify.LiquifyParams(strokes=[a, er])))
    s0 = float(np.abs(np.diff(base[int(0.35 * H), row])).max())
    s1 = float(np.abs(np.diff(cut[int(0.35 * H), row])).max())
    check("biên vùng tẩy MỀM — không dốc hơn chính nét chưa tẩy", s1 <= s0 * 1.05,
          f"chưa tẩy {s0:.3f} px/pixel · đã tẩy {s1:.3f} px/pixel")


def test_liquify_operator_alone() -> None:
    """
    HAI KIỂU SỬA MÀ KHÔNG CÓ GÌ ĐỂ SỬA = KHÔNG ĐỔI MỘT BIT.

    Đây là cái bẫy đắt: `touched()` trả True thì `pipeline` chạy `cv2.remap` qua ánh xạ đồng
    nhất, ảnh không đổi hình nhưng bị nội suy bicubic một lượt và MỀM ĐI. Người dùng quẹt một
    nhát tẩy lên chỗ chưa nắn rồi thấy ảnh nhoè là chuyện không giải thích nổi.
    """
    print("\nLIQUIFY · quẹt mượt/tẩy lên chỗ chưa nắn = không đổi một bit")
    img = demo_image()
    for mode in liquify.OPERATOR_MODES:
        p = liquify.LiquifyParams(strokes=[
            line_stroke(liquify.LiquifyStroke, mode, 0.08, 0.30, 0.40, 0.60, 0.60,
                        strength=100)])
        check(f"{mode} một mình · touched() = False", liquify.touched(p) is False)
        check(f"{mode} một mình · trả về CHÍNH đối tượng ảnh vào",
              reshape.liquify_warp(img, p) is img)
    # CHỨNG ĐỐI CHIẾU: cùng cách dựng nét, đổi mỗi tên kiểu → phải đổi ảnh thật.
    p = liquify.LiquifyParams(strokes=[
        line_stroke(liquify.LiquifyStroke, "push", 0.08, 0.30, 0.40, 0.60, 0.60, strength=100)])
    liquify._FIELD_MEMO.clear()
    d = float(np.abs(reshape.liquify_warp(img, p) - img).max()) * 255.0
    check("chứng đối chiếu · đổi tên kiểu thành push thì ảnh ĐỔI THẬT", d > 5.0,
          f"max|Δ| = {d:.1f}/255")

    # THỨ TỰ CÓ NGHĨA: tẩy TRƯỚC rồi mới đẩy thì nét đẩy còn nguyên.
    push = line_stroke(liquify.LiquifyStroke, "push", 0.06, 0.40, 0.50, 0.60, 0.50, strength=90)
    er = hold_stroke("erase", 0.12, 0.50, 0.50, 20, strength=100)
    after = amp(liquify.LiquifyParams(strokes=[push, er]))
    before = amp(liquify.LiquifyParams(strokes=[er, push]))
    alone = amp(liquify.LiquifyParams(strokes=[push]))
    check("tẩy SAU nét đẩy thì xoá được nó", after < alone * 0.2, f"{alone:.1f} → {after:.1f}px")
    check("tẩy TRƯỚC nét đẩy thì không xoá được gì", abs(before - alone) < 1e-4,
          f"{alone:.1f} → {before:.1f}px")


def test_liquify_identity() -> None:
    print("\nLIQUIFY · không nét = không đổi một bit")
    img = demo_image()
    check("preset rỗng trả về CHÍNH đối tượng vào",
          reshape.liquify_warp(img, liquify.LiquifyParams()) is img)
    check("lq=None trả về CHÍNH đối tượng vào", reshape.liquify_warp(img, None) is img)
    check("liquify_map trả None khi không có nét", reshape.liquify_map((H, W), None) is None)


def test_liquify_composes_with_reshape() -> None:
    """
    HỢP ÁNH XẠ RỒI LẤY MẪU MỘT LẦN, so với LẤY MẪU HAI LẦN NỐI TIẾP.

    Hai đường cho ra CÙNG một hình học — đó chính là điều kiện để phép so sánh này có nghĩa, và
    cũng là chỗ bản đầu của bài kiểm này sai: nó áp CÙNG một ánh xạ hai lần, tức so hai biến
    dạng KHÁC NHAU, rồi đo độ nét của chúng và nhận được hai con số bằng nhau tới chữ số thứ
    năm. Số 0 đó không nói gì về phép hợp cả.

    Bản này lấy hai ánh xạ KHÁC nhau A và B, rồi so `remap(img, A∘B)` với `remap(remap(img,A),B)`.
    Hình học trùng nhau, khác biệt duy nhất là SỐ LẦN ảnh bị nội suy bicubic — và đó đúng là thứ
    §5.3 gọi là "mềm gấp đôi".
    """
    print("\nLIQUIFY · hợp ánh xạ, không remap hai lần")
    img = demo_image()
    pa = liquify.LiquifyParams(strokes=[
        line_stroke(liquify.LiquifyStroke, "push", 0.08, 0.30, 0.45, 0.50, 0.45, strength=90)])
    pb = liquify.LiquifyParams(strokes=[
        line_stroke(liquify.LiquifyStroke, "twirl", 0.10, 0.60, 0.55, 0.60, 0.55, strength=80)])
    liquify._FIELD_MEMO.clear()
    a = reshape.liquify_map((H, W), pa)
    liquify._FIELD_MEMO.clear()
    b = reshape.liquify_map((H, W), pb)

    comp = reshape._compose(a[0], a[1], b[0], b[1])
    once = cv2.remap(img, comp[0], comp[1], cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    twice = cv2.remap(cv2.remap(img, a[0], a[1], cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE),
                      b[0], b[1], cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)

    # Hình học phải TRÙNG — nếu không thì hai ảnh dưới đây không so được với nhau.
    geo = float(np.abs(once - twice).mean())
    check("hai đường cho cùng một hình học", geo < 0.01, f"lệch trung bình {geo * 255:.2f}/255")

    # Độ NÉT đo bằng phương sai Laplace: lấy mẫu lại hai lần thì mất nét, đo được.
    def sharp(x):
        return float(cv2.Laplacian(cv2.cvtColor(x, cv2.COLOR_BGR2GRAY), cv2.CV_32F).var())
    s1, s2 = sharp(once), sharp(twice)
    check("một lần lấy mẫu NÉT hơn hai lần", s1 > s2,
          f"một lần {s1:.5f} · hai lần {s2:.5f} (mất {100 * (1 - s2 / s1):.2f}%)")
    check("liquify_warp đi đúng đường một-lần",
          float(np.abs(reshape.liquify_warp(img, pa)
                       - cv2.remap(img, a[0], a[1], cv2.INTER_CUBIC,
                                   borderMode=cv2.BORDER_REPLICATE)).max()) == 0.0)


# =================================================================================================
def test_healing_sensitivity() -> None:
    print("\nHEALING · phép đo có nhạy không, và ĐỔI Ở ĐÂU")
    img = demo_image()
    for r in (0.004, 0.012, 0.03):
        s = line_stroke(healing.HealStroke, "quick", r, 0.45, 0.40, 0.55, 0.46)
        out = healing.apply(img, healing.HealParams(strokes=[s]))
        d = np.abs(out - img).max(axis=2)
        made = healing._stroke_mask((H, W), s)
        ys, xs = made[1]
        outside = d.copy()
        outside[ys, xs] = 0.0
        check(f"r={r} thật sự đổi pixel", int((d > 1 / 255).sum()) > 100,
              f"{int((d > 1 / 255).sum())} pixel · max|Δ| {d.max() * 255:.1f}/255")
        check(f"r={r} KHÔNG chạm một bit nào ngoài mảnh cắt",
              float(outside.max()) == 0.0, f"max|Δ| ngoài = {outside.max() * 255:.4f}/255")


def test_healing_identity() -> None:
    print("\nHEALING · không nét = không đổi một bit")
    img = demo_image()
    s = line_stroke(healing.HealStroke, "quick", 0.012, 0.45, 0.40, 0.55, 0.46)
    off = healing.HealStroke(s.mode, s.radius, list(s.points), False)
    check("preset rỗng trả về CHÍNH đối tượng vào",
          healing.apply(img, healing.HealParams()) is img)
    check("p=None trả về CHÍNH đối tượng vào", healing.apply(img, None) is img)
    check("nét đã tắt trả về CHÍNH đối tượng vào",
          healing.apply(img, healing.HealParams(strokes=[off])) is img)


def test_healing_grain() -> None:
    """
    Telea là phép KHUẾCH TÁN: chỗ vá ra tuyệt đối trơn. Vùng mịn tuyệt đối cạnh vùng có hạt là
    dấu hiệu lộ liễu nhất của ảnh đã qua xử lý, nên hạt phải được trả lại — và bài kiểm này là
    thứ duy nhất bắt được khi ai đó gỡ bước đó đi cho nhanh.
    """
    print("\nHEALING · hạt được trả về chỗ vá")
    img = demo_image()
    s = line_stroke(healing.HealStroke, "quick", 0.02, 0.45, 0.40, 0.55, 0.46)
    soft, box, rp = healing._stroke_mask((H, W), s)
    sub = np.ascontiguousarray(img[box[0], box[1]])
    hard = (soft > 0.5).astype(np.float32)
    ring = (soft <= 0.5).astype(np.float32)
    bare = cv2.inpaint(core.to_u8(sub), hard.astype(np.uint8),
                       int(np.clip(round(rp * healing.TELEA_R), 3, healing.TELEA_R_MAX)),
                       cv2.INPAINT_TELEA).astype(np.float32) / 255.0
    patched = healing._quick_patch(sub, soft, rp)
    n_ring = core.measure_noise(sub, ring)
    n_bare = core.measure_noise(bare, hard)
    n_out = core.measure_noise(patched, hard)
    check("Telea trần LÀM MẤT hạt (tiền đề của bài kiểm này)", n_bare < n_ring * 0.5,
          f"lõi trần {n_bare:.5f} so với vành {n_ring:.5f}")
    check("bản có trả hạt đạt ≥ 0.75 lần hạt của vành da", n_out >= n_ring * 0.75,
          f"lõi {n_out:.5f} / vành {n_ring:.5f} = {n_out / max(n_ring, 1e-9):.3f}")


def test_healing_order() -> None:
    """Hai nét chồng nhau phải cho kết quả PHỤ THUỘC THỨ TỰ — đó là bằng chứng chúng chạy nối
    tiếp chứ không bị gộp mask rồi vá một lần (gộp thì người dùng nhận một kết quả thứ ba mà họ
    chưa từng thấy lúc rà)."""
    print("\nHEALING · chạy theo đúng thứ tự người dùng rà")
    img = demo_image()
    a = line_stroke(healing.HealStroke, "quick", 0.02, 0.42, 0.42, 0.52, 0.42)
    b = line_stroke(healing.HealStroke, "quick", 0.02, 0.47, 0.36, 0.47, 0.48)
    ab = healing.apply(img, healing.HealParams(strokes=[a, b]))
    ba = healing.apply(img, healing.HealParams(strokes=[b, a]))
    check("đổi thứ tự hai nét chồng nhau cho kết quả khác",
          float(np.abs(ab - ba).max()) > 1 / 255,
          f"max|Δ| = {np.abs(ab - ba).max() * 255:.2f}/255")


def test_healing_budget() -> None:
    """
    NGÂN SÁCH RỘNG, VÀ CÓ LÝ DO. Đo trên máy rảnh: 2.7 / 14.5 / 26.7 / 36.5 ms cho bốn cỡ cọ
    dưới đây. Trần đặt ở khoảng 4 lần con số đó, không phải 1.2 lần — máy đang chạy một bộ kiểm
    khác thì cùng phép đo cho ra gấp 2–3 lần, và một bài kiểm đỏ vì máy bận là một bài kiểm mà
    sau ba tuần không ai đọc nữa.
    Cái nó PHẢI bắt được là hồi quy về hành vi luỹ thừa bốn của `cv2.inpaint`: bản không có trần
    `TELEA_R_MAX` và không có bước thu nhỏ đo được 1 780 ms ở cọ 96 px, tức 48 lần trần dưới đây.
    """
    print("\nHEALING · ngân sách thời gian (1600px, nét kéo dài 0.11 khung)")
    img = demo_image()
    for r, budget in ((0.004, 15.0), (0.012, 60.0), (0.03, 110.0), (0.06, 150.0)):
        p = healing.HealParams(strokes=[
            line_stroke(healing.HealStroke, "quick", r, 0.45, 0.40, 0.55, 0.46)])
        healing.apply(img, p)
        t0 = time.perf_counter()
        for _ in range(5):
            healing.apply(img, p)
        ms = (time.perf_counter() - t0) / 5 * 1000
        check(f"cọ {r * max(W, H):.0f}px dưới {budget:.0f} ms", ms < budget, f"{ms:.2f} ms")


def test_lama_scale() -> None:
    """
    THANG ĐẦU VÀO CỦA LaMa — bài kiểm này tồn tại vì bản trước ghi ngược và chạy ngược, và không
    có gì bắt được: ảnh ra trắng bệch nhưng nhánh gọi đang bị treo nên không ai nhìn thấy.
    Điều kiện: vùng NGOÀI mask phải được tái tạo lệch dưới 1/255.
    """
    print("\nLaMa · thang đầu vào (0..1 vào, 0..255 ra)")
    if not inpaint_lama.available():
        check("bỏ qua — không có model trên đĩa", True, str(inpaint_lama.MODEL))
        return
    img = demo_image()
    mask = np.zeros((H, W), np.float32)
    cv2.circle(mask, (W // 2, H // 2), 30, 1.0, -1)
    out = inpaint_lama.inpaint(img, mask)
    check("inpaint trả về ảnh", out is not None)
    if out is None:
        return
    keep = (cv2.GaussianBlur(mask, (0, 0), 1.5) <= 1e-4)
    dev = float(np.abs(out - img)[keep].max())
    check("ngoài mask tái tạo lệch < 1/255", dev < 1 / 255,
          f"max|Δ| = {dev * 255:.4f}/255")
    inside = float(np.abs(out - img)[mask > 0.5].max())
    check("trong mask CÓ đổi (không phải trả nguyên ảnh)", inside > 2 / 255,
          f"max|Δ| = {inside * 255:.2f}/255")


def test_lama_region() -> None:
    print("\nLaMa · vá theo ô cắt, không phải cả khung")
    if not inpaint_lama.available():
        check("bỏ qua — không có model trên đĩa", True)
        return
    img = demo_image()
    mask = np.zeros((H, W), np.float32)
    cv2.circle(mask, (W // 2, H // 2), 24, 1.0, -1)
    box = inpaint_lama.region_box((H, W), mask)
    check("ô cắt là hình VUÔNG", (box[0].stop - box[0].start) == (box[1].stop - box[1].start),
          f"{box[1].stop - box[1].start}×{box[0].stop - box[0].start}")
    check("ô cắt nhỏ hơn hẳn khung", (box[0].stop - box[0].start) < min(H, W),
          f"{box[0].stop - box[0].start} so với min(H,W) = {min(H, W)}")
    out = inpaint_lama.inpaint_region(img, mask)
    check("inpaint_region trả về ảnh", out is not None)
    if out is None:
        return
    d = np.abs(out - img).max(axis=2)
    outside = d.copy()
    outside[box[0], box[1]] = 0.0
    check("ngoài ô cắt không đổi một bit", float(outside.max()) == 0.0,
          f"max|Δ| = {outside.max() * 255:.4f}/255")


def test_ai_cache() -> None:
    print("\nHEALING · nét AI được nhớ (2 giây không được trả hai lần)")
    if not inpaint_lama.available():
        check("bỏ qua — không có model trên đĩa", True)
        return
    img = demo_image()
    p = healing.HealParams(strokes=[
        line_stroke(healing.HealStroke, "ai", 0.02, 0.45, 0.40, 0.52, 0.44)])
    healing._AI_MEMO.clear()
    t0 = time.perf_counter()
    healing.apply(img, p)
    first = (time.perf_counter() - t0) * 1000
    t0 = time.perf_counter()
    healing.apply(img, p)
    second = (time.perf_counter() - t0) * 1000
    check("lượt hai rẻ hơn lượt một ít nhất 50 lần", second * 50 < first,
          f"lượt 1 {first:.0f} ms · lượt 2 {second:.1f} ms")
    est = healing.cost_estimate(p)
    check("dự báo cho UI nói model đã nạp", est["model_loaded"] is True, str(est))


def main() -> int:
    print("=" * 95)
    print("BỘ KIỂM LIQUIFY + HEALING")
    print("=" * 95)
    for fn in (test_liquify_sensitivity, test_liquify_modes, test_liquify_stroke_control,
               test_liquify_resolution_invariance, test_liquify_no_folds, test_liquify_identity,
               test_liquify_composes_with_reshape,
               test_liquify_ceiling, test_liquify_flow, test_liquify_spacing,
               test_liquify_smooth,
               test_liquify_erase, test_liquify_operator_alone,
               test_healing_sensitivity, test_healing_identity, test_healing_grain,
               test_healing_order, test_healing_budget,
               test_lama_scale, test_lama_region, test_ai_cache):
        fn()
    print("\n" + "=" * 95)
    if FAILED:
        print(f"ĐỎ {len(FAILED)} mục: " + " · ".join(FAILED))
        return 1
    print("XANH toàn bộ")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
