/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * SỔ LƯỢT TRÍCH TIẾNG — trạng thái «đang tách tiếng…» của từng dải (mũi TÁCH-THẬT, 05/09/2026)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Kiến trúc và lý lẽ đầy đủ nằm ở `services/tachTiengService.ts` (bảng tham khảo bốn app dựng
 * phim và vì sao ta theo Olive chứ không theo Shotcut). File này chỉ là CHỖ GIỮ + ba hành động.
 *
 * ═══ VÌ SAO KHÔNG NHÉT VÀO `useStore` ═════════════════════════════════════════════════════════
 * Cùng đúng lý lẽ `duyetWatermark.ts` đã viết: mỗi `set()` của `useStore` đi qua `recordHistory`.
 * «Lượt trích chạy được 40%» mà thành một mục trong ⌘Z là rác — và tệ hơn thế: ⌘Z lúc ấy có thể
 * kéo `audioUrl` của bed về trỏ lại vào file 551 MB, tức dựng lại nguyên cái lỗi vừa chữa.
 *
 * ═══ VÌ SAO `tachAmThanh` VẪN ĐỒNG BỘ VÀ VẪN TRẢ `true` NGAY ══════════════════════════════════
 * Cú bấm «Tách âm thanh» đẻ bed NGAY (trỏ tạm vào nguồn, y như trước hôm nay), rồi lượt trích
 * chạy NỀN và chỉ ĐỔI `audioUrl` khi có file thật. Ba cái được cùng lúc:
 *   · thao tác của người dựng không bao giờ phải chờ ffmpeg — dải hiện ra tức thì, kéo được ngay;
 *   · `check:cut:tachtieng` (và mọi gate jsdom khác) không phải học một hợp đồng async mới;
 *   · và ca «app không có Rust» (bản web, gate) rơi về đúng hành vi cũ chứ không mất chức năng.
 *
 * ═══ CÙNG MỘT CỬA CHO CẢ HAI CA, VÀ ĐÓ LÀ CÂU TRẢ LỜI CHO FILE DỰ ÁN CŨ ═══════════════════════
 * Không có cửa «tách xong thì gọi». Có `capNhatTachTieng(...)` — một cú SOI toàn bộ danh sách
 * dải: «dải nào là tiếng của một nguồn video mà SỔ chưa có mục, thì trích». Bed vừa đẻ thoả điều
 * kiện ấy; bed nạp từ một `.fastcut.json` lưu tháng trước cũng thoả ĐÚNG điều kiện ấy (sổ sống
 * theo phiên, và `reviveUrls` vừa dựng lại `audioUrl` của nó từ `sourcePath`, tức lại trỏ vào
 * file video). Một luật, hai ca, không đường di trú riêng và không cờ mới trong `projectSchema`.
 *
 * File export MỘT giá trị runtime (`useTachTieng`) cho Fast Refresh — §I-bis-2; các hành động là
 * hàm thường, không phải hook.
 */
import { create } from 'zustand';

import { newId } from '../core/id';
import { laTiengTachRa, type DauNguon } from '../core/tiengTach';
import type { MusicTrack } from '../types';

/** Một lượt trích đang sống. Bed nào không có mục ở đây là bed không dính dáng gì tới việc này. */
export interface MucTachTieng {
  /**
   * `dang` — ffmpeg đang chạy; `xong` — có file, `audioUrl` đã trỏ vào nó; `loi` — đã thử và
   * hỏng; `huy` — người dựng bấm dừng.
   *
   * `loi` và `huy` PHẢI là hai pha khác nhau dù hậu quả giống hệt (dải còn phát từ file video),
   * vì câu nói ra khác nhau: một cái là app hỏng, một cái là việc người dùng vừa chủ động làm.
   * Và cả hai đều phải ĐỂ LẠI MỘT MỤC trong sổ — mục ấy chính là thứ chặn phép soi khởi động
   * lại ngay lượt sau (xem `capNhatTachTieng`): quên nó đi là nút Dừng không bao giờ dừng.
   */
  pha: 'dang' | 'xong' | 'loi' | 'huy';
  /** Khoá của lượt trong sổ `Running` bên Rust — `cancelNativeTask(taskId)` giết nó. */
  taskId: string;
  /** Đường bản trích trong sân tạm; có từ lúc `xong`. File sống tới `clearAll`/thoát app. */
  duong?: string;
  /** Câu ffmpeg nói khi hỏng — hiện trên tooltip của dải, không nuốt. */
  loi?: string;
}

