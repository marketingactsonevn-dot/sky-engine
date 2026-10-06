/**
 * NỐI SỔ LÀM SẠCH GIỌNG VỚI FFMPEG THẬT — một hook, mount ở `CutWorkspace` cạnh `useTachTiengTuDong`
 * (C10 · HM-AI-08). Cùng ba tầng như sổ trích tiếng:
 *   · `engine/lamSachGiong.ts` — argv + luật đọc số đo. THUẦN.
 *   · `store/lamSachGiong.ts`  — sổ + phép soi. THUẦN.
 *   · `engine/native.ts`       — biết Tauri (`lamSachGiongRa`).
 *   · **file này**             — chỗ DUY NHẤT ba tầng gặp nhau; chỉ chạy trong app thật.
 *
 * `[musicTracks, nhip]` là phụ thuộc đúng: ý định (`giongSach`) nằm trên dải, nên mọi ca sinh việc mới
 * (bấm menu, mở dự án, ⌘Z/⌘⇧Z, xoá dải) đều là một lần `musicTracks` đổi; `nhip` là nút «Làm sạch lại».
 * Phép soi tự bỏ qua dải đã có file / đang chạy, nên chạy lại bao nhiêu lần cũng chỉ ra phần còn thiếu.
 */
import { useEffect } from 'react';

import { cancelNativeTask, isTauri, lamSachGiongRa } from '../engine/native';
import { capNhatLamSach, setHuyLamSach, useLamSachGiong } from '../store/lamSachGiong';
import { useStore } from '../store/useStore';

export function useLamSachGiongTuDong(): void {
  const musicTracks = useStore((s) => s.musicTracks);
  const datFileGiongSach = useStore((s) => s.datFileGiongSach);
  const nhip = useLamSachGiong((s) => s.nhip);

  useEffect(() => {
    if (!isTauri()) return;
    setHuyLamSach((taskId) => void cancelNativeTask(taskId).catch(() => undefined));
    return () => setHuyLamSach(null);
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    void capNhatLamSach(musicTracks, (yc) => lamSachGiongRa(yc), datFileGiongSach);
  }, [musicTracks, datFileGiongSach, nhip]);
}
