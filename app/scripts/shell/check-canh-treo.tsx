/**
 * GATE CANH VIỆC TREO — `npm run check:canhtreo` (HM-AI-10 + HM-KT-09).
 *
 *   npx tsx scripts/shell/check-canh-treo.tsx            # cả bốn phần
 *   SKY_CANH_BO_CARGO=1 npx tsx scripts/shell/check-canh-treo.tsx   # bỏ phần D (máy không có cargo)
 *
 * Rust (`src-tauri/src/giamsat.rs`) canh khoảng im giữa hai dòng tiến độ theo NGƯỠNG CỦA PHA và phát
 * `canh-treo` khi mức đổi; `lib/canhTreo.ts` gắn cảnh báo lên đúng ô chip (`lib/tienTrinhNen.ts`);
 * `ChipTienTrinhNen` vẽ «Có vẻ đứng» và hỏi Boss. Gate canh bốn lời hứa:
 *
 *   A. HỢP ĐỒNG HAI TẦNG (quét nguồn) — mọi `giamsat::theo("<loại>"…)` trong mã Rust sản phẩm có một
 *      dòng trong `khoaChoCanh`, và khoá ô mà dòng ấy trả về đúng là khoá người ghi của nguồn đặt.
 *      Tên kênh, bốn chữ mức, bảy trường sự kiện trùng hai bên. Đối chứng âm cho máy quét.
 *   B. SỔ — `datCanh` chỉ ăn trên ô ĐANG CHẠY; việc bị cảnh báo thắng cờ ẩn và `anTrongWorkspace`;
 *      lô mới / kết thúc xoá cảnh báo; mức `ok`/`hoan` gỡ cảnh báo; loại lạ không đụng gì.
 *   C. CHIP (jsdom, `__TAURI_INTERNALS__` giả) — amber + tam giác + nhãn cảnh báo; bấm chip MỞ Ô
 *      HỎI chứ không nhảy workspace; KHÔNG một lệnh huỷ nào đi ra trước cú bấm «Huỷ việc» (32c);
 *      «Vẫn chạy bình thường» gửi đúng `canh_hoan {loai, viec}` và gỡ cảnh báo ngay; «Mở» đi đường
 *      cửa có canh như chip thường; ô hỏi tự đóng khi cảnh báo hết.
 *   D. RUST — `cargo test --lib giamsat::` (bảng hàm thuần, xét theo thời gian truyền vào, hoãn có
 *      trần, ĐỐI CHỨNG DƯƠNG SIGSTOP một tiến trình thật ⇒ nghi/nặng đúng hạn, SIGCONT ⇒ ok; ĐỐI
 *      CHỨNG ÂM in đều 3 s ⇒ 0 sự kiện; sổ rỗng ngủ rồi thức lại).
 *
 * KHÔNG canh hình dạng (jsdom không chạy layout — §I-bis mục 16 của BAY-FAST-CUT).
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type * as ReactNS from 'react';
import { bamTrai, moMoiTruong } from '../cut/dom-that';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const hong: string[] = [];
let dem = 0;
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(ten);
}
const cho = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const bocChuThichTs = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const docTs = (p: string) => bocChuThichTs(readFileSync(join(APP, p), 'utf8'));

/** Mã Rust SẢN PHẨM: bỏ chú thích `//` và mọi khối `#[cfg(test)] mod … { }`. */
function rustSanPham(src: string): string {
  let s = src.replace(/\/\/[^\n]*/g, '');
  for (;;) {
    const m = /#\[cfg\((?:all\()?test\b[^\]]*\]\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+\w+\s*\{/.exec(s);
    if (!m) break;
    let k = m.index + m[0].length;
    for (let sau = 1; sau > 0 && k < s.length; k += 1) sau += s[k] === '{' ? 1 : s[k] === '}' ? -1 : 0;
    s = s.slice(0, m.index) + s.slice(k);
  }
  return s;
}

