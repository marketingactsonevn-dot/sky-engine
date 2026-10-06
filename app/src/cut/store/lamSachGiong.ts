/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * SỔ LƯỢT LÀM SẠCH GIỌNG — trạng thái «đang làm sạch…» của từng dải (C10 · HM-AI-08)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Luật dựng lệnh ở `engine/lamSachGiong.ts`; file này là CHỖ GIỮ + một phép soi, đúng khuôn
 * `store/tachTieng.ts` (sổ trích tiếng) — và vì cùng những lẽ đã viết ở đó:
 *   · KHÔNG nhét vào `useStore`: mỗi `set()` ở đó đi qua `recordHistory`; «đang chạy 40 %» mà vào ⌘Z là rác.
 *   · CÚ BẤM GHI Ý ĐỊNH NGAY, FILE ĐẾN SAU. Menu «Làm sạch giọng» ghi `giongSach: { phienBan }` qua
 *     `updateMusicTrack` — MỘT bước undo, đồng bộ, không chờ ffmpeg. Phép soi (`capNhatLamSach`) thấy «có ý
 *     định mà chưa có file» ⇒ chạy nền ⇒ gắn `duong`/`url` bằng cửa TRẦN (`datFileGiongSach`, không lịch
 *     sử). Ghi ý định lúc bấm chứ không lúc xong là cố ý: một kết quả async ghi vào lịch sử có thể rơi GIỮA
 *     một cú kéo đang mở giao dịch và bị gộp vào cú kéo ấy — undo cú kéo là mất luôn việc làm sạch.
 *   · MỘT LUẬT CHO BA CA: vừa bấm · vừa mở dự án (bộ đọc bỏ `duong`/`url` vì file nằm ở sân tạm của phiên
 *     trước) · vừa ⌘Z/⌘⇧Z về một bản chụp chưa có file. Cả ba là «ý định không file», và cả ba được phục vụ
 *     bằng cùng một câu hỏi. File đã làm trong phiên thì gắn lại tức thì từ `daLam` — không chạy lại ffmpeg.
 *   · Trong lúc chưa có file, exporter VÀ khung xem cùng đọc tiếng gốc (`duongGiongSach`/`urlGiongSach` trả
 *     null) — không bao giờ một bên sạch một bên gốc; con dấu clip cũng chỉ mang ô «sạch» khi có file, nên
 *     clip xuất trong khe ấy tự thành stale khi file tới.
 *
 * File export MỘT giá trị runtime (`useLamSachGiong`) cho Fast Refresh — §I-bis-2; các hành động là hàm thường.
 */
import { create } from 'zustand';

import { newId } from '../core/id';
import { khoaLamSach, PHIEN_BAN_LAM_SACH } from '../core/giongSach';
import type { MusicTrack } from '../types';

/** Một lượt đang sống hoặc vừa hỏng. Xong thì mục bị gỡ — kết quả nằm ở `daLam` và trên dải. */
export interface MucLamSach {
  pha: 'dang' | 'loi';
  /** Khoá của lượt trong sổ `Running` bên Rust — `cancelNativeTask(taskId)` giết nó. */
  taskId: string;
  /** Câu ffmpeg nói khi hỏng — hiện trên tooltip và huy hiệu của dải, không nuốt. */
  loi?: string;
}

/** File đã làm trong phiên này. */
export interface FileSach {
  duong: string;
  url: string;
}

interface LamSachState {
  muc: Record<string, MucLamSach>;
  /** `khoaLamSach(nguồn)` → file đã làm. Sống theo phiên (file ở sân tiếng, dọn lúc đóng dự án/thoát app). */
  daLam: Record<string, FileSach>;
  /** Nhịp «xin soi lại» — nút «Làm sạch lại» chạm vào để effect chạy lại (cùng lẽ `TachTiengState.nhip`). */
  nhip: number;
}

export const useLamSachGiong = create<LamSachState>(() => ({ muc: {}, daLam: {}, nhip: 0 }));

function datMuc(musicId: string, muc: MucLamSach | null): void {
  useLamSachGiong.setState((s) => {
    const moi = { ...s.muc };
    if (muc) moi[musicId] = muc;
    else delete moi[musicId];
    return { muc: moi };
  });
}

/* ═════════════════════ CẦU HUỶ — cùng khuôn `setDonTieng` ═══════════════════════════════════════
   Sổ là tầng THUẦN (gate chạy nó dưới Node), không được import `native.ts`. `useLamSachGiongTuDong`
   cắm hàm huỷ thật lúc mount; gate cắm hàm giả. */
