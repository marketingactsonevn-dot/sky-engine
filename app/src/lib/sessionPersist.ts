/**
 * TỰ LƯU PHIÊN LÀM VIỆC — tầng ĐĨA chung cho Retouch và Fast Cut (18/08).
 *
 * Tắt app mở lại phải còn nguyên việc đang làm. Hai workspace, hai file JSON, MỘT chỗ ghi/đọc:
 *   ~/Library/Application Support/com.actsone.retouchengine/sessions/retouch-session.json
 *   ~/Library/Application Support/com.actsone.retouchengine/sessions/fastcut-session-v2.json
 * (Download CỐ Ý không lưu — hàng đợi tải nói về những URL của MỘT lần bấm, không phải việc dở.)
 *
 * VÌ SAO FILE TRONG appDataDir CHỨ KHÔNG PHẢI localStorage: đo thật bằng esbuild-bundle
 * `defaultParams()` — 5,6 KB JSON MỖI ẢNH (352 trường lá, chưa kể nét cọ heal/liquify phình theo
 * tay). 300 ảnh ≈ 1,6 MB, 1000 ảnh ≈ 5,4 MB — VƯỢT quota localStorage của WKWebView (~5 MB), và
 * một phiên chụp studio 300 ảnh là chuyện thường ngày. File trên đĩa không có trần ấy.
 *
 * VÌ SAO MƯỢN `save_text_file`/`read_text_file` CỦA cut.rs THAY VÌ THÊM LỆNH RUST MỚI: đợt này
 * chỉ được đụng phần TS (các mũi khác đang sửa Rust song song), mà hai lệnh ấy đã có đủ đồ nghề —
 * `save_text_file` nhánh `directory` ghi KHÔNG hộp thoại và tự `create_dir_all`; `read_text_file`
 * đọc UTF-8 trần 50 MB, lỗi là một câu đọc được. Cả hai đã đăng ký trong `generate_handler!` nên
 * không đụng hợp đồng IPC (`check:cut:ipc` chỉ quét `src/cut/**` — file này nằm ở `lib/`).
 *
 * ĐỘ BỀN — NÓI ĐÚNG MỨC MÃ BẢO ĐẢM, KHÔNG HƠN (câu này đã bị sửa hai lần, 28/08 và 12/09):
 * nhánh `directory` của `save_text_file` ghi tmp cùng thư mục rồi rename (19/08), và từ 12/09
 * ép luôn xuống đĩa — `sync_all` trên tmp TRƯỚC rename, `sync_all` thư mục sau rename (nuốt lỗi).
 * Xem `ghi_atomic_vao_thu_muc` trong cut.rs. Nghĩa là:
 *   · APP bị giết giữa một lượt ghi → file phiên hoặc nguyên bản cũ hoặc trọn bản mới, không bao
 *     giờ JSON cụt. Mảnh `.tmp-*` của lần chết ấy được lượt ghi thành công kế tiếp quét đi.
 *   · MÁY chết (mất điện, kernel panic) → cũng không còn ca «có tên, ruột cụt» nữa, vì nội dung
 *     đã ra khỏi cache trang trước khi cái tên đổi. Nếu fsync thư mục không kịp/không được phép
 *     thì thứ thấy lại là BẢN CŨ — vẫn là một trạng thái hợp lệ.
 *   · Thứ KHÔNG được hứa ở cả hai ca: việc làm sau nhịp tự-lưu cuối cùng đã ghi xong. Cửa sổ mất
 *     việc đúng bằng nhịp tự-lưu của từng workspace (`SAVE_DEBOUNCE_MS` = 1 000 ms ở
 *     `cut/services/sessionAutosave.ts`, `RETOUCH_SAVE_DEBOUNCE_MS` = 800 ms ở `store/useStore.ts`).
 *   · MỘT BẢN DỰ PHÒNG `<tên>.prev` (HM-KT-04): mọi lượt ghi qua `saveSessionFile` xin
 *     Rust giữ bản đang nằm trên đĩa thành `.prev` trước khi thay (liên kết cứng, O(1) — xem
 *     `ghi_atomic_vao_thu_muc`). Đúng MỘT thế hệ: đủ để ngã sang khi bản chính đọc ra hỏng
 *     (`docBanDuPhong`), không phải một kho lịch sử. Bản rỗng («Xoá phiên») không đè dự phòng.
 * Gate canh: `check:phien:atomic` (nguồn + cargo test) và `check:phien:ben` (thứ tự ép đĩa).
 *
 * VÌ SAO «XOÁ» = GHI CHUỖI RỖNG: không có lệnh IPC xoá file trong tầm với. File rỗng và file
 * không tồn tại là MỘT với người đọc (`loadSessionFile` trả null cho cả hai), nên về nghiệp vụ
 * «clear là xoá luôn bản lưu» vẫn đúng nghĩa đen: sau clear không còn gì để khôi phục.
 *
 * Bản web (dev `vite --host`): không có `__TAURI_INTERNALS__` — mọi hàm ở đây no-op/trả null.
 * Phiên web toàn blob URL, có lưu cũng không dựng lại được, nên «bỏ qua êm» là hành vi đúng.
 */

