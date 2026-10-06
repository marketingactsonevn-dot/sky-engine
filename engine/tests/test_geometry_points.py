"""
Bộ kiểm: `geometry.point_matrix()` phải khớp `geometry.apply()`.

=================================================================================================
VÌ SAO FILE NÀY TỒN TẠI
=================================================================================================
Cùng một phép biến đổi hình học (xoay 90° → lật → phối cảnh → xoay tự do → cắt) được viết nhiều
lần:

    geometry.apply()             làm thật, trên pixel
    geometry.output_size()       tính khổ ra bằng số học thuần — RẺ, và chỉ gần đúng khi bám mặt
    geometry.output_size_exact() khổ ra đúng từng pixel, qua `_crop_plan`
    geometry.point_matrix()      đưa MỘT ĐIỂM sang toạ độ ảnh ra, cũng qua `_crop_plan`

Ba bản sao là nợ, và nợ này có lãi suất cao: khi chúng lệch nhau thì không có gì ném ngoại lệ.
Triệu chứng là lớp hiển thị khung mặt trượt khỏi khuôn mặt ngay khi người dùng xoay ảnh vài độ —
và cái đó trông y hệt "AI dò sai mặt", tức là sẽ bị truy sai hướng hoàn toàn.

CÁCH KIỂM: đánh dấu một ô 3×3 sáng tại toạ độ đã biết, chạy `apply()` thật, rồi TÌM LẠI vết sáng
đó trong ảnh ra và so với chỗ `point_matrix()` dự đoán.

Đây là phép kiểm trực tiếp, không phải suy luận. Bản đầu của file này so "khoảng trải của bốn góc
ảnh vào" với "khổ ảnh ra" — sai, vì bước cắt lấy một phần nhỏ hơn khung sau khi xoay, nên hai đại
lượng đó không bằng nhau kể cả khi ma trận hoàn toàn đúng. Nó báo 80/96 hỏng trong khi không có
gì hỏng cả. Ghi lại ở đây vì một phép kiểm sai gây tốn kém hơn là không có phép kiểm nào.

=================================================================================================
LỖ HỔNG THỨ HAI, VÁ NGÀY 2026-07-29
=================================================================================================
Mọi ca ở đây truyền `G.NO_FACE`, nên hai đường BÁM MẶT — `eye_alignment` và `subject_locate` —
chưa từng được chạm tới. Và đó đúng là chỗ hai bản sao đang lệch: `output_size()` không nhận
`anchor` nên bỏ qua góc xoay của `eye_alignment`, trong khi `point_matrix()` tính nó. Đo được
**5.8%** sai lệch, tức 51 pixel trên khung 883×1323 — và `pipeline.landmark_overlay()` dùng đúng
con số đó làm mẫu số chuẩn hoá.

Một bộ kiểm chỉ chạy nhánh không có mặt thì "ĐẠT" của nó không nói gì về nhánh có mặt. Cùng bài
học với `test_reshape_all.py`, chỉ khác chỗ lấy mẫu.

=================================================================================================
SỬA PHỐI CẢNH, THÊM NGÀY 2026-07-30 — VÀ VÌ SAO "VẾT KHỚP" VẪN CHƯA ĐỦ
=================================================================================================
Phép biến đổi giờ là XẠ ẢNH, không còn affine. Ba hệ quả, mỗi cái một phép kiểm riêng:

  · `m @ [x, y, 1]` KHÔNG còn cho w = 1. Bản trước của file này lấy thẳng `v[0], v[1]` — đúng
    với affine, sai tới 69% với keystone đầu thanh. `_map` bên dưới chia cho `v[2]`.

  · Bài học đắt nhất của phiên trước áp nguyên vào đây: một bản cài SAI trong đó `perspective_v`
    và `perspective_h` cùng ghi vào MỘT trục vẫn qua được phép kiểm "vết sáng khớp dự đoán" —
    vì cả `apply()` lẫn `point_matrix()` đều lấy từ cùng cái ma trận sai đó. `check_knob_axes()`
    đo ĐÚNG ĐẠI LƯỢNG CỦA TỪNG NÚM: `perspective_v` phải đổi TỈ SỐ BỀ RỘNG trên/dưới và để yên
    bề cao trái/phải, `perspective_h` phải làm điều ngược lại, và hàng thứ ba của homography
    phải có đúng một phần tử khác 0 — phần tử nào thì tuỳ núm.

  · "Không được để lại viền đen" là một mệnh đề hình học kiểm được thẳng: mọi pixel của ảnh RA
    phải ánh xạ ngược về bên trong khung ảnh VÀO. `check_no_invented_pixels()` làm đúng thế, và
    nó soi cả bước xoay tự do chứ không riêng phối cảnh.

Chạy:  engine/.venv/bin/python tests/test_geometry_points.py
"""
from __future__ import annotations

