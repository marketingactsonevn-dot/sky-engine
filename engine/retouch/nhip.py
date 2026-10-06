"""
DÒ NHỊP NHẠC — nền của «Highlight tự động» bên Fast Cut (mũi C, phiên 3, 23/08/2026).

VÌ SAO VIỆC NÀY NẰM Ở ENGINE CHỨ KHÔNG Ở WEBVIEW: phép dò nhịp là STFT + tự tương quan trên
20 000 khung — numpy/scipy làm trong 0,2 s, còn viết tay bằng JS trong webview thì vừa chậm vừa
là bản chép tay thứ hai của một thuật toán đã có thư viện. Engine đã có numpy 2.0.2 / scipy
1.13.1 (đo trên venv 3.12 của repo), nên KHÔNG kéo thêm một thư viện nào — luật «không thêm thư
viện nặng mới» của phiên này.

VÌ SAO GIẢI MÃ LẠI KHÔNG NẰM Ở ĐÂY: file nhạc do người dựng chọn nằm trên đĩa máy họ, và app đã
có đường đọc nó (`asset://` + `OfflineAudioContext` trong webview) mà không cần một lệnh Rust
mới, không cần đụng `ffmpegArgs.ts` (mọi thay đổi ở đó làm lệch fixture argv byte-một). Nên
route `POST /nhip` nhận PCM MONO f32le THÔ — cùng khuôn body-thô của `POST /design/layer` và
`POST /import`, không base64 (base64 phình 4/3 và bắt cả hai đầu giữ nguyên chuỗi trong RAM).

BA ĐIỀU PHẢI NHỚ VỀ ĐẦU RA (ghi ở đây vì chúng là hợp đồng, không phải chi tiết):

  1. `tinCay` PHẢI HIỆN RA MẶT NGƯỜI DÙNG. Nhạc cưới có rubato, intro không trống, tempo đổi
     giữa bài — con số 120,19 BPM đo được trên click track dựng bằng máy KHÔNG nói gì về một bản
     acoustic. Giấu độ tin cậy vào log là hứa một thứ máy không bảo đảm được.
  2. `nhipManh` (downbeat) là ĐOÁN, không phải đo. Nó chỉ là pha 4-nhịp có tổng năng lượng onset
     lớn nhất. Người dựng sửa được là hợp đồng của tính năng.
  3. Không có nhạc thì không có nhịp: đầu vào toàn số 0 (hoặc quá ngắn) trả `bpm = 0`,
     `tinCay = 0`, `nhip = []` — KHÔNG bịa ra một lưới 120 BPM. Một lưới bịa trông y hệt một
     lưới đo được, và đó là loại nói dối tệ nhất ở đây.

BASELINE MEASUREMENT — 2026-08-23 on this machine (Darwin arm64), venv 3.12, numpy 2.0.2 /
scipy 1.13.1. A constant derived from a measurement carries its date and conditions (§B-5 of
`docs/BAY-RETOUCH.md`); changing sr / n_fft / hop changes the conditions ⇒ measure again.

Click track dựng bằng numpy (sine 110 Hz + xung nhiễu tắt dần 30 ms), PCM mono 22050 Hz, 240 s:

    n_fft/hop   thời gian `phan_tich`   BPM đo (thật 120)   lệch pha còn lại (3 BPM × 2 pha)
    1024/256          237 ms                119,984              −38…−46 ms
    512/128           448 ms                119,977              −24…−6 ms   (trước hiệu chỉnh)

CHỌN 512/128 và trả thêm nửa cửa sổ (`N_FFT/2`) vào mốc thời gian. Vì sao đắt gấp đôi mà vẫn
chọn: nửa giây cho một bài 4 phút không ai thấy, còn 40 ms lệch pha thì TAI NGHE THẤY — nhạc
vào sau hình đều đặn trên cả 20 cú cắt của một bản highlight.

NGHIỆM THU ĐẦU-CUỐI TRÊN FILE THẬT (23/08, cùng máy) — mp3 192 kbps 240 s dựng bằng chính
ffmpeg sidecar của app (`sine=110` làm nền + xung 1400 Hz mỗi 0,5 s = 120 BPM), giải mã bằng
ffmpeg về PCM mono 22050:

    BPM đo được   120,000   (thật 120)
    tinCay        0,976
    mốc nhịp      479 · lệch so với mốc THẬT: trung bình 8,1 ms, TỐI ĐA 8,1 ms
    thời gian     436 ms (tốt nhất trong 3 lượt: 467 / 438 / 436)

Trên click track dựng bằng numpy, 5 tempo × 2 pha (76 · 90 · 120 · 128 · 140 BPM): BPM lệch
≤ 0,06 và lệch pha ≤ 18 ms — cả hai dưới xa trần 50 ms của phép nghiệm thu mũi C.

MỘT HÀNH VI ĐÃ BIẾT, KHÔNG PHẢI LỖI SÓT — NHỊP ĐÔI Ở NHẠC NHANH. Đo được: click track 168 BPM
trả về 84,02 BPM. Tự tương quan cho đỉnh gần bằng nhau ở T và 2T, và tiên nghiệm log-chuẩn
quanh 120 chấm 84 với 168 gần như bằng điểm. Hệ quả CÓ THỂ SỐNG CHUNG: mọi mốc trả về vẫn là
mốc nhịp THẬT, chỉ thưa gấp đôi — cú cắt không bao giờ rơi vào giữa nhịp. Chiều NGUY HIỂM là
chiều ngược lại (120 → 240, cắt vào phách lẻ) và tiên nghiệm chặn đúng chiều đó: 240 BPM bị
nhân 0,54 còn 120 BPM nhân 1,00. Đường sửa cho người dùng là ô GÕ TAY BPM trên panel, không
phải một ngưỡng dò tay thêm vào đây mà chưa ai đo trên nhạc thật.
"""
from __future__ import annotations

