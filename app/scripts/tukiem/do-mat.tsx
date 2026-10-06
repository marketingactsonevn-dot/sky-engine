/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * MŨI DO-3 · «MẮT THẤY GÌ» — ĐO CẢM GIÁC GIẬT CỦA DẢI FILMSTRIP THÀNH SỐ (09/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Boss: «Tốc độ load các filmstrip khá chậm và có tạo cảm giác giật lag ko mượt mà».
 * «Giật» là một CẢM GIÁC. Trang này quy nó về bốn con số, đo trong WKWebView THẬT của bản dev:
 *
 *   ① Ô ảnh hiện dần trong bao lâu — từ lúc clip vào tầm nhìn tới lúc dải KHÔNG CÒN Ô TRỐNG.
 *   ② Ô ảnh xuất hiện có làm dịch chuyển thứ khác không (đo bằng getBoundingClientRect của các
 *      NHÂN CHỨNG đặt quanh dải, không dùng LayoutShift API — WebKit không có nó).
 *   ③ Nhịp vẽ tụt bao nhiêu trong lúc cuộn / zoom — ĐẾM SONG SONG `requestAnimationFrame` và
 *      một vòng `setTimeout(16)`.
 *   ④ Chiến lược lấp ô: bao nhiêu ô phải giải mã lại khi zoom (đếm Ô TRỐNG XUẤT HIỆN trên DOM).
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * WHY THIS PAGE USES NO FORMULA OF THE CODE UNDER MEASUREMENT (§C-47 of `docs/BAY-FAST-CUT.md`)
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * Mọi con số ① và ④ đọc từ DOM, KHÔNG từ `tinhDaiAnh`:
 *   · một ô CHƯA CÓ ẢNH là `[data-filmstrip-cho]` (thẻ `<div>` giữ chỗ),
 *   · một ô ĐÃ CÓ ẢNH là `[data-filmstrip-o]` (thẻ `<img>`).
 * «Dải đầy» = đếm được 0 ô trống. Đó đúng là thứ con mắt phán, và nó không đi qua một dòng nào
 * của `tinhDaiAnh`. Nếu ngày mai công thức lấy mẫu sai, số ở đây vẫn đúng.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * THREE POSITIVE CONTROLS — A ZERO IN ANY OF THEM DISCARDS THE RUN (§C-39 of `docs/BAY-NATIVE.md`)
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 *   PC-1 NHỊP: đếm rAF và setTimeout trong 1 s ĐỨNG YÊN. `rafRanh` = 0 ⇒ cửa sổ không được
 *        composite ⇒ mọi số ③ vô nghĩa. Hai số lệch nhau quá 20 % cũng là chữ ký ấy.
 *   PC-2 MÁY ĐO NHỊP CÓ NHẠY KHÔNG: chèn một vòng bận 300 ms vào giữa cửa sổ 1 s. CẢ HAI bộ đếm
 *        phải tụt. Không tụt ⇒ bộ đếm không đo cái nó tưởng ⇒ vứt.
 *   PC-3 MÁY ĐO DỊCH CHUYỂN CÓ NHẠY KHÔNG: chèn một khối cao 24 px lên đầu sân rồi đo lại rect
 *        của các nhân chứng. Phải ra ≥ 24 px. Ra 0 ⇒ thước dịch chuyển hỏng ⇒ số ② vô nghĩa.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * DÀN CẢNH — GIỐNG `SegmentCard` TỪNG PROP MỘT
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * `<Filmstrip>` THẬT, `thumbnailService` THẬT, `asset://` THẬT. Bố cục sao chép nguyên hợp đồng
 * của `SegmentCard`: `heightPx` 62 (86 − 24 hàng thông tin), `cuaSoTraiPx = viewLeftPx − leftPx`,
 * `cuaSoRongPx = viewWidthPx`. Cái KHÔNG có ở đây: virtualiser của `<Timeline>` và phần còn lại
 * của `SegmentCard` (sóng âm, viền, nhãn thật). Nói thẳng ra vì nó là giới hạn của phép đo: số ở
 * đây là CẬN DƯỚI của thời gian thật — thẻ thật còn phải vẽ thêm sóng âm và nhãn.
 */
import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { Filmstrip } from '../../src/cut/components/Timeline/Filmstrip';
import { clearThumbs } from '../../src/cut/services/thumbnailService';

/* ══ HẰNG DÀN CẢNH ═══════════════════════════════════════════════════════════════════════════ */

/** Bề rộng cửa sổ nhìn của lane, px. Xấp xỉ timeline trên màn 1440. */
const CUA_SO_PX = 1200;
/** Chiều cao dải — nguyên văn `DAI_CAO_PX` của `SegmentCard` (86 − 24). */
const CAO_DAI_PX = 62;
/** Chiều cao hàng nhãn của thẻ — `INFO_BAR_H_PX`. */
const CAO_NHAN_PX = 24;
/** Độ dài mỗi clip trên timeline, giây. */
const DAI_CLIP_S = 12;
/** Số clip bày ra. */
const SO_CLIP = 10;

const ngu = (ms: number): Promise<void> => new Promise((r) => { window.setTimeout(r, ms); });

/* ══ ĐỒ NGHỀ ĐO ═══════════════════════════════════════════════════════════════════════════════ */

interface Nhip {
  giay: number;
  raf: number;
  timer: number;
  /** Khe dài nhất giữa hai nhịp rAF, ms — đây mới là thứ mắt gọi là «khựng». */
  kheRafMax: number;
  kheTimerMax: number;
  fpsRaf: number;
  fpsTimer: number;
}

/**
 * ĐẾM SONG SONG HAI NHỊP TRONG CÙNG MỘT CỬA SỔ THỜI GIAN.
 *
 * `requestAnimationFrame` follows the compositor; `setTimeout` does not (§C-39 of `docs/BAY-NATIVE.md`).
 * With the window VISIBLE the two numbers must match. A mismatch means a broken measuring environment, not a slow app.
 */
function demNhip(ms: number, viecXen?: () => void): Promise<Nhip> {
  return new Promise((res) => {
    const t0 = performance.now();
    let raf = 0;
    let timer = 0;
    let truocRaf = t0;
    let truocTimer = t0;
    let kheRafMax = 0;
    let kheTimerMax = 0;
    let xong = false;

    const vongRaf = () => {
      const t = performance.now();
      if (t - truocRaf > kheRafMax) kheRafMax = t - truocRaf;
      truocRaf = t;
      raf += 1;
      if (!xong) requestAnimationFrame(vongRaf);
    };
    const vongTimer = () => {
      const t = performance.now();
      if (t - truocTimer > kheTimerMax) kheTimerMax = t - truocTimer;
      truocTimer = t;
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
        kheTimerMax: Number(kheTimerMax.toFixed(1)),
        fpsRaf: Number((raf / giay).toFixed(1)),
        fpsTimer: Number((timer / giay).toFixed(1)),
      });
    }, ms);
  });
}

