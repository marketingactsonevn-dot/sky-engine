/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * TÁCH TIẾNG THÀNH MỘT TÀI SẢN RIÊNG — luật dựng lệnh (mũi TÁCH-THẬT, 05/09/2026)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Đại ca, nguyên văn: «vấn đề nằm ở việc ĐƯỜNG TIẾNG và ĐƯỜNG HÌNH cần TÁCH RA RIÊNG và TINH
 * CHỈNH RIÊNG, như tất cả những app edit đang có mặt trên thị trường» — và «nghiên cứu các app
 * xịn […] xem kiến trúc và hiểu cách người ta làm, sau đó copy vào app của mình».
 *
 * ═══ ĐÃ ĐI XEM. BỐN APP DỰNG PHIM, VÀ CHÚNG KHÔNG LÀM GIỐNG NHAU ══════════════════════════════
 *   · Shotcut/MLT — «Detach Audio» KHÔNG đẻ file nào. Nó dựng HAI producer trên CÙNG file rồi
 *     tắt chéo: producer hình đặt `astream=-1, audio_index=-1`, producer tiếng đặt `vstream=-1,
 *     video_index=-1`. Rẻ nhất có thể, vì MLT có decoder riêng biết bỏ hẳn luồng hình.
 *   · Kdenlive/MLT — «Split Audio» trên timeline cũng vậy (cùng bin producer). Một file THẬT chỉ
 *     ra đời ở việc RIÊNG «Extract Audio» (→ `.wav` vào bin), còn `proxy clip` là bản transcode
 *     cả AV để dựng cho nhẹ, và render thì đổi lại về file gốc.
 *   · OpenShot — «Separate Audio» đẻ thêm Clip trỏ vào cùng nguồn, `FFmpegReader` đọc file gốc.
 *   · **Olive** — không có «detach», mà CONFORM: mọi luồng tiếng được ghi sẵn ra cache PCM phẳng
 *     (`ConformAudioInternal` → `PlanarFileDevice`, tên `<id>-<stream>.<sr>.<fmt>.<layout>.<ch>.pcm`)
 *     và **đường phát thử KHÔNG BAO GIỜ đọc container gốc nữa** — nó đọc cache ấy.
 *
 * ═══ VÌ SAO TA PHẢI THEO OLIVE, KHÔNG THEO SHOTCUT ════════════════════════════════════════════
 * Cách Shotcut/Kdenlive/OpenShot làm là ĐÚNG NHẤT — nếu ta có decoder của họ. Ta thì không: khung
 * xem thử của app này là WKWebView, và «producer tiếng» của nó là một thẻ `<audio src=…>`. Một
 * `<audio>` KHÔNG có `video_index=-1`; đưa nó cái container gốc thì nó phải mở và tua trong ĐÚNG
 * file ấy — file của Đại ca là **551 MB · 2160×3840 · 28,5 Mb/s** qua giao thức `asset://`. Đó là
 * lý do bản cũ (bed trỏ thẳng vào `videoUrl`) phải cắm `preload="metadata"` kẻo «đọc 6,5 GB
 * ahead», và là lý do mọi lớp vá đo được sau đó tồn tại.
 *
 * Nói cách khác: ta KHÔNG có cái decoder làm cho lối Shotcut rẻ, nên ta trả cái giá Olive trả —
 * một bản trích riêng — và nhận đúng thứ Olive nhận: đường phát thử đọc một file nhỏ, không đụng
 * một byte hình nào. Khác Olive đúng một chỗ, và cố ý: Olive conform ra PCM phẳng (sample-accurate
 * cho scrub, đổi lại là cái stall «Audio Conforming» người dùng Olive phàn nàn suốt). Ta chỉ cần
 * ±40 ms (`AUDIO_SETTLE_SEC` của `VideoPlayer`), nên ta **`-c:a copy`** — không giải mã lại một
 * mẫu nào. ĐO TRÊN CHÍNH FILE CỦA ĐẠI CA: 551 MB → **3,93 MB trong 0,36 giây**.
 *
 * ═══ VÀ ĐƯỜNG RENDER KHÔNG ĐỔI MỘT CHỮ ═══════════════════════════════════════════════════════
 * Đây là chỗ Kdenlive dạy: proxy chỉ để DỰNG, lúc render thì đổi về file gốc. Ở ta điều đó rơi
 * đúng vào ranh giới hai trường đã có của `MusicTrack`:
 *   · `audioUrl`  — thứ thẻ `<audio>` phát  ⇒ TRỎ VÀO BẢN TRÍCH.
 *   · `sourcePath` — thứ exporter `-i` và thứ con dấu clip băm ⇒ **Ở NGUYÊN FILE GỐC**.
 * Nhờ đó `musicSteps`/`mediaExportService` không biết chuyện gì vừa xảy ra, `check:cut:condau`
 * không nhúc nhích, và `laTiengTachRa` (nhận diện dải tiếng qua `sourcePath`) vẫn đúng.
 */

/** Đuôi file bản trích. `.m4a` vì `-c:a copy` của AAC (99% băng máy quay) vào thẳng được. */
export const DUOI_TIENG = 'm4a';

/**
 * Codec này có `-c:a copy` vào `.m4a` được không.
 *
 * Hỏi TRƯỚC bằng `probe.audio.codecName` chứ không «thử rồi bắt lỗi»: một lượt ffmpeg hỏng là
 * một tiến trình con, vài trăm ms, và một dòng đỏ trong log mà không ai đọc. Danh sách này là
 * đúng những gì container MP4/M4A chở được — thiếu tên nào thì rơi về nhánh mã hoá lại, tức
 * chậm hơn chứ không sai.
 *
 * `undefined` (chưa probe, hoặc bản web không có ffprobe) ⇒ **false**: mã hoá lại luôn chạy được,
 * còn `copy` thì có thể chết. Đoán về phía an toàn.
 */
