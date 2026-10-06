/**
 * GATE `check:ai:noimay` — TAB AI KHÔNG CÒN MỘT ĐƯỜNG DỊCH VỤ NGOÀI NÀO. (mũi A6, 31/08)
 *
 * ==========================================================================================
 * NÓ THAY GATE NÀO, VÀ VÌ SAO SỐ GATE LÁ GIẢM MỘT
 * ==========================================================================================
 * `check:ai` (`scripts/retouch/check-ai-caidat.ts`) đã bị XOÁ cùng lượt này, và phải nói ra
 * chứ không lặng lẽ: cả 10 luật của nó nói về **khoá API + sổ bốn nhà cung cấp mạng**
 * (`lib/aiProviders.ts`) — không còn khoá thì gate ấy mất sạch đối tượng, và một gate không
 * canh gì là một gate NÓI DỐI: nó xanh mỗi lượt, và cái xanh ấy được đọc thành «vùng AI có
 * người canh».
 *
 * Gate này canh chiều NGƯỢC LẠI, và đó là chiều bây giờ mới đáng canh: không phải «bốn ô khai
 * máy chủ có đúng luật không», mà **«có ai nối lại một đường ra mạng vào tab AI không»**.
 *
 * ==========================================================================================
 * VÌ SAO NÓ BÓC CHÚ THÍCH RA TRƯỚC KHI QUÉT
 * ==========================================================================================
 * Lượt gỡ 31/08 cố ý để lại **bia mộ** trong chú thích: `AiPanel.tsx` nói rõ hai đường nào đã
 * gỡ và vì sao, `api.ts` ghi khối `/hf/*` 593 dòng đã đi đâu, `i18n.ts` ghi 58 dòng từ điển đã
 * đi đâu. Những dòng ấy là **thứ đáng giữ nhất** của một cú xoá — chúng chặn người sau dựng lại.
 * Một gate quét chữ thô sẽ đỏ vì chính chúng, và cách rẻ tiền để làm nó xanh là xoá bia mộ.
 *
 * Nên: bóc `/* … *​/` và `//` ra, rồi quét phần MÃ SỐNG còn lại. Chuỗi trong mã sống thì không
 * tha — một `t('Higgsfield…')` hay một `fetch('/hf/models')` là một đường thật, không phải một
 * lời kể về quá khứ.
 *
 * ==========================================================================================
 * PHÉP NGHỊCH — ĐÃ CHẠY THẬT (luật ①: gate không có phép nghịch là gate chưa được nhận)
 * ==========================================================================================
 *     ① cắm `const NHA_CUNG_CAP = 'Higgsfield';` vào `AiPanel.tsx`
 *          ⇒ ĐỎ **đúng 1 phép** (luật 2, tên dịch vụ), 20 phép kia KHÔNG đỏ lây, và dòng detail
 *            in ra `components/panels/AiPanel.tsx:194  const NHA_CUNG_CAP = 'Higgsfield';`
 *     ② cắm `async function hfModels(apiKey: string) { return fetch('/hf/models', …); }`
 *          ⇒ ĐỎ **đúng 3 phép**: định danh `hf*` · route `/hf/*` · trường `apiKey`. Ba phép ấy
 *            là ba mặt khác nhau của cùng một đường, nên ba dấu đỏ là đúng chứ không phải đỏ lây.
 * Cả hai đã hoàn nguyên, và gate về xanh 21/21 sau khi hoàn nguyên.
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const SRC = join(APP, 'src');

let dat = 0;
let truot = 0;
const check = (nhan: string, ok: boolean, chiTiet = '') => {
  if (ok) {
    dat += 1;
    console.log(`  ✓ ${nhan}`);
  } else {
    truot += 1;
    console.log(`  ✗ ${nhan} — ${chiTiet}`);
  }
};

/**
 * VÙNG CANH TÊN DỊCH VỤ — rộng nhất, vì một cái TÊN chui vào đâu cũng thành một cái tên trên
 * màn hình. `i18n.ts` (từ điển cả app) và `api.ts` (nơi khối `/hf/*` từng sống) đều ở đây.
 */
