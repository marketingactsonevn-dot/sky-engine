# -*- coding: utf-8 -*-
"""
GATE DÒ THEO MÔ TẢ (Grounding DINO tiny, 05/09) — `retouch/ground.py`.

Cùng khuôn `test_detect.py`: mỗi phép là một DÒNG BẢNG tự nói ĐẠT/HỎNG kèm số đo. Chạy được cả
dưới pytest (`test_tat_ca` ở cuối) lẫn trực tiếp.

BẢY ĐIỀU ĐƯỢC CANH — điều nào cũng là một cách hỏng IM LẶNG của một bộ dò theo chữ:

  1 · TOKENIZER khớp BERT uncased: «glasses» → đúng id trong vocab, «sunglasses» tách thành
      hai mảnh `sun` + `##glasses`, dấu bị bỏ, dấu câu tách riêng — sai một luật là model vẫn
      chạy, vẫn ra hộp, chỉ là hộp của một chữ khác;
  2 · VỊ TRÍ CỤM trong dãy token đúng: giải mã «hộp này của cụm nào» dựa hoàn toàn vào nó;
  3 · TỪ ĐIỂN Việt → Anh: «kính»/«kinh»/«Kính mắt» đều ra `glasses`; cụm lạ giữ nguyên;
  4 · GIẢI MÃ với logits dựng tay: đúng cụm, đúng ngưỡng, đúng phép đổi cxcywh → xyxy;
  5 · THIẾU TRỌNG SỐ ⇒ câu tiếng người có chỉ đường, `ThieuTrongSo` là `RuntimeError`;
  6 · ĐƯỜNG THẬT trên ảnh thật của bench: «glasses» → hộp trùng hộp VẼ TAY IoU ≥ 0,5 (hai ảnh),
      «microphone» → IoU ≥ 0,5, «hand» → IoU ≥ 0,5; ảnh KHÔNG có kính không được ra hộp to;
      tiếng Việt «kính» ra đúng hộp của «glasses»; hộp nằm trong biên; `hopTyLe × khung == hop`;
  7 · HUỶ THẬT: `huy()` từ luồng khác cắt ngang `run()` ⇒ `DaHuy`, dưới 1 giây.

Thiếu trọng số ⇒ in BỎ QUA cho phần cần mạng và vẫn chạy hết phần thuần (lệ `test_detect.py`).

Chạy:  engine/.venv/bin/python tests/test_ground.py    (~12 s có trọng số, < 1 s khi thiếu)
"""
from __future__ import annotations

import os
import sys
import tempfile
import threading
import time
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import ground  # noqa: E402

GOC = Path(__file__).resolve().parents[1]
ANH = GOC / "bench" / "corpus" / "images"

#: HAND-DRAWN normalised boxes `[x, y, w, h]` — read by eye on a 10×10 grid BEFORE running the model.
#: They are the reference, not model output copied back — a copy would make the IoU check pass for a
#: meaningless reason.
CA_THAT = (
    ("ffhq/03222.png", "glasses", [0.15, 0.415, 0.64, 0.17]),
    ("ffhq/08494.png", "glasses", [0.22, 0.38, 0.58, 0.20]),
    ("ffhq/06151.png", "microphone", [0.19, 0.65, 0.21, 0.35]),
    ("real/demo_train_16.JPG", "hand", [0.66, 0.12, 0.34, 0.32]),
)
#: Ảnh KHÔNG có kính — đối chứng âm: không được ra một hộp «glasses» choán quá 2 % khung.
ANH_KHONG_KINH = "real/demo_train_1.JPG"

_SO_DAT = 0
_SO_HONG = 0
_MOC: list[str] = []


def phep(ten: str, dat: bool, do: str = "") -> bool:
    global _SO_DAT, _SO_HONG
    if dat:
        _SO_DAT += 1
    else:
        _SO_HONG += 1
    print(f"  {'ĐẠT ' if dat else 'HỎNG'} │ {ten:<58} │ {do}")
    return dat