import itertools
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import geometry as G          # noqa: E402
from retouch.params import CropParams      # noqa: E402

H, W = 160, 240

#: Điểm rải khắp khung: bốn góc phần tư, tâm, và một điểm lệch tâm. Góc quan trọng nhất — sai
#: dấu trong phép lật chỉ lộ ra ở góc, còn ở tâm thì hai chiều trông giống hệt nhau.
PROBES = [(40, 30), (200, 30), (40, 130), (200, 130), (120, 80), (70, 110)]

#: Ngưỡng 1.5px: `_rotate_free` đi qua `warpAffine` nội suy, nên vết 3×3 nhoè ra và trọng tâm
#: của nó lệch dưới một pixel. Sai số THẬT (nhầm dấu, quên bước cắt) luôn lớn hơn hàng chục pixel,
#: nên không có vùng xám giữa hai loại.
TOL_PX = 1.5

#: Tỉ số giãn mép ở đầu thanh phối cảnh — CHÉP TAY từ thiết kế, cố ý không đọc `G._PERSP_MAX_R`.
#: Đọc hằng số của module là để bộ kiểm tự xác nhận chính nó: đổi 1.30 thành 1.60 thì mọi phép
#: kiểm vẫn xanh trong khi ảnh xuất mất thêm 6% cạnh. Đổi con số ở engine thì phải sửa cả dòng
#: này, sửa mục "HÌNH DẠNG CỦA KEYSTONE" trong `geometry.py`, và đo lại chi phí cắt.
MAX_R = 1.30

#: Ngưỡng cho `check_no_invented_pixels`. Không phải "sai số cho phép của hình học" mà là chênh
#: lệch QUY ƯỚC TOẠ ĐỘ: `_quarter`/`_flips` làm việc trên chỉ số pixel (khung trải 0..w-1), còn
#: `_perspective`/`_rotate_free` lấy tâm là w/2 (khung trải 0..w) — lệch nửa pixel, rồi hộp nội
#: tiếp làm tròn khổ nguyên thêm nửa pixel nữa, và cả hai được nhân lên tối đa 1/k ≈ 1.3 lần.
#: Viền đen thật thì rộng hàng chục pixel, không có vùng xám ở giữa. Đo được thật: xem con số
#: in ra cuối mỗi lần chạy.
TOL_INSIDE_PX = 2.0


def _map(m: np.ndarray, x: float, y: float) -> tuple[float, float]:
    """
    Đưa một điểm qua ma trận 3×3 — CÓ chia cho thành phần thứ ba.

    Từ khi có sửa phối cảnh thì `point_matrix()` trả về homography chứ không còn affine. Bỏ phép
    chia này là bộ kiểm sẽ báo hỏng ở mọi ca có phối cảnh dù engine hoàn toàn đúng — và cái tệ
    hơn: nếu ai đó "chữa" bằng cách nới `TOL_PX` thì bộ kiểm chết hẳn.
    """
    v = m @ np.array([float(x), float(y), 1.0], np.float64)
    w = float(v[2])
    return (float(v[0]) / w, float(v[1]) / w) if abs(w) > 1e-12 else (float(v[0]), float(v[1]))


def _fake_anchor(roll_deg: float = 6.0, cx: float = 0.42, cy: float = 0.31):
    """
    Neo mặt giả — KHÔNG chạy MediaPipe.

    Bộ kiểm này phải chạy được khi không có ảnh mẫu và không có model. Hai đường bám mặt chỉ đọc
    `found`, `roll_deg`, `cx`, `cy` từ `Anchor`, nên một neo dựng tay đi qua đúng những nhánh code
    cần kiểm — và nó còn cho phép ĐẶT góc nghiêng, thứ mà ảnh thật không cho chọn.
    """
    return G.Anchor(found=True, roll_deg=roll_deg, cx=cx, cy=cy)


