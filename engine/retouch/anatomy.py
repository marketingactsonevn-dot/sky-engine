"""
BẢNG TRA GIẢI PHẪU — mỗi slider bóp mặt cần những landmark MediaPipe NÀO.

Sinh tự động, đã kiểm chứng bằng hình trong cùng thư mục này (một PNG mỗi slider).

QUY ƯỚC BÊN — ĐÃ ĐO, KHÁC VỚI BÌNH LUẬN TRONG masks.FaceFrame.side():
    Hậu tố `_l` = MediaPipe LEFT = mắt TRÁI CỦA NGƯỜI ĐƯỢC CHỤP = u DƯƠNG
    trong `Face.to_canonical`. Đo được: landmark 473 (tâm mống mắt LEFT) nằm ở
    u = +0.500 đúng theo định nghĩa. Trên ảnh không lật, bên đó hiện ở nửa PHẢI
    của khung hình — nên bình luận `side()` ("+1 cho bên trái ảnh") ghi ngược.

CÂN TRÁI/PHẢI THEO CẤU TRÚC: mọi tập `_l` sinh ra bằng `MIRROR` từ tập `_r`, và
mọi tập ở giữa mặt ĐÓNG dưới phép gương. Nên hai bên luôn có SỐ ĐIỂM BẰNG NHAU —
không thể lệch, khác hẳn cách lấy thưa `face.pts[::12]` hiện tại.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

#: Bảng gương chỉ số MediaPipe: MIRROR[i] là điểm đối xứng của i qua trục dọc mặt. NGUỒN DUY
#: NHẤT của engine — `keyframe.MIRROR` (160 điểm khung) là bảng này thu hẹp lại, không chép tay.
#: Suy ra bằng duyệt topology TESSELATION từ 66 cặp hạt giống đã biết, rồi phân xử
#: bằng hình học ĐÃ KHỬ YAW (xoay điểm quanh trục dọc bằng chính yaw MediaPipe trả).
#: Kiểm chứng: involution 478/478; sai số gương trung vị 0.042 IPD, p90 0.111 IPD.
#: KHÔNG khử yaw thì bất đối xứng đo được 0.18–0.36 IPD và phép ghép cặp sai hàng loạt.
#: VÒNG MỐNG MẮT sửa 23/09: bản cũ ghép 469↔474, 471↔476 (cùng vị trí chỉ số) — trên ảnh trực
#: diện demo_train_26 cặp ấy lệch 0,205 IPD sau phản xạ, cặp đúng 469↔476, 471↔474 lệch
#: 0,001–0,003 IPD. `tests/test_guong_mot_nguon.py` canh cả hai điều.
MIRROR = np.array([
    0, 1, 2, 248, 4, 5, 6, 249, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
    250, 251, 252, 253, 254, 255, 256, 257, 258, 260, 259, 261, 262, 263, 264, 372, 266, 267, 268, 269,
    270, 271, 272, 273, 274, 275, 276, 277, 278, 331, 280, 281, 282, 283, 284, 285, 286, 287, 288, 289,
    290, 291, 292, 293, 294, 295, 296, 297, 298, 299, 300, 301, 302, 303, 304, 305, 306, 307, 308, 309,
    310, 311, 312, 313, 314, 315, 316, 317, 318, 319, 320, 321, 322, 323, 94, 324, 325, 326, 327, 328,
    329, 330, 279, 332, 333, 334, 335, 336, 337, 338, 339, 340, 341, 342, 343, 344, 345, 346, 347, 348,
    349, 350, 351, 352, 353, 354, 355, 356, 357, 358, 359, 360, 361, 362, 363, 364, 365, 366, 367, 368,
    369, 370, 371, 265, 373, 374, 375, 376, 377, 378, 379, 151, 152, 380, 381, 382, 383, 384, 385, 386,
    387, 388, 389, 390, 164, 391, 392, 393, 168, 394, 395, 396, 397, 398, 399, 175, 400, 401, 402, 403,
    404, 405, 406, 407, 408, 409, 410, 411, 412, 413, 414, 415, 416, 417, 418, 195, 419, 197, 420, 199,
    200, 421, 422, 423, 424, 425, 426, 427, 428, 429, 430, 431, 432, 433, 434, 435, 436, 437, 438, 439,
    440, 441, 442, 443, 444, 445, 446, 447, 448, 449, 450, 451, 452, 453, 454, 455, 456, 457, 458, 459,
    460, 461, 462, 463, 464, 465, 466, 467, 3, 7, 20, 21, 22, 23, 24, 25, 26, 27, 28, 30,
    29, 31, 32, 33, 34, 143, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 102,
    50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69,
    70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89,
    90, 91, 92, 93, 95, 96, 97, 98, 99, 100, 101, 49, 103, 104, 105, 106, 107, 108, 109, 110,
    111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130,
    131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141, 142, 35, 144, 145, 146, 147, 148, 149, 150,
    153, 154, 155, 156, 157, 158, 159, 160, 161, 162, 163, 165, 166, 167, 169, 170, 171, 172, 173, 174,
    176, 177, 178, 179, 180, 181, 182, 183, 184, 185, 186, 187, 188, 189, 190, 191, 192, 193, 194, 196,
    198, 201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 213, 214, 215, 216, 217, 218, 219,
    220, 221, 222, 223, 224, 225, 226, 227, 228, 229, 230, 231, 232, 233, 234, 235, 236, 237, 238, 239,
    240, 241, 242, 243, 244, 245, 246, 247, 473, 476, 475, 474, 477, 468, 471, 470, 469, 472,
], dtype=np.int32)


# ── cụm giải phẫu cơ sở (khai NỬA `_r`; nửa `_l` = MIRROR của nó) ─────────────────
# BẢNG TRA giải phẫu ĐẦY ĐỦ, không phải danh sách «đang dùng»: vài mục (OVAL_BROWTOP_R…, NOSE_MID,
# NOSE_TIP_R) chưa slider nào đọc — giữ có chủ đích để bảng không thủng giữa chừng.
OVAL_BROWTOP_R = [103, 67]
OVAL_TEMPLE_R = [54, 21, 162]
OVAL_ZYGO_R = [127, 234]
OVAL_CHEEK_R = [93, 132]
OVAL_GONION_R = [58, 172]
OVAL_JAWLINE_R = [136, 150]
OVAL_CHINSIDE_R = [149, 176, 148]
TEMPLE_IN_R = [68, 71, 139, 156, 70, 63, 104, 69]
ZYGO_IN_R = [34, 143, 116, 117, 111, 35, 227, 137, 123, 118, 100, 101, 119, 120]
BUCCAL_IN_R = [147, 177, 213, 192, 215, 187, 205, 50, 36, 206, 207, 216]
GONION_IN_R = [138, 214, 135, 210, 212, 202, 169, 211, 43, 57]
JAWLOW_IN_R = [170, 140, 171, 204, 194, 32, 208, 201, 182, 83, 106]
CHIN_MID = [152, 175, 199, 200, 18, 17, 16, 15]
FORE_MID = [10, 151, 9, 8, 107, 108, 109]
EYE_RIM_R = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7]
EYE_LIDUP_R = [247, 30, 29, 27, 28, 56, 190, 189, 221, 222, 223, 224, 225, 113, 226, 130, 25, 110, 24]
EYE_LIDLO_R = [23, 22, 26, 112, 243, 244, 233, 232, 231, 230, 229, 228, 31, 124]
BROW_LOW_R = [46, 53, 52, 65, 55]
BROW_UP_R = [70, 63, 105, 66, 107]
BROW_ABOVE_R = [68, 104, 69, 108]
NOSE_MID = [168, 6, 197, 195, 5, 4, 1, 19, 94, 2, 164]
NOSE_BRIDGE_R = [193, 245, 188, 122, 196, 174, 236, 3, 51, 198, 217, 114, 128]
NOSE_ALA_R = [129, 49, 131, 102, 48, 115, 220, 45, 64, 98, 97, 219, 235, 209, 142, 240, 75, 60, 99, 166]
NOSE_TIP_R = [44, 125, 141, 242, 241, 238, 239, 79, 20, 237, 218]
LIP_OUTUP_R = [61, 185, 40, 39, 37]
LIP_OUTLO_R = [146, 91, 181, 84]
LIP_INUP_R = [78, 191, 80, 81, 82]
LIP_INLO_R = [95, 88, 178, 87]
LIP_MID = [0, 13, 14, 17, 12, 15, 16, 11]
LIP_CORNER_R = [61, 76, 62, 78, 95, 146, 91, 185, 40, 57, 43, 212, 202, 204, 186, 92, 165]
PERIORAL_R = [165, 167, 92, 186, 57, 43, 106, 182, 83, 203, 206, 216, 212, 202]


#: slider -> chỉ số landmark. 65 mục; ba khoá TOÀN CỤC (`face_size`, `feature_spacing`,
#: `symmetrize`) cố ý VẮNG vì chúng không có "vùng" để soi — chênh 65 vs 68 khoá SPEC là chỗ đó.
SLIDER_LANDMARKS: dict[str, list[int]] = {
    "temple_r": [21, 54, 63, 68, 69, 70, 71, 104, 139, 156, 162],
    "cheekbone_r": [34, 35, 100, 101, 111, 116, 117, 118, 119, 120, 123, 127, 137, 143, 227, 234],
    "face_r": [34, 35, 36, 50, 93, 100, 101, 111, 116, 117, 118, 119, 120, 123, 127, 132, 137, 143, 147,
                    177, 187, 192, 205, 206, 207, 213, 215, 216, 227, 234],
    "face_width_r": [21, 34, 35, 36, 50, 54, 58, 63, 68, 69, 70, 71, 93, 100, 101, 104, 111, 116, 117, 118, 119,
                          120, 123, 127, 132, 137, 139, 143, 147, 156, 162, 172, 177, 187, 192, 205, 206, 207, 213,
                          215, 216, 227, 234],
    "jaw_r": [43, 57, 58, 135, 136, 138, 150, 169, 172, 202, 210, 211, 212, 214],
    "v_shape_r": [32, 83, 106, 136, 140, 148, 149, 150, 170, 171, 176, 182, 194, 201, 204, 208],
    "chin_shape_r": [32, 83, 140, 148, 149, 171, 176, 182, 194, 201, 204, 208],
    "eye_size_r": [7, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 33, 56, 110, 112, 113, 124, 130, 133, 144, 145,
                        153, 154, 155, 157, 158, 159, 160, 161, 163, 173, 189, 190, 221, 222, 223, 224, 225, 226,
                        228, 229, 230, 231, 232, 233, 243, 244, 246, 247],
    "eye_height_r": [7, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 33, 56, 110, 112, 113, 124, 130, 133, 144, 145,
                          153, 154, 155, 157, 158, 159, 160, 161, 163, 173, 189, 190, 221, 222, 223, 224, 225, 226,
                          228, 229, 230, 231, 232, 233, 243, 244, 246, 247],
    "eye_width_r": [7, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 33, 56, 110, 112, 113, 124, 130, 133, 144, 145,
                         153, 154, 155, 157, 158, 159, 160, 161, 163, 173, 189, 190, 221, 222, 223, 224, 225, 226,
                         228, 229, 230, 231, 232, 233, 243, 244, 246, 247],
    "eye_tilt_r": [7, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 33, 56, 110, 112, 113, 124, 130, 133, 144, 145,
                        153, 154, 155, 157, 158, 159, 160, 161, 163, 173, 189, 190, 221, 222, 223, 224, 225, 226,
                        228, 229, 230, 231, 232, 233, 243, 244, 246, 247],
    "brow_height_r": [46, 52, 53, 55, 63, 65, 66, 68, 69, 70, 104, 105, 107, 108],
    "brow_tilt_r": [46, 52, 53, 55, 63, 65, 66, 68, 69, 70, 104, 105, 107, 108],
    "temple_l": [251, 284, 293, 298, 299, 300, 301, 333, 368, 383, 389],
    "cheekbone_l": [264, 265, 329, 330, 340, 345, 346, 347, 348, 349, 352, 356, 366, 372, 447, 454],
    "face_l": [264, 265, 266, 280, 323, 329, 330, 340, 345, 346, 347, 348, 349, 352, 356, 361, 366, 372,
                    376, 401, 411, 416, 425, 426, 427, 433, 435, 436, 447, 454],
    "face_width_l": [251, 264, 265, 266, 280, 284, 288, 293, 298, 299, 300, 301, 323, 329, 330, 333, 340, 345,
                          346, 347, 348, 349, 352, 356, 361, 366, 368, 372, 376, 383, 389, 397, 401, 411, 416, 425,
                          426, 427, 433, 435, 436, 447, 454],
    "jaw_l": [273, 287, 288, 364, 365, 367, 379, 394, 397, 422, 430, 431, 432, 434],
    "v_shape_l": [262, 313, 335, 365, 369, 377, 378, 379, 395, 396, 400, 406, 418, 421, 424, 428],
    "chin_shape_l": [262, 313, 369, 377, 378, 396, 400, 406, 418, 421, 424, 428],
    "eye_size_l": [249, 252, 253, 254, 255, 256, 257, 258, 259, 260, 261, 263, 286, 339, 341, 342, 353, 359,
                        362, 373, 374, 380, 381, 382, 384, 385, 386, 387, 388, 390, 398, 413, 414, 441, 442, 443,
                        444, 445, 446, 448, 449, 450, 451, 452, 453, 463, 464, 466, 467],
    "eye_height_l": [249, 252, 253, 254, 255, 256, 257, 258, 259, 260, 261, 263, 286, 339, 341, 342, 353, 359,
                          362, 373, 374, 380, 381, 382, 384, 385, 386, 387, 388, 390, 398, 413, 414, 441, 442, 443,
                          444, 445, 446, 448, 449, 450, 451, 452, 453, 463, 464, 466, 467],
    "eye_width_l": [249, 252, 253, 254, 255, 256, 257, 258, 259, 260, 261, 263, 286, 339, 341, 342, 353, 359,
                         362, 373, 374, 380, 381, 382, 384, 385, 386, 387, 388, 390, 398, 413, 414, 441, 442, 443,
                         444, 445, 446, 448, 449, 450, 451, 452, 453, 463, 464, 466, 467],
    "eye_tilt_l": [249, 252, 253, 254, 255, 256, 257, 258, 259, 260, 261, 263, 286, 339, 341, 342, 353, 359,
                        362, 373, 374, 380, 381, 382, 384, 385, 386, 387, 388, 390, 398, 413, 414, 441, 442, 443,
                        444, 445, 446, 448, 449, 450, 451, 452, 453, 463, 464, 466, 467],
    "brow_height_l": [276, 282, 283, 285, 293, 295, 296, 298, 299, 300, 333, 334, 336, 337],
    "brow_tilt_l": [276, 282, 283, 285, 293, 295, 296, 298, 299, 300, 333, 334, 336, 337],
    # ── thanh MẮT mới. LUẬT KHÁC vòng đồng bộ ở cuối file (`moving ∪ spine`): ở đây là
    #    `moving ∪ vùng`, vì tập moving của chúng quá nhỏ (3–4 điểm) và `protect.envelope()`
    #    dựng bao ảnh hưởng THẲNG từ bảng này. Ba con số đã kiểm, không phải ước lượng —
    #    |EYE_LANDMARKS| = 98, ngưỡng `OWN_THRESHOLD` 12% = 11.76 điểm:
    #      eyeball_size 16/98 = 16.3% ✓ · eye_corner_* 13/98 = 13.3% ✓ · eye_position 24/98 ✓
    #    Bỏ 386 và 374 khỏi hai mục khoé thì còn 11/98 = 11.2% ⇒ TRƯỢT ngưỡng ⇒ lớp SOFT lông
    #    mi (`d_lash`, sàn LASH_FLOOR 0.35) được nhân vào và dìm thanh khoé còn 35% ngay tại
    #    đường mi. Hai chỉ số đó có mặt dù không nằm trong `moving_landmarks` chính vì vậy.
    "eyeball_size_l": [249, 263, 362, 373, 374, 380, 381, 382, 384, 385, 386, 387, 388, 390,
                       398, 466, 474, 475, 476, 477],
    "eyeball_size_r": [7, 33, 133, 144, 145, 153, 154, 155, 157, 158, 159, 160, 161, 163, 173,
                       246, 469, 470, 471, 472],
    "eye_corner_in_l": [256, 341, 362, 374, 380, 381, 382, 384, 385, 386, 398, 463, 464,
                        474, 475, 476, 477],
    "eye_corner_in_r": [26, 112, 133, 145, 153, 154, 155, 157, 158, 159, 173, 243, 244,
                        469, 470, 471, 472],
    "eye_corner_out_l": [249, 255, 263, 339, 359, 373, 374, 386, 387, 388, 390, 446, 466,
                         474, 475, 476, 477],
    "eye_corner_out_r": [7, 25, 33, 110, 130, 144, 145, 159, 160, 161, 163, 226, 246,
                         469, 470, 471, 472],
    "eye_position_l": [249, 257, 260, 261, 263, 286, 341, 362, 373, 374, 380, 381, 382, 384,
                       385, 386, 387, 388, 390, 398, 446, 450, 466, 467, 474, 475, 476, 477],
    "eye_position_r": [7, 27, 29, 31, 33, 56, 112, 133, 144, 145, 153, 154, 155, 157, 158, 159,
                       160, 161, 163, 173, 226, 230, 246, 247, 469, 470, 471, 472],
    "eye_distance_l": [249, 257, 260, 261, 263, 286, 341, 362, 373, 374, 380, 381, 382, 384,
                       385, 386, 387, 388, 390, 398, 446, 450, 466, 467, 474, 475, 476, 477],
    "eye_distance_r": [7, 27, 29, 31, 33, 56, 112, 133, 144, 145, 153, 154, 155, 157, 158, 159,
                       160, 161, 163, 173, 226, 230, 246, 247, 469, 470, 471, 472],
    # ── cung Cupid. Cột giữa (0, 11, 12, 13) có mặt DÙ là neo: xem phép tính owns() 6/44 =
    #    13.6% trong `why=` của spec.
    "cupid_bow": [0, 11, 12, 13, 37, 72, 267, 302],
    "nose_width": [1, 2, 4, 19, 45, 48, 49, 60, 64, 75, 94, 97, 98, 99, 102, 115, 129, 131, 142, 166, 209, 219,
                        220, 235, 240, 275, 278, 279, 290, 294, 305, 326, 327, 328, 331, 344, 358, 360, 371, 392,
                        429, 439, 440, 455, 460],
    "nose_bridge_width": [3, 5, 6, 51, 114, 122, 128, 168, 174, 188, 193, 195, 196, 197, 198, 217, 236, 245, 248, 281,
                               343, 351, 357, 399, 412, 417, 419, 420, 437, 456, 465],
    "nose_length": [1, 2, 3, 4, 5, 6, 19, 20, 44, 45, 48, 49, 51, 60, 64, 75, 79, 94, 97, 98, 99, 102, 114, 115,
                         122, 125, 128, 129, 131, 141, 142, 164, 166, 168, 174, 188, 193, 195, 196, 197, 198, 209,
                         217, 218, 219, 220, 235, 236, 237, 238, 239, 240, 241, 242, 245, 248, 250, 274, 275, 278,
                         279, 281, 290, 294, 305, 309, 326, 327, 328, 331, 343, 344, 351, 354, 357, 358, 360, 370,
                         371, 392, 399, 412, 417, 419, 420, 429, 437, 438, 439, 440, 455, 456, 457, 458, 459, 460,
                         461, 462, 465],
    "nose_tip_size": [1, 2, 4, 5, 19, 20, 44, 45, 79, 94, 125, 141, 218, 237, 238, 239, 241, 242, 250, 274, 275,
                           309, 354, 370, 438, 457, 458, 459, 461, 462],
    "nose_tip_lift": [1, 2, 4, 5, 19, 20, 44, 79, 94, 125, 141, 164, 218, 237, 238, 239, 241, 242, 250, 274, 309,
                           354, 370, 438, 457, 458, 459, 461, 462],
    "mouth_size": [0, 11, 12, 13, 14, 15, 16, 17, 37, 39, 40, 61, 78, 80, 81, 82, 84, 87, 88, 91, 95, 146, 178,
                        181, 185, 191, 267, 269, 270, 291, 308, 310, 311, 312, 314, 317, 318, 321, 324, 375, 402,
                        405, 409, 415],
    "mouth_width": [37, 39, 40, 43, 57, 61, 62, 76, 78, 84, 91, 92, 95, 146, 165, 181, 185, 186, 202, 204, 212,
                         267, 269, 270, 273, 287, 291, 292, 306, 308, 314, 321, 322, 324, 375, 391, 405, 409, 410,
                         422, 424, 432],
    "upper_lip": [0, 11, 12, 13, 37, 39, 40, 61, 78, 80, 81, 82, 164, 185, 191, 267, 269, 270, 291, 308, 310,
                       311, 312, 409, 415],
    "lower_lip": [14, 15, 16, 17, 18, 84, 87, 88, 91, 95, 146, 178, 181, 314, 317, 318, 321, 324, 375, 402,
                       405],
    "mouth_position": [0, 11, 12, 13, 14, 15, 16, 17, 37, 39, 40, 43, 57, 61, 78, 80, 81, 82, 83, 84, 87, 88, 91,
                            92, 95, 106, 146, 165, 167, 178, 181, 182, 185, 186, 191, 202, 203, 206, 212, 216, 267, 269,
                            270, 273, 287, 291, 308, 310, 311, 312, 313, 314, 317, 318, 321, 322, 324, 335, 375, 391,
                            393, 402, 405, 406, 409, 410, 415, 422, 423, 426, 432, 436],
    "mouth_corner_lift": [40, 43, 57, 61, 62, 76, 78, 91, 92, 95, 146, 165, 185, 186, 202, 204, 212, 270, 273, 287,
                               291, 292, 306, 308, 321, 322, 324, 375, 391, 409, 410, 422, 424, 432],
    "chin_taper": [15, 16, 17, 18, 32, 140, 148, 149, 152, 171, 175, 176, 194, 199, 200, 201, 208, 262, 369,
                        377, 378, 396, 400, 418, 421, 428],
    "chin_length": [15, 16, 17, 18, 32, 83, 140, 148, 149, 152, 171, 175, 176, 182, 194, 199, 200, 201, 204,
                         208, 262, 313, 369, 377, 378, 396, 400, 406, 418, 421, 424, 428],
    "jaw_length": [15, 16, 17, 18, 32, 83, 106, 136, 140, 148, 149, 150, 152, 170, 171, 175, 176, 182, 194,
                        199, 200, 201, 204, 208, 262, 313, 335, 365, 369, 377, 378, 379, 395, 396, 400, 406, 418,
                        421, 424, 428],
    "double_chin": [15, 16, 17, 18, 32, 136, 140, 148, 149, 150, 152, 171, 175, 176, 194, 199, 200, 201, 208,
                         262, 365, 369, 377, 378, 379, 396, 400, 418, 421, 428],
    "forehead_height": [8, 9, 10, 21, 54, 63, 66, 67, 68, 69, 70, 103, 104, 105, 107, 108, 109, 151, 251, 284, 293,
                             296, 297, 298, 299, 300, 332, 333, 334, 336, 337, 338],
    "midface_length": [1, 2, 3, 4, 5, 6, 7, 19, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 33, 34, 35, 45, 48, 49, 51,
                            56, 60, 64, 75, 94, 97, 98, 99, 100, 101, 102, 110, 111, 112, 113, 114, 115, 116, 117, 118,
                            119, 120, 122, 123, 124, 128, 129, 130, 131, 133, 137, 142, 143, 144, 145, 153, 154, 155,
                            157, 158, 159, 160, 161, 163, 164, 166, 168, 173, 174, 188, 189, 190, 193, 195, 196, 197,
                            198, 209, 217, 219, 220, 221, 222, 223, 224, 225, 226, 227, 228, 229, 230, 231, 232, 233,
                            235, 236, 240, 243, 244, 245, 246, 247, 248, 249, 252, 253, 254, 255, 256, 257, 258, 259,
                            260, 261, 263, 264, 265, 275, 278, 279, 281, 286, 290, 294, 305, 326, 327, 328, 329, 330,
                            331, 339, 340, 341, 342, 343, 344, 345, 346, 347, 348, 349, 351, 352, 353, 357, 358, 359,
                            360, 362, 366, 371, 372, 373, 374, 380, 381, 382, 384, 385, 386, 387, 388, 390, 392, 398,
                            399, 412, 413, 414, 417, 419, 420, 429, 437, 439, 440, 441, 442, 443, 444, 445, 446, 447,
                            448, 449, 450, 451, 452, 453, 455, 456, 460, 463, 464, 465, 466, 467],
    "lower_face_length": [0, 11, 12, 13, 14, 15, 16, 17, 18, 32, 40, 43, 57, 61, 62, 76, 78, 83, 91, 92, 95, 106, 136,
                               140, 146, 148, 149, 150, 152, 165, 167, 170, 171, 175, 176, 182, 185, 186, 194, 199, 200,
                               201, 202, 203, 204, 206, 208, 212, 216, 262, 270, 273, 287, 291, 292, 306, 308, 313, 321,
                               322, 324, 335, 365, 369, 375, 377, 378, 379, 391, 393, 395, 396, 400, 406, 409, 410, 418,
                               421, 422, 423, 424, 426, 428, 432, 436],
}




# =================================================================================================
# CONTOUR ĐỂ VẼ — dải điểm ĐÃ SẮP THEO THỨ TỰ GIẢI PHẪU, không phải tập rời
# =================================================================================================
#
# Khác `SLIDER_LANDMARKS` ở một điểm quyết định: các tập ở trên là TẬP (dùng để chọn điểm điều
# khiển, thứ tự không quan trọng), còn ở đây là ĐƯỜNG — nối sai thứ tự sẽ ra một mớ dây rối chứ
# không ra đường hàm. Thứ tự dưới đây đi dọc theo chính bộ phận đó.
#
# VÌ SAO CẦN: `Face.regions` chỉ có 6 nhóm (2 mắt, 2 mày, môi, mũi). Thiếu hàm, cằm, trán, gò má,
# thái dương — tức thiếu đúng những vùng mà nhóm slider viền mặt tác động, và cũng là những vùng
# đo được là hỏng nặng nhất. Không vẽ được chúng thì người dùng không có cách nào thấy engine
# hiểu đường hàm nằm ở đâu, và mọi phản hồi sẽ dừng ở "AI bắt sai" mà không chỉ ra được sai chỗ nào.
def _mir(seq: list[int]) -> list[int]:
    """Soi gương một ĐƯỜNG. Giữ nguyên THỨ TỰ — khác `M()` vốn trả tập đã sắp: một contour soi
    gương rồi sắp lại theo chỉ số sẽ thành đường zigzag chứ không còn là đường hàm."""
    return [int(MIRROR[i]) for i in seq]


CONTOURS: dict[str, list[int]] = {
    # Viền hàm, chạy từ thái dương xuống cằm. Đi theo đúng đường xương, mỗi bên một đường.
    "jaw_r":      [54, 21, 162, 127, 234, 93, 132, 58, 172, 136, 150, 149, 176, 148],
    "jaw_l":      _mir([54, 21, 162, 127, 234, 93, 132, 58, 172, 136, 150, 149, 176, 148]),
    # Cằm: dải giữa, từ mép dưới môi xuống đáy cằm.
    "chin":       [17, 16, 15, 18, 200, 199, 175, 152],
    # Trán: đường giữa từ đỉnh trán xuống sống mũi, cộng hai nhánh sang thái dương.
    "forehead":   [109, 108, 107, 9, 151, 10, 338, 337, 336, 296],
    # Gò má — đường lồi nhất của xương zygomatic, thứ tự từ trong ra ngoài.
    "cheek_r":    [117, 118, 119, 120, 100, 101, 116, 123, 137, 227],
    "cheek_l":    _mir([117, 118, 119, 120, 100, 101, 116, 123, 137, 227]),
    # Thái dương.
    "temple_r":   [104, 69, 70, 63, 68, 71, 139, 156],
    "temple_l":   _mir([104, 69, 70, 63, 68, 71, 139, 156]),
    # Sống mũi, từ gốc xuống chóp.
    "nose_bridge": [168, 6, 197, 195, 5, 4, 1],
}


# =================================================================================================
# VÒNG VIỀN MẶT GỐC — 36 ĐỈNH, THỨ TỰ HÌNH HỌC
# =================================================================================================
#
# VÌ SAO CẦN CÁI NÀY chứ không dùng `face.oval` (140 điểm đã nội suy): 140 điểm kia là kết quả
# LẤY MẪU LẠI theo chiều dài cung, nên chỉ số của chúng KHÔNG mang ý nghĩa giải phẫu và không
# soi gương được. 36 đỉnh gốc thì soi gương chính xác: đo được `MIRROR` ánh xạ đỉnh thứ k sang
# đỉnh thứ (36−k) mod 36 với cả 36/36 đỉnh. Nhờ vậy mọi cung `_l` cắt ra đều có cung `_r` ĐỐI
# XỨNG TUYỆT ĐỐI về số điểm — đúng điều kiện (c) mà bản cũ vi phạm (face_l 20 điểm vs face_r 11).
#
# Đi từ đỉnh trán (10) sang nửa TRÁI CỦA NGƯỜI ĐƯỢC CHỤP trước, xuống cằm (152) ở vị trí 18,
# rồi ngược lên nửa phải. Nhãn giải phẫu của từng đoạn ghi ngay dưới.
OVAL_ORDER: tuple[int, ...] = (
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377,
    152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
)

#: Đoạn cung (chỉ số TRONG `OVAL_ORDER`, bao gồm hai đầu) của từng vùng giải phẫu, nửa `_l`.
#: Nửa `_r` KHÔNG khai — sinh bằng `_mir()` nên không thể lệch.
OVAL_SEG_L: dict[str, tuple[int, int]] = {
    "forehead_side": (1, 3),     # 338 297 332   — trán bên, ngay dưới chân tóc
    "temple":        (3, 6),     # 332 284 251 389 — thái dương (frontotemporale)
    # BẮT ĐẦU Ở 7, KHÔNG Ở 6. Đỉnh 6 là landmark 389, đo được nằm ở v = −0.18…−0.27 IPD, tức
    # CAO HƠN khoé mắt ngoài (v ≈ 0.00) gần một phần tư IPD — đó là bờ hốc mắt ngoài / mào thái
    # dương, không phải cung gò má. Để nó trong cung thì plateau (trọng số 1.0) trùm lên ngang
    # tầm mắt, và «soi vùng» 04/08 cho ra đúng triệu chứng Đại ca báo: vệt gò má ĐÓNG ở đuôi
    # mắt và mi dưới, mũi tên cắt ngang tròng đen.
    #
    # Cắt xuống 7 thì cung là 356 → 454 → 323, đo được v = −0.02 → 0.22 → 0.48: đúng dải cung
    # gò má chạy từ ngang đuôi mắt xuống-về phía tai. Đỉnh 389 KHÔNG mất — nó thành support đầu
    # cung (`_oval_pair` đệm 2 đỉnh, tức 251 + 389), nên dải vuốt vẫn liền sang thái dương, chỉ
    # là ở đó trọng số đã giảm chứ không còn bằng 1.
    "cheekbone":     (7, 9),     # 356 454 323 — cung gò má (zygomatic arch)
    "midcheek":      (8, 12),    # 454 323 361 288 397 — má giữa xuống trước tai
    "jaw":           (11, 14),   # 288 397 365 379 — góc hàm (gonion) + thân hàm
    # DỪNG Ở 17, KHÔNG TỚI 18. Chỉ số 18 là landmark 152 — ĐỈNH CẰM, điểm NẰM TRÊN ĐƯỜNG GIỮA.
    #
    # Bản trước để (14, 18) và đó là nguyên nhân của lỗi "V-Shape làm biến dạng mặt dù chỉ kéo
    # ±30" mà Đại ca báo 31/07. Cơ chế, đo được trên ảnh BCPP_03062026 ở ±30:
    #
    #   · 152 tự soi gương (MIRROR[152] = 152), nên nó nằm trong cung của CẢ v_shape_l LẪN
    #     v_shape_r. Nó lại là đỉnh CUỐI của cung, tức nằm trong plateau (trọng số 1.0) của cả
    #     hai — `_contour_path` chỉ vuốt trên các support NGOÀI cung.
    #   · Ở đỉnh cằm, pháp tuyến viền mặt chỉ THẲNG XUỐNG. Nên hai nửa không triệt tiêu nhau
    #     theo chiều ngang rồi thôi — chúng CỘNG DỒN theo chiều dọc:
    #         v_shape_l dv = +0.0240 IPD   v_shape_r dv = +0.0300 IPD   tổng +0.0540 IPD
    #     tức 1.8× biên độ khai của MỘT bên, và toàn bộ là kéo dài cằm. Ở ±100 là 0.180 IPD.
    #     V-Shape trở thành một thanh "kéo dài cằm", đúng thứ người dùng thấy là méo mặt.
    #   · Hai nửa còn nhận `pose_gain` khác nhau (0.80 vs 1.00 ở yaw 10°) nên cú đẩy dọc ấy còn
    #     LỆCH sang một bên — cằm vừa dài ra vừa lệch.
    #   · 152 đồng thời nằm trong `fixed_anchors` (A_CHIN_MID) của chính v_shape: một điểm vừa
    #     được bảo "dịch 1.0" vừa được bảo "đứng yên".
    #
    # Cắt tới 17 thì: hai nửa KHÔNG còn điểm chung nào (14–17 soi gương ra 19–22), đỉnh cằm trở
    # thành support ở đuôi cung nên trọng số vuốt về 0 ĐÚNG TẠI ĐƯỜNG GIỮA, và mâu thuẫn
    # moving/fixed biến mất. Ý nghĩa giải phẫu cũng đúng hơn: "hội tụ về cằm" là gọt hai cạnh
    # hàm trước cho chúng gặp nhau ở cằm, không phải đẩy chính cái cằm đi.
    "vshape":        (14, 17),   # 379 378 400 377 — hàm trước, hội tụ VỀ cằm (không gồm cằm)
    "chinside":      (15, 18),   # 378 400 377 152 — cạnh cằm
}


def _oval_arc(a: int, b: int) -> list[int]:
    """Cắt một cung LIÊN TỤC của vòng viền mặt, có xử lý vòng qua đỉnh 0 (đỉnh trán)."""
    n = len(OVAL_ORDER)
    a, b = a % n, b % n
    if a <= b:
        return [OVAL_ORDER[i] for i in range(a, b + 1)]
    return [OVAL_ORDER[i % n] for i in range(a, b + n + 1)]


# ── vòng và cung có thứ tự của từng bộ phận (dùng làm "xương sống" của slider) ────────────────
#: Vòng mi mắt: khoé TRONG → mi trên → khoé NGOÀI → mi dưới → về khoé trong.
EYE_RING_L: tuple[int, ...] = (362, 398, 384, 385, 386, 387, 388, 466, 263,
                               249, 390, 373, 374, 380, 381, 382)
EYE_RING_R: tuple[int, ...] = tuple(_mir(list(EYE_RING_L)))

#: Chân mày, ĐẦU MÀY (medial) → ĐUÔI MÀY (lateral). Mép dưới và mép trên là hai đường riêng.
BROW_LO_L: tuple[int, ...] = (285, 295, 282, 283, 276)
BROW_UP_L: tuple[int, ...] = (336, 296, 334, 293, 300)
BROW_LO_R: tuple[int, ...] = tuple(_mir(list(BROW_LO_L)))
BROW_UP_R2: tuple[int, ...] = tuple(_mir(list(BROW_UP_L)))

#: Viền môi NGOÀI, tách thành hai cung: khoé phải → giữa → khoé trái.
LIP_UP_ARC: tuple[int, ...] = (61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291)
LIP_LO_ARC: tuple[int, ...] = (61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291)

#: Sống mũi + trụ mũi: GỐC (nasion) → chóp → chân mũi (subnasale).
NOSE_SPINE: tuple[int, ...] = (168, 6, 197, 195, 5, 4, 1, 19, 94, 2)

#: Vành mống mắt — KHÔNG BAO GIỜ được dịch. Đưa vào tập điểm dưới dạng neo cứng thì trường MLS
#: tự tôn trọng nó, thay vì phải sửa chữa sau bằng mask (mask chỉ dập được, không định hình được).
IRIS_RING_R: tuple[int, ...] = (469, 470, 471, 472)
IRIS_RING_L: tuple[int, ...] = (474, 475, 476, 477)


def _mset(*groups) -> tuple[int, ...]:
    """Hợp nhiều cụm thành TẬP đã sắp — thứ tự tất định, không phụ thuộc thứ tự gõ tay."""
    out: set[int] = set()
    for g in groups:
        out.update(int(i) for i in g)
    return tuple(sorted(out))


def _M(seq) -> tuple[int, ...]:
    """Soi gương một TẬP rồi sắp lại. Dùng cho `moving`/`support`, KHÔNG dùng cho xương sống."""
    return tuple(sorted(int(MIRROR[i]) for i in seq))


# =================================================================================================
# ĐẶC TẢ SLIDER — 68 CONTROL
# =================================================================================================
#
# VÌ SAO PHẢI CÓ CÁI NÀY, CHỨ KHÔNG PHẢI CHỈ MỘT DANH SÁCH LANDMARK
# ------------------------------------------------------------------------------------------------
# `SLIDER_LANDMARKS` ở trên trả lời "slider này ĐỘNG VÀO ĐÂU". Nó không trả lời được ba câu hỏi
# còn lại, và cả ba đều là nguyên nhân của những lỗi ĐÃ ĐO ĐƯỢC:
#
#   "dịch theo HƯỚNG nào"    → bản cũ suy hướng từ một đĩa tròn quanh một toạ độ cứng, nên
#                              `upper_lip` (v=0.90 trong bảng) rơi vào chân mũi (môi thật ở
#                              v=1.19–1.28) và người dùng kéo môi thì thấy cánh mũi méo.
#   "dịch BAO NHIÊU"         → biên độ đo được chỉ 1.8–5.6% IPD khi kéo hết cỡ, vì hàm suy giảm
#                              cosine tính từ TÂM nên chính những điểm cần dịch nhất (nằm ở rìa
#                              vùng) lại nhận trọng số gần 0.
#   "ĐƯỢC PHÉP động vào đâu" → không có khái niệm bảo vệ theo vùng, nên 24–40% tổng dịch chuyển
#                              của nhóm thái dương/gò má/hàm rơi lên MASK TÓC.
#
# BA THAY ĐỔI CẤU TRÚC SO VỚI `reshape.SLIDERS`
# ------------------------------------------------------------------------------------------------
# 1. TRỌNG SỐ THEO TƯ CÁCH THÀNH VIÊN, KHÔNG THEO KHOẢNG CÁCH TỚI MỘT TÂM.
#    Bản cũ: mọi điểm trong bán kính đều bị kéo. Đĩa bán kính 0.50 IPD đặt ở góc hàm CHẠM tới
#    khoé miệng (đo được: khoé miệng cách tâm `jaw_r` 0.43 IPD trên ảnh mẫu), nên bóp hàm thì
#    miệng đi theo. Bản này: chỉ điểm NẰM TRONG `moving` mới dịch, và trọng số tính theo vị trí
#    DỌC XƯƠNG SỐNG giải phẫu chứ không theo bán kính.
#
# 2. XƯƠNG SỐNG (`spine`) LÀ MỘT CUNG CÓ THỨ TỰ, KHÔNG PHẢI MỘT ĐIỂM.
#    Đường hàm là một CUNG. Một đĩa tròn không mô tả được nó: muốn phủ hết cung thì đĩa phải to,
#    mà đĩa to thì trùm sang miệng và tóc. Chiếu lên cung rồi lấy tham số chiều dài cung cho phép
#    plateau = 1.0 trên toàn bộ đoạn thuộc về slider và chỉ vuốt về 0 ở HAI ĐẦU CUNG.
#    Đây là thứ trả lại biên độ: điểm giữa cung nhận trọng số 1.0 thay vì 0.3–0.5.
#
# 3. TÂM ĐO TỪ CHÍNH TẬP ĐIỂM (trọng tâm `moving_landmarks`), KHÔNG PHẢI HẰNG SỐ.
#    Bản cũ khai `center` cứng và đo được lệch tới 0.96 IPD khỏi trọng tâm giải phẫu (v_shape_r).
#    Ở đây tâm ĐỊNH NGHĨA LÀ trọng tâm tập `moving` trên chính khuôn mặt đang xử lý, nên độ lệch
#    bằng 0 theo cấu trúc — không phải theo tinh chỉnh.
#
# SỐ ĐO — CŨ (`reshape.control_points` + `reshape.SLIDERS`) so với MỚI (`anatomy.build`)
# ------------------------------------------------------------------------------------------------
# 4 ảnh thật, cạnh dài 1400 px, IPD 159–290 px, yaw +10.0° / +15.3° / +20.7° / +16.3°.
# Trường dịch chuyển tính ở lưới 192² rồi nội suy lên, có `_guard_distance` như production.
# Cột "MAX" = dịch chuyển lớn nhất khi kéo slider tới 100, tính theo % IPD.
#
#   nhóm / slider          khai     CŨ  →  MỚI      ghi chú
#   face_width_r          12.0%   4.99 → 11.99      biên độ khai ra ĐÚNG bằng biên độ đo được
#   jaw_r                 11.0%   5.54 → 11.01
#   forehead_height       14.0%   7.23 → 14.03
#   double_chin           12.0%   4.60 → 12.08
#   cheekbone_r           10.0%   4.77 → 10.00
#   brow_height_r         10.0%   0.07 → 10.00      slider CHẾT ⇒ sống
#   brow_tilt_r            8.0°   0.00 →  9.36      engine chưa từng đọc ⇒ có định nghĩa
#   eye_tilt_r             5.0°   0.00 →  4.44
#   mouth_corner_lift      3.5%   0.00 →  3.54
#   nose_bridge_width      2.8%   0.00 →  2.72      0 điểm điều khiển ⇒ 26 điểm
#
#   nửa XA (`_l` khi yaw > 0) đo được 0.80 lần nửa gần — đúng `POSE_AMP_CLAMP[0]`, không phải
#   ngẫu nhiên: face 8.00/9.99, jaw 8.76/11.01, cheekbone 8.03/10.00, temple 6.34/8.02.
#
# ĐỘ TẬP TRUNG (khoảng cách trung bình có trọng số từ tập `moving`, IPD — thấp là gọn):
#   brow_tilt_l  1.74 → 0.67 · eye_tilt_l 1.84 → 0.79 · nose_bridge_width 1.55 → 0.47
#   mouth_corner_lift 1.73 → 0.74 · brow_height_r 0.81 → 0.60
#   (nhóm viền mặt đi NGƯỢC: face_l 0.32 → 0.70. Đó là hệ quả cố ý của plateau — cả một dải má
#    dịch cùng nhau thay vì chỉ vài điểm rời, và mặt người khi gầy đi thì đúng là cả dải má dịch.)
#
# LẤN SANG BỘ PHẬN KHÁC (% năng lượng rơi lên bao lồi mắt/môi/mũi mà slider không sở hữu):
#   brow_height_r 9.7 → 2.7 · upper_lip 6.8 → 5.0 · eye_size_l 6.7 → 6.1 · mouth_size 6.1 → 2.0
#   mouth_width 5.5 → 1.2 · face_width_l 8.8 → 7.4
#
# CHƯA GIẢI QUYẾT ĐƯỢC BẰNG CHỌN ĐIỂM — ghi rõ để không ai tưởng là xong:
#   temple_r rò vào mask TÓC 48.9 → 47.6. Đường viền thái dương NẰM DƯỚI chân tóc trên cả 4
#   ảnh; không tập điểm nào tránh được. GỠ 03/08/2026: cơ chế chặn theo tóc không còn tồn tại,
#   nên 47.6 từ nay là số của đường KHÔNG có cổng — tức là con số của bản đang chạy, không phải
#   con số chờ một lớp bảo vệ nào trừ bớt đi. Đây là số đo, không phải phỏng đoán.
#   nose_bridge_width lấn 19.6% lên bao lồi mắt — sống mũi nằm giữa hai hốc mắt, và bao lồi mắt
#   phủ luôn khoé trong; một phần con số này là do ĐỊNH NGHĨA của phép đo chứ không phải lỗi.
#
# ĐƠN VỊ CỦA `max_disp`
# ------------------------------------------------------------------------------------------------
#   "ipd"   dịch chuyển tối đa của điểm ĐI XA NHẤT, tính theo IPD, khi slider = ±100
#   "deg"   góc quay tối đa quanh `pivot`, độ
#   "scale" hệ số giãn (0.08 = ±8% kích thước)
#   "blend" tỉ lệ pha với bản soi gương


@dataclass(frozen=True)
class SliderSpec:
    """
    Đặc tả đầy đủ MỘT control.

    Mọi trường đều có người đọc, TRỪ hai trường đã grep xác nhận là CHỈ ĐỂ IN: `protection_masks`
    và `occlusion_behavior` chỉ xuất hiện ở bảng/overlay của `bench/do_anatomy.py`, không dòng mã
    nào rẽ nhánh theo chúng. Chúng là NHÃN mô tả hành vi có thật ở `protect.py`, nên sửa giá trị ở đây không
    đổi một pixel nào của ảnh xuất ra — chỉ đổi lời khai. Hệ quả: nhãn sai thì không có test nào
    đỏ, chỉ có người đọc bị lừa; ai đổi hành vi ở `protect.py` phải tự tay sửa nhãn ở đây.
    """

    key: str
    group: str                      # nhóm trong UI
    semantic_region: str            # vùng giải phẫu, bằng tiếng Việt
    side: str                       # subject_left | subject_right | midline | global
    mode: str                       # contour | blob | rotate | global

    spine: tuple[int, ...] = ()     # cung có THỨ TỰ; () = blob, tâm là trọng tâm `moving`
    moving_landmarks: tuple[int, ...] = ()
    support_landmarks: tuple[int, ...] = ()
    fixed_anchors: tuple[int, ...] = ()
    #: điểm SINH THÊM, không có landmark tương ứng: (landmark gốc, Δu, Δv) theo IPD.
    synthetic: tuple[tuple[int, float, float], ...] = ()
    #: Tập landmark ĐỊNH NGHĨA KÍCH THƯỚC cho các slider giãn (`radial`, `split_*`).
    #: Bỏ trống = dùng cả `moving_landmarks`. VÌ SAO CẦN: `moving` của `eye_size` gồm cả vành mi
    #: LẪN hốc mắt, nên chuẩn hoá theo điểm xa nhất là chuẩn theo HỐC MẮT — đo được vành mi chỉ
    #: dịch 2.1–2.7% IPD thay vì 3.0% đã khai, và hai bên lệch 26% vì hốc mắt bên xa méo theo
    #: phối cảnh nhiều hơn vành mi. Chuẩn theo VÀNH của chính bộ phận thì con số khai ra đúng là
    #: con số đo được, và phần lệch còn lại đúng bằng cos(yaw) như `pose_gain` khai.
    scale_ref: tuple[int, ...] = ()

    direction: tuple = ("normal",)
    mirror_pair: bool = False       # tác động ĐỒNG THỜI hai bên, mỗi bên một tâm riêng
    ramp: tuple[float, float] = (0.30, 0.30)   # tỉ lệ cung dùng để vuốt về 0 ở đầu / cuối
    core_frac: float = 0.35         # tỉ lệ `depth` giữ trọng số 1.0 (plateau ngang xương sống)
    depth: float = 0.30             # tầm với vuông góc xương sống, IPD
    radius: float = 0.40            # bán kính ảnh hưởng danh nghĩa, IPD (tài liệu + dự phòng)

    max_disp: float = 0.05
    min_disp: float = -0.05
    unit: str = "ipd"

    protection_masks: tuple[str, ...] = ("iris",)
    pose_adjustment: str = "projected_half"
    occlusion_behavior: str = "none"
    why: str = ""


def _mirror_spec(s: SliderSpec, key: str) -> SliderSpec:
    """
    Sinh bản `_l` từ bản `_r` (hoặc ngược lại). ĐÂY LÀ CƠ CHẾ BẢO ĐẢM ĐIỀU KIỆN (c).

    Không có bất kỳ con số nào được gõ hai lần, nên hai bên KHÔNG THỂ lệch số điểm — khác hẳn
    `face.pts[::12]`, nơi điểm nào sống sót là ngẫu nhiên và đo được face_l 20 vs face_r 11.
    """
    d = s.direction
    if d[0] == "fixed":
        d = ("fixed", -d[1], d[2])
    elif d[0] == "rotate":
        d = ("rotate", int(MIRROR[d[1]]), -d[2])
    side = {"subject_left": "subject_right", "subject_right": "subject_left"}.get(s.side, s.side)
    return SliderSpec(
        key=key, group=s.group, semantic_region=s.semantic_region, side=side, mode=s.mode,
        spine=tuple(_mir(list(s.spine))),
        moving_landmarks=_M(s.moving_landmarks),
        support_landmarks=_M(s.support_landmarks),
        fixed_anchors=_M(s.fixed_anchors),
        synthetic=tuple((int(MIRROR[a]), -du, dv) for a, du, dv in s.synthetic),
        scale_ref=_M(s.scale_ref),
        direction=d, mirror_pair=s.mirror_pair, ramp=s.ramp, core_frac=s.core_frac,
        depth=s.depth, radius=s.radius,
        max_disp=s.max_disp, min_disp=s.min_disp, unit=s.unit,
        protection_masks=s.protection_masks, pose_adjustment=s.pose_adjustment,
        occlusion_behavior=s.occlusion_behavior, why=s.why)


# ── cụm phụ trợ, khai nửa `_l` (thuận theo `OVAL_ORDER`), nửa `_r` sinh bằng `_M`) ─────────────
ZYGO_IN_L = _M(ZYGO_IN_R)
JAWLOW_IN_L = _M(JAWLOW_IN_R)
BROW_ABOVE_L = _M(BROW_ABOVE_R)

#: Cụm thái dương SẠCH. `TEMPLE_IN_R` gốc chứa 70, 63, 104, 69 — bốn điểm đó nằm TRONG
#: `BROW_UP_R` và `BROW_ABOVE_R`, tức là chân mày. Kéo thái dương mà kéo theo chúng là kéo
#: chân mày, và đó là lý do `temple` đo được lấn sang vùng mày. Bốn điểm chuyển sang `support`.
TEMPLE_BONE_R = (68, 71, 139, 156)
TEMPLE_BONE_L = _M(TEMPLE_BONE_R)

#: Cụm góc hàm SẠCH. `GONION_IN_R` gốc chứa 43, 57, 202, 212 — quanh khoé miệng, không phải
#: xương hàm. Đo được: `jaw_l` lấn sang bộ phận khác 7.1% năng lượng khi còn chúng.
GONION_BONE_R = (138, 214, 135, 210, 169, 211)
GONION_BONE_L = _M(GONION_BONE_R)

#: Cụm CUNG GÒ MÁ sạch — bản thay `ZYGO_IN` cho riêng `cheekbone`.
#:
#: `ZYGO_IN_R` (14 điểm) là cụm dùng chung cho `face` và `cheekbone`, và với `face` nó ĐÚNG:
#: má giữa thì phải gồm cả dải dưới hốc mắt. Với `cheekbone` thì sai, đo được trên hai ảnh demo
#: (toạ độ mặt chuẩn, mống mắt ở v = 0.00, bờ mi dưới ở v ≈ 0.07…0.24):
#:
#:      34 / 143 / 35  (→ 264 / 265 / 372)   v = +0.02…+0.10   NGANG TẦM khoé mắt ngoài
#:      119 / 120      (→ 348 / 349)         v = +0.31…+0.35   rãnh lệ, NGAY DƯỚI tròng đen
#:      100 / 101      (→ 329 / 330)         v = +0.41…+0.47   má trong, sát cánh mũi
#:
#: Năm điểm đầu cách bờ mi dưới 0.07–0.13 IPD, tức nằm TRONG lõi 0.22 IPD của bao ảnh hưởng
#: (`protect.ENV_CORE`) — bao đó là thứ vẽ ra heatmap, nên vệt gò má không thể không trùm mi
#: dưới khi chúng còn là thành viên. Bốn điểm sau kéo trọng tâm vùng vào TRONG, về phía mũi,
#: nên vệt «đóng» ở hốc mắt thay vì chạy ra tai.
#:
#: Bảy điểm còn lại đều nằm trên hoặc dưới cung xương gò má, v ≥ 0.20 và u ≥ 0.74 — cách bờ mi
#: dưới ít nhất 0.21 IPD.
ZYGO_ARCH_R = (111, 116, 117, 118, 123, 137, 227)
ZYGO_ARCH_L = _M(ZYGO_ARCH_R)

#: Cụm HÀM TRƯỚC sạch — bản thay `JAWLOW_IN` cho riêng `v_shape`.
#:
#: `JAWLOW_IN_R` chứa 83, 106, 182, 204 (→ 313, 335, 406, 424) và bốn điểm đó KHÔNG phải hàm:
#: đo được trên ảnh demo, 106 → 335 nằm ở v = 1.36, ĐÚNG BẰNG v của viền ngoài môi dưới (405)
#: và chỉ lệch 0.09 IPD theo chiều ngang; 182 → 406 nằm ngay dưới môi dưới 0.07 IPD (rãnh
#: cằm-môi); 204 → 424 nằm dưới khoé miệng 0.22 IPD (rãnh mép). Chúng chính là chùm mũi tên mà
#: Đại ca thấy «nằm hẳn trên đôi môi» khi soi vùng V-Shape, và cũng là phần bao ảnh hưởng leo
#: lên miệng.
#:
#: KHÔNG ghim chúng lại (như `jaw_length` ghim 15/16/17/18): điểm gần nhất còn dịch là 421 chỉ
#: cách 313 khoảng 0.10 IPD, ghim ở cự ly đó thì ở ±100 gradient ≈ 0.97 — sát ngưỡng lưới tự
#: gấp. Vòng môi đã được `A_LIPRING` ghim trọn, đó mới là đường phải đứng yên; dải cằm-môi
#: giữa hai bên để MLS nội suy thì trơn hơn và không mua thêm rủi ro nào.
#:
#: Bảy điểm còn lại đều ở v ≥ 1.51, tức dưới viền môi dưới ít nhất 0.15 IPD, và nằm ngay trong
#: cung hàm trước 379-378-400-377.
JAWFRONT_IN_R = (170, 140, 171, 194, 32, 208, 201)
JAWFRONT_IN_L = _M(JAWFRONT_IN_R)

#: Cụm má SẠCH: bỏ 216 (sát khoé miệng) khỏi `BUCCAL_IN_R`.
BUCCAL_FACE_R = (147, 177, 213, 192, 215, 187, 205, 50, 36, 206, 207)
BUCCAL_FACE_L = _M(BUCCAL_FACE_R)

#: Chỉ phần cạnh cằm của `JAWLOW_IN` — phần còn lại thuộc thân hàm, `chin_shape` không được đụng.
CHIN_IN_R = (140, 171, 204, 194, 32, 208, 201)
CHIN_IN_L = _M(CHIN_IN_R)

#: Cụm cằm giữa CHỈ CÓ XƯƠNG. `CHIN_MID` gốc là (152, 175, 199, 200, 18, 17, 16, 15) — bốn số
#: cuối KHÔNG phải cằm: 17 là điểm giữa viền NGOÀI môi dưới, 16 và 15 là viền TRONG môi dưới,
#: 18 là rãnh cằm-môi ngay sát chân môi.
#:
#: ĐÂY LÀ LỖI "Jaw Length làm biến dạng mặt dù chỉ kéo ±30" mà Đại ca báo 31/07. Cơ chế, đo
#: được trên BCPP_03062026 ở jaw_length = 30:
#:
#:      landmark 15 (viền trong môi dưới)   dịch 0.0103 IPD
#:      landmark 16 (viền trong môi dưới)   dịch 0.0148 IPD
#:      landmark 17 (viền NGOÀI môi dưới)   dịch 0.0191 IPD
#:      landmark 18 (rãnh cằm-môi)          dịch 0.0252 IPD
#:
#: trong khi `A_LIPRING` = (37, 40, 61, 84, 91, 267, 270, 291, 314, 321) GHIM 0 tuyệt đối. Trên
#: chính viền ngoài môi dưới, thứ tự landmark là 61 · 146 · 91 · 181 · 84 · **17** · 314 · 405 ·
#: 321 · 375 · 291 — tức điểm 17 bị đẩy xuống 0.0191 IPD (5.5 px ở IPD 290) trong khi hai hàng
#: xóm 84 và 314 bị ghim 0. Một đỉnh nhọn kẹp giữa hai điểm ghim, cách nhau hai landmark: đó
#: đúng là định nghĩa răng cưa trên đường môi, và ở ±100 nó là 18 px.
#:
#: `jaw_length` là chiều cao NGÀNH HÀM. Môi đi theo cơ, không đi theo xương hàm dưới, và chính
#: `fixed_anchors` của slider này đã khai ý đó bằng `A_MOUTH_L` + `A_LIPRING`. Tập moving phải
#: nói cùng một điều.
#:
#: BỎ KHỎI `moving` LÀ CHƯA ĐỦ, phải GHIM. Landmark 17 nằm ngay TRÊN viền ngoài môi dưới, giữa
#: hai điểm đã ghim. Chỉ bỏ nó ra khỏi moving thì MLS nội suy cho nó một giá trị nào đó giữa 0
#: và biên độ cằm — vẫn là một cái bướu trên đường môi, chỉ nhỏ hơn. Nên `jaw_length` ghim
#: thẳng (15, 16, 17, 18): viền môi dưới đứng yên TRỌN VẸN, và toàn bộ phần dài ra được da vùng
#: cằm-môi hấp thụ, đúng như khi hàm thật dài ra.
CHIN_BONE_MID = (152, 175, 199, 200)

#: Vành hốc mắt THƯA (8 điểm). `EYE_LIDUP_R`+`EYE_LIDLO_R` là 33 điểm — quá dày cho ngân sách
#: 149, và mật độ đó không mua thêm gì: MLS đã trơn ở khoảng cách 0.05 IPD giữa hai điểm kề.
EYE_SOCKET_R = (247, 29, 27, 56, 112, 230, 31, 226)
EYE_SOCKET_L = _M(EYE_SOCKET_R)

#: Vành cánh mũi THẬT (12 điểm). `NOSE_ALA_R` gốc có 20 điểm nhưng 8 điểm cuối đã lấn sang rãnh
#: mũi-má và má — kéo chúng theo `nose_width` là bóp má chứ không phải bóp cánh mũi.
ALA_RIM_R = (129, 49, 131, 102, 48, 115, 220, 45, 64, 98, 97, 219)
ALA_RIM_L = _M(ALA_RIM_R)
TIP_CORE_R = (44, 125, 141, 242, 241, 238)
TIP_CORE_L = _M(TIP_CORE_R)

# Neo cứng: nhỏ, có tên, mỗi cụm chặn ĐÚNG một kiểu rò đã đo được.
A_MOUTH_L = (291, 409, 375)          # khoé miệng — chặn nhóm hàm/má kéo miệng đi theo
A_EYEOUT_L = (263, 466, 249)         # khoé mắt ngoài — chặn gò má kéo mắt
A_ALA_L = (327, 358)                 # cánh mũi — chặn nhóm miệng kéo mũi
A_LID_UP_L = (386, 385, 387)         # mi trên — chặn chân mày kéo mi (lỗi "mắt trợn")
#: Bờ mi DƯỚI phía ngoài (226/31/230 soi gương) — chặn gò má kéo mi dưới trượt theo.
#: `A_EYEOUT_L` chỉ ghim ba điểm KHOÉ; ghim một cái khoé thì mi dưới vẫn tự do trôi, và đó là
#: nửa còn lại của triệu chứng «vệt gò má đóng ở mi dưới». Ba điểm này nối tiếp khoé theo đúng
#: vòng mi nên không sinh mép cứng, và điểm dịch gần nhất (340) còn cách chúng 0.12 IPD ⇒ ở
#: ±100 gradient 0.39, dư biên an toàn so với ngưỡng gấp lưới.
A_LID_LO_L = (446, 261, 450)
A_BROW_HEAD_L = (285, 336)
A_CHIN_MID = (152, 175, 18)
A_NOSE_ROOT = (168, 6, 197)
#: Vành môi thưa (10 điểm, đối xứng gương). Neo cả VÒNG chứ không chỉ khoé: đo được nhóm
#: viền mặt lấn sang miệng 7.1% năng lượng (jaw_l) khi chỉ neo 3 điểm khoé, và 5.4% khi neo
#: cả vòng — biên độ của chính slider KHÔNG đổi (10.53 → 10.52 %IPD). 8 điểm đổi lấy 25%
#: bớt lấn là món hời rõ ràng trong ngân sách 149.
A_LIPRING = _mset(LIP_UP_ARC[::2], LIP_LO_ARC[::2])

# ── cụm cho ba thanh CHÂN MÀY mới ──────────────────────────────────────────────────────────
#: Ba đỉnh GIỮA của mỗi bờ mày — đoạn MANG VÒM. Đầu và đuôi mày cố ý nằm NGOÀI: chúng là neo.
#: Đỉnh vòm đo trên demo_train_36 (IPD 1005.8 px, yaw +0.34° ở bản gốc 8192px): 282 ở t = 0.686
#: và 334 ở t = 0.646 của chính cung mày — tức 65–69% chiều dài tính từ đầu mày, trùng vị trí
#: Westmore (đỉnh vòm ở rìa ngoài tròng đen).
BROW_ARCH_LO_L: tuple[int, ...] = (295, 282, 283)
BROW_ARCH_UP_L: tuple[int, ...] = (296, 334, 293)

#: ĐUÔI mày, cả hai bờ — chỉ dùng làm `fixed_anchors` của `brow_arch`. KHÔNG dùng làm `support`
#: của Thickness: đo được `_contour_path` sắp 276/300 theo một chênh lệch hình học cỡ phần nghìn
#: nên thứ tự ĐẢO khác nhau giữa hai bên, và điểm đuôi một bên nhận 0.0048 còn bên kia 0.0055.
A_BROW_TAIL_L = (276, 300)

#: Trục giữa trán: glabella (8 ở tầm bờ dưới mày, 9 ở tầm bờ trên mày) + nasion (168).
#: Cả ba TỰ SOI GƯƠNG (đã kiểm: MIRROR[8]=8, MIRROR[9]=9, MIRROR[168]=168) nên `_mirror_spec`
#: giữ nguyên. Đây là mốc mà «khoảng cách hai mày» ĐO TỪ; không ghim thì thanh này thành
#: `feature_spacing` — một cái mày trôi theo cái kia.
A_GLABELLA = (8, 9, 168)

# ── cụm cho ba thanh MIỆNG mới ─────────────────────────────────────────────────────────────
#: Toàn bộ VÒNG MÔI: viền ngoài + viền trong + cột giữa + bốn điểm khoé phụ. 48 điểm, và nó
#: chứa TRỌN 44/44 điểm của `protect.LIP_LANDMARKS` ⇒ `owns(key, LIP_LANDMARKS)` = True ⇒ mask
#: khoang miệng KHÔNG chạy cho hai thanh dùng nó (đó là lý do `protection_masks` dưới đây không
#: khai "cavity"). Ba thanh miệng cũ mỗi thanh khai một tập khác nhau (26 / 34 / 31 điểm) và đó
#: là lý do chúng cho ba hình dạng vùng khác nhau cho cùng một bộ phận; thanh TỊNH TIẾN/QUAY thì
#: tập phải là CẢ cái miệng — thiếu một điểm là điểm đó bị ghim và sinh răng cưa trên viền môi.
LIP_RING_FULL = _mset(LIP_UP_ARC, LIP_LO_ARC, LIP_MID,
                      LIP_INUP_R, _M(LIP_INUP_R), LIP_INLO_R, _M(LIP_INLO_R),
                      (76, 62, 306, 292))

#: CUNG CUPID — đã đo trên ảnh, không suy từ tên.
#:   37 / 267   HAI ĐỈNH cung (chân hai cột nhân trung cắm vào viền son). 37↔267 = 0.2124 IPD
#:              = 13.4 mm. ĐÂY LÀ BẰNG CHỨNG CHỌN ĐÚNG CẶP: 39↔269 = 26.9 mm và 40↔270 =
#:              36.2 mm, cả hai gấp 2–3 lần bề rộng cung Cupid thật ⇒ chúng là CÁNH, không phải
#:              đỉnh. Điểm 0 thấp hơn trung bình hai đỉnh 0.0241 IPD = 1.53 mm = độ sâu khuyết.
#:   72 / 302   NGAY DƯỚI hai đỉnh, trong lòng son (lệch u 0.0003 / 0.0077; nội suy được 42.2%
#:              và 43.4% bề dày son). Đi cùng đỉnh thì dải son ở đỉnh giữ nguyên bề dày.
#:   0/11/12/13 CỘT GIỮA: 0 = khuyết viền ngoài, 11/12 = trong lòng son, 13 = stomion.
#: KHÔNG khai 38/268 và 39/269 nữa: chúng từng là `support` và đo được cánh 39 nhận 52% trong
#: khi 269 nhận 98% — cung hai bên ra hai hình. Nay chúng là điểm TỰ DO, phép fairing vòng môi
#: rải đều cho chúng, đối xứng theo cấu trúc.
CUPID_PEAK = (37, 267)
CUPID_UNDER = (72, 302)
CUPID_NOTCH = (0, 11, 12, 13)

#: `A_LIPRING` TRỪ hai đỉnh cung Cupid. Bắt buộc phải có bản này: `A_LIPRING` CHỨA 37 và 267,
#: nên dùng nó làm neo cho `cupid_bow` là ghim đúng hai điểm mà thanh ấy sinh ra để nhấc.
A_LIPRING_NOBOW = tuple(i for i in A_LIPRING if i not in CUPID_PEAK)
# = (40, 61, 84, 91, 270, 291, 314, 321)


def _oval_pair(seg: str, pad: int = 2) -> tuple[tuple[int, ...], tuple[int, ...]]:
    """(xương sống, hỗ trợ) cho một vùng viền mặt. Hỗ trợ = `pad` đỉnh nối tiếp ở MỖI đầu cung.

    Vì sao cần hỗ trợ: hai đầu cung là nơi trường dịch chuyển phải về 0. Không có điểm ở đó thì
    MLS tự do nội suy ra ngoài cung và biến dạng lan sang vùng kế — đo được ở bản cũ dưới dạng
    "temple_r rò 28% ra nền" (thái dương kéo luôn phần viền phía trên nó).
    """
    a, b = OVAL_SEG_L[seg]
    return tuple(_oval_arc(a, b)), tuple(_oval_arc(a - pad, a - 1) + _oval_arc(b + 1, b + pad))


_S = SliderSpec
_sp_face, _su_face = _oval_pair("midcheek")
_sp_temp, _su_temp = _oval_pair("temple")
_sp_chk, _su_chk = _oval_pair("cheekbone")
_sp_jaw, _su_jaw = _oval_pair("jaw")

#: V-Shape khai TAY chứ không qua `_oval_pair`, vì hai đầu cung của nó KHÔNG đối xứng về vai trò.
#:
#: Đầu trên (phía góc hàm) đệm 2 đỉnh như mọi cung viền khác — ở đó dải vuốt chạy trên da má
#: thật và chỉ cần liên tục. Đầu dưới thì khác hẳn: nó chạm ĐƯỜNG GIỮA. Đệm 2 đỉnh ở đó
#: (`_oval_arc(18, 19)` = 152, 148) đưa support của nửa TRÁI sang tận nửa PHẢI, và đo được nửa
#: trái kéo luôn cạnh cằm bên phải: v_shape_l=30 làm oval[19] dịch 0.0100 IPD và oval[20] dịch
#: 0.0021 IPD — 42% biên độ đỉnh rơi sang nửa không được động tới. Kéo lệch một bên thì cằm
#: nghiêng theo, và đó là một nửa của lỗi "biến dạng" mà Đại ca báo.
#:
#: Đệm ĐÚNG MỘT đỉnh (152, đỉnh cằm) thì dải vuốt kết thúc ĐÚNG trên đường giữa: trọng số về 0
#: tại 152 và cung không bao giờ bước sang nửa kia. 152 vẫn nằm trong `fixed_anchors`
#: (`A_CHIN_MID`) nên nó được ghim 0 tuyệt đối — lần này KHÔNG mâu thuẫn với plateau nữa, vì
#: plateau đã dừng ở 377.
_sp_v = tuple(_oval_arc(*OVAL_SEG_L["vshape"]))
_su_v = tuple(_oval_arc(12, 13)) + (OVAL_ORDER[18],)
_sp_cs, _su_cs = _oval_pair("chinside")

#: Khai báo GỐC. Slider có bên thì chỉ khai nửa TRÁI CỦA NGƯỜI ĐƯỢC CHỤP; nửa phải sinh bằng
#: `_mirror_spec` ở dưới. Không con số nào được gõ hai lần ⇒ hai bên không thể lệch.
_BASE: dict[str, SliderSpec] = {

    # ══════════════════════════ FACE SHAPE ══════════════════════════
    "face_l": _S(
        key="face_l", group="face_shape", semantic_region="má giữa + viền mặt ngang cánh mũi",
        side="subject_left", mode="contour",
        spine=_sp_face, moving_landmarks=_mset(_sp_face, ZYGO_IN_L, BUCCAL_FACE_L),
        support_landmarks=_su_face, fixed_anchors=_mset(A_MOUTH_L, A_ALA_L, A_LIPRING),
        direction=("normal",), ramp=(0.30, 0.30), core_frac=0.30, depth=0.38, radius=0.55,
        max_disp=0.100, min_disp=-0.100,
        protection_masks=("iris", "hair", "background"),
        pose_adjustment="projected_half", occlusion_behavior="none",
        why="zy-zy 137mm SD 5.5 (Farkas 1994) ⇒ ±2SD = 11mm tổng = 5.5mm/bên = 0.088 IPD; "
            "lấy 0.100 để 100 là 'hết cỡ nhưng còn tin được'."),

    "temple_l": _S(
        key="temple_l", group="face_shape", semantic_region="thái dương (frontotemporale)",
        side="subject_left", mode="contour",
        spine=_sp_temp, moving_landmarks=_mset(_sp_temp, TEMPLE_BONE_L),
        support_landmarks=_mset(_su_temp, BROW_UP_L, BROW_ABOVE_L), fixed_anchors=_mset(A_EYEOUT_L, (300, 276)),
        direction=("normal",), ramp=(0.30, 0.30), core_frac=0.30, depth=0.26, radius=0.40,
        max_disp=0.080, min_disp=-0.080,
        protection_masks=("iris", "hair"),
        pose_adjustment="projected_half", occlusion_behavior="none",
        why="ft-ft 106mm SD 5 ⇒ ±2SD 10mm tổng = 5mm/bên = 0.080 IPD. Vùng này NẰM DƯỚI chân "
            "tóc trên mọi ảnh mẫu (đo được 40% dịch chuyển rơi vào mask tóc ở bản cũ). "
            "QUYẾT ĐỊNH 03/08/2026: chủ dự án CHẤP NHẬN tóc đi theo mặt ở thái dương để đổi lấy "
            "viền không bậc thang — bảo vệ tóc kéo biên độ slider xuống 13% ĐÚNG trên đường "
            "viền nó phải kéo, và chỗ hụt 13% đó chính là vết lõm. Hệ quả: `max_disp` 0.080 IPD "
            "là hàng rào DUY NHẤT còn lại, nới nó là nới luôn quãng tóc bị kéo theo."),

    "cheekbone_l": _S(
        key="cheekbone_l", group="face_shape", semantic_region="cung gò má (zygomatic arch)",
        side="subject_left", mode="contour",
        spine=_sp_chk, moving_landmarks=_mset(_sp_chk, ZYGO_ARCH_L),
        support_landmarks=_su_chk, fixed_anchors=_mset(A_EYEOUT_L, A_LID_LO_L, A_LIPRING),
        direction=("normal",), ramp=(0.30, 0.30), core_frac=0.30, depth=0.30, radius=0.45,
        max_disp=0.100, min_disp=-0.100,
        protection_masks=("iris", "hair"),
        pose_adjustment="projected_half", occlusion_behavior="none",
        why="cùng chiều đo zy-zy như `face`, nhưng cung ngắn hơn nên tập điểm nhỏ hơn. "
            "SỬA 04/08/2026 sau một lượt «soi vùng» trên 6 ảnh: cụm trong đổi từ `ZYGO_IN_L` "
            "sang `ZYGO_ARCH_L` và cung bắt đầu ở đỉnh 7 thay vì 6. Cả hai chặn CÙNG một triệu "
            "chứng — vệt ảnh hưởng đóng ở đuôi mắt + mi dưới thay vì chạy ra tai — nhưng ở hai "
            "cửa khác nhau: cụm trong bỏ dải dưới hốc mắt (34/143/35/119/120/100/101), cung bỏ "
            "đỉnh 389 nằm cao hơn khoé mắt. Thêm `A_LID_LO_L` để bờ mi dưới được GHIM chứ không "
            "chỉ bị tránh — xem ghi chú tại hai cụm đó."),

    "jaw_l": _S(
        key="jaw_l", group="face_shape", semantic_region="góc hàm (gonion) + thân hàm dưới",
        side="subject_left", mode="contour",
        spine=_sp_jaw, moving_landmarks=_mset(_sp_jaw, GONION_BONE_L),
        # SUPPORT CHỈ CÒN CUNG VIỀN. Bốn điểm (273, 287, 422, 432) — soi gương của 43/57/202/212,
        # đúng bốn điểm mà ghi chú `GONION_BONE_R` đã gạt khỏi `moving` vì «quanh khoé miệng,
        # không phải xương hàm» — vẫn nằm lại ở đây, và ở đây chúng KHÔNG hề bị vuốt: chúng chiếu
        # vào GIỮA cung nên `_contour_path` không nhận (nó chỉ nhận support có t < −0.02 hoặc
        # t > 1.02), tức trọng số dọc cung của chúng bằng 1.0. Đo được ở value −60 trên ảnh
        # BCPP_09072026: 432 dịch 0.0528 IPD — ĐÚNG BẰNG biên độ đỉnh của cả slider, còn 287 nằm
        # cách khoé miệng 0.08 IPD. Đó là chùm mũi tên «đóng ở khoé miệng» mà Đại ca thấy, và
        # cũng là phần bao ảnh hưởng làm `jaw` chồng gần khít lên `v_shape`.
        # Không GHIM chúng thay vì bỏ: 432 chỉ cách xương sống 0.06–0.10 IPD, ghim ở cự ly đó là
        # gradient > 1 ở ±100, tức tự tay tạo nếp gấp. Vòng môi + khoé miệng đã có `A_LIPRING`
        # và `A_MOUTH_L` ghim; khoảng giữa để MLS nội suy.
        support_landmarks=_su_jaw, fixed_anchors=_mset(A_MOUTH_L, A_LIPRING),
        direction=("normal",), ramp=(0.30, 0.30), core_frac=0.30, depth=0.32, radius=0.48,
        max_disp=0.110, min_disp=-0.110,
        protection_masks=("iris", "hair", "background"),
        pose_adjustment="projected_half", occlusion_behavior="none",
        why="go-go 97mm SD 6 ⇒ ±2SD 12mm tổng = 6mm/bên = 0.096 IPD. Góc hàm là mục bị chỉnh "
            "nhiều nhất trong retouch chân dung nữ ⇒ nới lên 0.110."),

    "v_shape_l": _S(
        key="v_shape_l", group="face_shape", semantic_region="hàm trước, hội tụ về cằm",
        side="subject_left", mode="contour",
        spine=_sp_v, moving_landmarks=_mset(_sp_v, JAWFRONT_IN_L),
        support_landmarks=_su_v, fixed_anchors=_mset(A_MOUTH_L, A_CHIN_MID, A_LIPRING),
        direction=("normal_lat",), ramp=(0.28, 0.35), core_frac=0.30, depth=0.28, radius=0.45,
        max_disp=0.100, min_disp=-0.100,
        protection_masks=("iris", "background"),
        pose_adjustment="projected_half", occlusion_behavior="none",
        why="đoạn giữa gonion và pogonion. SỬA 31/07/2026 theo feedback vòng 2 ('đang lỗi nặng, "
            "mặt biến dạng dù chỉ kéo tới ±30'): cung dừng TRƯỚC đỉnh cằm (OVAL_SEG_L['vshape'] "
            "= 14..17) và hướng đổi sang `normal_lat`. Hai thay đổi chặn hai cơ chế khác nhau — "
            "cung chặn việc hai nửa cộng dồn tại điểm giữa, hướng chặn việc pháp tuyến ở đáy cằm "
            "chỉ thẳng xuống. Xem ghi chú tại `OVAL_SEG_L` và `_dir_disp`. "
            "SỬA 04/08/2026 (soi vùng): cụm trong đổi `JAWLOW_IN_L` → `JAWFRONT_IN_L`. Bốn điểm "
            "bị bỏ (313/335/406/424) nằm trên rãnh cằm-môi và rãnh mép, không nằm trên hàm — "
            "chúng là toàn bộ chùm mũi tên đã đè lên đôi môi. Xem ghi chú tại `JAWFRONT_IN_R`."),

    "face_width_l": _S(
        key="face_width_l", group="face_shape", semantic_region="toàn bộ viền mặt bên, thái dương→hàm",
        side="subject_left", mode="contour",
        spine=tuple(_oval_arc(4, 13)),
        moving_landmarks=_mset(_oval_arc(4, 13), TEMPLE_BONE_L, ZYGO_IN_L, BUCCAL_FACE_L,
                               GONION_BONE_L),
        support_landmarks=tuple(_oval_arc(2, 3) + _oval_arc(14, 15)),
        fixed_anchors=_mset(A_MOUTH_L, A_EYEOUT_L, A_LIPRING),
        # +1.0 chứ không phải −1.0: đo trên ảnh render rồi DÒ LẠI mặt (03/08/2026) cho thấy bản
        # cũ chạy NGƯỢC cả nhóm — kéo −100 thì oval/IPD nở +5.00% trong khi `face_l` −100 hẹp
        # −4.76% và `cheekbone_l` −100 hẹp −4.17%. Hợp đồng của cả nhóm face_shape là DƯƠNG =
        # NỞ RA (`face_l` dùng pháp tuyến hướng ra, `face_size` dùng radial), nên một thanh đi
        # ngược là người dùng kéo cho thon mà mặt bè ra — đúng cảm giác "bóp mặt lỗi".
        # Hướng vẫn NGANG cố định (xem `why`), chỉ đảo dấu.
        direction=("fixed", 1.0, 0.0), ramp=(0.25, 0.25), core_frac=0.30, depth=0.45, radius=0.75,
        max_disp=0.120, min_disp=-0.120,
        protection_masks=("iris", "hair", "background"),
        pose_adjustment="projected_half", occlusion_behavior="none",
        why="slider tổng của cả nhóm ⇒ lấy biên độ LỚN NHẤT nhóm (0.120 = 15mm/bên ở IPD 63mm, "
            "≈ ±2.7SD zy-zy). Hướng NGANG cố định chứ không theo pháp tuyến: người dùng hiểu "
            "'face width' là hẹp lại theo chiều ngang, không phải gọt vuông góc viền."),

    "face_size": _S(
        key="face_size", group="face_shape", semantic_region="toàn bộ khuôn mặt",
        side="global", mode="global",
        moving_landmarks=_mset(OVAL_ORDER[::2], EYE_RING_L, EYE_RING_R, NOSE_SPINE,
                               LIP_UP_ARC, LIP_LO_ARC, BROW_LO_L, BROW_LO_R),
        direction=("radial",), depth=2.0, radius=2.0,
        max_disp=0.080, min_disp=-0.080, unit="scale",
        protection_masks=("iris", "hair", "background"),
        pose_adjustment="none", occlusion_behavior="none",
        why="±8% kích thước đầu. Quá 8% thì tỉ lệ đầu/cổ/vai lệch và ảnh nhìn ra ngay — đây là "
            "giới hạn của việc CHỈ warp mặt mà không warp cổ."),

    "jaw_length": _S(
        key="jaw_length", group="face_shape", semantic_region="chiều cao ngành hàm, hai bên + cằm",
        side="midline", mode="contour",
        spine=tuple(_oval_arc(13, 23)),
        # `CHIN_BONE_MID` chứ KHÔNG phải `CHIN_MID` — xem ghi chú ở chỗ khai `CHIN_BONE_MID`:
        # bốn landmark cuối của `CHIN_MID` là môi dưới, và kéo chúng trong khi `A_LIPRING` ghim
        # 0 làm rách đường môi ngay ở ±30.
        moving_landmarks=_mset(_oval_arc(13, 23), CHIN_BONE_MID, JAWLOW_IN_L, JAWLOW_IN_R),
        support_landmarks=tuple(_oval_arc(11, 12) + _oval_arc(24, 25)),
        fixed_anchors=_mset(A_MOUTH_L, _M(A_MOUTH_L), A_LIPRING, (15, 16, 17, 18)),
        direction=("fixed", 0.0, 1.0), ramp=(0.35, 0.35), core_frac=0.35, depth=0.38, radius=0.70,
        max_disp=0.100, min_disp=-0.100,
        protection_masks=("iris", "background"),
        pose_adjustment="none", occlusion_behavior="none",
        why="sn-gn 72mm SD 5 ⇒ ±2SD 10mm = 0.16 IPD; CẮT xuống 0.100 vì chiều cao tầng dưới "
            "đổi nhanh hơn chiều ngang về mặt thị giác (cùng số mm, mắt bắt được sớm hơn)."),

    # ══════════════════════════ CHIN ══════════════════════════
    "chin_taper": _S(
        key="chin_taper", group="chin", semantic_region="đáy cằm, hai cạnh hội tụ",
        side="midline", mode="contour",
        spine=tuple(_oval_arc(16, 20)),
        moving_landmarks=_mset(_oval_arc(16, 20), CHIN_MID, CHIN_IN_L, CHIN_IN_R),
        support_landmarks=tuple(_oval_arc(14, 15) + _oval_arc(21, 22)),
        fixed_anchors=_mset((17, 18), A_MOUTH_L, _M(A_MOUTH_L), A_LIPRING),
        direction=("normal",), ramp=(0.32, 0.32), core_frac=0.30, depth=0.24, radius=0.36,
        max_disp=0.090, min_disp=-0.090,
        protection_masks=("iris", "background"),
        pose_adjustment="none", occlusion_behavior="none",
        why="bề rộng cằm (go-go dưới) SD ~4mm ⇒ ±2SD 8mm tổng = 4mm/bên ≈ 0.064 IPD; nới lên "
            "0.090 vì đây là slider gọt theo pháp tuyến, phần lớn biên độ đi theo chiều dọc."),

    "chin_length": _S(
        key="chin_length", group="chin", semantic_region="chiều cao cằm (sto-gn)",
        side="midline", mode="contour",
        spine=tuple(_oval_arc(16, 20)),
        moving_landmarks=_mset(_oval_arc(16, 20), CHIN_MID, CHIN_IN_L, CHIN_IN_R),
        support_landmarks=tuple(_oval_arc(14, 15) + _oval_arc(21, 22)),
        fixed_anchors=_mset((17, 18), A_LIPRING),
        direction=("fixed", 0.0, 1.0), ramp=(0.35, 0.35), core_frac=0.35, depth=0.28, radius=0.40,
        max_disp=0.100, min_disp=-0.100,
        protection_masks=("iris", "background"),
        pose_adjustment="none", occlusion_behavior="none",
        why="sto-gn 50mm SD 4 ⇒ ±2SD 8mm = 0.127 IPD; cắt còn 0.100, cùng lý do như jaw_length."),

    "chin_shape_l": _S(
        key="chin_shape_l", group="chin", semantic_region="cạnh cằm (parasymphysis)",
        side="subject_left", mode="contour",
        spine=_sp_cs, moving_landmarks=_mset(_sp_cs, CHIN_IN_L),
        support_landmarks=_su_cs, fixed_anchors=_mset(A_MOUTH_L, (17, 18), A_LIPRING),
        direction=("normal",), ramp=(0.30, 0.35), core_frac=0.28, depth=0.22, radius=0.32,
        max_disp=0.070, min_disp=-0.070,
        protection_masks=("iris", "background"),
        pose_adjustment="projected_half", occlusion_behavior="none",
        why="slider tinh chỉnh MỘT bên cằm để sửa lệch; biên độ cố ý nhỏ hơn `chin_taper` vì "
            "chỉnh một bên quá tay là cách nhanh nhất tạo cằm lệch NHÌN THẤY được."),

    "double_chin": _S(
        key="double_chin", group="chin", semantic_region="vùng dưới cằm (submental)",
        side="midline", mode="contour",
        spine=tuple(_oval_arc(17, 19)),
        moving_landmarks=_mset(_oval_arc(17, 19), CHIN_MID),
        support_landmarks=tuple(_oval_arc(15, 16) + _oval_arc(20, 21)),
        fixed_anchors=_mset((), A_LIPRING),
        synthetic=((152, -0.28, 0.14), (152, 0.0, 0.20), (152, 0.28, 0.14)),
        direction=("fixed", 0.0, -1.0), ramp=(0.35, 0.35), core_frac=0.40, depth=0.42, radius=0.60,
        max_disp=0.120, min_disp=-0.120,
        protection_masks=("iris", "background", "body"),
        pose_adjustment="none", occlusion_behavior="skin_required",
        why="mô mềm chứ không phải xương ⇒ chịu được biên độ lớn hơn nhóm viền xương. 0.120 IPD "
            "≈ 7.6mm nâng đường dưới cằm. LƯU Ý: không có landmark nào nằm dưới cằm, nên phải "
            "SINH THÊM 3 điểm (`synthetic`) — thiếu chúng thì MLS không có gì để kéo và slider "
            "chỉ làm cằm ngắn lại."),

    # ══════════════════════════ FACE RATIO (tam đình) ══════════════════════════
    "forehead_height": _S(
        key="forehead_height", group="face_ratio", semantic_region="trán, từ chân mày lên chân tóc",
        side="midline", mode="contour",
        spine=tuple(_oval_arc(33, 3)),
        moving_landmarks=_mset(_oval_arc(33, 3), FORE_MID, BROW_ABOVE_R, BROW_ABOVE_L),
        support_landmarks=tuple(_oval_arc(31, 32) + _oval_arc(4, 5)),
        fixed_anchors=_mset(BROW_UP_L, BROW_UP_R2),
        direction=("fixed", 0.0, -1.0), ramp=(0.30, 0.30), core_frac=0.35, depth=0.40, radius=0.70,
        max_disp=0.140, min_disp=-0.140,
        protection_masks=("iris", "hair"),
        pose_adjustment="none", occlusion_behavior="none",
        why="tr-n 60mm SD 7 ⇒ ±2SD 14mm = 0.22 IPD. Cắt còn 0.140 vì mép trên vùng này CHÍNH LÀ "
            "chân tóc: biên độ lớn hơn thì thấy tóc trượt. Từ 03/08/2026 không còn lớp cổng nào "
            "đứng sau đỡ, nên trần 0.140 IPD là thứ DUY NHẤT chặn tóc trượt — nới nó là mất "
            "luôn cái chặn cuối cùng, không có gì bắt lại."),

    "midface_length": _S(
        key="midface_length", group="face_ratio", semantic_region="tầng giữa: mắt + mũi",
        side="midline", mode="blob",
        moving_landmarks=_mset(NOSE_SPINE, EYE_RING_L, EYE_RING_R),
        support_landmarks=_mset(ZYGO_IN_L, ZYGO_IN_R)[::3],
        fixed_anchors=_mset(BROW_LO_L, BROW_LO_R, A_CHIN_MID),
        direction=("fixed", 0.0, 1.0), core_frac=0.65, depth=0.90, radius=0.90,
        max_disp=0.100, min_disp=-0.100,
        protection_masks=("iris",),
        pose_adjustment="none", occlusion_behavior="iris_hard",
        why="n-sn 55mm SD 4 ⇒ ±2SD 8mm = 0.127 IPD; cắt còn 0.100. Chân mày là NEO CỨNG — "
            "không có nó thì kéo tầng giữa xuống sẽ lôi cả chân mày và mất hết ý nghĩa tam đình."),

    "lower_face_length": _S(
        key="lower_face_length", group="face_ratio", semantic_region="tầng dưới: miệng + cằm",
        side="midline", mode="blob",
        moving_landmarks=_mset(LIP_UP_ARC, LIP_LO_ARC, LIP_MID, CHIN_MID, _oval_arc(16, 20)),
        support_landmarks=_mset(PERIORAL_R, _M(PERIORAL_R))[::3],
        fixed_anchors=_mset(A_ALA_L, _M(A_ALA_L), (2, 94)),
        direction=("fixed", 0.0, 1.0), core_frac=0.65, depth=0.85, radius=0.85,
        max_disp=0.070, min_disp=-0.070,
        protection_masks=("iris", "teeth", "background"),
        pose_adjustment="none", occlusion_behavior="teeth_hard",
        why="sn-gn 72mm SD 5 ⇒ ±2SD 10mm = 0.16 IPD; cắt còn 0.100. Chân mũi là neo cứng, "
            "không thì kéo tầng dưới xuống làm dài luôn cái mũi. "
            "HẠ 0.100 → 0.070 sau khi ĐO: ở 0.100 kéo hết cỡ cho 23 pixel định thức Jacobian "
            "ÂM, tức trường warp tự gấp — quét xuống thì 0.073 là mức đầu tiên sạch hoàn toàn. "
            "Giới hạn ở đây là hình học của phép warp, không phải giải phẫu."),

    "feature_spacing": _S(
        key="feature_spacing", group="face_ratio", semantic_region="cụm mắt-mũi-miệng, giãn/thu",
        side="global", mode="global",
        moving_landmarks=_mset(EYE_RING_L, EYE_RING_R, NOSE_SPINE, ALA_RIM_L, ALA_RIM_R,
                               LIP_UP_ARC, LIP_LO_ARC, BROW_LO_L, BROW_LO_R),
        direction=("radial",), core_frac=0.70, depth=1.10, radius=1.10,
        max_disp=0.060, min_disp=-0.060, unit="scale",
        protection_masks=("iris",),
        pose_adjustment="none", occlusion_behavior="iris_hard",
        why="±6% khoảng cách giữa các bộ phận. Nhỏ hơn `face_size` vì đây là tỉ lệ TRONG mặt, "
            "và mắt người đo tỉ lệ trong mặt chính xác hơn nhiều so với đo kích thước tuyệt đối."),

    # ══════════════════════════ EYEBROWS ══════════════════════════
    "brow_length_l": _S(
        key="brow_length_l", group="eyebrows", semantic_region="brow length along its own axis",
        side="subject_left", mode="contour", spine=BROW_LO_L,
        moving_landmarks=_mset(BROW_LO_L, BROW_UP_L),
        fixed_anchors=_mset(EYE_RING_L), direction=("brow_tangent",),
        ramp=(0.0, 0.0), core_frac=1.0, depth=0.18, radius=0.30,
        max_disp=0.035, min_disp=-0.035,
        protection_masks=("iris", "eye"), pose_adjustment="none",
        why="Extend both ends about the measured brow centre along its own tangent; "
            "upper/lower edges share an axis, preserving cross-axis thickness."),
    "brow_height_l": _S(
        key="brow_height_l", group="eyebrows", semantic_region="chân mày, toàn bộ",
        side="subject_left", mode="contour",
        spine=BROW_LO_L,
        moving_landmarks=_mset(BROW_LO_L, BROW_UP_L, BROW_ABOVE_L),
        support_landmarks=_mset(A_BROW_HEAD_L, (383, 300)),
        fixed_anchors=_mset(A_LID_UP_L, (362, 263)),
        direction=("fixed", 0.0, -1.0), ramp=(0.25, 0.25), core_frac=0.45, depth=0.18, radius=0.30,
        max_disp=0.100, min_disp=-0.100,
        protection_masks=("iris", "eye", "hair"),
        pose_adjustment="projected_half", occlusion_behavior="none",
        why="khoảng mày–bờ mi trên 20mm SD 3 ⇒ ±2SD 6mm = 0.100 IPD. CHÚ Ý: `brow_height_r` "
            "ĐANG CHẾT (0.0px) ở bản cũ vì `face.pts[::12]` không trúng landmark nào của mày "
            "phải — ở đây tập điểm khai TƯỜNG MINH nên không thể rỗng."),

    # `pose_adjustment="none"` Ở ĐÂY LÀ CỐ Ý, KHÔNG PHẢI SÓT — ghi lại 02/08 sau khi ba báo cáo
    # độc lập cùng đòi đổi nó thành `projected_half`.
    #
    # Bốn spec duy nhất khai `none` trong nhóm có bên (`brow_tilt_l/r`, `eye_tilt_l/r`) trùng
    # KHÍT 1:1 với bốn spec duy nhất có `mode="rotate"` / `unit="deg"`. Đó là lý do, không phải
    # trùng hợp: `_dir_disp` nhánh `rotate` đã lấy cánh tay đòn ĐO TRÊN CHÍNH ẢNH, nên phần rút
    # ngắn do phối cảnh đã nằm sẵn trong công thức. Nhân thêm hệ số bù nữa là ĐẾM HAI LẦN — đo
    # được: hai mày lệch 38% thay vì 22% trong ảnh xuất ra, và 47/132 nửa-slider mất trung vị
    # 9.90% biên độ (tối đa 15.84%), tức phá bất biến 0-pixel-lệch của repo.
    #
    # NẾU AI ĐÓ ĐỔI DÒNG NÀY THÀNH `projected_half`: ảnh xuất đổi pixel ngay, còn con số cổng
    # thì KHÔNG nhúc nhích — `field()` nhân `ag` vào biên độ và `metrics.py` chia lại đúng `ag`
    # ấy, nên `resid = (G·hag)/hag = G` bất biến THEO CẤU TRÚC (đo thực: trung vị đổi 0.69 pp,
    # 0/8 mục đỏ hết đỏ). Tức là trả bằng pixel để mua một con số không đổi.
    #
    # Phần lệch hai bên mà cổng ĐANG đo là lệch ĐƠN VỊ (spec khai `deg`, cổng đọc `px`); nó
    # được sửa ở THƯỚC bằng `lever_arm()` bên dưới, không sửa ở đây.
    "brow_tilt_l": _S(
        key="brow_tilt_l", group="eyebrows", semantic_region="độ nghiêng trục chân mày",
        side="subject_left", mode="rotate",
        spine=BROW_LO_L,
        moving_landmarks=_mset(BROW_LO_L, BROW_UP_L, BROW_ABOVE_L),
        support_landmarks=_mset(A_BROW_HEAD_L),
        fixed_anchors=_mset(A_LID_UP_L),
        direction=("rotate", 285, 1.0), ramp=(0.0, 0.15), core_frac=0.45, depth=0.18, radius=0.30,
        max_disp=8.0, min_disp=-8.0, unit="deg",
        protection_masks=("iris", "eye"),
        pose_adjustment="none", occlusion_behavior="none",   # CỐ Ý — xem khối trên
        why="GIẢI PHẪU: quay quanh ĐẦU MÀY (landmark 285 / 55), không quanh tâm mày. Đầu mày bị "
            "cơ cau mày và gốc mũi giữ gần như cố định; mọi thao tác nâng mày (nội soi, botox "
            "đuôi mày) đều nhấc ĐUÔI. Quay quanh tâm sẽ DÌM đầu mày xuống — đo được ở 8° và "
            "chiều dài mày 0.62 IPD thì đầu mày tụt 0.31·sin8° = 0.043 IPD ≈ 12px trên ảnh mẫu, "
            "đủ để ra vẻ mặt cau có. Độ nghiêng trục mày trong dân số SD ≈4° ⇒ ±2SD = 8°; "
            "đuôi mày dịch 0.62·sin8° = 0.086 IPD."),

    "brow_thick_lo_l": _S(
        key="brow_thick_lo_l", group="eyebrows", semantic_region="bờ DƯỚI dải chân mày",
        side="subject_left", mode="contour",
        # Xương sống DỪNG TRƯỚC đuôi mày; 276 chuyển sang `support` để có dải vuốt. `ramp` KHÔNG
        # khai vì nó là TRƯỜNG CHẾT (grep `\.ramp` chỉ ra một dòng, là `_mirror_spec` sao chép).
        # Muốn biên độ tắt ở một đầu cung thì phải RÚT NGẮN xương sống — không có cách nào khác.
        spine=(285, 295, 282, 283),
        moving_landmarks=_mset(BROW_LO_L),
        support_landmarks=(276,),
        fixed_anchors=_mset(BROW_UP_L, A_LID_UP_L),
        direction=("fixed", 0.0, 1.0), core_frac=0.70, depth=0.12, radius=0.22,
        max_disp=0.016, min_disp=-0.016,
        protection_masks=("iris", "eye"),
        pose_adjustment="projected_half", occlusion_behavior="none",
        why="GIẢI PHẪU: dải mày đo VUÔNG GÓC tại chính landmark bờ dưới (295/282/283/276) trên "
            "demo_train_36 dày 0.0867/0.0860/0.0570/0.0602 IPD = 5.5/5.4/3.6/3.8 mm ở IPD "
            "63 mm — phương pháp đo khai ra để tra lại được. Dân số: mày nhổ mỏng ≈3 mm, mày "
            "rậm tự nhiên ≈8 mm ⇒ nửa khoảng 2.5 mm quanh trung tâm 5.5 mm = 0.040 IPD. Thanh "
            "này chỉ đi MỘT bờ nên lấy nửa: 0.016 IPD = 1.0 mm; `brow_thick_up_l` đi nửa còn "
            "lại, tổng ±0.032 IPD = ±2.0 mm ⇒ thân mày 5.5 → 7.5 mm ở nửa GẦN (+36%) và "
            "5.5 → 7.1 mm ở nửa XA (+29%, vì `pose_gain` nửa xa là 0.800 — con số này KHÁC "
            "nhau hai bên và đó là hành vi có sẵn của `brow_height`, không phải của thanh này). "
            "NGƯỠNG RETOUCH là ngưỡng KẾT CẤU chứ không phải hình khối: lông mày là NÉT, warp "
            "kéo dãn dọc quá ~35% thì nét nhoè thành vệt và người xem đọc ra 'mày vẽ'. +36% ở "
            "sát ngưỡng đó, +50% thì vượt. CHƯA ĐO ĐƯỢC: ngưỡng 35% là suy từ 'lông mày là nét' "
            "chứ chưa quét bằng thước nhoè; SD dân số của bề dày mày cũng không tra được trong "
            "Farkas. Nếu Đại ca có nguồn khác thì chỉ đổi `max_disp`, không đổi cấu trúc. "
            "CHẶN MI TRÊN: khe hở bờ dưới mày → cung mi trên đo được 0.176/0.198/0.238/0.256/"
            "0.229 IPD; `A_LID_UP_L` (386/385/387) GHIM 0 tuyệt đối, cách bờ dưới 0.166–0.218 "
            "IPD ⇒ gradient lớn nhất 0.21, ngưỡng lưới tự gấp là 1.0. Bờ TRÊN cũng là neo, nên "
            "thanh này KHÔNG dịch tâm dải mày — đó đúng là chỗ nó tách bạch khỏi `brow_height`. "
            "ĐO ở +100 (2200px, IPD 272.3): bốn đỉnh xương sống nhận đúng 0.0128 (_l) và 0.0160 "
            "(_r), đuôi 276/46 nhận ĐÚNG 0.00000 cả hai bên."),

    "brow_thick_up_l": _S(
        key="brow_thick_up_l", group="eyebrows", semantic_region="bờ TRÊN dải chân mày",
        side="subject_left", mode="contour",
        spine=(336, 296, 334, 293),
        moving_landmarks=_mset(BROW_UP_L),
        support_landmarks=(300,),
        fixed_anchors=_mset(BROW_LO_L, BROW_ABOVE_L),
        direction=("fixed", 0.0, -1.0), core_frac=0.70, depth=0.12, radius=0.22,
        max_disp=0.016, min_disp=-0.016,
        protection_masks=("iris", "eye"),
        pose_adjustment="projected_half", occlusion_behavior="none",
        why="Nửa TRÊN của cùng phép dày mày — xem `brow_thick_lo_l` cho số dân số và ngưỡng kết "
            "cấu. VÌ SAO PHẢI TÁCH LÀM HAI THANH chứ không dùng `split_v`: hai bờ mày có khoảng "
            "v CHỒNG NHAU (bờ dưới [-0.305,-0.198], bờ trên [-0.394,-0.261], giao trên "
            "[-0.305,-0.261]) nên KHÔNG tồn tại mặt phẳng ngang nào tách chúng — đo được "
            "`split_v` cho 282 (ĐỈNH bờ DƯỚI) hệ số −0.052 và 300 (đuôi bờ TRÊN) +0.377, cả "
            "hai NGƯỢC dấu, tức thanh 'dày lên' sẽ làm MỎNG ĐI đúng ở đỉnh vòm và ở đuôi. "
            "Nguyên nhân sâu hơn: 300 (v=−0.2612) nằm THẤP hơn 283 (v=−0.2750) — hai bờ CẮT "
            "NHAU gần đuôi mày. VÌ SAO KHÔNG DÙNG `direction=(\"normal\",)`: `field()` tra "
            "`nrm_map[spine_ids[j]]` mà `oval_normals()` chỉ trả khoá cho 36 đỉnh `OVAL_ORDER` "
            "⇒ KeyError. Nhóm mày chỉ còn fixed / rotate / radial / split_*. "
            "DƯ ĐỊA LÊN TRÊN: `BROW_ABOVE_L` cách bờ trên 0.133–0.273 IPD, hẹp nhất 0.133 IPD "
            "= 8.4 mm (293→298); nâng 0.016 ⇒ gradient 0.12. Ghim `BROW_LO_L` để khe hở "
            "mày–mi KHÔNG đổi một pixel nào khi kéo thanh này. CỘNG DỒN HAI NỬA: hai nửa dịch "
            "ngược nhau đúng cùng biên độ nên tâm dải mày dịch ĐÚNG 0 — đó là lý do em từ chối "
            "phương án 'chỉ hạ bờ dưới': phương án đó dịch tâm mày 0.8 mm ở +100, tức mượn 13% "
            "tầm của `brow_height`."),

    "brow_distance_l": _S(
        key="brow_distance_l", group="eyebrows", semantic_region="khoảng cách hai chân mày",
        side="subject_left", mode="contour",
        # XƯƠNG SỐNG CHỈ LÀ ĐOẠN TRONG. Không phải tiết kiệm — xem `why`: đuôi mày HẾT CHỖ.
        spine=(285, 295),
        moving_landmarks=_mset(BROW_LO_L, BROW_UP_L),
        support_landmarks=(282, 283, 276),
        fixed_anchors=_mset(A_GLABELLA, BROW_ABOVE_L, A_LID_UP_L),
        direction=("fixed", 1.0, 0.0), core_frac=0.80, depth=0.16, radius=0.34,
        max_disp=0.030, min_disp=-0.030,
        protection_masks=("iris", "eye"),
        pose_adjustment="projected_half", occlusion_behavior="none",
        why="GIẢI PHẪU: hai ĐẦU mày cách nhau 0.4257 IPD = 26.8 mm (đo 285↔55). Đầu mày 285 "
            "lệch khoé mắt trong 362 đúng 0.0233 IPD = 1.5 mm, tức gần như nằm trên đường dọc "
            "qua khoé trong — luật Westmore. Khoảng này gắn với en-en 32 mm SD 2.5 (cùng nguồn "
            "`eye_distance`) ⇒ ±2SD = 5 mm tổng = 2.5 mm/bên = 0.040 IPD. CẮT còn 0.030 IPD = "
            "1.9 mm/bên: da glabella từ đầu mày tới đường giữa chỉ 0.1895 IPD = 11.9 mm, kéo "
            "0.040 là ăn 21% và bắt đầu dồn thành nếp cau — đúng vẻ mặt cau có mà `brow_tilt` "
            "cũng phải tránh. DƯƠNG = XA RA (cùng hợp đồng với `eye_distance`); `_mirror_spec` "
            "lật ('fixed', 1, 0) → ('fixed', −1, 0) nên nửa `_r` cũng đi RA XA. "
            "KHÔNG TỊNH TIẾN CẢ CÁI MÀY — đây là chỗ cố ý KHÁC Evoto, và lý do là SỐ ĐO: cắt "
            "viền mặt bằng ba cách độc lập (giao đa giác `OVAL_ORDER` 36 đỉnh, giao `f.oval` "
            "140 đỉnh, `cv2.pointPolygonTest` trên pixel) đều ra ĐUÔI MÀY ĐÃ NẰM NGOÀI VIỀN: "
            "276 dư −0.033 IPD = −2.1 mm, 300 dư −0.046 IPD = −2.9 mm. Đẩy đuôi ra là đẩy qua "
            "silhouette và kéo cả chân tóc thái dương. ĐO ở +100: đầu mày 285/336 nhận đủ "
            "0.0240 (_l) / 0.0300 (_r); đuôi 276 và 46 nhận ĐÚNG 0.00000; 300 nhận 0.00064 "
            "(0.17 px) còn bản gương 70 nhận 0.00000 — lệch dưới một phần năm pixel. Nếu Đại ca "
            "muốn giống Evoto KỂ CẢ chỗ này thì đổi `spine=(285, 295)` thành `spine=BROW_LO_L`, "
            "và chấp nhận đuôi mày đi qua viền mặt."),

    "brow_arch_l": _S(
        key="brow_arch_l", group="eyebrows", semantic_region="đỉnh vòm chân mày",
        side="subject_left", mode="contour",
        # XƯƠNG SỐNG MỘT ĐỈNH LÀ CỐ Ý, và nó là bản vá của một lỗi ĐO ĐƯỢC — xem `why`.
        spine=(282,),
        moving_landmarks=_mset(BROW_ARCH_LO_L, BROW_ARCH_UP_L),
        fixed_anchors=_mset(A_BROW_HEAD_L, A_BROW_TAIL_L, BROW_ABOVE_L, A_LID_UP_L),
        direction=("fixed", 0.0, -1.0), core_frac=0.20, depth=0.20, radius=0.26,
        max_disp=0.035, min_disp=-0.035,
        protection_masks=("iris", "eye"),
        pose_adjustment="projected_half", occlusion_behavior="none",
        why="GIẢI PHẪU: đỉnh vòm nằm ở 282 (bờ dưới) và 334 (bờ trên), KHÔNG phải điểm giữa. "
            "Chiếu lên chính cung mày: 282 ở t = 0.686 và 334 ở t = 0.646, tức 65–69% chiều dài "
            "tính từ đầu mày — trùng vị trí Westmore. Chiều cao vòm = sagitta so dây cung "
            "đầu–đuôi: 0.1016 và 0.1092 IPD = 6.4 và 6.9 mm. Dân số trải từ mày phẳng ≈2 mm tới "
            "mày cong ≈10 mm, SD ≈2.5 mm ⇒ ±2SD = 5 mm = 0.079 IPD. CẮT còn 0.035 IPD = 2.2 mm "
            "(sagitta 0.1016 → 0.1276, +25.6%) vì đầu và đuôi mày GHIM 0, nên toàn bộ độ cong "
            "thêm phải do dải mày dài 0.5915 IPD hấp thụ; quá 1/3 sagitta gốc thì lông ở đỉnh "
            "bị kéo dãn thành vệt. Chiều ÂM tối đa hạ sagitta còn 4.2 mm — vẫn dương, mày không "
            "bao giờ lật thành chữ V. (SD 2.5 mm là số KHÔNG tra được trong Farkas, xem khai "
            "báo cùng loại ở `brow_thick_lo_l`.) "
            "VÌ SAO `mode=\"contour\"` VỚI XƯƠNG SỐNG MỘT ĐỈNH: `field()` chỉ gọi `_contour_path` "
            "khi `len(spine) >= 2`, nên một đỉnh rơi vào `_polyline` nhánh `len(S)==1` ⇒ t=0, "
            "d=|P−S₀|, plateau (0,1) — tức VẪN LÀ BLOB quanh một tâm. Cái mua được là "
            "`effective_depth()` chỉ đo lại bán kính cho `mode==\"contour\"`. Với `blob` bán "
            "kính 0.20 IPD là CỐ ĐỊNH, và đo trên chính ảnh này cụm vòm trải 0.284 IPD ở nửa xa "
            "nhưng 0.466 IPD ở nửa gần ⇒ 63/65/66 nằm NGOÀI 0.20 và nhận ĐÚNG 0.00 px: mày một "
            "bên là cái vòm, bên kia là cây cột chống. Với `contour`, bán kính tự đo theo từng "
            "bên (0.211 và 0.335) và đo lại được 6/6 điểm sống cả hai bên, hồ sơ nâng ở +100 "
            "(px): _l 282=7.62 · 334=5.94 · 283=5.40 · 293=3.10 · 296=2.23 · 295=1.81; "
            "_r 52=9.53 · 105=9.11 · 53=5.90 · 65=3.57 · 66=3.42 · 63=2.26 — nhọn ở đỉnh, tắt "
            "dần hai bên, đúng hình một cái vòm. `core_frac` 0.20 là thứ tạo ra độ NHỌN đó; nới "
            "lên 0.8 là mày thành mặt bàn, tức nhấc cả thân mày chứ không nâng vòm. "
            "TÁCH BẠCH VỚI `brow_height`: Arch ghim CẢ `A_BROW_HEAD_L` LẪN `A_BROW_TAIL_L` ở 0 "
            "tuyệt đối, Height kéo cả hai đầu đi. Bỏ neo đuôi là hai thanh trùng nhau — neo đó "
            "không phải trang trí."),

    # ══════════════════════════ EYES ══════════════════════════
    "eye_size_l": _S(
        key="eye_size_l", group="eyes", semantic_region="khe mi + hốc mắt",
        side="subject_left", mode="blob",
        moving_landmarks=_mset(EYE_RING_L, EYE_SOCKET_L),
        support_landmarks=_mset(BROW_LO_L)[::2],
        fixed_anchors=_mset(IRIS_RING_L, A_NOSE_ROOT),
        scale_ref=EYE_RING_L,
        direction=("radial",), core_frac=0.62, depth=0.40, radius=0.38,
        max_disp=0.030, min_disp=-0.030,
        protection_masks=("iris",),
        pose_adjustment="projected_half", occlusion_behavior="iris_hard",
        why="khe mi rộng 30.5mm SD 1.8. Giãn 12.5% khe mi = 3.8mm = 0.030 IPD ở điểm xa tâm "
            "nhất. Đây là NGƯỠNG TRÊN của retouch beauty: qua mức đó mống mắt (bị mask giữ "
            "nguyên) trông nhỏ đi so với khe mi và ra mắt búp bê."),

    "eye_height_l": _S(
        key="eye_height_l", group="eyes", semantic_region="độ mở khe mi (trên xuống)",
        side="subject_left", mode="blob",
        moving_landmarks=_mset(EYE_RING_L, EYE_SOCKET_L),
        support_landmarks=_mset(BROW_LO_L)[::2],
        fixed_anchors=_mset(IRIS_RING_L, (362, 263), A_NOSE_ROOT),
        scale_ref=EYE_RING_L,
        direction=("split_v",), core_frac=0.62, depth=0.40, radius=0.34,
        max_disp=0.018, min_disp=-0.018,
        protection_masks=("iris",),
        pose_adjustment="projected_half", occlusion_behavior="iris_hard",
        why="cao khe mi 10.8mm SD 1.1 = 0.171 IPD. ±0.018 mỗi bờ ⇒ khe mi đổi ±0.036 IPD = "
            "±21%. Hai khoé mắt là NEO CỨNG: mở mắt mà khoé cũng giãn là mắt cá."),

    "eye_width_l": _S(
        key="eye_width_l", group="eyes", semantic_region="bề rộng khe mi (khoé trong ↔ khoé ngoài)",
        side="subject_left", mode="blob",
        moving_landmarks=_mset(EYE_RING_L, EYE_SOCKET_L),
        support_landmarks=_mset(BROW_LO_L)[::2],
        fixed_anchors=_mset(IRIS_RING_L, A_NOSE_ROOT),
        scale_ref=EYE_RING_L,
        direction=("split_u",), core_frac=0.62, depth=0.40, radius=0.36,
        max_disp=0.025, min_disp=-0.025,
        protection_masks=("iris",),
        pose_adjustment="projected_half", occlusion_behavior="iris_hard",
        why="ex-en 30.5mm SD 1.8 = 0.484 IPD ⇒ ±0.025 mỗi khoé = ±0.050 IPD = ±10% bề rộng, "
            "tương đương ±2.8SD. Trên nữa thì khoé ngoài chạy ra khỏi hốc mắt thật."),

    # `pose_adjustment="none"` CỐ Ý, cùng lý do với `brow_tilt_l` — đọc khối ghi chú ở đó. Tóm
    # tắt hệ quả: đây là spec QUAY, cánh tay đòn (khoé trong → khoé ngoài) đo trên chính ảnh nên
    # đã tự rút ngắn theo phối cảnh; bù thêm lần nữa là làm hai mắt nghiêng lệch nhau THẬT trong
    # ảnh xuất. Lệch mà cổng đang đo là lệch ĐƠN VỊ, sửa ở thước bằng `lever_arm()`.
    "eye_tilt_l": _S(
        key="eye_tilt_l", group="eyes", semantic_region="độ nghiêng trục khe mi (canthal tilt)",
        side="subject_left", mode="rotate",
        moving_landmarks=_mset(EYE_RING_L, EYE_SOCKET_L),
        support_landmarks=_mset(BROW_LO_L)[::2],
        fixed_anchors=_mset(IRIS_RING_L, A_NOSE_ROOT),
        direction=("rotate", 362, 1.0), core_frac=0.62, depth=0.40, radius=0.36,
        max_disp=5.0, min_disp=-5.0, unit="deg",
        protection_masks=("iris",),
        pose_adjustment="none", occlusion_behavior="iris_hard",   # CỐ Ý — xem khối trên
        why="GIẢI PHẪU: quay quanh KHOÉ TRONG (landmark 362 / 133), không quanh tâm mắt. Khoé "
            "trong bị dây chằng góc mắt trong neo vào xương lệ và KHÔNG di động; mọi phẫu thuật "
            "chỉnh độ nghiêng (canthoplasty ngoài) đều chỉ động vào khoé NGOÀI. Quay quanh tâm "
            "thì khoé trong tụt 0.24·sin5° = 0.021 IPD ≈ 6px trên ảnh mẫu — ra mắt buồn. "
            "Độ nghiêng khe mi dân số 4–8°, SD ≈2.5° ⇒ ±2SD = 5°; khoé ngoài dịch "
            "0.484·sin5° = 0.042 IPD."),

    "eye_corner_in_l": _S(
        key="eye_corner_in_l", group="eyes", semantic_region="khoé mắt trong (endocanthion)",
        side="subject_left", mode="blob",
        moving_landmarks=(362, 382, 398),
        fixed_anchors=_mset(IRIS_RING_L, A_EYEOUT_L, A_NOSE_ROOT),
        direction=("fixed", -1.0, 0.196), core_frac=0.60, depth=0.16, radius=0.22,
        max_disp=0.030, min_disp=-0.030,
        protection_masks=("iris",),
        pose_adjustment="projected_half", occlusion_behavior="iris_hard",
        why="GIẢI PHẪU: khoé TRONG bị dây chằng góc mắt trong neo vào mào lệ — điểm ÍT DI ĐỘNG "
            "NHẤT của con mắt, và vì thế mọi ca 'mở góc mắt' (epicanthoplasty) phải CẮT mới dời "
            "được nó. SỐ: khe mi en-ex 30.5 mm SD 1.8 = 0.484 IPD; en-en 32 mm SD 2.5 = 0.508 "
            "IPD ⇒ ±2SD = 5 mm tổng = 2.5 mm MỘT MẮT = 0.040 IPD. Epicanthoplasty thực tế kéo "
            "dài khe mi 1–3 mm/mắt. Lấy 0.030 IPD = 1.89 mm = 0.76 SD của en-en cho MỘT mắt "
            "(kéo cả hai thanh L và R mới là 1.5 SD), = 6.2% chiều dài khe mi, nằm giữa dải "
            "phẫu thuật. CẮT XUỐNG từ 0.040 vì dải tròng trắng phía TRONG — đo bằng phép chiếu "
            "vành mống mắt lên hướng khoé — rộng 0.073–0.081 IPD tuỳ cách cắt; 0.040 là 50–55% "
            "dải đó và kéo ÂM hết cỡ thì vành mống mắt chạm CỤC LỆ, thứ mắt người bắt ngay vì "
            "cục lệ là mô hồng có màu riêng. 0.030 là 37–41%, còn chừa hơn nửa dải. "
            "HƯỚNG ĐI DỌC TRỤC KHE MI, KHÔNG DỌC TRỤC ẢNH: (−1.0, +0.196) = −11.09° so trục "
            "hai đồng tử, tức VỀ PHÍA MŨI và XUỐNG. Trục thật đo được −11.07° (mắt xa) và "
            "−6.74° (mắt gần); hằng số sai tối đa 4.35° ⇒ thành phần vuông góc trục = "
            "0.030·sin4.35° = 0.0023 IPD = 0.45 px ở IPD 197. DƯƠNG = KHE MI DÀI RA, cùng hợp "
            "đồng với `eye_width` và `eye_distance`. "
            "CHỈ 3 ĐIỂM MOVING LÀ ĐỦ: vòng mi đi qua `_smooth_curve_delta(closed=True, "
            "passes=2)` trước khi thành line handle, và phép đó tự trải target thành hồ sơ "
            "362 1.000 · 398/382 0.846 · 384/381 0.505 · 385/380 0.203 · 386/374 0.049 — đúng "
            "hình một ca mở góc mắt, đối xứng mi trên/mi dưới theo cấu trúc. LƯU Ý CÓ THẬT: hệ "
            "số phục hồi đỉnh của phép fairing tính trên TỔNG target mọi thanh đang bật, nên "
            "bật kèm `eye_size_l` ở +100 thì thanh này mất 11% biên độ tại chính khoé, kèm "
            "`eye_tilt_l` +100 thì mất 24.7%, kèm `eye_height_l` thì KHÔNG mất gì. Đây là hành "
            "vi có sẵn của repo (mọi target không đều trên vòng đều chịu), báo chứ không sửa. "
            "SAI SỐ MEDIAPIPE: 362 nhích vào trong khoé nhìn thấy ~1–2 px @1600 — không có chỉ "
            "số nào tốt hơn, và ở biên độ ≤0.030 IPD thì lệch gốc đó chỉ dời dải vuốt. "
            "NHÃN `protection_masks`: theo quy ước của `eye_size_l`/`eye_tilt_l` — mống mắt "
            "được giữ TRÒN, nhưng bằng LINE HANDLE (khoá này nằm trong `protect."
            "IRIS_CURVE_PINNED`) chứ không bằng mask nhân sau MLS."),

    "eye_corner_out_l": _S(
        key="eye_corner_out_l", group="eyes", semantic_region="khoé mắt ngoài (exocanthion)",
        side="subject_left", mode="blob",
        moving_landmarks=(263, 466, 249),
        fixed_anchors=_mset(IRIS_RING_L, (362, 382, 398), A_NOSE_ROOT),
        direction=("fixed", 1.0, -0.196), core_frac=0.60, depth=0.16, radius=0.22,
        max_disp=0.035, min_disp=-0.035,
        protection_masks=("iris",),
        pose_adjustment="projected_half", occlusion_behavior="iris_hard",
        why="GIẢI PHẪU: khoé NGOÀI neo vào củ Whitnall trên BỜ HỐC MẮT NGOÀI, cách chính nó "
            "chừng 5 mm — đo được 263 → 446 = 0.0756 IPD = 4.76 mm ở IPD 63 mm. Đó là HÀNG RÀO "
            "XƯƠNG: kéo quá quãng đó là kéo khoé ra khỏi hốc mắt, và da vùng đó mỏng nên căng "
            "ra là thấy ngay. SỐ DÂN SỐ: en-ex 30.5 mm SD 1.8 ⇒ ±2SD = 3.6 mm ở MỘT khoé = "
            "0.057 IPD; canthoplasty ngoài dời khoé 2–4 mm. Lấy 0.035 IPD = 2.2 mm = 46% quãng "
            "tới bờ hốc mắt = 1.22 SD của en-ex. LỚN HƠN khoé trong (0.030) vì dải tròng trắng "
            "phía ngoài đo được 0.1245 IPD, gấp 1.71 lần phía trong (0.0727) — cùng quãng kéo "
            "ở đây ép tròng trắng ít hơn 1.7 lần. HƯỚNG (+1.0, −0.196) = dọc trục khe mi, RA "
            "NGOÀI và LÊN; phần 'lên' KHÔNG phải tilt mà là chính độ nghiêng trục khe mi. Muốn "
            "đổi ĐỘ NGHIÊNG thì dùng `eye_tilt_l`; thanh này chỉ kéo DÀI/NGẮN khe mi. Khoé "
            "TRONG là `fixed_anchors` — đúng giải phẫu (canthoplasty ngoài không đụng dây chằng "
            "góc trong), và không ghim thì kéo khoé ngoài sẽ trượt cả con mắt, tức thành "
            "`eye_distance`. "
            "CHỒNG VỚI `eye_tilt_l` — ĐÃ ĐO, KHÔNG PHẢI SUY: tại landmark 263, vector của thanh "
            "này (+0.02748, −0.00539) và của `eye_tilt` (−0.00694, −0.03548) VUÔNG GÓC (góc "
            "89.98°), nên cộng chúng là cộng VECTOR = 0.0457 IPD chứ không phải cộng số học "
            "0.0642. Theo hướng thật sự quan trọng — hướng 263→446 tới bờ hốc mắt — hai thanh "
            "cùng +100 gần như TRIỆT TIÊU nhau (+2.2% quãng); ca xấu thật là out+ / tilt− và nó "
            "tới 58% quãng, vẫn dưới hàng rào xương."),

    # POSITION KHÁC DISTANCE Ở TRỤC, KHÔNG Ở PHẠM VI. `eye_distance_*` trượt NGANG, thanh này
    # trượt DỌC. Cùng nhóm giải `eye_place`, cùng cơ chế (vòng iris đi theo tịnh tiến trung bình
    # của vòng mi), chỉ khác `direction`.
    "eye_position_l": _S(
        key="eye_position_l", group="eyes", semantic_region="vị trí con mắt theo chiều DỌC",
        side="subject_left", mode="blob",
        moving_landmarks=_mset(EYE_RING_L, EYE_SOCKET_L),
        fixed_anchors=_mset(BROW_LO_L, A_NOSE_ROOT),
        direction=("fixed", 0.0, -1.0), core_frac=0.80, depth=0.45, radius=0.45,
        max_disp=0.030, min_disp=-0.030,
        protection_masks=("iris",),
        pose_adjustment="projected_half", occlusion_behavior="iris_hard",
        why="KHÔNG CÓ kích thước giải phẫu nào tên là 'vị trí mắt' — hốc mắt là xương. Nên con "
            "số lấy từ ba thứ ĐO ĐƯỢC: (1) cao khe mi 10.8 mm SD 1.1 = 0.171 IPD ⇒ 0.030 IPD = "
            "1.89 mm = 17.5% chiều cao của chính con mắt, tức mắt trôi một phần sáu bản thân "
            "nó; (2) khoảng hở đo được: bờ mi trên → mép dưới chân mày 0.2034 IPD, bờ mi dưới → "
            "rãnh dưới hốc mắt 0.1490 IPD, nên ±0.030 tiêu 14.7% khoảng hở trên và 20.1% khoảng "
            "hở dưới — nén tối đa 0.20, xa ngưỡng gấp lưới 1.0; (3) chân mày là NEO CỨNG, khoảng "
            "mày–bờ mi trên 20 mm SD 3 ⇒ 1.89 mm = 0.63 SD, tức thanh này ăn vào đúng một biến "
            "thể dân số thật chứ không bịa ra tỉ lệ mới. VIỆC THẬT của nó là chữa LỆCH hai mắt "
            "— vì vậy nó tách L/R; dời CẢ HAI mắt cùng chiều là `midface_length`. Mà lệch mắt "
            "tự nhiên hiếm khi quá 1–2 px @1600 trong khi ±100 dời 4.7–5.9 px, nên `max_disp` "
            "giữ đúng nghĩa nhân trắc; thanh kéo toàn dải ±100 (trần thẩm mỹ ±60 từng khai đã "
            "mở theo đợt chuẩn vùng, xem `reshape._KEP`). DƯƠNG = LÊN, theo "
            "`brow_height_l`; đây là quy ước UI, không phải giải phẫu (file này có hai tiền lệ "
            "ngược nhau: `brow_height` dương = lên, `mouth_position` dương = xuống). "
            "`_mirror_spec` lật ('fixed', 0.0, −1.0) thành (−0.0, −1.0) nên cả hai mắt vẫn đi "
            "LÊN — may là thành phần u bằng 0. "
            "TRỤC DỌC LÀ SUY ĐOÁN, chưa xác minh: trong bảng Evoto nhóm Miệng gọi tên hai trục "
            "tường minh (Vertical / Horizontal), còn nhóm Mắt thì trục ngang đã có tên riêng là "
            "Distance, nên tên còn lại chỉ còn trục dọc để chỉ. Nếu Evoto để Position là HAI "
            "trục thì không phải viết lại spec nào — chỉ cho UI gộp `eye_distance_*` và "
            "`eye_position_*` vào một control 2 chiều."),

    "eye_distance_l": _S(
        key="eye_distance_l", group="eyes", semantic_region="khoảng cách mắt–đường giữa mặt",
        side="subject_left", mode="blob",
        # `support_landmarks` CỐ Ý RỖNG. Thanh CHUNG cũ khai `_mset(BROW_LO_L, BROW_LO_R)[::3]`
        # và đó là một LỖI ĐANG CHẠY, không phải một lựa chọn — xem `why`.
        moving_landmarks=_mset(EYE_RING_L, EYE_SOCKET_L),
        fixed_anchors=_mset(BROW_LO_L, A_NOSE_ROOT),
        direction=("fixed", 1.0, 0.0), core_frac=0.80, depth=0.45, radius=0.45,
        max_disp=0.035, min_disp=-0.035,
        protection_masks=("iris",),
        pose_adjustment="projected_half", occlusion_behavior="iris_hard",
        why="en-en 32 mm SD 2.5 ⇒ ±2SD = 5 mm tổng = 2.5 mm/mắt = 0.040 IPD; lấy 0.035 = 2.2 mm. "
            "`core_frac` 0.80 để cả con mắt TỊNH TIẾN NGUYÊN KHỐI — giãn hình dạng mắt ở đây là "
            "sai thanh. Dương = xa đường giữa, y hệt hợp đồng của thanh chung cũ. "
            "GIỮ NGUYÊN 0.035 KHI TÁCH ĐÔI LÀ CÓ CHỦ Ý VÀ ĐÃ ĐO: thanh chung cũ dùng "
            "`mirror_pair=True`, tức mỗi nửa đã nhận đúng `max_disp` chứ không phải nửa nó. Ở "
            "+100 trên demo_train_36, thanh CŨ cho nửa `l` 0.02800 và nửa `r` 0.03500; hai "
            "thanh TÁCH cho `_l` 0.02800 và `_r` 0.03500 — TRÙNG KHÍT. Kéo hai thanh mới cùng "
            "một giá trị = đúng ảnh của thanh cũ, không phải xấp xỉ. "
            "KHÁC BIỆT DUY NHẤT LÀ MỘT BẢN CHỮA: thanh cũ đưa bốn điểm chân mày (46/55/282/295) "
            "vào `support`, và `field()` cho support trong dải chuyển tiếp nhận trọng số THẬT; "
            "với blob core = 0.8×0.45 = 0.36 thì hai điểm mày giữa lọt trọn vào lõi. Đo ở +100: "
            "282 dịch 0.02800 và 295 dịch 0.02800 (bằng ĐÚNG biên độ đỉnh của cả thanh) trong "
            "khi 46 chỉ 0.00580 và 55 đúng 0.00000. `BROW_LO_L` là một CURVE SỐNG trong "
            "`_curve_definitions(\"eye_place\")`, nên bốn con số đó đi thẳng vào solver: hôm nay "
            "kéo Eye Distance là chân mày một bên trượt ngang 5.5 px còn bên kia đứng yên. Bản "
            "tách khai `support_landmarks=()` và đưa `BROW_LO_L` vào `fixed_anchors` ⇒ đo lại "
            "282 và 295 nhận ĐÚNG 0.00000. ẢNH XUẤT SẼ ĐỔI Ở VÙNG MÀY — đây là thay đổi pixel "
            "CÓ CHỦ Ý, phải báo trước khi so ảnh nghiệm thu."),

    # ⚠ THANH DUY NHẤT TRONG CẢ FILE ĐƯỢC PHÉP LÀM MỐNG MẮT ĐỔI KÍCH THƯỚC. Đợt 2 đã lắp
    # `protect.IRIS_SCALES` + đường KHỔ ĐẦY ĐỦ `reshape._eyeball_field`.
    # Đặc tả DƯỚI ĐÂY vẫn là nguồn duy nhất của biên độ: `_eyeball_field` đọc hệ số phóng thẳng
    # từ `field()` của mục này (bình phương tối thiểu trên vòng mống mắt), không khai lại số nào.
    # Nhóm của nó KHÔNG giải MLS nên các `fixed_anchors`/`radius`/`core_frac` dưới đây không đi
    # vào production — bờ mi đứng yên là nhờ dải mi của `_eyeball_field`, không nhờ neo.
    "eyeball_size_l": _S(
        key="eyeball_size_l", group="eyes", semantic_region="mống mắt + con ngươi, trong khe mi",
        side="subject_left", mode="blob",
        moving_landmarks=IRIS_RING_L,
        fixed_anchors=_mset(EYE_RING_L, A_NOSE_ROOT),
        scale_ref=IRIS_RING_L,
        direction=("radial",), core_frac=0.80, depth=0.20, radius=0.24,
        max_disp=0.012, min_disp=-0.012,
        # RỖNG LÀ CỐ Ý: không lớp bảo vệ nào giữ mống mắt cho thanh này — đó chính là điểm của
        # nó. Thứ giữ mống mắt TRÒN là chính công thức của `reshape._eyeball_field` (phép đồng
        # dạng quanh tâm vòng mống mắt), không phải một mask; `reshape` cho nhóm này `keep = 1`.
        protection_masks=(),
        pose_adjustment="none", occlusion_behavior="none",
        why="GIẢI PHẪU: đường kính mống mắt nhìn thấy (HVID) 11.71 mm SD 0.42 — Rüfer/Schröder/"
            "Erb 2005, Cornea, n=500. Đây là kích thước ỔN ĐỊNH NHẤT trên mặt người: SD chỉ "
            "3.6% giá trị trung bình, trong khi khe mi 5.9% và zy-zy 4.0%. Quy đổi: bán kính "
            "5.855 mm / IPD 63 mm = 0.0929 IPD. ±1SD = ±0.42 mm đường kính = ±3.6%; ±2SD = "
            "±0.84 mm = ±7.2%. NGƯỠNG RETOUCH KHÔNG PHẢI 2SD: hoạ tiết phủ mống mắt của kính áp "
            "tròng thẩm mỹ nằm ở 13.0–14.2 mm (đường kính TOÀN LENS là 14.0–14.5 mm, hai đại "
            "lượng khác nhau), tức +11…+21% so với 11.71 mm, và ĐÓ mới là mức người xem đọc ra "
            "'đeo lens'. Lấy 0.012 IPD = 0.756 mm bán kính = 1.512 mm đường kính = +12.9% theo "
            "nhân trắc — nằm giữa 2SD dân số và ngưỡng lens. "
            "BA BÁN KÍNH KHÁC NHAU, PHẢI NÓI RÕ DÙNG CÁI NÀO: nhân trắc 0.0929 IPD · vành mesh "
            "MediaPipe 0.1123 (_l) và 0.1164 (_r) IPD = rộng hơn nhân trắc 20.9% và 25.3% · "
            "`face.iris_r_px/IPD` = 0.1087. `max_disp` ở đây là DỊCH CHUYỂN CỦA VÀNH MESH, tức "
            "+10.3…+10.7% bán kính vành, KHÔNG phải '+12.9% của 11.71 mm'. "
            "PHÉP GIÃN LÀ ĐỒNG DẠNG THẬT: `_dir_disp` nhánh radial nhân |d| với r_i/r_max ⇒ dịch "
            "chuyển TỈ LỆ bán kính. Đo ở +100: bốn điểm vành nhận 0.01200 / 0.01079 (_l) và "
            "0.01200 / 0.01085 (_r), đúng bằng tỉ số bán kính từng điểm. "
            "`pose_adjustment=\"none\"` CỐ Ý, cùng lý do với bốn spec `rotate`: `scale_ref` là "
            "bán kính iris ĐO TRÊN CHÍNH ẢNH nên phần rút ngắn do phối cảnh đã nằm sẵn trong "
            "con số; nhân `projected_half` lần nữa là đếm hai lần. "
            "BỜ MI: 475 và 477 KHÔNG nằm trên mống mắt nhìn thấy — model iris khớp cả vòng tròn "
            "kể cả phần bị mi che (đo được 475 CAO hơn bờ mi trên 385 là 5.84 px, 477 THẤP hơn "
            "bờ mi dưới 380 là 1.45 px). Kế hoạch cũ định dùng `_rigidify_iris_core` với "
            "`allow_scale` và thu bán kính về khe mi; ĐƯỜNG ĐÃ LẮP (19/09) KHÔNG đi qua chốt đó "
            "nữa: `reshape._eyeball_field` nhân phép đồng dạng với một trọng số đo DỌC TIA từ "
            "tâm mống mắt tới vòng mi trơn (PCHIP của `EYE_RING_*`), bằng ĐÚNG 0 trên và ngoài "
            "vòng mi — khe mi không mở thêm, và phần mống mắt khuất sau mi không có gì để phóng "
            "nên không mất gì. Đo 4 ảnh studio @1024: +100 cho 1.220…1.221 %IPD sau mọi lớp, "
            "0 fold ở ±100."),

    # ══════════════════════════ NOSE ══════════════════════════
    "nose_width": _S(
        key="nose_width", group="nose", semantic_region="cánh mũi (ala nasi)",
        side="midline", mode="blob", mirror_pair=True,
        moving_landmarks=_mset(ALA_RIM_L, ALA_RIM_R),
        support_landmarks=(2, 94, 164),
        fixed_anchors=_mset((0, 13), A_NOSE_ROOT),
        # Dương = rộng hơn. Bản cũ để -u nên kéo phải lại THU cánh mũi.
        direction=("fixed", 1.0, 0.0), core_frac=0.55, depth=0.22, radius=0.26,
        max_disp=0.040, min_disp=-0.040,
        protection_masks=("iris", "nostril"),
        pose_adjustment="projected_half", occlusion_behavior="none",
        why="al-al 34mm SD 2.6 ⇒ ±2SD 5.2mm tổng = 2.6mm/bên = 0.042 IPD. `NOSE_ALA_R` gốc có "
            "20 điểm nhưng 8 điểm cuối đã sang rãnh mũi-má — dùng `ALA_RIM` 12 điểm."),

    "nose_bridge_width": _S(
        key="nose_bridge_width", group="nose", semantic_region="sống mũi + gốc mũi",
        side="midline", mode="blob", mirror_pair=True,
        moving_landmarks=_mset(NOSE_BRIDGE_R, _M(NOSE_BRIDGE_R)),
        support_landmarks=_mset(NOSE_SPINE)[::2],
        fixed_anchors=(133, 362, 168),
        direction=("fixed", 1.0, 0.0), core_frac=0.50, depth=0.20, radius=0.22,
        max_disp=0.028, min_disp=-0.028,
        protection_masks=("iris",),
        pose_adjustment="projected_half", occlusion_behavior="none",
        why="bề rộng gốc mũi 17mm SD 2 ⇒ ±2SD 4mm tổng = 2mm/bên = 0.032 IPD; lấy 0.028 vì "
            "sống mũi là mặt phản chiếu highlight, lệch nhỏ đã đổi hình khối nhìn thấy được. "
            "Ở bản cũ slider này có 0 ĐIỂM ĐIỀU KHIỂN (chết hoàn toàn)."),

    "nose_length": _S(
        key="nose_length", group="nose", semantic_region="chiều dài mũi (n-sn)",
        side="midline", mode="contour",
        spine=NOSE_SPINE,
        moving_landmarks=_mset(NOSE_SPINE, ALA_RIM_L, ALA_RIM_R, TIP_CORE_L, TIP_CORE_R),
        support_landmarks=_mset(NOSE_BRIDGE_R, _M(NOSE_BRIDGE_R))[::4],
        fixed_anchors=(168, 6, 0, 13),
        direction=("fixed", 0.0, 1.0), ramp=(0.85, 0.10), core_frac=0.40, depth=0.30, radius=0.40,
        max_disp=0.055, min_disp=-0.055,
        protection_masks=("iris", "nostril"),
        pose_adjustment="none", occlusion_behavior="none",
        why="n-sn 52mm SD 3.4 ⇒ ±2SD 6.8mm = 0.108 IPD; cắt còn 0.055 vì chiều dài mũi là kích "
            "thước mắt người đọc chính xác nhất trên mặt. `ramp=(0.85,0.10)`: gốc mũi ĐỨNG YÊN "
            "và biên độ tăng dần xuống chóp — kéo cả gốc mũi là dịch nguyên cái mũi, không phải "
            "làm dài mũi."),

    "nose_tip_size": _S(
        key="nose_tip_size", group="nose", semantic_region="chóp mũi (lobule)",
        side="midline", mode="blob",
        moving_landmarks=_mset(TIP_CORE_L, TIP_CORE_R, (1, 2, 4, 19, 94)),
        support_landmarks=_mset(ALA_RIM_L, ALA_RIM_R)[::3],
        fixed_anchors=(168, 6, 197),
        scale_ref=_mset(TIP_CORE_L, TIP_CORE_R),
        direction=("radial",), core_frac=0.55, depth=0.16, radius=0.20,
        max_disp=0.030, min_disp=-0.030,
        protection_masks=("iris", "nostril"),
        pose_adjustment="none", occlusion_behavior="none",
        why="bán kính chóp mũi ≈0.19 IPD; ±0.030 = ±16% thể tích chóp, tương đương một ca "
            "thu gọn đầu mũi vừa phải."),

    "nose_tip_lift": _S(
        key="nose_tip_lift", group="nose", semantic_region="độ hếch chóp mũi (góc mũi-môi)",
        side="midline", mode="blob",
        moving_landmarks=_mset(TIP_CORE_L, TIP_CORE_R, (1, 2, 4, 19, 94)),
        support_landmarks=_mset(ALA_RIM_L, ALA_RIM_R)[::3],
        fixed_anchors=(168, 6, 197, 0),
        direction=("fixed", 0.0, -1.0), core_frac=0.55, depth=0.18, radius=0.22,
        max_disp=0.035, min_disp=-0.035,
        protection_masks=("iris", "nostril"),
        pose_adjustment="none", occlusion_behavior="none",
        why="góc mũi-môi đổi 8° ở cánh tay đòn chóp ≈0.25 IPD ⇒ 0.25·sin8° = 0.035 IPD. "
            "8° là mức thay đổi điển hình của một ca nâng chóp mũi."),

    # ══════════════════════════ MOUTH ══════════════════════════
    "mouth_size": _S(
        key="mouth_size", group="mouth", semantic_region="toàn bộ môi",
        side="midline", mode="blob",
        moving_landmarks=_mset(LIP_UP_ARC, LIP_LO_ARC, LIP_MID),
        support_landmarks=_mset(PERIORAL_R, _M(PERIORAL_R))[::4],
        fixed_anchors=_mset(A_ALA_L, _M(A_ALA_L), A_CHIN_MID),
        scale_ref=_mset(LIP_UP_ARC, LIP_LO_ARC),
        direction=("radial",), core_frac=0.66, depth=0.60, radius=0.44,
        max_disp=0.045, min_disp=-0.045,
        protection_masks=("iris", "teeth"),
        pose_adjustment="none", occlusion_behavior="teeth_hard",
        why="ch-ch 50mm SD 3.3 = 0.79 IPD, nửa = 0.40. ±0.045 = ±11% kích thước miệng "
            "(≈ ±1.7SD). Răng là mask CỨNG: phóng to miệng mà răng to theo là lộ ngay."),

    "mouth_width": _S(
        key="mouth_width", group="mouth", semantic_region="khoé miệng, chiều ngang",
        side="midline", mode="blob", mirror_pair=True,
        moving_landmarks=_mset(LIP_CORNER_R, _M(LIP_CORNER_R)),
        support_landmarks=_mset(PERIORAL_R, _M(PERIORAL_R))[::4],
        fixed_anchors=_mset((0, 13, 17, 14), A_ALA_L, _M(A_ALA_L)),
        # Dương = rộng hơn. Hướng -u cũ kéo hai khoé vào giữa và làm môi thành hình tim.
        direction=("fixed", 1.0, 0.0), core_frac=0.50, depth=0.22, radius=0.28,
        max_disp=0.045, min_disp=-0.045,
        protection_masks=("iris", "teeth"),
        pose_adjustment="projected_half", occlusion_behavior="teeth_hard",
        why="ch-ch 50mm SD 3.3 ⇒ ±2SD 6.6mm tổng = 3.3mm/khoé = 0.052 IPD; lấy 0.045. Điểm "
            "giữa môi là NEO CỨNG, nếu không thì hẹp miệng sẽ dồn môi thành hình quả tim."),

    "upper_lip": _S(
        key="upper_lip", group="mouth", semantic_region="môi trên (vermilion trên)",
        side="midline", mode="contour",
        spine=LIP_UP_ARC,
        moving_landmarks=_mset(LIP_UP_ARC, LIP_INUP_R, _M(LIP_INUP_R), (0, 11, 12, 13)),
        support_landmarks=(61, 291, 17, 14),
        fixed_anchors=_mset(A_ALA_L, _M(A_ALA_L), (2, 94)),
        direction=("fixed", 0.0, -1.0), ramp=(0.30, 0.30), core_frac=0.45, depth=0.12, radius=0.20,
        max_disp=0.030, min_disp=-0.030,
        protection_masks=("iris", "teeth"),
        pose_adjustment="none", occlusion_behavior="teeth_hard",
        why="cao vermilion trên 8.5mm SD 1.6 = 0.135 IPD ⇒ ±2SD 3.2mm = 0.051; lấy 0.030 vì "
            "môi là bộ phận người xem nhìn lâu nhất và cung Cupid biến dạng rất sớm. Chân mũi "
            "là neo cứng — bản cũ đặt tâm slider này ở v=0.90 trong khi môi thật ở v=1.19–1.28, "
            "tức là nó đang chỉnh CÁNH MŨI."),

    "lower_lip": _S(
        key="lower_lip", group="mouth", semantic_region="môi dưới (vermilion dưới)",
        side="midline", mode="contour",
        spine=LIP_LO_ARC,
        moving_landmarks=_mset(LIP_LO_ARC, LIP_INLO_R, _M(LIP_INLO_R), (14, 15, 16, 17)),
        support_landmarks=(61, 291, 0, 13),
        fixed_anchors=_mset(A_CHIN_MID),
        direction=("fixed", 0.0, 1.0), ramp=(0.30, 0.30), core_frac=0.45, depth=0.12, radius=0.20,
        max_disp=0.032, min_disp=-0.032,
        protection_masks=("iris", "teeth"),
        pose_adjustment="none", occlusion_behavior="teeth_hard",
        why="cao vermilion dưới 9.4mm SD 1.7 ⇒ ±2SD 3.4mm = 0.054; lấy 0.032, hơi lớn hơn môi "
            "trên vì môi dưới vốn dày hơn nên cùng số mm ít lộ hơn."),

    "mouth_corner_lift": _S(
        key="mouth_corner_lift", group="mouth", semantic_region="khoé miệng, nâng/hạ",
        side="midline", mode="blob", mirror_pair=True,
        moving_landmarks=_mset(LIP_CORNER_R, _M(LIP_CORNER_R)),
        support_landmarks=_mset(PERIORAL_R, _M(PERIORAL_R))[::4],
        fixed_anchors=_mset((0, 13, 17, 14)),
        direction=("fixed", 0.35, -1.0), core_frac=0.45, depth=0.20, radius=0.26,
        max_disp=0.035, min_disp=-0.035,
        protection_masks=("iris", "teeth"),
        pose_adjustment="projected_half", occlusion_behavior="teeth_hard",
        why="GIẢI PHẪU: KHÔNG phải phép quay. Đây là slider KHÔNG chia bên, nên quay quanh tâm "
            "môi sẽ nhấc khoé này và DÌM khoé kia — ra mặt lệch chứ không ra mặt tươi. Phải "
            "tịnh tiến TỪNG khoé theo hướng LÊN-VÀ-RA-NGOÀI (0.35, −1), đối xứng gương, mô "
            "phỏng cơ gò má lớn (zygomaticus major) kéo khoé môi lên chếch. Biên độ: ca 'corner "
            "lip lift' nâng khoé 2–4mm ⇒ 0.032–0.063 IPD; lấy 0.035 ≈ 2.2mm. Điểm giữa môi là "
            "neo cứng, nếu không thì cả cái miệng đi lên và thành `mouth_position`."),

    "mouth_position": _S(
        key="mouth_position", group="mouth", semantic_region="vị trí miệng theo chiều dọc",
        side="midline", mode="blob",
        moving_landmarks=_mset(LIP_UP_ARC, LIP_LO_ARC, LIP_MID, (2, 94, 164, 18, 200)),
        support_landmarks=_mset(PERIORAL_R, _M(PERIORAL_R))[::4],
        fixed_anchors=_mset(A_ALA_L, _M(A_ALA_L), A_CHIN_MID),
        direction=("fixed", 0.0, 1.0), core_frac=0.70, depth=0.32, radius=0.34,
        max_disp=0.035, min_disp=-0.035,
        protection_masks=("iris", "teeth"),
        pose_adjustment="none", occlusion_behavior="teeth_hard",
        why="sn-sto 22mm SD 2.4 ⇒ ±2SD 4.8mm = 0.076 IPD; cắt còn 0.035 vì cả chân mũi lẫn cằm "
            "đều là neo cứng, nên biên độ lớn sẽ nén vùng nhân trung thành nếp gấp."),

    "mouth_shift": _S(
        key="mouth_shift", group="mouth", semantic_region="vị trí miệng theo chiều NGANG",
        side="midline", mode="blob",
        # `support_landmarks` CỐ Ý RỖNG — đây là quyết định có số đo đằng sau, xem `why`.
        moving_landmarks=LIP_RING_FULL,
        fixed_anchors=_mset(A_ALA_L, _M(A_ALA_L), A_CHIN_MID, (2, 94)),
        direction=("fixed", 1.0, 0.0), core_frac=0.72, depth=0.58, radius=0.60,
        max_disp=0.030, min_disp=-0.030,
        protection_masks=("iris", "teeth"),
        pose_adjustment="none", occlusion_behavior="teeth_hard",
        why="GIẢI PHẪU: đây là thanh NGANG; thanh DỌC đã có tên `mouth_position` (direction "
            "(0,+1), semantic_region khai 'theo chiều dọc', và `reshape.py:131` khai dir (0,1) "
            "— ba nguồn khớp) và trên UI nó chính là Evoto «Vertical». Hai thanh KHÔNG chồng "
            "nhau, chúng VUÔNG GÓC. HƯỚNG DƯƠNG: đo được +100 đẩy miệng sang +u = phía TRÁI "
            "của người trong ảnh = nửa PHẢI màn hình. "
            "SỐ: lệch đường giữa môi so đường giữa mặt trong dân số trung bình ≈1.0 mm SD ≈0.9; "
            "ngưỡng người thường ĐỌC RA 'miệng lệch' là 2.0–3.0 mm (người trong nghề 1.0–2.0). "
            "Quy đổi theo IPD 63 mm (chính bảng này lấy ch-ch 50 mm = 0.79 IPD ⇒ 63.29): 2.0 mm "
            "= 0.0316 IPD ⇒ lấy 0.030 = 1.90 mm. Ba số dân số này em KHÔNG TRA ĐƯỢC trên máy, "
            "và ảnh demo cũng không kiểm chứng được chúng vì chính nó có u[0] lệch trục 2.07 mm "
            "mà quá nửa là do yaw 19°. Đo thật ở ±100: |d|max = 8.18 / 8.28 px, 0 pixel Jacobian "
            "âm trên khổ 1467×2200. "
            "SAI SỐ HỆ THỐNG CỦA MỌI SỐ mm Ở ĐÂY: hằng của file là ch-ch 50 mm = 0.79 IPD, còn "
            "ảnh này đo được ch-ch = 0.7472 IPD (= 47.3 mm) — lệch 5.4%. Mọi con số mm trong ba "
            "`why=` miệng mang sẵn ±5% tuỳ khuôn mặt. "
            "VÌ SAO `support_landmarks` RỖNG — ĐÂY LÀ CHỖ BẢN THIẾT KẾ SAI VÀ ĐÃ ĐO LẠI: với "
            "vành `PERIORAL_THIN`, `core_frac × depth = 0.4176 IPD` nuốt trọn 8/14 điểm hỗ trợ, "
            "và trên ảnh 3/4 các CẶP GƯƠNG nhận biên độ lệch hẳn — 57: 7.9% ↔ 287: 99.6%; "
            "202: 0.0% ↔ 422: 99.6%; 43: 57.6% ↔ 273: 100%; 186: 62.9% ↔ 410: 98.6%. Nửa xa cả "
            "má đi theo miệng như một khối, nửa gần bị ghim: đó là một vệt chéo nhìn thấy được. "
            "Hạ `depth` xuống 0.50 chữa được phần nào nhưng đo được moving min tụt còn 90.2%, "
            "tức một thanh TỊNH TIẾN bắt đầu bóp méo môi. Bỏ hẳn support: moving min 99.6% "
            "(48/48 điểm, chỉ landmark 61 ở 99.6%), bất đối xứng biến mất THEO CẤU TRÚC, và mô "
            "quanh miệng vẫn đi theo — do MLS nội suy giữa vòng môi và các neo, không do một "
            "danh sách support lệch. "
            "CÁI GÌ ĐỨNG YÊN: cánh mũi (`A_ALA_L` hai bên) VÀ chân trụ mũi `(2, 94)` — đo được "
            "landmark 2 (subnasale) trượt 5.42 px = 1.26 mm khi thiếu nó, tức 66% biên độ thanh, "
            "ngay giữa hai cánh mũi đang bị ghim. Cộng cằm `A_CHIN_MID`. "
            "RĂNG LÀ MASK CỨNG (`teeth_hard`, tức KHÔNG thêm vào `protect.TEETH_FOLLOWS`): răng "
            "cắm vào xương, trượt môi 1.9 mm sang ngang thì răng không đi theo — nếu đi theo thì "
            "đường giữa hàm răng lệch khỏi mặt, thứ người xem nhìn thẳng vào. An toàn: feather "
            "răng = FOLD_SAFETY 2.2 × 0.030 = 0.066 IPD, gradient qua dải đó 0.45 < 1.0. Đây là "
            "quyết định NGƯỢC với `mouth_position` (đang nằm trong `TEETH_FOLLOWS`) — nếu Đại ca "
            "thấy răng bị xé mép ở ảnh cười toe thì đảo lại bằng một dòng. "
            "KHÔNG khai \"cavity\": `LIP_RING_FULL` chứa trọn 44/44 điểm `protect.LIP_LANDMARKS` "
            "⇒ `owns()` = True ⇒ mask khoang miệng KHÔNG BAO GIỜ chạy cho thanh này."),

    "mouth_tilt": _S(
        key="mouth_tilt", group="mouth", semantic_region="độ nghiêng trục miệng (quay quanh stomion)",
        side="midline", mode="rotate",
        moving_landmarks=LIP_RING_FULL,
        fixed_anchors=_mset(A_ALA_L, _M(A_ALA_L), A_CHIN_MID, (2, 94)),
        direction=("rotate", 13, 1.0), core_frac=0.72, depth=0.58, radius=0.60,
        max_disp=3.0, min_disp=-3.0, unit="deg",
        protection_masks=("iris", "teeth"),
        pose_adjustment="none", occlusion_behavior="teeth_hard",
        why="GIẢI PHẪU: quay quanh LANDMARK 13 (bờ môi trong ở đường giữa = stomion), KHÔNG "
            "quanh trọng tâm hình học. Vì sao 13: đường giữa mặt tại v = 1.22 nằm ở u = +0.1542 "
            "và 13 lệch khỏi nó +0.0110 IPD — 13 nằm TRÊN trục dọc giữa mặt; còn trung điểm hai "
            "khoé ở u = +0.0774, lệch 0.077 IPD khỏi trục vì mặt quay 19°. Quay quanh trung "
            "điểm hai khoé trên ảnh 3/4 là quay quanh một điểm KHÔNG thuộc mặt phẳng dọc giữa, "
            "và nó vừa quay vừa tịnh tiến cả miệng. 13 cũng ngang tầm trục khoé (v[13] = 1.2179 "
            "so trung bình khoé 1.2250, lệch 0.007 IPD). Điểm 13 tự nhận dịch chuyển 0 theo cấu "
            "trúc (rel = 0) nên không cần ghim nó. "
            "KHÁC `mouth_corner_lift` Ở CHỖ NÀO: `corner_lift` nhấc CẢ HAI khoé lên (biểu cảm "
            "cười, cơ gò má lớn, direction ('fixed', 0.35, −1) đối xứng gương) — hai bên đi "
            "CÙNG chiều. Thanh này một khoé LÊN một khoé XUỐNG. Đó cũng đúng là lý do "
            "`corner_lift` tịnh tiến TỪNG khoé theo pháp tuyến đường môi chứ không quay (quay "
            "quanh tâm môi là nhấc một khoé, dìm khoé kia), còn cái này thì PHẢI là phép quay. "
            "SỐ: nửa bề rộng miệng = cánh tay đòn ≈25 mm (ch-ch 50 mm SD 3.3). Bất đối xứng cao "
            "hai khoé trong dân số trung bình ≈1.0 mm SD ≈0.8 ⇒ 2SD ≈ 2.6 mm ⇒ θ = 3.0°; ngưỡng "
            "người thường đọc ra 'miệng lệch' cũng rơi quanh 3°. (Hai số dân số này KHÔNG tra "
            "được trên máy, xem khai báo cùng loại ở `mouth_shift`.) Đo ±100: |d|max = 6.50 / "
            "6.62 px, 0 pixel Jacobian âm. "
            "PHÉP QUAY NÀY BỊ PHỐI CẢNH LÀM LỆCH — KHAI THẲNG, ĐỪNG GỌI NÓ LÀ 'QUAY ĐÚNG': đo "
            "được khoé GẦN (61) đi 6.56 px còn khoé XA (291) đi 4.07 px, tỉ lệ 1.61×, đúng bằng "
            "tỉ lệ cánh tay đòn ĐÃ CHIẾU 0.4617/0.2854. Cái mà thanh này mô phỏng (mouth cant) "
            "là phép quay trong MẶT PHẲNG TRÁN, mà yaw chỉ nén trục ngang chứ không nén trục "
            "dọc — nên đúng ra hai khoé phải đi BẰNG NHAU về chiều dọc. Hệ quả đo được: tổng "
            "cant 2.47 mm đúng mục tiêu, nhưng kèm một TỊNH TIẾN DỌC ròng (6.12 − 3.94)/2 = "
            "+1.09 px, tức miệng tụt xuống. 1.1 px là nhỏ nhưng là thiên lệch HỆ THỐNG theo yaw, "
            "và mọi ảnh mẫu của repo quay ngang 10–21°. Trên mặt chính diện thanh này chạy đúng. "
            "Cân lại cần một nhánh `direction` mới, KHÔNG làm trong đợt này. "
            "HƯỚNG DƯƠNG: +100 DÌM khoé PHẢI của người (61) và NHẤC khoé TRÁI (291). "
            "Răng CỨNG và `support` rỗng: cùng lý do với `mouth_shift`."),

    "cupid_bow": _S(
        key="cupid_bow", group="mouth", semantic_region="cung Cupid — hai đỉnh nhân trung",
        side="midline", mode="blob", mirror_pair=True,
        moving_landmarks=_mset(CUPID_PEAK, CUPID_UNDER),
        fixed_anchors=_mset(CUPID_NOTCH, A_LIPRING_NOBOW, A_ALA_L, _M(A_ALA_L),
                            LIP_INUP_R, _M(LIP_INUP_R)),
        direction=("fixed", 0.0, -1.0), core_frac=0.45, depth=0.14, radius=0.16,
        max_disp=0.016, min_disp=-0.016,
        protection_masks=("iris", "teeth"),
        pose_adjustment="none", occlusion_behavior="teeth_hard",
        why="GIẢI PHẪU: cung Cupid là chỗ HAI CỘT NHÂN TRUNG cắm vào viền son, nhấc viền lên ở "
            "hai đỉnh; giữa hai cột là khuyết, nơi lực kéo hai cột triệt tiêu. Nên làm rõ cung "
            "= NHẤC HAI ĐỈNH, còn khuyết GIỮ NGUYÊN — không phải dìm khuyết xuống. "
            "SỐ: bề rộng cung (đỉnh↔đỉnh) trong y văn tạo hình 11–13 mm SD ≈1.5; đo trên "
            "demo_train_36 landmark 37↔267 = 0.2124 IPD = 13.44 mm — SÁT MÉP TRÊN của dải đó, "
            "không nằm gọn trong nó. Vẫn là bằng chứng chọn đúng cặp: 39↔269 = 26.99 mm và "
            "40↔270 = 36.35 mm, gấp 2–3 lần, chúng là CÁNH cung. Độ sâu khuyết điển hình "
            "1.5–2.5 mm; đo được 0.0241 IPD = 1.53 mm. "
            "SỐ RA ẢNH, KHÔNG PHẢI SỐ CỦA TRƯỜNG: render thật ở +100 rồi lấy dịch chuyển tại "
            "pixel landmark cho đỉnh 37 = −3.92 px, đỉnh 267 = −3.80 px, khuyết 0 (neo) = "
            "−0.41 px ⇒ độ sâu tăng THẬT 3.51 px = 0.0129 IPD = 0.82 mm ⇒ độ sâu ở +100 là "
            "1.53 + 0.82 = 2.35 mm (đầu trên dải bình thường), ở −100 còn 0.71 mm (cung phẳng — "
            "cũng là một dạng môi có thật). Qua mức đó thì +: cung thành chữ V nhọn không có ở "
            "người; −: viền son thành đường thẳng. Ba số nhân trắc ở trên em không tra được, "
            "nhưng số (c) khớp với đo thật 1.53 mm nên ít nhất không mâu thuẫn. "
            "CÁI GÌ ĐỨNG YÊN: `A_LIPRING_NOBOW` ghim trọn vòng môi thưa TRỪ hai đỉnh — hai khoé "
            "61/291, hai điểm 40/270 trên viền môi trên, bốn điểm 84/91/314/321 trên viền môi "
            "dưới. `CUPID_NOTCH` (0, 11, 12, 13) ghim CỘT GIỮA nên khuyết không nhúc nhích và "
            "độ sâu tăng đúng bằng biên độ. `LIP_INUP_R` + gương ghim BỜ MÔI TRONG — thiếu nó "
            "thì 82 và 312 không nằm trong moving cũng không nằm trong anchor, MLS thả tự do, "
            "và render đo được khe miệng bị nhấc 2.79 px / 1.86 px trong khi điểm giữa 13 bị "
            "ghim (0.02 px): đường khe miệng có sóng và hai bên lệch 1.5×. "
            "VÌ SAO `support_landmarks` RỖNG: để CUPID_LIMB/CUPID_BAND làm support thì trên ảnh "
            "3/4 mỗi nửa lấy trọng tâm riêng và đo được cánh 39 nhận 52% biên độ còn 269 nhận "
            "98% — bên này cung thành mảng bẹt, bên kia vẫn đỉnh nhọn, trên đúng bộ phận người "
            "xem nhìn lâu nhất. Bỏ support: 4/4 điểm moving nhận ĐÚNG 100% ở CẢ HAI nửa, còn "
            "hai cánh do phép fairing vòng môi (`_mouth_outer_ids`, closed, passes 2) rải đều — "
            "đối xứng theo cấu trúc chứ không theo may. "
            "`mirror_pair` LÀ BẮT BUỘC, đã đối chứng: tắt nó đi thì hai đỉnh nhận 0.0073 / "
            "0.0007 (lệch 10×) và hai cánh nhận 0.0000 — thanh chết. "
            "VÌ SAO KHÔNG DÌM KHUYẾT XUỐNG cùng lúc: engine không có `direction` nào đổi DẤU dọc "
            "theo cung — `split_v` đổi dấu theo v, thử trên chính ảnh này nó cho 37 lên 0.11 · "
            "267 lên 0.88 · 39 XUỐNG 1.00, tức khuếch đại bất đối xứng sẵn có và nghiêng cả môi. "
            "Ghim khuyết là cách ĐÚNG làm được với bộ máy hiện có; giá phải trả là môi trên cao "
            "thêm ≤0.82 mm ở đúng hai đỉnh. "
            "`owns()`: `SLIDER_LANDMARKS[\"cupid_bow\"]` giao `protect.LIP_LANDMARKS` = 6/44 = "
            "13.6% ≥ ngưỡng 12% ⇒ owns() = True ⇒ mask khoang miệng nhả. Cột giữa (0,11,12,13) "
            "có mặt trong bảng vùng DÙ là neo chính vì phép tính đó — bỏ chúng ra còn 2/44 = "
            "4.5% và mask khoang miệng sẽ bóp bớt hai điểm 72/302 nằm trong lòng son."),

    # ══════════════════════════ TOÀN CỤC ══════════════════════════
    "eye_symmetry": _S(
        key="eye_symmetry", group="eyes", semantic_region="paired eyelid balance only",
        side="global", mode="global",
        moving_landmarks=_mset(EYE_RING_L, EYE_RING_R, IRIS_RING_L, IRIS_RING_R),
        fixed_anchors=_mset(BROW_LO_L, BROW_LO_R, NOSE_SPINE),
        direction=("blend_mirror",), depth=0.18, radius=0.30,
        max_disp=0.5, min_disp=0.0, unit="blend",
        pose_adjustment="none", protection_masks=("background",),
        why="Paired lid midpoint with pose attenuation; iris follows rigid mean lid shift. "
            "Displacement capped at .035 IPD; does not mirror the whole face."),
    "symmetrize": _S(
        key="symmetrize", group="global", semantic_region="toàn mặt, kéo về đối xứng",
        side="global", mode="global",
        moving_landmarks=_mset(OVAL_ORDER[::2], EYE_RING_L, EYE_RING_R, BROW_LO_L, BROW_LO_R,
                               NOSE_SPINE, ALA_RIM_L, ALA_RIM_R, LIP_UP_ARC, LIP_LO_ARC),
        direction=("blend_mirror",), depth=2.0, radius=2.0,
        max_disp=0.150, min_disp=0.0, unit="blend",
        protection_masks=("iris", "hair", "background"),
        pose_adjustment="none", occlusion_behavior="none",
        why="pha tối đa 0.5 = ĐÚNG trung điểm giữa mặt thật và bản soi gương của nó. Trên 0.5 "
            "là lật quá trung điểm, tức bắt đầu nhân bất đối xứng lên phía ngược lại. LƯU Ý "
            "TƯ THẾ: mọi ảnh mẫu quay ngang 10–21°, và soi gương một khuôn mặt quay ngang thì "
            "phần bất đối xứng đo được là PHỐI CẢNH chứ không phải khuôn mặt. Phải khử yaw "
            "trước khi pha, nếu không slider này đang 'sửa' cái không hỏng."),
}

#: Bảng đầy đủ 71 control. Nửa `_r` sinh tự động ⇒ điều kiện (c) đúng theo CẤU TRÚC.
SPEC: dict[str, SliderSpec] = {}
for _k, _v in _BASE.items():
    SPEC[_k] = _v
    if _k.endswith("_l"):
        _rk = _k[:-2] + "_r"
        SPEC[_rk] = _mirror_spec(_v, _rk)
del _k, _v
# Region ownership for additive controls; old tables/recipes are untouched.
for _new_key in ("eye_symmetry", "brow_length_l", "brow_length_r"):
    SLIDER_LANDMARKS[_new_key] = list(SPEC[_new_key].moving_landmarks)
del _new_key


# =================================================================================================
# BA THANH LẤY VÙNG TỪ `SPEC`, KHÔNG GÕ TAY LẦN THỨ HAI
# =================================================================================================
#
# `SLIDER_LANDMARKS` ở đầu file là bảng GÕ TAY, và `protect` đọc nó ở BA chỗ: `envelope()` (bao
# ảnh hưởng — chính là hình mà công cụ «soi vùng» vẽ ra màn hình), `owns()` (slider có sở hữu
# môi/mắt/mày không) và `hair_coverage()`. Tức nó, chứ không phải `SPEC`, là thứ trả lời câu hỏi
# "vùng của thanh này nằm ở đâu" cho người dùng nhìn.
#
# Hai bảng đã TRÔI KHỎI NHAU và không có gì kêu. Bằng chứng đo được 04/08/2026: ghi chú tại
# `GONION_BONE_R` nói bốn điểm 43/57/202/212 quanh khoé miệng đã bị gạt khỏi `jaw` — nhưng chỉ
# gạt ở `SPEC`; soi gương của chúng (273/287/422/432) vẫn còn nguyên trong `SLIDER_LANDMARKS`,
# nên heatmap `jaw_l` vẫn ĐÓNG ở khoé miệng và vẫn chồng lên `v_shape`. Sửa `SPEC` mà quên bảng
# này là sửa cái người dùng KHÔNG nhìn thấy và để nguyên cái họ nhìn thấy.
#
# Buộc ba thanh vừa chỉnh vùng vào một nguồn duy nhất (luật §C-6 của `docs/BAY-RETOUCH.md`:
# "vùng X nằm ở đâu chỉ được hỏi ở MỘT nơi"). CHỈ ba thanh này, không phải cả 65 mục: các mục
# còn lại đang là mốc đo của `owns()` và của corpus, đổi hàng loạt là đổi nhiều biến một lượt —
# đúng thứ bất biến 12 cấm.
for _hk in ("cheekbone_l", "cheekbone_r", "v_shape_l", "v_shape_r", "jaw_l", "jaw_r",
            # thanh MỚI — luật `moving ∪ spine` là ĐỦ cho chúng vì tập moving đã phủ đúng vùng
            "brow_thick_lo_l", "brow_thick_lo_r", "brow_thick_up_l", "brow_thick_up_r",
            "brow_distance_l", "brow_distance_r", "brow_arch_l", "brow_arch_r",
            "mouth_shift", "mouth_tilt"):
    SLIDER_LANDMARKS[_hk] = sorted(set(SPEC[_hk].moving_landmarks) | set(SPEC[_hk].spine))
del _hk

#: Thứ tự nhóm dùng để SẮP ĐIỂM. Đây là nửa đầu của khoá sắp xếp tất định ở `control_set`.
GROUP_RANK: dict[str, int] = {
    "face_shape": 0, "chin": 1, "face_ratio": 2, "eyebrows": 3,
    "eyes": 4, "nose": 5, "mouth": 6, "global": 7,
}


# =================================================================================================
# RUNTIME — biến đặc tả thành trường dịch chuyển
# =================================================================================================
#
# Không import `landmarks`/`masks`/`cv2` ở cấp module: file này phải nạp được một mình để bảng
# tra còn dùng được trong test, trong tool và trong tài liệu mà không kéo theo MediaPipe.
# Người gọi truyền vào một đối tượng có `.pts`, `.ipd`, `.yaw`, `.to_canonical`, `.from_canonical`.


def _smoothstep(x: np.ndarray) -> np.ndarray:
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def canonical(face) -> np.ndarray:
    """478 landmark trong không gian mặt chuẩn. Một lần cho mỗi khuôn mặt, mọi slider dùng chung."""
    return np.asarray(face.to_canonical(np.asarray(face.pts, np.float32)), np.float32)


def oval_normals(uv: np.ndarray) -> dict[int, np.ndarray]:
    """
    Pháp tuyến HƯỚNG RA NGOÀI tại 36 đỉnh viền mặt gốc, trong không gian chuẩn.

    Tính trên 36 đỉnh GỐC chứ không trên 140 điểm nội suy: 140 điểm kia sinh từ nội suy tuyến
    tính nên pháp tuyến của chúng nhảy bậc ở mỗi đỉnh gốc, còn ở đây mỗi đỉnh lấy tiếp tuyến từ
    hai láng giềng thật nên trơn.
    """
    ring = uv[list(OVAL_ORDER)]
    tang = np.roll(ring, -1, axis=0) - np.roll(ring, 1, axis=0)
    tang /= np.maximum(np.linalg.norm(tang, axis=1, keepdims=True), 1e-6)
    nrm = np.stack([tang[:, 1], -tang[:, 0]], axis=1)
    c = ring.mean(0)
    flip = np.sign(((ring - c) * nrm).sum(1))
    nrm *= np.where(flip < 0, -1.0, 1.0)[:, None]
    return {int(i): nrm[k] for k, i in enumerate(OVAL_ORDER)}


def _polyline(P: np.ndarray, S: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Chiếu `P` lên đường gấp khúc `S`. Trả (t chuẩn hoá 0..1, khoảng cách, đỉnh gần nhất, CHIỀU DÀI CUNG).

    Chiều dài cung trả ra để người gọi quy được khoảng cách về đơn vị IPD. Nó KHÔNG còn dùng để
    tính bề rộng dải vuốt: bản hiện tại (bản 3, xem `_weight`) lấy dải vuốt từ `plateau` mà
    `_contour_path` đo trên chính contour, không quy từ một tỉ lệ hay một bề rộng khai sẵn.

    Chiếu lên ĐOẠN chứ không bắt đỉnh gần nhất: xương sống chỉ có 3–11 đỉnh, và bắt đỉnh sẽ
    lượng tử hoá `t` thành 3–11 bậc — trọng số nhảy bậc theo, và nhảy bậc trong trường dịch
    chuyển là đúng thứ tạo nếp gãy nhìn thấy trên da.
    """
    if len(S) == 1:
        d = np.linalg.norm(P - S[0], axis=1)
        return (np.zeros(len(P), np.float32), d.astype(np.float32),
                np.zeros(len(P), np.int32), 0.0)
    seg = S[1:] - S[:-1]
    L = np.maximum(np.linalg.norm(seg, axis=1), 1e-9)
    cum = np.concatenate([[0.0], np.cumsum(L)])
    total = float(cum[-1])
    w = P[:, None, :] - S[None, :-1, :]                       # (m, k-1, 2)
    s = np.clip((w * seg[None]).sum(2) / (L ** 2)[None], 0.0, 1.0)
    proj = S[None, :-1, :] + s[:, :, None] * seg[None]
    dist = np.linalg.norm(P[:, None, :] - proj, axis=2)       # (m, k-1)
    j = np.argmin(dist, axis=1)
    r = np.arange(len(P))
    t = (cum[j] + s[r, j] * L[j]) / total
    near = np.where(s[r, j] < 0.5, j, j + 1)
    return (t.astype(np.float32), dist[r, j].astype(np.float32),
            near.astype(np.int32), total)


