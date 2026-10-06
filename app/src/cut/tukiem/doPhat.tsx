/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * ĐO PHÁT LIÊN TỤC QUA NHIỀU NGUỒN — TRONG WEBVIEW THẬT CỦA APP (06/09, mũi PHÁT · FC-01/02/03)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO FILE NÀY TỒN TẠI. Đại ca báo ba việc trong cùng một cú bấm PLAY trên bản cài 2.5:
 *   · FC-01 — nhiều source, bấm Play, chạy hết source ĐẦU thì hình đứng mà nút vẫn như đang phát;
 *   · FC-02 — có thêm một file nhạc ngoài thì nhạc chạy thêm 1–2 giây rồi LẶP quanh chỗ ấy;
 *   · FC-03 — cầm REC lướt nhanh qua nhiều source thì giật và hiện màn chờ «Opening preview…».
 *
 * VÀ VÌ SAO KHÔNG ĐỂ GATE JSDOM TRẢ LỜI. §L-10/§L-12 của `BAY-NATIVE.md` đã trả giá hai lần
 * cho đúng câu hỏi này: jsdom coi `currentTime` như một Ô NHỚ, `play()` không bao giờ bị từ chối,
 * và một thẻ `<video>` ở đó không có ĐỒNG HỒ. Cả ba mục trên đều là chuyện của đồng hồ và của độ
 * trễ — đo bằng jsdom là đo một app khác. Đo được 06/09 khi dựng mũi này: trong jsdom, khe rỗi
 * luôn sẵn sàng nên ngay sau mối nối có một cú publish tự sửa trạng thái và bệnh KHÔNG lộ; trong
 * WKWebView với nguồn thật thì cú publish ấy không tới.
 *
 * Đường đi dùng lại nguyên cơ chế `check:cut:bed:app` (04/09): `SKY_SELFTEST=1` ⇒ app không mở
 * giao diện, nó lái webview `main` sang `/index.html?kichban=phat` rồi nộp JSON qua
 * `tu_kiem_ket_qua`. Ở đây mount `VideoPlayer` THẬT + store THẬT — chủ sở hữu duy nhất của
 * transport, của máy đuôi và của vòng rAF bed.
 *
 * ═══ KỊCH BẢN — ĐÚNG CHUỖI CỬ CHỈ CỦA ĐẠI CA ═════════════════════════════════════════════════
 *   1. nạp N nguồn độ dài khác nhau qua đúng đường app nạp (`sourcePlaybackUrl` ⇒ `asset://`),
 *      nối tiếp nhau trên thước như khi Đại ca thả nhiều file;
 *   2. thêm MỘT file nhạc ngoài dài hơn cả ba (đúng dàn cảnh FC-02, chỉ ở lượt BA nguồn);
 *   3. PLAY từ giây 0, chụp mốc mỗi 100 ms cho tới khi qua HẾT các mối nối và tới cuối thước;
 *   4. rồi PAUSE và LƯỚT REC nhanh đi–về qua cả ba nguồn, chụp mốc mỗi bước (FC-03).
 *
 * ═══ 09/09 — NHIỀU HƠN BA NGUỒN (bệnh TÁI PHÁT khi Boss thả hơn sáu file) ════════════════════
 * Boss báo lại đúng triệu chứng FC-01 sau khi trần `MAX_SOURCES = 6` được gỡ. Gate cũ chỉ dựng
 * BA nguồn, nên nếu bệnh chỉ nổ từ nguồn thứ tư trở đi thì nó vĩnh viễn không thấy. Trang này nay
 * chạy NHIỀU LƯỢT trong CÙNG một lần mở app — danh sách số nguồn do người gọi truyền qua nhánh
 * fixture `soNguon` — và lượt BA NGUỒN chạy cả ở ĐẦU lẫn ở CUỐI:
 *   · lượt đầu = đối chứng dương (cấu hình đã biết là xanh phải xanh, không thì máy đo hỏng);
 *   · lượt cuối = tách «lỗi theo SỐ NGUỒN» khỏi «lỗi theo TÍCH LUỸ»: ba nguồn chạy sau lượt mười
 *     sáu nguồn mà vẫn xanh ⇒ không phải rác tích luỹ; đỏ ⇒ là rác tích luỹ, không phải số nguồn.
 *
 * Người gọi (`scripts/tukiem/chay-do-phat.mjs`) phán trên bảng mốc; trang này chỉ ĐO và NỘP —
 * cùng luật với `doBed.tsx`, và cùng lý do: một trang đo tự phán là một trang đo tự bào chữa.
 */
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { VideoPlayer } from '../components/VideoPlayer';
import { engine, sourcePlaybackUrl } from '../engine';
import { useStore } from '../store/useStore';
import type { SourceRef } from '../engine/types';