import numpy as np

# ─────────────────────────────────────────────────────────────────────────────────────────────
# HẰNG SỐ — mỗi con số kèm lý do; đổi thì phải đo lại (§B-5 of `docs/BAY-RETOUCH.md`)
# ─────────────────────────────────────────────────────────────────────────────────────────────

#: Tần số lấy mẫu chuẩn của đường này. 22050 Hz giữ trọn dải tới 11 kHz — thừa cho onset của
#: trống/bass, mà nhẹ bằng nửa 44,1 kHz. Người gọi được phép gửi sr khác; mọi số dưới đây tính
#: theo sr thật nhận được, không đóng cứng.
SR_CHUAN = 22050

#: Cửa sổ STFT. 512 mẫu @22050 = 23,2 ms; hop 128 = 5,8 ms ⇒ 172,27 khung/giây, sai số lượng tử
#: hoá của một mốc nhịp ≤ 2,9 ms. Bảng đo ở đầu file nói vì sao KHÔNG lấy 1024/256 (rẻ gấp đôi
#: nhưng lệch pha −40 ms): cửa sổ càng dài, năng lượng cú gõ càng «vào khung» sớm, và flux vì
#: thế bắn trước mốc thật đúng một phần cửa sổ.
N_FFT = 512
HOP = 128

#: Dải BPM xét. Dưới 60 là nhạc lễ chậm mà đếm nhịp đôi vẫn đúng; trên 200 thì cắt clip theo
#: nhịp đơn ngắn hơn 0,3 s — không còn là một cảnh, là một cú nháy.
BPM_MIN = 60.0
BPM_MAX = 200.0

#: Tâm của tiên nghiệm log-chuẩn chống LỖI QUÃNG TÁM. Tự tương quan cho đỉnh gần bằng nhau ở
#: T, 2T, T/2 — không có tiên nghiệm thì một bài 120 BPM có lúc trả 60, có lúc 240, và bản
#: nháp dựng ra dài gấp đôi hoặc nhanh gấp đôi mà không có lỗi nào bật lên. 120 BPM là tâm quen
#: thuộc của nhạc cưới/reel; `BPM_PRIOR_SIGMA` rộng (0,9 quãng tám) nên nó chỉ phá thế hoà chứ
#: không kéo một bài 76 BPM thật về 120.
BPM_PRIOR_TAM = 120.0
BPM_PRIOR_SIGMA = 0.9

