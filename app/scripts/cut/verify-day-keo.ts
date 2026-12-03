/**
 * GATE «ĐỘ DỜI KHI KÉO» (mũi TỐC ĐỘ TIMELINE, 12/09) — buộc bảng xem-trước vào cú thả thật.
 *
 * VÌ SAO PHẢI CÓ GATE NÀY. Mũi 12/09 lấy hai phép tính ra khỏi thân selector của `SegmentCard`
 * và đặt thành hàm thuần được nhớ (`core/dayKhiKeo.ts`, `core/nhomGop.ts`). Đó là ĐỔI HÌNH DẠNG
 * vòng lặp, và kiểu hỏng của nó IM LẶNG: thẻ trượt sai chỗ lúc kéo, hoặc nhảy một cái lúc thả,
 * hoặc huy hiệu MERGE đếm lệch một. Trước mũi này KHÔNG cổng nào canh hai phép tính ấy —
 * `check:selectors` chỉ hỏi selector có trả nguyên thuỷ không, `check:cut:args`/`check:cut:merge`/
 * `check:cut:keotay:app` đi đường khác. Đổi một lỗi ĐO ĐƯỢC lấy một lỗi KHÔNG ĐO ĐƯỢC thì không
 * phải tiến bộ, nên bảng mới phải đi kèm cái này.
 *
 * BỐN VẾ, và vế B là vế đắt nhất:
 *
 *   A · BẢNG = CÔNG THỨC GỐC, từng thẻ. Công thức cũ được chép NGUYÊN VĂN vào đây làm trọng tài
 *       (`daySoTham` bên dưới) và fuzz trên những hình track khó: có tiêu đề mục (`isGroup`), có
 *       thanh nguồn, có nguồn chưa đo xong (bề vẽ tạm 60 s), khối chọn RỜI kiểu ⌘-click clip 2 +
 *       clip 5, trùng `timelineStart`, `targetIndex` chạy khắp dải.
 *
 *   B · BẢNG = CÚ THẢ THẬT. Chú thích tại chỗ của công thức cũ tự nhận nó «chép đúng phép dồn
 *       `packTimelineByArrayOrder`» mà `endSegmentDrag` làm — nhưng chưa ai đo lời hứa ấy. Vế này
 *       chạy store THẬT: kéo, đọc độ dời bảng hứa, thả, rồi so với `timelineStart` thật sự đổi.
 *       Đây là thứ duy nhất buộc HAI vật cùng mang sự thật «clip này sẽ nằm đâu» lại với nhau
 *       (xem món nợ kiến trúc ghi ở đầu `core/dayKhiKeo.ts`).
 *
 *   C · ĐỘ PHỨC TẠP, đếm VIỆC chứ không bấm GIÂY. Cùng khuôn getter-có-sổ của
 *       `verify-cong-viec.ts`, same reason: a gate that goes red with machine load is a bad gate
 *       (§P-9 of `docs/BAY-CHUNG.md`).
 *       Một cú kéo 60 nhịp trên N thẻ mounted không được đọc `id` quá `TRAN_MOI_CLIP` lượt mỗi
 *       clip mỗi nhịp. Số đo thật ở N=120: đã vá 7,43 — thân O(N²) cũ 299,0 (gấp 40 lần). Vì sao
 *       trường được theo dõi là `id` chứ không `endTime`, xem chú thích trên sổ `dem`.
 *
 *   D · BẢNG NHÓM GỘP = hai selector cũ, và nạng nhớ không được nói dối khi mảng đổi.
 *
 * ĐỐI CHỨNG CHẠY TRONG SCRIPT MỖI LƯỢT (luật kho «mọi phép đo phải có đối chứng dương»). Bốn bản
 * LỖI được dựng lại ngay trong file và phải làm ĐỎ đúng vế canh chúng — một bàn đo không chứng
 * minh được mình có mắt thì con số nó in ra không có giá trị:
 *   · `nhom`  — dựng bảng theo kiểu «thấy `isGroup` thì `continue`» (bỏ tăng bộ đếm);
 *   · `khoa`  — nhớ theo `segments` thôi, quên `memberIds` ⇒ đổi khối chọn mà bảng đứng im;
 *   · `on2`   — giữ nguyên thân O(N²) ⇒ bộ đếm vế C phải vỡ trần;
 *   · `gopve` — bảng nhóm gộp lọc thêm `!isGroup` (vế của `moiNoi.ts`) ⇒ lệch số trên huy hiệu.
 *
 * Chạy: npx tsx scripts/cut/verify-day-keo.ts
 */

