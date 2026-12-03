# -*- coding: utf-8 -*-
"""
Làn R2 (26/09) — `/landmarks` đo trên phiên NÉT đang có của ảnh thay vì dựng phiên riêng ở khổ app xin (1600/1601), thứ
tranh CPU/GIL với khung kéo đầu tiên sau đổi ảnh (vết native — xem `service._kho_landmarks`).
Chỉ đọc KHOÁ sổ phiên ⇒ phép thử dùng khoá giả, không dựng model.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))
from retouch import pipeline  # noqa: E402
from server import service  # noqa: E402


def test_landmarks_mot_luot_bay():
    """Ba lượt TRÙNG khoá tới lúc lượt đầu đang tính ⇒ tính MỘT lần, cả ba nhận cùng kết quả; khoá khác ⇒ tính riêng; lượt
    đầu ném ⇒ lượt chờ nhận cùng lỗi; xong thì không giữ gì (lượt sau tính lại). Đối chứng: `dot_bien.py`-kiểu thay hàm
    bằng bản không gom ⇒ đếm 3 (xem cuối phép thử)."""
    import threading
    import time
    dem = []
    mo = threading.Event()

    def tinh():
        dem.append(1)
        mo.wait(5)
        return {'n': len(dem)}

    def goi(ra, kho=1800, f=tinh):
        try:
            ra.append(service._landmarks_mot_luot('/x/a.jpg', {'crop': {'angle': 1}}, kho, f))
        except Exception as e:  # noqa: BLE001
            ra.append(e)

    ra: list = []
    ts = [threading.Thread(target=goi, args=(ra,)) for _ in range(3)]
    for t in ts:
        t.start()
    time.sleep(0.2)
    khac: list = []
    t_khac = threading.Thread(target=goi, args=(khac, 1600))
    t_khac.start()
    time.sleep(0.2)
    mo.set()
    for t in ts + [t_khac]:
        t.join(5)
    assert len(dem) == 2, f'lượt trùng khoá tính lại: {len(dem)} lần (mong 2: một cho khoá 1800, một cho 1600)'
    assert len(ra) == 3 and all(r is ra[0] for r in ra), ra
    assert not service._LM_BAY, 'giữ khoá sau khi xong'
    # Lỗi của lượt đầu tới được lượt chờ.
    mo.clear()
    loi: list = []

    def hong():
        mo.wait(5)
        raise RuntimeError('hỏng')
    ts = [threading.Thread(target=goi, args=(loi, 1800, hong)) for _ in range(2)]
    for t in ts:
        t.start()
    time.sleep(0.2)
    mo.set()
    for t in ts:
        t.join(5)
    assert len(loi) == 2 and all(isinstance(e, RuntimeError) for e in loi), loi
    # Đối chứng: không gom (gọi thẳng) ⇒ ba lượt tính ba lần — thước đếm phân biệt được.
    dem.clear()
    mo.set()
    for _ in range(3):
        tinh()
    assert len(dem) == 3


def test_kho_landmarks_dung_phien_net_san():
    goc = dict(pipeline._SESSIONS)
    try:
        pipeline._SESSIONS.clear()
        a, b = '/x/anh-a.jpg', '/x/anh-b.jpg'
        # Chưa có phiên ⇒ khổ app xin (hành vi cũ).
        assert service._kho_landmarks(a, 1600) == 1600
        # Chỉ phiên NHÁP (tầng tương tác) hoặc phiên của ảnh KHÁC ⇒ vẫn khổ xin: không đo trên khung tạm.
        pipeline._SESSIONS[(a, 1116, True)] = object()
        pipeline._SESSIONS[(b, 1800, False)] = object()
        assert service._kho_landmarks(a, 1600) == 1600
        # Có phiên NÉT của chính ảnh ⇒ dùng khổ ấy (lớn nhất nếu nhiều), không dựng phiên 1600 riêng.
        pipeline._SESSIONS[(a, 1800, False, 'sau')] = object()
        pipeline._SESSIONS[(a, 900, False)] = object()
        assert service._kho_landmarks(a, 1600) == 1800
        assert service._kho_landmarks(a, 1601) == 1800
        # Khổ xin đã có phiên ⇒ giữ nguyên.
        pipeline._SESSIONS[(a, 1600, False)] = object()
        assert service._kho_landmarks(a, 1600) == 1600
    finally:
        pipeline._SESSIONS.clear()
        pipeline._SESSIONS.update(goc)


if __name__ == "__main__":
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
