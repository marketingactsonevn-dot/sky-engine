/**
 * TRANG ĐO «HOÀ TRỘN: KHUNG XEM ≡ FILE RA» — phía trình duyệt của `check:cut:hoatron` khối E (HM-FC-11).
 *
 * Không phải màn hình sản phẩm: chỉ vite dev phục vụ `do-hoa-tron.html`. Người lái: `verify-hoa-tron.ts`
 * (CDP trần, không puppeteer) — chụp `Page.captureScreenshot` vùng sân khấu rồi so với khung ffmpeg.
 *
 * DỰNG ĐÚNG HÌNH DẠNG SÂN KHẤU CỦA `VideoPlayer`: một phần tử NỀN (ở app là `<video>`/canvas màu; ở đây là
 * canvas mang ĐÚNG byte RGB mà ffmpeg giải mã của khung KHÔNG có lớp — để lệch còn lại là lệch của phép
 * trộn, không phải của bộ giải mã) · canvas lớp phủ · hộp rỗng cho tầng. Vẽ lớp bằng `TangHoaTron` THẬT và
 * cùng trình tự vòng vẽ app (`choLop(hoaTronCua(ov))` → save → globalAlpha → drawImage → restore →
 * `choDuoi()` → `ket()`). Phép trộn do CHÍNH bộ ghép của Chrome làm — thứ app dựa vào.
 */
import { TangHoaTron } from '../../../src/cut/components/tangHoaTron';
import { hoaTronCua } from '../../../src/cut/core/hoaTron';

const san = document.createElement('div');
san.style.cssText = 'position:relative;overflow:hidden;background:#000';
const nen = document.createElement('canvas');
const phu = document.createElement('canvas');
const hop = document.createElement('div');
for (const c of [nen, phu]) c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
hop.style.cssText = 'position:absolute;inset:0;pointer-events:none';
san.append(nen, phu, hop);
document.body.append(san);

const tang = new TangHoaTron(() => hop);
let lop: HTMLImageElement | null = null;

function bytesTu(b64: string): Uint8Array {
  const s = atob(b64);
  const ra = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) ra[i] = s.charCodeAt(i);
  return ra;
}

async function nap(nenRgbB64: string, w: number, h: number, lopPngB64: string): Promise<true> {
  san.style.width = `${w}px`;
  san.style.height = `${h}px`;
  for (const c of [nen, phu]) {
    c.width = w;
    c.height = h;
  }
  const rgb = bytesTu(nenRgbB64);
  const anh = new ImageData(w, h);
  for (let i = 0, j = 0; i < w * h; i += 1, j += 3) {
    anh.data[i * 4] = rgb[j];
    anh.data[i * 4 + 1] = rgb[j + 1];
    anh.data[i * 4 + 2] = rgb[j + 2];
    anh.data[i * 4 + 3] = 255;
  }
  nen.getContext('2d')!.putImageData(anh, 0, 0);
  const img = new Image();
  img.src = `data:image/png;base64,${lopPngB64}`;
  await img.decode();
  lop = img;
  return true;
}

/** MỘT khung của vòng vẽ app cho một lớp ảnh phủ kín khung, chế độ `cheDo` (`'normal'` = Normal). */
function ve(cheDo: string, doMo: number): { soTang: number; tron: string[] } {
  const ctx = phu.getContext('2d')!;
  ctx.clearRect(0, 0, phu.width, phu.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, phu.width, phu.height);
  ctx.clip();
  const khung = { x: 0, y: 0, width: phu.width, height: phu.height };
  tang.batDau(ctx, khung);
  const g = tang.choLop(hoaTronCua({ type: 'image', hoaTron: cheDo }));
  g.save();
  g.globalAlpha = doMo;
  if (lop) g.drawImage(lop, 0, 0, phu.width, phu.height);
  g.restore();
  tang.choDuoi();
  ctx.restore();
  const soTang = tang.soTang;
  tang.ket();
  return { soTang, tron: [...hop.querySelectorAll('canvas')].filter((c) => c.style.display !== 'none').map((c) => c.style.mixBlendMode) };
}

/** Công JS trung bình của một lượt vẽ (ms) — tầng hoà trộn so với Normal trên canvas chính. Đo TỔNG rồi
    chia: đồng hồ của trang headless làm tròn 0,1 ms, trung vị từng lượt ra 0. */
function doCong(cheDo: string, lan: number): number {
  ve(cheDo, 1);
  const t0 = performance.now();
  for (let k = 0; k < lan; k += 1) ve(cheDo, 1);
  return (performance.now() - t0) / lan;
}

/**
 * NHỊP KHUNG của vòng vẽ khi NỀN ĐỔI MỖI KHUNG (như `<video>` đang phát — bộ ghép phải trộn lại cả khung),
 * Normal so với có tầng hoà trộn. Chỉ chạy khi người lái bật `DO_FPS=1` (gate hiệu năng chạy tay, luật 32d).
 * Trả khoảng cách khung trung bình + p95 (ms). Đổi khổ sân khấu — gọi SAU mọi phép so pixel. Số khoá cứng ở
 * 16,67 ms nghĩa là «không rớt khung ở 60 Hz», KHÔNG phải chi phí ghép — nên có đối chứng dương `banMs`.
 */
async function doFps(cheDo: string, soKhung: number, w: number, h: number, banMs = 0): Promise<{ tb: number; p95: number; soKhung: number }> {
  san.style.width = `${w}px`;
  san.style.height = `${h}px`;
  for (const c of [nen, phu]) {
    c.width = w;
    c.height = h;
  }
  const g = nen.getContext('2d')!;
  const moc: number[] = [];
  await new Promise<void>((xong) => {
    let k = 0;
    let truoc = 0;
    const buoc = (t: number) => {
      g.fillStyle = `hsl(${(k * 7) % 360} 60% 45%)`;
      g.fillRect(0, 0, w, h);
      ve(cheDo, 1);
      // Đối chứng dương: `banMs` > 0 giữ luồng chính bận mỗi khung ⇒ phép đo PHẢI thấy khung rớt.
      for (const het = performance.now() + banMs; performance.now() < het; );
      if (truoc) moc.push(t - truoc);
      truoc = t;
      k += 1;
      if (k < soKhung) requestAnimationFrame(buoc);
      else xong();
    };
    requestAnimationFrame(buoc);
  });
  moc.sort((a, b) => a - b);
  return { tb: moc.reduce((a, b) => a + b, 0) / moc.length, p95: moc[Math.floor(moc.length * 0.95)], soKhung: moc.length };
}

const hopSan = () => {
  const r = san.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
};

/** Chờ Chrome ghép xong hai khung — ảnh chụp phải là khung ĐÃ trộn. */
const choGhep = () => new Promise<true>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true))));

(window as unknown as { BHT: unknown }).BHT = { nap, ve, doCong, doFps, hopSan, choGhep };
