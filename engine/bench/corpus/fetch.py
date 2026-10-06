"""
Tải tập con FFHQ về `bench/corpus/images/ffhq/`.

=================================================================================================
VÌ SAO PHẢI TẢI, VÀ VÌ SAO LÀ FFHQ
=================================================================================================
Bốn ảnh demo là CÙNG MỘT NGƯỜI MẪU, cùng buổi chụp, cùng ánh sáng. Mọi hằng số chỉnh trên bốn
ảnh đó đều có nguy cơ là hằng số của MỘT khuôn mặt chứ không phải của giải phẫu người. Không có
cách nào phát hiện điều đó nếu không có khuôn mặt khác.

FFHQ được chọn vì bốn lý do ĐO ĐƯỢC, không phải vì quen tên:
  1. 1024×1024 PNG — đủ lớn để mask da / mask tóc có ý nghĩa. Bộ 224px (FairFace) hay 178px
     (CelebA) cho ra viền tóc chỉ vài pixel, và mọi số đo rò-vào-tóc sẽ là nhiễu lượng tử.
  2. Đa dạng tuổi, tông da, kính, mũ, tay che, tóc mái — đúng các nhóm mà bộ đo cần.
  3. Từng ảnh tải riêng được (mirror `marcosv/ffhq-dataset` để từng PNG rời), nên lấy 240 ảnh
     không phải kéo về 90 GB.
  4. Giấy phép rõ: xem GHI CHÚ GIẤY PHÉP bên dưới.

FFHQ CÓ MỘT HẠN CHẾ PHẢI NÓI THẲNG: ảnh đã được CĂN CHỈNH (align) theo hai mắt. Nghĩa là roll bị
chuẩn hoá về ~0 và khung luôn là close-up vuông. Vậy nên corpus này KHÔNG tự nó phủ được roll,
ảnh nửa người, hay yaw cực lớn — phần đó do `synth.py` sinh ra, và bằng chứng tổng hợp KHÔNG
tương đương ảnh thật.

=================================================================================================
GHI CHÚ GIẤY PHÉP  (chép lại nguyên văn nguồn, không diễn giải)
=================================================================================================
Bộ gốc: Flickr-Faces-HQ (FFHQ), NVIDIA Corporation.
  * Bản thân BỘ DỮ LIỆU (danh sách ảnh, ảnh đã căn chỉnh, metadata) do NVIDIA phát hành dưới
    "Creative Commons BY-NC-SA 4.0" — cho phép dùng phi thương mại, phải ghi nguồn, chia sẻ
    tương tự.
  * TỪNG ẢNH giữ giấy phép gốc của tác giả trên Flickr: CC BY 2.0, CC BY-NC 2.0, PDM 1.0,
    CC0 1.0, hoặc U.S. Government Works.
  * NVIDIA ghi rõ bộ này "made available for non-commercial research purposes only".

App này KHÔNG thương mại hoá, và corpus chỉ dùng để kiểm hồi quy nội bộ — đúng phạm vi cho phép.
ẢNH KHÔNG ĐƯỢC COMMIT VÀO GIT (xem `.gitignore` cùng thư mục) và không được phát hành lại.

Mirror dùng để tải: https://huggingface.co/datasets/marcosv/ffhq-dataset
  (thẻ giấy phép trên trang mirror ghi "cc" — mơ hồ; ở đây theo giấy phép GỐC của NVIDIA,
   chặt hơn, nên an toàn hơn.)

Chạy:  engine/.venv/bin/python bench/corpus/fetch.py [--n 240] [--jobs 8]
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
IMG_DIR = HERE / "images" / "ffhq"

BASE = "https://huggingface.co/datasets/marcosv/ffhq-dataset/resolve/main"
N_TOTAL = 70000          # FFHQ có 70000 ảnh, chia 7 thư mục 10000 ảnh

#: Chép vào manifest cho MỖI ảnh FFHQ. Một chuỗi, không phải một khoá tra bảng — vì người đọc
#: manifest sáu tháng sau sẽ không có file này trong tay.
LICENSE = ("FFHQ dataset (NVIDIA) CC BY-NC-SA 4.0, non-commercial research only; "
           "per-image original Flickr licenses: CC BY 2.0 / CC BY-NC 2.0 / PDM 1.0 / "
           "CC0 1.0 / U.S. Government Works")
ATTRIB = ("Flickr-Faces-HQ (FFHQ), Karras et al., NVIDIA. "
          "Mirror: huggingface.co/datasets/marcosv/ffhq-dataset")


def _url(idx: int) -> str:
    """FFHQ index → URL. Mirror chia Part1..Part7, mỗi thư mục 10000 ảnh liên tiếp."""
    return f"{BASE}/Part{idx // 10000 + 1}/{idx:05d}.png"


def plan(n: int) -> list[int]:
    """
    Chọn `n` chỉ số TRẢI ĐỀU trên toàn bộ 70000.

    Trải đều chứ không random-seed: FFHQ không sắp theo nội dung, nên bước đều đã đủ ngẫu nhiên
    về nội dung, mà lại TÁI LẬP ĐƯỢC không cần nhớ seed và ổn định khi đổi `n` — mỗi ảnh vẫn
    lấy được lại từ đúng chỉ số ghi trong manifest.
    """
    return [round(i * (N_TOTAL - 1) / max(n - 1, 1)) for i in range(n)]


def _one(idx: int, retries: int = 3) -> tuple[int, str]:
    dst = IMG_DIR / f"{idx:05d}.png"
    if dst.exists() and dst.stat().st_size > 50_000:
        return idx, "có sẵn"
    for k in range(retries):
        try:
            req = urllib.request.Request(_url(idx), headers={"User-Agent": "retouch-bench/1"})
            with urllib.request.urlopen(req, timeout=90) as r:
                data = r.read()
            if len(data) < 50_000:
                raise OSError(f"quá nhỏ: {len(data)} B")
            # Ghi ra file tạm rồi đổi tên: tải dở dang mà bị ngắt sẽ để lại PNG cụt, và lần chạy
            # sau thấy file "đã có" nên bỏ qua — hỏng lặng lẽ, đúng kiểu khó truy nhất.
            tmp = dst.with_suffix(".part")
            tmp.write_bytes(data)
            tmp.rename(dst)
            return idx, f"{len(data) / 1e6:.2f} MB"
        except (urllib.error.URLError, OSError) as e:
            if k == retries - 1:
                return idx, f"HỎNG {e}"
            time.sleep(1.5 * (k + 1))
    return idx, "HỎNG"


def fetch(n: int = 240, jobs: int = 8) -> dict:
    IMG_DIR.mkdir(parents=True, exist_ok=True)
    idxs = plan(n)
    t0 = time.time()
    ok, bad = 0, []
    with cf.ThreadPoolExecutor(max_workers=jobs) as ex:
        for i, (idx, msg) in enumerate(ex.map(_one, idxs)):
            if msg.startswith("HỎNG"):
                bad.append((idx, msg))
            else:
                ok += 1
            if (i + 1) % 20 == 0:
                print(f"  {i + 1}/{len(idxs)}  ok={ok} hỏng={len(bad)} "
                      f"({time.time() - t0:.0f}s)", flush=True)
    total = sum(p.stat().st_size for p in IMG_DIR.glob("*.png"))
    out = {"requested": n, "ok": ok, "failed": bad,
           "bytes": total, "seconds": round(time.time() - t0, 1),
           "license": LICENSE, "attribution": ATTRIB}
    print(f"\n{ok}/{n} ảnh · {total / 1e6:.0f} MB · {out['seconds']}s")
    if bad:
        print(f"HỎNG {len(bad)}: {bad[:5]}")
    (HERE / "fetch-report.json").write_text(json.dumps(out, indent=2, ensure_ascii=False))
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=240)
    ap.add_argument("--jobs", type=int, default=8)
    a = ap.parse_args()
    r = fetch(a.n, a.jobs)
    return 0 if r["ok"] >= min(80, a.n) else 1


if __name__ == "__main__":
    raise SystemExit(main())
