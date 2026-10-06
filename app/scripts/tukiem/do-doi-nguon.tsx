/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * MŨI DO-3b · GIẢI PHẪU CÚ ĐỨNG MỘT GIÂY, VÀ BA CÁCH XẾP VIỆC (09/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * DO-3 đo được ba con số không khớp nhau, và chỗ không khớp mới là chỗ có tin:
 *   · lấp một dải trên MỘT nguồn: 549 ms cho 10 ô (≈ 23 ms/ô) — RẺ.
 *   · lấp CÙNG số ô trên NĂM nguồn: 4 699 ms, và ô đầu của từng thẻ cách nhau ĐỀU ~1 045 ms.
 *   · bóc giá bằng `<video>` trần: nạp metadata chỉ 33 ms, seek 10 ms, nhưng **lần
 *     `drawImage`+`getImageData` ĐẦU TIÊN của một phần tử mới tốn 1 001-1 004 ms**, các lần sau
 *     3-17 ms. Trừ đúng một nguồn: `d-720` chỉ tốn 8 ms.
 *
 * Nên câu hỏi không còn là «giải mã có đắt không» (không đắt). Câu hỏi là:
 *   ① Cú đứng ~1 s ấy nằm ở `drawImage` hay ở `getImageData`?
 *   ② Nó là CHỜ (khung chưa giải mã xong) hay là LÀM (dựng texture / đọc ngược GPU)?
 *      → biến thể «đợi 300 ms sau `seeked` rồi mới vẽ»: nếu là CHỜ thì cú đứng biến mất.
 *   ③ Nó bám vào PHẦN TỬ hay bám vào NGUỒN? → dựng phần tử mới cho CÙNG một nguồn.
 *   ④ Ngưỡng khổ ở đâu (720 rẻ, 1080 đắt)?
 * rồi mới tới: ⑤ ba cách xếp việc, cách nào rẻ nhất.
 *
 * ĐỐI CHỨNG DƯƠNG BẮT BUỘC: mỗi lượt phải chụp ra ĐỦ số khung KHÁC NHAU (vân tay pixel). Một
 * cách «nhanh» mà ít khung khác nhau hơn thì nó nhanh vì nó chụp trùng — vứt, đừng nộp.
 */

const ngu = (ms: number): Promise<void> => new Promise((r) => { window.setTimeout(r, ms); });

interface Nguon { nhanh: string; path: string; url: string }

function taoVideo(): HTMLVideoElement {
  const v = document.createElement('video');
  v.preload = 'metadata';
  v.muted = true;
  v.playsInline = true;
  v.style.cssText = 'position:absolute;left:-9999px;top:0;width:2px;height:2px;opacity:0';
  document.body.appendChild(v);
  return v;
}

function huy(v: HTMLVideoElement): void {
  v.pause();
  v.removeAttribute('src');
  v.load();
  v.remove();
}

function choMeta(v: HTMLVideoElement, url: string): Promise<void> {
  return new Promise((res) => {
    const ok = () => res();
    v.addEventListener('loadedmetadata', ok, { once: true });
    v.addEventListener('error', ok, { once: true });
    window.setTimeout(ok, 8000);
    v.src = url;
    v.load();
  });
}

function choSeek(v: HTMLVideoElement, giay: number): Promise<void> {
  return new Promise((res) => {
    const ok = () => res();
    v.addEventListener('seeked', ok, { once: true });
    v.addEventListener('error', ok, { once: true });
    window.setTimeout(ok, 4000);
    v.currentTime = giay;
  });
}

const c = document.createElement('canvas');
c.width = 160; c.height = 90;
const ctx = c.getContext('2d')!;

function vanTay(d: Uint8ClampedArray): string {
  let t = 0; let r = 0;
  for (let i = 0; i < d.length; i += 160) {
    t = (t + d[i] + d[i + 1] * 3 + d[i + 2] * 7) >>> 0;
    r = (Math.imul(r, 31) + t) >>> 0;
  }
  return `${t}:${r}`;
}

/** Vẽ + đọc pixel, TÁCH RIÊNG hai khúc. */
function veVaDoc(v: HTMLVideoElement): { ve: number; doc: number; van: string } {
  const t0 = performance.now();
  try { ctx.drawImage(v, 0, 0, 160, 90); } catch { /* nhiễm bẩn */ }
  const ve = performance.now() - t0;
  const t1 = performance.now();
  let van = 'x';
  try { van = vanTay(ctx.getImageData(0, 0, 160, 90).data); } catch { /* nhiễm bẩn */ }
  const doc = performance.now() - t1;
  return { ve: Number(ve.toFixed(1)), doc: Number(doc.toFixed(1)), van };
}

/* ══ ① ② ③ ④ — GIẢI PHẪU ═══════════════════════════════════════════════════════════════════ */

interface Lat {
  nhanh: string;
  bienThe: string;
  meta: number;
  seek1: number;
  ve1: number;
  doc1: number;
  seek2: number;
  ve2: number;
  doc2: number;
  don: number;
}

/**
 * Một lượt «đời của một phần tử worker»: dựng → nạp nguồn → seek → vẽ → seek → vẽ → huỷ.
 * `doiTruocVe` > 0 ⇒ đợi ngần ấy ms SAU `seeked` rồi mới vẽ (phép tách CHỜ khỏi LÀM).
 */
async function motDoi(n: Nguon, bienThe: string, doiTruocVe: number): Promise<Lat> {
  const v = taoVideo();
  const t0 = performance.now();
  await choMeta(v, n.url);
  const meta = performance.now() - t0;

  const s1 = performance.now();
  await choSeek(v, 2);
  const seek1 = performance.now() - s1;
  if (doiTruocVe > 0) await ngu(doiTruocVe);
  const a = veVaDoc(v);

  const s2 = performance.now();
  await choSeek(v, 6);
  const seek2 = performance.now() - s2;
  const b = veVaDoc(v);

  const d0 = performance.now();
  huy(v);
  const don = performance.now() - d0;
  return {
    nhanh: n.nhanh,
    bienThe,
    meta: Number(meta.toFixed(1)),
    seek1: Number(seek1.toFixed(1)),
    ve1: a.ve,
    doc1: a.doc,
    seek2: Number(seek2.toFixed(1)),
    ve2: b.ve,
    doc2: b.doc,
    don: Number(don.toFixed(1)),
  };
}

/* ══ ⑤ BA CÁCH XẾP VIỆC ════════════════════════════════════════════════════════════════════ */

interface Viec { nguon: Nguon; giay: number }
interface KetCach { ms: number; soKhungKhac: number; soLanNapNguon: number; soLanDungPhanTuMoi: number; kheChanMax: number }

async function cachA(viecs: Viec[], nhuongMs: number): Promise<KetCach> {
  const t0 = performance.now();
  let v: HTMLVideoElement | null = null;
  let url: string | null = null;
  let nap = 0;
  let khe = 0;
  const van = new Set<string>();
  for (const w of viecs) {
    if (!v || url !== w.nguon.url) {
      if (v) huy(v);
      v = taoVideo();
      url = w.nguon.url;
      nap += 1;
      await choMeta(v, w.nguon.url);
    }
    await choSeek(v, w.giay);
    if (nhuongMs > 0) await ngu(nhuongMs);
    const r = veVaDoc(v);
    khe = Math.max(khe, r.ve + r.doc);
    van.add(r.van);
  }
  if (v) huy(v);
  return {
    ms: Math.round(performance.now() - t0), soKhungKhac: van.size,
    soLanNapNguon: nap, soLanDungPhanTuMoi: nap, kheChanMax: Number(khe.toFixed(0)),
  };
}

/** Cách B — mỗi nguồn giữ MỘT phần tử sống suốt lượt. */
async function cachB(viecs: Viec[], nhuongMs: number): Promise<KetCach> {
  const t0 = performance.now();
  const be = new Map<string, HTMLVideoElement>();
  const van = new Set<string>();
  let nap = 0;
  let khe = 0;
  for (const w of viecs) {
    let v = be.get(w.nguon.url);
    if (!v) {
      v = taoVideo();
      be.set(w.nguon.url, v);
      nap += 1;
      await choMeta(v, w.nguon.url);
    }
    await choSeek(v, w.giay);
    if (nhuongMs > 0) await ngu(nhuongMs);
    const r = veVaDoc(v);
    khe = Math.max(khe, r.ve + r.doc);
    van.add(r.van);
  }
  for (const v of be.values()) huy(v);
  return {
    ms: Math.round(performance.now() - t0), soKhungKhac: van.size,
    soLanNapNguon: nap, soLanDungPhanTuMoi: nap, kheChanMax: Number(khe.toFixed(0)),
  };
}

/** Cách C — MỘT phần tử, chỉ đổi THỨ TỰ hàng chờ để mỗi nguồn chỉ nạp một lần. */
async function cachC(viecs: Viec[], nhuongMs: number): Promise<KetCach> {
  const nhom = new Map<string, Viec[]>();
  for (const w of viecs) {
    const bo = nhom.get(w.nguon.url);
    if (bo) bo.push(w); else nhom.set(w.nguon.url, [w]);
  }
  return cachA([...nhom.values()].flat(), nhuongMs);
}

async function chay(): Promise<void> {
  const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  const cauHinh = await core.invoke<{ fixtures?: unknown }>('tu_kiem_cau_hinh');
  const fixtures = (cauHinh.fixtures ?? []) as { nhanh: string; path: string }[];
  const nguon: Nguon[] = fixtures.map((f) => ({
    nhanh: f.nhanh, path: f.path, url: core.convertFileSrc(f.path),
  }));
  if (nguon.length < 3) throw new Error('cần ít nhất 3 nguồn');

  const el = document.getElementById('nhatky')!;
  const ghi = (s: string) => { el.textContent += `\n${s}`; };

  // Làm nóng đĩa: chạm mọi file một lượt để không cách nào được lợi vì bộ đệm hệ điều hành.
  const nong = taoVideo();
  for (const n of nguon) await choMeta(nong, n.url);
  huy(nong);
  await ngu(500);

  /*
   * ① ② ③ ④ — NGƯỠNG NHƯỜNG NHỊP.
   * Câu hỏi: cú đứng ~1 s ở `drawImage` là CHỜ hay LÀM? Nếu là CHỜ thì chỉ cần NHƯỜNG một nhịp
   * cho vòng lặp sự kiện trước khi vẽ là hết — và con số cần biết là: nhường BAO NHIÊU là đủ.
   */
  const lat: Lat[] = [];
  const nhuong = [0, 1, 16, 50, 100, 300];
  for (const ms of nhuong) {
    for (const n of nguon) {
      lat.push(await motDoi(n, `nhuong-${ms}`, ms));
      await ngu(120);
    }
  }
  ghi(`giải phẫu: ${lat.length} lượt`);

  /* ⑤ — bốn cách xếp việc trên CÙNG một danh sách 15 ô, năm nguồn XEN KẼ */
  const viecs: Viec[] = [];
  for (let vong = 0; vong < 3; vong += 1) {
    for (let i = 0; i < nguon.length; i += 1) viecs.push({ nguon: nguon[i], giay: 2 + vong * 4 });
  }

  const NHUONG = 100;
  await ngu(400);
  const a = await cachA(viecs, 0);
  ghi(`A ${a.ms} ms · ${a.soKhungKhac} khung khác`);
  await ngu(500);
  const aP = await cachA(viecs, NHUONG);
  ghi(`A' ${aP.ms} ms · ${aP.soKhungKhac} khung khác`);
  await ngu(500);
  const b = await cachB(viecs, 0);
  ghi(`B ${b.ms} ms · ${b.soKhungKhac} khung khác`);
  await ngu(500);
  const bP = await cachB(viecs, NHUONG);
  ghi(`B' ${bP.ms} ms · ${bP.soKhungKhac} khung khác`);
  await ngu(500);
  const cc = await cachC(viecs, 0);
  ghi(`C ${cc.ms} ms · ${cc.soKhungKhac} khung khác`);
  await ngu(500);
  const ccP = await cachC(viecs, NHUONG);
  ghi(`C' ${ccP.ms} ms · ${ccP.soKhungKhac} khung khác`);

  await core.invoke('tu_kiem_ket_qua', {
    json: JSON.stringify({
      ok: true, soViec: viecs.length, soNguon: nguon.length, nhuongMs: NHUONG,
      soKhungMongDoi: viecs.length, lat, a, aP, b, bP, c: cc, cP: ccP,
    }),
  });
}

chay().catch(async (e) => {
  try {
    const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
    await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify({ ok: false, loi: String(e) }) });
  } catch {
    document.getElementById('nhatky')!.textContent = `HỎNG ${String(e)}`;
  }
});