interface TachTiengState {
  muc: Record<string, MucTachTieng>;
  /**
   * Nhịp «xin soi lại».
   *
   * Phép soi chạy trong một `useEffect` phụ thuộc `[musicTracks, sources]` — hai thứ KHÔNG đổi
   * khi người dựng bấm «Tách lại». Con số này là chỗ cú bấm ấy chạm vào để effect chạy lại, và
   * nó là một SỐ chứ không phải một mảng id vì phép soi vốn đã tự lọc ra phần còn thiếu.
   */
  nhip: number;
  batDau: (musicId: string, taskId: string) => void;
  xong: (musicId: string, duong: string) => void;
  hong: (musicId: string, loi: string) => void;
  daHuy: (musicId: string) => void;
  /** Quên một dải (nó vừa bị xoá). Trả về mục cũ để người gọi còn biết phải xoá file nào. */
  quen: (musicId: string) => MucTachTieng | undefined;
  quenHet: () => void;
}

export const useTachTieng = create<TachTiengState>((set, get) => ({
  muc: {},
  nhip: 0,
  batDau: (musicId, taskId) =>
    set((s) => ({ muc: { ...s.muc, [musicId]: { pha: 'dang', taskId } } })),
  xong: (musicId, duong) =>
    set((s) => {
      const cu = s.muc[musicId];
      // Mục đã bị `quen` (dải xoá giữa chừng) thì KHÔNG dựng lại: một lượt trích về sau cú xoá
      // không được phép làm sống lại một dải không còn trên timeline.
      if (!cu) return s;
      return { muc: { ...s.muc, [musicId]: { ...cu, pha: 'xong', duong, loi: undefined } } };
    }),
  hong: (musicId, loi) =>
    set((s) => {
      const cu = s.muc[musicId];
      if (!cu) return s;
      return { muc: { ...s.muc, [musicId]: { ...cu, pha: 'loi', loi } } };
    }),
  daHuy: (musicId) =>
    set((s) => {
      const cu = s.muc[musicId];
      if (!cu) return s;
      return { muc: { ...s.muc, [musicId]: { ...cu, pha: 'huy', loi: undefined } } };
    }),
  quen: (musicId) => {
    const cu = get().muc[musicId];
    if (cu) {
      set((s) => {
        const moi = { ...s.muc };
        delete moi[musicId];
        return { muc: moi };
      });
    }
    return cu;
  },
  quenHet: () => set({ muc: {} }),
}));

/** Người dựng bấm DỪNG trên huy hiệu của dải. Giết ffmpeg, và ghi lại là chính họ đã dừng. */
export function huyTachTieng(musicId: string): void {
  const muc = useTachTieng.getState().muc[musicId];
  if (muc?.pha !== 'dang') return;
  useTachTieng.getState().daHuy(musicId);
  don?.huy(muc.taskId);
}

/** …và bấm TÁCH LẠI: xoá mục (mở lại cửa của phép soi) rồi đánh một nhịp để effect chạy lại. */
export function thuLaiTachTieng(musicId: string): void {
  useTachTieng.getState().quen(musicId);
  useTachTieng.setState((s) => ({ nhip: s.nhip + 1 }));
}

/* ═════════════════════ CẦU DỌN — cùng khuôn `stagedBridge.ts` ═════════════════════════════════
 *
 * `useStore` phải gọi được «huỷ lượt trích» và «dọn sân» khi dải bị xoá / dự án đóng, nhưng store
 * là tầng THUẦN (gate chạy nó dưới Node, không có Tauri) nên nó không được import `native.ts`.
 * Nó nói vào loa rỗng ở đây; `CutWorkspace` cắm loa thật lúc mount.
 */
export interface DonTieng {
  huy: (taskId: string) => void;
  xoaCaSan: () => void;
}

