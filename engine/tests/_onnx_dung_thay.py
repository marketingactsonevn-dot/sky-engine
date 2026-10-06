# -*- coding: utf-8 -*-
"""
MODEL ĐỨNG THAY cho bộ kiểm phóng to video (HM-AI-30) — một file ONNX ×4 viết TAY bằng protobuf.

Vì sao viết tay: venv engine cố ý không có gói `onnx` (chỉ có runtime), và bộ kiểm đường video phải
chạy được trên máy CHƯA tải `realesr-general-x4v3.onnx`. Model đứng thay có ĐÚNG hợp đồng vào/ra của
Real-ESRGAN (tên `input`, NCHW, RGB float32 0..1, khổ vào động, ra ×4) nhưng KHÔNG có trọng số học:
`Resize(nearest, ×4)` — tuỳ chọn `dao=True` thêm `1 − x` để phép thử CHỨNG MINH mạng thật sự được
chạy trên từng khung (Lanczos không bao giờ đảo màu). Nó đo đường ống, KHÔNG đo chất lượng.

Mã hoá protobuf tối thiểu: varint + trường độ dài; số hiệu trường theo `onnx.proto` (IR 8, opset 17).
"""
from __future__ import annotations

import struct


def _varint(n: int) -> bytes:
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        if n:
            out.append(b | 0x80)
        else:
            out.append(b)
            return bytes(out)


def _khoa(so: int, kieu: int) -> bytes:
    return _varint((so << 3) | kieu)


def _v(so: int, n: int) -> bytes:                 # trường varint
    return _khoa(so, 0) + _varint(n)


def _b(so: int, du_lieu: bytes | str) -> bytes:   # trường độ dài
    if isinstance(du_lieu, str):
        du_lieu = du_lieu.encode("utf-8")
    return _khoa(so, 2) + _varint(len(du_lieu)) + du_lieu


def _tensor_float(ten: str, dims: list[int], gia: list[float]) -> bytes:
    # TensorProto: dims=1, data_type=2 (FLOAT=1), name=8, raw_data=9
    return (b"".join(_v(1, d) for d in dims) + _v(2, 1) + _b(8, ten)
            + _b(9, struct.pack(f"<{len(gia)}f", *gia)))


def _value_info(ten: str, dims: list[int | str]) -> bytes:
    # ValueInfoProto{name=1, type=2{tensor_type=1{elem_type=1, shape=2{dim=1{value=1|param=2}}}}}
    shape = b"".join(_b(1, _v(1, d) if isinstance(d, int) else _b(2, d)) for d in dims)
    return _b(1, ten) + _b(2, _b(1, _v(1, 1) + _b(2, shape)))


def _node(op: str, vao: list[str], ra: list[str], ten: str, attrs: bytes = b"") -> bytes:
    # NodeProto: input=1, output=2, name=3, op_type=4, attribute=5
    return b"".join(_b(1, x) for x in vao) + b"".join(_b(2, x) for x in ra) + _b(3, ten) + _b(4, op) + attrs


def _attr_str(ten: str, gia: str) -> bytes:
    # AttributeProto: name=1, s=4, type=20 (STRING=3)
    return _b(5, _b(1, ten) + _b(4, gia) + _v(20, 3))


def model_x4(dao: bool = False) -> bytes:
    """Byte của một ModelProto: `input`[1,3,H,W] → Resize nearest ×4 (→ 1 − y nếu `dao`) → `output`."""
    nodes = [_node("Resize", ["input", "", "scales"], ["y" if dao else "output"], "phong",
                   _attr_str("mode", "nearest"))]
    inits = [_tensor_float("scales", [4], [1.0, 1.0, 4.0, 4.0])]
    if dao:
        nodes.append(_node("Sub", ["mot", "y"], ["output"], "dao"))
        inits.append(_tensor_float("mot", [], [1.0]))
    graph = (b"".join(_b(1, n) for n in nodes) + _b(2, "dung-thay")
             + b"".join(_b(5, t) for t in inits)
             + _b(11, _value_info("input", [1, 3, "h", "w"]))
             + _b(12, _value_info("output", [1, 3, "h4", "w4"])))
    # ModelProto: ir_version=1, producer_name=2, graph=7, opset_import=8{domain=1, version=2}
    return _v(1, 8) + _b(2, "sky-bo-kiem") + _b(7, graph) + _b(8, _b(1, "") + _v(2, 17))


def ghi(duong: str, dao: bool = False) -> str:
    with open(duong, "wb") as f:
        f.write(model_x4(dao))
    return duong
