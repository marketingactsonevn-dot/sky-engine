/**
 * LEVELS TỰ ĐỘNG — lõi phía app (HM-RT-10).
 *
 * Một cú bấm ở hàng «Tự động» của nhóm Levels ⇒ `POST /levels/auto` (engine đo trên ĐẦU VÀO Levels, histogram có
 * trọng số mặt nạ chủ thể — `engine/retouch/tu_can_levels.py`) ⇒ `useStore.applyLevels` ghi CẢ NHÓM vào thanh,
 * MỘT bước undo «Levels tự động». Chỉ ghi vào thanh: người dùng thấy số, kéo lại được, ⌘Z lùi đúng một bước.
 *
 * Ảnh đổi trong lúc chờ ⇒ `applyLevels` tự từ chối (so `photoId`); hai cú bấm dồn ⇒ chỉ cú sau được ghi (`luot`).
 */
import { levelsAuto as apiLevelsAuto } from '../lib/api';
import type { LevelsAutoMode } from '../lib/levelsXepChong';
import { isCanvas } from '../lib/types';
import { phanMauTat } from './tat';
import { useStore } from './useStore';
import { useToolStore } from './useToolStore';

let luot = 0;

export async function chayLevelsTuDong(che_do: LevelsAutoMode): Promise<void> {
  const s = useStore.getState();
  const photo = s.photoId ? s.photos[s.photoId] : null;
  if (!photo || isCanvas(photo)) return;
  const cua = ++luot;
  const tool = useToolStore.getState();
  tool.setLevelsBan(true);
  tool.setLevelsNote(null);
  try {
    const kq = await apiLevelsAuto(photo.path, phanMauTat(photo.params), che_do, s.previewNonce);
    if (cua !== luot) return;
    useStore.getState().applyLevels(photo.id, kq.levels, 'levels auto');
    if (kq.trungTinh === false) {
      useToolStore.getState().setLevelsNote({ photoId: photo.id, loai: 'auto', ma: 'khong-trung-tinh' });
    }
  } catch {
    if (cua === luot) useToolStore.getState().setLevelsNote({ photoId: photo.id, loai: 'auto', ma: 'im' });
  } finally {
    if (cua === luot) useToolStore.getState().setLevelsBan(false);
  }
}
