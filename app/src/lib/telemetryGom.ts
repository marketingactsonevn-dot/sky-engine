/**
 * GOM BÁO CÁO SỰ CỐ — phần CHẠM ĐĨA (mục 15, 23/08). Luật lọc nằm ở `telemetry.ts`, không ở đây.
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * FILE NÀY KHÔNG ĐƯỢC PHÉP QUYẾT ĐỊNH GÌ VỀ RIÊNG TƯ
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * Mọi chuỗi đi ra khỏi máy (hay ra tới Desktop) phải đi qua đúng một trong ba cửa của
 * `telemetry.ts`: `locBaoCao` · `locNoiDungLog` · `locPhienJson`. Ở đây chỉ có ĐỌC, GỌI CỬA, rồi
 * GIAO cho Rust nén. Nếu một ngày ai đó thấy mình đang viết `.replace(` trong file này thì đó là
 * dấu hiệu luật lọc đang mọc bản thứ hai — chỗ đúng là `telemetry.ts`, nơi có gate.
 *
 * `kiemBaoCao()` chạy LẦN NỮA ngay trước khi ghi (không chỉ trong gate): nó trả về danh sách vi
 * phạm, và **có vi phạm thì không ghi gì cả** — thà không có báo cáo còn hơn có một báo cáo mang
 * theo đường dẫn tới thư mục ảnh của khách.
 *
 * VÌ SAO KHÔNG IMPORT STORE: đường dẫn ảnh do NGƯỜI GỌI truyền vào (`duongAnh`). Chỗ gom báo cáo
 * hay được gọi đúng lúc cây React vừa chết — lúc ấy store là thứ cuối cùng nên tin — và một cạnh
 * import từ `lib/` ngược lên `store/` là đúng cái vòng đã làm sập app 20/08.
 */

import { APP_VERSION } from './phienBan';
import { DESIGN_SESSION_FILE } from './designSession';
import { FASTCUT_SESSION_FILE, RETOUCH_SESSION_FILE, loadSessionFile } from './sessionPersist';
import {
  duongGui,
  kiemBaoCao,
  locBaoCao,
  locNoiDungLog,
  locPhienJson,
  moTaTruong,
  tenGoiBaoCao,
  type BaoCaoSuCo,
  type SuCo,
} from './telemetry';

/** Một file trong gói — cùng hình dạng với `vongdoi::TepVanBan` bên Rust. */
export interface TepBaoCao {
  ten: string;
  noiDung: string;
}

export interface GoiBaoCao {
  baoCao: BaoCaoSuCo;
  /** Vi phạm mà `kiemBaoCao` bắt được. Không rỗng ⇒ `xuatGoiBaoCao` TỪ CHỐI ghi. */
  viPham: string[];
  cacTep: TepBaoCao[];
  /** Tên gói (chưa có `.zip`) — Rust nối đuôi và đặt lên Desktop. */
  tenGoi: string;
}

function inTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function goi<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

/**
 * Hỏi Rust «webview có vừa sập không» — ĐỌC RỒI XOÁ bên Rust, nên gọi được nhiều lần mà một cú
 * sập chỉ kể một lần. Ngoài Tauri (bản trình duyệt) trả false: ở đó không có WebContent riêng.
 */