/** Nhân chứng dịch chuyển: mọi phần tử mang `data-chung`. */
function chupRect(): Map<string, [number, number, number, number]> {
  const ra = new Map<string, [number, number, number, number]>();
  for (const el of document.querySelectorAll<HTMLElement>('[data-chung]')) {
    const r = el.getBoundingClientRect();
    ra.set(el.dataset.chung!, [r.left, r.top, r.width, r.height]);
  }
  return ra;
}

function soRect(
  a: Map<string, [number, number, number, number]>,
  b: Map<string, [number, number, number, number]>,
): { lechMax: number; ten: string; soLech: number } {
  let lechMax = 0;
  let ten = '';
  let soLech = 0;
  for (const [k, ra] of a) {
    const rb = b.get(k);
    if (!rb) continue;
    const d = Math.max(
      Math.abs(ra[0] - rb[0]), Math.abs(ra[1] - rb[1]),
      Math.abs(ra[2] - rb[2]), Math.abs(ra[3] - rb[3]),
    );
    if (d > 0.5) soLech += 1;
    if (d > lechMax) { lechMax = d; ten = k; }
  }
  return { lechMax: Number(lechMax.toFixed(2)), ten, soLech };
}

/** Ảnh chụp DOM của dải: bao nhiêu ô ĐÃ CÓ ẢNH, bao nhiêu ô CÒN TRỐNG, và id của từng ô. */
function nhinDai(): { day: Set<string>; trong: Set<string> } {
  const day = new Set<string>();
  const trong = new Set<string>();
  for (const el of document.querySelectorAll<HTMLElement>('[data-filmstrip-o]')) {
    const the = el.closest<HTMLElement>('[data-the]')?.dataset.the ?? '?';
    day.add(`${the}|${el.dataset.filmstripO}`);
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-filmstrip-cho]')) {
    const the = el.closest<HTMLElement>('[data-the]')?.dataset.the ?? '?';
    trong.add(`${the}|${el.dataset.filmstripCho}`);
  }
  return { day, trong };
}

