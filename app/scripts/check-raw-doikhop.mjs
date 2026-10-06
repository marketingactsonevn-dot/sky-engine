/**
 * HAI DANH SÁCH ĐUÔI ẢNH PHẢI KHỚP NHAU — app và engine.
 *
 * VÌ SAO CÓ FILE NÀY (mũi F0, 30/08). App khai đuôi ảnh ở `app/src/lib/pick.ts` (`EXTENSIONS`),
 * engine khai ở `engine/server/service.py` (`Handler.IMAGE_EXT`). Chú thích trong `pick.ts` tự
 * ghi «PHẢI khớp `Handler.IMAGE_EXT` bên engine» — nhưng CHỈ là chữ, không có máy nào canh, và
 * hai bên đã lệch thật suốt nhiều bản cài: app 9 đuôi, engine 16 (thêm
 * `.cr2 .cr3 .nef .arw .raf .dng .orf`).
 *
 * Lệch ấy KHÔNG vô hại, vì hai danh sách không dùng ở hai chỗ độc lập. Chúng gặp nhau ở đúng
 * một cú bấm của Đại ca:
 *
 *     chọn FILE     → hộp thoại lọc bằng `EXTENSIONS` (app)      → RAW bị chặn, đúng
 *     chọn THƯ MỤC  → `pickFolder` → `GET /browse` → `list_photos(dir, IMAGE_EXT)` (engine)
 *                                                                 → RAW LỌT VÀO DẢI PHIM
 *
 * Mà engine không mở được RAW: build OpenCV này không có LibRaw, venv không có `rawpy`. Nên
 * triệu chứng là thư mục studio «RAW+JPG» hiện gấp đôi số ô, một nửa đỏ «không đọc được». Người
 * dùng thấy một cái lỗi; mã thì xanh từ đầu đến cuối.
 *
 * Gate này chỉ làm một việc và làm cho chắc: đọc CẢ HAI danh sách từ chính mã nguồn, so hai TẬP,
 * và NÊU TÊN từng đuôi lệch. Không nêu được tên thì người sửa vẫn phải đi dò — nên tên đuôi là
 * một phần của hợp đồng gate, không phải trang trí.
 *
 * ĐỐI CHỨNG ÂM (luật lưới kiểm của kho: một phép thử không thể trượt thì tệ hơn không có phép thử):
 * hai vế đều phải KHÁC RỖNG và phải đủ số tối thiểu. Nếu ai đó đổi cách viết `EXTENSIONS` hoặc
 * `IMAGE_EXT` đến mức regex không bắt được gì nữa, thì «hai tập rỗng bằng nhau» sẽ là một dấu ✓
 * dối trá — nên tập rỗng, hoặc thiếu bộ đuôi nền, là ĐỎ.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = dirname(dirname(fileURLToPath(import.meta.url)));
const GOC = dirname(APP);

const F_APP = join(APP, 'src/lib/pick.ts');
const F_ENGINE = join(GOC, 'engine/server/service.py');

/** Bộ đuôi không được phép biến mất — chốt chặn cho bẫy «tập rỗng» ở cả hai vế. */
const TOI_THIEU = ['jpg', 'jpeg', 'png', 'tif', 'tiff'];

/**
 * Bảy đuôi RAW đã bị gỡ khỏi engine ngày 30/08. Liệt kê ở đây để câu lỗi nói được VÌ SAO
 * chúng không được quay lại, chứ không chỉ nói «lệch một đuôi».
 */
const RAW = ['cr2', 'cr3', 'nef', 'arw', 'raf', 'dng', 'orf'];
/* 12/09 — BOSS RA LỆNH MỞ RAW, và bốn đuôi dưới đây ĐÃ CÓ đường giải mã thật (`rawpy`/LibRaw,
   khai trong `engine/bootstrap.py`). Ba đuôi còn lại (`raf` · `dng` · `orf`) CHƯA có đường, nên
   vẫn phải vắng mặt ở CẢ HAI vế — bày ra một đuôi engine không mở nổi là quay lại đúng ca «thư
   mục studio hiện gấp đôi số ô, một nửa đỏ» mà cổng này sinh ra để chặn. */
const RAW_MO_DUOC = ['cr2', 'cr3', 'nef', 'arw'];
const RAW_CHUA_CO_DUONG = RAW.filter((e) => !RAW_MO_DUOC.includes(e));

let hong = false;
const bao = (msg) => {
  hong = true;
  console.error(`  ✗ ${msg}`);
};

const chuanHoa = (e) => e.replace(/^\./, '').toLowerCase();

