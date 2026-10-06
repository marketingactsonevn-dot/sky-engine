/**
 * GATE VÒNG LẶP BỐ CỤC CỦA SÂN KHẤU — `npm run check:cut:vonglap` (mũi VIDEOPLAYER, 30/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BỆNH ĐÃ TÁI HIỆN THÀNH SỐ TRƯỚC KHI SỬA
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `VideoPlayer` đo vùng sân khấu sau MỌI commit (`useLayoutEffect` không mảng phụ thuộc) rồi ghi
 * số đo vào state. Số đo ấy KHÔNG độc lập với thứ vừa ghi: `containerSize` → `canvasDim` →
 * chiều cao hộp khung → chiều cao vùng sân khấu → `containerSize`. Phép so bằng «không đổi thì
 * không ghi» chỉ cứu được khi vòng đó bị cắt ở đâu đó — và trong app thật nó BỊ CẮT bởi CSS
 * (vùng sân khấu là `flex-1` trong một cột `min-h-0 overflow-hidden`, nên nó không cao theo con).
 *
 * ĐO ĐƯỢC, Chrome thật (`npm run do:chrome`, 1512×945):
 *   · bàn cân mũi MƯỢT KHÔNG nạp `src/index.css` ⇒ vùng sân khấu CAO THEO CON nó, mỗi lượt đo
 *     cao thêm 24 px rồi 54 px, không hội tụ; 53 lượt vẽ, 52 lượt `nested-update`, rồi React ném
 *     «Maximum update depth exceeded» và CẢ APP rơi xuống màn lỗi;
 *   · cùng cú ấy sau khi tiêm `await import("/src/index.css")`: 4 lượt vẽ, hội tụ ngay, không lỗi.
 * Tức bản cài KHÔNG sập vì lỗi này (Đại ca và tổng chỉ huy đều mở Fast Cut ở 1512×945 không sao),
 * nhưng mã thì sai thật: nó chỉ sống nhờ một `min-h-0` ở FILE KHÁC (`CutWorkspace.tsx`), và một
 * ngày nào đó ai đó gỡ mất cái `min-h-0` ấy thì app chết trắng chứ không xấu đi một chút.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BỐN PHÉP, VÀ VÌ SAO ĐỦ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   VL-1  ĐO VẪN ĐÚNG (vùng sân khấu bị CHẶN, như CSS thật): mount xong hộp khung phải đúng
 *         `rect − 10` — cái phanh không được phép làm hỏng việc đo bình thường.
 *   VL-2  VÙNG SÂN KHẤU TỰ NUÔI (mô phỏng ca mất `min-h-0`): mount KHÔNG được ném, và số lượt
 *         ghi cỡ trong MỘT khung hình ≤ `TRAN_DO_MOI_KHUNG`. Đây là phép ĐỎ ĐƯỢC: gỡ cái phanh
 *         trong `measureStage` thì React ném ngay ở dòng mount này.
 *   VL-3  KHÔNG ĐỨNG IM: sau khi bị phanh chặn, một khung hình mới (cú `resize` của cửa sổ)
 *         phải mở lại hạn mức và đo tiếp — một cái phanh kẹt còn tệ hơn vòng lặp.
 *   VL-4  ĐỐI CHỨNG ÂM CỦA CHÍNH MÁY ĐO: cùng bộ khung đo ấy, với một `measureStage` giả KHÔNG
 *         có phanh, phải ném «Maximum update depth». Máy đo không dựng lại được bệnh thì hai
 *         phép trên là hai lời khen rỗng (bẫy §N5: mock nói dối là chỗ một nhánh chết trốn gate).
 *
 * Chạy: npx tsx scripts/cut/verify-vong-lap-stage.ts   (nằm trong npm run check:cut)
 */

import { moMoiTruong } from './dom-that';

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = ''): void => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

/** Bề ngang vùng sân khấu — cố định ở cả hai chế độ; chỉ CHIỀU CAO mới là thứ nuôi vòng lặp. */
const VUNG_W = 1481;
/** Chiều cao vùng sân khấu ở chế độ BỊ CHẶN (CSS thật: cột cha quyết định, con không đẩy được). */
let vungH = 460;
/**
 * Chế độ TỰ NUÔI: chiều cao vùng = chiều cao hộp khung + 34.
 *
 * Con số 34 không phải bịa: nó là bước răng cưa ĐO ĐƯỢC ở Chrome thật (vùng 18 → 42 → 66 → 90 px
 * trong khi hộp khung 0 → 8 → 32 → 56), tức `vùng = hộp + 34` còn `hộp = vùng − 10` ⇒ mỗi lượt
 * cộng thêm 24 px và KHÔNG có điểm bất động. Chép đúng bước răng ấy vào đây là cách một gate
 * jsdom (không có layout — §I-bis 16) vẫn dựng lại được đúng hình dạng của bệnh.
 */
