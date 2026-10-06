/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * THỨ TỰ CHỒNG LỚP PHỦ — MỘT SỰ THẬT, BA NGƯỜI ĐỌC (HM-FC-01 · HM-KT-02 · HM-KT-24)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Sự thật DUY NHẤT là thứ tự mảng `state.overlays`: phần tử đứng SAU nằm TRÊN. Không trường `z`,
 * không luật theo họ. Ba người đọc nó qua file này:
 *
 *   · KHUNG XEM — vòng vẽ lớp phủ của `VideoPlayer` duyệt `thuTuLopPhu(...)`.
 *   · FILE RA — `resolveClipAddIns` ghi hạng chồng (`thuTu`) vào từng add-in chữ/ảnh/B-roll qua
 *     `hangChongCuaClip`; `planAddIns` ghép overlay theo `thuTuGhepLop`.
 *   · CON DẤU — `addInsDigestOf` nối `banGhiThuTuChong` sau phần đã sort, để đổi thứ tự hai lớp
 *     ĐÈ NHAU thì clip đã cắt thành «cần render lại».
 *
 * VÌ SAO FILE NÀY PHẢI CÓ. Trước khi có nó, khung xem vẽ theo mảng, còn đường xuất chẻ lớp phủ theo họ
 * rồi ghép cố định chữ → ảnh → B-roll. Đo bằng render thật qua sidecar (gate `check:cut:zorder`,
 * trước khi sửa): [B-roll, chữ] — ca thường ngày «thả B-roll trước, gõ tên dâu rể sau» — khung xem
 * cho chữ nằm trên, file ra cho B-roll che mất chữ; [ảnh, chữ] và [B-roll, ảnh] cùng bệnh. Và con
 * dấu SORT bản ghi nên đổi thứ tự hai lớp đè nhau không làm clip nào stale.
 *
 * NGOÀI chồng này có hai thứ, và cả hai đứng DƯỚI mọi lớp phủ ở CẢ HAI đầu:
 *   · lớp hiệu chỉnh (`adjust`) — nhuộm HÌNH NỀN (đường xuất: trước `ass=`; khung xem: canvas màu
 *     nằm dưới canvas lớp phủ). Thứ tự GIỮA các lớp hiệu chỉnh cũng là thứ tự mảng.
 *   · phụ đề tự động (`ass=`) — không nằm trong mảng (quyết định của Boss: giữ dưới mọi lớp phủ).
 *
 * File này THUẦN (node nuốt được, không store/engine/host) — gate gọi đúng bản thật.
 */
import { nhoTheoThamChieu } from './nhoTheoThamChieu';

/** Ba họ lớp phủ VẼ LÊN hình và chồng lên nhau. */
export type HoLopChong = 'text' | 'image' | 'video';

/** Họ này có nằm trong chồng lớp phủ không (`adjust` thì không — xem đầu file). */
export function laLopChong(type: string): type is HoLopChong {
  return type === 'text' || type === 'image' || type === 'video';
}

/**
 * THỨ TỰ CHỒNG, DƯỚI → TRÊN: các lớp chữ/ảnh/B-roll theo đúng thứ tự mảng.
 *
 * NHỚ THEO THAM CHIẾU và trả CHÍNH mảng cũ khi không có lớp nào phải bỏ — vòng vẽ gọi hàm này mỗi
 * khung, nên một mảng mới mỗi khung là rác cho bộ dọn rác lúc đang phát. Kết quả CHỈ ĐỌC.
 */
const thuTuLopPhuNho = nhoTheoThamChieu(
  (lop: readonly { type: string }[]): readonly { type: string }[] =>
    lop.every((o) => laLopChong(o.type)) ? lop : lop.filter((o) => laLopChong(o.type)),
);
export function thuTuLopPhu<T extends { type: string }>(lop: readonly T[]): readonly T[] {
  return thuTuLopPhuNho(lop) as readonly T[];
}

/**
 * VỊ TRÍ CHỒNG theo id — chỉ số trong `thuTuLopPhu(lop)`. Nhớ theo tham chiếu: `resolveClipAddIns`
 * hỏi nó cho MỌI clip của lô trên CÙNG một mảng, nên cả lô chỉ dựng một bảng.
 */
export const viTriChong = nhoTheoThamChieu(
  (lop: readonly { id: string; type: string }[]): ReadonlyMap<string, number> =>
    new Map(thuTuLopPhu(lop).map((o, i) => [o.id, i])),
);

/** Hạng họ trong đường ghép CŨ (chữ → ảnh → B-roll) — chỉ còn là thứ tự dự phòng khi add-in không mang `thuTu`. */
const HANG_HO: Record<HoLopChong, number> = { text: 0, image: 1, video: 2 };

/**
 * HẠNG CHỒNG của các lớp chữ/ảnh/B-roll trong MỘT clip, hay `null` khi không cần ghi.
 *
 * `lop` theo đúng thứ tự `resolveClipAddIns` đẩy chúng vào ba mảng họ, mỗi phần tử mang vị trí
 * chồng (`viTriChong`). Trả mảng hạng 0…n−1 SONG SONG với `lop`.
 *
 * `null` KHI GHÉP THEO HỌ CŨ ĐÃ RA ĐÚNG THỨ TỰ MẢNG — tức add-in không mang thêm khoá nào và argv
 * của clip trùng TỪNG BYTE với bản chưa có thứ tự chồng. Đó là mọi clip chỉ có một họ, và mọi clip mà mảng
 * tình cờ đã xếp chữ trước ảnh trước B-roll. Chỉ clip «trộn họ ngược» mới đổi argv — đúng những
 * clip mà file cũ đã sai.
 */
