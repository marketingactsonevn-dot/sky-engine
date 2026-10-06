/**
 * FAST CUT COLOUR PRESETS.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NÓ LÀ CÁI GÌ, VÀ VÌ SAO NÓ THIẾU
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Khối «Màu» của bảng thuộc tính clip có sẵn ba thứ: kho LUT, thanh cường độ, và chín núm
 * kiểu CapCut. Cái nó KHÔNG có là chỗ để CẤT một bộ đã cân: người dựng kéo chín núm cho clip 1
 * rồi phải kéo lại đúng chín núm ấy cho ba mươi clip sau — hoặc bỏ, và đó là cái thường xảy ra.
 *
 * Bên Retouch việc này đã có lời giải và đã sống lâu (`components/panels/PresetSection.tsx`):
 * lưu MỌI thanh trượt của một tab thành một cái tên, mở app lần sau vẫn còn, bấm tên là ảnh đang
 * mở nhận lại đúng bộ ấy, và chọn nhiều ảnh thì áp cho cả lô trong MỘT bước hoàn tác. File này
 * là đúng cái khuôn đó, dịch sang ngôn ngữ của Fast Cut (clip thay ảnh).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT PRESET GỒM CẢ LUT LẪN CHÍN NÚM — VÀ ÁP LÀ GHI ĐÈ CẢ BA TRƯỜNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Hợp đồng của preset (chép nguyên của Retouch, `useStore.applyTabPreset`): **áp preset X luôn
 * cho ra đúng X**. Nên một preset không mang LUT mà áp lên clip đang có LUT thì phải GỠ cái LUT
 * ấy — không thì hai lần bấm cùng một preset trên hai clip khác nhau cho ra hai cái nhìn khác
 * nhau, và người dựng mất đúng thứ họ đi tìm ở preset: sự chắc chắn. (Cái GHI ĐÈ TỪNG ĐƯỜNG là
 * hợp đồng của «look», một thứ khác — xem `applyLook` bên Retouch.)
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỌI SỐ ĐI QUA `chinhMauCuaClip` / `lutCuongCuaClip` TRƯỚC KHI THÀNH PRESET
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đây là cái bẫy mà bản sửa này chặn, và nó là bẫy của ô 18/ô 10 con dấu kể lại lần thứ ba:
 * preset nằm trong `localStorage`, tức một chuỗi JSON người sửa tay được và bản cũ ghi được. Một
 * `phoiSang: 0.30000000000000004` hay `lutCuong: 0.457` lọt từ preset vào clip thì màn hình hiện
 * một số mà `mauSteps` làm tròn về số khác — clip ấy stale vĩnh viễn, và không phép so nào của
 * giao diện bắt được. Nên preset chuẩn hoá HAI LẦN: lúc dựng (từ clip) và lúc đọc lại từ đĩa.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * TÁM PRESET GỐC — SỐ ĐO, KHÔNG PHẢI GU
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Danh sách `PRESET_MAU_GOC` dưới đây được CHỌN BẰNG PHÉP ĐO trên bốn khung hình thật của studio
 * (`Asset Use For Testing`, 640 px sau khi hạ cỡ), qua CHÍNH `chuoiChinhMau` mà lượt render dùng.
 * Ba biến thể của mỗi cái được đo cùng lượt rồi lấy cái ít phá nhất mà vẫn nhìn ra. Hai ví dụ:
 *
 *   · «Nắng chiều» bản đầu là `nhietMau 30 · ruc 15 · vungSang 8`. Đo ra `vungSang` đẩy thêm
 *     pixel chạm 255 mà gần như không đổi ΔY (V1: +4,49% → +3,59% khi bỏ nó, ΔY 3,5 → 0,7), và
 *     `nhietMau 30` một mình đã cắt 29–31% khung trên nguồn sáng (V10). Bản chốt là
 *     `nhietMau 22 · ruc 12`: cắt mới 2,05% (V1) / 15,96% (V10), Δbão-hoà vẫn +0,084…+0,105.
 *   · «Trong nhà thiếu sáng» bản đầu `phoiSang 18 · vungToi 22` cắt 24,27% khung V10 — một preset
 *     tên là «nâng vùng tối» mà đốt vùng sáng. `vungToi` nắn điểm 0,25 của `curves` nên KHÔNG
 *     chạm được trần, còn `phoiSang` là phép cộng lên toàn dải. Bản chốt dồn việc sang `vungToi`
 *     (`phoiSang 8 · vungToi 28`): cắt mới còn 7,04% (V10) / 0,92% (V1), ΔY vẫn +5,0…+9,3.
 *
 * Gate `check:cut:presetmau` giữ lại đúng những phép ấy trên một khung TỰ SINH (không cần kho
 * asset), kèm đối chứng dương/âm — xem `scripts/cut/verify-preset-mau.ts`.
 *
 * KHÔNG preset gốc nào mang LUT, và đó là một quyết định: kho LUT đã là chỗ trả lời câu «cho
 * tôi CÁI NHÌN này», còn tám cái dưới đây trả lời câu «cảnh này hơi tối / hơi xanh / hơi bệt».
 * Một preset gốc vừa kéo núm vừa chọn hộ một LUT là cướp mất lựa chọn lớn nhất của người dựng
 * trong một cú bấm mà nhãn không nói gì về chuyện đó.
 */