import {
  CULL_FLAGS,
  mergeParams,
  PARAM_GROUPS,
  SECTION_SCOPE,
  type CullFlag,
  type Photo,
  type Rating,
  type RetouchParams,
  type SectionId,
} from './types';
import { getLang, translate } from './i18n';
import { docSnapshots, type PhotoSnapshot } from './snapshot';
import {
  LoiDinhDang,
  bienDichMau,
  dapTruongLa,
  dapTruongLaTheoMau,
  docJson,
  khaiDinhDang,
  khoaBiet,
  tachTruongLa,
  tachTruongLaTheoMau,
} from './dinhDangLuu';
import type { MauKhoa, TruongLa } from './dinhDangLuu';
import { defaultParams } from './types';
import { docGoiY, type GoiYLoc } from './goiYLoc';

/* ================================================================================================
 * GHI / ĐỌC / XOÁ — ba cửa duy nhất chạm đĩa
 * ============================================================================================== */

export const RETOUCH_SESSION_FILE = 'retouch-session.json';
/**
 * TÊN FILE PHIÊN CỦA FAST CUT — đổi 11/09 tối, và đổi TÊN chứ không nâng version, có lý do.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HAI BẢN CÀI DÙNG CHUNG MỘT Ổ, VÀ BẢN CŨ GHI ĐÈ MẤT DỮ LIỆU CỦA BẢN MỚI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `tauri.conf.json` của bản 1.4 và của bản hôm nay mang CÙNG identifier
 * (`com.actsone.retouchengine`), nên hai bản đọc ghi cùng một file phiên. Boss giữ cả hai trên
 * đĩa — luật «bộ cài mới không đè bộ cũ» bảo đảm điều đó.
 *
 * Build 1.4 CAN READ today's file (its `validateOverlay` skips unknown fields instead of throwing —
 * verified). But it WRITES BACK in its own schema: `tracks`, `duongCong`, `sourceInSec` vanish.
 * Reopening in the new build finds every row, every keyframe and every B-roll read edge gone — no
 * error, no toast, no way back.
 *
 * Đổi TÊN tách hai bản ra hai file: mỗi bản giữ phiên của chính nó, không bản nào đè bản nào.
 * Nâng `version` thì không đủ — bản 1.4 vẫn ghi đè lên cùng cái tên.
 *
 * Hệ quả chấp nhận được và CỐ Ý: lần đầu mở bản mới, phiên đang dở của bản 1.4 không tự hiện ra.
 * Dự án đã LƯU (`.fastcut.json`) thì mở bình thường — phiên chỉ là lưới an toàn cho việc chưa lưu.
 */
export const FASTCUT_SESSION_FILE = 'fastcut-session-v2.json';

/** Cùng phép thử với `lib/api.ts`: có cầu Tauri thì mới có đĩa để lưu phiên. */
export function canPersistSessions(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Thư mục `sessions/` trong appDataDir — hỏi Rust MỘT lần rồi nhớ. `core:default` của app đã gồm
 * `core:path:default` nên `appDataDir()` gọi được từ JS mà không phải mở thêm quyền nào.
 */
let sessionDirPromise: Promise<string> | null = null;
async function sessionDir(): Promise<string> {
  if (!sessionDirPromise) {
    sessionDirPromise = (async () => {
      const { appDataDir, join } = await import(/* @vite-ignore */ '@tauri-apps/api/path');
      return join(await appDataDir(), 'sessions');
    })();
  }
  return sessionDirPromise;
}

async function invokeTauri<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  return core.invoke<T>(cmd, args);
}

/**
 * Ghi trọn một file phiên. Trả false khi không ghi được (bản web, đĩa đầy, quyền) — người gọi
 * KHÔNG toast: tự lưu chạy nền mỗi ~1 s, một toast lỗi lặp mỗi giây là tra tấn; phiên vẫn sống
 * trong RAM, và lần ghi sau có thể lại thành công.
 */
export async function saveSessionFile(name: string, contents: string): Promise<boolean> {
  if (!canPersistSessions()) return false;
  try {
    // `save_text_file` với `directory`: tự `create_dir_all`, không hộp thoại — xem cut.rs.
    await invokeTauri<string | null>('save_text_file', {
      fileName: name,
      contents,
      directory: await sessionDir(),
      // Một thế hệ dự phòng `.prev` (HM-KT-04) — vỏ Rust cũ không biết khoá này thì bỏ qua nó.
      giuBanTruoc: true,
    });
    return true;
  } catch {
    return false;
  }
}

/** Đuôi bản dự phòng — Rust đặt đúng tên này (`ghi_atomic_vao_thu_muc`, nhánh `giu_ban_truoc`). */
export const DUOI_BAN_DU_PHONG = '.prev';

/**
 * ĐỌC BẢN DỰ PHÒNG của một file phiên (HM-KT-04). Chỉ gọi khi bản CHÍNH đọc được chữ mà parse
 * ra hỏng — «chưa có phiên» hay «đọc không được» KHÔNG ngã sang đây (bản chính rỗng là người dùng
 * vừa xoá phiên; hồi sinh nó từ dự phòng là trái ý họ). Trả chữ hoặc null, không ném.
 */