interface NhanhDo {
  nhanh: string;
  path: string;
}
interface CauHinhTuKiem {
  fixtures: NhanhDo[] | unknown;
}

/** Một mốc đo — đủ để người gọi dựng lại toàn cảnh mà không phải đoán gì. */
interface Moc {
  pha: string;
  /** ms kể từ đầu pha. */
  t: number;
  playhead: number;
  dangPhat: boolean;
  /** Tên nguồn đang preview — chứng cứ «đã sang source kế». */
  nguon: string;
  vidCt: number | null;
  vidPaused: boolean | null;
  vidRs: number | null;
  bedCt: number | null;
  bedPaused: boolean | null;
  /** Máy đuôi (khung đen) đang chạy. */
  duoi: boolean;
  /** Sân khấu đang nói «Opening preview…» / «Đang mở video gốc…». */
  manCho: boolean;
  /**
   * ═══ BA CỘT CHẨN ĐOÁN CỦA LƯỢT 09/09 ════════════════════════════════════════════════════
   * `khop` là cột quan trọng nhất: `src` của thẻ ĐANG HOẠT ĐỘNG có đúng là `videoUrl` của store
   * không. `dongHoNguon()` — chốt chặn của cả bản vá FC-01 — trả `null` khi hai vế lệch, và effect
   * play khi ấy ĐỨNG YÊN cả lượt (không `play()`). Lệch một lượt commit là đúng thiết kế; lệch
   * MÃI là đúng triệu chứng Boss tả (hình đứng, nút vẫn sáng). `null` = chưa có thẻ nào.
   * `soThe` đếm thẻ `<video>` đang mount (FC-09 hứa ĐÚNG HAI, không nhiều hơn theo số nguồn).
   * `coUrl` = nguồn đang preview đã có `url` chưa — `url: null` ⇒ `videoUrl: ''` ⇒ không thẻ nào.
   */
  khop: boolean | null;
  soThe: number;
  coUrl: boolean;
  /**
   * ĐỐI CHỨNG NHỊP (R09, 24/09) — số nhịp rAF TÍCH LUỸ từ lúc bàn đo mount, và trang có đang ẨN / có tiêu điểm không.
   * Lượt 2.6 đầu tiên chụp 67 mốc/29 s (hẹn 100 ms/mốc) trong một cửa sổ không được kích hoạt — bộ hẹn giờ bị ghìm —
   * và người lái đọc đó thành «hình đứng». Người lái hỏi ba cột này TRƯỚC khi phán; thiếu nhịp ⇒ «không đo được».
   */
  raf: number;
  an: boolean;
  focus: boolean;
}

/** Kết quả một lượt phát qua N nguồn. */
interface LuotPhat {
  soNguon: number;
  /** Thứ tự chạy trong phiên (1-based) — để tách «theo số nguồn» khỏi «theo tích luỹ». */
  thuTu: number;
  /** `dung` = máy phát tự hạ `isPlaying`; `hetHan` = bàn đo cắt ngang (KHÔNG được đọc là bệnh). */
  ketThuc: string;
  nguon: string[];
  daiNguon: number[];
  tongHinh: number;
  moiNoi: number[];
  moc: Moc[];
}

const ngu = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
const so = (v: number | undefined | null): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(3)) : null;

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}

