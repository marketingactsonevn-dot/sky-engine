/**
 * GATE: NHÓM GỘP LÀ MỘT KHỐI LIỀN KỀ.
 *
 * Lệnh của Đại ca 20/08: «tôi đã merge clip 1 vs clip 2 nhưng tôi vẫn có thể move clip 3 chèn vào
 * giữa, đây là một lỗi UX/UI nghiêm trọng». Một nhóm gộp ra MỘT file liền mạch, nên trên timeline
 * nó cũng phải là một khối; có clip lạ nằm giữa hai mảnh thì màn hình đang nói dối về thứ sắp
 * được render.
 *
 * VÌ SAO PHẢI CÓ MÁY CANH, KHÔNG THỂ TRÔNG VÀO MẮT NGƯỜI: bất biến này do BỐN chỗ cùng giữ —
 * `mergeSelectedSegments` (gom vùng chọn rời rạc về sát nhau rồi mới gộp — từ 5.3, 01/09, nó
 * không còn từ chối), `hopMergeGroup` (clip lạ nhảy qua trọn cụm khi magnet bật), cầm một
 * thành viên là kéo TRỌN nhóm (`SegmentCard`, DOM — gate này không chạm), và phép kẹp «nhóm chắn
 * như một thân» ở nhánh magnet tắt. Gỡ bất kỳ chỗ nào thì `tsc` vẫn xanh, mọi gate cũ vẫn xanh, và lỗ hổng chỉ lộ ra
 * khi có người kéo đúng cú kéo ấy trên bản cài.
 *
 * Gate này kiểm hàm THUẦN và CHÍNH store action — không đụng DOM nên chạy thẳng trong Node, không
 * cần trình duyệt, không có thời gian chờ, không có cú kéo mô phỏng nào để mà nói dối.
 *
 * MỖI PHÉP THỬ ĐỀU CÓ ĐỐI CHỨNG: một phép thử không thể trượt thì tệ hơn là không có (luật
 * mẫu-số-0 của repo) — nên ở đây luôn kèm ca «đáng lẽ phải khác» để chứng minh phép đo có nhạy.
 */
import { readFileSync } from 'node:fs';
import { hopMergeGroup } from '../../src/cut/components/Timeline/snapping';
import { buildExportScript } from '../../src/cut/services/mediaExportService';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import { addInsDigestOf, attachedAddInIds } from '../../src/cut/core/addInCoverage';
import { useStore } from '../../src/cut/store/useStore';
import { timelineOrder } from '../../src/cut/core/vungChon';
import { mergeOrderOf, pendingSegments, segmentFingerprint } from '../../src/cut/core/fingerprint';
import type { VideoSegment } from '../../src/cut/types';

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

/** Clip tối thiểu đủ cho các hàm dưới; các trường khác không ai đọc trong đường này. */
function clip(id: string, start: number, dur: number, group?: string): VideoSegment {
  return {
    id,
    tag: id,
    timelineStart: start,
    startTime: 0,
    endTime: dur,
    isRetained: true,
    mergeGroupId: group,
  } as VideoSegment;
}

