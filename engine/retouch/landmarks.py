"""
Phát hiện khuôn mặt và dựng khung điều khiển hình học.

=================================================================================================
HAI VIỆC MEDIAPIPE KHÔNG LÀM CHO MÌNH, VÀ PHẢI TỰ LÀM Ở ĐÂY
=================================================================================================

1. LÀM DÀY ĐƯỜNG VIỀN MẶT.
   Face mesh cho 478 điểm, nhưng đường viền mặt (FACE_LANDMARKS_FACE_OVAL) chỉ có ĐÚNG 36.
   Trên khuôn mặt cao 1200px thì hai điểm liền kề cách nhau ~100px. Kéo hàm bằng 36 điểm đó
   sẽ ra viền GỢN SÓNG — đây là lỗi phổ biến nhất khi tự làm liquify, và nó không sửa được ở
   bước sau. Phải nội suy spline tuần hoàn lên ~140 điểm TRƯỚC khi làm bất cứ gì.

   MediaPipe còn trả oval dưới dạng TẬP CẠNH không có thứ tự, nên phải duyệt thành vòng kín
   trước. `sorted(indices)` KHÔNG ra thứ tự hình học — nó ra thứ tự số, và spline chạy qua đó
   sẽ vẽ ra một mớ zigzag.

2. KHÔNG GIAN MẶT CHUẨN.
   Mọi tham số của engine định nghĩa theo IPD (khoảng cách hai đồng tử). Muốn vậy phải đo được
   IPD, và muốn slider trái/phải hoạt động đúng trên ảnh nghiêng thì phải biết trục của khuôn
   mặt. `Face.canonical` cho phép đổi qua lại giữa toạ độ ảnh và không gian đã xoay-chuẩn-hoá.
"""

from __future__ import annotations

import threading
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

MODEL = Path(__file__).resolve().parent.parent / "models" / "face_landmarker.task"

#: Ngưỡng tin cậy của bộ dò — HẰNG CÓ TÊN (không phải số viết thẳng trong `FaceLandmarkerOptions`) để
#: định danh bộ dò quỹ đạo (`mat_khung.dinh_danh_quy_dao`, R06) đọc ĐÚNG số bộ dò dùng: đổi ngưỡng là
#: đổi mặt nào được thấy ⇒ bản dọc bám mặt đã cắt phải thành «cũ».
NGUONG_DO_MAT = 0.4
NGUONG_CO_MAT = 0.4

# Tâm mống mắt — chỉ có khi bật refine_landmarks. Đây là hai điểm đáng tin nhất trên toàn
# khuôn mặt: chúng là tâm của một đĩa tròn, không phải một mốc giải phẫu mờ ranh giới.
IRIS_R_CENTER, IRIS_L_CENTER = 468, 473
IRIS_R_RING = (469, 470, 471, 472)
IRIS_L_RING = (474, 475, 476, 477)


# --------------------------------------------------------------------------------------
# Bộ phát hiện — nạp một lần MỖI KHOÁ, dùng lại
# --------------------------------------------------------------------------------------

_lock = threading.Lock()
#: Bộ dò theo KHOÁ (số mặt tối đa, có xuất blendshapes không) — HM-AI-24.
#:
#: Trước đây là MỘT singleton: `num_faces` là tham số LÚC DỰNG, nên lời gọi đầu tiên của tiến trình
#: quyết trần cho mọi lời gọi sau. Auto crop xin 6 (`autocrop.SO_MAT_TOI_DA`), pipeline xin 4 (mặc
#: định) — đo 24/09 trên ảnh ghép 6 mặt, hai tiến trình mới: auto crop chạy trước ⇒ pipeline nhận 6
#: mặt; pipeline chạy trước ⇒ auto crop chỉ thấy 4. Cùng ảnh, cùng params, hai bản xuất khác băm tuỳ
#: engine đã làm gì từ lúc khởi động. Gate: `tests/test_landmarks_khoa_so_mat.py` (`check:bodomat`).
#:
#: Dict chỉ có vài khoá, đều từ HẰNG trong mã (4 · 6), nên không cần trần. Bộ thứ hai dựng ~16 ms
#: (lần đầu ~0,7 s là nạp mediapipe); trên ảnh ≤ 4 mặt, bộ 4 và bộ 6 cho landmark trùng BIT.
_detectors: dict[tuple[int, bool], object] = {}


