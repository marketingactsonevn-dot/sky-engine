/**
 * GATE THẺ CLIP — HAI VÙNG, ĐỔI TÊN TẠI CHỖ, MENU HÀNH ĐỘNG, CO THEO BỀ RỘNG
 * (mũi B của đợt Timeline-Redesign, 09/09/2026)
 *
 *   npx tsx scripts/cut/verify-the-clip.ts        (npm run check:cut:theclip)
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * BỐN HÀNH VI MỚI, VÀ VÌ SAO KHÔNG CỔNG NÀO CŨ VỚI TỚI CHÚNG
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * Vùng thẻ clip có 53 cổng canh, nhưng chúng canh những thứ KHÁC: `check:cut:daorec` canh lưỡi dao
 * và thanh REC, `check:cut:magnet` canh nam châm khi trim, `check:cut:tachtieng` canh sóng và cờ
 * `-an`, `check:cut:thumbnail` canh dịch vụ ảnh. Bốn thứ dưới đây thì chưa cái nào hỏi:
 *
 *   §2/§25  HÌNH của thẻ: hàng thông tin và dải phim là HAI VÙNG XẾP DỌC, và nội dung hàng ấy
 *           tự rụng theo bốn bậc bề rộng. Trước mũi này thẻ là ba hàng chữ chồng lên ô ảnh.
 *   §5      Đổi tên NGAY TRÊN THẺ, không hộp thoại.
 *   §7      Một menu, hai cửa (chuột phải + nút `•••`), và Xoá nằm cuối menu chứ không còn là
 *           một cái thùng rác 20px trên thân thẻ.
 *   §9      Trạng thái chọn KHÔNG được phủ màu lên dải phim.
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * THREE TRAPS OF THIS BENCH ITSELF (§C-45 in docs/BAY-CHUNG.md, plus docs/BAY-FAST-CUT.md §C-46 and §C-47)
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *  · #45 — MOUNT DƯỚI `React.StrictMode`. `main.tsx` bọc `<App>` trong StrictMode, nên mọi effect
 *    của app thật chạy qua đúng một lượt gắn → dọn → gắn lại. Một bàn đo bỏ StrictMode không bao
 *    giờ đi qua lượt dọn, tức mù với cả một lớp lỗi mount/cleanup — đúng lớp đã giết cọ Thiết kế.
 *    Thẻ này đăng ký `useSegmentThumbnail`, `useSongEnvelope` và năm listener của `<HopClip>`, nên
 *    nó có đủ thứ để hỏng theo kiểu ấy.
 *  · #46 — KHÔNG hỏi gì về NỘI DUNG ảnh ở đây. jsdom trả lời hộ engine (gán `currentTime` rồi đọc
 *    lại ra ngay), nên mọi câu «ô này là khung giây mấy» hỏi trong jsdom đều là câu hỏi jsdom tự
 *    trả lời. Chỗ hỏi đúng là `check:cut:thumbnail` (đã có môi trường giả mô hình hoá `seeked`).
 *    Ở đây chỉ hỏi HÌNH DẠNG: có bao nhiêu ô, dải cao bao nhiêu, dải nằm trong vùng nào.
 *  · #47 — THƯỚC KHÔNG ĐƯỢC DỰNG BẰNG CÔNG THỨC CỦA MÃ ĐANG ĐO. Gate này KHÔNG import
 *    ngưỡng của `clipDoRong.ts`, KHÔNG import `DAI_CAO_PX`, KHÔNG import một ngưỡng nào của `SegmentCard`.
 *    Mọi con số kỳ vọng dưới đây được GÕ THẲNG (300 / 150 / 70 · 62 / 86 / 24), lấy từ spec và từ
 *    hình học của làn hình (`LANE_VIDEO_H` 96 − `top-1`/`bottom-1` 8 − hai viền 2 = 86). Đổi hằng
 *    trong `clipDoRong.ts` mà quên đổi ở đây thì gate ĐỎ — đó chính là việc của nó.
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * ĐỐI CHỨNG DƯƠNG (luật mẫu-số-0 của repo)
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * Mỗi khối mở bằng một phép hỏi «máy đo có thấy gì không». Ra 0 thẻ, 0 ô, 0 mục menu ⇒ ĐỎ ngay
 * tại đó, chứ không để 30 phép sau xanh vì chúng đang đo một cái DOM rỗng.
 *
 * ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (09/09 — gieo lỗi vào mã, chạy lại gate, đọc số, rồi trả mã về):
 *   ① `BAC_DU_PX` 300 → 150 (clipDoRong.ts)                    ⇒ §3 ĐỎ 4 phép: thẻ 200px in số
 *      thứ tự «#1», in chữ KEEP, mọc lại nút tắt tiếng và in tên sản phẩm — đúng bốn thứ §25 bảo
 *      phải rụng ở bậc ấy.
 *   ② `heightPx` của dải luôn = lòng thẻ (86) ⇒ §2 ĐỎ 1 phép: dải cao 86 trong khi hàng thông
 *      tin đã ăn 24 ⇒ hai vùng CHỒNG nhau 24px, đúng cái §2 sinh ra để bỏ.
 *   ②b một `<button>` gieo vào trong vùng dải ⇒ §2 ĐỎ 1 phép («đếm được 1»).
 *   ③ đổi `data-delete-clip` thành một tên khác ⇒ §5 ĐỎ 4 phép (có mục · đứng cuối · glyph đỏ ·
 *      xoá thật — clip vẫn còn trong store: «1 → 1»).
 *   ④ trả `onDoubleClick` của thẻ về `stopPropagation` suông ⇒ §4 ĐỎ 3 phép và TỔNG SỐ PHÉP TỤT
 *      63 → 59 (bốn phép Enter/Esc nằm sau `if (o)` nên chúng không chạy) — cả hai dấu hiệu ấy
 *      đều là đỏ, và số phép tụt là dấu hiệu thứ hai đáng để ý.
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { moMoiTruong, bamTrai, chuotPhai, nhayDup, goInput, goPhim } from './dom-that';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

let xanh = 0;
const do_: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  if (ok) {
    xanh += 1;
    console.log(`  ✓ ${ten}`);
  } else {
    do_.push(ten);
    console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

/* ── EXPECTED NUMBERS, TYPED LITERALLY (§C-47 of `docs/BAY-FAST-CUT.md`) ──────────────────── */
/** Bốn bậc bề rộng (`clipDoRong.ts`). */
const BAC_DU = 300;
const BAC_GON = 150;
const BAC_TEN = 70;
/** Hàng thông tin 22–28px; hình học làn hình cho lòng thẻ 86px. */
const CAO_LONG_THE = 86;
const CAO_HANG_TIN = 24;
const CAO_DAI_KHI_CO_HANG = CAO_LONG_THE - CAO_HANG_TIN; // 62
/**
 * WAVE ROW 20px, TYPED LITERALLY (§C-47 of `docs/BAY-FAST-CUT.md`).
 *
 * Gate này KHÔNG import `SONG_HANG_H_PX` của `SegmentCard`: nếu nó hỏi mã về chính con số mã
 * đang dùng thì nó chỉ trả lời được «thẻ có nhất quán với chính nó không», chứ không trả lời được
 * câu Boss hỏi — «ảnh có bị sóng đè không, và ảnh còn lại bao nhiêu». Ba con số dưới đây lấy từ
 * hình học của làn hình (96 − 8 − 2 = 86), từ hàng thông tin (24) và từ chiều cao dải
 * sóng đã có từ mũi F13 (20). Đổi hằng trong thẻ mà quên đổi ở đây thì gate ĐỎ — đó là việc của nó.
 */
const CAO_HANG_SONG = 20;
/** Dải phim trên một clip CÓ hàng sóng: 86 − 24 − 20. */
const CAO_DAI_KHI_CO_SONG = CAO_LONG_THE - CAO_HANG_TIN - CAO_HANG_SONG; // 42

const NGUON = { path: '/tmp/nguon-B.mp4', name: 'nguon-B.mp4', sizeBytes: 30_000_000 };
const URL_NGUON = 'asset://nguon-B.mp4';

