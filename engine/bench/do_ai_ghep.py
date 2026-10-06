"""PHÉP ĐO SỐNG — TAB AI «THAY VÙNG TÔ»: ĐƯỜNG CŨ (cả ảnh ≤ 1024) ↔ ĐƯỜNG KHỔ GỐC (HM-AI-09, 24/09).

KHÔNG phải gate: nạp ~7 GB trọng số FLUX.2 thật, mỗi ca hai lượt `sd-cli`. Chạy tay, cùng lệ `do_sdcpp_anh_vao.py`:

    engine/.venv/bin/python -u engine/bench/do_ai_ghep.py --ra /tmp/ai09      [--edge 1024] [--ca A,B]
                                                   [--ca F2,H2,J2]  [--hop-toi-thieu 1024]

Mỗi ca: một ảnh 44,8 MP (`Demo/Ảnh Raw demo`), một bộ nét cọ (hệ toạ độ khung đầy đủ, như app), một câu lệnh.
  · ĐƯỜNG MỚI — `ai_ghep.hop_quanh_mat_na` → hộp thu về ≤ edge → `sd-cli` → `ai_ghep.ghep_ve_kho_goc`.
  · ĐƯỜNG CŨ  — cả khung thu về ≤ edge (`planImageInput`) → `sd-cli` → ghép alpha ở khổ làm việc
    (`compositeImageInput`). Để so ở CÙNG khổ, bản cũ được phóng Lanczos lên khổ gốc rồi dán theo mặt nạ
    cứng («ca_anh») — tức phương án rẻ nhất người ta sẽ làm nếu không có đường mới.
  · ĐỐI CHỨNG DƯƠNG (đặc tả) — đường mới với mặt nạ cứng không làm mềm: bước vành phải TĂNG.

THƯỚC (ở khổ gốc, trong hộp):
  (a) ngoài vết mặt nạ max|Δ| với khung gốc (phải 0);
  (b) ΔE00 giữa trung bình Lab dải 0–8 px TRONG và dải 0–8 px NGOÀI biên mặt nạ («bước màu qua vành»), và tỉ
      số độ dốc L tại biên / trong hai dải (≈ 1 là không thấy đường ghép);
  (c) năng lượng Laplacian vùng sinh (cách biên > 8 px) / vành ngoài 8–48 px (≈ 1 là cùng độ nét với lân cận);
  (e) giây từng bước; đỉnh RSS của bước ghép đo trong TIẾN TRÌNH CON riêng (`--rss`), trừ nền đã nạp.
Kết quả ghi `ket_qua.json` + thư mục `ai09/<ca>/` đúng khuôn `bench/cham_mu_mau/tab-ai-ghep.json` (cắt vùng
hộp, để Boss chấm mù bằng `cham_mu.py`).
"""
from __future__ import annotations

import argparse
import json
import os
import resource
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import cv2
import numpy as np

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(ENGINE / "bench"))
sys.path.insert(0, str(ENGINE / "tests"))

DEMO = ENGINE.parent / "Demo" / "Ảnh Raw demo"
if not DEMO.is_dir():   # worktree chỉ symlink vài thư mục Demo — đọc (chỉ đọc) ở kho chính
    DEMO = Path(os.environ.get("SKY_DEMO", str(Path.home() / "Documents/Code App/App SKY Engine/Demo"))) / "Ảnh Raw demo"