import { chinhMauCuaClip, lutCuongCuaClip } from './fingerprint';
import { laLutCoThat } from '../../lib/lutLibrary';
import type { ChinhMau } from '../engine/types';
import type { VideoSegment } from '../types';

/**
 * Một preset màu: TÊN + đúng ba trường màu của một clip.
 *
 * `lutId`/`lutCuong`/`mau` là `null` chứ không vắng mặt — vắng mặt và `null` phải là cùng một thứ
 * ở đây (xem hợp đồng ghi-đè-cả-ba ở đầu file), và `null` là dạng viết ra được thành JSON.
 */
export interface PresetMau {
  id: string;
  ten: string;
  lutId: string | null;
  /** 0…1, làm tròn hai chữ số như `lutCuongCuaClip`. Vô nghĩa khi `lutId` là `null`. */
  lutCuong: number | null;
  mau: ChinhMau | null;
}

/** Tiền tố id của preset ĐÓNG KÈM. Chỉ preset của người dùng mới xoá được. */
export const TIEN_TO_GOC = 'goc:';

/** Preset này có phải bản đóng kèm không (không xoá được, không ghi xuống đĩa). */
export function laPresetGoc(id: string): boolean {
  return id.startsWith(TIEN_TO_GOC);
}

/**
 * TÁM PRESET ĐÓNG KÈM — số đã đo, xem khối chú thích đầu file.
 *
 * Tên là KHOÁ TIẾNG ANH đi qua `t()` như mọi chuỗi khác (bản Việt ở `lib/i18n.cut.ts`), nên đừng
 * viết tiếng Việt thẳng vào đây: `check:i18n` soi đúng chuyện đó, và một cái tên tiếng Việt cứng
 * trong mã là một cái tên bản tiếng Anh không bao giờ đọc được.
 */
export const PRESET_MAU_GOC: readonly PresetMau[] = [
  /* ΔY +5,5…+8,6 · cắt mới 1,4–12,4% · nét −4…−9%. Bản `phoiSang 12` cắt 21,1% trên V10 nên bỏ. */
  { id: `${TIEN_TO_GOC}trong-treo`, ten: 'Clean & bright', lutId: null, lutCuong: null,
    mau: { phoiSang: 8, tuongPhan: 8, baoHoa: 6, vungToi: 12 } },
  /* Da: R +10,4…+11,6 · B −6,2…−7,9 — ấm lên mà không đụng tới ΔY quá 3,8. */
  { id: `${TIEN_TO_GOC}da-am`, ten: 'Warm skin', lutId: null, lutCuong: null,
    mau: { phoiSang: 6, baoHoa: 4, nhietMau: 18, sacAm: 6 } },
  /* ΔY −2,6…−4,8 · da R −9…−12, B +1,2…+5,3 · kéo vùng cháy của V6 từ 62,93% xuống 0,02%. */
  { id: `${TIEN_TO_GOC}dien-anh-lanh`, ten: 'Cool cinematic', lutId: null, lutCuong: null,
    mau: { tuongPhan: 14, baoHoa: -6, nhietMau: -20, vungSang: -10, vungToi: -8 } },
  /* Δbão-hoà +0,084…+0,105 · da R +14,3…+15,5, B −11…−14,5 · cắt mới 2,05% (V1) / 15,96% (V10). */
  { id: `${TIEN_TO_GOC}nang-chieu`, ten: 'Golden hour', lutId: null, lutCuong: null,
    mau: { ruc: 12, nhietMau: 22 } },
  /* ΔY +5,0…+9,3 mà cắt mới chỉ 0,92% (V1) / 7,04% (V10): việc dồn sang `vungToi`, xem đầu file. */
  { id: `${TIEN_TO_GOC}trong-nha`, ten: 'Indoor lift', lutId: null, lutCuong: null,
    mau: { phoiSang: 8, baoHoa: 8, vungToi: 28, net: 12 } },
  /* Nét +7% (V1, 4K hạ cỡ 6 lần) … +27% (V12). ΔTB chỉ 1,8–3,3 — núm này KHÔNG đo được bằng
     trung bình kênh, chỉ bằng |Laplacian|; gate đo đúng chỉ số ấy. */
  { id: `${TIEN_TO_GOC}net-cang`, ten: 'Crisp', lutId: null, lutCuong: null,
    mau: { tuongPhan: 10, net: 30 } },
  /* Nét −11…−17% (CỐ Ý: đó là cái nhìn «phim bạc màu») · Δbão-hoà −0,011…−0,064 · cắt mới 0,00%. */
  { id: `${TIEN_TO_GOC}bac-mau`, ten: 'Faded film', lutId: null, lutCuong: null,
    mau: { tuongPhan: -10, baoHoa: -18, vungToi: 20 } },
  /* `baoHoa −100` ⇒ `eq=saturation=0`, xám thật: Δbão-hoà −0,072…−0,280, da R −27…−40. */
  { id: `${TIEN_TO_GOC}den-trang`, ten: 'Black & white', lutId: null, lutCuong: null,
    mau: { tuongPhan: 10, baoHoa: -100 } },
];

