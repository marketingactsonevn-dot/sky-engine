/**
 * CHỌN CẢNH CHO BẢN NHÁP HIGHLIGHT — phần THUẦN (mũi C, phiên 3, 23/08/2026).
 *
 * Không DOM, không store, không React: gate `scripts/cut/verify-highlight.ts` chạy chính những
 * hàm dưới đây dưới Node. Phần nhịp ở `core/nhip.ts`; phần bẩn ở `services/nhipService.ts`.
 *
 * ĐIỀU QUAN TRỌNG NHẤT VỀ FILE NÀY — nó phải dựng được bản nháp KHI CHƯA CÓ GÌ ĐẮT TIỀN.
 * Thiết kế gốc có ba nguồn điểm: log CSV (rẻ, có sẵn), độ chuyển động (đắt: 35–60 s một lượt
 * quét ffmpeg trên master 20 phút 4K — số đo 23/08 ở hồ sơ rủi ro), và độ phơi sáng. Hai tín
 * hiệu sau được đo cùng một lượt (`YDIF` + `YAVG`) khi người dựng quét, hoặc tự động trước một
 * build không nhạc. **`diemDong = 0` nghĩa là CHƯA QUÉT, không phải «đứng yên»**.
 */
import { newId } from './id';
import type { VideoSegment } from '../types';
import { doDaiDoanNguon } from './segmentQueries';

/** Một đoạn tư liệu có thể lấy làm cảnh. Điểm càng cao càng đáng vào bản nháp. */
export interface UngVienCanh {
  /** `undefined` = nguồn chính (`sources[0]`) — đúng quy ước multi-source đã có của Cut. */
  sourceId?: string;
  /** Biên của đoạn tư liệu KHẢ DỤNG trong file nguồn, giây. Cảnh được cắt bên trong biên này. */
  start: number;
  end: number;
  /** Chỗ «ngon» nhất trong đoạn, giây — cảnh được đặt quanh đây rồi kẹp vào [start, end]. */
  tam: number;
  /** Điểm theo tag/ghi chú của log CSV. 0 = không có log hoặc không khớp từ khoá nào. */
  diemLog: number;
  /** 0..1 từ quét chuyển động; chuyển động vừa/rõ tốt hơn rung cực mạnh. 0 = CHƯA QUÉT. */
  diemDong: number;
  /** 0..1 chất lượng phơi sáng; gần trung tính tốt hơn cháy sáng hoặc tối đen. 0 = chưa đo. */
  diemSang: number;
  /** Clip gốc sinh ra ứng viên — để không lấy quá nhiều cảnh từ cùng một clip. */
  goc: string;
  /** Tag của clip gốc, dùng đặt tên clip nháp. */
  tag: string;
}

/**
 * TỪ KHOÁ CỦA LOG QUAY CƯỚI — nguồn điểm RẺ và là nguồn DUY NHẤT có thật trong phiên này.
 *
 * Vì sao khớp cả tiếng Việt lẫn tiếng Anh, cả có dấu lẫn không dấu: log của studio là bảng
 * Google Sheets do người quay gõ tay giữa buổi, và cùng một cảnh xuất hiện dưới «trao nhẫn»,
 * «trao nhan», «ring». Bảng khớp một biến thể duy nhất là bảng không bao giờ khớp.
 *
 * Điểm là thứ tự ƯU TIÊN, không phải phép đo — chúng chỉ có nghĩa khi so với nhau.
 */
export const TU_KHOA_LOG: ReadonlyArray<{ diem: number; tu: readonly string[] }> = [
  { diem: 5, tu: ['nhan', 'ring', 'trao nhan', 'hon', 'kiss', 'thao vong', 'nang khan'] },
  { diem: 4, tu: ['trao hoa', 'bo hoa', 'bouquet', 'nang ly', 'cham ly', 'toast', 'cheers'] },
  { diem: 4, tu: ['close-up', 'closeup', 'can canh', 'cu li', 'chan dung', 'portrait'] },
  { diem: 3, tu: ['khieu vu', 'nhay', 'dance', 'first dance', 'vo tay', 'phao giay', 'confetti'] },
  { diem: 3, tu: ['cuoi', 'smile', 'khoc', 'cry', 'om', 'hug', 'nam tay'] },
  { diem: 2, tu: ['co dau', 'chu re', 'bride', 'groom', 'bo me', 'gia dinh', 'family'] },
  { diem: 2, tu: ['toan canh', 'wide', 'flycam', 'drone', 'establish'] },
  { diem: 1, tu: ['chuan bi', 'prep', 'make up', 'makeup', 'trang diem', 'detail', 'chi tiet'] },
];

