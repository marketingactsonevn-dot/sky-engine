/**
 * GIẢI PHÓNG DUNG LƯỢNG (20/08) — tầng nối cho thẻ cùng tên trong Control Center.
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * TUYỆT ĐỐI KHÔNG ĐƯỢC XOÁ — chép nguyên từ `src-tauri/src/dondep.rs` để đọc file nào cũng thấy
 * ════════════════════════════════════════════════════════════════════════════════════════════
 *  · Ảnh gốc của người dùng ở bất kỳ đâu trên đĩa (lời hứa «file trên đĩa không bị đụng tới»,
 *    quyết định #3 ngày 01/08 — app chưa bao giờ xoá file nguồn).
 *  · `presets/` · `tuning.json` · `imported/` · `library/` của engine · `engine/models` (636 MB).
 *  · localStorage: `fastcut.settings.v1` và `download.settings.v1` (THƯ MỤC LƯU đã chọn), kho asset / preset style / bộ cọ / bảng màu
 *    brand — đó là tài sản người dùng gây dựng, không phải cache.
 *
 * Ba nguồn số, ba tầng khác nhau, gộp về một bảng:
 *   1. RUST  `storage_report` — thư mục trên đĩa (Rust duyệt được, JS thì không).
 *   2. ENGINE `GET /cache`    — bộ đệm RAM cấp phiên. Đây là chỗ «nặng máy» thật: hồ sơ đo
 *      trong `pipeline.py` ghi ~90,6 MB mỗi phiên cho ô memo và tới ~1 GB cho khung soi 1:1.
 *   3. WEBVIEW localStorage   — cộng tay `key.length + value.length`. KHÔNG đọc kích thước file
 *      sqlite: con số đó gồm cả WAL và không nói lên điều gì với người đọc.
 *
 * NGOẠI LỆ DUY NHẤT (`TAY-A17`, Codex chốt 26/09 theo quyền Boss giao): `retouch.externalAI` — khoá API của thẻ «AI ngoài» đã
 * gỡ ở 4.4, không mã nào đọc nữa — bị gỡ lúc khởi động bởi `goKhoaAiNgoaiCu` dưới đây.
 */

import { dropEngineCache, engineCache } from './api';
import { canPersistSessions } from './sessionPersist';

/** Khoá ổn định của từng hàng. Phải khớp `dondep.rs` — hai bảng này là một hợp đồng. */
export type StorageKey =
  | 'engineDesign'
  | 'engineImported'
  | 'enginePresets'
  | 'engineLibrary'
  | 'webviewCache'
  | 'cutStaging'
  | 'downloadTemp'
  | 'minimaxTemp'
  | 'engineRam'
  | 'localSettings';

export interface StorageRow {
  key: StorageKey;
  path: string;
  bytes: number;
  files: number;
  /** `false` = chỉ hiện số, nút dọn khoá. Xem danh sách cấm ở đầu file. */
  removable: boolean;
}

interface RustEntry {
  key: string;
  path: string;
  bytes: number;
  files: number;
  removable: boolean;
}

async function invokeTauri<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  return core.invoke<T>(cmd, args);
}

/** Khoá đã nghỉ hưu cùng thẻ «AI ngoài» (4.4). ĐÚNG khoá này, không tiền tố, không khoá nào khác. */
export const KHOA_AI_NGOAI_CU = 'retouch.externalAI';

/**
 * Gỡ khoá API cũ của thẻ «AI ngoài» (`TAY-A17`). Gọi MỘT chỗ — `main.tsx`, trước lượt vẽ đầu; khoá
 * đã vắng thì `removeItem` không làm gì, nên các lần khởi động sau là no-op. KHÔNG đọc giá trị (không
 * log, không chép đi đâu) và không đụng khoá nào khác — thư mục lưu, preset, bộ cọ là tài sản người dùng.
 */
export function goKhoaAiNgoaiCu(kho?: Pick<Storage, 'removeItem'>): void {
  try {
    // Đọc `localStorage` TRONG `try`: WebKit chế độ riêng tư ném ngay ở getter.
    (kho ?? globalThis.localStorage)?.removeItem(KHOA_AI_NGOAI_CU);
  } catch {
    // webview chặn storage (chế độ riêng tư) ⇒ cũng không có khoá nào nằm đó để gỡ.
  }
}

/** Tiền tố khoá localStorage do app này đẻ ra — cộng để BÁO SỐ, không phải để xoá. */
const LOCAL_PREFIXES = ['retouch.', 'fastcut.', 'download.', 'makeup.'];

