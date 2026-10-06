"""
Regression TOÀN BỘ của phép bóp mặt: mọi ảnh × mọi slider × hai đầu ±100.

=================================================================================================
VÌ SAO FILE NÀY TỒN TẠI — VÀ VÌ SAO `test_reshape_fold.py` CHƯA ĐỦ
=================================================================================================
`test_reshape_fold.py` cũ chỉ chạy 8 tổ hợp trên 2 ảnh (`sorted(...)[:2]`) = 16 ca, và từng BÁO
SẠCH trong khi audit đầy đủ cũ 4 ảnh × 43 slider × ±100 cho ra:

        340 ca gọi · 128 ca CRASH · 64/212 ca chạy được còn raw fold · 3 final fold · 4 quad flip

Một bộ kiểm chỉ nhìn 5% không gian tham số thì "ĐẠT" của nó không nói được gì về 95% còn lại.
Đây là bài học đắt nhất của cả đợt sửa này: kết luận "đã sạch" được đưa ra từ 16 ca. Bộ kiểm
hiện tại chạy toàn bộ ảnh demo × MỌI trường của `ReshapeParams` (đo 23/09: 50 ảnh × 74 slider =
7 300 ca; hai thanh đối xứng chỉ có chiều dương).

File này KHÔNG lấy mẫu. Nó chạy hết.

VÀ CHÍNH BỘ KIỂM NÀY ĐÃ MẮC LẠI ĐÚNG LỖI ĐÓ, ở hai chỗ khác — xem `_demo_images` (đếm ảnh) và
`MAX_FAIRING_ROUGHNESS_RATIO` (ngưỡng chốt trên 4 ảnh). Một hằng số ngưỡng không mang theo cỡ
mẫu đã đo nó thì không phải hợp đồng, chỉ là một lần trùng hợp.

=================================================================================================
NĂM LỚP LỖI ĐƯỢC CANH RIÊNG
=================================================================================================
    CRASH        engine ném ngoại lệ — người dùng thấy ảnh không đổi và không biết vì sao
    FOLD         Jacobian ≤ 0 sau bảo vệ và sau hàng rào — da gấp lên chính nó, NHÌN THẤY được
    QUAD         ô lưới warp tự cắt — cùng loại lỗi, đo bằng diện tích có dấu
    KHÔNG ÁP     hàng rào không tìm được hệ số co hợp lệ nên trả ảnh gốc — map an toàn nhưng
                 người dùng kéo slider mà ảnh đứng im, nên cũng tính là HỎNG
    NGÂN SÁCH    số mẫu điều khiển của một solver group vượt `reshape._ANATOMY_BUDGET` (trừ ngoại lệ
                 CÓ TÊN trong `LEDGER_OVER_BUDGET`) — mỗi mẫu thừa là thêm thời gian giải mỗi khung

Chạy:  engine/.venv/bin/python tests/test_reshape_all.py
"""
from __future__ import annotations

import dataclasses
import hashlib
import sys
import traceback
from collections import Counter
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import anatomy, core, landmarks, masks, protect, reshape, tuning   # noqa: E402
from retouch.reshape import ReshapeParams                              # noqa: E402

DEMO = Path(__file__).resolve().parents[2] / "Demo" / "Ảnh Raw demo"
LONG_EDGE = 1400
VALUES = (100.0, -100.0)

# =================================================================================================
# NGƯỠNG CỦA HAI HỢP ĐỒNG FAIRING — ĐO TRÊN CẢ 50 ẢNH DEMO (2026-07-30)
#
# Hai hằng số cũ (0.35 và 0.012) được chốt khi bộ demo chỉ có 4 ảnh, và cả hai nằm ĐÚNG TRONG
# LÒNG phân bố thật của corpus 50 ảnh:
#
#       hợp đồng                    ngưỡng cũ   max/4 ảnh cũ   50 ảnh: p50 / max   vi phạm
#       smooth_rough / raw_rough       0.35         0.3498       0.3371 / 0.3509     3/50
#       roughness(line_delta).max      0.012        0.01031      0.0082  / 0.0151    3/50
#
# HAI KIỂU HỎNG KHÁC NHAU, cùng một nguyên nhân gốc là cỡ mẫu:
#
#   * 0.35 chỉ cách ảnh tệ nhất của chính bộ 4 ảnh 0.07% — nhỏ hơn nhiễu của landmark detector.
#     Nó chưa bao giờ là một ngưỡng, chỉ là một lần trùng hợp; mở rộng corpus chắc chắn làm nó đỏ.
#   * 0.012 thì có margin thật 16% trên bộ 4 ảnh, nhưng bản thân bộ 4 ảnh mới là chỗ hỏng: ảnh
#     tệ nhất của 50 ảnh (0.01506) cao hơn ảnh tệ nhất của bộ cũ tới 46%.
#
# Margin trên một corpus quá nhỏ không nói được gì về margin thật. Đó là đúng bài học mà phần đầu
# file này đã ghi cho không gian THAM SỐ, lặp lại nguyên vẹn ở không gian ẢNH.
#
# Mỗi ngưỡng dưới đây chọn trong một BĂNG ĐO ĐƯỢC HAI PHÍA: trên là ảnh tệ nhất của bản đang
# ship, dưới là ảnh TỐT NHẤT của một bản đã suy giảm. Ngưỡng nằm ngoài băng đó thì hoặc báo đỏ
# oan, hoặc không còn bắt được gì.
# =================================================================================================

