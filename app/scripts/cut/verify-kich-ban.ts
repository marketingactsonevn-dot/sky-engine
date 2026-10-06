/**
 * GATE `check:cut:kichban` — LỜI CÓ SẴN ⇒ DÒNG PHỤ ĐỀ (HM-FC-20): dán kịch bản + nhập `.srt`/`.ass`.
 *
 * Hàm thuần ở `src/cut/core/kichBanPhuDe.ts`; panel ở `src/cut/components/PhuDeInspector.tsx`.
 *
 *   A · Tách câu — «3.5» không bị cắt; «?!», ngoặc đóng, viết tắt thiệp cưới; ĐỐI CHỨNG DƯƠNG: regex tách câu
 *       kiểu Pixelle chạy qua CÙNG bộ kiểm phải đỏ.
 *   B · Ngắt 42 + thời lượng — đúng sáu dòng mà phép thử của chính Concat đòi; không chặt từ; NFC; kẹp [1; 7].
 *   C · Đặt nối từ đầu phát — không chồng, tổng thời lượng đúng tới ms, thay cue cũ chồng quãng, co nhịp khi
 *       thiếu chỗ, từ chối khi phải co quá ½; đổi trục qua `cueTuThuoc` (clip 2×).
 *   D · Nhập `.srt` — lưu rồi nhập lại TRÙNG TỪNG BYTE; đi qua `docSrt` (BOM, mốc sập, cue rỗng); thẻ <i>/{\an8};
 *       UTF-16; Windows-1258; file canh theo giờ nguồn ⇒ dời về clip; dòng ngoài clip ⇒ đếm, không nhập.
 *   E · Nhập `.ass` — file SKY tự sinh (`sinhAss`) nhập lại ra đúng chữ + mốc; file lạ: cột đảo, phẩy trong chữ,
 *       khối lệnh, phần vẽ, Comment, lớp trùng, hai dòng cùng giờ, cue chồng; SSA v4.
 *   F · Bốn bức tường của lane + bộ đọc dự án — mọi băng sinh ra: trong thân clip, không chồng, ≥ sàn, lane vẽ
 *       đủ, `sinhAss` đủ dòng, `parseProjectDocument` giữ nguyên.
 *   G · IDENTITY — argv whisper `-ml 42` trùng cây trước mục; panel khi chưa bấm gì không sinh cue.
 *   H · Panel thật (jsdom, tiếng Việt) — nút, khung dán, dòng xem trước, tạo dòng, MỘT bước ⌘Z có tên, nhập file.
 *   I · Đo (không chấm) — thời gian tách/đặt/nhập trên băng lớn.
 *
 * RED ON THE OLD CODE: the tree before this item has no `core/kichBanPhuDe.ts` ⇒ the gate cannot load. Breakage
 * checks inside the gate: block A runs the checker on a naive regex (must be red); block C runs the «no overlap»
 * checker on a placement that does NOT replace old cues (must be red). Manual breakage check: drop the «whitespace
 * after the full stop» condition.
 */
import { moMoiTruong, bamTrai } from './dom-that';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { win } = moMoiTruong();

let passed = 0;
let failed = 0;
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); }
  else { failed += 1; console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};
const HERE = fileURLToPath(new URL('.', import.meta.url));
const APP = join(HERE, '..', '..');
/**
 * The tree BEFORE this item (after HM-FC-19) had the literal `'-ml', '42'` in `src/cut/services/phuDeService.ts`.
 * A fixed historical fact ⇒ pinned as a constant; never read Git history at run time (provenance:
 * `moc_truoc/NGUON.md` next to this file).
 */
const CU_ML = '42';