#: Tầm với hiệu dụng = `DEPTH_Q` × phân vị `DEPTH_QUANT` của khoảng cách off-spine THẬT của
#: tập điểm, chặn trong [0.5, 2.5] lần `spec.depth`.
#:
#: VÌ SAO ĐO CHỨ KHÔNG KHAI CỨNG: `spec.depth` là con số cho khuôn mặt CHÍNH DIỆN. Trên ảnh
#: 3/4 thì cùng một cụm giải phẫu trải ra rất khác nhau ở hai nửa — đo trên ảnh yaw 20.7°, cụm
#: má của `face_r` (nửa gần) trải tới 1.155 IPD tính từ đường viền, còn `face_l` chỉ 0.277 IPD,
#: gấp 4.2 lần. Một `depth` cố định thì một bên phủ hết, bên kia bỏ sót — đo được `face_r` có
#: 18/31 điểm `moving` nhận trọng số 0 trong khi `face_l` chỉ 10/31.
#:
#: Đo phân vị của chính tập điểm thì hiệu ứng tư thế nằm SẴN trong con số, không cần mô hình
#: tư thế riêng cho tầm với — nên `pose_gain` chỉ còn chi phối BIÊN ĐỘ.
#: `DEPTH_QUANT = 1.0` (điểm XA NHẤT) chứ không phải một phân vị: quét 4 cấu hình trên 4 ảnh,
#: phân vị 0.80 để lệch trung bình 16.9% giữa số điểm SỐNG hai bên, còn lấy điểm xa nhất với
#: hệ số 1.35 thì còn 13.8% — mà lấn sang bộ phận khác không đổi (jaw_r 1.5% → 1.7%) và biên
#: độ không đổi (11.03 → 11.02 %IPD). Không có gì phải đánh đổi, nên lấy cấu hình tốt hơn.
DEPTH_Q = 1.35
DEPTH_QUANT = 1.00
DEPTH_CLAMP = (0.50, 3.00)