#: Băng đo được: (0.3509, 0.3944). Chọn 0.37 — cách ảnh tệ nhất đang ship +5.4%, cách mức
#: "fairing còn ≤1 pass" −6.6%.
#:
#: GIỚI HẠN PHÂN GIẢI, ghi lại để không ai siết lại vì tưởng nó chặt hơn thực tế: gate này KHÔNG
#: phân biệt được passes=4 với passes=3. Trên 50 ảnh, passes=4 trải [0.2313, 0.3509] còn passes=3
#: trải [0.2714, 0.3859] — hai khoảng CHỒNG nhau, nên không tồn tại ngưỡng nào tách được chúng.
#: Nó chỉ bắt được "fairing bị bỏ hẳn (tỉ lệ 1.0) hoặc còn ≤1 pass (tối thiểu 0.3944)".
#:
#: VÀ KHÔNG "SỬA THUẬT TOÁN" ĐỂ HẠ TỈ LỆ NÀY — đã đo cả hai hướng, cả hai đều tệ hơn.
#:
#: Đại lượng này NGƯỢC CHIỀU với độ trung thực BIÊN ĐỘ của target: nó cho điểm cao cho bộ lọc bóp
#: nát passband rồi phóng lại bằng một hệ số chung. Đo trên 50 ảnh, với `mean×` = |delta| trung
#: bình sau lọc / trước lọc (1.000 là trung thực tuyệt đối) và `line_rough` là độ gợn trên CHÍNH
#: line samples mà MLS nhận:
#:
#:      fairing                                ratio    mean×    line_rough max
#:      binom×4 + phục hồi peak (ĐANG SHIP)    0.351    1.303       0.01506
#:      low-pass DFT k≤8, chặn từ k=12         0.700    1.002       0.02643
#:
#: Bộ lọc trung thực về biên độ lại làm độ gợn line samples TĂNG 75% — cao hơn cả mức đo được khi
#: BỎ HẲN fairing (0.02314). Nghĩa là bản đang ship đổi CÓ Ý THỨC 30% phình biên độ để lấy đường
#: silhouette mượt, và múi trên đường cằm đúng là lỗi mà cả subsystem này tồn tại để chặn. Hướng
#: còn lại (bóp mạnh hơn nữa) cũng không xong: passes=6 cho ratio 0.295 nhưng phình 1.43×.
#:
#: Hợp đồng chống-múi THẬT nằm ở `MAX_LINE_DELTA_ROUGHNESS` — đơn vị tuyệt đối, trên đúng line
#: samples mà MLS nhận. Tỉ lệ ở đây chỉ là sàn phát hiện "fairing còn chạy hay không".
MAX_FAIRING_ROUGHNESS_RATIO = 0.37

#: Băng đo được: (0.01506, 0.02314). Chọn 0.019 — cách ảnh tệ nhất đang ship +26%, cách mức "bỏ
#: hẳn fairing" −18%. Cùng giới hạn phân giải: passes=1 trải [0.0105, 0.0218] nên gate tách được
#: "còn fairing" với "bỏ fairing", không tách được 4 với 1.
MAX_LINE_DELTA_ROUGHNESS = 0.019


