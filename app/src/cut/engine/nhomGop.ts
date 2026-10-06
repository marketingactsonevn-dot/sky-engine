/**
 * MỘT NHÓM GỘP CHẠY NHƯ THẾ NÀO — VIẾT RA ĐÚNG MỘT LẦN (mũi SCRIPT, 29/08/2026).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO FILE NÀY PHẢI TỒN TẠI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Từ 19/08 tới 29/08 có ĐÚNG MỘT nơi biết cách chạy một nhóm gộp: `runMergedTask` trong
 * `engine/native.ts`. Nó biết ba thì (cắt mảnh → nối → trộn nhạc một lần), biết luật đồng nhất
 * codec, biết sân tạm luôn `-y`, biết cách đặt tên file trung gian. Toàn bộ tri thức ấy nằm
 * TRONG một hàm async gọi `invoke()` — tức không một đường nào khác dùng lại được.
 *
 * Hậu quả đo được: `buildExportScript` từ chối thẳng nhóm gộp từ 24/08 («The script cannot cut
 * merged groups yet»), vì viết lại ba thì ấy vào file text nghĩa là CHÉP TAY bộ cờ ffmpeg lần
 * thứ hai — và hai bản chép tay là hai bản lệch nhau, chỉ còn là câu hỏi khi nào. Đến 29/08 lời
 * từ chối ấy nuốt luôn tính năng mới: **reel highlight LÀ một nhóm gộp**, nên Đại ca dựng reel
 * xong bấm EXPORT_SCRIPT là gặp câu từ chối cũ.
 *
 * File này rút phần THUẦN của `runMergedTask` ra: nhận vào một `CutTask` có `pieces` + chỗ để
 * file, trả ra ĐÚNG những argv sẽ chạy, theo ĐÚNG thứ tự. Không `invoke`, không `await`, không
 * `fetch`, không DOM — chạy được dưới Node trong gate.
 *
 *   `engine/native.ts`  →  chạy các argv ấy qua `run_cut` (progress/cancel/hạ bậc encoder).
 *   `engine/script.ts`  →  in các argv ấy ra file .sh/.bat.
 *
 * Hai đường đi hai nơi nhưng **đọc CÙNG một bộ argv**, nên gate `verify-script-nhom-gop.ts` so
 * được TỪNG CHỮ giữa chúng (chỉ khác đúng tiền tố thư mục sân tạm — thứ duy nhất hai môi trường
 * buộc phải khác).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BA THÌ, VÀ VÌ SAO PHẢI ĐỦ BA
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   1. CẮT MẢNH vào sân tạm — mỗi mảnh một lệnh, add-ins chạy nguyên.
 *   2. NỐI bằng concat demuxer (`-c copy`).
 *   3. (chỉ khi nhóm có `bedMix`) TRỘN NHẠC MỘT LẦN lên file đã nối, `-c:v copy`.
 *
 * Thì 3 tồn tại vì lời Đại ca «cắt luôn music thì đâu là gì là music» — lý do đầy đủ ở
 * `BedMix` (engine/types.ts) và `core/bedNhom.ts`. Có bed thì thì 2 KHÔNG ghi thẳng ra file
 * cuối mà ghi vào sân tạm: trộn đè lên chính file mình đang đọc là file ra hỏng.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LUẬT ĐỒNG NHẤT CODEC — điều kiện SỐNG của concat copy
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ≥1 mảnh `precise`, hoặc mảnh mang add-ins (`buildCutArgs` tự ép re-encode), hoặc nhóm bắc qua
 * >1 file nguồn ⇒ ÉP TẤT CẢ mảnh `precise`, cùng `encodeArgs` ⇒ cùng tham số codec ⇒ nối copy
 * hợp lệ. Trộn mảnh copy với mảnh precise trong một danh sách concat là file vỡ ở mối nối với
 * exit code vẫn 0 — xem `buildConcatArgs`.
 */

import { doDaiRaCuaManh } from '../core/giuKhung';
import { tiengBrollDungDuoc } from '../core/tiengBroll';
import { kepChuyenCanh } from '../core/chuyenCanh';
import {
  buildBedMixArgs,
  buildConcatArgs,
  buildCutArgs,
  buildDoAmLuongArgs,
  buildXfadeArgs,
  khoTiengCuaManh,
  nenBangPhanMem,
  reencodesInSoftware,
  conGiDeNung,
} from './ffmpegArgs';
import type { HwEncoder, NgoTronCuoi, SoDoAmLuong } from './ffmpegArgs';
import type { ConcatNormalisation } from './ffmpegArgs';
import type { ChuyenCanh, CutTask } from './types';
import type { ProbeResult, RenderSettings } from '../core/types';
import { coTiengGoc } from '../core/bedNhom';
import { khoBanDoc } from '../core/banDoc';

