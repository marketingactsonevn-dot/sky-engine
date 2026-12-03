/**
 * GATE «MÀN HÌNH KHÔNG ĐƯỢC NÓI DỐI VỀ FILE SẮP GHI» — hộp thoại Xuất, hai lời khai (12/09).
 *
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-uoc-dungluong.ts
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HAI BỆNH, CẢ HAI ĐỀU ĐÃ DỰNG LẠI BẰNG TAY TRƯỚC KHI VÁ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * A. DÒNG BYTE KHÔNG BIẾT GÌ VỀ PHÓNG TO (C12). `perFileBytes` gọi `estimateBytes(outMp, …)`
 *    với `outMp` là megapixel SAU khi kẹp theo cạnh dài — KHÔNG nhân hệ số phóng to, trong khi
 *    `upscaleLine` ngay dưới in đúng `outMp * k * k` MP. Hai dòng cạnh nhau, một dòng nói về
 *    file sẽ ghi, một dòng nói về một file không tồn tại.
 *    DỰNG LẠI (engine thật, `pipeline.render_file`, maxLongEdge 1024, trọng số Real-ESRGAN
 *    thật): không phóng to → 683×1024 = 0,70 MP · 0,28 MB; ×2 → 1366×2048 = 2,80 MP · 0,78 MB.
 *    Công thức hộp thoại cho CẢ HAI ca đều ra ≈0,7 MP · ≈0,15 MB — đứng yên khi bật ×2.
 *    Chi phí đi theo DIỆN TÍCH nên ×4 là ~16 lần; với lô 300 ảnh đó là chênh lệch giữa «3 GB»
 *    và «~48 GB» — đủ để đầy ổ giao khách giữa một lô đã chạy hàng giờ.
 *
 * B. HỘP THOẠI HỨA EXIF CHO MỘT ĐỊNH DẠNG KHÔNG CHỞ EXIF (C10). Hàng «Thông tin máy ảnh trong
 *    file» chỉ bị cổng bởi cờ engine `exifOut`, KHÔNG bởi định dạng; chọn TIFF vẫn thấy ba nấc
 *    và vẫn đọc được «Nguyên văn — chép cả khối EXIF của ảnh gốc, kể cả số seri thân máy».
 *    DỰNG LẠI (engine thật, cùng ảnh nguồn Canon R5m2, cùng lời gọi `render_file`, ba định
 *    dạng — bảng này LÀ đối chứng dương, vì hai định dạng kia chở đủ):
 *        jpg copy 30 920 B · jpg sach 800 B · png copy 30 920 B · png sach 800 B
 *        tif copy **0 B** · tif sach **0 B**   (DateTime None · Make None ở cả hai nấc)
 *    Nguyên nhân nằm ở `pipeline._ghi_file_xuat`: nhánh `fmt == "tif"` ghi xong rồi RA VỀ
 *    trước cả dòng `exif = _exif_nguon(...)`. Hại theo cả hai chiều — người chọn «Nguyên văn»
 *    mất ngày chụp mà không biết, người chọn «Sạch»/«Câm» tưởng vừa bịt một lỗ rò.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐỎ ĐƯỢC (đối chứng đỏ — chạy lại để chắc bàn đo không mù)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   · trả `perFileBytes` về `estimateBytes(outMp, …)` (bỏ `upK`)         ⇒ UD-3, UD-4 đỏ
 *   · trả cổng hàng EXIF về `{exifOutOk ? (` (bỏ vế `active.format`)     ⇒ UD-6a, UD-6b đỏ
 * Đã chạy thật 12/09: lật cả hai ⇒ **4 đỏ / 5 xanh**, lật lại ⇒ 9 xanh.
 * Và hai phép ĐỐI CHỨNG DƯƠNG trong chính bộ này (UD-5 jpg, UD-7 png) phải XANH ở cả hai lần:
 * chúng chứng minh gate đang thật sự nhìn thấy hàng EXIF chứ không đơn giản là không tìm ra gì.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CÁI GATE NÀY CỐ Ý KHÔNG CANH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐỘ CHÍNH XÁC TUYỆT ĐỐI của `estimateBytes` (C11). Bàn đo thật
 * (`engine/bench/do_uoc_dung_luong.py`, 6 ảnh × 5 ca, xuất file THẬT rồi `stat`) cho thấy hằng
 * số hôm nay lệch có hệ thống — PNG ước THỪA 145…303 %, JPEG q95 mặc định (4:4:4) lệch
 * −19,7…+23,5 %. Sửa hằng số là sửa `app/src/lib/designRender.ts`, KHÔNG thuộc gói này; số đo
 * và bản vá đề nghị đã bàn giao kèm. Khi hằng số được sửa thì ngưỡng ở đây mới siết được từ
 * «tỉ lệ k²» sang «khớp file thật ±x %» — bảng JSON của bàn đo chính là đầu vào sẵn có.
 */
import { moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(Date.now()), 0);
g.window.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;
class RO { observe(): void {} unobserve(): void {} disconnect(): void {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;
class IO { observe(): void {} unobserve(): void {} disconnect(): void {} }
g.window.IntersectionObserver = IO; g.IntersectionObserver = IO;
g.window.scrollTo = () => {};
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;
g.URL.createObjectURL = () => 'blob:uocdungluong';
g.URL.revokeObjectURL = () => {};

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
};

/* ── ENGINE GIẢ ────────────────────────────────────────────────────────────────────────────
   Khai ĐỦ cờ mà hộp thoại hỏi (`tiff16`, `exifOut`, `upscale`…) — thiếu một cờ là một hàng
   biến mất và gate sẽ «xanh» vì lý do sai. `GET /upscale` khai cả hai tỉ lệ, nếu không hộp
   thoại tự hạ `upscale` về «Không» ngay lúc mở và ca ×2/×4 không bao giờ dựng được. */
const traLoi = (data: unknown) => ({
  ok: true, status: 200, statusText: 'OK',
  headers: { get: () => 'application/json' },
  json: async () => data,
  text: async () => JSON.stringify(data),
  arrayBuffer: async () => new ArrayBuffer(0),
  blob: async () => ({ size: 0, type: 'image/jpeg' }),
  body: null,
  url: 'http://engine',
});

g.fetch = async (url: string) => {
  const u = String(url);
  if (u.includes('/health')) {
    return traLoi({
      ok: true, version: '4.0.0', missing: [],
      features: ['tiff16', 'outName', 'exifOut', 'canvas', 'collage', 'jpegChroma', 'kenhXuat', 'upscale'],
    });
  }
  if (u.includes('/upscale')) return traLoi({ sanSang: true, tyLe: [2, 4], kho: '', thieu: [] });
  return traLoi({});
};
g.window.fetch = g.fetch;

const nghi = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Byte từ một chuỗi kiểu `≈4.4 MB` — `formatBytes` in 1 chữ số thập phân dưới 100. */
function docByte(chuoi: string): number | null {
  const m = /([\d.]+)\s*(B|KB|MB|GB|TB)\b/.exec(chuoi);
  if (!m) return null;
  const he: Record<string, number> = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 };
  return Number(m[1]) * (he[m[2]!] ?? 1);
}