def check_size_matches_apply() -> tuple[int, int, float]:
    """
    `output_size_exact()` phải khớp `apply()` ĐÚNG TỪNG PIXEL, kể cả trên hai đường bám mặt.

    Đây là phép kiểm mà lỗi 5.8% ở trên lẽ ra phải bị bắt. `output_size()` bản rẻ được kiểm
    lỏng hơn: đúng tuyệt đối khi chỉ có `eye_alignment`, cho phép lệch 1 pixel khi
    `subject_locate` bật — nó DỜI hộp cắt chứ không đổi bề rộng, mà hai mép làm tròn riêng.
    """
    a = _fake_anchor()
    cases = [
        dict(eye_alignment=True),
        dict(eye_alignment=True, angle=5.0),
        dict(eye_alignment=True, quarter_turns=1, flip_h=True),
        dict(subject_locate=True, rect=[0.0, 0.0, 0.5, 0.5]),
        dict(subject_locate=True, rect=[0.1, 0.1, 0.8, 0.8], angle=-9.0),
        dict(eye_alignment=True, subject_locate=True, rect=[0.0, 0.0, 0.6, 0.6]),
        # ── Phối cảnh. Ca 3 và 4 là chỗ thứ tự làm tròn lộ ra: hộp nội tiếp keystone cho khổ
        # nguyên TRƯỚC, rồi hộp nội tiếp xoay mới được tính trên khổ nguyên ĐÓ. Tính k xoay trên
        # khổ chưa làm tròn thì lệch 1 pixel, và bản rẻ `output_size()` không có chỗ nào để giấu.
        dict(perspective_v=100.0),
        dict(perspective_h=-100.0),
        dict(perspective_v=70.0, perspective_h=-40.0, angle=6.0),
        dict(perspective_v=-25.0, perspective_h=80.0, angle=-11.0, quarter_turns=3, flip_v=True,
             rect=[0.05, 0.1, 0.85, 0.8]),
        dict(perspective_v=45.0, eye_alignment=True, subject_locate=True,
             rect=[0.1, 0.1, 0.7, 0.7]),
        # Dưới `_PERSP_EPS` phải là KHÔNG LÀM GÌ, không phải "làm rất ít": nếu ngưỡng bị bỏ thì
        # ca này vẫn cho khổ đúng nhưng ảnh đã đi qua một lần lấy mẫu bicubic thừa.
        dict(perspective_v=1e-6, perspective_h=-1e-6),
    ]
    bad = 0
    worst_cheap = 0.0
    img = np.zeros((H, W, 3), np.float32)
    for kw in cases:
        p = CropParams(**kw)
        real_h, real_w = G.apply(img, p, a).shape[:2]
        ex = G.output_size_exact((H, W), p, a)
        if ex != (real_w, real_h):
            bad += 1
            print(f"  HỎNG output_size_exact {ex} ≠ apply {(real_w, real_h)}  {kw}")
        cw, ch = G.output_size((H, W), p, a)
        slack = 1 if kw.get("subject_locate") else 0
        err = max(abs(cw - real_w), abs(ch - real_h))
        worst_cheap = max(worst_cheap, err)
        if err > slack:
            bad += 1
            print(f"  HỎNG output_size {(cw, ch)} lệch {err}px khỏi apply {(real_w, real_h)}"
                  f"  (cho phép {slack})  {kw}")
    return len(cases), bad, worst_cheap


def _edge_spans(pv: float, ph: float, shape=(H, W)) -> tuple[float, float, float, float]:
    """
    Bốn đại lượng RIÊNG của keystone, đọc qua `point_matrix()` trên khung `shape`.

    Trả (rộng mép TRÊN, rộng mép DƯỚI, cao mép TRÁI, cao mép PHẢI) — đúng bốn con số mà thiết
    kế phát biểu, chứ không phải một cái `max|Δ|` gộp chung.

    Đọc qua ma trận là hợp lệ chứ không phải đi tắt: `main()` đã đối chiếu chính ma trận này với
    vết sáng thật trên pixel, ở toàn bộ ma trận tổ hợp — kể cả các ca có phối cảnh. Đo lại bằng
    pixel ở đây chỉ thêm nhiễu nội suy vào một phép so tỉ số.
    """
    hh, ww = int(shape[0]), int(shape[1])
    m = G.point_matrix((hh, ww), CropParams(perspective_v=pv, perspective_h=ph), G.NO_FACE)
    tl, tr = _map(m, 0, 0), _map(m, ww, 0)
    bl, br = _map(m, 0, hh), _map(m, ww, hh)
    return (tr[0] - tl[0], br[0] - bl[0], bl[1] - tl[1], br[1] - tr[1])