/**
 * Ghép thư mục với tên file.
 *
 * Dấu ngăn đoán từ chính `dir` khi người gọi không nói — đúng phép mà `native.ts` đã dùng từ
 * 19/08, giữ nguyên ở đây để argv của đường app không nhích một byte. Đường script thì NÓI
 * TƯỜNG MINH (`sep`), vì thư mục của nó có thể là `./clips` (tương đối, không có dấu nào để
 * đoán) và một `.bat` đoán ra `/` là một script chạy sai trên đúng cái máy nó được viết cho.
 */
export function ghepDuong(dir: string, name: string, sep?: string): string {
  if (!dir) return name;
  const dau = sep ?? (dir.includes('\\') && !dir.includes('/') ? '\\' : '/');
  return dir.endsWith(dau) ? `${dir}${name}` : `${dir}${dau}${name}`;
}

/**
 * Mảnh này có bị `buildCutArgs` ép re-encode không — add-ins là mực in vào pixel/âm thanh.
 *
 * 04/09 (P8): đi qua `conGiDeNung`, KHÔNG đếm tay ba mảng nữa. Bản đếm tay bỏ sót khử ồn / LUT /
 * chống rung / phụ đề / fade: một mảnh chỉ có khử ồn không bị `mustPrecise` ép, trong khi
 * `buildCutArgs` vẫn nén lại đúng mảnh ấy — tức trộn copy với precise trong một danh sách concat,
 * đúng cái file vỡ ở mối nối mà khối chú thích đầu file cảnh báo.
 */
function manhCoMuc(piece: NonNullable<CutTask['pieces']>[number]): boolean {
  return conGiDeNung(piece.addIns);
}

type ManhVao = NonNullable<CutTask['pieces']>[number];

/**
 * Chuyển cảnh HỢP LỆ từ mảnh `i` sang mảnh `i + 1`, hoặc `null` (04/09).
 *
 * Ba cửa: có mảnh kế (mảnh chót không nối sang đâu — kế hoạch BỎ, không ném); kiểu đúng tên
 * xfade (file dự án sửa tay đưa một tên lạ thì ffmpeg giết cả lệnh nối); `d` kẹp vào
 * min(hai độ dài RA) và > 0 — `offset = lenA − d` âm là xfade từ chối. Cùng phép kẹp với
 * `chuyenCanhCuaClip` (core/fingerprint.ts) để con dấu nhóm và argv nói một số: cả hai gọi
 * `kepChuyenCanh` (core/chuyenCanh.ts), nơi ghi vì sao phải là giây RA.
 */
export function chuyenCanhDungDuoc(pieces: readonly ManhVao[], i: number): ChuyenCanh | null {
  const a = pieces[i];
  const ke = pieces[i + 1];
  if (!a || !ke) return null;
  /* GIÂY RA, KHÔNG PHẢI GIÂY NGUỒN (sửa 11/09 — xem `core/chuyenCanh.ts`): mảnh cắt ra dài
     `(end − start) / rate`, và `offset = lenA − d` của xfade đọc chính con số ấy. */
  return kepChuyenCanh(
    a.chuyenCanhRa,
    // HM-FC-07: + phần giữ khung — `doDaiRaCuaManh` là độ dài FILE RA của mảnh (một phép, mọi nơi).
    doDaiRaCuaManh(a),
    doDaiRaCuaManh(ke),
  );
}

/**
 * Σ giây bị RÚT bởi mọi chuyển cảnh hợp lệ của nhóm — mọi nơi từng tính «dài = Σ mảnh» (tiến độ
 * ở native.ts, `durationSec` của plan, manifest) trừ đúng số này. Một hàm, không ai tự cộng lại.
 */
export function tongGiayChuyenCanh(pieces: readonly ManhVao[]): number {
  return pieces.reduce((tong, _p, i) => tong + (chuyenCanhDungDuoc(pieces, i)?.giay ?? 0), 0);
}