def _get_detector(max_faces: int = 4, blendshapes: bool = False):
    """
    MediaPipe FaceLandmarker nạp model 3.7 MB và dựng đồ thị TFLite — tốn ~1s. Chỉ làm một
    lần cho mỗi khoá `(max_faces, blendshapes)`. Có khoá vì pipeline có thể chạy nhiều ảnh song
    song — một khoá luồng chung cho mọi khoá bộ dò (dựng hiếm, không đáng chia nhỏ).
    """
    khoa = (int(max_faces), bool(blendshapes))
    det = _detectors.get(khoa)
    if det is None:
        with _lock:
            det = _detectors.get(khoa)
            if det is None:
                from mediapipe.tasks import python as mpp
                from mediapipe.tasks.python import vision
                if not MODEL.exists():
                    raise FileNotFoundError(
                        f"Thiếu model face landmarker: {MODEL}\n"
                        "Chạy lệnh này (dùng được trên cả macOS và Windows):\n"
                        "    python engine/bootstrap.py --model-only")
                det = _detectors[khoa] = vision.FaceLandmarker.create_from_options(
                    vision.FaceLandmarkerOptions(
                        # NẠP BẰNG BYTES, không phải đường dẫn (V2): trên Windows, đường dẫn
                        # có dấu tiếng Việt («C:\Users\Đại Ca\…») làm tầng C của MediaPipe mở
                        # file thất bại → app cài xong không nhận diện được khuôn mặt nào.
                        # Đọc bytes ở tầng Python thì Unicode là việc của Python — nơi nó chạy
                        # đúng trên mọi hệ.
                        base_options=mpp.BaseOptions(model_asset_buffer=MODEL.read_bytes()),
                        running_mode=vision.RunningMode.IMAGE,
                        num_faces=khoa[0],
                        min_face_detection_confidence=NGUONG_DO_MAT,
                        min_face_presence_confidence=NGUONG_CO_MAT,
                        # Ma trận 4×4 đưa khuôn mặt chuẩn về đúng tư thế trong ảnh. Model VẪN
                        # tính nó dù có xin hay không; không bật thì nó bị vứt đi.
                        #
                        # Đây là nguồn DUY NHẤT cho yaw và pitch. Bốn ảnh mẫu trong repo đều
                        # quay ngang 10–21° và ngẩng/cúi 6–14°, mà trước đây `Face` chỉ mang
                        # đúng một con số tư thế là roll — nên mọi thứ suy ra từ nó đều coi
                        # như khuôn mặt đang nhìn thẳng.
                        output_facial_transformation_matrixes=True,
                        # Hệ số biểu cảm (mắt nhắm, cười…) — chỉ bộ dò nào XIN mới dựng thêm đầu
                        # blendshapes; mặc định tắt đúng như mặc định của MediaPipe.
                        output_face_blendshapes=khoa[1]))
    return det


def _ring_from_connections(conns) -> list[int]:
    """
    Duyệt tập cạnh không thứ tự thành một vòng kín theo đúng thứ tự hình học.

    MediaPipe trả `FACE_LANDMARKS_FACE_OVAL` là 36 cạnh rời. Sắp theo chỉ số thì ra thứ tự SỐ
    chứ không phải thứ tự đi vòng quanh mặt, và spline chạy qua đó sẽ vẽ zigzag. Phải đi theo
    liên kết: mỗi đỉnh có đúng hai hàng xóm trong một chu trình.
    """
    nxt: dict[int, list[int]] = {}
    for c in conns:
        nxt.setdefault(c.start, []).append(c.end)
        nxt.setdefault(c.end, []).append(c.start)

    start = min(nxt)
    ring = [start]
    prev, cur = None, start
    while True:
        nbrs = [n for n in nxt[cur] if n != prev]
        if not nbrs:
            break
        nxt_i = nbrs[0]
        if nxt_i == start:
            break
        ring.append(nxt_i)
        prev, cur = cur, nxt_i
        if len(ring) > len(nxt) + 2:      # chống lặp vô hạn nếu topology không phải chu trình
            break
    return ring