def check_knob_axes() -> tuple[int, int]:
    """
    TỪNG NÚM đụng ĐÚNG trục của nó — phép kiểm mà "vết sáng khớp dự đoán" không thay thế được.

    Bản cài hỏng cần bắt: `perspective_h` chép nhầm biến của `perspective_v`, hoặc cả hai cùng
    ghi vào một trục. Bản hỏng đó vẫn cho vết sáng khớp hoàn hảo — `apply()` và `point_matrix()`
    dùng chung cái ma trận sai — và vẫn cho `output_size_exact` khớp từng pixel. Đúng cái bẫy
    đã nuốt bốn bánh xe Color Grading: bốn núm, một mặt nạ, bốn con số đẹp như nhau.

    Bốn mệnh đề, mỗi mệnh đề một cách hỏng riêng:
      1  pv > 0 làm mép TRÊN rộng gấp MAX_R² lần mép dưới, và KHÔNG đụng bề cao hai mép dọc.
      2  ph > 0 làm mép TRÁI cao gấp MAX_R² lần mép phải, và KHÔNG đụng bề rộng hai mép ngang.
      3  Đảo dấu núm cho phép NGHỊCH ĐẢO: tỉ số của -x đúng bằng 1/tỉ số của +x. Đây là thứ mà
         tham số hoá tuyến tính (1+a, 1-a) trượt, và trượt lặng lẽ.
      4  Hàng thứ ba của homography: pv chỉ được ghi vào m[2,1], ph chỉ được ghi vào m[2,0]. Đây
         là chỗ "hai núm dùng chung một trục" lộ ra trần trụi nhất — một phần tử lẽ ra bằng 0.
    """
    bad = 0
    r2 = MAX_R * MAX_R

    for knob in (100.0, -100.0):
        wt, wb, hl, hr = _edge_spans(knob, 0.0)
        want = r2 if knob > 0 else 1.0 / r2
        if abs(wt / wb - want) > 1e-6:
            bad += 1
            print(f"  HỎNG pv={knob}: rộng trên/dưới = {wt / wb:.6f}, phải là {want:.6f}")
        if abs(hl / hr - 1.0) > 1e-6:
            bad += 1
            print(f"  HỎNG pv={knob} ĐỤNG SANG TRỤC NGANG: cao trái/phải = {hl / hr:.6f} ≠ 1")

        wt, wb, hl, hr = _edge_spans(0.0, knob)
        if abs(hl / hr - want) > 1e-6:
            bad += 1
            print(f"  HỎNG ph={knob}: cao trái/phải = {hl / hr:.6f}, phải là {want:.6f}")
        if abs(wt / wb - 1.0) > 1e-6:
            bad += 1
            print(f"  HỎNG ph={knob} ĐỤNG SANG TRỤC DỌC: rộng trên/dưới = {wt / wb:.6f} ≠ 1")

    # Mệnh đề 4 — hàng thứ ba. Lấy tỉ lệ chứ không so với 0 tuyệt đối: `getPerspectiveTransform`
    # giải hệ tuyến tính nên phần tử "bằng 0" ra cỡ 1e-19, trong khi phần tử sống cỡ 1e-3.
    for pv, ph, live, dead, tên in ((80.0, 0.0, 1, 0, "pv"), (0.0, 80.0, 0, 1, "ph")):
        m = G.point_matrix((H, W), CropParams(perspective_v=pv, perspective_h=ph), G.NO_FACE)
        if abs(m[2, live]) < 1e-9:
            bad += 1
            print(f"  HỎNG {tên}=80 không tạo hạng tử xạ ảnh nào: m[2,{live}] = {m[2, live]:.3e}")
        elif abs(m[2, dead]) > 1e-6 * abs(m[2, live]):
            bad += 1
            print(f"  HỎNG {tên}=80 ghi cả vào trục kia: m[2,{dead}] = {m[2, dead]:.3e} "
                  f"so với m[2,{live}] = {m[2, live]:.3e}")

    # Hai núm là ẢNH CHUYỂN VỊ của nhau: pv trên khung 160×240 phải cho đúng tỉ số mà ph cho
    # trên khung 240×160. Bắt được kiểu hỏng mà bốn mệnh đề trên bỏ lọt: một núm dùng nhầm cạnh
    # (lấy w thay cho h) — dấu và trục vẫn đúng, chỉ độ mạnh sai theo tỉ lệ khung.
    wt, wb, _, _ = _edge_spans(60.0, 0.0, (H, W))
    _, _, hl, hr = _edge_spans(0.0, 60.0, (W, H))
    if abs((wt / wb) - (hl / hr)) > 1e-6:
        bad += 1
        print(f"  HỎNG hai núm không chuyển vị nhau: {wt / wb:.6f} vs {hl / hr:.6f}")

    # Chi phí cắt, đối chiếu với công thức đóng suy TAY cho hình thang keystone dọc thuần:
    #     k = (ρ²+1)/(ρ²+2ρ−1),  ρ = max(r, 1/r)
    # `_inscribed_quad_scale` KHÔNG dùng công thức này (nó cắt bốn nửa mặt phẳng), nên đây là
    # hai đường tính độc lập gặp nhau — thứ duy nhất thật sự chứng minh hộp nội tiếp đúng.
    img = np.zeros((H, W, 3), np.float32)
    for knob in (100.0, -100.0, 55.0):
        rho = MAX_R ** abs(knob / 100.0)
        k = (rho * rho + 1.0) / (rho * rho + 2.0 * rho - 1.0)
        want = (max(1, round(W * k)), max(1, round(H * k)))
        got = G.apply(img, CropParams(perspective_v=knob), G.NO_FACE).shape[:2][::-1]
        if got != want:
            bad += 1
            print(f"  HỎNG hộp nội tiếp pv={knob}: apply cho {got}, công thức đóng cho {want}")

    return 7 + 3, bad


