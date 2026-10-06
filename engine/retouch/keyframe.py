"""
KHUNG ĐIỂM QUAN TRỌNG (KEY FRAME) — chuẩn HAI LỚP của hệ landmark, Đại ca Sói duyệt 30/07/2026.

    LỚP 1 — CHI TIẾT : full 468 điểm mesh (+10 iris = 478 của Face Landmarker). Nguồn cạnh:
                       `FaceLandmarksConnections` (tesselation 2556, contours chính thức).
    LỚP 2 — KHUNG    : 160 điểm quan trọng = ĐỦ NGUYÊN ĐỈNH các connection-set chính thức
                       (FACE_OVAL, EYE, EYEBROW, IRIS, LIPS, NOSE — không rút thưa: rút thưa
                       từng làm mất mí dưới/môi dưới và phá đối xứng gương). ĐÂY là xương sống
                       cho detect từng bộ phận của mọi chức năng app.

KẾT HỢP MODEL (chỉ đạo 30/07): topology/ID điểm từ MediaPipe; VỊ TRÍ BIÊN NGOÀI từ
`contour.face_boundary` — bản hợp nhất MediaPipe + EasyPortrait faceparse + segmenter đa lớp.
Landmark nói "cấu trúc ở đâu", các model phân vùng nói "mặt thật kết thúc ở đâu" — hai nguồn
một hệ, không dùng lẻ.

QUY TẮC SINH (tái lập được, KHÔNG chọn tay):
  · MIRROR = `anatomy.MIRROR` thu hẹp về 160 điểm khung — một nguồn gương cho cả engine
    (involution, và đúng HÌNH HỌC trên ảnh trực diện: `tests/test_guong_mot_nguon.py`).
  · MESH_EDGES (438 cạnh) = Delaunay MỘT LẦN trên mặt chuẩn đối xứng hoá (trung bình 6 ảnh
    trực diện nhất bộ demo), rồi đối xứng hoá tập cạnh theo MIRROR — bảng CỐ ĐỊNH theo id,
    không thuật toán nào chạy trên ảnh người dùng.
  · VIỀN MẶT hiển thị/đo: id trong OUTLINE_IDS CHIẾU lên `face_boundary` qua `project_outline`
    — không bao giờ dùng vòng oval thô (mặt nghiêng nó thụt sau silhouette; kiểm máy 50/50).
  · VÀNH MỞ RỘNG (`outline_ring`) là thứ LỚP HIỂN THỊ phải vẽ. 36 neo nối thẳng vẫn là đa giác
    36 cạnh và dây cung của nó cắt vào trong mặt tới 0.22·IPD; vành đi theo chính đường bao.

CẢNH BÁO ĐÃ TRẢ GIÁ HAI LẦN: luật "cấm oval thô" ở trên chỉ ràng buộc được thứ có người ĐO.
Từ 30/07 tới 31/07, hai lớp hiển thị "Mesh 478" và "Key frame — part mesh" vẫn vẽ vòng oval thô
trong khi payload đã có sẵn bản chiếu — không phép thử nào nhìn thấy, vì cổng lúc đó đo "điểm
mesh có NẰM TRONG đường bao không", một chỉ số mà vòng càng co vào càng đẹp điểm. Thước đo đúng
là ĐỘ HỤT so với mép da, và nó nằm ở engine/tests/test_landmark_coverage.py. Đổi gì ở file này
thì chạy cổng đó.

BẢNG TĨNH: `scratchpad/build_keyframe_table.py` (script sinh bảng) đã MẤT theo scratchpad.
Không sinh lại được thì bảng phải được KIỂM thay vì được tin: `test_landmark_coverage.py` nhóm
`bang` bắt `app/src/lib/keyframeTable.ts` (dời từ components/ 27/08 — bảng dữ liệu thuần) đúng bằng tập cạnh nội-bộ-phận của MESH_EDGES
và bắt OUTLINE_IDS đúng bằng vòng FACEMESH_FACE_OVAL. Sửa bảng tay mà không sửa cả hai phía là
ĐỎ ngay.
"""
from __future__ import annotations

import numpy as np

from .anatomy import MIRROR as _GUONG

