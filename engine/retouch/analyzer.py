"""
Hợp đồng phân tích dùng chung cho Portrait Retouching.

Model (hiện tại: các model phân vùng đã có + detector cổ điển) chỉ quyết định NƠI nào có thể
được sửa. Mọi thay đổi pixel vẫn thuộc về solver riêng. Module này cố ý nhỏ: custom
`retouch_analyzer.onnx` sẽ thay nguồn các head về sau nhưng không được phép đổi hợp đồng mà
pipeline và test đang dùng.

Mọi thứ ở đây phụ thuộc ẢNH, không phụ thuộc slider, nên kết quả sống trong `MaskCache`.
"""
from __future__ import annotations

from dataclasses import dataclass, replace
from pathlib import Path

import numpy as np

from . import blemish, nostril, strayhair
from .landmarks import Face
from .tuning import EngineTuning


MODEL = Path(__file__).resolve().parent.parent / "models" / "retouch_analyzer.onnx"
_CACHE_KEY = "retouch_analysis:v1"
#: Bản công thức ≥ 8: chỉ head TÓC CON khác (nhánh trán nối khe — `strayhair.FH_NOI_KHE`). Khoá riêng vì bản 7 và 8
#: CHUNG phiên (cùng chế độ giải mã) ⇒ chung `MaskCache`.
_CACHE_KEY_NOI_KHE = "retouch_analysis:v1:noi_khe"


@dataclass(frozen=True)
class Capabilities:
    """Năng lực thật của đường Retouch đang hoạt động."""

    model: str
    blemish: bool
    wrinkle: bool
    stray_hair: bool
    reason: str = ""


@dataclass
class RetouchAnalysis:
    """Các head ở đúng khổ mảnh mặt mà solver nhận."""

    editable: np.ndarray
    protected: np.ndarray
    spots: tuple[dict, ...]
    stray_hair: np.ndarray
    confidence: np.ndarray
    capabilities: Capabilities


def capabilities(model_path: Path = MODEL) -> Capabilities:
    """
    Báo đúng backend có thể dùng.

    Custom model chưa phải phụ thuộc bắt buộc. Thiếu/hỏng nó phải lùi về classic chứ không làm
    các slider da, mụn và nếp nhăn biến mất. `stray_hair` ở đường classic là detector
    model-assisted dùng MediaPipe multiclass có sẵn; nó không giả làm custom ONNX.
    """
    path = Path(model_path)
    if not path.exists():
        return Capabilities("classic", True, True, True, "custom model missing")
    try:
        import onnxruntime as ort

        sess = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
        names = {x.name for x in sess.get_outputs()}
        required = {"blemish", "wrinkle", "stray_hair", "confidence"}
        missing = sorted(required - names)
        if missing:
            return Capabilities(
                "classic", True, True, True,
                "custom model outputs missing: " + ", ".join(missing))
    except Exception as exc:  # suy giảm có lý do, không ném làm hỏng cả lô
        return Capabilities("classic", True, True, True,
                            f"custom model unavailable: {type(exc).__name__}")
    return Capabilities("onnx", True, True, True, "")


def _map(value: np.ndarray, shape: tuple[int, int]) -> np.ndarray:
    """Chuẩn hoá map trước khi đưa cho solver."""
    a = np.asarray(value, dtype=np.float32)
    if a.shape != shape:
        raise ValueError(f"retouch map sai khổ: {a.shape} != {shape}")
    a = np.nan_to_num(a, nan=0.0, posinf=1.0, neginf=0.0)
    return np.ascontiguousarray(np.clip(a, 0.0, 1.0), dtype=np.float32)


def editable(bgr: np.ndarray, face: Face, mc) -> np.ndarray:
    """
    Head `editable` RIÊNG (da × bảo vệ × lỗ mũi, ~3 ms) — làm mịn da chỉ cần head này.

    VÌ SAO TÁCH (làn RP 26/09, R3): đọc `analysis.editable` từng kéo theo CẢ `analyze` — tóc con
    (97 ms) + mụn (59 ms) ở khổ tạm 1105 — mà làm mịn không đọc hai head ấy. Phiên nháp phái sinh
    không phân tích sớm (`Session.warm`), nên cú kéo Da ĐẦU trả trọn 159 ms: đó là «Da lạnh 247 ms»
    của ma trận 3.5, không phải nền song phương (7 ms). `analyze` dựng `editable` qua CHÍNH hàm này
    ⇒ cùng một mảng, trùng bit, không giữ hai bản.
    """
    def make() -> np.ndarray:
        return _map(np.asarray(mc.skin, np.float32) * np.asarray(mc.protect, np.float32)
                    * nostril.protect(bgr, face, cache=mc), tuple(bgr.shape[:2]))

    memo = getattr(mc, "_memo", None)
    return memo(_CACHE_KEY + ":editable", make) if callable(memo) else make()


