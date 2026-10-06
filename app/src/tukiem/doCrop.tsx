/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * ĐO «CỌ TRÊN ẢNH ĐÃ CẮT» TRONG BẢN CÀI — `?kichban=crop` (RT-02/RT-03, 06/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * ANH EM SINH ĐÔI CỦA `doCove.tsx`, và CỐ Ý dùng lại từng dòng cơ học của nó: đánh thức cửa sổ,
 * chờ cây dựng bằng SỐ NODE (không bằng đồng hồ), chờ bố cục bằng `clientWidth`, nộp JSON qua
 * `tu_kiem_ket_qua`. Ba thứ ấy là bài học đã trả giá của lượt đo 05/09 (WKWebView trả 0×0 cho
 * mọi `getBoundingClientRect()` khi tiến trình chưa được kích hoạt như một app GUI) — chép lại
 * chúng ở đây là chép một hồ sơ đã đúng, còn viết mới là đi lại đúng con đường ấy.
 *
 * KHÁC ĐÚNG MỘT DÒNG: kịch bản là `tukiem/cropCo.ts` thay vì `tukiem/coveThat.ts`. Câu hỏi cũng
 * khác hẳn — không phải «mặt vẽ nằm trên hay dưới canvas Fabric» mà «cú bấm rơi vào đâu trong hệ
 * toạ độ mà engine sẽ đọc, khi ảnh đã bị cắt». Xem đầu `cropCo.ts` cho phép đo và ngưỡng.
 *
 * MOUNT CẢ `<App>`: hộp cắt sống trong `photo.params.crop`, phép chiếu sống ở `Viewer`, và cây
 * cọ sống ở bốn store — ba tầng ấy chỉ gặp nhau trong app thật.
 *
 * ĐƯỜNG VÀO:
 *   SKY_SELFTEST=1 SKY_SELFTEST_OUT=… SKY_SELFTEST_TRANG=/index.html?kichban=crop
 * Người lái: `scripts/tukiem/chay-do-crop.mjs` (gate `check:retouch:crop:app`).
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../App';
import { initUiScale } from '../lib/uiScale';
import { chayBanCai, tienDo } from './cropCo';

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}

const ngu = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Khổ khung nhìn THẬT của webview — ba nguồn, vì một cái bằng 0 thì hai cái kia nói vì sao. */
function khungNhin(): { inner: number[]; client: number[]; body: number[] } {
  const b = document.body.getBoundingClientRect();
  return {
    inner: [window.innerWidth, window.innerHeight],
    client: [document.documentElement.clientWidth, document.documentElement.clientHeight],
    body: [Math.round(b.width), Math.round(b.height)],
  };
}

/**
 * ĐÁNH THỨC CỬA SỔ TRƯỚC KHI ĐO — bài học của chính lượt chạy đầu (05/09).
 *
 * Người lái spawn THẲNG binary trong `.app` (không qua `open`), nên tiến trình không được kích
 * hoạt như một app GUI thường: cửa sổ có thật, DOM dựng đủ 911 node, Fabric nạp xong — nhưng
 * MỌI `getBoundingClientRect()` trả 0, vì WKWebView chưa từng chạy một lượt bố cục. Một phép đo
 * hình học trên một view chưa bố cục thì mọi con số của nó là 0 và mọi kết luận của nó là rác.
 * Nên: gọi show/unminimize/setFocus (bọc try/catch — thiếu quyền thì chỉ mất một lời mời, không
 * mất phép đo), rồi CHỜ tới khi khung nhìn khác 0 thay vì tin là nó khác 0.
 */
async function danhThucCuaSo(): Promise<string> {
  try {
    const w = await import(/* @vite-ignore */ '@tauri-apps/api/window');
    const cs = w.getCurrentWindow();
    await cs.show();
    await cs.unminimize();
    await cs.setFocus();
  } catch (e) {
    return `không đánh thức được cửa sổ: ${String(e)}`;
  }
  return 'đã gọi show + unminimize + setFocus';
}

/**
 * ĐỒNG HỒ CANH CỦA CHÍNH TRANG ĐO — nộp SỔ TIẾN ĐỘ khi kịch bản chưa xong trong hạn.
 *
 * VÌ SAO PHẢI CÓ (bài học 06/09 tối, trả giá bằng hai lượt dựng bản cài): hạn giờ bên Rust
 * (`tukiem.rs`) ghi đúng một chữ «het-gio» — không hàng nào, không mốc nào. Lượt chạy đầu của
 * bảng mở rộng treo 280 giây và người đọc không có cách nào biết nó dừng ở bước thứ mấy, hay
 * thậm chí có chạy dòng nào không. Đồng hồ này chạy TRƯỚC cả lúc mount `<App>`, nộp thẳng qua
 * `window.__TAURI_INTERNALS__` (không đợi chunk `@tauri-apps/api` nào) nên nó còn nói được cả ca
 * «module chưa nạp xong». Nộp sớm vẫn là ĐỎ — nhưng là một cái đỏ CHỈ ĐƯỢC VÀO ĐÂU.
 *
 * Hạn 110 s: dưới hạn Rust mặc định của gate (`max(30, HAN-20)` = 160 s ở HAN 180) một quãng đủ
 * rộng để lời nộp kịp về đĩa.
 */