console.log('\n─── Clip LẠ phải nhảy qua trọn cụm, không dừng được ở giữa');
{
  // Hàng xóm của clip đang kéo: A(g1) rồi B(g1). Khe giữa chúng là chỉ số 1 — khe BẤT HỢP LỆ.
  const groups = ['g1', 'g1'];
  const centres = [1, 3];

  const ganA = hopMergeGroup(1, groups, centres, 1.4, undefined);
  const ganB = hopMergeGroup(1, groups, centres, 2.6, undefined);
  check('nghiêng về mảnh đầu ⇒ ra TRƯỚC cụm (0)', ganA === 0, `trả ${ganA}`);
  check('nghiêng về mảnh cuối ⇒ ra SAU cụm (2)', ganB === 2, `trả ${ganB}`);
  check('không lối nào trả về khe giữa cụm (1)', ganA !== 1 && ganB !== 1, 'vẫn rơi vào giữa cụm');

  // ĐỐI CHỨNG: khe giữa hai clip THƯỜNG thì không được đụng vào.
  const thuong = hopMergeGroup(1, [undefined, undefined], centres, 2, undefined);
  check('khe giữa hai clip thường ⇒ giữ nguyên', thuong === 1, `trả ${thuong}`);
  // ĐỐI CHỨNG: hai clip cạnh nhau thuộc HAI nhóm khác nhau thì khe giữa chúng là hợp lệ.
  const haiNhom = hopMergeGroup(1, ['g1', 'g2'], centres, 2, undefined);
  check('khe giữa hai nhóm KHÁC nhau ⇒ giữ nguyên', haiNhom === 1, `trả ${haiNhom}`);
  // Nhóm không liền kề (dự án lưu trước luật 20/08) phải thoái hoá êm, không ném.
  const cu = hopMergeGroup(1, ['g1', undefined, 'g1'], [1, 3, 5], 2, undefined);
  check('dữ liệu cũ không liền kề ⇒ không ném, không kẹt', Number.isFinite(cu), `trả ${cu}`);
}

console.log('\n─── THÀNH VIÊN thả được vào giữa hai anh em — cụm của MÌNH được miễn trừ hop');
{
  /*
   * Sửa 20/08: hopMergeGroup không biết clip đang kéo là AI, nên thành viên nhóm ≥3 mảnh kéo
   * vào khe giữa hai anh em cũng bị ném về đầu/cuối cụm — không bao giờ đặt được a2 giữa a3-a4,
   * và một cú rê quá ngưỡng 4px thả lại chỗ cũ cũng đổi thứ tự mảnh ⇒ fingerprint stale oan.
   * Hàng xóm của a2 trong nhóm [a1,a2,a3,a4]: a1,a3,a4 — toàn 'g1'.
   */
  const groups: (string | undefined)[] = ['g1', 'g1', 'g1'];
  const centres = [1, 3, 5];

  const giua34 = hopMergeGroup(2, groups, centres, 4, 'g1');
  check('thành viên thả vào giữa hai anh em (khe 2) ⇒ giữ nguyên', giua34 === 2, `trả ${giua34}`);
  const veChoCu = hopMergeGroup(1, groups, centres, 2, 'g1');
  check('rê nhẹ rồi thả lại khe cũ (1) ⇒ giữ nguyên, không đổi thứ tự mảnh', veChoCu === 1, `trả ${veChoCu}`);
  // ĐỐI CHỨNG: cùng khe ấy nhưng clip đang kéo là NGƯỜI LẠ thì vẫn bị ném ra khỏi cụm.
  const nguoiLa = hopMergeGroup(2, groups, centres, 4, undefined);
  check('cùng khe, clip lạ ⇒ vẫn bị ném khỏi cụm', nguoiLa === 0 || nguoiLa === 3, `trả ${nguoiLa}`);
  // ĐỐI CHỨNG: thành viên nhóm KHÁC rơi vào cụm này cũng không được miễn trừ.
  const nhomKhac = hopMergeGroup(2, groups, centres, 4, 'g2');
  check('cùng khe, thành viên nhóm khác ⇒ vẫn bị ném', nhomKhac === 0 || nhomKhac === 3, `trả ${nhomKhac}`);
}

