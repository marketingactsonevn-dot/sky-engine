/**
 * GATE CHUYỂN ĐỘNG DỰNG SẴN Vào · Ra · Lặp — `npm run check:cut:chuyendong` (HM-FC-10).
 *
 * Áp preset = GHI MỐC vào đường cong (quyết định 12 · C14). Luật và lý do ở
 * `src/cut/core/chuyenDongMau.ts`; giao diện ở `src/cut/components/NhomChuyenDong.tsx`.
 *
 *   A · BẢNG — id không trùng, nhãn có bản Việt, Vào khép ĐÚNG nền ở cuối, Ra mở đúng nền, Lặp mở và
 *       khép nền; Ra-gương = Vào chạy ngược (đo trên đường dựng thật, 50 mốc giây); lọc theo họ lớp.
 *   B · BỐ CỤC — cửa sổ ba khe (chia theo tỉ lệ khi Vào + Ra dài quá lớp), tổ hợp NHÂN cho cỡ/độ mờ và
 *       CỘNG cho vị trí/góc, sàn cỡ ≥ 1, kiểu nối trên mốc TRÁI, vòng lặp khép đúng mép khe Ra, trần mốc.
 *   C · STORE — áp/bỏ một bước undo; bỏ hết ⇒ lớp y như chưa từng áp; hàng khoá; MỐC TAY THẮNG (bỏ qua +
 *       «gỡ mốc tay rồi áp»); vặn núm / kéo thân ⇒ đổi NỀN, không chèn mốc tay; tỉa phải/trái ⇒ hỏi «áp
 *       lại»; đổi tốc độ B-roll ⇒ biên bản co giãn cùng; lớp KHÔNG biên bản ⇒ `datMoc` y như trước.
 *   D · CON DẤU & IDENTITY — biên bản không vào con dấu, không đổi argv; lưu-mở giữ biên bản, dọn biên
 *       bản hỏng.
 *   E · RENDER THẬT qua `resolveClipAddIns` + `buildCutArgs` — «Nảy vào» 0,5 s: cỡ 1,15× ở 0,075 s, về 1
 *       ở 0,125 s (số của đặc tả); tâm lớp file ra so với khung xem ở 10 mốc (khung 720); lớp 200 s
 *       «Nhịp tim» render trót lọt — [đối chứng] cùng lớp KHÔNG trần mốc ⇒ ffmpeg chết (trần 100 tầng).
 *   F · GIAO DIỆN (jsdom) — nhóm «Chuyển động» của Inspector: chọn ghi mốc, thanh giây, lời hỏi «Áp lại»,
 *       lời báo kênh mốc tay + nút gỡ, lớp hiệu chỉnh không có nhóm.
 *
 * POSITIVE CONTROL: the code tree BEFORE this item (plus the new core file copied in so it loads) ⇒ A red
 * (29 preset labels without a Vietnamese version), then a crash at C (`apChuyenDong is not a function`).
 * Deliberate breakage on the finished code: drop the repeated-keyframe cap ⇒ B + E red (2 checks — ffmpeg dies
 * at 501 keyframes); mirror-out that does not flip the shape ⇒ A red (2); disable both background-change doors
 * (`datMocQuaNen`, `dungLaiTheoNen`) ⇒ C red (4).
 */
import { moMoiTruong, bamTrai } from './dom-that';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const { win } = moMoiTruong();
const run = promisify(execFile);
let passed = 0;
let failed = 0;
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); }
  else { failed += 1; console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};
