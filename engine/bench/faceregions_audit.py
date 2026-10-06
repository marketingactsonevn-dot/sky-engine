#!/usr/bin/env python3
"""
AUDIT BẢN ĐỒ VÙNG MẶT trên một thư mục ảnh — CỬA NẠP ẢNH MỚI của hệ landmark hai lớp.

Quy trình chủ app duyệt faceshape mới: thả ảnh vào thư mục → chạy MỘT lệnh → nhận bảng số +
contact sheet để duyệt bằng mắt. Không sửa ảnh nguồn, không đụng engine đang chạy — chỉ ĐỌC.

    engine/.venv/bin/python engine/bench/faceregions_audit.py                     # cả thư mục demo
    engine/.venv/bin/python engine/bench/faceregions_audit.py --pattern 'demo_train_*'
    engine/.venv/bin/python engine/bench/faceregions_audit.py --dir 'Ảnh mới' --out /tmp/kq

MỖI ẢNH ĐO GÌ, VÀ VÌ SAO:
  · Dò mặt qua CẢ HAI đường: endpoint /landmarks của engine ĐANG CHẠY (đúng thứ UI nhận) và
    detector local (thứ MaskCache dựng mask trên đó). Hai đường phải cùng thấy một khuôn mặt —
    p95 lệch mesh tính theo %IPD nói thẳng điều đó; lệch lớn nghĩa là bench đang đo một thứ
    khác với thứ người dùng nhìn.
  · Chất lượng boundary từ chính payload production (`visible_fraction`, `mean_confidence`,
    `trusted_fraction`) — không đo lại thứ engine đã đo.
  · Từng vùng của `faceregions`: mask hữu hạn, diện tích ≥ sàn, khối lượng nằm trong
    `face_boundary` (nới 0.10 IPD dung sai feather; riêng `neck` nằm ngoài mặt theo định nghĩa
    nên miễn phép này).
  · Đối xứng gương qua chuẩn `keyframe.MIRROR` — CHỈ chấm trên ảnh trực diện (|yaw| ≤ 5°):
    mặt nghiêng thì hai bên KHÁC NHAU là đúng phối cảnh, phạt nó là phạt sự thật. Ngưỡng 5°
    chốt từ đo thử: ảnh yaw 6.3–6.9° đã cho cheek ratio 0.63–0.70 THẬT do phối cảnh. Hình học đo
    bằng `mc.region` (ellipse thuần); độ phủ da từng bên (`skin_region`) chỉ GHI CHÚ — lệch
    thường là tóc che, và tấm contact sheet là nơi phân xử bằng mắt.

NGƯỠNG — chốt từ SỐ ĐO, không phải cảm giác:
  · gương du ≤ 0.08, dv ≤ 0.06, tỉ lệ diện tích ≥ 0.85 (demo_train_26 trực diện đo được
    du max 0.033 / dv 0.008 / ratio 0.926 — nới ~2.5 lần cho nhiễu detector);
  · leak ngoài boundary ≤ 10% khối lượng vùng (feather 0.02–0.05 IPD ở mép cộng dung sai
    chiếu tia của boundary);
  · sàn diện tích 0.002 IPD² — dưới mức nhỏ nhất đo được (mouth_inner khi miệng đóng 0.0067,
    crowsfeet bị tóc che 0.0078) một khoảng 3 lần.

Xuất vào --out: `audit.md` (bảng duyệt), `audit.json` (số thô), `contact_sheet_NN.png`
(mỗi ảnh hai ô: TRÁI = đa giác bộ phận landmark + viền chiếu + boundary; PHẢI = bản đồ vùng da
tô theo argmax — 20 ellipse chồng nhau tô cùng lúc là nồi lẩu màu, argmax cho mỗi pixel đúng
một vùng thắng), và `regions_ui_sample.json` (payload UI mẫu của một ảnh trực diện).
"""
from __future__ import annotations

import argparse
import json
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

import cv2
import numpy as np

ENGINE_DIR = Path(__file__).resolve().parents[1]
ROOT = ENGINE_DIR.parent
sys.path.insert(0, str(ENGINE_DIR))

from retouch import faceregions, landmarks, masks, tuning  # noqa: E402
from retouch.pipeline import _load  # noqa: E402 — resize + EXIF y hệt server, bench được phép đọc private