console.log('\n─── PULL TOGETHER phải DỒN THẬT — nhóm sinh ra không được có clip lạ kẹp giữa');
{
  /*
   * Sửa 20/08: bản cũ đưa mảng vừa splice cho packTimeline, mà packTimeline xếp theo
   * `timelineStart` CŨ nên phép splice bị huỷ ngay — chọn A và C quanh B, «Pull together and
   * merge» xong vẫn A,B,C và nhóm {A,C} ra đời với B kẹp giữa. Chạy qua CHÍNH store action chứ
   * không qua bản sao logic, để test không thể xanh trong khi mã thật đỏ.
   */
  const truocDo = useStore.getState();
  useStore.setState({
    segments: [clip('A', 0, 10), clip('B', 10, 10), clip('C', 20, 10)],
    selectedSegmentIds: ['A', 'C'],
    mainTrackMagnet: true,
  });
  const chay = useStore.getState().mergeSelectedSegments();
  const segs = useStore.getState().segments;
  const thuTu = timelineOrder(segs).map((s) => s.id).join(',');
  const viTri = (id: string) => timelineOrder(segs).findIndex((s) => s.id === id);
  check('action nhận vùng chọn rời rạc A,C', chay === true, 'trả false');
  check('A và C liền nhau sau khi dồn', Math.abs(viTri('A') - viTri('C')) === 1, `thứ tự ${thuTu}`);
  check('C được kéo về cạnh A, B bị đẩy ra sau', thuTu === 'A,C,B', `thứ tự ${thuTu}`);
  check(
    'timelineStart được gán lại khít khe (0,10,20)',
    timelineOrder(segs).map((s) => s.timelineStart).join(',') === '0,10,20',
    `ra ${timelineOrder(segs).map((s) => s.timelineStart).join(',')}`,
  );
  check(
    'cả A lẫn C cùng một nhóm mới, B đứng ngoài',
    Boolean(segs.find((s) => s.id === 'A')?.mergeGroupId) &&
      segs.find((s) => s.id === 'A')?.mergeGroupId === segs.find((s) => s.id === 'C')?.mergeGroupId &&
      !segs.find((s) => s.id === 'B')?.mergeGroupId,
    'nhóm gán sai thành viên',
  );
  // 5.3 (01/09) ĐẢO CHIỀU phép cũ: «Selection không liền nhau được tự gom sát khi merge» — dồn
  // là việc của chính lệnh merge, KHÔNG còn là việc của magnet. Magnet tắt vẫn phải gom và giữ
  // thứ tự tương đối; phép cũ («magnet tắt ⇒ từ chối») là hợp đồng đã bị Đại ca bác bằng feedback.
  useStore.setState({
    segments: [clip('A', 0, 10), clip('B', 10, 10), clip('C', 20, 10)],
    selectedSegmentIds: ['A', 'C'],
    mainTrackMagnet: false,
  });
  const chayTatMagnet = useStore.getState().mergeSelectedSegments();
  const thuTuTatMagnet = timelineOrder(useStore.getState().segments).map((s) => s.id).join(',');
  check('magnet tắt ⇒ VẪN gom sát và gộp (hợp đồng 5.3)', chayTatMagnet === true, 'từ chối');
  check('…và thứ tự vẫn A,C,B — B bị đẩy ra sau', thuTuTatMagnet === 'A,C,B', `thứ tự ${thuTuTatMagnet}`);
  useStore.setState(truocDo, true);
}

