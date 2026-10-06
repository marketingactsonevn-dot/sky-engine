#!/usr/bin/env python3
"""
CỔNG «CÔNG TẮC GPU ĐOẠN MÀU CÓ THẬT SỰ BẬT ĐƯỢC» — `check:gpu:congtac` (mũi R3b, 12/09).

    ../engine/.venv/bin/python scripts/retouch/check-gpu-mau-cong-tac.py

═══════════════════════════════════════════════════════════════════════════════════════════════
VÌ SAO CÓ CỔNG NÀY
═══════════════════════════════════════════════════════════════════════════════════════════════
Phát hiện C07: đường màu GPU đã có, đã đo, nhanh **2,03×** ở khổ xem trước 1600 px — mà bản cài
KHÔNG có một đường nào bật nó. `lib.rs` chỉ đặt PYTHONUNBUFFERED + SKY_BUILD; không màn hình nào
ghi `RETOUCH_GPU`/`RETOUCH_GPU_MAU`. Tức người dùng chở `mlx` trong gói cài mà chỉ đường XUẤT
dùng tới. Một tính năng không có công tắc thì trên máy người dùng nó bằng không tồn tại.

12/09 công tắc là núm `gpu_mau_xem_truoc` của Trung tâm cấu hình. Cổng này canh cái bẫy hiển
nhiên nhất của một công tắc: **nó có mặt trên màn hình mà không nối vào gì cả**. Vì vậy mọi
phép dưới đây là phép HÀNH VI — gọi hàm thật rồi hỏi `reshape` xem đường nào đang chạy — chứ
không phải phép đọc danh sách.

═══════════════════════════════════════════════════════════════════════════════════════════════
CÓ MẤY VẬT CÙNG MANG SỰ THẬT «CÓ DÙNG GPU CHO ĐOẠN MÀU KHÔNG»? — phải là MỘT
═══════════════════════════════════════════════════════════════════════════════════════════════
    os.environ[RETOUCH_GPU, RETOUCH_GPU_MAU]   vật DUY NHẤT quyết định lúc chạy (reshape đọc
                                               lại mỗi lần gọi)
    tuning.json → núm gpu_mau_xem_truoc        chỗ NHỚ lựa chọn qua các lần khởi động
    reshape.ap_lua_chon_gpu_mau                cây cầu MỘT CHIỀU giữa hai thứ trên — và là
                                               HÀM DUY NHẤT được ghi hai biến ấy
GC-7 canh đúng mệnh đề cuối: mọi lượt ghi hai biến này ngoài hàm cầu (trừ bàn đo và bộ test,
chúng cố ý ép cờ) là một công tắc thứ hai, tức mầm của một lỗi tái phát.

═══════════════════════════════════════════════════════════════════════════════════════════════
ĐỐI CHỨNG ĐỎ — CHẠY MỖI LƯỢT, KHÔNG PHẢI MỘT LẦN RỒI GHI VÀO CHÚ THÍCH
═══════════════════════════════════════════════════════════════════════════════════════════════
Khoá `gpu:congtac:phachoi` (KHÔNG mang tiền tố `check:` — cổng cha nhặt mọi khoá `check:*` và
một đối chứng cố ý đỏ sẽ làm cổng cha đỏ oan) thay `ap_lua_chon_gpu_mau` bằng một hàm KHÔNG LÀM
GÌ — đúng hình dạng của cái bẫy «núm có mà không nối vào đâu». Bộ phép này phải ĐỎ.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

GOC = Path(__file__).resolve().parents[3]
ENGINE = GOC / "engine"
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(ENGINE / "server"))

xanh = do = 0


def ok(ten: str, dieu_kien: bool, ghi: str = "") -> bool:
    global xanh, do
    if dieu_kien:
        xanh += 1
        print(f"  ✓ {ten}" + (f" — {ghi}" if ghi else ""))
    else:
        do += 1
        print(f"  ✗ {ten}" + (f" — {ghi}" if ghi else ""))
    return bool(dieu_kien)


def main() -> int:
    from retouch import reshape
    from retouch.tuning import EngineTuning
    import service

    # ── GC-1 · NÚM CÓ MẶT, KHAI ĐÚNG ────────────────────────────────────────────────────────
    hang = {k["key"]: k for k in EngineTuning.schema()}
    n = hang.get("gpu_mau_xem_truoc")
    ok("GC-1 núm `gpu_mau_xem_truoc` có trên bảng Trung tâm cấu hình", n is not None,
       "" if n else "không có hàng nào ⇒ công tắc không tới được màn hình Boss")
    if n:
        ok("GC-1b mặc định 0 (TẮT) — bật mặc định là đổi ảnh của mọi người mà không ai bấm",
           n["default"] == 0.0, f"default={n['default']}")
        ok("GC-1c dải [0,1] bước 1 ⇒ một công tắc, không phải một thanh trượt",
           (n["min"], n["max"], n["step"]) == (0.0, 1.0, 1.0), str((n["min"], n["max"], n["step"])))
        ok("GC-1d có câu giải thích song ngữ đủ dài (nói cả GIÁ PHẢI TRẢ: không trùng bit)",
           len(n["help"]) > 200 and len(n["help_en"]) > 200 and "0,77" in n["help"],
           f"vi {len(n['help'])} ký tự · en {len(n['help_en'])} ký tự")

    # ── GC-2 · LƯU–NẠP KHÔNG LÀM MÉO CON SỐ ─────────────────────────────────────────────────
    ok("GC-2 bật (1.0) đi qua `from_dict` vẫn là 1.0",
       EngineTuning.from_dict({"gpu_mau_xem_truoc": 1.0}).gpu_mau_xem_truoc == 1.0)
    ok("GC-2b giá trị lạ 5.0 bị KẸP về 1.0, không thành một trạng thái thứ ba",
       EngineTuning.from_dict({"gpu_mau_xem_truoc": 5.0}).gpu_mau_xem_truoc == 1.0)

    # ── GC-3/4 · HÀNH VI THẬT: bật ⇒ đường GPU chạy, tắt ⇒ hết sạch dấu vết ─────────────────
    cu = {t: os.environ.get(t) for t in reshape.TEN_ENV_GPU_MAU}
    try:
        kq = reshape.ap_lua_chon_gpu_mau(True)
        co_mlx = reshape._mlx_core() is not None
        ok("GC-3 bật công tắc ⇒ CẢ HAI cờ được đặt (mở một cửa mà không mở cửa kia là "
           "«duyệt một đằng nhận một nẻo»)",
           all(os.environ.get(t) == "1" for t in reshape.TEN_ENV_GPU_MAU) and kq["apDung"],
           str({t: os.environ.get(t) for t in reshape.TEN_ENV_GPU_MAU}))
        ok("GC-3b bật ⇒ `gpu_mau_dang_dung()` nói ĐÚNG đường đang chạy (đối chứng dương thật: "
           "máy này có mlx nên phải True)",
           reshape.gpu_mau_dang_dung() == co_mlx,
           f"mlx nạp được={co_mlx} · dang_dung={reshape.gpu_mau_dang_dung()}")

        kq = reshape.ap_lua_chon_gpu_mau(False)
        ok("GC-4 tắt ⇒ hai biến biến mất khỏi môi trường (để lại «0» là để lại một vật cho "
           "lần soi sau hiểu nhầm là có người đang ép cờ)",
           all(os.environ.get(t) is None for t in reshape.TEN_ENV_GPU_MAU) and kq["apDung"],
           str({t: os.environ.get(t) for t in reshape.TEN_ENV_GPU_MAU}))
        ok("GC-4b tắt ⇒ `gpu_mau_dang_dung()` False", reshape.gpu_mau_dang_dung() is False)

        # ── GC-5 · CÂY CẦU tuning.json → môi trường (chỗ boot và chỗ PUT /tuning cùng gọi) ──
        tam = Path(tempfile.mkdtemp(prefix="gpu_congtac_"))
        goc_cu = service._CONFIG_ROOT
        try:
            service._CONFIG_ROOT = tam
            (tam / "tuning.json").write_text(json.dumps({"gpu_mau_xem_truoc": 1.0}),
                                             encoding="utf-8")
            service._ap_gpu_mau_tu_cau_hinh()
            ok("GC-5 núm BẬT trong tuning.json ⇒ engine bật đường GPU ngay lượt áp",
               reshape.gpu_mau_yeu_cau() is True,
               "đây là đường sống lại sau khi tắt/mở app")
            (tam / "tuning.json").write_text(json.dumps({"gpu_mau_xem_truoc": 0.0}),
                                             encoding="utf-8")
            service._ap_gpu_mau_tu_cau_hinh()
            ok("GC-5b núm TẮT ⇒ engine về CPU ngay lượt áp (bấm tắt là tắt, không phải khởi "
               "động lại mới tắt)", reshape.gpu_mau_yeu_cau() is False)
            (tam / "tuning.json").write_text("{ rách", encoding="utf-8")
            kq = service._ap_gpu_mau_tu_cau_hinh()
            ok("GC-5c tuning.json RÁCH ⇒ không ném, engine giữ đường CPU và vẫn phục vụ",
               kq.get("apDung") is False, str(kq.get("lyDo"))[:60])
        finally:
            service._CONFIG_ROOT = goc_cu
            shutil.rmtree(tam, ignore_errors=True)
    finally:
        for t, v in cu.items():
            if v is None:
                os.environ.pop(t, None)
            else:
                os.environ[t] = v

    # ── GC-6 · MÔI TRƯỜNG THẮNG NÚM — chạy ở TIẾN TRÌNH RIÊNG ───────────────────────────────
    # Phải là tiến trình riêng: `reshape._GPU_ENV_NGOAI` chụp môi trường LÚC IMPORT, nên trong
    # tiến trình này (đã import từ đầu bài) không dựng lại được cảnh «người ngoài đặt cờ».
    ma = """
