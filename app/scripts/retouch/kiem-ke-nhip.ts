/**
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * KIỂM KÊ `setInterval` — hàng rào cấu trúc cho §A-13 (12/09) · dùng bởi `check:pin` PIN-07
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO MỘT PHÉP ĐẾM TĨNH, CẠNH MỘT PHÉP HÀNH VI. PIN-06 dựng một `<ProgressAsymptote>` thật,
 * che cửa sổ, và đòi 0 nhịp — đó là phép thử HÀNH VI, và nó thắng mọi bảng số. Nhưng nó chứng
 * minh được đúng MỘT chỗ. Cái đã xảy ra ở kho này là chuyện khác: §A-13 viết ngày 30/08, thi
 * hành đúng một chỗ (vòng /health), rồi mười ba chỗ `setInterval` khác ra đời trong mười hai
 * ngày mà không ai bị chặn. `check:pin` xanh suốt, vì cả năm phép của nó đo app RẢNH — mà mọi
 * `setInterval` của kho chỉ SINH RA khi có việc chạy.
 *
 * Nên phép này không đo pin. Nó trả lời đúng một câu: **«có mấy vật cùng mang sự thật lúc-này-
 * có-nên-tiêu-nhịp-không?»** Câu trả lời phải là MỘT (`lib/nhipKhiHien.ts`), cộng với những chỗ
 * được MIỄN kèm lý do viết ra thành chữ ngay dưới đây. Chỗ thứ mười lăm không khai là ĐỎ.
 *
 * ĐO 12/09: trước mũi này `app/src` có 14 chỗ `setInterval` ở 13 file (đếm sau khi BÓC chú
 * thích — chú thích trong kho này dài và có nhắc tên hàm, đếm bằng `grep` trần ra số khác).
 * Sau mũi: 4 chỗ, tất cả đều có tên trong bảng MIỄN dưới. 24/09: 7 chỗ ở 5 file — `doHieuSuat.tsx`
 * vào kho 19/09 với 3 chỗ không khai và PIN-07 đỏ năm ngày không ai thấy (`check:pin` là lá của
 * `check:tatca`, cổng cha không chạy); nay đã khai.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * BÓC CHÚ THÍCH VÀ CHUỖI trước khi đếm.
 *
 * Không phải cho đẹp: kho này chú thích dài và gọi thẳng tên hàm trong chú thích (chính file
 * `nhipKhiHien.ts` nhắc `setInterval` bốn lần trong lời giải thích). Một phép đếm không bóc chú
 * thích sẽ báo động vì một câu văn — và cổng nào báo động vì văn thì người ta tắt nó.
 */
export function bocChuThich(src: string): string {
  let ra = '';
  let i = 0;
  const n = src.length;
  let trong: string | null = null;
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (trong) {
      if (c === '\\') { ra += '  '; i += 2; continue; }
      if (c === trong) trong = null;
      ra += c === '\n' ? '\n' : ' ';
      i += 1;
      continue;
    }
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') { ra += ' '; i += 1; } continue; }
    if (c === '/' && d === '*') {
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { ra += src[i] === '\n' ? '\n' : ' '; i += 1; }
      ra += '  '; i += 2; continue;
    }
    if (c === '"' || c === "'" || c === '`') { trong = c; ra += c; i += 1; continue; }
    ra += c;
    i += 1;
  }
  return ra;
}

export interface ChoNhip { file: string; dong: number }

