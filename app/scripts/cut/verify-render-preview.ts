/**
 * GATE RENDER-PREVIEW (V6, đợt 6) — chế độ «XEM NHƯ FILE RA» phát ĐÚNG danh sách xuất.
 *
 * VÌ SAO GATE NÀY TỒN TẠI — hai khoảng trống đo được 25/08 giữa «phát hôm nay» và «file sẽ ra»:
 *   · thứ tự: phát thường đi theo TIMELINE, còn file ra đi theo `ExportPlanItem.index` của
 *     buildExportPlan (theo startTime trong nguồn) — kéo xếp lại clip là hai thứ tự lệch nhau;
 *   · clip BỎ TICK: hai clip cùng nguồn nằm sát nhau thì element «trôi» thẳng từ đuôi clip giữ
 *     sang đầu clip bỏ — publishTimelineTarget vẫn map được nên không tầng nào chặn.
 *
 * COMPARISON RULE: the new mode's play sequence must equal the list expanded from buildExportPlan
 * ITSELF (mediaExportService) — no hand-copied order table in between. The gate builds the V6
 * acceptance scenario: timeline with 3 sources + 1 unticked clip + 1 trimmed clip (+ 1 past-end row
 * the plan rejects), runs a simulator that follows VideoPlayer.tsx's effect contract EXACTLY (the
 * PlayerSim pattern of verify-player-map.ts, plus the V6 branches), and as a control: the same
 * simulator with the mode OFF must play exactly the old behaviour — including playing the unticked
 * clip, the bug kept as a witness.
 *
 * Đổi hợp đồng trong VideoPlayer.tsx thì PHẢI đổi Sim ở đây — hai bản kể hai chuyện là gate nói dối.
 *
 * Chạy: npx tsx scripts/cut/verify-render-preview.ts   (nằm trong npm run check:cut)
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useStore } from '../../src/cut/store/useStore';
import { segmentAtTimeline } from '../../src/cut/core/segmentQueries';
import { setNoticeSpeaker } from '../../src/cut/store/noticeBridge';
import { sourceOf } from '../../src/cut/store/sources';
import {
  autoAdvanceTarget,
  locateTimeline,
  previewKeyOf,
  previewSeekTarget,
  publishTimelineTarget,
  renderPreviewAdvance,
  renderPreviewEntryTarget,
  renderPreviewOrderOf,
  renderPreviewPublishGate,
  renderPreviewUpcomingSwitch,
  upcomingSourceSwitch,
} from '../../src/cut/store/timeMap';
import { buildExportPlan } from '../../src/cut/services/mediaExportService';
import { buildCutArgs } from '../../src/cut/engine/ffmpegArgs';
import { LUAT_CO_MOI, coPhuKhung, coVuaKhung, tranCoCua } from '../../src/cut/core/coKhungHinh';
import {
  CAPTION_PAD_X_RATIO,
  CAPTION_PAD_Y_RATIO,
  REFERENCE_FRAME_HEIGHT,
  captionBlockHeight,
  captionInkBleed,
  captionLines,
  estimateTextWidth,
  imageSize,
  normaliseRotation,
  overlayBox,
  rotatedSize,
  scaledStrokeWidth,
} from '../../src/cut/components/overlayStage';
/* LỚP XEM THỬ CÓ MÀU (mũi XEM-THỬ 04/09) — phần 6 của gate này. Nhập CHÍNH module mà
   VideoPlayer dùng: cái công tắc và cái sổ tài nguyên phải được nghiệm trên đúng bản đang chạy. */
import { LopXemThuMau, docCube, lopXemThuTaiGiay, thongSoXemThu } from '../../src/cut/components/xemThuMau';
import { apNumDangKeo, keoNum, nhaNum, numDangKeo } from '../../src/cut/components/xemThuTay';
import type { ProbeResult, ProbeStream } from '../../src/cut/core/types';
import type { OverlayItem, Track, VideoSegment } from '../../src/cut/types';

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

function probeOf(durationSec: number, startTimeSec = 0): ProbeResult {
  return { durationSec, startTimeSec, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] };
}

const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };
const B = { path: '/tmp/nguon-B.mov', name: 'nguon-B.mov', sizeBytes: 222 };
const C = { path: '/tmp/nguon-C.mp4', name: 'nguon-C.mp4', sizeBytes: 333 };

const FRAME_SEC = 1 / 30;
/**
 * Bước chạy của element giả — đủ mịn để cú «trôi lậu» qua ranh giới hiện ra như đời thật.
 * 0,11 chứ KHÔNG PHẢI 0,1: bước 0,1 cộng dồn float đáp xuống 9,99999999999998 — cách mép cửa sổ
 * đúng 2e-14, guard `>1e-3` của autoAdvance coi đó là «đã đứng ở đích» và nuốt cú nhảy (máy giả
 * publish TỪNG bước nên bám mép sát hơn app thật, nơi publish theo khung hình cách mép ≥ 1/30 s).
 */
const STEP_SEC = 0.11;

/** Element <video> giả: currentTime KẸP theo duration của FILE đang gắn (như element thật). */
class FakeVideo {
  ct = 0;
  constructor(public duration: number) {}
  seek(t: number): void {
    this.ct = Math.max(0, Math.min(this.duration, t));
  }
}

/**
 * Máy mô phỏng HỢP ĐỒNG MỚI của VideoPlayer.tsx (Mũi A + FC-01/FC-09 + V6) — cùng khuôn PlayerSim
 * của verify-player-map.ts, khác đúng ba chỗ V6 đã thêm vào component:
 *   · publish: chế độ bật thì advance/cổng-publish đi qua renderPreviewAdvance /
 *     renderPreviewPublishGate thay cho autoAdvanceTarget/publish thẳng;
 *   · ended: chế độ bật thì nhảy theo danh sách, hết danh sách là exitRenderPreview;
 *   · khe rỗi: chế độ bật thì mồi theo renderPreviewUpcomingSwitch (mối nối CỦA DANH SÁCH).
 */
class Sim {
  el: FakeVideo;
  echo = Number.NaN;
  sourceTimeRef = 0;
  private lastAutoSwitch: number | null = null;
  private attachedPreview: string | null;
  standby: { key: string; el: FakeVideo } | null = null;
  coldLoads = 0;
  swaps = 0;
  paused = true;
  /** Nhật ký clip mà playhead ĐÃ publish vào (dedup liên tiếp) — chuỗi phát để so với plan. */
  visited: string[] = [];
  /** Cửa ghi nhật ký/đếm mối nối — kịch bản chế độ mới tắt nó sau khi thoát, để cú publish của
      đường TRẢ NGUYÊN TRẠNG (playhead về chỗ cũ) không bị tính nhầm vào buổi chiếu. */
  recording: () => boolean = () => true;

  constructor(private durations: Map<string, number>) {
    const st = useStore.getState();
    this.attachedPreview = st.previewSourceId;
    this.el = new FakeVideo(this.durationOfPreview());
  }

  private durationOfPreview(): number {
    const id = useStore.getState().previewSourceId;
    return (id && this.durations.get(id)) || 0;
  }
  private mainId(): string | null {
    return useStore.getState().sources[0]?.id ?? null;
  }
  private key(): string {
    return previewKeyOf(useStore.getState().previewSourceId, this.mainId());
  }
  private note(timeline: number): void {
    if (!this.recording()) return;
    const seg = segmentAtTimeline(useStore.getState().segments, timeline);
    if (seg && this.visited[this.visited.length - 1] !== seg.id) this.visited.push(seg.id);
  }

  /** publishFromElement — nguyên văn nhánh V6 trong component. */
  publish(): void {
    const st = useStore.getState();
    const timeline = publishTimelineTarget(st.segments, this.el.ct, this.key(), this.mainId());
    const previewOrder = st.renderPreviewOrder;
    if (timeline === null) {
      if (!st.isPlaying) return;
      if (previewOrder) {
        const adv = renderPreviewAdvance(st.segments, previewOrder, st.currentTime, this.el.ct, this.key(), this.mainId());
        if (adv.kind === 'jump' && Math.abs(adv.timelineStart - st.currentTime) > 1e-3) {
          st.setCurrentTime(adv.timelineStart);
        } else if (adv.kind === 'done') {
          st.exitRenderPreview();
        }
        return;
      }
      const next = autoAdvanceTarget(st.segments, st.currentTime, this.el.ct, this.key(), this.mainId());
      if (next !== null && Math.abs(next - st.currentTime) > 1e-3) st.setCurrentTime(next);
      return;
    }
    if (previewOrder && st.isPlaying) {
      const gate = renderPreviewPublishGate(st.segments, previewOrder, st.currentTime, timeline, this.mainId());
      if (gate.kind === 'jump') {
        if (Math.abs(gate.timelineStart - st.currentTime) > 1e-3) {
          st.setCurrentTime(gate.timelineStart);
        } else {
          const sameSourceSeek = previewSeekTarget(st.segments, gate.timelineStart, this.key(), this.mainId());
          if (sameSourceSeek !== null) this.el.seek(sameSourceSeek);
        }
        return;
      }
      if (gate.kind === 'done') {
        st.exitRenderPreview();
        return;
      }
      // `wait`: publish của element CŨ giữa cú đổi nguồn — bỏ qua, không publish không nhảy.
      if (gate.kind === 'wait') return;
    }
    this.echo = timeline;
    st.setCurrentTime(timeline);
    this.note(timeline);
  }

