/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * TIẾNG TÁCH RA TỪ CLIP VIDEO — NHẬN DIỆN, VÀ XẾP HÀNG CHO LANE AUDIO (mũi TIẾNG, 31/08)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca báo, nguyên văn: «khi extract voice từ clip, mà ở dưới đang có chèn sẵn 1 layer music,
 * thì layer sound đang bị đè vào layer music, đây là 1 lỗi UX/UI nghiêm trọng».
 *
 * ĐÚNG, VÀ ĐO ĐƯỢC. Lane Audio trước hôm nay là MỘT hàng duy nhất (`h-16`), mọi `MusicTrack` đều
 * `absolute top-1 bottom-1`. Hai dải trùng giờ ⇒ chồng khít lên nhau, chỉ z-index của cái đang
 * chọn phân thắng thua. Bed nhạc nền trải dài dưới cả timeline, còn tiếng tách ra thì nằm đúng
 * chỗ clip của nó — nên «trùng giờ» KHÔNG phải ca hiếm, nó là ca MẶC ĐỊNH.
 *
 * ═══ VÌ SAO XẾP HÀNG CHỨ KHÔNG ĐẺ MỘT LANE THỨ TƯ ══════════════════════════════════════════
 * Lane Overlay đã giải đúng bài này từ 19/08 bằng `overlayRows` (interval partitioning tham lam):
 * lane là MỘT vùng, bên trong chia HÀNG, cao lên theo số hàng. Đẻ thêm một lane thứ tư nghĩa là:
 * một hàng nhãn nữa ở cột trái, một `data-lane` nữa, `laneMetrics` phải học một chiều cao nữa,
 * `projectSchema` phải nhớ dải nào thuộc lane nào, và MỌI đường đã trả giá của `MusicTrack`
 * (kéo, tỉa, fade, linkage, con dấu add-in, nung vào clip) phải hỏi thêm «mày ở lane nào».
 * Xếp hàng cho cái đã có thì không thứ nào trong danh sách ấy phải đổi — và Đại ca vẫn thấy
 * đúng thứ đã xin: tiếng tách ra nằm trên MỘT DẢI RIÊNG, không đè lên nhạc.
 *
 * ═══ HAI LỚP, KHÔNG BAO GIỜ CHUNG HÀNG ═════════════════════════════════════════════════════
 * `xepHangAmThanh` KHÔNG chỉ xếp theo «chỗ nào trống thì nhét» — nếu vậy thì một bed nhạc ngắn
 * và một dải tiếng lệch giờ vẫn có thể rơi chung hàng, và hàng ấy đọc lên là hai thứ khác loại
 * nối đuôi nhau. Nhạc chiếm khối hàng TRÊN, tiếng tách chiếm khối hàng DƯỚI, mỗi khối tự xếp
 * trong nội bộ. Nhờ vậy vị trí dọc của một dải NÓI ĐƯỢC nó là loại gì, và mắt không phải đọc
 * tiêu đề để biết.
 *
 * Chỉ có nhạc (ca hôm qua, và ca thường ngày) ⇒ đúng MỘT hàng ⇒ lane cao y như cũ. Đây là điều
 * kiện «không đổi gì khi chưa ai tách tiếng» mà gate ghim lại.
 */

/** Thứ tối thiểu để xếp được hàng: một danh tính và một khoảng thời gian trên thước. */
export interface DaiAmThanh {
  id: string;
  startTime: number;
  duration: number;
}

export interface XepHangAmThanh {
  /** Hàng (0-based) của từng dải, tra bằng id. */
  hangCua: Map<string, number>;
  /** Tổng số hàng lane phải cao đủ chứa. Tối thiểu 1 — lane rỗng vẫn là một hàng trống. */
  soHang: number;
  /** Bao nhiêu hàng đầu thuộc về NHẠC; hàng thứ này trở đi là tiếng tách. Dùng cho gate/nhãn. */
  soHangNhac: number;
}

/**
 * Interval partitioning tham lam trong MỘT lớp: mỗi dải vào hàng ĐẦU TIÊN đã kết thúc trước khi
 * nó bắt đầu, không có thì mở hàng mới.
 *
 * Epsilon 1e-6 cho hai mép CHẠM nhau (dải A hết đúng lúc dải B vào) — không có nó thì hai dải
 * nối đuôi khít bị coi là chồng nhau và tách ra hai hàng, tức lane cao gấp đôi vì một sai số
 * dấu phẩy động. Sort theo `startTime` (hoà thì theo `id`) để kết quả ỔN ĐỊNH giữa hai lần
 * render: một map hàng nhảy lung tung mỗi lần vẽ là các dải tự đổi chỗ dọc dưới tay người dựng.
 */
