"""
Bộ kiểm SỔ ĐĂNG KÝ ENGINE — `retouch/registry.py`.

=================================================================================================
THỨ ĐANG ĐƯỢC CANH GIỮ: MỘT LỜI HỨA VỚI NGƯỜI DÙNG, KHÔNG PHẢI MỘT CẤU TRÚC DỮ LIỆU
=================================================================================================
Trung tâm cấu hình nói với Đại ca: "đây là TẤT CẢ những gì app cho vặn". Câu đó chỉ đúng chừng
nào sổ còn phủ hết bảng núm. Ngày ai đó thêm một núm vào `tuning.py` mà quên khai vào sổ, Hub
sẽ vẫn mở bình thường — chỉ thiếu đúng một hàng, không báo gì. Người dùng tìm không thấy rồi
kết luận app không cho chỉnh thứ đó.

Đó là kiểu hỏng repo này sợ nhất: im lặng. Nên gate1 tồn tại.

Bốn nhóm cổng:
    map        sổ ↔ tuning.py phải khít hai chiều (gate 1, 2)
    hình hài   id/trạng thái/song ngữ đúng quy ước, đủ để UI render (gate 3, 4, 5, 6)
    serve      snapshot() ra JSON thật, trạng thái model ĐO chứ không khai (gate 7, 8, 9)
    trích dẫn  `source` trỏ theo TÊN và máy giải được — kèm đối chứng âm (26/08, xem
               `tier_trich_dan`: 12/14 địa chỉ theo-dòng của bản cũ đã trôi thành sai)

Chạy:  engine/.venv/bin/python tests/test_registry.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from retouch import registry as R                                    # noqa: E402
from retouch.tuning import EngineTuning                              # noqa: E402


class Report:
    def __init__(self) -> None:
        self.rows: list[tuple[str, str, bool, str]] = []

    def check(self, group: str, name: str, ok: bool, detail: str = "") -> None:
        self.rows.append((group, name, ok, detail))

    def summary(self) -> int:
        bad = [r for r in self.rows if not r[2]]
        cur = None
        for g, name, ok, detail in self.rows:
            if g != cur:
                cur = g
                n_ok = sum(1 for r in self.rows if r[0] == g and r[2])
                n = sum(1 for r in self.rows if r[0] == g)
                print(f"\n{g}  —  {n_ok}/{n} đạt")
            print(f"  [{'  ok  ' if ok else ' HỎNG '}] {name:52s} {detail}")
        print("\n" + "=" * 92)
        print(f"{'ĐẠT' if not bad else 'HỎNG'} — {len(self.rows) - len(bad)}/{len(self.rows)} mục")
        return 1 if bad else 0


def tier_map(R_: Report) -> None:
    T = "MAP · sổ ↔ tuning.py"
    cov = R.coverage()

    # ── gate1 ────────────────────────────────────────────────────────────────────────────────
    # Núm nào của tuning.py chưa nhóm nào nhận. Đây là cổng QUAN TRỌNG NHẤT của file: nó là thứ
    # duy nhất bắt được "thêm núm mới mà quên khai vào Hub", và đó là lỗi im lặng.
    R_.check(T, "mọi núm của tuning.py đều có nhóm nhận", not cov["missing"],
             f"{cov['n_mapped']}/{cov['n_tuning']} núm đã map"
             + ("" if not cov["missing"] else f" · THIẾU: {', '.join(cov['missing'][:8])}"))

    # ── gate2 ────────────────────────────────────────────────────────────────────────────────
    # Chiều ngược lại. `ParamSpec.__post_init__` đã ném lúc import nếu khai một `key` không tồn
    # tại, nên cổng này gần như không thể đỏ — nó ở đây để nếu ai nới lỏng phép kiểm kia thì
    # vẫn còn một lưới nữa, chứ không phải để bắt lỗi thường ngày.
    R_.check(T, "sổ không khai núm ma (không có trong tuning.py)", not cov["extra"],
             "không có" if not cov["extra"] else ", ".join(cov["extra"][:8]))

    # ── gate3 ────────────────────────────────────────────────────────────────────────────────
    # Một núm nằm ở hai nhóm thì Hub hiện nó hai lần, và sửa ở chỗ này không thấy chỗ kia đổi.
    seen: dict[str, str] = {}
    dup: list[str] = []
    for g in R.REGISTRY:
        for p in g.params:
            if p.source != "tuning":
                continue
            if p.key in seen:
                dup.append(f"{p.key} ({seen[p.key]} + {g.id})")
            seen[p.key] = g.id
    R_.check(T, "không núm nào bị khai ở hai nhóm", not dup,
             "không có" if not dup else ", ".join(dup[:6]))


def tier_shape(R_: Report) -> None:
    T = "HÌNH HÀI · đủ để UI render"
    ids = [g.id for g in R.REGISTRY]

    R_.check(T, "id nhóm không trùng nhau", len(ids) == len(set(ids)),
             f"{len(ids)} nhóm")

    bad_id = [i for i in ids if not i or not i.replace("_", "").isalnum() or i != i.lower()]
    R_.check(T, "id nhóm là chữ thường + gạch dưới (UI dùng làm neo)", not bad_id,
             "hợp lệ cả" if not bad_id else ", ".join(bad_id))

    # Song ngữ: thiếu một vế là UI rơi về ngôn ngữ kia giữa chừng — nửa bảng tiếng Việt nửa
    # tiếng Anh đọc còn khó hơn một bảng tiếng Anh.
    missing_txt = [f"{g.id}.{f}" for g in R.REGISTRY
                   for f in ("title_vi", "title_en", "desc_vi", "desc_en")
                   if not getattr(g, f).strip()]
    R_.check(T, "mọi nhóm có đủ tiêu đề + mô tả CẢ HAI ngôn ngữ", not missing_txt,
             f"{len(R.REGISTRY)}×4 trường" if not missing_txt else ", ".join(missing_txt[:6]))

    ok_status = {R.ACTIVE, R.PARTIAL, R.SUSPENDED, R.PENDING, R.PLANNED}
    bad_st = ([f"nhóm {g.id}={g.status}" for g in R.REGISTRY if g.status not in ok_status]
              + [f"{g.id}/{e.name}={e.status}" for g in R.REGISTRY for e in g.engines
                 if e.status not in ok_status])
    R_.check(T, "trạng thái nằm trong 5 chữ đã định nghĩa", not bad_st,
             "hợp lệ cả" if not bad_st else ", ".join(bad_st[:5]))

    # Engine có khai model thì file phải nằm trong models/ — khai một tên gõ sai thì Hub sẽ
    # vĩnh viễn hiện "thiếu model" cho một model đang có mặt.
    named = [(g.id, e.name, e.model_file) for g in R.REGISTRY for e in g.engines if e.model_file]
    ghost = [f"{gid}/{nm}: {mf}" for gid, nm, mf in named if not (R.MODELS / mf).is_file()]
    R_.check(T, "mọi model_file khai trong sổ đều có thật trên đĩa", not ghost,
             f"{len({mf for _, _, mf in named})} file" if not ghost else ", ".join(ghost[:4]))


def tier_serve(R_: Report) -> None:
    T = "SERVE · JSON cho GET /registry"
    snap = R.snapshot()

    # Ném được ra JSON là điều kiện tối thiểu — một dataclass lọt vào payload thì endpoint chết
    # lúc chạy chứ không phải lúc test.
    try:
        raw = json.dumps(snap, ensure_ascii=False)
        ok_json, detail = True, f"{len(raw) / 1024:.1f} KB"
    except TypeError as e:
        ok_json, detail = False, repr(e)
    R_.check(T, "snapshot() ném ra JSON được", ok_json, detail)

    R_.check(T, "số nhóm khớp REGISTRY", snap["n_groups"] == len(R.REGISTRY),
             f"{snap['n_groups']} nhóm · {snap['n_params']} tham số khai")

    # Trạng thái model phải là ĐO, không phải khai: mọi engine có model_file đều phải mang cờ
    # `present` là bool (True/False), còn engine thuần thuật toán thì mang None.
    flags = [(e["name"], e.get("model_file"), e.get("present"))
             for g in snap["groups"] for e in g["engines"]]
    wrong = [n for n, mf, pr in flags
             if (mf and not isinstance(pr, bool)) or (not mf and pr is not None)]
    R_.check(T, "cờ 'có model trên đĩa' được đo cho mọi engine", not wrong,
             f"{sum(1 for _, mf, _ in flags if mf)} engine có model, "
             f"{sum(1 for _, mf, _ in flags if not mf)} thuần thuật toán"
             if not wrong else ", ".join(wrong[:5]))

    # Sổ KHÔNG được chép lại dải/giá trị của núm — đó là việc của /tuning. Chép lại là mở đường
    # cho hai endpoint nói hai con số khác nhau về cùng một núm.
    leak = [k for g in snap["groups"] for p in g["params"]
            for k in ("min", "max", "step", "default", "value", "label") if k in p]
    R_.check(T, "sổ không chép lại dải/giá trị của núm (đó là việc của /tuning)", not leak,
             "sạch" if not leak else ", ".join(sorted(set(leak))))


def tier_trich_dan(R_: Report) -> None:
    """
    TRÍCH DẪN · «núm này đang nằm ở đâu» phải là địa chỉ máy giải được.

    VÌ SAO CÓ TẦNG NÀY (26/08/2026): trường `source` từng ghi địa chỉ theo SỐ DÒNG và **12/14
    trích dẫn `constant:` đã trôi thành sai** — một cái lệch 3 602 dòng, một cái trỏ vào dòng
    trống, bốn cái hứa những hằng không tồn tại. Chuỗi đó đi thẳng ra `GET /registry` rồi hiện
    trong Trung tâm cấu hình, nên nó lừa đúng người nhận bàn giao. Không cổng nào đỏ suốt nhiều
    đợt vì `ParamSpec.__post_init__` chỉ soi `source == "tuning"`.

    Nay `_kiem_tri_dan` giải cái tên LÚC IMPORT. Nhưng một cổng chạy lúc import thì bộ kiểm
    không thấy nó chạy — nên tầng này làm hai việc mà cổng kia không tự làm được:
      · ĐỐI CHỨNG DƯƠNG: mọi `source` trong sổ thật đúng khuôn đã định (nếu ai thêm một dạng
        chữ mới mà quên dạy cổng, chỗ này đỏ chứ không im).
      · ĐỐI CHỨNG ÂM: bốn địa chỉ SAI kiểu mẫu — kể cả khuôn cũ theo dòng — phải bị chặn.
        Đây là phép «cổng có thật sự cắn không» mà luật lưới kiểm (đầu
        `tests/test_bat_bien_du_an.py`) bắt buộc: một cổng không thể trượt thì tệ hơn không có cổng.
    """
    T = "TRÍCH DẪN · source trỏ theo TÊN, máy giải được"

    dang = {"tuning", "per-image"}
    tien_to = ("constant:", "literal:", "pending:")
    la = [f"{g.id}/{p.key}={p.source}" for g in R.REGISTRY for p in g.params
          if p.source not in dang and not p.source.startswith(tien_to)]
    R_.check(T, "mọi source thuộc đúng 5 dạng đã định nghĩa", not la,
             "hợp lệ cả" if not la else ", ".join(la[:5]))

    theo_ten = [p for g in R.REGISTRY for p in g.params
                if p.source.startswith(("constant:", "literal:"))]
    R_.check(T, "không còn trích dẫn nào trỏ theo SỐ DÒNG",
             not [p for p in theo_ten if ":" in p.source.split(":", 1)[1]],
             f"{len(theo_ten)} trích dẫn, tất cả theo tên")

    # ĐỐI CHỨNG ÂM. Mỗi dòng là một kiểu sai đã thấy thật hoặc dễ gõ nhầm nhất.
    xau = {
        "constant:strayhair.py:39": "khuôn CŨ theo số dòng",
        "constant:strayhair.WORK_IPDD": "gõ sai tên hằng",
        "constant:strayhairr.WORK_IPD": "gõ sai tên module",
        "literal:pipeline": "thiếu hẳn phần tên",
        # Ca THẬT, soát 26/08: `min_face_*_confidence` từng khai `literal:landmarks._detector`
        # và LỌT, vì `landmarks.py` tình cờ có biến cache `_detector = None` ở cấp module —
        # trong khi hai con số ấy nằm trong thân hàm `_get_detector`. Trùng tên, khác loại.
        # HM-AI-24 đổi biến ấy thành dict `_detectors` — đối chứng đi theo tên mới để vẫn
        # là ca «khác LOẠI» (TypeError), không lặng lẽ thoái thành ca «không có tên».
        "literal:landmarks._detectors": "trỏ `literal:` vào một BIẾN, không phải hàm",
        "constant:pipeline.render_file": "trỏ `constant:` vào một HÀM, không phải hằng",
    }
    lot: list[str] = []
    for s, vi_sao in xau.items():
        try:
            R.ParamSpec(key="doi_chung_am", source=s)
        except (ValueError, TypeError, AttributeError, FileNotFoundError):
            continue
        lot.append(f"{s} ({vi_sao})")
    R_.check(T, "cổng CHẶN được địa chỉ sai (đối chứng âm)", not lot,
             f"{len(xau)}/{len(xau)} kiểu sai đều bị chặn" if not lot else ", ".join(lot))


def main() -> int:
    print(f"sổ đăng ký: {len(R.REGISTRY)} nhóm · bảng núm: {len(EngineTuning.schema())} núm\n")
    rep = Report()
    tier_map(rep)
    tier_shape(rep)
    tier_serve(rep)
    tier_trich_dan(rep)
    return rep.summary()


def test_registry() -> None:
    assert main() == 0


if __name__ == "__main__":
    raise SystemExit(main())