def muc(ten: str) -> None:
    print(f"\n── {ten} " + "─" * max(0, 74 - len(ten)))


def _iou(a, b) -> float:
    ax2, ay2 = a[0] + a[2], a[1] + a[3]
    bx2, by2 = b[0] + b[2], b[1] + b[3]
    cw = max(0.0, min(ax2, bx2) - max(a[0], b[0]))
    ch = max(0.0, min(ay2, by2) - max(a[1], b[1]))
    chung = cw * ch
    return chung / max(1e-9, a[2] * a[3] + b[2] * b[3] - chung)


# ═════════════════════════════════════════════════════════════════════════════════════════════
# PHẦN THUẦN — xanh cả trên máy chưa tải trọng số
# ═════════════════════════════════════════════════════════════════════════════════════════════

def _vocab_gia() -> ground.TokenizerBert:
    """Vocab nhỏ dựng tay theo đúng luật của vocab BERT (id = số dòng) — để phần thuần không cần
    file 231 KB. Khi có kho thật thì `bai_tokenizer_that` so thêm với vocab thật."""
    tu = ["[PAD]", "[UNK]", "[CLS]", "[SEP]", ".", ",", "glasses", "sun", "##glasses", "hand",
          "micro", "##phone", "a", "red", "hat", "person", "##s"]
    return ground.TokenizerBert({t: i for i, t in enumerate(tu)})


def bai_tach_co_ban() -> None:
    muc("TÁCH CƠ BẢN — hạ thường, bỏ dấu, tách dấu câu")
    phep("«Glasses» → ['glasses']", ground.tach_co_ban("Glasses") == ["glasses"],
         f"{ground.tach_co_ban('Glasses')}")
    phep("«kính mắt» → ['kinh', 'mat'] (bỏ dấu như BERT uncased)",
         ground.tach_co_ban("kính mắt") == ["kinh", "mat"], f"{ground.tach_co_ban('kính mắt')}")
    phep("dấu câu tách riêng: «hat.» → ['hat', '.']", ground.tach_co_ban("hat.") == ["hat", "."],
         f"{ground.tach_co_ban('hat.')}")
    phep("chữ CJK mỗi chữ một token", ground.tach_co_ban("帽子") == ["帽", "子"],
         f"{ground.tach_co_ban('帽子')}")


def bai_wordpiece() -> None:
    muc("WORDPIECE — ghép tham lam với tiền tố ##, sót mảnh ⇒ [UNK] cả từ")
    tok = _vocab_gia()
    phep("«glasses» là một token", tok.wordpiece("glasses") == [6], f"{tok.wordpiece('glasses')}")
    phep("«sunglasses» → sun + ##glasses", tok.wordpiece("sunglasses") == [7, 8],
         f"{tok.wordpiece('sunglasses')}")
    phep("«microphone» → micro + ##phone", tok.wordpiece("microphone") == [10, 11],
         f"{tok.wordpiece('microphone')}")
    phep("«zzzz» không ghép nổi ⇒ [UNK]", tok.wordpiece("zzzz") == [1], f"{tok.wordpiece('zzzz')}")
    phep("từ dài > 100 ký ⇒ [UNK]", tok.wordpiece("a" * 101) == [1])