function xepMotLop<T extends DaiAmThanh>(dai: readonly T[], hangDau: number, hangCua: Map<string, number>): number {
  const sorted = [...dai].sort((a, b) => a.startTime - b.startTime || a.id.localeCompare(b.id));
  const duoiHang: number[] = [];
  for (const d of sorted) {
    let hang = duoiHang.findIndex((het) => het <= d.startTime + 1e-6);
    if (hang === -1) {
      hang = duoiHang.length;
      duoiHang.push(d.startTime + d.duration);
    } else {
      duoiHang[hang] = d.startTime + d.duration;
    }
    hangCua.set(d.id, hangDau + hang);
  }
  return duoiHang.length;
}

/**
 * Xếp hàng cho cả lane Audio: nhạc ở khối trên, tiếng tách ở khối dưới.
 *
 * `laTieng` là một hàm chứ không phải một trường trên dải — cố ý, và cùng lý lẽ mà `tachAmThanh`
 * đã viết ra khi từ chối thêm trường «bed này sinh ra từ clip kia»: một trường mới phải đi qua
 * `projectSchema`, phải có đường di trú, và phải được dọn ở ba chỗ. Danh tính suy ra được từ thứ
 * đã có (xem `laTiengTachRa` ngay dưới), nên nó được suy ra.
 */
export function xepHangAmThanh<T extends DaiAmThanh>(
  dai: readonly T[],
  laTieng: (d: T) => boolean,
): XepHangAmThanh {
  const hangCua = new Map<string, number>();
  const nhac = dai.filter((d) => !laTieng(d));
  const tieng = dai.filter((d) => laTieng(d));
  const soHangNhac = xepMotLop(nhac, 0, hangCua);
  const soHangTieng = xepMotLop(tieng, soHangNhac, hangCua);
  return { hangCua, soHang: Math.max(1, soHangNhac + soHangTieng), soHangNhac };
}

/** Đủ để nhận ra một nguồn video đang nạp: URL phát được và/hoặc đường dẫn trên đĩa. */
export interface DauNguon {
  url?: string | null;
  path?: string | null;
}

/**
 * Dải này có phải TIẾNG TÁCH RA TỪ VIDEO không — hỏi bằng thứ đã có, không thêm trường nào.
 *
 * MỘT DẢI TRỎ VÀO CHÍNH FILE VIDEO ĐANG NẠP THÌ NÓ LÀ TIẾNG CỦA VIDEO ẤY. Không có cách nào
 * khác để một `MusicTrack` mang url/path của một nguồn video: nút «+» của lane Audio mở hộp chọn
 * file nhạc và đẻ một URL riêng, còn `tachAmThanh` thì cố ý dùng LẠI url/path của nguồn (xem chú
 * thích ở đó — nhờ vậy exporter chỉ `-i` một lần và `deleteMusicTrack` biết đừng revoke blob của
 * cả master 6,5 GB). Phép so ấy đã có sẵn trong nhà ở hai chỗ (`laUrlCuaNguon` của store,
 * `songTuChoiCuaBed` của Timeline); đây là chỗ thứ ba, và là chỗ được đặt tên.
 *
 * ⚠️ HỎI CẢ `path` CHỨ KHÔNG CHỈ `url`, VÀ TỪ 05/09 VẾ `path` LÀ VẾ GÁNH CẢ HÀM.
 *
 * Lý do ban đầu: mở lại một dự án đã lưu thì blob URL của phiên cũ đã chết, nguồn được nạp lại và
 * nhận URL mới; chỉ so URL thì mọi dải tiếng tách ra trong dự án cũ mở lên đều bị đọc nhầm thành
 * bed nhạc — rơi lại đúng hàng của nhạc, tức lỗi Đại ca báo TÁI PHÁT sau một lần lưu-mở.
 *
 * Lý do MỚI, nặng hơn: mũi TÁCH-THẬT trích tiếng ra một file `.m4a` riêng và trỏ `audioUrl` vào
 * đó, trong khi `sourcePath` **ở nguyên file video** (nó là đường của exporter và của con dấu
 * clip). Kể từ đó, với MỌI dải tiếng đã tách xong, vế `url` KHÔNG BAO GIỜ khớp nữa — chỉ vế
 * `path` còn trả lời đúng. Bỏ vế `path` đi là mọi dải tiếng rơi lại hàng nhạc ngay giây thứ hai
 * sau khi tách, và `deleteMusicTrack` thả nhầm blob của cả master.
 */
export function laTiengTachRa(
  dai: { audioUrl?: string | null; sourcePath?: string | null },
  nguon: readonly DauNguon[],
): boolean {
  for (const n of nguon) {
    if (dai.audioUrl && n.url && dai.audioUrl === n.url) return true;
    if (dai.sourcePath && n.path && dai.sourcePath === n.path) return true;
  }
  return false;
}