export function coTheSaoChep(codecName: string | undefined | null): boolean {
  if (!codecName) return false;
  return ['aac', 'alac', 'mp3', 'ac3', 'eac3'].includes(codecName.toLowerCase());
}

/**
 * ARGV CỦA LƯỢT TRÍCH — dựng Ở ĐÂY, không dựng bên Rust.
 *
 * Cùng nếp `buildCutArgs` / `buildTachWavArgs`: một chỗ duy nhất biết cách dựng lệnh, và chỗ ấy
 * nằm bên TS để gate chạy được dưới Node mà không cần mở app. Rust chỉ lo tiến trình con, tiến
 * độ và huỷ — lượt này đi qua ĐÚNG lệnh `run_cut` đã có, không đẻ lệnh Rust thứ hai.
 *
 * ═══ TỪNG CỜ, VÀ VÌ SAO ══════════════════════════════════════════════════════════════════════
 * `-vn -sn -dn` — bỏ hình, phụ đề, dữ liệu ngay từ đầu ống. Không có `-vn` thì ffmpeg giải mã cả
 *     luồng 28,5 Mb/s để rồi vứt đi (cùng bài học `buildTachWavArgs` đã ghi).
 * `-map 0:a:0` — LUỒNG TIẾNG THỨ NHẤT, chỉ định thẳng. Băng nhiều luồng tiếng (camera + mic rời)
 *     mà để ffmpeg tự chọn là ngày nào đó bản trích ra một luồng khác luồng người dựng đang nghe.
 * `-c:a copy` — không giải mã lại một mẫu nào. Cái giá: mép cắt chỉ chính xác tới khung AAC
 *     (~23 ms ở 44,1 kHz) — nhưng ta KHÔNG cắt gì cả (xem dưới), nên cái giá ấy không tồn tại.
 * `-movflags +faststart` — dời `moov` lên đầu. Trên một file 3,9 MB nó tốn vài mili giây, và nó
 *     mua đúng thứ đang thiếu: `preload="metadata"` đọc xong metadata ở byte đầu tiên chứ không
 *     phải sau một cú seek tới cuối file.
 *
 * ═══ KHÔNG `-ss`, KHÔNG `-t` — TRÍCH TRỌN LUỒNG TIẾNG, VÀ ĐÂY LÀ QUYẾT ĐỊNH LỚN NHẤT ═════════
 * Cắt đúng cửa sổ của clip thì file còn nhỏ hơn nữa — và mọi con số của bed sẽ SAI. `mocNhac`
 * tính «giây này đọc tới đâu» bằng `sourceOffsetSec + (t − startTime)`, tức toạ độ TRONG FILE
 * NGUỒN; `sourceDurationSec` là trần của cú tỉa phải; `musicSteps` của exporter dùng CÙNG hệ ấy
 * trên file gốc. Trích trọn ⇒ bản trích **cùng một hệ toạ độ** với file gốc ⇒ không một công
 * thức nào phải học thêm một số hạng, và người dựng kéo dải tiếng ra ngoài cửa sổ clip cũ vẫn
 * nghe được (thứ mà một bản cắt sẵn sẽ trả về im lặng).
 *
 * MỐC ĐẦU LUỒNG ĐI THEO — ĐÃ ĐO, KHÔNG SUY. Băng máy quay hay có edit list (`start_time` khác 0;
 * xem `ProbeResult.startTimeSec`), và nếu ffmpeg dồn nó về 0 thì mọi bed lệch đúng bằng chừng ấy.
 * Đo 05/09 với sidecar của kho: nguồn dựng có `audio start_time = 0,226009` ⇒ bản trích
 * `-c:a copy` ra ĐÚNG `0,226009` (ffmpeg ghi edit list sang file mới). Không cần `-copyts`.
 */
export function buildTachTiengArgs(req: {
  inputPath: string;
  outputPath: string;
  /** `coTheSaoChep(probe.audio?.codecName)`. False ⇒ mã hoá lại AAC 192k. */
  saoChep: boolean;
}): string[] {
  const args = ['-hide_banner', '-y', '-i', req.inputPath, '-vn', '-sn', '-dn', '-map', '0:a:0'];
  if (req.saoChep) {
    args.push('-c:a', 'copy');
  } else {
    /* 192k stereo là bản trích để NGHE THỬ, không phải bản giao khách — file giao khách lấy
       tiếng từ nguồn gốc qua `musicSteps`, không bao giờ đi qua đây. */
    args.push('-c:a', 'aac', '-b:a', '192k');
  }
  args.push('-movflags', '+faststart', req.outputPath);
  return args;
}

/**
 * Tên file bản trích trong sân tạm — MỘT bed một file, khoá bằng id của bed.
 *
 * Id của bed (`music-…`, `newId`) chỉ có chữ-số-gạch, nên tên ra luôn an toàn cho mọi đường ffmpeg
 * và cho phép `discard_staged_tieng` xoá đúng cái của mình. Không nhét `title` vào: title mang
 * nhãn clip do người dựng đặt, tức có dấu tiếng Việt và dấu cách.
 */
export function tenFileTieng(musicId: string): string {
  return `${musicId.replace(/[^A-Za-z0-9_-]/g, '')}.${DUOI_TIENG}`;
}
