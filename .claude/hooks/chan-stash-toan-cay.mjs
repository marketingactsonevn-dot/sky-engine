#!/usr/bin/env node
// Blocks a WHOLE-TREE `git stash` (§P-1 and §K14 of `docs/BAY-CHUNG.md`): parallel sessions edit the same
// tree, and one whole-tree stash removes every session's uncommitted changes from disk. Repo-level PreToolUse
// (Bash) hook: exit 2 = block, stderr goes back to the agent. Path-scoped stash (`git stash push -- <your file>`)
// and read/apply commands (`list`, `show`, `apply`, `pop`, `drop`, …) stay allowed. Self-test: `node chan-stash-toan-cay.mjs --kiem`.

const TAO_MOI = new Set(['push', 'save']);
const TU = String.raw`(?:"[^"]*"|'[^']*'|\S+)`;
const GIT_STASH = new RegExp(String.raw`^(?:\w+=${TU}\s+)*(?:\S*/)?git\s+(?:(?:-C|-c|--git-dir|--work-tree)\s+${TU}\s+|--\S+\s+)*stash\b(.*)$`);

export function laStashToanCay(lenh) {
  // Chữ trong heredoc và trong ngoặc (thông điệp commit, echo) không phải lệnh — thay bằng một token rỗng nghĩa.
  const tron = lenh.replace(/<<-?\s*['"]?(\w+)['"]?[\s\S]*?\n\1(?=\s|$)/g, 'H').replace(/"[^"]*"|'[^']*'/g, 'Q');
  for (const doan of tron.split(/&&|\|\||[;|\n]/)) {
    const m = doan.trim().match(GIT_STASH);
    if (!m) continue;
    const phan = m[1].trim().split(/\s+/).filter(Boolean);
    const lenhCon = phan[0] ?? '';
    // Không lệnh con, hoặc mở đầu bằng cờ (`-u`, `-m msg`) = `push` ngầm.
    const taoMoi = !lenhCon || lenhCon.startsWith('-') || TAO_MOI.has(lenhCon);
    if (!taoMoi) continue;
    const gach = phan.indexOf('--');
    const coDuongDan = lenhCon !== 'save' && gach >= 0 && gach < phan.length - 1;
    if (!coDuongDan) return true;
  }
  return false;
}

if (process.argv.includes('--kiem')) {
  const chan = ['git stash', 'git stash -u', 'git stash push', 'git stash push -m "x"', 'git stash save wip',
    'cd app && git stash', 'git -C "/a b/c" stash', 'git stash push --', 'FOO=1 git stash -k', '/usr/bin/git stash'];
  const cho = ['git stash list', 'git stash show -p', 'git stash pop', 'git stash apply stash@{0}',
    'git stash push -- app/src/a.ts', 'git stash push -m wip -- engine/x.py', 'git status', 'echo git stash',
    'git log --grep stash', `echo '{"c":"cd a && git stash -u"}' | node x`, 'git commit -F - <<EOF\nx\ngit stash\nEOF'];
  const sai = [...chan.filter(c => !laStashToanCay(c)), ...cho.filter(c => laStashToanCay(c))];
  if (sai.length) { console.error('SAI:', sai); process.exit(1); }
  console.log(`chan-stash: ${chan.length} chặn + ${cho.length} cho ✓`);
  process.exit(0);
}

let vao = '';
process.stdin.on('data', d => { vao += d; });
process.stdin.on('end', () => {
  let lenh = '';
  try { lenh = JSON.parse(vao)?.tool_input?.command ?? ''; } catch { process.exit(0); }
  if (laStashToanCay(lenh)) {
    console.error('Chặn: `git stash` toàn cây (§K14 / §P-1 of docs/BAY-CHUNG.md) — xoá thay đổi chưa commit của MỌI phiên đang chạy. '
      + 'Stash đúng file của mình: `git stash push -- <đường dẫn>`; muốn so mã cũ: `git worktree add`.');
    process.exit(2);
  }
});