let huyTask: ((taskId: string) => void) | null = null;

export function setHuyLamSach(f: ((taskId: string) => void) | null): void {
  huyTask = f;
}

/** Nút «Làm sạch lại» trên huy hiệu lỗi: gỡ mục lỗi (mở lại cửa phép soi) rồi đánh một nhịp. */
export function thuLaiLamSach(musicId: string): void {
  datMuc(musicId, null);
  useLamSachGiong.setState((s) => ({ nhip: s.nhip + 1 }));
}

/** Đóng dự án / `clearAll`: file trong sân tiếng sắp bị dọn, nên `daLam` phải quên theo. */
export function quenHetLamSach(): void {
  for (const m of Object.values(useLamSachGiong.getState().muc)) if (m.pha === 'dang') huyTask?.(m.taskId);
  useLamSachGiong.setState({ muc: {}, daLam: {} });
}

/** Dải này CẦN một lượt làm sạch không: có ý định, có nguồn, chưa có file (hoặc file của chuỗi cũ). */
export function canLamSach(dai: Pick<MusicTrack, 'giongSach' | 'sourcePath'>): boolean {
  const gs = dai.giongSach;
  if (!gs || !dai.sourcePath) return false;
  return !gs.duong || gs.phienBan !== PHIEN_BAN_LAM_SACH;
}

/**
 * SOI cả danh sách: gắn file đã có, bắt đầu những lượt còn thiếu, huỷ những lượt không còn ai cần.
 * Gọi bao nhiêu lần cũng được. `chay` được TIÊM (cùng lẽ `capNhatTachTieng`): gate tiêm hàm giả.
 *
 * `datFile(musicId, file)` là cửa TRẦN của store — nó tự bỏ qua dải đã mất ý định hoặc đã bị xoá.
 */
export async function capNhatLamSach(
  dsDai: readonly MusicTrack[],
  chay: (yc: { taskId: string; musicId: string; inputPath: string }) => Promise<FileSach>,
  datFile: (musicId: string, file: FileSach) => void,
): Promise<string[]> {
  const so = useLamSachGiong.getState();

  /* HUỶ việc thừa: dải bị xoá hoặc ⌘Z gỡ ý định trong lúc ffmpeg còn chạy. Không huỷ thì một cú undo
     để lại một tiến trình đốt CPU cho một file không ai đọc (luật «không để tiến trình rò»). */
  const conCan = new Set(dsDai.filter((d) => d.giongSach).map((d) => d.id));
  for (const [id, m] of Object.entries(so.muc)) {
    if (conCan.has(id)) continue;
    datMuc(id, null);
    if (m.pha === 'dang') huyTask?.(m.taskId);
  }

  const canLam: MusicTrack[] = [];
  for (const d of dsDai) {
    if (!canLamSach(d)) continue;
    const coSan = so.daLam[khoaLamSach(d.sourcePath as string)];
    if (coSan) datFile(d.id, coSan);
    else if (!so.muc[d.id]) canLam.push(d);
  }

  await Promise.all(
    canLam.map(async (dai) => {
      const taskId = newId('lamsach');
      datMuc(dai.id, { pha: 'dang', taskId });
      try {
        const kq = await chay({ taskId, musicId: dai.id, inputPath: dai.sourcePath as string });
        // Mục đã bị gỡ giữa chừng (huỷ/undo/xoá) ⇒ vẫn GIỮ file vào `daLam` (⌘⇧Z lấy lại tức thì) nhưng
        // KHÔNG gắn vào dải — cửa trần tự từ chối dải đã mất ý định, đây chỉ là nói ra cho rõ.
        const conMuc = useLamSachGiong.getState().muc[dai.id]?.taskId === taskId;
        useLamSachGiong.setState((s) => ({ daLam: { ...s.daLam, [khoaLamSach(dai.sourcePath as string)]: kq } }));
        if (conMuc) {
          datMuc(dai.id, null);
          datFile(dai.id, kq);
        }
      } catch (err) {
        const chu = err instanceof Error ? err.message : String(err);
        const conMuc = useLamSachGiong.getState().muc[dai.id]?.taskId === taskId;
        // HUỶ không phải lỗi: cửa đã huỷ tự gỡ mục. Ghi đè ở đây là để lại dấu đỏ trên việc người dựng chủ động dừng.
        if (!conMuc || /cancel/i.test(chu)) {
          if (conMuc) datMuc(dai.id, null);
          return;
        }
        datMuc(dai.id, { pha: 'loi', taskId, loi: chu });
      }
    }),
  );
  return canLam.map((d) => d.id);
}
