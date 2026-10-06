import { daiMauHopLe } from '../engine/mauNguon';
import { dauBienDoi } from './bienDoiClip';
/**
 * CON DẤU CỦA MỘT LẦN CẮT — cái trả lời «file trên đĩa còn khớp với timeline không».
 *
 * Ba lớp, xây chồng lên nhau:
 *   · `segmentFingerprint` — mọi thứ của MỘT clip có thể đổi byte của file FFmpeg sẽ ghi;
 *   · `exportSignature` — con dấu của CẢ LÔ, để cái tick CONFIRM biết nó nói về lô nào;
 *   · `pendingSegments` — pass 2 của RENDER: clip nào đã lệch khỏi file của nó.
 *
 * VÌ SAO Ở CORE (dọn 26/08): cả ba là hàm thuần trên `segments` + `overlays` + `musicTracks`, và
 * ba người gọi thật (`BulkRenderModal`, `PipelineBar`, `CutWorkspace`) cùng các gate đều chỉ cần
 * đúng chúng — trước đây phải import cả `store/useStore.ts` để lấy. Luật repo: hàm thuần ra file
 * .ts riêng. Chú thích chuyển nguyên văn theo mã.
 *
 * NẰM CẠNH `addInCoverage.ts` LÀ CỐ Ý: fingerprint phải nhúng ĐÚNG cái exporter sẽ nung, nên nó
 * lấy digest add-in từ chính module định nghĩa luật giao nhau, không tự tính lại.
 *
 * THE CELL COUNT OF `segmentFingerprint` HAS ONE OWNER: `SO_O` in
 * `app/scripts/cut/verify-con-dau.ts`. Never copy the number here. A stale copy makes the next
 * person think the top cells are free and overwrite them; RENDER then says «nothing changed» while
 * the file on disk is still the old one — no error, no log. That is §K15 of
 * `docs/BAY-FAST-CUT.md`, Fast Cut's most expensive trap.
 *
 * How many cells and what each holds: `npm run check:cut:condau` prints them, with the
 * «feature → cell» table. Each new cell comes with its pair of tests; never open an empty cell.
 */

import type { MusicTrack, OverlayItem, VideoSegment } from '../types';
import { conDauHieuUng } from '../hieuUng';
import { kepChuyenCanh } from './chuyenCanh';
import { exactTimelineDuration } from './segmentQueries';
import { digestMatNaClip } from './matNa';
// ĐỌC KỸ HAI DÒNG IMPORT NÀY: `../types` là `src/cut/types.ts` (VideoSegment, OverlayItem…), còn
// `./types` là `src/cut/core/types.ts` (RenderSettings). Hai file khác nhau, tên gần giống nhau.
import type { RenderSettings } from './types';
import { dinhDanhBamMat } from './banDoc';
import type { ChinhMau, KhoaMinDa, KieuChuyenCanh, MinDa } from '../engine/types';
import { KHOA_CHINH_MAU, KHOA_MIN_DA, NUM_MOT_CUC, PHIEN_BAN_CHUOI_KHU_ON } from '../engine/types';
import { digestTocDo, laTocDoThuong } from './tocDo';
import { digestGiuKhung } from './giuKhung';
import { addInsDigestOf, attachedAddInIds } from './addInCoverage';
import { digestPhuDe } from '../services/phuDeService';
import type { SegmentAddInsDigest } from './addInCoverage';

/**
 * Con dấu nhóm gộp của một clip — THÀNH PHẦN fingerprint, undefined khi không thuộc nhóm nào.
 *
 * Gồm hai nửa: thứ tự của clip trong tập thành viên ĐƯỢC GIỮ (0-based theo `timelineStart`) và
 * chính danh sách id được giữ ấy. Vì sao phải có cả hai:
 *   · Thứ tự — file gộp đổi theo thứ tự mảnh, mà vị trí timeline lại cố ý vắng mặt trong
 *     fingerprint per-clip (kéo dọc track không đổi byte nào của file thường), nên
 *     thứ-tự-trong-nhóm phải được đưa vào riêng, từ bên ngoài.
 *   · Danh sách retained (sửa 20/08) — `buildExportPlan` LOẠI mảnh tắt KEEP khỏi pieces của file
 *     gộp, tức MỘT file phụ thuộc `isRetained` của NHIỀU clip. Bản cũ đếm mọi thành viên bất kể
 *     KEEP: tắt KEEP mảnh B của nhóm [A,B,C] đã-cắt mà fingerprint của A và C không nhúc nhích —
 *     pendingSegments rỗng, PipelineBar báo mọi thứ khớp đĩa, trong khi file _GOP còn nguyên
 *     footage đã bỏ. Nhúng TRỌN danh sách id (không chỉ đếm số mảnh) vì hai roster khác nhau vẫn
 *     có thể trùng cả thứ tự lẫn sĩ số sau vài chu kỳ bật/tắt KEEP xen kẽ — đếm suông là còn cửa
 *     báo «khớp» láo. Chỉ nhóm gộp mang con dấu này nên KEEP của clip thường vẫn được xử lý
 *     riêng như cũ — không clip nào bị stale oan.
 */
export function mergeOrderOf(segment: VideoSegment, segments: VideoSegment[]): string | undefined {
  if (!segment.mergeGroupId) return undefined;
  const retained = segments
    .filter((s) => !s.isSource && s.mergeGroupId === segment.mergeGroupId && s.isRetained)
    .sort((a, b) => a.timelineStart - b.timelineStart);
  const viTri = retained.findIndex((s) => s.id === segment.id);
  /* Roster sort theo id cho ổn định — thứ tự trên timeline đã nằm ở nửa `viTri` rồi.
     CHUYỂN CẢNH (04/09) đi kèm id của mảnh TRÁI mối nối: `id~kieu:giay`. Nó nằm trong roster —
     tức trong con dấu của MỌI thành viên — vì một mối nối đổi byte của cả file gộp, không của
     riêng hai mảnh. Chỉ mối nối HỢP LỆ (có mảnh kế được giữ, d > 0) mới vào: đặt chuyển cảnh lên
     mảnh chót là kế hoạch bỏ qua, nên con dấu cũng phải bỏ qua — không thì stale oan. */
  const roster = retained
    .map((s, i) => {
      const cc = chuyenCanhCuaClip(s, retained[i + 1]);
      return cc ? `${s.id}~${cc.kieu}:${cc.giay.toFixed(2)}` : s.id;
    })
    .sort()
    .join(',');
  return `${viTri}/${roster}`;
}

/**
 * Chuyển cảnh HỢP LỆ từ `segment` sang `ke` (mảnh kế TRONG CÙNG NHÓM, đã sort), hoặc `null`.
 * Cùng phép kẹp với `chuyenCanhDungDuoc` (engine/nhomGop.ts) — d ≤ min(hai độ dài RA) — để con dấu
 * và argv nói cùng một số: kẹp khác nhau là con dấu bảo «đổi» mà kế hoạch bảo «giữ nguyên».
 */
export function chuyenCanhCuaClip(
  segment: Pick<VideoSegment, 'chuyenCanhRa' | 'startTime' | 'endTime' | 'mergeGroupId' | 'tocDo' | 'giuKhung'>,
  ke: Pick<VideoSegment, 'startTime' | 'endTime' | 'mergeGroupId' | 'tocDo' | 'giuKhung'> | undefined,
): { kieu: KieuChuyenCanh; giay: number } | null {
  if (!segment.chuyenCanhRa || !ke || !segment.mergeGroupId || ke.mergeGroupId !== segment.mergeGroupId) return null;
  /* GIÂY RA (sửa 11/09) — cùng phép, cùng lý do với `chuyenCanhDungDuoc`. Ở rate 1 con số
     không đổi một chữ số, nên con dấu của clip chưa đụng tốc độ giữ nguyên. */
  return kepChuyenCanh(
    segment.chuyenCanhRa,
    exactTimelineDuration(segment),
    exactTimelineDuration(ke),
  );
}