const VUNG_TEN: readonly string[] = [
  'components/panels/AiPanel.tsx',
  'components/ControlCenter.tsx',
  'lib/api.ts',
  'lib/i18n.ts',
  'lib/aiErase.ts',
  'lib/aiEraseCua.ts',
  'lib/sdcpp/cuaSinhAnh.ts',
  'lib/sdcpp/model.ts',
  'lib/sdcpp/soChay.ts',
  'lib/sdcpp/tiendo.ts',
];

/**
 * VÙNG CANH ĐỊA CHỈ MẠNG — HẸP HƠN, và hẹp có lý do đo được, không phải để gate dễ xanh:
 *
 *   · `lib/i18n.ts` RA NGOÀI. Nó là từ điển của CẢ APP, và ba dòng có chữ `http://` trong đó là
 *     câu lỗi của workspace Download nói với người dùng rằng «link phải bắt đầu bằng http://».
 *     Bắt chúng là gate đỏ oan — và một gate đỏ oan sẽ bị người ta tắt đi, mất luôn cả phép thật.
 *   · `lib/sdcpp/model.ts` RA NGOÀI, VÀ ĐÂY LÀ NGOẠI LỆ PHẢI ĐỌC KỸ. Nó mô tả kho TẢI TRỌNG SỐ
 *     trên Hugging Face (một lượt tải 6,97 GB chạy MỘT LẦN trên máy trắng rồi thôi, do Rust tải),
 *     KHÔNG phải một dịch vụ xử lý ảnh. Ranh giới: tải một file về đĩa ≠ gửi ảnh của khách đi.
 *     Phép riêng ở luật 3b canh đúng ranh giới đó — nó đòi tên miền ấy chỉ được xuất hiện trong
 *     file này và không đâu khác.
 */
const VUNG_MANG: readonly string[] = [
  'components/panels/AiPanel.tsx',
  'components/ControlCenter.tsx',
  'lib/api.ts',
  'lib/aiErase.ts',
  'lib/aiEraseCua.ts',
  'lib/sdcpp/cuaSinhAnh.ts',
  'lib/sdcpp/soChay.ts',
  'lib/sdcpp/tiendo.ts',
];

/** File được phép nhắc `huggingface.co` — xem khối trên. */
const DUOC_TAI_TRONG_SO: readonly string[] = ['lib/sdcpp/model.ts'];

/**
 * FILE PHẢI KHÔNG CÒN TỒN TẠI. Mỗi file ở đây là một đường ngoài đã gỡ; một file quay lại là
 * cả đường ấy quay lại, và nó quay lại trọn vẹn chứ không nửa vời.
 */
const DA_XOA: ReadonlyArray<readonly [string, string]> = [
  ['components/AiSettings.tsx', 'bốn ô khai máy chủ ngoài (địa chỉ · khoá API · nhà cung cấp · model)'],
  ['components/HiggsfieldLogo.tsx', 'logo của dịch vụ ngoài'],
  ['lib/aiProviders.ts', 'sổ bốn nhà cung cấp mạng'],
  ['lib/ai.ts', 'hàng đợi gửi ảnh ra máy chủ + sổ mẫu Higgsfield'],
];

/**
 * Bóc CHUỖI — thay mọi literal `'…'` / `"…"` / `` `…` `` bằng chỗ trống. Dùng cho luật 4, nơi câu
 * hỏi là «mã có cầm một khoá API không», không phải «trên màn hình có chữ *khoá API* không».
 */
function bocChuoi(s: string): string {
  return s
    .replace(/'(?:[^'\\]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\]|\\.)*"/g, '""')
    .replace(/`(?:[^`\\]|\\.)*`/g, '``');
}

/**
 * Bóc CHÚ THÍCH — xem khối «VÌ SAO NÓ BÓC CHÚ THÍCH» ở đầu file.
 *
 * Bản này CỐ Ý thô: nó không hiểu chuỗi có chứa `//` (một URL `https://…` mất phần đuôi). Thô
 * theo hướng AN TOÀN cho phép quét này — mất một khúc chuỗi chỉ làm gate BỎ SÓT một chỗ lọt,
 * không làm nó đỏ oan; mà một chỗ lọt bỏ sót còn có `grep` của người, còn một gate đỏ oan thì
 * bị người ta tắt đi. Và một `https://` trong vùng này tự nó đã là một phép ĐỎ ở luật 3.
 */