  /** handleEnded — nguyên văn nhánh V6 trong component. */
  ended(): void {
    const st = useStore.getState();
    this.el.ct = this.el.duration;
    this.paused = true;
    if (st.renderPreviewOrder) {
      const adv = st.isPlaying
        ? renderPreviewAdvance(st.segments, st.renderPreviewOrder, st.currentTime, this.el.ct, this.key(), this.mainId())
        : null;
      if (adv === null || adv.kind !== 'jump') {
        st.exitRenderPreview();
        return;
      }
      st.setCurrentTime(adv.timelineStart);
      const previewSeek = previewSeekTarget(st.segments, adv.timelineStart, this.key(), this.mainId());
      if (previewSeek !== null) {
        this.el.seek(previewSeek);
        this.paused = false;
      }
      return;
    }
    const next = st.isPlaying
      ? autoAdvanceTarget(st.segments, st.currentTime, this.el.ct, this.key(), this.mainId())
      : null;
    if (next === null) {
      st.setIsPlaying(false);
      return;
    }
    st.setCurrentTime(next);
    const sameSourceSeek = previewSeekTarget(st.segments, next, this.key(), this.mainId());
    if (sameSourceSeek !== null) {
      this.el.seek(sameSourceSeek);
      this.paused = false;
    }
  }

  /** Một lượt effect sau khi store đổi — đúng thứ tự trong component (xem verify-player-map). */
  tick(): void {
    // 0. RENDER: khe rỗi — V6: chế độ bật thì mối nối sắp tới là mối nối CỦA DANH SÁCH XUẤT.
    const stP = useStore.getState();
    const up = stP.renderPreviewOrder
      ? renderPreviewUpcomingSwitch(stP.segments, stP.renderPreviewOrder, stP.currentTime, this.key(), this.mainId())
      : upcomingSourceSwitch(stP.segments, stP.currentTime, this.key(), this.mainId());
    if (!up) this.standby = null;
    else if (this.standby?.key !== up.sourceKey) {
      const id = up.sourceKey === '' ? this.mainId() : up.sourceKey;
      const el = new FakeVideo((id && this.durations.get(id)) || 0);
      el.seek(up.sourceTime);
      this.standby = { key: up.sourceKey, el };
    }

    // 1. Effect [currentTime]: preview đi theo playhead.
    const st1 = useStore.getState();
    if (this.lastAutoSwitch !== st1.currentTime) {
      this.lastAutoSwitch = st1.currentTime;
      const hit = locateTimeline(st1.segments, st1.currentTime, this.mainId());
      if (hit) {
        const entry = sourceOf(st1.sources, hit.segment);
        if (entry && entry.id !== (st1.previewSourceId ?? this.mainId())) {
          st1.setPreviewSource(entry.id, { keepPlaying: true });
        }
      }
    }

    // 2. src đổi ⇒ hoán đổi khe rỗi đã mồi (FC-09) hoặc tải nguội.
    const st2 = useStore.getState();
    const target = previewSeekTarget(st2.segments, st2.currentTime, this.key(), this.mainId());
    if (target !== null) this.sourceTimeRef = target;
    if (st2.previewSourceId !== this.attachedPreview) {
      this.attachedPreview = st2.previewSourceId;
      if (this.standby && this.standby.key === this.key()) {
        this.el = this.standby.el;
        this.standby = null;
        if (this.recording()) this.swaps += 1;
      } else {
        if (this.recording()) this.coldLoads += 1;
        this.el = new FakeVideo(this.durationOfPreview());
        this.el.seek(this.sourceTimeRef);
      }
      this.paused = !useStore.getState().isPlaying;
      this.publish();
    }

    // 3. Effect sync: chỉ seek khi playhead thuộc nguồn đang preview.
    const st3 = useStore.getState();
    const sourceTime = previewSeekTarget(st3.segments, st3.currentTime, this.key(), this.mainId());
    if (sourceTime === null) return;
    if (Math.abs(st3.currentTime - this.echo) < 1e-3) return;
    if (Math.abs(this.el.ct - sourceTime) < FRAME_SEC / 2) return;
    this.el.seek(sourceTime);
    this.publish();
  }

  /** Máy chạy: mỗi vòng element tiến STEP_SEC (kẹp đuôi file ⇒ ended) rồi publish + effect. */
  run(maxSteps: number, stillGoing: () => boolean): void {
    for (let i = 0; i < maxSteps && stillGoing(); i++) {
      const st = useStore.getState();
      if (!st.isPlaying) break;
      const nextCt = Math.min(this.el.ct + STEP_SEC, this.el.duration);
      this.el.ct = nextCt;
      if (nextCt >= this.el.duration) this.ended();
      else this.publish();
      for (let k = 0; k < 4; k++) this.tick();
    }
  }
}

/** Clip thường của fixture — đủ trường mà plan/pack/preview cùng đọc. */
function clip(
  id: string,
  startTime: number,
  endTime: number,
  timelineStart: number,
  opts: { sourceId?: string; isRetained?: boolean } = {},
): VideoSegment {
  return {
    id,
    startTime,
    endTime,
    timelineStart,
    tag: id,
    isRetained: opts.isRetained ?? true,
    ...(opts.sourceId ? { sourceId: opts.sourceId } : {}),
  };
}

/**
 * Kịch bản nghiệm thu V6 — ba nguồn, timeline ĐÃ KÉO XẾP LẠI cho lệch hẳn thứ tự xuất:
 *
 *   nguồn A 60s · nguồn B 90s · nguồn C 50s
 *   timeline:  clip3 A[30,35)@0  clip1 A[0,10)@5  clip5 C[10,20)@15  clipSkip C[20,30)@25 (BỎ TICK)
 *              clip2 B[85,90)@35  clipBad B[95,99)@40 (past-end, plan TỪ CHỐI)
 *   clip3 là clip TRIM (nguyên gốc [30,45), người dựng đã co còn [30,35))
 *
 *   thứ tự file ra (index của plan, theo startTime nguồn): clip1 → clip5 → clip3 → clip2
 *   thứ tự phát thường (timeline):                          clip3 → clip1 → clip5 → clipSkip → …
 */
function dungTrack3Nguon(): { idB: string; idC: string; mainId: string } {
  const s = useStore.getState();
  s.clearAll();
  s.setSourceRef(A);
  s.setProbe(probeOf(60));
  s.loadSourceClip(A.name, 60);
  const idB = s.addSourceEntry(B)!;
  useStore.getState().loadSourceClip(B.name, 90, { append: true, sourceId: idB });
  useStore.getState().updateSourceMedia(idB, { probe: probeOf(90), url: null });
  const idC = useStore.getState().addSourceEntry(C)!;
  useStore.getState().loadSourceClip(C.name, 50, { append: true, sourceId: idC });
  useStore.getState().updateSourceMedia(idC, { probe: probeOf(50), url: null });
  const mainId = useStore.getState().sources[0].id;
  useStore.getState().setSegments([
    clip('clip3', 30, 35, 0),
    clip('clip1', 0, 10, 5),
    clip('clip5', 10, 20, 15, { sourceId: idC }),
    clip('clipSkip', 20, 30, 25, { sourceId: idC, isRetained: false }),
    clip('clip2', 85, 90, 35, { sourceId: idB }),
    clip('clipBad', 95, 99, 40, { sourceId: idB }),
  ]);
  return { idB, idC, mainId };
}

/** Plan dựng từ ĐÚNG cửa buildExportPlan mà nút BẮT ĐẦU RENDER dùng — cùng tham số component. */
function planTuStore() {
  const st = useStore.getState();
  const mainRef = st.sources[0]?.ref ?? st.sourceRef;
  const mainProbe = st.sources.length > 0 ? st.sources[0].probe : st.probe;
  return buildExportPlan({
    segments: st.segments,
    settings: st.cutSettings,
    sourceName: mainRef?.name ?? 'source.mp4',
    indexPrefix: st.cutSettings.indexPrefix,
    addIns: { overlays: st.overlays, musicTracks: st.musicTracks },
    sourceDurationSec: mainProbe?.durationSec ?? 0,
    sources: st.sources,
  });
}

