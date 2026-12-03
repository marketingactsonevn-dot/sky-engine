"""
HM-KT-20 · MỘT luật che, HAI nơi áp (26/09).

`engine/server/nhatky.py::rut_gon_nhay_cam` che log engine Ở NGUỒN; `app/src-tauri/src/vongdoi.rs::che_nhay_cam`
che BẢN CHÉP `engine-stderr.log` + `sessions/*.json` trong gói «Gửi log». Hai bản đọc CÙNG fixture
`che_nhay_cam.json` (bản Rust: cargo test `che_nhay_cam_khop_fixture_chung`) ⇒ một bên đổi luật mà bên kia
không theo là đỏ ở đúng bên chưa theo.

Chạy:  engine/.venv/bin/python -m pytest -q tests/test_che_chung.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))

import nhatky  # noqa: E402

FIXTURE = Path(__file__).parent / "che_nhay_cam.json"


def test_fixture_chung_khop_nhatky(monkeypatch) -> None:
    d = json.loads(FIXTURE.read_text(encoding="utf-8"))
    monkeypatch.setattr(nhatky, "_thu_muc_nha", lambda: d["nha"])
    lech = [(vao, nhatky.rut_gon_nhay_cam(vao), ra) for vao, ra in d["ca"] if nhatky.rut_gon_nhay_cam(vao) != ra]
    assert not lech, lech
    # Đối chứng: fixture phải có cả ca BỊ che lẫn ca giữ nguyên, và không ca «bị che» nào còn thư mục nhà giả.
    assert sum(v != r for v, r in d["ca"]) >= 10 and sum(v == r for v, r in d["ca"]) >= 5
    assert not [r for _, r in d["ca"] if d["nha"] in r]


if __name__ == "__main__":
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