def _components(conns) -> list[tuple[list[int], dict[int, set[int]]]]:
    """Tách tập cạnh thành các thành phần liên thông, kèm bảng kề."""
    adj: dict[int, set[int]] = {}
    for c in conns:
        adj.setdefault(c.start, set()).add(c.end)
        adj.setdefault(c.end, set()).add(c.start)
    seen: set[int] = set()
    out = []
    for v in adj:
        if v in seen:
            continue
        stack, comp = [v], []
        while stack:
            x = stack.pop()
            if x in seen:
                continue
            seen.add(x)
            comp.append(x)
            stack.extend(adj[x] - seen)
        out.append((comp, adj))
    return out


def _walk(comp: list[int], adj: dict[int, set[int]]) -> list[int]:
    """Duyệt một thành phần thành dãy đỉnh theo thứ tự hình học. Chu trình hoặc đường mở."""
    ends = [v for v in comp if len(adj[v]) == 1]
    start = ends[0] if ends else min(comp)
    order, prev, cur = [start], None, start
    while True:
        nxt = [n for n in adj[cur] if n != prev and (n not in order or (not ends and n == start))]
        nxt = [n for n in nxt if n not in order]
        if not nxt:
            break
        prev, cur = cur, nxt[0]
        order.append(cur)
        if len(order) > len(comp):
            break
    return order


def _signed_area(pts: np.ndarray) -> float:
    x, y = pts[:, 0], pts[:, 1]
    return float(abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))) / 2.0)


def _outline(conns, pts: np.ndarray) -> np.ndarray:
    """
    Đường bao THẬT của một nhóm landmark — theo đúng topology, KHÔNG dùng bao lồi.

    Bản trước dùng `cv2.convexHull` để né chuyện `_ring_from_connections` làm mất đỉnh. Nó chữa
    được lỗi mất điểm nhưng đẻ ra lỗi khác, và là lỗi NHÌN THẤY ĐƯỢC: bao lồi xoá sạch phần lõm.
    Chân mày là một hình CONG — bao lồi bắc thẳng qua vòm, nên vùng loại trừ vừa trùm lên vạt da
    phía trên mày vừa hụt phần đuôi mày. Môi có khuyết hình cung Cupid, bao lồi san phẳng nó.
    Người dùng khoanh đỏ đúng hai chỗ đó.

    Topology thật, đo trên mediapipe 1.0.0:
        LIPS      2 CHU TRÌNH 20 đỉnh   viền ngoài + viền trong  → lấy vòng có DIỆN TÍCH LỚN HƠN
        EYEBROW   2 ĐƯỜNG MỞ 5 đỉnh    mép trên + mép dưới mày  → nối thành đa giác kín
        EYE       1 CHU TRÌNH 16 đỉnh  → duyệt thẳng
        NOSE      1 đồ thị CÓ NHÁNH    → không có đường bao đơn; bao lồi là lựa chọn hợp lý duy nhất

    Nối hai đường mở: thử cả hai chiều ghép và lấy chiều cho diện tích LỚN HƠN. Ghép sai chiều
    tạo hình nơ thắt tự cắt, và hình đó luôn có diện tích nhỏ hơn — nên phép so sánh này chọn
    đúng mà không cần biết đường nào là mép trên.
    """
    comps = _components(conns)
    walks = [_walk(c, adj) for c, adj in comps]
    cyclic = [len(adj[v]) == 2 for c, adj in comps for v in c[:1]]

    if len(comps) == 1:
        c, adj = comps[0]
        if max(len(adj[v]) for v in c) > 2:          # có nhánh — mũi
            return _hull(pts[sorted(c)])
        return pts[walks[0]].astype(np.float32)

    if len(comps) == 2 and all(cyclic):              # môi: hai vòng lồng nhau
        a, b = pts[walks[0]], pts[walks[1]]
        return (a if _signed_area(a) >= _signed_area(b) else b).astype(np.float32)

    if len(comps) == 2:                              # chân mày: hai đường mở
        a, b = pts[walks[0]], pts[walks[1]]
        cand = [np.vstack([a, b[::-1]]), np.vstack([a, b])]
        return max(cand, key=_signed_area).astype(np.float32)

    return _hull(pts[sorted(v for c, _ in comps for v in c)])


