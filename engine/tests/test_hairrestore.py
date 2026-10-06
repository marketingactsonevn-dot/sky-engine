# -*- coding: utf-8 -*-
"""
GATE «DÒ TÓC & LÔNG MI» + «PHỤC HỒI TÓC» (05/09, feedback R2 §3.1–3.2) — `retouch/hairrestore.py`,
bước `hair` của `pipeline._portrait`, và `POST /hair/masks` (qua `hairrestore.mask_overlay`).

Chín điều được canh, mỗi điều là một cách hỏng CỤ THỂ đã gặp hoặc dễ gặp nhất của bài này:
  1 · HAI NÚM 0 trả về CHÍNH mảng vào — trùng đối tượng, không cấp phát.
  2 · NGOÀI MẶT NẠ KHÔNG ĐỔI MỘT BIT (cảnh tổng hợp, mặt nạ cho sẵn) — Δ = 0 tuyệt đối.
  3 · MƯỢT có làm việc và KHÔNG xoá sợi: nhiễu ngang sợi giảm ≥ 25 % (lõi), biên độ sợi giữ ≥ 60 %;
      và vành quanh mảng da không bị kéo màu da vào (tích chập chuẩn hoá theo alpha).
      Đây là bài quan trọng nhất: bản đầu (ngân hàng 8 hướng) giảm nhiễu 75 % nhưng biên độ sợi
      còn 5 % — «mượt» bằng cách xoá tóc, và không gate nào đỏ nếu chỉ đo nhiễu.
  4 · DÀY lấp da đầu lộ về màu tóc (tóc sẫm) — và TỰ TẮT khi tóc gần màu da (tóc vàng nhạt): đối
      chứng âm của cổng `FILL_SEP_LAB`, ca ffhq/41004 đã bị nhuộm cả mái trước khi có cổng này.
  5 · HAI KHỔ (IPD 200 vs 100): Δ tương quan ≥ 0,9 — bất biến preview = export của lưới IPD.
  6 · ĐƯỜNG PIPELINE THẬT (`render_preview`, ảnh corpus): pixel đổi tập trung trong mặt nạ tóc
      hiệu dụng.
  7 · `mask_overlay` trên ảnh thật: PNG RGBA đúng khổ, diện tích tóc trong khoảng hợp lý, lớp mi
      có đủ hai mắt khi có model, lớp tóc con trả số đếm — và ảnh KHÔNG MẶT trả PNG trong suốt.
  8 · `trang_thai()` khai đủ khoá mà `GET /hair` và panel đọc.
  9 · Sổ đăng ký: nhóm `hair_detection` ACTIVE và engine «Phục hồi tóc» trỏ tới module CÓ THẬT.
 10 · MEMO bước tóc (25/09 sau 2.9): trùng bit ở khung nét, vùng phụ thuộc của phép mượt đủ rộng, dùng lại gần đúng
      chỉ ở khung tạm của phiên nháp — xem `bai_memo`.
Kèm bài SỐ ĐO (ms ở 1600 px) để báo cáo có con số.

Ảnh lấy từ `bench/corpus` sẵn có (KHÔNG tải ảnh mới). Thiếu ảnh ⇒ in BỎ QUA cho các bài cần ảnh
thật, các bài tổng hợp vẫn chạy — cùng lệ `test_face_restore.py`.

Chạy:  engine/.venv/bin/python tests/test_hairrestore.py   (~20 s)
"""
from __future__ import annotations

import base64
import sys
import time
import types
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import hairrestore as hr          # noqa: E402

_CORPUS = Path(__file__).resolve().parents[1] / "bench" / "corpus" / "images"
#: Một mặt, IPD 256, tóc phủ ~35 % khung — đủ tóc để đo, đủ nhỏ để chạy nhanh.
MOT_MAT = _CORPUS / "ffhq" / "00293.png"
#: Ảnh tổng hợp KHÔNG MẶT — bài «PNG trong suốt» của overlay (tự dựng, không cần file).

OK = 0
HONG = 0


