/**
 * CÂU LỆNH LÔ KHÔNG MỞ APP — hàm thuần dựng câu lệnh `engine/tools/sky_lo.py` cho Config Hub (HM-KT-21).
 *
 * App KHÔNG chạy lệnh này (luật «không tiến trình nền tự chạy khi chưa có lệnh»): Hub chỉ DỰNG câu lệnh
 * đúng đường python + đường lệnh của engine đang chạy (`GET /lo-khong-app`) để Boss chép sang Terminal
 * và chạy qua đêm / để canh thư mục tether khi app đã đóng.
 *
 * Mã preset của app (`<tab>/<tên file>`, đúng `TabPreset.id`) là mã lệnh nhận — một vật, không đặt lại.
 * Định dạng + chất lượng đọc từ mục «Xuất» của Hub (`exportSettings`), cùng nguồn với hộp Xuất và ⌘E.
 * Gate `check:lo:khongapp` cho Python đọc lại đúng argv hàm này dựng (tên cờ, lựa chọn) và cho `sh`
 * tách lại câu lệnh đã bọc nháy (đường có dấu cách, dấu nháy, tiếng Việt).
 */

export type CheDoLo = 'xuat' | 'canh';

export interface CauHinhLenhLo {
  /** `sys.executable` của engine — bản cài là python trong `.app`. */
  python: string;
  /** Đường tuyệt đối tới `tools/sky_lo.py`. */
  lenh: string;
  cheDo: CheDoLo;
  vao: string;
  ra: string;
  /** Mã preset theo thứ tự áp (thứ tự tab của Rail). */
  presetIds: readonly string[];
  dinhDang: 'jpg' | 'png' | 'tiff';
  chatLuong: number;
}

/** argv đầy đủ (kể cả python) — thứ Python sẽ nhận, trước khi bọc nháy cho shell. */
export function argvLenhLo(c: CauHinhLenhLo): string[] {
  const argv = [c.python, c.lenh, c.cheDo, '--vao', c.vao, '--ra', c.ra];
  for (const id of c.presetIds) argv.push('--preset', id);
  argv.push('--dinh-dang', c.dinhDang);
  if (c.dinhDang === 'jpg') argv.push('--chat-luong', String(Math.round(c.chatLuong)));
  return argv;
}

/** Bọc nháy POSIX: chữ an toàn giữ nguyên, còn lại `'…'` với `'` → `'\''`. zsh/bash của macOS đều hiểu. */
export function nhayShell(s: string): string {
  if (s !== '' && /^[A-Za-z0-9_@%+=:,./-]+$/.test(s)) return s;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

export function cauLenhLo(c: CauHinhLenhLo): string {
  return argvLenhLo(c).map(nhayShell).join(' ');
}

/**
 * `canh` mà thư mục ra nằm TRONG thư mục vào là ảnh ra thành ảnh vào — lệnh từ chối (mã 2); Hub nói
 * trước. So theo đường chữ (đã bỏ `/` cuối) — cùng phép lệnh làm sau `resolve()`, trừ symlink.
 */
export function raNamTrongVao(vao: string, ra: string): boolean {
  const bo = (s: string) => s.replace(/\/+$/, '');
  const v = bo(vao.trim());
  const r = bo(ra.trim());
  return v !== '' && r !== '' && (r === v || r.startsWith(`${v}/`));
}