export function hangChongCuaClip(lop: ReadonlyArray<{ ho: HoLopChong; viTri: number }>): number[] | null {
  if (lop.length < 2) return null;
  const chiSo = lop.map((_x, i) => i);
  // Thứ tự ghép cũ: sắp ỔN ĐỊNH theo họ. Thứ tự đúng: theo vị trí chồng (ổn định khi trùng — không xảy ra).
  const cu = [...chiSo].sort((a, b) => HANG_HO[lop[a].ho] - HANG_HO[lop[b].ho]);
  const dung = [...chiSo].sort((a, b) => lop[a].viTri - lop[b].viTri);
  if (cu.every((x, k) => x === dung[k])) return null;
  const hang = new Array<number>(lop.length);
  dung.forEach((x, k) => {
    hang[x] = k;
  });
  return hang;
}

/** Một mắt `overlay` của chuỗi lọc: họ + chỉ số trong mảng họ mà `planAddIns` đã lọc. */
export interface BuocGhep {
  ho: HoLopChong;
  i: number;
}

/**
 * THỨ TỰ GHÉP overlay trong filtergraph, DƯỚI → TRÊN — đọc hạng `thuTu` mà `resolveClipAddIns` ghi.
 *
 * Không add-in nào mang `thuTu` ⇒ thứ tự họ cũ, từng mắt y như trước (argv trùng từng byte). Có ⇒
 * sắp ỔN ĐỊNH theo `thuTu`; add-in lẻ loi thiếu khoá (request dựng tay) xếp trên cùng, giữ thứ tự
 * họ giữa chúng. Chỉ đổi THỨ TỰ các mắt `overlay` — số hiệu `-i` không nhích.
 */
export function thuTuGhepLop(
  chu: ReadonlyArray<{ thuTu?: number }>,
  anh: ReadonlyArray<{ thuTu?: number }>,
  broll: ReadonlyArray<{ thuTu?: number }>,
): BuocGhep[] {
  // Một lượt đẩy theo thứ tự họ cũ, đồng thời hỏi «có ai mang `thuTu` không» — clip thường (không
  // khoá nào) ra khỏi đây không một phép sắp nào.
  const buoc: BuocGhep[] = [];
  let coThuTu = false;
  const day = (ho: HoLopChong, ds: ReadonlyArray<{ thuTu?: number }>): void => {
    for (let i = 0; i < ds.length; i += 1) {
      buoc.push({ ho, i });
      if (Number.isFinite(ds[i].thuTu)) coThuTu = true;
    }
  };
  day('text', chu);
  day('image', anh);
  day('video', broll);
  if (!coThuTu) return buoc;
  const khoa = (b: BuocGhep): number => {
    const t = (b.ho === 'text' ? chu : b.ho === 'image' ? anh : broll)[b.i].thuTu;
    return Number.isFinite(t) ? (t as number) : Number.POSITIVE_INFINITY;
  };
  return buoc.sort((a, b) => khoa(a) - khoa(b));
}

/**
 * BẢN GHI THỨ TỰ CHỒNG cho con dấu add-in của MỘT clip (HM-KT-24), hay `null`.
 *
 * `lop` là các lớp đã vào con dấu của clip, THEO THỨ TỰ MẢNG, kèm cửa sổ giây-trong-clip. Chỉ những
 * lớp ĐÈ NHAU VỀ THỜI GIAN với ít nhất một lớp CÙNG CHỒNG mới được ghi (bảo thủ: giao thời gian là
 * đủ, chưa hỏi giao không gian). Hai chồng tách riêng vì thứ tự GIỮA chúng không đổi pixel nào: chữ/
 * ảnh/B-roll với nhau, lớp hiệu chỉnh với nhau.
 *
 * `null` khi không chồng nào có hai lớp đè nhau ⇒ con dấu y như bản chưa có thứ tự chồng — clip không có lớp đè
 * nhau không bao giờ stale oan. Dạng OBJECT JSON (mở bằng `{`) để không bao giờ trùng một bản ghi
 * lớp phủ (mảng JSON mở bằng `[`), kể cả khi ai đó đặt id lớp là chữ «z».
 */
export function banGhiThuTuChong(
  lop: ReadonlyArray<{ id: string; type: string; startSec: number; endSec: number }>,
): string | null {
  // Đường nóng: con dấu chạy cho MỌI clip ở mỗi lượt tính «clip nào cần render lại» — clip có dưới hai
  // lớp (gần như mọi clip) phải ra khỏi đây trước khi dựng mảng nào.
  if (lop.length < 2) return null;
  const deNhau = (nhom: typeof lop): string[] =>
    nhom
      .filter((a, i) => nhom.some((b, k) => k !== i && Math.min(a.endSec, b.endSec) > Math.max(a.startSec, b.startSec)))
      .map((a) => a.id);
  const chong = deNhau(lop.filter((o) => laLopChong(o.type)));
  const dieuChinh = deNhau(lop.filter((o) => o.type === 'adjust'));
  if (chong.length < 2 && dieuChinh.length < 2) return null;
  return JSON.stringify({
    ...(chong.length >= 2 ? { chong } : {}),
    ...(dieuChinh.length >= 2 ? { dieuChinh } : {}),
  });
}