#: 160 điểm lớp KHUNG: id chính thức → nhóm bộ phận.
KEY_POINTS: dict[int, str] = {
    0: "lips",
    1: "nose",
    2: "nose",
    4: "nose",
    5: "nose",
    6: "nose",
    7: "eye_right",
    10: "face_oval",
    13: "lips",
    14: "lips",
    17: "lips",
    19: "nose",
    21: "face_oval",
    33: "eye_right",
    37: "lips",
    39: "lips",
    40: "lips",
    45: "nose",
    46: "brow_right",
    48: "nose",
    52: "brow_right",
    53: "brow_right",
    54: "face_oval",
    55: "brow_right",
    58: "face_oval",
    61: "lips",
    63: "brow_right",
    64: "nose",
    65: "brow_right",
    66: "brow_right",
    67: "face_oval",
    70: "brow_right",
    78: "lips",
    80: "lips",
    81: "lips",
    82: "lips",
    84: "lips",
    87: "lips",
    88: "lips",
    91: "lips",
    93: "face_oval",
    94: "nose",
    95: "lips",
    97: "nose",
    98: "nose",
    103: "face_oval",
    105: "brow_right",
    107: "brow_right",
    109: "face_oval",
    115: "nose",
    127: "face_oval",
    132: "face_oval",
    133: "eye_right",
    136: "face_oval",
    144: "eye_right",
    145: "eye_right",
    146: "lips",
    148: "face_oval",
    149: "face_oval",
    150: "face_oval",
    152: "face_oval",
    153: "eye_right",
    154: "eye_right",
    155: "eye_right",
    157: "eye_right",
    158: "eye_right",
    159: "eye_right",
    160: "eye_right",
    161: "eye_right",
    162: "face_oval",
    163: "eye_right",
    168: "nose",
    172: "face_oval",
    173: "eye_right",
    176: "face_oval",
    178: "lips",
    181: "lips",
    185: "lips",
    191: "lips",
    195: "nose",
    197: "nose",
    220: "nose",
    234: "face_oval",
    246: "eye_right",
    249: "eye_left",
    251: "face_oval",
    263: "eye_left",
    267: "lips",
    269: "lips",
    270: "lips",
    275: "nose",
    276: "brow_left",
    278: "nose",
    282: "brow_left",
    283: "brow_left",
    284: "face_oval",
    285: "brow_left",
    288: "face_oval",
    291: "lips",
    293: "brow_left",
    294: "nose",
    295: "brow_left",
    296: "brow_left",
    297: "face_oval",
    300: "brow_left",
    308: "lips",
    310: "lips",
    311: "lips",
    312: "lips",
    314: "lips",
    317: "lips",
    318: "lips",
    321: "lips",
    323: "face_oval",
    324: "lips",
    326: "nose",
    327: "nose",
    332: "face_oval",
    334: "brow_left",
    336: "brow_left",
    338: "face_oval",
    344: "nose",
    356: "face_oval",
    361: "face_oval",
    362: "eye_left",
    365: "face_oval",
    373: "eye_left",
    374: "eye_left",
    375: "lips",
    377: "face_oval",
    378: "face_oval",
    379: "face_oval",
    380: "eye_left",
    381: "eye_left",
    382: "eye_left",
    384: "eye_left",
    385: "eye_left",
    386: "eye_left",
    387: "eye_left",
    388: "eye_left",
    389: "face_oval",
    390: "eye_left",
    397: "face_oval",
    398: "eye_left",
    400: "face_oval",
    402: "lips",
    405: "lips",
    409: "lips",
    415: "lips",
    440: "nose",
    454: "face_oval",
    466: "eye_left",
    469: "iris_right",
    470: "iris_right",
    471: "iris_right",
    472: "iris_right",
    474: "iris_left",
    475: "iris_left",
    476: "iris_left",
    477: "iris_left",
}

#: Đường skeleton theo bộ phận (đủ mí trên/dưới, môi ngoài/trong, sống + cánh mũi).
SKELETON: dict[str, tuple[tuple[tuple[int, ...], bool], ...]] = {
    "face_oval": (((10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109), True),),
    "eye_left": (((249, 263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390), True),),
    "eye_right": (((7, 33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163), True),),
    "brow_left": (((276, 283, 282, 295, 285), False), ((300, 293, 334, 296, 336), False),),
    "brow_right": (((46, 53, 52, 65, 55), False), ((70, 63, 105, 66, 107), False),),
    "iris_left": (((474, 475, 476, 477), True),),
    "iris_right": (((469, 470, 471, 472), True),),
    "lips": (((0, 37, 39, 40, 185, 61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267), True), ((13, 82, 81, 80, 191, 78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312), True),),
    "nose": (((168, 6, 197, 195, 5, 4, 1, 19, 94, 2, 97, 98, 64, 48, 115, 220, 45, 4, 275, 440, 344, 278, 294, 327, 326, 2), False),),
}

