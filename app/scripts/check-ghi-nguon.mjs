/**
 * LICENCE AND SOURCE-RECORD GATE — `npm run check:ghinguon`. Six checks on the `vendor/` tree.
 *
 * WHY: the licence records were wrong three times, always the same way: the writer declared from memory
 * or from a narrow search instead of reading the file on disk in the same pass. An old commit message called
 * GPUPixel "MIT" while `vendor/gpupixel/LICENSE` is Apache License 2.0; a note then claimed `vendor/luts/`
 * had no `GHI-NGUON.md` because the search went one level too shallow; and `.gitignore` re-included notes
 * only at level 2, so the pack notes had never been committed. The rule is `docs/BAY-CHUNG.md` §C-10;
 * this file is that rule as a runnable check. `check-bundle.mjs` only counts `.cube` files in the installer
 * against the library; it does not know the source records exist.
 *
 * TRAPS THIS GATE BLOCKS, AND TRAPS IT MUST AVOID ITSELF
 * ① `vendor/` is deliberately outside the repo (the `.cube` library and external repos). CI, a fresh clone
 *    or an export without `.git` lacks it. A check that reads untracked content prints «⊘ BỎ QUA» (skipped)
 *    and exits 0, never ✓. A false red blocks every release; a false ✓ is worse, because it turns "nobody
 *    checked" into "checked". The `GHI-NGUON.md` files are tracked, so G-1/G-2 run on every machine.
 * ② Reading the licence by scanning the WHOLE file backfires: `vendor/gpupixel/GHI-NGUON.md` keeps a
 *    correction line that contains "MIT". A raw scan goes red on a sentence that retells a fixed mistake,
 *    and the only way back to green would be deleting the explanation. So G-5 reads ONLY the declared cell
 *    of the table (row label «Licence»/«License», or the older «Giấy phép»), and a negative control pins it.
 * ③ Exact matching of licence names is just as brittle. G-5 matches licence-family KEYWORDS
 *    ("Apache License" + "Version 2.0"), not a strict regex.
 * ④ `film-luts` ships a `LICENSE` that is MIT while the LUT data is CC BY-SA 4.0. They differ ON PURPOSE
 *    (MIT covers the packager's work; CC BY-SA covers Pat David's data). "Fixing" one to match the other
 *    erases the provenance chain. So this pack is not a G-5 pair; G-6 requires its identifying string at
 *    BOTH ends instead.
 * ⑤ EMPTY SET: "every file is valid" passes when no file is found, and "every row matches" passes when
 *    the table parses to 0 rows. Both places count first, and the negative controls at the end of the file
 *    make both scanners bark.
 *
 * WHAT THIS GATE DOES NOT CHECK
 *   · Whether a `.cube` really is that author's LUT. Not machine-checkable.
 *   · Whether the `.cube` library leaked into Git history. `git check-ignore` answers the opposite question
 *     ("is a source record swallowed?"); for this one, stop yourself before `git add`.
 *   · In-app credits (Apache-2.0 §4 on a public release). The app has no About/Credits screen yet;
 *     `vendor/luts/GHI-NGUON.md` §"If the app is released publicly" keeps the to-do list until it exists.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { timKhoLutHoacNull } from './tim-kho-lut.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GOC = resolve(APP, '..');
/* Reuse the build's own library locator (`tim-kho-lut.mjs`) instead of retyping `'../vendor/luts'`:
   two sources of truth for one path is exactly the trap that file exists to remove. */
const KHO_LUT = timKhoLutHoacNull(APP);
const VENDOR = KHO_LUT ? dirname(KHO_LUT) : join(GOC, 'vendor');
const CHI_MUC = join(VENDOR, 'luts', 'GHI-NGUON.md');

/** Three outcomes per check. "Skipped" is its own class and is NEVER merged into "passed". */
const loi = [];
const boQua = [];
const dat = [];
const camGate = [];

/** Print repo-relative paths; a dev machine's absolute path tells the log reader nothing. */
const rel = (p) => relative(GOC, p) || p;

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   SCANNERS — pure functions, so the negative controls at the end can make them bark.
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Count `.cube` files under a tree, the same way `check-bundle.mjs` does, so the two gates can never
 * produce two different counts for the same library.
 * @param {string} dir
 * @returns {number}
 */
