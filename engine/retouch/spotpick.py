"""
CHỌN TỪNG ĐỐM (SPOT-01, 18/09) — Boss tắt được MỘT đốm mà bộ dò định xoá, các đốm khác giữ nguyên.

==========================================================================================
VÌ SAO LÀ MỘT FILE RIÊNG, VÀ VÌ SAO KHÔNG ĐỤNG `blemish.py`
==========================================================================================
`blemish.detect` đã trả danh sách ứng viên, `blemish.remove(..., spots=...)` đã nhận một TẬP CON —
cửa ấy sống sẵn ở `pipeline._portrait`. Thiếu đúng một thứ: HỢP ĐỒNG CHỌN. File này là hợp đồng
ấy, ba hàm thuần + một cửa liệt kê cho giao diện; bộ dò và bộ vá không đổi một dòng.

==========================================================================================
DANH TÍNH CỦA MỘT ĐỐM LÀ HÌNH HỌC, KHÔNG BAO GIỜ LÀ CHỈ SỐ
==========================================================================================
Danh sách `detect` sắp theo `score` giảm dần — chỉ số của một đốm đổi ngay khi một đốm khác lọt
ngưỡng ở khổ ảnh khác. Đo 18/09 trên demo_train_19 (một mặt, tàn nhang): phiên 1600 px cho 46
ứng viên, phiên 3000 px cho 49 — 43 đốm có mặt ở cả hai, 3 chỉ có ở khổ nhỏ, 6 chỉ có ở khổ
lớn, nên chỉ số của hầu hết danh sách LỆCH giữa hai khổ. Lưu chỉ số là bản xuất tắt NHẦM đốm
mà không ai hay. Nên `BlemishParams.spots_off` lưu bộ ba phẳng `[x, y, r, …]`:

  · `x`, `y` — tâm đốm, tỉ lệ 0..1 của KHUNG ĐẦY ĐỦ **chưa biến đổi** (bước hình học chạy CUỐI
    chuỗi `pipeline.apply`, nên đây là cùng hệ với `heal.strokes`/`background.spots`);
  · `r` — bán kính, tỉ lệ CẠNH DÀI của khung (quy ước chung của repo, xem `lib/khungNet.ts`).

Hệ chuẩn hoá bất biến theo khổ render: proxy 1600 px, ô soi, bản xuất 8192 px đọc cùng một bộ số.

==========================================================================================
LUẬT GHÉP — MỘT LOẠI TRỪ ĂN TỐI ĐA MỘT ĐỐM CỦA MỖI MẶT
==========================================================================================
Một loại trừ khớp một ứng viên khi tâm hai bên cách nhau ≤ max(r_loại_trừ, r_ứng_viên, SAN_KHOP).
Ghép THAM LAM theo khoảng cách tăng dần, MỘT-MỘT trong phạm vi một khuôn mặt:

  · «một-một» là thứ giữ lời hứa *reject one nearby candidate, keep others*: loại trừ của đốm
    A KHÔNG được nuốt luôn đốm B kề bên chỉ vì B lọt vào vòng dung sai. Cùng phép đo trên, cặp
    1600 ↔ 3000, chỉ tính đốm 'remove' KHÔNG-`large`: cặp ứng viên gần nhau nhất cách 2,25× bán
    kính lớn hơn của cặp (8,6 px ở khổ 1600), còn trôi tâm của 43 đốm chung có trung vị 0,35×
    và tối đa 0,73× — dung sai 1,0× nằm giữa hai con số ấy, và luật một-một là lớp bảo hiểm cho
    ảnh có đốm dày hơn ảnh này. (Lượt đo 18/09 ở mục SÀN bên dưới rộng hơn: MỌI ứng viên, cặp
    1600 ↔ 8192 — nên con số ở đấy chặt hơn, 7,48 px và 0,938×. Hai bộ số, hai phạm vi, không
    cái nào phủ nhận cái nào.)
  · «trong phạm vi một mặt» vì hai người đứng sát nhau có hai mảnh cắt CHỒNG nhau và cùng một
    đốm vật lý có thể được dò ở cả hai — tắt nó là tắt ở cả hai mảnh;
  · loại trừ KHÔNG khớp ứng viên nào ⇒ MỒ CÔI: engine bỏ qua nó hoàn toàn (không bao giờ rơi
    sang một đốm không liên quan — ngoài vòng dung sai là ngoài), giao diện vẽ nó thành dấu
    «cần xem lại». Đó là câu trả lời cho *«redetection remaps by geometry or marks for review»*.

Dung sai là max() của hai bán kính chứ không phải một số pixel cố định: đốm `large` (nhánh LaMa)
có r gấp nhiều lần tàn nhang, và độ trôi tâm giữa hai khổ dò tỉ lệ MỘT PHẦN với cỡ đốm.

MỘT PHẦN thôi — và đó là lý do có SÀN `SAN_KHOP`. Đo lại 18/09 trên demo_train_19 (phiên xem
1600 px ↔ phiên xuất 8192 px, 46 ứng viên mỗi bên, 41 cặp ghép được): độ trôi tâm KHÔNG co theo
bán kính bằng bán kính co. Trôi trung vị 0,809 px (quy về khổ 1600), nhỏ nhất 0,561 px, còn bán
kính ứng viên chạy từ 0,944 px tới 11,5 px — tương quan r ↔ d chỉ 0,50. Hậu quả: `d/max(r)` có
trung vị 0,483 (rộng rãi) nhưng 6/41 cặp nằm trên 0,80 và cặp chật nhất là d = 0,947 px trên dung
sai 0,978 px — LỀ 3 %. Ở lề ấy, một đốm Boss bấm giữ trên khung xem có thể rơi MỒ CÔI khi xuất:
vòng xanh «đã giữ» vẫn nằm trên màn, mà file giao đi thì đốm đã bị xoá, và không gì báo (`state`
và `orphans` chỉ được tính ở khổ XEM). Audit cấm đúng việc ấy: «Do not lose exclusions when
changing strength, switching photos or exporting».

Nên dung sai có thêm một SÀN TUYỆT ĐỐI, cùng đơn vị chuẩn hoá nên bất biến theo khổ render.

NÓI THẬT VỀ TẦM CỦA CÁI SÀN — nó là SIẾT LỀ, không phải vá một lỗi đang nổ. Chạy lại vòng «viết
loại trừ ở khổ xem, ghép ở khổ xuất» cho TỪNG ứng viên trên demo_train_19, sáu cặp khổ
(1600/2400/3000/8192) và năm mức sàn (0 → 0,002): số loại trừ rơi mồ côi KHÔNG ĐỔI một cái nào
(1600→8192: 6 mồ côi ở mọi mức sàn). Tức trên tấm ảnh này, chưa có đốm nào đang mất vì lề. Cái
sàn mua chỗ khác: lề của cặp chật nhất từ 6 % lên 153 % (0,0015 / 0,000593 = 2,5×), và giá đo
được là ZERO — ở cả bốn khổ, số ứng viên có HƠN MỘT bạn lọt vào vòng dung sai vẫn là 0 với mọi
mức sàn tới 0,002.

ĐÍNH CHÍNH 24/09 (R07) cho câu «đốm `large` r 9,3 px dời tâm 18,9–26,0 px» ghi ở đây ngày 18/09:
đo lại cùng ảnh, ứng viên ấy KHÔNG dời — nó CHỈ có ở khổ 1600; ở 2400/3000/8192 bộ dò không thấy
nó, và 18,9/26,0 px là khoảng cách tới HAI đốm KHÁC (một tàn nhang chỉ có ở khổ lớn, một đốm large
r 1,8 px). Hệ quả thật ở bản xuất 8192: lõi đốm ấy KHÔNG bị vá (0/255) dù tắt hay không — loại trừ
mồ côi không làm mất đốm Boss giữ. Cái mất đốm THẬT nằm chỗ khác và đã sửa: trạm vá cụm lớn trước
màu (`pipeline._portrait`, công thức ≥ 2, đường không nháp) nhận danh sách CHƯA lọc `spots_off` —
đốm large r 11,5 px khớp ở mọi khổ vẫn bị LaMa vá trong file (lõi 58,7/255). Phép thử:
`test_tram_va_cum_truoc_mau_ton_trong_dom_tat`. Còn nợ (không phải loại trừ): bộ dò đổi danh sách
theo khổ, nên khung xem 1600 có thể vá một cụm mà bản xuất khổ gốc để nguyên — sửa là đổi khổ dò,
tức đổi pixel công thức cũ, cần phiên bản công thức mới.

DANH SÁCH RỖNG ⇒ `filter_spots` trả ĐÚNG đối tượng danh sách đã nhận — đường cũ trùng bit.
CHỈ LOẠI TRỪ, không có «ép bật»: nốt ruồi được giữ là việc của `remove_moles`, không phải ở đây.
"""