export async function docBanDuPhong(name: string): Promise<string | null> {
  const { text } = await docFilePhien(`${name}${DUOI_BAN_DU_PHONG}`);
  return text;
}

/**
 * CẤT NGUYÊN VĂN một file phiên sang một tên riêng cạnh nó — cho ca file là của một bản cài MỚI
 * HƠN (HM-KT-04): bản này không mở được nó, và nhịp tự-lưu kế tiếp sẽ ghi đè tên chính. Cất
 * TRƯỚC, báo đường dẫn cho Boss, để bản mới hơn mở lại được bằng «Mở dự án». Trả đường dẫn đầy
 * đủ, hoặc null khi không ghi được (bản web, đĩa đầy) — người gọi vẫn báo, chỉ không có đường dẫn.
 */
export async function catBanSaoPhien(name: string, contents: string): Promise<string | null> {
  if (!canPersistSessions()) return null;
  try {
    return await invokeTauri<string | null>('save_text_file', {
      fileName: name,
      contents,
      directory: await sessionDir(),
    });
  } catch {
    return null;
  }
}

/**
 * ĐỌC MỘT FILE PHIÊN, BA TRẠNG THÁI — `{ text, loi }`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO KHÔNG CÒN GỘP «CHƯA CÓ» VỚI «ĐỌC KHÔNG ĐƯỢC» (12/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản cũ bọc cả cụm trong một `try { … } catch { return null }`, và chú thích chỉ biện hộ cho
 * ĐÚNG MỘT ca: «file chưa từng có». Cái catch ấy nuốt luôn quyền đọc bị đổi (chép hồ sơ bằng
 * Migration Assistant), file bị iCloud đẩy lên mây, I/O lỗi, plugin bị thu quyền. Ba mạch khôi
 * phục đều hiểu `null` là «chưa có gì» rồi đi tiếp IM LẶNG — Boss mở app thấy trống trơn, kết
 * luận mất sạch việc, trong khi ba file JSON vẫn nằm nguyên trên đĩa.
 *
 * So sánh trong chính kho này: JSON HỎNG thì ĐÃ có toast ở cả ba mạch. Tức luật «file hỏng phải
 * nói ra» đã được quyết rồi; chỉ có nhánh đọc-không-được là còn câm — và nó mất nhiều hơn.
 *
 *   `{ text: string, loi: null }` — đọc được.
 *   `{ text: null, loi: null }`   — chưa có phiên (hoặc đã clear thành rỗng, hoặc bản web). Êm.
 *   `{ text: null, loi: '…' }`    — file CÓ ở đó mà đọc không nổi. Người gọi phải nói ra, và
 *                                   TUYỆT ĐỐI không được coi đây là «chưa có gì».
 *
 * Lệnh Rust `doc_file_phien` phân biệt bằng `ErrorKind::NotFound`, không bằng cách soi chữ trong
 * câu lỗi. Vỏ cũ hơn (chưa có lệnh ấy) thì rơi về `read_text_file` và giữ đúng nết cũ — thà êm
 * như trước còn hơn báo động giả trên một bản dựng cũ.
 */
export async function docFilePhien(name: string): Promise<{ text: string | null; loi: string | null }> {
  if (!canPersistSessions()) return { text: null, loi: null };
  let path: string;
  try {
    const { join } = await import(/* @vite-ignore */ '@tauri-apps/api/path');
    path = await join(await sessionDir(), name);
  } catch {
    // Chưa dựng nổi đường dẫn = chưa có gì để khôi phục; không có file nào bị bỏ lại phía sau.
    return { text: null, loi: null };
  }
  try {
    const text = await invokeTauri<string | null>('doc_file_phien', { path });
    return { text: text && text.trim() ? text : null, loi: null };
  } catch (e) {
    const cau = String((e as { message?: string })?.message ?? e);
    /* Vỏ CŨ chưa đăng ký lệnh này: Tauri trả một câu «not allowed»/«not found» về CHÍNH LỆNH.
       Ca ấy không phải sự cố đĩa — rơi về đường cũ và giữ nguyên nết im lặng của bản trước. */
    if (/doc_file_phien/.test(cau)) {
      try {
        const text = await invokeTauri<string>('read_text_file', { path });
        return { text: text.trim() ? text : null, loi: null };
      } catch {
        return { text: null, loi: null };
      }
    }
    return { text: null, loi: cau };
  }
}

/**
 * Đọc một file phiên, CHỈ LẤY CHỮ. Vỏ mỏng quanh `docFilePhien` cho những chỗ gọi mà một lỗi đọc
 * không đổi được điều gì (lịch sử Download/MiniMax, telemetry, kịch bản tự kiểm).
 * Mạch nào có thể XOÁ hay ĐÈ bản lưu thì PHẢI gọi `docFilePhien` và đọc `loi` — xem khối trên.
 */
export async function loadSessionFile(name: string): Promise<string | null> {
  return (await docFilePhien(name)).text;
}