async function main() {
  console.log('\n═══ RENDER-PREVIEW: chế độ «xem như file ra» phát đúng danh sách xuất\n');

  // ── 1. Plan là nguồn sự thật — fixture phải cho ra đúng danh sách chờ đợi ────────────────
  console.log('─── 1. buildExportPlan trên fixture 3 nguồn: đúng 4 item, đúng thứ tự, đúng loại trừ');
  const { idB, idC, mainId } = dungTrack3Nguon();
  const plan = planTuStore();
  const byIndex = [...plan.items].sort((a, b) => a.index - b.index).map((it) => it.segmentId);
  check('plan giữ đúng 4 clip (bỏ tick + past-end không vào)', plan.items.length === 4, JSON.stringify(byIndex));
  check('thứ tự xuất = clip1 → clip5 → clip3 → clip2', byIndex.join(',') === 'clip1,clip5,clip3,clip2', byIndex.join(','));
  check('clipBad bị plan TỪ CHỐI (past-end 95 ≥ 90)', plan.excluded.some((e) => e.segmentId === 'clipBad'), JSON.stringify(plan.excluded));
  check('clipSkip không nằm trong plan lẫn excluded (bỏ tick là im lặng đúng nghĩa)',
    !plan.items.some((i) => i.segmentId === 'clipSkip') && !plan.excluded.some((e) => e.segmentId === 'clipSkip'));

  const order = renderPreviewOrderOf(plan);
  check('renderPreviewOrderOf trải plan ra đúng chuỗi ấy', order.join(',') === 'clip1,clip5,clip3,clip2', order.join(','));

  // Item GỘP trải theo pieces, xếp theo index — kiểm bằng plan-nhân-tạo cho nhánh chưa có trong fixture.
  // Cổng publish, soi trực tiếp ở ba thế đứng then chốt (hàm thuần, không cần máy):
  //   · trôi lậu CÙNG nguồn (đuôi clip5 C → đầu clipSkip C) ⇒ jump về clip kế của danh sách;
  //   · element CŨ khác nguồn bắn nốt một khung giữa cú đổi (playhead đã ở clip3 A, mapped rơi
  //     vào vùng clipSkip C) ⇒ wait — nghe theo là cướp bước, nuốt nguyên clip3 khỏi buổi chiếu;
  //   · vị trí vẫn trong clip đang phát ⇒ publish như thường.
  {
    const segs0 = useStore.getState().segments;
    const troiLau = renderPreviewPublishGate(segs0, order, 24.9, 25.01, mainId);
    check('cổng publish: trôi lậu C→C vào clip bỏ tick ⇒ jump về clip kế danh sách (clip3 @0)',
      troiLau.kind === 'jump' && troiLau.timelineStart === 0, JSON.stringify(troiLau));
    check('cổng publish: element cũ KHÁC nguồn giữa cú đổi ⇒ wait, không cướp bước',
      renderPreviewPublishGate(segs0, order, 0, 25.5, mainId).kind === 'wait');
    check('cổng publish: vẫn trong clip đang phát ⇒ publish',
      renderPreviewPublishGate(segs0, order, 6, 6.11, mainId).kind === 'publish');
  }

  const gop = renderPreviewOrderOf({
    items: [
      { segmentId: 'nhomG', index: 2, pieces: [{ segmentId: 'x' }, { segmentId: 'y' }] },
      { segmentId: 'solo', index: 1 },
    ],
  });
  check('item gộp: index xếp trước, pieces trải theo thứ tự file ghép', gop.join(',') === 'solo,x,y', gop.join(','));

  // ── 2. Đối chứng CHẾ ĐỘ THƯỜNG: hành vi cũ giữ nguyên — kể cả bệnh phát lẫn clip bỏ tick ──
  console.log('\n─── 2. Đối chứng: chế độ thường phát theo TIMELINE và phát lẫn clip bỏ tick (hành vi cũ)');
  {
    const simThuong = new Sim(new Map([[mainId, 60], [idB, 90], [idC, 50]]));
    useStore.getState().setCurrentTime(0); // đầu timeline = clip3
    for (let i = 0; i < 4; i++) simThuong.tick();
    useStore.getState().setIsPlaying(true);
    simThuong.paused = false;
    simThuong.run(4000, () => useStore.getState().isPlaying);
    const daPhat = simThuong.visited.join(',');
    check('chuỗi phát thường = thứ tự timeline, CÓ clipSkip (bệnh cũ giữ làm chứng)',
      daPhat === 'clip3,clip1,clip5,clipSkip,clip2', daPhat);
    check('hành vi cũ ở hàng past-end giữ nguyên: playhead đậu trên clipBad (40) rồi dừng',
      Math.abs(useStore.getState().currentTime - 40) < 1e-6 && useStore.getState().isPlaying === false,
      `t=${useStore.getState().currentTime} playing=${useStore.getState().isPlaying}`);
    check('chuỗi phát thường ≠ danh sách xuất (đối chứng âm: phép so của gate có thể trượt)',
      daPhat !== order.join(','));
    // Hai hàm cũ trả đúng số cũ tại hai điểm rẽ then chốt (chế độ mới không đổi hành vi cũ).
    check('autoAdvanceTarget từ đuôi clip3 vẫn về clip KẾ TRÊN TIMELINE (clip1 @5)',
      autoAdvanceTarget(useStore.getState().segments, 4.9, 35, '', mainId) === 5);
    check('publishTimelineTarget vẫn map nguồn C giây 20 vào clipSkip (timeline 25) — bệnh cũ còn nguyên cho chế độ thường',
      publishTimelineTarget(useStore.getState().segments, 20, idC, mainId) === 25);
    useStore.getState().setIsPlaying(false);
  }

  // ── 3. CHẾ ĐỘ MỚI: vào — phát — thoát, chuỗi phát = danh sách xuất ────────────────────────
  console.log('\n─── 3. Xem như file ra: chuỗi phát = plan, trim không lẹm, thoát trả nguyên trạng');
  {
    // Nguyên trạng trước khi vào: playhead 3 (giữa clip3), preview nguồn chính.
    useStore.getState().setCurrentTime(3);
    const truocTime = useStore.getState().currentTime;

    useStore.getState().enterRenderPreview(order);
    const sauVao = useStore.getState();
    check('vào chế độ: playhead nhảy về đầu clip ĐẦU danh sách (clip1 @5)', Math.abs(sauVao.currentTime - 5) < 1e-6, `t=${sauVao.currentTime}`);
    /* Store gọi THẲNG `renderPreviewEntryTarget` — một luật, một bản. Phép dưới thử cái luật ấy
       bỏ qua đủ ba loại «không phát được» đứng đầu danh sách: nhóm, thanh nguồn, nguồn chưa đo. */
    const khongPhat = [
      { ...clip('nhom', 0, 10, 0), isGroup: true },
      { ...clip('thanh', 0, 60, 0), isSource: true },
      { ...clip('chuaDo', 0, 0, 0), isSource: true },
    ];
    check('luật cửa vào bỏ qua nhóm / thanh nguồn / nguồn chưa đo, lấy clip phát được đầu tiên',
      renderPreviewEntryTarget([...khongPhat, clip('that', 0, 5, 7)], ['nhom', 'thanh', 'chuaDo', 'that']) === 7 &&
        renderPreviewEntryTarget(khongPhat, ['nhom', 'thanh', 'chuaDo']) === null);
    check('vào chế độ: tự phát', sauVao.isPlaying === true);

    const sim = new Sim(new Map([[mainId, 60], [idB, 90], [idC, 50]]));
    sim.recording = () => useStore.getState().renderPreviewOrder !== null;
    for (let i = 0; i < 4; i++) sim.tick();
    let maxSourceTrenClip3 = 0;
    // Máy chạy tới khi chế độ tự thoát (hết danh sách) — đo lẹm trim trên đường đi.
    for (let i = 0; i < 4000 && useStore.getState().renderPreviewOrder; i++) {
      const st = useStore.getState();
      if (!st.isPlaying) break;
      const nextCt = Math.min(sim.el.ct + STEP_SEC, sim.el.duration);
      sim.el.ct = nextCt;
      const dangTrenClip3 = segmentAtTimeline(st.segments, st.currentTime)?.id === 'clip3';
      if (dangTrenClip3 && sim.el.duration === 60) maxSourceTrenClip3 = Math.max(maxSourceTrenClip3, nextCt);
      if (nextCt >= sim.el.duration) sim.ended();
      else sim.publish();
      for (let k = 0; k < 4; k++) sim.tick();
    }

    check('chuỗi phát của chế độ = ĐÚNG danh sách xuất (clip1 → clip5 → clip3 → clip2)',
      sim.visited.join(',') === order.join(','), sim.visited.join(','));
    check('clip bỏ tick + hàng past-end KHÔNG lọt vào buổi chiếu',
      !sim.visited.includes('clipSkip') && !sim.visited.includes('clipBad'), sim.visited.join(','));
    check('clip trim không phát lẹm quá một bước máy (35 + STEP_SEC)', maxSourceTrenClip3 <= 35 + STEP_SEC + 1e-9, `max=${maxSourceTrenClip3}`);
    /* 4 = mối nối VÀO chế độ (preview đang đứng ở B sau kịch bản 2, clip đầu danh sách thuộc A)
       + ba mối nối của danh sách (A→C, C→A, A→B). Không một lần tải nguội nào — «không khựng». */
    check('cả bốn mối nối đều hoán đổi bằng khe đã mồi sẵn — không tải nguội (swaps=4, cold=0)',
      sim.swaps === 4 && sim.coldLoads === 0, `swaps=${sim.swaps} cold=${sim.coldLoads}`);

    const sauThoat = useStore.getState();
    check('hết danh sách: chế độ TỰ thoát, dừng phát', sauThoat.renderPreviewOrder === null && sauThoat.isPlaying === false);
    /* «Nguyên trạng» của preview là NGUỒN DƯỚI PLAYHEAD: trả playhead về 3 (clip3, nguồn chính)
       thì effect «preview đi theo playhead» (hành vi đích 1 của Mũi A) đổi preview về đó — y như
       mọi cú di chuyển playhead khác. Giữ nguyên preview B trong khi playhead đứng trên clip A
       mới là trạng thái mà Mũi A đã diệt. */
    check('thoát trả nguyên trạng: playhead về 3, preview theo playhead về nguồn chính',
      Math.abs(sauThoat.currentTime - truocTime) < 1e-6 && sauThoat.previewSourceId === mainId,
      `t=${sauThoat.currentTime} preview=${sauThoat.previewSourceId}`);
  }

  // ── 4. Cửa vào từ chối CÓ LỜI khi không có gì phát — và không đổi state ──────────────────
  console.log('\n─── 4. Không có gì để chiếu: từ chối bằng toast, không vào chế độ rỗng');
  {
    const loa: string[] = [];
    setNoticeSpeaker((kind, text) => loa.push(`${kind}:${text}`));
    const truoc = useStore.getState();
    useStore.getState().enterRenderPreview([]);
    const sau = useStore.getState();
    check('danh sách rỗng: có LỜI cảnh báo (warn)', loa.length === 1 && loa[0].startsWith('warn:'), JSON.stringify(loa));
    check('danh sách rỗng: state đứng yên (không snapshot, không đổi playhead)',
      sau.renderPreviewOrder === null && sau.renderPreviewSnapshot === null && sau.currentTime === truoc.currentTime);
    // Id không còn trên timeline (clip đã xoá sau khi dựng danh sách) cũng là «không có gì».
    useStore.getState().enterRenderPreview(['khong-con-tren-timeline']);
    check('danh sách chỉ có id đã mất: cũng từ chối có lời, state đứng yên',
      loa.length === 2 && useStore.getState().renderPreviewOrder === null, JSON.stringify(loa));
    // Đối chứng âm: danh sách THẬT thì vào êm, không toast rác.
    useStore.getState().enterRenderPreview(order);
    check('danh sách thật: vào chế độ, loa im lặng', useStore.getState().renderPreviewOrder !== null && loa.length === 2);
    useStore.getState().exitRenderPreview();
    check('exit lần hai là no-op vô hại', (useStore.getState().exitRenderPreview(), useStore.getState().renderPreviewOrder === null));
    setNoticeSpeaker(null);
  }

  useStore.getState().clearAll();

  // ── 5. HÌNH HỌC OVERLAY: công thức PREVIEW (overlayStage) = ARGV XUẤT (mũi R, 27/08) ─────
  //
  // VÌ SAO Ở ĐÂY: gate này canh «xem như file ra» về THỨ TỰ PHÁT; các phép dưới canh nốt vế
  // HÌNH HỌC của cùng lời hứa — kích thước/vị trí overlay mà preview vẽ (overlayStage) phải
  // trùng con số nằm trong argv xuất (buildCutArgs). Hai đầu cố ý dùng chung hằng/hàm, nhưng
  // «cùng nguồn» chỉ được chứng minh bằng SO SỐ: một lần đổi công thức một phía (đã xảy ra với
  // PREVIEW_REFERENCE_HEIGHT chép tay, nối lại 26/08) là preview nói dối mà không gate nào đo.
  // Sai số cho phép ≤ 0,5% cạnh dài (chuẩn nghiệm thu preview=export của lệnh đêm 27/08).
  console.log('\n─── 5. Hình học overlay: preview (overlayStage) = argv xuất (buildCutArgs)');
  {
    const FW = 3840;
    const FH = 2160;
    const frame = { x: 0, y: 0, width: FW, height: FH };
    const videoStream: ProbeStream = { index: 0, codecType: 'video', codecName: 'h264', width: FW, height: FH };
    const probe4k: ProbeResult = {
      durationSec: 60, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0,
      streams: [videoStream], video: videoStream,
    };
    const argvCua = (addIns: object) => buildCutArgs({
      inputPath: '/tmp/nguon-4k.mp4', outputPath: '/tmp/ra.mp4', start: 0, end: 2, mode: 'precise',
      settings: { encoder: 'h264', quality: 20, overwrite: true }, probe: probe4k,
      addIns: addIns as never,
    });
    const graphCua = (addIns: object) => {
      const argv = argvCua(addIns);
      return argv[argv.indexOf('-filter_complex') + 1] ?? '';
    };
    const tolPx = (FW * 0.5) / 100; // 0,5% cạnh dài = 19,2px ở 4K — mọi phép dưới đều lọt sâu dưới

    // ── 5a. Ảnh heightPercent LẠ (7,3%) + xoay 30°: scale box + rotate + tâm ─────────────
    // Export không biết tỉ lệ file ảnh (force_original_aspect_ratio=decrease để FFmpeg tự đo),
    // nên phép so mô phỏng decrease trên hai tỉ lệ đại diện: logo vuông (1:1, kẹp theo CAO)
    // và logo băng-rôn 12:1 (kẹp theo trần 35% bề ngang) — hai nhánh của imageSize.
    for (const [aspect, ten] of [[1, 'vuông 1:1'], [12, 'băng-rôn 12:1']] as const) {
      const graph = graphCua({
        images: [{ path: '/tmp/logo.png', positionX: 12.5, positionY: 88, opacity: 1, heightPercent: 7.3, rotationDeg: 30, startSec: 0, endSec: 2 }],
      });
      const mScale = /scale=w=(\d+):h=(\d+):force_original_aspect_ratio=decrease/.exec(graph);
      check(`5a(${ten}): argv có scale box w=35%khung h=7,3%khung`, !!mScale, graph);
      if (!mScale) continue;
      const boxW = Number(mScale[1]);
      const boxH = Number(mScale[2]);
      // decrease: hệ số = min(boxW/srcW, boxH/srcH) — mô phỏng đúng luật FFmpeg trên ảnh aspect:1
      const srcW = 1000 * aspect;
      const srcH = 1000;
      const heSo = Math.min(boxW / srcW, boxH / srcH);
      const raW = srcW * heSo;
      const raH = srcH * heSo;
      const xem = imageSize({ heightPercent: 7.3 } as OverlayItem, frame, aspect);
      check(`5a(${ten}): kích thước xuất (${raW.toFixed(1)}×${raH.toFixed(1)}) = preview (${xem.w.toFixed(1)}×${xem.h.toFixed(1)}) trong 0,5% cạnh dài`,
        Math.abs(raW - xem.w) <= tolPx && Math.abs(raH - xem.h) <= tolPx,
        `Δw=${(raW - xem.w).toFixed(2)} Δh=${(raH - xem.h).toFixed(2)}`);
      const mXoay = /rotate=a=(-?[\d.]+):ow=rotw/.exec(graph);
      const radMuon = (normaliseRotation(30) * Math.PI) / 180;
      check(`5a(${ten}): góc rotate trong argv = normaliseRotation(30) (rad, ±2e-4)`,
        !!mXoay && Math.abs(Number(mXoay![1]) - radMuon) <= 2e-4, mXoay ? mXoay[1] : graph);
      // Tâm: centreExpr đặt TÂM bitmap (đã xoay — rotw/roth nở đối xứng quanh tâm) tại đúng %
      // mà overlayBox/preview dùng làm tâm hộp. Chuỗi phải khớp NGUYÊN VĂN — 12.5% = 0.125.
      check(`5a(${ten}): overlay đặt tâm tại (W*0.125, H*0.88) — cùng % preview vẽ`,
        graph.includes('overlay=x=(W*0.125-w/2):y=(H*0.88-h/2)'), graph);
      // Hộp bao preview sau xoay (rotatedSize = đúng công thức rotw/roth) — đối chiếu chéo để
      // phép «tâm đứng yên khi xoay» có số: bitmap xoay của FFmpeg nở ra đúng hộp preview vẽ.
      const bao = rotatedSize(raW, raH, 30);
      const baoXem = rotatedSize(xem.w, xem.h, 30);
      check(`5a(${ten}): hộp bao sau xoay khớp (Δ ≤ 0,5% cạnh dài)`,
        Math.abs(bao.w - baoXem.w) <= tolPx && Math.abs(bao.h - baoXem.h) <= tolPx,
        `Δ=${(bao.w - baoXem.w).toFixed(2)}/${(bao.h - baoXem.h).toFixed(2)}`);
    }

    // ── 5b. Caption NHIỀU DÒNG + viền + bóng + canh trái + xoay −15°: hộp preview = hộp PNG ─
    // renderCaptionPng không chạy được ngoài webview (cần canvas 2D thật), nhưng TOÀN BỘ số học
    // hộp của nó (fontSize×scale → pad/bleed → block → rotatedSize) là hàm thuần dùng chung.
    // Phép này dựng lại đúng dãy tính của textRender với CÙNG bề rộng chữ ước lượng, rồi so với
    // hộp overlayBox mà stage vẽ ở khung file ra — lệch quá 2px làm tròn là hai đầu đã tách công thức.
    {
      const capText = 'Cô dâu\nChú rể\nngày vui ngày cưới';
      const ovCap = {
        id: 'cap', type: 'text', text: capText, startTime: 0, duration: 2,
        positionX: 50, positionY: 10, fontSize: 40, opacity: 1,
        strokeWidth: 6, shadow: true, align: 'left', rotationDeg: -15, pill: true,
      } as OverlayItem;
      const scale = FH / REFERENCE_FRAME_HEIGHT; // = captionPixelScale(2160), cùng một phép chia
      // Dãy tính CỦA textRender.renderCaptionPng, từng bước một (fontSize làm tròn như nó làm):
      const fsPng = Math.max(1, Math.round(40 * scale));
      const strokePng = scaledStrokeWidth(6, scale);
      const bleedPng = captionInkBleed(fsPng, strokePng, true);
      const padX = Math.round(fsPng * CAPTION_PAD_X_RATIO + bleedPng);
      const padY = Math.round(fsPng * CAPTION_PAD_Y_RATIO + bleedPng);
      const lines = captionLines(capText);
      const twPng = estimateTextWidth(capText, fsPng); // dòng DÀI NHẤT — cùng luật hai đầu
      const wPng = Math.ceil(twPng) + padX * 2;
      const hPng = Math.ceil(captionBlockHeight(fsPng, lines.length)) + padY * 2;
      const khungPng = rotatedSize(wPng, hPng, normaliseRotation(-15));
      // Hộp stage ở khung file ra, CÙNG hàm đo bề rộng ước lượng:
      const box = overlayBox(ovCap, frame, (fs) => estimateTextWidth(capText, fs), null);
      check('5b: overlayBox dựng được hộp caption 3 dòng', !!box, JSON.stringify(box));
      if (box) {
        check(`5b: hộp CHƯA xoay preview (${box.w.toFixed(1)}×${box.h.toFixed(1)}) = hộp PNG (${wPng}×${hPng}) trong 2px làm tròn`,
          Math.abs(box.w - wPng) <= 2 && Math.abs(box.h - hPng) <= 2,
          `Δw=${(box.w - wPng).toFixed(2)} Δh=${(box.h - hPng).toFixed(2)}`);
        const baoStage = rotatedSize(box.w, box.h, box.rotationDeg);
        check('5b: hộp BAO sau xoay −15° khớp (PNG canvas = hộp stage xoay, ≤ 3px)',
          Math.abs(baoStage.w - khungPng.w) <= 3 && Math.abs(baoStage.h - khungPng.h) <= 3,
          `stage ${baoStage.w.toFixed(1)}×${baoStage.h.toFixed(1)} vs png ${khungPng.w.toFixed(1)}×${khungPng.h.toFixed(1)}`);
        check('5b: góc hộp = normaliseRotation(−15)', box.rotationDeg === normaliseRotation(-15), String(box.rotationDeg));
      }
      // Argv của caption ĐÃ raster: KHÔNG scale, KHÔNG rotate (PNG vẽ sẵn nghiêng ở đúng khổ ra),
      // tâm tại đúng % — thiếu/thừa mắt xích nào là chữ bị lấy mẫu lại lần hai hoặc trôi chỗ.
      const graphCap = graphCua({
        text: [{ ...ovCap, positionX: 50, positionY: 10, startSec: 0, endSec: 2, pngPath: '/tmp/cap.png', color: '#ffffff', fontSize: 40, text: capText }],
      });
      check('5b: chuỗi lọc caption KHÔNG có scale/rotate (PNG đã đúng khổ, đã nghiêng sẵn)',
        !graphCap.includes('scale=') && !graphCap.includes('rotate='), graphCap);
      check('5b: caption đặt tâm tại (W*0.5, H*0.1) — cùng % preview vẽ',
        graphCap.includes('overlay=x=(W*0.5-w/2):y=(H*0.1-h/2)'), graphCap);
    }

    // ── 5c. heightPercent VƯỢT trần hiệu dụng (60% với logo 4:1): hai đầu cùng kẹp 35% ────
    {
      const graph = graphCua({
        images: [{ path: '/tmp/banner.png', positionX: 50, positionY: 50, opacity: 1, heightPercent: 60, startSec: 0, endSec: 2 }],
      });
      const mScale = /scale=w=(\d+):h=(\d+):force_original_aspect_ratio=decrease/.exec(graph);
      check('5c: argv có scale box cho heightPercent=60', !!mScale, graph);
      if (mScale) {
        const heSo = Math.min(Number(mScale[1]) / 4000, Number(mScale[2]) / 1000);
        const raW = 4000 * heSo;
        const raH = 1000 * heSo;
        const xem = imageSize({ heightPercent: 60 } as OverlayItem, frame, 4);
        check(`5c: logo 4:1 ở 60% — hai đầu cùng KẸP trần ${tranCoCua(null).ngang}% bề ngang (Δ ≤ 0,5% cạnh dài)`,
          Math.abs(raW - xem.w) <= tolPx && Math.abs(raH - xem.h) <= tolPx,
          `xuất ${raW.toFixed(1)}×${raH.toFixed(1)} vs preview ${xem.w.toFixed(1)}×${xem.h.toFixed(1)}`);
      }
    }

    // ── 5d. ĐỜI LUẬT CỠ 2 (13/09, Boss: «ko thể kéo to hết cỡ canvas») ─────────────────────
    // Bốn câu, mỗi câu hỏi CẢ HAI ĐẦU: (1) lớp đời 2 cỡ TĨNH đi `scale=-1:h` — không trần ngang — và
    // PHỦ KÍN được khung với MỌI tỉ lệ file (soát chéo 13/09: bản đầu kẹp 400 % cho cả cỡ tĩnh, ảnh 1:3
    // trong khung 16:9 hở 480 px); (2) Vừa khung = khít một chiều; (3) cỡ ĐỘNG (cờ `coDong`) vẫn trần
    // 400 % — con số nuôi hộp `pad` — và hai đầu kẹp cùng một chỗ; (4) đối chứng đời 1.
    {
      const tiLeKhung = FW / FH;
      const soDoKhop = (graph: string, ia: number) => {
        const tinh = /scale=-1:(\d+),/.exec(graph);
        if (tinh) { const h = Number(tinh[1]); return { w: h * ia, h }; }
        const hop = /scale=w=(\d+):h=(\d+):force_original_aspect_ratio=decrease/.exec(graph);
        if (!hop) return null;
        const heSo = Math.min(Number(hop[1]) / (1000 * ia), Number(hop[2]) / 1000);
        return { w: 1000 * ia * heSo, h: 1000 * heSo };
      };
      const caSo = [
        { ten: 'ảnh dọc 9:16 · Lấp đầy', aspect: 9 / 16, hp: coPhuKhung(tiLeKhung, 9 / 16)!, phu: true, dong: false },
        { ten: 'ảnh dọc 1:3 · Lấp đầy (soát chéo: bản đầu hở 480 px)', aspect: 1 / 3, hp: coPhuKhung(tiLeKhung, 1 / 3)!, phu: true, dong: false },
        { ten: 'ảnh vuông · Vừa khung', aspect: 1, hp: coVuaKhung(tiLeKhung, 1)!, phu: false, dong: false },
        { ten: 'băng-rôn 12:1 ở 60 % cỡ TĨNH (không kẹp)', aspect: 12, hp: 60, phu: false, dong: false },
        { ten: 'băng-rôn 12:1 ở 60 % cỡ ĐỘNG (kẹp 400 %)', aspect: 12, hp: 60, phu: false, dong: true },
      ];
      for (const c of caSo) {
        const graph = graphCua({
          images: [{ path: '/tmp/l.png', positionX: 50, positionY: 50, opacity: 1, heightPercent: c.hp, luatCo: LUAT_CO_MOI, ...(c.dong ? { coDong: true } : {}), startSec: 0, endSec: 2 }],
        });
        const dungNhanh = c.dong
          ? new RegExp(`scale=w=${Math.round((FW * tranCoCua({ luatCo: LUAT_CO_MOI }, true).ngang) / 100)}:h=\\d+:force_original_aspect_ratio=decrease`).test(graph)
          : /scale=-1:\d+,/.test(graph);
        check(`5d(${c.ten}): argv đúng nhánh (${c.dong ? 'hộp 400 %' : 'scale=-1:h, không trần ngang'})`, dungNhanh, graph);
        const ra = soDoKhop(graph, c.aspect);
        if (!ra) continue;
        const xem = imageSize({ heightPercent: c.hp, luatCo: LUAT_CO_MOI, ...(c.dong ? { duongCong: { co: [{ tSec: 0, giaTri: c.hp / 2 }, { tSec: 2, giaTri: c.hp }] } } : {}) } as OverlayItem, frame, c.aspect);
        check(`5d(${c.ten}): xuất ${ra.w.toFixed(0)}×${ra.h.toFixed(0)} = preview ${xem.w.toFixed(0)}×${xem.h.toFixed(0)} (Δ ≤ 0,5% cạnh dài)`,
          Math.abs(ra.w - xem.w) <= tolPx && Math.abs(ra.h - xem.h) <= tolPx,
          `Δw=${(ra.w - xem.w).toFixed(2)} Δh=${(ra.h - xem.h).toFixed(2)}`);
        if (c.phu) {
          check(`5d(${c.ten}): PHỦ KÍN khung (${xem.w.toFixed(0)} ≥ ${FW} và ${xem.h.toFixed(0)} ≥ ${FH})`, xem.w >= FW - 1 && xem.h >= FH - 1);
        } else if (c.aspect === 1) {
          check(`5d(${c.ten}): khít một chiều, không tràn chiều nào`,
            xem.w <= FW + 1 && xem.h <= FH + 1 && (Math.abs(xem.w - FW) <= 1 || Math.abs(xem.h - FH) <= 1),
            `${xem.w.toFixed(1)}×${xem.h.toFixed(1)}`);
        }
      }
      // Đối chứng dương: CÙNG ảnh dọc, CÙNG hp, nhưng lớp ĐỜI 1 — phải KHÔNG phủ nổi (trần 35 %).
      const hpPhu = coPhuKhung(tiLeKhung, 9 / 16)!;
      const cu = imageSize({ heightPercent: hpPhu } as OverlayItem, frame, 9 / 16);
      check(`5d(đối chứng đời 1): cùng hp ${hpPhu} mà lớp đời 1 vẫn kẹp ≤ 35% bề ngang (${cu.w.toFixed(0)} ≤ ${(FW * 0.35).toFixed(0)})`,
        cu.w <= FW * 0.35 + 1);
    }
  }

  // ── 6. LỚP XEM THỬ CÓ MÀU: công tắc, đường không-hiệu-ứng, và sổ tài nguyên ─────────────
  //
  // VÌ SAO Ở ĐÂY: gate này là gate của lời hứa «xem thử nói đúng cái file sẽ ra». Từ 04/09 lời
  // hứa ấy có thêm một vế — khung xem LỚN nay áp màu/LUT/mịn da bằng WebGL2 — và vế mới mang
  // đúng hai rủi ro cần máy canh:
  //   (a) BẬT NHẦM: một clip không núm nào vẫn dựng context WebGL và vẫn vẽ mỗi khung. Đường
  //       không-hiệu-ứng phải rẻ ĐÚNG BẰNG 0 — thẻ `<video>` trần của hôm qua, không một
  //       texture. Đây là cùng cái luật «0 là không có gì» mà `chuoiChinhMau` giữ cho argv.
  //   (b) RÒ: đổi clip mà không xoá texture LUT cũ. `check:muot` bấm loạn hàng trăm lượt, và
  //       một `.cube` 64³ là 1 MB VRAM mỗi lượt.
  // GPU không có trong gate (jsdom), nên phép thử đi hai đường: hàm THUẦN `thongSoXemThu` cho
  // cái công tắc, và một context GL GIẢ ghi sổ mọi lời gọi cho phần tài nguyên.
  console.log('\n─── 6. Lớp xem thử có màu: công tắc bật/tắt và sổ tài nguyên');
  {
    const clipTron = { mau: null, da: null, lutId: null, lutCuong: null } as Pick<
      VideoSegment,
      'mau' | 'da' | 'lutId' | 'lutCuong'
    >;
    check('mọi núm 0 + không LUT ⇒ thongSoXemThu = null (KHÔNG tạo context)',
      thongSoXemThu(clipTron) === null, JSON.stringify(thongSoXemThu(clipTron)));
    check('object núm toàn 0 (file dự án cũ) vẫn ⇒ null — hỏi qua chinhMauCuaClip, không !!clip.mau',
      thongSoXemThu({ ...clipTron, mau: { phoiSang: 0, tuongPhan: 0, net: 0 }, da: { min: 0, deu: 0 } }) === null);
    check('LUT có id nhưng cường độ 0 ⇒ null (một blend opacity 0 là trả tiền để nhận hình gốc)',
      thongSoXemThu({ ...clipTron, lutId: 'seoul/Peach 01', lutCuong: 0 }) === null);

    const co = [
      ['một núm màu', { ...clipTron, mau: { phoiSang: 5 } }],
      ['một núm da', { ...clipTron, da: { min: 5 } }],
      ['chỉ LUT', { ...clipTron, lutId: 'seoul/Peach 01', lutCuong: 0.5 }],
    ] as const;
    for (const [ten, clip] of co) {
      const ts = thongSoXemThu(clip);
      check(`có hiệu ứng (${ten}) ⇒ lớp WebGL BẬT (thongSoXemThu ≠ null)`, ts !== null, JSON.stringify(ts));
    }
    check('cường độ LUT vắng ⇒ 1 (đi qua lutCuongCuaClip, không `?? 1` chép tay)',
      thongSoXemThu({ ...clipTron, lutId: 'x/y' })?.lut?.cuong === 1);

    /* ── Sổ tài nguyên trên một context GIẢ ────────────────────────────────────────────── */
    const daTao: { loai: string; id: number }[] = [];
    const daXoa: unknown[] = [];
    let dem = 0;
    let soLanMatContext = 0;
    const gia = new Proxy({} as Record<string, unknown>, {
      get(_t, ten: string) {
        /* Hằng số GL (VIẾT HOA) phải là SỐ: mã thật viết `gl.TEXTURE0 + don`. */
        if (/^[A-Z][A-Z0-9_]*$/.test(ten)) return 0x8000 + ten.length;
        if (ten === 'canvas') return { width: 0, height: 0 };
        return (...doi: unknown[]) => {
          if (ten.startsWith('create')) {
            const o = { loai: ten, id: (dem += 1) };
            daTao.push(o);
            return o;
          }
          if (ten.startsWith('delete')) {
            daXoa.push(doi[0]);
            return undefined;
          }
          if (ten === 'getShaderParameter' || ten === 'getProgramParameter') return true;
          if (ten === 'getUniformLocation') return { u: doi[1] };
          if (ten === 'getExtension') return { loseContext: () => { soLanMatContext += 1; } };
          return undefined;
        };
      },
    }) as unknown as WebGL2RenderingContext;

    /* Hai bảng `.cube` bé nhất đọc được — cạnh 2, tám đỉnh. Đủ để có một texture 3D thật sự
       được cấp và một texture 3D thật sự phải bị xoá. */
    const cubeText = (v: string) =>
      `LUT_3D_SIZE 2\n${Array.from({ length: 8 }, () => `${v} ${v} ${v}`).join('\n')}\n`;
    const cubeA = docCube(cubeText('0.10'));
    const cubeB = docCube(cubeText('0.90'));
    check('docCube đọc được bảng cạnh 2 (đối chứng: phép dưới vô nghĩa nếu bảng là null)',
      cubeA?.co === 2 && cubeB?.co === 2 && cubeA?.du.length === 32);

    const lop = new LopXemThuMau(gia);
    lop.datThongSo({ mau: null, da: null, lut: { id: 'A', cuong: 1 } }, cubeA);
    const texA = daTao.filter((o) => o.loai === 'createTexture').at(-1);
    check('nạp LUT ⇒ có cấp một texture', !!texA, JSON.stringify(daTao));
    check('texture LUT chưa bị xoá khi chưa đổi gì', !daXoa.includes(texA));

    lop.datThongSo({ mau: null, da: null, lut: { id: 'B', cuong: 1 } }, cubeB);
    check('ĐỔI CLIP (LUT A → LUT B) ⇒ texture CŨ được xoá, không rò',
      daXoa.includes(texA), `đã xoá: ${daXoa.length} vật`);
    const texB = daTao.filter((o) => o.loai === 'createTexture').at(-1);
    check('…và texture MỚI được cấp (đối chứng: không phải «xoá rồi thôi»)', texB !== texA);

    lop.datThongSo(null, null);
    check('bỏ hẳn LUT ⇒ texture cũng được xoá (thongSo = null là hết hiệu ứng)', daXoa.includes(texB));

    /* LUT CỦA LỚP HIỆU CHỈNH (13/09): clip mang LUT A, lớp mang LUT B ⇒ HAI texture sống cùng lúc;
       bỏ lớp ⇒ texture B bị xoá mà A ở lại; lớp dùng CÙNG id với clip ⇒ không cấp texture thứ hai. */
    const soTex3D = () => daTao.filter((o) => o.loai === 'createTexture').length;
    const truocHai = soTex3D();
    const mapB = new Map([['B', cubeB]]);
    lop.datThongSo({ mau: null, da: null, lut: { id: 'A', cuong: 1 }, lop: [{ mau: null, da: null, lut: { id: 'B', cuong: 0.5 }, doMo: 1 }] }, cubeA, mapB);
    const texHai = daTao.filter((o) => o.loai === 'createTexture').slice(truocHai);
    check('clip LUT A + lớp LUT B ⇒ cấp ĐÚNG hai texture (một mỗi id)', texHai.length === 2, `${texHai.length}`);
    lop.datThongSo({ mau: null, da: null, lut: { id: 'A', cuong: 1 } }, cubeA, mapB);
    check('bỏ lớp ⇒ texture của LUT B bị xoá, LUT A ở lại (không cấp lại)',
      daXoa.includes(texHai[1]) && !daXoa.includes(texHai[0]) && soTex3D() === truocHai + 2, `đã xoá ${daXoa.length}`);
    const truocTrung = soTex3D();
    lop.datThongSo({ mau: null, da: null, lut: { id: 'A', cuong: 1 }, lop: [{ mau: null, da: null, lut: { id: 'A', cuong: 1 }, doMo: 0.5 }] }, cubeA, new Map([['A', cubeA]]));
    check('lớp dùng CÙNG LUT với clip ⇒ không cấp texture nào thêm', soTex3D() === truocTrung);

    // Canvas còn nằm trên DOM: StrictMode / đổi nguồn phải mở lại được trên cùng context.
    lop.huy(false);
    check('cleanup canvas còn sống không ép mất context', soLanMatContext === 0);
    const conSot = daTao.filter((o) => !daXoa.includes(o));
    check('huy() trả lại GPU MỌI vật đã cấp (texture · framebuffer · buffer · VAO · chương trình)',
      conSot.length === 0, `còn sót: ${JSON.stringify(conSot)}`);
    check('huy() hai lần không ném và không xoá thêm lần nữa',
      (() => {
        const truoc = daXoa.length;
        lop.huy();
        return daXoa.length === truoc;
      })());

    const lapLai = new LopXemThuMau(gia);
    lapLai.huy(true);
    check('canvas đã tháo vẫn trả context về trình duyệt', soLanMatContext === 1);

    /* ── Nguồn VideoPlayer: canvas chỉ MOUNT khi có hiệu ứng ───────────────────────────── */
    const player = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'cut', 'components', 'VideoPlayer.tsx'),
      'utf8',
    );
    check('[VideoPlayer.tsx] canvas xem thử mang selector `data-xemthu-mau`',
      player.includes('data-xemthu-mau'));
    /* 17/09: canvas màu là `canvasMauChung` (một cái cho cả module, sống qua unmount để không nạp
       lại khung 4K đầu ~1 s mỗi lần quay lại workspace); React chỉ mount CÓ ĐIỀU KIỆN cái hộp
       `hopMauRef` cắm nó. Bất biến vẫn là một: không có núm màu thì không có canvas nào trong DOM
       và không ai xin context (cửa `batXemThu` ở check kế). */
    check('[VideoPlayer.tsx] canvas ấy (hay hộp cắm canvas dùng chung) chỉ MOUNT khi `thongSoMau` khác null',
      /\{thongSoMau && \(\s*<(canvas|div\s+ref=\{hopMauRef\})/.test(player),
      'không mount có điều kiện thì mọi clip đều đẻ một canvas — và cái canvas ấy xin context',
    );
    check('[VideoPlayer.tsx] effect mở context CHẶN NGAY khi `batXemThu` sai, TRƯỚC lời `LopXemThuMau.mo`',
      player.indexOf('if (!batXemThu) return;') > 0 &&
        player.indexOf('if (!batXemThu) return;') < player.indexOf('LopXemThuMau.mo('),
      'không có cửa ấy thì đường không-hiệu-ứng vẫn dựng WebGL — đúng cái phải rẻ bằng 0',
    );
    /* 05/09 — lỗi 2.8 «chỉnh màu không hiện trên khung chính». Nguyên nhân đo được: trong bản
       cài `src` là `asset://localhost/…` (khác origin với `tauri://localhost`); thẻ `<video>`
       không xin CORS thì media là «opaque» và `gl.texImage2D(video)` NÉM SecurityError ở mọi
       khung — canvas không bao giờ được vẽ. Phép này canh THUỘC TÍNH, vì phép đo 04/09 chạy
       trên nguồn same-origin và không thể thấy lỗi ấy. Bỏ thuộc tính là lỗi quay lại im lặng. */
    check('[VideoPlayer.tsx] mọi thẻ `<video>` của khung xem mang `crossOrigin="anonymous"` (asset:// là origin khác)',
      (() => {
        /* Neo vào thẻ JSX thật (`<video` + `key={slot}` — hai khe FC-09), không vào chữ «<video>»
           trong chú thích: file này nhắc «thẻ <video>» hàng chục lần. */
        const theVideo = player.match(/<video\s+key=\{slot\}[\s\S]*?\/>/g) ?? [];
        return theVideo.length === 1 && theVideo[0].includes('crossOrigin="anonymous"');
      })(),
      'không có CORS thì lớp xem thử màu chết ngay ở texImage2D trong bản cài, dù bản web vẫn chạy',
    );
    check('[VideoPlayer.tsx] khoá xem thử hỏi clip XUẤT ĐƯỢC trước (`exportableSegmentAt`), không lấy tiêu đề nhóm gộp',
      /const clipTrongStore = exportableSegmentAt\(segments, currentTime\) \?\? activeSegment/.test(player) &&
        player.includes('thongSoXemThu(clipXemThu, lopXemThu)'),
      'tiêu đề nhóm gộp phủ trọn nhóm và đứng trước con trong mảng — khoá đọc `mau` của nó là clip trong nhóm mất xem thử',
    );
    /* Núm ĐANG KÉO đè lên clip trong store TRƯỚC khi hỏi `thongSoXemThu` — qua kênh
       `xemThuTay`, KHÔNG qua store. Ba dây phải có mặt: lớp xem thử đọc kênh, hai bảng ghi kênh ở
       `onChange` và xoá ở `onCommit`. Thiếu một dây là màu lại chỉ lên khung lúc nhả tay. */
    check('[VideoPlayer.tsx] N23: clip xem thử = clip trong store ĐÈ núm đang kéo (`apNumDangKeo`, `useNumDangKeo`)',
      /const clipXemThu = clipTrongStore \? apNumDangKeo\(clipTrongStore, numKeo\) : null/.test(player) &&
        player.includes('const numKeo = useNumDangKeo()'),
      'màu chỉ lên khung xem lớn lúc nhả tay (nợ N23)');
    const thuMucComponents = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'cut', 'components');
    const bangMau = readFileSync(resolve(thuMucComponents, 'BangChonMau.tsx'), 'utf8');
    const bangClip = readFileSync(resolve(thuMucComponents, 'BangThuocTinhClip.tsx'), 'utf8');
    check('[BangChonMau.tsx] chín núm + cường độ LUT: `keoNum` trong onChange, `nhaNum` trong onCommit',
      (bangMau.match(/keoNum\(\{ clipId: clip\.id, nhom: '(mau|lut)'/g) ?? []).length === 2 &&
        (bangMau.match(/nhaNum\(\)/g) ?? []).length === 2,
      'núm màu kéo mà khung xem lớn không đổi');
    check('[BangThuocTinhClip.tsx] ba núm da: `keoNum` trong onChange, `nhaNum` trong onCommit',
      bangClip.includes("keoNum({ clipId: clip.id, nhom: 'da', khoa, gia: v })") && bangClip.includes('nhaNum()'),
      'núm da kéo mà khung xem lớn không đổi');
  }

  /* ── 6b. LỚP HIỆU CHỈNH trên khung xem (13/09 — Boss: «layer adjustment … ko hiển thị preview») ── */
  console.log('\n─── 6b. Lớp hiệu chỉnh vào khung xem: đúng bốn cửa của đường xuất');
  {
    const seg = (id: string, t0: number, dai: number, them: Partial<VideoSegment> = {}) =>
      ({ id, startTime: t0, endTime: t0 + dai, timelineStart: t0, tag: id, isRetained: true, overlayIds: [], musicIds: [], ...them }) as VideoSegment;
    const lopDc = (id: string, them: Partial<OverlayItem> = {}) =>
      ({ id, type: 'adjust', startTime: 2, duration: 3, positionX: 50, positionY: 50, opacity: 0.8, mau: { phoiSang: 25 }, ...them }) as OverlayItem;
    const segs = [seg('c1', 0, 10, { overlayIds: ['L1'] })];
    const tracksMacDinhXem: Track[] = [];
    const tai = (t: number, ovs: OverlayItem[], ss = segs, tr = tracksMacDinhXem) => lopXemThuTaiGiay(ovs, tr, ss, t);
    check('[tái hiện 13/09] trước hôm nay khoá xem thử CHỈ đọc clip: clip trơn ⇒ thongSoXemThu(clip) = null dù lớp đang phủ',
      thongSoXemThu({ mau: null, da: null, lutId: null, lutCuong: null } as never) === null);
    const trong = tai(3, [lopDc('L1')]);
    check('giây 3 (trong cửa sổ [2,5]) ⇒ MỘT lớp, mang Phơi sáng 25 và độ mạnh 0,8', trong.length === 1 && trong[0].mau?.phoiSang === 25 && trong[0].doMo === 0.8, JSON.stringify(trong));
    check('…và thongSoXemThu(clip trơn, lớp) ≠ null ⇒ canvas WebGL MỞ', thongSoXemThu({ mau: null, da: null, lutId: null, lutCuong: null } as never, trong) !== null);
    check('giây 6 (ngoài cửa sổ) ⇒ không lớp nào', tai(6, [lopDc('L1')]).length === 0);
    check('lớp MỒ CÔI (không clip nào gắn) ⇒ không vẽ — hợp đồng NO_CLIP', tai(3, [lopDc('L9')]).length === 0);
    check('clip BỎ TICK ⇒ không vẽ — cùng cửa sổ xuất của vòng vẽ overlay', tai(3, [lopDc('L1')], [seg('c1', 0, 10, { overlayIds: ['L1'], isRetained: false })]).length === 0);
    check('lớp TẮT / độ mạnh 0 / rỗng ⇒ không vẽ (cùng `lopDieuChinhDungDuoc` với argv)',
      tai(3, [lopDc('L1', { tat: true })]).length === 0 && tai(3, [lopDc('L1', { opacity: 0 })]).length === 0 && tai(3, [lopDc('L1', { mau: {} })]).length === 0);
    check('hàng lớp phủ ẨN ⇒ không vẽ', tai(3, [lopDc('L1', { trackId: 'h2' })], segs, [{ id: 'h2', kind: 'overlay', hidden: true } as Track]).length === 0);
    const daLut = tai(3, [lopDc('L1', { mau: undefined, da: { min: 40 }, lutId: 'seoul/Peach 01', lutCuong: 0.6 })]);
    check('lớp chỉ có MỊN DA + LUT ⇒ tới khung xem với cả hai (da 40 · LUT 0,6)', daLut.length === 1 && daLut[0].da?.min === 40 && daLut[0].lut?.cuong === 0.6, JSON.stringify(daLut));
    const haiLop = tai(3, [lopDc('L1', { mau: { phoiSang: 10 } }), lopDc('L2', { mau: { phoiSang: 20 } })], [seg('c1', 0, 10, { overlayIds: ['L1', 'L2'] })]);
    check('hai lớp ⇒ thứ tự = thứ tự mảng `overlays` (cùng `planAddIns`)', haiLop.map((l) => l.mau?.phoiSang).join(',') === '10,20');
    check('[VideoPlayer.tsx] khoá xem thử đọc `lopXemThuTaiGiay(overlays, tracks, segments, currentTime)`',
      readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'cut', 'components', 'VideoPlayer.tsx'), 'utf8')
        .includes('lopXemThuTaiGiay(overlays, tracks, segments, currentTime)'));
  }

  /* ── 7. Kênh núm đang kéo (`xemThuTay`): rẻ, đúng clip, và nhả tay là sạch ─────────────── */
  console.log('\n─── 7. Kênh núm đang kéo (N23): đè đúng clip, không đụng object trong store, nhả tay là sạch');
  {
    const clipA = { id: 'A', mau: { phoiSang: 10 }, da: null, lutId: 'x/y', lutCuong: 1 } as VideoSegment;
    const clipB = { id: 'B', mau: null, da: { min: 20 }, lutId: null, lutCuong: null } as VideoSegment;
    check('không ai kéo ⇒ numDangKeo() = null và apNumDangKeo trả CHÍNH clip (không object mới)',
      numDangKeo() === null && apNumDangKeo(clipA, null) === clipA);
    keoNum({ clipId: 'A', nhom: 'mau', khoa: 'phoiSang', gia: 40 });
    const deA = apNumDangKeo(clipA, numDangKeo());
    check('kéo Phơi sáng clip A ⇒ bản đè của A mang 40, object gốc vẫn 10 (store không bị đụng)',
      deA.mau?.phoiSang === 40 && clipA.mau?.phoiSang === 10 && deA !== clipA,
      JSON.stringify(deA.mau));
    check('cùng núm ấy KHÔNG đè lên clip B (khác id)', apNumDangKeo(clipB, numDangKeo()) === clipB);
    check('thongSoXemThu đọc được giá trị đang kéo (đi qua chinhMauCuaClip như mọi khi)',
      thongSoXemThu(deA)?.mau?.phoiSang === 40);
    keoNum({ clipId: 'B', nhom: 'da', khoa: 'trang', gia: 55 });
    const deB = apNumDangKeo(clipB, numDangKeo());
    check('kéo Trắng da clip B ⇒ giữ min 20 của store, thêm trang 55; thongSoXemThu thấy cả hai',
      deB.da?.min === 20 && deB.da?.trang === 55 && thongSoXemThu(deB)?.da?.trang === 55, JSON.stringify(deB.da));
    keoNum({ clipId: 'A', nhom: 'lut', gia: 0.4 });
    check('kéo cường độ LUT ⇒ lutCuong đè 0.4', apNumDangKeo(clipA, numDangKeo()).lutCuong === 0.4);
    nhaNum();
    check('nhả tay ⇒ kênh rỗng, clip về đúng store', numDangKeo() === null && apNumDangKeo(clipA, numDangKeo()) === clipA);
  }

  console.log('');
  if (failures.length) {
    console.error(`✗ ${failures.length} phép thử render-preview ĐỎ`);
    process.exit(1);
  }
  console.log('✓ render-preview: chuỗi phát «xem như file ra» = danh sách của buildExportPlan; chế độ thường giữ nguyên hành vi cũ.');
}

main().catch((error) => {
  console.error('✗ verify-render-preview chết giữa chừng:', error);
  process.exit(1);
});
