/**
 * ĐÍCH ĐẾN CỦA NHỮNG NHÓM KHÔNG CÓ NÚM — bảng dẫn đường của Trung tâm cấu hình (05/09, vòng 3).
 *
 * =================================================================================================
 * NÓ THAY CÂU GÌ, VÀ VÌ SAO CÂU ẤY PHẢI CHẾT
 * =================================================================================================
 * Bản 2.4 in ở cuối bảng núm đúng một dòng:
 *
 *     «Chưa kê: 9 nhóm chưa có núm — Shadow Engine · Crop Engine · Upscaler · Export · Cache ·
 *      AI Models · Logging · Debug · AI & Upcoming Engines»
 *
 * Đại ca gọi nó là **vô dụng với người dùng**, và đúng: nó nói ra chín cái TÊN rồi bỏ người đọc ở
 * đó. Không tên nào bấm được, không tên nào nói được «vậy thì tôi chỉnh nó ở đâu».
 *
 * Bảng dưới đây là câu trả lời cho từng tên. Hai nhóm đã rời khỏi danh sách vì nay có núm THẬT
 * (`shadow_engine`: hai hằng của `backdrop_shadow.py` · `crop_engine`: hai khoảng chừa của
 * `autocrop.py`); bảy nhóm còn lại **không cần núm** — UI đúng của chúng là một trạng thái, một
 * đường dẫn, một hành động bảo trì hay một khu quản lý model, và tất cả những thứ ấy ĐÃ CÓ trong
 * hub. Việc còn thiếu chỉ là chỉ đường tới chúng.
 *
 * =================================================================================================
 * MỘT HÀNG Ở ĐÂY LÀ MỘT HÀNH ĐỘNG THẬT, KHÔNG PHẢI MỘT NHÃN DÁN
 * =================================================================================================
 * Bấm một hàng thì hub ĐỔI TAB, MỞ đúng khối gập của đích (nếu có), và CUỘN tới đó. Ba việc ấy
 * đổi thứ đang hiện trên màn hình — nên nó lọt qua được luật (d) của Đại ca («mọi control mới phải
 * đổi hành vi thật của app»), trong khi một dòng chữ in chín cái tên thì không.
 *
 * NGUỒN SỰ THẬT: `nhom` phải là một `data-hub-nhom` CÓ THẬT trong cây. Gate `check:cchub` mục 4
 * dựng hub, đi hết bốn tab, gom mọi `data-hub-nhom` rồi đối chiếu với bảng này — nên một đích gõ
 * sai tên, hay một mục bị xoá trong lượt dọn sau, là màn đỏ chứ không phải một cú bấm không làm gì.
 */
import type { HubTab } from './hubTab';

export interface DichNhom {
  /** Tab phải mở. */
  tab: HubTab;
  /** Neo `data-hub-nhom` của mục đích — phải tồn tại trong cây (gate canh). */
  nhom: string;
  /** Khoá `openGroups` phải bật khi tới nơi, nếu đích nằm trong một khối gập. */
  mo?: string;
  /** Câu nói đích ở đâu, tiếng Anh (i18n dịch) — «Engine & model › AI models». */
  nhan: string;
  /** Một dòng: nhóm này được điều khiển bằng CÁI GÌ ở đó. */
  bang: string;
}

/* Ba khoá `openGroups` của ControlCenter — khai ở đây để bảng này không gõ lại chuỗi ma. */
export const MO_STORAGE = '@storage';
export const MO_AI_KEM = '@ai-kem-theo';

/**
 * Khoá = `id` của nhóm trong `engine/retouch/registry.py`. Nhóm nào có núm thì KHÔNG có mặt ở
 * đây — bảng núm của tab Nâng cao đã là đích của nó.
 */
export const DICH_NHOM: Record<string, DichNhom> = {
  upscaler: {
    tab: 'engine',
    nhom: 'upscaler',
    nhan: 'Engine & model › AI upscaling',
    bang: 'Download, delete or move the Real-ESRGAN weights; ×2/×4 is switched on per batch in the Export dialog.',
  },
  ai_models: {
    tab: 'engine',
    nhom: 'ai_models',
    mo: MO_AI_KEM,
    nhan: 'Engine & model › Models shipped inside the app',
    bang: 'Seven files inside the installer: name, size, licence and whether each is on disk.',
  },
  future_engines: {
    tab: 'engine',
    nhom: 'future_engines',
    nhan: 'Engine & model › Image generation (sd.cpp)',
    bang: 'The heavy local AI stores — generation weights and the detail-restoration model.',
  },
  export: {
    tab: 'macdinh',
    nhom: 'export',
    nhan: 'Defaults › Export',
    bang: 'Output folder, file format and JPEG quality — the same settings the Export dialog and ⌘E use.',
  },
  debug: {
    tab: 'macdinh',
    nhom: 'debug',
    nhan: 'Defaults › Face overlay',
    bang: 'The diagnostic layers drawn over the face. They change what you see, never the exported pixels.',
  },
  cache: {
    tab: 'hethong',
    nhom: 'cache',
    mo: MO_STORAGE,
    nhan: 'System › Free up disk space',
    bang: 'What the engine is holding in RAM, and the button that hands it back.',
  },
  logging: {
    tab: 'hethong',
    nhom: 'logging',
    nhan: 'System › Maintenance & logs',
    bang: 'Log detail, the log folder, and the bundle the “Collect logs” button writes to the Desktop.',
  },
};

/** Đích của một nhóm, hoặc `null` khi nhóm ấy không có đích khai sẵn. */
export function dichCuaNhom(id: string): DichNhom | null {
  return DICH_NHOM[id] ?? null;
}