/** Xoá bản lưu = ghi đè chuỗi rỗng (xem đầu file vì sao không phải `remove_file`). */
export async function clearSessionFile(name: string): Promise<void> {
  await saveSessionFile(name, '');
}

/**
 * Đắp `savedAt` vào một doc ĐÃ stringify — bằng GHÉP CHUỖI, không stringify lần hai (mũi P, 28/08).
 *
 * VÌ SAO: mọi mạch tự-lưu đều đã trả một lượt `JSON.stringify(doc)` TRỌN vẹn để làm chữ ký
 * so-để-khỏi-ghi (~5,6 KB/ảnh — thư viện 300 ảnh ≈ 1,7 MB). Bản cũ stringify TRỌN doc lần nữa
 * (`JSON.stringify({...doc, savedAt})`) chỉ để thêm MỘT trường — tức mỗi lượt ghi thật trả gấp
 * đôi tiền serialize trên main thread, và tiền đó tăng theo CỠ THƯ VIỆN. Đo bằng check:phien
 * PH-02: một chỉnh → 2 lượt serialize trước khi sửa, 1 sau.
 *
 * VÌ SAO GHÉP ĐƯỢC: doc là object nên chuỗi luôn kết thúc bằng `}`; spread của bản cũ cũng đặt
 * `savedAt` ở CUỐI, nên chuỗi ghép ra trùng từng byte với chuỗi bản cũ tạo. `savedAt` là ISO-8601
 * (chữ số, `-`, `:`, `.`, `T`, `Z`) — không ký tự nào cần escape trong JSON. Gate check:phien
 * parse lại payload để canh phép ghép này không bao giờ đẻ ra JSON cụt.
 */
export function dapSavedAt(signature: string, savedAt: string): string {
  if (signature === '{}') return `{"savedAt":"${savedAt}"}`;
  return `${signature.slice(0, -1)},"savedAt":"${savedAt}"}`;
}

/* ================================================================================================
 * PHIÊN RETOUCH — hình dạng file + dựng + kiểm. (Fast Cut dùng nguyên `FastCutProjectV1` của
 * `cut/services/projectFile.ts` — không phát minh schema thứ hai; xem `cut/services/sessionAutosave.ts`.)
 * ============================================================================================== */

/** Một ảnh trong phiên: CHỈ những gì không dựng lại được. Preview/thumb/analysis dựng lại từ path. */
export interface RetouchSessionPhoto {
  path: string;
  params: RetouchParams;
  rating: Rating;
  /**
   * CỜ GIỮ/LOẠI (UX-11, 22/08) — thay chỗ `flagged: boolean` của bản trước.
   *
   * VERSION VẪN LÀ 1, cố ý. `parseRetouchSessionDoc` từ chối thẳng mọi `version !== 1`, nên nâng
   * số version là mọi phiên đang nằm trên đĩa của Đại ca bị vứt đúng lần mở app đầu tiên sau
   * bản này — trả một tính năng mới bằng cách xoá việc dở của người dùng. Hình dạng file thì
   * TƯƠNG THÍCH LÙI thật: file cũ chỉ có `flagged`, và cửa đọc dưới đây quy `flagged === true`
   * thành `'pick'` (xem `readCull`). Chiều ngược lại — app cũ đọc file mới — thấy thiếu
   * `flagged` nên hiểu là «chưa đánh dấu»: mất một nhãn, không hỏng một phiên.
   *
   * Ghi ĐÚNG MỘT trường (`cull`), không ghi kèm `flagged` cho «chắc ăn»: hai trường cùng nói một
   * chuyện trong một file là hai trường sẽ lệch nhau vào ngày ai đó sửa một bên.
   */
  cull: CullFlag;
  /**
   * NHÃN BUỔI CHỤP (mục 7, phiên 2) — id của một `BuoiChup`, xem `lib/buoiChup.ts`.
   *
   * VERSION VẪN LÀ 1, cùng lý do đã ghi ở `cull` ngay trên: `parseRetouchSessionDoc` từ chối mọi
   * `version !== 1`, nên nâng số là vứt việc dở của Đại ca ngay lần mở app đầu tiên sau bản này.
   * Trường này OPTIONAL cả hai chiều: file cũ thiếu nó ⇒ ảnh «không buổi» (đúng hành vi cũ); app
   * cũ đọc file mới ⇒ thấy khoá lạ, bỏ qua — mất một nhãn, không hỏng một phiên.
   *
   * VÌ SAO PHẢI LƯU Ở ĐÂY CHỨ KHÔNG SUY LẠI TỪ `buoi.thuMucGoc`: một buổi có thể có ảnh nằm
   * ngoài thư mục gốc (thợ kéo thêm vài tấm từ chỗ khác vào), và hai buổi có thể cùng dùng chung
   * một thư mục cha. Suy ngược từ đường dẫn là đoán; lưu nhãn là biết.
   */
  buoiId?: string;
  /**
   * GỢI Ý LỌC ẢNH (HM-AI-04) — nhãn của máy, xem `lib/goiYLoc.ts`. OPTIONAL cả hai chiều,
   * VERSION VẪN LÀ 1 (cùng lý do `buoiId`): phiên cũ thiếu nó ⇒ «chưa chấm»; app cũ đọc file mới ⇒
   * khoá lạ, giữ nguyên qua túi trường lạ (HM-KT-04). Lưu để khỏi chấm lại 3 000 ảnh mỗi lần mở app
   * (bộ nhớ đệm của engine sống trong RAM của tiến trình engine, mất khi tắt app).
   */
  goiY?: GoiYLoc;
  /**
   * SNAPSHOT CÓ TÊN (HM-RT-14) — `Photo.snapshots`. VERSION VẪN LÀ 1, cùng lẽ `buoiId`: OPTIONAL cả hai
   * chiều (file cũ thiếu ⇒ không snapshot; app cũ đọc file mới ⇒ khoá lạ, bỏ qua — mất phương án đã chụp, không
   * hỏng phiên). Chỉ ghi khi CÓ. Đọc khoan dung từng phần tử (`docSnapshots`), params qua cùng cửa giữ nét cọ.
   */
  snapshots?: PhotoSnapshot[];
  /**
   * LUẬT EXIF ĐÃ TỰ ÁP LÚC NHẬP (HM-RT-26) — `Photo.luatExif`, tên luật do người dùng đặt.
   * VERSION VẪN LÀ 1, cùng lẽ `buoiId`/`snapshots`: OPTIONAL cả hai chiều, chỉ ghi khi CÓ. KHÔNG mang seri
   * hay thông số chụp (khoá `serial`/`exif` là khoá cấm của telemetry — `lib/telemetry.ts`).
   */
  luatExif?: string[];
}

