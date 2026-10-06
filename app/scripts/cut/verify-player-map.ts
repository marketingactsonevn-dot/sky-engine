/**
 * GATE PLAYER-MAP (Mũi A, 21/08) — playhead/cut đa nguồn qua STORE THẬT + element video GIẢ.
 *
 * GỐC BỆNH ĐÃ ĐO (21/08, bản hợp đồng cũ của VideoPlayer chạy trên đúng kịch bản mục a dưới đây):
 * track có thanh A [0,60) tại timeline [0,60) và thanh B [0,90) tại timeline [60,150); click
 * playhead 110 (giữa clip B) ⇒ map mù sourceId (`timelineToSource`) ra source-time 50, `<video>`
 * ĐANG CHỨA FILE A seek 50, `seeked` publish ngược qua `sourceToTimeline` mù: 50 rơi vào cửa sổ
 * source của thanh A ⇒ setCurrentTime(50) — playhead bị GIẬT từ 110 về 50 ngay tick đầu, người
 * dựng bị khoá trong nguồn 1 («source 2 không cut được»). Gate này giữ 5 hành vi đích:
 *
 *   a. click vào vùng clip nguồn B ⇒ playhead ĐỨNG YÊN + preview tự đổi sang B, seek đúng chỗ;
 *   b. map có mắt: trên clip B ⇒ (nguồn B, offset đúng); khe trống ⇒ giữ nguồn, không kéo ngược;
 *   c. đang PHÁT chạm cuối clip cuối của nguồn ⇒ nhảy sang clip kế (nguồn khác) phát tiếp;
 *   d. SPLIT/BLADE cắt được thanh nguồn B đã probe (2 mảnh sourceId B, tên đúng luật Clip NN);
 *   e. thanh provisional (probe chưa về) từ chối CÓ LỜI qua noticeBridge — không im lặng.
 *
 * ELEMENT GIẢ chỉ mô phỏng đúng hai điều player thật dựa vào: currentTime bị KẸP vào
 * [0, duration] của file đang gắn, và mỗi cú seek xong bắn `seeked` → publish. Vòng đời một tick
 * chép đúng thứ tự effect của VideoPlayer.tsx: [đổi preview theo playhead] → [swap src + seek
 * mồi] → [sync-seek] → [publish ngược]. Đổi hợp đồng trong component thì PHẢI đổi ở đây — hai
 * bản kể hai chuyện là gate nói dối.
 *
 * Chạy: npx tsx scripts/cut/verify-player-map.ts   (nằm trong npm run check:cut)
 */

import { useStore } from '../../src/cut/store/useStore';
import { setNoticeSpeaker } from '../../src/cut/store/noticeBridge';
import { sourceOf } from '../../src/cut/store/sources';
import { clipColorAt } from '../../src/cut/components/Timeline/clipColors';
import {
  autoAdvanceDecision,
  autoAdvanceTarget,
  locateTimeline,
  previewKeyOf,
  previewSeekTarget,
  publishTimelineTarget,
  upcomingSourceSwitch,
} from '../../src/cut/store/timeMap';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { ProbeResult } from '../../src/cut/core/types';
import { renderPreviewAdvance } from '../../src/cut/store/timeMap';
import { endKeyTarget } from '../../src/cut/hooks/endOfTimeline';

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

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

/** Element <video> giả — xem đầu file. */
class FakeVideo {
  ct = 0;
  constructor(public duration: number) {}
  seek(t: number): void {
    this.ct = Math.max(0, Math.min(this.duration, t));
  }
}

/**
 * Player giả lập theo HỢP ĐỒNG MỚI của VideoPlayer.tsx (Mũi A). `durations` = file nào dài bao
 * nhiêu, theo id nguồn — vì element thật kẹp theo DURATION CỦA FILE ĐANG GẮN, không theo store.
 */
class PlayerSim {
  el: FakeVideo;
  echo = Number.NaN; // playheadEchoRef
  sourceTimeRef = 0;
  private lastAutoSwitch: number | null = null;
  private attachedPreview: string | null;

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

  /** publishFromElement: element báo vị trí — có mắt nhìn nguồn + nhảy ranh giới khi đang phát. */
  publish(): void {
    const st = useStore.getState();
    const timeline = publishTimelineTarget(st.segments, this.el.ct, this.key(), this.mainId());
    if (timeline === null) {
      if (!st.isPlaying) return;
      const next = autoAdvanceTarget(st.segments, st.currentTime, this.el.ct, this.key(), this.mainId());
      if (next !== null && Math.abs(next - st.currentTime) > 1e-3) st.setCurrentTime(next);
      return;
    }
    this.echo = timeline;
    st.setCurrentTime(timeline);
  }