/**
 * BẢNG PHÂN LOẠI: trường nào của `RenderSettings` ĐỔI BYTE của file ra, trường nào không.
 *
 * VÌ SAO NÓ TỒN TẠI (lỗ đo được 30/08): `RenderSettings` (core/types.ts) trước hôm nay KHÔNG xuất
 * hiện trong bất kỳ lớp nào của con dấu — không `segmentFingerprint`, không `exportSignature`.
 * Hệ quả: đổi FAST COPY → FRAME EXACT (hay đuôi file, encoder, chất lượng) rồi bấm RENDER thì
 * `pendingSegments` trả RỖNG và app báo «file cũ còn khớp» — KHÔNG ghi lại một byte nào. Đúng cái
 * bẫy đã trả giá cho xoay/viền/bóng ở `addInCoverage.ts`, nhưng ở tầng LÔ, và không gate nào canh.
 *
 * VÌ SAO LÀ `Record<keyof RenderSettings, …>` CHỨ KHÔNG PHẢI MỘT MẢNG TÊN: thêm một trường vào
 * `RenderSettings` mà quên khai ở đây là `tsc` ĐỎ NGAY tại bảng này, kèm tên trường thiếu. Một
 * mảng tên thì im lặng — và im lặng ở đây nghĩa là quay lại đúng lỗ trên. Gate `check:cut:condau`
 * canh lần thứ hai lúc chạy (đọc `core/types.ts`, in ra tên trường bị quên) vì `tsx` không
 * typecheck.
 *
 * RANH GIỚI `true`/`false` — CHỈ MỘT CÂU HỎI: «đổi trường này thì BYTE BÊN TRONG file ra có khác
 * không?». Nơi ghi file, tên file, số làn chạy, có ghi đè hay không đều KHÔNG. Nhét cả
 * `RenderSettings` vào con dấu là đổi thư mục ra cũng bắt cắt lại 31 clip — phiền vô cớ, và người
 * sau sẽ gỡ nó ra trong một lần dọn dẹp (WS-FAST-CUT §4.5 cấm đúng chuyện này).
 */
export const RENDER_SETTINGS_DOI_BYTE: Record<keyof RenderSettings, boolean> = {
  /* ĐỔI BYTE — vào ô 14 */
  // `mode` là chế độ MẶC ĐỊNH của lô: clip không tự ghim `cutMode` thì rơi về đây
  // (`resolveCutMode` ở services/mediaExportService.ts) — copy ra stream copy, precise ra bản encode lại.
  mode: true,
  // Đuôi/muxer của file ra (`outputExtension` ở mediaExportService.ts). mp4 và mov cùng một luồng hình
  // vẫn là hai file khác byte.
  //
  // ĐÍNH CHÍNH 31/08 — CÂU DƯỚI ĐÂY ĐÃ HẾT ĐÚNG, GIỮ LẠI VÌ NÓ KỂ CHUYỆN GÌ ĐÃ XẢY RA.
  // Bản 30/08 viết: «hai trường trên là hai trường DUY NHẤT trong nhóm này Đại ca bấm được từ
  // giao diện; `encoder` và `quality` mới là hai trường chỉ được ĐỌC, chưa có ô nhập nào ghi».
  // Trong ngày 31/08 cả hai đã được nối: mũi ENCODER mở `<select id="bulk-encoder">` và mũi F9
  // mở `<select id="bulk-quality">`, cùng trong `BulkRenderModal.tsx`. Nên NAY MỌI TRƯỜNG khai
  // `true` ở bảng này đều bấm được từ màn hình — không còn trường nào «an toàn vì không ai đổi
  // được nó». Đo lại bằng: `grep -rn -A4 'setCutSettings({' src/cut/components/*.tsx`.
  container: true,
  // h264 / hevc / prores — `encodeArgs` (engine/ffmpegArgs.ts) dựng cờ theo nó.
  encoder: true,
  // CRF-style, 0–51. Mũi F9 (31/08) đã nối nó vào ô chọn ba nấc `#bulk-quality`, nên ô 14 nay
  // thật sự được dùng chứ không còn giữ chỗ: đo 31/08 trên clip 720×1280 · 6 s, ba nấc ra ba file
  // 1 858 / 1 458 / 724 KB trên đường phần mềm — ba file KHÁC BYTE, đúng ranh giới của bảng này.
  // Và nó đổi byte trên CẢ đường chip: cùng ba nấc ⇒ `-q:v 75/72/64` ⇒ 2 069 / 1 874 / 1 188 KB.
  // Gate `check:cut:chatluong` tầng D canh đúng chuyện này từ MÀN HÌNH.
  quality: true,
  // WHOLE-TAPE LOUDNESS NORMALISATION. Toggling it changes the final pass's PCM samples outright —
  // same clip list, same encoder, different loudness in the output. Without it here, turning off
  // «chuẩn âm lượng» and pressing RENDER gets «the old file still matches» — exactly the hole this
  // table exists to close (see its header).
  chuanAmLuong: true,
  // Đích LUFS: −14 (mạng) và −23 (phát sóng) là hai file khác nhau 9 dB. Đổi đích mà con dấu
  // đứng yên là giao băng theo đích cũ.
  mucAmLuong: true,
  // Kiểu phụ đề mặc định dự án (04/09): KHÔNG vào ô 14 — nó chỉ đổi byte của clip CÓ dòng phụ đề,
  // và ô 13 (`digestPhuDe(bang, settings.phuDeKieu)`) đã băm kiểu HIỆU DỤNG của từng clip ấy.
  // Cho vào ô 14 là đổi mặc định làm cả kho clip trơn stale oan.
  phuDeKieu: false,
  // OUTPUT RESOLUTION (C04). Changes bytes in the crudest way: measured with the sidecar on a
  // 3840×2160 master, same batch, only this cell changed ⇒ a 1920×1080 file. Without `true` here,
  // choosing «1080p» and pressing RENDER gets «the old file still matches» and the 4K tape is
  // delivered again — the same hole this table closes, in a more expensive cell.
  khoHinhRa: true,
  // FPS RA: `-r 25` trên một nguồn 60p bỏ hơn nửa số khung. Hai file không thể giống nhau.
  fpsRa: true,
  // BITRATE MỤC TIÊU: đổi hẳn chế độ rate-control (`-b:v/-maxrate/-bufsize` thay cho `-crf`).
  // Đo 12/09 bằng sidecar, cùng một đoạn 3 s ra 1080p: nấc chất lượng 1 452 657 B (3,75 Mbps),
  // ghim 2 Mbps 841 212 B (2,12 Mbps) — hai file khác byte, khác cả nửa dung lượng.
  bitrateRa: true,
  // NỀN KHÁC TỈ LỆ (HM-FC-14): nhóm gộp nối nguồn ngang vào nhóm dọc ra dải đen hay dải mờ —
  // hai file khác byte ở mọi khung của mảnh lệch tỉ lệ. Clip rời không đổi byte, nhưng ô này là con
  // dấu của LÔ (cùng lệ `mode`): thà cắt lại thừa còn hơn giao dải đen khi Boss đã chọn nền mờ.
  nenKhacTiLe: true,
  // BẢN DỌC 9:16 (HM-AI-22): clip ngang ra khung dọc (nền mờ hay cửa sổ bám mặt), và như `khoHinhRa`
  // mọi clip của lô bị nén lại — ba giá trị là ba file khác byte. Quỹ đạo bám mặt suy TẤT ĐỊNH từ nguồn +
  // đoạn cắt (hai thứ đã có ô) qua bộ dò của engine; nó KHÔNG vào con dấu — hệ quả: đổi bộ dò của engine thì
  // quỹ đạo có thể đổi mà clip đã cắt không bị báo cũ.
  banDoc: true,
  // GIỮ 10-BIT (HM-FC-16): HEVC Main10 `p010le` thay cho 4:2:0 8-bit — cùng một nguồn, hai file khác cả
  // profile lẫn từng khung. Như `banDoc`, ô này là con dấu của LÔ: nó chỉ đổi byte khi bộ nén là HEVC trên chip
  // VideoToolbox (`muoiBitHieuLuc`), nhưng thà cắt lại thừa còn hơn giao bản 8-bit khi Boss đã bật 10-bit.
  giu10bit: true,
  // HẠ VỀ STEREO (TAY-A3): nguồn > 2 kênh ra `-ac 2` thay cho giữ bố cục — hai file khác số kênh. Con dấu
  // của LÔ như `giu10bit`: clip stereo không đổi byte, nhưng thà cắt lại thừa còn hơn giao 5.1 khi đã chọn hạ.
  haStereo: true,

  /* KHÔNG ĐỔI BYTE — cố ý đứng ngoài, đừng lật sang true cho “chắc ăn” */
  outputDir: false, // nơi ĐẶT file, không phải nội dung file. Đây là phép NGHỊCH của gate.
  concurrency: false, // mấy clip chạy song song — chuyện xếp lịch
  writeManifest: false, // ghi thêm manifest.json BÊN CẠNH, không đụng clip
  overwrite: false, // được phép đè hay không — quyết định CÓ ghi, không phải ghi RA GÌ
  indexPrefix: false, // `01_` ở đầu TÊN file
  toDuyetAnhBia: false, // HM-FC-25: ghi thêm tờ duyệt + ảnh bìa BÊN CẠNH, không đụng clip
};