export interface NgoVaoNhomGop {
  /** Task GỘP — phải có `pieces`. */
  task: CutTask;
  /** Nguồn CHÍNH, dùng khi mảnh không mang `inputPath` riêng (Mũi M). */
  sourcePath: string;
  /** Probe của nguồn chính, dùng khi mảnh không mang `probe` riêng. */
  probe: ProbeResult | null;
  settings: RenderSettings;
  /** Sân tạm: nơi các mảnh và file nối trung gian nằm. */
  stageDir: string;
  /** File RA thật — đích của lệnh cuối cùng, dù lệnh cuối là concat hay trộn nhạc. */
  outputPath: string;
  /**
   * Encoder chip cho CẢ nhóm. Đường script luôn bỏ trống, và đó là một quyết định — xem khối
   * chú thích «No `hwEncoder`» trong `engine/script.ts`.
   */
  hwEncoder?: HwEncoder | null;
  /** Dấu ngăn thư mục. Vắng ⇒ đoán từ `stageDir` (xem `ghepDuong`). */
  sep?: string;
}

export interface ManhCanCat {
  /** Thứ tự trong nhóm, 0-based — cũng là số trong tên file mảnh. */
  index: number;
  /** Tên file mảnh, KHÔNG kèm thư mục. Chỉ `[A-Za-z0-9_-]` + đuôi ⇒ an toàn với mọi shell. */
  fileName: string;
  /** Đường dẫn đầy đủ của mảnh trong sân tạm. */
  outputPath: string;
  args: string[];
  /**
   * Mảnh này encode bằng CPU ⇒ đường app phải cho nó xếp hàng sau cổng `exclusive`. Đường
   * script bỏ qua (script chạy tuần tự, không có bốn làn).
   */
  encodePhanMem: boolean;
  /** Số giây file ra mảnh này góp — đường app dùng để báo tiến độ nhóm. */
  doDaiGiay: number;
}

/**
 * MỘT MỐI NỐI xfade/acrossfade (pha 1b, 04/09) — chạy SAU khi mọi mảnh đã cắt, TUẦN TỰ trái→phải:
 * mối nối thứ hai của một chuỗi ba mảnh đọc file ra của mối nối thứ nhất. Trong danh sách concat,
 * file nối này ĐỨNG THAY cặp (hay chuỗi) mảnh nó đã nuốt.
 */
export interface ManhNoi {
  /** Chỉ số mảnh TRÁI của mối nối (0-based) — cũng là số trong tên file. */
  index: number;
  /** Tên file nối, KHÔNG kèm thư mục, chỉ `[A-Za-z0-9_-]` + đuôi. */
  fileName: string;
  outputPath: string;
  args: string[];
  /** Luôn là một lượt nén lại ⇒ CPU hay chip theo `nenBangPhanMem`. */
  encodePhanMem: boolean;
  /** Độ dài file nối = trái + phải − d. */
  doDaiGiay: number;
  chuyenCanh: ChuyenCanh;
}