/**
 * ═══ THƯỚC ĐỘC LẬP: BÓC GIÁ MỘT Ô THÀNH BỐN KHÚC, KHÔNG ĐI QUA MỘT DÒNG NÀO CỦA SERVICE ═══
 *
 * §C-47 of `docs/BAY-FAST-CUT.md`: asking `thumbnailService` itself «how long do you take» puts every
 * one of its bugs outside the question. Ở đây dựng một `<video>` TRẦN đúng theo cách `taoWorker` dựng (cùng thuộc tính,
 * cùng kiểu bố trí ngoài màn hình), rồi bấm giờ BỐN khúc rời:
 *   · `meta`  — gán src tới `loadedmetadata`. Đây là giá của một cú ĐỔI NGUỒN.
 *   · `seek`  — gán `currentTime` tới `seeked`, đo 5 lần TRONG CÙNG nguồn.
 *   · `ve`    — `drawImage` + `getImageData` (khúc CHẶN LUỒNG CHÍNH duy nhất trong cả đường).
 *   · `don`   — pause + gỡ src + `load()` + remove, đúng bộ ba `huyWorkerNgay`.
 */
async function boGiaMotO(
  nguon: Nguon[],
): Promise<{ nhanh: string; meta: number; seek: number[]; ve: number[]; don: number }[]> {
  const ra: { nhanh: string; meta: number; seek: number[]; ve: number[]; don: number }[] = [];
  const c = document.createElement('canvas');
  c.width = 160; c.height = 90;
  const ctx = c.getContext('2d')!;
  for (const n of nguon) {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.playsInline = true;
    v.style.cssText = 'position:absolute;left:-9999px;top:0;width:2px;height:2px;opacity:0';
    document.body.appendChild(v);
    const t0 = performance.now();
    await new Promise<void>((res) => {
      const ok = () => res();
      v.addEventListener('loadedmetadata', ok, { once: true });
      v.addEventListener('error', ok, { once: true });
      window.setTimeout(ok, 8000);
      v.src = n.url;
      v.load();
    });
    const meta = performance.now() - t0;
    const seek: number[] = [];
    const ve: number[] = [];
    for (let k = 1; k <= 5; k += 1) {
      const ts = performance.now();
      await new Promise<void>((res) => {
        const ok = () => res();
        v.addEventListener('seeked', ok, { once: true });
        v.addEventListener('error', ok, { once: true });
        window.setTimeout(ok, 4000);
        v.currentTime = k * 2;
      });
      seek.push(Number((performance.now() - ts).toFixed(1)));
      const tv = performance.now();
      try {
        ctx.drawImage(v, 0, 0, 160, 90);
        ctx.getImageData(0, 0, 160, 90);
      } catch { /* nhiễm bẩn — không đổi kết luận về thời gian */ }
      ve.push(Number((performance.now() - tv).toFixed(1)));
    }
    const td = performance.now();
    v.pause();
    v.removeAttribute('src');
    v.load();
    v.remove();
    const don = performance.now() - td;
    ra.push({
      nhanh: n.nhanh,
      meta: Number(meta.toFixed(1)),
      seek,
      ve,
      don: Number(don.toFixed(1)),
    });
  }
  return ra;
}