DEFAULT_DIR = ROOT / "Demo" / "Ảnh Raw demo"
DEFAULT_OUT = Path(tempfile.gettempdir()) / "sky-faceregions-audit"
ENGINE_URL = "http://127.0.0.1:8910"

#: Ngưỡng — xem docstring đầu file về nguồn của từng con số.
FRONTAL_YAW_DEG = 5.0
MIRROR_DU, MIRROR_DV, MIRROR_RATIO = 0.08, 0.06, 0.85
LEAK_MAX = 0.10
AREA_FLOOR_IPD2 = 0.002
MESH_MATCH_P95_IPD = 0.02          # HTTP và local phải cùng một khuôn mặt
SKIN_COVER_NOTE = 0.35             # dưới mức này ghi chú "một bên bị che" (không phạt)

#: Ảnh ưu tiên làm mẫu payload UI (trực diện đã đo). Không có trong tập thì lấy ảnh trực diện nhất.
UI_SAMPLE_PREFER = "demo_train_26.JPG"


# --------------------------------------------------------------------------------------
# Hai đường dò
# --------------------------------------------------------------------------------------

def fetch_landmarks(engine: str, path: Path, max_size: int) -> dict | None:
    """Payload /landmarks THẬT từ engine đang chạy. Trả None khi engine từ chối/không chạy."""
    body = json.dumps({"path": str(path), "maxSize": int(max_size)}).encode("utf-8")
    req = urllib.request.Request(
        f"{engine}/landmarks", data=body, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception:
        return None


def load_local(path: Path, max_size: int):
    """Ảnh + Face + MaskCache ở ĐÚNG khổ preview của server (`pipeline._load`)."""
    bgr, _meta = _load(path, max_size)
    t = tuning.EngineTuning()
    faces = landmarks.detect(bgr, oval_points=t.oval_points)
    if not faces:
        return bgr, None, None
    return bgr, faces[0], masks.MaskCache(bgr, faces[0], t)


# --------------------------------------------------------------------------------------
# Phép đo
# --------------------------------------------------------------------------------------

def _boundary_px(payload: dict, w: int, h: int) -> np.ndarray | None:
    try:
        pts = payload["contours"][0]["face_boundary"]["points"]
    except (KeyError, IndexError, TypeError):
        return None
    if not pts or len(pts) < 8:
        return None
    return np.asarray(pts, np.float64) * np.array([w, h], np.float64)


def _boundary_mask(shape: tuple[int, int], bnd_px: np.ndarray, ipd: float) -> np.ndarray:
    m = np.zeros(shape, np.uint8)
    cv2.fillPoly(m, [np.round(bnd_px).astype(np.int32)], 1)
    k = max(3, int(round(0.10 * ipd))) | 1
    return cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))).astype(bool)


def _centroid_area(mask: np.ndarray, grid, ipd: float):
    gu, gv = grid
    s = float(mask.sum())
    if s <= 1.0:
        return None
    return (float((gu * mask).sum() / s), float((gv * mask).sum() / s), s / ipd ** 2)