function localSettingsBytes(): number {
  if (typeof localStorage === 'undefined') return 0;
  let total = 0;
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !LOCAL_PREFIXES.some((p) => key.startsWith(p))) continue;
      // UTF-16 hai byte một ký tự là cách WebKit thật sự cất chuỗi — nhân 2 để con số nói đúng
      // thứ đang chiếm chỗ, không phải số ký tự.
      total += (key.length + (localStorage.getItem(key)?.length ?? 0)) * 2;
    }
  } catch {
    return 0;
  }
  return total;
}

/**
 * Sổ RAM của engine. `null` = engine cũ (không có route) hoặc không gọi được — hàng bị giấu.
 *
 * 26/08 — đi qua `lib/api.ts` thay vì tự `fetch`. Phép NUỐT-THÀNH-`null` ở lại đây và đó là
 * chủ ý: giấu một hàng trong bảng dung lượng là quyết định của MÀN HÌNH, không phải của lớp
 * truyền tải. Engine chưa có route `/cache` thì `request()` ném `ApiError(404)`, `catch` dưới
 * đây nuốt nó thành `null`, và bảng chỉ đơn giản thiếu hàng — đúng như trước.
 */
async function engineCacheBytes(): Promise<{ bytes: number; sessions: number } | null> {
  try {
    const raw = await engineCache();
    const num = (k: string) => (typeof raw[k] === 'number' ? (raw[k] as number) : 0);
    return { bytes: num('bytesHeld') + num('omemoBytes'), sessions: num('sessions') };
  } catch {
    return null;
  }
}

/**
 * Bảng dung lượng đầy đủ. Gọi LƯỜI — chỉ khi thẻ được mở: nó duyệt vài cây thư mục, và chạy nó
 * lúc mount drawer là mỗi lần mở Control Center một lượt quét đĩa.
 */
export async function storageReport(outputDir?: string | null): Promise<StorageRow[]> {
  const rows: StorageRow[] = [];

  if (canPersistSessions()) {
    try {
      // `outputDir` là thư mục tải về NGƯỜI DÙNG ĐÃ CHỌN — hàng downloadTemp phải đo đúng chỗ
      // mà nút dọn sẽ dọn, không phải Downloads mặc định của hệ (audit 20/08).
      const entries = await invokeTauri<RustEntry[]>('storage_report', {
        outputDir: outputDir ?? null,
      });
      for (const e of entries) rows.push({ ...e, key: e.key as StorageKey });
    } catch {
      // Lệnh chưa được đăng ký trong `generate_handler!` (xem /tmp/librs-canvas-clear.txt) hay
      // bản trình duyệt: bảng chỉ còn hai hàng dưới đây, không phải một màn hình lỗi.
    }
  }

  const ram = await engineCacheBytes();
  if (ram) {
    rows.push({ key: 'engineRam', path: '', bytes: ram.bytes, files: ram.sessions, removable: true });
  }

  rows.push({
    key: 'localSettings',
    path: '',
    bytes: localSettingsBytes(),
    files: 0,
    // Chỉ ĐO. Trong đó có thư mục lưu đã chọn — một nút «xoá thiết lập» phải là
    // DANH SÁCH TRẮNG từng khoá, không bao giờ là `localStorage.clear()`.
    removable: false,
  });

  return rows;
}

/** Dọn một hàng. Trả về SỐ BYTE THẬT đã giải phóng (Rust/engine đo lại sau khi xoá). */
export async function storagePurge(key: StorageKey, outputDir?: string | null): Promise<number> {
  if (key === 'engineRam') {
    /* 26/08 — qua `lib/api.ts`. ĐÂY LÀ CHỖ DUY NHẤT CỦA LƯỢT CHUYỂN CÓ ĐỔI CHỮ NGƯỜI DÙNG THẤY:
       lỗi cũ là `Error('engine trả 500')` — chữ của máy — nay là `ApiError(500, <câu engine viết
       cho người dùng>)`. Nút «Giải phóng» hiện thẳng `error.message`, nên đây là nâng cấp có
       chủ ý chứ không phải tai nạn; ba chỗ còn lại của lượt chuyển thì giữ y nguyên hành vi. */
    const raw = await dropEngineCache();
    /* HM-AI-13: engine có cờ `nhaModel` thì cú dọn nhả luôn model AI rảnh; byte ĐO được của nó cộng
       vào con số báo người dùng (hai loại số, hai khoá riêng bên engine — cộng ở MÀN HÌNH, nơi câu
       «đã giải phóng X» cần đúng tổng thật). `null`/vắng = không đo được ⇒ không bịa thêm. */
    const oDem = typeof raw.bytes === 'number' ? raw.bytes : 0;
    return oDem + (typeof raw.modelBytes === 'number' ? raw.modelBytes : 0);
  }
  return invokeTauri<number>('storage_purge', { key, outputDir: outputDir ?? null });
}
