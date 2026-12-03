"""Wiring contract: face frame chính phải là estimated contour, không phải mesh oval."""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def text(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def run() -> None:
    overlay = text("app/src/components/FaceOverlay.tsx")
    types = text("app/src/lib/api.ts")
    app = text("app/src/retouch/RetouchWorkspace.tsx")
    viewer = text("app/src/components/Viewer.tsx")
    pipeline = text("engine/retouch/pipeline.py")

    # ĐỔI NHÀ 26/08/2026 — `DEFAULT_OVERLAY_LAYERS` (và cả bảng `OVERLAY_LAYERS`) đã rời
    # `FaceOverlay.tsx` sang `app/src/lib/overlayLayers.ts`, để `store/` thôi phải import một
    # component 1 370 dòng chỉ vì một bảng dữ liệu. Case này đọc file theo ĐƯỜNG DẪN nên nó
    # KHÔNG gãy lúc dời — nó gãy lúc chạy, bằng một `IndexError` trên `.split()` chẳng nhắc gì
    # tới việc file đã đổi nhà. Và vì case này KHÔNG nằm trong `npm run check:tatca`, gate vẫn
    # xanh suốt. Ai dời tiếp bảng ấy lần nữa: sửa luôn dòng dưới, hoặc để lại một cái bẫy y hệt.
    layers = text("app/src/lib/overlayLayers.ts")
    default = layers.split("export const DEFAULT_OVERLAY_LAYERS", 1)[1].split("};", 1)[0]
    # BỘ LỚP BẬT SẴN LÀ QUYỀN CỦA NGƯỜI DÙNG, KHÔNG PHẢI HỢP ĐỒNG KỸ THUẬT.
    #
    # Bản trước case này đòi `estimated_full: true` — hợp lý ở thời điểm viết, nhưng nó chốt
    # cứng một lựa chọn thẩm mỹ vào cổng kỹ thuật. 31/07 chiều Đại ca đổi mặc định còn ba lớp
    # (tesselation · bbox · support) vì bảy lớp chồng nhau thì không lớp nào đọc được, và case
    # này lập tức đỏ dù chẳng có dây nối nào hỏng. Cổng phải canh thứ KHÔNG được đổi, chứ không
    # canh thứ người dùng có quyền đổi.
    #
    # Thứ KHÔNG được đổi: `anatomical_oval` (vòng oval thô) không bao giờ được bật sẵn — luật ở
    # đầu `retouch/keyframe.py` cấm hiển thị nó, và bật sẵn là dạy người dùng đọc nhầm nó thành
    # viền mặt. Độ phủ của các lớp vòng do `test_landmark_coverage.py` nhóm `ui` canh riêng.
    assert "anatomical_oval: true" not in default

    # Mesh vẫn có 478 điểm/region, nhưng không được vẽ oval cyan giả làm biên da.
    assert '<polygon points={poly(f.oval' not in overlay

    assert "contours?: (ContourSetJson | null)[]" in types
    assert "contours={s.faceGeom?.contours}" in app
    assert "contours={contours}" in viewer
    assert '"contours": contour_sets' in pipeline


def test_reshape_overlay_contract() -> None:
    run()


if __name__ == "__main__":
    run()
    print("ĐẠT · reshape face-frame wiring")