export async function chayDoPhat(): Promise<void> {
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      console.error('[PHAT-PROBE] không nộp được kết quả', e);
    }
  };
  // Test-only interception: retain exact backward audio seeks, not just 100 ms samples.
  // This page has an isolated profile; restore the native descriptor on every exit.
  const proto = HTMLMediaElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'currentTime');
  const bedSeeks: Array<{ wallMs: number; from: number; to: number; playhead: number; stack: string }> = [];
  if (descriptor?.get && descriptor.set && descriptor.configurable) {
    const get = descriptor.get;
    const set = descriptor.set;
    Object.defineProperty(proto, 'currentTime', {
      ...descriptor,
      set(this: HTMLMediaElement, target: number) {
        const before = get.call(this) as number;
        if (this instanceof HTMLAudioElement && useStore.getState().isPlaying
            && before - target > 0.08 && bedSeeks.length < 200) {
          bedSeeks.push({ wallMs: performance.now(), from: before, to: target,
            playhead: useStore.getState().currentTime, stack: new Error().stack ?? '' });
        }
        set.call(this, target);
      },
    });
  }
  try {
    const result = await doThat(core) as Record<string, unknown>;
    await nop({ ...result, bedSeeks });
  } catch (e) {
    await nop({ ok: false, loi: String(e instanceof Error ? e.stack || e.message : e), bedSeeks });
  } finally {
    if (descriptor) Object.defineProperty(proto, 'currentTime', descriptor);
  }
}

/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * TIỀN TRẠM: HAI CON SỐ ĐỘ DÀI CỦA CÙNG MỘT FILE — `ffprobe` NÓI GÌ, `<video>` NÓI GÌ
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Đây là phép đo của MỘT cơ chế cụ thể, không phải một cột thống kê cho vui.
 *
 * `loadSourceClip(ten, dai)` lấy `dai` từ `probe.durationSec`, mà `probe.durationSec` đọc thẳng
 * `format.duration` của ffprobe (`parseProbeOutput` ở engine/ffmpegArgs.ts) — tức luồng DÀI NHẤT trong file.
 * `<video>.duration` của WebKit là độ dài PHIM. Với file quay thật hai số ấy lệch nhau rất
 * thường: tiếng dài hơn hình, 29,97 fps, edit list của B-frame, một track WebKit không giải mã.
 *
 * Lệch theo chiều `probe > thẻ` là một cái bẫy CHẾT NGƯỜI chứ không phải một sai số làm tròn:
 * clip khai `endTime = probe`, thẻ chạy hết phim rồi dừng ở `duration` NHỎ HƠN, và
 * `autoAdvanceDecision` đọc `elementSourceSec < hit.segment.endTime - 1e-3` ⇒ trả `wait` — mãi
 * mãi. `wait` nghĩa là «element chỉ đang trễ một cú seek, đừng cướp cò», nhưng ở đây element sẽ
 * KHÔNG BAO GIỜ tới nơi. Máy phát đứng ngay mép nguồn, `isPlaying` treo bật: đúng nguyên văn lời
 * Boss tả. Nên hai con số này phải được ĐO chứ không được suy.
 */
async function doHaiDoDai(hinh: NhanhDo[]): Promise<Array<{ ten: string; probe: number | null; the: number | null }>> {
  const ra: Array<{ ten: string; probe: number | null; the: number | null }> = [];
  for (const f of hinh) {
    const ten = f.path.split('/').pop() || f.path;
    const ref: SourceRef = { path: f.path, name: ten, sizeBytes: 0 } as SourceRef;
    const [url, probe] = await Promise.all([
      sourcePlaybackUrl(ref).catch(() => null),
      engine.probe(ref).catch(() => null),
    ]);
    let the: number | null = null;
    if (url) {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.muted = true;
      v.src = url;
      the = await new Promise<number | null>((res) => {
        const xong = () => res(Number.isFinite(v.duration) ? Number(v.duration.toFixed(3)) : null);
        v.addEventListener('loadedmetadata', xong, { once: true });
        v.addEventListener('error', () => res(null), { once: true });
        setTimeout(() => res(Number.isFinite(v.duration) ? Number(v.duration.toFixed(3)) : null), 8000);
      });
      v.removeAttribute('src');
      v.load();
    }
    ra.push({ ten, probe: so(probe?.durationSec), the });
  }
  return ra;
}

