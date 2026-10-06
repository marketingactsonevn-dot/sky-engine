"""Extractor cho trang phimsexai.com dùng player nhúng riêng.

Website này không đặt URL media trên trang bài viết. Trang ngoài chỉ chứa iframe `/player/<id>`;
trang player mới liệt kê các mirror trong thuộc tính `data-link`. Generic extractor của yt-dlp
không đi qua hai lớp đó nên báo Unsupported URL dù video vẫn phát trong trình duyệt.

Hai extractor dưới đây chỉ nhận đúng domain này. Vì vậy chúng không thay đổi extractor chính chủ
của YouTube, Facebook, TikTok, Instagram hoặc bất kỳ website nào khác.
"""

import html

from yt_dlp.extractor.common import InfoExtractor
from yt_dlp.utils import determine_ext, url_or_none


class PhimSexAiIE(InfoExtractor):
    _VALID_URL = r'https?://(?:www\.)?phimsexai\.com/(?!player/)(?P<id>[^/?#]+)/?'

    def _real_extract(self, url):
        video_id = self._match_id(url)
        webpage = self._download_webpage(url, video_id)
        player_url = self._search_regex(
            r'<iframe[^>]+src=["\'](?P<url>https?://(?:www\.)?phimsexai\.com/player/\d+)["\']',
            webpage,
            'embedded player URL',
            group='url',
        )
        json_ld = self._search_json_ld(webpage, video_id, default={})
        return {
            '_type': 'url_transparent',
            'url': player_url,
            'ie_key': PhimSexAiPlayerIE.ie_key(),
            'id': video_id,
            'title': json_ld.get('title') or json_ld.get('name') or self._html_extract_title(webpage),
            'description': json_ld.get('description'),
            'thumbnail': url_or_none(json_ld.get('thumbnail')) or url_or_none(json_ld.get('thumbnailUrl')),
        }


class PhimSexAiPlayerIE(InfoExtractor):
    _VALID_URL = r'https?://(?:www\.)?phimsexai\.com/player/(?P<id>\d+)'

    def _real_extract(self, url):
        video_id = self._match_id(url)
        webpage = self._download_webpage(url, video_id)
        # Lấy toàn bộ mirror để yt-dlp còn đường dự phòng khi một CDN tạm lỗi; các trang video
        # khác trên domain này dùng cùng cấu trúc.
        links = [html.unescape(link) for link in self._find_media_links(webpage)]

        formats = []
        seen = set()
        for index, media_url in enumerate(links, 1):
            if media_url in seen:
                continue
            seen.add(media_url)
            ext = determine_ext(media_url)
            if ext not in ('mp4', 'm3u8'):
                continue
            fmt = {
                'url': media_url,
                'format_id': f'mirror-{index}',
                'http_headers': {'Referer': url},
            }
            if ext == 'm3u8':
                fmt.update({'ext': 'mp4', 'protocol': 'm3u8_native'})
            else:
                fmt['ext'] = ext
            formats.append(fmt)

        if not formats:
            self.raise_no_formats('The embedded player did not expose a downloadable media URL')

        return {
            'id': video_id,
            'title': self._html_extract_title(webpage, default=f'Video {video_id}'),
            'formats': formats,
            'http_headers': {'Referer': url},
        }

    @staticmethod
    def _find_media_links(webpage):
        # Dùng generator để tránh tạo thêm một danh sách lớn khi player có nhiều mirror.
        import re
        for match in re.finditer(r'data-link=["\']([^"\']+)["\']', webpage):
            yield match.group(1)
