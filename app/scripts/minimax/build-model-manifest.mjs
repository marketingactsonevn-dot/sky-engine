#!/usr/bin/env node
/**
 * SINH MANIFEST MODEL MINIMAX H3 — generates the MiniMax H3 model manifest.
 *
 * WHY GENERATE-AND-CHECK-IN instead of asking Hugging Face at run time: production must never
 * «query main and download arbitrary files» — a release pins ONE revision, and that revision's
 * file list is IMMUTABLE by git's definition. Generate once, verify with a gate
 * (check-model-manifest.mjs), check in the JSON; Rust (include_str!) and TS read the SAME file,
 * so two lists can never diverge.
 *
 * Script này CHỈ chạy tay khi nâng revision (đổi PINNED_REVISION ở đây + trong Rust + gate),
 * KHÔNG nằm trong check:tatca (cần mạng thật). Nó không tải một byte weight nào — chỉ đọc
 * tree API (metadata: path + size).
 *
 * HARD RULE: only the two packs FL2VA/Ref2VA + the root model_index.json. The original Diffusers
 * folders (text_encoder/ transformer/ transformer_ref/ vae/ audio_vae/) must NOT enter the
 * manifest — they are what turns 288 GB into 498 GB. Note: FL2VA/text_encoder (INSIDE a pack)
 * is valid; the ban applies only to prefixes at the repo ROOT.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'MiniMaxAI/MiniMax-H3';
const REVISION = '42ed227ee7df40d41602854ae760620d6eb651fe';
const PACKAGES = ['FL2VA', 'Ref2VA'];

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(APP, 'src', 'minimax', 'core', 'modelManifest.generated.json');

/** Tree API trả tối đa ~1000 mục/trang, trang sau nằm trong header Link rel="next". */
async function fetchTree(prefix) {
  const out = [];
  let url = `https://huggingface.co/api/models/${REPO}/tree/${REVISION}/${prefix}?recursive=true&expand=false`;
  while (url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} khi đọc tree ${url}`);
    const page = await res.json();
    out.push(...page);
    const link = res.headers.get('link') ?? '';
    const next = link.match(/<([^>]+)>;\s*rel="next"/);
    url = next ? next[1] : null;
  }
  return out;
}

/** Chuẩn hoá một entry file của tree API về đúng khuôn manifest. */
function normalize(entry) {
  return {
    path: entry.path,
    size: entry.size,
    // ?download=true makes the CDN answer with Content-Disposition: attachment.
    url: `https://huggingface.co/${REPO}/resolve/${REVISION}/${encodeURI(entry.path)}?download=true`,
  };
}

// model_index.json at the repo ROOT — h3_load_dir requires it (original checkpoint layout) and it is
// part of the model folder contract. Its size comes from paths-info (POST, metadata only).
async function fetchRootModelIndex() {
  const res = await fetch(`https://huggingface.co/api/models/${REPO}/paths-info/${REVISION}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ paths: ['model_index.json'] }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} khi đọc paths-info model_index.json`);
  const [entry] = await res.json();
  if (!entry || entry.type !== 'file') throw new Error('model_index.json không có ở revision pin');
  return normalize(entry);
}

const manifest = {
  repo: REPO,
  revision: REVISION,
  packages: {},
};

const rootIndex = await fetchRootModelIndex();

for (const prefix of PACKAGES) {
  const tree = await fetchTree(prefix);
  const files = tree
    .filter((e) => e.type === 'file')
    .map(normalize)
    // model_index.json gốc thuộc CẢ HAI gói: gói nào tải xong trước thì đặt nó; downloader
    // phía Rust bỏ qua file final đã đúng size nên gói thứ hai không tải lại.
    .concat([rootIndex])
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const totalBytes = files.reduce((s, f) => s + f.size, 0);
  manifest.packages[prefix.toLowerCase()] = { prefix, files, totalBytes };
  console.log(`${prefix}: ${files.length} file · ${(totalBytes / 1e9).toFixed(1)} GB`);
}

writeFileSync(OUT, JSON.stringify(manifest, null, 2) + '\n');
console.log(`✓ đã ghi ${OUT}`);