def _hull(pts: np.ndarray) -> np.ndarray:
    """Bao lồi — chỉ dùng cho nhóm CÓ NHÁNH, nơi không tồn tại một đường bao đơn."""
    hull = cv2.convexHull(np.asarray(pts, dtype=np.float32).reshape(-1, 1, 2))
    return hull.reshape(-1, 2).astype(np.float32)


def _resample_closed(pts: np.ndarray, n: int) -> np.ndarray:
    """
    Nội suy một đa giác KÍN thành `n` điểm cách đều nhau theo chiều dài cung.

    Dùng nội suy tuyến tính theo chiều dài cung chứ không phải spline bậc cao: đường viền mặt
    thật có chỗ cong gắt ở góc hàm, và spline bậc ba sẽ vọt ra ngoài (overshoot) đúng ở đó,
    đẩy viền phình ra khỏi mặt. Ở mật độ 140 điểm thì tuyến tính đã mượt hơn mắt phân biệt được.
    """
    closed = np.vstack([pts, pts[:1]])
    seg = np.linalg.norm(np.diff(closed, axis=0), axis=1)
    cum = np.concatenate([[0.0], np.cumsum(seg)])
    total = cum[-1]
    if total <= 0:
        return pts
    want = np.linspace(0.0, total, n, endpoint=False)
    x = np.interp(want, cum, closed[:, 0])
    y = np.interp(want, cum, closed[:, 1])
    return np.stack([x, y], axis=1).astype(np.float32)


# --------------------------------------------------------------------------------------
# Khuôn mặt
# --------------------------------------------------------------------------------------


