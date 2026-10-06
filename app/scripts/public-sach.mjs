/**
 * `app/public/` CHỈ CHỨA FILE GIT THEO DÕI.
 *
 * Vite chép NGUYÊN thư mục `public/` vào `dist/`, và Tauri nhúng `dist/` vào binary của bản cài.
 * Một file đo tạm đặt ở đó (một video QA 44,7 MB bị `.gitignore` giấu, một liên kết mềm do bàn
 * cân Chrome quên dọn) vì thế đi thẳng vào mọi bản cài mà không ai nhìn thấy trong `git status`.
 *
 * Luật: mọi mục dưới `public/` phải là file thường mà git theo dõi. Không liên kết mềm (§C-40 của
 * `docs/BAY-NATIVE.md`: bàn đo tạo liên kết trong `public/` rồi chết giữa chừng là rác ở lại).
 * Người đọc luật này: `vite.config.ts` (chặn `vite build`) và `check-public.mjs` (gate tĩnh).
 *
 * DỰNG NGOÀI REPO: bản cài dựng trong sân `/tmp/sky-build` (không có `.git`, `docs/PHAT-HANH.md` §3). Khi
 * đó danh sách git lấy từ repo gốc qua biến `SKY_REPO` — sân được rsync `--delete` từ repo nên file lạ trong
 * `public/` của repo cũng nằm trong sân và vẫn bị bắt.
 */
import { execFileSync } from 'node:child_process';
import { lstatSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { timGit } from './tim-git.mjs';

/** Liệt kê đệ quy mọi mục dưới `goc`, trả đường tương đối + loại (không theo liên kết mềm). */
function lietKe(goc, thuMuc = goc, ra = []) {
  for (const ten of readdirSync(thuMuc)) {
    const p = join(thuMuc, ten);
    const st = lstatSync(p);
    if (st.isDirectory()) lietKe(goc, p, ra);
    else ra.push({ duong: relative(goc, p).split('\\').join('/'), lienKet: st.isSymbolicLink() });
  }
  return ra;
}

/** `git ls-files` của `public/` — trong chính `appDir`, hoặc (không phải repo) trong `$SKY_REPO/app`. */
function danhSachTheoDoi(git, appDir) {
  const doc = (cwd) => execFileSync(git, ['ls-files', '-z', '--', 'public'], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });
  let ra;
  try {
    ra = doc(appDir);
  } catch {
    if (!process.env.SKY_REPO) return null;
    ra = doc(join(process.env.SKY_REPO, 'app'));
  }
  return new Set(ra.split('\0').filter(Boolean).map((p) => p.replace(/^public\//, '')));
}

/**
 * Trả danh sách vi phạm (rỗng = sạch), hoặc `null` khi không có danh sách git để so (máy không có
 * `git` chạy được, hoặc dựng ngoài repo mà thiếu `SKY_REPO`). `theoDoi` cho phép gate tiêm một danh sách git giả để tự chứng minh nó biết
 * đỏ; mặc định đọc `git ls-files` của chính thư mục.
 * @param {string} appDir thư mục `app/`
 * @param {{ theoDoi?: Set<string> }} [tuyChon]
 * @returns {{ duong: string, vi: string }[] | null}
 */
export function soatPublic(appDir, tuyChon = {}) {
  const goc = join(appDir, 'public');
  let theoDoi = tuyChon.theoDoi;
  if (!theoDoi) {
    const git = timGit();
    if (!git) return null;
    theoDoi = danhSachTheoDoi(git, appDir);
    if (!theoDoi) return null;
  }
  const loi = [];
  for (const { duong, lienKet } of lietKe(goc)) {
    if (lienKet) loi.push({ duong, vi: 'liên kết mềm' });
    else if (!theoDoi.has(duong)) loi.push({ duong, vi: 'git không theo dõi' });
  }
  return loi;
}