/** Sân khấu dùng chung cho mọi lượt — mount MỘT `VideoPlayer` mới cho mỗi lượt. */
function sanKhau(): HTMLElement {
  const host = document.getElementById('root') || document.body.appendChild(document.createElement('div'));
  host.style.width = '960px';
  host.style.height = '600px';
  return host;
}

/**
 * NẠP N NGUỒN QUA ĐÚNG ĐƯỜNG APP NẠP. Trả về độ dài + tên, hoặc ném khi fixture hỏng.
 *
 * Đường đi trùng khít `useLoadSource.appendFrom`: `addSourceEntry` (entry `url: null`) →
 * `loadSourceClip({append})` → `updateSourceMedia({probe, url})`. Nguồn ĐẦU đi đường
 * `setSourceRef`/`setVideoSource` như cú thả file đầu tiên.
 */
async function napNguon(hinh: NhanhDo[], n: number): Promise<{ dai: number[]; ten: string[] }> {
  useStore.getState().clearAll();
  const dai: number[] = [];
  const ten: string[] = [];
  for (let i = 0; i < n; i += 1) {
    const p = hinh[i].path;
    const t = p.split('/').pop() || `nguon-${i}.mp4`;
    const ref: SourceRef = { path: p, name: t, sizeBytes: 0 } as SourceRef;
    const [url, probe] = await Promise.all([
      sourcePlaybackUrl(ref).catch(() => null),
      engine.probe(ref).catch(() => null),
    ]);
    if (!url) throw new Error(`không dựng được URL phát cho ${p}`);
    const d = probe?.durationSec ?? 0;
    if (!(d > 0)) throw new Error(`ffprobe không trả độ dài cho ${p}`);
    dai.push(d);
    ten.push(t);
    if (i === 0) {
      useStore.getState().setSourceRef(ref);
      useStore.getState().setProbe(probe);
      useStore.getState().setVideoSource(url, t, d);
      useStore.getState().loadSourceClip(t, d);
    } else {
      const id = useStore.getState().addSourceEntry(ref);
      if (!id) throw new Error(`addSourceEntry từ chối ${p}`);
      useStore.getState().loadSourceClip(t, d, { append: true, sourceId: id });
      useStore.getState().updateSourceMedia(id, { probe, url });
    }
  }
  return { dai, ten };
}

/** Nhịp rAF tích luỹ của cả phiên đo — MỘT vòng đếm, bật ở lần `mayChup` đầu (xem cột `raf` của `Moc`). */
let nhipRaf = 0;
let demRafDaBat = false;
function batDemRaf(): void {
  if (demRafDaBat) return;
  demRafDaBat = true;
  const vong = (): void => { nhipRaf += 1; requestAnimationFrame(vong); };
  requestAnimationFrame(vong);
}

/** Máy chụp mốc gắn với một sân khấu đã mount. */
function mayChup(host: HTMLElement) {
  batDemRaf();
  const khung = (): HTMLVideoElement | null =>
    host.querySelector<HTMLVideoElement>('video[data-video-role="active"]');
  const bed = (): HTMLAudioElement | null => host.querySelector('audio');
  return {
    khung,
    bed,
    chup: (pha: string, t: number): Moc => {
      const v = khung();
      const a = bed();
      const s = useStore.getState();
      const chu = host.textContent ?? '';
      const urlStore = s.videoUrl || '';
      const nguonHienTai = s.sources.find((e) => e.id === (s.previewSourceId ?? s.sources[0]?.id));
      return {
        pha,
        t,
        playhead: Number(s.currentTime.toFixed(3)),
        dangPhat: s.isPlaying,
        nguon: s.videoName ?? '',
        vidCt: so(v?.currentTime),
        vidPaused: v ? v.paused : null,
        vidRs: v ? v.readyState : null,
        bedCt: so(a?.currentTime),
        bedPaused: a ? a.paused : null,
        duoi: Boolean(host.querySelector('[data-phat-duoi]')),
        manCho: chu.includes('Đang mở') || chu.includes('Opening'),
        khop: v ? (v.getAttribute('src') ?? '') === urlStore : null,
        soThe: host.querySelectorAll('video').length,
        coUrl: Boolean(nguonHienTai?.url),
        raf: nhipRaf,
        an: document.visibilityState === 'hidden',
        focus: document.hasFocus(),
      };
    },
  };
}