/**
 * Trường ô 14 mở SAU bản cài 2.6 — vào ô CHỈ KHI có giá trị (§4.4 luật 4 cho ô của LÔ): lô chưa bật ra ĐÚNG
 * chuỗi ô 14 cũ từng byte (khối T của `check:cut:condau` ghim con dấu thật của 2.6); bật ⇒ ô đổi như mọi
 * trường `true` (khối C). Trường tuỳ chọn tắt thì GỠ khoá (`undefined`), nên «vắng» là một trạng thái.
 */
export const O14_CHI_KHI_BAT: ReadonlySet<keyof RenderSettings> = new Set<keyof RenderSettings>(['haStereo']);

/** Con dấu biết một trường của clip qua CỬA nào — xem `SEGMENT_TRUONG_CON_DAU`. */
export type CuaConDau = 'o' | 'qua-addin' | 'qua-nhom' | 'dinh-danh' | 'khong-doi-byte';

/**
 * BẢNG PHÂN LOẠI TRƯỜNG CỦA CLIP (bẫy K15) — cùng khuôn `RENDER_SETTINGS_DOI_BYTE`, cho `VideoSegment`.
 *
 * Mỗi trường của clip phải trả lời MỘT câu: «đổi riêng nó thì file ra có khác không, và con dấu biết
 * qua cửa nào?». Là `Record<keyof VideoSegment, …>` nên thêm một trường vào `VideoSegment` (một hiệu
 * ứng mới) mà quên khai ở đây là `tsc` ĐỎ tại bảng này — trước khi ai kịp giao một băng cắt theo con
 * dấu cũ. `check:cut:condau` (khối O) đọc `types.ts` in ra tên trường quên khai, và tự sinh phép cho
 * từng trường theo lời khai: 'o' ⇒ đổi riêng nó thì con dấu PHẢI đổi; 'qua-…' ⇒ đổi qua cửa ấy, y
 * nguyên khi cửa ấy vắng; 'dinh-danh'/'khong-doi-byte' ⇒ con dấu KHÔNG được đổi (phép nghịch — đổi
 * màu thẻ mà bắt cắt lại là phiền vô cớ).
 *
 *   'o'              `segmentFingerprint` đọc thẳng trường này vào một ô.
 *   'qua-addin'      tới con dấu qua `addInsDigestOf`: lớp phủ / nhạc nào GIAO clip (vị trí trên thước,
 *                    danh sách gắn).
 *   'qua-nhom'       tới con dấu qua `mergeOrderOf`: roster của nhóm gộp (ai được giữ, mối nối chuyển cảnh).
 *   'dinh-danh'      danh tính của clip, không đổi trong đời một clip — `cutFingerprints` khoá theo `id`,
 *                    và nguồn của một clip chỉ được gán lúc clip ra đời.
 *   'khong-doi-byte' không đổi một byte nào của file ra (nhãn, ghi chú, màu thẻ, hàng CSV, dòng không xuất).
 */
export const SEGMENT_TRUONG_CON_DAU: Record<keyof VideoSegment, CuaConDau> = {
  startTime: 'o',
  endTime: 'o',
  rawFileName: 'o', // ô 3 = tên file ra (`rawFileName ?? tag`)
  tag: 'o',
  cutMode: 'o',
  isMuted: 'o',
  tiengTachSang: 'o',
  mergeGroupId: 'o',
  khuOn: 'o',
  lutId: 'o',
  lutCuong: 'o', // ô 10 mang `lutId@cường độ` — cường độ chỉ có nghĩa khi có LUT
  chongRung: 'o',
  subtitles: 'o',
  tiengVao: 'o',
  tiengRa: 'o',
  amLuong: 'o',
  hinhVao: 'o',
  hinhRa: 'o',
  mau: 'o',
  da: 'o',
  tocDo: 'o',
  matNa: 'o',
  bienDoi: 'o', // chung ô 22 với mặt nạ
  giuKhung: 'o', // chung ô 21 với tốc độ (HM-FC-07)
  hieuUng: 'o', // ô 23 — cả họ hiệu ứng hình mới (HM-KT-07), qua sổ `hieuUng/`
  daiMau: 'o', // ô 24 — ghi đè dải màu nguồn (HM-FC-36)

  timelineStart: 'qua-addin', // kéo clip dọc thước đổi lớp phủ/nhạc nào giao nó (và thứ tự trong nhóm)
  overlayIds: 'qua-addin',
  musicIds: 'qua-addin',

  isRetained: 'qua-nhom', // clip đơn tắt KEEP là KHÔNG ghi; trong nhóm gộp nó đổi file gộp của anh em
  chuyenCanhRa: 'qua-nhom', // chuyển cảnh là chuyện của FILE GỘP, nằm trong roster mọi thành viên

  id: 'dinh-danh',
  sourceId: 'dinh-danh',

  notes: 'khong-doi-byte',
  product: 'khong-doi-byte', // vào manifest.json bên cạnh, không vào clip
  csvRow: 'khong-doi-byte', // chỉ để câu báo lỗi trỏ về hàng CSV
  color: 'khong-doi-byte',
  isGroup: 'khong-doi-byte', // dòng tiêu đề mục — không bao giờ xuất
  childRows: 'khong-doi-byte',
  isSource: 'khong-doi-byte', // thanh nguồn — không bao giờ xuất
};