function demCube(dir) {
  return readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith('.cube')).length;
}

/**
 * Read the index table in `vendor/luts/GHI-NGUON.md`.
 *
 * Accepts every markdown row whose second cell is an INTEGER (first cell = pack name), and reads the total
 * row («TOTAL», or the older «TỔNG») separately. Header and separator rows drop out because their second
 * cell is not a number.
 *
 * @param {string} text
 * @returns {{ dong: { ten: string, so: number, o: string[] }[], tong: number | null }}
 */
function docBangChiMuc(text) {
  const dong = [];
  let tong = null;
  for (const raw of text.split('\n')) {
    if (!raw.trim().startsWith('|')) continue;
    const o = raw.split('|').slice(1, -1).map((s) => s.trim());
    if (o.length < 2) continue;
    const ten = o[0].replace(/[`*]/g, '').trim();
    const so = o[1].replace(/[`*\s]/g, '');
    if (/^(TOTAL|TỔNG)$/i.test(ten)) {
      tong = /^\d+$/.test(so) ? Number(so) : null;
      continue;
    }
    if (!/^\d+$/.test(so)) continue;
    dong.push({ ten, so: Number(so), o });
  }
  return { dong, tong };
}

/**
 * The DECLARED licence cell of a source record: the table row whose first cell is «Licence»/«License»
 * (or the older «Giấy phép»), and ONLY that row.
 *
 * Why not scan the whole file: see trap ② above. Returns `null` when there is no such row; "declares
 * nothing" is a valid answer and must stay distinguishable from "declares the wrong thing".
 *
 * @param {string} text
 * @returns {string | null}
 */