export async function webviewVuaSap(): Promise<boolean> {
  if (!inTauri()) return false;
  try {
    return await goi<boolean>('webview_da_sap');
  } catch {
    return false;
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   GOM
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Ba file phiên, và tên PHẲNG của chúng trong gói (Rust khử mọi dấu `/` trong tên file). */
const FILE_PHIEN: ReadonlyArray<readonly [string, string]> = Object.freeze([
  [RETOUCH_SESSION_FILE, 'phien-retouch-session.json'],
  [FASTCUT_SESSION_FILE, 'phien-fastcut-session.json'],
  [DESIGN_SESSION_FILE, 'phien-design-session.json'],
]);

/**
 * Dòng chỉ đường gửi — **đường duy nhất hôm nay**, và nó nằm TRONG file để người mở .zip sau này
 * vẫn đọc được, không chỉ nằm trên một dải báo đã tắt từ lâu.
 */
export const DONG_GUI_ZALO =
  'Cách gửi: kéo chính file .zip này vào cửa sổ chat Zalo với người viết app. ' +
  'App KHÔNG tự gửi gì lên mạng — file này chỉ nằm trên Desktop của máy này cho tới khi Đại ca tự gửi.';

/** Dựng file `bao-cao.txt` — bản đọc-bằng-mắt, kèm BẢN KHAI từng trường là gì. */
function vanBanBaoCao(bc: BaoCaoSuCo): string {
  return [
    'BÁO CÁO SỰ CỐ — SKY Engine',
    '',
    bc.tomTat,
    '',
    `bản: ${bc.phienBan}   build: ${bc.build}   lúc: ${bc.luc}`,
    '',
    'TỪNG TRƯỜNG TRONG bao-cao.json LÀ GÌ:',
    moTaTruong(),
    '',
    'KHÔNG có trong gói này: ảnh của khách, đường dẫn đầy đủ tới thư mục ảnh, nội dung EXIF.',
    'Log và file phiên đã được lọc: mọi đường dẫn chỉ còn tên thư mục cuối.',
    '',
    DONG_GUI_ZALO,
    '',
  ].join('\n');
}

/**
 * Gom trọn một gói báo cáo. KHÔNG ghi gì ra đĩa — chỉ đọc, lọc, và trả về. Chỗ ghi là
 * `xuatGoiBaoCao`, và nó chỉ chạy khi người dùng bấm «Gửi».
 *
 * Mọi bước đọc đều bọc lỗi riêng: máy chưa từng chạy engine thì không có `engine.log`, và một
 * báo cáo thiếu log vẫn đáng gửi hơn không có báo cáo nào.
 */
export async function gomBaoCao(suCo: SuCo, duongAnh: readonly string[]): Promise<GoiBaoCao> {
  const [build, may] = await Promise.all([
    goi<{ version: string; build: string }>('app_build_info').catch(() => null),
    goi<Record<string, string>>('machine_info').catch(() => null),
  ]);

  const baoCao = locBaoCao({
    suCo,
    phienBan: build?.version ?? APP_VERSION,
    build: build?.build ?? '—',
    may,
    duongAnh,
  });
  const viPham = kiemBaoCao(baoCao);

  const cacTep: TepBaoCao[] = [
    { ten: 'bao-cao.json', noiDung: JSON.stringify(baoCao, null, 2) },
    { ten: 'bao-cao.txt', noiDung: vanBanBaoCao(baoCao) },
  ];

  const logs = await goi<Array<{ ten: string; noiDung: string }>>('read_engine_logs').catch(() => []);
  for (const l of logs) {
    const sach = locNoiDungLog(l.noiDung);
    if (sach.trim().length > 0) cacTep.push({ ten: l.ten, noiDung: sach });
  }

  for (const [ten, tenTrongGoi] of FILE_PHIEN) {
    const raw = await loadSessionFile(ten).catch(() => null);
    if (raw === null) continue;
    const sach = locPhienJson(raw);
    if (sach.length > 0) cacTep.push({ ten: tenTrongGoi, noiDung: sach });
  }

  return { baoCao, viPham, cacTep, tenGoi: tenGoiBaoCao(new Date(suCo.luc)) };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   XUẤT — không có endpoint thì rơi về .zip trên Desktop (đúng nút «Gửi log» hôm nay)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Ghi gói ra `.zip` trên Desktop và hiện nó trong Finder. Trả đường dẫn Rust báo về.
 *
 * NÉM khi `viPham` không rỗng — đây là cái chốt cuối. Một cửa lọc chỉ đỏ trong gate thì ở bản
 * cài nó là một cửa mở; hàm này là chỗ nó cũng đỏ trên máy Đại ca.
 */
export async function xuatGoiBaoCao(goiBc: GoiBaoCao): Promise<string> {
  if (goiBc.viPham.length > 0) {
    throw new Error(`Báo cáo không sạch, không ghi: ${goiBc.viPham.join(' · ')}`);
  }
  if (!inTauri()) {
    /* Bản trình duyệt (`vite --host`, chỉ dev) không có Rust để ghi file. Nói ra bằng một câu
       thay vì để lỗi nội bộ của `@tauri-apps/api` («Cannot read properties of undefined») rơi
       thẳng lên dải báo — đo được 23/08 trên đúng bản ấy. Câu này KHÔNG đi `t()`: nó cùng họ với
       hai câu ném ngay dưới, và cả ba chỉ tới mắt người đang sửa app, không tới mắt studio. */
    throw new Error('Bản trình duyệt không ghi được file — mở app thật để gửi báo cáo.');
  }
  if (duongGui() !== 'zip') {
    // Nhánh này chưa tồn tại và cố ý chưa tồn tại — xem `ENDPOINT_BAO_CAO`. Ném thay vì im lặng
    // gửi đi đâu đó là đúng thứ tự ưu tiên của mũi này.
    throw new Error('Chưa có đường gửi nào ngoài .zip.');
  }
  return goi<string>('bundle_crash_report', { tenGoi: goiBc.tenGoi, cacTep: goiBc.cacTep });
}