/**
 * Ô 14 — con dấu của những thiết lập TOÀN LÔ thật sự đổi byte file ra.
 *
 * Đổ XUỐNG TỪNG CLIP rồi mới băm, chứ không băm riêng ở tầng lô: `pendingSegments` (dưới) làm việc
 * theo từng clip — đó là nơi câu «clip này có phải render lại không» được trả lời. Vá riêng
 * `exportSignature` là nửa vời, và nửa vời ở đây TỆ HƠN không làm: cái tick CONFIRM biết lô đã
 * đổi, còn RENDER vẫn bảo «file cũ còn khớp».
 *
 * Nối cả TÊN trường chứ không chỉ giá trị, và sort theo tên: đổi thứ tự khai trong bảng trên
 * không được làm cả kho clip stale, còn hai trường cùng nhận giá trị của nhau thì phải ra hai
 * chuỗi khác nhau. `JSON.stringify` chứ không tự chế ký tự ngăn cách — cùng lý do
 * `addInsDigestOf` làm vậy: không giá trị nào lọt được ra ngoài ô của nó.
 *
 * CHẤP NHẬN CẮT LẠI THỪA MỘT CHỖ: clip đã tự ghim `cutMode` không nghe theo `settings.mode`, nhưng
 * đổi `mode` vẫn làm nó stale (ô này là con dấu của LÔ, không giải theo từng clip). Thà cắt lại
 * thừa còn hơn giao cho khách một file cắt theo thiết lập cũ — và một người thấy phiền vì render
 * thừa sẽ đi hỏi, còn một file sai thì im lặng.
 *
 * KHÔNG lo «update app làm cả kho clip stale một lượt» (WS-FAST-CUT §4.4 luật 4): `cutFingerprints` KHÔNG
 * được lưu vào file dự án — `services/projectFile.ts` khai nó trong danh sách KHÔNG lưu, và nạp lại
 * thành `{}`. Con dấu chỉ sống trong một phiên, nên thêm ô mới không đụng tới dự án cũ nào.
 */
export function batchDigestOf(settings: RenderSettings): string {
  const doiByte = (Object.keys(RENDER_SETTINGS_DOI_BYTE) as (keyof RenderSettings)[])
    .filter((ten) => RENDER_SETTINGS_DOI_BYTE[ten] && !(O14_CHI_KHI_BAT.has(ten) && settings[ten] === undefined))
    .sort();
  return JSON.stringify(doiByte.map((ten) => [ten, settings[ten]]));
}

/**
 * CƯỜNG ĐỘ LUT ĐÃ CHUẨN HOÁ của một clip — 0…1, một chữ số thập phân.
 *
 * MỘT PHÉP, HAI KHÁCH: con dấu (ô 10, ngay dưới) và `resolveClipAddIns` (dựng `LutAddIn.cuongDo`
 * cho exporter). Hai bản chép tay là hai chỗ để chúng lệch nhau, và lệch ở đây có hình dạng rất
 * xấu: con dấu nói clip đã khớp đĩa trong khi exporter sắp nung một cường độ khác.
 *
 * VẮNG = 1 (áp trọn), không phải 0: `lutId` có mà `lutCuong` vắng là dự án lưu trước khi thanh
 * trượt ra đời — bấm một màu rồi thấy nó biến mất sau một lần lưu là bẫy tệ hơn không có thanh.
 *
 * LÀM TRÒN HAI CHỮ SỐ, và cả hai nửa của con số ấy đều có lý do:
 *   · CÓ làm tròn — không thì `0.30000000000000004` (kết quả thật của `0.1*3` trong IEEE-754) và
 *     `0.3` băm ra hai con dấu khác nhau cho cùng một vị trí thanh trượt, và clip ấy stale mãi.
 *   · HAI chữ số chứ không MỘT — thanh trượt đi từng nấc 5% (`NAC_CUONG` ở `BangChonMau`), nên làm tròn về
 *     một chữ số gộp 45% với 50% vào cùng một con dấu: kéo một nấc rồi bấm RENDER và app bảo
 *     «file cũ còn khớp». Đúng cái bệnh ô này sinh ra để chữa, chỉ nhỏ hơn một nấc.
 */
/**
 * ÂM LƯỢNG tiếng gốc đã chuẩn hoá của một clip: vắng = 1 (giữ nguyên), kẹp 0…2, số hỏng = 1.
 *
 * MỘT PHÉP, HAI KHÁCH — cùng nếp với `lutCuongCuaClip` ngay dưới: ô 16 và `resolveClipAddIns`
 * (dựng `SourceAudioFx.volume`) phải đọc cùng một số, không thì con dấu nói «đổi» mà argv nói
 * «giữ nguyên».
 */
export function amLuongCuaClip(segment: Pick<VideoSegment, 'amLuong'>): number {
  const raw = segment.amLuong;
  if (raw === undefined || raw === null || !Number.isFinite(raw)) return 1;
  return Math.min(2, Math.max(0, raw));
}

/**
 * FADE tiếng gốc đã chuẩn hoá của một clip: vắng / âm / số hỏng = 0. KHÔNG kẹp vào độ dài clip ở
 * đây — việc ấy của `sourceAudioSteps`, nơi biết độ dài thật lúc dựng argv; con dấu chỉ cần biết
 * Đại ca ĐẶT bao nhiêu.
 */
export function fadeTiengCuaClip(
  segment: Pick<VideoSegment, 'tiengVao' | 'tiengRa'>,
): { fadeInSec: number; fadeOutSec: number } {
  const chuan = (raw: number | null | undefined) =>
    raw !== undefined && raw !== null && Number.isFinite(raw) && raw > 0 ? raw : 0;
  return { fadeInSec: chuan(segment.tiengVao), fadeOutSec: chuan(segment.tiengRa) };
}

/**
 * FADE HÌNH đã chuẩn hoá của một clip: vắng / âm / số hỏng = 0. Cùng khuôn `fadeTiengCuaClip`:
 * KHÔNG kẹp vào độ dài clip ở đây — `planAddIns` làm lúc dựng argv; con dấu chỉ cần biết Đại ca
 * ĐẶT bao nhiêu.
 */
export function fadeHinhCuaClip(
  segment: Pick<VideoSegment, 'hinhVao' | 'hinhRa'>,
): { vaoSec: number; raSec: number } {
  const chuan = (raw: number | null | undefined) =>
    raw !== undefined && raw !== null && Number.isFinite(raw) && raw > 0 ? raw : 0;
  return { vaoSec: chuan(segment.hinhVao), raSec: chuan(segment.hinhRa) };
}

export function lutCuongCuaClip(segment: Pick<VideoSegment, 'lutCuong'>): number {
  const raw = segment.lutCuong;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 1;
  return Math.round(Math.min(1, Math.max(0, raw)) * 100) / 100;
}

/**
 * CHÍN NÚM CHỈNH MÀU ĐÃ CHUẨN HOÁ của một clip — hay `null` khi không có núm nào khác 0.
 *
 * MỘT PHÉP, BA KHÁCH — cùng nếp `lutCuongCuaClip` ngay trên: ô 18 của con dấu, `resolveClipAddIns`
 * (dựng `ClipAddIns.chinhMau`), và giao diện (đếm «đang có mấy núm khác 0»). Ba bản chép tay của
 * một phép kẹp là ba chỗ để con dấu bảo «đổi» trong khi argv bảo «giữ nguyên».
 *
 * BỐN việc, đúng theo thứ tự:
 *   1. Kẹp vào dải của núm — lưỡng cực −100…100, riêng `net` một cực 0…100. File dự án là JSON
 *      người sửa tay được, và một `phoiSang: 5000` lọt xuống `eq=brightness=15` là ffmpeg từ chối
 *      cả clip (dải thật của `brightness` là −1…1).
 *   2. LÀM TRÒN VỀ SỐ NGUYÊN. Thanh trượt đi từng nấc 1, nên số thực chỉ có thể tới từ file sửa
 *      tay — và `0.30000000000000004` (kết quả thật của `0.1*3` trong IEEE-754) băm ra một con dấu
 *      khác `0.3` cho cùng một vị trí núm, tức clip ấy stale mãi mãi. Cùng bài học ô 10.
 *   3. BỎ MỌI NÚM BẰNG 0. `Object.keys` của `{phoiSang: 0}` khác của `{}`, nên không bỏ thì «kéo
 *      lên rồi kéo trả về 0» ra một con dấu khác «chưa từng đụng» — một lần cắt lại vô cớ. Nó
 *      cũng là thứ giữ cho argv của đường không-chỉnh TRÙNG BIT với hôm qua.
 *   4. Trả `null` khi không còn núm nào. `null` chứ không `{}`: người gọi hỏi «có chỉnh màu
 *      không» bằng một phép kiểm chân trị, không bằng `Object.keys(...).length`.
 *
 * DUYỆT THEO `KHOA_CHINH_MAU` chứ không `Object.keys(raw)`: thứ tự khoá của một object đọc từ
 * JSON là thứ tự nó được ghi, nên hai file lưu cùng một bộ núm theo hai thứ tự sẽ băm ra hai con
 * dấu khác nhau. Duyệt theo bảng là thứ tự CỐ ĐỊNH, và nó cũng loại luôn mọi khoá lạ trong file.
 */