from __future__ import annotations

import math
from typing import Any, Sequence

#: SÀN DUNG SAI — đơn vị CẠNH DÀI chuẩn hoá (2,4 px ở khổ 1600, 12,3 px ở khổ 8192).
#:
#: Chọn 0,0015 vì nó nằm giữa HAI con số đo được 18/09 trên demo_train_19, và phải nằm giữa:
#:   · TRẦN DƯỚI — trôi tâm lớn nhất giữa khổ xem và khổ xuất là 0,000593 (0,947 px ở khổ 1600);
#:     sàn 0,0015 là 2,5× con số ấy, tức còn lề cho ảnh khác/mặt khác;
#:   · TRẦN TRÊN — cặp ỨNG VIÊN gần nhau nhất của chính ảnh này cách 0,004681 (7,48 px ở khổ
#:     1600; 37,9 px ở khổ 8192); sàn 0,0015 nhỏ hơn 3,1 lần, nên một loại trừ đặt đúng tâm đốm A
#:     KHÔNG với tới đốm B kề bên. Lời hứa «từ chối một ứng viên, giữ các đốm khác» còn nguyên,
#:     và luật ghép một-một bên dưới vẫn là lớp bảo hiểm thứ hai cho ảnh có đốm dày hơn.
#:
#: Sàn KHÔNG thay max(r): đốm `large` có r tới 11,5 px ở khổ 1600 — sàn chỉ nâng cái NHỎ lên.
SAN_KHOP = 0.0015