@dataclass
class Face:
    """Một khuôn mặt, toạ độ tính bằng PIXEL của ảnh đang xử lý."""

    pts: np.ndarray            # (478, 2) float32 — toạ độ pixel, dùng cho mọi phép 2D
    pts3: np.ndarray           # (478, 3) float32 — kèm z, đơn vị xấp xỉ cùng thang với x
    oval: np.ndarray           # (N, 2) viền mặt đã làm dày, thứ tự vòng quanh
    ipd: float                 # khoảng cách hai đồng tử, px — ĐƠN VỊ CỦA MỌI THAM SỐ
    eye_l: np.ndarray          # (2,) tâm mống mắt trái (theo hướng nhìn của ảnh)
    eye_r: np.ndarray
    iris_r_px: float           # bán kính mống mắt, px — dùng cho mask bảo vệ
    roll: float                # góc nghiêng đầu, radian; 0 = hai mắt ngang. ĐO TỪ hai mống mắt.
    yaw: float                 # quay ngang, radian; dương = mặt quay sang trái ảnh
    pitch: float               # ngẩng/cúi, radian; dương = ngẩng lên
    pose: np.ndarray | None    # (4, 4) ma trận tư thế của MediaPipe, None nếu model không trả
    regions: dict[str, np.ndarray]   # đa giác từng vùng: 'lips' | 'eye_l' | 'eye_r' | ...

    def scaled(self, k: float) -> "Face":
        """
        Cùng một khuôn mặt, đọc ở khổ ảnh khác. `k` = khổ đích / khổ đã dò.

        VÌ SAO CẦN — ĐÂY LÀ NÚT THẮT CỦA VIỆC PREVIEW KHỚP EXPORT, đo được:

            dò lại mặt ở mỗi khổ      p95 lệch landmark  1.09 – 2.17 px  (ở khổ đầy)
            dò MỘT LẦN rồi thu phóng  p95 lệch landmark  0.22 – 0.30 px  — tốt hơn 5-7 lần

        Model dò mặt cho ra kết quả KHÁC NHAU ở mỗi khổ ảnh: đo được RMS 6.5 – 11.1 px giữa
        1600px và 44.8 MP, tức lớn gấp 13-22 lần ngưỡng 0.5 px mà chất lượng đang nhắm tới, và
        gấp 20-80 lần sai số do chính kiến trúc warp gây ra. Lệch đó KHÔNG đơn điệu theo độ phân
        giải — ở ảnh 03062026, khổ 1600px còn lệch nhiều HƠN khổ 900px (11.13 so với 8.75 px).
        Nên không có khổ nào "chính xác hơn" để mà chọn; chỉ có NHẤT QUÁN hay không.

        Thu phóng KHÔNG TỐN GÌ và không mất mát: `Face` chỉ chứa toạ độ pixel cùng hai đại lượng
        độ dài (`ipd`, `iris_r_px`), nên đổi khổ là một phép nhân. Góc (roll/yaw/pitch) bất biến
        theo tỉ lệ. Đây đúng là cách `geometry.Anchor` đã làm từ trước với `_ANCHOR_PX` = 1024 —
        file này chỉ áp cùng một nguyên tắc cho `Face`.

        `pose` là ma trận 4x4 của MediaPipe: chỉ phần TỊNH TIẾN co theo tỉ lệ, phần quay thì
        không. Nhân cả ma trận sẽ làm hỏng phần quay và mọi thứ đọc `yaw` từ nó.
        """
        k = float(k)
        if abs(k - 1.0) < 1e-9:
            return self

        pose = None
        if self.pose is not None:
            pose = np.array(self.pose, np.float64, copy=True)
            pose[:3, 3] *= k                      # chỉ tịnh tiến; 3x3 phần quay giữ nguyên

        return Face(
            pts=(self.pts * k).astype(np.float32),
            # z cùng thang với x/y (xem chú thích trường `pts3`), nên co cùng hệ số.
            pts3=(self.pts3 * k).astype(np.float32),
            oval=(self.oval * k).astype(np.float32),
            ipd=float(self.ipd) * k,
            eye_l=(self.eye_l * k).astype(np.float32),
            eye_r=(self.eye_r * k).astype(np.float32),
            iris_r_px=float(self.iris_r_px) * k,
            roll=self.roll, yaw=self.yaw, pitch=self.pitch,   # góc KHÔNG đổi theo tỉ lệ
            pose=pose,
            regions={n: (v * k).astype(np.float32) for n, v in self.regions.items()},
        )

    @property
    def center(self) -> np.ndarray:
        return (self.eye_l + self.eye_r) / 2.0

    def bbox(self, pad: float = 0.0) -> tuple[int, int, int, int]:
        """Hộp bao viền mặt, nới thêm `pad` × IPD. Trả (x0, y0, x1, y1) đã làm tròn."""
        p = self.oval
        m = pad * self.ipd
        return (int(p[:, 0].min() - m), int(p[:, 1].min() - m),
                int(p[:, 0].max() + m), int(p[:, 1].max() + m))

    def to_canonical(self, xy: np.ndarray) -> np.ndarray:
        """
        Toạ độ ảnh → không gian mặt chuẩn: gốc ở trung điểm hai mắt, trục hoành theo đường
        nối hai mắt, đơn vị = IPD. Mọi định nghĩa slider bóp mặt sống trong không gian này,
        nhờ vậy cùng một preset chạy đúng trên ảnh nghiêng và ảnh thẳng.
        """
        d = xy - self.center
        c, s = np.cos(-self.roll), np.sin(-self.roll)
        return np.stack([(d[:, 0] * c - d[:, 1] * s) / self.ipd,
                         (d[:, 0] * s + d[:, 1] * c) / self.ipd], axis=1)

    def from_canonical(self, uv: np.ndarray) -> np.ndarray:
        """Nghịch đảo của `to_canonical`."""
        p = uv * self.ipd
        c, s = np.cos(self.roll), np.sin(self.roll)
        return np.stack([p[:, 0] * c - p[:, 1] * s,
                         p[:, 0] * s + p[:, 1] * c], axis=1) + self.center