/** Mọi chỗ gọi `setInterval` trong một cây nguồn, chú thích và chuỗi đã bóc. */
export function quetNhip(goc: string): ChoNhip[] {
  const ra: ChoNhip[] = [];
  const di = (thuMuc: string): void => {
    for (const ten of readdirSync(thuMuc).sort()) {
      const p = join(thuMuc, ten);
      if (statSync(p).isDirectory()) { di(p); continue; }
      if (!/\.(ts|tsx|js|jsx|mjs)$/.test(ten)) continue;
      bocChuThich(readFileSync(p, 'utf8')).split('\n').forEach((dong, k) => {
        if (/\bsetInterval\s*\(/.test(dong)) ra.push({ file: relative(goc, p), dong: k + 1 });
      });
    }
  };
  di(goc);
  return ra;
}

/**
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * BẢNG MIỄN — mỗi dòng là một LỜI KHAI, không phải một chỗ trống để điền
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * Muốn thêm một dòng ở đây thì phải viết được VÌ SAO chỗ ấy không đi qua `moNhip` được. Nếu lý
 * do nghe như «tiện hơn» thì nó không phải lý do — dùng `moNhip`.
 */
export const MIEN: Record<string, { so: number; viSao: string }> = {
  'lib/nhipKhiHien.ts': {
    so: 1,
    viSao: 'CHÍNH LÀ tay cầm. Đây là vật duy nhất được phép mang sự thật «lúc này có nên tiêu nhịp không».',
  },
  'components/LiquifyOverlay.tsx': {
    so: 1,
    viSao:
      'Đồng hồ `Flow` của MỘT NÉT VẼ, sống đúng từ pointerdown tới pointerup/pointercancel/blur ' +
      '(xem `batDau`/`ketThuc`). Nó KHÔNG vẽ màn hình — nó DẬP DẤU vào ảnh theo thời gian trôi, ' +
      'tức nó là kết quả chứ không phải trang trí. Cửa sổ bị che giữa nét thì `blur` đã chốt nét ' +
      'và xoá đồng hồ rồi; ngủ thêm ở đây chỉ đổi được số dấu của một nét đang vẽ — tức đổi ẢNH RA.',
  },
  'cut/tukiem/doPB.tsx': {
    so: 1,
    viSao: 'BÀN ĐO tự-kiểm: `setInterval` ở đây để ĐẾM NHỊP. Cho nó ngủ là bàn đo tự bịt mắt mình.',
  },
  'cut/tukiem/doTocDo.tsx': {
    so: 1,
    viSao: 'BÀN ĐO tự-kiểm, cùng lý do với `doPB.tsx`.',
  },
  'cut/tukiem/doHieuSuat.tsx': {
    so: 3,
    viSao:
      'BÀN ĐO tự-kiểm `?kichban=hieusuat` (19/09; `samplePcm` thêm 22/09), cùng lý do với `doPB.tsx`/`doTocDo.tsx`: ' +
      'ba bộ LẤY MẪU nhịp cố định — `samplePcm` (100 ms, chẩn đoán PCM quanh mỗi mối nối), `doGiuTiengDai` ' +
      '(250 ms, 24 s phát qua vòng 20 s của «giữ đường tiếng»), bước H `mauBed` (50 ms, đầu đọc dải nhạc so với ' +
      'playhead). Mảng mẫu CHÍNH LÀ số đo, và tiếng vẫn phát khi cửa sổ bị che — cho chúng ngủ là bàn đo tự bịt ' +
      'mắt. Mỗi cái sống đúng một lượt phát đo rồi bị `clearInterval`; không có query thì nhánh ấy không tồn tại.',
  },
  'cut/tukiem/doTocDoRamp.tsx': {
    so: 2,
    viSao:
      'BÀN ĐO tự-kiểm `?kichban=tocdoramp`: hai bộ lấy mẫu nhịp cố định (`batNhipGiay` 1 s ghi nhịp tim + ẩn/hiện ' +
      'và `phatVaDo` 100 ms đọc thước/nguồn/playbackRate lúc phát ramp), cùng lý do với `doTocDo.tsx`/`doHieuSuat.tsx`.',
  },
  'cut/tukiem/doWmNen.tsx': {
    so: 1,
    viSao:
      'BÀN ĐO tự-kiểm `?kichban=wmnen`: bộ lấy mẫu `mauChip` (100 ms, dọn ngay sau 1,2 s bằng `clearInterval`) để ' +
      'ghi rAF + trạng thái ẩn/focus quanh cú bấm chip nền; không có query thì nhánh này không tồn tại.',
  },
};

export interface PhanQuyet { ok: boolean; lyDo: string[] }

/**
 * PHÁN QUYẾT trên một bảng kiểm kê. Tách khỏi `quetNhip` CỐ Ý: nhờ vậy `check:pin` chạy được
 * đối chứng đỏ bằng cách đưa vào một bảng GIẢ có chỗ chưa khai, mà không phải rải file rác vào
 * `src/` rồi hy vọng dọn sạch.
 */
export function phanXet(cho: ChoNhip[]): PhanQuyet {
  const lyDo: string[] = [];
  const dem = new Map<string, number>();
  for (const c of cho) dem.set(c.file, (dem.get(c.file) ?? 0) + 1);
  for (const [file, so] of [...dem].sort()) {
    const m = MIEN[file];
    if (!m) {
      lyDo.push(`${file}: ${so} chỗ \`setInterval\` CHƯA KHAI — dùng \`moNhip\`/\`useNhipKhiHien\`, hoặc khai vào MIEN kèm lý do`);
      continue;
    }
    if (m.so !== so) lyDo.push(`${file}: khai ${m.so} chỗ, đếm được ${so}`);
  }
  for (const file of Object.keys(MIEN)) {
    if (!dem.has(file)) lyDo.push(`${file}: khai trong MIEN nhưng KHÔNG còn chỗ nào — gỡ dòng khai đi (bảng miễn ôi là bảng miễn nói dối)`);
  }
  return { ok: lyDo.length === 0, lyDo };
}