def bai_ma_hoa_vi_tri() -> None:
    muc("MÃ HOÁ CÂU — [CLS] cụm . cụm . [SEP] và VỊ TRÍ từng cụm")
    tok = _vocab_gia()
    ids, vt = ground.ma_hoa(tok, ["glasses", "sunglasses", "hand"])
    mong = [2, 6, 4, 7, 8, 4, 9, 4, 3]
    phep("dãy id đúng khuôn", ids.tolist() == [mong], f"{ids.tolist()}")
    phep("vị trí cụm: glasses=(1,2) sunglasses=(3,5) hand=(6,7)", vt == [(1, 2), (3, 5), (6, 7)],
         f"{vt}")
    phep("kiểu int64, hình [1, L]", ids.dtype == np.int64 and ids.shape == (1, 9),
         f"{ids.dtype} {ids.shape}")
    # Trần 256: cụm nào không còn chỗ thì BỎ NGUYÊN cụm, không cắt giữa cụm.
    nhieu = ["hand"] * 300
    ids2, vt2 = ground.ma_hoa(tok, nhieu)
    phep("quá 256 vị trí ⇒ cắt theo cụm, dãy ≤ 256 và kết bằng [SEP]",
         ids2.shape[1] <= ground.TOI_DA_TOKEN and ids2[0, -1] == 3 and len(vt2) < 300,
         f"{ids2.shape[1]} token · {len(vt2)} cụm")
    # ĐỐI CHỨNG ÂM: dịch vị trí đi 1 thì giải mã phải gán sai cụm — chứng minh vị trí có tác dụng.
    logits = np.full((900, 256), -10.0, np.float32)
    logits[0, 6] = 5.0                      # hộp 0 nói «hand»
    boxes = np.zeros((900, 4), np.float32)
    boxes[0] = [0.5, 0.5, 0.2, 0.2]
    _, _, cum = ground.giai_ma(logits, boxes, vt, 0.3)
    _, _, cum_lech = ground.giai_ma(logits, boxes, [(a + 1, b + 1) for a, b in vt], 0.3)
    phep("đối chứng âm: vị trí đúng ⇒ cụm 2 (hand); vị trí lệch 1 ⇒ KHÔNG còn hộp",
         cum.tolist() == [2] and cum_lech.size == 0, f"{cum.tolist()} · lệch {cum_lech.tolist()}")


def bai_tu_dien() -> None:
    muc("TỪ ĐIỂN VIỆT → ANH — có dấu, không dấu, hoa thường, cụm lạ giữ nguyên")
    for goc, mong in (("kính", "glasses"), ("kinh", "glasses"), ("Kính mắt", "glasses"),
                      ("micro", "microphone"), ("bàn tay", "hand"), ("Tay", "hand"),
                      ("dây chuyền", "necklace"), ("day chuyen", "necklace"),
                      ("wedding ring", "wedding ring"), ("  Glasses  ", "glasses")):
        phep(f"«{goc}» → «{mong}»", ground.dich_cum(goc) == mong, f"{ground.dich_cum(goc)!r}")
    cum = ground.tach_cum("kính, micro . bàn tay | glasses ; hand")
    phep("tách cụm theo , . | ; và bỏ cụm TRÙNG sau dịch (glasses×2, hand×2)",
         cum == ["kính", "micro", "bàn tay"], f"{cum}")
    phep("câu rỗng / toàn dấu ⇒ không cụm", ground.tach_cum(" . , ") == [])
    phep(f"trần {ground.TOI_DA_CUM} cụm — mỗi cụm là một lượt ~1,2 s",
         len(ground.tach_cum(", ".join(f"thing{i}" for i in range(20)))) == ground.TOI_DA_CUM)


def bai_giai_ma() -> None:
    muc("GIẢI MÃ — logits dựng tay: đúng cụm, đúng ngưỡng, cxcywh → xyxy")
    vt = [(1, 2), (3, 5)]
    logits = np.full((900, 256), -10.0, np.float32)
    logits[0, 1] = 2.0                      # hộp 0: cụm 0, sigmoid(2) = 0,88
    logits[1, 4] = -1.0                     # hộp 1: cụm 1, sigmoid(-1) = 0,27 — dưới 0,30
    logits[2, 3] = 0.0                      # hộp 2: cụm 1, 0,50
    boxes = np.zeros((900, 4), np.float32)
    boxes[0] = [0.5, 0.5, 0.2, 0.4]
    boxes[2] = [0.1, 0.1, 0.3, 0.3]
    hop, diem, cum = ground.giai_ma(logits, boxes, vt, 0.30)
    phep("qua ngưỡng 0,30: hộp 0 và 2, không hộp 1", hop.shape[0] == 2 and cum.tolist() == [0, 1],
         f"{hop.shape[0]} hộp · cụm {cum.tolist()} · điểm {np.round(diem, 2).tolist()}")
    phep("cxcywh (0,5 0,5 0,2 0,4) → xyxy (0,4 0,3 0,6 0,7)",
         np.allclose(hop[0], [0.4, 0.3, 0.6, 0.7], atol=1e-6), f"{np.round(hop[0], 3).tolist()}")
    phep("hộp tràn biên bị kẹp về [0, 1]", float(hop[1].min()) >= 0.0 and float(hop[1].max()) <= 1.0,
         f"{np.round(hop[1], 3).tolist()}")
    h2, _, _ = ground.giai_ma(logits, boxes, vt, 0.95)
    phep("ngưỡng 0,95 ⇒ không hộp nào", h2.shape[0] == 0)
    h3, _, _ = ground.giai_ma(logits, boxes, [], 0.1)
    phep("không cụm ⇒ không hộp, không ném", h3.shape[0] == 0)