console.log('\n─── TẮT KEEP một mảnh nhóm ĐÃ CẮT phải làm anh em nó stale — file _GOP đổi nội dung');
{
  /*
   * Sửa 20/08: buildExportPlan LOẠI mảnh tắt KEEP khỏi pieces của file gộp, tức MỘT file phụ
   * thuộc isRetained của NHIỀU clip — mà fingerprint bản cũ không nhìn thấy tập retained, nên
   * tắt KEEP mảnh B của nhóm [A,B,C] đã-cắt xong là pendingSegments rỗng: PipelineBar báo khớp
   * đĩa trong khi file _GOP còn nguyên footage đã bỏ.
   */
  const keepClip = (id: string, start: number, group?: string, retained = true): VideoSegment =>
    ({ ...clip(id, start, 10, group), isRetained: retained }) as VideoSegment;
  // Mũi O 21/08: fingerprint nhận digest add-in (luật giao nhau). Phép thử này không đặt overlay
  // hay nhạc nào lên timeline nên digest luôn rỗng — cùng hình dạng lời gọi với app thật.
  // Ô 14 (30/08): con dấu nhận thêm thiết lập toàn lô. Phép thử này nói về KEEP của nhóm gộp nên
  // hai vế dùng CÙNG `DEFAULT_RENDER_SETTINGS` — số hạng thiết lập triệt tiêu, phép đo giữ nguyên
  // ý nghĩa cũ. Cặp phép cho chính ô 14 nằm ở gate riêng `check:cut:condau`.
  const dauCua = (segs: VideoSegment[]) =>
    Object.fromEntries(
      segs.map((s) => [
        s.id,
        segmentFingerprint(
          s,
          mergeOrderOf(s, segs),
          addInsDigestOf(s, attachedAddInIds(segs), [], []),
          DEFAULT_RENDER_SETTINGS,
        ),
      ]),
    );
  const lucCat = [keepClip('A', 0, 'g1'), keepClip('B', 10, 'g1'), keepClip('C', 20, 'g1')];
  const dau = dauCua(lucCat);

  const tatB = [keepClip('A', 0, 'g1'), keepClip('B', 10, 'g1', false), keepClip('C', 20, 'g1')];
  const pending = pendingSegments(tatB, dau, [], [], DEFAULT_RENDER_SETTINGS)
    .map((s) => s.id)
    .join(',');
  check('tắt KEEP B ⇒ A và C stale', pending === 'A,C', `pending = [${pending}]`);

  // ĐỐI CHỨNG: bật lại như cũ thì không ai stale — không được stale oan.
  const batLai = pendingSegments(lucCat, dau, [], [], DEFAULT_RENDER_SETTINGS)
    .map((s) => s.id)
    .join(',');
  check('giữ nguyên KEEP ⇒ không ai stale', batLai === '', `pending = [${batLai}]`);
  // ĐỐI CHỨNG: KEEP của clip THƯỜNG vẫn được xử lý riêng — tắt nó không stale ai.
  const thuongCat = [keepClip('X', 0), keepClip('Y', 10)];
  const dauThuong = dauCua(thuongCat);
  const tatY = pendingSegments(
    [keepClip('X', 0), keepClip('Y', 10, undefined, false)],
    dauThuong,
    [],
    [],
    DEFAULT_RENDER_SETTINGS,
  );
  check('tắt KEEP clip thường ⇒ không ai stale oan', tatY.length === 0, `pending = [${tatY.map((s) => s.id)}]`);
}

console.log('\n─── MULTI-SOURCE (5.3, 01/09): nhóm gộp ĐƯỢC trộn hai file nguồn — và phải ÉP re-encode');
{
  /*
   * ĐẢO CHIỀU phép 20/08 («store phải TỪ CHỐI nhóm xuyên nguồn»). Feedback 01/09: «không merge
   * được clip của source 1 với source 2» là lỗi, nên 5.3 cho phép — với điều kiện KHÔNG concat
   * copy mù: `duToanNhomGop` (engine/nhomGop.ts) ép mọi mảnh `precise` khi `inputCount > 1`, tức
   * chuẩn hoá về một profile rồi mới nối. Hai phép: store TẠO nhóm, và kế hoạch ÉP precise.
   * Đi qua CHÍNH mergeSelectedSegments của store thật, không qua bản mô phỏng.
   */
  const cross = [
    { ...clip('mA', 0, 10), sourceId: undefined },
    { ...clip('mB', 10, 10), sourceId: 'nguon_khac' },
  ] as VideoSegment[];
  useStore.setState({ segments: cross, selectedSegmentIds: ['mA', 'mB'] });
  check(
    'mergeSelectedSegments CHẤP NHẬN hai clip khác nguồn (hợp đồng 5.3)',
    useStore.getState().mergeSelectedSegments() === true,
    'từ chối — feedback 01/09 đòi merge xuyên nguồn phải chạy',
  );
  {
    const segsXuyen = useStore.getState().segments;
    const gA = segsXuyen.find((s) => s.id === 'mA')?.mergeGroupId;
    const gB = segsXuyen.find((s) => s.id === 'mB')?.mergeGroupId;
    check('…và hai clip cùng một nhóm', Boolean(gA) && gA === gB, `${gA} · ${gB}`);
    const maNhomGop = readFileSync(new URL('../../src/cut/engine/nhomGop.ts', import.meta.url), 'utf8');
    check(
      'kế hoạch nhóm ÉP precise khi nhóm bắc qua >1 file nguồn (không concat copy mù)',
      /const mustPrecise =\s*\n?\s*inputCount > 1 \|\|/.test(maNhomGop),
      'không thấy `inputCount > 1 ||` trong mustPrecise của duToanNhomGop',
    );
  }
  // ĐỐI CHỨNG: cùng nguồn (cùng sourceId tường minh) thì vẫn gộp được như mọi khi.
  const same = [
    { ...clip('mC', 0, 10), sourceId: 'nguon_khac' },
    { ...clip('mD', 10, 10), sourceId: 'nguon_khac' },
  ] as VideoSegment[];
  useStore.setState({ segments: same, selectedSegmentIds: ['mC', 'mD'] });
  check(
    'cùng nguồn thì vẫn gộp được (đối chứng)',
    useStore.getState().mergeSelectedSegments() === true,
    'từ chối oan một nhóm hợp lệ',
  );
  useStore.setState({ segments: [], selectedSegmentIds: [] });
}

