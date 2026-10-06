/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * SINH «CÔNG THỨC ẢNH MỚI + PHẠM VI TAB» CHO LỆNH LÔ KHÔNG MỞ APP — `engine/tools/sky_lo_cong_thuc.sinh.json`
 * (HM-KT-21)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * `engine/tools/sky_lo.py` áp preset tab lên ảnh RỒI xuất, không có app. Việc «áp preset» là của
 * APP: `makePhoto` cho ảnh vừa nạp `defaultParams()` (mang bản công thức HIỆN HÀNH), rồi
 * `applyTabPreset…` gọi `applySectionValues(params, section, preset.values)` — ghi TOÀN BỘ trường
 * trong phạm vi tab (`sectionFieldPaths`), khoá vắng thì về mặc định, khoá cũ rải qua `LEGACY_SPLIT`,
 * khoá ngoài phạm vi (nét cọ, đốm tắt, mặt riêng…) bị BỎ.
 *
 * Viết tay ba bảng ấy bằng Python là đẻ vật thứ hai (luật D.8): ngày recipe lên bản 7 hay tab Màu có
 * thêm nhóm, lệnh lô ra ảnh khác app mà không ai biết. Nên ba bảng được SINH từ chính mã app, và
 * Python chỉ chạy lại ĐÚNG vòng lặp của `applySectionValues` trên dữ liệu sinh.
 *
 * DÙNG:  npm run sinh:retouch:lo                                  (ghi lại file sinh)
 *        tsx scripts/retouch/sinh-lo-khong-app.ts --kiem          (chỉ so; lệch ⇒ thoát 1)
 *        tsx scripts/retouch/sinh-lo-khong-app.ts --ap a.json b.json
 *            → in `params` APP sẽ gửi cho ảnh VỪA NẠP được áp lần lượt các preset ấy (đường
 *              `makePhoto` + `applySectionValues` + `toPlainParams` THẬT). Gate `check:lo:khongapp`
 *              dùng nó làm «đường app» để so từng byte với lệnh Python.
 *
 * Tab của một file preset = TÊN THƯ MỤC chứa nó khi đó là một tab (đúng luật `GET /presets`: «thư
 * mục là sự thật, không phải trường trong file»), nếu không thì trường `section` trong file.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  LEGACY_SPLIT,
  SECTION_SCOPE,
  applySectionValues,
  defaultParams,
  sectionFieldPaths,
  toPlainParams,
  type SectionId,
} from '../../src/lib/types';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const FILE_SINH = join(APP, '../engine/tools/sky_lo_cong_thuc.sinh.json');

const TAB = Object.keys(SECTION_SCOPE) as SectionId[];

/** Nội dung file sinh — JSON thụt 1, khoá theo thứ tự chèn (ổn định giữa hai lần sinh). */
export function sinhNoiDung(): string {
  const phamVi: Record<string, string[]> = {};
  for (const tab of TAB) phamVi[tab] = sectionFieldPaths(tab);
  const tachCu: Record<string, string[]> = {};
  for (const [cu, moi] of Object.entries(LEGACY_SPLIT)) tachCu[cu] = [...moi];
  const du = {
    _sinh: 'FILE SINH — đừng sửa tay. `npm run sinh:retouch:lo` (app/scripts/retouch/sinh-lo-khong-app.ts).',
    // Cây params của ẢNH VỪA NẠP, đúng thứ app gửi `POST /jobs` (`toPlainParams(defaultParams())`).
    anhMoi: toPlainParams(defaultParams()),
    // `sectionFieldPaths(tab)` của từng tab — vòng lặp của `applySectionValues`.
    phamVi,
    // `LEGACY_SPLIT` — khoá cũ của preset phẳng → các khoá mới nhận cùng giá trị.
    tachCu,
  };
  return `${JSON.stringify(du, null, 1)}\n`;
}

interface PresetFile {
  section?: string;
  values?: Record<string, unknown>;
}

function tabCuaFile(duong: string, rec: PresetFile): SectionId {
  const thuMuc = basename(dirname(resolve(duong)));
  if ((TAB as string[]).includes(thuMuc)) return thuMuc as SectionId;
  if (rec.section && (TAB as string[]).includes(rec.section)) return rec.section as SectionId;
  throw new Error(`${duong}: không rõ tab của preset (thư mục «${thuMuc}», section «${rec.section ?? ''}»)`);
}

/** `params` app gửi cho một ảnh VỪA NẠP được áp lần lượt các preset (file) — đường app thật. */
export function apPresetNhuApp(files: string[]): Record<string, unknown> {
  let p = defaultParams();
  for (const f of files) {
    const rec = JSON.parse(readFileSync(f, 'utf8')) as PresetFile;
    p = applySectionValues(p, tabCuaFile(f, rec), rec.values ?? {});
  }
  return toPlainParams(p);
}

const laChinh = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (laChinh) {
  const i = process.argv.indexOf('--ap');
  if (i >= 0) {
    process.stdout.write(`${JSON.stringify(apPresetNhuApp(process.argv.slice(i + 1)))}\n`);
    process.exit(0);
  }
  const moi = sinhNoiDung();
  let cu = '';
  try {
    cu = readFileSync(FILE_SINH, 'utf8');
  } catch {
    cu = '';
  }
  if (process.argv.includes('--kiem')) {
    if (cu !== moi) {
      console.error(`✗ ${FILE_SINH} LỆCH mã app (types.ts) — chạy \`npm run sinh:retouch:lo\` rồi commit.`);
      process.exit(1);
    }
    console.log(`✓ file sinh lệnh lô khớp mã app (${TAB.length} tab, ${moi.length} byte)`);
    process.exit(0);
  }
  if (cu !== moi) writeFileSync(FILE_SINH, moi);
  console.log(`${cu === moi ? '= không đổi' : '✎ đã ghi'} ${FILE_SINH}`);
}