def bai_thu_anh() -> None:
    muc("THƯ ẢNH — khung 800², góc trên-trái, pixel_mask che phần đệm, chuẩn hoá ImageNet")
    for w, h in ((1000, 500), (500, 1000), (800, 800)):
        bgr = np.full((h, w, 3), 255, np.uint8)
        x, mask, r = ground._thu_anh(bgr)
        nw, nh = max(1, int(round(w * r))), max(1, int(round(h * r)))
        # Pixel trắng sau chuẩn hoá kênh R = (1 − 0,485)/0,229 = 2,249.
        gia_tri = float(x[0, 0, 0, 0])
        phep(f"khổ {w}×{h}: tensor [1,3,800,800], mask che đúng {nw}×{nh}, R trắng = 2,25",
             x.shape == (1, 3, 800, 800) and mask.shape == (1, 800, 800)
             and int(mask.sum()) == nw * nh and abs(gia_tri - 2.249) < 0.01,
             f"mask {int(mask.sum())} px · R {gia_tri:.3f} · r {r:.4f}")


def bai_thieu_trong_so() -> None:
    muc("THIẾU TRỌNG SỐ — một câu tiếng người CÓ CHỈ ĐƯỜNG, không phải traceback")
    cu_kho = os.environ.get(ground.ENV_KHO)
    ground.reset()
    with tempfile.TemporaryDirectory() as trong:
        os.environ[ground.ENV_KHO] = trong
        phep("co_model() nói KHÔNG khi kho trống", not ground.co_model(), f"kho {trong}")
        tt = ground.trang_thai()
        phep("trang_thai() khai đúng HAI file còn thiếu",
             tt["thieu"] == list(ground.TEN_FILE) and tt["sanSang"] is False, f"thiếu {tt['thieu']}")
        try:
            ground.do(np.zeros((64, 64, 3), np.uint8), "glasses")
            phep("do() ném ThieuTrongSo", False, "KHÔNG ném gì cả")
        except ground.ThieuTrongSo as exc:
            cau = str(exc)
            phep("do() ném ThieuTrongSo, là RuntimeError", isinstance(exc, RuntimeError))
            phep("câu lỗi nêu tên file + kho + chỗ tải",
                 ground.TEN_MODEL in cau and trong in cau and "Trung tâm cấu hình" in cau,
                 f"«{cau[:80]}…»")
        except Exception as exc:                                     # noqa: BLE001
            phep("do() ném ThieuTrongSo", False, f"ném {type(exc).__name__}: {exc}")
    if cu_kho is None:
        os.environ.pop(ground.ENV_KHO, None)
    else:
        os.environ[ground.ENV_KHO] = cu_kho
    ground.reset()


# ═════════════════════════════════════════════════════════════════════════════════════════════
# PHẦN CẦN TRỌNG SỐ
# ═════════════════════════════════════════════════════════════════════════════════════════════