/** Cảnh ngắn hơn ngần này thì không đáng vào bản nháp — người xem chưa kịp đọc khung hình. */
export const CANH_TOI_THIEU_GIAY = 1.2;

/**
 * Bề rộng một CỬA ứng viên khi phải tự chia một đoạn dài (thanh nguồn, clip 10 phút).
 *
 * 4 s là đủ dài để chứa cảnh dài nhất kế hoạch hay xin (8 nhịp ở 120 BPM = 4,0 s) và đủ ngắn
 * để một master 20 phút cho ra 300 cửa — thừa để chọn mà không phải giữ một danh sách khổng lồ.
 */
export const CUA_UNG_VIEN_GIAY = 4;

/** Trần số cửa cắt ra từ MỘT đoạn. Chặn một master 2 giờ sinh 1800 ứng viên vô ích. */
export const CUA_TOI_DA_MOI_DOAN = 240;

/** Tránh lấy liên tiếp nhiều cửa gần như cùng một khoảnh khắc của cùng nguồn. */
export const KHOANG_CACH_CANH_GIAY = 6;

/** Bỏ dấu + hạ chữ thường, để bảng từ khoá khớp được «Trao Nhẫn», «trao nhan», «TRAO NHẪN». */
export function boDau(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')  // dấu tổ hợp Unicode, viết bằng escape cho mã nguồn đọc được
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

/** Điểm log của một clip: tổng điểm các nhóm từ khoá khớp (mỗi nhóm tính một lần). */
export function diemLogTuChu(...phan: Array<string | undefined>): number {
  const chu = boDau(phan.filter(Boolean).join(' '));
  if (!chu.trim()) return 0;
  let diem = 0;
  for (const nhom of TU_KHOA_LOG) if (nhom.tu.some((tu) => chu.includes(tu))) diem += nhom.diem;
  return diem;
}

/** Điểm tổng của một ứng viên. Ba nguồn cộng lại; hai nguồn chưa đo đóng góp 0 (xem đầu file). */
export function diemTong(uv: UngVienCanh): number {
  return uv.diemLog + uv.diemDong * 4 + uv.diemSang * 2;
}

/**
 * MỘT CỬA SỔ của lượt quét chuyển động (V7, 25/08) — số THÔ từ `cut.rs::quet_chuyen_dong`.
 *
 * `dong` = YDIF trung bình (0..255, chênh lệch pixel giữa hai khung mẫu liên tiếp), `sang` = YAVG
 * trung bình (0..255). Thô vì phần chuẩn hoá là logic chấm điểm và phải nằm ở đây — file thuần
 * mà gate `verify-highlight` chạy được dưới Node, không cần ffmpeg.
 */
export interface CuaQuet {
  /** Giây bắt đầu cửa sổ, trong file nguồn. */
  t: number;
  dong: number;
  sang: number;
}

/** Bề rộng cửa sổ quét (giây) frontend yêu cầu — nửa cửa ứng viên, đủ mịn để một cảnh 4 s
 * không bị một cửa duy nhất nói thay cả hai nửa của nó. */
export const QUET_CUA_GIAY = 2;

/**
 * SÀN điểm của một cửa ĐÃ QUÉT. Vì `diemDong = 0` nghĩa là CHƯA QUÉT (xem đầu file), một cảnh
 * đã quét mà thật sự đứng im tuyệt đối vẫn phải mang một số > 0 — nếu không thì «đã đo và thấy
 * tĩnh» với «chưa hề đo» thành một, và lượt «Dựng lại» sau quét không phân biệt nổi hai kho.
 */
export const QUET_DIEM_SAN = 0.01;

/**
 * Trộn kết quả quét vào kho ứng viên — TRẢ MẢNG MỚI, không sửa tại chỗ (kho là state React).
 *
 * `quetTheoNguon` khoá theo quy ước nguồn ĐÃ CÓ của Cut: `''` = nguồn chính (`sourceId`
 * undefined), id thật cho nguồn phụ — cùng quy ước `sourceKeyOf`. Nguồn nào không có trong map
 * (chưa quét / quét lỗi) thì ứng viên của nó GIỮ NGUYÊN THAM CHIẾU: đường lùi «không quét thì
 * y như cũ» nhờ vậy là một đẳng thức kiểm được, không phải một lời hứa.
 *
 * Chuẩn hoá:
 *   · YDIF được chuẩn hoá trên cả lô, nhưng chuyển thành một đường cong: chuyển động rõ được
 *     thưởng, còn cực đại bị hạ để rung máy/whip-pan không thắng mọi cảnh chỉ vì nhiều pixel đổi.
 *   · YAVG thành điểm PHƠI SÁNG quanh 52%: tối đen và cháy trắng đều bị hạ, thay vì bản cũ càng
 *     trắng càng được coi là «hay».
 *   · Cả hai kẹp về [QUET_DIEM_SAN, 1].
 *
 * Điểm của một ứng viên lấy trung bình các cửa GIAO với cửa ứng viên của nó ([tam ± CUA/2] kẹp
 * vào biên đoạn); không cửa nào giao (file dài hơn phần quét được) thì lấy cửa GẦN tâm nhất —
 * một ứng viên đã quét không được rơi về 0 chỉ vì nó đứng lệch mép lưới cửa.
 */
export function apDiemQuet(
  ungVien: readonly UngVienCanh[],
  quetTheoNguon: ReadonlyMap<string, readonly CuaQuet[]>,
  cuaGiay: number = QUET_CUA_GIAY,
): UngVienCanh[] {
  const cua = Number.isFinite(cuaGiay) && cuaGiay > 0 ? cuaGiay : QUET_CUA_GIAY;

  let dongMax = 0;
  for (const cacCua of quetTheoNguon.values()) {
    for (const c of cacCua) if (Number.isFinite(c.dong)) dongMax = Math.max(dongMax, c.dong);
  }

  const kep = (x: number): number => Math.min(1, Math.max(QUET_DIEM_SAN, x));

  return ungVien.map((uv) => {
    const cacCua = quetTheoNguon.get(uv.sourceId ?? '');
    if (!cacCua || cacCua.length === 0) return uv; // nguồn chưa quét — giữ nguyên THAM CHIẾU

    // Cửa ứng viên quanh tâm, kẹp vào biên đoạn gốc — đúng vùng mà cảnh sẽ được cắt ra.
    const tu = Math.max(uv.start, uv.tam - CUA_UNG_VIEN_GIAY / 2);
    const den = Math.min(uv.end, uv.tam + CUA_UNG_VIEN_GIAY / 2);

    let tongDong = 0;
    let tongSang = 0;
    let soCua = 0;
    let ganNhat: CuaQuet | null = null;
    let cachGanNhat = Number.POSITIVE_INFINITY;
    for (const c of cacCua) {
      if (!Number.isFinite(c.dong) || !Number.isFinite(c.sang)) continue;
      const cach = Math.abs(c.t + cua / 2 - uv.tam);
      if (cach < cachGanNhat) {
        cachGanNhat = cach;
        ganNhat = c;
      }
      if (c.t < den && c.t + cua > tu) {
        tongDong += c.dong;
        tongSang += c.sang;
        soCua += 1;
      }
    }
    const dongTho = soCua > 0 ? tongDong / soCua : (ganNhat?.dong ?? 0);
    const sangTho = soCua > 0 ? tongSang / soCua : (ganNhat?.sang ?? 0);
    if (soCua === 0 && !ganNhat) return uv; // mọi cửa của nguồn đều rác — coi như chưa quét

    return {
      ...uv,
      diemDong: (() => {
        if (dongMax <= 0) return QUET_DIEM_SAN;
        const chuyenDong = Math.min(1, Math.max(0, dongTho / dongMax));
        // Đỉnh quanh 0,78: đủ sống động, chưa phải một khung rung/nhoè cực mạnh.
        return kep(
          chuyenDong <= 0.78
            ? chuyenDong / 0.78
            : Math.max(0.4, 1 - (chuyenDong - 0.78) * 2.5),
        );
      })(),
      diemSang: (() => {
        const sang = Math.min(1, Math.max(0, sangTho / 255));
        return kep(1 - Math.min(1, Math.abs(sang - 0.52) / 0.48));
      })(),
    };
  });
}

/**
 * Sinh số giả ngẫu nhiên TẤT ĐỊNH (mulberry32) — nền của nút «Dựng lại».
 *
 * Vì sao không `Math.random()`: cùng một hạt giống phải cho cùng một bố cục, nếu không thì gate
 * không kiểm được gì và người dựng không quay lại được bản nháp họ vừa thích. `Math.random()`
 * cũng là thứ làm một phép thử «đôi khi đỏ» — loại gate tệ nhất.
 */
export function mulberry32(hatGiong: number): () => number {
  let a = hatGiong >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hạt giống mới cho một lượt «Dựng lại». Tách ra để gate ép được hạt giống cố định. */
export function hatGiongMoi(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

/**
 * Clip trên timeline → ứng viên cảnh.
 *
 * Đoạn dài được chia thành nhiều CỬA để một clip 10 phút không chỉ đóng góp đúng một cảnh lấy
 * ở đầu — đó chính là ca «chưa nhập log, chỉ có thanh nguồn», và cũng là ca hay gặp nhất.
 * `start/end` của mọi cửa cùng trỏ về biên của clip gốc: cửa chỉ nói CHỖ NGON, còn chỗ cắt thật
 * được kẹp vào biên gốc lúc rải (xem `dungNhapHighlight`) — nhờ đó một cảnh 4 s vẫn xin được
 * từ một cửa nằm sát mép.
 */
export function ungVienTuClip(segments: readonly VideoSegment[]): UngVienCanh[] {
  const ra: UngVienCanh[] = [];
  for (const seg of segments) {
    if (seg.isGroup) continue;
    const dai = doDaiDoanNguon(seg);
    if (!Number.isFinite(dai) || dai < CANH_TOI_THIEU_GIAY) continue;
    // Thanh nguồn (`isSource`) VẪN được nhận: khi chưa nhập log nó là tư liệu duy nhất có mặt.
    // Clip đã bỏ KEEP thì không — người dựng đã nói ra ý muốn của họ về đoạn ấy.
    if (!seg.isSource && !seg.isRetained) continue;

    const diemLog = diemLogTuChu(seg.tag, seg.notes, seg.product);
    const soCua = Math.max(1, Math.min(CUA_TOI_DA_MOI_DOAN, Math.floor(dai / CUA_UNG_VIEN_GIAY)));
    for (let i = 0; i < soCua; i += 1) {
      // Tâm cửa i, rải đều trên cả đoạn: (i + 0,5)/soCua. Không lấy mép để cảnh không bao giờ
      // phải kẹp ra khỏi cửa của chính nó khi soCua = 1.
      ra.push({
        sourceId: seg.sourceId,
        start: seg.startTime,
        end: seg.endTime,
        tam: seg.startTime + (dai * (i + 0.5)) / soCua,
        diemLog,
        diemDong: 0,
        diemSang: 0,
        goc: seg.id,
        tag: seg.tag,
      });
    }
  }
  return ra;
}

/**
 * Tổng tư liệu KHÁC NHAU mà pool ứng viên đại diện — dùng để nói ra «nguồn chỉ có X giây».
 *
 * Tính HỢP các biên theo từng clip gốc (HM-AI-14): trước khi có ranh cảnh mọi cửa của một
 * clip cùng biên nên hợp = biên ấy (đúng số cũ, từng bit); sau `apRanhCanh` mỗi cửa mang biên CẢNH
 * của nó, và hợp các cảnh = clip trừ đoạn đen — không phải «cảnh của cửa cuối cùng».
 */
export function tuLieuKhaDung(ungVien: readonly UngVienCanh[]): number {
  const theoGoc = new Map<string, Array<[number, number]>>();
  for (const uv of ungVien) {
    const ds = theoGoc.get(uv.goc) ?? [];
    ds.push([uv.start, uv.end]);
    theoGoc.set(uv.goc, ds);
  }
  let tong = 0;
  for (const ds of theoGoc.values()) {
    ds.sort((a, b) => a[0] - b[0]);
    let [tu, den] = ds[0];
    for (let i = 1; i < ds.length; i += 1) {
      if (ds[i][0] <= den) den = Math.max(den, ds[i][1]);
      else {
        tong += Math.max(0, den - tu);
        [tu, den] = ds[i];
      }
    }
    tong += Math.max(0, den - tu);
  }
  return tong;
}

/** Đoạn tư liệu DÀI NHẤT trong pool — trần thật của `keHoachNhip`. 0 khi pool rỗng. */
export function doanDaiNhat(ungVien: readonly UngVienCanh[]): number {
  let max = 0;
  for (const uv of ungVien) max = Math.max(max, uv.end - uv.start);
  return max;
}

/**
 * Kết quả một lượt dựng — clip đã sẵn sàng cho `setSegments`, kèm những gì phải NÓI RA.
 */
export interface KetQuaDung {
  clips: VideoSegment[];
  /** Số cảnh phải lấy lại từ một đoạn đã dùng vì pool quá nghèo. Hiện ra mặt, không giấu. */
  soLanDungLai: number;
  /**
   * Số khe KHÔNG đặt được cảnh nào — không đoạn tư liệu nào đủ dài cho khoảng nhịp ấy.
   *
   * Với trần nhịp tính bằng `nhipToiDaVua` thì con số này phải LUÔN bằng 0. Nó vẫn được đếm và
   * trả ra vì lựa chọn còn lại là cắt ngắn cảnh cho vừa — tức phá bất biến «điểm cắt rơi đúng
   * nhịp» ở đúng chỗ không ai nhìn. Thà để một khe trống ĐẾM ĐƯỢC còn hơn một cú cắt lệch nhịp
   * không ai biết.
   */
  soCanhBoQua: number;
  /** Tổng độ dài thật của bản nháp, giây. */
  tongDoDai: number;
}

/**
 * Rải cảnh đã chọn lên lưới nhịp thành clip THẬT.
 *
 * BA BẤT BIẾN CỦA HÀM NÀY, mỗi cái là một tai nạn đã có thật ở repo này:
 *
 *   1. `startTime/endTime` là CHỖ CẮT TRONG NGUỒN, `timelineStart` là CHỖ VẼ. Trộn hai thứ là
 *      lặp lại đúng tai nạn «31 file đúng tên sai cảnh» của Main Track Magnet (xem docstring
 *      `VideoSegment.startTime`). Ở đây `timelineStart` lấy từ `nhap.moc`, còn `startTime` lấy
 *      từ ứng viên — hai nguồn khác nhau, không bao giờ gán chéo.
 *   2. ĐỘ DÀI CLIP LẤY NGUYÊN TỪ LƯỚI NHỊP, không làm tròn, không kẹp. Nếu một ứng viên không
 *      đủ dài cho độ dài được giao thì đổi ứng viên — KHÔNG cắt ngắn cảnh, vì cắt ngắn là phá
 *      bất biến «điểm cắt rơi đúng nhịp» một cách im lặng. Trần của kế hoạch (`keHoachNhip`)
 *      đã bảo đảm luôn có ít nhất một ứng viên đủ dài.
 *   3. Clip mang `sourceId` của chính nguồn nó cắt ra. Nháp trộn nhiều nguồn ⇒ `mustPrecise`
 *      tự bật lúc render theo luật multi-source ĐÃ CÓ — không viết lại luật ấy ở đây.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BẤT BIẾN THỨ TƯ (mũi HL-NHAC, 29/08): MỘT REEL LÀ MỘT FILE, VÀ NHẠC GẮN VÀO NÓ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca dùng bản 3.5 rồi báo: «cắt rất lỗi… nó cắt luôn cả video mà cắt luôn music thì đâu là
 * gì là music». Đo lại thì bản nháp 30 s ra **17 clip rời** — tức 17 FILE rời lúc render — và
 * bed nhạc `musicIds: []` là bed MỒ CÔI, nên plan nói thẳng «not attached to any clip, so it is
 * not mixed in anywhere»: **nhạc không vào file nào cả**. Người dựng thấy 17 mẩu video câm và
 * hiểu rất đúng rằng cả hình lẫn nhạc đều bị băm.
 *
 * Hai khoá dưới đây chữa đúng chỗ đó, và chúng là HỢP ĐỒNG chứ không phải tiện ích:
 *
 *   · `mergeGroupId` — cả bản nháp là MỘT nhóm gộp ⇒ MỘT file ra, các mảnh nối liền nhau. Đây
 *     mới là «reel». Nhóm là một khối LIỀN KỀ trên timeline (bất biến 20/08) và bản nháp thoả
 *     nó theo cấu trúc: `moc[]` là các mốc kề nhau sinh từ chính lưới nhịp.
 *   · `musicIds` — bed được GẮN vào mọi mảnh, nên nó không còn mồ côi. Gắn ≠ nung: chỗ nung do
 *     `buildExportPlan` quyết, và với nhóm gộp nó nung MỘT LẦN sau concat (`BedMix`).
 *
 * VÌ SAO KHÔNG ĐI QUA `mergeSelectedSegments`: đó là action của store, đọc vùng chọn đang có;
 * hàm này thuần và tự đặt `mergeGroupId` cho cả bản nháp. Luật cho nhóm xuyên nguồn ĐÃ CÓ và đã
 * chạy ở cả hai tầng dưới — `buildExportPlan` khai `mode: 'precise'` kèm câu lý do, `native.ts`
 * ép precise cả nhóm khi thấy >1 `inputPath` — nên ở đây không có luật mới nào được viết ra,
 * chỉ có một nhóm được đặt tên. Gate `verify-highlight-nhac.ts` canh đúng điều đó bằng số.
 */
export function dungNhapHighlight(
  ungVien: readonly UngVienCanh[],
  moc: readonly number[],
  doDaiCanh: readonly number[],
  hatGiong: number,
  /**
   * Nhóm gộp + bed cho lượt dựng này. Cả hai TUỲ CHỌN, và vắng mặt phải cho ra ĐÚNG hành vi cũ
   * — gate `verify-highlight.ts` (mũi C) gọi bốn tham số và không được đổi một dòng.
   */
  gan: { nhomId?: string; nhacId?: string } = {},
): KetQuaDung {
  const rng = mulberry32(hatGiong);
  const soCanh = Math.min(moc.length, doDaiCanh.length);
  if (soCanh === 0 || ungVien.length === 0) {
    return { clips: [], soLanDungLai: 0, soCanhBoQua: soCanh, tongDoDai: 0 };
  }

  // Nhiễu chỉ phá gần-như-hoà. Mức cũ 0,999 đủ lật một bậc log gần trọn vẹn và khiến «Dựng lại»
  // trông ngẫu nhiên hơn là chọn highlight; 0,05 giữ biến thể mà không lấn át tín hiệu đã đo.
  const xep = ungVien
    .map((uv, i) => ({ uv, i, diem: diemTong(uv) + rng() * 0.05 }))
    .sort((a, b) => b.diem - a.diem || a.i - b.i);

  // Giao cảnh DÀI trước: cảnh dài kén ứng viên hơn, giao sau là hết chỗ.
  const thuTuGiao = Array.from({ length: soCanh }, (_, i) => i).sort(
    (a, b) => doDaiCanh[b] - doDaiCanh[a] || a - b,
  );

  const daDung = new Set<number>();      // chỉ số trong `xep`
  const gocDaDung = new Map<string, number>();
  const chon: Array<{ uv: UngVienCanh; dungLai: boolean } | null> = new Array(soCanh).fill(null);
  let soLanDungLai = 0;

  for (const slot of thuTuGiao) {
    const can = doDaiCanh[slot];
    // Vòng 1: ứng viên CHƯA dùng, đủ dài, và ưu tiên clip gốc chưa xuất hiện nhiều lần — một
    // reel lấy sáu cảnh liền từ cùng một clip là một reel trông như bị lỗi.
    let chonDuoc = -1;
    let itNhat = Number.POSITIVE_INFINITY;
    for (let k = 0; k < xep.length; k += 1) {
      if (daDung.has(k)) continue;
      const uv = xep[k].uv;
      if (uv.end - uv.start + 1e-9 < can) continue;
      const quaGan = chon.some(
        (item) =>
          item !== null &&
          (item.uv.sourceId ?? '') === (uv.sourceId ?? '') &&
          Math.abs(item.uv.tam - uv.tam) < KHOANG_CACH_CANH_GIAY,
      );
      if (quaGan) continue;
      const lan = gocDaDung.get(uv.goc) ?? 0;
      if (lan < itNhat) {
        itNhat = lan;
        chonDuoc = k;
        if (lan === 0) break;            // `xep` đã sắp theo điểm ⇒ cái đầu tiên là cái tốt nhất
      }
    }
    // Vòng 2: nếu pool ngắn, nới khoảng cách 6 s nhưng vẫn ưu tiên một cửa CHƯA dùng. Nhờ vòng
    // riêng này, hai cảnh gần nhau không bị báo sai thành «dùng lại clip».
    let dungLai = false;
    if (chonDuoc < 0) {
      for (let k = 0; k < xep.length; k += 1) {
        if (!daDung.has(k) && xep[k].uv.end - xep[k].uv.start + 1e-9 >= can) {
          chonDuoc = k;
          break;
        }
      }
    }
    // Vòng 3: pool thật sự cạn — cho phép dùng lại và ĐẾM để giao diện nói ra.
    if (chonDuoc < 0) {
      for (let k = 0; k < xep.length; k += 1) {
        if (xep[k].uv.end - xep[k].uv.start + 1e-9 >= can) {
          chonDuoc = k;
          dungLai = true;
          break;
        }
      }
    }
    if (chonDuoc < 0) continue;          // không đoạn nào đủ dài — bỏ slot, không cắt ngắn cảnh
    if (dungLai) soLanDungLai += 1;
    daDung.add(chonDuoc);
    const uv = xep[chonDuoc].uv;
    gocDaDung.set(uv.goc, (gocDaDung.get(uv.goc) ?? 0) + 1);
    chon[slot] = { uv, dungLai };
  }

  /* SẮP LẠI THEO THỜI GIAN QUAY. Vòng giao ở trên đi theo ĐỘ DÀI CẢNH (cảnh dài kén ứng viên
     hơn nên phải giao trước), và thứ tự ấy là thứ tự của một bài toán xếp chỗ, không phải thứ
     tự của một câu chuyện: một reel cưới nhảy từ tiệc về nhà gái rồi lại ra tiệc trông như bị
     lỗi. Đổi chỗ từng cặp và CHỈ đổi khi cả hai vẫn đủ dài cho khe mới — nếu không thì lại phá
     bất biến 2 ở docstring (độ dài cảnh lấy nguyên từ lưới nhịp, không cắt ngắn). Bong bóng
     trên ≤ vài chục khe nên chi phí không đáng kể. */
  const truoc = (a: UngVienCanh, b: UngVienCanh): boolean =>
    (a.sourceId ?? '') !== (b.sourceId ?? '')
      ? (a.sourceId ?? '') < (b.sourceId ?? '')
      : a.tam < b.tam;
  for (let vong = 0; vong < soCanh; vong += 1) {
    let doi = false;
    for (let i = 0; i + 1 < soCanh; i += 1) {
      const a = chon[i];
      const b = chon[i + 1];
      if (!a || !b || !truoc(b.uv, a.uv)) continue;
      const vuaA = a.uv.end - a.uv.start + 1e-9 >= doDaiCanh[i + 1];
      const vuaB = b.uv.end - b.uv.start + 1e-9 >= doDaiCanh[i];
      if (!vuaA || !vuaB) continue;
      chon[i] = b;
      chon[i + 1] = a;
      doi = true;
    }
    if (!doi) break;
  }

  const clips: VideoSegment[] = [];
  let tongDoDai = 0;
  let soCanhBoQua = 0;
  for (let slot = 0; slot < soCanh; slot += 1) {
    const cho = chon[slot];
    if (!cho) {
      soCanhBoQua += 1;
      continue;
    }
    const { uv } = cho;
    const can = doDaiCanh[slot];
    // Đặt cảnh quanh TÂM cửa rồi kẹp vào biên đoạn gốc. Lượt dùng lại thì dịch một khoảng
    // ngẫu nhiên-tất-định để hai cảnh cùng gốc không phải cùng một khung hình.
    const lech = cho.dungLai ? (rng() - 0.5) * Math.max(0, uv.end - uv.start - can) : 0;
    const batDau = Math.min(Math.max(uv.start, uv.tam - can / 2 + lech), uv.end - can);
    clips.push({
      id: newId('seg'),
      // `tag` là tên hiển thị VÀ tên file dự phòng — số thứ tự làm nó duy nhất trong một lượt
      // dựng, để hai cảnh cùng lấy từ «Close-up: Nền» không ra hai file trùng tên.
      tag: `HL${String(clips.length + 1).padStart(2, '0')} · ${uv.tag || 'Highlight'}`,
      sourceId: uv.sourceId,
      startTime: batDau,
      endTime: batDau + can,
      timelineStart: moc[slot],
      isRetained: true,
      overlayIds: [],
      musicIds: gan.nhacId ? [gan.nhacId] : [],
      ...(gan.nhomId ? { mergeGroupId: gan.nhomId } : {}),
    });
    tongDoDai += can;
  }
  return { clips, soLanDungLai, soCanhBoQua, tongDoDai };
}