export interface KeHoachNhomGop {
  /** Luật đồng nhất codec đã chốt: mọi mảnh có bị ép `precise` không. */
  mustPrecise: boolean;
  /** Đuôi file ra (kể cả dấu chấm), lấy từ `task.outputName`. */
  ext: string;
  /** `task.id` đã lọc còn `[A-Za-z0-9_-]` — tiền tố của mọi tên file trung gian. */
  safeId: string;
  manh: ManhCanCat[];
  /** Các mối nối chuyển cảnh, ĐÚNG thứ tự chạy (sau `manh`, trước concat). Rỗng khi không có. */
  manhNoi: ManhNoi[];
  /** Đường dẫn đầy đủ các file đưa vào concat, ĐÚNG thứ tự nối — mảnh, hoặc file nối thay cặp mảnh. */
  duongManh: string[];
  /** Tên file danh sách concat, KHÔNG kèm thư mục. */
  tenFileDanhSach: string;
  /**
   * Nội dung file danh sách concat — mỗi mảnh một dòng, dùng TÊN FILE TRẦN.
   *
   * VÌ SAO TÊN TRẦN chứ không đường dẫn đầy đủ: concat demuxer giải đường dẫn tương đối theo
   * thư mục CỦA CHÍNH FILE DANH SÁCH, mà file danh sách nằm cùng sân tạm với các mảnh — nên
   * tên trần là đủ và ĐÚNG. Đổi lại nó miễn nhiễm với chuyện thư mục xuất của script có thể là
   * `./clips` (tương đối) và với cả hai lớp thoát ký tự (shell rồi tới demuxer): tên mảnh do
   * chính file này sinh, chỉ gồm `[A-Za-z0-9_-]` và đuôi, nên không có gì để thoát.
   *
   * Đường app KHÔNG dùng mảng này — `stage_concat_list` (Rust) tự ghi đường dẫn TUYỆT ĐỐI, và
   * nó phải thế: command ấy nhận đường dẫn từ front end nên bắt buộc kiểm «có nằm trong sân tạm
   * không», một phép chỉ làm được trên đường tuyệt đối. Hai cách viết, CÙNG một danh sách file.
   */
  dongDanhSach: string[];
  /**
   * File nối trung gian trong sân tạm, hoặc `null` khi không có nhạc — khi ấy concat ghi THẲNG
   * ra `outputPath` và không có thì 3.
   */
  duongNoi: string | null;
  /**
   * `settings.overwrite` — chính sách của THƯ MỤC XUẤT, chép vào kế hoạch để `argvNoiNhom` (một
   * hàm ngoài `duToanNhomGop`) khỏi phải nhận lại cả `settings` (ASTRA-AUD-001, 06/09).
   *
   * Chỉ áp cho lượt ghi ra FILE GIAO NGƯỜI DÙNG. Mảnh, mối nối và `duongNoi` nằm trong sân tạm
   * ⇒ vẫn `-y` tuyệt đối, xem `stagedSettings` bên dưới.
   */
  ghiDe: boolean;
  /**
   * argv lượt cuối KHÔNG có chuẩn âm lượng — `null` khi nhóm không có bed và cũng không chuẩn âm.
   *
   * Hai khách, và cả hai đều cần đúng bản KHÔNG `loudnorm` này:
   *   · đường SCRIPT (.sh/.bat) — một file text không chạy nổi hai lượt (lượt 2 phải nạp số đo
   *     mà lượt 1 in ra stderr dưới dạng JSON; bóc nó trong shell là viết một trình phân tích
   *     JSON bằng `sed` cho cả macOS lẫn Windows). Xem `argvDoAmLuong`.
   *   · đường APP khi lượt ĐO thất bại (băng im lặng hoàn toàn ⇒ số đo `-inf`): vẫn giao được
   *     file, chỉ là không chuẩn — và `native.ts` nói ra điều đó.
   */
  argvTronNhac: string[] | null;
  /**
   * argv LƯỢT ĐO của chuẩn âm lượng (mũi F5) — `null` khi ô «Chuẩn âm lượng» tắt, hoặc khi nhóm
   * này không có một mẫu âm nào để cân (nguồn câm + không bed).
   *
   * Đường app chạy nó TRƯỚC lượt ghi, đọc JSON ở stderr, rồi dựng lượt ghi bằng
   * `argvTronNhacDaCan`. Đường script BỎ QUA nó và chỉ in một dòng chú thích — cùng lý do ghi ở
   * `argvTronNhac`.
   */
  argvDoAmLuong: string[] | null;
  /** Tham số lượt cuối, giữ lại để `argvTronNhacDaCan` dựng lại đúng đồ thị ấy kèm số đo. */
  ngoTronCuoi: NgoTronCuoi | null;
  /** Mọi file nhóm này để lại trong sân tạm — đường script dọn đúng ngần này. */
  fileTam: string[];
  /** Tổng số giây của FILE RA (tổng độ dài mảnh, không phải khoảng cách đầu-cuối nguồn). */
  tongGiay: number;
}

/**
 * Dựng kế hoạch chạy một nhóm gộp. THUẦN: không I/O, không await, gọi bao nhiêu lần cũng ra
 * cùng một kết quả.
 *
 * Ném khi task không phải nhóm gộp — gọi nhầm hình dạng là lỗi lập trình, không phải lỗi dữ
 * liệu, và một kế hoạch rỗng trả về im lặng sẽ thành một file ra rỗng đúng tên.
 */
