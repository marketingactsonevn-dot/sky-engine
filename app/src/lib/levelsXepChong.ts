/**
 * LEVELS XẾP CHỒNG BỐN BỘ — phía app (HM-RT-11) + hằng của Levels tự động / ống hút (HM-RT-10).
 *
 * ==========================================================================================
 * BỐN BỘ, MỘT QUY ƯỚC
 * ==========================================================================================
 * `LevelsParams` có bộ CHUNG (năm trường đầu, áp cho `channel`) và ba bộ KÊNH `r`/`g`/`b`. Engine áp ba bộ kênh
 * TRƯỚC rồi bộ chung (`tonecurve.build_lut`, thứ tự Photoshop/Compositor). Bộ chọn kênh trên panel là TRẠNG THÁI
 * PHIÊN (`useToolStore.levelsKenh`): «RGB» sửa bộ chung, «R» sửa bộ `r` — như ô Channel của Photoshop.
 *
 * DẠNG CŨ (trước HM-RT-11): một bộ + `channel` ∈ r/g/b = «năm số này áp riêng kênh R». Engine đọc nó ĐÚNG nghĩa
 * cũ mãi mãi (ba bộ kênh mặc định đồng nhất ⇒ bảng tra trùng từng bit) nên KHÔNG có bộ di trú lúc nạp. App chỉ
 * cần một phép ĐỔI DẠNG không đổi pixel — `chuanHoaLevels`: năm số dời sang bộ kênh ấy, bộ chung về đồng nhất,
 * `channel` = "rgb". Nó chạy ở ĐÚNG hai chỗ: lúc panel ĐỌC (hiện số đúng chỗ) và lúc GHI một lá `levels.*`
 * (`types.writeParam` — mọi thanh, ⌘Z, chỉnh đồng loạt đều qua đó), nên dạng cũ không bao giờ bị ghi chồng sai.
 * Ca duy nhất không đổi dạng được: dạng cũ mà bộ kênh cùng tên CŨNG đã chạm (chỉ có ở JSON sửa tay) — hai bộ
 * nối tiếp trên một kênh không gộp thành một bộ; để nguyên, engine vẫn áp đúng.
 *
 * Gate: `npm run check:retouch:levels` (engine trùng bit + app `scripts/retouch/check-levels.ts`).
 */
import type { LevelsKenh, LevelsParams, RetouchParams } from './types';

/** Bốn bộ theo thứ tự ô chọn kênh. */
export type KenhLevels = 'rgb' | 'r' | 'g' | 'b';
export const KENH_LEVELS: readonly KenhLevels[] = ['rgb', 'r', 'g', 'b'];
/** Năm trường của một bộ — thứ tự hàng thanh trượt. */
export const LEVELS_TRUONG = ['in_black', 'in_white', 'gamma', 'out_black', 'out_white'] as const;
export type LevelsTruong = (typeof LEVELS_TRUONG)[number];

/** Ba chế độ tự cân (thứ tự nút) — trùng `tu_can_levels.CHE_DO`, gate so. */
export const LEVELS_AUTO_MODES = ['tuong_phan', 'mau', 'mau_trung_tong'] as const;
export type LevelsAutoMode = (typeof LEVELS_AUTO_MODES)[number];
/** Ba ống hút — trùng `tu_can_levels.DIEM_ONG_HUT`. */
export const LEVELS_ONG_HUT = ['den', 'xam', 'trang'] as const;
export type LevelsOngHut = (typeof LEVELS_ONG_HUT)[number];

/** Cờ `/health.features` của hai route (`POST /levels/auto`, `POST /levels/pick`). */
export const LEVELS_AUTO_FEATURE = 'levelsAuto';
export const LEVELS_PICK_FEATURE = 'levelsPick';

const MAC_DINH: Readonly<LevelsKenh> = { in_black: 0, in_white: 255, gamma: 1, out_black: 0, out_white: 255 };

export function boDongNhat(): LevelsKenh {
  return { ...MAC_DINH };
}

/** Một bộ năm số lệch khỏi đồng nhất — cùng phép so của `tonecurve._bo_cham`. Vắng bộ ⇒ false. */
export function boCham(k: Partial<LevelsKenh> | null | undefined): boolean {
  if (!k) return false;
  return LEVELS_TRUONG.some((f) => {
    const v = k[f];
    return typeof v === 'number' && v !== MAC_DINH[f];
  });
}

function nam(lv: Partial<LevelsKenh>): LevelsKenh {
  const out = boDongNhat();
  for (const f of LEVELS_TRUONG) {
    const v = lv[f];
    if (typeof v === 'number' && Number.isFinite(v)) out[f] = v;
  }
  return out;
}

/** Dạng CŨ cần đổi: `channel` là r/g/b (bộ chung đang áp riêng một kênh). */
export function laDangCu(lv: Partial<LevelsParams> | null | undefined): boolean {
  const ch = lv?.channel;
  return ch === 'r' || ch === 'g' || ch === 'b';
}

/**
 * Dạng CHUẨN của một nhóm Levels — xem khối đầu file. Không có gì để đổi ⇒ trả ĐÚNG đối tượng đã nhận (người gọi
 * dựa vào tham chiếu để không đẻ bước undo / lượt vẽ rỗng). Không bao giờ đổi pixel.
 */
export function chuanHoaLevels<T extends Partial<LevelsParams>>(lv: T): T {
  if (!laDangCu(lv)) return lv;
  const ch = lv.channel as 'r' | 'g' | 'b';
  if (!boCham(lv)) return { ...lv, channel: 'rgb' };
  if (boCham(lv[ch])) return lv;
  return { ...lv, ...boDongNhat(), channel: 'rgb', [ch]: nam(lv) };
}

/** Cả cây tham số với nhóm Levels đã chuẩn hoá — ĐÚNG đối tượng đã nhận khi không có gì đổi. Cho những chỗ ĐỌC
 *  một lá `levels.*` rồi GHI lại theo số vừa đọc (dán cộng, chỉnh đồng loạt): đọc trên dạng cũ là đọc sai bộ. */
export function chuanHoaLevelsTrong(params: RetouchParams): RetouchParams {
  const lv = chuanHoaLevels(params.levels);
  return lv === params.levels ? params : { ...params, levels: lv };
}

/** Đường tham số của trường `truong` trong bộ `kenh`: «RGB» = bộ chung. */
export function duongLevels(kenh: KenhLevels, truong: LevelsTruong): string {
  return kenh === 'rgb' ? `levels.${truong}` : `levels.${kenh}.${truong}`;
}

/** Các kênh R/G/B có bộ riêng đã chạm (sau chuẩn hoá) — panel đánh dấu để «Tự động Màu» không thành vô hình. */
export function kenhDaChinh(lv: Partial<LevelsParams>): Array<'r' | 'g' | 'b'> {
  const c = chuanHoaLevels(lv);
  return (['r', 'g', 'b'] as const).filter((k) => boCham(c[k]));
}