def _demo_images() -> list[Path]:
    """
    Mọi ảnh demo, KHÔNG phân biệt hoa/thường ở phần mở rộng, đã loại trùng theo NỘI DUNG.

    Hai lỗi ĐẾM mà bộ này từng mắc, cả hai đều làm coverage nói quá:

    `glob("*.JPG")` so khớp CÓ phân biệt hoa thường (`fnmatch` trên tên đã liệt kê, không theo
    quy ước của filesystem), nên tám ảnh đặt tên `.jpg`/`.jpg.jpg` bị bỏ LẶNG LẼ — bộ tin là
    "50 ảnh" trong khi chỉ chạy 42 ảnh khác nhau. Một trong tám ảnh bị bỏ đó
    (`demo_train_6.jpg.jpg`) vi phạm hợp đồng độ gợn line ở mức +7.7%, tức đúng loại lỗi mà cả
    file này tồn tại để bắt.

    Bốn ảnh `BCPP_*` của bộ demo cũ TRÙNG TỪNG BYTE với `demo_train_7/12/22/41` (đối chiếu md5).
    Chạy cả hai bản không thêm một chút coverage nào — chỉ thêm thời gian và làm số ảnh in ra sai.
    """
    unique: dict[bytes, Path] = {}
    for path in sorted(DEMO.iterdir()):
        if not path.is_file() or path.suffix.lower() not in (".jpg", ".jpeg"):
            continue
        unique.setdefault(hashlib.blake2b(path.read_bytes(), digest_size=16).digest(), path)
    return list(unique.values())

#: Không còn stub. Năm control rotate/corner-lift đã có đặc tả thật trong `anatomy.SPEC`; để
#: chúng ngoài ma trận từng khiến UI tiếp tục gắn chấm "chưa làm" dù engine đã chạy sạch.
STUBS: tuple[str, ...] = ()

#: NGOẠI LỆ CÓ TÊN của ngân sách mẫu line-handle theo solver group — trần chung `reshape._ANATOMY_BUDGET`
#: = 149 KHÔNG nới; mỗi dòng ở đây là MỘT nhóm được phép vượt, đúng số ghi, không hơn.
#: Nhóm line-handle KHÔNG tự thưa như `anatomy.build`: số mẫu là CẤU TRÚC của `_curve_definitions`,
#: giống nhau trên mọi ảnh. Bảng canh ở CẢ HAI chỗ đếm (bộ tổ hợp `_visual_contracts` và ma trận
#: từng slider của `run_regression`), ba chiều: đỏ khi TỆ HƠN số ghi, đỏ khi tốt lên mà số ghi chưa
#: hạ theo, đỏ khi đã về trong trần mà dòng còn nằm đây.
#:
#: `eye_symmetry` (thanh mới của 2.4) = 166 mẫu, đo 23/09 trên đủ ma trận 50 ảnh: đó là ca DUY NHẤT
#: vượt trần (50/50 ảnh ở +100, mọi nhóm khác ≤ 145). Đưa về 149 bằng cách thưa ba đường ĐỨNG YÊN
#: (hai mày dưới + sống mũi, sub 2→1): lượt giải nhóm nguội ở 1024 px nhanh hơn 2–5 ms (57–63 → 53–58
#: ms, trung vị 7 lượt, 4 ảnh studio — trong nhiễu) nhưng trường của thanh lệch 0,04–1,20 px (6–17 %
#: đỉnh) — tức đổi pixel của công thức đã lưu có `eye_symmetry` ≠ 0 từ 2.4. CHỐT 26/09 (`WS-RETOUCH.md`
#: §4.2): giữ pixel và 166 điểm như ngoại lệ có tên; trần gốc KHÔNG được ghi là đạt; chỉ tối ưu tái
#: dùng/chi phí giải khi có số đo.
LEDGER_OVER_BUDGET: dict[str, int] = {"eye_symmetry": 166}

#: Hai thanh đối xứng chỉ có nghĩa ở chiều dương (pha 0..1 về bản soi gương).
POSITIVE_ONLY = ("symmetrize", "eye_symmetry")

