# -*- coding: utf-8 -*-
"""
DẤU NHẬN DẠNG CỦA TRỌNG SỐ — một chỗ duy nhất trả lời «file model có còn là file cũ không».

═══════════════════════════════════════════════════════════════════════════════════════════════
VÌ SAO CÓ MÔ ĐUN NÀY (ASTRA-AUD-006, 06/09/2026)
═══════════════════════════════════════════════════════════════════════════════════════════════
Sáu mô đun engine giữ session ONNX trong biến toàn cục sống suốt đời tiến trình:
`upscale`, `face_restore`, `segment_anything`, `detect`, `relight`, `ground`. Trọng số thì
NGƯỢC LẠI — Đại ca tải, dời, xoá, đổi kho ngay trong phiên đang chạy bằng Trung tâm cấu hình.
Phía Rust (`esrgan.rs`, `facerestore.rs`, `sam.rs`, `yolox.rs`, `depth.rs`, `gdino.rs`) chỉ ghi
`~/Library/Application Support/SKY Engine/<kho>-settings.json` rồi trả về; **không có một
đường nào báo cho Python biết**. Hai trạng thái nói về cùng một sự thật mà không ai nối:
tình trạng FILE do Rust nắm, tình trạng SESSION do Python nắm.

Hậu quả đo được (xem `tests/test_vong_doi_model.py`): đổi model xong lượt kế vẫn chạy bằng
model cũ; nạp hỏng một lần là cờ `_HONG` giữ mãi tới khi mở lại app; xoá trọng số rồi tính
năng vẫn chạy trong khi thẻ kho đã báo «chưa cài».

═══════════════════════════════════════════════════════════════════════════════════════════════
CÁCH CHỮA, VÀ VÌ SAO KHÔNG CHỌN CÁCH KHÁC
═══════════════════════════════════════════════════════════════════════════════════════════════
① **Không** nạp lại model mỗi lượt — Đại ca cấm đúng điều đó, và nạp lại RestoreFormer 292 MB
   cho mỗi lần kéo thanh trượt là biến một lỗi hiếm thành một app không dùng được.
② **Không** dựng kênh IPC Rust → Python (route `POST /models/reset` + sáu chỗ gọi ở UI). Nó
   đúng về kiến trúc nhưng thêm một hợp đồng mới phải giữ đồng bộ ở ba tầng, và **quên gọi là
   im lặng sai** — đúng loại bẫy vừa mắc.
③ Chọn: **hỏi đĩa cái rẻ nhất**. Dấu nhận dạng = `(đường, số byte, mtime_ns)` của từng file
   trọng số. Một `stat()` tốn vài micro giây, còn một lượt suy luận tốn hàng chục tới hàng
   nghìn mili giây — chi phí nằm dưới ngưỡng đo được. File KHÔNG đổi ⇒ dấu không đổi ⇒ trả
   đúng session cũ, không nạp lại gì cả (khối ④ trong bộ kiểm canh chính điều này).

   Cùng lối nghĩ với `co_model()` sẵn có ở các mô đun ấy: «HỎI ĐĨA mỗi lần — trạng thái phải
   ĐO, không phải khai». Mô đun này chỉ mở rộng câu ấy từ *có file không* sang *có còn đúng
   file đã nạp không*.

FILE THIẾU CŨNG LÀ MỘT DẤU, không phải một lỗi: `(đường, -1, -1)`. Nhờ vậy «xoá trọng số»
tự nhiên khác «trọng số còn nguyên», và người gọi không phải viết thêm nhánh nào.
"""

from __future__ import annotations

from pathlib import Path

#: Một dấu = một bộ `(đường, byte, mtime_ns)`, mỗi file một phần tử, giữ nguyên thứ tự truyền vào.
Dau = tuple[tuple[str, int, int], ...]

#: Dấu của «chưa nạp lần nào». Khác mọi dấu thật, kể cả dấu của file thiếu.
CHUA_NAP: Dau = ()


def dau(*duong: Path | str | None) -> Dau:
    """
    Dấu nhận dạng của một bộ file trọng số.

    `None` trong danh sách bị bỏ qua — `relight.duong_model()` có thể chưa quyết được đường nào
    khi cả kho lẫn bản đóng kèm đều vắng.

    KHÔNG băm nội dung: một file 292 MB băm mất hàng trăm mili giây, và làm thế ở đầu mỗi lượt
    suy luận thì chính bản vá này thành nút thắt. `(byte, mtime_ns)` bắt trọn mọi cách trọng số
    đổi trong app — tải mới, dời kho, xoá, chép đè — vì tất cả đều đi qua `create/rename/write`
    của Rust và đều đặt lại mtime.
    """
    ra: list[tuple[str, int, int]] = []
    for p in duong:
        if p is None:
            continue
        p = Path(p)
        try:
            st = p.stat()
            ra.append((str(p), st.st_size, st.st_mtime_ns))
        except OSError:
            ra.append((str(p), -1, -1))          # thiếu/không đọc được cũng là MỘT dấu
    return tuple(ra)