import json, os, sys, tempfile
from pathlib import Path
E = Path(sys.argv[1])
sys.path.insert(0, str(E)); sys.path.insert(0, str(E / "server"))
from retouch import reshape
import service
tam = Path(tempfile.mkdtemp()); service._CONFIG_ROOT = tam
(tam / "tuning.json").write_text(json.dumps({"gpu_mau_xem_truoc": 1.0}), encoding="utf-8")
kq = service._ap_gpu_mau_tu_cau_hinh()
print(json.dumps({"apDung": kq.get("apDung"), "nguon": kq.get("nguon"),
                  "env": os.environ.get("RETOUCH_GPU_MAU"),
                  "yeu_cau": reshape.gpu_mau_yeu_cau()}))
"""
    r = subprocess.run([sys.executable, "-c", ma, str(ENGINE)], capture_output=True, text=True,
                       timeout=300, env={**os.environ, "RETOUCH_GPU_MAU": "0", "RETOUCH_GPU": "0"})
    try:
        kq6 = json.loads(r.stdout.strip().splitlines()[-1])
    except Exception:                                          # noqa: BLE001
        kq6 = {}
        print(f"    (tiến trình con không trả JSON: {r.stdout[-300:]} {r.stderr[-300:]})")
    ok("GC-6 biến môi trường do NGƯỜI NGOÀI đặt THẮNG núm (kỹ thuật viên ép một đường để truy "
       "lỗi không được một cái núm lặng lẽ đè lên)",
       kq6.get("apDung") is False and kq6.get("nguon") == "moi-truong"
       and kq6.get("env") == "0" and kq6.get("yeu_cau") is False, str(kq6))

    # ── GC-7 · CHỈ MỘT VẬT ĐƯỢC GHI HAI BIẾN NÀY ────────────────────────────────────────────
    ghi = []
    for f in list(ENGINE.rglob("*.py")) + list((GOC / "app" / "src").rglob("*.ts")) \
            + list((GOC / "app" / "src").rglob("*.tsx")) + list((GOC / "app" / "src-tauri" / "src").rglob("*.rs")):
        if any(p in f.parts for p in ("bench", "tests", ".venv", "__pycache__", "engine-payload")):
            continue
        if f.name in ("reshape.py",):
            continue
        try:
            noi_dung = f.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        for m in re.finditer(r'environ\[\s*["\']RETOUCH_GPU(_MAU)?["\']\s*\]\s*=|'
                             r'\.env\(\s*"RETOUCH_GPU(_MAU)?"', noi_dung):
            ghi.append(f"{f.relative_to(GOC)}:{noi_dung[:m.start()].count(chr(10)) + 1}")
    ok("GC-7 ngoài `reshape.ap_lua_chon_gpu_mau` KHÔNG mã nào ghi hai biến ấy (vật thứ hai "
       "mang cùng một sự thật là mầm của một lỗi tái phát)",
       not ghi, "không chỗ nào" if not ghi else ", ".join(ghi[:5]))

    # ── GC-8 · CẢ HAI CHỖ GỌI CÂY CẦU CÒN NGUYÊN ────────────────────────────────────────────
    src = (ENGINE / "server" / "service.py").read_text(encoding="utf-8")
    sau_serve = src.split("def serve(", 1)[-1]
    ok("GC-8 `serve()` áp lựa chọn lúc boot (thiếu ⇒ núm không nhớ gì qua một lần tắt app)",
       "_ap_gpu_mau_tu_cau_hinh()" in sau_serve.split("def main(", 1)[0])
    than = lambda ten: src.split(f"def {ten}(", 1)[-1].split("\n    def ", 1)[0]
    # `PUT /tuning` và «Quay lại bản k» (`POST /tuning/revert`) đi chung MỘT đường ghi `_tuning_luu`
    # (HM-KT-19) — lần theo đúng một bậc gọi ấy, không đòi lời gọi nằm ngay trong thân `_tuning_put`.
    than_put = than("_tuning_put")
    if "self._tuning_luu(" in than_put:
        than_put += than("_tuning_luu")
    ok("GC-8b `PUT /tuning` áp NGAY (thiếu ⇒ bấm xong phải khởi động lại engine mới ăn — "
       "người dùng sẽ kết luận núm hỏng)", "_ap_gpu_mau_tu_cau_hinh()" in than_put)

    print(f"\n{'✅' if do == 0 else '❌'} {xanh} xanh · {do} đỏ\n")
    return 1 if do else 0


if __name__ == "__main__":
    if os.environ.get("GPU_CONGTAC_PHA_CHOI") == "1":
        # PHÁ CHƠI: thay cây cầu bằng một hàm KHÔNG LÀM GÌ — đúng hình dạng của «một cái núm
        # có mặt trên màn hình mà không nối vào đâu», tức chính cái bẫy cổng này sinh ra để bắt.
        from retouch import reshape as _r
        _r.ap_lua_chon_gpu_mau = lambda bat: {"apDung": True, "bat": bool(bat)}   # noqa: E731
        print("⚠ PHÁ CHƠI: `ap_lua_chon_gpu_mau` bị thay bằng hàm rỗng — bộ phép PHẢI đỏ\n")
        ma_ra = main()
        print("✅ đối chứng đỏ ĐẠT: cổng đã đỏ đúng như phải thế\n" if ma_ra != 0
              else "❌ đối chứng đỏ TRƯỢT: cổng vẫn xanh với công tắc rỗng — bàn đo đang mù\n")
        sys.exit(0 if ma_ra != 0 else 1)
    sys.exit(main())
