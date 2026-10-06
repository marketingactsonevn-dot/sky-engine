"""CORS policy for the loopback engine.

Keep this module dependency-free so the policy can be tested without loading the image engine.
"""

from __future__ import annotations

import os
from urllib.parse import urlsplit


# Dùng chung cho CẢ HAI cửa — cửa ĐỌC ngay dưới đây và cửa GHI ở cuối file — nên phải đứng
# trước cả hai. (Trước 08/09 nó nằm cạnh cửa ghi, khi chỉ mình cửa ghi cần tới.)
_HOST_LOOPBACK = frozenset({"localhost", "127.0.0.1", "::1", "[::1]"})


_ALLOWED = frozenset(
    {
        "tauri://localhost",
        "http://localhost:5174",
    }
)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# CỬA CÓ CHÌA CHO BỘ ĐO — biến `SKY_CORS_DEV_ORIGIN`
# ═════════════════════════════════════════════════════════════════════════════════════════════
# BẪY BỊ CHẶN Ở ĐÂY: mọi gate Chrome-thật nay chạy trên CỔNG RIÊNG theo luật §L-11 — 5196
# (crop), 5197 (cove), 5198 (đo PB), 5199 (bàn cân), 5209 (tiêu điểm hộp), 5402 (âm lượng).
# `_ALLOWED` chỉ có ĐÚNG MỘT cổng trang là 5174, nên KHÔNG cổng nào trong sáu cổng ấy đọc nổi
# một phản hồi của engine. Triệu chứng phía trang chỉ là `TypeError: Failed to fetch` — không
# một chữ nào nói «CORS», đúng kiểu bẫy đã ngốn cả buổi với `X-Design-Id` ở service.py. Cùng
# cái bẫy ấy sập với `PORT=5180 npm run dev` (`app/vite.config.ts` đọc `PORT`).
#
# CHỌN «CỬA CÓ CHÌA», KHÔNG NỚI CHÍNH SÁCH: biến không đặt ⇒ `_DEV_EXTRA` rỗng ⇒ tập cho phép
# giống hệt bản xuất xưởng, byte-vì-byte. Bản cài KHÔNG có chỗ nào đặt biến này; chỉ harness đo
# đạc đặt, và chỉ cho ĐÚNG cổng nó vừa dựng. Chìa méo ⇒ rỗng, KHÔNG BAO GIỜ «mở đại cho xong».
#
# ĐỌC MỘT LẦN lúc nạp module: engine là tiến trình con mới mỗi lượt đo nên env không đổi giữa
# chừng, và một request không phải trả tiền parse lại. Hệ quả phải biết trước: đặt biến khi
# engine ĐÃ chạy thì không có tác dụng — đó là hợp đồng, và `engine/tests/test_cors_policy.py`
# phải `importlib.reload` chính vì thế.
#
# ĐÃ CÂN NHẮC VÀ BỎ: nới thẳng cửa đọc sang «mọi host loopback» cho giống cửa GHI ở cuối file.
# Cửa ghi mù (trang gây được tác dụng phụ nhưng không đọc được gì); cửa đọc thì moi được đường
# ảnh, preset, danh sách file ra ngoài — khác hạng. Sự hẹp ấy là quyết định có chủ ý 31/08
# (chú thích CORS ở `service._send`); nới nó là việc của Boss, không phải hệ quả phụ của một món
# nợ đo đạc.
def _chia_do() -> frozenset[str]:
    """Đọc `SKY_CORS_DEV_ORIGIN` thành TỐI ĐA MỘT origin loopback; chìa không hợp lệ ⇒ rỗng."""
    raw = (os.environ.get("SKY_CORS_DEV_ORIGIN") or "").strip()
    if not raw:
        return frozenset()
    try:
        u = urlsplit(raw)
    except ValueError:                           # origin méo mó ⇒ không mở gì
        return frozenset()
    if u.scheme.lower() != "http":
        return frozenset()                       # https/tauri/file — không phải đường dev
    if u.path or u.query or u.fragment or "@" in u.netloc:
        return frozenset()                       # phải là ORIGIN TRẦN, đúng thứ trình duyệt gửi
    host = (u.hostname or "").lower()
    if host not in _HOST_LOOPBACK and not host.endswith(".localhost"):
        return frozenset()                       # chỉ loopback — chìa không mở nổi một host ngoài
    try:
        cong = u.port
    except ValueError:                           # cổng không phải số, hoặc ngoài dải 0–65535
        return frozenset()
    if cong is None or not (1024 <= cong <= 65535):
        return frozenset()                       # phải nói RÕ cổng, và không đụng cổng đặc quyền
    # `hostname` lột ngoặc của IPv6 (`http://[::1]:5199` → `::1`) còn trình duyệt thì LUÔN gửi
    # nguyên ngoặc. Trả ngoặc lại, không thì so khớp tuyệt đối bên dưới không bao giờ khớp.
    ten = f"[{host}]" if ":" in host else host
    return frozenset({f"http://{ten}:{cong}"})