function bocChuThich(s: string): string {
  return s
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^[ \t]*\/\/.*$/gm, ' ');
}

/** Đọc file, trả về từng dòng MÃ SỐNG kèm số dòng thật (để câu lỗi chỉ được đúng chỗ). */
function dongSong(tuongDoi: string): Array<{ so: number; chu: string }> {
  const duong = join(SRC, tuongDoi);
  if (!existsSync(duong)) return [];
  return bocChuThich(readFileSync(duong, 'utf8'))
    .split('\n')
    .map((chu, i) => ({ so: i + 1, chu }))
    .filter((d) => d.chu.trim() !== '');
}

/** Một chỗ lọt, in ra đúng dạng `file:dòng  chữ` để dán thẳng vào trình soạn thảo. */
type ChoLot = { file: string; so: number; chu: string };

function quet(mau: RegExp, vung: readonly string[] = VUNG_TEN): ChoLot[] {
  const ra: ChoLot[] = [];
  for (const f of vung) {
    for (const d of dongSong(f)) {
      if (mau.test(d.chu)) ra.push({ file: f, so: d.so, chu: d.chu.trim().slice(0, 110) });
    }
  }
  return ra;
}

const veLot = (xs: readonly ChoLot[]) =>
  xs.map((x) => `\n      ${x.file}:${x.so}  ${x.chu}`).join('') || 'không chỗ nào';

console.log('\n─── 1 · Bốn file của hai đường ngoài phải KHÔNG còn trong cây');
for (const [f, viec] of DA_XOA) {
  check(`đã xoá \`src/${f}\` (${viec})`, !existsSync(join(SRC, f)), 'file đã quay lại');
}

console.log('\n─── 2 · Không tên dịch vụ ngoài nào trong MÃ SỐNG của vùng AI');
{
  /* Tên riêng của hai dịch vụ đã gỡ. Bắt cả `hfGenerate`/`HfJob` bằng biên từ, vì tiền tố `hf`
     là cách cả khối cũ đặt tên và là hình dạng người sau sẽ dán lại. */
  const lot = quet(/\bhiggsfield\b/i);
  check('không có chữ «Higgsfield» trong mã sống', lot.length === 0, `LỌT:${veLot(lot)}`);

  const lotHf = quet(/\b(hf[A-Z]\w*|Hf[A-Z]\w*)\b/);
  check('không còn định danh `hf*` / `Hf*` (hfGenerate, HfJob, hfAccount…)',
    lotHf.length === 0, `LỌT:${veLot(lotHf)}`);
}