def ket(ten: str, dat: bool, chi_tiet: str = "") -> None:
    global OK, HONG
    if dat:
        OK += 1
        print(f"  ✓ {ten}" + (f" — {chi_tiet}" if chi_tiet else ""))
    else:
        HONG += 1
        print(f"  ✗ {ten}" + (f" — {chi_tiet}" if chi_tiet else ""))


def bo_qua(ten: str, vi_sao: str) -> None:
    print(f"  · BỎ QUA {ten} — {vi_sao}")


class _P:
    def __init__(self, smooth: float = 0.0, fullness: float = 0.0) -> None:
        self.smooth, self.fullness = smooth, fullness


def _canh(n: int = 640, ipd: float = 200.0, hair_bgr=(0.10, 0.14, 0.20), seed: int = 7):
    """Khối tóc ellipse có sợi hướng 75° + nhiễu đẳng hướng + một mảng da đầu lộ + một «mặt» da."""
    rng = np.random.default_rng(seed)
    phi = np.radians(75.0)
    img = np.full((n, n, 3), (0.62, 0.72, 0.82), np.float32)
    hair = np.zeros((n, n), np.float32)
    cv2.ellipse(hair, (n // 2, int(n * 0.47)), (int(n * 0.31), int(n * 0.375)), 0, 0, 360, 1.0, -1)
    hair = cv2.GaussianBlur(hair, (0, 0), 6)
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    u = -np.sin(phi) * xx + np.cos(phi) * yy
    strand = (0.5 + 0.5 * np.sin(2 * np.pi * u / 6.0)).astype(np.float32)
    noise = cv2.GaussianBlur(rng.normal(0, 1, (n, n)).astype(np.float32), (0, 0), 1.2)
    base = np.array(hair_bgr, np.float32)
    rgb = base[None, None] * (0.7 + 0.5 * strand[..., None]) + 0.06 * noise[..., None]
    img = img * (1 - hair[..., None]) + np.clip(rgb, 0, 1) * hair[..., None]
    gap = np.zeros((n, n), np.float32)
    cv2.ellipse(gap, (n // 2, int(n * 0.31)), (int(n * 0.047), int(n * 0.094)), 75, 0, 360, 1.0, -1)
    gap = cv2.GaussianBlur(gap, (0, 0), 3)
    skin_col = np.array((0.55, 0.66, 0.84), np.float32)
    img = img * (1 - gap[..., None]) + skin_col[None, None] * gap[..., None]
    skin = np.zeros((n, n), np.float32)
    skin[int(n * 0.78):int(n * 0.94), int(n * 0.39):int(n * 0.62)] = 1.0
    img[skin > 0.5] = skin_col
    img = np.clip(img, 0, 1).astype(np.float32)
    faces = [types.SimpleNamespace(ipd=ipd)]
    return img, hair, gap, skin, faces, strand, base, skin_col


def _nhieu_ngang(x: np.ndarray, m: np.ndarray, strand: np.ndarray) -> tuple[float, float]:
    """
    (độ lệch chuẩn NHIỄU ngang sợi, BIÊN ĐỘ sợi) trong lõi tóc — tách bằng hồi quy lên chính mẫu
    sợi đã dựng (cảnh tổng hợp biết trước sợi nằm đâu). VÌ SAO KHÔNG đo bằng «trừ thành phần dọc
    φ» như bản đầu: một blur dị hướng σ ngang 1 px còn để lọt 42 % biên độ sợi chu kỳ 6 px vào
    phần dư, nên «nhiễu» đo được thật ra là sợi — và một bộ lọc XOÁ sợi lại được chấm «giảm
    nhiễu 75 %». Thước đo sai theo đúng chiều nguy hiểm nhất.
    """
    L = hr._luma(x)
    hp = L - cv2.GaussianBlur(L, (0, 0), 3.2)
    s0 = strand[m] - float(strand[m].mean())
    h0 = hp[m] - float(hp[m].mean())
    beta = float(np.dot(h0, s0) / max(float(np.dot(s0, s0)), 1e-9))
    return float((h0 - beta * s0).std()), beta


def bai_tong_hop() -> None:
    print("\n[1–5] cảnh tổng hợp")
    img, hair, gap, skin, faces, strand, base, skin_col = _canh()

    same = hr.restore(img, faces, _P(0, 0), None, alpha=hair)
    ket("1 · hai núm 0 ⇒ trả CHÍNH mảng vào", same is img)

    t0 = time.perf_counter()
    out = hr.restore(img, faces, _P(100, 100), None, alpha=hair, skin_masks=[skin])
    ms = (time.perf_counter() - t0) * 1000
    d = np.abs(out - img).max(axis=2)
    ngoai = d[hair <= hr.MASK_FLOOR]
    ket("2 · ngoài mặt nạ Δ = 0 tuyệt đối", float(ngoai.max()) == 0.0,
        f"maxΔ ngoài {ngoai.max():.6f} · {(d[hair > 0.5] > 1 / 255).mean() * 100:.0f}% px trong mặt nạ đổi · {ms:.0f} ms @640²")

    out_s = hr.restore(img, faces, _P(100, 0), None, alpha=hair)
    # LÕI = cách mảng da và mép mặt nạ hơn tầm với của đường (3σ dọc ≈ 29 px trên lưới). Trong
    # tầm ấy phần dư của thước đo còn chứa hiệu ứng mép (không phải nhiễu, cũng không phải sợi)
    # và che mất con số thật: đo cả vùng cho −11 %, lõi cho −40 %. Phần mép được canh RIÊNG ở 3b.
    reach = int(np.ceil(hr.LINE_REACH * hr.SIGMA_ALONG * hr.WORK_IPD)) + 1
    d_gap = cv2.distanceTransform((gap < 0.01).astype(np.uint8), cv2.DIST_L2, 5)
    d_edge = cv2.distanceTransform((hair >= 0.999).astype(np.uint8), cv2.DIST_L2, 5)
    loi = (hair >= 0.999) & (gap < 0.01) & (skin < 0.5) & (d_gap > reach) & (d_edge > reach)
    n0, a0 = _nhieu_ngang(img, loi, strand)
    n1, a1 = _nhieu_ngang(out_s, loi, strand)
    giam = 1 - n1 / max(n0, 1e-9)
    giu = a1 / max(a0, 1e-9)
    ket("3a · mượt (lõi): nhiễu ngang sợi giảm ≥ 25 % VÀ biên độ sợi giữ ≥ 60 %", giam >= 0.25 and giu >= 0.60,
        f"nhiễu {n0:.4f}→{n1:.4f} (−{giam * 100:.0f}%) · biên độ sợi {a0:.4f}→{a1:.4f} ({giu * 100:.0f}%) · n={int(loi.sum())}")
    # Vành 5 px..tầm với quanh mảng da: đường dọc sợi KHÔNG được kéo màu da vào tóc — trung bình
    # ΔL trong vành phải gần 0 (đo 0,11/255 sau khi tích chập chuẩn hoá theo alpha).
    vanh = (d_gap > 5) & (d_gap <= reach) & (hair >= 0.999) & (skin < 0.5)
    dL = (hr._luma(out_s) - hr._luma(img))[vanh] * 255.0
    ket("3b · vành quanh mảng da: không kéo màu da vào tóc (|ΔL TB| < 1/255)", abs(float(dL.mean())) < 1.0,
        f"ΔL TB {float(dL.mean()):+.2f}/255 · p95 |ΔL| {float(np.percentile(np.abs(dL), 95)):.1f}/255")

    gm = gap > 0.6
    toi_da_truoc = np.linalg.norm(img[gm] - skin_col, axis=1).mean()
    toi_da_sau = np.linalg.norm(out[gm] - skin_col, axis=1).mean()
    toi_toc_truoc = np.linalg.norm(img[gm] - base * 0.95, axis=1).mean()
    toi_toc_sau = np.linalg.norm(out[gm] - base * 0.95, axis=1).mean()
    ket("4a · dày: da đầu lộ rời màu da, về gần màu tóc (tóc sẫm)",
        toi_da_sau > toi_da_truoc * 5 and toi_toc_sau < toi_toc_truoc * 0.5,
        f"cách da {toi_da_truoc:.3f}→{toi_da_sau:.3f} · cách tóc {toi_toc_truoc:.3f}→{toi_toc_sau:.3f}")

    # Đối chứng âm: tóc GẦN MÀU DA (vàng nhạt) ⇒ phép lấp phải tự tắt (cổng FILL_SEP_LAB).
    img2, hair2, gap2, skin2, faces2, _, _, _ = _canh(hair_bgr=(0.50, 0.63, 0.80))
    out2 = hr.restore(img2, faces2, _P(0, 100), None, alpha=hair2, skin_masks=[skin2])
    d2 = np.abs(out2 - img2).max(axis=2)
    ket("4b · đối chứng âm: tóc gần màu da ⇒ phần dày TỰ TẮT", float(d2.max()) < 2 / 255,
        f"maxΔ {d2.max() * 255:.2f}/255")

    small = cv2.resize(img, (320, 320), interpolation=cv2.INTER_AREA)
    hs = cv2.resize(hair, (320, 320), interpolation=cv2.INTER_AREA)
    ss = cv2.resize(skin, (320, 320), interpolation=cv2.INTER_AREA)
    outs = hr.restore(small, [types.SimpleNamespace(ipd=100.0)], _P(100, 100), None, alpha=hs, skin_masks=[ss])
    d_big = cv2.resize(out - img, (320, 320), interpolation=cv2.INTER_AREA)
    d_small = outs - small
    m = hs > 0.5
    corr = float(np.corrcoef(d_big[m].ravel(), d_small[m].ravel())[0, 1])
    ket("5 · hai khổ (IPD 200 vs 100): Δ tương quan ≥ 0,9", corr >= 0.9, f"r = {corr:.3f}")


def bai_pipeline() -> None:
    print("\n[6] đường pipeline thật — render_preview")
    if not MOT_MAT.exists():
        bo_qua("6", f"thiếu {MOT_MAT}")
        return
    from retouch import makeup, pipeline

    def dec(b: bytes) -> np.ndarray:
        return cv2.imdecode(np.frombuffer(b, np.uint8), cv2.IMREAD_COLOR)

    pr = {"hair_restore": {"smooth": 100, "fullness": 100}}
    pipeline.render_preview(MOT_MAT, {}, 1600)                      # làm ấm phiên
    j0, _ = pipeline.render_preview(MOT_MAT, {}, 1600)
    t0 = time.perf_counter()
    j1, _ = pipeline.render_preview(MOT_MAT, pr, 1600)
    ms = (time.perf_counter() - t0) * 1000
    a0, a1 = dec(j0).astype(np.int16), dec(j1).astype(np.int16)
    d = np.abs(a1 - a0).max(axis=2)
    s = pipeline.session_for(MOT_MAT, 1600)
    try:
        ipd = float(s.faces[0].ipd)
        alpha = makeup.hair_alpha(s.bgr, ipd, s.t, s._frame_cache)
        skins = []
        for i in range(len(s.faces)):
            fs = np.zeros(s.bgr.shape[:2], np.float32)
            ys, xs = s.boxes[i]
            fs[ys, xs] = np.asarray(s.caches[i].skin, np.float32)
            skins.append(fs)
        alpha = hr.effective_alpha(alpha, skins)
    finally:
        s.unpin()
    if alpha.shape != d.shape:
        alpha = cv2.resize(alpha, (d.shape[1], d.shape[0]), interpolation=cv2.INTER_LINEAR)
    # Mặt nạ nới 0,03 IPD: JPEG ring quanh mép vài pixel là của bộ mã hoá, không phải của engine.
    inside = cv2.dilate((alpha > hr.MASK_FLOOR).astype(np.uint8),
                        np.ones((int(0.03 * ipd) | 1,) * 2, np.uint8)) > 0
    # Ngưỡng 2/255: bước này cố ý nhẹ tay (|Δ| trung bình ~2–3/255 ở 1600 px) — 6/255 là ngưỡng
    # của một phép nặng hơn và làm bài này mù. Ngoài mặt nạ chỉ còn ring JPEG quanh mép (< 0,5 %).
    trong = float((d[inside] > 2).mean() * 100)
    ngoai = float((d[~inside] > 2).mean() * 100)
    ket("6a · pixel đổi (>2/255) tập trung TRONG mặt nạ tóc hiệu dụng", trong > 10.0 and ngoai < 0.5,
        f"trong {trong:.1f}% · ngoài {ngoai:.3f}% · render bật {ms:.0f} ms")


def bai_overlay() -> None:
    print("\n[7] mask_overlay — ba mặt nạ tô màu sẵn")
    from retouch import mascara

    if not MOT_MAT.exists():
        bo_qua("7 (ảnh thật)", f"thiếu {MOT_MAT}")
    else:
        t0 = time.perf_counter()
        ov = hr.mask_overlay(MOT_MAT, {}, 1600)
        ms = (time.perf_counter() - t0) * 1000
        png = cv2.imdecode(np.frombuffer(base64.b64decode(ov["png"]), np.uint8), cv2.IMREAD_UNCHANGED)
        ket("7a · PNG RGBA đúng khổ ảnh render",
            png is not None and png.ndim == 3 and png.shape[2] == 4 and png.shape[:2] == (ov["h"], ov["w"]),
            f"{ov['w']}×{ov['h']} · {ms:.0f} ms (engine {ov.get('ms')} ms)")
        hairL = ov["layers"].get("hair", {})
        ket("7b · lớp tóc: ok, diện tích 2–70 % khung", bool(hairL.get("ok")) and 0.02 <= float(hairL.get("area", 0)) <= 0.70,
            f"area {hairL.get('area')}")
        lash = ov["layers"].get("lash", {})
        if mascara.available():
            ket("7c · lớp mi: đủ hai mắt khi có model", bool(lash.get("ok")) and int(lash.get("eyes", 0)) == 2,
                f"eyes {lash.get('eyes')} · area {lash.get('area')}")
        else:
            ket("7c · lớp mi: thiếu model ⇒ ok=false kèm lý do", lash.get("ok") is False and lash.get("reason") == "model",
                str(lash))
        stray = ov["layers"].get("stray", {})
        ket("7d · lớp tóc con: trả số đếm nguyên ≥ 0", bool(stray.get("ok")) and isinstance(stray.get("count"), int) and stray["count"] >= 0,
            f"count {stray.get('count')} · area {stray.get('area')}")
        # Lớp hair trong PNG phải KHÔNG phủ vùng mặt: alpha PNG ở tâm hai mắt ≈ 0 (mặt nạ trừ da).
        from retouch import pipeline
        s = pipeline.session_for(MOT_MAT, 1600)
        try:
            f = s.faces[0]
            c = ((np.asarray(f.eye_l) + np.asarray(f.eye_r)) * 0.5).astype(int)
        finally:
            s.unpin()
        a_mat = int(png[c[1], c[0], 3])
        ket("7e · PNG không tô lên giữa hai mắt (mặt nạ tóc đã trừ da mặt)", a_mat < 40, f"alpha {a_mat}")

    # Ảnh KHÔNG MẶT (tự dựng, ghi tạm) ⇒ PNG trong suốt, không ném.
    import tempfile
    tmp = Path(tempfile.gettempdir()) / "sky_hairrestore_khong_mat.png"
    cv2.imwrite(str(tmp), np.full((480, 640, 3), 128, np.uint8))
    try:
        ov0 = hr.mask_overlay(tmp, {}, 800)
        png0 = cv2.imdecode(np.frombuffer(base64.b64decode(ov0["png"]), np.uint8), cv2.IMREAD_UNCHANGED)
        ket("7f · ảnh không mặt ⇒ PNG trong suốt, faces = 0", ov0["faces"] == 0 and int(png0[..., 3].max()) == 0)
    finally:
        try:
            tmp.unlink()
        except OSError:
            pass


def bai_trang_thai_va_so() -> None:
    print("\n[8–9] trạng thái + sổ đăng ký")
    tt = hr.trang_thai()
    can = {"sanSang", "phanVung", "phanVungFile", "longMi", "longMiFile", "thieu", "luoiIpd"}
    ket("8 · trang_thai() đủ khoá cho GET /hair", can <= set(tt), ", ".join(sorted(can - set(tt))) or "đủ")

    from retouch import registry as R
    g = next((g for g in R.REGISTRY if g.id == "hair_detection"), None)
    e = next((e for e in (g.engines if g else ()) if e.name == "Phục hồi tóc"), None)
    mod = (Path(__file__).resolve().parents[1] / e.module) if e else None
    ket("9 · sổ: nhóm hair_detection ACTIVE, «Phục hồi tóc» ACTIVE trỏ module có thật",
        g is not None and g.status == R.ACTIVE and e is not None and e.status == R.ACTIVE
        and mod is not None and mod.is_file(),
        f"{g.status if g else '—'} · {e.module if e else '—'}")


def bai_memo() -> None:
    """
    10 · MEMO của bước tóc (25/09 sau 2.9 — kéo son trên công thức thật tốn ~130 ms ở bước này mỗi khung tạm):
      a · lấp trùng-bit: đầu vào y hệt ⇒ không Gaussian σ lớn nào chạy lại, đầu ra trùng từng bit;
      b · đổi pixel NGOÀI vùng phụ thuộc của phép mượt (mảng «mặt» da) ⇒ phép mượt dùng lại, đầu ra vẫn TRÙNG BIT
          với lượt tính mới hoàn toàn (không cache) — nếu vùng phụ thuộc khai hụt, phép này đỏ;
      c · đổi pixel TRONG tóc ⇒ tính lại, trùng bit với lượt tính mới;
      d · cờ khung TẠM: lệch nhỏ ⇒ dùng lại gần đúng (sai số ≤ 2/255); KHÔNG cờ ⇒ luôn trùng bit;
      e · phiên NHÁP mang cờ khung tạm, phiên thường không;
      f · khung TẠM tính hai Gaussian phép lấp ở ¼ lưới, lệch khung nét ≤ 1/255; khung nét trùng bit phép gốc.
    """
    print("\n[10] memo bước tóc — trùng bit ở khung nét, dùng lại gần đúng chỉ ở khung tạm")
    img, hair, gap, skin, faces, strand, base, skin_col = _canh()
    P = _P(60, 80)
    lon = []
    goc_gauss = hr._gauss

    def dem_gauss(x, sigma):
        if sigma >= 20:
            lon.append(sigma)
        return goc_gauss(x, sigma)

    hr._gauss = dem_gauss
    try:
        cache: dict = {}
        o1 = hr.restore(img, faces, P, None, alpha=hair, skin_masks=[skin], src=img, cache=cache)
        lon.clear()
        o2 = hr.restore(img, faces, P, None, alpha=hair, skin_masks=[skin], src=img, cache=cache)
        ket("10a · đầu vào y hệt ⇒ không Gaussian σ lớn nào, đầu ra trùng bit", not lon and np.array_equal(o1, o2),
            f"σ lớn chạy lại {lon}")

        # b · đổi màu mảng «mặt» (da ngoài tóc, trong ROI) — da tham chiếu đổi ⇒ phép lấp tính lại; phép mượt dùng lại.
        # `src` = ảnh gốc CỐ ĐỊNH như pipeline truyền (trường hướng memo theo ROI dựng từ nó). Lưới làm việc 1:1 ở IPD 200
        # (< WORK_IPD) nên vùng phụ thuộc tính trên mặt nạ hiệu dụng khổ khung trùng toạ độ với bản trong ROI.
        img_b = img.copy()
        phu = hr._vung_phu_muot(np.clip(hr.effective_alpha(hair, [skin]), 0, 1).astype(np.float32), {})
        m = (skin > 0.5) & ~phu
        img_b[m] = np.clip(img_b[m] * np.float32(0.93), 0, 1)
        ket("10b · (dàn cảnh) đổi ≥ 500 px da, tất cả NGOÀI vùng phụ thuộc của phép mượt", int(m.sum()) >= 500 and not bool((m & phu).any()),
            f"{int(m.sum())} px")
        ob = hr.restore(img_b, faces, P, None, alpha=hair, skin_masks=[skin], src=img, cache=cache)
        ob_moi = hr.restore(img_b, faces, P, None, alpha=hair, skin_masks=[skin], src=img, cache=None)
        ket("10b · đổi da ngoài tóc ⇒ đầu ra TRÙNG BIT lượt tính mới (vùng phụ thuộc đủ rộng)", np.array_equal(ob, ob_moi),
            f"max|Δ| {float(np.abs(ob - ob_moi).max()):.2e}")

        # c · đổi pixel TRONG tóc (một vệt ngang lõi tóc) ⇒ tính lại, vẫn trùng bit với lượt tính mới.
        img_c = img_b.copy()
        y0, x0 = int(img.shape[0] * 0.47), int(img.shape[1] * 0.5)
        img_c[y0 - 3:y0 + 3, x0 - 40:x0 + 40] *= np.float32(0.9)
        oc = hr.restore(img_c, faces, P, None, alpha=hair, skin_masks=[skin], src=img, cache=cache)
        oc_moi = hr.restore(img_c, faces, P, None, alpha=hair, skin_masks=[skin], src=img, cache=None)
        ket("10c · đổi pixel trong tóc ⇒ tính lại, trùng bit lượt tính mới", np.array_equal(oc, oc_moi) and not np.array_equal(oc, ob),
            f"max|Δ| {float(np.abs(oc - oc_moi).max()):.2e}")

        # d · cờ khung TẠM — mức hàm `_gauss_lap` (cảnh tổng hợp có da tham chiếu «bậc thang»: cú đổi da hoặc không nhích
        #     trung vị, hoặc nhích quá ngưỡng — không dựng được lệch trung gian ở mức `restore`).
        rng = np.random.default_rng(3)
        w0 = cv2.GaussianBlur(rng.random((180, 160)).astype(np.float32), (0, 0), 4)
        bw0 = np.dstack([w0 * 0.3, w0 * 0.4, w0 * 0.5]).astype(np.float32)
        tau = hr.LAP_TAM_DUNG_SAI
        mm: dict = {}
        n0, d0 = hr._gauss_lap(w0, bw0, 38.4, mm, True)
        w1, bw1 = w0 + np.float32(0.4 * tau), bw0 + np.float32(0.4 * tau)
        n1, d1 = hr._gauss_lap(w1, bw1, 38.4, mm, True)
        n1_moi, d1_moi = hr._gauss_lap(w1, bw1, 38.4, None)
        sai = float(np.abs(n1 / np.maximum(d1, 1e-4) - n1_moi / np.maximum(d1_moi, 1e-4)).max())
        ket("10d · khung TẠM: lệch 0,4·ngưỡng ⇒ dùng lại đúng mảng cũ; màu lấp (num/den) sai ≤ 2/255", n1 is n0 and d1 is d0 and sai <= 2 / 255,
            f"dùng lại {n1 is n0} · max|Δ màu| {sai * 255:.2f}/255")
        n2, _ = hr._gauss_lap(w0 + np.float32(2 * tau), bw0, 38.4, mm, True)
        ket("10d · khung TẠM: lệch 2·ngưỡng ⇒ tính lại", n2 is not n0)
        mm2: dict = {}
        n3, _ = hr._gauss_lap(w0, bw0, 38.4, mm2, False)
        n4, _ = hr._gauss_lap(w1, bw1, 38.4, mm2, False)
        ket("10d · KHÔNG cờ: lệch 0,4·ngưỡng ⇒ tính lại (chỉ trùng bit mới dùng lại)", n4 is not n3 and np.array_equal(n4, n1_moi))
        m_d = m
        img_d = img.copy()
        img_d[m_d] = np.clip(img_d[m_d] * np.float32(0.93), 0, 1)
        od_moi = hr.restore(img_d, faces, P, None, alpha=hair, skin_masks=[skin], src=img, cache=None)
        net = {}
        hr.restore(img, faces, P, None, alpha=hair, skin_masks=[skin], src=img, cache=net)
        lon.clear()
        on = hr.restore(img_d, faces, P, None, alpha=hair, skin_masks=[skin], src=img, cache=net)
        ket("10d · KHÔNG cờ (khung nét): cùng cú đổi ⇒ tính lại, trùng bit", bool(lon) and np.array_equal(on, od_moi),
            f"σ lớn {len(lon)} lần")

        # f · LƯỚI THU ¼ của khung TẠM (làn Y, 25/09 — `LAP_TAM_THU`): cùng cảnh, ô memo trống ⇒ khung tạm tính hai Gaussian
        #     phép lấp ở ¼ lưới (không σ lớn nào chạy) và lệch khung nét ≤ 1/255. Đối chứng dương: phép lấp có việc THẬT
        #     trong cảnh (bật/tắt `fullness` đổi ảnh rõ) và khung nét có chạy σ lớn — thước thấy được đường nào đã đi.
        lon.clear()
        o_net = hr.restore(img, faces, P, None, alpha=hair, skin_masks=[skin], src=img, cache=None)
        sig_net = list(lon)
        lon.clear()
        o_tam = hr.restore(img, faces, P, None, alpha=hair, skin_masks=[skin], src=img, cache={hr.KHOA_KHUNG_TAM: True})
        o_khong_lap = hr.restore(img, faces, _P(60, 0), None, alpha=hair, skin_masks=[skin], src=img, cache=None)
        sai = float(np.abs(o_tam - o_net).max())
        lap = float(np.abs(o_net - o_khong_lap).max())
        ket("10f · khung TẠM: phép lấp ở ¼ lưới (không σ lớn) lệch khung nét ≤ 1/255; lấp có việc thật",
            len(sig_net) >= 2 and not lon and sai <= 1 / 255 and lap > 20 / 255,
            f"σ lớn nét {sig_net} · tạm {lon} · max|Δ| {sai * 255:.3f}/255 · lấp {lap * 255:.1f}/255")
        nn, dd = hr._gauss_lap(w0, bw0, 38.4, None, False)
        ket("10f · khung NÉT: `_gauss_lap` trùng bit hai Gaussian σ đủ",
            np.array_equal(nn, goc_gauss(bw0, 38.4)) and np.array_equal(dd, goc_gauss(w0, 38.4)[..., None]))
    finally:
        hr._gauss = goc_gauss

    from retouch import pipeline
    nhap = types.SimpleNamespace(draft=True, _frame_cache={})
    thuong = types.SimpleNamespace(draft=False, _frame_cache={})
    pipeline.Session._danh_dau_khung_tam(nhap)
    pipeline.Session._danh_dau_khung_tam(thuong)
    ket("10e · phiên NHÁP mang cờ khung tạm, phiên thường không",
        nhap._frame_cache.get(hr.KHOA_KHUNG_TAM) is True and hr.KHOA_KHUNG_TAM not in thuong._frame_cache)


def main() -> int:
    bai_tong_hop()
    bai_memo()
    bai_pipeline()
    bai_overlay()
    bai_trang_thai_va_so()
    print(f"\n{'ĐẠT' if not HONG else 'HỎNG'} — {OK}/{OK + HONG} mục")
    return 1 if HONG else 0


def test_hairrestore() -> None:
    assert main() == 0


if __name__ == "__main__":
    raise SystemExit(main())
