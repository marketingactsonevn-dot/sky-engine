/**
 * GATE «THƯỚC THÍCH NGHI · ĐẦU ĐỌC XUYÊN LÀN» — `check:cut:thuoc` (mũi TIMELINE-REDESIGN vùng C,
 * 08/09/2026: zoom ngữ nghĩa · thước thích nghi · đầu đọc · hiệu năng).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * BA CÁI BẪY CỦA HÔM NAY ĐƯỢC XỬ Ở ĐÂU
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * · #45 — BÀN ĐO BỎ `StrictMode` ⇒ MÙ VỚI CẢ LỚP LỖI MOUNT/CLEANUP. Gate này mount `<Timeline>`
 *   TRONG `React.StrictMode`, nên mọi effect chạy qua đúng một lượt gắn → dọn → gắn lại. Nếu một
 *   lượt dọn nào của hàng thước / bong bóng / đầu đọc làm hỏng cây thì các phép dưới đây đọc phải
 *   một DOM sai ngay lượt đầu, thay vì xanh suốt tới lúc Đại ca mở app.
 *
 * · #46 — jsdom TỰ TRẢ LỜI HỘ ENGINE. Không một phép nào ở đây hỏi `<video>`. Cái được đo là hàng
 *   thước và đầu đọc, thứ jsdom dựng THẬT (thuộc tính, lớp, quan hệ cha–con, `style.transform`).
 *
 * · #47 — THƯỚC DỰNG BẰNG CHÍNH CÔNG THỨC CỦA MÃ ĐANG ĐO THÌ KHÔNG BẮT ĐƯỢC LỖI CỦA NÓ. Gate này
 *   **KHÔNG IMPORT `chonBuocThuoc`**. Nó đọc chuỗi nhãn và toạ độ `left` mà DOM thật vừa vẽ ra,
 *   rồi:
 *     · suy BƯỚC THƯỚC bằng cách PARSE hai nhãn cạnh nhau qua `core/timecode.ts parseTimecode`
 *       — một hàm có từ trước mũi này, thuộc đường ĐỌC (CSV) chứ không thuộc đường VẼ;
 *     · suy BỀ RỘNG NHÃN bằng số ký tự × advance của phông, với `font-size` và `letter-spacing`
 *       ĐỌC TỪ `src/index.css` chứ không chép tay, và `pl-*` đọc từ chính lớp của ô tick.
 *   Không con số nào của `zoom.ts` được dùng làm kỳ vọng. Sửa `LE_NHAN_THUOC_PX` hay
 *   `PX_MOI_KY_TU_MONO_SM` cho sai đi thì gate này đỏ, chứ không xanh theo.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * ĐỐI CHỨNG DƯƠNG — CHẠY MỖI LƯỢT, KHÔNG PHẢI MỘT LẦN LÚC DỰNG GATE
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * «Ra 0 ở đối chứng dương ⇒ máy đo hỏng ⇒ vứt cả lượt.» Bốn máy đo của gate này đều tự chứng minh
 * ngay trước khi được dùng làm bằng chứng:
 *   ① phép «nhãn có chồng nhau không» được thả lên MỘT HÀNG THƯỚC GIẢ có nhãn chồng thật ⇒ phải
 *      BẮT ĐƯỢC. Không bắt được ⇒ mọi «✓ không chồng» bên dưới là trang trí.
 *   ② phép «đầu đọc là anh em của MỌI làn» được thả lên một cây giả trong đó đầu đọc bị nhét vào
 *      trong làn clip (đúng cái bệnh §16 sinh ra để chặn) ⇒ phải BÁO SAI.
 *   ③ MutationObserver dùng để đo «rê đầu đọc có vẽ lại cây clip không» được kiểm bằng chính
 *      node đầu đọc: nó PHẢI đếm được thay đổi ở đó. Đếm 0 ở cả hai chỗ nghĩa là quan sát viên
 *      chưa gắn, chứ không nghĩa là cây clip đứng yên.
 *   ④ phép «bước thước đọc được» được thả lên một cặp nhãn đã biết trước đáp án.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * PHÉP NGHỊCH — SỬA VÀO MÃ THẬT, CHẠY GATE, HOÀN NGUYÊN (08/09, cả tám đều chạy)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 *  | # | gieo lỗi gì vào mã thật                                              | đỏ  | đỏ ở đâu    |
 *  |---|----------------------------------------------------------------------|-----|-------------|
 *  | ① | `canPx` trả hằng 40 px, thôi tính theo chuỗi nhãn                     |  2  | A1 · D5b    |
 *  | ② | `soLeCuaBuoc` luôn trả 0 (nhãn dưới giây in `H:MM:SS`)                |  2  | A2 · A2b    |
 *  | ③ | fps rơi về `?? 30` khi chưa probe được                                |  2  | C3 · C3b    |
 *  | ④ | `<Playhead>` bị nhét vào trong làn clip                               |  2  | E2 · G1     |
 *  | ⑤ | dựng lại huy hiệu «REC» thường trực trong đầu đọc                     |  1  | F1          |
 *  | ⑥ | `<BongTimecode>` xếp TRƯỚC hàng thước (peer `~` chết trong im lặng)   |  1  | F5          |
 *  | ⑦ | thân `Timeline` tự đăng ký `useStore((s) => s.currentTime)`           |  1  | G2          |
 *  | ⑧ | vạch phụ bỏ lưới khung, luôn chia bước chính cho 5                    |  1  | D5b         |
 *
 * HAI PHÉP NGHỊCH ĐÃ LỌT Ở LƯỢT ĐẦU, VÀ CHÍNH CHÚNG DẠY RA HAI PHÉP MỚI — ghi lại vì đây là
 * phần đắt nhất của gate này:
 *   · ② lọt vì phép cũ chỉ đọc HAI nhãn đầu. `formatTimecode` làm tròn nửa lên, nên bước 0,5 s
 *     cho `0:00:00 · 0:00:01 · 0:00:01 · 0:00:02`: cặp đầu KHÁC nhau, cặp thứ hai mới trùng.
 *     ⇒ A2/A2b nay quét MỌI cặp liền kề.
 *   · ⑦ lọt vì phép cũ chỉ đo DOM. `SegmentCard` là `React.memo`, props không đổi nên nó
 *     bail-out và không node nào nhúc nhích — trong khi thân `Timeline` đã vẽ lại 40 lần.
 *     ⇒ thêm G2, một phép hỏi thẳng MÃ, kèm đối chứng ③b chứng minh biểu thức quét tìm được thật.
 *   · ⑧ lọt vì phép cũ chỉ đo ở zoom 170, nơi bước chính đúng bằng 5 khung — «chia 5» và «một
 *     khung» ra cùng một số. ⇒ thêm D5 / D5b ở zoom 180 (bước chính 2 khung).
 *
 * Chạy: npx tsx scripts/cut/verify-thuoc.ts
 */
