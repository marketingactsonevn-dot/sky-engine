"""PHÉP ĐO SỐNG — BA CỜ «ẢNH VÀO» CỦA `sd-cli`: img2img · outpaint · vẽ theo mặt nạ. (N30, 08/09)

===================================================================================================
VÌ SAO CÓ FILE NÀY
===================================================================================================
`docs/TRANG-THAI.md` N30 nói: engine có cờ, app **cố ý
chưa vẽ nút**, vì *«chưa đo nên chưa hứa»* — và dặn thêm *«đo ra kém thì nói thẳng là chưa có, đừng
vẽ nút rồi để nó ra ảnh rác»*. File này là cái phép đo ấy, để lần sau không ai phải đoán lại.
(Từ 22/09 bốn nút đã lên, hai mode sửa ảnh ghi «thử nghiệm»; hợp đồng hiện hành ở
`docs/WS-RETOUCH-AI.md` §8, nợ còn mở ở `docs/TRANG-THAI.md` N30.)

Nó **KHÔNG phải gate**: nó spawn engine thật, nạp ~7 GB trọng số thật mỗi lượt, chạy ~2 phút và
đỏ trên máy chưa tải trọng số. Nó sống theo lệ `do-*` của repo (`do_keo_nen.py`, `do-sinh-that.ts`):
chạy tay khi cần một con số, không chạy trong `check:tatca`.

===================================================================================================
BỐN CON SỐ NÓ ĐI TÌM — và cái bẫy mỗi con số chặn
===================================================================================================
**(1) MẶT NẠ CÓ GIỮ ĐƯỢC PHẦN NGOÀI KHÔNG.** Đo `|Δ|` trung bình TRONG và NGOÀI mặt nạ, cùng một
thước, cùng một lượt. Mốc 08/09 (M5 Max, 512², 4 bước, seed 42): trong **24,59 %**, ngoài
**1,55 %**, rò rỉ **0,063**. Tức mặt nạ **có** tác dụng — nhưng «ngoài» **KHÔNG BAO GIỜ BẰNG 0**:
`sd-cli` giải mã lại TOÀN ẢNH qua VAE nên mỗi pixel ngoài mặt nạ vẫn xê dịch (đỉnh 32/255 ở chỗ
cách vành 32 px). Hệ quả cho app, đây là câu đắt nhất của cả file: **một lượt sửa cục bộ mà lấy
thẳng ảnh engine trả về là âm thầm mã hoá lại cả tấm ảnh.** App **phải** ghép ngược tấm mới lên
tấm gốc theo chính mặt nạ ấy thì «ngoài» mới thành 0 thật.

**(2) MẶT NẠ VỠ THEO *LOẠI VẬT*, KHÔNG PHẢI THEO KHỔ ẢNH.** Lượt đo đầu tiên đêm 08/09 suýt kết
luận «1024 là bức tường»: cùng đề bài «quả táo», 512 và 768 ra quả táo sạch còn 1024 ra một vũng
đỏ bệt, ba lần liền, kể cả khi nâng lên 20 bước. **Ma trận 18 ô (3 đề bài × 3 seed × 2 khổ) bác bỏ
câu ấy.** Con số thật:

* **quả** (nho, táo — vật mềm, lấp đầy ô mặt nạ): **14/15 lượt ra đúng**. Nho **9/9** ở cả ba khổ;
  táo hỏng đúng một ô (seed 42 · 1024).
* **cốc sứ trắng** (vật nhân tạo, hình dáng cứng): **1/9**. Engine hầu như không đặt cái cốc vào ô
  — nó tô một mảng trắng lấp ô. Đúng một lần (768 · seed 42) nó ra một cái cốc thật, có cà phê.

Nên câu đúng để hứa với người dùng là *«thay vùng này bằng cái gì đó»*, **không** phải *«đặt cái
cốc vào đây»*. Và khổ ảnh **không** phải bức tường: 1024 chỉ thêm chút rủi ro (4/9 hỏng so với 3/9
ở 512), thứ quyết định là **loại vật**. Ai định vẽ nút phải biết cả hai điều đó, chứ không chỉ điều
dễ nói.

**Không có ngưỡng máy nào ở đây, và đó là kết quả chứ không phải chỗ còn thiếu.** Tôi đã dựng một
thước «năng lượng biên trong mặt nạ < 3,5 = vỡ»; trên ma trận 18 ô nó tách sạch 7 ca hỏng
(1,080–3,433) khỏi 11 ca tốt (3,805–7,572). **Ô thứ 19 bẻ gãy nó ngay**: cái cốc 768 vẽ ĐÚNG lại
đo được **3,191** — dưới ngưỡng, tức báo oan; và một ô cốc hỏng cùng khổ là 3,018, sát ngay bên.
Sau 24 ô, hai miền chồng nhau. Nên con số ấy chỉ còn là xu hướng, và chỗ này **bắt buộc cần mắt
người** — vì thế phép đo kết thúc bằng một tấm bảng ghép chứ không bằng một chữ ĐẠT.

**(3) `--strength` BỊ LƯỢNG TỬ HOÁ THEO SỐ BƯỚC.** Engine chạy `ceil(strength × steps)` bước khử
nhiễu, nên **số nấc thật của thanh trượt = số bước**. Đo 08/09, 4 bước: strength 0,26 · 0,35 · 0,49
ra ảnh **GIỐNG HỆT TỪNG PIXEL**; 0,90 và 1,00 cũng giống hệt nhau. Với 8 bước thì 0,13 · 0,30 ·
0,40 mới tách ra ba ảnh khác nhau. Ở mặc định 4 bước của app, một thanh «độ giữ ảnh gốc» liên tục
là **một NÚM GIẢ** — kéo từ 0,26 sang 0,49 không đổi một pixel nào — và luật «không nút giả» của
repo cấm đúng thứ đó. Phép này **khẳng định cứng**: sai là đỏ, vì ngày upstream sửa cái đó là ngày
app được phép bày một thanh trượt thật.

**(4) OUTPAINT ĐỆM BẰNG GÌ.** App phải tự đệm (WS-RETOUCH-AI §1). Đo 08/09: đệm **xám đặc** cho bước
mép 1,95/255 (0,60× bước trung bình ảnh); đệm **soi gương cạnh** cho **0,86/255 (0,32×)** — mối nối
mịn hơn cả nhiễu nền của chính tấm ảnh. Đệm xám còn để lại một dải sáng nhìn thấy được.

===================================================================================================
ĐỐI CHỨNG DƯƠNG — VÌ SAO KHÔNG CÓ NÓ THÌ CẢ LƯỢT PHẢI VỨT
===================================================================================================
Every number above is a **difference of two images**. A broken image-difference meter (wrong file,
an image compared with itself, a mask on the wrong axis) gives **0 in every cell** — and 0 in the
"outside the mask" cell looks exactly like great news. So every ruler here comes with an action the
system is **CERTAIN** to react to, measured in the same run with the same meter:

* `|Δ|` ruler → run img2img `--strength 1.0`: the image **must** change ≥ 20 % (measured 30.62 %).
* edge-step ruler → paste half of one image next to half of a completely different one: the
  edge/background ratio **must** be ≫ 1 (measured 21.24×).
* each mask run → the "INSIDE the mask" cell **must** be large; ~0 means that run painted nothing.

Zero on any positive control ⇒ print «MÁY ĐO HỎNG», exit 1, and **report no number from that run**.
This is §C-39 of `docs/BAY-NATIVE.md` applied to images: nice numbers about something else.

===================================================================================================
CÁCH CHẠY
===================================================================================================
    ../engine/.venv/bin/python ../engine/bench/do_sdcpp_anh_vao.py          # ~2 phút, đủ 1024
    ... do_sdcpp_anh_vao.py --nhanh                                        # ~80 s, bỏ lượt 1024
    ... do_sdcpp_anh_vao.py --anh "Asset Use For Testing/Test Image00003.png"

Cuối lượt nó in đường dẫn MỘT tấm bảng ghép — thứ duy nhất mắt người phải xem.
"""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import numpy as np
from PIL import Image