let tuNuoi = false;
const CONG_THEM = 34;

async function main(): Promise<void> {
  console.log('\n═══ VÒNG LẶP BỐ CỤC CỦA SÂN KHẤU (VideoPlayer)\n');

  const { win } = moMoiTruong();

  /** Hộp khung hiện tại (`[data-overlay-stage]`) — nguồn của vế «tự nuôi». */
  const hopKhungCao = (): number => {
    const el = win.document.querySelector('[data-overlay-stage]') as HTMLElement | null;
    const h = parseFloat(el?.style?.height || '');
    return Number.isFinite(h) && h > 0 ? h : 0;
  };

  /** Mỗi lời gọi đo vùng sân khấu ghi lại chiều cao hộp khung LÚC ĐÓ — sổ để đếm lượt ghi. */
  const soDo: number[] = [];

  const goc = win.Element.prototype.getBoundingClientRect;
  win.Element.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this.hasAttribute?.('data-stage-area')) {
      const cao = tuNuoi ? Math.max(18, hopKhungCao() + CONG_THEM) : vungH;
      soDo.push(hopKhungCao());
      return {
        left: 0, top: 0, x: 0, y: 0, right: VUNG_W, bottom: cao,
        width: VUNG_W, height: cao, toJSON() {},
      };
    }
    const w = parseFloat(this.style?.width || '');
    const h = parseFloat(this.style?.height || '');
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return { left: 0, top: 0, x: 0, y: 0, right: w, bottom: h, width: w, height: h, toJSON() {} };
    }
    return goc.call(this);
  };

  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');

  useStore.getState().clearAll();

  /** Số lượt ghi cỡ = số lần chiều cao hộp khung ĐỔI trong sổ đo. */
  const demGhi = (tu = 0): number => {
    let n = 0;
    for (let i = tu + 1; i < soDo.length; i += 1) if (soDo[i] !== soDo[i - 1]) n += 1;
    return n;
  };

  // ── VL-1 · VÙNG BỊ CHẶN: đo vẫn đúng ─────────────────────────────────────────────────────
  console.log('─── VL-1. Vùng sân khấu bị chặn (như CSS thật): số đo vẫn đúng rect − 10');
  const host1 = win.document.createElement('div');
  win.document.body.appendChild(host1);
  const root1 = createRoot(host1);
  await act(async () => {
    root1.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer)));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
  {
    const stage = host1.querySelector('[data-overlay-stage]') as HTMLElement | null;
    check('hộp khung lên DOM', Boolean(stage));
    /* Khung 9:16 trong một vùng 1471×450 ⇒ CAO là cạnh bị chặn: cao = 450, rộng = 450×9/16. */
    const cao = parseFloat(stage?.style.height ?? '0');
    const rong = parseFloat(stage?.style.width ?? '0');
    check(`hộp khung cao đúng vùng − 10 (${cao} = ${vungH} − 10)`, cao === vungH - 10, `${cao}`);
    check(`hộp khung rộng theo tỉ lệ 9:16 (${rong})`, rong === Math.floor((vungH - 10) * (9 / 16)), `${rong}`);
  }

  // ── VL-3 · KHÔNG ĐỨNG IM: vùng đổi cỡ ⇒ khung theo, ở khung hình sau ──────────────────────
  console.log('─── VL-3. Vùng đổi cỡ (kéo vạch chia): số đo phải đi theo, không kẹt');
  vungH = 300;
  await act(async () => {
    win.dispatchEvent(new win.Event('resize'));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
  {
    const stage = host1.querySelector('[data-overlay-stage]') as HTMLElement | null;
    const cao = parseFloat(stage?.style.height ?? '0');
    check(`vùng 460 → 300: hộp khung theo kịp (${cao} = 290)`, cao === 290, `${cao}`);
  }
  await act(async () => {
    root1.unmount();
  });
  host1.remove();

  // ── VL-2 · VÙNG TỰ NUÔI: không sập, và có trần lượt ghi mỗi khung hình ───────────────────
  console.log('─── VL-2. Vùng sân khấu TỰ NUÔI (ca mất `min-h-0`): không được sập');
  tuNuoi = true;
  soDo.length = 0;
  const host2 = win.document.createElement('div');
  win.document.body.appendChild(host2);
  const root2 = createRoot(host2);
  let neVL2: unknown = null;
  try {
    /* `act` ĐỒNG BỘ có chủ ý: không hẹn giờ nào chạy trong nó, nên mọi lượt đo đếm được ở đây
       nằm gọn trong MỘT khung hình — đúng đơn vị mà cái phanh nói tới. */
    act(() => {
      root2.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer)));
    });
  } catch (err) {
    neVL2 = err;
  }
  check(
    'mount trong vùng tự nuôi KHÔNG ném «Maximum update depth»',
    neVL2 === null,
    neVL2 instanceof Error ? neVL2.message.slice(0, 120) : String(neVL2),
  );
  const ghiMotKhung = demGhi();
  check(
    `số lượt ghi cỡ trong MỘT khung hình ≤ 3 (đếm được ${ghiMotKhung})`,
    ghiMotKhung <= 3,
    `${ghiMotKhung} lượt — sổ: ${soDo.slice(0, 12).join(' → ')}`,
  );
  check('máy đo có thấy việc: ít nhất một lượt ghi cỡ', ghiMotKhung >= 1, `${ghiMotKhung}`);

  // Vẫn tự nuôi, nhưng cho vài khung hình trôi qua: app phải còn sống, không ném gì.
  let neSauVaiKhung: unknown = null;
  try {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });
  } catch (err) {
    neSauVaiKhung = err;
  }
  check(
    'vài khung hình sau vẫn không ném (phanh mở lại mỗi khung, không dồn thành vòng lặp)',
    neSauVaiKhung === null,
    neSauVaiKhung instanceof Error ? neSauVaiKhung.message.slice(0, 120) : String(neSauVaiKhung),
  );
  await act(async () => {
    root2.unmount();
  });
  host2.remove();

  // ── VL-4 · ĐỐI CHỨNG ÂM CỦA MÁY ĐO ──────────────────────────────────────────────────────
  console.log('─── VL-4. Đối chứng âm: cùng bộ khung này, một component KHÔNG phanh phải sập');
  {
    /* Bản sao TỐI GIẢN của `measureStage` bản cũ: đo sau mọi commit, chỉ có phép so bằng.
       Nó tồn tại để chứng minh bộ khung đo ở trên THẬT SỰ dựng lại được vòng lặp — nếu phép
       VL-2 xanh chỉ vì jsdom không bao giờ chạy tới đó thì phép này cũng xanh, và gate câm. */
    const KhongPhanh = (): React.ReactElement => {
      const ref = React.useRef<HTMLDivElement>(null);
      const [co, datCo] = React.useState({ w: 0, h: 0 });
      React.useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const next = { w: Math.max(0, Math.floor(r.width - 10)), h: Math.max(0, Math.floor(r.height - 10)) };
        datCo((truoc) => (truoc.w === next.w && truoc.h === next.h ? truoc : next));
      });
      return React.createElement(
        'div',
        { ref, 'data-stage-area': '' },
        React.createElement('div', {
          'data-overlay-stage': '',
          style: { width: `${co.w}px`, height: `${co.h}px` },
        }),
      );
    };
    const host3 = win.document.createElement('div');
    win.document.body.appendChild(host3);
    const root3 = createRoot(host3);
    let ne: unknown = null;
    try {
      act(() => {
        root3.render(React.createElement(React.StrictMode, null, React.createElement(KhongPhanh)));
      });
    } catch (err) {
      ne = err;
    }
    check(
      'bản KHÔNG phanh ném «Maximum update depth» trên chính bộ khung này',
      ne instanceof Error && /Maximum update depth/.test(ne.message),
      ne instanceof Error ? ne.message.slice(0, 120) : 'không ném gì cả — máy đo hỏng',
    );
    try {
      act(() => {
        root3.unmount();
      });
    } catch {
      /* cây đã chết vì chính phép thử trên — không có gì để dọn thêm */
    }
    host3.remove();
  }

  console.log('');
  if (failures.length) {
    console.log(`✗ ĐỎ: ${failures.length} phép thử hỏng\n  - ${failures.join('\n  - ')}`);
    process.exit(1);
  }
  console.log('✓ XANH: sân khấu đo được, đi theo được, và không tự nuôi được nữa.');
  process.exit(0);
}

main().catch((err) => {
  console.error('✗ gate sập:', err);
  process.exit(1);
});