/**
 * Hình dạng `retouch-session.json` v1.
 *
 * KHÔNG lưu (quyết định, không phải thiếu sót):
 *   · canvas/collage — không có file trên đĩa; phục hồi cần nhúng DesignDoc như `.retouchdesign`
 *     (`lib/projectFile.ts`) — việc của v2;
 *   · history — 80 entry × ~5,6 KB clone trọn params, lại trỏ chéo vào ảnh; mở app là một điểm
 *     bắt đầu mới, y như luật của `.fastcut.json`;
 *   · outputDir/exportSettings — đã tự lưu qua localStorage: khuôn tên + tên khách ở `exportName.ts`,
 *     thư mục đích/khổ/định dạng/chất lượng/Nhanh/kèm design ở `exportPrefs.ts` (22/08 — trước đó
 *     dòng này ghi SAI rằng exportName.ts lưu cả thư mục: nó chưa từng lưu, UX-05).
 */
export interface RetouchSessionDoc {
  format: 'retouch-session';
  version: 1;
  /** ISO 8601 — chẩn đoán khi đọc file bằng mắt; parse bỏ qua. */
  savedAt?: string;
  photos: RetouchSessionPhoto[];
  /** Ảnh đang mở — null khi không mở gì / ảnh đang mở là canvas. */
  photoId: string | null;
  selectedIds: string[];
  section: SectionId;
  /** Trường bản này không biết, tách lúc đọc (HM-KT-04) — CHỈ có ở đầu ra của parse, không ra file. */
  truongLa?: TruongLaPhienRetouch;
}

const RETOUCH_FORMAT = 'retouch-session';
const RETOUCH_VERSION = 1;

/**
 * KHUNG ĐỊNH DẠNG của phiên Retouch (HM-KT-04). Chưa có bậc nào — v1 là bản duy nhất từng
 * ghi — nhưng từ nay «bản mới hơn» là một mã riêng (`banMoiHon` trên lỗi) chứ không lẫn vào «không
 * phải phiên»: người khôi phục cất file ấy sang bên TRƯỚC khi nhịp tự-lưu kịp đè. Ngày cần nâng
 * lên 2: thêm bậc `{ tu: 1, … }` ở đây + fixture, KHÔNG sửa phép so version nào khác.
 */
const DINH_DANG_PHIEN_RETOUCH = khaiDinhDang({ format: RETOUCH_FORMAT, hienHanh: RETOUCH_VERSION, buoc: [] });

/** Lỗi đọc phiên Retouch — câu đã dịch; `banMoiHon` có khi file là của một bản cài mới hơn. */
export class LoiDocPhien extends Error {
  banMoiHon?: number;
}

/**
 * TRƯỜNG LẠ CỦA PHIÊN RETOUCH (HM-KT-04) — cùng lý do với `TruongLaDuAn` bên Fast Cut: Boss giữ
 * nhiều bản cài trên CÙNG một thư mục phiên, và bộ đọc là whitelist (`mergeParams` bỏ khoá lạ, cửa
 * đọc ảnh chép đúng năm trường). Ảnh khớp theo `path` — khoá duy nhất của một ảnh trong file.
 *   `goc`    — khoá lạ cấp tài liệu;
 *   `anh`    — khoá lạ cấp ảnh (cạnh `path`/`params`/`rating`…);
 *   `params` — khoá lạ TRONG cây params, mọi tầng, so theo hình dạng `defaultParams()` (một nhóm
 *              mới, một núm mới trong nhóm cũ của recipe mới hơn…).
 */
