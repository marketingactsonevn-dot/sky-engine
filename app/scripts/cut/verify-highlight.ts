/**
 * GATE: HIGHLIGHT TỰ ĐỘNG (mũi C, 23/08/2026).
 *
 *   npx tsx scripts/cut/verify-highlight.ts
 *
 * BA BẤT BIẾN mà gate này canh, và không cái nào `tsc` thấy được:
 *
 *   1. **ĐIỂM CẮT RƠI ĐÚNG NHỊP.** Trần nghiệm thu Đại ca đặt là 50 ms; bản này giữ nó bằng
 *      CẤU TRÚC (mọi mốc là hiệu hai phần tử của chính mảng `nhip[]`) nên số đo phải gần 0.
 *      Gate đo cả trên lưới ĐỀU lẫn lưới KHÔNG ĐỀU — lưới không đều là lưới nhạc thật, và nó
 *      là ca mà một phép «nhân BPM ra cho tiện» sẽ trượt còn lưới đều thì không.
 *   2. **MỘT BƯỚC HOÀN TÁC CHO CẢ LƯỢT DỰNG**, chạy trên STORE THẬT (`useStore` của Cut, không
 *      phải một bản mock): `undoStack` dài thêm đúng 1, và một `undo()` trả về đúng danh sách
 *      clip + danh sách nhạc trước đó.
 *   3. **TẤT ĐỊNH THEO HẠT GIỐNG.** Cùng hạt giống ⇒ cùng bố cục (nếu không thì «Dựng lại»
 *      không quay lại được, và mọi phép thử dưới đây thành phép thử đôi khi đỏ). Hạt giống
 *      KHÁC ⇒ bố cục KHÁC — đối chứng, vì một hàm trả hằng số cũng «tất định».
 *
 * MỖI PHÉP THỬ CÓ ĐỐI CHỨNG. Luật mẫu-số-0 của repo: một phép thử không thể trượt thì tệ hơn
 * là không có phép thử.
 */
import {
  chiSoNhipGanNhat,
  chiSoVaoNhac,
  docPhanTich,
  keHoachNhip,
  lechNhipMs,
  luoiNhipDeu,
  nhipToiDaVua,
  raiTheoNhip,
  soNhipChoDoDai,
} from '../../src/cut/core/nhip';
import {
  QUET_CUA_GIAY,
  QUET_DIEM_SAN,
  apDiemQuet,
  boDau,
  diemLogTuChu,
  diemTong,
  doanDaiNhat,
  dungNhapHighlight,
  mulberry32,
  tuLieuKhaDung,
  ungVienTuClip,
  type CuaQuet,
} from '../../src/cut/core/chonCanh';
import { useStore } from '../../src/cut/store/useStore';
import type { MusicTrack, VideoSegment } from '../../src/cut/types';

let failed = 0;
let passed = 0;