def check_no_invented_pixels() -> tuple[int, int, float]:
    """
    KHÔNG VIỀN ĐEN, phát biểu dưới dạng kiểm được: mọi pixel RA phải đến từ bên trong ảnh VÀO.

    Nghịch đảo ma trận của cả chuỗi rồi đưa biên ảnh ra về hệ toạ độ ảnh vào. Nếu một điểm biên
    rơi ra ngoài khung vào thì pixel đó là pixel BỊA — đen, hoặc replicate, tuỳ `borderMode`. Và
    đúng là `borderMode=BORDER_REPLICATE` khiến lỗi này KHÔNG nhìn thấy bằng mắt trên ảnh trắng:
    nó nhân bản pixel mép ra thay vì tô đen, nên phép kiểm phải là hình học chứ không phải
    "tìm pixel tối".

    Soi cả `_rotate_free` chứ không riêng phối cảnh — hai bước cùng dùng một ý tưởng hộp nội
    tiếp, và một bộ kiểm chỉ soi bước mới thì bước cũ vẫn có thể vỡ khi hai bước xếp chồng.
    """
    a = _fake_anchor()
    cases = [
        (CropParams(perspective_v=100.0), G.NO_FACE),
        (CropParams(perspective_h=100.0), G.NO_FACE),
        (CropParams(perspective_v=-100.0, perspective_h=-100.0), G.NO_FACE),
        (CropParams(perspective_v=75.0, perspective_h=-60.0), G.NO_FACE),
        (CropParams(angle=12.0), G.NO_FACE),
        (CropParams(perspective_v=60.0, angle=-9.0), G.NO_FACE),
        (CropParams(perspective_v=-80.0, perspective_h=50.0, angle=14.0, quarter_turns=1,
                    flip_h=True), G.NO_FACE),
        (CropParams(perspective_v=50.0, angle=7.0, eye_alignment=True), a),
    ]
    bad = 0
    worst = 0.0
    for p, anc in cases:
        m = G.point_matrix((H, W), p, anc)
        ow, oh = G.output_size_exact((H, W), p, anc)
        try:
            inv = np.linalg.inv(m)
        except np.linalg.LinAlgError:
            bad += 1
            print(f"  HỎNG ma trận không nghịch đảo được: {p}")
            continue
        # Biên, không phải chỉ bốn góc: với xạ ảnh thì cạnh ảnh ra ánh xạ ngược thành đoạn thẳng
        # nên bốn góc là đủ về lý thuyết — nhưng lấy thêm điểm giữa cạnh thì phép kiểm không phụ
        # thuộc vào việc lý thuyết đó có đúng cho bản cài hiện tại hay không.
        ts = np.linspace(0.0, 1.0, 9)
        edge = ([(t * (ow - 1), 0.0) for t in ts] + [(t * (ow - 1), oh - 1.0) for t in ts]
                + [(0.0, t * (oh - 1)) for t in ts] + [(ow - 1.0, t * (oh - 1)) for t in ts])
        for ex, ey in edge:
            sx, sy = _map(inv, ex, ey)
            out = max(-sx, sx - (W - 1), -sy, sy - (H - 1), 0.0)
            worst = max(worst, out)
            if out > TOL_INSIDE_PX:
                bad += 1
                print(f"  HỎNG pixel bịa: ra ({ex:.0f},{ey:.0f}) → vào ({sx:.2f},{sy:.2f}), "
                      f"lòi {out:.2f}px khỏi khung {W}×{H}  {p}")
                break
    return len(cases), bad, worst