let don: DonTieng | null = null;

/** Cắm loa thật (CutWorkspace) hoặc loa giả (gate). Gọi lại thì THAY, không cộng dồn. */
export function setDonTieng(d: DonTieng | null): void {
  don = d;
}

/**
 * Dải vừa bị xoá khỏi timeline: giết lượt trích nếu nó còn đang chạy.
 *
 * ⚠️ VÀ CỐ Ý **KHÔNG XOÁ FILE ĐÃ TRÍCH** — cùng đúng luật `stagedBridge.ts` đã ghi cho
 * `removeSource`: dải vừa xoá còn sống trong ngăn xếp lịch sử để ⌘Z trả lại, và xoá bản trích
 * của nó ngay lúc này nghĩa là undo trả về một dải trỏ vào một file không còn tồn tại — đúng bài
 * FC-02 với objectURL, chỉ đổi loại tài nguyên. Bản trích nặng vài MB và chờ tới `clearAll` hoặc
 * tới lượt thoát app (`cut::clear_staged_tieng` ở `RunEvent::Exit`), y như mảnh staging watermark.
 *
 * Mục thì XỬ LÝ THEO PHA — xem hai nhánh trong thân hàm; đó là chỗ ⌘Z được phục vụ đúng.
 */
export function quenTachTieng(musicId: string): void {
  const muc = useTachTieng.getState().muc[musicId];
  if (!muc) return;
  if (muc.pha === 'dang') {
    /* CÒN ĐANG CHẠY ⇒ giết, và GỠ mục. Gỡ vì ⌘Z sau đó trả về một dải mà bản trích CHƯA có: mục
       còn lại sẽ chặn phép soi và dải ấy nằm đó vĩnh viễn phát từ file video. */
    useTachTieng.getState().quen(musicId);
    don?.huy(muc.taskId);
    return;
  }
  /* ĐÃ XONG (hoặc đã hỏng/đã huỷ) ⇒ GIỮ NGUYÊN mục. Ngược hẳn vế trên, và cùng một lý do: ⌘Z
     trả về một dải mà `audioUrl` đã là bản trích — file vẫn còn (xem khối chú thích trên: không
     xoá file ở cửa này), nên trích lại là đốt một lượt ffmpeg 551 MB cho một việc đã xong. */
}

/** Đóng dự án / `clearAll` — điểm DUY NHẤT lịch sử bị xoá sạch, nên cũng là chỗ dọn thật. */
export function donHetTachTieng(): void {
  const dsMuc = Object.values(useTachTieng.getState().muc);
  useTachTieng.getState().quenHet();
  for (const m of dsMuc) if (m.pha === 'dang') don?.huy(m.taskId);
  don?.xoaCaSan();
}

/**
 * Dải này CẦN một bản trích không.
 *
 * MỘT VẾ VỀ DANH TÍNH, KHÔNG PHẢI VỀ TRẠNG THÁI — và đó là cả bài học của một lượt chạy hỏng.
 *
 * Bản đầu hỏi thêm «và `audioUrl` của nó CÒN trỏ vào chính file video», nghe rất hợp lý: xong
 * một lượt thì `audioUrl` là bản trích nên cửa tự đóng. Nó ĐỎ trong app thật, và lý do đáng chép
 * lại: `setSourceRef` dựng `SourceEntry` với `url: null` khi `sources` còn rỗng, và chỉ lượt
 * `setVideoSource` SAU đó mới điền url vào entry ấy. Đường nạp thật (`useLoadSource`) gọi đúng
 * thứ tự ấy nên nó có url; nhưng bất cứ đường nào gọi ngược lại thì `sources[0].url === null`
 * VĨNH VIỄN, và phép so `audioUrl === n.url` sai với MỌI dải — lượt trích không bao giờ chạy,
 * trong im lặng. Một điều kiện đúng-nhưng-mong-manh, hỏng bởi một thứ tự gọi ở tận đâu.
 *
 * Nên câu hỏi ở đây chỉ còn là câu hỏi DANH TÍNH («dải này có phải tiếng của một nguồn video
 * không»), và câu hỏi TRẠNG THÁI («đã trích chưa») được trả lời bởi thứ đang giữ trạng thái —
 * SỔ. `capNhatTachTieng` bỏ qua mọi dải đã có mục. Hai câu hỏi, hai chỗ, không chỗ nào phải đoán
 * hộ chỗ kia.
 *
 * VÀ NÓ AN TOÀN CẢ KHI ĐOÁN SAI: `tenFileTieng` đặt tên theo id của bed, còn argv mang `-y`, nên
 * một lượt trích thừa GHI ĐÈ đúng file cũ. Trích lại là tốn thời gian, không bao giờ là sai kết quả.
 *
 * Tách thành hàm thuần (thay vì gọi thẳng `laTiengTachRa`) để chỗ này còn một cái tên nói đúng
 * câu hỏi mà nó phục vụ, và để gate kiểm được nó dưới Node.
 */
