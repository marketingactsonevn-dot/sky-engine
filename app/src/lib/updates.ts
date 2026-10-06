/**
 * TỰ BÁO BẢN MỚI — PHẦN THUẦN (SH-10 phần 3, 22/08).
 *
 * File này KHÔNG có React. Nó giữ ba thứ: hợp đồng kiểu với lệnh Rust `check_update`, những hàm
 * quyết định THUẦN (có bấm nhịp không · đã bỏ qua bản này chưa · in ngày ra sao), và bảng chữ
 * hai thứ tiếng của dải báo. `UpdateBanner.tsx` chỉ còn việc vẽ.
 *
 * VÌ SAO TÁCH: luật dự án — hàm thuần ra file `.ts` riêng để Fast Refresh không mất state mỗi
 * lần sửa một câu chữ; và ba hàm dưới đây là thứ duy nhất trong tính năng này có thể sai lặng
 * lẽ (nhịp hỏi, khoá bỏ qua), nên chúng phải nằm ở chỗ gate `check:shell` gọi tới được.
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * BẢNG CHỮ `STR_UPDATE` ĐÃ GỘP VỀ `lib/i18n.ts` (mục M5) — 27/08, việc dọn C2
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * Bảng ấy từng đứng riêng ở đây chỉ vì đợt thi công song song 22/08 có mũi khác giữ từ điển —
 * lý do hết hạn cùng đợt đó. Nay `UpdateBanner.tsx` đi `t()` và cụm «Kiểm tra bản mới» của
 * ControlCenter đi `translate(lang, …)`; MỘT nguồn chữ, hai chỗ nói cùng một câu không thể
 * lệch. File này chỉ còn hợp đồng Rust + ba hàm thuần cho gate `check:shell`.
 */

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HỢP ĐỒNG VỚI RUST — gương của `vongdoi::BanPhatHanh` / `vongdoi::KetQuaKiemBan`
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Bốn trạng thái, không hơn:
 *   `off`               chưa cấu hình `UPDATE_MANIFEST_URL` — app KHÔNG hỏi mạng lần nào.
 *   `current`           đang chạy bản mới nhất.
 *   `available`         có bản mới và máy này cài được.
 *   `needs-newer-macos` có bản mới nhưng macOS của máy thấp hơn `minMacos`.
 */
export type UpdateState = 'off' | 'current' | 'available' | 'needs-newer-macos';

/** Khuôn `updates.json`. Khuôn đầy đủ + ví dụ dán được: `docs/PHAT-HANH.md` §6. */
export interface ReleaseManifest {
  version: string;
  /** `"<hash> <YYYY-MM-DDTHH:MM>"` — cùng khuôn `SKY_BUILD`. Có thể rỗng ở manifest tối thiểu. */
  build: string;
  /** URL trang ghi chú phát hành (không phải đoạn văn) — nút «Xem ghi chú» mở nó. */
  notes?: string | null;
  /** URL file .dmg. Rust đã kiểm là https:// trước khi trả về đây. */
  url: string;
  minMacos?: string | null;
  /** App KHÔNG kiểm (app không tải file) — chỉ mang xuống để tooltip in ra cho người tự đối chiếu. */
  sha256?: string | null;
}

