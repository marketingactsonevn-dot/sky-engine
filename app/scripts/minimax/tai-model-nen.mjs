#!/usr/bin/env node
/**
 * TẢI NỀN pack model MiniMax — công cụ chạy TAY/nohup, KHÔNG phải gate (không mang tên
 * check:* nên check:tatca không đụng).
 *
 * VÌ SAO TỒN TẠI: bản tải 144 GB đầu tiên chạy QUA ĐÊM trước khi app có mặt trên máy —
 * downloader trong app (Rust, minimax/download.rs) và script này dùng CÙNG manifest pin,
 * CÙNG layout `.downloads/<gói>/<rel>.part`, CÙNG arg curl (`--continue-at -`), nên hai bên
 * tiếp sức nhau vô điều kiện: script tải dở → app resume; app tải dở → script resume.
 *
 * An toàn như bản Rust: verify size TỪNG file trước khi rename atomic về final; thừa byte là
 * xoá part + dừng (nguồn lệch revision thì không cố); thiếu byte thì thử lại có trần.
 *
 * Chạy:  node scripts/minimax/tai-model-nen.mjs [fl2va|ref2va]
 * Dừng:  kill <pid trong tien-do.json> — .part ở lại, lần sau resume đúng offset.
 * Theo dõi: <modelRoot>/.downloads/<GÓI>/tien-do.json (ghi mỗi 5s) + tai-model-nen.log.
 */
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const manifest = JSON.parse(readFileSync(join(APP, 'src/minimax/core/modelManifest.generated.json'), 'utf8'));
const goiId = (process.argv[2] ?? 'fl2va').toLowerCase();
const goi = manifest.packages[goiId];
if (!goi) { console.error(`gói lạ '${goiId}' — chỉ có fl2va/ref2va`); process.exit(2); }

// The DEFAULT model store — must match Rust's paths::kho_mac_dinh.
const ROOT = join(homedir(), 'Library/Application Support/SKY Engine/Models/MiniMax-H3');
const SAN = join(ROOT, '.downloads', goi.prefix);
const TIEN_DO = join(SAN, 'tien-do.json');
const LOG = join(SAN, 'tai-model-nen.log');
mkdirSync(SAN, { recursive: true });

const log = (m) => {
  const dong = `[${new Date().toISOString()}] ${m}\n`;
  appendFileSync(LOG, dong);
  console.log(dong.trimEnd());
};

/** Path an toàn — bản Node của paths::ghep_an_toan: từ chối segment rỗng/./../ backslash. */
const ghepAnToan = (root, rel) => {
  if (!rel || rel.includes('\\') || rel.startsWith('/') || rel.split('/').some((s) => !s || s === '.' || s === '..'))
    throw new Error(`path manifest bị chặn: '${rel}'`);
  return join(root, rel);
};
const relTrongGoi = (rel) => (rel.startsWith(`${goi.prefix}/`) ? rel.slice(goi.prefix.length + 1) : rel);

let doneBytes = 0;
let filesDone = 0;
const ghiTienDo = (file, fileBytes, fileTotal) => {
  writeFileSync(TIEN_DO, JSON.stringify({
    pid: process.pid,
    package: goiId,
    currentFile: file,
    fileDownloaded: fileBytes,
    fileTotal,
    packageDownloaded: doneBytes + fileBytes,
    packageTotal: goi.totalBytes,
    percent: Math.round(((doneBytes + fileBytes) / goi.totalBytes) * 1000) / 10,
    filesDone,
    filesTotal: goi.files.length,
    updatedAt: new Date().toISOString(),
  }, null, 2));
};

/** One curl run — EXACTLY Rust's arg vector, polling .part every 5 s. */
const curlMotLuot = (url, part, expected) => new Promise((ok) => {
  const c = spawn('/usr/bin/curl', ['-L', '--fail', '--retry', '3', '--retry-delay', '2', '--continue-at', '-', '--output', part, url], { stdio: 'ignore' });
  const nhip = setInterval(() => {
    const co = existsSync(part) ? statSync(part).size : 0;
    ghiTienDo(part, co, expected);
  }, 5000);
  c.on('exit', (ma) => { clearInterval(nhip); ok(ma); });
});

log(`bắt đầu gói ${goi.prefix}: ${goi.files.length} file · ${(goi.totalBytes / 1e9).toFixed(1)} GB → ${ROOT}`);
const t0 = Date.now();

for (const f of goi.files) {
  const finalPath = ghepAnToan(ROOT, f.path);
  if (existsSync(finalPath) && statSync(finalPath).size === f.size) {
    doneBytes += f.size;
    filesDone += 1;
    continue;
  }
  const part = `${ghepAnToan(SAN, relTrongGoi(f.path))}.part`;
  mkdirSync(dirname(part), { recursive: true });

  let xong = false;
  for (let lan = 1; lan <= 50 && !xong; lan += 1) {
    const daCo = existsSync(part) ? statSync(part).size : 0;
    log(`file ${filesDone + 1}/${goi.files.length} ${f.path} (${(f.size / 1e9).toFixed(2)} GB, .part sẵn ${(daCo / 1e6).toFixed(1)} MB, lượt ${lan})`);
    const ma = await curlMotLuot(f.url, part, f.size);
    const co = existsSync(part) ? statSync(part).size : 0;
    if (co === f.size) {
      mkdirSync(dirname(finalPath), { recursive: true });
      renameSync(part, finalPath);
      xong = true;
    } else if (co > f.size) {
      rmSync(part, { force: true });
      log(`✗ ${f.path} nhận ${co} > manifest ${f.size} — nguồn lệch revision? DỪNG.`);
      process.exit(1);
    } else {
      log(`  curl thoát mã ${ma}, mới ${(co / 1e6).toFixed(1)}/${(f.size / 1e6).toFixed(1)} MB — nghỉ 15s rồi resume`);
      await new Promise((okc) => setTimeout(okc, 15_000));
    }
  }
  if (!xong) { log(`✗ ${f.path} không xong sau 50 lượt — giữ .part, thoát để chạy lại sau.`); process.exit(1); }
  doneBytes += f.size;
  filesDone += 1;
  ghiTienDo('', 0, 0);
  const giay = (Date.now() - t0) / 1000;
  log(`✓ ${f.path} — tổng ${(doneBytes / 1e9).toFixed(1)}/${(goi.totalBytes / 1e9).toFixed(1)} GB, TB ${(doneBytes / 1e6 / giay).toFixed(1)} MB/s`);
}

log(`✓ TRỌN GÓI ${goi.prefix} — ${(goi.totalBytes / 1e9).toFixed(1)} GB trong ${((Date.now() - t0) / 60000).toFixed(0)} phút. App sẽ verify + probe h3 lượt tới.`);