GOC = Path(__file__).resolve().parents[2]
SD_CLI = GOC / "app" / "src-tauri" / "binaries" / "sd-cli-aarch64-apple-darwin"
NGUON_RUST = GOC / "app" / "src-tauri" / "src" / "sdcpp.rs"
ANH_MAC_DINH = GOC / "Asset Use For Testing" / "Test Image00001.png"

# Ngưỡng của ba đối chứng dương. Rộng rãi có chủ ý: chúng canh «máy đo còn sống không»,
# KHÔNG canh chất lượng ảnh — siết chúng lại là biến một cái phao thành một cái gate giả.
SAN_DOI_CHUNG_DELTA = 20.0   # % — img2img strength 1.0 phải đổi ít nhất chừng này (đo 30,62 %)
SAN_DOI_CHUNG_MEP = 3.0      # lần — dán hai ảnh lạ, bước mép phải gấp ít nhất chừng này (đo 21,24×)
SAN_TRONG_MAT_NA = 3.0       # % — «TRONG mặt nạ» dưới mức này nghĩa là lượt ấy không vẽ gì


def chet(cau: str) -> "NoReturn":  # type: ignore[valid-type]
    print(f"\n✗ {cau}\n", file=sys.stderr)
    sys.exit(1)


def doc_hang_rust() -> tuple[Path, list[str]]:
    """Kho trọng số + ba tên file, ĐỌC TỪ `sdcpp.rs` — không gõ lại ở đây.

    Gõ lại là đẻ **bản sao thứ ba** của một danh sách đã có `check:sdcpp:day` canh (nó so Rust với
    `model.ts` từng chữ), và bản sao ấy sẽ lệch đúng vào ngày ai đổi tên một file — triệu chứng
    duy nhất là phép đo này đỏ vì «thiếu trọng số» trong khi app chạy tốt.
    """
    if not NGUON_RUST.exists():
        chet(f"không thấy {NGUON_RUST}")
    src = NGUON_RUST.read_text("utf8")
    m = re.search(r'const KHO_CHUNG: &str = "([^"]+)"', src)
    if not m:
        chet("không đọc được KHO_CHUNG trong sdcpp.rs — hằng đã đổi hình dạng, sửa regex ở đây")
    kho = Path(m.group(1))
    b = re.search(r"const BA_FILE: \[&str; 3\] = \[(.*?)\];", src, re.S)
    if not b:
        chet("không đọc được BA_FILE trong sdcpp.rs")
    ten = re.findall(r'"([^"]+)"', b.group(1))
    if len(ten) != 3:
        chet(f"BA_FILE đọc ra {len(ten)} tên, phải là 3")
    return kho, ten


