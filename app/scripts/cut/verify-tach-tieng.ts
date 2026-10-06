/**
 * GATE: TẮT TIẾNG CLIP · TÁCH ÂM THANH · DẢI SÓNG TRÊN THẺ CLIP (mũi F13, 31/08/2026).
 *
 * Ba việc Đại ca giao trong một lượt, và cả ba chạm vào MỘT sự thật: «tiếng của clip này rồi sẽ
 * ra sao trong file giao cho khách».
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO GATE NÀY PHẢI CÓ — HAI LỖI CÓ THẬT, KHÔNG PHẢI GIẢ ĐỊNH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * 1. NÚT TẮT TIẾNG TỪNG LÀ NHÀ HÁT, VÀ MÃ TỰ KHAI. `SegmentCard.tsx` mang một chú thích dài
 *    ([VID-01 / RG-28]) kể rằng nút ấy đã bị GỠ BỎ vì bấm thì icon đỏ lên còn file ra vẫn còn
 *    nguyên tiếng — `buildCutArgs` khi đó map `0:a:0?` vô điều kiện, không có `-an` nào. Chú
 *    thích ấy đặt sẵn điều kiện phục hồi: «Restore it the moment `engine/ffmpegArgs.ts` learns to
 *    emit `-an` for a muted segment». Mũi này phục hồi nút — nên §1 dưới đây phải chứng minh
 *    điều kiện ấy ĐANG đúng, và phải đỏ lên ngày nó thôi đúng. Một cái nút không có máy canh là
 *    một nhà hát đang chờ mở màn lại.
 *
 * 2. CON DẤU CLIP LÀ CHỖ CẢ HAI VIỆC CÙNG CHẾT ÂM THẦM. Tắt tiếng và tách tiếng đều ĐỔI BYTE
 *    FILE RA. Nếu con dấu không nhớ, thì: Đại ca tắt tiếng → bấm RENDER → `pendingSegments` thấy
 *    con dấu y hệt → `PipelineBar` báo «file cũ còn khớp» → KHÔNG ghi lại một byte → Đại ca giao
 *    băng còn nguyên tiếng. Đúng sáu bước mà `verify-con-dau.ts` đã kể cho ô 14, ở một ô khác.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NĂM NHÓM PHÉP
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   §1 TẮT TIẾNG ĐI TỚI FFMPEG — chuỗi `isMuted` → `addIns.muteSource` → `-an`, cả đường COPY
 *      lẫn đường LỌC (có bed nhạc), và nghịch lại.
 *   §2 CON DẤU — hai nửa (ô `isMuted` và ô `addIns.music`) được khẳng định RIÊNG, để bỏ mất một
 *      nửa vẫn đỏ.
 *   §3 `tachAmThanh` TRÊN STORE THẬT — đẻ đúng một dải, đúng chỗ, đúng cửa sổ nguồn, gắn vào
 *      clip, câm clip, và ⌘Z một lần trả về đủ cả hai nửa. Bốn cửa từ chối, mỗi cửa một phép.
 *   §4 DẢI SÓNG: phần THUẦN — `lyDoKhongSong`, bảng chân trị + hai mép trần.
 *   §5 DẢI SÓNG: phần NỐI DÂY — thẻ clip có vẽ không, file câm có im không, và lời gọi có truyền
 *      ĐÚNG `segment.startTime` (không phải `timelineStart`) làm cửa sổ nguồn không.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MƯỜI HAI PHÉP NGHỊCH ĐÃ CHẠY THẬT — mỗi dòng là một lượt sửa mã, chạy gate, đọc số, hoàn nguyên.
 * Số ở cột phải là số phép ĐỎ ĐO ĐƯỢC, không phải số ước lượng.
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   · `ffmpegArgs:210` nhánh COPY mất `-an` (ĐÚNG lỗi [VID-01] cũ)          ⇒ 1 đỏ (§1)
 *   · `ffmpegArgs:379` nhánh LỌC-không-nhạc mất `-an`                       ⇒ 1 đỏ (§1)
 *   · `ffmpegArgs:386` `keepSource` thôi hỏi `muteSource` (tiếng gốc quay
 *     lại qua `amix`, tức người dựng nghe ĐÚP sau khi tách)                 ⇒ 1 đỏ (§1)
 *   · `fingerprint:167` bỏ ô `segment.isMuted ? 'm' : ''`                   ⇒ 1 đỏ (§2)
 *   · `tachAmThanh` quên `isMuted: true`                                    ⇒ 2 đỏ (§3)
 *   · `tachAmThanh` quên nhét bed vào `musicIds` (bed thành MỒ CÔI, không
 *     clip nào nung nó ⇒ file ra IM TIẾNG hoàn toàn)                        ⇒ 3 đỏ (§3)
 *   · bỏ cửa byte trong `lyDoKhongSong`                                     ⇒ 2 đỏ (§4 + §5)
 *   · `SegmentCard` truyền `timelineStart` thay `segment.startTime`         ⇒ 1 đỏ (§5b)
 *
 *   ── mũi TIẾNG, 31/08 (bốn lỗi Đại ca báo trên bản 4.3) ───────────────────────────────
 *   · `VideoPlayer` bỏ `clipTatTieng` khỏi `video.muted` — ĐÚNG NGUYÊN VĂN
 *     trạng thái bản 4.3 Đại ca đang cầm, tức phép này TÁI HIỆN lỗi ① và ③  ⇒ 3 đỏ (§6)
 *   · `MusicClip` quay về `top: 4px` cố định (một hàng, hình cũ)            ⇒ 3 đỏ (§7)
 *   · `xepHangAmThanh` gộp hai lớp làm một («chỗ nào trống thì nhét»)       ⇒ 4 đỏ (§7)
 *   · `SegmentCard` bỏ `!daTachTieng` khỏi `songBat` (lỗi ③ nguyên trạng)   ⇒ 2 đỏ (§8)
 *   · `SegmentCard` đổi `!daTachTieng` thành `!segment.isMuted` — tức cách
 *     «sửa» rẻ tiền: tắt sóng cho MỌI clip câm, phá lý lẽ mũi F13           ⇒ 1 đỏ (§8)
 *
 *   ── 05/09, TRẢ LẠI HÀNH VI 6.1: xoá dải tiếng ⇒ clip có tiếng lại ──────────────────────
 *   · `deleteMusicTrack` bỏ nửa `isMuted: false` (trạng thái trước 05/09)   ⇒ 1 đỏ (§6)
 *   · `deleteMusicTrack` bỏ cửa `betNguonCuaDai` (xoá bed NHẠC cũng mở
 *     tiếng clip — đổi bản trộn sau lưng người dựng)                        ⇒ 2 đỏ (§6)
 *
 * ⚠️ MỘT PHÉP NGHỊCH KHÔNG ĐỎ ĐÃ SỬA CHÍNH GATE NÀY, ghi lại vì nó là bài học: bản đầu chỉ thử
 * nhánh COPY, nên gỡ `-an` ở nhánh LỌC (`:379`) vẫn xanh trọn. Mà `:379` chính là ca «clip tắt
 * tiếng CÓ overlay» — rất thường gặp, và im lặng ra file còn tiếng. Một phép nghịch không đỏ
 * không phải là mã đúng; nó là phép thử chưa canh chỗ mình tưởng.
 *
 * Chạy: npx tsx scripts/cut/verify-tach-tieng.ts   (nằm trong npm run check:cut)
 */

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { moMoiTruong } from './dom-that';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');

const failures: string[] = [];
let passed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (ok) passed += 1;
  else failures.push(label);
};

import type { ProbeResult, ProbeStream } from '../../src/cut/core/types';
import type { VideoSegment } from '../../src/cut/types';
import { clipConTiengGoc } from '../../src/cut/types';

const LUONG_TIENG: ProbeStream = {
  index: 1,
  codecType: 'audio',
  codecName: 'aac',
} as unknown as ProbeStream;

/** Probe của một file CÓ tiếng. `audio` là trường tiện lợi mà `ProbeResult` đã khai sẵn. */
function probeCoTieng(durationSec: number, sizeBytes: number): ProbeResult {
  return {
    durationSec,
    startTimeSec: 0,
    sizeBytes,
    formatName: 'mov,mp4',
    bitrateBps: 0,
    streams: [LUONG_TIENG],
    audio: LUONG_TIENG,
  };
}

/** Probe của một file KHÔNG có tiếng — ca «(a) file video có thể không có tiếng» của lời giao việc. */
function probeCam(durationSec: number, sizeBytes: number): ProbeResult {
  return {
    durationSec,
    startTimeSec: 0,
    sizeBytes,
    formatName: 'mov,mp4',
    bitrateBps: 0,
    streams: [],
  };
}

function clipMau(over: Partial<VideoSegment> = {}): VideoSegment {
  return {
    id: 'seg-1',
    startTime: 10,
    endTime: 25,
    timelineStart: 100,
    tag: 'Close-up: Nen',
    isRetained: true,
    overlayIds: [],
    musicIds: [],
    ...over,
  } as VideoSegment;
}

