/**
 * NỐI SỔ TÁCH NGƯỜI VỚI ENGINE THẬT — một hook, mount ở `CutWorkspace` cạnh `useLamSachGiongTuDong`
 * (HM-AI-27). Cùng ba tầng như sổ làm sạch giọng:
 *   · `core/matNaNguoi.ts`   — hợp đồng chuỗi + phép đổi giờ. THUẦN.
 *   · `store/tachNguoi.ts`   — sổ + phép soi. THUẦN.
 *   · `engine/maskTracking.ts`              — cửa engine (`tachNguoiQuaEngine`).
 *   · **file này**           — chỗ DUY NHẤT ba tầng gặp nhau; chỉ chạy trong app thật (Tauri).
 *
 * `[segments, nhip]` là phụ thuộc đúng: ý định (`matNa.hinh === 'nguoi'`) nằm trên clip, nên mọi ca sinh
 * việc mới (chọn «Người», ⌘Z/⌘⇧Z, tỉa rộng, xoá clip) đều là một lần `segments` đổi; `nhip` là nút «Thử lại».
 * Phép soi tự bỏ qua clip đã có chuỗi phủ đoạn / đang chạy, nên chạy lại bao nhiêu lần cũng chỉ ra phần thiếu.
 */
import { useEffect } from 'react';

import { isTauri } from '../engine/native';
import { tachNguoiQuaEngine } from '../engine/maskTracking';
import { duongNguonCua } from '../services/kenBurns';
import { capNhatTachNguoi, setHuyTachNguoi, useTachNguoi, type KetQuaChay } from '../store/tachNguoi';
import { useStore } from '../store/useStore';

/** Bộ điều khiển huỷ của từng lượt đang chạy — `taskId` → AbortController. */
const DIEU_KHIEN = new Map<string, AbortController>();

export function useTachNguoiTuDong(): void {
  const segments = useStore((s) => s.segments);
  const datChuoi = useStore((s) => s.datChuoiMatNaNguoi);
  const nhip = useTachNguoi((s) => s.nhip);

  useEffect(() => {
    if (!isTauri()) return;
    setHuyTachNguoi((taskId) => DIEU_KHIEN.get(taskId)?.abort());
    return () => setHuyTachNguoi(null);
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    void capNhatTachNguoi(
      segments,
      async (yc, tienDo): Promise<KetQuaChay> => {
        const dk = new AbortController();
        DIEU_KHIEN.set(yc.taskId, dk);
        try {
          const kq = await tachNguoiQuaEngine(yc.path, yc.batDau, yc.ketThuc, {
            onTienDo: tienDo,
            signal: dk.signal,
            ...(yc.vat ? { vat: yc.vat } : {}),
          });
          if (kq.ok) return { chuoi: kq.chuoi };
          if (kq.lyDo === 'huy') return { huy: true };
          return { loi: kq.lyDo === 'loi' ? kq.chiTiet || 'loi' : kq.lyDo };
        } finally {
          DIEU_KHIEN.delete(yc.taskId);
        }
      },
      datChuoi,
      duongNguonCua,
    );
  }, [segments, datChuoi, nhip]);
}