function check(label: string, ok: boolean, detail: string): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label} — ${detail}`);
  }
}

/** Clip tối thiểu; các trường khác không hàm nào trong đường này đọc. */
function clip(id: string, batDau: number, dai: number, tag = id): VideoSegment {
  return {
    id,
    tag,
    startTime: batDau,
    endTime: batDau + dai,
    timelineStart: batDau,
    isRetained: true,
  } as VideoSegment;
}

/** Lưới ĐỀU 120 BPM. */
function luoiDeu(giay: number): number[] {
  return luoiNhipDeu(120, 0, giay);
}

/**
 * Lưới KHÔNG ĐỀU — mô phỏng nhạc thật có rubato: mỗi nhịp dao động ±4 % quanh 0,5 s.
 * Tất định (mulberry32 hạt giống cố định) để gate không bao giờ «đôi khi đỏ».
 */
function luoiRubato(giay: number): number[] {
  const rng = mulberry32(20260823);
  const ra: number[] = [];
  let t = 0.13;
  while (t <= giay) {
    ra.push(t);
    t += 0.5 * (1 + (rng() - 0.5) * 0.08);
  }
  return ra;
}

console.log('\n─── 1 · Kế hoạch nhịp: tổng đúng, cung bậc chậm → nhanh, trần tư liệu được tôn trọng');
{
  for (const n of [4, 7, 16, 31, 60, 121]) {
    const ke = keHoachNhip(n);
    const tong = ke.reduce((a, b) => a + b, 0);
    check(`kế hoạch ${n} nhịp cộng lại đúng ${n}`, tong === n, `cộng ra ${tong} (${ke.join('+')})`);
  }
  const ke = keHoachNhip(120);
  check(
    'cảnh mở dài hơn cảnh cao trào',
    ke[0] > ke[ke.length - 1],
    `mở ${ke[0]} nhịp, cuối ${ke[ke.length - 1]} nhịp`,
  );
  check('không cảnh nào dưới 2 nhịp', Math.min(...ke) >= 2, `ngắn nhất ${Math.min(...ke)}`);
  const keTran = keHoachNhip(120, 2);
  check(
    'trần tư liệu 2 nhịp thì không cảnh nào quá 2 nhịp',
    Math.max(...keTran) <= 2,
    `dài nhất ${Math.max(...keTran)}`,
  );
  // ĐỐI CHỨNG: không có trần thì phải CÓ cảnh dài hơn 2 — nếu không, tham số `tran` chỉ là
  // trang trí và phép thử ngay trên không đo được gì.
  check(
    'đối chứng — bỏ trần thì có cảnh dài hơn 2 nhịp',
    Math.max(...ke) > 2,
    `dài nhất vẫn ${Math.max(...ke)}`,
  );
  check('dưới 2 nhịp thì không dựng gì', keHoachNhip(1).length === 0, 'vẫn trả về kế hoạch');
}

console.log('\n─── 2 · ĐIỂM CẮT RƠI ĐÚNG NHỊP (trần nghiệm thu 50 ms)');
for (const [ten, luoi] of [
  ['lưới đều 120 BPM', luoiDeu(240)],
  ['lưới rubato ±4%', luoiRubato(240)],
] as const) {
  const b0 = chiSoVaoNhac({ bpm: 120, tinCay: 1, nhip: luoi, nhipManh: [], thoiLuong: 240 }, 0);
  const soNhip = soNhipChoDoDai(luoi, b0, 30);
  const { moc, doDaiCanh } = raiTheoNhip(luoi, b0, keHoachNhip(soNhip));
  check(`${ten}: rải được ít nhất 5 cảnh`, moc.length >= 5, `chỉ ${moc.length} cảnh`);

  // Mọi mốc VÀO và mọi mốc RA đều phải nằm trên lưới. Đo trên trục FILE NHẠC (mốc timeline
  // cộng lại điểm vào `luoi[b0]`), vì đó chính là trục người nghe nghe thấy.
  let lechMax = 0;
  for (let i = 0; i < moc.length; i += 1) {
    lechMax = Math.max(lechMax, lechNhipMs(luoi, moc[i] + luoi[b0]));
    lechMax = Math.max(lechMax, lechNhipMs(luoi, moc[i] + doDaiCanh[i] + luoi[b0]));
  }
  check(`${ten}: lệch nhịp tối đa ≤ 50 ms`, lechMax <= 50, `lệch ${lechMax.toFixed(3)} ms`);
  check(`${ten}: thực tế gần như bằng 0`, lechMax < 1e-6, `lệch ${lechMax.toExponential(2)} ms`);

  // Clip liền nhau: mốc cảnh sau = mốc cảnh trước + độ dài cảnh trước.
  let hoLon = 0;
  for (let i = 1; i < moc.length; i += 1) {
    hoLon = Math.max(hoLon, Math.abs(moc[i] - (moc[i - 1] + doDaiCanh[i - 1])));
  }
  check(`${ten}: các cảnh nối liền nhau`, hoLon < 1e-9, `hở ${hoLon}`);

  const tong = doDaiCanh.reduce((a, b) => a + b, 0);
  check(`${ten}: tổng ≈ 30 s`, Math.abs(tong - 30) <= 1.0, `tổng ${tong.toFixed(2)} s`);
}

console.log('\n─── 3 · ĐỐI CHỨNG: một phép rải LÀM ẨU thì gate này phải bắt được');
{
  const luoi = luoiRubato(120);
  const b0 = 0;
  // Cách làm ẩu kinh điển: nhân BPM trung bình ra thay vì đọc chính mảng `nhip[]`. Trên lưới
  // đều nó đúng; trên lưới rubato nó trôi dần — và đó là lưới của nhạc thật.
  const bpmTb = 60 / ((luoi[luoi.length - 1] - luoi[0]) / (luoi.length - 1));
  const chuKy = 60 / bpmTb;
  const mocAu = Array.from({ length: 20 }, (_, i) => i * 4 * chuKy);
  const lechAu = Math.max(...mocAu.map((m) => lechNhipMs(luoi, m + luoi[b0])));
  check(
    'phép rải "nhân BPM ra" TRƯỢT trên lưới rubato (nếu không, thước này mù)',
    lechAu > 50,
    `chỉ lệch ${lechAu.toFixed(1)} ms — thước không nhạy, phép thử trên vô nghĩa`,
  );
}

console.log('\n─── 4 · Chọn cảnh: tất định theo hạt giống, và hạt giống khác cho bố cục khác');
{
  const segs = Array.from({ length: 12 }, (_, i) =>
    clip(`s${i}`, i * 30, 20, i % 3 === 0 ? 'Close-up: trao nhẫn' : `Cảnh ${i}`),
  );
  const uv = ungVienTuClip(segs);
  check('ứng viên được sinh ra', uv.length >= 12, `chỉ ${uv.length}`);

  const luoi = luoiDeu(120);
  const { moc, doDaiCanh } = raiTheoNhip(luoi, 0, keHoachNhip(soNhipChoDoDai(luoi, 0, 30)));
  const a = dungNhapHighlight(uv, moc, doDaiCanh, 12345);
  const b = dungNhapHighlight(uv, moc, doDaiCanh, 12345);
  const c = dungNhapHighlight(uv, moc, doDaiCanh, 999);

  const vet = (k: typeof a) => k.clips.map((s) => `${s.startTime.toFixed(3)}`).join(',');
  check('cùng hạt giống ⇒ cùng bố cục', vet(a) === vet(b), 'hai lượt khác nhau');
  check('hạt giống khác ⇒ bố cục khác', vet(a) !== vet(c), 'hai hạt giống cho cùng một bố cục');
  check('không phải dùng lại đoạn nào', a.soLanDungLai === 0, `dùng lại ${a.soLanDungLai} lần`);

  // Độ dài clip PHẢI đúng bằng độ dài kế hoạch — cắt ngắn một cảnh là phá bất biến 1 âm thầm.
  let lechDai = 0;
  a.clips.forEach((s, i) => {
    lechDai = Math.max(lechDai, Math.abs(s.endTime - s.startTime - doDaiCanh[i]));
  });
  check('độ dài mỗi clip đúng bằng khoảng nhịp', lechDai < 1e-9, `lệch ${lechDai}`);

  // `timelineStart` lấy từ lưới, `startTime` lấy từ tư liệu — hai nguồn, không bao giờ gán chéo.
  const ganCheo = a.clips.some((s, i) => s.timelineStart !== moc[i]);
  check('timelineStart lấy từ lưới nhịp, không phải từ startTime', !ganCheo, 'có clip gán chéo');
  // Tra theo BIÊN chứ không theo tag: mười hai clip thử có tag trùng nhau (ba clip cùng mang
  // «Close-up: trao nhẫn»), nên tra bằng tên là tra nhầm đoạn — và một phép thử tra nhầm thì
  // báo đỏ cho một cái đúng, đúng loại phép thử làm người ta thôi tin cả bộ gate.
  const trongBien = a.clips.every((s) =>
    segs.some((g) => s.startTime >= g.startTime - 1e-9 && s.endTime <= g.endTime + 1e-9),
  );
  check('mọi clip nằm trong biên tư liệu của nó', trongBien, 'có clip cắt ra ngoài đoạn gốc');
  // ĐỐI CHỨNG: một clip bịa nằm giữa hai đoạn phải TRƯỢT phép trên.
  const bia = { startTime: 25, endTime: 35 };
  check(
    'đối chứng — clip nằm giữa hai đoạn thì phép trên bắt được',
    !segs.some((g) => bia.startTime >= g.startTime - 1e-9 && bia.endTime <= g.endTime + 1e-9),
    'phép kiểm biên không nhạy',
  );

  // Ưu tiên log: cảnh «trao nhẫn» (5 điểm) phải có mặt trong bản nháp.
  const coNhan = a.clips.some((s) => s.tag.includes('trao nhẫn'));
  check('cảnh có từ khoá log điểm cao được chọn', coNhan, 'không cảnh nào từ clip trao nhẫn');
}

console.log('\n─── 5 · Pool nghèo: dùng lại được ĐẾM, không giấu');
{
  const segs = [clip('one', 0, 10, 'Cảnh duy nhất')];
  const uv = ungVienTuClip(segs);
  const luoi = luoiDeu(60);
  const { moc, doDaiCanh } = raiTheoNhip(luoi, 0, keHoachNhip(soNhipChoDoDai(luoi, 0, 30), 4));
  const kq = dungNhapHighlight(uv, moc, doDaiCanh, 7);
  check('vẫn dựng được từ một đoạn duy nhất', kq.clips.length >= 5, `chỉ ${kq.clips.length} clip`);
  check('số lần dùng lại được báo ra', kq.soLanDungLai > 0, 'báo 0 trong khi chỉ có một đoạn');
  check(
    'mọi clip vẫn nằm trong đoạn 10 s',
    kq.clips.every((s) => s.startTime >= -1e-9 && s.endTime <= 10 + 1e-9),
    'có clip vượt biên',
  );
}

console.log('\n─── 6 · Chấm điểm log: khớp cả có dấu lẫn không dấu, và biết nói KHÔNG');
{
  check('bỏ dấu', boDau('Trao Nhẫn — Cô Dâu') === 'trao nhan — co dau', boDau('Trao Nhẫn — Cô Dâu'));
  check('«trao nhẫn» ăn điểm', diemLogTuChu('Close-up: trao nhẫn') > 0, 'không điểm');
  check(
    'không dấu vẫn ăn đúng ngần ấy điểm',
    diemLogTuChu('Close-up: trao nhan') === diemLogTuChu('Close-up: trao nhẫn'),
    'hai biến thể ra hai điểm khác nhau',
  );
  check('chuỗi vô nghĩa không ăn điểm', diemLogTuChu('zzz qqq') === 0, 'ăn điểm oan');
  check('rỗng không ăn điểm', diemLogTuChu(undefined, '') === 0, 'ăn điểm oan');
}

console.log('\n─── 7 · Lưới nhịp: tìm mốc gần nhất, đọc JSON engine, từ chối rác');
{
  const luoi = luoiDeu(10);
  check('mốc gần nhất của 1,49 là 1,5', Math.abs(luoi[chiSoNhipGanNhat(luoi, 1.49)] - 1.5) < 1e-9, 'sai mốc');
  check('mốc gần nhất của 0 là 0', chiSoNhipGanNhat(luoi, 0) === 0, 'sai mốc');
  check('mốc gần nhất của 999 là mốc cuối', chiSoNhipGanNhat(luoi, 999) === luoi.length - 1, 'sai mốc');
  check('lưới rỗng trả -1', chiSoNhipGanNhat([], 3) === -1, 'không trả -1');
  check('bpm 0 không sinh lưới bịa', luoiNhipDeu(0, 0, 60).length === 0, 'bịa ra lưới');
  check('pha 3,7 s ở 120 BPM quy về 0,2 s', Math.abs(luoiNhipDeu(120, 3.7, 5)[0] - 0.2) < 1e-9, 'không quy pha');

  const tot = docPhanTich({ bpm: 120, tinCay: 0.9, nhip: [0, 0.5, 1], nhipManh: [0], thoiLuong: 1 });
  check('JSON đúng hình dạng thì đọc được', tot !== null, 'trả null');
  check('thiếu trường ⇒ null', docPhanTich({ bpm: 120 }) === null, 'nhận bừa');
  check(
    'lưới không tăng nghiêm ngặt ⇒ null',
    docPhanTich({ bpm: 120, tinCay: 1, nhip: [0, 0.5, 0.4], nhipManh: [], thoiLuong: 1 }) === null,
    'nhận một lưới lộn xộn',
  );
  check(
    'NaN ⇒ null',
    docPhanTich({ bpm: NaN, tinCay: 1, nhip: [], nhipManh: [], thoiLuong: 1 }) === null,
    'nhận NaN',
  );
}

console.log('\n─── 8 · Kho tư liệu: đo được thì mới nói được');
{
  const segs = [clip('a', 0, 20), clip('b', 100, 40)];
  const uv = ungVienTuClip(segs);
  check('tổng tư liệu đếm theo ĐOẠN, không theo cửa', Math.abs(tuLieuKhaDung(uv) - 60) < 1e-9, `${tuLieuKhaDung(uv)}`);
  check('đoạn dài nhất là 40 s', Math.abs(doanDaiNhat(uv) - 40) < 1e-9, `${doanDaiNhat(uv)}`);
  const boQua = ungVienTuClip([clip('x', 0, 0.5)]);
  check('đoạn ngắn hơn 1,2 s bị bỏ', boQua.length === 0, `nhận ${boQua.length} ứng viên`);
  const khongGiu = ungVienTuClip([{ ...clip('y', 0, 20), isRetained: false }]);
  check('clip đã bỏ KEEP không vào kho', khongGiu.length === 0, `nhận ${khongGiu.length}`);
  const thanhNguon = ungVienTuClip([{ ...clip('z', 0, 20), isSource: true, isRetained: false }]);
  check('thanh nguồn VẪN vào kho (chưa nhập log thì nó là tư liệu duy nhất)', thanhNguon.length > 0, 'bị bỏ');
}

console.log('\n─── 9 · MỘT BƯỚC HOÀN TÁC, trên STORE THẬT');
{
  const store = useStore.getState();
  store.clearAll();

  // Trạng thái «trước»: ba clip của log + một bed nhạc người dựng tự kéo vào.
  const truoc = [clip('p1', 0, 40, 'Chuẩn bị'), clip('p2', 40, 40, 'Trao nhẫn'), clip('p3', 80, 40, 'Tiệc')];
  store.setSegments(truoc);
  const bedCu: MusicTrack = {
    id: 'm-cu',
    title: 'bed cũ',
    audioUrl: 'blob:x',
    startTime: 0,
    duration: 10,
    volume: 0.8,
    isMuted: false,
  };
  store.addMusicTrack(bedCu);

  const sauKhiChuanBi = useStore.getState();
  const sauUndo = sauKhiChuanBi.undoStack.length;
  const vetTruoc = sauKhiChuanBi.segments.map((s) => s.id).join(',');

  // Lượt dựng — ĐÚNG chuỗi mà `HighlightPanel.dung()` chạy.
  const uv = ungVienTuClip(sauKhiChuanBi.segments);
  const luoi = luoiDeu(120);
  const { moc, doDaiCanh } = raiTheoNhip(luoi, 0, keHoachNhip(soNhipChoDoDai(luoi, 0, 30)));
  const ketQua = dungNhapHighlight(uv, moc, doDaiCanh, 4242);

  const s2 = useStore.getState();
  s2.beginHistoryTransaction('Build highlight');
  s2.setSegments(ketQua.clips);
  s2.addMusicTrack({
    id: 'm-hl',
    title: 'nhạc highlight',
    audioUrl: 'blob:y',
    startTime: 0,
    duration: ketQua.tongDoDai,
    volume: 0.8,
    isMuted: false,
    bpm: 120,
    nhip: luoi,
  });
  s2.setSelectedSegmentId(ketQua.clips[0].id);
  s2.endHistoryTransaction();

  const sau = useStore.getState();
  check(
    'cả lượt dựng chỉ thêm ĐÚNG MỘT bước hoàn tác',
    sau.undoStack.length === sauUndo + 1,
    `thêm ${sau.undoStack.length - sauUndo} bước`,
  );
  check('timeline đã là bản nháp', sau.segments.length === ketQua.clips.length, `${sau.segments.length} clip`);
  check('bed highlight đã lên timeline', sau.musicTracks.some((m) => m.id === 'm-hl'), 'không thấy bed');
  check('nhịp đi theo bed', (sau.musicTracks.find((m) => m.id === 'm-hl')?.nhip?.length ?? 0) === luoi.length, 'mất lưới');

  useStore.getState().undo();
  const veCu = useStore.getState();
  check(
    'MỘT undo trả lại đúng danh sách clip cũ',
    veCu.segments.map((s) => s.id).join(',') === vetTruoc,
    `về ${veCu.segments.map((s) => s.id).join(',')}`,
  );
  check(
    'MỘT undo cũng gỡ bed highlight, giữ bed cũ',
    veCu.musicTracks.length === 1 && veCu.musicTracks[0].id === 'm-cu',
    `còn ${veCu.musicTracks.map((m) => m.id).join(',')}`,
  );
  // ĐỐI CHỨNG: undo lần nữa phải đi TIẾP về trước — nếu không thì phép trên đo một ngăn xếp chết.
  useStore.getState().undo();
  check(
    'đối chứng — undo lần nữa vẫn đi tiếp về trước',
    useStore.getState().musicTracks.length === 0,
    'ngăn xếp lịch sử không nhúc nhích',
  );
  useStore.getState().clearAll();
}

console.log('\n─── 9b · TRẦN NHỊP THEO TƯ LIỆU: không khe nào bị bỏ trống');
{
  // Lưới rubato + đoạn tư liệu ngắn: đúng ca mà một trần đo-ở-một-chỗ sẽ hụt và để lại khe hở.
  const luoi = luoiRubato(180);
  const b0 = 0;
  for (const daiNhat of [1.0, 1.6, 2.4, 5.0, 30]) {
    const soNhip = soNhipChoDoDai(luoi, b0, 30);
    const tran = nhipToiDaVua(luoi, b0, soNhip, daiNhat);
    // Mọi khoảng `tran` nhịp trong tầm dùng phải VỪA đoạn dài nhất — đó là định nghĩa của trần.
    let khoangDaiNhat = 0;
    for (let i = b0; i + tran <= b0 + soNhip && i + tran < luoi.length; i += 1) {
      khoangDaiNhat = Math.max(khoangDaiNhat, luoi[i + tran] - luoi[i]);
    }
    check(
      `đoạn dài nhất ${daiNhat}s ⇒ trần ${tran} nhịp và mọi khoảng ${tran} nhịp đều vừa`,
      tran === 2 || khoangDaiNhat <= daiNhat + 1e-9,
      `khoảng dài nhất ${khoangDaiNhat.toFixed(3)}s > ${daiNhat}s`,
    );

    // Và phép rải thật với trần ấy không được bỏ một khe nào.
    const segs = [clip('m', 0, Math.max(daiNhat, 1.3), 'Master')];
    const uv = ungVienTuClip(segs);
    if (uv.length === 0) continue;
    const { moc, doDaiCanh } = raiTheoNhip(luoi, b0, keHoachNhip(soNhip, tran));
    const kq = dungNhapHighlight(uv, moc, doDaiCanh, 31337);
    check(
      `đoạn dài nhất ${daiNhat}s ⇒ không khe nhịp nào bị bỏ trống`,
      kq.soCanhBoQua === 0,
      `bỏ ${kq.soCanhBoQua}/${moc.length} khe`,
    );
  }
  // ĐỐI CHỨNG: cố tình dùng trần QUÁ TAY (8 nhịp) với tư liệu 1,3 s ⇒ phải bỏ khe, và bộ đếm
  // phải nói ra. Nếu ca này vẫn báo 0 thì `soCanhBoQua` là một con số trang trí.
  {
    const soNhip = soNhipChoDoDai(luoi, b0, 30);
    const { moc, doDaiCanh } = raiTheoNhip(luoi, b0, keHoachNhip(soNhip, 8));
    const uv = ungVienTuClip([clip('n', 0, 1.3, 'Master')]);
    const kq = dungNhapHighlight(uv, moc, doDaiCanh, 1);
    check(
      'đối chứng — trần quá tay thì khe bỏ trống ĐƯỢC ĐẾM, không giấu',
      kq.soCanhBoQua > 0,
      'báo 0 khe bỏ trống trong khi tư liệu 1,3 s không thể chứa cảnh 4 s',
    );
  }
}

console.log('\n─── 10 · Không có gì thì không dựng bừa');
{
  const luoi = luoiDeu(60);
  const { moc, doDaiCanh } = raiTheoNhip(luoi, 0, keHoachNhip(soNhipChoDoDai(luoi, 0, 30)));
  check('kho rỗng ⇒ không clip nào', dungNhapHighlight([], moc, doDaiCanh, 1).clips.length === 0, 'dựng bừa');
  const uv = ungVienTuClip([clip('a', 0, 20)]);
  check('lưới rỗng ⇒ không clip nào', dungNhapHighlight(uv, [], [], 1).clips.length === 0, 'dựng bừa');
  check('lưới rỗng thì rải ra rỗng', raiTheoNhip([], 0, [4]).moc.length === 0, 'rải bừa');
}

console.log('\n─── 11 · V7 QUÉT CHUYỂN ĐỘNG: trộn đúng trọng số, và KHÔNG quét thì Y HỆT mốc cũ');
{
  /* ĐƯỜNG LÙI LÀ MỘT ĐẲNG THỨC, không phải lời hứa: không quét (map rỗng) thì kho giữ nguyên
     THAM CHIẾU từng phần tử và bản dựng trùng từng mốc với bản chưa từng đi qua apDiemQuet. */
  const segs = Array.from({ length: 12 }, (_, i) => clip(`s${i}`, i * 30, 20, `Cảnh ${i}`));
  const uv = ungVienTuClip(segs);
  const luoi = luoiDeu(120);
  const { moc, doDaiCanh } = raiTheoNhip(luoi, 0, keHoachNhip(soNhipChoDoDai(luoi, 0, 30)));
  const vet = (k: ReturnType<typeof dungNhapHighlight>) =>
    k.clips.map((s) => `${s.startTime.toFixed(3)}@${s.timelineStart.toFixed(3)}`).join(',');

  const khongQuet = apDiemQuet(uv, new Map());
  check(
    'không quét ⇒ từng ứng viên giữ nguyên THAM CHIẾU',
    khongQuet.length === uv.length && khongQuet.every((x, i) => x === uv[i]),
    'apDiemQuet với map rỗng đã chép/đổi ứng viên',
  );
  check(
    'không quét ⇒ bản dựng trùng từng mốc với mốc cũ (cùng hạt giống)',
    vet(dungNhapHighlight(khongQuet, moc, doDaiCanh, 12345)) ===
      vet(dungNhapHighlight(uv, moc, doDaiCanh, 12345)),
    'đường lùi đã chết: không quét mà bố cục vẫn đổi',
  );

  /* TRỌNG SỐ GHIM CỨNG: log + động×4 + sáng×2. Ai đổi trọng số là phép này đỏ — đổi phải là một
     quyết định nói ra, không phải một cú tiện tay. */
  const mau = { ...uv[0], diemLog: 3, diemDong: 0.5, diemSang: 0.25 };
  check(
    'trọng số điểm tổng đúng: log + động×4 + sáng×2',
    Math.abs(diemTong(mau) - (3 + 0.5 * 4 + 0.25 * 2)) < 1e-12,
    `diemTong ra ${diemTong(mau)}`,
  );

  /* Lượt quét giả: động CAO đúng vùng clip s5 (150–170 s), thấp mọi chỗ khác; sáng 128 đều. */
  const cuaSo: CuaQuet[] = [];
  for (let t = 0; t < 360; t += QUET_CUA_GIAY) {
    cuaSo.push({ t, dong: t >= 150 && t < 170 ? 40 : 1, sang: 128 });
  }
  const daQuet = apDiemQuet(uv, new Map([['', cuaSo]]));

  const trongVungDong = daQuet.filter((x) => x.tam >= 152 && x.tam <= 168);
  check(
    'chuyển động cực đại bị hạ còn 0,45 (không để rung máy thắng mọi cảnh)',
    trongVungDong.length > 0 && trongVungDong.every((x) => Math.abs(x.diemDong - 0.45) < 1e-9),
    trongVungDong.map((x) => x.diemDong.toFixed(3)).join(','),
  );
  check(
    'ứng viên đã quét không bao giờ về 0 (0 = CHƯA QUÉT, thang điểm giữ nghĩa)',
    daQuet.every((x) => x.diemDong >= QUET_DIEM_SAN && x.diemSang >= QUET_DIEM_SAN),
    'có ứng viên đã quét mang điểm 0',
  );
  const diemPhoiSang128 = 1 - Math.abs(128 / 255 - 0.52) / 0.48;
  check(
    'độ sáng 128 gần trung tính nên được điểm phơi sáng cao',
    daQuet.every((x) => Math.abs(x.diemSang - diemPhoiSang128) < 1e-9),
    daQuet[0].diemSang.toFixed(3),
  );
  const chaySang = apDiemQuet(uv, new Map([['', [{ t: 0, dong: 1, sang: 255 }]]]));
  check(
    'cháy trắng bị hạ xuống sàn thay vì được coi là cảnh sáng tốt',
    chaySang.every((x) => x.diemSang === QUET_DIEM_SAN),
    chaySang[0].diemSang.toFixed(3),
  );

  const dungQuet = dungNhapHighlight(daQuet, moc, doDaiCanh, 12345);
  check(
    'bản dựng sau quét ƯU TIÊN cảnh động: có clip cắt từ vùng 150–170 s',
    dungQuet.clips.some((s) => s.startTime >= 150 - 1e-9 && s.endTime <= 170 + 1e-9),
    'không clip nào từ vùng động nhất',
  );
  // ĐỐI CHỨNG: quét phải ĐỔI bố cục so với không quét (cùng hạt giống) — nếu không, điểm quét
  // là một con số trang trí và cả mục 11 này không đo gì.
  check(
    'đối chứng — quét đổi bố cục so với không quét, cùng hạt giống',
    vet(dungQuet) !== vet(dungNhapHighlight(uv, moc, doDaiCanh, 12345)),
    'điểm quét không ảnh hưởng lựa chọn cảnh',
  );

  /* File tĩnh tuyệt đối (mọi cửa dong = 0): vẫn là ĐÃ QUÉT — điểm sàn, không phải 0. */
  const tinh = apDiemQuet(uv, new Map([['', [{ t: 0, dong: 0, sang: 60 }]]]));
  check(
    'file tĩnh tuyệt đối ⇒ điểm sàn, vẫn phân biệt được với «chưa quét»',
    tinh.every((x) => x.diemDong === QUET_DIEM_SAN),
    tinh[0].diemDong.toFixed(4),
  );

  /* Nguồn KHÔNG có trong map (quét dở dang / nguồn phụ chưa quét) thì giữ nguyên tham chiếu. */
  const uvHaiNguon = [...uv, { ...uv[0], sourceId: 'nguon-b', goc: 'khac' }];
  const chiQuetChinh = apDiemQuet(uvHaiNguon, new Map([['', cuaSo]]));
  check(
    'nguồn chưa quét giữ nguyên tham chiếu, nguồn đã quét có điểm',
    chiQuetChinh[chiQuetChinh.length - 1] === uvHaiNguon[uvHaiNguon.length - 1] &&
      chiQuetChinh[0] !== uvHaiNguon[0],
    'điểm rò giữa các nguồn',
  );

  /* Quét ngắn hơn file (ffmpeg chỉ đo được nửa đầu): ứng viên ngoài vùng lấy cửa GẦN NHẤT,
     không rơi về «chưa quét». */
  const quetNua = apDiemQuet(uv, new Map([['', cuaSo.slice(0, 5)]]));
  const xa = quetNua.find((x) => x.tam > 100);
  check(
    'ứng viên ngoài vùng quét được lấy cửa gần nhất, không rơi về 0',
    !!xa && xa.diemDong >= QUET_DIEM_SAN,
    xa ? xa.diemDong.toFixed(4) : 'không có ứng viên xa',
  );
}

if (passed === 0) {
  console.log('\n✗ không phép thử nào chạy — chính gate này đã hỏng');
  process.exit(1);
}
console.log(`\n${failed === 0 ? '✓' : '✗'} highlight: ${passed} đạt, ${failed} trượt`);
process.exit(failed === 0 ? 0 : 1);
