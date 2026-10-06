/**
 * HÀNG ĐO LƯỜI ĐỘ DÀI FILE B-ROLL (HM-FC-31).
 *
 * `OverlayItem.sourceDurationSec` là thứ duy nhất chặn được mép phải B-roll đòi khung sau hết file
 * (luật ở `core/doDaiBroll.ts`). Lớp thêm từ hôm nay mang sẵn nó (`handleAddBroll` đo lúc chọn file);
 * file này lo ba ca còn lại, bằng MỘT câu hỏi (`canDoDai`) chứ không ba đường mã:
 *   · dự án / phiên lưu bởi bản CŨ — lớp không có trường ⇒ đo khi mở, không cần di trú, không nâng
 *     `PROJECT_VERSION`;
 *   · lúc thêm mà thẻ `<video>` không đọc được metadata (codec WebKit từ chối mà FFmpeg vẫn dựng) ⇒ đo
 *     lại bằng ffprobe của bản cài;
 *   · ⌘Z trả về một bản chụp `overlays` chụp TRƯỚC lượt đo ⇒ lấp lại từ SỔ PHIÊN, không đo lại.
 *
 * HAI LUẬT CHẠY:
 *   · TUẦN TỰ, một file một lúc — mở một dự án 40 B-roll không dựng 40 thẻ `<video>` cùng lúc giành đĩa
 *     với khung xem. Một lượt đang chạy mà `overlays` đổi ⇒ chỉ đánh dấu «chạy lại», không đẻ lượt thứ hai.
 *   · GHI theo lớp HIỆN TẠI lúc có số (đọc lại store, so lại khoá file): lớp đã bị xoá hay vừa được nối
 *     sang file khác trong lúc chờ thì không nhận con số của file cũ.
 *
 * Không đo được ⇒ ghi 0 (hợp đồng «đã thử, không kẹp») và nhớ trong sổ phiên để không thử lại tới khi mở
 * app lần sau. File THUẦN (không DOM, không Tauri): phép đo và cửa ghi được TIÊM — hook
 * `hooks/useDoDaiBroll.ts` cắm phép đo thật; gate `check:cut:broll` cắm phép đo giả.
 */
import type { OverlayItem } from '../types';

/** Phép đo một file: giây, hay `null` khi không đọc được. Không được ném. */
export type DoDaiFile = (lop: Pick<OverlayItem, 'sourcePath' | 'contentUrl'>) => Promise<number | null>;

/** Sổ phiên: khoá file → giây đo được, hay `null` = đã thử mà không đọc được. */
const SO_PHIEN = new Map<string, number | null>();
let dangChay = false;
let canChayLai = false;

/** File nào — đường dẫn thật trước (thứ exporter đọc), URL xem trước sau (bản web không có đường dẫn). */
export function khoaFileBroll(ov: Pick<OverlayItem, 'sourcePath' | 'contentUrl'>): string | null {
  return ov.sourcePath || ov.contentUrl || null;
}

/**
 * Lớp này còn việc gì cho hàng đo không. RẺ và THUẦN — hook hỏi nó ở MỌI lượt đổi `overlays` (kể cả từng
 * nhịp của một cú kéo), nên nó chỉ so vài trường và tra một Map.
 */
export function canDoDai(ov: OverlayItem): boolean {
  if (ov.type !== 'video') return false;
  const f = ov.sourceDurationSec;
  if (typeof f === 'number' && f > 0) return false;
  const k = khoaFileBroll(ov);
  if (!k) return false;
  // Đã ghi 0 và sổ phiên cũng đã thử file này ⇒ xong phần của phiên này.
  return !(f === 0 && SO_PHIEN.has(k));
}

/** Con số sổ phiên sẽ ghi cho lớp — `undefined` khi sổ chưa biết file này. */
function soCuaSo(ov: OverlayItem): number | undefined {
  const k = khoaFileBroll(ov);
  if (!k || !SO_PHIEN.has(k)) return undefined;
  const giay = SO_PHIEN.get(k);
  return typeof giay === 'number' ? giay : 0;
}

/**
 * Một lượt: lấp từ sổ phiên, rồi đo tuần tự những file sổ chưa biết. Gọi bao nhiêu lần cũng được — lượt
 * đang chạy nuốt các lời gọi chồng và tự chạy lại một vòng khi xong.
 */
export async function capNhatDoDaiBroll(
  docLop: () => readonly OverlayItem[],
  doDai: DoDaiFile,
  ghi: (bang: Record<string, number>) => void,
): Promise<void> {
  if (dangChay) {
    canChayLai = true;
    return;
  }
  dangChay = true;
  try {
    do {
      canChayLai = false;
      const lapTuSo: Record<string, number> = {};
      const canDo = new Map<string, Pick<OverlayItem, 'sourcePath' | 'contentUrl'>>();
      for (const ov of docLop()) {
        if (!canDoDai(ov)) continue;
        const giay = soCuaSo(ov);
        if (giay === undefined) {
          const k = khoaFileBroll(ov);
          if (k && !canDo.has(k)) canDo.set(k, { sourcePath: ov.sourcePath, contentUrl: ov.contentUrl });
        } else if (giay !== ov.sourceDurationSec) {
          lapTuSo[ov.id] = giay;
        }
      }
      if (Object.keys(lapTuSo).length > 0) ghi(lapTuSo);

      for (const [k, lop] of canDo) {
        let giay: number | null = null;
        try {
          const d = await doDai(lop);
          giay = typeof d === 'number' && Number.isFinite(d) && d > 0 ? d : null;
        } catch {
          giay = null;
        }
        SO_PHIEN.set(k, giay);
        const bang: Record<string, number> = {};
        for (const ov of docLop()) {
          if (ov.type !== 'video' || khoaFileBroll(ov) !== k) continue;
          if (typeof ov.sourceDurationSec === 'number' && ov.sourceDurationSec > 0) continue;
          const moi = giay ?? 0;
          if (ov.sourceDurationSec !== moi) bang[ov.id] = moi;
        }
        if (Object.keys(bang).length > 0) ghi(bang);
      }
    } while (canChayLai);
  } finally {
    dangChay = false;
  }
}

/** CHỈ cho gate: quên sổ phiên, như một lần mở app mới. */
export function quenSoDoDaiBroll(): void {
  SO_PHIEN.clear();
  canChayLai = false;
}
