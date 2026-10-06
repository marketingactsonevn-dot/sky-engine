# -*- coding: utf-8 -*-
"""
GATE HM-KT-19 — lịch sử preset và `tuning.json` CHỈ GHI THÊM, quay lại được.

Phép đo đặc tả đòi: «lưu 10 lần, quay lại bản 3 ⇒ nội dung trùng bản 3, bản 10 còn trong lịch
sử; đối chứng: tắt ghi lịch sử». Bộ này dựng `ThreadingHTTPServer` thật với `service.Handler`
(cùng khuôn `test_bien_request_ghi.py`), config ghi vào `tmp_path` — KHÔNG đụng preset thật
(trong worktree `engine/config/presets` là symlink về kho chính).

Tám khối:
  1. Preset: 10 lần lưu → quay lại bản 3 → file = bản 3; bản 10 còn nguyên; dòng mới mang `tuBan: 3`.
  2. Lưu lại đúng nội dung đang có ⇒ KHÔNG đẻ dòng (luật «có khoá đổi mới ghi», Paperclip).
  3. Preset có TRƯỚC tính năng (không sổ) ⇒ lần lưu đầu chụp bản «goc» trước — cú lỡ tay đầu
     tiên cũng quay về được.
  4. Xoá để lại dấu; quay lại bản trước lúc xoá dựng lại file; quay «vào» dòng xoá ⇒ 400.
  5. Tuning: PUT ×3 → quay lại; «Khôi phục mặc định» cũng là một bản quay lại được.
  6. Trần: vượt `TRAN_DONG` ⇒ bỏ dòng CŨ NHẤT, số bản chỉ tăng, dòng giữ lại trùng từng byte.
  7. Đường dẫn: `id` lạ (`..`, thư mục chấm, tab lạ) ⇒ 400, không file nào mọc ra.
  8. Sổ hỏng (không ghi được) KHÔNG chặn lần lưu preset/tuning — sổ là lưới an toàn.
  ĐỐI CHỨNG DƯƠNG: tắt ghi lịch sử (`lich_su.ghi` → no-op) ⇒ kịch bản 1 PHẢI hỏng.
  IDENTITY: file preset ghi ra giữ đúng khuôn cũ (4 khoá, indent 2), `GET /presets` không thấy sổ.

Chạy:  engine/.venv/bin/python -m pytest tests/test_lich_su_cau_hinh.py -q     (~3 s)
"""
from __future__ import annotations

import http.client
import json
import sys
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