CA = {
    # Tóc bay bên phải trên phông — «dọn nền».
    "A": ("BCPP_03062026_L3_8.JPG", [{"points": [.86, .36, .885, .43, .865, .50], "radius": .012}],
          "plain light grey seamless studio backdrop"),
    # Búi tóc lòi ra mép trái.
    "B": ("BCPP_03062026_L3_8.JPG", [{"points": [.03, .45, .06, .52, .04, .58], "radius": .02}],
          "plain light grey seamless studio backdrop"),
    # Dây buộc tóc cuối bím trái.
    "C": ("BCPP_09072026_L1_12.JPG", [{"points": [.2, .893, .215, .897], "radius": .01}],
          "brown braided hair"),
    # Bảy ca thêm 24/09 (lượt 2) — nét đặt bằng mắt trên ảnh thu nhỏ có lưới, soi lại lớp phủ trước khi chạy.
    # Nụ hoa cài tóc (vật lớn ~700 px) trên tóc xoăn tối.
    "D": ("BCPP_16062026_L1_11.JPG", [{"points": [.852, .815, .87, .852], "radius": .036}],
          "long dark wavy hair"),
    # Nốt ruồi trên da trán, sát lông mày (vết rất nhỏ ⇒ hộp tối thiểu 512).
    "E": ("BCPP_24062026_L1 - 22.JPG", [{"points": [.622, .347], "radius": .004}],
          "smooth natural skin"),
    # Kẹp tóc xanh ở mép tóc giáp phông sáng.
    "F": ("demo_train_1.JPG", [{"points": [.78, .257, .792, .276], "radius": .012}],
          "dark straight hair against a plain light grey studio backdrop"),
    # Chuôi ngọc trai cài tóc trên tóc óng.
    "G": ("demo_train_11.jpg.jpg", [{"points": [.745, .113, .76, .137], "radius": .016}],
          "dark glossy hair"),
    # Kẹp tóc xanh (ảnh khác, nền khác).
    "H": ("demo_train_2.JPG", [{"points": [.765, .265, .772, .285], "radius": .012}],
          "dark straight hair against a plain light grey studio backdrop"),
    # Lát chanh lớn (~1300 px) nửa trên tóc nửa trên phông vàng — ca mặt nạ lớn.
    "I": ("demo_train_3.jpg.jpg", [{"points": [.85, .29], "radius": .078}],
          "dark hair strands over a soft pale yellow studio backdrop"),
    # Kẹp tóc trong suốt dài trên phông xanh nhạt.
    "J": ("demo_train_4.JPG", [{"points": [.758, .21, .76, .28], "radius": .017}],
          "dark straight hair against a pale blue studio backdrop"),
}
# CÙNG NÉT, CÂU LỆNH TẢ THỨ CẦN LẤP (không nêu tóc ở gần). Đo 24/09: F/H/J ở câu gốc vẽ thêm một mớ tóc lớn
# (Laplacian vùng/lân cận 12–18), ở câu này ra phông sạch (0,4–1,7). Chạy riêng: `--ca F2,H2,J2`.
for _k, _cau in (("F", "plain light grey seamless studio backdrop"), ("H", "plain light grey seamless studio backdrop"),
                 ("J", "plain pale blue seamless studio backdrop")):
    CA[_k + "2"] = (CA[_k][0], CA[_k][1], _cau)
CA_MAC_DINH = "A,B,C,D,E,F,G,H,I,J"


def _rss_mb() -> float:
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1 << 20)   # macOS: byte


def _do_rss(spec: str) -> None:
    """TIẾN TRÌNH CON: nạp khung + đầu vào, ghi nền RSS, rồi ghép + ghi PNG, in đỉnh RSS."""
    from retouch import ai_ghep
    s = json.loads(Path(spec).read_text())
    frame = cv2.imread(s["frame"], cv2.IMREAD_COLOR)
    sinh = cv2.imread(s["sinh"], cv2.IMREAD_COLOR)
    mn = cv2.imread(s["matNa"], cv2.IMREAD_GRAYSCALE)
    nen = _rss_mb()
    t0 = time.time()
    out, _ = ai_ghep.ghep_ve_kho_goc(frame, s["hop"], sinh, mn, s["plan"])
    t1 = time.time()
    with tempfile.TemporaryDirectory() as d:
        san = Path(d) / "retouch-ai-1"
        san.mkdir()
        ai_ghep.ghi_png(out, san)
    print(json.dumps({"nenMb": round(nen), "dinhMb": round(_rss_mb()), "ghepS": round(t1 - t0, 3),
                      "ghiS": round(time.time() - t1, 3)}))


