from __future__ import annotations

import sys
from pathlib import Path


SERVER = Path(__file__).resolve().parents[1] / "server"
sys.path.insert(0, str(SERVER))

from cors_policy import allowed_cors_origin  # noqa: E402


def test_only_real_tauri_and_configured_dev_origins_are_allowed() -> None:
    assert allowed_cors_origin("tauri://localhost") == "tauri://localhost"
    assert allowed_cors_origin("http://localhost:5174") == "http://localhost:5174"


def test_lookalike_or_untrusted_origins_are_rejected() -> None:
    for origin in (
        "",
        "null",
        "tauri://evil",
        "tauri://localhost.evil.example",
        "http://localhost.evil.example:5174",
        "http://localhost:5175",
        "https://localhost:5174",
        "http://127.0.0.1:5174",
    ):
        assert allowed_cors_origin(origin) is None, origin


# ═════════════════════════════════════════════════════════════════════════════════════════════
# CỬA CÓ CHÌA CHO BỘ ĐO (`SKY_CORS_DEV_ORIGIN`)
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Hai test ở trên KHÔNG được sửa: chúng là bằng chứng chạy được rằng chính sách xuất xưởng
# không đổi một li. Bốn test dưới canh cái chìa mới.
#
# `_DEV_EXTRA` tính MỘT LẦN lúc nạp module, nên test phải `setenv` rồi `reload`. Sự vòng vèo
# ấy là CỐ Ý — nó chứng minh đúng cái hợp đồng: chìa chỉ có tác dụng khi engine KHỞI ĐỘNG cùng
# biến ấy, không phải khi ai đó đặt biến giữa chừng.


def _nap_lai(monkeypatch, gia_tri):
    """Nạp lại `cors_policy` với `SKY_CORS_DEV_ORIGIN` bằng `gia_tri` (`None` = xoá biến)."""
    import importlib

    import cors_policy

    if gia_tri is None:
        monkeypatch.delenv("SKY_CORS_DEV_ORIGIN", raising=False)
    else:
        monkeypatch.setenv("SKY_CORS_DEV_ORIGIN", gia_tri)
    return importlib.reload(cors_policy)


def test_chia_do_mo_dung_mot_cong(monkeypatch) -> None:
    m = _nap_lai(monkeypatch, "http://localhost:5199")
    assert m.allowed_cors_origin("http://localhost:5199") == "http://localhost:5199"
    # Cửa cũ còn nguyên — chìa THÊM một origin, không THAY tập cũ.
    assert m.allowed_cors_origin("http://localhost:5174") == "http://localhost:5174"
    assert m.allowed_cors_origin("tauri://localhost") == "tauri://localhost"
    # Và KHÔNG mở gì ngoài đúng một cổng ấy — kể cả cổng liền kề hay cùng cổng khác scheme.
    for xau in (
        "http://localhost:5200",
        "https://localhost:5199",
        "http://127.0.0.1:5199",
        "http://evil.example:5199",
        "http://localhost.evil.example:5199",
        "http://localhost",
        "null",
        "",
    ):
        assert m.allowed_cors_origin(xau) is None, xau


def test_chia_meo_thi_khong_mo_gi(monkeypatch) -> None:
    """Chìa méo ⇒ tập rỗng, KHÔNG phải «mở đại cho xong»."""
    for meo in (
        "localhost:5199",                 # thiếu scheme
        "https://localhost:5199",         # https — không phải đường dev
        "tauri://evil",                   # scheme riêng: không được đẻ thêm qua env
        "http://evil.example:5199",       # host ngoài
        "http://localhost.evil.example:5199",
        "http://192.168.1.9:5199",        # LAN, không phải loopback
        "http://localhost:80",            # cổng đặc quyền
        "http://localhost",               # không nói rõ cổng
        "http://localhost:5199/duong-dan",  # phải là ORIGIN trần
        "http://localhost:5199?a=1",
        "http://user@localhost:5199",     # userinfo — trình duyệt không bao giờ gửi kiểu này
        "http://localhost:abc",           # cổng không phải số
        "http://localhost:99999",         # cổng ngoài dải
        "*",
        "   ",
    ):
        m = _nap_lai(monkeypatch, meo)
        assert m.allowed_cors_origin("http://localhost:5199") is None, meo
        assert m.allowed_cors_origin(meo) is None, meo
        # Dù chìa méo cỡ nào, tập xuất xưởng vẫn phải còn nguyên.
        assert m.allowed_cors_origin("http://localhost:5174") == "http://localhost:5174", meo


def test_cua_ghi_chi_cho_loopback_va_scheme_rieng() -> None:
    """Lưới an toàn cho HÀNH VI ĐANG CÓ của cửa GHI — trước hôm nay nó có 0 phép thử.

    Cửa ghi quyết định request CÓ CHẠY không (`duoc_doi_du_lieu`), khác hẳn cửa đọc ở trên.
    Test này phải XANH cả trước lẫn sau khi có cửa `SKY_CORS_DEV_ORIGIN`; nó đỏ nghĩa là cửa ghi bị
    nới, không phải cửa đọc sai.
    """
    from cors_policy import duoc_doi_du_lieu as cho

    assert cho(None) and cho("") and cho("   ")            # curl / bộ kiểm, không phải trình duyệt
    assert cho("tauri://localhost")                        # vỏ app
    assert cho("http://localhost:5199")
    assert cho("http://127.0.0.5:1234")                    # cả dải 127.0.0.0/8
    assert cho("http://sub.localhost:80")                  # RFC 6761
    assert not cho("null")                                 # file:// — CHÍNH ca đã ghi được preset 06/09
    assert not cho("https://evil.example")
    assert not cho("http://192.168.1.9:8977")


def test_khong_dat_bien_thi_giong_het_ban_xuat_xuong(monkeypatch) -> None:
    """Chạy CUỐI: vừa là phép thử «mặc định không đổi», vừa trả module về mặc định cho file sau."""
    m = _nap_lai(monkeypatch, None)
    assert m.allowed_cors_origin("http://localhost:5199") is None
    assert m.allowed_cors_origin("http://localhost:5174") == "http://localhost:5174"
    assert m.allowed_cors_origin("tauri://localhost") == "tauri://localhost"


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