export interface TruongLaPhienRetouch {
  goc?: TruongLa;
  anh?: Map<string, TruongLa>;
  params?: Map<string, TruongLa>;
}

/* Khoá bản này biết — tsc ép đủ theo kiểu. `flagged` là khoá của bản trước 22/08 (đã quy về `cull`):
   BIẾT nó là rác cũ, không phải trường của bản mới — không được hồi sinh. */
const KHOA_PHIEN = khoaBiet<RetouchSessionDoc>()([
  'format', 'version', 'savedAt', 'photos', 'photoId', 'selectedIds', 'section', 'truongLa',
]);
const KHOA_ANH_PHIEN = new Set([
  ...khoaBiet<RetouchSessionPhoto>()(['path', 'params', 'rating', 'cull', 'buoiId', 'goiY', 'snapshots', 'luatExif']),
  'flagged',
]);

/** Mẫu hình dạng params, biên dịch MỘT lần (263 lá) — không mỗi ảnh một lần. */
let mauParams: MauKhoa | null = null;
function hinhDangParams(): MauKhoa {
  return (mauParams ??= bienDichMau(defaultParams() as unknown as Record<string, unknown>));
}

/** Chín id tab hợp lệ — lấy từ bảng phạm vi sẵn có thay vì chép tay một danh sách thứ hai. */
const SECTION_IDS = Object.keys(SECTION_SCOPE) as readonly SectionId[];

/** Phần store mà phiên Retouch cần đọc — kiểu cấu trúc để file này KHÔNG import store (tránh vòng). */
export interface RetouchSessionSnapshot {
  photos: Record<string, Photo>;
  photoIds: string[];
  photoId: string | null;
  selectedIds: string[];
  section: SectionId;
}

/**
 * Dựng tài liệu từ store — KHÔNG có `savedAt` để người gọi so chuỗi hai lần dựng liên tiếp:
 * `photos` của store đổi THAM CHIẾU mỗi khung `/preview` (afterUrl ghi vào map) nhưng nội dung
 * đáng lưu thì không — thiếu phép so này là SSD ăn ~1,6 MB mỗi nhịp debounce suốt lúc kéo slider.
 */
export function buildRetouchSessionDoc(
  state: RetouchSessionSnapshot,
  /** Túi trường lạ của phiên đang mở (HM-KT-04). Vắng ⇒ tài liệu trùng từng byte với trước. */
  truongLa?: TruongLaPhienRetouch,
): RetouchSessionDoc {
  const photos: RetouchSessionPhoto[] = [];
  const kept = new Set<string>();
  for (const id of state.photoIds) {
    const p = state.photos[id];
    // Canvas/collage không có file (`path: ''`) — bỏ; xem docstring RetouchSessionDoc.
    if (!p || p.kind === 'canvas' || !p.path) continue;
    const anh: RetouchSessionPhoto = {
      path: p.path,
      params: p.params,
      rating: p.rating,
      cull: p.cull,
      /* CHỈ ghi khi CÓ nhãn. Ghi `buoiId: undefined` cho 300 ảnh không buổi thì `JSON.stringify`
         bỏ khoá đi thật — nhưng chữ ký so-để-khỏi-ghi ở `writeRetouchSessionNow` cũng dựng bằng
         `JSON.stringify`, nên hai bên vẫn khớp. Viết có điều kiện là để file đọc bằng mắt không
         mọc thêm một khoá vô nghĩa ở mọi dòng. */
      ...(p.buoiId ? { buoiId: p.buoiId } : {}),
      // Cùng luật «chỉ ghi khi CÓ» với `buoiId`: ảnh chưa chấm ⇒ file trùng từng byte với trước.
      ...(p.goiY ? { goiY: p.goiY } : {}),
      ...(p.snapshots?.length ? { snapshots: [...p.snapshots] } : {}),
      ...(p.luatExif?.length ? { luatExif: [...p.luatExif] } : {}),
    };
    photos.push(truongLa ? dapTruongLaAnh(anh, truongLa) : anh);
    kept.add(p.id);
  }
  const doc: RetouchSessionDoc = {
    format: RETOUCH_FORMAT,
    version: RETOUCH_VERSION,
    photos,
    photoId: state.photoId && kept.has(state.photoId) ? state.photoId : null,
    selectedIds: state.selectedIds.filter((id) => kept.has(id)),
    section: state.section,
  };
  return truongLa ? dapTruongLa(doc, truongLa.goc, KHOA_PHIEN) : doc;
}

/** Đắp trường lạ của MỘT ảnh (cấp ảnh + trong params), khớp theo `path`. */
function dapTruongLaAnh(anh: RetouchSessionPhoto, tui: TruongLaPhienRetouch): RetouchSessionPhoto {
  const laParams = tui.params?.get(anh.path);
  const coParams = laParams ? { ...anh, params: dapTruongLaTheoMau(anh.params, laParams, hinhDangParams()) } : anh;
  return dapTruongLa(coParams, tui.anh?.get(anh.path), KHOA_ANH_PHIEN);
}