async function main() {
  console.log('\n═══ TẮT TIẾNG · TÁCH ÂM THANH · SÓNG TRÊN THẺ CLIP\n');

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * §1 · TẮT TIẾNG ĐI TỚI TẬN FFMPEG
   * ══════════════════════════════════════════════════════════════════════════════════════
   * Ba mắt xích, và phép thử đi HẾT cả ba chứ không dừng ở mắt đầu: trường trên timeline →
   * cờ add-in → argv. Chỉ khẳng định mắt giữa là đúng cái sai của bản cũ — hồi ấy `isMuted`
   * cũng có, `muteSource` cũng có, chỉ thiếu đúng mắt cuối. */
  console.log('─── §1 · isMuted → addIns.muteSource → -an (cả đường COPY lẫn đường LỌC)');
  {
    const { resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');
    const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');

    const cam = resolveClipAddIns(clipMau({ isMuted: true }), null);
    const keu = resolveClipAddIns(clipMau({ isMuted: false }), null);
    check('clip isMuted ⇒ addIns.muteSource = true', cam.addIns?.muteSource === true, JSON.stringify(cam.addIns));
    /* The exporter door of §C-48 of `docs/BAY-FAST-CUT.md`. A SPLIT clip with the mute flag OFF: before
       the fix it gave `muteSource = false` ⇒ the output carried the original audio at the video's position
       AT THE SAME TIME as the audio strip that had been dragged elsewhere. */
    const daTach = resolveClipAddIns(clipMau({ isMuted: false, tiengTachSang: 'bed-x' }), null);
    check(
      'clip ĐÃ TÁCH (cờ mute TẮT) ⇒ vẫn `-an`: tiếng gốc KHÔNG được vào file',
      daTach.addIns?.muteSource === true,
      JSON.stringify(daTach.addIns),
    );
    check('clip không mute ⇒ KHÔNG có muteSource', !keu.addIns?.muteSource, JSON.stringify(keu.addIns));

    const catCam = buildCutArgs({
      inputPath: '/tmp/a.mp4',
      outputPath: '/tmp/r.mp4',
      start: 10,
      end: 25,
      mode: 'copy',
      settings: { encoder: 'auto', quality: 20, overwrite: true },
      probe: probeCoTieng(60, 1000),
      addIns: { muteSource: true },
    }).join(' ');
    const catKeu = buildCutArgs({
      inputPath: '/tmp/a.mp4',
      outputPath: '/tmp/r.mp4',
      start: 10,
      end: 25,
      mode: 'copy',
      settings: { encoder: 'auto', quality: 20, overwrite: true },
      probe: probeCoTieng(60, 1000),
    }).join(' ');
    check('đường COPY + muteSource ⇒ argv có -an', catCam.includes(' -an'), catCam);

    /* ĐƯỜNG LỌC KHÔNG NHẠC — nhánh RIÊNG, và nó phải có phép riêng. `ffmpegArgs` có HAI chỗ
       viết `-an`: một ở nhánh copy (`:210`) và một ở nhánh dựng maps khi clip KHÔNG mang bed
       (`:379`). Chỉ thử nhánh copy thì gỡ mất `:379` vẫn xanh — mà `:379` chính là ca «clip tắt
       tiếng, có overlay nên phải re-encode»: rất thường gặp, và im lặng ra file còn tiếng. */
    const catLocCam = buildCutArgs({
      inputPath: '/tmp/a.mp4',
      outputPath: '/tmp/r.mp4',
      start: 10,
      end: 25,
      mode: 'precise',
      settings: { encoder: 'h264', quality: 20, overwrite: true },
      probe: probeCoTieng(60, 1000),
      addIns: {
        muteSource: true,
        images: [
          { path: '/tmp/logo.png', startSec: 0, endSec: 15, positionX: 50, positionY: 50, scale: 1, opacity: 1 },
        ],
      } as never,
    }).join(' ');
    check('đường LỌC không nhạc + muteSource ⇒ argv có -an', catLocCam.includes(' -an'), catLocCam.slice(0, 400));
    check(
      'ĐỐI CHỨNG: cùng lệnh mà KHÔNG mute ⇒ map 0:a:0? chứ không -an',
      (() => {
        const keuLoc = buildCutArgs({
          inputPath: '/tmp/a.mp4',
          outputPath: '/tmp/r.mp4',
          start: 10,
          end: 25,
          mode: 'precise',
          settings: { encoder: 'h264', quality: 20, overwrite: true },
          probe: probeCoTieng(60, 1000),
          addIns: {
            images: [
              { path: '/tmp/logo.png', startSec: 0, endSec: 15, positionX: 50, positionY: 50, scale: 1, opacity: 1 },
            ],
          } as never,
        }).join(' ');
        return !keuLoc.includes(' -an') && keuLoc.includes('0:a:0?');
      })(),
    );
    check('đường COPY thường ⇒ argv KHÔNG có -an (map 0:a:0? như cũ)', !catKeu.includes(' -an') && catKeu.includes('0:a:0?'), catKeu);

    /*
     * ĐƯỜNG LỌC — ca nguy hiểm hơn hẳn, và là ca mà «tách âm thanh» sẽ đi qua MỖI LẦN.
     * Clip có bed nhạc thì `-an` không đủ: graph phải KHÔNG lấy `[0:a]` vào `amix`, nếu không
     * tiếng gốc quay lại bằng cửa sau và người dựng nghe ĐÚP. `keepSource` ở `:386` là chỗ ấy.
     */
    const bedPath = '/tmp/a.mp4';
    const catTron = buildCutArgs({
      inputPath: '/tmp/a.mp4',
      outputPath: '/tmp/r.mp4',
      start: 10,
      end: 25,
      mode: 'precise',
      settings: { encoder: 'h264', quality: 20, overwrite: true },
      probe: probeCoTieng(60, 1000),
      addIns: {
        muteSource: true,
        music: [
          {
            path: bedPath,
            startSec: 0,
            endSec: 15,
            sourceOffsetSec: 10,
            volume: 1,
            fadeInSec: 0,
            fadeOutSec: 0,
          },
        ],
      } as never,
    }).join(' ');
    check(
      'đường LỌC + muteSource ⇒ graph KHÔNG kéo [0:a] vào mix',
      !catTron.includes('[0:a]'),
      catTron.slice(0, 400),
    );
    check(
      'đường LỌC + muteSource ⇒ vẫn map đúng dải tiếng đã tách ([amus0])',
      catTron.includes('[amus0]') && catTron.includes(`-i ${bedPath}`),
      catTron.slice(0, 400),
    );
    /* Phép ĐỐI CHỨNG: cùng lệnh ấy mà KHÔNG mute thì `[0:a]` phải có mặt. Không có nó thì phép
       trên xanh cả khi `buildCutArgs` đơn giản là không bao giờ dùng `[0:a]` — tức phép thử
       không phân biệt được «mute có tác dụng» với «đường lọc đã hỏng». */
    const catTronKeu = buildCutArgs({
      inputPath: '/tmp/a.mp4',
      outputPath: '/tmp/r.mp4',
      start: 10,
      end: 25,
      mode: 'precise',
      settings: { encoder: 'h264', quality: 20, overwrite: true },
      probe: probeCoTieng(60, 1000),
      addIns: {
        music: [
          {
            path: bedPath,
            startSec: 0,
            endSec: 15,
            sourceOffsetSec: 10,
            volume: 1,
            fadeInSec: 0,
            fadeOutSec: 0,
          },
        ],
      } as never,
    }).join(' ');
    check(
      'ĐỐI CHỨNG: cùng lệnh mà KHÔNG mute thì [0:a] CÓ mặt',
      catTronKeu.includes('[0:a]'),
      catTronKeu.slice(0, 400),
    );
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * §2 · CON DẤU CLIP — HAI NỬA, KHẲNG ĐỊNH RIÊNG
   * ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── §2 · con dấu clip đổi khi tắt tiếng, và đổi khi có dải tiếng tách ra');
  {
    const { segmentFingerprint } = await import('../../src/cut/core/fingerprint');
    const { addInsDigestOf, attachedAddInIds } = await import('../../src/cut/core/addInCoverage');
    const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');

    const dau = (seg: VideoSegment, beds: unknown[] = []) =>
      segmentFingerprint(
        seg,
        undefined,
        addInsDigestOf(seg, attachedAddInIds([seg]), [], beds as never),
        DEFAULT_RENDER_SETTINGS,
      );

    const keu = clipMau();
    const cam = clipMau({ isMuted: true });
    check('NỬA 1 — bật tắt tiếng ⇒ con dấu ĐỔI', dau(keu) !== dau(cam), dau(keu));
    check('tắt rồi bật lại ⇒ con dấu TRỞ VỀ y như cũ (không stale oan)', dau(clipMau({ isMuted: false })) === dau(keu));

    /*
     * NỬA 2 — dải tiếng tách ra là một ADD-IN NHẠC, nên nó phải làm con dấu đổi qua ô
     * `addIns.music`. Khẳng định trên một clip ĐÃ CÂM SẴN: nếu chỉ so «trước tách» với «sau
     * tách» trên một clip đang kêu thì phép thử vẫn xanh khi ô nhạc biến mất, vì ô `isMuted` đã
     * một mình gánh cả sự khác nhau. Tách hai nửa ra là cách duy nhất để mỗi nửa tự đứng.
     */
    const bed = {
      id: 'music-tach',
      title: 'Close-up: Nen · AUDIO',
      audioUrl: 'asset://a.mp4',
      sourcePath: '/tmp/a.mp4',
      startTime: 100,
      duration: 15,
      sourceOffsetSec: 10,
      sourceDurationSec: 60,
      volume: 1,
      isMuted: false,
      fadeInSec: 0,
      fadeOutSec: 0,
    };
    const camCoBed = clipMau({ isMuted: true, musicIds: ['music-tach'] });
    check(
      'NỬA 2 — trên clip ĐÃ CÂM, thêm dải tiếng tách ra ⇒ con dấu vẫn ĐỔI',
      dau(camCoBed, [bed]) !== dau(cam),
      dau(camCoBed, [bed]),
    );
    check(
      'đổi ÂM LƯỢNG dải tiếng ấy ⇒ con dấu ĐỔI (file ra khác byte)',
      dau(camCoBed, [{ ...bed, volume: 0.5 }]) !== dau(camCoBed, [bed]),
    );
    check(
      'kéo dải tiếng ấy sang chỗ khác trên thước ⇒ con dấu ĐỔI',
      dau(camCoBed, [{ ...bed, startTime: 130 }]) !== dau(camCoBed, [bed]),
    );
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * §3 · `tachAmThanh` TRÊN STORE THẬT
   * ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── §3 · tachAmThanh: đẻ đúng một dải, đúng chỗ, gắn vào clip, câm clip, undo một bước');
  moMoiTruong();
  {
    const { useStore } = await import('../../src/cut/store/useStore');
    const { countMusicCoveringSegment } = await import('../../src/cut/core/addInCoverage');

    const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 30_000_000 };
    const clip = clipMau({ id: 'seg-A', startTime: 10, endTime: 25, timelineStart: 100 });

    useStore.setState({
      sources: [
        { id: 'nguon-A', ref: A, probe: probeCoTieng(60, 30_000_000), url: 'asset://nguon-A.mp4' },
      ] as never,
      segments: [{ ...clip, sourceId: 'nguon-A' }] as never,
      musicTracks: [],
      undoStack: [],
      redoStack: [],
      videoUrl: 'asset://nguon-A.mp4',
    });

    const ok = useStore.getState().tachAmThanh('seg-A');
    check('tachAmThanh trả về true', ok === true);

    const st = () => useStore.getState();
    check('đẻ ĐÚNG MỘT dải trên lane âm thanh', st().musicTracks.length === 1, `${st().musicTracks.length}`);
    const bed = st().musicTracks[0];
    const segSau = st().segments[0];

    check('dải trỏ vào chính FILE VIDEO (url)', bed?.audioUrl === 'asset://nguon-A.mp4', bed?.audioUrl);
    check('dải mang ĐƯỜNG DẪN THẬT để ffmpeg mở được', bed?.sourcePath === A.path, String(bed?.sourcePath));
    check(
      'VỊ TRÍ TRÊN THƯỚC = timelineStart của clip (100), không phải startTime',
      bed?.startTime === 100,
      `startTime = ${bed?.startTime}`,
    );
    check(
      'ĐIỂM VÀO TRONG FILE = startTime của clip (10), không phải timelineStart',
      bed?.sourceOffsetSec === 10,
      `sourceOffsetSec = ${bed?.sourceOffsetSec}`,
    );
    check('độ dài dải = độ dài clip (15 s)', Math.abs((bed?.duration ?? 0) - 15) < 1e-6, `${bed?.duration}`);
    check('âm lượng 1,0 — tách tiếng không phải một hiệu ứng', bed?.volume === 1, `${bed?.volume}`);
    check('không fade — tiếng gốc phải ra đúng như nó vốn có', bed?.fadeInSec === 0 && bed?.fadeOutSec === 0);
    check('tên dải nói nó từ clip nào ra', (bed?.title ?? '').startsWith(clip.tag), bed?.title);

    /* ═══ ASK THE FACT, NOT THE FLAG (§C-48 of `docs/BAY-FAST-CUT.md`) ═══════════════════
       Checking `segSau.isMuted === true` stays GREEN while the bug is present: it asks a FLAG, not
       «does this clip still have audio», and three buttons can flip that flag.
       The two checks below are STRONGER, not looser: one asserts the structural fact, the other
       asserts the outcome that every audio layer reads. */
    check(
      'clip GHI ĐÚNG dải nào đang cầm tiếng của nó (sự thật cấu trúc, không phải cờ)',
      segSau.tiengTachSang === bed.id,
      `${segSau.tiengTachSang}`,
    );
    check(
      'clip KHÔNG CÒN TIẾNG GỐC — bất kể cờ mute đang bật hay tắt (nếu không thì nghe ĐÚP)',
      !clipConTiengGoc(segSau) && !clipConTiengGoc({ ...segSau, isMuted: false }),
    );
    check('dải được GẮN vào clip (không phải add-in mồ côi)', (segSau.musicIds ?? []).includes(bed.id));
    /* Gắn thôi chưa đủ — phải hỏi chính hàm mà exporter hỏi. Một bed gắn đúng nhưng không ĐÈ lên
       clip (sai `startTime`/`duration`) vẫn không được nung: luật giao nhau ở `addInCoverage`. */
    check(
      'exporter ĐẾM ĐƯỢC dải này nung vào clip (luật giao nhau)',
      countMusicCoveringSegment(segSau, st().segments, st().musicTracks) === 1,
      `${countMusicCoveringSegment(segSau, st().segments, st().musicTracks)}`,
    );

    /* MỘT BƯỚC UNDO GỠ CẢ HAI NỬA. Nửa vời («clip đã câm mà chưa có dải tiếng») còn tệ hơn cả
       không undo được: người dựng bấm ⌘Z tưởng đã hoàn tác, rồi render ra một clip im. */
    useStore.getState().undo();
    check('⌘Z một lần: dải biến mất', useStore.getState().musicTracks.length === 0);
    check('⌘Z một lần: clip NHẬN LẠI tiếng của nó', clipConTiengGoc(useStore.getState().segments[0]));

    useStore.getState().redo();
    check('⌘⇧Z: cả hai nửa quay lại', useStore.getState().musicTracks.length === 1 && !clipConTiengGoc(useStore.getState().segments[0]));

    // BẤM HAI LẦN — cửa 4. Hai dải chồng nhau nghĩa là cùng một tiếng phát hai lần, to gấp đôi.
    const lanHai = useStore.getState().tachAmThanh('seg-A');
    check('bấm lần hai bị từ chối (không đẻ dải thứ hai)', lanHai === false && useStore.getState().musicTracks.length === 1);

    /* ══ XOÁ DẢI TIẾNG KHÔNG ĐƯỢC GIẾT SÓNG CỦA THẺ CLIP ══════════════════════════════════
     * Thẻ clip và dải tiếng tách ra dùng CHUNG một kim tự tháp, khoá bằng CÙNG một khoá nguồn.
     * `deleteMusicTrack` dọn cache theo khoá ấy — nên nếu nó chỉ hỏi «còn BED nào dùng không»
     * thì xoá dải tiếng sẽ xoá luôn sóng của CẢ 34 thẻ clip, và chúng nằm với dải mờ VĨNH VIỄN
     * trong phiên (`useSongEnvelope` chỉ xin lại khi tham số đổi, mà không cái nào đổi).
     *
     * Phép này hỏi thẳng `songService`: sau khi xoá bed, kho bài còn giữ nguồn ấy không. Dựng
     * cache bằng chính cửa của service (`ghiKhoBaiChoGate` không tồn tại — nên dùng đường thật:
     * `xinSong` dưới Node không có WebAudio sẽ ghi `null` = «đã thử và hỏng», và `null` VẪN LÀ
     * một mục trong kho: `songHong` phân biệt được nó với «chưa có». Đó đúng là thứ phải sống
     * sót qua cú xoá bed. */
    {
      const song = await import('../../src/cut/services/songService');
      useStore.setState({
        sources: [
          { id: 'nguon-K', ref: A, probe: probeCoTieng(60, 30_000_000), url: 'asset://k.mp4' },
        ] as never,
        segments: [{ ...clipMau({ id: 'seg-K' }), sourceId: 'nguon-K' }] as never,
        musicTracks: [],
        undoStack: [],
        redoStack: [],
        videoUrl: 'asset://k.mp4',
      });
      const khoa = song.khoaNguonNhac(A.path, 'asset://k.mp4');
      song.xinSong(khoa, 'asset://k.mp4', A.path);
      check('dựng được một mục cache cho nguồn video (mẫu khác rỗng)', song.songHong(khoa) === true);

      useStore.getState().tachAmThanh('seg-K');
      const bedK = useStore.getState().musicTracks[0];
      check('tách được dải tiếng để mà xoá', Boolean(bedK));
      useStore.getState().deleteMusicTrack(bedK.id);
      check(
        'xoá dải tiếng KHÔNG xoá kim tự tháp của nguồn (thẻ clip còn dùng)',
        song.songHong(khoa) === true,
      );

      /* ĐỐI CHỨNG: cùng cửa ấy, với một bed NHẠC thật (khoá không thuộc nguồn nào) thì cache
         PHẢI bị dọn — nếu không thì phép trên xanh chỉ vì `deleteMusicTrack` đã thôi dọn gì cả,
         và cả cửa dọn rác của F1 chết im. */
      const khoaNhac = song.khoaNguonNhac('/tmp/bai-hat.mp3', 'blob:bai-hat');
      song.xinSong(khoaNhac, 'blob:bai-hat', '/tmp/bai-hat.mp3');
      check('dựng được mục cache cho một bài nhạc thường', song.songHong(khoaNhac) === true);
      useStore.getState().addMusicTrack({
        id: 'music-thuong',
        title: 'bai-hat.mp3',
        audioUrl: 'blob:bai-hat',
        sourcePath: '/tmp/bai-hat.mp3',
        startTime: 0,
        duration: 10,
        volume: 0.8,
        isMuted: false,
      } as never);
      useStore.getState().deleteMusicTrack('music-thuong');
      check(
        'ĐỐI CHỨNG: xoá bed NHẠC thì cache của bài ấy VẪN bị dọn',
        song.songHong(khoaNhac) === false,
      );

      /* CỬA DỌN THẬT của kim tự tháp một nguồn video là `removeSource` — cùng chỗ với
         `clearThumbsFor`. Không có phép này thì dòng trên («đừng dọn ở deleteMusicTrack») dễ bị
         đọc thành «đừng bao giờ dọn», và app tích kim tự tháp cho tới khi LRU đá chúng ra. */
      check('kim tự tháp còn sống trước khi gỡ nguồn', song.songHong(khoa) === true);
      /* `removeSource` TỪ CHỐI khi còn clip thật trỏ vào nguồn — đúng luật của nó («xoá nguồn
         dưới chân clip là mọi reader fallback về nguồn chính»). Nên bỏ clip đi trước, y như
         người dựng phải làm trên màn hình. */
      useStore.setState({ segments: [] as never });
      const goRa = useStore.getState().removeSource('nguon-K');
      check('gỡ được nguồn (không còn clip thật nào trỏ vào)', goRa.removed === true, JSON.stringify(goRa));
      check('gỡ nguồn ⇒ kim tự tháp của nó ĐƯỢC DỌN', song.songHong(khoa) === false);
    }

    // CỬA 3 — file không có tiếng.
    useStore.setState({
      sources: [{ id: 'nguon-C', ref: A, probe: probeCam(60, 30_000_000), url: 'asset://cam.mp4' }] as never,
      segments: [{ ...clipMau({ id: 'seg-C' }), sourceId: 'nguon-C' }] as never,
      musicTracks: [],
      undoStack: [],
      redoStack: [],
    });
    check('file KHÔNG có tiếng ⇒ từ chối, không đẻ dải rỗng', useStore.getState().tachAmThanh('seg-C') === false && useStore.getState().musicTracks.length === 0);

    // CỬA 1 — thanh master.
    useStore.setState({
      sources: [{ id: 'nguon-D', ref: A, probe: probeCoTieng(60, 30_000_000), url: 'asset://d.mp4' }] as never,
      segments: [{ ...clipMau({ id: 'seg-D', isSource: true }), sourceId: 'nguon-D' }] as never,
      musicTracks: [],
      undoStack: [],
      redoStack: [],
    });
    check('thanh MASTER ⇒ từ chối', useStore.getState().tachAmThanh('seg-D') === false);

    // CỬA 2 — chưa có url phát được.
    useStore.setState({
      sources: [{ id: 'nguon-E', ref: A, probe: probeCoTieng(60, 30_000_000), url: null }] as never,
      segments: [{ ...clipMau({ id: 'seg-E' }), sourceId: 'nguon-E' }] as never,
      musicTracks: [],
      undoStack: [],
      redoStack: [],
      videoUrl: null,
    });
    check('nguồn chưa dựng được URL ⇒ từ chối', useStore.getState().tachAmThanh('seg-E') === false);
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * §4 · DẢI SÓNG — PHẦN THUẦN
   * ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── §4 · lyDoKhongSong: ba cửa hỏi TRƯỚC khi tải một byte nào');
  {
    const { lyDoKhongSong, TRAN_GIAY, TRAN_BYTE_VIDEO } = await import('../../src/cut/services/giaiMaAmThanh');

    check('có tiếng · ngắn · nhẹ ⇒ ĐƯỢC vẽ (null)', lyDoKhongSong(true, 60, 30_000_000) === null);
    check('KHÔNG có tiếng ⇒ «khong-tieng»', lyDoKhongSong(false, 60, 30_000_000) === 'khong-tieng');
    check('chưa probe (null) ⇒ «chua-do», khác hẳn «không có tiếng»', lyDoKhongSong(null, 60, 30_000_000) === 'chua-do');
    check('dài hơn trần 30 phút ⇒ «qua-dai»', lyDoKhongSong(true, TRAN_GIAY + 1, 1000) === 'qua-dai');
    check('ĐÚNG BẰNG trần giây vẫn ĐƯỢC vẽ (mép trần là mép ĐÓNG)', lyDoKhongSong(true, TRAN_GIAY, 1000) === null);
    check('nặng hơn trần byte ⇒ «qua-nang»', lyDoKhongSong(true, 60, TRAN_BYTE_VIDEO + 1) === 'qua-nang');
    check('ĐÚNG BẰNG trần byte vẫn ĐƯỢC vẽ', lyDoKhongSong(true, 60, TRAN_BYTE_VIDEO) === null);
    /* CHƯA ĐO ĐƯỢC ≠ BẰNG KHÔNG — cùng quy ước với `sourceDurationOf` và
       `MusicTrack.sourceDurationSec`. Từ chối ở đây là lấy mất dải sóng của bản web, nơi không
       có ffprobe để hỏi. */
    check('chưa đo được độ dài/dung lượng (0) ⇒ vẫn ĐƯỢC vẽ', lyDoKhongSong(true, 0, 0) === null);
    check('trần byte đúng 1 GiB', TRAN_BYTE_VIDEO === 1_073_741_824, String(TRAN_BYTE_VIDEO));
    /* TRẦN GIÂY LÀ MỘT HẰNG DÙNG CHUNG, KHÔNG PHẢI HAI. Ngày ai đó nới trần cho video mà quên
       lane nhạc (hoặc ngược lại), sóng của hai lane nói hai sự thật về cùng một file. */
    const nguonGiaiMa = readFileSync(join(APP, 'src/cut/services/giaiMaAmThanh.ts'), 'utf8');
    check(
      'chỉ có MỘT chỗ khai TRAN_GIAY trong cả nhà',
      (nguonGiaiMa.match(/export const TRAN_GIAY\s*=/g) ?? []).length === 1,
    );
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * §5 · DẢI SÓNG — PHẦN NỐI DÂY TRÊN THẺ CLIP
   * ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── §5 · thẻ clip: có tiếng thì vẽ, không tiếng thì IM, và cửa sổ nguồn phải đúng');
  {
    const { win } = moMoiTruong();
    const React = (await import('react')).default;
    const { createRoot } = await import('react-dom/client');
    const { act } = await import('react');
    const { SegmentCard } = await import('../../src/cut/components/Timeline/SegmentCard');
    const { useStore } = await import('../../src/cut/store/useStore');

    const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 30_000_000 };

    /**
     * Dựng thẻ và trả về «có khung dải sóng không».
     *
     * ⚠️ jsdom KHÔNG CHẠY LAYOUT (§I-bis 16). Nên phép này KHÔNG đo được chiều cao từng thanh,
     * và cố ý không thử: nó chỉ hỏi cái mà jsdom trả lời thật được — «khung có lên DOM không».
     * Cái mắt nhìn (thanh cao thấp đúng nhạc, phẳng đúng đoạn im) đã đo ở CHROME THẬT, bằng
     * `getBoundingClientRect`, và ghi vào sổ bàn giao mũi F13.
     */
    const dungThe = async (
      probe: ProbeResult | null,
      over: Partial<VideoSegment> = {},
      /* `web:` ⇒ bản web (không có FFmpeg tách WAV) — trần byte 1 GiB chỉ áp ở đường này. */
      refPath: string = A.path,
    ) => {
      const seg = clipMau({ id: 'seg-ve', ...over, sourceId: 'nguon-V' } as Partial<VideoSegment>);
      useStore.setState({
        sources: [{ id: 'nguon-V', ref: { ...A, path: refPath }, probe, url: 'asset://v.mp4' }] as never,
        segments: [seg] as never,
        musicTracks: [],
        videoUrl: 'asset://v.mp4',
      });
      const host = win.document.createElement('div');
      win.document.body.appendChild(host);
      const root = createRoot(host);
      await act(async () => {
        root.render(
          React.createElement(React.StrictMode, null, React.createElement(SegmentCard, {
            segment: seg,
            index: 0,
            // 15 s × 40 px/s = 600 px — rộng hơn hẳn `SONG_THE_MIN_PX`, nên bề rộng không phải
            // là thứ đang quyết định kết quả của phép thử này.
            pixelsPerSecond: 40,
            viewLeftPx: 0,
            viewWidthPx: 0,
          })),
        );
      });
      const co = Boolean(host.querySelector('[data-song-clip]'));
      const chu = host.textContent ?? '';
      root.unmount();
      host.remove();
      return { co, chu };
    };

    const coTieng = await dungThe(probeCoTieng(60, 30_000_000));
    check('nguồn CÓ tiếng ⇒ thẻ clip dựng khung dải sóng', coTieng.co);

    /* LỆNH (a) CỦA LỜI GIAO VIỆC: «file video có thể không có tiếng — phải im lặng đẹp, không vẽ
       dải rỗng gây hiểu lầm». Một dải rỗng vẽ ra ở đây bị mắt đọc là «đoạn này im lặng», chứ
       không đọc là «file này không có luồng âm thanh». */
    const khongTieng = await dungThe(probeCam(60, 30_000_000));
    check('nguồn KHÔNG có tiếng ⇒ thẻ IM, không vẽ dải rỗng nào', !khongTieng.co);

    /* LỆNH (b): «một master 4K dài không được nuốt RAM». Hai cửa, mỗi cửa một phép. */
    check('nguồn dài hơn 30 phút ⇒ desktop vẽ bằng bộ trích streaming có giới hạn RAM',
      (await dungThe(probeCoTieng(1801, 30_000_000))).co);
    check('nguồn dài hơn 30 phút ⇒ bản web vẫn từ chối giải mã toàn file',
      !(await dungThe(probeCoTieng(1801, 30_000_000), {}, 'web:v.mp4')).co);
    /* 5.x (03/09): desktop tách WAV mono bằng FFmpeg (`-nostdin -threads 1`) nên KHÔNG đưa file video
       vào RAM — trần 1 GiB chỉ còn cho bản web (`web:` — `fetch().arrayBuffer()` đọc nguyên
       container). `lyDoKhongSong(..., tachVideoBangFfmpeg)` mang đúng điều kiện ấy. */
    check('nguồn nặng hơn 1 GiB ⇒ desktop VẪN vẽ (FFmpeg streaming, không nạp video vào RAM)',
      (await dungThe(probeCoTieng(60, 1_073_741_825))).co);
    check('…nhưng bản web (`web:`) ⇒ thẻ không vẽ (không tải nguyên container)',
      !(await dungThe(probeCoTieng(60, 1_073_741_825), {}, 'web:v.mp4')).co);
    check('thanh MASTER không vẽ sóng', !(await dungThe(probeCoTieng(60, 30_000_000), { isSource: true })).co);

    /* LỆNH (c): «thẻ clip nhỏ hơn lane nhạc nhiều, sóng phải đọc được ở cỡ đó chứ không thành
       một vệt đặc». Thẻ 15 s ở 4 px/s là 60 px — dưới `SONG_THE_MIN_PX` = 120. */
    {
      const seg = clipMau({ id: 'seg-hep', sourceId: 'nguon-V' } as Partial<VideoSegment>);
      useStore.setState({
        sources: [{ id: 'nguon-V', ref: A, probe: probeCoTieng(60, 30_000_000), url: 'asset://v.mp4' }] as never,
        segments: [seg] as never,
        musicTracks: [],
      });
      const host = win.document.createElement('div');
      win.document.body.appendChild(host);
      const root = createRoot(host);
      await act(async () => {
        root.render(
          React.createElement(React.StrictMode, null, React.createElement(SegmentCard, { segment: seg, index: 0, pixelsPerSecond: 4, viewLeftPx: 0, viewWidthPx: 0 })),
        );
      });
      check('thẻ hẹp (60 px) ⇒ KHÔNG vẽ sóng, thà trống còn hơn một vệt đặc', !host.querySelector('[data-song-clip]'));
      root.unmount();
      host.remove();
    }

    /* NÚT TẮT TIẾNG + MỤC MENU — hai cửa vào của việc ③ phải thật sự có mặt trên màn hình. */
    {
      const seg = clipMau({ id: 'seg-nut', sourceId: 'nguon-V' } as Partial<VideoSegment>);
      useStore.setState({
        sources: [{ id: 'nguon-V', ref: A, probe: probeCoTieng(60, 30_000_000), url: 'asset://v.mp4' }] as never,
        segments: [seg] as never,
        musicTracks: [],
        undoStack: [],
        redoStack: [],
      });
      const host = win.document.createElement('div');
      win.document.body.appendChild(host);
      const root = createRoot(host);
      await act(async () => {
        root.render(
          React.createElement(React.StrictMode, null, React.createElement(SegmentCard, { segment: seg, index: 0, pixelsPerSecond: 40, viewLeftPx: 0, viewWidthPx: 0 })),
        );
      });
      const nut = [...host.querySelectorAll('button')].find((b) =>
        /Mute|Tắt tiếng/i.test(b.getAttribute('aria-label') ?? ''),
      ) as HTMLElement | undefined;
      check('nút tắt tiếng có mặt trên thẻ (đã phục hồi sau [VID-01 / RG-28])', Boolean(nut));
      await act(async () => {
        nut?.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
      });
      check('bấm nút ⇒ clip thành CÂM trong store', useStore.getState().segments[0].isMuted === true);
      root.unmount();
      host.remove();
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * §5b · MÁY QUÉT LỜI GỌI — cái lỗ jsdom KHÔNG bịt được
   * ══════════════════════════════════════════════════════════════════════════════════════
   * §I-bis 16: jsdom không chạy layout, nên `widthPx` ở trên là 0 và MỌI phép gióng trục sẽ
   * xanh oan. Mũi F1 đã gặp đúng lỗ này và bịt bằng một phép quét mã nguồn; mũi này chép lại
   * đúng phép ấy cho lời gọi của thẻ clip. Nó bắt một lớp lỗi rất cụ thể: truyền
   * `timelineStart` (chỗ clip được VẼ trên thước) thay cho `startTime` (điểm VÀO trong file).
   * Gán nhầm thì kéo một clip sang chỗ khác là sóng của nó đổi hình — trong khi footage nó trỏ
   * vào không đổi một byte, tức sóng nói dối về đúng thứ nó sinh ra để nói thật.
   */
  console.log('\n─── §5b · lời gọi useSongEnvelope của thẻ clip truyền ĐÚNG cửa sổ nguồn');
  {
    const nguon = readFileSync(join(APP, 'src/cut/components/Timeline/SegmentCard.tsx'), 'utf8');
    const i = nguon.indexOf('useSongEnvelope(');
    check('tìm thấy lời gọi useSongEnvelope trong SegmentCard (mẫu khác rỗng)', i > 0);
    /* Bóc chú thích TRƯỚC khi cắt dòng: một chú thích khối nhiều dòng nằm giữa danh sách tham
       số (và ở đây có một cái, đúng chỗ dễ gán chéo nhất) sẽ để lại chữ «timelineStart» trong
       văn bản và làm phép thử đỏ oan. Cắt dòng rồi mới bóc là bóc từng mảnh vỡ của một chú
       thích, không bao giờ khớp. */
    const than = nguon
      .slice(i, nguon.indexOf(');', i))
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/\/\/.*$/gm, ' ');
    const thamSo = than.slice(than.indexOf('(') + 1).split(/\s+/).join(' ').trim();
    check(
      'cửa sổ nguồn là `segment.startTime`, KHÔNG phải `timelineStart`',
      thamSo.includes('segment.startTime') && !thamSo.includes('timelineStart'),
      thamSo,
    );
    check(
      'bề rộng truyền vào là `widthPx` (bề rộng ĐANG VẼ), không phải duration × pps',
      /\bwidthPx\b/.test(thamSo),
      thamSo,
    );
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * §6 · NGHE THỬ TRONG APP — cờ `isMuted` phải tới tận thẻ <video> của khung xem trước
   * ══════════════════════════════════════════════════════════════════════════════════════
   * LỖI ① CỦA ĐẠI CA, NGUYÊN VĂN: «trong app dù đã mute sound nhưng khi trong app vẫn nghe đc
   * sound, tuy nhiên khi xuất render ra thì đúng là đã mute hoặc xoá sound».
   *
   * §1 ở trên đã chứng minh nửa FFMPEG đúng — và đó chính là cái bẫy: một mũi nối xong nửa ấy
   * rồi tưởng xong việc. Nửa còn lại là TAI NGƯỜI DỰNG, và nó không có gate nào cho tới đây.
   * Hai sự thật khác nhau về cùng một clip (thứ nghe được và thứ giao cho khách) là lớp lỗi tệ
   * nhất của app dựng phim: nó chỉ lộ ra sau khi render, tức sau khi đã mất 40 phút.
   *
   * PHÉP NGHỊCH ĐÃ CHẠY THẬT: bỏ `clipTatTieng` khỏi dòng `video.muted = …` của `VideoPlayer`
   * (đúng trạng thái bản 4.3 Đại ca đang cầm) ⇒ 2 đỏ ở đây, §1 vẫn xanh nguyên.
   */
  console.log('\n─── §6 · trình phát trong app tôn trọng cờ tắt tiếng của clip (lỗi ① + nửa đầu ③)');
  {
    const { win } = moMoiTruong();
    // jsdom không tự cài play/pause/load cho <video>; VideoPlayer gọi cả ba.
    (globalThis as any).HTMLMediaElement = win.HTMLMediaElement;
    const proto = win.HTMLMediaElement.prototype;
    proto.play = function () { return Promise.resolve(); };
    proto.pause = function () {};
    proto.load = function () {};

    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { useStore } = await import('../../src/cut/store/useStore');
    const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');

    const NGUON = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 30_000_000 };
    const URL_A = 'blob:http://localhost/A';
    const st = useStore.getState();
    st.clearAll();
    st.setSourceRef(NGUON);
    st.setProbe(probeCoTieng(60, 30_000_000));
    st.setVideoSource(URL_A, NGUON.name, 60);
    /* HAI clip liền nhau trên thước: [0,10) và [10,20). Cần HAI để phép «đi qua clip khác thì
       tiếng trở lại» có chỗ mà đi — một clip thì không phân biệt được «tôn trọng cờ» với
       «câm vĩnh viễn». */
    useStore.setState({
      segments: [
        clipMau({ id: 'c1', startTime: 0, endTime: 10, timelineStart: 0, tag: 'C1' }),
        clipMau({ id: 'c2', startTime: 10, endTime: 20, timelineStart: 10, tag: 'C2' }),
      ] as never,
      musicTracks: [],
      currentTime: 5,
    });

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer)));
    });
    const khung = () =>
      host.querySelector('video[data-video-role="active"]') as HTMLVideoElement | null;
    check('mount được khung xem trước (có <video> vai active)', Boolean(khung()));
    check('clip bình thường ⇒ <video> KHÔNG câm', khung()?.muted === false, `muted=${khung()?.muted}`);

    /* ĐÂY LÀ PHÉP MÀ BẢN 4.3 TRƯỢT. */
    await act(async () => {
      useStore.getState().updateSegment('c1', { isMuted: true });
    });
    check('tắt tiếng clip dưới playhead ⇒ <video> CÂM NGAY (lỗi ①)', khung()?.muted === true, `muted=${khung()?.muted}`);

    await act(async () => {
      useStore.getState().setCurrentTime(15);
    });
    check('playhead sang clip KHÔNG tắt tiếng ⇒ tiếng trở lại', khung()?.muted === false, `muted=${khung()?.muted}`);

    /* ═══ VÒNG TRỌN CỦA LỖI ③ — tách · nghe · dời dải · nghe lại ═══════════════════════════
       Đại ca: «khi tôi đã extract sound, và dời layer sound đó ra 1 vị trí khác, nhưng play
       đoạn clip đó thì vẫn nghe đc âm thanh đúng của clip đó». Ba phép dưới đây đi đúng ba
       bước ấy, trên store thật và với <video> thật. */
    await act(async () => {
      useStore.getState().setCurrentTime(15);
      useStore.getState().tachAmThanh('c2');
    });
    check('tách tiếng clip dưới playhead ⇒ <video> CÂM ngay, không đợi render', khung()?.muted === true, `muted=${khung()?.muted}`);

    const bedId = useStore.getState().musicTracks[0]?.id;
    check('… và tiếng ấy có mặt trên lane Audio đúng một dải', useStore.getState().musicTracks.length === 1 && Boolean(bedId));

    await act(async () => {
      if (bedId) useStore.getState().updateMusicTrack(bedId, { startTime: 42 });
    });
    check(
      'DỜI dải tiếng đi chỗ khác ⇒ clip VẪN CÂM (tách là LẤY ĐI, không phải sao chép)',
      khung()?.muted === true,
      `muted=${khung()?.muted}`,
    );

    /* ═══ HỢP ĐỒNG NÀY ĐÃ ĐỔI CHIỀU — 05/09, THEO LỜI ĐẠI CA VỀ BẢN 6.1 ═══════════════════════
       Phép cũ ở đây khẳng định «XOÁ dải tiếng ⇒ clip VẪN CÂM», và mã của bản 6.1 đúng là thế.
       Nhưng thứ Đại ca DÙNG và duyệt thì ngược lại, nguyên văn: «nếu tôi delete layer audio thì
       bên layer video TỰ ĐỘNG UNMUTE tiếng […] đó là để BẢO VỆ DATA CỦA FILE trong trường hợp
       muốn khôi phục âm thanh». Hành vi Đại ca chấm là chuẩn, gate thì không — nên phép này
       lật, và lý lẽ nằm ở `deleteMusicTrack` (ba cửa: đúng dải tiếng · clip đang câm · không còn
       dải tiếng nào khác của clip ấy).

       PHÉP NGHỊCH VẪN CÒN, chỉ đổi chỗ: `deleteMusicTrack` bỏ cửa `betNguonCuaDai` ⇒ xoá một bed
       NHẠC cũng mở tiếng clip ⇒ đỏ ở phép «bed nhạc không đụng tới cờ câm» ngay dưới. */
    await act(async () => {
      if (bedId) useStore.getState().deleteMusicTrack(bedId);
    });
    check(
      'XOÁ dải tiếng đã tách ⇒ clip TỰ ĐỘNG có tiếng lại (bảo vệ data — hành vi 6.1)',
      khung()?.muted === false &&
        useStore.getState().musicTracks.length === 0 &&
        clipConTiengGoc(useStore.getState().segments.find((s) => s.id === 'c2') ?? {}),
      `muted=${khung()?.muted} tracks=${useStore.getState().musicTracks.length}`,
    );
    await act(async () => {
      useStore.getState().undo();
    });
    check(
      '⌘Z sau cú xoá ⇒ CẢ HAI nửa quay lại trong MỘT bước (dải sống lại, clip câm lại)',
      useStore.getState().musicTracks.length === 1 &&
        !clipConTiengGoc(useStore.getState().segments.find((x) => x.id === 'c2') ?? {}),
      `tracks=${useStore.getState().musicTracks.length} tiengTachSang=${useStore.getState().segments.find((x) => x.id === 'c2')?.tiengTachSang}`,
    );
    await act(async () => {
      useStore.getState().redo();
    });

    /* ĐỐI CHỨNG ÂM — xoá một bed NHẠC (mp3 người dựng kéo vào, không mang tài sản của nguồn) thì
       cờ câm của clip KHÔNG được nhúc nhích: đó là một lựa chọn của người dựng, không phải một cờ
       do `tachAmThanh` tự đặt. */
    await act(async () => {
      useStore.getState().updateSegment('c2', { isMuted: true });
      useStore.setState({
        musicTracks: [
          {
            id: 'nhac-mp3',
            title: 'bai.mp3',
            audioUrl: 'blob:http://localhost/nhac',
            sourcePath: '/tmp/bai.mp3',
            startTime: 10,
            duration: 5,
            sourceOffsetSec: 0,
            sourceDurationSec: 120,
            volume: 0.8,
            isMuted: false,
            fadeInSec: 0,
            fadeOutSec: 0,
          },
        ] as never,
        segments: useStore
          .getState()
          .segments.map((s) => (s.id === 'c2' ? { ...s, musicIds: ['nhac-mp3'] } : s)) as never,
      });
    });
    await act(async () => {
      useStore.getState().deleteMusicTrack('nhac-mp3');
    });
    check(
      'đối chứng — xoá một bed NHẠC KHÔNG mở tiếng clip (cờ câm ấy là lựa chọn của người dựng)',
      useStore.getState().segments.find((s) => s.id === 'c2')?.isMuted === true,
      `isMuted=${useStore.getState().segments.find((s) => s.id === 'c2')?.isMuted}`,
    );

    const tatCaKhung = [...host.querySelectorAll('video')] as HTMLVideoElement[];
    check(
      'cả hai khe video đều câm khi clip câm, không có khe chờ rò tiếng khi hoán đổi',
      tatCaKhung.length === 2 && tatCaKhung.every((v) => v.muted && v.volume === 0),
      tatCaKhung.map((v) => `muted=${v.muted},volume=${v.volume}`).join(' | '),
    );

    /* ═══ §5 · TIẾNG TÁCH RA NGHE GIẬT (31/08) ═════════════════════════════════════════════
       Đại ca: «phần âm thanh khi detach ra, thì play để nghe check thử thì nó đang bị nghe giật
       giật ko liền mạch, nhưng nếu mute thì nó mute thật rồi ok».

       Hai gốc, hai phép. (a) CÔNG TẮC CÂM đọc đồng hồ CỦA ELEMENT chứ không chỉ playhead store
       (store chỉ đăng lại mỗi 66 ms ⇒ hở tiếng ở mối nối). (b) Nhánh NẮN LẠI của bed đang chạy
       không được nhắm vào `wanted + lead`. */
    await act(async () => {
      useStore.getState().updateSegment('c1', { isMuted: false }); // C1 lại có tiếng
      useStore.getState().setCurrentTime(15); // store nói: đang ở C2 (đã tách ⇒ câm)
    });
    await act(async () => {
      const v = khung();
      if (v) {
        // ELEMENT nói: đang ở giây 5 của file, tức clip C1 — clip KHÔNG câm.
        Object.defineProperty(v, 'currentTime', { value: 5, configurable: true });
        v.dispatchEvent(new win.Event('seeked'));
      }
    });
    check(
      'công tắc câm nghe ĐỒNG HỒ CỦA ELEMENT, không chỉ playhead store (hết rò 66 ms ở mối nối)',
      khung()?.muted === false,
      `muted=${khung()?.muted}`,
    );

    root.unmount();
    host.remove();

    /* Nhánh nắn: đọc mã thật. Bản cũ `element.currentTime = wanted + lead` để lại đúng
       `drift = lead`, mà trần của `lead` (0,5 s) lớn hơn dải nắn `AUDIO_RESYNC_SEC` (0,25 s) ⇒
       nắn lại ở MỌI khung rAF = 60 cú seek/giây = tiếng bị băm. */
    const nguonPlayer = readFileSync(join(APP, 'src/cut/components/VideoPlayer.tsx'), 'utf8');
    const nhanhNan = nguonPlayer.slice(nguonPlayer.indexOf('Math.abs(drift) > AUDIO_RESYNC_SEC'));
    const thanNan = nhanhNan.slice(0, nhanhNan.indexOf('\n        }'));
    check(
      'bed ĐANG CHẠY nắn về ĐÚNG `wanted`, không cộng `lead` (hết vòng seek mỗi khung)',
      thanNan.includes('element.currentTime = wanted;') &&
        !thanNan.includes('element.currentTime = wanted + lead'),
    );
    check(
      'và nắn có cầu chì AUDIO_RESYNC_COOLDOWN_MS (tệ nhất vài cú/giây, không phải sáu mươi)',
      thanNan.includes('AUDIO_RESYNC_COOLDOWN_MS') && thanNan.includes('run.lastResyncAt'),
    );
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * §7 · LANE AUDIO XẾP HÀNG — tiếng tách ra KHÔNG đè lên bed nhạc
   * ══════════════════════════════════════════════════════════════════════════════════════
   * LỖI ② CỦA ĐẠI CA, NGUYÊN VĂN: «khi extract voice từ clip, mà ở dưới đang có chèn sẵn 1
   * layer music, thì layer sound đang bị đè vào layer music, đây là 1 lỗi UX/UI nghiêm trọng
   * cần fix, cần cho có thêm 1 layer riêng sẽ tốt hơn».
   *
   * Phần THUẦN trước (`core/tiengTach.ts`), rồi phần NỐI DÂY trên `<Timeline>` thật — vì cái
   * đè nhau là chuyện của PIXEL, và một hàm thuần xanh không chứng minh được thẻ đã đặt đúng
   * `top`. §I-bis 16: jsdom không chạy layout, nên phép ở đây chỉ đọc `style.top`/`style.height`
   * (thứ jsdom trả thật) chứ không đọc `getBoundingClientRect`.
   */
  console.log('\n─── §7 · lane Audio: tiếng tách ra có HÀNG RIÊNG, không đè bed nhạc (lỗi ②)');
  {
    const { laTiengTachRa, xepHangAmThanh } = await import('../../src/cut/core/tiengTach');
    const NGUON = [{ url: 'blob:v', path: '/tmp/nguon-A.mp4' }];

    check('bed trỏ vào URL của nguồn video ⇒ là TIẾNG TÁCH', laTiengTachRa({ audioUrl: 'blob:v' }, NGUON));
    check('bed trỏ vào đường dẫn nguồn video ⇒ là TIẾNG TÁCH (dự án mở lại, blob cũ đã chết)',
      laTiengTachRa({ audioUrl: 'blob:khac', sourcePath: '/tmp/nguon-A.mp4' }, NGUON));
    check('file mp3 người dựng kéo vào ⇒ KHÔNG phải tiếng tách', !laTiengTachRa({ audioUrl: 'blob:nhac', sourcePath: '/tmp/bai.mp3' }, NGUON));

    {
      // Ca thường ngày: chỉ nhạc, không trùng giờ ⇒ đúng MỘT hàng, lane không cao thêm pixel nào.
      const x = xepHangAmThanh(
        [
          { id: 'm1', startTime: 0, duration: 10 },
          { id: 'm2', startTime: 20, duration: 10 },
        ],
        () => false,
      );
      check('chỉ nhạc, không trùng giờ ⇒ 1 hàng (không đổi gì so với hôm qua)', x.soHang === 1);
      // Hai bed CHẠM mép nhau: sai số dấu phẩy động không được đẩy lane cao gấp đôi.
      const cham = xepHangAmThanh(
        [
          { id: 'a', startTime: 0, duration: 10 },
          { id: 'b', startTime: 10, duration: 5 },
        ],
        () => false,
      );
      check('hai bed nối đuôi KHÍT mép ⇒ vẫn 1 hàng', cham.soHang === 1);
    }
    {
      /* ĐÚNG CA ĐẠI CA BÁO: một bed nhạc trải dài, một dải tiếng tách nằm trong lòng nó. */
      const x = xepHangAmThanh(
        [
          { id: 'nhac', startTime: 0, duration: 120 },
          { id: 'tieng', startTime: 10, duration: 15 },
        ],
        (d) => d.id === 'tieng',
      );
      check('nhạc + tiếng tách TRÙNG GIỜ ⇒ 2 hàng, khác nhau', x.soHang === 2 && x.hangCua.get('nhac') !== x.hangCua.get('tieng'));
      check('nhạc ở khối hàng TRÊN, tiếng tách ở khối hàng DƯỚI', (x.hangCua.get('nhac') ?? 9) < (x.hangCua.get('tieng') ?? -1));
      check('soHangNhac chỉ đúng chỗ ranh giới hai khối', x.soHangNhac === 1);
    }
    {
      /* HAI LỚP KHÔNG BAO GIỜ CHUNG HÀNG — kể cả khi LỆCH giờ hoàn toàn, tức chỗ vẫn còn trống.
         Đây là phép phân biệt «xếp hai lớp» với «chỗ nào trống thì nhét», và là thứ Đại ca xin:
         một DẢI RIÊNG, không phải một chỗ trống tình cờ. */
      const x = xepHangAmThanh(
        [
          { id: 'nhac', startTime: 0, duration: 5 },
          { id: 'tieng', startTime: 50, duration: 5 },
        ],
        (d) => d.id === 'tieng',
      );
      check('nhạc + tiếng LỆCH giờ ⇒ VẪN hai hàng riêng (loại quyết định hàng, không phải chỗ trống)',
        x.hangCua.get('nhac') !== x.hangCua.get('tieng'));
    }

    // ── Nối dây: <Timeline> thật ────────────────────────────────────────────────────────
    const { win } = moMoiTruong();
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { useStore } = await import('../../src/cut/store/useStore');
    const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');

    const NG = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 30_000_000 };
    const URL_A = 'blob:http://localhost/A';
    const st = useStore.getState();
    st.clearAll();
    st.setSourceRef(NG);
    st.setProbe(probeCoTieng(600, 30_000_000));
    st.setVideoSource(URL_A, NG.name, 600);
    useStore.setState({
      segments: [clipMau({ id: 'c1', startTime: 0, endTime: 30, timelineStart: 0, tag: 'C1' })] as never,
      // Bed nhạc nền trải dài dưới cả timeline — đúng cảnh Đại ca dựng khi gặp lỗi.
      musicTracks: [
        {
          id: 'nhac-1',
          title: 'bai.mp3',
          audioUrl: 'blob:http://localhost/nhac',
          sourcePath: '/tmp/bai.mp3',
          startTime: 0,
          duration: 120,
          volume: 0.8,
          isMuted: false,
        },
      ] as never,
    });

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(React.createElement(React.StrictMode, null, React.createElement(Timeline)));
    });
    const nhan = () => host.querySelector('[data-lane-label="audio"]') as HTMLElement | null;
    const lane = () => host.querySelector('[data-lane="audio"]') as HTMLElement | null;
    const khoi = (id: string) =>
      host.querySelector(`[data-music-row][data-music-id="${id}"]`) as HTMLElement | null;

    check('có nhãn + lane Audio ([data-lane-label]/[data-lane])', Boolean(nhan()) && Boolean(lane()));
    /* MỘT HÀNG PHẢI TRÙNG KHÍT HÌNH CŨ: lane `h-16` = 64px, khối `top-1 bottom-1` = top 4 cao 56.
       Không có phép này thì «sửa lỗi ②» có thể lặng lẽ xô lệch lane của mọi dự án chưa tách tiếng. */
    check('chỉ có nhạc ⇒ lane cao 64px y như `h-16` cũ', lane()?.style.height === '64px', `lane=${lane()?.style.height}`);
    check('nhãn cao ĐÚNG bằng lane (hai cột không được shear)', nhan()?.style.height === lane()?.style.height, `nhãn=${nhan()?.style.height}`);
    check('khối nhạc ở hàng 0: top 4px, cao 56px (đúng `top-1 bottom-1` cũ)',
      khoi('nhac-1')?.style.top === '4px' && khoi('nhac-1')?.style.height === '56px',
      `top=${khoi('nhac-1')?.style.top} h=${khoi('nhac-1')?.style.height}`);

    /* TÁCH TIẾNG NGAY GIỮA BED NHẠC — đúng cú bấm làm Đại ca thấy hai dải chồng lên nhau. */
    await act(async () => {
      useStore.getState().tachAmThanh('c1');
    });
    const bed = useStore.getState().musicTracks.find((m) => m.id !== 'nhac-1');
    check('tách xong có hai dải trên lane', Boolean(bed) && useStore.getState().musicTracks.length === 2);
    check('lane cao lên 2 hàng = 124px', lane()?.style.height === '124px', `lane=${lane()?.style.height}`);
    check('nhãn đi theo lane (124px)', nhan()?.style.height === '124px', `nhãn=${nhan()?.style.height}`);
    const topNhac = khoi('nhac-1')?.style.top;
    const topTieng = bed ? khoi(bed.id)?.style.top : undefined;
    check('[tái hiện lỗi ②] hai dải KHÔNG còn cùng một `top`', Boolean(topTieng) && topNhac !== topTieng, `nhạc=${topNhac} tiếng=${topTieng}`);
    check('dải tiếng nằm ở hàng 1: top 64px', topTieng === '64px', `tiếng=${topTieng}`);
    /* Hai khối cao 56 và cách nhau 60 ⇒ khe 4px: không chạm nhau, tức không đè nhau. */
    check('hai hàng cách nhau đúng một khe 4px (56 + 4)', Number(topTieng?.replace('px', '')) - Number(topNhac?.replace('px', '')) === 60);

    /* ══════════════════════════════════════════════════════════════════════════════════════
     * §7-bis · SÀN TIMELINE PHẢI CAO BẰNG THỨ LANE ĐANG VẼ (lỗi ① của Đại ca 04/09 chiều)
     * ══════════════════════════════════════════════════════════════════════════════════════
     * Nguyên văn: «Thanh timeline có thể kéo và che mất layer dưới, cần giới hạn lại không được
     * che.» Ảnh: kéo tay cầm xuống đáy thì làn Audio dưới cùng bị xén còn một nửa.
     *
     * Phép này KHÔNG chép một con số nào. Nó đọc chiều cao THẬT mà `<Timeline>` vừa vẽ ra cho ba
     * lane (jsdom trả `style.height` thật — §I-bis 16 chỉ cấm hỏi `getBoundingClientRect`), cộng
     * thanh công cụ và hàng thước, rồi hỏi `timelineMinPx` xem sàn có đủ chứa chừng ấy không.
     * Sàn thấp hơn tổng ấy đúng bằng số pixel mà làn dưới cùng bị xén.
     *
     * ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT trên mã CŨ (`timelineMinPx` đếm MÓN, `caoLane*` chưa tồn tại):
     * lane Overlay hai hàng vẽ 92 px mà sàn giữ 48, lane Audio hai hàng vẽ 124 px mà sàn giữ 64
     * ⇒ sàn 292 px cho một khu cần 396 px, THIẾU 104 px, và cả hai phép dưới đây ĐỎ.
     */
    {
      const { timelineMinPx } = await import('../../src/cut/components/Timeline/laneMetrics');
      const { xepHangOverlay } = await import('../../src/cut/components/Timeline/laneMetrics');

      /* HAI OVERLAY TRÙNG GIỜ ⇒ lane Overlay cũng phải cao hai hàng. Cùng cảnh Đại ca dựng:
         một dòng chữ chạy suốt clip, một logo đè lên giữa nó. */
      await act(async () => {
        useStore.getState().addOverlay({
          id: 'ov-A', type: 'text', text: 'Dòng chữ chạy suốt',
          startTime: 0, duration: 30, positionX: 50, positionY: 80, fontSize: 24, opacity: 1,
        } as never);
        useStore.getState().addOverlay({
          id: 'ov-B', type: 'text', text: 'Logo đè lên',
          startTime: 5, duration: 10, positionX: 20, positionY: 20, fontSize: 24, opacity: 1,
        } as never);
      });

      const caoCua = (ten: string) => {
        const el = host.querySelector(`[data-lane="${ten}"]`) as HTMLElement | null;
        return Number((el?.style.height ?? '0').replace('px', ''));
      };
      const caoOverlay = caoCua('overlay');
      const caoAudio = caoCua('audio');
      const soHangOv = xepHangOverlay(useStore.getState().overlays, useStore.getState().tracks).soHang;
      const soHangAu = 2; // một bed nhạc + một dải tiếng tách, đã đo ở ngay trên

      check('dàn cảnh: hai overlay TRÙNG GIỜ ⇒ lane Overlay hai hàng (92px)',
        soHangOv === 2 && caoOverlay === 92, `soHang=${soHangOv} lane=${caoOverlay}px`);
      check('dàn cảnh: lane Audio vẫn hai hàng (124px)', caoAudio === 124, `lane=${caoAudio}px`);

      /* 52 thanh công cụ + 32 hàng thước là hai con số của `laneMetrics` mà DOM không nói ra
         (chúng là class Tailwind, jsdom không tính layout). Chúng KHÔNG phải chỗ lỗi ① nằm — lỗi
         nằm ở hai lane co giãn — nên phép này đo hiệu số: sàn phải hơn tổng hai lane + lane video
         ĐÚNG bằng phần chrome cố định, không ít hơn. */
      const LANE_VIDEO = 96;
      const CHROME = 52 + 32;
      const canCo = CHROME + caoOverlay + LANE_VIDEO + caoAudio;
      const san = timelineMinPx(soHangOv, soHangAu, false);
      check(
        `[lỗi ①] sàn timeline ≥ chiều cao THẬT của mọi lane đang vẽ (cần ${canCo}px)`,
        san >= canCo,
        `sàn = ${san}px, thiếu ${canCo - san}px ⇒ làn dưới cùng bị xén đúng chừng ấy`,
      );
      check('và sàn không phình quá (đúng bằng thứ đang vẽ, không dư một pixel nào)',
        san === canCo, `sàn = ${san}px, đang vẽ ${canCo}px`);

      /* C-01 (rà 05/09 đêm): thanh công cụ là `<Toolbar wrap>`, ở 1440 lẫn 1024 px nó rớt HAI HÀNG
         (84 px) mà sàn cộng hằng 52 ⇒ lane dưới cùng bị xén 32 px. Nay `<Timeline>` đo thanh thật
         (`offsetHeight`) và đẩy qua `useCongCu.timelineToolbarPx`; `timelineMinPx` nhận số đo ở
         tham số thứ tư. jsdom không có layout nên phép này đo HỢP ĐỒNG: (1) số đo đi vào sàn
         1:1, (2) số rác rơi về dự phòng, (3) thanh có neo DOM để đo, (4) store có cửa ghi. */
      const { useCongCu } = await import('../../src/cut/store/congCu');
      check('[C-01] toolbar đo được 84px ⇒ sàn cao thêm đúng 32px so với hằng dự phòng 52',
        timelineMinPx(soHangOv, soHangAu, false, 84) - san === 84 - 52,
        `sàn(84) = ${timelineMinPx(soHangOv, soHangAu, false, 84)}px, sàn(52) = ${san}px`);
      check('[C-01] số đo rác (0 / NaN) ⇒ sàn rơi về số dự phòng, không thành 0',
        timelineMinPx(soHangOv, soHangAu, false, 0) === san && timelineMinPx(soHangOv, soHangAu, false, Number.NaN) === san);
      check('[C-01] thanh công cụ có neo `data-timeline-toolbar` để <Timeline> đo',
        host.querySelector('[data-timeline-toolbar]') !== null);
      check('[C-01] store giao diện có cửa `datTimelineToolbarPx` và bỏ số trùng',
        (() => { const s = useCongCu.getState(); s.datTimelineToolbarPx(84); const a = useCongCu.getState(); s.datTimelineToolbarPx(84); return a.timelineToolbarPx === 84 && useCongCu.getState() === a; })());

      /* TRẦN CỨNG — nửa còn lại của lời Đại ca «không được che». Trên một cửa sổ thấp, cái sàn
         vừa tính KHÔNG được phép thắng cái hộp: thắng là khu timeline tràn ra ngoài `<main>` và
         trùm lên khung xem trước. Bản cũ (`Math.max(floorPx, …)` trần trụi) trả về đúng `san`
         cho một hộp chỉ có 300 px ⇒ phép này ĐỎ. */
      const { tranTimelinePx } = await import('../../src/cut/components/Timeline/laneMetrics');
      const HOP = 300, TAY = 12, SAN_PLAYER = 300, TRAN_THAM_MY = 550;
      const tran = tranTimelinePx(HOP, TAY, SAN_PLAYER, san, TRAN_THAM_MY);
      check(
        `[lỗi ①] trần timeline không bao giờ vượt cái hộp (hộp ${HOP} − tay kéo ${TAY} = ${HOP - TAY})`,
        tran <= HOP - TAY, `trần = ${tran}px`,
      );
      /* CÒN VỪA CÁI HỘP thì luật cũ giữ nguyên: hộp 500 chỉ nhường được 188 px sau khi chừa
         sàn khung xem trước 300, mà lane cần 396 — SÀN LANE THẮNG, vì một track Audio bị xén tệ
         hơn một sân khấu thấp. Cặp với phép trên: một cái canh «đừng tràn», một cái canh «đừng
         nhường quá». Không một công thức nào làm cả hai cùng xanh mà sai. */
      const hopVua = 500;
      check('nhưng còn vừa hộp thì SÀN LANE vẫn thắng sàn khung xem trước (luật cũ giữ nguyên)',
        tranTimelinePx(hopVua, TAY, SAN_PLAYER, san, TRAN_THAM_MY) === san,
        `${tranTimelinePx(hopVua, TAY, SAN_PLAYER, san, TRAN_THAM_MY)} thay vì ${san}`);
      /* Và hộp RỘNG thì trần thẩm mỹ 550 mới là người quyết — không phải sàn, không phải hộp. */
      check('hộp rộng ⇒ trần thẩm mỹ 550 quyết định', tranTimelinePx(1600, TAY, SAN_PLAYER, san, TRAN_THAM_MY) === TRAN_THAM_MY);

      await act(async () => {
        useStore.getState().deleteOverlay('ov-A');
        useStore.getState().deleteOverlay('ov-B');
      });
    }

    /* XOÁ DẢI TIẾNG ĐI ⇒ LANE PHẢI THU VỀ. Một lane cao mãi sau khi thứ làm nó cao đã biến mất
       là 60px trống ăn vào khung xem trước — đúng thứ `laneMetrics.ts` viết ra để chống. */
    await act(async () => {
      if (bed) useStore.getState().deleteMusicTrack(bed.id);
    });
    check('xoá dải tiếng ⇒ lane thu về 64px', lane()?.style.height === '64px', `lane=${lane()?.style.height}`);

    root.unmount();
    host.remove();
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * §8 · THẺ CLIP: ĐÃ TÁCH THÌ THÔI VẼ SÓNG — nhưng CHỈ TẮT TIẾNG thì vẫn vẽ
   * ══════════════════════════════════════════════════════════════════════════════════════
   * LỖI ③, nửa sau: «cả nhìn trên layer clip thì vẫn còn hiện sóng âm chứ nhìn ko giống đã tách».
   *
   * HAI PHÉP NÀY LÀ MỘT CẶP, và cặp mới là thứ có giá trị. Bỏ phép thứ hai thì cách «sửa» rẻ
   * nhất là tắt sóng cho MỌI clip câm — làm hỏng đúng lý lẽ mũi F13 đã cân nhắc (tắt tiếng thì
   * tiếng vẫn nằm trong file nguồn, người dựng cần thấy mình vừa tắt cái gì).
   */
  console.log('\n─── §8 · thẻ clip: ĐÃ TÁCH ⇒ thôi vẽ sóng + đeo dấu; CHỈ CÂM ⇒ vẫn vẽ (lỗi ③)');
  {
    const { win } = moMoiTruong();
    const React = (await import('react')).default;
    const { createRoot } = await import('react-dom/client');
    const { act } = await import('react');
    const { SegmentCard } = await import('../../src/cut/components/Timeline/SegmentCard');
    const { useStore } = await import('../../src/cut/store/useStore');

    const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 30_000_000 };
    const URL_A = 'asset://v.mp4';

    const dungThe = async (over: Partial<VideoSegment>, beds: unknown[]) => {
      const seg = clipMau({ id: 'seg-t', sourceId: 'nguon-V', ...over } as Partial<VideoSegment>);
      useStore.setState({
        sources: [{ id: 'nguon-V', ref: A, probe: probeCoTieng(60, 30_000_000), url: URL_A }] as never,
        segments: [seg] as never,
        musicTracks: beds as never,
        videoUrl: URL_A,
      });
      const host = win.document.createElement('div');
      win.document.body.appendChild(host);
      const root = createRoot(host);
      await act(async () => {
        root.render(
          React.createElement(React.StrictMode, null, React.createElement(SegmentCard, {
            segment: seg, index: 0, pixelsPerSecond: 40, viewLeftPx: 0, viewWidthPx: 0,
          })),
        );
      });
      const ra = {
        song: Boolean(host.querySelector('[data-song-clip]')),
        dau: Boolean(host.querySelector('[data-song-tach]')),
      };
      root.unmount();
      host.remove();
      return ra;
    };

    const bedTiengTach = {
      id: 'bed-tach', title: 'C1 · AUDIO', audioUrl: URL_A, sourcePath: A.path,
      startTime: 100, duration: 15, volume: 1, isMuted: false, sourceOffsetSec: 10,
    };
    const bedNhac = {
      id: 'bed-nhac', title: 'bai.mp3', audioUrl: 'blob:nhac', sourcePath: '/tmp/bai.mp3',
      startTime: 0, duration: 120, volume: 0.8, isMuted: false,
    };

    const cam = await dungThe({ isMuted: true }, []);
    check('CHỈ tắt tiếng (chưa tách) ⇒ thẻ VẪN vẽ sóng — giữ nguyên lý lẽ mũi F13', cam.song);
    check('… và KHÔNG đeo dấu «đã tách»', !cam.dau);

    /* Dàn cảnh nay dựng SỰ THẬT (`tiengTachSang`) chứ không dựng cờ: thẻ đọc đúng trường ấy. */
    const tach = await dungThe({ tiengTachSang: 'bed-tach', musicIds: ['bed-tach'] }, [bedTiengTach]);
    check('[tái hiện lỗi ③] đã tách ⇒ thẻ THÔI vẽ sóng', !tach.song);
    check('… và đeo dấu «đã tách» ở đúng chỗ dải sóng vừa bỏ trống', tach.dau);

    /* DỜI DẢI TIẾNG SANG PHÚT KHÁC — đúng thao tác Đại ca kể — không được làm sóng mọc lại.
       Đây là phép phân biệt «hỏi bằng danh tính» với «hỏi bằng vị trí»: một bản hỏi theo
       `sourceOffsetSec` sẽ xanh ở phép trên và ĐỎ ở đây. */
    const doiCho = await dungThe(
      { tiengTachSang: 'bed-tach', musicIds: ['bed-tach'] },
      [{ ...bedTiengTach, startTime: 500, sourceOffsetSec: 0 }],
    );
    check('dời dải tiếng đi chỗ khác ⇒ thẻ VẪN không vẽ sóng, vẫn đeo dấu', !doiCho.song && doiCho.dau);

    /* BED NHẠC GẮN VÀO CLIP KHÔNG PHẢI TÁCH TIẾNG — cửa chống «nhận vơ»: chèn nhạc dưới một clip
       là chuyện thường ngày, và nó không được làm mất dải sóng của clip ấy. */
    const chenNhac = await dungThe({ musicIds: ['bed-nhac'] }, [bedNhac]);
    check('chèn NHẠC dưới clip ⇒ sóng của clip vẫn còn (không nhận vơ là tiếng tách)', chenNhac.song && !chenNhac.dau);
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * §9 · DỜI DẢI AUDIO — MỘT CÔNG THỨC CHO CẢ PHÁT THỬ LẪN FILE RA (mũi AUDIO-3, 04/09 tối)
   * ══════════════════════════════════════════════════════════════════════════════════════
   * ĐÂY LÀ LẦN THỨ BA Đại ca báo cùng vùng này, nguyên văn hôm nay: «di chuyển vị trí thanh audio
   * đó đi chỗ khác, lệch với vị trí video, và bấm play, thì video nó vẫn play audio đúng vị trí
   * cũ» + «núm đầu và cuối của audio kéo cũng không làm tăng giảm audio mượt mà».
   *
   * VÌ SAO HAI LẦN TRƯỚC SỬA RỒI HỎNG LẠI — và vì sao §9 canh CHỖ KHÁC hẳn:
   *   · §6 (31/08) chỉ khẳng định «dời dải ⇒ clip VẪN CÂM». Nó không hề hỏi dải MỚI phát ở đâu.
   *   · `check:cut:hlnhac §3` (04/09 chiều) đo fade THẬT bằng ffmpeg — nhưng trên một bed
   *     `startTime: 0, duration = độ dài clip`, tức bed NẰM KHÍT CLIP. Đó đúng là ca duy nhất mà
   *     hai công thức (phát thử · render) tình cờ khớp nhau. Dời bed một cái là chúng nói hai
   *     chuyện, mà không phép nào có chỗ để kêu.
   * §9 lấy MẪU cả hai đường tại N mốc thời gian và bắt chúng bằng nhau — phép ghim quan trọng
   * nhất của mũi này. Hai bản chép tay không sống sót qua nó được.
   */
  console.log('\n─── §9 · dời dải audio: phát thử và file ra CÙNG một cặp (thời điểm, âm lượng)');
  {
    const { mocNhac, latNhacTrongClip, mocTuLat } = await import('../../src/cut/core/nhacMoc');
    const { resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');
    const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');

    /* (a) DỜI BED 3 s ⇒ THỜI ĐIỂM PHÁT DỊCH ĐÚNG 3 s. Phép thuần, không DOM, không ffmpeg. */
    const bed0 = {
      startTime: 0, duration: 20, sourceOffsetSec: 12, volume: 1,
      fadeInSec: 0, fadeOutSec: 0,
    };
    const bed3 = { ...bed0, startTime: 3 };
    let lechDung = 0;
    for (const t of [3, 5, 9.5, 14, 20, 22.9]) {
      const a = mocNhac(bed0, t - 3);
      const b = mocNhac(bed3, t);
      if (!a.nghe || !b.nghe || Math.abs(a.trongFile - b.trongFile) > 1e-9) lechDung += 1;
    }
    check('(a) dời bed 3 s ⇒ mốc phát trong khung xem trước dịch ĐÚNG 3 s tại 6 mốc', lechDung === 0, `${lechDung} mốc lệch`);
    check('(a2) và cửa sổ nghe cũng dịch theo: giây 2,9 im, giây 3,1 kêu',
      !mocNhac(bed3, 2.9).nghe && mocNhac(bed3, 3.1).nghe);
    /* ĐỐI CHỨNG NGƯỢC — thước phải biết kêu. Một bản gán chéo (`local` đo từ `sourceOffsetSec`)
       sẽ cho cùng một con số ở mọi vị trí, và phép (a) ở trên phải ĐỎ khi ấy. */
    check('(a3) [đối chứng] bed KHÔNG dời thì mốc phát KHÔNG được dịch',
      Math.abs(mocNhac(bed0, 5).trongFile - mocNhac(bed0, 5).trongFile) < 1e-12 &&
        Math.abs(mocNhac(bed3, 5).trongFile - mocNhac(bed0, 5).trongFile - -3) < 1e-9);

    /* (b) DỜI BED ⇒ ARGV RENDER CÓ `adelay` ĐÚNG SỐ MS. Đi qua `resolveClipAddIns` thật. */
    const clip: VideoSegment = clipMau({
      id: 'c-mv', startTime: 12, endTime: 42, timelineStart: 0, tag: 'C1',
      isMuted: true, musicIds: ['bed-mv'],
    });
    const bedThat = {
      id: 'bed-mv', title: 'C1 · AUDIO', audioUrl: 'asset://v.mp4', sourcePath: '/tmp/v.mp4',
      startTime: 3, duration: 20, sourceOffsetSec: 12, sourceDurationSec: 60,
      volume: 1, isMuted: false, fadeInSec: 2, fadeOutSec: 4,
    };
    const kq = resolveClipAddIns(clip, {
      overlays: [], musicTracks: [bedThat] as never,
      attachedOverlayIds: new Set<string>(), attachedMusicIds: new Set(['bed-mv']),
    } as never) as never as { addIns: Record<string, unknown> };
    const argv = buildCutArgs({
      inputPath: '/tmp/v.mp4', outputPath: '/tmp/ra.mp4', start: 12, end: 42, mode: 'precise',
      settings: { mode: 'precise', container: 'mp4', outputDir: '/tmp', concurrency: 1, overwrite: true, encoder: 'h264', quality: 20, writeManifest: false },
      addIns: kq.addIns,
    } as never).join(' ');
    check('(b) bed dời 3 s ⇒ argv mang `adelay=3000:all=1` (đúng số ms, không phải 0)',
      argv.includes('adelay=3000:all=1'), argv.slice(argv.indexOf('atrim'), argv.indexOf('atrim') + 220));
    check('(b2) và `atrim` đọc từ ĐIỂM VÀO TRONG FILE (12 s), không phải từ vị trí trên thước',
      argv.includes('atrim=start=12:'), argv.slice(argv.indexOf('atrim'), argv.indexOf('atrim') + 60));
    /* (b3) FADE KHÔNG ĐƯỢC BỐC HƠI vì bed thò khỏi clip. Đây là lỗi ② đo được: bản cũ thấy đuôi
       bed (23 s) > cuối clip (30 s)? không — ca này bed nằm gọn, nên dùng ca THÒ ĐUÔI ở dưới. */
    check('(b3) fade-vào 2 s vẫn có trong argv', argv.includes('afade=t=in:st=0:d=2'), argv.slice(argv.indexOf('afade') - 20, argv.indexOf('afade') + 60));
    check('(b4) fade-ra 4 s vẫn có trong argv', argv.includes('afade=t=out:'), argv);

    /* ═══ (c) PHÉP GHIM QUAN TRỌNG NHẤT: PHÁT THỬ ≡ FILE RA TẠI N MỐC ═════════════════════════
       Bốn dàn cảnh, và ba trong bốn là ca mà mọi gate cũ chưa từng đo:
         ① bed nằm khít clip                        (ca cũ, phải vẫn xanh)
         ② bed DỜI sang phải ⇒ ĐUÔI thò khỏi clip   (fade-ra từng bị xoá trắng)
         ③ bed bắt đầu TRƯỚC clip ⇒ ĐẦU bị cắt      (fade-vào từng bị xoá trắng)
         ④ bed vắt qua NHÁT CẮT, đo trên clip thứ hai
       Mỗi dàn cảnh lấy 41 mốc đều nhau. Sai số cho phép 1e-9 — hai bên phải là CÙNG một phép
       toán, không phải hai phép gần giống nhau. */
    const canh = [
      { ten: '① bed khít clip', bed: { startTime: 0, duration: 30, sourceOffsetSec: 12, volume: 0.8, fadeInSec: 3, fadeOutSec: 5 }, clipStart: 0, clipDur: 30 },
      { ten: '② bed dời phải, đuôi thò khỏi clip', bed: { startTime: 7, duration: 30, sourceOffsetSec: 12, volume: 1, fadeInSec: 2, fadeOutSec: 6 }, clipStart: 0, clipDur: 30 },
      { ten: '③ bed bắt đầu trước clip, đầu bị cắt', bed: { startTime: 0, duration: 30, sourceOffsetSec: 4, volume: 0.6, fadeInSec: 4, fadeOutSec: 3 }, clipStart: 8, clipDur: 30 },
      { ten: '④ bed vắt qua nhát cắt (clip thứ hai)', bed: { startTime: 5, duration: 40, sourceOffsetSec: 0, volume: 1, fadeInSec: 5, fadeOutSec: 5 }, clipStart: 20, clipDur: 25 },
    ];
    for (const c of canh) {
      const lat = latNhacTrongClip(c.bed, c.clipStart, c.clipDur);
      if (!lat) { check(`(c) ${c.ten}: có lát giao với clip`, false, 'không giao'); continue; }
      let lechT = 0;
      let lechG = 0;
      let soDo = 0;
      for (let i = 0; i <= 40; i += 1) {
        const t = c.clipStart + (i / 40) * c.clipDur;
        const xem = mocNhac(c.bed, t);
        const ra = mocTuLat(c.bed, lat, c.clipStart, t);
        if (!xem.nghe || !ra.nghe) continue; // mép cửa sổ: hai bên có thể lệch một mẫu
        soDo += 1;
        lechT = Math.max(lechT, Math.abs(xem.trongFile - ra.trongFile));
        lechG = Math.max(lechG, Math.abs(xem.amLuong - ra.amLuong));
      }
      check(`(c) ${c.ten}: THỜI ĐIỂM phát thử ≡ file ra tại ${soDo} mốc (lệch ${lechT.toExponential(1)} s)`,
        soDo >= 20 && lechT < 1e-9, `lệch ${lechT}`);
      check(`(c) ${c.ten}: ÂM LƯỢNG phát thử ≡ file ra tại ${soDo} mốc (lệch ${lechG.toExponential(1)})`,
        soDo >= 20 && lechG < 1e-9, `lệch ${lechG}`);
    }

    /* (d) DỐC FADE ĐÚNG ĐƯỜNG — ba mốc, cả hai bên. Một bản «fade» hoá ra vặn nhỏ cả dải sẽ
       xanh ở (c) mà đỏ ở đây, và ngược lại; cặp phép mới ghim được cả hai. */
    const bedF = { startTime: 4, duration: 20, sourceOffsetSec: 0, volume: 1, fadeInSec: 4, fadeOutSec: 8 };
    const g = (t: number) => mocNhac(bedF, t).amLuong;
    check('(d) t = đầu dải ⇒ 0 · giữa fade-vào ⇒ 0,5 · hết fade-vào ⇒ 1',
      Math.abs(g(4) - 0) < 1e-9 && Math.abs(g(6) - 0.5) < 1e-9 && Math.abs(g(8) - 1) < 1e-9,
      `${g(4)} · ${g(6)} · ${g(8)}`);
    check('(d2) giữa dải ⇒ 1 · giữa fade-ra ⇒ 0,5 · sát đuôi ⇒ ~0',
      Math.abs(g(15) - 1) < 1e-9 && Math.abs(g(20) - 0.5) < 1e-9 && g(23.99) < 0.002,
      `${g(15)} · ${g(20)} · ${g(23.99)}`);
    const latF = latNhacTrongClip(bedF, 6, 30)!;
    check('(d3) và clip CẮT MẤT 2 s đầu vẫn thấy đúng nửa dốc: t=6 ⇒ 0,5, t=8 ⇒ 1',
      Math.abs(mocTuLat(bedF, latF, 6, 6).amLuong - 0.5) < 1e-9 &&
        Math.abs(mocTuLat(bedF, latF, 6, 8).amLuong - 1) < 1e-9,
      `${mocTuLat(bedF, latF, 6, 6).amLuong} · ${mocTuLat(bedF, latF, 6, 8).amLuong}`);

    /* (e) VÀ NÓ PHẢI ĐI TỚI ARGV: bed thò đuôi khỏi clip vẫn mang `afade=t=out`. Đây đúng là ca
       Đại ca gặp — dời dải sang phải là đuôi thò ra — và là ca bản cũ xoá trắng fade-ra. */
    const clipE: VideoSegment = clipMau({
      id: 'c-e', startTime: 0, endTime: 20, timelineStart: 0, tag: 'CE',
      isMuted: true, musicIds: ['bed-e'],
    });
    const bedE = {
      id: 'bed-e', title: 'CE · AUDIO', audioUrl: 'asset://v.mp4', sourcePath: '/tmp/v.mp4',
      startTime: 3, duration: 20, sourceOffsetSec: 0, sourceDurationSec: 60,
      volume: 1, isMuted: false, fadeInSec: 2, fadeOutSec: 4,
    };
    const kqE = resolveClipAddIns(clipE, {
      overlays: [], musicTracks: [bedE] as never,
      attachedOverlayIds: new Set<string>(), attachedMusicIds: new Set(['bed-e']),
    } as never) as never as { addIns: { music?: { fadeOutSec?: number; fadeInSec?: number }[] } };
    check('(e) bed dời sang phải (đuôi thò khỏi clip) ⇒ fade-RA vẫn tới engine, KHÔNG bị xoá về 0',
      (kqE.addIns.music?.[0]?.fadeOutSec ?? 0) === 4, `fadeOutSec = ${kqE.addIns.music?.[0]?.fadeOutSec}`);
    const clipE2: VideoSegment = clipMau({
      id: 'c-e2', startTime: 0, endTime: 20, timelineStart: 8, tag: 'CE2',
      isMuted: true, musicIds: ['bed-e'],
    });
    const kqE2 = resolveClipAddIns(clipE2, {
      overlays: [], musicTracks: [{ ...bedE, startTime: 0, duration: 40 }] as never,
      attachedOverlayIds: new Set<string>(), attachedMusicIds: new Set(['bed-e']),
    } as never) as never as { addIns: { music?: { fadeInSec?: number; headCutSec?: number }[] } };
    check('(e2) bed bắt đầu TRƯỚC clip ⇒ fade-VÀO vẫn tới engine, kèm số giây đầu bị cắt',
      (kqE2.addIns.music?.[0]?.fadeInSec ?? 0) === 2 &&
        Math.abs((kqE2.addIns.music?.[0]?.headCutSec ?? 0) - 8) < 1e-9,
      `fadeInSec = ${kqE2.addIns.music?.[0]?.fadeInSec} · headCutSec = ${kqE2.addIns.music?.[0]?.headCutSec}`);
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * §10 · DỜI DẢI TRONG LÚC ĐANG PHÁT ⇒ TIẾNG PHẢI ĐI THEO (lỗi ① của Đại ca, 04/09 tối)
   * ══════════════════════════════════════════════════════════════════════════════════════
   * §6 đã khẳng định clip VẪN CÂM sau khi dời dải; nó chưa bao giờ hỏi dải MỚI phát ở ĐÂU. Phép
   * này hỏi đúng câu ấy, trên `<audio>` thật của `AudioBed`, với đồng hồ element chạy thật.
   *
   * Bản trước ĐỎ ở đây: nhánh nắn của một bed đang chạy chỉ mở khi lệch quá `AUDIO_RESYNC_SEC`
   * (2 s), còn cửa «người dựng vừa dời» đòi đích nhảy quá 0,2 s GIỮA HAI KHUNG — một cú kéo tay
   * đi 0,02 s mỗi khung và tổng dưới 2 s thì KHÔNG cửa nào mở, bed cứ chạy theo canh cũ.
   */
  console.log('\n─── §10 · dời dải khi đang phát ⇒ <audio> nắn về chỗ mới (lỗi ①)');
  {
    const { win } = moMoiTruong();
    (globalThis as never as { HTMLMediaElement: unknown }).HTMLMediaElement = win.HTMLMediaElement;
    const proto = win.HTMLMediaElement.prototype;
    /* ĐỒNG HỒ CHẠY THẬT — không có nó thì mọi element đứng ở 0 và phép đo trở thành vô nghĩa:
       một bản «nắn» chỉ ghi currentTime một lần rồi thôi vẫn xanh. */
    const so = new WeakMap<object, { ct: number; paused: boolean; vol: number; t0: number }>();
    const S = (el: object) => {
      let v = so.get(el);
      if (!v) { v = { ct: 0, paused: true, vol: 1, t0: 0 }; so.set(el, v); }
      return v;
    };
    Object.defineProperty(proto, 'currentTime', {
      configurable: true,
      get(this: object) { const v = S(this); return v.paused ? v.ct : v.ct + (performance.now() - v.t0) / 1000; },
      set(this: object, x: number) { const v = S(this); v.ct = x; v.t0 = performance.now(); },
    });
    Object.defineProperty(proto, 'paused', { configurable: true, get(this: object) { return S(this).paused; } });
    Object.defineProperty(proto, 'volume', {
      configurable: true,
      get(this: object) { return S(this).vol; },
      set(this: object, x: number) { S(this).vol = x; },
    });
    proto.play = function (this: object) { const v = S(this); if (v.paused) { v.paused = false; v.t0 = performance.now(); } return Promise.resolve(); };
    proto.pause = function (this: object) { const v = S(this); if (!v.paused) { v.ct += (performance.now() - v.t0) / 1000; v.paused = true; } };
    proto.load = function () {};

    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { useStore } = await import('../../src/cut/store/useStore');
    const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');

    const NG = { path: '/tmp/nguon-M.mp4', name: 'nguon-M.mp4', sizeBytes: 30_000_000 };
    const st = useStore.getState();
    st.clearAll();
    st.setSourceRef(NG);
    st.setProbe(probeCoTieng(600, 30_000_000));
    st.setVideoSource('blob:http://localhost/M', NG.name, 600);
    useStore.setState({
      segments: [clipMau({ id: 'cm', startTime: 0, endTime: 120, timelineStart: 0, tag: 'CM' })] as never,
      musicTracks: [], currentTime: 0,
    });

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    await act(async () => { useStore.getState().tachAmThanh('cm'); });
    const bedId = useStore.getState().musicTracks[0]?.id;
    check('§10 dàn cảnh: tách được tiếng và có <audio> trên khung xem trước',
      Boolean(bedId) && Boolean(host.querySelector('audio')));

    const bedEl = () => host.querySelector('audio') as unknown as { currentTime: number; paused: boolean };
    const vid = () => host.querySelector('video[data-video-role="active"]') as unknown as { currentTime: number; play: () => void };
    const nghi = async (ms: number) => { await act(async () => { await new Promise((r) => win.setTimeout(r, ms)); }); };

    await act(async () => {
      vid().currentTime = 10;
      useStore.getState().setCurrentTime(10);
      useStore.getState().setIsPlaying(true);
    });
    vid().play();
    await nghi(300);
    const lechDau = bedEl().currentTime - vid().currentTime;
    check('§10a bed bám sát hình khi chưa ai đụng vào (lệch ' + (lechDau * 1000).toFixed(0) + ' ms ≤ 60 ms)',
      Math.abs(lechDau) <= 0.06, `lệch ${lechDau}`);

    /* CÚ KÉO THẬT: 25 bước × 0,02 s = 0,5 s — dưới cả hai ngưỡng cũ (0,2 s mỗi khung và 2 s trôi),
       tức đúng cú kéo mà bản cũ KHÔNG nhận ra. */
    for (let i = 1; i <= 25; i += 1) {
      await act(async () => { useStore.getState().updateMusicTrack(bedId!, { startTime: i * 0.02 }); });
      await nghi(16);
    }
    check('§10b dàn cảnh: store đã ghi vị trí mới 0,5 s',
      Math.abs((useStore.getState().musicTracks[0]?.startTime ?? 0) - 0.5) < 1e-9);
    await nghi(400);
    const dich = useStore.getState().musicTracks[0]!.startTime;
    const sai = bedEl().currentTime - (vid().currentTime - dich);
    check(`§10c DỜI DẢI 0,5 s ⇒ <audio> nắn về chỗ MỚI trong 400 ms (sai ${(sai * 1000).toFixed(0)} ms ≤ 60 ms)`,
      Math.abs(sai) <= 0.06, `sai ${sai.toFixed(3)} s — bed vẫn phát theo canh CŨ`);
    check('§10d và nó KHÔNG bị dừng lại: dời xong tiếng vẫn chạy, không có khoảng câm',
      bedEl().paused === false, 'element đang dừng');

    root.unmount();
    host.remove();
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §11 · TIẾNG ĐÃ THÀNH MỘT TÀI SẢN RIÊNG — luật dựng lệnh + phép soi (mũi TÁCH-THẬT, 05/09)
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Phần CHẠY THẬT của mũi này (ffmpeg, sân tạm, `asset://`) được `check:cut:bed:app` đo trong
   * app thật — jsdom không có ffmpeg và không có Tauri. Còn đây là phần THUẦN, và nó đáng một §
   * riêng vì mỗi phép dưới đây ghim một cái bẫy đã sập thật một lần trong ngày hôm nay.
   */
  console.log('\n─── §11 · trích tiếng ra file riêng: argv, luật codec, và phép soi');
  {
    const { buildTachTiengArgs, coTheSaoChep, tenFileTieng } = await import('../../src/cut/services/tachTiengService');
    const { canTrichTieng, capNhatTachTieng, useTachTieng } = await import('../../src/cut/store/tachTieng');

    const argsCopy = buildTachTiengArgs({ inputPath: '/a/master.mp4', outputPath: '/t/b.m4a', saoChep: true });
    check('§11a `-vn` có mặt — không giải mã luồng hình 28 Mbps để rồi vứt đi', argsCopy.includes('-vn'));
    check('§11b `-map 0:a:0` — chỉ định thẳng luồng tiếng thứ nhất, không để ffmpeg tự chọn',
      argsCopy.join(' ').includes('-map 0:a:0'));
    check('§11c saoChep ⇒ `-c:a copy`, KHÔNG có encoder nào', argsCopy.join(' ').includes('-c:a copy'));
    /* KHÔNG `-ss`/`-t`: bản trích phải CÙNG HỆ TOẠ ĐỘ với file gốc, nếu không thì `sourceOffsetSec`,
       `sourceDurationSec`, `mocNhac` và `musicSteps` — bốn chỗ — đều phải học thêm một số hạng. */
    check('§11d KHÔNG cắt cửa sổ: không `-ss`, không `-t` (giữ nguyên hệ toạ độ của file gốc)',
      !argsCopy.includes('-ss') && !argsCopy.includes('-t'));
    check('§11e đường ra là tham số CUỐI — `spawn_and_track` đọc `args.last()` làm file ra',
      argsCopy[argsCopy.length - 1] === '/t/b.m4a');

    const argsEnc = buildTachTiengArgs({ inputPath: '/a/x.mov', outputPath: '/t/b.m4a', saoChep: false });
    check('§11f nhánh lùi mã hoá lại AAC 192k, và KHÔNG còn `copy`',
      argsEnc.join(' ').includes('-c:a aac') && argsEnc.join(' ').includes('-b:a 192k')
      && !argsEnc.join(' ').includes('-c:a copy'));
    check('§11g nhánh lùi VẪN bỏ hình', argsEnc.includes('-vn'));

    check('§11h aac/alac ⇒ copy được', coTheSaoChep('aac') && coTheSaoChep('ALAC'));
    /* `undefined` là ca THẬT: bản web không có ffprobe, và nguồn chưa probe xong cũng cho ra nó.
       Đoán về phía «mã hoá lại» — chậm hơn thì thấy được, `copy` hỏng thì im lặng. */
    check('§11i codec lạ / chưa probe ⇒ KHÔNG copy (đoán về phía luôn chạy được)',
      !coTheSaoChep('pcm_s16le') && !coTheSaoChep(undefined) && !coTheSaoChep(null));

    /* Tên file phải suy được từ id, và chỉ từ id: `discard_staged_tieng` xoá theo tên, và một
       lượt trích lại phải GHI ĐÈ đúng file cũ chứ không đẻ file thứ hai (argv mang `-y`). */
    check('§11j tên file bản trích suy từ id bed, ổn định qua hai lần gọi',
      tenFileTieng('music_ab12') === tenFileTieng('music_ab12') && tenFileTieng('music_ab12').endsWith('.m4a'));
    check('§11k tên file lọc sạch ký tự lạ (id là dữ liệu, tên file là đường dẫn)',
      !tenFileTieng('music/../x y').includes('/') && !tenFileTieng('music/../x y').includes(' '));

    /* PHÉP SOI. Câu hỏi là DANH TÍNH, không phải trạng thái — xem chú thích ở `canTrichTieng`.
       Đối chứng âm ở vế thứ hai là phép đắt nhất: một bed nhạc thường KHÔNG được đụng tới. */
    const nguon = [{ url: 'asset://v', path: '/a/master.mp4' }];
    check('§11l dải trỏ vào nguồn (qua url) ⇒ cần trích',
      canTrichTieng({ audioUrl: 'asset://v', sourcePath: '/a/master.mp4' }, nguon));
    check('§11m ĐÃ trích rồi (audioUrl là bản trích) ⇒ VẪN nhận ra là tiếng tách ra, qua `sourcePath`',
      canTrichTieng({ audioUrl: 'asset://t/x.m4a', sourcePath: '/a/master.mp4' }, nguon));
    check('§11n bed NHẠC thường ⇒ KHÔNG đụng tới (đối chứng âm)',
      !canTrichTieng({ audioUrl: 'asset://nhac.mp3', sourcePath: '/a/nhac.mp3' }, nguon));
    /* SOURCE ENTRY CÓ `url: null` — ca đã làm cả một lượt đo trong app thật im lặng không chạy
       (05/09). `setSourceRef` dựng entry với `url: null` khi `sources` còn rỗng; nếu phép soi
       phụ thuộc url thì nó sai với MỌI dải, trong im lặng. */
    check('§11o nguồn chưa có url (setSourceRef trước setVideoSource) ⇒ VẪN soi ra, qua `path`',
      canTrichTieng({ audioUrl: 'asset://v', sourcePath: '/a/master.mp4' }, [{ url: null, path: '/a/master.mp4' }]));

    useTachTieng.setState({ muc: {}, nhip: 0 });
    const daGoi: string[] = [];
    const daDat: Array<[string, string]> = [];
    const dai = [
      { id: 'm1', title: '', audioUrl: 'asset://v', sourcePath: '/a/master.mp4', startTime: 0, duration: 5, volume: 1, isMuted: false },
      { id: 'm2', title: '', audioUrl: 'asset://nhac.mp3', sourcePath: '/a/nhac.mp3', startTime: 0, duration: 5, volume: 1, isMuted: false },
    ];
    const batDau = await capNhatTachTieng(dai, nguon, async (yc) => {
      daGoi.push(yc.musicId);
      return { duong: `/t/${yc.musicId}.m4a`, url: `asset://t/${yc.musicId}.m4a` };
    }, (id, u) => daDat.push([id, u]));
    check('§11p soi ⇒ chạy ĐÚNG dải tiếng tách ra, không chạm bed nhạc',
      batDau.length === 1 && daGoi.length === 1 && daGoi[0] === 'm1', daGoi.join(','));
    check('§11q xong ⇒ ghi sổ `xong` VÀ trỏ `audioUrl` sang bản trích',
      useTachTieng.getState().muc.m1?.pha === 'xong' && daDat.length === 1 && daDat[0][1] === 'asset://t/m1.m4a');
    /* CHẠY LẠI KHÔNG ĐƯỢC TRÍCH LẠI — phép soi chạy trong một effect theo `[musicTracks, sources]`,
       tức nó chạy lại mỗi lần người dựng kéo một dải. Thiếu chốt này là mỗi cú kéo một lượt ffmpeg. */
    const lanHai = await capNhatTachTieng(dai, nguon, async () => { daGoi.push('LAN-HAI'); return { duong: '', url: '' }; }, () => {});
    check('§11r soi lần hai ⇒ KHÔNG trích lại (sổ là cửa chặn, không phải url)',
      lanHai.length === 0 && !daGoi.includes('LAN-HAI'));

    useTachTieng.setState({ muc: {}, nhip: 0 });
    const hongRoi = await capNhatTachTieng([dai[0]], nguon, async () => { throw new Error('ffmpeg ngã'); }, () => {});
    check('§11s ffmpeg hỏng ⇒ pha `loi` + GIỮ nguyên câu ffmpeg nói (không nuốt)',
      hongRoi.length === 1 && useTachTieng.getState().muc.m1?.pha === 'loi'
      && (useTachTieng.getState().muc.m1?.loi ?? '').includes('ffmpeg ngã'));
    useTachTieng.setState({ muc: {}, nhip: 0 });
    const daHuy = await capNhatTachTieng([dai[0]], nguon, async () => { throw new Error('Cancelled'); }, () => {});
    check('§11t HUỶ ⇒ KHÔNG phải lỗi: sổ không bị đóng dấu đỏ (đối chứng âm của §11s)',
      daHuy.length === 1 && useTachTieng.getState().muc.m1?.pha !== 'loi');
    useTachTieng.setState({ muc: {}, nhip: 0 });
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §12 · HẾT HÌNH MÀ CÒN BED ⇒ KHÔNG `done` — máy đuôi chạy tới mốc add-in xa nhất (05/09, 2.2)
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Nguyên văn Đại ca: «Video 5 phút; tiếng tách dời tới phút 6, hoặc nhạc dài hơn 5 phút. Độ dài
   * phát phải theo mốc xa nhất trên mọi làn, không chỉ độ dài video.» The timeline already lets
   * REC/ruler reach minute 6; §12 guards the other half: the PLAY button. Đồng hồ phát là thẻ <video>, hết
   * clip cuối là `autoAdvanceDecision` trả `done` và máy phát hạ isPlaying — bed câm ngay phút 5.
   *
   * Đặt ở gate TIẾNG chứ không ở gate player-map, vì (a) cái người dựng mất là TIẾNG ở phút 5→6,
   * và (b) đây là gate duy nhất đã có <video>/<audio> giả lập chạy theo thời gian thật (§10) —
   * đủ để hỏi «bed có bị dừng ở mối nối hết hình không», câu mà một phép thuần không hỏi được.
   *
   * ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (05/09): bỏ dòng `if (vaoDuoiNeuCon(adv.timelineEnd)) return;` khỏi
   * `handleEnded` của VideoPlayer ⇒ §12e·g·h·i đỏ (4 — §12f vẫn xanh vì nhánh dừng cũ cũng đặt
   * playhead ở 120), phần thuần §12a–d′ và đối chứng §12n vẫn xanh — tức phép đo đúng cái DÂY,
   * không đo cái hàm. Hoàn nguyên sau khi đọc số.
   */
  console.log('\n─── §12 · hết hình mà add-in còn xa ⇒ KHÔNG done: máy đuôi chạy tới mốc xa nhất (2.2)');
  {
    const { DUOI_EPS_SEC, giayDuoi, quyetDinhHetHinh } = await import('../../src/cut/core/phatDuoi');
    // Phần THUẦN — cùng hàm máy phát gọi, hỏi ở node không cần DOM.
    const qd = quyetDinhHetHinh(300, [], [{ startTime: 100, duration: 260 }]);
    check('§12a hình hết ở 300, bed tới 360 ⇒ quyết định ĐUÔI [300→360], không phải done',
      qd.kind === 'duoi' && qd.tu === 300 && qd.toi === 360, JSON.stringify(qd));
    check('§12b không add-in ⇒ done (hành vi trước 05/09 giữ nguyên)',
      quyetDinhHetHinh(300, [], []).kind === 'done');
    check('§12c tiếng tách từ CHÍNH clip (đuôi bằng đuôi hình ± 50 ms) ⇒ done, không đuôi vài ms',
      quyetDinhHetHinh(300, [], [{ startTime: 0, duration: 300 + DUOI_EPS_SEC / 2 }]).kind === 'done');
    check('§12d overlay chữ cũng đếm: chữ tới 330 ⇒ đuôi tới 330',
      (() => { const q = quyetDinhHetHinh(300, [{ startTime: 290, duration: 40 }], []); return q.kind === 'duoi' && q.toi === 330; })());
    check('§12d′ đồng hồ đuôi: neo 300 tại 1000 ms, hỏi lúc 3500 ms ⇒ 302,5; quá đích thì kẹp ở đích',
      Math.abs(giayDuoi(300, 1000, 3500, 360) - 302.5) < 1e-9 && giayDuoi(300, 1000, 99_000, 360) === 360);

    // Phần NỐI DÂY — VideoPlayer thật, cùng bộ giả lập media của §10.
    const { win } = moMoiTruong();
    (globalThis as any).HTMLMediaElement = win.HTMLMediaElement;
    const proto = win.HTMLMediaElement.prototype;
    const so = new WeakMap<object, { ct: number; paused: boolean; vol: number; t0: number }>();
    const S = (el: object) => {
      let v = so.get(el);
      if (!v) { v = { ct: 0, paused: true, vol: 1, t0: 0 }; so.set(el, v); }
      return v;
    };
    Object.defineProperty(proto, 'currentTime', {
      configurable: true,
      get(this: object) { const v = S(this); return v.paused ? v.ct : v.ct + (performance.now() - v.t0) / 1000; },
      set(this: object, x: number) { const v = S(this); v.ct = x; v.t0 = performance.now(); },
    });
    Object.defineProperty(proto, 'paused', { configurable: true, get(this: object) { return S(this).paused; } });
    Object.defineProperty(proto, 'volume', {
      configurable: true,
      get(this: object) { return S(this).vol; },
      set(this: object, x: number) { S(this).vol = x; },
    });
    proto.play = function (this: object) { const v = S(this); if (v.paused) { v.paused = false; v.t0 = performance.now(); } return Promise.resolve(); };
    proto.pause = function (this: object) { const v = S(this); if (!v.paused) { v.ct += (performance.now() - v.t0) / 1000; v.paused = true; } };
    proto.load = function () {};

    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { useStore } = await import('../../src/cut/store/useStore');
    const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');

    const NG = { path: '/tmp/nguon-D.mp4', name: 'nguon-D.mp4', sizeBytes: 30_000_000 };
    const st = useStore.getState();
    st.clearAll();
    st.setSourceRef(NG);
    st.setProbe(probeCoTieng(120, 30_000_000));
    st.setVideoSource('blob:http://localhost/D', NG.name, 120);
    // Một clip trọn file [0,120) — «video 5 phút» của Đại ca, thu về 2 phút cho gate.
    useStore.setState({
      segments: [clipMau({ id: 'cd', startTime: 0, endTime: 120, timelineStart: 0, tag: 'CD' })] as never,
      musicTracks: [], currentTime: 0,
    });

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    // «Tiếng tách dời tới phút 6»: tách tiếng clip rồi dời dải ra 60 s ⇒ bed [60,180), hình hết ở 120.
    await act(async () => { useStore.getState().tachAmThanh('cd'); });
    const bedId = useStore.getState().musicTracks[0]?.id;
    await act(async () => { useStore.getState().updateMusicTrack(bedId!, { startTime: 60 }); });
    check('§12 dàn cảnh: bed tách ra nằm [60,180) — xa hơn đuôi hình 60 s',
      Boolean(bedId) && useStore.getState().musicTracks[0]?.startTime === 60 && Boolean(host.querySelector('audio')));

    const bedEl = () => host.querySelector('audio') as unknown as { currentTime: number; paused: boolean };
    const vid = () => host.querySelector('video[data-video-role="active"]') as unknown as HTMLVideoElement;
    const nghi = async (ms: number) => { await act(async () => { await new Promise((r) => win.setTimeout(r, ms)); }); };
    const khungDen = () => host.querySelector('[data-phat-duoi]');

    // Đang phát ở giây cuối của hình…
    await act(async () => {
      vid().currentTime = 119.9;
      useStore.getState().setCurrentTime(119.9);
      useStore.getState().setIsPlaying(true);
    });
    await nghi(120);
    check('§12 dàn cảnh: đang phát, bed đã chạy (paused=false) trước khi hình hết', bedEl().paused === false);
    // …rồi element báo HẾT FILE — đúng sự kiện `ended` mà máy phát nghe (FC-01).
    await act(async () => {
      vid().currentTime = 120;
      vid().dispatchEvent(new win.Event('ended'));
    });
    check('§12e `ended` mà bed còn tới 180 ⇒ isPlaying VẪN BẬT — KHÔNG done (lỗi 2.2 nửa PLAY)',
      useStore.getState().isPlaying === true, `isPlaying=${useStore.getState().isPlaying}`);
    /* Dung sai 0,1 s chứ không 1e-6: máy đuôi đăng nhịp đầu ngay khung rAF đầu tiên, và dưới tải
       (chạy trong chuỗi check:cut) khung ấy có thể rơi TRƯỚC phép đo — đo được t=120,0048. Câu hỏi
       là «có nhảy lung tung không», không phải «đúng 120 tới nano giây». */
    check('§12f playhead đặt tại mốc hết hình 120 (±0,1 s), không nhảy lung tung',
      Math.abs(useStore.getState().currentTime - 120) < 0.1, `t=${useStore.getState().currentTime}`);
    check('§12g khung ĐEN của đuôi có mặt trên stage (CapCut: hết hình là đen, không đứng khung cuối)',
      Boolean(khungDen()));
    await nghi(350);
    const t1 = useStore.getState().currentTime;
    check(`§12h đồng hồ đuôi CHẠY: sau ~350 ms playhead = ${t1.toFixed(2)} (phải trong (120,2 · 121))`,
      t1 > 120.2 && t1 < 121, `t=${t1}`);
    check('§12i bed KHÔNG bị dừng ở mối nối hết hình — tiếng phút 5→6 nghe được',
      bedEl().paused === false, 'bed paused');
    check('§12i′ hình ĐỨNG trong đuôi (<video> paused), không bị play() lại từ giây 0',
      vid().paused === true && vid().currentTime >= 119.9, `paused=${vid().paused} ct=${vid().currentTime}`);

    // Cửa ra 1: PAUSE giữa đuôi hành xử như pause thường.
    await act(async () => { useStore.getState().setIsPlaying(false); });
    check('§12j PAUSE giữa đuôi ⇒ khung đen gỡ, bed dừng', !khungDen() && bedEl().paused === true);
    const t2 = useStore.getState().currentTime;
    await nghi(150);
    check('§12k …và playhead đứng yên sau pause (máy đuôi đã tắt thật)',
      useStore.getState().currentTime === t2, `${t2} → ${useStore.getState().currentTime}`);

    // Cửa ra 2: kéo REC LÙI vào hình giữa đuôi ⇒ hết đuôi, hình phát lại qua effect play thường.
    await act(async () => { useStore.getState().setIsPlaying(true); });
    await nghi(60);
    check('§12l bấm PLAY khi REC đứng SAU đuôi hình ⇒ vào thẳng đuôi (khung đen), không phát lại từ 0',
      Boolean(khungDen()) && useStore.getState().currentTime >= t2, `t=${useStore.getState().currentTime}`);
    await act(async () => { useStore.getState().setCurrentTime(30); });
    await nghi(60);
    check('§12m kéo REC về giây 30 giữa đuôi ⇒ khung đen gỡ, <video> phát lại (paused=false) ở đúng 30',
      !khungDen() && vid().paused === false && Math.abs(vid().currentTime - 30) < 0.5,
      `paused=${vid().paused} ct=${vid().currentTime}`);
    await act(async () => { useStore.getState().setIsPlaying(false); });

    // ĐỐI CHỨNG: bed hết CÙNG hình ⇒ `ended` vẫn là done như trước 05/09 (hành vi cũ không đổi).
    await act(async () => { useStore.getState().updateMusicTrack(bedId!, { startTime: 0 }); });
    await act(async () => {
      vid().currentTime = 119.9;
      useStore.getState().setCurrentTime(119.9);
      useStore.getState().setIsPlaying(true);
    });
    await act(async () => {
      vid().currentTime = 120;
      vid().dispatchEvent(new win.Event('ended'));
    });
    check('§12n đối chứng: bed [0,120) hết cùng hình ⇒ `ended` là done: isPlaying hạ, không đuôi',
      useStore.getState().isPlaying === false && !khungDen(), `isPlaying=${useStore.getState().isPlaying}`);

    root.unmount();
    host.remove();

    /* Cửa vào thứ nhất (rVFC → publishFromElement) jsdom không bắn được — soi mã: nhánh `done`
       của nó phải hỏi `vaoDuoiNeuCon` TRƯỚC khi hạ isPlaying, cùng hàm với `handleEnded` ở trên. */
    const nguonPlayer = readFileSync(join(APP, 'src/cut/components/VideoPlayer.tsx'), 'utf8');
    check('§12o nhánh `done` của publishFromElement cũng đi qua vaoDuoiNeuCon (cửa rVFC, jsdom không bắn)',
      nguonPlayer.includes("adv.kind === 'done' && !vaoDuoiNeuCon(adv.timelineEnd)"));
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §13 · ÂM LƯỢNG TIẾNG GỐC CỦA CLIP TỚI TẬN `<video>.volume` (FC-04, 06/09)
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * ĐẠI CA NÊU: «chọn audio, panel setting bên phải có slider tăng/giảm âm lượng nhưng chỉnh
   * không hoạt động… Âm lượng nghe khi preview và trong file xuất phải đúng theo setting, không
   * chỉ đổi con số trên UI.»
   *
   * ĐO TRƯỚC KHI SỬA (06/09) — ba đường, hỏng đúng MỘT:
   *   · ĐƯỜNG GHI  xanh: kéo thanh về 40 % ⇒ `segment.amLuong = 0,4` (check:cut:sidebar).
   *   · ĐƯỜNG XUẤT xanh: `amLuong 0,8` ⇒ mắt lọc `volume=0.8` trong argv (check:cut:nenlai,
   *     và phép ①/② dưới đây soi lại tại chỗ để hai đầu nói CÙNG một con số).
   *   · ĐƯỜNG ÁP   ĐỎ:  `applyMute` của `VideoPlayer` chỉ đọc `seg.isMuted`; ô `amLuong` không
   *     được hỏi một lần nào, nên `<video>.volume` luôn đúng bằng fader preview. Số đo trên bản
   *     2.3: amLuong 0,3 ⇒ `<video>.volume = 1` (đúng ra phải là 0,3).
   *
   * Đây là ĐÚNG lớp lỗi mà §6 đã kể cho nút tắt tiếng: hai sự thật khác nhau về cùng một clip —
   * thứ nghe được và thứ giao cho khách — và nó chỉ lộ ra sau khi render.
   *
   * PHÉP NGHỊCH ĐÃ CHẠY THẬT: bỏ `clipVolRef.current` khỏi `effectiveVol` của `applyMute` (tức
   * nguyên trạng bản 2.3) ⇒ 5 đỏ ở đây, mọi §khác xanh nguyên.
   *
   * TRẦN 1,0 ĐÃ ĐƯỢC GỠ Ở VÒNG 6 (06/09, audit §17.5-B). `HTMLMediaElement.volume` vẫn chỉ nhận
   * 0…1 — nhưng đó là trần của CHUẨN, và vòng 4 đã nhầm nó thành trần của app: ở master 100 %,
   * clip 100 % và clip 150 % nghe y hệt nhau trong khung xem trong khi file xuất lệch +3,50 dB.
   * Nay mức mong muốn chia hai tầng (`core/khuechDai.ts`): thẻ media giữ phần ≤ 1 — nên MỌI phép
   * ④…⑧ dưới đây KHÔNG đổi một con số — còn phần dư đi qua `GainNode`
   * (`services/khuechDaiService.ts`). Phép ⑨ soi đúng chỗ ấy: `docKhuechDai` là mức DƯ mà player
   * đã YÊU CẦU cho thẻ, đọc được cả trong jsdom (nơi không có `AudioContext` nào).
   *
   * Nửa NGHE THẬT — bốn mức 50/100/150/200 % ghi ra file rồi đo bằng `ebur128`, đối chiếu với
   * file xuất — nằm ở `check:cut:amluong §5`; đây là mắt xích store → `applyMute` → hệ số.
   */
  console.log('\n─── §13 · âm lượng clip: thanh → store → `<video>.volume` → `volume=` của ffmpeg (FC-04)');
  {
    const { resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');
    const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');

    /* ① + ② ĐƯỜNG XUẤT — con số của inspector đi thẳng vào mắt lọc `volume=`. */
    const argvCua = (amLuong: number | null) => {
      const seg = clipMau({ id: 'sv', startTime: 0, endTime: 10, timelineStart: 0, amLuong } as never);
      const { addIns } = resolveClipAddIns(seg, null);
      return buildCutArgs({
        inputPath: '/tmp/nguon-V.mp4',
        outputPath: '/tmp/ra.mp4',
        start: seg.startTime,
        end: seg.endTime,
        mode: 'copy',
        settings: { encoder: 'auto', quality: 20, overwrite: true },
        probe: probeCoTieng(60, 1000),
        addIns,
      }).join(' ');
    };
    check('§13① amLuong 0,3 ⇒ argv có mắt lọc `volume=0.3`', argvCua(0.3).includes('volume=0.3'), argvCua(0.3));
    check('§13② mức TĂNG 1,5 vẫn đi trọn vào file xuất (trần 1,0 chỉ là trần của thẻ media)',
      argvCua(1.5).includes('volume=1.5'), argvCua(1.5));
    check('§13③ về 100 % ⇒ KHÔNG mắt lọc volume nào (clip trở lại đường copy)', !argvCua(null).includes('volume='));

    /* ④…⑨ ĐƯỜNG ÁP — `<video>` thật trong jsdom. */
    const { win } = moMoiTruong();
    (globalThis as never as { HTMLMediaElement: unknown }).HTMLMediaElement = win.HTMLMediaElement;
    const proto = win.HTMLMediaElement.prototype;
    /* jsdom KHÔNG cài `volume` ghi được trên thẻ media — không có dòng này thì mọi phép dưới đây
       đọc `undefined` và một gate «xanh» sẽ chẳng chứng minh gì. Cùng khuôn §10. */
    const soVol = new WeakMap<object, number>();
    Object.defineProperty(proto, 'volume', {
      configurable: true,
      get(this: object) { return soVol.get(this) ?? 1; },
      set(this: object, x: number) { soVol.set(this, x); },
    });
    proto.play = function () { return Promise.resolve(); };
    proto.pause = function () {};
    proto.load = function () {};

    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { useStore } = await import('../../src/cut/store/useStore');
    const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');

    const NG = { path: '/tmp/nguon-V.mp4', name: 'nguon-V.mp4', sizeBytes: 30_000_000 };
    const st = useStore.getState();
    st.clearAll();
    st.setSourceRef(NG);
    st.setProbe(probeCoTieng(60, 30_000_000));
    st.setVideoSource('blob:http://localhost/V', NG.name, 60);
    useStore.setState({
      segments: [
        clipMau({ id: 'v1', startTime: 0, endTime: 10, timelineStart: 0, tag: 'V1' }),
        clipMau({ id: 'v2', startTime: 10, endTime: 20, timelineStart: 10, tag: 'V2' }),
      ] as never,
      musicTracks: [],
      currentTime: 5,
    });

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    const khung = () => host.querySelector('video[data-video-role="active"]') as HTMLVideoElement | null;
    const vol = () => khung()?.volume;
    check('§13④ dàn cảnh: có `<video>` vai active, chưa chỉnh gì ⇒ volume = 1', vol() === 1, `volume=${vol()}`);

    /* ĐÂY LÀ PHÉP MÀ BẢN 2.3 TRƯỢT. */
    await act(async () => { useStore.getState().setSegmentAudio('v1', { amLuong: 0.3 }); });
    check('§13⑤ đặt âm lượng clip dưới thước 30 % ⇒ `<video>.volume` = 0,3 NGAY (nguyên văn FC-04)',
      Math.abs((vol() ?? 1) - 0.3) < 1e-9, `volume=${vol()}`);

    await act(async () => { useStore.getState().setCurrentTime(15); });
    check('§13⑥ thước sang clip CHƯA chỉnh ⇒ volume về 1 (chỉ đối tượng được chỉnh đổi)',
      vol() === 1, `volume=${vol()}`);
    await act(async () => { useStore.getState().setCurrentTime(5); });
    check('§13⑦ quay lại clip đã chỉnh ⇒ 0,3 trở lại (đổi lựa chọn rồi chọn lại)',
      Math.abs((vol() ?? 1) - 0.3) < 1e-9, `volume=${vol()}`);

    await act(async () => { useStore.getState().setSegmentAudio('v1', { amLuong: 0 }); });
    check('§13⑧ kéo về 0 ⇒ volume 0 VÀ thẻ câm hẳn', vol() === 0 && khung()?.muted === true,
      `volume=${vol()} muted=${khung()?.muted}`);

    /* ⑨ — PHÉP MÀ BẢN 2.7 TRƯỢT. Trước vòng 6, 150 % chỉ ghi `volume=1` và không có ô nào khác
       để nhìn vào; nay phần DƯ phải hiện ra ở `docKhuechDai`, nếu không thì khung xem lại nghe
       y hệt 100 %. Đối chứng đỏ đã chạy: bỏ lời gọi `datKhuechDai` trong `applyMute` ⇒ **2 đỏ**
       ở ⑨b/⑨c (⑨ vẫn xanh — đúng thế: thẻ media ghi 1,0 ở CẢ HAI bản, và đó là lý do phép cũ
       một mình không bao giờ bắt được bệnh này), mọi phép khác xanh nguyên. */
    const { docKhuechDai } = await import('../../src/cut/services/khuechDaiService');
    await act(async () => { useStore.getState().setSegmentAudio('v1', { amLuong: 0.3 }); });
    check('§13⑨₀ mức 30 % ⇒ hệ số dư ĐÚNG BẰNG 1 (không đường Web Audio nào được mở)',
      docKhuechDai(khung() as HTMLMediaElement) === 1, `boost=${docKhuechDai(khung() as HTMLMediaElement)}`);
    await act(async () => { useStore.getState().setSegmentAudio('v1', { amLuong: 1.5 }); });
    check('§13⑨ mức tăng 150 % ⇒ thẻ media giữ trần 1,0 (luật cũ không đổi)',
      vol() === 1, `volume=${vol()}`);
    check('§13⑨b … và phần DƯ 1,5 đi sang tầng khuếch đại (file xuất cũng 1,5 — phép ②)',
      Math.abs(docKhuechDai(khung() as HTMLMediaElement) - 1.5) < 1e-9,
      `boost=${docKhuechDai(khung() as HTMLMediaElement)}`);
    await act(async () => { useStore.getState().setSegmentAudio('v1', { amLuong: 2 }); });
    check('§13⑨c đỉnh thanh trượt 200 % ⇒ dư 2,0 (thang 0…200 của inspector đi trọn tới tiếng)',
      Math.abs(docKhuechDai(khung() as HTMLMediaElement) - 2) < 1e-9,
      `boost=${docKhuechDai(khung() as HTMLMediaElement)}`);
    /* ⑨d — KHE DỰ PHÒNG KHÔNG ĐƯỢC MANG SẴN HỆ SỐ. FC-09 dựng hai thẻ `<video>` và hoán đổi khe
       khi đổi nguồn giữa chừng; một khe rỗi đã cầm sẵn boost 2,0 là một cú giật tiếng đúng tại
       mối nối — cùng hạng lỗi với «tiếng cũ lọt sang clip mới» mà `slotMuted` sinh ra để chặn. */
    const theRoi = ([...host.querySelectorAll('video')] as HTMLMediaElement[])
      .filter((v) => (v as unknown as Element).getAttribute('data-video-role') !== 'active');
    check('§13⑨d khe DỰ PHÒNG (đổi nguồn giữa chừng) giữ hệ số 1, không cầm sẵn mức khuếch đại',
      theRoi.length > 0 && theRoi.every((v) => docKhuechDai(v) === 1),
      `${theRoi.length} khe rỗi: ${theRoi.map((v) => docKhuechDai(v)).join(',')}`);

    await act(async () => { useStore.getState().setSegmentAudio('v1', { amLuong: null }); });
    check('§13⑩ về mặc định ⇒ volume 1 và thẻ hết câm', vol() === 1 && khung()?.muted === false,
      `volume=${vol()} muted=${khung()?.muted}`);

    root.unmount();
    host.remove();
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §14 · THƯỚC ĐỨNG THÌ NHẠC ĐỨNG — KHÔNG TỰ LẶP (FC-02, vòng 4, 06/09)
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * NGUYÊN VĂN ĐẠI CA: «Add một file music bên ngoài và phát cùng video. Khi video đứng ở điểm
   * nối như FC-01, nhạc vẫn chạy thêm ước chừng 1–2 giây, rồi LẶP LIÊN TỤC đoạn nhạc quanh vị
   * trí đó.» Hai vế ấy là MỘT cỗ máy, và nó nằm trong `AudioBed`: thước đứng ⇒ `wanted` đứng ⇒
   * `drift` lớn dần ⇒ qua `AUDIO_RESYNC_SEC` (2 s) cầu chì nắn `element.currentTime = wanted`,
   * tức TUA VỀ chỗ cũ; rồi lại chạy 2 s, lại tua về. Cầu chì chống-băm-tiếng thành máy phát vòng.
   *
   * PHÉP NGHỊCH ĐÃ CHẠY THẬT (06/09, `scripts/cut/_repro-nhac.ts` lúc dựng mũi): đặt
   * `DONG_HO_DUNG_MS = 1e9` (tức bỏ cửa này) ⇒ bed chạy quá tối đa 1,83 s và TUA NGƯỢC 3 lần
   * trong 7 giây — đúng chu kỳ ~2 s Đại ca nghe thấy. Có cửa: quá tối đa 1,22 s, 0 vòng lặp.
   *
   * ĐỒNG HỒ HÌNH ĐỨNG MÀ `paused` VẪN FALSE là ca THẬT, không phải ca dựng cho dễ: chính file
   * `VideoPlayer.tsx` đã ghi số đo WKWebView «…rồi ĐỒNG HỒ ĐỨNG YÊN Ở 12,000 THÊM ~300 ms nữa
   * mới nhích» sau khi `playing` đã bắn. Ở đây kéo dài khoảnh khắc ấy ra để đo hệ quả.
   *
   * §2.1 BẤT KHẢ XÂM PHẠM: phép này KHÔNG đụng luật câm/mở tiếng, không đổi `mocNhac`, không
   * nới một cầu chì `AUDIO_*` nào — nó chỉ đòi bed đừng chạy khi không có thước nào chạy.
   */
  console.log('\n─── §14 · thước đứng ⇒ nhạc đứng, không tự lặp (FC-02)');
  {
    const { win } = moMoiTruong();
    (globalThis as any).HTMLMediaElement = win.HTMLMediaElement;
    const proto = win.HTMLMediaElement.prototype;
    const so = new WeakMap<object, { ct: number; paused: boolean; vol: number; t0: number; ket: boolean }>();
    const S = (el: object) => {
      let v = so.get(el);
      if (!v) { v = { ct: 0, paused: true, vol: 1, t0: 0, ket: false }; so.set(el, v); }
      return v;
    };
    Object.defineProperty(proto, 'currentTime', {
      configurable: true,
      get(this: object) { const v = S(this); return v.paused || v.ket ? v.ct : v.ct + (performance.now() - v.t0) / 1000; },
      set(this: object, x: number) { const v = S(this); if (v.ket) return; v.ct = x; v.t0 = performance.now(); },
    });
    Object.defineProperty(proto, 'paused', { configurable: true, get(this: object) { return S(this).paused; } });
    Object.defineProperty(proto, 'volume', {
      configurable: true,
      get(this: object) { return S(this).vol; },
      set(this: object, x: number) { S(this).vol = x; },
    });
    proto.play = function (this: object) { const v = S(this); if (v.paused) { v.paused = false; v.t0 = performance.now(); } return Promise.resolve(); };
    proto.pause = function (this: object) { const v = S(this); if (!v.paused) { v.ct += (performance.now() - v.t0) / 1000; v.paused = true; } };
    proto.load = function () {};

    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { useStore } = await import('../../src/cut/store/useStore');
    const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');

    const NG = { path: '/tmp/nguon-E.mp4', name: 'nguon-E.mp4', sizeBytes: 30_000_000 };
    const st = useStore.getState();
    st.clearAll();
    st.setSourceRef(NG);
    st.setProbe(probeCoTieng(120, 30_000_000));
    st.setVideoSource('blob:http://localhost/E', NG.name, 120);
    useStore.setState({
      segments: [clipMau({ id: 'ce', startTime: 0, endTime: 120, timelineStart: 0, tag: 'CE' })] as never,
      musicTracks: [], currentTime: 0,
    });
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    // NHẠC NGOÀI, dài hơn hình — đúng dàn cảnh FC-02.
    await act(async () => {
      useStore.getState().addMusicTrack({
        id: 'nhac-fc02', title: 'nhac.mp3', audioUrl: 'blob:http://localhost/nhac',
        startTime: 0, duration: 300, volume: 1, isMuted: false, sourceOffsetSec: 0, sourceDurationSec: 300,
      } as never);
    });
    const bedEl = () => host.querySelector('audio') as unknown as { currentTime: number; paused: boolean };
    const vid = () => host.querySelector('video[data-video-role="active"]') as unknown as HTMLVideoElement;
    const nghi = async (ms: number) => { await act(async () => { await new Promise((r) => win.setTimeout(r, ms)); }); };
    check('§14 dàn cảnh: có <audio> của nhạc ngoài', Boolean(bedEl()));

    await act(async () => {
      vid().currentTime = 10;
      useStore.getState().setCurrentTime(10);
      useStore.getState().setIsPlaying(true);
    });
    vid().play();
    await nghi(700);
    check('§14a đang phát bình thường: bed chạy (paused=false)', bedEl().paused === false);

    // ĐỒNG HỒ HÌNH KẾT — `paused` vẫn false, `isPlaying` vẫn bật: đúng trạng thái FC-01 để lại.
    const dungTai = vid().currentTime;
    S(vid() as unknown as object).ct = dungTai;
    S(vid() as unknown as object).ket = true;
    await act(async () => { useStore.getState().setCurrentTime(dungTai); });

    let quaToiDa = 0; let soLanTua = 0; let truoc = bedEl().currentTime;
    for (let i = 0; i < 20; i += 1) {
      await nghi(200);
      const ct = bedEl().currentTime;
      if (ct < truoc - 0.15) soLanTua += 1;
      truoc = ct;
      quaToiDa = Math.max(quaToiDa, ct - dungTai);
    }
    check(`§14b thước đứng ⇒ bed ĐỖ trong vòng 2 s (chạy quá tối đa ${quaToiDa.toFixed(2)} s)`,
      quaToiDa <= 2, `bed chạy quá ${quaToiDa.toFixed(2)} s — cầu chì DONG_HO_DUNG_MS không nhận`);
    check(`§14c KHÔNG có vòng lặp: 0 lần tua ngược sau khi đã đỗ (đo ${soLanTua})`,
      soLanTua <= 1, `${soLanTua} lần tua ngược — đúng vòng lặp Đại ca nghe thấy`);
    check('§14d bed đứng hẳn, không tự chạy tiếp', bedEl().paused === true, 'bed vẫn chạy');
    check('§14e nhạc đỗ ĐÚNG chỗ thước đang đứng (sẵn sàng chạy tiếp, không phải tua về đầu)',
      Math.abs(bedEl().currentTime - dungTai) < 0.3, `bed ${bedEl().currentTime} ≠ thước ${dungTai}`);

    // Thước chạy lại ⇒ nhạc phải theo NGAY, không xếp hàng sau cổng thử-lại 1 giây.
    S(vid() as unknown as object).ket = false;
    (vid() as unknown as { play: () => void }).play();
    await nghi(300);
    check('§14f thước chạy lại ⇒ nhạc chạy lại ngay (≤ 300 ms)', bedEl().paused === false,
      'bed còn đứng sau khi thước đã chạy');

    await act(async () => { useStore.getState().setIsPlaying(false); });
    root.unmount();
    host.remove();
  }


  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §16 · NHỊP rAF ĐẾN TRỄ KHÔNG PHẢI LÀ MỘT CÚ SEEK (F19-01)
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * BỆNH: nhạc nền bị `pause()` rồi seek lại ~250–400 ms SAU một mối nối nguồn bình thường — 5/7
   * biên nhận bước H trên dự án 4K thật (`17-hieu-suat/cut-1.9-*.json`). Năm lượt hỏng có khoảng
   * hở main-thread 231–445 ms quanh mối nối, hai lượt sạch 129–145 ms: ranh giới nằm đúng ở con
   * số 0,2 của luật cũ `|wanted − lastWanted| > 0,2` — một KHOẢNG CÁCH giữa hai nhịp rAF, không
   * hỏi hai nhịp cách nhau bao lâu, và đo bằng giây FILE (dải 2×/4× «nhảy» sớm gấp 2/4 lần).
   *
   * VÌ SAO ĐỒNG HỒ ẢO. Mọi phép bed khác của file này chạy trên giờ thật của jsdom, và chính §15
   * ghi rằng jsdom «có lúc khựng vài trăm ms» — tức một phép «không được pause khi nhịp trễ» đo
   * trên giờ thật sẽ vừa đỏ oan vừa xanh oan. Ở đây `performance.now()`, `requestAnimationFrame`
   * và đồng hồ của thẻ media đều đi theo MỘT biến `T` do phép thử cầm: một nhịp trễ 300 ms là
   * đúng một lần `T += 300`, lặp lại y hệt mọi lần chạy. Mã production KHÔNG đổi một dòng để
   * phục vụ việc này — nó vẫn gọi `performance.now()` và `requestAnimationFrame` trần.
   *
   * ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (18/09): trả hai dòng luật về bản cũ (khoảng cách cứng 0,2 giữa
   * hai nhịp + «lần cuối thước đổi > 150 ms») ⇒ ĐỎ: §16b·c·d·e·f·g₃·j·l′·l″·m; các phép còn lại —
   * dàn cảnh a·a′·l và các hành vi cũ PHẢI GIỮ f′·g₁·g₂·g₄·h·i·i′·k·k′·m′ — vẫn xanh: phép đo đúng cái
   * dây, không đỏ vì dàn cảnh sập.
   *
   * PHẢI ĐỨNG TRƯỚC §15 (xem chú thích cuối khối ấy) và trả lại `performance.now` khi xong.
   */
  console.log('\n─── §16 · nhịp rAF trễ ≠ seek: nhạc không bị ngắt sau mối nối (F19-01 / N78)');
  {
    const { win } = moMoiTruong();
    (globalThis as any).HTMLMediaElement = win.HTMLMediaElement;

    /* ĐỒNG HỒ ẢO — khởi từ giờ thật để không ai trong tiến trình thấy thời gian đi lùi. */
    const perf = globalThis.performance;
    const gocNow = perf.now.bind(perf);
    let T = gocNow();
    Object.defineProperty(perf, 'now', { configurable: true, writable: true, value: () => T });
    const hangRaf = new Map<number, (t: number) => void>();
    let soRaf = 0;
    const rafAo = (cb: (t: number) => void): number => { soRaf += 1; hangRaf.set(soRaf, cb); return soRaf; };
    const cafAo = (id: number): void => { hangRaf.delete(id); };
    for (const noi of [globalThis as any, win]) {
      noi.requestAnimationFrame = rafAo;
      noi.cancelAnimationFrame = cafAo;
    }

    try {
      const proto = win.HTMLMediaElement.prototype;
      type TheAo = { ct: number; paused: boolean; vol: number; t0: number; ket: boolean; rate: number; soPause: number; soSeek: number };
      const so = new WeakMap<object, TheAo>();
      const S = (el: object): TheAo => {
        let v = so.get(el);
        if (!v) { v = { ct: 0, paused: true, vol: 1, t0: 0, ket: false, rate: 1, soPause: 0, soSeek: 0 }; so.set(el, v); }
        return v;
      };
      /** Đồng hồ thẻ: giờ ẢO × `playbackRate` — phần `× rate` là thứ các bộ giả lập §10–§15 không có. */
      const doc = (v: TheAo): number => (v.paused || v.ket ? v.ct : v.ct + ((performance.now() - v.t0) / 1000) * v.rate);
      Object.defineProperty(proto, 'currentTime', {
        configurable: true,
        get(this: object) { return doc(S(this)); },
        set(this: object, x: number) { const v = S(this); v.ct = x; v.t0 = performance.now(); v.soSeek += 1; },
      });
      Object.defineProperty(proto, 'playbackRate', {
        configurable: true,
        get(this: object) { return S(this).rate; },
        set(this: object, x: number) { const v = S(this); v.ct = doc(v); v.t0 = performance.now(); v.rate = x; },
      });
      Object.defineProperty(proto, 'paused', { configurable: true, get(this: object) { return S(this).paused; } });
      Object.defineProperty(proto, 'volume', {
        configurable: true,
        get(this: object) { return S(this).vol; },
        set(this: object, x: number) { S(this).vol = x; },
      });
      proto.play = function (this: object) { const v = S(this); if (v.paused) { v.paused = false; v.t0 = performance.now(); } return Promise.resolve(); };
      proto.pause = function (this: object) { const v = S(this); if (!v.paused) { v.ct = doc(v); v.paused = true; v.soPause += 1; } };
      proto.load = function () {};

      const React = await import('react');
      const { act } = React;
      const { createRoot } = await import('react-dom/client');
      const { useStore } = await import('../../src/cut/store/useStore');
      const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');

      const NG = { path: '/tmp/nguon-N78.mp4', name: 'nguon-N78.mp4', sizeBytes: 30_000_000 };
      const st = useStore.getState();
      st.clearAll();
      st.setSourceRef(NG);
      st.setProbe(probeCoTieng(120, 30_000_000));
      st.setVideoSource('blob:http://localhost/N78', NG.name, 120);
      useStore.setState({
        segments: [clipMau({ id: 'c78', startTime: 0, endTime: 120, timelineStart: 0, tag: 'C78' })] as never,
        musicTracks: [], currentTime: 0,
      });
      const host = win.document.createElement('div');
      win.document.body.appendChild(host);
      const root = createRoot(host);
      await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
      /* BỐN DẢI: nhạc ngoài 1× dài hơn hình (dàn cảnh §16 + máy đuôi), hai dải MANG TỐC ĐỘ 2× / 4×
         (dải tách từ clip đổi tốc độ), và một dải 4× nằm vắt qua đuôi hình cho pha máy đuôi. */
      const DAI = [
        { id: 'n78-1x', rate: 1, startTime: 0, duration: 300 },
        { id: 'n78-2x', rate: 2, startTime: 0, duration: 100 },
        { id: 'n78-4x', rate: 4, startTime: 0, duration: 100 },
        { id: 'n78-4x-duoi', rate: 4, startTime: 110, duration: 60 },
      ] as const;
      await act(async () => {
        for (const d of DAI) {
          useStore.getState().addMusicTrack({
            id: d.id, title: `${d.id}.m4a`, audioUrl: `blob:http://localhost/${d.id}`,
            startTime: d.startTime, duration: d.duration, volume: 1, isMuted: false,
            sourceOffsetSec: 0, sourceDurationSec: 1200,
            ...(d.rate === 1 ? {} : { tocDo: { rate: d.rate, giuCaoDo: true } }),
          } as never);
        }
      });

      const theAudio = (): HTMLAudioElement[] => Array.from(host.querySelectorAll('audio'));
      const bed = (id: string): HTMLAudioElement => {
        const i = useStore.getState().musicTracks.findIndex((t) => t.id === id);
        return theAudio()[i];
      };
      const vid = () => host.querySelector('video[data-video-role="active"]') as unknown as HTMLVideoElement;
      /* THẺ HÌNH ĐÃ CÓ KHUNG, như app thật trước cú bấm phát. Bộ giả lập không khai `readyState` (0), nên
         thiếu hai dòng này VideoPlayer coi khung đầu chưa tới và MỒI LẠI theo GIỜ THẬT (`FIRST_FRAME_RETRY_MS`:
         hình nhích +0,25 s rồi +0,75 s ở 1,5 s và 3 s sau mount) — hai cú seek rơi vào một điểm bất kỳ của
         đồng hồ ảo tuỳ máy nhanh hay chậm. Đo 24/09: 6/6 lượt song song đỏ ở §16f/g/h/j, lượt nào cũng có
         đúng hai cú seek hình lạ tại giờ thật +1,5 s và +3,0 s. */
      Object.defineProperty(vid(), 'readyState', { configurable: true, get: () => 4 });
      await act(async () => { vid().dispatchEvent(new win.Event('loadeddata')); });

      /* Mẫu cuối cùng của cửa đo `__skyDoBed` cho từng dải — `drift` (giây FILE) và `lead` thật. */
      type Mau = { trackId: string; drift: number; lead: number; paused: boolean };
      const mauCuoi = new Map<string, Mau>();
      (globalThis as never as { __skyDoBed?: (m: Mau) => void }).__skyDoBed = (m) => { mauCuoi.set(m.trackId, m); };

      /** MỘT NHỊP: giờ ảo nhảy `ms`, mọi callback rAF đang chờ chạy đúng một lần, rồi (như rVFC
       *  trong WKWebView) thẻ hình đăng playhead qua `timeupdate` ở nhịp ~66 ms. */
      let dangNhip = true;
      let lucDang = T;
      const nhip = async (ms: number) => {
        await act(async () => {
          T += ms;
          const lo = [...hangRaf.values()];
          hangRaf.clear();
          for (const cb of lo) cb(T);
          if (dangNhip && T - lucDang >= 60) {
            lucDang = T;
            vid()?.dispatchEvent(new win.Event('timeupdate'));
          }
        });
      };
      const chay = async (tongMs: number, buoc = 16) => { for (let da = 0; da < tongMs; da += buoc) await nhip(buoc); };
      const dem = () => new Map<string, { p: number; s: number }>(DAI.map((d) => [d.id, { p: S(bed(d.id)).soPause, s: S(bed(d.id)).soSeek }]));
      const hieu = (truoc: ReturnType<typeof dem>, id: string) => {
        const a = truoc.get(id)!; const v = S(bed(id));
        return { p: v.soPause - a.p, s: v.soSeek - a.s };
      };
      const BA = ['n78-1x', 'n78-2x', 'n78-4x'] as const;
      const rateCua = (id: string) => DAI.find((d) => d.id === id)!.rate;
      /** Dải có nằm ĐÚNG chỗ không: |lệch ÷ rate − lead| (giây đồng hồ) — cùng phép nhánh `paused` dùng. */
      const lechDongHo = (id: string) => {
        const m = mauCuoi.get(id);
        return m ? Math.abs(m.drift / rateCua(id) - m.lead) : Number.NaN;
      };
      const taSach = (truoc: ReturnType<typeof dem>, ids: readonly string[]) =>
        ids.map((id) => { const h = hieu(truoc, id); return `${id}: pause+${h.p} seek+${h.s} paused=${bed(id).paused}`; }).join(' · ');
      const sach = (truoc: ReturnType<typeof dem>, ids: readonly string[]) =>
        ids.every((id) => { const h = hieu(truoc, id); return h.p === 0 && h.s === 0 && bed(id).paused === false; });

      await act(async () => {
        vid().currentTime = 10;
        useStore.getState().setCurrentTime(10);
        useStore.getState().setIsPlaying(true);
      });
      (vid() as unknown as { play: () => void }).play();
      await chay(1500);
      check('§16a dàn cảnh: ba dải 1× · 2× · 4× đang chạy, dải vắt đuôi còn ngoài cửa sổ nghe',
        theAudio().length === 4 && BA.every((id) => bed(id).paused === false) && bed('n78-4x-duoi').paused === true,
        BA.map((id) => `${id} paused=${bed(id).paused}`).join(' · '));
      check('§16a′ dàn cảnh: thẻ 2× / 4× thật sự mang `playbackRate` (bộ giả lập nhân rate vào đồng hồ)',
        bed('n78-2x').playbackRate === 2 && bed('n78-4x').playbackRate === 4);

      // ── b · c: MỘT nhịp trễ 300 ms, hình và nhạc đều đi đúng giờ thật suốt quãng ấy ──────────
      let moc = dem();
      await nhip(300);
      await chay(200);
      check('§16b nhịp rAF trễ 300 ms, thước đi ĐÚNG giờ ⇒ dải 1× KHÔNG pause, KHÔNG seek (N78)',
        sach(moc, ['n78-1x']), taSach(moc, ['n78-1x']));
      check('§16c cùng nhịp ấy: dải 2× và 4× cũng không bị đụng (luật cũ đo bằng giây FILE: 0,6 s / 1,2 s)',
        sach(moc, ['n78-2x', 'n78-4x']), taSach(moc, ['n78-2x', 'n78-4x']));
      await chay(1200);

      // ── d: 250 ms — đầu dưới của dải đo được trên 4K (231–445 ms) ─────────────────────────────
      moc = dem();
      await nhip(250);
      await chay(200);
      check('§16d nhịp trễ 250 ms ⇒ cả ba dải không pause, không seek', sach(moc, BA), taSach(moc, BA));
      await chay(1200);

      // ── e: nửa thứ hai của bệnh — `vuaChayLai` giả ────────────────────────────────────────────
      /* Bed trễ 0,15 s sau hình (sai số spin-up thường trực của WKWebView, 0,1–0,2 s) và một nhịp
         trễ 180 ms: DƯỚI 0,2 nên luật «nhảy» cũ không nhận, TRÊN 150 ms nên luật «thước vừa chạy
         lại» cũ nhận ⇒ một cú seek lẻ trên bed ĐANG CHẠY (biên nhận nhip-1). Thước không hề đứng. */
      S(bed('n78-1x')).ct -= 0.15;
      moc = dem();
      await nhip(180);
      await chay(200);
      check('§16e bed trễ 0,15 s + nhịp trễ 180 ms (thước KHÔNG đứng) ⇒ không có cú seek lẻ nào trên bed đang chạy',
        sach(moc, ['n78-1x']), taSach(moc, ['n78-1x']));
      S(bed('n78-1x')).ct += 0.15;
      await chay(1200);

      // ── f · g: seek CÓ CHỦ Ý vẫn phải nắn — kể cả cú nhỏ mà luật cũ bỏ sót ─────────────────────
      const seekVa = async (delta: number): Promise<{ ok: boolean; ta: string; genTang: number }> => {
        const truoc = dem();
        const gen0 = useStore.getState().nhayGen;
        const dich = vid().currentTime + delta;
        await act(async () => { useStore.getState().setCurrentTime(dich); });
        await chay(400);
        const hinhToi = Math.abs(vid().currentTime - (dich + 0.4)) < 0.1;
        const ok = hinhToi && BA.every((id) => bed(id).paused === false && hieu(truoc, id).p === 1 && lechDongHo(id) <= 0.045);
        const ta = `hình ${vid().currentTime.toFixed(3)} (đích ${(dich + 0.4).toFixed(3)}) · ` +
          BA.map((id) => `${id}: pause+${hieu(truoc, id).p} lệch ${(lechDongHo(id) * 1000).toFixed(0)} ms paused=${bed(id).paused}`).join(' · ');
        const genTang = useStore.getState().nhayGen - gen0;
        await chay(1200);
        return { ok, ta, genTang };
      };
      const f = await seekVa(0.12);
      check('§16f seek TỚI 0,12 s khi đang phát ⇒ cả ba dải dừng-nắn-chạy đúng MỘT lần, lệch ≤ 45 ms (luật cũ: bỏ sót tới cầu chì 2 s)',
        f.ok, f.ta);
      check('§16f′ …và store đóng dấu đúng MỘT thế hệ cho cú seek ấy (các cú đăng của player không đóng dấu)',
        f.genTang === 1, `nhayGen +${f.genTang}`);
      const g1 = await seekVa(0.3);
      check('§16g₁ seek TỚI 0,3 s ⇒ nắn đúng một lần', g1.ok, g1.ta);
      const g2 = await seekVa(5);
      check('§16g₂ seek TỚI 5 s ⇒ nắn đúng một lần', g2.ok, g2.ta);
      const g3 = await seekVa(-0.12);
      check('§16g₃ seek LÙI 0,12 s ⇒ nắn đúng một lần (luật cũ: bỏ sót)', g3.ok, g3.ta);
      const g4 = await seekVa(-5);
      check('§16g₄ seek LÙI 5 s ⇒ nắn đúng một lần', g4.ok, g4.ta);

      // ── h: cú nhảy KHÔNG dấu (ai đó ghi thẳng store) vẫn là nhảy — đối chứng của vế «giờ thật» ─
      moc = dem();
      await act(async () => { useStore.setState({ currentTime: vid().currentTime + 1 }); });
      await chay(400);
      check('§16h thước nhảy tới 1 s KHÔNG có dấu `nhayGen` (setState thẳng) ⇒ vẫn dừng-nắn-chạy: giờ thật không giải thích được',
        BA.every((id) => bed(id).paused === false && hieu(moc, id).p === 1 && lechDongHo(id) <= 0.045),
        BA.map((id) => `${id}: pause+${hieu(moc, id).p} lệch ${(lechDongHo(id) * 1000).toFixed(0)} ms`).join(' · '));
      await chay(1200);

      // ── i: HỢP ĐỒNG `lienTuc` — player đăng playhead 15 lần/giây mà không đóng một dấu nào ─────
      const genI = useStore.getState().nhayGen;
      const tI = useStore.getState().currentTime;
      moc = dem();
      await chay(600);
      // Hình khựng THẬT 100 ms (dưới 150 ms, dưới 0,2 s) giữa lúc player vẫn đăng đều.
      S(vid() as unknown as object).ct = vid().currentTime;
      S(vid() as unknown as object).ket = true;
      await chay(100);
      S(vid() as unknown as object).t0 = T;
      S(vid() as unknown as object).ket = false;
      await chay(600);
      check('§16i player đăng playhead suốt 1,3 s (store đi ' + (useStore.getState().currentTime - tI).toFixed(2) + ' s) ⇒ `nhayGen` KHÔNG đổi',
        useStore.getState().nhayGen === genI && useStore.getState().currentTime - tI > 1,
        `nhayGen ${genI} → ${useStore.getState().nhayGen}`);
      check('§16i′ …nên một cú khựng hình 100 ms giữa các nhịp đăng ấy KHÔNG biến thành «seek nhỏ»: không pause, không seek',
        sach(moc, BA), taSach(moc, BA));

      // ── j: thước ĐỨNG rồi ĐI BÙ (đồng hồ thẻ mới nhận vai ở đúng chỗ giờ thật đã tới) ──────────
      moc = dem();
      S(vid() as unknown as object).ct = vid().currentTime;
      S(vid() as unknown as object).ket = true;
      await chay(304);
      S(vid() as unknown as object).ct += 0.304;
      S(vid() as unknown as object).t0 = T;
      S(vid() as unknown as object).ket = false;
      await chay(300);
      check('§16j thước đứng 0,3 s rồi đi bù đúng 0,3 s trong một nhịp ⇒ bed (vẫn chạy theo giờ thật) không bị đụng',
        sach(moc, BA), taSach(moc, BA));
      await chay(1200);

      // ── k: ĐỐI CHỨNG hành vi FC-02 phải GIỮ — thước đứng THẬT 0,4 s, lấy mẫu mỗi khung ─────────
      moc = dem();
      S(vid() as unknown as object).ct = vid().currentTime;
      S(vid() as unknown as object).ket = true;
      await chay(400);
      S(vid() as unknown as object).t0 = T;
      S(vid() as unknown as object).ket = false;
      await chay(300);
      {
        const h = hieu(moc, 'n78-1x');
        check('§16k thước ĐỨNG THẬT 0,4 s rồi chạy lại (không đi bù) ⇒ đúng MỘT cú nắn trên bed đang chạy, không pause (FC-02 giữ nguyên)',
          h.p === 0 && h.s === 1 && bed('n78-1x').paused === false && Math.abs((mauCuoi.get('n78-1x')?.drift ?? 9)) <= 0.045,
          `pause+${h.p} seek+${h.s} drift ${(mauCuoi.get('n78-1x')?.drift ?? NaN).toFixed(3)}`);
      }
      await chay(1200);

      // ── k′: khoản giờ thước MẤT ở cú đứng thật ấy KHÔNG được để dành làm vé cho một cú nhảy về sau ─
      moc = dem();
      await act(async () => { useStore.setState({ currentTime: vid().currentTime + 0.35 }); });
      await chay(400);
      check('§16k′ 1,5 s SAU cú đứng thật 0,4 s, thước nhảy tới 0,35 s không dấu ⇒ VẪN là nhảy (nợ giờ chỉ sống 0,5 s, không cộng dồn)',
        BA.every((id) => bed(id).paused === false && hieu(moc, id).p === 1 && lechDongHo(id) <= 0.045),
        BA.map((id) => `${id}: pause+${hieu(moc, id).p} lệch ${(lechDongHo(id) * 1000).toFixed(0)} ms`).join(' · '));
      await chay(1200);

      /* ── k″: cú đứng THẬT vừa được NẮN xong thì khoản nợ giờ của nó đã trả — không còn là vé ──
         Đây là lỗ mà review 18/09 tìm ra, và là ca §16k′ đo ở khoảng cách 1,5 s nên không thấy.
         Hình khựng thật 0,3 s (ca N72 ở mối nối 4K) ⇒ thước MẤT 0,3 s và nhánh 5 (`vuaChayLai`)
         nắn bed về đúng chỗ ngay tại nhịp chạy lại. Nợ giờ ấy ĐÃ ĐƯỢC THANH TOÁN bằng chính cú
         nắn. Nhưng nó vẫn nằm trong sổ tới 500 ms, nên một cú nhảy thật NGAY SAU ĐÓ — thước tự
         sang clip kế qua một KHE TRỐNG 0,4 s, `setCurrentTime(…, lienTuc)` nên không có dấu
         `nhayGen` — lọt qua dải 0,2 + 0,3 và không ai nắn. Vế thứ ba của `timelineNhay` cũng
         không cứu: `wanted` dịch ĐÚNG BẰNG thước nên hiệu ≈ 0. Kết quả: nhạc lệch 0,4 s tới tận
         cầu chì 2 giây. LUẬT CŨ (`|wanted − lastWanted| > 0,2`) bắt được ca này — nên bỏ sót nó
         là NỚI cửa, không phải sửa cửa. */
      moc = dem();
      S(vid() as unknown as object).ct = vid().currentTime;
      S(vid() as unknown as object).ket = true;
      await chay(300);
      S(vid() as unknown as object).t0 = T;
      S(vid() as unknown as object).ket = false;
      await chay(150);
      check('§16k″ đối chứng: cú đứng thật 0,3 s vẫn được nắn đúng một lần, không pause (FC-02)',
        BA.every((id) => hieu(moc, id).p === 0 && bed(id).paused === false) && hieu(moc, 'n78-1x').s === 1,
        taSach(moc, BA));
      moc = dem();
      // Thước tự sang clip kế qua khe trống 0,4 s: đúng cú ghi `LIEN_TUC` của `publishFromElement`
      // (nhánh `timeline === null` → `autoAdvanceDecision` → jump) ⇒ KHÔNG đóng dấu `nhayGen`.
      const genK2 = useStore.getState().nhayGen;
      await act(async () => { useStore.getState().setCurrentTime(vid().currentTime + 0.4, { lienTuc: true }); });
      await chay(400);
      check('§16k″ …rồi 150 ms sau, thước nhảy 0,4 s KHÔNG dấu (tự sang clip kế qua khe trống) ⇒ VẪN phải dừng-nắn-chạy đúng một lần',
        useStore.getState().nhayGen === genK2 &&
          BA.every((id) => bed(id).paused === false && hieu(moc, id).p === 1 && lechDongHo(id) <= 0.045),
        `nhayGen ${genK2} → ${useStore.getState().nhayGen} · ` +
          BA.map((id) => `${id}: pause+${hieu(moc, id).p} lệch ${(lechDongHo(id) * 1000).toFixed(0)} ms`).join(' · '));
      await chay(1200);

      /* ── k‴: TRẦN CỦA «GIỜ THƯỚC CÒN NỢ» — đo thẳng, vì soát chéo 18/09 đọc nó là 1,0 s ────────
         Soát chéo đọc hai ngăn `noThuoc` thành «mỗi ngăn trần 0,5 s ⇒ tín dụng tới 1,0 s ⇒ một cú
         nhảy thước thật, không dấu, bị nuốt và bed lệch mãi dưới cầu chì 2 giây». Trần nằm trên
         TỔNG hai ngăn (`Math.min(0,5 − truoc, …)`), nên số đúng là 0,5 — nhưng đọc mã không phải
         đo mã. Dàn cảnh đo: thước ĐỨNG 0,7 s (nợ chạm trần) rồi trong ĐÚNG MỘT nhịp đi 0,95 s —
         0,7 s là đi bù, 0,25 s là NHẢY THẬT — bằng cú ghi `lienTuc` nên KHÔNG có dấu `nhayGen`, và
         `vuaChayLai` không xoá sổ nợ (thước đi BÙ nhiều hơn quãng nó đứng).
         0,95 − 0,016 = 0,934 phải vượt dải «0,2 + tín dụng»: 0,7 với trần TỔNG 0,5 ⇒ BẮT ĐƯỢC.
         Điều phép này pin không chỉ là con số trần: tín dụng chỉ lớn bằng quãng thước THẬT SỰ nợ
         (nó cộng dồn `dWall − dNow`), nên thứ đem so với dải 0,2 là ĐÚNG sai lệch tích luỹ giữa
         bed và thước — phần nhảy THẬT vượt dải vẫn bị bắt dù sổ nợ có bao nhiêu. Đối chứng đã
         chạy 18/09: ép `noThuoc.nay = 1,0` (đúng cách đọc «hai ngăn × 0,5») ⇒ k‴ và k⁗ ĐỎ. */
      moc = dem();
      S(vid() as unknown as object).ct = vid().currentTime;
      S(vid() as unknown as object).ket = true;
      await chay(700);
      const genK3 = useStore.getState().nhayGen;
      S(vid() as unknown as object).ct += 0.95;
      S(vid() as unknown as object).t0 = T;
      S(vid() as unknown as object).ket = false;
      await chay(400);
      check('§16k‴ thước đứng 0,7 s rồi đi 0,95 s trong một nhịp (0,25 s là nhảy THẬT, không dấu) ⇒ VẪN dừng-nắn-chạy đúng một lần: tín dụng nợ giờ trần 0,5 s trên TỔNG, không 1,0 s',
        useStore.getState().nhayGen === genK3 &&
          BA.every((id) => bed(id).paused === false && hieu(moc, id).p === 1 && lechDongHo(id) <= 0.045),
        BA.map((id) => `${id}: pause+${hieu(moc, id).p} lệch ${(lechDongHo(id) * 1000).toFixed(0)} ms`).join(' · '));
      await chay(1200);

      /* ── k⁗: cạnh dưới của cùng câu hỏi — nợ NHỎ cũng không mua được một cú nhảy 0,25 s ───────
         Thước đứng 0,3 s rồi đi 0,55 s trong một nhịp (0,3 đi bù + 0,25 nhảy thật). Tín dụng lúc
         này đúng bằng quãng đứng, nên dải là 0,2 + 0,3 = 0,5 và phần đo được 0,534 vẫn vượt: cái
         mà tín dụng bù trừ là ĐÚNG phần thước nợ, không phải một khoản rộng hơn. */
      moc = dem();
      S(vid() as unknown as object).ct = vid().currentTime;
      S(vid() as unknown as object).ket = true;
      await chay(300);
      const genK4 = useStore.getState().nhayGen;
      S(vid() as unknown as object).ct += 0.55;
      S(vid() as unknown as object).t0 = T;
      S(vid() as unknown as object).ket = false;
      await chay(400);
      check('§16k⁗ thước đứng 0,3 s rồi đi 0,55 s trong một nhịp (0,25 s là nhảy thật) ⇒ vẫn bắt được',
        useStore.getState().nhayGen === genK4 &&
          BA.every((id) => bed(id).paused === false && hieu(moc, id).p === 1 && lechDongHo(id) <= 0.045),
        BA.map((id) => `${id}: pause+${hieu(moc, id).p} lệch ${(lechDongHo(id) * 1000).toFixed(0)} ms`).join(' · '));
      await chay(1200);

      /* ── n: MỐI NỐI HÌNH KHÔNG LIỀN GIỜ (P01, 24/09) ───────────────────────────────────────────────
         Bàn chớp/bíp Chrome: đồng hồ thẻ VÀO bắt đầu muộn/sớm vài chục ms ở mỗi mối nối, bed chạy theo giờ thật, không
         cú nắn nào bắt được cỡ ấy (đứng < 150 ms, lệch < 120 ms) ⇒ nhạc lệch CỘNG DỒN qua từng mối nối. Dàn: tách clip
         đang phát thành hai clip liền nhau, và đúng lúc hình sang clip sau thì đồng hồ hình ĐỨNG D ms rồi chạy tiếp
         (thẻ vào khởi phát muộn). Luật mới: sang clip mới + đồng hồ hình chạy qua đầu clip ⇒ lệch > 40 ms thì nắn đúng
         MỘT lần, không pause; ≤ 40 ms (và mối nối liền giờ) thì không đụng. */
      {
        const HANG: Array<[string, number, number]> = [['60 ms', 60, 1], ['20 ms', 20, 0], ['0 ms (đối chứng)', 0, 0]];
        for (const [i, [ten, D, mongSeek]] of HANG.entries()) {
          const P = Math.round((vid().currentTime + 0.4) * 1000) / 1000;
          await act(async () => {
            useStore.setState({ segments: [
              clipMau({ id: `c78n${i}a`, startTime: 0, endTime: P, timelineStart: 0, tag: 'C78a' }),
              clipMau({ id: `c78n${i}b`, startTime: P, endTime: 120, timelineStart: P, tag: 'C78b' }),
            ] as never });
          });
          await chay(160); // clip dưới thước đổi id vì dàn lại ⇒ lượt ấy tiêu hết TRƯỚC khi đo (liền giờ, không nắn)
          moc = dem();
          while (vid().currentTime < P) await nhip(8);
          S(vid() as unknown as object).ct = vid().currentTime;
          S(vid() as unknown as object).ket = true;
          if (D > 0) await chay(D, D);
          S(vid() as unknown as object).t0 = T;
          S(vid() as unknown as object).ket = false;
          await chay(300);
          check(`§16n mối nối hình đứng ${ten} rồi chạy ⇒ ${mongSeek ? 'nắn đúng MỘT lần, không pause, về ≤ 45 ms' : 'KHÔNG đụng bed'} (ba dải 1×·2×·4×)`,
            BA.every((id) => hieu(moc, id).p === 0 && hieu(moc, id).s === mongSeek && bed(id).paused === false
              && (mongSeek ? Math.abs((mauCuoi.get(id)?.drift ?? 9) / rateCua(id)) <= 0.045 : true)),
            BA.map((id) => `${id}: pause+${hieu(moc, id).p} seek+${hieu(moc, id).s} lệch ${(((mauCuoi.get(id)?.drift ?? NaN) / rateCua(id)) * 1000).toFixed(0)} ms`).join(' · '));
          await chay(1200);
        }
        await act(async () => {
          useStore.setState({ segments: [clipMau({ id: 'c78', startTime: 0, endTime: 120, timelineStart: 0, tag: 'C78' })] as never });
        });
        await chay(1200);
      }

      // ── l: MÁY ĐUÔI — thước là playhead store, đăng 66 ms một lần bởi MỘT CALLBACK KHÁC ────────
      await act(async () => { useStore.getState().setCurrentTime(118.6); });
      // 87 nhịp × 16 ms ⇒ hình ở 119,992: `ended` rơi đúng MỘT nhịp trước đuôi clip, không dựng thêm
      // một cú nhảy 0,1 s của riêng bàn đo vào đúng chỗ đang đo.
      await chay(1392);
      dangNhip = false;
      await act(async () => {
        vid().currentTime = 120;
        vid().dispatchEvent(new win.Event('ended'));
      });
      const vaoDuoi = { T, ct: new Map<string, number>(DAI.map((d) => [d.id, bed(d.id).currentTime])) };
      const DUOI = ['n78-1x', 'n78-4x-duoi'] as const;
      check('§16l dàn cảnh: hết hình ở 120, nhạc còn ⇒ vào máy đuôi, hai dải 1× và 4× đang chạy',
        useStore.getState().isPlaying === true && DUOI.every((id) => bed(id).paused === false),
        `isPlaying=${useStore.getState().isPlaying} · ` + DUOI.map((id) => `${id} paused=${bed(id).paused}`).join(' · '));
      moc = dem();
      await chay(800);
      const tDuoi = useStore.getState().currentTime;
      check(`§16l′ máy đuôi đăng 66 ms một lần (dải 4× = 0,264 s FILE mỗi nhịp đăng) ⇒ không dải nào bị pause/seek (playhead ${tDuoi.toFixed(2)})`,
        tDuoi > 120.5 && sach(moc, DUOI), taSach(moc, DUOI));
      moc = dem();
      await nhip(300);
      await chay(300);
      check('§16l″ nhịp trễ 300 ms TRONG đuôi (vòng bed chạy TRƯỚC callback đăng playhead ⇒ thước đến trễ một nhịp) ⇒ vẫn không pause/seek',
        sach(moc, DUOI), taSach(moc, DUOI));

      // ── m: phép đo KHÔNG qua bộ đếm — tiếng có LIỀN không, và có còn nằm đúng chỗ thước không ──
      /* Bộ đếm pause/seek ở trên trả lời «có ai đụng vào thẻ không»; phép này trả lời thẳng câu của
         Boss: suốt pha đuôi (1,4 s, gồm một nhịp trễ 300 ms) thẻ có phát LIỀN MẠCH không — tức đồng
         hồ thẻ đi đúng bằng giờ đã trôi × tốc độ, không hụt một mili-giây nào cho pause/seek. */
      const troi = (T - vaoDuoi.T) / 1000;
      const hut = DUOI.map((id) => Math.abs((bed(id).currentTime - vaoDuoi.ct.get(id)!) / rateCua(id) - troi));
      check(`§16m suốt ${troi.toFixed(2)} s của pha đuôi, hai dải phát LIỀN MẠCH: đồng hồ thẻ đi đúng bằng giờ trôi × tốc độ (hụt ≤ 1 ms)`,
        hut.every((h) => h <= 1e-3), DUOI.map((id, i) => `${id}: hụt ${(hut[i] * 1000).toFixed(1)} ms`).join(' · '));
      /* …và vẫn nằm đúng chỗ thước. Trong đuôi thước là playhead store, đăng 66 ms một lần (ở nhịp
         16 ms của bàn đo là 80 ms) ⇒ dung sai = một nhịp đăng + `AUDIO_SETTLE_SEC`. */
      const lechThuoc = Math.abs(bed('n78-1x').currentTime - useStore.getState().currentTime);
      check(`§16m′ dải 1× vẫn nằm đúng chỗ thước đuôi (lệch ${(lechThuoc * 1000).toFixed(0)} ms ≤ một nhịp đăng 80 ms + 45 ms)`,
        lechThuoc <= 0.125, `bed ${bed('n78-1x').currentTime.toFixed(3)} · thước ${useStore.getState().currentTime.toFixed(3)}`);

      await act(async () => { useStore.getState().setIsPlaying(false); });
      delete (globalThis as never as { __skyDoBed?: unknown }).__skyDoBed;
      root.unmount();
      host.remove();
    } finally {
      /* Trả đồng hồ thật, nhưng KHÔNG cho thời gian đi lùi: pha ảo chạy ~25 s «giờ» trong vài giây
         thật, nên từ đây `performance.now()` = giờ thật + khoản lệch ấy. §15 chỉ dùng HIỆU. */
      const lech = T - gocNow();
      Object.defineProperty(perf, 'now', {
        configurable: true, writable: true,
        value: lech > 0 ? () => gocNow() + lech : gocNow,
      });
      delete (globalThis as never as { __skyDoBed?: unknown }).__skyDoBed;
    }
  }


  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §15 · SPIN-UP CỦA `<audio>`: BỘ HỌC `lead` PHẢI BÙ HẾT, KHÔNG BÙ MỘT PHẦN BA
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * NGUYÊN VĂN SỔ NỢ: «bed lệch đều ~0,22 s do spin-up `<audio>` WKWebView». Cơ chế bù
   * `AUDIO_START_LEAD_*` CÓ TỒN TẠI từ 31/08, và bốn ngày liền không ai nhận ra là nó chết:
   * `check:cut:bed:app` chỉ hỏi «bed có lạc quá 0,6 s không», nên −0,22 s xanh trọn vẹn.
   *
   * ĐO ĐƯỢC 08/09 trên `.app` 2.9 (mã TRƯỚC bản sửa), bốn pha liên tiếp CÙNG một phiên:
   * lệch trung vị −0,224 · −0,209 · −0,227 · −0,225 s, và `lead` học được +0,000 · +0,086 ·
   * +0,065 — hội tụ về ~1/3 quãng đường rồi ngồi đó, thậm chí ĐI LÙI.
   *
   * VÌ SAO MỘT MẪU ĐƠN ĐỌC RA SỐ NHỎ HƠN SỰ THẬT. Chính `AUDIO_SETTLE_AFTER_MS` đã ghi số đo ấy
   * từ 31/08 mà chưa ai đọc tới cùng: «đo quá sớm thì residual ra 20-30 ms; một phần tư giây sau
   * thì nó ra 41-105 ms». Sai số KHÔNG nhảy một phát lên giá trị cuối — nó ĐI LÊN THEO DỐC, vì
   * bộ giải mã bắt đầu nhả mẫu chậm rồi mới vào nhịp. Một mẫu đơn bấm giữa dốc đọc được đúng
   * cái phần dốc đã đi, và điểm bất động của bộ học thành «drift TẠI MỐC ẤY = 0» thay vì
   * «drift THẬT = 0». Bản sửa gom cả một cửa sổ 800 ms rồi lấy TRUNG VỊ — xem
   * `AUDIO_SETTLE_WINDOW_MS` bên `VideoPlayer.tsx`.
   *
   * BỘ GIẢ LẬP DỰNG ĐÚNG CÁI DỐC ẤY, và chỉ dựng cái ấy: thẻ `<audio>` sau `play()` chạy chậm
   * lại rồi vào nhịp 1,00×, để lại một khoản hụt cố định `TRE` giây sau `DOC` ms. `<video>` chạy
   * SẠCH (`tre = 0`) — nó là gốc toạ độ, hai đồng hồ cùng cong thì không còn gì để đo.
   *
   * CON SỐ CỦA MÔ HÌNH TO HƠN ĐỜI THẬT, CỐ Ý VÀ NÓI RÕ: `TRE = 0,40 s` / `DOC = 500 ms` thay
   * cho 0,22 s / ~640 ms đo được trên `.app`. jsdom không phải WKWebView và không ai nên giả vờ
   * nó là; thứ phép này canh là CƠ CHẾ — «một mẫu đơn tại +250 ms có điểm bất động riêng của
   * nó, thấp hơn hẳn sự thật» — nên hai hành vi phải cách nhau xa hơn nhiễu rAF (±16 ms) và xa
   * hơn mấy cú khựng của jsdom thì vạch đỏ mới là vạch đỏ thật.
   *
   * ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (08/09, trên chính máy này): trả khối học về bản MỘT MẪU ⇒ §15c
   * và §15d ĐỎ, §15a/§15b/§15e/§15f vẫn xanh — tức phép đo đúng CÁI DÂY, không đỏ vì dàn cảnh
   * sập. Số đo hai bên, sáu lượt khởi động, cùng một bộ giả lập:
   *   · bản MỘT MẪU:  lead 0,172 → 0,227 → 0,233 → 0,235 → 0,238 → 0,246  ·  |lệch| còn 0,162 s
   *   · bản CỬA SỔ:   lead 0,200 → 0,200 → 0,300 → 0,350 → 0,375 → 0,388  ·  |lệch| còn 0,050 s
   * Đọc cột `lead` là thấy nguyên hình dạng của bệnh: bản một-mẫu ĐỨNG LẠI sau lượt thứ hai
   * (0,227 → 0,246 trong bốn lượt) vì nó đã tới điểm bất động của chính nó, đúng như `lead` trên
   * `.app` đứng ở 0,065–0,086 trong khi sự thật là 0,22.
   *
   * §2.1 BẤT KHẢ XÂM PHẠM: không đụng luật câm/mở tiếng, không đổi `mocNhac`, không nới một
   * cầu chì `AUDIO_*` nào. §15e là cầu chì hướng NGƯỢC: bù quá tay ⇒ bed chạy TRƯỚC hình, mà
   * tai người nhạy với tiếng đi trước hơn tiếng đi sau.
   *
   * PHẢI ĐỨNG CUỐI FILE: `mocLeadPhien` của `VideoPlayer.tsx` là biến MODULE (cố ý — xem chú
   * thích ở đó), nên phép này để lại một `lead` ~0,38 s cho mọi bed dựng sau nó trong CÙNG tiến
   * trình. Thêm §16 thì thêm TRƯỚC khối này.
   */
  console.log('\n─── §15 · spin-up <audio>: bộ học `lead` phải bù HẾT, không một phần ba (N3)');
  {
    /** Khoản hụt cuối cùng của đồng hồ `<audio>` sau khi vào nhịp, giây. */
    const TRE = 0.40;
    /** Dốc: bao lâu thì khoản hụt ấy tích đủ, ms. */
    const DOC = 500;

    const { win } = moMoiTruong();
    (globalThis as never as { HTMLMediaElement: unknown }).HTMLMediaElement = win.HTMLMediaElement;
    const proto = win.HTMLMediaElement.prototype;
    type Trang = { goc: number; moc: number; dung: boolean; vol: number; tre: number };
    const so = new WeakMap<object, Trang>();
    const S = (el: object): Trang => {
      let v = so.get(el);
      if (!v) {
        v = { goc: 0, moc: 0, dung: true, vol: 1, tre: (el as Element).tagName === 'AUDIO' ? TRE : 0 };
        so.set(el, v);
      }
      return v;
    };
    /** Đồng hồ element: chạy chậm trong `DOC` ms đầu, hụt tổng cộng `tre` giây, rồi 1,00×. */
    const doc = (v: Trang): number => {
      if (v.dung) return v.goc;
      const t = performance.now() - v.moc;
      return v.goc + t / 1000 - (v.tre * Math.min(t, DOC)) / DOC;
    };
    Object.defineProperty(proto, 'currentTime', {
      configurable: true,
      get(this: object) { return doc(S(this)); },
      // Một cú seek nạp lại bộ đệm ⇒ dốc chạy LẠI từ đầu. Đó chính là lý do luật hiện hành chỉ
      // seek bed lúc nó đang DỪNG: seek một element đang chạy là mua thêm một lần spin-up nữa.
      set(this: object, x: number) { const v = S(this); v.goc = x; v.moc = performance.now(); },
    });
    Object.defineProperty(proto, 'paused', { configurable: true, get(this: object) { return S(this).dung; } });
    Object.defineProperty(proto, 'volume', {
      configurable: true,
      get(this: object) { return S(this).vol; },
      set(this: object, x: number) { S(this).vol = x; },
    });
    proto.play = function (this: object) { const v = S(this); if (v.dung) { v.dung = false; v.moc = performance.now(); } return Promise.resolve(); };
    proto.pause = function (this: object) { const v = S(this); if (!v.dung) { v.goc = doc(v); v.dung = true; } };
    proto.load = function () {};

    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { useStore } = await import('../../src/cut/store/useStore');
    const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');

    const NG = { path: '/tmp/nguon-N3.mp4', name: 'nguon-N3.mp4', sizeBytes: 30_000_000 };
    const st = useStore.getState();
    st.clearAll();
    st.setSourceRef(NG);
    st.setProbe(probeCoTieng(300, 30_000_000));
    st.setVideoSource('blob:http://localhost/N3', NG.name, 300);
    useStore.setState({
      segments: [clipMau({ id: 'cn3', startTime: 0, endTime: 300, timelineStart: 0, tag: 'CN3' })] as never,
      musicTracks: [], currentTime: 0,
    });
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    await act(async () => {
      useStore.getState().addMusicTrack({
        id: 'bed-n3', title: 'nhac.mp3', audioUrl: 'blob:http://localhost/nhac-n3',
        startTime: 0, duration: 300, volume: 1, isMuted: false, sourceOffsetSec: 0, sourceDurationSec: 300,
      } as never);
    });

    const bedEl = () => host.querySelector('audio') as unknown as { currentTime: number; paused: boolean };
    const vid = () => host.querySelector('video[data-video-role="active"]') as unknown as
      { currentTime: number; play: () => void; pause: () => void };
    const nghi = async (ms: number) => { await act(async () => { await new Promise((r) => win.setTimeout(r, ms)); }); };

    /* CỬA ĐO CỦA CHÍNH APP — `__skyDoBed`, cùng cửa mà `check:cut:bed:app` dùng trong WKWebView
       thật. Đọc THẲNG `lead` khỏi `leadsRef` thay vì suy từ vị trí bed: bốn ngày chẩn đoán sai
       của món nợ này đi ra từ đúng chỗ SUY ấy. */
    type Mau = { drift: number; lead: number; settled: boolean; paused: boolean };
    const nhat: Mau[] = [];
    (globalThis as never as { __skyDoBed?: (m: Mau) => void }).__skyDoBed = (m) => {
      nhat.push({ drift: m.drift, lead: m.lead, settled: m.settled, paused: m.paused });
    };

    check('§15 dàn cảnh: có <audio> của nhạc ngoài và có <video> chủ', Boolean(bedEl()) && Boolean(vid()));

    await act(async () => {
      vid().currentTime = 10;
      useStore.getState().setCurrentTime(10);
    });

    /* NHỊP `timeupdate` PHẢI TỰ BẮN — và đây KHÔNG phải một cái nạng, nó là đường THẬT.
       WKWebView đăng playhead vào store qua `requestVideoFrameCallback` (66 ms); jsdom không có
       rVFC, nên `VideoPlayer` rơi về nhánh `timeupdate` — nhánh mà jsdom cũng không bao giờ bắn.
       Không có nhịp nào thì store đứng ở giây 10 trong khi thẻ `<video>` chạy tới 11,4, rồi
       effect đồng bộ seek thẳng hình VỀ 10: đo được đúng cú giật ấy lúc dựng mũi này (`now`
       11,400 → 10,251 giữa hai mốc), và nó làm cả phép đo vô nghĩa. Bắn `timeupdate` là diễn
       đúng cái webview làm, không phải vá quanh mã. */
    let nhip = 0;
    const batNhip = () => {
      nhip = win.setInterval(() => {
        const v = host.querySelector('video[data-video-role="active"]');
        if (v) v.dispatchEvent(new win.Event('timeupdate'));
      }, 60) as unknown as number;
    };

    /** Một lượt khởi động trọn vẹn: play 2 s (đủ cho cửa sổ 250+800 ms chốt) → pause 0,3 s. */
    const chuKy = async (): Promise<Mau[]> => {
      nhat.length = 0;
      await act(async () => { useStore.getState().setIsPlaying(true); });
      vid().play();
      batNhip();
      await nghi(2000);
      const ra = nhat.slice();
      win.clearInterval(nhip);
      await act(async () => { useStore.getState().setIsPlaying(false); });
      vid().pause();
      await nghi(300);
      return ra;
    };

    /* SÁU LƯỢT, VÀ PHÁN QUYẾT PHẢI CHỊU ĐƯỢC MỘT LƯỢT HỎNG. Tiến trình jsdom có lúc khựng vài
       trăm ms (act flush, GC); mã thật đọc cú khựng ấy đúng như nó phải đọc — «thước vừa đứng
       rồi chạy lại» ⇒ đỗ lại bed ⇒ lượt đo ấy mất cửa sổ. Đo được lúc dựng mũi này: 1–2 lượt
       trong sáu bị mất như thế. Nên KHÔNG phán trên mẫu cuối của một lượt (một cú khựng đúng
       lúc ấy là một vạch đỏ nói dối), mà phán trên hai đại lượng miễn nhiễm với nó: `lead` CAO
       NHẤT từng học được, và TRUNG VỊ |lệch| trên các mốc ĐÃ CHỐT của hai lượt cuối. */
    const luot: Mau[][] = [];
    for (let i = 0; i < 6; i += 1) luot.push(await chuKy());
    const tatCa = luot.flat();
    const daChot = luot.slice(-2).flat().filter((m) => m.settled);

    const lechSauNhat = Math.min(...(luot[0] ?? []).filter((m) => m.paused === false).map((m) => m.drift), 0);
    /* ĐỐI CHỨNG DƯƠNG CỦA CHÍNH BỘ GIẢ LẬP. Nếu mô hình không hề trễ thì cả §15 đo cái không có
       — và nó sẽ XANH một cách vô nghĩa. Lượt đầu chạy với `lead = 0`, nên sai số phải chạm gần
       trọn `TRE`. */
    check(`§15a bộ giả lập CÓ trễ thật: lượt đầu (lead = 0) lệch sâu nhất ${lechSauNhat.toFixed(3)} s ≈ −${TRE}`,
      lechSauNhat <= -(TRE * 0.85),
      `lệch ${lechSauNhat} — bộ giả lập không dựng được spin-up, mọi phép dưới vô nghĩa`);
    check(`§15b cửa sổ đo CHỐT được (settled): ${daChot.length} mốc đã chốt trong hai lượt cuối`,
      daChot.length >= 5, `chỉ ${daChot.length} mốc — cửa sổ 250+800 ms không bao giờ đóng`);

    const leadCao = Math.max(...tatCa.map((m) => m.lead), 0);
    const veLech = daChot.map((m) => Math.abs(m.drift)).sort((a, b) => a - b);
    const lechChot = veLech.length ? veLech[Math.floor(veLech.length / 2)] : Number.NaN;
    /* Số học của bước học NỬA (`AUDIO_START_LEAD_DAMPING = 0,5`): sau n lượt, lead = TRE ×
       (1 − 2⁻ⁿ) — sáu lượt là 0,394, bốn lượt (mất hai vì khựng) vẫn 0,375; ĐO ĐƯỢC 0,388.
       Ngưỡng 0,32 chừa chỗ cho hai lượt hỏng, mà vẫn ĐỎ ngay với bản một-mẫu: bản ấy có điểm
       bất động RIÊNG của nó (đo được 0,246) và không bao giờ vượt qua, chạy bao nhiêu lượt
       cũng vậy — đó mới là thứ phép này canh, không phải tốc độ hội tụ. */
    check(`§15c lead học được cao nhất ${leadCao.toFixed(3)} s ≥ 0,32 (đích ${TRE})`,
      leadCao >= 0.32,
      `lead = ${leadCao} — bộ học đứng lại giữa dốc, đúng bệnh N3 (bản một-mẫu kẹt ở ~0,20)`);
    check(`§15d sai số còn lại ở hai lượt cuối: trung vị |lệch| = ${lechChot.toFixed(3)} s ≤ 0,10`,
      lechChot <= 0.10, `trung vị |lệch| = ${lechChot} s trên ${daChot.length} mốc đã chốt`);

    /* CẦU CHÌ HƯỚNG NGƯỢC. Bù quá tay là bed chạy TRƯỚC hình — nặng tai hơn hẳn chạy sau. Bước
       nửa + trần 0,5 s làm `lead` chỉ tiến tới `TRE` TỪ DƯỚI, không bao giờ vượt. */
    const duong = daChot.filter((m) => m.drift > 0.06);
    check('§15e KHÔNG bù quá tay: không mốc ĐÃ CHỐT nào cho bed chạy TRƯỚC hình quá 60 ms',
      duong.length === 0,
      duong.length ? `${duong.length}/${daChot.length} mốc drift = +${duong[0]?.drift.toFixed(3)}` : '');
    const tran = tatCa.filter((m) => m.lead > 0.5 + 1e-9);
    check('§15f trần `AUDIO_START_LEAD_MAX_SEC` giữ nguyên: lead không mốc nào vượt 0,5 s',
      tran.length === 0, tran.length ? `lead = ${tran[0]?.lead}` : '');

    console.log(`      lead cuối mỗi lượt: ${luot.map((l) => (l.length ? l[l.length - 1].lead.toFixed(3) : '?')).join(' → ')}`);

    delete (globalThis as never as { __skyDoBed?: unknown }).__skyDoBed;
    root.unmount();
    host.remove();
  }

  console.log('');
  if (failures.length > 0) {
    console.log(`✗ TIẾNG CỦA CLIP THỦNG: ${failures.length} phép trượt (${passed} đạt).`);
    for (const f of failures) console.log(`    · ${f}`);
    process.exit(1);
  }
  console.log(`✓ Tắt tiếng · tách âm thanh · sóng trên thẻ clip — ${passed} phép xanh, 0 đỏ.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
