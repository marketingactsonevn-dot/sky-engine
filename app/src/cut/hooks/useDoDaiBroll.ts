/**
 * NỐI HÀNG ĐO LƯỜI ĐỘ DÀI B-ROLL VỚI PHÉP ĐO THẬT — một hook, mount ở `CutWorkspace` (HM-FC-31).
 *
 * Luật hàng đo ở `services/doDaiBrollLuoi.ts` (thuần, có gate); file này chỉ cắm phép đo thật và nghe
 * store. NGHE BẰNG `useStore.subscribe`, KHÔNG bằng selector: `overlays` đổi ở MỌI nhịp của một cú kéo
 * lớp, và một selector ở đây là bắt cả workspace render lại từng nhịp ấy. Lời nghe chỉ hỏi `canDoDai`
 * (vài phép so + một lần tra Map mỗi B-roll) — việc thật chạy nền, tuần tự.
 *
 * PHÉP ĐO — CÙNG phép với lúc thêm B-roll trước (`doDoDaiVideo`: thẻ `<video>` đọc metadata), để trần
 * kẹp và độ dài mặc định của một lớp mới là MỘT con số; thẻ không đọc được thì hỏi ffprobe của bản cài
 * (`engine.probe`, chính thứ exporter tin), bản web không có bước này.
 */
import { useEffect } from 'react';

import { engine, isDesktop } from '../engine';
import { doDoDaiVideo } from '../services/doDaiAmThanh';
import { canDoDai, capNhatDoDaiBroll, type DoDaiFile } from '../services/doDaiBrollLuoi';
import { useStore } from '../store/useStore';
import type { OverlayItem } from '../types';

const doDaiThat: DoDaiFile = async (lop) => {
  if (lop.contentUrl) {
    const giay = await doDoDaiVideo(lop.contentUrl).catch(() => null);
    if (giay) return giay;
  }
  if (isDesktop && lop.sourcePath) {
    const probe = await engine.probe({ path: lop.sourcePath, name: '', sizeBytes: 0 }).catch(() => null);
    if (probe && probe.durationSec > 0) return probe.durationSec;
  }
  return null;
};

export function useDoDaiBroll(): void {
  useEffect(() => {
    const chay = (overlays: readonly OverlayItem[]) => {
      if (!overlays.some(canDoDai)) return;
      void capNhatDoDaiBroll(
        () => useStore.getState().overlays,
        doDaiThat,
        (bang) => useStore.getState().ghiDoDaiFileBroll(bang),
      );
    };
    chay(useStore.getState().overlays);
    return useStore.subscribe((s, truoc) => {
      if (s.overlays !== truoc.overlays) chay(s.overlays);
    });
  }, []);
}