export interface UpdateCheck {
  state: UpdateState;
  currentVersion: string;
  currentBuild: string;
  latest: ReleaseManifest | null;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HAI KHOÁ localStorage — cùng tiền tố `retouch.` với `retouch.ccLang`, `retouch.tuongTac`
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Bản người dùng đã bấm «Bỏ qua bản này». Giá trị = `khoaBoQua()` của bản đó. */
export const SKIP_KEY = 'retouch.update.skipped';
/** Mốc `Date.now()` của lượt hỏi TỰ ĐỘNG gần nhất. Nút tay không ghi vào đây. */
export const LAST_CHECK_KEY = 'retouch.update.lastCheck';

/**
 * Nhịp hỏi tự động: **20 giờ**, không phải 24.
 *
 * VÌ SAO 20: người dựng ảnh mở app quãng 9 giờ sáng mỗi ngày. Đặt đúng 24 h thì hôm nào mở sớm
 * hơn hôm trước 5 phút là trượt cả ngày, và một bản vá gấp mất thêm 24 h nữa mới tới nơi. 20 h
 * bảo đảm «mỗi ngày làm việc đúng một lần» mà vẫn không bao giờ hỏi hai lần trong một buổi.
 */
export const AUTO_CHECK_EVERY_MS = 20 * 60 * 60 * 1000;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HÀM THUẦN
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Khoá nhận dạng MỘT bản phát hành = `version|build`.
 *
 * VÌ SAO KHÔNG CHỈ `version`: bốn DMG ngày 21/08 đều mang `2.0.0`. Bỏ qua theo version là bỏ
 * qua luôn mọi bản dựng lại sau đó của cùng số hiệu — đúng cái ca mà tính năng này phải bắt.
 */
export function khoaBoQua(m: Pick<ReleaseManifest, 'version' | 'build'>): string {
  return `${m.version}|${m.build ?? ''}`;
}

/** Người dùng đã bảo «thôi» với đúng bản này chưa. Bản KHÁC thì lời từ chối cũ không tính. */
export function daBoQua(daLuu: string | null, m: Pick<ReleaseManifest, 'version' | 'build'>): boolean {
  return daLuu !== null && daLuu === khoaBoQua(m);
}

/**
 * Đến giờ hỏi tự động chưa. `mocCu = null` (chưa hỏi bao giờ) ⇒ hỏi. Mốc ở TƯƠNG LAI (đồng hồ
 * máy bị chỉnh lùi, hoặc localStorage rác) ⇒ cũng hỏi: thà hỏi thừa một lượt còn hơn kẹt vĩnh
 * viễn vì một con số không ai xoá được bằng tay.
 */
export function nenHoiTuDong(mocCu: number | null, bayGio: number, moiMs = AUTO_CHECK_EVERY_MS): boolean {
  if (mocCu === null || !Number.isFinite(mocCu)) return true;
  if (mocCu > bayGio) return true;
  return bayGio - mocCu >= moiMs;
}

/**
 * `"8d7010b 2026-08-25T21:40"` → `"25/08"`. Dải báo nói NGÀY chứ không nói hash: «Có bản 25/08»
 * là câu người dựng ảnh đọc được ngay, «có bản a3f91c2» thì không.
 * Trả `null` khi dấu build không mang ngày — lúc đó dải báo lùi về in số phiên bản.
 */
export function ngayGonTuBuild(build: string | null | undefined): string | null {
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(build ?? '');
  return m === null ? null : `${m[3]}/${m[2]}`;
}

/** Nhãn nhận dạng bản mới trong câu: «25/08» nếu đọc được ngày, không thì «2.0.1». */
export function nhanBanMoi(m: ReleaseManifest): string {
  return ngayGonTuBuild(m.build) ?? m.version;
}

/* ── Đọc/ghi localStorage. Bọc try/catch: WKWebView ném khi quota đầy hoặc storage bị chặn, và
      một tính năng «báo có bản mới» không bao giờ được phép làm sập cây React. ─────────────── */

export function docKho(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function ghiKho(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* Không lưu được lời «bỏ qua» thì lần mở sau dải báo hiện lại — phiền, nhưng không hỏng. */
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CẦU SANG RUST — mỏng, không logic
   ══════════════════════════════════════════════════════════════════════════════════════════ */

function inTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Hỏi Rust. Ngoài Tauri (bản trình duyệt `vite 5174`) trả `null` — không phải lỗi, chỉ là ở đó
 * không có khái niệm «bản cài». Lỗi mạng thì NÉM: người gọi quyết định nuốt (tự động) hay nói
 * (bấm tay) — xem `vongdoi::check_update`.
 */
export async function checkUpdate(): Promise<UpdateCheck | null> {
  if (!inTauri()) return null;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<UpdateCheck>('check_update');
}

/** Mở một URL của bản phát hành bằng trình duyệt hệ thống. Rust chỉ nhận `https://`. */
export async function openReleaseUrl(url: string): Promise<void> {
  if (!inTauri()) {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('open_release_url', { url });
}