export function duToanNhomGop(ngo: NgoVaoNhomGop): KeHoachNhomGop {
  const { task, sourcePath, probe, settings, stageDir, outputPath, hwEncoder, sep } = ngo;
  const pieces = task.pieces ?? [];
  if (pieces.length === 0) throw new Error('A merged task arrived with no pieces.');

  /* SÂN TẠM LÀ CỦA APP — mảnh staging luôn `-y`, bất kể cờ Overwrite của người dùng: cờ ấy nói
     về THƯ MỤC XUẤT. Retry hạ bậc cắt lại mảnh vào ĐÚNG đường dẫn cũ; với overwrite tắt, `-n`
     gặp file có sẵn là FFmpeg thoát ÊM không ghi lại — sân tạm giữ mảnh encoder cũ trộn mảnh
     encoder mới rồi concat copy nối cả hai. Lệnh concat và lệnh trộn nhạc đã hardcode `-y`
     sẵn (buildConcatArgs / buildBedMixArgs) — cùng một lẽ.

     SỬA 06/09 (ASTRA-AUD-001): câu cuối ấy ĐÚNG cho mảnh, SAI cho file ra. `buildConcatArgs` và
     `buildBedMixArgs` cũng ghi ra ĐÍCH GIAO NGƯỜI DÙNG khi nhóm không có lượt cuối / khi có lượt
     cuối — hardcode `-y` ở đó là công tắc Overwrite của CUT_CONFIG không có hiệu lực trên đúng
     file mà nó phải bảo vệ. Nay hai builder nhận chính sách, và chỉ sân tạm mới ép `-y`. */
  const stagedSettings = { ...settings, overwrite: true };

  const inputCount = new Set(pieces.map((p) => p.inputPath ?? sourcePath)).size;
  /* CHUYỂN CẢNH (04/09) ép cả nhóm `precise` + chuẩn hoá về một profile, cùng lẽ với nhóm trộn
     nguồn: xfade nhận HAI luồng trong một lệnh và đòi chúng cùng khổ/fps/timebase; acrossfade đòi
     cùng khổ mẫu tiếng. Một mảnh copy (khổ gốc, timebase gốc) cạnh một mảnh đã nén là mối nối
     ffmpeg từ chối — hoặc tệ hơn, chấp nhận rồi cho ra hình giật. */
  const coChuyenCanh = pieces.some((_p, i) => chuyenCanhDungDuoc(pieces, i) !== null);
  const mustPrecise =
    inputCount > 1 || coChuyenCanh || pieces.some((piece) => piece.mode === 'precise' || manhCoMuc(piece));

  /*
   * A common codec name is not enough for concat-copy. Different cameras routinely disagree on
   * resolution, fps and even whether an audio stream exists; FFmpeg may still exit 0 and leave a
   * file that freezes or goes silent after the join. Pick one group profile, then make every piece
   * conform while it is staged. The first known video shape is the least surprising output shape:
   * it preserves the framing of the first clip, while later clips are letterboxed rather than
   * stretched. The fallback is only reachable for an imported legacy project without probes.
   */
  const resolvedProbes = pieces.map((piece) =>
    piece.probe !== undefined ? piece.probe : probe,
  );
  const firstVideo = resolvedProbes.find((item) => item?.video)?.video;
  const coTiengCuaManh = (index: number) => {
    const pieceProbe = resolvedProbes[index];
    return pieceProbe ? !!pieceProbe.audio : true;
  };
  const coTiengTrongNhom = pieces.some((piece, index) => {
    if ((piece.addIns?.music ?? []).some((track) => !!track.path)) return true;
    // Tiếng B-roll (HM-FC-27) là tiếng CỦA MẢNH như nhạc — kể cả khi tiếng gốc bị tắt.
    if ((piece.addIns?.videos ?? []).some(tiengBrollDungDuoc)) return true;
    if (piece.addIns?.muteSource) return false;
    return coTiengCuaManh(index);
  });

  /*
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * NHÓM MỘT NGUỒN CŨNG LỆCH ĐƯỢC — KHỔ MẪU TIẾNG, KHÔNG PHẢI KHỔ HÌNH (mũi G, 12/09)
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * `mustPrecise` ở trên ép cả nhóm nén lại, và trước hôm nay người ta đọc câu ấy là «thế thì
   * các mảnh đồng nhất rồi». KHÔNG. `precise` chỉ nói về BỘ NÉN. Mảnh nào có hiệu ứng tiếng
   * (khử ồn · fade tiếng · âm lượng · tốc độ) hoặc có nhạc thì đi qua filtergraph và kết ở
   * `aformat` ⇒ 48 kHz stereo; mảnh trơn cùng nhóm đi `-map 0:a:0?` ⇒ giữ khổ mẫu của máy quay.
   *
   * ĐO 12/09 (sidecar thật, nguồn aac 44 100 Hz, một mảnh `khuOn`, một mảnh trơn):
   *   · `concat -c copy` ⇒ **mã thoát 0**, stderr chỉ có dòng `-stats`, KHÔNG một chữ cảnh báo;
   *   · file nối: hình 6,000 s · tiếng 48 000 Hz dài 5,534 s ⇒ **lệch 0,466 s**, tiếng chạy
   *     nhanh 48000/44100 = **1,0884 lần** từ mối nối trở đi;
   *   · ĐỐI CHỨNG DƯƠNG (hai mảnh CÙNG 48 kHz): lệch 0,021 s — tức bàn đo không mù.
   * `-loglevel error` của `buildConcatArgs` nuốt sạch `Non-monotonic DTS` mà `warning` in ra.
   *
   * Cửa chỉ mở khi các mảnh KHÔNG CÙNG một hạng khổ mẫu. Nhóm đồng nhất (mọi mảnh trơn, hoặc
   * mọi mảnh có hiệu ứng) giữ `null` ⇒ argv KHÔNG nhích một byte — đó là phép nghiệm thu.
   */
  const hangKhoTieng = new Set(
    pieces.map((piece, index) => khoTiengCuaManh(piece.addIns, coTiengCuaManh(index))),
  );
  const lechKhoTieng = hangKhoTieng.size > 1;

  /* BẢN DỌC (HM-AI-22): mảnh ngang đổi khung TRƯỚC khối chuẩn hoá (engine/banDoc.ts), nên khổ
     chung của nhóm là khổ DỌC của nguồn đầu — tính bằng CÙNG `khoBanDoc` với mắt lọc, không chép công thức.
     Tắt hay nguồn đầu dọc ⇒ `null` ⇒ khổ nguồn đầu như cũ (argv trùng từng byte). */
  const khoDoc = khoBanDoc(settings.banDoc, firstVideo?.width, firstVideo?.height);

  const normaliseForConcat: ConcatNormalisation | null =
    inputCount > 1 || coChuyenCanh
      ? {
          width: khoDoc?.w ?? firstVideo?.width ?? 1920,
          height: khoDoc?.h ?? firstVideo?.height ?? 1080,
          fps: firstVideo?.fps ?? 30,
          withAudio: coTiengTrongNhom,
          /* NỀN MỜ (HM-FC-14) chỉ khi nhóm NHIỀU nguồn: nhóm một nguồn (vào đây chỉ vì chuyển
             cảnh) mọi mảnh cùng khổ, không có phần trống nào để lấp. Tắt ⇒ không có khoá này. */
          ...(inputCount > 1 && settings.nenKhacTiLe === 'mo' ? { nenMo: true } : {}),
        }
      : lechKhoTieng
        ? {
            // Nhánh hình không được đụng tới — ba số này chỉ để lấp hình dạng, `chiTieng` chặn
            // chúng khỏi mọi cửa bên hình (xem `planAddIns`/`encodeArgs`).
            width: firstVideo?.width ?? 1920,
            height: firstVideo?.height ?? 1080,
            fps: firstVideo?.fps ?? 30,
            withAudio: coTiengTrongNhom,
            chiTieng: true,
          }
        : null;

  const ext = (task.outputName.match(/\.[A-Za-z0-9]+$/) ?? ['.mp4'])[0];
  const safeId = task.id.replace(/[^A-Za-z0-9_-]/g, '_');

  const manh: ManhCanCat[] = pieces.map((piece, i) => {
    const fileName = `${safeId}-${String(i).padStart(3, '0')}${ext}`;
    const duong = ghepDuong(stageDir, fileName, sep);
    const request = {
      // Mũi M: mảnh nào nguồn nấy, probe nấy — cùng fallback với task thường.
      inputPath: piece.inputPath ?? sourcePath,
      outputPath: duong,
      start: piece.start,
      end: piece.end,
      mode: mustPrecise ? ('precise' as const) : piece.mode,
      settings: stagedSettings,
      probe: piece.probe !== undefined ? piece.probe : probe,
      addIns: piece.addIns,
      normaliseForConcat,
      hwEncoder: hwEncoder ?? null,
    };
    return {
      index: i,
      fileName,
      outputPath: duong,
      args: buildCutArgs(request),
      encodePhanMem: reencodesInSoftware(request),
      // FC-1: độ dài RA của mảnh — đoạn nguồn chia rate (+ giữ khung, HM-FC-07); xfade Σ − Σd đọc con số này.
      doDaiGiay: doDaiRaCuaManh(piece),
    };
  });

  /*
   * ── PHA 1b · MỐI NỐI CHUYỂN CẢNH (04/09) ──────────────────────────────────────────────────
   * Đi trái→phải, giữ một «đầu hiện tại»: mảnh trơn, hoặc file nối đang lớn dần. Gặp chuyển cảnh
   * ở mảnh i thì nối đầu hiện tại với mảnh i+1 ra một file mới và đầu hiện tại thành file ấy;
   * không gặp thì đầu hiện tại xuống danh sách concat và bắt đầu lại từ mảnh kế. Nhờ vậy chuỗi
   * A~B~C ra MỘT file (hai lệnh, lệnh hai đọc file lệnh một) và concat chỉ còn thấy các khối.
   */
  const manhNoi: ManhNoi[] = [];
  const khoiConcat: Array<{ fileName: string; outputPath: string }> = [];
  let dau: { fileName: string; outputPath: string; doDai: number } | null = null;
  manh.forEach((m, i) => {
    const hienTai = dau ?? { fileName: m.fileName, outputPath: m.outputPath, doDai: m.doDaiGiay };
    const cc = chuyenCanhDungDuoc(pieces, i);
    if (cc && normaliseForConcat) {
      const ke = manh[i + 1];
      const fileName = `${safeId}-x${String(i).padStart(3, '0')}${ext}`;
      const outputPath = ghepDuong(stageDir, fileName, sep);
      const doDai = hienTai.doDai + ke.doDaiGiay - cc.giay;
      manhNoi.push({
        index: i,
        fileName,
        outputPath,
        args: buildXfadeArgs({
          a: hienTai.outputPath,
          b: ke.outputPath,
          kieu: cc.kieu,
          d: cc.giay,
          lenA: hienTai.doDai,
          outputPath,
          withAudio: normaliseForConcat.withAudio,
          settings: stagedSettings,
          hwEncoder: hwEncoder ?? null,
          normalise: normaliseForConcat,
        }),
        encodePhanMem: nenBangPhanMem(stagedSettings, hwEncoder),
        doDaiGiay: doDai,
        chuyenCanh: cc,
      });
      dau = { fileName, outputPath, doDai };
    } else {
      khoiConcat.push({ fileName: hienTai.fileName, outputPath: hienTai.outputPath });
      dau = null;
    }
  });

  const beds = task.bedMix ?? [];

  /* Có tiếng gốc trong file ĐÃ NỐI không — `coTiengGoc` (thuần, core/bedNhom.ts) trả lời, và lý
     do đầy đủ nằm ở docstring của nó. Ở đây không có luật nào, chỉ có lời gọi. */
  const coTieng = coTiengGoc(pieces, probe);

  /* CHUẨN ÂM LƯỢNG CẢ BĂNG (mũi F5) — chỉ nhóm gộp mới có «cả băng» để chuẩn, và chỉ khi có một
     mẫu âm nào đó để cân: nhóm dựng từ nguồn câm, tắt tiếng, và không nhạc nền thì lượt đo sẽ đo
     một sự im lặng. `buildDoAmLuongArgs` ném đúng câu ấy nếu bị gọi; ở đây chặn trước. */
  const coAmDeCan = beds.length > 0 || (coTieng && task.bedMuteSource !== true);
  const chuanAm = settings.chuanAmLuong && coAmDeCan ? { muc: settings.mucAmLuong } : null;

  const tenFileNoi = `${safeId}-noi${ext}`;
  /* File nối trung gian cần cho CẢ HAI lượt cuối: trộn nhạc, và (từ 31/08) chuẩn âm lượng. Ghi
     thẳng ra file cuối rồi đọc-ghi đè lên chính nó là file ra hỏng — xem chú thích thì (3). */
  const canLuotCuoi = beds.length > 0 || chuanAm !== null;
  const duongNoi = canLuotCuoi ? ghepDuong(stageDir, tenFileNoi, sep) : null;

  const ngoTronCuoi: NgoTronCuoi | null =
    duongNoi === null
      ? null
      : {
          inputPath: duongNoi,
          outputPath,
          beds,
          muteSource: task.bedMuteSource === true,
          hasSourceAudio: coTieng,
          // `doDuoc` VẮNG một cách cố ý: chưa ai đo cả. `buildBedMixArgs` đọc chỗ vắng ấy là
          // «không cắm loudnorm», nên `argvTronNhac` dưới đây là bản KHÔNG chuẩn âm — đúng thứ
          // đường script và đường lui cần. Số đo chỉ vào qua `argvTronNhacDaCan`.
          chuanAm,
          // `outputPath` ở đây là THƯ MỤC XUẤT ⇒ theo đúng công tắc của người dùng (AUD-001).
          ghiDe: settings.overwrite,
        };

  const argvTronNhac = ngoTronCuoi === null ? null : buildBedMixArgs(ngoTronCuoi);
  const argvDoAmLuong =
    ngoTronCuoi === null || chuanAm === null ? null : buildDoAmLuongArgs(ngoTronCuoi);

  const tenFileDanhSach = `${safeId}-concat.txt`;

  return {
    mustPrecise,
    ext,
    safeId,
    manh,
    manhNoi,
    duongManh: khoiConcat.map((k) => k.outputPath),
    tenFileDanhSach,
    dongDanhSach: khoiConcat.map((k) => `file '${k.fileName}'`),
    duongNoi,
    ghiDe: settings.overwrite,
    argvTronNhac,
    argvDoAmLuong,
    ngoTronCuoi,
    fileTam: [
      ...manh.map((m) => m.outputPath),
      ...manhNoi.map((n) => n.outputPath),
      ghepDuong(stageDir, tenFileDanhSach, sep),
      ...(duongNoi ? [duongNoi] : []),
    ],
    // Σ mảnh − Σ d: mỗi mối nối nuốt đúng `d` giây (xem `tongGiayChuyenCanh`).
    tongGiay: manh.reduce((tong, m) => tong + m.doDaiGiay, 0) - manhNoi.reduce((t, n) => t + n.chuyenCanh.giay, 0),
  };
}