def _euler_from_pose(m: np.ndarray) -> tuple[float, float, float]:
    """
    Tách yaw / pitch / roll (radian) từ ma trận tư thế 4×4 của MediaPipe.

    Thứ tự phân rã là Y-X-Z. Có một trường hợp suy biến khi mặt gần như nhìn thẳng lên hoặc
    thẳng xuống (khoá gimbal): lúc đó `sy` tiến về 0 và roll không xác định được. Ảnh chân dung
    studio không bao giờ rơi vào đó, nhưng nhánh dự phòng vẫn phải có — không thì một tấm ảnh
    lạ sẽ cho ra NaN, và NaN đi thẳng vào JSON là mất TOÀN BỘ response (xem ghi chú allow_nan
    trong server/service.py).
    """
    r = np.asarray(m, dtype=np.float64)[:3, :3]
    sy = float(np.sqrt(r[0, 0] ** 2 + r[1, 0] ** 2))
    if sy < 1e-6:
        return float(np.arctan2(-r[2, 0], sy)), float(np.arctan2(-r[1, 2], r[1, 1])), 0.0
    yaw = float(np.arctan2(-r[2, 0], sy))
    pitch = float(np.arctan2(r[2, 1], r[2, 2]))
    roll = float(np.arctan2(r[1, 0], r[0, 0]))
    return yaw, pitch, roll


#: Trần dò RỘNG của luật «sắp trước, cắt sau» (công thức ≥ 7, TAY-A20): MediaPipe chọn mặt lọt trần theo điểm tin
#: của bộ dò, không theo độ lớn — nên dò tới trần này rồi mới giữ `max_faces` mặt IPD lớn nhất. Đo 26/09 @1600: ảnh
#: ghép 6 mặt 19,6 ms (trần 4) → 24,6 ms (trần 16); ảnh một mặt 10,1 ms cả hai — mỗi mặt thêm ~1 ms.
# ponytail: ảnh > 16 mặt vẫn có thể lọt mất mặt lớn; nâng trần (hoặc dò theo ô) khi gặp ảnh tập thể đông hơn.
SO_MAT_DO_RONG = 16


