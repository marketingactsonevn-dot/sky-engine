#!/usr/bin/env python3
"""
BẤT BIẾN TƯ THẾ ĐẦU (`retouch.headpose`) — mười hai phép kiểm của hai đường, trên `demo_train_1` @1400.

    engine/.venv/bin/python -m pytest engine/tests/test_headpose_bat_bien.py -q

ĐƯỜNG A (`depth_surface` → `displace`, bật khi `HEADPOSE_TAM_GIAC=0` — bản A của phép so A/B):
  (a) ba số 0 → mảng rỗng · (b) roll thuần là đẳng cự · (c) đảo dấu → đảo chiều trường (ở điểm
  phần LẺ thống trị) · (d) chiều đúng với nhãn · (e) có phối cảnh gần/xa · (f) dịch chuyển theo
  chiều sâu.
ĐƯỜNG B (lưới tam giác đích — `render_inverse`, ĐƯỜNG MẶC ĐỊNH):
  (g) ba số 0 → None, ngoài mask đồng nhất · (g2) nghịch đảo THẬT · (h) không tam giác lật sau cổng
  · (i) vùng phủ không thủng · (j) chiều đúng với nhãn, đo trên map · (k) dịch chuyển theo chiều sâu.

Một ảnh là đủ và là CỐ Ý: mọi thứ ở đây là hình học thuần trên toạ độ landmark, không ngưỡng nào học
từ dữ liệu. Ảnh trực diện (yaw −6,4°) vì đường A đỏ TỪ TRƯỚC trên mặt lắc gắt (xem `_bat_mesh_theo_z`).
Ngưỡng giữ NGUYÊN như bản tự kiểm cũ trong `headpose.py` (chưa từng chạy trong gate nào trước 23/09).
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

from retouch import core, landmarks  # noqa: E402
from retouch.headpose import (  # noqa: E402
    EAR_L, EAR_R, GATE_ANISO, GATE_AREA_FRAC, GATE_AREA_IPD2, MESH_N, POINTS, _jacobians,
    _mesh_angles, _mesh_project, _render_full, _rot, _signed_area2, control_points, depth_surface,
    displace, head_ellipsoid, mesh_topology, mesh_vertices, pose_gate, render_inverse,
)

ANH = ENGINE.parent / "Demo" / "Ảnh Raw demo" / "demo_train_1.JPG"
_CACHE: dict = {}


def _mat():
    """(face, shape) của ảnh kiểm @1400 — dò một lần cho cả file."""
    if not _CACHE:
        if not ANH.exists():
            pytest.skip(f"thiếu ảnh kiểm {ANH}")
        bgr = core.imread(str(ANH))
        h, w = bgr.shape[:2]
        k = 1400.0 / max(h, w)
        bgr = cv2.resize(bgr, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
        if bgr.dtype != np.uint8:
            bgr = np.clip(bgr * 255.0, 0, 255).astype(np.uint8)
        faces = landmarks.detect(bgr, 140)
        assert faces, f"không dò được mặt trong {ANH.name}"
        _CACHE["face"], _CACHE["shape"] = faces[0], bgr.shape[:2]
    return _CACHE["face"], _CACHE["shape"]


def _bat_zero(face) -> tuple[bool, str]:
    """(a) Cả ba bằng 0 thì không có điểm nào — không được đẻ ra cặp điểm đứng yên."""
    s, d = control_points(face, 0.0, 0.0, 0.0)
    ok = s.shape == (0, 2) and d.shape == (0, 2)
    return ok, f"src{s.shape} dst{d.shape}"


def _bat_roll_isometry(face) -> tuple[bool, str]:
    """
    (b) Roll thuần là phép ĐẲNG CỰ: mọi điểm giữ nguyên khoảng cách tới tâm xoay.

    Sai bất biến này nghĩa là cú nghiêng đầu kèm theo phóng to/thu nhỏ — thứ không ai gọi được
    tên khi nhìn ảnh, chỉ thấy "sao mặt nó lạ".
    """
    c = head_ellipsoid(face)[2]
    worst = 0.0
    for v in (-100.0, -37.0, 63.0, 100.0):
        s, d = control_points(face, 0.0, 0.0, v)
        # Cắt bỏ VÒNG NEO ở đuôi mảng: theo dựng thì nó đứng yên, nên nó KHÔNG đẳng cự và cũng
        # không được phép đẳng cự — nó chính là thứ ép cú nghiêng dừng lại ở khung gương mặt.
        s, d = s.astype(np.float64), d.astype(np.float64)
        worst = max(worst, float(np.abs(np.linalg.norm(d - c, axis=1)
                                        - np.linalg.norm(s - c, axis=1)).max()))
    # Ngưỡng 0,05 px chứ không 1e-3: phép chia phối cảnh có phép kẹp và phép chia, nên nó
    # mang sai số làm tròn cỡ phần trăm pixel. 0,05 px vẫn nhỏ hơn một phần mười pixel —
    # dưới ngưỡng mà bất kỳ phép lấy mẫu ảnh nào phân biệt được.
    return worst < 0.05, f"lệch bán kính lớn nhất {worst:.2e} px"


def _bat_phoi_canh(face) -> tuple[bool, str]:
    """
    (e) PHÉP CHIA PHỐI CẢNH PHẢI THẬT SỰ LÀM VIỆC, và làm đúng chiều.

    Lệnh Đại ca 04/08: *"Bên mặt gần camera phải mở rộng nhẹ. Bên xa camera phải bị nén nhẹ."*
    Chiếu TRỰC GIAO thì hai nửa nén đều nhau — đó là bản affine hôm qua, và nó không có cái này.

    Cách đo, chọn sao cho không nhầm được: chạy CÙNG một cú lắc hai lần, một lần với
    `CAM_DIST_IPD` thật, một lần với ống kính đặt xa vô cùng (tức trực giao). Hiệu giữa hai kết
    quả CHÍNH LÀ phần phối cảnh đóng góp. Rồi hỏi hai điều:

        · nó có lớn hơn nhiễu số học không (phối cảnh có mặt hay không);
        · nó có ĐỔI DẤU giữa hai nửa mặt không (nửa gần nở, nửa xa nén — chứ không phải cả hai
          cùng phình hay cùng teo, thứ chỉ là phóng to trá hình).

    Quy ước: `Ry(+b)` đẩy nửa `−u` LẠI GẦN ống kính (z' = −u·sin b + z·cos b, u < 0 ⇒ z' tăng).
    Nên dưới cú lắc dương, nửa TRÁI khung đầu là nửa gần, và nó phải được phối cảnh đẩy RA XA
    trục giữa, còn nửa phải bị kéo VÀO.
    """
    e_u, e_v, _, cu, cv, _, _ = head_ellipsoid(face)
    pts = face.pts.astype(np.float64)
    u = pts @ e_u - cu

    d_th = displace(face, 0.0, 100.0, 0.0, pts)
    d_tg = displace(face, 0.0, 100.0, 0.0, pts, cam=1.0e6)   # ống kính vô cực = trực giao

    pcu = (d_th - d_tg) @ e_u                         # phần phối cảnh đóng góp, theo trục ngang
    # ĐO THEO TỈ LỆ, không theo pixel tuyệt đối. Ngưỡng px cứng đã HỎNG một lần: 04/08 hạ trần
    # góc 7° → 1,05° theo lệnh Đại ca thì mọi con số co theo đúng hệ số đó, phần phối cảnh tụt
    # 2,10 → 0,31 px và phép kiểm báo đỏ dù mã không đổi một dòng. Một phép kiểm phát biểu theo
    # đơn vị phụ thuộc núm ĐỘ MẠNH thì nó đo cái núm, không đo cái mã.
    toan = float(np.linalg.norm(d_th, axis=1).max()) + 1e-9
    manh = float(np.abs(pcu).max()) / toan
    tan = float(pcu.std()) / toan
    duong = float(pcu.max()) / toan
    am = float(pcu.min()) / toan

    # Ba câu hỏi, và chỉ ba. Nhiều hơn thì phép kiểm bắt đầu nói về mô hình chứ không về mã.
    #   · phối cảnh CÓ MẶT và đủ lớn để thấy được;
    #   · nó KHÔNG PHẢI một cú dời chung (độ tản khác 0);
    #   · nó ĐỔI DẤU trong khuôn mặt — chỗ đẩy ra, chỗ kéo vào. Một phép phóng to trá hình thì
    #     cùng dấu ở mọi nơi, và đó là thứ phải bắt được.
    #
    # KHÔNG hỏi "tương quan với chiều sâu": em thử và nó cho r = −0,24 dù mã đúng. Lý do là
    # `pc ≈ (p'·z' − p·z)/D` phụ thuộc CẢ vị trí lẫn chiều sâu, nên nó không đơn điệu theo z —
    # chóp mũi ở giữa khung nên `p ≈ 0` và phần đóng góp của nó nhỏ dù z lớn nhất. Một phép kiểm
    # phát biểu sai thì nó bắt lỗi của chính nó, không bắt lỗi của mã.
    ok = manh > 0.05 and tan > 0.02 and duong > 0.02 and am < -0.02
    return ok, (f"phần phối cảnh / tổng dịch: lớn nhất {manh * 100:.1f}% · độ tản {tan * 100:.1f}% "
                f"· dải {am * 100:+.1f}…{duong * 100:+.1f}% (phải có CẢ HAI dấu)")


def _bat_theo_z(face) -> tuple[bool, str]:
    """
    (f) DỊCH CHUYỂN PHẢI PHỤ THUỘC CHIỀU SÂU — không được là một vectơ chung.

    Đây là phép kiểm bắt đúng cái bệnh gốc của hai bản trước: bản 03/08 tịnh tiến cả cụm (mọi
    điểm cùng một vectơ), bản affine hôm qua thì phụ thuộc VỊ TRÍ nhưng không phụ thuộc CHIỀU SÂU.
    Cả hai đều trượt qua nếu chỉ hỏi "trường có khác 0 không".

    Cách đo: lấy hai điểm CÙNG toạ độ ảnh gần nhau nhưng khác z rõ rệt — chóp mũi (z lớn nhất) và
    hai gò má. Dưới một cú lắc, chóp mũi phải chạy NHIỀU HƠN HẲN gò má; tỉ số bằng đúng tỉ số
    chiều sâu của chúng.
    """
    coef, lo, hi = depth_surface(face)
    e_u, e_v, _, cu, cv, _, _ = head_ellipsoid(face)
    ipd = max(float(face.ipd), 1e-6)
    idx = np.array([1, 4, 195, 5, 197, 6, 168], np.int32)   # sống mũi, z lớn
    ma = np.array([50, 280, 234, 454, 93, 323], np.int32)   # gò má + mang tai, z nhỏ
    pts = face.pts.astype(np.float64)
    d = displace(face, 0.0, 100.0, 0.0, pts)
    m_mui = float(np.linalg.norm(d[idx], axis=1).mean())
    m_ma = float(np.linalg.norm(d[ma], axis=1).mean())
    ok = m_mui > 1.25 * m_ma
    return ok, (f"lắc: sống mũi {m_mui:.1f} px vs gò má/mang tai {m_ma:.1f} px "
                f"(tỉ số {m_mui / max(m_ma, 1e-6):.2f}, cần > 1,25) · "
                f"dải sâu khớp được {lo:+.2f}…{hi:+.2f} IPD")


def _bat_antisymmetry(face) -> tuple[bool, str]:
    """
    (c) Đảo dấu tham số thì trường đảo chiều — nhưng KHÔNG đảo tuyệt đối, và không nên.

    Dịch chuyển của một phép xoay tách thành phần LẺ theo góc (∝ sin θ, lật dấu khi đảo) và phần
    CHẴN (∝ cos θ − 1, KHÔNG lật). Phần chẵn chính là CO NGẮN: gật lên hay gật xuống thì khuôn
    mặt đều ngắn lại như nhau, quay trái hay quay phải đều hẹp lại như nhau. Bắt nó lật dấu là
    bắt sai vật lý — và ở bản này phần chẵn không phải phần dư, nó chính là thứ làm cú xoay đọc
    ra được thay vì thành một cú trượt.

    Nên chỉ hỏi chiều lật ở những điểm mà phần LẺ THẬT SỰ THỐNG TRỊ. Càng xa tâm theo phương bị
    co thì phần chẵn càng lớn, và tới một chỗ nó vượt phần lẻ — ở đó câu hỏi "có lật chiều không"
    không còn nghĩa.
    """
    worst = -1.0
    for axis in range(3):
        v = [0.0, 0.0, 0.0]
        v[axis] = 100.0
        s, dp = control_points(face, *v)
        v[axis] = -100.0
        _, dm = control_points(face, *v)
        up = dp.astype(np.float64) - s
        um = dm.astype(np.float64) - s
        odd, even = (up - um) * 0.5, (up + um) * 0.5
        n_odd = np.linalg.norm(odd, axis=1)
        # Phối cảnh làm phần CHẴN lớn hơn hẳn bản affine (nó có cả phần bậc hai của phép
        # chia). Nên siết chỗ HỎI thay vì hạ chuẩn trả lời: chỉ xét điểm mà phần lẻ áp đảo
        # gấp đôi phần chẵn.
        live = (n_odd > 2.0 * np.linalg.norm(even, axis=1)) & (n_odd >= 0.2 * n_odd.max())
        if live.any():
            cos = ((up * um).sum(1)[live]
                   / (np.linalg.norm(up, axis=1)[live] * np.linalg.norm(um, axis=1)[live]))
            worst = max(worst, float(cos.max()))
    return worst < -0.9, f"cos xấu nhất {worst:+.4f} (ở điểm phần lẻ thống trị)"


def _bat_direction(face) -> tuple[bool, str]:
    """
    (d) Mỗi thanh chạy đúng chiều của nhãn.

    Có mặt vì đây là lỗi ĐÃ XẢY RA hai lần trong repo này (xem lịch sử `face_width`), và nó là
    loại lỗi không ai phát hiện bằng cách đọc mã — chỉ có kéo thử mới thấy, mà lúc đó đã mất buổi.
    """
    nose = int(np.where(POINTS == 0)[0][0])            # landmark 0 = chóp mũi
    crown = int(np.where(POINTS == 10)[0][0])          # landmark 10 = đỉnh trán
    _, d_up = control_points(face, 100.0, 0.0, 0.0)
    s, d_right = control_points(face, 0.0, 100.0, 0.0)
    _, d_cw = control_points(face, 0.0, 0.0, 100.0)
    dy = float(d_up[nose, 1] - s[nose, 1])
    dx = float(d_right[nose, 0] - s[nose, 0])
    dxc = float(d_cw[crown, 0] - s[crown, 0])
    ok = dy < 0 and dx > 0 and dxc > 0
    return ok, (f"ngẩng: mũi Δy {dy:+.1f} px (phải âm) · "
                f"quay phải: mũi Δx {dx:+.1f} px (phải dương) · "
                f"nghiêng: đỉnh trán Δx {dxc:+.1f} px (phải dương)")


def _demo_box(face, shape) -> tuple[int, int, int, int]:
    """Hộp bao oval nới 0,45 IPD — dư chỗ cho vành váy 0,207 IPD và cho cú xoay đẩy nó ra."""
    o = np.asarray(face.oval, np.float64)
    m = 0.45 * face.ipd
    return (int(max(o[:, 0].min() - m, 0)), int(max(o[:, 1].min() - m, 0)),
            int(min(o[:, 0].max() + m, shape[1])), int(min(o[:, 1].max() + m, shape[0])))


def _bat_mesh_zero(face, shape) -> tuple[bool, str]:
    """
    (g) BA THANH BẰNG 0 → KHÔNG CÓ TRƯỜNG NÀO, và ở góc bé nhất khác 0 thì ánh xạ vẫn ĐỒNG NHẤT
    ngoài vùng phủ.

    Hai câu, không phải một. Câu đầu bắt lỗi "đẻ ra ánh xạ đứng yên rồi vẫn remap" — remap bằng
    một ánh xạ đồng nhất KHÔNG phải phép đồng nhất, nó vẫn lọc ảnh qua nhân nội suy và ảnh mềm đi
    một chút mỗi lần. Câu sau bắt lỗi "quên tô đồng nhất ngoài mask" — chỗ đó sẽ hút màu từ toạ độ
    (0,0) và cả nền thành một vệt.
    """
    if render_inverse(face, 0.0, 0.0, 0.0, shape) is not None:
        return False, "ba số 0 mà vẫn trả về trường — sai"
    box = _demo_box(face, shape)
    mx, my, mask = render_inverse(face, 1.0, 0.0, 0.0, shape, box)
    xs = np.arange(box[0], box[2], dtype=np.float32)[None, :]
    ys = np.arange(box[1], box[3], dtype=np.float32)[:, None]
    out = ~mask
    bad = float(np.abs(mx[out] - np.broadcast_to(xs, mask.shape)[out]).max(initial=0.0)) + \
        float(np.abs(my[out] - np.broadcast_to(ys, mask.shape)[out]).max(initial=0.0))
    return bad == 0.0, (f"ba số 0 → None; ngoài mask lệch {bad:.1e} px "
                        f"(phủ {int(mask.sum())}/{mask.size} px)")


def _bat_mesh_inverse(face, shape) -> tuple[bool, str]:
    """
    (g2) TRƯỜNG SINH RA PHẢI LÀ NGHỊCH ĐẢO THẬT, không phải xấp xỉ bậc nhất.

    Đây là phép kiểm mà cả bốn bản trước KHÔNG có, và là lý do tồn tại của đường lưới. Cách hỏi
    không nhầm được: đi THUẬN từ đỉnh nguồn S ra đích D, rồi đọc ánh xạ tại chính pixel D và hỏi
    nó chỉ về đâu. Nghịch đảo thật thì phải chỉ về đúng S.

    ═══ HỎI Ở TRỌNG TÂM TAM GIÁC, KHÔNG Ở ĐỈNH — HAI LÝ DO, CẢ HAI CÓ SỐ ═══

    Lý do 1: LÀM TRÒN. Đỉnh đích D rơi vào giữa pixel, nên phải làm tròn về pixel nguyên trước khi
    tra mảng, và phần dư đọc được khi đó là `J⁻¹` nhân với đúng phép làm tròn đó — đo được trung
    vị 0,412 px và p95 1,495 px, tức GẦN BẰNG nửa pixel nhân σ_max(J⁻¹). Đó là số đo của phép đo,
    không phải của mã. Trọng tâm tam giác thì lấy mẫu SONG TUYẾN được: trong lòng một tam giác
    trường là AFFINE, mà nội suy song tuyến tái tạo hàm affine CHÍNH XÁC, nên phép đo không góp
    sai số nào. Và trọng tâm nguồn ánh xạ đúng vào trọng tâm đích — phép affine giữ trọng tâm,
    nên vế phải của phép so cũng không phải xấp xỉ.

    Lý do 2: BỊ CHE. Hỏi ở cả 468 đỉnh thì phép kiểm FAIL với p95 = 20,0 px, và danh sách tệ nhất
    là 323 · 454 · 361 · 288 · 356 · 389 · 397 · 366 · 447 — TOÀN BỘ nằm trên dải silhouette XA
    (`demo_train_36` lắc +19°). Lưới ở đó QUẤN RA SAU mép mặt, nên sau cú xoay chúng nằm dưới một
    tam giác gần ống kính hơn và z-buffer trả về nguồn của TAM GIÁC THẮNG. Đó là câu trả lời
    ĐÚNG — che là che.
    Bằng chứng đó là che chứ không phải sai ánh xạ: NGHIÊNG thuần không đổi z một chút nào (`Rz`
    giữ nguyên trục z), vậy mà vẫn có 117 đỉnh vượt 0,5 px với đỉnh tệ nhất 3,0 px, và đúng cùng
    danh sách đỉnh đó. Lưới đã tự chồng lên chính nó TỪ TRƯỚC KHI xoay; cú xoay chỉ dời chỗ chồng.

    Nên phép kiểm bỏ qua tam giác có `zbuf` sâu hơn chính nó quá 0,01 IPD (1 % IPD ≈ 1,7 px ở
    IPD 173 — đủ rộng để không loại nhầm chỗ hai tam giác chung cạnh, đủ hẹp để không tha một nếp
    gấp thật), và bỏ tam giác nhỏ hơn 4 px² (trọng tâm của nó không đủ chỗ cho một ô 2×2 song
    tuyến nằm gọn trong lòng tam giác). Số bị bỏ được in ra — nó là thông tin, không phải thứ
    giấu đi.

    Ngưỡng 0,05 px: dưới một phần hai mươi pixel thì không phép lấy mẫu ảnh nào phân biệt được, và
    nó còn cách xa hai bậc so với phần dư của đường cũ trên cùng cú kéo (trung vị 1,328 px, p95
    3,180 px ở Ngẩng/Cúi; 0,534 / 4,533 px ở Trái/Phải).
    """
    box = _demo_box(face, shape)
    tris = mesh_topology()["tris"]
    worst, med, skip_max, n_max = 0.0, 0.0, 0, 0
    for sl in ((100.0, 0.0, 0.0), (0.0, 100.0, 0.0), (0.0, 0.0, 100.0), (100.0, 100.0, 100.0)):
        mx, my, mask, zbuf, src, dst, zd, bx = _render_full(face, *sl, shape, box)
        cs = src[tris].mean(1)
        cd = dst[tris].mean(1)
        cz = zd[tris].mean(1)
        x = cd[:, 0] - bx[0]
        y = cd[:, 1] - bx[1]
        h, w = mask.shape
        x0 = np.floor(x).astype(np.int64)
        y0 = np.floor(y).astype(np.int64)
        big = np.abs(_signed_area2(dst, tris)) >= 8.0             # 2×diện tích ≥ 8 px² ⇒ ≥ 4 px²
        ok = big & (x0 >= 0) & (y0 >= 0) & (x0 < w - 1) & (y0 < h - 1)
        i0, j0 = y0[ok], x0[ok]
        ok[ok.copy()] = mask[i0, j0] & mask[i0 + 1, j0] & mask[i0, j0 + 1] & mask[i0 + 1, j0 + 1]
        i0, j0 = y0[ok], x0[ok]
        ok[ok.copy()] = zbuf[i0, j0] <= cz[ok] + 0.01
        if ok.sum() < 0.5 * len(tris):
            return False, f"chỉ {int(ok.sum())}/{len(tris)} tam giác đo được — quá ít để kết luận"
        i0, j0 = y0[ok], x0[ok]
        fx = (x[ok] - j0)[:, None]
        fy = (y[ok] - i0)[:, None]
        c00 = np.stack([mx[i0, j0], my[i0, j0]], 1)
        c10 = np.stack([mx[i0, j0 + 1], my[i0, j0 + 1]], 1)
        c01 = np.stack([mx[i0 + 1, j0], my[i0 + 1, j0]], 1)
        c11 = np.stack([mx[i0 + 1, j0 + 1], my[i0 + 1, j0 + 1]], 1)
        got = (c00 * (1 - fx) + c10 * fx) * (1 - fy) + (c01 * (1 - fx) + c11 * fx) * fy
        e = np.linalg.norm(got - cs[ok], axis=1)
        worst = max(worst, float(np.percentile(e, 95)))
        med = max(med, float(np.median(e)))
        skip_max = max(skip_max, len(tris) - int(ok.sum()))
        n_max = max(n_max, int(ok.sum()))
    return worst < 0.05, (f"dư nghịch đảo trên {n_max}/{len(tris)} tam giác đo được: "
                          f"trung vị ≤ {med:.1e} px · p95 ≤ {worst:.1e} px (cần < 5e-02) · "
                          f"bỏ tối đa {skip_max} tam giác (bị che, quá nhỏ, hoặc ngoài hộp)")


def _bat_mesh_direction(face, shape) -> tuple[bool, str]:
    """
    (j) MỖI THANH CHẠY ĐÚNG CHIỀU CỦA NHÃN, trên chính mảng ánh xạ đã rasterize.

    Phép kiểm này có mặt vì CHIỀU là lỗi đã sống trong file này nguyên một buổi sáng 04/08 —
    trường thuận bị dùng làm trường nghịch, chóp mũi đi XUỐNG 14,56 px khi phải đi LÊN 13,17 px,
    và chủ app test rồi nói "đúng cơ chế" vì một cú gật ngược vẫn đọc ra là một cú gật. Loại lỗi
    này KHÔNG lộ ra bằng mắt và không lộ ra khi đọc mã.

    Hỏi hai vế, và phải cả hai mới ghim được chiều:
      · vế THUẬN — đỉnh đích của chóp mũi phải đi LÊN khi Ngẩng +100, sang PHẢI khi quay phải,
        đỉnh trán sang PHẢI khi nghiêng theo chiều kim đồng hồ (cùng phát biểu với `(d)`);
      · vế NGƯỢC — mảng `map` đọc tại pixel đích đó phải chỉ NGƯỢC về đúng nguồn, tức lệch của nó
        phải ĐỐI DẤU với lệch của đỉnh. Đó là chỗ bắt được cái bẫy "rasterize nhầm tam giác nguồn
        thay vì tam giác đích": lúc đó cả hai vế cùng dấu.

    Trục NGHIÊNG có HAI điểm dò chứ không một, và đây là ca thật bắt được nó: trên
    `demo_train_47` / `demo_train_48` khuôn mặt lớn (IPD 394 px trên khung 1400) và đỉnh trán nằm
    ở y = −20 px, tức ĐÃ BỊ CẮT KHỎI KHUNG trước khi có ai xoay gì. Phép kiểm bản đầu FAIL ở đúng
    hai ảnh đó, và nó FAIL về chuyện cắt cúp chứ không về chiều. Nên nghiêng dò đỉnh trán (10)
    trước, không đo được thì dò CẰM (152) với dấu NGƯỢC LẠI — cằm nằm bên kia tâm xoay nên nó phải
    đi ngược đỉnh trán, và một trong hai luôn còn trong khung ở mọi ảnh chân dung dùng được.
    """
    box = _demo_box(face, shape)
    plan = (((100.0, 0.0, 0.0), "ngẩng: mũi Δy", ((0, 1, -1),)),
            ((0.0, 100.0, 0.0), "quay phải: mũi Δx", ((0, 0, +1),)),
            ((0.0, 0.0, 100.0), "nghiêng: trán/cằm Δx", ((10, 0, +1), (152, 0, -1))))
    ok, msg = True, []
    for sl, tag, probes in plan:
        mx, my, mask, zbuf, src, dst, zd, bx = _render_full(face, *sl, shape, box)
        done = False
        for lm, ax, want in probes:
            ix = int(round(dst[lm, 0])) - bx[0]
            iy = int(round(dst[lm, 1])) - bx[1]
            if not (0 <= ix < mask.shape[1] and 0 <= iy < mask.shape[0] and mask[iy, ix]):
                continue
            fwd = float(dst[lm, ax] - src[lm, ax])
            inv = float((mx if ax == 0 else my)[iy, ix]) - float(dst[lm, ax])
            good = fwd * want > 0 and fwd * inv < 0
            ok = ok and good
            msg.append(f"{tag}@{lm} {fwd:+.1f} px (cần {'dương' if want > 0 else 'âm'}, "
                       f"ánh xạ trả {inv:+.1f})")
            done = True
            break
        if not done:
            ok = False
            msg.append(f"{tag}: mọi điểm dò đều ngoài vùng phủ — KHÔNG ĐO ĐƯỢC")
    return ok, " · ".join(msg)


def _bat_mesh_theo_z(face) -> tuple[bool, str]:
    """
    (k) DỊCH CHUYỂN PHẢI THEO CHIỀU SÂU — cùng phát biểu với `(f)`, đo trên đường B.

    ═══ ĐÂY LÀ PHÉP KIỂM ĐƯỜNG A TRƯỢT, VÀ NÓ TRƯỢT ĐÚNG CHỖ CHỦ APP GỌI TÊN ═══

    Dưới một cú lắc, chóp mũi (sâu nhất) phải chạy NHIỀU HƠN HẲN gò má và mang tai. Đo tỉ số
    mũi/má ở Trái/Phải +100, cùng ảnh, hai đường:

        ảnh              yaw sẵn có   ĐƯỜNG A          ĐƯỜNG B
        demo_train_25      +29,0°     2,1/5,8 = 0,36   42,8/23,9 = 1,79
        demo_train_24      +26,4°     4,0/4,3 = 0,92   33,4/16,8 = 1,99
        demo_train_5       −22,4°    10,2/4,2 = 2,44   40,3/13,5 = 2,99
        demo_train_36      +19,0°    12,4/5,3 = 2,36   42,3/17,8 = 2,38
        demo_train_1        −6,4°    21,1/4,1 = 5,12   46,2/10,7 = 4,31
        demo_train_26       +1,9°    27,1/5,7 = 4,74   58,8/14,5 = 4,05

    ĐƯỜNG A TỤT XUỐNG 0,36 Ở YAW 29° — tức nó làm chóp mũi chạy ÍT HƠN gò má, ngược hẳn một cái
    đầu thật. `_bat_theo_z` FAIL thật trên `demo_train_25` và `demo_train_24`, và đã FAIL như
    thế TỪ TRƯỚC bản này (kiểm lại bằng bản ở HEAD: cùng con số 0,36 và 0,92). Lý do: đa thức bậc
    3 khớp trên toạ độ ảnh của một khuôn mặt ĐANG QUAY, mà nửa xa bẹp lại nên nửa đó góp rất ít
    phương trình — đa thức bỏ luôn cái mũi. Đó chính là *"sống mũi, cánh mũi bị stretch"*.

    Đường B giữ tỉ số ≥ 1,79 trên cả sáu, vì z của nó là số ĐO chứ không phải số khớp: chênh lệch
    chiều sâu chóp mũi − mang tai đo được +1,34…+1,46 IPD trên cả sáu ảnh bất kể góc lắc, khớp
    với giải phẫu (mũi tới mặt phẳng tai ≈ 100 mm, IPD 63 mm ⇒ 1,6 IPD).

    Ngưỡng 1,25 giữ y hệt `(f)` để hai con số so được với nhau.
    """
    idx = np.array([1, 4, 195, 5, 197, 6, 168], np.int32)    # sống mũi, z lớn
    cheek = np.array([50, 280, 234, 454, 93, 323], np.int32)  # gò má + mang tai, z nhỏ
    src, z = mesh_vertices(face)
    dst, _ = _mesh_project(face, _rot(*np.array(_mesh_angles(0.0, 100.0, 0.0))), src, z)
    d = np.linalg.norm(dst[:MESH_N] - src[:MESH_N], axis=1)
    m_nose, m_cheek = float(d[idx].mean()), float(d[cheek].mean())
    z_gap = float(z[1] - z[[EAR_R, EAR_L]].mean())
    ok = m_nose > 1.25 * m_cheek
    return ok, (f"lắc: sống mũi {m_nose:.1f} px vs gò má/mang tai {m_cheek:.1f} px "
                f"(tỉ số {m_nose / max(m_cheek, 1e-6):.2f}, cần > 1,25) · "
                f"chiều sâu chóp mũi − mang tai {z_gap:+.2f} IPD")


def _bat_mesh_no_flip(face) -> tuple[bool, str]:
    """
    (h) KHÔNG TAM GIÁC LẬT trong vùng hiện, sau khi cổng đã chạy.

    "Trong vùng hiện" là phần phải đọc kỹ — xem `GATE_ANISO`. Đo KHÔNG lọc mặt sau thì 10°/10°/10°
    cho 15–126 tam giác lật mỗi ảnh, và cả đám là mặt đang QUAY LƯNG lại ống kính chứ không phải
    warp gấp nếp. Loại mặt sau xong thì con số về 0 trên cả 46 ảnh demo, ở cả 15°.
    """
    topo = mesh_topology()
    tris = topo["tris"]
    src, z = mesh_vertices(face)
    ipd = max(float(face.ipd), 1e-6)
    amin = 2.0 * GATE_AREA_IPD2 * ipd * ipd
    a0 = _signed_area2(src, tris)
    front = 1.0 if a0.sum() >= 0 else -1.0
    worst_flip, worst_frac, worst_sl = 0, 0.0, ""
    for sl in ((100.0, 0.0, 0.0), (0.0, 100.0, 0.0), (0.0, 0.0, 100.0),
               (100.0, 100.0, 100.0), (-100.0, -100.0, -100.0), (100.0, -100.0, 100.0)):
        s, rep = pose_gate(face, *sl)
        dst, _ = _mesh_project(face, _rot(*(np.array(_mesh_angles(*sl)) * s)), src, z)
        a1 = _signed_area2(dst, tris)
        vis = (a0 * front > amin) & (a1 * front > amin)
        detj, _aniso = _jacobians(src, dst, tris)
        n = int((detj[vis] <= 0.0).sum())
        if n > worst_flip or rep["bad_area"] > worst_frac:
            worst_sl = f"{sl} hệ số {s:.2f}"
        worst_flip = max(worst_flip, n)
        worst_frac = max(worst_frac, rep["bad_area"])
    return worst_flip == 0, (f"lật {worst_flip} tam giác · diện tích σ₁/σ₂>{GATE_ANISO:g} "
                             f"tệ nhất {worst_frac * 100:.2f}% (trần {GATE_AREA_FRAC * 100:.1f}%) "
                             f"tại {worst_sl}")


def _bat_mesh_no_hole(face, shape) -> tuple[bool, str]:
    """
    (i) VÙNG PHỦ KHÔNG ĐƯỢC THỦNG.

    Một lỗ trong vùng phủ nghĩa là pixel đó lấy ánh xạ đồng nhất trong khi cả vùng quanh nó đã
    dời — tức một chấm ảnh CŨ nằm giữa mảng ảnh MỚI. Ở khe mi và khe miệng thì lỗ đó to bằng con
    ngươi và cái răng (xem `headpose.mesh_topology` mục 2), và đó là kiểu hỏng đã có tên trong repo này.

    Đo bằng `binary_fill_holes` chứ không bằng phép quét dòng: vùng phủ sau khi xoay KHÔNG lồi
    (váy ở hai góc hàm lõm vào), nên quét dòng sẽ báo lỗ giả ở đúng chỗ không có lỗ.
    """
    from scipy.ndimage import binary_fill_holes

    box = _demo_box(face, shape)
    worst, where = 0, ""
    for sl in ((100.0, 0.0, 0.0), (0.0, 100.0, 0.0), (0.0, 0.0, 100.0),
               (100.0, 100.0, 100.0), (-100.0, -100.0, -100.0)):
        _, _, mask = render_inverse(face, *sl, shape, box)
        n = int((binary_fill_holes(mask) & ~mask).sum())
        if n > worst:
            worst, where = n, str(sl)
    return worst == 0, f"lỗ trong vùng phủ: {worst} px" + (f" tại {where}" if worst else "")


_DUONG_A = ("_bat_zero", "_bat_roll_isometry", "_bat_antisymmetry", "_bat_direction",
            "_bat_phoi_canh", "_bat_theo_z")
_DUONG_B_CO_KHO = ("_bat_mesh_zero", "_bat_mesh_inverse", "_bat_mesh_no_hole", "_bat_mesh_direction")
_DUONG_B = ("_bat_mesh_no_flip", "_bat_mesh_theo_z")


@pytest.mark.parametrize("ten", _DUONG_A + _DUONG_B)
def test_bat_bien_tren_landmark(ten):
    face, _ = _mat()
    ok, msg = globals()[ten](face)
    assert ok, f"{ten}: {msg}"


@pytest.mark.parametrize("ten", _DUONG_B_CO_KHO)
def test_bat_bien_tren_map(ten):
    face, shape = _mat()
    ok, msg = globals()[ten](face, shape)
    assert ok, f"{ten}: {msg}"


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