#: Trần số loại trừ đọc từ recipe. Một mặt dò được vài chục tới ~200 ứng viên; 4 096 là rào
#: chống một recipe hỏng (mảng rác hàng triệu số) biến phép ghép O(n·m) thành treo engine.
MAX_OFF = 4096


def parse_off(flat: Any) -> list[tuple[float, float, float]]:
    """
    Bộ ba `(x, y, r)` hợp lệ từ mảng phẳng của recipe. KHÔNG NÉM: recipe là dữ liệu người dùng
    (preset sửa tay, bản cũ, file hỏng) — bộ ba thiếu số, NaN/inf hay r ≤ 0 bị bỏ từng cái một,
    phần còn lại vẫn có hiệu lực. Cùng tinh thần `_build` của `params.py`.
    """
    if not isinstance(flat, (list, tuple)):
        return []
    out: list[tuple[float, float, float]] = []
    for i in range(0, len(flat) - 2, 3):
        try:
            x, y, r = float(flat[i]), float(flat[i + 1]), float(flat[i + 2])
        except (TypeError, ValueError):
            continue
        if not (math.isfinite(x) and math.isfinite(y) and math.isfinite(r)) or r <= 0.0:
            continue
        out.append((x, y, r))
        if len(out) >= MAX_OFF:
            break
    return out


