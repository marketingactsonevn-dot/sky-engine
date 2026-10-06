"""
Montage overlay theo BẢY NHÓM SLIDER — thứ mà mắt người kiểm được còn bảng số thì không.

=================================================================================================
MONTAGE ĐỌC RA CÁI GÌ MÀ SỐ KHÔNG ĐỌC RA
=================================================================================================
"hair_leak 40%" nói cho ta biết CÓ rò. Nó không nói rò Ở ĐÂU trên khuôn mặt, không nói vùng ảnh
hưởng có bị lệch sang một bên không, và không nói tâm slider có rơi đúng chỗ giải phẫu không.
Mỗi ô montage vẽ chồng bốn lớp lên ảnh gốc:

    HEATMAP        |d| sau hàng rào và sau mask bảo vệ — chính trường mà `warp()` dùng.
                   Xanh lam = nhẹ, vàng = mạnh. Nó cho thấy NGAY vùng ảnh hưởng nằm ở đâu.
    VIỀN ĐỎ        đường bao vùng tóc. Heatmap sáng nằm trong viền đỏ = rò vào tóc, nhìn phát ra.
    CHẤM TRẮNG     điểm điều khiển của slider đó bị DỊCH, cùng mũi tên chỉ hướng dịch.
    THẬP VÀNG      tâm vùng ảnh hưởng mà `reshape.slider_center()` tính ra.
                   Thập vàng lệch khỏi cụm chấm trắng = tâm slider không nằm ở trọng tâm giải
                   phẫu — đúng lỗi đã đo được (v_shape_r lệch 0.96 IPD).

=================================================================================================
BỐN CỘT: CHÍNH DIỆN · 3/4 · NGHIÊNG · BỊ CHE
=================================================================================================
Chọn TỰ ĐỘNG từ manifest theo nhãn, và chỉ chọn trong tập calibration + validation — montage là
công cụ để CHỈNH, nên nó không được nhìn holdout.

Cột "nghiêng" hiện lấy ảnh có |yaw| lớn nhất trong corpus. Corpus chưa có ảnh yaw ≥ 38° từ nguồn
thật (xem `fetch_openverse.py`), nên cột đó thực tế là 3/4 gắt chứ chưa phải nghiêng thật. Tiêu
đề mỗi ô in ra góc yaw ĐO ĐƯỢC để không ai nhìn nhầm.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
sys.path.insert(0, str(HERE))

from retouch import core, reshape, tuning              # noqa: E402
from retouch.params import ReshapeParams               # noqa: E402

import manifest as M                                   # noqa: E402
import metrics as X                                    # noqa: E402

OUT = HERE.parent / "montage"
CELL = 300          # cạnh ô, px


def _cell(ctx: X.ImageCtx, slider: str, size: int = CELL, *, recipe_version: int) -> np.ndarray:
    """Một ô: ảnh gốc + heatmap + viền tóc + điểm điều khiển + tâm slider."""
    h, w = ctx.bgr.shape[:2]
    p = ReshapeParams(**{slider: X.SLIDER_MAX}) if slider in X.ALL_SLIDERS else ReshapeParams()
    dx, dy = X.field_of((h, w), ctx.face, p, ctx.t, ctx.mc, recipe_version=recipe_version)
    d = np.hypot(dx, dy)

    base = ctx.bgr.copy()
    peak = float(d.max())
    if peak > 1e-4:
        # Chuẩn hoá theo ĐỈNH CỦA CHÍNH Ô ĐÓ, không theo một thang chung. Thang chung nghe có
        # vẻ công bằng hơn nhưng nó làm mọi slider yếu thành một ô đen tuyền — mà chỗ vùng ảnh
        # hưởng NẰM Ở ĐÂU mới là thứ montage sinh ra để xem. Biên độ đã có bảng số lo.
        hm = cv2.applyColorMap(np.clip(d / peak * 255, 0, 255).astype(np.uint8), cv2.COLORMAP_JET)
        a = np.clip(d / peak, 0, 1)[:, :, None] * 0.60
        base = (base * (1 - a) + hm * a).astype(np.uint8)

    hair = (ctx.zone == X.ZONE_HAIR).astype(np.uint8)
    cs, _ = cv2.findContours(hair, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(base, [c for c in cs if cv2.contourArea(c) > 200], -1, (60, 60, 255), 2)

    if slider in X.ALL_SLIDERS:
        src, dst = reshape.control_points(ctx.face, p)
        mv = np.linalg.norm(dst - src, axis=1) > 1e-3
        for a0, b0 in zip(src[mv], dst[mv]):
            a0i, b0i = tuple(np.round(a0).astype(int)), tuple(np.round(b0).astype(int))
            # Phóng vector dịch ×6: dịch thật chỉ 2–5 px nên vẽ đúng tỉ lệ thì không thấy gì.
            tip = tuple(np.round(a0 + (b0 - a0) * 6).astype(int))
            cv2.arrowedLine(base, a0i, tip, (255, 255, 255), 1, cv2.LINE_AA, tipLength=0.35)
            cv2.circle(base, a0i, 3, (255, 255, 255), -1, cv2.LINE_AA)
            cv2.circle(base, b0i, 2, (0, 255, 255), -1, cv2.LINE_AA)
        if slider in reshape.SLIDERS:
            cu, cv_ = reshape.slider_center(ctx.face, slider)
            c = ctx.face.from_canonical(np.array([[cu, cv_]], np.float32))[0]
            ci = tuple(np.round(c).astype(int))
            cv2.drawMarker(base, ci, (0, 235, 255), cv2.MARKER_CROSS, 26, 3, cv2.LINE_AA)

    # Cắt quanh mặt trước khi thu nhỏ — ô 300px của cả khung hình thì khuôn mặt còn 40px.
    x0, y0, x1, y1 = ctx.face.bbox(0.85)
    x0, y0 = max(x0, 0), max(y0, 0)
    x1, y1 = min(x1, w), min(y1, h)
    if x1 - x0 > 10 and y1 - y0 > 10:
        base = base[y0:y1, x0:x1]
    s = size / max(base.shape[:2])
    base = cv2.resize(base, (max(int(base.shape[1] * s), 1), max(int(base.shape[0] * s), 1)),
                      interpolation=cv2.INTER_AREA)
    out = np.zeros((size, size, 3), np.uint8)
    oy, ox = (size - base.shape[0]) // 2, (size - base.shape[1]) // 2
    out[oy:oy + base.shape[0], ox:ox + base.shape[1]] = base
    return out


def _label(img: np.ndarray, text: str, y: int = 16, col=(255, 255, 255)) -> None:
    cv2.putText(img, text, (6, y), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 0, 0), 3, cv2.LINE_AA)
    cv2.putText(img, text, (6, y), cv2.FONT_HERSHEY_SIMPLEX, 0.42, col, 1, cv2.LINE_AA)


def pick_columns(entries: list[M.Entry]) -> list[tuple[str, M.Entry]]:
    """
    Bốn cột. Chọn từ calibration + validation, KHÔNG động vào holdout.

    Ưu tiên ảnh THẬT ở mọi cột trừ cột "bị che" — corpus chưa có ảnh thật nào được xác nhận có
    kính/mũ/tay, nên cột đó gần chắc chắn rơi vào ảnh tổng hợp, và tiêu đề ô sẽ ghi rõ.
    """
    pool = [e for e in entries if e.split in ("calibration", "validation")
            and e.detect.get("ok")]
    if not pool:
        return []

    def yaw(e):
        return abs(e.metrics_raw.get("yaw_deg", 0.0))

    used: set[str] = set()

    def best(cands, key, prefer_real=True):
        # LOẠI ảnh đã dùng ở cột trước. Bản đầu không loại, và ảnh có yaw lớn nhất corpus trúng
        # cả cột "3/4" lẫn cột "nghiêng nhất" — montage ra hai cột giống hệt nhau, tức là mất
        # trắng một phần tư diện tích mà vẫn trông như đủ bốn ca.
        cands = [c for c in cands if c.id not in used]
        if not cands:
            return None
        real = [c for c in cands if c.evidence == "real"]
        pick = sorted(real if (prefer_real and real) else cands, key=key)[0]
        used.add(pick.id)
        return pick

    cols = []
    # Nhãn ASCII: cv2.putText dùng font Hershey, KHÔNG có dấu tiếng Việt — "nghiêng" in ra
    # thành ký tự rác. Chỗ nào chữ đi vào ảnh thì chỗ đó phải ASCII.
    c1 = best([e for e in pool if e.tags.get("pose") == "frontal"], yaw)
    c3 = best(pool, lambda e: -yaw(e))
    c2 = best([e for e in pool if e.tags.get("pose") in ("yaw15", "yaw30")], lambda e: -yaw(e))
    occ = [e for e in pool if set(e.tags.get("occlusion", [])) - {"none"}]
    # Ưu tiên ảnh THẬT bị tóc che; chỉ rơi xuống ảnh tổng hợp khi corpus không có ảnh thật nào.
    c4 = best(occ, lambda e: -len(e.tags.get("occlusion", [])), prefer_real=True)
    for name, e in (("frontal", c1), ("3/4", c2), ("max-yaw", c3), ("occluded", c4)):
        if e is not None:
            cols.append((name, e))
    return cols


def build(entries: list[M.Entry], groups: list[str] | None = None,
          *, recipe_version: int) -> list[Path]:
    OUT.mkdir(parents=True, exist_ok=True)
    cols = pick_columns(entries)
    if not cols:
        print("không chọn được cột nào — manifest rỗng?")
        return []
    t = tuning.EngineTuning()

    ctxs = []
    for cname, e in cols:
        bgr = core.imread(str(e.abspath()))
        ctx = X.build_ctx(e.id, bgr, t) if bgr is not None else None
        if ctx is None:
            print(f"  bỏ cột {cname}: không dò được mặt trên {e.id}")
            continue
        ctxs.append((cname, e, ctx))
    if not ctxs:
        return []

    made = []
    for gname, sliders in M.GROUPS.items():
        if groups and gname not in groups:
            continue
        rows = [s for s in sliders if s in X.ALL_SLIDERS]
        head = 34
        W = CELL * len(ctxs) + 180
        H = head + CELL * len(rows)
        sheet = np.full((H, W, 3), 22, np.uint8)
        for ci, (cname, e, ctx) in enumerate(ctxs):
            x = 180 + ci * CELL
            yaw = ctx.face.yaw * 180 / np.pi
            cv2.putText(sheet, f"{cname} | yaw {yaw:+.0f}", (x + 6, 14),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.45, (235, 235, 235), 1, cv2.LINE_AA)
            cv2.putText(sheet, f"{e.id[:26]} [{e.evidence}]", (x + 6, 29),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.36,
                        (140, 220, 140) if e.evidence == "real" else (140, 170, 255),
                        1, cv2.LINE_AA)
        cv2.putText(sheet, gname, (6, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.5,
                    (255, 255, 255), 1, cv2.LINE_AA)

        for ri, s in enumerate(rows):
            y = head + ri * CELL
            cv2.putText(sheet, s, (6, y + 20), cv2.FONT_HERSHEY_SIMPLEX, 0.44,
                        (235, 235, 235), 1, cv2.LINE_AA)
            for ci, (cname, e, ctx) in enumerate(ctxs):
                cell = _cell(ctx, s, recipe_version=recipe_version)
                m = X.measure_slider(ctx, s, recipe_version=recipe_version)
                tone = (110, 110, 250) if m["max_px"] < 1e-4 else (200, 200, 200)
                _label(cell, f"{m['amp_ipd_pct']:.1f}%IPD", 16, tone)
                if m.get("hair_leak_pct") is not None:
                    _label(cell, f"hair {m['hair_leak_pct']:.0f}%  bg {m['bg_leak_pct']:.0f}%"
                                 f"  edge {m.get('skin_edge_err_p95') or 0:.1f}%",
                           CELL - 12, (200, 200, 200))
                else:
                    _label(cell, "SLIDER DEAD", CELL - 12, (110, 110, 250))
                sheet[y:y + CELL, 180 + ci * CELL:180 + (ci + 1) * CELL] = cell
            cv2.line(sheet, (0, y), (W, y), (60, 60, 60), 1)

        p = OUT / f"{gname}.png"
        cv2.imwrite(str(p), sheet)
        made.append(p)
        print(f"  {p.name}  {W}x{H}  ({len(rows)} slider × {len(ctxs)} ảnh)", flush=True)
    return made


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--group", action="append", default=None)
    ap.add_argument("--recipe-version", type=int, choices=X.PIPELINE_VERSIONS,
                    default=X.PIPELINE_VERSION_CURRENT, help="bản công thức vẽ montage (mặc định: hiện hành)")
    a = ap.parse_args()
    es = M.load()
    if not es:
        print("chưa có manifest — chạy run.py build")
        return 1
    made = build(es, a.group, recipe_version=a.recipe_version)
    print(f"\n{len(made)} montage → {OUT}")
    return 0 if made else 1


if __name__ == "__main__":
    raise SystemExit(main())