def check_identity_untouched() -> tuple[int, int]:
    """
    Bất biến #2: preset mặc định KHÔNG đổi một pixel nào — `apply` phải trả về CHÍNH mảng vào.

    Kiểm bằng `is` chứ không bằng `max|Δ| == 0`: hai cách đều bắt được lỗi, nhưng `is` nói rõ
    ràng rằng không có lần lấy mẫu nào đã xảy ra. Núm phối cảnh dưới `_PERSP_EPS` cũng phải
    thế — quên chúng trong `is_identity()` là preset rỗng đi qua `warpPerspective` với ma trận
    đơn vị, và một lần bicubic thừa không nhìn thấy được nhưng đo được.
    """
    img = np.zeros((H, W, 3), np.float32)
    bad = 0
    cases = [CropParams(),
             CropParams(perspective_v=1e-9),
             CropParams(perspective_h=-1e-9),
             CropParams(perspective_v=5e-4, perspective_h=5e-4)]
    for p in cases:
        if G.apply(img, p, G.NO_FACE) is not img:
            bad += 1
            print(f"  HỎNG preset rỗng vẫn đi qua phép lấy mẫu: {p}")
    return len(cases), bad


def main() -> int:
    cases = list(itertools.product(
        (0, 1, 2, 3),                       # quarter_turns
        (False, True), (False, True),       # flip_h, flip_v
        (0.0, 7.5, -12.0),                  # angle
        ((0, 0, 1, 1), (0.08, 0.12, 0.8, 0.75)),   # rect: nguyên khung và có cắt
        # Phối cảnh: tắt, một núm dọc, một núm ngang, và cả hai cùng lúc với hai dấu khác nhau.
        # Ca cuối là ca duy nhất mà tứ giác đích không còn là hình thang, tức là ca duy nhất mà
        # công thức đóng của hình thang KHÔNG áp dụng được — chỗ `_inscribed_quad_scale` phải tự
        # đứng được.
        ((0.0, 0.0), (70.0, 0.0), (0.0, -55.0), (-40.0, 60.0)),
    ))
    tot = bad = clipped = 0
    worst = 0.0
    # Đếm RIÊNG từng cấu hình phối cảnh. Bước cắt vào hộp nội tiếp vứt đi ~18% cạnh, nên điểm
    # thăm dò ở gần mép rơi ra ngoài NHIỀU HƠN HẲN khi bật phối cảnh — và điểm rơi ra ngoài thì
    # không kiểm được gì cả. Nếu không in bảng này thì một ca phối cảnh đo được 0 điểm vẫn trôi
    # qua dưới cái nhãn "ĐẠT", đúng kiểu lỗ hổng "chỉ chạy nhánh không có mặt" đã vá năm ngoái.
    per_persp: dict = {}

    # Mỗi tổ hợp chạy HAI LẦN: một lần không mặt, một lần có neo mặt giả bật cả hai đường bám
    # mặt. Trước 2026-07-29 chỉ có lượt đầu, và lỗi 5.8% sống trong lượt thứ hai.
    for (q, fh, fv, ang, rect, (pv, ph)), anc in itertools.product(
            cases, (G.NO_FACE, _fake_anchor())):
        face = anc is not G.NO_FACE
        p = CropParams(rect=list(rect), angle=ang, quarter_turns=q, flip_h=fh, flip_v=fv,
                       perspective_v=pv, perspective_h=ph,
                       eye_alignment=face, subject_locate=face)
        m = G.point_matrix((H, W), p, anc)
        for px, py in PROBES:
            img = np.zeros((H, W, 3), np.float32)
            img[py - 1:py + 2, px - 1:px + 2] = 1.0
            out = G.apply(img, p, anc)

            v = _map(m, px, py)
            lum = out.max(axis=2)
            if lum.max() < 0.25:
                # Điểm nằm ngoài hộp cắt. Không phải lỗi — chỉ là không kiểm được ở ca này.
                clipped += 1
                continue

            # Vệt đánh dấu là một ô 3×3. Nếu tâm dự đoán nằm sát mép ảnh ra thì một phần ô bị
            # xén, và TRỌNG TÂM của phần còn lại lệch vào trong — đo được 1.56px ở những ca đó,
            # với dự đoán y = −1.6 và thực tế y = 0.0. Đó là giới hạn của phép ĐO chứ không
            # phải sai số của ma trận, nên loại nó ra thay vì nới ngưỡng: nới ngưỡng lên 2px sẽ
            # nuốt luôn cả một lớp sai số thật.
            oh_, ow_ = lum.shape
            if not (1.5 <= v[0] <= ow_ - 2.5 and 1.5 <= v[1] <= oh_ - 2.5):
                clipped += 1
                continue

            ys, xs = np.nonzero(lum > lum.max() * 0.5)
            d = float(np.hypot(xs.mean() - v[0], ys.mean() - v[1]))
            tot += 1
            n, wd = per_persp.get((pv, ph), (0, 0.0))
            per_persp[(pv, ph)] = (n + 1, max(wd, d))
            worst = max(worst, d)
            if d > TOL_PX:
                bad += 1
                if bad <= 5:
                    print(f"  HỎNG lệch {d:6.2f}px  q={q} flip=({fh},{fv}) góc={ang} rect={rect}"
                          f" phối cảnh=({pv},{ph}) mặt={face}"
                          f"  điểm ({px},{py}) → dự đoán ({v[0]:.1f},{v[1]:.1f})"
                          f" thực tế ({xs.mean():.1f},{ys.mean():.1f})")

    bad_points = bad
    n_size, bad_size, worst_cheap = check_size_matches_apply()
    n_axes, bad_axes = check_knob_axes()
    n_inside, bad_inside, worst_inside = check_no_invented_pixels()
    n_id, bad_id = check_identity_untouched()
    bad += bad_size + bad_axes + bad_inside + bad_id

    print(f"\n{len(cases)} tổ hợp hình học × 2 (không mặt / có mặt) × {len(PROBES)} điểm")
    print(f"  {tot - bad_points}/{tot} điểm khớp, lệch lớn nhất {worst:.2f}px (ngưỡng {TOL_PX})")
    print(f"  {clipped} điểm nằm ngoài hoặc sát mép hộp cắt — không đo được, không tính là hỏng")
    for (pv, ph), (n, wd) in sorted(per_persp.items()):
        print(f"      phối cảnh v={pv:+6.1f} h={ph:+6.1f}: {n:4d} điểm đo được"
              f", lệch lớn nhất {wd:.2f}px")
    print(f"  {n_size} ca khổ ảnh (bám mặt + phối cảnh): {n_size - bad_size} khớp"
          f", bản rẻ lệch tối đa {worst_cheap:.0f}px")
    print(f"  {n_axes} mệnh đề trục/độ mạnh của hai núm phối cảnh: {n_axes - bad_axes} đúng")
    print(f"  {n_inside} ca không-bịa-pixel: {n_inside - bad_inside} sạch"
          f", lòi khỏi khung vào tối đa {worst_inside:.2f}px (ngưỡng {TOL_INSIDE_PX})")
    print(f"  {n_id} ca preset rỗng: {n_id - bad_id} không đụng một pixel nào")
    print("=" * 70)
    ok = bad == 0
    print("ĐẠT" if ok else f"HỎNG — {bad} phép kiểm không đạt")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