def to_frame_norm(spot: dict, box, frame_hw: Sequence[int]) -> tuple[float, float, float]:
    """
    Một ứng viên của `blemish.detect` (pixel của MẢNH CẮT) → `(x, y, r)` chuẩn hoá của KHUNG.

    `box` là `(slice_y, slice_x)` của `pipeline._crop_for`; `None` = ảnh truyền vào chính là khung.
    """
    h, w = int(frame_hw[0]), int(frame_hw[1])
    oy = box[0].start if box is not None else 0
    ox = box[1].start if box is not None else 0
    canh_dai = float(max(h, w, 1))
    return ((float(spot["x"]) + ox) / max(w, 1),
            (float(spot["y"]) + oy) / max(h, 1),
            float(spot["r"]) / canh_dai)


def match(cands: Sequence[tuple[float, float, float]],
          off: Sequence[tuple[float, float, float]],
          frame_hw: Sequence[int]) -> list[int]:
    """
    Ghép tham lam một-một. Trả `owner` dài bằng `cands`: `owner[i]` = chỉ số loại trừ đã ăn ứng
    viên `i`, hoặc −1. Tất định: cặp sắp theo (khoảng cách, chỉ số loại trừ, chỉ số ứng viên).

    Khoảng cách đo theo đơn vị CẠNH DÀI (cùng đơn vị với `r`) — `x` chia cho W còn `y` chia cho H
    nên phải nhân lại tỉ lệ khung trước khi lấy cạnh huyền, nếu không ảnh dọc 2:3 có vòng dung
    sai hình elip dẹt 1,5 lần theo chiều ngang.

    Dung sai là `max(r_loại_trừ, r_ứng_viên, SAN_KHOP)` — xem `SAN_KHOP` để biết vì sao có sàn và
    vì sao đúng con số ấy. Sửa ở đây thì SỬA LUÔN `app/src/lib/chonDom.ts:ghepDom`, gate
    `check:retouch:chondom` so từng ô giữa hai bản.
    """
    owner = [-1] * len(cands)
    if not cands or not off:
        return owner
    h, w = float(frame_hw[0]), float(frame_hw[1])
    canh_dai = max(h, w, 1.0)
    kx, ky = w / canh_dai, h / canh_dai
    cap: list[tuple[float, int, int]] = []
    for j, (ex, ey, er) in enumerate(off):
        for i, (cx, cy, cr) in enumerate(cands):
            d = math.hypot((cx - ex) * kx, (cy - ey) * ky)
            if d <= max(er, cr, SAN_KHOP):
                cap.append((d, j, i))
    cap.sort()
    da_dung = [False] * len(off)
    for _d, j, i in cap:
        if da_dung[j] or owner[i] >= 0:
            continue
        da_dung[j] = True
        owner[i] = j
    return owner


def filter_spots(spots: list, spots_off: Any, box, frame_hw: Sequence[int]) -> list:
    """
    Danh sách ứng viên của MỘT mặt, đã bỏ những đốm Boss tắt. Không có loại trừ hợp lệ nào ⇒
    trả ĐÚNG đối tượng `spots` đã nhận (đường cũ trùng bit, không chép, không sắp lại).
    """
    off = parse_off(spots_off)
    if not off or not spots:
        return spots
    owner = match([to_frame_norm(s, box, frame_hw) for s in spots], off, frame_hw)
    if all(o < 0 for o in owner):
        return spots
    return [s for s, o in zip(spots, owner) if o < 0]