export function chinhMauCuaClip(segment: Pick<VideoSegment, 'mau'>): ChinhMau | null {
  const raw = segment.mau;
  if (!raw || typeof raw !== 'object') return null;

  const ra: ChinhMau = {};
  let co = false;
  for (const khoa of KHOA_CHINH_MAU) {
    const v = raw[khoa];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const san = NUM_MOT_CUC.includes(khoa) ? 0 : -100;
    const so = Math.round(Math.min(100, Math.max(san, v)));
    if (so === 0) continue;
    ra[khoa] = so;
    co = true;
  }
  return co ? ra : null;
}

/**
 * HAI NÚM MỊN DA đã chuẩn hoá của một clip, hay `null` khi clip không làm mịn gì.
 *
 * MỘT PHÉP, BA KHÁCH — cùng nếp `chinhMauCuaClip` ngay trên: ô 19 của con dấu, `resolveClipAddIns`
 * (dựng `ClipAddIns.minDa`) và `segmentNeedsReencode` phải hỏi CÙNG một hàm. Ba bản chép tay của
 * «núm nào coi như 0» là ba chỗ để con dấu bảo «đổi» trong khi argv bảo «giữ nguyên».
 *
 * BỐN LUẬT, ba luật đầu chép nguyên của `chinhMauCuaClip` vì chúng là cùng một bài học:
 *   1. KẸP 0…100 — hai núm đều MỘT CỰC (không có «âm mịn»; làm nhám da là việc khác, và không ai
 *      xin nó).
 *   2. LÀM TRÒN VỀ SỐ NGUYÊN — thanh trượt đi từng nấc 1, nên số thực chỉ tới từ file sửa tay, và
 *      `0.30000000000000004` băm ra một con dấu khác `0.3` cho cùng một vị trí núm.
 *   3. BỎ MỌI NÚM BẰNG 0 — `{min: 0}` và `{}` phải cho CÙNG một con dấu, không thì «kéo lên rồi
 *      kéo trả về 0» là một lần cắt lại vô cớ. Nó cũng là thứ giữ cho argv của đường KHÔNG-BẬT
 *      trùng BIT với hôm qua (gate `check:cut:args` đo đúng điều đó).
 *   4. Trả `null` khi không còn núm nào — người gọi hỏi bằng phép kiểm chân trị.
 */
export function minDaCuaClip(segment: Pick<VideoSegment, 'da'>): MinDa | null {
  const raw = segment.da;
  if (!raw || typeof raw !== 'object') return null;

  const ra: MinDa = {};
  let co = false;
  for (const khoa of KHOA_MIN_DA) {
    const v = raw[khoa];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const so = Math.round(Math.min(100, Math.max(0, v)));
    if (so === 0) continue;
    ra[khoa] = so;
    co = true;
  }
  return co ? ra : null;
}

/**
 * Everything about a clip that changes the file FFmpeg would write.
 *
 * Used to tell, after a cut, which clips are stale. Timeline position is deliberately absent - a
 * clip dragged along the track produces byte-identical output - and so is KEEP, which is handled
 * separately because unticking a clip means "do not write it", not "write it differently".
 *
 * Export cho BulkRenderModal chụp fingerprint từ danh sách ĐÃ ĐÓNG BĂNG của lô — xem markSegmentsCut.
 *
 * `addIns` (Mũi O, 21/08) là con dấu NỘI DUNG add-in thật sự nung vào clip — `addInsDigestOf`
 * (core/addInCoverage.ts) tính theo luật giao nhau. Nó THAY hai dòng id overlay/music cũ, vốn là
 * cái bẫy đã điểm mặt trong điều tra: sửa chữ / đổi cỡ / kéo overlay trên clip đã cắt mà
 * fingerprint đứng yên, RENDER pass 2 báo «không có gì thay đổi» trong khi file trên đĩa đã sai.
 * Tham số BẮT BUỘC chứ không mặc định rỗng — quên đưa là typecheck đỏ ngay chỗ quên, thay vì một
 * caller lặng lẽ quay về đúng cái bẫy cũ. Clip không dính add-in nào cho digest hai chuỗi rỗng,
 * bằng đúng hai dòng id rỗng ngày trước: update app KHÔNG làm kho clip trơn bị stale oan một lượt.
 *
 * `settings` (ô 14, 30/08) là thiết lập TOÀN LÔ — xem `batchDigestOf` ngay trên. Cũng BẮT BUỘC,
 * cùng một lẽ với `addIns`: nếu để mặc định thì người gọi thứ chín quên truyền sẽ lặng lẽ quay về
 * đúng cái bẫy «đổi encoder mà app bảo file cũ còn khớp», và không ai biết cho tới lúc giao băng.
 */