/**
 * argv của THÌ 2 — nối các mảnh.
 *
 * Tách khỏi `duToanNhomGop` vì `listPath` của đường app do Rust phát (`stage_concat_list`, có
 * bộ đếm riêng) và chỉ biết được SAU khi các mảnh đã cắt xong; đường script thì tự đặt tên
 * (`tenFileDanhSach`) và biết ngay. Một dòng, nhưng là một dòng mà hai đường phải giống nhau:
 * đích của nó là file NỐI khi có nhạc và file RA khi không, và chọn nhầm là trộn đè lên chính
 * file đang đọc.
 */
/**
 * argv của LƯỢT GHI khi đã có số đo — nửa sau của chuẩn âm lượng hai lượt (mũi F5).
 *
 * Tách khỏi `duToanNhomGop` vì cùng một lẽ với `argvNoiNhom`: số đo chỉ biết được SAU khi lượt 1
 * chạy xong, mà `duToanNhomGop` là hàm THUẦN — nó không được phép chạy ffmpeg.
 *
 * Dựng lại từ ĐÚNG `ngoTronCuoi` mà lượt đo đã dùng, nên hai lượt không thể lệch đồ thị lọc.
 * Nếu chúng lệch thì số đo nói về một băng và hệ số nắn áp lên một băng khác — và không exit
 * code nào tố giác.
 */