def effective_depth(sp: SliderSpec, d: np.ndarray) -> float:
    """CHỈ áp cho `mode == "contour"`. Slider `blob` (mắt, môi, chóp mũi) có `depth` khai theo
    KÍCH THƯỚC BỘ PHẬN — đo lại từ tập điểm ở đó là tự phá: hốc mắt kéo phân vị lên và `core`
    tụt xuống dưới vành mi, đo được `eye_size_l` rơi từ 2.73 xuống 1.42 %IPD."""
    if sp.mode != "contour" or len(d) == 0:
        return float(sp.depth)
    return float(np.clip(DEPTH_Q * np.quantile(d, DEPTH_QUANT),
                         DEPTH_CLAMP[0] * sp.depth, DEPTH_CLAMP[1] * sp.depth))



def _weight(sp: SliderSpec, t: np.ndarray, d: np.ndarray, depth: float,
            plateau: tuple[float, float] = (0.0, 1.0)) -> np.ndarray:
    """
    Trọng số = (vuốt DỌC cung) × (vuốt NGANG cung).

    `plateau` = (a, b) là đoạn t mà các điểm MOVING chiếm trên đường contour ĐẦY ĐỦ (moving cộng
    vùng support hai bên) — xem `_contour_path`. Trong đoạn đó trọng số bằng 1.0; ngoài đoạn đó
    nó giảm ĐƠN ĐIỆU về 0 ở hai rìa, và quãng giảm ấy trải đúng trên các điểm support thật.

    ĐÂY LÀ CHỖ ĐÃ SỬA HAI LẦN, ghi lại cả hai để khỏi quay lại:

    Bản 1 vuốt theo TỈ LỆ cố định của cung (`ramp = 0.30` mỗi đầu). Cung chỉ 4 đỉnh nên hai đỉnh
    đầu-cuối luôn rơi vào dải vuốt và nhận trọng số 0 — đo được 2/4 điểm moving của `jaw_l` dịch
    ĐÚNG 0.00 px trong khi 2 điểm giữa dịch 14 px. Hai đỉnh nhọn kẹp giữa hai điểm ghim tạo
    gradient dốc đứng, MLS vọt lố, và mắt thấy nếp gấp zigzag trên đường hàm.

    Bản 2 nới cung bằng TIẾP TUYẾN THẲNG để đẩy dải vuốt ra ngoài vùng moving. Điểm moving hết bị
    ghim (122/517 xuống 7/517), nhưng dải vuốt rơi vào một đoạn thẳng tưởng tượng chìa ra ngoài
    mặt, còn support point THẬT nằm trên đường cong nên không nằm trong dải đó: moving cuối dịch
    9.0 px, support ngay cạnh dịch 2.0 px — chuyển tiếp qua ĐÚNG MỘT bước contour, vẫn là khúc gãy.

    Bản này (3): dải vuốt chạy DỌC CHÍNH CONTOUR qua các support point. Dịch chuyển giảm dần đơn
    điệu theo chiều dài cung, nên không còn bậc nào để mắt bắt.
    """
    a, b = plateau
    a = float(np.clip(a, 0.0, 1.0))
    b = float(np.clip(b, a, 1.0))

    up = np.ones_like(t) if a <= 1e-6 else _smoothstep(t / a)
    dn = np.ones_like(t) if b >= 1.0 - 1e-6 else _smoothstep((1.0 - t) / (1.0 - b))
    al = np.where(t < a, up, np.where(t > b, dn, 1.0)).astype(np.float32)

    core = sp.core_frac * depth
    span = max(depth - core, 1e-6)
    dep = np.where(d <= core, 1.0,
                   0.5 * (1.0 + np.cos(np.pi * np.clip((d - core) / span, 0.0, 1.0))))
    return (al * dep).astype(np.float32)