_DEV_EXTRA = _chia_do()


def allowed_cors_origin(origin: str | None) -> str | None:
    """Return an exact trusted origin, or ``None`` when no CORS header should be sent."""
    if origin in _ALLOWED or origin in _DEV_EXTRA:
        return origin
    return None


# ═════════════════════════════════════════════════════════════════════════════════════════════
# CỬA VÀO CỦA REQUEST GHI — KHÁC HẲN CỬA ĐỌC PHÍA TRÊN (ASTRA-AUD-005, 06/09/2026)
# ═════════════════════════════════════════════════════════════════════════════════════════════
# `allowed_cors_origin` quyết định trình duyệt có được ĐỌC phản hồi không. Nó KHÔNG quyết định
# request có được CHẠY không — và hai thứ đó bị lẫn vào nhau suốt từ 31/08.
#
# ĐO THẬT 06/09, Chrome 152 trên macOS 27, trang `file://`, engine thật ở 127.0.0.1:8977:
#
#     fetch('http://127.0.0.1:8977/presets', {method:'POST',
#           headers:{'Content-Type':'text/plain'}, body:'{"section":"color",…}'})
#
#   → nhánh `mode:'no-cors'`  : phản hồi `opaque:0`  (trang không đọc được gì)
#   → nhánh CORS mặc định     : `TypeError: Failed to fetch` (trang không đọc được gì)
#   → **ĐĨA: cả HAI file preset đều đã được ghi.**
#
# Đó là toàn bộ vấn đề trong một dòng: CORS chặn ĐỌC PHẢN HỒI, không chặn TÁC DỤNG PHỤ. Một
# `POST` + `Content-Type: text/plain` là "simple request" — trình duyệt gửi thẳng, không hỏi
# preflight, nên `do_OPTIONS` không bao giờ được hỏi ý kiến.
#
# LUẬT CHỌN Ở ĐÂY — «chỉ máy này mới được đổi dữ liệu», KHÔNG phải «phải có token»:
#   · KHÔNG có header `Origin`  ⇒ CHO. Đó là curl, là bộ kiểm, là mọi client không phải trình
#     duyệt. Thêm auth cho nhóm này là làm gãy đúng những client hợp lệ mà không đổi được gì:
#     ai chạy được lệnh trên máy thì cũng sửa được thẳng file preset.
#   · Scheme KHÔNG phải http/https ⇒ CHO. `tauri://localhost` là vỏ app; không một trang web nào
#     giả được scheme ấy (trình duyệt tự đặt `Origin`, JS không ghi đè được).
#   · http/https tới HOST LOOPBACK (`localhost`, `127.0.0.0/8`, `::1`, và mọi `*.localhost` mà
#     RFC 6761 buộc phải về loopback) ⇒ CHO. Đây là dev `http://localhost:5174` — đúng thứ CSP
#     `connect-src http://127.0.0.1:* http://localhost:*` đã khai — và cũng là vỏ webview trên
#     những nền dùng `http://tauri.localhost`.
#   · Còn lại — kể cả `null` (trang `file://`, iframe sandbox: CHÍNH cái đã ghi được preset
#     trong phép đo trên) ⇒ CẤM.
#
# GIỚI HẠN, ghi thẳng ra: luật này KHÔNG chặn một trang chạy sẵn trên `http://localhost:<cổng
# khác>` của chính máy Đại ca. Đó là cái giá phải trả để giữ cửa dev, và mối đe doạ ở đó đã là
# «có thứ lạ đang chạy trong máy» — mức khác hẳn với «mở nhầm một trang web».
#
# ═════════════════════════════════════════════════════════════════════════════════════════════
# ĐO: MỘT TRANG `https` CÔNG KHAI THẬT, KHÔNG PHẢI `file://`
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Máy đo: `app/scripts/retouch/chrome/do-lna.mjs` (+ bia `engine-lna.py`) — Chrome 152.0.7977.76
# spawn THẲNG, hồ sơ tạm, `--disable-extensions`; engine THẬT (`service.Handler`) ở cổng hệ cấp,
# preset vào thư mục tạm. Lượt 06/09 hỏng vì đi qua trình duyệt do harness lái và ăn
# `ERR_BLOCKED_BY_CLIENT` — mã ấy nghĩa là MỘT TIỆN ÍCH chặn, tức phép đo ấy đo tiện ích chứ
# không đo Chrome. Trang https là `https://example.com`: IP CÔNG KHAI thật, không phải một tên
# `*.localhost` giả trang. Ba chân đo CÙNG MỘT LƯỢT, ba cái đồng hồ khác nhau:
#
#                                    ① ĐĨA    ② Chrome nói                       ③ engine nói
#   A  http://127.0.0.1:<cổng khác>  2 file   (không chặn phát nào)               —
#   B  file://           (null)      0 file   MissingAllowOriginHeader            chặn 'null' ×2
#   C  https://example.com           0 file   LocalNetworkAccessPermissionDenied  (không thấy gì)
#
# Chân A là ĐỐI CHỨNG DƯƠNG: ra 0 file ở đó ⇒ máy đo hỏng ⇒ vứt cả lượt (không có nó thì mọi
# số 0 ở chân C chỉ chứng minh «JS không chạy»).
#
# CHÂN C: Chrome 152 TỰ CHẶN trước khi request rời trình duyệt — «Permission was denied for this
# request to access the `loopback` address space». TIN MỪNG, NHƯNG KHÔNG PHẢI CHỖ DỰA: đó là một
# QUYỀN CỦA NGƯỜI DÙNG (Chrome biết `Browser.setPermission{local-network-access}`), người dùng
# bấm CHO là nó mở; Safari, Chrome cũ và webview nhúng thì chưa chắc có.
#
# NÊN PHẢI ĐO ĐÚNG CÁI TRƯỜNG HỢP «NGƯỜI DÙNG ĐÃ BẤM CHO» — chạy lại với lớp LNA của Chrome tắt
# (`LNA_TAT_CHAN=LocalNetworkAccessChecks`, đã tách riêng từng cờ để biết ĐÚNG cờ nào cầm dao:
# một mình cờ ấy là đủ, ba cờ PNA họ hàng không đổi gì); đây mới là phép đo nói được về MÃ NÀY:
#   C  https://example.com   0 file   MissingAllowOriginHeader   chặn 'https://example.com' ×2
# Request tới được engine thật và chết ở đúng cửa dưới đây. Phía trang vẫn nhận
# `type=opaque status=0` — ĐÚNG cái vỏ đã lừa cả nhóm hôm 06/09: không đọc nổi một byte mà vẫn
# ghi được. Lần này đĩa sạch.
#
# ĐỐI CHỨNG ĐỎ CHẠY THẬT (`LNA_TAT_CUA=1 LNA_TAT_CHAN=1` — tháo chính cửa này, giữ nguyên phần
# còn lại): B ghi 2 file, C ghi 2 file (`lna-c-cors.json`, `lna-c-nocors.json`). Tức một trang
# https công khai GHI ĐƯỢC vào engine khi không có cửa này — AUD-005 tái hiện được từ một origin
# công khai thật, và cửa này là thứ DUY NHẤT đứng giữa. Cùng ngày, `pytest
# tests/test_bien_request_ghi.py`: 17 phép xanh; tháo cửa ⇒ 10 đỏ.
#
# CHƯA ĐO, cần tay người (xem cuối `do-lna.mjs`): hộp hỏi quyền THẬT của Chrome — cả headless
# lẫn cửa sổ thật đều tự bấm CHẶN khi không có cử chỉ người dùng — và Safari 27, vì
# `safaridriver --enable` là một lệnh phải do chủ máy chạy.
#
# ĐÃ CÂN NHẮC VÀ BỎ: ① kiểm `Content-Type` phải là JSON — `/import`, `/design/layer` gửi BYTE THÔ
# với kiểu riêng, một luật chung là chặn nhầm chính chúng; ② token phiên host→UI —
# thêm một hợp đồng phải giữ đồng bộ ở ba tầng để đổi lấy đúng cái mà luật loopback đã cho.

# (`_HOST_LOOPBACK` đã dời lên đầu file 08/09 — cửa đọc nay cũng cần nó.)


def duoc_doi_du_lieu(origin: str | None) -> bool:
    """`True` khi request được phép CHẠY một handler có tác dụng phụ (POST/PUT/DELETE).

    Đọc `origin` nguyên văn từ header — người gọi không phải chuẩn hoá gì.
    """
    if origin is None or not origin.strip():
        return True                              # không phải trình duyệt
    o = origin.strip()
    if o.lower() == "null":
        return False                             # file:// hoặc iframe sandbox — không phải app

    from urllib.parse import urlsplit

    u = urlsplit(o)
    if u.scheme.lower() not in ("http", "https"):
        return True                              # tauri:// và họ hàng scheme riêng của webview
    try:
        host = (u.hostname or "").lower()
    except ValueError:                           # origin méo mó ⇒ không phải client hợp lệ
        return False
    if host in _HOST_LOOPBACK or host.endswith(".localhost"):
        return True
    try:
        from ipaddress import ip_address

        return ip_address(host).is_loopback      # cả dải 127.0.0.0/8, không chỉ 127.0.0.1
    except ValueError:
        return False