function oKhaiGiayPhep(text) {
  for (const raw of text.split('\n')) {
    if (!raw.trim().startsWith('|')) continue;
    const o = raw.split('|').slice(1, -1).map((s) => s.trim());
    if (o.length < 2) continue;
    if (/^(licen[cs]e|giấy phép)$/i.test(o[0].replace(/[`*]/g, '').trim())) return o[1];
  }
  return null;
}

/**
 * The three licence families this repo uses. Matched by KEYWORD (trap ③), not exactly.
 * `khai` matches the name in the declared cell; `dau` are the marks that MUST be readable in the LICENSE file.
 */
const HO_GIAY_PHEP = [
  { ten: 'Apache-2.0', khai: /Apache(\s+License)?[\s-]*2\.0/i, dau: [/Apache License/i, /Version\s+2\.0/i] },
  { ten: 'MIT', khai: /\bMIT\b/, dau: [/MIT License/i] },
  { ten: 'CC BY-SA 4.0', khai: /CC\s*BY-SA\s*4\.0/i, dau: [/Attribution-ShareAlike/i] },
];

/**
 * Does the declared cell match the LICENSE text on disk?
 * @param {string} oKhai  content of the source record's licence cell
 * @param {string} vanBan content of the LICENSE file
 * @returns {{ ok: boolean, ho: string | null, thieu: string[] }}
 */
function soKhopHo(oKhai, vanBan) {
  const ho = HO_GIAY_PHEP.filter((h) => h.khai.test(oKhai));
  if (ho.length === 0) return { ok: false, ho: null, thieu: [] };
  const thieu = [];
  for (const h of ho) {
    for (const d of h.dau) if (!d.test(vanBan)) thieu.push(`${h.ten}: LICENSE không có ${d}`);
  }
  return { ok: thieu.length === 0, ho: ho.map((h) => h.ten).join(' + '), thieu };
}

/**
 * Every `GHI-NGUON.md` under `goc`, at most `sauToiDa` levels deep.
 *
 * Depth 3 covers `vendor/<repo>/…` and `vendor/luts/<pack>/…`, and keeps the scanner out of the `.cube`
 * library and the external repos' `res/` trees. A search one level too shallow is exactly how a pack note
 * was once reported missing, so this number is a fact, not a rounding.
 *
 * @param {string} goc
 * @param {number} sauToiDa
 * @returns {string[]}
 */
function timGhiNguon(goc, sauToiDa) {
  /** @type {string[]} */ const thay = [];
  /** @param {string} d @param {number} sau */
  const di = (d, sau) => {
    /** @type {import('node:fs').Dirent[]} */ let muc;
    try {
      muc = readdirSync(d, { withFileTypes: true });
    } catch {
      return; // an unreadable folder means "nothing here", not a gate error
    }
    for (const m of muc) {
      if (m.name === 'GHI-NGUON.md' && m.isFile()) thay.push(join(d, m.name));
      else if (m.isDirectory() && sau < sauToiDa && !m.name.startsWith('.')) di(join(d, m.name), sau + 1);
    }
  };
  di(goc, 1);
  return thay.sort();
}

/** Is this repo a Git working tree? `git check-ignore` is meaningless otherwise. */
function coGit() {
  const r = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: GOC, encoding: 'utf8' });
  return r.status === 0 && String(r.stdout).trim() === 'true';
}

/**
 * Is `duong` swallowed by the ignore rules of repo `cwd`? Decided BY THE RULES, not by the index (see the
 * `--no-index` warning at G-2). A separate function so control ⑤ can make it bark on a tiny Git repo built
 * in a temp folder; buried inside the loop, that flag could drop out unnoticed, and then the gate is green
 * forever.
 *
 * @param {string} cwd
 * @param {string} duong
 * @returns {boolean}
 */
function biCheBoiGitignore(cwd, duong) {
  return spawnSync('git', ['check-ignore', '-q', '--no-index', duong], { cwd }).status === 0;
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   G-1 · THE LIBRARY INDEX MUST EXIST AND MUST PARSE AS A TABLE.
   Each pack has its own note; the index is the one place that sees the whole library.
   The file is tracked ⇒ this check ALWAYS runs, even on a machine without `.cube` files.
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
/** @type {{ dong: { ten: string, so: number, o: string[] }[], tong: number | null } | null} */
let bang = null;
if (!existsSync(CHI_MUC)) {
  loi.push(
    `G-1 · thiếu ${rel(CHI_MUC)} — kho LUT không có chỉ mục gộp. Ba pack có note riêng nhưng ` +
      'không ai trả lời được «tổng bao nhiêu .cube, pack nào cấm phát hành» trong một lần đọc.',
  );
} else {
  const text = readFileSync(CHI_MUC, 'utf8');
  bang = docBangChiMuc(text);
  if (bang.dong.length === 0) {
    loi.push(`G-1 · ${rel(CHI_MUC)} có mặt nhưng KHÔNG đọc ra dòng pack nào — bảng chỉ mục hỏng định dạng.`);
    bang = null;
  } else if (bang.tong === null) {
    loi.push(`G-1 · ${rel(CHI_MUC)} thiếu hàng **TOTAL** — mất chốt cộng, mỗi dòng đúng mà tổng sai vẫn lọt.`);
  } else {
    dat.push(`G-1 chỉ mục gộp: ${bang.dong.length} pack · TỔNG khai ${bang.tong}`);
  }
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   G-2 · NO SOURCE RECORD MAY BE SWALLOWED BY `.gitignore`.
   Before this gate, three pack notes sat outside the repo for over a month with no visible sign: the files
   were on the dev disk and `git status` was clean. `git check-ignore -q` exit 0 means IGNORED ⇒ red. The
   sense is inverted and easy to misread, so a negative control at the end pins it.

   ⚠️ `--no-index` IS NOT DECORATION; without it this check is completely blind, and the first version of
   this gate was blind exactly that way (caught by a red control, not by eye). By default `git check-ignore`
   consults the index and silently skips tracked paths. Every `GHI-NGUON.md` is tracked, so it answers "not
   ignored" for ANY `.gitignore`, even one with the negation lines deleted. With `--no-index` it reports
   the rule that swallows the file. The question here is a fresh clone's question ("do the ignore rules let
   this file into the repo?"), and a fresh clone has no index to lean on.

   (The glob pattern is not written here because its star-slash would close this block comment. Read
   `.gitignore` §vendor directly.) */
{
  const files = timGhiNguon(VENDOR, 3);
  if (!coGit()) {
    boQua.push('G-2 · không phải cây git đang làm việc — `git check-ignore` không có nghĩa ở đây');
  } else if (files.length < 2) {
    /* EMPTY-SET guard (trap ⑤): "no file is ignored" passes cleanly when 0 files are found. */
    loi.push(
      `G-2 · chỉ tìm thấy ${files.length} file GHI-NGUON.md dưới ${rel(VENDOR)} — quá ít để phép này ` +
        'có nghĩa (đợi tối thiểu 2: gpupixel + chỉ mục luts). Máy quét hỏng, hoặc cây vendor đã bị dọn.',
    );
  } else {
    const biChe = files.filter((f) => biCheBoiGitignore(GOC, f));
    if (biChe.length) {
      loi.push(
        `G-2 · ${biChe.length}/${files.length} file ghi nguồn BỊ .gitignore che ⇒ clone mới là mất sạch:\n` +
          biChe.map((f) => `        ${rel(f)}`).join('\n') +
          '\n        Sửa bằng dòng phủ định trong .gitignore §vendor — ĐỪNG nới `vendor/*`, ' +
          'nới sai là cả kho .cube trôi vào lịch sử git và không gỡ lại được.',
      );
    } else {
      dat.push(`G-2 .gitignore: ${files.length} file ghi nguồn, không cái nào bị che`);
    }
  }
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   G-3 · EVERY PACK ON DISK HAS ITS OWN NOTE **AND** AN INDEX ROW — both directions.
   This blocks a new `.cube` pack dropped into `vendor/luts/` without a declared source. The reverse (the
   table lists a pack that does not exist) is also red: a row pointing at nothing is a false record.
   Reads untracked content ⇒ ⊘ when the library is absent (trap ①).
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
if (!KHO_LUT) {
  boQua.push('G-3 · không có vendor/luts trên máy này (kho .cube cố ý nằm ngoài kho mã)');
} else if (!bang) {
  boQua.push('G-3 · không đọc được bảng chỉ mục (G-1 đã đỏ) — không so được');
} else {
  const packDia = readdirSync(KHO_LUT, { withFileTypes: true })
    .filter((m) => m.isDirectory() && !m.name.startsWith('.'))
    .map((m) => m.name)
    .sort();
  if (packDia.length === 0) {
    loi.push(`G-3 · ${rel(KHO_LUT)} có mặt nhưng không có pack nào bên trong — không đo được gì.`);
  } else {
    const tenBang = new Set(bang.dong.map((d) => d.ten));
    for (const p of packDia) {
      if (!existsSync(join(KHO_LUT, p, 'GHI-NGUON.md'))) {
        loi.push(`G-3 · pack \`${p}\` không có GHI-NGUON.md riêng — kho mang LUT không truy được nguồn.`);
      }
      if (!tenBang.has(p)) {
        loi.push(`G-3 · pack \`${p}\` có trên đĩa nhưng KHÔNG có dòng trong ${rel(CHI_MUC)}.`);
      }
    }
    for (const d of bang.dong) {
      if (!packDia.includes(d.ten)) {
        loi.push(`G-3 · chỉ mục khai pack \`${d.ten}\` nhưng ${rel(KHO_LUT)} không có thư mục ấy.`);
      }
    }
    if (!loi.some((l) => l.startsWith('G-3'))) {
      dat.push(`G-3 pack ↔ chỉ mục khớp hai chiều: ${packDia.join(' · ')}`);
    }
  }
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   G-4 · `.cube` COUNTS IN THE TABLE MUST MATCH THE DISK — per row, and the total row.
   The total is checked TWICE: against the sum of the rows, and against an INDEPENDENT count of the whole
   tree. Two routes to one number, so a hand-addition error cannot slip through.
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
/* Packs SKY bakes itself from code in Git (HM-FC-03). Missing files here mean "not baked yet", not "source
   lost". G-4 is still RED (an installer without the 8 looks really lacks them), but it names the fix. */
const PACK_TU_SINH = {
  'sky-cuoi': 'engine/.venv/bin/python -u app/scripts/gen_look_cuoi.py',
};
if (!KHO_LUT) {
  boQua.push('G-4 · không có vendor/luts trên máy này — không đếm được .cube');
} else if (!bang) {
  boQua.push('G-4 · không đọc được bảng chỉ mục (G-1 đã đỏ)');
} else if (demCube(KHO_LUT) === 0) {
  /* CLEAN CLONE (trap ①, the easiest case to miss): the notes are tracked, so `vendor/luts/` and the pack
     folders STILL EXIST after `git clone`; only the `.cube` files do not. Asking "does vendor/luts exist"
     would turn this red on every CI machine and fresh clone, blocking every release. The right question is
     "is the `.cube` library present", and the answer is the count. */
  boQua.push('G-4 · kho .cube chưa có trên máy này (clone sạch chỉ mang file ghi nguồn, không mang kho LUT)');
} else {
  let lech = 0;
  let cong = 0;
  for (const d of bang.dong) {
    const dir = join(KHO_LUT, d.ten);
    if (!existsSync(dir)) continue; // G-3 already reported the row that points at nothing
    const that = demCube(dir);
    cong += that;
    if (that !== d.so) {
      const sinh = PACK_TU_SINH[d.ten];
      loi.push(
        `G-4 · \`${d.ten}\`: chỉ mục khai ${d.so} file .cube, đĩa có ${that}.` +
          (sinh ? ` Pack này SKY tự sinh (nằm ngoài git) — chạy \`${sinh}\` từ gốc repo.` : ''),
      );
      lech += 1;
    }
  }
  const tongDia = demCube(KHO_LUT);
  if (bang.tong !== null && bang.tong !== tongDia) {
    loi.push(`G-4 · hàng TỔNG khai ${bang.tong}, đếm cả cây ${rel(KHO_LUT)} ra ${tongDia}.`);
    lech += 1;
  }
  if (bang.tong !== null && bang.tong !== cong) {
    loi.push(`G-4 · hàng TỔNG khai ${bang.tong} nhưng cộng các dòng ra ${cong} — sai phép cộng trong sổ.`);
    lech += 1;
  }
  if (lech === 0) {
    dat.push(
      `G-4 số .cube khớp đĩa: ${bang.dong.map((d) => `${d.ten} ${d.so}`).join(' · ')} · TỔNG ${tongDia}`,
    );
  }
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   G-5 · THE LICENCE DECLARED IN A NOTE MUST MATCH THE TEXT OF THE `LICENSE` FILE NEXT TO IT.
   §C-10 as a runnable check. The table below deliberately lists ONLY pairs where the `LICENSE` on disk
   really is the legal basis for what we use; see trap ④ about `film-luts`.
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
const CAP_LICENSE = [
  {
    note: join(VENDOR, 'gpupixel', 'GHI-NGUON.md'),
    license: join(VENDOR, 'gpupixel', 'LICENSE'),
    viSao: 'bản cài từ 2.4 mang LUT trắng da nướng từ res/lookup_*.png của họ — Apache-2.0 §4 ràng buộc thật',
  },
];
{
  let chay = 0;
  for (const c of CAP_LICENSE) {
    if (!existsSync(c.note) || !existsSync(c.license)) {
      boQua.push(`G-5 · thiếu ${rel(existsSync(c.note) ? c.license : c.note)} trên máy này`);
      continue;
    }
    chay += 1;
    const oKhai = oKhaiGiayPhep(readFileSync(c.note, 'utf8'));
    if (oKhai === null) {
      loi.push(`G-5 · ${rel(c.note)} không có hàng «| Licence | … |» — không khai gì để mà đối chiếu.`);
      continue;
    }
    const r = soKhopHo(oKhai, readFileSync(c.license, 'utf8'));
    if (r.ho === null) {
      loi.push(`G-5 · ${rel(c.note)} khai «${oKhai}» — không nhận ra họ giấy phép nào. Thêm họ vào HO_GIAY_PHEP.`);
    } else if (!r.ok) {
      loi.push(
        `G-5 · ${rel(c.note)} khai «${oKhai}» (${r.ho}) nhưng ${rel(c.license)} KHÔNG phải thứ đó:\n` +
          r.thieu.map((t) => `        ${t}`).join('\n') +
          `\n        (${c.viSao}) — §C-10: khai giấy phép phải \`cat\` file trên đĩa trong chính lượt viết.`,
      );
    } else {
      dat.push(`G-5 ${rel(c.note)} khai ${r.ho} — khớp ${rel(c.license)}`);
    }
  }
  if (chay === 0 && CAP_LICENSE.length > 0) {
    boQua.push('G-5 · không cặp note↔LICENSE nào có đủ trên máy này');
  }
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   G-6 · ONE FACT, TWO PLACES — THE IDENTIFYING STRING MUST SURVIVE IN BOTH.
   The index summarises the pack notes, so the same statement lives in two places ("no two sources of truth
   for one number" is §C-8). Full text cannot be compared, so each pack pins exactly ONE string whose loss
   would drop the constraint itself.
   This table is maintained by hand, so it must not rot: a pack listed here but missing on disk ⇒ RED,
   never a silent skip.
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
const CHOT_PACK = {
  'film-luts': {
    dau: 'CC BY-SA 4.0',
    viSao:
      'LICENSE trong pack là MIT của người ĐÓNG GÓI (Yahia); dữ liệu LUT là của Pat David, CC BY-SA 4.0. ' +
      'Mất chuỗi này là mất luôn nghĩa vụ ghi công — và là mất chuỗi truy nguồn ba tầng',
  },
  melanin: {
    dau: 'internal use',
    viSao: 'không có văn bản license nào; chỉ lệnh «app dùng nội bộ» 31/07 làm nó hợp lệ',
  },
  seoul: {
    dau: 'Personal Use',
    viSao: 'bản free ghi đúng hai chữ ấy — mất nó là bản cài công khai mang 7 file cấm redistribute',
  },
  'sky-cuoi': {
    dau: 'gen_look_cuoi.py',
    viSao:
      'tám look SKY tự nướng, file .cube nằm ngoài git — mất tên script là mất cách dựng lại chúng, ' +
      'và người sau tưởng đây là một pack tải về không rõ nguồn',
  },
};
if (!KHO_LUT) {
  boQua.push('G-6 · không có vendor/luts trên máy này — không đọc được note của pack');
} else if (!bang) {
  boQua.push('G-6 · không đọc được bảng chỉ mục (G-1 đã đỏ)');
} else {
  let xong = 0;
  for (const [pack, chot] of Object.entries(CHOT_PACK)) {
    const note = join(KHO_LUT, pack, 'GHI-NGUON.md');
    if (!existsSync(note)) {
      loi.push(
        `G-6 · bảng CHOT_PACK khai pack \`${pack}\` nhưng ${rel(note)} không có — bảng chép tay đã mục. ` +
          'Sửa bảng trong check-ghi-nguon.mjs cùng lượt với việc gỡ pack, đừng để nó im lặng vô nghĩa.',
      );
      continue;
    }
    const trongNote = readFileSync(note, 'utf8').toLowerCase().includes(chot.dau.toLowerCase());
    const hang = bang.dong.find((d) => d.ten === pack);
    const trongBang = hang ? hang.o.join(' ').toLowerCase().includes(chot.dau.toLowerCase()) : false;
    if (!trongNote) loi.push(`G-6 · ${rel(note)} không còn chuỗi «${chot.dau}» — ${chot.viSao}.`);
    if (!hang) continue; // G-3 already reported it
    if (!trongBang) loi.push(`G-6 · dòng \`${pack}\` trong ${rel(CHI_MUC)} không còn «${chot.dau}» — ${chot.viSao}.`);
    if (trongNote && trongBang) xong += 1;
  }
  if (xong === Object.keys(CHOT_PACK).length) {
    dat.push(`G-6 chuỗi định danh còn ở cả note lẫn chỉ mục: ${Object.keys(CHOT_PACK).join(' · ')}`);
  }
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   NEGATIVE CONTROLS — repo rule: a scanner that cannot bark is a MUTE gate, worse than a red one.
   The six checks above all have the form "every X is valid", which passes cleanly when a scanner returns
   nothing. This block feeds broken data to those same functions and REQUIRES them to catch it.
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
let soDoiChung = 0;
{
  /**
   * One assertion of this block: ALWAYS counted, recorded in `camGate` only when it fails.
   *
   * The count is printed by machine, not typed into the summary, so it cannot drift from the number of
   * controls that actually run.
   *
   * @param {boolean} dung
   * @param {string} msg
   */
  const doi = (dung, msg) => {
    soDoiChung += 1;
    if (!dung) camGate.push(msg);
  };

  /* ① The table reader must READ numbers, not invent them, must tell "no total row" apart, and must
     accept the total row under both labels. */
  const gia = ['| pack | số | ghi chú |', '|---|---|---|', '| `xyz` | 295 | gì đó |'].join('\n');
  const rGia = docBangChiMuc(gia);
  doi(
    rGia.dong.length === 1 && rGia.dong[0].ten === 'xyz' && rGia.dong[0].so === 295,
    'docBangChiMuc: không đọc đúng một dòng pack 295 từ bảng giả',
  );
  doi(rGia.tong === null, 'docBangChiMuc: bảng KHÔNG có hàng TỔNG mà vẫn khai có tổng');
  doi(docBangChiMuc('không có bảng nào ở đây').dong.length === 0, 'docBangChiMuc: sinh dòng từ văn bản không có bảng');
  doi(docBangChiMuc(`${gia}\n| **TOTAL** | **295** | |`).tong === 295, 'docBangChiMuc: không đọc được hàng **TOTAL**');
  doi(docBangChiMuc(`${gia}\n| **TỔNG** | **295** | |`).tong === 295, 'docBangChiMuc: không đọc được hàng **TỔNG** cũ');

  /* ② The licence-cell reader must take THE TABLE CELL and must NOT swallow a correction outside the table
     (trap ②), rebuilt in the shape of `vendor/gpupixel/GHI-NGUON.md`: a table declaring Apache, and below it
     a sentence retelling that an old commit message said "MIT".

     ⚠️ The first version of this control read the REAL file and required "Apache" in its cell. Wrong class:
     it pinned the CONTENT of a data file inside a BEHAVIOUR test. Editing the file to stage an error then
     reported "MUTE GATE" instead of "wrong record", and a real licence change upstream would misfire the same
     way. Synthetic text is the only way to ask one question: does the scanner stick to the table cell?
     What the real file declares is G-5's question, and G-5 reads the real disk. */
  const vanGia = [
    '| Item | Value |',
    '|---|---|',
    '| Repo | `github.com/someone/library` |',
    '| **Licence** | **Apache License 2.0** (`vendor/x/LICENSE`) |',
    '',
    '⚠️ **Correction:** an old commit message called this licence «MIT». It is Apache-2.0.',
  ].join('\n');
  const oGia = oKhaiGiayPhep(vanGia);
  doi(oGia !== null && /Apache/i.test(oGia), 'oKhaiGiayPhep: không lấy đúng ô khai giấy phép của bảng giả');
  doi(
    oGia !== null && !/\bMIT\b/.test(oGia),
    'oKhaiGiayPhep: nuốt cả đoạn đính chính chứa chữ MIT vào ô khai — sẽ đỏ oan vì một câu kể chuyện',
  );
  doi(
    oKhaiGiayPhep('no table here, only the word licence') === null,
    'oKhaiGiayPhep: bịa ra ô khai từ văn bản không có bảng',
  );
  doi(
    oKhaiGiayPhep('| **License** | **MIT** |') === '**MIT**' &&
      oKhaiGiayPhep('| **Giấy phép** | **MIT** |') === '**MIT**',
    'oKhaiGiayPhep: không nhận nhãn «License» hoặc nhãn cũ «Giấy phép»',
  );

  /* ③ Family matching must go RED when a note declares MIT but LICENSE is Apache (the old mislabelled
     commit, rebuilt). The Apache text is inline (no disk read) so this control runs without vendor/. */
  const APACHE = 'Apache License\n  Version 2.0, January 2004\n  http://www.apache.org/licenses/';
  doi(!soKhopHo('**MIT**', APACHE).ok, 'soKhopHo: khai MIT trên văn bản Apache mà vẫn ĐẠT (lỗi c2803e0 lọt)');
  doi(soKhopHo('**Apache License 2.0**', APACHE).ok, 'soKhopHo: khai Apache đúng mà lại trượt — đỏ oan');
  doi(soKhopHo('giấy phép gì đó', APACHE).ho === null, 'soKhopHo: nhận bừa họ giấy phép từ chuỗi không tên');

  /* ⑤ THE IGNORE-RULE READER MUST BARK, on a tiny Git repo built in a temp folder with the exact shape that
     once bit: ignore rules down to level three, and an ALREADY-TRACKED source record under them. "Already
     tracked" is the costly part: it is the only case that separates `--no-index` from its absence. Drop the
     flag and Git silently answers "not ignored", this control stays quiet, and the gate is mute.
     A real repo instead of comparing command strings: a string compare only proves the code still has the
     text, not that the behaviour is still right (same rule as `check:lut:kho`: exercise the branch with real
     folders in a temp area). */
  if (coGit()) {
    const san = mkdtempSync(join(tmpdir(), 'sky-ghinguon-'));
    try {
      const im = (a) => spawnSync('git', a, { cwd: san, stdio: 'ignore' });
      mkdirSync(join(san, 'v', 'x', 'y'), { recursive: true });
      writeFileSync(join(san, '.gitignore'), 'v/*\n!v/*/\nv/*/*\n');
      writeFileSync(join(san, 'v', 'x', 'y', 'GHI-NGUON.md'), 'nguồn\n');
      im(['init', '-q']);
      im(['add', '-f', 'v/x/y/GHI-NGUON.md']); // force into the index, the same state as the real notes
      doi(
        biCheBoiGitignore(san, 'v/x/y/GHI-NGUON.md'),
        'biCheBoiGitignore: file ghi nguồn nằm dưới luật che ba tầng mà KHÔNG bị coi là bị che — ' +
          'gần như chắc chắn là cờ --no-index đã rơi mất, và khi ấy G-2 xanh vĩnh viễn trên mọi .gitignore',
      );
      doi(
        !biCheBoiGitignore(san, '.gitignore'),
        'biCheBoiGitignore: báo bừa «bị che» cho một file không luật nào chạm tới',
      );
    } finally {
      rmSync(san, { recursive: true, force: true });
    }
  }

  /* ④ The file finder must go DEEP ENOUGH; missing level three is how a pack note was once reported missing. */
  if (existsSync(VENDOR)) {
    doi(
      timGhiNguon(VENDOR, 3).length > timGhiNguon(VENDOR, 2).length,
      'timGhiNguon: sâu 3 không tìm thêm được file nào so với sâu 2 — hoặc máy quét hỏng, ' +
        'hoặc ba note của pack đã biến mất khỏi thư mục con của vendor/luts',
    );
  }
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   REPORT — print all three classes. "Skipped" must be VISIBLE on every run, or it quietly becomes
   "forgotten" (same rule as the MIEN_TRU table of check:tatca).
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
for (const d of dat) console.log(`  ✓ ${d}`);
for (const b of boQua) console.log(`  ⊘ BỎ QUA — ${b}`);

if (camGate.length) {
  console.error(`✗ GATE CÂM — ${camGate.length} máy quét không làm việc:`);
  for (const c of camGate) console.error('  ' + c);
  process.exit(1);
}
if (loi.length) {
  console.error(`✗ ${loi.length} lỗi sổ ghi nguồn / giấy phép:`);
  for (const l of loi) console.error('  ' + l);
  console.error('\n  Luật: docs/BAY-CHUNG.md §C-10 · Chỉ mục: vendor/luts/GHI-NGUON.md');
  process.exit(1);
}
console.log(
  `✓ ghi nguồn: ${dat.length} phép ✓ · ${boQua.length} ⊘ bỏ qua · ` +
    'chỉ mục gộp, .gitignore không nuốt note, pack ↔ chỉ mục hai chiều, số .cube khớp đĩa, ' +
    `giấy phép khai khớp LICENSE, chuỗi định danh còn cả hai đầu — ${soDoiChung} đối chứng âm đều sủa.`,
);
