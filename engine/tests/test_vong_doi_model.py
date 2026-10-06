# -*- coding: utf-8 -*-
"""
GATE ASTRA-AUD-006 (06/09/2026) — ĐỔI TRỌNG SỐ XONG, LƯỢT CHẠY KẾ PHẢI DÙNG FILE MỚI.

VÌ SAO CÓ FILE NÀY
──────────────────
Sáu module engine giữ session ONNX trong biến toàn cục sống suốt đời tiến trình
(`upscale`, `face_restore`, `segment_anything`, `detect`, `relight`, `ground`), trong khi
FILE trọng số thì Đại ca đổi được NGAY trong phiên đó bằng Trung tâm cấu hình — `esrgan.rs`,
`facerestore.rs`, `sam.rs`, `yolox.rs`, `depth.rs`, `gdino.rs` chỉ ghi `*-settings.json` rồi
trả về, không ai báo cho Python một tiếng. Ba triệu chứng ĐO ĐƯỢC, đúng ba khối dưới đây:

  ① ĐỔI KHO / THAY FILE → lượt kế vẫn chạy bằng session của file CŨ. Thẻ kho báo
     «đã cài» model mới, kết quả ra vẫn của model cũ. Không có lỗi nào hiện ra.
  ② NẠP HỎNG MỘT LẦN → cờ `_HONG` giữ mãi. Tải lại đúng file trong cùng phiên vẫn
     báo hỏng; chỉ mở lại app mới thoát.
  ③ XOÁ TRỌNG SỐ → session cũ còn nguyên, tính năng vẫn chạy trong khi thẻ kho đã báo
     «chưa cài». Hai câu trả lời trái nhau về cùng một sự thật.

ĐỐI CHỨNG ÂM nằm NGAY TRONG file: khối ④ đòi rằng file KHÔNG đổi thì `_session()` phải trả
ĐÚNG một đối tượng cũ — nếu ai «chữa» ①–③ bằng cách nạp lại mỗi lượt thì ④ đỏ. Đó là hàng
rào cho đúng điều Đại ca dặn: không reload model theo mọi thao tác UI.

MODEL DÙNG TRONG PHÉP THỬ do chính file này DỰNG RA: 80 byte ONNX một nút `Identity`, viết
tay bằng protobuf. Không mượn model thật (99–224 MB) vì gate phải chạy được ở mọi máy trong
vài giây, và vì phép này đo VÒNG ĐỜI chứ không đo chất lượng mạng.

Chạy:  engine/.venv/bin/python -m pytest tests/test_vong_doi_model.py -q     (~3 s)
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

_ENGINE = Path(__file__).resolve().parents[1]
if str(_ENGINE) not in sys.path:
    sys.path.insert(0, str(_ENGINE))


# ═════════════════════════════════════════════════════════════════════════════════════════════
# ONNX 80 BYTE VIẾT TAY — protobuf trần, không cần gói `onnx`
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Chỉ bốn message: ModelProto{ir_version, producer_name, graph, opset_import},
# GraphProto{node, name, input, output}, NodeProto{input,output,name,op_type},
# ValueInfoProto{name,type}. Đổi `ten_do_thi` là đổi BYTE của file ⇒ đổi dấu nhận dạng,
# đúng thứ phép thử cần để phân biệt «file A» với «file B».


def _varint(n: int) -> bytes:
    ra = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        if n:
            ra.append(b | 0x80)
        else:
            ra.append(b)
            break
    return bytes(ra)


def _tag(so: int, kieu: int) -> bytes:
    return _varint((so << 3) | kieu)


def _v(so: int, gia_tri: int) -> bytes:
    return _tag(so, 0) + _varint(gia_tri)


def _s(so: int, du_lieu: bytes | str) -> bytes:
    if isinstance(du_lieu, str):
        du_lieu = du_lieu.encode("utf-8")
    return _tag(so, 2) + _varint(len(du_lieu)) + du_lieu


def _kieu_tensor() -> bytes:
    shape = _s(1, _v(1, 1))                       # Dimension.dim_value = 1
    return _s(1, _v(1, 1) + _s(2, shape))         # TypeProto.tensor_type{elem_type=FLOAT, shape}


def _thong_tin(ten: str) -> bytes:
    return _s(1, ten) + _s(2, _kieu_tensor())


def onnx_nho(ten_do_thi: str = "a") -> bytes:
    """Một model ONNX HỢP LỆ, nhỏ nhất có thể: `y = Identity(x)`."""
    nut = _s(1, "x") + _s(2, "y") + _s(3, "n0") + _s(4, "Identity")
    do_thi = _s(1, nut) + _s(2, ten_do_thi) + _s(11, _thong_tin("x")) + _s(12, _thong_tin("y"))
    return _v(1, 8) + _s(2, "sky-audit") + _s(7, do_thi) + _s(8, _s(1, "") + _v(2, 13))


VOCAB_BERT = "\n".join(["[PAD]", "[UNK]", "[CLS]", "[SEP]", "[MASK]", ".", "a", "##b"]) + "\n"


# ═════════════════════════════════════════════════════════════════════════════════════════════
# BẢNG SÁU MÔ ĐUN — mỗi dòng: env kho, những file phải có trong kho, cách lấy session
# ═════════════════════════════════════════════════════════════════════════════════════════════


def _dau_tien(ket_qua):
    """`sam`/`ground` trả TUPLE mới mỗi lượt (session, tokenizer/decoder) — so `is` trên tuple
    là so vỏ, không so ruột. Lấy phần tử đầu: đúng cái session ORT phải giữ nguyên."""
    if ket_qua is None:
        return None
    return ket_qua[0] if isinstance(ket_qua, tuple) else ket_qua


def _nap(ten: str):
    from importlib import import_module

    return import_module(f"retouch.{ten}")


def _bang() -> list[tuple]:
    """(nhãn, module, env kho, {tên file: nội dung}, lấy_session)."""
    onnx = onnx_nho("a")
    up = _nap("upscale")
    return [
        ("upscale ×4 (esrgan)", up, up.ENV_KHO,
         {up.TEN_FILE[4]: onnx}, lambda m: m._session(4)),
        ("face_restore", _nap("face_restore"), "RETOUCH_FACERESTORE_KHO",
         {"restoreformer.onnx": onnx}, lambda m: m._session()),
        ("detect (yolox)", _nap("detect"), "RETOUCH_YOLOX_KHO",
         {"yolox_s.onnx": onnx}, lambda m: m._session()),
        ("relight (depth)", _nap("relight"), "RETOUCH_DEPTH_KHO",
         {"depth_anything_v2_vits.onnx": onnx}, lambda m: m._session()),
        ("segment_anything (sam)", _nap("segment_anything"), "RETOUCH_SAM_KHO",
         {"vision_encoder.onnx": onnx, "vision_encoder.onnx_data": b"",
          "prompt_encoder_mask_decoder.onnx": onnx,
          "prompt_encoder_mask_decoder.onnx_data": b""},
         lambda m: _dau_tien(m._phien())),
        ("ground (gdino)", _nap("ground"), "RETOUCH_GDINO_KHO",
         {"grounding_dino_tiny.onnx": onnx, "vocab.txt": VOCAB_BERT.encode()},
         lambda m: _dau_tien(m._phien())),
    ]


def _dung_kho(thu_muc: Path, file: dict[str, bytes], ten_do_thi: str = "a") -> None:
    thu_muc.mkdir(parents=True, exist_ok=True)
    for ten, noi_dung in file.items():
        if ten.endswith(".onnx"):
            noi_dung = onnx_nho(ten_do_thi)
        (thu_muc / ten).write_bytes(noi_dung)


@pytest.fixture(autouse=True)
def _sach():
    """Mỗi phép thử bắt đầu từ tiến trình sạch: quên hết session + env kho."""
    cu = {k: os.environ.get(k) for k in os.environ if k.startswith("RETOUCH_")}
    yield
    for nhan, mod, env, *_ in _bang():
        _quen(mod)
        os.environ.pop(env, None)
    for k, v in cu.items():
        if v is not None:
            os.environ[k] = v


def _quen(mod) -> None:
    """`reset()` nếu có; không có thì chọc thẳng biến toàn cục (upscale chưa có reset)."""
    if hasattr(mod, "reset"):
        try:
            mod.reset()
            return
        except TypeError:
            mod.reset(None)
            return
    for ten in ("_SESSION", "_ENC", "_DEC", "_TOK"):
        if hasattr(mod, ten):
            setattr(mod, ten, None)
    if isinstance(getattr(mod, "_HONG", None), set):
        mod._HONG.clear()
    elif hasattr(mod, "_HONG"):
        mod._HONG = False
    if isinstance(getattr(mod, "_SESSIONS", None), dict):
        mod._SESSIONS.clear()


def _ban_di_kem_di_cho_khac(mod, monkeypatch) -> None:
    """`relight.duong_model()` rơi về bản 99 MB đóng kèm khi kho trống — trong phép thử phải
    chặn, nếu không cú «xoá trọng số» lại đi nạp 99 MB thật."""
    if hasattr(mod, "_BAN_DI_KEM"):
        monkeypatch.setattr(mod, "_BAN_DI_KEM", Path("/khong-ton-tai/khong-co.onnx"), raising=False)


@pytest.mark.parametrize("dong", _bang(), ids=lambda d: d[0])
def test_doi_file_trong_so_thi_luot_ke_nap_lai(dong, tmp_path, monkeypatch):
    """① Thay file trong kho ⇒ lượt kế phải là session KHÁC."""
    nhan, mod, env, file, lay = dong
    _ban_di_kem_di_cho_khac(mod, monkeypatch)
    kho = tmp_path / "kho"
    _dung_kho(kho, file, "a")
    monkeypatch.setenv(env, str(kho))
    _quen(mod)

    dau = lay(mod)
    assert dau is not None, f"{nhan}: nạp lần đầu đã hỏng — phép thử vô nghĩa"

    _dung_kho(kho, file, "bbbbbbbbbb")       # cùng TÊN, khác BYTE — đúng ca «thay model»
    sau = lay(mod)
    assert sau is not None, f"{nhan}: sau khi thay file thì không nạp được"
    assert sau is not dau, (
        f"{nhan}: trọng số đã đổi mà engine vẫn trả session CŨ — "
        "kết quả ra là của model cũ trong khi thẻ kho báo model mới"
    )


@pytest.mark.parametrize("dong", _bang(), ids=lambda d: d[0])
def test_nap_hong_mot_lan_khong_duoc_nho_mai(dong, tmp_path, monkeypatch):
    """② File hỏng ⇒ nạp hỏng. Chép đè file lành trong CÙNG phiên ⇒ phải chạy lại được."""
    nhan, mod, env, file, lay = dong
    _ban_di_kem_di_cho_khac(mod, monkeypatch)
    kho = tmp_path / "kho"
    kho.mkdir(parents=True, exist_ok=True)
    for ten, noi_dung in file.items():
        (kho / ten).write_bytes(b"KHONG PHAI ONNX" if ten.endswith(".onnx") else noi_dung)
    monkeypatch.setenv(env, str(kho))
    _quen(mod)

    assert lay(mod) is None, f"{nhan}: file rác mà vẫn nạp được — phép thử vô nghĩa"

    _dung_kho(kho, file, "a")                # Đại ca tải lại đúng file, KHÔNG mở lại app
    assert lay(mod) is not None, (
        f"{nhan}: trọng số đã lành mà cờ lỗi cũ vẫn giữ — chỉ mở lại app mới thoát"
    )


@pytest.mark.parametrize("dong", _bang(), ids=lambda d: d[0])
def test_xoa_trong_so_thi_thoi_chay(dong, tmp_path, monkeypatch):
    """③ Xoá trọng số ⇒ thôi chạy. Thẻ kho báo «chưa cài» thì engine phải nói y như vậy."""
    nhan, mod, env, file, lay = dong
    _ban_di_kem_di_cho_khac(mod, monkeypatch)
    kho = tmp_path / "kho"
    _dung_kho(kho, file, "a")
    monkeypatch.setenv(env, str(kho))
    _quen(mod)

    assert lay(mod) is not None, f"{nhan}: nạp lần đầu đã hỏng — phép thử vô nghĩa"
    for ten in file:
        (kho / ten).unlink()
    assert lay(mod) is None, (
        f"{nhan}: trọng số đã bị xoá mà session cũ vẫn phục vụ — engine và thẻ kho nói trái nhau"
    )


@pytest.mark.parametrize("dong", _bang(), ids=lambda d: d[0])
def test_file_khong_doi_thi_khong_nap_lai(dong, tmp_path, monkeypatch):
    """④ ĐỐI CHỨNG ÂM cho ba khối trên: file y nguyên ⇒ mười lượt vẫn MỘT session."""
    nhan, mod, env, file, lay = dong
    _ban_di_kem_di_cho_khac(mod, monkeypatch)
    kho = tmp_path / "kho"
    _dung_kho(kho, file, "a")
    monkeypatch.setenv(env, str(kho))
    _quen(mod)

    dau = lay(mod)
    assert dau is not None, f"{nhan}: nạp lần đầu đã hỏng — phép thử vô nghĩa"
    for _ in range(10):
        assert lay(mod) is dau, (
            f"{nhan}: file không đổi mà engine nạp lại — đúng thứ Đại ca cấm "
            "(reload theo mọi thao tác UI)"
        )


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
