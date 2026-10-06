/**
 * GATE `check:cut:bancuu` — DỰ ÁN HỎNG: MỞ THƯỜNG NGUYÊN KHỐI + «TẠO BẢN CỨU» RIÊNG (TIMELINE §1.2, chốt 26/09).
 *
 *   npx tsx scripts/cut/verify-ban-cuu.ts
 *
 * Nền: mẫu THẬT `scripts/dinhdang/fixtures/fastcut-project/v4.json` (chỉ đọc), làm hỏng bốn phần tử + thêm trường lạ.
 *   A · THUẦN (`projectSchema`): mở thường NÉM (từ chối cả file); `cuuDuAn` bỏ đúng 5 thứ (clip sai kiểu, clip trùng id,
 *       lớp phủ rác, nguồn hỏng, clip của nguồn ấy) và ghi đủ 5 câu; phần giữ lại TRÙNG TỪNG BYTE với mở thường một
 *       file đã gỡ tay đúng mấy phần ấy (đối chứng sự thật); bản cứu mở thường được, trường lạ còn nguyên; `tenBanCuu`
 *       khác tên gốc. Đối chứng: file lành ⇒ `boDi` rỗng; «bản mới hơn»/không phải JSON ⇒ không mời cứu.
 *   B · DÂY THẬT (vite + `__TAURI_INTERNALS__` giả, cùng khuôn `verify-noi-lai-ui.ts`): Open file hỏng ⇒ store y
 *       nguyên + toast lỗi mang nút «Tạo bản cứu»; bấm ⇒ ghi BÁO CÁO rồi BẢN CỨU vào CÙNG thư mục, tên khác gốc,
 *       không lời gọi ghi nào nhắm tên gốc; ghi báo cáo hỏng ⇒ không có bản cứu.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { moMoiTruong } from './dom-that';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const V4 = readFileSync(join(HERE, '..', 'dinhdang', 'fixtures', 'fastcut-project', 'v4.json'), 'utf8');

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(ten);
}

type Obj = Record<string, unknown> & { segments: Obj[]; overlays: unknown[]; sources: Obj[] };
const goc = (): Obj => JSON.parse(V4) as Obj;
/** File hỏng: clip #5 sai kiểu · lớp phủ #2 rác · nguồn #5 mất `path` · clip trùng id (#7) + hai trường lạ. */
function hongHoa(): string {
  const d = goc();
  d.tuongLai = { a: 1 };
  d.segments[1].truongMoi = 5;
  d.segments[4].isRetained = 'x';
  d.overlays[1] = 42;
  d.sources[4] = { ...d.sources[4], path: 7 };
  d.segments.push({ ...d.segments[1] });
  return JSON.stringify(d);
}
/** Cùng file, gỡ TAY đúng các phần hỏng (và clip của nguồn hỏng) — đáp án mở thường phải trùng. */
function goTay(): string {
  const d = goc();
  d.tuongLai = { a: 1 };
  d.segments[1].truongMoi = 5;
  const nguonHong = d.sources[4].id;
  d.segments = d.segments.filter((s, i) => i !== 4 && s.sourceId !== nguonHong);
  d.overlays = d.overlays.filter((_, i) => i !== 1);
  d.sources = d.sources.filter((_, i) => i !== 4);
  return JSON.stringify(d);
}

const GOI: { cmd: string; args: Record<string, unknown> }[] = [];
let docFile = '';
let ghiHong = false;
const { win } = moMoiTruong();
win.__TAURI_INTERNALS__ = {
  invoke: async (cmd: string, args: Record<string, unknown> = {}) => {
    GOI.push({ cmd, args });
    switch (cmd) {
      case 'pick_project_file':
        return { path: '/khach/le-cuoi/cuoi.fastcut.json', name: 'cuoi.fastcut.json', sizeBytes: 1 };
      case 'read_text_file':
        return docFile;
      case 'save_text_file':
        if (ghiHong) throw new Error('đĩa đầy (giả)');
        return `${args.directory as string}${args.fileName as string}`;
      case 'loc_file_thieu':
        return [];
      default:
        return null;
    }
  },
  convertFileSrc: (p: string) => `asset://localhost/${encodeURIComponent(p)}`,
  transformCallback: () => 0,
};