#: Nhóm tab đúng như UI xếp (`ReshapePanel.tsx`), để bảng đọc được theo tab. Mọi khoá của
#: `anatomy.SPEC` phải có mặt — thiếu một khoá là assert «slider chưa xếp vào tab nào» đỏ và cả
#: phần regression phía sau không chạy. Ghi chú xếp chỗ:
#:   · Head Pose (head_pitch/yaw/roll) là NHÓM ĐẦU của tab Face Shape trong UI — giữ đúng
#:     thứ tự đọc đó, xếp lên đầu "FACE SHAPE".
#:   · `eyeball_size_l/r` CHƯA có hàng UI (cố ý — xem đầu ReshapePanel.tsx) nhưng là trường
#:     sống của ReshapeParams, vẫn phải vào ma trận để engine được đo — xếp vào "EYES".
TABS = {
    "FACE SHAPE": ["head_pitch", "head_yaw", "head_roll",
                   "face_l", "face_r", "temple_l", "temple_r", "cheekbone_l", "cheekbone_r",
                   "jaw_l", "jaw_r", "face_size", "v_shape_l", "v_shape_r", "jaw_length",
                   "face_width_l", "face_width_r"],
    "CHIN": ["chin_taper", "chin_length", "chin_shape_l", "chin_shape_r", "double_chin"],
    "FACE RATIO": ["forehead_height", "midface_length", "lower_face_length", "feature_spacing"],
    "EYEBROWS": ["brow_thick_lo_l", "brow_thick_lo_r", "brow_thick_up_l", "brow_thick_up_r",
                 "brow_distance_l", "brow_distance_r", "brow_tilt_l", "brow_tilt_r",
                 "brow_arch_l", "brow_arch_r", "brow_height_l", "brow_height_r",
                 "brow_length_l", "brow_length_r"],
    "EYES": ["eye_size_l", "eye_size_r", "eye_height_l", "eye_height_r", "eye_width_l",
             "eye_width_r", "eye_distance_l", "eye_distance_r",
             "eye_corner_in_l", "eye_corner_in_r", "eye_corner_out_l", "eye_corner_out_r",
             "eye_tilt_l", "eye_tilt_r", "eye_position_l", "eye_position_r",
             "eyeball_size_l", "eyeball_size_r", "eye_symmetry"],
    "NOSE": ["nose_width", "nose_bridge_width", "nose_length", "nose_tip_size", "nose_tip_lift"],
    "MOUTH": ["mouth_size", "mouth_width", "mouth_position", "mouth_shift", "mouth_tilt",
              "cupid_bow", "upper_lip", "lower_lip", "mouth_corner_lift"],
    "GLOBAL": ["symmetrize"],
}

# Bộ slider người dùng đã kéo khi bắt được chuỗi múi dưới cằm. Giữ nguyên ở đây để regression
# không chỉ thử từng slider rời rồi lại bỏ lọt chính lỗi tổ hợp đã thấy trên app.
VISUAL_FACE_PRESET = dict(
    face_l=61.0, face_r=61.0, temple_l=-76.0, temple_r=-76.0,
    cheekbone_l=77.0, cheekbone_r=77.0, face_size=-77.0,
    v_shape_l=-65.0, v_shape_r=-65.0, jaw_length=66.0,
    face_width_l=34.0, face_width_r=34.0, chin_taper=70.0,
)
VISUAL_MOUTH_PRESET = dict(
    mouth_size=62.0, mouth_width=70.0, upper_lip=-66.0, lower_lip=66.0,
)


def test_quad_counter_translation_invariant():
    """
    Bộ đếm ô tự cắt không được đổi kết luận chỉ vì cùng một lưới nằm xa gốc toạ độ hơn.

    Đây là hồi quy trực tiếp cho lỗi export 3200 px bị chặn còn preview 1600 px không bị:
    công thức shoelace float32 cũ báo 2.183 ô lật giả sau khi tịnh tiến một lưới sạch thêm
    4096 px, do lấy hiệu của các tích cỡ 10^7 để đo diện tích cỡ 1.
    """
    h, w = 97, 83
    y, x = np.mgrid[:h, :w].astype(np.float32)
    dx = (0.43 * np.sin(y * 0.173) + 0.21 * np.sin(x * 0.097)).astype(np.float32)
    dy = (0.37 * np.sin(x * 0.149) + 0.18 * np.cos(y * 0.113)).astype(np.float32)
    base = protect.quad_flips(x + dx, y + dy)
    shifted = protect.quad_flips(x + dx + 4096.0, y + dy + 4096.0)
    assert base["count"] == shifted["count"] == 0, (base, shifted)
    assert abs(base["area_min"] - shifted["area_min"]) < 1e-3, (base, shifted)


def test_quad_counter_rejects_single_triangle_flip():
    """
    Tổng diện tích dương không được che một nửa ô đã đảo chiều.

    A-B-C có tích có hướng âm, A-C-D dương lớn hơn nên shoelace của cả tứ giác vẫn dương.
    `remap` vẫn không được nhận ô này.
    """
    mx = np.array([[0.0, 1.0], [0.0, 1.0]], np.float32)
    my = np.array([[0.0, 0.0], [1.0, -0.2]], np.float32)
    assert protect._quad_signed_area(mx, my)[0, 0] > 0.0
    assert protect.quad_flips(mx, my)["count"] == 1