def classify(kind: str, owner: int, p) -> str:
    """
    Trạng thái của một ứng viên dưới recipe `p` (BlemishParams):
      'off'    — Boss đã tắt đốm này (thắng mọi thứ khác: tắt là tắt);
      'kept'   — bộ dò thấy nhưng trọng số loại của nó = 0 (nốt ruồi khi `remove_moles` tắt,
                 tàn nhang khi Freckles = 0…) — engine KHÔNG đụng, giao diện vẽ khác hẳn;
      'remove' — sẽ bị xoá khi `blemish_amount > 0`.
    """
    from . import blemish

    if owner >= 0:
        return "off"
    return "remove" if blemish._weight(kind, p) > 0.0 else "kept"


def list_for_overlay(path, params: dict[str, Any] | None, max_size: int = 1600) -> dict[str, Any]:
    """
    Ứng viên của mọi khuôn mặt cho lớp dấu trên khung xem — cùng phiên, cùng `MaskCache`, cùng
    memo `retouch_analysis:v1` mà `/preview` dùng (không dò lần thứ hai; phiên đã ấm thì vài ms).

    Toạ độ trả về ở ĐÚNG hệ của `spots_off` (chuẩn hoá khung chưa biến đổi) — app chiếu sang
    khung đang hiện bằng `khungNet.raDiem`, engine không biết gì về crop ở đây. `params` chỉ đọc
    ba thứ: bit neck (chọn hộp cắt — xem `Session._caches_for`), trọng số loại, và `spots_off`.

    `rev` là chữ ký của LƯỢT DÒ (số ứng viên + toạ độ làm tròn): app so nó để biết «bộ dò vừa
    cho danh sách khác» mà không phải so từng đốm.
    """
    import hashlib
    import time

    from . import analyzer, giai_ma_sau, pipeline
    from .params import RetouchParams

    t0 = time.perf_counter()
    # Cùng phiên với khung xem thử (HM-RT-33): công thức ≥ 7 của RAW mang khoá phiên có chế độ giải mã.
    s = pipeline.session_for(path, max_size, **giai_ma_sau.kw(giai_ma_sau.che_do_giai_ma(path, params)))
    try:
        p = RetouchParams.from_dict(params) if params else RetouchParams()
        h, w = s.bgr.shape[:2]
        off = parse_off(p.blemish.spots_off)
        off_hit = [False] * len(off)
        rows: list[dict[str, Any]] = []
        caches = s._caches_for(p)
        for i, face in enumerate(s.faces):
            box = pipeline._crop_for((h, w), face, s.t, p)
            mc = caches[i]
            sub_face = s.crop_faces[i] if box == s.boxes[i] else pipeline._crop(s.bgr, face, box)[1]
            spots = list(analyzer.analyze(mc.bgr, sub_face, s.t, mc).spots)
            norm = [to_frame_norm(sp, box, (h, w)) for sp in spots]
            owner = match(norm, off, (h, w))
            for sp, (x, y, r), o in zip(spots, norm, owner):
                if o >= 0:
                    off_hit[o] = True
                rows.append({
                    "x": round(x, 6), "y": round(y, 6), "r": round(r, 6),
                    "kind": sp["kind"], "score": round(float(sp["score"]), 4),
                    "large": bool(sp.get("large", False)), "face": i,
                    "state": classify(sp["kind"], o, p.blemish),
                })
        orphans: list[float] = []
        for (x, y, r), hit in zip(off, off_hit):
            if not hit:
                orphans.extend((x, y, r))
        rev = hashlib.sha1(repr([(d["face"], d["x"], d["y"], d["r"], d["kind"])
                                 for d in rows]).encode()).hexdigest()[:12]
        return {"w": int(w), "h": int(h), "faces": len(s.faces), "spots": rows,
                "orphans": orphans, "rev": rev,
                "coordinate_space": "normalized_0_1_of_untransformed_frame",
                "ms": round((time.perf_counter() - t0) * 1000.0, 1)}
    finally:
        s.unpin()          # đường chỉ-đọc, không render — tự trả ghim, xem `Session._pins`


__all__ = ["MAX_OFF", "SAN_KHOP", "parse_off", "to_frame_norm", "match", "filter_spots",
           "classify", "list_for_overlay"]