interface KetLapDay {
  /** Tổng số ô từng xuất hiện trên dải trong lượt. */
  soO: number;
  /** ms tới ô ĐẦU TIÊN có ảnh. */
  tODau: number | null;
  /** ms tới lúc một NỬA số ô có ảnh. */
  t50: number | null;
  /** ms tới lúc KHÔNG CÒN Ô TRỐNG. */
  tDay: number | null;
  /** Ô còn trống lúc hết hạn đo. */
  conTrong: number;
  /** Khoảng cách giữa hai ô liên tiếp về, ms — trung vị và p90. Đây là GIÁ MỘT Ô. */
  giaOTb: number | null;
  giaOTrungVi: number | null;
  giaOP90: number | null;
  /** ms tới lúc THẺ CUỐI CÙNG có ô đầu tiên — «thẻ cuối phải chờ bao lâu mới có hình». */
  tTheCuoiCoHinh: number | null;
  /** Mốc theo thời gian: [ms, số ô đã đầy]. */
  moc: [number, number][];
  /** ms tới ô ĐẦU TIÊN của TỪNG thẻ — chênh lệch giữa hai thẻ liền nhau là giá một cú ĐỔI NGUỒN. */
  theDau: Record<string, number>;
  /** Dịch chuyển tối đa của nhân chứng trong suốt lượt lấp, px. */
  dichMax: number;
  dichTen: string;
  dichSoNhanChung: number;
}

/**
 * ĐO MỘT LƯỢT LẤP DẢI. Bấm giờ từ `t0` (do người gọi đưa — đúng lúc clip vào tầm nhìn), rồi
 * NHÌN DOM mỗi 20 ms cho tới khi hết ô trống hoặc hết hạn.
 */
async function doLapDay(t0: number, hanMs: number): Promise<KetLapDay> {
  const veLuc = new Map<string, number>();
  const rectDau = chupRect();
  let dichMax = 0;
  let dichTen = '';
  let dichSo = 0;
  let tungThay = new Set<string>();
  const moc: [number, number][] = [];
  let tDay: number | null = null;
  let conTrong = 0;

  while (performance.now() - t0 < hanMs) {
    const { day, trong } = nhinDai();
    const t = performance.now() - t0;
    for (const id of day) if (!veLuc.has(id)) veLuc.set(id, t);
    tungThay = new Set([...tungThay, ...day, ...trong]);
    moc.push([Number(t.toFixed(0)), day.size]);
    const d = soRect(rectDau, chupRect());
    if (d.lechMax > dichMax) { dichMax = d.lechMax; dichTen = d.ten; }
    if (d.soLech > dichSo) dichSo = d.soLech;
    conTrong = trong.size;
    if (trong.size === 0 && day.size > 0) { tDay = t; break; }
    await ngu(20);
  }

  const luc = [...veLuc.values()].sort((a, b) => a - b);
  const khe: number[] = [];
  for (let i = 1; i < luc.length; i += 1) khe.push(luc[i] - luc[i - 1]);
  khe.sort((a, b) => a - b);
  const soO = tungThay.size;

  // «Thẻ cuối cùng có hình lúc nào» — thẻ có chỉ số lớn nhất trong tập ô từng thấy.
  let theCuoi = -1;
  for (const id of tungThay) {
    const n = Number(id.split('|')[0]);
    if (Number.isFinite(n) && n > theCuoi) theCuoi = n;
  }
  let tTheCuoi: number | null = null;
  for (const [id, t] of veLuc) {
    if (Number(id.split('|')[0]) !== theCuoi) continue;
    if (tTheCuoi === null || t < tTheCuoi) tTheCuoi = t;
  }

  const theDau: Record<string, number> = {};
  for (const [id, t] of veLuc) {
    const the = id.split('|')[0];
    if (theDau[the] === undefined || t < theDau[the]) theDau[the] = Number(t.toFixed(0));
  }

  const nua = Math.ceil(soO / 2);
  return {
    theDau,
    soO,
    tODau: luc.length ? Number(luc[0].toFixed(0)) : null,
    t50: luc.length >= nua && nua > 0 ? Number(luc[nua - 1].toFixed(0)) : null,
    tDay: tDay === null ? null : Number(tDay.toFixed(0)),
    conTrong,
    giaOTb: khe.length ? Number((khe.reduce((s, x) => s + x, 0) / khe.length).toFixed(0)) : null,
    giaOTrungVi: khe.length ? Number(khe[Math.floor(khe.length / 2)].toFixed(0)) : null,
    giaOP90: khe.length ? Number(khe[Math.floor(khe.length * 0.9)].toFixed(0)) : null,
    tTheCuoiCoHinh: tTheCuoi === null ? null : Number(tTheCuoi.toFixed(0)),
    moc: moc.filter((_, i) => i % 5 === 0 || i === moc.length - 1),
    dichMax,
    dichTen,
    dichSoNhanChung: dichSo,
  };
}