def _contour_path(sp: SliderSpec, uv: np.ndarray) -> tuple[np.ndarray, float, float]:
    """
    Đường đi ĐẦY ĐỦ của một slider contour: support trước → moving → support sau.

    Trả (đường đã sắp thứ tự, t_bắt_đầu_plateau, t_kết_thúc_plateau, CHỈ SỐ landmark từng đỉnh).

    Chỉ số cần để tra vector authoritative của từng đỉnh trong `fmap` — xem `_dense_contrib`.

    VÌ SAO KHÔNG NỚI BẰNG TIẾP TUYẾN THẲNG (cách bản trước làm): nới thẳng đặt dải vuốt vào một
    đoạn thẳng tưởng tượng chìa ra ngoài mặt, trong khi support point THẬT nằm trên đường cong
    giải phẫu và không rơi vào đoạn đó. Đo được: moving cuối dịch 9.0 px, support ngay cạnh dịch
    2.0 px — chuyển tiếp qua ĐÚNG MỘT bước contour, mắt thấy là khúc gãy.

    Nới dọc chính contour thì dải vuốt trải qua các support thật, dịch chuyển giảm ĐƠN ĐIỆU theo
    chiều dài cung — đúng thứ mắt đọc là "liền".

    SẮP THỨ TỰ BẰNG PHÉP CHIẾU chứ không theo thứ tự khai báo: `support_landmarks` là một TẬP,
    thứ tự trong đó không mang nghĩa hình học.
    """
    S = uv[list(sp.spine)]
    if len(S) < 2:
        return S, 0.0, 1.0, list(sp.spine)
    sup = [i for i in sp.support_landmarks if i not in set(sp.spine)]
    if not sup:
        return S, 0.0, 1.0, list(sp.spine)

    Q = uv[sup]
    seg = S[1:] - S[:-1]
    L = np.maximum(np.linalg.norm(seg, axis=1), 1e-9)
    total = float(np.sum(L))
    t0 = ((Q - S[0]) * (seg[0] / L[0])).sum(1) / total
    t1 = 1.0 + ((Q - S[-1]) * (seg[-1] / L[-1])).sum(1) / total
    head = sorted([(t0[k], sup[k]) for k in range(len(sup)) if t0[k] < -0.02])
    tail = sorted([(t1[k], sup[k]) for k in range(len(sup)) if t1[k] > 1.02])
    ids = [i for _, i in head] + list(sp.spine) + [i for _, i in tail]
    P = uv[ids]
    d = np.linalg.norm(np.diff(P, axis=0), axis=1)
    c = np.concatenate([[0.0], np.cumsum(d)])
    tot = max(float(c[-1]), 1e-9)
    return (P.astype(np.float32), float(c[len(head)]) / tot,
            float(c[len(head) + len(sp.spine) - 1]) / tot, ids)


