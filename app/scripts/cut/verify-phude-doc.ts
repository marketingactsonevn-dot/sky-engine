/**
 * GATE `check:cut:phude:doc` — ĐỌC `.srt` do whisper đẻ ra: cắt BOM, lọc rác, giữ nguyên dấu.
 *
 * BA LỖ ĐƯỢC BỊT, và cả ba đều là lỗi IM LẶNG — không có gate thì không ai thấy cho tới khi băng
 * đã ở tay khách:
 *
 *   1. **BOM nuốt cue đầu.** whisper ghi UTF-8 không BOM, nhưng Đại ca mở file bằng một app ngoài
 *      rồi lưu lại thì app ấy có thể thêm BOM. Khi ấy dòng `1` thành `﻿1`, không còn khớp mẫu số
 *      thứ tự, và bộ đọc ngây thơ nuốt trọn cue ĐẦU TIÊN. Mất một câu, không một thông báo.
 *   2. **Cue RỖNG lọt vào file nung.** `-ml 42 -sow -osrt` của whisper đẻ ra cue rỗng dài 0 giây;
 *      libass vẽ chúng nhấp nháy đúng một khung — trên băng đã giao khách.
 *      📌 31/08 (F16) HỢP ĐỒNG NÀY HẸP LẠI, xem khối A: chỉ cue RỖNG mới bị vứt. Cue CÓ CHỮ mà
 *      mốc sập thì được CHỮA mốc — vứt nó là mất trắng một câu Đại ca đã nói, và đó chính là lỗi
 *      «clip 3 khúc có voice mà chỉ ra được 1 khúc».
 *   3. **Dấu tiếng Việt hỏng.** Phụ đề mất dấu là phụ đề vô dụng, và nó hỏng ở chỗ không ai nhìn:
 *      giữa file `.srt` và file `.ass`.
 *
 *   4. **Nghe sai ngôn ngữ, hoặc lỡ bật chế độ DỊCH.** Khối R — thêm 31/08 (F16). Cả hai đều
 *      không đỏ ở đâu cả: whisper chỉ lặng lẽ trả ra chữ không phải tiếng nào.
 *
 *   5. **ẢO GIÁC trên băng không lời.** Khối H — thêm 04/09. Đại ca báo: clip chỉ có nhạc không
 *      lời mà bảng hiện 8 dòng «Hãy subscribe cho kênh Ghiền Mì Gõ / không bỏ lỡ những video hấp
 *      dẫn». Đo lại trên máy này: im lặng số, nhạc tổng hợp và Clip 01 của Đại ca đều ra đúng hai
 *      câu ấy, xác suất token 0,89–1,00 — model TỰ TIN, nên không cờ ngưỡng nào của whisper-cli
 *      cứu được (thử -lpt/-nth/-nf/-mc 0: không bớt một cue). Ba lớp: cờ + VAD mở sẵn
 *      (`buildNgheArgs`), đo năng lượng trước khi nghe (`imLangHoanToan`), lọc sau (`locAoGiac`).
 *
 * PHÉP NGHỊCH (đã chạy thật 31/08, phải đỏ được): tắt `vaMocSap` ⇒ 4 phép khối A2 PHẢI đỏ. Bỏ
 * dòng `if (!chu) continue` ⇒ phép nghịch «cue RỖNG vẫn bị vứt» PHẢI đỏ. Tắt `catBom` ⇒ phép BOM
 * PHẢI đỏ. Thêm `-tr` vào `buildNgheArgs` ⇒ 4 phép khối R PHẢI đỏ. Bỏ cờ `-l` ⇒ 5 phép R đỏ.
 * Rỗng hoá `CAU_AO_GIAC` ⇒ phép «8 cue ảnh Đại ca ⇒ 0» của khối H PHẢI đỏ (lặp mới ≥ 3 nhưng
 * fixture chỉ 4+4 — luật lặp bắt được, luật câu mẫu phải là lớp đầu). Đổi `SO_LAN_LAP_AO_GIAC`
 * thành 2 ⇒ phép «câu thật lặp 2 lần ⇒ giữ» PHẢI đỏ.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  catBom,
  docSrt,
  vietSrt,
  thayTatCa,
  nhacTenRieng,
  buildNgheArgs,
  buildDoNangLuongArgs,
  docNangLuong,
  imLangHoanToan,
  locAoGiac,
  docTinCayJson,
  chuanHoaChu,
  CAU_AO_GIAC,
  NGUONG_NGHE,
  SAN_IM_LANG_DB,
  SAN_TIN_CAY,
  SO_LAN_LAP_AO_GIAC,
  THONG_BAO_BO_AO_GIAC,
  THONG_BAO_KHONG_LOI_NOI,
  MODEL_NGHE,
  NGON_NGU_NGHE,
  NGON_NGU_MAC_DINH,
} from '../../src/cut/services/phuDeService';
import { VI_MANH_CUT } from '../../src/lib/i18n.cut';

const HERE = dirname(fileURLToPath(import.meta.url));
let passed = 0;
let failed = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label} — ${detail}`);
  }
}

console.log('─── A · Đọc .srt bẩn: BOM + hai loại rác + dấu tiếng Việt');
{
  const raw = readFileSync(join(HERE, 'fixtures', 'phude-rac.srt'), 'utf8');
  check('fixture THẬT SỰ có BOM (nếu không thì phép BOM dưới đây vô nghĩa)', raw.charCodeAt(0) === 0xfeff, `ký tự đầu = U+${raw.charCodeAt(0).toString(16)}`);
  check('fixture có 6 khối cue trước khi lọc', raw.split(/\n{2,}/).filter((k) => k.includes('-->')).length === 6);

  const cues = docSrt(raw);
  /* ⚠️ This contract was changed because of a MEASUREMENT, not a preference. The old contract required
     «EXACTLY 3 cues left»: drop empty cues AND every cue shorter than 0.05 s. On a real recorded `.srt`,
     whisper produced 5 blocks and the old `docSrt` kept 4 — the swallowed line was «bình chủ sự thánh lễ
     hôn phối xin chúa chúc», a REAL sentence, lost without any message. That is the mechanism behind the
     reported bug «clip 3 khúc có voice mà chỉ ra được 1 khúc».
     The NEW contract separates two things the old one merged:
       · EMPTY cue → still DROPPED (this is the `-ml`+`-sow` junk that §5.7 describes);
       · cue WITH TEXT but collapsed timestamps → FIX the timestamps, KEEP the text.
     So the fixture changed too: two blocks that used to say «rác …» now carry real Vietnamese sentences —
     in real life they ARE sentences, and calling them junk is how the old contract allowed itself to delete them. */
  check('lọc xong còn ĐÚNG 5 cue (chỉ bỏ 1 cue RỖNG; 2 cue mốc sập được CHỮA, không bị vứt)', cues.length === 5, `còn ${cues.length}: ${cues.map((c) => c.chu).join(' | ')}`);
  check(
    'cue ĐẦU TIÊN còn nguyên — BOM đã bị cắt, không nuốt mất câu mở',
    cues[0]?.chu === 'Hôm nay chúng ta có mặt tại nhà thờ Đức Bà',
    `cue đầu = [${cues[0]?.chu}]`,
  );
  check(
    'dấu tiếng Việt nguyên vẹn (ê · ơ · ữ · ứ · đ)',
    cues[2]?.chu === 'Cha xứ Phêrô Nguyễn Văn Bình chủ sự',
    `cue 3 = [${cues[2]?.chu}]`,
  );
  check('không cue nào ngắn hơn 0,05 s sau khi lọc', cues.every((c) => c.ketThuc - c.batDau >= 0.05));
  check('không cue nào rỗng sau khi lọc', cues.every((c) => c.chu.trim().length > 0));
  check('mốc đọc đúng ra giây (00:00:02,500 → 2.5)', cues[0]?.ketThuc === 2.5, `= ${cues[0]?.ketThuc}`);
  check('catBom không đụng chuỗi KHÔNG có BOM (phép nghịch)', catBom('1\n') === '1\n');

  /* ── KHỐI A2 · CHỮA MỐC SẬP — bốn phép, và cả bốn đều là «đừng mất chữ» ────────────────── */
  check(
    'cue mốc sập 20 ms KHÔNG bị vứt — chữ còn nguyên',
    cues[1]?.chu === 'Cô dâu là Nguyễn Thị Hồng Ánh',
    `cue 2 = [${cues[1]?.chu}]`,
  );
  check(
    'cue mốc sập 0 GIÂY cũng KHÔNG bị vứt — đây đúng cảnh đã đo ở f11',
    cues[3]?.chu === 'Chú rể là Trần Minh Khoa',
    `cue 4 = [${cues[3]?.chu}]`,
  );
  check(
    'đuôi cue sập được kéo tới mốc BẮT ĐẦU của cue kế (2,52 → 5,0), không phải một số bịa',
    cues[1]?.ketThuc === 5,
    `= ${cues[1]?.ketThuc}`,
  );
  check(
    'mốc BẮT ĐẦU không bị đụng — chữa đuôi thì chỉ được đụng đuôi',
    cues[1]?.batDau === 2.5 && cues[3]?.batDau === 8,
    `${cues[1]?.batDau} · ${cues[3]?.batDau}`,
  );
  /* Cue sập mà KHÔNG có cue kế: không có mốc nào để mượn, nên nó nhận đúng sàn. 0,05 s là chớp
     mắt trên băng — nhưng nó CÒN TỒN TẠI trong bảng để Đại ca đọc thấy và sửa, còn hơn biến mất. */
  const cuoiSap = docSrt('1\n00:00:04,000 --> 00:00:04,000\nCâu cuối mốc sập\n');
  check(
    'cue sập ĐỨNG CUỐI (không có mốc nào để mượn) vẫn được giữ, nhận đúng sàn 0,05 s',
    cuoiSap.length === 1 && Math.abs(cuoiSap[0].ketThuc - 4.05) < 1e-9,
    `${cuoiSap.length} cue, đuôi = ${cuoiSap[0]?.ketThuc}`,
  );
  /* PHÉP NGHỊCH — cue RỖNG mốc sập vẫn phải bị vứt. Nếu không, phép chữa ở trên đã đi quá tay và
     mở lại đúng cái lỗ §5.7 bịt: libass vẽ một dòng TRỐNG nhấp nháy trên băng đã giao khách. */
  check(
    'phép nghịch: cue RỖNG mốc sập VẪN bị vứt (chữa mốc không được cứu cả cue rỗng)',
    docSrt('1\n00:00:04,000 --> 00:00:04,000\n   \n').length === 0,
  );
}

