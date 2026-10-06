"""
NHỊP KÉO / CHỐT của lượt render đang chạy (17/09, R5 của review leader Codex).

Hai trạm LaMa nền (`wrinkle._lama_nen_worker`, trạm của `blemish`) có cổng «LẶNG-MỚI-TÍNH»
`_LAMA_NEN_YEN_S = 1,5 s`: sau lượt TRƯỢT memo cuối, worker ngủ 1,5 s rồi mới nhấc job — để suốt một
chuỗi KÉO (thời mỗi khung kéo là một lượt render) nó không tính ~2 s CPU cho những kết quả lỗi thời
ngay khi xong. Cái giá ghi sẵn ở đó: «LaMa về muộn thêm ≤ 1,5 s sau khi buông tay».

Từ khi kéo nhóm MÀU đi đường khối LUT trong app, trong lúc kéo KHÔNG còn lượt render nào: lượt trượt
memo duy nhất là khung CHỐT, và 1,5 s ấy thành độ trễ thuần — đo trên bản cài 17/09: chốt sau buông
3,16–3,18 s (Restore bật: 4,64–4,66 s) = khung nét ~0,32 + CỔNG LẶNG 1,5 + LaMa + đuôi poll + khung cuối.

App nay nói rõ khung nào là CHỐT (`/preview {chot: true}`: commit · mở ảnh · đổi tuning) — ở khung ấy cổng
lặng mở ngay. Khung KÉO (`chot` vắng/false: các nhóm còn render trong lúc kéo), khung «đanh lại» khi tay ngừng
mà CHƯA buông, và lượt POLL LaMa đều KHÔNG phải khung chốt: giữ nguyên 1,5 s. Khung chốt TRÚNG ô đệm đang treo
không đi qua `moc_lang` — `pipeline.render_preview` mở cổng cho ca ấy sau lượt render. Không một pixel nào đổi:
chỉ đổi LÚC worker bắt đầu, không đổi cái nó tính.

Cờ sống theo LUỒNG (cùng khuôn với `wrinkle._TLS.lama_pending`): `render_preview` đặt ở đầu, hạ ở cuối.
"""
from __future__ import annotations

import threading

_TLS = threading.local()


def dat_chot(v: bool) -> None:
    _TLS.chot = bool(v)


def dang_chot() -> bool:
    return bool(getattr(_TLS, "chot", False))


def moc_lang(bay_gio: float, yen_s: float) -> float:
    """Dấu `doi_ts` cho cổng lặng: khung KÉO đóng dấu «bây giờ»; khung CHỐT đóng dấu lùi đúng `yen_s`
    để phép so `yen_s − (now − doi_ts)` ra ≤ 0 — worker nhấc job ngay."""
    return bay_gio - (yen_s if dang_chot() else 0.0)