async function main(): Promise<void> {
  const React = await import('react');
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const kb = await import('../../src/cut/core/kichBanPhuDe');
  const { ngatDong } = await import('../../src/cut/core/chuHop');
  const pd = await import('../../src/cut/services/phuDeService');
  const lane = await import('../../src/cut/core/phuDeLane');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { PhuDeInspector } = await import('../../src/cut/components/PhuDeInspector');
  const { translate } = await import('../../src/lib/i18n');
  const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
  type CuePhuDe = import('../../src/cut/services/phuDeService').CuePhuDe;
  type VideoSegment = import('../../src/cut/types').VideoSegment;
  const dich = (k: string, p?: Record<string, string | number>) => translate('vi', k, p);
  const clip = (them: Partial<VideoSegment> = {}): VideoSegment =>
    ({ id: 'c1', startTime: 0, endTime: 60, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [], musicIds: [], ...them } as VideoSegment);
  const enc = (s: string) => new TextEncoder().encode(s);
  const dem = kb.demKyTu;

  /** Bộ kiểm luật lane cho MỘT băng: trong [0, dài clip], ≥ sàn, không chồng, chữ không rỗng. Trả lỗi đầu tiên. */
  const loiLuatLane = (cues: readonly CuePhuDe[], daiClip: number): string | null => {
    for (let i = 0; i < cues.length; i += 1) {
      const c = cues[i];
      if (!(c.batDau >= 0)) return `cue ${i} bắt đầu âm ${c.batDau}`;
      if (c.ketThuc > daiClip + 1e-9) return `cue ${i} vượt đuôi clip ${c.ketThuc} > ${daiClip}`;
      if (c.ketThuc - c.batDau < pd.SAN_THOI_LUONG_CUE - 1e-9) return `cue ${i} ngắn hơn sàn (${c.ketThuc - c.batDau})`;
      if (!c.chu.trim()) return `cue ${i} rỗng`;
      if (i > 0 && c.batDau < cues[i - 1].ketThuc - 1e-9) return `cue ${i} chồng cue ${i - 1} (${c.batDau} < ${cues[i - 1].ketThuc})`;
    }
    return null;
  };

  console.log('─── A · TÁCH CÂU (luật Concat: dấu kết câu + khoảng trắng/hết chuỗi)');
  /** Bộ ca tách câu — chạy trên hàm thật VÀ trên regex ngây thơ (đối chứng dương). */
  const CA_TACH: ReadonlyArray<[string, string[]]> = [
    ['Giá 3.5 triệu đã gồm thuế. Cảm ơn!', ['Giá 3.5 triệu đã gồm thuế.', 'Cảm ơn!']],
    ['Phiên bản v1.2.3 ra mắt', ['Phiên bản v1.2.3 ra mắt']],
    ['Em có đồng ý không?! Có.', ['Em có đồng ý không?!', 'Có.']],
    ['Cô dâu nói: «Em đồng ý.» Mọi người vỗ tay.', ['Cô dâu nói: «Em đồng ý.»', 'Mọi người vỗ tay.']],
    ['Tiệc tại TP. Hồ Chí Minh, Q. 3. Hẹn gặp lại.', ['Tiệc tại TP. Hồ Chí Minh, Q. 3.', 'Hẹn gặp lại.']],
    ['Lm. Phêrô Nguyễn V. Bình chủ sự. Xin mời.', ['Lm. Phêrô Nguyễn V. Bình chủ sự.', 'Xin mời.']],
    ['Anh… em… mãi mãi. Hết', ['Anh…', 'em…', 'mãi mãi.', 'Hết']],
    ['Chờ đã... rồi đi', ['Chờ đã...', 'rồi đi']],
    ['你好。再见！', ['你好。', '再见！']],
    ['   ', []],
  ];
  const kiemTach = (fn: (s: string) => string[]) =>
    CA_TACH.filter(([vao, mong]) => JSON.stringify(fn(vao)) !== JSON.stringify(mong)).map(([vao]) => vao);
  {
    const sai = kiemTach(kb.tachCau);
    check(`${CA_TACH.length} ca tách câu đúng («3.5», v1.2.3, «?!», ngoặc đóng, TP./Q./Lm./V., «…», CJK, rỗng)`, sai.length === 0, sai.map((s) => `«${s}» ⇒ ${JSON.stringify(kb.tachCau(s))}`).join(' · '));
    // Đối chứng dương: regex tách sau MỌI dấu kết câu (kiểu Pixelle) ⇒ bộ kiểm phải đỏ, và đỏ ĐÚNG ca «3.5».
    const ngayTho = (s: string) => s.split(/(?<=[.!?。！？…])/).map((x) => x.trim()).filter(Boolean);
    const saiNgayTho = kiemTach(ngayTho);
    check(`[đối chứng] regex tách sau mọi dấu chấm ĐỎ ${saiNgayTho.length}/${CA_TACH.length} ca, gồm ca «3.5»`, saiNgayTho.length >= 5 && saiNgayTho.includes(CA_TACH[0][0]), saiNgayTho.join(' | '));
  }

  console.log('\n─── B · NGẮT 42 KÝ TỰ + THỜI LƯỢNG');
  {
    // Phép thử của chính Concat (`script_captions`): Concat đòi sáu dòng tham lam «…far longer» / «…any business» /
    // «running on for.». SKY ra CÙNG sáu dòng, cùng thứ tự chữ, nhưng ba dòng giữa CÂN (không đuôi 15 ký tự).
    const concat = kb.dongTuKichBan('Hello there. This is version 3.5, mind!\n\nA sentence that runs on for far longer than a caption line has any business running on for. Ok?', 14);
    const concatDoi = ['Hello there.', 'This is version 3.5, mind!', 'A sentence that runs on for far longer', 'than a caption line has any business', 'running on for.', 'Ok?'];
    check(`đầu vào phép thử của Concat ⇒ cùng 6 dòng, cùng thứ tự chữ, hai câu đầu và «Ok?» trùng hệt: ${JSON.stringify(concat.map((d) => d.chu).slice(2, 5))}`,
      concat.length === 6 && concat.map((d) => d.chu).join(' ') === concatDoi.join(' ') && [0, 1, 5].every((i) => concat[i].chu === concatDoi[i]) &&
      Math.min(...concat.slice(2, 5).map((d) => dem(d.chu))) > dem(concatDoi[4]), JSON.stringify(concat.map((d) => d.chu)));
    check('…và thời lượng như Concat: dòng đầu kẹp 1 s, dòng dài lâu hơn, mọi dòng trong [1; 7]', concat[0].giay === 1 && concat[2].giay > concat[0].giay && concat.every((d) => d.giay >= 1 && d.giay <= 7));
    const loiThe = 'Tôi, Trần Hoàng Minh Khôi, nhận em Nguyễn Thị Phương Thảo làm vợ và hứa sẽ giữ lòng chung thủy với em khi thịnh vượng cũng như lúc gian nan, khi bệnh tật cũng như lúc mạnh khỏe, để yêu thương và tôn trọng em mọi ngày suốt đời tôi.';
    const d = kb.dongTuKichBan(loiThe);
    check(`lời thề 1 câu ${dem(loiThe)} ký tự ⇒ ${d.length} dòng, mọi dòng ≤ ${pd.KY_TU_MOT_DONG_PHU_DE} ký tự`, d.length >= 5 && d.every((x) => dem(x.chu) <= pd.KY_TU_MOT_DONG_PHU_DE), d.map((x) => dem(x.chu)).join(','));
    check('không chặt đôi từ nào: nối các dòng bằng một khoảng trắng = đúng câu gốc', d.map((x) => x.chu).join(' ') === loiThe);
    check(`thời lượng = ký tự ÷ ${kb.CPS_MAC_DINH} (kẹp [1; 7])`, d.every((x) => Math.abs(x.giay - Math.min(7, Math.max(1, dem(x.chu) / kb.CPS_MAC_DINH))) < 1e-12));
    const nfd = loiThe.normalize('NFD');
    const dNfd = kb.dongTuKichBan(nfd);
    check(`lời dán dạng NFD (${nfd.length} đơn vị mã) ⇒ đúng các dòng NFC như trên (đếm ký tự trên NFC)`, JSON.stringify(dNfd) === JSON.stringify(d));
    check('từ dài hơn một dòng (đường dẫn 60 ký tự) đứng riêng, KHÔNG bị chặt (luật SKY; Concat chặt)',
      kb.dongTuKichBan(`Xem https://example.com/${'a'.repeat(40)}/album nhé`).map((x) => x.chu).some((c) => c.startsWith('https://') && dem(c) > 42));
    check('không thêm cue: số dòng = số dòng của phép ngắt tham lam `ngatDong` 42 (một phép ngắt cho ba nơi)', ngatDong([loiThe], 42, dem).length === d.length);
    /* CHẤT LƯỢNG NGẮT — bộ 12 câu lễ cưới: đếm dòng «mồ côi» (< 12 ký tự, sinh ra từ một câu dài hơn một dòng) và
       tỉ lệ dòng ngắn nhất / dài nhất trong cùng câu, tham lam (Concat) vs cân (SKY). */
    const BO_CAU = [
      loiThe,
      'Kính thưa quý vị quan khách, hôm nay chúng ta cùng có mặt tại đây để chung vui cùng hai bạn trẻ.',
      'Tiệc cưới được tổ chức tại nhà hàng Hoa Viên, số 28 đường Nguyễn Văn Trỗi lúc 3.5 giờ chiều!',
      'Xin mời cô dâu chú rể tiến lên sân khấu để làm lễ trao nhẫn cưới.',
      'Anh sẽ luôn ở bên em, dù ngày mai có ra sao đi chăng nữa, anh vẫn sẽ nắm tay em thật chặt.',
      'Cảm ơn bố mẹ hai bên đã sinh thành, dưỡng dục và vun đắp cho chúng con có được ngày hôm nay.',
      'Nguyện xin Thiên Chúa chúc lành cho đôi bạn trẻ một cuộc sống hạnh phúc, đầm ấm và bền lâu.',
      'Hôm nay là ngày trọng đại nhất cuộc đời chúng con.',
      'Em đồng ý lấy anh làm chồng và hứa sẽ yêu thương anh trọn đời trọn kiếp này.',
      'Một lần nữa xin chân thành cảm ơn sự hiện diện của quý vị, chúc quý vị một buổi tối vui vẻ.',
      'Ly rượu này xin kính mời tất cả quý vị cùng nâng ly chúc mừng hạnh phúc của hai bạn trẻ.',
      'Chúng tôi xin trân trọng giới thiệu cô dâu Nguyễn Thị Phương Thảo và chú rể Trần Hoàng Minh Khôi.',
    ];
    const doNgat = (ngat: (c: string) => string[]) => {
      let moCoi = 0; let soDong = 0; let tiLe = 0; let soCauDai = 0; let cheTen = 0; let sauPhay = 0;
      for (const c of BO_CAU) {
        const dd = ngat(c); soDong += dd.length;
        if (dd.length < 2) continue;
        soCauDai += 1;
        const dai = dd.map(dem);
        moCoi += dai.filter((x) => x < 12).length;
        tiLe += Math.min(...dai) / Math.max(...dai);
        for (let i = 0; i + 1 < dd.length; i += 1) {
          const cuoi = dd[i].split(' ').pop()!;
          const dau = dd[i + 1].split(' ')[0];
          if (/[,;:]$/.test(cuoi)) sauPhay += 1;
          else if (/^\p{Lu}/u.test(cuoi) && /^\p{Lu}/u.test(dau)) cheTen += 1;
        }
      }
      return { moCoi, soDong, tiLe: tiLe / soCauDai, cheTen, sauPhay };
    };
    const tl = doNgat((c) => ngatDong([c], 42, dem));
    const can = doNgat((c) => kb.dongTuKichBan(c).map((x) => x.chu));
    console.log(`  · 12 câu lễ cưới, tham lam (Concat) ⇒ SKY: mồ côi ${tl.moCoi} ⇒ ${can.moCoi} · ngắn/dài ${(tl.tiLe * 100).toFixed(0)} % ⇒ ${(can.tiLe * 100).toFixed(0)} % · chẻ tên riêng ${tl.cheTen} ⇒ ${can.cheTen} · ngắt sau dấu phẩy ${tl.sauPhay} ⇒ ${can.sauPhay} · số dòng ${tl.soDong} ⇒ ${can.soDong}`);
    check('ngắt CÂN: 0 dòng mồ côi, 0 chỗ chẻ tên riêng, dòng đều hơn tham lam, ngắt sau dấu phẩy không ít hơn, KHÔNG thêm cue',
      can.moCoi === 0 && tl.moCoi > 0 && can.cheTen === 0 && tl.cheTen > 0 && can.tiLe > tl.tiLe && can.sauPhay >= tl.sauPhay && can.soDong === tl.soDong);
    check('«Tiệc tại TP. Hồ Chí Minh lúc 3.5 giờ chiều!» ⇒ không chẻ «Hồ Chí Minh», không đuôi «chiều!» đứng một mình',
      JSON.stringify(kb.dongTuKichBan('Tiệc tại TP. Hồ Chí Minh lúc 3.5 giờ chiều!').map((x) => x.chu)) === JSON.stringify(['Tiệc tại TP. Hồ Chí Minh', 'lúc 3.5 giờ chiều!']),
      JSON.stringify(kb.dongTuKichBan('Tiệc tại TP. Hồ Chí Minh lúc 3.5 giờ chiều!').map((x) => x.chu)));
    check('xuống dòng người gõ là chỗ ngắt: «Có\\nKhông» ⇒ 2 dòng; dòng trống bị bỏ', kb.dongTuKichBan('Có\n\n\nKhông').length === 2);
    check('nhịp ngoài miền bị kẹp [6; 20]; NaN ⇒ mặc định', kb.dongTuKichBan('a'.repeat(40), 1000)[0].giay === 2 && kb.dongTuKichBan('a'.repeat(24), Number.NaN)[0].giay === 24 / kb.CPS_MAC_DINH);
    check('dòng rất dài (một từ 200 ký tự) kẹp 7 s', kb.dongTuKichBan('x'.repeat(200))[0].giay === 7);
    check('lời rỗng / toàn khoảng trắng ⇒ 0 dòng', kb.dongTuKichBan('  \n\t ').length === 0);
  }

  console.log('\n─── C · ĐẶT NỐI TỪ ĐẦU PHÁT');
  {
    const dong = kb.dongTuKichBan('Câu một. Câu hai dài hơn một chút. Ba. Câu bốn là câu cuối cùng của lời thề này.');
    const tong = dong.reduce((s, x) => s + x.giay, 0);
    const kq = kb.datKichBan([], dong, 5, 60);
    const c = kq.cues!;
    check(`${dong.length} dòng nối nhau từ 5 s: cue sau bắt đầu ĐÚNG mốc cue trước kết thúc`, c.length === dong.length && c.every((x, i) => i === 0 || x.batDau === c[i - 1].ketThuc));
    check(`tổng thời lượng đúng tới ms: ${(c[c.length - 1].ketThuc - c[0].batDau).toFixed(3)} = ${tong.toFixed(3)} s`, c[0].batDau === 5 && Math.abs(c[c.length - 1].ketThuc - 5 - tong) <= 0.0005);
    check('mốc làm tròn ms (lưu .srt rồi nhập lại không trôi)', c.every((x) => Math.abs(x.batDau * 1000 - Math.round(x.batDau * 1000)) < 1e-6));
    check('không co khi đủ chỗ (hệ số 1), luật lane xanh', kq.heSo === 1 && loiLuatLane(c, 60) === null);

    const cu: CuePhuDe[] = [
      { batDau: 0, ketThuc: 3, chu: 'trước quãng' },
      { batDau: 4, ketThuc: 6, chu: 'chồng mép đầu' },
      { batDau: 8, ketThuc: 9, chu: 'nằm giữa' },
      { batDau: 5 + tong - 0.5, ketThuc: 5 + tong + 1, chu: 'chồng mép cuối' },
      { batDau: 5 + tong, ketThuc: 5 + tong + 2, chu: 'ngay sau quãng' },
    ];
    const kq2 = kb.datKichBan(cu, dong, 5, 60);
    check(`băng cũ 5 dòng: thay đúng 3 dòng chồng quãng mới, giữ 2 dòng ngoài quãng (kể cả dòng chạm mép)`, kq2.soDongThay === 3 && kq2.cues!.includes(cu[0]) && kq2.cues!.includes(cu[4]) && kq2.cues!.length === dong.length + 2);
    check('…và cả băng không cue nào chồng cue nào', loiLuatLane(kq2.cues!, 60) === null, loiLuatLane(kq2.cues!, 60) ?? '');
    // Đối chứng dương: phép đặt KHÔNG thay cue cũ ⇒ bộ kiểm phải bắt chồng.
    const ngayTho = [...cu, ...c].sort((x, y) => x.batDau - y.batDau);
    check('[đối chứng] ghép thẳng không thay cue cũ ⇒ bộ kiểm lane ĐỎ (chồng)', /chồng/.test(loiLuatLane(ngayTho, 60) ?? ''));

    const kq3 = kb.datKichBan([], dong, 60 - tong * 0.8, 60);
    check(`còn 80 % chỗ ⇒ co nhịp ×${kq3.heSo.toFixed(2)}, dòng cuối kết thúc ĐÚNG đuôi clip`, Math.abs(kq3.heSo - 0.8) < 1e-9 && kq3.cues![kq3.cues!.length - 1].ketThuc === 60 && loiLuatLane(kq3.cues!, 60) === null);
    const kq4 = kb.datKichBan([], dong, 60 - tong * 0.4, 60);
    check('còn 40 % chỗ (phải đọc nhanh 2,5×) ⇒ TỪ CHỐI (`khongVua`), không đẻ dòng chớp', kq4.cues === null && kq4.lyDo === 'khongVua');
    check('không dòng nào ⇒ `rong`', kb.datKichBan([], [], 0, 60).lyDo === 'rong');

    const seg = clip({ startTime: 10, endTime: 40, timelineStart: 100, tocDo: { rate: 2, giuCaoDo: true } } as Partial<VideoSegment>);
    const rate = (await import('../../src/cut/core/tocDo')).rateCuaClip(seg);
    const d1 = kb.diemBatDauKichBan(seg, 103);
    check(`clip 2× ở thước 100: đầu phát 103 ⇒ mốc cue ${d1.batDau} = cueTuThuoc (giờ nguồn)`, d1.tuDauPhat && d1.batDau === lane.cueTuThuoc(100, rate, 103) && rate === 2 && d1.batDau === 6, `rate ${rate}`);
    const d2 = kb.diemBatDauKichBan(seg, 50);
    check('đầu phát ngoài clip ⇒ bắt đầu từ đầu clip, và nói ra (`tuDauPhat` false)', d2.batDau === 0 && !d2.tuDauPhat && d2.daiClip === 30);
    const d3 = kb.diemBatDauKichBan(seg, 100 + 29.9 / rate);
    check('đầu phát sát đuôi clip (không đủ chỗ cho một dòng ngắn nhất đã co) ⇒ đầu clip', d3.batDau === 0 && !d3.tuDauPhat);
  }

  console.log('\n─── D · NHẬP .srt');
  const seg60 = clip();
  {
    const goc: CuePhuDe[] = [
      { batDau: 0, ketThuc: 2.5, chu: 'Hôm nay chúng ta có mặt tại nhà thờ Đức Bà.' },
      { batDau: 2.5, ketThuc: 4.125, chu: 'Cô dâu là Nguyễn Thị Hồng Ánh.' },
      { batDau: 5, ketThuc: 7.999, chu: 'Chú rể là Trần Minh Khoa.\nXin Chúa chúc lành.' },
    ];
    const srt = pd.vietSrt(goc);
    const kq = kb.nhapFilePhuDe('loi-the.srt', enc(srt), seg60)!;
    check('«Lưu .srt» rồi nhập lại ⇒ lưu lần nữa TRÙNG TỪNG BYTE', pd.vietSrt(kq.cues) === srt && kq.loai === 'srt' && kq.bangMa === 'utf-8' && !kq.theoGioNguon && kq.soNgoaiClip === 0);
    const dan = kb.datKichBan([], kb.dongTuKichBan('Một. Hai ba bốn năm sáu. Bảy tám chín mười mười một mười hai.'), 1.2345, 60).cues!;
    const srt2 = pd.vietSrt(dan);
    check('băng sinh từ lời dán ⇒ lưu .srt ⇒ nhập ⇒ lưu: trùng từng byte', pd.vietSrt(kb.nhapFilePhuDe('a.srt', enc(srt2), seg60)!.cues) === srt2);

    const rac = readFileSync(join(HERE, 'fixtures', 'phude-rac.srt'), 'utf8');
    const quaDoc = kb.nhapFilePhuDe('rac.srt', enc(rac), seg60)!.cues;
    check(`fixture bẩn (BOM, mốc sập, cue rỗng) đi qua CHÍNH docSrt: ${quaDoc.length} dòng như cửa nghe`, JSON.stringify(quaDoc) === JSON.stringify(pd.docSrt(rac)));

    const the = '1\r\n00:00:01,000 --> 00:00:02,000\r\n<i>Em</i> <b>yêu</b> <font color="#ff0">anh</font>\r\n\r\n2\r\n00:00:02,000 --> 00:00:03,000\r\n{\\an8}Tiêu đề a < b <3\r\n\r\n3\r\n00:00:03,000 --> 00:00:04,000\r\n<i></i>\r\n';
    const kThe = kb.nhapFilePhuDe('the.srt', enc(the), seg60)!.cues;
    check(`CRLF + thẻ <i>/<b>/<font>/{\\an8} bị bỏ, «a < b <3» giữ, dòng chỉ có thẻ rỗng bị bỏ: ${JSON.stringify(kThe.map((c) => c.chu))}`,
      JSON.stringify(kThe.map((c) => c.chu)) === JSON.stringify(['Em yêu anh', 'Tiêu đề a < b <3']));

    const u16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(srt, 'utf16le')]);
    const k16 = kb.nhapFilePhuDe('u16.srt', new Uint8Array(u16), seg60)!;
    check('UTF-16LE có BOM ⇒ đọc đúng, báo bảng mã', k16.bangMa === 'utf-16le' && pd.vietSrt(k16.cues) === srt);
    // Windows-1258: «Cô dâu» (ô=F4, â=E2) · «Chú rể» (ú=FA, ê=EA + móc hỏi tổ hợp D2) — dựng tay từng byte.
    const b1258 = new Uint8Array([
      ...enc('1\n00:00:01,000 --> 00:00:03,000\n'), 0x43, 0xf4, 0x20, 0x64, 0xe2, 0x75, 0x20, 0x26, 0x20, 0x43, 0x68, 0xfa, 0x20, 0x72, 0xea, 0xd2, 0x0a,
    ]);
    const k1258 = kb.nhapFilePhuDe('cu.srt', b1258, seg60)!;
    check(`byte không phải UTF-8 ⇒ Windows-1258, chữ về NFC: «${k1258.cues[0]?.chu}»`, k1258.bangMa === 'windows-1258' && k1258.cues[0]?.chu === 'Cô dâu & Chú rể'.normalize('NFC') && k1258.cues[0].chu.length === 'Cô dâu & Chú rể'.normalize('NFC').length);
    // Đối chứng: đọc UTF-8 LỎNG thì hỏng dấu — đúng cái bộ đọc nghiêm tránh.
    check('[đối chứng] cùng byte đọc UTF-8 lỏng ⇒ «�» (lý do phải thử nghiêm rồi mới rơi 1258)', new TextDecoder('utf-8').decode(b1258).includes('�'));

    // File canh theo giờ FILE NGUỒN: clip cắt [100, 130] từ băng lễ; file có 4 dòng ở 101…128 + 2 dòng ở 20, 200.
    const segGiua = clip({ startTime: 100, endTime: 130, timelineStart: 0 });
    const nguon: CuePhuDe[] = [
      { batDau: 20, ketThuc: 22, chu: 'phần khác của băng' },
      { batDau: 101, ketThuc: 103, chu: 'một' },
      { batDau: 110, ketThuc: 112.5, chu: 'hai' },
      { batDau: 120, ketThuc: 121, chu: 'ba' },
      { batDau: 128, ketThuc: 131, chu: 'bốn vắt đuôi' },
      { batDau: 200, ketThuc: 202, chu: 'xa' },
    ];
    const kN = kb.nhapFilePhuDe('ca-le.srt', enc(pd.vietSrt(nguon)), segGiua)!;
    check(`file theo giờ nguồn ⇒ dời về đầu clip: ${kN.cues.map((c) => `${c.batDau}-${c.ketThuc}`).join(' ')}; ${kN.soNgoaiClip} dòng ngoài clip`,
      kN.theoGioNguon && kN.soNgoaiClip === 2 && JSON.stringify(kN.cues.map((c) => [c.batDau, c.ketThuc])) === JSON.stringify([[1, 3], [10, 12.5], [20, 21], [28, 30]]));
    const kC = kb.nhapFilePhuDe('clip.srt', enc(pd.vietSrt(goc)), segGiua)!;
    check('file theo đầu clip trên cùng clip giữa băng ⇒ GIỮ quy ước đầu clip (không dời)', !kC.theoGioNguon && kC.cues.length === 3 && kC.cues[0].batDau === 0);
    const kNgoai = kb.nhapFilePhuDe('dai.srt', enc(pd.vietSrt([...goc, { batDau: 59, ketThuc: 65, chu: 'vắt đuôi' }, { batDau: 70, ketThuc: 71, chu: 'sau đuôi' }])), seg60)!;
    check('dòng sau đuôi clip ⇒ không nhập, đếm ra; dòng vắt đuôi ⇒ cắt tại đuôi', kNgoai.soNgoaiClip === 1 && kNgoai.cues[kNgoai.cues.length - 1].ketThuc === 60);
    check('đuôi file lạ ⇒ `null` (panel nói «chỉ .srt/.ass/.ssa»); `.SSA` hoa ⇒ ass', kb.nhapFilePhuDe('a.txt', enc(srt), seg60) === null && kb.loaiFilePhuDe('X.SSA') === 'ass');
  }

  console.log('\n─── E · NHẬP .ass / .ssa');
  {
    const goc: CuePhuDe[] = [
      { batDau: 0.5, ketThuc: 2.25, chu: 'Dòng một {có ngoặc} và \\ chéo' },
      { batDau: 3, ketThuc: 5.1, chu: 'Hai dòng\ntrong một cue' },
    ];
    const ass = pd.sinhAss(goc, { fontSize: 40 }, { rong: 1080, cao: 1920 });
    const k = kb.nhapFilePhuDe('sky.ass', enc(ass), seg60)!;
    check(`file SKY tự sinh (sinhAss) ⇒ đúng chữ + mốc: ${JSON.stringify(k.cues.map((c) => c.chu))}`,
      JSON.stringify(k.cues) === JSON.stringify([{ ...goc[0], chu: 'Dòng một {có ngoặc} và / chéo' }, goc[1]]));
    const la = [
      '[Script Info]', 'Title: lạ', '', '[V4+ Styles]', 'Format: Name, Fontname', 'Style: Default,Arial', '',
      '[Events]',
      'Format: Layer, Start, End, Style, Actor, MarginL, MarginR, MarginV, Effect, Text',
      'Comment: 0,0:00:00.00,0:00:05.00,Default,,0,0,0,,ghi chú không phải lời',
      'Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,{\\an8\\fad(200,200)}Xin chào, mọi người\\Nhôm nay',
      'Dialogue: 1,0:00:01.00,0:00:03.00,Default,,0,0,0,,{\\blur3}Xin chào, mọi người\\Nhôm nay',
      'Dialogue: 0,0:00:04.00,0:00:06.00,Default,,0,0,0,,Dòng dưới',
      'Dialogue: 0,0:00:04.00,0:00:06.00,Top,,0,0,0,,{\\an8}Dòng trên',
      'Dialogue: 0,0:00:05.50,0:00:09.00,Default,,0,0,0,,Chồng{\\p1}m 0 0 l 100 0 100 100{\\p0} lên\\hnhau',
      'Dialogue: 0,0:00:10.00,0:00:10.00,Default,,0,0,0,,Mốc sập',
      'Dialogue: 0,0:00:11.5,0:00:12.123,Default,,0,0,0,,{\\k20}ka{\\k30}ra',
      'Dialogue: hỏng',
      'Dialogue: 0,0:00:13.00,0:00:14.00,Default,,0,0,0,,{\\p1}m 0 0 l 1 1{\\p0}',
    ].join('\r\n');
    const kl = kb.nhapFilePhuDe('la.ass', enc(la), seg60)!.cues;
    const mong = [
      [1, 3, 'Xin chào, mọi người\nhôm nay'],
      [4, 5.5, 'Dòng dưới\nDòng trên'],
      [5.5, 9, 'Chồng lên nhau'],
      [10, 10 + pd.SAN_THOI_LUONG_CUE, 'Mốc sập'],
      [11.5, 12.123, 'kara'],
    ];
    const thuc = kl.map((c) => [c.batDau, Number(c.ketThuc.toFixed(6)), c.chu]);
    check('ASS lạ: Comment bỏ · phẩy trong chữ · khối lệnh + \\N + \\h · lớp trùng ⇒ 1 · hai dòng cùng giờ ⇒ gộp · cue chồng ⇒ cắt đuôi · phần vẽ \\p1 bỏ · mốc sập ⇒ sàn · dòng hỏng bỏ',
      JSON.stringify(thuc) === JSON.stringify(mong), JSON.stringify(thuc));
    check('…và băng ấy qua luật lane', loiLuatLane(kl, 60) === null, loiLuatLane(kl, 60) ?? '');
    const ssa = ['[Events]', 'Format: Marked, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text', 'Dialogue: Marked=0,0:00:02.00,0:00:04.00,*Default,NTP,0000,0000,0000,,Lời SSA đời cũ'].join('\n');
    check('SSA v4 (cột «Marked») đọc theo dòng Format của chính file', JSON.stringify(kb.nhapFilePhuDe('cu.ssa', enc(ssa), seg60)!.cues) === JSON.stringify([{ batDau: 2, ketThuc: 4, chu: 'Lời SSA đời cũ' }]));
    const dao = ['[Events]', 'Format: End, Start, Style, Text', 'Dialogue: 0:00:03.00,0:00:01.00,Default,đảo cột, vẫn đúng'].join('\n');
    check('cột đảo thứ tự (End trước Start) ⇒ đọc theo TÊN cột của dòng Format, phẩy trong Text giữ',
      JSON.stringify(kb.docAss(dao)) === JSON.stringify([{ batDau: 1, ketThuc: 3, chu: 'đảo cột, vẫn đúng' }]), JSON.stringify(kb.docAss(dao)));
    check('`chuTuAss`: \\{ \\} (cách SKY thoát ngoặc) ⇒ ngoặc thật; khối lệnh không đóng ⇒ bỏ phần sau', kb.chuTuAss('a\\{b\\}c') === 'a{b}c' && kb.chuTuAss('trước{\\b1 sau') === 'trước');
  }

  console.log('\n─── F · BỐN BỨC TƯỜNG CỦA LANE + BỘ ĐỌC DỰ ÁN');
  {
    const seg = clip({ endTime: 30, subtitles: null });
    const dan = kb.datKichBan([{ batDau: 28, ketThuc: 29, chu: 'cũ' }], kb.dongTuKichBan('Một hai ba. Bốn năm sáu bảy tám chín mười. Mười một.'), 25, 30).cues!;
    check('băng dán sát đuôi (co nhịp) nằm gọn thân clip, không chồng', loiLuatLane(dan, 30) === null);
    const segCo = { ...seg, subtitles: { cues: dan } } as VideoSegment;
    const o = lane.oPhuDeTrongTam([segCo], 0, 1e9);
    check(`lane vẽ ĐỦ ${dan.length} ô (không ô nào bị luật «sau đuôi» giấu)`, o.length === dan.length);
    const assRa = pd.sinhAss(dan);
    check('`sinhAss` ra đủ số dòng Dialogue', (assRa.match(/^Dialogue:/gm) ?? []).length === dan.length);
    const doc = buildProjectDocument({ ...useStore.getState(), segments: [segCo] } as never);
    const docLai = parseProjectDocument(JSON.stringify(doc));
    const cuesLai = docLai.segments?.[0]?.subtitles?.cues;
    check('lưu dự án rồi mở lại ⇒ băng giữ nguyên (bộ đọc `docBangPhuDe` không bỏ cue nào)', JSON.stringify(cuesLai) === JSON.stringify(dan), JSON.stringify(cuesLai)?.slice(0, 120));
  }

  console.log('\n─── G · IDENTITY');
  {
    const req = { wavPath: '/t/a.wav', modelPath: '/m/x.bin', outPrefix: '/t/a', ngonNgu: 'vi', tenRieng: [{ tim: 'a', thay: 'Ánh' }] };
    const moi = JSON.stringify(pd.buildNgheArgs(req));
    const cu = CU_ML;
    check(`argv whisper: cây trước mục (194feee0) ghi \`-ml ${cu}\` literal ⇒ nay \`-ml\` đọc hằng chung và ra ĐÚNG chuỗi ấy`, moi.includes(`"-ml","${cu}"`), `${cu} · ${moi}`);
    const panel = readFileSync(join(APP, 'src', 'cut', 'components', 'PhuDeInspector.tsx'), 'utf8');
    const panelMa = panel.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const soCua = (panelMa.match(/updateSegment\([^)]*subtitles/g) ?? []).length;
    check(`panel ghi cue qua MỘT cửa (\`ghiBang\`): ${soCua} lời gọi \`updateSegment(…subtitles…)\` trong mã — lời dán/nhập không đẻ đường ghi thứ hai`, soCua === 1 && /ghiBang\(\{ \.\.\.\(bangNay \?\? \{\}\), cues: kq\.cues \}\)/.test(panelMa) && /ghiBang\(\{ \.\.\.\(bang \?\? \{\}\), cues: cuesMoi \}\)/.test(panelMa));
  }

  console.log('\n─── H · PANEL THẬT (jsdom, tiếng Việt)');
  {
    win.Element.prototype.scrollIntoView = function () {};
    const st = useStore.getState();
    st.clearAll();
    useStore.setState({ segments: [clip({ id: 's1', startTime: 0, endTime: 60, timelineStart: 10, tag: 's1' })], selectedSegmentId: 's1', currentTime: 15 });
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(PhuDeInspector))); });
    const nutFile = host.querySelector('[data-testid="phu-de-nhap-file"]') as HTMLElement | null;
    const nutDan = host.querySelector('[data-testid="phu-de-dan-loi"]') as HTMLElement | null;
    check(`hai nút mới trong nhóm Phụ đề, tiếng Việt: «${nutFile?.textContent}» · «${nutDan?.textContent}»`,
      !!nutFile && !!nutDan && nutFile.textContent === dich('Import .srt / .ass') && nutDan.textContent === dich('Paste words') && nutFile.closest('[data-phu-de-nhom="nghe"]') !== null);
    check('chưa bấm ⇒ không khung dán, không cue', !host.querySelector('[data-phu-de-nhom="dan"]') && !useStore.getState().segments[0].subtitles);
    await act(async () => { bamTrai(win, nutDan!); });
    const oChu = host.querySelector('textarea[data-phu-de-loi-dan]') as HTMLTextAreaElement | null;
    check('bấm «Dán lời» ⇒ khung dán mở (ô chữ + thanh nhịp đọc)', !!oChu && !!host.querySelector('input[type="range"][data-phu-de-cps]'));
    const setter = Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(oChu, 'Anh hứa yêu em. Mãi mãi 3.5 đời.');
      oChu!.dispatchEvent(new win.Event('input', { bubbles: true }));
    });
    const xem = host.querySelector('[data-phu-de-xem-dan]')?.textContent ?? '';
    check(`dòng xem trước nói số dòng + mốc bắt đầu = đầu phát (thước 15 ⇒ giây 5 của clip): «${xem}»`, xem.startsWith('2 dòng') && xem.endsWith('từ 0:05'));
    const truocUndo = useStore.getState().undoStack.length;
    await act(async () => { bamTrai(win, host.querySelector('[data-testid="phu-de-tao-dong"]') as HTMLElement); });
    const cues = useStore.getState().segments[0].subtitles?.cues ?? [];
    check(`«Tạo dòng phụ đề» ⇒ 2 cue từ giây 5, «3.5» nguyên: ${JSON.stringify(cues.map((c) => c.chu))}`, cues.length === 2 && cues[0].batDau === 5 && cues[1].chu === 'Mãi mãi 3.5 đời.');
    check(`MỘT bước ⌘Z tên «${dich('Paste script as subtitles')}»`, useStore.getState().undoStack.length === truocUndo + 1 && useStore.getState().historyLabel === 'Paste script as subtitles', `${useStore.getState().historyLabel}`);
    check('khung dán tự đóng, dòng trạng thái nói «Đã thêm 2 dòng.»', !host.querySelector('[data-phu-de-nhom="dan"]') && (host.querySelector('[data-phu-de-trang-thai]')?.textContent ?? '') === dich('Added {n} lines.', { n: 2 }));
    await act(async () => { useStore.getState().undo(); });
    check('⌘Z ⇒ clip về đúng trạng thái KHÔNG có phụ đề', !useStore.getState().segments[0].subtitles);

    // Nhập file qua ô <input type=file> thật của panel.
    const oFile = host.querySelector('input[type="file"][data-phu-de-o-file]') as HTMLInputElement | null;
    check('ô chọn file chỉ nhận .srt/.ass/.ssa', oFile?.getAttribute('accept') === '.srt,.ass,.ssa');
    const srt = pd.vietSrt([{ batDau: 1, ketThuc: 2, chu: 'Một' }, { batDau: 2, ketThuc: 3.5, chu: 'Hai' }, { batDau: 70, ketThuc: 72, chu: 'Ngoài' }]);
    const file = new File([srt], 'loi.srt', { type: 'application/x-subrip' });
    Object.defineProperty(oFile, 'files', { configurable: true, get: () => [file] });
    await act(async () => { oFile!.dispatchEvent(new win.Event('change', { bubbles: true })); });
    for (let i = 0; i < 20 && !useStore.getState().segments[0].subtitles; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    const nhap = useStore.getState().segments[0].subtitles?.cues ?? [];
    const tt = host.querySelector('[data-phu-de-trang-thai]')?.textContent ?? '';
    check(`chọn file ⇒ 2 dòng vào băng, câu trạng thái nói cả dòng bị bỏ: «${tt}»`, nhap.length === 2 && tt.includes(dich('Imported {n} lines from {name}.', { n: 2, name: 'loi.srt' })) && tt.includes(dich('{n} lines fall outside this clip and were left out.', { n: 1 })));
    check(`bước ⌘Z tên «${dich('Import subtitles')}»`, useStore.getState().historyLabel === 'Import subtitles');
    await act(async () => { root.unmount(); });
    host.remove();
  }

  console.log('\n─── I · ĐO (không chấm; máy đang chạy các làn khác)');
  {
    const cau = 'Tôi, Trần Hoàng Minh Khôi, nhận em Nguyễn Thị Phương Thảo làm vợ và hứa sẽ giữ lòng chung thủy với em. ';
    const loi = cau.repeat(50); // ~5 000 ký tự
    const lap = (n: number, f: () => void) => { const t0 = performance.now(); for (let i = 0; i < n; i += 1) f(); return (performance.now() - t0) / n; };
    const tDong = lap(50, () => kb.dongTuKichBan(loi));
    const dong = kb.dongTuKichBan(loi);
    const cu = Array.from({ length: 800 }, (_, i) => ({ batDau: i * 3, ketThuc: i * 3 + 2, chu: `dòng ${i}` }));
    const tDat = lap(200, () => kb.datKichBan(cu, dong, 100, 3000));
    const srt800 = enc(pd.vietSrt(cu));
    const seg = clip({ endTime: 3000 });
    const tNhap = lap(20, () => kb.nhapFilePhuDe('a.srt', srt800, seg));
    console.log(`  · tách + ngắt ${dem(loi)} ký tự ⇒ ${dong.length} dòng: ${tDong.toFixed(2)} ms/lần`);
    console.log(`  · đặt ${dong.length} dòng vào băng 800 cue: ${tDat.toFixed(3)} ms/lần`);
    console.log(`  · nhập .srt 800 cue (${srt800.length} byte): ${tNhap.toFixed(2)} ms/lần`);
  }

  console.log(`\n${failed === 0 ? '✓' : '✗'} check:cut:kichban — ${passed} đạt, ${failed} trượt`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