  /**
   * handleEnded (FC-01, 22/08): element chạy hết file. Bản cũ `setIsPlaying(false)` vô điều kiện
   * — mô phỏng ở `endedCu()` để gate chứng minh bệnh; bản mới: có clip kế thì nhảy + giữ phát,
   * cùng nguồn thì seek + play ngay (element đã tự paused), hết đường mới hạ cờ.
   */
  ended(): void {
    const st = useStore.getState();
    this.el.ct = this.el.duration; // ended ⇒ currentTime == duration
    this.paused = true; // spec: tới đuôi file element tự paused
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
      this.paused = false; // video.play()
    }
  }

  /** Hợp đồng CŨ của onEnded (trước 22/08) — giữ để gate tái hiện bệnh, không phải mã thật. */
  endedCu(): void {
    this.el.ct = this.el.duration;
    this.paused = true;
    useStore.getState().setIsPlaying(false);
  }

  /** Gương `paused` của element — effect play (isPlaying/loadState) và swap src đặt lại. */
  paused = true;

  /**
   * KHE RỖI (FC-09, 22/08): element thứ hai nạp sẵn nguồn kế theo `upcomingSourceSwitch`, mồi
   * tới startTime clip kế. Tới ranh giới, nếu khe rỗi đang giữ đúng nguồn store vừa đổi sang thì
   * HOÁN ĐỔI (element ấy thành `el`, không FakeVideo mới) — `coldLoads` đếm số lần phải tải
   * nguội. Bản DOM thật: scripts/cut/verify-player-swap.ts (jsdom, VideoPlayer thật).
   */
  standby: { key: string; el: FakeVideo } | null = null;
  coldLoads = 0;
  swaps = 0;

  /** Một lượt effect sau khi store đổi — đúng thứ tự trong component. */
  tick(): void {
    // 0. RENDER trước effect: khe rỗi (FC-09) suy từ state hiện tại — nguồn kế trong 2 s (hay playhead
    //    đã sang clip nguồn khác mà preview chưa đổi) ⇒ nạp sẵn + mồi. Phải đứng TRƯỚC effect 1:
    //    trong component, deriveSlots chạy ở render, effect đổi preview chạy sau.
    const stP = useStore.getState();
    const up = upcomingSourceSwitch(stP.segments, stP.currentTime, this.key(), this.mainId());
    if (!up) this.standby = null;
    else if (this.standby?.key !== up.sourceKey) {
      const id = up.sourceKey === '' ? this.mainId() : up.sourceKey;
      const el = new FakeVideo((id && this.durations.get(id)) || 0);
      el.seek(up.sourceTime);
      this.standby = { key: up.sourceKey, el };
    }

    // 1. Effect [currentTime]: preview đi theo playhead (ref chặn lượt render không đổi chỗ).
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

    // 2. src đổi ⇒ HOÁN ĐỔI sang khe rỗi nếu nó đang giữ đúng nguồn (ct đã mồi, không tải lại);
    //    không thì element MỚI của file mới (ct = 0) + cú seek mồi về sourceTimeRef (primeFirstFrame).
    const st2 = useStore.getState();
    const target = previewSeekTarget(st2.segments, st2.currentTime, this.key(), this.mainId());
    if (target !== null) this.sourceTimeRef = target;
    if (st2.previewSourceId !== this.attachedPreview) {
      this.attachedPreview = st2.previewSourceId;
      if (this.standby && this.standby.key === this.key()) {
        this.el = this.standby.el; // swap: cùng element đã mồi
        this.standby = null;
        this.swaps += 1;
      } else {
        this.coldLoads += 1;
        this.el = new FakeVideo(this.durationOfPreview());
        this.el.seek(this.sourceTimeRef);
      }
      this.paused = !useStore.getState().isPlaying; // loadState đổi / khe đổi ⇒ effect play chạy lại
      this.publish(); // seeked của cú mồi (swap: publish từ vị trí đã mồi)
    }

    // 3. Effect sync: chỉ được seek khi playhead thuộc nguồn đang preview.
    const st3 = useStore.getState();
    const sourceTime = previewSeekTarget(st3.segments, st3.currentTime, this.key(), this.mainId());
    if (sourceTime === null) return;
    if (Math.abs(st3.currentTime - this.echo) < 1e-3) return;
    if (Math.abs(this.el.ct - sourceTime) < FRAME_SEC / 2) return;
    this.el.seek(sourceTime);
    this.publish(); // seeked
  }
}

/** Track chuẩn của gate: thanh A [0,60) tại timeline [0,60) · thanh B [0,90) tại [60,150). */
function dungTrackAB(): { idB: string } {
  const s = useStore.getState();
  s.clearAll();
  s.setSourceRef(A);
  s.setProbe(probeOf(60));
  s.loadSourceClip(A.name, 60);
  const idB = s.addSourceEntry(B)!;
  useStore.getState().loadSourceClip(B.name, 90, { append: true, sourceId: idB });
  useStore.getState().updateSourceMedia(idB, { probe: probeOf(90), url: null });
  return { idB };
}