async function main(): Promise<void> {
  console.log('\n═══ THẺ CLIP: HAI VÙNG · ĐỔI TÊN TẠI CHỖ · MENU · CO THEO BỀ RỘNG ═══');

  const { win } = moMoiTruong();
  /* The thumbnail queue's `<video>`: jsdom throws «not implemented» for `load()`/`pause()`, so both
     are stubbed. This gate asks nothing about image content (§C-46 of `docs/BAY-FAST-CUT.md`);
     it only needs the strip in the DOM. */
  const media = win.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  media.load = function () {};
  media.pause = function () {};

  // Import SAU khi môi trường DOM đã dựng — import tĩnh bị hoist là React thấy window rỗng.
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { SegmentCard } = await import('../../src/cut/components/Timeline/SegmentCard');

  /** Probe của một file 1920×1080 CÓ tiếng — đủ cho tỉ lệ ô, sàn seek và dải sóng. */
  const probe = {
    durationSec: 120,
    startTimeSec: 0,
    sizeBytes: NGUON.sizeBytes,
    formatName: 'mov,mp4',
    bitrateBps: 0,
    streams: [],
    video: { index: 0, codecType: 'video', codecName: 'h264', width: 1920, height: 1080, fps: 30 },
    audio: { index: 1, codecType: 'audio', codecName: 'aac' },
  };

  const clip = (over: Record<string, unknown> = {}) => ({
    id: 'seg-B',
    startTime: 10,
    endTime: 20,
    // 0, KHÔNG phải 100: cửa sổ nhìn truyền vào là toạ độ TIMELINE, nên một clip đặt ở giây 100
    // với cửa sổ [0, 4000px] sẽ nằm ngoài cửa sổ ở mọi mức zoom lớn và dải xin 0 ô — dàn cảnh
    // hỏng chứ không phải mã hỏng.
    timelineStart: 0,
    tag: 'Close-up: Nen',
    product: 'Serum A',
    isRetained: true,
    sourceId: 'nguon-B',
    overlayIds: [],
    musicIds: [],
    ...over,
  });

  /**
   * Builds the card MOUNTED UNDER StrictMode (§C-45 of `docs/BAY-CHUNG.md`). Returns host + root so the test cleans up.
   *
   * `probeRieng` (mũi SÓNG-HÀNG 09/09): cho phép dựng một nguồn KHÔNG CÓ luồng tiếng. Không có
   * cửa ấy thì gate không hỏi được câu «hàng sóng có biết VẮNG MẶT không» — mà một hàng luôn mọc
   * là một hàng ăn 20px của dải phim trên cả những clip câm tịt.
   */
  const dungThe = async (
    pps: number,
    over: Record<string, unknown> = {},
    beds: unknown[] = [],
    probeRieng: unknown = probe,
  ) => {
    const seg = clip(over);
    useStore.setState({
      sources: [{ id: 'nguon-B', ref: NGUON, probe: probeRieng, url: URL_NGUON }],
      segments: [seg],
      musicTracks: beds,
      videoUrl: URL_NGUON,
      sourceRef: NGUON,
      selectedSegmentId: null,
      selectedSegmentIds: [],
      undoStack: [],
      redoStack: [],
    } as never);
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(
        React.createElement(
          React.StrictMode,
          null,
          React.createElement(SegmentCard as never, {
            segment: seg,
            index: 0,
            pixelsPerSecond: pps,
            viewLeftPx: 0,
            viewWidthPx: 4000,
          } as never),
        ),
      );
    });
    const the = host.querySelector('[data-seg-id]') as HTMLElement | null;
    const don = async () => {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    };
    return { host, the, don, segId: seg.id };
  };

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §1 · ĐỐI CHỨNG DƯƠNG — máy đo có thấy gì không
   * ══════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── §1 · đối chứng dương: thẻ, hàng thông tin, vùng dưới, ô dải đều có mặt');
  {
    const { the, host, don } = await dungThe(40); // 10 s × 40 = 400 px ⇒ bậc «đủ chữ»
    check('[đối chứng dương] thẻ clip lên DOM', Boolean(the));
    check('[đối chứng dương] hàng thông tin có mặt', Boolean(host.querySelector('[data-clip-infobar]')));
    check('[đối chứng dương] vùng dưới có mặt', Boolean(host.querySelector('[data-clip-than]')));
    const dai = host.querySelector('[data-filmstrip]') as HTMLElement | null;
    const soO = Number(dai?.getAttribute('data-filmstrip') ?? 0);
    check(
      '[đối chứng dương] dải phim xin được ít nhất một ô (0 ô ⇒ mọi kết luận dưới đây rỗng)',
      soO >= 1,
      `data-filmstrip = ${dai?.getAttribute('data-filmstrip') ?? '(không có dải)'}`,
    );
    await don();
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §2 · BA BĂNG XẾP DỌC, KHÔNG CHỒNG NHAU (P0-②; mũi SÓNG-HÀNG 09/09)
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Đây là phép thử của chính lời than trong spec: «Timeline hiện tại đang nhồi quá nhiều thông
   * tin vào trong video clip» — và từ 09/09 nó còn là phép thử của lời Boss: «audio trước khi
   * tách cần nằm ở MỘT HÀNG RIÊNG ngay dưới ảnh thumbnail, chứ không được chèn đè lên thumbnail».
   *
   * VÌ SAO PHÉP CŨ KHÔNG BẮT ĐƯỢC LỖI ẤY, và đây là bài học của chính khối này: bản trước hỏi
   * đúng HAI câu — «có control nào trong vùng dải không» và «dải cao đúng 62 không». Dải sóng đè
   * lên thumbnail KHÔNG phải control (nó `pointer-events-none` + `aria-hidden`) và nó KHÔNG đổi
   * chiều cao dải (nó nằm ĐÈ, `position:absolute`), nên nó lọt qua cả hai câu và sống được từ
   * mũi F13 tới hôm nay. Câu đúng phải hỏi là «ba băng cộng lại có bằng lòng thẻ không» — một
   * lớp phủ thì KHÔNG cộng vào tổng, nên nó lộ ra ngay.
   *
   * Bốn câu, cả bốn trả lời được trong jsdom (không cần layout):
   *   a. hàng thông tin và vùng dưới là HAI EM RUỘT của thẻ, hàng ĐỨNG TRƯỚC;
   *   b. KHÔNG một control nào nằm trong vùng dưới — «không để button/icon đè lên thumbnail»;
   *   c. băng ẢNH và hàng SÓNG là hai em ruột trong vùng dưới, ảnh đứng trước, và hàng sóng
   *      KHÔNG chứa dải phim (nếu nó chứa thì «hàng riêng» chỉ là một cái tên);
   *   d. 24 + 42 + 20 = 86 — ba băng LỢP KÍN lòng thẻ, không hụt không thừa một px.
   */
  console.log('\n─── §2 · ba băng xếp dọc: thông tin · ảnh · sóng — lợp kín, không đè nhau');
  {
    const { the, host, don } = await dungThe(40);
    const hang = host.querySelector('[data-clip-infobar]') as HTMLElement;
    const than = host.querySelector('[data-clip-than]') as HTMLElement;
    check('hàng thông tin là con TRỰC TIẾP của thẻ', hang?.parentElement === the);
    check('vùng dưới là con TRỰC TIẾP của thẻ (em ruột của hàng, không nằm trong nó)',
      than?.parentElement === the && !hang?.contains(than));
    const con = the ? Array.from(the.children) : [];
    check('hàng thông tin ĐỨNG TRƯỚC vùng dưới trong DOM',
      con.indexOf(hang) >= 0 && con.indexOf(hang) < con.indexOf(than),
      `vị trí hàng ${con.indexOf(hang)} · vị trí vùng ${con.indexOf(than)}`);

    const controlTrongVung = than?.querySelectorAll('button, input, a, [role="button"]').length ?? -1;
    check('KHÔNG một control nào nằm trong vùng dải phim (§2: không để icon đè thumbnail)',
      controlTrongVung === 0, `đếm được ${controlTrongVung}`);

    const anh = host.querySelector('[data-clip-anh]') as HTMLElement | null;
    const hangSong = host.querySelector('[data-song-hang]') as HTMLElement | null;
    const dai = host.querySelector('[data-filmstrip]') as HTMLElement | null;
    check('[đối chứng dương] clip CÓ tiếng ⇒ hàng sóng có mặt (0 hàng ⇒ mọi phép dưới đây rỗng)',
      Boolean(hangSong));
    check('băng ẢNH và hàng SÓNG là HAI EM RUỘT trong vùng dưới, ảnh ĐỨNG TRƯỚC',
      Boolean(anh && hangSong) &&
        anh?.parentElement === than &&
        hangSong?.parentElement === than &&
        Array.from(than.children).indexOf(anh as HTMLElement) <
          Array.from(than.children).indexOf(hangSong as HTMLElement));
    check('hàng sóng KHÔNG chứa dải phim, và dải phim KHÔNG chứa hàng sóng (không đè, thật sự)',
      Boolean(dai) && !hangSong?.contains(dai as Node) && !(dai as Node)?.contains(hangSong as Node));
    check('dải sóng nằm TRONG hàng sóng, không nằm trong băng ảnh (lệnh Boss 09/09)',
      Boolean(host.querySelector('[data-song-hang] [data-song-clip]')) &&
        !anh?.querySelector('[data-song-clip]'));

    check(`hàng sóng cao ĐÚNG ${CAO_HANG_SONG}px`,
      hangSong?.style.height === `${CAO_HANG_SONG}px`, `height = ${hangSong?.style.height ?? '(không có hàng)'}`);
    check(`dải phim cao ĐÚNG ${CAO_DAI_KHI_CO_SONG}px = lòng thẻ ${CAO_LONG_THE} − hàng ${CAO_HANG_TIN} − sóng ${CAO_HANG_SONG}`,
      dai?.style.height === `${CAO_DAI_KHI_CO_SONG}px`, `height = ${dai?.style.height ?? '(không có dải)'}`);
    /* PHÉP CỘNG LÀ PHÉP CHÍNH CỦA §2 — nó là thứ một lớp PHỦ không bao giờ thoả được. */
    const tong = CAO_HANG_TIN + Number.parseFloat(dai?.style.height ?? 'NaN') +
      Number.parseFloat(hangSong?.style.height ?? 'NaN');
    check(`ba băng cộng lại ĐÚNG lòng thẻ ${CAO_LONG_THE}px — không hụt, không thừa, không đè`,
      tong === CAO_LONG_THE, `24 + ${dai?.style.height} + ${hangSong?.style.height} = ${tong}`);
    check('dải phim nằm TRONG vùng dưới', Boolean(than && dai && than.contains(dai)));
    await don();
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §2b · HÀNG SÓNG BIẾT VẮNG MẶT — clip KHÔNG có luồng tiếng thì dải phim ăn trọn 62px
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Đây là nửa còn lại của §2, và không có nó thì phép trên tự thoả mãn: một hàng LUÔN mọc cũng
   * cộng đủ 86 và cũng «không đè» — nhưng nó lấy 20px của ảnh trên cả những clip câm tịt, tức
   * đổi một lỗi che ảnh lấy một lỗi cắt ảnh. Nguồn ở đây khai `audio: undefined`, tức ffprobe đã
   * trả lời CHẮC CHẮN «file này không có luồng tiếng» — đúng cửa `songTuChoi === 'khong-tieng'`.
   */
  console.log('\n─── §2b · nguồn KHÔNG có tiếng ⇒ không có hàng sóng, ảnh ăn trọn 62px');
  {
    const probeCam = { ...probe, audio: undefined };
    const { host, don } = await dungThe(40, {}, [], probeCam);
    const dai = host.querySelector('[data-filmstrip]') as HTMLElement | null;
    check('[đối chứng dương] thẻ vẫn dựng được dải phim trên nguồn không tiếng', Boolean(dai));
    check('KHÔNG có hàng sóng (một hàng rỗng bị mắt đọc là «đoạn này im lặng»)',
      !host.querySelector('[data-song-hang]'));
    check(`… nên dải phim quay về ĐÚNG ${CAO_DAI_KHI_CO_HANG}px (86 − 24)`,
      dai?.style.height === `${CAO_DAI_KHI_CO_HANG}px`, `height = ${dai?.style.height}`);
    await don();
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §3 · BỐN BẬC THEO BỀ RỘNG
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Four widths, four inventories. Tier numbers are TYPED LITERALLY (§C-47 of `docs/BAY-FAST-CUT.md`)
   * and test widths sit on both sides of each threshold, never on it: 400 / 200 / 100 / 50 px for a 10 s clip.
   *
   * Phép «chữ không tràn sang clip bên cạnh» KHÔNG hỏi ở đây được — jsdom mù layout (§I-bis mục 16).
   * Cái hỏi được, và là cái quyết định, là: ở mỗi bậc thẻ CHỞ ĐÚNG NHỮNG GÌ. Một thẻ 100px không
   * dựng nút tắt tiếng thì nó không có gì để tràn.
   */
  console.log('\n─── §3 · nội dung thẻ rụng dần theo bề rộng (§25)');
  {
    const doThe = async (pps: number) => {
      const { host, don } = await dungThe(pps);
      const chu = host.textContent ?? '';
      const nutTatTieng = [...host.querySelectorAll('button')].some((b) =>
        /Mute|Unmute|Tắt tiếng|Bật tiếng/i.test(b.getAttribute('aria-label') ?? ''),
      );
      const ra = {
        coHang: Boolean(host.querySelector('[data-clip-infobar]')),
        coTen: Boolean(host.querySelector('[data-clip-ten]')),
        tenChu: host.querySelector('[data-clip-ten]')?.textContent ?? '',
        coKeep: /KEEP|GIỮ/.test(chu),
        coNutMenu: Boolean(host.querySelector('[data-clip-menu-nut]')),
        coTatTieng: nutTatTieng,
        coDai: Boolean(host.querySelector('[data-filmstrip]')),
        caoDai: (host.querySelector('[data-filmstrip]') as HTMLElement | null)?.style.height ?? '',
        coSanPham: chu.includes('Serum A'),
      };
      await don();
      return ra;
    };

    const du = await doThe(40); // 400 px
    check(`[đối chứng dương] bậc ${BAC_DU}+ dựng được thẻ có hàng thông tin`, du.coHang);
    check('≥300px: in SỐ THỨ TỰ «#1»', du.tenChu.startsWith('#1 '), `tên = «${du.tenChu}»`);
    check('≥300px: in CHỮ «KEEP»', du.coKeep);
    check('≥300px: có nút tắt tiếng', du.coTatTieng);
    check('≥300px: có nút menu «•••»', du.coNutMenu);
    check('≥300px: in tên SẢN PHẨM (cột D của log — thứ studio nhận ra clip bằng nó)', du.coSanPham);

    const gon = await doThe(20); // 200 px
    check(`[đối chứng dương] bậc ${BAC_GON}–${BAC_DU} vẫn còn hàng thông tin`, gon.coHang);
    check('150–300px: BỎ số thứ tự, giữ tên', !gon.tenChu.startsWith('#') && gon.tenChu.includes('Close-up'),
      `tên = «${gon.tenChu}»`);
    check('150–300px: BỎ chữ KEEP (còn dấu tick)', !gon.coKeep);
    check('150–300px: BỎ nút tắt tiếng (đã có trong menu)', !gon.coTatTieng);
    check('150–300px: BỎ tên sản phẩm', !gon.coSanPham);
    check('150–300px: GIỮ nút menu «•••»', gon.coNutMenu);

    const ten = await doThe(10); // 100 px
    check(`[đối chứng dương] bậc ${BAC_TEN}–${BAC_GON} vẫn còn hàng thông tin`, ten.coHang);
    check('70–150px: còn ĐÚNG tên clip', ten.coTen && ten.tenChu.includes('Close-up'));
    check('70–150px: BỎ nút menu', !ten.coNutMenu);

    const tran = await doThe(5); // 50 px
    check('<70px: KHÔNG còn hàng thông tin nào (§25: chỉ filmstrip + trạng thái chọn)', !tran.coHang);
    check('<70px: vẫn có dải phim', tran.coDai);
    check(`<70px: dải ăn TRỌN lòng thẻ ${CAO_LONG_THE}px (không còn hàng để chừa chỗ)`,
      tran.caoDai === `${CAO_LONG_THE}px`, `height = ${tran.caoDai}`);
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §4 · ĐỔI TÊN NGAY TRÊN THẺ
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * «DOUBLE CLICK: chuyển trực tiếp thành inline text input · ENTER: save · ESC: cancel · Không
   * mở modal chỉ để rename clip.» Bốn câu, bốn phép — cộng một phép cho cửa thứ hai (menu).
   *
   * `nhayDup` của `dom-that` phát ĐÚNG chuỗi trình duyệt (hai lượt bamTrai rồi `dblclick`), kể
   * cả luật pointer-capture: nếu một handler nào đó chụp pointer giữa chừng thì cú click bị dời
   * về tổ tiên chung và bản test-dispatch-thẳng sẽ không bao giờ thấy.
   */
  console.log('\n─── §4 · nhấp đôi ⇒ ô gõ ngay trên thẻ (Enter lưu · Esc huỷ), KHÔNG hộp thoại');
  {
    const { the, host, don, segId } = await dungThe(40);
    check('[đối chứng dương] chưa nhấp đôi thì CHƯA có ô gõ', !host.querySelector('[data-clip-rename]'));

    await act(async () => {
      nhayDup(win, the as Element, { clientX: 120, clientY: 8 });
    });
    const o = host.querySelector('[data-clip-rename]') as HTMLInputElement | null;
    check('nhấp đôi ⇒ ô gõ hiện NGAY TRÊN THẺ', Boolean(o));
    check('… và KHÔNG mở hộp thoại nào (§5: không modal chỉ để đổi tên)',
      !win.document.querySelector('[role="dialog"]'));
    check('… ô gõ nằm trong hàng thông tin, không trong vùng dải phim',
      Boolean(host.querySelector('[data-clip-infobar] [data-clip-rename]')) &&
        !host.querySelector('[data-clip-than] [data-clip-rename]'));

    if (o) {
      await act(async () => {
        goInput(win, o, 'Ten Moi');
      });
      await act(async () => {
        goPhim(win, o, 'Enter');
      });
      check('Enter LƯU tên mới vào store',
        useStore.getState().segments.find((s) => s.id === segId)?.tag === 'Ten Moi',
        `tag = ${useStore.getState().segments.find((s) => s.id === segId)?.tag}`);
      check('… và ô gõ đóng lại', !host.querySelector('[data-clip-rename]'));
    }

    // ESC HUỶ — và phép này chỉ có nghĩa vì phép Enter ở trên đã xanh: nó chứng minh đường ghi
    // CÓ hoạt động, nên «không đổi» ở đây là do Esc chứ không do ô gõ chết.
    await act(async () => {
      nhayDup(win, the as Element, { clientX: 120, clientY: 8 });
    });
    const o2 = host.querySelector('[data-clip-rename]') as HTMLInputElement | null;
    check('[đối chứng dương] mở lại được ô gõ lần hai', Boolean(o2));
    if (o2) {
      await act(async () => {
        goInput(win, o2, 'Vut Di');
      });
      await act(async () => {
        goPhim(win, o2, 'Escape');
      });
      check('Esc HUỶ — tên giữ nguyên «Ten Moi»',
        useStore.getState().segments.find((s) => s.id === segId)?.tag === 'Ten Moi',
        `tag = ${useStore.getState().segments.find((s) => s.id === segId)?.tag}`);
      check('… và ô gõ đóng lại', !host.querySelector('[data-clip-rename]'));
    }
    await don();
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §5 · MỘT MENU, HAI CỬA — và Xoá đứng cuối
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Phép quyết định là phép SO HAI DANH SÁCH: nút `•••` và chuột phải phải mở ra ĐÚNG cùng một
   * bộ mục. Đó là thứ chặn cách «sửa» rẻ tiền nhất — dựng một menu thứ hai cho cái nút — và nó
   * chặn mãi mãi, vì một mục thêm vào một bên là gate đỏ ngay.
   */
  console.log('\n─── §5 · nút «•••» mở ĐÚNG menu của chuột phải; Rename/Detach/Delete đều thật');
  {
    const { the, host, don, segId } = await dungThe(40);
    const mucCua = (hop: Element | null) =>
      hop
        ? [...hop.querySelectorAll('[data-menu-item]')]
            .flatMap((el) => [...el.attributes].map((a) => a.name).filter((n) => n.startsWith('data-') && n !== 'data-menu-item'))
            .sort()
            .join(',')
        : '';

    await act(async () => {
      chuotPhai(win, the as Element, { clientX: 40, clientY: 20 });
    });
    const hopPhai = win.document.querySelector('[role="dialog"]');
    const dsPhai = mucCua(hopPhai);
    check('[đối chứng dương] chuột phải mở menu có mục', dsPhai.length > 0, `mục = ${dsPhai || '(rỗng)'}`);
    await act(async () => {
      win.document.body.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, button: 0 }));
    });

    const nut = host.querySelector('[data-clip-menu-nut]') as HTMLElement | null;
    check('[đối chứng dương] có nút «•••» để bấm', Boolean(nut));
    await act(async () => {
      bamTrai(win, nut as Element, { clientX: 380, clientY: 8 });
    });
    const hopNut = win.document.querySelector('[role="dialog"]');
    const dsNut = mucCua(hopNut);
    check('nút «•••» MỞ được menu', Boolean(hopNut));
    check('… và nó là ĐÚNG danh sách của chuột phải (một menu, hai cửa — không bản chép thứ hai)',
      dsNut === dsPhai && dsNut.length > 0, `nút: ${dsNut}\n      phải: ${dsPhai}`);

    check('menu có mục ĐỔI TÊN (§7)', Boolean(hopNut?.querySelector('[data-rename-clip]')));
    check('menu có mục TÁCH TIẾNG (§7)', Boolean(hopNut?.querySelector('[data-tach-am-thanh]')));
    check('menu có mục TẮT TIẾNG', Boolean(hopNut?.querySelector('[data-mute-clip]')));
    check('menu có mục XOÁ (§7)', Boolean(hopNut?.querySelector('[data-delete-clip]')));

    // XOÁ ĐỨNG CUỐI (§7: «Delete phải nằm cuối menu»).
    const muc = hopNut ? [...hopNut.querySelectorAll('[data-menu-item]')] : [];
    const xoa = hopNut?.querySelector('[data-delete-clip]') ?? null;
    check('XOÁ là mục CUỐI CÙNG của menu', muc.length > 0 && muc[muc.length - 1] === xoa,
      `mục cuối = ${muc.length ? [...muc[muc.length - 1].attributes].map((a) => a.name).join('/') : '(rỗng)'}`);
    check('XOÁ đeo màu phá huỷ trên GLYPH (§Đ: đỏ ở icon, không ở chữ phải đọc)',
      Boolean(xoa?.querySelector('.text-danger')) && !/text-danger/.test((xoa as HTMLElement)?.className ?? ''));

    // …VÀ NÓ XOÁ THẬT.
    const truoc = useStore.getState().segments.length;
    await act(async () => {
      (xoa as HTMLElement)?.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    });
    check('bấm XOÁ ⇒ clip biến khỏi store thật',
      useStore.getState().segments.length === truoc - 1 &&
        !useStore.getState().segments.some((s) => s.id === segId),
      `${truoc} → ${useStore.getState().segments.length}`);
    await don();
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §5b · MỤC XOÁ CỦA MENU NÓI VỀ CẢ VÙNG CHỌN — mũi CHỌN-VÀ-PHÍM, 12/09
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Phép ở §5 ngay trên (`segments.length === truoc − 1`) dựng cảnh chuột phải MỘT clip KHÔNG
   * nằm trong vùng chọn nhiều, nên nó vẫn đúng từng chữ và KHÔNG được nới. Cái nó không hỏi là
   * ca thật của một buổi cắt: quây năm clip rồi chuột phải lên một trong năm. Trước mũi này mục
   * XOÁ gọi `deleteSegment(segment.id)` nên mất ĐÚNG MỘT, bốn clip kia vẫn sáng viền và nút GỘP
   * cạnh đó tụt từ «Gộp (5)» xuống «Gộp (4)» — trong khi phím Delete trên cùng vùng chọn ấy mất
   * cả năm. Tám ô màu NGAY TRÊN mục này thì đã đổi màu cả vùng từ lâu (`setSegmentColor`), nên
   * cái menu này còn tự mâu thuẫn với chính nó.
   *
   * ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT 12/09: trả `onSelect` về `deleteSegment(segment.id)` suông và nhãn
   * hiện về chuỗi một-clip ⇒ 109/111, đỏ ĐÚNG HAI phép: «mục XOÁ in số» và «mất đủ cả ba clip»
   * (3 → 2 thay vì 3 → 0). Phép aria-label vẫn xanh vì lượt gieo ấy không đụng tới nó.
   */
  console.log('\n─── §5b · chuột phải TRONG một vùng chọn nhiều ⇒ mục XOÁ nói và làm về cả vùng');
  {
    const { the, don, segId } = await dungThe(40);
    /* Thêm hai clip nữa vào store (thẻ vẫn chỉ mount một cái — gate này đo NGHĨA của mục menu,
       không đo track) rồi đặt cả ba vào vùng chọn, đúng như một cú quây khung để lại. */
    await act(async () => {
      const cu = useStore.getState().segments[0];
      useStore.setState({
        segments: [
          cu,
          { ...cu, id: 'seg-C', tag: 'Close-up: Hai', timelineStart: 10 },
          { ...cu, id: 'seg-D', tag: 'Close-up: Ba', timelineStart: 20 },
        ],
        selectedSegmentIds: [segId, 'seg-C', 'seg-D'],
        selectedSegmentId: segId,
        undoStack: [],
        redoStack: [],
      } as never);
    });
    await act(async () => {
      chuotPhai(win, the as Element, { clientX: 40, clientY: 20 });
    });
    const hop = win.document.querySelector('[role="dialog"]');
    const xoa = hop?.querySelector('[data-delete-clip]') as HTMLElement | null;
    check('[đối chứng dương] menu vẫn mở được trên một clip đang trong vùng chọn nhiều', Boolean(xoa));
    check('mục XOÁ IN SỐ clip nó sắp gỡ (cái nút nói đúng cái nó sắp làm)',
      (xoa?.textContent ?? '').includes('(3)'), `chữ = ${xoa?.textContent ?? '(rỗng)'}`);
    check('… và nhãn cho trình đọc màn hình cũng nói con số ấy',
      (xoa?.getAttribute('aria-label') ?? '').includes('(3)'), `aria-label = ${xoa?.getAttribute('aria-label') ?? ''}`);
    const truoc3 = useStore.getState().segments.length;
    await act(async () => {
      xoa?.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    });
    check('bấm XOÁ ⇒ mất ĐỦ CẢ BA clip của vùng chọn, không phải một',
      useStore.getState().segments.length === 0 && useStore.getState().selectedSegmentIds.length === 0,
      `${truoc3} → ${useStore.getState().segments.length}`);
    check('… trong MỘT mục hoàn tác (một ⌘Z trả lại cả ba)',
      useStore.getState().undoStack.length === 1, `${useStore.getState().undoStack.length}`);
    await act(async () => {
      useStore.getState().undo();
    });
    check('… và một ⌘Z trả lại thật', useStore.getState().segments.length === 3,
      `${useStore.getState().segments.length}`);
    await don();
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §6 · BA HÀNH VI CŨ PHẢI CÒN NGUYÊN
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * KEEP đổi hình (chip nhỏ) nhưng KHÔNG đổi logic; tắt tiếng vẫn là một cú bấm; tách tiếng vẫn
   * gọi đúng `tachAmThanh`. Ba phép này là hàng rào chống «làm đẹp CSS rồi bỏ dây».
   */
  console.log('\n─── §6 · KEEP · tắt tiếng · tách tiếng: hình đổi, dây KHÔNG đổi');
  {
    const { host, don, segId } = await dungThe(40);
    const nutKeep = host.querySelector('[data-clip-keep]') as HTMLElement | null;
    check('[đối chứng dương] chip KEEP vẫn là một NÚT bấm được', Boolean(nutKeep));
    check('… và nó nói đúng trạng thái hiện tại', nutKeep?.getAttribute('data-clip-keep') === '1');
    await act(async () => {
      bamTrai(win, nutKeep as Element, { clientX: 60, clientY: 8 });
    });
    check('bấm KEEP ⇒ store lật cờ isRetained (§6: không đổi logic Keep)',
      useStore.getState().segments.find((s) => s.id === segId)?.isRetained === false);

    const nutTat = [...host.querySelectorAll('button')].find((b) =>
      /Mute|Tắt tiếng/i.test(b.getAttribute('aria-label') ?? ''),
    ) as HTMLElement | undefined;
    check('[đối chứng dương] nút tắt tiếng vẫn có trên thẻ ở bậc đủ chữ', Boolean(nutTat));
    await act(async () => {
      bamTrai(win, nutTat as Element, { clientX: 340, clientY: 8 });
    });
    check('bấm tắt tiếng ⇒ clip thành CÂM trong store',
      useStore.getState().segments.find((s) => s.id === segId)?.isMuted === true);
    await don();
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §7 · TRẠNG THÁI CHỌN KHÔNG PHỦ MÀU LÊN DẢI PHIM
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * «Không phủ một lớp xanh quá mạnh lên toàn filmstrip vì sẽ làm khó nhìn thumbnail.» Câu ấy
   * hỏi được mà không cần đo pixel: KHÔNG một phần tử nào BÊN TRONG vùng dải được mang lớp nền
   * thương hiệu. Nền `bg-brand-tint` của thẻ vẫn còn — nó nằm SAU dải, và dải là ảnh đặc.
   */
  console.log('\n─── §7 · selected: viền + tint ở thẻ, KHÔNG một lớp xanh nào trong vùng dải (§9)');
  {
    const { the, host, don, segId } = await dungThe(40);
    await act(async () => {
      useStore.getState().setSelectedSegmentId(segId);
    });
    check('[đối chứng dương] thẻ đang ở trạng thái chọn (viền + tint thương hiệu)',
      /border-brand/.test(the?.className ?? '') && /bg-brand-tint/.test(the?.className ?? ''),
      `class = ${(the?.className ?? '').slice(0, 120)}`);
    const than = host.querySelector('[data-clip-than]') as HTMLElement | null;
    const xanhTrongVung = than
      ? [...than.querySelectorAll('*')].filter((el) => /bg-brand/.test((el as HTMLElement).className ?? '')).length
      : -1;
    check('KHÔNG một lớp nền thương hiệu nào nằm trong vùng dải phim',
      xanhTrongVung === 0, `đếm được ${xanhTrongVung}`);
    await don();
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §8 · THANH NGUỒN KHÔNG BAO GIỜ ĐEO DẢI — LỆNH CŨ CÒN HIỆU LỰC
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Một DẢI FRAME vẽ trên thanh master 6,5 GB đã làm SẬP app (chú thích «AI ĐEO Ô ẢNH», 04/09),
   * và ranh giới rút ra hôm ấy là «một khung ≠ một dải». Mũi này dựng dải cho clip, nên phép
   * dưới đây là cái chốt giữ cho nó không tràn sang thanh nguồn.
   */
  console.log('\n─── §8 · thanh nguồn: MỘT ô ảnh, KHÔNG dải (lệnh 04/09 còn hiệu lực)');
  {
    const { host, don } = await dungThe(40, { isSource: true, isRetained: false });
    check('thanh nguồn KHÔNG dựng dải phim', !host.querySelector('[data-filmstrip]'));
    check('[đối chứng dương] nhưng vẫn có vùng dưới để đeo ô ảnh lẻ',
      Boolean(host.querySelector('[data-clip-than]')));
    await don();
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §9 · §11 — DÒNG LỚN «AUDIO DETACHED» ĐI RỒI, DẤU THÌ Ở LẠI
   * ══════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── §9 · đã tách tiếng: bỏ dòng lớn trên thẻ video, giữ dấu (§11)');
  {
    const bed = {
      id: 'bed-tach', title: 'C1 · AUDIO', audioUrl: URL_NGUON, sourcePath: NGUON.path,
      startTime: 0, duration: 10, volume: 1, isMuted: false, sourceOffsetSec: 10,
    };
    /* The setup builds exactly what the card READS: the `tiengTachSang` field, not the `isMuted` flag
         (§C-48 of `docs/BAY-FAST-CUT.md` — the card reads one source of truth, it does not infer in parallel). */
    const { host, don } = await dungThe(40, { musicIds: ['bed-tach'], tiengTachSang: 'bed-tach' }, [bed]);
    check('[đối chứng dương] dàn cảnh đúng: thẻ nhận ra tiếng đã tách (thôi vẽ sóng)',
      !host.querySelector('[data-song-clip]'));
    check('vẫn còn DẤU ở chỗ dải sóng vừa bỏ trống (hợp đồng của check:cut:tachtieng)',
      Boolean(host.querySelector('[data-song-tach]')));
    check('KHÔNG còn dòng lớn «AUDIO DETACHED» trên thân thẻ (§11)',
      !/AUDIO DETACHED|TIẾNG ĐÃ TÁCH/i.test(host.textContent ?? ''),
      `chữ trên thẻ: «${(host.textContent ?? '').slice(0, 90)}»`);
    check('… và cái dấu ấy nằm trong vùng dải phim, không phải giữa thẻ',
      Boolean(host.querySelector('[data-clip-than] [data-song-tach]')));
    check('… và nó nằm trong HÀNG SÓNG, đúng khe mà sóng vừa bỏ trống (mũi SÓNG-HÀNG 09/09)',
      Boolean(host.querySelector('[data-song-hang] [data-song-tach]')));
    await don();
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §9b · CLIP ĐÃ TÁCH TIẾNG KHÔNG CÒN NÚT MUTE — LỆNH BOSS 09/09, VÀ LÀ BẪY #48
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Boss, nguyên văn: «audio hiện tại sau khi detach, mặc định trên thanh video vẫn đang còn nút
   * mute/unmute […] Nút này chỉ được có khi video CHƯA tách audio; nếu đã tách rồi thì chỉ cần
   * nút đó ở layer audio. NÓ KHÔNG CÒN LIÊN QUAN ĐẾN NHAU NỮA.»
   *
   * VÌ SAO ĐÂY LÀ MỘT PHÉP THỬ CHỨ KHÔNG PHẢI MỘT SỞ THÍCH BÀY BIỆN: `tachAmThanh` đặt
   * `isMuted: true` để tiếng gốc và dải vừa tách không cùng đi qua `amix` (nghe ĐÚP). Cái nút này
   * là tay cầm của đúng cờ ấy — bấm nó trên một clip đã tách là dựng lại chính cái nghe đúp mà
   * nửa 2 của `tachAmThanh` sinh ra để chặn, và đúp ở VỊ TRÍ GỐC chứ không theo chỗ dải tiếng đã
   * bị kéo tới. When two objects carry one sound, the switch must sit on the object that HOLDS the sound,
   * and after a split that object is the audio block under the lane (§C-48 of `docs/BAY-FAST-CUT.md`).
   *
   * HAI CỬA, PHẢI ĐÓNG CẢ HAI (nút trên hàng thông tin + mục menu). Đóng một cửa là bản vá nửa
   * vời: cú bấm nhầm vẫn tới đúng cái cờ ấy, chỉ tốn thêm một cú bấm.
   *
   * ĐỐI CHỨNG DƯƠNG NẰM NGAY TRONG KHỐI: cùng bề rộng, cùng nguồn, chỉ khác `musicIds` — clip
   * CHƯA tách phải còn ĐỦ cả hai cửa. Không có vế ấy thì phép trên xanh cả khi ai đó xoá luôn nút
   * tắt tiếng khỏi mọi thẻ, tức xanh trong khi app mất chức năng.
   */
  console.log('\n─── §9b · đã tách ⇒ KHÔNG còn nút/mục tắt tiếng trên thẻ video (§C-48 of docs/BAY-FAST-CUT.md)');
  {
    const bed = {
      id: 'bed-tach2', title: 'C1 · AUDIO', audioUrl: URL_NGUON, sourcePath: NGUON.path,
      startTime: 0, duration: 10, volume: 1, isMuted: false, sourceOffsetSec: 10,
    };
    const loaCua = (h: Element): number =>
      [...h.querySelectorAll('button')].filter((b) =>
        /Mute|Unmute|Tắt tiếng|Bật (lại )?tiếng/i.test(b.getAttribute('aria-label') ?? ''),
      ).length;
    /** Mở menu `•••` của thẻ, đọc hai món, rồi ĐÓNG lại. */
    const doMenu = async (h: Element): Promise<{ mo: boolean; mute: boolean; xoa: boolean }> => {
      const nut = h.querySelector('[data-clip-menu-nut]') as HTMLElement | null;
      if (!nut) return { mo: false, mute: false, xoa: false };
      await act(async () => {
        bamTrai(win, nut, { clientX: 380, clientY: 8 });
      });
      const hop = win.document.querySelector('[role="dialog"]');
      const ra = {
        mo: Boolean(hop),
        mute: Boolean(hop?.querySelector('[data-mute-clip]')),
        xoa: Boolean(hop?.querySelector('[data-delete-clip]')),
      };
      /* Đóng menu lại: một `[role=dialog]` còn treo trên `document.body` sẽ được lượt sau bắt
         nhầm, và phép sau đọc menu của thẻ TRƯỚC — đúng loại máy đo tự nói dối. */
      await act(async () => {
        win.document.body.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, button: 0 }));
      });
      return ra;
    };

    // ĐỐI CHỨNG DƯƠNG — clip CHƯA tách: cả hai cửa còn nguyên.
    {
      const { host, don } = await dungThe(40);
      const m = await doMenu(host);
      check('[đối chứng dương] clip CHƯA tách ⇒ vẫn có ĐÚNG một nút tắt tiếng trên hàng thông tin',
        loaCua(host) === 1, `đếm được ${loaCua(host)}`);
      check('[đối chứng dương] … và menu `•••` vẫn có mục TẮT TIẾNG', m.mo && m.mute);
      await don();
    }

    // CLIP ĐÃ TÁCH — cả hai cửa phải biến mất, và KHÔNG cửa nào khác được đi theo.
    {
      const { host, don } = await dungThe(40, { musicIds: ['bed-tach2'], tiengTachSang: 'bed-tach2' }, [bed]);
      check('[đối chứng dương] dàn cảnh đúng: thẻ nhận ra tiếng đã tách (đeo dấu ở hàng sóng)',
        Boolean(host.querySelector('[data-song-tach]')));
      check('đã tách ⇒ KHÔNG còn nút mute/unmute nào trên thẻ video (lệnh Boss 09/09)',
        loaCua(host) === 0, `đếm được ${loaCua(host)}`);
      const m = await doMenu(host);
      check('… và menu `•••` vẫn MỞ được (không mất cả cái menu)', m.mo);
      check('… nhưng nó KHÔNG còn mục tắt tiếng (đóng cả hai cửa của cùng một cờ)', !m.mute);
      check('… trong khi mục XOÁ vẫn còn — bớt đúng MỘT món, không bớt lây', m.xoa);
      await don();
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §10 · HÀNG THÔNG TIN PHẢI CHỪA DẢI TAY NẮM CẮT TỈA
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Ghim CLASS chứ không đo pixel (§I-bis mục 16): `pr-6` là 24px, tay nắm là `w-2.5` = 10px, thẻ có
   * `px-1` = 4px ⇒ khe danh nghĩa 18px layout (đo thật 21,5). Đây là bài học 28/08 CHUYỂN CHỖ:
   * món đứng cuối hàng nay là nút `•••` chứ không còn là con số độ dài, nhưng cùng một hình học
   * và cùng một hậu quả nếu ai hạ về `pr-3` — «bấm gì đó thì tự nhiên hiện ra một cái hộp».
   */
  console.log('\n─── §10 · hàng thông tin chừa dải tay nắm (`pr-6`, không phải `pr-3`)');
  {
    const nguon = readFileSync(resolve(APP, 'src/cut/components/Timeline/SegmentCard.tsx'), 'utf8');
    check('hàng thông tin khai `pl-4 pr-6`', /pl-4 pr-6/.test(nguon));
    check('[đối chứng dương] máy đo đọc được file nguồn của thẻ', nguon.length > 10_000,
      `${nguon.length} ký tự`);
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * §11 · HÀNG THÔNG TIN ĐÃ THU GỌN (lệnh Boss 09/09)
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Nguyên văn: «Các phần chức năng như tên, chỉnh tên, keep, ect... design cần thu nhỏ lại hoặc
   * redesign lại cho phù hợp hơn với kiến trúc UI mới hiện tại.»
   *
   * ─── VÌ SAO §3 Ở TRÊN KHÔNG BẮT ĐƯỢC MŨI NÀY, VÀ ĐÓ LÀ MỘT LỖ THẬT ───────────────────────
   * §3 hỏi «thẻ CHỞ những gì» bằng `textContent` và `querySelector`. Cả hai đều MÙ với CSS: một
   * chữ `opacity-0` vẫn nằm trong `textContent`, một nút `pointer-events-none` vẫn
   * `querySelector` ra. Tức là nếu mũi thu gọn giấu mọi thứ đi bằng CSS thì §3 vẫn xanh nguyên —
   * và một cổng xanh vì nó không nhìn thấy gì thì tệ hơn không có cổng.
   *
   * Nên §11 hỏi bằng thứ jsdom ĐỌC ĐƯỢC và không thể tự trả lời hộ: CHUỖI CLASS. Không đo pixel
   * (§I-bis mục 16 — jsdom không có layout), không đọc `getComputedStyle` (không có Tailwind lúc
   * chạy). «Món này ở trạng thái nghỉ có mang `opacity-0` không» là một câu hỏi về mã, và nó đúng
   * là câu quyết định.
   *
   * ─── BA LỜI HỨA, VÀ PHÉP THỬ CỦA TỪNG CÁI ────────────────────────────────────────────────
   *   a. KHÔNG CÒN VIÊN THUỐC. Không một vật thể nào trên hàng mang lớp NỀN — đó là toàn bộ nội
   *      dung của «KEEP không cần giống một button lớn» (§6) đo được bằng máy.
   *   b. NGHỈ THÌ SẠCH (§21). Trên một clip thường, hàng ở trạng thái nghỉ còn ĐÚNG BA vật thể;
   *      rê chuột / chọn thẻ thì đủ tám. The 3 is typed literally, not derived from the code
   *      (§C-47 of `docs/BAY-FAST-CUT.md`).
   *   c. ẨN ≠ XOÁ. Mọi món lùi về sau con trỏ vẫn còn trong DOM, vẫn bấm được, và vẫn có cửa
   *      thứ hai trong menu `•••`. Phép mạnh nhất ở đây là phép BẤM: một nút `opacity-0` mà
   *      bấm vào vẫn lật được cờ trong store thì nó bị GIẤU, không bị bỏ.
   *   d. ENC LÀ TRẠNG THÁI, KHÔNG PHẢI DỰ BÁO (§8). Job `running` ⇒ dấu «đang nén» hiện thường
   *      trực; job `done` ⇒ dấu TỰ BIẾN MẤT — đúng câu cuối của §8.
   *
   * ─── ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (09/09 — gieo lỗi vào mã, chạy lại, đọc số, trả mã về) ─────
   *   ⑤ trả `<DauNho>` của KEEP về `<Chip size="micro" tone="blue">` (tức trả lại viên thuốc có
   *      nền) ⇒ §11 ĐỎ 2 phép: «không một vật thể nào mang lớp nền» (đếm được 1) và «dấu KEEP
   *      không có nền».
   *   ⑥ bỏ `lopPhu(isSelected)` khỏi con số độ dài và nút tắt tiếng (tức cho chúng hiện thường
   *      trực như trước) ⇒ §11 ĐỎ 3 phép: đếm được 5 vật thể ở trạng thái nghỉ thay vì 3, và hai
   *      phép «món phụ mang opacity-0 khi nghỉ».
   *   ⑦ đổi `lopPhu(segment.isMuted || isSelected)` thành `lopPhu(isSelected)` ở nút tắt tiếng
   *      (tức một clip ĐÃ CÂM cũng phải rê chuột mới thấy) ⇒ §11 ĐỎ 1 phép: «clip đã câm giữ cái
   *      loa thường trực».
   *   ⑧ đổi điều kiện dấu «đang nén» từ `dangNen` sang `needsReencode` (tức trả ENC về một DỰ
   *      BÁO như trước mũi này) ⇒ §11 ĐỎ 4 phép, và bốn cái ấy vẽ ra đúng hình dạng của lỗi:
   *      dấu «đang nén» có mặt khi CHƯA render, dấu «sẽ nén lại» biến mất (nhánh `else` không
   *      bao giờ chạy nên §21 không còn gì để hỏi), và job `done` rồi mà dấu vẫn còn — đúng cái
   *      §8 bảo phải tự biến mất.
   *   ⑨ bỏ `focus-visible:opacity-100 focus-visible:pointer-events-auto` khỏi `HIEN_KHI_RE`
   *      (`DauTrangThai.tsx`) ⇒ §11 ĐỎ 2 phép: con số độ dài và nút tắt tiếng nhận được tiêu điểm
   *      bàn phím mà vẫn vô hình — Tab đi qua ba chỗ không thấy gì, Enter thì clip câm.
   */
  console.log('\n─── §11 · thu gọn: không viên thuốc, nghỉ thì sạch, ẩn ≠ xoá (§6 · §8 · §21)');
  {
    /**
     * Every BACKGROUND class that `<Chip>`'s tone table can produce, typed literally (§C-47 of `docs/BAY-FAST-CUT.md`).
     *
     * `(?<![\w:-])` — CÙNG MỘT CHẶN ĐẦU với luật T9 của `check:tokens`, và nó bắt được ngay ở
     * lượt chạy đầu: bản đầu của phép này dùng `\b` và kết oan hai nút `<IconButton>` vì
     * `hover:bg-danger-tint` của cái loa. Nền LÚC RÊ CHUỘT là phản hồi của một cái nút, không
     * phải viên thuốc của một huy hiệu — luật này hỏi về TRẠNG THÁI NGHỈ.
     */
    const LOP_NEN = /(?<![\w:-])bg-(sunken|brand-tint|warn-tint|ok-tint|danger-tint|surface)(?![\w-])/;
    /** Tám món của hàng thông tin, mỗi món một móc — thứ tự như trên màn, trái sang phải. */
    const MOC = [
      '[data-clip-ten]',
      '[data-clip-keep]',
      '[data-clip-sanpham]',
      '[data-clip-senen]',
      '[data-clip-lut]',
      '[data-clip-datach]',
      '[data-clip-dodai]',
      '[data-clip-menu-nut]',
    ];
    /**
     * Nút tắt tiếng không có `data-*` riêng (nó là `<IconButton>` dùng chung) — tra bằng nhãn.
     *
     * BỐN NHÁNH CHỮ chứ không hai, và đó là một cái bẫy đã sập thật lúc dựng §11: nhãn đi qua
     * `t()`, và bản VI của trạng thái CÂM là «Bật LẠI tiếng …», không phải «Bật tiếng …». Máy đo
     * của §3 ở trên chỉ chạm vào clip CHƯA câm («Tắt tiếng …») nên nó không bao giờ gặp nhánh
     * kia. Một máy đo tra bằng chữ thì phải biết đủ chữ.
     */
    const nutTatTieng = (host: Element) =>
      ([...host.querySelectorAll('button')] as HTMLElement[]).find((b) =>
        /Mute|Unmute|Tắt tiếng|Bật (lại )?tiếng/i.test(b.getAttribute('aria-label') ?? ''),
      ) ?? null;
    /** Món này có ĐANG THẤY ở trạng thái hiện tại không — «không mang `opacity-0`». */
    const dangThay = (el: Element | null) => Boolean(el) && !/\bopacity-0\b/.test((el as HTMLElement).className ?? '');

    /* ── a. KHÔNG CÒN MỘT VIÊN THUỐC NÀO ─────────────────────────────────────────────────── */
    {
      const { host, don } = await dungThe(40, { lutId: 'teal-orange', musicIds: [] });
      const hang = host.querySelector('[data-clip-infobar]') as HTMLElement | null;
      check('[đối chứng dương] hàng thông tin có mặt ở bậc đủ chữ', Boolean(hang));
      const coNen = hang
        ? [...hang.querySelectorAll('*')].filter((el) => LOP_NEN.test((el as HTMLElement).className ?? ''))
        : [];
      check(
        'KHÔNG một vật thể nào trên hàng mang lớp NỀN (§6: «không cần giống một button lớn»)',
        coNen.length === 0,
        `đếm được ${coNen.length}: ${coNen.map((e) => (e as HTMLElement).className.slice(0, 40)).join(' | ')}`,
      );
      const dauKeep = host.querySelector('[data-clip-keep] > span') as HTMLElement | null;
      check('[đối chứng dương] dấu KEEP là một con của nút KEEP', Boolean(dauKeep));
      check(
        'dấu KEEP tô bằng MỰC thương hiệu, không phải nền thương hiệu',
        /\btext-brand-ink\b/.test(dauKeep?.className ?? '') && !LOP_NEN.test(dauKeep?.className ?? ''),
        `class = ${dauKeep?.className ?? '(không có)'}`,
      );
      await don();
    }

    /* ── b. NGHỈ THÌ SẠCH: ba vật thể, không phải tám ─────────────────────────────────────── */
    {
      const { host, don, segId } = await dungThe(40, { lutId: 'teal-orange' });
      const dem = () => MOC.filter((m) => dangThay(host.querySelector(m))).length + (dangThay(nutTatTieng(host)) ? 1 : 0);
      const co = MOC.filter((m) => host.querySelector(m) !== null).length + (nutTatTieng(host) ? 1 : 0);
      check('[đối chứng dương] cả tám móc của hàng đều DỰNG ĐƯỢC ở bậc đủ chữ', co >= 7, `dựng được ${co}/8`);
      check(
        'NGHỈ: đúng BA vật thể còn thấy — tên · dấu KEEP · «•••» (§21: normal state phải RẤT sạch)',
        dem() === 3,
        `đếm được ${dem()}: ${[...MOC, '[loa]'].filter((m, i) =>
          i < MOC.length ? dangThay(host.querySelector(m)) : dangThay(nutTatTieng(host)),
        ).join(' ')}`,
      );
      for (const m of ['[data-clip-sanpham]', '[data-clip-dodai]', '[data-clip-lut]']) {
        const el = host.querySelector(m) as HTMLElement | null;
        check(
          `NGHỈ: ${m} lùi về sau con trỏ (opacity-0 + pointer-events-none + group-hover)`,
          /\bopacity-0\b/.test(el?.className ?? '') &&
            /\bpointer-events-none\b/.test(el?.className ?? '') &&
            /\bgroup-hover:opacity-100\b/.test(el?.className ?? ''),
          `class = ${el?.className ?? '(không có)'}`,
        );
      }
      /* AI NHƯỜNG CHỖ TRÊN HÀNG THÔNG TIN (soát lại 13/09). jsdom không dàn trang, nên phép này chỉ
         khoá CÁI KHUÔN đã đo trên Chromium với CSS thật (160–500 px): nhóm trái `flex-1` (chỉ nhận chỗ
         còn lại — nếu hai nhóm cùng bề ngang gốc = nội dung, tên dài kéo nhóm phải co dưới ba nút
         `shrink-0` ⇒ `•••` đè tay nắm trim: 10 ca), nhóm phải KHÔNG `shrink-0` (LUT dài ⇒ nhóm 348 px
         trong hàng 300 px, menu bị xén: lỗi sáng 13/09), và nhãn LUT có trần riêng. Đọc từ DOM thật
         của thẻ vừa render, không chép chuỗi class. */
      {
        const menu = host.querySelector('[data-clip-menu-nut]');
        const hang = menu?.closest('.justify-between');
        const [trai, phai] = hang ? (Array.from(hang.children) as HTMLElement[]).filter((c) => c.tagName === 'DIV') : [];
        const lut = host.querySelector('[data-clip-lut]') as HTMLElement | null;
        check('hàng thông tin: nhóm TRÁI `min-w-0 flex-1`, nhóm PHẢI (chứa •••) `min-w-0` không `shrink-0`, nhãn LUT `max-w-24`',
          /\bflex-1\b/.test(trai?.className ?? '') && /\bmin-w-0\b/.test(trai?.className ?? '') &&
            !!phai?.contains(menu ?? null) && /\bmin-w-0\b/.test(phai?.className ?? '') && !/\bshrink-0\b/.test(phai?.className ?? '') &&
            /\bmax-w-24\b/.test(lut?.className ?? ''),
          `trái = ${trai?.className} · phải = ${phai?.className} · lut = ${lut?.className}`);
      }
      /* BÀN PHÍM KHÔNG ĐƯỢC RƠI VÀO BÃI MÌN. `opacity-0` + `pointer-events-none` chặn con chuột
         chứ KHÔNG chặn phím Tab: cái nút vẫn nhận tiêu điểm, chỉ là vô hình lúc nhận. Hai món
         duy nhất trên hàng vừa BẤM ĐƯỢC vừa bị cho lùi là con số độ dài và nút tắt tiếng, nên
         phép này hỏi đúng hai cái đó. */
      for (const [ten, el] of [
        ['độ dài', host.querySelector('[data-clip-dodai]')],
        ['tắt tiếng', nutTatTieng(host)],
      ] as [string, HTMLElement | null][]) {
        check(
          `NGHỈ: ${ten} vẫn HIỆN RA khi nhận tiêu điểm bàn phím (focus-visible)`,
          /\bfocus-visible:opacity-100\b/.test(el?.className ?? '') &&
            /\bfocus-visible:pointer-events-auto\b/.test(el?.className ?? ''),
          `class = ${el?.className ?? '(không có)'}`,
        );
      }

      /* CHỌN THẺ ⇒ đủ tám. Đây là nửa kia của phép trên: nếu «ba» ở trên đạt được bằng cách XOÁ
         năm món thì phép này ĐỎ ngay, vì chọn thẻ không dựng lại được cái đã không render. */
      await act(async () => {
        useStore.getState().setSelectedSegmentId(segId);
      });
      check(
        'CHỌN THẺ ⇒ cả tám món hiện đủ (ẩn là ẩn, không phải xoá)',
        dem() >= 7,
        `đếm được ${dem()}/8`,
      );
      await don();
    }

    /* ── c. ẨN ≠ XOÁ: món đang `opacity-0` vẫn bấm được và vẫn ăn vào store ───────────────── */
    {
      const { host, don, segId } = await dungThe(40);
      const loa = nutTatTieng(host);
      check('[đối chứng dương] nút tắt tiếng vẫn được RENDER dù đang ẩn', Boolean(loa));
      check('… và nó đang ở trạng thái ẩn (chưa rê chuột, chưa chọn thẻ)',
        /\bopacity-0\b/.test((loa as HTMLElement)?.className ?? ''),
        `class = ${(loa as HTMLElement)?.className ?? ''}`);
      await act(async () => {
        bamTrai(win, loa as Element, { clientX: 340, clientY: 8 });
      });
      check('bấm vào nó ⇒ clip thành CÂM trong store — bị GIẤU, không bị bỏ',
        useStore.getState().segments.find((s) => s.id === segId)?.isMuted === true);
      await don();
    }

    /* …VÀ CLIP ĐÃ CÂM THÌ CÁI LOA Ở LẠI. Một trạng thái chỉ hiện khi rê chuột là một trạng thái
       người dựng phải đi tìm trên 34 thẻ.
       THẺ RIÊNG, DỰNG LẠI TỪ ĐẦU với `isMuted: true`, chứ không bấm rồi đo tiếp trên thẻ cũ —
       và lý do là một cái bẫy của chính bàn đo này: `SegmentCard` nhận clip qua PROP, còn bàn đo
       thì render nó bằng một object cố định. Trong app thật `<Timeline>` đọc mảng `segments` của
       store nên thẻ vẽ lại; ở đây thì không, và phép «bấm xong loa phải hiện» sẽ đỏ vì bàn đo,
       không vì mã. Bản đầu của §11 đã sập đúng như thế lúc chạy lần một. */
    {
      const { host, don } = await dungThe(40, { isMuted: true });
      const loa = nutTatTieng(host);
      check('[đối chứng dương] clip câm vẫn dựng được nút tắt tiếng', Boolean(loa));
      check('clip ĐÃ CÂM giữ cái loa thường trực (trạng thái ≠ affordance)',
        dangThay(loa),
        `class = ${(loa as HTMLElement)?.className ?? ''}`);
      check('… và cái loa ấy đeo màu ĐỎ, tức nó đang nói «câm» chứ không mời bấm',
        /\btext-danger\b/.test((loa as HTMLElement)?.className ?? ''));
      await don();
    }

    /* ── d. ENC LÀ TRẠNG THÁI ĐANG DIỄN RA, KHÔNG PHẢI DỰ BÁO (§8) ───────────────────────── */
    {
      const job = (status: string) => [{
        segmentId: 'seg-B', fileName: 'seg-B.mp4', start: 10, end: 20,
        mode: 'copy', status, progress: 42,
      }];
      const { host, don } = await dungThe(40, { cutMode: 'precise' });
      check('[đối chứng dương] clip cắt chính xác ⇒ có dấu «SẼ nén lại»',
        Boolean(host.querySelector('[data-clip-senen]')));
      check('… và dấu dự báo ấy lùi về sau con trỏ (§21)',
        /\bopacity-0\b/.test((host.querySelector('[data-clip-senen]') as HTMLElement)?.className ?? ''));
      check('chưa render thì KHÔNG có dấu «ĐANG nén»', !host.querySelector('[data-clip-dangnen]'));

      await act(async () => {
        useStore.setState({ renderJobs: job('running') } as never);
      });
      const dang = host.querySelector('[data-clip-dangnen]') as HTMLElement | null;
      check('job đang chạy ⇒ dấu «ĐANG nén» hiện (§8: status nhỏ trong info bar)', Boolean(dang));
      check('… và nó THƯỜNG TRỰC, không đợi rê chuột (một việc đang chạy không phải bí mật)',
        dangThay(dang), `class = ${dang?.className ?? ''}`);
      check('… và dấu dự báo nhường chỗ cho nó (hai cái không bao giờ đứng cùng lúc)',
        !host.querySelector('[data-clip-senen]'));

      await act(async () => {
        useStore.setState({ renderJobs: job('done') } as never);
      });
      check('job xong ⇒ dấu «ĐANG nén» TỰ BIẾN MẤT (§8 câu cuối)',
        !host.querySelector('[data-clip-dangnen]'));
      await act(async () => {
        useStore.setState({ renderJobs: [] } as never);
      });
      await don();
    }
  }
  // Feedback 15: tất cả mốc, kể cả kênh phẳng và cuối clip, nằm trên giây ĐẦU RA.
  {
    const {host,don}=await dungThe(40, {timelineStart:50, tocDo:{rate:2}, bienDoi:{duongCong:{
      x:[{tSec:0,giaTri:50},{tSec:5,giaTri:50}],
      co:[{tSec:2,giaTri:120},{tSec:5.00003,giaTri:100}]
    }}});
    const ticks=Array.from((host as HTMLElement).querySelectorAll<HTMLElement>('[data-clip-moc-tick]'));
    check('mốc timeline gộp trùng, giữ kênh phẳng + cuối clip', ticks.map(x=>+x.dataset.clipMocTick!).join(',')==='0,2,5');
    const middle=ticks.find(x=>x.dataset.clipMocTick==='2');
    if(middle) await act(async()=>{middle.click();});
    check('bấm mốc giây 2 của clip tại giây 50 ⇒ đầu phát 52, không chia speed lần nữa', useStore.getState().currentTime===52);
    check('mốc ở hàng riêng, không che waveform', !!host.querySelector('[data-clip-moc-lane]') && !host.querySelector('[data-clip-song] [data-clip-moc-tick]'));
    await don();
  }
  console.log('');
  if (do_.length > 0) {
    console.error(`✗ ${do_.length} phép ĐỎ / ${xanh + do_.length}:\n  - ${do_.join('\n  - ')}`);
    process.exit(1);
  }
  console.log(`✓ Thẻ clip: ${xanh} phép xanh, 0 phép đỏ — hai vùng, đổi tên tại chỗ, một menu hai cửa, bốn bậc bề rộng, hàng thông tin đã thu gọn.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