export function segmentFingerprint(
  segment: VideoSegment,
  mergeOrder: string | undefined,
  addIns: SegmentAddInsDigest,
  settings: RenderSettings,
  /**
   * R06 — định danh bám mặt (`dinhDanhBamMat`, core/banDoc.ts) mà file ĐƯỢC DỰNG bằng (lúc đóng dấu) hay
   * SẼ được dựng bằng (lúc hỏi «cũ chưa»). CHỈ đọc khi lô `banDoc: 'bamMat'`; vắng ⇒ `dinhDanhBamMat(null)`
   * («không bộ dò nào»). Tuỳ chọn chứ không bắt buộc như `addIns`/`settings`: bắt buộc là sửa ~60 lời gọi
   * của gate chỉ để truyền `undefined`; người gọi THẬT (ba chỗ đếm «cũ» + hộp RENDER) bị `check:cut:condau`
   * soi mã nguồn thay cho `tsc` (khối C-ter, R06).
   */
  dinhDanhBoDo?: string,
): string {
  const dau = [
    segment.startTime.toFixed(3),
    segment.endTime.toFixed(3),
    segment.rawFileName ?? segment.tag,
    segment.cutMode ?? '',
    segment.isMuted ? 'm' : '',
    /* Ô RIÊNG cho «đã tách tiếng» (09/09), KHÔNG dùng chung ô `m` ở trên. Hai trạng thái cho ra
       hai file khác nhau và phải phân biệt được: từ hôm nay `tachAmThanh` KHÔNG còn bật `isMuted`,
       nên nếu tách tiếng không có ô riêng thì con dấu của một clip vừa tách TRÙNG KHÍT con dấu
       lúc nó chưa tách — app sẽ bảo «file cũ còn khớp» rồi giao lại file còn nguyên tiếng. Đúng
       ca Boss sợ nhất, và là lý do ô `m` được đẻ ra ngày trước. */
    segment.tiengTachSang ? 't' : '',
    addIns.overlays,
    addIns.music,
    // Nhóm gộp (19/08, mở rộng 20/08): đổi membership, đảo thứ tự trong nhóm, hay BẬT/TẮT KEEP
    // của một anh em cùng nhóm ⇒ file gộp khác ⇒ stale. `mergeOrder` là con dấu của `mergeOrderOf`
    // — thứ tự + roster retained — nên cả ba trường hợp cùng đi qua một cửa.
    segment.mergeGroupId ?? '',
    mergeOrder === undefined ? '' : String(mergeOrder),
    /*
     * Ô 11 (mũi F4, 31/08) — KHỬ ỒN. Digest cả NẤC, không chỉ bật/tắt: `afftdn=nr=6` và
     * `afftdn=nr=24` là hai file ra khác nhau, nên đổi «nhẹ» sang «mạnh» phải làm clip stale y
     * như bật từ tắt. Một ô kiểu boolean ở đây là bẫy tinh vi hơn cả không có ô: nó XANH ở lần
     * bật đầu rồi im lặng ở mọi lần chỉnh sau, đúng lúc Đại ca đang dò nấc bằng tai.
     *
     * KHÔNG dùng ô 5 (`isMuted`) cho việc này dù ô ấy có sẵn: tắt tiếng và khử ồn là hai câu
     * hỏi khác nhau — một clip có thể khử ồn mà không tắt tiếng, và nhét cả hai vào một ô là
     * hai trạng thái băm ra cùng một chuỗi.
     *
     * `?? ''` chứ không `String(...)`: clip chưa từng nghe tới khử ồn (mọi clip của mọi dự án
     * cũ) phải cho ĐÚNG chuỗi rỗng, bằng đúng cái mà một ô mới thêm phải cho — nếu không thì
     * chỉ riêng việc cập nhật app đã làm cả kho clip stale một lượt (WS-FAST-CUT §4.4 luật 4).
     *
     * `@v2` (24/09, TAY-A22): chuỗi khử ồn nay BÙ trễ `afftdn` ⇒ file ra của mọi clip khử ồn ĐỔI (tiếng sớm lại
     * 25 ms, đuôi đủ) ⇒ con dấu cũ `vua` ≠ `vua@v2` ⇒ đúng các clip ấy stale một lượt. Clip không khử ồn vẫn ''.
     */
    segment.khuOn ? `${segment.khuOn}@v${PHIEN_BAN_CHUOI_KHU_ON}` : '',
    /*
     * Ô 10 (mũi F6, 31/08) — LUT MÀU. Digest cả TÊN lẫn CƯỜNG ĐỘ, và cặp ấy là bắt buộc.
     *
     * Một ô chỉ mang tên LUT là ô XANH ở lần chọn màu đầu rồi IM LẶNG ở mọi lần kéo thanh cường
     * độ sau — đúng lúc Đại ca đang dò «40% hay 60%» bằng mắt trên màn hình đã cân màu. Đó là
     * cùng một hình dạng bẫy mà ô 11 (khử ồn) đã gặp với ba nấc, chỉ liên tục hơn: cường độ là
     * một số thực, nên số lần chỉnh nhiều gấp bội.
     *
     * `lutCuongCuaClip` chứ không `segment.lutCuong ?? 1` viết thẳng ra đây: cùng phép chuẩn hoá
     * ấy được `resolveClipAddIns` dùng để dựng `LutAddIn.cuongDo`, và hai bản chép tay của một
     * phép chuẩn hoá là hai chỗ để «vắng = 1» và «vắng = 100» cãi nhau sau một lần dọn dẹp.
     *
     * `''` khi không có LUT (chứ không `'null@1'`): clip của mọi dự án cũ phải cho ĐÚNG chuỗi
     * rỗng, không thì riêng việc cập nhật app đã làm cả kho clip stale một lượt — WS-FAST-CUT §4.4 luật 4.
     */
    segment.lutId ? `${segment.lutId}@${lutCuongCuaClip(segment)}` : '',
    /*
     * Ô 12 (mũi F10, 31/08) — CHỐNG RUNG. Digest cả NẤC, không chỉ bật/tắt, và ở đây lý do còn
     * nặng hơn ở ô 11: ba nấc chống rung khác nhau ở `smoothing` (10 · 15 · 25) VÀ ở `zoom`
     * (0 · 1 · 3), tức chúng khác nhau cả về độ mượt LẪN về bao nhiêu mép bị nuốt. Hai file ra
     * của hai nấc không chỉ khác byte, chúng khác cả KHUÔN HÌNH. Một ô boolean ở đây là ô xanh
     * ở lần bật đầu rồi im lặng đúng lúc Đại ca đang dò nấc bằng mắt trên khung xem.
     *
     * KHÔNG băm `trfPath`: đường ấy mang pid của phiên và số thứ tự trong sân tạm, băm nó là
     * mọi clip stale sau mỗi lần mở app. Cùng luật đã ghi cho `LutAddIn.cubePath` ở ô 10.
     *
     * `?? ''` chứ không `String(...)`: clip của mọi dự án cũ phải cho ĐÚNG chuỗi rỗng, không
     * thì riêng việc cập nhật app đã làm cả kho clip stale một lượt — WS-FAST-CUT §4.4 luật 4.
     */
    segment.chongRung ?? '',
    /*
     * Cell 13 — SUBTITLES. Digests the LINE TEXT + TEXT STYLE, NOT the ids.
     *
     * This cell carries the most important test of the subtitle feature, for a concrete reason: Boss's
     * real workflow is TRANSCRIBE → FIX PROPER NAMES BY HAND → RENDER. If the fingerprint only said
     * «this clip has subtitles», every hand fix after the first would be SILENT: the app would say
     * «the old file still matches», and the delivered tape would carry exactly the misspelled name
     * Boss had just fixed. Cell 10 (LUT) and cell 11 (denoise) paid for the same trap shape in a
     * milder form.
     *
     * The STYLE half is required alongside the text half: changing the font size without changing a
     * letter also gives a different file. `digestPhuDe` hashes both halves and returns '' when there
     * are no subtitles — `WS-FAST-CUT.md` §4.4 rule 4: clips of every old project must give exactly
     * the empty string.
     */
    digestPhuDe(segment.subtitles, settings.phuDeKieu),
    /*
     * Ô 15 (04/09) — FADE TIẾNG GỐC vào/ra. Digest cả HAI SỐ (`in/out`, hai chữ số
     * thập phân), không chỉ «có fade»: 0,5 s và 2 s là hai file ra khác nhau, và tay nắm kéo
     * theo bước 0,25 s là thứ Đại ca chỉnh nhiều lần sau lần đầu. Chuỗi RỖNG khi cả hai bằng 0
     * (luật K15 — WS-FAST-CUT §4.4): clip của mọi dự án cũ không được stale oan vì ô mới mọc ra.
     */
    oFadeTieng(segment),
    /*
     * Ô 16 (04/09, P7) — ÂM LƯỢNG tiếng gốc, hai chữ số thập phân. RỖNG khi vắng HOẶC bằng 1:
     * `volume=1` không dựng mắt lọc nào, nên «kéo về 100 %» phải cho đúng chuỗi mà «chưa từng
     * đụng» cho — không thì đổi rồi trả lại là một lần cắt lại vô cớ. Đi qua `amLuongCuaClip` để
     * cùng phép kẹp với `resolveClipAddIns`.
     */
    oAmLuong(segment),
    /*
     * Ô 17 (04/09, lệnh «làm hết transition») — FADE HÌNH vào/ra, cùng khuôn ô 15: cả HAI số,
     * hai chữ số thập phân, RỖNG khi cả hai bằng 0 (luật K15 — WS-FAST-CUT §4.4). Chuyển cảnh xfade
     * KHÔNG có ô riêng: nó là chuyện của FILE GỘP nên nằm trong roster của `mergeOrderOf` (ô 9).
     */
    oFadeHinh(segment),
    /*
     * Ô 18 (04/09, lệnh «chỉnh màu giống CapCut») — CHÍN NÚM CHỈNH MÀU. Digest TỪNG NÚM kèm giá
     * trị, không phải một cờ «clip này có chỉnh màu».
     *
     * Đây là cùng một hình dạng bẫy mà ô 10 (LUT) và ô 11 (khử ồn) đã trả giá, chỉ tệ hơn vì có
     * tới CHÍN núm: một ô kiểu boolean XANH ở lần chạm đầu rồi IM LẶNG ở mọi lần chỉnh sau —
     * đúng lúc Đại ca đang dò «−8 hay −12» bằng mắt trên khung xem. Và ở đây «mọi lần chỉnh sau»
     * không phải vài lần: chín núm × mỗi núm vài chục lần kéo là gần như CẢ phiên làm màu.
     *
     * Đi qua `chinhMauCuaClip` — cùng phép mà `resolveClipAddIns` dùng để dựng `ClipAddIns.chinhMau`
     * — nên núm nào không dựng mắt lọc thì cũng không vào con dấu, và ngược lại.
     *
     * `''` khi không núm nào khác 0 (luật K15 — WS-FAST-CUT §4.4): clip của mọi dự án cũ, và mọi clip
     * chưa ai đụng tới màu, phải cho ĐÚNG chuỗi rỗng — không thì riêng việc cập nhật app đã làm cả
     * kho clip đã cắt stale một lượt.
     */
    oChinhMau(segment),
    /*
     * Ô 19 (04/09, lệnh «chỉnh beauty da cho người») — HAI NÚM MỊN DA. Digest TỪNG NÚM kèm giá
     * trị, cùng khuôn ô 18 và vì cùng một lẽ.
     *
     * Ô này KHÔNG gộp được vào ô 18 dù cả hai đều là «núm chỉnh hình»: hai cụm dựng hai chuỗi lọc
     * RỜI NHAU, ở hai chỗ khác nhau trong filtergraph (mịn da TRƯỚC chỉnh màu — xem `planAddIns`),
     * và cụm da đọc thêm CHIỀU CAO khung để định cỡ mặt nạ. Gộp là để hai vòng đời khác nhau băm
     * chung một chuỗi, rồi một lần nới ô 18 lặng lẽ nới luôn ô 19.
     *
     * Đi qua `minDaCuaClip` — cùng phép mà `resolveClipAddIns` dùng để dựng `ClipAddIns.minDa` —
     * nên núm nào không dựng mắt lọc thì cũng không vào con dấu, và ngược lại.
     *
     * `''` khi cả hai núm bằng 0 (luật K15 — WS-FAST-CUT §4.4): clip của mọi dự án cũ, và mọi clip
     * chưa ai đụng tới da, phải cho ĐÚNG chuỗi rỗng.
     */
    oMinDa(segment),
    /* Ô 21 (10/09, FC-1): TỐC ĐỘ CLIP — `2.000p` (2×, giữ cao độ) / `0.500r` (0,5×, không giữ).
       RỖNG khi 1× (luật K15: clip của mọi dự án cũ cho đúng chuỗi rỗng, không stale oan). Cùng
       `digestTocDo` mà `resolveClipAddIns` dùng để quyết có dựng setpts/atempo — hai chỗ một phép. */
    /* HM-FC-07: GIỮ KHUNG chung ô này — «thời gian của clip»: `2.000p~giu1.000/0.500`. Chung ô chứ
       không mở ô riêng, cùng lẽ ô 22 (mặt nạ + biến đổi): clip KHÔNG giữ khung giữ ĐÚNG con dấu cũ từng ký tự
       (bàn đo 3 000 clip: 0 lệch). Chuỗi `digestGiuKhung` đã chuẩn hoá — cùng số
       `resolveClipAddIns` đưa xuống `tpad`/`adelay`/`apad`. */
    [digestTocDo(segment.tocDo), digestGiuKhung(segment.giuKhung) && `giu${digestGiuKhung(segment.giuKhung)}`].filter(Boolean).join('~'),
    /* Ô 22 (16/09): HÌNH HỌC — mask và motion dùng chung ô để mặc định không đổi dấu cũ.
       MẶT NẠ — `elip:0.5000,0.5000,0.3000,0.2500,0.0000,0.0200@che` (hậu tố `@che`: chuỗi ghép «tấm che»,
       xem `digestMatNaClip`); tự do `tuDo:<feather>;<điểm>`.
       RỖNG khi không có mặt nạ (luật K15). Đi qua `matNaCuaClip` — CÙNG phép mà `resolveClipAddIns`
       dùng để quyết có dựng tấm che — nên hình nào không dựng mắt lọc thì cũng không
       vào con dấu. Feather nằm TRONG chuỗi vì nó đổi pixel mép; `dao` cũng vậy. */
    [digestMatNaClip(segment.matNa), dauBienDoi(segment.bienDoi)].filter(Boolean).join('~'),
    /* Ô 23 (HM-KT-07): HIỆU ỨNG HÌNH MỚI — `tenConDau:mẩu` của từng hiệu ứng theo bậc, nối `;`
       (`toiGoc:muc=40;hat:muc=20`). Mẩu do CHÍNH bản khai sinh (`oConDau`), từ tham số đã qua CÙNG phép
       chuẩn hoá mà `resolveClipAddIns` dựng argv (`hieuUngCuaClip`). RỖNG khi không hiệu ứng nào (K15).
       Đổi công thức một hiệu ứng ⇒ đổi `tenConDau` của riêng nó (lệ `min` → `min2` của ô 19). */
    conDauHieuUng(segment),
    /* Ô 24 (HM-FC-36): GHI ĐÈ DẢI MÀU NGUỒN — `tv` / `pc`, RỖNG khi vắng hoặc giá trị lạ (K15). Đi qua
       `daiMauHopLe` — CÙNG phép mà `resolveClipAddIns` dùng để quyết có dựng `zscale=rin=…` — nên giá trị nào không
       dựng mắt lọc thì cũng không vào con dấu. HDR→BT.709 (HM-FC-15) KHÔNG có ô: nó suy tất định từ probe của
       nguồn (danh tính clip, cửa 'dinh-danh'), không có công tắc nào để đổi trong đời một nguồn; đổi FILE nguồn
       thì đã là «nối lại nguồn», và lượt ấy tự bắt render lại (quyết định 18). */
    daiMauHopLe(segment.daiMau) ?? '',
    // Ô 14 (30/08): thiết lập toàn lô đổi byte file ra. Ô 13 (phụ đề) do mũi sau chèn vào TRƯỚC
    // dòng này — mỗi ô đi kèm cặp phép của nó trong `check:cut:condau`, không mở ô rỗng để dành.
    batchDigestOf(settings),
  ].join('|');
  /*
   * Ô BÁM MẶT (R06) — CHỈ khi lô bật bản dọc bám mặt, và nối SAU ô 14: lô không bám mặt ra ĐÚNG chuỗi
   * trước R06 từng byte (K15 — clip thường không stale oan). Mang định danh bộ dò (engine ⊕ app): quỹ
   * đạo khác ⇒ argv khác ⇒ con dấu phải khác; file rơi về giữa khung mang định danh RỖNG, nên engine hiện
   * ra trong phiên là nó thành «cũ». Bỏ `|` phòng xa: một ký tự ngăn ô lọt vào là số ô sai.
   */
  if (settings.banDoc !== 'bamMat') return dau;
  return `${dau}|bm=${(dinhDanhBoDo ?? dinhDanhBamMat(null)).replace(/\|/g, '')}`;
}