def _resolution_invariance() -> None:
    """Cùng landmark chuẩn 1600 như app thật: map 1600↔3200 phải trùng sau chuẩn hoá IPD."""
    paths = _demo_images()
    assert paths, "KHÔNG có ảnh trong 'Ảnh Raw demo' — regression bất biến không được phép bỏ qua"
    path = paths[min(1, len(paths) - 1)]
    src = core.imread(str(path))
    assert src is not None

    def at(edge):
        h, w = src.shape[:2]
        s = edge / max(h, w)
        return core.to_float(cv2.resize(src, (round(w * s), round(h * s)),
                                        interpolation=cv2.INTER_AREA))

    lo, hi = at(1600), at(3200)
    t = tuning.EngineTuning()
    face_lo = landmarks.detect(lo, oval_points=int(t.oval_points))[0]
    face_hi = face_lo.scaled(max(hi.shape[:2]) / max(lo.shape[:2]))
    p = dataclasses.replace(ReshapeParams(), jaw_l=-55.0, jaw_r=-55.0,
                            v_shape_l=-45.0, v_shape_r=-45.0)

    def final_map(img, face):
        h, w = img.shape[:2]
        mc = masks.MaskCache(img, face, t)
        reshape._DISP_MEMO.clear()
        reshape._GROUP_GRID_MEMO.clear()
        protect.reset()
        mx, my, _ = reshape._grouped_protected_displacement((h, w), face, p, t, mc)
        ix = np.arange(w, dtype=np.float32)[None, :]
        iy = np.arange(h, dtype=np.float32)[:, None]
        return (*reshape.finalize_displacement(mx, my, face, p), ix, iy)

    lx, ly, lm, lix, liy = final_map(lo, face_lo)
    hx, hy, hm, hix, hiy = final_map(hi, face_hi)
    assert not lm["blocked"] and not hm["blocked"], (lm, hm)
    assert lm["topology_method"] == hm["topology_method"], (lm, hm)
    assert abs(lm["reshape_clamp_factor"] - hm["reshape_clamp_factor"]) < 0.01, (lm, hm)

    scale = float(face_lo.ipd) / float(face_hi.ipd)
    hdx = cv2.resize(hx - hix, (lo.shape[1], lo.shape[0]),
                     interpolation=cv2.INTER_LINEAR) * scale
    hdy = cv2.resize(hy - hiy, (lo.shape[1], lo.shape[0]),
                     interpolation=cv2.INTER_LINEAR) * scale
    delta = np.hypot(hdx - (lx - lix), hdy - (ly - liy)) / float(face_lo.ipd)
    assert float(delta.mean()) < 1e-4, float(delta.mean())
    assert float(delta.max()) < 0.01, float(delta.max())


def test_reshape_resolution_invariant():
    _resolution_invariance()