def audit_image(path: Path, engine: str, max_size: int) -> tuple[dict, dict | None]:
    """Một hàng số liệu + gói dữ liệu vẽ (None khi không dò được mặt local)."""
    row: dict = {"anh": path.name, "trang_thai": "ĐẠT", "ly_do": []}

    t0 = time.time()
    payload = fetch_landmarks(engine, path, max_size)
    row["http_faces"] = 0 if not payload else len(payload.get("faces", []))

    bgr, face, mc = load_local(path, max_size)
    h, w = bgr.shape[:2]
    row["local_face"] = face is not None

    if not row["http_faces"] or face is None:
        row["trang_thai"] = "HỎNG"
        row["ly_do"].append("không dò được mặt (HTTP)" if not row["http_faces"]
                            else "không dò được mặt (local)")
        return row, None

    pf = payload["faces"][0]
    row["yaw"] = float(pf.get("yaw", 0.0))
    row["pitch"] = float(pf.get("pitch", 0.0))

    # HTTP và local phải nhìn cùng một khuôn mặt — so mesh theo %IPD.
    mesh_http = np.asarray(pf["mesh"], np.float64) * np.array([payload["w"], payload["h"]])
    if (payload["w"], payload["h"]) != (w, h):
        row["ly_do"].append(f"khổ lệch server {payload['w']}x{payload['h']} vs local {w}x{h}")
        row["trang_thai"] = "KHẢ NGHI"
    d = np.linalg.norm(mesh_http - face.pts.astype(np.float64), axis=1) / face.ipd
    row["mesh_p95_ipd"] = float(np.percentile(d, 95))
    if row["mesh_p95_ipd"] > MESH_MATCH_P95_IPD:
        row["trang_thai"] = "KHẢ NGHI"
        row["ly_do"].append(f"mesh HTTP≠local p95 {row['mesh_p95_ipd']:.3f} IPD")

    # Chất lượng boundary — đọc từ payload production, không đo lại.
    ct = (payload.get("contours") or [None])[0]
    if ct:
        row["boundary_visible"] = float(ct["face_boundary"].get("visible_fraction", 0.0))
        row["boundary_conf"] = float(ct["face_boundary"].get("mean_confidence", 0.0))
        row["boundary_trusted"] = float((ct.get("quality") or {}).get("trusted_fraction", 0.0))
        if row["boundary_trusted"] < 0.5:
            row["trang_thai"] = "KHẢ NGHI"
            row["ly_do"].append(f"boundary trusted {row['boundary_trusted']:.2f}")
    else:
        row["boundary_visible"] = row["boundary_conf"] = row["boundary_trusted"] = 0.0
        row["trang_thai"] = "KHẢ NGHI"
        row["ly_do"].append("payload không có contour")

    bnd = _boundary_px(payload, w, h)
    bmask = _boundary_mask((h, w), bnd, face.ipd) if bnd is not None else None

    # ── Từng vùng ──────────────────────────────────────────────────────────────────────
    per: dict[str, dict] = {}
    n_ok = 0
    for r in faceregions.list_regions():
        m = faceregions.region_mask(mc, r.name)
        s = float(m.sum())
        e = {"area_ipd2": s / face.ipd ** 2, "finite": bool(np.isfinite(m).all())}
        if bmask is not None and s > 1.0 and r.name != "neck":
            e["leak"] = float((m * (~bmask)).sum() / s)
        ok = e["finite"] and e["area_ipd2"] >= AREA_FLOOR_IPD2 and e.get("leak", 0.0) <= LEAK_MAX
        e["dat"] = bool(ok)
        n_ok += int(ok)
        if not ok:
            why = ("NaN" if not e["finite"] else
                   f"area {e['area_ipd2']:.4f}" if e["area_ipd2"] < AREA_FLOOR_IPD2 else
                   f"leak {e['leak']:.2f}")
            row["ly_do"].append(f"{r.name}: {why}")
        per[r.name] = e
    row["vung_dat"] = n_ok
    row["vung_tong"] = len(per)
    if n_ok < len(per):
        row["trang_thai"] = "KHẢ NGHI"

    # ── Gương (chỉ trực diện) + độ phủ da từng bên (luôn ghi chú) ─────────────────────
    frontal = abs(row["yaw"]) <= FRONTAL_YAW_DEG
    row["frontal"] = frontal
    grid = mc.grid
    du_max = 0.0
    pairs = [(r.name, r.mirror) for r in faceregions.list_regions()
             if r.name.endswith("_l") and r.mirror.endswith("_r")]
    for l, rname in pairs:
        info_l = faceregions.get(l)
        if info_l.group == faceregions.GROUP_SKIN:
            ca_l = _centroid_area(mc.region(l), grid, face.ipd)
            ca_r = _centroid_area(mc.region(rname), grid, face.ipd)
        else:
            pl = mc.face.to_canonical(faceregions.region_polygon(mc.face, l).astype(np.float64))
            pr = mc.face.to_canonical(
                faceregions.region_polygon(mc.face, rname).astype(np.float64))
            ca_l = (float(pl[:, 0].mean()), float(pl[:, 1].mean()), 1.0)
            ca_r = (float(pr[:, 0].mean()), float(pr[:, 1].mean()), 1.0)
        if ca_l is None or ca_r is None:
            continue
        du = abs(ca_l[0] + ca_r[0]); dv = abs(ca_l[1] - ca_r[1])
        ratio = min(ca_l[2], ca_r[2]) / max(ca_l[2], ca_r[2])
        du_max = max(du_max, du)
        if frontal and (du > MIRROR_DU or dv > MIRROR_DV or ratio < MIRROR_RATIO):
            row["trang_thai"] = "KHẢ NGHI"
            row["ly_do"].append(f"gương {l[:-2]}: du={du:.3f} dv={dv:.3f} ratio={ratio:.2f}")
        # Độ phủ DA từng bên — tóc/vật che làm lệch; chỉ ghi chú, contact sheet phân xử.
        if info_l.group == faceregions.GROUP_SKIN:
            al = per[l]["area_ipd2"]; ar = per[rname]["area_ipd2"]
            cover = min(al, ar) / max(al, ar) if max(al, ar) > 0 else 0.0
            if cover < SKIN_COVER_NOTE:
                side = "trái" if al < ar else "phải"
                row.setdefault("ghi_chu", []).append(
                    f"{l[:-2]}: da bên {side} còn {cover:.0%} bên kia (tóc/che?)")
    row["guong_du_max"] = du_max
    row["giay"] = round(time.time() - t0, 1)
    row["per_region"] = per

    draw_pack = {"bgr": bgr, "face": face, "mc": mc, "bnd": bnd, "payload": payload}
    return row, draw_pack