/** Mọi cặp (loại, việc-literal-hoặc-null) mà mã Rust đưa vào sổ canh. */
function loaiTrongRust(src: string): { loai: string; viec: string | null }[] {
  const ra: { loai: string; viec: string | null }[] = [];
  for (const m of src.matchAll(/\bgiamsat::theo\(\s*(?:"([a-z0-9-]+)"|([a-z_]+))\s*,\s*(?:"([^"]*)"|[^,]+),/g)) {
    ra.push({ loai: m[1] ?? `<biến ${m[2]}>`, viec: m[3] ?? null });
  }
  return ra;
}

function tepRust(): string[] {
  const goc = join(APP, 'src-tauri', 'src');
  const tep: string[] = [];
  const di = (d: string): void => {
    for (const ten of readdirSync(d)) {
      const p = join(d, ten);
      if (statSync(p).isDirectory()) di(p);
      else if (ten.endsWith('.rs')) tep.push(p);
    }
  };
  di(goc);
  return tep;
}

async function main(): Promise<void> {
  const { win } = moMoiTruong();
  const daGoi: { cmd: string; args: any }[] = [];
  win.__TAURI_INTERNALS__ = {
    invoke: async (cmd: string, args: any) => {
      daGoi.push({ cmd, args });
      if (cmd === 'canh_hoan') return true;
      if (cmd === 'canh_hien_tai') return [];
      throw new Error(`lệnh lạ trong gate: ${cmd}`);
    },
    transformCallback: () => 0,
  };
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: APP, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
  });
  try {
    const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
    i18n.setLang('en');
    const So = await vite.ssrLoadModule('/src/lib/tienTrinhNen.ts');
    const Canh = await vite.ssrLoadModule('/src/lib/canhTreo.ts');
    const { ChipTienTrinhNen } = await vite.ssrLoadModule('/src/components/ChipTienTrinhNen.tsx');

    /* ═══ A. HỢP ĐỒNG HAI TẦNG ═════════════════════════════════════════════════════════════ */
    console.log('=== A. Hợp đồng Rust ↔ TS ===');
    const theo: { tep: string; loai: string; viec: string | null }[] = [];
    for (const p of tepRust()) {
      for (const x of loaiTrongRust(rustSanPham(readFileSync(p, 'utf8')))) theo.push({ tep: p.split('/src/').pop()!, ...x });
    }
    /* Loại đặt qua BIẾN (phude.rs: một hàm cho cả nghe lẫn tải model) được giải bằng một mẫu đọc
       ĐÚNG câu chọn loại ở file ấy; file nào khác đặt loại qua biến mà không có mẫu giải ⇒ đỏ. */
    const phude = rustSanPham(readFileSync(join(APP, 'src-tauri/src/phude.rs'), 'utf8'));
    const giaiBien: Record<string, string[] | null> = {
      'src-tauri/phude.rs': /if viec == "nghe" \{ \("phude", "nghe"\) \} else \{ \("model", "tai"\) \}/.test(phude) ? ['phude', 'model'] : null,
    };
    const sanPham = theo.filter((x) => !x.tep.endsWith('giamsat.rs'));
    const loaiRust = new Set<string>();
    for (const x of sanPham) {
      if (!x.loai.startsWith('<biến')) { loaiRust.add(x.loai); continue; }
      const khoa = Object.keys(giaiBien).find((k) => x.tep.endsWith(k.split('/').pop()!));
      const giai = khoa ? giaiBien[khoa] : null;
      check(`${x.tep}: loại đặt qua biến ${x.loai} được giải thành loại đã biết`, giai !== null && giai !== undefined, 'thiếu mẫu giải — thêm vào giaiBien');
      for (const l of giai ?? []) loaiRust.add(l);
    }
    check('mã Rust sản phẩm đưa ĐỦ bốn loại vào sổ canh (sdcpp · phude · model · minimax)',
      [...loaiRust].sort().join() === 'minimax,model,phude,sdcpp', [...loaiRust].sort().join());
    for (const l of loaiRust) {
      check(`loại «${l}» của Rust có ô chip (${Canh.khoaChoCanh(l, l === 'minimax' ? 'sinh' : 'id-thu')})`, Canh.khoaChoCanh(l, l === 'minimax' ? 'sinh' : 'id-thu') !== null);
    }
    const khoaGhi: [string, string, string, RegExp][] = [
      ['sdcpp', 'id7', 'src/lib/sdcpp/chipNen.ts', /taoNguoiGhiNen\('sdcpp', `sdcpp:\$\{id\}`\)/],
      ['phude', 'task9', 'src/cut/services/chipNenPhuDe.ts', /taoNguoiGhiNen\('phude', `phude:\$\{taskId\}`\)/],
      ['minimax', 'sinh', 'src/minimax/services/chipNen.ts', /taoNguoiGhiNen\('minimax', 'minimax-sinh'\)/],
      ['model', 'x', 'src/lib/chipNenModel.ts', /taoNguoiGhiNen\('model', 'model-kho'\)/],
    ];
    for (const [loai, viec, tep, re] of khoaGhi) {
      check(`khoá ô của «${loai}» (${Canh.khoaChoCanh(loai, viec)}) trùng khoá người ghi đặt ở ${tep}`, re.test(docTs(tep)));
    }
    check('sdcpp/phude mang mã việc vào khoá ô', Canh.khoaChoCanh('sdcpp', 'id7') === 'sdcpp:id7' && Canh.khoaChoCanh('phude', 'task9') === 'phude:task9');
    const mm = rustSanPham(readFileSync(join(APP, 'src-tauri/src/minimax.rs'), 'utf8'));
    check('minimax.rs canh lượt sinh dưới việc "sinh" (khoá ô minimax-sinh)', /giamsat::theo\("minimax", "sinh",/.test(mm) && Canh.khoaChoCanh('minimax', 'sinh') === 'minimax-sinh');
    check('loại lạ / việc lạ của minimax ⇒ không ô nào', Canh.khoaChoCanh('la', 'x') === null && Canh.khoaChoCanh('minimax', 'phong') === null);
    const gs = readFileSync(join(APP, 'src-tauri/src/giamsat.rs'), 'utf8');
    check('tên kênh trùng hai bên (canh-treo)', /pub const KENH: &str = "canh-treo";/.test(gs) && /listen<SuKienCanh>\('canh-treo'/.test(docTs('src/lib/canhTreo.ts')));
    check('bốn chữ mức: enum Rust Ok·Nghi·Nang·Hoan, serde lowercase',
      /#\[serde\(rename_all = "lowercase"\)\]\s*pub enum MucIm \{[\s\S]*?Ok,[\s\S]*?Nghi,[\s\S]*?Nang,[\s\S]*?Hoan,/.test(gs));
    const truongRust = [...(/pub struct SuKienCanh \{([\s\S]*?)\n\}/.exec(gs)?.[1] ?? '').matchAll(/pub (\w+):/g)]
      .map((m) => m[1].replace(/_(\w)/g, (_x, c: string) => c.toUpperCase())).sort();
    const truongTs = [...(/export interface SuKienCanh \{([\s\S]*?)\n\}/.exec(docTs('src/lib/canhTreo.ts'))?.[1] ?? '').matchAll(/(\w+):/g)]
      .map((m) => m[1]).sort();
    check('bảy trường sự kiện trùng hai bên (serde camelCase)', /#\[serde\(rename_all = "camelCase"\)\]\s*pub struct SuKienCanh/.test(gs)
      && truongRust.join() === truongTs.join() && truongRust.length === 7, `${truongRust.join()} ≠ ${truongTs.join()}`);
    check('lib.rs mở sổ canh + đăng ký hai lệnh', (() => {
      const lib = rustSanPham(readFileSync(join(APP, 'src-tauri/src/lib.rs'), 'utf8'));
      return /giamsat::mo\(app\.handle\(\)\.clone\(\)\)/.test(lib) && /giamsat::canh_hoan,/.test(lib) && /giamsat::canh_hien_tai,/.test(lib);
    })());
    check('main.tsx cắm tai nghe', /initCanhTreo\(\)/.test(docTs('src/main.tsx')));
    check('KHÔNG TỰ GIẾT: giamsat.rs không gọi hàm dừng/giết nào',
      !/\b(dung_nhom|kill_group|killpg|kill_now|\.kill\(\)|SIGKILL|SIGTERM)/.test(rustSanPham(gs)));
    // Đối chứng âm của máy quét: mẫu giả có loại lạ và một dòng đã comment.
    const gia = rustSanPham('fn a() { let v = crate::giamsat::theo("la-hoan", &id, "x"); }\n// giamsat::theo("comment", "a", "b")\n#[cfg(test)]\nmod tests { fn b() { giamsat::theo("thu", "a", "b"); } }');
    const giaLoai = loaiTrongRust(gia).map((x) => x.loai);
    check('ĐỐI CHỨNG máy quét: bắt đúng loại lạ, bỏ dòng comment và mod test', giaLoai.join() === 'la-hoan' && Canh.khoaChoCanh('la-hoan', 'x') === null, giaLoai.join());

    /* ═══ B. SỔ ════════════════════════════════════════════════════════════════════════════ */
    console.log('=== B. Sổ tienTrinhNen × cảnh báo ===');
    So._resetChoPhepThu();
    const ev = (loai: string, viec: string, muc: string, extra: Record<string, unknown> = {}) =>
      ({ loai, viec, pha: 'sinh-anh', muc, imGiay: 125, nghiGiay: 120, nangGiay: 300, ...extra });
    check('ô chưa có ⇒ apDungCanh = false, sổ rỗng', Canh.apDungCanh(ev('sdcpp', 'a', 'nghi')) === false && So.danhSachNen().length === 0);
    let phat = 0;
    const thoi = So.onDanhSachNen(() => { phat += 1; });
    const idA = So.batDau({ loai: 'sdcpp', khoa: 'sdcpp:a', nhan: 'Generating image', phanTram: 40, workspace: 'retouch' });
    phat = 0;
    check('ô đang chạy ⇒ gắn, phát đúng 1 lần', Canh.apDungCanh(ev('sdcpp', 'a', 'nghi')) === true && phat === 1, `phát ${phat}`);
    const a1 = So.danhSachNen()[0];
    check('cảnh báo mang đủ mức + cặp khoá Rust + số giây', a1?.canh?.muc === 'nghi' && a1.canh.loai === 'sdcpp' && a1.canh.viec === 'a' && a1.canh.imGiay === 125);
    So.capNhat(idA, { phanTram: 41 });
    check('capNhat phần trăm GIỮ cảnh báo', So.danhSachNen()[0]?.canh?.muc === 'nghi');
    So.datAn(true, 'sdcpp');
    check('loại bị ẩn (panel đang mở) mà việc bị cảnh báo ⇒ VẪN hiện', So.danhSachNen().some((x: any) => x.khoa === 'sdcpp:a'));
    Canh.apDungCanh(ev('sdcpp', 'a', 'ok'));
    check('mức ok ⇒ gỡ cảnh báo, và cờ ẩn lại có hiệu lực', !So.danhSachNen().some((x: any) => x.khoa === 'sdcpp:a'));
    So.datAn(false, 'sdcpp');
    Canh.apDungCanh(ev('sdcpp', 'a', 'nang'));
    Canh.apDungCanh(ev('sdcpp', 'a', 'hoan'));
    check('mức hoan ⇒ gỡ cảnh báo', So.danhSachNen()[0]?.canh === undefined);
    Canh.apDungCanh(ev('sdcpp', 'a', 'nang'));
    So.ketThuc(idA, { nhan: 'Image ready', ketCuc: 'ok' });
    check('kết thúc ⇒ cảnh báo mất theo', So.danhSachNen()[0]?.canh === undefined && So.danhSachNen()[0]?.pha === 'xong');
    check('ô đã xong ⇒ sự kiện muộn không gắn lại', Canh.apDungCanh(ev('sdcpp', 'a', 'nang')) === false && So.danhSachNen()[0]?.canh === undefined);
    So.batDau({ loai: 'minimax', khoa: 'minimax-sinh', nhan: 'Rendering video', phanTram: 80, workspace: 'minimax', anTrongWorkspace: true });
    check('đứng ở MiniMax: chip sinh lặn như cũ khi KHÔNG cảnh báo', So.locTheoWorkspace(So.danhSachNen(), 'minimax').every((x: any) => x.khoa !== 'minimax-sinh'));
    Canh.apDungCanh(ev('minimax', 'sinh', 'nghi', { pha: 'video VAE decode', imGiay: 480, nghiGiay: 480, nangGiay: 900 }));
    check('…nhưng BỊ CẢNH BÁO thì hiện cả khi đứng ở MiniMax', So.locTheoWorkspace(So.danhSachNen(), 'minimax').some((x: any) => x.khoa === 'minimax-sinh'));
    So.batDau({ loai: 'minimax', khoa: 'minimax-sinh', nhan: 'Rendering video', phanTram: null, workspace: 'minimax' });
    check('lô MỚI cùng ô ⇒ không kế thừa cảnh báo của lô cũ', So.danhSachNen().find((x: any) => x.khoa === 'minimax-sinh')?.canh === undefined);
    check('loại lạ ⇒ không đụng ô nào', Canh.apDungCanh(ev('la', 'x', 'nang')) === false);
    thoi();

    /* ═══ C. CHIP ══════════════════════════════════════════════════════════════════════════ */
    console.log('=== C. Chip header — cảnh báo, hỏi, không tự giết ===');
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    const ve = async (node: ReactNS.ReactNode) => { await act(async () => { root.render(node); }); };
    const trong = async (fn: () => void | Promise<void>) => { await act(async () => { await fn(); }); };
    const chip = (khoa: string) => host.querySelector(`[data-khoa="${khoa}"]`) as HTMLElement | null;
    const oHoi = () => win.document.querySelector('[data-o-hoi-canh]') as HTMLElement | null;
    await ve(null);
    So._resetChoPhepThu();
    const nhatKy: string[] = [];
    const cua = (w: string) => { nhatKy.push(`cua:${w}`); return true; };
    await ve(<ChipTienTrinhNen workspace="cut" doiWorkspace={cua} />);
    await trong(() => {
      So.batDau({
        loai: 'sdcpp', khoa: 'sdcpp:z', nhan: 'Generating image', phanTram: 50, workspace: 'retouch',
        moLai: () => nhatKy.push('moLai'), huy: () => nhatKy.push('huy'),
      });
    });
    check('chưa cảnh báo ⇒ chip xanh thường, không data-canh', chip('sdcpp:z')?.getAttribute('data-canh') === null
      && !!chip('sdcpp:z')?.querySelector('.bg-brand-tint'));
    await trong(() => { Canh.apDungCanh(ev('sdcpp', 'z', 'nghi')); });
    const c = chip('sdcpp:z');
    check('nghi ⇒ chip amber + tam giác + «Seems stuck»', c?.getAttribute('data-canh') === 'nghi' && !!c?.querySelector('.bg-warn-tint')
      && (c?.textContent ?? '').includes('Seems stuck') && !c?.querySelector('.animate-spin'), c?.outerHTML.slice(0, 200) ?? 'null');
    check('nhãn cảnh báo nằm trong vùng live (đổi vài lần một lượt — đáng đọc)', !!host.querySelector('[aria-live]')?.textContent?.includes('Seems stuck'));
    await trong(() => { Canh.apDungCanh(ev('sdcpp', 'z', 'nang', { imGiay: 301 })); });
    check('nang ⇒ «May have stalled»', (chip('sdcpp:z')?.textContent ?? '').includes('May have stalled'));
    const lenhHuy = () => daGoi.filter((x) => /huy|cancel|dung|kill/i.test(x.cmd));
    check('32c: suốt lúc cảnh báo KHÔNG một lệnh huỷ nào đi ra, huy/moLai không chạy', lenhHuy().length === 0 && nhatKy.length === 0, nhatKy.join());
    await trong(() => { bamTrai(win, chip('sdcpp:z')!.querySelector('button')!); });
    check('bấm chip ⇒ MỞ Ô HỎI, không đổi workspace, không moLai', !!oHoi() && nhatKy.length === 0, nhatKy.join());
    check('ô hỏi nói số phút đã im + ngưỡng của pha', (oHoi()?.textContent ?? '').includes('over 6 min') && (oHoi()?.textContent ?? '').includes('up to 2 min'), oHoi()?.textContent ?? '');
    check('ô hỏi có đủ ba nút (Vẫn chạy · Mở · Huỷ việc)', !!oHoi()?.querySelector('[data-canh-hoan]') && !!oHoi()?.querySelector('[data-canh-mo]') && !!oHoi()?.querySelector('[data-canh-huy]'));
    await trong(async () => { bamTrai(win, oHoi()!.querySelector('[data-canh-hoan]')!); await cho(20); });
    const hoan = daGoi.filter((x) => x.cmd === 'canh_hoan');
    check('«Vẫn chạy bình thường» ⇒ đúng một canh_hoan {loai: sdcpp, viec: z}', hoan.length === 1 && hoan[0].args?.loai === 'sdcpp' && hoan[0].args?.viec === 'z', JSON.stringify(hoan));
    check('…gỡ cảnh báo NGAY (chip về xanh, ô hỏi đóng), việc vẫn chạy', chip('sdcpp:z')?.getAttribute('data-canh') === null && !oHoi() && nhatKy.length === 0);
    await trong(() => { Canh.apDungCanh(ev('sdcpp', 'z', 'nghi')); });
    await trong(() => { bamTrai(win, chip('sdcpp:z')!.querySelector('button')!); });
    await trong(() => { bamTrai(win, oHoi()!.querySelector('[data-canh-huy]')!); });
    check('«Huỷ việc» ⇒ gọi ĐÚNG lệnh huỷ của nguồn một lần', nhatKy.join() === 'huy', nhatKy.join());
    nhatKy.length = 0;
    await trong(() => { bamTrai(win, chip('sdcpp:z')!.querySelector('button')!); });
    await trong(() => { bamTrai(win, oHoi()!.querySelector('[data-canh-mo]')!); });
    check('«Mở» ⇒ cửa đổi workspace có canh rồi moLai (đường chip thường)', nhatKy.join() === 'cua:retouch,moLai', nhatKy.join());
    nhatKy.length = 0;
    await trong(() => { bamTrai(win, chip('sdcpp:z')!.querySelector('button')!); });
    check('(mở lại ô hỏi)', !!oHoi());
    await trong(() => { Canh.apDungCanh(ev('sdcpp', 'z', 'ok')); });
    check('việc có tiếng lại ⇒ ô hỏi TỰ ĐÓNG, chip về xanh', !oHoi() && chip('sdcpp:z')?.getAttribute('data-canh') === null);
    await trong(() => {
      So.batDau({ loai: 'phude', khoa: 'phude:q', nhan: 'Speech to text', phanTram: 10, workspace: 'cut' });
      Canh.apDungCanh(ev('phude', 'q', 'nghi', { pha: 'nghe' }));
    });
    await trong(() => { bamTrai(win, chip('phude:q')!.querySelector('button')!); });
    check('nguồn không khai huy ⇒ ô hỏi KHÔNG có nút Huỷ (không nút giả)', !!oHoi() && !oHoi()?.querySelector('[data-canh-huy]'));
    check('đứng đúng workspace, không moLai ⇒ không nút Mở', !oHoi()?.querySelector('[data-canh-mo]'));
    check('toàn phần C: không lệnh huỷ/dừng nào đi ra ngoài cú bấm', lenhHuy().length === 0, JSON.stringify(lenhHuy()));
    await act(async () => { root.unmount(); });
  } finally {
    await vite.close();
  }

  /* ═══ D. RUST ════════════════════════════════════════════════════════════════════════════ */
  console.log('=== D. Rust — cargo test --lib giamsat:: ===');
  if (process.env.SKY_CANH_BO_CARGO === '1') {
    check('(bỏ phần Rust theo SKY_CANH_BO_CARGO=1)', true);
    return;
  }
  let out = '';
  let ok = true;
  try {
    out = execFileSync('cargo', ['test', '--lib', 'giamsat::', '--', '--nocapture'], {
      cwd: join(APP, 'src-tauri'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 900_000,
    });
  } catch (e: any) {
    ok = false;
    out = `${e.stdout ?? ''}\n${e.stderr ?? ''}`;
  }
  const kq = /test result: (\w+)\. (\d+) passed; (\d+) failed/.exec(out);
  const doSo = /\[đo\][^\n]*/.exec(out)?.[0];
  if (doSo) console.log(`     ${doSo}`);
  check('cargo test giamsat:: xanh, ≥ 8 phép (gồm đối chứng dương SIGSTOP + đối chứng âm)', ok && kq?.[1] === 'ok' && Number(kq?.[2]) >= 8 && kq?.[3] === '0',
    kq ? kq[0] : out.split('\n').slice(-15).join('\n'));
}

main()
  .then(() => {
    console.log(`\n${hong.length === 0 ? '✓' : '✗'} canh việc treo: ${dem} phép thử, ${hong.length} hỏng.`);
    process.exit(hong.length ? 1 : 0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
