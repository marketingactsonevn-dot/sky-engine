"""
GHÉP DANH TÍNH KHUÔN MẶT QUA LẦN NÂNG CÔNG THỨC (R1, 26/09 — feedback sau 3.5).

`FaceMakeup.index` là CHỈ SỐ trong danh sách `landmarks.detect()` của CHÍNH công thức. Bản 1–6 dò trần 4 rồi sắp theo
IPD; bản ≥ 7 dò rộng, sắp rồi mới cắt 4 (`landmarks.SO_MAT_DO_RONG`). Ảnh > 4 mặt ⇒ hai danh sách khác nhau (ảnh ghép 6
mặt FFHQ: luật cũ bỏ mặt IPD lớn nhất ⇒ mặt cũ 0/1/2 thành mặt mới 1/2/3, mặt cũ 3 rơi khỏi danh sách). Giữ nguyên chỉ
số khi nâng là chuyển makeup riêng sang NGƯỜI KHÁC, im lặng. Mô-đun này trả lời một câu: mặt cũ `i` là mặt mới nào —
hoặc KHÔNG AN TOÀN để nói.

LUẬT GHÉP (hình học, cùng tấm ảnh dò của hai luật — `pipeline.faces_at` đọc cùng `_load(path, FACE_DETECT_PX)`):
  lệch(a, b) = max(|mắt trái a − mắt trái b|, |mắt phải a − mắt phải b|) / min(IPD a, IPD b)
  · ứng viên gần nhất lệch ≤ `BIEN` (0,25 IPD) ⇒ cùng người; không ai trong biên ⇒ «mat» (rơi khỏi danh sách mới);
  · ứng viên thứ hai cũng lệch ≤ `2 × BIEN` ⇒ «mo_ho» (hai mặt quá sát để phân biệt an toàn);
  · hai mặt cũ cùng trỏ MỘT mặt mới ⇒ cả hai «mo_ho» (ánh xạ phải đơn ánh).
Cùng một khuôn mặt, hai bộ dò: landmark trùng bit hoặc lệch dưới 1 px (`test_landmarks_khoa_so_mat`); hai người khác
nhau: tâm mắt cách nhau ≥ ~1 IPD — biên 0,25 và dải an toàn 0,5 nằm xa cả hai.
"""
from __future__ import annotations

from collections import Counter
from pathlib import Path
from typing import Any, Sequence

import numpy as np

#: Biên lệch tâm hai mống mắt (đơn vị IPD) để coi là CÙNG một người.
BIEN = 0.25


def _lech(a: Any, b: Any) -> float:
    d = max(float(np.linalg.norm(np.asarray(a.eye_l) - np.asarray(b.eye_l))),
            float(np.linalg.norm(np.asarray(a.eye_r) - np.asarray(b.eye_r))))
    return d / max(min(float(a.ipd), float(b.ipd)), 1e-6)


def ghep(cu: Sequence[Any], moi: Sequence[Any]) -> list[tuple[int | None, str | None]]:
    """Mỗi mặt của `cu` ⇒ (chỉ số trong `moi`, None) hoặc (None, «mat» | «mo_ho»). Đầu vào: vật có `eye_l`, `eye_r`, `ipd`."""
    ket: list[tuple[int | None, str | None]] = []
    for a in cu:
        d = [_lech(a, b) for b in moi]
        thu = sorted(range(len(moi)), key=d.__getitem__)
        if not thu or d[thu[0]] > BIEN:
            ket.append((None, "mat"))
        elif len(thu) > 1 and d[thu[1]] <= 2 * BIEN:
            ket.append((None, "mo_ho"))
        else:
            ket.append((thu[0], None))
    dem = Counter(j for j, _ in ket if j is not None)
    return [(j, ly) if j is None or dem[j] == 1 else (None, "mo_ho") for j, ly in ket]


def ghep_theo_anh(path: str | Path, tu_ban: int, sang_ban: int) -> dict[str, Any]:
    """Danh sách mặt theo luật của công thức `tu_ban` và `sang_ban` trên CÙNG tấm dò, rồi `ghep`.
    `{"cu": n, "moi": m, "ghep": [j | None]·n, "lyDo": [None | "mat" | "mo_ho"]·n}`."""
    from retouch import pipeline
    from retouch.params import PIPELINE_VERSION_MAT_LON_RAW_SAU as BAN7

    t = pipeline._tuning()
    cu = pipeline.faces_at(path, pipeline.FACE_DETECT_PX, t, sap_truoc_cat=int(tu_ban) >= BAN7)
    moi = pipeline.faces_at(path, pipeline.FACE_DETECT_PX, t, sap_truoc_cat=int(sang_ban) >= BAN7)
    kq = ghep(cu, moi)
    return {"cu": len(cu), "moi": len(moi), "ghep": [j for j, _ in kq], "lyDo": [ly for _, ly in kq]}