#: Cửa sổ trung bình trượt để trừ nền của onset envelope, tính bằng GIÂY (đổi ra khung theo sr).
#: 0,4 s dài hơn một nhịp ở 200 BPM (0,3 s) một chút — đủ để không tự trừ mất chính cú gõ đang
#: cần, đủ ngắn để bám theo đoạn to nhỏ của bài.
NEN_GIAY = 0.4

#: Tinh chỉnh chu kỳ quanh đỉnh tự tương quan: ±2 % với 41 nấc (bước 0,1 %). Ở 120 BPM, ±2 %
#: là ±2,4 BPM — rộng hơn khoảng cách giữa hai lag nguyên (43 → 120,19 · 44 → 117,46) nên phép
#: tinh chỉnh chắc chắn phủ được đáp án thật, và bước 0,1 % cho sai số ≤ 0,12 BPM.
TINH_CHINH_BIEN = 0.02
TINH_CHINH_NAC = 41

#: Bước quét pha, tính bằng KHUNG. 0,5 khung = 5,8 ms — cùng bậc với sai số lượng tử hoá, quét
#: mịn hơn là mua độ chính xác không tồn tại.
PHA_BUOC = 0.5

#: Dưới ngần này mẫu thì không đủ một cửa sổ STFT nào để mà nói chuyện nhịp.
MAU_TOI_THIEU = N_FFT * 4


def _khung_hoa(x: np.ndarray, n_fft: int, hop: int) -> np.ndarray:
    """Cắt tín hiệu thành ma trận khung (n_khung, n_fft) bằng stride — KHÔNG chép dữ liệu."""
    n_khung = 1 + (len(x) - n_fft) // hop
    if n_khung <= 0:
        return np.zeros((0, n_fft), dtype=np.float32)
    buoc = x.strides[0]
    return np.lib.stride_tricks.as_strided(
        x, shape=(n_khung, n_fft), strides=(buoc * hop, buoc), writeable=False
    )


def onset_envelope(pcm: np.ndarray, sr: int) -> tuple[np.ndarray, float]:
    """
    Đường bao khởi âm (spectral flux) + số khung/giây.

    Nén log TRƯỚC khi lấy hiệu là chỗ dễ bỏ qua nhất và nó quyết định kết quả: trên biên độ
    tuyến tính, một đoạn refrain to át hết mọi cú gõ của đoạn verse, nên tự tương quan chỉ còn
    "nghe" thấy nửa bài. `log1p` đưa mọi đoạn về cùng một thang động, đúng lý do librosa cũng
    làm thế.
    """
    x = np.ascontiguousarray(pcm, dtype=np.float32)
    khung = _khung_hoa(x, N_FFT, HOP)
    if khung.shape[0] < 4:
        return np.zeros(0, dtype=np.float32), sr / HOP

    cua_so = np.hanning(N_FFT).astype(np.float32)
    pho = np.abs(np.fft.rfft(khung * cua_so, axis=1)).astype(np.float32)
    pho = np.log1p(1000.0 * pho)

    # Hiệu DƯƠNG giữa hai khung liền nhau, cộng trên mọi bin: năng lượng MỚI xuất hiện.
    flux = np.maximum(0.0, pho[1:] - pho[:-1]).sum(axis=1)
    # Khung đầu không có hiệu — chèn 0 để chỉ số khung của envelope trùng chỉ số khung của STFT.
    env = np.concatenate([[0.0], flux]).astype(np.float32)

    fr = sr / HOP
    # Trừ nền: trung bình trượt rồi chỉnh lưu nửa sóng. Không có bước này thì một đoạn dày âm
    # (dây đàn, pad) cho flux nền cao đều và tự tương quan bám vào cái nền đó, không bám nhịp.
    w = max(3, int(round(NEN_GIAY * fr)) | 1)          # lẻ, để cửa sổ cân hai bên
    nhan = np.ones(w, dtype=np.float32) / w
    nen = np.convolve(env, nhan, mode="same")
    env = np.maximum(0.0, env - nen)

    dinh = float(env.max()) if env.size else 0.0
    if dinh > 0:
        env = env / dinh
    return env.astype(np.float32), fr


def _lay_mau_tuyen_tinh(env: np.ndarray, viTri: np.ndarray) -> np.ndarray:
    """Nội suy tuyến tính envelope tại các vị trí khung THỰC (không nguyên)."""
    return np.interp(viTri, np.arange(env.size, dtype=np.float64), env, left=0.0, right=0.0)


