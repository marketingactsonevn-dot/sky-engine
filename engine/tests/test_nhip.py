"""
DÒ NHỊP NHẠC (mũi C, 23/08/2026) — `retouch/nhip.py`.

Chín phép thử. Mỗi phép canh một chỗ có thể hỏng IM LẶNG, và mỗi phép đều có ĐỐI CHỨNG (luật
mẫu-số-0 của repo: một phép thử không thể trượt thì tệ hơn không có phép thử):

  1. BPM đúng trên click track dựng bằng numpy, 5 tempo × 2 pha — ±1 BPM. Đối chứng: cùng phép
     đo phải PHÂN BIỆT được 120 với 128, nếu không thì nó chỉ đang đọc ra hằng số 120.
  2. PHA đúng: mốc nhịp đầu tiên lệch mốc thật ≤ 50 ms — chính trần của phép nghiệm thu mũi C.
     Đây là phép đã bắt được bug thật trong phiên: lấy mép trái cửa sổ STFT làm mốc thời gian
     cho lệch −40 ms đều đặn trên mọi tempo, và không có một lỗi nào bật lên.
  3. Lưới nhịp ĐỀU: khoảng cách hai mốc liền nhau lệch chuẩn < 1 ms (nó là một lưới sinh từ
     một chu kỳ, không phải một danh sách đỉnh dò rời rạc).
  4. IM LẶNG KHÔNG SINH RA NHỊP. `bpm = 0`, `nhip = []`. Bịa một lưới 120 BPM cho một file
     câm là loại nói dối tệ nhất ở đây, vì nó trông y hệt một phép đo thành công.
  5. Đầu vào quá ngắn cũng thế — và KHÔNG ném.
  6. NaN/Inf từ một bộ giải mã hỏng không được ra một BPM trông hợp lệ.
  7. `tinCay` thật sự phân biệt nhạc có nhịp với NHIỄU TRẮNG. Không có phép này thì `tinCay`
     có thể là một số trang trí, mà cả thiết kế của tính năng dựa vào việc nó hiện ra mặt.
  8. Bất biến chống LỖI QUÃNG TÁM đúng chiều: không bao giờ trả GẤP ĐÔI tempo thật (cắt vào
     phách lẻ). Nhịp đôi (một nửa) là hành vi đã biết và chấp nhận — xem docstring `nhip.py`.
  9. Thời gian chạy bài 4 phút — con số phải ghi vào báo cáo, in ra chứ không assert cứng
     (máy khác thì khác; assert một hằng thời gian là gate đỏ ngẫu nhiên).
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import nhip                                   # noqa: E402

SR = 22050


def click_track(bpm: float, giay: float, pha: float = 0.0, sr: int = SR) -> np.ndarray:
    """
    Nhạc thử: nền sine 110 Hz + một xung nhiễu tắt dần 30 ms mỗi nhịp.

    Vì sao CÓ nền sine: một chuỗi xung trên nền im lặng tuyệt đối là bài toán dễ hơn nhạc thật
    ở đúng chỗ khó (trừ nền của onset envelope). Nền sine bắt phép trừ nền phải thực sự làm việc.
    Hạt giống của nhiễu khoá theo chỉ số nhịp nên click track là TẤT ĐỊNH — hai lần chạy gate
    cho hai kết quả khác nhau là một gate không dùng được.
    """
    n = int(giay * sr)
    t = np.arange(n) / sr
    x = (0.05 * np.sin(2 * np.pi * 110.0 * t)).astype(np.float32)
    chu_ky = 60.0 / bpm
    L = int(0.03 * sr)
    bao = np.exp(-np.arange(L) / (0.006 * sr)).astype(np.float32)
    k = 0
    while pha + k * chu_ky < giay:
        i = int((pha + k * chu_ky) * sr)
        het = min(n, i + L)
        if het > i:
            xung = np.random.RandomState(k % 97).randn(het - i).astype(np.float32)
            x[i:het] += 0.8 * bao[: het - i] * xung
        k += 1
    return x


def lech_pha_ms(ket_qua: dict, pha_that: float) -> float:
    """Lệch của mốc nhịp ĐẦU TIÊN so với lưới thật, quy về khoảng (−T/2, T/2], tính bằng ms."""
    chu_ky = 60.0 / ket_qua["bpm"]
    d = (ket_qua["nhip"][0] - pha_that) % chu_ky
    if d > chu_ky / 2:
        d -= chu_ky
    return d * 1000.0


TEMPO = [76.0, 90.0, 120.0, 128.0, 140.0]
PHA = [0.0, 0.137]


@pytest.mark.parametrize("bpm", TEMPO)
@pytest.mark.parametrize("pha", PHA)
def test_bpm_dung_tren_click_track(bpm: float, pha: float) -> None:
    r = nhip.phan_tich(click_track(bpm, 60.0, pha), SR)
    assert abs(r["bpm"] - bpm) <= 1.0, f"{bpm} BPM → {r['bpm']}"


def test_phep_do_bpm_co_phan_biet_duoc_hai_tempo_gan_nhau() -> None:
    """ĐỐI CHỨNG cho phép trên: nếu nó chỉ trả hằng số thì hai tempo cách 8 BPM sẽ ra bằng nhau."""
    a = nhip.phan_tich(click_track(120.0, 60.0), SR)["bpm"]
    b = nhip.phan_tich(click_track(128.0, 60.0), SR)["bpm"]
    assert b - a > 6.0, f"120 → {a}, 128 → {b}: phép đo không phân biệt được hai tempo"


@pytest.mark.parametrize("bpm", TEMPO)
@pytest.mark.parametrize("pha", PHA)
def test_pha_lech_duoi_50ms(bpm: float, pha: float) -> None:
    r = nhip.phan_tich(click_track(bpm, 60.0, pha), SR)
    d = lech_pha_ms(r, pha)
    assert abs(d) <= 50.0, f"{bpm} BPM pha {pha}s → lệch {d:+.1f} ms (trần 50)"


def test_luoi_nhip_deu() -> None:
    r = nhip.phan_tich(click_track(120.0, 60.0), SR)
    khoang = np.diff(np.asarray(r["nhip"]))
    assert khoang.size > 50, "quá ít mốc nhịp để nói được điều gì"
    assert float(khoang.std()) < 0.001, f"lưới không đều: std {khoang.std() * 1000:.2f} ms"


def test_im_lang_khong_sinh_ra_nhip() -> None:
    r = nhip.phan_tich(np.zeros(SR * 10, dtype=np.float32), SR)
    assert r["bpm"] == 0.0 and r["nhip"] == [] and r["tinCay"] == 0.0
    # …nhưng thời lượng vẫn phải đúng: đó là thứ app dùng để nói «file này dài bao nhiêu».
    assert abs(r["thoiLuong"] - 10.0) < 1e-3


def test_qua_ngan_thi_tra_rong_chu_khong_nem() -> None:
    r = nhip.phan_tich(np.zeros(64, dtype=np.float32), SR)
    assert r["bpm"] == 0.0 and r["nhip"] == []


def test_nan_inf_khong_ra_bpm_trong_hop_le() -> None:
    x = click_track(120.0, 20.0)
    x[1000:1010] = np.nan
    x[2000] = np.inf
    r = nhip.phan_tich(x, SR)
    assert np.isfinite(r["bpm"]) and np.isfinite(r["tinCay"])
    assert all(np.isfinite(t) for t in r["nhip"])


def test_tincay_phan_biet_nhac_co_nhip_voi_nhieu_trang() -> None:
    co_nhip = nhip.phan_tich(click_track(120.0, 60.0), SR)["tinCay"]
    nhieu = np.random.RandomState(7).randn(SR * 60).astype(np.float32) * 0.2
    khong_nhip = nhip.phan_tich(nhieu, SR)["tinCay"]
    assert co_nhip > 0.5, f"click track chỉ được {co_nhip} độ tin cậy"
    assert co_nhip - khong_nhip > 0.3, (
        f"tinCay không phân biệt được nhịp ({co_nhip}) với nhiễu ({khong_nhip}) — nó đang là "
        "một con số trang trí, mà cả thiết kế của tính năng dựa vào chỗ nó hiện ra mặt"
    )


@pytest.mark.parametrize("bpm", TEMPO)
def test_khong_bao_gio_tra_gap_doi_tempo_that(bpm: float) -> None:
    """
    Chiều NGUY HIỂM của lỗi quãng tám. Trả gấp đôi là mốc nhịp rơi vào PHÁCH LẺ — cú cắt lệch
    nửa nhịp khỏi trống. Trả một nửa thì mốc vẫn là mốc thật, chỉ thưa hơn (xem `nhip.py`).
    """
    ra = nhip.phan_tich(click_track(bpm, 60.0), SR)["bpm"]
    assert ra < bpm * 1.5, f"{bpm} BPM → {ra}: đã nhân đôi tempo, cắt sẽ rơi vào phách lẻ"


def test_thoi_gian_bai_bon_phut() -> None:
    x = click_track(120.0, 240.0)
    t0 = time.perf_counter()
    r = nhip.phan_tich(x, SR)
    dt = (time.perf_counter() - t0) * 1000.0
    print(f"\n  bài 240 s → {dt:.0f} ms, BPM {r['bpm']}, {len(r['nhip'])} mốc nhịp")
    assert abs(r["bpm"] - 120.0) <= 1.0
    # Trần rộng gấp mười số đo (511 ms trên máy dựng) — đây là lưới an toàn chống một lượt
    # viết lại làm nó thành O(n²), không phải một phép đo hiệu năng.
    assert dt < 5000.0, f"dò nhịp bài 4 phút mất {dt:.0f} ms — có gì đó đã thành bậc hai"


# ── CHẠY THẲNG BẰNG `python tests/test_nhip.py` ───────────────────────────────────────────────
# VÌ SAO PHẢI CÓ KHỐI NÀY: `tests/run_all.py` gom cả bộ bằng cách chạy `python <file>` và tin vào
# exit code — docstring của nó nói thẳng «mỗi file test của repo tự chạy được bằng `python <file>`
# và tự nói ĐẠT/HỎNG». File này viết theo lối pytest (`@pytest.mark.parametrize`, không có hàm
# `main()`), nên chạy thẳng thì Python chỉ ĐỊNH NGHĨA 9 hàm test rồi thoát 0: không một assert nào
# chạy, và `run_all.py` báo XANH kể cả khi `retouch/nhip.py` bị xoá ruột. Một phép thử không thể
# trượt thì tệ hơn không có phép thử — đúng luật mẫu-số-0 mà chính docstring đầu file viện dẫn.
# Uỷ nhiệm cho pytest thay vì chép tay một runner: chép tay là phải tự diễn giải parametrize, tức
# một bộ chạy thứ hai lệch dần khỏi bộ thật.
if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
