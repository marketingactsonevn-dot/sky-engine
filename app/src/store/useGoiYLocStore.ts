/**
 * LƯỢT CHẤM GỢI Ý LỌC ẢNH ĐANG CHẠY (HM-AI-04) — tiến độ + nút Dừng. Kết quả KHÔNG nằm ở đây:
 * nó đi thẳng vào `Photo.goiY` qua `useStore.datGoiY` (một nguồn sự thật, lưu theo phiên).
 *
 * VÌ SAO STORE RIÊNG: cùng lý do `useCanhBaoClipStore` — đây là trạng thái của một VIỆC NỀN, không
 * phải nội dung tài liệu: không undo, không lưu phiên. Đóng popover lọc không dừng lượt chấm.
 *
 * Dòng chảy: `POST /cull` (hàng job RIÊNG của engine — không chặn lô xuất, và engine tự nhường khi
 * lô xuất đang chạy) → SSE `/cull/{id}/events`, mỗi khung `progress` mang `goiY` của một ảnh →
 * dồn vào bộ đệm, xả vào store mỗi `NHIP_XA_MS` (3 000 ảnh = 3 000 khung; mỗi khung một lượt ghi
 * `photos` là 3 000 lượt sao chép map 3 000 mục) → hết luồng thì hỏi `GET /cull/{id}` MỘT lần để
 * vá khung nào lỡ rơi. Luồng SSE đứt ⇒ rơi về hỏi mỗi giây cho tới trạng thái cuối.
 */
import { create } from 'zustand';

import { cancelCull, getCull, startCull, streamCullEvents, type CullJob } from '../lib/api';
import { docGoiY, type GoiYLoc } from '../lib/goiYLoc';
import { useStore } from './useStore';

/** Nhịp xả kết quả vào store (ms) — đủ thưa để 3 000 khung thành ~vài chục lượt ghi. */
export const NHIP_XA_MS = 400;

export type TrangThaiCham = 'nghi' | 'chay' | 'xong' | 'huy' | 'loi';

export interface GoiYLocState {
  trangThai: TrangThaiCham;
  jobId: string | null;
  done: number;
  total: number;
  /** Số ảnh engine bỏ qua (thiếu file, không giải mã được) ở lượt gần nhất. */
  boQua: number;
  loi: string | null;
  /** Chấm các ảnh `ids` (id = đường dẫn ảnh). Ảnh canvas/không đường dẫn tự bị loại. */
  batDau(ids: readonly string[]): Promise<void>;
  dung(): Promise<void>;
}

function laTrangThaiCuoi(s: string): boolean {
  return s === 'done' || s === 'failed' || s === 'cancelled';
}

export const useGoiYLocStore = create<GoiYLocState>((set, get) => ({
  trangThai: 'nghi',
  jobId: null,
  done: 0,
  total: 0,
  boQua: 0,
  loi: null,

  async batDau(ids) {
    if (get().trangThai === 'chay') return;
    const st = useStore.getState();
    const idTheoPath = new Map<string, string>();
    for (const id of ids) {
      const p = st.photos[id];
      if (!p || p.kind === 'canvas' || !p.path || p.path.startsWith('blob:') || p.path.startsWith('web:')) continue;
      idTheoPath.set(p.path, id);
    }
    const paths = [...idTheoPath.keys()];
    if (paths.length === 0) return;
    set({ trangThai: 'chay', jobId: null, done: 0, total: paths.length, boQua: 0, loi: null });

    let dem: Record<string, GoiYLoc> = {};
    let hen: ReturnType<typeof setTimeout> | null = null;
    const xa = () => {
      hen = null;
      if (Object.keys(dem).length === 0) return;
      const lo = dem;
      dem = {};
      useStore.getState().datGoiY(lo);
    };
    const nhan = (path: string, raw: unknown) => {
      const id = idTheoPath.get(path);
      const g = docGoiY(raw);
      if (!id || !g) return;
      dem[id] = g;
      hen ??= setTimeout(xa, NHIP_XA_MS);
    };

    try {
      const job = await startCull(paths);
      set({ jobId: job.id });
      let cuoi: CullJob | null = null;
      try {
        await streamCullEvents(job.id, (ev) => {
          if (ev.type === 'progress') {
            if (ev.goiY !== undefined) nhan(ev.path, ev.goiY);
            set({ done: ev.done, total: ev.total });
          }
        });
      } catch {
        /* luồng đứt — rơi về hỏi dưới đây */
      }
      for (;;) {
        cuoi = await getCull(job.id);
        set({ done: cuoi.done, total: cuoi.total });
        if (laTrangThaiCuoi(cuoi.state)) break;
        await new Promise((r) => setTimeout(r, 1000));
      }
      // Vá: mọi kết quả engine có mà khung SSE lỡ rơi.
      for (const o of cuoi.outputs) nhan(o.path, o.goiY);
      if (hen) clearTimeout(hen);
      xa();
      set({
        trangThai: cuoi.state === 'done' ? 'xong' : cuoi.state === 'cancelled' ? 'huy' : 'loi',
        boQua: cuoi.skipped.length,
        loi: cuoi.state === 'failed' ? cuoi.error : null,
      });
    } catch (e) {
      if (hen) clearTimeout(hen);
      xa();
      set({ trangThai: 'loi', loi: e instanceof Error ? e.message : String(e) });
    }
  },

  async dung() {
    const { jobId, trangThai } = get();
    if (trangThai !== 'chay' || !jobId) return;
    try {
      await cancelCull(jobId);
    } catch {
      /* engine đã tắt — vòng hỏi của `batDau` sẽ tự về trạng thái lỗi */
    }
  },
}));