#: Lưới thưa: bảng cạnh CỐ ĐỊNH theo id, đối xứng tuyệt đối qua MIRROR.
MESH_EDGES: tuple[tuple[int, int], ...] = (
    (0, 2),
    (0, 13),
    (0, 37),
    (0, 82),
    (0, 267),
    (0, 312),
    (1, 19),
    (1, 37),
    (1, 267),
    (1, 294),
    (2, 37),
    (2, 267),
    (2, 326),
    (4, 39),
    (4, 45),
    (4, 269),
    (4, 275),
    (5, 45),
    (5, 133),
    (5, 155),
    (5, 195),
    (5, 362),
    (5, 382),
    (6, 133),
    (6, 168),
    (6, 197),
    (6, 362),
    (7, 33),
    (7, 93),
    (7, 161),
    (7, 163),
    (7, 246),
    (10, 107),
    (10, 109),
    (10, 336),
    (10, 338),
    (13, 14),
    (13, 82),
    (13, 87),
    (13, 312),
    (13, 317),
    (14, 17),
    (14, 87),
    (14, 317),
    (17, 84),
    (17, 87),
    (17, 152),
    (17, 314),
    (17, 317),
    (19, 37),
    (19, 98),
    (19, 267),
    (21, 54),
    (21, 70),
    (21, 162),
    (33, 46),
    (33, 53),
    (33, 93),
    (33, 127),
    (33, 234),
    (33, 246),
    (37, 39),
    (37, 64),
    (37, 81),
    (37, 82),
    (37, 97),
    (37, 98),
    (37, 294),
    (37, 326),
    (37, 327),
    (39, 40),
    (39, 45),
    (39, 48),
    (39, 64),
    (39, 80),
    (39, 81),
    (39, 115),
    (39, 154),
    (39, 155),
    (39, 220),
    (39, 275),
    (39, 278),
    (39, 344),
    (39, 440),
    (40, 80),
    (40, 153),
    (40, 154),
    (40, 185),
    (40, 191),
    (40, 472),
    (45, 155),
    (45, 269),
    (45, 382),
    (46, 53),
    (46, 63),
    (46, 70),
    (46, 127),
    (48, 269),
    (48, 278),
    (48, 344),
    (52, 53),
    (52, 65),
    (52, 66),
    (52, 105),
    (52, 159),
    (52, 160),
    (52, 161),
    (53, 63),
    (53, 105),
    (53, 161),
    (53, 246),
    (54, 63),
    (54, 70),
    (54, 103),
    (55, 65),
    (55, 107),
    (55, 133),
    (55, 157),
    (55, 168),
    (55, 173),
    (55, 285),
    (55, 336),
    (58, 61),
    (58, 132),
    (58, 144),
    (58, 172),
    (61, 78),
    (61, 136),
    (61, 144),
    (61, 146),
    (61, 150),
    (61, 172),
    (61, 185),
    (61, 472),
    (63, 70),
    (63, 103),
    (63, 105),
    (64, 267),
    (64, 269),
    (64, 278),
    (64, 294),
    (65, 66),
    (65, 107),
    (65, 157),
    (65, 158),
    (65, 159),
    (65, 470),
    (66, 67),
    (66, 105),
    (66, 107),
    (66, 109),
    (67, 103),
    (67, 105),
    (67, 109),
    (70, 127),
    (70, 162),
    (78, 95),
    (78, 146),
    (78, 185),
    (78, 191),
    (80, 81),
    (80, 88),
    (80, 178),
    (80, 191),
    (81, 82),
    (81, 178),
    (82, 87),
    (82, 178),
    (84, 87),
    (84, 148),
    (84, 152),
    (84, 178),
    (84, 181),
    (87, 178),
    (88, 91),
    (88, 95),
    (88, 178),
    (88, 181),
    (88, 191),
    (91, 95),
    (91, 146),
    (91, 149),
    (91, 176),
    (91, 181),
    (93, 132),
    (93, 163),
    (93, 234),
    (95, 146),
    (95, 191),
    (97, 267),
    (97, 326),
    (98, 267),
    (98, 327),
    (103, 105),
    (107, 109),
    (107, 285),
    (107, 336),
    (115, 269),
    (115, 344),
    (115, 440),
    (127, 162),
    (127, 234),
    (132, 144),
    (132, 163),
    (133, 155),
    (133, 168),
    (133, 173),
    (133, 195),
    (133, 197),
    (136, 150),
    (136, 172),
    (144, 145),
    (144, 163),
    (144, 471),
    (144, 472),
    (145, 158),
    (145, 159),
    (145, 470),
    (145, 471),
    (145, 472),
    (146, 149),
    (146, 150),
    (148, 152),
    (148, 176),
    (148, 181),
    (149, 150),
    (149, 176),
    (152, 314),
    (152, 377),
    (153, 154),
    (153, 158),
    (153, 469),
    (153, 472),
    (154, 155),
    (154, 157),
    (154, 173),
    (154, 469),
    (155, 173),
    (157, 158),
    (157, 173),
    (157, 469),
    (158, 469),
    (158, 470),
    (158, 472),
    (159, 160),
    (159, 470),
    (159, 471),
    (160, 161),
    (160, 471),
    (161, 163),
    (161, 246),
    (161, 471),
    (163, 471),
    (168, 285),
    (168, 362),
    (176, 181),
    (178, 181),
    (185, 191),
    (185, 472),
    (195, 197),
    (195, 362),
    (197, 362),
    (220, 269),
    (220, 275),
    (220, 440),
    (249, 263),
    (249, 323),
    (249, 388),
    (249, 390),
    (249, 466),
    (251, 284),
    (251, 300),
    (251, 389),
    (263, 276),
    (263, 283),
    (263, 323),
    (263, 356),
    (263, 454),
    (263, 466),
    (267, 269),
    (267, 294),
    (267, 311),
    (267, 312),
    (267, 326),
    (267, 327),
    (269, 270),
    (269, 275),
    (269, 278),
    (269, 310),
    (269, 311),
    (269, 344),
    (269, 381),
    (269, 382),
    (269, 440),
    (270, 310),
    (270, 380),
    (270, 381),
    (270, 409),
    (270, 415),
    (270, 477),
    (276, 283),
    (276, 293),
    (276, 300),
    (276, 356),
    (282, 283),
    (282, 295),
    (282, 296),
    (282, 334),
    (282, 386),
    (282, 387),
    (282, 388),
    (283, 293),
    (283, 334),
    (283, 388),
    (283, 466),
    (284, 293),
    (284, 300),
    (284, 332),
    (285, 295),
    (285, 336),
    (285, 362),
    (285, 384),
    (285, 398),
    (288, 291),
    (288, 361),
    (288, 373),
    (288, 397),
    (291, 308),
    (291, 365),
    (291, 373),
    (291, 375),
    (291, 379),
    (291, 397),
    (291, 409),
    (291, 477),
    (293, 300),
    (293, 332),
    (293, 334),
    (295, 296),
    (295, 336),
    (295, 384),
    (295, 385),
    (295, 386),
    (295, 475),
    (296, 297),
    (296, 334),
    (296, 336),
    (296, 338),
    (297, 332),
    (297, 334),
    (297, 338),
    (300, 356),
    (300, 389),
    (308, 324),
    (308, 375),
    (308, 409),
    (308, 415),
    (310, 311),
    (310, 318),
    (310, 402),
    (310, 415),
    (311, 312),
    (311, 402),
    (312, 317),
    (312, 402),
    (314, 317),
    (314, 377),
    (314, 402),
    (314, 405),
    (317, 402),
    (318, 321),
    (318, 324),
    (318, 402),
    (318, 405),
    (318, 415),
    (321, 324),
    (321, 375),
    (321, 378),
    (321, 400),
    (321, 405),
    (323, 361),
    (323, 390),
    (323, 454),
    (324, 375),
    (324, 415),
    (332, 334),
    (336, 338),
    (356, 389),
    (356, 454),
    (361, 373),
    (361, 390),
    (362, 382),
    (362, 398),
    (365, 379),
    (365, 397),
    (373, 374),
    (373, 390),
    (373, 474),
    (373, 477),
    (374, 385),
    (374, 386),
    (374, 474),
    (374, 475),
    (374, 477),
    (375, 378),
    (375, 379),
    (377, 400),
    (377, 405),
    (378, 379),
    (378, 400),
    (380, 381),
    (380, 385),
    (380, 476),
    (380, 477),
    (381, 382),
    (381, 384),
    (381, 398),
    (381, 476),
    (382, 398),
    (384, 385),
    (384, 398),
    (384, 476),
    (385, 475),
    (385, 476),
    (385, 477),
    (386, 387),
    (386, 474),
    (386, 475),
    (387, 388),
    (387, 474),
    (388, 390),
    (388, 466),
    (388, 474),
    (390, 474),
    (400, 405),
    (402, 405),
    (409, 415),
    (409, 477),
)