import { moMoiTruong } from './dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = false;
/* Cùng bộ vá môi trường của `verify-dao-rec.ts` — Timeline dựng cây thật, và cây thật chạm
   <video>, rAF và hai số đo khung nhìn. */
win.HTMLMediaElement.prototype.pause = () => {};
win.HTMLMediaElement.prototype.load = () => {};
g.HTMLMediaElement = win.HTMLMediaElement;
win.Element.prototype.scrollTo = function () {};
win.requestAnimationFrame = (cb: any) => setTimeout(() => cb(Date.now()), 0);
win.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = win.requestAnimationFrame;
g.cancelAnimationFrame = win.cancelAnimationFrame;
const BE_RONG_KHUNG = 1400;
Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', {
  get: () => BE_RONG_KHUNG,
  configurable: true,
});
Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { get: () => 240, configurable: true });

import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

const APP = resolve(process.cwd());

const failures: string[] = [];
let passed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (ok) passed += 1;
  else failures.push(label);
};

const tick = () => new Promise((r) => setTimeout(r, 0));
const nhip = async () => {
  await tick();
  await tick();
  await tick();
};

/* ══════════════════════════════════════════════════════════════════════════════════════════════
 * MÁY ĐO ①: BỀ RỘNG MỘT NHÃN, px — KHÔNG HỎI `zoom.ts` MỘT CHỮ NÀO
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Ba số làm nên bề rộng một nhãn, và KHÔNG số nào được chép tay từ `zoom.ts`:
 *   · `font-size` và `letter-spacing` — ĐỌC từ khối `@utility text-mono-sm` của `src/index.css`;
 *   · advance của phông — ĐỌC THẲNG TỪ FILE PHÔNG (`hmtx`/`head` của SFNSMono.ttf, tức chính
 *     phông mà `ui-monospace` phân giải ra trên macOS). Không có file (máy khác, CI Linux) thì
 *     lùi về con số đã đo ngày 08/09 và NÓI RA là đang lùi.
 *
 * VÌ SAO KHÔNG ĐO BẰNG `getBoundingClientRect` TRONG TRÌNH DUYỆT: thử rồi, 08/09 — ô duyệt của
 * bàn làm việc không có phông hệ thống nên nó trả 4,71 px/ký tự, và cùng ô ấy đo Menlo ra
 * 0,4214 em còn Arial ra 0,389 em. Mọi phông hẹp đi cùng một tỉ lệ ⇒ đó là số đo về MÔI TRƯỜNG,
 * không phải về app. Bảng `hmtx` thì không phụ thuộc ai đang vẽ.
 */
function advanceTuFilePhong(): { em: number; nguon: string } {
  for (const duong of ['/System/Library/Fonts/SFNSMono.ttf', '/System/Library/Fonts/Menlo.ttc']) {
    try {
      const buf = readFileSync(duong);
      const goc = buf.readUInt32BE(0) === 0x74746366 ? buf.readUInt32BE(12) : 0; // 'ttcf'
      const soBang = buf.readUInt16BE(goc + 4);
      const bang: Record<string, number> = {};
      for (let i = 0; i < soBang; i += 1) {
        const rec = goc + 12 + 16 * i;
        bang[buf.toString('latin1', rec, rec + 4)] = buf.readUInt32BE(rec + 8);
      }
      const upem = buf.readUInt16BE(bang.head + 18);
      // Glyph 0 (.notdef) của phông đơn cách mang đúng advance chung; lấy glyph đầu tiên khác 0.
      let adv = 0;
      for (let i = 0; i < 8 && adv === 0; i += 1) adv = buf.readUInt16BE(bang.hmtx + 4 * i);
      if (upem > 0 && adv > 0) return { em: adv / upem, nguon: `${duong} (${adv}/${upem})` };
    } catch {
      /* phông không có trên máy này — thử phông kế tiếp */
    }
  }
  return { em: 0.6182, nguon: 'số lùi: SF Mono 1266/2048, đo 08/09 trên máy studio' };
}

const PHONG = advanceTuFilePhong();
const ADVANCE_MONO_EM = PHONG.em;

function doTokenMonoSm(): { co: number; thua: number } {
  const css = readFileSync(join(APP, 'src', 'index.css'), 'utf8');
  const i = css.indexOf('@utility text-mono-sm {');
  if (i < 0) throw new Error('không tìm thấy @utility text-mono-sm trong src/index.css');
  const khoi = css.slice(i, css.indexOf('}', i));
  const co = Number(/font-size:\s*([\d.]+)px/.exec(khoi)?.[1]);
  const thua = Number(/letter-spacing:\s*([\d.]+)em/.exec(khoi)?.[1] ?? 0);
  if (!Number.isFinite(co)) throw new Error('không đọc được font-size của text-mono-sm');
  return { co, thua };
}

const TOKEN = doTokenMonoSm();
const PX_KY_TU = TOKEN.co * (ADVANCE_MONO_EM + TOKEN.thua);

/** `pl-1.5` → 6 px. Thang khoảng cách Tailwind là 0.25rem = 4 px mỗi đơn vị. */
function docPaddingTrai(className: string): number | null {
  const m = /(?:^|\s)pl-([\d.]+)(?:\s|$)/.exec(className);
  return m ? Number(m[1]) * 4 : null;
}

interface Vach {
  left: number;
  nhan: string;
  chinh: boolean;
  pl: number;
}

/**
 * MÁY ĐO ②: «hai nhãn cạnh nhau có chồng chữ lên nhau không».
 *
 * Một nhãn chiếm từ `left + pl` tới `left + pl + số_ký_tự × PX_KY_TU`. Vạch kế tiếp không được
 * bắt đầu trước chỗ ấy. KHÔNG cộng thêm khe thở nào: đây là ngưỡng «chạm nhau», tức ngưỡng mà
 * dưới nó thì chữ CHẮC CHẮN chồng. Nới thêm là gate bắt đầu phát biểu về thẩm mỹ chứ không còn
 * phát biểu về sự thật.
 */
function nhanChong(vachChinh: Vach[]): { chong: number; toiTe: string } {
  let chong = 0;
  let toiTe = '';
  for (let i = 0; i + 1 < vachChinh.length; i += 1) {
    const a = vachChinh[i];
    const b = vachChinh[i + 1];
    const duoiNhan = a.left + a.pl + a.nhan.length * PX_KY_TU;
    if (b.left < duoiNhan - 1e-6) {
      chong += 1;
      if (!toiTe) toiTe = `«${a.nhan}» hết ở ${duoiNhan.toFixed(1)} px, «${b.nhan}» bắt đầu ở ${b.left.toFixed(1)} px`;
    }
  }
  return { chong, toiTe };
}