def bai_tokenizer_that() -> None:
    muc("TOKENIZER TRÊN VOCAB THẬT — id phải khớp BERT uncased (bert-base-uncased)")
    tok = ground.TokenizerBert.tu_file(ground.duong_vocab())
    phep("[CLS]=101 [SEP]=102 [UNK]=100 '.'=1012",
         (tok.cls, tok.sep, tok.unk, tok.cham) == (101, 102, 100, 1012),
         f"{(tok.cls, tok.sep, tok.unk, tok.cham)}")
    phep("«glasses» = 7877", tok.ma_hoa_cum("glasses") == [7877], f"{tok.ma_hoa_cum('glasses')}")
    # Hai id dưới ĐỌC TỪ CHÍNH `vocab.txt` (dòng 15546 và 17073, id = số dòng − 1) — không chép từ
    # trí nhớ: lần đầu viết bài này đã ghi 8600/24629 theo trí nhớ và cả hai đều sai.
    phep("«microphone» = 15545 (một token)", tok.ma_hoa_cum("microphone") == [15545],
         f"{tok.ma_hoa_cum('microphone')}")
    phep("«sunglasses» = 17072 (một token trong vocab thật)",
         tok.ma_hoa_cum("sunglasses") == [17072], f"{tok.ma_hoa_cum('sunglasses')}")
    phep("«hair clip» = 2606 12528 (hai từ, hai token)",
         tok.ma_hoa_cum("hair clip") == [2606, 12528], f"{tok.ma_hoa_cum('hair clip')}")