#: Cặp gương trái↔phải của 160 điểm khung — `anatomy.MIRROR` THU HẸP, không phải bảng thứ hai.
#: Bản chép tay cũ ghép theo topology vòng và lệch `anatomy.MIRROR` ở 18 id (14 điểm cánh mũi tự
#: soi gương, 4 điểm vòng mống mắt); hai vật mang cùng một sự thật thì sẽ lệch — nay chỉ một.
MIRROR: dict[int, int] = {i: int(_GUONG[i]) for i in sorted(KEY_POINTS)}

#: Viền mặt lớp KHUNG — hiển thị/đo LUÔN qua `project_outline`.
OUTLINE_IDS: tuple[int, ...] = (10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109)



def _ray_hits(b: np.ndarray, ctr: np.ndarray, th: float):
    """
    Giao XA NHẤT của tia (`ctr`, hướng `th`) với đa giác KÍN `b`. Trả `(điểm, cạnh, t)` —
    `cạnh` là chỉ số đỉnh đầu của đoạn bị cắt, `t∈[0,1)` là vị trí trên đoạn đó.

    Vì sao phải là GIAO THẬT chứ không phải đỉnh gần nhất theo góc (bản cũ dùng
    `searchsorted`): đỉnh gần nhất nằm ở MỘT GÓC KHÁC, nên bán kính lấy về là bán kính của
    hướng khác. Đo lại trên 14 ảnh demo: sai số đó để lại chỗ hụt tới 0.218·IPD ở
    `demo_train_48` — tức gần 1/4 khoảng cách hai đồng tử, thấy rõ bằng mắt ở cung hàm.
    """
    d = np.array([np.cos(th), np.sin(th)])
    n = np.array([-d[1], d[0]])                     # pháp tuyến của tia
    A = b - ctr
    B = np.roll(b, -1, axis=0) - ctr
    sa, sb = A @ n, B @ n
    # Đoạn cắt tia khi hai đầu nằm khác phía. Lấy `<=0` một bên và `>0` bên kia để đỉnh nằm
    # ĐÚNG trên tia chỉ được tính MỘT lần (không thì ring có đỉnh lặp).
    hit = ((sa <= 0) & (sb > 0)) | ((sa > 0) & (sb <= 0))
    idx = np.nonzero(hit)[0]
    if idx.size == 0:
        return None
    t = sa[idx] / (sa[idx] - sb[idx])               # mẫu số khác 0 vì hai đầu khác dấu
    X = A[idx] + t[:, None] * (B[idx] - A[idx])
    r = X @ d
    keep = r > 0.0                                  # chỉ nửa tia THUẬN hướng
    if not keep.any():
        return None
    idx, t, X, r = idx[keep], t[keep], X[keep], r[keep]
    j = int(np.argmax(r))                           # XA NHẤT: silhouette ngoài cùng
    return X[j] + ctr, int(idx[j]), float(t[j])


