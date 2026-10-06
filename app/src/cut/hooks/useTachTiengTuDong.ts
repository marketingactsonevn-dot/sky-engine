/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * NỐI SỔ TRÍCH TIẾNG VỚI FFMPEG THẬT — một hook, mount ở `CutWorkspace` (mũi TÁCH-THẬT, 05/09)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Ba tầng, mỗi tầng biết đúng phần của nó, và ranh giới là chỗ file này tồn tại:
 *   · `services/tachTiengService.ts` — argv và luật codec. THUẦN, chạy dưới Node.
 *   · `store/tachTieng.ts`           — sổ «dải nào đang tách». THUẦN, chạy dưới Node.
 *   · `engine/native.ts`             — biết Tauri.
 *   · **file này**                   — chỗ DUY NHẤT ba tầng gặp nhau, và nó là một hook nên nó
 *                                      chỉ chạy trong app thật.
 *
 * VÌ SAO LÀ MỘT PHÉP SOI CHỨ KHÔNG PHẢI MỘT LỜI GỌI SAU `tachAmThanh`. Vì có HAI ca phải phục vụ
 * và chúng vào từ hai cửa khác nhau: (a) Đại ca vừa bấm «Tách âm thanh»; (b) Đại ca vừa MỞ một
 * `.fastcut.json` lưu từ trước hôm nay, trong đó bed đã ghi `sourcePath` = file video và
 * `reviveUrls` vừa dựng lại `audioUrl` trỏ về đúng file ấy. Cả hai ca cho ra CÙNG một tình trạng
 * — «một dải tiếng tách ra mà `audioUrl` còn là URL của nguồn video» — nên chúng được phục vụ
 * bằng CÙNG một câu hỏi (`canTrichTieng`), không phải bằng hai đường mã. Dự án cũ vì thế mở lên
 * là tự lành, không cần đường di trú, không cần cờ mới trong `projectSchema`, và không cần một
 * câu cảnh báo bắt người dựng tự đi làm lại.
 *
 * `[musicTracks, sources]` là phụ thuộc đúng: hai thứ ấy đổi mới có thể sinh việc mới, và
 * `capNhatTachTieng` tự bỏ qua mọi dải đã có mục trong sổ — nên chạy lại bao nhiêu lần cũng chỉ
 * ra đúng những lượt còn thiếu.
 */
import { useEffect } from 'react';

import { cancelNativeTask, isTauri, trichTiengRa, xoaCaSanTieng } from '../engine/native';
import { capNhatTachTieng, setDonTieng, useTachTieng } from '../store/tachTieng';
import { useStore } from '../store/useStore';

export function useTachTiengTuDong(): void {
  const musicTracks = useStore((s) => s.musicTracks);
  const sources = useStore((s) => s.sources);
  const datUrlPhatThuNhac = useStore((s) => s.datUrlPhatThuNhac);
  /* Nút «Tách lại» đánh nhịp này — xem `TachTiengState.nhip`. Không có nó thì một cú bấm thử lại
     không làm `[musicTracks, sources]` nhúc nhích, và effect dưới đây không bao giờ chạy lại. */
  const nhip = useTachTieng((s) => s.nhip);

  /* Cắm loa dọn MỘT LẦN (cùng khuôn `initWatermarkSwap`): store gọi `quenTachTieng` /
     `donHetTachTieng` mà không phải biết Tauri là gì. */
  useEffect(() => {
    if (!isTauri()) return;
    setDonTieng({
      huy: (taskId) => void cancelNativeTask(taskId).catch(() => undefined),
      xoaCaSan: () => void xoaCaSanTieng(),
    });
    return () => setDonTieng(null);
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    const dauNguon = sources.map((e) => ({ url: e.url, path: e.ref.path }));
    /* `probe` của nguồn trả lời «codec tiếng là gì» ⇒ `-c:a copy` hay phải mã hoá lại. Tra theo
       `sourcePath` vì đó là thứ bed giữ nguyên (và cố ý giữ nguyên — nó là đường của EXPORTER). */
    const codecCua = (path: string | undefined): string | null =>
      sources.find((e) => e.ref.path === path)?.probe?.audio?.codecName ?? null;

    void capNhatTachTieng(
      musicTracks,
      dauNguon,
      (yc) =>
        trichTiengRa({
          taskId: yc.taskId,
          musicId: yc.musicId,
          inputPath: yc.inputPath,
          codecTieng: codecCua(yc.inputPath),
        }),
      datUrlPhatThuNhac,
    );
  }, [musicTracks, sources, datUrlPhatThuNhac, nhip]);
}