def _visual_contracts(bgr, face, t, mc) -> None:
    """
    Ba cổng mà Jacobian/fold KHÔNG đo được: chiều slider, độ gợn target viền và locality.

    Đây là hồi quy trực tiếp cho lỗi người dùng nhìn thấy: map vẫn khả nghịch nhưng đường cằm có
    5–6 múi. Vì vậy một bản chỉ đạt fold=0/quad=0 vẫn phải đỏ nếu target viền gợn hoặc Mouth
    mượn vùng của Face để kéo cằm.
    """
    uv = anatomy.canonical(face)
    normals = anatomy.oval_normals(uv)

    # Tên slider là hợp đồng UI: giá trị dương của Distance/Width phải làm bề ngang tăng.
    # `eye_distance` hợp nhất đã tách đôi từ đời 68-thanh (`eye_distance_l/r`, xem
    # ReshapePanel.tsx + mirror-map types.ts): MỖI bên chỉ TỊNH TIẾN một mắt nên ptp của
    # riêng bên đó không đổi — hợp đồng «dương = xa nhau» chỉ đo được khi kéo CẢ HAI bên
    # cùng lúc và đo bề ngang trên hợp landmark hai mắt, đúng cách app phát cặp giá trị.
    for keys in (("eye_distance_l", "eye_distance_r"), ("nose_width",),
                 ("nose_bridge_width",), ("mouth_width",)):
        movers = np.unique(np.concatenate([
            np.asarray(anatomy.SPEC[k].moving_landmarks, np.int32) for k in keys]))
        base = float(np.ptp(uv[movers, 0]))
        spans = {}
        for value in (100.0, -100.0):
            dmap: dict[int, np.ndarray] = {}
            for k in keys:
                idx, delta = anatomy.field(face, k, value, uv=uv, nrm_map=normals)
                for i, kk in enumerate(idx):
                    # Cộng dồn như app kéo hai thanh cùng lúc: landmark trùng giữa hai bên
                    # (nếu có) nhận tổng hai trường — đúng phép hợp của solver.
                    dmap[int(kk)] = dmap.get(int(kk), np.zeros(2, np.float32)) + delta[i]
            target = np.stack([
                uv[int(k)] + dmap.get(int(k), np.zeros(2, np.float32))
                for k in movers
            ])
            spans[value] = float(np.ptp(target[:, 0]))
        assert spans[100.0] > base + 1e-4, (keys, base, spans)
        assert spans[-100.0] < base - 1e-4, (keys, base, spans)

    # Target của đúng tổ hợp Face từng tạo zigzag phải được fair DỌC spline thật, không còn đo
    # helper point-control cũ vốn không tham gia production. Biên độ peak phải giữ ≥90%.
    full = ReshapeParams(**VISUAL_FACE_PRESET)
    outline = next(gp for name, gp, _ in reshape._group_params(full) if name == "outline")
    ids = tuple(anatomy.OVAL_ORDER)
    raw = reshape._curve_delta_uv(face, outline, ids)
    smoothed = reshape._smooth_curve_delta(raw, closed=True, passes=4)

    def roughness(a):
        return np.linalg.norm(np.roll(a, 1, axis=0) - 2.0 * a
                              + np.roll(a, -1, axis=0), axis=1)

    raw_rough = float(roughness(raw).max())
    smooth_rough = float(roughness(smoothed).max())
    raw_peak = float(np.linalg.norm(raw, axis=1).max())
    smooth_peak = float(np.linalg.norm(smoothed, axis=1).max())
    assert smooth_rough <= raw_rough * MAX_FAIRING_ROUGHNESS_RATIO, (raw_rough, smooth_rough)
    # Gate này đo SỰ TỒN TẠI của bước phục hồi peak trong `_smooth_curve_delta`, không đo một
    # margin: trên cả 50 ảnh nó cho đúng 1.0000 vì hệ số phục hồi ĐỊNH NGHĨA nó bằng 1. Bỏ khối
    # phục hồi đi thì tỉ lệ rơi về 0.504 và gate bắt được — đó là công dụng thật của nó.
    assert smooth_peak >= raw_peak * 0.90, (raw_peak, smooth_peak)

    # Production phải thực sự đi qua line samples, và mọi solver group vẫn nằm trong budget.
    line_src, line_dst, line_mass = reshape._line_handle_samples(face, outline, "outline")
    n_outline = len(ids) * 2
    line_delta = (face.to_canonical(line_dst[:n_outline])
                  - face.to_canonical(line_src[:n_outline]))
    assert float(roughness(line_delta).max()) <= MAX_LINE_DELTA_ROUGHNESS, \
        float(roughness(line_delta).max())
    assert bool(np.isfinite(line_mass).all() and np.all(line_mass > 0.0))

    all_on = ReshapeParams(**{
        field.name: 100.0 for field in dataclasses.fields(ReshapeParams)
    })
    groups = reshape._group_params(all_on)
    names = {name for name, _, _ in groups}
    assert {"eyes_l", "eyes_r", "brows_l", "brows_r"} <= names, names
    for name, gp, _ in groups:
        if name in reshape._CURVE_GROUPS:
            c_src, _, mass = reshape._line_handle_samples(face, gp, name)
            assert len(c_src) <= LEDGER_OVER_BUDGET.get(name, reshape._ANATOMY_BUDGET), (name, len(c_src))
            assert not (name in LEDGER_OVER_BUDGET and len(c_src) <= reshape._ANATOMY_BUDGET), \
                (f"{name} đã về trong trần ({len(c_src)} ≤ {reshape._ANATOMY_BUDGET}) — xoá dòng khỏi "
                 "LEDGER_OVER_BUDGET")
            assert len(c_src) == len(mass), (name, len(c_src), len(mass))

    # Mouth được giải và bảo vệ riêng: ở cằm xa, dịch chuyển phải nhỏ hơn 38% vùng khoé môi.
    p = ReshapeParams(**VISUAL_MOUTH_PRESET)
    reshape._GROUP_GRID_MEMO.clear()
    mx, my, _ = reshape._grouped_protected_displacement(bgr.shape[:2], face, p, t, mc)
    ix = np.arange(bgr.shape[1], dtype=np.float32)[None, :]
    iy = np.arange(bgr.shape[0], dtype=np.float32)[:, None]
    mag = np.hypot(mx - ix, my - iy)

    def sampled(ids):
        pts = np.round(face.pts[list(ids)]).astype(np.int32)
        x = np.clip(pts[:, 0], 0, bgr.shape[1] - 1)
        y = np.clip(pts[:, 1], 0, bgr.shape[0] - 1)
        return float(mag[y, x].max())

    chin = sampled((152, 148, 176, 400, 377))
    mouth = sampled(anatomy.SPEC["mouth_width"].moving_landmarks)
    assert mouth > 1e-4, mouth
    assert chin / mouth <= 0.38, (chin, mouth, chin / mouth)