/**
 * Ô 17 — xem chú thích tại chỗ gọi.
 *
 * ĐUÔI `@ra` — chỉ mọc khi clip ĐỔI TỐC ĐỘ và có fade hình. Tới 13/09 argv của đúng
 * nhóm clip ấy dựng `fade=` bằng giờ nguồn trong khi mắt lọc đọc giờ RA (clip 0,5× đen nửa sau,
 * clip 2× không fade). Sửa argv mà để con dấu y nguyên thì file SAI đã nằm trên đĩa được báo «không
 * có gì đổi» mãi mãi — nên chuỗi đổi đúng MỘT lần, đúng những clip có byte đổi. Clip 1× (mọi fade
 * trong kho Boss hôm nay) giữ nguyên chuỗi cũ: không stale oan.
 */
function oFadeHinh(segment: VideoSegment): string {
  const { vaoSec, raSec } = fadeHinhCuaClip(segment);
  if (vaoSec <= 0 && raSec <= 0) return '';
  return `${vaoSec.toFixed(2)}/${raSec.toFixed(2)}${laTocDoThuong(segment.tocDo) ? '' : '@ra'}`;
}

/** Ô 15 — xem chú thích tại chỗ gọi. Tách ra hàm để hai nhánh «rỗng» và «có» đọc được một mắt. */
function oFadeTieng(segment: VideoSegment): string {
  const { fadeInSec, fadeOutSec } = fadeTiengCuaClip(segment);
  if (fadeInSec <= 0 && fadeOutSec <= 0) return '';
  return `${fadeInSec.toFixed(2)}/${fadeOutSec.toFixed(2)}`;
}

