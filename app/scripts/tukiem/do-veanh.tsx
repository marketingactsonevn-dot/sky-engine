/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * MŨI SỬA-1 · «CÚ VẼ ĐẦU TỐN MỘT GIÂY VÌ CÁI GÌ» — trang đo, chạy trong WKWebView THẬT (09/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * BA MŨI ĐO TRƯỚC ĐỀU DỪNG Ở CÙNG MỘT CON SỐ và không mũi nào bóc nó ra: cú `drawImage` ĐẦU TIÊN
 * trên một phần tử `<video>` vừa dựng tốn ~1000 ms (`chay-do-mat.mjs`, cột «drawImage+getImageData»:
 * 1006 · 1001 · 1001 · 1001 · 1002 cho năm nguồn khổ khác hẳn nhau — 4K, 1080p ngang, 1080p dọc,
 * 720p, 1080p).
 *
 * ĐỌC KỸ NĂM SỐ ẤY: chúng BẰNG NHAU tới từng mili-giây trên các khổ chênh nhau chín lần số pixel.
 * Một phép GIẢI MÃ không bao giờ cho hình dạng ấy — một cái ĐỒNG HỒ CHỜ thì có. Nên câu hỏi của
 * trang này không phải «làm sao giải mã nhanh hơn» mà «ai đang chờ ai, và chờ được hoá đơn nào».
 *
 * NĂM CÁNH TAY, mỗi cánh trả lời đúng một câu:
 *   A0 «hiện nay»       — phần tử mới · chờ `seeked` · vẽ NGAY. Đây là đường mã đang chạy, và nó
 *                         cũng là ĐỐI CHỨNG DƯƠNG: ra dưới 200 ms ⇒ máy đo không dựng lại được
 *                         hiện tượng ⇒ vứt cả lượt, đừng sửa gì.
 *   A1 «nhường tác vụ»  — như A0, chèn `setTimeout(0)` giữa `seeked` và cú vẽ. Trả lời: cái giá kia
 *                         có phải là thứ NHƯỜNG MỘT NHỊP là xong không.
 *   A2 «nhường 2 khung» — như A0, chèn hai `requestAnimationFrame`. Đắt hơn A1 (2 × 16 ms) nhưng
 *                         chờ đúng nhịp compositor; nếu A1 không đủ mà A2 đủ thì cái phải chờ là
 *                         COMPOSITOR chứ không phải hàng tác vụ.
 *   A3 «chờ đủ dữ liệu» — chờ `readyState >= HAVE_CURRENT_DATA` (sự kiện `loadeddata`) TRƯỚC khi
 *                         seek. Trả lời: có phải phần tử chưa có khung nào để đưa không.
 *   A4 «dùng lại phần tử» — MỘT phần tử sống suốt lượt, chỉ đổi `src`. Trả lời câu quan trọng nhất
 *                         cho bản sửa: cái giá ấy tính theo PHẦN TỬ hay theo NGUỒN? Theo phần tử ⇒
 *                         giữ phần tử là xong; theo nguồn ⇒ giữ phần tử không cứu được gì.
 *
 * VÌ SAO XOAY VÒNG THỨ TỰ CÁNH TAY THEO NGUỒN: lượt đọc file ĐẦU TIÊN của một nguồn còn phải qua
 * cache đĩa của hệ điều hành. Nếu A0 luôn đi đầu thì A0 luôn gánh lượt lạnh ấy và bảng sẽ nói dối
 * đúng theo chiều ta muốn nghe. Nguồn thứ i bắt đầu từ cánh tay thứ i.
 *
 * TÁCH `drawImage` KHỎI `getImageData`: hai lời gọi, hai đồng hồ. Mũi DO-3 gộp chúng làm một nên
 * không ai biết cái giá nằm ở cú vẽ hay ở cú đọc ngược pixel — mà hai thứ ấy sửa bằng hai cách
 * khác hẳn nhau.
 *
 * ⚠ This page imports NOTHING from `thumbnailService` (§C-47 of `docs/BAY-FAST-CUT.md`): it builds a
 * bare `<video>` exactly as `taoWorker` does. If the service changes, these numbers still describe WebKit.
 */

const nhatKy: string[] = [];
const oNhatKy = document.getElementById('nhatky')!;
function ghi(d: string): void {
  nhatKy.push(d);
  oNhatKy.textContent = nhatKy.join('\n');
}

const ngu = (ms: number): Promise<void> => new Promise((r) => { window.setTimeout(r, ms); });
const khung = (): Promise<void> => new Promise((r) => { window.requestAnimationFrame(() => r()); });

interface Nguon { nhanh: string; path: string; url: string; tiLe: number }

/** Một lượt đo: một cánh tay × một nguồn. */
interface Luot {
  canhTay: string;
  nguon: string;
  /** ms từ lúc gán `src` tới `loadedmetadata`. */
  meta: number;
  /** ms CHỜ THÊM từ `loadedmetadata` tới `readyState >= HAVE_CURRENT_DATA` (0 nếu cánh tay không chờ). */
  duLieu: number;
  /** ms từ lúc gán `currentTime` tới `seeked`. */
  seek: number;
  /** ms của riêng cú `nhuong` (0 với A0). */
  nhuong: number;
  /** ms của riêng `ctx.drawImage`. */
  ve: number;
  /** ms của riêng `ctx.getImageData`. */
  doc: number;
  /** `readyState` ngay trước cú vẽ — 4 = HAVE_ENOUGH_DATA. */
  sanSang: number;
  /** Cú vẽ THỨ HAI trên cùng phần tử ấy, cùng cách nhường — để thấy giá «lúc đã nóng». */
  veLan2: number;
}

function taoPhanTu(): HTMLVideoElement {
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

function choSuKien(v: HTMLVideoElement, ten: string, han = 8000): Promise<void> {
  return new Promise((res) => {
    const ok = () => { window.clearTimeout(h); res(); };
    const h = window.setTimeout(ok, han);
    v.addEventListener(ten, ok, { once: true });
    v.addEventListener('error', ok, { once: true });
  });
}

const CANH_TAY = ['A0-hiennay', 'A1-nhuong-tacvu', 'A2-nhuong-2khung', 'A3-cho-du-lieu',
  'A4-dung-lai', 'A5-du-lieu-auto'] as const;

async function motLuot(
  canhTay: string,
  n: Nguon,
  ctx: CanvasRenderingContext2D,
  dungLai: HTMLVideoElement | null,
): Promise<{ luot: Luot; giuLai: HTMLVideoElement | null }> {
  const v = dungLai ?? taoPhanTu();
  if (canhTay === 'A5-du-lieu-auto') v.preload = 'auto';
  const t0 = performance.now();
  const cho = choSuKien(v, 'loadedmetadata');
  v.src = n.url;
  v.load();
  await cho;
  const meta = performance.now() - t0;

  /* CHỜ ĐỦ DỮ LIỆU — và BẤM GIỜ chính cú chờ ấy. Không bấm giờ thì cái giá 1 giây chỉ đơn giản
     dọn từ cột này sang cột khác mà bảng vẫn đẹp; đó đúng là kiểu tự lừa mà mũi này sinh ra để
     tránh. Số `duLieu` phải được đọc CÙNG cột với `ve` của A0. */
  const tdl = performance.now();
  if ((canhTay === 'A3-cho-du-lieu' || canhTay === 'A5-du-lieu-auto')
    && v.readyState < 2) {
    await choSuKien(v, 'loadeddata', 4000);
  }
  const duLieu = performance.now() - tdl;

  const ts = performance.now();
  const choSeek = choSuKien(v, 'seeked', 4000);
  v.currentTime = 2;
  await choSeek;
  const seek = performance.now() - ts;

  const tn = performance.now();
  if (canhTay === 'A1-nhuong-tacvu') await ngu(0);
  if (canhTay === 'A2-nhuong-2khung') { await khung(); await khung(); }
  const nhuong = performance.now() - tn;

  const sanSang = v.readyState;
  const tv = performance.now();
  try { ctx.drawImage(v, 0, 0, 160, 90); } catch { /* nhiễm bẩn — không đổi kết luận thời gian */ }
  const ve = performance.now() - tv;
  const td = performance.now();
  try { ctx.getImageData(0, 0, 160, 90); } catch { /* như trên */ }
  const doc = performance.now() - td;

  /* Cú vẽ thứ hai: cùng phần tử, một cú seek nữa, cùng cách nhường. Số này nói «lúc nóng thì bao
     nhiêu» và nó là đối chứng NGƯỢC của chính lượt vừa đo — hai số cách nhau một bậc mười thì
     cái đắt kia đúng là cái LẦN ĐẦU, không phải cái nguồn hay cái khổ. */
  const choSeek2 = choSuKien(v, 'seeked', 4000);
  v.currentTime = 5;
  await choSeek2;
  if (canhTay === 'A1-nhuong-tacvu') await ngu(0);
  if (canhTay === 'A2-nhuong-2khung') { await khung(); await khung(); }
  const tv2 = performance.now();
  try { ctx.drawImage(v, 0, 0, 160, 90); } catch { /* như trên */ }
  const veLan2 = performance.now() - tv2;

  const so = (x: number) => Number(x.toFixed(1));
  const luot: Luot = {
    canhTay,
    nguon: n.nhanh,
    meta: so(meta),
    duLieu: so(duLieu),
    seek: so(seek),
    nhuong: so(nhuong),
    ve: so(ve),
    doc: so(doc),
    sanSang,
    veLan2: so(veLan2),
  };
  if (canhTay === 'A4-dung-lai') return { luot, giuLai: v };
  huy(v);
  return { luot, giuLai: null };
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

  const c = document.createElement('canvas');
  c.width = 160; c.height = 90;
  const ctx = c.getContext('2d')!;

  const luot: Luot[] = [];
  let giuA4: HTMLVideoElement | null = null;
  for (let i = 0; i < nguon.length; i += 1) {
    for (let k = 0; k < CANH_TAY.length; k += 1) {
      // Xoay vòng: nguồn thứ i bắt đầu từ cánh tay thứ i — xem chú thích đầu file.
      const canhTay = CANH_TAY[(i + k) % CANH_TAY.length];
      const r = await motLuot(canhTay, nguon[i], ctx, canhTay === 'A4-dung-lai' ? giuA4 : null);
      if (canhTay === 'A4-dung-lai') giuA4 = r.giuLai;
      luot.push(r.luot);
      ghi(`${canhTay.padEnd(18)} ${r.luot.nguon.padEnd(8)} meta ${r.luot.meta} · dữ liệu ${r.luot.duLieu} · seek ${r.luot.seek}`
        + ` · nhường ${r.luot.nhuong} · VẼ ${r.luot.ve} · đọc ${r.luot.doc} · rs ${r.luot.sanSang}`
        + ` · vẽ lần 2 ${r.luot.veLan2}`);
      await ngu(120);
    }
  }
  if (giuA4) huy(giuA4);

  const kq = {
    ok: true,
    moiTruong: {
      ban: cauHinh.ban, release: cauHinh.release, hien: document.visibilityState,
      man: `${window.innerWidth}×${window.innerHeight}`, dpr: window.devicePixelRatio,
      ua: navigator.userAgent,
    },
    luot,
    nhatKy,
  };
  await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
}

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
