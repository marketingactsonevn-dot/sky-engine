"""
TIKTOK QUA HAI LỚP CHẮN — plugin extractor của yt-dlp (v4, 19/08/2026).

LỚP 1 — TẮT `impersonate` (18/08): extractor TikTok gọi cứng `impersonate=True` (curl_cffi giả
vân tay TLS trình duyệt) và WAF của TikTok chặn THẲNG vân tay đó — trả trang «Site Maintenance»
536 byte không có ô đố. Request thường nhận đúng trang đố WAF mà yt-dlp TỰ GIẢI ĐƯỢC.

LỚP 2 — «BLOCKBUSTER HEADERS» + THỬ LẠI (19/08): giải đố xong, TikTok vẫn có thể trả trang SHELL
CSR (~43KB, không có __UNIVERSAL_DATA__) khi WAF chấm điểm fingerprint theo ĐỢT — đo thật: cùng
IP, browser xem tốt mà yt-dlp «Unable to extract universal data». Bản fix chính chủ của yt-dlp
master (commit b375e1d85c, 18/08/2026 — CHƯA có trong bất kỳ bản stable nào) phá điểm fingerprint
bằng một nắm header tên-ngẫu-nhiên; đây là bản port, kèm thử lại 3 lượt — lượt 2-3 mang cookie
msToken/ttwid mà chính trang shell đã set nên hay ăn. Đo 19/08 lúc WAF siết nhất: extract 5/8
lượt, tải trọn vẹn end-to-end ra file h264 576×1024 + aac.

CÁCH NẠP: Rust thêm `--plugin-dirs <Resources>/yt-dlp-plugins` sau khi kiểm thư mục có thật
(`ytdlp_plugin_dir` trong download.rs). KHÔNG đặt cạnh binary trong Contents/MacOS — một file
.py ở đó làm codesign từ chối ký cả app. Cấu trúc BẮT BUỘC ba tầng `<gói>/yt_dlp_plugins/extractor/`.

KHI NÀO RÚT GỌN/XOÁ: khi có bản stable MỚI HƠN 2026.07.04 (fix đã merge master 18/08), nút
«Cập nhật yt-dlp» trong Control Center sẽ mang fix chính chủ về — lúc đó thử gỡ plugin bằng cách
đổi tên thư mục rồi tải một link TikTok; chạy được thì xoá. LƯU Ý sau MỖI lần update: plugin ghi
đè `_extract_web_data_and_status` — thượng nguồn đổi chữ ký method này là TikTok (và CHỈ TikTok)
vỡ; các trang khác không đi qua lớp nào ở đây.
"""

import random
import time

from yt_dlp.extractor.tiktok import TikTokIE
from yt_dlp.utils import ExtractorError


def _blockbuster_headers():
    """Nắm header tên-ngẫu-nhiên phá điểm fingerprint — port từ upstream b375e1d85c."""
    def rl(a, b):
        return ''.join(random.choices('bcdfghjklmnpqrstvwxz', k=random.randint(a, b)))
    return {rl(8, 24): rl(16, 32) for _ in range(random.randint(2, 8))}


class TikTokNoImpersonateIE(TikTokIE, plugin_name='no-impersonate'):
    def _extract_web_data_and_status(self, url, video_id, fatal=True):
        last_err = None
        for lan in range(3):
            if lan:
                self.to_screen(f'TikTok tra trang rong — thu lai voi fingerprint moi ({lan + 1}/3)')
                time.sleep(1 + lan)
            self._bb_headers = _blockbuster_headers()
            try:
                video_data, status = super()._extract_web_data_and_status(url, video_id, fatal=True)
            except ExtractorError as e:
                last_err = e
                continue
            finally:
                self._bb_headers = None
            if video_data or status != -1:
                return video_data, status
        if fatal and last_err:
            raise last_err
        return {}, -1

    def _request_webpage(self, url_or_request, *args, **kwargs):
        kwargs['impersonate'] = None
        kwargs['require_impersonation'] = False
        hdrs = getattr(self, '_bb_headers', None)
        if hdrs:
            kwargs['headers'] = {**(kwargs.get('headers') or {}), **hdrs}
        return super()._request_webpage(url_or_request, *args, **kwargs)