/** `const EXTENSIONS = ['jpg', 'jpeg', …];` → tập đuôi không chấm. */
function docApp() {
  const txt = readFileSync(F_APP, 'utf8');
  const m = txt.match(/const\s+EXTENSIONS\s*(?::[^=]*)?=\s*\[([^\]]*)\]/);
  if (!m) return null;
  return new Set([...m[1].matchAll(/['"`]([^'"`]+)['"`]/g)].map((x) => chuanHoa(x[1])));
}

/** `IMAGE_EXT = {".jpg", ".jpeg", …}` → tập đuôi không chấm. */
function docEngine() {
  const txt = readFileSync(F_ENGINE, 'utf8');
  // `[^}]*` dừng ở dấu `}` đầu tiên — tập literal, không nuốt sang phần thân class phía sau.
  const m = txt.match(/^\s*IMAGE_EXT\s*=\s*\{([^}]*)\}/m);
  if (!m) return null;
  return new Set([...m[1].matchAll(/["']([^"']+)["']/g)].map((x) => chuanHoa(x[1])));
}

const app = docApp();
const engine = docEngine();

if (!app) bao(`không tìm thấy \`const EXTENSIONS = [...]\` trong ${F_APP} — regex của gate đã lạc`);
if (!engine) bao(`không tìm thấy \`IMAGE_EXT = {...}\` trong ${F_ENGINE} — regex của gate đã lạc`);

if (app && engine) {
  // ── Đối chứng âm: hai vế phải thật sự có nội dung ──────────────────────────────────────────
  for (const [ten, bo, file] of [['app EXTENSIONS', app, F_APP], ['engine IMAGE_EXT', engine, F_ENGINE]]) {
    if (bo.size === 0) bao(`${ten} đọc ra TẬP RỖNG (${file}) — «hai tập rỗng khớp nhau» không phải một phép thử`);
    const thieu = TOI_THIEU.filter((e) => !bo.has(e));
    if (thieu.length) bao(`${ten} thiếu đuôi nền bắt buộc: ${thieu.join(', ')} — danh sách này đã hỏng, không phải chỉ lệch`);
  }

  // ── Phép chính: hai tập phải bằng nhau, và câu lỗi phải NÊU TÊN đuôi lệch ──────────────────
  const chiEngine = [...engine].filter((e) => !app.has(e)).sort();
  const chiApp = [...app].filter((e) => !engine.has(e)).sort();

  if (chiEngine.length) {
    const raw = chiEngine.filter((e) => RAW.includes(e));
    bao(
      `engine \`IMAGE_EXT\` có ${chiEngine.length} đuôi mà app \`EXTENSIONS\` KHÔNG có: ` +
        `${chiEngine.join(', ')}` +
        (raw.length
          ? ` — trong đó ${raw.join(', ')} là đuôi RAW: engine không có LibRaw/rawpy nên ` +
            '`/browse` sẽ nạp chúng vào dải phim rồi mở ra không được (chính lỗ mũi F0 đã bịt)'
          : ' — `/browse` lọc bằng danh sách engine, nên mọi đuôi thừa ở đây đều lọt vào dải phim'),
    );
  }
  if (chiApp.length) {
    bao(
      `app \`EXTENSIONS\` có ${chiApp.length} đuôi mà engine \`IMAGE_EXT\` KHÔNG có: ` +
        `${chiApp.join(', ')} — hộp thoại cho chọn, rồi \`/import\` trả 400 «sai X-Filename»`,
    );
  }

  if (!hong) {
    console.log(`  ✓ hai danh sách khớp đúng ${app.size} đuôi: ${[...app].sort().join(' ')}`);
    /* Biên lai phải nói ĐÚNG cái vừa kiểm. Dòng cũ in «không đuôi RAW nào lọt vào engine
       (cr2 cr3 nef arw raf dng orf đều vắng mặt)» trong khi bốn đuôi đầu NAY CÓ MẶT — một dòng ✓
       nói dối, và nó đứng ngay dưới dòng liệt kê đủ 13 đuôi có cả `cr2 cr3`. Sửa 12/09. */
    const thieuRaw = RAW_MO_DUOC.filter((e) => !app.has(e));
    const thuaRaw = RAW_CHUA_CO_DUONG.filter((e) => app.has(e));
    if (thieuRaw.length || thuaRaw.length) {
      bao(
        `đuôi RAW không đúng hợp đồng 12/09: ${thieuRaw.length ? `THIẾU ${thieuRaw.join(', ')} (đã có đường giải mã mà không khai)` : ''}` +
          `${thuaRaw.length ? ` THỪA ${thuaRaw.join(', ')} (chưa có đường giải mã — bày ra là ô đỏ trên màn Boss)` : ''}`,
      );
    } else {
      console.log(
        `  ✓ RAW đúng hợp đồng: ${RAW_MO_DUOC.join(' ')} CÓ ở cả hai vế (đã có rawpy/LibRaw), ` +
          `${RAW_CHUA_CO_DUONG.join(' ')} vắng mặt (chưa có đường giải mã)`,
      );
    }
    console.log(`  ✓ đủ đuôi nền ${TOI_THIEU.join(' ')} ở cả hai vế — không phải một tập rỗng khớp tập rỗng`);
  }
}

if (hong) {
  console.error(
    '\n✗ check:raw:doikhop — `app/src/lib/pick.ts` và `engine/server/service.py` phải khai CÙNG ' +
      'MỘT bộ đuôi ảnh. Sửa cả hai bên, đừng sửa một bên.',
  );
  process.exit(1);
}
console.log('✓ check:raw:doikhop — 3 phép: app EXTENSIONS ≡ engine IMAGE_EXT, RAW đúng hợp đồng 12/09, hai vế khác rỗng.');