export function canTrichTieng(
  dai: Pick<MusicTrack, 'audioUrl' | 'sourcePath'>,
  nguon: readonly DauNguon[],
): boolean {
  return laTiengTachRa(dai, nguon);
}

/**
 * SOI cả danh sách và bắt đầu những lượt còn thiếu. Gọi được bao nhiêu lần cũng được.
 *
 * `chay` được TIÊM VÀO chứ không import thẳng `native.ts`: store này bị gate jsdom nạp, và một
 * `import('@tauri-apps/api')` ở đường mô-đun là thứ đã hạ cả app một lần (xem đầu `native.ts`).
 * Người gọi thật (`CutWorkspace`) tiêm hàm thật; gate tiêm một hàm giả và đo được cả nhánh hỏng.
 */
export async function capNhatTachTieng(
  dsDai: readonly MusicTrack[],
  nguon: readonly DauNguon[],
  chay: (yeuCau: { taskId: string; musicId: string; inputPath: string }) => Promise<{ duong: string; url: string }>,
  datUrl: (musicId: string, url: string) => void,
): Promise<string[]> {
  const sotay = useTachTieng.getState();
  const canLam = dsDai.filter(
    (d) => d.sourcePath && canTrichTieng(d, nguon) && !sotay.muc[d.id],
  );
  await Promise.all(
    canLam.map(async (dai) => {
      const taskId = newId('tachtieng');
      useTachTieng.getState().batDau(dai.id, taskId);
      try {
        const kq = await chay({ taskId, musicId: dai.id, inputPath: dai.sourcePath as string });
        // Thứ tự BẮT BUỘC: ghi sổ TRƯỚC, đổi `audioUrl` SAU. `xong` từ chối khi mục đã bị `quen`
        // (dải xoá giữa chừng), nên nhánh ấy không bao giờ đi tiếp tới `datUrl` của một dải đã
        // chết — thứ sẽ dựng lại nó trong `musicTracks` qua đường `map`.
        const truoc = useTachTieng.getState().muc[dai.id];
        useTachTieng.getState().xong(dai.id, kq.duong);
        if (truoc) datUrl(dai.id, kq.url);
      } catch (err) {
        const chu = err instanceof Error ? err.message : String(err);
        /* HUỶ KHÔNG PHẢI LỖI, và ở đây KHÔNG ĐỘNG VÀO SỔ: sổ đã được ghi đúng bởi chính cửa đã
           huỷ — `huyTachTieng` đặt pha `huy`, `quenTachTieng` (dải bị xoá) gỡ hẳn mục. Ghi đè
           thêm một lần ở đây là dựng lại mục cho một dải không còn tồn tại, và để lại một dấu
           «lỗi» đỏ trên một việc chính người dựng vừa chủ động làm. */
        if (!/cancel/i.test(chu)) useTachTieng.getState().hong(dai.id, chu);
      }
    }),
  );
  /* Trả về những dải ĐÃ được khởi động. Người gọi thường bỏ qua; kịch bản đo trong app đọc nó để
     phân biệt «trích hỏng» với «KHÔNG CÓ GÌ ĐỂ TRÍCH» — hai chuyện cho ra cùng một bảng số câm,
     và mất một lượt chạy ba phút để đoán ra là chuyện đã xảy ra thật (05/09). */
  return canLam.map((d) => d.id);
}