import { moMoiTruong } from './dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = false;
/* Cùng bốn cú vá môi trường của `do-muot.ts`/`verify-cong-viec.ts`, cùng lý do — chi tiết ở đó. */
win.HTMLMediaElement.prototype.pause = () => {};
win.HTMLMediaElement.prototype.load = () => {};
g.HTMLMediaElement = win.HTMLMediaElement;
win.Element.prototype.scrollTo = function () {};
win.requestAnimationFrame = (cb: any) => setTimeout(() => cb(Date.now()), 0);
win.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = win.requestAnimationFrame;
g.cancelAnimationFrame = win.cancelAnimationFrame;
Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', { get: () => 1400, configurable: true });
Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { get: () => 240, configurable: true });

const failures: string[] = [];
let soPhep = 0;
const check = (label: string, ok: boolean, detail = '') => {
  soPhep += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

const tick = () => new Promise((r) => setTimeout(r, 0));

/**
 * Sổ đếm lượt đọc.
 *
 * TRƯỜNG ĐƯỢC THEO DÕI LÀ `id`, KHÔNG PHẢI `endTime` — và đây là chỗ bàn đo suýt mù. Thân
 * selector cũ quét trọn mảng hai lượt, nhưng nó chỉ gọi `displayDuration` (tức chỉ chạm
 * `endTime`) trên các THÀNH VIÊN của khối — mà khối thường có đúng một mảnh. Đếm `endTime` vì thế
 * ra ~1,5 lượt/clip/nhịp cho CẢ hai thế giới: bộ đếm không phân biệt được O(N) với O(N²). Trường
 * mà cả hai vòng quét cũ chạm trên MỌI phần tử là `id` (`memberSet.has(item.id)` và
 * `item.id === segment.id`), nên `id` mới là thứ khai ra ai đang quét cả mảng. Đối chứng «on2»
 * bên dưới là thứ đã bắt được lỗi chọn trường này — đó chính là việc của một đối chứng dương.
 */
const dem = { id: 0 };

/**
 * Bộ sinh số giả ngẫu nhiên CÓ HẠT — fuzz phải lặp lại được, không thì một lượt đỏ là một lượt
 * không ai dựng lại nổi.
 */
function mtRand(hat: number): () => number {
  let s = hat >>> 0;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

type Seg = {
  id: string;
  tag: string;
  startTime: number;
  endTime: number;
  timelineStart: number;
  isRetained: boolean;
  color: string;
  overlayIds: string[];
  musicIds: string[];
  isSource?: boolean;
  isGroup?: boolean;
  mergeGroupId?: string;
  sourceId?: string;
};

/* ─────────────────────────────────────────────────────────────────────────────────────────────
   TRỌNG TÀI: ba thân hàm CŨ, chép nguyên văn từ `SegmentCard.tsx` trước mũi 12/09.
   Đây là định nghĩa của «đúng» trong file này. Đừng «dọn» chúng — sửa trọng tài là mất chỗ dựa.
   ───────────────────────────────────────────────────────────────────────────────────────────── */

/** `gapShiftSec` nguyên bản, O(N) mỗi thẻ ⇒ O(N²) mỗi nhịp. */
function daySoTham(
  segments: readonly Seg[],
  the: Seg,
  drag: { memberIds: string[]; targetIndex: number },
  beRongCua: (s: Seg) => number,
): number {
  if (drag.memberIds.includes(the.id)) return 0;
  if (the.isGroup) return 0;
  const memberSet = new Set(drag.memberIds);
  let width = 0;
  for (const item of segments) if (memberSet.has(item.id)) width += beRongCua(item);
  if (width === 0) return 0;
  let thanhVienTruoc = 0;
  let chiSoConLai = 0;
  for (const item of segments) {
    if (item.id === the.id) break;
    if (memberSet.has(item.id)) {
      thanhVienTruoc += beRongCua(item);
      continue;
    }
    chiSoConLai += 1;
  }
  const khoiChenTruoc = chiSoConLai >= drag.targetIndex ? width : 0;
  return khoiChenTruoc - thanhVienTruoc;
}

/** `gopThuMay` nguyên bản. */
function gopThuMaySoTham(segments: readonly Seg[], the: Seg): number {
  if (!the.mergeGroupId) return 0;
  const nhom = segments
    .filter((sg) => !sg.isSource && sg.mergeGroupId === the.mergeGroupId)
    .slice()
    .sort((a, b) => a.timelineStart - b.timelineStart);
  return nhom.findIndex((sg) => sg.id === the.id) + 1;
}

/** `gopTongSo` nguyên bản. */
function gopTongSoSoTham(segments: readonly Seg[], the: Seg): number {
  return the.mergeGroupId
    ? segments.filter((sg) => !sg.isSource && sg.mergeGroupId === the.mergeGroupId).length
    : 0;
}

/* ─────────────────────────────────────────────────────────────────────────────────────────────
   BỐN BẢN LỖI — đối chứng dương, dựng lại đúng con bug mà từng vế phải bắt được.
   ───────────────────────────────────────────────────────────────────────────────────────────── */

/** LỖI `nhom`: thấy tiêu đề mục thì `continue` — quên tăng bộ đếm `chiSoConLai`. */
function bangLoiNhom(
  segments: readonly Seg[],
  memberIds: readonly string[],
  beRongCua: (s: Seg) => number,
) {
  const bo = new Set(memberIds);
  const truoc = new Map<string, { thanhVienTruoc: number; chiSoConLai: number }>();
  let beRongKhoi = 0;
  let thanhVienTruoc = 0;
  let chiSoConLai = 0;
  for (const item of segments) {
    if (!truoc.has(item.id)) truoc.set(item.id, { thanhVienTruoc, chiSoConLai });
    if (item.isGroup) continue; // ← CON BUG
    if (bo.has(item.id)) {
      const w = beRongCua(item);
      beRongKhoi += w;
      thanhVienTruoc += w;
      continue;
    }
    chiSoConLai += 1;
  }
  return { beRongKhoi, truoc, cuoi: { thanhVienTruoc, chiSoConLai } };
}

/** LỖI `gopve`: lọc thêm `!isGroup` (vế của `moiNoi.ts`) thay vì chỉ `!isSource`. */
function bangLoiGopVe(segments: readonly Seg[]) {
  const theoNhom = new Map<string, Seg[]>();
  for (const sg of segments) {
    if (sg.isSource || sg.isGroup || !sg.mergeGroupId) continue; // ← CON BUG: thêm vế isGroup
    const bo = theoNhom.get(sg.mergeGroupId);
    if (bo) bo.push(sg);
    else theoNhom.set(sg.mergeGroupId, [sg]);
  }
  const thu = new Map<string, number>();
  const tong = new Map<string, number>();
  for (const [idNhom, bo] of theoNhom) {
    bo.sort((a, b) => a.timelineStart - b.timelineStart);
    tong.set(idNhom, bo.length);
    for (let i = 0; i < bo.length; i += 1) if (!thu.has(bo[i].id)) thu.set(bo[i].id, i + 1);
  }
  return { thu, tong };
}

async function main() {
  console.log('\n═══ ĐỘ DỜI KHI KÉO: bảng xem-trước phải nói đúng cái mà cú thả thật sự làm\n');

  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
  const { bangDayKhiKeo, dayChoThe } = await import('../../src/cut/core/dayKhiKeo');
  const { bangNhomGop } = await import('../../src/cut/core/nhomGop');
  const { displayDuration } = await import('../../src/cut/core/segmentQueries');

  const beRong = (s: Seg) => displayDuration(s as never);

  // ══ A · BẢNG = CÔNG THỨC GỐC, TỪNG THẺ, TRÊN NHỮNG HÌNH TRACK KHÓ ═══════════════════════
  console.log('─── A. bảng mới ↔ công thức gốc: fuzz từng thẻ trên track có tiêu đề mục, thanh nguồn, khối chọn RỜI');

  /** Một hình track ngẫu nhiên nhưng có hạt: 12 % tiêu đề mục, 6 % thanh nguồn (1/3 chưa đo xong). */
  function dungTrack(rnd: () => number, n: number): Seg[] {
    let moc = 0;
    return Array.from({ length: n }, (_, i) => {
      const r = rnd();
      const laGroup = r < 0.12;
      const laSource = !laGroup && r < 0.18;
      const chuaDo = laSource && rnd() < 0.34;
      const dai = chuaDo ? 0 : 1 + Math.floor(rnd() * 8);
      // 8 % số thẻ trùng `timelineStart` với thẻ trước — bẫy của phép sắp ổn định.
      const trung = i > 0 && rnd() < 0.08;
      const bd = trung ? Math.max(0, moc - dai) : moc;
      moc = bd + dai;
      return {
        id: `s-${i}`,
        tag: `Clip ${i}`,
        startTime: 0,
        endTime: dai,
        timelineStart: bd,
        isRetained: true,
        color: '#4f46e5',
        overlayIds: [],
        musicIds: [],
        ...(laGroup ? { isGroup: true as const } : {}),
        ...(laSource ? { isSource: true as const } : {}),
      };
    });
  }

  let soSanh = 0;
  let lechA = 0;
  let lechLoiNhom = 0;
  for (let hat = 1; hat <= 60; hat += 1) {
    const rnd = mtRand(hat * 7919);
    const n = 6 + Math.floor(rnd() * 40);
    const track = dungTrack(rnd, n);
    // Khối chọn: có lượt LIỀN KỀ, có lượt RỜI (⌘-click clip 2 + clip 5), có lượt rỗng.
    const soTv = Math.floor(rnd() * 4);
    const memberIds: string[] = [];
    if (soTv > 0) {
      if (rnd() < 0.5) {
        const bd = Math.floor(rnd() * Math.max(1, n - soTv));
        for (let k = 0; k < soTv; k += 1) memberIds.push(track[bd + k].id);
      } else {
        const daLay = new Set<number>();
        while (memberIds.length < soTv) {
          const j = Math.floor(rnd() * n);
          if (daLay.has(j)) continue;
          daLay.add(j);
          memberIds.push(track[j].id);
        }
      }
    }
    for (let targetIndex = -1; targetIndex <= n + 1; targetIndex += 1) {
      const drag = { memberIds, targetIndex };
      const bang = bangDayKhiKeo(track as never, memberIds);
      const bangXau = bangLoiNhom(track, memberIds, beRong);
      for (const the of track) {
        const cho = daySoTham(track, the, drag, beRong);
        const moi = drag.memberIds.includes(the.id) || the.isGroup
          ? 0
          : dayChoThe(bang, the.id, targetIndex);
        soSanh += 1;
        if (Math.abs(moi - cho) > 1e-9) lechA += 1;
        const xau = drag.memberIds.includes(the.id) || the.isGroup
          ? 0
          : bangXau.beRongKhoi === 0
            ? 0
            : (() => {
                const t = bangXau.truoc.get(the.id) ?? bangXau.cuoi;
                return (t.chiSoConLai >= targetIndex ? bangXau.beRongKhoi : 0) - t.thanhVienTruoc;
              })();
        if (Math.abs(xau - cho) > 1e-9) lechLoiNhom += 1;
      }
    }
  }
  check(`bảng mới khớp công thức gốc trên ${soSanh.toLocaleString('vi')} phép so — 0 thẻ lệch`, lechA === 0, `${lechA} thẻ lệch`);
  check(
    `ĐỐI CHỨNG DƯƠNG «nhom»: bản dựng bảng kiểu «thấy isGroup thì continue» làm LỆCH ${lechLoiNhom} thẻ ⇒ phép so A có mắt`,
    lechLoiNhom > 0,
    'bản lỗi vẫn khớp — phép so A đang mù, con số 0 lệch ở trên vô nghĩa',
  );

  // ══ ĐỐI CHỨNG «khoa»: nhớ theo `segments` thôi thì đổi khối chọn mà bảng đứng im ═════════
  {
    const rnd = mtRand(4242);
    const track = dungTrack(rnd, 20);
    const khoiMot = [track[3].id];
    const khoiHai = [track[3].id, track[9].id];
    const { nhoTheoThamChieu } = await import('../../src/cut/core/nhoTheoThamChieu');
    // Bản lỗi: khoá CHỈ theo `segments` — đúng cái bẫy mà điều 3 của `nhoTheoThamChieu` cảnh báo.
    let khoiHienTai: readonly string[] = khoiMot;
    const bangXau = nhoTheoThamChieu((segs: readonly Seg[]) => {
      const bo = new Set(khoiHienTai);
      let w = 0;
      for (const it of segs) if (bo.has(it.id)) w += beRong(it);
      return w;
    });
    const wMot = bangXau(track);
    khoiHienTai = khoiHai;
    const wHaiXau = bangXau(track);
    const wHaiDung = bangDayKhiKeo(track as never, khoiHai).beRongKhoi;
    check(
      'bảng thật: đổi khối chọn ⇒ bề rộng khối tính lại (khoá nhớ có `memberIds`)',
      Math.abs(wHaiDung - (beRong(track[3]) + beRong(track[9]))) < 1e-9,
      `${wHaiDung} ≠ ${beRong(track[3]) + beRong(track[9])}`,
    );
    check(
      'ĐỐI CHỨNG DƯƠNG «khoa»: bản khoá thiếu `memberIds` trả LẠI đáp án cũ khi đổi khối ⇒ phép so trên có mắt',
      Math.abs(wHaiXau - wMot) < 1e-9 && Math.abs(wHaiXau - wHaiDung) > 1e-9,
      `bản lỗi trả ${wHaiXau}, khối một ${wMot}, đúng ${wHaiDung}`,
    );
  }

  // ══ B · BẢNG = CÚ THẢ THẬT (store THẬT, magnet BẬT) ══════════════════════════════════════
  console.log('\n─── B. bảng hứa gì thì cú thả phải giao đúng thế — hai vật cùng mang một sự thật, nay có dây buộc');

  /**
   * Kéo một khối rồi THẢ, so độ dời bảng hứa với `timelineStart` thật sự đổi.
   *
   * Chỉ so những thẻ KHÔNG phải thành viên và KHÔNG phải tiêu đề mục — đúng tập mà công thức
   * nhận trách nhiệm (cả hai loại kia đều có đường tắt trả 0, và `reorderedSegments` ghim tiêu đề
   * mục tại chỗ theo luật riêng của nó).
   */
  const thuThaThat = async (nhan: string, track: Seg[], memberIds: string[], targetIndex: number) => {
    const st = useStore.getState();
    st.clearAll();
    useStore.setState({
      segments: track.map((s) => ({ ...s })) as never,
      mainTrackMagnet: true,
      undoStack: [],
      redoStack: [],
    });
    // Dồn khít trước, để đường cơ sở đúng cái mà bảng giả định (track đã dồn).
    const goc = useStore.getState().segments.map((s) => ({ id: s.id, bd: s.timelineStart }));
    useStore.setState({
      selectedSegmentIds: memberIds,
      selectedSegmentId: memberIds[0] ?? null,
    });
    useStore.getState().beginSegmentDrag(memberIds[0]);
    useStore.getState().updateSegmentDrag(120, targetIndex);
    const drag = useStore.getState().dragState!;
    const segsLucKeo = useStore.getState().segments;
    const bang = bangDayKhiKeo(segsLucKeo, drag.memberIds);
    const hua = new Map<string, number>();
    for (const s of segsLucKeo) {
      if (drag.memberIds.includes(s.id) || s.isGroup) continue;
      hua.set(s.id, dayChoThe(bang, s.id, drag.targetIndex));
    }
    useStore.getState().endSegmentDrag(true);
    const sau = new Map(useStore.getState().segments.map((s) => [s.id, s.timelineStart]));
    const bd = new Map(goc.map((x) => [x.id, x.bd]));
    let lech = 0;
    let toiDa = 0;
    for (const [id, d] of hua) {
      const that = (sau.get(id) ?? 0) - (bd.get(id) ?? 0);
      const sai = Math.abs(that - d);
      if (sai > 1e-6) lech += 1;
      toiDa = Math.max(toiDa, sai);
    }
    check(
      `${nhan}: ${hua.size} thẻ — bảng hứa đúng chỗ cú thả giao (lệch lớn nhất ${toiDa.toFixed(9)} s)`,
      lech === 0,
      `${lech}/${hua.size} thẻ lệch, lớn nhất ${toiDa}`,
    );
    return { lech, coSo: hua.size };
  };

  /** Track dồn khít, đều đặn, có hai tiêu đề mục xen giữa — hình của một log đã nhập. */
  const trackDeu = (n: number, viTriGroup: number[] = []): Seg[] => {
    let moc = 0;
    return Array.from({ length: n }, (_, i) => {
      const laGroup = viTriGroup.includes(i);
      const dai = laGroup ? 0 : 3 + (i % 4);
      const s: Seg = {
        id: `t-${i}`,
        tag: `Clip ${i}`,
        startTime: 0,
        endTime: dai,
        timelineStart: moc,
        isRetained: true,
        color: '#4f46e5',
        overlayIds: [],
        musicIds: [],
        ...(laGroup ? { isGroup: true as const } : {}),
      };
      if (!laGroup) moc += dai;
      return s;
    });
  };

  // Ca bắt buộc của người hoài nghi: track CÓ tiêu đề mục VÀ khối chọn RỜI (⌘-click clip 2 + 5).
  const trackB = trackDeu(14, [0, 7]);
  const r1 = await thuThaThat('một clip kéo sang phải', trackB, ['t-3'], 9);
  const r2 = await thuThaThat('một clip kéo sang trái', trackB, ['t-10'], 2);
  const r3 = await thuThaThat('khối RỜI (clip 2 + clip 5) kéo sang phải', trackB, ['t-2', 't-5'], 8);
  const r4 = await thuThaThat('khối RỜI kéo sang trái, vượt qua tiêu đề mục', trackB, ['t-9', 't-12'], 1);
  const r5 = await thuThaThat('khối LIỀN KỀ 3 mảnh kéo về đầu', trackB, ['t-8', 't-9', 't-10'], 1);
  const tongCoSoB = r1.coSo + r2.coSo + r3.coSo + r4.coSo + r5.coSo;
  check(
    `vế B có ĐỐI CHỨNG cơ sở: ${tongCoSoB} thẻ thật sự được so, không phải 0 (bàn đo rỗng cũng in «0 lệch»)`,
    tongCoSoB >= 40,
    `chỉ ${tongCoSoB} thẻ — kịch bản không chạm tới công thức, mọi số ở trên vô nghĩa`,
  );

  // Ca magnet TẮT: track có khe trống sẵn — kéo-thả đơn clip lẫn nhiều clip KHÔNG được dồn khít,
  // khớp 100% với lời hứa `gapShiftSec === 0` khi magnet tắt.
  {
    const trackCoKhe: Seg[] = [
      { id: 'g-0', tag: 'C0', startTime: 0, endTime: 4, timelineStart: 0, isRetained: true, color: '#4f46e5', overlayIds: [], musicIds: [] },
      { id: 'g-1', tag: 'C1', startTime: 0, endTime: 4, timelineStart: 10, isRetained: true, color: '#4f46e5', overlayIds: [], musicIds: [] },
      { id: 'g-2', tag: 'C2', startTime: 0, endTime: 4, timelineStart: 20, isRetained: true, color: '#4f46e5', overlayIds: [], musicIds: [] },
    ];
    for (const [nhan, memberIds, targetIdx] of [
      ['magnet TẮT (1 clip)', ['g-0'], 2],
      ['magnet TẮT (nhiều clip)', ['g-0', 'g-1'], 1],
    ] as const) {
      useStore.getState().clearAll();
      useStore.setState({
        segments: trackCoKhe.map((s) => ({ ...s })) as never,
        mainTrackMagnet: false,
        undoStack: [],
        redoStack: [],
      });
      useStore.getState().beginSegmentDrag(memberIds[0], [...memberIds]);
      useStore.getState().updateSegmentDrag(120, targetIdx);
      useStore.getState().endSegmentDrag(true);
      const byId = new Map(useStore.getState().segments.map((s) => [s.id, s.timelineStart]));
      const giuKhe = byId.get('g-0') === 0 && byId.get('g-1') === 10 && byId.get('g-2') === 20;
      check(`${nhan}: thả KHÔNG dồn khít, khớp gapShiftSec = 0`, giuKhe, JSON.stringify(Object.fromEntries(byId)));
    }
  }

  // ══ C · ĐỘ PHỨC TẠP: một cú kéo 60 nhịp không được quét lại cả mảng cho từng thẻ ══════════
  console.log('\n─── C. đếm việc: 60 nhịp updateSegmentDrag trên timeline THẬT, N thẻ mounted');

  const N = 120;
  const CLIP_SEC = 4;
  const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };

  /** Clip trông y hệt clip thật với mọi người đọc, nhưng `endTime` là getter có sổ. */
  function clipCoSo(i: number, sourceId: string): Record<string, unknown> {
    const seg: Record<string, unknown> = {
      tag: `Clip ${String(i + 1).padStart(3, '0')}`,
      startTime: i * CLIP_SEC,
      endTime: i * CLIP_SEC + CLIP_SEC,
      timelineStart: i * CLIP_SEC,
      isRetained: true,
      color: '#4f46e5',
      isSource: false,
      sourceId,
      overlayIds: [],
      musicIds: [],
    };
    const idThat = `seg-${i}`;
    Object.defineProperty(seg, 'id', {
      get() {
        dem.id += 1;
        return idThat;
      },
      enumerable: true,
      configurable: true,
    });
    return seg;
  }

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  root.render(React.createElement(Timeline));
  for (let i = 0; i < 200 && host.querySelectorAll('*').length < 20; i += 1) await tick();
  check('Timeline mount được', host.querySelectorAll('*').length >= 20, `${host.querySelectorAll('*').length} node`);

  const s0 = useStore.getState();
  s0.clearAll();
  s0.setSourceRef(A);
  s0.setProbe({
    durationSec: N * CLIP_SEC,
    startTimeSec: 0,
    sizeBytes: 1,
    formatName: 'mov,mp4',
    bitrateBps: 0,
    streams: [],
  });
  const sourceId = useStore.getState().sources[0].id;
  const lo = Array.from({ length: N }, (_, i) => clipCoSo(i, sourceId));
  useStore.setState({ segments: lo as never, undoStack: [], redoStack: [] });
  await tick();
  await tick();

  const theMounted = host.querySelectorAll('[data-seg-id]').length;
  check(
    `cả ${N} thẻ đều mounted (zoom mặc định không ảo hoá được ai — đúng ca dùng thật)`,
    theMounted === N,
    `${theMounted} thẻ — phép đếm dưới đây nói về một app khác`,
  );

  const NHIP = 60;
  /* TRẦN nằm GIỮA hai thế giới, không sát mép bên nào — cùng cách đặt trần của
     `verify-cong-viec.ts`. Số đo thật lúc dựng gate (N=120, 60 nhịp): đã vá ~1,0 lượt/clip/nhịp;
     thân selector cũ ~2N = ~240 lượt/clip/nhịp. Trần 8 gấp tám lần bên đã vá (một lượt vẽ thêm
     của React không làm đỏ oan) và nhỏ hơn ba mươi lần bên chưa vá (không thể lọt). */
  const TRAN_MOI_CLIP = 24;
  const TRAN = TRAN_MOI_CLIP * N * NHIP;

  const giua = lo[Math.floor(N / 2)].id as string;
  useStore.getState().beginSegmentDrag(giua);
  await tick();
  dem.id = 0;
  for (let i = 0; i < NHIP; i += 1) {
    useStore.getState().updateSegmentDrag(i * 3, Math.floor(N / 2) + (i % 5) - 2);
    await tick();
  }
  const demKeo = dem.id;
  useStore.getState().endSegmentDrag(false);
  await tick();
  check(
    `id đọc ${demKeo.toLocaleString('vi')} lượt = ${(demKeo / NHIP / N).toFixed(2)} lượt mỗi clip mỗi nhịp — dưới trần ${TRAN_MOI_CLIP}`,
    demKeo <= TRAN,
    `${demKeo} > ${TRAN}: có selector đang quét lại cả mảng segments cho từng thẻ (O(N²) mỗi nhịp đã quay lại)`,
  );

  /* ĐỐI CHỨNG DƯƠNG «on2»: chạy THÂN CŨ đúng số lượt mà app sẽ chạy (N thẻ × 60 nhịp) trên CHÍNH
     lô clip có sổ này, rồi xem bộ đếm. Nếu nó không vỡ trần thì trần đặt sai và con số xanh ở
     trên không chứng minh được gì. */
  dem.id = 0;
  const dragGia = { memberIds: [giua], targetIndex: 60 };
  for (let nhip = 0; nhip < NHIP; nhip += 1) {
    dragGia.targetIndex = 58 + (nhip % 5);
    for (const the of lo) daySoTham(lo as never, the as never, dragGia, beRong);
  }
  const demCu = dem.id;
  check(
    `ĐỐI CHỨNG DƯƠNG «on2»: thân O(N²) cũ đọc ${demCu.toLocaleString('vi')} lượt = ${(demCu / NHIP / N).toFixed(1)} lượt/clip/nhịp ⇒ VỠ trần ${TRAN_MOI_CLIP} ⇒ bộ đếm vế C có mắt`,
    demCu > TRAN,
    `${demCu} ≤ ${TRAN}: bộ đếm không phân biệt được O(N) với O(N²) — trần vô dụng`,
  );
  console.log(
    `    · độ lớn: ${(demCu / Math.max(1, demKeo)).toFixed(0)}× số lượt đọc, đúng hình bậc hai theo N=${N}`,
  );

  // ══ D · BẢNG NHÓM GỘP ════════════════════════════════════════════════════════════════════
  console.log('\n─── D. bảng nhóm gộp ↔ hai selector cũ, và nạng nhớ phải tươi khi mảng đổi');

  let soSanhD = 0;
  let lechD = 0;
  let lechGopVe = 0;
  for (let hat = 1; hat <= 40; hat += 1) {
    const rnd = mtRand(hat * 104729);
    const n = 5 + Math.floor(rnd() * 30);
    const track = dungTrack(rnd, n);
    // Gán nhóm gộp: có nhóm cụm 3, có ca MERGE-ALL, có mảnh mồ côi, có cả tiêu đề mục mang id nhóm.
    const kieu = hat % 3;
    track.forEach((s, i) => {
      if (kieu === 0 && rnd() < 0.5) s.mergeGroupId = `g-${Math.floor(i / 3)}`;
      else if (kieu === 1) s.mergeGroupId = 'g-all';
      else if (kieu === 2 && rnd() < 0.3) s.mergeGroupId = `g-${Math.floor(rnd() * 3)}`;
    });
    const bang = bangNhomGop(track as never);
    const xau = bangLoiGopVe(track);
    for (const the of track) {
      const choThu = gopThuMaySoTham(track, the);
      const choTong = gopTongSoSoTham(track, the);
      const moiThu = the.mergeGroupId ? (bang.thu.get(the.id) ?? 0) : 0;
      const moiTong = the.mergeGroupId ? (bang.tong.get(the.mergeGroupId) ?? 0) : 0;
      soSanhD += 2;
      if (moiThu !== choThu || moiTong !== choTong) lechD += 1;
      const xauThu = the.mergeGroupId ? (xau.thu.get(the.id) ?? 0) : 0;
      const xauTong = the.mergeGroupId ? (xau.tong.get(the.mergeGroupId) ?? 0) : 0;
      if (xauThu !== choThu || xauTong !== choTong) lechGopVe += 1;
    }
  }
  check(`bảng nhóm gộp khớp hai selector cũ trên ${soSanhD.toLocaleString('vi')} phép so — 0 thẻ lệch`, lechD === 0, `${lechD} thẻ lệch`);
  check(
    `ĐỐI CHỨNG DƯƠNG «gopve»: bản lọc thêm vế !isGroup (vế của moiNoi.ts) làm LỆCH ${lechGopVe} thẻ ⇒ phép so D có mắt`,
    lechGopVe > 0,
    'bản lỗi vẫn khớp — phép so D đang mù',
  );

  {
    const mocA: Seg[] = [
      { id: 'a', tag: 'a', startTime: 0, endTime: 4, timelineStart: 0, isRetained: true, color: '#1', overlayIds: [], musicIds: [], mergeGroupId: 'g1' },
      { id: 'b', tag: 'b', startTime: 0, endTime: 4, timelineStart: 4, isRetained: true, color: '#1', overlayIds: [], musicIds: [], mergeGroupId: 'g1' },
    ];
    const lan1 = bangNhomGop(mocA as never);
    const lan2 = bangNhomGop(mocA as never);
    check('nạng nhớ có chạy: cùng mảng ⇒ ĐÚNG cùng object trả về', lan1 === lan2, 'tính lại mỗi lượt — cache không ăn');
    const mocB = [...mocA, { ...mocA[0], id: 'c', timelineStart: -1 }];
    const lan3 = bangNhomGop(mocB as never);
    check(
      'nạng nhớ KHÔNG nói dối: mảng mới ⇒ đáp án tươi (c chen lên đầu ⇒ a thành mảnh 2/3)',
      lan3.thu.get('a') === 2 && lan3.tong.get('g1') === 3 && lan1.thu.get('a') === 1,
      `a=${lan3.thu.get('a')} tong=${lan3.tong.get('g1')} (lượt cũ a=${lan1.thu.get('a')})`,
    );
  }

  // ══ TỔNG KẾT ═════════════════════════════════════════════════════════════════════════════
  console.log(`\n${failures.length === 0 ? '✓ XANH' : '✗ ĐỎ'} — ${soPhep} phép thử, ${failures.length} hỏng`);
  if (failures.length > 0) {
    for (const f of failures) console.log(`   ✗ ${f}`);
    process.exit(1);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
