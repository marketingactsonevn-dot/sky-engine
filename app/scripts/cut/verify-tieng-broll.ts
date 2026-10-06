/**
 * GATE TIẾNG CỦA B-ROLL — `npm run check:cut:tiengbroll` (HM-FC-27).
 *
 * Trước mục này B-roll CÂM ở cả hai đầu (argv chỉ lấy `[N:v]`, thẻ xem thử `muted`). Mục thêm MỘT núm
 * (`OverlayItem.tiengBroll`, 0…1, vắng = câm) và hứa sáu điều, mỗi điều một khối:
 *   A · THUẦN — chuẩn hoá một phép (kẹp, làm tròn 1 %, rác ⇒ câm), 0 GỠ khoá, âm lượng xem thử theo cửa «vào
 *       file» + loa tổng, và câu «dựng nhánh tiếng không» đòi CẢ ý định lẫn `coTieng` của lượt dọn sân.
 *   B · IDENTITY + CON DẤU — lớp câm (mọi lớp cũ): add-in không mang khoá mới, argv trùng từng byte, dấu y
 *       nguyên; bật tiếng mà file chưa được hỏi (`coTieng` vắng) cũng trùng byte (không bao giờ `[N:a]` mù);
 *       dấu đổi khi bật / đổi mức, về 0 thì về đúng dấu cũ; ảnh mang khoá lạc không đổi dấu.
 *   C · ARGV — nhánh `[N:a]` của CHÍNH `-i` B-roll, đúng thứ tự mắt, đúng đoạn đọc (mép đọc, tốc độ riêng),
 *       sau nhạc trong `amix`; nhóm gộp «không tiếng» không mọc nhánh; mảnh câm của nhóm có tiếng có nền im.
 *   D · DỌN SÂN — `stagePlanTiengBroll`: file có tiếng ⇒ `coTieng`; file câm ⇒ câu báo, không `coTieng`;
 *       mỗi file hỏi một lần cho cả lô; đi qua cả mảnh nhóm gộp.
 *   E · DỰ ÁN — lưu-mở giữ số; rác/0/âm bị bỏ; > 1 kẹp; ảnh mang khoá bị bỏ.
 *   F · FILE RA THẬT (sidecar ffmpeg) — tone 1 kHz của B-roll có trong file ĐÚNG cửa sổ (Goertzel), tiếng
 *       gốc 300 Hz giữ nguyên, 50 % = −6,02 dB, tốc độ riêng giữ/đổi cao độ, B-roll câm không vỡ clip (và
 *       đối chứng dương: ép `coTieng` lên file câm thì ffmpeg CHẾT — lý do lượt dọn sân tồn tại), mảnh câm
 *       của nhóm gộp có tiếng dài đủ mảnh.
 *   G · GIAO DIỆN — Inspector thật (jsdom): nhóm «Tiếng của B-roll» chỉ ở B-roll, kéo núm ghi số, về 0 gỡ khoá.
 *
 * Chạy: npx tsx scripts/cut/verify-tieng-broll.ts
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import { goInput, moMoiTruong } from './dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = false;
win.HTMLMediaElement.prototype.pause = () => {};
win.HTMLMediaElement.prototype.load = () => {};
g.HTMLMediaElement = win.HTMLMediaElement;
win.Element.prototype.scrollIntoView = function () {};

const run = promisify(execFile);
const APP = resolve(import.meta.dirname, '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

let passed = 0;
let failed = 0;
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); }
  else { failed += 1; console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};
const tick = () => new Promise((r) => setTimeout(r, 0));
const nhip = async () => { await tick(); await tick(); await tick(); };

async function main(): Promise<void> {
  const TB = await import('../../src/cut/core/tiengBroll');
  const { buildCutArgs, khoTiengCuaManh } = await import('../../src/cut/engine/ffmpegArgs');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const { segmentFingerprint } = await import('../../src/cut/core/fingerprint');
  const { addInsDigestOf } = await import('../../src/cut/core/addInCoverage');
  const { resolveClipAddIns, stagePlanTiengBroll } = await import('../../src/cut/services/mediaExportService');
  const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
  const { useStore } = await import('../../src/cut/store/useStore');
  type OverlayItem = import('../../src/cut/types').OverlayItem;
  type VideoSegment = import('../../src/cut/types').VideoSegment;
  type RenderSettings = import('../../src/cut/core/types').RenderSettings;

  const settings: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/tb', mode: 'precise', encoder: 'h264', quality: 26 };
  const clip = (them: Partial<VideoSegment> = {}): VideoSegment =>
    ({ id: 'c1', startTime: 0, endTime: 6, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [], musicIds: [], ...them }) as VideoSegment;
  const broll = (them: Partial<OverlayItem> = {}): OverlayItem =>
    ({ id: 'ov1', type: 'video', startTime: 2, duration: 2, positionX: 50, positionY: 50, opacity: 1,
       sourcePath: '/tmp/broll.mp4', contentUrl: 'asset://broll.mp4', ...them }) as OverlayItem;
  const thuVien = (ovs: OverlayItem[]) => ({ overlays: ovs, musicTracks: [], attachedOverlayIds: new Set(ovs.map((o) => o.id)) });
  const argvCua = (addIns: unknown, them: Record<string, unknown> = {}) =>
    buildCutArgs({ inputPath: '/tmp/nen.mp4', outputPath: '/tmp/ra.mp4', start: 0, end: 6, mode: 'precise', settings, probe: null, addIns: addIns as never, ...them } as never);
  const fc = (argv: string[]) => argv[argv.indexOf('-filter_complex') + 1] ?? '';

  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('─── A · THUẦN: một phép chuẩn hoá, cửa xem thử, câu «dựng nhánh tiếng không»');
  {
    check('A1 · vắng / 0 / âm / NaN / chuỗi ⇒ câm (0)',
      [undefined, 0, -0.3, Number.NaN, '0.5' as never].every((v) => TB.tiengBrollCua({ type: 'video', tiengBroll: v }) === 0));
    check('A2 · kẹp trần 1 và làm tròn 1 % (0,456 → 0,46; 3 → 1)',
      TB.tiengBrollCua({ type: 'video', tiengBroll: 0.456 }) === 0.46 && TB.tiengBrollCua({ type: 'video', tiengBroll: 3 }) === 1);
    check('A3 · họ khác `video` mang khoá lạc ⇒ 0 (ảnh không có tiếng)', TB.tiengBrollCua({ type: 'image', tiengBroll: 0.8 }) === 0);
    const v0 = TB.banVaTiengBroll(0);
    check('A4 · kéo về 0 ⇒ bản vá GỠ khoá (`tiengBroll: undefined`), không ghi số 0',
      'tiengBroll' in v0 && v0.tiengBroll === undefined && TB.banVaTiengBroll(0.004).tiengBroll === undefined);
    check('A5 · bản vá 0,5 ⇒ 0,5', TB.banVaTiengBroll(0.5).tiengBroll === 0.5);
    const lop = { type: 'video' as const, tiengBroll: 0.8 };
    check('A6 · xem thử = mức × loa tổng (0,8 × 0,5 = 0,4)', Math.abs(TB.amLuongXemThuBroll(lop, { volume: 0.5, muted: false }, true) - 0.4) < 1e-12);
    check('A7 · lớp không vào file ở giây này ⇒ xem thử CÂM (file ra không có tiếng ấy)', TB.amLuongXemThuBroll(lop, { volume: 1, muted: false }, false) === 0);
    check('A8 · loa tổng câm ⇒ câm; lớp câm ⇒ câm',
      TB.amLuongXemThuBroll(lop, { volume: 1, muted: true }, true) === 0 && TB.amLuongXemThuBroll({ type: 'video' }, { volume: 1, muted: false }, true) === 0);
    check('A9 · dựng nhánh tiếng CHỈ khi có ý định VÀ `coTieng` (lượt dọn sân đã hỏi ffprobe)',
      TB.tiengBrollDungDuoc({ path: '/x', tieng: 0.5, coTieng: true }) &&
      !TB.tiengBrollDungDuoc({ path: '/x', tieng: 0.5 }) &&
      !TB.tiengBrollDungDuoc({ path: '/x', coTieng: true }) &&
      !TB.tiengBrollDungDuoc({ path: '', tieng: 0.5, coTieng: true }));
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── B · IDENTITY + CON DẤU');
  {
    const seg = clip();
    const cam = resolveClipAddIns(seg, thuVien([broll()])).addIns?.videos?.[0];
    check('B1 · lớp câm ⇒ add-in KHÔNG mang khoá `tieng`/`coTieng`', !!cam && !('tieng' in cam) && !('coTieng' in cam), JSON.stringify(cam));
    const bat = resolveClipAddIns(seg, thuVien([broll({ tiengBroll: 0.7 })])).addIns?.videos?.[0];
    check('B2 · lớp bật 70 % ⇒ add-in `tieng: 0.7`, KHÔNG tự nhận `coTieng` (chưa hỏi đĩa)', bat?.tieng === 0.7 && !('coTieng' in (bat ?? {})), JSON.stringify(bat));
    const goc = argvCua({ videos: [cam] });
    const chuaHoi = argvCua({ videos: [bat] });
    check('B3 · bật tiếng mà file CHƯA được hỏi ⇒ argv trùng TỪNG BYTE lớp câm (không `[N:a]` mù)',
      JSON.stringify(goc) === JSON.stringify(chuaHoi));
    check('B4 · argv lớp câm không có `[1:a]` nào', !fc(goc).includes('[1:a]'));
    const daHoi = argvCua({ videos: [{ ...bat, coTieng: true }] });
    check('B5 · file có tiếng ⇒ argv có `[1:a]` + `amix`', fc(daHoi).includes('[1:a]') && fc(daHoi).includes('amix=inputs=2'), fc(daHoi));

    const gan = { overlays: new Set(['ov1']), music: new Set<string>() };
    const dau = (ovs: OverlayItem[]) => addInsDigestOf(seg, gan, ovs, []).overlays;
    const d0 = dau([broll()]);
    const d7 = dau([broll({ tiengBroll: 0.7 })]);
    const d8 = dau([broll({ tiengBroll: 0.8 })]);
    const dVe0 = dau([{ ...broll({ tiengBroll: 0.7 }), ...TB.banVaTiengBroll(0) }]);
    check('B6 · con dấu lớp câm KHÔNG có ô `tieng=` (không clip nào stale oan)', !d0.includes('tieng='), d0);
    check('B7 · bật 70 % ⇒ dấu đổi, ô `tieng=0.7`', d7 !== d0 && d7.includes('"tieng=0.7"'), d7);
    check('B8 · 70 % → 80 % ⇒ dấu đổi', d8 !== d7);
    check('B9 · kéo về 0 ⇒ dấu về ĐÚNG chuỗi cũ từng byte', dVe0 === d0);
    const anh = { ...broll({ type: 'image' }), tiengBroll: 0.9 } as OverlayItem;
    check('B10 · ảnh mang khoá lạc ⇒ dấu y như ảnh không khoá', dau([anh]) === dau([broll({ type: 'image' })]));
    const f0 = segmentFingerprint(seg, undefined, addInsDigestOf(seg, gan, [broll()], []), settings);
    const f7 = segmentFingerprint(seg, undefined, addInsDigestOf(seg, gan, [broll({ tiengBroll: 0.7 })], []), settings);
    check('B11 · con dấu CLIP đổi khi bật tiếng B-roll (bấm RENDER không bị báo «không có gì đổi»)', f0 !== f7);

    check('B12 · `khoTiengCuaManh`: nguồn câm + tiếng B-roll ⇒ «chuan» (cùng câu hỏi planAddIns)',
      khoTiengCuaManh({ videos: [{ ...bat, coTieng: true }] } as never, false) === 'chuan' &&
      khoTiengCuaManh({ videos: [bat] } as never, false) === 'khong' &&
      khoTiengCuaManh({ videos: [cam] } as never, true) === 'goc');
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── C · ARGV: nhánh `[N:a]`, thứ tự mắt, đoạn đọc, vị trí trong `amix`');
  const vid = (them: Record<string, unknown> = {}) =>
    ({ path: '/tmp/broll.mp4', startSec: 2, endSec: 4, positionX: 50, positionY: 50, opacity: 1, tieng: 1, coTieng: true, ...them });
  {
    const f = fc(argvCua({ images: [{ path: '/tmp/logo.png', startSec: 0, endSec: 6, positionX: 50, positionY: 50, opacity: 1 }], videos: [vid({ sourceInSec: 5, tieng: 0.5 })] }));
    const m = /\[2:a\]([^[]+)\[abr0\]/.exec(f);
    check('C1 · nhánh đọc ĐÚNG `-i` của B-roll (sau ảnh ⇒ chỉ số 2), không `-i` mới', !!m, f);
    check('C2 · thứ tự mắt: atrim(giây FILE 5→7) → asetpts → volume → aformat → adelay 2000 ms',
      m?.[1] === 'atrim=start=5:end=7,asetpts=PTS-STARTPTS,volume=0.5,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,adelay=2000:all=1',
      m?.[1]);
    const f2 = fc(argvCua({ videos: [vid({ tocDo: { rate: 2, giuCaoDo: true } })] }));
    check('C3 · tốc độ RIÊNG 2× giữ cao độ ⇒ đọc 4 s file (2→… = 0→4) rồi `atempo=2`, không mắt `volume` ở 100 %',
      /\[1:a\]atrim=start=0:end=4,asetpts=PTS-STARTPTS,atempo=2,aformat/.test(f2) && !/\[1:a\][^;]*volume/.test(f2), f2);
    const f3 = fc(argvCua({ videos: [vid({ tocDo: { rate: 2, giuCaoDo: false } })] }));
    check('C4 · tắt giữ cao độ ⇒ `asetrate` (cùng chuỗi tiếng gốc/nhạc dùng)', /\[1:a\][^;]*asetrate/.test(f3), f3);
    const f4 = fc(argvCua({ tocDo: { rate: 2, giuCaoDo: true }, videos: [vid()] }));
    check('C5 · clip NỀN 2× không đổi đoạn đọc của B-roll (B-roll chạy tốc độ của nó)', /\[1:a\]atrim=start=0:end=2,asetpts/.test(f4), f4);
    const f5 = fc(argvCua({ music: [{ path: '/tmp/nhac.mp3', startSec: 0, endSec: 6, volume: 0.8 }], videos: [vid()] }));
    check('C6 · có nhạc: nhãn `amix` theo thứ tự tiếng gốc → nhạc → B-roll', f5.includes('[asrc][amus0][abr0]amix=inputs=3:duration=first'), f5);
    const coNhac = { music: [{ path: '/tmp/nhac.mp3', startSec: 0, endSec: 6, volume: 0.8 }], videos: [vid({ tieng: undefined, coTieng: undefined })] };
    const coNhacCam = { ...coNhac, videos: [{ ...coNhac.videos[0] }] };
    delete (coNhacCam.videos[0] as Record<string, unknown>).tieng;
    delete (coNhacCam.videos[0] as Record<string, unknown>).coTieng;
    check('C7 · clip có nhạc + B-roll câm ⇒ argv trùng byte bản không có khoá mới (nhánh nhạc không nhích)',
      JSON.stringify(argvCua(coNhac)) === JSON.stringify(argvCua(coNhacCam)));
    const f6 = fc(argvCua({ muteSource: true, videos: [vid()] }));
    check('C8 · tắt tiếng gốc (clip lẻ) ⇒ chỉ tiếng B-roll, map thẳng nhãn, không amix', !f6.includes('amix') && f6.includes('[abr0]') && !f6.includes('[0:a]'), f6);
    const normCo = { width: 320, height: 240, fps: 30, withAudio: true };
    const a7 = argvCua({ muteSource: true, videos: [vid()] }, { normaliseForConcat: normCo });
    const f7 = fc(a7);
    check('C9 · mảnh CÂM của nhóm gộp có tiếng ⇒ nền im `anullsrc` + tiếng B-roll, `duration=first` (dài đủ mảnh)',
      a7.includes('anullsrc=channel_layout=stereo:sample_rate=48000') && f7.includes('[asilence][abr0]amix=inputs=2:duration=first'), f7);
    const a8 = argvCua({ videos: [vid()] }, { normaliseForConcat: { ...normCo, withAudio: false } });
    check('C10 · nhóm gộp đã quyết «không tiếng» ⇒ không nhánh `[N:a]`, vẫn `-an`', !fc(a8).includes(':a]') && a8.includes('-an'), fc(a8));
    const f9 = fc(argvCua({ videos: [vid({ startSec: 3, endSec: 3 })] }));
    check('C11 · cửa sổ dài 0 ⇒ không nhánh tiếng (cùng cửa `ghepBroll`)', !f9.includes('[1:a]'), f9);

    /* Nhóm gộp MỘT nguồn CÂM, mảnh đầu có tiếng B-roll: `duToanNhomGop` phải coi nhóm là CÓ tiếng (`withAudio`),
       không thì cả nhóm ra `-an` và tiếng B-roll mất im lặng. Mảnh trơn nhận nền im để concat không lệch luồng. */
    const { duToanNhomGop } = await import('../../src/cut/engine/nhomGop');
    const probeCam = { durationSec: 10, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [], video: { width: 320, height: 240, fps: 30, codec: 'h264' } };
    const ke = duToanNhomGop({
      task: { id: 'G', outputName: 'reel.mp4', start: 0, end: 8, mode: 'precise', pieces: [
        { start: 0, end: 4, mode: 'precise', addIns: { videos: [vid({ startSec: 1, endSec: 3 })] } },
        { start: 4, end: 8, mode: 'precise' },
      ] } as never,
      sourcePath: '/src.mp4', probe: probeCam as never, settings, stageDir: '/san', outputPath: '/ra/reel.mp4',
    });
    const a0 = ke.manh[0]?.args ?? [];
    const a1 = ke.manh[1]?.args ?? [];
    check('C12 · nhóm gộp nguồn câm + tiếng B-roll ⇒ mảnh có B-roll trộn nền im + `[abr0]`, mảnh trơn có nền im — không `-an`',
      fc(a0).includes('[asilence][abr0]amix') && a1.some((x) => x.includes('anullsrc')) && !a0.includes('-an') && !a1.includes('-an'),
      `${fc(a0).slice(-160)} | ${a1.includes('-an') ? '-an' : 'có tiếng'}`);
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── D · DỌN SÂN `stagePlanTiengBroll`');
  {
    const hoi: string[] = [];
    const probe = async (p: string) => { hoi.push(p); return p.includes('co-tieng'); };
    const addInsCo = { videos: [{ ...vid({ coTieng: undefined, path: '/x/co-tieng.mp4' }) }, { ...vid({ coTieng: undefined, path: '/x/cam.mp4' }) }] };
    const plan: any = {
      items: [
        { segmentId: 'a', addIns: JSON.parse(JSON.stringify(addInsCo)), addInNotes: [] },
        { segmentId: 'b', addIns: JSON.parse(JSON.stringify(addInsCo)), addInNotes: [] },
        { segmentId: 'g', addIns: null, addInNotes: [], pieces: [{ addIns: JSON.parse(JSON.stringify(addInsCo)) }] },
        { segmentId: 'c', addIns: { videos: [vid({ tieng: undefined, coTieng: undefined, path: '/x/khong-bat.mp4' })] }, addInNotes: [] },
      ],
      addInNotes: [],
    };
    const addInsKhongBat = plan.items[3].addIns;
    await stagePlanTiengBroll(plan, probe);
    const a = plan.items[0].addIns.videos;
    /* F2 26/09: file câm mang `coTieng: false` (ĐÃ hỏi) — dự báo tiếng vòm trước lượt dọn sân đọc «vắng» là có tiếng. */
    check('D1 · file có tiếng ⇒ `coTieng: true`; file câm ⇒ `false` (đã hỏi, không nhánh tiếng)', a[0].coTieng === true && a[1].coTieng === false && !TB.tiengBrollDungDuoc(a[1]), JSON.stringify(a));
    check('D2 · file câm ⇒ một câu trên hàng của clip (không vỡ lô)',
      plan.items[0].addInNotes.length === 1 && /no sound track|không có luồng tiếng/.test(plan.items[0].addInNotes[0]), JSON.stringify(plan.items[0].addInNotes));
    check('D3 · mỗi file hỏi MỘT lần cho cả lô (3 clip × 2 file ⇒ 2 lần hỏi)', hoi.length === 2, hoi.join(','));
    check('D4 · mảnh của nhóm gộp cũng được gắn', plan.items[2].pieces[0].addIns.videos[0].coTieng === true);
    check('D5 · lớp không bật tiếng ⇒ không hỏi đĩa, add-in giữ NGUYÊN object (không chép, không thêm khoá)',
      !hoi.includes('/x/khong-bat.mp4') && plan.items[3].addIns === addInsKhongBat && plan.items[3].addIns.videos[0].coTieng === undefined);
    const planLoi: any = { items: [{ segmentId: 'x', addIns: { videos: [vid({ coTieng: undefined })] }, addInNotes: [] }], addInNotes: [] };
    await stagePlanTiengBroll(planLoi, async () => { throw new Error('ffprobe chết'); });
    check('D6 · phép hỏi NÉM ⇒ coi như câm (`false`), không ném ra ngoài', planLoi.items[0].addIns.videos[0].coTieng === false);
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── E · DỰ ÁN: lưu-mở');
  {
    useStore.getState().clearAll();
    useStore.setState({ overlays: [broll({ tiengBroll: 0.35 }), broll({ id: 'ov2' })] } as never);
    const doc = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState())));
    check('E1 · 35 % sống qua một vòng lưu-mở; lớp câm vẫn không có khoá',
      doc.overlays[0]?.tiengBroll === 0.35 && !('tiengBroll' in (doc.overlays[1] ?? {})), JSON.stringify(doc.overlays.map((o) => o.tiengBroll)));
    const tho = JSON.parse(JSON.stringify(buildProjectDocument(useStore.getState())));
    tho.overlays = [
      { ...broll({ id: 'x1' }), tiengBroll: 0 },
      { ...broll({ id: 'x2' }), tiengBroll: -1 },
      { ...broll({ id: 'x3' }), tiengBroll: 'to' },
      { ...broll({ id: 'x4' }), tiengBroll: 7 },
      { ...broll({ id: 'x5', type: 'image' }), tiengBroll: 0.5 },
    ];
    const doc2 = parseProjectDocument(JSON.stringify(tho));
    const so = doc2.overlays.map((o) => o.tiengBroll);
    check('E2 · 0 / âm / chữ ⇒ vắng (câm); 7 ⇒ kẹp 1; ảnh mang khoá ⇒ bỏ',
      so[0] === undefined && so[1] === undefined && so[2] === undefined && so[3] === 1 && so[4] === undefined, JSON.stringify(so));
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── F · FILE RA THẬT (sidecar ffmpeg)');
  check('F0 · có sidecar ffmpeg', existsSync(FFMPEG), FFMPEG);
  if (existsSync(FFMPEG)) {
    const work = mkdtempSync(join(tmpdir(), 'hm-fc-27-'));
    try {
      const ff = (args: string[]) => run(FFMPEG, args, { maxBuffer: 1 << 26 });
      const SR = 16000;
      const nen = join(work, 'nen.mp4');
      const bro = join(work, 'broll.mp4');
      const broCam = join(work, 'broll-cam.mp4');
      await ff(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=320x240:r=30:d=6',
        '-f', 'lavfi', '-i', 'sine=f=300:r=48000:d=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', nen]);
      await ff(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:r=30:d=8',
        '-f', 'lavfi', '-i', 'sine=f=1000:r=48000:d=8', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', bro]);
      await ff(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:r=30:d=8',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', broCam]);

      const pcmCua = async (file: string): Promise<Float32Array> => {
        const raw = `${file}.f32`;
        await ff(['-y', '-hide_banner', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(SR), '-f', 'f32le', raw]);
        const buf = readFileSync(raw);
        return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
      };
      /** Biên độ thành phần tần số `hz` trong [tu, den] giây (Goertzel, chuẩn hoá ⇒ biên độ sin). */
      const bienDo = (pcm: Float32Array, hz: number, tu: number, den: number): number => {
        const i0 = Math.round(tu * SR);
        const i1 = Math.min(pcm.length, Math.round(den * SR));
        const n = i1 - i0;
        if (n <= 0) return 0;
        const w = (2 * Math.PI * hz) / SR;
        let re = 0;
        let im = 0;
        for (let i = 0; i < n; i += 1) {
          re += pcm[i0 + i] * Math.cos(w * i);
          im -= pcm[i0 + i] * Math.sin(w * i);
        }
        return (2 * Math.sqrt(re * re + im * im)) / n;
      };
      const db = (a: number, b: number) => 20 * Math.log10(Math.max(a, 1e-9) / Math.max(b, 1e-9));
      const xuat = async (addIns: unknown, ten: string, them: Record<string, unknown> = {}) => {
        const ra = join(work, `${ten}.mp4`);
        const argv = buildCutArgs({ inputPath: nen, outputPath: ra, start: 0, end: 6, mode: 'precise', settings, probe: null, addIns: addIns as never, ...them } as never);
        await ff(argv);
        return ra;
      };
      const lopF = (them: Record<string, unknown> = {}) =>
        ({ path: bro, startSec: 2, endSec: 4, positionX: 50, positionY: 50, opacity: 1, heightPercent: 30, tieng: 1, coTieng: true, ...them });

      const pDu = await pcmCua(await xuat({ videos: [lopF()] }, 'du'));
      const pCam = await pcmCua(await xuat({ videos: [lopF({ tieng: undefined, coTieng: undefined })] }, 'cam'));
      const trong = bienDo(pDu, 1000, 2.2, 3.8);
      const truoc = bienDo(pDu, 1000, 0.2, 1.8);
      const sau = bienDo(pDu, 1000, 4.2, 5.8);
      console.log(`  · 1 kHz: trước ${truoc.toExponential(2)} · trong ${trong.toExponential(2)} · sau ${sau.toExponential(2)}`);
      check(`F1 · tone B-roll CÓ trong cửa sổ [2, 4] (${db(trong, 1).toFixed(1)} dBFS) và ≥ 40 dB trên hai bên cửa sổ`,
        trong > 0.1 && db(trong, truoc) >= 40 && db(trong, sau) >= 40, `${db(trong, truoc).toFixed(1)} / ${db(trong, sau).toFixed(1)} dB`);
      const camTrong = bienDo(pCam, 1000, 2.2, 3.8);
      check(`F2 · [đối chứng dương] lớp câm ⇒ không có 1 kHz trong cửa sổ (${db(camTrong, 1).toFixed(1)} dBFS) — thước thấy được sự vắng mặt`,
        db(trong, camTrong) >= 40, `${db(trong, camTrong).toFixed(1)} dB`);
      const goc300 = bienDo(pDu, 300, 2.2, 3.8);
      const goc300Cam = bienDo(pCam, 300, 2.2, 3.8);
      check(`F3 · tiếng gốc 300 Hz giữ nguyên mức khi trộn (amix normalize=0): lệch ${db(goc300, goc300Cam).toFixed(2)} dB`,
        Math.abs(db(goc300, goc300Cam)) <= 0.3);
      /* Mép vào: nửa biên độ của tone tại khe 5 ms quanh giây 2 — đúng cửa sổ, không lệch khung. */
      let mep = -1;
      for (let t = 1.8; t < 2.4; t += 0.002) {
        if (bienDo(pDu, 1000, t, t + 0.01) > trong / 2) { mep = t + 0.005; break; }
      }
      check(`F4 · tone vào ĐÚNG giây 2 (đo ${mep.toFixed(3)} s, dung sai ±25 ms)`, Math.abs(mep - 2) <= 0.025, String(mep));

      const pNua = await pcmCua(await xuat({ videos: [lopF({ tieng: 0.5 })] }, 'nua'));
      const nua = bienDo(pNua, 1000, 2.2, 3.8);
      check(`F5 · núm 50 % ⇒ ${db(nua, trong).toFixed(2)} dB so với 100 % (lý thuyết −6,02 ± 0,3)`, Math.abs(db(nua, trong) + 6.02) <= 0.3);

      const pGiu = await pcmCua(await xuat({ videos: [lopF({ tocDo: { rate: 2, giuCaoDo: true } })] }, 'giu'));
      const pDoi = await pcmCua(await xuat({ videos: [lopF({ tocDo: { rate: 2, giuCaoDo: false } })] }, 'doi'));
      check(`F6 · B-roll 2× GIỮ cao độ ⇒ vẫn 1 kHz (${db(bienDo(pGiu, 1000, 2.2, 3.8), bienDo(pGiu, 2000, 2.2, 3.8)).toFixed(1)} dB trên 2 kHz)`,
        db(bienDo(pGiu, 1000, 2.2, 3.8), bienDo(pGiu, 2000, 2.2, 3.8)) >= 20);
      /* HM-FC-35 đo đường MỘT nhánh `atempo` + `amix` trên CLI là không cụt; nhánh B-roll 2× là khuôn mới
         (atempo TRÊN nhánh phụ, amix duration=first theo tiếng gốc) ⇒ đo lại độ dài ngay ở đây. */
      check(`F6b · nhánh B-roll 2× (atempo) + amix KHÔNG cụt tiếng: luồng tiếng dài ${(pGiu.length / SR).toFixed(3)} s ≈ clip 6 s`,
        Math.abs(pGiu.length / SR - 6) <= 0.05);
      check(`F7 · B-roll 2× TẮT giữ cao độ ⇒ lên 2 kHz (${db(bienDo(pDoi, 2000, 2.2, 3.8), bienDo(pDoi, 1000, 2.2, 3.8)).toFixed(1)} dB trên 1 kHz)`,
        db(bienDo(pDoi, 2000, 2.2, 3.8), bienDo(pDoi, 1000, 2.2, 3.8)) >= 20);

      /* B-roll KHÔNG có luồng tiếng: lượt dọn sân không gắn `coTieng` ⇒ clip ra bình thường. Đối chứng dương:
         ép `coTieng` lên đúng file ấy ⇒ ffmpeg chết — chính lý do `[N:a]` phải chờ ffprobe. */
      let camOk = true;
      try { await xuat({ videos: [lopF({ path: broCam, coTieng: undefined })] }, 'bcam'); } catch { camOk = false; }
      check('F8 · B-roll không có luồng tiếng + núm bật (chưa `coTieng`) ⇒ clip xuất bình thường', camOk);
      let epChet = false;
      try { await xuat({ videos: [lopF({ path: broCam })] }, 'bcam-ep'); } catch { epChet = true; }
      check('F9 · [đối chứng dương] ép `coTieng` lên file câm ⇒ ffmpeg CHẾT (lượt dọn sân là bắt buộc)', epChet);

      const manh = await xuat({ muteSource: true, videos: [lopF()] }, 'manh', { normaliseForConcat: { width: 320, height: 240, fps: 30, withAudio: true } });
      const pManh = await pcmCua(manh);
      const daiTieng = pManh.length / SR;
      check(`F10 · mảnh câm của nhóm gộp có tiếng: luồng tiếng dài ${daiTieng.toFixed(3)} s ≈ mảnh 6 s (nền im) và có tone ở [2, 4]`,
        Math.abs(daiTieng - 6) <= 0.05 && bienDo(pManh, 1000, 2.2, 3.8) > 0.1);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── G · GIAO DIỆN: Inspector thật');
  {
    const React = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { OverlayInspector } = await import('../../src/cut/components/OverlayInspector');
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    const moBang = async (ov: OverlayItem) => {
      useStore.getState().clearAll();
      useStore.setState({ overlays: [ov], selectedOverlayId: ov.id, undoStack: [], redoStack: [] } as never);
      await nhip();
    };
    root.render(React.createElement(React.StrictMode, null, React.createElement(OverlayInspector)));
    await moBang(broll({ type: 'image' }));
    check('G1 · lớp ẢNH ⇒ không có nhóm «Tiếng của B-roll»', !host.querySelector('[data-overlay-nhom="tieng"]'));
    await moBang(broll());
    const nhom = host.querySelector('[data-overlay-nhom="tieng"]');
    const nut = host.querySelector('input[data-broll-tieng]') as HTMLInputElement | null;
    check('G2 · B-roll ⇒ có nhóm + núm, núm ở 0 (câm)', !!nhom && !!nut && nut.value === '0', nut?.value);
    if (nut) goInput(win, nut, '45');
    await nhip();
    check('G3 · kéo núm 45 ⇒ lớp `tiengBroll: 0.45`', useStore.getState().overlays[0]?.tiengBroll === 0.45, String(useStore.getState().overlays[0]?.tiengBroll));
    const nut2 = host.querySelector('input[data-broll-tieng]') as HTMLInputElement | null;
    if (nut2) goInput(win, nut2, '0');
    await nhip();
    const sau = useStore.getState().overlays[0] as unknown as Record<string, unknown>;
    check('G4 · kéo về 0 ⇒ khoá bị GỠ (lớp về đúng hình dạng cũ)', sau.tiengBroll === undefined, JSON.stringify(sau.tiengBroll));
    root.unmount();
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  /* H · KHUNG XEM THẬT (VideoPlayer trong jsdom). Bàn đo thẻ <video> cùng công thức `verify-broll-xemtruoc`
     (jsdom không giải mã gì: thẻ tự báo `loadeddata` + khổ thật; ngòi bút 2D giả). Thẻ B-roll không bao giờ
     vào DOM, nên bắt nó ở `document.createElement`. Đo HỢP ĐỒNG của vòng vẽ: lớp câm không chạm thẻ; bật tiếng
     ⇒ mở tiếng đúng mức; lớp không vào file ⇒ câm; về 0 ⇒ câm lại. */
  console.log('\n─── H · KHUNG XEM: thẻ <video> B-roll');
  {
    const moTaSrc = Object.getOwnPropertyDescriptor(win.HTMLMediaElement.prototype, 'src')!;
    for (const [ten, lay] of [
      ['error', () => null],
      ['readyState', (t: any) => (t.__sanSang ? 4 : 0)],
      ['videoWidth', (t: any) => (t.__sanSang ? 320 : 0)],
      ['videoHeight', (t: any) => (t.__sanSang ? 240 : 0)],
      ['duration', (t: any) => (t.__sanSang ? 20 : NaN)],
      ['paused', (t: any) => t.__dungHinh !== false],
    ] as const) {
      Object.defineProperty(win.HTMLVideoElement.prototype, ten, { configurable: true, get(this: any) { return lay(this); } });
    }
    win.HTMLMediaElement.prototype.play = function (this: any) { this.__dungHinh = false; return Promise.resolve(); };
    win.HTMLMediaElement.prototype.pause = function (this: any) { this.__dungHinh = true; };
    Object.defineProperty(win.HTMLMediaElement.prototype, 'src', {
      configurable: true,
      get(this: any) { return moTaSrc.get!.call(this); },
      set(this: any, v: string) {
        moTaSrc.set!.call(this, v);
        this.__sanSang = false;
        setTimeout(() => { this.__sanSang = true; this.dispatchEvent(new win.Event('loadeddata')); }, 5);
      },
    });
    const gocRect = win.Element.prototype.getBoundingClientRect;
    win.Element.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (this.hasAttribute?.('data-stage-area')) {
        return { left: 0, top: 0, x: 0, y: 0, right: 800, bottom: 460, width: 800, height: 460, toJSON() {} } as DOMRect;
      }
      return gocRect.call(this);
    };
    for (const [thuoc, so] of [['clientWidth', 800], ['clientHeight', 460]] as const) {
      Object.defineProperty(win.HTMLElement.prototype, thuoc, {
        configurable: true,
        get(this: HTMLElement) { return this.tagName === 'CANVAS' ? so : 0; },
      });
    }
    win.HTMLCanvasElement.prototype.getContext = function (this: any, loai: string) {
      if (loai !== '2d') return null;
      const khong = () => {};
      return {
        canvas: this, save: khong, restore: khong, beginPath: khong, rect: khong, clip: khong, translate: khong, rotate: khong,
        fillRect: khong, fillText: khong, strokeText: khong, roundRect: khong, fill: khong, moveTo: khong, lineTo: khong,
        closePath: khong, arc: khong, clearRect: khong, setLineDash: khong, drawImage: khong, scale: khong, setTransform: khong,
        measureText: (c: string) => ({ width: c.length * 10 }), font: '10px sans-serif', globalAlpha: 1, fillStyle: '#000',
        strokeStyle: '#000', lineWidth: 1, textAlign: 'left', textBaseline: 'alphabetic', globalCompositeOperation: 'source-over',
        shadowColor: '', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
      };
    } as never;
    const theTao: HTMLVideoElement[] = [];
    const taoGoc = win.document.createElement.bind(win.document);
    win.document.createElement = (tag: string, ...r: unknown[]) => {
      const el = taoGoc(tag, ...(r as []));
      if (String(tag).toLowerCase() === 'video') theTao.push(el);
      return el;
    };

    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const VP = await import('../../src/cut/components/VideoPlayer');
    const cho = async (ms = 80) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
    const NG = { path: '/tmp/nguon-hm27.mp4', name: 'nguon-hm27.mp4', sizeBytes: 1 };
    await act(async () => {
      const st = useStore.getState();
      st.clearAll();
      st.setSourceRef(NG as never);
      st.loadSourceClip(NG.name, 100);
      st.setVideoSource('blob:http://localhost/V', NG.name, 100);
      st.setCurrentTime(1);
      st.addOverlay(broll({ id: 'ov-h', startTime: 0, duration: 10, contentUrl: 'file:///x/b.mp4', sourcePath: '/x/b.mp4' }));
      useStore.setState({ segments: [clip({ id: 'ch', startTime: 0, endTime: 10, overlayIds: ['ov-h'] })] } as never);
    });
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(VP.VideoPlayer))); });
    await cho(150);
    const theBroll = () => theTao.filter((el) => !el.isConnected && (el.getAttribute('src') ?? '').includes('/x/b.mp4')).at(-1);
    const t0 = theBroll();
    check('H1 · lớp câm (mọi lớp cũ) ⇒ thẻ B-roll vẫn `muted`, `volume` không bị ghi', !!t0 && t0.muted === true && t0.volume === 1,
      t0 ? `muted ${t0.muted} · volume ${t0.volume}` : '(không bắt được thẻ B-roll)');
    await act(async () => { useStore.getState().updateOverlay('ov-h', { tiengBroll: 0.6 }); });
    await cho(150);
    const t1 = theBroll();
    check('H2 · bật 60 % ⇒ thẻ mở tiếng, `volume` 0,6 (loa tổng 100 %)', !!t1 && t1.muted === false && Math.abs(t1.volume - 0.6) < 1e-6,
      t1 ? `muted ${t1.muted} · volume ${t1.volume}` : '(không bắt được thẻ)');
    await act(async () => { useStore.setState({ segments: [clip({ id: 'ch', startTime: 0, endTime: 10, overlayIds: [] })] } as never); });
    await cho(150);
    const t2 = theBroll();
    check('H3 · lớp MỒ CÔI (không clip nào nhận ⇒ không vào file) ⇒ thẻ câm', !!t2 && t2.muted === true, t2 ? `muted ${t2.muted}` : '');
    await act(async () => {
      useStore.setState({ segments: [clip({ id: 'ch', startTime: 0, endTime: 10, overlayIds: ['ov-h'] })] } as never);
      useStore.getState().updateOverlay('ov-h', TB.banVaTiengBroll(0));
    });
    await cho(150);
    const t3 = theBroll();
    check('H4 · kéo về 0 ⇒ thẻ câm lại', !!t3 && t3.muted === true, t3 ? `muted ${t3.muted}` : '');
    await act(async () => { root.unmount(); });
  }

  console.log(`\n${failed === 0 ? '✓' : '✗'} check:cut:tiengbroll — ${passed} đạt, ${failed} trượt`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