def _load(p: Path):
    bgr = core.imread(str(p))
    if bgr is None:
        return None
    h, w = bgr.shape[:2]
    s = LONG_EDGE / max(h, w)
    return core.to_float(cv2.resize(bgr, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA))


def _one(bgr, f, t, mc, name, val):
    """Một ca. Trả dict, không ném — ngoại lệ được BẮT và đếm, vì crash cũng là một kết quả."""
    h, w = bgr.shape[:2]
    p = dataclasses.replace(ReshapeParams(), **{name: val})
    try:
        reshape._DISP_MEMO.clear()
        reshape._GROUP_GRID_MEMO.clear()
        fields = reshape._group_grid_fields((h, w), f, p, t)
        groups = {item[0]: int(item[4]) for item in fields}
        mx, my, _ = reshape._grouped_protected_displacement((h, w), f, p, t, mc)
        gx, gy, g = reshape.finalize_displacement(mx, my, f, p)
        det = protect.jacobian_det(gx.astype(np.float32), gy.astype(np.float32))
        return dict(ok=True, groups=groups,
                    fold=int((det <= 0).sum()),
                    quad=int(protect.quad_flips(gx.astype(np.float32),
                                                gy.astype(np.float32))["count"]),
                    clamp=float(g["reshape_clamp_factor"]),
                    amp=float(g["reshape_effective_amplitude"]),
                    err="")
    except Exception as e:                                   # noqa: BLE001
        return dict(ok=False, groups={}, fold=0, quad=0, clamp=0.0, amp=0.0,
                    err=f"{type(e).__name__}: {str(e)[:70]}",
                    tb=traceback.format_exc())