_ENGINE = Path(__file__).resolve().parents[1]
for _p in (str(_ENGINE), str(_ENGINE / "server")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from server import service  # noqa: E402
import lich_su_cau_hinh as lich_su  # noqa: E402


@pytest.fixture()
def engine(tmp_path, monkeypatch):
    """Engine thật, cổng 0, config ghi vào `tmp_path`."""
    monkeypatch.setattr(service, "_CONFIG_ROOT", tmp_path, raising=False)
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield httpd.server_address[1], tmp_path
    finally:
        httpd.shutdown()
        httpd.server_close()


def _goi(cong: int, method: str, duong: str, than: dict | None = None) -> tuple[int, dict]:
    c = http.client.HTTPConnection("127.0.0.1", cong, timeout=60)
    body = json.dumps(than).encode() if than is not None else None
    headers = {"Content-Type": "application/json"} if body is not None else {}
    c.request(method, duong, body=body, headers=headers)
    r = c.getresponse()
    raw = r.read()
    c.close()
    try:
        return r.status, json.loads(raw or b"{}")
    except ValueError:
        return r.status, {"raw": raw.decode("utf-8", "replace")}


def _luu(cong: int, ten: str, values: dict, muc: str = "color") -> dict:
    ma, kq = _goi(cong, "POST", "/presets", {"section": muc, "name": ten, "values": values})
    assert ma == 200, kq
    return kq["preset"]


def _lich_su(cong: int, pid: str) -> list[dict]:
    ma, kq = _goi(cong, "GET", f"/presets/history?id={pid}")
    assert ma == 200, kq
    return kq["ban"]


def _kich_ban_10_lan(cong: int, root: Path) -> None:
    """Kịch bản đặc tả. Ném AssertionError ở chỗ đầu tiên sai — đối chứng dương dựa vào đó."""
    ban = [{"color.temperature": 5000 + 100 * i, "color.tint": i, "color.enabled": True} for i in range(1, 11)]
    for v in ban:
        p = _luu(cong, "Da sáng", v)
    pid = p["id"]
    ds = _lich_su(cong, pid)
    assert [d["ban"] for d in ds] == list(range(10, 0, -1)), [d["ban"] for d in ds]
    assert ds[0]["hienTai"] and not any(d["hienTai"] for d in ds[1:])

    ma, kq = _goi(cong, "POST", "/presets/revert", {"id": pid, "ban": 3})
    assert ma == 200, kq
    tren_dia = json.loads((root / "presets" / f"{pid}.json").read_text("utf-8"))
    assert tren_dia["values"] == ban[2], "quay lại bản 3 mà file không mang nội dung bản 3"
    assert tren_dia["name"] == "Da sáng"
    assert kq["preset"]["values"] == ban[2]

    ds = _lich_su(cong, pid)
    assert ds[0]["ban"] == 11 and ds[0]["nguon"] == "quay-lai" and ds[0]["tuBan"] == 3
    so = root / "presets" / ".lich-su" / "color" / f"{pid.split('/')[1]}.jsonl"
    b10 = lich_su.lay_ban(so, 10)
    assert b10 is not None and b10["sau"] == ban[9], "bản 10 phải còn nguyên trong lịch sử"
    # Bản 3 và bản 11 cùng nội dung ⇒ cả hai «đang dùng», nút Quay lại của chúng tắt.
    assert {d["ban"] for d in ds if d["hienTai"]} == {3, 11}
    # Bản 10 quay lại được — bản bị «thay» bởi lần quay lại không mất.
    ma, kq = _goi(cong, "POST", "/presets/revert", {"id": pid, "ban": 10})
    assert ma == 200 and kq["preset"]["values"] == ban[9]


def test_luu_10_lan_quay_lai_ban_3(engine):
    cong, root = engine
    _kich_ban_10_lan(cong, root)


def test_doi_chung_tat_ghi_lich_su_thi_hong(engine, monkeypatch):
    """ĐỐI CHỨNG DƯƠNG: tắt ghi lịch sử ⇒ kịch bản trên PHẢI đỏ (nếu xanh thì phép đo mù)."""
    cong, root = engine
    monkeypatch.setattr(lich_su, "ghi", lambda *a, **k: None)
    with pytest.raises(AssertionError):
        _kich_ban_10_lan(cong, root)


def test_luu_lai_y_nguyen_khong_de_dong(engine):
    cong, _ = engine
    v = {"color.temperature": 6500}
    p = _luu(cong, "Ấm", v)
    _luu(cong, "Ấm", dict(v))
    _luu(cong, "Ấm", {"color.temperature": 6500})
    assert [d["ban"] for d in _lich_su(cong, p["id"])] == [1]
    # True ≠ 1 trong preset (công tắc ≠ thanh trượt) — so bằng JSON chứ không bằng `==` Python.
    _luu(cong, "Ấm", {"color.temperature": 6500, "x": 1})
    _luu(cong, "Ấm", {"color.temperature": 6500, "x": True})
    assert [d["ban"] for d in _lich_su(cong, p["id"])] == [3, 2, 1]


def test_preset_co_truoc_tinh_nang_duoc_chup_ban_goc(engine):
    cong, root = engine
    thu_muc = root / "presets" / "portrait"
    thu_muc.mkdir(parents=True)
    goc = {"name": "Mịn da", "section": "portrait", "created": "2026-09-01T09:00:00",
           "values": {"portrait.smooth": 40}}
    (thu_muc / "min-da.json").write_text(json.dumps(goc, ensure_ascii=False, indent=2), "utf-8")
    _luu(cong, "Mịn da", {"portrait.smooth": 90}, muc="portrait")   # cú lỡ tay đầu tiên
    ds = _lich_su(cong, "portrait/min-da")
    assert [(d["ban"], d["nguon"]) for d in ds] == [(2, "luu"), (1, "goc")]
    assert ds[0]["khoaDoi"] == ["portrait.smooth"]
    ma, kq = _goi(cong, "POST", "/presets/revert", {"id": "portrait/min-da", "ban": 1})
    assert ma == 200 and kq["preset"]["values"] == {"portrait.smooth": 40}


def test_xoa_de_lai_dau_va_dung_lai_duoc(engine):
    cong, root = engine
    p = _luu(cong, "Lạnh", {"color.temperature": 4200})
    ma, _ = _goi(cong, "DELETE", f"/presets?id={p['id']}")
    assert ma == 200 and not (root / "presets" / f"{p['id']}.json").exists()
    ds = _lich_su(cong, p["id"])
    assert [(d["ban"], d["nguon"], d["quayLaiDuoc"]) for d in ds] == [(2, "xoa", False), (1, "luu", True)]
    ma, kq = _goi(cong, "POST", "/presets/revert", {"id": p["id"], "ban": 2})
    assert ma == 400, "quay «vào» dòng xoá phải bị từ chối"
    ma, kq = _goi(cong, "POST", "/presets/revert", {"id": p["id"], "ban": 1})
    assert ma == 200 and kq["preset"]["name"] == "Lạnh"
    assert json.loads((root / "presets" / f"{p['id']}.json").read_text("utf-8"))["values"] == {"color.temperature": 4200}
    _, ds_list = _goi(cong, "GET", "/presets")
    assert [x["id"] for x in ds_list["presets"]] == [p["id"]]


def test_tuning_luu_quay_lai_va_dat_lai(engine):
    cong, root = engine
    for v in (-1.0, 1.5, 2.5):
        ma, kq = _goi(cong, "PUT", "/tuning", {"values": {"color_hi_from": v}})
        assert ma == 200, kq
    ma, kq = _goi(cong, "GET", "/tuning/history")
    assert ma == 200
    # Bản 1 = «goc» (mặc định đang chạy trước lần lưu đầu), rồi ba lần lưu.
    assert [(d["ban"], d["nguon"]) for d in kq["ban"]] == [(4, "luu"), (3, "luu"), (2, "luu"), (1, "goc")]
    assert kq["ban"][0]["khoaDoi"] == ["color_hi_from"]

    ma, kq = _goi(cong, "POST", "/tuning/revert", {"ban": 3})
    assert ma == 200 and kq["values"]["color_hi_from"] == 1.5, kq
    assert json.loads((root / "tuning.json").read_text("utf-8"))["color_hi_from"] == 1.5
    assert "sessions_dropped" in kq, "quay lại phải đi qua đúng đường lưu (vứt phiên cũ)"

    ma, kq = _goi(cong, "DELETE", "/tuning")
    assert ma == 200 and not (root / "tuning.json").exists()
    _, kq = _goi(cong, "GET", "/tuning/history")
    assert kq["ban"][0]["nguon"] == "dat-lai" and kq["ban"][0]["hienTai"]
    ma, kq = _goi(cong, "POST", "/tuning/revert", {"ban": 5})     # bản 5 = quay-lại về 1.5
    assert ma == 200 and kq["values"]["color_hi_from"] == 1.5
    # Quay lại kẹp biên như mọi lần lưu: sổ sửa tay ngoài khoảng không lọt vào cấu hình sống.
    so = root / "tuning.lich-su.jsonl"
    with open(so, "ab") as f:
        f.write(json.dumps({"ban": 99, "nguon": "luu", "sau": {"color_hi_from": 1e9}}).encode() + b"\n")
    ma, kq = _goi(cong, "POST", "/tuning/revert", {"ban": 99})
    assert ma == 200 and kq["values"]["color_hi_from"] == 3.0


def test_tran_bo_dong_cu_nhat_so_ban_chi_tang(engine, monkeypatch):
    cong, root = engine
    monkeypatch.setattr(lich_su, "TRAN_DONG", 5)
    for i in range(1, 6):
        p = _luu(cong, "Trần", {"k": i})
    so = root / "presets" / ".lich-su" / "color" / "tran.jsonl"
    truoc = so.read_bytes().splitlines()
    for i in range(6, 9):
        _luu(cong, "Trần", {"k": i})
    sau = so.read_bytes().splitlines()
    assert [d["ban"] for d in _lich_su(cong, p["id"])] == [8, 7, 6, 5, 4]
    assert sau[:2] == truoc[3:], "dòng giữ lại phải trùng từng byte với lúc ghi"
    assert not so.with_name("tran.jsonl.tmp").exists()


@pytest.mark.parametrize("pid", ["../x", "color/..", ".lich-su/color", "color/.an", "khong-co/x", "color", "a/b/c"])
def test_id_la_bi_chan(engine, pid):
    cong, root = engine
    ma, _ = _goi(cong, "GET", f"/presets/history?id={pid}")
    assert ma == 400
    ma, _ = _goi(cong, "POST", "/presets/revert", {"id": pid, "ban": 1})
    assert ma == 400
    assert not list(root.rglob("*.jsonl"))


def test_so_hong_khong_chan_lan_luu(engine):
    """Sổ là lưới an toàn: sổ không ghi được (thay bằng một THƯ MỤC) ⇒ preset + tuning vẫn lưu."""
    cong, root = engine
    (root / "presets" / ".lich-su" / "color" / "hong.jsonl").mkdir(parents=True)
    p = _luu(cong, "Hỏng", {"color.tint": 1})
    assert json.loads((root / "presets" / f"{p['id']}.json").read_text("utf-8"))["values"] == {"color.tint": 1}
    (root / "tuning.lich-su.jsonl").mkdir()
    ma, kq = _goi(cong, "PUT", "/tuning", {"values": {"color_hi_from": 2.0}})
    assert ma == 200 and kq["lichSu"] is None
    assert json.loads((root / "tuning.json").read_text("utf-8"))["color_hi_from"] == 2.0


def test_identity_khuon_file_preset_va_danh_sach(engine):
    cong, root = engine
    p = _luu(cong, "Khuôn", {"color.tint": 3})
    rec = json.loads((root / "presets" / f"{p['id']}.json").read_text("utf-8"))
    assert list(rec) == ["name", "section", "created", "values"]
    assert (root / "presets" / f"{p['id']}.json").read_text("utf-8").startswith('{\n  "name"')
    _, ds = _goi(cong, "GET", "/presets")
    assert [x["id"] for x in ds["presets"]] == [p["id"]], "sổ `.lich-su` không được hiện thành preset"


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