def bai_duong_that() -> None:
    muc("ĐƯỜNG THẬT — ảnh thật + câu chữ ⇒ hộp trùng hộp VẼ TAY (IoU ≥ 0,5)")
    for rel, cum, gt in CA_THAT:
        p = ANH / rel
        if not p.is_file():
            phep(f"{rel}", False, "không có file trong corpus")
            continue
        bgr = cv2.imread(str(p))
        h, w = bgr.shape[:2]
        t0 = time.perf_counter()
        ds = ground.do(bgr, cum)
        ms = (time.perf_counter() - t0) * 1000.0
        _MOC.append(f"{rel} {w}×{h} «{cum}» → {ms:.0f} ms · {len(ds)} hộp")
        trung = [d for d in ds if d["lop"] == cum]
        iou = max((_iou(d["hopTyLe"], gt) for d in trung), default=0.0)
        tot = max(trung, key=lambda d: _iou(d["hopTyLe"], gt), default=None)
        phep(f"{rel}: «{cum}» ra hộp", bool(trung), f"{len(trung)} hộp, {ms:.0f} ms")
        phep(f"{rel}: IoU với hộp vẽ tay ≥ 0,5", iou >= 0.5,
             f"IoU {iou:.3f} · điểm {tot['diem'] if tot else 0:.3f} · hộp {tot['hopTyLe'] if tot else '—'}")
        ngoai = [d for d in ds if d["hop"][0] < -0.5 or d["hop"][1] < -0.5
                 or d["hop"][0] + d["hop"][2] > w + 0.5 or d["hop"][1] + d["hop"][3] > h + 0.5]
        phep(f"{rel}: mọi hộp nằm trong biên", not ngoai, f"{len(ngoai)} lọt")
        lech = max((abs(d["hopTyLe"][0] * w - d["hop"][0]) for d in ds), default=0.0)
        phep(f"{rel}: hopTyLe × khung == hop", lech < 0.6, f"lệch {lech:.3f} px")
        dt = [d["dienTich"] for d in ds]
        phep(f"{rel}: sắp theo diện tích giảm dần",
             all(dt[i] >= dt[i + 1] - 1e-9 for i in range(len(dt) - 1)))
        if tot is not None:
            phep(f"{rel}: lopId ≥ 1000 (không đụng 0..79 của COCO) và moTa = cụm đã gõ",
                 tot["lopId"] >= ground.LOP_ID_GOC and tot["moTa"] == cum,
                 f"lopId {tot['lopId']} · moTa {tot['moTa']!r}")

    # TIẾNG VIỆT đi qua từ điển: «kính» phải ra đúng hộp của «glasses».
    p = ANH / CA_THAT[0][0]
    if p.is_file():
        bgr = cv2.imread(str(p))
        ds = ground.do(bgr, "kính")
        iou = max((_iou(d["hopTyLe"], CA_THAT[0][2]) for d in ds), default=0.0)
        phep("«kính» (tiếng Việt) ⇒ lop='glasses', lopVi='kính', IoU ≥ 0,5",
             bool(ds) and ds[0]["lop"] == "glasses" and ds[0]["lopVi"] == "kính" and iou >= 0.5,
             f"{[(d['lop'], d['lopVi']) for d in ds]} · IoU {iou:.3f}")
        # Nhiều cụm trong một câu: hộp phải gắn ĐÚNG cụm, không ghép nhãn hai cụm.
        ds2 = ground.do(bgr, "glasses . microphone")
        phep("«glasses . microphone» trên ảnh chỉ có kính ⇒ chỉ hộp glasses, không hộp microphone",
             bool(ds2) and all(d["lop"] == "glasses" for d in ds2),
             f"{[(d['lop'], d['diem']) for d in ds2]}")

    # BẤT BIẾN THỨ TỰ — lý do của «mỗi cụm một lượt riêng» (đo 05/09: ghép «glasses . hand» vào
    # một câu làm tay tụt 0,44 → 0,27, đảo thứ tự lại về 0,46). Hai câu đảo nhau phải ra CÙNG hộp
    # tay với CÙNG điểm, và điểm ấy phải bằng khi gõ «hand» một mình.
    p = ANH / CA_THAT[3][0]
    if p.is_file():
        bgr = cv2.imread(str(p))
        mot = [d for d in ground.do(bgr, "hand") if d["lop"] == "hand"]
        a = [d for d in ground.do(bgr, "glasses . hand") if d["lop"] == "hand"]
        b = [d for d in ground.do(bgr, "hand . glasses") if d["lop"] == "hand"]
        khop = (len(mot) == len(a) == len(b) and
                all(abs(x["diem"] - y["diem"]) < 1e-3 and x["hopTyLe"] == y["hopTyLe"]
                    for x, y in zip(sorted(mot, key=lambda d: d["diem"]),
                                    sorted(a, key=lambda d: d["diem"])))
                and all(abs(x["diem"] - y["diem"]) < 1e-3
                        for x, y in zip(sorted(a, key=lambda d: d["diem"]),
                                        sorted(b, key=lambda d: d["diem"]))))
        phep("«hand» · «glasses . hand» · «hand . glasses» ⇒ cùng hộp tay, cùng điểm (bất biến thứ tự)",
             khop, f"hand: {[d['diem'] for d in mot]} · g.h: {[d['diem'] for d in a]} · h.g: {[d['diem'] for d in b]}")

    # ĐỐI CHỨNG ÂM: ảnh không có kính.
    p = ANH / ANH_KHONG_KINH
    if p.is_file():
        ds = ground.do(cv2.imread(str(p)), "glasses")
        to = [d for d in ds if d["dienTich"] > 0.02]
        phep("ảnh KHÔNG có kính ⇒ không hộp «glasses» nào choán > 2 % khung", not to,
             f"{len(ds)} hộp nhỏ (điểm {[d['diem'] for d in ds]})")