export function argvTronNhacDaCan(
  keHoach: Pick<KeHoachNhomGop, 'ngoTronCuoi'>,
  soDo: SoDoAmLuong,
): string[] {
  const ngo = keHoach.ngoTronCuoi;
  if (!ngo?.chuanAm) throw new Error('argvTronNhacDaCan called on a plan with no loudness pass.');
  return buildBedMixArgs({ ...ngo, chuanAm: { muc: ngo.chuanAm.muc, doDuoc: soDo } });
}

export function argvNoiNhom(
  keHoach: Pick<KeHoachNhomGop, 'duongNoi'> & Partial<Pick<KeHoachNhomGop, 'ghiDe'>>,
  listPath: string,
  outputPath: string,
): string[] {
  /* HAI LOẠI ĐÍCH, HAI CHÍNH SÁCH (ASTRA-AUD-001, 06/09) — và đây là chỗ DUY NHẤT phân biệt được
     chúng: `duongNoi !== null` ⇒ ghi vào SÂN TẠM (luôn `-y`, retry hạ bậc phải đè được mảnh cũ);
     `null` ⇒ concat ghi THẲNG ra file giao người dùng ⇒ theo công tắc Overwrite. `ghiDe` vắng =
     `true`: người gọi cũ (gate cũ) giữ nguyên argv, `duToanNhomGop` thì luôn điền. */
  const raSanTam = keHoach.duongNoi !== null;
  return buildConcatArgs(listPath, keHoach.duongNoi ?? outputPath, raSanTam ? true : keHoach.ghiDe ?? true);
}