#: Khoảng cách lấy mẫu lại dọc cung (IPD). Landmark nằm ở đâu là do MediaPipe quyết, nên giữa hai
#: mốc liền nhau có thể là quãng dài không ràng buộc gì và MLS lượn sóng ở đó. Điểm dày thêm lấy
#: dịch chuyển từ CÙNG công thức trọng số nên không thêm thông tin — chỉ bịt chỗ hở cho MLS.
RESAMPLE_IPD = 0.06

#: Khoảng cách TỐI THIỂU giữa hai điểm điều khiển, đơn vị IPD.
#:
#: QUÉT ĐO ĐƯỢC (jaw_l/r=100, v_shape_l/r=70, ảnh 09072026, trước bảo vệ):
#:      gap 0.03 -> 188 điểm, d_min 1.27px, minJ -3.377, fold 1799 px
#:      gap 0.08 -> 134 điểm, d_min 2.21px, minJ -0.995, fold 1222 px
#:      gap 0.15 -> 116 điểm, d_min 3.56px, minJ -0.489, fold  130 px   <- chọn
#:
#: CƠ CHẾ, cô lập bằng bốn cấu hình A/B/C/D: điểm dày tính dịch chuyển với off-spine = 0 (trọng
#: số đầy đủ), còn landmark cạnh nó dùng khoảng cách off-spine THẬT nên trọng số nhỏ hơn. Hai
#: điểm cách nhau 1-2 px mang hai đích khác nhau, gradient vượt 1, MLS gấp. KHÔNG phải trùng
#: điểm — là MÂU THUẪN TRỌNG SỐ ở cự ly gần.
#:
#: TỒN ĐỌNG PHẢI GHI RÕ: ở 0.15 hầu hết điểm dày bị loại, tổng còn 116 — ĐÚNG BẰNG bản không
#: dày. Nghĩa là việc dày thêm hiện KHÔNG mang lợi ích nào, nó chỉ hoà về bản cũ. Muốn dày thật
#: thì điểm dày phải dùng CÙNG công thức trọng số với landmark, kể cả phần off-spine, thay vì
#: mặc định d = 0.
#: Dưới mức này MLS coi như hai ràng buộc tại cùng một chỗ; nếu hai đích khác nhau thì trường
#: dịch chuyển buộc phải đổi hướng trong khoảng cách gần bằng 0, tức gradient vượt 1, tức GẤP.