def bai_do_file() -> None:
    muc("do_file() — bản khai của POST /ground")
    p = ANH / CA_THAT[0][0]
    if not p.is_file():
        return
    out = ground.do_file(str(p), "glasses")
    bgr = cv2.imread(str(p))
    phep("khung khai đúng khổ file", out["khung"] == {"w": bgr.shape[1], "h": bgr.shape[0]},
         f"{out['khung']}")
    phep("có moTa, cum (gốc + en), ms, ep",
         out["moTa"] == "glasses" and out["cum"] == [{"goc": "glasses", "en": "glasses"}]
         and isinstance(out["ms"], float) and isinstance(out["ep"], str),
         f"{out['cum']} · {out['ms']} ms · {out['ep']}")
    phep("ngưỡng 0,95 ⇒ ít hộp hơn ngưỡng 0,1",
         len(ground.do_file(str(p), "glasses", nguong=0.95)["hop"])
         <= len(ground.do_file(str(p), "glasses", nguong=0.1)["hop"]))
    try:
        ground.do_file(str(p), "  .  ")
        phep("câu rỗng ⇒ ValueError", False, "không ném")
    except ValueError as exc:
        phep("câu rỗng ⇒ ValueError có câu chỉ đường", "mô tả" in str(exc), f"«{exc}»")
    try:
        ground.do_file("/khong/co/file/nao.jpg", "glasses")
        phep("file không có ⇒ FileNotFoundError", False, "không ném")
    except FileNotFoundError as exc:
        phep("file không có ⇒ FileNotFoundError có câu chỉ đường", True, f"«{exc}»")
    tt = ground.trang_thai()
    phep("trang_thai(): sanSang, daNap, msDuBao > 0", tt["sanSang"] and tt["daNap"] and tt["msDuBao"] > 0,
         f"msDuBao {tt['msDuBao']}")


def bai_huy() -> None:
    muc("HUỶ THẬT — huy() từ luồng khác cắt ngang run() ⇒ DaHuy")
    p = ANH / CA_THAT[3][0]
    if not p.is_file():
        return
    bgr = cv2.imread(str(p))
    ket: dict[str, str] = {}

    def chay() -> None:
        try:
            ground.do_file(str(p), "hand")
            ket["ra"] = "xong"
        except ground.DaHuy:
            ket["ra"] = "DaHuy"
        except Exception as exc:                                     # noqa: BLE001
            ket["ra"] = f"{type(exc).__name__}: {exc}"

    phep("không có lượt nào ⇒ huy() trả 0", ground.huy() == 0)
    th = threading.Thread(target=chay)
    t0 = time.perf_counter()
    th.start()
    time.sleep(0.5)                       # qua phần đọc file, vào giữa run()
    n = ground.huy()
    th.join(timeout=10)
    ms = (time.perf_counter() - t0) * 1000.0
    phep("huy() đánh dấu đúng 1 lượt", n == 1, f"{n}")
    phep("lượt kết thúc bằng DaHuy, dưới 1,5 s", ket.get("ra") == "DaHuy" and ms < 1500,
         f"{ket.get('ra')} sau {ms:.0f} ms")
    # Sau huỷ, lượt kế phải chạy bình thường — cờ terminate không được dính sang RunOptions mới.
    ds = ground.do(bgr, "hand")
    phep("lượt kế sau huỷ chạy bình thường", bool(ds), f"{len(ds)} hộp")


def main() -> int:
    print(f"kho trọng số : {ground.kho()}")
    print(f"EP ưu tiên   : {ground._thu_tu_ep()[0]}")

    bai_tach_co_ban()
    bai_wordpiece()
    bai_ma_hoa_vi_tri()
    bai_tu_dien()
    bai_giai_ma()
    bai_thu_anh()
    bai_thieu_trong_so()

    if not ground.co_model():
        print(f"\nBỎ QUA phần cần trọng số — thiếu {ground.thieu_file()} (chờ ở {ground.kho()}). "
              "Bảy bài thuần ở trên vẫn đã chạy.")
    else:
        bai_tokenizer_that()
        bai_duong_that()
        bai_do_file()
        bai_huy()

    if _MOC:
        muc("SỐ ĐO (máy này, hôm nay)")
        for d in _MOC:
            print(f"      {d}")
        print(f"      nạp session: {ground.LOAD_MS:.0f} ms trên {ground.ep_dang_dung()}")

    print(f"\n{'═' * 80}\nTỔNG: {_SO_DAT} ĐẠT · {_SO_HONG} HỎNG — {_SO_DAT + _SO_HONG} phép")
    return 1 if _SO_HONG else 0


def test_tat_ca() -> None:
    """Cửa cho pytest — cùng bảng, cùng kết luận."""
    assert main() == 0


if __name__ == "__main__":
    sys.exit(main())