console.log('\n─── EXPORT_SCRIPT không được NÓI DỐI về nhóm gộp — nay nó CẮT ĐƯỢC, và phải cắt ĐÚNG');
{
  /*
   * ── Lịch sử của phép thử này, vì nó đã ĐẢO CHIỀU một lần ────────────────────────────────
   * 24/08: buildScript chỉ gọi buildCutArgs với start/end CẤP TASK — với nhóm gộp đó là start
   *        mảnh đầu + end mảnh cuối theo NGUỒN (`pieces` bị bỏ qua), nên script sinh MỘT lệnh
   *        -ss…-to ôm trọn cả footage không ai chọn nằm giữa hai mảnh, exit 0, đúng tên file.
   *        Phép thử khi đó canh «buildExportScript phải NÉM».
   * 29/08 (mũi SCRIPT): ba thì của nhóm gộp thành hàm THUẦN dùng chung (engine/nhomGop.ts), nên
   *        script làm được đúng thứ app làm. «Phải ném» trở thành SAI — reel highlight là một
   *        nhóm gộp, và một gate canh lời từ chối ấy là một gate khoá luôn tính năng.
   *
   * Cái BẤT BIẾN thì không đổi và vẫn là thứ được canh ở đây: **script không bao giờ được sinh
   * ra một lệnh cắt liền một dải ôm cả khúc footage giữa hai mảnh.** Trước thì giữ nó bằng cách
   * từ chối; nay giữ nó bằng cách cắt hai mảnh riêng rồi nối.
   * buildExportScript là hàm THUẦN (không I/O) nên chạy thẳng trong Node như mọi phép thử ở đây.
   */
  const nguon = { path: '/tmp/master.mp4', name: 'master.mp4', sizeBytes: 1000 };
  // Hai mảnh GẦN NHAU trên timeline nhưng XA NHAU trong nguồn (0:10–0:20 và 5:00–5:10) — đúng
  // ca 4'40" footage lạ lọt vào giữa nếu script cắt một dải liền.
  const manh = (id: string, tlStart: number, srcStart: number, group?: string): VideoSegment =>
    ({
      id,
      tag: id,
      timelineStart: tlStart,
      startTime: srcStart,
      endTime: srcStart + 10,
      isRetained: true,
      mergeGroupId: group,
    }) as VideoSegment;
  const yeuCau = (group?: string) => ({
    source: nguon,
    segments: [manh('S1', 0, 10, group), manh('S2', 10, 300, group)],
    settings: DEFAULT_RENDER_SETTINGS,
    flavour: 'sh' as const,
  });

  const gop = buildExportScript(yeuCau('gs1'));
  const lenh = gop.contents.split('\n').filter((line) => line.startsWith('ffmpeg '));
  check('plan mang nhóm gộp ⇒ buildExportScript SINH RA script (không còn từ chối)',
    gop.contents.length > 0 && lenh.length > 0, 'script rỗng');
  check('đúng 3 lệnh ffmpeg: 2 mảnh + 1 concat (không nhạc ⇒ không có thì trộn)',
    lenh.length === 3, `đếm được ${lenh.length}: ${lenh.map((l) => l.slice(0, 40)).join(' | ')}`);
  /* PHÉP CANH CỐT LÕI — thứ mà lời từ chối 24/08 tồn tại để chặn. Mảnh 1 phải là [10,20) và
     mảnh 2 phải là [300,310); KHÔNG được có lệnh nào chạy từ 10 tới 310. */
  const daiLien = lenh.some((l) => /'-ss' '10\.000'/.test(l) && /'-to' '310\.000'/.test(l));
  check('KHÔNG có lệnh nào cắt một dải liền 10s→310s (4 phút 40 giây footage không ai chọn)',
    !daiLien, lenh.join('\n'));
  check('mảnh 1 cắt [10,20), mảnh 2 cắt [300,310) — hai lệnh riêng, đúng hai đoạn người dựng chọn',
    /'-ss' '10\.000'/.test(lenh[0]) && /'-to' '20\.000'/.test(lenh[0]) &&
      /'-ss' '300\.000'/.test(lenh[1]) && /'-to' '310\.000'/.test(lenh[1]),
    `${lenh[0]}\n${lenh[1]}`);
  check('lệnh cuối là concat demuxer -c copy, đích là file _GOP trong thư mục xuất',
    lenh[2].includes("'-f' 'concat'") && lenh[2].includes("'-safe' '0'") &&
      lenh[2].includes("'-c' 'copy'") && lenh[2].includes('_GOP'),
    lenh[2]);
  check('script tự dọn sân tạm ở cuối',
    gop.contents.includes("rm -rf '") && gop.contents.includes('_sky_gop_tmp'),
    'không thấy dòng dọn sân tạm');

  // ĐỐI CHỨNG (mẫu-số-0): cùng hai clip ấy KHÔNG gộp thì ra ĐÚNG 2 lệnh, không sân tạm, không
  // concat — chứng minh ba lệnh ở trên là do nhóm gộp chứ không phải do dữ liệu thử què.
  const khongGop = buildExportScript(yeuCau(undefined));
  const soLenh = khongGop.contents.split('\n').filter((line) => line.startsWith('ffmpeg ')).length;
  check('đối chứng: không gộp ⇒ script ra bình thường, đúng 2 lệnh ffmpeg', soLenh === 2,
    `đếm được ${soLenh} lệnh ffmpeg`);
  check('đối chứng: không gộp ⇒ KHÔNG có sân tạm, KHÔNG có concat',
    !khongGop.contents.includes('_sky_gop_tmp') && !khongGop.contents.includes('-f concat'),
    'script thường bỗng mọc sân tạm');
  check('đối chứng: plan không gộp không mang pieces', khongGop.plan.items.every((i) => !i.pieces?.length),
    'plan thường bỗng mang pieces — phép thử trên mất nghĩa');

  /* LỜI TỪ CHỐI CÒN LẠI — thu hẹp, không biến mất: nguồn `web:` là handle của trình duyệt,
     không shell nào mở được, và mảnh của nhóm gộp không có đường lùi về `source.name`. */
  /* Nhóm bắc qua nguồn PHỤ — chỉ khi ấy `sourcePatchFor` mới gắn `inputPath` vào mảnh, và chỉ
     khi ấy chuỗi `web:` mới thật sự chảy được vào `-i`. Nguồn CHÍNH thì `sourcePath` đã hạ về
     `source.name` từ trước, nên nhóm một-nguồn của bản web KHÔNG bị từ chối oan — đó chính là
     điều phép ĐỐI CHỨNG ngay dưới đo. */
  const refWeb = { path: 'web:handle-2', name: 'phu.mp4', sizeBytes: 1000 };
  const webGop = (phuLaWeb: boolean) => ({
    source: { path: 'web:handle-1', name: 'master.mp4', sizeBytes: 1000 },
    segments: [
      { ...manh('W1', 0, 10, 'gs2'), sourceId: 'MAIN' } as VideoSegment,
      { ...manh('W2', 10, 300, 'gs2'), sourceId: 'PHU' } as VideoSegment,
    ],
    sources: [
      { id: 'MAIN', ref: { path: 'web:handle-1', name: 'master.mp4', sizeBytes: 1000 }, probe: null },
      { id: 'PHU', ref: phuLaWeb ? refWeb : { path: '/tmp/phu.mp4', name: 'phu.mp4', sizeBytes: 1000 }, probe: null },
    ],
    settings: DEFAULT_RENDER_SETTINGS,
    flavour: 'sh' as const,
  });
  let loiWeb: unknown = null;
  try {
    buildExportScript(webGop(true) as never);
  } catch (e) {
    loiWeb = e;
  }
  const cauWeb = loiWeb instanceof Error ? loiWeb.message : String(loiWeb ?? '');
  /* Câu từ chối đi qua `translate`, nên gate chạy ở ngôn ngữ nào thì đọc được câu ngôn ngữ ấy —
     phép dưới hỏi bằng cả hai, và hỏi CẢ HAI CHIỀU: có nói về NGUỒN, và KHÔNG còn nói «không
     cắt được nhóm gộp» (câu 24/08 nay là câu sai — nó khoá luôn reel highlight). */
  const noiVeNguon = /cannot open the sources|không mở được nguồn/.test(cauWeb);
  const conDoLoiChoNhomGop = /cannot cut merged groups|chưa cắt được nhóm gộp/.test(cauWeb);
  check('nhóm gộp từ nguồn `web:` VẪN bị từ chối — và câu từ chối nói đúng LÝ DO (nguồn), không đổ cho «nhóm gộp»',
    loiWeb !== null && noiVeNguon && !conDoLoiChoNhomGop,
    `câu báo: "${cauWeb}"`);
  check('câu từ chối gọi đúng TÊN FILE của nhóm', cauWeb.includes('_GOP'), `câu báo: "${cauWeb}"`);
  /* ĐỐI CHỨNG cho chính lời từ chối ấy (mẫu-số-0): đổi ĐÚNG MỘT thứ — nguồn phụ thành file thật
     trên đĩa — thì cùng nhóm gộp xuyên nguồn ấy phải RA script. Không có phép này thì «có ném»
     ở trên có thể đang ném vì một lý do khác hẳn và không ai biết. */
  let raDuoc: unknown = null;
  try {
    raDuoc = buildExportScript(webGop(false) as never);
  } catch (e) {
    raDuoc = e;
  }
  check('đối chứng: nguồn phụ là file THẬT ⇒ cùng nhóm xuyên nguồn ấy ra script bình thường',
    raDuoc !== null && !(raDuoc instanceof Error), String(raDuoc instanceof Error ? raDuoc.message : ''));
  /* Nhóm một-nguồn của bản WEB không được từ chối oan: `sourcePath` hạ về `source.name`, mảnh
     không mang `inputPath`, nên `-i 'master.mp4'` là thứ người chạy script đặt cạnh script. */
  let webMotNguon: unknown = null;
  try {
    webMotNguon = buildExportScript({
      source: { path: 'web:handle-1', name: 'master.mp4', sizeBytes: 1000 },
      segments: [manh('X1', 0, 10, 'gs3'), manh('X2', 10, 300, 'gs3')],
      settings: DEFAULT_RENDER_SETTINGS,
      flavour: 'sh' as const,
    } as never);
  } catch (e) {
    webMotNguon = e;
  }
  check('đối chứng: nhóm gộp MỘT nguồn của bản web KHÔNG bị từ chối oan (rơi về tên file)',
    !(webMotNguon instanceof Error), String(webMotNguon instanceof Error ? webMotNguon.message : ''));
}

console.log('');
if (failed > 0) {
  console.log(`✗ Nhóm gộp KHÔNG còn là một khối: ${failed} phép thử trượt (${passed} đạt).`);
  process.exit(1);
}
console.log(
  `✓ Nhóm gộp là một khối liền kề — ${passed} phép thử, gồm cả đối chứng cho từng luật ` +
    `(clip lạ nhảy qua cụm · thành viên thả giữa anh em · gộp vùng rời rạc thì gom sát).`,
);