def _mono_interp(x: np.ndarray, y: np.ndarray, xq: np.ndarray) -> np.ndarray:
    """
    Nội suy GIỮ HÌNH DẠNG (monotone Hermite / PCHIP) — không phải spline bậc ba thường.

    VÌ SAO KHÔNG DÙNG SPLINE THƯỜNG: spline bậc ba tự nhiên VỌT LỐ quanh chỗ dữ liệu đổi độ dốc
    đột ngột. Ở đây dữ liệu là biên độ dịch chuyển dọc cung, và chỗ đổi dốc đột ngột chính là
    ranh giới moving → support. Vọt lố ở đó nghĩa là dense point giữa hai knot nhận biên độ LỚN
    HƠN cả hai knot kề — tức tạo ra một bướu không ai yêu cầu, và bướu đó là nếp gấp.

    PCHIP giữ tính đơn điệu từng đoạn: giữa hai knot, giá trị nội suy luôn nằm giữa hai giá trị
    knot. Đó đúng là điều kiện "transition đơn điệu" trong tiêu chí nghiệm thu.
    """
    if len(x) < 2:
        return np.full(len(xq), float(y[0]) if len(y) else 0.0, np.float32)
    o = np.argsort(x)
    xs, ys = np.asarray(x, np.float64)[o], np.asarray(y, np.float64)[o]
    keep = np.concatenate([[True], np.diff(xs) > 1e-9])
    xs, ys = xs[keep], ys[keep]
    if len(xs) < 2:
        return np.full(len(xq), float(ys[0]), np.float32)
    try:
        from scipy.interpolate import PchipInterpolator
        return PchipInterpolator(xs, ys, extrapolate=False)(
            np.clip(xq, xs[0], xs[-1])).astype(np.float32)
    except Exception:
        # Không có scipy thì tuyến tính — vẫn đơn điệu từng đoạn, chỉ kém trơn hơn. Thà kém trơn
        # còn hơn vọt lố.
        return np.interp(xq, xs, ys).astype(np.float32)


def _dense_contrib(sp: SliderSpec, uv: np.ndarray, fmap: dict, nrm_map: dict,
                   Q: np.ndarray) -> np.ndarray:
    """
    Đóng góp của MỘT slider tại các điểm `Q`, NỘI SUY TỪ VECTOR AUTHORITATIVE tại knot.

    `fmap` là {landmark_id: Δuv} mà `field()` đã tính cho slider này — NGUỒN SỰ THẬT DUY NHẤT.
    Hàm này KHÔNG gọi lại `_weight`, `effective_depth` hay tự dựng biên độ. Đó là điểm khác biệt
    với hai bản trước, và là lý do sai số tại knot giờ bằng 0 theo KIẾN TRÚC chứ không theo may.

    Bản 1 và bản 2 đều dựng một field SONG SONG bằng `_weight(d=0)` rồi hy vọng nó trùng với cái
    `field()` tính cho landmark. Nó không trùng: đo được sai số tại knot 4.0–27.7 px, và hai
    ràng buộc lệch nhau ở cự ly vài pixel là định nghĩa của nếp gấp.

    Cách làm: nội suy PCHIP RIÊNG từng thành phần `delta_x`, `delta_y` của vector authoritative
    theo chiều dài cung. KHÔNG chiếu lên pháp tuyến rồi dựng lại — bản trước làm vậy và mất thành
    phần vuông góc, vì `field()` tra pháp tuyến ở đỉnh SPINE còn bản ấy tra ở đỉnh PATH. Pháp
    tuyến không tham gia dựng target.
    """
    if sp.mode != "contour" or not sp.spine or len(sp.spine) < 2 or len(Q) == 0:
        return np.zeros((len(Q), 2), np.float32)
    path, pa, pb, ids = _contour_path(sp, uv)
    if len(path) < 2:
        return np.zeros((len(Q), 2), np.float32)

    seg = np.linalg.norm(np.diff(path, axis=0), axis=1)
    arc = float(seg.sum())
    if arc < 1e-6:
        return np.zeros((len(Q), 2), np.float32)
    s_knot = (np.concatenate([[0.0], np.cumsum(seg)]) / arc).astype(np.float32)

    z = np.zeros(2, np.float32)
    knot_delta = np.stack([np.asarray(fmap.get(int(k), z), np.float32) for k in ids])

    # NỘI SUY THẲNG VECTOR, KHÔNG CHIẾU LÊN PHÁP TUYẾN.
    #
    # Bản trước làm: signed = dot(knot_delta, N_knot); reconstructed = N_knot * signed.
    # Phép đó chỉ đúng khi `knot_delta` NẰM TRỌN trên `N_knot`. Nó không nằm trọn, vì `field()`
    # lấy pháp tuyến bằng cách ánh xạ vị trí dọc cung về `spine_ids[kk]` rồi tra `nrm_map` của
    # ĐỈNH SPINE đó, trong khi bản chiếu cũ tra `nrm_map[path_id]` của ĐỈNH PATH. Hai nguồn
    # khác nhau ⇒ chiếu làm mất thành phần vuông góc.
    #
    # Đo được phần mất ||knot_delta − N·dot||, chính là sai số preMLS:
    #     03062026  jaw_l 3.981e-03  jaw_r 9.895e-03  v_shape_r 8.971e-03  IPD
    #     09072026  jaw_l 3.248e-03  jaw_r 7.887e-02  v_shape_r 8.268e-03  IPD
    # Con số 7.887e-02 của `jaw_r` khớp đúng preMLS 7.79e-02 trong bộ kiểm.
    #
    # Nội suy riêng từng thành phần thì tại `s_knot` giá trị trả về BẰNG ĐÚNG `knot_delta` từng
    # phần tử — sai số bằng 0 theo kiến trúc, không phải theo hiệu chỉnh.
    tq, dq, _, _ = _polyline(Q, path)
    dx = _mono_interp(s_knot, knot_delta[:, 0], tq)
    dy = _mono_interp(s_knot, knot_delta[:, 1], tq)
    # Tắt dần theo khoảng cách RA KHỎI cung. Tại knot thì dq ≈ 0 (đo được tối đa 2.98e-08) nên
    # hệ số này bằng 1.000000000 và KHÔNG ảnh hưởng sai số dựng lại — nó chỉ chặn mẫu của slider
    # khác nằm xa cung này khỏi nhận đóng góp.
    off = np.exp(-(dq / max(float(sp.depth), 1e-6)) ** 2).astype(np.float32)
    return (np.stack([dx, dy], 1) * off[:, None]).astype(np.float32)


def _gap_demand(sp: SliderSpec, uv: np.ndarray) -> np.ndarray:
    """
    Số mẫu THỰC SỰ CẦN cho từng khoảng trống giữa hai knot, suy từ ĐỘ DÀI khoảng đó.

        desired = max(ceil(gap_ipd / RESAMPLE_IPD) - 1, 0)

    Trả mảng dài (số knot − 1). Rỗng nếu slider không phải contour.

    VÌ SAO PHẢI SUY TỪ HÌNH HỌC: bản trước chia `remaining` (phần ngân sách còn trống) theo tỉ lệ
    chiều dài cung — tức coi ngân sách là HẠN NGẠCH PHẢI LẤP ĐẦY. Khi chỉ bật MỘT contour thì gần
    như toàn bộ 149 điểm bị đổ vào một cung, và `RESAMPLE_IPD` không hề tham gia quyết định.

    Đo được hậu quả (`jaw_l=100`, ảnh 03062026), quét theo trần số mẫu dense:
        trần   0 →  73 điểm, raw   0, minJ +0.232
        trần  48 → 117 điểm, raw   0, minJ +0.011
        trần  64 → 134 điểm, raw  14, minJ −0.120
        trần  96 → 146 điểm, raw  26, minJ −0.192
    Lấy mẫu quá dày trên một cung ngắn đặt các ràng buộc sát nhau tới mức MLS không giữ nổi tính
    khả nghịch — nếp gấp xuất hiện từ mức 64.

    Ngân sách 149 là TRẦN, không phải ĐÍCH. Cung ngắn cần ít mẫu thì lấy ít, dù còn trống bao nhiêu.
    """
    if sp.mode != "contour" or not sp.spine or len(sp.spine) < 2:
        return np.zeros(0, np.int32)
    path, _, _, _ = _contour_path(sp, uv)
    if len(path) < 2:
        return np.zeros(0, np.int32)
    gaps = np.linalg.norm(np.diff(path, axis=0), axis=1)
    return np.maximum(np.ceil(gaps / RESAMPLE_IPD).astype(np.int32) - 1, 0)


def _dense_positions(sp: SliderSpec, uv: np.ndarray, per_gap: np.ndarray,
                     arc_ring: tuple[np.ndarray, dict[int, int]] | None = None) -> np.ndarray:
    """
    Vị trí mẫu dày, chèn vào KHOẢNG TRỐNG giữa các knot theo đúng số đã phân bổ.

    `per_gap[i]` = số mẫu chèn vào giữa knot i và knot i+1. Chèn thẳng vào giữa nên không bao giờ
    sinh ra điểm trùng knot — khác hẳn cách cũ (rải đều toàn cung rồi lọc bằng khoảng cách).

    `arc_ring` = (ring_uv, anchor_of) từ `_outline_projection`. Khi có, mẫu giữa hai knot VIỀN
    đi theo CUNG THẬT của `face_boundary` thay vì dây cung giữa hai knot — dây cung của đa giác
    36 đỉnh cắt vào trong đường bao thật tới 0.099 IPD (số đo trong `keyframe.outline_ring`),
    tức mẫu dày lại thụt vào đúng chỗ knot vừa được chiếu ra. Số mẫu KHÔNG đổi so với nhánh dây
    cung — vành ~190 đỉnh chỉ là ĐƯỜNG RAY để nội suy lại đúng `per_gap[i]` điểm, không phải
    điểm điều khiển mới, nên ngân sách 149 giữ nguyên.
    """
    if sp.mode != "contour" or not sp.spine or len(sp.spine) < 2 or per_gap.size == 0:
        return np.zeros((0, 2), np.float32)
    path, _, _, ids = _contour_path(sp, uv)
    if len(path) < 2:
        return np.zeros((0, 2), np.float32)
    seg = np.linalg.norm(np.diff(path, axis=0), axis=1)
    arc = float(seg.sum())
    if arc < 1e-6:
        return np.zeros((0, 2), np.float32)

    if arc_ring is None:
        # Nhánh cũ NGUYÊN VẸN — mọi đường gọi không có contour giữ nguyên từng bit.
        s_knot = np.concatenate([[0.0], np.cumsum(seg)]) / arc
        sq = [np.linspace(s_knot[i], s_knot[i + 1], int(k) + 2)[1:-1]
              for i, k in enumerate(per_gap[:len(s_knot) - 1]) if k > 0]
        if not sq:
            return np.zeros((0, 2), np.float32)
        sq = np.concatenate(sq)
        return np.stack([np.interp(sq, s_knot, path[:, 0]),
                         np.interp(sq, s_knot, path[:, 1])], 1).astype(np.float32)

    ring, anchor_of = arc_ring
    m = len(ring)
    chunks: list[np.ndarray] = []
    for i, k in enumerate(per_gap[:len(path) - 1]):
        k = int(k)
        if k <= 0:
            continue
        f = np.linspace(0.0, 1.0, k + 2)[1:-1]
        pts: np.ndarray | None = None
        ka = anchor_of.get(int(ids[i])) if i < len(ids) else None
        kb = anchor_of.get(int(ids[i + 1])) if i + 1 < len(ids) else None
        if ka is not None and kb is not None and m >= 3 and ka != kb:
            # Hai knot đều nằm trên viền: đi theo vành. Chọn chiều NGẮN theo số đỉnh — cung giữa
            # hai knot lân cận chỉ vài đỉnh, còn chiều sai là gần trọn vòng; cung nào dài quá
            # 1/4 vòng là ghép nhầm (spine không bao giờ nhảy xa vậy) thì bỏ về dây cung.
            fwd = (kb - ka) % m
            bwd = (ka - kb) % m
            span = min(fwd, bwd)
            if 0 < span <= m // 4:
                step = 1 if fwd <= bwd else -1
                chain = ring[[(ka + step * j) % m for j in range(span + 1)]]
                cseg = np.linalg.norm(np.diff(chain, axis=0), axis=1)
                tot = float(cseg.sum())
                if tot > 1e-9:
                    cum = np.concatenate([[0.0], np.cumsum(cseg)]) / tot
                    pts = np.stack([np.interp(f, cum, chain[:, 0]),
                                    np.interp(f, cum, chain[:, 1])], 1)
        if pts is None:
            # Knot trong mặt (support đầu/cuối cung) hoặc vành thoái hoá: dây cung như cũ.
            pts = path[i][None, :] * (1.0 - f[:, None]) + path[i + 1][None, :] * f[:, None]
        chunks.append(pts.astype(np.float32))
    if not chunks:
        return np.zeros((0, 2), np.float32)
    return np.vstack(chunks)