def project_outline(mesh_xy: np.ndarray, boundary_xy: np.ndarray) -> np.ndarray:
    """
    Chiếu OUTLINE_IDS lên `face_boundary` theo tia từ tâm đường bao. Đây là LUẬT: vòng oval
    thô ở mặt nghiêng nằm sau silhouette má xa — lỗi bị bắt đi bắt lại cho tới khi phép chiếu
    này thành đường duy nhất. `mesh_xy` (478,2) pixel; `boundary_xy` (N,2) cùng hệ.

    Trả đúng 36 điểm, thứ tự OUTLINE_IDS (= thứ tự VÒNG của FACEMESH_FACE_OVAL — kiểm máy ở
    `tests/test_landmark_coverage.py`), nên UI thay thẳng toạ độ theo id mà topology vẫn là
    bảng chính thức của MediaPipe.
    """
    return _project_outline_full(mesh_xy, boundary_xy)[0]


def _project_outline_full(mesh_xy: np.ndarray, boundary_xy: np.ndarray):
    """`project_outline` + vị trí cung `(cạnh, t)` của từng điểm — dùng để dựng vành dày."""
    b = np.asarray(boundary_xy, np.float64)
    ctr = b.mean(axis=0)
    ang = np.arctan2(b[:, 1] - ctr[1], b[:, 0] - ctr[0])
    order = np.argsort(ang)
    ang_s, b_s = ang[order], b[order]
    out, arc = [], []
    for pid in OUTLINE_IDS:
        p = np.asarray(mesh_xy[pid], np.float64)
        th = float(np.arctan2(p[1] - ctr[1], p[0] - ctr[0]))
        h = _ray_hits(b, ctr, th)
        if h is None:
            # Đường bao không bao quanh tâm ở hướng này (chỉ xảy ra với contour vỡ). Rơi về
            # đỉnh gần nhất theo góc như bản cũ — thà lệch một chút còn hơn thủng vòng.
            k = int(np.searchsorted(ang_s, th)) % len(ang_s)
            out.append(b_s[k])
            arc.append((int(order[k]), 0.0))
            continue
        pt, e, t = h
        out.append(pt)
        arc.append((e, t))
    return np.asarray(out, np.float64), arc