/**
 * Ba trường màu của một clip, đã chuẩn hoá — dùng chung cho «dựng preset từ clip» và «áp preset
 * lên clip». MỘT phép cho cả hai chiều: hai bản chép tay là hai chỗ để một cú lưu-rồi-áp không
 * trả lại đúng cái vừa lưu.
 */
export function truongMauCuaClip(
  clip: Pick<VideoSegment, 'lutId' | 'lutCuong' | 'mau'>,
): Pick<PresetMau, 'lutId' | 'lutCuong' | 'mau'> {
  const lutId = typeof clip.lutId === 'string' && clip.lutId ? clip.lutId : null;
  return {
    lutId,
    // Cường độ chỉ có nghĩa khi có LUT: giữ một con số cường độ mồ côi là mời một bản sau đọc nó
    // ra rồi dựng `lut3d` từ hư không.
    lutCuong: lutId ? lutCuongCuaClip(clip) : null,
    mau: chinhMauCuaClip(clip),
  };
}

/** Preset này có nội dung gì không? Không có thì không đáng lưu, và nút Lưu phải xám. */
export function presetRong(p: Pick<PresetMau, 'lutId' | 'mau'>): boolean {
  return !p.lutId && !p.mau;
}

/**
 * Một preset đọc từ đĩa (hay từ bản cũ, hay từ file sửa tay) đã dọn sạch — hay `null` để NGƯỜI
 * GỌI RƠI ĐÚNG CÁI ẤY, không kéo cả danh sách. Cùng luật với `logSchemaPresets` (settingsService):
 * «schema rác ⇒ mặc định; preset rác ⇒ rơi từng cái».
 *
 * Vứt luôn preset trỏ vào một LUT KHÔNG CÓ THẬT (`laLutCoThat`): kho `.cube` đóng gói theo app,
 * nên một id lạ chỉ tới từ file sửa tay hoặc một bản app khác — và `chuoiLut` gặp đường dẫn không
 * tồn tại thì ffmpeg **bỏ CẢ CLIP**, không phải bỏ cái LUT.
 */
export function chuanHoaPresetMau(raw: unknown): PresetMau | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === 'string' && o.id ? o.id : null;
  const ten = typeof o.ten === 'string' ? o.ten.trim() : '';
  if (!id || !ten) return null;

  const lutId = typeof o.lutId === 'string' && laLutCoThat(o.lutId) ? o.lutId : null;
  const truong = truongMauCuaClip({
    lutId,
    lutCuong: typeof o.lutCuong === 'number' ? o.lutCuong : null,
    mau: (o.mau ?? null) as ChinhMau | null,
  });
  // Preset rỗng KHÔNG được sống lại từ đĩa: bấm vào nó chỉ có tác dụng «xoá màu», mà việc ấy đã
  // có nút «Đặt lại màu» và nút «×» làm — hai nút nói đúng cái chúng làm.
  if (presetRong(truong)) return null;
  return { id, ten, ...truong };
}