const HAN_TRANG_MS = 110_000;
const moc = { buoc: 'nạp module trang đo' };

function nopThang(kq: unknown): void {
  try {
    const w = window as unknown as {
      __TAURI_INTERNALS__?: { invoke?: (c: string, a: unknown) => unknown };
    };
    w.__TAURI_INTERNALS__?.invoke?.('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
  } catch (e) {
    console.error('[CROP-PROBE] không nộp thẳng được', e);
  }
}

export async function chayDoCrop(): Promise<void> {
  setTimeout(() => {
    nopThang({
      ok: false,
      loi: `HẾT GIỜ TRONG TRANG ĐO ở bước «${moc.buoc}» / kịch bản ở «${tienDo.moc}»`,
      giay: HAN_TRANG_MS / 1000,
      moiTruong: { url: location.href, node: document.querySelectorAll('*').length },
      bang: [
        ...tienDo.hang,
        {
          phep: `HẾT GIỜ · bước «${moc.buoc}» · kịch bản «${tienDo.moc}»`,
          loi: `trang đo chưa xong sau ${HAN_TRANG_MS / 1000} s — ${tienDo.hang.length} hàng đã đo xong`,
          hopNguon: 'het-gio',
        },
      ],
    });
  }, HAN_TRANG_MS);
  moc.buoc = 'nạp @tauri-apps/api/core';
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      console.error('[CROP-PROBE] không nộp được kết quả', e);
    }
  };
  try {
    const t0 = performance.now();
    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    moc.buoc = 'đánh thức cửa sổ';
    const loiMoi = await danhThucCuaSo();
    /* Cỡ giao diện áp TRƯỚC lượt vẽ đầu — y như `main.tsx`; nó ghi biến bố cục nên bỏ nó là đo
       một app có bố cục khác. */
    moc.buoc = 'mount <App>';
    initUiScale();
    createRoot(host).render(React.createElement(App));
    /* Chờ cây lắng: `<App>` trong chế độ tự kiểm không có engine, nên nó dựng xong nhanh — nhưng
       Fabric về qua một chunk `import()` ĐỘNG và ĐÓ mới là thứ phải đợi. Hỏi bằng SỐ NODE chứ
       không bằng đồng hồ: một cây 50 node là một cây đã dựng. */
    moc.buoc = 'chờ cây dựng (đếm node)';
    for (let i = 0; i < 200 && host.querySelectorAll('*').length < 50; i += 1) await ngu(100);
    /* … rồi chờ BỐ CỤC, thứ khác hẳn: cây có node không có nghĩa là view đã được đo. */
    moc.buoc = 'chờ bố cục (clientWidth)';
    const khungTruoc = khungNhin();
    for (let i = 0; i < 300 && document.documentElement.clientWidth < 1; i += 1) await ngu(100);
    try {
      await document.fonts.ready;
    } catch {
      /* không có Font Loading API — chỉ mất một điều kiện chờ */
    }
    await ngu(1500);
    const khungSau = khungNhin();

    moc.buoc = 'chạy kịch bản';
    const bang = await chayBanCai();
    moc.buoc = 'nộp kết quả';
    const hong = bang.filter((h) => h.loi);
    await nop({
      ok: hong.length === 0,
      loi: hong.length ? `${hong.length} phép đỏ` : null,
      giay: Math.round((performance.now() - t0) / 100) / 10,
      moiTruong: {
        url: location.href,
        webkit: /AppleWebKit/.test(navigator.userAgent) && !/Chrome/.test(navigator.userAgent),
        cspMeta: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? null,
        node: host.querySelectorAll('*').length,
        /* Fabric có thật sự nạp trong bản cài không — nếu KHÔNG thì `CanvasSky` chưa từng mount
           và mọi hàng dưới nói về một app khác. Hỏi bằng chính DOM mà Fabric đẻ ra. */
        canvasFabric: document.querySelectorAll('canvas.upper-canvas').length,
        loiMoi,
        khungTruoc,
        khungSau,
      },
      bang,
    });
  } catch (e) {
    await nop({ ok: false, loi: String(e instanceof Error ? (e.stack ?? e.message) : e) });
  }
}