async function main() {
  console.log('\n═══ THƯỚC THÍCH NGHI · ĐẦU ĐỌC XUYÊN LÀN · ZOOM NGỮ NGHĨA ═══\n');
  console.log(
    `  máy đo nhãn: text-mono-sm ${TOKEN.co}px + letter-spacing ${TOKEN.thua}em (src/index.css) × advance ${ADVANCE_MONO_EM.toFixed(4)} em [${PHONG.nguon}] ⇒ ${PX_KY_TU.toFixed(3)} px/ký tự — KHÔNG một con số nào của zoom.ts`,
  );

  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
  const { zoomToPixelsPerSecond } = await import('../../src/cut/components/Timeline/zoom');
  const { parseTimecode } = await import('../../src/cut/core/timecode');

  /* ════════════════════════════════════════════════════════════════════════════════════════════
     ĐỐI CHỨNG DƯƠNG ① + ④ — MÁY ĐO PHẢI TỰ CHỨNG MINH TRƯỚC KHI ĐƯỢC DÙNG LÀM BẰNG CHỨNG
     ════════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('─── 0. ĐỐI CHỨNG DƯƠNG của chính bộ máy đo');
  {
    const chongThat: Vach[] = [
      { left: 0, nhan: '0:00:00', chinh: true, pl: 6 },
      { left: 20, nhan: '0:00:05', chinh: true, pl: 6 },
    ];
    const roiThat: Vach[] = [
      { left: 0, nhan: '0:00:00', chinh: true, pl: 6 },
      { left: 200, nhan: '0:00:05', chinh: true, pl: 6 },
    ];
    check(
      `đối chứng ① · máy đo BẮT ĐƯỢC nhãn chồng (hai vạch cách 20 px, nhãn cần ${(6 + 7 * PX_KY_TU).toFixed(1)} px)`,
      nhanChong(chongThat).chong === 1,
      'máy đo không bắt được cả ca chồng lộ liễu ⇒ mọi phép «không chồng» bên dưới vô nghĩa',
    );
    check(
      'đối chứng ①b · … và KHÔNG kết oan hai vạch cách 200 px',
      nhanChong(roiThat).chong === 0,
      'máy đo kêu cả khi không có gì chồng ⇒ nó đo tiếng ồn',
    );
    const a = parseTimecode('0:00:02.50');
    const b = parseTimecode('0:00:03.00');
    check(
      'đối chứng ④ · `parseTimecode` (đường ĐỌC, có trước mũi này) suy được bước 0,5 s từ hai nhãn',
      a !== null && b !== null && Math.abs(b - a - 0.5) < 1e-9,
      `parse ra ${a} và ${b}`,
    );
    const khung = parseTimecode('0:00:02:14', { fps: 24 });
    check(
      'đối chứng ④b · … và đọc được nhãn KHUNG HÌNH `0:00:02:14` @24fps = 2,58333 s',
      khung !== null && Math.abs(khung - (2 + 14 / 24)) < 1e-9,
      `parse ra ${khung}`,
    );
  }

  /* ── ĐỐI CHỨNG DƯƠNG ② — phép «đầu đọc là anh em của mọi làn» phải BÁO SAI trên cây bệnh ───── */
  const cungCha = (host: Element, chonDauDoc: string, chonLan: string[]): boolean => {
    const dd = host.querySelector(chonDauDoc);
    if (!dd?.parentElement) return false;
    for (const c of chonLan) {
      const lan = host.querySelector(c);
      if (!lan || lan.parentElement !== dd.parentElement) return false;
    }
    return true;
  };
  {
    const benh = win.document.createElement('div');
    benh.innerHTML =
      '<div class="relative"><div data-cut-ruler></div>' +
      '<div data-lane="overlay"></div>' +
      '<div data-lane="clip"><div data-cut-playhead></div></div>' +
      '<div data-lane="audio"></div></div>';
    check(
      'đối chứng ② · phép «đầu đọc cùng cha với mọi làn» BÁO SAI khi đầu đọc bị nhét trong làn clip',
      !cungCha(benh, '[data-cut-playhead]', ['[data-cut-ruler]', '[data-lane="overlay"]', '[data-lane="clip"]', '[data-lane="audio"]']),
      'phép này xanh cả với cây bệnh ⇒ nó không đo gì',
    );
    const lanh = win.document.createElement('div');
    lanh.innerHTML =
      '<div class="relative"><div data-cut-ruler></div>' +
      '<div data-cut-playhead></div>' +
      '<div data-lane="overlay"></div><div data-lane="clip"></div><div data-lane="audio"></div></div>';
    check(
      'đối chứng ②b · … và BÁO ĐÚNG trên cây lành',
      cungCha(lanh, '[data-cut-playhead]', ['[data-cut-ruler]', '[data-lane="overlay"]', '[data-lane="clip"]', '[data-lane="audio"]']),
      'phép này đỏ cả với cây lành ⇒ nó chỉ biết nói không',
    );
  }

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // REAL MOUNT, UNDER StrictMode (§C-45 of `docs/BAY-CHUNG.md`)
  // ════════════════════════════════════════════════════════════════════════════════════════════
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  root.render(React.createElement(React.StrictMode, null, React.createElement(Timeline)));
  for (let i = 0; i < 300 && host.querySelectorAll('*').length < 20; i += 1) await tick();

  const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };
  const DAI_SEC = 600;

  /** Dựng lô: 2 clip video (một clip mang phụ đề), 1 overlay, 1 bed nhạc — đủ bốn làn. */
  const dungBan = async (fps: number | null) => {
    const s = useStore.getState();
    s.clearAll();
    s.setSourceRef(A);
    s.setProbe({
      durationSec: DAI_SEC,
      startTimeSec: 0,
      sizeBytes: 1,
      formatName: 'mov,mp4',
      bitrateBps: 0,
      streams: fps === null ? [] : [{ index: 0, codecType: 'video', codecName: 'h264', fps }],
    } as never);
    const sourceId = useStore.getState().sources[0].id;
    useStore.setState({
      segments: [
        {
          id: 'seg-0',
          tag: 'Clip 1',
          startTime: 0,
          endTime: 300,
          timelineStart: 0,
          isRetained: true,
          overlayIds: [],
          musicIds: [],
          isSource: false,
          sourceId,
          subtitles: { cues: [{ batDau: 1, ketThuc: 3, chu: 'một dòng thoại' }] },
        },
        {
          id: 'seg-1',
          tag: 'Clip 2',
          startTime: 300,
          endTime: 600,
          timelineStart: 300,
          isRetained: true,
          overlayIds: [],
          musicIds: [],
          isSource: false,
          sourceId,
        },
      ] as never,
      overlays: [
        { id: 'ov-0', type: 'text', text: 'A', startTime: 2, duration: 4 },
      ] as never,
      musicTracks: [
        { id: 'mu-0', name: 'nhac.mp3', audioUrl: 'blob:x', startTime: 1, duration: 30, volume: 1 },
      ] as never,
      undoStack: [],
      redoStack: [],
    });
    await nhip();
  };

  /** Đặt zoom rồi ĐẶT LẠI tới khi luật tự-vừa-khung chịu buông (cùng nếp `verify-dao-rec.ts`). */
  const datZoom = async (zoom: number) => {
    for (let i = 0; i < 6 && useStore.getState().timelineZoom !== zoom; i += 1) {
      useStore.getState().setTimelineZoom(zoom);
      await nhip();
    }
    return zoomToPixelsPerSecond(useStore.getState().timelineZoom);
  };

  /** Đọc mọi vạch thước THẬT đang ở trong DOM. */
  const docVach = (): Vach[] => {
    const thuoc = host.querySelector('[data-cut-ruler]');
    if (!thuoc) return [];
    const ra: Vach[] = [];
    for (const el of Array.from(thuoc.children) as HTMLElement[]) {
      const left = Number(/([-\d.]+)px/.exec(el.style.left ?? '')?.[1]);
      if (!Number.isFinite(left)) continue;
      const nhan = (el.textContent ?? '').trim();
      ra.push({
        left,
        nhan,
        chinh: nhan.length > 0,
        pl: docPaddingTrai(el.className) ?? 0,
      });
    }
    return ra.sort((a, b) => a.left - b.left);
  };

  /**
   * Bước thước SUY TỪ NHÃN (parseTimecode), không từ px và không từ `chonBuocThuoc` — và ĐỌC CẢ
   * DÃY, không chỉ hai nhãn đầu.
   *
   * BẢN ĐẦU CỦA GATE CHỈ ĐỌC `chinh[0]` VÀ `chinh[1]`, VÀ NÓ ĐỂ LỌT ĐÚNG CÁI BỆNH NÓ SINH RA ĐỂ
   * BẮT. Phép nghịch ② (ép nhãn dưới-giây in dạng `H:MM:SS`) chạy ra XANH: `formatTimecode` làm
   * tròn NỬA LÊN, nên bước 0,5 s cho dãy `0:00:00 · 0:00:01 · 0:00:01 · 0:00:02` — cặp ĐẦU khác
   * nhau (0 → 1), cặp THỨ HAI mới là cặp trùng. Một phép chỉ nhìn hai nhãn đầu là một phép đo
   * đúng cái chỗ bệnh chưa lộ. Nay: mọi cặp liền kề phải KHÁC nhau, và mọi hiệu phải BẰNG nhau —
   * một hàng thước có hai bước khác nhau trong cùng một khung nhìn là một hàng thước nói dối.
   */
  const buocTheoNhan = (
    chinh: Vach[],
    fps: number | null,
  ): { buoc: number | null; trung: number; lech: number; viDu: string } => {
    /* Hai nhãn là đủ để có một hiệu: ở zoom xa nhất một dự án 10 phút chỉ còn hai con số trên
       thước (bước 15 phút), và đòi ba nhãn ở đó là đòi một thứ không tồn tại. */
    if (chinh.length < 2) return { buoc: null, trung: 0, lech: 0, viDu: 'dưới 2 nhãn' };
    const hieu: number[] = [];
    let trung = 0;
    let viDu = '';
    for (let i = 0; i + 1 < chinh.length; i += 1) {
      const a = parseTimecode(chinh[i].nhan, fps ? { fps } : {});
      const b = parseTimecode(chinh[i + 1].nhan, fps ? { fps } : {});
      if (a === null || b === null) return { buoc: null, trung, lech: 0, viDu: `không đọc được «${chinh[i].nhan}»` };
      if (chinh[i].nhan === chinh[i + 1].nhan) {
        trung += 1;
        if (!viDu) viDu = `«${chinh[i].nhan}» in ra hai lần liền nhau`;
      }
      hieu.push(b - a);
    }
    const dau = hieu[0];
    const lech = hieu.filter((h) => Math.abs(h - dau) > 1e-6).length;
    return { buoc: dau, trung, lech, viDu };
  };

  await dungBan(30);

  check(
    'Timeline mount được trong StrictMode với đủ bốn làn + hàng thước',
    Boolean(host.querySelector('[data-cut-ruler]')) &&
      Boolean(host.querySelector('[data-lane="overlay"]')) &&
      Boolean(host.querySelector('[data-lane="clip"]')) &&
      Boolean(host.querySelector('[data-lane="phude"]')) &&
      Boolean(host.querySelector('[data-lane="audio"]')),
    `thước=${!!host.querySelector('[data-cut-ruler]')} overlay=${!!host.querySelector('[data-lane="overlay"]')} clip=${!!host.querySelector('[data-lane="clip"]')} phude=${!!host.querySelector('[data-lane="phude"]')} audio=${!!host.querySelector('[data-lane="audio"]')}`,
  );

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // A · THƯỚC KHÔNG BAO GIỜ ĐỂ CHỮ CHỒNG NHAU, Ở MỌI NẤC ZOOM
  // ════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── A. Chữ thước không chồng nhau — quét cả dải zoom mà thanh trượt cho phép');
  const NAC = [2, 10, 20, 30, 40, 55, 70, 85, 100, 115, 130, 145, 154, 170, 190, 200];
  const dai: {
    zoom: number;
    pps: number;
    buoc: number | null;
    trung: number;
    lech: number;
    viDu: string;
    nhan: string;
    soVach: number;
    soPhu: number;
    /**
     * Khoảng NHỎ NHẤT giữa hai vạch bất kỳ, giây — tức bước vạch PHỤ. 0 = lượt này không vạch phụ.
     *
     * ĐO BẰNG KHE NHỎ NHẤT TRÊN CẢ DÃY, KHÔNG BẰNG «hai vạch phụ đầu tiên», và đó là một lỗi
     * gate đã sập thật ở lượt chạy đầu: hàng thước KHÔNG vẽ một vạch phụ ở chỗ đã có vạch chính
     * (hai node chồng lên một pixel là hai node cho một mốc), nên khi bước chính chỉ bằng HAI
     * bước phụ thì mọi vạch phụ đứng cô lập và `phu[1] − phu[0]` đọc ra ĐÚNG GẤP ĐÔI. Gate đỏ,
     * mã đúng. Khe nhỏ nhất trên dãy đã trộn thì đúng ở mọi tỉ lệ.
     */
    buocPhu: number;
  }[] = [];
  let tongChong = 0;
  let viDuChong = '';
  for (const z of NAC) {
    const pps = await datZoom(z);
    const vach = docVach();
    const chinh = vach.filter((v) => v.chinh);
    const kq = nhanChong(chinh);
    tongChong += kq.chong;
    if (kq.toiTe && !viDuChong) viDuChong = `zoom ${z}: ${kq.toiTe}`;
    const phu = vach.filter((v) => !v.chinh);
    let kheNhoNhat = Infinity;
    for (let i = 0; i + 1 < vach.length; i += 1) {
      const d = vach[i + 1].left - vach[i].left;
      if (d > 1e-9 && d < kheNhoNhat) kheNhoNhat = d;
    }
    const bn = buocTheoNhan(chinh, 30);
    dai.push({
      zoom: z,
      pps,
      buoc: bn.buoc,
      trung: bn.trung,
      lech: bn.lech,
      viDu: bn.viDu,
      nhan: chinh[1]?.nhan ?? chinh[0]?.nhan ?? '—',
      soVach: vach.length,
      soPhu: phu.length,
      buocPhu: phu.length > 0 && Number.isFinite(kheNhoNhat) ? kheNhoNhat / pps : 0,
    });
  }
  console.table(
    dai.map((d) => ({
      zoom: d.zoom,
      'px/s': d.pps.toFixed(3),
      'bước (s)': d.buoc === null ? '—' : d.buoc.toFixed(5),
      nhãn: d.nhan,
      'node vạch': d.soVach,
      'vạch phụ': d.soPhu,
      'bước phụ (s)': d.buocPhu ? d.buocPhu.toFixed(5) : '—',
    })),
  );
  check(
    `A1 · KHÔNG cặp nhãn nào chồng nhau trên ${NAC.length} nấc zoom (${dai.reduce((n, d) => n + d.soVach, 0)} vạch đã soi)`,
    tongChong === 0,
    viDuChong || `${tongChong} cặp chồng`,
  );
  check(
    'A2 · KHÔNG cặp nhãn liền kề nào TRÙNG CHUỖI, trên cả 16 nấc (bước dưới 1 s mà in `H:MM:SS` là hai vạch cùng một chữ)',
    dai.every((d) => d.trung === 0),
    dai.filter((d) => d.trung).map((d) => `zoom ${d.zoom}: ${d.trung} cặp trùng — ${d.viDu}`).join(' · '),
  );
  check(
    'A2b · và MỌI hiệu hai nhãn liền kề bằng nhau — một hàng thước hai bước là một hàng thước nói dối',
    dai.every((d) => d.buoc !== null && Math.abs(d.buoc) > 1e-9 && d.lech === 0),
    dai.filter((d) => d.buoc === null || Math.abs(d.buoc) <= 1e-9 || d.lech).map((d) => `zoom ${d.zoom}: ${d.lech} hiệu lệch`).join(' · '),
  );
  check(
    'A3 · số node vạch (chính + phụ) không nấc nào vượt trần 600',
    dai.every((d) => d.soVach <= 600),
    `lớn nhất ${Math.max(...dai.map((d) => d.soVach))}`,
  );
  check(
    'A4 · ô nhãn tự khai lề trái (`pl-*`) — máy đo bề rộng đọc lớp THẬT, không chép số',
    docVach().filter((v) => v.chinh).every((v) => v.pl > 0),
    'không ô nhãn nào có lớp pl-*',
  );

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // B · THÍCH NGHI: BƯỚC PHẢI NHỎ DẦN KHI PHÓNG TO, VÀ PHẢI ĐỔI DẠNG NHÃN
  // ════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── B. Thước THÍCH NGHI, không phải một bước cố định được kéo giãn');
  const buoc = dai.map((d) => d.buoc ?? Number.NaN);
  check(
    'B1 · bước thước KHÔNG BAO GIỜ tăng khi zoom tăng (đơn điệu)',
    buoc.every((b, i) => Number.isFinite(b) && (i === 0 || b <= buoc[i - 1] + 1e-9)),
    `dãy: ${buoc.map((b) => b.toFixed(3)).join(' → ')}`,
  );
  const soBuoc = new Set(buoc.map((b) => b.toFixed(6))).size;
  check(
    `B2 · bước nhận ít nhất 4 giá trị KHÁC NHAU trên dải zoom (đo được ${soBuoc})`,
    soBuoc >= 4,
    'thước không đổi bước ⇒ zoom chỉ kéo giãn, không phải zoom ngữ nghĩa',
  );
  check(
    'B3 · zoom XA nhất ⇒ nhãn dạng `H:MM:SS` (không chữ số lẻ, không khung) và bước ≥ 30 s',
    /^\d+:\d\d:\d\d$/.test(dai[0].nhan) && (dai[0].buoc as number) >= 30,
    `nhãn «${dai[0].nhan}», bước ${dai[0].buoc}`,
  );
  const nacGan = dai.find((d) => (d.buoc ?? Infinity) < 1);
  check(
    'B4 · có nấc mà bước < 1 s, và nhãn ở đó MANG chữ số lẻ hoặc phần khung',
    Boolean(nacGan) && /[.:]\d\d?$/.test(nacGan!.nhan) && nacGan!.nhan.split(':').length + nacGan!.nhan.split('.').length > 4,
    nacGan ? `nhãn «${nacGan.nhan}» ở zoom ${nacGan.zoom}` : 'không nấc nào xuống dưới 1 s',
  );

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // C · fps THẬT, KHÔNG BỊA 30 (luật N-quater-4)
  // ════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── C. Nhãn khung hình đọc fps THẬT của nguồn, và im lặng khi chưa probe được');
  const boiSo = (x: number, don: number) => Math.abs(x / don - Math.round(x / don)) < 1e-6;

  const doKhungTaiZoom = async (fps: number | null, zoom: number) => {
    await dungBan(fps);
    await datZoom(zoom);
    const chinh = docVach().filter((v) => v.chinh);
    return { nhan: chinh[1]?.nhan ?? '', buoc: buocTheoNhan(chinh, fps).buoc };
  };

  {
    const r24 = await doKhungTaiZoom(24, 190);
    check(
      `C1 · nguồn 24 fps ở zoom 190 ⇒ nhãn khung hình «${r24.nhan}» và bước là BỘI SỐ của 1/24`,
      /^\d+:\d\d:\d\d:\d\d$/.test(r24.nhan) && r24.buoc !== null && boiSo(r24.buoc, 1 / 24),
      `nhãn «${r24.nhan}», bước ${r24.buoc}`,
    );
    check(
      'C1b · … và KHÔNG là bội của 1/30 — nếu trùng cả hai thì C1 xanh vì trùng số, không vì đọc đúng fps',
      r24.buoc !== null && !boiSo(r24.buoc, 1 / 30),
      `bước ${r24.buoc} chia hết cho 1/30 ⇒ phép C1 không phân biệt được 24 với 30`,
    );
    const quayVong = parseTimecode(r24.nhan, { fps: 24 });
    check(
      'C1c · nhãn khung QUAY VÒNG được qua `parseTimecode` — hàm in và hàm đọc không trôi khỏi nhau',
      quayVong !== null && Math.abs(quayVong - (r24.buoc as number)) < 1 / 24,
      `parse «${r24.nhan}» ra ${quayVong}, bước ${r24.buoc}`,
    );

    const r30 = await doKhungTaiZoom(30, 190);
    check(
      `C2 · nguồn 30 fps cùng zoom ⇒ bước là bội của 1/30 và nhãn khung «${r30.nhan}»`,
      /^\d+:\d\d:\d\d:\d\d$/.test(r30.nhan) && r30.buoc !== null && boiSo(r30.buoc, 1 / 30),
      `nhãn «${r30.nhan}», bước ${r30.buoc}`,
    );
    check(
      'C2b · hai fps cho HAI bước khác nhau — cùng zoom, cùng thước, chỉ khác con số nguồn khai',
      r24.buoc !== null && r30.buoc !== null && Math.abs(r24.buoc - r30.buoc) > 1e-9,
      `24fps ${r24.buoc}, 30fps ${r30.buoc} — bằng nhau nghĩa là fps không đi vào phép tính`,
    );

    const rKhong = await doKhungTaiZoom(null, 190);
    check(
      'C3 · CHƯA PROBE ĐƯỢC fps ⇒ thước KHÔNG in một nhãn khung nào (không bịa 30 fps)',
      !/^\d+:\d\d:\d\d:\d\d$/.test(rKhong.nhan),
      `vẫn in «${rKhong.nhan}» dù nguồn không khai fps`,
    );
    check(
      'C3b · … nhưng vẫn có thước dùng được: nhãn dạng giây/phần giây',
      /^\d+:\d\d:\d\d(\.\d+)?$/.test(rKhong.nhan),
      `nhãn «${rKhong.nhan}»`,
    );
  }

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // D · VẠCH PHỤ — «tick lớn khi xa, tick nhỏ khi gần»
  // ════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── D. Vạch phụ: mật độ mốc đổi theo zoom, và ở mức khung là ĐÚNG MỘT KHUNG');
  {
    /* CÓ VẠCH PHỤ THÌ KHOẢNG CỦA NÓ PHẢI NHỎ DẦN KHI PHÓNG TO. Đây mới là câu «zoom xa: tick lớn
       / zoom gần: tick nhỏ» phát biểu ra thành số. Bản đầu của gate này hỏi một câu SAI — «zoom
       xa nhất phải KHÔNG có vạch phụ nào» — và nó đỏ ngay lượt chạy đầu: ở zoom 2, nhãn cách nhau
       15 phút và bốn vạch phụ mỗi 3 phút là mốc đọc được, không phải rác. Câu đúng là câu về XU
       HƯỚNG, không phải về sự vắng mặt. */
    const coPhu = dai.filter((d) => d.buocPhu > 0);
    check(
      `D1 · mọi nấc zoom đều có vạch phụ để ngắm giữa hai con số (${coPhu.length}/${dai.length} nấc)`,
      coPhu.length >= dai.length - 2,
      `chỉ ${coPhu.length} nấc có vạch phụ`,
    );
    const dayPhu = coPhu.map((d) => d.buocPhu);
    check(
      'D2 · bước vạch phụ KHÔNG BAO GIỜ tăng khi zoom tăng — «tick lớn khi xa, tick nhỏ khi gần»',
      dayPhu.every((b, i) => i === 0 || b <= dayPhu[i - 1] + 1e-9),
      `dãy: ${dayPhu.map((b) => b.toFixed(4)).join(' → ')}`,
    );
    const soPhuKhac = new Set(dayPhu.map((b) => b.toFixed(6))).size;
    check(
      `D2b · … và nó nhận ít nhất 4 giá trị khác nhau (đo ${soPhuKhac}) — mật độ mốc THẬT SỰ đổi`,
      soPhuKhac >= 4,
      'vạch phụ giữ nguyên một bước ⇒ chỉ có bề rộng đổi, thông tin thì không',
    );
    /* SÀN 4 px LÀ SÀN CỦA GATE, KHÔNG PHẢI SÀN CỦA `zoom.ts` (nó dùng 8). Cố ý lỏng hơn: gate
       chỉ được nói câu chắc chắn đúng — dưới 4 px thì vạch thành hoa văn. Nới hay siết con số của
       mã đang đo đều là để mã tự chấm điểm mình. */
    const hepNhat = Math.min(...coPhu.map((d) => d.buocPhu * d.pps));
    check(
      `D3 · vạch phụ hẹp nhất vẫn ${hepNhat.toFixed(1)} px — không nấc nào biến thước thành hoa văn`,
      hepNhat >= 4,
      `hẹp nhất ${hepNhat.toFixed(2)} px`,
    );

    /* MỨC KHUNG HÌNH: zoom 170 trên nguồn 24 fps — chỗ bước chính là 5 khung, nên còn chỗ cho
       vạch phụ. (Ở zoom 190 bước chính ĐÃ là 1 khung: không còn gì nhỏ hơn để chia, và không có
       vạch phụ ở đó là đúng chứ không phải thiếu — bản đầu của gate hỏi nhầm ở đúng nấc ấy.) */
    await dungBan(24);
    const ppsK = await datZoom(170);
    const vachK = docVach();
    const phuK = vachK.filter((v) => !v.chinh);
    let kheK = Infinity;
    for (let i = 0; i + 1 < vachK.length; i += 1) {
      const d = vachK[i + 1].left - vachK[i].left;
      if (d > 1e-9 && d < kheK) kheK = d;
    }
    const khoangPhu = phuK.length > 0 && Number.isFinite(kheK) ? kheK / ppsK : 0;
    check(
      `D4 · ở mức khung hình (zoom 170, nguồn 24 fps) có vạch phụ (${phuK.length} vạch)`,
      phuK.length > 0,
      'không vạch phụ nào ⇒ giữa hai timecode khung không còn ranh giới khung nào để ngắm',
    );
    check(
      `D4b · khoảng vạch phụ = ĐÚNG một khung 24 fps (đo ${khoangPhu.toFixed(6)} s, 1/24 = ${(1 / 24).toFixed(6)})`,
      Math.abs(khoangPhu - 1 / 24) < 1e-6,
      `đo ${khoangPhu}`,
    );
    check(
      'D4c · … và KHÔNG bằng 1/30 — nếu bằng cả hai thì phép trên xanh vì trùng số, không vì đọc fps',
      Math.abs(khoangPhu - 1 / 30) > 1e-6,
      `đo ${khoangPhu} trùng 1/30`,
    );

    /* NẤC KHUNG THỨ HAI, VÀ NÓ CÓ VÌ MỘT PHÉP NGHỊCH ĐÃ LỌT. Ở zoom 170 bước chính là 5 khung,
       nên «chia bước chính cho 5» và «đúng một khung» ra CÙNG một con số — phép nghịch ⑧ (vạch
       phụ bỏ lưới khung, luôn chia 5) chạy ra XANH ở đó. Zoom 180 cho bước chính 2 khung: chia 5
       ra 0,4 khung, không còn trùng, nên bệnh lộ ra. Một phép chỉ đúng ở một nấc là một phép
       chưa đo gì. */
    const ppsK2 = await datZoom(180);
    const vachK2 = docVach();
    const phuK2 = vachK2.filter((v) => !v.chinh);
    let kheK2 = Infinity;
    for (let i = 0; i + 1 < vachK2.length; i += 1) {
      const d = vachK2[i + 1].left - vachK2[i].left;
      if (d > 1e-9 && d < kheK2) kheK2 = d;
    }
    const khoangPhu2 = phuK2.length > 0 && Number.isFinite(kheK2) ? kheK2 / ppsK2 : 0;
    const chinhK2 = vachK2.filter((v) => v.chinh);
    const buocK2 = buocTheoNhan(chinhK2, 24).buoc ?? 0;
    check(
      `D5 · zoom 180 / 24 fps: bước chính ${(buocK2 * 24).toFixed(2)} khung (KHÔNG chia hết cho 5 — điều kiện để phép D5b có nghĩa)`,
      Math.abs(buocK2 * 24 - Math.round(buocK2 * 24)) < 1e-6 && Math.round(buocK2 * 24) % 5 !== 0,
      `bước ${buocK2} s = ${(buocK2 * 24).toFixed(3)} khung`,
    );
    check(
      `D5b · … và vạch phụ ở đó VẪN đúng một khung (đo ${khoangPhu2.toFixed(6)} s)`,
      Math.abs(khoangPhu2 - 1 / 24) < 1e-6,
      `đo ${khoangPhu2}, 1/24 = ${(1 / 24).toFixed(6)}`,
    );
  }

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // E · ĐẦU ĐỌC XUYÊN QUA TẤT CẢ LÀN
  // ════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── E. Đầu đọc xuyên thước + overlay + video + phụ đề + nhạc');
  await dungBan(30);
  await datZoom(60);
  {
    const dd = host.querySelector('[data-cut-playhead]') as HTMLElement | null;
    check('E1 · đầu đọc có mặt', Boolean(dd));
    check(
      'E2 · đầu đọc là ANH EM của hàng thước và của CẢ BỐN làn — không nằm trong làn nào',
      cungCha(host, '[data-cut-playhead]', [
        '[data-cut-ruler]',
        '[data-lane="overlay"]',
        '[data-lane="clip"]',
        '[data-lane="phude"]',
        '[data-lane="audio"]',
      ]),
      `cha của đầu đọc: ${dd?.parentElement?.className ?? '—'}`,
    );
    const cls = String(dd?.className ?? '');
    check(
      'E3 · đầu đọc trải HẾT chiều cao khối chung (`absolute` + `top-0` + `bottom-0`)',
      /\babsolute\b/.test(cls) && /\btop-0\b/.test(cls) && /\bbottom-0\b/.test(cls),
      `class: ${cls.slice(0, 140)}`,
    );
    check(
      'E4 · khối chung ấy `relative` — không thì `top-0/bottom-0` neo vào một khối khác và vạch cụt',
      /\brelative\b/.test(String(dd?.parentElement?.className ?? '')),
      `class cha: ${dd?.parentElement?.className ?? '—'}`,
    );
  }

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // F · HUY HIỆU «REC» THƯỜNG TRỰC ĐÃ ĐI, BONG BÓNG TIMECODE THAY CHỖ
  // ════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── F. «● REC» không còn là trạng thái thường; bong bóng timecode khi rê/hover');
  {
    const dd = host.querySelector('[data-cut-playhead]') as HTMLElement | null;
    check(
      'F1 · trong đầu đọc KHÔNG còn chữ «REC» thường trực (REC chỉ khi đang ghi)',
      !/REC/.test(dd?.textContent ?? ''),
      `đầu đọc còn chữ: «${dd?.textContent}»`,
    );
    const bong = host.querySelector('[data-cut-playhead-bong]') as HTMLElement | null;
    check('F2 · có bong bóng timecode', Boolean(bong));
    const clsBong = String(bong?.className ?? '');
    check(
      'F3 · lúc KHÔNG rê: bong bóng `hidden`, chỉ hiện qua `peer-hover/thuoc:flex` (CSS thuần — một `onMouseEnter` ở hàng thước sẽ vẽ lại cả cây clip)',
      /\bhidden\b/.test(clsBong) && /peer-hover\/thuoc:flex/.test(clsBong),
      `class: ${clsBong}`,
    );
    const thuoc = host.querySelector('[data-cut-ruler]') as HTMLElement | null;
    check(
      'F4 · hàng thước mang `peer/thuoc`',
      /\bpeer\/thuoc\b/.test(String(thuoc?.className ?? '')),
      `class thước: ${String(thuoc?.className ?? '').slice(0, 120)}`,
    );
    /* `peer` của CSS là bộ chọn ANH EM ĐỨNG SAU (`~`). Bong bóng đứng TRƯỚC hàng thước thì lớp
       `peer-hover/thuoc:flex` vẫn biên dịch ra, vẫn không có lỗi nào, và cửa hover chết trong im
       lặng. Đây là phép duy nhất bắt được điều đó. */
    let sau = false;
    if (thuoc && bong && thuoc.parentElement === bong.parentElement) {
      const con = Array.from(thuoc.parentElement!.children);
      sau = con.indexOf(bong) > con.indexOf(thuoc);
    }
    check(
      'F5 · bong bóng đứng SAU hàng thước trong cùng một cha — điều kiện sống còn của `~` (peer)',
      sau,
      'bong bóng không phải anh em đứng sau ⇒ hover không bao giờ bật, không lỗi nào báo',
    );
    useStore.getState().setCurrentTime(21.04);
    await nhip();
    const bong2 = host.querySelector('[data-cut-playhead-bong]') as HTMLElement | null;
    check(
      'F6 · bong bóng in ĐÚNG timecode của đầu đọc, hai chữ số lẻ',
      (bong2?.textContent ?? '').trim() === '0:00:21.04',
      `in ra «${bong2?.textContent?.trim()}»`,
    );
    const x = /translateX\(([-\d.]+)px\)/.exec(bong2?.style?.transform ?? '')?.[1];
    const pps = zoomToPixelsPerSecond(useStore.getState().timelineZoom);
    check(
      'F7 · … và đứng đúng trên vạch: translateX = currentTime × px/s',
      x !== undefined && Math.abs(Number(x) - 21.04 * pps) < 1e-3,
      `bong bóng ở ${x}, vạch ở ${(21.04 * pps).toFixed(3)}`,
    );
  }

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // G · HIỆU NĂNG: RÊ ĐẦU ĐỌC KHÔNG ĐƯỢC VẼ LẠI CÂY CLIP
  // ════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── G. Rê đầu đọc: cây clip phải ĐỨNG YÊN, và quan sát viên phải tự chứng minh');
  {
    const lanClip = host.querySelector('[data-lane="clip"]') as HTMLElement;
    const dd = host.querySelector('[data-cut-playhead]') as HTMLElement;
    let doiClip = 0;
    let doiDauDoc = 0;
    const MO = (win as any).MutationObserver;
    const o1 = new MO(() => {
      doiClip += 1;
    });
    const o2 = new MO(() => {
      doiDauDoc += 1;
    });
    o1.observe(lanClip, { subtree: true, childList: true, attributes: true, characterData: true });
    o2.observe(dd, { subtree: true, childList: true, attributes: true, characterData: true });
    for (let i = 0; i < 40; i += 1) {
      useStore.getState().setCurrentTime(30 + i * 0.05);
      await tick();
    }
    await nhip();
    o1.disconnect();
    o2.disconnect();
    check(
      `đối chứng ③ · quan sát viên CÓ đếm được thay đổi ở đầu đọc (${doiDauDoc} lượt) — nếu đây là 0 thì con số bên dưới không chứng minh gì`,
      doiDauDoc > 0,
      'MutationObserver không thấy gì cả ⇒ máy đo chưa gắn',
    );
    check(
      `G1 · 40 lượt dời đầu đọc ⇒ cây clip KHÔNG đổi một node nào (đo ${doiClip})`,
      doiClip === 0,
      `${doiClip} lượt biến đổi trong [data-lane="clip"] ⇒ đầu đọc đang kéo cả cây thẻ vẽ lại`,
    );

    /* ── G2: CHỖ ĐĂNG KÝ `currentTime` PHẢI Ở LÁ, KHÔNG Ở THÂN ────────────────────────────────
       G1 đo DOM, và DOM là một thước THIẾU cho câu này — phép nghịch ⑦ (thêm
       `useStore((s) => s.currentTime)` vào chính thân `Timeline`) chạy ra XANH ở G1: `SegmentCard`
       là `React.memo`, props không đổi nên nó bail-out và không node nào nhúc nhích. Nhưng thân
       `Timeline` thì ĐÃ vẽ lại 40 lần — mỗi lần đi lại toàn bộ `useMemo`, dựng lại mảng vạch, so
       lại props của 31 thẻ. Đó đúng là thứ `Timeline.tsx` dòng 439 hứa không làm.
       DOM không nhìn thấy điều ấy, nên phép này hỏi thẳng MÃ. Và nó tự chứng minh trước: cùng
       biểu thức ấy PHẢI tìm được đăng ký hợp lệ trong `Playhead` — không tìm được thì nó đang
       quét sai chỗ và mọi «✓» của nó là trang trí. */
    const nguon = readFileSync(join(APP, 'src', 'cut', 'components', 'Timeline', 'Timeline.tsx'), 'utf8');
    const boChuThich = (ma: string) => ma.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
    /* CẤM ĐÚNG MỘT HÌNH DẠNG: selector TRẢ THẲNG `s.currentTime`. Đó là hình dạng duy nhất
       khiến zustand thấy giá trị mới ở MỌI nhịp phát và vẽ lại người gọi 60 lần một giây. Một
       selector ĐỌC `currentTime` bên trong rồi trả về một giá trị suy ra (thân `Timeline` đang có
       đúng một cái như thế: `s.segments.some((seg) => s.currentTime …)` — trả về boolean) chỉ vẽ
       lại khi cái boolean ấy LẬT, tức vài lần trong cả buổi dựng. Cấm cả hai là kết oan một lối
       viết đúng và ép người sau đi vòng; cấm không cái nào là để lọt phép nghịch ⑦. */
    const DANG_KY = /useStore\(\s*\(\s*(\w+)\s*\)\s*=>\s*\1\.currentTime\s*[,)]/g;
    const truocThan = boChuThich(nguon.slice(0, nguon.indexOf('export const Timeline: React.FC')));
    const trongThan = boChuThich(nguon.slice(nguon.indexOf('export const Timeline: React.FC')));
    check(
      `đối chứng ③b · biểu thức quét TÌM ĐƯỢC đăng ký \`currentTime\` ở các component lá (${(truocThan.match(DANG_KY) ?? []).length} chỗ: Playhead, BongTimecode…)`,
      (truocThan.match(DANG_KY) ?? []).length >= 2,
      'quét không thấy gì ⇒ nó đang tìm sai chỗ, phép G2 vô nghĩa',
    );
    const trongThanCo = trongThan.match(DANG_KY) ?? [];
    check(
      'G2 · THÂN `Timeline` (cha của 31 thẻ clip) KHÔNG tự đăng ký `currentTime` — chỉ component lá được',
      trongThanCo.length === 0,
      `${trongThanCo.length} chỗ: ${trongThanCo.map((x) => x.replace(/\s+/g, ' ').slice(0, 70)).join(' | ')}`,
    );
  }

  root.unmount();
  console.log(`\n${failures.length === 0 ? '✓' : '✗'} ${passed} phép xanh, ${failures.length} phép đỏ`);
  if (failures.length) {
    for (const f of failures) console.log(`   · ${f}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