def outline_ring(mesh_xy: np.ndarray, boundary_xy: np.ndarray):
    """
    VÀNH MỞ RỘNG — vòng bao mặt DÀY, để lớp hiển thị "bao trọn" thay vì cắt góc.

    Trả `(ring, anchors)`:
      · `ring`    (M,2) — đi ĐÚNG trên `face_boundary`, neo tại 36 điểm đã chiếu.
      · `anchors` (36,) — chỉ số của từng OUTLINE_IDS bên trong `ring`.

    Vì sao cần: nối thẳng 36 điểm đã chiếu là một đa giác 36 cạnh, và DÂY CUNG của nó cắt vào
    trong đường bao 192 đỉnh. Đo trên 14 ảnh demo, riêng phần cắt góc đó còn để hụt tới
    0.099·IPD (`demo_train_3`) sau khi phép chiếu đã đúng. Đi theo đỉnh biên giữa hai neo thì
    phần hụt đó về 0 — mà vẫn KHÔNG tự chế đường nối nào: cung ở giữa là chính đường bao đo
    được, hai đầu là hai id oval chính thức.
    """
    b = np.asarray(boundary_xy, np.float64)
    pts, arc = _project_outline_full(mesh_xy, b)
    n = len(b)
    if n < 3:
        return pts, np.arange(len(pts))

    pos = np.array([e + t for e, t in arc], np.float64)      # vị trí cung, đơn vị "chỉ số đỉnh"
    # HƯỚNG ĐI của đường bao có thể ngược với thứ tự vòng OUTLINE_IDS. Chọn hướng nào làm cho
    # 36 neo đi ĐÚNG MỘT VÒNG: tổng bước tiến ≈ n. Hướng sai cho tổng ≈ 35n.
    fwd = float(np.sum((np.roll(pos, -1) - pos) % n))
    forward = abs(fwd - n) <= abs((len(pos) * n - fwd) - n)

    ring: list[np.ndarray] = []
    anchors: list[int] = []
    for k in range(len(pts)):
        anchors.append(len(ring))
        ring.append(pts[k])
        e0, t0 = arc[k]
        e1, t1 = arc[(k + 1) % len(pts)]
        if forward:
            # đỉnh e0+1 … e1 (bao gồm e1) theo chiều tăng
            j = (e0 + 1) % n
            stop = (e1 + 1) % n
        else:
            j = e0
            stop = e1
        guard = 0
        while j != stop and guard < n:
            ring.append(b[j])
            j = (j + 1) % n if forward else (j - 1) % n
            guard += 1
    return np.asarray(ring, np.float64), np.asarray(anchors, np.int64)


__all__ = ["KEY_POINTS", "SKELETON", "MESH_EDGES", "MIRROR", "OUTLINE_IDS",
           "project_outline", "outline_ring"]