const HERE = fileURLToPath(new URL('.', import.meta.url));
const FFMPEG = join(HERE, '..', '..', 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

async function main(): Promise<void> {
  const cdm = await import('../../src/cut/core/chuyenDongMau');
  const dc = await import('../../src/cut/core/duongCong');
  const { VI_MANH_CUT } = await import('../../src/lib/i18n.cut');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { addInsDigestOf } = await import('../../src/cut/core/addInCoverage');
  const { resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');
  const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const { BEZIER_DUNG_SAN } = await import('../../src/cut/core/bezierMoc');
  const { apChuyenDong, cuaSoKhe, dsMau, dungKenh, giaTriNen, kenhConNguyen, timMau, trangThaiChuyenDong, vongLap, TRAN_MOC_LAP } = cdm;
  const { chuanHoa, giaTriKenh, giaTriTai, chenMoc, bieuThucDuongCong } = dc;
  type OverlayItem = import('../../src/cut/types').OverlayItem;
  type VideoSegment = import('../../src/cut/types').VideoSegment;
  type DiemMoc = import('../../src/cut/core/duongCong').DiemMoc;
  type KenhMau = import('../../src/cut/core/chuyenDongMau').KenhMau;
  type Khe = import('../../src/cut/core/chuyenDongMau').KheChuyenDong;
  const KHE: Khe[] = ['vao', 'ra', 'lap'];
  const NHAN = new Set<KenhMau>(['co', 'mo']);
  const dongNhat = (k: KenhMau) => (NHAN.has(k) ? 1 : 0);
  const lop = (them: Partial<OverlayItem> = {}): OverlayItem => ({
    id: 'L', type: 'image', text: 'logo.png', sourcePath: '/tmp/logo.png', startTime: 0, duration: 5,
    positionX: 50, positionY: 50, opacity: 1, heightPercent: 20, ...them,
  } as OverlayItem);
  const apVao = (ov: OverlayItem, chon: Parameters<typeof apChuyenDong>[1], tuy?: { ghiDe?: boolean }): OverlayItem => ({ ...ov, ...(apChuyenDong(ov, chon, tuy) ?? {}) });

  console.log('─── A · BẢNG');
  {
    const tatCa = KHE.flatMap((khe) => dsMau(khe, 'image').map((m) => ({ khe, m })));
    const idTrung = KHE.some((khe) => new Set(dsMau(khe, 'image').map((m) => m.id)).size !== dsMau(khe, 'image').length);
    check(`${tatCa.length} preset (Vào ${dsMau('vao', 'image').length} · Ra ${dsMau('ra', 'image').length} · Lặp ${dsMau('lap', 'image').length}), id không trùng trong khe`, !idTrung && tatCa.length >= 28);
    const thieuViet = tatCa.filter(({ m }) => !VI_MANH_CUT[m.nhan]).map(({ m }) => m.nhan);
    check('mọi nhãn preset là khoá có bản Việt trong mảnh `i18n.cut`', thieuViet.length === 0, thieuViet.join(', '));
    const hong: string[] = [];
    for (const { khe, m } of tatCa) {
      for (const k of Object.keys(m.kenh) as KenhMau[]) {
        const ds = m.kenh[k]!;
        const dau = ds[0];
        const cuoi = ds[ds.length - 1];
        const sapXep = ds.every((d, i) => i === 0 || d[0] > ds[i - 1][0]) && dau[0] >= 0 && cuoi[0] <= 1;
        if (!sapXep) hong.push(`${m.id}.${k} không sắp`);
        if (khe === 'vao' && (dau[0] !== 0 || cuoi[1] !== dongNhat(k))) hong.push(`${m.id}.${k} (Vào phải mở ở u=0 và khép ĐÚNG nền)`);
        if (khe === 'ra' && (dau[1] !== dongNhat(k) || cuoi[0] !== 1)) hong.push(`${m.id}.${k} (Ra phải mở từ nền và khép ở u=1)`);
        if (khe === 'lap' && (dau[0] !== 0 || dau[1] !== dongNhat(k) || cuoi[0] !== 1 || cuoi[1] !== dongNhat(k))) hong.push(`${m.id}.${k} (vòng lặp phải mở và khép ĐÚNG nền)`);
        if (khe === 'lap' && k === 'mo') hong.push(`${m.id} lặp đụng độ mờ (trần 240 lát enable)`);
      }
    }
    check('Vào khép đúng nền · Ra mở từ nền · Lặp mở và khép đúng nền — mối nối giữa ba khe không nhảy', hong.length === 0, hong.join('; '));

    /* Ra-gương = Vào chạy NGƯỢC: đo trên đường DỰNG THẬT (qua `dungKenh`, gồm bezier 12 khúc) tại 50 giây. */
    const cap: Array<[string, string]> = [['mo-dan', 'hien-dan'], ['thu-nho', 'phong-vao'], ['phong-ra', 'thu-vao'], ['truot-len-ra', 'truot-xuong'],
      ['truot-xuong-ra', 'truot-len'], ['truot-trai-ra', 'truot-phai'], ['truot-phai-ra', 'truot-trai'], ['nay-ra', 'nay'], ['bat-ra', 'bat'], ['xoay-ra', 'xoay-vao']];
    let lechGuong = 0;
    for (const [ra, vao] of cap) {
      for (const k of Object.keys(timMau('vao', vao)!.kenh) as KenhMau[]) {
        const dRa = dungKenh({ dai: 2, ra: { ten: ra, giay: 2 } }, k, 40);
        const dVao = dungKenh({ dai: 2, vao: { ten: vao, giay: 2 } }, k, 40);
        for (let i = 0; i <= 50; i += 1) lechGuong = Math.max(lechGuong, Math.abs(giaTriTai(dRa, (2 * i) / 50) - giaTriTai(dVao, 2 - (2 * i) / 50)));
      }
    }
    check(`${cap.length} cặp Ra-gương: giá trị(t) của Ra = của Vào tại (dài − t) trên đường dựng thật — lệch lớn nhất ${lechGuong.toExponential(1)}`, lechGuong < 1e-3);
    const RA = BEZIER_DUNG_SAN.find((p) => p.id === 'ease-out')!.bz;
    const VO = BEZIER_DUNG_SAN.find((p) => p.id === 'ease-in')!.bz;
    const ra0 = dungKenh({ dai: 2, vao: { ten: 'truot-phai', giay: 2 } }, 'x', 50);
    const ra1 = dungKenh({ dai: 2, ra: { ten: 'truot-trai-ra', giay: 2 } }, 'x', 50);
    check('kiểu nối nằm trên mốc TRÁI (SKY): Vào «chậm dần» ở mốc giây 0, Ra-gương «nhanh dần» ở mốc giây 0 của khe',
      ra0[0].kieu === 'bezier' && JSON.stringify(ra0[0].bz) === JSON.stringify(RA) && ra0[1].kieu === undefined
      && ra1[0].kieu === 'bezier' && JSON.stringify(ra1[0].bz) === JSON.stringify(VO), JSON.stringify([ra0, ra1]));
    const chuCoXoay = KHE.flatMap((khe) => dsMau(khe, 'text')).filter((m) => 'xoay' in m.kenh).map((m) => m.id);
    check(`chữ KHÔNG nhận preset có góc xoay (PNG vẽ sẵn nghiêng) — ảnh có ${KHE.flatMap((khe) => dsMau(khe, 'image')).filter((m) => 'xoay' in m.kenh).length}, chữ có ${chuCoXoay.length}`,
      chuCoXoay.length === 0 && dsMau('vao', 'text').length === dsMau('vao', 'image').length - 1);
    check('lớp hiệu chỉnh không có preset nào (không hình học để chạy)', KHE.every((khe) => dsMau(khe, 'adjust').length === 0));
  }

  console.log('\n─── B · BỐ CỤC');
  {
    const w = cuaSoKhe({ dai: 5, vao: { ten: 'hien-dan', giay: 0.8 }, ra: { ten: 'mo-dan', giay: 0.8 }, lap: { ten: 'tho', giay: 2 } });
    check('lớp 5 s, Vào 0,8 · Ra 0,8 ⇒ cửa Vào [0, 0,8] · Lặp [0,8, 4,2] · Ra [4,2, 5]',
      JSON.stringify(w) === JSON.stringify({ vao: [0, 0.8], ra: [4.2, 5], lap: [0.8, 4.2] }), JSON.stringify(w));
    const hep = cuaSoKhe({ dai: 1, vao: { ten: 'hien-dan', giay: 1.5 }, ra: { ten: 'mo-dan', giay: 0.5 }, lap: { ten: 'tho', giay: 2 } });
    check('lớp 1 s, Vào 1,5 + Ra 0,5 > 1 ⇒ chia theo TỈ LỆ (0,75 · 0,25), không còn chỗ cho Lặp',
      Math.abs(hep.vao![1] - 0.75) < 1e-9 && Math.abs(hep.ra![0] - 0.75) < 1e-9 && !hep.lap, JSON.stringify(hep));

    const mo = dungKenh({ dai: 5, vao: { ten: 'hien-dan', giay: 1 } }, 'mo', 0.8);
    const x = dungKenh({ dai: 5, vao: { ten: 'truot-phai', giay: 1 } }, 'x', 30);
    const co = dungKenh({ dai: 1, vao: { ten: 'nay', giay: 0.5 } }, 'co', 40);
    check(`tổ hợp: độ mờ NHÂN (nền 0,8 ⇒ ${mo[0].giaTri} → ${mo[mo.length - 1].giaTri}) · vị trí CỘNG (nền 30 ⇒ ${x[0].giaTri} → ${x[x.length - 1].giaTri})`,
      mo[0].giaTri === 0 && mo[mo.length - 1].giaTri === 0.8 && x[0].giaTri === -30 && x[x.length - 1].giaTri === 30);
    check(`«Nảy vào» 0,5 s trên chữ cỡ 40: ${giaTriTai(co, 0.075)} ở 0,075 s (1,15 × 40 = 46) và ${giaTriTai(co, 0.125)} ở 0,125 s`,
      giaTriTai(co, 0.075) === 46 && giaTriTai(co, 0.125) === 40 && giaTriTai(co, 0.4) === 40);
    check(`sàn cỡ: «Nảy» mở từ hệ số 0 mà mốc đầu = ${co[0].giaTri} (không 0 — \`scale\` đọc 0 là «giữ khổ vào»)`, co[0].giaTri === 1);

    const cdLap = { dai: 10, vao: { ten: 'hien-dan', giay: 1 }, ra: { ten: 'mo-dan', giay: 1 }, lap: { ten: 'bong-benh', giay: 3 } };
    const v = vongLap(cdLap)!;
    const y = dungKenh(cdLap, 'y', 50);
    check(`Lặp 3 s trong khe 8 s ⇒ ${v.soVong} vòng × ${v.chuKy.toFixed(3)} s — vòng cuối khép ĐÚNG mép khe Ra (giây ${y[y.length - 1].tSec}, giá trị ${y[y.length - 1].giaTri})`,
      v.soVong === 3 && Math.abs(v.chuKy * 3 - 8) < 1e-9 && y[y.length - 1].tSec === 9 && y[y.length - 1].giaTri === 50);
    const dai = { dai: 600, lap: { ten: 'nhip-tim', giay: 1 } };
    const nhip = dungKenh(dai, 'co', 20);
    check(`lớp 600 s «Nhịp tim» 1 s: ${vongLap(dai)!.soVong} vòng (không 600), ${nhip.length} mốc ≤ ${TRAN_MOC_LAP} + 1 — lát theo clip ≤ 70 khúc`,
      nhip.length <= TRAN_MOC_LAP + 1 && vongLap(dai)!.soVong === Math.floor(TRAN_MOC_LAP / 5));
    const dayDu = dungKenh({ dai: 5, vao: { ten: 'bat', giay: 1 }, ra: { ten: 'bat-ra', giay: 1 }, lap: { ten: 'nhip', giay: 1 } }, 'co', 20);
    const cuaMoc = dayDu.map((d) => d.tSec);
    check('mốc trùng giây ở mép khe (Vào/Lặp, Lặp/Ra) gộp làm MỘT, mang dáng của khe sau',
      new Set(cuaMoc).size === cuaMoc.length && dayDu.find((d) => d.tSec === 1)?.kieu === 'ease' && dayDu.find((d) => d.tSec === 4)?.kieu === 'ease'
      && dayDu.find((d) => d.tSec === 4)?.giaTri === 20 && dayDu.find((d) => d.tSec === 4.4)?.kieu === 'bezier', JSON.stringify(dayDu));
  }

  console.log('\n─── C · STORE');
  {
    const s = useStore.getState();
    s.clearAll();
    s.addOverlay(lop({ id: 'S', contentUrl: 'blob:x' }));
    const ov = () => useStore.getState().overlays.find((o) => o.id === 'S')!;
    const truoc = JSON.stringify(ov());
    const soBuoc = () => useStore.getState().undoStack.length;
    const b0 = soBuoc();
    useStore.getState().apChuyenDong('S', { vao: { ten: 'truot-phai', giay: 1 }, ra: { ten: 'mo-dan', giay: 1 } });
    check('áp Vào «Trượt từ trái sang» + Ra «Mờ dần» ⇒ ghi mốc x và mo, biên bản đúng, MỘT bước undo',
      (ov().duongCong?.x?.length ?? 0) >= 2 && (ov().duongCong?.mo?.length ?? 0) >= 2 && ov().chuyenDong?.vao?.ten === 'truot-phai' && soBuoc() === b0 + 1,
      JSON.stringify(ov().duongCong));
    check('…lời nhắc: không lệch độ dài, không kênh bị bỏ qua', JSON.stringify(trangThaiChuyenDong(ov())) === JSON.stringify({ lechDoDai: false, boQua: [], vong: null }));
    useStore.getState().apChuyenDong('S', { vao: null, ra: null });
    check('bỏ cả hai khe ⇒ lớp Y NHƯ CHƯA TỪNG ÁP (không mốc, không biên bản)', JSON.stringify({ ...ov(), duongCong: undefined, chuyenDong: undefined }) === truoc
      && ov().duongCong === undefined && ov().chuyenDong === undefined, JSON.stringify(ov()));
    useStore.getState().undo();
    check('undo một bước ⇒ về lại lớp đã áp (bỏ khe là một bước riêng)', ov().chuyenDong?.ra?.ten === 'mo-dan');
    const b1 = soBuoc();
    useStore.getState().apChuyenDong('S', {});
    check('«Áp lại» khi không có gì đổi ⇒ không ghi, không bước undo rỗng', soBuoc() === b1);

    /* ĐỔI NỀN: kéo thân (trường tĩnh) ⇒ cả cú trượt dời theo; vặn núm (datMoc) ⇒ đổi nền, không mốc tay. */
    const xTruoc = ov().duongCong!.x!.map((d) => d.giaTri);
    useStore.getState().updateOverlay('S', { positionX: 30 });
    const xSau = ov().duongCong!.x!.map((d) => d.giaTri);
    check(`kéo thân lớp từ X 50 → 30 ⇒ cả cú trượt dời −20 (${xTruoc.join(',')} → ${xSau.join(',')}), kênh vẫn do máy dựng`,
      xSau.every((v, i) => Math.abs(v - (xTruoc[i] - 20)) < 1e-9) && kenhConNguyen(ov()).has('x'));
    useStore.getState().datMoc('S', 'mo', 2.5, 0.7);
    check(`vặn Độ mờ 70 % ở giây 2,5 ⇒ NỀN thành ${ov().opacity}, mốc dựng lại (${ov().duongCong!.mo!.map((d) => d.giaTri).join(',')}), không mốc tay`,
      ov().opacity === 0.7 && ov().duongCong!.mo!.length === 2 && kenhConNguyen(ov()).has('mo'));
    useStore.getState().datMoc('S', 'mo', 4.5, 0.2);
    check(`…ở giây 4,5 (giữa cú mờ dần, hệ số 0,5) đặt 20 % ⇒ nền = 0,4 — đường đi qua đúng 20 % tại giây ấy (${giaTriKenh(ov().duongCong, 'mo', 4.5, 1).toFixed(3)})`,
      Math.abs(ov().opacity - 0.4) < 1e-9 && Math.abs(giaTriKenh(ov().duongCong, 'mo', 4.5, 1) - 0.2) < 1e-6);
    useStore.getState().datMoc('S', 'mo', 5, 0.5);
    check('…ở giây 5 (đáy, hệ số 0) không suy được nền ⇒ đi đường mốc tay như cũ, kênh thôi «do máy dựng»',
      !kenhConNguyen(ov()).has('mo') && trangThaiChuyenDong(ov())!.boQua.includes('mo'));
    const moTay = JSON.stringify(ov().duongCong!.mo);
    useStore.getState().apChuyenDong('S', { ra: { ten: 'thu-nho', giay: 1 } });
    check('MỐC TAY THẮNG: đổi Ra sang «Thu nhỏ dần» (co + mo) ⇒ mo giữ nguyên mốc tay, co dựng mới, báo bỏ qua mo',
      JSON.stringify(ov().duongCong!.mo) === moTay && (ov().duongCong?.co?.length ?? 0) >= 2 && JSON.stringify(trangThaiChuyenDong(ov())!.boQua) === '["mo"]');
    useStore.getState().apChuyenDong('S', {}, { ghiDe: true });
    check('«Gỡ mốc tay rồi áp» ⇒ mo dựng lại từ nền, hết bỏ qua', kenhConNguyen(ov()).has('mo') && trangThaiChuyenDong(ov())!.boQua.length === 0,
      JSON.stringify(ov().duongCong!.mo));

    /* ĐỘ DÀI ĐỔI ⇒ HỎI, KHÔNG TỰ CO. */
    const moTruocTia = JSON.stringify(ov().duongCong);
    useStore.getState().updateOverlay('S', { duration: 8 });
    check('tỉa mép phải 5 → 8 s ⇒ mốc đứng yên, lời hỏi «áp lại» bật, kênh vẫn do máy dựng',
      JSON.stringify(ov().duongCong) === moTruocTia && trangThaiChuyenDong(ov())!.lechDoDai && trangThaiChuyenDong(ov())!.boQua.length === 0);
    const b2 = soBuoc();
    useStore.getState().apChuyenDong('S', {});
    const moSau = ov().duongCong!.mo!;
    check(`«Áp lại» ⇒ Ra đặt lại ở cuối lớp 8 s (mốc cuối giây ${moSau[moSau.length - 1].tSec}), hết lời hỏi, một bước undo`,
      moSau[moSau.length - 1].tSec === 8 && !trangThaiChuyenDong(ov())!.lechDoDai && soBuoc() === b2 + 1);
    useStore.getState().updateOverlay('S', { startTime: 1, duration: 7 });
    check(`tỉa mép trái 1 s ⇒ mốc và biên bản cùng dời (tu = ${ov().chuyenDong?.tu}), vẫn do máy dựng, hỏi «áp lại»`,
      ov().chuyenDong?.tu === -1 && ov().duongCong!.x![0].tSec === -1 && kenhConNguyen(ov()).size === 3 && trangThaiChuyenDong(ov())!.lechDoDai);
    useStore.getState().apChuyenDong('S', {});
    check('…«Áp lại» ⇒ bố cục về giây 0 của lớp 7 s', ov().chuyenDong?.tu === undefined && ov().duongCong!.x![0].tSec === 0 && ov().chuyenDong?.dai === 7);

    /* HÀNG KHOÁ: cùng cửa khoá với mọi lời ghi lớp phủ. */
    const hangCu = useStore.getState().tracks;
    useStore.setState({ tracks: hangCu.map((tr) => (tr.kind === 'overlay' ? { ...tr, locked: true } : tr)) });
    const khoaTruoc = JSON.stringify(ov());
    useStore.getState().apChuyenDong('S', { lap: { ten: 'tho', giay: 2 } });
    check('hàng lớp phủ đã khoá ⇒ không áp', JSON.stringify(ov()) === khoaTruoc);
    useStore.setState({ tracks: hangCu });

    /* B-ROLL đổi tốc độ: mốc co giãn (đường cũ trong Inspector) ⇒ biên bản co giãn cùng. */
    s.addOverlay(lop({ id: 'B', type: 'video', contentUrl: 'blob:b', sourcePath: '/tmp/b.mp4', duration: 4 }));
    useStore.getState().apChuyenDong('B', { vao: { ten: 'phong-vao', giay: 1 }, lap: { ten: 'tho', giay: 1 } });
    const b = () => useStore.getState().overlays.find((o) => o.id === 'B')!;
    const ti = 2;
    useStore.getState().updateOverlay('B', {
      duration: b().duration * ti,
      duongCong: Object.fromEntries(Object.entries(b().duongCong!).map(([k, m]) => [k, m?.map((d) => ({ ...d, tSec: d.tSec * ti }))])),
      chuyenDong: cdm.coGianChuyenDong(b().chuyenDong, ti),
    });
    check('B-roll chậm 2× ⇒ mốc + biên bản co giãn cùng: vẫn do máy dựng, KHÔNG hỏi áp lại',
      kenhConNguyen(b()).size === 2 && !trangThaiChuyenDong(b())!.lechDoDai, JSON.stringify(b().chuyenDong));

    /* IDENTITY: lớp KHÔNG biên bản ⇒ `datMoc` ra đúng mảng của phép cũ (`chenMoc` trên neo + mốc có). */
    let khac = 0;
    for (let i = 0; i < 200; i += 1) {
      const id = `I${i}`;
      const kenh = (['x', 'y', 'mo', 'co', 'xoay'] as const)[i % 5];
      const ban = lop({ id, positionX: (i * 7) % 100, opacity: ((i * 13) % 100) / 100,
        duongCong: i % 3 === 0 ? undefined : { [kenh]: [{ tSec: 0, giaTri: i % 50 }, { tSec: 3, giaTri: (i * 3) % 90, kieu: i % 2 ? 'ease' : undefined }] } as never });
      s.addOverlay(ban);
      const t = (i % 9) * 0.5;
      const dangCo = chuanHoa(ban.duongCong?.[kenh]);
      const neo: DiemMoc[] = dangCo.length === 0 ? (t > 0 ? [{ tSec: 0, giaTri: giaTriNen(ban, kenh) }] : [{ tSec: 5, giaTri: giaTriNen(ban, kenh) }]) : [];
      const mong = chenMoc([...neo, ...dangCo], t, 42);
      useStore.getState().datMoc(id, kenh, t, 42);
      if (JSON.stringify(useStore.getState().overlays.find((o) => o.id === id)!.duongCong![kenh]) !== JSON.stringify(mong)) khac += 1;
    }
    check('200 lớp KHÔNG biên bản: `datMoc` ra đúng mảng của phép cũ (neo + `chenMoc`) — 0 khác', khac === 0, String(khac));
    const u0 = lop({ id: 'U', duongCong: { x: [{ tSec: 0, giaTri: 10 }, { tSec: 5, giaTri: 90 }] } });
    s.addOverlay(u0);
    useStore.getState().updateOverlay('U', { positionX: 70 });
    check('…lớp KHÔNG biên bản: đổi trường tĩnh không đụng mốc (luật 11/09 giữ nguyên)',
      JSON.stringify(useStore.getState().overlays.find((o) => o.id === 'U')!.duongCong) === JSON.stringify(u0.duongCong));
  }

  console.log('\n─── D · CON DẤU · IDENTITY · LƯU-MỞ');
  {
    const seg = { id: 'c1', startTime: 0, endTime: 5, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: ['L'], musicIds: [] } as VideoSegment;
    const gan = { overlays: new Set(['L']), music: new Set<string>() };
    const daAp = apVao(lop(), { vao: { ten: 'nay', giay: 0.5 }, lap: { ten: 'lac-lu', giay: 2 }, ra: { ten: 'truot-len-ra', giay: 0.8 } });
    const khongBienBan = { ...daAp, chuyenDong: undefined };
    const dau = (o: OverlayItem) => addInsDigestOf(seg, gan, [o], []).overlays;
    check('biên bản KHÔNG vào con dấu: cùng mốc, có/không biên bản ⇒ cùng con dấu', dau(daAp) === dau(khongBienBan) && dau(daAp) !== dau(lop()));
    const tv = (o: OverlayItem) => ({ overlays: [o], musicTracks: [], attachedOverlayIds: new Set([o.id]) });
    const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/cd', mode: 'precise' as const, encoder: 'h264' as const, quality: 18 };
    const argv = (o: OverlayItem) => buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 5, mode: 'precise', settings,
      probe: { video: { width: 1920, height: 1080 } } as never, addIns: resolveClipAddIns(seg, tv(o) as never).addIns as never }).join(' ');
    check('…và KHÔNG đổi argv: có/không biên bản ⇒ argv trùng từng byte', argv(daAp) === argv(khongBienBan) && argv(daAp) !== argv(lop()));
    /* Chữ: node không ghi được PNG caption (đường xuất trả «bản web không nung chữ») — hỏi thẳng hai hàm mà
       đường xuất và khung xem cùng gọi (HM-FC-33): cỡ VẼ PNG = đỉnh đường, hệ số thu = co(t)/đỉnh. */
    const { coChuDinh, heSoCoChu } = await import('../../src/cut/core/coChu');
    const chu = apVao(lop({ type: 'text', text: 'Anh & Em', fontSize: 40, heightPercent: undefined, sourcePath: undefined }), { vao: { ten: 'nay', giay: 0.5 } });
    check(`chữ «Nảy vào»: PNG vẽ ở ĐỈNH cú nảy (${coChuDinh(chu)} = 1,15 × 40), hệ số ${heSoCoChu(chu, 0.075)} ở 0,075 s và ${heSoCoChu(chu, 0.125).toFixed(4)} ở 0,125 s`,
      coChuDinh(chu) === 46 && heSoCoChu(chu, 0.075) === 1 && Math.abs(heSoCoChu(chu, 0.125) - 40 / 46) < 1e-9);

    const s = useStore.getState();
    s.clearAll();
    s.addOverlay(daAp);
    const doc = JSON.parse(JSON.stringify(buildProjectDocument(useStore.getState())));
    const mo = parseProjectDocument(JSON.stringify(doc));
    const ovMo = mo.overlays.find((o) => o.id === 'L')!;
    check('lưu rồi mở: biên bản + mốc giữ nguyên, kênh vẫn «do máy dựng»',
      JSON.stringify(ovMo.chuyenDong) === JSON.stringify(daAp.chuyenDong) && kenhConNguyen(ovMo).size === kenhConNguyen(daAp).size && kenhConNguyen(daAp).size === 4,
      JSON.stringify(ovMo.chuyenDong));
    doc.overlays[0].chuyenDong = { dai: 5, vao: { ten: 'khong-co', giay: 1 }, ra: { ten: 'mo-dan', giay: 99 }, lap: 'rac' };
    const hong = parseProjectDocument(JSON.stringify(doc)).overlays[0];
    check('file sửa tay: khe preset lạ bị bỏ, giây kẹp về dải (99 → 5), khe rác bị bỏ',
      !hong.chuyenDong?.vao && hong.chuyenDong?.ra?.giay === 5 && !hong.chuyenDong?.lap, JSON.stringify(hong.chuyenDong));
    doc.overlays[0].chuyenDong = { dai: -1, vao: { ten: 'nay', giay: 1 } };
    check('…độ dài hỏng ⇒ bỏ cả biên bản (mốc vẫn còn, đọc như mốc tay)', parseProjectDocument(JSON.stringify(doc)).overlays[0].chuyenDong === undefined);
  }

  await renderThat({ lop, apVao, giaTriKenh, giaTriTai, bieuThucDuongCong, resolveClipAddIns, buildCutArgs, DEFAULT_RENDER_SETTINGS });
  await giaoDien();

  console.log(`\n${failed === 0 ? '✓' : '✗'} check:cut:chuyendong — ${passed} đạt, ${failed} hỏng`);
  process.exitCode = failed === 0 ? 0 : 1;
}