def detect(bgr: np.ndarray, oval_points: int = 140, max_faces: int = 4, *,
           sap_truoc_cat: bool = False) -> list[Face]:
    """
    Tìm mọi khuôn mặt trong ảnh. `bgr` là uint8 hoặc float 0..1.

    Trả về danh sách đã sắp theo IPD giảm dần — mặt lớn nhất trước, vì đó gần như luôn là
    chủ thể chính và các bước sau muốn xử lý nó trước.

    `max_faces` là trần của CHÍNH lời gọi này, không phụ thuộc ai gọi trước (mỗi trần một bộ dò
    riêng — xem `_detectors`). MediaPipe chọn mặt nào lọt trần TRƯỚC khi hàm này sắp theo IPD, nên
    ảnh đông hơn trần không chắc giữ đúng các mặt lớn nhất (đo 24/09, ảnh ghép 6 mặt: trần 4 bỏ
    đúng mặt IPD LỚN NHẤT 131,9 px, giữ 128,0 · 127,5 · 126,7 · 124,2).

    `sap_truoc_cat=True` (công thức ≥ 7 — `pipeline.faces_at`/`apply`): dò tới `SO_MAT_DO_RONG`, SẮP theo IPD rồi mới cắt
    `max_faces` — ảnh đông giữ đúng các mặt lớn nhất. Ảnh ≤ `max_faces` mặt ra đúng danh sách của luật cũ (bộ dò
    trần lớn cho landmark trùng bit trên mặt chung — `test_landmarks_khoa_so_mat` ca 4). False = luật cũ từng bit.
    """
    import mediapipe as mp
    from mediapipe.tasks.python import vision

    if bgr.dtype != np.uint8:
        bgr = np.clip(bgr * 255.0, 0, 255).astype(np.uint8)
    h, w = bgr.shape[:2]

    res = _get_detector(max(max_faces, SO_MAT_DO_RONG) if sap_truoc_cat else max_faces).detect(
        mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)))
    if not res.face_landmarks:
        return []

    C = vision.FaceLandmarksConnections
    oval_ring = _ring_from_connections(C.FACE_LANDMARKS_FACE_OVAL)
    region_conns = {
        "lips": C.FACE_LANDMARKS_LIPS,
        "eye_l": C.FACE_LANDMARKS_LEFT_EYE,
        "eye_r": C.FACE_LANDMARKS_RIGHT_EYE,
        "brow_l": C.FACE_LANDMARKS_LEFT_EYEBROW,
        "brow_r": C.FACE_LANDMARKS_RIGHT_EYEBROW,
        "nose": C.FACE_LANDMARKS_NOSE,
    }

    mats = list(getattr(res, "facial_transformation_matrixes", None) or [])

    faces: list[Face] = []
    for i, lm in enumerate(res.face_landmarks):
        # z của MediaPipe cùng thang với x (chuẩn hoá theo BỀ RỘNG ảnh), nên nhân với `w` —
        # nhân với `h` là bóp méo trục sâu theo tỉ lệ khung hình.
        pts3 = np.array([[p.x * w, p.y * h, p.z * w] for p in lm], dtype=np.float32)
        pts = pts3[:, :2]

        eye_r = pts[IRIS_R_CENTER]
        eye_l = pts[IRIS_L_CENTER]
        ipd = float(np.linalg.norm(eye_l - eye_r))
        if ipd < 8:                        # mặt quá nhỏ để retouch có nghĩa
            continue

        iris_px = float(np.mean([np.linalg.norm(pts[i] - eye_r) for i in IRIS_R_RING] +
                                [np.linalg.norm(pts[i] - eye_l) for i in IRIS_L_RING]))
        d = eye_l - eye_r
        # roll VẪN đo từ hai mống mắt, không lấy từ ma trận. Hai mống mắt là hai điểm đáng tin
        # nhất trên khuôn mặt (tâm của một đĩa tròn), và `to_canonical` — thứ mà toàn bộ engine
        # dựng lên trên — đã hiệu chỉnh theo con số này. Đổi nguồn là dịch mọi vùng cùng lúc.
        roll = float(np.arctan2(d[1], d[0]))

        pose = np.asarray(mats[i], dtype=np.float32) if i < len(mats) else None
        yaw = pitch = 0.0
        if pose is not None:
            yaw, pitch, _ = _euler_from_pose(pose)
            if not (np.isfinite(yaw) and np.isfinite(pitch)):
                yaw = pitch = 0.0

        faces.append(Face(
            pts=pts,
            pts3=pts3,
            yaw=yaw, pitch=pitch, pose=pose,
            oval=_resample_closed(pts[oval_ring], oval_points),
            ipd=ipd, eye_l=eye_l, eye_r=eye_r,
            iris_r_px=iris_px, roll=roll,
            regions={k: _outline(v, pts) for k, v in region_conns.items()},
        ))

    faces.sort(key=lambda f: -f.ipd)
    return faces[:max_faces] if sap_truoc_cat else faces
