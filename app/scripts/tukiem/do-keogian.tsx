/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * MŨI DO-5 · «KÉO GIÃN MẠNH» — CẢNH BOSS TẢ, MÀ BA BÀN ĐO CŨ KHÔNG PHỦ (09/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Boss: «vẫn giật lag rất nhiều khi nó phải render từng cái mini thumbnail trên filmstrip khi tôi
 * kéo giãn ra mạnh».
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * VÌ SAO PHẢI CÓ BÀN NÀY KHI ĐÃ CÓ `do-nut` VÀ `do-mat`
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * Cả hai bàn cũ đều XANH, và cả hai đều đo một cú kéo KHÔNG PHẢI cú Boss tả:
 *   · `do-nut` kéo thanh trượt zoom **100 → 140** trong 1,5 s. Đó là 1,4 lần — **nửa bát độ**.
 *     Thang lấy mẫu của `tinhDaiAnh` làm tròn về bậc nhị phân gần nhất, nên gần như cả cú kéo ấy
 *     nằm TRONG MỘT BẬC: không một khoá ô nào đổi. Bàn ấy đo cái nút, không đo cái dải.
 *     (Từ 25/09 ô theo tỉ lệ nguồn, khoá đổi DẦN cả trong một bát độ — xem `tinhDaiAnh`. Câu trên là
 *     lịch sử của bàn; cú kéo 4 bát độ vẫn là cảnh cần đo, nay với giá giải mã của luật mới.)
 *   · `do-mat` lô ⑤ zoom **60 → 120**, đúng MỘT bát độ, một lần, rồi thôi.
 * Cái chưa ai đo: **nhiều bát độ, liên tục, không nghỉ** — tức mỗi ~0,3 s lại vượt một ranh giới
 * bậc, và mỗi lần vượt là MỘT BỘ Ô KHÁC hoàn toàn cho cả mười thẻ cùng lúc.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * BỐN CON SỐ, ĐÚNG BỐN CÂU HỎI
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 *   ① KHE rAF DÀI NHẤT trong lúc kéo — «tay có thấy khựng không». Đây là số DUY NHẤT bị phán.
 *   ② SỐ NODE Ô DỰNG/HUỶ mỗi giây — giả thuyết của Boss («N phần tử img») thành một con số.
 *   ③ SỐ LƯỢT MÃ HOÁ JPEG (đếm `URL.createObjectURL`) và SỐ LƯỢT ĐỔI NGUỒN (đếm `<video>` mới
 *      cắm vào `body`) trong lúc kéo — hai cái giá thật của một ô, tách rời nhau.
 *   ④ MẮT THẤY BAO NHIÊU PHẦN DẢI TRỐNG trong lúc kéo, và bao lâu sau khi thả tay thì dải đầy.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * THREE POSITIVE CONTROLS — A ZERO IN ANY OF THEM DISCARDS THE RUN (§C-39 of `docs/BAY-NATIVE.md`)
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 *   PC-1 rAF và `setTimeout` cùng chạy và khớp nhau lúc đứng yên.
 *   PC-2 chèn một vòng bận 300 ms — khe rAF PHẢI bắt được nó. Thước mù thì mọi số ① vô nghĩa.
 *   PC-3 cú kéo CÓ THẬT: pps đi hết quãng, số ô trên dải đổi, và bộ đếm node churn ≠ 0.
 * Và một cánh tay phá hoại (`SKY_KEOGIAN_PHAHOAI=1`) cắm 120 ms vòng bận vào mỗi nấc zoom: cổng
 * PHẢI đỏ ở đó. Một cổng chưa từng đỏ thì chưa phải cổng.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * MEASURED WITH THE DOM AND WEB APIS, NOT WITH THE OBJECT'S OWN FORMULA (§C-47 of `docs/BAY-FAST-CUT.md`)
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * `tinhDaiAnh` không được hỏi một câu nào. Số ô đọc từ `[data-filmstrip-o]` / `[data-filmstrip-cho]`;
 * node churn đọc từ `MutationObserver`; số lượt mã hoá đọc từ một lớp bọc quanh
 * `URL.createObjectURL`; số lượt đổi nguồn đọc từ `MutationObserver` trên `document.body` đếm thẻ
 * `<video>` mới. Nếu ngày mai công thức lấy mẫu sai, bốn con số này vẫn đúng.
 */
import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { Filmstrip } from '../../src/cut/components/Timeline/Filmstrip';
import { clearThumbs } from '../../src/cut/services/thumbnailService';

/* ══ HẰNG DÀN CẢNH — NGUYÊN VĂN `do-mat`, để hai bàn nói về cùng một cảnh ════════════════════ */

const CUA_SO_PX = 1200;
const CAO_DAI_PX = 62;
const CAO_NHAN_PX = 24;

/**
 * HAI DÀN CẢNH, KHÔNG MỘT — và cái thứ hai mới là cút-list của Boss.
 *
 * `THUA` (10 clip × 12 s) là dàn của `do-mat`, giữ nguyên để hai bàn so được với nhau.
 * `DAY` (40 clip × 3 s) là hình dạng thật của một cút-list: cùng chừng ấy giây phim, nhưng BỐN
 * LẦN số thẻ, và ở mức zoom xa thì cả bốn chục thẻ CÙNG nằm trong cửa sổ. Đây là chỗ luật đo 3
 * («chi phí không đổi theo khối lượng = đồng hồ chờ») có việc để làm: nếu hai dàn cho cùng một
 * con số thì cái đắt không phải số thẻ.
 */
const DAN = [
  { ten: 'thưa', soClip: 10, daiS: 12 },
  { ten: 'dày', soClip: 40, daiS: 3 },
] as const;

/**
 * QUÃNG KÉO — 30 → 480 px/giây, tức **BỐN BÁT ĐỘ** (16 lần).
 *
 * Vì sao bốn: thang lấy mẫu nhị phân đổi bậc mỗi lần pps nhân đôi, nên bốn bát độ là bốn lần cả
 * mười thẻ phải đổi bộ ô. Ít hơn thì lại rơi vào đúng chỗ mù của `do-nut` (nửa bát độ, không đổi
 * bậc nào). Nhiều hơn thì clip 12 s rộng quá cửa sổ tới mức trần `TRAN_O_DAI` bắt đầu chen vào và
 * ta không còn đo cái mình định đo nữa.
 *
 * 3.000 ms: một cú kéo tay thật của người dùng dài cỡ ấy. Ngắn hơn thì cú kéo chưa kịp chồng lấn
 * với hàng chờ; dài hơn thì hàng chờ kịp rỗng giữa chừng và ta đo mất chính cảnh đang tìm.
 */
const PPS_TU = 30;
const PPS_DEN = 480;
const MS_KEO = 3000;

/** Hạn chờ dải đầy sau khi thả tay. Dài rộng rãi — mục đích là ĐO nó, không phải chặn nó. */
const HAN_DAY_MS = 12_000;

const PHA_HOAI = new URLSearchParams(window.location.search).get('phahoai') === '1';

const ngu = (ms: number): Promise<void> => new Promise((r) => { window.setTimeout(r, ms); });

/* ══ ĐỒ NGHỀ ĐO ═══════════════════════════════════════════════════════════════════════════════ */

interface Nhip {
  giay: number;
  raf: number;
  timer: number;
  kheRafMax: number;
  fpsRaf: number;
  fpsTimer: number;
}

/** Đếm song song rAF và `setTimeout(16)` — xem khối chú thích cùng tên ở `do-mat.tsx`. */
function demNhip(ms: number, viecXen?: () => void): Promise<Nhip> {
  return new Promise((res) => {
    const t0 = performance.now();
    let raf = 0;
    let timer = 0;
    let truocRaf = t0;
    let kheRafMax = 0;
    let xong = false;

    const vongRaf = () => {
      const t = performance.now();
      if (t - truocRaf > kheRafMax) kheRafMax = t - truocRaf;
      truocRaf = t;
      raf += 1;
      if (!xong) requestAnimationFrame(vongRaf);
    };
    const vongTimer = () => {
      timer += 1;
      if (!xong) window.setTimeout(vongTimer, 16);
    };
    requestAnimationFrame(vongRaf);
    window.setTimeout(vongTimer, 16);
    if (viecXen) window.setTimeout(viecXen, Math.round(ms / 3));
    window.setTimeout(() => {
      xong = true;
      const giay = (performance.now() - t0) / 1000;
      res({
        giay: Number(giay.toFixed(3)),
        raf,
        timer,
        kheRafMax: Number(kheRafMax.toFixed(1)),
        fpsRaf: Number((raf / giay).toFixed(1)),
        fpsTimer: Number((timer / giay).toFixed(1)),
      });
    }, ms);
  });
}

/**
 * Ảnh chụp DOM của dải — `do-mat` chỉ có hai ngăn, bàn này có BA, và ngăn thứ ba là chỗ bản vá
 * ảnh tạm không được phép tự khen mình:
 *   · `day`   — ô đang bày ảnh THẬT của chính nó (`[data-filmstrip-o]` không có dấu tạm);
 *   · `tam`   — ô đang bày ảnh MƯỢN của hàng xóm (`[data-filmstrip-tam]`). Mắt thấy có hình, nên
 *               nó KHÔNG phải ô trống; nhưng nó cũng chưa phải khung của chính ô, nên gộp nó vào
 *               `day` là tự bịt mắt.
 *   · `trong` — ô còn là một lỗ (`[data-filmstrip-cho]`).
 */
function nhinDai(): { day: number; tam: number; trong: number } {
  const tam = document.querySelectorAll('[data-filmstrip-tam]').length;
  return {
    day: document.querySelectorAll('[data-filmstrip-o]').length - tam,
    tam,
    // Ô mượn ảnh mang CẢ `-cho` (chưa có khung của chính nó) lẫn `-tam`; trừ nó ra ở đây để
    // `trong` giữ đúng nghĩa «cái LỖ mắt nhìn thấy». Hai câu hỏi khác nhau, hai con số khác nhau.
    trong: document.querySelectorAll('[data-filmstrip-cho]:not([data-filmstrip-tam])').length,
  };
}

/**
 * SỔ ĐẾM NODE Ô — dựng và huỷ, đếm rời.
 *
 * Đếm bằng `MutationObserver` chứ không bằng hiệu số `querySelectorAll` giữa hai lần nhìn: một ô
 * bị huỷ rồi một ô khác được dựng trong cùng một nhịp thì hiệu số ra 0 mà việc thì có hai. Đúng
 * cái mà câu hỏi của Boss («render từng cái mini thumbnail») đang hỏi.
 */
function moSoNode(): { dung: () => { them: number; bo: number } } {
  let them = 0;
  let bo = 0;
  const laO = (n: Node): boolean =>
    n instanceof HTMLElement
    && (n.hasAttribute('data-filmstrip-o') || n.hasAttribute('data-filmstrip-cho'));
  const mo = new MutationObserver((ds) => {
    for (const d of ds) {
      for (const n of d.addedNodes) if (laO(n)) them += 1;
      for (const n of d.removedNodes) if (laO(n)) bo += 1;
    }
  });
  mo.observe(document.getElementById('goc')!, { childList: true, subtree: true });
  return {
    dung: () => {
      mo.takeRecords().forEach((d) => {
        for (const n of d.addedNodes) if (laO(n)) them += 1;
        for (const n of d.removedNodes) if (laO(n)) bo += 1;
      });
      mo.disconnect();
      return { them, bo };
    },
  };
}

/**
 * SỔ ĐẾM ĐỔI NGUỒN — mỗi lượt `layWorker` gặp URL mới thì `taoWorker` cắm MỘT `<video>` vào
 * `document.body`. Đếm thẻ ấy là đếm số cú đổi nguồn, mà không phải hỏi service một câu nào.
 */
function moSoWorker(): { dung: () => number } {
  let so = 0;
  const mo = new MutationObserver((ds) => {
    for (const d of ds) {
      for (const n of d.addedNodes) if (n instanceof HTMLVideoElement) so += 1;
    }
  });
  mo.observe(document.body, { childList: true });
  return {
    dung: () => {
      mo.takeRecords().forEach((d) => {
        for (const n of d.addedNodes) if (n instanceof HTMLVideoElement) so += 1;
      });
      mo.disconnect();
      return so;
    },
  };
}

/**
 * SỔ ĐẾM MÃ HOÁ JPEG — bọc `URL.createObjectURL`.
 *
 * Trong cả trang này chỉ `maHoaKhung` của service gọi nó, và nó gọi ĐÚNG MỘT LẦN cho mỗi khung
 * ĐƯỢC NHẬN (bản 08/09 đã tách vẽ khỏi mã hoá chính vì thế). Nên con số này là «bao nhiêu ô thật
 * sự phải giải mã + mã hoá lại», không phải «bao nhiêu ô được xin».
 */
function moSoAnh(): { dung: () => number } {
  let so = 0;
  const goc = URL.createObjectURL.bind(URL);
  (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b: Blob) => {
    so += 1;
    return goc(b);
  };
  return {
    dung: () => {
      (URL as unknown as { createObjectURL: unknown }).createObjectURL = goc;
      return so;
    },
  };
}

/* ══ SÂN DIỄN — nguyên văn hợp đồng prop của `SegmentCard`, y như `do-mat` ════════════════════ */

interface Nguon { nhanh: string; path: string; url: string; tiLe: number }

interface San {
  nguon: Nguon[];
  soNguonDung: number;
  pps: number;
  bat: boolean;
  soClip: number;
  daiS: number;
}

let datSan: ((s: San) => void) | null = null;

function Lane({ nguon, soNguonDung, pps, bat, soClip, daiS }: San) {
  const clips = useMemo(() => {
    const ra: { i: number; nguon: Nguon; leftPx: number; rongPx: number }[] = [];
    for (let i = 0; i < soClip; i += 1) {
      ra.push({
        i,
        nguon: nguon[i % Math.max(1, soNguonDung)],
        leftPx: i * daiS * pps,
        rongPx: daiS * pps,
      });
    }
    return ra;
  }, [nguon, soNguonDung, pps, soClip, daiS]);

  /*
   * CUỘN THEO ZOOM, KHÔNG ĐỨNG YÊN — và đây là chỗ dễ dựng sai cả bàn đo.
   *
   * Nếu giữ `cuon = 0` thì kéo zoom vào chỉ làm THẺ ĐẦU phình ra chiếm hết cửa sổ, chín thẻ kia
   * trôi ra ngoài và thôi không xin ô nào. Đo như thế là đo một thẻ, không phải đo timeline của
   * Boss. Nên cửa sổ neo vào GIỮA dải (như `<Timeline>` neo vào playhead): mọi thẻ đều lần lượt
   * đi qua tầm nhìn trong lúc kéo, đúng cảnh thật.
   */
  const tongPx = soClip * daiS * pps;
  const cuon = Math.max(0, tongPx / 2 - CUA_SO_PX / 2);

  return (
    <div>
      <div style={{ position: 'relative', width: CUA_SO_PX, height: CAO_NHAN_PX + CAO_DAI_PX, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: -cuon, top: 0, height: CAO_NHAN_PX + CAO_DAI_PX }}>
          {clips.map((c) => (
            <div
              key={c.i}
              data-the={c.i}
              style={{
                position: 'absolute', left: c.leftPx, top: 0,
                width: c.rongPx, height: CAO_NHAN_PX + CAO_DAI_PX,
                background: '#232830', border: '1px solid #333a44', boxSizing: 'border-box',
              }}
            >
              <div style={{ height: CAO_NHAN_PX, padding: '4px 6px', overflow: 'hidden' }}>
                {c.nguon.nhanh} · {c.i}
              </div>
              <div style={{ position: 'relative', height: CAO_DAI_PX, overflow: 'hidden' }}>
                <Filmstrip
                  sourceUrl={c.nguon.url}
                  sourcePath={c.nguon.path}
                  startTime={0}
                  endTime={daiS}
                  pixelsPerSecond={pps}
                  heightPx={CAO_DAI_PX}
                  aspectRatio={c.nguon.tiLe}
                  floorSec={0}
                  enabled={bat}
                  cuaSoTraiPx={cuon - c.leftPx}
                  cuaSoRongPx={CUA_SO_PX}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Goc() {
  const [san, setSan] = useState<San>({
    nguon: [], soNguonDung: 1, pps: PPS_TU, bat: false,
    soClip: DAN[0].soClip, daiS: DAN[0].daiS,
  });
  useEffect(() => { datSan = setSan; }, []);
  if (!san.nguon.length) return <div>đang chờ fixture…</div>;
  return <Lane {...san} />;
}

async function dat(s: Partial<San>, hienTai: San): Promise<San> {
  const moi = { ...hienTai, ...s };
  datSan?.(moi);
  await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  return moi;
}

/** Dọn cache rồi dựng lại dải — phải THÁO `bat` trước, xem khối cùng tên ở `do-mat.tsx`. */
async function lamMoi(s: Partial<San>, hienTai: San): Promise<San> {
  let x = await dat({ bat: false }, hienTai);
  clearThumbs();
  await ngu(150);
  x = await dat({ ...s, bat: false }, x);
  await ngu(80);
  return dat({ bat: true }, x);
}

/** Chờ dải hết ô trống, hoặc hết hạn. Trả ms; null = còn trống lúc hết hạn. */
async function choDay(hanMs: number): Promise<{ ms: number | null; conTrong: number }> {
  const t0 = performance.now();
  for (;;) {
    const { day, tam, trong } = nhinDai();
    // «ĐẦY» Ở ĐÂY LÀ ĐẦY ẢNH THẬT, KHÔNG TÍNH ẢNH TẠM — nếu không thì bản vá ảnh tạm sẽ làm mọi
    // con số «lấp đầy sau bao lâu» tụt về 0 mà chẳng giải mã thêm ô nào, và ta mất đúng cái thước
    // đang dùng để nghiệm thu nó.
    if (trong === 0 && tam === 0 && day > 0) {
      return { ms: Number((performance.now() - t0).toFixed(0)), conTrong: 0 };
    }
    if (performance.now() - t0 > hanMs) return { ms: null, conTrong: trong + tam };
    await ngu(25);
  }
}

/* ══ CÚ KÉO ═══════════════════════════════════════════════════════════════════════════════════ */

interface KetKeo {
  dan: string;
  soClip: number;
  daiS: number;
  ms: number;
  soNac: number;
  ppsTu: number;
  ppsDen: number;
  ppsMin: number;
  ppsMax: number;
  kheRafMax: number;
  fpsRaf: number;
  nodeThem: number;
  nodeBo: number;
  nodeThemMoiGiay: number;
  soAnh: number;
  soDoiNguon: number;
  soOTruoc: number;
  soOSau: number;
  soOMin: number;
  soOMax: number;
  /** Trung bình phần trăm ô CÒN TRỐNG trên dải, lấy mẫu mỗi 25 ms trong suốt cú kéo. */
  trongTb: number;
  trongMax: number;
  /** Trung bình phần trăm ô đang bày ảnh MƯỢN của hàng xóm. */
  tamTb: number;
  tamMax: number;
  /** Sau khi thả tay: ms tới lúc dải hết ô trống. */
  tDaySauKhiTha: number | null;
  conTrongSauHan: number;
}

/**
 * MỘT CÚ KÉO GIÃN, ĐI THEO BÁT ĐỘ CHỨ KHÔNG THEO PIXEL.
 *
 * `pps = tu · (den/tu)^(t/ms)` — hàm mũ, nên mỗi khoảng thời gian bằng nhau là một khoảng BÁT ĐỘ
 * bằng nhau. Kéo tuyến tính theo pps sẽ dồn hết ba bát độ đầu vào 200 ms đầu rồi bò suốt phần
 * còn lại: đó là một cú kéo không ai làm, và nó giấu mất chính chỗ đắt.
 *
 * Đồng hồ đọc theo `performance.now()` THẬT chứ không theo số nấc: luồng chính bị chặn thì nấc
 * sau nhảy xa hơn, đúng như ngón tay thật đi tiếp trong lúc màn hình đứng.
 */
async function keoGian(dan: string, s0: San): Promise<{ ket: KetKeo; s: San }> {
  let s = s0;
  const truoc = nhinDai();
  const soNode = moSoNode();
  const soWorker = moSoWorker();
  const soAnh = moSoAnh();

  let ppsMin = Infinity;
  let ppsMax = 0;
  let soNac = 0;
  let soOMin = Infinity;
  let soOMax = 0;
  let trongTong = 0;
  let trongDem = 0;
  let trongMax = 0;
  let tamTong = 0;
  let tamMax = 0;
  let dang = true;

  const theoDoi = async () => {
    while (dang) {
      const { day, tam, trong } = nhinDai();
      const tong = day + tam + trong;
      if (tong > 0) {
        if (tong < soOMin) soOMin = tong;
        if (tong > soOMax) soOMax = tong;
        trongTong += trong / tong;
        tamTong += tam / tong;
        trongDem += 1;
        if (trong / tong > trongMax) trongMax = trong / tong;
        if (tam / tong > tamMax) tamMax = tam / tong;
      }
      await ngu(25);
    }
  };
  void theoDoi();

  const t0 = performance.now();
  const chayKeo = async () => {
    for (;;) {
      const t = performance.now() - t0;
      if (t >= MS_KEO) break;
      const pps = PPS_TU * (PPS_DEN / PPS_TU) ** (t / MS_KEO);
      if (pps < ppsMin) ppsMin = pps;
      if (pps > ppsMax) ppsMax = pps;
      soNac += 1;
      datSan?.({ ...s, pps });
      if (PHA_HOAI) {
        const het = performance.now() + 120;
        while (performance.now() < het) { /* phá hoại có chủ ý — cổng PHẢI đỏ */ }
      }
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
    }
    s = { ...s, pps: PPS_DEN };
    datSan?.(s);
  };
  void chayKeo();

  const nhip = await demNhip(MS_KEO + 120);
  dang = false;
  await ngu(50);

  const node = soNode.dung();
  const anh = soAnh.dung();
  const doiNguon = soWorker.dung();
  const sau = nhinDai();

  const day = await choDay(HAN_DAY_MS);

  return {
    s,
    ket: {
      dan,
      soClip: s0.soClip,
      daiS: s0.daiS,
      ms: MS_KEO,
      soNac,
      ppsTu: PPS_TU,
      ppsDen: PPS_DEN,
      ppsMin: Number(ppsMin.toFixed(1)),
      ppsMax: Number(ppsMax.toFixed(1)),
      kheRafMax: nhip.kheRafMax,
      fpsRaf: nhip.fpsRaf,
      nodeThem: node.them,
      nodeBo: node.bo,
      nodeThemMoiGiay: Number((node.them / (MS_KEO / 1000)).toFixed(1)),
      soAnh: anh,
      soDoiNguon: doiNguon,
      soOTruoc: truoc.day + truoc.tam + truoc.trong,
      soOSau: sau.day + sau.tam + sau.trong,
      soOMin: soOMin === Infinity ? 0 : soOMin,
      soOMax,
      trongTb: trongDem ? Number(((trongTong / trongDem) * 100).toFixed(1)) : 0,
      trongMax: Number((trongMax * 100).toFixed(1)),
      tamTb: trongDem ? Number(((tamTong / trongDem) * 100).toFixed(1)) : 0,
      tamMax: Number((tamMax * 100).toFixed(1)),
      tDaySauKhiTha: day.ms,
      conTrongSauHan: day.conTrong,
    },
  };
}

/* ══ KỊCH BẢN ═════════════════════════════════════════════════════════════════════════════════ */

const nhatKy: string[] = [];
function ghi(s: string): void {
  nhatKy.push(s);
  const el = document.getElementById('nhatky');
  if (el) el.textContent = nhatKy.join('\n');
}

async function chay(): Promise<void> {
  const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  const cauHinh = await core.invoke<{ fixtures?: unknown; ban?: string; release?: boolean }>('tu_kiem_cau_hinh');
  const fixtures = (cauHinh.fixtures ?? []) as { nhanh: string; path: string; tiLe: number }[];
  if (!fixtures.length) throw new Error('không có fixture');

  const nguon: Nguon[] = fixtures.map((f) => ({
    nhanh: f.nhanh, path: f.path, tiLe: f.tiLe, url: core.convertFileSrc(f.path),
  }));
  ghi(`fixture: ${nguon.map((n) => n.nhanh).join(', ')}${PHA_HOAI ? ' · PHÁ HOẠI BẬT' : ''}`);

  const kq: Record<string, unknown> = {
    ok: true,
    phaHoai: PHA_HOAI,
    moiTruong: {
      ban: cauHinh.ban, release: cauHinh.release,
      ua: navigator.userAgent, dpr: window.devicePixelRatio,
      man: `${window.innerWidth}×${window.innerHeight}`,
      hien: document.visibilityState,
    },
  };

  let s: San = {
    nguon, soNguonDung: 1, pps: PPS_TU, bat: false,
    soClip: DAN[0].soClip, daiS: DAN[0].daiS,
  };
  s = await dat({}, s);

  ghi('PC-1 nhịp rảnh…');
  const nhipRanh = await demNhip(1200);
  ghi(`  rAF ${nhipRanh.fpsRaf}/s · timer ${nhipRanh.fpsTimer}/s · khe ${nhipRanh.kheRafMax} ms`);
  ghi('PC-2 chèn vòng bận 300 ms…');
  const nhipBan = await demNhip(1200, () => {
    const het = performance.now() + 300;
    while (performance.now() < het) { /* chặn luồng chính có chủ ý */ }
  });
  ghi(`  khe rAF ${nhipBan.kheRafMax} ms`);

  const soNguonDung = Math.min(5, nguon.length);

  /*
   * ── A · CA CỦA BOSS ────────────────────────────────────────────────────────────────────────
   * Dải đã lấp đầy Ở MỨC ĐẦU rồi mới kéo. Đó đúng là cảnh thật: người ta nhìn timeline, thấy đủ
   * ảnh, RỒI mới kéo giãn. Cache «lạnh» ở đây có nghĩa là lạnh với MỌI MỨC ZOOM KHÁC, chứ không
   * phải lạnh trơn — lạnh trơn là cảnh mở dự án, và `do-mat` lô ① đã đo nó rồi.
   */
  const luot: Record<string, KetKeo> = {};
  const dayTruoc: Record<string, number | null> = {};

  for (const dan of DAN) {
    const hinh = { soClip: dan.soClip, daiS: dan.daiS };

    ghi(`A[${dan.ten}] · lấp đầy ở mức đầu rồi kéo…`);
    s = await lamMoi({ ...hinh, soNguonDung, pps: PPS_TU }, s);
    const truoc = await choDay(HAN_DAY_MS);
    dayTruoc[dan.ten] = truoc.ms;
    ghi(`  lấp đầy mức đầu: ${truoc.ms} ms (còn trống ${truoc.conTrong})`);
    const a = await keoGian(dan.ten, s);
    s = a.s;
    luot[`boss_${dan.ten}`] = a.ket;
    ghi(`  A[${dan.ten}]: khe ${a.ket.kheRafMax} ms · node +${a.ket.nodeThem} · ảnh ${a.ket.soAnh}`
      + ` · đổi nguồn ${a.ket.soDoiNguon}`);

    /*
     * ── B · CÙNG CÚ KÉO, MỘT NGUỒN DUY NHẤT ──────────────────────────────────────────────────
     * ĐỐI CHỨNG TÁCH BIẾN SỐ, không phải một lượt cho đủ bộ: hiệu A − B là giá của RIÊNG việc
     * hàng chờ phải nhảy qua lại giữa năm nguồn. Hai lượt bằng nhau ⇒ «đổi nguồn» không phải chỗ
     * đắt, và mọi ý định gom hàng chờ theo nguồn là đi sai đường.
     */
    ghi(`B[${dan.ten}] · cùng cú kéo, MỘT nguồn…`);
    s = await lamMoi({ ...hinh, soNguonDung: 1, pps: PPS_TU }, s);
    await choDay(HAN_DAY_MS);
    const b = await keoGian(dan.ten, s);
    s = b.s;
    luot[`motNguon_${dan.ten}`] = b.ket;
    ghi(`  B[${dan.ten}]: khe ${b.ket.kheRafMax} ms · ảnh ${b.ket.soAnh} · đổi nguồn ${b.ket.soDoiNguon}`);

    /*
     * ── C · CÙNG CÚ KÉO, DẢI TẮT ─────────────────────────────────────────────────────────────
     * NỀN. `enabled={false}` ⇒ `tinhDaiAnh` không chạy, không một ô nào, không một lời xin nào —
     * nhưng React vẫn dựng lại đúng chừng ấy thẻ, cùng chừng ấy lượt bố trí. Hiệu A − C là giá
     * của CẢ DẢI; nếu C đã đắt sẵn thì lỗi không nằm ở filmstrip.
     */
    ghi(`C[${dan.ten}] · cùng cú kéo, dải TẮT (nền)…`);
    s = await lamMoi({ ...hinh, soNguonDung, pps: PPS_TU }, s);
    await choDay(HAN_DAY_MS);
    s = await dat({ bat: false }, s);
    await ngu(200);
    const c = await keoGian(dan.ten, s);
    s = c.s;
    luot[`nen_${dan.ten}`] = c.ket;
    ghi(`  C[${dan.ten}]: khe ${c.ket.kheRafMax} ms`);
  }

  kq.doiChung = { nhipRanh, nhipBan };
  kq.keo = luot;
  kq.danCanh = {
    CUA_SO_PX, CAO_DAI_PX, PPS_TU, PPS_DEN, MS_KEO,
    dan: DAN.map((x) => ({ ...x })),
    soNguonDung, batDo: Number(Math.log2(PPS_DEN / PPS_TU).toFixed(2)),
    dayTruocKeo: dayTruoc,
  };
  kq.nhatKy = nhatKy;

  await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
}

const goc = document.getElementById('goc')!;
createRoot(goc).render(<StrictMode><Goc /></StrictMode>);

window.setTimeout(() => {
  chay().catch(async (e) => {
    try {
      const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
      await core.invoke('tu_kiem_ket_qua', {
        json: JSON.stringify({ ok: false, loi: String(e && (e as Error).message ? (e as Error).message : e), nhatKy }),
      });
    } catch {
      ghi(`HỎNG: ${String(e)}`);
    }
  });
}, 400);