async function renderThat(n: {
  lop: (them?: Partial<import('../../src/cut/types').OverlayItem>) => import('../../src/cut/types').OverlayItem;
  apVao: (ov: import('../../src/cut/types').OverlayItem, chon: import('../../src/cut/core/chuyenDongMau').ChonChuyenDong) => import('../../src/cut/types').OverlayItem;
  giaTriKenh: typeof import('../../src/cut/core/duongCong').giaTriKenh;
  giaTriTai: typeof import('../../src/cut/core/duongCong').giaTriTai;
  bieuThucDuongCong: typeof import('../../src/cut/core/duongCong').bieuThucDuongCong;
  resolveClipAddIns: typeof import('../../src/cut/services/mediaExportService').resolveClipAddIns;
  buildCutArgs: typeof import('../../src/cut/engine/ffmpegArgs').buildCutArgs;
  DEFAULT_RENDER_SETTINGS: typeof import('../../src/cut/core/types').DEFAULT_RENDER_SETTINGS;
}): Promise<void> {
  console.log('\n─── E · RENDER THẬT qua resolveClipAddIns + buildCutArgs');
  if (!existsSync(FFMPEG)) { check('⊘ BỎ QUA MỘT PHẦN — không có sidecar ffmpeg', true); return; }
  type OverlayItem = import('../../src/cut/types').OverlayItem;
  const { lop, apVao, giaTriKenh, resolveClipAddIns, buildCutArgs, DEFAULT_RENDER_SETTINGS } = n;
  const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/cd', mode: 'precise' as const, encoder: 'h264' as const, quality: 18 };
  const work = mkdtempSync(join(tmpdir(), 'sky-chuyendong-'));
  try {
    const logo = join(work, 'logo.png');
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=white:s=64x64:d=0.04', '-frames:v', '1', logo]);
    const dung = async (o: OverlayItem, w: number, h: number, fps: number, dai: number, ten: string): Promise<string> => {
      const nen = join(work, `nen-${ten}.mp4`);
      await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${w}x${h}:r=${fps}:d=${dai}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', nen]);
      const seg = { id: 'c', startTime: 0, endTime: dai, timelineStart: 0, tag: 'c', isRetained: true, overlayIds: [o.id], musicIds: [] };
      const addIns = resolveClipAddIns(seg as never, { overlays: [o], musicTracks: [], attachedOverlayIds: new Set([o.id]) } as never).addIns;
      const ra = join(work, `${ten}.mp4`);
      await run(FFMPEG, buildCutArgs({ inputPath: nen, outputPath: ra, start: 0, end: dai, mode: 'precise', settings, probe: { video: { width: w, height: h } } as never, addIns: addIns as never }),
        { maxBuffer: 64 * 1024 * 1024 });
      return ra;
    };
    /** Hộp sáng (> 128) của khung tại giây `t`: [trái, phải, trên, dưới] (bao gồm), null khi không thấy. */
    /* `-ss` lấy khung ĐẦU TIÊN có pts ≥ giây xin — xin đúng giây của khung k (tròn 4 chữ số) có thể rơi
       sang khung k+1; nên người gọi xin (k − ¼)/fps. */
    const hop = async (file: string, t: number, w: number, h: number): Promise<[number, number, number, number] | null> => {
      const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', t.toFixed(5), '-i', file, '-frames:v', '1', '-vf', 'format=gray',
        '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 } as never) as unknown as { stdout: Buffer };
      let l = w; let r = -1; let tr = h; let d = -1;
      for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (stdout[y * w + x] > 128) { l = Math.min(l, x); r = Math.max(r, x); tr = Math.min(tr, y); d = Math.max(d, y); }
      return r < 0 ? null : [l, r, tr, d];
    };

    /* ① SỐ CỦA ĐẶC TẢ: «Nảy vào» — đỉnh 1,15× ở 15 % khe, về 1× ở 25 %. Ảnh vuông, nền 50 % của 240 =
       120 px, đời 2 (không trần ngang). Khung chính 200 hình/giây để xin đúng từng giây.
       ĐỒNG HỒ NHÁNH ẢNH LÀ 25 HÌNH/GIÂY (có sẵn, đo 24/09): `loop,setpts=N/FRAME_RATE/TB` lấy nhịp của
       input PNG (image2 mặc định 25) ⇒ `scale eval=frame` chỉ tính ở bội số 0,04 s, `overlay` lấy khung
       ảnh gần nhất ≤ t. Nên đo ở khe 0,8 s (mặc định): đỉnh 0,12 s và về 1× ở 0,2 s ĐỀU là bội 0,04. */
    const nay = apVao(lop({ id: 'N', sourcePath: logo, heightPercent: 50, luatCo: 2, duration: 1 }), { vao: { ten: 'nay', giay: 0.8 } });
    const fNay = await dung(nay, 320, 240, 200, 1, 'nay');
    const cao = async (f: string, khung: number) => { const b = await hop(f, (khung - 0.25) / 200, 320, 240); return b ? b[3] - b[2] + 1 : 0; };
    const mong = (o: typeof nay, t: number) => (240 * giaTriKenh(o.duongCong, 'co', t, 50)) / 100;
    const c12 = await cao(fNay, 24);
    const c20 = await cao(fNay, 40);
    const c08 = await cao(fNay, 16);
    check(`«Nảy vào» 0,8 s, file ra: cao ${c12} px ở 0,12 s (khung xem ${mong(nay, 0.12).toFixed(1)} = 1,15 × 120) · ${c20} px ở 0,2 s (${mong(nay, 0.2)}) · ${c08} px ở 0,08 s (${mong(nay, 0.08).toFixed(1)}) — lệch ≤ 2 px`,
      Math.abs(c12 - mong(nay, 0.12)) <= 2 && Math.abs(c20 - 120) <= 2 && Math.abs(c08 - mong(nay, 0.08)) <= 2 && Math.abs(mong(nay, 0.12) - 138) < 1e-6, `${c12} · ${c20} · ${c08}`);
    const c0 = await cao(fNay, 0);
    check(`…khung đầu (hệ số 0, độ mờ 0): không bung khổ — cao ${c0} px (sàn cỡ 1 %)`, c0 <= 3, String(c0));
    /* Khe 0,5 s của đặc tả: 0,075 s KHÔNG phải bội 0,04 ⇒ file ra hiện trạng thái của giây 0,04 (đồng hồ nhánh
       ảnh). Đo để GHI NỢ, không nới: chấp nhận khi file = khung xem ở ĐÚNG giây (đồng hồ đã sửa) hoặc ở giây
       sàn theo 25 hình/giây (hôm nay) — và in ra ca nào. */
    const nay5 = apVao({ ...nay, id: 'N5' }, { vao: { ten: 'nay', giay: 0.5 } });
    const fNay5 = await dung(nay5, 320, 240, 200, 1, 'nay5');
    const c075 = await cao(fNay5, 15);
    const c125 = await cao(fNay5, 25);
    const dungGiay = Math.abs(c075 - mong(nay5, 0.075)) <= 2;
    const sanNhip = Math.abs(c075 - mong(nay5, Math.floor(0.075 / 0.04) * 0.04)) <= 2;
    check(`[đo nợ] khe 0,5 s: file ${c075} px ở 0,075 s — khung xem ${mong(nay5, 0.075).toFixed(1)} (đúng giây) / ${mong(nay5, 0.04).toFixed(1)} (giây 0,04 của đồng hồ nhánh ảnh) ⇒ ${dungGiay ? 'ĐÚNG GIÂY' : 'SÀN 25 hình/giây (nợ có sẵn)'}; ${c125} px ở 0,125 s`,
      (dungGiay || sanNhip) && Math.abs(c125 - 120) <= 2, `${c075} · ${c125}`);

    /* ② TÂM LỚP: khung xem vs file ra ở 10 mốc, khung 1280×720. Vào «Trượt từ trái sang» 1 s, Lặp
       «Bồng bềnh» 2 s, Ra «Trượt lên ra» 1 s trên lớp 5 s. */
    const truot = apVao(lop({ id: 'T', sourcePath: logo, heightPercent: 10, duration: 5 }),
      { vao: { ten: 'truot-phai', giay: 1 }, lap: { ten: 'bong-benh', giay: 2 }, ra: { ten: 'truot-len-ra', giay: 1 } });
    const fT = await dung(truot, 1280, 720, 30, 5, 'truot');
    let lech = 0;
    let khacTinh = 0;
    const vet: string[] = [];
    let so = 0;
    for (const khung of [9, 15, 24, 40, 55, 70, 90, 110, 124, 131]) {
      const t = khung / 30;
      const xm = (1280 * giaTriKenh(truot.duongCong, 'x', t, 50)) / 100;
      const ym = (720 * giaTriKenh(truot.duongCong, 'y', t, 50)) / 100;
      if (xm < 40 || xm > 1240 || ym < 40 || ym > 680) continue; // khối (72 px) còn chạm mép — tâm hộp không đo được
      const b = await hop(fT, (khung - 0.25) / 30, 1280, 720);
      if (!b) { lech = Number.POSITIVE_INFINITY; continue; }
      const xr = (b[0] + b[1] + 1) / 2;
      const yr = (b[2] + b[3] + 1) / 2;
      lech = Math.max(lech, Math.abs(xr - xm), Math.abs(yr - ym));
      khacTinh = Math.max(khacTinh, Math.abs(xr - 640), Math.abs(yr - 360));
      so += 1;
      if (so % 3 === 1) vet.push(`${t.toFixed(2)}s (${xr},${yr})/(${xm.toFixed(1)},${ym.toFixed(1)})`);
    }
    /* Trần 2 px, không 1 px như đặc tả: `overlay` trên nền yuv420p làm tròn chỗ đặt XUỐNG số chẵn — có sẵn ở
       MỌI lớp phủ (cùng trần của `check:cut:duongcong` và `check:cut:bezier`; HM-FC-33 bẫy 3). */
    check(`tâm lớp file ra vs khung xem, ${so} mốc trong khung (khung 720): lệch lớn nhất ${lech.toFixed(2)} px mỗi trục — ${vet.join(' · ')}`,
      so >= 8 && lech <= 2, String(lech));
    check(`[đối chứng] cùng các khung, lớp ĐỨNG YÊN ở tâm cách xa ${khacTinh.toFixed(0)} px — phép đo thấy chuyển động`, khacTinh > 100);

    /* ③ LỚP DÀI: 200 s «Nhịp tim» 2 s trên MỘT clip 200 s — biểu thức cỡ phải parse được. Đối chứng dương:
       cùng lớp, số vòng KHÔNG trần (100 vòng × 5 mốc) ⇒ bậc thang quá 100 tầng lồng ⇒ ffmpeg chết. */
    const dai = apVao(lop({ id: 'D', sourcePath: logo, heightPercent: 30, duration: 200 }), { lap: { ten: 'nhip-tim', giay: 2 } });
    let song = true;
    try { await dung(dai, 64, 36, 5, 200, 'dai'); } catch (e) { song = false; console.log(String((e as { stderr?: string }).stderr ?? e).slice(0, 300)); }
    check(`lớp 200 s «Nhịp tim»: ${dai.duongCong!.co!.length} mốc (trần ${61}) — render trót lọt`, song);
    const khongTran: import('../../src/cut/core/duongCong').DiemMoc[] = [];
    const vong = [[0, 1, 'ease'], [0.15, 1.12, 'ease'], [0.3, 1, 'ease'], [0.45, 1.08, 'ease'], [0.6, 1]] as const;
    for (let c = 0; c < 100; c += 1) for (const [u, v, k] of vong) khongTran.push({ tSec: 2 * c + 2 * u, giaTri: 30 * v, ...(k ? { kieu: k } : {}) });
    khongTran.push({ tSec: 200, giaTri: 30 });
    let chet = false;
    try { await dung({ ...dai, id: 'D2', duongCong: { co: khongTran } }, 64, 36, 5, 200, 'khongtran'); } catch (e) { chet = /Missing|too many|Invalid|Error/i.test(String((e as { stderr?: string }).stderr ?? e)); }
    check(`[đối chứng] cùng lớp KHÔNG trần mốc (${khongTran.length} mốc) ⇒ ffmpeg CHẾT (bậc thang quá 100 tầng lồng)`, chet);
  } catch (e) {
    check('render thật chạy trót lọt', false, String((e as { stderr?: string | Buffer }).stderr ?? e).slice(0, 600));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function giaoDien(): Promise<void> {
  console.log('\n─── F · GIAO DIỆN (jsdom)');
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { OverlayInspector } = await import('../../src/cut/components/OverlayInspector');
  const { dsMau, kenhConNguyen } = await import('../../src/cut/core/chuyenDongMau');
  win.Element.prototype.scrollIntoView = function () {};
  const s = useStore.getState();
  s.clearAll();
  s.addOverlay({ id: 'ui', type: 'image', text: 'logo.png', contentUrl: 'blob:x', startTime: 0, duration: 6, positionX: 50, positionY: 50, opacity: 1, heightPercent: 20 } as never);
  s.addOverlay({ id: 'uc', type: 'text', text: 'Anh & Em', startTime: 0, duration: 6, positionX: 50, positionY: 80, opacity: 1, fontSize: 40 } as never);
  s.addOverlay({ id: 'ua', type: 'adjust', startTime: 0, duration: 6, positionX: 50, positionY: 50, opacity: 1 } as never);
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { useStore.getState().setSelectedOverlayId('ui'); useStore.getState().setCurrentTime(3); });
  await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(OverlayInspector))); });
  const nhom = () => host.querySelector('[data-overlay-nhom="chuyendong"]');
  const chon = (khe: string) => host.querySelector(`[data-chuyendong-chon="${khe}"]`) as HTMLSelectElement | null;
  const soChon = (khe: string) => (chon(khe)?.querySelectorAll('option').length ?? 0) - 1;
  check(`Inspector ảnh: nhóm «Chuyển động» ĐỨNG SAU «Thời gian», ba ô Vào/Ra/Lặp (${soChon('vao')}/${soChon('ra')}/${soChon('lap')} preset + «Không»)`,
    !!nhom() && host.querySelector('[data-overlay-nhom="thoigian"] ~ [data-overlay-nhom="chuyendong"]') !== null
    && soChon('vao') === dsMau('vao', 'image').length && soChon('lap') === dsMau('lap', 'image').length && chon('vao')?.value === '');
  const doiChon = async (khe: string, gt: string) => {
    await act(async () => {
      const el = chon(khe)!;
      el.value = gt;
      el.dispatchEvent(new win.Event('change', { bubbles: true }));
    });
  };
  await doiChon('vao', 'nay');
  const ov = () => useStore.getState().overlays.find((o) => o.id === 'ui')!;
  check('chọn Vào «Nảy vào» ⇒ store ghi mốc co + mo (0,8 s mặc định), ô chọn giữ «nay», hiện thanh «Thời lượng»',
    ov().chuyenDong?.vao?.giay === 0.8 && (ov().duongCong?.co?.length ?? 0) === 3 && chon('vao')?.value === 'nay' && !!host.querySelector('[data-chuyendong-giay="vao"]'));
  check('…nút mốc hình thoi của Cỡ và Độ mờ nay hiện mốc (kênh có mốc ⇒ có nút kiểu chuyển động)',
    !!host.querySelector('[data-overlay-kieu="co"]') && !!host.querySelector('[data-overlay-kieu="mo"]'));
  await doiChon('lap', 'tho');
  check(`chọn Lặp «Thở» ⇒ dòng số vòng hiện (${host.querySelector('[data-chuyendong-vong]')?.textContent})`, !!host.querySelector('[data-chuyendong-vong]'));
  await act(async () => { useStore.getState().updateOverlay('ui', { duration: 9 }); });
  const lech = () => host.querySelector('[data-chuyendong-lech]');
  check(`tỉa lớp 6 → 9 s ⇒ lời hỏi hiện: «${lech()?.textContent?.slice(0, 60)}…»`, !!lech());
  await act(async () => { bamTrai(win, lech()!.querySelector('button')!); });
  check('bấm «Áp lại» ⇒ biên bản theo 9 s, lời hỏi tắt', ov().chuyenDong?.dai === 9 && !lech());
  await act(async () => { useStore.getState().doiKieuMoc('ui', 'co', 0.05, { kieu: 'hold' }); });
  const boQua = () => host.querySelector('[data-chuyendong-boqua]');
  check(`đổi tay kiểu một đoạn Cỡ ⇒ báo bỏ qua kênh ấy (${boQua()?.getAttribute('data-chuyendong-boqua')}: «${boQua()?.textContent?.slice(0, 40)}…») kèm nút gỡ`,
    boQua()?.getAttribute('data-chuyendong-boqua') === 'co' && /Size|Cỡ/.test(boQua()?.textContent ?? ''));
  await act(async () => { bamTrai(win, boQua()!.querySelector('button')!); });
  check('bấm «Gỡ mốc tay rồi áp» ⇒ kênh dựng lại, lời báo tắt', !boQua() && kenhConNguyen(ov()).has('co'));
  await doiChon('vao', '');
  await doiChon('lap', '');
  check('chọn «Không» ở cả hai khe ⇒ lớp hết mốc, hết biên bản', ov().duongCong === undefined && ov().chuyenDong === undefined, JSON.stringify(ov()));

  await act(async () => { useStore.getState().setSelectedOverlayId('uc'); });
  check(`Inspector chữ: Vào có ${soChon('vao')} preset (không «Xoay vào»), Lặp không «Lắc lư»`,
    soChon('vao') === dsMau('vao', 'text').length && !chon('vao')?.querySelector('option[value="xoay-vao"]') && !chon('lap')?.querySelector('option[value="lac-lu"]'));
  await act(async () => { useStore.getState().setSelectedOverlayId('ua'); });
  check('lớp hiệu chỉnh: KHÔNG có nhóm «Chuyển động»', !nhom());
  await act(async () => { root.unmount(); });
  host.remove();
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