#: Mốc nằm trên MẶT PHẲNG DỌC GIỮA (sagittal). Dùng để dựng lại đường giữa mặt trong ảnh.
MIDLINE_IDX: tuple[int, ...] = (10, 151, 9, 8, 168, 6, 197, 195, 5, 4, 1, 19, 94, 2, 164,
                                0, 13, 14, 17, 18, 200, 199, 175, 152)

#: Chặn hệ số tư thế. Xem lập luận trong `pose_gain`.
POSE_DEPTH_CLAMP = (0.50, 2.00)
POSE_AMP_CLAMP = (0.80, 1.00)   # trần 1.00: `max_disp` phải là TRẦN THẬT, không phải
                                # giá trị chính diện rồi bị tư thế nhân lên quá

#: VÙNG CHẾT của hệ số BIÊN ĐỘ, theo |log(h_trái / h_phải)|.
#:
#: VÌ SAO PHẢI CÓ — đây là nguyên nhân gốc của "chỉnh một cặp đối xứng thì hai bên không ăn
#: đều" mà cổng nghiệm thu 01/08 bắt được ở brow_height 13,2% · eye_height 12,6% · eye_width
#: 10,4% · chin_shape 10,2% (số là PHẦN TRĂM chênh biên độ đỉnh, không phải pixel).
#:
#: Đo được trên 184 ảnh thật của corpus (calibration + validation, KHÔNG đụng holdout), tỉ lệ
#: nửa mặt ở tầm gò má:
#:
#:      log(hl/hr) = −0.0616·yaw − 0.0034      R² = 0.914
#:
#: Nghĩa là `half_widths()` đo tư thế RẤT tốt — nhưng nó không phân biệt được tư thế với bất
#: đối xứng RIÊNG của khuôn mặt. Phần dư của hồi quy trên ảnh chính diện có trung vị |dư| =
#: 0.037, và đó chính là bất đối xứng riêng + nhiễu bộ dò. Không có vùng chết thì phần dư ấy
#: được đối xử y như tư thế: một người có nửa mặt trái rộng hơn vài phần trăm sẽ thấy thanh
#: bên phải yếu hơn, trên tấm ảnh chụp thẳng mặt. Đo được: ở |yaw| < 2° (gần như không quay
#: đầu) hệ số biên độ vẫn cho 2,31% lệch trái/phải.
#:
#: CHỌN 0.10 BẰNG QUÉT, KHÔNG BẰNG ƯỚC. Cột "y hệt" = tỉ lệ ảnh |yaw| ≥ 10° cho hệ số biên độ
#: TRÙNG TỪNG BIT với bản cũ (chúng đã chạm sàn 0.80 nên vùng chết không với tới):
#:
#:      D      lệch ở |yaw|<8   lệch ở |yaw|<2   ảnh yaw≥10 y hệt
#:      0.00        8.37%            2.31%            100%          ← bản cũ
#:      0.05        5.88%            0.00%            100%
#:      0.10        3.39%            0.00%            100%          ← CHỌN
#:      0.12        2.39%            0.00%           98.8%
#:      0.15        0.89%            0.00%           96.3%
#:      0.20        0.00%            0.00%           85.4%
#:
#: 0.10 là vùng chết RỘNG NHẤT còn giữ được 100% ảnh 3/4 nguyên vẹn — tức bốn ảnh mẫu trong
#: bảng đo của `pose_gain` (yaw 10.0° / 15.3° / 20.7° / 16.3°) và mốc đo hồi quy đều KHÔNG đổi.
#: Hệ quả kèm theo: sàn 0.80 nay chạm ở |yaw| ≈ 8,2° thay vì 6,6°, tức đúng chỗ mà corpus đã
#: gọi là hết "chính diện" (|yaw| < 8°). Dưới ngưỡng đó bù tư thế chỉ chạy một phần; trên
#: ngưỡng đó nó chạy đủ như cũ.
#:
#: CHỈ tác động lên hệ số BIÊN ĐỘ. Hệ số TẦM VỚI giữ nguyên tỉ lệ đo được: nó quyết định điểm
#: `moving` nào còn với tới, đó là hình học thuần và đo được nó KHÔNG góp gì vào lệch trái/phải
#: (ép nó về 1.0 không đổi một con số nào trong bảng đo).
POSE_AMP_DEADBAND = 0.10


def midline(uv: np.ndarray) -> tuple[float, float]:
    """Đường giữa mặt trong không gian chuẩn: u = a·v + b, hồi quy trên 24 mốc sagittal.

    KHÔNG dùng u = 0. Gốc toạ độ chuẩn là trung điểm HAI ĐỒNG TỬ, và khi mặt quay ngang thì
    trung điểm hai đồng tử KHÔNG còn nằm trên mặt phẳng dọc giữa — đo trên 4 ảnh mẫu, chênh
    lệch tới 0.28 IPD, tức là mọi phép chia "nửa trái / nửa phải" theo u = 0 đều lệch.
    """
    M = uv[list(MIDLINE_IDX)]
    a, b = np.polyfit(M[:, 1], M[:, 0], 1)
    return float(a), float(b)


def half_widths(uv: np.ndarray, v: float, band: float = 0.5) -> tuple[float, float]:
    """Bề rộng CHIẾU của nửa trái và nửa phải khuôn mặt ở độ cao `v`, đo từ đường giữa."""
    a, b = midline(uv)
    ov = uv[list(OVAL_ORDER)]
    sel = np.abs(ov[:, 1] - v) < band
    if sel.sum() < 3:
        sel = np.ones(len(ov), bool)
    du = ov[sel][:, 0] - (a * ov[sel][:, 1] + b)
    return float(max(du.max(), 1e-3)), float(max(-du.min(), 1e-3))


def _side_gain(uv: np.ndarray, v: float, side: str) -> tuple[float, float]:
    """
    (hệ số TẦM VỚI, hệ số BIÊN ĐỘ) của MỘT nửa mặt ở độ cao `v`.

    Tầm với lấy nguyên tỉ lệ bề rộng chiếu. Biên độ lấy tỉ lệ ĐÃ TRỪ VÙNG CHẾT — xem
    `POSE_AMP_DEADBAND`: phần chênh nhỏ giữa hai nửa trên ảnh chụp thẳng là bất đối xứng
    RIÊNG của người mẫu, không phải phối cảnh, và bù nó là làm yếu thanh trượt một bên.
    """
    hl, hr = half_widths(uv, v)
    m = 0.5 * (hl + hr)
    g = (hl if side == "l" else hr) / m
    # `g` viết lại theo tỉ lệ r = hl/hr: g_l = 2r/(r+1), g_r = 2/(r+1). Nhờ vậy trừ vùng chết
    # làm được TRÊN CHÍNH tỉ lệ (thang log, đối xứng với phép đổi vai hai nửa) rồi mới dựng
    # lại hệ số — trừ thẳng vào `g` thì hai nửa bị trừ hai lượng khác nhau.
    lr = float(np.log(hl / hr))
    lr = float(np.sign(lr) * max(abs(lr) - POSE_AMP_DEADBAND, 0.0))
    r = float(np.exp(lr))
    ga = (2.0 * r / (r + 1.0)) if side == "l" else (2.0 / (r + 1.0))
    return (float(np.clip(g, *POSE_DEPTH_CLAMP)), float(np.clip(ga, *POSE_AMP_CLAMP)))


def pose_gain(face, key: str, uv: np.ndarray | None = None) -> tuple[float, float]:
    """
    (hệ số TẦM VỚI, hệ số BIÊN ĐỘ) theo tư thế đầu, cho slider có bên.

    ĐO ĐƯỢC — VÀ NÓ BÁC BỎ MÔ HÌNH cos(yaw). Bản trước dùng cos(yaw) với lập luận "nửa mặt quay
    ra xa bị rút ngắn theo phối cảnh". Đo bề rộng chiếu THẬT từ đường giữa mặt, ở tầm gò má, trên
    4 ảnh mẫu:

        ảnh                     yaw     cos(yaw)   nửa xa   nửa gần   tỉ lệ gần/xa
        BCPP_03062026_L3_8    +10.0°     0.985      0.803     1.367       1.70
        BCPP_09072026_L1_12   +15.3°     0.965      0.773     1.620       2.10
        BCPP_16062026_L1_11   +20.7°     0.935      0.567     1.667       2.94
        BCPP_24062026_L1-22   +16.3°     0.960      0.755     1.589       2.10

    cos(yaw) tiên đoán chênh 1.5–7%, thực tế chênh 70–194%. Sai số gấp 10–40 lần. Lý do: rút
    ngắn của ảnh chân dung 3/4 KHÔNG chủ yếu do góc quay của một mặt phẳng, mà do khuôn mặt
    CONG — nửa xa cuộn khuất ra sau, còn nửa gần vừa quay về phía ống kính vừa ở gần hơn nên
    được phóng đại. Không mô hình phẳng nào bắt được điều đó; phải ĐO.

    Hậu quả nếu bỏ qua (đo được ở bản trước): với `depth` cố định 0.38 IPD, `face_r` (nửa gần,
    rộng hơn) có 18/31 điểm `moving` rơi ra ngoài tầm với và nhận trọng số 0, còn `face_l` chỉ
    10/31 — hai bên vừa cân về SỐ ĐIỂM lại lệch về SỐ ĐIỂM CÒN SỐNG.

    HAI HỆ SỐ, HAI MỨC CHẶN KHÁC NHAU, CÓ CHỦ ĐÍCH:
      * TẦM VỚI lấy nguyên tỉ lệ đo được (chặn 0.50–2.00) — đây là hình học thuần, không có gì
        để đánh đổi: má bên gần TRONG ẢNH đúng là rộng gấp bấy nhiêu.
      * BIÊN ĐỘ chỉ lấy tỉ lệ đã chặn về 0.80–1.25. Lấy nguyên thì `jaw_r` mạnh gấp 2.9 lần
        `jaw_l` ở cùng giá trị slider, và một slider mà kéo 100 ở hai bên ra hai kết quả lệch
        3 lần là slider không dùng được. Đây là ĐÁNH ĐỔI KỸ THUẬT, không phải suy ra từ giải
        phẫu — nói thẳng. Người tích hợp muốn tỉ lệ nguyên thì đọc `half_widths()` trực tiếp.
        Từ 01/08 biên độ còn TRỪ MỘT VÙNG CHẾT trước khi chặn — `POSE_AMP_DEADBAND`. Vì đã là
        đánh đổi kỹ thuật chứ không phải giải phẫu, nó không có lý do gì để chạy trên ảnh
        chụp thẳng mặt, nơi phần chênh giữa hai nửa là bất đối xứng riêng của người mẫu.
    """
    sp = SPEC[key]
    if sp.pose_adjustment != "projected_half" or sp.side not in ("subject_left", "subject_right"):
        return (1.0, 1.0)
    if uv is None:
        uv = canonical(face)
    idx = sp.moving_landmarks or tuple(range(len(uv)))
    v = float(uv[list(idx)][:, 1].mean())
    return _side_gain(uv, v, "l" if sp.side == "subject_left" else "r")


def lever_arm(face, key: str, uv: np.ndarray | None = None) -> float:
    """
    Cánh tay đòn CHIẾU của một slider QUAY: trục quay → điểm `moving` XA NHẤT, đo trên chính ảnh.

    ĐÂY LÀ ĐƠN VỊ CỦA THƯỚC, KHÔNG PHẢI MỘT PHÉP BÙ CHO ENGINE. `field()` KHÔNG gọi hàm này và
    không được gọi — xem "ĐẾM HAI LẦN" bên dưới. Ai thêm nó vào đường dựng trường là đổi pixel
    ảnh xuất, và đó là việc phải xin phép chủ dự án, không phải việc sửa cổng.

    HỆ QUẢ NGƯỜI DÙNG THẤY, và vì sao cổng cũ kêu oan
    ---------------------------------------------------------------------------------------------
    Bốn spec `mode="rotate"` (`brow_tilt_l/r`, `eye_tilt_l/r`) khai biên độ bằng ĐỘ
    (`unit="deg"`), còn cổng đối xứng lại so hai bên bằng PIXEL. Cùng một góc 8°, nửa mặt quay
    ra xa có cái mày NGẮN HƠN trong ảnh, nên đuôi mày của nó đi được ÍT PIXEL HƠN. Đó là phép
    quay ĐÚNG — quay quanh một trục thì quãng đường tỉ lệ với bán kính, đúng như `_dir_disp`
    nhánh `rotate` viết — chứ không phải solver lệch. Nhưng thước đọc bằng pixel thì toàn bộ
    phần rút ngắn ấy rơi thẳng vào "dư lượng solver" và cổng báo đỏ trong khi ẢNH KHÔNG HỀ SAI.

    Bằng chứng (đo 02/08, 33 ảnh chính diện): hồi quy
        dư lượng `brow_tilt` = 1.084 × (chênh cánh tay đòn hai bên, %) − 0.243,  R² = 0.902
    Hệ số ~1.0 và R² 0.90 nghĩa là dư lượng CHÍNH LÀ phần rút ngắn cánh tay đòn, không phải cái
    gì khác. Tương quan với yaw đo được −1.00. Chia lại cho cánh tay đòn thì cổng so ĐÚNG thứ
    spec khai: TỈ LỆ GÓC ĐẠT ĐƯỢC, đơn vị `deg` — và `brow_tilt` studio 15.98% → 2.38%.

    Cùng ý tưởng với `scale_ref` của nhóm mắt (xem trường `scale_ref` trong `SliderSpec`):
    chuẩn hoá theo VÀNH của chính bộ phận thì con số đo được đúng là con số spec khai. Bốn spec
    `rotate` là chỗ chưa được hưởng.

    VÌ SAO KHÔNG NHÂN NÓ VÀO ENGINE (ba lý do, mỗi lý do đủ để bác một mình)
    ---------------------------------------------------------------------------------------------
    1. ĐẾM HAI LẦN. `_dir_disp` nhánh `rotate` trả `|P − pivot| · radians(amp) · w`. Cánh tay
       đòn `|P − pivot|` ĐO TRÊN CHÍNH TẤM ẢNH nên nó đã tự rút ngắn theo phối cảnh rồi. Nhân
       thêm một hệ số bù nữa = hai mày lệch 38% thay vì 22% TRONG ẢNH XUẤT RA — tức là đi làm
       hỏng cái đang đúng để chiều một con số.
    2. ĐỔI PIXEL. Đo được: khai `projected_half` cho bốn spec này làm 47/132 nửa-slider mất
       trung vị 9.90% biên độ (tối đa 15.84%) — phá bất biến 0-pixel-lệch của repo.
    3. KHÔNG ĂN THUA. `pose_gain` nhân vào biên độ ở `field()`, còn thước chia lại ĐÚNG hệ số
       ấy: `resid = (G·hag)/hag = G`. Dư lượng BẤT BIẾN theo `pose_adjustment` THEO CẤU TRÚC,
       không phải theo số liệu. Đo thực: đổi sang `projected_half` cho trung vị nhúc nhích
       0.69 pp và 0/8 mục đỏ hết đỏ.

    Và `half_widths()` là hình học SAI LOẠI cho slider quay: nó đo bề rộng NỬA MẶT, thứ cần đo
    là cánh tay đòn của CHÍNH PHÉP QUAY (đầu mày → đuôi mày, khoé trong → khoé ngoài). Hai đại
    lượng đó không tỉ lệ với nhau khi mặt vừa quay vừa nghiêng.

    NẾU AI ĐÓ GỠ HÀM NÀY ĐI: cổng quay về so pixel, `brow_tilt` studio đọc lại 15.98% / ffhq
    9.10%, và người đọc bảng sẽ đi "sửa" solver cho một lỗi thuộc về phép đo — tức là bẻ ảnh
    đúng cho khớp thước sai. Đó chính xác là việc đã suýt xảy ra ngày 02/08.

    CHỖ MÙ MÀ NÓ MỞ RA, VÀ CÁI BỊT NÓ: chia cho cánh tay đòn làm cổng mù trước lỗi CỤT TẬP ĐIỂM
    (cắt 4/14 điểm `moving` của `brow_tilt_r` → thước cũ gào 19.29%, thước mới đọc 0.31%) — vì
    cắt mất điểm xa nhất thì cả tử số lẫn mẫu số cùng co. Đúng loại lỗi repo ĐÃ TỪNG CÓ
    (`brow_height_r` chết vì `face.pts[::12]` — xem ghi chú `why` của `brow_height_l`). Bịt bằng BẤT BIẾN
    SPEC, không bằng cổng thống kê: `tests/test_reshape_spec_symmetry.py` bắt buộc hai bên
    `_l`/`_r` có tập điểm soi gương khít nhau. Gỡ test đó = mở lại lỗ.

    Trả 1.0 cho mọi spec KHÔNG quay (66/71 slider của `SPEC`, đếm 24/09) ⇒ phép chia ở cổng là phép nhân với 1 và
    không rò ra ngoài `mode="rotate"`.
    """
    sp = SPEC[key]
    if sp.direction[0] != "rotate":
        return 1.0
    if uv is None:
        uv = canonical(face)
    piv = uv[sp.direction[1]]
    return float(max(np.linalg.norm(uv[list(sp.moving_landmarks)] - piv, axis=1).max(), 1e-6))


def _ref_extent(sp: SliderSpec, P: np.ndarray, uv: np.ndarray, c: np.ndarray, ax: int | None) -> float:
    """Thang chuẩn hoá cho slider giãn: bán kính (hoặc nửa bề rộng) của VÀNH bộ phận."""
    R = uv[list(sp.scale_ref)] if sp.scale_ref else P
    if ax is None:
        return float(np.linalg.norm(R - c, axis=1).max()) or 1.0
    return float(np.abs(R[:, ax] - c[ax]).max()) or 1.0


def _dir_disp(sp: SliderSpec, P: np.ndarray, w: np.ndarray, amp: float,
              nrm: np.ndarray | None, uv: np.ndarray, flip_u: bool) -> np.ndarray:
    """Dịch chuyển của MỘT nửa (hoặc toàn bộ) tập điểm, theo `direction` của đặc tả."""
    kind = sp.direction[0]
    s = -1.0 if flip_u else 1.0

    if kind == "normal":
        return nrm * (w * amp)[:, None]

    # PHÁP TUYẾN, ĐÃ CÂN THEO ĐỘ "NGANG" CỦA VIỀN. Dùng cho V-Shape.
    #
    # VẤN ĐỀ mà nó giải, đo được trên BCPP_03062026 ở v_shape_l/r = ±30 (bản `normal` thuần):
    # đỉnh cằm dịch 0.0227 IPD và 97% số đó là THEO CHIỀU DỌC. Lý do thuần hình học: viền mặt
    # nằm NGANG ở đỉnh cằm, nên pháp tuyến ngoài của nó chỉ THẲNG XUỐNG. Đẩy "ra ngoài" ở đó
    # đúng bằng kéo dài cằm — tức V-Shape làm việc của `chin_length`. Cả hai nửa cùng đẩy nên
    # hai thành phần ngang triệt tiêu và chỉ còn lại đúng phần dọc.
    #
    # CÁCH SỬA: giữ nguyên HƯỚNG (vẫn vuông góc viền — đó là điều kiện để gọt được silhouette
    # mà không trượt mô dọc theo viền), chỉ cân ĐỘ LỚN theo |n_u|, tức theo mức độ "viền đang
    # dựng đứng" tại điểm đó. Hệ quả:
    #
    #     thân hàm (viền dựng đứng, |n_u| ≈ 0.76)   → gần trọn biên độ
    #     sát cằm  (viền nằm ngang, |n_u| ≈ 0.33)   → còn 43%
    #     đỉnh cằm (viền ngang hẳn,  |n_u| = 0)     → 0 TUYỆT ĐỐI, theo cấu trúc
    #
    # "Hội tụ về cằm" vì thế KHÔNG còn là một hằng số vuốt tay mà là hệ quả của chính hình dạng
    # xương hàm: chỗ nào viền đã quay ngang thì chỗ đó không còn là hàm bên nữa.
    #
    # CHUẨN HOÁ theo |n_u| lớn nhất của chính tập điểm, để `max_disp` vẫn đọc đúng nghĩa "dịch
    # chuyển của điểm đi xa nhất". Mẫu số có sàn 0.5: mặt quay nghiêng làm cung bên xa bẹt lại
    # và không có sàn thì phép chuẩn hoá KHUẾCH ĐẠI slider lên vô hạn đúng ở nửa mặt vốn đã
    # kém tin cậy nhất. Sàn 0.5 chặn hệ số phóng ở 2.0×.
    if kind == "normal_lat":
        lat = np.abs(nrm[:, 0])
        lat = lat / max(float(lat.max()), 0.5)
        return nrm * (w * amp * lat)[:, None]

    if kind == "brow_tangent":
        ring = uv[list(sp.moving_landmarks)]
        axis = uv[sp.spine[-1]] - uv[sp.spine[0]]
        axis = axis / max(float(np.linalg.norm(axis)), 1e-6)
        centre = ring.mean(0)
        extent = max(float(np.max(np.abs((ring - centre) @ axis))), 1e-6)
        position = np.clip(((P - centre) @ axis) / extent, -1.0, 1.0)
        return axis[None] * (w * amp * position)[:, None]

    if kind == "fixed":
        d = np.array([sp.direction[1] * s, sp.direction[2]], np.float32)
        d /= max(float(np.linalg.norm(d)), 1e-6)
        return np.broadcast_to(d, P.shape) * (w * amp)[:, None]

    # CHẶN Ở VÀNH. `max_disp` là dịch chuyển CỦA VÀNH bộ phận. Điểm nằm NGOÀI vành (hốc mắt,
    # rãnh mũi-má) không được dịch nhiều hơn vành chỉ vì nó ở xa tâm hơn — đo được `eye_height`
    # vọt lên 4.0–4.4% IPD trong khi khai 1.8%, vì hốc mắt cách tâm gấp 2.4 lần bờ mi. Trong
    # vành thì vẫn tỉ lệ tuyến tính (đó mới là phép giãn); ngoài vành thì bão hoà và chỉ còn
    # `w` vuốt xuống.
    if kind == "radial":
        c = P.mean(0)
        off = P - c
        r = np.maximum(np.linalg.norm(off, axis=1), 1e-9)
        if sp.unit == "scale":
            return off * (w * amp)[:, None]
        f = np.minimum(r / _ref_extent(sp, P, uv, c, None), 1.0)
        return (off / r[:, None]) * (w * amp * f)[:, None]

    if kind in ("split_v", "split_u"):
        ax = 1 if kind == "split_v" else 0
        c = P.mean(0)
        f = np.clip((P[:, ax] - c[ax]) / _ref_extent(sp, P, uv, c, ax), -1.0, 1.0)
        out = np.zeros_like(P)
        out[:, ax] = w * amp * f
        return out

    if kind == "rotate":
        piv = uv[sp.direction[1]]
        sign = sp.direction[2] * s
        rel = P - piv
        # quay quanh `piv`: vận tốc góc vuông góc bán kính, ĐỘ LỚN TỈ LỆ bán kính — đó là điều
        # phân biệt một phép QUAY thật với "đẩy đầu này lên, đầu kia xuống".
        perp = np.stack([rel[:, 1], -rel[:, 0]], axis=1) * sign
        return perp * (w * np.radians(amp))[:, None]

    raise ValueError(f"direction không hiểu được: {sp.direction!r}")


