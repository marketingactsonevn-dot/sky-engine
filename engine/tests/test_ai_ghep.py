#!/usr/bin/env python3
"""
HM-AI-09 — TAB AI «THAY VÙNG TÔ» Ở KHỔ GỐC: hộp quanh mặt nạ + ghép về khổ gốc (`retouch/ai_ghep.py`).

    engine/.venv/bin/python -m pytest engine/tests/test_ai_ghep.py -q
    npm run check:ai:ghep                                   (từ app/, kèm phần JS)

SÁU CA:
  1. HỘP — 400 bộ nét ngẫu nhiên trên khung từ 300 px tới 8192×5464: hộp nằm trong ảnh, cạnh ≥ 512 (trừ ảnh
     nhỏ hơn), ≥ bbox × 1,5, chứa trọn vành 16 px quanh bbox (phần còn trong ảnh). Tất định.
     Cộng 400 ca với tối thiểu hạ về 1 px để chính điều kiện vành 16 px chịu tải (ở 512 nó luôn thừa).
  2. NGOÀI MẶT NẠ TRÙNG BIT — 60 ca ngẫu nhiên (khổ, vị trí, edge 512/1024, ảnh sinh là NHIỄU — ca xấu
     nhất): mọi điểm ngoài hộp và ngoài vết mặt nạ (định nghĩa ĐỘC LẬP với mã: mặt nạ khổ làm việc nới
     1 px, phóng kiểu láng giềng gần) giữ nguyên byte; bên trong có điểm đổi (không xanh rỗng).
     ĐỐI CHỨNG DƯƠNG của thước đo: một bản ghép «ngây thơ» (phóng mặt nạ + làm mờ Gauss) phải bị thước
     này bắt rò ra ngoài.
  3. FILE PNG — `ghi_png` đọc lại trùng bit, không để lại `.dang-ghi`, tên mang tiền tố `sky-ai-`.
  4. VÀNH — ảnh sinh = ảnh thật thu nhỏ + lệch màu kiểu VAE (+L, +a, −b) + mờ nhẹ: ΔE00 dải 8 px trong
     mặt nạ so với ảnh thật giảm > 50 % nhờ khớp màu; ĐỐI CHỨNG DƯƠNG (đặc tả): mặt nạ cứng không làm mềm
     ⇒ ΔE vành TĂNG ≥ 10 % so với bản làm mềm. Cộng ca LỆCH MÀU BỀN VỮNG: tóc mảnh bị VAE làm nhoè + nội
     dung sinh loang 12 px ra ngoài mặt nạ ⇒ ước lượng lệch vẫn đúng (sai < 0,6), còn bộ ước lượng «trung
     bình vành gần» của đặc tả sai > 2 L trên cùng dữ liệu.
  5. SÂN TẠM — `duong_san` nhận đúng file `sky-ai-*.png` trong `retouch-ai-<pid>`, từ chối mọi thứ khác
     (tên lạ, thư mục lạ, `..`, không tồn tại, không phải png).
  6. ROUTE THẬT — `ThreadingHTTPServer` trong tiến trình (cổng 0): `POST /ai/hop` → PNG + hộp; app giả dựng
     khung làm việc + mặt nạ như `prepareBoxInput`; `POST /ai/ghep` → PNG khổ gốc trong sân, ngoài mặt
     nạ trùng bit với `tile_frame` (= pixel bản xuất). Cùng các 400: nét rỗng, edge lạ, ảnh ngoài sân.
"""
from __future__ import annotations

import json
import math
import random
import sys
import tempfile
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import cv2
import numpy as np
import pytest

_ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(_ENGINE))
sys.path.insert(0, str(_ENGINE / "server"))

from retouch import ai_ghep  # noqa: E402


# ─────────────────────────────────────────────────────────────────────────────────────────────────
# Dụng cụ: khung làm việc + mặt nạ như APP dựng (`alignPlan` + `imageInputMask`), viết lại ở đây
# ─────────────────────────────────────────────────────────────────────────────────────────────────

