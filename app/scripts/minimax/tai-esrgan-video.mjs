#!/usr/bin/env node
/**
 * TẢI TRỌNG SỐ PHÓNG TO VIDEO AI (TAY-B7, 26/09) — `realesr-general-x4v3.onnx`, ~4,9 MB. Công cụ
 * chạy TAY, KHÔNG phải gate (không mang tên check:*).
 *
 * VÌ SAO KHÔNG ĐI QUA NÚT TẢI CỦA APP: nút ấy (`esrgan_tai_trong_so` → `kho_model::tai`) cần một app
 * đang mở. Script này là bản sao ĐÚNG ba luật của nó, không thêm luật nào:
 *   1. Nguồn · số byte · SHA-256 đọc từ DÒNG CATALOG của `src-tauri/src/esrgan.rs` (`TRONG_SO`) —
 *      một nguồn, không chép tay; catalog đổi thì script theo.
 *   2. Cùng argv curl của `lenh_curl` (`-L --fail --retry 3 --retry-delay 2 --continue-at -`), ghi
 *      `<kho>/<tên>.dangtai`; `.dangtai` dài hơn file thật = rác ⇒ xoá, tải lại.
 *   3. Chỉ đổi tên sang tên thật khi ĐÚNG độ dài VÀ đúng SHA-256 (`/usr/bin/shasum -a 256`); sai băm ⇒
 *      xoá bản tải, thoát khác 0.
 * Kho = kho mặc định của họ `esrgan` (`KHO_CHUNG`), trừ khi `esrgan-settings.json` trỏ nơi khác —
 * script KHÔNG đọc cài đặt đó: có cài đặt thì dừng và nói ra (đừng ghi nhầm kho).
 *
 * Xuất xứ (ghi lại ở đây theo lệnh 26/09 — nguồn · giấy phép · băm cạnh script tải):
 *   nguồn     https://huggingface.co/CoderViking/realesr-general-x4v3-onnx (bản xuất ONNX của
 *             `realesr-general-x4v3` trong `xinntao/Real-ESRGAN` v0.2.5.0)
 *   giấy phép BSD-3-Clause (Real-ESRGAN)
 *   byte      4 866 417 · sha256 1940a93ee08283a0a7286183186357b1688fe9fa8ede74604b424586aaddf112
 *   (hai số do catalog canh — script in lại số THẬT đã kiểm cùng commit HF `x-repo-commit`.)
 *
 * Chạy:  node scripts/minimax/tai-esrgan-video.mjs
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RS = readFileSync(join(APP, 'src-tauri/src/esrgan.rs'), 'utf8');
const TEN = /pub const TEN_MODEL_VIDEO: &str = "([^"]+)";/.exec(RS)?.[1];
const KHO = /const KHO_CHUNG: &str = "([^"]+)";/.exec(RS)?.[1];
const dong = TEN && new RegExp(
  `ten: "${TEN.replace(/[.]/g, '\\.')}",\\s*byte: ([\\d_]+),\\s*sha256: "([0-9a-f]{64})",\\s*url: "([^"]+)"`,
).exec(RS);
if (!TEN || !KHO || !dong) {
  console.error('không đọc được dòng catalog của model video trong esrgan.rs');
  process.exit(2);
}
const BYTE = Number(dong[1].replaceAll('_', ''));
const SHA = dong[2];
const URL = dong[3];

// Cùng đường với `kho_model::duong_cai_dat` (`~/Library/Application Support/SKY Engine/<ten_cai_dat>`).
const caiDat = join(homedir(), 'Library/Application Support/SKY Engine/esrgan-settings.json');
if (existsSync(caiDat)) {
  console.error(`có ${caiDat} — kho có thể không phải ${KHO}; tải bằng nút trong app`);
  process.exit(2);
}

const dich = join(KHO, TEN);
const part = `${dich}.dangtai`;
const co = (p) => (existsSync(p) ? statSync(p).size : -1);
if (co(dich) === BYTE) {
  console.log(`đã có ${dich} đúng ${BYTE} byte — không tải lại`);
} else {
  mkdirSync(KHO, { recursive: true });
  if (co(part) > BYTE) rmSync(part);
  const curl = spawnSync('/usr/bin/curl', ['-L', '--fail', '--retry', '3', '--retry-delay', '2',
    '--continue-at', '-', '--output', part, URL], { stdio: 'inherit' });
  if (curl.status !== 0) {
    console.error(`curl hỏng (mã ${curl.status}) — .dangtai ở lại để lần sau nối tiếp`);
    process.exit(1);
  }
  if (co(part) !== BYTE) {
    if (co(part) > BYTE) rmSync(part);
    console.error(`thiếu/thừa byte: ${co(part)} ≠ ${BYTE}`);
    process.exit(1);
  }
}
// Đã cài đúng cỡ ⇒ băm CHÍNH file đã cài; một `.dangtai` cũ nằm cạnh (nút tải của app dùng cùng tên) là của
// lượt khác — không băm, không xoá (review 26/09: bản cũ băm nó ⇒ «SAI BĂM» oan, model đúng không được kiểm).
const kiem = co(dich) === BYTE ? dich : part;
const bam = spawnSync('/usr/bin/shasum', ['-a', '256', kiem], { encoding: 'utf8' }).stdout.split(/\s+/)[0];
if (bam !== SHA) {
  if (kiem === part) rmSync(part);
  console.error(`SAI BĂM ${kiem}: ${bam} ≠ ${SHA}`);
  process.exit(1);
}
if (kiem === part) renameSync(part, dich);
// Commit HF đang phục vụ `resolve/main` — ghi lại để lượt sau biết byte này đến từ đâu.
const dau = spawnSync('/usr/bin/curl', ['-sIL', URL], { encoding: 'utf8' }).stdout ?? '';
const commit = /x-repo-commit:\s*([0-9a-f]+)/i.exec(dau)?.[1] ?? 'không đọc được';
console.log(JSON.stringify({ file: dich, byte: statSync(dich).size, sha256: bam, url: URL, hfCommit: commit,
  licence: 'BSD-3-Clause' }));
