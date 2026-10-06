#!/usr/bin/env python3
"""
BỘ KIỂM «DỜI VẬT THỂ» — `healing` mode `move` (RT-03 · Content-Aware Move, 18/09/2026).

=================================================================================================
CÁI GÌ ĐƯỢC CANH
=================================================================================================
`patch` chép MỘT chiều (từ chỗ lành vào vùng khoanh) và để nguyên phía kia; `nen` chỉ xoá. «Dời»
là MỘT nét làm đủ ba việc: chụp vật ở nguồn, lấp lỗ nguồn, đắp vật vào đích. Bộ này canh đúng
những chỗ một phép dời hay hỏng:

  a · vật BIẾN MẤT ở nguồn và CÓ MẶT ở đích (ruột vật trùng bản chụp TỪNG BIT — lõi không đi qua
      phép trộn nào); trước khi có mode này giá trị lạ rơi về `quick` ⇒ (a) ĐỎ trên mã cũ;
  b · ngoài hai vùng đỡ (nguồn nở 2·`fp` ∪ ĐÚNG vùng khoanh ở đích) ảnh trùng bit tuyệt đối;
  c · đích CHỒNG lên nguồn: lỗ lấp trước, vật đắp sau ⇒ vật còn nguyên, phần lỗ thò ra sạch vật;
  d · ra ngoài khung: CẮT (không kéo về, không quấn vòng, không ném); ra hẳn ⇒ còn lại phép xoá;
  e · cùng nét ở 1× và 2× cho cùng kết quả (toạ độ là TỈ LỆ);
  f · nét tắt / offset 0 / < 3 đỉnh ⇒ đồng nhất, trả CHÍNH mảng vào;
  g · thứ tự nét được giữ (dời A→B rồi B→C ⇒ vật ở C);
  h · `uses_ai` / `cost_estimate` / `signature` biết mode mới;
  i · (cần model) đường LaMa thật: lỗ nguồn giống NỀN hơn hẳn đường Telea, hai lượt trùng bit;
  j · Ở CỠ THẬT CỦA APP (1598×1066, `radius` mặc định 0,012) một vòng khoanh BÌNH THƯỜNG — dư
      20 px quanh vật — vẫn phải để lại lõi vật trùng bản chụp. Dải trộn cứng `2·fp` = 38 px
      nuốt gần trọn một vật nhỏ ⇒ (j) ĐỎ trước 18/09 chiều;
  k · `_patch_seamless` neo Poisson theo TÂM MẶT NẠ: đắp chính mảnh ấy lên chính nó phải là phép
      đồng nhất kể cả khi mặt nạ LỆCH TÂM mảnh (hộp bị mép khung kẹp, hoặc `_move_patch` cắt
      theo khung). Neo theo tâm mảnh ⇒ (k) ĐỎ.

LaMa bị TẮT ở (a)–(h) (`_session` → None ⇒ đường lui Telea): hình học của phép dời không phụ
thuộc model, và bộ kiểm chạy < 2 s không cần khoá việc nặng. (i) tự bỏ qua khi máy không có model.

CHẠY:  cd engine && .venv/bin/python -m pytest tests/test_heal_move.py -q
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from retouch import healing, inpaint_lama  # noqa: E402

H, W = 600, 800
#: Vật: đĩa tâm (0,30·W, 0,40·H) bán kính 40 px; vùng khoanh là bát giác LỎNG bán kính 58 px.
TAM = (0.30, 0.40)
BK_VAT = 40
BK_KHOANH = 58
RADIUS = 0.01          # fp = 8 px ở 800


def nen(h: int = H, w: int = W, seed: int = 7) -> np.ndarray:
    """Phông gradient + hạt 0,012 — cùng họ với `test_lama_nen.anh_tong_hop`."""
    rng = np.random.default_rng(seed)
    base = (0.35 + 0.2 * np.linspace(0, 1, w, dtype=np.float32)[None, :]
            + 0.1 * np.linspace(0, 1, h, dtype=np.float32)[:, None])
    img = np.stack([base, base * 0.97, base * 0.93], axis=-1)
    img += rng.normal(0, 0.012, (h, w, 1)).astype(np.float32)
    return np.clip(img, 0, 1).astype(np.float32)


def dat_vat(img: np.ndarray, tam=TAM, bk: float = BK_VAT) -> np.ndarray:
    """Đĩa đỏ sẫm có hoa văn sọc — màu không có ở đâu khác trong phông, nên «còn vật hay không»
    đo được bằng một ngưỡng màu."""
    out = img.copy()
    h, w = img.shape[:2]
    s = w / W
    cx, cy, r = tam[0] * w, tam[1] * h, bk * s
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    trong = (xx - cx) ** 2 + (yy - cy) ** 2 <= r * r
    soc = 0.08 * np.sin((xx + yy) / (3.0 * s))
    out[trong] = np.stack([0.10 + soc, 0.12 + soc, 0.75 + soc], axis=-1)[trong]   # BGR
    return np.clip(out, 0, 1).astype(np.float32)


def la_vat(img: np.ndarray) -> np.ndarray:
    """Pixel mang màu của vật (đỏ trội hẳn) — phông xám-ấm không bao giờ qua ngưỡng này."""
    return (img[..., 2] - img[..., 0]) > 0.35


def khoanh(tam=TAM, bk: float = BK_KHOANH, n: int = 8, w: int = W, h: int = H) -> list[float]:
    pts: list[float] = []
    for i in range(n):
        a = 2 * np.pi * i / n
        pts += [tam[0] + bk * np.cos(a) / W, tam[1] + bk * np.sin(a) / H]
    return pts


def net(offset, **kw) -> healing.HealStroke:
    return healing.HealStroke(mode="move", radius=RADIUS, points=khoanh(), offset=list(offset), **kw)


def mat_na_khung(shape, stroke) -> tuple[np.ndarray, int]:
    soft, box, fp = healing._patch_mask(shape, stroke)
    full = np.zeros(shape, np.float32)
    full[box[0], box[1]] = soft
    return full, fp


def doi(mask: np.ndarray, dy: int, dx: int) -> np.ndarray:
    """Dời mặt nạ, CẮT theo khung (không quấn vòng như `np.roll`)."""
    out = np.zeros_like(mask)
    h, w = mask.shape
    ys = slice(max(0, dy), min(h, h + dy)); xs = slice(max(0, dx), min(w, w + dx))
    out[ys, xs] = mask[ys.start - dy:ys.stop - dy, xs.start - dx:xs.stop - dx]
    return out


@pytest.fixture
def lama_that():
    """Ca nào xin fixture này thì được giữ LaMa thật (và tự bỏ qua khi máy không có model)."""
    if not inpaint_lama.available() or inpaint_lama._session() is None:
        pytest.skip("máy không có model LaMa")
    healing._AI_MEMO.clear()


@pytest.fixture(autouse=True)
def tat_lama(monkeypatch, request):
    if "lama_that" in request.fixturenames:
        yield
        return
    monkeypatch.setattr(inpaint_lama, "_session", lambda: None)
    healing._AI_MEMO.clear()
    yield
    healing._AI_MEMO.clear()


def test_a_vat_roi_nguon_toi_dich() -> None:
    goc = dat_vat(nen())
    s = net((0.35, 0.20))
    ra = healing.apply(goc, healing.HealParams(strokes=[s]))
    assert ra is not goc
    full, _ = mat_na_khung(goc.shape[:2], s)
    dx, dy = int(round(0.35 * W)), int(round(0.20 * H))
    nguon = full > 0.5
    dich = doi(full, dy, dx) > 0.5
    assert la_vat(goc)[nguon].sum() > 4000                       # đối chứng dương: vật CÓ ở nguồn
    assert la_vat(ra)[nguon].sum() == 0, "vật còn sót ở nguồn"
    assert la_vat(ra)[dich].sum() >= 0.97 * la_vat(goc)[nguon].sum(), "vật không tới đích đủ"
    # RUỘT VẬT trùng bản chụp TỪNG BIT. Vùng lõi lấy theo HÌNH CỦA VẬT (đĩa r=40 co vào 20 px),
    # KHÔNG theo hằng số bề rộng dải mà `_move_paste` đang dùng: lấy theo hằng số ấy thì mệnh đề
    # đúng BẰNG ĐỊNH NGHĨA với mọi bề rộng, và đúng chỗ đó đã để lọt lỗi mà (j) bắt được.
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    loi = np.sqrt((xx - TAM[0] * W) ** 2 + (yy - TAM[1] * H) ** 2) <= BK_VAT - 20
    assert loi.sum() > 1000
    assert np.array_equal(ra[doi(loi.astype(np.float32), dy, dx) > 0.5], goc[loi])


def test_b_ngoai_vung_do_trung_bit() -> None:
    goc = dat_vat(nen())
    s = net((0.35, 0.20))
    ra = healing.apply(goc, healing.HealParams(strokes=[s]))
    full, fp = mat_na_khung(goc.shape[:2], s)
    # Vùng đỡ NGUỒN = vùng khoanh nở 2·fp: lỗ lấp nở `fp` (xem `_move_patch`), cộng đuôi hoà biên
    # của đường lui Telea (Gauss σ = 0,18·fp, nhân 4σ ≈ 0,72·fp). Đường LaMa chỉ cần `fp`.
    # Vùng đỡ ĐÍCH = ĐÚNG vùng khoanh dời đi, không nở một pixel nào.
    k = 2 * fp
    nguon_no = cv2.dilate((full > 0.0).astype(np.uint8), np.ones((2 * k + 1, 2 * k + 1), np.uint8)) > 0
    dich = doi(full, int(round(0.20 * H)), int(round(0.35 * W))) > 0.0
    ngoai = ~(nguon_no | dich)
    assert ngoai.mean() > 0.9
    assert np.array_equal(ra[ngoai], goc[ngoai]), "pixel ngoài hai vùng đỡ bị đổi"
    assert not np.array_equal(ra[dich], goc[dich])


def test_c_dich_chong_len_nguon() -> None:
    goc = dat_vat(nen())
    s = net((0.06, 0.0))                                         # 48 px < đường kính vật 80 px
    ra = healing.apply(goc, healing.HealParams(strokes=[s]))
    full, fp = mat_na_khung(goc.shape[:2], s)
    dx = int(round(0.06 * W))
    nguon = full > 0.5
    dich = doi(full, 0, dx) > 0.5
    assert (nguon & dich).sum() > 1000                           # đúng là ca chồng nhau
    assert la_vat(ra)[nguon & ~dich].sum() == 0, "phần lỗ thò ra ngoài đích còn dính vật"
    assert la_vat(ra)[dich].sum() >= 0.97 * la_vat(goc)[nguon].sum(), "vật bị lỗ nguồn ăn mất"


def test_d_ra_ngoai_khung_thi_cat() -> None:
    goc = dat_vat(nen())
    # Nửa vật ra khỏi mép PHẢI: tâm đích = 0,30 + 0,70 = 1,00·W.
    ra = healing.apply(goc, healing.HealParams(strokes=[net((0.70, 0.0))]))
    assert la_vat(ra)[:, W - 45:].sum() > 1500, "nửa vật còn trong khung phải hiện ở mép phải"
    assert np.array_equal(ra[:, :60], goc[:, :60]), "vật quấn vòng sang mép trái"
    assert la_vat(ra)[:, :W - 60].sum() == 0
    # Ra HẲN ngoài khung ⇒ còn lại đúng phép xoá, không ném.
    xa = healing.apply(goc, healing.HealParams(strokes=[net((2.0, 0.0))]))
    assert la_vat(xa).sum() == 0
    # Góc trên-trái, âm cả hai chiều.
    goc2 = healing.apply(goc, healing.HealParams(strokes=[net((-0.30, -0.40))]))
    assert la_vat(goc2)[:45, :45].sum() > 800 and la_vat(goc2)[60:, 60:].sum() == 0


def test_e_bat_bien_do_phan_giai() -> None:
    s = net((0.35, 0.20))
    nho = healing.apply(dat_vat(nen()), healing.HealParams(strokes=[s]))
    to_goc = dat_vat(nen(2 * H, 2 * W, seed=7))
    to = healing.apply(to_goc, healing.HealParams(strokes=[s]))
    thu = cv2.resize(to, (W, H), interpolation=cv2.INTER_AREA)
    vat_nho, vat_to = la_vat(nho), la_vat(thu)
    giao = (vat_nho & vat_to).sum() / max(1, (vat_nho | vat_to).sum())
    assert giao > 0.95, f"vật ở 1× và 2× lệch nhau (IoU {giao:.3f})"
    ys, xs = np.where(vat_nho); ys2, xs2 = np.where(vat_to)
    assert abs(xs.mean() - xs2.mean()) < 1.0 and abs(ys.mean() - ys2.mean()) < 1.0


def test_f_dong_nhat() -> None:
    goc = dat_vat(nen())
    assert healing.apply(goc, healing.HealParams(strokes=[net((0.35, 0.2), enabled=False)])) is goc
    assert healing.apply(goc, healing.HealParams(strokes=[net((0.0, 0.0))])) is goc
    hai_dinh = healing.HealStroke(mode="move", radius=RADIUS, points=khoanh()[:4], offset=[0.3, 0.1])
    assert healing.apply(goc, healing.HealParams(strokes=[hai_dinh])) is goc
    thieu_offset = healing.HealStroke(mode="move", radius=RADIUS, points=khoanh())
    assert not healing.usable(thieu_offset)


def test_g_thu_tu_net() -> None:
    goc = dat_vat(nen())
    a_b = net((0.20, 0.0))
    b_c = healing.HealStroke(mode="move", radius=RADIUS, points=khoanh(tam=(0.50, 0.40)), offset=[0.0, 0.35])
    ra = healing.apply(goc, healing.HealParams(strokes=[a_b, b_c]))
    ys, xs = np.where(la_vat(ra))
    assert abs(xs.mean() - 0.50 * W) < 3 and abs(ys.mean() - 0.75 * H) < 3, (xs.mean(), ys.mean())
    nguoc = healing.apply(goc, healing.HealParams(strokes=[b_c, a_b]))
    ys2, xs2 = np.where(la_vat(nguoc))                           # B→C trước thì chưa có gì ở B để dời
    assert abs(xs2.mean() - 0.50 * W) < 3 and abs(ys2.mean() - 0.40 * H) < 3


def test_h_so_sach_biet_mode_moi() -> None:
    p = healing.HealParams(strokes=[net((0.35, 0.2))])
    assert "move" in healing.MODES
    assert healing.uses_ai(p) and healing.cost_estimate(p)["ai_strokes"] == 1
    assert healing.signature(p) != healing.signature(healing.HealParams(strokes=[net((0.36, 0.2))]))
    goc = dat_vat(nen())
    assert np.array_equal(healing.apply(goc, p), healing.apply(goc, p))        # tất định


#: Khung XEM TRƯỚC thật của app (cạnh dài 1598) và `useHealStore.radius` MẶC ĐỊNH — hai con số
#: này là cả điểm của (j): ở 800 px với radius 0,01 thì dải trộn chỉ 16 px và mọi vòng khoanh
#: đều «đủ lỏng», nên một bộ kiểm chỉ chạy ở cỡ fixture không bao giờ thấy lỗi người dùng thấy.
HA, WA = 1066, 1598
RADIUS_APP = 0.012                    # fp = round(0,012 · 1598) = 19 px ⇒ dải cứng cũ = 38 px


def canh_app(bk_vat: float, thua: float):
    """Phông dốc sáng MẠNH trái→phải (nguồn tối, đích sáng — điều kiện để Poisson lộ tay nghề),
    đĩa vân sọc bán kính `bk_vat`, vòng khoanh 16 cạnh dư `thua` px. Trả (ảnh, mặt nạ vật, nét)."""
    yy, xx = np.mgrid[0:HA, 0:WA].astype(np.float32)
    b = 0.20 + 0.60 * xx / WA
    bg = np.stack([b, b * 0.97, b * 0.93], axis=-1)
    bg = np.clip(bg + np.random.default_rng(11).normal(0, 0.012, (HA, WA, 1)), 0, 1).astype(np.float32)
    cx, cy = 400.0, 500.0
    trong = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) <= bk_vat
    soc = 0.08 * np.sin((xx + yy) / 3.0)
    img = bg.copy()
    img[trong] = np.stack([0.10 + soc, 0.12 + soc, 0.75 + soc], axis=-1)[trong]
    pts: list[float] = []
    for i in range(16):
        a = 2 * np.pi * i / 16
        pts += [(cx + (bk_vat + thua) * np.cos(a)) / WA, (cy + (bk_vat + thua) * np.sin(a)) / HA]
    s = healing.HealStroke(mode="move", radius=RADIUS_APP, points=pts, offset=[0.30, 0.05])
    return np.clip(img, 0, 1).astype(np.float32), trong, s


def test_j_loi_vat_song_o_co_that_cua_app(monkeypatch) -> None:
    """
    Vòng khoanh BÌNH THƯỜNG (dư 20 px quanh vật) ở cỡ thật của app phải để lại lõi vật nguyên vẹn.

    VÌ SAO PHẢI CÓ CA NÀY. `sau` đo từ ĐƯỜNG KHOANH, nên bề rộng dải trộn quyết định người dùng
    phải khoanh RỘNG BAO NHIÊU thì vật mới không bị nhuộm. Dải cứng `2·fp` = 38 px ở đây nuốt
    72,5% pixel của một vật r=40 (trung bình 11,1/255, đỉnh 32,8) — đúng lỗi «Poisson nhuộm vật».
    Ngưỡng dưới đây là NGƯỠNG HÀNH VI (mắt nhìn ra được), không phải hằng số của hàm: đổi luật
    trộn kiểu gì cũng được, miễn vật giữ được màu của nó.
    """
    goc, trong, s = canh_app(bk_vat=40, thua=20)
    dx, dy = int(round(0.30 * WA)), int(round(0.05 * HA))
    dich = np.zeros_like(trong)
    dich[dy:, dx:] = trong[:HA - dy, :WA - dx]

    # ĐỐI CHỨNG DƯƠNG: Poisson THUẦN trên chính ca này nhuộm vật thấy rõ — nếu phép đo không bắt
    # được cả cái này thì nó không bắt được gì, và hai mệnh đề dưới chỉ là hai câu nói suông.
    monkeypatch.setattr(healing, "_move_paste", healing._patch_seamless)
    poisson = healing.apply(goc, healing.HealParams(strokes=[s]))
    lech_poisson = float((np.abs(poisson[dich] - goc[trong]).mean(1) * 255).mean())
    assert lech_poisson > 20.0, f"ca thử không đủ chênh nền để đo (Poisson thuần chỉ {lech_poisson:.1f}/255)"
    monkeypatch.undo()

    ra = healing.apply(goc, healing.HealParams(strokes=[s]))
    sai = np.abs(ra[dich] - goc[trong]).mean(1) * 255
    trung_bit = ~(np.abs(ra[dich] - goc[trong]).max(1) > 0)
    assert sai.mean() <= 5.0, f"vật bị kéo tông theo nền đích ({sai.mean():.2f}/255 — dải trộn quá rộng)"
    assert trung_bit.mean() >= 0.50, f"lõi trùng bit chỉ còn {100 * trung_bit.mean():.1f}% diện tích vật"


def test_k_neo_poisson_theo_tam_mat_na() -> None:
    """
    `cv2.seamlessClone` ĐẶT LẠI `boundingRect(mask)` sao cho tâm nó trùng điểm neo, nên neo sai
    là cả bản vá rơi lệch. Bất biến bắt được chuyện đó mà không cần biết hằng số nào:
    ĐẮP CHÍNH MẢNH ẤY LÊN CHÍNH NÓ PHẢI LÀ PHÉP ĐỒNG NHẤT (gradient nguồn = gradient đích, biên
    trùng nhau ⇒ nghiệm Poisson chính là ảnh cũ). Mặt nạ lệch tâm mảnh 20 px: neo theo tâm mảnh
    cho sai số 8,17/255 trong mặt nạ, đỉnh 79,24 — mặt nạ lệch tâm là chuyện THƯỜNG, vì
    `_patch_mask` chỉ canh giữa được khi hộp không bị mép khung kẹp và `_move_patch` còn cắt mảnh
    theo khung khi đích thò ra ngoài.
    """
    h, w = 200, 200
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    img = np.clip(np.stack([0.30 + 0.25 * np.sin(xx / 7.0),
                            0.45 + 0.25 * np.sin(yy / 6.0),
                            0.55 + 0.20 * np.sin((xx + yy) / 5.0)], axis=-1), 0, 1).astype(np.float32)
    for cx in (100, 80, 60):                      # lệch tâm mảnh 0 · 20 · 40 px
        soft = np.zeros((h, w), np.float32)
        cv2.circle(soft, (cx, 100), 45, 1.0, -1)
        ra = healing._patch_seamless(img, img, soft, 8)
        sai = np.abs(ra - img).mean(2) * 255
        trong = soft > 0.5
        assert sai[trong].mean() <= 0.5, f"lệch {100 - cx} px: vá rơi sai chỗ ({sai[trong].mean():.2f}/255)"
        assert sai.max() <= 2.0, f"lệch {100 - cx} px: đỉnh {sai.max():.2f}/255"
    # ĐỐI CHỨNG DƯƠNG: nguồn KHÁC đích thì phép đo phải thấy một bản vá thật, không phải số 0.
    khac = np.clip(img[:, ::-1] + 0.15, 0, 1)
    soft = np.zeros((h, w), np.float32)
    cv2.circle(soft, (80, 100), 45, 1.0, -1)
    vaa = np.abs(healing._patch_seamless(img, khac, soft, 8) - img).mean(2) * 255
    assert vaa[soft > 0.5].mean() > 3.0, "phép đo không thấy cả một bản vá thật"


def test_l_cong_bo_co_healmove() -> None:
    """
    Engine biết làm mà `/health.features` không nói ra thì app không có gì để CHẶN cái nút.

    Đây là cái bẫy đã ĐO của `healNen` lặp lại nguyên hình: engine CŨ gặp `mode` lạ là rơi về
    `quick` TRONG IM LẶNG (`apply`: `if mode not in MODES: mode = "quick"`), nên trên một bản cài
    có app mới và payload engine cũ, người dùng khoanh một vật rồi kéo — và nhận về một vệt
    khuếch tán Telea trong vùng khoanh, vật vẫn nằm nguyên chỗ cũ, không một lời báo.

    Đọc `service.py` NHƯ VĂN BẢN (không `import`) — cùng lý do với `test_exif_out`: nạp module ấy
    kéo theo cả tầng HTTP.
    """
    src = (Path(__file__).resolve().parent.parent / "server" / "service.py").read_text(encoding="utf-8")
    assert '"healNen"' in src                                    # đối chứng dương: cách đọc này có hiệu lực
    assert '"healMove"' in src, "`/health.features` chưa công bố cờ 'healMove'"


def test_i_duong_lama_that(lama_that) -> None:
    sach, goc = nen(), dat_vat(nen())
    s = net((0.35, 0.20))
    ra = healing.apply(goc, healing.HealParams(strokes=[s]))
    full, _ = mat_na_khung(goc.shape[:2], s)
    nguon = full > 0.5
    assert la_vat(ra)[nguon].sum() == 0
    sai_lama = float(np.abs(ra[nguon] - sach[nguon]).mean())
    assert sai_lama < 0.03, f"lỗ nguồn không giống phông ({sai_lama:.4f})"
    assert np.array_equal(healing.apply(goc, healing.HealParams(strokes=[s])), ra)   # memo ⇒ trùng bit


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