def analyze(bgr: np.ndarray, face: Face, t: EngineTuning, mc, noi_khe: bool = False,
            ca_hai: bool = False) -> RetouchAnalysis:
    """
    Phân tích một mảnh mặt đúng một lần.

    Ở phase này, head mụn đến từ detector Lab/DoG đã kiểm chứng, protection đến từ parse +
    landmark + detector lỗ mũi, còn head tóc đến từ detector đường dài model-assisted trong
    `strayhair.py`. Mọi head vẫn chỉ mô tả nơi sửa; chưa có phép thay pixel trong analyzer.

    `noi_khe` — phân tích của công thức ≥ 8: CHỈ head tóc con khác (nhánh trán nối khe, `strayhair.FH_NOI_KHE`);
    editable/protected/spots là CÙNG đối tượng với phân tích gốc. `ca_hai` (chỉ `Session.warm`, lúc chưa biết công thức
    của ảnh) — dò head tóc cho CẢ HAI bản trong một lượt (+~10 ms, nhánh trán chạy hai lần) để lần kéo đầu của ảnh bản 8
    không trả thêm một lượt dò (~130 ms ở mảnh 1600). Đường xuất (MaskCache dựng mới) chỉ dò đúng bản nó cần.
    """
    shape = tuple(bgr.shape[:2])
    memo = getattr(mc, "_memo", None)

    def voi_toc(goc: RetouchAnalysis, hair: np.ndarray) -> RetouchAnalysis:
        hair = _map(hair, shape)
        if np.array_equal(hair, goc.stray_hair):
            return goc
        return replace(goc, stray_hair=hair, confidence=_map(np.maximum(goc.editable, hair), shape))

    def make(ban_8: bool = False) -> RetouchAnalysis:
        ed = editable(bgr, face, mc)
        protected = _map(1.0 - ed, shape)
        if ca_hai and not ban_8:
            (hair, _), (hair_8, _) = strayhair.detect_hai_ban(bgr, face, ed, t, mc)
        else:
            hair, _ = strayhair.detect(bgr, face, ed, t, mc, noi_khe=ban_8)
            hair_8 = None
        hair_goc = hair
        hair = _map(hair, shape)
        confidence = _map(np.maximum(ed, hair), shape)
        spots = tuple(blemish.detect(bgr, face, t, mc))
        goc = RetouchAnalysis(
            editable=ed,
            protected=protected,
            spots=spots,
            stray_hair=hair,
            confidence=confidence,
            capabilities=capabilities(),
        )
        if hair_8 is not None and callable(memo):
            # `detect_hai_ban` trả CÙNG đối tượng khi hai bản như nhau (ảnh không có sợi trán) ⇒ không một phép nào thêm.
            memo(_CACHE_KEY_NOI_KHE, lambda: goc if hair_8 is hair_goc else voi_toc(goc, hair_8))
        return goc

    if not noi_khe:
        return memo(_CACHE_KEY, make) if callable(memo) else make()

    def make_8() -> RetouchAnalysis:
        # Phân tích gốc đã có (phiên dựng trước bản vá này / người gọi bản 7 chạy trước) ⇒ chỉ dò lại head tóc con.
        goc = getattr(mc, "_cache", {}).get(_CACHE_KEY)
        if goc is None:
            return make(True)
        return voi_toc(goc, strayhair.detect(bgr, face, goc.editable, t, mc, noi_khe=True)[0])

    return memo(_CACHE_KEY_NOI_KHE, make_8) if callable(memo) else make(True)


__all__ = [
    "MODEL", "Capabilities", "RetouchAnalysis", "capabilities", "analyze", "editable",
]