class Engine:
    """Một cú gọi `sd-cli`. Ba cờ FLUX.2 lấy đúng khuôn `sdcpp.rs::dung_args` (llm chứ không t5xxl)."""

    def __init__(self, kho: Path, ba_file: list[str], san: Path) -> None:
        self.kho, self.ba_file, self.san = kho, ba_file, san
        self.tong_giay = 0.0

    def chay(self, ten: str, *them: str, buoc: int = 4, kho_anh: tuple[int, int] = (512, 512),
             prompt: str = "a red apple") -> Path:
        ra = self.san / f"{ten}.png"
        args = [
            str(SD_CLI), "-M", "img_gen",
            "--diffusion-model", str(self.kho / self.ba_file[0]),
            "--llm", str(self.kho / self.ba_file[1]),
            "--vae", str(self.kho / self.ba_file[2]),
            "-p", prompt,
            "-W", str(kho_anh[0]), "-H", str(kho_anh[1]),
            "--steps", str(buoc), "--seed", "42", "--cfg-scale", "1.00",
            "--batch-count", "1", "-o", str(ra), *them,
        ]
        t0 = time.time()
        r = subprocess.run(args, capture_output=True, text=True)
        giay = time.time() - t0
        self.tong_giay += giay
        if r.returncode != 0 or not ra.exists():
            chet(f"lượt «{ten}» hỏng (mã {r.returncode}):\n{r.stderr[-1500:]}")
        print(f"    · {ten:<22} {kho_anh[0]}×{kho_anh[1]} · {buoc} bước · {giay:6.2f} s")
        return ra


# ── THƯỚC ────────────────────────────────────────────────────────────────────────────────────────
def px(p: Path) -> np.ndarray:
    return np.asarray(Image.open(p).convert("RGB"), np.float64)