async function main(): Promise<void> {
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: APP, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
  });
  try {
    const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
    i18n.setLang('vi');
    const schema = await vite.ssrLoadModule('/src/cut/services/projectSchema.ts');
    const projectFile = await vite.ssrLoadModule('/src/cut/services/projectFile.ts');
    const engineMod = await vite.ssrLoadModule('/src/cut/engine/index.ts');
    const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
    const hostStore = await vite.ssrLoadModule('/src/store/useStore.ts');

    console.log('\n─── A · thuần: mở thường nguyên khối, bản cứu bỏ + kể đủ');
    const HONG = hongHoa();
    let loiThuong: unknown = null;
    try { schema.parseProjectDocument(HONG); } catch (e) { loiThuong = e; }
    check('mở thường file hỏng ⇒ NÉM ProjectFormatError (từ chối cả file, không bỏ lặng phần tử nào)',
      loiThuong instanceof schema.ProjectFormatError, String(loiThuong));
    const kq = schema.cuuDuAn(HONG, new Date('2026-09-26T08:15:00'));
    check('bản cứu kể ĐÚNG 5 phần bị bỏ (clip #5 · clip #7 trùng · lớp phủ #2 · nguồn #5 · clip của nguồn ấy)', kq.boDi.length === 5
      && kq.boDi.filter((d: string) => d.includes('segments')).length === 2 && kq.boDi.some((d: string) => d.includes('overlays'))
      && kq.boDi.some((d: string) => d.includes('sources')) && kq.boDi.some((d: string) => d.includes('nguồn đã bị bỏ')), kq.boDi.join(' | '));
    const dapAn = schema.parseProjectDocument(goTay());
    check('phần giữ lại TRÙNG TỪNG BYTE với mở thường file đã gỡ tay đúng mấy phần ấy (4 clip · 2 lớp phủ · 4 nguồn)',
      JSON.stringify(kq.doc) === JSON.stringify(dapAn) && kq.doc.segments.length === 4 && kq.doc.overlays.length === 2 && kq.doc.sources.length === 4,
      `${kq.doc.segments.length} clip · ${kq.doc.overlays.length} lớp · ${kq.doc.sources.length} nguồn`);
    /* Nguồn CHÍNH hỏng (dòng #1): clip KHÔNG sourceId là clip của nó — bỏ + kể, không trỏ sang sources[0] mới (video khác). */
    const dChinh = goc();
    const idChinh = dChinh.sources[0].id;
    dChinh.sources[0] = { ...dChinh.sources[0], path: 7 };
    const kqChinh = schema.cuuDuAn(JSON.stringify(dChinh));
    const tayChinh = goc();
    tayChinh.segments = tayChinh.segments.filter((s) => s.sourceId && s.sourceId !== idChinh);
    tayChinh.sources = tayChinh.sources.slice(1);
    check('nguồn CHÍNH hỏng ⇒ clip không sourceId bị BỎ + kể (không trỏ sang video kế); phần giữ lại trùng file gỡ tay',
      JSON.stringify(kqChinh.doc) === JSON.stringify(schema.parseProjectDocument(JSON.stringify(tayChinh)))
        && kqChinh.doc.segments.every((s: { sourceId?: string }) => !!s.sourceId) && kqChinh.boDi.some((d: string) => d.includes('nguồn đã bị bỏ')),
      `${kqChinh.doc.segments.length} clip · ${kqChinh.boDi.join(' | ')}`);
    const moLai = schema.parseProjectDocument(kq.json);
    const tho = JSON.parse(kq.json) as Obj;
    check('file bản cứu MỞ THƯỜNG được; trường lạ gốc + clip còn nguyên («tuongLai», «truongMoi»)',
      moLai.segments.length === 4 && JSON.stringify(tho.tuongLai) === '{"a":1}' && tho.segments[1].truongMoi === 5, kq.json.slice(0, 200));
    const ten = schema.tenBanCuu('cuoi.fastcut.json', new Date('2026-09-26T08:15:00'));
    check('tên bản cứu cạnh gốc, KHÁC gốc; bản cứu của bản cứu cũng khác', ten === 'cuoi.ban-cuu-20260926-081500.fastcut.json'
      && schema.tenBanCuu(ten) !== ten && schema.tenBanCuu(ten).endsWith('.fastcut.json'), ten);
    check('ĐỐI CHỨNG: file lành ⇒ bản cứu không bỏ gì, mở thường không ném', schema.cuuDuAn(V4).boDi.length === 0 && !!schema.parseProjectDocument(V4));
    const moiHon = JSON.stringify({ ...goc(), version: 99 });
    const loiMoiHon = (() => { try { schema.parseProjectDocument(moiHon); return null; } catch (e) { return e; } })();
    check('ĐỐI CHỨNG: «bản mới hơn» / không phải JSON / file lành ⇒ KHÔNG mời cứu',
      !projectFile.coTheCuu(moiHon, loiMoiHon) && !projectFile.coTheCuu('{', new schema.ProjectFormatError('x'))
        && !projectFile.coTheCuu(V4, new schema.ProjectFormatError('x')) && projectFile.coTheCuu(HONG, loiThuong));

    console.log('\n─── B · dây thật: Open → từ chối + nút «Tạo bản cứu» → ghi báo cáo + bản cứu cạnh gốc');
    check('môi trường giả là DESKTOP (đi đường ghi thẳng vào thư mục)', engineMod.isDesktop === true);
    type Toast = { id: string; tone: string; text: string; action?: { label: string; onClick: () => void } };
    const toasts = (): Toast[] => hostStore.useStore.getState().toasts as Toast[];
    const xoaToast = () => { for (const t of toasts()) hostStore.useStore.getState().dismissToast(t.id); };
    const cho = async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => setTimeout(r, 0)); };

    useStore.setState({ segments: [{ id: 'dang-lam', startTime: 0, endTime: 5, timelineStart: 0, tag: 'Đang làm', isRetained: true }] } as never);
    const truoc = useStore.getState().segments;
    xoaToast();
    docFile = HONG;
    await projectFile.openProject();
    const loi = toasts().find((t) => t.tone === 'error');
    check('Open file hỏng ⇒ dự án đang mở Y NGUYÊN (cùng tham chiếu) + toast lỗi mang nút «Tạo bản cứu»',
      useStore.getState().segments === truoc && !!loi && loi.action?.label === 'Tạo bản cứu', JSON.stringify(loi));
    GOI.length = 0;
    loi?.action?.onClick();
    await cho();
    const ghi = GOI.filter((g) => g.cmd === 'save_text_file');
    const [bc, ban] = ghi.map((g) => g.args as { fileName: string; contents: string; directory: string | null });
    check('bấm ⇒ HAI lần ghi, BÁO CÁO trước rồi BẢN CỨU, cùng thư mục gốc, không lần nào nhắm tên gốc',
      ghi.length === 2 && bc?.fileName.endsWith('.txt') && /^cuoi\.ban-cuu-\d{8}-\d{6}\.fastcut\.json$/.test(ban?.fileName ?? '')
        && bc.directory === '/khach/le-cuoi/' && ban.directory === '/khach/le-cuoi/' && ghi.every((g) => g.args.fileName !== 'cuoi.fastcut.json'),
      JSON.stringify(ghi.map((g) => [g.args.fileName, g.args.directory])));
    check('báo cáo kể 5 dòng «- …»; bản cứu mở thường được (4 clip); store vẫn y nguyên',
      (bc?.contents.match(/^- /gm) ?? []).length === 5 && schema.parseProjectDocument(ban?.contents ?? '').segments.length === 4
        && useStore.getState().segments === truoc, bc?.contents);
    check('toast nói đường bản cứu, số phần bỏ, file báo cáo, và bản gốc không đổi',
      toasts().some((t) => t.tone === 'warn' && t.text.includes('/khach/le-cuoi/cuoi.ban-cuu-') && t.text.includes('5 phần hỏng') && t.text.includes('Bản gốc không bị đổi')),
      toasts().map((t) => t.text).join(' | '));

    /* Tên có '\' (hợp lệ trên macOS): thư mục là đường bỏ đuôi TÊN, tên ghi ra qua được luật Rust `is_plain_file_name`. */
    xoaToast();
    GOI.length = 0;
    await projectFile.taoBanCuu({ path: '/khach/le cuoi/cuoi\\ban2.fastcut.json', name: 'cuoi\\ban2.fastcut.json' }, HONG);
    const ghiXet = GOI.filter((g) => g.cmd === 'save_text_file').map((g) => g.args as { fileName: string; directory: string | null });
    check('tên gốc có «\\» ⇒ vẫn HAI lần ghi, đúng thư mục gốc, tên không mang «\\» hay «/»',
      ghiXet.length === 2 && ghiXet.every((g) => g.directory === '/khach/le cuoi/' && !/[\\/]/.test(g.fileName)),
      JSON.stringify(ghiXet.map((g) => [g.fileName, g.directory])));

    xoaToast();
    GOI.length = 0;
    ghiHong = true;
    await projectFile.taoBanCuu({ path: '/khach/le-cuoi/cuoi.fastcut.json', name: 'cuoi.fastcut.json' }, HONG);
    ghiHong = false;
    check('ghi báo cáo hỏng ⇒ KHÔNG ghi bản cứu (một lần ghi), lời lỗi', GOI.filter((g) => g.cmd === 'save_text_file').length === 1
      && toasts().some((t) => t.tone === 'error' && t.text.includes('đĩa đầy')), toasts().map((t) => t.text).join(' | '));

    xoaToast();
    docFile = JSON.stringify({ ...goc(), version: 99 });
    await projectFile.openProject();
    check('ĐỐI CHỨNG: file «bản mới hơn» ⇒ toast lỗi KHÔNG có nút cứu', toasts().some((t) => t.tone === 'error') && toasts().every((t) => !t.action));
  } finally {
    await vite.close();
  }
  console.log(`\n${hong.length ? '✗' : '✓'} check:cut:bancuu — ${dem - hong.length}/${dem} phép xanh`);
  if (hong.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