def _chu_ky_tho(env: np.ndarray, fr: float) -> tuple[float, float]:
    """
    Chu kỳ thô (khung) + độ tin cậy, bằng tự tương quan có tiên nghiệm log-chuẩn.

    Chuẩn hoá theo SỐ CẶP CHỒNG NHAU (`n - lag`), không chia hằng: không chuẩn hoá thì lag lớn
    luôn thua vì có ít cặp hơn, và mọi bài đều bị đọc thành nhanh gấp đôi.
    """
    n = env.size
    if n < 8:
        return 0.0, 0.0
    x = env - env.mean()
    ac = np.correlate(x, x, mode="full")[n - 1:]
    dem = np.arange(n, 0, -1, dtype=np.float64)
    ac = ac / np.maximum(dem, 1.0)
    goc = ac[0] if ac[0] > 0 else 1.0

    lag_min = max(2, int(np.floor(60.0 * fr / BPM_MAX)))
    lag_max = min(n - 2, int(np.ceil(60.0 * fr / BPM_MIN)))
    if lag_max <= lag_min:
        return 0.0, 0.0

    lags = np.arange(lag_min, lag_max + 1)
    bpm = 60.0 * fr / lags
    uu_tien = np.exp(-0.5 * (np.log2(bpm / BPM_PRIOR_TAM) / BPM_PRIOR_SIGMA) ** 2)
    diem = (ac[lags] / goc) * uu_tien

    k = int(np.argmax(diem))
    lag = float(lags[k])
    # Nội suy parabol trên ba điểm quanh đỉnh — một lag nguyên ở 120 BPM lệch tới 2,7 BPM.
    if 0 < k < len(lags) - 1:
        y0, y1, y2 = diem[k - 1], diem[k], diem[k + 1]
        mau = y0 - 2.0 * y1 + y2
        if mau != 0:
            lag += float(np.clip(0.5 * (y0 - y2) / mau, -0.5, 0.5))

    tin = float(np.clip(ac[lags[k]] / goc, 0.0, 1.0))
    return lag, tin


def _tinh_chinh(env: np.ndarray, chu_ky_tho: float) -> tuple[float, float, float]:
    """
    Chu kỳ + pha tinh, bằng bộ lược (comb) trên chính envelope.

    Tự tương quan cho chu kỳ TRUNG BÌNH tốt nhưng không cho pha, và sai số chu kỳ nhân với số
    nhịp: lệch 0,3 % trên bài 4 phút là mốc nhịp cuối trượt 0,7 s. Quét lại quanh đỉnh với chính
    phép đo mà mốc nhịp sẽ dùng (tổng envelope TẠI các mốc) là cách rẻ nhất để hai thứ không
    lệch nhau.

    Trả `(chu_ky, pha, diem)`; `diem` là envelope trung bình tại mốc nhịp — dùng để chấm downbeat.
    """
    n = env.size
    tot = (chu_ky_tho, 0.0, -1.0)
    for he_so in np.linspace(1.0 - TINH_CHINH_BIEN, 1.0 + TINH_CHINH_BIEN, TINH_CHINH_NAC):
        p = chu_ky_tho * float(he_so)
        if p < 2.0:
            continue
        so_moc = int((n - 1) / p)
        if so_moc < 2:
            continue
        k = np.arange(so_moc + 1, dtype=np.float64)
        for pha in np.arange(0.0, p, PHA_BUOC):
            diem = float(_lay_mau_tuyen_tinh(env, pha + p * k).mean())
            if diem > tot[2]:
                tot = (p, float(pha), diem)
    return tot