/**
 * Ô 18 — xem chú thích tại chỗ gọi.
 *
 * `KHOA_CHINH_MAU` quyết định thứ tự, không phải `Object.keys`: `chinhMauCuaClip` đã dựng object
 * theo bảng ấy, nhưng nối lại theo bảng lần nữa là rẻ và nó khoá luôn cửa cho một người sau này
 * đổi `chinhMauCuaClip` sang một cách dựng khác. Hai núm không thể lẫn giá trị của nhau vì tên
 * núm đi kèm giá trị (`phoiSang:12`), cùng lẽ với `batchDigestOf`.
 */
function oChinhMau(segment: VideoSegment): string {
  const mau = chinhMauCuaClip(segment);
  if (!mau) return '';
  return KHOA_CHINH_MAU.filter((k) => mau[k] !== undefined)
    .map((k) => `${k}:${mau[k]}`)
    .join(',');
}

/**
 * TÊN NÚM DA TRONG CON DẤU — `min` băm dưới tên `min2` từ 05/09, và đó là cả một quyết định.
 *
 * Nhân làm mịn đổi công thức (tách tần 04/09 → GPUPixel, xem `chuoiMinDa`): cùng «mịn 40» nay ra
 * một file KHÁC BYTE. Nếu ô 19 vẫn băm `min:40` thì clip đã cắt bằng công thức cũ được app khen
 * «file cũ còn khớp» — đúng cái bệnh K15 sinh ra để chữa. Đổi TÊN chứ không thêm một ô «phiên
 * bản công thức»: một ô phiên bản là ô bảo mọi clip có `deu` stale oan dù `deu` không đổi; đổi
 * tên riêng núm đổi công thức thì chỉ clip có `min` phải cắt lại. Đổi công thức lần nữa ⇒ `min3`.
 */
const TEN_O_19: Record<KhoaMinDa, string> = { min: 'min2', deu: 'deu', trang: 'trang' };

/** Ô 19 — xem chú thích tại chỗ gọi. Cùng khuôn `oChinhMau`: duyệt theo bảng khoá, không theo object. */
function oMinDa(segment: VideoSegment): string {
  const da = minDaCuaClip(segment);
  if (!da) return '';
  return KHOA_MIN_DA.filter((k) => da[k] !== undefined)
    /* Mịn > 50 đổi công thức hai lần: TAY-A5 (dốc `c`) ⇒ `min3`, rồi Q3 26/09 (cửa cấu trúc `doLoiCauTruc`)
       ⇒ `min4`; ≤ 50 trùng byte ⇒ `min2`. */
    .map((k) => `${k === 'min' && (da.min ?? 0) > 50 ? 'min4' : TEN_O_19[k]}:${da[k]}`)
    .join(',');
}

/** Ô 16 — xem chú thích tại chỗ gọi. */
function oAmLuong(segment: VideoSegment): string {
  const amLuong = amLuongCuaClip(segment);
  return amLuong === 1 ? '' : amLuong.toFixed(2);
}

/**
 * A fingerprint of everything the batch would write, as a set.
 *
 * Sorted, so it is insensitive to order: rearranging clips on the timeline produces exactly the same
 * files, and a confirmation must survive it. Anything that would change a file - a trim, a rename, a
 * mode change, an added overlay, or ticking KEEP on or off - changes this string.
 *
 * Nhận thêm overlays/musicTracks (Mũi O): nội dung add-in giờ là một phần của file ra, nên nó
 * phải là một phần của chữ ký — sửa caption sau khi CONFIRM mà chữ ký đứng yên là cái tick nói
 * về một lô không còn tồn tại.
 *
 * `settings` (30/08) đi qua đây vì `segmentFingerprint` đòi nó, KHÔNG phải vì chữ ký này đang canh
 * thiết lập: người gọi duy nhất — `confirmationInvalidation` (store/useStore.ts) — đặt CÙNG
 * MỘT `settings` vào hai vế nên số hạng ấy triệt tiêu, câu hỏi vẫn nguyên là «danh sách clip có
 * đổi không». Đổi encoder sau khi CONFIRM hôm nay VẪN không rơi cái tick; nó rơi ở RENDER, qua
 * `pendingSegments` — chỗ duy nhất mũi này nhận trách nhiệm. Ai muốn cái tick rơi theo thì nối
 * `setCutSettings` vào `confirmationInvalidation`, và nhớ viết phép thử cho nó.
 */
export function exportSignature(
  segments: VideoSegment[],
  overlays: OverlayItem[],
  musicTracks: MusicTrack[],
  settings: RenderSettings,
): string {
  const attached = attachedAddInIds(segments);
  return segments
    .filter((seg) => !seg.isSource && seg.isRetained)
    .map(
      (seg) =>
        `${seg.id}:${segmentFingerprint(
          seg,
          mergeOrderOf(seg, segments),
          addInsDigestOf(seg, attached, overlays, musicTracks),
          settings,
        )}`,
    )
    .sort()
    .join(';');
}

/**
 * Retained clips whose file on disk is missing or out of date.
 *
 * This is RENDER's second pass — not a step of its own: after the fast cut, the operator can keep
 * working - trim a clip, split one, add a row, drop an overlay on another - and only what actually
 * changed is cut again. A clip with no recorded fingerprint has never been written; one whose
 * fingerprint differs has been edited since.
 *
 * `settings` (ô 14, 30/08): ĐÂY là chỗ lỗ hổng thiết lập-toàn-lô được bịt. Truyền vào thiết lập
 * SỐNG; con dấu đã lưu mang thiết lập lúc ghi file (`markSegmentsCut`, chụp từ `settingsForRun`),
 * nên hai vế lệch nhau đúng khi và chỉ khi file trên đĩa được ghi bằng thiết lập khác thiết lập
 * sắp dùng.
 */
export function pendingSegments(
  segments: VideoSegment[],
  cutFingerprints: Record<string, string>,
  overlays: OverlayItem[],
  musicTracks: MusicTrack[],
  settings: RenderSettings,
  /** R06 — định danh bám mặt HIỆN TẠI của phiên (`dinhDanhBamMat(useDinhDanhBamMat.boDo)`); xem tham số
   *  cùng tên của `segmentFingerprint`. Chỉ có nghĩa khi lô bám mặt. */
  dinhDanhBoDo?: string,
): VideoSegment[] {
  // Tập «gắn-vào-đâu-đó» tính MỘT lần cho cả lượt lọc — digest per-clip chỉ còn phép giao.
  const attached = attachedAddInIds(segments);
  return segments.filter(
    (seg) =>
      !seg.isSource &&
      seg.isRetained &&
      cutFingerprints[seg.id] !==
        segmentFingerprint(
          seg,
          mergeOrderOf(seg, segments),
          addInsDigestOf(seg, attached, overlays, musicTracks),
          settings,
          dinhDanhBoDo,
        ),
  );
}