def run_regression(verbose: bool = True) -> bool:
    test_quad_counter_translation_invariant()
    test_quad_counter_rejects_single_triangle_flip()
    _resolution_invariance()
    imgs = _demo_images()
    assert imgs, "KHÔNG có ảnh trong 'Ảnh Raw demo' — regression chính phải thực sự chạy"

    names = [g.name for g in dataclasses.fields(ReshapeParams) if g.name not in STUBS]
    unlisted = [n for n in names if not any(n in v for v in TABS.values())]
    assert not unlisted, f"slider chưa xếp vào tab nào: {unlisted}"

    t = tuning.EngineTuning()
    rows = {}
    crashes = Counter()
    crash_first = {}

    for path in imgs:
        bgr = _load(path)
        if bgr is None:
            continue
        faces = landmarks.detect(bgr, oval_points=int(t.oval_points))
        if not faces:
            print(f"  (bỏ qua {path.name}: không tìm thấy mặt)")
            continue
        f = faces[0]
        mc = masks.MaskCache(bgr, f, t)
        _visual_contracts(bgr, f, t, mc)
        for name in names:
            for val in ((100.0,) if name in POSITIVE_ONLY else VALUES):
                r = _one(bgr, f, t, mc, name, val)
                rows[(path.name, name, val)] = r
                if not r["ok"]:
                    crashes[r["err"]] += 1
                    crash_first.setdefault(r["err"], (path.name, name, val, r.get("tb", "")))

    tot = len(rows)
    ncrash = sum(1 for r in rows.values() if not r["ok"])
    nfold = sum(1 for r in rows.values() if r["ok"] and r["fold"] > 0)
    nquad = sum(1 for r in rows.values() if r["ok"] and r["quad"] > 0)
    nlow = sum(1 for r in rows.values() if r["ok"] and 0 < r["clamp"] < 0.80)
    nnone = sum(1 for r in rows.values() if r["ok"] and r["clamp"] == 0.0)
    # Ngân sách mẫu theo TỪNG solver group; nhóm có ngoại lệ có tên thì trần là số ghi.
    nover = sum(1 for r in rows.values() if r["ok"] and any(
        n > LEDGER_OVER_BUDGET.get(g, reshape._ANATOMY_BUDGET) for g, n in r["groups"].items()))
    nledger = sum(1 for r in rows.values() if r["ok"] and any(
        g in LEDGER_OVER_BUDGET and n > reshape._ANATOMY_BUDGET for g, n in r["groups"].items()))
    ledger_seen: dict[str, int] = {}
    for r in rows.values():
        for g, n in r["groups"].items():
            if g in LEDGER_OVER_BUDGET:
                ledger_seen[g] = max(ledger_seen.get(g, 0), n)
    ledger_stale = [
        f"{g}: ngoại lệ ghi {LEDGER_OVER_BUDGET[g]}, ma trận đo "
        + (f"{ledger_seen[g]} ≤ trần {reshape._ANATOMY_BUDGET} — xoá dòng ngoại lệ" if
           ledger_seen.get(g, 0) <= reshape._ANATOMY_BUDGET else
           f"{ledger_seen[g]} — hạ số ngoại lệ về đúng số đo")
        for g in LEDGER_OVER_BUDGET if ledger_seen.get(g, 0) < LEDGER_OVER_BUDGET[g]]

    if verbose:
        print(f"\n{len(imgs)} ảnh × {len(names)} slider = {tot} ca")
        print(f"+ {len(imgs)} ảnh × 3 hợp đồng thị giác = {len(imgs) * 3} gate\n")
        print(f"{'TAB':<12}{'slider':<20}{'crash':>6}{'fold':>6}{'quad':>6}"
              f"{'co<0.8':>8}{'KHÔNG ÁP':>10}{'clamp min':>10}")
        print("-" * 78)
        for tab, keys in TABS.items():
            for k in keys:
                rr = [r for (im, n, v), r in rows.items() if n == k]
                if not rr:
                    continue
                c = sum(1 for r in rr if not r["ok"])
                fo = sum(1 for r in rr if r["ok"] and r["fold"] > 0)
                qu = sum(1 for r in rr if r["ok"] and r["quad"] > 0)
                lo = sum(1 for r in rr if r["ok"] and 0 < r["clamp"] < 0.80)
                nn = sum(1 for r in rr if r["ok"] and r["clamp"] == 0.0)
                cl = [r["clamp"] for r in rr if r["ok"] and r["clamp"] > 0]
                if c or fo or qu or lo or nn:
                    print(f"{tab:<12}{k:<20}{c:>6}{fo:>6}{qu:>6}{lo:>8}{nn:>10}"
                          f"{(min(cl) if cl else 0):>10.2f}")
        print("-" * 78)
        print(f"{'TỔNG':<32}{ncrash:>6}{nfold:>6}{nquad:>6}{nlow:>8}{nnone:>10}")
        if crashes:
            print("\nCRASH theo loại:")
            for k, c in crashes.most_common():
                im, n, v, tb = crash_first[k]
                print(f"  [{c}] {k}\n      ví dụ {im[5:13]} {n}={v:+.0f}")
                print("      " + "\n      ".join(tb.strip().split("\n")[-2:]))
        print(f"\nvượt ngân sách {reshape._ANATOMY_BUDGET} điểm: {nover} ca ngoài ngoại lệ có tên · "
              f"{nledger} ca trong ngoại lệ có tên {LEDGER_OVER_BUDGET}")
        for line in ledger_stale:
            print(f"NGOẠI LỆ LỆCH SỐ ĐO — {line}")

    ok = (ncrash == 0 and nfold == 0 and nquad == 0 and nnone == 0 and nover == 0
          and not ledger_stale)
    if verbose:
        print("=" * 78)
        print("ĐẠT" if ok else "HỎNG")
        print("'KHÔNG ÁP' (clamp = 0) tính là HỎNG chức năng: ảnh đứng im dù map vẫn an toàn.")
    return ok


def test_reshape_all():
    assert run_regression(), "bóp mặt còn crash / nếp gấp — xem bảng in ở trên"


def main() -> int:
    return 0 if run_regression() else 1


if __name__ == "__main__":
    raise SystemExit(main())
