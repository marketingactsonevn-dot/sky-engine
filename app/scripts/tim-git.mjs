/**
 * TÌM MỘT `git` CHẠY ĐƯỢC.
 *
 * Trên máy macOS chưa bấm đồng ý giấy phép Xcode, `/usr/bin/git` là một cái vỏ chỉ in lời nhắc
 * rồi thoát 69 — gate gọi `git` trần sẽ tưởng kho không có git. Thứ tự thử: biến `SKY_GIT`, `git`
 * trên PATH, rồi hai chỗ cài git thật của Apple. Không cái nào chạy ⇒ `null`, người gọi tự quyết
 * đỏ hay bỏ qua.
 */
import { spawnSync } from 'node:child_process';

const UNG_VIEN = [
  process.env.SKY_GIT,
  'git',
  '/Applications/Xcode.app/Contents/Developer/usr/bin/git',
  '/Library/Developer/CommandLineTools/usr/bin/git',
].filter(Boolean);

let daTim;

/** @returns {string | null} */
export function timGit() {
  if (daTim !== undefined) return daTim;
  daTim = UNG_VIEN.find((g) => spawnSync(g, ['--version'], { stdio: 'ignore' }).status === 0) ?? null;
  return daTim;
}