def _bam_dinh(env: np.ndarray, chu_ky: float, pha: float) -> tuple[float, float, int]:
    """
    Gióng lại chu kỳ + pha bằng HỒI QUY TUYẾN TÍNH trên chính các đỉnh envelope.

    VÌ SAO BƯỚC NÀY PHẢI CÓ — nó chữa một lỗi ĐÃ ĐO ĐƯỢC trong phiên này, và lỗi ấy im lặng
    hoàn toàn. Bộ lược ở `_tinh_chinh` quét chu kỳ theo lưới tương đối (bước 0,1 %), tức sai số
    chu kỳ tồn dư tới 0,05 % — nghe thì nhỏ, nhưng SAI SỐ CHU KỲ NHÂN VỚI SỐ NHỊP. Trên bài
    240 s / 479 nhịp, 0,03 % là 0,077 s trôi từ đầu tới cuối, và bộ lược chia đôi khoản trôi ấy
    ra hai đầu: mốc nhịp đầu tiên lệch **−40 ms**, mốc cuối lệch **+37 ms**, trong khi ĐỈNH
    ENVELOPE của từng cú gõ chỉ lệch −8 ms. Tức phép dò onset đã đúng, chỉ có phép KHỚP LƯỚI là
    sai — và nhìn vào BPM (119,96 so với 120,00) thì không ai đoán ra điều đó.

    Cách chữa là đừng ép cả bài vào một chu kỳ lấy từ lưới quét: bám từng mốc vào đỉnh envelope
    gần nhất rồi khớp bình phương tối thiểu `t_k = pha + chu_ky·k` trên các mốc bám được. Nó
    cũng là lý do hàm này chịu được rubato nhẹ tốt hơn bộ lược thuần.

    Trả `(chu_ky, pha, số_mốc_bám_được)`; 0 mốc nghĩa là không đủ căn cứ, người gọi giữ nguyên
    kết quả bộ lược.
    """
    n = env.size
    if chu_ky <= 2.0 or n < 8:
        return chu_ky, pha, 0
    # Bán kính tìm đỉnh: 15 % chu kỳ. Rộng hơn thì hai mốc liền nhau tranh cùng một đỉnh; hẹp
    # hơn thì một cú gõ đến hơi trễ (rubato) rơi ra ngoài và bị bỏ, làm hồi quy thiên vị.
    ban_kinh = max(1, int(round(0.15 * chu_ky)))
    so_moc = int((n - 1 - pha) / chu_ky)
    if so_moc < 4:
        return chu_ky, pha, 0

    nguong = float(np.mean(env)) if env.size else 0.0
    ks: list[float] = []
    ts: list[float] = []
    for k in range(so_moc + 1):
        giua = int(round(pha + chu_ky * k))
        a = max(0, giua - ban_kinh)
        b = min(n, giua + ban_kinh + 1)
        if b - a < 3:
            continue
        cua = env[a:b]
        i = int(np.argmax(cua))
        # Bỏ mốc rơi vào chỗ KHÔNG có gì: một đoạn lặng giữa bài (intro, break) sẽ cho đỉnh là
        # nhiễu nền, và một điểm nhiễu trong hồi quy kéo cả lưới đi. Ngưỡng là trung bình
        # envelope — đo từ chính tín hiệu, không phải hằng số dò tay.
        if float(cua[i]) <= nguong:
            continue
        ks.append(float(k))
        ts.append(float(a + i))

    # Bốn mốc là tối thiểu để một đường thẳng có ý nghĩa hơn hai đầu mút; dưới 1/4 số mốc thì
    # bài quá thưa onset và bộ lược (dùng TOÀN BỘ envelope) là câu trả lời chắc tay hơn.
    if len(ks) < max(4, so_moc // 4):
        return chu_ky, pha, 0

    kk = np.asarray(ks, dtype=np.float64)
    tt = np.asarray(ts, dtype=np.float64)
    b, a = np.polyfit(kk, tt, 1)
    if not (np.isfinite(a) and np.isfinite(b)) or b <= 2.0:
        return chu_ky, pha, 0
    # Chỉ nhận khi chu kỳ mới còn nằm trong ±5 % chu kỳ cũ. Vượt ngần ấy nghĩa là phép bám đỉnh
    # đã bám nhầm sang một lưới khác (thường là nhịp đôi), và lúc đó bộ lược đáng tin hơn.
    if abs(b - chu_ky) / chu_ky > 0.05:
        return chu_ky, pha, 0
    return float(b), float(a), len(ks)


def phan_tich(pcm: np.ndarray, sr: int = SR_CHUAN) -> dict:
    """
    PCM mono float32 → `PhanTichNhac` (đúng hình dạng `app/src/cut/core/nhip.ts`).

    Đầu vào quá ngắn / im lặng ⇒ trả bpm 0, tinCay 0, nhip rỗng. Xem điều 3 ở đầu file: thà
    nói «không đo được» còn hơn trả một lưới bịa trông y hệt một lưới đo được.
    """
    x = np.ascontiguousarray(pcm, dtype=np.float32).ravel()
    thoi_luong = float(x.size) / float(sr) if sr > 0 else 0.0
    trong = {"bpm": 0.0, "tinCay": 0.0, "nhip": [], "nhipManh": [], "thoiLuong": thoi_luong}
    if sr <= 0 or x.size < MAU_TOI_THIEU or not np.any(np.isfinite(x)):
        return trong
    # NaN/Inf từ một bộ giải mã hỏng sẽ lan khắp FFT và ra một BPM trông hợp lệ — chặn ở cửa.
    x = np.nan_to_num(x, nan=0.0, posinf=0.0, neginf=0.0)
    if float(np.max(np.abs(x))) <= 0.0:
        return trong

    env, fr = onset_envelope(x, sr)
    if env.size < 8 or float(env.max()) <= 0.0:
        return trong

    chu_ky_tho, tin = _chu_ky_tho(env, fr)
    if chu_ky_tho <= 0.0:
        return trong

    chu_ky, pha, _ = _tinh_chinh(env, chu_ky_tho)
    chu_ky, pha, _ = _bam_dinh(env, chu_ky, pha)
    bpm = 60.0 * fr / chu_ky

    # KÉO LƯỚI NGƯỢC VỀ ĐẦU FILE. Cú gõ đầu tiên của một bài thường KHÔNG dò được (khung STFT
    # đầu không có khung trước để lấy hiệu, nên flux ở đó bằng 0 theo định nghĩa) — đo được
    # trên chính mp3 thử: click ở 0,0017 s bị bỏ và lưới bắt đầu từ 0,4936 s. Bỏ nguyên như thế
    # thì bản highlight không bao giờ bắt đầu được ở đầu bài, mà đầu bài là chỗ người dựng hay
    # muốn vào nhất. Lưới là một cấp số cộng nên kéo ngược là phép cộng, không phải phép đoán.
    # Điều kiện dừng đo trên TRỤC THỜI GIAN (khung f ứng với `(f·HOP + N_FFT/2)/sr`), không
    # trên chỉ số khung: mốc ở khung −2 vẫn là một mốc ở thời điểm 0 s, hợp lệ và có ích.
    khung_am_toi_da = -(N_FFT / 2.0) / HOP
    while pha - chu_ky >= khung_am_toi_da:
        pha -= chu_ky
    so_moc = int((env.size - 1 - pha) / chu_ky)
    k = np.arange(so_moc + 1, dtype=np.float64)
    moc_khung = pha + chu_ky * k
    # MỐC THỜI GIAN CỦA MỘT KHUNG LÀ TÂM CỬA SỔ CỦA NÓ, không phải mép trái. Khung i phủ mẫu
    # [i·HOP, i·HOP + N_FFT); lấy mép trái là báo mọi mốc nhịp SỚM nửa cửa sổ, đều đặn và im
    # lặng — đúng loại lệch mà bảng đo ở đầu file bắt được (−40 ms ở 1024/256).
    nhip = ((moc_khung * HOP + N_FFT / 2.0) / sr)
    nhip = nhip[nhip <= thoi_luong]

    # DOWNBEAT LÀ ĐOÁN: pha 4-nhịp nào có tổng envelope lớn nhất. Ghi rõ ở docstring đầu file.
    manh: list[float] = []
    if nhip.size >= 4:
        gia_tri = _lay_mau_tuyen_tinh(env, moc_khung[: nhip.size])
        diem_pha = [float(gia_tri[m::4].mean()) if gia_tri[m::4].size else -1.0 for m in range(4)]
        m0 = int(np.argmax(diem_pha))
        manh = [float(t) for t in nhip[m0::4]]

    return {
        "bpm": float(round(bpm, 3)),
        "tinCay": float(round(tin, 4)),
        "nhip": [float(round(t, 4)) for t in nhip],
        "nhipManh": [float(round(t, 4)) for t in manh],
        "thoiLuong": float(round(thoi_luong, 4)),
    }
