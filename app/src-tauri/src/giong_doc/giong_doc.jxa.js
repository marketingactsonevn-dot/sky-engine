/*
 * GIỌNG ĐỌC TIẾNG VIỆT BẰNG GIỌNG CỦA MÁY MAC (HM-AI-21) — chạy bằng `/usr/bin/osascript -l JavaScript`.
 *
 * Rust (`giong_doc.rs`) nhúng file này bằng `include_str!` và đưa nó cho osascript qua `-e`; gate
 * `check:tts:vi` và bàn đo chạy CHÍNH file này — một kịch bản cho app, gate và bàn đo.
 *
 * VÌ SAO AVSpeechSynthesizer CHỨ KHÔNG PHẢI `/usr/bin/say`:
 *   · `say` chỉ thấy giọng NSSpeechSynthesizer (Linh bản gọn). Giọng neural «nâng cao» tiếng Việt
 *     (`com.apple.ttsbundle.gryphon-neural_vi-VN-*`) chỉ AVSpeechSynthesizer đọc được — đo 24/09:
 *     `say -v "Voice 1"` ra file TRÙNG md5 với giọng mặc định của máy.
 *   · `say -v <tên lạ>` KHÔNG báo lỗi: mã thoát 0 và đọc bằng giọng mặc định (đo 24/09, md5 trùng).
 *     Ở đây giọng lạ là mã thoát 2 và KHÔNG có file — một lời đọc sai giọng im lặng là lỗi khó thấy nhất.
 *
 * Hai chế độ (đối số đầu):
 *   danh-sach                     → stdout: JSON { giong: [{ id, ten, ngonNgu, chatLuong }], tocDoChuan }
 *   tao <id giọng> <tốc độ> <đích> → đọc lời từ STDIN (UTF-8), ghi WAV PCM 24-bit mono ở tần số gốc của
 *                                    giọng vào <đích>; stdout: JSON { khung, tanSo }.
 * Mã thoát: 2 giọng không có · 3 không ra khung âm nào · 4 không ghi được file · 5 lời rỗng · 64 sai đối số.
 * Lời đi qua STDIN chứ không qua argv: một lời mở đầu bằng «-» sẽ bị osascript đọc thành tuỳ chọn.
 */
ObjC.import('AVFAudio');
ObjC.import('Foundation');
ObjC.import('stdlib');

function bao(ma, cau) {
  console.log(cau); // osascript đưa console.log ra STDERR — Rust đọc nó làm lý do
  $.exit(ma);
}

function docStdin() {
  const d = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
  const s = $.NSString.alloc.initWithDataEncoding(d, $.NSUTF8StringEncoding);
  return s.isNil() ? '' : ObjC.unwrap(s);
}

function danhSach() {
  const ra = [];
  const vs = $.AVSpeechSynthesisVoice.speechVoices;
  for (let i = 0; i < vs.count; i++) {
    const v = vs.objectAtIndex(i);
    const ngonNgu = ObjC.unwrap(v.language);
    if (!ngonNgu.startsWith('vi')) continue;
    ra.push({ id: ObjC.unwrap(v.identifier), ten: ObjC.unwrap(v.name), ngonNgu, chatLuong: Number(v.quality) });
  }
  return JSON.stringify({ giong: ra, tocDoChuan: Number($.AVSpeechUtteranceDefaultSpeechRate) });
}

function tao(id, tocDo, dich) {
  const giong = $.AVSpeechSynthesisVoice.voiceWithIdentifier(id);
  if (!giong || giong.isNil()) bao(2, 'khong-co-giong: ' + id);
  const loi = docStdin();
  if (loi.trim().length === 0) bao(5, 'loi-rong');

  const u = $.AVSpeechUtterance.speechUtteranceWithString(loi);
  u.voice = giong;
  // Tốc độ là HỆ SỐ nhân tốc độ chuẩn của máy (0,5 trên thang 0…1) — Rust đã kẹp nó.
  const chuan = Number($.AVSpeechUtteranceDefaultSpeechRate);
  u.rate = Math.min(1, Math.max(0, chuan * tocDo));

  const may = $.AVSpeechSynthesizer.alloc.init;
  let file = null;
  let khung = 0;
  let tanSo = 0;
  let xong = false;
  let hong = '';
  may.writeUtteranceToBufferCallback(u, function (buf) {
    if (xong) return;
    try {
      const n = Number(buf.frameLength);
      // Bộ đệm RỖNG là tín hiệu «hết» của AVSpeechSynthesizer.
      if (n === 0) { xong = true; return; }
      if (file === null) {
        const dang = buf.format;
        tanSo = Number(dang.sampleRate);
        const caiDat = $.NSMutableDictionary.alloc.init;
        caiDat.setObjectForKey($(1819304813), $('AVFormatIDKey')); // kAudioFormatLinearPCM
        caiDat.setObjectForKey($(tanSo), $('AVSampleRateKey'));
        caiDat.setObjectForKey($(Number(dang.channelCount)), $('AVNumberOfChannelsKey'));
        caiDat.setObjectForKey($(24), $('AVLinearPCMBitDepthKey'));
        caiDat.setObjectForKey($(false), $('AVLinearPCMIsFloatKey'));
        caiDat.setObjectForKey($(false), $('AVLinearPCMIsBigEndianKey'));
        const loiMo = $();
        file = $.AVAudioFile.alloc.initForWritingSettingsCommonFormatInterleavedError(
          $.NSURL.fileURLWithPath(dich), caiDat, dang.commonFormat, dang.isInterleaved, loiMo);
        if (!file || file.isNil()) { hong = 'mo-file'; xong = true; return; }
      }
      const loiGhi = $();
      if (!file.writeFromBufferError(buf, loiGhi)) { hong = 'ghi-file'; xong = true; return; }
      khung += n;
    } catch (e) {
      hong = String(e);
      xong = true;
    }
  });

  // Lời gọi lại về trên vòng lặp của luồng này — không quay vòng lặp thì không khung nào tới.
  // Không có hạn giờ ở đây: Huỷ là việc của Rust (giết nhóm tiến trình).
  while (!xong) {
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.05));
  }
  // ĐÓNG TƯỜNG MINH: JXA không nhả đối tượng ObjC khi gán null, nên không `close` thì phần đầu WAV giữ cỡ 0
  // (đo 24/09: RIFF = 4 088, data = 0 — ffmpeg vẫn đọc tới EOF nên trông như đúng, trình phát khác thì không).
  // `close` có từ macOS 15; máy cũ hơn (app hỗ trợ từ 13.3) thì Rust vá phần đầu sau khi con thoát.
  // `file` hỏng mở là một nil BỌC (truthy trong JS) — hỏi `isNil()` trước khi gửi thông điệp.
  if (file && !file.isNil() && file.respondsToSelector('close')) file.close;
  file = null;
  if (hong) bao(4, 'khong-ghi-duoc: ' + hong);
  if (khung === 0) bao(3, 'khong-co-khung');
  return JSON.stringify({ khung, tanSo });
}

function run(argv) {
  if (argv[0] === 'danh-sach' && argv.length === 1) return danhSach();
  if (argv[0] === 'tao' && argv.length === 4) {
    const tocDo = Number(argv[2]);
    if (!Number.isFinite(tocDo)) bao(64, 'toc-do');
    return tao(argv[1], tocDo, argv[3]);
  }
  bao(64, 'doi-so');
}
