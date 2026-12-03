/**
 * ẢNH → «CLIP ẢNH» (HM-AI-05) — phần BẨN: gọi engine, chạy ffmpeg, ghim đường cắt.
 *
 *   ảnh gốc ──engine `/anh-clip`──► PNG sRGB đã xoay/hạ khổ (`<config>/anh-clip/anh-<sha>.png`)
 *           ──`run_cut` + `buildAnhClipArgs`──► MP4 đúng khung (`<config>/anh-clip/clip-<khoá>.mp4`)
 *           ──cửa thả nguồn SẴN CÓ (`loadDroppedPath`)──► nguồn Fast Cut như mọi video
 *
 * BA QUYẾT ĐỊNH:
 *  1. KHÔNG MỞ ĐƯỜNG NẠP THỨ HAI. MP4 đi vào đúng cửa `cut-source` mà cú thả video đi (người gọi —
 *     `HopClipAnh` — gọi `loadDroppedPath`), nên luật định tuyến thay/nối nguồn chỉ có một bản.
 *  2. KHÔNG LỆNH RUST MỚI. `run_cut` đã mang tiến độ, nút huỷ, và nhánh dọn file cụt; thư mục ra do
 *     engine tạo (nó phải ghi PNG ở đó trước), nên không cần lệnh mkdir nào.
 *  3. CLIP ẢNH CẮT CHÍNH XÁC. MP4 để GOP mặc định (một khung khoá, ~1 MB/4 s) thay vì all-intra
 *     (15,6 MB/4 s — đo ở `engine/nenMo.ts`); cắt copy trên đó sẽ lùi về khung khoá đầu. Nên sau khi
 *     nạp, clip của nguồn này được GHIM `cutMode: 'precise'` (`ghimCatChinhXac`) — một ảnh tĩnh nén
 *     lại chỉ tốn ~1 s mỗi 4 s, và Boss vẫn đổi được về copy ở bảng thuộc tính nếu muốn.
 */
import { chuanHoaAnhQuaEngine } from '../engine/imageAnalysis';
import { buildAnhClipArgs, type KieuNen } from '../engine/nenMo';
import { canhChuanHoa, khoaClipAnh, type KhungClipAnh } from '../core/clipAnh';
import { engine, isDesktop } from '../engine';
import { useStore } from '../store/useStore';

/**
 * Lỗi nói bằng KHOÁ i18n tiếng Anh + tham số — người gọi dịch lúc hiện (luật store/services).
 * `caLo` = lỗi của CẢ MÁY (bản web, engine không trả lời, engine cũ), không của riêng ảnh này: ảnh
 * sau cũng sẽ hỏng y hệt, nên người gọi dừng lô sau MỘT câu thay vì N câu giống nhau.
 */
export type KetQuaClipAnh =
  | { ok: true; duong: string; dungLai: boolean }
  | { ok: false; loi: string; params?: Record<string, string>; caLo?: boolean };

function tenFile(duong: string): string {
  return duong.split(/[\\/]/).pop() ?? duong;
}

function noiDuong(thuMuc: string, ten: string): string {
  const sep = thuMuc.includes('\\') && !thuMuc.includes('/') ? '\\' : '/';
  return thuMuc.endsWith(sep) ? `${thuMuc}${ten}` : `${thuMuc}${sep}${ten}`;
}

/**
 * Dựng (hoặc dùng lại) clip ảnh của MỘT ảnh. Không nạp gì vào timeline — người gọi nạp qua cửa thả.
 * `taskId` là id của lượt `run_cut` — cùng id mà nút Huỷ của hộp gọi `cancelNativeTask`.
 */
export async function taoClipAnh(req: {
  anh: string;
  khung: KhungClipAnh;
  giay: number;
  nen: KieuNen;
  taskId: string;
}): Promise<KetQuaClipAnh> {
  const ten = tenFile(req.anh);
  if (!isDesktop) return { ok: false, caLo: true, loi: 'Photo clips need the desktop app - the browser build cannot run FFmpeg.' };

  const c = await chuanHoaAnhQuaEngine(req.anh, canhChuanHoa(req.khung));
  if (!c.ok) {
    if (c.lyDo === 'khongGoiDuoc') {
      return { ok: false, caLo: true, loi: 'The engine is not answering, and photo clips need it to read the photo. Restart the engine from the header, then try again.' };
    }
    if (c.lyDo === 'khongCoCo') {
      return { ok: false, caLo: true, loi: 'This engine is older than photo clips. Update the engine, then try again.' };
    }
    return { ok: false, loi: 'Could not read {name}: {error}', params: { name: ten, error: c.chiTiet ?? '' } };
  }

  const duong = noiDuong(c.dir, `clip-${khoaClipAnh(c.path, req.khung, req.giay, req.nen)}.mp4`);

  /* DÙNG LẠI khi file cùng khoá đã có và ĐỌC ĐƯỢC — probe thành công và dài đúng (lệch ≤ nửa giây).
     Một file cụt từ lần dựng bị huỷ giữa chừng không qua được phép này, nên nó bị dựng đè. */
  try {
    const probe = await engine.probe({ path: duong, name: tenFile(duong), sizeBytes: 0 });
    if (probe?.video && Math.abs(probe.durationSec - req.giay) <= 0.5) return { ok: true, duong, dungLai: true };
  } catch {
    /* chưa có file — dựng */
  }

  try {
    const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
    await invoke<number>('run_cut', {
      taskId: req.taskId,
      args: buildAnhClipArgs({
        anhPath: c.path,
        outputPath: duong,
        width: req.khung.width,
        height: req.khung.height,
        fps: req.khung.fps,
        giay: req.giay,
        nen: req.nen,
      }),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/cancel/i.test(msg)) return { ok: false, loi: 'Cancelled' };
    return { ok: false, loi: 'Could not build the clip for {name}: {error}', params: { name: ten, error: msg } };
  }
  return { ok: true, duong, dungLai: false };
}

/**
 * GHIM ĐƯỜNG CẮT CHÍNH XÁC cho mọi clip đang trỏ vào nguồn `duong` (xem quyết định 3 ở đầu file).
 * Gọi SAU khi `loadDroppedPath` xong — lúc ấy thanh nguồn đã lên track và đã được `promoteLoadedMaster`
 * biến thành clip dùng được. Clip đã tự ghim (copy hay precise) thì để nguyên: đó là quyết định của Boss.
 */
export function ghimCatChinhXac(duong: string): number {
  const st = useStore.getState();
  // MỌI mục nguồn mang đường này — thả cùng một ảnh hai lần là hai mục trỏ cùng một MP4.
  const ids = new Set(st.sources.filter((s) => s.ref.path === duong).map((s) => s.id));
  if (ids.size === 0) return 0;
  const idChinh = st.sources[0]?.id;
  const cacClip = st.segments.filter(
    (s) => ids.has(s.sourceId ?? idChinh ?? '') && !s.cutMode,
  );
  for (const s of cacClip) st.setSegmentCutMode(s.id, 'precise');
  return cacClip.length;
}