/** Đường dẫn không dựng lại được qua phiên (blob sống theo tab, `web:` là nhãn của bản web). */
function isSessionOnlyPath(path: string): boolean {
  return path.startsWith('blob:') || path.startsWith('web:');
}

/**
 * `params` từ đĩa → cây hợp lệ. `mergeParams` (cửa validate sẵn có «bỏ khoá lạ, điền khoá thiếu»)
 * chỉ chép lá number/boolean/string — đúng cho preset (nét cọ CỐ Ý không theo preset, luật §C-3)
 * nhưng SAI cho phiên: nét vá heal, nét nắn liquify, cọ local, `crop.rect`, `background.spots`…
 * đều là lá MẢNG và là công sức bằng tay không dựng lại được. Nên sau mergeParams, chép nốt những
 * lá mà MẶC ĐỊNH là mảng — app vốn coi strokes là `unknown[]` (đẩy nguyên cho engine kiểm), nên
 * mức tin ở đây không thấp hơn đường đi sẵn có. Và đi sâu vào NHÓM CON lồng nhau (HM-RT-14) — xem `chepLaLong`.
 */
function mergeSessionParams(raw: unknown): RetouchParams {
  const merged = mergeParams(raw);
  if (typeof raw !== 'object' || raw === null) return merged;
  const src = raw as Record<string, unknown>;
  for (const gid of PARAM_GROUPS) {
    const rawGroup = src[gid];
    if (typeof rawGroup !== 'object' || rawGroup === null) continue;
    const group = merged[gid] as unknown as Record<string, unknown>;
    for (const [key, defValue] of Object.entries(group)) {
      const value = (rawGroup as Record<string, unknown>)[key];
      if (Array.isArray(defValue)) {
        if (Array.isArray(value)) group[key] = value;
      } else if (isRecord(defValue) && isRecord(value)) {
        chepLaLong(defValue, value);
      }
    }
  }
  return merged;
}

/**
 * NESTED SUB-GROUPS (HM-RT-14). `mergeParams` copies only a group's DIRECT leaves, so without this every sub-group
 * that is an OBJECT falls back to its default: `hsl.red.*` (8 HSL bands), `selective.reds.*`, `grading.shadows.*`
 * (wheels), `makeup.lips.*` / `blush.*` / … Reproduced on the code before this fix: saving a session with
 * `hsl.red.saturation −30 · selective.reds.cyan 12 · grading.shadows.hue 200 · makeup.lips.amount 40` and reading it
 * back ⇒ all four were 0 (exposure 0.3 survived) — quitting and reopening lost HSL/selective colour/grading/makeup.
 * This function walks EXACTLY the shape of the defaults (unknown keys dropped, wrong types dropped — the same lenient
 * rule as `mergeParams`); nested arrays (colours `[r,g,b]`, `makeup.faces`) are copied whole, like group-level array
 * leaves above.
 */
