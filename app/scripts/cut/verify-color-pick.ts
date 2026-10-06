/**
 * GATE BẢNG MÀU CHUỘT PHẢI (Mũi B, 21/08) — tái hiện đúng lời Đại ca «chuột phải có bảng màu
 * nhưng không chọn được» bằng jsdom + store thật + CHUỖI SỰ KIỆN THẬT (dom-that.ts).
 *
 * GỐC BỆNH ĐÃ CHỨNG MINH: menu đi qua portal ra `body` nhưng sự kiện React vẫn NỔI BỌT THEO CÂY
 * REACT về SegmentCard. Cú pointerdown lên một Ô MÀU vì thế lọt vào `handlePointerDown` của card,
 * card mở gesture kéo và `setPointerCapture` — từ đó trình duyệt dời pointerup/mouseup về card,
 * và theo luật UI Events cú `click` chỉ nổ ở TỔ TIÊN CHUNG (body, vì menu nằm ngoài card trong
 * DOM) → onClick của ô màu KHÔNG BAO GIỜ chạy → «bấm không ăn», menu cũng không đóng. Tệ hơn:
 * đang cầm LƯỠI DAO thì chính cú pointerdown ấy CẮT clip ngay dưới menu.
 *
 * Thuốc: ContextMenu chặn nổi bọt (pointer/mouse/click/contextmenu) ngay tại vỏ hộp — sự kiện
 * sinh ra TRONG menu là chuyện của menu, không phải của clip đứng sau nó.
 *
 * Chạy: npx tsx scripts/cut/verify-color-pick.ts   (nằm trong npm run check:cut)
 */

import {
  moMoiTruong,
  bamTrai,
  chuotPhai,
  nhatKyCapture,
  xoaNhatKyCapture,
} from './dom-that';

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };

async function main() {
  console.log('\n═══ BẢNG MÀU CHUỘT PHẢI: portal không được dội sự kiện về card\n');

  const { win } = moMoiTruong();
  // Import SAU khi môi trường DOM đã dựng — import tĩnh bị hoist là React thấy window rỗng.
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { SegmentCard } = await import('../../src/cut/components/Timeline/SegmentCard');
  const { CLIP_COLORS } = await import('../../src/cut/components/Timeline/clipColors');

  // ── Dàn cảnh: một nguồn, master cắt đôi thành 2 clip thật ────────────────────────────────
  const s = useStore.getState();
  s.clearAll();
  s.setSourceRef(A);
  s.loadSourceClip(A.name, 100);
  const bar = useStore.getState().segments[0];
  s.splitSegmentAt(bar.id, 50);
  const clip = useStore.getState().segments[0];
  check('dàn cảnh: master cắt đôi ra clip thật', !clip.isSource && clip.endTime === 50);

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(SegmentCard, { segment: clip, index: 0, pixelsPerSecond: 10, viewLeftPx: 0, viewWidthPx: 0 }));
  });
  const cardEl = host.querySelector('[data-seg-id]') as HTMLElement;
  check('card lên DOM', Boolean(cardEl));

  const moMenu = async () => {
    await act(async () => {
      chuotPhai(win, cardEl, { clientX: 120, clientY: 30 });
    });
    return win.document.querySelector('[role="dialog"]') as HTMLElement | null;
  };

  // ── 1. Chuột phải mở menu, menu SỐNG qua các effect (focus mục đầu không được tự đóng nó) ──
  console.log('─── 1. Mở menu bằng chuỗi chuột phải thật');
  const menu = await moMenu();
  check('menu mở và còn sống sau effect focus', Boolean(menu));
  // Ô MÀU THỨ BA (Green): clip cắt tay từ master đã mang sẵn màu ĐẦU bảng (clipColorAt(0)),
  // nên «chọn ô đầu rồi thấy màu bằng ô đầu» là một phép thử tự sướng — phải chọn màu KHÁC.
  const swatch = menu?.querySelectorAll('button[aria-pressed]')[2] as HTMLElement | null;
  check('có ô màu trong menu', Boolean(swatch));
  check(
    'dàn cảnh: màu hiện tại KHÁC màu sắp chọn',
    useStore.getState().segments.find((x) => x.id === clip.id)?.color !== CLIP_COLORS[2].hex,
  );
  if (!menu || !swatch) throw new Error('không dựng được menu — dừng sớm');

  // ── 2. Click ô màu bằng chuỗi thật: màu phải ăn, card không được cướp pointer ─────────────
  console.log('─── 2. Click ô màu: chuỗi pointer→mouse→click + luật capture');
  xoaNhatKyCapture();
  let clickNoO: Element | null = null;
  await act(async () => {
    clickNoO = bamTrai(win, swatch, { clientX: 130, clientY: 60 }).clickNoO;
  });
  const capNgoaiMenu = nhatKyCapture.filter((el) => !menu.contains(el));
  check(
    'không phần tử NGOÀI menu nào chụp pointer capture khi bấm ô màu',
    capNgoaiMenu.length === 0,
    `bị chụp bởi: ${capNgoaiMenu.map((el) => el.tagName + (el === cardEl ? '(card)' : '')).join(', ')}`,
  );
  check(
    'click nổ ngay tại ô màu (không bị dời về tổ tiên chung)',
    clickNoO === swatch,
    `click rơi vào <${(clickNoO as unknown as Element)?.tagName ?? '?'}>`,
  );
  const mauSau = useStore.getState().segments.find((x) => x.id === clip.id)?.color;
  check(
    `chọn màu ĐỔI MÀU thật (${CLIP_COLORS[2].hex})`,
    mauSau === CLIP_COLORS[2].hex,
    `màu trong store: ${mauSau ?? '(không đổi)'}`,
  );
  check('menu tự đóng sau khi chọn', !win.document.querySelector('[role="dialog"]'));

  // ── 3. Đang cầm LƯỠI DAO: bấm trong menu KHÔNG được cắt clip dưới menu ────────────────────
  console.log('─── 3. Lưỡi dao: bấm ô màu không được thành nhát cắt');
  useStore.getState().setToolMode('blade');
  const soClipTruoc = useStore.getState().segments.length;
  const menu2 = await moMenu();
  const swatch2 = menu2?.querySelectorAll('button[aria-pressed]')[1] as HTMLElement | undefined;
  check('menu mở lại được trong chế độ dao', Boolean(menu2 && swatch2));
  if (menu2 && swatch2) {
    await act(async () => {
      // clientX 120 rơi vào giữa clip (12 s ở 10 px/s) — nếu sự kiện dội về card thì đây là nhát cắt.
      bamTrai(win, swatch2, { clientX: 120, clientY: 64 });
    });
    check(
      'số clip KHÔNG đổi (không có nhát cắt oan)',
      useStore.getState().segments.length === soClipTruoc,
      `trước ${soClipTruoc}, sau ${useStore.getState().segments.length}`,
    );
    const mauDao = useStore.getState().segments.find((x) => x.id === clip.id)?.color;
    check(
      'màu vẫn ăn khi đang cầm dao (chuột phải là đường đổi màu, không phụ thuộc công cụ)',
      mauDao === CLIP_COLORS[1].hex,
      `màu trong store: ${mauDao ?? '(không đổi)'}`,
    );
  }
  useStore.getState().setToolMode('select');

  // ── 4. Hợp đồng cũ của menu phải còn nguyên: bấm RA NGOÀI thì đóng ────────────────────────
  console.log('─── 4. Bấm ra ngoài vẫn đóng menu (không được vá quá tay)');
  const menu3 = await moMenu();
  check('menu mở lần ba', Boolean(menu3));
  await act(async () => {
    win.document.body.dispatchEvent(
      new win.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }),
    );
  });
  check('mousedown ra ngoài đóng menu', !win.document.querySelector('[role="dialog"]'));

  await act(async () => {
    root.unmount();
  });

  console.log('');
  if (failures.length > 0) {
    console.error(`✗ ${failures.length} phép thử ĐỎ:\n  - ${failures.join('\n  - ')}`);
    process.exit(1);
  }
  console.log('✓ Bảng màu chuột phải: chọn được màu, không cắt oan, menu đóng đúng lúc.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
