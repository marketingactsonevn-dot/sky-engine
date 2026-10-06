/**
 * SÁU VẬT TỪ ĐIỂN, ĐỌC LÚC CHẠY — một chỗ duy nhất dựng lại đúng thứ `translate()` dùng.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY (12/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Từ điển VI được ghép bằng `{ ...VI, ...VI_MANH_CUT, ...VI_MANH_DOWNLOAD, ...VI_MANH_HUB,
 * ...VI_MANH_RETOUCH, ...VI_MANH_SHELL }`. Một cổng muốn hỏi «khoá này khai ở đâu, giá trị là
 * gì» thì phải dựng lại đúng sáu vật ấy — và phần khó nằm ở vật ĐẦU: `VI` trong `i18n.ts` không
 * import thẳng được, vì `export` của file ấy là từ điển ĐÃ GHÉP. Phải bóc literal gốc (từ
 * `const VI…= {` tới dòng spread đầu tiên), ghi ra một module tạm, rồi để trình biên dịch đọc nó.
 *
 * Hai cổng `check-i18n-vacham.ts` và `check-i18n-chinhta.ts` ra đời cùng ngày và **chép nguyên
 * khối ấy**: cùng mốc `const VI: Record<string, string> = {`, cùng mốc `\n  ...VI_MANH_CUT,`,
 * cùng lối ghi module tạm. Hai bản chép của một sự thật là hai cơ hội để lệch — và đây đúng là
 * cái luật mà chính hai cổng ấy sinh ra để canh, chỉ khác tầng: chúng canh từ điển khỏi có hai
 * nhà, mà bản thân chúng lại có hai nhà. Cổng thứ ba sẽ chép lần thứ ba.
 *
 * VÌ SAO DỌN THƯ MỤC TẠM TRONG `finally`: máy này là máy Boss đang làm việc — không để lại rác,
 * kể cả khi lượt chạy chết giữa chừng.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const LIB = resolve(HERE, '..', '..', 'src', 'lib');

/** Tên sáu file từ điển, đã sắp — dùng để đối chứng «cổng có nhìn đủ sáu vật không». */
export function tenSauFile(): string[] {
  return readdirSync(LIB)
    .filter((f) => /^i18n(\.[a-z-]+)?\.ts$/.test(f))
    .sort();
}

export interface SauVat {
  /** Thân literal gốc của `i18n.ts` (chưa gồm năm dòng spread) — dạng CHỮ, để bóc khoá bằng regex. */
  thanLiteral: string;
  /** Vị trí ký tự nơi literal mở, để quy số dòng của khoá về số dòng THẬT trong `i18n.ts`. */
  moLiteral: number;
  /** Nguyên văn `i18n.ts`, cho người gọi nào cần đếm dòng. */
  nguonGoc: string;
  /** Sáu vật LÚC CHẠY, theo đúng thứ tự spread — vật sau đè vật trước. */
  tuDien: Array<[string, Record<string, string>]>;
}

/**
 * Dựng lại sáu vật. Ném khi mốc bóc literal không còn khớp — đó là lúc `i18n.ts` đổi hình dạng,
 * và một cổng đoán bừa lúc ấy còn tệ hơn một cổng chịu đỏ.
 */
export async function docSauVat(tenTam: string): Promise<SauVat> {
  const nguonGoc = readFileSync(join(LIB, 'i18n.ts'), 'utf8');
  const moLiteral = nguonGoc.indexOf('const VI: Record<string, string> = {');
  const dongSpread = nguonGoc.indexOf('\n  ...VI_MANH_CUT,');
  if (moLiteral < 0 || dongSpread < 0 || dongSpread < moLiteral) {
    throw new Error(
      'không tìm thấy literal `const VI = {…}` hoặc khối spread trong i18n.ts — cập nhật lại mốc của `tudien-luc-chay.ts`',
    );
  }
  const thanLiteral = nguonGoc.slice(nguonGoc.indexOf('{', moLiteral) + 1, dongSpread);

  const thuMucTam = mkdtempSync(join(tmpdir(), `sky-i18n-${tenTam}-`));
  let VI_GOC: Record<string, string>;
  try {
    const fileTam = join(thuMucTam, 'goc.ts');
    writeFileSync(fileTam, `export const VI_GOC: Record<string, string> = {${thanLiteral}};\n`, 'utf8');
    ({ VI_GOC } = await import(`file://${fileTam}`));
  } finally {
    rmSync(thuMucTam, { recursive: true, force: true });
  }

  const { VI_MANH_CUT } = await import('../../src/lib/i18n.cut');
  const { VI_MANH_DOWNLOAD } = await import('../../src/lib/i18n.download');
  const { VI_MANH_HUB } = await import('../../src/lib/i18n.hub');
  const { VI_MANH_MINIMAX } = await import('../../src/lib/i18n.minimax');
  const { VI_MANH_RETOUCH } = await import('../../src/lib/i18n.retouch');
  const { VI_MANH_SHELL } = await import('../../src/lib/i18n.shell');

  return {
    thanLiteral,
    moLiteral,
    nguonGoc,
    tuDien: [
      ['i18n.ts', VI_GOC],
      ['i18n.cut.ts', VI_MANH_CUT],
      ['i18n.download.ts', VI_MANH_DOWNLOAD],
      ['i18n.hub.ts', VI_MANH_HUB],
      ['i18n.minimax.ts', VI_MANH_MINIMAX],
      ['i18n.retouch.ts', VI_MANH_RETOUCH],
      ['i18n.shell.ts', VI_MANH_SHELL],
    ],
  };
}