def _thuoc(out: np.ndarray, goc: np.ndarray, trong: np.ndarray, ngoai_vet: np.ndarray) -> dict:
    from skimage.color import deltaE_ciede2000
    lab = cv2.cvtColor(out.astype(np.float32) / 255, cv2.COLOR_BGR2Lab)
    d_in = cv2.distanceTransform(trong.astype(np.uint8), cv2.DIST_L2, 5)
    d_out = cv2.distanceTransform((~trong).astype(np.uint8), cv2.DIST_L2, 5)
    b_in, b_out = (d_in > 0) & (d_in <= 8), (d_out > 0) & (d_out <= 8)
    buoc = float(deltaE_ciede2000(lab[b_in].mean(0), lab[b_out].mean(0)))
    L = lab[..., 0]
    grad = np.hypot(cv2.Sobel(L, cv2.CV_32F, 1, 0), cv2.Sobel(L, cv2.CV_32F, 0, 1))
    bien = ((d_in > 0) & (d_in <= 1.5)) | ((d_out > 0) & (d_out <= 1.5))
    doc_bien = float(grad[bien].mean() / max(1e-6, grad[b_in | b_out].mean()))
    lap = cv2.Laplacian(cv2.cvtColor(out, cv2.COLOR_BGR2GRAY).astype(np.float32), cv2.CV_32F)
    e_in, e_ring = lap[d_in > 8].var(), lap[(d_out > 8) & (d_out <= 48)].var()
    ngoai = int(np.abs(out.astype(np.int16) - goc)[ngoai_vet].max(initial=0))
    return {"ngoaiMaxDelta": ngoai, "buocVanhDE00": round(buoc, 3), "docBien": round(doc_bien, 3),
            "laplacianTiLe": round(float(e_in / max(1e-6, e_ring)), 3)}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ra", required=False, default="")
    ap.add_argument("--edge", type=int, default=1024)
    ap.add_argument("--ca", default=CA_MAC_DINH)
    ap.add_argument("--rss", default="")
    # Thí nghiệm: đổi cạnh hộp tối thiểu (mặc định = hằng của module, 512). Đo 24/09 với 1024 trên F/H/J/B
    # câu gốc: 3/4 ca `sd-cli` vẽ ra MẶT NGƯỜI trong vùng tô — thêm ngữ cảnh không cứu, còn tệ hơn.
    ap.add_argument("--hop-toi-thieu", type=int, default=0)
    a = ap.parse_args()
    if a.rss:
        _do_rss(a.rss)
        return 0
    from do_sdcpp_anh_vao import Engine, doc_hang_rust
    from retouch import ai_ghep
    if a.hop_toi_thieu:
        ai_ghep.HOP_TOI_THIEU = a.hop_toi_thieu
    from retouch.pipeline import tile_frame
    from test_ai_ghep import _canvas, _mat_na, _plan

    ra = Path(a.ra or tempfile.mkdtemp(prefix="ai09-"))
    san = ra / f"retouch-ai-{os.getpid()}"
    san.mkdir(parents=True, exist_ok=True)
    kho, ba = doc_hang_rust()
    eng = Engine(kho, ba, san)
    edge = a.edge
    kq: dict = {"edge": edge, "ca": {}}
    khung: dict = {}
    for ten in a.ca.split(","):
        anh, net, prompt = CA[ten]
        net = [{**s, "enabled": True, "erase": False} for s in net]
        path = str(DEMO / anh)
        t0 = time.time()
        if anh not in khung:
            khung.clear()   # một khung 44,8 MP (134 MB) một lúc — các ca cùng ảnh đứng liền nhau
            khung[anh] = tile_frame(path, {})[0].copy()
        frame = khung[anh]
        t_frame = time.time() - t0
        H, W = frame.shape[:2]
        print(f"\n═══ ca {ten} · {anh} {W}×{H} · khung {t_frame:.1f} s")

        # ── ĐƯỜNG MỚI ──────────────────────────────────────────────────────────────────────────
        x, y, w, h = ai_ghep.hop_quanh_mat_na(net, W, H)
        iw, ih = ai_ghep.kho_lam_viec(w, h, edge)
        p = _plan(iw, ih, edge)
        hop_goc = frame[y:y + h, x:x + w]
        cv2.imwrite(str(san / f"sky-ai-input-{ten}-moi.png"),
                    _canvas(cv2.resize(hop_goc, (iw, ih), interpolation=cv2.INTER_AREA), p))
        mn = _mat_na(p, net, (x, y, w, h), W, H)
        cv2.imwrite(str(san / f"sky-ai-input-{ten}-moi-mn.png"), mn)
        sinh = eng.chay(f"sky-ai-sinh-{ten}-moi", "-i", str(san / f"sky-ai-input-{ten}-moi.png"),
                        "--mask", str(san / f"sky-ai-input-{ten}-moi-mn.png"), "--strength", "0.75",
                        kho_anh=(p["width"], p["height"]), prompt=prompt)
        g = cv2.imread(str(sinh), cv2.IMREAD_COLOR)
        t1 = time.time()
        moi, so = ai_ghep.ghep_ve_kho_goc(frame, {"x": x, "y": y, "w": w, "h": h}, g, mn, p)
        t_ghep = time.time() - t1
        cung, _ = ai_ghep.ghep_ve_kho_goc(frame, {"x": x, "y": y, "w": w, "h": h}, g, mn, p,
                                         lam_mem=False, khop_mau=False)
        reg = mn[p["y"]:p["y"] + ih, p["x"]:p["x"] + iw]
        trong = cv2.resize((reg >= 128).astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST) > 0
        ngoai_vet = cv2.resize(cv2.dilate((reg > 0).astype(np.uint8), np.ones((3, 3), np.uint8)), (w, h),
                               interpolation=cv2.INTER_NEAREST) == 0

        # ── ĐƯỜNG CŨ (cả khung ≤ edge, ghép ở khổ làm việc) ────────────────────────────────────
        sc = min(1.0, edge / max(W, H))
        ciw, cih = max(1, round(W * sc)), max(1, round(H * sc))
        cp = _plan(ciw, cih, edge)
        cv2.imwrite(str(san / f"sky-ai-input-{ten}-cu.png"),
                    _canvas(cv2.resize(frame, (ciw, cih), interpolation=cv2.INTER_AREA), cp))
        cmn = _mat_na(cp, net, (0, 0, W, H), W, H)
        cv2.imwrite(str(san / f"sky-ai-input-{ten}-cu-mn.png"), cmn)
        csinh = cv2.imread(str(eng.chay(f"sky-ai-sinh-{ten}-cu", "-i", str(san / f"sky-ai-input-{ten}-cu.png"),
                                        "--mask", str(san / f"sky-ai-input-{ten}-cu-mn.png"), "--strength", "0.75",
                                        kho_anh=(cp["width"], cp["height"]), prompt=prompt)), cv2.IMREAD_COLOR)
        base = cv2.imread(str(san / f"sky-ai-input-{ten}-cu.png"), cv2.IMREAD_COLOR).astype(np.float32)
        al = (cmn.astype(np.float32) / 255)[..., None]
        cu_lv = np.floor(base * (1 - al) + csinh * al + 0.5).astype(np.uint8)[cp["y"]:cp["y"] + cih, cp["x"]:cp["x"] + ciw]
        len_goc = cv2.resize(cu_lv, (W, H), interpolation=cv2.INTER_LANCZOS4)[y:y + h, x:x + w]
        ca_anh = hop_goc.copy()
        ca_anh[trong] = len_goc[trong]

        so_do = {
            "hop": [x, y, w, h], "lamViec": [iw, ih], "tiLeHop": so["tiLe"], "tiLeCaAnh": round(1 / sc, 3),
            "deltaLab": so["deltaLab"], "khungS": round(t_frame, 2), "ghepS": round(t_ghep, 3),
            "vung_cat": _thuoc(moi[y:y + h, x:x + w], hop_goc, trong, ngoai_vet),
            "cung_doi_chung": _thuoc(cung[y:y + h, x:x + w], hop_goc, trong, ngoai_vet),
            "ca_anh": _thuoc(ca_anh, hop_goc, trong, ngoai_vet),
        }
        # RSS của bước ghép — tiến trình con, khung nạp từ PNG (không tính lượt dựng khung).
        f_khung = ra / f"khung-{Path(anh).stem}.png"
        if not f_khung.exists():
            cv2.imwrite(str(f_khung), frame, [cv2.IMWRITE_PNG_COMPRESSION, 1])
        spec = ra / f"rss-{ten}.json"
        spec.write_text(json.dumps({"frame": str(f_khung), "sinh": str(sinh), "matNa": str(san / f"sky-ai-input-{ten}-moi-mn.png"),
                                    "hop": {"x": x, "y": y, "w": w, "h": h}, "plan": p}))
        r = subprocess.run([sys.executable, "-u", __file__, "--rss", str(spec)], capture_output=True, text=True)
        so_do["rssGhep"] = json.loads(r.stdout.strip().splitlines()[-1]) if r.returncode == 0 else r.stderr[-400:]
        kq["ca"][ten] = so_do
        print(json.dumps(so_do, ensure_ascii=False, indent=1))

        thu = ra / "ai09" / f"ca{ten}"
        thu.mkdir(parents=True, exist_ok=True)
        cv2.imwrite(str(thu / "nguon.png"), hop_goc)
        # Mặt nạ cho bàn chấm mù = vùng ĐƯỢC PHÉP đổi: mọi điểm mặt nạ khổ làm việc > 0 (gồm mép khử răng cưa),
        # nới 1 px, phóng láng giềng gần — đúng định nghĩa «ngoài» của gate. KHÔNG phải `trong` (≥ 0,5): lượt
        # đầu 24/09 ghi `trong` và hard check `ngoai_mat_na` loại oan 10/10 cặp (đường mới ghi đúng vào mép mờ
        # 0 < m < 0,5, nơi đường cũ cũng trộn alpha).
        cv2.imwrite(str(thu / "mat_na.png"), (~ngoai_vet).astype(np.uint8) * 255)
        cv2.imwrite(str(thu / "ca_anh.png"), ca_anh)
        cv2.imwrite(str(thu / "vung_cat.png"), moi[y:y + h, x:x + w])
    kq["sdcliS"] = round(eng.tong_giay, 1)
    (ra / "ket_qua.json").write_text(json.dumps(kq, ensure_ascii=False, indent=1))
    # Kế hoạch chấm mù dựng sẵn từ khuôn HM-AI-17 — `cham_mu.py dung <ra>/ke_hoach.json`.
    khuon = json.loads((ENGINE / "bench" / "cham_mu_mau" / "tab-ai-ghep.json").read_text())
    khuon["kich_ban"] = [{
        "id": f"ca{t}", "nguon": f"ai09/ca{t}/nguon.png", "mat_na": f"ai09/ca{t}/mat_na.png",
        "tep": {"ca_anh": f"ai09/ca{t}/ca_anh.png", "vung_cat": f"ai09/ca{t}/vung_cat.png"},
        "do": {"ca_anh": {"giay": None, "ram_mb": None},
               "vung_cat": {"giay": v["ghepS"], "ram_mb": (v["rssGhep"] or {}).get("dinhMb")
                            if isinstance(v["rssGhep"], dict) else None}},
    } for t, v in kq["ca"].items()]
    (ra / "ke_hoach.json").write_text(json.dumps(khuon, ensure_ascii=False, indent=1))
    print(f"\n→ {ra / 'ket_qua.json'} · kế hoạch chấm mù {ra / 'ke_hoach.json'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