def delta(a: Path, b: Path) -> np.ndarray:
    """|Δ| trung bình ba kênh, thang 0..255, theo từng pixel."""
    x, y = px(a), px(b)
    if x.shape != y.shape:
        chet(f"khổ lệch khi so {a.name} với {b.name}: {x.shape} vs {y.shape}")
    return np.abs(x - y).mean(axis=2)


def nang_luong_bien(p: Path, mat_na: np.ndarray) -> float:
    """Ảnh vẽ ra có KẾT CẤU hay là một vũng bệt. Ca vỡ ở 1024 rơi xuống ~3,4; ca tốt 5,4–6,9."""
    g = px(p).mean(axis=2)
    gx, gy = np.abs(np.diff(g, axis=1)), np.abs(np.diff(g, axis=0))
    return float((gx[mat_na[:, :-1]].mean() + gy[mat_na[:-1, :]].mean()) / 2)


def buoc_mep(p: Path, cot: int) -> tuple[float, float]:
    """(bước ở mối nối, bước trung bình giữa hai cột kề bất kỳ). Tỉ lệ ~1 = không thấy mối nối."""
    a = px(p)
    return float(np.abs(a[:, cot - 1] - a[:, cot]).mean()), float(np.abs(np.diff(a, axis=1)).mean())


