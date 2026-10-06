#!/usr/bin/env node
/**
 * SERVER HTTP RANGE GIẢ cho gate check:minimax:model-download.
 *
 * Phục vụ MỘT file fixture tất định 16 MiB sinh TRONG BỘ NHỚ theo công thức lặp — không
 * check-in một file nhị phân nào vào git (luật của plan). Cùng công thức với `mau()` trong
 * test Rust (minimax/download.rs) để hai tầng test nói về cùng một dữ liệu.
 *
 * Hỗ trợ đúng phần curl cần: HEAD, GET, `Range: bytes=N-` → 206 + Content-Range. Không phải
 * một HTTP server tử tế cho việc gì khác — đừng tái dùng.
 *
 * Chạy: node range-server.mjs [port]   (port 0 = OS tự cấp; in «RANGE_SERVER_READY <port>»
 * lên stdout khi socket đã mở — gate đọc dòng này, cùng khuôn READY của engine Python).
 * Mỗi request in một dòng «HIT <offset|full>» để gate soi resume đúng offset.
 */
import { createServer } from 'node:http';

export const KICH_THUOC = 16 * 1024 * 1024;

/** Byte thứ i của fixture — trùng công thức test Rust: (i*7 + i/251) % 256. */
export function taoFixture(n) {
  const buf = Buffer.allocUnsafe(n);
  for (let i = 0; i < n; i += 1) buf[i] = (i * 7 + Math.floor(i / 251)) % 256;
  return buf;
}

const fixture = taoFixture(KICH_THUOC);

const server = createServer((req, res) => {
  const range = req.headers.range?.match(/^bytes=(\d+)-/);
  const tu = range ? Math.min(Number(range[1]), KICH_THUOC) : 0;
  console.log(`HIT ${range ? tu : 'full'}`);
  const than = fixture.subarray(tu);
  const dau = {
    'content-length': than.length,
    'accept-ranges': 'bytes',
    connection: 'close',
  };
  if (range) {
    dau['content-range'] = `bytes ${tu}-${KICH_THUOC - 1}/${KICH_THUOC}`;
    res.writeHead(206, dau);
  } else {
    res.writeHead(200, dau);
  }
  if (req.method === 'HEAD') res.end();
  else res.end(than);
});

const port = Number(process.argv[2] ?? 0);
server.listen(port, '127.0.0.1', () => {
  // Dòng READY là HỢP ĐỒNG với check-model-download.mjs — đổi là gate treo.
  console.log(`RANGE_SERVER_READY ${server.address().port}`);
});