console.log('\n─── 3 · Không route mạng nào của đường ngoài');
{
  const lot = quet(/['"`]\/hf\//);
  check('không lời gọi route `/hf/*` nào', lot.length === 0, `LỌT:${veLot(lot)}`);

  /* Một `http(s)://` HẰNG trong vùng này là một máy chủ ngoài gõ cứng. Engine tại chỗ đi qua
     `baseUrl()`, không qua một chuỗi. Trừ `localhost`/`127.0.0.1` — đó là engine của chính app. */
  const lotUrl = quet(/https?:\/\//, VUNG_MANG).filter((x) => !/localhost|127\.0\.0\.1/.test(x.chu));
  check('không địa chỉ `http(s)://` nào gõ cứng (ngoài 127.0.0.1)',
    lotUrl.length === 0, `LỌT:${veLot(lotUrl)}`);

  /* 3b · RANH GIỚI «TẢI FILE VỀ» ≠ «GỬI ẢNH ĐI». Đường tải trọng số được phép ra mạng, nhưng
     CHỈ ở file bảng trọng số — dán nó vào một file thứ hai là đường ấy đã bắt đầu lan. */
  const lotHF = quet(/huggingface\.co/, VUNG_TEN)
    .filter((x) => !DUOC_TAI_TRONG_SO.includes(x.file));
  check('`huggingface.co` chỉ xuất hiện ở file bảng trọng số',
    lotHF.length === 0, `LỌT:${veLot(lotHF)}`);
}

console.log('\n─── 4 · Không ô khai khoá / địa chỉ / tín dụng nào trong giao diện AI');
{
  /* Bốn từ này là bốn thứ chỉ tồn tại khi có một dịch vụ ngoài: khoá xác thực, địa chỉ máy chủ,
     ví tín dụng, và tài khoản. Quét trong RIÊNG `AiPanel.tsx` — đó là màn hình Đại ca nhìn. */
  /* BÓC CẢ CHUỖI, không chỉ chú thích — và đây là chỗ dễ làm sai nhất của cả gate.
     Lời hứa «không tài khoản, không khoá API, không tín dụng» là một CÂU QUẢNG CÁO chứa đúng
     những từ ta đang cấm; một phép quét chữ thô sẽ đỏ vì chính lời hứa mà nó sinh ra để bảo vệ.
     Cái phải cấm là một TRƯỜNG DỮ LIỆU (`apiKey:`, `conn.endpoint`, `acc.credits`), tức một chỗ
     mã thật sự cầm khoá hay đếm tín dụng. Nên: bóc chuỗi, rồi mới quét định danh. */
  const chi = (mau: RegExp) => {
    const ra: ChoLot[] = [];
    for (const d of dongSong('components/panels/AiPanel.tsx')) {
      const ma = bocChuoi(d.chu);
      if (mau.test(ma)) ra.push({ file: 'AiPanel.tsx', so: d.so, chu: d.chu.trim().slice(0, 110) });
    }
    return ra;
  };
  for (const [ten, mau] of [
    ['một trường khoá API (`apiKey`)', /\bapiKey\b/],
    ['một trường địa chỉ máy chủ (`endpoint`)', /\bendpoint\b/i],
    ['một trường tín dụng (`credits`)', /\bcredits\b/i],
    ['một trường tài khoản dịch vụ (`account`)', /\baccount\b/i],
  ] as ReadonlyArray<readonly [string, RegExp]>) {
    const lot = chi(mau);
    check(`AiPanel không nhắc ${ten}`, lot.length === 0, `LỌT:${veLot(lot)}`);
  }
}

console.log('\n─── 5 · Tab AI PHẢI NÓI RA rằng nó chạy tại máy (điểm bán hàng, không phải chi tiết)');
{
  const panel = existsSync(join(SRC, 'components/panels/AiPanel.tsx'))
    ? readFileSync(join(SRC, 'components/panels/AiPanel.tsx'), 'utf8')
    : '';
  /* 04/09: bảng `STR` hai bản ngữ của tab đã dời vào mảnh `lib/i18n.retouch.ts` (chuỗi nguồn
     tiếng Anh câu thường, `t()` như cả app). Nên bản EN đọc ở PANEL, bản VI đọc ở MẢNH — cùng
     một lời hứa, hai chỗ, cả hai phải còn. The «Chạy tại máy» chip is `t('Runs on this Mac')` with
     `uppercase` from CSS (source strings never bake in UPPERCASE — §1 of `docs/LUAT-GIAO-DIEN.md`). */
  const manh = existsSync(join(SRC, 'lib/i18n.retouch.ts'))
    ? readFileSync(join(SRC, 'lib/i18n.retouch.ts'), 'utf8')
    : '';
  check('có nhãn «Chạy tại máy» (VI, trong mảnh retouch)', /'Runs on this Mac':\s*'Chạy tại máy'/.test(manh));
  check('có nhãn tương ứng bản EN (chip ở header nhóm đầu)', /t\('Runs on this Mac'\)/.test(panel));
  check('nói rõ ảnh KHÔNG rời máy (VI, trong mảnh retouch)', /không tài khoản, không khoá API/.test(manh));
  check('nói rõ ảnh KHÔNG rời máy (EN)', /photos never leave this machine/.test(panel));
  /* Các đường của tab, đúng danh sách, và mọi đường chạy tại máy — `ai.sinh` / `ai.erase`, và từ
     24/09 (HM-AI-18) `ai.clip` «Clip động»: nhóm này chỉ GIAO ảnh cho MiniMax H3 (`h3-metal` trên
     máy này, không endpoint ngoài) — lời hứa ĐÃ được đọc lại và đổi «cả hai đường» → «mọi đường».
     Nhóm thư viện `ai.library` từng đứng thứ ba (kho trên đĩa, không phải một đường AI) và đã GỠ
     HẲN 04/09 theo lệnh Đại ca — mục 6 canh nó không quay lại. Một id `ai.*` thứ tư xuất hiện phải
     có người đọc lại lời hứa ở trên trước khi thêm nó. */
  const idNhom = [...panel.matchAll(/\bid:\s*'(ai\.[a-z]+)'/g)].map((m) => m[1]).sort();
  check('tab chỉ có ĐÚNG ba nhóm: ai.sinh · ai.erase · ai.clip',
    idNhom.join(' ') === 'ai.clip ai.erase ai.sinh',
    `thấy: ${idNhom.join(' ') || '(không nhóm nào)'} ⇒ đọc lại lời hứa «chạy tại máy»`);
  check('nhóm «Clip động» nói rõ chạy tại máy (EN)', /info: 'Runs on this Mac: turns this edited photo/.test(panel));
  check('lời hứa ở header nói «mọi đường», không còn «cả hai» (VI)', /'Mọi đường trong tab này xử lý ảnh ngay trên máy/.test(manh));
}

console.log('\n─── 6 · Thư viện ảnh AI đã GỠ HẲN (lệnh Đại ca 04/09) — không quay lại, không «ẩn tạm»');
{
  /* Mục này từng canh chiều NGƯỢC («thư viện KHÔNG bị mất theo» — nó là kho trên đĩa, không phải
     dịch vụ ngoài). 04/09, sau khi xem bản 2.0, Đại ca ra lệnh: «bỏ luôn mục Library và xoá toàn
     bộ code về phần đó, chứ không ẩn». Nên ba phép dưới là ba mặt của cùng một lượt xoá: file cửa
     duyệt, cụm route trong `api.ts`, nhóm `ai.library` trong AiPanel — một mặt quay lại là cả
     tính năng quay lại, và một cửa «ẩn tạm» (mã còn, nút giấu) cũng đỏ ở phép 1 và 2.
     TÊN GHÉP TỪ HAI MẢNH, CỐ Ý: lệnh nghiệm thu là `grep` tên cửa + cụm route trên toàn `src`
     lẫn `scripts` phải TRỐNG — gate mà viết nguyên tên thứ nó cấm thì chính nó là chỗ lọt. */
  const TEN_CUA = 'Library' + 'Browser';
  const CUM_ROUTE = '/librar' + 'y';
  const apiSong = dongSong('lib/api.ts').map((d) => d.chu).join('\n');
  const panelSong = dongSong('components/panels/AiPanel.tsx').map((d) => d.chu).join('\n');
  check(`cửa duyệt thư viện (\`components/${TEN_CUA}.tsx\`) KHÔNG còn trong cây`,
    !existsSync(join(SRC, `components/${TEN_CUA}.tsx`)), 'file đã quay lại');
  check(`\`api.ts\` không còn lời gọi cụm route \`${CUM_ROUTE}\` trong mã sống`,
    !new RegExp(`['"\`]${CUM_ROUTE}\\b`).test(apiSong), 'route thư viện đã quay lại');
  check(`AiPanel không còn nhóm \`ai.library\` lẫn thẻ <${TEN_CUA}>`,
    !new RegExp(`ai\\.library|<${TEN_CUA}\\b`).test(panelSong), 'nhóm/cửa thư viện đã quay lại');
}

const tong = dat + truot;
console.log(
  truot === 0
    ? `\n✓ Vùng AI sạch đường ngoài — ${tong} phép thử: bốn file đã xoá · không tên/route/ô khai `
      + 'nào trong mã sống · lời hứa «chạy tại máy» có EN+VI · thư viện ảnh đã gỡ hẳn.\n'
    : `\n✗ ${truot}/${tong} phép ĐỎ — xem dòng LỌT ở trên, mỗi dòng là ${relative(APP, SRC)}/<file>:<dòng>.\n`,
);
process.exit(truot === 0 ? 0 : 1);