function chepLaLong(dich: Record<string, unknown>, nguon: Record<string, unknown>): void {
  for (const [key, defValue] of Object.entries(dich)) {
    const value = nguon[key];
    if (Array.isArray(defValue)) {
      if (Array.isArray(value)) dich[key] = value;
    } else if (isRecord(defValue)) {
      if (isRecord(value)) chepLaLong(defValue, value);
    } else if (typeof value === typeof defValue && (typeof value !== 'number' || Number.isFinite(value))) {
      dich[key] = value;
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Cờ cull từ một entry trên đĩa — MỘT cửa đọc cho cả hai đời file.
 *
 * Đường CHÍNH là `cull` (bản 22/08 trở đi), đường LÙI là `flagged === true` của file cũ. Viết
 * theo DANH SÁCH TRẮNG (`CULL_FLAGS.includes`) chứ không `as CullFlag`: file này do máy ghi
 * nhưng cũng là file người sửa tay được, và một chuỗi lạ lọt vào `photo.cull` sẽ làm mọi phép
 * so ở dải phim/lưới rơi vào nhánh «không khớp cờ nào» — ảnh biến mất khỏi MỌI chip lọc, kể cả
 * «Chưa xét», mà không một lỗi nào nổ.
 */
function readCull(entry: Record<string, unknown>): CullFlag {
  const raw = entry.cull;
  if (typeof raw === 'string' && (CULL_FLAGS as readonly string[]).includes(raw)) {
    return raw as CullFlag;
  }
  return entry.flagged === true ? 'pick' : 'none';
}

/** `{ goiY }` khi `raw` là một gợi ý hợp lệ, `{}` khi không — để trải thẳng vào entry. */
function goiYCua(raw: unknown): { goiY?: GoiYLoc } {
  const goiY = docGoiY(raw);
  return goiY ? { goiY } : {};
}

/** `luatExif` của một dòng phiên: chỉ chuỗi không rỗng, tối đa 20 tên, mỗi tên ≤ 60 ký tự. */
function docTenLuat(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').slice(0, 20).map((x) => x.slice(0, 60));
}

/**
 * Chữ → tài liệu đã kiểm. Ném `Error` với MỘT CÂU đã dịch (người gọi ghép vào toast
 * «Could not restore the last session: {error}»).
 *
 * Khung sai → ném (file lạ/hỏng nặng thì thà nói thẳng); TỪNG ẢNH sai → BỎ QUA ảnh đó chứ không
 * ném — file này do máy tự ghi mỗi ~1 s, một entry sứt (đĩa đầy giữa chừng, sửa tay) không được
 * kéo 299 ảnh còn lành xuống theo. Khác độ nghiêm với `.fastcut.json` (file do NGƯỜI bấm Save,
 * từ chối rõ từng dòng) — ở đây cứu được gì cứu.
 */
export function parseRetouchSessionDoc(text: string): RetouchSessionDoc {
  /* Qua khung định dạng (HM-KT-04): hai câu cũ giữ NGUYÊN chữ; «bản mới hơn» vẫn nói câu «không
     phải phiên» như trước nhưng mang thêm `banMoiHon` — người khôi phục đọc trường ấy, không soi chữ. */
  let raw: Record<string, unknown>;
  try {
    ({ raw } = DINH_DANG_PHIEN_RETOUCH.nang(docJson(text)));
  } catch (loi) {
    if (loi instanceof LoiDinhDang && loi.ma === 'khong-phai-json') {
      throw new LoiDocPhien(translate(getLang(), 'the file is not valid JSON'));
    }
    const e = new LoiDocPhien(translate(getLang(), 'the file is not a saved session'));
    if (loi instanceof LoiDinhDang && loi.ma === 'ban-moi-hon') e.banMoiHon = loi.banFile;
    throw e;
  }
  if (!Array.isArray(raw.photos)) {
    throw new LoiDocPhien(translate(getLang(), 'the file is not a saved session'));
  }

  const photos: RetouchSessionPhoto[] = [];
  const seen = new Set<string>();
  let laAnh: Map<string, TruongLa> | undefined;
  let laParams: Map<string, TruongLa> | undefined;
  const mau = hinhDangParams();
  for (const entry of raw.photos) {
    if (!isRecord(entry)) continue;
    const { path } = entry;
    if (typeof path !== 'string' || !path || isSessionOnlyPath(path) || seen.has(path)) continue;
    seen.add(path);
    const snapshots = docSnapshots(entry.snapshots, mergeSessionParams);
    // Trường lạ của ảnh này (HM-KT-04) — cấp ảnh và trong params, khớp lại theo `path` lúc ghi.
    const laMot = tachTruongLa(entry, KHOA_ANH_PHIEN);
    if (laMot) (laAnh ??= new Map()).set(path, laMot);
    const laP = tachTruongLaTheoMau(entry.params, mau);
    if (laP) (laParams ??= new Map()).set(path, laP);
    photos.push({
      path,
      params: mergeSessionParams(entry.params),
      // Kẹp 0–5 thay vì tin: một số lạ ở đây vẽ sao ra ngoài thang của Filmstrip.
      rating: (typeof entry.rating === 'number' && Number.isFinite(entry.rating)
        ? Math.min(5, Math.max(0, Math.round(entry.rating)))
        : 0) as Rating,
      cull: readCull(entry),
      /* ĐỌC KHOAN DUNG (§4.2 hợp đồng phiên 2): không phải chuỗi ⇒ BỎ TRƯỜNG, không ném. Một
         `buoiId` sai kiểu chỉ làm mất một cái nhãn; ném ở đây là vứt cả phiên 300 ảnh vì một
         khoá phụ. Không kiểm «buổi này có thật không» — sổ buổi nằm ở file KHÁC và có thể chưa
         đọc xong lúc này; `store.chonBuoi`/`BuoiChupBar` tự coi id treo là «không buổi». */
      ...(typeof entry.buoiId === 'string' && entry.buoiId ? { buoiId: entry.buoiId } : {}),
      // Đọc khoan dung như `buoiId`: sai hình dạng ⇒ bỏ trường (coi như chưa chấm), không ném.
      ...goiYCua(entry.goiY),
      ...(snapshots.length ? { snapshots } : {}),
      // HM-RT-26: khoan dung — không phải mảng chuỗi ⇒ bỏ trường (mất một chip, không mất phiên).
      ...(docTenLuat(entry.luatExif).length ? { luatExif: docTenLuat(entry.luatExif) } : {}),
    });
  }

  const laGoc = tachTruongLa(raw, KHOA_PHIEN);
  const truongLa = laGoc || laAnh || laParams ? { goc: laGoc, anh: laAnh, params: laParams } : undefined;
  return {
    format: RETOUCH_FORMAT,
    version: RETOUCH_VERSION,
    ...(truongLa ? { truongLa } : {}),
    photos,
    photoId: typeof raw.photoId === 'string' && seen.has(raw.photoId) ? raw.photoId : null,
    selectedIds: Array.isArray(raw.selectedIds)
      ? raw.selectedIds.filter((id): id is string => typeof id === 'string' && seen.has(id))
      : [],
    section: SECTION_IDS.includes(raw.section as SectionId) ? (raw.section as SectionId) : 'color',
  };
}
