"""
CLI của corpus. Một cửa vào cho mọi việc.

    .venv/bin/python bench/corpus/run.py synth      # sinh biến thể tổng hợp
    .venv/bin/python bench/corpus/run.py build      # quét ảnh → đo → gán nhãn → chia tập
    .venv/bin/python bench/corpus/run.py coverage   # bảng phủ, và CHỖ CÒN TRỐNG
    .venv/bin/python bench/corpus/run.py measure    # bộ đo → baseline/candidate-*.json
    .venv/bin/python bench/corpus/run.py compare    # so với baseline đã duyệt
    .venv/bin/python bench/corpus/run.py accept --accept --reason "..."
    .venv/bin/python bench/corpus/run.py montage    # 7 tấm montage
    .venv/bin/python bench/corpus/run.py gate       # cổng nghiệm thu — CÓ dùng holdout

THỨ TỰ ĐÚNG khi dựng lại từ đầu:
    fetch.py  →  build  →  synth  →  build  →  measure  →  accept
`build` chạy HAI lần vì `synth` cần biết ảnh gốc nào có nhãn gì, và lần build thứ hai mới nhìn
thấy ảnh tổng hợp vừa sinh.

`gate` là lệnh DUY NHẤT được đụng vào holdout, và nó không ghi baseline. Tách ra như vậy để
không ai lỡ tay tune theo holdout: muốn xem số holdout thì phải gõ đúng cái lệnh có tên là cổng.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import cv2

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
sys.path.insert(0, str(HERE))

from retouch import core, landmarks, masks, tuning     # noqa: E402

import baseline as B                                   # noqa: E402
import manifest as M                                   # noqa: E402
import metrics as X                                    # noqa: E402
import tags as T                                       # noqa: E402

# Đường TƯƠNG ĐỐI theo file này (§3.15 sổ việc, sửa 23/08/2026): kho đã đổi tên từ
# «App chỉnh ảnh» sang «Code App/App Retouch Engine», đường tuyệt đối cũ trỏ vào chỗ
# không tồn tại. `HERE.parents[2]` = gốc kho (corpus → bench → engine → gốc).
STUDIO_DIR = HERE.parents[2] / "Demo" / "Ảnh Raw demo"
STUDIO_LICENSE = "Ảnh riêng của studio — không phải dữ liệu công khai, không phát hành lại"


# =================================================================================================
# QUÉT ẢNH
# =================================================================================================

def link_studio() -> list[Path]:
    """
    Nối MỌI ảnh studio vào corpus bằng SYMLINK, không chép.

    Không chép vì hai lý do: nhân đôi 800 MB là vô ích, và quan trọng hơn — bản trong corpus mà
    là BẢN SAO thì nó sẽ lặng lẽ cũ đi nếu ai đó sửa ảnh gốc. Symlink thì hoặc đúng, hoặc gãy
    hẳn và báo lỗi ngay.

    ĐUÔI FILE PHẢI SO KHÔNG PHÂN BIỆT HOA THƯỜNG — và đây là chỗ đã suýt mất 8 tấm ảnh.
    Bản đầu chỉ quét `*.JPG` viết hoa. Thư mục của Đại ca có 46 tấm `.JPG` và 8 tấm `.jpg`
    (`demo_train_11.jpg.jpg`, `demo_train_10.JPG.jpg`… — đuôi kép, dấu vết của một lần đổi tên
    hàng loạt). Tám tấm đó lặng lẽ không vào bộ đo: không lỗi, không cảnh báo, chỉ là con số
    tổng nhỏ hơn thực tế mà không ai đối chiếu.

    macOS không phân biệt hoa thường ở tên file, nên `glob("*.JPG")` ở đây CÓ THỂ bắt được cả
    `.jpg` tuỳ cách định dạng ổ đĩa — tức là nó chạy đúng trên máy này mà sai trên máy khác.
    Loại hỏng tệ nhất: đúng ở chỗ mình thử, sai ở chỗ mình không thử. Nên lọc bằng `suffix`
    hạ chữ thường, không dựa vào hành vi của hệ tệp.
    """
    d = HERE / "images" / "real"
    d.mkdir(parents=True, exist_ok=True)
    exts = {".jpg", ".jpeg", ".png"}
    seen: set[str] = set()
    out = []
    for f in sorted(STUDIO_DIR.iterdir()):
        if not f.is_file() or f.suffix.lower() not in exts:
            continue
        if f.name in seen:            # ổ đĩa không phân biệt hoa thường có thể trả trùng
            continue
        seen.add(f.name)
        link = d / f.name
        if not link.exists():
            try:
                link.symlink_to(f)
            except OSError:
                continue
        out.append(link)
    return out


def scan() -> list[tuple[str, Path, str, str, str, str]]:
    """(id, đường dẫn, nguồn, bằng chứng, giấy phép, ghi nguồn) cho mọi ảnh đang có trên đĩa."""
    import fetch as F
    rows = []
    for p in sorted((HERE / "images" / "ffhq").glob("*.png")):
        rows.append((f"ffhq_{p.stem}", p, "ffhq", "real", F.LICENSE, F.ATTRIB))
    for p in link_studio():
        rows.append((f"studio_{p.stem}", p, "studio", "real", STUDIO_LICENSE, "studio nội bộ"))
    for p in sorted((HERE / "images" / "openverse").glob("*.jpg")):
        rows.append((f"{p.stem}", p, "openverse", "real", "xem fetch-openverse-report.json", ""))
    for p in sorted((HERE / "images" / "synthetic").glob("*.jpg")):
        rows.append((p.stem, p, "synthetic", "synthetic", "dẫn xuất — theo giấy phép ảnh gốc", ""))
    return rows


#: Công thức tổng hợp → nhãn mà ta BIẾT CHẮC vì tự dựng ra. Không đo lại: đo lại một thứ mình
#: vừa vẽ vào là để cho bộ đo có cơ hội nói sai về sự thật đã biết.
_FORCE_OCCLUSION = {"bangs": "bangs", "hairside": "hair_one_side", "glasses": "glasses",
                    "hat": "hat", "hand": "hand", "product": "product", "earring": "earring"}
_FORCE_CONDITION = {"dark": "lowlight", "contrast": "high_contrast", "soft": "soft_focus",
                    "jpeg22": "jpeg_low", "wide": "half_body", "closeup": "closeup"}


def apply_labels(entries: list[M.Entry], raws: list[dict]) -> None:
    """
    Gán nhãn cho cả lô, rồi GHI ĐÈ bằng những gì ta biết chắc.

    Ba nguồn nhãn, độ tin cậy giảm dần, và `tag_source` ghi rõ từng cái:
        "known"      suy từ NGUỒN ảnh. Ảnh studio thì đúng là chụp studio — không cần đo.
        "synthetic"  suy từ CÔNG THỨC. Ta tự dán tóc mái vào thì ảnh đó có tóc mái.
        "auto"       đo từ ảnh, có thể sai.
    Ghi đè theo đúng thứ tự đó. Không trộn: một nhãn "biết chắc" bị một phép đo lấn át là cách
    corpus tự đánh mất chỗ dựa duy nhất mà nó có.
    """
    for e, raw, (tg, src) in zip(entries, raws, T.label_all(raws)):
        e.metrics_raw = {k: (round(v, 5) if isinstance(v, float) else v) for k, v in raw.items()}
        e.tags, e.tag_source = tg, src

        if e.source == "studio":
            # `tags.py` không có cách nào ĐO ra "chụp trong studio" — đèn studio đánh đều thì
            # tương phản có thể cao hay thấp tuỳ ý đồ. Nhưng ta BIẾT bốn tấm này chụp studio.
            e.tags.setdefault("condition", [])
            if "studio" not in e.tags["condition"]:
                e.tags["condition"].append("studio")
            e.tag_source["condition"] = "known"

        if e.evidence != "synthetic":
            continue
        r = (e.recipe or {}).get("name", "")
        forced = sorted({v for k, v in _FORCE_OCCLUSION.items() if k in r})
        if forced:
            e.tags["occlusion"] = sorted(set(forced) |
                                         (set(e.tags.get("occlusion", [])) - {"none"}))
            e.tag_source["occlusion"] = "synthetic"
        if r in _FORCE_CONDITION:
            e.tags.setdefault("condition", [])
            if _FORCE_CONDITION[r] not in e.tags["condition"]:
                e.tags["condition"].append(_FORCE_CONDITION[r])
            e.tag_source["condition"] = "synthetic"
        if r.startswith("fore"):
            # KHÔNG gán nhãn pose. Xem ghi chú `fore` trong synth.py: phép này KHÔNG tạo ra
            # yaw mà bộ dò đọc được, nên đếm nó vào ô yaw45 là tự lừa mình.
            e.tags["foreshorten"] = r
            e.tag_source["foreshorten"] = "synthetic"


def cmd_relabel(a) -> int:
    """
    Gán lại nhãn từ SỐ ĐO ĐÃ LƯU trong manifest — không đọc lại một tấm ảnh nào.

    Sửa một luật gán nhãn rồi phải chờ 9 phút quét lại 522 ảnh là cách chắc chắn để không ai
    sửa luật gán nhãn nữa. `metrics_raw` đã có sẵn trong manifest chính vì việc này: đo là đắt,
    gán nhãn là rẻ, và tách hai thứ ra thì vòng lặp sửa-thử tính bằng giây.
    """
    es = M.load()
    if not es:
        print("chưa có manifest")
        return 1
    apply_labels(es, [e.metrics_raw for e in es])
    M.save(es, meta={"relabelled_at": time.strftime("%Y-%m-%d %H:%M:%S")})
    print(f"gán lại nhãn cho {len(es)} ảnh (tập KHÔNG đổi)")
    return M.main()


def cmd_build(a) -> int:
    rows = scan()
    if not rows:
        print("chưa có ảnh nào — chạy bench/corpus/fetch.py trước")
        return 1
    if a.limit:
        rows = rows[:a.limit]
    t = tuning.EngineTuning()
    prev = {e.id: e for e in M.load()}

    entries, raws, t0 = [], [], time.time()
    for i, (iid, path, source, evid, lic, attr) in enumerate(rows):
        e = M.Entry(id=iid, path=str(path.relative_to(HERE)), source=source, evidence=evid,
                    license=lic, attribution=attr)
        if evid == "synthetic":
            # `syn_<parent>__<recipe>` — cắt lại để lấy cha. Không dựa vào một file phụ: file
            # phụ lạc mất thì quan hệ cha-con biến mất, mà quan hệ đó là thứ giữ holdout sạch.
            core_ = iid[4:]
            e.parent, rname = core_.rsplit("__", 1) if "__" in core_ else (None, "")
            e.recipe = {"name": rname}
        try:
            bgr = core.imread(str(path))
            if bgr is None:
                raise OSError("đọc ảnh hỏng")
            e.bytes = path.stat().st_size
            e.h, e.w = bgr.shape[:2]
            work = X.fit(bgr, X.WORK_LONG)
            faces = landmarks.detect(work, int(t.oval_points))
            if not faces:
                e.detect = {"ok": False}
                e.tags = {"face_shape": "unknown", "pose": "unknown"}
                e.tag_source = {"face_shape": "unknown", "pose": "unknown"}
                entries.append(e)
                raws.append({})
                continue
            f = faces[0]
            e.detect = {"ok": True, "n_faces": len(faces), "ipd_px": float(f.ipd),
                        "work_shape": list(work.shape[:2])}
            mc = masks.MaskCache(work, f, t)
            raws.append(T.measure(work, f, mc))
        except Exception as ex:
            e.detect = {"ok": False, "error": repr(ex)}
            raws.append({})
        entries.append(e)
        if (i + 1) % 25 == 0:
            print(f"  {i + 1}/{len(rows)}  ({time.time() - t0:.0f}s)", flush=True)

    apply_labels(entries, raws)

    for e in entries:
        # ẢNH STUDIO LUÔN Ở `calibration` — GHIM CỨNG, KHÔNG CHIA NGẪU NHIÊN.
        #
        # Holdout là bộ "CHƯA TỪNG dùng để chỉnh", và ý nghĩa của nó nằm ở chỗ chưa ai nhìn.
        # Ảnh studio là ảnh Đại ca mở ra xem hằng ngày, chỉnh tay, so bằng mắt — đưa chúng vào
        # holdout là tự làm hỏng cái thước đo, vì từ đó "chưa từng nhìn" thành một lời nói dối.
        #
        # Đã xảy ra thật: lượt `build` đầu sau khi nạp 54 ảnh chia ngẫu nhiên và ném 11 tấm vào
        # holdout, đẩy holdout từ 126 lên 137 — vừa contaminate cổng nghiệm thu, vừa phá đúng
        # điều Đại ca chốt ("cổng holdout GIỮ NGUYÊN 126 ảnh").
        if e.source == "studio":
            e.split = "calibration"
            continue
        # Giữ lại tập cũ nếu ảnh đã có trong manifest trước đó: chia lại từ đầu là hợp lệ về
        # thuật toán (tất định), nhưng nếu nhãn đổi thì tầng đổi và ảnh có thể nhảy tập — mà
        # một ảnh từng ở calibration nhảy sang holdout là rò rỉ.
        old = prev.get(e.id)
        if old is not None and old.split:
            e.split = old.split

    fixed = [e for e in entries if e.split]
    keep = {e.id: e.split for e in fixed}   # chụp TRƯỚC khi `assign_splits` có cơ hội ghi đè
    M.assign_splits([e for e in entries if not e.split] + fixed)
    for e in fixed:                       # `assign_splits` có thể ghi đè — trả lại
        # Đọc từ `keep` chứ không từ `prev`: ảnh studio MỚI được ghim `calibration` ở vòng trên
        # nhưng chưa từng có trong manifest cũ, nên `prev[e.id]` ném KeyError và cả lệnh `build`
        # chết ngay sau khi đã đo xong 572 ảnh — mất trắng hai phút chỉ vì một dòng tra bảng.
        e.split = keep[e.id]

    meta = {"built_at": time.strftime("%Y-%m-%d %H:%M:%S"),
            "work_long_edge": X.WORK_LONG,
            "note": "ảnh KHÔNG commit vào git — xem .gitignore cùng thư mục"}
    p = M.save(entries, meta=meta)
    s = M.summary(entries)
    print(f"\nmanifest: {p}")
    print(json.dumps({k: s[k] for k in ("total", "split", "evidence", "source")},
                     indent=1, ensure_ascii=False))
    nod = [e.id for e in entries if not e.detect.get("ok")]
    print(f"không dò được mặt: {len(nod)}" + (f"  vd {nod[:4]}" if nod else ""))
    return 0


def cmd_synth(a) -> int:
    import synth as S
    es = M.load()
    if not es:
        print("chạy `build` trước để biết ảnh gốc nào có nhãn gì")
        return 1
    studio = [(e.id, e.abspath()) for e in es if e.source == "studio"]
    print(f"ảnh studio: {len(studio)} × {len(S.FULL)} công thức")
    made = S.generate(studio, S.FULL)

    # Chọn ảnh FFHQ làm gốc: TRẢI ĐỀU theo tông da và dáng mặt, không lấy 24 ảnh đầu bảng.
    # Mục đích của nhóm này là mỗi ca khó có mặt trên NHIỀU khuôn mặt, nên nếu 24 ảnh gốc đều
    # cùng một tông da thì đã hỏng ngay từ khâu chọn.
    pool = [e for e in es if e.source == "ffhq" and e.detect.get("ok")]
    buckets: dict[str, list] = {}
    for e in pool:
        buckets.setdefault(f"{e.tags.get('skin_tone')}|{e.tags.get('face_shape')}", []).append(e)
    picked, i = [], 0
    while len(picked) < a.ffhq_parents and any(buckets.values()):
        for k in sorted(buckets):
            if buckets[k] and len(picked) < a.ffhq_parents:
                picked.append(buckets[k].pop(i % max(len(buckets[k]), 1)))
        i += 1
    print(f"ảnh FFHQ làm gốc: {len(picked)} × {len(S.DIVERSE)} công thức")
    made += S.generate([(e.id, e.abspath()) for e in picked], S.DIVERSE)
    print(f"\n{len(made)} ảnh tổng hợp → {S.OUT}")
    print("CHẠY LẠI `build` để chúng vào manifest.")
    return 0


def cmd_coverage(a) -> int:
    return M.main()


#: BỘ ĐO THƯỜNG NGÀY — 104 ảnh, lệnh Đại ca 01/08 thay cho lượt 396 ảnh (42 phút mỗi lần).
#: Danh sách nằm ở `bo104.json`, sinh bởi `pick104.py`. Đọc được bằng mắt và diff được bằng git,
#: cố ý KHÔNG hard-code một mảng 104 chuỗi giữa mã.
BO104 = HERE / "bo104.json"


def _bo104_ids() -> set[str]:
    if not BO104.exists():
        raise SystemExit(f"thiếu {BO104} — chạy `python3 pick104.py` trước")
    return set(json.loads(BO104.read_text(encoding="utf-8"))["ids"])


def _pool(a) -> list[M.Entry]:
    es = M.load()
    es = [e for e in es if e.detect.get("ok")]
    if getattr(a, "bo104", False):
        keep = _bo104_ids()
        es = [e for e in es if e.id in keep]
    if a.split:
        es = [e for e in es if e.split == a.split]
    if a.source:
        es = [e for e in es if e.source == a.source]
    if a.limit:
        es = es[:a.limit]
    return es


def cmd_measure(a, allow_holdout: bool = False) -> int:
    es = _pool(a)
    if not es:
        print("không có ảnh nào để đo")
        return 1
    sliders = a.slider or None
    print(f"đo {len(es)} ảnh × {len(sliders or X.ALL_SLIDERS)} slider …")
    r = X.run(es, sliders=sliders, allow_holdout=allow_holdout, recipe_version=a.recipe_version)
    # GHI RÕ ĐO TẬP NÀO. `accept` dùng trường này để so số ảnh với lần chốt trước của CHÍNH tập
    # ấy — thiếu nó thì bộ 104 bị đem so với bộ 396 và bị chặn oan vì "ít ảnh hơn".
    if getattr(a, "bo104", False):
        r = dict(r)
        r["_set"] = "bo104"
        r["aggregate_bo104"] = r.get("aggregate")
    p = B.save_candidate(r, note=a.note)
    print(f"\n{r['n_images']} ảnh trong {r['seconds']}s → {p}")
    if r["failed"]:
        print(f"hỏng {len(r['failed'])}: {r['failed'][:3]}")
    # Chấm theo NHÓM NGUỒN — studio và FFHQ là hai quần thể, mỗi nhóm ngưỡng của nhóm đó
    # (GATE_BY_SOURCE trong metrics.py). Cột đầu là nhóm, để một dòng đỏ tự nói nó đỏ ở đâu.
    v = X.verdict_by_source(r)
    print(f"\nVI PHẠM CỔNG THIẾT KẾ: {len(v)}")
    for row in v[:25]:
        print(f"   {row.get('group', '-'):9s} {row['check']:18s} {row['where']:22s} "
              f"{row['value']:>9} (ngưỡng {row['gate']})")
    if len(v) > 25:
        print(f"   … còn {len(v) - 25}")
    # SO ĐÚNG TẬP VỚI ĐÚNG TẬP — chỗ thứ BA của cùng một cái bẫy, và là chỗ sót lại.
    #
    # `baseline.compare` và `test_reshape_regression.tier3` đã được chữa ngày 01/08, nhưng lệnh
    # `measure` này vẫn gọi với khoá mặc định `"aggregate"`. Hậu quả: chạy `measure --split
    # validation` thì nó đem trung vị của 128 ảnh so với trung vị của 396 ảnh và in ra 54 "hồi
    # quy" GIẢ — cùng một bộ dữ liệu, so bằng `aggregate_validation` cho 0 hồi quy / 42 cải
    # thiện. Người đọc bảng ấy sẽ tưởng đợt sửa vừa rồi làm hỏng 54 chỉ số.
    #
    # Chọn khoá theo CHÍNH cái `--split` vừa dùng, không đoán: đo tập nào thì so bảng tập đó.
    #
    # `--bo104` là TẬP THỨ TƯ, và nó phải có khoá riêng vì đúng lý do trên. Bộ 104 ảnh và bộ 396
    # ảnh có thành phần khác hẳn nhau — 54/104 là ảnh studio một người, trong khi bộ cũ gần như
    # toàn FFHQ. So trung vị của hai tập đó là so hai quần thể khác nhau rồi gọi chênh lệch là
    # "hồi quy". Ưu tiên `--bo104` hơn `--split` vì nó là tập hẹp hơn.
    if getattr(a, "bo104", False):
        key = "aggregate_bo104"
    elif a.split == "validation":
        key = "aggregate_validation"
    else:
        key = "aggregate"
    c = B.compare(json.loads(p.read_text()), key=key)
    print()
    B.print_compare(c)
    return 0


def cmd_gate(a) -> int:
    """Cổng nghiệm thu — lệnh DUY NHẤT chạm vào holdout, và nó KHÔNG ghi baseline."""
    es = [e for e in M.load() if e.detect.get("ok") and e.split == "holdout"]
    if a.limit:
        es = es[:a.limit]
    if not es:
        print("holdout rỗng")
        return 1
    print(f"CỔNG NGHIỆM THU trên {len(es)} ảnh holdout — kết quả KHÔNG được dùng để chỉnh.")
    r = X.run(es, sliders=a.slider or None, allow_holdout=True, recipe_version=a.recipe_version)
    # Chấm theo NHÓM NGUỒN, mỗi nhóm ngưỡng của nhóm đó (GATE_BY_SOURCE trong metrics.py).
    # Holdout hiện không có ảnh studio (studio ghim cứng ở calibration) nên bảng ở đây thường
    # chỉ có một nhóm — nhưng dùng chung một đường chấm với `measure` để hai bảng đọc như nhau.
    v = X.verdict_by_source(r)
    out = HERE / "baseline" / f"gate-{time.strftime('%Y%m%d-%H%M%S')}.json"
    out.parent.mkdir(exist_ok=True)
    slim = {k: val for k, val in r.items() if k != "images"}
    slim["verdict"] = v
    out.write_text(json.dumps(slim, indent=1, ensure_ascii=False))
    print(f"\n{r['n_images']} ảnh · {len(v)} vi phạm → {out}")
    for row in v[:25]:
        print(f"   {row.get('group', '-'):9s} {row['check']:18s} {row['where']:22s} "
              f"{row['value']:>9} (ngưỡng {row['gate']})")
    return 0 if not v else 2


def cmd_montage(a) -> int:
    import montage as G
    es = M.load()
    if not es:
        print("chưa có manifest")
        return 1
    made = G.build(es, a.group, recipe_version=a.recipe_version)
    print(f"\n{len(made)} montage → {G.OUT}")
    return 0 if made else 1


def main() -> int:
    ap = argparse.ArgumentParser(description="corpus hồi quy cho reshape")
    ap.add_argument("cmd", choices=["build", "synth", "relabel", "coverage", "measure",
                                    "compare", "accept", "gate", "montage"])
    ap.add_argument("--recipe-version", type=int, choices=X.PIPELINE_VERSIONS,
                    default=X.PIPELINE_VERSION_CURRENT, help="explicit production recipe (default: current)")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--split", default="")
    ap.add_argument("--source", default="")
    # BỘ ĐO THƯỜNG NGÀY — lệnh Đại ca 01/08. Một lượt 396 ảnh mất 42 phút; bộ này ~104 ảnh.
    ap.add_argument("--bo104", action="store_true",
                    help="chỉ đo bộ 104 ảnh thường ngày (54 studio + 50 phủ đều)")
    ap.add_argument("--slider", action="append", default=None)
    ap.add_argument("--group", action="append", default=None)
    ap.add_argument("--note", default="")
    ap.add_argument("--ffhq-parents", type=int, default=24)
    ap.add_argument("--accept", action="store_true", dest="approved")
    ap.add_argument("--reason", default="")
    ap.add_argument("--file", default=str(B.LATEST))
    a = ap.parse_args()

    cv2.setNumThreads(0)   # engine đã tự chia luồng qua core.POOL; để OpenCV chia thêm là tranh CPU

    if a.cmd == "build":
        return cmd_build(a)
    if a.cmd == "synth":
        return cmd_synth(a)
    if a.cmd == "relabel":
        return cmd_relabel(a)
    if a.cmd == "coverage":
        return cmd_coverage(a)
    if a.cmd == "measure":
        return cmd_measure(a)
    if a.cmd == "gate":
        return cmd_gate(a)
    if a.cmd == "montage":
        return cmd_montage(a)
    if a.cmd == "compare":
        c = B.compare(json.loads(Path(a.file).read_text()))
        B.print_compare(c)
        return B.exit_code(c)     # 2 = KHÔNG SO ĐƯỢC (khác thước / khác điều kiện / khác tập ảnh)
    ok, msg = B.accept(Path(a.file), a.approved, a.reason)
    print(msg)
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