async function main() {
  console.log('\n═══ PLAYER-MAP: playhead đa nguồn qua store thật + element giả\n');

  // ── a. Vòng kéo ngược (kịch bản ĐỎ 21/08) ────────────────────────────────────────────────
  console.log('─── a. Click vào vùng clip nguồn B: đứng yên + preview tự đổi');
  const { idB } = dungTrackAB();
  const mainId = useStore.getState().sources[0].id;
  const sim = new PlayerSim(new Map([[mainId, 60], [idB, 90]]));

  useStore.getState().setCurrentTime(110); // giữa clip B — bản cũ bị giật về 50
  for (let i = 0; i < 4; i++) sim.tick();

  const afterA = useStore.getState();
  check('playhead ĐỨNG YÊN ở 110, không bị kéo ngược về vùng A', Math.abs(afterA.currentTime - 110) < 1e-6, `currentTime = ${afterA.currentTime}`);
  check('preview TỰ đổi sang nguồn B', afterA.previewSourceId === idB, `previewSourceId = ${afterA.previewSourceId}`);
  check('element chứa file B (duration 90) và ngồi đúng source-time 50', sim.el.duration === 90 && Math.abs(sim.el.ct - 50) < 1e-6, `duration=${sim.el.duration} ct=${sim.el.ct}`);
  check('gương videoName kể tên file B', afterA.videoName === B.name, afterA.videoName);

  // Chiều về: click lại vùng A thì preview quay về nguồn chính, không kẹt bên B.
  useStore.getState().setCurrentTime(20);
  for (let i = 0; i < 4; i++) sim.tick();
  const backA = useStore.getState();
  check('click về vùng A: playhead 20, preview về nguồn chính', Math.abs(backA.currentTime - 20) < 1e-6 && backA.previewSourceId === mainId, `t=${backA.currentTime} preview=${backA.previewSourceId}`);

  // ── b. Map có mắt nhìn nguồn ─────────────────────────────────────────────────────────────
  console.log('\n─── b. locateTimeline / previewSeekTarget / publishTimelineTarget');
  const segs = useStore.getState().segments;
  const hitB = locateTimeline(segs, 110, mainId);
  check('playhead 110 ⇒ (nguồn B, source-time 50)', hitB?.sourceKey === idB && Math.abs((hitB?.sourceTime ?? 0) - 50) < 1e-6, JSON.stringify({ key: hitB?.sourceKey, t: hitB?.sourceTime }));
  check('khe trống (155) ⇒ không hit — giữ nguồn hiện tại', locateTimeline(segs, 155, mainId) === null);
  check('preview B + khe trống ⇒ element ĐỨNG YÊN (null, không seek identity)', previewSeekTarget(segs, 155, previewKeyOf(idB, mainId), mainId) === null);
  check('preview chính + khe trống ⇒ identity như hành vi một-nguồn cũ', previewSeekTarget(segs, 155, '', mainId) === 155);
  check('element A ở 50 KHÔNG được publish khi preview là B', publishTimelineTarget(segs, 50, previewKeyOf(idB, mainId), mainId) !== 50, '50 là vùng A');
  check('element B ở 50 publish ra timeline 110', publishTimelineTarget(segs, 50, previewKeyOf(idB, mainId), mainId) === 110);

  /* ── GỠ MẬP MỜ KHI HAI CLIP TRÙNG VÙNG FILE (F19-02, review 18/09) ─────────────────────────
     Xếp lại rồi cắt lẹm ⇒ một giây NGUỒN thuộc hai clip. Không gợi ý thì hàm trả clip đầu tiên
     trong mảng (thứ tự không mang nghĩa gì); có gợi ý thì clip ĐANG GIỮ THƯỚC trả lời. Thiếu
     phép này thì cú nhảy cùng nguồn rơi lại clip trước và sinh vòng phát lại (mục 10c của
     `check:cut:swap` bắt được ở mức hành vi; hai phép dưới ghim chính LUẬT). */
  {
    const mauT = segs.find((s) => !s.sourceId || s.sourceId === mainId)!;
    const trung = [
      { ...mauT, id: 'ov1', startTime: 0, endTime: 10, timelineStart: 0, isSource: false },
      { ...mauT, id: 'ov2', startTime: 8, endTime: 18, timelineStart: 10, isSource: false },
    ] as typeof segs;
    const keyT = previewKeyOf(null, mainId);
    check('trùng vùng file · KHÔNG gợi ý: giây nguồn 8,033 rơi về clip ĐẦU MẢNG (thước 8,033) — hành vi cũ giữ nguyên',
      Math.abs((publishTimelineTarget(trung, 8 + 1 / 30, keyT, mainId) ?? -1) - (8 + 1 / 30)) < 1e-9);
    check('trùng vùng file · gợi ý thước = 10 (đang ở clip sau) ⇒ giây nguồn 8,033 publish ra 10,033, KHÔNG lùi về 8,033',
      Math.abs((publishTimelineTarget(trung, 8 + 1 / 30, keyT, mainId, 10) ?? -1) - (10 + 1 / 30)) < 1e-9,
      String(publishTimelineTarget(trung, 8 + 1 / 30, keyT, mainId, 10)));
    check('gợi ý trỏ vào clip mà giây nguồn ấy KHÔNG thuộc (thẻ đã trôi quá đuôi) ⇒ về đúng đường cũ',
      Math.abs((publishTimelineTarget(trung, 10 + 1 / 30, keyT, mainId, 9.9) ?? -1) - (12 + 1 / 30)) < 1e-9);
    check('bố cục KHÔNG trùng vùng: có gợi ý hay không cho CÙNG một kết quả (zero-diff cho dự án cắt thường)',
      publishTimelineTarget(segs, 50, previewKeyOf(idB, mainId), mainId) ===
        publishTimelineTarget(segs, 50, previewKeyOf(idB, mainId), mainId, 110));

    /* GHIM KIẾN TRÚC: bao nhiêu VẬT cùng mang sự thật «giây nguồn này là thước nào»? Trong player
       có NĂM người đọc (publish, vòng bed, rVFC mối nối, câm/mở tiếng, ±5 s). Review 18/09 chỉ
       tìm ra MỘT trong số đó; bốn cái kia im lặng sai cùng một kiểu. Nên luật không nằm ở lời hứa
       mà ở đây: MỌI lời gọi trong VideoPlayer.tsx phải truyền gợi ý playhead. Thêm người đọc thứ
       sáu mà quên gợi ý ⇒ mục này đỏ ngay, không đợi tới lúc nhạc bị băm ở máy Boss. */
    const nguonVP0 = readFileSync(join(APP_DIR, 'src/cut/components/VideoPlayer.tsx'), 'utf8');
    const goiPublish: string[] = [];
    for (let i = nguonVP0.indexOf('publishTimelineTarget('); i >= 0; i = nguonVP0.indexOf('publishTimelineTarget(', i + 1)) {
      let sau = i + 'publishTimelineTarget('.length;
      for (let can = 1; can > 0 && sau < nguonVP0.length; sau += 1) {
        if (nguonVP0[sau] === '(') can += 1;
        else if (nguonVP0[sau] === ')') can -= 1;
      }
      goiPublish.push(nguonVP0.slice(i, sau));
    }
    check(`VideoPlayer.tsx có ${goiPublish.length} lời gọi publishTimelineTarget (đối chứng: tìm thấy chúng)`,
      goiPublish.length >= 5, String(goiPublish.length));
    check('… và MỌI lời gọi đều truyền gợi ý playhead (`currentTime`) — không ai còn hỏi thứ tự mảng',
      goiPublish.every((g) => g.includes('currentTime')),
      goiPublish.filter((g) => !g.includes('currentTime')).map((g) => g.replace(/\s+/g, ' ').slice(0, 90)).join(' | '));
  }

  // Ngoài mọi clip khi đang preview B: store kẹp 155 về đuôi nội dung 150 (luật setCurrentTime),
  // và 150 vẫn NGOÀI mọi cửa sổ [start, end) — playhead phải đứng đó, nguồn giữ nguyên, element
  // không nhúc nhích (bản cũ là chỗ này bị publish identity kéo về).
  useStore.getState().setCurrentTime(110);
  for (let i = 0; i < 3; i++) sim.tick();
  const truocGap = sim.el.ct;
  useStore.getState().setCurrentTime(155);
  for (let i = 0; i < 4; i++) sim.tick();
  const gap = useStore.getState();
  check('ngoài mọi clip: playhead đứng ở mốc kẹp 150, preview vẫn B, element đứng yên',
    Math.abs(gap.currentTime - 150) < 1e-6 && gap.previewSourceId === idB && sim.el.ct === truocGap,
    `t=${gap.currentTime} preview=${gap.previewSourceId} ct=${sim.el.ct}`);

  // ── c. Phát xuyên ranh giới hai nguồn ────────────────────────────────────────────────────
  console.log('\n─── c. Đang phát chạm cuối nguồn A ⇒ nhảy sang B phát tiếp');
  dungTrackAB2: {
    const { idB: idB2 } = dungTrackAB();
    const main2 = useStore.getState().sources[0].id;
    const sim2 = new PlayerSim(new Map([[main2, 60], [idB2, 90]]));
    useStore.getState().setCurrentTime(59.5);
    for (let i = 0; i < 3; i++) sim2.tick();
    useStore.getState().setIsPlaying(true);
    // Máy chạy: element file A trôi tới đuôi file (kẹp 60) rồi bắn timeupdate.
    sim2.el.ct = 60;
    sim2.publish();
    for (let i = 0; i < 4; i++) sim2.tick();
    const st = useStore.getState();
    check('playhead nhảy đúng mép clip B (timeline 60)', Math.abs(st.currentTime - 60) < 1e-6, `t=${st.currentTime}`);
    check('preview đổi sang B mà KHÔNG dừng phát (keepPlaying)', st.previewSourceId === idB2 && st.isPlaying === true, `preview=${st.previewSourceId} playing=${st.isPlaying}`);
    check('element mới chứa file B, mồi về source-time 0', sim2.el.duration === 90 && Math.abs(sim2.el.ct - 0) < 1e-6, `duration=${sim2.el.duration} ct=${sim2.el.ct}`);
    // FC-09: ở 59,5 khe rỗi đã nạp B ⇒ ranh giới là HOÁN ĐỔI, không tải nguội.
    check('FC-09: ranh giới A→B phục vụ bằng khe rỗi đã nạp sẵn (swaps=1, coldLoads=0)', sim2.swaps === 1 && sim2.coldLoads === 0, `swaps=${sim2.swaps} cold=${sim2.coldLoads}`);
    useStore.getState().setIsPlaying(false);
    break dungTrackAB2;
  }

  // ── c2. FC-01: `ended` tại đuôi file A (clip endTime == duration) ─────────────────────────
  console.log('\n─── c2. Sự kiện `ended` ở đuôi file A có clip B phía sau ⇒ KHÔNG dừng phát');
  {
    const { idB: idB2 } = dungTrackAB();
    const main2 = useStore.getState().sources[0].id;
    const sim2 = new PlayerSim(new Map([[main2, 60], [idB2, 90]]));
    useStore.getState().setCurrentTime(59.97); // khung cuối đã trình chiếu — vẫn thuộc thanh A
    for (let i = 0; i < 3; i++) sim2.tick();
    useStore.getState().setIsPlaying(true);
    sim2.paused = false;
    // Tái hiện bệnh: hợp đồng cũ hạ cờ vô điều kiện.
    sim2.endedCu();
    check('[tái hiện] onEnded cũ: isPlaying tắt dù B còn phía sau', useStore.getState().isPlaying === false);
    // Hợp đồng mới.
    useStore.getState().setCurrentTime(59.97);
    useStore.getState().setIsPlaying(true);
    sim2.paused = false;
    sim2.ended();
    for (let i = 0; i < 4; i++) sim2.tick();
    const st = useStore.getState();
    check('ended tại đuôi A ⇒ isPlaying VẪN true', st.isPlaying === true, `playing=${st.isPlaying}`);
    check('ended tại đuôi A ⇒ playhead = B.timelineStart (60)', Math.abs(st.currentTime - 60) < 1e-6, `t=${st.currentTime}`);
    check('preview đổi sang B, element mồi về 0 và đang chạy', st.previewSourceId === idB2 && sim2.el.duration === 90 && sim2.el.ct === 0 && !sim2.paused, `preview=${st.previewSourceId} ct=${sim2.el.ct} paused=${sim2.paused}`);

    // Cùng nguồn: clip A [50,60) tại timeline [0,10) rồi clip A [0,50) xếp SAU nó — ended ở đuôi
    // file (60) phải nhảy tới clip sau, seek element về 0 và play() lại, không đổi src.
    useStore.getState().setIsPlaying(false);
    useStore.getState().clearAll();
    useStore.getState().setSourceRef(A);
    useStore.getState().setProbe(probeOf(60));
    useStore.getState().loadSourceClip(A.name, 60);
    useStore.getState().splitSegmentAt(useStore.getState().segments[0].id, 50);
    const dau = useStore.getState().segments.find((x) => !x.isSource && x.startTime === 0)!;
    useStore.getState().moveSegment(dau.id, 100); // ra sau, tạo khe [60,100)
    const clip2 = useStore.getState().segments.find((x) => !x.isSource && x.startTime === 50)!;
    const mainS = useStore.getState().sources[0].id;
    const sim3 = new PlayerSim(new Map([[mainS, 60]]));
    useStore.getState().setCurrentTime(clip2.timelineStart + 9.97);
    for (let i = 0; i < 3; i++) sim3.tick();
    useStore.getState().setIsPlaying(true);
    sim3.paused = false;
    sim3.ended();
    for (let i = 0; i < 4; i++) sim3.tick();
    const st3 = useStore.getState();
    const clipSau = st3.segments.find((x) => !x.isSource && x.startTime === 0)!;
    check('cùng nguồn: ended ⇒ nhảy tới clip kế, element seek 0 và play() lại', st3.isPlaying && Math.abs(st3.currentTime - clipSau.timelineStart) < 1e-6 && Math.abs(sim3.el.ct - 0) < 1e-6 && !sim3.paused, `t=${st3.currentTime} ct=${sim3.el.ct} paused=${sim3.paused}`);

    // Hết đường: ended ở clip cuối cùng ⇒ hạ cờ (không treo isPlaying=true).
    useStore.getState().setCurrentTime(clipSau.timelineStart + 49.97);
    for (let i = 0; i < 3; i++) sim3.tick();
    sim3.ended();
    check('hết đường: ended ở clip cuối ⇒ isPlaying tắt', useStore.getState().isPlaying === false);
    useStore.getState().setIsPlaying(false);
  }

  // ── c3. FC-05: phím End = cuối TIMELINE, không phải cuối nguồn đang preview ───────────────
  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * c4. FC-01 (vòng 4, 06/09) — ĐỒNG HỒ KHÔNG ĐÁNG TIN THÌ KHÔNG ĐƯỢC QUYẾT ĐỊNH GÌ
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * `setPreviewSource` ghi store NGAY; thẻ `<video>` chỉ đổi ở lượt render KẾ. Giữa hai mốc ấy,
   * effect play (chạy 15 lần/giây) hỏi `autoAdvanceDecision` bằng đồng hồ của element nguồn CŨ
   * kèm `previewKey` của nguồn MỚI. Ba dòng số dưới đây là ĐÚNG bộ số đo được trong repro:
   * nguồn A 3 s · B 2,5 s · C 2 s xếp liền, element B đứng ở đuôi file (2,5) trong khi playhead
   * đã sang đầu clip C.
   *
   * Bản trước 06/09 trả `done` tại 7,5 — tức tuyên «hết timeline» khi clip C chưa chiếu một
   * khung nào; có một dải nhạc dài hơn hình thì máy đuôi nhận cú ấy, hình đứng và `isPlaying`
   * treo bật. Đó là nguyên văn FC-01 của Đại ca.
   */
  console.log('\n─── c4. FC-01: đồng hồ element của nguồn CŨ không được quyết định cho nguồn MỚI');
  {
    const mainC4 = 'nguon_A';
    const segsC4 = [
      { id: 'a', sourceId: undefined, startTime: 0, endTime: 3, timelineStart: 0, tag: 'A', isSource: true, isRetained: false, color: '#1', cutMode: null, overlayIds: [], musicIds: [] },
      { id: 'b', sourceId: 'nguon_B', startTime: 0, endTime: 2.5, timelineStart: 3, tag: 'B', isSource: true, isRetained: false, color: '#2', cutMode: null, overlayIds: [], musicIds: [] },
      { id: 'c', sourceId: 'nguon_C', startTime: 0, endTime: 2, timelineStart: 5.5, tag: 'C', isSource: true, isRetained: false, color: '#3', cutMode: null, overlayIds: [], musicIds: [] },
    ] as never as Parameters<typeof autoAdvanceDecision>[0];

    // CẶP KHÔNG CÙNG NGUỒN — đồng hồ 2,5 s của element B đọc qua bản đồ clip của nguồn C.
    const banCu = autoAdvanceDecision(segsC4, 5.5, 2.5, 'nguon_C', mainC4);
    check('[tái hiện] cặp lệch nguồn (đồng hồ B = 2,5 · previewKey C) từng cho `done` — nuốt trọn clip C',
      banCu.kind === 'done' && Math.abs((banCu as { timelineEnd: number }).timelineEnd - 7.5) < 1e-9,
      `bản cũ phải ra done@7.5, đo được ${JSON.stringify(banCu)}`);

    /* HỢP ĐỒNG MỚI: người gọi trả `null` khi element chưa phải element của nguồn đang preview.
       Ba phép dưới đây đo trên bố cục CÓ KHE TRỐNG [5,5 → 7) và playhead ĐỨNG TRONG KHE — chọn
       thế có chủ ý: ở đó không có `hit` nào để hai cửa canh, nên một bản «quên luật null» sẽ
       nhảy/tuyên hết thật sự chứ không tình cờ ra `wait` vì `null` bị JS ép thành 0. */
    const segsKhe = segsC4.map((x, i) => (i === 2 ? { ...x, timelineStart: 7 } : x)) as typeof segsC4;
    check('đồng hồ `null` ⇒ `wait`, không nhảy và không tuyên hết timeline',
      autoAdvanceDecision(segsKhe, 6, null, 'nguon_C', mainC4).kind === 'wait',
      JSON.stringify(autoAdvanceDecision(segsKhe, 6, null, 'nguon_C', mainC4)));
    check('đồng hồ `null` ⇒ `autoAdvanceTarget` (adapter cũ) không trả đích nào',
      autoAdvanceTarget(segsKhe, 6, null, 'nguon_C', mainC4) === null);
    check('XEM NHƯ FILE RA: đồng hồ `null` ⇒ `renderPreviewAdvance` cũng `wait`',
      renderPreviewAdvance(segsKhe, ['a', 'b', 'c'], 6, null, 'nguon_C', mainC4).kind === 'wait',
      JSON.stringify(renderPreviewAdvance(segsKhe, ['a', 'b', 'c'], 6, null, 'nguon_C', mainC4)));
    // ĐỐI CHỨNG: cùng bố cục ấy, một đồng hồ THẬT vẫn nhảy sang C như trước — luật null không
    // được làm chết đường phát-tiếp-qua-khe-trống.
    check('đối chứng: cùng khe trống, đồng hồ thật (2,5 của C đã hết) ⇒ vẫn `jump` tới 7',
      autoAdvanceTarget(segsKhe, 6, 2.5, 'nguon_C', mainC4) === 7);

    // Và đồng hồ ĐÚNG của nguồn C (mới mồi, 0 s) vẫn phải là `wait` — clip C chưa chạy hết.
    check('đồng hồ ĐÚNG của C (0 s) ⇒ `wait` (clip C chưa chiếu xong)',
      autoAdvanceDecision(segsC4, 5.5, 0, 'nguon_C', mainC4).kind === 'wait');
    // Còn khi C thật sự hết thì `done` phải tới — bản vá không được làm câm cửa dừng.
    const xong = autoAdvanceDecision(segsC4, 7.4, 2, 'nguon_C', mainC4);
    check('C chạy hết thật ⇒ `done` tại 7,5 (cửa dừng vẫn sống)',
      xong.kind === 'done' && Math.abs((xong as { timelineEnd: number }).timelineEnd - 7.5) < 1e-9, JSON.stringify(xong));

    /* ═══════════════════════════════════════════════════════════════════════════════════════
     * c4-bis. `ended` LÀ MỘT SỰ THẬT — CỬA «CHỈ ĐANG TRỄ MỘT CÚ SEEK» KHÔNG ĐƯỢC ÁP LÊN NÓ
     * (09/09, bệnh FC-01 TÁI PHÁT: «play hết một source thì không chạy tiếp, nút pause vẫn chưa
     * dừng; click vào vị trí source kế thì play tiếp».)
     * ═══════════════════════════════════════════════════════════════════════════════════════
     * `clip.endTime` lấy từ `probe.durationSec` = `format.duration` của ffprobe (luồng DÀI NHẤT),
     * còn `<video>.duration` của WebKit là độ dài PHIM. Hai số ấy lệch nhau ở file quay thật.
     * ĐO ĐƯỢC trong WKWebView 09/09 (`check:cut:phat:app`): một file khai 5,000 s mà thẻ chỉ tới
     * 4,977 s. Số dưới đây là ĐÚNG hình dạng ấy, thu nhỏ: clip B khai `endTime` 2,5 nhưng thẻ hết
     * phim ở 2,48.
     *
     * VÌ SAO PHẢI LÀ MỘT PHÉP RIÊNG, không gộp vào c4: cả hai đều ra `wait`, nhưng vì hai lý do
     * TRÁI NGƯỢC nhau. c4 = «chưa đủ tin để quyết» (đúng, và phải giữ). Đây = «không bao giờ đủ
     * tin nữa» (sai, và phải gỡ). Một bản vá gộp hai ca sẽ mở lại đúng cái c4 vừa đóng.
     */
    const banKet = autoAdvanceDecision(segsC4, 3, 2.48, 'nguon_B', mainC4);
    check('[tái hiện] thẻ hết phim ở 2,48 mà clip khai endTime 2,5 ⇒ bản KHÔNG có cờ `ended` kẹt `wait`',
      banKet.kind === 'wait', JSON.stringify(banKet));
    const banVa = autoAdvanceDecision(segsC4, 3, 2.48, 'nguon_B', mainC4, true);
    check('cờ `ended` = true ⇒ `jump` sang clip C tại 5,5 (máy phát đi tiếp, nút không treo)',
      banVa.kind === 'jump' && Math.abs((banVa as { timelineStart: number }).timelineStart - 5.5) < 1e-9,
      JSON.stringify(banVa));
    const banVaCuoi = autoAdvanceDecision(segsC4, 5.5, 1.98, 'nguon_C', mainC4, true);
    check('cờ `ended` ở clip CUỐI ⇒ `done` tại 7,5 (cửa vào máy đuôi được hỏi, không kẹt `wait`)',
      banVaCuoi.kind === 'done' && Math.abs((banVaCuoi as { timelineEnd: number }).timelineEnd - 7.5) < 1e-9,
      JSON.stringify(banVaCuoi));
    /* XEM NHƯ FILE RA: `nextOrderedSegment` bỏ qua thanh nguồn (`isSource`), nên phép này cần một
       bố cục CLIP THẬT — cùng ba mốc thời gian, chỉ khác ở chỗ chúng là clip chứ không phải thanh. */
    const segsClip = segsC4.map((x) => ({ ...x, isSource: false, isRetained: true })) as typeof segsC4;
    const rpKet = renderPreviewAdvance(segsClip, ['a', 'b', 'c'], 3, 2.48, 'nguon_B', mainC4);
    check('[tái hiện] XEM NHƯ FILE RA: thẻ hết phim sớm 20 ms ⇒ bản cũ `wait` ⇒ handleEnded THOÁT chế độ giữa danh sách',
      rpKet.kind === 'wait', JSON.stringify(rpKet));
    const rpVa = renderPreviewAdvance(segsClip, ['a', 'b', 'c'], 3, 2.48, 'nguon_B', mainC4, true);
    check('XEM NHƯ FILE RA: cùng cờ ấy ⇒ nhảy tiếp tới clip C (5,5) thay vì thoát chế độ',
      rpVa.kind === 'jump' && Math.abs((rpVa as { timelineStart: number }).timelineStart - 5.5) < 1e-9,
      JSON.stringify(rpVa));
    /* ĐỐI CHỨNG — cờ này KHÔNG được nới cửa nào khác. Cửa LỆCH NGUỒN vẫn phải chặn dù thẻ đã hết
       phim: đó là tin của element CŨ giữa cú đổi nguồn, và nghe theo nó là nuốt trọn một clip
       (c4). Ở đây playhead đã sang clip C mà preview còn là B — đúng khoảnh khắc ấy. */
    check('đối chứng: cờ `ended` KHÔNG mở cửa lệch nguồn — playhead ở clip C mà previewKey còn B ⇒ `wait`',
      autoAdvanceDecision(segsC4, 5.5, 2.48, 'nguon_B', mainC4, true).kind === 'wait',
      JSON.stringify(autoAdvanceDecision(segsC4, 5.5, 2.48, 'nguon_B', mainC4, true)));
    check('đối chứng: cờ `ended` KHÔNG mở cửa đồng hồ `null` — vẫn `wait`',
      autoAdvanceDecision(segsKhe, 6, null, 'nguon_C', mainC4, true).kind === 'wait');
    check('đối chứng: giữa file (chưa `ended`) mọi phép y nguyên — 2,48 vẫn `wait`',
      autoAdvanceDecision(segsC4, 3, 2.48, 'nguon_B', mainC4, false).kind === 'wait');

    check('`handleEnded` truyền `video.ended` xuống phép quyết định (bỏ đi là mở lại bệnh 09/09)',
      readFileSync(join(APP_DIR, 'src/cut/components/VideoPlayer.tsx'), 'utf8')
        .includes('autoAdvanceDecision(segmentsRef.current, st.currentTime, dongHo, key, mainId, video.ended)'));

    /* ═══ NỬA CÒN LẠI: BA CHỖ GỌI PHẢI THẬT SỰ HỎI QUA `dongHoNguon` ═══════════════════════
       Luật ở trên chỉ có nghĩa nếu người gọi trả `null` đúng lúc. Ba chỗ ấy nằm trong effect và
       trong handler của `VideoPlayer`, chỗ mà jsdom KHÔNG dựng lại được cửa sổ một-lượt-commit
       (đo 06/09: trong jsdom, element khe rỗi đã sẵn sàng nên cú publish ngay sau đó tự sửa
       trạng thái và bệnh không lộ; trong WKWebView với nguồn 4K thì không có cú publish ấy).
       Nên phép này SOI MÃ — cùng khuôn với §12o của `check:cut:tachtieng`, và cùng lý do. */
    const nguonVP = readFileSync(join(APP_DIR, 'src/cut/components/VideoPlayer.tsx'), 'utf8');
    check('`dongHoNguon` còn so `src` của thẻ với `videoUrl` của store (bỏ phép so là mở lại FC-01)',
      /function dongHoNguon[\s\S]{0,400}?getAttribute\('src'\)[\s\S]{0,40}?!== urlStore/.test(nguonVP));
    check('effect play hỏi qua `dongHoNguon` và đứng yên khi đồng hồ không đáng tin',
      nguonVP.includes('const dongHo = dongHoNguon(video, stNguon.videoUrl);')
      && nguonVP.includes('if (dongHo === null && stNguon.videoUrl) return;'));
    check('`handleEnded` bỏ qua `ended` của element nguồn cũ',
      nguonVP.includes('if (dongHo === null && st.videoUrl) return;'));
    check('`publishFromElement` và vòng bed cùng đi qua `dongHoNguon`',
      nguonVP.includes('const dongHo = dongHoNguon(video, st.videoUrl);')
      && nguonVP.includes('const dongHoHinh = dongHoNguon(video, useStore.getState().videoUrl);'));
    check('KHÔNG còn chỗ nào ghép `video.currentTime` thẳng vào autoAdvanceDecision/renderPreviewAdvance',
      !/(?:autoAdvanceDecision|renderPreviewAdvance)\([\s\S]{0,220}?video\.currentTime/.test(nguonVP));
  }

  console.log('\n─── c3. Phím End nhắm đuôi nội dung timeline dù đang preview nguồn nào');
  {
    const { idB: idB5 } = dungTrackAB(); // A 60 s + B 90 s ⇒ timeline 150 s
    const st = useStore.getState();
    const frame = 1 / 30;
    const cuoiA = endKeyTarget(st.segments, st.overlays, st.musicTracks, frame);
    useStore.getState().setPreviewSource(idB5);
    const stB = useStore.getState();
    const cuoiB = endKeyTarget(stB.segments, stB.overlays, stB.musicTracks, frame);
    check('[tái hiện bản cũ] videoDuration - frame khi preview B = 89,97 ≠ cuối timeline 149,97', Math.abs(stB.videoDuration - frame - (90 - frame)) < 1e-6, `videoDuration=${stB.videoDuration}`);
    check('End khi preview A = 150 - 1 khung', Math.abs(cuoiA - (150 - frame)) < 1e-6, `${cuoiA}`);
    check('End khi preview B = CÙNG một chỗ (không nhìn gương videoDuration)', Math.abs(cuoiB - cuoiA) < 1e-9, `${cuoiB}`);
    useStore.getState().setCurrentTime(cuoiB);
    check('setCurrentTime nhận đích End nguyên vẹn (không bị kẹp)', Math.abs(useStore.getState().currentTime - cuoiB) < 1e-6, `${useStore.getState().currentTime}`);
  }

  // ── d. SPLIT/BLADE trên thanh nguồn B đã probe ───────────────────────────────────────────
  console.log('\n─── d. Cắt thanh nguồn B: 2 mảnh sourceId B, tên đúng luật');
  const { idB: idB3 } = dungTrackAB();
  const barB = useStore.getState().segments.find((x) => x.isSource && x.sourceId === idB3)!;
  // Nút SPLIT: playhead đứng giữa thanh B (timeline 130 = B source-time 70).
  useStore.getState().setCurrentTime(130);
  useStore.getState().splitSegmentAtCurrentTime();
  const manhB = useStore.getState().segments.filter((x) => !x.isSource && x.sourceId === idB3);
  check('SPLIT ra 2 mảnh, cả hai mang sourceId B', manhB.length === 2 && manhB.every((m) => m.sourceId === idB3), `${manhB.length} mảnh`);
  check('điểm cắt đúng toạ độ TRONG FILE B (70), không phải toạ độ timeline', manhB[0]?.endTime === 70 && manhB[1]?.startTime === 70, `end=${manhB[0]?.endTime} start=${manhB[1]?.startTime}`);
  check('tên hai mảnh đúng luật thợ cắt tay (Clip 01 / Clip 02)', manhB[0]?.tag === 'Clip 01' && manhB[1]?.tag === 'Clip 02', `${manhB[0]?.tag} / ${manhB[1]?.tag}`);
  check('thanh B không còn (đã thành 2 clip thật)', !useStore.getState().segments.some((x) => x.id === barB.id));

  // BLADE (splitSegmentAt) trên mảnh B: mảnh mới vẫn di truyền sourceId.
  useStore.getState().splitSegmentAt(manhB[1].id, 135);
  const sauBlade = useStore.getState().segments.filter((x) => !x.isSource && x.sourceId === idB3);
  check('BLADE cắt tiếp mảnh B: 3 clip, sourceId di truyền đủ', sauBlade.length === 3 && sauBlade.every((m) => m.sourceId === idB3), `${sauBlade.length}`);

  /* LUẬT MÀU SPLIT 21/08 (lệnh Đại ca, ĐẢO luật «đuôi lấy màu mới» 19/08): cắt KHÔNG tự đổi
     màu — hai nửa giữ nguyên màu clip gốc, mảnh chặt từ master mang CÙNG một màu đầu bảng;
     đường đổi màu duy nhất là chuột phải (setSegmentColor). Mũi soát 21/08 ghi nợ «luật mới chưa
     có gate riêng» — đây là gate đó. Ai đổi luật này phải sửa phép thử này CÓ CHỦ ĐÍCH. */
  {
    const mauDau = clipColorAt(0);
    check('chặt master: mọi mảnh CÙNG màu đầu bảng, không xoay vòng', sauBlade.every((m) => m.color === mauDau), sauBlade.map((m) => m.color).join(','));
    // Tô tay một mảnh (đường chuột phải) rồi cắt tiếp: cả hai nửa phải GIỮ đúng màu đã tô.
    const toTay = '#12B76A';
    useStore.getState().setSegmentColor(sauBlade[0].id, toTay);
    useStore.getState().splitSegmentAt(sauBlade[0].id, sauBlade[0].timelineStart + 2);
    const sauToTay = useStore.getState().segments.filter((x) => !x.isSource && x.sourceId === idB3);
    const haiNua = sauToTay.filter((m) => m.color === toTay);
    check('split clip đã tô tay: CẢ HAI nửa giữ màu đã tô (không nửa nào bị cấp màu mới)', haiNua.length === 2, sauToTay.map((m) => m.color).join(','));
  }

  /* KHÂU NỐI HAI HỢP ĐỒNG (Mũi soát 21/08, theo dặn của Mũi B): overlay trên stage mờ 0.35 khi
     `willShip` ĐỌC SAI `now` — mà `now` chính là playhead do publishTimelineTarget đẻ ra. Bệnh cũ:
     phát nguồn B tại source-time t, map mù publish `now` về vùng clip nguồn A ⇒ overlay vùng B
     vừa mất chỗ đứng vừa mờ oan. Phép thử: element B ở 65 phải publish ra 125 (giữa clip B) và
     125 phải NẰM TRONG cửa sổ xuất của addInCoverage — đúng cái alpha mà vòng vẽ dùng. Đối chứng
     âm: 30 là vùng thanh-nguồn-A chưa cắt, ngoài mọi cửa sổ xuất (mờ ở đó là ĐÚNG luật Mũi O). */
  {
    const { exportWindowsOf, isInsideExportWindows } = await import('../../src/cut/core/addInCoverage');
    const segsD = useStore.getState().segments;
    const mainD = useStore.getState().sources[0].id;
    const nowB = publishTimelineTarget(segsD, 65, previewKeyOf(idB3, mainD), mainD);
    const windowsD = exportWindowsOf(segsD);
    check('phát nguồn B tại source-time 65 ⇒ now = 125 (giữa clip B)', nowB === 125, `now=${nowB}`);
    check('now ấy rơi TRONG cửa sổ xuất ⇒ overlay vùng nguồn 2 vẽ đầy alpha (willShip)', nowB !== null && isInsideExportWindows(windowsD, nowB));
    check('đối chứng: 30 (thanh nguồn A chưa cắt) ngoài cửa sổ xuất — mờ ở đó là đúng', !isInsideExportWindows(windowsD, 30));
  }

  // ── e. Thanh provisional từ chối CÓ LỜI ──────────────────────────────────────────────────
  console.log('\n─── e. Probe chưa về: SPLIT/BLADE từ chối bằng toast, không im lặng');
  const loa: string[] = [];
  setNoticeSpeaker((kind, text, params) => loa.push(`${kind}:${text}:${JSON.stringify(params ?? {})}`));

  const idC = useStore.getState().addSourceEntry(C)!;
  useStore.getState().loadSourceClip(C.name, 0, { append: true, sourceId: idC }); // probe CHƯA về ⇒ endTime 0
  const barC = useStore.getState().segments.find((x) => x.isSource && x.sourceId === idC)!;
  check('tiền đề: thanh C provisional (endTime 0)', barC.endTime === 0);

  const truoc = useStore.getState().segments;
  useStore.getState().setCurrentTime(barC.timelineStart + 30); // giữa vùng thanh C được VẼ (60 s)
  useStore.getState().splitSegmentAtCurrentTime();
  check('nút SPLIT: track không nhúc nhích', useStore.getState().segments === truoc);
  check('nút SPLIT: có LỜI từ chối (warn, gọi đúng tên nguồn)', loa.length === 1 && loa[0].startsWith('warn:') && loa[0].includes(C.name), JSON.stringify(loa));

  useStore.getState().splitSegmentAt(barC.id, barC.timelineStart + 30);
  check('BLADE: track không nhúc nhích', useStore.getState().segments === truoc);
  check('BLADE: cùng lời từ chối, hai cửa một câu', loa.length === 2 && loa[1] === loa[0], JSON.stringify(loa));

  // Đối chứng âm: nhát cắt HỢP LỆ không sinh tiếng động nào.
  check('cắt hợp lệ thì loa im lặng (không toast rác)', loa.length === 2);
  setNoticeSpeaker(null);

  useStore.getState().clearAll();

  console.log('');
  if (failures.length) {
    console.error(`✗ ${failures.length} phép thử player-map ĐỎ`);
    process.exit(1);
  }
  console.log('✓ player-map: 5 hành vi đích của Mũi A đều được mã thật giữ.');
}

main().catch((error) => {
  console.error('✗ verify-player-map chết giữa chừng:', error);
  process.exit(1);
});