export async function main(): Promise<void> {
  console.log('\n═══ DÒNG DUNG LƯỢNG VÀ HÀNG EXIF CỦA HỘP THOẠI XUẤT (C10 · C12)\n');

  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { ExportDialog } = await import('../../src/components/ExportDialog');
  const { translate, getLang } = await import('../../src/lib/i18n');
  const t = (s: string): string => translate(getLang(), s);

  /* Một ảnh THƯỜNG 44,76 MP (8192×5464 — đúng khổ ảnh demo của kho, và đúng khổ mà bàn đo
     engine vừa xuất thật). `size: 'medium'` ⇒ cạnh dài 2560 ⇒ `outMp` 4,37 MP: chọn mốc này
     để con số MB đủ lớn cho một chữ số thập phân vẫn phân biệt được tỉ lệ 4× và 16×. */
  const anh = { id: 'p1', path: '/tmp/a.jpg', name: 'a.jpg', mp: 44.76 } as never;

  const mo = async (root: any, settings: Record<string, unknown>): Promise<void> => {
    await act(async () => {
      root.render(React.createElement(ExportDialog, {
        open: true,
        onClose: () => {},
        photos: [anh],
        settings: { format: 'jpg', quality: 95, suffix: '_retouched', size: 'medium', ...settings },
        onSettingsChange: () => {},
      } as never));
    });
    await act(async () => { await nghi(30); });   // để hai effect cờ engine chạy xong
  };
  /* Hộp đi qua `DialogShell` và vỏ ấy `createPortal` lên `document.body`, nên `host` rỗng. */
  const goc = (host: HTMLElement): HTMLElement =>
    (win.document.body.querySelector('[role="dialog"][aria-modal="true"]') as HTMLElement | null) ?? host;
  /* MỌI CHỮ NGƯỜI DÙNG ĐỌC ĐƯỢC, không chỉ `textContent`: câu hứa «chép cả khối EXIF…» sống
     trong `info`/`title` của `SettingRow`, tức một thuộc tính — bản đầu của gate này chỉ đọc
     textContent nên phép UD-6b XANH cả khi hàng vẫn còn (bắt được lúc chạy đối chứng đỏ). */
  const chuDoc = (host: HTMLElement): string => {
    const r = goc(host);
    const thuoc = [...r.querySelectorAll('*')]
      .flatMap((el) => ['title', 'aria-label', 'aria-description'].map((a) => el.getAttribute(a) ?? ''));
    return [r.textContent ?? '', ...thuoc].join(' ␟ ');
  };

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);

  /* ── A. PHÓNG TO PHẢI ĐI VÀO DÒNG BYTE (C12) ─────────────────────────────────────────── */
  const byteCuaCa = async (settings: Record<string, unknown>): Promise<{ anh: number | null; lo: number | null }> => {
    await mo(root, settings);
    const chu = (goc(host).textContent ?? '');
    const moiAnh = new RegExp(`≈\\s*([\\d.]+\\s*(?:B|KB|MB|GB|TB))/${t('photo')}`).exec(chu);
    /* Dòng chân lô: `≈ <byte>` đứng sau định dạng/khổ. Lấy con số ≈ CUỐI cùng không kèm
       `/ảnh` — hai dòng dùng CHUNG `perFileBytes`, nên một cú sửa phải kéo cả hai. */
    const tatCa = [...chu.matchAll(/≈\s*([\d.]+\s*(?:B|KB|MB|GB|TB))/g)].map((m) => m[1]!);
    const lo = tatCa.length > 0 ? docByte(tatCa[tatCa.length - 1]!) : null;
    return { anh: moiAnh ? docByte(moiAnh[1]!) : null, lo };
  };

  const goc1 = await byteCuaCa({});
  const x2 = await byteCuaCa({ upscale: 2 });
  const x4 = await byteCuaCa({ upscale: 4 });

  check('UD-1 lô không phóng to CÓ in một con số byte mỗi ảnh (nền của mọi phép dưới)',
    goc1.anh !== null && goc1.anh > 0, `${goc1.anh}`);
  check('UD-2 dòng chân lô cũng in byte (cùng `perFileBytes`, một cú sửa phải kéo cả hai)',
    goc1.lo !== null && goc1.lo > 0, `${goc1.lo}`);
  /* TRẦN 0.15 → 0.05 và 0.6 → 0.20 (12/09, mũi R3a). Hai ngưỡng cũ được đặt rộng lúc chưa ai
     chạy thử; chạy thật thì tỉ lệ ra 4.00× và 16.10× — con số 16.10 lệch khỏi 16 là do chuỗi
     `≈X MB` chỉ in MỘT chữ số thập phân, không phải do công thức. Đầu vào của gate cố định nên
     hai số này tất định; trần mới vẫn chừa gấp 2-3 lần phần dư rounding ấy, mà bắt được một cú
     hồi quy nhỏ hơn nhiều so với trần cũ. Trần chỉ được HẠ. */
  check('UD-3 bật ×2 ⇒ byte mỗi ảnh nhân ≈4 (chi phí theo DIỆN TÍCH, k²)',
    goc1.anh !== null && x2.anh !== null && Math.abs(x2.anh / goc1.anh - 4) <= 0.05,
    `${(x2.anh! / goc1.anh!).toFixed(2)}×`);
  check('UD-4 bật ×4 ⇒ byte mỗi ảnh nhân ≈16',
    goc1.anh !== null && x4.anh !== null && Math.abs(x4.anh / goc1.anh - 16) <= 0.20,
    `${(x4.anh! / goc1.anh!).toFixed(2)}×`);

  /* ── B. HÀNG EXIF NÓI ĐÚNG ĐỊNH DẠNG (C10) ───────────────────────────────────────────── */
  const nhanExif = t('Camera info in the file');
  const hua = t('Copies the whole EXIF block of the source photo — camera serial number included.');
  const cauEngineCu = t('This engine build copies the full EXIF of the source photo, camera serial number included. Restart the engine to be able to drop it.');

  await mo(root, { format: 'jpg' });
  const chuJpg = chuDoc(host);
  check('UD-5 ĐỐI CHỨNG DƯƠNG — JPG (chở EXIF thật: đo 30 920 B) VẪN có hàng «Thông tin máy ảnh»',
    chuJpg.includes(nhanExif));

  await mo(root, { format: 'tiff' });
  const chuTiff = chuDoc(host);
  check('UD-6a TIFF (đo 0 B EXIF) KHÔNG còn hàng «Thông tin máy ảnh»', !chuTiff.includes(nhanExif));
  check('UD-6b TIFF KHÔNG còn câu hứa «chép cả khối EXIF», kể cả nhánh engine cũ',
    !chuTiff.includes(hua) && !chuTiff.includes(cauEngineCu));

  await mo(root, { format: 'png' });
  const chuPng = chuDoc(host);
  check('UD-7 ĐỐI CHỨNG DƯƠNG — PNG (đo 30 920 B) vẫn có hàng ấy: gate chỉ gỡ ĐÚNG một định dạng',
    chuPng.includes(nhanExif));

  /* ── C. KHÔNG BỊA SỐ KHI KHÔNG BIẾT MEGAPIXEL ────────────────────────────────────────── */
  await act(async () => {
    root.render(React.createElement(ExportDialog, {
      open: true, onClose: () => {},
      photos: [{ id: 'p2', path: '/tmp/b.jpg', name: 'b.jpg' } as never],
      settings: { format: 'jpg', quality: 95, suffix: '_retouched', size: 'medium', upscale: 4 },
      onSettingsChange: () => {},
    } as never));
  });
  await act(async () => { await nghi(30); });
  const chuThieu = chuDoc(host);
  check('UD-8 ĐỐI CHỨNG ÂM — ảnh không khai megapixel ⇒ KHÔNG in byte mỗi ảnh (không bịa)',
    !new RegExp(`≈\\s*[\\d.]+\\s*(?:B|KB|MB|GB|TB)/${t('photo')}`).test(chuThieu));

  /* ── D. CON SỐ PHẢI TỰ KHAI LÀ MỘT ƯỚC LƯỢNG (12/09, mũi R3a) ────────────────────────────
     Bàn đo `engine/bench/do_uoc_dung_luong.py` chạy 72 lần xuất THẬT (8 ảnh × 3 khổ × 3 định
     dạng, 12/09) cho thấy sai số của `estimateBytes` phụ thuộc CẢ khổ LẪN nội dung ảnh: cùng
     một khổ, cùng một định dạng, tám ảnh chân dung khác nhau trải ±20 % quanh trung bình. Một
     hằng MB/MP không bao giờ chữa được phần ±20 % ấy — nó là mật độ chi tiết của từng tấm.
     ⇒ Dấu «≈» KHÔNG phải trang trí, nó là phần đúng nhất của câu. Gate này khoá nó lại để một
     lượt «làm đẹp số liệu» sau này không lặng lẽ biến ước lượng thành lời hứa. */
  await mo(root, { format: 'jpg' });
  const chuUoc = (goc(host).textContent ?? '');
  check('UD-9 mọi con số dung lượng đều mang dấu «≈» — màn hình tự khai đang ƯỚC, không hứa',
    /≈\s*[\d.]+\s*(?:B|KB|MB|GB|TB)/.test(chuUoc)
      && !/(?<![≈~])\s\d+(?:\.\d+)?\s*MB\/(?:ảnh|photo)/.test(chuUoc),
    `${[...chuUoc.matchAll(/≈\s*[\d.]+\s*(?:B|KB|MB|GB|TB)/g)].length} con số có dấu ≈`);

  /* ── E. CANVAS THIẾT KẾ CŨNG PHẢI CÓ ƯỚC LƯỢNG DUNG LƯỢNG NÉN ──────────────────────────── */
  const canvasPhoto = {
    id: 'canvas:1',
    path: '',
    name: 'poster',
    canvas: { canvas: { w: 2000, h: 3000, background: { type: 'solid', color: '#ffffff' } } },
  } as never;
  const docCanvasBytes = async (format: 'jpg' | 'png'): Promise<number[]> => {
    await act(async () => {
      root.render(React.createElement(ExportDialog, {
        open: true,
        onClose: () => {},
        photos: [canvasPhoto],
        settings: { format, quality: 95, suffix: '_retouched', size: 'medium' },
        onSettingsChange: () => {},
      } as never));
    });
    await act(async () => { await nghi(30); });
    const chu = goc(host).textContent ?? '';
    return [...chu.matchAll(/≈\s*([\d.]+\s*(?:B|KB|MB|GB|TB))/g)]
      .map((m) => docByte(m[1]!))
      .filter((v): v is number => v !== null);
  };
  const canvasJpg = await docCanvasBytes('jpg');
  const canvasPng = await docCanvasBytes('png');
  check('UD-10a lô thuần canvas Thiết kế hiện ước lượng byte nén ở cả dòng Khổ lẫn dòng chân',
    canvasJpg.length >= 2 && canvasJpg[0]! > 0 && canvasJpg[canvasJpg.length - 1]! === canvasJpg[0],
    `${canvasJpg.join(' / ')}`);
  check('UD-10b đổi canvas từ JPG sang PNG làm tăng ước lượng dung lượng tương ứng',
    canvasPng.length >= 2 && canvasPng[0]! > canvasJpg[0]!,
    `jpg=${canvasJpg[0]} · png=${canvasPng[0]}`);

  await act(async () => { root.unmount(); });
  console.log(`\n${failed === 0 ? '✅' : '❌'} ${passed} xanh · ${failed} đỏ\n`);
  if (failed > 0) process.exitCode = 1;
}