async function doThat(core: typeof import('@tauri-apps/api/core')): Promise<unknown> {
  const cauHinh = await core.invoke<CauHinhTuKiem>('tu_kiem_cau_hinh');
  const ds = Array.isArray(cauHinh.fixtures) ? (cauHinh.fixtures as NhanhDo[]) : [];
  const hinh = ds.filter((f) => f.nhanh?.startsWith('hinh'));
  const nhac = ds.find((f) => f.nhanh === 'nhac');
  if (hinh.length < 3) return { ok: false, loi: 'cần ít nhất 3 nhánh `hinh*` trong SKY_SELFTEST_FIXTURE' };

  /* Danh sách số nguồn cho các lượt PHỤ, do người gọi truyền qua nhánh giả `soNguon` (path là
     chuỗi số ngăn bằng dấu phẩy). Không truyền ⇒ chỉ lượt BA nguồn như bản 06/09. */
  /* NHỊP TIM (17/09): trang tự kiểm không có stdout — khi nó KHÔNG nộp kết quả (`het-gio`) thì người chạy mù hoàn
     toàn (ba lượt 22:18–22:55 hết 580 s mà không ai biết kẹt ở pha nào). Runner mở một cổng HTTP cục bộ và khai URL
     qua nhánh giả `nhipTim`; trang bắn một dòng ở mỗi pha và mỗi ~1 s trong lúc phát. Không khai ⇒ không bắn gì. */
  const urlNhip = ds.find((f) => f.nhanh === 'nhipTim')?.path ?? '';
  const nhip = (chu: string): void => {
    if (!urlNhip) return;
    try { void fetch(`${urlNhip}?${encodeURIComponent(chu)}`, { mode: 'no-cors', cache: 'no-store' }).catch(() => {}); } catch { /* chỉ là nhịp tim */ }
  };
  const taMoc = (m: Moc): string => `ph=${m.playhead} ${m.nguon} vidCt=${m.vidCt} paused=${m.vidPaused} rs=${m.vidRs} phat=${m.dangPhat} duoi=${m.duoi}`;
  nhip('bat-dau');
  const khaiSo = ds.find((f) => f.nhanh === 'soNguon')?.path ?? '';
  const dsSo = khaiSo
    .split(',')
    .map((x) => Number(x.trim()))
    .filter((x) => Number.isInteger(x) && x >= 2 && x <= hinh.length);

  const doDai = await doHaiDoDai(hinh);
  nhip('do-dai-xong');

  const host = sanKhau();
  const nhieuNguon: LuotPhat[] = [];
  let thuTu = 0;

  /**
   * MỘT LƯỢT PHÁT QUA N NGUỒN — mount mới, phát từ 0 tới hết thước, unmount.
   *
   * ═══ HẠN GIỜ PHẢI CỘNG THEO SỐ MỐI NỐI, KHÔNG PHẢI MỘT SỐ PHẲNG ═══════════════════════════
   * Bản đầu của lượt này đặt hạn = `tong + 6` s và báo ĐỎ ở mười sáu nguồn — rồi số đo tự tố cáo
   * nó: thước tới 54,93/57 s, đứng lâu nhất chỉ 484 ms, tức KHÔNG có cú đứng nào. Mỗi mối nối
   * nguồn tốn ~0,4 s (hoán đổi khe + một lượt commit — chính con số đã ghi ở `AUDIO_RESYNC_SEC`),
   * mười lăm mối nối là ~6 s, đúng bằng cả khoản dung sai. Cái đỏ ấy là ĐỒNG HỒ CHỜ CỦA CHÍNH
   * BÀN ĐO, không phải bệnh. Nay hạn cộng thêm 1 s cho MỖI mối nối, và lượt ghi lại nó kết thúc
   * vì `isPlaying` tự tắt hay vì hết hạn — để người phán không bao giờ phải đoán chuyện đó nữa.
   *
   * Dừng sớm khi `isPlaying` tắt, nhưng vẫn chụp thêm 4 mốc sau đó: ở lượt phụ KHÔNG có nhạc nên
   * `isPlaying=false` là kết thúc THẬT (không máy đuôi), và mốc cuối phải là mốc SAU khi tắt thì
   * phép «nút có tự tắt không» mới đọc được nó.
   */
  const luot = async (n: number): Promise<void> => {
    thuTu += 1;
    nhip(`luot#${thuTu} n=${n} nap-nguon`);
    const { dai, ten } = await napNguon(hinh, n);
    nhip(`luot#${thuTu} mount`);
    const root = createRoot(host);
    root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer)));
    const may = mayChup(host);
    const cho0 = performance.now();
    while (performance.now() - cho0 < 20_000) {
      const v = may.khung();
      if (v && v.readyState >= 1) break;
      await ngu(100);
    }
    const moc: Moc[] = [];
    useStore.getState().setCurrentTime(0);
    await ngu(200);
    useStore.getState().setIsPlaying(true);
    const t0 = performance.now();
    const tong = dai.reduce((a, b) => a + b, 0);
    const han = (tong + 6 + (n - 1) * 1.0) * 1000;
    let ketThuc = 'hetHan';
    let dem = 0;
    nhip(`luot#${thuTu} play`);
    while (performance.now() - t0 < han) {
      moc.push(may.chup('phat', Math.round(performance.now() - t0)));
      if (moc.length % 10 === 0) nhip(`luot#${thuTu} ${taMoc(moc[moc.length - 1])}`);
      if (moc.length > 8 && !useStore.getState().isPlaying) {
        dem += 1;
        if (dem >= 4) { ketThuc = 'dung'; break; }
      }
      await ngu(100);
    }
    useStore.getState().setIsPlaying(false);
    await ngu(300);
    nhip(`luot#${thuTu} unmount (${ketThuc})`);
    root.unmount();
    await ngu(200);
    const noi: number[] = [];
    let cong = 0;
    for (let i = 0; i < dai.length - 1; i += 1) { cong += dai[i]; noi.push(Number(cong.toFixed(3))); }
    nhieuNguon.push({
      soNguon: n,
      thuTu,
      ketThuc,
      nguon: ten,
      daiNguon: dai.map((d) => Number(d.toFixed(3))),
      tongHinh: Number(tong.toFixed(3)),
      moiNoi: noi,
      moc,
    });
  };

  /* ── 0 · ĐỐI CHỨNG DƯƠNG: lượt BA nguồn KHÔNG nhạc, chạy TRƯỚC mọi lượt phụ ─────────────── */
  if (dsSo.length) {
    for (const n of dsSo) await luot(n);
  }

  /* ── 1 · BA NGUỒN, NẠP QUA ĐÚNG ĐƯỜNG APP NẠP (lượt gốc 06/09, có nhạc) ───────────────── */
  const { dai: daiNguon, ten: tenNguon } = await napNguon(hinh, 3);
  const tongHinh = daiNguon.reduce((a, b) => a + b, 0);

  /* ── 2 · MỘT FILE NHẠC NGOÀI, DÀI HƠN CẢ BA (dàn cảnh FC-02) ─────────────────────────── */
  let daiNhac = 0;
  if (nhac) {
    const ten = nhac.path.split('/').pop() || 'nhac.m4a';
    const ref: SourceRef = { path: nhac.path, name: ten, sizeBytes: 0 } as SourceRef;
    const [url, probe] = await Promise.all([
      sourcePlaybackUrl(ref).catch(() => null),
      engine.probe(ref).catch(() => null),
    ]);
    daiNhac = probe?.durationSec ?? 0;
    if (url && daiNhac > 0) {
      useStore.getState().addMusicTrack({
        id: 'nhac-phat', title: ten, audioUrl: url, sourcePath: nhac.path,
        startTime: 0, duration: daiNhac, volume: 1, isMuted: false,
        sourceOffsetSec: 0, sourceDurationSec: daiNhac,
      } as never);
    }
  }

  /* ── 3 · MOUNT `VideoPlayer` THẬT (không mount `<App>` — xem doBed.tsx) ──────────────── */
  const root: Root = createRoot(host);
  root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer)));
  const may = mayChup(host);
  const chup = may.chup;

  // Chờ khung đầu — bấm play trước lúc có metadata là đo cú khởi động chứ không đo món nợ.
  const cho0 = performance.now();
  while (performance.now() - cho0 < 20_000) {
    const v = may.khung();
    if (v && v.readyState >= 1) break;
    await ngu(100);
  }

  /* ── 4 · PHA «PHÁT»: PLAY từ 0, chụp mỗi 100 ms qua CẢ HAI mối nối tới cuối thước ────── */
  const mocPhat: Moc[] = [];
  useStore.getState().setCurrentTime(0);
  await ngu(200);
  useStore.getState().setIsPlaying(true);
  const t0 = performance.now();
  // Hạn = độ dài hình + đuôi nhạc + 4 s dung sai; và dừng sớm khi máy phát tự tắt.
  const hanPhat = (Math.max(tongHinh, daiNhac) + 4) * 1000;
  nhip('chinh play');
  while (performance.now() - t0 < hanPhat) {
    mocPhat.push(chup('phat', Math.round(performance.now() - t0)));
    if (mocPhat.length % 10 === 0) nhip(`chinh ${taMoc(mocPhat[mocPhat.length - 1])}`);
    if (mocPhat.length > 8 && !useStore.getState().isPlaying) break;
    await ngu(100);
  }
  useStore.getState().setIsPlaying(false);
  await ngu(300);

  /* ── 5 · PHA «LƯỚT»: REC đi hết thước rồi quay về, 25 ms một bước (FC-03) ────────────── */
  const mocLuot: Moc[] = [];
  const BUOC = 40;
  const dich: number[] = [];
  for (let i = 1; i <= BUOC; i += 1) dich.push((i / BUOC) * (tongHinh - 0.2));
  for (let i = BUOC - 1; i >= 0; i -= 1) dich.push((i / BUOC) * (tongHinh - 0.2));
  const t1 = performance.now();
  nhip('luot-thuoc');
  for (const d of dich) {
    useStore.getState().setCurrentTime(d);
    await ngu(25);
    const m = chup('luot', Math.round(performance.now() - t1));
    (m as Moc & { xin: number }).xin = Number(d.toFixed(3));
    mocLuot.push(m);
  }
  // Nhả tay: chờ mọi kết quả về muộn tới nơi rồi mới đọc chỗ REC thật sự dừng.
  for (let i = 0; i < 12; i += 1) {
    await ngu(100);
    const m = chup('nha', Math.round(performance.now() - t1));
    (m as Moc & { xin: number }).xin = Number(dich[dich.length - 1].toFixed(3));
    mocLuot.push(m);
  }

  nhip('xong');
  root.unmount();
  return {
    ok: true,
    nguon: tenNguon,
    daiNguon: daiNguon.map((d) => Number(d.toFixed(3))),
    tongHinh: Number(tongHinh.toFixed(3)),
    daiNhac: Number(daiNhac.toFixed(3)),
    moiNoi: [Number(daiNguon[0].toFixed(3)), Number((daiNguon[0] + daiNguon[1]).toFixed(3))],
    mocPhat,
    mocLuot,
    nhieuNguon,
    doDai,
  };
}