# --------------------------------------------------------------------------------------
# Vẽ
# --------------------------------------------------------------------------------------

#: Màu BGR cố định cho ô bộ phận — mỗi nhóm một màu, hai bên cùng màu cho dễ so gương.
_FEATURE_BGR = {
    "face_oval": (0, 191, 255), "eye_l": (80, 220, 80), "eye_r": (80, 220, 80),
    "brow_l": (0, 140, 255), "brow_r": (0, 140, 255), "iris_l": (60, 60, 230),
    "iris_r": (60, 60, 230), "lips": (180, 105, 255), "mouth_inner": (200, 60, 160),
    "nose": (60, 200, 230),
}


def _skin_palette() -> dict[str, tuple[int, int, int]]:
    """20 màu HSV cách đều — cố định theo THỨ TỰ BẢNG nên mọi sheet cùng một chú giải."""
    names = [r.name for r in faceregions.list_regions() if r.group == faceregions.GROUP_SKIN]
    out = {}
    for i, n in enumerate(names):
        hsv = np.uint8([[[int(179 * i / len(names)), 200, 255]]])
        b, g, r = cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR)[0, 0]
        out[n] = (int(b), int(g), int(r))
    return out


SKIN_BGR = _skin_palette()


def _panel_features(bgr_u8: np.ndarray, face, bnd: np.ndarray | None, k: float) -> np.ndarray:
    """Ô TRÁI: đa giác bộ phận landmark + viền mặt chiếu + boundary production."""
    img = cv2.resize(bgr_u8, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    if bnd is not None:
        cv2.polylines(img, [np.round(bnd * k).astype(np.int32)], True, (230, 200, 60), 1,
                      cv2.LINE_AA)
    for name, color in _FEATURE_BGR.items():
        poly = faceregions.region_polygon(face, name, boundary_xy=bnd)
        cv2.polylines(img, [np.round(np.asarray(poly) * k).astype(np.int32)], True, color,
                      2 if name == "face_oval" else 1, cv2.LINE_AA)
    return img


def _panel_skin(bgr_u8: np.ndarray, mc, k: float) -> np.ndarray:
    """
    Ô PHẢI: bản đồ vùng da theo ARGMAX — mỗi pixel thuộc đúng một vùng thắng (mask lớn nhất),
    tô bán trong suốt + nhãn tại trọng tâm. Tô 20 ellipse chồng nhau cùng lúc thì tzone đè má,
    perioral đè rãnh cười — không ai duyệt được cái nồi lẩu đó.
    """
    img = cv2.resize(bgr_u8, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    hh, ww = img.shape[:2]
    names = list(SKIN_BGR)
    stack = np.zeros((len(names), hh, ww), np.float32)
    for i, n in enumerate(names):
        stack[i] = cv2.resize(faceregions.region_mask(mc, n), (ww, hh),
                              interpolation=cv2.INTER_LINEAR)
    win = np.argmax(stack, axis=0)
    strength = np.max(stack, axis=0)
    overlay = img.copy()
    for i, n in enumerate(names):
        sel = (win == i) & (strength > 0.15)
        if not sel.any():
            continue
        overlay[sel] = np.array(SKIN_BGR[n], np.uint8)
    img = cv2.addWeighted(overlay, 0.45, img, 0.55, 0.0)
    for i, n in enumerate(names):
        sel = (win == i) & (strength > 0.15)
        if sel.sum() < 30:
            continue
        ys, xs = np.nonzero(sel)
        c = (int(xs.mean()), int(ys.mean()))
        cv2.putText(img, n, c, cv2.FONT_HERSHEY_SIMPLEX, 0.34, (0, 0, 0), 2, cv2.LINE_AA)
        cv2.putText(img, n, c, cv2.FONT_HERSHEY_SIMPLEX, 0.34, (255, 255, 255), 1, cv2.LINE_AA)
    return img


def draw_cell(row: dict, pack: dict, cell_h: int = 640) -> np.ndarray:
    bgr_u8 = np.clip(pack["bgr"] * 255.0 + 0.5, 0, 255).astype(np.uint8)
    k = cell_h / bgr_u8.shape[0]
    a = _panel_features(bgr_u8, pack["face"], pack["bnd"], k)
    b = _panel_skin(bgr_u8, pack["mc"], k)
    cell = np.hstack([a, b])
    bar = np.zeros((26, cell.shape[1], 3), np.uint8)
    tag = {"ĐẠT": "DAT", "KHẢ NGHI": "KHA NGHI", "HỎNG": "HONG"}[row["trang_thai"]]
    color = {"ĐẠT": (80, 220, 80), "KHẢ NGHI": (0, 200, 255), "HỎNG": (60, 60, 230)}[
        row["trang_thai"]]
    txt = (f"{row['anh']}  [{tag}]  yaw={row.get('yaw', 0):+.0f}  "
           f"vung {row.get('vung_dat', 0)}/{row.get('vung_tong', 0)}")
    cv2.putText(bar, txt, (6, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.46, color, 1, cv2.LINE_AA)
    return np.vstack([bar, cell])


def contact_sheets(cells: list[np.ndarray], out_dir: Path, per_sheet: int = 10) -> list[Path]:
    paths = []
    for si in range(0, len(cells), per_sheet):
        chunk = cells[si:si + per_sheet]
        wmax = max(c.shape[1] for c in chunk)
        chunk = [cv2.copyMakeBorder(c, 0, 0, 0, wmax - c.shape[1], cv2.BORDER_CONSTANT)
                 for c in chunk]
        rows = [np.hstack(chunk[i:i + 2]) if len(chunk[i:i + 2]) == 2
                else np.hstack([chunk[i], np.zeros_like(chunk[i])])
                for i in range(0, len(chunk), 2)]
        wmax2 = max(r.shape[1] for r in rows)
        rows = [cv2.copyMakeBorder(r, 0, 0, 0, wmax2 - r.shape[1], cv2.BORDER_CONSTANT)
                for r in rows]
        sheet = np.vstack(rows)
        p = out_dir / f"contact_sheet_{si // per_sheet + 1:02d}.png"
        cv2.imwrite(str(p), sheet, [cv2.IMWRITE_PNG_COMPRESSION, 6])
        paths.append(p)
    return paths


# --------------------------------------------------------------------------------------
# Báo cáo
# --------------------------------------------------------------------------------------

def write_markdown(rows: list[dict], out: Path, sheets: list[Path], sample: Path | None):
    lines = [
        "# Audit bản đồ vùng mặt (`faceregions`)", "",
        f"- Thư mục: mỗi hàng một ảnh · {len(rows)} ảnh · "
        f"ĐẠT {sum(1 for r in rows if r['trang_thai'] == 'ĐẠT')} · "
        f"KHẢ NGHI {sum(1 for r in rows if r['trang_thai'] == 'KHẢ NGHI')} · "
        f"HỎNG {sum(1 for r in rows if r['trang_thai'] == 'HỎNG')}",
        f"- Contact sheet: {', '.join(p.name for p in sheets)}",
        f"- Payload UI mẫu: {sample.name if sample else '(không có)'}", "",
        "| Ảnh | KQ | yaw° | mesh p95 (IPD) | boundary vis/conf/trust | vùng đạt |"
        " gương du max | Lý do / ghi chú |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for r in rows:
        note = "; ".join(r.get("ly_do", []) + r.get("ghi_chu", [])) or "—"
        lines.append(
            f"| {r['anh']} | {r['trang_thai']} | {r.get('yaw', 0):+.1f} "
            f"| {r.get('mesh_p95_ipd', float('nan')):.4f} "
            f"| {r.get('boundary_visible', 0):.2f}/{r.get('boundary_conf', 0):.2f}"
            f"/{r.get('boundary_trusted', 0):.2f} "
            f"| {r.get('vung_dat', 0)}/{r.get('vung_tong', 0)} "
            f"| {r.get('guong_du_max', 0):.3f} | {note} |")
    (out / "audit.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    ap.add_argument("--dir", default=str(DEFAULT_DIR), help="thư mục ảnh")
    ap.add_argument("--pattern", default="*", help="glob tên file, vd 'demo_train_*'")
    ap.add_argument("--out", default=str(DEFAULT_OUT), help="thư mục xuất")
    ap.add_argument("--engine", default=ENGINE_URL)
    ap.add_argument("--max-size", type=int, default=1600)
    ap.add_argument("--limit", type=int, default=0, help="chỉ chạy N ảnh đầu (0 = tất cả)")
    ns = ap.parse_args()

    src_dir = Path(ns.dir)
    exts = {".jpg", ".jpeg", ".png", ".heic", ".heif", ".tif", ".tiff", ".webp"}
    files = sorted((p for p in src_dir.glob(ns.pattern)
                    if p.is_file() and p.suffix.lower() in exts),
                   key=lambda p: p.name)
    if ns.limit:
        files = files[:ns.limit]
    if not files:
        print(f"Không có ảnh khớp {ns.pattern!r} trong {src_dir}")
        return 1

    out = Path(ns.out)
    out.mkdir(parents=True, exist_ok=True)

    rows, cells = [], []
    sample_written: Path | None = None
    frontal_best: tuple[float, dict, dict] | None = None
    for i, f in enumerate(files, 1):
        try:
            row, pack = audit_image(f, ns.engine, ns.max_size)
        except Exception as exc:  # noqa: BLE001 — một ảnh hỏng không được giết cả audit
            row, pack = {"anh": f.name, "trang_thai": "HỎNG",
                         "ly_do": [f"{type(exc).__name__}: {exc}"]}, None
        rows.append(row)
        print(f"[{i:>3}/{len(files)}] {row['trang_thai']:<9} {f.name} "
              f"({'; '.join(row.get('ly_do', [])) or 'sạch'})", flush=True)
        if pack is not None:
            cells.append(draw_cell(row, pack))
            # Payload UI mẫu: đúng ảnh ưu tiên, không có thì ảnh trực diện nhất.
            if f.name == UI_SAMPLE_PREFER or frontal_best is None or (
                    abs(row.get("yaw", 99)) < frontal_best[0]):
                frontal_best = (0.0 if f.name == UI_SAMPLE_PREFER
                                else abs(row.get("yaw", 99)), row, pack)

    if frontal_best is not None:
        _, row, pack = frontal_best
        pay = faceregions.payload(pack["face"], pack["bgr"].shape[:2], boundary_xy=pack["bnd"])
        pay["anh"] = row["anh"]
        pay["w"], pay["h"] = int(pack["bgr"].shape[1]), int(pack["bgr"].shape[0])
        sample_written = out / "regions_ui_sample.json"
        sample_written.write_text(json.dumps(pay, ensure_ascii=False, indent=1),
                                  encoding="utf-8")

    sheets = contact_sheets(cells, out)
    write_markdown(rows, out, sheets, sample_written)
    (out / "audit.json").write_text(
        json.dumps(rows, ensure_ascii=False, indent=1, default=float), encoding="utf-8")

    n_dat = sum(1 for r in rows if r["trang_thai"] == "ĐẠT")
    n_nghi = sum(1 for r in rows if r["trang_thai"] == "KHẢ NGHI")
    n_hong = sum(1 for r in rows if r["trang_thai"] == "HỎNG")
    print(f"\nĐẠT {n_dat} · KHẢ NGHI {n_nghi} · HỎNG {n_hong} / {len(rows)} ảnh")
    print(f"Hồ sơ: {out}")
    return 0 if n_hong == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