console.log('\n─── B · Ghi lại .srt rồi đọc lại: một vòng tròn không mất gì');
{
  const cues = docSrt(readFileSync(join(HERE, 'fixtures', 'phude-rac.srt'), 'utf8'));
  const vongHai = docSrt(vietSrt(cues));
  check('đọc → ghi → đọc cho ĐÚNG cùng số cue', vongHai.length === cues.length, `${cues.length} → ${vongHai.length}`);
  check('đọc → ghi → đọc giữ nguyên từng chữ', JSON.stringify(vongHai) === JSON.stringify(cues), `${JSON.stringify(vongHai[0])} ≠ ${JSON.stringify(cues[0])}`);
  check('file ghi ra KHÔNG có BOM (whisper cũng không ghi BOM — giữ cùng một lệ)', vietSrt(cues).charCodeAt(0) !== 0xfeff);
}

console.log('\n─── C · «Thay tất cả» — thứ Đại ca thật sự cần');
{
  // ĐO THẬT 31/08: PhoWhisper trả CHỮ THƯỜNG HẾT. Đây là lý do phép đầu tiên dưới đây tồn tại.
  const cues = [
    { batDau: 0, ketThuc: 2, chu: 'cô dâu là nguyễn thị hồng ánh' },
    { batDau: 2, ketThuc: 4, chu: 'chú rể là trần minh khoa' },
    { batDau: 4, ketThuc: 6, chu: 'cha xứ phê lô nguyễn văn bình' },
  ];

  const hoa = thayTatCa(cues, 'Nguyễn', 'Nguyễn');
  check(
    'gõ «Nguyễn» (có hoa) VẪN khớp «nguyễn» của model ⇒ 2 lần thay',
    hoa.soLanThay === 2,
    `thay ${hoa.soLanThay} lần — nếu 0 thì ô tìm đang phân biệt hoa/thường và Đại ca sẽ tưởng app hỏng`,
  );

  const chatTay = thayTatCa(cues, 'Nguyễn', 'Nguyễn', { phanBietHoaThuong: true });
  check('bật «phân biệt hoa/thường» ⇒ 0 lần thay (phép nghịch, chứng minh cờ có tác dụng)', chatTay.soLanThay === 0, `thay ${chatTay.soLanThay} lần`);

  const sua = thayTatCa(cues, 'phê lô', 'Phêrô');
  check('sửa được tên riêng nghe sai: «phê lô» → «Phêrô»', sua.cues[2].chu.includes('Phêrô') && sua.soLanThay === 1);

  const khong = thayTatCa(cues, 'không có chữ này', 'X');
  check('không khớp gì ⇒ trả về ĐÚNG mảng cũ (không sinh rác cho React)', khong.cues === cues && khong.soLanThay === 0);

  check('sổ tên riêng đẩy được vào --prompt của whisper', nhacTenRieng([{ tim: 'a', thay: 'Nguyễn Thị Hồng Ánh' }]) === 'Nguyễn Thị Hồng Ánh');

  // NGƯỠNG NGHIỆM THU CỦA PLAN: «Thay tất cả» trên 400 cue phải dưới 100 ms.
  const bonTram = Array.from({ length: 400 }, (_, i) => ({ batDau: i, ketThuc: i + 1, chu: 'cô dâu là nguyễn thị hồng ánh' }));
  const t0 = performance.now();
  const to = thayTatCa(bonTram, 'nguyễn', 'Nguyễn');
  const ms = performance.now() - t0;
  check(`«Thay tất cả» trên 400 cue dưới 100 ms (đo được ${ms.toFixed(1)} ms, thay ${to.soLanThay} chỗ)`, ms < 100 && to.soLanThay === 400, `${ms.toFixed(1)} ms`);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   KHỐI R · NGHE ĐÚNG NGÔN NGỮ, VÀ KHÔNG DỊCH (mũi F16, 31/08)

   Đại ca báo nguyên văn: «nghe và dịch chưa đúng, text nhìn kì lắm, ko ra tiếng anh cũng ko ra
   tiếng việt», kèm ảnh một clip 10 giây tiếng Việt ra đúng một dòng `ispiaŕd baiũ sky.`

   Khối này ghim BA điều mà nếu tuột thì lỗi ấy quay lại y nguyên, và cả ba đều IM LẶNG khi hỏng:
     1. Cờ `-l` phải LUÔN có mặt. whisper-cli mặc định của chính nó là `en` (`--help`), nên bỏ cờ
        đi là mọi băng cưới Việt Nam bị nghe bằng tiếng Anh — và whisper không báo lỗi, nó chỉ
        phiên âm tiếng Việt sang chữ cái tiếng Anh. Đó CHÍNH LÀ hình dạng của `ispiaŕd baiũ sky`.
     2. Cờ `-tr` KHÔNG BAO GIỜ được có mặt. Phụ đề đám cưới phải chép đúng lời nói; khách xem lại
        băng lễ của chính mình chứ không xem bản dịch.
     3. Model được ghim phải là bản có mốc thời gian DÙNG ĐƯỢC. Xem khối chú thích `MODEL_NGHE`:
        PhoWhisper-medium không trả được mốc, nên nó gộp cả clip làm một dòng — đúng câu Đại ca
        báo «clip 3 khúc có voice nhưng nó chỉ ra được 1 khúc».
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── R · Nghe đúng ngôn ngữ, và KHÔNG dịch');
{
  const args = buildNgheArgs({ wavPath: '/s/a.wav', modelPath: '/s/m.bin', outPrefix: '/s/a' });

  check('cờ `-l` CÓ MẶT (thiếu nó ⇒ whisper-cli rơi về `en`, nghe băng Việt bằng tiếng Anh)', args.includes('-l'));
  check(
    `mặc định là TIẾNG VIỆT — studio ảnh cưới Việt Nam (đang là \`${NGON_NGU_MAC_DINH}\`)`,
    args[args.indexOf('-l') + 1] === 'vi' && NGON_NGU_MAC_DINH === 'vi',
    args.join(' '),
  );
  check('KHÔNG có `-tr`/`--translate` — phụ đề phải CHÉP lời, không dịch', !args.includes('-tr') && !args.includes('--translate'), args.join(' '));

  // Ba lựa chọn của panel phải đi tới đúng cờ. `auto` là chuỗi whisper-cli hiểu, không phải chuỗi
  // của riêng app — gõ sai thành `tudoan` thì whisper nhận không ra và im lặng rơi về mặc định.
  for (const ng of NGON_NGU_NGHE) {
    const a = buildNgheArgs({ wavPath: '/s/a.wav', modelPath: '/s/m.bin', outPrefix: '/s/a', ngonNgu: ng });
    check(`chọn «${ng}» ⇒ argv mang \`-l ${ng}\``, a[a.indexOf('-l') + 1] === ng, a.join(' '));
    check(`chọn «${ng}» vẫn KHÔNG kéo theo -tr (phép nghịch cho từng lựa chọn)`, !a.includes('-tr'));
  }
  check('`auto` là chuỗi whisper-cli hiểu, không phải chuỗi tự chế', NGON_NGU_NGHE.includes('auto' as never));

  // ── Model: ghim tên · cỡ · sha256, và ghim luôn LÝ DO không quay lại PhoWhisper ──────────
  check(
    'model ghim là bản trả được MỐC THỜI GIAN (large-v3-turbo), KHÔNG phải PhoWhisper',
    MODEL_NGHE.ten === 'ggml-large-v3-turbo-q5_0.bin' && !/phowhisper/i.test(MODEL_NGHE.ten),
    MODEL_NGHE.ten,
  );
  check('sha256 ghim đủ 64 ký tự hex (thiếu là bộ kiểm tải về thành vô dụng)', /^[0-9a-f]{64}$/.test(MODEL_NGHE.sha256), MODEL_NGHE.sha256);
  check('cỡ ghim khớp số byte ĐO THẬT khi tải trọn file', MODEL_NGHE.soByte === 574041195, String(MODEL_NGHE.soByte));
  check('tên file trong url khớp tên file ghi xuống đĩa (lệch là tải xong vẫn báo «chưa có model»)', MODEL_NGHE.url.endsWith(MODEL_NGHE.ten), MODEL_NGHE.url);
  // Model NHẸ HƠN bản cũ — đây là câu trả lời cho lời dặn «đừng tự đổi nếu phải tải thêm nhiều GB».
  check('model mới NHẸ HƠN bản PhoWhisper cũ (1 533 763 076 byte) — đổi model KHÔNG bắt tải thêm', MODEL_NGHE.soByte < 1533763076, `${MODEL_NGHE.soByte} byte`);

  /* ── Panel phải THẬT SỰ có ô chọn, và phải hỏi model ĐÚNG TÊN ────────────────────────────
     Đọc mã nguồn chứ không mount: ba câu dưới đây là câu về CẤU TRÚC mã, và mount cả panel chỉ
     để đọc ba chuỗi là trả một cái giá jsdom không mua thêm gì. Khối M của `check:cut:phude:nung`
     đã chọn đúng cách này cho khối kiểu chữ. */
  const panel = readFileSync(join(HERE, '..', '..', 'src', 'cut', 'components', 'PhuDeInspector.tsx'), 'utf8');
  check('[PhuDeInspector.tsx] đọc được mã nguồn (mẫu khác rỗng)', panel.length > 2000, `${panel.length} ký tự`);
  check('panel CÓ ô chọn ngôn ngữ (`data-phu-de-ngon-ngu`)', panel.includes('data-phu-de-ngon-ngu'));
  check('ô chọn đủ BA lựa chọn vi · en · auto', ["'vi'", "'en'", "'auto'"].every((v) => panel.includes(`value: ${v}`)), panel.includes("value: 'auto'") ? 'thiếu vi hoặc en' : 'thiếu auto');
  check(
    'panel ĐỌC hằng chung `NGON_NGU_MAC_DINH`, KHÔNG chép lại chuỗi mặc định lần thứ hai',
    panel.includes('NGON_NGU_MAC_DINH'),
  );
  /* Đây là cái bẫy của chính ngày đổi model: `model_co.length > 0` nghĩa là «thư mục có file .bin
     nào đó». Máy đã tải PhoWhisper thoả câu ấy, app bỏ qua lượt tải rồi nạp một đường dẫn không
     tồn tại. Panel phải hỏi ĐÚNG TÊN file. */
  /* Bỏ chú thích TRƯỚC khi soi: khối chú thích ngay trên `coModel` CÓ TRÍCH nguyên văn dòng cũ
     để giải thích vì sao nó sai — soi cả chú thích thì phép này bắt nhầm chính lời giải thích,
     và cách «chữa» duy nhất khi ấy là xoá tài liệu. Phép thử không được ra giá như thế. */
  const panelMa = panel.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  check(
    'panel hỏi ĐÚNG TÊN model, không phải «có .bin nào đó» (`model_co.length > 0` là cái bẫy ngày đổi model)',
    panelMa.includes('=== MODEL_NGHE.ten') && !/model_co\.length/.test(panelMa),
    'còn dấu vết phép đếm cũ trong MÃ (không phải trong chú thích) của PhuDeInspector.tsx',
  );
  check(
    'ô ngôn ngữ được ghi vào băng (`ngonNgu`) để file dự án nhớ lại lượt sau',
    /ghiBang\(\{[^}]*ngonNgu[^}]*\}\)/s.test(panel) || panel.includes('cues, ngonNgu'),
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   KHỐI H · ẢO GIÁC TRÊN BĂNG KHÔNG LỜI (04/09)

   Đại ca báo nguyên văn: «tôi tải 1 video không có voice, chỉ có nhạc không lời, nhưng nó tự động
   list ra một loạt text subtitle không có trong video». Ảnh chụp: 8 dòng luân phiên «Hãy
   subscribe cho kênh Ghiền Mì Gõ» / «không bỏ lỡ những video hấp dẫn» tại 1:00 · 1:15 · 1:29 …
   Fixture `phude-ao-giac.srt` chép ĐÚNG băng ấy (mốc theo ảnh, chữ theo đầu ra thật của
   whisper-cli trên Clip 01.mp4 ngày 04/09 — có khoảng trắng đầu dòng như whisper ghi).
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── H · Ảo giác: băng 8 cue outro YouTube ⇒ 0; lời thật lặp 2 lần ⇒ giữ');
{
  /* ── H1 · Lớp [3] trên chính băng của ảnh ──────────────────────────────────────────────── */
  const raw = readFileSync(join(HERE, 'fixtures', 'phude-ao-giac.srt'), 'utf8');
  const tho = docSrt(raw);
  check('fixture có ĐÚNG 8 cue trước khi lọc (đúng ảnh Đại ca)', tho.length === 8, `${tho.length}`);
  const kq = locAoGiac(tho);
  check('8 cue ảo giác ⇒ 0 cue còn lại', kq.cues.length === 0, kq.cues.map((c) => c.chu).join(' | '));
  check('con số nói thật: soBo = 8', kq.soBo === 8, `${kq.soBo}`);
  check('cả 8 bị bỏ vì CÂU MẪU (lớp đầu), không phải vì lặp', kq.lyDo.cauMau === 8 && kq.lyDo.lap === 0, JSON.stringify(kq.lyDo));
  check('daBo giữ đủ 8 cue kèm lý do — để inspector hiện «đã bỏ»', kq.daBo.length === 8 && kq.daBo.every((d) => d.lyDo === 'cauMau'));
  check('tổng lyDo bằng soBo (mỗi cue bị bỏ vì ĐÚNG MỘT lý do)', kq.lyDo.cauMau + kq.lyDo.lap + kq.lyDo.tinCayThap === kq.soBo);

  /* ── H2 · KHÔNG bắt nhầm lời thật ──────────────────────────────────────────────────────── */
  const loiThat = [
    { batDau: 0, ketThuc: 3.08, chu: 'Hôm nay chúng ta có mặt tại nhà thờ Đức Bà.' },
    { batDau: 5.32, ketThuc: 7.24, chu: 'Cô dâu là Nguyễn Thị Hồng Ánh.' },
    { batDau: 9.5, ketThuc: 11.18, chu: 'Chú rể là Trần Minh Khoa.' },
    { batDau: 12, ketThuc: 14, chu: 'Xin Chúa chúc lành cho hai bạn trẻ.' },
    { batDau: 20, ketThuc: 22, chu: 'Xin Chúa chúc lành cho hai bạn trẻ.' }, // cha xứ nhắc lại — lặp 2 lần là lời THẬT
    { batDau: 30, ketThuc: 31, chu: 'Dạ.' },
    { batDau: 32, ketThuc: 33, chu: 'Dạ.' },
    { batDau: 34, ketThuc: 35, chu: 'Dạ.' }, // «Dạ» ba lần — ngắn dưới sàn từ, luật lặp KHÔNG xét
    { batDau: 40, ketThuc: 43, chu: 'Hẹn gặp lại ở nhà thờ Đức Bà tháng sau.' }, // caCau: chỉ bỏ khi CẢ cue là «hẹn gặp lại»
  ];
  const giu = locAoGiac(loiThat);
  check('băng lời thật (viet3 + 1 câu lặp 2 lần + «Dạ» ×3 + «Hẹn gặp lại ở…») ⇒ GIỮ ĐỦ 9 cue', giu.cues.length === 9 && giu.soBo === 0, `còn ${giu.cues.length}, bỏ ${giu.soBo}: ${JSON.stringify(giu.lyDo)}`);
  check('không bỏ gì ⇒ trả ĐÚNG mảng vào (không sinh rác cho React)', giu.cues === loiThat);
  check('câu thật lặp ĐÚNG 2 lần được giữ (ngưỡng lặp là 3, không phải 2)', SO_LAN_LAP_AO_GIAC === 3 && giu.cues.filter((c) => c.chu.startsWith('Xin Chúa')).length === 2);
  const racSach = locAoGiac(docSrt(readFileSync(join(HERE, 'fixtures', 'phude-rac.srt'), 'utf8')));
  check('fixture khối A (5 cue lời thật) đi qua bộ lọc KHÔNG mất cue nào', racSach.cues.length === 5 && racSach.soBo === 0, `còn ${racSach.cues.length}`);

  /* ── H3 · Luật lặp ≥ 3 cho câu KHÔNG có trong danh sách ────────────────────────────────── */
  const lapLa = [
    { batDau: 0, ketThuc: 2, chu: 'Một câu rất lạ không có trong danh sách' },
    { batDau: 5, ketThuc: 7, chu: 'Chú rể là Trần Minh Khoa.' },
    { batDau: 10, ketThuc: 12, chu: 'một câu rất lạ, không có trong danh sách!' },
    { batDau: 20, ketThuc: 22, chu: 'MỘT CÂU RẤT LẠ KHÔNG CÓ TRONG DANH SÁCH.' },
  ];
  const kqLap = locAoGiac(lapLa);
  check('câu lạ lặp 3 lần (khác hoa/thường + dấu câu) ⇒ bỏ CẢ 3, giữ câu thật ở giữa', kqLap.cues.length === 1 && kqLap.cues[0].chu === 'Chú rể là Trần Minh Khoa.' && kqLap.lyDo.lap === 3, JSON.stringify(kqLap.lyDo));
  check('chuẩn hoá: chữ thường · bỏ dấu câu · GIỮ dấu tiếng Việt', chuanHoaChu('  Hãy SUBSCRIBE, cho kênh: Ghiền Mì Gõ!!  ') === 'hãy subscribe cho kênh ghiền mì gõ');
  check('«Hẹn gặp lại» ĐỨNG MỘT MÌNH thì bị bỏ (caCau) — «Hẹn gặp lại các bạn» cũng vậy', locAoGiac([{ batDau: 0, ketThuc: 1, chu: 'Hẹn gặp lại.' }, { batDau: 2, ketThuc: 3, chu: 'Hẹn gặp lại các bạn!' }]).soBo === 2);
  check('danh sách câu mẫu KHÔNG rỗng và mọi mẫu đã ở dạng chuẩn hoá (thêm mẫu viết hoa là tự đỏ)', CAU_AO_GIAC.length >= 15 && CAU_AO_GIAC.every((m) => chuanHoaChu(m.mau) === m.mau), CAU_AO_GIAC.filter((m) => chuanHoaChu(m.mau) !== m.mau).map((m) => m.mau).join(' | '));
  check('tiếng Anh: «Thanks for watching!» bị bỏ', locAoGiac([{ batDau: 0, ketThuc: 1, chu: 'Thanks for watching!' }]).soBo === 1);

  /* ── H4 · Lớp tin cậy: đọc `-ojf` theo MỐC, không theo thứ tự ──────────────────────────── */
  const json = JSON.stringify({
    transcription: [
      { offsets: { from: 0, to: 3080 }, text: ' Hôm nay', tokens: [{ text: '[_BEG_]', p: 1 }, { text: ' Hôm', p: 0.98 }, { text: ' nay', p: 0.96 }] },
      { offsets: { from: 3080, to: 3080 }, text: ' ', tokens: [{ text: ' ', p: 0.2 }] }, // cue RỖNG — docSrt vứt, chỉ số lệch
      { offsets: { from: 5320, to: 7240 }, text: ' Cô dâu', tokens: [{ text: '[_BEG_]', p: 1 }, { text: ' Cô', p: 0.3 }, { text: ' dâu', p: 0.4 }] },
    ],
  });
  const tinCay = docTinCayJson(json);
  check('tin cậy cue 1 = trung bình token THƯỜNG (0,97), token đặc biệt [_BEG_] không tính', Math.abs((tinCay({ batDau: 0, ketThuc: 3.08, chu: 'x' }) ?? 0) - 0.97) < 1e-9, `${tinCay({ batDau: 0, ketThuc: 3.08, chu: 'x' })}`);
  check('khớp theo MỐC 5,320 s dù cue rỗng ở giữa làm lệch chỉ số ⇒ 0,35', Math.abs((tinCay({ batDau: 5.32, ketThuc: 7.24, chu: 'x' }) ?? 0) - 0.35) < 1e-9);
  check('cue không có trong JSON ⇒ undefined (không phải 0 — thiếu số đo không phải lý do bỏ chữ)', tinCay({ batDau: 99, ketThuc: 100, chu: 'x' }) === undefined);
  const kqTinCay = locAoGiac(
    [{ batDau: 0, ketThuc: 3.08, chu: 'Hôm nay' }, { batDau: 5.32, ketThuc: 7.24, chu: 'Cô dâu' }, { batDau: 99, ketThuc: 100, chu: 'Không có số đo' }],
    tinCay,
  );
  check(`tin cậy 0,35 < sàn ${SAN_TIN_CAY} ⇒ bỏ đúng 1 cue; 0,97 giữ; không có số đo giữ`, kqTinCay.soBo === 1 && kqTinCay.lyDo.tinCayThap === 1 && kqTinCay.cues.length === 2, JSON.stringify(kqTinCay.lyDo));
  check('JSON hỏng ⇒ không ném, mọi cue undefined', docTinCayJson('{oops')({ batDau: 0, ketThuc: 1, chu: 'x' }) === undefined);

  /* ── H5 · Lớp [2] · đo năng lượng ──────────────────────────────────────────────────────── */
  const imLang = '[Parsed_volumedetect_0 @ 0x7b76c24600] mean_volume: -91.0 dB\n[Parsed_volumedetect_0 @ 0x7b76c24600] max_volume: -91.0 dB\n';
  const coLoi = '[Parsed_volumedetect_0 @ 0x7aecc20600] mean_volume: -19.2 dB\n[Parsed_volumedetect_0 @ 0x7aecc20600] max_volume: -0.6 dB\n';
  const nhac = 'mean_volume: -12.7 dB\nmax_volume: -2.0 dB';
  check('đọc được mean/max từ stderr volumedetect (im lặng số: -91/-91)', JSON.stringify(docNangLuong(imLang)) === JSON.stringify({ meanDb: -91, maxDb: -91 }));
  check(`im lặng số ⇒ imLangHoanToan (đỉnh -91 ≤ sàn ${SAN_IM_LANG_DB})`, imLangHoanToan(docNangLuong(imLang)));
  check('lời thật (đỉnh -0,6) ⇒ KHÔNG câm', !imLangHoanToan(docNangLuong(coLoi)));
  check('nhạc không lời (đỉnh -2,0) ⇒ KHÔNG câm — lớp năng lượng cố ý không bắt nhạc, nhạc là việc của lớp [3]/VAD', !imLangHoanToan(docNangLuong(nhac)));
  check('stderr không có số ⇒ null ⇒ KHÔNG câm (không đo được không bao giờ là im lặng)', docNangLuong('ffmpeg version 7') === null && !imLangHoanToan(null));
  const argvDo = buildDoNangLuongArgs('/s/a.wav');
  check('argv đo: volumedetect, đọc /s/a.wav, ra `-f null -` (không ghi byte nào)', argvDo.includes('volumedetect') && argvDo[argvDo.indexOf('-i') + 1] === '/s/a.wav' && argvDo.slice(-3).join(' ') === '-f null -', argvDo.join(' '));

  /* ── H6 · Lớp [1] · cờ whisper-cli — đúng tên cờ theo `whisper-cli --help` bản 1.9.3 ───── */
  const a = buildNgheArgs({ wavPath: '/s/a.wav', modelPath: '/s/m.bin', outPrefix: '/s/a' });
  const sau = (co: string) => a[a.indexOf(co) + 1];
  check(`\`-nth ${NGUONG_NGHE.khongLoi}\` có mặt (no-speech threshold)`, a.includes('-nth') && sau('-nth') === '0.6', a.join(' '));
  check(`\`-et ${NGUONG_NGHE.entropy}\` có mặt (entropy threshold)`, sau('-et') === '2.4');
  check(`\`-lpt ${NGUONG_NGHE.logprob}\` có mặt (logprob threshold)`, sau('-lpt') === '-1');
  check('`-sns` (suppress non-speech tokens) có mặt', a.includes('-sns'));
  check('`-ojf` có mặt (JSON đầy đủ nuôi lớp tin cậy) VÀ `-osrt` vẫn còn (hợp đồng đọc cue không đổi)', a.includes('-ojf') && a.includes('-osrt'));
  check('KHÔNG có `--vad` khi chưa truyền model VAD (chưa bật — cần tải model, xem báo cáo)', !a.includes('--vad') && !a.includes('-vm'));
  const v = buildNgheArgs({ wavPath: '/s/a.wav', modelPath: '/s/m.bin', outPrefix: '/s/a', vadModelPath: '/s/silero.bin' });
  check(`truyền vadModelPath ⇒ \`--vad -vm /s/silero.bin -vt ${NGUONG_NGHE.vad}\``, v.includes('--vad') && v[v.indexOf('-vm') + 1] === '/s/silero.bin' && v[v.indexOf('-vt') + 1] === '0.5', v.join(' '));
  check('mọi cờ mới đều nằm trong danh sách `--help` của bản 1.9.3 (tên đã đối chiếu tay 04/09)', ['-nth', '-et', '-lpt', '-sns', '-ojf', '--vad', '-vm', '-vt'].every((c) => v.includes(c)));

  /* ── H7 · Hai khoá i18n mà inspector sẽ gọi qua `t(kq.thongBao, { n })` ─────────────────── */
  check('khoá «Không thấy lời nói» có trong mảnh VI', VI_MANH_CUT[THONG_BAO_KHONG_LOI_NOI] === 'Không thấy lời nói trong clip.');
  check('khoá «đã bỏ N dòng» có trong mảnh VI và giữ `{n}`', (VI_MANH_CUT[THONG_BAO_BO_AO_GIAC] ?? '').includes('{n}'));
}

console.log('');
if (failed > 0) {
  console.log(`✗ ĐỌC PHỤ ĐỀ THỦNG: ${failed} phép thử trượt (${passed} đạt).`);
  console.log('  Đọc `docSrt` trong app/src/cut/services/phuDeService.ts — ba việc phải theo đúng thứ tự:\n  cắt BOM → tách khối → lọc rác. Đảo thứ tự là BOM lại nuốt cue đầu.\n  Khối H đỏ: đọc khối «CHẶN ẢO GIÁC» cùng file — ba lớp, và `locAoGiac` là lớp bắt lỗi thật.');
  process.exit(1);
}
console.log(`✓ Đọc phụ đề sạch — ${passed} phép thử: BOM · cue rỗng bị vứt · cue mốc sập được CHỮA (không mất chữ) · dấu tiếng Việt · vòng tròn đọc-ghi · «Thay tất cả» (400 cue) · ngôn ngữ nghe + KHÔNG dịch + model ghim (khối R) · ảo giác 8 cue ⇒ 0, lời thật giữ đủ (khối H).`);
