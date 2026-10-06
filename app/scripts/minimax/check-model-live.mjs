#!/usr/bin/env node
/**
 * GATE `check:minimax:live` — khói MẠNG THẬT, chạy TAY trước mỗi lần đóng
 * DMG (cùng nhịp check:download:live). ĐƯỢC MIỄN khỏi check:tatca trong MIEN_TRU của
 * check-tatca.mjs — lý do vật lý: cần internet + Hugging Face sống.
 *
 * Soát ba điều CHO MỖI GÓI trong manifest, KHÔNG tải một shard .safetensors nào:
 *   1. tree API của revision pin còn resolve (repo không bị đổi tên/xoá/ẩn);
 *   2. tải được file metadata TÍ HON chính thức: model_index.json (vài trăm byte) — đúng
 *      size manifest;
 *   3. URL resolve của một shard lớn trả HTTP 302/200 qua HEAD (không kéo body).
 *
 * WHY «EVERY PACK», NOT ONLY FL2VA: both packs are in real use (FL2VA 134 G + Ref2VA 134 G, and the
 * Reference mode runs for real), so an unwatched pack could silently die on Hugging Face until a user
 * presses download. The gate READS the pack list FROM the manifest — a third pack added to the
 * manifest is watched automatically, just as `check:tatca` reads package.json instead of a
 * hand-copied list.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const m = JSON.parse(readFileSync(join(APP, 'src/minimax/core/modelManifest.generated.json'), 'utf8'));
let loi = 0;
const fail = (x) => { console.error(`✗ ${x}`); loi += 1; };
const pass = (x) => console.log(`PASS ${x}`);

/* Thư mục con trên repo = tiền tố path của gói trong manifest (`FL2VA/…`, `Ref2VA/…`). Suy TỪ
   manifest chứ không chép tên: tên gói viết hoa thế nào là việc của repo upstream. */
const thuMucGoi = (goi) => goi.files[0].path.split('/')[0];

for (const [ten, goi] of Object.entries(m.packages)) {
  const thuMuc = thuMucGoi(goi);

  // 1. tree API revision pin.
  const tree = await fetch(`https://huggingface.co/api/models/${m.repo}/tree/${m.revision}/${thuMuc}`);
  if (!tree.ok) fail(`[${ten}] tree API HTTP ${tree.status} — revision pin còn sống không?`);
  else pass(`MODEL_LIVE_TREE_RESOLVES(${ten})`);

  // 2. model_index.json tí hon — tải trọn, so size manifest.
  const mi = goi.files.find((f) => f.path === `${thuMuc}/model_index.json` || f.path === 'model_index.json');
  if (!mi) fail(`[${ten}] manifest thiếu model_index.json`);
  else {
    const res = await fetch(mi.url);
    const body = res.ok ? Buffer.from(await res.arrayBuffer()) : null;
    if (!res.ok) fail(`[${ten}] model_index.json HTTP ${res.status}`);
    else if (body.length !== mi.size) fail(`[${ten}] model_index.json ${body.length} byte ≠ manifest ${mi.size}`);
    else pass(`MODEL_LIVE_MODEL_INDEX(${ten}) — ${body.length} byte`);
  }

  // 3. HEAD một shard lớn — chỉ header, KHÔNG body (luật: gate live không kéo .safetensors).
  const shard = goi.files.find((f) => f.path.endsWith('.safetensors'));
  if (!shard) fail(`[${ten}] manifest không có shard .safetensors nào để HEAD`);
  else {
    const head = await fetch(shard.url, { method: 'HEAD', redirect: 'follow' });
    if (!head.ok) fail(`[${ten}] HEAD shard HTTP ${head.status}`);
    else {
      const len = Number(head.headers.get('content-length') ?? 0);
      if (len !== shard.size) fail(`[${ten}] Content-Length shard ${len} ≠ manifest ${shard.size}`);
      else pass(`MODEL_LIVE_SHARD_HEAD_SIZE(${ten})`);
    }
  }
}

/* Máy quét không câm: manifest phải có ÍT NHẤT hai gói. Vòng lặp trên chạy 0 lượt vẫn «xanh»,
   nên phép này là thứ duy nhất chặn ca manifest rỗng/bị cắt còn một gói. */
const soGoi = Object.keys(m.packages).length;
if (soGoi < 2) fail(`manifest chỉ khai ${soGoi} gói — MiniMax H3 có FL2VA + Ref2VA, thiếu gói là gate câm`);
else pass(`MODEL_LIVE_DU_GOI (${soGoi} gói: ${Object.keys(m.packages).join(', ')})`);

if (loi) { console.error(`✗ check:minimax:live — ${loi} lỗi`); process.exit(1); }
console.log(`✓ check:minimax:live — ${soGoi * 3 + 1} phép trên ${soGoi} gói (mạng thật)`);