def _plan(iw: int, ih: int, edge: int) -> dict:
    """Bản Python của `alignPlan` (`app/src/lib/sdcpp/imageInput.ts`) cho border = 0."""
    al = lambda n: min(edge, max(256, -(-n // 64) * 64))  # noqa: E731
    w, h = al(iw), al(ih)
    return {"width": w, "height": h, "x": (w - iw) // 2, "y": (h - ih) // 2, "imageWidth": iw, "imageHeight": ih}


def _canvas(small: np.ndarray, p: dict) -> np.ndarray:
    return cv2.copyMakeBorder(small, p["y"], p["height"] - p["imageHeight"] - p["y"],
                              p["x"], p["width"] - p["imageWidth"] - p["x"], cv2.BORDER_REFLECT_101)


def _mat_na(p: dict, strokes: list, hop: tuple, W: int, H: int) -> np.ndarray:
    """Mặt nạ khổ làm việc: nét (chuẩn hoá theo khung) → toạ độ hộp → khung làm việc; cọ tròn khử răng cưa."""
    x, y, w, h = hop
    m = np.zeros((p["height"], p["width"]), np.uint8)
    sx, sy = p["imageWidth"] / w, p["imageHeight"] / h
    L = max(W, H)
    for s in strokes:
        pts = s["points"]
        r = max(0.5, s["radius"] * L * max(sx, sy))
        q = [(p["x"] + (pts[k] * W - x) * sx, p["y"] + (pts[k + 1] * H - y) * sy) for k in range(0, len(pts), 2)]
        for a, b in zip(q, q[1:] or q):
            cv2.line(m, (round(a[0] * 16), round(a[1] * 16)), (round(b[0] * 16), round(b[1] * 16)),
                     255 if not s.get("erase") else 0, max(1, round(2 * r)), cv2.LINE_AA, shift=4)
    return m


def _anh(W: int, H: int, seed: int) -> np.ndarray:
    """Ảnh có cấu trúc (dải màu + nhiễu tần thấp + hạt) — không phẳng, để guided/khớp màu có việc làm."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    base = np.stack([60 + 120 * xx / W, 80 + 100 * yy / H, 140 - 60 * xx / W], axis=2)
    low = cv2.resize(rng.normal(0, 18, (max(2, H // 64), max(2, W // 64), 3)).astype(np.float32), (W, H),
                     interpolation=cv2.INTER_CUBIC)
    return np.clip(base + low + rng.normal(0, 4, (H, W, 3)), 0, 255).astype(np.uint8)


def _net_ngau_nhien(rng: random.Random) -> list:
    out = []
    for _ in range(rng.randint(1, 3)):
        cx, cy = rng.uniform(0.02, 0.98), rng.uniform(0.02, 0.98)
        pts = []
        for _ in range(rng.randint(1, 5)):
            pts += [min(1, max(0, cx + rng.uniform(-0.08, 0.08))), min(1, max(0, cy + rng.uniform(-0.08, 0.08)))]
        out.append({"points": pts, "radius": rng.uniform(0.004, 0.05), "enabled": True, "erase": False})
    return out


def _ngoai_doc_lap(mn: np.ndarray, p: dict, w: int, h: int) -> np.ndarray:
    """ĐỊNH NGHĨA «NGOÀI» ĐỘC LẬP VỚI MÃ: mặt nạ khổ làm việc nới 1 px, phóng láng giềng gần, = 0."""
    reg = mn[p["y"]:p["y"] + p["imageHeight"], p["x"]:p["x"] + p["imageWidth"]]
    no = cv2.dilate((reg > 0).astype(np.uint8), np.ones((3, 3), np.uint8))
    return cv2.resize(no, (w, h), interpolation=cv2.INTER_NEAREST) == 0


# ─────────────────────────────────────────────────────────────────────────────────────────────────
# 1 · HỘP
# ─────────────────────────────────────────────────────────────────────────────────────────────────

def test_hop_bat_bien() -> None:
    rng = random.Random(9)
    for i in range(400):
        W, H = rng.choice([(8192, 5464), (5464, 8192), (4000, 3000), (1200, 800), (300, 700), (512, 512)])
        net = _net_ngau_nhien(rng)
        bb = ai_ghep.bbox_net(net, W, H)
        x, y, w, h = ai_ghep.hop_quanh_mat_na(net, W, H)
        assert (x, y, w, h) == ai_ghep.hop_quanh_mat_na(net, W, H), "hộp phải tất định"
        assert 0 <= x and 0 <= y and x + w <= W and y + h <= H, (i, x, y, w, h, W, H)
        assert w >= min(W, 512) and h >= min(H, 512)
        bw, bh = bb[2] - bb[0], bb[3] - bb[1]
        # 1,5 và 512 là SỐ CỦA ĐẶC TẢ, gõ thẳng — đọc từ module thì sửa hằng là sửa luôn phép thử.
        assert w >= min(W, math.floor(bw * 1.5)) and h >= min(H, math.floor(bh * 1.5))
        v = ai_ghep.VANH_BAO_VE
        assert x <= max(0, bb[0] - v) and x + w >= min(W, bb[2] + v), (i, x, w, bb)
        assert y <= max(0, bb[1] - v) and y + h >= min(H, bb[3] + v), (i, y, h, bb)
        iw, ih = ai_ghep.kho_lam_viec(w, h, 1024)
        assert max(iw, ih) <= 1024 and abs(iw / w - ih / h) <= 1 / w + 1 / h
    # Nét tẩy / tắt / hỏng không tạo hộp — cùng hợp đồng `imageInputMask`.
    for hong in ([], [{"points": [.5, .5], "radius": .1, "erase": True}],
                 [{"points": [.5, .5], "radius": .1, "enabled": False}],
                 [{"points": [.5, float("nan")], "radius": .1}], [{"points": [.5], "radius": .1}]):
        with pytest.raises(ai_ghep.LoiGhep):
            ai_ghep.hop_quanh_mat_na(hong, 1000, 800)


def test_hop_vanh_khi_toi_thieu_nho(monkeypatch: pytest.MonkeyPatch) -> None:
    """
    Với `HOP_TOI_THIEU = 512`, vành 16 px không bao giờ là điều kiện chặn (bbox < 68 px thì 512 đã thừa)
    — phép phá «bỏ nới vành» 24/09 vẫn xanh ở ca 1. Hạ tối thiểu xuống 1 để chính điều kiện vành chịu tải:
    nét rất nhỏ (bbox vài px) ⇒ hộp = bbox + 2 × 16 (+ 2), không phải bbox × 1,5.
    """
    monkeypatch.setattr(ai_ghep, "HOP_TOI_THIEU", 1)
    rng = random.Random(16)
    v = ai_ghep.VANH_BAO_VE
    for i in range(400):
        W, H = rng.choice([(4000, 3000), (1200, 800), (300, 700)])
        net = [{"points": [rng.uniform(0, 1), rng.uniform(0, 1)], "radius": rng.uniform(0.0003, 0.003),
                "enabled": True, "erase": False}]
        bb = ai_ghep.bbox_net(net, W, H)
        x, y, w, h = ai_ghep.hop_quanh_mat_na(net, W, H)
        assert 0 <= x and 0 <= y and x + w <= W and y + h <= H, (i, x, y, w, h)
        assert x <= max(0, bb[0] - v) and x + w >= min(W, bb[2] + v), (i, x, w, bb)
        assert y <= max(0, bb[1] - v) and y + h >= min(H, bb[3] + v), (i, y, h, bb)


# ─────────────────────────────────────────────────────────────────────────────────────────────────
# 2 · NGOÀI MẶT NẠ TRÙNG BIT (+ đối chứng dương của thước đo)
# ─────────────────────────────────────────────────────────────────────────────────────────────────

def _mot_ca(rng: random.Random, W: int, H: int, edge: int, frame: np.ndarray):
    net = _net_ngau_nhien(rng)
    x, y, w, h = ai_ghep.hop_quanh_mat_na(net, W, H)
    iw, ih = ai_ghep.kho_lam_viec(w, h, edge)
    p = _plan(iw, ih, edge)
    mn = _mat_na(p, net, (x, y, w, h), W, H)
    sinh = np.random.default_rng(rng.randint(0, 1 << 30)).integers(0, 256, (p["height"], p["width"], 3), np.uint8)
    return net, (x, y, w, h), p, mn, sinh


def test_ngoai_mat_na_trung_bit() -> None:
    rng = random.Random(24)
    tong_doi = 0
    for i in range(60):
        W, H = rng.choice([(2400, 1600), (1600, 2400), (3000, 2000), (900, 700)])
        frame = _anh(W, H, i)
        edge = rng.choice([512, 1024])
        _, (x, y, w, h), p, mn, sinh = _mot_ca(rng, W, H, edge, frame)
        if not (mn > 0).any():
            continue
        out, so = ai_ghep.ghep_ve_kho_goc(frame, {"x": x, "y": y, "w": w, "h": h}, sinh, mn, p)
        assert out.shape == frame.shape and out.dtype == np.uint8
        ngoai = np.ones((H, W), bool)
        ngoai[y:y + h, x:x + w] = _ngoai_doc_lap(mn, p, w, h)
        d = np.abs(out.astype(np.int16) - frame.astype(np.int16)).max(axis=2)
        assert int(d[ngoai].max(initial=0)) == 0, f"ca {i}: ngoài mặt nạ đổi {int(d[ngoai].max())}"
        doi = int((d > 0).sum())
        assert doi > 0, f"ca {i}: không điểm nào đổi — phép thử rỗng"
        tong_doi += doi
    assert tong_doi > 100_000


def test_thuoc_do_bat_duoc_ro() -> None:
    """ĐỐI CHỨNG DƯƠNG: ghép «ngây thơ» (mặt nạ phóng + Gauss) phải rò ra ngoài theo đúng thước ca 2."""
    rng = random.Random(3)
    W, H = 2400, 1600
    frame = _anh(W, H, 1)
    _, (x, y, w, h), p, mn, sinh = _mot_ca(rng, W, H, 512, frame)
    reg = lambda a: a[p["y"]:p["y"] + p["imageHeight"], p["x"]:p["x"] + p["imageWidth"]]  # noqa: E731
    m = cv2.GaussianBlur(cv2.resize(reg(mn), (w, h)).astype(np.float32) / 255, (0, 0), 6)[..., None]
    g = cv2.resize(reg(sinh), (w, h), interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
    ngay_tho = frame.copy()
    ngay_tho[y:y + h, x:x + w] = np.clip(frame[y:y + h, x:x + w] * (1 - m) + g * m + 0.5, 0, 255).astype(np.uint8)
    ngoai = np.ones((H, W), bool)
    ngoai[y:y + h, x:x + w] = _ngoai_doc_lap(mn, p, w, h)
    assert np.abs(ngay_tho.astype(np.int16) - frame)[ngoai].max() > 0, "thước đo mù — không bắt được rò"


# ─────────────────────────────────────────────────────────────────────────────────────────────────
# 3 · FILE PNG
# ─────────────────────────────────────────────────────────────────────────────────────────────────

def test_ghi_png_nguyen_tu() -> None:
    with tempfile.TemporaryDirectory() as d:
        san = Path(d) / "retouch-ai-424242"
        san.mkdir()
        img = _anh(640, 480, 5)
        p = ai_ghep.ghi_png(img, san)
        assert p.parent == san and p.name.startswith("sky-ai-ghep-") and p.suffix == ".png"
        assert np.array_equal(cv2.imread(str(p), cv2.IMREAD_COLOR), img)
        assert [q.name for q in san.iterdir()] == [p.name], "còn file .dang-ghi"
        assert ai_ghep.duong_san(str(p)) == p.resolve()


# ─────────────────────────────────────────────────────────────────────────────────────────────────
# 4 · VÀNH: khớp màu + đối chứng dương mặt nạ cứng
# ─────────────────────────────────────────────────────────────────────────────────────────────────

def _de00_vanh(out: np.ndarray, that: np.ndarray, trong: np.ndarray, rong: int) -> float:
    from skimage.color import deltaE_ciede2000
    d = cv2.distanceTransform(trong.astype(np.uint8), cv2.DIST_L2, 5)
    band = (d > 0) & (d <= rong)
    lab = lambda a: cv2.cvtColor(a.astype(np.float32) / 255, cv2.COLOR_BGR2Lab)  # noqa: E731
    return float(deltaE_ciede2000(lab(out)[band], lab(that)[band]).mean())


def _ca_vanh(W: int = 3000, H: int = 2000, edge: int = 512):
    frame = _anh(W, H, 11)
    net = [{"points": [.47, .5, .53, .52], "radius": .035, "enabled": True, "erase": False}]
    x, y, w, h = ai_ghep.hop_quanh_mat_na(net, W, H)
    iw, ih = ai_ghep.kho_lam_viec(w, h, edge)
    p = _plan(iw, ih, edge)
    nho = cv2.resize(frame[y:y + h, x:x + w], (iw, ih), interpolation=cv2.INTER_AREA)
    lab = cv2.cvtColor(nho.astype(np.float32) / 255, cv2.COLOR_BGR2Lab) + np.float32([4.0, 6.0, -5.0])
    lech = np.clip(cv2.GaussianBlur(cv2.cvtColor(lab, cv2.COLOR_Lab2BGR), (0, 0), 0.8) * 255 + 0.5, 0, 255)
    sinh = _canvas(lech.astype(np.uint8), p)
    mn = _mat_na(p, net, (x, y, w, h), W, H)
    hop = {"x": x, "y": y, "w": w, "h": h}
    trong = cv2.resize((mn[p["y"]:p["y"] + ih, p["x"]:p["x"] + iw] >= 128).astype(np.uint8), (w, h),
                       interpolation=cv2.INTER_NEAREST)
    return frame, hop, sinh, mn, p, trong


def test_vanh_khop_mau_va_doi_chung_mat_na_cung() -> None:
    frame, hop, sinh, mn, p, trong = _ca_vanh()
    that = frame[hop["y"]:hop["y"] + hop["h"], hop["x"]:hop["x"] + hop["w"]]
    kq = {}
    for ten, kw in (("day_du", {}), ("khong_khop_mau", {"khop_mau": False}),
                    ("cung", {"lam_mem": False, "khop_mau": False})):
        out, so = ai_ghep.ghep_hop(that, sinh, mn, p, **kw)
        kq[ten] = _de00_vanh(out, that, trong, 8)
    print("ΔE00 vành 8 px (so ảnh thật):", {k: round(v, 3) for k, v in kq.items()})
    assert kq["day_du"] < 0.5 * kq["khong_khop_mau"], kq
    # Đối chứng dương của đặc tả: bỏ làm mềm (mặt nạ cứng) thì ΔE vành phải TĂNG — rõ rệt (≥ 10 %), không
    # phải vài phần nghìn: phép phá «gỡ dốc + guided» (24/09) cho tỉ số 1,003, bản thật 1,27.
    assert kq["cung"] > 1.1 * kq["khong_khop_mau"], kq


def test_lech_mau_ben_vung_truoc_toc_manh_va_vet_loang() -> None:
    """
    Hai thứ đo được trên ảnh thật 24/09 làm hỏng «trung bình vành gần» (đặc tả): (1) sợi tóc mảnh ảnh gốc
    có mà ảnh sinh mất ⇒ trung bình lệch SAI DẤU; (2) `sd-cli` vẽ loang ra ngoài mặt nạ ⇒ vành gần là nội
    dung mới. Ảnh giả dựng đúng hai thứ ấy + lệch màu VAE biết trước; `deltaLab` phải ≈ −lệch (sai < 0,6
    mỗi kênh). ĐỐI CHỨNG: bộ ước lượng cũ (trung bình vành 1–4 px) trên CÙNG dữ liệu sai > 2 ở kênh L.
    Phép phá 24/09: vành về 1–4 px ⇒ đỏ; trung vị → trung bình (vành xa) ⇒ đỏ.
    """
    rng = np.random.default_rng(4)
    n = 600
    phong = np.full((n, n, 3), (236, 228, 226), np.uint8)                    # phông sáng hơi tím
    goc = phong.copy()
    for _ in range(260):                                                      # tóc mảnh tối
        x0, y0 = rng.integers(0, n, 2)
        cv2.line(goc, (int(x0), int(y0)), (int(x0 + rng.integers(-80, 80)), int(y0 + rng.integers(40, 160))),
                 (40, 45, 60), 1, cv2.LINE_AA)
    p = _plan(n, n, 1024)
    mn = np.zeros((p["height"], p["width"]), np.uint8)
    cv2.circle(mn, (p["x"] + 300, p["y"] + 300), 90, 255, -1, cv2.LINE_AA)
    lech = np.float32([2.5, -1.2, 3.0])                                       # lệch VAE biết trước
    # VAE làm MẤT sợi tóc mảnh (đo ca A: ảnh sinh sáng hơn đúng ở chỗ có tóc) — không phải làm nhoè: nhoè
    # giữ nguyên khối lượng nên trung bình vẫn đúng, còn mất sợi thì kéo trung bình về phía sáng.
    lab = cv2.cvtColor(phong.astype(np.float32) / 255, cv2.COLOR_BGR2Lab) + lech
    sinh = np.clip(cv2.cvtColor(lab, cv2.COLOR_Lab2BGR) * 255 + 0.5, 0, 255).astype(np.uint8)
    loang = cv2.dilate((mn[p["y"]:p["y"] + n, p["x"]:p["x"] + n] > 0).astype(np.uint8),
                       cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25))) > 0   # loang 12 px
    sinh[loang] = (150, 160, 170)                                             # nội dung mới, loang ra ngoài
    _, so = ai_ghep.ghep_hop(goc, _canvas(sinh, p), mn, p)
    sai = np.abs(np.float32(so["deltaLab"]) + lech)
    assert (sai < 0.6).all(), (so, lech)
    # Đối chứng: trung bình vành gần 1–4 px (cách của đặc tả ở tỉ lệ 1) trên cùng dữ liệu.
    m = mn[p["y"]:p["y"] + n, p["x"]:p["x"] + n]
    d = cv2.distanceTransform((m <= 0).astype(np.uint8), cv2.DIST_L2, 5)
    v = (d >= 1) & (d <= 4)
    to_lab = lambda a: cv2.cvtColor(a.astype(np.float32) / 255, cv2.COLOR_BGR2Lab)  # noqa: E731
    cu = to_lab(goc)[v].mean(0) - to_lab(sinh)[v].mean(0)
    assert abs(cu[0] + lech[0]) > 2, ("đối chứng mù: bộ ước lượng cũ trúng", cu)


# ─────────────────────────────────────────────────────────────────────────────────────────────────
# 5 · SÂN TẠM
# ─────────────────────────────────────────────────────────────────────────────────────────────────

def test_duong_san() -> None:
    with tempfile.TemporaryDirectory() as d:
        san = Path(d) / "retouch-ai-77"
        la = Path(d) / "khac"
        san.mkdir()
        la.mkdir()
        tot = san / "sky-ai-sinh-1.png"
        cv2.imwrite(str(tot), np.zeros((4, 4, 3), np.uint8))
        assert ai_ghep.duong_san(str(tot)) == tot.resolve()
        for ten in ("anh.png", "sky-ai-x.jpg"):
            (san / ten).write_bytes(b"x")
        (la / "sky-ai-y.png").write_bytes(b"x")
        for hong in (None, "", str(san / "anh.png"), str(san / "sky-ai-x.jpg"), str(la / "sky-ai-y.png"),
                     str(san / ".." / "khac" / "sky-ai-y.png"), str(san / "sky-ai-khong-co.png"), str(san)):
            with pytest.raises(ai_ghep.LoiGhep):
                ai_ghep.duong_san(hong)


# ─────────────────────────────────────────────────────────────────────────────────────────────────
# 6 · ROUTE THẬT
# ─────────────────────────────────────────────────────────────────────────────────────────────────

def _post(port: int, route: str, body: dict) -> tuple[int, bytes, dict]:
    req = urllib.request.Request(f"http://127.0.0.1:{port}{route}", data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, r.read(), dict(r.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read(), dict(e.headers)


def test_route_hop_roi_ghep() -> None:
    from server import service
    from retouch.pipeline import tile_frame
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        with tempfile.TemporaryDirectory() as d:
            nguon = Path(d) / "nguon.jpg"
            W, H = 1800, 1200
            cv2.imwrite(str(nguon), _anh(W, H, 7), [cv2.IMWRITE_JPEG_QUALITY, 95])
            net = [{"points": [.3, .4, .36, .45], "radius": .03, "enabled": True, "erase": False}]
            params: dict = {}
            code, body, hdr = _post(port, "/ai/hop", {"path": str(nguon), "params": params,
                                                      "strokes": net, "edge": 512})
            assert code == 200, body[:300]
            meta = json.loads(hdr["X-Retouch-Meta"])
            nho = cv2.imdecode(np.frombuffer(body, np.uint8), cv2.IMREAD_COLOR)
            assert (meta["frameWidth"], meta["frameHeight"]) == (W, H)
            assert nho.shape[:2] == (meta["imageHeight"], meta["imageWidth"])
            hop = {k: meta[k] for k in ("x", "y", "w", "h")}
            assert (hop["x"], hop["y"], hop["w"], hop["h"]) == ai_ghep.hop_quanh_mat_na(net, W, H)
            p = _plan(meta["imageWidth"], meta["imageHeight"], 512)
            san = Path(d) / "retouch-ai-31337"
            san.mkdir()
            f_sinh, f_mn = san / "sky-ai-sinh-t.png", san / "sky-ai-input-t.png"
            cv2.imwrite(str(f_sinh), 255 - _canvas(nho, p))
            cv2.imwrite(str(f_mn), _mat_na(p, net, tuple(hop.values()), W, H))
            code, body, _ = _post(port, "/ai/ghep", {"path": str(nguon), "params": params, "hop": hop, "plan": p,
                                                     "sinh": str(f_sinh), "matNa": str(f_mn)})
            assert code == 200, body[:300]
            kq = json.loads(body)
            ra = Path(kq["path"])
            assert ra.parent == san.resolve() and ra.name.startswith("sky-ai-ghep-") and ra.suffix == ".png"
            out = cv2.imread(str(ra), cv2.IMREAD_COLOR)
            frame, _, _ = tile_frame(str(nguon), params)
            assert out.shape == frame.shape == (H, W, 3)
            ngoai = np.ones((H, W), bool)
            ngoai[hop["y"]:hop["y"] + hop["h"], hop["x"]:hop["x"] + hop["w"]] = _ngoai_doc_lap(
                cv2.imread(str(f_mn), cv2.IMREAD_GRAYSCALE), p, hop["w"], hop["h"])
            d_ = np.abs(out.astype(np.int16) - frame).max(axis=2)
            assert int(d_[ngoai].max()) == 0 and int((d_ > 0).sum()) > 1000
            # Bốn cửa 400: nét rỗng · edge lạ · ảnh ngoài sân · hộp ngoài khung.
            assert _post(port, "/ai/hop", {"path": str(nguon), "strokes": [], "edge": 512})[0] == 400
            assert _post(port, "/ai/hop", {"path": str(nguon), "strokes": net, "edge": 700})[0] == 400
            assert _post(port, "/ai/ghep", {"path": str(nguon), "hop": hop, "plan": p,
                                            "sinh": str(nguon), "matNa": str(f_mn)})[0] == 400
            assert _post(port, "/ai/ghep", {"path": str(nguon), "params": params, "plan": p,
                                            "hop": {**hop, "x": W}, "sinh": str(f_sinh),
                                            "matNa": str(f_mn)})[0] == 400
    finally:
        httpd.shutdown()
        httpd.server_close()


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