def field(face, key: str, value: float, uv: np.ndarray | None = None,
          nrm_map: dict | None = None, rim_plateau: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """
    Đóng góp của MỘT slider: (chỉ số landmark, Δuv trong không gian mặt chuẩn).

    `value` là giá trị slider −100..100. Không đọc pixel nào — chỉ hình học.

    `rim_plateau` (công thức bản 8, `reshape` truyền xuống): slider `blob` NHÓM MẮT có `scale_ref`
    nới `depth` vừa đủ để bình nguyên trọng số CHỨA TRỌN VÀNH — `max_disp` khai cho vành (xem `_dir_disp`
    «CHẶN Ở VÀNH» và `scale_ref`). Không có nó, tâm trọng số (trọng tâm moving + support, bị mày
    kéo lên) đặt điểm vành xa nhất NGOÀI lõi `core_frac·depth`: đo 26/09 trên 11 ảnh studio chính
    diện, `eye_size` chỉ yêu cầu 0,82–0,98 biên độ khai, mỗi bên một khác ⇒ lệch L/R của CHÍNH yêu
    cầu (trung vị 6,1 %) rơi vào cổng dư lượng đối xứng. Vành đã nằm trong lõi (vd vòng mống
    mắt của Eyeball Size: lõi 0,16 IPD) thì `depth` không đổi — trùng bit.
    CHỈ nhóm mắt, CỐ Ý: `nose_tip_size`/`mouth_size` cũng giao thiếu ở vành (đo 26/09, 4 ảnh:
    0,62–0,98 / 0,68–1,00) nhưng không cổng nào chấm chúng và bật lên là đổi biên độ tới +60 % —
    việc đó cần một lượt so ảnh riêng, không đi ké bản sửa đối xứng mắt.
    """
    sp = SPEC[key]
    if uv is None:
        uv = canonical(face)
    if nrm_map is None:
        nrm_map = oval_normals(uv)

    # TẬP ĐIỂM = moving + SUPPORT NẰM TRONG DẢI CHUYỂN TIẾP.
    #
    # Bản trước chỉ trả `moving_landmarks`, nên support landmark giữ nguyên dịch chuyển 0 trong
    # `d_uv`. Nhưng dải vuốt chạy DỌC QUA chính các support đó và bảo chúng phải dịch giảm dần.
    # Hai nguồn nói hai điều khác nhau về cùng một điểm: `d_uv` bảo 0, dense point cạnh nó nội
    # suy ra 3-4 px. Mâu thuẫn ở cự ly vài pixel ⇒ gradient vượt 1 ⇒ MLS gấp. Đo được 2225 pixel
    # Jacobian âm khi để nguyên.
    #
    # Support trong dải chuyển tiếp nhận ĐÚNG biên độ mà `_weight` tính cho vị trí của nó — giảm
    # đơn điệu về 0 ở rìa. `fixed_anchors` KHÔNG có ở đây và vẫn giữ 0 tuyệt đối, đúng vai trò.
    _mv = list(sp.moving_landmarks)
    _tr = [i for i in sp.support_landmarks
           if i not in set(_mv) and i not in set(sp.fixed_anchors)]
    idx = np.array(_mv + _tr, np.int32)
    if idx.size == 0:
        return np.array(_mv, np.int32), np.zeros((0, 2), np.float32)

    base = float(np.clip(value, -100.0, 100.0)) / 100.0
    base *= (sp.max_disp if base >= 0 else -sp.min_disp)
    _, ag = pose_gain(face, key, uv)          # tầm với đã đo từ chính tập điểm, xem effective_depth

    P = uv[idx]
    S = uv[list(sp.spine)] if sp.spine else P.mean(0, keepdims=True)
    # Chiếu lên đường contour ĐẦY ĐỦ (support trước + moving + support sau) — xem `_contour_path`.
    # Chiếu lên riêng spine thì hai điểm moving ở hai đầu luôn bị ramp ghim 0, và đó là nguồn
    # nếp gấp zigzag.
    # CHỈ spec CÓ XƯƠNG SỐNG mới đi qua đường contour. Spec `blob`/`global` không có spine —
    # ngữ nghĩa của chúng là RADIAL quanh trọng tâm, không phải dọc một cung — và ép chúng qua
    # `_contour_path` thì polyline rỗng, `_polyline` gọi argmin trên mảng rỗng và NÉM NGOẠI LỆ.
    # Đo được: 38/96 ca crash, gồm toàn bộ nhóm Mắt, Mũi, Miệng và các slider tỉ lệ mặt.
    #
    # Đây là lỗi của bản trước: nó thay `S = ... if sp.spine else P.mean(0)` bằng một lời gọi
    # `_contour_path` vô điều kiện, tức áp ngữ nghĩa contour cho cả những spec chưa bao giờ có nó.
    if sp.spine and len(sp.spine) >= 2:
        path, pa, pb, path_ids = _contour_path(sp, uv)
    else:
        path, pa, pb, path_ids = S, 0.0, 1.0, list(sp.spine)
    t, d, near, arc = _polyline(P, path)

    nrm = None
    if sp.direction[0] in ("normal", "normal_lat"):
        spine_ids = list(sp.spine)
        # `near` đánh theo đường ĐẦY ĐỦ; quy về chỉ số spine bằng tỉ lệ vị trí dọc cung.
        ns = len(spine_ids)
        kk = np.clip(((t - pa) / max(pb - pa, 1e-6) * (ns - 1)).round().astype(int), 0, ns - 1)
        nrm = np.stack([nrm_map[spine_ids[int(j)]] for j in kk])

    if not sp.mirror_pair:
        depth = effective_depth(sp, d)
        if rim_plateau and sp.mode == "blob" and sp.group == "eyes" and sp.scale_ref:
            rim = np.isin(idx, sp.scale_ref)
            if rim.any():
                depth = max(depth, float(d[rim].max()) / max(sp.core_frac, 1e-6))
        w = _weight(sp, t, d, depth, (pa, pb))
        return idx, _dir_disp(sp, P, w, base * ag, nrm, uv, flip_u=False)

    # Slider ĐÔI: hai nửa có tâm RIÊNG, hướng soi gương, VÀ hệ số tư thế riêng. Chia theo ĐƯỜNG
    # GIỮA MẶT chứ không theo u = 0 — mặt quay ngang thì mũi và miệng lệch khỏi trục hai đồng tử
    # tới 0.28 IPD, và chia ở 0 sẽ ném vài điểm cánh mũi sang nhầm nửa (rồi bị đẩy ngược hướng).
    a, b = midline(uv)
    off = P[:, 0] - (a * P[:, 1] + b)
    vbar = float(P[:, 1].mean())
    out = np.zeros_like(P)
    for half, flip, sd in ((off >= 0, False, "l"), (off < 0, True, "r")):
        if not half.any():
            continue
        _, hag = _side_gain(uv, vbar, sd) if sp.pose_adjustment == "projected_half" else (1.0, 1.0)
        sub = P[half]
        ts, ds, _, _a2 = _polyline(sub, sub.mean(0, keepdims=True) if not sp.spine else path)
        ws = _weight(sp, ts, ds, effective_depth(sp, ds), (pa, pb))
        n2 = nrm[half] if nrm is not None else None
        out[half] = _dir_disp(sp, sub, ws, base * hag, n2, uv, flip_u=flip)
    return idx, out


# =================================================================================================
# TẬP ĐIỂM ĐIỀU KHIỂN — TẤT ĐỊNH VÀ CÓ TRẦN
# =================================================================================================
#
# RÀNG BUỘC CỨNG: tổng ≤ 149 điểm. Benchmark đã khoá trên máy này: ms = 0.343·n − 3.6, nên
# 149 điểm = 47.5 ms/khung, sát trần 50 ms. Tập điểm là HỢP của mọi slider KHÁC 0, cộng slider
# đang thao tác, cộng support, cộng neo. KHÔNG chỉ nạp slider đang kéo — làm thế thì mọi chỉnh
# sửa trước đó biến mất khỏi trường dịch chuyển ngay khi chạm slider tiếp theo.
#
# THỨ TỰ: sắp theo (VAI TRÒ, nhóm, cặp gương, chỉ số landmark). Không có chỗ nào cho thứ tự
# người dùng kéo lọt vào, nên bật cùng một tập slider theo thứ tự nào cũng ra CÙNG một mảng —
# `tests/test_anatomy_bat_bien.py::test_tat_dinh` chứng minh bằng so sánh từng bit.

#: Vai trò → hạng. Thứ tự này vừa là khoá sắp xếp, vừa là thứ tự BỊ GIẢM MẬT ĐỘ (cao trước).
ROLE_SPINE, ROLE_FRAME, ROLE_ANCHOR, ROLE_MOVING, ROLE_SUPPORT = 0, 1, 2, 3, 4
ROLE_NAME = {0: "spine", 1: "frame", 2: "anchor", 3: "moving", 4: "support"}

#: Sàn số CẶP GƯƠNG được giữ lại ở mỗi vai trò khi phải giảm mật độ.
_FLOOR = {ROLE_SUPPORT: 0, ROLE_MOVING: 6, ROLE_ANCHOR: 2, ROLE_FRAME: 10, ROLE_SPINE: 6}

#: Số neo vòng quanh mặt. Neo vòng CHỈ để MLS có ràng buộc hình học đúng ở xa; việc chặn nền do
#: `reshape._guard_distance` lo (đo được 0% dịch chuyển vượt 1.0 IPD ngoài viền), nên 32 → 20 là
#: 4.1 ms/khung trả lại cho vùng giải phẫu.
RING_N = 20
RING_R = 2.2

# =================================================================================================
# KHUNG XƯƠNG — TẬP ĐIỂM LUÔN CÓ MẶT, BẤT KỂ SLIDER NÀO ĐANG BẬT
# =================================================================================================
#
# ĐÂY LÀ SỐ ĐO ĐÃ BẮT ĐƯỢC LỖI. Bản đầu của file này chỉ nạp điểm của slider đang bật, và đo trên
# 4 ảnh thật thì `jaw_l` kéo hết cỡ chỉ còn 14.6% năng lượng dịch chuyển nằm trong vùng hàm —
# 85% rải khắp mặt. Nguyên nhân: MLS nội suy TRƠN giữa các điểm điều khiển, nên vùng nào không có
# điểm thì trường dịch chuyển tự do lan qua. Bản cũ của `reshape` vô tình tránh được vì nó nạp
# `oval[::3] + pts[::12]` = 87 điểm rải khắp mặt, và những điểm đứng yên đó GIAM biến dạng lại.
#
# Khung xương làm đúng việc đó nhưng có chủ đích và chỉ tốn 29 điểm: 12 đỉnh viền mặt cách đều
# (OVAL_ORDER[::3], đối xứng gương tuyệt đối vì 0 và 18 tự đối xứng) cộng 17 mốc trong.
FRAME: tuple[int, ...] = _mset(
    OVAL_ORDER[::3],
    (168, 4, 0, 17, 152),                       # gốc mũi, chóp mũi, giữa hai môi, cằm
    (55, 46, 33, 133, 61, 205),                 # đầu/đuôi mày, hai khoé mắt, khoé miệng, gò má
    _M((55, 46, 33, 133, 61, 205)),
)


def _pair_key(i: int) -> int:
    """Khoá BẤT BIẾN QUA GƯƠNG. Nhờ nó, cặp (i, MIRROR[i]) luôn đứng cạnh nhau và bị giảm mật
    độ CÙNG LÚC — đó là cách giữ điều kiện (c) đúng ở MỌI mức giảm mật độ, không chỉ mức đầy."""
    return min(int(i), int(MIRROR[i]))


def _groups(entries: list[tuple]) -> list[list[tuple]]:
    """Gom theo cặp gương, đã sắp. Đơn vị giảm mật độ là CẶP, không phải điểm."""
    by: dict[int, list[tuple]] = {}
    for e in entries:
        by.setdefault(e[2], []).append(e)
    return [by[k] for k in sorted(by)]


def _pick(groups: list, n: int) -> list:
    """Chọn `n` cặp TRẢI ĐỀU. `linspace` chứ không phải `[::k]`: bước nhảy cố định làm rơi hẳn
    một đầu cung khi số cặp không chia hết, và rơi đầu cung nghĩa là mất luôn chỗ vuốt về 0."""
    if n >= len(groups):
        return groups
    if n <= 0:
        return []
    sel = sorted({int(round(x)) for x in np.linspace(0, len(groups) - 1, n)})
    return [groups[i] for i in sel]


def control_set(active: dict[str, float], focus: str | None = None,
                budget: int = 149, ring: int = RING_N,
                exclude: frozenset = frozenset(),
                sticky: frozenset = frozenset()) -> dict:
    """
    Tập điểm điều khiển cho một khung hình. Trả dict:
        idx      list[int]  chỉ số landmark, ĐÃ SẮP TẤT ĐỊNH
        role     list[int]  vai trò của từng điểm
        synth    list[(landmark_gốc, du, dv)]
        ring     int        số neo vòng
        total    int        idx + synth + ring
        thinned  bool       có phải giảm mật độ không
        sliders  list[str]  slider tham gia, đã sắp

    `active` = MỌI slider khác 0. `focus` = slider người dùng đang chạm (kể cả khi đang bằng 0).
    `sticky` = mọi slider đã từng được chạm trong phiên.

    VÌ SAO CẦN `sticky`, VÀ ĐÂY LÀ CON SỐ: thêm điểm điều khiển vào MLS làm đổi trường dịch
    chuyển kể cả khi những điểm đó dịch 0 — chúng ghim vùng quanh chúng. Đo trên ảnh thật, nền
    đang bật {jaw_l −60, chin_taper −40}, so trường trước và sau khi nạp thêm tập điểm của một
    slider ĐANG BẰNG 0:

        + eye_size_l        max|Δ| = 0.255 %IPD  (0.74 px ở IPD 290)
        + nose_width        max|Δ| = 0.563 %IPD  (1.63 px)
        + forehead_height   max|Δ| = 0.182 %IPD  (0.53 px)

    tức 3–6% biên độ của chính phép chỉnh đang có. `focus` KHÔNG xoá được cú nhảy này — đo được
    hai đường (chạm-với-focus và 0→0.001-không-focus) cho ĐÚNG cùng một con số, vì cả hai đều
    dẫn tới cùng một tập điểm. Cái `focus` mua được là DỜI cú nhảy về thời điểm nhấn chuột, khi
    slider còn bằng 0 và người dùng chưa nhìn vào kết quả.

    `sticky` xoá hẳn nó trong phần còn lại của phiên: tập điểm chỉ LỚN LÊN, không bao giờ co
    lại, nên kéo một slider về 0 rồi kéo lại không sinh cú nhảy nào. Cái giá là ngân sách bị
    tiêu sớm — và đó là lý do cơ chế giảm mật độ phải có sẵn chứ không phải tuỳ chọn.
    """
    names = sorted({n for n, v in active.items() if float(v) != 0.0 and n in SPEC}
                   | {n for n in sticky if n in SPEC})
    if focus and focus in SPEC and focus not in names:
        names.append(focus)
        names.sort()

    best: dict[int, tuple[int, int]] = {}      # idx -> (role, group_rank)
    for i in FRAME:
        best[int(i)] = (ROLE_FRAME, GROUP_RANK["global"])
    synth: list[tuple[int, float, float]] = []
    for n in names:
        sp = SPEC[n]
        gr = GROUP_RANK[sp.group]
        for role, seq in ((ROLE_SPINE, sp.spine), (ROLE_ANCHOR, sp.fixed_anchors),
                          (ROLE_MOVING, sp.moving_landmarks), (ROLE_SUPPORT, sp.support_landmarks)):
            for i in seq:
                i = int(i)
                r = ROLE_SUPPORT if (role == ROLE_MOVING and i in exclude) else role
                cur = best.get(i)
                if cur is None or (r, gr) < cur:
                    best[i] = (r, gr)
        synth.extend(sp.synthetic)
    synth = sorted(set(synth))

    entries = [(r, g, _pair_key(i), i) for i, (r, g) in best.items()]
    cap = budget - ring - len(synth)
    by_role = {r: [e for e in entries if e[0] == r] for r in ROLE_NAME}
    total = len(entries)
    thinned = False

    for role in (ROLE_SUPPORT, ROLE_MOVING, ROLE_ANCHOR, ROLE_FRAME, ROLE_SPINE):
        if total <= cap:
            break
        g = _groups(by_role[role])
        sz = sum(len(x) for x in g)
        floor = _FLOOR[role]
        for n in range(len(g), floor - 1, -1):
            pick = _pick(g, n)
            new = total - sz + sum(len(x) for x in pick)
            if new <= cap or n <= floor:
                by_role[role] = [e for grp in pick for e in grp]
                thinned = thinned or n < len(g)
                total = new
                break

    keep = sorted(e for r in ROLE_NAME for e in by_role[r])
    return {
        "idx": [e[3] for e in keep],
        "role": [e[0] for e in keep],
        "synth": synth,
        "ring": ring,
        "total": len(keep) + len(synth) + ring,
        "thinned": thinned,
        "sliders": names,
    }


def ring_uv(n: int = RING_N, r: float = RING_R,
            centre: tuple[float, float] | np.ndarray | None = None) -> np.ndarray:
    """
    Vòng neo quanh mặt, không gian chuẩn. Bán kính 2.2 IPD — ngoài tầm mọi slider.

    `centre` mặc định (0, 0.4) = trung điểm hai đồng tử hạ 0.4 IPD — ĐÚNG cho mặt chính diện,
    SAI dần theo yaw: tâm mặt thật (trọng tâm `face_boundary`) trôi ~0.0154 IPD mỗi độ, +29°
    là 0.52 IPD. Vòng chốt theo đồng tử lúc đó một bên ép sát mặt (biên hẹp nhất đo được
    0.231 IPD) còn bên kia bỏ trống 1.47 IPD — neo "hình học đúng ở xa" thành neo lệch hẳn
    một phía. Người gọi CÓ contour thì truyền trọng tâm boundary đã đổi qua `face.to_canonical`;
    không có thì giữ mặc định cũ, không đoán.
    """
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    cu, cv = (0.0, 0.4) if centre is None else (float(centre[0]), float(centre[1]))
    return np.stack([np.cos(a) * r + cu, np.sin(a) * r * 1.15 + cv],
                    axis=1).astype(np.float32)


#: Trần hợp lệ cho phép chiếu viền, theo IPD trong không gian chuẩn. Contour vỡ (bắt nhầm vai,
#: tóc xoã, mép ảnh) cho điểm chiếu văng xa; oval thô lệch mép da thật đo được tối đa 0.48 IPD
#: trên 6 ảnh demo — 0.80 là gấp rưỡi mức tệ nhất từng thấy, đủ chỗ cho ảnh lạ nhưng vẫn chặn
#: được contour bắt sang vật thể khác.
_OUTLINE_SNAP_MAX = 0.80

#: Memo MỘT ảnh cho phép chiếu viền — cùng kiểu memo một-khoá như `reshape._DISP_MEMO`.
#: `build` chạy tối đa 5 lần một khung (mỗi nhóm một lần) trên CÙNG mặt + CÙNG contour; chiếu
#: 36 tia + dựng vành mất ~2 ms, nhân 5 là 10 ms — 1/5 ngân sách khung hình cho đúng một kết
#: quả lặp lại. Khoá là hash của landmark + boundary nên đổi ảnh/khung là tự tính lại.
_PROJ_MEMO: dict = {}


def _outline_projection(face, uv: np.ndarray, boundary_xy) -> dict | None:
    """
    Chiếu 36 đỉnh viền `OVAL_ORDER` lên mép da thật `contour.face_boundary`.

    Trả None khi không có/không tin được contour — mọi người gọi phải LÙI về oval thô, không
    ném: bóp mặt phải chạy được cả khi model contour thiếu (cùng hợp đồng với
    `reshape._estimated_outline_curve`).

    Trả dict:
        uv_geo     (478,2) — bản sao `uv` với 36 hàng viền đã thay bằng toạ độ chiếu
        ring       (M,2)   — vành `keyframe.outline_ring` đổi về không gian chuẩn (~190 đỉnh)
        anchor_of  {oval_id: chỉ số trong ring}
        centre     (2,)    — trọng tâm boundary, không gian chuẩn
        gap_max    float   — khoảng dời lớn nhất, IPD (ghi vào chẩn đoán)

    VÌ SAO CHIẾU: MLS neo viền vào đúng vị trí điểm điều khiển. Đo trên 6 ảnh demo @1024, oval
    mesh thô thụt vào so với mép da thật tới 0.36–0.48 IPD (má/trán), bao lồi tập điểm mặt hụt
    65–86% số tia từ trọng tâm — tức phần lớn silhouette KHÔNG có neo, trường tự do nội suy.
    Cùng nguồn `face_boundary` với lớp hiển thị (`keyframe`), nên engine và overlay không lệch.
    """
    if boundary_xy is None:
        return None
    try:
        b = np.asarray(boundary_xy, np.float32)
        if b.ndim != 2 or b.shape[0] < 24 or b.shape[1] != 2 or not np.isfinite(b).all():
            return None
        import hashlib
        key = (
            hashlib.blake2b(np.ascontiguousarray(face.pts, np.float32).tobytes(),
                            digest_size=16).digest(),
            hashlib.blake2b(np.ascontiguousarray(b).tobytes(), digest_size=16).digest(),
        )
        if _PROJ_MEMO.get("k") == key:
            return _PROJ_MEMO["v"]

        from . import keyframe
        ring_px, anchors = keyframe.outline_ring(face.pts, b)
        out: dict | None = None
        if len(anchors) == len(OVAL_ORDER) and len(ring_px) >= len(OVAL_ORDER):
            ring_uv_pts = np.asarray(face.to_canonical(ring_px), np.float32)
            proj_uv = ring_uv_pts[np.asarray(anchors, np.int64)]
            raw = uv[list(OVAL_ORDER)]
            gap = np.linalg.norm(proj_uv - raw, axis=1)
            if np.isfinite(gap).all() and float(gap.max()) <= _OUTLINE_SNAP_MAX:
                uv_geo = uv.copy()
                uv_geo[list(OVAL_ORDER)] = proj_uv
                out = {
                    "uv_geo": uv_geo,
                    "ring": ring_uv_pts,
                    "anchor_of": {int(pid): int(anchors[k])
                                  for k, pid in enumerate(OVAL_ORDER)},
                    "centre": np.asarray(face.to_canonical(b), np.float32).mean(0),
                    "gap_max": float(gap.max()),
                }
        _PROJ_MEMO["k"], _PROJ_MEMO["v"] = key, out
        return out
    except Exception:
        # Contour hỏng dưới bất kỳ hình thức nào ⇒ hành vi cũ. Không được ném: đây là đường
        # nâng cấp hình học, không phải điều kiện sống của phép bóp.
        return None


def symmetry_pose_factor(yaw: float) -> float:
    """Hệ số giảm của hai thanh đối xứng theo yaw: đủ tới 8°, smoothstep về sàn 15% ở 20°.

    Soi gương một mặt quay ngang thì phần lệch đo được là PHỐI CẢNH, không phải khuôn mặt — nên
    thanh yếu dần theo góc quay; sàn 15% để thanh không chết hẳn trên mặt nghiêng.
    """
    deg = abs(float(np.rad2deg(yaw)))
    if deg <= 8.0:
        return 1.0
    if deg >= 20.0:
        return 0.15
    x = (20.0 - deg) / 12.0
    return float(0.15 + 0.85 * x * x * (3.0 - 2.0 * x))


def eye_symmetry_delta(uv: np.ndarray, eye: tuple[int, ...], blend: float) -> np.ndarray:
    """Δuv cân một vòng mí về trung điểm với ảnh gương của mí bên kia (thanh `eye_symmetry`).

    MỘT trần chung 0.035 IPD cho cả vòng (giữ HÌNH của phần lệch đo được, không kẹp từng điểm);
    `blend` = giá trị thanh / 100 × `symmetry_pose_factor`. Mống mắt đi theo tịnh tiến trung
    bình của vòng mí cùng bên — người gọi lấy `.mean(0)`. Nguồn duy nhất cho cả warp (đường line
    handle của `reshape`) lẫn `build` (lớp soi điểm, bàn đo).
    """
    idx = np.asarray(eye, np.int32)
    delta = (uv[MIRROR[idx]] * np.array([-1., 1.], np.float32) - uv[idx]) * .5
    delta *= min(1., .035 / max(float(np.linalg.norm(delta, axis=1).max()), 1e-6))
    delta *= blend
    return delta


def build(face, params, budget: int = 149, focus: str | None = None,
          exclude: frozenset = frozenset(), sticky: frozenset = frozenset(),
          boundary_xy=None, rim_plateau: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """
    Cặp (nguồn, đích) cho MLS, toạ độ PIXEL. Thay thẳng cho `reshape.control_points`.

    Mọi slider cộng dồn vào CÙNG một Δuv trước khi đổi về pixel — giữ nguyên bất biến "một
    displacement map, một lần lấy mẫu" của `reshape`.

    `boundary_xy` = đa giác mép da thật (`contour.face_boundary`, pixel) nếu người gọi có.
    Khi hợp lệ, VỊ TRÍ của điểm viền (36 đỉnh `OVAL_ORDER` + mẫu dày trên cung + điểm sinh treo
    vào viền) đi qua phép chiếu `keyframe` — xem `_outline_projection`. VECTOR dịch chuyển vẫn
    do `field()` tính trên uv THÔ: `SPEC` hiệu chỉnh depth/radius trên hình học mesh, đổi chỗ
    NEO không được đổi biên độ đã hiệu chỉnh. Contour hỏng ⇒ `proj=None` ⇒ đúng hành vi cũ.
    """
    uv = canonical(face)
    nrm_map = oval_normals(uv)
    proj = _outline_projection(face, uv, boundary_xy)
    # `uv_geo` CHỈ dùng cho VỊ TRÍ (neo MLS); `uv` thô vẫn là hệ quy chiếu của `field()`.
    uv_geo = proj["uv_geo"] if proj is not None else uv
    arc_ring = (proj["ring"], proj["anchor_of"]) if proj is not None else None
    act = {k: float(getattr(params, k, 0.0) or 0.0) for k in SPEC}
    cs = control_set(act, focus=focus, budget=budget, exclude=exclude, sticky=sticky)

    idx = np.array(cs["idx"], np.int32)
    keep = np.zeros(len(uv), bool)
    keep[idx] = True
    # `exclude` HIỆN KHÔNG CÓ NGƯỜI GỌI — grep toàn repo (engine/, app/, tests/, bench/) chỉ ra
    # chính chỗ này và lời truyền tiếp xuống `control_set`. Giữ lại làm cửa cho VẬT CHE — bàn
    # tay, gọng kính — chứ KHÔNG phải cho tóc: cơ chế chặn theo tóc đã gỡ hẳn 03/08/2026 vì nó
    # là thủ phạm làm viền mặt lõm, và nối lại nó qua cửa này là dựng đúng con bệnh cũ.
    if exclude:
        keep[np.array(sorted(exclude), np.int32)] = False   # có trong tập điểm nhưng KHÔNG dịch
    src_uv = uv_geo[idx].copy()
    d_uv = np.zeros_like(src_uv)
    pos = -np.ones(len(uv), np.int32)
    pos[idx] = np.arange(len(idx))

    # ── NGÂN SÁCH TRƯỚC, SINH ĐIỂM SAU ──────────────────────────────────────────────────────
    # Bản trước sinh điểm dày rồi mới lọc bằng khoảng cách tối thiểu, và điểm dày được CỘNG THÊM
    # sau `control_set` nên không bao giờ nằm trong ngân sách — đo được tổng vọt lên 229 điểm
    # trong khi trần là 149. Ở đây tính phần còn lại TRƯỚC, rồi chia cho các cung đang hoạt động
    # theo chiều dài, và chỉ chèn vào KHOẢNG TRỐNG giữa các knot.
    contour_names = [n for n in cs["sliders"]
                     if act.get(n, 0.0) != 0.0 and SPEC[n].mode == "contour"
                     and len(SPEC[n].spine) >= 2]
    mandatory = len(idx) + len(cs["synth"]) + cs["ring"]
    remaining = max(budget - mandatory, 0)

    # NHU CẦU THEO HÌNH HỌC, ngân sách chỉ là TRẦN. Xem `_gap_demand`. Đo trên `uv_geo`: khi
    # viền đã chiếu ra mép da thật thì cung dài ra thật, nhu cầu mẫu phải đo trên đường sẽ đi.
    demand = {n: _gap_demand(SPEC[n], uv_geo) for n in contour_names}
    want_total = int(sum(int(d.sum()) for d in demand.values()))

    if want_total > remaining and want_total > 0:
        # Cắt theo tỉ lệ, chia phần dư bằng LARGEST REMAINDER — tất định, không phụ thuộc thứ tự
        # duyệt. Chia đều rồi làm tròn xuống sẽ mất vài mẫu và mất ở đâu thì tuỳ thứ tự dict.
        k = remaining / float(want_total)
        exact, floors = {}, {}
        for n, d in demand.items():
            e = d.astype(np.float64) * k
            exact[n] = e
            floors[n] = np.floor(e).astype(np.int32)
        used = int(sum(int(v.sum()) for v in floors.values()))
        rem = remaining - used
        if rem > 0:
            frac = []
            for n, e in exact.items():
                for i, v in enumerate(e - floors[n]):
                    frac.append((float(v), n, i))
            frac.sort(key=lambda x: (-x[0], x[1], x[2]))
            for _, n, i in frac[:rem]:
                floors[n][i] += 1
        demand = floors

    fmaps: dict = {}
    dense_src: list = []
    for name in cs["sliders"]:
        sp = SPEC[name]
        v = act.get(name, 0.0)
        if v == 0.0 or sp.mode == "global":
            continue
        mi, md = field(face, name, v, uv=uv, nrm_map=nrm_map, rim_plateau=rim_plateau)
        # NGUỒN SỰ THẬT DUY NHẤT cho slider này. Điểm dày sẽ nội suy từ chính map này chứ không
        # dựng lại một field song song — xem `_dense_contrib`.
        fmaps[name] = {int(k): md[j] for j, k in enumerate(mi)}
        sel = keep[mi]
        if sel.any():
            d_uv[pos[mi[sel]]] += md[sel]

        if name not in demand:
            continue
        dp = _dense_positions(sp, uv_geo, demand.get(name, np.zeros(0, np.int32)),
                              arc_ring=arc_ring)
        if len(dp):
            dense_src.append(dp)

    # ── slider toàn cục: chạy trên chính tập điểm đã chọn ───────────────────────────────────
    if act.get("face_size"):
        k = np.clip(act["face_size"], -100, 100) / 100.0 * SPEC["face_size"].max_disp
        # Tâm co phải thuộc về KHUÔN MẶT, không thuộc về tập control còn sống sau thinning.
        # Dùng `src_uv.mean()` làm tâm khiến cùng một face_size đổi hình khi bật thêm slider
        # (vì tập control đổi), và làm cằm lệch khi tập đang thiên về nửa dưới.
        # `uv_geo`: có contour thì tâm co là tâm của viền THẬT, khớp với chỗ neo đã chiếu.
        centre = uv_geo[list(OVAL_ORDER)].mean(0)
        d_uv += (src_uv - centre) * k
    if act.get("feature_spacing"):
        sp = SPEC["feature_spacing"]
        m = np.isin(idx, np.array(sp.moving_landmarks, np.int32))
        if m.any():
            k = np.clip(act["feature_spacing"], -100, 100) / 100.0 * sp.max_disp
            d_uv[m] += (src_uv[m] - src_uv[m].mean(0)) * k
    if act.get("symmetrize"):
        # GHÉP CẶP BẰNG BẢNG `MIRROR`, không bằng láng giềng gần nhất. `reshape` hiện dùng
        # cKDTree trên bản soi gương: điểm mũi có thể ghép nhầm với điểm má vì hình học gần
        # nhau, và ghép nhầm thì "cân đối hoá" thành kéo lệch. `MIRROR` là tương ứng GIẢI PHẪU.
        k = np.clip(act["symmetrize"], 0, 100) / 100.0 * SPEC["symmetrize"].max_disp
        part = MIRROR[idx]
        # `uv_geo` cả hai vế: khi viền đã chiếu, "đối xứng" nghĩa là kéo về ảnh gương của mép
        # da THẬT bên kia — trộn toạ độ chiếu (src) với gương của oval thô (tgt) là kéo viền
        # quay ngược vào trong đúng bằng khoảng vừa chiếu ra.
        tgt = uv_geo[part] * np.array([-1.0, 1.0], np.float32)
        d_uv += (tgt - src_uv) * k
    if act.get("eye_symmetry"):
        blend = (float(np.clip(act["eye_symmetry"], 0, 100)) / 100.0
                 * symmetry_pose_factor(float(getattr(face, "yaw", 0.0) or 0.0)))
        for eye, iris in ((EYE_RING_L, IRIS_RING_L), (EYE_RING_R, IRIS_RING_R)):
            d = eye_symmetry_delta(uv, tuple(eye), blend)
            for landmark, dd in zip(list(eye) + list(iris),
                                    list(d) + [d.mean(0)] * len(iris)):
                if pos[landmark] >= 0 and keep[landmark]:
                    d_uv[pos[landmark]] += dd

    # ── điểm sinh thêm (vùng dưới cằm — không có landmark nào ở đó) ─────────────────────────
    syn_src, syn_dst = [], []
    for a, du, dv in cs["synth"]:
        # `uv_geo`: điểm sinh treo vào landmark viền (dưới cằm) phải treo vào vị trí ĐÃ chiếu,
        # không thì nó lơ lửng cách mép da thật đúng bằng khoảng oval thô bị thụt.
        p = uv_geo[a] + np.array([du, dv], np.float32)
        syn_src.append(p)
        q = p.copy()
        for name in cs["sliders"]:
            sp = SPEC[name]
            if (a, du, dv) not in sp.synthetic:
                continue
            v = float(np.clip(act.get(name, 0.0), -100, 100)) / 100.0
            amp = v * (sp.max_disp if v >= 0 else -sp.min_disp)
            d = np.array(sp.direction[1:3], np.float32) if sp.direction[0] == "fixed" else np.zeros(2, np.float32)
            n = float(np.linalg.norm(d))
            if n > 1e-6:
                q = q + d / n * amp
        syn_dst.append(q)

    # Tâm vòng neo = trọng tâm mặt THẬT khi có contour — mặt nghiêng thì tâm hai-đồng-tử lệch
    # khỏi tâm silhouette tới 0.5 IPD, vòng neo ép một bên hở một bên. Xem `ring_uv`.
    ring = ring_uv(cs["ring"], centre=(proj["centre"] if proj is not None else None))
    # GỘP ĐIỂM DÀY THÊM CỦA NHIỀU SLIDER. Hai slider có thể rải điểm trùng vị trí (ví dụ `jaw_l`
    # và `v_shape_l` chia nhau một khúc hàm); trùng điểm với hai đích khác nhau là ràng buộc mâu
    # thuẫn, và MLS xử lý mâu thuẫn bằng cách vọt lố. Gộp bằng cách CỘNG dịch chuyển tại điểm
    # trùng — cùng quy ước với `d_uv` ở trên, nơi nhiều slider cùng tác động lên một landmark.
    if dense_src:
        ds = np.vstack(dense_src)
        # Gộp mẫu trùng vị trí thành một điểm nguồn duy nhất.
        q = np.round(ds / 1e-4).astype(np.int64)
        _, first = np.unique(q, axis=0, return_index=True)
        ds = ds[first]

        # ĐÁNH GIÁ TỔNG: mỗi mẫu được hỏi MỌI slider contour đang bật, không chỉ slider đã sinh
        # ra nó — điều kiện để hai mẫu gần nhau không bao giờ mang hai phần đóng góp khác nhau.
        # Mỗi slider nội suy từ CHÍNH field map của nó, không tái dựng biên độ.
        dd = np.zeros_like(ds)
        for name in contour_names:
            # `uv_geo` để đường nội suy của dense đi qua ĐÚNG các knot đã chiếu — mẫu dày nằm
            # trên cung thật mà chiếu lên đường cũ thì vị trí cung lệch, biên độ lệch theo.
            dd += _dense_contrib(SPEC[name], uv_geo, fmaps.get(name, {}), nrm_map, ds)

        dense = [ds]
        dense_t = [ds + dd]
    else:
        dense = []
        dense_t = []

    src_all = np.vstack([src_uv] + ([np.array(syn_src, np.float32)] if syn_src else []) + dense + [ring])
    dst_all = np.vstack([src_uv + d_uv] + ([np.array(syn_dst, np.float32)] if syn_dst else []) + dense_t + [ring])
    return (np.asarray(face.from_canonical(src_all), np.float32),
            np.asarray(face.from_canonical(dst_all), np.float32))


# =================================================================================================
# PRESET XẤU NHẤT — thước của trần điểm điều khiển (bất biến ở `tests/test_anatomy_bat_bien.py`)
# =================================================================================================

#: Preset PHỨC TẠP NHẤT dùng để kiểm trần 149 điểm: mọi nhóm cùng bật, cả hai bên.
#: Không phải preset đẹp — nó là trường hợp XẤU NHẤT về số điểm, và trần phải đúng ở đó.
WORST_PRESET: dict[str, float] = {
    "face_width_l": -60, "face_width_r": -60, "jaw_l": -50, "jaw_r": -50,
    "v_shape_l": -40, "v_shape_r": -40, "cheekbone_l": -30, "cheekbone_r": -30,
    "temple_l": -25, "temple_r": -25, "chin_taper": -35, "chin_length": 20,
    "double_chin": 40, "forehead_height": -20, "midface_length": -15,
    "lower_face_length": -15, "brow_height_l": 25, "brow_height_r": 25,
    "brow_tilt_l": 15, "brow_tilt_r": 15, "eye_size_l": 30, "eye_size_r": 30,
    "eye_height_l": 20, "eye_height_r": 20, "eye_tilt_l": 12, "eye_tilt_r": 12,
    "nose_width": -35, "nose_bridge_width": -25,
    "nose_length": -15, "nose_tip_size": -20, "nose_tip_lift": 15,
    "mouth_size": 15, "mouth_width": -20, "upper_lip": 20, "lower_lip": 15,
    "mouth_corner_lift": 25, "mouth_position": -10, "symmetrize": 30,
    # ── 19 thanh của đợt «bằng Evoto về số thanh». KHÔNG có `eyeball_size_*`: từ 19/09 nhóm
    #    của nó dựng bằng công thức ở `reshape._eyeball_field`, KHÔNG sinh điểm điều khiển MLS
    #    nào — đưa vào đây chỉ làm trần 149 khó đọc. Đo với bản vá đầy đủ: 149 điểm, `thinned=True`; bản gốc trước đợt
    #    này đã là 147 điểm, `thinned=True` ⇒ CHẠM trần, không phải hồi quy. Quên khối này thì
    #    bài tự kiểm trần 149 âm thầm không còn kiểm thanh nào trong đợt này.
    "eye_distance_l": -10, "eye_distance_r": -10,
    "eye_position_l": 10, "eye_position_r": -10,
    "eye_corner_in_l": 20, "eye_corner_in_r": 20,
    "eye_corner_out_l": 20, "eye_corner_out_r": 20,
    "brow_thick_lo_l": 30, "brow_thick_lo_r": 30,
    "brow_thick_up_l": 30, "brow_thick_up_r": 30,
    "brow_distance_l": -20, "brow_distance_r": -20,
    "brow_arch_l": 25, "brow_arch_r": 25,
    "mouth_shift": 15, "mouth_tilt": -15, "cupid_bow": 25,
}