def pc(x: float) -> str:
    return f"{100 * x / 255:5.2f} %"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--anh", default=str(ANH_MAC_DINH))
    ap.add_argument("--nhanh", action="store_true", help="bỏ lượt 1024 (tiết kiệm ~35 s)")
    ap.add_argument("--ra", default="", help="thư mục giữ ảnh; mặc định là một sân tạm")
    tv = ap.parse_args()

    if not SD_CLI.exists():
        chet(f"chưa có sidecar {SD_CLI} — chạy `bash app/dong-goi-sdcpp.sh`")
    kho, ba_file = doc_hang_rust()
    thieu = [t for t in ba_file if not (kho / t).exists()]
    if thieu:
        chet(f"thiếu trọng số trong {kho}: {', '.join(thieu)}")
    nguon = Path(tv.anh)
    if not nguon.is_absolute():
        nguon = GOC / nguon
    if not nguon.exists():
        chet(f"không thấy ảnh mẫu {nguon}")

    san = Path(tv.ra) if tv.ra else Path(tempfile.mkdtemp(prefix="sky-do-anhvao-"))
    san.mkdir(parents=True, exist_ok=True)

    print("\n═══ PHÉP ĐO SỐNG — BA CỜ ẢNH VÀO CỦA sd-cli (N30) ═══")
    print(f"engine : {SD_CLI} ({SD_CLI.stat().st_size:,} byte)".replace(",", " "))
    print(f"kho    : {kho}")
    print(f"ảnh    : {nguon.name}")
    print(f"sân    : {san}\n")

    # ── Bàn mẫu: cắt vuông rồi hạ về ba khổ bội 64 ────────────────────────────────────────────
    im = Image.open(nguon).convert("RGB")
    w, h = im.size
    c = min(w, h)
    vuong = im.crop(((w - c) // 2, (h - c) // 2, (w - c) // 2 + c, (h - c) // 2 + c))
    goc: dict[int, Path] = {}
    mat_na: dict[int, Path] = {}
    for k in (512, 768, 1024):
        p = san / f"goc{k}.png"
        vuong.resize((k, k), Image.LANCZOS).save(p)
        goc[k] = p
        m = np.zeros((k, k), np.uint8)
        m[int(k * 0.3125):int(k * 0.6875), int(k * 0.3125):int(k * 0.6875)] = 255  # ô giữa 37,5 %
        q = san / f"matna{k}.png"
        Image.fromarray(m).save(q)
        mat_na[k] = q

    eng = Engine(kho, ba_file, san)
    do_dai_khac = "a young woman smiling, studio portrait"

    # ── (0) ĐỐI CHỨNG DƯƠNG CỦA THƯỚC |Δ| ─────────────────────────────────────────────────────
    print("  [0] đối chứng dương — img2img strength 1.0 (hệ chắc chắn phản ứng)")
    duong = eng.chay("00_doichung_s10", "-i", str(goc[512]), "--strength", "1.0", prompt=do_dai_khac)
    d0 = delta(goc[512], duong).mean()
    print(f"      |Δ| = {d0:.3f}/255 ({pc(d0)})  · sàn {SAN_DOI_CHUNG_DELTA:.0f} %")
    if 100 * d0 / 255 < SAN_DOI_CHUNG_DELTA:
        chet("MÁY ĐO HỎNG — đối chứng dương gần 0. Vứt cả lượt, không nộp số nào.")

    # ── (1) img2img nhẹ ────────────────────────────────────────────────────────────────────────
    print("\n  [1] img2img — giữ được bao nhiêu ảnh gốc")
    nhe = eng.chay("10_i2i_s035", "-i", str(goc[512]), "--strength", "0.35", buoc=8, prompt=do_dai_khac)
    d1 = delta(goc[512], nhe).mean()
    print(f"      strength 0.35 · 8 bước: |Δ| so ảnh gốc = {d1:.3f}/255 ({pc(d1)})")

    # ── (2) VẼ THEO MẶT NẠ, ba khổ ─────────────────────────────────────────────────────────────
    print("\n  [2] vẽ theo mặt nạ — trong / ngoài, và ĐỀ BÀI nào thì vỡ")
    khos = [512, 768] if tv.nhanh else [512, 768, 1024]
    # HAI ĐỀ BÀI, KHÔNG MỘT. Ma trận 18 ô ngày 08/09 cho thấy thứ quyết định thành-bại **không
    # phải khổ ảnh** mà là **loại vật**: quả (mềm, lấp đầy ô) ra đúng 11/12 lượt; còn cái cốc sứ
    # (vật nhân tạo có hình dáng cứng) hỏng **0/6 — hỏng cả sáu, ở CẢ 512 lẫn 1024**. Chạy một đề
    # bài duy nhất là đúng cách mà lượt đo đầu tiên đêm ấy suýt kết luận nhầm «1024 là bức tường».
    de_bai = (("qua", "a bunch of purple grapes"), ("coc", "a white ceramic coffee mug"))
    bang_mat_na: list[tuple[int, str, Path, float, float, float, float]] = []
    for k in khos:
        for nhan, pr in de_bai:
            r = eng.chay(f"20_matna_{k}_{nhan}", "-i", str(goc[k]), "--mask", str(mat_na[k]),
                         "--strength", "0.9", kho_anh=(k, k), prompt=pr)
            d = delta(goc[k], r)
            m = np.asarray(Image.open(mat_na[k]).convert("L")) > 127
            trong, ngoai = float(d[m].mean()), float(d[~m].mean())
            # ĐỐI CHỨNG DƯƠNG RIÊNG CỦA LƯỢT NÀY: engine chắc chắn phải vẽ gì đó TRONG mặt nạ.
            if 100 * trong / 255 < SAN_TRONG_MAT_NA:
                chet(f"MÁY ĐO HỎNG ở {k}²/{nhan} — «trong mặt nạ» chỉ {pc(trong)}, lượt này "
                     f"không vẽ gì. Vứt cả lượt.")
            nl = nang_luong_bien(r, m)
            bang_mat_na.append((k, nhan, r, trong, ngoai, ngoai / trong, nl))
            print(f"      {k:>4}²·{nhan:<3}: TRONG {trong:6.2f}/255 ({pc(trong)}) | "
                  f"NGOÀI {ngoai:5.2f}/255 ({pc(ngoai)}) | rò rỉ {ngoai / trong:.3f} | "
                  f"năng lượng biên {nl:5.3f}")
    print("      ↑ NGOÀI không bao giờ = 0: engine giải mã lại cả ảnh qua VAE.")
    print("        App PHẢI ghép ngược tấm mới lên tấm gốc theo mặt nạ thì «ngoài» mới thành 0 thật.")
    # KHÔNG CÓ NGƯỠNG Ở ĐÂY — VÀ ĐÓ LÀ MỘT KẾT QUẢ, KHÔNG PHẢI MỘT CHỖ CÒN THIẾU.
    # Đêm 08/09 tôi đã dựng đúng một ngưỡng «năng lượng biên < 3,5 = vỡ»: trên ma trận 18 ô nó
    # tách sạch 7 ca hỏng (1,080–3,433) khỏi 11 ca tốt (3,805–7,572). Ô thứ 19 bẻ gãy nó ngay:
    # 768²·cốc **ra đúng một cái cốc sứ có cà phê** mà chỉ số là **3,191** — nằm dưới ngưỡng, tức
    # BÁO OAN; và một ô cốc hỏng ở 768 lại là 3,018, sát ngay bên. Sau 24 ô thì hai miền CHỒNG
    # NHAU (tốt 3,191 · hỏng 3,433), nên mọi ngưỡng đều sai ở đâu đó.
    # Giữ con số để thấy xu hướng (bệt thì thấp), **bỏ cái ngưỡng** — một cổng phân loại sai là
    # thứ tệ hơn không có cổng: nó khiến người đọc thôi nhìn. Chỗ này BẮT BUỘC cần mắt người,
    # và đó chính là lý do dòng cuối in ra một tấm BẢNG GHÉP.
    print("      năng lượng biên chỉ là XU HƯỚNG (vẽ bệt thì thấp). ĐỪNG đặt ngưỡng lên nó: sau")
    print("        24 ô ngày 08/09 hai miền chồng nhau (ca TỐT 3,191 · ca HỎNG 3,433). Nhìn bảng ghép.")

    # ── (3) BẪY: --strength lượng tử hoá theo số bước ──────────────────────────────────────────
    print("\n  [3] bẫy núm giả — số nấc thật của --strength = số bước")
    # BỐN GIÁ TRỊ NÀY DÍNH CHẶT VỚI `BUOC_BAY`: 0,26 · 0,35 · 0,49 cùng rơi vào ô ⌈s×4⌉=2, còn
    # 0,55 sang ô 3. Đổi số bước mà quên đổi bốn số ấy là phép (3) TỰ NÓI DỐI — nó sẽ hô «engine
    # đã đổi hành vi» trong khi thứ đổi là chính dòng lệnh của phép đo. Nên số bước đi kèm nhãn in,
    # không gõ cứng chữ «4» vào câu tiếng Việt (đối chứng đỏ 08/09 đã bắt đúng cái nhãn nói dối ấy).
    BUOC_BAY = 4
    ba = [eng.chay(f"30_s{s}", "-i", str(goc[512]), "--strength", s, buoc=BUOC_BAY,
                   prompt=do_dai_khac) for s in ("0.26", "0.35", "0.49")]
    khac = eng.chay("30_s055", "-i", str(goc[512]), "--strength", "0.55", buoc=BUOC_BAY,
                    prompt=do_dai_khac)
    a = [np.asarray(Image.open(p).convert("RGB"), np.int16) for p in ba]
    cung_o = np.array_equal(a[0], a[1]) and np.array_equal(a[1], a[2])
    sang_o = not np.array_equal(a[0], np.asarray(Image.open(khac).convert("RGB"), np.int16))
    print(f"      {BUOC_BAY} bước · 0.26 / 0.35 / 0.49 (cùng ô ⌈s×{BUOC_BAY}⌉=2): "
          f"{'GIỐNG HỆT TỪNG PIXEL' if cung_o else 'KHÁC NHAU'}")
    print(f"      {BUOC_BAY} bước · 0.49 so 0.55 (sang ô 3):{' ' * 17}"
          f"{'KHÁC NHAU' if sang_o else 'GIỐNG HỆT'}")
    quy_tac = cung_o and sang_o
    print(f"      ⇒ {'ĐÚNG như đo 08/09' if quy_tac else 'ENGINE ĐÃ ĐỔI HÀNH VI'}: "
          f"thanh «độ giữ ảnh gốc» chỉ có ĐÚNG <số bước> nấc. "
          f"Ở mặc định {BUOC_BAY} bước của app, một thanh liên tục là NÚM GIẢ.")

    # ── (4) OUTPAINT — đệm xám vs đệm soi gương ───────────────────────────────────────────────
    print("\n  [4] outpaint — app tự đệm, đệm bằng gì thì mối nối mịn")
    g = np.asarray(Image.open(goc[512]), np.uint8)
    nen_xam = np.full((512, 768, 3), 127, np.uint8); nen_xam[:, :512] = g
    nen_guong = np.zeros((512, 768, 3), np.uint8); nen_guong[:, :512] = g
    nen_guong[:, 512:] = g[:, 511:255:-1]                       # soi gương 256 cột cạnh phải
    Image.fromarray(nen_xam).save(san / "40_nen_xam.png")
    Image.fromarray(nen_guong).save(san / "40_nen_guong.png")
    mo = np.zeros((512, 768), np.uint8); mo[:, 512:] = 255
    Image.fromarray(mo).save(san / "40_matna_out.png")
    lenh_out = "a young woman smiling, plain beige studio background, portrait photo, wide shot"
    ket: dict[str, Path] = {}
    for nhan, nen, ten_ra in (("xám đặc", "40_nen_xam", "40_out_xam"),
                              ("soi gương", "40_nen_guong", "40_out_guong")):
        r = eng.chay(ten_ra, "-i", str(san / f"{nen}.png"),
                     "--mask", str(san / "40_matna_out.png"), "--strength", "1.0",
                     kho_anh=(768, 512), prompt=lenh_out)
        ket[nhan] = r
        mep, nen_b = buoc_mep(r, 512)
        # Vùng CŨ (512 cột trái) lệch bao nhiêu — cùng lẽ của (2): engine trả về ảnh đã giải mã lại,
        # nên nửa ảnh Boss KHÔNG đụng tới vẫn xê dịch nếu app không ghép ngược.
        cu = float(np.abs(px(goc[512]) - px(r)[:, :512]).mean())
        print(f"      đệm {nhan:<9}: bước mép {mep:5.2f}/255 · nền {nen_b:5.2f} · "
              f"tỉ lệ {mep / nen_b:4.2f}× | vùng CŨ lệch {cu:5.2f}/255 ({pc(cu)})")

    # ĐỐI CHỨNG DƯƠNG CỦA THƯỚC BƯỚC MÉP: dán nửa ảnh này với nửa ảnh khác hẳn.
    gia = np.concatenate([px(goc[512]), px(duong)[:, :256]], axis=1)
    p_gia = san / "49_doichung_mep.png"
    Image.fromarray(gia.astype(np.uint8)).save(p_gia)
    mep_g, nen_g = buoc_mep(p_gia, 512)
    print(f"      đối chứng dương thước mép (dán hai ảnh lạ): {mep_g:.2f}/255 / {nen_g:.2f} = "
          f"{mep_g / nen_g:.2f}× · sàn {SAN_DOI_CHUNG_MEP:.0f}×")
    if mep_g / nen_g < SAN_DOI_CHUNG_MEP:
        chet("MÁY ĐO HỎNG — thước bước mép không phân biệt nổi hai ảnh khác hẳn. Vứt cả lượt.")

    # ── BẢNG GHÉP — thứ duy nhất mắt người phải xem ───────────────────────────────────────────
    o = 320
    cot = [("gốc", goc[512]), ("img2img 0.35", nhe)] + \
          [(f"mặt nạ {k}²·{n}", p) for k, n, p, *_ in bang_mat_na] + \
          [("outpaint gương", ket["soi gương"])]
    bang = Image.new("RGB", (len(cot) * (o + 8) - 8, o + 26), (18, 18, 18))
    for i, (nhan, p) in enumerate(cot):
        anh = Image.open(p)
        anh.thumbnail((o, o), Image.LANCZOS)
        bang.paste(anh, (i * (o + 8), 26 + (o - anh.height) // 2))
    p_bang = san / "BANG-GHEP.png"
    bang.save(p_bang)

    print(f"\n  tổng thời gian engine: {eng.tong_giay:.1f} s")
    print(f"  BẢNG GHÉP (mở bằng mắt): {p_bang}")
    print(f"  thứ tự cột: {' · '.join(n for n, _ in cot)}\n")
    if not quy_tac:
        print("  ⚠ ĐỎ: hành vi --strength đã khác 08/09 — đọc lại phần (3) trước khi tin số cũ.\n")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