/* ══ SÂN DIỄN ═════════════════════════════════════════════════════════════════════════════════ */

interface Nguon { nhanh: string; path: string; url: string; tiLe: number }

interface San {
  nguon: Nguon[];
  /** Bao nhiêu nguồn KHÁC NHAU được chia vòng cho SO_CLIP thẻ. 1 = mọi thẻ cùng nguồn. */
  soNguonDung: number;
  pps: number;
  cuon: number;
  bat: boolean;
  chenKhoiThu: boolean;
}

let datSan: ((s: San) => void) | null = null;

function Lane({ nguon, soNguonDung, pps, cuon, bat, chenKhoiThu }: San) {
  const clips = useMemo(() => {
    const ra: { i: number; nguon: Nguon; leftPx: number; rongPx: number }[] = [];
    for (let i = 0; i < SO_CLIP; i += 1) {
      ra.push({
        i,
        nguon: nguon[i % Math.max(1, soNguonDung)],
        leftPx: i * DAI_CLIP_S * pps,
        rongPx: DAI_CLIP_S * pps,
      });
    }
    return ra;
  }, [nguon, soNguonDung, pps]);

  return (
    <div>
      {chenKhoiThu ? <div style={{ height: 24, background: '#3a2' }} /> : null}
      {/* NHÂN CHỨNG 1 — thước trên lane. */}
      <div data-chung="thuoc" style={{ height: 18, background: '#2a2e35' }} />
      <div style={{ position: 'relative', width: CUA_SO_PX, height: CAO_NHAN_PX + CAO_DAI_PX, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: -cuon, top: 0, height: CAO_NHAN_PX + CAO_DAI_PX }}>
          {clips.map((c) => (
            <div
              key={c.i}
              data-the={c.i}
              data-chung={`the${c.i}`}
              style={{
                position: 'absolute', left: c.leftPx, top: 0,
                width: c.rongPx, height: CAO_NHAN_PX + CAO_DAI_PX,
                background: '#232830', border: '1px solid #333a44', boxSizing: 'border-box',
              }}
            >
              {/* NHÂN CHỨNG 2 — hàng nhãn của thẻ, đúng chỗ chữ nằm ở SegmentCard. */}
              <div data-chung={`nhan${c.i}`} style={{ height: CAO_NHAN_PX, padding: '4px 6px', overflow: 'hidden' }}>
                {c.nguon.nhanh} · {c.i}
              </div>
              <div style={{ position: 'relative', height: CAO_DAI_PX, overflow: 'hidden' }}>
                <Filmstrip
                  sourceUrl={c.nguon.url}
                  sourcePath={c.nguon.path}
                  startTime={0}
                  endTime={DAI_CLIP_S}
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
      {/* NHÂN CHỨNG 3 — khối NGAY DƯỚI lane; nó nhúc nhích là dải đã đẩy bố cục. */}
      <div data-chung="duoi" style={{ height: 20, background: '#2a2e35' }} />
    </div>
  );
}

function Goc() {
  const [san, setSan] = useState<San>({
    nguon: [], soNguonDung: 1, pps: 60, cuon: 0, bat: false, chenKhoiThu: false,
  });
  useEffect(() => { datSan = setSan; }, []);
  if (!san.nguon.length) return <div>đang chờ fixture…</div>;
  return <Lane {...san} />;
}

/** Đặt sân rồi ĐỢI REACT VẼ XONG (hai nhịp rAF) trước khi bấm giờ. */
async function dat(s: Partial<San>, hienTai: San): Promise<San> {
  const moi = { ...hienTai, ...s };
  datSan?.(moi);
  await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  return moi;
}

/**
 * DỌN CACHE RỒI DỰNG LẠI DẢI — VÀ PHẢI THÁO `bat` XUỐNG TRƯỚC, KHÔNG ĐƯỢC BỎ QUA.
 *
 * Đây là một cái bẫy của chính bàn đo, và nó đã ăn một lượt chạy 880 s: `clearThumbs()` xoá cache
 * và BÁO TIN, nên `<ODai>` vẽ lại thành ô trống — nhưng `useSegmentThumbnail` chỉ XIN LẠI khi deps
 * đổi. Dọn cache mà không đổi deps ⇒ dải đứng trắng VĨNH VIỄN và phép đo lấp đầy chờ tới hết hạn.
 * (Cùng đúng hình dạng cái bẫy mà chú thích của `ghiCache` mô tả — chỉ khác là ở đây nó cắn người
 * đo chứ không cắn người dùng.)
 */
async function lamMoi(s: Partial<San>, hienTai: San): Promise<San> {
  let x = await dat({ bat: false }, hienTai);
  clearThumbs();
  await ngu(150);
  x = await dat({ ...s, bat: false }, x);
  await ngu(80);
  return dat({ bat: true }, x);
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
  ghi(`fixture: ${nguon.map((n) => n.nhanh).join(', ')}`);

  const kq: Record<string, unknown> = {
    ok: true,
    moiTruong: {
      ban: cauHinh.ban, release: cauHinh.release,
      ua: navigator.userAgent, dpr: window.devicePixelRatio,
      man: `${window.innerWidth}×${window.innerHeight}`,
      hien: document.visibilityState,
    },
  };

  let s: San = { nguon, soNguonDung: 1, pps: 60, cuon: 0, bat: false, chenKhoiThu: false };
  s = await dat({}, s);

  /* ── ĐỐI CHỨNG DƯƠNG 1+2 — NHỊP VẼ ─────────────────────────────────────────────────────── */
  ghi('PC-1 nhịp rảnh…');
  const nhipRanh = await demNhip(1200);
  ghi(`  rAF ${nhipRanh.fpsRaf}/s · timer ${nhipRanh.fpsTimer}/s`);
  ghi('PC-2 nhịp khi chèn vòng bận 300 ms…');
  const nhipBan = await demNhip(1200, () => {
    const het = performance.now() + 300;
    while (performance.now() < het) { /* chặn luồng chính có chủ ý */ }
  });
  ghi(`  rAF ${nhipBan.fpsRaf}/s · timer ${nhipBan.fpsTimer}/s · khe rAF max ${nhipBan.kheRafMax} ms`);

  /* ── ĐỐI CHỨNG DƯƠNG 3 — THƯỚC DỊCH CHUYỂN ─────────────────────────────────────────────── */
  ghi('PC-3 chèn khối 24 px…');
  s = await dat({ bat: false }, s);
  const truocChen = chupRect();
  s = await dat({ chenKhoiThu: true }, s);
  const sauChen = soRect(truocChen, chupRect());
  s = await dat({ chenKhoiThu: false }, s);
  ghi(`  thước bắt được ${sauChen.lechMax} px trên ${sauChen.soLech} nhân chứng`);

  /* ── LÔ 0 — NHỊP NỀN, KHÔNG CÓ DẢI NÀO ─────────────────────────────────────────────────── */
  s = await dat({ bat: false, soNguonDung: 1, pps: 60, cuon: 0 }, s);
  clearThumbs();
  const nhipNen = await demNhip(1500);
  ghi(`LÔ-0 nền (không dải): rAF ${nhipNen.fpsRaf}/s`);

  /* ── LÔ 1 — LẤP DẢI, MỘT NGUỒN ─────────────────────────────────────────────────────────── */
  const t1 = performance.now();
  s = await lamMoi({ soNguonDung: 1, pps: 60, cuon: 0 }, s);
  const lo1 = await doLapDay(t1, 30_000);
  ghi(`LÔ-1 một nguồn: ${lo1.soO} ô · đầy ${lo1.tDay ?? '—'} ms · giá/ô ${lo1.giaOTrungVi} ms`);

  /* ── LÔ 2 — CHÍNH DẢI ẤY, CACHE ĐÃ ẤM (đối chứng dương của ①) ──────────────────────────── */
  s = await dat({ bat: false }, s);
  await ngu(200);
  const t2 = performance.now();
  s = await dat({ bat: true }, s);
  const lo2 = await doLapDay(t2, 8_000);
  ghi(`LÔ-2 ấm lại: đầy ${lo2.tDay ?? '—'} ms`);

  /* ── LÔ 3 — LẤP DẢI, NĂM NGUỒN TRỘN (đúng ca «Merge all sources») ──────────────────────── */
  const t3 = performance.now();
  s = await lamMoi({ soNguonDung: Math.min(5, nguon.length) }, s);
  const lo3 = await doLapDay(t3, 30_000);
  ghi(`LÔ-3 ${Math.min(5, nguon.length)} nguồn: ${lo3.soO} ô · đầy ${lo3.tDay ?? '—'} ms · giá/ô ${lo3.giaOTrungVi} ms`);

  /*
   * ── LÔ 3b/3c — A/B THUẦN VỀ SỐ NGUỒN ────────────────────────────────────────────────────
   * CÙNG mức zoom, CÙNG số thẻ trong cửa sổ, CÙNG số ô. Biến số DUY NHẤT: cả sáu thẻ dùng MỘT
   * nguồn, hay mỗi thẻ một nguồn. Đây là phép tách «giá giải mã một ô» khỏi «giá đổi nguồn».
   */
  const PPS_XA = 18;
  const t3c = performance.now();
  s = await lamMoi({ soNguonDung: 1, pps: PPS_XA, cuon: 0 }, s);
  const lo3c = await doLapDay(t3c, 30_000);
  ghi(`LÔ-3c xa, MỘT nguồn: ${lo3c.soO} ô · đầy ${lo3c.tDay ?? '—'} ms`);

  const t3b = performance.now();
  s = await lamMoi({ soNguonDung: Math.min(5, nguon.length), pps: PPS_XA, cuon: 0 }, s);
  const lo3b = await doLapDay(t3b, 30_000);
  ghi(`LÔ-3b xa, NĂM nguồn: ${lo3b.soO} ô · đầy ${lo3b.tDay ?? '—'} ms · thẻ: ${JSON.stringify(lo3b.theDau)}`);

  /* ── LÔ 4 — NHỊP VẼ TRONG LÚC CUỘN, BỐN CẢNH BÓC DẦN ───────────────────────────────────── */
  const cuonVaDem = async (ms: number): Promise<Nhip> => {
    let chay_ = true;
    const vong = async () => {
      let x = 0;
      while (chay_) {
        x += 10;
        datSan?.({ ...s, cuon: x });
        await new Promise<void>((r) => requestAnimationFrame(() => r()));
      }
    };
    void vong();
    const n = await demNhip(ms);
    chay_ = false;
    await ngu(60);
    return n;
  };

  /** Nạp trước cả dải trong khoảng cuộn, để lượt cuộn sau đó là cuộn trên cache ẤM. */
  const uThoi = async (denPx: number): Promise<void> => {
    for (let x = 0; x <= denPx; x += 300) {
      s = await dat({ cuon: x }, s);
      await doLapDay(performance.now(), 12_000);
    }
    s = await dat({ cuon: 0 }, s);
  };

  const QUANG_CUON = 1600;

  // ③a — cuộn KHÔNG có dải nào: giá của chính bàn đo (React + bố cục).
  s = await dat({ bat: false, soNguonDung: 1, pps: 60, cuon: 0 }, s);
  clearThumbs();
  const cuonKhongDai = await cuonVaDem(2500);
  ghi(`LÔ-4a cuộn KHÔNG dải: rAF ${cuonKhongDai.fpsRaf}/s`);

  // ③b — cuộn trên dải ĐÃ ẤM, một nguồn: giá của việc BÀY ảnh, không có giải mã.
  s = await lamMoi({ soNguonDung: 1, pps: 60, cuon: 0 }, s);
  await uThoi(QUANG_CUON);
  const cuonAm = await cuonVaDem(2500);
  ghi(`LÔ-4b cuộn dải ẤM: rAF ${cuonAm.fpsRaf}/s`);

  // ③c — cuộn trên dải LẠNH, MỘT nguồn: thêm giá giải mã, KHÔNG có đổi nguồn.
  s = await lamMoi({ soNguonDung: 1, pps: 60, cuon: 0 }, s);
  const cuonLanh1 = await cuonVaDem(2500);
  ghi(`LÔ-4c cuộn dải LẠNH 1 nguồn: rAF ${cuonLanh1.fpsRaf}/s`);

  // ③d — cuộn trên dải LẠNH, NĂM nguồn: đúng ca của Boss.
  s = await lamMoi({ soNguonDung: Math.min(5, nguon.length), pps: 60, cuon: 0 }, s);
  const cuonLanh5 = await cuonVaDem(2500);
  ghi(`LÔ-4d cuộn dải LẠNH 5 nguồn: rAF ${cuonLanh5.fpsRaf}/s`);
  s = await dat({ cuon: 0 }, s);

  /* ── LÔ 5 — ZOOM MỘT BÁT ĐỘ: NHỊP VẼ + BAO NHIÊU Ô PHẢI GIẢI MÃ LẠI ────────────────────── */
  const doZoom = async (soNguonDung: number, amTruoc: boolean) => {
    s = await lamMoi({ soNguonDung, pps: 60, cuon: 0 }, s);
    await doLapDay(performance.now(), 30_000);
    if (amTruoc) {
      // Nạp sẵn cả mức zoom đích, để lượt zoom là zoom TRÊN CACHE ẤM.
      s = await dat({ pps: 120 }, s);
      await doLapDay(performance.now(), 30_000);
      s = await dat({ pps: 60 }, s);
      await ngu(300);
    }
    const truoc = nhinDai();
    let dang = true;
    const tatCa = new Set<string>();
    const tungTrong = new Set<string>();
    const theoDoi = async () => {
      while (dang) {
        const { day, trong } = nhinDai();
        for (const id of day) tatCa.add(id);
        for (const id of trong) { tatCa.add(id); tungTrong.add(id); }
        await ngu(20);
      }
    };
    void theoDoi();
    const chayZoom = async () => {
      for (let k = 1; k <= 30 && dang; k += 1) {
        datSan?.({ ...s, pps: 60 * 2 ** (k / 30) });
        await new Promise<void>((r) => requestAnimationFrame(() => r()));
      }
    };
    void chayZoom();
    const nhip = await demNhip(2500);
    dang = false;
    await ngu(60);
    const sau = nhinDai();
    return {
      nhip,
      soOTruoc: truoc.day.size + truoc.trong.size,
      soOSau: sau.day.size + sau.trong.size,
      soOGapTrongZoom: tatCa.size,
      soOPhaiGiaiMaLai: tungTrong.size,
      tiLeDungLai: tatCa.size > 0 ? Number((1 - tungTrong.size / tatCa.size).toFixed(3)) : null,
    };
  };

  const zoomLanh = await doZoom(Math.min(5, nguon.length), false);
  ghi(`LÔ-5 zoom LẠNH: rAF ${zoomLanh.nhip.fpsRaf}/s · giải mã lại ${zoomLanh.soOPhaiGiaiMaLai}/${zoomLanh.soOGapTrongZoom}`);
  const zoomAm = await doZoom(1, true);
  ghi(`LÔ-5b zoom ẤM: rAF ${zoomAm.nhip.fpsRaf}/s · giải mã lại ${zoomAm.soOPhaiGiaiMaLai}/${zoomAm.soOGapTrongZoom}`);

  /* ── LÔ 6 — BÓC GIÁ MỘT Ô, THƯỚC ĐỘC LẬP VỚI SERVICE ──────────────────────────────────── */
  s = await dat({ bat: false }, s);
  clearThumbs();
  await ngu(400);
  const boc = await boGiaMotO(nguon);
  ghi(`LÔ-6 bóc giá: ${boc.map((b) => `${b.nhanh} meta ${b.meta}`).join(' · ')}`);

  kq.doiChung = { nhipRanh, nhipBan, thuocDich: sauChen };
  kq.lo = {
    nen: nhipNen,
    motNguon: lo1,
    amLai: lo2,
    namNguon: lo3,
    xaMotNguon: lo3c,
    xaNamNguon: lo3b,
    cuon: {
      khongDai: cuonKhongDai,
      am: cuonAm,
      lanh1: cuonLanh1,
      lanh5: cuonLanh5,
    },
    zoomLanh,
    zoomAm,
    bocGia: boc,
  };
  kq.danCanh = { CUA_SO_PX, CAO_DAI_PX, DAI_CLIP_S, SO_CLIP, ppsGoc: 60, ppsXa: PPS_XA, quangCuon: QUANG_CUON };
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
